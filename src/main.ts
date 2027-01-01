import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import type { City, GalleryEntry, Mode, Profile } from "./types";
import { parseLogin, profileToCity } from "./profile";
import { DETAIL_LAYER, NOREFLECT_LAYER, TIERS, type Quality, type World } from "./world/context";
import { buildWorld } from "./world/world";
import { openShare, PICTURE } from "./share";
import { addressOf, describeBuilding, nameOf, setupGallery, showCity, showCompare, showNumbers, placeTags } from "./ui";
import { Playback } from "./playback";
import { Ride } from "./ride";

const BASE = import.meta.env.BASE_URL;
const params = new URLSearchParams(location.search);
const MODES: Mode[] = ["day", "evening", "night"];
/** the visitor's own time of day, from their computer's clock */
function clockMode(): Mode {
  const h = new Date().getHours();
  return h >= 6 && h < 17 ? "day" : h >= 17 && h < 20 ? "evening" : "night";
}
/** true once a time of day was asked for (in the address or with the buttons); until then the clock decides */
let modeChosen = MODES.includes(params.get("mode") as Mode);
let mode: Mode = modeChosen ? (params.get("mode") as Mode) : clockMode();

// ---------- how much this device can draw ----------
// Weak graphics cards (old office cards, most laptops' built-in graphics, phones) get a lighter city.
// The first guess comes from the card's name; if frames still come slowly, the level drops by itself and is remembered.
const touch = matchMedia("(pointer: coarse)").matches;
function graphicsCard() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return (ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "") || "";
  } catch { return ""; }
}
function guessQuality(): Quality {
  const asked = params.get("q"), saved = (() => { try { return localStorage.getItem("repopolis-quality"); } catch { return null; } })();
  if (asked && asked in TIERS) return asked as Quality;
  if (saved && saved in TIERS) return saved as Quality;
  if (touch || ((navigator as any).deviceMemory ?? 8) <= 4) return "low";
  const card = graphicsCard();
  if (/swiftshader|llvmpipe|software|basic render/i.test(card)) return "low";
  if (/\bNVS\b|Quadro (FX|NVS|K?\d{3,4}M?\b)|GeForce (GT|GTS|G|MX)? ?[1-7]\d{2}M?\b|GeForce \d{3}M\b|Intel.*HD Graphics|UHD Graphics 6\d{2}|Radeon (HD|R[2-7] )|Mali|Adreno|PowerVR/i.test(card)) return "low";
  if (/Intel|Iris|GTX (6|7|9)\d{2}|GTX 10[0-5]0|MX\d{3}|Radeon (RX 5[0-6]\d|Vega|\(TM\) Graphics|Graphics)/i.test(card)) return "mid";
  return "high";
}
/** show every landmark, earned or not (the "preview" button in the city report) */
let unlockAll = params.get("unlock") === "all";
let quality: Quality = guessQuality();
let tier = TIERS[quality];

// weak cards also skip the frosted-glass panels: blurring what is behind them has to be redone on every frame
document.body.classList.toggle("lean", quality === "low");
// someone who asked for less motion sees a still city: no trains to ride
document.body.classList.toggle("calm", matchMedia("(prefers-reduced-motion: reduce)").matches || params.get("still") !== null);

const loading = document.getElementById("loading")!;
const loadingText = document.getElementById("loading-text")!;
const setLoading = (text: string | null) => {
  if (text) { loadingText.textContent = text; loading.classList.remove("done"); }
  else loading.classList.add("done", "over");
};

// ---------- renderer, camera, controls ----------
const renderer = new THREE.WebGLRenderer({ antialias: params.get("aa") !== "0", stencil: true, powerPreference: "high-performance" });
/** the sharpness of a view at rest. Full, except on the lowest level in a big window: there it gives way a little, at most 15%. */
const restRatio = () => {
  const full = Math.min(devicePixelRatio, touch ? Math.max(tier.pixelRatio, 1.5) : tier.pixelRatio);
  return quality === "low" && !touch ? Math.min(full, Math.max(0.85, Math.sqrt(1.3e6 / (innerWidth * innerHeight)))) : full;
};
/** While the view is being turned, the lowest level draws a little coarser on big screens so the turning stays smooth. */
const COARSEST = 0.75;
function startRatio() {
  const r = restRatio();
  return quality === "low" && !touch ? Math.max(Math.min(r, COARSEST), Math.min(r, Math.sqrt(0.95e6 / (innerWidth * innerHeight)))) : r;
}
renderer.setPixelRatio(startRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = tier.shadowMap > 0;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // only buildings cast shadows that change; redrawn when they do
renderer.toneMapping = THREE.AgXToneMapping;
renderer.domElement.className = "scene";
renderer.info.autoReset = false; // one frame = sea reflection + scene + post passes
document.body.prepend(renderer.domElement);

const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 4, 60000);
camera.layers.enable(DETAIL_LAYER);
camera.layers.enable(NOREFLECT_LAYER);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.42; // stay above the sea
controls.screenSpacePanning = false;

let composer: EffectComposer | null = null;
let world: World | null = null;
let city: City | null = null;
let dirty = true;
let frameMs = 0, buildMs = 0;
const requestRender = () => { dirty = true; };
const redrawShadows = () => { renderer.shadowMap.needsUpdate = true; dirty = true; };
controls.addEventListener("change", requestRender);

/** the glow pass; the low level draws straight to the screen instead (null) */
function makeComposer(w: World) {
  if (!tier.post) return null;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { samples: tier.msaa, type: THREE.HalfFloatType });
  const c = new EffectComposer(renderer, rt);
  c.addPass(new RenderPass(w.scene, camera));
  if (w.P.bloom) c.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), w.P.bloom, 0.4, 3.2));
  c.addPass(new OutputPass());
  return c;
}

function disposeScene(scene: THREE.Scene) {
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) mat.dispose();
  });
}

// ---------- loading a city ----------
async function load(slug: string, nextMode: Mode, keepCamera: boolean, push = false) {
  const person = slug.startsWith("@") ? slug.slice(1) : null;
  setLoading(keepCamera ? (nextMode !== mode ? `Switching to ${nextMode}…` : "Rebuilding the city…") : person ? `Surveying ${person} on GitHub and laying out the streets…` : "Building the island…");
  await new Promise((r) => setTimeout(r, 30)); // let the loading text paint
  if (!city || slug !== currentSlug) {
    if (person) city = profileToCity(await getProfile(person));
    else {
      const res = await fetch(`${BASE}cities/${slug}.json`);
      if (!res.ok) throw new Error(`No city data for ${slug}`);
      city = (await res.json()) as City;
    }
    currentSlug = slug;
  }
  const tb = performance.now();
  const next = await buildWorld(city, nextMode, quality, { unlockAll });
  buildMs = performance.now() - tb;
  // wait for textures so the first frame isn't blank
  await new Promise<void>((r) => { THREE.DefaultLoadingManager.onLoad = () => r(); setTimeout(r, 4000); });
  const old = world;
  world = next; mode = nextMode;
  renderer.toneMapping = next.P.vivid ? THREE.ACESFilmicToneMapping : THREE.AgXToneMapping;
  renderer.toneMappingExposure = next.P.exp;
  composer?.dispose();
  composer = makeComposer(next);
  if (!keepCamera) {
    endFlight();
    ride.stop();
    controls.target.copy(next.LOOK);
    // tall screens: step back less than the full fit, and look down more steeply so the island fills the height
    const f = fitScreen(), off = next.camPos.clone().sub(next.LOOK);
    if (f > 1) { off.multiplyScalar(Math.sqrt(f)); off.y *= 1.9; }
    controls.minDistance = 25;
    controls.maxDistance = 1400 * next.k;
    // arrive over the water: start further out, low and a little to the side, so the skyline turns and rises as you come in
    const homePos = next.LOOK.clone().add(off);
    if (motion) { camera.position.copy(next.LOOK).add(off.clone().applyAxisAngle(camera.up, 0.32).multiplyScalar(1.9)); camera.position.y = next.LOOK.y + off.length() * 0.3; arriving = homePos; }
    else camera.position.copy(homePos);
  }
  controls.update();
  if (old) disposeScene(old.scene);
  showCity(city, next, mode, unlockAll, backTo);
  playback.attach(city, next);
  ride.dress();
  redrawShadows();
  syncModeButtons();
  hover.last = -1;
  tip.hidden = true;
  requestRender();
  setLoading(null);
  if (arriving) { fly(arriving, quality === "low" ? 2200 : 3400); arriving = null; }
  writeUrl(push);
}
let currentSlug = "";
const slugOf = (name: string) => name.replace(/[^\w.-]+/g, "__");

/** the address always names the city on screen, so it can be shared or reloaded */
function writeUrl(push: boolean) {
  if (!city || welcoming) return;
  const url = new URL(location.href);
  if (city.profile) { url.searchParams.set("user", city.profile.login); url.searchParams.delete("repo"); }
  else { url.searchParams.set("repo", city.name); url.searchParams.delete("user"); }
  if (modeChosen) url.searchParams.set("mode", mode); else url.searchParams.delete("mode");
  if (unlockAll) url.searchParams.set("unlock", "all"); else url.searchParams.delete("unlock");
  history[push ? "pushState" : "replaceState"](null, "", url);
}

// ---------- profiles ----------
const profiles = new Map<string, Profile>();
/** a saved copy if the site has one, otherwise the profile service (lib/answer.js) */
async function getProfile(login: string): Promise<Profile> {
  const key = login.toLowerCase(), had = profiles.get(key);
  if (had) return had;
  const ask = async (url: string) => {
    const r = await fetch(url), json = (r.headers.get("content-type") || "").includes("json");
    return { ok: r.ok && json, body: json ? await r.json().catch(() => null) : null };
  };
  let got = await ask(`${BASE}profiles/${key}.json`);
  if (!got.ok) got = await ask(`${BASE}api/profile?user=${encodeURIComponent(key)}`);
  if (!got.ok || !got.body) throw new Error((got.body && got.body.error) || "The profile service is not answering. Try again in a minute.");
  profiles.set(key, got.body as Profile);
  return got.body as Profile;
}

// ---------- flying the camera: arriving at a city, leaving it ----------
let flight: { from: THREE.Vector3; to: THREE.Vector3; t0: number; ms: number; done: () => void } | null = null;
let arriving: THREE.Vector3 | null = null;
function fly(to: THREE.Vector3, ms: number) {
  endFlight();
  return new Promise<void>((done) => { flight = { from: camera.position.clone(), to: to.clone(), t0: performance.now(), ms, done }; });
}
function endFlight() { const f = flight; flight = null; f?.done(); }
renderer.domElement.addEventListener("pointerdown", endFlight); // the visitor's hand on the view wins
renderer.domElement.addEventListener("wheel", endFlight, { passive: true });

// ---------- travelling to another city ----------
let busy = false, welcoming = false;
/** the city we came from, for the "back" link */
let backTo: string | null = null;
async function visit(login: string, note: HTMLElement) {
  if (busy) return false;
  busy = true;
  note.textContent = `Looking up ${login} on GitHub…`;
  try {
    const p = await getProfile(login), here = city?.profile?.login ?? null;
    note.textContent = "";
    if (here && here.toLowerCase() === p.login.toLowerCase()) { closeWelcome(); writeUrl(false); return true; }
    if (world && motion) {
      // leave by air: climb away from the city we are in
      const off = camera.position.clone().sub(controls.target).multiplyScalar(1.5);
      off.y *= 1.6;
      await Promise.race([fly(controls.target.clone().add(off), 1000), new Promise((r) => setTimeout(r, 1400))]);
    }
    backTo = welcoming ? null : here;
    showTravel(false);
    closeWelcome();
    unlockAll = false;
    await load(`@${p.login}`, mode, false, true);
    return true;
  } catch (e) {
    note.textContent = (e as Error).message;
    if (world) setLoading(null);
    return false;
  } finally { busy = false; }
}

function wireGo(formId: string, inputId: string, noteId: string) {
  const form = document.getElementById(formId) as HTMLFormElement, input = document.getElementById(inputId) as HTMLInputElement, note = document.getElementById(noteId)!;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const login = parseLogin(input.value);
    if (!login) { note.textContent = "Type a GitHub username, or paste a profile link such as github.com/torvalds"; return; }
    if (await visit(login, note)) input.value = "";
  });
}
wireGo("go", "who", "go-note");
wireGo("go-first", "who-first", "go-first-note");

document.getElementById("neighbours")!.addEventListener("click", async (e) => {
  const b = (e.target as HTMLElement).closest("button");
  if (!b) return;
  const note = document.getElementById("near-note") || document.getElementById("go-note")!;
  if (b.dataset.visit) visit(b.dataset.visit, note);
  else if (b.dataset.compare && city?.profile) {
    note.textContent = `Looking up ${b.dataset.compare} on GitHub…`;
    try { showCompare(city.profile, await getProfile(b.dataset.compare)); note.textContent = ""; }
    catch (err) { note.textContent = (err as Error).message; }
  }
});

// the city report's "preview with everything built" switch
document.getElementById("report")!.addEventListener("click", (e) => {
  if (!(e.target as HTMLElement).closest("#unlock") || !currentSlug || busy) return;
  unlockAll = !unlockAll;
  load(currentSlug, mode, true).catch(fail);
});

// the browser's back and forward buttons move between the cities visited
addEventListener("popstate", () => {
  const q = new URLSearchParams(location.search), user = parseLogin(q.get("user")), repo = q.get("repo");
  const slug = user ? `@${user}` : repo ? slugOf(repo) : null;
  if (!slug || slug.toLowerCase() === currentSlug.toLowerCase()) return;
  backTo = null;
  unlockAll = q.get("unlock") === "all";
  load(slug, mode, false).catch(fail);
});

// ---------- the first screen: "enter your GitHub" over a city that slowly turns ----------
const welcomeBox = document.getElementById("welcome")!;
function openWelcome() {
  document.body.classList.add("greeting");
  welcomeBox.hidden = false;
  if (city?.profile) document.getElementById("look")!.textContent = `Or look around ${city.profile.name || city.profile.login}’s city first`;
  controls.autoRotate = motion && quality !== "low"; // a weak card shows a still, sharp city instead
  controls.autoRotateSpeed = 0.35;
}
function closeWelcome() {
  if (!welcoming) return;
  welcoming = false;
  document.body.classList.remove("greeting");
  welcomeBox.hidden = true;
  controls.autoRotate = false;
}
document.getElementById("look")!.addEventListener("click", () => { closeWelcome(); writeUrl(false); });

// ---------- sharing ----------
/** the view on screen, drawn once more at the size and shape of a shared picture */
function takePicture() {
  const { width, height } = PICTURE, out = document.createElement("canvas"), w = world!;
  out.width = width; out.height = height;
  const was = { ratio: renderer.getPixelRatio(), aspect: camera.aspect, fov: camera.fov, pos: camera.position.clone(), turn: camera.quaternion.clone() };
  if (flight) { camera.position.copy(flight.to); camera.lookAt(controls.target); } // still flying in: show where the flight ends
  const draw = (c: EffectComposer | null) => { renderer.info.reset(); if (c) c.render(); else renderer.render(w.scene, camera); };
  // a phone held upright sees a narrow slice: zoom in so the city fills a wide picture as well
  const tall = Math.tan(THREE.MathUtils.degToRad(was.fov / 2)), wide = (tall * was.aspect * 1.45) / (width / height);
  camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.min(tall, wide)));
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  const special = makeComposer(w);
  draw(special);
  out.getContext("2d")!.drawImage(renderer.domElement, 0, 0); // right away: the picture is gone once the browser has shown it
  special?.dispose();
  camera.fov = was.fov; camera.aspect = was.aspect;
  camera.position.copy(was.pos); camera.quaternion.copy(was.turn);
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(was.ratio);
  renderer.setSize(innerWidth, innerHeight);
  draw(composer);
  return out;
}
document.getElementById("share-open")!.addEventListener("click", () => {
  if (!world || !city || busy) return;
  tip.hidden = true;
  openShare(city, nameOf(city), takePicture).catch((e: Error) => { document.getElementById("go-note")!.textContent = e.message; });
});

// on small screens the travel list opens from a button
const travel = document.getElementById("travel")!, near = document.getElementById("neighbours")!;
function showTravel(open: boolean) { near.classList.toggle("open", open); travel.setAttribute("aria-expanded", String(open)); }
travel.addEventListener("click", () => { tip.hidden = true; showTravel(!near.classList.contains("open")); });
renderer.domElement.addEventListener("pointerdown", () => showTravel(false));
addEventListener("keydown", (e) => { if (e.key === "Escape") showTravel(false); });

// ---------- time of day ----------
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>(".modes button")];
function syncModeButtons() {
  document.body.classList.toggle("daylight", mode === "day");
  for (const b of modeButtons) { b.setAttribute("aria-checked", String(b.dataset.m === mode)); b.disabled = false; }
}
for (const b of modeButtons) b.addEventListener("click", async () => {
  if (b.dataset.m === mode || !city) return;
  modeChosen = true;
  for (const x of modeButtons) x.disabled = true;
  await load(currentSlug, b.dataset.m as Mode, true);
});

// ---------- hover: which file is this building? ----------
const tip = document.getElementById("tip")!;
const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hover = { x: 0, y: 0, pending: false, last: -1, down: false };
let press: { x: number; y: number; at: number } | null = null;
renderer.domElement.addEventListener("pointerdown", (e) => {
  // a second finger or another button means turning or zooming, not a click
  press = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, at: performance.now() } : null;
  hover.down = true; tip.hidden = true;
});
addEventListener("pointerup", () => { hover.down = false; });
addEventListener("pointercancel", () => { hover.down = false; press = null; });
// a click (not the end of a drag) on a building: a mouse opens its repo; a finger gets the card, with a link on it
renderer.domElement.addEventListener("pointerup", (e) => {
  const p = press;
  press = null;
  if (!p || !city || !world || performance.now() - p.at > 600 || Math.hypot(e.clientX - p.x, e.clientY - p.y) > (e.pointerType === "touch" ? 12 : 5)) return;
  hover.x = e.clientX; hover.y = e.clientY;
  const idx = pickBuilding(e.pointerType === "touch");
  const url = idx < 0 ? null : addressOf(city, world.buildings[idx]);
  if (url && e.pointerType !== "touch") window.open(url, "_blank", "noopener");
});
renderer.domElement.addEventListener("pointerleave", () => { tip.hidden = true; hover.last = -1; });
renderer.domElement.addEventListener("pointermove", (e) => {
  hover.x = e.clientX; hover.y = e.clientY;
  if (hover.down || e.pointerType === "touch" || hover.pending) return;
  hover.pending = true;
  requestAnimationFrame(() => pickBuilding());
});
const hitPoint = new THREE.Vector3(), turnedRay = new THREE.Ray();
/** finds the building under the pointer and shows its card; held = the card stays, with a link (for fingers). Returns the building, or -1 */
function pickBuilding(held = false): number {
  hover.pending = false;
  if (!world || !city || playback.active || ride.active) { tip.hidden = true; return -1; }
  pointer.set((hover.x / innerWidth) * 2 - 1, -(hover.y / innerHeight) * 2 + 1);
  ray.setFromCamera(pointer, camera);
  // nearest building box the ray passes through
  let idx = -1, best = Infinity;
  world.buildings.forEach((b, i) => {
    const line = b.frame ? turnedRay.copy(ray.ray).applyMatrix4(b.frame) : ray.ray;
    for (const box of b.boxes) {
      if (!line.intersectBox(box, hitPoint)) continue;
      const d = hitPoint.distanceToSquared(line.origin);
      if (d < best) { best = d; idx = i; }
    }
  });
  const url = idx < 0 ? null : addressOf(city, world.buildings[idx]);
  renderer.domElement.classList.toggle("over", !!url);
  tip.classList.toggle("held", held);
  if (idx < 0) { tip.hidden = true; hover.last = -1; return -1; }
  if (idx !== hover.last || held) {
    tip.innerHTML = describeBuilding(city, world, world.buildings[idx]) + (!url ? "" : held ? `<a target="_blank" rel="noopener">Open on GitHub</a>` : `<div class="open">Click to open on GitHub</div>`);
    if (url && held) tip.querySelector("a")!.href = url;
    hover.last = held ? -1 : idx;
  }
  tip.hidden = false;
  if (held) return idx;
  const r = tip.getBoundingClientRect();
  tip.style.left = `${Math.min(hover.x + 16, innerWidth - r.width - 12)}px`;
  tip.style.top = `${Math.min(hover.y + 18, innerHeight - r.height - 12)}px`;
  return idx;
}

// ---------- frame loop: draw only when something changed ----------
/** tall screens (phones) get a wider lens and a camera further back, so the island still fits across */
function fitScreen() {
  const a = innerWidth / innerHeight, base = 1.6;
  camera.fov = a < 1.2 ? 50 : 38;
  camera.updateProjectionMatrix();
  if (a >= base) return 1;
  const t = (x: number) => Math.tan(THREE.MathUtils.degToRad(x / 2));
  return Math.max(1, (t(38) * base) / (t(camera.fov) * a));
}
addEventListener("resize", () => {
  tagsFor = null;
  if (quality === "low") pixelRatio = startRatio();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  ride.lens();
  if (world) { composer?.dispose(); composer = makeComposer(world); }
  requestRender();
});
// ---------- history playback ----------
let shadowsAt = 0, shadowsDue = 0;
const playback = new Playback(() => {
  requestRender();
  const now = performance.now();
  clearTimeout(shadowsDue);
  if (quality !== "low" || now - shadowsAt > 400) { shadowsAt = now; redrawShadows(); }
  else shadowsDue = window.setTimeout(redrawShadows, 400); // and once more when it has stopped
});
playback.onNumbers = (commits, files, recent) => { if (city && world) showNumbers(city, world, commits, files, recent); };

// ---------- riding the train ----------
const ride = new Ride({
  camera, canvas: renderer.domElement, world: () => world, city: () => city, clock: () => elapsed,
  begin: () => { endFlight(); playback.today(); playback.asleep = true; controls.enabled = false; tip.hidden = true; showTravel(false); },
  end: () => { playback.asleep = false; controls.enabled = true; fitScreen(); requestRender(); },
});

// ---------- keeping it smooth ----------
// The time between frames is watched in two-second stretches. If the usual gap stays long for three stretches in a
// row, the quality level drops one step (the city is rebuilt once, and the choice is remembered); at the lowest
// level the resolution drops instead. It never climbs back by itself.
// Only while the page is in front and in use: browsers slow the frame clock of background and embedded tabs, and
// the city must not be blamed for that. (Nothing here makes the graphics card wait: an earlier version timed
// frames by reading a pixel back, and that pause showed as a stutter every two seconds.)
let pixelRatio = renderer.getPixelRatio(), slowTime = 0, settling = 0, lastFrameAt = 0, gapSum = 0;
const gaps: number[] = [];
function keepSmooth(dt: number) {
  const now = performance.now(), gap = now - lastFrameAt;
  lastFrameAt = now;
  // (on the lowest level only turning counts: at rest the picture is deliberately drawn at full sharpness)
  if (!motion || params.get("q") || document.hidden || !document.hasFocus() || settling > 0 || (quality === "low" && !turning)) {
    settling = Math.max(0, settling - dt); gaps.length = 0; gapSum = 0;
    return;
  }
  gaps.push(gap); gapSum += gap;
  if (gapSum < 2000) return;
  const usual = gaps.sort((a, b) => a - b)[gaps.length >> 1]; // the middle value: one hiccup does not count
  gaps.length = 0; gapSum = 0;
  slowTime = usual > (touch ? 45 : 37) ? slowTime + 1 : 0;
  if (slowTime < 3) return;
  slowTime = 0;
  if (quality !== "low") {
    quality = quality === "high" ? "mid" : "low";
    tier = TIERS[quality];
    try { localStorage.setItem("repopolis-quality", quality); } catch { /* private mode */ }
    document.body.classList.toggle("lean", quality === "low");
    pixelRatio = startRatio();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = tier.shadowMap > 0;
    settling = 6;
    if (currentSlug) load(currentSlug, mode, true).catch(fail);
  } else if (pixelRatio > COARSEST) {
    pixelRatio = Math.max(COARSEST, pixelRatio - 0.1);
    settling = 2;
  }
}

// ---------- frame loop ----------
// Ships, cars, water and the lighthouse move unless the visitor asked their system for less motion.
// Phones draw at most 30 frames a second to save battery.
const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches && params.get("still") === null;
const timer = new THREE.Timer();
timer.connect(document); // pauses cleanly while the tab is hidden
let elapsed = 0, sinceDraw = 0;
// the labels on the two tallest buildings are only moved when the view moved (moving them makes the browser lay the page out again)
const lastView = new THREE.Matrix4();
let tagsFor: World | null = null, tagsHidden = false;
/** is the view being turned, moved or zoomed right now? */
let turning = false, turnedAt = -1e9;
const viewBefore = new THREE.Matrix4();
renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.1);
  sinceDraw += dt;
  if (flight) {
    const k = Math.min(1, (performance.now() - flight.t0) / flight.ms);
    camera.position.lerpVectors(flight.from, flight.to, k * k * (3 - 2 * k));
    if (k >= 1) endFlight();
    dirty = true;
  }
  if (!ride.active && controls.update(dt)) dirty = true;
  if (!world) return;
  if (touch && sinceDraw < 1 / 31) return;
  if (motion) {
    elapsed += sinceDraw;
    ride.clock(sinceDraw);
    world.eye.copy(camera.position);
    for (const move of world.movers) move(elapsed, sinceDraw);
    ride.sit();
    dirty = true;
  }
  if (playback.tick(sinceDraw)) dirty = true;
  camera.updateMatrixWorld();
  if (!viewBefore.equals(camera.matrixWorld)) { viewBefore.copy(camera.matrixWorld); turnedAt = performance.now(); }
  turning = performance.now() - turnedAt < 200;
  if (quality === "low") {
    const want = turning ? pixelRatio : restRatio();
    if (renderer.getPixelRatio() !== want) { renderer.setPixelRatio(want); dirty = true; }
  }
  keepSmooth(sinceDraw);
  sinceDraw = 0;
  if (!dirty) return;
  dirty = false;
  renderer.info.reset();
  const t0 = performance.now();
  world.plants?.(camera.position);
  if (composer) composer.render(); else renderer.render(world.scene, camera);
  frameMs = performance.now() - t0;
  const hideTags = playback.active || ride.active;
  if (tagsFor !== world || tagsHidden !== hideTags || !lastView.equals(camera.matrixWorld)) {
    placeTags(camera, hideTags);
    lastView.copy(camera.matrixWorld); tagsFor = world; tagsHidden = hideTags;
  }
  if (playback.active && !tip.hidden) tip.hidden = true; // the hover card describes today, not the month being replayed
});

// ---------- start ----------
async function start() {
  let gallery: GalleryEntry[] = [];
  try { gallery = await (await fetch(`${BASE}cities/index.json`)).json(); } catch { /* local mode has no gallery */ }
  let saved: { login: string }[] = [];
  try { const r = await fetch(`${BASE}profiles/index.json`); if ((r.headers.get("content-type") || "").includes("json")) saved = await r.json(); } catch { /* no saved profiles */ }
  const wanted = params.get("repo"), user = parseLogin(params.get("user"));
  const first = (user && `@${user}`) || (wanted && slugOf(wanted)) || (saved[0] && `@${saved[0].login}`) || (gallery[0] && gallery[0].slug) || "local";
  // nobody asked for a particular city: greet with "enter your GitHub" over a saved one
  welcoming = !user && !wanted && !!saved[0];
  document.body.classList.toggle("local", first === "local");
  setupGallery(gallery, () => currentSlug, (slug) => { backTo = null; closeWelcome(); load(slug, mode, false, true).catch(fail); });
  await load(first, mode, false);
  if (welcoming) openWelcome();
  (window as any).__ready = true;
}
function fail(e: Error) {
  console.error(e);
  loading.classList.remove("done", "over");
  loadingText.textContent = `Could not build this city: ${e.message}`;
  loading.querySelector(".spin")?.remove();
}
start().catch(fail);

// for speed experiments in the console: the live renderer, scene and camera
(window as any).__dbg = () => ({ renderer, composer, world, camera, controls, THREE, ride, setClock: (t: number) => { elapsed = t; } });
// numbers for checking speed: open the console and run __stats()
(window as any).__stats = () => {
  let meshes = 0, instanced = 0, instances = 0;
  world?.scene.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) { instanced++; instances += (o as THREE.InstancedMesh).count; } else if ((o as THREE.Mesh).isMesh) meshes++; });
  const tris: Record<string, number> = {};
  world?.scene.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isMesh) return;
    const g = m.geometry, t = (g.index ? g.index.count : g.attributes.position.count) / 3;
    const k = m.isInstancedMesh ? `${m.name || "inst"}(${t | 0})` : `m:${m.name || (m.material as THREE.Material).type}`;
    tris[k] = (tris[k] || 0) + t * (m.isInstancedMesh ? m.count : 1);
  });
  const top = Object.entries(tris).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}=${Math.round(v / 1000)}k`).join(" ");
  return { top, quality, card: graphicsCard(), pixelRatio: renderer.getPixelRatio(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, meshes, instanced, instances, buildings: world?.buildings.length, buildMs: Math.round(buildMs), frameMs: Math.round(frameMs), textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries };
};
