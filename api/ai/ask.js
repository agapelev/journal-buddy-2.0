import { getGeminiApiKey, hasValidSession, isSameOrigin } from '../../src/server/auth.js';

const GEMINI_MODEL = 'gemini-2.5-flash';
const LOCAL_GEMINI_TIMEOUT_MS = 60_000;
const DEPLOYED_GEMINI_TIMEOUT_MS = 25_000;
const GEMINI_GENERATION_CONFIG = {
  temperature: 0.7,
  maxOutputTokens: 8192
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  res.setHeader('Cache-Control', 'private, no-store');
  if (!isSameOrigin(req)) {
    return res.status(403).json({ error: 'Request rejected' });
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return res.status(503).json({ error: 'Gemini is not configured' });
  }
  if (!hasValidSession(req, apiKey)) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
  if (!prompt.trim() || prompt.length > 32_000) {
    return res.status(400).json({ error: 'Invalid prompt' });
  }

  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: GEMINI_GENERATION_CONFIG
      }),
      signal: AbortSignal.timeout(
        process.env.LOCAL_API === '1' ? LOCAL_GEMINI_TIMEOUT_MS : DEPLOYED_GEMINI_TIMEOUT_MS
      )
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Gemini API error:', response.status, errorText);
      return res.status(502).json({ error: `Gemini request failed: ${response.status}` });
    }

    const body = await response.json();
    const text = body?.candidates?.[0]?.content?.parts
      ?.map(part => part.text)
      .filter(part => typeof part === 'string')
      .join('');

    if (!text) {
      console.error('Gemini returned empty response:', body);
      return res.status(502).json({ error: 'Gemini returned an empty response' });
    }

    return res.status(200).json({ text });
  } catch (error) {
    console.error('Gemini request error:', error);
    return res.status(503).json({ error: 'Gemini is temporarily unavailable' });
  }
}