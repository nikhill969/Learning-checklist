import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { Store } from '../server/store.js';
import { FakeProvider } from './helpers.js';

function makeStore(): Store {
  return new Store(null); // in-memory
}

describe('Security hardening', () => {
  it('sets hardening headers on every response', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'));
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain('frame-ancestors');
  });

  it('returns 429 after the configured limit when rate limiting is enabled', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'), {
      rateLimit: { enabled: true, max: 2, windowMs: 60_000 },
    });
    await request(app).get('/api/health');
    await request(app).get('/api/health');
    const blocked = await request(app).get('/api/health');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toContain('Too many requests');
  });

  it('is a no-op when rate limiting is disabled', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'), {
      rateLimit: { enabled: false, max: 1, windowMs: 60_000 },
    });
    for (let i = 0; i < 5; i++) {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
    }
  });
});

describe('AI provider error handling', () => {
  it('returns a generic message without leaking the provider endpoint', async () => {
    const { APIProvider } = await import('../server/ai.js');
    // Port 1 refuses connections, so fetch fails fast without a real network dependency.
    const provider = new APIProvider({ apiKey: 'test-key', baseUrl: 'http://127.0.0.1:1/v1', timeoutMs: 500 });
    const app = createApp(makeStore(), provider);
    const res = await request(app).post('/api/plan/update').send({ update: 'I studied today.' });
    expect(res.status).toBe(400);
    expect(res.body.error).not.toContain('http');
    expect(res.body.error).not.toContain('127.0.0.1');
    expect(res.body.error).toBe('Could not reach the AI provider.');
  });
});
