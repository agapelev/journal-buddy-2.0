import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSessionToken } from '../src/server/auth.js';
import askHandler from '../api/ai/ask.js';

function makeResponse() {
  return {
    headers: {},
    statusCode: 200,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

describe('Gemini ask route', () => {
  beforeEach(() => {
    vi.stubEnv('GEMINI_API_KEY', 'configured-test-key');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('uses the active stable Gemini Flash model and returns its response', async () => {
    fetch.mockResolvedValue(Response.json({
      candidates: [{ content: { parts: [{ text: 'Тестовый ответ' }] } }]
    }));

    const req = {
      method: 'POST',
      body: { prompt: 'Тестовый вопрос' },
      headers: {
        host: 'journal.example.test',
        origin: 'https://journal.example.test',
        'x-forwarded-proto': 'https',
        cookie: `journal_session=${createSessionToken('configured-test-key')}`
      }
    };
    const res = makeResponse();

    await askHandler(req, res);

    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0][0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'
    );
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ text: 'Тестовый ответ' });
  });

  it('allows a longer Gemini timeout in local development', async () => {
    vi.stubEnv('LOCAL_API', '1');
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(new AbortController().signal);
    fetch.mockResolvedValue(Response.json({
      candidates: [{ content: { parts: [{ text: 'Тестовый ответ' }] } }]
    }));

    const req = {
      method: 'POST',
      body: { prompt: 'Тестовый вопрос' },
      headers: {
        host: 'journal.example.test',
        origin: 'https://journal.example.test',
        'x-forwarded-proto': 'https',
        cookie: `journal_session=${createSessionToken('configured-test-key')}`
      }
    };

    await askHandler(req, makeResponse());

    expect(timeoutSpy).toHaveBeenCalledWith(60_000);
  });

  it('retries transient Gemini 503 responses before succeeding', async () => {
    vi.useFakeTimers();
    try {
      fetch
        .mockResolvedValueOnce(new Response('overloaded', { status: 503 }))
        .mockResolvedValueOnce(Response.json({
          candidates: [{ content: { parts: [{ text: 'Ответ после retry' }] } }]
        }));

      const req = {
        method: 'POST',
        body: { prompt: 'Тест' },
        headers: {
          host: 'journal.example.test',
          origin: 'https://journal.example.test',
          'x-forwarded-proto': 'https',
          cookie: `journal_session=${createSessionToken('configured-test-key')}`
        }
      };
      const res = makeResponse();
      const pending = askHandler(req, res);
      await vi.runAllTimersAsync();
      await pending;

      expect(fetch).toHaveBeenCalledTimes(2);
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ text: 'Ответ после retry' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the existing timeout within the Vercel function limit', async () => {
    vi.stubEnv('LOCAL_API', '0');
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(new AbortController().signal);
    fetch.mockResolvedValue(Response.json({
      candidates: [{ content: { parts: [{ text: 'Тестовый ответ' }] } }]
    }));

    const req = {
      method: 'POST',
      body: { prompt: 'Тестовый вопрос' },
      headers: {
        host: 'journal.example.test',
        origin: 'https://journal.example.test',
        'x-forwarded-proto': 'https',
        cookie: `journal_session=${createSessionToken('configured-test-key')}`
      }
    };

    await askHandler(req, makeResponse());

    expect(timeoutSpy).toHaveBeenCalledWith(25_000);
  });
});