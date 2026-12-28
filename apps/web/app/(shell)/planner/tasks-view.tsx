"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  taskStatus,
  type OverdueSummary,
  type TaskStatus,
  type TaskSummary,
} from "@training-sanctum/domain";
import { apiFetch } from "@/lib/api-client";
import {
  buttonPrimary,
  buttonQuiet,
  buttonSecondary,
  tintFor,
} from "@/app/components/ui";
import { RowMenu } from "../classes/row-menu";
import { CategoriesModal } from "./categories-modal";
import { DeleteTaskModal } from "./delete-task-modal";
import { RepeatIcon } from "./repeat-field";
import { TaskModal } from "./task-modal";
import { PlannerSwitcher } from "./planner-switcher";
import { PLANNER_CATEGORIES_KEY } from "./categories-key";
import {
  PLANNER_OVERDUE_KEY,
  PLANNER_TASKS_KEY,
  formatDay,
  localToday,
  plannerTasksKey,
  shiftDay,
} from "./tasks-key";

const subscribeNever = () => () => {};

type TaskDialog = { kind: "add" } | { kind: "edit"; task: TaskSummary } | null;

const COLUMNS: readonly { status: TaskStatus; label: string; tint: string }[] = [
  { status: "TODO", label: "To do", tint: tintFor("SKY") },
  { status: "IN_PROGRESS", label: "In progress", tint: tintFor("BUTTER") },
  { status: "DONE", label: "Done", tint: tintFor("MINT") },
];

const BOARD_SAVE_KEY = ["planner-board-save"] as const;

// The controls that can move a card; focus returns to the one that was used.
const HANDLE = "[data-handle]";
const CHECKBOX = "input";
const MENU = '[aria-haspopup="menu"]';

const arrowClass =
  "flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-low transition-state hover:bg-row-hover focus-ring disabled:cursor-not-allowed disabled:opacity-60";

// Toolbar-sized pills: the page-level size dwarfs the Task rows.
const compact = (cls: string) => cls.replace("px-6 py-3 text-body", "px-4 py-2 text-body-sm");
const toolbarPrimary = compact(buttonPrimary);
const toolbarSecondary = compact(buttonSecondary);

/**
 * Planner -> Tasks body (Story 8.3): the day header, the day's Tasks as a
 * To do / In progress / Done board, the Add/Edit modal and the delete
 * confirmation. Story 8.2's Categories button
 * stays in the header.
 */
export function TasksView() {
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [dialog, setDialog] = useState<TaskDialog>(null);
  const [deleting, setDeleting] = useState<TaskSummary | null>(null);
  // The browser's date is only known on the client; the server snapshot is null.
  const today = useSyncExternalStore(subscribeNever, () => localToday(), () => null);
  const [picked, setDay] = useState<string | null>(null);
  const day = picked ?? today;

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: plannerTasksKey(day ?? ""),
    queryFn: () => apiFetch<TaskSummary[]>(`/api/planner/tasks?day=${day}`),
    enabled: day !== null,
  });
  // A move shows at once: `local` is the day as the user left it, until the last save settles.
  const [local, setLocal] = useState<{ day: string; list: TaskSummary[] } | null>(null);
  const tasks = (local?.day === day ? local.list : data) ?? [];
  const overdue = useQuery({
    queryKey: PLANNER_OVERDUE_KEY,
    queryFn: () => apiFetch<OverdueSummary>("/api/planner/tasks/overdue"),
  });
  const overdueCount = overdue.data?.count ?? 0;
  const empty = day !== null && !isPending && !isError && tasks.length === 0;
  const isToday = day !== null && day === today;
  const dayLabel = day ? (isToday ? "today" : formatDay(day)) : "";

  const doneCount = tasks.filter((t) => t.done).length;
  const queryClient = useQueryClient();

  const [failure, setFailure] = useState<{ day: string; message: string } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [announce, setAnnounce] = useState("");
  const boardRef = useRef<HTMLDivElement>(null);
  const refocus = useRef<Refocus | null>(null);
  const hintId = useId();

  const save = useMutation({
    mutationKey: BOARD_SAVE_KEY,
    // One at a time, in order, so quick moves never overtake each other.
    scope: { id: "planner-board" },
    mutationFn: async ({ day, task, to, ids }: Move) => {
      const key = plannerTasksKey(day);
      // Not the card as shown: an earlier queued save of it may have failed.
      const saved = queryClient.getQueryData<TaskSummary[]>(key)?.find((t) => t.id === task.id);
      if (to !== taskStatus(saved ?? task)) {
        const updated = await (
          to === "DONE"
            ? apiFetch<TaskSummary>(`/api/planner/tasks/${task.id}/done`, { method: "POST" })
            : apiFetch<TaskSummary>(`/api/planner/tasks/${task.id}`, {
                method: "PATCH",
                json: { done: false, inProgress: to === "IN_PROGRESS" },
              })
        ).catch(failWith(`Could not move ${task.title}.`));
        queryClient.setQueryData<TaskSummary[]>(
          key,
          (list) => list && [...list.filter((t) => t.id !== updated.id), updated]
        );
      }
      if (ids) {
        const list = await apiFetch<TaskSummary[]>("/api/planner/tasks/reorder", {
          method: "PUT",
          json: { day, ids },
        }).catch(failWith("Could not save the new order."));
        queryClient.setQueryData(key, list);
      }
    },
    onError: (error, { day }) => {
      setFailure({ day, message: error.message });
      setAnnounce("");
    },
    onSettled: () => {
      // This save still counts as pending here; with more queued, `local` already shows them.
      if (queryClient.isMutating({ mutationKey: BOARD_SAVE_KEY }) > 1) return;
      setLocal(null);
      for (const queryKey of [
        PLANNER_TASKS_KEY,
        PLANNER_OVERDUE_KEY,
        PLANNER_CATEGORIES_KEY,
        ["cultivation"],
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  /** `index` is the place among the other cards of an open column; without it the card joins the end. */
  function move(task: TaskSummary, to: TaskStatus, control: string, index?: number) {
    if (!day) return;
    const from = taskStatus(task);
    const moved = {
      ...task,
      done: to === "DONE",
      inProgress: to === "DONE" ? task.inProgress : to === "IN_PROGRESS",
    };
    const rest = tasks.filter((t) => t.id !== task.id);
    const column = rest.filter((t) => taskStatus(t) === to);
    column.splice(index ?? column.length, 0, moved);

    refocus.current = {
      id: task.id,
      control,
      scroll: document.activeElement?.matches(":focus-visible") ?? false,
    };
    setFailure(null);
    // A refetch from the previous move would land with the card in its old place.
    void queryClient.cancelQueries({ queryKey: plannerTasksKey(day) });
    setLocal({ day, list: [...rest.filter((t) => taskStatus(t) !== to), ...column] });
    save.mutate({
      day,
      task,
      to,
      ids: to !== "DONE" && column.length > 1 ? column.map((t) => t.id) : null,
    });

    const label = COLUMNS.find((c) => c.status === to)!.label;
    const place = index === undefined ? null : `position ${index + 1} of ${column.length}`;
    setAnnounce(
      `${task.title} moved to ${from === to ? place : place ? `${label}, ${place}` : label}.`
    );
  }

  function beginDrag(task: TaskSummary, event: PointerEvent<HTMLButtonElement>) {
    const board = boardRef.current;
    if (event.button !== 0 || !board) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    const origin = board.getBoundingClientRect();
    const box = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return {
        left: r.left - origin.left,
        right: r.right - origin.left,
        top: r.top - origin.top,
        bottom: r.bottom - origin.top,
      };
    };
    const x = event.clientX - origin.left;
    const y = event.clientY - origin.top;
    setDrag({
      id: task.id,
      startX: x,
      startY: y,
      x,
      y,
      target: null,
      columns: COLUMNS.map(({ status }) => {
        const column = board.querySelector(`[data-column="${status}"]`)!;
        return {
          status,
          box: box(column),
          list: box(column.querySelector("ul")!),
          cards: [...column.querySelectorAll("li")].filter((li) => li.dataset.task !== task.id).map(box),
        };
      }),
    });
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const board = boardRef.current;
    if (!drag || !board) return;
    // Measured from the board, so scrolling the page mid-drag keeps the card under the pointer.
    const origin = board.getBoundingClientRect();
    const x = event.clientX - origin.left;
    const y = event.clientY - origin.top;
    const over = drag.columns.find(
      ({ box }) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
    );
    setDrag({
      ...drag,
      x,
      y,
      target: over
        ? { status: over.status, index: over.cards.filter((c) => (c.top + c.bottom) / 2 < y).length }
        : null,
    });
  }

  /** Where a drop would put the dragged card, or null when it would change nothing. */
  function dropTarget() {
    const task = tasks.find((t) => t.id === drag?.id);
    if (!task || !drag?.target) return null;
    const { status, index } = drag.target;
    const from = taskStatus(task);
    if (status === "DONE") return from === "DONE" ? null : { task, status, index: undefined };
    const current = tasks.filter((t) => taskStatus(t) === from).indexOf(task);
    return status === from && index === current ? null : { task, status, index };
  }
  const drop = dropTarget();

  function endDrag() {
    setDrag(null);
    if (drop) move(drop.task, drop.status, HANDLE, drop.index);
  }

  function handleKey(task: TaskSummary, event: KeyboardEvent<HTMLButtonElement>) {
    if (drag) {
      if (event.key === "Escape") setDrag(null);
      return;
    }
    const status = taskStatus(task);
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      // A held key would run a card straight through to Done, which awards XP.
      if (event.repeat) return;
      const at = COLUMNS.findIndex((c) => c.status === status);
      const next = COLUMNS[at + (event.key === "ArrowLeft" ? -1 : 1)];
      if (next) move(task, next.status, HANDLE);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      if (status === "DONE") return;
      const column = tasks.filter((t) => taskStatus(t) === status);
      const index = column.indexOf(task) + (event.key === "ArrowUp" ? -1 : 1);
      if (index >= 0 && index < column.length) move(task, status, HANDLE, index);
    }
  }

  return (
    <section aria-labelledby="planner-tasks" className="mx-auto max-w-content">
      <h2 id="planner-tasks" className="sr-only">
        Tasks
      </h2>

      <div className="text-center">
        <PlannerSwitcher />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            aria-label="Previous day"
            disabled={!day}
            onClick={() => day && setDay(shiftDay(day, -1))}
            className={arrowClass}
          >
            <Arrow direction="left" />
          </button>
          <button
            type="button"
            aria-label="Next day"
            disabled={!day}
            onClick={() => day && setDay(shiftDay(day, 1))}
            className={arrowClass}
          >
            <Arrow direction="right" />
          </button>
          <div className="ml-2 flex min-w-0 flex-col">
            <p className="truncate text-body font-semibold leading-5 text-foreground" aria-live="polite">
              {day ? (isToday ? "Today" : formatDay(day)) : " "}
            </p>
            {day ? (
              <p className="truncate text-caption text-foreground-secondary">
                {isToday ? formatDay(day) : null}
                {isToday && tasks.length > 0 ? " · " : null}
                {tasks.length > 0 ? `${doneCount} of ${tasks.length} done` : null}
              </p>
            ) : null}
          </div>
          <DayPicker day={day} onPick={setDay} />
          {day && !isToday ? (
            <button type="button" onClick={() => today && setDay(today)} className={buttonQuiet}>
              Today
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setCategoriesOpen(true)} className={toolbarSecondary}>
            Categories
          </button>
          <button
            type="button"
            disabled={!day}
            onClick={() => setDialog({ kind: "add" })}
            className={toolbarPrimary}
          >
            + Add task
          </button>
        </div>
      </div>

      {overdueCount > 0 ? <OverdueStrip count={overdueCount} /> : null}

      <div className="mt-6">
        {failure && failure.day === day ? (
          <p
            role="alert"
            className="sticky top-4 z-20 mb-3 rounded-md border border-error bg-card px-4 py-2 text-body-sm text-error"
          >
            {failure.message}
          </p>
        ) : null}
        {day === null || isPending ? (
          <div
            aria-label="Loading tasks"
            className="h-24 animate-pulse rounded-lg bg-elevated motion-reduce:animate-none"
          />
        ) : isError && !data ? (
          <div role="alert" className="flex flex-col items-start gap-4">
            <p className="text-body text-foreground-secondary">Could not load your tasks.</p>
            <button type="button" onClick={() => void refetch()} className={buttonSecondary}>
              Try again
            </button>
          </div>
        ) : empty ? (
          <div className="rounded-lg border border-dashed border-border px-6 py-10 text-center">
            <p className="text-body text-foreground-secondary">Nothing planned for {dayLabel}.</p>
          </div>
        ) : (
          <>
            <div ref={boardRef} className="relative grid gap-3 lg:grid-cols-3">
              {COLUMNS.map(({ status, label, tint }) => {
                const column = tasks.filter((t) => taskStatus(t) === status);
                const headingId = `${hintId}-${status}`;
                return (
                  <section
                    key={status}
                    data-column={status}
                    aria-labelledby={headingId}
                    className={`min-w-0 rounded-lg border p-2 transition-state ${tint} ${
                      drop?.status === status ? "outline outline-foreground" : ""
                    }`}
                  >
                    <div className="flex items-baseline justify-between px-2 pb-2 pt-1">
                      <h3 id={headingId} className="text-body-sm font-semibold text-foreground">
                        {label}
                      </h3>
                      <p className="font-mono text-caption text-foreground-secondary">
                        {column.length}
                        <span className="sr-only">{column.length === 1 ? " task" : " tasks"}</span>
                      </p>
                    </div>
                    <ul className="min-h-10 space-y-2">
                      {column.map((task) => (
                        <TaskCard
                          key={task.id}
                          task={task}
                          offset={
                            drag?.id === task.id
                              ? { x: drag.x - drag.startX, y: drag.y - drag.startY }
                              : null
                          }
                          refocus={refocus}
                          handle={{
                            "aria-describedby": hintId,
                            onPointerDown: (e) => beginDrag(task, e),
                            onPointerMove: moveDrag,
                            onPointerUp: endDrag,
                            onPointerCancel: () => setDrag(null),
                            onKeyDown: (e) => handleKey(task, e),
                          }}
                          onMove={(to, control) => move(task, to, control)}
                          onEdit={() => setDialog({ kind: "edit", task })}
                          onDelete={() => setDeleting(task)}
                        />
                      ))}
                    </ul>
                  </section>
                );
              })}
              {drag && drop && drop.index !== undefined ? (
                <DropLine drag={drag} status={drop.status} index={drop.index} />
              ) : null}
            </div>
            <p id={hintId} className="sr-only">
              Drag, or press an arrow key: Up and Down change the order, Left and Right change the
              column.
            </p>
          </>
        )}
        <p role="status" aria-live="polite" className="sr-only">
          {announce}
        </p>
      </div>

      {categoriesOpen ? <CategoriesModal onClose={() => setCategoriesOpen(false)} /> : null}
      {dialog && day ? (
        <TaskModal
          key={dialog.kind === "edit" ? dialog.task.id : "new"}
          existing={dialog.kind === "edit" ? dialog.task : undefined}
          day={day}
          onClose={() => setDialog(null)}
          onSaved={setDay}
        />
      ) : null}
      {deleting ? <DeleteTaskModal task={deleting} onClose={() => setDeleting(null)} /> : null}
    </section>
  );
}

function OverdueStrip({ count }: { count: number }) {
  const queryClient = useQueryClient();
  const move = useMutation({
    mutationFn: () => apiFetch<{ moved: number }>("/api/planner/tasks/move-overdue", { method: "PATCH" }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: PLANNER_TASKS_KEY });
      void queryClient.invalidateQueries({ queryKey: PLANNER_OVERDUE_KEY });
    },
  });
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md border border-warning/30 bg-warning/10 py-1.5 pl-4 pr-1.5">
        <p className="flex items-center gap-2 text-body-sm font-medium text-foreground">
          <span aria-hidden="true" className="size-2 rounded-full bg-warning" />
          {count} overdue
        </p>
        <button
          type="button"
          disabled={move.isPending}
          onClick={() => move.mutate()}
          className={buttonQuiet}
        >
          Move all to today
        </button>
      </div>
      {move.isError ? (
        <p role="alert" className="mt-2 text-caption text-error">
          Could not move your tasks.
        </p>
      ) : null}
    </div>
  );
}

interface Move {
  day: string;
  /** The Task as shown before the move. */
  task: TaskSummary;
  to: TaskStatus;
  /** The whole target column, top first, so the place shown is the place saved; null for Done or a lone card. */
  ids: string[] | null;
}

const failWith = (message: string) => (): never => {
  throw new Error(message);
};

interface Refocus {
  id: string;
  /** Selector of the control inside the card. */
  control: string;
  /** Keyboard moves follow the card into view; a tap leaves the page where it is. */
  scroll: boolean;
}

/** Edges relative to the board. */
interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface DragState {
  id: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  /** The column under the pointer and the place among its other cards. */
  target: { status: TaskStatus; index: number } | null;
  /** Measured when the drag began; `cards` leaves out the dragged one. */
  columns: { status: TaskStatus; box: Box; list: Box; cards: Box[] }[];
}

/** Marks the gap the dragged card would drop into. */
function DropLine({ drag, status, index }: { drag: DragState; status: TaskStatus; index: number }) {
  const { list, cards } = drag.columns.find((c) => c.status === status)!;
  const next = cards[index];
  // Centred in the 8px between two cards.
  const top = next ? next.top - 5 : (cards.at(-1)?.bottom ?? list.top) + 3;
  return (
    <div
      aria-hidden="true"
      style={{ top, left: list.left, width: list.right - list.left }}
      className="pointer-events-none absolute border-t-2 border-dashed border-border"
    />
  );
}

interface DragHandle {
  "aria-describedby": string;
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}

function TaskCard({
  task,
  onMove,
  onEdit,
  onDelete,
  handle,
  offset,
  refocus,
}: {
  task: TaskSummary;
  onMove: (to: TaskStatus, control: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  handle: DragHandle;
  /** How far the card has been dragged; null when it is not the dragged one. */
  offset: { x: number; y: number } | null;
  refocus: RefObject<Refocus | null>;
}) {
  const router = useRouter();
  const cardRef = useRef<HTMLLIElement>(null);
  const status = taskStatus(task);
  const over = task.loggedMinutes > task.estimateMinutes;

  // Changing column (or rolling back) mounts the card anew, which drops the focus it had.
  useEffect(() => {
    const target = refocus.current;
    if (target?.id !== task.id || document.activeElement !== document.body) return;
    cardRef.current
      ?.querySelector<HTMLElement>(target.control)
      ?.focus({ preventScroll: !target.scroll });
  }, [refocus, task.id]);

  return (
    <li
      ref={cardRef}
      data-task={task.id}
      style={offset ? { transform: `translate(${offset.x}px, ${offset.y}px)` } : undefined}
      className={`rounded-md border border-divider bg-card py-3 pl-1.5 pr-2 ${
        offset ? "relative z-10 shadow-low outline-2 outline-offset-2 outline-accent" : ""
      }`}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          data-handle
          aria-label={`Reorder ${task.title}`}
          {...handle}
          className={`-my-1 flex h-8 w-6 shrink-0 touch-none items-center justify-center rounded-sm transition-state hover:bg-row-hover hover:text-foreground ${
            offset
              ? "cursor-grabbing text-foreground outline-none"
              : "cursor-grab text-foreground-tertiary focus-ring"
          }`}
        >
          <GripIcon />
        </button>
        <input
          type="checkbox"
          checked={task.done}
          onChange={() =>
            onMove(task.done ? taskStatus({ ...task, done: false }) : "DONE", CHECKBOX)
          }
          aria-label={`Mark ${task.title} ${task.done ? "not done" : "done"}`}
          className="mt-0.5 size-5 shrink-0 cursor-pointer accent-accent focus-ring"
        />
        <p
          className={`min-w-0 flex-1 break-words text-body font-medium ${
            task.done ? "text-foreground-tertiary line-through" : "text-foreground"
          }`}
        >
          {task.title}
        </p>
        <div className="-my-1 shrink-0">
          <RowMenu
            name={task.title}
            items={[
              { label: "Edit", onSelect: onEdit },
              {
                label: "Start pomodoro",
                onSelect: () => router.push(`/planner/pomodoro?task=${task.id}`),
              },
              ...COLUMNS.filter((c) => c.status !== status).map((c) => ({
                label: `Move to ${c.label}`,
                onSelect: () => onMove(c.status, MENU),
              })),
              { label: "Delete", danger: true, onSelect: onDelete },
            ]}
          />
        </div>
      </div>
      {task.note ? (
        <p className="mt-1 whitespace-pre-wrap break-words pl-8 pr-2 text-body-sm text-foreground-secondary">
          {task.note}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 pl-8 pr-2">
        <span
          className={`inline-flex max-w-40 items-center truncate rounded-full border px-3 py-0.5 text-caption text-foreground ${tintFor(task.category.color)}`}
        >
          {task.category.name}
        </span>
        <span className="ml-auto flex gap-3 font-mono text-caption">
          {task.recurrence ? (
            <span className="text-foreground-secondary">
              <RepeatIcon recurrence={task.recurrence} />
            </span>
          ) : null}
          {task.startTime ? (
            <span className="text-foreground-secondary">{task.startTime}</span>
          ) : null}
          <span
            className={over ? "text-warning" : "text-foreground-secondary"}
            aria-label={`${task.loggedMinutes} of ${task.estimateMinutes} minutes${over ? ", over estimate" : ""}`}
          >
            {task.loggedMinutes} / {task.estimateMinutes}
          </span>
        </span>
      </div>
    </li>
  );
}

/** A calendar icon that opens the native date picker; the input itself stays out of sight. */
function DayPicker({ day, onPick }: { day: string | null; onPick: (day: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-label="Pick a day"
        disabled={!day}
        onClick={() => {
          const input = inputRef.current;
          if (!input) return;
          try {
            input.showPicker();
          } catch {
            input.focus();
          }
        }}
        className={`${arrowClass} border-transparent bg-transparent shadow-none`}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>
      <input
        ref={inputRef}
        type="date"
        aria-label="Day"
        tabIndex={-1}
        value={day ?? ""}
        onChange={(event) => {
          if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value)) onPick(event.target.value);
        }}
        className="pointer-events-none absolute inset-0 opacity-0"
      />
    </div>
  );
}

function GripIcon() {
  return (
    <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true">
      <circle cx="3.5" cy="3" r="1.4" />
      <circle cx="8.5" cy="3" r="1.4" />
      <circle cx="3.5" cy="8" r="1.4" />
      <circle cx="8.5" cy="8" r="1.4" />
      <circle cx="3.5" cy="13" r="1.4" />
      <circle cx="8.5" cy="13" r="1.4" />
    </svg>
  );
}

function Arrow({ direction }: { direction: "left" | "right" }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={direction === "left" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6"} />
    </svg>
  );
}
