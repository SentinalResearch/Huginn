/**
 * Project screen: the current milestone's tasks (`.sect` with `.todo` rows) and "+ Add a task",
 * which turns into a one-line input (`.newt`), as in the mockup's `#addT` script.
 *
 * A row opens its ticket; its box ticks the task done (or back). Enter in the input hands the
 * sentence to `onAdd`, which asks the model to map it into a full task (see newTask.ts).
 */
import { useState } from "react";
import type { Milestone, Task } from "../../modules/project_space";

/** Props for TaskList. */
export interface TaskListProps {
  milestone: Milestone;
  /** The task to do next, marked "next". */
  nextId: string | null;
  onOpen: (taskId: string) => void;
  onToggleDone: (taskId: string) => void;
  /** Adds a task from one sentence. Resolves when it is saved. */
  onAdd: (sentence: string) => Promise<void>;
}

/** The milestone's to-do list with the add-a-task line. */
export function TaskList({ milestone, nextId, onOpen, onToggleDone, onAdd }: TaskListProps) {
  return (
    <div className="sect rise" style={{ "--i": 5 } as React.CSSProperties}>
      <p className="over">{milestone.name}</p>
      {milestone.tasks.map((task) => (
        <TaskRow key={task.id} task={task} isNext={task.id === nextId} onOpen={onOpen} onToggleDone={onToggleDone} />
      ))}
      {milestone.tasks.length === 0 && <p className="pj-quiet pj-pad">No tasks in this milestone yet.</p>}
      <AddTask onAdd={onAdd} />
    </div>
  );
}

/** One `.todo` row: box, title, "next" or the mentor's tag, and its main file. */
function TaskRow({ task, isNext, onOpen, onToggleDone }: { task: Task; isNext: boolean; onOpen: (id: string) => void; onToggleDone: (id: string) => void }) {
  const done = task.status === "done";
  const classes = ["todo", done ? "done" : "", isNext ? "nx" : ""].filter(Boolean).join(" ");
  return (
    <div
      className={classes}
      data-tk={task.id}
      tabIndex={0}
      role="button"
      aria-label={`Open ticket ${task.id}: ${task.title}`}
      onClick={() => onOpen(task.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(task.id);
        }
      }}
    >
      <button
        className="bx"
        aria-label={done ? `Mark ${task.title} not done` : `Mark ${task.title} done`}
        aria-pressed={done}
        onClick={(event) => {
          event.stopPropagation(); // Ticking the box must not also open the ticket.
          onToggleDone(task.id);
        }}
        onKeyDown={(event) => event.stopPropagation()}
      />
      {task.title}
      {isNext && !done && <span className="tag2">next</span>}
      {task.tag && !done && <span className="tag">{task.tag}</span>}
      <small>{task.files[0] ?? ""}</small>
    </div>
  );
}

/** "+ Add a task", then the input. Esc or an empty Enter puts the button back. */
function AddTask({ onAdd }: { onAdd: (sentence: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [sentence, setSentence] = useState("");
  const [busy, setBusy] = useState(false);

  /** Sends the sentence and closes the input once the task is saved. */
  async function submit() {
    const text = sentence.trim();
    if (!text) return setOpen(false);
    setBusy(true);
    try {
      await onAdd(text);
      setSentence("");
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className={`addt${open ? " off" : ""}`} onClick={() => setOpen(true)}>+ Add a task</button>
      <div className={`newt${open ? " on" : ""}`}>
        {open && (
          <input
            autoFocus
            value={sentence}
            disabled={busy}
            onChange={(event) => setSentence(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") submit();
              if (event.key === "Escape") setOpen(false);
            }}
            placeholder={busy ? "The mentor is mapping the files and steps…" : "Describe it in a sentence. The mentor maps the files and steps."}
            aria-label="New task"
          />
        )}
        <span className="kb">{busy ? "…" : "↵"}</span>
      </div>
    </>
  );
}
