import { addDays, differenceInCalendarDays, endOfWeek, format, parseISO } from "date-fns";
import { dateLocale, getLang, tr, type Lang } from "./i18n";

export const todayISO = () => format(new Date(), "yyyy-MM-dd");
export const monthKey = (d: Date | string = new Date()) =>
  format(typeof d === "string" ? parseISO(d) : d, "yyyy-MM");

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const monthLabel = (key: string, l: Lang = getLang()) =>
  cap(format(parseISO(`${key}-01`), "LLLL yyyy", { locale: dateLocale(l) }));
export const shortMonth = (key: string, l: Lang = getLang()) =>
  cap(format(parseISO(`${key}-01`), "LLL", { locale: dateLocale(l) })).replace(".", "");

export type ChoreGroup = "Overdue" | "Today" | "This week" | "Later";
export function choreGroup(due: string, today = todayISO()): ChoreGroup {
  if (due < today) return "Overdue";
  if (due === today) return "Today";
  const weekEnd = format(endOfWeek(parseISO(today), { weekStartsOn: 1 }), "yyyy-MM-dd");
  return due <= weekEnd ? "This week" : "Later";
}

/** "Today", "Tomorrow", "Yesterday", "Friday" (this week), "Mon 14 Dec", or "14 Dec 2027" — in the app language. */
export function friendlyDate(day: string, today = todayISO(), l: Lang = getLang()): string {
  const d = parseISO(day);
  const locale = dateLocale(l);
  const diff = differenceInCalendarDays(d, parseISO(today));
  if (diff === 0) return tr(l, "Today");
  if (diff === 1) return tr(l, "Tomorrow");
  if (diff === -1) return tr(l, "Yesterday");
  if (diff > 1 && choreGroup(day, today) === "This week") return cap(format(d, "EEEE", { locale }));
  const sameYear = d.getFullYear() === parseISO(today).getFullYear();
  return cap(format(d, sameYear ? "EEE d MMM" : "d MMM yyyy", { locale }));
}

export const addDaysISO = (day: string, n: number) =>
  format(addDays(parseISO(day), n), "yyyy-MM-dd");

export const formatDay = (ms: number, pattern: string, l: Lang = getLang()) =>
  cap(format(ms, pattern, { locale: dateLocale(l) }));
