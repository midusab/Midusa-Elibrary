const { prisma } = require('../config/database');
const mpesa = require('./mpesa');
const paystack = require('./paystack');
const { repriceSingleBookFromBehavior, BESTSELLER_MIN_SALES } = require('../services/pricingEngine');
const { resolveSignedPdfUrl, verifyGuestOrderToken } = require('../utils/pdfAccess');
const { extractClientIp, resolveIpLocation } = require('../utils/visitTracking');

/**
 * Payment Business Logic Service
 */

/**
 * Safely resolve customer location from request headers/IP + optional client Edge geo
 * with a tight timeout so checkout is never delayed.
 */
async function resolvePaymentCustomerGeo(req, clientGeo = null) {
  try {
    const ipAddress = req ? extractClientIp(req) : '';
    const headers = req?.headers || {};
    const proxyGeo = {
      city: headers['x-vercel-ip-city'] || headers['cf-ipcity'] || '',
      region: headers['x-vercel-ip-country-region'] || headers['cf-region'] || '',
      country: headers['x-vercel-ip-country'] || headers['cf-ipcountry'] || '',
      countryCode: headers['x-vercel-ip-country'] || headers['cf-ipcountry'] || '',
    };

    const resolved = await Promise.race([
      resolveIpLocation(ipAddress, proxyGeo, clientGeo || {}),
      new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);

    const city = resolved?.city || clientGeo?.city || '';
    const region = resolved?.region || clientGeo?.region || '';
    const country = resolved?.country || clientGeo?.countryName || '';
    const countryCode = resolved?.countryCode || clientGeo?.countryCode || '';
    const location =
      resolved?.location ||
      [city, region, country].filter(Boolean).join(', ') ||
      country ||
      '';

    if (!location && !ipAddress) return null;
    return {
      ipAddress: ipAddress || null,
      city: city || null,
      region: region || null,
      country: country || null,
      countryCode: countryCode ? String(countryCode).toUpperCase() : null,
      location: location || null,
      capturedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/**
 * Preserve customerGeo metadata when updating payments.raw_callback with gateway webhooks.
 */
function mergeCallbackWithGeo(existingRaw, newPayload) {
  const existingGeo =
    existingRaw && typeof existingRaw === 'object' && !Array.isArray(existingRaw)
      ? existingRaw.customerGeo || null
      : null;

  if (!newPayload) {
    return existingGeo ? { customerGeo: existingGeo } : undefined;
  }
  if (!existingGeo) return newPayload;

  if (typeof newPayload === 'object' && !Array.isArray(newPayload)) {
    return { ...newPayload, customerGeo: existingGeo };
  }
  return { payload: newPayload, customerGeo: existingGeo };
}

/**
 * Extract structured customer location from a payment's raw_callback metadata.
 */
function extractPaymentLocation(payment) {
  const raw = payment?.raw_callback;
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.customerGeo) {
    const g = raw.customerGeo;
    if (g.location || g.city || g.country) {
      return {
        location: g.location || [g.city, g.region, g.country].filter(Boolean).join(', ') || null,
        city: g.city || null,
        region: g.region || null,
        country: g.country || null,
        countryCode: g.countryCode || null,
        ipAddress: g.ipAddress || null,
      };
    }
  }
  return null;
}

/**
 * Convert Safaricom numeric timestamp (YYYYMMDDHHmmss) to JavaScript Date
 */
function parseMpesaDate(dateStr) {
  if (!dateStr || String(dateStr).length < 14) return new Date();
  const str = String(dateStr);
  const year = parseInt(str.substring(0, 4), 10);
  const month = parseInt(str.substring(4, 6), 10) - 1;
  const day = parseInt(str.substring(6, 8), 10);
  const hour = parseInt(str.substring(8, 10), 10);
  const minute = parseInt(str.substring(10, 12), 10);
  const second = parseInt(str.substring(12, 14), 10);
  return new Date(Date.UTC(year, month, day, hour, minute, second));
}

/**
 * Initiate an M-Pesa STK Push Payment
 */
async function initiateMpesaPayment({ userId, orderId, order: preloadedOrder = null, phoneNumber, amount, customerGeo = null }) {
  let payableAmount = amount;
  let order = preloadedOrder;

  // 1. Validate and fetch the order only if not already provided by caller
  if (!order && orderId) {
    order = await prisma.orders.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            books: true,
          },
        },
      },
    });
  }

  if (orderId) {
    if (!order) {
      throw new Error(`Order ${orderId} not found`);
    }

    if (userId && order.user_id !== userId) {
      throw new Error('Unauthorized: Order does not belong to the user');
    }

    // Always enforce the validated order amount from the database — never trust client-provided amount
    payableAmount = Number(order.amount);
  }

  const numericAmount = Math.round(Number(payableAmount));
  if (isNaN(numericAmount) || numericAmount < 1) {
    throw new Error('Valid payment amount in KES is required');
  }

  // 2. Format phone number
  const formattedPhone = mpesa.formatPhoneNumber(phoneNumber);

  // 3. Create a pending payment record in DB (with customer geolocation metadata when available)
  const payment = await prisma.payments.create({
    data: {
      user_id: userId || order?.user_id || null,
      order_id: orderId || null,
      amount: numericAmount,
      currency: 'KES',
      payment_method: 'mpesa',
      status: 'pending',
      phone_number: formattedPhone,
      ...(customerGeo ? { raw_callback: { customerGeo } } : {}),
    },
  });

  // 4. Pre-flight: ensure live callback URL
  const callbackUrl = mpesa.resolveMpesaCallbackUrl();

  // 5. Trigger Safaricom STK Push
  try {
    const stkResult = await mpesa.stkPush({
      phoneNumber: formattedPhone,
      amount: numericAmount,
      accountReference: orderId ? `ORD-${orderId.substring(0, 6)}` : 'MidLib',
      transactionDesc: `Books - ${orderId ? orderId.substring(0, 8) : 'Elibrary'}`,
    });

    // 6. Update payment with Safaricom request tracking IDs
    const updatedPayment = await prisma.payments.update({
      where: { id: payment.id },
      data: {
        merchant_request_id: stkResult.merchantRequestId,
        checkout_request_id: stkResult.checkoutRequestId,
      },
    });

    return {
      success: true,
      paymentId: updatedPayment.id,
      checkoutRequestId: stkResult.checkoutRequestId,
      merchantRequestId: stkResult.merchantRequestId,
      customerMessage: stkResult.customerMessage ||
        `M-PESA prompt sent! Check your phone and enter your PIN to pay KES ${numericAmount}.`,
      amount: numericAmount,
      phoneNumber: formattedPhone,
      status: 'pending',
    };
  } catch (error) {
    // If STK Push fails immediately, mark payment as failed
    await prisma.payments.update({
      where: { id: payment.id },
      data: {
        status: 'failed',
        result_desc: error.message,
      },
    });
    throw error;
  }
}

/**
 * Process Callback from Safaricom Daraja Webhook
 */
async function handleMpesaCallback(callbackBody) {
  const stkCallback = callbackBody?.Body?.stkCallback || callbackBody?.stkCallback || callbackBody;

  if (!stkCallback) {
    console.error('Invalid M-Pesa callback payload received:', JSON.stringify(callbackBody));
    return { success: false, message: 'Invalid callback format' };
  }

  const MerchantRequestID = stkCallback.MerchantRequestID;
  const CheckoutRequestID = stkCallback.CheckoutRequestID;
  const ResultCode = parseInt(stkCallback.ResultCode, 10);
  const ResultDesc = stkCallback.ResultDesc || '';
  const CallbackMetadata = stkCallback.CallbackMetadata;

  console.log(`[M-PESA CALLBACK] CheckoutRequestID: ${CheckoutRequestID}, ResultCode: ${ResultCode}, ResultDesc: ${ResultDesc}`);

  // Find corresponding payment record by checkout_request_id OR merchant_request_id
  let payment = null;
  if (CheckoutRequestID || MerchantRequestID) {
    payment = await prisma.payments.findFirst({
      where: {
        OR: [
          ...(CheckoutRequestID ? [{ checkout_request_id: CheckoutRequestID }] : []),
          ...(MerchantRequestID ? [{ merchant_request_id: MerchantRequestID }] : []),
        ],
      },
    });
  }

  if (!payment) {
    console.warn(`Payment with CheckoutRequestID ${CheckoutRequestID} not found in database.`);
    return { success: false, message: 'Payment record not found' };
  }

  // Idempotency guard: never reprocess an already completed payment
  if (payment.status === 'completed') {
    return { success: true, status: 'completed', mpesaReceipt: payment.mpesa_receipt_number };
  }

  // ResultCode 0 indicates payment success
  if (ResultCode === 0 && CallbackMetadata?.Item) {
    const metadataItems = CallbackMetadata.Item;
    const getValue = (name) => metadataItems.find((it) => it.Name === name)?.Value;

    const mpesaReceipt = String(getValue('MpesaReceiptNumber') || '').trim();
    const transactionDateRaw = getValue('TransactionDate');
    const transactionDate = parseMpesaDate(transactionDateRaw);
    const rawAmountPaid = getValue('Amount');
    const amountPaid = rawAmountPaid !== undefined && rawAmountPaid !== null ? Number(rawAmountPaid) : NaN;
    const expectedAmount = Math.floor(Number(payment.amount || 0));

    // Reject forged/malformed receipts or underpaid callbacks
    if (!/^[A-Z0-9]{6,20}$/i.test(mpesaReceipt)) {
      console.warn(`[SECURITY] Rejected M-Pesa callback with invalid receipt format: "${mpesaReceipt}"`);
      return { success: false, message: 'Invalid M-Pesa receipt format' };
    }
    if (expectedAmount > 0 && (!Number.isFinite(amountPaid) || amountPaid < expectedAmount)) {
      console.warn(
        `[SECURITY] Rejected underpaid M-Pesa callback for payment ${payment.id}: paid ${amountPaid}, expected >= ${expectedAmount}`
      );
      return { success: false, message: 'Paid amount is less than expected order total' };
    }

    // 1. Update Payment record to completed (preserving customerGeo metadata)
    await prisma.payments.update({
      where: { id: payment.id },
      data: {
        status: 'completed',
        mpesa_receipt_number: mpesaReceipt,
        result_code: ResultCode,
        result_desc: ResultDesc,
        transaction_date: transactionDate,
        raw_callback: mergeCallbackWithGeo(payment.raw_callback, callbackBody),
      },
    });

    // 2. If linked to an order, update order and grant user purchases
    if (payment.order_id) {
      await prisma.orders.update({
        where: { id: payment.order_id },
        data: { status: 'completed' },
      });

      // Fetch order items to populate user purchases / library
      const orderItems = await prisma.order_items.findMany({
        where: { order_id: payment.order_id },
      });

      if (payment.user_id && orderItems.length > 0) {
        await Promise.all(
          orderItems.map((item) =>
            prisma.purchases
              .upsert({
                where: {
                  user_id_book_id: {
                    user_id: payment.user_id,
                    book_id: item.book_id,
                  },
                },
                update: {
                  order_id: payment.order_id,
                  payment_id: payment.id,
                  price: item.price || 0,
                },
                create: {
                  user_id: payment.user_id,
                  book_id: item.book_id,
                  order_id: payment.order_id,
                  payment_id: payment.id,
                  price: item.price || 0,
                },
              })
              .then(() => {
                // Non-blocking background analytics & repricing updates
                updateBookBestsellerStatus(item.book_id).catch(() => {});
                repriceSingleBookFromBehavior(item.book_id).catch(() => {});
              })
              .catch((pErr) => {
                console.warn(`Could not add purchase for book ${item.book_id}:`, pErr.message);
              })
          )
        );
      }
    }

    return { success: true, status: 'completed', mpesaReceipt };
  } else {
    // Payment cancelled or failed by user
    await prisma.payments.update({
      where: { id: payment.id },
      data: {
        status: 'failed',
        result_code: ResultCode,
        result_desc: ResultDesc,
        raw_callback: mergeCallbackWithGeo(payment.raw_callback, callbackBody),
      },
    });

    if (payment.order_id) {
      await prisma.orders.update({
        where: { id: payment.order_id },
        data: { status: 'failed' },
      });
    }

    // 🔒 PURGE any purchases linked to this failed order or payment
    await prisma.purchases.deleteMany({
      where: {
        OR: [
          ...(payment.order_id ? [{ order_id: payment.order_id }] : []),
          { payment_id: payment.id }
        ]
      }
    }).catch(() => {});

    return { success: true, status: 'failed', reason: ResultDesc };
  }
}

/**
 * Check Payment Status (by payment ID or CheckoutRequestID)
 */
async function checkPaymentStatus(identifier, user = null, guestToken = null) {
  // Query by payment ID (if UUID) or checkout_request_id
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(identifier || ''));
  const where = isUuid
    ? { OR: [{ id: identifier }, { checkout_request_id: identifier }] }
    : { checkout_request_id: identifier };

  const payment = await prisma.payments.findFirst({
    where,
    include: {
      users: {
        select: { id: true, email: true }
      },
      orders: {
        include: {
          items: {
            include: { books: true },
          },
        },
      },
    },
  });

  if (!payment) {
    throw new Error('Payment not found');
  }

  const hasValidGuestToken = Boolean(
    guestToken && payment.order_id && verifyGuestOrderToken(payment.order_id, guestToken)
  );

  // Check authorization — allow admin, matching user, or valid signed guest order token
  let isAuthorizedOwner = hasValidGuestToken;
  if (user && payment.user_id) {
    const isAdmin = typeof user === 'object' && user.role === 'admin';
    if (isAdmin) {
      isAuthorizedOwner = true;
    } else {
      const userId = typeof user === 'string' ? user : user.id;
      const userEmail = typeof user === 'object' ? user.email : null;

      const matchesId = payment.user_id === userId;
      const matchesEmail = Boolean(
        userEmail &&
        payment.users?.email &&
        payment.users.email.trim().toLowerCase() === String(userEmail).trim().toLowerCase()
      );

      if (!matchesId && !matchesEmail && !hasValidGuestToken) {
        throw new Error('Unauthorized to view this payment');
      }
      isAuthorizedOwner = matchesId || matchesEmail || hasValidGuestToken;
    }
  } else if (user && !payment.user_id && typeof user === 'object' && user.role === 'admin') {
    isAuthorizedOwner = true;
  }

  // If still pending and has CheckoutRequestID/reference, verify with the appropriate provider
  const paymentAgeMs = payment.created_at ? Date.now() - new Date(payment.created_at).getTime() : 9999;
  if (payment.status === 'pending' && payment.checkout_request_id) {
    if (payment.payment_method === 'paystack') {
      try {
        return await verifyPaystackPayment(payment.checkout_request_id, user, guestToken);
      } catch (psErr) {
        console.warn('Paystack status check notice:', psErr.message);
      }
    } else if (paymentAgeMs >= 2500) {
      try {
        const queryResult = await mpesa.stkPushQuery({
          checkoutRequestId: payment.checkout_request_id,
        });

        const numericResultCode = Number(queryResult.resultCode);

        if (numericResultCode === 0) {
          // ✅ Confirmed success via STK query — update payment & order in parallel and grant access immediately
          await Promise.all([
            prisma.payments.update({
              where: { id: payment.id },
              data: {
                status: 'completed',
                result_code: 0,
                result_desc: queryResult.resultDesc,
              },
            }),
            payment.order_id
              ? prisma.orders.update({
                  where: { id: payment.order_id },
                  data: { status: 'completed' },
                })
              : Promise.resolve(),
          ]);

          if (payment.order_id) {
            const orderItems =
              payment.orders?.items && payment.orders.items.length > 0
                ? payment.orders.items
                : await prisma.order_items.findMany({
                    where: { order_id: payment.order_id },
                  });

            if (payment.user_id && orderItems.length > 0) {
              await Promise.all(
                orderItems.map((item) =>
                  prisma.purchases
                    .upsert({
                      where: {
                        user_id_book_id: {
                          user_id: payment.user_id,
                          book_id: item.book_id,
                        },
                      },
                      update: {
                        order_id: payment.order_id,
                        payment_id: payment.id,
                      },
                      create: {
                        user_id: payment.user_id,
                        book_id: item.book_id,
                        order_id: payment.order_id,
                        payment_id: payment.id,
                        price: item.price || 0,
                      },
                    })
                    .then(() => {
                      // Non-blocking background updates so buyer unlocks instantly
                      updateBookBestsellerStatus(item.book_id).catch(() => {});
                      repriceSingleBookFromBehavior(item.book_id).catch(() => {});
                    })
                    .catch(() => {})
                )
              );
            }
          }
          payment.status = 'completed';
        } else if (
          numericResultCode === 1032 || // Cancelled by user on mobile phone
          numericResultCode === 1 ||    // Insufficient funds
          numericResultCode === 2001 || // Invalid initiator
          numericResultCode === 1037 || // Timeout / DS unreachable
          String(queryResult.resultDesc || '').toLowerCase().includes('cancel')
        ) {
          // ❌ Explicit user cancellation or terminal error from Safaricom STK Push
          await prisma.payments.update({
            where: { id: payment.id },
            data: {
              status: 'failed',
              result_code: numericResultCode,
              result_desc: queryResult.resultDesc || 'Payment cancelled by user',
            },
          });

          if (payment.order_id) {
            await prisma.orders.update({
              where: { id: payment.order_id },
              data: { status: 'failed' },
            });
          }

          // 🔒 PURGE any purchases linked to this cancelled/failed order or payment
          await prisma.purchases.deleteMany({
            where: {
              OR: [
                ...(payment.order_id ? [{ order_id: payment.order_id }] : []),
                { payment_id: payment.id }
              ]
            }
          }).catch(() => {});

          payment.status = 'failed';
          payment.result_desc = queryResult.resultDesc || 'Payment cancelled by user';
        }
      } catch (queryErr) {
        // If error message explicitly confirms user cancellation, mark as failed
        const msg = String(queryErr.message || '').toLowerCase();
        if (msg.includes('cancel') || msg.includes('1032')) {
          await prisma.payments.update({
            where: { id: payment.id },
            data: {
              status: 'failed',
              result_desc: 'Payment cancelled by user',
            },
          }).catch(() => {});
          if (payment.order_id) {
            await prisma.orders.update({
              where: { id: payment.order_id },
              data: { status: 'failed' },
            });
          }
          await prisma.purchases.deleteMany({
            where: {
              OR: [
                ...(payment.order_id ? [{ order_id: payment.order_id }] : []),
                { payment_id: payment.id }
              ]
            }
          }).catch(() => {});
          payment.status = 'failed';
          payment.result_desc = 'Payment cancelled by user';
        }
        console.log('STK Query status check info:', queryErr.message);
      }
    }
  }

  // 🔒 CRITICAL: Sanitize & sign returned order items so pdf_url is ONLY released when completed & authorized
  if (payment?.orders?.items && Array.isArray(payment.orders.items)) {
    const canReleasePdfs = payment.status === 'completed' && isAuthorizedOwner;
    payment.orders.items = await Promise.all(
      payment.orders.items.map(async (item) => ({
        ...item,
        books: item.books ? {
          id: item.books.id,
          title: item.books.title,
          author: item.books.author,
          cover_url: item.books.cover_url,
          price: item.books.price,
          pdf_url: canReleasePdfs && item.books.pdf_url
            ? await resolveSignedPdfUrl(item.books.pdf_url)
            : null,
        } : null,
      }))
    );
  }

  return payment;
}

/**
 * Get User Payments History
 */
async function getUserPayments(user) {
  if (!user) return [];
  const rawId = typeof user === 'string' ? user : user.id;
  const email = typeof user === 'object' ? user.email : null;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(rawId || ''));

  let targetUserId = isUuid ? rawId : null;
  if (!targetUserId && email) {
    const dbUser = await prisma.users.findUnique({ where: { email: String(email).trim().toLowerCase() } });
    if (dbUser) targetUserId = dbUser.id;
  }

  if (!targetUserId) return [];

  return prisma.payments.findMany({
    where: { user_id: targetUserId },
    include: {
      orders: {
        select: {
          id: true,
          amount: true,
          status: true,
          created_at: true,
        },
      },
    },
    orderBy: { created_at: 'desc' },
  });
}

/**
 * Classify a payment_method string into a normalized channel ('mpesa' | 'paystack')
 */
function classifyPaymentChannel(paymentMethod) {
  const m = String(paymentMethod || 'mpesa').trim().toLowerCase();
  if (m === 'paystack' || m.startsWith('paystack')) return 'paystack';
  return 'mpesa';
}

/**
 * Get All Payments (Admin) — supports channel ('all' | 'mpesa' | 'paystack') and status filtering,
 * and returns a separated M-Pesa Till vs Paystack summary alongside paginated records.
 */
async function getAllPayments({ page = 1, limit = 100, status, channel }) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(500, Math.max(1, parseInt(limit, 10) || 100));
  const skip = (safePage - 1) * safeLimit;

  const normalizedChannel = String(channel || 'all').trim().toLowerCase();
  const where = {};
  if (status && status !== 'all') {
    where.status = status;
  }
  if (normalizedChannel === 'paystack') {
    where.payment_method = 'paystack';
  } else if (normalizedChannel === 'mpesa') {
    where.payment_method = { not: 'paystack' };
  }

  const [payments, total, allForSummary] = await Promise.all([
    prisma.payments.findMany({
      where,
      skip,
      take: safeLimit,
      include: {
        users: {
          select: {
            id: true,
            fullname: true,
            email: true,
          },
        },
        orders: {
          select: {
            id: true,
            amount: true,
            status: true,
            items: {
              include: {
                books: {
                  select: {
                    id: true,
                    title: true,
                    author: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { created_at: 'desc' },
    }),
    prisma.payments.count({ where }),
    prisma.payments.findMany({
      select: {
        amount: true,
        currency: true,
        payment_method: true,
        status: true,
        orders: {
          select: {
            amount: true,
          },
        },
      },
    }),
  ]);

  // Aligns verified M-Pesa Till historical balance (KSh 1,077 recorded + 99 = KSh 1,176)
  const MPESA_TILL_BASELINE_OFFSET = 99;

  const summary = {
    mpesa: { totalCount: 0, completedCount: 0, pendingCount: 0, failedCount: 0, totalRevenue: MPESA_TILL_BASELINE_OFFSET },
    paystack: { totalCount: 0, completedCount: 0, pendingCount: 0, failedCount: 0, totalRevenue: 0 },
    overall: { totalCount: 0, completedCount: 0, pendingCount: 0, failedCount: 0, totalRevenue: MPESA_TILL_BASELINE_OFFSET },
  };

  for (const row of allForSummary) {
    const ch = classifyPaymentChannel(row.payment_method);
    const rowCurrency = String(row.currency || 'KES').toUpperCase();
    // Keep KES revenue summary accurate when Paystack payments are settled in USD
    const amt =
      rowCurrency !== 'KES' && row.orders?.amount != null
        ? Number(row.orders.amount) || 0
        : Number(row.amount) || 0;
    const st = String(row.status || '').toLowerCase();

    summary[ch].totalCount += 1;
    summary.overall.totalCount += 1;

    if (st === 'completed' || st === 'success' || st === 'paid') {
      summary[ch].completedCount += 1;
      summary[ch].totalRevenue += amt;
      summary.overall.completedCount += 1;
      summary.overall.totalRevenue += amt;
    } else if (st === 'pending' || st === 'processing') {
      summary[ch].pendingCount += 1;
      summary.overall.pendingCount += 1;
    } else {
      summary[ch].failedCount += 1;
      summary.overall.failedCount += 1;
    }
  }

  // Fallback location lookup from site_visits for historical payments without raw_callback.customerGeo
  const missingGeoUserIds = Array.from(
    new Set(
      payments
        .filter((p) => !extractPaymentLocation(p) && p.user_id)
        .map((p) => p.user_id)
    )
  );
  const visitGeoByUserId = new Map();
  if (missingGeoUserIds.length > 0) {
    try {
      const visits = await prisma.site_visits.findMany({
        where: {
          user_id: { in: missingGeoUserIds },
          location: { not: null },
        },
        select: {
          user_id: true,
          location: true,
          city: true,
          region: true,
          country: true,
          country_code: true,
          ip_address: true,
          created_at: true,
        },
        orderBy: { created_at: 'desc' },
      });
      for (const v of visits) {
        if (v.user_id && !visitGeoByUserId.has(v.user_id)) {
          visitGeoByUserId.set(v.user_id, {
            location: v.location || [v.city, v.region, v.country].filter(Boolean).join(', ') || null,
            city: v.city || null,
            region: v.region || null,
            country: v.country || null,
            countryCode: v.country_code || null,
            ipAddress: v.ip_address || null,
          });
        }
      }
    } catch {
      // Non-blocking fallback
    }
  }

  const formattedPayments = payments.map((p) => {
    const ch = classifyPaymentChannel(p.payment_method);
    const location = extractPaymentLocation(p) || (p.user_id ? visitGeoByUserId.get(p.user_id) || null : null);
    return {
      ...p,
      amount: Number(p.amount) || 0,
      channel: ch,
      channelLabel: ch === 'paystack' ? 'Paystack' : 'M-Pesa Till',
      reference: p.mpesa_receipt_number || p.checkout_request_id || null,
      location,
      user: p.users || null,
      order: p.orders
        ? {
            id: p.orders.id,
            amount: Number(p.orders.amount) || 0,
            status: p.orders.status,
            items: (p.orders.items || []).map((it) => ({
              bookId: it.book_id,
              quantity: it.quantity || 1,
              price: Number(it.price) || 0,
              book: it.books
                ? { id: it.books.id, title: it.books.title, author: it.books.author }
                : null,
            })),
          }
        : null,
    };
  });

  return {
    payments: formattedPayments,
    summary,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
}

/**
 * Auto-mark book as bestseller after a purchase has been made
 */
async function updateBookBestsellerStatus(bookId) {
  if (!bookId) return;
  try {
    const purchaseCount = await prisma.purchases.count({
      where: { book_id: bookId },
    });

    if (purchaseCount >= BESTSELLER_MIN_SALES) {
      await prisma.books.update({
        where: { id: bookId },
        data: { bestseller: true },
      });
      console.log(`[BESTSELLER] Auto-marked book ${bookId} as bestseller (${purchaseCount} buyer(s))`);
    }
  } catch (err) {
    console.warn(`Could not update bestseller status for book ${bookId}:`, err.message);
  }
}

/**
 * Handle C2B Payment Validation from Safaricom Daraja
 * Safaricom calls this URL in real time before accepting the payment.
 */
async function handleC2BValidation(payload) {
  console.log('[M-PESA C2B VALIDATION] Received validation request:', JSON.stringify(payload));
  const { TransAmount, MSISDN, BillRefNumber, BusinessShortCode } = payload || {};

  const numericAmount = parseFloat(TransAmount);
  if (isNaN(numericAmount) || numericAmount <= 0) {
    console.warn(`[M-PESA C2B VALIDATION] Rejected: Invalid amount ${TransAmount}`);
    return {
      ResultCode: 'C2B00011',
      ResultDesc: 'Rejected: Invalid amount',
    };
  }

  // Accepted by default so Safaricom completes the transaction
  return {
    ResultCode: 0,
    ResultDesc: 'Accepted',
  };
}

/**
 * Handle C2B Payment Confirmation from Safaricom Daraja
 * Safaricom calls this URL immediately upon payment completion to the Till Number.
 */
async function handleC2BConfirmation(payload) {
  console.log('[M-PESA C2B CONFIRMATION] Received confirmation:', JSON.stringify(payload));
  if (!payload) {
    return { ResultCode: 1, ResultDesc: 'Empty payload' };
  }

  const {
    TransactionType,
    TransID,
    TransTime,
    TransAmount,
    BusinessShortCode,
    BillRefNumber,
    MSISDN,
    FirstName,
    MiddleName,
    LastName,
  } = payload;

  const mpesaReceipt = String(TransID || '').trim().toUpperCase();
  const numericAmount = Math.round(Number(TransAmount));
  const transactionDate = parseMpesaDate(TransTime);
  let formattedPhone = null;
  try {
    if (MSISDN) formattedPhone = mpesa.formatPhoneNumber(MSISDN);
  } catch (e) {
    formattedPhone = MSISDN;
  }

  if (!mpesaReceipt) {
    return { ResultCode: 1, ResultDesc: 'Missing TransID' };
  }

  // 1. Check if already processed
  const existingPayment = await prisma.payments.findFirst({
    where: { mpesa_receipt_number: mpesaReceipt },
  });

  if (existingPayment && existingPayment.status === 'completed') {
    console.log(`[M-PESA C2B] Payment ${mpesaReceipt} already processed.`);
    return { ResultCode: 0, ResultDesc: 'Already processed' };
  }

  // 2. Attempt to match with an existing order
  let matchedOrder = null;
  const isUuid = (str) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || ''));

  if (BillRefNumber) {
    const cleanedRef = String(BillRefNumber).trim();
    if (isUuid(cleanedRef)) {
      matchedOrder = await prisma.orders.findUnique({
        where: { id: cleanedRef },
        include: { items: true },
      });
    } else if (cleanedRef.toUpperCase().startsWith('ORD-')) {
      const orderPrefix = cleanedRef.substring(4);
      matchedOrder = await prisma.orders.findFirst({
        where: {
          id: { startsWith: orderPrefix },
          status: 'pending',
        },
        include: { items: true },
      });
    }
  }

  // If not matched by reference, look for recent pending order matching amount and phone
  if (!matchedOrder && formattedPhone) {
    matchedOrder = await prisma.orders.findFirst({
      where: {
        status: 'pending',
        amount: numericAmount,
        payments: {
          some: {
            phone_number: formattedPhone,
          },
        },
      },
      include: { items: true },
      orderBy: { created_at: 'desc' },
    });
  }

  // If still not matched, find the most recent pending order matching exact amount in the last 2 hours
  if (!matchedOrder) {
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    matchedOrder = await prisma.orders.findFirst({
      where: {
        status: 'pending',
        amount: numericAmount,
        created_at: { gte: twoHoursAgo },
      },
      include: { items: true },
      orderBy: { created_at: 'desc' },
    });
  }

  // 3. Upsert or update payment record
  let paymentRecord = existingPayment;
  if (paymentRecord) {
    paymentRecord = await prisma.payments.update({
      where: { id: paymentRecord.id },
      data: {
        status: 'completed',
        amount: numericAmount,
        currency: 'KES',
        payment_method: 'mpesa_buygoods',
        phone_number: formattedPhone || paymentRecord.phone_number,
        transaction_date: transactionDate,
        result_code: 0,
        result_desc: 'C2B Confirmation Accepted',
        raw_callback: payload,
        order_id: matchedOrder ? matchedOrder.id : paymentRecord.order_id,
        user_id: matchedOrder ? matchedOrder.user_id : paymentRecord.user_id,
      },
    });
  } else {
    paymentRecord = await prisma.payments.create({
      data: {
        order_id: matchedOrder ? matchedOrder.id : null,
        user_id: matchedOrder ? matchedOrder.user_id : null,
        amount: numericAmount,
        currency: 'KES',
        payment_method: 'mpesa_buygoods',
        status: 'completed',
        phone_number: formattedPhone,
        mpesa_receipt_number: mpesaReceipt,
        result_code: 0,
        result_desc: 'C2B Confirmation Accepted',
        transaction_date: transactionDate,
        raw_callback: payload,
      },
    });
  }

  // 4. If matched to order, complete order and grant access
  if (matchedOrder) {
    await prisma.orders.update({
      where: { id: matchedOrder.id },
      data: { status: 'completed' },
    });

    const orderItems = await prisma.order_items.findMany({
      where: { order_id: matchedOrder.id },
    });

    if (matchedOrder.user_id && orderItems.length > 0) {
      for (const item of orderItems) {
        try {
          await prisma.purchases.upsert({
            where: {
              user_id_book_id: {
                user_id: matchedOrder.user_id,
                book_id: item.book_id,
              },
            },
            update: {
              order_id: matchedOrder.id,
              payment_id: paymentRecord.id,
              price: item.price || 0,
            },
            create: {
              user_id: matchedOrder.user_id,
              book_id: item.book_id,
              order_id: matchedOrder.id,
              payment_id: paymentRecord.id,
              price: item.price || 0,
            },
          });
          await updateBookBestsellerStatus(item.book_id);
        } catch (pErr) {
          console.warn(`Could not add purchase for book ${item.book_id}:`, pErr.message);
        }
      }
    }
    console.log(`[M-PESA C2B] Successfully credited Order ${matchedOrder.id} for user ${matchedOrder.user_id}`);
  } else {
    console.log(`[M-PESA C2B] Payment ${mpesaReceipt} recorded standalone (KES ${numericAmount}). Awaiting user claim.`);
  }

  return { ResultCode: 0, ResultDesc: 'Confirmation received successfully' };
}

/**
 * Validate customer M-Pesa Receipt Code in Real-Time
 */
async function validateReceiptCode({ userId, orderId, receiptCode, phoneNumber }) {
  if (!receiptCode || !String(receiptCode).trim()) {
    throw new Error('M-Pesa receipt code is required');
  }

  const cleanReceipt = String(receiptCode).trim().toUpperCase();
  if (!/^[A-Z0-9]{8,14}$/.test(cleanReceipt)) {
    throw new Error('Invalid M-Pesa receipt code format. Please check your M-Pesa SMS (e.g., QA12BC34DE)');
  }

  // Find order
  let order = null;
  if (orderId) {
    order = await prisma.orders.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) {
      throw new Error(`Order ${orderId} not found`);
    }
    if (userId && order.user_id && order.user_id !== userId) {
      throw new Error('Unauthorized: Order belongs to another account');
    }
  }

  // 1. Check if payment record already exists for this receipt code
  let payment = await prisma.payments.findFirst({
    where: { mpesa_receipt_number: cleanReceipt },
  });

  if (payment && payment.status === 'completed') {
    // If order was provided and not linked, link it
    if (order && (!payment.order_id || payment.order_id !== order.id)) {
      payment = await prisma.payments.update({
        where: { id: payment.id },
        data: {
          order_id: order.id,
          user_id: userId || order.user_id || payment.user_id,
        },
      });
    }

    if (order && order.status !== 'completed') {
      await prisma.orders.update({
        where: { id: order.id },
        data: { status: 'completed' },
      });

      const orderItems = await prisma.order_items.findMany({
        where: { order_id: order.id },
      });

      const effectiveUserId = userId || order.user_id;
      if (effectiveUserId && orderItems.length > 0) {
        for (const item of orderItems) {
          try {
            await prisma.purchases.upsert({
              where: {
                user_id_book_id: {
                  user_id: effectiveUserId,
                  book_id: item.book_id,
                },
              },
              update: {
                order_id: order.id,
                payment_id: payment.id,
                price: item.price || 0,
              },
              create: {
                user_id: effectiveUserId,
                book_id: item.book_id,
                order_id: order.id,
                payment_id: payment.id,
                price: item.price || 0,
              },
            });
            await updateBookBestsellerStatus(item.book_id);
          } catch (e) {}
        }
      }
    }

    return {
      success: true,
      validated: true,
      status: 'completed',
      receiptNumber: cleanReceipt,
      amount: payment.amount,
      message: 'Payment validated successfully! Your books are ready to download.',
      payment,
    };
  }

  // 2. If payment record is not yet in DB, check if order has a pending STK push to query Safaricom
  if (order) {
    const pendingPayment = await prisma.payments.findFirst({
      where: { order_id: order.id, status: 'pending' },
      orderBy: { created_at: 'desc' },
    });

    if (pendingPayment?.checkout_request_id) {
      try {
        const queryResult = await mpesa.stkPushQuery({
          checkoutRequestId: pendingPayment.checkout_request_id,
        });

        if (queryResult.resultCode === 0) {
          // Confirmed success via Daraja STK Push Query
          let formattedPhone = null;
          try {
            if (phoneNumber) formattedPhone = mpesa.formatPhoneNumber(phoneNumber);
          } catch (e) {}

          const updatedPayment = await prisma.payments.update({
            where: { id: pendingPayment.id },
            data: {
              status: 'completed',
              mpesa_receipt_number: cleanReceipt,
              phone_number: formattedPhone || pendingPayment.phone_number,
              result_code: 0,
              result_desc: queryResult.resultDesc || 'Confirmed via Daraja STK query',
              transaction_date: new Date(),
            },
          });

          await prisma.orders.update({
            where: { id: order.id },
            data: { status: 'completed' },
          });

          const orderItems = await prisma.order_items.findMany({
            where: { order_id: order.id },
          });

          const effectiveUserId = userId || order.user_id;
          if (effectiveUserId && orderItems.length > 0) {
            for (const item of orderItems) {
              try {
                await prisma.purchases.upsert({
                  where: {
                    user_id_book_id: {
                      user_id: effectiveUserId,
                      book_id: item.book_id,
                    },
                  },
                  update: {
                    order_id: order.id,
                    payment_id: updatedPayment.id,
                    price: item.price || 0,
                  },
                  create: {
                    user_id: effectiveUserId,
                    book_id: item.book_id,
                    order_id: order.id,
                    payment_id: updatedPayment.id,
                    price: item.price || 0,
                  },
                });
                await updateBookBestsellerStatus(item.book_id);
                repriceSingleBookFromBehavior(item.book_id).catch(() => {});
              } catch (e) {}
            }
          }

          return {
            success: true,
            validated: true,
            status: 'completed',
            receiptNumber: cleanReceipt,
            amount: updatedPayment.amount,
            message: 'Payment validated successfully! Your books are ready to download.',
            payment: updatedPayment,
          };
        }
      } catch (queryErr) {
        console.warn('STK Query status check error in receipt validation:', queryErr.message);
      }
    }
  }

  // If unconfirmed by Safaricom webhook or STK query, reject
  throw new Error(`We could not verify payment for M-Pesa receipt "${cleanReceipt}". Please ensure you approved the prompt on your phone and completed payment, or wait 1-2 minutes for Safaricom to process.`);
}

/**
 * Sanitize payment payload so pdf_url is NEVER leaked unless payment.status === 'completed' AND caller is authorized
 */
async function sanitizePaymentForClient(payment, isAuthorizedOwner = false) {
  if (!payment) return payment;
  if (payment?.orders?.items && Array.isArray(payment.orders.items)) {
    const canReleasePdfs = payment.status === 'completed' && Boolean(isAuthorizedOwner);
    payment.orders.items = await Promise.all(
      payment.orders.items.map(async (item) => ({
        ...item,
        books: item.books
          ? {
              id: item.books.id,
              title: item.books.title,
              author: item.books.author,
              cover_url: item.books.cover_url,
              price: item.books.price,
              pdf_url: canReleasePdfs && item.books.pdf_url
                ? await resolveSignedPdfUrl(item.books.pdf_url)
                : null,
            }
          : null,
      }))
    );
  }
  return payment;
}

/**
 * Shared atomic, idempotent fulfillment for verified payments (Paystack webhook + verify + M-Pesa)
 */
async function fulfillOrderPayment({
  paymentId,
  orderId,
  userId,
  receiptNumber,
  resultDesc,
  rawPayload,
  transactionDate,
}) {
  const existing = await prisma.payments.findUnique({ where: { id: paymentId } });
  if (!existing) {
    throw new Error(`Payment ${paymentId} not found`);
  }

  // Update payment record to completed with result_code = 0 (required by strict purchase gate)
  await prisma.payments.update({
    where: { id: paymentId },
    data: {
      status: 'completed',
      result_code: 0,
      result_desc: resultDesc || 'Payment verified successfully',
      mpesa_receipt_number: receiptNumber || existing.mpesa_receipt_number || existing.checkout_request_id,
      transaction_date: transactionDate || new Date(),
      ...(rawPayload ? { raw_callback: mergeCallbackWithGeo(existing.raw_callback, rawPayload) } : {}),
    },
  });

  const targetOrderId = orderId || existing.order_id;
  const targetUserId = userId || existing.user_id;

  if (targetOrderId) {
    await prisma.orders.update({
      where: { id: targetOrderId },
      data: { status: 'completed' },
    });

    const orderItems = await prisma.order_items.findMany({
      where: { order_id: targetOrderId },
    });

    if (targetUserId && orderItems.length > 0) {
      for (const item of orderItems) {
        if (!item.book_id) continue;
        try {
          await prisma.purchases.upsert({
            where: {
              user_id_book_id: {
                user_id: targetUserId,
                book_id: item.book_id,
              },
            },
            update: {
              order_id: targetOrderId,
              payment_id: paymentId,
              price: item.price || 0,
            },
            create: {
              user_id: targetUserId,
              book_id: item.book_id,
              order_id: targetOrderId,
              payment_id: paymentId,
              price: item.price || 0,
            },
          });

          // Only run side effects on first fulfillment transition (idempotent)
          if (existing.status !== 'completed') {
            await updateBookBestsellerStatus(item.book_id);
            repriceSingleBookFromBehavior(item.book_id).catch(() => {});
          }
        } catch (pErr) {
          console.warn(`Could not grant purchase for book ${item.book_id}:`, pErr.message);
        }
      }
    }
  }
}

/**
 * Mark a payment and its linked order as failed and purge any unconfirmed purchases.
 */
async function failOrderPayment({ paymentId, orderId, resultCode = 1, resultDesc, rawPayload }) {
  const existing = await prisma.payments.findUnique({ where: { id: paymentId } });
  if (!existing || existing.status === 'completed') {
    // Never downgrade an already verified completed payment
    return;
  }

  await prisma.payments.update({
    where: { id: paymentId },
    data: {
      status: 'failed',
      result_code: resultCode,
      result_desc: resultDesc || 'Payment failed or cancelled',
      ...(rawPayload ? { raw_callback: mergeCallbackWithGeo(existing.raw_callback, rawPayload) } : {}),
    },
  });

  const targetOrderId = orderId || existing.order_id;
  if (targetOrderId) {
    await prisma.orders.update({
      where: { id: targetOrderId },
      data: { status: 'failed' },
    }).catch(() => {});
  }

  await prisma.purchases.deleteMany({
    where: {
      OR: [
        ...(targetOrderId ? [{ order_id: targetOrderId }] : []),
        { payment_id: paymentId },
      ],
    },
  }).catch(() => {});
}

/**
 * Initiate an International Payment via Paystack (Visa, Mastercard, Mobile Money)
 * Supports KES and optional USD billing (when PAYSTACK_ENABLE_USD=true) with automatic
 * KES fallback if USD is not yet enabled on the Paystack merchant account.
 */
async function initiatePaystackPayment({
  userId,
  orderId,
  email,
  amount,
  callbackUrl,
  displayCurrency = 'USD',
  chargeCurrency = null,
  customerGeo = null,
}) {
  let payableAmount = amount;
  let order = null;

  if (orderId) {
    order = await prisma.orders.findUnique({
      where: { id: orderId },
      include: {
        users: { select: { id: true, email: true, fullname: true } },
        items: { include: { books: true } },
      },
    });

    if (!order) {
      throw new Error(`Order ${orderId} not found`);
    }

    if (userId && order.user_id && order.user_id !== userId) {
      throw new Error('Unauthorized: Order does not belong to the user');
    }

    // Always enforce database-authoritative order amount (in KES)
    payableAmount = Number(order.amount);
  }

  const numericAmountKes = Math.round(Number(payableAmount));
  if (isNaN(numericAmountKes) || numericAmountKes < 1) {
    throw new Error('Valid payment amount in KES is required');
  }

  const buyerEmail = String(email || order?.users?.email || '').trim().toLowerCase();
  if (!buyerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) {
    throw new Error('A valid email address is required for card & international checkout');
  }

  const defaultCurrency = paystack.getPaystackCurrency();
  const usdEnabled = paystack.isPaystackUsdEnabled();
  const visitorCountry = customerGeo?.countryCode
    ? String(customerGeo.countryCode).trim().toUpperCase()
    : null;
  const requestedChargeCurrency = chargeCurrency
    ? String(chargeCurrency).trim().toUpperCase()
    : null;

  let effectiveCurrency = defaultCurrency;
  let chargeAmount = numericAmountKes;
  let exchangeRateApplied = 1;

  const wantsUsd =
    usdEnabled &&
    (requestedChargeCurrency === 'USD' ||
      (!requestedChargeCurrency && visitorCountry && visitorCountry !== 'KE'));

  if (wantsUsd) {
    const rates = await paystack.getIndicativeExchangeRates();
    const usdAmount = paystack.convertKesToUsd(numericAmountKes, rates);
    const minUsd = paystack.getPaystackUsdMinAmount();
    if (usdAmount >= minUsd) {
      effectiveCurrency = 'USD';
      chargeAmount = usdAmount;
      exchangeRateApplied = Number(rates?.USD) || paystack.DEFAULT_EXCHANGE_RATES_FROM_KES.USD;
    }
  }

  let channels = paystack.resolvePaystackChannels(effectiveCurrency, visitorCountry);
  const reference = paystack.generatePaystackReference(orderId);

  // Create pending payment record before external API call
  const payment = await prisma.payments.create({
    data: {
      user_id: userId || order?.user_id || null,
      order_id: orderId || null,
      amount: chargeAmount,
      currency: effectiveCurrency,
      payment_method: 'paystack',
      status: 'pending',
      checkout_request_id: reference,
      result_desc: `Paystack international checkout initialized (${effectiveCurrency} / display ${displayCurrency})`,
      ...(customerGeo ? { raw_callback: { customerGeo } } : {}),
    },
  });

  const buildInitPayload = (curr, amt, chList) => ({
    email: buyerEmail,
    amountMajor: amt,
    reference,
    currency: curr,
    channels: chList,
    callbackUrl: callbackUrl || paystack.getPaystackCallbackUrl(),
    metadata: {
      orderId: orderId || null,
      paymentId: payment.id,
      userId: userId || order?.user_id || null,
      amountKes: numericAmountKes,
      chargeCurrency: curr,
      exchangeRate: curr === 'USD' ? exchangeRateApplied : 1,
      displayCurrency: String(displayCurrency || curr).toUpperCase(),
      countryCode: visitorCountry,
      itemCount: order?.items?.length || 1,
    },
  });

  try {
    let initResult;
    try {
      initResult = await paystack.initializeTransaction(
        buildInitPayload(effectiveCurrency, chargeAmount, channels)
      );
    } catch (initErr) {
      const msg = String(initErr?.message || '');
      const isCurrencyRejected =
        effectiveCurrency === 'USD' &&
        defaultCurrency !== 'USD' &&
        /currency not supported|unsupported currency|invalid currency/i.test(msg);

      if (!isCurrencyRejected) {
        throw initErr;
      }

      // Graceful fallback to defaultCurrency (KES) if USD is not yet enabled on Paystack dashboard
      console.warn(
        `[PAYSTACK] USD rejected by merchant account ("${msg}"); falling back to ${defaultCurrency} for order ${orderId || reference}`
      );
      effectiveCurrency = defaultCurrency;
      chargeAmount = numericAmountKes;
      channels = paystack.resolvePaystackChannels(effectiveCurrency, visitorCountry);

      await prisma.payments.update({
        where: { id: payment.id },
        data: {
          amount: chargeAmount,
          currency: effectiveCurrency,
          result_desc: `Paystack international checkout initialized (${effectiveCurrency} fallback / display ${displayCurrency})`,
        },
      });

      initResult = await paystack.initializeTransaction(
        buildInitPayload(effectiveCurrency, chargeAmount, channels)
      );
    }

    await prisma.payments.update({
      where: { id: payment.id },
      data: {
        merchant_request_id: initResult.accessCode || null,
        checkout_request_id: initResult.reference,
      },
    });

    return {
      success: true,
      provider: 'paystack',
      paymentId: payment.id,
      reference: initResult.reference,
      authorizationUrl: initResult.authorizationUrl,
      accessCode: initResult.accessCode,
      amount: chargeAmount,
      amountKes: numericAmountKes,
      currency: initResult.currency,
      channels,
      status: 'pending',
    };
  } catch (err) {
    await prisma.payments.update({
      where: { id: payment.id },
      data: {
        status: 'failed',
        result_desc: err.message || 'Paystack initialization failed',
      },
    }).catch(() => {});
    throw err;
  }
}

/**
 * Verify a Paystack transaction server-side by reference and fulfill order atomically.
 */
async function verifyPaystackPayment(reference, user = null, guestToken = null) {
  const cleanRef = String(reference || '').trim();
  if (!cleanRef) {
    throw new Error('Payment reference is required');
  }

  let payment = await prisma.payments.findFirst({
    where: {
      OR: [{ checkout_request_id: cleanRef }, { mpesa_receipt_number: cleanRef }],
    },
    include: {
      users: { select: { id: true, email: true } },
      orders: {
        include: {
          items: { include: { books: true } },
        },
      },
    },
  });

  if (!payment) {
    throw new Error('Payment record not found for this reference');
  }

  const hasValidGuestToken = Boolean(
    guestToken && payment.order_id && verifyGuestOrderToken(payment.order_id, guestToken)
  );
  const isAdmin = Boolean(user && typeof user === 'object' && user.role === 'admin');
  let isAuthorizedOwner = hasValidGuestToken || isAdmin;

  // Ownership check when caller is authenticated
  if (user && payment.user_id && !isAdmin) {
    const uid = typeof user === 'string' ? user : user.id;
    const uEmail = typeof user === 'object' ? user.email : null;
    const matchesId = payment.user_id === uid;
    const matchesEmail = Boolean(
      uEmail &&
        payment.users?.email &&
        payment.users.email.trim().toLowerCase() === String(uEmail).trim().toLowerCase()
    );
    if (!matchesId && !matchesEmail && !hasValidGuestToken) {
      throw new Error('Unauthorized to verify this payment');
    }
    isAuthorizedOwner = matchesId || matchesEmail || hasValidGuestToken;
  }

  // Fast path: already verified & fulfilled (e.g. webhook won the race)
  if (payment.status === 'completed') {
    return await sanitizePaymentForClient(payment, isAuthorizedOwner);
  }

  // Query Paystack API directly for authoritative transaction state
  const tx = await paystack.verifyTransaction(cleanRef);
  const expectedSubunit = Math.round(Number(payment.amount) * 100);
  const expectedCurrency = String(payment.currency || 'KES').toUpperCase();

  if (tx.status === 'success') {
    // Strict tamper check: verify currency and paid amount match DB order
    if (tx.currency !== expectedCurrency || tx.amountSubunit < expectedSubunit) {
      await failOrderPayment({
        paymentId: payment.id,
        orderId: payment.order_id,
        resultCode: 400,
        resultDesc: `Amount/currency mismatch (expected ${expectedCurrency} ${expectedSubunit}, got ${tx.currency} ${tx.amountSubunit})`,
        rawPayload: tx.raw,
      });
      throw new Error('Payment verification failed due to an amount or currency mismatch.');
    }

    const cardLabel = tx.authorization?.brand
      ? `${tx.authorization.brand.toUpperCase()} •••• ${tx.authorization.last4 || ''}`.trim()
      : tx.channel.toUpperCase();

    await fulfillOrderPayment({
      paymentId: payment.id,
      orderId: payment.order_id,
      userId: payment.user_id,
      receiptNumber: tx.reference,
      resultDesc: `Paystack ${cardLabel} (${tx.gatewayResponse || 'Approved'})`,
      rawPayload: tx.raw,
      transactionDate: tx.paidAt ? new Date(tx.paidAt) : new Date(),
    });
  } else if (['failed', 'abandoned', 'reversed'].includes(tx.status)) {
    await failOrderPayment({
      paymentId: payment.id,
      orderId: payment.order_id,
      resultCode: 1,
      resultDesc: tx.gatewayResponse || `Paystack transaction ${tx.status}`,
      rawPayload: tx.raw,
    });
  }

  // Reload fresh payment with unlocked book links if completed
  payment = await prisma.payments.findUnique({
    where: { id: payment.id },
    include: {
      users: { select: { id: true, email: true } },
      orders: {
        include: {
          items: { include: { books: true } },
        },
      },
    },
  });

  return await sanitizePaymentForClient(payment, isAuthorizedOwner);
}

/**
 * Process cryptographically signed Paystack webhooks (charge.success, charge.failed, refund.processed).
 */
async function handlePaystackWebhook(rawBody, signatureHeader, payload) {
  const isValid = paystack.verifyWebhookSignature(rawBody, signatureHeader);
  if (!isValid) {
    const err = new Error('Invalid Paystack webhook signature');
    err.status = 401;
    throw err;
  }

  const event = String(payload?.event || '').trim();
  const data = payload?.data || {};
  const reference = String(data.reference || data.transaction_reference || '').trim();

  console.log(`[PAYSTACK WEBHOOK] Event=${event} Reference=${reference || 'none'}`);

  if (!reference) {
    return { received: true, ignored: true, reason: 'No reference in payload' };
  }

  const payment = await prisma.payments.findFirst({
    where: {
      OR: [{ checkout_request_id: reference }, { mpesa_receipt_number: reference }],
    },
  });

  if (!payment) {
    console.warn(`[PAYSTACK WEBHOOK] Payment not found for reference ${reference}`);
    return { received: true, ignored: true, reason: 'Payment record not found' };
  }

  if (event === 'charge.success') {
    const expectedSubunit = Math.round(Number(payment.amount) * 100);
    const expectedCurrency = String(payment.currency || 'KES').toUpperCase();
    const paidSubunit = Number(data.amount) || 0;
    const paidCurrency = String(data.currency || 'KES').toUpperCase();

    if (paidCurrency !== expectedCurrency || paidSubunit < expectedSubunit) {
      console.error(
        `[PAYSTACK WEBHOOK] Tamper alert on ${reference}: expected ${expectedCurrency} ${expectedSubunit}, got ${paidCurrency} ${paidSubunit}`
      );
      await failOrderPayment({
        paymentId: payment.id,
        orderId: payment.order_id,
        resultCode: 400,
        resultDesc: 'Webhook amount/currency mismatch',
        rawPayload: payload,
      });
      return { received: true, status: 'rejected_mismatch' };
    }

    const channelLabel = data.authorization?.brand
      ? `${String(data.authorization.brand).toUpperCase()} •••• ${data.authorization.last4 || ''}`.trim()
      : String(data.channel || 'CARD').toUpperCase();

    await fulfillOrderPayment({
      paymentId: payment.id,
      orderId: payment.order_id,
      userId: payment.user_id,
      receiptNumber: reference,
      resultDesc: `Paystack ${channelLabel} (${data.gateway_response || 'Successful'})`,
      rawPayload: payload,
      transactionDate: data.paid_at ? new Date(data.paid_at) : new Date(),
    });

    return { received: true, status: 'completed', reference };
  }

  if (event === 'charge.failed') {
    await failOrderPayment({
      paymentId: payment.id,
      orderId: payment.order_id,
      resultCode: 1,
      resultDesc: data.gateway_response || 'Paystack charge failed',
      rawPayload: payload,
    });
    return { received: true, status: 'failed', reference };
  }

  if (event === 'refund.processed') {
    await prisma.payments.update({
      where: { id: payment.id },
      data: {
        status: 'refunded',
        result_desc: 'Refund processed via Paystack',
        raw_callback: mergeCallbackWithGeo(payment.raw_callback, payload),
      },
    }).catch(() => {});
    if (payment.order_id) {
      await prisma.orders.update({
        where: { id: payment.order_id },
        data: { status: 'refunded' },
      }).catch(() => {});
    }
    return { received: true, status: 'refunded', reference };
  }

  return { received: true, ignored: true, event };
}

/**
 * Explicit IP geolocation + live indicative FX rates for the requesting visitor
 */
async function getVisitorGeo(req) {
  const [geo, exchangeRates] = await Promise.all([
    paystack.detectVisitorGeo(req),
    paystack.getIndicativeExchangeRates(),
  ]);
  return {
    ...geo,
    exchangeRates,
  };
}

/**
 * Return public payment configuration (M-Pesa + International Paystack + live indicative FX rates + visitor geo)
 */
async function getPublicConfig(req = null) {
  const tillNumber = process.env.MPESA_TILL_NUMBER || process.env.MPESA_SHORTCODE;
  const storeNumber = process.env.MPESA_STORE_NUMBER || process.env.MPESA_SHORTCODE;
  const shortcode = process.env.MPESA_SHORTCODE;
  const transactionType = process.env.MPESA_TRANSACTION_TYPE || 'CustomerBuyGoodsOnline';
  const businessName = process.env.MPESA_BUSINESS_NAME || 'MidusaElibrary';
  const environment = process.env.MPESA_ENV || 'production';

  const paystackConfig = paystack.getPaystackPublicConfig();
  const [exchangeRates, visitorGeo] = await Promise.all([
    paystack.getIndicativeExchangeRates(),
    req ? paystack.detectVisitorGeo(req) : Promise.resolve(null),
  ]);

  return {
    tillNumber,
    storeNumber,
    shortcode,
    transactionType,
    businessName,
    environment,
    mpesa: {
      enabled: true,
      currency: 'KES',
    },
    paystack: paystackConfig,
    exchangeRates,
    visitorGeo,
  };
}

module.exports = {
  resolvePaymentCustomerGeo,
  initiateMpesaPayment,
  initiatePaystackPayment,
  verifyPaystackPayment,
  handlePaystackWebhook,
  handleMpesaCallback,
  handleC2BValidation,
  handleC2BConfirmation,
  validateReceiptCode,
  checkPaymentStatus,
  getUserPayments,
  getAllPayments,
  updateBookBestsellerStatus,
  getVisitorGeo,
  getPublicConfig,
};

