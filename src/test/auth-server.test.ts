// @vitest-environment node
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS module without types
import { handle, safeReturn, seal, unseal, parseCookies } from "../../server/auth.mjs";

const env = {
  VITE_GOOGLE_CLIENT_ID: "cid.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "secret",
};
type Res = {
  statusCode: number;
  headers: Record<string, string | string[]>;
  body: string;
  setHeader(k: string, v: string | string[]): void;
  end(b?: string): void;
};
const mkRes = (): Res => ({
  statusCode: 0,
  headers: {},
  body: "",
  setHeader(k, v) {
    this.headers[k.toLowerCase()] = v;
  },
  end(b) {
    this.body = b ?? "";
  },
});
const mkReq = (url: string, cookie = "", method = "GET") => ({
  url,
  method,
  headers: { host: "our-together.vercel.app", "x-forwarded-proto": "https", cookie },
});
const cookiesFrom = (res: Res) =>
  ([] as string[])
    .concat(res.headers["set-cookie"] ?? [])
    .map((c) => c.split(";")[0]!)
    .join("; ");

describe("auth server", () => {
  it("refuses politely when not configured", async () => {
    const res = mkRes();
    await handle(mkReq("/api/auth/token"), res, { env: {} });
    expect(res.statusCode).toBe(501);
  });

  it("only returns to app paths", () => {
    expect(safeReturn("/join/abc")).toBe("/join/abc");
    expect(safeReturn("//evil.com")).toBe("/");
    expect(safeReturn("/\\evil.com")).toBe("/");
    expect(safeReturn("https://evil.com")).toBe("/");
  });

  it("full sign-in: login -> callback -> token -> logout", async () => {
    // 1. login redirects to Google with offline access and consent (no session yet)
    const r1 = mkRes();
    await handle(mkReq("/api/auth/login?return=/join/sheet123"), r1, { env });
    expect(r1.statusCode).toBe(302);
    const google = new URL(String(r1.headers["location"]));
    expect(google.hostname).toBe("accounts.google.com");
    expect(google.searchParams.get("access_type")).toBe("offline");
    expect(google.searchParams.get("prompt")).toBe("consent");
    expect(google.searchParams.get("redirect_uri")).toBe(
      "https://our-together.vercel.app/api/auth/callback",
    );
    expect(google.searchParams.get("scope")).not.toContain("gmail");
    const state = google.searchParams.get("state")!;

    // 2. callback exchanges the code, sets the encrypted cookie, returns to the invite path
    const idToken = `x.${Buffer.from(JSON.stringify({ email: "julix@gmail.com" })).toString("base64url")}.y`;
    const fakeGoogle = async (u: string, init?: RequestInit) => {
      const body = new URLSearchParams(String(init?.body ?? ""));
      if (u.includes("/token") && body.get("grant_type") === "authorization_code")
        return new Response(
          JSON.stringify({
            access_token: "at1",
            refresh_token: "rt1",
            expires_in: 3599,
            id_token: idToken,
          }),
        );
      if (u.includes("/token") && body.get("grant_type") === "refresh_token")
        return new Response(
          JSON.stringify({
            access_token: body.get("refresh_token") === "rt1" ? "at2" : "?",
            expires_in: 3599,
            scope: "x",
          }),
        );
      return new Response("{}");
    };
    const r2 = mkRes();
    await handle(mkReq(`/api/auth/callback?code=abc&state=${state}`, cookiesFrom(r1)), r2, {
      env,
      fetchImpl: fakeGoogle,
    });
    expect(r2.statusCode).toBe(302);
    expect(r2.headers["location"]).toBe("/join/sheet123");
    const setCookies = ([] as string[]).concat(r2.headers["set-cookie"]!);
    const rt = setCookies.find((c) => c.startsWith("__Host-tg_rt="))!;
    expect(rt).toContain("HttpOnly");
    expect(rt).toContain("Secure");
    expect(rt).not.toContain("rt1"); // the refresh token is encrypted, never readable in the cookie

    // 3. token renews silently from the cookie
    const r3 = mkRes();
    await handle(mkReq("/api/auth/token", cookiesFrom(r2)), r3, { env, fetchImpl: fakeGoogle });
    expect(r3.statusCode).toBe(200);
    expect(JSON.parse(r3.body)).toMatchObject({ access_token: "at2", email: "julix@gmail.com" });
    expect(r3.headers["cache-control"]).toBe("no-store");

    // 4. logout clears it
    const r4 = mkRes();
    await handle(mkReq("/api/auth/logout", cookiesFrom(r2), "POST"), r4, {
      env,
      fetchImpl: fakeGoogle,
    });
    expect(r4.statusCode).toBe(204);
    expect(String(r4.headers["set-cookie"])).toContain("Max-Age=0");
  });

  it("rejects a callback with a wrong state", async () => {
    const r1 = mkRes();
    await handle(mkReq("/api/auth/login"), r1, { env });
    const r2 = mkRes();
    await handle(mkReq("/api/auth/callback?code=abc&state=forged", cookiesFrom(r1)), r2, { env });
    expect(r2.headers["location"]).toBe("/login?error=state");
  });

  it("signed out when there is no cookie or Google revoked access", async () => {
    const r1 = mkRes();
    await handle(mkReq("/api/auth/token"), r1, { env });
    expect(r1.statusCode).toBe(401);
    const { hkdfSync } = await import("node:crypto");
    const key = Buffer.from(hkdfSync("sha256", "secret", "together-auth", "cookie-key-v1", 32));
    const c = `__Host-tg_rt=${encodeURIComponent(seal(key, { rt: "dead" }))}`;
    const r2 = mkRes();
    await handle(mkReq("/api/auth/token", c), r2, {
      env,
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }),
    });
    expect(r2.statusCode).toBe(401);
    expect(String(r2.headers["set-cookie"])).toContain("Max-Age=0");
    expect(unseal(key, "garbage")).toBeNull();
    expect(parseCookies("a=1; b=x%20y")).toEqual({ a: "1", b: "x y" });
  });
});
