/**
 * How the app's data maps onto tabs of the Google Sheet. Each tab has a header row;
 * columns are matched by header name, so people can reorder columns or add their own
 * (extra columns are left alone). Amounts are written in lei so the sheet is readable.
 */
import {
  CATEGORIES,
  type Category,
  type Chore,
  type Data,
  type Expense,
  type Grocery,
  type Member,
  type Settlement,
  type Split,
} from "./model";
import type { Repeat } from "./recurrence";

export type Cell = string | number | boolean;

export const TABLES = {
  members: { tab: "Members", key: "email", headers: ["email", "name", "joinedAt"] },
  groceries: {
    tab: "Groceries",
    key: "id",
    headers: ["id", "name", "quantity", "done", "createdAt"],
  },
  chores: {
    tab: "Chores",
    key: "id",
    headers: ["id", "title", "assignee", "dueDate", "repeat", "anchorDay", "doneAt", "doneBy"],
  },
  expenses: {
    tab: "Expenses",
    key: "id",
    headers: [
      "id",
      "date",
      "description",
      "category",
      "amount",
      "paidBy",
      "split",
      "private",
      "createdAt",
    ],
  },
  settlements: {
    tab: "Settlements",
    key: "id",
    headers: ["id", "month", "settledAt", "settledBy", "amount", "from", "to"],
  },
  settings: { tab: "Settings", key: "key", headers: ["key", "value"] },
} as const;

export type TableName = keyof typeof TABLES;
type Field = (typeof TABLES)[TableName]["headers"][number];
/** One sheet row by column name. Known columns are typed; unknown (user-added) ones are allowed too. */
export type Row = { [K in Field]?: Cell } & { [k: string]: Cell | undefined };

// ---------- cell helpers ----------
const str = (v: Cell | undefined) => (v === undefined || v === null ? "" : String(v).trim());
const bool = (v: Cell | undefined) => v === true || /^(true|yes|da|ja|igen|1|x)$/i.test(str(v));
const num = (v: Cell | undefined) => {
  if (typeof v === "number") return v;
  const n = Number(str(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
/** Timestamps are stored as readable ISO text; empty means "not set". */
const time = (v: Cell | undefined): number | null => {
  const s = str(v);
  if (!s) return null;
  const t = Date.parse(s.includes("T") || s.length <= 10 ? s : s.replace(" ", "T"));
  return Number.isFinite(t) ? t : null;
};
const isoTime = (ms: number | null) => (ms ? new Date(ms).toISOString() : "");
/** Accepts 2026-12-02, 02.12.2026 (day first) and 12/2/2026 (Google's US default, month first). */
export function day(v: Cell | undefined): string {
  const s = str(v);
  const pad = (x: string) => x.padStart(2, "0");
  const dot = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  if (dot) return `${dot[3]}-${pad(dot[2]!)}-${pad(dot[1]!)}`;
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (slash) return `${slash[3]}-${pad(slash[1]!)}-${pad(slash[2]!)}`;
  return s.slice(0, 10);
}
const leiToBani = (v: Cell | undefined) => Math.round(num(v) * 100);
const baniToLei = (b: number) => Math.round(b) / 100;
const REPEATS: Repeat[] = ["none", "daily", "weekly", "monthly"];

// ---------- rows -> objects ----------
export const fromRow = {
  members: (r: Row): Member | null =>
    str(r.email)
      ? {
          email: str(r.email).toLowerCase(),
          name: str(r.name) || str(r.email).split("@")[0]!,
          joinedAt: time(r.joinedAt) ?? 0,
        }
      : null,
  groceries: (r: Row): Grocery | null =>
    str(r.id) && str(r.name)
      ? {
          id: str(r.id),
          name: str(r.name),
          quantity: str(r.quantity),
          done: bool(r.done),
          createdAt: time(r.createdAt) ?? 0,
        }
      : null,
  chores: (r: Row): Chore | null => {
    if (!str(r.id) || !str(r.title)) return null;
    const repeat = REPEATS.includes(str(r.repeat) as Repeat) ? (str(r.repeat) as Repeat) : "none";
    const anchor = num(r.anchorDay);
    return {
      id: str(r.id),
      title: str(r.title),
      assigneeId: str(r.assignee).toLowerCase() || null,
      dueDate: day(r.dueDate),
      repeat,
      ...(anchor ? { anchorDay: anchor } : {}),
      doneAt: time(r.doneAt),
      doneBy: str(r.doneBy).toLowerCase() || null,
    };
  },
  expenses: (r: Row): Expense | null => {
    const amountBani = leiToBani(r.amount);
    if (!str(r.id) || amountBani <= 0) return null;
    const category = (CATEGORIES as readonly string[]).includes(str(r.category))
      ? (str(r.category) as Category)
      : "Other";
    const split: Split = str(r.split) === "personal" ? "personal" : "shared";
    return {
      id: str(r.id),
      date: day(r.date),
      description: str(r.description),
      category,
      amountBani,
      paidBy: str(r.paidBy).toLowerCase(),
      split,
      private: split === "personal" && bool(r.private),
      createdAt: time(r.createdAt) ?? 0,
    };
  },
  settlements: (r: Row): Settlement | null =>
    str(r.id) && str(r.month)
      ? {
          id: str(r.id),
          month: str(r.month).slice(0, 7),
          settledAt: time(r.settledAt) ?? 0,
          settledBy: str(r.settledBy).toLowerCase(),
          amountBani: leiToBani(r.amount),
          fromId: str(r.from).toLowerCase() || null,
          toId: str(r.to).toLowerCase() || null,
        }
      : null,
};

// ---------- objects -> rows ----------
export const toRow = {
  members: (m: Member): Row => ({ email: m.email, name: m.name, joinedAt: isoTime(m.joinedAt) }),
  groceries: (g: Grocery): Row => ({
    id: g.id,
    name: g.name,
    quantity: g.quantity,
    done: g.done,
    createdAt: isoTime(g.createdAt),
  }),
  chores: (c: Chore): Row => ({
    id: c.id,
    title: c.title,
    assignee: c.assigneeId ?? "",
    dueDate: c.dueDate,
    repeat: c.repeat,
    anchorDay: c.anchorDay ?? "",
    doneAt: isoTime(c.doneAt),
    doneBy: c.doneBy ?? "",
  }),
  expenses: (e: Expense): Row => ({
    id: e.id,
    date: e.date,
    description: e.description,
    category: e.category,
    amount: baniToLei(e.amountBani),
    paidBy: e.paidBy,
    split: e.split,
    private: e.private,
    createdAt: isoTime(e.createdAt),
  }),
  settlements: (s: Settlement): Row => ({
    id: s.id,
    month: s.month,
    settledAt: isoTime(s.settledAt),
    settledBy: s.settledBy,
    amount: baniToLei(s.amountBani),
    from: s.fromId ?? "",
    to: s.toId ?? "",
  }),
};

/** Turns a tab's raw values (first row = headers) into objects. */
export function parseTab(values: Cell[][] | undefined): Row[] {
  if (!values || values.length === 0) return [];
  const headers = values[0]!.map((h) => str(h));
  return values
    .slice(1)
    .map((cells) => Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ""])));
}

/** Lays a row out in the sheet's own column order, keeping values in columns we don't know. */
export function layoutRow(headers: string[], row: Row, existing: Cell[] = []): Cell[] {
  return headers.map((h, i) => (h in row ? (row[h] ?? "") : (existing[i] ?? "")));
}

/** Builds app data from all tabs. */
export function parseAll(tabs: Partial<Record<TableName, Cell[][]>>): Data {
  const rows = <T>(t: TableName, f: (r: Row) => T | null) =>
    parseTab(tabs[t])
      .map(f)
      .filter((x): x is T => x !== null);
  const settings = Object.fromEntries(
    parseTab(tabs.settings).map((r) => [str(r.key), str(r.value)]),
  );
  return {
    householdName: settings["householdName"] ?? "",
    members: rows("members", fromRow.members),
    groceries: rows("groceries", fromRow.groceries),
    chores: rows("chores", fromRow.chores),
    expenses: rows("expenses", fromRow.expenses),
    settlements: rows("settlements", fromRow.settlements),
  };
}
