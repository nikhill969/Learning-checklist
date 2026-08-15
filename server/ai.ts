/**
 * Provider abstraction for the AI planner.
 *
 * `AIProvider` is the only seam the rest of the app talks to, so a local model
 * can be added later by implementing `LocalProvider` without touching the
 * planner or the UI. Credentials always come from environment variables and
 * never reach the frontend.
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
  private readonly jsonMode: boolean;
  private readonly timeoutMs: number;

  constructor(config: APIProviderConfig = {}) {
    this.apiKey = config.apiKey ?? '';
    this.baseUrl = (config.baseUrl ?? 'https://api.openai.com/v1').replace(/\/$/, '');
    this.model = config.model ?? 'gpt-4o-mini';
    this.jsonMode = config.jsonMode ?? /^https:\/\/api\.openai\.com/i.test(this.baseUrl);
    this.timeoutMs = config.timeoutMs ?? 60_000;
  }

  get configured(): boolean {
    return this.apiKey.length > 0;
  }

  async complete(prompt: string): Promise<string> {
    if (!this.configured) {
      throw new AIError(
        'No AI API key configured. Set AI_API_KEY (and optionally AI_BASE_URL / AI_MODEL) to enable the AI planner.',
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
      model: this.model,
      messages,
      temperature: 0.2,
    };
    if (this.jsonMode) body.response_format = { type: 'json_object' };
    try {
      res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      // Full detail to the server log; a generic message to the client (no endpoint/network leaks).
      console.error(`AI provider request failed (${this.baseUrl}): ${(err as Error).message}`);
      throw new AIError('Could not reach the AI provider.');
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error(`AI provider error ${res.status} (${this.baseUrl}): ${detail.slice(0, 300)}`);
      throw new AIError(`AI provider error (status ${res.status}).`);
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new AIError('AI provider returned an empty response');
    return content;
  }
}

/** Builds the configured provider from environment variables. */
export function providerFromEnv(env: NodeJS.ProcessEnv = process.env): APIProvider {
  const jsonMode = env.AI_JSON_MODE;
  const timeoutMs = env.AI_TIMEOUT_MS;
  return new APIProvider({
    apiKey: env.AI_API_KEY ?? '',
    baseUrl: env.AI_BASE_URL ?? undefined,
    model: env.AI_MODEL ?? undefined,
    jsonMode:
      jsonMode !== undefined && jsonMode !== ''
        ? jsonMode === '1' || jsonMode.toLowerCase() === 'true'
        : undefined,
    timeoutMs: timeoutMs !== undefined && timeoutMs !== '' && Number.isFinite(Number(timeoutMs)) ? Number(timeoutMs) : undefined,
  });
}
