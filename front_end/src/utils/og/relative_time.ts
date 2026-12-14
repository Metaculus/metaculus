// What <relative-time> (@github/relative-time-element, used by CPRevealTime)
// shows in its default "auto" format, for server-rendered images: relative
// within 30 days ("in 3 weeks"), otherwise "on Jan 1, 2027". Ported from its
// duration.js, which the package doesn't export.

const UNITS = ["year", "month", "week", "day", "hour", "minute", "second"];

type Duration = {
  years: number;
  months: number;
  weeks: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  sign: number;
};

function elapsedTime(date: Date, now: number): Duration {
  const delta = date.getTime() - now;
  const sign = Math.sign(delta);
  const sec = Math.floor(Math.abs(delta) / 1000);
  const min = Math.floor(sec / 60);
  const hr = Math.floor(min / 60);
  const day = Math.floor(hr / 24);
  const month = Math.floor(day / 30);
  const year = Math.floor(month / 12);
  return {
    years: year,
    months: month - year * 12,
    weeks: 0,
    days: day - month * 30,
    hours: hr - day * 24,
    minutes: min - hr * 60,
    seconds: sec - min * 60,
    sign,
  };
}

// The span `d` covers when added to `now` in UTC calendar units.
function appliedSpan(d: Duration, now: number): number {
  const r = new Date(now);
  const s = d.sign;
  if (s < 0) {
    r.setUTCSeconds(r.getUTCSeconds() - d.seconds);
    r.setUTCMinutes(r.getUTCMinutes() - d.minutes);
    r.setUTCHours(r.getUTCHours() - d.hours);
    r.setUTCDate(r.getUTCDate() - d.weeks * 7 - d.days);
    r.setUTCMonth(r.getUTCMonth() - d.months);
    r.setUTCFullYear(r.getUTCFullYear() - d.years);
  } else {
    r.setUTCFullYear(r.getUTCFullYear() + d.years);
    r.setUTCMonth(r.getUTCMonth() + d.months);
    r.setUTCDate(r.getUTCDate() + d.weeks * 7 + d.days);
    r.setUTCHours(r.getUTCHours() + d.hours);
    r.setUTCMinutes(r.getUTCMinutes() + d.minutes);
    r.setUTCSeconds(r.getUTCSeconds() + d.seconds);
  }
  return Math.abs(r.getTime() - now);
}

// roundToSingleUnit + getRelativeTimeUnit, on absolute values.
function largestUnit(d: Duration, now: number): [number, string] {
  let { years, months, weeks, days, hours, minutes, seconds } = d;
  const { sign } = d;
  if (seconds >= 55) minutes += Math.round(seconds / 60);
  if (minutes || hours || days || weeks || months || years) seconds = 0;
  if (minutes >= 55) hours += Math.round(minutes / 60);
  if (hours || days || weeks || months || years) minutes = 0;
  if (days && hours >= 12) days += Math.round(hours / 24);
  if (!days && hours >= 21) days += Math.round(hours / 24);
  if (days || weeks || months || years) hours = 0;

  const relativeTo = new Date(now);
  const currentYear = relativeTo.getFullYear();
  const currentMonth = relativeTo.getMonth();
  const currentDate = relativeTo.getDate();
  if (days >= 27 || years + months + days) {
    const newMonthDate = new Date(relativeTo);
    newMonthDate.setDate(1);
    newMonthDate.setMonth(currentMonth + months * sign + 1);
    newMonthDate.setDate(0);
    const monthDateCorrection = Math.max(
      0,
      currentDate - newMonthDate.getDate()
    );
    const newDate = new Date(relativeTo);
    newDate.setFullYear(currentYear + years * sign);
    newDate.setDate(currentDate - monthDateCorrection);
    newDate.setMonth(currentMonth + months * sign);
    newDate.setDate(currentDate - monthDateCorrection + days * sign);
    const yearDiff = newDate.getFullYear() - relativeTo.getFullYear();
    const monthDiff = newDate.getMonth() - relativeTo.getMonth();
    const daysDiff =
      Math.abs(Math.round((Number(newDate) - Number(relativeTo)) / 86400000)) +
      monthDateCorrection;
    const monthsDiff = Math.abs(yearDiff * 12 + monthDiff);
    if (daysDiff < 27) {
      if (days >= 6) {
        weeks += Math.round(days / 7);
        days = 0;
      } else {
        days = daysDiff;
      }
      months = years = 0;
    } else if (monthsDiff <= 11) {
      months = monthsDiff;
      years = 0;
    } else {
      months = 0;
      years = yearDiff * sign;
    }
    if (months || years) days = 0;
  }
  if (years) months = 0;
  if (weeks >= 4) months += Math.round(weeks / 4);
  if (months || years) weeks = 0;
  if (days && weeks && !months && !years) {
    weeks += Math.round(days / 7);
    days = 0;
  }

  const values = [years, months, weeks, days, hours, minutes, seconds];
  const index = values.findIndex((v) => v !== 0);
  if (index === -1) return [0, "second"];
  return [(values[index] ?? 0) * sign, UNITS[index] ?? "second"];
}

export function formatRelativeTime(
  date: Date,
  { now = Date.now(), locale = "en" }: { now?: number; locale?: string } = {}
): string {
  const duration = elapsedTime(date, now);
  if (appliedSpan(duration, now) < 30 * 86400000) {
    const format = new Intl.RelativeTimeFormat(locale, {
      numeric: "auto",
      style: "long",
    });
    const [value, unit] = largestUnit(duration, now);
    if (unit === "second" && value < 10) return format.format(0, "second");
    return format.format(value, unit as Intl.RelativeTimeFormatUnit);
  }
  const sameYear = new Date(now).getUTCFullYear() === date.getUTCFullYear();
  const formatted = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
  }).format(date);
  return `on ${formatted}`;
}
