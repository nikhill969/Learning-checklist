import { AIProvider } from '../server/ai.js';

/** Deterministic AI provider for tests. Records every prompt it receives. */
export class FakeProvider implements AIProvider {
  calls: string[] = [];

  constructor(private readonly responder: (prompt: string) => string) {}

  async complete(prompt: string): Promise<string> {
    this.calls.push(prompt);
    return this.responder(prompt);
  }
}
