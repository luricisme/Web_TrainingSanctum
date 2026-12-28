import { prisma, Prisma } from "@training-sanctum/db";
import {
  TASK_CATEGORY_NAME_TAKEN,
  type DeleteTaskCategoryInput,
  type TaskCategorySummary,
  deleteTaskCategorySchema,
  parseMusicTrack,
  toLocalDate,
  updateTaskCategorySchema,
} from "@training-sanctum/domain";
import { requirePlannerSession } from "@/lib/planner-sessions";
import { runningSeriesWhere } from "@/lib/planner-series";
import { userTimezone } from "@/lib/planner-tasks";
import { isUniqueViolation } from "@/lib/prisma-errors";
import { logOperation } from "@/lib/log";
import {
  HttpError,
  fail,
  ok,
  readJson,
  validationFailure,
} from "@/lib/api-response";

type Context = { params: Promise<{ id: string }> };

const notFound = () => fail(404, "NOT_FOUND", "Category not found.");
const nameTaken = () =>
  fail(400, "VALIDATION_ERROR", TASK_CATEGORY_NAME_TAKEN, {
    name: TASK_CATEGORY_NAME_TAKEN,
  });

/** What a Category delete must ask about: its Tasks and the repeat rules still running (spec-8-5). */
async function contentCount(userId: string) {
  const today = toLocalDate(new Date(), await userTimezone(userId));
  return { select: { tasks: true, series: { where: runningSeriesWhere(today) } } };
}

export async function PATCH(
  request: Request,
  { params }: Context
): Promise<Response> {
  const result = await requirePlannerSession(request);
  if (result.response) return result.response;
  const userId = result.session.user.id;
  const { id } = await params;

  const body = await readJson(request);
  if (body === null) {
    return fail(400, "INVALID_JSON", "Request body must be JSON.");
  }
  const parsed = updateTaskCategorySchema.safeParse(body);
  if (!parsed.success) return validationFailure(parsed.error);

  const mine = await prisma.taskCategory.findMany({
    where: { userId },
    select: { id: true, name: true },
  });
  if (!mine.some((c) => c.id === id)) return notFound();
  if (parsed.data.name !== undefined) {
    const lower = parsed.data.name.toLowerCase();
    // Another row with the same name in any case is taken; the row itself may change case.
    if (mine.some((c) => c.id !== id && c.name.toLowerCase() === lower)) {
      return nameTaken();
    }
  }

  try {
    const { count } = await prisma.taskCategory.updateMany({
      where: { id, userId },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.color !== undefined ? { color: parsed.data.color } : {}),
        ...(parsed.data.musicTrack !== undefined
          ? { musicTrack: parsed.data.musicTrack ?? Prisma.JsonNull }
          : {}),
      },
    });
    if (count === 0) return notFound();
  } catch (error) {
    if (isUniqueViolation(error)) return nameTaken();
    throw error;
  }
  const updated = await prisma.taskCategory.findFirst({
    where: { id, userId },
    select: { id: true, name: true, color: true, musicTrack: true, _count: await contentCount(userId) },
  });
  if (!updated) return notFound();
  const data: TaskCategorySummary = {
    id: updated.id,
    name: updated.name,
    color: updated.color,
    taskCount: updated._count.tasks,
    seriesCount: updated._count.series,
    musicTrack: parseMusicTrack(updated.musicTrack),
  };
  return ok(data);
}

export async function DELETE(
  request: Request,
  { params }: Context
): Promise<Response> {
  const result = await requirePlannerSession(request);
  if (result.response) return result.response;
  const userId = result.session.user.id;
  const { id } = await params;

  // A category with no tasks and no running rule needs no choice, so the body is optional then.
  const raw = await readJson(request);
  const _count = await contentCount(userId);
  const probe = await prisma.taskCategory.findFirst({ where: { id, userId }, select: { _count } });
  if (!probe) return notFound();
  const inUse = probe._count.tasks + probe._count.series > 0;

  let input: DeleteTaskCategoryInput | null = null;
  if (raw !== null) {
    const parsed = deleteTaskCategorySchema.safeParse(raw);
    if (parsed.success) input = parsed.data;
    else if (inUse) return validationFailure(parsed.error);
  } else if (inUse) {
    return fail(400, "INVALID_JSON", "Request body must be JSON.");
  }

  try {
    // AD-11: every row changes or none do.
    const summary = await prisma.$transaction(async (tx) => {
      // AD-20: series rows first, so a read creating occurrences waits and then sees the change.
      // Also the series of a Task that was moved into this Category on its own.
      await tx.$queryRaw`SELECT id FROM "task_series" WHERE "userId" = ${userId} AND ("categoryId" = ${id} OR id IN (SELECT "seriesId" FROM "tasks" WHERE "categoryId" = ${id})) ORDER BY id FOR UPDATE`;
      const source = await tx.taskCategory.findFirst({ where: { id, userId }, select: { _count } });
      if (!source) throw new HttpError(404, "NOT_FOUND", "Category not found.");
      const { tasks, series } = source._count;

      // Deleting the Category deletes the repeat rules still in it.
      if (tasks + series === 0) {
        await tx.taskCategory.delete({ where: { id } });
        return { mode: "none" as const, tasks, series };
      }
      if (!input) {
        throw new HttpError(400, "VALIDATION_ERROR", "Choose what happens to its tasks.", {
          mode: "Choose what happens to its tasks.",
        });
      }

      if (input.mode === "delete") {
        // Those series live on in another Category, and must not create the deleted Tasks again.
        const visitors = await tx.task.findMany({
          where: { categoryId: id, userId, series: { categoryId: { not: id } } },
          select: { seriesId: true, seriesDay: true },
          orderBy: { seriesId: "asc" },
        });
        for (const { seriesId, seriesDay } of visitors) {
          await tx.taskSeries.update({
            where: { id: seriesId! },
            data: { skippedDays: { push: seriesDay! } },
          });
        }
        await tx.task.deleteMany({ where: { categoryId: id, userId } });
        await tx.taskCategory.delete({ where: { id } });
        return { mode: "delete" as const, tasks, series };
      }

      if (input.targetId === id) {
        throw new HttpError(400, "VALIDATION_ERROR", "Choose a different category.", {
          targetId: "Choose a different category.",
        });
      }
      const target = await tx.taskCategory.findFirst({
        where: { id: input.targetId, userId },
        select: { id: true },
      });
      if (!target) {
        throw new HttpError(400, "VALIDATION_ERROR", "Choose a category to move tasks to.", {
          targetId: "Choose a category to move tasks to.",
        });
      }
      await tx.task.updateMany({
        where: { categoryId: id, userId },
        data: { categoryId: target.id },
      });
      await tx.taskSeries.updateMany({
        where: { categoryId: id, userId },
        data: { categoryId: target.id },
      });
      await tx.taskCategory.delete({ where: { id } });
      return { mode: "move" as const, tasks, series, targetId: target.id };
    });

    logOperation("task-category.delete", { ...summary, categoryId: id, outcome: "success" });
    return ok({ id, ...summary });
  } catch (error) {
    if (error instanceof HttpError) {
      logOperation("task-category.delete", {
        categoryId: id,
        outcome: `rejected:${error.status}`,
      });
      return error.toResponse();
    }
    logOperation("task-category.delete", {
      categoryId: id,
      outcome: "failed",
      error: error instanceof Error ? error.message : String(error),
    });
    return fail(500, "INTERNAL_ERROR", "Could not delete the category. Nothing was changed.");
  }
}
