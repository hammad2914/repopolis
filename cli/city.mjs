// Reads a git repository's history and turns it into city.json: the only data the viewer needs.
// Nothing from inside the files is kept: just paths, sizes, commit counts, dates and author names.
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, basename } from "node:path";

export const CITY_VERSION = 1;

/** Turns "owner/repo", a GitHub URL or a local folder into { kind, url?, dir, name }. */
export function parseSource(input) {
  const gh = input.match(/^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  if (/^(https?:|git@)/.test(input) || (gh && !existsSync(input))) {
    const url = /^(https?:|git@)/.test(input) ? input : `https://github.com/${gh[1]}/${gh[2]}`;
    const m = url.match(/[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
    const name = m ? `${m[1]}/${m[2]}` : basename(url);
    return { kind: "remote", url: url.replace(/\/$/, ""), name };
  }
  const dir = resolve(input);
  if (!existsSync(join(dir, ".git")) && !existsSync(join(dir, "HEAD"))) throw new Error(`Not a git repository: ${dir}`);
  return { kind: "local", dir, name: basename(dir) };
}

const git = (dir, args) => execFileSync("git", ["-c", "core.quotepath=off", ...args], { cwd: dir, encoding: "utf8", maxBuffer: 1 << 30 });

/** Clones (or refreshes) a remote repo into a cache folder. Blob contents are only fetched for the latest version. */
export function fetchRemote(src, log = () => {}) {
  const dir = join(tmpdir(), "repopolis-cache", src.name.replace(/[^\w.-]+/g, "__"));
  if (existsSync(join(dir, ".git"))) {
    log(`Updating ${src.name}…`);
    git(dir, ["fetch", "--quiet", "--filter=blob:none", "origin"]);
    git(dir, ["reset", "--quiet", "--hard", "FETCH_HEAD"]);
  } else {
    log(`Cloning ${src.name} (history only, no old file contents)…`);
    mkdirSync(dir, { recursive: true });
    execFileSync("git", ["clone", "--quiet", "--filter=blob:none", "--single-branch", src.url, dir], { stdio: ["ignore", "ignore", "inherit"] });
  }
  return dir;
}

function readFiles(dir) {
  // "<mode> <type> <object> <size>\t<path>" separated by NUL
  const out = git(dir, ["ls-tree", "-r", "-l", "-z", "HEAD"]);
  const files = new Map();
  for (const entry of out.split("\0")) {
    if (!entry) continue;
    const tab = entry.indexOf("\t"), [, type, , size] = entry.slice(0, tab).split(/\s+/);
    if (type !== "blob") continue; // skip submodules
    files.set(entry.slice(tab + 1), { path: entry.slice(tab + 1), size: Number(size) || 0, commits: 0, born: null, last: null, authors: new Map() });
  }
  return files;
}

/** Streams `git log` so even very large histories don't need to fit in memory at once. */
function readHistory(dir, files, onProgress) {
  return new Promise((done, fail) => {
    const p = spawn("git", ["-c", "core.quotepath=off", "log", "--no-renames", "--name-only", "--format=%x01%aI%x02%aN%x02%aE"], { cwd: dir });
    const months = new Map(), people = new Map();
    let total = 0, first = null, last = null, cur = null;
    p.stderr.on("data", () => {});
    createInterface({ input: p.stdout, crlfDelay: Infinity }).on("line", (line) => {
      if (line.startsWith("\x01")) {
        const [date, name, email] = line.slice(1).split("\x02");
        const day = date.slice(0, 10), month = date.slice(0, 7);
        total++; months.set(month, (months.get(month) || 0) + 1);
        if (!first || day < first) first = day;
        if (!last || day > last) last = day;
        const key = (email || name).toLowerCase();
        const person = people.get(key) || { names: new Map(), email: email.toLowerCase(), commits: 0 };
        person.commits++; person.names.set(name, (person.names.get(name) || 0) + 1); people.set(key, person);
        cur = { day, key };
        if (total % 2000 === 0) onProgress(total);
        return;
      }
      if (!line || !cur) return;
      const f = files.get(line);
      if (!f) return; // deleted or renamed away since
      f.commits++;
      if (!f.born || cur.day < f.born) f.born = cur.day;
      if (!f.last || cur.day > f.last) f.last = cur.day;
      f.authors.set(cur.key, (f.authors.get(cur.key) || 0) + 1);
    });
    p.on("error", fail);
    p.on("close", (code) => (code === 0 ? done({ total, first, last, months, people }) : fail(new Error(`git log exited with ${code}`))));
  });
}

/** One person can commit under several emails and spellings ("TJ" / "Tj"). Merge emails that share a name, ignoring case. */
function mergePeople(people) {
  const parent = new Map([...people.keys()].map((k) => [k, k]));
  const find = (k) => (parent.get(k) === k ? k : (parent.set(k, find(parent.get(k))), parent.get(k)));
  const byName = new Map();
  for (const [key, p] of people) for (const name of p.names.keys()) {
    const n = name.trim().toLowerCase();
    if (!n || n === "unknown") continue;
    if (byName.has(n)) parent.set(find(key), find(byName.get(n))); else byName.set(n, key);
  }
  const groups = new Map();
  for (const [key, p] of people) {
    const root = find(key), g = groups.get(root) || { names: new Map(), commits: 0 };
    g.commits += p.commits; for (const [n, c] of p.names) g.names.set(n, (g.names.get(n) || 0) + c);
    groups.set(root, g);
  }
  const list = [...groups.entries()].map(([root, g]) => {
    const name = [...g.names.entries()].sort((a, b) => b[1] - a[1])[0][0];
    return { root, name, commits: g.commits, bot: /\[bot\]$|^dependabot|^renovate|-bot$|^github-actions/i.test(name) };
  }).sort((a, b) => b.commits - a.commits);
  return { list, rootOf: find };
}

/** Builds the city data for a source. */
export async function buildCity(input, { log = () => {} } = {}) {
  const src = parseSource(input);
  const dir = src.kind === "remote" ? fetchRemote(src, log) : src.dir;
  const branch = git(dir, ["rev-parse", "--abbrev-ref", "HEAD"]).trim();
  const head = git(dir, ["rev-parse", "HEAD"]).trim();
  log("Reading files…");
  const files = readFiles(dir);
  log(`Reading history of ${files.size} files…`);
  const h = await readHistory(dir, files, (n) => log(`  ${n.toLocaleString("en-US")} commits read`));
  // files that only ever arrived through merge commits show no changes in `git log --name-only`; date them from a direct lookup
  const missed = [...files.values()].filter((f) => f.commits === 0);
  if (missed.length && missed.length < 2000) for (const f of missed) {
    const d = git(dir, ["log", "-1", "--diff-merges=first-parent", "--format=%aI", "--", f.path]).trim().slice(0, 10);
    if (d) { f.commits = 1; f.born = f.last = d; }
  }
  const { list, rootOf } = mergePeople(h.people);
  const index = new Map(list.map((p, i) => [p.root, i]));
  const authors = list.slice(0, 200).map(({ name, commits, bot }) => (bot ? { name, commits, bot } : { name, commits }));
  const out = [...files.values()].filter((f) => f.commits > 0).map((f) => {
    let top = -1, best = 0;
    const merged = new Map();
    for (const [k, c] of f.authors) { const i = index.get(rootOf(k)); merged.set(i, (merged.get(i) || 0) + c); }
    for (const [i, c] of merged) if (c > best && i < 200) { best = c; top = i; }
    return { path: f.path, size: f.size, commits: f.commits, born: f.born, last: f.last, top };
  }).sort((a, b) => (a.path < b.path ? -1 : 1));
  return {
    version: CITY_VERSION,
    name: src.name,
    url: src.url || null,
    branch, head,
    generatedAt: new Date().toISOString(),
    commits: h.total,
    first: h.first,
    last: h.last,
    months: [...h.months.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    authors,
    files: out,
  };
}
