import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { answer } from "./lib/answer.js";
import { parseLogin } from "./lib/github-profile.js";

/**
 * Link previews (LinkedIn, X, Slack…) need the full address of the preview image.
 * SITE_URL can set it; on Vercel and Cloudflare Pages the project's own address is used; otherwise it stays relative.
 */
function siteUrl(): Plugin {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  // Cloudflare gives the address of this one build (https://1a2b3c4d.name.pages.dev); the site itself lives at name.pages.dev
  const pages = /([a-z\d-]+\.pages\.dev)\/?$/.exec(process.env.CF_PAGES_URL || "")?.[1];
  const site = (process.env.SITE_URL || (vercel || pages ? `https://${vercel || pages}` : "")).replace(/\/$/, "");
  return { name: "site-url", transformIndexHtml: (html) => html.replaceAll("%SITE_URL%", site) };
}

/**
 * The profile service while working on this computer: the same lookup (lib/answer.js) that the live site does.
 * GITHUB_TOKEN is read from a .env.local file if there is one (never commit that file). Without a token GitHub
 * allows 60 requests an hour, so every answer is kept in .cache/profiles for a day.
 */
function profileApi(): Plugin {
  const serve = (token: string | undefined) => async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: unknown) => { res.statusCode = status; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(body)); };
    const login = parseLogin(new URL(req.url || "", "http://localhost").searchParams.get("user"));
    if (!login) return send(400, { error: "That does not look like a GitHub username" });
    const file = `.cache/profiles/${login.toLowerCase()}.json`;
    try { if (Date.now() - statSync(file).mtimeMs < 864e5) return send(200, JSON.parse(readFileSync(file, "utf8"))); } catch { /* not kept yet */ }
    const { status, body } = await answer(login, token);
    if (status === 200) {
      mkdirSync(".cache/profiles", { recursive: true });
      writeFileSync(file, JSON.stringify(body));
    }
    send(status, body);
  };
  return {
    name: "profile-api",
    configureServer(server) { server.middlewares.use("/api/profile", serve(loadEnv(server.config.mode, process.cwd(), "").GITHUB_TOKEN)); },
    configurePreviewServer(server) { server.middlewares.use("/api/profile", serve(loadEnv("production", process.cwd(), "").GITHUB_TOKEN)); },
  };
}

export default defineConfig({
  plugins: [siteUrl(), profileApi()],
  server: { port: 4990, strictPort: true },
  build: { target: "es2022", chunkSizeWarningLimit: 1200 },
});
