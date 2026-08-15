import { describe, expect, it } from 'vitest';
import { OperationError, applyOperations, parseOperationBatch } from '../server/operations.js';
import { emptyState } from '../server/types.js';
import type { AppState, Operation } from '../server/types.js';

function seedState(): AppState {
  const state = emptyState();
  const mk = (title: string, parentId: string | null): string => {
    const task = {
      id: '',
      title,
      status: 'todo' as const,
      parentId,
      notes: '',
      priority: 'medium' as const,
      estimatedDuration: null as number | null,
      deferred: false,
      createdAt: 1,
      updatedAt: 1,
    };
    const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const id = state.tasks.some((t) => t.id === base) ? `${base}-2` : base;
    task.id = id;
    state.tasks.push(task);
    return id;
  };
  mk('Data Structures', null);
  mk('Arrays', 'data-structures');
  mk('Linked Lists', 'data-structures');
  mk('Trees', 'data-structures');
  mk('Preorder', 'trees');
  mk('Postorder', 'trees');
  mk('BFS', 'data-structures');
  mk('Lecture 1', 'bfs');
  mk('DFS', 'data-structures');
  return state;
}

function apply(state: AppState, ops: Operation[]) {
  return applyOperations(state, ops);
}

describe('parseOperationBatch', () => {
  it('parses a valid batch', () => {
    const raw = {
      operations: [
        { type: 'complete_task', task_id: 'preorder' },
        { type: 'add_task', parent_id: 'bfs', title: 'Implement BFS from memory', estimated_duration: 30 },
      ],
    };
    const batch = parseOperationBatch(raw);
    expect(batch.operations).toHaveLength(2);
    expect(batch.operations[1].type).toBe('add_task');
  });

  it('rejects non-object responses', () => {
    expect(() => parseOperationBatch('nope')).toThrow(OperationError);
    expect(() => parseOperationBatch({ items: [] })).toThrow(OperationError);
  });

  it('rejects empty operation arrays', () => {
    expect(() => parseOperationBatch({ operations: [] })).toThrow(/no operations/);
  });

  it('rejects unknown operation types', () => {
    expect(() => parseOperationBatch({ operations: [{ type: 'drop_database' }] })).toThrow(/Unknown operation type/);
  });

  it('rejects missing task ids', () => {
    expect(() => parseOperationBatch({ operations: [{ type: 'complete_task' }] })).toThrow(/task_id/);
  });

  it('rejects missing titles on add_task', () => {
    expect(() => parseOperationBatch({ operations: [{ type: 'add_task', parent_id: null }] })).toThrow(/title/);
  });
});

describe('applyOperations', () => {
  it('completes and uncompletes tasks', () => {
    const state = seedState();
    const { state: next } = apply(state, [
      { type: 'complete_task', task_id: 'preorder' },
      { type: 'complete_task', task_id: 'postorder' },
    ]);
    expect(next.tasks.find((t) => t.id === 'preorder')?.status).toBe('done');
    expect(next.tasks.find((t) => t.id === 'postorder')?.status).toBe('done');

    const { state: next2 } = apply(next, [{ type: 'uncomplete_task', task_id: 'preorder' }]);
    expect(next2.tasks.find((t) => t.id === 'preorder')?.status).toBe('todo');
  });

  it('adds tasks and subtasks with generated ids', () => {
    const state = seedState();
    const { state: next } = apply(state, [
      { type: 'add_task', parent_id: 'bfs', title: 'Implement BFS from memory', estimated_duration: 30 },
      { type: 'add_task', parent_id: null, title: 'Probability' },
      { type: 'create_subtask', parent_id: 'trees', title: 'Inorder' },
    ]);
    const impl = next.tasks.find((t) => t.title === 'Implement BFS from memory')!;
    expect(impl.parentId).toBe('bfs');
    expect(impl.id).toBe('implement-bfs-from-memory');
    expect(impl.estimatedDuration).toBe(30);
    expect(next.tasks.some((t) => t.title === 'Probability' && t.parentId === null)).toBe(true);
    const inorder = next.tasks.find((t) => t.title === 'Inorder')!;
    expect(inorder.parentId).toBe('trees');
  });

  it('edits a task', () => {
    const state = seedState();
    const { state: next } = apply(state, [
      { type: 'edit_task', task_id: 'bfs', title: 'BFS (Breadth-First Search)', estimated_duration: 60 },
    ]);
    const bfs = next.tasks.find((t) => t.id === 'bfs')!;
    expect(bfs.title).toBe('BFS (Breadth-First Search)');
    expect(bfs.estimatedDuration).toBe(60);
  });

  it('deletes a task and its subtree', () => {
    const state = seedState();
    const { state: next } = apply(state, [{ type: 'delete_task', task_id: 'trees' }]);
    expect(next.tasks.some((t) => t.id === 'trees')).toBe(false);
    expect(next.tasks.some((t) => t.id === 'preorder')).toBe(false);
    expect(next.tasks.some((t) => t.id === 'postorder')).toBe(false);
    expect(next.tasks.some((t) => t.id === 'bfs')).toBe(true);
  });

  it('moves tasks to root, under a parent, or defers', () => {
    const state = seedState();
    const { state: next } = apply(state, [
      { type: 'move_task', task_id: 'dfs', destination: 'later' },
    ]);
    expect(next.tasks.find((t) => t.id === 'dfs')?.deferred).toBe(true);

    const { state: next2 } = apply(seedState(), [
      { type: 'move_task', task_id: 'dfs', destination: 'bfs' },
    ]);
    expect(next2.tasks.find((t) => t.id === 'dfs')?.parentId).toBe('bfs');

    const { state: next3 } = apply(seedState(), [
      { type: 'move_task', task_id: 'bfs', destination: 'root' },
    ]);
    expect(next3.tasks.find((t) => t.id === 'bfs')?.parentId).toBeNull();
  });

  it('rejects a batch referencing a missing task id', () => {
    const state = seedState();
    expect(() => apply(state, [{ type: 'complete_task', task_id: 'nonexistent' }])).toThrow(/does not exist/);
  });

  it('rejects a move to a missing destination', () => {
    const state = seedState();
    expect(() => apply(state, [{ type: 'move_task', task_id: 'dfs', destination: 'nope' }])).toThrow(/does not exist/);
  });

  it('rejects moving a task under its own descendant', () => {
    const state = seedState();
    expect(() => apply(state, [{ type: 'move_task', task_id: 'data-structures', destination: 'trees' }])).toThrow(/descendant/);
    // The failed batch changed nothing.
    expect(state.tasks.find((t) => t.id === 'data-structures')?.parentId).toBeNull();
  });

  it('is atomic: one invalid operation rejects the whole batch and changes nothing', () => {
    const state = seedState();
    const before = JSON.stringify(state);
    const ops: Operation[] = [
      { type: 'complete_task', task_id: 'preorder' },
      { type: 'delete_task', task_id: 'bfs' },
      { type: 'complete_task', task_id: 'ghost' }, // invalid
    ];
    expect(() => apply(state, ops)).toThrow(OperationError);
    expect(JSON.stringify(state)).toBe(before);
    expect(state.tasks.find((t) => t.id === 'preorder')?.status).toBe('todo');
    expect(state.tasks.some((t) => t.id === 'bfs')).toBe(true);
  });

  it('preserves completed tasks through unrelated updates', () => {
    const state = seedState();
    const { state: next } = apply(state, [
      { type: 'complete_task', task_id: 'preorder' },
      { type: 'add_task', parent_id: 'bfs', title: 'Review queue implementation', estimated_duration: 15 },
    ]);
    const result = apply(next, [{ type: 'move_task', task_id: 'dfs', destination: 'later' }]);
    expect(result.state.tasks.find((t) => t.id === 'preorder')?.status).toBe('done');
    expect(result.state.tasks.find((t) => t.id === 'review-queue-implementation')?.title).toBe('Review queue implementation');
  });

  it('never mutates the input state', () => {
    const state = seedState();
    const snapshot = JSON.stringify(state);
    apply(state, [
      { type: 'complete_task', task_id: 'preorder' },
      { type: 'delete_task', task_id: 'bfs' },
    ]);
    expect(JSON.stringify(state)).toBe(snapshot);
  });
});
