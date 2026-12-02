/** Sample household for demo mode. Lives in memory only; gone when the page closes. */
import { format, subDays, subMonths } from "date-fns";
import type { Data, Expense } from "./model";

export const DEMO_ME = { email: "julix@demo.app", name: "Julix" };
const J = DEMO_ME.email;
const A = "armin@demo.app";

export function demoData(): Data {
  const now = Date.now();
  const day = (n: number) => format(subDays(new Date(), n), "yyyy-MM-dd");
  const ago = (n: number) => now - n * 864e5;
  let i = 0;
  const ex = (
    daysAgo: number,
    lei: number,
    description: string,
    category: Expense["category"],
    paidBy: string,
    split: Expense["split"] = "shared",
    priv = false,
  ): Expense => ({
    id: `e${++i}`,
    date: day(daysAgo),
    description,
    category,
    amountBani: Math.round(lei * 100),
    paidBy,
    split,
    private: priv,
    createdAt: ago(daysAgo),
  });
  // A few months of history so the dashboard has a trend to show.
  const history: Expense[] = [];
  for (let m = 1; m <= 5; m++) {
    const d = Number(format(new Date(), "d")) + 30 * m;
    history.push(
      ex(d - 2, 1800 + m * 37, "Rent", "Home", J),
      ex(d - 5, 320 + m * 15, "Utilities", "Bills", A),
      ex(d - 8, 610 - m * 22, "Weekly shops", "Groceries", m % 2 ? J : A),
      ex(d - 12, 140 + m * 30, "Dinner out", "Going out", A),
      ex(d - 15, 90 + m * 10, "Gym", "Other", J, "personal"),
    );
  }
  return {
    householdName: "Our home",
    members: [
      { email: J, name: "Julix", joinedAt: ago(200) },
      { email: A, name: "Armin", joinedAt: ago(199) },
    ],
    groceries: [
      { id: "g1", name: "Milk", quantity: "2", done: false, createdAt: ago(0) },
      { id: "g2", name: "Cat litter", quantity: "", done: false, createdAt: ago(1) },
      { id: "g3", name: "Bread", quantity: "", done: true, createdAt: ago(1) },
      { id: "g4", name: "Tomatoes", quantity: "1 kg", done: true, createdAt: ago(2) },
    ],
    chores: [
      {
        id: "c1",
        title: "Clean the litter box",
        assigneeId: A,
        dueDate: day(2),
        repeat: "daily",
        doneAt: null,
        doneBy: null,
      },
      {
        id: "c2",
        title: "Water the plants",
        assigneeId: J,
        dueDate: day(0),
        repeat: "weekly",
        doneAt: null,
        doneBy: null,
      },
      {
        id: "c3",
        title: "Pay the rent",
        assigneeId: J,
        dueDate: day(-3),
        repeat: "monthly",
        anchorDay: Number(day(-3).slice(8)),
        doneAt: null,
        doneBy: null,
      },
      {
        id: "c4",
        title: "Change bed sheets",
        assigneeId: null,
        dueDate: day(-9),
        repeat: "weekly",
        doneAt: null,
        doneBy: null,
      },
      {
        id: "c5",
        title: "Take out recycling",
        assigneeId: A,
        dueDate: day(2),
        repeat: "none",
        doneAt: ago(2),
        doneBy: A,
      },
      {
        id: "c6",
        title: "Vacuum living room",
        assigneeId: J,
        dueDate: day(4),
        repeat: "none",
        doneAt: ago(4),
        doneBy: J,
      },
    ],
    expenses: [
      ...history,
      ex(1, 387.5, "Kaufland weekly shop", "Groceries", J),
      ex(0, 210, "Electricity", "Bills", A),
      ex(0, 145, "Dinner at Baracca", "Going out", J),
      ex(3, 120, "Haircut", "Other", J, "personal"),
      ex(2, 250, "Birthday present for Armin", "Other", J, "personal", true),
      ex(4, 89.9, "Running shoes", "Other", A, "personal"),
    ],
    settlements: [],
  };
}
