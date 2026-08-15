import { useState } from 'react';
import { Priority, TaskNode } from '../types';

interface ChecklistProps {
  tasks: TaskNode[];
  onToggle: (id: string) => void;
  onCreate: (parentId: string | null, input: { title: string; notes?: string; priority?: Priority; estimatedDuration?: number | null }) => void;
  onUpdate: (id: string, patch: { title?: string; notes?: string; priority?: Priority; estimatedDuration?: number | null }) => void;
  onDelete: (id: string) => void;
}

function Chevron({ open }: { open: boolean }) {
  return <span className={`chevron ${open ? 'open' : ''}`}>▸</span>;
}

function TaskRow({
  task,
  depth,
  expanded,
  expandedSet,
  toggleExpand,
  onToggle,
  onCreate,
  onUpdate,
  onDelete,
}: {
  task: TaskNode;
  depth: number;
  expanded: boolean;
  expandedSet: Set<string>;
  toggleExpand: (id: string) => void;
} & ChecklistProps) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const hasChildren = task.children.length > 0;
  const done = task.status === 'done';

  return (
    <li className="task-item">
      <div className={`task-row ${done ? 'done' : ''} ${task.deferred ? 'deferred' : ''}`} style={{ paddingLeft: depth * 18 }}>
        <button
          className="expand-btn"
          onClick={() => hasChildren && toggleExpand(task.id)}
          disabled={!hasChildren}
          aria-label={expanded ? 'Collapse' : 'Expand'}
        >
          <Chevron open={expanded && hasChildren} />
        </button>
        <input type="checkbox" checked={done} onChange={() => onToggle(task.id)} aria-label={`Mark ${task.title}`} />
        <span className="task-title">{task.title}</span>
        {task.estimatedDuration != null && <span className="badge">{task.estimatedDuration}m</span>}
        {task.deferred && <span className="badge deferred-badge">deferred</span>}
        <span className="task-actions">
          <button onClick={() => setAdding((v) => !v)} title="Add subtask">
            +
          </button>
          <button onClick={() => setEditing((v) => !v)} title="Edit">
            ✎
          </button>
          <button onClick={() => onDelete(task.id)} title="Delete">
            ✕
          </button>
        </span>
      </div>

      {adding && (
        <AddForm
          autoFocus
          placeholder="New subtask…"
          onSubmit={(input) => {
            onCreate(task.id, input);
            setAdding(false);
            toggleExpand(task.id);
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      {editing && (
        <EditForm
          task={task}
          onSubmit={(patch) => {
            onUpdate(task.id, patch);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      )}

      {hasChildren && expanded && (
        <ul className="task-children">
          {task.children.map((child) => (
            <TaskRow
              key={child.id}
              task={child}
              depth={depth + 1}
              expanded={expandedSet.has(child.id)}
              expandedSet={expandedSet}
              toggleExpand={toggleExpand}
              onToggle={onToggle}
              onCreate={onCreate}
              onUpdate={onUpdate}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function Checklist({ tasks, onToggle, onCreate, onUpdate, onDelete }: ChecklistProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [addingRoot, setAddingRoot] = useState(false);

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section className="checklist">
      <div className="panel-head">
        <h2>Checklist</h2>
        <button onClick={() => setAddingRoot((v) => !v)}>+ Add task</button>
      </div>
      {addingRoot && (
        <AddForm
          autoFocus
          placeholder="New top-level task…"
          onSubmit={(input) => {
            onCreate(null, input);
            setAddingRoot(false);
          }}
          onCancel={() => setAddingRoot(false)}
        />
      )}
      {tasks.length === 0 ? (
        <p className="empty-hint">
          Your checklist is empty. Add a task to get started — for example &ldquo;Data Structures&rdquo;.
        </p>
      ) : (
        <ul className="task-list">
          {tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              depth={0}
              expanded={expanded.has(task.id)}
              expandedSet={expanded}
              toggleExpand={toggleExpand}
              onToggle={onToggle}
              onCreate={onCreate}
              onUpdate={onUpdate}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

interface FormProps {
  autoFocus?: boolean;
  placeholder?: string;
  onSubmit: (input: { title: string; notes?: string; priority?: Priority; estimatedDuration?: number | null }) => void;
  onCancel: () => void;
}

function AddForm({ autoFocus, placeholder, onSubmit, onCancel }: FormProps) {
  const [title, setTitle] = useState('');
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) onSubmit({ title });
      }}
    >
      <input
        autoFocus={autoFocus}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={placeholder ?? 'Task title…'}
      />
      <button type="submit" disabled={!title.trim()}>
        Add
      </button>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}

function EditForm({
  task,
  onSubmit,
  onCancel,
}: {
  task: TaskNode;
  onSubmit: (patch: { title?: string; notes?: string; priority?: Priority; estimatedDuration?: number | null }) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  const [duration, setDuration] = useState(task.estimatedDuration?.toString() ?? '');
  const [priority, setPriority] = useState<Priority>(task.priority);

  return (
    <form
      className="edit-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          title,
          notes,
          priority,
          estimatedDuration: duration === '' ? null : Math.max(0, Number(duration) || 0),
        });
      }}
    >
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
      <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes" />
      <div className="edit-row">
        <label>
          Minutes
          <input type="number" min={0} value={duration} onChange={(e) => setDuration(e.target.value)} />
        </label>
        <label>
          Priority
          <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            <option value="low">low</option>
            <option value="medium">medium</option>
            <option value="high">high</option>
          </select>
        </label>
      </div>
      <div className="edit-actions">
        <button type="submit" disabled={!title.trim()}>
          Save
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
