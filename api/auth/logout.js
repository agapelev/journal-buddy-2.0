import { expiredSessionCookie, isSameOrigin, isSecureRequest } from '../../src/server/auth.js';

export default function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  res.setHeader('Cache-Control', 'private, no-store');
  if (!isSameOrigin(req)) {
    return res.status(403).json({ error: 'Request rejected' });
  }

  res.setHeader('Set-Cookie', expiredSessionCookie(isSecureRequest(req)));
  return res.status(200).json({ authenticated: false });
}