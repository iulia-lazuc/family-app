import { describe, expect, it } from "vitest";
import { getNextDueDate } from "@/lib/recurrence";
import { calculateMonthlyBalance } from "@/lib/balance";
import { parseLeiToBani, formatLei } from "@/lib/money";
import { friendlyDate } from "@/lib/dates";

describe("getNextDueDate", () => {
  it("none returns null", () => expect(getNextDueDate("2026-12-02", "none")).toBeNull());
  it("daily", () => expect(getNextDueDate("2026-12-31", "daily")).toBe("2027-01-01"));
  it("weekly", () => expect(getNextDueDate("2026-12-02", "weekly")).toBe("2026-12-09"));
  it("monthly clamps", () => expect(getNextDueDate("2026-01-31", "monthly")).toBe("2026-02-28"));
  it("monthly goes back to its day after a short month", () =>
    expect(getNextDueDate("2026-02-28", "monthly", { anchorDay: 31 })).toBe("2026-03-31"));
  it("late daily chore comes back tomorrow, not overdue", () =>
    expect(getNextDueDate("2026-11-27", "daily", { today: "2026-12-02" })).toBe("2026-12-03"));
  it("late weekly chore keeps its weekday", () =>
    // Monday 23 Nov, done on Wednesday 2 Dec -> next Monday 7 Dec
    expect(getNextDueDate("2026-11-23", "weekly", { today: "2026-12-02" })).toBe("2026-12-07"));
  it("early completion still moves one step", () =>
    expect(getNextDueDate("2026-12-05", "daily", { today: "2026-12-02" })).toBe("2026-12-06"));
});

describe("friendlyDate", () => {
  // Wednesday 2 Dec 2026
  const today = "2026-12-02";
  it("today / tomorrow / yesterday", () => {
    expect(friendlyDate("2026-12-02", today)).toBe("Today");
    expect(friendlyDate("2026-12-03", today)).toBe("Tomorrow");
    expect(friendlyDate("2026-12-01", today)).toBe("Yesterday");
  });
  it("weekday name later this week", () =>
    expect(friendlyDate("2026-12-05", today)).toBe("Saturday"));
  it("short date further out", () => expect(friendlyDate("2026-12-14", today)).toBe("Mon 14 Dec"));
});

describe("calculateMonthlyBalance", () => {
  it("even when nothing spent", () =>
    expect(calculateMonthlyBalance([], ["a", "b"]).amountBani).toBe(0));
  it("split 50/50", () => {
    const r = calculateMonthlyBalance(
      [
        { amountBani: 30000, paidBy: "a" },
        { amountBani: 6000, paidBy: "b" },
      ],
      ["a", "b"],
    );
    expect(r).toEqual({ debtorId: "b", creditorId: "a", amountBani: 12000 });
  });
  it("even when both paid the same", () =>
    expect(
      calculateMonthlyBalance(
        [
          { amountBani: 500, paidBy: "a" },
          { amountBani: 500, paidBy: "b" },
        ],
        ["a", "b"],
      ).debtorId,
    ).toBeNull());
});

describe("money", () => {
  it("parses comma", () => expect(parseLeiToBani("12,5")).toBe(1250));
  it("rejects zero", () => expect(parseLeiToBani("0")).toBeNull());
  it("formats", () => expect(formatLei(12000)).toBe("120.00 lei"));
});
