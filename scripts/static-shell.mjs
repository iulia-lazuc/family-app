// After `vite build`: serve every page from the prebuilt app shell, with no server function.
// Everything (Google sign-in, the Sheet) runs on the phone, so there's nothing to render per request.
import { existsSync, readFileSync, writeFileSync, rmSync, copyFileSync } from "node:fs";

const vercel = ".vercel/output";
if (existsSync(`${vercel}/config.json`)) {
  const config = JSON.parse(readFileSync(`${vercel}/config.json`, "utf8"));
  config.routes = config.routes.map((r) => (r.dest === "/__server" ? { src: "/(.*)", dest: "/_shell.html" } : r));
  writeFileSync(`${vercel}/config.json`, JSON.stringify(config, null, 2));
  rmSync(`${vercel}/functions`, { recursive: true, force: true });
  console.log("[static-shell] Vercel output is now fully static.");
}
for (const dir of [".output/public", `${vercel}/static`]) {
  if (existsSync(`${dir}/_shell.html`)) copyFileSync(`${dir}/_shell.html`, `${dir}/index.html`);
}
