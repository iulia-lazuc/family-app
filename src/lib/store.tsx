/**
 * App state. The household's data lives in its Google Sheet (or in memory for the demo);
 * this store keeps a copy for the screens, applies changes instantly and writes them to
 * the sheet in the background. The only things kept on the device are the language,
 * the last Google account and the last sheet id, so "continue" is one tap.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import * as g from "./google";
import { MemoryBackend, SheetsBackend, type Backend } from "./backend";
import { demoData, DEMO_ME } from "./demo";
import { getLang, tr } from "./i18n";
import {
  emptyData,
  newId,
  type Chore,
  type Data,
  type Expense,
  type Grocery,
  type Member,
  type Split,
} from "./model";
import { getNextDueDate, type Repeat } from "./recurrence";
import { toRow, type Row, type TableName } from "./sheet-schema";

export * from "./model";

export type Phase = "boot" | "signed-out" | "choose-file" | "loading" | "ready" | "error";

interface State {
  phase: Phase;
  mode: "google" | "demo" | null;
  account: { email: string; name: string } | null;
  data: Data;
  fileId: string | null;
  fileTitle: string;
  error: string | null;
  reconnect: boolean;
  syncing: number;
}

const initial: State = {
  phase: "boot",
  mode: null,
  account: null,
  data: emptyData(),
  fileId: null,
  fileTitle: "",
  error: null,
  reconnect: false,
  syncing: 0,
};

let state: State = initial;
let backend: Backend | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
function setData(fn: (d: Data) => Data) {
  set({ data: fn(state.data) });
}

/** Error whose message is English text that gets translated when shown. */
export class AppError extends Error {}
/** The partner got access, but the invitation email didn't go out. Carries how to fix it. */
export class InviteEmailError extends AppError {
  constructor(
    message: string,
    public fixUrl?: string,
    public detail?: string,
  ) {
    super(message);
  }
}
/** The app couldn't share the sheet (e.g. a sheet it didn't create): share it by hand. */
export class InviteShareError extends AppError {}
export const t0 = (text: string, vars?: Record<string, string | number>) =>
  tr(getLang(), text, vars);

// ---------- device prefs (no household data) ----------
// Only the last Google email (for "Continue as …") and the last sheet id, so opening can
// start before the account link is read. No household data is kept on the phone.
const PREFS = "together-prefs";
interface Prefs {
  lastEmail?: string;
  lastFileId?: string;
}
function prefs(): Prefs {
  try {
    return JSON.parse(localStorage.getItem(PREFS) ?? "{}") as Prefs;
  } catch {
    return {};
  }
}
function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS, JSON.stringify({ ...prefs(), ...p }));
  } catch {
    /* fine */
  }
}
export const rememberedEmail = () =>
  typeof window === "undefined" ? undefined : prefs().lastEmail;

// ---------- boot ----------
let booted = false;
function boot() {
  if (booted || typeof window === "undefined") return;
  booted = true;
  void g.prepareGoogle().catch(() => undefined);
  void autoSignIn();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refresh();
  });
}

/** The invite path (/join/<sheet id>) the app was opened on, if any. */
const joinIdFromPath = () => /^\/join\/([\w-]{20,})/.exec(window.location.pathname)?.[1];

/**
 * Opening the app: if this device is still signed in (cookie from our sign-in function), go
 * straight to the household, no tap needed. Otherwise show the sign-in screen.
 */
async function autoSignIn() {
  const status = await g.serverToken();
  if (status !== "ok") return set({ phase: "signed-out" });
  try {
    set({ phase: "loading" });
    const account = await g.getProfile();
    set({ account, mode: "google" });
    savePrefs({ lastEmail: account.email });
    await openLinked(account, joinIdFromPath());
  } catch {
    set({ phase: "signed-out", account: null });
  }
}

export function useBooted() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    boot();
    setReady(true);
  }, []);
  return ready;
}

// ---------- background writes ----------
function write(job: () => Promise<void>) {
  if (!backend) return;
  set({ syncing: state.syncing + 1 });
  job()
    .catch((e: unknown) => {
      if (e instanceof g.AuthExpiredError) set({ reconnect: true });
      else {
        toast.error(t0("Couldn't save to the sheet. Showing the latest version."));
        void refresh(true);
      }
    })
    .finally(() => set({ syncing: Math.max(0, state.syncing - 1) }));
}
const put = (t: TableName, row: Row) => write(() => backend!.put(t, row));
const add = (t: TableName, row: Row) => write(() => backend!.add(t, row));
const del = (t: TableName, ids: string[]) => write(() => backend!.remove(t, ids));

/** Reloads from the sheet so the partner's changes show up. Skipped while our own writes are running. */
export async function refresh(force = false) {
  if (!backend || state.phase !== "ready" || state.reconnect || (!force && state.syncing > 0))
    return;
  try {
    if (!force && !(await backend.changed())) return; // tiny check first; full read only if needed
    const data = await backend.load();
    if (force || state.syncing === 0) set({ data });
  } catch (e) {
    if (e instanceof g.AuthExpiredError) set({ reconnect: true });
  }
}

function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    if (document.visibilityState === "visible") void refresh();
  }, 20_000);
}

// ---------- session ----------
/**
 * Opens the account's household sheet without asking: an invite link wins, then the sheet
 * linked to the account, then one this app made earlier, else a new one is created.
 */
async function openLinked(account: { email: string; name: string }, joinFileId?: string) {
  try {
    if (joinFileId)
      return await openBackend(new SheetsBackend(joinFileId), account, { linkedId: undefined });
    // Start loading the sheet this phone opened last time while we check the account's link.
    const hint = prefs().lastEmail === account.email ? prefs().lastFileId : undefined;
    const hinted = hint ? new SheetsBackend(hint) : null;
    const preload = hinted?.load().catch(() => null);
    const linked = (await g.readAccountConfig()).householdFileId;
    if (linked) {
      try {
        if (hinted && linked === hint) {
          const data = await preload;
          if (data) return await openBackend(hinted, account, { data, linkedId: linked });
        }
        return await openBackend(new SheetsBackend(linked), account, {
          linkedId: linked,
          rethrow: true,
        });
      } catch (e) {
        if (!(e instanceof g.GoogleApiError) || e.status !== 404) throw e; // deleted: find or make another
      }
    }
    const own = await g.findOwnHousehold();
    if (own) return await openBackend(new SheetsBackend(own), account, { linkedId: linked });
    const b = await SheetsBackend.create(`Together · ${t0("Our home")}`);
    await b.add("settings", { key: "householdName", value: t0("Our home") });
    await openBackend(b, account, { linkedId: linked, created: true });
  } catch (e) {
    if (e instanceof g.AuthExpiredError) {
      set({ phase: "signed-out", account: null });
      throw e;
    }
    set({ phase: "error", error: errorMessage(e) });
  }
}

async function openBackend(
  b: Backend,
  account: { email: string; name: string },
  opts: { data?: Data; linkedId?: string | undefined; created?: boolean; rethrow?: boolean } = {},
) {
  backend = b;
  set({ phase: "loading", error: null });
  try {
    const data = opts.data ?? (await b.load());
    const me = account.email.toLowerCase();
    let newMember: Member | null = null;
    if (!data.members.some((m) => m.email === me)) {
      if (data.members.length >= 2)
        throw new AppError(
          "This household already has two people. Ask for your own sheet, or check you're signed in with the right Google account.",
        );
      newMember = { email: me, name: account.name, joinedAt: Date.now() };
      data.members = [...data.members, newMember];
    }
    set({ phase: "ready", data, fileId: b.fileId, fileTitle: b.title, reconnect: false });
    if (newMember) add("members", toRow.members(newMember));
    if (b.kind === "google") {
      savePrefs({ lastFileId: b.fileId! });
      startPolling();
      // Link the sheet to the Google account (in the person's own Drive), only when it changed.
      if (opts.linkedId !== b.fileId)
        void g.writeAccountConfig({ householdFileId: b.fileId! }).catch(() => undefined);
      if (opts.created) void g.markAsHousehold(b.fileId!).catch(() => undefined);
    }
  } catch (e) {
    backend = null;
    if (opts.rethrow && e instanceof g.GoogleApiError && e.status === 404) throw e;
    if (e instanceof g.AuthExpiredError) {
      set({ phase: "signed-out", account: null });
      return;
    }
    set({
      phase: "error",
      error: e instanceof Error ? t0(e.message) : t0("Something went wrong. Please try again."),
    });
  }
}

export const session = {
  /**
   * Call straight from the button tap (Google opens a popup). Then the account's household
   * sheet opens by itself: the one linked to the account, else one this app made earlier,
   * else a new one is created. An invite link (joinFileId) wins over all of these.
   */
  async signIn(joinFileId?: string) {
    if (g.usesServerAuth()) {
      // Full-page Google sign-in; the app opens again afterwards, already signed in.
      g.serverLogin(joinFileId ? `/join/${joinFileId}` : "/", { hint: rememberedEmail() });
      return new Promise<void>(() => undefined);
    }
    await g.requestToken(rememberedEmail());
    set({ phase: "loading" });
    const account = await g.getProfile();
    set({ account, mode: "google", phase: "loading" });
    savePrefs({ lastEmail: account.email });
    await openLinked(account, joinFileId);
  },
  /** Back to the account's linked sheet (e.g. "Cancel" on the change-sheet screen). */
  async openLinked() {
    if (!state.account) throw new AppError("Please sign in again.");
    set({ phase: "loading" });
    await openLinked(state.account);
  },
  async reconnect() {
    if (g.usesServerAuth()) {
      if ((await g.serverToken()) !== "ok")
        g.serverLogin(window.location.pathname, { hint: state.account?.email });
      set({ reconnect: false });
      return refresh(true);
    }
    await g.requestToken(state.account?.email);
    set({ reconnect: false });
    await refresh(true);
  },
  startDemo() {
    set({ account: DEMO_ME, mode: "demo" });
    void openBackend(new MemoryBackend(demoData()), DEMO_ME);
  },
  async createFile(householdName: string) {
    if (!state.account) throw new AppError("Please sign in again.");
    set({ phase: "loading" });
    try {
      const b = await SheetsBackend.create(`Together · ${householdName}`);
      await b.put("settings", { key: "householdName", value: householdName });
      await openBackend(b, state.account, { created: true });
    } catch (e) {
      set({ phase: "choose-file" });
      throw e;
    }
  },
  async uploadFile(file: File) {
    if (!state.account) throw new AppError("Please sign in again.");
    set({ phase: "loading" });
    try {
      await openBackend(await SheetsBackend.fromUpload(file), state.account, { created: true });
    } catch (e) {
      set({ phase: "choose-file" });
      throw e;
    }
  },
  async openFile(fileId: string) {
    if (!state.account) throw new AppError("Please sign in again.");
    await openBackend(new SheetsBackend(fileId), state.account);
  },
  switchFile() {
    backend = null;
    if (pollTimer) clearInterval(pollTimer);
    set({
      phase: state.mode === "google" ? "choose-file" : "signed-out",
      data: emptyData(),
      fileId: null,
      error: null,
    });
  },
  signOut() {
    if (state.mode === "google") g.signOutGoogle();
    backend = null;
    if (pollTimer) clearInterval(pollTimer);
    state = { ...initial, phase: "signed-out" };
    listeners.forEach((l) => l());
  },
};

// ---------- reading ----------
const snap = () => state;
export function useStore() {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    snap,
    () => initial,
  );
  const myEmail = s.account?.email ?? "";
  const members = s.data.members;
  const me = members.find((m) => m.email === myEmail) ?? null;
  const partner = members.find((m) => m.email !== myEmail) ?? null;
  const nameOf = (id: string | null) =>
    members.find((m) => m.email === id)?.name ?? (id ? id.split("@")[0]! : t0("Someone"));
  return {
    ...s,
    me,
    partner,
    members,
    householdName: s.data.householdName || t0("Our home"),
    groceries: s.data.groceries,
    chores: s.data.chores,
    // Private personal expenses are only shown to the person who paid them.
    expenses: s.data.expenses.filter((e) => !(e.private && e.paidBy !== myEmail)),
    settlements: s.data.settlements,
    userName: nameOf,
    /** "You" for me, otherwise the person's name. */
    who: (id: string | null) => (id === myEmail ? t0("You") : nameOf(id)),
  };
}

function requireMe(): string {
  if (!state.account) throw new AppError("Please sign in again.");
  return state.account.email;
}

// ---------- actions (instant locally, then saved to the sheet) ----------
export const actions = {
  updateName(name: string) {
    const email = requireMe();
    const m = state.data.members.find((x) => x.email === email);
    if (!m || !name.trim()) return;
    const next = { ...m, name: name.trim() };
    setData((d) => ({ ...d, members: d.members.map((x) => (x.email === email ? next : x)) }));
    put("members", toRow.members(next));
  },
  renameHousehold(name: string) {
    if (!name.trim()) throw new AppError("Give your household a name.");
    setData((d) => ({ ...d, householdName: name.trim() }));
    put("settings", { key: "householdName", value: name.trim() });
  },
  /**
   * Invites the partner: gives their Google account access to the household sheet (quietly),
   * then sends them an invitation email from your own Gmail with the link to sign in.
   * Call straight from the tap: Google may open a popup to allow sending the email.
   */
  invitePartner(email: string): Promise<void> {
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean))
      return Promise.reject(new AppError("Please enter a valid email address."));
    if (state.mode !== "google" || !state.fileId || !state.account)
      return Promise.reject(
        new AppError("Invites work once you use your own Google Sheet (not the demo)."),
      );
    const fileId = state.fileId;
    const me =
      state.data.members.find((m) => m.email === state.account!.email)?.name ?? state.account.name;
    const household = state.data.householdName || t0("Our home");
    if (g.usesServerAuth() && !g.hasScope(g.GMAIL_SEND)) {
      // Ask Google once for permission to send email, then come back and send automatically.
      try {
        sessionStorage.setItem("together-invite", clean);
      } catch {
        /* fine */
      }
      g.serverLogin("/settings", { gmail: true, hint: state.account.email });
      return new Promise<void>(() => undefined);
    }
    const ready =
      g.hasScope(g.GMAIL_SEND) && g.hasValidToken()
        ? Promise.resolve("")
        : g.requestToken(state.account.email, g.GMAIL_SEND);
    return ready.then(async () => {
      if (!g.hasScope(g.GMAIL_SEND))
        throw new AppError("To send the invitation, allow Together to send email for you.");
      try {
        await g.shareWith(fileId, clean);
      } catch (e) {
        if (e instanceof g.AuthExpiredError) throw e;
        throw new InviteShareError(
          "The app can't share this sheet. Share it in Google Sheets, then send the link.",
        );
      }
      const link = `${window.location.origin}/join/${fileId}`;
      const subject = t0("{name} invited you to Together", { name: me });
      const l0 = t0(
        "{name} invited you to run “{household}” together: groceries, chores and shared money.",
        { name: me, household },
      );
      const l1 = t0("Open the app and sign in with this Google account ({email}):", {
        email: clean,
      });
      const text = `${l0}\n\n${l1}\n${link}\n`;
      const esc = (x: string) =>
        x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:17px;line-height:1.5;color:#1f2a30;max-width:480px">
<p style="font-size:24px;font-weight:800;margin:0 0 16px">Together</p>
<p>${esc(l0)}</p><p>${esc(l1)}</p>
<p style="margin:28px 0"><a href="${link}" style="background:#1f2a30;color:#fff;text-decoration:none;padding:14px 24px;border-radius:14px;font-weight:700;display:inline-block">${esc(t0("Open Together"))}</a></p>
<p style="color:#5c6b72;font-size:14px">${esc(t0("Or copy this link:"))}<br>${link}</p></div>`;
      try {
        await g.sendEmail(clean, subject, text, html);
      } catch (e) {
        if (e instanceof g.AuthExpiredError) throw e;
        const raw = e instanceof g.GoogleApiError ? `${e.raw} ${e.reason}` : String(e);
        const project = g.GOOGLE_CLIENT_ID.split("-")[0];
        if (/has not been used|is disabled|SERVICE_DISABLED|accessNotConfigured/i.test(raw))
          throw new InviteEmailError(
            "The Gmail API is turned off in your Google Cloud project. Turn it on, wait a minute, then send again.",
            `https://console.cloud.google.com/apis/library/gmail.googleapis.com?project=${project}`,
            raw,
          );
        if (/insufficient|SCOPE/i.test(raw))
          throw new InviteEmailError(
            "Google didn't allow sending email. Add the gmail.send permission under Data access, then send again.",
            `https://console.cloud.google.com/auth/scopes?project=${project}`,
            raw,
          );
        throw new InviteEmailError(
          "They have access now, but the email couldn't be sent. Copy the link and send it yourself.",
          undefined,
          raw,
        );
      }
    });
  },
  /** The link the partner opens to join. */
  inviteLink() {
    return state.fileId ? `${window.location.origin}/join/${state.fileId}` : "";
  },

  // groceries
  addGrocery(name: string, quantity: string) {
    requireMe();
    const item: Grocery = {
      id: newId(),
      name: name.trim(),
      quantity: quantity.trim(),
      done: false,
      createdAt: Date.now(),
    };
    setData((d) => ({ ...d, groceries: [...d.groceries, item] }));
    add("groceries", toRow.groceries(item));
  },
  toggleGrocery(id: string) {
    const item = state.data.groceries.find((x) => x.id === id);
    if (!item) return;
    const next = { ...item, done: !item.done };
    setData((d) => ({ ...d, groceries: d.groceries.map((x) => (x.id === id ? next : x)) }));
    put("groceries", toRow.groceries(next));
  },
  deleteGrocery(id: string) {
    setData((d) => ({ ...d, groceries: d.groceries.filter((x) => x.id !== id) }));
    del("groceries", [id]);
  },
  restoreGrocery(item: Grocery) {
    if (state.data.groceries.some((x) => x.id === item.id)) return;
    setData((d) => ({ ...d, groceries: [...d.groceries, item] }));
    add("groceries", toRow.groceries(item));
  },
  clearDoneGroceries() {
    const ids = state.data.groceries.filter((x) => x.done).map((x) => x.id);
    setData((d) => ({ ...d, groceries: d.groceries.filter((x) => !x.done) }));
    del("groceries", ids);
  },
  /** Turns the receipt total of a shopping trip into one expense and clears the ticked items. */
  finishShopping(input: { amountBani: number; paidBy: string; split: Split; private: boolean }) {
    requireMe();
    const bought = state.data.groceries.filter((x) => x.done);
    const names = bought.map((x) => x.name).join(", ");
    actions.addExpense({
      amountBani: input.amountBani,
      paidBy: input.paidBy,
      split: input.split,
      private: input.split === "personal" && input.private,
      category: "Groceries",
      date: new Date().toISOString().slice(0, 10),
      description: names.length > 80 ? `${names.slice(0, 77)}…` : names,
    });
    actions.clearDoneGroceries();
  },

  // chores
  saveChore(input: {
    id?: string;
    title: string;
    assigneeId: string | null;
    dueDate: string;
    repeat: Repeat;
  }) {
    requireMe();
    const title = input.title.trim();
    if (!title) throw new AppError("Give the chore a name.");
    if (!input.dueDate) throw new AppError("Pick a day.");
    const fields = {
      title,
      assigneeId: input.assigneeId,
      dueDate: input.dueDate,
      repeat: input.repeat,
      anchorDay: Number(input.dueDate.slice(8, 10)),
    };
    const existing = input.id ? state.data.chores.find((c) => c.id === input.id) : undefined;
    const chore: Chore = existing
      ? { ...existing, ...fields }
      : { ...fields, id: newId(), doneAt: null, doneBy: null };
    setData((d) => ({
      ...d,
      chores: existing
        ? d.chores.map((c) => (c.id === chore.id ? chore : c))
        : [...d.chores, chore],
    }));
    if (existing) put("chores", toRow.chores(chore));
    else add("chores", toRow.chores(chore));
  },
  /** Ticks a chore off; a repeating one comes back on its next regular day after today. */
  completeChore(id: string, today: string): { nextId: string | null; nextDue: string | null } {
    const me = requireMe();
    const c = state.data.chores.find((x) => x.id === id);
    if (!c || c.doneAt) return { nextId: null, nextDue: null };
    const nextDue = getNextDueDate(c.dueDate, c.repeat, {
      today,
      ...(c.anchorDay ? { anchorDay: c.anchorDay } : {}),
    });
    const done = { ...c, doneAt: Date.now(), doneBy: me };
    const next: Chore | null = nextDue
      ? { ...c, id: newId(), dueDate: nextDue, doneAt: null, doneBy: null }
      : null;
    setData((d) => ({
      ...d,
      chores: [...d.chores.map((x) => (x.id === id ? done : x)), ...(next ? [next] : [])],
    }));
    put("chores", toRow.chores(done));
    if (next) add("chores", toRow.chores(next));
    return { nextId: next?.id ?? null, nextDue };
  },
  undoCompleteChore(id: string, nextId: string | null) {
    const c = state.data.chores.find((x) => x.id === id);
    if (!c) return;
    const undone = { ...c, doneAt: null, doneBy: null };
    setData((d) => ({
      ...d,
      chores: d.chores.filter((x) => x.id !== nextId).map((x) => (x.id === id ? undone : x)),
    }));
    put("chores", toRow.chores(undone));
    if (nextId) del("chores", [nextId]);
  },
  deleteChore(id: string) {
    setData((d) => ({ ...d, chores: d.chores.filter((c) => c.id !== id) }));
    del("chores", [id]);
  },

  // expenses
  addExpense(input: Omit<Expense, "id" | "createdAt">) {
    requireMe();
    const e: Expense = {
      ...input,
      private: input.split === "personal" && input.private,
      id: newId(),
      createdAt: Date.now(),
    };
    setData((d) => ({ ...d, expenses: [...d.expenses, e] }));
    add("expenses", toRow.expenses(e));
  },
  updateExpense(id: string, input: Omit<Expense, "id" | "createdAt">) {
    const old = state.data.expenses.find((e) => e.id === id);
    if (!old) return;
    const e = { ...old, ...input, private: input.split === "personal" && input.private };
    setData((d) => ({ ...d, expenses: d.expenses.map((x) => (x.id === id ? e : x)) }));
    put("expenses", toRow.expenses(e));
  },
  deleteExpense(id: string) {
    setData((d) => ({ ...d, expenses: d.expenses.filter((e) => e.id !== id) }));
    del("expenses", [id]);
  },
  restoreExpense(e: Expense) {
    if (state.data.expenses.some((x) => x.id === e.id)) return;
    setData((d) => ({ ...d, expenses: [...d.expenses, e] }));
    add("expenses", toRow.expenses(e));
  },
  settleMonth(
    month: string,
    paid: { amountBani: number; fromId: string | null; toId: string | null },
  ) {
    const me = requireMe();
    const s = { id: newId(), month, settledAt: Date.now(), settledBy: me, ...paid };
    setData((d) => ({ ...d, settlements: [...d.settlements, s] }));
    add("settlements", toRow.settlements(s));
  },
};

/** Turns any thrown error into a message in the app language. */
export function errorMessage(e: unknown): string {
  if (e instanceof AppError) return t0(e.message);
  if (e instanceof Error) return t0(e.message);
  return t0("Something went wrong. Please try again.");
}
