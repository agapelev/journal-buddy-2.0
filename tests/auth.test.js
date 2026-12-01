import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllLoginRateLimits,
  consumeLoginRateLimit,
  createSessionToken,
  getGeminiApiKey,
  getJournalStorageKey,
  hasValidSession,
  secretsMatch,
  SESSION_TTL_SECONDS,
  sessionCookie,
  verifyGeminiLoginKey,
  verifySessionToken
} from '../src/server/auth.js';

describe('server-side journal authentication', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    clearAllLoginRateLimits();
  });

  it('strips surrounding quotes from GEMINI_API_KEY in environment variables', () => {
    vi.stubEnv('GEMINI_API_KEY', ' "quoted-test-key" ');
    expect(getGeminiApiKey()).toBe('quoted-test-key');

    vi.stubEnv('GEMINI_API_KEY', "'single-quoted-key'");
    expect(getGeminiApiKey()).toBe('single-quoted-key');
  });

  it('limits repeated failed login attempts per client key', () => {
    const now = 10_000;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(consumeLoginRateLimit('127.0.0.1', now).allowed).toBe(true);
    }
    const blocked = consumeLoginRateLimit('127.0.0.1', now + 1_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('compares the entered key with the configured secret', () => {
    expect(secretsMatch('configured-test-key', 'configured-test-key')).toBe(true);
    expect(secretsMatch('wrong-test-key', 'configured-test-key')).toBe(false);
    expect(secretsMatch('configured-test-key ', 'configured-test-key')).toBe(false);
  });

  it('rejects a mismatched key before making a Google request', async () => {
    const fetcher = vi.fn();

    await expect(verifyGeminiLoginKey('wrong-test-key', 'configured-test-key', fetcher)).resolves.toBe('identity_mismatch');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('validates a matching key with Google using a request header, not a URL parameter', async () => {
    const fetcher = vi.fn(async (url, options) => {
      expect(new Headers(options.headers).get('x-goog-api-key')).toBe('configured-test-key');
      return Response.json({ models: [{ name: 'models/test' }] });
    });

    await expect(verifyGeminiLoginKey('configured-test-key', 'configured-test-key', fetcher)).resolves.toBe('valid');
    expect(String(fetcher.mock.calls[0][0])).not.toContain('configured-test-key');
  });

  it('rejects provider-invalid keys and distinguishes an unavailable verifier', async () => {
    const invalidFetcher = vi.fn(async () => new Response(null, { status: 403 }));
    const unavailableFetcher = vi.fn(async () => new Response(null, { status: 503 }));

    await expect(verifyGeminiLoginKey('configured-test-key', 'configured-test-key', invalidFetcher)).resolves.toBe('invalid_key');
    await expect(verifyGeminiLoginKey('configured-test-key', 'configured-test-key', unavailableFetcher)).resolves.toBe('unavailable');
  });

  it('signs expiring sessions and rejects tampering, expiry, or an absent cookie', () => {
    const secret = 'configured-test-key';
    const issuedAt = 1_000_000;
    const token = createSessionToken(secret, issuedAt);
    const [payload, signature] = token.split('.');
    const changedPayload = `${payload.startsWith('A') ? 'B' : 'A'}${payload.slice(1)}`;

    expect(verifySessionToken(token, secret, issuedAt + 1_000)).toBe(true);
    expect(verifySessionToken(`${changedPayload}.${signature}`, secret, issuedAt + 1_000)).toBe(false);
    expect(verifySessionToken(token, secret, issuedAt + (SESSION_TTL_SECONDS + 1) * 1_000)).toBe(false);
    expect(hasValidSession({ cookies: {} }, secret, issuedAt + 1_000)).toBe(false);
  });

  it('sets the session cookie as HttpOnly and SameSite=Strict', () => {
    const cookie = sessionCookie('signed-test-token', true);

    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Secure');
    expect(cookie).not.toContain('configured-test-key');
  });

  it('derives an irreversible hashed storage key that does not expose the raw secret', () => {
    const storageKey = getJournalStorageKey('configured-test-key');
    expect(storageKey.startsWith('journal_v2_')).toBe(true);
    expect(storageKey).not.toContain('configured-test-key');
    expect(storageKey).not.toContain(Buffer.from('configured-test-key').toString('base64'));
  });
});
