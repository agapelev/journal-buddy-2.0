import {
  consumeLoginRateLimit,
  createSessionToken,
  getClientIp,
  getGeminiApiKey,
  isSameOrigin,
  isSecureRequest,
  resetLoginRateLimit,
  sessionCookie,
  verifyGeminiLoginKey
} from '../../src/server/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  res.setHeader('Cache-Control', 'private, no-store');
  if (!isSameOrigin(req)) {
    return res.status(403).json({ error: 'Request rejected' });
  }

  const expectedKey = getGeminiApiKey();
  if (!expectedKey) {
    return res.status(503).json({ error: 'Authorization is not configured' });
  }

  const clientIp = getClientIp(req);
  const rateLimit = consumeLoginRateLimit(clientIp);
  if (!rateLimit.allowed) {
    res.setHeader('Retry-After', String(rateLimit.retryAfterSeconds));
    return res.status(429).json({ error: 'Too many login attempts' });
  }

  const providedKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  if (!providedKey || providedKey.length > 512) {
    return res.status(401).json({ error: 'Key verification failed' });
  }

  // Двухэтапная серверная проверка: 1) идентичность с эталоном, 2) валидность в Google AI
  const verification = await verifyGeminiLoginKey(providedKey, expectedKey);
  if (verification === 'unavailable' || verification === 'not_configured') {
    return res.status(503).json({ error: 'Key verification is temporarily unavailable' });
  }
  if (verification !== 'valid') {
    return res.status(401).json({ error: 'Key verification failed' });
  }

  resetLoginRateLimit(clientIp);
  res.setHeader('Set-Cookie', sessionCookie(createSessionToken(expectedKey), isSecureRequest(req)));
  return res.status(200).json({ authenticated: true });
}