/**
 * Together sign-in helper (a Vercel function at /api/auth/*). It keeps you signed in and stores
 * nothing: Google's refresh token lives only in an encrypted, HttpOnly cookie on your own device.
 *
 *   GET  /api/auth/login?return=/path[&scope=gmail][&hint=email]  -> redirect to Google
 *   GET  /api/auth/callback?code&state                            -> set cookie, back to the app
 *   GET  /api/auth/token                                           -> fresh access token (JSON)
 *   POST /api/auth/logout                                          -> revoke + clear cookie
 *
 * Needs env: VITE_GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (the cookie key is derived from it).
 * Plain Node, no dependencies, so it can ship as a prebuilt function.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

const RT_COOKIE = "__Host-tg_rt";
const STATE_COOKIE = "__Host-tg_state";
const HALF_YEAR = 60 * 60 * 24 * 182;

export const BASE_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive.appdata",
];
export const GMAIL_SEND = "https://www.googleapis.com/auth/gmail.send";

// ---------- small helpers ----------
const b64u = (buf) => Buffer.from(buf).toString("base64url");
const fromB64u = (s) => Buffer.from(s, "base64url");

function config(env = process.env) {
  const clientId = env.VITE_GOOGLE_CLIENT_ID || env.GOOGLE_CLIENT_ID || "";
  const clientSecret = env.GOOGLE_CLIENT_SECRET || "";
  if (!clientId || !clientSecret) return null;
  const key = Buffer.from(hkdfSync("sha256", clientSecret, "together-auth", "cookie-key-v1", 32));
  return { clientId, clientSecret, key };
}

export function seal(key, data) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify(data), "utf8"), c.final()]);
  return b64u(Buffer.concat([iv, body, c.getAuthTag()]));
}

export function unseal(key, value) {
  try {
    const raw = fromB64u(value);
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(raw.length - 16);
    const d = createDecipheriv("aes-256-gcm", key, iv);
    d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString("utf8"));
  } catch {
    return null;
  }
}

export function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const cookie = (name, value, maxAge) =>
  `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

/** Only same-app paths: "/x" but never "//evil.com" or "/\\evil". */
export const safeReturn = (p) => (typeof p === "string" && /^\/(?![/\\])/.test(p) ? p : "/");

function origin(req) {
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const proto = req.headers["x-forwarded-proto"] || "https";
  return `${proto}://${host}`;
}

function send(res, status, body, headers = {}) {
  res.statusCode = status;
  for (const [k, v] of Object.entries({ "Cache-Control": "no-store", ...headers })) res.setHeader(k, v);
  if (body === undefined) return res.end();
  if (typeof body === "object") {
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify(body));
  }
  res.end(body);
}

async function googleToken(params, fetchImpl) {
  const r = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
  return { ok: r.ok, data: await r.json().catch(() => ({})) };
}

// ---------- the handler ----------
export async function handle(req, res, { env = process.env, fetchImpl = fetch } = {}) {
  const url = new URL(req.url, "http://x");
  const action = url.searchParams.get("action") || url.pathname.split("/").pop();
  const cfg = config(env);
  if (!cfg) return send(res, 501, { error: "not_configured" });
  const cookies = parseCookies(req.headers.cookie);
  const session = cookies[RT_COOKIE] ? unseal(cfg.key, cookies[RT_COOKIE]) : null;
  const redirectUri = `${origin(req)}/api/auth/callback`;

  if (action === "login") {
    const wantGmail = url.searchParams.get("scope") === "gmail";
    const force = url.searchParams.get("force") === "1";
    const nonce = b64u(randomBytes(16));
    const state = seal(cfg.key, { nonce, ret: safeReturn(url.searchParams.get("return")), gmail: wantGmail, force });
    const p = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: [...BASE_SCOPES, ...(wantGmail ? [GMAIL_SEND] : [])].join(" "),
      access_type: "offline",
      include_granted_scopes: "true",
      state: nonce,
    });
    // A refresh token is only handed out with consent; ask for it when this device has none yet.
    if (!session || wantGmail || force) p.set("prompt", "consent");
    const hint = url.searchParams.get("hint") || session?.email;
    if (hint) p.set("login_hint", hint);
    return send(res, 302, undefined, {
      Location: `https://accounts.google.com/o/oauth2/v2/auth?${p}`,
      "Set-Cookie": cookie(STATE_COOKIE, state, 600),
    });
  }

  if (action === "callback") {
    const st = cookies[STATE_COOKIE] ? unseal(cfg.key, cookies[STATE_COOKIE]) : null;
    const got = url.searchParams.get("state") || "";
    const clear = cookie(STATE_COOKIE, "", 0);
    if (!st || got.length !== st.nonce.length || !timingSafeEqual(Buffer.from(got), Buffer.from(st.nonce)))
      return send(res, 302, undefined, { Location: "/login?error=state", "Set-Cookie": clear });
    if (url.searchParams.get("error"))
      return send(res, 302, undefined, { Location: `/login?error=${encodeURIComponent(url.searchParams.get("error"))}`, "Set-Cookie": clear });
    const { ok, data } = await googleToken(
      { code: url.searchParams.get("code") || "", client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" },
      fetchImpl,
    );
    if (!ok) return send(res, 302, undefined, { Location: "/login?error=exchange", "Set-Cookie": clear });
    const refresh = data.refresh_token || session?.rt;
    if (!refresh) {
      // Google skipped the refresh token (already granted elsewhere): ask once more with consent.
      if (st.force) return send(res, 302, undefined, { Location: "/login?error=no_refresh", "Set-Cookie": clear });
      return send(res, 302, undefined, { Location: `/api/auth/login?force=1&return=${encodeURIComponent(st.ret)}`, "Set-Cookie": clear });
    }
    const email = emailFromIdToken(data.id_token) || session?.email || "";
    return send(res, 302, undefined, {
      Location: st.ret,
      "Set-Cookie": [clear, cookie(RT_COOKIE, seal(cfg.key, { rt: refresh, email }), HALF_YEAR)],
    });
  }

  if (action === "token") {
    if (!session?.rt) return send(res, 401, { error: "signed_out" });
    const { ok, data } = await googleToken(
      { refresh_token: session.rt, client_id: cfg.clientId, client_secret: cfg.clientSecret, grant_type: "refresh_token" },
      fetchImpl,
    );
    if (!ok) {
      const gone = data.error === "invalid_grant";
      return send(res, gone ? 401 : 502, { error: gone ? "signed_out" : "google_unavailable" }, gone ? { "Set-Cookie": cookie(RT_COOKIE, "", 0) } : {});
    }
    return send(res, 200, { access_token: data.access_token, expires_in: data.expires_in, scope: data.scope, email: session.email });
  }

  if (action === "logout") {
    if (req.method !== "POST") return send(res, 405, { error: "method" });
    if (session?.rt) await fetchImpl(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(session.rt)}`, { method: "POST" }).catch(() => undefined);
    return send(res, 204, undefined, { "Set-Cookie": cookie(RT_COOKIE, "", 0) });
  }

  return send(res, 404, { error: "not_found" });
}

function emailFromIdToken(idToken) {
  try {
    return JSON.parse(fromB64u(String(idToken).split(".")[1]).toString("utf8")).email || "";
  } catch {
    return "";
  }
}

export default function handler(req, res) {
  return handle(req, res).catch(() => send(res, 500, { error: "server" }));
}
