// Builds city data for the gallery repos and writes public/cities/index.json.
// Usage: node scripts/build-gallery.mjs [owner/repo ...]   (no arguments = the whole list)
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { buildCity } from "../cli/city.mjs";

export const GALLERY = [
  "expressjs/express",
  "vitejs/vite",
  "sveltejs/svelte",
  "vuejs/core",
  "facebook/react",
  "tailwindlabs/tailwindcss",
  "axios/axios",
  "fastify/fastify",
  "lodash/lodash",
  "prettier/prettier",
];

const dir = new URL("../public/cities/", import.meta.url);
mkdirSync(dir, { recursive: true });
const slugOf = (name) => name.replace(/[^\w.-]+/g, "__");
const indexFile = new URL("index.json", dir);
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : GALLERY;
let failed = 0;

for (const repo of wanted) {
  const t0 = Date.now();
  try {
    const city = await buildCity(repo, { log: (m) => console.log(`[${repo}] ${m}`) });
    writeFileSync(new URL(`${slugOf(city.name)}.json`, dir), JSON.stringify(city));
    console.log(`[${repo}] ${city.files.length} files, ${city.commits} commits in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  } catch (e) {
    failed++;
    console.error(`[${repo}] failed: ${e.message}`);
  }
}

// the index lists every gallery repo that has data, in gallery order
const entries = [];
for (const repo of GALLERY) {
  const file = new URL(`${slugOf(repo)}.json`, dir);
  if (!existsSync(file)) continue;
  const c = JSON.parse(readFileSync(file, "utf8"));
  entries.push({ slug: slugOf(c.name), name: c.name, commits: c.commits, files: c.files.length, first: c.first, last: c.last });
}
writeFileSync(indexFile, JSON.stringify(entries, null, 2) + "\n");
console.log(`index.json: ${entries.length} cities`);
process.exit(failed ? 1 : 0);
