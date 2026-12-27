const axios = require('axios');
const { getCache, setCache } = require('../config/redis');

const GEO_CACHE_TTL_SECONDS = 24 * 60 * 60; // 24 hours

function normalizeIp(rawIp) {
  if (!rawIp) return '';
  let ip = String(rawIp).trim();
  // Strip IPv4-mapped IPv6 prefix
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  // Remove port if present on IPv4 (e.g. 1.2.3.4:5678)
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.split(':')[0];
  }
  return ip;
}

function isPrivateOrLocalIp(ip) {
  const clean = normalizeIp(ip);
  if (!clean) return true;
  if (
    clean === '::1' ||
    clean === '127.0.0.1' ||
    clean === 'localhost' ||
    clean === '0.0.0.0' ||
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    clean.startsWith('169.254.') ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('fe80:')
  ) {
    return true;
  }
  // 172.16.0.0 - 172.31.255.255
  const match172 = clean.match(/^172\.(\d+)\./);
  if (match172) {
    const secondOctet = parseInt(match172[1], 10);
    if (secondOctet >= 16 && secondOctet <= 31) return true;
  }
  return false;
}

/**
 * Extract the real client IP address from reverse proxy headers or Express req.ip.
 */
function extractClientIp(req) {
  const headers = req?.headers || {};
  const candidates = [];

  const pushHeader = (val) => {
    if (!val) return;
    const str = Array.isArray(val) ? val.join(',') : String(val);
    str.split(',').forEach((part) => {
      const cleaned = normalizeIp(part);
      if (cleaned) candidates.push(cleaned);
    });
  };

  pushHeader(headers['cf-connecting-ip']);
  pushHeader(headers['true-client-ip']);
  pushHeader(headers['x-vercel-forwarded-for']);
  pushHeader(headers['x-forwarded-for']);
  pushHeader(headers['x-real-ip']);
  if (req?.ip) candidates.push(normalizeIp(req.ip));
  if (req?.socket?.remoteAddress) candidates.push(normalizeIp(req.socket.remoteAddress));

  const publicIp = candidates.find((ip) => ip && !isPrivateOrLocalIp(ip));
  return publicIp || candidates[0] || 'Unknown';
}

/**
 * Parse a User-Agent string into human-readable device type, browser, and OS.
 */
function parseUserAgent(rawUa) {
  const ua = String(rawUa || '').trim();
  if (!ua) {
    return {
      deviceType: 'Unknown',
      browser: 'Unknown',
      os: 'Unknown',
      summary: 'Unknown Device',
    };
  }

  // Bot detection
  const isBot = /bot|crawl|spider|slurp|mediapartners|bingpreview|lighthouse|headless|curl|wget|python-requests|postman/i.test(ua);

  // Device type
  let deviceType = 'Desktop';
  if (isBot) {
    deviceType = 'Bot';
  } else if (/ipad|tablet|playbook|silk|(android(?!.*mobi))/i.test(ua)) {
    deviceType = 'Tablet';
  } else if (/mobile|iphone|ipod|android.*mobile|blackberry|iemobile|opera mini|windows phone/i.test(ua)) {
    deviceType = 'Mobile';
  }

  // Operating System
  let os = 'Unknown OS';
  if (/windows nt 10\.0/i.test(ua)) os = 'Windows';
  else if (/windows nt/i.test(ua)) os = 'Windows';
  else if (/iphone|ipod/i.test(ua)) os = 'iOS';
  else if (/ipad/i.test(ua)) os = 'iPadOS';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/cros/i.test(ua)) os = 'ChromeOS';
  else if (/linux/i.test(ua)) os = 'Linux';

  // Browser
  let browser = 'Unknown Browser';
  if (/edg\/|edge\/|edga\/|edgios\//i.test(ua)) browser = 'Edge';
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
  else if (/samsungbrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/crios|chrome/i.test(ua) && !/edg/i.test(ua)) browser = 'Chrome';
  else if (/safari/i.test(ua) && !/chrome|crios|android/i.test(ua)) browser = 'Safari';
  else if (isBot) browser = 'Automated Client';

  const summary =
    deviceType === 'Bot'
      ? `Bot · ${browser}`
      : `${deviceType} · ${browser} on ${os}`;

  return { deviceType, browser, os, summary };
}

function formatLocationString({ city, region, country, countryCode }) {
  const parts = [];
  if (city) parts.push(city);
  if (region && region.toLowerCase() !== String(city || '').toLowerCase() && region.toLowerCase() !== String(country || '').toLowerCase()) {
    parts.push(region);
  }
  if (country) parts.push(country);
  else if (countryCode) parts.push(countryCode);
  return parts.join(', ') || 'Unknown';
}

function safeDecodeHeader(val) {
  if (!val) return '';
  try {
    return decodeURIComponent(String(val)).trim();
  } catch {
    return String(val).trim();
  }
}

/**
 * Resolve IP address to geographic location with Redis/memory caching.
 * Priority:
 * 1. Local/private IP check
 * 2. Cached IP lookup (24h)
 * 3. External IP geolocation API (ipwho.is with ipapi.co fallback)
 * 4. Proxy/Edge headers or client-reported Vercel /api/geo fallback
 */
async function resolveIpLocation(ipAddress, proxyGeo = {}, clientGeo = {}) {
  const ip = normalizeIp(ipAddress);

  const fallbackCity = safeDecodeHeader(proxyGeo.city || clientGeo.city || '');
  const fallbackRegion = safeDecodeHeader(proxyGeo.region || clientGeo.region || '');
  const fallbackCountryCode = String(proxyGeo.countryCode || clientGeo.countryCode || '').trim().toUpperCase();
  const fallbackCountry = safeDecodeHeader(proxyGeo.country || clientGeo.countryName || '');

  if (!ip || ip === 'Unknown' || isPrivateOrLocalIp(ip)) {
    if (fallbackCity || fallbackCountry || fallbackCountryCode) {
      return {
        city: fallbackCity,
        region: fallbackRegion,
        country: fallbackCountry || fallbackCountryCode,
        countryCode: fallbackCountryCode,
        location: formatLocationString({
          city: fallbackCity,
          region: fallbackRegion,
          country: fallbackCountry,
          countryCode: fallbackCountryCode,
        }),
      };
    }
    return {
      city: 'Localhost',
      region: '',
      country: 'Local Network',
      countryCode: '',
      location: 'Local / Private Network',
    };
  }

  // Check cache first
  const cacheKey = `geo:ip:${ip}`;
  try {
    const cached = await getCache(cacheKey);
    if (cached && cached.location) {
      return cached;
    }
  } catch {
    // Ignore cache read error
  }

  // Try primary fast HTTPS IP geolocation lookup (ipwho.is — free, no key required)
  let resolved = null;
  try {
    const { data } = await axios.get(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      timeout: 2500,
      headers: { Accept: 'application/json' },
    });
    if (data && data.success !== false && (data.country || data.city)) {
      resolved = {
        city: String(data.city || '').trim(),
        region: String(data.region || '').trim(),
        country: String(data.country || '').trim(),
        countryCode: String(data.country_code || '').trim().toUpperCase(),
      };
      resolved.location = formatLocationString(resolved);
    }
  } catch {
    // Fall through to secondary lookup or fallback headers
  }

  // Secondary fallback: ipapi.co
  if (!resolved) {
    try {
      const { data } = await axios.get(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {
        timeout: 2500,
        headers: { Accept: 'application/json', 'User-Agent': 'MidusaElibrary/2.0' },
      });
      if (data && !data.error && (data.country_name || data.city)) {
        resolved = {
          city: String(data.city || '').trim(),
          region: String(data.region || '').trim(),
          country: String(data.country_name || '').trim(),
          countryCode: String(data.country_code || '').trim().toUpperCase(),
        };
        resolved.location = formatLocationString(resolved);
      }
    } catch {
      // Fall through to header/client fallback
    }
  }

  // Fallback to Vercel/Cloudflare headers or client-reported /api/geo
  if (!resolved && (fallbackCity || fallbackCountry || fallbackCountryCode)) {
    resolved = {
      city: fallbackCity,
      region: fallbackRegion,
      country: fallbackCountry || fallbackCountryCode,
      countryCode: fallbackCountryCode,
      location: formatLocationString({
        city: fallbackCity,
        region: fallbackRegion,
        country: fallbackCountry,
        countryCode: fallbackCountryCode,
      }),
    };
  }

  if (!resolved) {
    resolved = {
      city: '',
      region: '',
      country: '',
      countryCode: '',
      location: 'Unknown',
    };
  }

  // Only cache meaningful results
  if (resolved.location && resolved.location !== 'Unknown') {
    try {
      await setCache(cacheKey, resolved, GEO_CACHE_TTL_SECONDS);
    } catch {
      // Ignore cache write error
    }
  }

  return resolved;
}

module.exports = {
  normalizeIp,
  isPrivateOrLocalIp,
  extractClientIp,
  parseUserAgent,
  resolveIpLocation,
  formatLocationString,
};
