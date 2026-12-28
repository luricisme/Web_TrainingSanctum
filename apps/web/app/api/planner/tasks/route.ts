import { prisma, Prisma } from "@training-sanctum/db";
import { compareTasks, createTaskSchema, taskDayQuerySchema } from "@training-sanctum/domain";
import { requirePlannerSession } from "@/lib/planner-sessions";
import { logOperation } from "@/lib/log";
import { HttpError, fail, ok, readJson, validationFailure } from "@/lib/api-response";
import { createOccurrences, endDayFor } from "@/lib/planner-series";
import {
  ownsCategory,
  startAtFor,
  taskInclude,
  toDate,
  toTaskSummary,
  userTimezone,
} from "@/lib/planner-tasks";

export async function GET(request: Request): Promise<Response> {
  const result = await requirePlannerSession(request);
  if (result.response) return result.response;
  const userId = result.session.user.id;

  const url = new URL(request.url);
  const parsed = taskDayQuerySchema.safeParse({ day: url.searchParams.get("day") ?? undefined });
  if (!parsed.success) return validationFailure(parsed.error);

  const tz = await userTimezone(userId);
  await createOccurrences(userId, tz, [parsed.data.day]);
  const rows = await prisma.task.findMany({
    where: { userId, localDay: toDate(parsed.data.day) },
    include: taskInclude,
  });
  rows.sort(compareTasks);
  return ok(rows.map((r) => toTaskSummary(r, tz)));
}

export async function POST(request: Request): Promise<Response> {
  const result = await requirePlannerSession(request);
  if (result.response) return result.response;
  const userId = result.session.user.id;

  const body = await readJson(request);
  if (body === null) return fail(400, "INVALID_JSON", "Request body must be JSON.");
  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) return validationFailure(parsed.error);
  const input = parsed.data;

  if (!(await ownsCategory(userId, input.categoryId))) {
    return fail(400, "VALIDATION_ERROR", "Check the highlighted fields.", {
      categoryId: "Choose one of your categories.",
    });
  }

  const tz = await userTimezone(userId);
  const localDay = toDate(input.localDay);
  const shared = {
    userId,
    categoryId: input.categoryId,
    title: input.title,
    note: input.note ?? null,
    estimateMinutes: input.estimateMinutes,
    musicTrack: input.musicTrack ?? Prisma.JsonNull,
  };
  const { recurrence } = input;
  try {
    const created = await prisma.$transaction(async (tx) => {
      const series = recurrence
        ? await tx.taskSeries.create({
            data: {
              ...shared,
              rule: recurrence.rule,
              startDay: localDay,
              endDay: endDayFor(recurrence, input.localDay),
              startTime: input.startTime ?? null,
            },
          })
        : null;
      return tx.task.create({
        data: {
          ...shared,
          localDay,
          startAt: startAtFor(input.localDay, input.startTime ?? null, tz),
          ...(series ? { seriesId: series.id, seriesDay: localDay } : {}),
        },
        include: taskInclude,
      });
    });
    logOperation("planner.task.create", {
      taskId: created.id,
      localDay: input.localDay,
      seriesId: created.seriesId,
    });
    return ok(toTaskSummary(created, tz), 201);
  } catch (error) {
    if (error instanceof HttpError) return error.toResponse();
    throw error;
  }
}
