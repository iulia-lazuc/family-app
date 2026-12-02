/**
 * Where the data lives. Two implementations:
 * - SheetsBackend: the household's Google Sheet (the real thing).
 * - MemoryBackend: demo mode; data exists only while the page is open.
 */
import * as g from "./google";
import type { Data } from "./model";
import { TABLES, layoutRow, parseAll, type Cell, type Row, type TableName } from "./sheet-schema";

export interface Backend {
  kind: "google" | "demo";
  fileId: string | null;
  title: string;
  load(): Promise<Data>;
  add(table: TableName, row: Row): Promise<void>;
  /** Updates the row with this key, or appends it when it isn't there (e.g. deleted by the partner). */
  put(table: TableName, row: Row): Promise<void>;
  remove(table: TableName, keys: string[]): Promise<void>;
  /** Whether the data may have changed since the last check (cheap). */
  changed(): Promise<boolean>;
}

const ALL = Object.values(TABLES);

/** 0 -> A, 25 -> Z, 26 -> AA */
export function columnLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export class SheetsBackend implements Backend {
  kind = "google" as const;
  title = "";
  private tabIds: Record<string, number> | null = null;
  private headers: Record<string, string[]> = {};
  private modifiedTime: string | null = null;
  /** Writes run one after another so an edit never overtakes the add it depends on. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(public fileId: string) {}

  static async create(title: string): Promise<SheetsBackend> {
    const id = await g.createSpreadsheet(
      title,
      ALL.map((t) => ({ tab: t.tab, headers: t.headers })),
    );
    const b = new SheetsBackend(id);
    b.title = title;
    for (const t of ALL) b.headers[t.tab] = [...t.headers];
    return b;
  }

  static async fromUpload(file: File): Promise<SheetsBackend> {
    const b = new SheetsBackend(await g.uploadAsSheet(file));
    await b.ensureTabs();
    return b;
  }

  private async meta() {
    if (!this.tabIds) {
      const m = await g.getMeta(this.fileId);
      this.tabIds = m.tabs;
      this.title = m.title;
    }
    return this.tabIds;
  }

  /** Adds tabs the app needs that the sheet doesn't have (e.g. an imported Excel file). */
  async ensureTabs() {
    const tabs = await this.meta();
    const missing = ALL.filter((t) => !(t.tab in tabs)).map((t) => t.tab);
    if (!missing.length) return;
    await g.addTabs(this.fileId, missing);
    this.tabIds = null;
    await this.meta();
  }

  /**
   * One request for everything. Only if a tab or header is missing does it repair the sheet
   * (adds tabs/columns, never removes anything) and read again.
   */
  async load(): Promise<Data> {
    const titleP = this.title ? null : this.meta().catch(() => null); // in parallel with the read
    let raw: Record<string, Cell[][]>;
    try {
      raw = await g.readTabs(
        this.fileId,
        ALL.map((t) => t.tab),
      );
    } catch (e) {
      if (!(e instanceof g.GoogleApiError) || e.status !== 400) throw e;
      await this.ensureTabs(); // a tab is missing ("Unable to parse range")
      raw = await g.readTabs(
        this.fileId,
        ALL.map((t) => t.tab),
      );
    }
    const fixes: { range: string; values: Cell[][] }[] = [];
    for (const t of ALL) {
      const current = (raw[t.tab]?.[0] ?? []).map((x) => String(x).trim());
      const add = t.headers.filter((h) => !current.includes(h));
      this.headers[t.tab] = [...current, ...add];
      if (add.length) fixes.push({ range: g.headerRange(t.tab), values: [this.headers[t.tab]!] });
    }
    if (fixes.length) {
      await g.writeRanges(this.fileId, fixes);
      for (const f of fixes) {
        const tab = ALL.find((t) => g.headerRange(t.tab) === f.range)!.tab;
        raw[tab] = [f.values[0]!, ...(raw[tab]?.slice(1) ?? [])];
      }
    }
    await titleP;
    const byTable = Object.fromEntries(
      (Object.keys(TABLES) as TableName[]).map((k) => [k, raw[TABLES[k].tab]]),
    ) as Partial<Record<TableName, Cell[][]>>;
    return parseAll(byTable);
  }

  /** Cheap "did anything change?" check before a full reload. Unknown = assume changed. */
  async changed(): Promise<boolean> {
    try {
      const m = await g.getModifiedTime(this.fileId);
      const changed = m !== this.modifiedTime;
      this.modifiedTime = m;
      return changed;
    } catch (e) {
      if (e instanceof g.AuthExpiredError) throw e;
      return true;
    }
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private headersOf(table: TableName) {
    const t = TABLES[table];
    return this.headers[t.tab]?.length ? this.headers[t.tab]! : [...t.headers];
  }

  /** Reads only the key column (small) and returns the sheet row number of each key. */
  private async rowNumbers(table: TableName): Promise<Map<string, number>> {
    const t = TABLES[table];
    const col = columnLetter(Math.max(0, this.headersOf(table).indexOf(t.key)));
    const values = await g.readRange(this.fileId, `${g.quoteTab(t.tab)}!${col}:${col}`);
    const map = new Map<string, number>();
    values.forEach((r, i) => {
      if (i > 0 && r[0] !== undefined && r[0] !== "")
        map.set(String(r[0]).trim().toLowerCase(), i + 1);
    });
    return map;
  }

  add(table: TableName, row: Row) {
    const t = TABLES[table];
    return this.enqueue(() =>
      g.appendRow(this.fileId, t.tab, layoutRow(this.headersOf(table), row)),
    );
  }

  /** Writes only the app's own cells of that row, so columns people added by hand are never touched. */
  put(table: TableName, row: Row) {
    const t = TABLES[table];
    return this.enqueue(async () => {
      const headers = this.headersOf(table);
      const rowNo = (await this.rowNumbers(table)).get(String(row[t.key]).toLowerCase());
      if (!rowNo) return g.appendRow(this.fileId, t.tab, layoutRow(headers, row));
      const cells = headers
        .map((h, i) => ({ h, i }))
        .filter(({ h }) => h in row)
        .map(({ h, i }) => ({
          range: `${g.quoteTab(t.tab)}!${columnLetter(i)}${rowNo}`,
          values: [[row[h] ?? ""]] as Cell[][],
        }));
      await g.writeRanges(this.fileId, cells);
    });
  }

  remove(table: TableName, keys: string[]) {
    const t = TABLES[table];
    return this.enqueue(async () => {
      const [rows, tabIds] = await Promise.all([this.rowNumbers(table), this.meta()]);
      const indexes = keys
        .map((k) => rows.get(k.toLowerCase()))
        .filter((n): n is number => !!n)
        .map((n) => n - 1);
      if (indexes.length) await g.deleteRows(this.fileId, tabIds[t.tab]!, indexes);
    });
  }
}

/** Demo mode: everything happens in the app's memory; nothing is written anywhere. */
export class MemoryBackend implements Backend {
  kind = "demo" as const;
  fileId = null;
  title = "Demo";
  constructor(private data: Data) {}
  load() {
    return Promise.resolve(this.data);
  }
  add() {
    return Promise.resolve();
  }
  put() {
    return Promise.resolve();
  }
  remove() {
    return Promise.resolve();
  }
  changed() {
    return Promise.resolve(false);
  }
}
