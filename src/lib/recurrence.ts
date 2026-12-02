import {
  addDays,
  addWeeks,
  format,
  getDaysInMonth,
  parseISO,
  startOfMonth,
  addMonths,
} from "date-fns";

export type Repeat = "none" | "daily" | "weekly" | "monthly";

export const REPEAT_LABEL: Record<Repeat, string> = {
  none: "Once",
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
};

const iso = (d: Date) => format(d, "yyyy-MM-dd");

/** Same day-of-month next month; short months clamp (31 -> 28/29/30) without drifting later on. */
function nextMonthly(date: string, anchorDay: number): string {
  const first = addMonths(startOfMonth(parseISO(date)), 1);
  const day = Math.min(anchorDay, getDaysInMonth(first));
  return iso(new Date(first.getFullYear(), first.getMonth(), day));
}

function step(date: string, repeat: Exclude<Repeat, "none">, anchorDay: number): string {
  const d = parseISO(date);
  if (repeat === "daily") return iso(addDays(d, 1));
  if (repeat === "weekly") return iso(addWeeks(d, 1));
  return nextMonthly(date, anchorDay);
}

/**
 * Next due date (yyyy-MM-dd) for a repeating chore, or null when it does not repeat.
 *
 * - Monthly repeats keep their original day (`anchorDay`, default: the due date's day),
 *   so Jan 31 -> Feb 28 -> Mar 31 instead of drifting to the 28th forever.
 * - When `today` is given, missed occurrences are skipped: a chore finished late comes
 *   back on its next regular day after today, not already overdue.
 */
export function getNextDueDate(
  dueDate: string,
  repeat: Repeat,
  opts: { today?: string; anchorDay?: number } = {},
): string | null {
  if (repeat === "none") return null;
  const anchor = opts.anchorDay ?? parseISO(dueDate).getDate();
  let next = step(dueDate, repeat, anchor);
  if (opts.today) {
    // Bounded loop: at most a few hundred steps even for a daily chore left for a year.
    for (let i = 0; next <= opts.today && i < 1000; i++) next = step(next, repeat, anchor);
  }
  return next;
}
