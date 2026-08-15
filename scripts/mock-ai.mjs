#!/usr/bin/env node
/**
 * A tiny OpenAI-compatible mock used to exercise the AI planner flow without a
 * real API key. Start it, then run the app with:
 *   AI_API_KEY=mock AI_BASE_URL=http://localhost:4000/v1 npm run start
 *
 * It parses the checklist embedded in the prompt and returns plausible
 * structured operations — completing tasks mentioned as finished, adding a
 * reinforcement task when the user reports struggling, deferring material the
 * user wants to postpone, and building a daily plan from available time.
 */
import http from 'node:http';

const PORT = Number(process.env.MOCK_AI_PORT ?? 4000);

function parseChecklistIds(prompt) {
  const ids = [];
  for (const line of prompt.split('\n')) {
    const m = line.match(/^\s*- ([a-z0-9-]+) \| (.+?) \| (\w+)/);
    if (m) ids.push({ id: m[1], title: m[2], status: m[3] });
  }
  return ids;
}

function updateResponse(prompt) {
  const tasks = parseChecklistIds(prompt);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const updateSection = (prompt.split("USER'S UPDATE:")[1] ?? prompt).split('Respond with')[0];
  const lower = updateSection.toLowerCase();
  const ops = [];

  for (const t of tasks) {
    if (t.status === 'todo' && /preorder|postorder/.test(t.id) && lower.includes('finished')) {
      ops.push({ type: 'complete_task', task_id: t.id });
    }
  }

  if (byId.has('bfs') && (lower.includes('struggled') || lower.includes('implement'))) {
    ops.push({ type: 'create_subtask', parent_id: 'bfs', title: 'Review queue implementation', estimated_duration: 15 });
    if (!tasks.some((x) => x.title === 'Implement BFS from memory')) {
      ops.push({ type: 'create_subtask', parent_id: 'bfs', title: 'Implement BFS from memory', estimated_duration: 30 });
    }
  }

  if (byId.has('dfs') && (lower.includes('later') || lower.includes('defer') || lower.includes('postpone'))) {
    ops.push({ type: 'move_task', task_id: 'dfs', destination: 'later' });
  }

  return { operations: ops };
}

function todayResponse(prompt) {
  const tasks = parseChecklistIds(prompt).filter((t) => t.status === 'todo');
  const minutesMatch = prompt.match(/AVAILABLE TIME TODAY: (\d+) minutes/);
  const available = minutesMatch ? Number(minutesMatch[1]) : 120;
  const items = [];
  let used = 0;

  const ordered = [...tasks].sort((a, b) => a.title.length - b.title.length);
  for (const t of ordered) {
    if (used >= available - 10) break;
    const m = Math.min(45, Math.max(15, Math.round((available - used) / Math.max(1, ordered.length - items.length))));
    items.push({ task_id: t.id, title: t.title, minutes: m });
    used += m;
  }
  if (items.length === 0) {
    items.push({ task_id: null, title: 'Pick one topic and study it for 30 minutes', minutes: 30 });
  }
  return { items };
}

const server = http.createServer((req, res) => {
  if (req.method !== 'POST' || !req.url.startsWith('/v1/chat/completions')) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found' }));
    return;
  }
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'bad request' }));
      return;
    }
    const prompt = (parsed.messages ?? []).map((m) => m.content ?? '').join('\n');
    console.error('--- PROMPT START ---\n' + prompt + '\n--- PROMPT END ---');
    const content = prompt.includes('AVAILABLE TIME TODAY')
      ? JSON.stringify(todayResponse(prompt))
      : JSON.stringify(updateResponse(prompt));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }));
  });
});

server.listen(PORT, () => {
  console.log(`Mock AI listening on http://localhost:${PORT}/v1`);
});
