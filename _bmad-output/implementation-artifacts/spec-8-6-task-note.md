---
title: 'Task note, shown on the board card'
type: 'feature'
created: '2026-12-28'
status: 'in-review'
baseline_commit: '920b41c'
---

## Intent

**Problem:** A Task has only a title, so what it involves (e.g. a daily "Good Morning" routine) is kept elsewhere.

**Approach:** An optional note on the Task, edited in the Add / Edit modal and shown in full on the board card.

## Behaviour

- At most 2000 characters, trimmed, line breaks kept; blank is stored as null.
- `TaskSeries` carries the note, so occurrences start with it. Editing it asks for the scope like any other field.
- Export and restore carry it; a file without it restores with null.
- Not shown in Calendar or Pomodoro.

## Verification

- Migration `20261228020000_add_task_note`, applied to the test database and to Neon.
- Passed: typecheck, lint, unit tests, API tests for planner, admin export and restore (note cases in `tests/api/planner-tasks.spec.ts` and `planner-series.spec.ts`).
- Not run: e2e tests, visual check in a browser.
