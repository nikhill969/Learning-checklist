import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { Store } from '../server/store.js';
import { FakeProvider } from './helpers.js';

function makeStore(): Store {
  return new Store(null); // in-memory; persistence is covered by store.test.ts
}

describe('Checklist API', () => {
  it('creates the full nested curriculum and exposes it as a tree', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'));

    const structure: { title: string; parent: string | null }[] = [
      { title: 'Data Structures', parent: null },
      { title: 'Arrays', parent: 'data-structures' },
      { title: 'Linked Lists', parent: 'data-structures' },
      { title: 'Trees', parent: 'data-structures' },
      { title: 'Preorder', parent: 'trees' },
      { title: 'Inorder', parent: 'trees' },
      { title: 'Postorder', parent: 'trees' },
      { title: 'BFS', parent: 'data-structures' },
      { title: 'Lecture 1', parent: 'bfs' },
      { title: 'Lecture 2', parent: 'bfs' },
      { title: 'Implementation', parent: 'bfs' },
      { title: 'DFS', parent: 'data-structures' },
    ];
    for (const { title, parent } of structure) {
      const res = await request(app).post('/api/tasks').send({ title, parentId: parent });
      expect(res.status).toBe(201);
    }

    const res = await request(app).get('/api/state');
    expect(res.status).toBe(200);
    const ds = res.body.tasks.find((t: { title: string }) => t.title === 'Data Structures');
    expect(ds.children.map((c: { title: string }) => c.title)).toEqual([
      'Arrays',
      'Linked Lists',
      'Trees',
      'BFS',
      'DFS',
    ]);
    const trees = ds.children.find((c: { title: string }) => c.title === 'Trees');
    expect(trees.children.map((c: { title: string }) => c.title)).toEqual(['Preorder', 'Inorder', 'Postorder']);
  });

  it('completes, edits and deletes tasks', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'));
    await request(app).post('/api/tasks').send({ title: 'Queues', parentId: null });

    await request(app).post('/api/tasks/queues/toggle');
    let state = (await request(app).get('/api/state')).body;
    expect(state.tasks[0].status).toBe('done');

    await request(app).patch('/api/tasks/queues').send({ title: 'Queue implementation', notes: 'from memory' });
    state = (await request(app).get('/api/state')).body;
    expect(state.tasks[0].title).toBe('Queue implementation');
    expect(state.tasks[0].notes).toBe('from memory');

    await request(app).delete('/api/tasks/queues');
    state = (await request(app).get('/api/state')).body;
    expect(state.tasks).toHaveLength(0);
  });

  it('persists the study context', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'));
    await request(app)
      .put('/api/context')
      .send({ goal: 'Prepare for an AI/ML master\u2019s', studyTime: '2 hours a day' });
    const ctx = (await request(app).get('/api/context')).body;
    expect(ctx.goal).toBe('Prepare for an AI/ML master\u2019s');
    expect(ctx.studyTime).toBe('2 hours a day');
  });
});

describe('AI planner API workflow', () => {
  it('sends the existing state to the AI, proposes changes, and applies them only on approval', async () => {
    const provider = new FakeProvider(() => {
      const ops = {
        operations: [
          { type: 'complete_task', task_id: 'preorder' },
          { type: 'complete_task', task_id: 'postorder' },
          { type: 'create_subtask', parent_id: 'bfs', title: 'Review queue implementation', estimated_duration: 15 },
          { type: 'add_task', parent_id: 'bfs', title: 'Implement BFS from memory', estimated_duration: 30 },
          { type: 'move_task', task_id: 'dfs', destination: 'later' },
        ],
      };
      return JSON.stringify(ops);
    });
    const app = createApp(makeStore(), provider);

    // Build the state the AI should see.
    const structure: { title: string; parent: string | null }[] = [
      { title: 'Data Structures', parent: null },
      { title: 'Arrays', parent: 'data-structures' },
      { title: 'Trees', parent: 'data-structures' },
      { title: 'Preorder', parent: 'trees' },
      { title: 'Postorder', parent: 'trees' },
      { title: 'BFS', parent: 'data-structures' },
      { title: 'Lecture 1', parent: 'bfs' },
      { title: 'DFS', parent: 'data-structures' },
    ];
    for (const { title, parent } of structure) {
      await request(app).post('/api/tasks').send({ title, parentId: parent });
    }
    await request(app).post('/api/tasks/preorder/toggle');
    await request(app).post('/api/tasks/postorder/toggle');

    // 1. The update must include the existing state.
    const updateRes = await request(app)
      .post('/api/plan/update')
      .send({ update: 'I finished preorder and postorder. I struggled with queues. 2 hours tomorrow.' });
    expect(updateRes.status).toBe(200);
    expect(provider.calls[0]).toContain('preorder');
    expect(provider.calls[0]).toContain('I finished preorder');

    // 2. Proposals are returned but nothing is applied yet.
    const proposals = updateRes.body.proposals;
    expect(proposals.map((p: { summary: string }) => p.summary)).toEqual([
      'Mark "Preorder" complete',
      'Mark "Postorder" complete',
      'Add subtask "Review queue implementation" under "BFS"',
      'Add "Implement BFS from memory" under BFS',
      'Defer "DFS"',
    ]);
    let state = (await request(app).get('/api/state')).body;
    expect(state.tasks.find((t: { id: string }) => t.id === 'review-queue-implementation')).toBeUndefined();

    // 3. Approve and apply.
    const applyRes = await request(app)
      .post('/api/plan/apply')
      .send({ operations: proposals.map((p: { op: unknown }) => p.op) });
    expect(applyRes.status).toBe(200);

    // 4. Verify the updated checklist: progress preserved, new tasks added, DFS deferred.
    state = (await request(app).get('/api/state')).body;
    const byId = new Map<string, { id: string; title: string; status: string; deferred: boolean; parentId: string | null }>();
    const flat: typeof state.tasks = [];
    const walk = (nodes: typeof state.tasks) => {
      for (const n of nodes) {
        flat.push(n);
        if (n.children) walk(n.children);
      }
    };
    walk(state.tasks);
    for (const t of flat) byId.set(t.id, t);

    expect(byId.get('preorder')?.status).toBe('done');
    expect(byId.get('postorder')?.status).toBe('done');
    expect(byId.get('bfs')?.status).toBe('todo');
    expect(byId.get('review-queue-implementation')?.title).toBe('Review queue implementation');
    expect(byId.get('review-queue-implementation')?.parentId).toBe('bfs');
    expect(byId.get('implement-bfs-from-memory')?.title).toBe('Implement BFS from memory');
    expect(byId.get('dfs')?.deferred).toBe(true);
    // Nothing unrelated disappeared.
    expect(byId.get('arrays')).toBeDefined();
    expect(byId.get('lecture-1')).toBeDefined();
  });

  it('rejects a malformed AI response and applies nothing', async () => {
    const provider = new FakeProvider(() => 'this is not json at all');
    const app = createApp(makeStore(), provider);
    await request(app).post('/api/tasks').send({ title: 'BFS', parentId: null });

    const res = await request(app).post('/api/plan/update').send({ update: 'I finished BFS.' });
    expect(res.status).toBe(400);
    const state = (await request(app).get('/api/state')).body;
    expect(state.tasks).toHaveLength(1);
    expect(state.tasks[0].status).toBe('todo');
  });

  it('rejects operations referencing unknown tasks in an apply batch', async () => {
    const app = createApp(makeStore(), new FakeProvider(() => '{}'));
    await request(app).post('/api/tasks').send({ title: 'BFS', parentId: null });

    const res = await request(app).post('/api/plan/apply').send({
      operations: [{ type: 'complete_task', task_id: 'ghost' }],
    });
    expect(res.status).toBe(400);
    const state = (await request(app).get('/api/state')).body;
    expect(state.tasks[0].status).toBe('todo');
  });

  it('produces a daily plan from the AI', async () => {
    const provider = new FakeProvider((prompt) => {
      expect(prompt).toContain('AVAILABLE TIME TODAY: 120 minutes');
      return JSON.stringify({
        items: [
          { task_id: 'lecture-1', title: 'Finish BFS lecture 1', minutes: 25 },
          { task_id: null, title: 'Review mistakes', minutes: 10 },
        ],
      });
    });
    const app = createApp(makeStore(), provider);
    await request(app).post('/api/tasks').send({ title: 'BFS', parentId: null });
    await request(app).post('/api/tasks').send({ title: 'Lecture 1', parentId: 'bfs' });

    const res = await request(app).post('/api/plan/today').send({ availableMinutes: 120 });
    expect(res.status).toBe(200);
    expect(res.body.availableMinutes).toBe(120);
    expect(res.body.items[0]).toMatchObject({ task_id: 'lecture-1', title: 'Finish BFS lecture 1', minutes: 25 });
    expect(res.body.items[1].task_id).toBeNull();
  });

  it('returns a clear error when no AI key is configured', async () => {
    const { APIProvider } = await import('../server/ai.js');
    const provider = new APIProvider(); // no key
    const app = createApp(makeStore(), provider);
    const res = await request(app).post('/api/plan/update').send({ update: 'I studied today.' });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('AI_API_KEY');
  });
});
