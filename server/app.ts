import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { AIProvider } from './ai.js';
import { OperationError, applyOperations, parseOperationBatch } from './operations.js';
import { buildTodayPrompt, buildUpdatePrompt, parseTodayResponse, parseUpdateResponse } from './planner.js';
import { RateLimitConfig, rateLimit, rateLimitFromEnv } from './rate-limit.js';
import { SettingsPatch, SettingsStore } from './settings.js';
import { Store } from './store.js';
import { Priority, StudyContext } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface AppOptions {
  /** Overrides the rate limiter (defaults to configuration from environment variables). */
  rateLimit?: RateLimitConfig;
  /** API settings store (defaults to an in-memory one seeded from environment variables). */
  settings?: SettingsStore;
}

function isValidHttpUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Hardening headers for all responses; harmless for the JSON API, protects the served SPA. */
function securityHeaders(_req: express.Request, res: express.Response, next: express.NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
      "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  next();
}

/** Builds the Express app around a store and an AI provider (both injectable for tests). */
export function createApp(store: Store, provider: AIProvider, options: AppOptions = {}) {
  const app = express();
  const settings = options.settings ?? new SettingsStore();
  app.use(securityHeaders);
  app.use(express.json());
  app.use('/api', rateLimit(options.rateLimit ?? rateLimitFromEnv()));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/state', (_req, res) => {
    res.json({ tasks: store.getTree(), context: store.getContext() });
  });

  app.post('/api/tasks', (req, res) => {
    const { title, parentId, notes, priority, estimatedDuration } = (req.body ?? {}) as {
      title?: unknown;
      parentId?: unknown;
      notes?: unknown;
      priority?: unknown;
      estimatedDuration?: unknown;
    };
    if (typeof title !== 'string' || title.trim() === '') {
      res.status(400).json({ error: 'title must be a non-empty string' });
      return;
    }
    if (parentId !== null && parentId !== undefined && typeof parentId !== 'string') {
      res.status(400).json({ error: 'parentId must be a string or null' });
      return;
    }
    if (parentId && !store.hasTask(parentId)) {
      res.status(400).json({ error: `parent task "${parentId}" does not exist` });
      return;
    }
    if (priority !== undefined && priority !== 'low' && priority !== 'medium' && priority !== 'high') {
      res.status(400).json({ error: 'priority must be low, medium or high' });
      return;
    }
    const task = store.createTask({
      title: String(title).trim(),
      parentId: (parentId as string | null) ?? null,
      notes: typeof notes === 'string' ? notes : undefined,
      priority: priority as Priority | undefined,
      estimatedDuration:
        typeof estimatedDuration === 'number' && Number.isFinite(estimatedDuration) && estimatedDuration >= 0
          ? estimatedDuration
          : undefined,
    });
    store.save();
    res.status(201).json(task);
  });

  app.patch('/api/tasks/:id', (req, res) => {
    const task = store.getTask(req.params.id);
    if (!task) {
      res.status(404).json({ error: 'task not found' });
      return;
    }
    const { title, notes, priority, estimatedDuration, deferred } = (req.body ?? {}) as Record<string, unknown>;
    const patch: Record<string, unknown> = {};
    if (title !== undefined) {
      if (typeof title !== 'string' || title.trim() === '') {
        res.status(400).json({ error: 'title must be a non-empty string' });
        return;
      }
      patch.title = String(title).trim();
    }
    if (notes !== undefined) patch.notes = String(notes);
    if (priority !== undefined) {
      if (priority !== 'low' && priority !== 'medium' && priority !== 'high') {
        res.status(400).json({ error: 'priority must be low, medium or high' });
        return;
      }
      patch.priority = priority;
    }
    if (estimatedDuration !== undefined) {
      if (estimatedDuration !== null && (typeof estimatedDuration !== 'number' || !Number.isFinite(estimatedDuration) || estimatedDuration < 0)) {
        res.status(400).json({ error: 'estimatedDuration must be a non-negative number or null' });
        return;
      }
      patch.estimatedDuration = estimatedDuration;
    }
    if (deferred !== undefined) patch.deferred = deferred === true;
    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'no fields to update' });
      return;
    }
    const updated = store.updateTask(req.params.id, patch);
    store.save();
    res.json(updated);
  });

  app.post('/api/tasks/:id/toggle', (req, res) => {
    const task = store.toggleTask(req.params.id);
    if (!task) {
      res.status(404).json({ error: 'task not found' });
      return;
    }
    store.save();
    res.json(task);
  });

  app.delete('/api/tasks/:id', (req, res) => {
    if (!store.hasTask(req.params.id)) {
      res.status(404).json({ error: 'task not found' });
      return;
    }
    const deleted = store.deleteTask(req.params.id);
    store.save();
    res.json({ deleted });
  });

  app.post('/api/tasks/:id/move', (req, res) => {
    const { parentId } = (req.body ?? {}) as { parentId?: unknown };
    if (parentId !== null && parentId !== undefined && typeof parentId !== 'string') {
      res.status(400).json({ error: 'parentId must be a string or null' });
      return;
    }
    const dest = (parentId as string | null) ?? null;
    if (dest && !store.hasTask(dest)) {
      res.status(400).json({ error: `parent task "${dest}" does not exist` });
      return;
    }
    if (!store.moveTask(req.params.id, dest)) {
      res.status(400).json({ error: 'invalid move (would create a cycle or target a missing task)' });
      return;
    }
    store.save();
    res.json({ ok: true });
  });

  app.get('/api/context', (_req, res) => {
    res.json(store.getContext());
  });

  app.put('/api/context', (req, res) => {
    const fields: (keyof StudyContext)[] = ['goal', 'knowledge', 'courses', 'resources', 'studyTime', 'priorities'];
    const patch: Partial<StudyContext> = {};
    for (const f of fields) {
      const v = (req.body ?? {})[f];
      if (typeof v === 'string') patch[f] = v;
    }
    res.json(store.setContext(patch));
    store.save();
  });

  /* ---------------------------------------------------------------- */
  /* API settings                                                      */
  /* ---------------------------------------------------------------- */

  const settingsResponse = () => {
    const s = settings.get();
    return {
      baseUrl: s.baseUrl,
      model: s.model,
      apiKeySet: settings.hasApiKey(),
      apiKeyMasked: settings.apiKeyMasked(),
    };
  };

  app.get('/api/settings', (_req, res) => {
    res.json(settingsResponse());
  });

  app.put('/api/settings', (req, res) => {
    const { apiKey, baseUrl, model } = (req.body ?? {}) as {
      apiKey?: unknown;
      baseUrl?: unknown;
      model?: unknown;
    };
    const patch: SettingsPatch = {};
    if (apiKey !== undefined) {
      if (apiKey !== null && typeof apiKey !== 'string') {
        res.status(400).json({ error: 'apiKey must be a string or null' });
        return;
      }
      patch.apiKey = apiKey as string | null;
    }
    if (baseUrl !== undefined) {
      if (typeof baseUrl !== 'string' || !isValidHttpUrl(baseUrl.trim())) {
        res.status(400).json({ error: 'baseUrl must be a valid http:// or https:// URL' });
        return;
      }
      patch.baseUrl = baseUrl.trim();
    }
    if (model !== undefined) {
      if (typeof model !== 'string' || model.trim() === '') {
        res.status(400).json({ error: 'model must be a non-empty string' });
        return;
      }
      patch.model = model.trim();
    }
    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'no settings provided' });
      return;
    }
    settings.update(patch);
    res.json(settingsResponse());
  });

  /* ---------------------------------------------------------------- */
  /* AI planner endpoints                                              */
  /* ---------------------------------------------------------------- */

  app.post('/api/plan/update', async (req, res) => {
    const { update } = (req.body ?? {}) as { update?: unknown };
    if (typeof update !== 'string' || update.trim() === '') {
      res.status(400).json({ error: 'update must be a non-empty string' });
      return;
    }
    try {
      const prompt = buildUpdatePrompt(store.getState(), update.trim());
      const text = await provider.complete(prompt);
      const batch = parseUpdateResponse(text);
      const { proposals } = applyOperations(store.getState(), batch.operations);
      res.json({ proposals });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/plan/apply', (req, res) => {
    const raw = (req.body ?? {}) as unknown;
    try {
      const batch = parseOperationBatch(raw);
      const { state, proposals } = applyOperations(store.getState(), batch.operations);
      store.replaceState(state);
      store.save();
      res.json({ proposals, tasks: store.getTree(), context: store.getContext() });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/plan/today', async (req, res) => {
    const { availableMinutes } = (req.body ?? {}) as { availableMinutes?: unknown };
    const minutes =
      typeof availableMinutes === 'number' && Number.isFinite(availableMinutes) && availableMinutes > 0
        ? Math.round(availableMinutes)
        : 120;
    try {
      const prompt = buildTodayPrompt(store.getState(), minutes);
      const text = await provider.complete(prompt);
      const plan = parseTodayResponse(text);
      plan.availableMinutes = minutes;
      res.json(plan);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  /* ---------------------------------------------------------------- */
  /* Static frontend (production)                                      */
  /* ---------------------------------------------------------------- */

  const distDir = path.resolve(__dirname, '../dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof OperationError || err instanceof SyntaxError) {
      res.status(400).json({ error: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
