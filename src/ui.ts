// Everything drawn over the 3D view: title, numbers, legend, timeline, labels, hover card, gallery picker,
// and for profile cities the city report, the neighbouring cities and the comparison table.
import * as THREE from "three";
import type { City, CityFile, GalleryEntry, Mode, Profile } from "./types";
import { ageLevel, type Building, type World } from "./world/context";
import type { Sight } from "./world/train";
import { cityRank, features, languageColour, languageOf } from "./profile";
import { repoHeight } from "./world/town";

const $ = (id: string) => document.getElementById(id)!;
const fmt = (n: number) => n.toLocaleString("en-US");
const mon = (s: string) => new Date(s + "T00:00:00").toLocaleDateString("en-GB", { month: "short", year: "numeric" });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const AGE = ["untouched for 8+ years", "last changed 4–8 years ago", "last changed 2–4 years ago", "changed in the last 2 years", "changed in the last year"];
const who = (p: Profile) => p.name || p.login;

/** "expressjs/express" → "Express"; "vuejs/core" → "Vue core" when the repo name alone says little */
function cityTitle(name: string) {
  const [owner, repo = owner] = name.split("/");
  const generic = ["core", "main", "app", "src", "monorepo"].includes(repo.toLowerCase());
  const word = generic ? `${owner.replace(/js$/i, "")} ${repo}` : repo;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** the menu of famous projects; current() = the slug of the city on screen */
export function setupGallery(list: GalleryEntry[], current: () => string, onPick: (slug: string) => void) {
  const btn = $("picker") as HTMLButtonElement, box = $("gallery"), ul = box.querySelector("ul")!;
  if (list.length < 2) return; // local mode has no gallery
  $("famous").hidden = false;
  ul.innerHTML = list.map((g) => `<li><button role="option" data-slug="${esc(g.slug)}" aria-selected="false"><span class="n">${esc(g.name)}</span><span class="c mono">${fmt(g.files)} files<span class="more"> · ${fmt(g.commits)} commits</span></span></button></li>`).join("");
  const close = () => { box.hidden = true; btn.setAttribute("aria-expanded", "false"); };
  btn.addEventListener("click", () => {
    if (!box.hidden) { close(); return; }
    for (const o of ul.querySelectorAll("button")) o.setAttribute("aria-selected", String(o.dataset.slug === current()));
    box.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    (ul.querySelector('[aria-selected="true"]') as HTMLElement | null)?.focus();
  });
  ul.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    close();
    onPick(b.dataset.slug!);
  });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !box.hidden) { close(); btn.focus(); } });
  addEventListener("pointerdown", (e) => { if (!box.hidden && !(e.target as HTMLElement).closest("#famous")) close(); });
}

/** the name the city goes by */
export const nameOf = (city: City) => (city.profile ? `${who(city.profile)}’s city` : `${cityTitle(city.name)}, as a city`);

/** where a building leads: the repo, or the file, on GitHub (null when it stands for neither, or the repo is not there) */
export function addressOf(city: City, b: Building): string | null {
  const url = city.profile ? city.profile.repos.find((r) => r.name === b.file.path)?.url : city.url ? `${city.url}/blob/HEAD/${b.file.path.split("/").map(encodeURIComponent).join("/")}` : null;
  return url?.startsWith("https://github.com/") ? url : null;
}

/** the small line over the title: where this city comes from, as a link when it is on the web */
function showAddress(text: string, href: string | null) {
  const a = $("repo-url") as HTMLAnchorElement;
  a.textContent = text;
  if (href && /^https?:\/\//.test(href)) a.href = href; else a.removeAttribute("href");
}

export function showCity(city: City, w: World, mode: Mode, unlockAll = false, backTo: string | null = null) {
  const p = city.profile;
  document.body.classList.toggle("profile", !!p);
  $("ride-open").hidden = !w.train;
  if (p) {
    showAddress(`github.com/${p.login}`, `https://github.com/${encodeURIComponent(p.login)}`);
    $("city-name").textContent = nameOf(city);
    document.title = `${who(p)}’s city · Repopolis`;
    $("sub").textContent = `A ${cityRank(p).name.toLowerCase()} of ${fmt(p.contributions.total)} contributions · on GitHub since ${mon(p.joined)} · every building is a repo`;
    $("key").innerHTML = (mode === "day"
      ? `<div><b>Height</b> = commits · <b>footprint</b> = size of the code</div>`
      : `<div><i style="background:#ffd394"></i><b>Lit windows</b> pushed to in the last 2 years</div><div><b>Height</b> = commits · <b>footprint</b> = size of the code</div>`)
      + `<div>The band on a roof is the repo's main language · a house = 16 contributions, an apartment building = 200</div>`
      + `<div class="when-history">Replaying: a repo rises from the month it was created; houses appear as the contributions were made.</div>`;
    showReport(city, unlockAll);
    showNeighbours(p, backTo);
  } else {
    showAddress(city.url ? city.url.replace(/^https?:\/\//, "") : city.name, city.url);
    $("city-name").textContent = nameOf(city);
    document.title = `${cityTitle(city.name)} as a city · Repopolis`;
    $("sub").textContent = `${mon(city.first)} – ${mon(city.last)} · ${w.buildings.length < city.files.length ? `a ${cityRank(city).name.toLowerCase()} built from its ${w.buildings.length} busiest files` : "every building is a file"}`;
    $("key").innerHTML = (mode === "day" ? "" : `<div><i style="background:#ffd394"></i><b>Lit windows</b> changed in the last 2 years</div>`)
      + `<div><b>Height</b> = how often a file changed · <b>footprint</b> = its size</div>`
      + `<div>The band on a roof is the file's language · a house = 16 commits, an apartment building = 200</div>`
      + `<div class="when-history">Replaying: a file rises from the day it was created; houses appear as the commits were made. Files deleted since aren't shown.</div>`;
    showReport(city, unlockAll);
    $("neighbours").hidden = $("travel").hidden = true;
  }
  showNumbers(city, w, city.commits, city.files.length, null);
  drawTimeline(city);
  makeTags(city, w);
}

/** the three numbers in the header; recent = null means "work it out for today" */
export function showNumbers(city: City, w: World, commits: number, files: number, recent: number | null) {
  const r = recent ?? city.files.filter((f) => ageLevel(w, f.last) >= 3).length;
  $("nums").innerHTML = city.profile
    ? `<div><b>${fmt(commits)}</b>contributions</div><div><b>${fmt(files)}</b>repos</div><div><b>${fmt(r)}</b>worked on in 2 yrs</div>`
    : `<div><b>${fmt(commits)}</b>commits</div><div><b>${fmt(files)}</b>files</div><div><b>${fmt(r)}</b>changed in 2 yrs</div>`;
}

/** what the city has earned, and how far it is from the rest */
function showReport(city: City, unlockAll: boolean) {
  const box = $("report") as HTMLDetailsElement, rank = cityRank(city), list = features(city);
  const rows = list.map((f) => f.unlocked
    ? `<li class="on"><span>${f.name}</span><em>${f.level || "built"} · ${f.show || fmt(f.have)} ${f.unit}</em></li>`
    : `<li><span>${f.name}</span><em>${fmt(f.have)} of ${fmt(f.need)} ${f.unit}</em><i style="width:${Math.min(100, (f.have / f.need) * 100).toFixed(1)}%"></i></li>`).join("");
  const locked = list.some((f) => !f.unlocked);
  // open on a wide screen, folded to one line on a narrow one (the visitor's own choice is kept after that)
  if (!box.dataset.set) { box.open = innerWidth >= 1000; box.dataset.set = "1"; }
  box.innerHTML = `<summary><h2>City report</h2><b>${rank.name}</b></summary>
    <p class="rank">${rank.next ? `Becomes a ${rank.next.name.toLowerCase()} at ${fmt(rank.next.at)} ${city.profile ? "contributions" : "commits"}` : "The largest size there is"}</p>
    <ul>${rows}</ul>
    ${locked ? `<button id="unlock" aria-pressed="${unlockAll}">${unlockAll ? "Back to what is earned" : "Preview with everything built"}</button>` : ""}`;
  box.hidden = false;
}

/** where you can travel from here: the people this profile follows, and the city you came from */
function showNeighbours(p: Profile, backTo: string | null) {
  const box = $("neighbours");
  const others = p.neighbours.filter((n) => n.login.toLowerCase() !== (backTo || "").toLowerCase()).slice(0, 7);
  $("travel").hidden = !others.length && !backTo;
  if (!others.length && !backTo) { box.hidden = true; return; }
  const back = backTo ? `<li><button data-visit="${esc(backTo)}">&larr; Back to ${esc(backTo)}</button><button class="cmp" data-compare="${esc(backTo)}">compare</button></li>` : "";
  box.innerHTML = `<h2>Travel to another city${others.length ? ` <span>people ${esc(who(p))} follows</span>` : ""}</h2><ul>${back}${others.map((n) =>
    `<li><button data-visit="${esc(n.login)}"><img src="${esc(n.avatar)}&s=44" width="22" height="22" alt="" loading="lazy" referrerpolicy="no-referrer" />${esc(n.login)}</button><button class="cmp" data-compare="${esc(n.login)}">compare</button></li>`).join("")}</ul><p id="near-note" role="status"></p>`;
  box.hidden = false;
}

/** two cities side by side, as numbers */
export function showCompare(a: Profile, b: Profile) {
  const dlg = $("compare") as HTMLDialogElement;
  const tallest = (p: Profile) => { const r = [...p.repos].sort((x, y) => y.commits - x.commits)[0]; return r ? { text: `${esc(r.name)} · ${Math.round(repoHeight(r.commits))} m`, n: r.commits } : { text: "none", n: 0 }; };
  const built = (p: Profile) => features(p).filter((f) => f.unlocked);
  const stars = (p: Profile) => p.repos.reduce((s, r) => s + r.stars, 0);
  const num = (label: string, x: number, y: number, tx = fmt(x), ty = fmt(y)) => `<tr><th scope="row">${label}</th><td class="${x > y ? "more" : ""}">${tx}</td><td class="${y > x ? "more" : ""}">${ty}</td></tr>`;
  const rankNo = (p: Profile) => cityRank(p).next?.at ?? Infinity; // the same for two cities of the same size
  const ta = tallest(a), tb = tallest(b), ba = built(a), bb = built(b);
  dlg.innerHTML = `<form method="dialog"><button class="x" aria-label="Close">&times;</button></form>
    <h2>Two cities</h2>
    <table><thead><tr><td></td><th scope="col">${esc(who(a))}</th><th scope="col">${esc(who(b))}</th></tr></thead><tbody>
      ${num("Size of city", rankNo(a), rankNo(b), cityRank(a).name, cityRank(b).name)}
      ${num("Contributions, all time", a.contributions.total, b.contributions.total)}
      ${num("Contributions, last 12 months", a.contributions.lastYear, b.contributions.lastYear)}
      ${num("Active weeks, of the last 52", Math.min(52, a.contributions.activeWeeks), Math.min(52, b.contributions.activeWeeks))}
      ${num("Public repos", a.repos.length, b.repos.length)}
      ${num("Tallest tower", ta.n, tb.n, ta.text, tb.text)}
      ${num("Stars", stars(a), stars(b))}
      ${num("Followers", a.followers, b.followers)}
      ${num("Landmarks built", ba.length, bb.length, `${ba.length} of 6${ba.length ? `<small>${ba.map((f) => f.name).join(", ")}</small>` : ""}`, `${bb.length} of 6${bb.length ? `<small>${bb.map((f) => f.name).join(", ")}</small>` : ""}`)}
      ${num("On GitHub since", -Date.parse(a.joined), -Date.parse(b.joined), mon(a.joined), mon(b.joined))}
    </tbody></table>
    <p class="m">A tower's height comes from its commits and is measured the same way in every city.</p>`;
  if (!dlg.open) dlg.showModal();
}

function drawTimeline(city: City) {
  const cv = $("bars") as HTMLCanvasElement, W = cv.clientWidth, H = 36;
  cv.width = W * devicePixelRatio; cv.height = H * devicePixelRatio;
  const g = cv.getContext("2d")!;
  g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  g.clearRect(0, 0, W, H);
  const m0 = new Date(city.first.slice(0, 7) + "-01T00:00:00"), m1 = new Date(city.last.slice(0, 7) + "-01T00:00:00");
  const span = (m1.getFullYear() - m0.getFullYear()) * 12 + m1.getMonth() - m0.getMonth() + 1;
  const by = Object.fromEntries(city.months), peak = Math.max(1, ...city.months.map((m) => m[1]));
  for (let i = 0; i < span; i++) {
    const dt = new Date(m0.getFullYear(), m0.getMonth() + i, 1);
    const v = by[`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`] || 0;
    const hh = v ? 2 + Math.sqrt(v / peak) * (H - 3) : 1;
    g.fillStyle = v ? "rgba(255,211,154,.9)" : "rgba(255,255,255,.15)";
    g.fillRect((i / span) * W, H - hh, Math.max(W / span - 1, 1), hh);
  }
  // year labels sit under the January of their year; the last year is always shown
  const y0 = m0.getFullYear(), y1 = m1.getFullYear(), step = Math.max(1, Math.ceil((y1 - y0 + 1) / 10));
  const yrs: string[] = [];
  let next = Infinity; // where the label to the right starts: skip a year that would touch it
  for (let y = y1; y >= y0; y -= step) {
    const i = Math.max(0, (y - y0) * 12 - m0.getMonth());
    if (next - (i / span) * W < 34) continue;
    next = (i / span) * W;
    yrs.push(`<span style="left:${((i / span) * 100).toFixed(2)}%">${y}</span>`);
  }
  $("yrs").innerHTML = yrs.reverse().join("");
  $("now").textContent = mon(city.last);
  cv.setAttribute("aria-label", city.profile ? "Contributions per month" : "Commits per month");
}

// two labels on the busiest buildings, drawn as leader lines
let tags: { b: Building; el: HTMLElement }[] = [];
function makeTags(city: City, w: World) {
  const box = $("tags");
  box.innerHTML = "";
  const top = [...w.buildings].sort((a, b) => b.file.commits - a.file.commits).slice(0, 2);
  tags = top.map((b) => {
    const f = b.file, el = document.createElement("div");
    el.className = "tag";
    el.innerHTML = `<div class="line"></div><div class="box"><div class="n mono">${esc(f.path.slice(f.path.lastIndexOf("/") + 1))}</div><div class="d"><em>${fmt(f.commits)}</em> commits · since ${mon(f.born)}</div></div>`;
    box.append(el);
    return { b, el };
  });
  void city;
}
const v = new THREE.Vector3();
export function placeTags(camera: THREE.Camera, hidden = false) {
  $("tags").hidden = hidden;
  if (hidden) return;
  // the second label climbs higher when it would sit on top of the first
  const placed: { x: number; y: number; w: number }[] = [];
  // and no label runs in under the panels: its words go to the other side, or it is left out
  const words = ["city-name", "sub"].map((id) => { const r = document.createRange(); r.selectNodeContents($(id)); return r.getBoundingClientRect(); }); // the text itself, not its full-width line
  const panels = [...words, ...[...document.querySelectorAll("#go input, #go button, .nums, .report, .near")].map((e) => e.getBoundingClientRect())].filter((r) => r.width);
  const covered = (x: number, y: number, w: number) => panels.some((r) => x < r.right + 6 && x + w > r.left - 6 && y - 12 < r.bottom && y + 36 > r.top);
  for (const { b, el } of tags) {
    v.copy(b.top).project(camera);
    el.style.display = v.z > 1 ? "none" : "";
    const x = ((v.x + 1) / 2) * innerWidth, y = ((1 - v.y) / 2) * innerHeight, w = (el.lastElementChild as HTMLElement).offsetWidth + 10;
    let rise = 70;
    for (const p of placed) if (x - w < p.x + p.w && p.x - p.w < x + w && Math.abs(y - rise - p.y) < 48) rise = Math.max(rise, y - p.y + 52);
    placed.push({ x, y: y - rise, w });
    const right = x + w + 12 <= innerWidth && !covered(x, y - rise, w), left = !right && x - w > 12 && !covered(x - w, y - rise, w);
    if (!right && !left) el.style.display = "none";
    (el.lastElementChild as HTMLElement).style.left = left ? `${-w}px` : ""; // no room on the right: the words go on the left
    el.style.left = `${x}px`;
    el.style.top = `${y - rise}px`;
    (el.firstElementChild as HTMLElement).style.height = `${rise}px`;
  }
}

/** one line about something passing the train: a repo (or file), a landmark, or streets of homes */
export function passing(city: City, w: World, s: Sight): string {
  const line = (side: string, name: string, about: string, mono = false) => `<span>${side}</span><b${mono ? ' class="mono"' : ""}>${name}</b><small>${about}</small>`;
  if (s.building !== undefined) {
    const f = w.buildings[s.building].file, language = languageOf(city, f.path);
    return line("On your right", esc(f.path.slice(f.path.lastIndexOf("/") + 1)), `<em>${fmt(f.commits)}</em> commit${f.commits === 1 ? "" : "s"}${language ? ` · ${esc(language)}` : ""} · since ${mon(f.born)}`, true);
  }
  const unit = city.profile ? "contributions" : "commits";
  if (s.homes) return line("On your right", s.homes === "houses" ? "Houses" : "Apartment buildings", `one for every ${s.homes === "houses" ? 16 : 200} ${unit}`);
  const f = features(city).find((x) => x.key === s.feature)!;
  return line("On your left", f.name, f.unlocked ? `${f.key === "windfarm" && f.level ? `${f.level} · ` : ""}${f.show || fmt(f.have)} ${f.unit}` : `a preview: ${fmt(f.have)} of ${fmt(f.need)} ${f.unit}`);
}

export function describeBuilding(city: City, w: World, b: Building) {
  const f: CityFile = b.file;
  const repo = city.profile?.repos.find((r) => r.name === f.path);
  if (repo) {
    const more = repo.branches - 1;
    return [
      `<div class="p mono"><i class="lang" style="background:${languageColour(repo.language)}"></i>${esc(repo.name)}</div>`,
      repo.description ? `<div class="m">${esc(repo.description)}</div>` : "",
      `<div><em>${fmt(repo.commits)}</em> commits · ${kb(f.size)}${repo.language ? ` · ${esc(repo.language)}` : ""}${repo.stars ? ` · ${fmt(repo.stars)} stars` : ""}</div>`,
      `<div class="m">${mon(f.born)} – ${mon(f.last)} · ${AGE[ageLevel(w, f.last)].replace("changed", "pushed to")}</div>`,
      more > 0 ? `<div class="m">${more} more branch${more > 1 ? "es" : ""}: the small building${more > 1 ? "s" : ""} behind it</div>` : "",
    ].join("");
  }
  const author = f.top >= 0 && city.authors[f.top] ? city.authors[f.top].name : null;
  const lines = [
    `<div class="p mono">${esc(f.path)}</div>`,
    `<div><em>${fmt(f.commits)}</em> commits · ${kb(f.size)}</div>`,
    `<div class="m">${mon(f.born)} – ${mon(f.last)} · ${AGE[ageLevel(w, f.last)]}</div>`,
  ];
  if (author) lines.push(`<div class="m">Most changes by ${esc(author)}</div>`);
  return lines.join("");
}
