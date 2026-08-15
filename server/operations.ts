import { nextTaskId } from './ids.js';
import { AppState, Operation, OperationBatch, Priority, Proposal, Task } from './types.js';

export class OperationError extends Error {}

const PRIORITIES = new Set(['low', 'medium', 'high']);

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isNullableNumber(v: unknown): v is number | null {
  return v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
}

function isPriority(v: unknown): v is Priority {
  return typeof v === 'string' && PRIORITIES.has(v as Priority);
}

/**
 * Parses a raw LLM response body (already JSON-decoded) into a batch of
 * structured operations. Throws OperationError if the shape is wrong.
 */
export function parseOperationBatch(raw: unknown): OperationBatch {
  if (!isObject(raw) || !Array.isArray(raw.operations)) {
    throw new OperationError('AI response must be an object with an "operations" array');
  }
  const operations = raw.operations.map(parseOperation);
  if (operations.length === 0) {
    throw new OperationError('AI response contains no operations');
  }
  return { operations };
}

function parseOperation(item: unknown): Operation {
  if (!isObject(item) || typeof item.type !== 'string') {
    throw new OperationError('Each operation must be an object with a "type"');
  }
  switch (item.type) {
    case 'complete_task':
    case 'uncomplete_task':
      if (!isNonEmptyString(item.task_id)) throw new OperationError(`${item.type}: task_id must be a non-empty string`);
      return { type: item.type, task_id: item.task_id };
    case 'delete_task':
      if (!isNonEmptyString(item.task_id)) throw new OperationError('delete_task: task_id must be a non-empty string');
      return { type: 'delete_task', task_id: item.task_id };
    case 'add_task':
    case 'create_subtask': {
      if (!isNonEmptyString(item.title)) throw new OperationError(`${item.type}: title must be a non-empty string`);
      const parentId = item.parent_id;
      if (parentId !== null && parentId !== undefined && !isNonEmptyString(parentId)) {
        throw new OperationError(`${item.type}: parent_id must be a string or null`);
      }
      const shared: { title: string; notes?: string; estimated_duration?: number | null } = {
        title: (item.title as string).trim(),
      };
      if (item.notes !== undefined) {
        if (typeof item.notes !== 'string') throw new OperationError(`${item.type}: notes must be a string`);
        shared.notes = item.notes;
      }
      if (item.estimated_duration !== undefined) {
        if (!isNullableNumber(item.estimated_duration)) throw new OperationError(`${item.type}: estimated_duration must be a non-negative number or null`);
        shared.estimated_duration = item.estimated_duration;
      }
      if (item.type === 'add_task') {
        const op: Extract<Operation, { type: 'add_task' }> = {
          type: 'add_task',
          parent_id: (parentId as string | null) ?? null,
          ...shared,
        };
        if (item.priority !== undefined) {
          if (!isPriority(item.priority)) throw new OperationError('add_task: priority must be low, medium or high');
          op.priority = item.priority;
        }
        return op;
      }
      const op: Extract<Operation, { type: 'create_subtask' }> = {
        type: 'create_subtask',
        parent_id: parentId as string,
        ...shared,
      };
      return op;
    }
    case 'edit_task': {
      if (!isNonEmptyString(item.task_id)) throw new OperationError('edit_task: task_id must be a non-empty string');
      const op: Operation = { type: 'edit_task', task_id: item.task_id };
      const keys = ['title', 'notes', 'priority', 'estimated_duration'] as const;
      const present = keys.filter((k) => item[k] !== undefined);
      if (present.length === 0) throw new OperationError('edit_task: at least one field to edit is required');
      for (const k of present) {
        if (k === 'title') {
          if (!isNonEmptyString(item[k])) throw new OperationError('edit_task: title must be a non-empty string');
          op.title = (item[k] as string).trim();
        } else if (k === 'notes') {
          if (typeof item[k] !== 'string') throw new OperationError('edit_task: notes must be a string');
          op.notes = item[k];
        } else if (k === 'priority') {
          if (!isPriority(item[k])) throw new OperationError('edit_task: priority must be low, medium or high');
          op.priority = item[k];
        } else {
          if (!isNullableNumber(item[k])) throw new OperationError('edit_task: estimated_duration must be a non-negative number or null');
          op.estimated_duration = item[k];
        }
      }
      return op;
    }
    case 'move_task': {
      if (!isNonEmptyString(item.task_id)) throw new OperationError('move_task: task_id must be a non-empty string');
      if (!isNonEmptyString(item.destination)) throw new OperationError('move_task: destination must be "root", "later" or a task id');
      return { type: 'move_task', task_id: item.task_id, destination: item.destination };
    }
    default:
      throw new OperationError(`Unknown operation type "${String(item.type)}"`);
  }
}

function titleOf(state: AppState, id: string): string {
  const t = state.tasks.find((x) => x.id === id);
  return t ? t.title : `"${id}"`;
}

/**
 * Validates every operation against `state` and applies them to a deep clone.
 * Returns the resulting state plus human-readable proposals. Throws
 * OperationError if any single operation is invalid — in that case the
 * original state is untouched (atomicity).
 */
export function applyOperations(
  state: AppState,
  operations: Operation[],
): { state: AppState; proposals: Proposal[] } {
  const next = structuredClone(state);
  const proposals: Proposal[] = [];

  for (const op of operations) {
    const task = op.type === 'add_task' || op.type === 'create_subtask' ? undefined : findTask(next, op.task_id);
    if (op.type !== 'add_task' && op.type !== 'create_subtask' && !task) {
      throw new OperationError(`Task "${op.task_id}" does not exist`);
    }
    switch (op.type) {
      case 'complete_task':
        task!.status = 'done';
        proposals.push({ op, summary: `Mark "${task!.title}" complete` });
        break;
      case 'uncomplete_task':
        task!.status = 'todo';
        proposals.push({ op, summary: `Mark "${task!.title}" not complete` });
        break;
      case 'delete_task':
        proposals.push({ op, summary: `Delete "${task!.title}" and its subtasks` });
        next.tasks = next.tasks.filter((t) => !isSubtreeId(next, t.id, task!.id));
        break;
      case 'add_task': {
        if (op.parent_id !== null && !next.tasks.some((t) => t.id === op.parent_id)) {
          throw new OperationError(`Parent task "${op.parent_id}" does not exist`);
        }
        const created = makeTask(next.tasks, op.title, op.parent_id, op);
        next.tasks.push(created);
        const parent = op.parent_id ? titleOf(next, op.parent_id) : 'top level';
        proposals.push({ op, summary: `Add "${created.title}" under ${parent}` });
        break;
      }
      case 'create_subtask': {
        if (!next.tasks.some((t) => t.id === op.parent_id)) {
          throw new OperationError(`Parent task "${op.parent_id}" does not exist`);
        }
        const created = makeTask(next.tasks, op.title, op.parent_id, op);
        next.tasks.push(created);
        proposals.push({ op, summary: `Add subtask "${created.title}" under "${titleOf(next, op.parent_id)}"` });
        break;
      }
      case 'edit_task': {
        const changed: string[] = [];
        if (op.title !== undefined) {
          task!.title = op.title;
          changed.push('title');
        }
        if (op.notes !== undefined) {
          task!.notes = op.notes;
          changed.push('notes');
        }
        if (op.priority !== undefined) {
          task!.priority = op.priority;
          changed.push('priority');
        }
        if (op.estimated_duration !== undefined) {
          task!.estimatedDuration = op.estimated_duration;
          changed.push('estimated time');
        }
        proposals.push({ op, summary: `Edit "${task!.title}" (${changed.join(', ')})` });
        break;
      }
      case 'move_task': {
        const dest = op.destination;
        if (dest === 'root') {
          task!.parentId = null;
          proposals.push({ op, summary: `Move "${task!.title}" to top level` });
        } else if (dest === 'later') {
          task!.deferred = true;
          proposals.push({ op, summary: `Defer "${task!.title}"` });
        } else {
          if (!next.tasks.some((t) => t.id === dest)) {
            throw new OperationError(`Destination task "${dest}" does not exist`);
          }
          if (dest === task!.id) throw new OperationError('Cannot move a task under itself');
          if (isSubtreeId(next, dest, task!.id)) {
            throw new OperationError(`Cannot move "${task!.title}" under its own descendant`);
          }
          task!.parentId = dest;
          proposals.push({ op, summary: `Move "${task!.title}" under "${titleOf(next, dest)}"` });
        }
        break;
      }
    }
  }
  return { state: next, proposals };
}

function findTask(state: AppState, id: string): Task | undefined {
  return state.tasks.find((t) => t.id === id);
}

/** True when `id` is `root` or a descendant of `root`. */
function isSubtreeId(state: AppState, id: string, root: string): boolean {
  if (id === root) return true;
  const task = findTask(state, id);
  if (!task || task.parentId === null) return false;
  return isSubtreeId(state, task.parentId, root);
}

function makeTask(
  tasks: Task[],
  title: string,
  parentId: string | null,
  op: Extract<Operation, { type: 'add_task' | 'create_subtask' }>,
): Task {
  const now = Date.now();
  return {
    id: nextTaskId(tasks, title),
    title,
    status: 'todo',
    parentId,
    notes: op.notes ?? '',
    priority: 'priority' in op && op.priority ? op.priority : 'medium',
    estimatedDuration: op.estimated_duration ?? null,
    deferred: false,
    createdAt: now,
    updatedAt: now,
  };
}
