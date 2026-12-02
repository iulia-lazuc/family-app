/**
 * Minimal Google client that runs entirely in the browser: Google sign-in (Identity Services
 * token flow), Sheets API and a little of the Drive API. Nothing passes through a server of ours.
 * The access token lives in memory only.
 */
import type { Cell } from "./sheet-schema";

export const GOOGLE_CLIENT_ID: string =
  (import.meta.env["VITE_GOOGLE_CLIENT_ID"] as string | undefined) ?? "";
export const googleConfigured = () => GOOGLE_CLIENT_ID.length > 0;

const SCOPES = [
  "openid",
  "email",
  "profile",
  // Read/write the household sheet (also one shared with you by your partner).
  "https://www.googleapis.com/auth/spreadsheets",
  // Create and upload files with this app, and share them with your partner.
  "https://www.googleapis.com/auth/drive.file",
  // A hidden per-app folder in your Drive: remembers which sheet belongs to your account.
  "https://www.googleapis.com/auth/drive.appdata",
].join(" ");

export class AuthExpiredError extends Error {
  constructor() {
    super("Your Google session ended. Tap to reconnect.");
  }
}
export class GoogleApiError extends Error {
  constructor(
    message: string,
    public status: number,
    /** Google's own error text, kept for diagnosing setup problems. */
    public raw = "",
    public reason = "",
  ) {
    super(message);
  }
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}
interface TokenClient {
  callback: (r: TokenResponse) => void;
  requestAccessToken: (o?: {
    prompt?: string;
    login_hint?: string;
    scope?: string;
    include_granted_scopes?: boolean;
  }) => void;
}
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (c: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string }) => void;
          }) => TokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

let token: { value: string; expiresAt: number } | null = null;
let client: TokenClient | null = null;
let scriptPromise: Promise<void> | null = null;
let pending: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null;

/** Loads Google's sign-in script. Call early (on page load), so the sign-in tap opens the popup right away. */
export function prepareGoogle(): Promise<void> {
  if (typeof window === "undefined" || !googleConfigured()) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => {
      client = window.google!.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: SCOPES,
        callback: (r) => {
          if (r.access_token) {
            token = {
              value: r.access_token,
              expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 - 60_000,
            };
            grantedScopes = new Set((r.scope ?? "").split(" "));
            pending?.resolve(r.access_token);
          } else {
            pending?.reject(new Error(r.error_description || "Google sign-in didn't finish."));
          }
          pending = null;
        },
        error_callback: (e) => {
          pending?.reject(
            new Error(
              e.type === "popup_closed"
                ? "Sign-in was closed."
                : "Google sign-in didn't open. Allow pop-ups and try again.",
            ),
          );
          pending = null;
        },
      });
      resolve();
    };
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error("Couldn't reach Google. Check your internet connection."));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export const googleReady = () => client !== null;
export const hasValidToken = () => !!token && token.expiresAt > Date.now();

/**
 * Opens Google's sign-in popup. Must run directly inside a tap handler (Safari blocks
 * popups opened after an await), so call prepareGoogle() before showing the button.
 */
/** Asked for only when inviting: lets the app send the invitation email from your Gmail. */
export const GMAIL_SEND = "https://www.googleapis.com/auth/gmail.send";
let grantedScopes = new Set<string>();
export const hasScope = (scope: string) => grantedScopes.has(scope);

export function requestToken(loginHint?: string, extraScope?: string): Promise<string> {
  if (!client)
    return Promise.reject(new Error("Google sign-in is still loading. Try again in a second."));
  return new Promise((resolve, reject) => {
    pending = { resolve, reject };
    client!.requestAccessToken({
      prompt: "",
      ...(loginHint ? { login_hint: loginHint } : {}),
      ...(extraScope ? { scope: `${SCOPES} ${extraScope}`, include_granted_scopes: true } : {}),
    });
  });
}

// ---------- staying signed in (our /api/auth function) ----------
/** "server": signed in through /api/auth (stays signed in). "browser": popup token only (dev/fallback). */
let authMode: "server" | "browser" = "browser";
export const usesServerAuth = () => authMode === "server";
let renewing: Promise<"ok" | "signed-out" | "unavailable"> | null = null;

/**
 * Asks the sign-in function for a fresh Google access token, using the encrypted cookie on this
 * device. No popup, no tap. "unavailable" means there's no such function (local dev, not set up).
 */
export function serverToken(): Promise<"ok" | "signed-out" | "unavailable"> {
  renewing ??= (async () => {
    try {
      const r = await fetch("/api/auth/token", { cache: "no-store", credentials: "same-origin" });
      const isJson = (r.headers.get("content-type") ?? "").includes("application/json");
      if (r.status === 401 && isJson) {
        authMode = "server";
        return "signed-out" as const;
      }
      if (!r.ok || !isJson) return "unavailable" as const;
      const d = (await r.json()) as { access_token: string; expires_in?: number; scope?: string };
      token = {
        value: d.access_token,
        expiresAt: Date.now() + (d.expires_in ?? 3600) * 1000 - 60_000,
      };
      grantedScopes = new Set((d.scope ?? "").split(" "));
      authMode = "server";
      return "ok" as const;
    } catch {
      return "unavailable" as const;
    } finally {
      setTimeout(() => (renewing = null), 0);
    }
  })();
  return renewing;
}

/** Full-page sign-in through Google (works in the iPhone home-screen app, unlike popups). */
export function serverLogin(
  returnPath: string,
  opts: { gmail?: boolean; hint?: string | undefined } = {},
) {
  const p = new URLSearchParams({ return: returnPath });
  if (opts.gmail) p.set("scope", "gmail");
  if (opts.hint) p.set("hint", opts.hint);
  window.location.assign(`/api/auth/login?${p}`);
}

export function signOutGoogle() {
  if (authMode === "server")
    void fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(
      () => undefined,
    );
  else if (token && window.google) window.google.accounts.oauth2.revoke(token.value);
  token = null;
}

async function api<T>(url: string, init: RequestInit = {}, retried = false): Promise<T> {
  if (!hasValidToken() && !(authMode === "server" && (await serverToken()) === "ok"))
    throw new AuthExpiredError();
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token!.value}`, ...(init.headers ?? {}) },
  });
  if (res.status === 401) {
    token = null;
    // Silently renew once (signed-in devices), then try the same request again.
    if (!retried && authMode === "server" && (await serverToken()) === "ok")
      return api<T>(url, init, true);
    throw new AuthExpiredError();
  }
  if (!res.ok) {
    let raw = "";
    let reason = "";
    try {
      const body = (await res.json()) as {
        error?: {
          message?: string;
          errors?: { reason?: string }[];
          details?: { reason?: string }[];
        };
      };
      raw = body.error?.message ?? "";
      reason = body.error?.details?.[0]?.reason ?? body.error?.errors?.[0]?.reason ?? "";
    } catch {
      /* not JSON */
    }
    let msg = raw || `Google answered with an error (${res.status}).`;
    // Friendly wording only for the household sheet itself; other APIs keep Google's reason.
    const sheetCall = url.includes("sheets.googleapis.com");
    if (sheetCall && res.status === 404)
      msg = "That sheet wasn't found. Check the link, or ask your partner to share it with you.";
    if (sheetCall && res.status === 403 && !/has not been used|is disabled/i.test(raw))
      msg = "You don't have access to that sheet yet. Ask your partner to share it with you.";
    throw new GoogleApiError(msg, res.status, raw, reason);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}
const json = (body: unknown): RequestInit => ({
  body: JSON.stringify(body),
  headers: { "Content-Type": "application/json" },
});

// ---------- account ----------
export async function getProfile(): Promise<{ email: string; name: string }> {
  const p = await api<{ email: string; given_name?: string; name?: string }>(
    "https://openidconnect.googleapis.com/v1/userinfo",
  );
  return { email: p.email.toLowerCase(), name: p.given_name || p.name || p.email.split("@")[0]! };
}

// ---------- sheets ----------
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
export const quoteTab = (tab: string) => `'${tab.replace(/'/g, "''")}'`;
const q = quoteTab;

export interface SheetMeta {
  title: string;
  tabs: Record<string, number>;
}

export async function getMeta(id: string): Promise<SheetMeta> {
  const r = await api<{
    properties: { title: string };
    sheets: { properties: { sheetId: number; title: string } }[];
  }>(`${SHEETS}/${id}?fields=properties.title,sheets.properties(sheetId,title)`);
  return {
    title: r.properties.title,
    tabs: Object.fromEntries(r.sheets.map((s) => [s.properties.title, s.properties.sheetId])),
  };
}

export async function readTabs(id: string, tabs: string[]): Promise<Record<string, Cell[][]>> {
  const params = new URLSearchParams({
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "FORMATTED_STRING",
  });
  tabs.forEach((t) => params.append("ranges", q(t)));
  const r = await api<{ valueRanges: { values?: Cell[][] }[] }>(
    `${SHEETS}/${id}/values:batchGet?${params}`,
  );
  return Object.fromEntries(tabs.map((t, i) => [t, r.valueRanges[i]?.values ?? []]));
}

export async function readTab(id: string, tab: string): Promise<Cell[][]> {
  return (await readTabs(id, [tab]))[tab] ?? [];
}

/** Reads one A1 range, e.g. 'Groceries'!A:A. */
export async function readRange(id: string, range: string): Promise<Cell[][]> {
  const r = await api<{ values?: Cell[][] }>(
    `${SHEETS}/${id}/values/${encodeURIComponent(range)}?valueRenderOption=UNFORMATTED_VALUE`,
  );
  return r.values ?? [];
}

/** Writes several ranges in one request. */
export async function writeRanges(id: string, data: { range: string; values: Cell[][] }[]) {
  if (data.length === 0) return;
  await api(`${SHEETS}/${id}/values:batchUpdate`, {
    method: "POST",
    ...json({ valueInputOption: "RAW", data }),
  });
}

/** When the sheet last changed (Drive metadata, a few bytes). */
export async function getModifiedTime(id: string): Promise<string> {
  return (
    await api<{ modifiedTime: string }>(
      `https://www.googleapis.com/drive/v3/files/${id}?fields=modifiedTime`,
    )
  ).modifiedTime;
}

export async function createSpreadsheet(
  title: string,
  tabs: { tab: string; headers: readonly string[] }[],
): Promise<string> {
  const r = await api<{ spreadsheetId: string }>(SHEETS, {
    method: "POST",
    ...json({
      properties: { title },
      sheets: tabs.map((t) => ({
        properties: { title: t.tab, gridProperties: { frozenRowCount: 1 } },
        data: [
          {
            rowData: [
              {
                values: t.headers.map((h) => ({
                  userEnteredValue: { stringValue: h },
                  userEnteredFormat: { textFormat: { bold: true } },
                })),
              },
            ],
          },
        ],
      })),
    }),
  });
  return r.spreadsheetId;
}

export async function addTabs(id: string, titles: string[]) {
  if (titles.length === 0) return;
  await api(`${SHEETS}/${id}:batchUpdate`, {
    method: "POST",
    ...json({
      requests: titles.map((title) => ({
        addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } },
      })),
    }),
  });
}

export async function writeRange(id: string, range: string, values: Cell[][]) {
  await api(`${SHEETS}/${id}/values/${encodeURIComponent(range)}?valueInputOption=RAW`, {
    method: "PUT",
    ...json({ values }),
  });
}

export async function appendRow(id: string, tab: string, cells: Cell[]) {
  await api(
    `${SHEETS}/${id}/values/${encodeURIComponent(`${q(tab)}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      ...json({ values: [cells] }),
    },
  );
}

export const rowRange = (tab: string, rowNumber: number) => `${q(tab)}!A${rowNumber}`;
export const headerRange = (tab: string) => `${q(tab)}!1:1`;

/** Deletes sheet rows (0-based indexes, header = 0). Deletes bottom-up so indexes stay valid. */
export async function deleteRows(id: string, sheetId: number, indexes: number[]) {
  if (indexes.length === 0) return;
  const sorted = [...new Set(indexes)].sort((a, b) => b - a);
  await api(`${SHEETS}/${id}:batchUpdate`, {
    method: "POST",
    ...json({
      requests: sorted.map((i) => ({
        deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: i, endIndex: i + 1 } },
      })),
    }),
  });
}

// ---------- drive ----------
/** Uploads an Excel/CSV file and lets Google convert it into a Google Sheet. */
export async function uploadAsSheet(file: File): Promise<string> {
  const boundary = "together" + Math.random().toString(36).slice(2);
  const meta = {
    name: file.name.replace(/\.(xlsx|xls|csv)$/i, ""),
    mimeType: "application/vnd.google-apps.spreadsheet",
  };
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
    `--${boundary}\r\nContent-Type: ${file.type || "application/octet-stream"}\r\n\r\n`,
    file,
    `\r\n--${boundary}--`,
  ]);
  const r = await api<{ id: string }>(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
    {
      method: "POST",
      body,
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    },
  );
  return r.id;
}

/** Shares the sheet with the partner as an editor; Google emails them with our message. */
/** Gives the partner edit access to the sheet, quietly: no Google "shared a spreadsheet" email. */
export async function shareWith(id: string, email: string) {
  await api(
    `https://www.googleapis.com/drive/v3/files/${id}/permissions?sendNotificationEmail=false`,
    {
      method: "POST",
      ...json({ role: "writer", type: "user", emailAddress: email }),
    },
  );
}

// ---------- account link (hidden app folder in the person's own Drive) ----------
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const CONFIG_NAME = "together.json";
export interface AccountConfig {
  householdFileId?: string;
}

async function findConfigId(): Promise<string | null> {
  const p = new URLSearchParams({
    spaces: "appDataFolder",
    q: `name='${CONFIG_NAME}' and trashed=false`,
    fields: "files(id)",
  });
  const r = await api<{ files: { id: string }[] }>(`${DRIVE}?${p}`);
  return r.files[0]?.id ?? null;
}

export async function readAccountConfig(): Promise<AccountConfig> {
  const id = await findConfigId();
  if (!id) return {};
  try {
    return await api<AccountConfig>(`${DRIVE}/${id}?alt=media`);
  } catch (e) {
    if (e instanceof AuthExpiredError) throw e;
    return {};
  }
}

export async function writeAccountConfig(config: AccountConfig) {
  const id = await findConfigId();
  const body = JSON.stringify(config);
  if (id) {
    await api(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, {
      method: "PATCH",
      body,
      headers: { "Content-Type": "application/json" },
    });
    return;
  }
  const boundary = "together" + Math.random().toString(36).slice(2);
  await api("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({ name: CONFIG_NAME, parents: ["appDataFolder"] })}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`,
  });
}

/** Household sheets this app created for the person (marked with an app property). */
export async function findOwnHousehold(): Promise<string | null> {
  const p = new URLSearchParams({
    q: "appProperties has { key='together' and value='household' } and trashed=false",
    fields: "files(id)",
    orderBy: "createdTime",
  });
  const r = await api<{ files: { id: string }[] }>(`${DRIVE}?${p}`);
  return r.files[0]?.id ?? null;
}

export async function markAsHousehold(id: string) {
  await api(`${DRIVE}/${id}`, {
    method: "PATCH",
    ...json({ appProperties: { together: "household" } }),
  });
}

export const sheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;
export const excelDownloadUrl = (id: string) =>
  `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`;

/** Gets the sheet id out of a pasted link (or accepts a bare id). */
export function sheetIdFromLink(input: string): string | null {
  const s = input.trim();
  const m =
    /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(s) ?? /\/join\/([a-zA-Z0-9_-]{20,})/.exec(s);
  if (m) return m[1]!;
  return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : null;
}

/** Test hook: lets unit tests run the API code without a real Google sign-in. */
export function __setTokenForTests(value: string) {
  if (import.meta.env.MODE !== "test") return;
  token = { value, expiresAt: Date.now() + 3_600_000 };
}

// ---------- gmail (invitations) ----------
const b64url = (bytes: Uint8Array) => {
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const utf8 = (s: string) => new TextEncoder().encode(s);
const encodeHeader = (s: string) => `=?UTF-8?B?${btoa(String.fromCharCode(...utf8(s)))}?=`;

/** Sends an email from the signed-in person's own Gmail (text + HTML). */
export async function sendEmail(to: string, subject: string, text: string, html: string) {
  const boundary = "together" + Math.random().toString(36).slice(2);
  const mime = [
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    btoa(String.fromCharCode(...utf8(text))),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    btoa(String.fromCharCode(...utf8(html))),
    `--${boundary}--`,
  ].join("\r\n");
  await api("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    ...json({ raw: b64url(utf8(mime)) }),
  });
}
