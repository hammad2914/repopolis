// Poly Haven textures (CC0) and the procedural glass and water maps.
import * as THREE from "three";
import type { World } from "./context";

const tl = new THREE.TextureLoader();
const texCache = new Map<string, THREE.Texture>();
const base = import.meta.env.BASE_URL;

function tex(name: string, srgb: boolean, size: number) {
  const key = `${name}@${size}`;
  let t = texCache.get(key);
  if (!t) {
    const src = texCache.get(name) || tl.load(`${base}assets/${name}.jpg`);
    texCache.set(name, src);
    t = src.clone();
    t.source = src.source;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1 / size, 1 / size);
    texCache.set(key, t);
  }
  return t;
}

/** a textured material whose UVs are in world units, so `size` is how many metres one tile covers */
// phones load only the colour photos; the bump and roughness maps are most of the download
let colourOnly = false;

export function pbr(id: string, size: number, tint?: string, rough = true) {
  const m = new THREE.MeshStandardMaterial({
    map: tex(`${id}_diff`, true, size), normalMap: colourOnly ? null : tex(`${id}_nor`, false, size),
    roughnessMap: rough && !colourOnly ? tex(`${id}_rough`, false, size) : null, roughness: colourOnly ? 0.92 : 1, color: tint || "#ffffff",
  });
  m.normalScale.set(0.8, 0.8);
  return m;
}

/** world-unit UVs so textures keep real-world scale on any box */
export function boxUV(geo: THREE.BoxGeometry, w: number, h: number, d: number) {
  const uv = geo.attributes.uv, n = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    const [su, sv] = nx > 0.5 ? [d, h] : ny > 0.5 ? [w, d] : [w, h];
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  return geo;
}

/** curtain-wall glass for towers: mullion grid, and (evening/night) lit office floors */
export function glassTextures(w: World) {
  const { rnd } = w;
  const c = document.createElement("canvas"); c.width = 256; c.height = 1024; const g = c.getContext("2d")!;
  const e = document.createElement("canvas"); e.width = 256; e.height = 1024; const q = e.getContext("2d")!;
  const cols = 8, rows = 32, cw = 256 / cols, rh = 1024 / rows;
  g.fillStyle = "#8fa3b8"; g.fillRect(0, 0, 256, 1024);
  q.fillStyle = "#000"; q.fillRect(0, 0, 256, 1024);
  const warm = ["#fff2d9", "#ffe6bf", "#f5f3ee", "#ffd9a0"];
  for (let r = 0; r < rows; r++) {
    const floorOn = rnd() < 0.62;
    for (let k = 0; k < cols; k++) {
      g.fillStyle = `rgb(${120 + rnd() * 30},${140 + rnd() * 30},${165 + rnd() * 25})`;
      g.fillRect(k * cw + 2, r * rh + 3, cw - 4, rh - 5);
      if (floorOn && rnd() < 0.9) { q.fillStyle = warm[Math.floor(rnd() * warm.length)]; q.globalAlpha = 0.6 + rnd() * 0.4; q.fillRect(k * cw + 2, r * rh + 3, cw - 4, rh - 5); q.globalAlpha = 1; }
    }
    g.fillStyle = "#3a4250"; g.fillRect(0, r * rh, 256, 3); // floor slab line
  }
  const a = new THREE.CanvasTexture(c), b = new THREE.CanvasTexture(e);
  for (const t of [a, b]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / (8 * 0.95), 1 / (32 * 1.15)); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; }
  return [a, b] as const;
}

let waterNormalsTex: THREE.Texture | null = null;
/** a tiling normal map made from a sum of waves, so the sea needs no downloaded texture */
export function waterNormals() {
  if (waterNormalsTex) return waterNormalsTex;
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const S = 512, c = document.createElement("canvas"); c.width = c.height = S;
  const g = c.getContext("2d")!, img = g.createImageData(S, S);
  const waves = Array.from({ length: 24 }, () => [Math.floor(rnd() * 10) + 1, Math.floor(rnd() * 10) - 5, rnd() * 6.28, 0.2 + rnd()]);
  const hgt = (x: number, y: number) => waves.reduce((sum, [a, b, ph, amp]) => sum + (amp / Math.hypot(a, b)) * Math.sin(((a * x + b * y) * 2 * Math.PI) / S + ph), 0);
  const n = new THREE.Vector3();
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    n.set(-(hgt(x + 1, y) - hgt(x - 1, y)) * 3, -(hgt(x, y + 1) - hgt(x, y - 1)) * 3, 1).normalize();
    const i = (y * S + x) * 4;
    img.data[i] = (n.x * 0.5 + 0.5) * 255; img.data[i + 1] = (n.y * 0.5 + 0.5) * 255; img.data[i + 2] = (n.z * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  waterNormalsTex = new THREE.CanvasTexture(c);
  waterNormalsTex.wrapS = waterNormalsTex.wrapT = THREE.RepeatWrapping;
  return waterNormalsTex;
}

/** the rest of the shared materials, made per build because some depend on the time of day */
export function makeMaterials(w: World) {
  colourOnly = w.tier.detail === 0;
  const [glassMap, glassGlow] = glassTextures(w);
  const glass = new THREE.MeshStandardMaterial({ map: glassMap, metalness: 0.85, roughness: 0.07, envMapIntensity: 1.25, emissiveMap: glassGlow, emissive: "#ffc27a", emissiveIntensity: w.P.lit * 2.4 });
  const glassCopper = glass.clone(); glassCopper.color.set("#d9c7a8");
  // In a town the ground is most of the picture: pale paving, dark tarmac and green lawns, as seen from the air.
  // (File cities keep the original darker paving, which their packed buildings mostly hide.)
  const town = !!w.city.profile;
  const out = {
    walls: [pbr("concrete_tile_facade", 3.2), pbr("brick_wall_001", 2.2), pbr("painted_plaster_wall", 3.4, "#efe3cf", false), pbr("painted_plaster_wall", 3.4, "#d9c2a5", false), pbr("concrete_tile_facade", 3.2, "#d8d2c8")],
    roof: pbr("concrete_tile_facade", 2.5, "#8d8a86"),
    asphalt: pbr("asphalt_02", 7),
    pavement: pbr("concrete_tile_facade", 1.6, "#b9b4aa"),
    block: pbr("concrete_tile_facade", 1.4, "#c2bdb3"),
    paving: pbr("concrete_tile_facade", 2.2, "#cfc9bf"),
    seawall: pbr("concrete_tile_facade", 2, "#a9a399"),
    sand: pbr("coast_sand_01", 7, "#f3e6cf"),
    grass: pbr("grass_ground", 6, "#b9c99a", false), // Poly Haven has no roughness map for this one
    glass, glassCopper,
  };
  if (town) {
    out.pavement.color.setRGB(3.7, 3.55, 3.3); // the tile photo is a dark one
    out.paving.color.setRGB(5.2, 4.7, 3.9);
    out.asphalt.color.setRGB(0.5, 0.51, 0.54);
    out.grass.color.setRGB(0.5, 0.82, 0.38);
  }
  return out;
}
export type Mats = ReturnType<typeof makeMaterials>;
