export interface BalanceExpense {
  amountBani: number;
  paidBy: string;
}

export interface Balance {
  /** Who should pay, or null when even. */
  debtorId: string | null;
  creditorId: string | null;
  /** Amount in bani the debtor owes the creditor (0 when even). */
  amountBani: number;
}

/**
 * 50/50 split between exactly the given two members.
 * Each member should carry half of the total; whoever paid less owes the difference.
 * Odd totals round the debt down to whole bani.
 */
export function calculateMonthlyBalance(
  expenses: BalanceExpense[],
  memberIds: [string, string] | string[],
): Balance {
  const [a, b] = memberIds;
  if (!a || !b) return { debtorId: null, creditorId: null, amountBani: 0 };
  let paidA = 0;
  let paidB = 0;
  for (const e of expenses) {
    if (e.paidBy === a) paidA += e.amountBani;
    else if (e.paidBy === b) paidB += e.amountBani;
  }
  const diff = paidA - paidB; // A paid diff more than B
  const owed = Math.floor(Math.abs(diff) / 2);
  if (owed === 0) return { debtorId: null, creditorId: null, amountBani: 0 };
  return diff > 0
    ? { debtorId: b, creditorId: a, amountBani: owed }
    : { debtorId: a, creditorId: b, amountBani: owed };
}
