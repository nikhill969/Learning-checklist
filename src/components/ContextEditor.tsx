import { useEffect, useState } from 'react';
import { StudyContext } from '../types';

const FIELDS: { key: keyof StudyContext; label: string; placeholder: string; multiline: boolean }[] = [
  { key: 'goal', label: 'Long-term goal', placeholder: 'e.g. Prepare for an AI/ML master\u2019s and eventually do LLM research.', multiline: true },
  { key: 'knowledge', label: 'Current knowledge', placeholder: 'What you already know or have studied.', multiline: true },
  { key: 'courses', label: 'Current courses', placeholder: 'Courses you are taking or following.', multiline: true },
  { key: 'resources', label: 'Resources', placeholder: 'Books, playlists, repos, tools…', multiline: true },
  { key: 'studyTime', label: 'Available study time', placeholder: 'e.g. 1–2 hours on weekdays, 4 on weekends.', multiline: false },
  { key: 'priorities', label: 'Current priorities', placeholder: 'What matters most right now.', multiline: true },
];

export function ContextEditor({ context, onSave }: { context: StudyContext; onSave: (patch: Partial<StudyContext>) => void }) {
  const [draft, setDraft] = useState<StudyContext>(context);
  const [saved, setSaved] = useState(false);

  useEffect(() => setDraft(context), [context]);

  const submit = () => {
    onSave(draft);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  return (
    <section className="card" id="context-card">
      <div className="card-head">
        <h2>Context</h2>
        <span className="hint">Shared with the AI planner</span>
      </div>
      <div className="context-fields">
        {FIELDS.map((f) => (
          <label key={f.key} className="field">
            <span>{f.label}</span>
            {f.multiline ? (
              <textarea
                className="input"
                value={draft[f.key]}
                rows={f.key === 'goal' ? 3 : 2}
                onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                placeholder={f.placeholder}
              />
            ) : (
              <input
                className="input"
                value={draft[f.key]}
                onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                placeholder={f.placeholder}
              />
            )}
          </label>
        ))}
      </div>
      <div className="card-actions">
        <button type="button" className="btn" onClick={submit}>
          {saved ? 'Saved' : 'Save context'}
        </button>
      </div>
    </section>
  );
}
