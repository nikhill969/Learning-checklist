export type TaskStatus = 'todo' | 'done';
export type Priority = 'low' | 'medium' | 'high';

export interface Task {
  id: string;
  title: string;
  status: TaskStatus;
  parentId: string | null;
  notes: string;
  priority: Priority;
  estimatedDuration: number | null;
  deferred: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface TaskNode extends Task {
  children: TaskNode[];
}

export interface StudyContext {
  goal: string;
  knowledge: string;
  courses: string;
  resources: string;
  studyTime: string;
  priorities: string;
}

export interface Proposal {
  op: Operation;
  summary: string;
}

export type Operation =
  | { type: 'complete_task'; task_id: string }
  | { type: 'uncomplete_task'; task_id: string }
  | { type: 'add_task'; parent_id: string | null; title: string; notes?: string; estimated_duration?: number | null; priority?: Priority }
  | { type: 'edit_task'; task_id: string; title?: string; notes?: string; priority?: Priority; estimated_duration?: number | null }
  | { type: 'delete_task'; task_id: string }
  | { type: 'move_task'; task_id: string; destination: string }
  | { type: 'create_subtask'; parent_id: string; title: string; notes?: string; estimated_duration?: number | null };

export interface TodayPlan {
  availableMinutes: number;
  items: { task_id: string | null; title: string; minutes: number }[];
}

export interface StateResponse {
  tasks: TaskNode[];
  context: StudyContext;
}

/** API settings as returned by the server. The API key is never sent to the client. */
export interface SettingsResponse {
  baseUrl: string;
  model: string;
  apiKeySet: boolean;
  apiKeyMasked: string;
}
