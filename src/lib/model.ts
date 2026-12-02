import type { Repeat } from "./recurrence";

/** People are identified by their Google email, which is also what the sheet shows. */
export interface Member {
  email: string;
  name: string;
  joinedAt: number;
}

export interface Grocery {
  id: string;
  name: string;
  quantity: string;
  done: boolean;
  createdAt: number;
}

export interface Chore {
  id: string;
  title: string;
  /** Email of who does it, or null for "either of us". */
  assigneeId: string | null;
  dueDate: string;
  repeat: Repeat;
  /** Day of month a monthly chore sticks to (so Jan 31 -> Feb 28 -> Mar 31). */
  anchorDay?: number;
  doneAt: number | null;
  doneBy: string | null;
}

export const CATEGORIES = ["Groceries", "Home", "Bills", "Going out", "Travel", "Other"] as const;
export type Category = (typeof CATEGORIES)[number];

/** shared = split 50/50; personal = only the payer's, not in the balance. */
export type Split = "shared" | "personal";

export interface Expense {
  id: string;
  amountBani: number;
  description: string;
  category: Category;
  paidBy: string;
  date: string;
  createdAt: number;
  split: Split;
  /** Only for personal expenses: hidden from the partner in the app. */
  private: boolean;
}

export interface Settlement {
  id: string;
  month: string;
  settledAt: number;
  settledBy: string;
  amountBani: number;
  fromId: string | null;
  toId: string | null;
}

export interface Data {
  householdName: string;
  members: Member[];
  groceries: Grocery[];
  chores: Chore[];
  expenses: Expense[];
  settlements: Settlement[];
}

export const emptyData = (): Data => ({
  householdName: "",
  members: [],
  groceries: [],
  chores: [],
  expenses: [],
  settlements: [],
});

export const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);

/** Shared expenses of a month that were added after its latest settlement. */
export function unsettledForMonth(expenses: Expense[], settlements: Settlement[], month: string) {
  const last = Math.max(0, ...settlements.filter((s) => s.month === month).map((s) => s.settledAt));
  return expenses.filter(
    (e) => e.split === "shared" && e.date.startsWith(month) && e.createdAt > last,
  );
}

const UNIT = "(?:x|×|kg|g|l|ml|pcs|buc|db|stk|st)?\\.?";
/** "2 Milk" / "Milk 2" / "1 kg Tomatoes" / "Eggs x10" -> name + quantity. Plain text stays as is. */
export function splitQuantity(input: string): { name: string; quantity: string } {
  const s = input.trim().replace(/\s+/g, " ");
  const lead = new RegExp(`^(\\d+(?:[.,]\\d+)?\\s*${UNIT})\\s+(.+)$`, "i").exec(s);
  if (lead) return { name: lead[2]!, quantity: lead[1]!.replace(/\s+/g, " ").trim() };
  const trail = new RegExp(`^(.+?)\\s+[x×]?(\\d+(?:[.,]\\d+)?\\s*${UNIT})$`, "i").exec(s);
  if (trail) return { name: trail[1]!, quantity: trail[2]!.replace(/\s+/g, " ").trim() };
  return { name: s, quantity: "" };
}
