# Sprint Change Proposal — Repeating Tasks (Story 8.5)

- **Date:** 2026-12-28
- **Project:** Web_TrainingSanctum
- **Requested by:** Luric (product owner)
- **Status:** The three product decisions in §2 were made by Luric on 2026-12-28 and the planning documents were edited the same day. Their wording awaits Luric's review together with the story spec.
- **Scope:** **Moderate.** One new story in Epic 8, one additive migration, one new architecture decision (AD-20). It reverses a PRD non-goal.

## 1. Issue Summary

A Task happens once, so a daily or weekly habit has to be added again every time. The PRD listed recurring tasks as a non-goal (§5, Sprint Change 2026-11-16). The product owner now wants them, with the choices Google Calendar offers.

## 2. Decisions made with the product owner

1. **A missed occurrence is not overdue.** It stays on its day. Otherwise a daily task ignored for ten days would put ten copies on today through "Move all to today".
2. **Edit and delete have two scopes:** "This task" and "This and following tasks". There is no "All tasks", because it would rewrite finished ones.
3. **Custom is in the first version**, beside the preset choices.

## 3. Impact Analysis

| Area | Change |
|---|---|
| PRD | "Recurring tasks" leaves §5; glossary gains Repeating Task; FR-22 gains three consequences; the export line names repeat rules |
| Epics | Story 8.5 added; FR-22 and the Epic 8 notes updated |
| Architecture | AD-20 (one rule row, Tasks created on read); AD-10, entities, ER diagram and the logging convention extended |
| UX | EXPERIENCE.md: Repeat field, Repeat scope, Overdue strip, Task card |
| Tracking | `8-5-repeating-tasks` in `sprint-status.yaml`; Epic 8 context refreshed |
| Unchanged | XP rules, Pomodoro, music, board columns; reminders and notifications stay out of scope |

## 4. Approach

Direct adjustment. Each occurrence is an ordinary Task, created when its day or week is opened, so the board, Calendar, Pomodoro and XP need no new concept and no scheduled job is added.

**Main risk:** a "this and following" edit deletes later open Tasks and creates them again from the new rule. Tasks that are done or have Pomodoro sessions are therefore never deleted.

## 5. Handoff

`bmad-build` implements `spec-8-5-repeating-tasks.md`. The migration must reach Neon with the code, or every page returns 500.
