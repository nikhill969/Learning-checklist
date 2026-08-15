import type { ApiSettings } from './settings.js';

/**
 * Provider abstraction for the AI planner.
 *
 * `AIProvider` is the only seam the rest of the app talks to, so a local model
 * can be added later by implementing `LocalProvider` without touching the
 * planner or the UI. Credentials come from environment variables or from the
 * user's saved settings and never reach the frontend.
 */
export interface AIProvider {
  /** Returns the raw text of the model's reply to `prompt`. */
  complete(prompt: string): Promise<string>;
}

export class AIError extends Error {}

interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface APIProviderConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  /** Sends `response_format: {type:'json_object'}` when true. Defaults to on only for OpenAI's own API. */
  jsonMode?: boolean;
  /** Request timeout in milliseconds. */
  timeoutMs?: number;
}

/**
 * OpenAI-compatible chat completions provider. Works with OpenAI, and with any
 * local server that speaks the same protocol (Ollama, LM Studio, vLLM, ...) by
 * pointing AI_BASE_URL at it.
 */
export class APIProvider implements AIProvider {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly jsonModeOverride?: boolean;
  private readonly timeoutMs: number;
  /** When provided, apiKey/baseUrl/model are read live from user settings on every call. */
  private readonly settingsRef?: () => ApiSettings;

  constructor(config: APIProviderConfig = {}, settingsRef?: () => ApiSettings) {
    this.apiKey = config.apiKey ?? '';
    this.baseUrl = (config.baseUrl ?? 'https://api.openai.com/v1').replace(/\/$/, '');
    this.model = config.model ?? 'gpt-4o-mini';
    this.jsonModeOverride = config.jsonMode;
    this.timeoutMs = config.timeoutMs ?? 60_000;
    this.settingsRef = settingsRef;
  }

  get configured(): boolean {
    return this.effectiveSettings().apiKey.length > 0;
  }

  private effectiveSettings(): { apiKey: string; baseUrl: string; model: string } {
    if (this.settingsRef) {
      const s = this.settingsRef();
      return { apiKey: s.apiKey, baseUrl: s.baseUrl.replace(/\/$/, ''), model: s.model };
    }
    return { apiKey: this.apiKey, baseUrl: this.baseUrl, model: this.model };
  }

  private jsonModeFor(baseUrl: string): boolean {
    return this.jsonModeOverride ?? /^https:\/\/api\.openai\.com/i.test(baseUrl);
  }

  async complete(prompt: string): Promise<string> {
    const { apiKey, baseUrl, model } = this.effectiveSettings();
    if (!apiKey) {
      throw new AIError(
        'No AI API key configured. Set an API key in the API Settings panel, or set AI_API_KEY.',
      );
    }
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content:
          'You are a careful curriculum planner. You return exactly one JSON object and nothing else. ' +
          'Follow the structure requested in the user message exactly. Never invent task ids.',
      },
      { role: 'user', content: prompt },
    ];
    let res: Response;
    const body: Record<string, unknown> = {
      model,
      messages,
      temperature: 0.2,
    };
    if (this.jsonModeFor(baseUrl)) body.response_format = { type: 'json_object' };
    try {
      res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      // Full detail to the server log; a generic message to the client (no endpoint/network leaks).
      console.error(`AI provider request failed (${baseUrl}): ${(err as Error).message}`);
      throw new AIError('Could not reach the AI provider.');
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error(`AI provider error ${res.status} (${baseUrl}): ${detail.slice(0, 300)}`);
      throw new AIError(`AI provider error (status ${res.status}).`);
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new AIError('AI provider returned an empty response');
    return content;
  }
}

/**
 * Builds the configured provider from environment variables. When a
 * `settingsRef` is provided, apiKey/baseUrl/model are resolved live from the
 * user's saved settings on every call instead of from env.
 */
export function providerFromEnv(env: NodeJS.ProcessEnv = process.env, settingsRef?: () => ApiSettings): APIProvider {
  const jsonMode = env.AI_JSON_MODE;
  const timeoutMs = env.AI_TIMEOUT_MS;
  return new APIProvider(
    {
      apiKey: env.AI_API_KEY ?? '',
      baseUrl: env.AI_BASE_URL ?? undefined,
      model: env.AI_MODEL ?? undefined,
      jsonMode:
        jsonMode !== undefined && jsonMode !== ''
          ? jsonMode === '1' || jsonMode.toLowerCase() === 'true'
          : undefined,
      timeoutMs:
        timeoutMs !== undefined && timeoutMs !== '' && Number.isFinite(Number(timeoutMs))
          ? Number(timeoutMs)
          : undefined,
    },
    settingsRef,
  );
}
