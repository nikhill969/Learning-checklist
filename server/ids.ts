import { Task } from './types.js';

export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'task';
}

/** Stable, human-readable id: "Implement BFS from memory" -> "implement-bfs-from-memory". */
export function nextTaskId(tasks: Task[], title: string): string {
  const base = slugify(title);
  let candidate = base;
  let n = 2;
  while (tasks.some((t) => t.id === candidate)) {
    candidate = `${base}-${n}`;
    n += 1;
  }
  return candidate;
}
