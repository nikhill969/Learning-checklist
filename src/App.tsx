import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { ApiSettingsPanel } from './components/ApiSettingsPanel';
import { Checklist } from './components/Checklist';
import { ContextEditor } from './components/ContextEditor';
import { PlannerPanel } from './components/PlannerPanel';
import { IconCalendar, IconPlus, IconSparkle } from './components/icons';
import { Operation, Priority, Proposal, StateResponse, TodayPlan } from './types';

export default function App() {
  const [state, setState] = useState<StateResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const newTaskRequest = useRef<() => void>(() => {});

  const refresh = useCallback(async () => {
    setState(await api.getState());
  }, []);

  useEffect(() => {
    refresh().catch((e) => setLoadError((e as Error).message));
  }, [refresh]);

  const runTask = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await refresh();
    } catch (e) {
      window.alert((e as Error).message);
    }
  };

  if (loadError) {
    return (
      <div className="app">
        <p className="error">Could not load the checklist: {loadError}</p>
      </div>
    );
  }
  if (!state) return <div className="app">Loading…</div>;

  const handleCreate = (parentId: string | null, input: { title: string; notes?: string; priority?: Priority; estimatedDuration?: number | null }) =>
    runTask(() => api.createTask({ parentId, ...input }));

  const handleUpdate = (id: string, patch: { title?: string; notes?: string; priority?: Priority; estimatedDuration?: number | null }) =>
    runTask(() => api.updateTask(id, patch));

  const handleDelete = (id: string) => {
    const task = state.tasks.flatMap((t) => [t, ...t.children]).find((t) => t.id === id);
    if (!window.confirm(`Delete "${task?.title ?? id}" and all its subtasks?`)) return;
    void runTask(() => api.deleteTask(id));
  };

  const requestNewTask = () => {
    newTaskRequest.current();
    document.getElementById('tasks-card')?.scrollIntoView();
  };

  return (
    <div className="app">
      <header className="app-header">
        <h1>Learning Checklist</h1>
        <p className="tagline">Your curriculum, managed by an AI planner.</p>
      </header>

      <div className="layout">
        <aside className="sidebar" aria-label="Quick actions and navigation">
          <div className="sidebar-sect">
            <h3>Quick Action</h3>
            <button type="button" className="qaction" onClick={requestNewTask}>
              <IconPlus size={16} />
              <span>New task</span>
            </button>
            <a className="qaction" href="#planner-card">
              <IconSparkle size={16} />
              <span>Update Plan</span>
            </a>
            <a className="qaction" href="#planner-card">
              <IconCalendar size={16} />
              <span>Plan Today</span>
            </a>
          </div>

          <hr className="divider" />

          <div className="sidebar-sect">
            <h3>Navigation</h3>
            <a className="navlink" href="#tasks-card">
              Tasks
            </a>
            <a className="navlink" href="#planner-card">
              Planner
            </a>
            <a className="navlink" href="#context-card">
              Context
            </a>
            <a className="navlink" href="#settings-card">
              API Settings
            </a>
          </div>
        </aside>

        <main className="main-col">
          <Checklist
            tasks={state.tasks}
            onToggle={(id) => runTask(() => api.toggleTask(id))}
            onCreate={handleCreate}
            onUpdate={handleUpdate}
            onDelete={handleDelete}
            onRegisterNewTask={(fn) => {
              newTaskRequest.current = fn;
            }}
          />
          <PlannerPanel
            onPlanUpdate={async (update: string): Promise<Proposal[]> => (await api.planUpdate(update)).proposals}
            onPlanApply={async (operations: Operation[]) => {
              await api.planApply(operations);
            }}
            onPlanToday={async (minutes: number): Promise<TodayPlan> => api.planToday(minutes)}
          />
        </main>

        <aside className="side-col">
          <ContextEditor context={state.context} onSave={(patch) => void runTask(() => api.putContext(patch))} />
          <ApiSettingsPanel />
        </aside>
      </div>

      <footer className="app-footer">
        <div className="callout">
          <p>
            Data is stored locally. Press <strong>Update Plan</strong> — no checklist changes happen without your
            approval.
          </p>
        </div>
      </footer>
    </div>
  );
}
