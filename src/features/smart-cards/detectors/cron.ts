import cronstrue from "cronstrue";
import "cronstrue/locales/zh_CN.js";
import "cronstrue/locales/zh_TW.js";

const names = [
  [],
  [],
  [],
  [
    "JAN",
    "FEB",
    "MAR",
    "APR",
    "MAY",
    "JUN",
    "JUL",
    "AUG",
    "SEP",
    "OCT",
    "NOV",
    "DEC",
  ],
  ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"],
];
const bounds = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7],
];

function field(raw: string, index: number) {
  const [min, max] = bounds[index];
  const values = new Set<number>();
  const text = raw.replace(/[A-Z]+/g, (key) => {
    const i = names[index].indexOf(key);
    return i < 0 ? "?" : String(i + min);
  });
  for (const term of text.split(",")) {
    const match = /^(\*|\d{1,2})(?:-(\d{1,2}))?(?:\/(\d{1,2}))?$/.exec(term);
    if (!match || (match[1] === "*" && match[2])) return null;
    const first = match[1] === "*" ? min : Number(match[1]);
    const last = match[2]
      ? Number(match[2])
      : match[1] === "*" || match[3]
        ? max
        : first;
    const step = Number(match[3] ?? 1);
    if (!step || first < min || last > max || first > last) return null;
    for (let i = first; i <= last; i += step)
      values.add(index === 4 && i === 7 ? 0 : i);
  }
  return values;
}

export function parseCron(input: string) {
  if (input.length > 256) return null;
  const raw = input.trim().toUpperCase().split(/\s+/);
  if (raw.length !== 5) return null;
  const [minute, hour, day, month, weekday] = raw.map(field);
  if (!minute || !hour || !day || !month || !weekday) return null;
  const expression = raw.join(" ");
  const eitherDay = !raw[2].startsWith("*") && !raw[4].startsWith("*");
  const describe = (locale: string) => {
    const options = { locale, use24HourTimeFormat: true };
    if (!eitherDay) return cronstrue.toString(expression, options);
    // POSIX cron matches either restricted day field. Explain them separately.
    const a = [...raw],
      b = [...raw];
    a[4] = "*";
    b[2] = "*";
    return (
      cronstrue.toString(a.join(" "), options) +
      (locale === "en" ? " OR " : " 或 ") +
      cronstrue.toString(b.join(" "), options)
    );
  };
  try {
    return {
      minute,
      hour,
      day,
      month,
      weekday,
      eitherDay,
      expression,
      en: describe("en"),
      zh: describe("zh_CN"),
      tw: describe("zh_TW"),
    };
  } catch {
    return null;
  }
}

type Schedule = NonNullable<ReturnType<typeof parseCron>>;
/** Skip non-matching calendar days, walk real local minutes on matching days (including DST folds). */
export function nextRuns(schedule: Schedule, from = new Date(), count = 5) {
  const { minute, hour, day, month, weekday, eitherDay } = schedule;
  const times: Date[] = [];
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const stop = date.getFullYear() + 40; // Five leap days even across a non-leap century.
  while (times.length < count && date.getFullYear() < stop) {
    const start = +date;
    const byDay = day.has(date.getDate()),
      byWeek = weekday.has(date.getDay());
    const matches =
      month.has(date.getMonth() + 1) &&
      (eitherDay ? byDay || byWeek : byDay && byWeek);
    date.setDate(date.getDate() + 1);
    date.setHours(0, 0, 0, 0);
    if (!matches) continue;
    for (
      let ms = Math.max(start, Math.floor(+from / 60000) * 60000 + 60000);
      ms < +date && times.length < count;
      ms += 60000
    ) {
      const t = new Date(ms);
      if (hour.has(t.getHours()) && minute.has(t.getMinutes())) times.push(t);
    }
  }
  return times;
}
