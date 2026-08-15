import fs from 'node:fs';
import path from 'node:path';
import { nextTaskId } from './ids.js';
import {
  AppState,
  Priority,
  StudyContext,
  Task,
  TaskNode,
  emptyContext,
  emptyState,
} from './types.js';

export interface NewTaskInput {
  title: string;
  parentId: string | null;
  notes?: string;
  priority?: Priority;
  estimatedDuration?: number | null;
}

/**
 * Loads and saves the app state as JSON on disk.
 *
 * Persistence is intentionally simple: the whole state is written to a temp
 * file and renamed over the real one, so a crash mid-write can never corrupt
 * the last good state.
 */
export class Store {
  private state: AppState;
  private readonly file: string | null;

  constructor(file: string | null = null) {
    this.file = file;
    this.state = file ? this.load(file) : emptyState();
  }

  private load(file: string): AppState {
    if (!fs.existsSync(file)) return emptyState();
    try {
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch {
      // Never destroy user data because of a corrupt temp file — start from a
      // backup if one exists, otherwise a fresh state.
      const backup = `${file}.bak`;
      if (fs.existsSync(backup)) {
        try {
          return normalizeState(JSON.parse(fs.readFileSync(backup, 'utf8')));
        } catch {
          /* fall through to empty state */
        }
      }
      return emptyState();
    }
  }

  save(): void {
    if (!this.file) return;
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = `${this.file}.tmp`;
    const backup = `${this.file}.bak`;
    // Restrictive permissions: the file holds personal study data.
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { encoding: 'utf8', mode: 0o600 });
    if (fs.existsSync(this.file)) {
      fs.copyFileSync(this.file, backup);
    }
    fs.renameSync(tmp, this.file);
  }

  getState(): AppState {
    return this.state;
  }

  /** Replaces the whole state (used after atomic AI operation batches). */
  replaceState(state: AppState): void {
    this.state = state;
  }

  /* ---------------------------------------------------------------- */
  /* Task queries                                                      */
  /* ---------------------------------------------------------------- */

  getTask(id: string): Task | undefined {
    return this.state.tasks.find((t) => t.id === id);
  }

  hasTask(id: string): boolean {
    return this.state.tasks.some((t) => t.id === id);
  }

  /** All descendants of a task (not the task itself). */
  private descendantIds(id: string): Set<string> {
    const out = new Set<string>();
    const stack = [id];
    while (stack.length > 0) {
      const current = stack.pop()!;
      for (const t of this.state.tasks) {
        if (t.parentId === current && !out.has(t.id)) {
          out.add(t.id);
          stack.push(t.id);
        }
      }
    }
    return out;
  }

  /** The task plus all its descendants, as a list of ids. */
  subtreeIds(id: string): Set<string> {
    const out = this.descendantIds(id);
    out.add(id);
    return out;
  }

  /** Builds the nested tree from the flat task list, roots first. */
  getTree(): TaskNode[] {
    const byId = new Map<string, TaskNode>();
    for (const t of this.state.tasks) {
      byId.set(t.id, { ...t, children: [] });
    }
    const roots: TaskNode[] = [];
    for (const node of byId.values()) {
      if (node.parentId && byId.has(node.parentId)) {
        byId.get(node.parentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }

  /* ---------------------------------------------------------------- */
  /* Task mutations                                                    */
  /* ---------------------------------------------------------------- */

  createTask(input: NewTaskInput): Task {
    const now = Date.now();
    const task: Task = {
      id: nextTaskId(this.state.tasks, input.title),
      title: input.title.trim(),
      status: 'todo',
      parentId: input.parentId,
      notes: input.notes?.trim() ?? '',
      priority: input.priority ?? 'medium',
      estimatedDuration: input.estimatedDuration ?? null,
      deferred: false,
      createdAt: now,
      updatedAt: now,
    };
    this.state.tasks.push(task);
    return task;
  }

  updateTask(id: string, patch: Partial<Omit<Task, 'id' | 'createdAt'>>): Task | undefined {
    const task = this.getTask(id);
    if (!task) return undefined;
    Object.assign(task, patch, { updatedAt: Date.now() });
    return task;
  }

  toggleTask(id: string): Task | undefined {
    const task = this.getTask(id);
    if (!task) return undefined;
    task.status = task.status === 'done' ? 'todo' : 'done';
    task.updatedAt = Date.now();
    return task;
  }

  /** Deletes a task and every descendant. Returns the deleted ids. */
  deleteTask(id: string): string[] {
    const ids = [...this.subtreeIds(id)];
    const idSet = new Set(ids);
    this.state.tasks = this.state.tasks.filter((t) => !idSet.has(t.id));
    return ids;
  }

  /**
   * Moves a task under another task (or the root when destination is null).
   * Refuses moves that would create a cycle.
   */
  moveTask(id: string, destination: string | null): boolean {
    if (destination !== null && !this.hasTask(destination)) return false;
    if (destination === id) return false;
    if (destination !== null && this.descendantIds(id).has(destination)) return false;
    const task = this.getTask(id);
    if (!task) return false;
    task.parentId = destination;
    task.updatedAt = Date.now();
    return true;
  }

  setDeferred(id: string, deferred: boolean): boolean {
    const task = this.getTask(id);
    if (!task) return false;
    task.deferred = deferred;
    task.updatedAt = Date.now();
    return true;
  }

  /* ---------------------------------------------------------------- */
  /* Context                                                           */
  /* ---------------------------------------------------------------- */

  getContext(): StudyContext {
    return { ...this.state.context };
  }

  setContext(patch: Partial<StudyContext>): StudyContext {
    this.state.context = { ...this.state.context, ...patch };
    return this.getContext();
  }
}

function normalizeState(raw: unknown): AppState {
  const s = (raw ?? {}) as Partial<AppState>;
  const tasks = Array.isArray(s.tasks) ? (s.tasks as Task[]).map(normalizeTask) : [];
  const context = { ...emptyContext(), ...((s.context as Partial<StudyContext>) ?? {}) };
  return { tasks, context };
}

function normalizeTask(t: Partial<Task>): Task {
  const now = Date.now();
  return {
    id: typeof t.id === 'string' && t.id ? t.id : `task-${Math.random().toString(36).slice(2, 8)}`,
    title: typeof t.title === 'string' ? t.title : 'Untitled',
    status: t.status === 'done' ? 'done' : 'todo',
    parentId: typeof t.parentId === 'string' ? t.parentId : null,
    notes: typeof t.notes === 'string' ? t.notes : '',
    priority: t.priority === 'low' || t.priority === 'high' ? t.priority : 'medium',
    estimatedDuration:
      typeof t.estimatedDuration === 'number' && Number.isFinite(t.estimatedDuration)
        ? t.estimatedDuration
        : null,
    deferred: t.deferred === true,
    createdAt: typeof t.createdAt === 'number' ? t.createdAt : now,
    updatedAt: typeof t.updatedAt === 'number' ? t.updatedAt : now,
  };
}
