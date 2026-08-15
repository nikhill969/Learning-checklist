import { useState } from 'react';
import { Operation, Proposal, TodayPlan } from '../types';
import { IconBack, IconBox, IconCheck, IconClock, IconPencil, IconPlus, IconX } from './icons';

interface PlannerPanelProps {
  onPlanUpdate: (update: string) => Promise<Proposal[]>;
  onPlanApply: (operations: Operation[]) => Promise<void>;
  onPlanToday: (minutes: number) => Promise<TodayPlan>;
}

function OpIcon({ type }: { type: Operation['type'] }) {
  switch (type) {
    case 'complete_task':
      return (
        <span className="op-ico complete">
          <IconCheck size={15} />
        </span>
      );
    case 'uncomplete_task':
      return (
        <span className="op-ico">
          <IconBack size={15} />
        </span>
      );
    case 'delete_task':
      return (
        <span className="op-ico delete">
          <IconX size={15} />
        </span>
      );
    case 'move_task':
      return (
        <span className="op-ico">
          <IconClock size={15} />
        </span>
      );
    case 'edit_task':
      return (
        <span className="op-ico">
          <IconPencil size={15} />
        </span>
      );
    case 'add_task':
    case 'create_subtask':
      return (
        <span className="op-ico add">
          <IconPlus size={15} />
        </span>
      );
    default:
      return (
        <span className="op-ico">
          <IconBox size={15} />
        </span>
      );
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
    <section className="card" id="planner-card">
      <div className="card-head">
        <h2>AI Planner</h2>
        <span className="hint">No checklist changes without your approval</span>
      </div>

      <div className="field planner-field">
        <span>What changed?</span>
        <textarea
          className="input"
          rows={4}
          value={update}
          onChange={(e) => setUpdate(e.target.value)}
          placeholder={
            'I finished preorder and postorder.\nBFS lecture 1 is halfway complete.\nI struggled with queue implementation.\nI have 2 hours tomorrow.'
          }
        />
      </div>
      <div className="planner-actions">
        <button
          type="button"
          className="btn primary"
          disabled={busy || update.trim() === ''}
          onClick={() =>
            run(async () => {
              const result = await onPlanUpdate(update.trim());
              setProposals(result);
            })
          }
        >
          {busy ? 'Thinking…' : proposals ? 'Rerun' : 'Update Plan'}
        </button>
      </div>

      {proposals && (
        <div className="proposals">
          <p className="proposals-title">AI proposes</p>
          <ul className="ops">
            {proposals.map((p, i) => (
              <li className="op" key={i}>
                <OpIcon type={p.op.type} />
                <span>{p.summary}</span>
              </li>
            ))}
          </ul>
          <div className="proposal-actions">
            <button
              type="button"
              className="btn primary"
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
            <button type="button" className="btn" onClick={() => setProposals(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <hr className="divider" />

      <div className="card-head">
        <h3 className="subtitle">Plan Today</h3>
        <span className="hint">Pick an amount of time</span>
      </div>
      <div className="today-row">
        <label className="field">
          <span>Minutes available</span>
          <input
            className="input"
            type="number"
            min={15}
            step={15}
            value={todayMinutes}
            onChange={(e) => setTodayMinutes(Math.max(15, Number(e.target.value) || 0))}
          />
        </label>
        <button
          type="button"
          className="btn"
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
          <p className="proposals-title">Today — {todayPlan.availableMinutes} minutes</p>
          <ul className="ops">
            {todayPlan.items.map((item, i) => (
              <li className="op" key={i}>
                <span className="op-ico">
                  <IconBox size={15} />
                </span>
                <span>{item.title}</span>
                <span className="badge time">{item.minutes}m</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && <p className="error">{error}</p>}
    </section>
  );
}
