import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { APIProvider } from '../server/ai.js';
import { createApp } from '../server/app.js';
import { SettingsStore } from '../server/settings.js';
import { Store } from '../server/store.js';
import { FakeProvider } from './helpers.js';

function makeStore(): Store {
  return new Store(null); // in-memory
}

/** Tiny OpenAI-compatible mock that records each request it receives. */
async function startMockAI() {
  const seen: { path: string; auth: string; body: string }[] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ path: req.url ?? '', auth: String(req.headers.authorization ?? ''), body });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return { server, port, seen };
}

describe('API settings endpoints', () => {
  it('returns defaults with no key by default', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'));
    const res = await request(app).get('/api/settings');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      apiKeySet: false,
      apiKeyMasked: '',
    });
  });

  it('saves settings and never exposes the full API key', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'));
    const put = await request(app).put('/api/settings').send({
      apiKey: 'sk-secret-12345',
      baseUrl: 'https://api.example.com/v1/',
      model: 'custom-model',
    });
    expect(put.status).toBe(200);
    expect(put.body.apiKeySet).toBe(true);
    expect(put.body.apiKeyMasked).toBe('sk-…2345');
    expect(JSON.stringify(put.body)).not.toContain('sk-secret-12345');

    const get = await request(app).get('/api/settings');
    expect(get.body.baseUrl).toBe('https://api.example.com/v1'); // trailing slash trimmed
    expect(get.body.model).toBe('custom-model');
    expect(JSON.stringify(get.body)).not.toContain('sk-secret-12345');
  });

  it('rejects an invalid base URL', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'));
    const res = await request(app).put('/api/settings').send({ baseUrl: 'not-a-url' });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('baseUrl');
  });

  it('rejects an empty model', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'));
    const res = await request(app).put('/api/settings').send({ model: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('model');
  });

  it('rejects a non-string API key', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'));
    const res = await request(app).put('/api/settings').send({ apiKey: 123 });
    expect(res.status).toBe(400);
  });

  it('keeps the current key on blank and clears it on null', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'));
    await request(app).put('/api/settings').send({ apiKey: 'sk-keep-me', baseUrl: 'https://api.example.com/v1', model: 'm' });

    // Empty string keeps the existing key (the UI sends blank when unchanged).
    await request(app).put('/api/settings').send({ apiKey: '' });
    const afterBlank = await request(app).get('/api/settings');
    expect(afterBlank.body.apiKeySet).toBe(true);

    // Explicit null clears it.
    await request(app).put('/api/settings').send({ apiKey: null });
    const afterNull = await request(app).get('/api/settings');
    expect(afterNull.body.apiKeySet).toBe(false);
  });
});

describe('SettingsStore persistence', () => {
  it('persists to disk with user-only permissions and reloads', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-settings-'));
    try {
      const file = path.join(dir, 'settings.json');
      const store = new SettingsStore(file);
      store.update({ apiKey: 'sk-disk-key', baseUrl: 'https://example.com/v1/', model: 'disk-model' });

      const reloaded = new SettingsStore(file);
      expect(reloaded.get()).toEqual({
        apiKey: 'sk-disk-key',
        baseUrl: 'https://example.com/v1',
        model: 'disk-model',
      });
      if (process.platform !== 'win32') {
        expect(fs.statSync(file).mode & 0o777).toBe(0o600);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Provider uses saved settings', () => {
  it('applies saved apiKey/baseUrl/model to every request and reflects updates', async () => {
    const { server, port, seen } = await startMockAI();
    try {
      const settings = new SettingsStore();
      settings.update({ apiKey: 'sk-first-key', baseUrl: `http://127.0.0.1:${port}/v1/`, model: 'first-model' });
      const provider = new APIProvider({}, () => settings.get());

      expect(await provider.complete('hello')).toBe('ok');
      expect(seen[0].path).toBe('/v1/chat/completions');
      expect(seen[0].auth).toBe('Bearer sk-first-key');
      expect(seen[0].body).toContain('"model":"first-model"');

      // Saving new settings takes effect on the next call — no restart needed.
      settings.update({ apiKey: 'sk-second-key', model: 'second-model' });
      expect(await provider.complete('again')).toBe('ok');
      expect(seen[1].auth).toBe('Bearer sk-second-key');
      expect(seen[1].body).toContain('"model":"second-model"');
    } finally {
      server.close();
    }
  });
});
