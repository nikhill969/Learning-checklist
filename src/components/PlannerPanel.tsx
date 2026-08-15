import { useState } from 'react';
import { Operation, Proposal, TodayPlan } from '../types';

interface PlannerPanelProps {
  onPlanUpdate: (update: string) => Promise<Proposal[]>;
  onPlanApply: (operations: Operation[]) => Promise<void>;
  onPlanToday: (minutes: number) => Promise<TodayPlan>;
}

function OpIcon({ type }: { type: Operation['type'] }) {
  switch (type) {
    case 'complete_task':
      return <span className="op-icon complete">✓</span>;
    case 'uncomplete_task':
      return <span className="op-icon">↩</span>;
    case 'delete_task':
      return <span className="op-icon delete">✕</span>;
    case 'move_task':
      return <span className="op-icon">→</span>;
    case 'edit_task':
      return <span className="op-icon">✎</span>;
    case 'add_task':
    case 'create_subtask':
      return <span className="op-icon add">+</span>;
    default:
      return <span className="op-icon">•</span>;
  }
}

export function PlannerPanel({ onPlanUpdate, onPlanApply, onPlanToday }: PlannerPanelProps) {
  const [update, setUpdate] = useState('');
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [todayMinutes, setTodayMinutes] = useState(120);
  const [todayPlan, setTodayPlan] = useState<TodayPlan | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="planner">
      <div className="panel-head">
        <h2>AI Planner</h2>
      </div>

      <label className="planner-input">
        <span>What changed?</span>
        <textarea
          value={update}
          onChange={(e) => setUpdate(e.target.value)}
          rows={4}
          placeholder={'I finished preorder and postorder.\nBFS lecture 1 is halfway complete.\nI struggled with queue implementation.\nI have 2 hours tomorrow.'}
        />
      </label>
      <button
        className="primary"
        disabled={busy || update.trim() === ''}
        onClick={() =>
          run(async () => {
            const result = await onPlanUpdate(update.trim());
            setProposals(result);
          })
        }
      >
        {busy ? 'Thinking…' : 'Update Plan'}
      </button>

      {proposals && (
        <div className="proposals">
          <p className="proposals-title">AI proposes:</p>
          <ul>
            {proposals.map((p, i) => (
              <li key={i}>
                <OpIcon type={p.op.type} />
                {p.summary}
              </li>
            ))}
          </ul>
          <div className="proposal-actions">
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await onPlanApply(proposals.map((p) => p.op));
                  setProposals(null);
                  setUpdate('');
                })
              }
            >
              Apply changes
            </button>
            <button onClick={() => setProposals(null)}>Cancel</button>
          </div>
        </div>
      )}

      <hr className="divider" />

      <div className="today">
        <div className="panel-head">
          <h3>Plan Today</h3>
        </div>
        <div className="today-row">
          <label>
            Minutes
            <input
              type="number"
              min={15}
              step={15}
              value={todayMinutes}
              onChange={(e) => setTodayMinutes(Math.max(15, Number(e.target.value) || 0))}
            />
          </label>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                setTodayPlan(await onPlanToday(todayMinutes));
              })
            }
          >
            {busy ? 'Planning…' : 'Plan Today'}
          </button>
        </div>
        {todayPlan && (
          <div className="today-plan">
            <p className="proposals-title">TODAY — {todayPlan.availableMinutes} MINUTES</p>
            <ul>
              {todayPlan.items.map((item, i) => (
                <li key={i}>
                  <span className="op-icon">☐</span>
                  {item.title}
                  <span className="badge">{item.minutes}m</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {error && <p className="error">{error}</p>}
    </section>
  );
}
