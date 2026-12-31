import { translator, type Language } from "@/lib/i18n";
export function parseTimestamp(text: string) {
  let ms: number;
  if (/^\d{10}(?:\d{3})?$/.test(text)) {
    ms = Number(text) * (text.length === 10 ? 1000 : 1);
    if (ms < 1e12 || ms > 4102444800000) return null;
  } else {
    const match =
      /^(\d{4})-(\d{2})-(\d{2})[T ]([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$/i.exec(
        text,
      );
    if (!match) return null;
    const date = new Date(text.slice(0, 10) + "T00:00:00Z");
    if (
      !Number.isFinite(+date) ||
      date.toISOString().slice(0, 10) !== text.slice(0, 10)
    )
      return null;
    ms = Date.parse(text.replace(" ", "T"));
    if (!Number.isFinite(ms)) return null;
  }
  return {
    ms,
    seconds: Math.floor(ms / 1000),
    iso: new Date(ms).toISOString(),
  };
}
export function relativeTime(
  ms: number,
  now = Date.now(),
  lang: Language = "en",
) {
  const diff = (ms - now) / 1000;
  if (Math.abs(diff) < 1) return translator(lang)("now", "现在", "現在");
  const units = [
    ["year", 31557600],
    ["month", 2629800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
    ["second", 1],
  ] as const;
  const [unit, n] = units.find(([, n]) => Math.abs(diff) >= n) ?? units[5];
  return new Intl.RelativeTimeFormat(lang).format(Math.round(diff / n), unit);
}
