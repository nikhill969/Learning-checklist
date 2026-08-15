import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { ApiSettingsPanel } from './components/ApiSettingsPanel';
import { Checklist } from './components/Checklist';
import { ContextEditor } from './components/ContextEditor';
import { PlannerPanel } from './components/PlannerPanel';
import { Operation, Priority, Proposal, StateResponse, TodayPlan } from './types';

export default function App() {
  const [state, setState] = useState<StateResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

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

  return (
    <div className="app">
      <header className="app-header">
        <h1>Learning Checklist</h1>
        <span className="tagline">Your curriculum, managed by an AI planner.</span>
      </header>
      <main className="layout">
        <div className="main-col">
          <Checklist
            tasks={state.tasks}
            onToggle={(id) => runTask(() => api.toggleTask(id))}
            onCreate={handleCreate}
            onUpdate={handleUpdate}
            onDelete={handleDelete}
          />
        </div>
        <aside className="side-col">
          <PlannerPanel
            onPlanUpdate={async (update: string): Promise<Proposal[]> => (await api.planUpdate(update)).proposals}
            onPlanApply={async (operations: Operation[]) => {
              await api.planApply(operations);
            }}
            onPlanToday={async (minutes: number): Promise<TodayPlan> => api.planToday(minutes)}
          />
          <ApiSettingsPanel />
          <ContextEditor context={state.context} onSave={(patch) => void runTask(() => api.putContext(patch))} />
        </aside>
      </main>
      <footer className="app-footer">
        Data is stored locally. Press <strong>Update Plan</strong> — no checklist changes happen without your approval.
      </footer>
    </div>
  );
}
