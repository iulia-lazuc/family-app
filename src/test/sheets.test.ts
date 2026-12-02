import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { day, fromRow, layoutRow, parseAll, toRow } from "@/lib/sheet-schema";
import { unsettledForMonth, type Expense } from "@/lib/model";
import { tr, formatLei } from "@/lib/i18n";

describe("sheet rows", () => {
  it("round-trips an expense through a sheet row", () => {
    const e: Expense = {
      id: "x1",
      amountBani: 12345,
      description: "Shop",
      category: "Groceries",
      paidBy: "a@x.com",
      date: "2026-12-02",
      createdAt: Date.UTC(2026, 11, 2),
      split: "personal",
      private: true,
    };
    expect(fromRow.expenses(toRow.expenses(e))).toEqual(e);
    expect(toRow.expenses(e).amount).toBe(123.45);
  });

  it("reads what people type in the sheet by hand", () => {
    const r = fromRow.expenses({
      id: "h1",
      amount: "45,50",
      date: "02.12.2026",
      category: "Mystery",
      paidBy: "A@X.com",
      split: "",
      private: "yes",
    });
    expect(r).toMatchObject({
      amountBani: 4550,
      date: "2026-12-02",
      category: "Other",
      paidBy: "a@x.com",
      split: "shared",
      private: false,
    });
  });

  it("skips empty or broken rows", () => {
    expect(fromRow.expenses({ id: "", amount: 10 })).toBeNull();
    expect(fromRow.expenses({ id: "z", amount: 0 })).toBeNull();
    expect(fromRow.groceries({ id: "g", name: "" })).toBeNull();
  });

  it("dates in both orders", () => {
    expect(day("2.12.2026")).toBe("2026-12-02");
    expect(day("12/2/2026")).toBe("2026-12-02");
    expect(day("2026-12-02")).toBe("2026-12-02");
  });

  it("keeps the sheet's column order and the user's own columns", () => {
    const headers = ["name", "my notes", "id", "done", "quantity", "createdAt"];
    expect(
      layoutRow(headers, { id: "g1", name: "Milk", done: true, quantity: "", createdAt: "" }, [
        "Old",
        "keep me",
        "g1",
        false,
        "2",
        "",
      ]),
    ).toEqual(["Milk", "keep me", "g1", true, "", ""]);
  });

  it("parses all tabs with header rows in any column order", () => {
    const data = parseAll({
      members: [
        ["name", "email"],
        ["Julix", "J@x.com"],
        ["Armin", "a@x.com"],
      ],
      groceries: [
        ["id", "name", "done"],
        ["g1", "Milk", false],
      ],
      settings: [
        ["key", "value"],
        ["householdName", "Our home"],
      ],
    });
    expect(data.members.map((m) => m.email)).toEqual(["j@x.com", "a@x.com"]);
    expect(data.groceries[0]).toMatchObject({ name: "Milk", done: false });
    expect(data.householdName).toBe("Our home");
  });
});

describe("balance only counts shared costs", () => {
  it("ignores personal expenses", () => {
    const base = {
      description: "",
      category: "Other" as const,
      date: "2026-12-01",
      createdAt: 1,
      private: false,
    };
    const list: Expense[] = [
      { ...base, id: "1", amountBani: 100, paidBy: "a", split: "shared" },
      { ...base, id: "2", amountBani: 900, paidBy: "a", split: "personal" },
    ];
    expect(unsettledForMonth(list, [], "2026-12").map((e) => e.id)).toEqual(["1"]);
  });
});

describe("i18n", () => {
  it("translates and fills placeholders, falls back to English", () => {
    expect(tr("de", "Groceries")).toBe("Einkäufe");
    expect(tr("ro", "Hi {name}!", { name: "Armin" })).toContain("Armin");
    expect(tr("hu", "this text has no translation")).toBe("this text has no translation");
  });
  it("money per language", () => {
    expect(formatLei(123450, "en")).toBe("1,234.50 lei");
    expect(formatLei(123450, "ro")).toBe("1.234,50 lei");
  });
});

// ---------- SheetsBackend against a fake Google API ----------
describe("SheetsBackend", () => {
  type V = string | number | boolean;
  let tabs: Record<string, V[][]>;
  const calls: string[] = [];
  const ids: Record<string, number> = {
    Members: 10,
    Groceries: 11,
    Chores: 12,
    Expenses: 13,
    Settlements: 14,
    Settings: 15,
  };
  const tabOf = (range: string) =>
    decodeURIComponent(range)
      .replace(/'(!.*)?$/, "")
      .replace(/^'/, "");
  const cellOf = (range: string) => /!([A-Z]+)(\d+)$/.exec(decodeURIComponent(range));
  const colIndex = (letters: string) =>
    [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

  beforeEach(async () => {
    calls.length = 0;
    tabs = {
      Members: [
        ["email", "name", "joinedAt"],
        ["julix@x.com", "Julix", ""],
      ],
      Groceries: [
        ["name", "my notes", "id", "quantity", "done", "createdAt"],
        ["Milk", "keep", "g1", "2", false, ""],
        ["Bread", "", "g2", "", true, ""],
      ],
      Chores: [["id"]],
      Expenses: [["id"]],
      Settlements: [["id"]],
      Settings: [["key", "value"]],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const u = new URL(url);
        const method = init?.method ?? "GET";
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
        const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
        const path = u.pathname;
        if (path.includes("/drive/v3/files/") && u.searchParams.get("fields") === "modifiedTime") {
          calls.push("drive:modifiedTime");
          return ok({ modifiedTime: "t1" });
        }
        if (path.endsWith("/sheet1") && method === "GET") {
          calls.push("meta");
          return ok({
            properties: { title: "Together" },
            sheets: Object.entries(ids).map(([title, sheetId]) => ({
              properties: { title, sheetId },
            })),
          });
        }
        if (path.endsWith("values:batchGet")) {
          calls.push("readAll");
          return ok({
            valueRanges: u.searchParams.getAll("ranges").map((r) => ({ values: tabs[tabOf(r)] })),
          });
        }
        if (path.endsWith("values:batchUpdate")) {
          calls.push("writeCells");
          for (const d of (body as { data: { range: string; values: V[][] }[] }).data) {
            const tab = tabOf(d.range);
            if (/!1:1$/.test(decodeURIComponent(d.range))) {
              tabs[tab]![0] = d.values[0]!;
              continue;
            }
            const m = cellOf(d.range)!;
            const row = tabs[tab]![Number(m[2]) - 1]!;
            row[colIndex(m[1]!)] = d.values[0]![0]!;
          }
          return ok({});
        }
        if (path.includes(":append")) {
          calls.push("append");
          const tab = tabOf(path.split("/values/")[1]!.split(":append")[0]!);
          tabs[tab]!.push(...(body as { values: V[][] }).values);
          return ok({});
        }
        if (path.includes("/values/") && method === "GET") {
          const range = decodeURIComponent(path.split("/values/")[1]!);
          calls.push(`readColumn ${range}`);
          const tab = tabOf(range);
          const col = colIndex(/!([A-Z]+):/.exec(range)![1]!);
          return ok({ values: tabs[tab]!.map((r) => [r[col] ?? ""]) });
        }
        if (path.endsWith(":batchUpdate")) {
          calls.push("deleteRows");
          for (const r of (
            body as {
              requests: { deleteDimension?: { range: { sheetId: number; startIndex: number } } }[];
            }
          ).requests) {
            if (!r.deleteDimension) continue;
            const tab = Object.keys(ids).find((k) => ids[k] === r.deleteDimension!.range.sheetId)!;
            tabs[tab]!.splice(r.deleteDimension.range.startIndex, 1);
          }
          return ok({});
        }
        return new Response("{}", { status: 404 });
      }),
    );
    const g = await import("@/lib/google");
    g.__setTokenForTests("test-token");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("opens with one read (plus one header fix and the title)", async () => {
    const { SheetsBackend } = await import("@/lib/backend");
    const b = new SheetsBackend("sheet1");
    const data = await b.load();
    expect(data.members[0]!.name).toBe("Julix");
    expect(data.groceries).toHaveLength(2);
    expect(tabs["Expenses"]![0]).toEqual([
      "id",
      "date",
      "description",
      "category",
      "amount",
      "paidBy",
      "split",
      "private",
      "createdAt",
    ]);
    expect(calls.sort()).toEqual(["meta", "readAll", "writeCells"]);
    // Next time the sheet is complete: just one read.
    calls.length = 0;
    await b.load();
    expect(calls).toEqual(["readAll"]);
  });

  it("edits only the app's cells, keeps hand-added columns, finds rows by id", async () => {
    const { SheetsBackend } = await import("@/lib/backend");
    const b = new SheetsBackend("sheet1");
    await b.load();
    calls.length = 0;
    await b.put(
      "groceries",
      toRow.groceries({ id: "g1", name: "Oat milk", quantity: "2", done: true, createdAt: 0 }),
    );
    expect(tabs["Groceries"]![1]).toEqual(["Oat milk", "keep", "g1", "2", true, ""]);
    expect(calls).toEqual(["readColumn 'Groceries'!C:C", "writeCells"]);

    await b.add(
      "groceries",
      toRow.groceries({ id: "g3", name: "Eggs", quantity: "10", done: false, createdAt: 0 }),
    );
    expect(tabs["Groceries"]!.at(-1)).toEqual(["Eggs", "", "g3", "10", false, ""]);

    await b.remove("groceries", ["g2", "g1"]);
    expect(tabs["Groceries"]!.map((r) => r[2])).toEqual(["id", "g3"]);

    // A row the partner deleted meanwhile is appended again instead of failing.
    await b.put(
      "groceries",
      toRow.groceries({ id: "gone", name: "Tea", quantity: "", done: false, createdAt: 0 }),
    );
    expect(tabs["Groceries"]!.at(-1)![2]).toBe("gone");
  });

  it("background sync only checks a timestamp when nothing changed", async () => {
    const { SheetsBackend } = await import("@/lib/backend");
    const b = new SheetsBackend("sheet1");
    expect(await b.changed()).toBe(true);
    expect(await b.changed()).toBe(false);
    expect(calls).toEqual(["drive:modifiedTime", "drive:modifiedTime"]);
  });

  it("column letters", async () => {
    const { columnLetter } = await import("@/lib/backend");
    expect([0, 25, 26, 27, 701].map(columnLetter)).toEqual(["A", "Z", "AA", "AB", "ZZ"]);
  });
});

describe("invitation email", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("is a valid UTF-8 email with the join link", async () => {
    let raw = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        raw = (JSON.parse(String(init!.body)) as { raw: string }).raw;
        return new Response("{}", { status: 200 });
      }),
    );
    const g = await import("@/lib/google");
    g.__setTokenForTests("t");
    await g.sendEmail(
      "armin@x.com",
      "Iulia Hamoș te-a invitat în Together",
      "Deschide: https://our-together.vercel.app/join/abc",
      "<p>Deschide</p>",
    );
    const mime = new TextDecoder().decode(
      Uint8Array.from(atob(raw.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)),
    );
    expect(mime).toContain("To: armin@x.com");
    const subject = /Subject: =\?UTF-8\?B\?([^?]+)\?=/.exec(mime)![1]!;
    expect(new TextDecoder().decode(Uint8Array.from(atob(subject), (c) => c.charCodeAt(0)))).toBe(
      "Iulia Hamoș te-a invitat în Together",
    );
    const textPart = mime.split("Content-Transfer-Encoding: base64\r\n\r\n")[1]!.split("\r\n")[0]!;
    expect(
      new TextDecoder().decode(Uint8Array.from(atob(textPart), (c) => c.charCodeAt(0))),
    ).toContain("/join/abc");
  });
});

describe("Google errors keep their real reason", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("a disabled Gmail API is reported as such, not as a sheet access problem", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: {
                code: 403,
                message:
                  "Gmail API has not been used in project 623753972063 before or it is disabled.",
                details: [{ reason: "SERVICE_DISABLED" }],
              },
            }),
            { status: 403 },
          ),
      ),
    );
    const g = await import("@/lib/google");
    g.__setTokenForTests("t");
    const err = await g
      .sendEmail("a@b.c", "s", "t", "h")
      .catch((e: unknown) => e as InstanceType<typeof g.GoogleApiError>);
    expect(err).toBeInstanceOf(g.GoogleApiError);
    expect(err!.message).toContain("Gmail API has not been used");
    expect(err!.reason).toBe("SERVICE_DISABLED");
  });
});

describe("splitQuantity", async () => {
  const { splitQuantity } = await import("@/lib/model");
  it.each([
    ["2 Milk", "Milk", "2"],
    ["Milk 2", "Milk", "2"],
    ["1 kg Tomatoes", "Tomatoes", "1 kg"],
    ["Eggs x10", "Eggs", "10"],
    ["0,5 l Cream", "Cream", "0,5 l"],
    ["Cat litter", "Cat litter", ""],
    ["7Days croissants", "7Days croissants", ""],
  ])("%s", (input, name, quantity) => expect(splitQuantity(input)).toEqual({ name, quantity }));
});
