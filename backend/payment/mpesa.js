const dns = require('dns');
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}
const https = require('https');
const crypto = require('crypto');
const axios = require('axios');

// Persistent HTTPS agent with keep-alive and IPv4 forcing for reliable Daraja connections
const httpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 50,
  keepAliveMsecs: 15000,
  family: 4,
});

/**
 * Safaricom Daraja M-Pesa Client Module
 */

const getBaseUrl = () => {
  return (process.env.MPESA_ENV || '').trim() === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';
};

/**
 * Resolves a live, reachable HTTPS callback URL for Safaricom Daraja webhooks.
 * Prevents stale local/ngrok URLs from breaking callbacks in production.
 */
function resolveMpesaCallbackUrl() {
  const configured = (process.env.MPESA_CALLBACK_URL || '').trim();
  const isLocalOrNgrok =
    !configured || /localhost|127\.0\.0\.1|ngrok/i.test(configured);
  if (!isLocalOrNgrok) {
    return configured;
  }
  const publicApiBase = (
    process.env.PUBLIC_API_URL || 'https://midusa-elibrary-api.onrender.com'
  )
    .trim()
    .replace(/\/+$/, '');
  return `${publicApiBase}/api/payments/callback`;
}

/**
 * Generates an unpredictable webhook authentication token for M-Pesa callbacks.
 * Uses MPESA_CALLBACK_SECRET if configured, otherwise derives one via HMAC from
 * private Daraja credentials so callbacks are protected automatically out of the box.
 */
function getCallbackSecret() {
  const explicit = (process.env.MPESA_CALLBACK_SECRET || '').trim();
  if (explicit) return explicit;
  const seed = `${process.env.MPESA_PASSKEY || ''}:${process.env.MPESA_CONSUMER_SECRET || ''}:${process.env.MPESA_SHORTCODE || ''}`;
  if (!seed.replace(/:/g, '')) return '';
  return crypto.createHash('sha256').update(`midusa-mpesa-cb:${seed}`).digest('hex').slice(0, 32);
}

function buildAuthenticatedCallbackUrl(baseCallbackUrl) {
  const secret = getCallbackSecret();
  if (!secret || !baseCallbackUrl) return baseCallbackUrl;
  const sep = baseCallbackUrl.includes('?') ? '&' : '?';
  return `${baseCallbackUrl}${sep}token=${encodeURIComponent(secret)}`;
}

/**
 * Format any Kenyan mobile phone number to Safaricom standard: 254XXXXXXXXX
 * Accepts: 07XXXXXXXX, 01XXXXXXXX, 7XXXXXXXX, 1XXXXXXXX, 2547XXXXXXXX, 2541XXXXXXXX,
 * +254..., +25407..., +25401..., 00254...
 */
function formatPhoneNumber(phone) {
  if (!phone) {
    throw new Error('Phone number is required');
  }

  // Remove all non-numeric characters (spaces, +, -, etc.)
  let cleaned = String(phone).replace(/\D/g, '');

  // Handle international prefix 00254...
  if (cleaned.startsWith('00254')) {
    cleaned = cleaned.slice(2);
  }

  // Handle 25407XXXXXXXX / 25401XXXXXXXX (leading 0 kept after country code)
  if (/^2540[17]\d{8}$/.test(cleaned)) {
    cleaned = '254' + cleaned.slice(4);
  }

  if (/^0[17]\d{8}$/.test(cleaned)) {
    // e.g. 0712345678 / 0112345678 -> 254712345678 / 254112345678
    cleaned = '254' + cleaned.slice(1);
  } else if (/^[17]\d{8}$/.test(cleaned)) {
    // e.g. 712345678 / 112345678 -> 254712345678 / 254112345678
    cleaned = '254' + cleaned;
  } else if (/^254[17]\d{8}$/.test(cleaned)) {
    // Already in Safaricom 254XXXXXXXXX format
  } else {
    throw new Error(
      'Invalid Kenyan phone number format. Use 07XXXXXXXX, 01XXXXXXXX, 7XXXXXXXX, 1XXXXXXXX, or +254XXXXXXXXX'
    );
  }

  return cleaned;
}

/**
 * Generate Safaricom M-Pesa Timestamp (YYYYMMDDHHmmss)
 */
function getMpesaTimestamp() {
  const date = new Date();
  return (
    date.getFullYear().toString() +
    String(date.getMonth() + 1).padStart(2, '0') +
    String(date.getDate()).padStart(2, '0') +
    String(date.getHours()).padStart(2, '0') +
    String(date.getMinutes()).padStart(2, '0') +
    String(date.getSeconds()).padStart(2, '0')
  );
}

// Token cache to avoid requesting new OAuth token on every call
let cachedToken = null;
let tokenExpiresAt = 0;

/**
 * Obtain Daraja OAuth 2.0 Access Token with automatic retry
 */
async function getAccessToken(retryCount = 1) {
  const consumerKey = (process.env.MPESA_CONSUMER_KEY || '').trim();
  const consumerSecret = (process.env.MPESA_CONSUMER_SECRET || '').trim();
  const baseUrl = getBaseUrl();

  if (!consumerKey || !consumerSecret) {
    throw new Error('Missing MPESA_CONSUMER_KEY or MPESA_CONSUMER_SECRET in environment variables');
  }

  // Return cached token if valid (with 60-second safety margin)
  if (cachedToken && Date.now() < tokenExpiresAt - 60000) {
    return cachedToken;
  }

  const credentials = Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');

  for (let attempt = 0; attempt <= retryCount; attempt++) {
    try {
      const response = await axios.get(
        `${baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
        {
          headers: {
            Authorization: `Basic ${credentials}`,
            'Content-Type': 'application/json',
          },
          httpsAgent,
          timeout: 12000,
        }
      );

      if (!response.data || !response.data.access_token) {
        throw new Error('Failed to retrieve access token from Safaricom response');
      }

      cachedToken = response.data.access_token;
      // Safaricom token is typically valid for 3599 seconds (~1 hour)
      const expiresInMs = (parseInt(response.data.expires_in, 10) || 3599) * 1000;
      tokenExpiresAt = Date.now() + expiresInMs;

      return cachedToken;
    } catch (error) {
      const isLastAttempt = attempt >= retryCount;
      const errorMsg = error.response?.data?.errorMessage || error.message;
      if (isLastAttempt) {
        console.error('Error fetching M-Pesa access token:', errorMsg);
        throw new Error('Unable to connect to M-Pesa service. Please try again in a moment.');
      }
      console.warn(`[M-PESA OAuth] Attempt ${attempt + 1} failed (${errorMsg}), retrying in 400ms...`);
      await new Promise(r => setTimeout(r, 400));
    }
  }
}

/**
 * Pre-warms Daraja OAuth token in memory so customer STK Push requests
 * never wait for an extra OAuth round-trip.
 */
async function warmAccessToken() {
  if (!process.env.MPESA_CONSUMER_KEY || !process.env.MPESA_CONSUMER_SECRET) {
    return null;
  }
  try {
    return await getAccessToken(1);
  } catch (err) {
    console.warn('[M-PESA] Token pre-warm skipped:', err.message);
    return null;
  }
}

/**
 * Trigger STK Push (Lipa Na M-Pesa Online)
 * Supports both Buy Goods (CustomerBuyGoodsOnline) and Paybill (CustomerPayBillOnline)
 */
async function stkPush({
  phoneNumber,
  amount,
  accountReference = 'Elibrary',
  transactionDesc = 'Book Purchase',
}) {
  // Support both Paybill and Buy Goods Till numbers
  const shortcode = process.env.MPESA_STORE_NUMBER || process.env.MPESA_SHORTCODE;
  const tillNumber = process.env.MPESA_TILL_NUMBER || process.env.MPESA_SHORTCODE;
  const transactionType = process.env.MPESA_TRANSACTION_TYPE || 'CustomerBuyGoodsOnline';
  const passkey = process.env.MPESA_PASSKEY;
  const callbackUrl = resolveMpesaCallbackUrl();
  const baseUrl = getBaseUrl();

  if (!shortcode || !passkey || !callbackUrl) {
    throw new Error('Missing M-Pesa configuration: MPESA_SHORTCODE, MPESA_PASSKEY, or MPESA_CALLBACK_URL');
  }

  const parsedAmount = Math.round(Number(amount));
  if (isNaN(parsedAmount) || parsedAmount < 1) {
    throw new Error('Amount must be a positive integer in KES (minimum KES 1)');
  }

  const formattedPhone = formatPhoneNumber(phoneNumber);
  const timestamp = getMpesaTimestamp();
  const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');

  const token = await getAccessToken();

  // For Buy Goods: PartyB is the Till Number, BusinessShortCode is the Store / ShortCode
  // For Paybill: PartyB is the ShortCode
  const partyB = transactionType === 'CustomerBuyGoodsOnline' ? tillNumber : shortcode;
  // Clean AccountReference (alphanumeric, max 12 chars)
  const cleanRef = String(accountReference || tillNumber).replace(/[^a-zA-Z0-9]/g, '').substring(0, 12) || tillNumber;
  const cleanDesc = String(transactionDesc || 'Book Purchase').replace(/[^a-zA-Z0-9 ]/g, '').trim().substring(0, 20) || 'Books';

  try {
    const authenticatedCallbackUrl = buildAuthenticatedCallbackUrl(callbackUrl);
    const payload = {
      BusinessShortCode: shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: transactionType,
      Amount: parsedAmount,
      PartyA: formattedPhone,
      PartyB: partyB,
      PhoneNumber: formattedPhone,
      CallBackURL: authenticatedCallbackUrl,
      AccountReference: cleanRef,
      TransactionDesc: cleanDesc,
    };

    console.log(`[M-PESA STK PUSH] Initiating ${transactionType} to ${formattedPhone} for KES ${parsedAmount}`);
    console.log(`[M-PESA STK PUSH] Shortcode: ${shortcode}, PartyB (Till): ${partyB}, CallbackURL: ${callbackUrl}`);
    console.log('[M-PESA STK PUSH] Payload:', JSON.stringify({ ...payload, Password: '[REDACTED]', CallBackURL: callbackUrl }));

    const response = await axios.post(
      `${baseUrl}/mpesa/stkpush/v1/processrequest`,
      payload,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        httpsAgent,
        timeout: 20000,
      }
    );

    console.log('[M-PESA STK PUSH] Safaricom response:', JSON.stringify(response.data));

    // Safaricom returns ResponseCode: "0" for success
    if (response.data?.ResponseCode !== '0' && response.data?.ResponseCode !== 0) {
      throw new Error(
        response.data?.ResponseDescription ||
        response.data?.errorMessage ||
        `Unexpected ResponseCode: ${response.data?.ResponseCode}`
      );
    }

    return {
      success: true,
      data: response.data,
      merchantRequestId: response.data.MerchantRequestID,
      checkoutRequestId: response.data.CheckoutRequestID,
      responseCode: response.data.ResponseCode,
      responseDescription: response.data.ResponseDescription,
      customerMessage: response.data.CustomerMessage,
      phoneNumber: formattedPhone,
      amount: parsedAmount,
      transactionType,
      tillNumber: partyB,
    };
  } catch (error) {
    // Log the full Safaricom error response for diagnostics
    if (error.response) {
      console.error('[M-PESA STK PUSH] HTTP Status:', error.response.status);
      console.error('[M-PESA STK PUSH] Safaricom Error Response:', JSON.stringify(error.response.data));
    } else {
      console.error('[M-PESA STK PUSH] Network/Timeout error:', error.message);
    }
    const safaricomError =
      error.response?.data?.errorMessage ||
      error.response?.data?.ResponseDescription ||
      error.message;
    const errorCode = error.response?.data?.errorCode || '';
    let userMessage = 'Unable to send M-Pesa prompt. Please verify your phone number and try again.';
    if (errorCode === '404.001.03') {
      userMessage = 'Please enter a valid Kenyan M-Pesa number (07XX, 01XX, 7XX, 1XX, or +254...).';
    } else if (errorCode === '400.002.02') {
      userMessage = 'Payment service configuration error. Please contact support.';
    } else if (/timeout|connect|network/i.test(safaricomError)) {
      userMessage = 'Payment prompt timed out. Please try again.';
    } else if (error.response?.data?.ResponseDescription) {
      userMessage = String(error.response.data.ResponseDescription).replace(/safaricom/gi, 'M-Pesa');
    }
    throw new Error(userMessage);
  }
}

/**
 * Query status of an STK Push transaction
 */
async function stkPushQuery({ checkoutRequestId }) {
  if (!checkoutRequestId) {
    throw new Error('checkoutRequestId is required for STK Push query');
  }

  const shortcode = process.env.MPESA_STORE_NUMBER || process.env.MPESA_SHORTCODE;
  const passkey = process.env.MPESA_PASSKEY;
  const baseUrl = getBaseUrl();

  if (!shortcode || !passkey) {
    throw new Error('Missing MPESA_SHORTCODE or MPESA_PASSKEY');
  }

  const timestamp = getMpesaTimestamp();
  const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
  const token = await getAccessToken();

  try {
    const response = await axios.post(
      `${baseUrl}/mpesa/stkpushquery/v1/query`,
      {
        BusinessShortCode: shortcode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        httpsAgent,
        timeout: 12000,
      }
    );

    return {
      success: true,
      data: response.data,
      resultCode: parseInt(response.data.ResultCode, 10),
      resultDesc: response.data.ResultDesc,
    };
  } catch (error) {
    const errorMsg = error.response?.data?.errorMessage || error.message;
    console.error('Error querying STK push status:', errorMsg);
    throw new Error(`M-Pesa query failed: ${errorMsg}`);
  }
}

/**
 * Register C2B Validation and Confirmation URLs with Safaricom Daraja
 * Needed for Buy Goods / Paybill real-time payment notifications
 */
async function registerC2BUrl({
  shortCode,
  responseType = 'Completed',
  confirmationUrl,
  validationUrl,
} = {}) {
  const baseUrl = getBaseUrl();
  const token = await getAccessToken();

  const sc = shortCode || process.env.MPESA_STORE_NUMBER || process.env.MPESA_SHORTCODE;
  if (!sc) {
    throw new Error('ShortCode is required to register C2B URLs');
  }

  // Auto-generate standard callback endpoints if not explicitly provided
  let baseCallback = process.env.MPESA_CALLBACK_URL || '';
  baseCallback = baseCallback.replace(/\/callback\/?$/, '').replace(/\/mpesa\/callback\/?$/, '');

  const confirmUrl = confirmationUrl || `${baseCallback}/c2b/confirmation`;
  const validUrl = validationUrl || `${baseCallback}/c2b/validation`;

  const payload = {
    ShortCode: sc,
    ResponseType: responseType,
    ConfirmationURL: confirmUrl,
    ValidationURL: validUrl,
  };

  console.log(`[M-PESA C2B] Registering URLs with Safaricom for Shortcode: ${sc}`, payload);

  try {
    const response = await axios.post(
      `${baseUrl}/mpesa/c2b/v1/registerurl`,
      payload,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        httpsAgent,
        timeout: 35000,
      }
    );

    console.log('[M-PESA C2B] Register URL response:', response.data);
    return {
      success: true,
      data: response.data,
      shortCode: sc,
      confirmationUrl: confirmUrl,
      validationUrl: validUrl,
    };
  } catch (error) {
    const errorMsg = error.response?.data?.errorMessage || error.response?.data?.ResponseDescription || error.message;
    console.error('Error registering C2B URLs with Safaricom:', errorMsg);
    throw new Error(`Failed to register C2B URLs: ${errorMsg}`);
  }
}

module.exports = {
  getAccessToken,
  warmAccessToken,
  resolveMpesaCallbackUrl,
  stkPush,
  stkPushQuery,
  registerC2BUrl,
  formatPhoneNumber,
  getMpesaTimestamp,
  getCallbackSecret,
};

