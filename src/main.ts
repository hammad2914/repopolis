import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import type { City, GalleryEntry, Mode } from "./types";
import { DETAIL_LAYER, NOREFLECT_LAYER, type Quality, type World } from "./world/context";
import { buildWorld } from "./world/world";
import { describeBuilding, setupGallery, showCity, placeTags } from "./ui";

const BASE = import.meta.env.BASE_URL;
const params = new URLSearchParams(location.search);
const MODES: Mode[] = ["day", "evening", "night"];
let mode: Mode = MODES.includes(params.get("mode") as Mode) ? (params.get("mode") as Mode) : "evening";
// phones and tablets get a lighter city: no shadows, fewer trees, a smaller sea reflection
const quality: Quality = params.get("q") === "low" || params.get("q") === "high" ? (params.get("q") as Quality)
  : matchMedia("(pointer: coarse)").matches || ((navigator as any).deviceMemory ?? 8) <= 4 ? "low" : "high";

const loading = document.getElementById("loading")!;
const loadingText = document.getElementById("loading-text")!;
const setLoading = (text: string | null) => {
  if (text) { loadingText.textContent = text; loading.classList.remove("done"); }
  else loading.classList.add("done", "over");
};

// ---------- renderer, camera, controls ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality === "low" ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = quality === "high";
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.domElement.className = "scene";
renderer.info.autoReset = false; // one frame = sea reflection + scene + post passes
document.body.prepend(renderer.domElement);

const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 1, 60000);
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
controls.addEventListener("change", requestRender);

function makeComposer(w: World) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { samples: quality === "low" ? 0 : 4, type: THREE.HalfFloatType });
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
async function load(slug: string, nextMode: Mode, keepCamera: boolean) {
  setLoading(keepCamera ? `Switching to ${nextMode}…` : "Building the island…");
  await new Promise((r) => setTimeout(r, 30)); // let the loading text paint
  if (!city || slug !== currentSlug) {
    const res = await fetch(`${BASE}cities/${slug}.json`);
    if (!res.ok) throw new Error(`No city data for ${slug}`);
    city = (await res.json()) as City;
    currentSlug = slug;
  }
  const tb = performance.now();
  const next = await buildWorld(city, nextMode, quality);
  buildMs = performance.now() - tb;
  // wait for textures so the first frame isn't blank
  await new Promise<void>((r) => { THREE.DefaultLoadingManager.onLoad = () => r(); setTimeout(r, 4000); });
  const old = world;
  world = next; mode = nextMode;
  renderer.toneMappingExposure = next.P.exp;
  composer?.dispose();
  composer = makeComposer(next);
  if (!keepCamera) {
    controls.target.copy(next.LOOK);
    // tall screens: step back less than the full fit, and look down more steeply so the island fills the height
    const f = fitScreen(), off = next.camPos.clone().sub(next.LOOK);
    if (f > 1) { off.multiplyScalar(Math.sqrt(f)); off.y *= 1.9; }
    camera.position.copy(next.LOOK).add(off);
    controls.minDistance = 25;
    controls.maxDistance = 1400 * next.k;
  }
  controls.update();
  if (old) disposeScene(old.scene);
  showCity(city, next, mode);
  syncModeButtons();
  hover.last = -1;
  tip.hidden = true;
  requestRender();
  setLoading(null);
  const url = new URL(location.href);
  url.searchParams.set("repo", city.name);
  url.searchParams.set("mode", mode);
  history.replaceState(null, "", url);
}
let currentSlug = "";
const slugOf = (name: string) => name.replace(/[^\w.-]+/g, "__");

// ---------- time of day ----------
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>(".modes button")];
function syncModeButtons() { for (const b of modeButtons) { b.setAttribute("aria-checked", String(b.dataset.m === mode)); b.disabled = false; } }
for (const b of modeButtons) b.addEventListener("click", async () => {
  if (b.dataset.m === mode || !city) return;
  for (const x of modeButtons) x.disabled = true;
  await load(currentSlug, b.dataset.m as Mode, true);
});

// ---------- hover: which file is this building? ----------
const tip = document.getElementById("tip")!;
const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hover = { x: 0, y: 0, pending: false, last: -1, down: false };
renderer.domElement.addEventListener("pointerdown", () => { hover.down = true; tip.hidden = true; });
addEventListener("pointerup", () => { hover.down = false; });
renderer.domElement.addEventListener("pointerleave", () => { tip.hidden = true; hover.last = -1; });
renderer.domElement.addEventListener("pointermove", (e) => {
  hover.x = e.clientX; hover.y = e.clientY;
  if (hover.down || e.pointerType === "touch" || hover.pending) return;
  hover.pending = true;
  requestAnimationFrame(pickBuilding);
});
const hitPoint = new THREE.Vector3();
function pickBuilding() {
  hover.pending = false;
  if (!world || !city) return;
  pointer.set((hover.x / innerWidth) * 2 - 1, -(hover.y / innerHeight) * 2 + 1);
  ray.setFromCamera(pointer, camera);
  // nearest building box the ray passes through
  let idx = -1, best = Infinity;
  world.buildings.forEach((b, i) => {
    for (const box of b.boxes) {
      if (!ray.ray.intersectBox(box, hitPoint)) continue;
      const d = hitPoint.distanceToSquared(ray.ray.origin);
      if (d < best) { best = d; idx = i; }
    }
  });
  if (idx < 0) { tip.hidden = true; hover.last = -1; return; }
  if (idx !== hover.last) { tip.innerHTML = describeBuilding(city, world, world.buildings[idx]); hover.last = idx; }
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = `${Math.min(hover.x + 16, innerWidth - r.width - 12)}px`;
  tip.style.top = `${Math.min(hover.y + 18, innerHeight - r.height - 12)}px`;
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
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (world) { composer?.dispose(); composer = makeComposer(world); }
  requestRender();
});
renderer.setAnimationLoop(() => {
  controls.update();
  if (!dirty || !composer || !world) return;
  dirty = false;
  renderer.info.reset();
  const t0 = performance.now();
  composer.render();
  frameMs = performance.now() - t0;
  placeTags(camera);
});

// ---------- start ----------
async function start() {
  let gallery: GalleryEntry[] = [];
  try { gallery = await (await fetch(`${BASE}cities/index.json`)).json(); } catch { /* local mode has no gallery */ }
  const wanted = params.get("repo");
  const first = (wanted && slugOf(wanted)) || (gallery[0] && gallery[0].slug) || "local";
  setupGallery(gallery, first, (slug) => { load(slug, mode, false).catch(fail); });
  await load(first, mode, false);
  (window as any).__ready = true;
}
function fail(e: Error) {
  console.error(e);
  loading.classList.remove("done", "over");
  loadingText.textContent = `Could not build this city: ${e.message}`;
  loading.querySelector(".spin")?.remove();
}
start().catch(fail);

// numbers for checking speed: open the console and run __stats()
(window as any).__stats = () => {
  let meshes = 0, instanced = 0, instances = 0;
  world?.scene.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) { instanced++; instances += (o as THREE.InstancedMesh).count; } else if ((o as THREE.Mesh).isMesh) meshes++; });
  const tris: Record<string, number> = {};
  world?.scene.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isMesh) return;
    const g = m.geometry, t = (g.index ? g.index.count : g.attributes.position.count) / 3;
    const k = m.isInstancedMesh ? `i${t | 0}L${m.layers.mask}` : `m:${(m.material as THREE.Material).type}`;
    tris[k] = (tris[k] || 0) + t * (m.isInstancedMesh ? m.count : 1);
  });
  const top = Object.entries(tris).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k}=${(v / 1e6).toFixed(2)}M`).join(" ");
  return { top, quality, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, meshes, instanced, instances, buildings: world?.buildings.length, buildMs: Math.round(buildMs), frameMs: Math.round(frameMs), textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries };
};
