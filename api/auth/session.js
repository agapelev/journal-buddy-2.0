import { getGeminiApiKey, hasValidSession } from '../../src/server/auth.js';

export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  res.setHeader('Cache-Control', 'private, no-store');
  const secret = getGeminiApiKey();
  if (!secret) {
    return res.status(503).json({ error: 'Authorization is not configured' });
  }

  return res.status(200).json({ authenticated: hasValidSession(req, secret) });
}