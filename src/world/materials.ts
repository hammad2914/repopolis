// Poly Haven textures (CC0) for the ground, and the procedural water map.
import * as THREE from "three";
import type { World } from "./context";
import { surfaceMap } from "./surface";

const tl = new THREE.TextureLoader();
const texCache = new Map<string, THREE.Texture>();
const base = import.meta.env.BASE_URL;
/** how sharp photos stay when seen at a slant; old cards pay for every step */
let slant = 8;
const sharp = (t: THREE.Texture) => { if (t.anisotropy !== slant) { t.anisotropy = slant; if (t.version) { t.dispose(); t.needsUpdate = true; } } return t; };

function tex(name: string, srgb: boolean, size: number) {
  const key = `${name}@${size}`;
  let t = texCache.get(key);
  if (!t) {
    const src = texCache.get(name) || tl.load(`${base}assets/${name}.jpg`);
    texCache.set(name, src);
    t = src.clone();
    t.source = src.source;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = slant;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1 / size, 1 / size);
    texCache.set(key, t);
  }
  return sharp(t);
}

/** one of the prepared pictures (see repopolis-textures/make.py); colour = it is a colour photo, not a map of numbers */
export function photo(name: string, colour = true) {
  const key = `photo:${name}`;
  let t = texCache.get(key);
  if (!t) {
    t = tl.load(`${base}assets/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = slant;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    texCache.set(key, t);
  }
  return sharp(t);
}

/** Ground is never one even colour: lighter and darker patches, tens of metres wide, over whatever photo it has. */
export function uneven<T extends THREE.MeshStandardMaterial>(m: T, amount = 1): T {
  m.customProgramCacheKey = () => `uneven${amount}`;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSurface = { value: surfaceMap() };
    sh.vertexShader = "varying vec2 vFlat;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n  vFlat = (modelMatrix * vec4(transformed, 1.0)).xz;");
    sh.fragmentShader = "uniform sampler2D uSurface;\nvarying vec2 vFlat;\n" + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
  { float a = texture2D(uSurface, vFlat / 83.0).b, b = texture2D(uSurface, vFlat.yx / 21.0).r; diffuseColor.rgb *= 1.0 + ${amount.toFixed(2)} * (1.5 * (a - 0.5) + 1.1 * (b - 0.5)); }`);
  };
  return m;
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

/** the rest of the shared materials, made per build because some depend on the time of day */
export function makeMaterials(w: World) {
  colourOnly = w.tier.detail === 0; slant = colourOnly ? 2 : 8;
  // ask for the wall and roof photos now: left to the first drawing of a wall, the city would open with black buildings
  for (const n of ["018", "021", "022", "023", "025"]) { photo(`front_${n}`); photo(`front_${n}_k`, false); }
  for (const n of ["roof_flat", "roof_tiles", "wall_brick", "wall_panels"]) photo(n);
  const out = {
    asphalt: pbr("asphalt_02", 7),
    pavement: pbr("concrete_tile_facade", 1.6, "#b9b4aa"),
    paving: pbr("concrete_tile_facade", 2.2, "#cfc9bf"),
    seawall: pbr("concrete_tile_facade", 2, "#a9a399"),
    sand: pbr("coast_sand_01", 7),
    grass: pbr("grass_ground", 6, "#b9c99a", false), // Poly Haven has no roughness map for this one
  };
  // the ground is most of the picture: pale paving, dark tarmac and green lawns, as seen from the air
  out.pavement.color.setRGB(3.7, 3.55, 3.3); // the tile photo is a dark one
  out.paving.color.setRGB(5.2, 4.7, 3.9);
  out.asphalt.color.setRGB(0.5, 0.51, 0.54);
  out.sand.color.setRGB(2.5, 2.35, 2.05); // the photo is of wet sand
  out.grass.color.setRGB(0.5, 0.82, 0.38);
  uneven(out.grass, 1.3); uneven(out.asphalt, 0.7); uneven(out.pavement, 0.5); uneven(out.paving, 0.5); uneven(out.sand, 0.5);
  return out;
}
export type Mats = ReturnType<typeof makeMaterials>;
