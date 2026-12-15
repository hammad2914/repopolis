// Poly Haven textures (CC0) for the ground, and the procedural water map.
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
  const out = {
    asphalt: pbr("asphalt_02", 7),
    pavement: pbr("concrete_tile_facade", 1.6, "#b9b4aa"),
    paving: pbr("concrete_tile_facade", 2.2, "#cfc9bf"),
    seawall: pbr("concrete_tile_facade", 2, "#a9a399"),
    sand: pbr("coast_sand_01", 7, "#f3e6cf"),
    grass: pbr("grass_ground", 6, "#b9c99a", false), // Poly Haven has no roughness map for this one
  };
  // the ground is most of the picture: pale paving, dark tarmac and green lawns, as seen from the air
  out.pavement.color.setRGB(3.7, 3.55, 3.3); // the tile photo is a dark one
  out.paving.color.setRGB(5.2, 4.7, 3.9);
  out.asphalt.color.setRGB(0.5, 0.51, 0.54);
  out.grass.color.setRGB(0.5, 0.82, 0.38);
  return out;
}
export type Mats = ReturnType<typeof makeMaterials>;
