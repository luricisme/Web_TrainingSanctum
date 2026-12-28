---
title: 'Story 8.5: Repeating Tasks'
type: 'feature'
created: '2026-12-28'
status: 'done'
baseline_commit: 'e2e62819506755b477c66ece5b00ffe6349c50ff'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-8-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-Web_TrainingSanctum-2026-10-29/DESIGN.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-Web_TrainingSanctum-2026-10-29/EXPERIENCE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-Web_TrainingSanctum-2026-10-29/history/focus-indigo/working/design-dna-profile.json'
  - '{project-root}/.claude/skills/design-dna/references/generation-guide.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A Task happens once, so the user has to add a daily or weekly habit again every time.

**Approach:** Add a Repeat field to the task form with Google Calendar's choices, Custom included. Each repeat is an ordinary Task, created when its day or week is opened (AD-20).

**Decisions (human):**
- A missed occurrence is never overdue; "Move all to today" leaves it.
- Edit and delete offer "This task" or "This and following tasks". There is no "All tasks".
- Custom is part of this story.

**Decisions (agent, recorded):**
- The first occurrence is the Task's own day, even when the rule does not name that day.
- "After N times" is saved as the date of the Nth occurrence, so reopening the form shows "On {date}".
- A changed Repeat field applies to this and following without asking; one line says later open tasks will be replaced or removed.
- Calendar drags, board moves, the checkbox and the Pomodoro music pick change one occurrence and never ask.
- Later Tasks that are done or have sessions survive any "following" change.

## Boundaries & Constraints

**Always:**
- The migration is additive. Existing Tasks do not repeat.
- An occurrence exists at most once, and a deleted one never returns, including with two tabs open.
- Rule logic is pure, in the domain, on calendar dates. A start time keeps its wall-clock time in `User.timezone`.
- A "following" change is one transaction that locks the series row first, and it is logged.
- Backups carry the rules; one without them still restores, with `BACKUP_VERSION` unchanged.
- UI uses DESIGN.md tokens and works by keyboard.

**Never:** a cron job, reminders, an "All tasks" scope, a new dependency, a change to XP rules, or deploying the migration to Neon without the user's go-ahead.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Presets | Day is Mon 28 Dec 2026 | Daily; Weekly on Monday; Monthly on the fourth Monday; Monthly on the last Monday; Annually on 28 December; Every weekday (Monday to Friday); Custom… | N/A |
| Fifth weekday | Day is Thu 31 Dec 2026 | Only "last Thursday", no "fifth" | N/A |
| Custom | Every 2 weeks on Mon and Wed, after 5 times | Exactly 5 occurrences, in alternate Monday-to-Sunday weeks | N/A |
| Missing date | Monthly on day 31; yearly on 29 Feb | Months and years without that date are skipped | N/A |
| Bad custom | Interval 0 or 100, no weekday, end before the day, count 0 or 366 | 400 with `fields.recurrence` | Shown under the field |
| Open a day | Two requests at once for a covered day | One Task | N/A |
| Missed | Daily, unopened for 10 days | Not in the overdue count; past days still show theirs | N/A |
| Edit this | Title changed on one | Only that Task changes | 404 if not the user's |
| Edit following | Estimate changed on Wednesday | Wednesday on uses it; Tuesday does not | Nothing changes on failure |
| Kept work | Following edit; a later Task is done | It stays unchanged, with no second Task that day | N/A |
| Stop | Repeat set to "Does not repeat" | This Task stays as a one-off; later open ones go | As above |
| Delete this | One occurrence | Gone, also after reload | N/A |
| Delete following | From Wednesday | Wednesday and later open ones go; earlier ones stay | N/A |
| Moved | Monday's occurrence dragged to Tuesday | Monday stays empty; no duplicate | N/A |
| Category delete | Category has Tasks or a rule still running | Move or delete applies to both | Nothing changes on failure |

</frozen-after-approval>

## Code Map

- `packages/db/schema.prisma` l.349-400 -- `TaskCategory`, `Task`. Latest migration: `20261228000000_add_task_in_progress`.
- `packages/domain/src/tasks.ts` -- `createTaskSchema`, `updateTaskSchema`, `TaskSummary`, `localDaySchema`; `calendar.ts` `weekDays` (Monday first).
- `apps/web/lib/planner-tasks.ts` -- `overdueWhere` (used by both the count and the move), `startAtFor`, `taskInclude`, `toTaskSummary` (every task route returns it).
- `apps/web/app/api/planner/tasks/route.ts`, `tasks/week/route.ts` -- the only list reads; Pomodoro's picker uses the first. `tasks/[id]/route.ts` -- PATCH and DELETE.
- `apps/web/app/api/planner/categories/[id]/route.ts` l.88-170 -- skips the move/delete choice when a Category has no Tasks; `categories/route.ts` l.38 `taskCount`.
- `apps/web/app/api/planner/sessions/route.ts` -- the first focus can change a Task's day; `seriesDay` must stay. No change needed.
- `packages/domain/src/backup.ts` l.41-83, `backup-restore.ts` `findBackupIssues`, `apps/web/lib/backup-export.ts` l.135, `apps/web/app/api/admin/users/[id]/restore/route.ts` l.214-285 -- Planner fields mapped by hand, ids remapped.
- `apps/web/app/(shell)/planner/task-modal.tsx`, `delete-task-modal.tsx`, `delete-category-modal.tsx` -- forms to extend. The task modal does not refresh `["planner-week"]`; a "following" change must.
- `apps/web/app/(shell)/planner/tasks-view.tsx` l.640-670, `calendar/calendar-block.tsx` (`CalendarBlock`, `TrayChip` labels) -- where the repeat sign goes.
- `apps/web/app/(shell)/settings/pomodoro-settings.tsx`, `app/components/ui.ts` -- control patterns to reuse.

## Tasks & Acceptance

**Execution:**
- [x] `packages/domain/src/recurrence.ts`, `index.ts`, `tests/domain/recurrence.test.ts` -- rule and input schemas, `occursOn`, end day from a count, presets for a day, label; test the matrix dates.
- [x] `packages/db/schema.prisma`, new migration -- `TaskSeries`; `Task.seriesId` (SetNull), `Task.seriesDay`, unique together.
- [x] `packages/domain/src/tasks.ts` -- `recurrence` on create and update, `scope: "one" | "following"` (default one) on update; `TaskSummary.recurrence`.
- [x] `apps/web/lib/planner-series.ts` -- create missing occurrences for a day range; split and end a series.
- [x] `apps/web/lib/planner-tasks.ts`, task routes -- call it before both list reads; PATCH scope; DELETE `?scope=`; overdue needs `seriesDay` null.
- [x] Category routes, `task-categories.ts`, `delete-category-modal.tsx` -- count running rules and move or delete them.
- [x] Backup schema, issues, export and restore -- `planner.series[]` (default empty), Task links (default null).
- [x] `task-modal.tsx`, new `repeat-field.tsx`, `delete-task-modal.tsx` -- Repeat select, Custom fields in place, scope step.
- [x] `tasks-view.tsx`, `calendar-block.tsx`, `DESIGN.md` -- repeat icon with a text equivalent.
- [x] `tests/api/planner-series.spec.ts`, `planner-categories.spec.ts`, `admin-export.spec.ts`, `admin-restore.spec.ts`, `tests/e2e/planner-tasks.spec.ts` -- matrix, 401, cross-user 404, a non-UTC user, concurrent reads, a read racing a delete.

**Acceptance Criteria:**
- Given the form, when I change the day, then a chosen preset follows it (Weekly on Monday becomes Weekly on Tuesday) and a Custom rule stays as set.
- Given a repeating Task in the board or Calendar, when I read its card or hear its label, then I can tell that it repeats and how.
- Given a Task that does not repeat, when I edit, delete or drag it, then nothing about those flows has changed.
- UI conforms to DESIGN.md tokens and the Design DNA design_style; passes the anti-generic UI rules; checked against a screenshot in both dark and light themes.

## Implementation Notes

- A following edit that does not change the day keeps `startDay` on the Task's `seriesDay`, not on the day it was dragged to. Otherwise a one-off drag would shift the interval of every later occurrence, or delete the ones between the two days.
- The new series takes the old series' values with the edited fields over them. What was changed on one occurrence alone (a drag, the real start of a focus session, a title) does not spread.
- On "Does not repeat" and "Delete following", kept later Tasks lose `seriesId` and keep `seriesDay`: they show no repeat sign and are still never overdue.
- `skippedDays` carries over to the new series, whatever its rule.
- Changing only the day of a preset still asks for the scope; the followed preset is sent only for "This and following tasks".
- A Category's repeat rules cascade when it is deleted, so ended rules need no question.
- Category cases are tested in `planner-series.spec.ts`; `planner-categories.spec.ts` did not need a change.
- A series whose first occurrence moves earlier fills the days before its old start.
- Final run after review: typecheck and lint clean; 560 unit tests, 667 API and e2e tests passed (admin specs with one worker, see deferred-work.md).

## Spec Change Log

- 2026-12-28, review pass 1. Finding: moving "following" to an earlier day deleted earlier occurrences. Amended: the cut in Design Notes is always T's `seriesDay`. Avoids: breaking "Earlier occurrences never change" (FR-22). KEEP: lock order, relinking of kept Tasks, `seriesDay` as start when the day is unchanged. Fixed as a patch, with no re-derivation, because it is a few lines.

## Review Triage Log

Pass 1, 2026-12-28.

| Layer | Finding | Verdict, route | Evidence |
|---|---|---|---|
| design | Repeat icon darker than the minutes beside it in Calendar | low, patch | The icon sits outside the coloured element; DESIGN.md says "the text beside it". |
| design | Weekday toggles 42px, spec says up to 40px | low, patch | (320 - 24) / 7; a 304px cap gives 40px. |
| design | Accent on the picked radio and on Save | low, patch | Breaks "accent for exactly one actionable thing"; the colour picker uses the text colour. |
| design | 6px radio ring has no recorded value | low, patch | DESIGN.md says only "thick". |
| design | Custom inputs never take the error border | low, rejected | The group border and the message show it, as DESIGN.md records; marking one input needs a map from issue path to field. |
| blind | Moving "following" to an earlier day deletes earlier occurrences | medium, patch | `updateFollowing` cuts at min(seriesDay, new day); FR-22 says earlier occurrences never change. |
| blind | Moving the day does not move a Custom rule | low, rejected | Real, and the approved criterion says a Custom rule stays as set; its fields are visible in the same form. |
| blind | Stop, then repeat again, doubles a kept day | low, rejected | Needs work done ahead of time, then a stop and a restart; the fix adds matching by title. |
| blind | A read racing a split misses days until the refetch | low, rejected | Lasts one read; every save refetches. |
| blind | Failed creation is not logged and fails the list | low, rejected | A loud 500 is right: hiding missing Tasks is worse. No reachable failure was shown. |
| blind | A page read can make a restore fail | medium, patch | A read can insert a Task between the two deletes, and `Task.categoryId` is Restrict. |
| blind | Category delete leaves board, week and overdue stale | medium, patch | Only the categories key is invalidated. |
| blind | Categories list does not show rules | low, rejected | The delete dialog, where it matters, names them. |
| blind | Rules that never recur are accepted | low, rejected | Needs an odd rule moved to another month; harmless. |
| blind | A one-off rename does not spread on a later following edit | low, rejected | A recorded decision: only edited fields spread. |
| blind | Repeat error not exposed as invalid | low, rejected | As the design row; the message is tied to the group. |
| blind | Checklist names planner-categories.spec.ts | low, rejected | Fix is a spec edit; the cases are in planner-series.spec.ts. |
| blind | Sprint status differs from the spec | false | The last step syncs it. |
| edge | Deleting a Category revives an occurrence whose series is elsewhere | medium, patch | `task.deleteMany` adds no skipped day, so the next read creates it again. |
| edge | Cleared Day with a preset: submit does nothing | medium, patch | `recurrencePreset(key, "")` throws RangeError before validation. |
| edge | Another monthly preset picked after a day change is dropped | medium, patch | Both fall back to one rule on the first day and compare equal. |
| edge | A changed rule keeps old skipped days | low, rejected | The frozen rule says a deleted occurrence never returns. |
| edge | Skipped days do not shift with a moved day | low, rejected | The new weekday is a new date; shifting is wrong for monthly rules. |
| edge | Following edit from a kept off-rule Task shifts the interval | low, rejected | Needs a kept later Task and an every-N rule; the fix adds a rule check per row. |
| edge | Following edit racing a focus start can deadlock | low, rejected | Same Task, same instant; one request fails with nothing saved. `done` has the same order. |
| edge | planner-categories.spec.ts claim | low, rejected | As the blind row. |
| gap | Following edit of time, category, music untested | medium, patch | Filed evidence. |
| gap | Move to an earlier day untested | medium, patch | With the blind row. |
| gap | Kept Task past the end untested | medium, patch | Filed evidence. |
| gap | Custom month, end date, Does not repeat untested in the form | medium, patch | Filed evidence. |
| gap | Field error at the scope step untested | medium, patch | Filed evidence. |
| gap | Dialog for a Category with only a rule untested | medium, patch | Filed evidence. |
| gap | Category delete racing reads untested | medium, patch | Filed evidence. |
| gap | Focus start racing a following change untested | low, defer | Filed evidence and disposition. |
| gap | Checklist claim | low, rejected | As the blind row. |
| gap | Rollback midway not tested | low, rejected | One `$transaction`; a test needs fault injection. |

## Design Notes

A rule names its dates explicitly, so splitting a series cannot shift them; `startDay` only sets the phase of the interval:

```ts
{ freq: "WEEKLY", interval: 2, weekdays: [1, 3] }           // 1 = Monday
{ freq: "MONTHLY", interval: 1, on: { nth: 4, weekday: 1 } } // nth 1-4, or -1 for last
{ freq: "MONTHLY", interval: 1, on: { day: 31 } }
{ freq: "YEARLY", interval: 1, month: 12, day: 28 }
```

**Following**, from Task T: end the old series the day before T's `seriesDay`, also when T moves earlier: the old occurrences in between stay, and the new series skips the days the old one covered before T's `seriesDay`; T becomes the first occurrence of a new series, which inherits the old end day unless Repeat changed; delete later open Tasks without sessions; re-link the kept ones so their days are not filled twice. If a kept Task already sits on T's new day, clear its `seriesId` only.

## Verification

Run in PowerShell with `DATABASE_URL` set to the local `training_sanctum_test` and `BETTER_AUTH_URL=http://localhost:3100`. `apps/web/.env.local` points at the hosted Neon database: never migrate it, or run the app against it, for this story's checks.

**Commands:**
- `npm run db:generate; npm run typecheck; npm run lint; npm test` -- expected: all pass
- `npm run test:api` -- expected: all pass
- `npm run test:e2e -- planner` -- expected: all pass

**Manual checks:**
- Light and dark screenshots of the form with Custom open, the scope step and a repeating card, at desktop width and 390px.
