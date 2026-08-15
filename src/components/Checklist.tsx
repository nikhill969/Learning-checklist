import { useEffect, useMemo, useState } from 'react';
import { Priority, TaskNode } from '../types';
import { IconChevron, IconPencil, IconPlus, IconX } from './icons';

type Filter = 'all' | 'pending' | 'done' | 'deferred';
type View = 'tree' | 'table';

function flatten(nodes: TaskNode[]): TaskNode[] {
  return nodes.flatMap((t) => [t, ...flatten(t.children)]);
}

function matches(t: TaskNode, filter: Filter): boolean {
  if (filter === 'all') return true;
  if (filter === 'done') return t.status === 'done';
  if (filter === 'deferred') return t.deferred;
  if (filter === 'pending') return t.status === 'todo' && !t.deferred;
  return true;
}

interface VisibleNode {
  node: TaskNode;
  children: VisibleNode[];
}

function visibleTree(nodes: TaskNode[], filter: Filter): VisibleNode[] {
  return nodes.flatMap((t) => {
    const children = visibleTree(t.children, filter);
    if (matches(t, filter) || children.length > 0) return [{ node: t, children }];
    return [];
  });
}

function flatVisible(nodes: TaskNode[], filter: Filter): { task: TaskNode; depth: number }[] {
  const out: { task: TaskNode; depth: number }[] = [];
  const walk = (tree: VisibleNode[], depth: number) => {
    for (const v of tree) {
      out.push({ task: v.node, depth });
      walk(v.children, depth + 1);
    }
  };
  walk(visibleTree(nodes, filter), 0);
  return out;
}

function PriorityDot({ priority }: { priority: Priority }) {
  return <span className={`pdot ${priority}`} aria-hidden="true" />;
}

function pillClass(priority: Priority): string {
  return priority === 'high' ? 'p-high' : priority === 'low' ? 'p-low' : 'p-medium';
}

function statusKey(t: TaskNode): 'done' | 'deferred' | 'todo' {
  return t.status === 'done' ? 'done' : t.deferred ? 'deferred' : 'todo';
}

function statusLabel(t: TaskNode): string {
  return statusKey(t) === 'done' ? 'Done' : statusKey(t) === 'deferred' ? 'Deferred' : 'To do';
}

interface TaskActionsProps {
  title: string;
  onAdd: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function TaskActions({ title, onAdd, onEdit, onDelete }: TaskActionsProps) {
  return (
    <span className="task-actions">
      <button type="button" onClick={onAdd} title="Add subtask" aria-label={`Add subtask to ${title}`}>
        <IconPlus size={14} />
      </button>
      <button type="button" onClick={onEdit} title="Edit task" aria-label={`Edit ${title}`}>
        <IconPencil size={14} />
      </button>
      <button type="button" onClick={onDelete} title="Delete task" aria-label={`Delete ${title}`}>
        <IconX size={14} />
      </button>
    </span>
  );
}

interface TaskRowProps {
  node: VisibleNode;
  depth: number;
  expanded: Set<string>;
  toggleExpand: (id: string) => void;
  addingAt: string | null;
  editingId: string | null;
  setAddingAt: (id: string | null) => void;
  setEditingId: (id: string | null) => void;
  onToggle: (id: string) => void;
  onCreate: (parentId: string | null, input: { title: string; notes?: string; priority?: Priority; estimatedDuration?: number | null }) => void;
  onUpdate: (id: string, patch: { title?: string; notes?: string; priority?: Priority; estimatedDuration?: number | null }) => void;
  onDelete: (id: string) => void;
}

function TaskRow({
  node,
  depth,
  expanded,
  toggleExpand,
  addingAt,
  editingId,
  setAddingAt,
  setEditingId,
  onToggle,
  onCreate,
  onUpdate,
  onDelete,
}: TaskRowProps) {
  const task = node.node;
  const hasChildren = task.children.length > 0;
  const open = expanded.has(task.id);
  const done = task.status === 'done';

  return (
    <li className="task-item">
      <div
        className={`task-row ${done ? 'done' : ''} ${task.deferred ? 'deferred' : ''}`}
        style={{ paddingLeft: depth * 18 }}
      >
        <button
          type="button"
          className="expand"
          onClick={() => hasChildren && toggleExpand(task.id)}
          disabled={!hasChildren}
          aria-label={open ? 'Collapse' : 'Expand'}
        >
          {hasChildren && (
            <span className={`chev ${open ? 'open' : ''}`}>
              <IconChevron size={13} />
            </span>
          )}
        </button>
        <input
          type="checkbox"
          className="toggle"
          checked={done}
          onChange={() => onToggle(task.id)}
          aria-label={`Mark ${task.title} ${done ? 'not ' : ''}complete`}
        />
        <PriorityDot priority={task.priority} />
        <span className="task-title">{task.title}</span>
        {task.estimatedDuration != null && <span className="badge time">{task.estimatedDuration}m</span>}
        {task.deferred && <span className="badge defer">Deferred</span>}
        <TaskActions
          title={task.title}
          onAdd={() => {
            setEditingId(null);
            setAddingAt(task.id);
          }}
          onEdit={() => {
            setAddingAt(null);
            setEditingId(task.id);
          }}
          onDelete={() => onDelete(task.id)}
        />
      </div>

      {addingAt === task.id && (
        <AddForm
          autoFocus
          placeholder="New subtask…"
          onSubmit={(input) => {
            onCreate(task.id, input);
            setAddingAt(null);
            toggleExpand(task.id);
          }}
          onCancel={() => setAddingAt(null)}
        />
      )}

      {editingId === task.id && (
        <EditForm
          task={task}
          onSubmit={(patch) => {
            onUpdate(task.id, patch);
            setEditingId(null);
          }}
          onCancel={() => setEditingId(null)}
        />
      )}

      {hasChildren && open && (
        <ul className="task-children">
          {node.children.map((child) => (
            <TaskRow
              key={child.node.id}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              toggleExpand={toggleExpand}
              addingAt={addingAt}
              editingId={editingId}
              setAddingAt={setAddingAt}
              setEditingId={setEditingId}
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

interface RowActionsProps {
  task: TaskNode;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  setAddingAt: (id: string | null) => void;
  setEditingId: (id: string | null) => void;
}

function TableRow({ task, depth, onToggle, onDelete, setAddingAt, setEditingId }: RowActionsProps & { depth: number }) {
  const done = task.status === 'done';
  const st = statusKey(task);
  return (
    <tr className={done ? 'done' : ''}>
      <td className="t-check">
        <input
          type="checkbox"
          className="toggle"
          checked={done}
          onChange={() => onToggle(task.id)}
          aria-label={`Mark ${task.title} ${done ? 'not ' : ''}complete`}
        />
      </td>
      <td className="t-title">
        <span className="indent" style={{ display: 'inline-block', width: depth * 18 }} aria-hidden="true" />
        <PriorityDot priority={task.priority} />
        <span className="task-title">{task.title}</span>
      </td>
      <td className="t-prio">
        <span className={`pill ${pillClass(task.priority)}`}>
          <PriorityDot priority={task.priority} />
          {task.priority}
        </span>
      </td>
      <td className="t-time">{task.estimatedDuration != null ? `${task.estimatedDuration}m` : '—'}</td>
      <td className="t-status">
        <span className={`pill ${st}`}>{statusLabel(task)}</span>
      </td>
      <td className="t-actions">
        <TaskActions
          title={task.title}
          onAdd={() => {
            setEditingId(null);
            setAddingAt(task.id);
          }}
          onEdit={() => {
            setAddingAt(null);
            setEditingId(task.id);
          }}
          onDelete={() => onDelete(task.id)}
        />
      </td>
    </tr>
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
        className="input"
        autoFocus={autoFocus}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={placeholder ?? 'Task title…'}
        required
      />
      <button type="submit" className="btn" disabled={!title.trim()}>
        Add
      </button>
      <button type="button" className="btn" onClick={onCancel}>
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
      <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" required />
      <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes" />
      <div className="edit-row">
        <label className="field">
          <span>Minutes</span>
          <input className="input" type="number" min={0} value={duration} onChange={(e) => setDuration(e.target.value)} />
        </label>
        <label className="field">
          <span>Priority</span>
          <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            <option value="low">low</option>
            <option value="medium">medium</option>
            <option value="high">high</option>
          </select>
        </label>
      </div>
      <div className="edit-actions">
        <button type="submit" className="btn" disabled={!title.trim()}>
          Save
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

interface ChecklistProps {
  tasks: TaskNode[];
  onToggle: (id: string) => void;
  onCreate: (parentId: string | null, input: { title: string; notes?: string; priority?: Priority; estimatedDuration?: number | null }) => void;
  onUpdate: (id: string, patch: { title?: string; notes?: string; priority?: Priority; estimatedDuration?: number | null }) => void;
  onDelete: (id: string) => void;
  onRegisterNewTask?: (fn: () => void) => void;
}

export function Checklist({ tasks, onToggle, onCreate, onUpdate, onDelete, onRegisterNewTask }: ChecklistProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [addingRoot, setAddingRoot] = useState(false);
  const [addingAt, setAddingAt] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<View>('tree');

  useEffect(() => {
    onRegisterNewTask?.(() => setAddingRoot((v) => !v));
  });

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const stats = useMemo(() => {
    const all = flatten(tasks);
    return {
      total: all.length,
      done: all.filter((t) => t.status === 'done').length,
      pending: all.filter((t) => t.status === 'todo' && !t.deferred).length,
      deferred: all.filter((t) => t.deferred).length,
    };
  }, [tasks]);

  const pct = stats.total ? Math.round((stats.done / stats.total) * 100) : 0;
  const empty = tasks.length === 0;
  const noMatches = !empty && flatVisible(tasks, filter).length === 0;

  const chips: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: stats.total },
    { key: 'pending', label: 'Pending', count: stats.pending },
    { key: 'done', label: 'Done', count: stats.done },
    { key: 'deferred', label: 'Deferred', count: stats.deferred },
  ];

  return (
    <section className="card" id="tasks-card">
      <div className="card-head">
        <h2>Tasks</h2>
        <div className="progress">
          <span className="progress-label">
            {stats.done} of {stats.total} done
          </span>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="view-toggle" role="group" aria-label="View mode">
          <button type="button" className={view === 'tree' ? 'active' : ''} onClick={() => setView('tree')}>
            Tree
          </button>
          <button type="button" className={view === 'table' ? 'active' : ''} onClick={() => setView('table')}>
            Table
          </button>
        </div>
      </div>

      <div className="chips" role="group" aria-label="Filter tasks">
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            className={`chip ${filter === c.key ? 'active' : ''}`}
            onClick={() => setFilter(c.key)}
          >
            {c.label} <span className="chip-count">{c.count}</span>
          </button>
        ))}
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

      {empty ? (
        <p className="empty-hint">
          Your checklist is empty. Add a task to get started — for example &ldquo;Data Structures&rdquo;.
        </p>
      ) : noMatches ? (
        <p className="empty-hint">No tasks in this view.</p>
      ) : view === 'tree' ? (
        <ul className="task-list">
          {visibleTree(tasks, filter).map((v) => (
            <TaskRow
              key={v.node.id}
              node={v}
              depth={0}
              expanded={expanded}
              toggleExpand={toggleExpand}
              addingAt={addingAt}
              editingId={editingId}
              setAddingAt={setAddingAt}
              setEditingId={setEditingId}
              onToggle={onToggle}
              onCreate={onCreate}
              onUpdate={onUpdate}
              onDelete={onDelete}
            />
          ))}
        </ul>
      ) : (
        <table className="task-table">
          <thead>
            <tr>
              <th></th>
              <th>Task</th>
              <th>Priority</th>
              <th>Time</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {flatVisible(tasks, filter).map((r) => (
              <TableRow
                key={r.task.id}
                task={r.task}
                depth={r.depth}
                onToggle={onToggle}
                onDelete={onDelete}
                setAddingAt={setAddingAt}
                setEditingId={setEditingId}
              />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
