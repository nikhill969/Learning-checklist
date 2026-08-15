import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { providerFromEnv } from './ai.js';
import { SettingsStore } from './settings.js';
import { Store } from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3001);
// Bind to loopback by default so the API is not reachable from the network.
// Set HOST=0.0.0.0 only if you intend to expose it (pair with RATE_LIMIT_ENABLED).
const HOST = process.env.HOST ?? '127.0.0.1';
const STORE_FILE = process.env.STORE_FILE ?? path.resolve(__dirname, '../data/store.json');
const SETTINGS_FILE = process.env.SETTINGS_FILE ?? path.resolve(__dirname, '../data/settings.json');

const store = new Store(STORE_FILE);
// User-configurable AI settings (API key, model, base URL). Saved locally and
// read live by the provider on every call, so saving settings in the UI takes
// effect immediately without a restart.
const settings = new SettingsStore(SETTINGS_FILE);
const app = createApp(store, providerFromEnv(process.env, () => settings.get()), { settings });

app.listen(PORT, HOST, () => {
  console.log(`Learning Checklist server listening on http://${HOST}:${PORT}`);
});

