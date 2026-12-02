import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE_NAME = 'journal_session';
export const SESSION_TTL_SECONDS = 8 * 60 * 60;

const GEMINI_MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1';
const LOGIN_RATE_LIMIT_MAX = 5;
const LOGIN_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const loginRateLimits = new Map();

export function getGeminiApiKey() {
  return normalizeApiKey(process.env.GEMINI_API_KEY);
}

export function normalizeApiKey(raw) {
  if (typeof raw !== 'string') {
    return '';
  }
  let value = raw.trim();
  // Снимаем префикс вида GEMINI_API_KEY=, если пользователь вставил строку целиком
  const separatorIndex = value.indexOf('=');
  if (separatorIndex > 0 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(value.slice(0, separatorIndex).trim())) {
    value = value.slice(separatorIndex + 1).trim();
  }
  // Снимаем возможные обрамляющие кавычки из .env или панели переменных окружения
  return value.replace(/^(['"])(.*)\1$/, '$2').trim();
}

export function getClientIp(req) {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function consumeLoginRateLimit(clientKey, now = Date.now()) {
  // Ограничение частоты попыток входа в рамках warm-инстанса (best-effort)
  for (const [key, entry] of loginRateLimits.entries()) {
    if (now >= entry.resetAt) {
      loginRateLimits.delete(key);
    }
  }

  const bucketKey = createHash('sha256').update(String(clientKey || 'unknown')).digest('hex');
  const existing = loginRateLimits.get(bucketKey);

  if (!existing || now >= existing.resetAt) {
    loginRateLimits.set(bucketKey, { count: 1, resetAt: now + LOGIN_RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= LOGIN_RATE_LIMIT_MAX) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000))
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetLoginRateLimit(clientKey) {
  const bucketKey = createHash('sha256').update(String(clientKey || 'unknown')).digest('hex');
  loginRateLimits.delete(bucketKey);
}

export function clearAllLoginRateLimits() {
  loginRateLimits.clear();
}

export function getJournalStorageKey(apiKey) {
  // Необратимый SHA-256 ключ вместо base64, чтобы секрет не восстанавливался из панели KV
  const hash = createHash('sha256').update(String(apiKey)).digest('hex');
  return `journal_v2_${hash}`;
}

export function getLegacyJournalStorageKey(apiKey) {
  return `journal_${Buffer.from(String(apiKey)).toString('base64')}`;
}

export function secretsMatch(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string' || !expected) {
    return false;
  }

  const providedBytes = Buffer.from(provided, 'utf8');
  const expectedBytes = Buffer.from(expected, 'utf8');
  const providedHash = createHash('sha256').update(providedBytes).digest();
  const expectedHash = createHash('sha256').update(expectedBytes).digest();
  const hashesMatch = timingSafeEqual(providedHash, expectedHash);

  return hashesMatch && providedBytes.length === expectedBytes.length;
}

export async function verifyGeminiLoginKey(provided, expected, fetcher = fetch) {
  if (!expected) {
    return 'not_configured';
  }
  if (!provided || !secretsMatch(provided, expected)) {
    return 'identity_mismatch';
  }

  try {
    const response = await fetcher(GEMINI_MODELS_URL, {
      headers: { 'x-goog-api-key': provided },
      signal: AbortSignal.timeout(8_000)
    });

    if ([400, 401, 403].includes(response.status)) {
      return 'invalid_key';
    }
    if (!response.ok) {
      return 'unavailable';
    }

    const body = await response.json();
    return Array.isArray(body?.models) && body.models.length > 0 ? 'valid' : 'invalid_key';
  } catch {
    return 'unavailable';
  }
}

export function createSessionToken(secret, now = Date.now()) {
  const issuedAt = Math.floor(now / 1000);
  const payload = Buffer.from(JSON.stringify({
    sub: 'owner',
    iat: issuedAt,
    exp: issuedAt + SESSION_TTL_SECONDS
  })).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');

  return `${payload}.${signature}`;
}

export function verifySessionToken(token, secret, now = Date.now()) {
  try {
    const [payload, signature, ...extraParts] = token.split('.');
    if (!payload || !signature || extraParts.length > 0) {
      return false;
    }

    const suppliedSignature = Buffer.from(signature, 'base64url');
    const expectedSignature = createHmac('sha256', secret).update(payload).digest();
    if (suppliedSignature.length !== expectedSignature.length || !timingSafeEqual(suppliedSignature, expectedSignature)) {
      return false;
    }

    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const currentTime = Math.floor(now / 1000);
    return session.sub === 'owner' &&
      Number.isInteger(session.iat) &&
      Number.isInteger(session.exp) &&
      session.iat <= currentTime + 60 &&
      session.exp > currentTime &&
      session.exp > session.iat &&
      session.exp - session.iat <= SESSION_TTL_SECONDS;
  } catch {
    return false;
  }
}

function readCookie(req, name) {
  const parsedCookie = req.cookies?.[name];
  if (typeof parsedCookie === 'string') {
    return parsedCookie;
  }

  const cookieHeader = req.headers?.cookie;
  if (typeof cookieHeader !== 'string') {
    return '';
  }

  const prefix = `${name}=`;
  const cookie = cookieHeader.split(';').map(part => part.trim()).find(part => part.startsWith(prefix));
  return cookie ? cookie.slice(prefix.length) : '';
}

export function hasValidSession(req, secret = getGeminiApiKey(), now = Date.now()) {
  return Boolean(secret && verifySessionToken(readCookie(req, SESSION_COOKIE_NAME), secret, now));
}

export function isSameOrigin(req) {
  const origin = req.headers?.origin;
  const host = req.headers?.['x-forwarded-host']?.split(',')[0].trim() || req.headers?.host;
  const forwardedProtocol = req.headers?.['x-forwarded-proto']?.split(',')[0].trim();
  const protocol = forwardedProtocol || (req.socket?.encrypted ? 'https' : 'http');

  if (typeof origin !== 'string' || typeof host !== 'string') {
    return false;
  }

  try {
    return new URL(origin).origin === new URL(`${protocol}://${host}`).origin;
  } catch {
    return false;
  }
}

export function isSecureRequest(req) {
  const protocol = req.headers?.['x-forwarded-proto']?.split(',')[0].trim();
  return protocol ? protocol === 'https' : Boolean(req.socket?.encrypted);
}

export function sessionCookie(token, secure) {
  return `${SESSION_COOKIE_NAME}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_SECONDS}${secure ? '; Secure' : ''}`;
}

export function expiredSessionCookie(secure) {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure ? '; Secure' : ''}`;
}