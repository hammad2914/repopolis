// Everything drawn over the 3D view: title, numbers, legend, timeline, labels, hover card, gallery picker.
import * as THREE from "three";
import type { City, CityFile, GalleryEntry, Mode } from "./types";
import type { Building, World } from "./world/context";
import { ageLevel } from "./world/city";

const $ = (id: string) => document.getElementById(id)!;
const fmt = (n: number) => n.toLocaleString("en-US");
const mon = (s: string) => new Date(s + "T00:00:00").toLocaleDateString("en-GB", { month: "short", year: "numeric" });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const AGE = ["untouched for 8+ years", "last changed 4–8 years ago", "last changed 2–4 years ago", "changed in the last 2 years", "changed in the last year"];

/** "expressjs/express" → "Express"; "vuejs/core" → "Vue core" when the repo name alone says little */
function cityTitle(name: string) {
  const [owner, repo = owner] = name.split("/");
  const generic = ["core", "main", "app", "src", "monorepo"].includes(repo.toLowerCase());
  const word = generic ? `${owner.replace(/js$/i, "")} ${repo}` : repo;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function setupGallery(list: GalleryEntry[], current: string, onPick: (slug: string) => void) {
  const btn = $("picker") as HTMLButtonElement, ul = $("gallery");
  if (list.length < 2) { btn.disabled = true; btn.querySelector("[aria-hidden]")?.remove(); return; }
  ul.innerHTML = list.map((g) => `<li><button role="option" data-slug="${esc(g.slug)}" aria-selected="${g.slug === current}"><span class="n">${esc(g.name)}</span><span class="c mono">${fmt(g.files)} files · ${fmt(g.commits)} commits</span></button></li>`).join("");
  const close = () => { ul.hidden = true; btn.setAttribute("aria-expanded", "false"); };
  btn.addEventListener("click", () => { ul.hidden = !ul.hidden; btn.setAttribute("aria-expanded", String(!ul.hidden)); if (!ul.hidden) (ul.querySelector('[aria-selected="true"]') as HTMLElement | null)?.focus(); });
  ul.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    for (const o of ul.querySelectorAll("button")) o.setAttribute("aria-selected", String(o === b));
    close();
    onPick(b.dataset.slug!);
  });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !ul.hidden) { close(); btn.focus(); } });
  addEventListener("pointerdown", (e) => { if (!ul.hidden && !(e.target as HTMLElement).closest(".title")) close(); });
}

export function showCity(city: City, w: World, mode: Mode) {
  $("repo-url").textContent = city.url ? city.url.replace(/^https?:\/\//, "") : city.name;
  $("city-name").textContent = `${cityTitle(city.name)}, as a city`;
  document.title = `${cityTitle(city.name)} as a city · Repopolis`;
  $("sub").textContent = `${mon(city.first)} – ${mon(city.last)} · every building is a file`;
  const litNow = city.files.filter((f) => ageLevel(w, f.last) >= 3).length;
  $("nums").innerHTML = `<div><b>${fmt(city.commits)}</b>commits</div><div><b>${fmt(city.files.length)}</b>files</div><div><b>${fmt(litNow)}</b>changed in 2 yrs</div>`;
  $("key").innerHTML = mode === "day"
    ? `<div><b>Daytime</b> shows the shape of the code</div><div>At evening and night, windows light up for files changed recently</div><div>Height = how often a file changed · hover a building</div>`
    : `<div><i style="background:#ffd394"></i><b>Lit windows</b> changed in the last 2 years</div><div><i style="background:#2a3340"></i><b>Dark</b> untouched for years</div><div>Height = how often a file changed · hover a building</div>`;
  drawTimeline(city);
  makeTags(city, w);
}

function drawTimeline(city: City) {
  const cv = $("bars") as HTMLCanvasElement, W = cv.clientWidth, H = 36;
  cv.width = W * devicePixelRatio; cv.height = H * devicePixelRatio;
  const g = cv.getContext("2d")!;
  g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  g.clearRect(0, 0, W, H);
  const m0 = new Date(city.first.slice(0, 7) + "-01T00:00:00"), m1 = new Date(city.last.slice(0, 7) + "-01T00:00:00");
  const span = (m1.getFullYear() - m0.getFullYear()) * 12 + m1.getMonth() - m0.getMonth() + 1;
  const by = Object.fromEntries(city.months), peak = Math.max(...city.months.map((m) => m[1]));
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
  for (let y = y1; y >= y0; y -= step) {
    const i = Math.max(0, (y - y0) * 12 - m0.getMonth());
    yrs.push(`<span style="left:${((i / span) * 100).toFixed(2)}%">${y}</span>`);
  }
  $("yrs").innerHTML = yrs.reverse().join("");
  $("now").textContent = mon(city.last);
}

// two labels on the busiest buildings, drawn as leader lines
let tags: { b: Building; el: HTMLElement }[] = [];
function makeTags(city: City, w: World) {
  const box = $("tags");
  box.innerHTML = "";
  const top = [...w.buildings].filter((b) => !b.group).sort((a, b) => b.file.commits - a.file.commits).slice(0, 2);
  tags = top.map((b) => {
    const f = b.file, el = document.createElement("div");
    el.className = "tag";
    el.innerHTML = `<div class="line"></div><div class="box"><div class="n mono">${esc(f.path)}</div><div class="d"><em>${fmt(f.commits)}</em> commits · since ${mon(f.born)}</div></div>`;
    box.append(el);
    return { b, el };
  });
  void city;
}
const v = new THREE.Vector3();
export function placeTags(camera: THREE.Camera) {
  // the second label climbs higher when it would sit on top of the first
  const placed: { x: number; y: number; w: number }[] = [];
  for (const { b, el } of tags) {
    v.copy(b.top).project(camera);
    el.style.display = v.z > 1 ? "none" : "";
    const x = ((v.x + 1) / 2) * innerWidth, y = ((1 - v.y) / 2) * innerHeight, w = (el.lastElementChild as HTMLElement).offsetWidth + 10;
    let rise = 70;
    for (const p of placed) if (x < p.x + p.w && p.x < x + w && Math.abs(y - rise - p.y) < 48) rise = Math.max(rise, y - p.y + 52);
    placed.push({ x, y: y - rise, w });
    el.style.left = `${x}px`;
    el.style.top = `${y - rise}px`;
    (el.firstElementChild as HTMLElement).style.height = `${rise}px`;
  }
}

export function describeBuilding(city: City, w: World, b: Building) {
  const f: CityFile = b.file;
  const who = f.top >= 0 && city.authors[f.top] ? city.authors[f.top].name : null;
  const lines = [
    `<div class="p mono">${esc(f.path)}</div>`,
    b.group
      ? `<div><em>${fmt(b.group.length)}</em> small files grouped · busiest has <em>${fmt(f.commits)}</em> commits</div>`
      : `<div><em>${fmt(f.commits)}</em> commits · ${kb(f.size)}</div>`,
    `<div class="m">${mon(f.born)} – ${mon(f.last)} · ${AGE[ageLevel(w, f.last)]}</div>`,
  ];
  if (who && !b.group) lines.push(`<div class="m">Most changes by ${esc(who)}</div>`);
  return lines.join("");
}
