// After `vite build`: the app is a static shell (everything runs on the phone), plus one tiny
// function, /api/auth, that keeps you signed in with Google. No server rendering, no stored data.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const vercel = ".vercel/output";
if (existsSync(`${vercel}/config.json`)) {
  const config = JSON.parse(readFileSync(`${vercel}/config.json`, "utf8"));
  // Every page is served by the prebuilt app shell.
  config.routes = config.routes.map((r) => (r.dest === "/__server" ? { src: "/(.*)", dest: "/_shell.html" } : r));
  // /api/auth/<action> -> the sign-in function (before the filesystem and the shell fallback).
  config.routes.unshift({ src: "^/api/auth/(login|callback|token|logout)$", dest: "/api/auth?action=$1" });
  writeFileSync(`${vercel}/config.json`, JSON.stringify(config, null, 2));

  rmSync(`${vercel}/functions/__server.func`, { recursive: true, force: true });
  const fn = `${vercel}/functions/api/auth.func`;
  mkdirSync(fn, { recursive: true });
  copyFileSync("server/auth.mjs", `${fn}/index.mjs`);
  writeFileSync(`${fn}/package.json`, JSON.stringify({ type: "module" }));
  writeFileSync(
    `${fn}/.vc-config.json`,
    JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false }),
  );
  console.log("[static-shell] Static app shell + /api/auth sign-in function.");
}
for (const dir of [".output/public", `${vercel}/static`]) {
  if (existsSync(`${dir}/_shell.html`)) copyFileSync(`${dir}/_shell.html`, `${dir}/index.html`);
}
