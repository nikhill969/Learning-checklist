import { AIError } from './ai.js';
import { OperationError, parseOperationBatch } from './operations.js';
import { AppState, PlanItem, Task, TaskNode, TodayPlan } from './types.js';

/** Renders the checklist as an indented, id-tagged listing for the model. */
function renderChecklist(tasks: Task[]): string {
  const childrenOf = new Map<string, Task[]>();
  for (const t of tasks) {
    const key = t.parentId ?? '';
    if (!childrenOf.has(key)) childrenOf.set(key, []);
    childrenOf.get(key)!.push(t);
  }

  const lines: string[] = [];
  const walk = (parentKey: string, depth: number) => {
    for (const t of childrenOf.get(parentKey) ?? []) {
      const status = t.status === 'done' ? 'done' : t.deferred ? 'deferred' : 'todo';
      const mins = t.estimatedDuration != null ? ` [${t.estimatedDuration}m]` : '';
      lines.push(`${'  '.repeat(depth)}- ${t.id} | ${t.title} | ${status}${mins}`);
      walk(t.id, depth + 1);
    }
  };
  walk('', 0);
  return lines.join('\n');
}

function renderContext(state: AppState): string {
  const c = state.context;
  return [
    `Goal: ${c.goal || '(not set)'}`,
    `Current knowledge: ${c.knowledge || '(not set)'}`,
    `Current courses: ${c.courses || '(not set)'}`,
    `Resources: ${c.resources || '(not set)'}`,
    `Typical daily study time: ${c.studyTime || '(not set)'}`,
    `Priorities: ${c.priorities || '(not set)'}`,
  ].join('\n');
}

export function buildUpdatePrompt(state: AppState, update: string): string {
  return `You are a curriculum planner. The user is working toward a long-term goal and
reports what they did. Your job: adjust the EXISTING checklist with small, structured
edits. Never regenerate the checklist from scratch. Preserve completed tasks.

LONG-TERM GOAL:
${state.context.goal || '(not set)'}

CURRENT CONTEXT:
${renderContext(state)}

EXISTING CHECKLIST (format: id | title | status [est. minutes]):
${renderChecklist(state.tasks)}

USER'S UPDATE:
${update}

Respond with exactly one JSON object:
{"operations": [ {type, ...}, ... ]}

Supported operation types:
- {"type":"complete_task","task_id":"<id>"}
- {"type":"uncomplete_task","task_id":"<id>"}
- {"type":"add_task","parent_id":"<id or null>","title":"...","estimated_duration":<minutes or null>}
- {"type":"create_subtask","parent_id":"<id>","title":"...","estimated_duration":<minutes or null>}
- {"type":"edit_task","task_id":"<id>","title":"...","notes":"...","priority":"low|medium|high","estimated_duration":<minutes or null>}
- {"type":"delete_task","task_id":"<id>"}
- {"type":"move_task","task_id":"<id>","destination":"<task id>|root|later"}

Rules:
1. Only reference task ids that appear in the checklist above.
2. Mark finished work complete; keep it complete.
3. If the user struggled with something, add a small reinforcement task (e.g. review + re-implement), don't just advance.
4. When the user says a subtopic is only half done, keep it incomplete — treat exposure as progress, not mastery.
5. Break large objectives into meaningful learning actions. Never create microtasks like "open browser" or "click link".
6. Prefer editing existing tasks over deleting; delete only when clearly obsolete.
7. "later" defers a task; useful for postponing downstream material.
8. Keep the checklist compact. Only add tasks that earn their place.`;
}

export function buildTodayPrompt(state: AppState, availableMinutes: number): string {
  return `You are a curriculum planner. Pick concrete tasks from the existing checklist for
today's study session. Use only tasks that exist in the checklist below.

LONG-TERM GOAL:
${state.context.goal || '(not set)'}

CURRENT PRIORITIES:
${state.context.priorities || '(not set)'}

AVAILABLE TIME TODAY: ${availableMinutes} minutes.

CHECKLIST (format: id | title | status [est. minutes]):
${renderChecklist(state.tasks)}

Respond with exactly one JSON object:
{"items": [{"task_id":"<id or null>","title":"<short task title>","minutes":<number>}, ...]}

Rules:
1. Prefer incomplete, non-deferred tasks with prerequisites satisfied.
2. Respect the available time budget; sum of minutes should roughly match it.
3. Order tasks sensibly (foundation first).
4. You may add a short review/wrap-up item with task_id null if it helps.
5. task_id must reference an existing checklist id, or be null.`;
}

function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) return fenced[1];
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) throw new AIError('AI response contained no JSON object');
  return text.slice(start, end + 1);
}

function parseJson<T>(text: string): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJson(text));
  } catch {
    throw new AIError('AI response was not valid JSON');
  }
  return parsed as T;
}

/** Parses the model's reply into a validated, applyable batch of operations. */
export function parseUpdateResponse(text: string) {
  try {
    return parseOperationBatch(parseJson(text));
  } catch (err) {
    if (err instanceof OperationError) throw err;
    throw new AIError(`Could not interpret AI response: ${(err as Error).message}`);
  }
}

export function parseTodayResponse(text: string): TodayPlan {
  const raw = parseJson<{ items?: unknown }>(text);
  if (!Array.isArray(raw.items)) throw new AIError('AI response must contain an "items" array');
  const items: PlanItem[] = raw.items.map((item, i) => {
    const it = (item ?? {}) as Record<string, unknown>;
    if (typeof it.title !== 'string' || it.title.trim() === '') {
      throw new AIError(`Plan item ${i} is missing a title`);
    }
    const minutes = typeof it.minutes === 'number' ? Math.max(0, Math.round(it.minutes)) : 0;
    const taskId = it.task_id === undefined || it.task_id === null ? null : String(it.task_id);
    return { task_id: taskId, title: it.title.trim(), minutes };
  });
  if (items.length === 0) throw new AIError('AI produced an empty plan');
  return { availableMinutes: 0, items };
}

/** Flattens the task tree in display order (used by the frontend for reference). */
export function toFlatDisplay(nodes: TaskNode[], depth = 0): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    out.push(`${'  '.repeat(depth)}- ${n.id} | ${n.title} | ${n.status}`);
    out.push(...toFlatDisplay(n.children, depth + 1));
  }
  return out;
}
