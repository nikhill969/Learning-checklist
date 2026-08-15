import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { providerFromEnv } from './ai.js';
import { Store } from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3001);
const STORE_FILE = process.env.STORE_FILE ?? path.resolve(__dirname, '../data/store.json');

const store = new Store(STORE_FILE);
const app = createApp(store, providerFromEnv());

app.listen(PORT, () => {
  console.log(`Learning Checklist server listening on http://localhost:${PORT}`);
});

