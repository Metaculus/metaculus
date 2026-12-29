import {
  Duration,
  elapsedTime,
  getRelativeTimeUnit,
} from "@github/relative-time-element/duration";

// What <relative-time> (used by CPRevealTime) shows in its default "auto"
// format, for server-rendered images where the element can't run. Mirrors
// RelativeTimeElement.update(): relative within its 30-day threshold
// ("in 3 weeks"), otherwise "on Jan 1, 2027".
export function formatRelativeTime(
  date: Date,
  { locale = "en" }: { locale?: string } = {}
): string {
  const now = Date.now();
  const duration = elapsedTime(date, "second", now);
  if (Duration.compare(duration, "P30D") === 1) {
    const format = new Intl.RelativeTimeFormat(locale, {
      numeric: "auto",
      style: "long",
    });
    const [value, unit] = getRelativeTimeUnit(duration, {
      relativeTo: now,
      date,
    });
    if (unit === "second" && Math.abs(value) < 10) {
      return format.format(0, "second");
    }
    return format.format(value, unit);
  }
  const yearFormat = new Intl.DateTimeFormat(locale, { year: "numeric" });
  const sameYear = yearFormat.format(now) === yearFormat.format(date);
  const formatted = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
  }).format(date);
  return `on ${formatted}`;
}
