/**
 * Repeat rules (spec-8-5, AD-20): pure, on `YYYY-MM-DD` calendar dates. A rule
 * names its dates explicitly; `startDay` only sets the phase of the interval,
 * and is itself always an occurrence.
 */
import { z } from "zod";
import { DAY_MS } from "./time";

export const RECURRENCE_MAX_INTERVAL = 99;
export const RECURRENCE_MAX_COUNT = 365;

const INTERVAL_MESSAGE = `Repeat every 1 to ${RECURRENCE_MAX_INTERVAL}.`;
const COUNT_MESSAGE = `Enter 1 to ${RECURRENCE_MAX_COUNT} times.`;
const WEEKDAYS_MESSAGE = "Choose at least one weekday.";

const interval = z
  .number({ error: INTERVAL_MESSAGE })
  .int(INTERVAL_MESSAGE)
  .min(1, INTERVAL_MESSAGE)
  .max(RECURRENCE_MAX_INTERVAL, INTERVAL_MESSAGE);
/** 1 = Monday, 7 = Sunday. */
const weekday = z.number().int().min(1).max(7);
const dayOfMonth = z.number().int().min(1).max(31);

const monthlyOnSchema = z.union([
  z.object({ day: dayOfMonth }),
  /** The 1st to 4th of a weekday, or -1 for the last. */
  z.object({
    nth: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)]),
    weekday,
  }),
]);

export const recurrenceRuleSchema = z.discriminatedUnion("freq", [
  z.object({ freq: z.literal("DAILY"), interval }),
  z.object({
    freq: z.literal("WEEKLY"),
    interval,
    weekdays: z
      .array(weekday, { error: WEEKDAYS_MESSAGE })
      .min(1, WEEKDAYS_MESSAGE)
      .refine((days) => new Set(days).size === days.length, "Choose each weekday once."),
  }),
  z.object({ freq: z.literal("MONTHLY"), interval, on: monthlyOnSchema }),
  z
    .object({ freq: z.literal("YEARLY"), interval, month: z.number().int().min(1).max(12), day: dayOfMonth })
    // 2024 is a leap year, so 29 February is a date.
    .refine((r) => dayInMonth(2024 * 12 + r.month - 1, { day: r.day }) !== null, "Choose a real date."),
]);

export type MonthlyOn = z.infer<typeof monthlyOnSchema>;
export type RecurrenceRule = z.infer<typeof recurrenceRuleSchema>;

/** What the form sends: a rule that ends never, on `endDay`, or after `count` occurrences. */
export const recurrenceSchema = z
  .object({
    rule: recurrenceRuleSchema,
    endDay: z.iso.date("Choose an end date.").nullish(),
    count: z
      .number({ error: COUNT_MESSAGE })
      .int(COUNT_MESSAGE)
      .min(1, COUNT_MESSAGE)
      .max(RECURRENCE_MAX_COUNT, COUNT_MESSAGE)
      .nullish(),
  })
  .refine((r) => !r.endDay || !r.count, "Choose one way to end.");

export type RecurrenceInput = z.infer<typeof recurrenceSchema>;

export const RECURRENCE_END_MESSAGE = "The end date must be on or after the task's day.";

const toMs = (day: string) => Date.parse(`${day}T00:00:00.000Z`);
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const LAST_DAY = toMs("9999-12-31");

const weekdayOf = (ms: number) => ((new Date(ms).getUTCDay() + 6) % 7) + 1;

/** The matching date of a month (counted in months from year 0), or null when it has none. */
function dayInMonth(month: number, on: MonthlyOn): number | null {
  const year = Math.floor(month / 12);
  const m = month % 12;
  const length = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
  let day: number;
  if ("day" in on) day = on.day;
  else if (on.nth === -1) day = length - ((weekdayOf(Date.UTC(year, m, length)) - on.weekday + 7) % 7);
  else day = 1 + ((on.weekday - weekdayOf(Date.UTC(year, m, 1)) + 7) % 7) + (on.nth - 1) * 7;
  return day <= length ? Date.UTC(year, m, day) : null;
}

/** The running number of the day, Monday-to-Sunday week, month or year that holds `ms`. */
function periodOf(rule: RecurrenceRule, ms: number): number {
  const date = new Date(ms);
  switch (rule.freq) {
    case "DAILY":
      return ms / DAY_MS;
    case "WEEKLY":
      // 1970-01-01 was a Thursday, three days after its Monday.
      return Math.floor((ms / DAY_MS + 3) / 7);
    case "MONTHLY":
      return date.getUTCFullYear() * 12 + date.getUTCMonth();
    case "YEARLY":
      return date.getUTCFullYear();
  }
}

/** The dates the rule names in one period, in order. */
function datesIn(rule: RecurrenceRule, period: number): number[] {
  switch (rule.freq) {
    case "DAILY":
      return [period * DAY_MS];
    case "WEEKLY":
      return [...rule.weekdays].sort().map((w) => (period * 7 - 3 + w - 1) * DAY_MS);
    case "MONTHLY":
      return [dayInMonth(period, rule.on)].filter((d) => d !== null);
    case "YEARLY":
      return [dayInMonth(period * 12 + rule.month - 1, { day: rule.day })].filter((d) => d !== null);
  }
}

export function occursOn(
  rule: RecurrenceRule,
  startDay: string,
  endDay: string | null,
  day: string
): boolean {
  if (day < startDay || (endDay !== null && day > endDay)) return false;
  if (day === startDay) return true;
  const period = periodOf(rule, toMs(day));
  return (
    (period - periodOf(rule, toMs(startDay))) % rule.interval === 0 &&
    datesIn(rule, period).includes(toMs(day))
  );
}

/** The day of the `count`-th occurrence, `startDay` being the first. */
export function endDayAfter(rule: RecurrenceRule, startDay: string, count: number): string {
  const start = toMs(startDay);
  const first = periodOf(rule, start);
  let last = start;
  let left = count - 1;
  // Bounded: a rule can name no date at all (29 February every 4 years from an odd year).
  for (let i = 0; left > 0 && i < 10_000; i += 1) {
    for (const ms of datesIn(rule, first + i * rule.interval)) {
      if (ms <= start || left === 0) continue;
      if (ms > LAST_DAY) return toDay(last);
      last = ms;
      left -= 1;
    }
  }
  return toDay(last);
}

/** The last day a series starting on `startDay` may fill, or null for no end. */
export function recurrenceEndDay(input: RecurrenceInput, startDay: string): string | null {
  return input.count ? endDayAfter(input.rule, startDay, input.count) : (input.endDay ?? null);
}

export const WEEKDAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;
const NTH_NAMES = { 1: "first", 2: "second", 3: "third", 4: "fourth", [-1]: "last" } as const;

const listOf = (words: string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

const dayMonth = (month: number, day: number) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2024, month - 1, day))
  );

/** "day 28" or "the fourth Monday". */
export function monthlyOnLabel(on: MonthlyOn): string {
  return "day" in on ? `day ${on.day}` : `the ${NTH_NAMES[on.nth]} ${WEEKDAY_NAMES[on.weekday - 1]}`;
}

function ruleLabel(rule: RecurrenceRule): string {
  const n = rule.interval;
  switch (rule.freq) {
    case "DAILY":
      return n === 1 ? "Daily" : `Every ${n} days`;
    case "WEEKLY": {
      const days = [...rule.weekdays].sort();
      if (n === 1 && days.join() === "1,2,3,4,5") return "Every weekday (Monday to Friday)";
      return `${n === 1 ? "Weekly" : `Every ${n} weeks`} on ${listOf(days.map((d) => WEEKDAY_NAMES[d - 1]!))}`;
    }
    case "MONTHLY":
      return `${n === 1 ? "Monthly" : `Every ${n} months`} on ${monthlyOnLabel(rule.on)}`;
    case "YEARLY":
      return `${n === 1 ? "Annually" : `Every ${n} years`} on ${dayMonth(rule.month, rule.day)}`;
  }
}

/** "Every 2 weeks on Monday and Wednesday, until 20 January 2027". Two rules read alike only when they are equal. */
export function recurrenceLabel(rule: RecurrenceRule, endDay: string | null = null): string {
  if (endDay === null) return ruleLabel(rule);
  const end = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(toMs(endDay));
  return `${ruleLabel(rule)}, until ${end}`;
}

/** The ways a monthly rule can name `day`: its date, its nth weekday (to the 4th), the last weekday. */
export function monthlyChoices(day: string): MonthlyOn[] {
  const ms = toMs(day);
  const date = new Date(ms).getUTCDate();
  const nth = Math.ceil(date / 7);
  const choices: MonthlyOn[] = [{ day: date }];
  if (nth <= 4) choices.push({ nth: nth as 1 | 2 | 3 | 4, weekday: weekdayOf(ms) });
  if (new Date(ms + 7 * DAY_MS).getUTCMonth() !== new Date(ms).getUTCMonth()) {
    choices.push({ nth: -1, weekday: weekdayOf(ms) });
  }
  return choices;
}

export type RecurrencePresetKey =
  | "daily"
  | "weekly"
  | "monthly-nth"
  | "monthly-last"
  | "yearly"
  | "weekdays";

export interface RecurrencePreset {
  key: RecurrencePresetKey;
  label: string;
  rule: RecurrenceRule;
}

/** The Repeat field's ready-made choices, named after `day`. */
export function recurrencePresets(day: string): RecurrencePreset[] {
  const date = new Date(toMs(day));
  const rules: [RecurrencePresetKey, RecurrenceRule][] = [
    ["daily", { freq: "DAILY", interval: 1 }],
    ["weekly", { freq: "WEEKLY", interval: 1, weekdays: [weekdayOf(date.getTime())] }],
    ...monthlyChoices(day)
      .filter((on) => "nth" in on)
      .map((on): [RecurrencePresetKey, RecurrenceRule] => [
        on.nth === -1 ? "monthly-last" : "monthly-nth",
        { freq: "MONTHLY", interval: 1, on },
      ]),
    ["yearly", { freq: "YEARLY", interval: 1, month: date.getUTCMonth() + 1, day: date.getUTCDate() }],
    ["weekdays", { freq: "WEEKLY", interval: 1, weekdays: [1, 2, 3, 4, 5] }],
  ];
  return rules.map(([key, rule]) => ({ key, label: ruleLabel(rule), rule }));
}

/** A chosen preset on another day. A day that is not the last (or is a fifth) weekday takes the other monthly one. */
export function recurrencePreset(key: RecurrencePresetKey, day: string): RecurrencePreset {
  const presets = recurrencePresets(day);
  return presets.find((p) => p.key === key) ?? presets.find((p) => p.key.startsWith("monthly"))!;
}
