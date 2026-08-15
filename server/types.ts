export type TaskStatus = 'todo' | 'done';
export type Priority = 'low' | 'medium' | 'high';

export interface Task {
  id: string;
  title: string;
  status: TaskStatus;
  parentId: string | null;
  notes: string;
  priority: Priority;
  /** Estimated time in minutes, if known. */
  estimatedDuration: number | null;
  /** True when the planner moved the task to "later" (deferred). */
  deferred: boolean;
  createdAt: number;
  updatedAt: number;
}

/** A task with its descendants attached, used for API responses and prompts. */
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

export interface AppState {
  tasks: Task[];
  context: StudyContext;
}

export function emptyContext(): StudyContext {
  return {
    goal: '',
    knowledge: '',
    courses: '',
    resources: '',
    studyTime: '',
    priorities: '',
  };
}

export function emptyState(): AppState {
  return { tasks: [], context: emptyContext() };
}

/* ------------------------------------------------------------------ */
/* Structured AI operations                                            */
/* ------------------------------------------------------------------ */

export type Operation =
  | { type: 'complete_task'; task_id: string }
  | { type: 'uncomplete_task'; task_id: string }
  | {
      type: 'add_task';
      parent_id: string | null;
      title: string;
      notes?: string;
      estimated_duration?: number | null;
      priority?: Priority;
    }
  | {
      type: 'edit_task';
      task_id: string;
      title?: string;
      notes?: string;
      priority?: Priority;
      estimated_duration?: number | null;
    }
  | { type: 'delete_task'; task_id: string }
  | { type: 'move_task'; task_id: string; destination: string }
  | {
      type: 'create_subtask';
      parent_id: string;
      title: string;
      notes?: string;
      estimated_duration?: number | null;
    };

/** A parsed AI response: a batch of structured operations. */
export interface OperationBatch {
  operations: Operation[];
}

/** A single validated operation rendered as a human-readable proposal. */
export interface Proposal {
  op: Operation;
  /** Human-readable summary shown to the user before applying. */
  summary: string;
}

export interface PlanItem {
  task_id: string | null;
  title: string;
  minutes: number;
}

export interface TodayPlan {
  availableMinutes: number;
  items: PlanItem[];
}
