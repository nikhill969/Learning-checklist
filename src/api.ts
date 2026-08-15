import { Operation, Priority, SettingsResponse, StateResponse, StudyContext, TodayPlan, Proposal, Task, TaskNode } from './types';

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      /* keep default message */
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  getState: () => request<StateResponse>('/api/state'),

  createTask: (input: { title: string; parentId: string | null; notes?: string; priority?: Priority; estimatedDuration?: number | null }) =>
    request<Task>('/api/tasks', { method: 'POST', body: JSON.stringify(input) }),

  updateTask: (id: string, patch: Partial<Pick<Task, 'title' | 'notes' | 'priority' | 'estimatedDuration' | 'deferred'>>) =>
    request<Task>(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  toggleTask: (id: string) => request<Task>(`/api/tasks/${id}/toggle`, { method: 'POST' }),

  deleteTask: (id: string) => request<{ deleted: string[] }>(`/api/tasks/${id}`, { method: 'DELETE' }),

  moveTask: (id: string, parentId: string | null) =>
    request<{ ok: boolean }>(`/api/tasks/${id}/move`, { method: 'POST', body: JSON.stringify({ parentId }) }),

  putContext: (patch: Partial<StudyContext>) => request<StudyContext>('/api/context', { method: 'PUT', body: JSON.stringify(patch) }),

  getSettings: () => request<SettingsResponse>('/api/settings'),

  putSettings: (patch: { apiKey?: string | null; baseUrl?: string; model?: string }) =>
    request<SettingsResponse>('/api/settings', { method: 'PUT', body: JSON.stringify(patch) }),

  planUpdate: (update: string) => request<{ proposals: Proposal[] }>('/api/plan/update', { method: 'POST', body: JSON.stringify({ update }) }),

  planApply: (operations: Operation[]) =>
    request<{ proposals: Proposal[]; tasks: TaskNode[]; context: StudyContext }>('/api/plan/apply', {
      method: 'POST',
      body: JSON.stringify({ operations }),
    }),

  planToday: (availableMinutes: number) =>
    request<TodayPlan>('/api/plan/today', { method: 'POST', body: JSON.stringify({ availableMinutes }) }),
};
