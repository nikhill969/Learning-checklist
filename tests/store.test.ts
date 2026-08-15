import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Store } from '../server/store.js';

let dir: string;
let file: string;
let store: Store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-store-'));
  file = path.join(dir, 'store.json');
  store = new Store(file);
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('Store task CRUD', () => {
  it('creates a task with a stable, human-readable id', () => {
    const t = store.createTask({ title: 'Data Structures', parentId: null });
    expect(t.id).toBe('data-structures');
    expect(t.status).toBe('todo');
    expect(store.getTask(t.id)?.id).toBe(t.id);
  });

  it('keeps ids stable across edits', () => {
    const t = store.createTask({ title: 'Linear Algebra', parentId: null });
    store.updateTask(t.id, { title: 'Linear Algebra II' });
    const again = store.getTask('linear-algebra');
    expect(again?.title).toBe('Linear Algebra II');
    expect(again?.id).toBe('linear-algebra');
  });

  it('deduplicates generated ids', () => {
    const a = store.createTask({ title: 'BFS', parentId: null });
    const b = store.createTask({ title: 'BFS', parentId: null });
    expect(a.id).toBe('bfs');
    expect(b.id).toBe('bfs-2');
  });

  it('creates nested subtasks', () => {
    const parent = store.createTask({ title: 'Trees', parentId: null });
    const child = store.createTask({ title: 'Preorder', parentId: parent.id });
    const tree = store.getTree();
    expect(tree).toHaveLength(1);
    expect(tree[0].id).toBe('trees');
    expect(tree[0].children).toHaveLength(1);
    expect(tree[0].children[0].id).toBe(child.id);
  });

  it('builds arbitrary-depth nesting', () => {
    const ml = store.createTask({ title: 'Machine Learning', parentId: null });
    const math = store.createTask({ title: 'Mathematics', parentId: ml.id });
    const la = store.createTask({ title: 'Linear Algebra', parentId: math.id });
    const tree = store.getTree()[0];
    expect(tree.children[0].id).toBe('mathematics');
    expect(tree.children[0].children[0].id).toBe(la.id);
  });

  it('toggles completion', () => {
    const t = store.createTask({ title: 'Queues', parentId: null });
    store.toggleTask(t.id);
    expect(store.getTask(t.id)?.status).toBe('done');
    store.toggleTask(t.id);
    expect(store.getTask(t.id)?.status).toBe('todo');
  });

  it('edits task fields', () => {
    const t = store.createTask({ title: 'BFS', parentId: null, estimatedDuration: 30 });
    store.updateTask(t.id, { title: 'BFS implementation', notes: 'from memory', estimatedDuration: 45, priority: 'high' });
    const updated = store.getTask(t.id)!;
    expect(updated.title).toBe('BFS implementation');
    expect(updated.notes).toBe('from memory');
    expect(updated.estimatedDuration).toBe(45);
    expect(updated.priority).toBe('high');
  });

  it('deletes a task and all descendants', () => {
    const ml = store.createTask({ title: 'Machine Learning', parentId: null });
    const math = store.createTask({ title: 'Mathematics', parentId: ml.id });
    const la = store.createTask({ title: 'Linear Algebra', parentId: math.id });
    const deleted = store.deleteTask(ml.id);
    expect(deleted.sort()).toEqual(['machine-learning', 'mathematics', 'linear-algebra'].sort());
    expect(store.getState().tasks).toHaveLength(0);
    expect(store.getTask(la.id)).toBeUndefined();
  });

  it('moves a task under a new parent and to root', () => {
    const a = store.createTask({ title: 'Algorithms', parentId: null });
    const graphs = store.createTask({ title: 'Graphs', parentId: null });
    const bfs = store.createTask({ title: 'BFS', parentId: a.id });
    expect(store.moveTask(bfs.id, graphs.id)).toBe(true);
    expect(store.getTask(bfs.id)?.parentId).toBe(graphs.id);
    expect(store.moveTask(bfs.id, null)).toBe(true);
    expect(store.getTask(bfs.id)?.parentId).toBeNull();
  });

  it('refuses to move a task under its own descendant', () => {
    const a = store.createTask({ title: 'A', parentId: null });
    const b = store.createTask({ title: 'B', parentId: a.id });
    const c = store.createTask({ title: 'C', parentId: b.id });
    expect(store.moveTask(a.id, c.id)).toBe(false);
    expect(store.getTask(a.id)?.parentId).toBeNull();
  });

  it('defers tasks', () => {
    const dfs = store.createTask({ title: 'DFS', parentId: null });
    store.setDeferred(dfs.id, true);
    expect(store.getTask(dfs.id)?.deferred).toBe(true);
  });
});

describe('Store persistence', () => {
  it('persists state to disk and reloads it', () => {
    const parent = store.createTask({ title: 'Data Structures', parentId: null });
    store.createTask({ title: 'Arrays', parentId: parent.id });
    store.toggleTask('arrays');
    store.setContext({ goal: 'Prepare for an AI/ML master\u2019s' });
    store.save();

    const reloaded = new Store(file);
    const tree = reloaded.getTree();
    expect(tree).toHaveLength(1);
    expect(tree[0].children[0].status).toBe('done');
    expect(reloaded.getContext().goal).toBe('Prepare for an AI/ML master\u2019s');
  });

  it('keeps a backup of the previous state after save', () => {
    store.createTask({ title: 'First', parentId: null });
    store.save();
    store.createTask({ title: 'Second', parentId: null });
    store.save();
    expect(fs.existsSync(`${file}.bak`)).toBe(true);
  });
});
