import { prisma, Prisma } from "@training-sanctum/db";
import {
  DAY_MS,
  RECURRENCE_END_MESSAGE,
  type RecurrenceInput,
  type RecurrenceRule,
  type UpdateTaskInput,
  formatLocalTime,
  occursOn,
  recurrenceEndDay,
} from "@training-sanctum/domain";
import { HttpError } from "@/lib/api-response";
import { logOperation } from "@/lib/log";
import { startAtFor, taskInclude, toDate, toDay } from "@/lib/planner-tasks";

type Tx = Prisma.TransactionClient;

/**
 * AD-20: creates the Tasks that repeat rules name on `days` (in order, no gaps)
 * and that do not exist yet. Call it before reading those days. Writes only
 * when something is missing; the series rows are locked and read again first,
 * so two reads create one Task and a read racing a delete revives nothing.
 */
export async function createOccurrences(userId: string, timeZone: string, days: string[]): Promise<void> {
  const range = { gte: toDate(days[0]!), lte: toDate(days.at(-1)!) };
  const missing = async (client: Tx, ids?: string[]) => {
    const rows = await client.taskSeries.findMany({
      where: {
        userId,
        ...(ids ? { id: { in: ids } } : {}),
        startDay: { lte: range.lte },
        OR: [{ endDay: null }, { endDay: { gte: range.gte } }],
      },
      include: { tasks: { where: { seriesDay: range }, select: { seriesDay: true } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    return rows.flatMap((series) => {
      const used = new Set([...series.skippedDays, ...series.tasks.map((t) => t.seriesDay!)].map(toDay));
      return days
        .filter(
          (day) =>
            !used.has(day) &&
            occursOn(series.rule as RecurrenceRule, toDay(series.startDay), series.endDay && toDay(series.endDay), day)
        )
        .map((day) => ({ series, day }));
    });
  };

  const ids = [...new Set((await missing(prisma)).map(({ series }) => series.id))];
  if (ids.length === 0) return;
  const count = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "task_series" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
    const now = Date.now();
    const rows = (await missing(tx, ids)).map(({ series, day }, i) => ({
      userId,
      categoryId: series.categoryId,
      title: series.title,
      note: series.note,
      localDay: toDate(day),
      startAt: startAtFor(day, series.startTime, timeZone),
      estimateMinutes: series.estimateMinutes,
      musicTrack: series.musicTrack ?? Prisma.JsonNull,
      seriesId: series.id,
      seriesDay: toDate(day),
      // Distinct, so untimed Tasks of one day keep a stable order.
      createdAt: new Date(now + i),
    }));
    return (await tx.task.createMany({ data: rows })).count;
  });
  if (count > 0) logOperation("planner.series.create", { userId, from: days[0], count });
}

/** The end day of `recurrence` for a series starting on `startDay`; a 400 when it is before it. */
export function endDayFor(recurrence: RecurrenceInput, startDay: string): Date | null {
  const endDay = recurrenceEndDay(recurrence, startDay);
  if (endDay !== null && endDay < startDay) {
    throw new HttpError(400, "VALIDATION_ERROR", "Check the highlighted fields.", {
      recurrence: RECURRENCE_END_MESSAGE,
    });
  }
  return endDay === null ? null : toDate(endDay);
}

/** Locks the Task's series row, then the Task, and returns both as they are now. */
async function lockTask(tx: Tx, userId: string, id: string) {
  const seen = await tx.task.findFirst({ where: { id, userId }, select: { seriesId: true } });
  if (seen?.seriesId) await tx.$queryRaw`SELECT id FROM "task_series" WHERE id = ${seen.seriesId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "tasks" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE`;
  const task = await tx.task.findFirst({ where: { id, userId }, include: { series: true } });
  if (!task) throw new HttpError(404, "NOT_FOUND", "Task not found.");
  if (task.seriesId !== seen?.seriesId) {
    throw new HttpError(409, "CONFLICT", "This task changed meanwhile. Reload and try again.");
  }
  return task;
}

type LockedTask = Awaited<ReturnType<typeof lockTask>>;

/**
 * Ends the series of `task` the day before `cut`. Its other Tasks from `cut` on
 * are deleted when open and without sessions; the kept ones join series `next`,
 * or none. The series row goes when no day is left in it.
 */
async function endSeries(tx: Tx, task: LockedTask, cut: Date, next: { id: string; startDay: Date } | null) {
  const series = task.series!;
  // A session being started holds its Task: wait for it, then see it.
  await tx.$queryRaw`SELECT id FROM "tasks" WHERE "seriesId" = ${series.id} ORDER BY id FOR UPDATE`;
  const later = { seriesId: series.id, id: { not: task.id }, seriesDay: { gte: cut } };
  const { count: removed } = await tx.task.deleteMany({
    where: { ...later, done: false, sessions: { none: {} } },
  });
  let kept = 0;
  if (next) {
    // `task` itself is the occurrence of the new start day.
    kept += (
      await tx.task.updateMany({
        where: { ...later, seriesDay: { gte: cut, equals: next.startDay } },
        data: { seriesId: null },
      })
    ).count;
  }
  kept += (await tx.task.updateMany({ where: later, data: { seriesId: next?.id ?? null } })).count;

  const lastDay = new Date(cut.getTime() - DAY_MS);
  if (lastDay < series.startDay) await tx.taskSeries.delete({ where: { id: series.id } });
  else if (!series.endDay || lastDay < series.endDay) {
    await tx.taskSeries.update({ where: { id: series.id }, data: { endDay: lastDay } });
  }
  return { removed, kept };
}

/**
 * An edit that reaches this Task and the following ones, or changes its repeat
 * rule (AD-20). The Task starts a new series: the old one's values with the
 * edited fields over them, so what was changed on this occurrence alone
 * (a drag, a focus start) stays its own. `data` is the Task's own update.
 */
export async function updateFollowing(
  tx: Tx,
  userId: string,
  id: string,
  input: UpdateTaskInput,
  data: Prisma.TaskUncheckedUpdateInput,
  timeZone: string
) {
  const task = await lockTask(tx, userId, id);
  const old = task.series;
  const save = (link: Prisma.TaskUncheckedUpdateInput) =>
    tx.task.update({ where: { id }, data: { ...data, ...link }, include: taskInclude });
  if (!old && !input.recurrence) return { task: await save({}), removed: 0, kept: 0 };

  if (input.recurrence === null) {
    const ended = await endSeries(tx, task, task.seriesDay!, null);
    return { task: await save({ seriesId: null, seriesDay: null }), ...ended };
  }

  const day = input.localDay ?? toDay(task.localDay);
  const sameDates = old && !input.recurrence && day === toDay(task.localDay);
  // An occurrence dragged earlier on its own keeps its place in the rule.
  const startDay = sameDates ? toDay(task.seriesDay!) : day;
  const start = toDate(startDay);
  const from = old ?? { ...task, startTime: task.startAt && formatLocalTime(task.startAt, timeZone) };
  const musicTrack = input.musicTrack === undefined ? from.musicTrack : input.musicTrack;
  const recurrence = input.recurrence ?? {
    rule: old!.rule as RecurrenceRule,
    endDay: old!.endDay && toDay(old!.endDay),
  };
  // A finished Task that an earlier edit left past the end can still be edited.
  if (sameDates && recurrence.endDay && recurrence.endDay < startDay) recurrence.endDay = startDay;
  // Moved earlier, the days from the old start up to its old place keep the old series' Tasks: the new one leaves them alone.
  const skippedDays = old?.skippedDays.filter((d) => d > start && d >= task.seriesDay!) ?? [];
  if (old) {
    const first = Math.max(start.getTime() + DAY_MS, old.startDay.getTime());
    for (let ms = first; ms < task.seriesDay!.getTime(); ms += DAY_MS) {
      const between = new Date(ms);
      if (occursOn(recurrence.rule, startDay, null, toDay(between))) skippedDays.push(between);
    }
  }
  const next = await tx.taskSeries.create({
    data: {
      userId,
      categoryId: input.categoryId ?? from.categoryId,
      title: input.title ?? from.title,
      estimateMinutes: input.estimateMinutes ?? from.estimateMinutes,
      startTime: input.startTime === undefined ? from.startTime : input.startTime,
      musicTrack: musicTrack ?? Prisma.JsonNull,
      note: input.note === undefined ? from.note : input.note,
      rule: recurrence.rule,
      startDay: start,
      endDay: endDayFor(recurrence, startDay),
      skippedDays,
    },
  });
  const ended = old ? await endSeries(tx, task, task.seriesDay!, next) : { removed: 0, kept: 0 };
  return { task: await save({ seriesId: next.id, seriesDay: start }), ...ended };
}

/** Deletes one Task for good, or it and the later open ones of its series (AD-20). */
export async function deleteTask(tx: Tx, userId: string, id: string, scope: "one" | "following") {
  const task = await lockTask(tx, userId, id);
  let removed = 1;
  if (task.series && scope === "following") {
    removed += (await endSeries(tx, task, task.seriesDay!, null)).removed;
  } else if (task.series) {
    await tx.taskSeries.update({
      where: { id: task.series.id },
      data: { skippedDays: { push: task.seriesDay! } },
    });
  }
  // endSeries may have deleted the series row, never this Task.
  await tx.task.delete({ where: { id } });
  return { removed };
}

/** Rules that still have days to come: the ones a Category delete must ask about. */
export function runningSeriesWhere(today: Date): Prisma.TaskSeriesWhereInput {
  return { OR: [{ endDay: null }, { endDay: { gte: today } }] };
}
