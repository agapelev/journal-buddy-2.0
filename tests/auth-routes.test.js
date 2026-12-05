import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllLoginRateLimits,
  createSessionToken,
  getJournalStorageKey,
  getLegacyJournalStorageKey
} from '../src/server/auth.js';

const { kvMock } = vi.hoisted(() => ({
  kvMock: {
    get: vi.fn(),
    set: vi.fn()
  }
}));

vi.mock('@vercel/kv', () => ({ kv: kvMock }));

import loginHandler from '../api/auth/login.js';
import sessionHandler from '../api/auth/session.js';
import logoutHandler from '../api/auth/logout.js';
import askHandler from '../api/ai/ask.js';
import loadEntriesHandler from '../api/entries/load.js';
import saveEntriesHandler from '../api/entries/save.js';
import pruneEntriesHandler from '../api/entries/prune.js';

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

function makeRequest(method, body = {}, extraHeaders = {}) {
  return {
    method,
    body,
    headers: {
      host: 'journal.example.test',
      origin: 'https://journal.example.test',
      'x-forwarded-proto': 'https',
      ...extraHeaders
    }
  };
}

describe('Vercel authentication routes', () => {
  beforeEach(() => {
    clearAllLoginRateLimits();
    kvMock.get.mockReset();
    kvMock.set.mockReset();
    vi.stubEnv('GEMINI_API_KEY', 'configured-test-key');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    clearAllLoginRateLimits();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('does not call Google or set a session cookie for an identity mismatch', async () => {
    const req = makeRequest('POST', { apiKey: 'wrong-test-key' });
    const res = makeResponse();

    await loginHandler(req, res);

    expect(res.statusCode).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
    expect(res.headers['Set-Cookie']).toBeUndefined();
  });

  it('sets the session cookie only after Google accepts the matching key', async () => {
    fetch.mockResolvedValue(Response.json({ models: [{ name: 'models/test' }] }));
    const req = makeRequest('POST', { apiKey: 'configured-test-key' });
    const res = makeResponse();

    await loginHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ authenticated: true });
    expect(res.headers['Set-Cookie']).toContain('HttpOnly');
    expect(res.headers['Set-Cookie']).toContain('SameSite=Strict');
    expect(res.headers['Set-Cookie']).toContain('Secure');
    expect(res.headers['Set-Cookie']).not.toContain('configured-test-key');
  });

  it('does not issue a session if Google verification is unavailable', async () => {
    fetch.mockRejectedValue(new Error('offline'));
    const res = makeResponse();

    await loginHandler(makeRequest('POST', { apiKey: 'configured-test-key' }), res);

    expect(res.statusCode).toBe(503);
    expect(res.headers['Set-Cookie']).toBeUndefined();
  });

  it('fails closed when the server key is not configured', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const res = makeResponse();

    await loginHandler(makeRequest('POST', { apiKey: 'configured-test-key' }), res);

    expect(res.statusCode).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
    expect(res.headers['Set-Cookie']).toBeUndefined();
  });

  it('restores a valid session and expires it on logout', async () => {
    fetch.mockResolvedValue(Response.json({ models: [{ name: 'models/test' }] }));
    const loginResponse = makeResponse();
    await loginHandler(makeRequest('POST', { apiKey: 'configured-test-key' }), loginResponse);
    const cookie = loginResponse.headers['Set-Cookie'].split(';')[0];
    const token = cookie.slice(cookie.indexOf('=') + 1);

    const sessionResponse = makeResponse();
    sessionHandler(makeRequest('GET', {}, { cookie: `journal_session=${token}` }), sessionResponse);
    expect(sessionResponse.body).toEqual({ authenticated: true });

    const logoutResponse = makeResponse();
    logoutHandler(makeRequest('POST'), logoutResponse);
    expect(logoutResponse.statusCode).toBe(200);
    expect(logoutResponse.headers['Set-Cookie']).toContain('Max-Age=0');
  });

  it('rejects cross-origin login attempts', async () => {
    const req = makeRequest('POST', { apiKey: 'configured-test-key' }, { origin: 'https://attacker.example' });
    const res = makeResponse();

    await loginHandler(req, res);

    expect(res.statusCode).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rate limits repeated failed login attempts with 429', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const res = makeResponse();
      await loginHandler(makeRequest('POST', { apiKey: 'wrong-test-key' }), res);
      expect(res.statusCode).toBe(401);
    }

    const blockedRes = makeResponse();
    await loginHandler(makeRequest('POST', { apiKey: 'configured-test-key' }), blockedRes);
    expect(blockedRes.statusCode).toBe(429);
    expect(blockedRes.headers['Retry-After']).toBeDefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('protects journal and Gemini APIs from requests without a session', async () => {
    const loadResponse = makeResponse();
    await loadEntriesHandler(makeRequest('GET'), loadResponse);
    expect(loadResponse.statusCode).toBe(401);

    const saveResponse = makeResponse();
    await saveEntriesHandler(makeRequest('POST', { dev_log: [] }), saveResponse);
    expect(saveResponse.statusCode).toBe(401);

    const askResponse = makeResponse();
    await askHandler(makeRequest('POST', { prompt: 'test' }), askResponse);
    expect(askResponse.statusCode).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('saves and loads all three journals using hashed storage keys with legacy fallback', async () => {
    const token = createSessionToken('configured-test-key');
    const validCookie = `journal_session=${token}`;

    const saveRes = makeResponse();
    await saveEntriesHandler(
      makeRequest('POST', {
        dev_log: [{ id: 'question-1', date: '2026-12-01', entry: 'Dev entry', kind: 'question', pinned: true }, { bad: true }],
        shekinah: [{ id: 'answer-1', date: '2026-12-01', entry: 'Shekinah entry', kind: 'answer' }],
        ai_insights: [{ date: '2026-12-01', entry: 'AI entry', kind: 'invalid' }]
      }, { cookie: validCookie }),
      saveRes
    );

    expect(saveRes.statusCode).toBe(200);
    expect(kvMock.set).toHaveBeenCalledTimes(1);
    const [savedKey, savedJson] = kvMock.set.mock.calls[0];
    expect(savedKey).toBe(getJournalStorageKey('configured-test-key'));
    const parsedSaved = JSON.parse(savedJson);
    expect(parsedSaved.dev_log).toEqual([{
      id: 'question-1',
      date: '2026-12-01',
      entry: 'Dev entry',
      kind: 'question',
      pinned: true
    }]);
    expect(parsedSaved.shekinah).toEqual([{
      id: 'answer-1',
      date: '2026-12-01',
      entry: 'Shekinah entry',
      kind: 'answer',
      pinned: false
    }]);
    expect(parsedSaved.ai_insights).toEqual([{ date: '2026-12-01', entry: 'AI entry', pinned: false }]);

    kvMock.get
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        dev_log: [{ id: 'legacy-question', date: '2026-02-08', entry: 'Legacy', kind: 'question', pinned: true }],
        ai_insights: []
      });

    const loadRes = makeResponse();
    await loadEntriesHandler(makeRequest('GET', {}, { cookie: validCookie }), loadRes);

    expect(loadRes.statusCode).toBe(200);
    expect(kvMock.get).toHaveBeenNthCalledWith(1, getJournalStorageKey('configured-test-key'));
    expect(kvMock.get).toHaveBeenNthCalledWith(2, getLegacyJournalStorageKey('configured-test-key'));
    expect(loadRes.body).toEqual({
      dev_log: [{ id: 'legacy-question', date: '2026-02-08', entry: 'Legacy', kind: 'question', pinned: true }],
      shekinah: [],
      ai_insights: [],
      lastUpdated: null
    });
  });

  it('sets Allow header on 405, reports truncation above 500 entries, and hides internal 500 details', async () => {
    const wrongLoadMethod = makeResponse();
    await loadEntriesHandler(makeRequest('POST'), wrongLoadMethod);
    expect(wrongLoadMethod.statusCode).toBe(405);
    expect(wrongLoadMethod.headers['Allow']).toBe('GET');

    const wrongSaveMethod = makeResponse();
    await saveEntriesHandler(makeRequest('GET'), wrongSaveMethod);
    expect(wrongSaveMethod.statusCode).toBe(405);
    expect(wrongSaveMethod.headers['Allow']).toBe('POST');

    const token = createSessionToken('configured-test-key');
    const validCookie = `journal_session=${token}`;
    const oversizedList = Array.from({ length: 505 }, (_, i) => ({
      date: '2026-12-01',
      entry: `Entry ${i}`
    }));

    const truncatedSave = makeResponse();
    await saveEntriesHandler(
      makeRequest('POST', { dev_log: oversizedList }, { cookie: validCookie }),
      truncatedSave
    );
    expect(truncatedSave.statusCode).toBe(200);
    expect(truncatedSave.body.truncated).toBe(true);

    kvMock.get.mockRejectedValueOnce(new Error('secret redis connection string'));
    const failedLoad = makeResponse();
    await loadEntriesHandler(makeRequest('GET', {}, { cookie: validCookie }), failedLoad);
    expect(failedLoad.statusCode).toBe(500);
    expect(failedLoad.body.details).toBeUndefined();
  });

  it('protects the prune endpoint: Bearer secret for cron GET, session for manual POST', async () => {
    vi.stubEnv('CRON_SECRET', 'cron-test-secret');

    const noAuth = makeResponse();
    await pruneEntriesHandler(makeRequest('GET'), noAuth);
    expect(noAuth.statusCode).toBe(403);

    const badAuth = makeResponse();
    await pruneEntriesHandler(makeRequest('GET', {}, { authorization: 'Bearer wrong-secret' }), badAuth);
    expect(badAuth.statusCode).toBe(403);

    const oldDate = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    kvMock.get.mockResolvedValue({
      dev_log: [
        { date: oldDate, entry: 'old entry', pinned: false },
        { date: oldDate, entry: 'old pinned', pinned: true }
      ],
      shekinah: [],
      ai_insights: []
    });

    const cronRes = makeResponse();
    await pruneEntriesHandler(
      makeRequest('GET', {}, { authorization: 'Bearer cron-test-secret' }),
      cronRes
    );
    expect(cronRes.statusCode).toBe(200);
    expect(cronRes.body.totalPruned).toBe(1);
    const savedJson = kvMock.set.mock.calls.at(-1)[1];
    expect(JSON.parse(savedJson).dev_log).toEqual([
      { date: oldDate, entry: 'old pinned', pinned: true }
    ]);

    const postNoSession = makeResponse();
    await pruneEntriesHandler(makeRequest('POST', {}), postNoSession);
    expect(postNoSession.statusCode).toBe(401);

    kvMock.get.mockResolvedValue(null);
    const token = createSessionToken('configured-test-key');
    const postRes = makeResponse();
    await pruneEntriesHandler(
      makeRequest('POST', {}, { cookie: `journal_session=${token}` }),
      postRes
    );
    expect(postRes.statusCode).toBe(200);
    expect(postRes.body.message).toBe('No data to prune');
  });
});