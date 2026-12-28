import {
  WEEKDAY_NAMES,
  monthlyChoices,
  monthlyOnLabel,
  recurrenceLabel,
  recurrencePreset,
  recurrencePresets,
  type MonthlyOn,
  type RecurrenceInput,
  type RecurrencePresetKey,
  type RecurrenceRule,
  type TaskScope,
  type TaskSummary,
} from "@training-sanctum/domain";
import { inputClass, labelClass } from "@/app/components/ui";

type Freq = RecurrenceRule["freq"];

const UNITS: Record<Freq, string> = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" };

/** The Custom fields as typed; only the part of the chosen `freq` is sent. */
interface CustomRepeat {
  freq: Freq;
  interval: string;
  weekdays: number[];
  on: MonthlyOn;
  yearly: { month: number; day: number };
  ends: "never" | "on" | "after";
  endDay: string;
  count: string;
}

export interface RepeatValue {
  choice: "none" | RecurrencePresetKey | "custom";
  custom: CustomRepeat;
}

/** The weekday, date of the month and date of the year that name `day`. */
function datesOf(day: string): Pick<CustomRepeat, "weekdays" | "on" | "yearly"> {
  const [, month, date] = day.split("-").map(Number);
  const { rule } = recurrencePreset("weekly", day);
  return {
    weekdays: rule.freq === "WEEKLY" ? rule.weekdays : [],
    on: monthlyChoices(day)[0]!,
    yearly: { month: month!, day: date! },
  };
}

function customFrom(rule: RecurrenceRule, endDay: string | null, day: string): CustomRepeat {
  return {
    ...datesOf(day),
    ...(rule.freq === "WEEKLY" ? { weekdays: rule.weekdays } : {}),
    ...(rule.freq === "MONTHLY" ? { on: rule.on } : {}),
    ...(rule.freq === "YEARLY" ? { yearly: { month: rule.month, day: rule.day } } : {}),
    freq: rule.freq,
    interval: String(rule.interval),
    ends: endDay ? "on" : "never",
    endDay: endDay ?? "",
    count: "10",
  };
}

/** The field for a Task on `day`: its preset when one says the same, otherwise Custom. */
export function repeatFrom(recurrence: TaskSummary["recurrence"], day: string): RepeatValue {
  if (!recurrence) return { choice: "none", custom: customFrom(recurrencePreset("weekly", day).rule, null, day) };
  const { rule, endDay } = recurrence;
  const label = recurrenceLabel(rule, endDay);
  return {
    choice: recurrencePresets(day).find((p) => p.label === label)?.key ?? "custom",
    custom: customFrom(rule, endDay, day),
  };
}

const number = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

/** What to send for the field when the Task is on `day`; unchecked, the schema reports what is wrong. */
export function toRecurrence({ choice, custom }: RepeatValue, day: string): RecurrenceInput | null {
  if (choice === "none") return null;
  if (choice !== "custom") return { rule: recurrencePreset(choice, day).rule };
  const interval = number(custom.interval);
  const rule: RecurrenceRule =
    custom.freq === "DAILY"
      ? { freq: "DAILY", interval }
      : custom.freq === "WEEKLY"
        ? { freq: "WEEKLY", interval, weekdays: custom.weekdays }
        : custom.freq === "MONTHLY"
          ? { freq: "MONTHLY", interval, on: custom.on }
          : { freq: "YEARLY", interval, ...custom.yearly };
  return {
    rule,
    ...(custom.ends === "on" ? { endDay: custom.endDay } : {}),
    ...(custom.ends === "after" ? { count: number(custom.count) } : {}),
  };
}

/** Repeat select, named after `day`, with the Custom fields opening in place (EXPERIENCE.md). */
export function RepeatField({
  value,
  onChange,
  day,
  errorId,
}: {
  value: RepeatValue;
  onChange: (value: RepeatValue) => void;
  /** A real date: the presets are named after it. */
  day: string;
  /** Set while the caller shows an error for the field. */
  errorId: string | undefined;
}) {
  const { choice, custom } = value;
  const presets = recurrencePresets(day);
  const shown = choice === "none" || choice === "custom" ? choice : recurrencePreset(choice, day).key;
  const set = (patch: Partial<CustomRepeat>) => onChange({ ...value, custom: { ...custom, ...patch } });

  return (
    <>
      <label htmlFor="task-recurrence" className={labelClass}>
        Repeat
      </label>
      <select
        id="task-recurrence"
        value={shown}
        onChange={(event) => {
          const next = event.target.value as RepeatValue["choice"];
          // Custom opens on the rule chosen before it, or on this weekday.
          const from = presets.find((p) => p.key === shown) ?? recurrencePreset("weekly", day);
          onChange({ choice: next, custom: next === "custom" ? customFrom(from.rule, null, day) : custom });
        }}
        aria-describedby={errorId}
        className={inputClass}
      >
        <option value="none">Does not repeat</option>
        {presets.map((p) => (
          <option key={p.key} value={p.key}>
            {p.label}
          </option>
        ))}
        <option value="custom">Custom…</option>
      </select>
      {choice === "custom" ? (
        <CustomFields custom={custom} day={day} set={set} errorId={errorId} />
      ) : null}
    </>
  );
}

function CustomFields({
  custom,
  day,
  set,
  errorId,
}: {
  custom: CustomRepeat;
  day: string;
  set: (patch: Partial<CustomRepeat>) => void;
  errorId: string | undefined;
}) {
  return (
    <fieldset
      aria-describedby={errorId}
      className={`flex min-w-0 flex-col gap-4 rounded-md border p-4 ${errorId ? "border-error" : "border-divider"}`}
    >
      <legend className="sr-only">Custom repeat</legend>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="repeat-interval" className={labelClass}>
            Every
          </label>
          <input
            id="repeat-interval"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={custom.interval}
            onChange={(event) => set({ interval: event.target.value })}
            className={`${inputClass} font-mono`}
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="repeat-unit" className={labelClass}>
            Unit
          </label>
          <select
            id="repeat-unit"
            value={custom.freq}
            onChange={(event) => set({ freq: event.target.value as Freq, ...datesOf(day) })}
            className={inputClass}
          >
            {Object.entries(UNITS).map(([freq, name]) => (
              <option key={freq} value={freq}>
                {custom.interval.trim() === "1" ? name : `${name}s`}
              </option>
            ))}
          </select>
        </div>
      </div>

      {custom.freq === "WEEKLY" ? (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className={labelClass}>On</legend>
          <div className="mt-2 grid max-w-76 grid-cols-7 gap-1">
            {WEEKDAY_NAMES.map((name, i) => {
              const checked = custom.weekdays.includes(i + 1);
              return (
                <label key={name} className="relative">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      set({
                        weekdays: checked
                          ? custom.weekdays.filter((d) => d !== i + 1)
                          : [...custom.weekdays, i + 1].sort(),
                      })
                    }
                    aria-label={name}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`flex aspect-square cursor-pointer items-center justify-center rounded-full text-caption transition-state hover:border-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent ${
                      checked
                        ? "border-2 border-foreground bg-elevated font-semibold text-foreground"
                        : "border border-border text-foreground-secondary"
                    }`}
                  >
                    {name.slice(0, 3)}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : custom.freq === "DAILY" ? null : (
        <OnDate custom={custom} day={day} set={set} />
      )}

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="repeat-ends" className={labelClass}>
            Ends
          </label>
          <select
            id="repeat-ends"
            value={custom.ends}
            onChange={(event) => set({ ends: event.target.value as CustomRepeat["ends"] })}
            className={inputClass}
          >
            <option value="never">Never</option>
            <option value="on">On a date</option>
            <option value="after">After</option>
          </select>
        </div>
        {custom.ends === "on" ? (
          <div className="flex flex-col gap-2">
            <label htmlFor="repeat-end-day" className={labelClass}>
              End date
            </label>
            <input
              id="repeat-end-day"
              type="date"
              min={day}
              value={custom.endDay}
              onChange={(event) => set({ endDay: event.target.value })}
              className={inputClass}
            />
          </div>
        ) : custom.ends === "after" ? (
          <div className="flex flex-col gap-2">
            <label htmlFor="repeat-count" className={labelClass}>
              Times
            </label>
            <input
              id="repeat-count"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={custom.count}
              onChange={(event) => set({ count: event.target.value })}
              className={`${inputClass} font-mono`}
            />
          </div>
        ) : null}
      </div>
    </fieldset>
  );
}

/** Which date of the month or year: the ones that name the Task's day, plus the one already set. */
function OnDate({
  custom,
  day,
  set,
}: {
  custom: CustomRepeat;
  day: string;
  set: (patch: Partial<CustomRepeat>) => void;
}) {
  const options =
    custom.freq === "MONTHLY"
      ? [...monthlyChoices(day), custom.on].map((on) => ({ label: monthlyOnLabel(on), patch: { on } }))
      : [datesOf(day).yearly, custom.yearly].map((yearly) => ({
          label: recurrenceLabel({ freq: "YEARLY", interval: 1, ...yearly }).replace("Annually on ", ""),
          patch: { yearly },
        }));
  const unique = options.filter((o, i) => options.findIndex((x) => x.label === o.label) === i);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="repeat-on" className={labelClass}>
        On
      </label>
      <select
        id="repeat-on"
        value={options.at(-1)!.label}
        onChange={(event) => set(unique.find((o) => o.label === event.target.value)!.patch)}
        className={inputClass}
      >
        {unique.map((o) => (
          <option key={o.label} value={o.label}>
            {o.label.charAt(0).toUpperCase() + o.label.slice(1)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The one question asked before an edit or delete of an occurrence: how far it reaches. */
export function ScopeField({
  legend,
  value,
  onChange,
  autoFocus = false,
}: {
  legend: string;
  value: TaskScope;
  onChange: (scope: TaskScope) => void;
  autoFocus?: boolean;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className={labelClass}>{legend}</legend>
      {(
        [
          ["one", "This task"],
          ["following", "This and following tasks"],
        ] as const
      ).map(([scope, label]) => (
        <label key={scope} className="flex cursor-pointer items-center gap-3 text-body text-foreground first-of-type:mt-3">
          <input
            type="radio"
            name="task-scope"
            value={scope}
            checked={value === scope}
            autoFocus={autoFocus && value === scope}
            onChange={() => onChange(scope)}
            // Drawn from tokens: the native unchecked radio is a white disc in dark and reads as picked.
            className="size-5 shrink-0 cursor-pointer appearance-none rounded-full border border-border bg-background checked:border-6 checked:border-foreground focus-ring"
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

/** What a change that reaches the following tasks does to them. */
export function FollowingNote({ verb }: { verb: "replaced" | "removed" }) {
  return (
    <p className="text-caption text-foreground-secondary">
      Later open tasks will be {verb}. Done tasks and tasks with logged time stay.
    </p>
  );
}

/** The sign of a repeating Task; the rule is its tooltip and its text for screen readers. */
export function RepeatIcon({ recurrence }: { recurrence: NonNullable<TaskSummary["recurrence"]> }) {
  const label = recurrenceLabel(recurrence.rule, recurrence.endDay);
  return (
    <span title={label} className="inline-flex shrink-0 translate-y-0.5">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17 2l4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3" />
      </svg>
      <span className="sr-only">Repeats: {label}</span>
    </span>
  );
}
