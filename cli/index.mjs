#!/usr/bin/env node
// repopolis <owner/repo | github-url | folder> [--out city.json] [--port 4990] [--no-open]
import { writeFileSync, mkdirSync, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, resolve, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { buildCity } from "./city.mjs";

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const has = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const out = flag("--out");
const port = Number(flag("--port") || 4990);
const noOpen = has("--no-open");
const source = args[0];

if (!source || source === "-h" || source === "--help") {
  console.log(`Repopolis: see a git repository as a living island city.

Usage:
  npx repopolis .                     your current repo
  npx repopolis <path-to-local-repo>
  npx repopolis <owner/repo>          e.g. npx repopolis expressjs/express
  npx repopolis <github-url>

Options:
  --out <file>   only write the city data to a file, don't open the viewer
  --port <n>     port for the local viewer (default 4990)
  --no-open      start the viewer but don't open a browser

Only file paths, sizes, commit counts, dates and author names are read. No file contents leave git,
and nothing is uploaded anywhere: the viewer runs on your machine.
`);
  process.exit(source ? 0 : 1);
}

const t0 = Date.now();
let city;
try {
  city = await buildCity(source, { log: (m) => console.log(m) });
} catch (e) {
  console.error(`\nCould not build the city: ${e.message}`);
  process.exit(1);
}
console.log(`\n${city.name}: ${city.files.length.toLocaleString("en-US")} files from ${city.commits.toLocaleString("en-US")} commits (${city.first} to ${city.last}), read in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

if (out) {
  const file = resolve(out);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(city));
  console.log(`Written ${file}`);
  process.exit(0);
}

// serve the built viewer with this one city
const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
if (!existsSync(join(dist, "index.html"))) {
  console.error(`The viewer isn't built (${dist} is missing). Run "npm run build" first, or use --out to save the data.`);
  process.exit(1);
}
const json = JSON.stringify(city);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".hdr": "application/octet-stream" };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path === "/cities/index.json") { res.writeHead(200, { "content-type": TYPES[".json"] }); return res.end("[]"); }
  if (path.startsWith("/cities/")) { res.writeHead(200, { "content-type": TYPES[".json"] }); return res.end(json); }
  let file = normalize(join(dist, path === "/" ? "index.html" : path));
  // the npm package leaves out the large sky photos to stay small; the 1k ones stand in for them
  if (file.endsWith(".hdr") && !file.endsWith("_1k.hdr") && !existsSync(file)) file = file.replace(/\.hdr$/, "_1k.hdr");
  if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end("Not found"); }
  res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
  res.end(readFileSync(file));
});
server.listen(port, "127.0.0.1", () => {
  const url = `http://localhost:${port}/?repo=${encodeURIComponent(city.name)}`;
  console.log(`\nYour city is ready: ${url}\nPress Ctrl+C to stop.`);
  if (noOpen) return;
  const cmd = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  spawn(cmd[0], cmd[1], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
});
server.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `Port ${port} is busy. Try --port ${port + 1}.` : e.message); process.exit(1); });
