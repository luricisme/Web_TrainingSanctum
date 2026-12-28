import { describe, expect, it } from "vitest";
import {
  createTaskSchema,
  endDayAfter,
  occursOn,
  recurrenceLabel,
  recurrencePreset,
  recurrencePresets,
  recurrenceSchema,
  updateTaskSchema,
  type RecurrenceRule,
} from "@training-sanctum/domain";

const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00.000Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Every occurrence within `span` days of the start. */
function days(rule: RecurrenceRule, start: string, span: number, end: string | null = null): string[] {
  return Array.from({ length: span }, (_, i) => addDays(start, i)).filter((d) => occursOn(rule, start, end, d));
}

const MON = "2026-12-28";

describe("presets", () => {
  it("are named after the day", () => {
    expect(recurrencePresets(MON).map((p) => p.label)).toEqual([
      "Daily",
      "Weekly on Monday",
      "Monthly on the fourth Monday",
      "Monthly on the last Monday",
      "Annually on 28 December",
      "Every weekday (Monday to Friday)",
    ]);
  });

  it("offer only the last one for a fifth weekday, and only the nth for one that is not the last", () => {
    const monthly = (day: string) =>
      recurrencePresets(day).map((p) => p.label).filter((l) => l.startsWith("Monthly"));
    expect(monthly("2026-12-31")).toEqual(["Monthly on the last Thursday"]);
    expect(monthly("2026-12-01")).toEqual(["Monthly on the first Tuesday"]);
  });

  it("follow the day, falling back to the other monthly choice", () => {
    expect(recurrencePreset("weekly", "2026-12-29").label).toBe("Weekly on Tuesday");
    expect(recurrencePreset("monthly-nth", "2026-12-31").label).toBe("Monthly on the last Thursday");
    expect(recurrencePreset("monthly-last", "2026-12-01").label).toBe("Monthly on the first Tuesday");
  });

  it("name the task's day as their next occurrence, whatever the day", () => {
    for (let i = 0; i < 800; i += 1) {
      const day = addDays("2027-01-01", i);
      for (const { key, rule } of recurrencePresets(day)) {
        if (key === "weekdays") continue;
        // From an earlier start in phase, the rule itself has to name the day.
        const start = key === "yearly" ? `2024${day.slice(4)}` : addDays(day, -1);
        if (key === "yearly" && day.endsWith("02-29") && !day.startsWith("2028")) continue;
        expect(occursOn(rule, start, null, day), `${key} ${day}`).toBe(true);
      }
    }
  });
});

describe("occursOn", () => {
  it("repeats every other Monday-to-Sunday week on the chosen days", () => {
    const rule: RecurrenceRule = { freq: "WEEKLY", interval: 2, weekdays: [3, 1] };
    expect(days(rule, MON, 32)).toEqual(["2026-12-28", "2026-12-30", "2027-01-11", "2027-01-13", "2027-01-25", "2027-01-27"]);
    // The phase comes from the week of the start day, even from its Sunday.
    expect(days(rule, "2027-01-03", 15)).toEqual(["2027-01-03", "2027-01-11", "2027-01-13"]);
  });

  it("includes the start day when the rule does not name it", () => {
    expect(days({ freq: "WEEKLY", interval: 1, weekdays: [5] }, MON, 12)).toEqual([MON, "2027-01-01", "2027-01-08"]);
  });

  it("skips the months and years that lack the date", () => {
    expect(days({ freq: "MONTHLY", interval: 1, on: { day: 31 } }, "2026-12-31", 160)).toEqual([
      "2026-12-31",
      "2027-01-31",
      "2027-03-31",
      "2027-05-31",
    ]);
    expect(days({ freq: "YEARLY", interval: 1, month: 2, day: 29 }, "2024-02-29", 3000)).toEqual([
      "2024-02-29",
      "2028-02-29",
      "2032-02-29",
    ]);
  });

  it("finds the nth and the last weekday, across a year end and every N months", () => {
    expect(days({ freq: "MONTHLY", interval: 1, on: { nth: 4, weekday: 1 } }, MON, 60)).toEqual([MON, "2027-01-25", "2027-02-22"]);
    expect(days({ freq: "MONTHLY", interval: 3, on: { nth: -1, weekday: 7 } }, "2026-11-29", 190)).toEqual([
      "2026-11-29",
      "2027-02-28",
      "2027-05-30",
    ]);
  });

  it("stops after the end day and never starts early", () => {
    const daily: RecurrenceRule = { freq: "DAILY", interval: 3 };
    expect(days(daily, MON, 30, "2027-01-04")).toEqual([MON, "2026-12-31", "2027-01-03"]);
    expect(occursOn(daily, MON, null, "2026-12-25")).toBe(false);
  });
});

describe("endDayAfter", () => {
  it("is the day of the Nth occurrence, the start day being the first", () => {
    const rule: RecurrenceRule = { freq: "WEEKLY", interval: 2, weekdays: [1, 3] };
    const end = endDayAfter(rule, MON, 5);
    expect(end).toBe("2027-01-25");
    expect(days(rule, MON, 365, end)).toHaveLength(5);
    expect(endDayAfter(rule, MON, 1)).toBe(MON);
    // A start day the rule does not name still counts.
    expect(endDayAfter({ freq: "WEEKLY", interval: 1, weekdays: [5] }, MON, 2)).toBe("2027-01-01");
  });

  it("ends for the rarest rules too", () => {
    expect(endDayAfter({ freq: "YEARLY", interval: 1, month: 2, day: 29 }, "2024-02-29", 3)).toBe("2032-02-29");
    // Never on a leap year.
    expect(endDayAfter({ freq: "YEARLY", interval: 4, month: 2, day: 29 }, "2027-01-01", 3)).toBe("2027-01-01");
    // Runs past the last four-digit year.
    expect(endDayAfter({ freq: "YEARLY", interval: 99, month: 1, day: 1 }, "2027-01-01", 365) <= "9999-12-31").toBe(true);
  });
});

describe("labels", () => {
  it("say how it repeats and until when", () => {
    expect(recurrenceLabel({ freq: "WEEKLY", interval: 2, weekdays: [3, 1] }, "2027-01-20")).toBe(
      "Every 2 weeks on Monday and Wednesday, until 20 January 2027"
    );
    expect(recurrenceLabel({ freq: "WEEKLY", interval: 1, weekdays: [1, 3, 5] })).toBe("Weekly on Monday, Wednesday and Friday");
    expect(recurrenceLabel({ freq: "MONTHLY", interval: 2, on: { day: 31 } })).toBe("Every 2 months on day 31");
    expect(recurrenceLabel({ freq: "MONTHLY", interval: 1, on: { nth: -1, weekday: 5 } })).toBe("Monthly on the last Friday");
    expect(recurrenceLabel({ freq: "YEARLY", interval: 3, month: 2, day: 29 })).toBe("Every 3 years on 29 February");
    expect(recurrenceLabel({ freq: "DAILY", interval: 10 })).toBe("Every 10 days");
  });
});

describe("schemas", () => {
  const task = { title: "Read", categoryId: "c", localDay: MON, estimateMinutes: 25 };
  const daily = { freq: "DAILY", interval: 1 };

  it.each([
    { rule: { freq: "DAILY", interval: 0 } },
    { rule: { freq: "DAILY", interval: 100 } },
    { rule: { freq: "DAILY", interval: Number.NaN } },
    { rule: { freq: "WEEKLY", interval: 1, weekdays: [] } },
    { rule: { freq: "WEEKLY", interval: 1, weekdays: [1, 1] } },
    { rule: { freq: "YEARLY", interval: 1, month: 2, day: 30 } },
    { rule: daily, endDay: "2026-12-27" },
    { rule: daily, endDay: "" },
    { rule: daily, count: 0 },
    { rule: daily, count: 366 },
    { rule: daily, count: 2, endDay: "2027-01-01" },
  ])("refuses %j under recurrence", (recurrence) => {
    const parsed = createTaskSchema.safeParse({ ...task, recurrence });
    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues.every((i) => i.path[0] === "recurrence")).toBe(true);
  });

  it("accepts an end on the task's own day, and 29 February", () => {
    expect(createTaskSchema.safeParse({ ...task, recurrence: { rule: daily, endDay: MON } }).success).toBe(true);
    expect(recurrenceSchema.safeParse({ rule: { freq: "YEARLY", interval: 1, month: 2, day: 29 } }).success).toBe(true);
  });

  it("an update defaults to one task, and a scope alone is no change", () => {
    expect(updateTaskSchema.parse({ title: "x" }).scope).toBe("one");
    expect(updateTaskSchema.safeParse({ scope: "following" }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ recurrence: null }).success).toBe(true);
  });
});
