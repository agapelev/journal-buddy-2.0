import { getGeminiApiKey, hasValidSession, isSameOrigin } from '../../src/server/auth.js';

const GEMINI_MODEL = 'gemini-2.5-flash';
const LOCAL_GEMINI_TIMEOUT_MS = 60_000;
const DEPLOYED_GEMINI_TIMEOUT_MS = 25_000;
const GEMINI_GENERATION_CONFIG = {
  temperature: 0.7,
  maxOutputTokens: 8192
};
const GEMINI_MAX_ATTEMPTS = 3;
const GEMINI_RETRY_DELAY_MS = 1_500;
const GEMINI_RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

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

  const timeoutMs =
    process.env.LOCAL_API === '1' ? LOCAL_GEMINI_TIMEOUT_MS : DEPLOYED_GEMINI_TIMEOUT_MS;
  let lastUpstreamStatus = 0;

  // Gemini периодически отвечает 503 UNAVAILABLE на пиках спроса — повторяем запрос
  for (let attempt = 1; attempt <= GEMINI_MAX_ATTEMPTS; attempt += 1) {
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
        signal: AbortSignal.timeout(timeoutMs)
      });

      if (response.ok) {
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
      }

      lastUpstreamStatus = response.status;
      const errorText = await response.text();
      console.error(`Gemini API error (attempt ${attempt}/${GEMINI_MAX_ATTEMPTS}):`, response.status, errorText.slice(0, 500));

      if (!GEMINI_RETRYABLE_STATUSES.has(response.status) || attempt === GEMINI_MAX_ATTEMPTS) {
        break;
      }
    } catch (error) {
      console.error(`Gemini request error (attempt ${attempt}/${GEMINI_MAX_ATTEMPTS}):`, error);
      if (attempt === GEMINI_MAX_ATTEMPTS) {
        return res.status(503).json({ error: 'Gemini is temporarily unavailable' });
      }
    }

    await new Promise(resolve => setTimeout(resolve, GEMINI_RETRY_DELAY_MS * attempt));
  }

  return res.status(lastUpstreamStatus === 503 ? 503 : 502)
    .json({ error: `Gemini request failed: ${lastUpstreamStatus}` });
}