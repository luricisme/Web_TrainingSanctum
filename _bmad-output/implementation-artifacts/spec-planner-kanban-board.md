---
title: 'Planner Tasks as a Kanban board: To do, In progress, Done'
type: 'feature'
created: '2026-12-28'
status: 'done'
baseline_commit: '6f93f9241ea5b80d1f2c00aab751bd0f1c43610e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-Web_TrainingSanctum-2026-10-29/DESIGN.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-Web_TrainingSanctum-2026-10-29/EXPERIENCE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-Web_TrainingSanctum-2026-10-29/history/focus-indigo/working/design-dna-profile.json'
  - '{project-root}/.claude/skills/design-dna/references/generation-guide.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Planner -> Tasks is a flat list where a Task is only open or done, so the user cannot see what they are working on now.

**Approach:** Show the chosen day's Tasks as three columns, To do, In progress and Done. Tasks move by drag, keyboard, menu, checkbox, or by starting a Pomodoro.

**Decisions (human):**
- Store `Task.inProgress` beside `done`; do not replace `done`.
- The board stays per day, with the day controls and "Move all to today".
- Starting a focus session moves its Task to In progress.
- Moving to Done uses the existing `done` route, so XP is awarded once.
- The checkbox stays on each card. On mobile the columns stack and the "…" menu offers "Move to …".

**Decisions (agent, recorded):**
- `done` wins: Done if `done`, else In progress if `inProgress`, else To do. Marking done leaves `inProgress` alone, so unticking returns the card to the column it came from.
- Existing open Tasks start in To do, even with logged minutes. No data backfill.
- A Task whose `inProgress` changes loses its `sortOrder` and joins the end of the ordered cards, unless it was dropped at a position. Done is not hand-ordered, as today.

## Boundaries & Constraints

**Always:**
- The migration is additive: `inProgress BOOLEAN NOT NULL DEFAULT false`.
- Backups carry `inProgress`; one without it restores as `false`, with `BACKUP_VERSION` unchanged.
- Moves show at once and roll back with a `role="alert"` message on failure.
- Every move works by keyboard, is announced in the status region, and keeps focus on the moved card.
- UI uses DESIGN.md tokens only. Colour is never the only sign of status.

**Never:** custom columns, WIP limits, a multi-day board, a new dependency, a change to XP rules, Calendar or Overdue behaviour, or deploying the migration to Neon.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Start work | To do card moved to In progress | `inProgress` true; persists after reload | Rolls back, alert |
| Drop at position | Card dropped between two cards of an open column | Takes that place; persists | Status kept if only the order fails; alert |
| Finish | Any open card moved to Done | `done` true, one TASK_DONE XP event | Rolls back, alert |
| Finish again | Done, reopened, done | No second XP event | N/A |
| Untick | In progress card ticked, then unticked | Returns to In progress | Rolls back, alert |
| Drag out of Done | Done card dropped on To do | `done` and `inProgress` both false | Rolls back, alert |
| Pomodoro | FOCUS starts on a To do Task | Task is In progress | A refused start changes nothing |
| Overdue | In progress Task on a past day, "Move all to today" | Moves to today, still In progress | N/A |
| Drop outside | Released outside every column, or Esc | Nothing changes | N/A |
| Old backup | Tasks without `inProgress` | Restores as `false` | N/A |

</frozen-after-approval>

## Code Map

- `packages/db/schema.prisma` l.369 -- `Task`; latest migration is `20261203000000_add_user_api_key`.
- `packages/domain/src/tasks.ts` -- `updateTaskSchema` (`done` accepts only `false`), `TaskSummary`, `compareTasks` (done last, then `sortOrder`; do not change).
- `packages/domain/src/backup.ts` l.57 -- `tasks` schema; follow `sortOrder`'s `.default(...)`.
- `apps/web/lib/backup-export.ts` l.145, `apps/web/app/api/admin/users/[id]/restore/route.ts` l.224 -- map Task fields by hand.
- `apps/web/lib/planner-tasks.ts` -- `toTaskSummary`, also used by Calendar and Pomodoro; `overdueWhere` needs no change.
- `apps/web/app/api/planner/tasks/[id]/route.ts` -- PATCH; already nulls `sortOrder` on a day change.
- `apps/web/app/api/planner/tasks/[id]/done/route.ts` -- reuse unchanged.
- `apps/web/app/api/planner/tasks/reorder/route.ts` -- accepts any subset of the day's Tasks, so it can order one column; only its comment changes.
- `apps/web/app/api/planner/sessions/route.ts` -- start transaction; its Task update runs only for the first FOCUS.
- `apps/web/app/(shell)/planner/pomodoro/pomodoro-screen.tsx` l.243 -- start success does not invalidate `PLANNER_TASKS_KEY`.
- `apps/web/app/(shell)/planner/tasks-view.tsx` -- list, pointer and keyboard reorder, checkbox. Its `optimistic` state must be set in the change handler or React reverts the box.
- `apps/web/app/(shell)/classes/row-menu.tsx` -- `RowMenu`; takes the extra items as is.
- `apps/web/app/globals.css` -- `--container-panel` 880px, `--container-content` 1200px.
- `tests/e2e/planner-tasks.spec.ts` l.311-370 -- reorder test; relies on "Reorder {title}" labels, `ul li p.text-body` and "moved to position 2 of 3."

## Tasks & Acceptance

**Execution:**
- [x] `packages/db/schema.prisma`, `packages/db/migrations/20261228000000_add_task_in_progress/migration.sql` -- add the column.
- [x] `packages/domain/src/tasks.ts` -- `inProgress` in the update schema and `TaskSummary`; add a pure `taskStatus` helper, unit-tested in `tests/domain`.
- [x] `packages/domain/src/backup.ts`, `backup-export.ts`, restore route -- carry `inProgress`; test an old backup.
- [x] `apps/web/lib/planner-tasks.ts`, tasks PATCH route -- return and write `inProgress`; null `sortOrder` when it changes.
- [x] `apps/web/app/api/planner/sessions/route.ts`, `pomodoro-screen.tsx` -- every FOCUS start sets `inProgress`; refresh the Tasks list.
- [x] `apps/web/app/(shell)/planner/tasks-view.tsx` -- three labelled columns with counts, cards, drag within and across columns, Arrow Left/Right between columns, "Move to …" items.
- [x] `EXPERIENCE.md` -- update the Planner Tasks and Task row entries to the board.
- [x] `tests/api/planner-tasks.spec.ts`, `planner-sessions.spec.ts`, `admin-export.spec.ts`, `admin-restore.spec.ts`, `tests/e2e/planner-tasks.spec.ts` -- cover the matrix; adjust list-based assertions.

**Acceptance Criteria:**
- Given a day with Tasks, when the board loads, then each Task is in exactly one column and each header shows its count; an empty day still reads "Nothing planned for {day}."
- Given a 390px viewport, when the board loads, then the columns stack in order with no horizontal scroll, and every move is possible from the "…" menu.
- Given a keyboard user on a card's handle, when they press Arrow Left or Right, then the card changes column, focus stays on its handle and the move is announced.
- UI conforms to DESIGN.md tokens and the Design DNA design_style; passes the anti-generic UI rules; checked against a screenshot in both dark and light themes.

## Implementation Notes

- Columns sit side by side from 1024px and stack below it: at 768px three columns broke words mid-word.
- Saves run one at a time through a React Query mutation scope; the optimistic day is held until the last one settles.
- A held Arrow Left/Right moves one column only, so it cannot run through to Done and award XP.
- The handle keeps its "Reorder {title}" label.
- `mockups/key-screens.html` exists only for the retired Focus Indigo design, so screenshots were compared with DESIGN.md.
- After review, every move into an open column saves the whole column's order, so the place shown is the place kept.
- Final run: typecheck and lint clean; 534 unit, 365 API (`admin-disable.spec.ts` run on its own) and 41 Planner e2e tests passed.

## Spec Change Log

## Review Triage Log

Pass 1, 2026-12-28.

| Layer | Finding | Verdict, route | Evidence |
|---|---|---|---|
| design | Drop line uses the accent | low, patch | DESIGN.md `move-states` asks for a dashed `border` marker, as Calendar does. |
| design | Target column changes border and fill | low, patch | `move-states` changes only the fill to `row-hover`. |
| design | Lifted card outline has no offset | low, patch | Calendar's lifted block has `outline-offset-2`. |
| design | Board and card missing from DESIGN.md | low, patch | EXPERIENCE.md says visual specs live there. |
| design | `cursor-grab` on the handle | low, patch | The old row did it too; the documented exception covers only calendar blocks. Same DESIGN.md edit. |
| blind | Card moved without a position jumps after the refetch | medium, patch | `move()` shows it last; `compareTasks` sorts null orders by start and creation time. Seen on any column never hand-ordered. |
| blind | Reopened Done card keeps a stale `sortOrder` | medium, patch | Same root cause: the shown place is never saved. |
| blind | Queued move trusts an unsaved status | medium, patch | `mutationFn` compares `to` with the optimistic snapshot, so a failed first save makes the second skip its PATCH. |
| blind | Reorder accepts mixed columns | low, rejected | No caller sends them once the queued-move bug is fixed; the effect is only an odd order, and the fix adds a guard. |
| blind | Drag sticks if the card remounts mid-drag | low, rejected | Needs a failed save of the same card during a new drag of it; the next drag or Esc clears it. |
| blind | Drop index uses boxes from drag start | low, rejected | Needs the list to change from elsewhere mid-drag; only the order is affected. |
| blind | No auto-scroll while dragging | low, rejected | Real on phones; the approved "Move to" menu covers changing column, and auto-scroll is new behaviour. |
| blind | `local` hides other changes until saves settle | low, rejected | Lasts one request; the old checkbox also paused offline. |
| blind | Alert can outlive the failure | low, rejected | Cleared by the next move; a dismiss control is new UI. |
| blind | Error causes are replaced by one sentence | low, rejected | Same wording policy as the old row. |
| blind | Handle name and hint | low, rejected | Name kept on purpose; the Done column has nothing to order. |
| blind | Announcement not repeated after a failure | low, patch | The region still says "moved" after a rollback. |
| blind | `refocus` never cleared | low, rejected | Needs focus on the body and a remount; the rollback path needs the value kept. |
| blind | Calendar and Pomodoro task caches not invalidated | low, defer | Real for up to 15 s; the old checkbox had the same gap. |
| blind | DESIGN.md entries, empty column | low, patch | Same entry as the design finding; an empty column with a 0 count is intended. |
| edge | Drag sticks on remount | low, rejected | As the blind row. |
| edge | Stale boxes mid-drag | low, rejected | As the blind row. |
| edge | Second finger on another handle | low, rejected | Unlikely in use; the fix adds pointer tracking. |
| edge | Card shows last, then jumps | medium, patch | As the blind row. |
| edge | Reopened card keeps its order | medium, patch | As the blind row. |
| edge | Card moved to Done jumps within Done | low, rejected | Done is not hand-ordered, as before; it settles once. |
| edge | Follow-up move after a failed save | medium, patch | As the blind row. |
| edge | Reorder accepts mixed columns | low, rejected | As the blind row. |
| edge | First focus from another day keeps `sortOrder` | medium, patch | `localDay` changes but the order is cleared only when `inProgress` was false. |
| edge | Pomodoro start leaves the overdue count | low, patch | The start can move the Task to today; one line beside the new invalidation. |
| edge | Pomodoro picker interleaves the columns | medium, patch | Orders are now per column, but the picker lists both as one. |
| edge | In-flight refetch overwrites the saved move | medium, patch | A refetch from the previous move can land after `setQueryData`; the card flashes back. |
| edge | Two days pending at once | low, rejected | Needs a move on each of two days within one request. |
| edge | Task rescheduled in another tab | low, rejected | The refetch corrects it. |
| edge | Failure after leaving the view is silent | low, rejected | Same as every other Planner mutation. |
| edge | Sticky alert after recovery | low, rejected | As the blind row. |
| edge | Same announcement twice | low, patch | As the blind row. |
| edge | Focus pulled to an old card | low, rejected | As the blind row. |
| edge | Double-click ticks the next card | low, rejected | Unlikely; the tick can be undone, though its XP stays. |
| edge | Done keeps earlier hand-ordering | false | The spec says Done is ordered "as today", and today it sorts by `sortOrder` too. |
| gap | Held Arrow Right untested | medium, patch | Filed evidence; it guards an XP award. |
| gap | Overdue strip after finishing a card untested | medium, patch | Filed evidence. |
| gap | Holding the board until the last save untested | medium, patch | Filed evidence. |
| gap | Day scoping of moves and errors untested | medium, patch | Filed evidence. |
| gap | Scrolling during a drag untested | low, defer | Filed evidence and disposition. |
| gap | Card jumps after saving; reopened card; first focus from another day | medium, patch | As the blind and edge rows. |

## Verification

Run in PowerShell with `DATABASE_URL` set to the local `training_sanctum_test` and `BETTER_AUTH_URL=http://localhost:3100`. `apps/web/.env.local` points at the hosted Neon database: never migrate it, and never run the app against it for screenshots; use the Playwright e2e server and its screenshots.

**Commands:**
- `npm run typecheck; npm run lint; npm test` -- expected: all pass
- `npm run test:api` -- expected: all pass
- `npm run test:e2e -- planner` -- expected: all pass

**Manual checks:**
- Light and dark screenshots at desktop width and 390px.
