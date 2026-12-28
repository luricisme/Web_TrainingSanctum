import { test, expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { prisma } from "@training-sanctum/db";
import type { WeekTaskSummary } from "@training-sanctum/domain";

const PASSWORD = "correct-horse-battery";
// A Monday; its week runs to Sunday 2027-03-07.
const MON = "2027-03-01";
const TUE = "2027-03-02";
const WED = "2027-03-03";
const THU = "2027-03-04";
const FRI = "2027-03-05";
const NEXT_MON = "2027-03-08";
const DAILY = { rule: { freq: "DAILY", interval: 1 } };
const date = (day: string) => new Date(`${day}T00:00:00.000Z`);

type Playwright = { request: { newContext: () => Promise<APIRequestContext> } };
type Task = WeekTaskSummary;

/** One user's calls against the Planner, asserting the status unless told not to. */
async function newUser(playwright: Playwright, base: string, timezone = "UTC") {
  const request = await playwright.request.newContext();
  const email = `planner-series-${randomUUID()}@example.test`;
  const response = await request.post(`${base}/api/auth/sign-up/email`, {
    headers: { Origin: base },
    data: { email, password: PASSWORD, name: "Planner Series", timezone },
  });
  expect(response.ok()).toBeTruthy();
  const { id: userId } = await prisma.user.findUniqueOrThrow({ where: { email } });
  const category = async (name: string): Promise<string> => {
    const res = await request.post(`${base}/api/planner/categories`, { data: { name } });
    return (await res.json()).data.id;
  };
  const categoryId = await category("Study");
  const tasks = `${base}/api/planner/tasks`;

  const post = (extra: object) =>
    request.post(tasks, {
      data: { title: "Read", categoryId, localDay: MON, estimateMinutes: 25, recurrence: DAILY, ...extra },
    });
  const day = async (d: string): Promise<Task[]> => {
    const res = await request.get(`${tasks}?day=${d}`);
    expect(res.status()).toBe(200);
    return (await res.json()).data;
  };
  return {
    request,
    userId,
    categoryId,
    category,
    post,
    add: async (extra: object = {}): Promise<Task> => {
      const res = await post(extra);
      expect(res.status()).toBe(201);
      return (await res.json()).data;
    },
    day,
    /** The one Task of a day. */
    only: async (d: string): Promise<Task> => {
      const list = await day(d);
      expect(list).toHaveLength(1);
      return list[0]!;
    },
    week: async (d: string): Promise<Task[]> => {
      const res = await request.get(`${tasks}/week?start=${d}`);
      expect(res.status()).toBe(200);
      return ((await res.json()).data as Task[]).sort((a, b) => a.localDay.localeCompare(b.localDay));
    },
    patch: (id: string, data: object) => request.patch(`${tasks}/${id}`, { data }),
    edit: async (id: string, data: object): Promise<Task> => {
      const res = await request.patch(`${tasks}/${id}`, { data });
      expect(res.status()).toBe(200);
      return (await res.json()).data;
    },
    remove: async (id: string, scope = "one") => {
      const res = await request.delete(`${tasks}/${id}?scope=${scope}`);
      expect(res.status()).toBe(200);
    },
    done: async (id: string) => {
      expect((await request.post(`${tasks}/${id}/done`)).status()).toBe(200);
    },
    rows: () => prisma.task.findMany({ where: { userId }, orderBy: [{ seriesDay: "asc" }] }),
    series: () => prisma.taskSeries.findMany({ where: { userId }, orderBy: { startDay: "asc" } }),
  };
}

const daysOf = (tasks: Task[]) => tasks.map((t) => t.localDay);

// spec-8-5 (AD-20): repeating Tasks, created when their day or week is read.
test.describe("repeating Tasks", () => {
  let base: string;
  test.beforeEach(({ baseURL }) => {
    base = baseURL ?? "http://localhost:3100";
  });

  test("a scoped edit or delete needs a session, a known scope and the user's own Task", async ({ playwright }) => {
    const anonymous = await playwright.request.newContext();
    const s = await newUser(playwright, base);
    const other = await newUser(playwright, base);
    const task = await s.add();
    const url = `${base}/api/planner/tasks/${task.id}`;
    const body = { data: { title: "x", scope: "following" } };

    expect((await anonymous.patch(url, body)).status()).toBe(401);
    expect((await anonymous.delete(`${url}?scope=following`)).status()).toBe(401);
    for (const res of [
      await other.request.patch(url, body),
      await other.request.patch(url, { data: { recurrence: null } }),
      await other.request.delete(url),
      await other.request.delete(`${url}?scope=following`),
    ]) {
      expect(res.status()).toBe(404);
    }
    expect((await s.request.delete(`${url}?scope=all`)).status()).toBe(400);
    expect((await s.patch(task.id, { title: "x", scope: "all" })).status()).toBe(400);
    expect(await other.week(MON)).toEqual([]);
    expect((await s.only(TUE)).title).toBe("Read");
  });

  test("a bad rule is a recurrence field error on add and on edit", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const task = await s.add({ recurrence: null });
    for (const recurrence of [
      { rule: { freq: "DAILY", interval: 0 } },
      { rule: { freq: "DAILY", interval: 100 } },
      { rule: { freq: "WEEKLY", interval: 1, weekdays: [] } },
      { ...DAILY, endDay: "2027-02-28" },
      { ...DAILY, count: 0 },
      { ...DAILY, count: 366 },
    ]) {
      for (const res of [await s.post({ recurrence }), await s.patch(task.id, { recurrence })]) {
        expect(res.status()).toBe(400);
        expect((await res.json()).error.fields.recurrence).toBeTruthy();
      }
    }
    expect(await s.series()).toEqual([]);
    expect(await s.rows()).toHaveLength(1);
  });

  test("occurrences appear on their days in the day and week reads, and nowhere else", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const recurrence = { rule: { freq: "WEEKLY", interval: 2, weekdays: [1, 3] }, count: 5 };
    const first = await s.add({ startTime: "09:00", recurrence });
    // "After 5 times" is kept as the day of the fifth.
    expect(first.recurrence).toEqual({ rule: recurrence.rule, endDay: "2027-03-29" });

    expect(daysOf(await s.week(MON))).toEqual([MON, WED]);
    expect(await s.week(NEXT_MON)).toEqual([]);
    expect(await s.day("2027-03-15")).toHaveLength(1);
    expect(daysOf(await s.week("2027-03-17"))).toEqual(["2027-03-15", "2027-03-17"]);
    expect(daysOf(await s.week("2027-03-29"))).toEqual(["2027-03-29"]);
    expect(await s.week("2027-04-12")).toEqual([]);

    const rows = await s.rows();
    expect(rows).toHaveLength(5);
    const [wed] = await s.day(WED);
    expect(wed).toMatchObject({ title: "Read", startTime: "09:00", estimateMinutes: 25, done: false, loggedMinutes: 0 });
    expect(wed!.recurrence).toEqual(first.recurrence);
  });

  test("a note repeats with the task, and an edit of this and following carries it on", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    await s.add({ note: "Stretch" });
    const tue = await s.only(TUE);
    expect(tue.note).toBe("Stretch");
    await s.edit(tue.id, { note: "Read", scope: "following" });
    expect((await s.only(WED)).note).toBe("Read");
    expect((await s.only(MON)).note).toBe("Stretch");
  });

  test("a start time keeps its wall-clock time across a clock change", async ({ playwright }) => {
    // New York springs forward on Sunday 2027-03-14.
    const s = await newUser(playwright, base, "America/New_York");
    await s.add({ localDay: "2027-03-13", startTime: "21:30" });
    for (const [day, instant] of [
      ["2027-03-13", "2027-03-14T02:30:00.000Z"],
      ["2027-03-15", "2027-03-16T01:30:00.000Z"],
    ] as const) {
      const task = await s.only(day);
      expect(task.startTime).toBe("21:30");
      const row = await prisma.task.findUniqueOrThrow({ where: { id: task.id } });
      expect(row.startAt!.toISOString()).toBe(instant);
      expect(row.localDay).toEqual(date(day));
    }
  });

  test("simultaneous reads of a new day create one Task", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    await s.add();
    await s.add({ title: "Write" });
    const lists = await Promise.all([
      ...Array.from({ length: 6 }, () => s.day(WED)),
      ...Array.from({ length: 4 }, () => s.week(WED)),
    ]);
    for (const list of lists.slice(0, 6)) expect(list.map((t) => t.title)).toEqual(["Read", "Write"]);
    for (const list of lists.slice(6)) expect(list).toHaveLength(14);
    expect(await s.rows()).toHaveLength(14);
  });

  test("a deleted occurrence never returns, even with reads racing the delete", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const first = await s.add();
    await s.remove(first.id);
    expect(await s.day(MON)).toEqual([]);

    const wed = await s.only(WED);
    await Promise.all([s.day(WED), s.week(MON), s.remove(wed.id), s.day(WED), s.week(MON), s.day(WED)]);
    expect(await s.day(WED)).toEqual([]);
    expect(daysOf(await s.week(MON))).toEqual([TUE, THU, FRI, "2027-03-06", "2027-03-07"]);
    // A later change of the following ones does not bring it back either.
    const tue = await s.only(TUE);
    await s.edit(tue.id, { title: "Later", scope: "following" });
    expect(await s.day(WED)).toEqual([]);
    expect((await s.only(THU)).title).toBe("Later");
  });

  test("reads racing a delete of the following ones leave none", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    await s.add();
    const wed = await s.only(WED);
    await Promise.all([s.week(NEXT_MON), s.remove(wed.id, "following"), s.week(NEXT_MON), s.week(MON), s.day(THU)]);
    expect(daysOf(await s.week(MON))).toEqual([MON, TUE]);
    expect(await s.week(NEXT_MON)).toEqual([]);
  });

  test("a missed occurrence is not overdue and is not moved", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const ago = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
    await s.add({ localDay: ago(10) });
    await s.add({ title: "One-off", localDay: ago(10), recurrence: null });
    for (const n of [9, 5, 1]) expect((await s.only(ago(n))).localDay).toBe(ago(n));

    const overdue = async () =>
      (await (await s.request.get(`${base}/api/planner/tasks/overdue`)).json()).data.count;
    expect(await overdue()).toBe(1);
    const moved = await s.request.patch(`${base}/api/planner/tasks/move-overdue`);
    expect((await moved.json()).data.moved).toBe(1);
    expect((await s.only(ago(5))).title).toBe("Read");

    // An occurrence whose rule is gone is still not overdue.
    await prisma.taskSeries.deleteMany({ where: { userId: s.userId } });
    expect(await overdue()).toBe(0);
  });

  test("an edit of this one changes only it; a moved one leaves its day empty", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const first = await s.add({ recurrence: { rule: { freq: "WEEKLY", interval: 1, weekdays: [1] } } });
    await s.edit(first.id, { title: "Only this" });
    expect((await s.only(NEXT_MON)).title).toBe("Read");

    await s.edit(first.id, { localDay: TUE, startTime: "10:00" });
    expect(await s.day(MON)).toEqual([]);
    expect((await s.only(TUE)).id).toBe(first.id);
    expect(daysOf(await s.week(MON))).toEqual([TUE]);
    expect((await s.only(NEXT_MON)).startTime).toBeNull();
  });

  test("an edit of the following ones splits the series at this one", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    await s.add({ recurrence: { ...DAILY, endDay: "2027-03-10" }, startTime: "08:00" });
    expect(await s.week(MON)).toHaveLength(7);
    const wed = await s.only(WED);
    // What was changed on this one alone does not spread.
    await s.edit(wed.id, { title: "Just today", startTime: "14:37" });
    const saved = await s.edit(wed.id, { estimateMinutes: 50, scope: "following" });
    expect(saved).toMatchObject({ id: wed.id, title: "Just today", startTime: "14:37", estimateMinutes: 50 });
    expect(saved.recurrence!.endDay).toBe("2027-03-10");

    const week = await s.week(MON);
    expect(week.map((t) => t.estimateMinutes)).toEqual([25, 25, 50, 50, 50, 50, 50]);
    expect(week[3]).toMatchObject({ title: "Read", startTime: "08:00" });
    expect(daysOf(await s.week(NEXT_MON))).toEqual([NEXT_MON, "2027-03-09", "2027-03-10"]);
    expect((await s.series()).map((x) => [x.startDay, x.endDay])).toEqual([
      [date(MON), date(TUE)],
      [date(WED), date("2027-03-10")],
    ]);
  });

  test("a one-off drag does not shift the interval of a later following edit", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const first = await s.add({ recurrence: { rule: { freq: "DAILY", interval: 3 } } });
    await s.edit(first.id, { localDay: TUE });
    await s.edit(first.id, { title: "Renamed", scope: "following" });
    expect(daysOf(await s.week(MON))).toEqual([TUE, THU, "2027-03-07"]);
    expect(await s.series()).toHaveLength(1);
  });

  test("a following move to an earlier day leaves the earlier occurrences alone", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    await s.add();
    const before = await s.week(MON);
    const fri = before[4]!;
    const moved = await s.edit(fri.id, { localDay: WED, scope: "following" });
    expect(moved).toMatchObject({ id: fri.id, localDay: WED });

    const week = await s.week(MON);
    expect(daysOf(week)).toEqual([MON, TUE, WED, WED, THU, FRI, "2027-03-06", "2027-03-07"]);
    const ids = week.map((t) => t.id);
    for (const kept of before.slice(0, 5)) expect(ids).toContain(kept.id);
    expect((await s.only(THU)).id).toBe(before[3]!.id);

    const [old, next] = await s.series();
    expect([old!.endDay, next!.startDay]).toEqual([date(THU), date(WED)]);
    const rows = await s.rows();
    const seriesOf = (day: string) => rows.filter((t) => t.localDay.getTime() === date(day).getTime()).map((t) => t.seriesId);
    expect(seriesOf(WED).sort()).toEqual([old!.id, next!.id].sort());
    expect(seriesOf(FRI)).toEqual([next!.id]);
    expect(daysOf(await s.week(NEXT_MON))).toHaveLength(7);
  });

  test("a series started earlier fills the days before its old start", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const first = await s.add({ localDay: THU });
    await s.week(MON);
    await s.edit(first.id, { localDay: TUE, scope: "following" });
    expect(daysOf(await s.week(MON))).toEqual([TUE, WED, THU, FRI, "2027-03-06", "2027-03-07"]);
    expect(await s.series()).toHaveLength(1);
  });

  test("a following edit of time, category and music reaches the next occurrence", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const other = await s.category("Other");
    const musicTrack = { source: "jamendo", trackId: "111" };
    // A timed one-off passes its time on when it starts repeating.
    const first = await s.add({ startTime: "09:00", recurrence: null });
    await s.edit(first.id, { recurrence: DAILY });
    expect((await s.only(TUE)).startTime).toBe("09:00");

    await s.edit(first.id, { startTime: "10:30", categoryId: other, musicTrack, scope: "following" });
    const tue = await s.only(TUE);
    expect(tue).toMatchObject({ startTime: "10:30", musicTrack });
    expect(tue.category.id).toBe(other);

    await s.edit(tue.id, { startTime: null, musicTrack: null, scope: "following" });
    expect(await s.only(WED)).toMatchObject({ startTime: null, musicTrack: null });
    expect((await s.only(MON)).startTime).toBe("10:30");
  });

  test("a done Task that a new end left behind can still be edited with the following ones", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    await s.add();
    const [, tue, , thu] = await s.week(MON);
    await s.done(thu!.id);
    await s.edit(tue!.id, { recurrence: { ...DAILY, endDay: WED } });
    expect(daysOf(await s.week(MON))).toEqual([MON, TUE, WED, THU]);

    const saved = await s.edit(thu!.id, { title: "Renamed", scope: "following" });
    expect(saved).toMatchObject({ id: thu!.id, title: "Renamed", done: true });
    expect((await s.week(MON)).map((t) => t.title)).toEqual(["Read", "Read", "Read", "Renamed"]);
    expect(await s.week(NEXT_MON)).toEqual([]);
  });

  test("done Tasks and Tasks with sessions survive a following change, with no second Task that day", async ({
    playwright,
  }) => {
    const s = await newUser(playwright, base);
    await s.add();
    const [, tue, wed, thu, fri] = await s.week(MON);
    await s.done(thu!.id);
    await prisma.pomodoroSession.create({
      data: {
        userId: s.userId,
        taskId: fri!.id,
        kind: "FOCUS",
        plannedMinutes: 25,
        actualMinutes: 25,
        startedAt: date(FRI),
        endedAt: date(FRI),
      },
    });
    await s.edit(tue!.id, { title: "New", scope: "following" });

    expect((await s.week(MON)).map((t) => [t.localDay, t.title])).toEqual([
      [MON, "Read"],
      [TUE, "New"],
      [WED, "New"],
      [THU, "Read"],
      [FRI, "Read"],
      ["2027-03-06", "New"],
      ["2027-03-07", "New"],
    ]);
    expect(await prisma.task.count({ where: { id: wed!.id } })).toBe(0);
    expect((await s.only(THU)).id).toBe(thu!.id);

    // Moving the series onto a kept Task's day keeps both, without a clash.
    const moved = await s.edit(tue!.id, { localDay: THU, scope: "following" });
    expect(moved.localDay).toBe(THU);
    expect((await s.day(THU)).map((t) => t.id).sort()).toEqual([tue!.id, thu!.id].sort());
    expect(await s.day(WED)).toEqual([]);

    await s.remove(tue!.id, "following");
    expect(daysOf(await s.week(MON))).toEqual([MON, THU, FRI]);
  });

  test("a new rule replaces the following ones, and Does not repeat removes them", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    await s.add();
    await s.week(MON);
    const tue = await s.only(TUE);
    // No scope needed: a changed rule always reaches the following ones.
    const saved = await s.edit(tue.id, { recurrence: { rule: { freq: "WEEKLY", interval: 1, weekdays: [2] } } });
    expect(saved.recurrence!.endDay).toBeNull();
    expect(daysOf(await s.week(MON))).toEqual([MON, TUE]);
    expect(daysOf(await s.week(NEXT_MON))).toEqual(["2027-03-09"]);

    const stopped = await s.edit(tue.id, { recurrence: null });
    expect(stopped.recurrence).toBeNull();
    expect(daysOf(await s.week(MON))).toEqual([MON, TUE]);
    expect(await s.week(NEXT_MON)).toEqual([]);
    const row = await prisma.task.findUniqueOrThrow({ where: { id: tue.id } });
    expect([row.seriesId, row.seriesDay]).toEqual([null, null]);

    // And a one-off can start repeating again.
    await s.edit(tue.id, { recurrence: { ...DAILY, count: 2 } });
    expect(daysOf(await s.week(MON))).toEqual([MON, TUE, WED]);
  });

  test("a following move past the end is refused and changes nothing", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const first = await s.add({ recurrence: { ...DAILY, endDay: WED } });
    await s.week(MON);
    const before = [await s.rows(), await s.series()];
    const res = await s.patch(first.id, { localDay: FRI, title: "x", scope: "following" });
    expect(res.status()).toBe(400);
    expect((await res.json()).error.fields.recurrence).toBeTruthy();
    expect([await s.rows(), await s.series()]).toEqual(before);
  });

  test("two following edits at once leave one Task a day", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    await s.add();
    await s.week(MON);
    const tue = await s.only(TUE);
    const results = await Promise.all([
      s.patch(tue.id, { title: "A", scope: "following" }),
      s.patch(tue.id, { title: "B", scope: "following" }),
      s.request.get(`${base}/api/planner/tasks/week?start=${MON}`),
    ]);
    expect(results.some((r) => r.status() === 200)).toBe(true);
    expect(results.every((r) => [200, 409].includes(r.status()))).toBe(true);
    const week = await s.week(MON);
    expect(daysOf(week)).toEqual([MON, TUE, WED, THU, FRI, "2027-03-06", "2027-03-07"]);
    expect(new Set(week.slice(1).map((t) => t.title)).size).toBe(1);
  });

  test("a Category delete asks about a running rule, then moves or deletes it", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const other = await s.category("Other");
    const task = await s.add();
    await s.remove(task.id);
    // No Task is left in the Category, only the rule.
    const url = `${base}/api/planner/categories/${s.categoryId}`;
    const listed = (await (await s.request.get(`${base}/api/planner/categories`)).json()).data;
    expect(listed.map((c: { taskCount: number; seriesCount: number }) => [c.taskCount, c.seriesCount])).toEqual([
      [0, 1],
      [0, 0],
    ]);
    expect((await s.request.delete(url)).status()).toBe(400);
    expect(await s.series()).toHaveLength(1);

    const moved = await s.request.delete(url, { data: { mode: "move", targetId: other } });
    expect(moved.status()).toBe(200);
    expect((await s.only(WED)).category.id).toBe(other);

    const gone = await s.request.delete(`${base}/api/planner/categories/${other}`, { data: { mode: "delete" } });
    expect(gone.status()).toBe(200);
    expect(await s.series()).toEqual([]);
    expect(await s.week(MON)).toEqual([]);
  });

  test("a Category delete does not bring back an occurrence moved into it alone", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const other = await s.category("Other");
    await s.add();
    const [, tue, wed] = await s.week(MON);
    for (const task of [tue!, wed!]) await s.edit(task.id, { categoryId: other });
    const res = await s.request.delete(`${base}/api/planner/categories/${other}`, { data: { mode: "delete" } });
    expect(res.status()).toBe(200);
    expect(daysOf(await s.week(MON))).toEqual([MON, THU, FRI, "2027-03-06", "2027-03-07"]);
  });

  test("week reads racing a Category move or delete all succeed", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const other = await s.category("Other");
    await s.add();
    const weeks = Array.from({ length: 8 }, (_, i) =>
      new Date(date(MON).getTime() + i * 7 * 86_400_000).toISOString().slice(0, 10)
    );
    /** Reads four unopened weeks around the delete; `s.week` asserts each 200. */
    const race = async (starts: string[], id: string, data: object) => {
      const [res] = await Promise.all([
        s.request.delete(`${base}/api/planner/categories/${id}`, { data }),
        ...starts.map((start) => s.week(start)),
      ]);
      expect(res.status()).toBe(200);
    };

    await race(weeks.slice(0, 4), s.categoryId, { mode: "move", targetId: other });
    for (const start of weeks.slice(0, 4)) expect(await s.week(start)).toHaveLength(7);
    expect((await s.rows()).every((t) => t.categoryId === other)).toBe(true);

    await race(weeks.slice(4), other, { mode: "delete" });
    for (const start of weeks) expect(await s.week(start)).toEqual([]);
    expect(await s.rows()).toEqual([]);
  });

  test("a Category with only an ended rule deletes without a question", async ({ playwright }) => {
    const s = await newUser(playwright, base);
    const task = await s.add({ localDay: "2020-01-01", recurrence: { ...DAILY, count: 2 } });
    await s.remove(task.id);
    const res = await s.request.delete(`${base}/api/planner/categories/${s.categoryId}`);
    expect(res.status()).toBe(200);
    expect(await s.series()).toEqual([]);
  });
});
