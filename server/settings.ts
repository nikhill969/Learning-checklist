import fs from 'node:fs';
import path from 'node:path';

/** User-configurable AI provider settings. */
export interface ApiSettings {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_MODEL = 'gpt-4o-mini';

/** Initial settings from environment variables (kept as a fallback / first run). */
export function defaultSettings(env: NodeJS.ProcessEnv = process.env): ApiSettings {
  return {
    apiKey: env.AI_API_KEY ?? '',
    baseUrl: env.AI_BASE_URL ?? DEFAULT_BASE_URL,
    model: env.AI_MODEL ?? DEFAULT_MODEL,
  };
}

function normalizeSettings(raw: Partial<ApiSettings>, fallback: ApiSettings): ApiSettings {
  return {
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : fallback.apiKey,
    baseUrl:
      typeof raw.baseUrl === 'string' && raw.baseUrl.trim().length > 0
        ? raw.baseUrl.trim().replace(/\/+$/, '')
        : fallback.baseUrl,
    model: typeof raw.model === 'string' && raw.model.trim().length > 0 ? raw.model.trim() : fallback.model,
  };
}

export type SettingsPatch = Partial<Pick<ApiSettings, 'baseUrl' | 'model'>> & { apiKey?: string | null };

/**
 * Persists the user's AI provider settings to a JSON file (default
 * `data/settings.json`, written with user-only permissions). Falls back to
 * environment variables when no saved value exists, so existing
 * `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL` setups keep working.
 *
 * The API key is stored locally so it can be used by the server; it is never
 * exposed to the frontend (only a masked hint is ever returned).
 */
export class SettingsStore {
  private settings: ApiSettings;
  private readonly file: string | null;

  constructor(file: string | null = null, env: NodeJS.ProcessEnv = process.env) {
    this.file = file;
    this.settings = file ? this.load(file, defaultSettings(env)) : defaultSettings(env);
  }

  private load(file: string, fallback: ApiSettings): ApiSettings {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ApiSettings>;
      return normalizeSettings(raw, fallback);
    } catch {
      return fallback;
    }
  }

  get(): ApiSettings {
    return { ...this.settings };
  }

  hasApiKey(): boolean {
    return this.settings.apiKey.length > 0;
  }

  /** Masked key for display (e.g. `sk-…abcd`). The full value never leaves the server. */
  apiKeyMasked(): string {
    const key = this.settings.apiKey;
    if (!key) return '';
    if (key.length <= 4) return '••••';
    return `${key.slice(0, 3)}…${key.slice(-4)}`;
  }

  update(patch: SettingsPatch): ApiSettings {
    const next: ApiSettings = { ...this.settings };
    if ('apiKey' in patch) {
      // null clears the key; a non-empty string replaces it; an empty string
      // keeps the current key (the UI sends blank when the key is unchanged).
      if (patch.apiKey === null) next.apiKey = '';
      else if (patch.apiKey && patch.apiKey.length > 0) next.apiKey = patch.apiKey;
    }
    if (patch.baseUrl !== undefined && patch.baseUrl.trim().length > 0) {
      next.baseUrl = patch.baseUrl.trim().replace(/\/+$/, '');
    }
    if (patch.model !== undefined && patch.model.trim().length > 0) {
      next.model = patch.model.trim();
    }
    this.settings = next;
    this.save();
    return this.get();
  }

  save(): void {
    if (!this.file) return;
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.settings, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
}
