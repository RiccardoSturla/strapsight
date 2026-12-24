/** Milliseconds since 1970 of a local date, read as UTC so that no browser time zone interferes. */
export const DAY = 86_400_000;
export const toTime = (date: string) => Date.parse(`${date}T00:00Z`);

export const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10);

const two = (value: number) => String(value).padStart(2, "0");

/** Hours since midnight as a clock time. Negative hours belong to the evening before. */
export function clock(hours: number): string {
  const minutes = ((Math.round(hours * 60) % 1440) + 1440) % 1440;
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}

/** A length of time without its sign, such as "1 h 05 min". */
export function duration(hours: number): string {
  const minutes = Math.round(Math.abs(hours) * 60);
  const whole = Math.floor(minutes / 60);
  if (whole === 0) return `${minutes} min`;
  return minutes % 60 ? `${whole} h ${two(minutes % 60)} min` : `${whole} h`;
}

/** Years with their sign, such as "−1.3". */
export function years(value: number, digits = 1): string {
  const amount = Math.abs(value).toFixed(digits);
  if (Number(amount) === 0) return amount;
  return `${value < 0 ? "−" : "+"}${amount}`;
}

/** A difference in words, such as "20 min later". */
export function signed(hours: number, positive: string, negative: string): string {
  if (Math.round(hours * 60) === 0) return "0 min";
  return `${duration(hours)} ${hours > 0 ? positive : negative}`;
}

export function between(low: number, high: number, positive: string, negative: string): string {
  if (low > 0 && high > 0) return `Between ${duration(low)} and ${duration(high)}`;
  return `Between ${signed(low, positive, negative)} and ${signed(high, positive, negative)}`;
}

type DateStyle = "short" | "long" | "month" | "dayMonth" | "weekday" | "weekdayShort";
const STYLES: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  short: { day: "numeric", month: "short", year: "numeric" },
  long: { day: "numeric", month: "long", year: "numeric" },
  month: { month: "short" },
  dayMonth: { day: "numeric", month: "short" },
  weekday: { weekday: "long", day: "numeric", month: "long" },
  weekdayShort: { weekday: "short", day: "numeric", month: "short" },
};

export const formatDate = (time: number, style: DateStyle = "short") =>
  new Date(time).toLocaleDateString("en-GB", { timeZone: "UTC", ...STYLES[style] });

/** The first day of each month in a period, leaving out one too close to the end for a label. */
export function monthStarts(first: number, last: number): number[] {
  const months: number[] = [];
  const day = new Date(first);
  day.setUTCDate(1);
  for (;;) {
    day.setUTCMonth(day.getUTCMonth() + 1);
    if (day.getTime() > last - 9 * DAY) return months;
    months.push(day.getTime());
  }
}

/** At most `count` items, evenly spaced. */
export function thin<T>(items: T[], count: number): T[] {
  const step = Math.ceil(items.length / count);
  return items.filter((_, index) => index % step === 0);
}
