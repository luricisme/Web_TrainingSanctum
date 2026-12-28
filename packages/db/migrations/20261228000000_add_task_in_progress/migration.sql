-- Kanban board in Planner -> Tasks: a Task being worked on (`done` wins). Additive, no backfill.
-- AlterTable
ALTER TABLE "tasks" ADD COLUMN "inProgress" BOOLEAN NOT NULL DEFAULT false;
