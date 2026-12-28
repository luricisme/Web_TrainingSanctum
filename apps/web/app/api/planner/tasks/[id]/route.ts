import { prisma, Prisma } from "@training-sanctum/db";
import { formatLocalTime, taskScopeSchema, updateTaskSchema } from "@training-sanctum/domain";
import { requirePlannerSession, toSessionSummary } from "@/lib/planner-sessions";
import { logOperation } from "@/lib/log";
import { HttpError, fail, ok, readJson, validationFailure } from "@/lib/api-response";
import { deleteTask, updateFollowing } from "@/lib/planner-series";
import {
  ownsCategory,
  startAtFor,
  taskInclude,
  toTaskSummary,
  userTimezone,
} from "@/lib/planner-tasks";

type Context = { params: Promise<{ id: string }> };

const notFound = () => fail(404, "NOT_FOUND", "Task not found.");

/** Logs why a series change did not happen (AD-11: nothing was saved) and answers with it. */
function seriesFailure(operation: string, taskId: string, error: unknown, message: string): Response {
  if (error instanceof HttpError) {
    logOperation(operation, { taskId, outcome: `rejected:${error.status}` });
    return error.toResponse();
  }
  logOperation(operation, {
    taskId,
    outcome: "failed",
    error: error instanceof Error ? error.message : String(error),
  });
  return fail(500, "INTERNAL_ERROR", message);
}

export async function PATCH(request: Request, { params }: Context): Promise<Response> {
  const result = await requirePlannerSession(request);
  if (result.response) return result.response;
  const userId = result.session.user.id;
  const { id } = await params;

  const body = await readJson(request);
  if (body === null) return fail(400, "INVALID_JSON", "Request body must be JSON.");
  const parsed = updateTaskSchema.safeParse(body);
  if (!parsed.success) return validationFailure(parsed.error);
  const input = parsed.data;

  const existing = await prisma.task.findFirst({ where: { id, userId } });
  if (!existing) return notFound();

  if (input.categoryId !== undefined && !(await ownsCategory(userId, input.categoryId))) {
    return fail(400, "VALIDATION_ERROR", "Check the highlighted fields.", {
      categoryId: "Choose one of your categories.",
    });
  }

  const tz = await userTimezone(userId);
  const data: Prisma.TaskUncheckedUpdateInput = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.note !== undefined) data.note = input.note;
  if (input.categoryId !== undefined) data.categoryId = input.categoryId;
  if (input.estimateMinutes !== undefined) data.estimateMinutes = input.estimateMinutes;
  if (input.done === false) data.done = false;
  if (input.inProgress !== undefined) {
    data.inProgress = input.inProgress;
    // Its place in the old column means nothing in the new one: join the end.
    if (input.inProgress !== existing.inProgress) data.sortOrder = null;
  }
  if (input.musicTrack !== undefined) data.musicTrack = input.musicTrack ?? Prisma.JsonNull;
  if (input.localDay !== undefined || input.startTime !== undefined) {
    const day = input.localDay ?? existing.localDay.toISOString().slice(0, 10);
    const time =
      input.startTime !== undefined
        ? input.startTime
        : existing.startAt
          ? formatLocalTime(existing.startAt, tz)
          : null;
    data.localDay = new Date(`${day}T00:00:00.000Z`);
    data.startAt = startAtFor(day, time, tz);
    // Its place in the old day means nothing on the new one: join the end.
    if (data.localDay.getTime() !== existing.localDay.getTime()) data.sortOrder = null;
  }

  if (input.scope === "following" || input.recurrence !== undefined) {
    const operation = "planner.series.update";
    try {
      const { task, removed, kept } = await prisma.$transaction((tx) =>
        updateFollowing(tx, userId, id, input, data, tz)
      );
      logOperation(operation, { taskId: id, seriesId: task.seriesId, removed, kept, outcome: "success" });
      return ok(toTaskSummary(task, tz));
    } catch (error) {
      return seriesFailure(operation, id, error, "Could not save the task. Nothing was changed.");
    }
  }

  const updated = await prisma.task.update({ where: { id }, data, include: taskInclude });
  logOperation("planner.task.update", { taskId: id, fields: Object.keys(data) });
  return ok(toTaskSummary(updated, tz));
}

export async function DELETE(request: Request, { params }: Context): Promise<Response> {
  const result = await requirePlannerSession(request);
  if (result.response) return result.response;
  const userId = result.session.user.id;
  const { id } = await params;

  const scope = taskScopeSchema.safeParse(new URL(request.url).searchParams.get("scope") ?? undefined);
  if (!scope.success) return fail(400, "VALIDATION_ERROR", "Choose which tasks to delete.");

  const operation = "planner.task.delete";
  try {
    const { removed } = await prisma.$transaction((tx) => deleteTask(tx, userId, id, scope.data));
    logOperation(operation, { taskId: id, scope: scope.data, removed, outcome: "success" });
    return ok({ id });
  } catch (error) {
    return seriesFailure(operation, id, error, "Could not delete the task. Nothing was changed.");
  }
}

/** spec-9-3: the Task and its sessions (oldest first), for the Pomodoro screen. */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  const result = await requirePlannerSession(request);
  if (result.response) return result.response;
  const userId = result.session.user.id;
  const { id } = await params;

  const row = await prisma.task.findFirst({
    where: { id, userId },
    include: { ...taskInclude, sessions: { orderBy: { startedAt: "asc" } } },
  });
  if (!row) return notFound();
  const tz = await userTimezone(userId);
  return ok({ task: toTaskSummary(row, tz), sessions: row.sessions.map(toSessionSummary) });
}
