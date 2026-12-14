// Building walls with their windows painted by the shader, instead of one small shape per window.
// A city of 40,000 windows then costs the graphics card nothing extra: the wall is still two triangles.
// Wall UVs are in "cells" (one window wide, one floor tall), so every wall shows whole windows.
import * as THREE from "three";
import type { World } from "./context";
import type { Life } from "./life";
import type { Place } from "./plan";

export interface FacadeStyle {
  /** width of one window cell and height of one floor, in metres */
  cw: number;
  fh: number;
  /** the pane inside its cell, as fractions */
  x0: number; x1: number; y0: number; y1: number;
  /** curtain wall: the whole face is glass with thin frames, and whole floors light up together */
  glass?: boolean;
  /** street level is a shopfront band */
  shop?: boolean;
}

export const STYLES = {
  /** flats and older offices: separate windows in a solid wall */
  punched: { cw: 2.7, fh: 3.1, x0: 0.22, x1: 0.78, y0: 0.26, y1: 0.76, shop: true },
  /** offices: long bands of glass between solid floor edges */
  ribbon: { cw: 1.5, fh: 3.3, x0: 0.03, x1: 0.97, y0: 0.3, y1: 0.76, shop: true },
  /** towers: all glass */
  glass: { cw: 1.6, fh: 3.6, x0: 0.05, x1: 0.95, y0: 0.07, y1: 0.93, glass: true },
  /** big sheds and stores: a blank wall with a strip of high windows */
  blank: { cw: 5.2, fh: 5.6, x0: 0.2, x1: 0.8, y0: 0.62, y1: 0.82 },
  /** houses: a few small windows, no shopfront */
  house: { cw: 2.6, fh: 3.0, x0: 0.28, x1: 0.72, y0: 0.3, y1: 0.74 },
} satisfies Record<string, FacadeStyle>;
export type StyleName = keyof typeof STYLES;

const f = (n: number) => n.toFixed(4);

const VERT_HEAD = /* glsl */ `
uniform sampler2D uLife;
uniform float uLifeN;
uniform float uLitAll;
attribute float aBuilding;
varying float vLit;
varying float vBid;
varying vec2 vCell;
`;
const VERT_BODY = /* glsl */ `#include <begin_vertex>
  // -1 = belongs to no repo (station, terminal, sheds): always standing, a third of the windows lit
  vec4 lifeV = aBuilding < -0.5 ? vec4(1.0, 0.34 * uLitAll, 0.0, 0.0) : texture2D(uLife, vec2((aBuilding + 0.5) / uLifeN, 0.5));
  transformed.y *= lifeV.r;
  vLit = lifeV.g;
  vBid = aBuilding;
  vCell = uv;`;

/** a wall material for one window style; the wall colour comes from the vertex colours */
export function facadeMaterial(w: World, life: Life, name: StyleName) {
  const litAll = { value: w.P.lit };
  const S: FacadeStyle = STYLES[name];
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: S.glass ? 0.45 : 0.9, metalness: S.glass ? 0.35 : 0, envMapIntensity: 1.1 });
  mat.name = `facade-${name}`;
  mat.customProgramCacheKey = () => `facade-${name}`;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, life.uniforms, {
      uLitAll: litAll,
      uWinGlow: { value: new THREE.Color("#ffb45e").multiplyScalar(2.1 * w.P.lit) },
      uShopGlow: { value: new THREE.Color("#ffe2b4").multiplyScalar(2.2 * (w.mode === "day" ? 0 : 1)) },
    });
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace("#include <begin_vertex>", VERT_BODY);
    const cover = (S.x1 - S.x0) * (S.y1 - S.y0);
    sh.fragmentShader = /* glsl */ `
uniform vec3 uWinGlow;
uniform vec3 uShopGlow;
varying float vLit;
varying float vBid;
varying vec2 vCell;
float fHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
` + sh.fragmentShader
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
  float fWin = 0.0, fLit = 0.0, fShop = 0.0;
  {
    vec2 id = floor(vCell), fc = fract(vCell), aa = fwidth(vCell) * 0.75 + 0.0001;
    float r1 = fHash(id + vBid * 3.7), r2 = fHash(id.yx * 1.7 + vBid * 0.61);
    float x0 = ${f(S.x0)}, x1 = ${f(S.x1)}, y0 = ${f(S.y0)}, y1 = ${f(S.y1)};
    ${S.shop ? "fShop = step(id.y, 0.5); x0 = mix(x0, 0.05, fShop); x1 = mix(x1, 0.95, fShop); y0 = mix(y0, 0.1, fShop); y1 = mix(y1, 0.82, fShop);" : ""}
    float wx = smoothstep(x0 - aa.x, x0 + aa.x, fc.x) - smoothstep(x1 - aa.x, x1 + aa.x, fc.x);
    float wy = smoothstep(y0 - aa.y, y0 + aa.y, fc.y) - smoothstep(y1 - aa.y, y1 + aa.y, fc.y);
    // far away a window is smaller than a pixel: fade to the wall's average so it doesn't shimmer
    float far = clamp((max(aa.x, aa.y) - 0.22) * 2.4, 0.0, 1.0);
    fWin = mix(clamp(wx * wy, 0.0, 1.0), ${f(cover)}, far) * step(-0.5, id.y);
    ${S.glass
      ? "float on = step(fHash(vec2(id.y, vBid * 1.3)), vLit * 0.8) * step(r1, 0.72);"
      : "float on = step(r1, vLit * 0.62);"}
    fLit = mix(on * (0.35 + 0.65 * r2 * r2), vLit * 0.26, far);
    ${S.glass
      ? "vec3 frame = diffuseColor.rgb * 0.32 + 0.05; diffuseColor.rgb = mix(frame, diffuseColor.rgb * (0.82 + 0.3 * r2), fWin);"
      : "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.065, 0.09) * (0.7 + 0.6 * r2), fWin);"}
  }`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, ${S.glass ? "0.07" : "0.14"}, fWin);`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\n  metalnessFactor = mix(metalnessFactor, ${S.glass ? "0.9" : "0.65"}, fWin);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n  totalEmissiveRadiance += fWin * mix(uWinGlow * fLit, uShopGlow * (0.6 + 0.4 * fLit), fShop);`);
  };
  return mat;
}

/**
 * A plain coloured material that follows a building's height through the replay (roofs, sign bands).
 * glow > 0 makes the vertex colour shine at dusk and night, for the coloured bands.
 */
export function partMaterial(w: World, life: Life, opts: { roughness?: number; glow?: number } = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: opts.roughness ?? 0.9 });
  const glow = (opts.glow || 0) * (w.mode === "day" ? 0 : 1);
  mat.customProgramCacheKey = () => `part-${glow ? "g" : "p"}`;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, life.uniforms, { uPartGlow: { value: glow } });
    sh.vertexShader = "uniform sampler2D uLife;\nuniform float uLifeN;\nattribute float aBuilding;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
  transformed.y *= aBuilding < -0.5 ? 1.0 : texture2D(uLife, vec2((aBuilding + 0.5) / uLifeN, 0.5)).r;`);
    if (glow) sh.fragmentShader = "uniform float uPartGlow;\n" + sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uPartGlow;");
  };
  return mat;
}

/** points (and, last, their normal) moved to where they really stand */
function placed(points: number[][], n: number[], place: Place): number[][] {
  let cx = 0, cz = 0;
  for (const p of points) { cx += p[0]; cz += p[2]; }
  const out = points.map((p) => { const [x, z] = place.at(p[0], p[2]); return [x, p[1], z]; });
  if (n[0] || n[2]) { const a = place.turn(cx / points.length, cz / points.length), c = Math.cos(a), s = Math.sin(a); n = [c * n[0] - s * n[2], n[1], s * n[0] + c * n[2]]; }
  out.push(n);
  return out;
}

/** Collects quads for one material and turns them into a single mesh: one draw for a whole city's worth. */
export class Batch {
  /** where things drawn now end up: the bend of the city, a landmark's own land, or null for plain world positions */
  static place: Place | null = null;
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private bid: number[] = [];
  constructor(readonly withColor = false, readonly withBuilding = false) {}

  get empty() { return this.pos.length === 0; }

  /** corners a→b→c→d anticlockwise seen from the front; uvs go (u0,v0) at a to (u1,v1) at c */
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], u0: number, v0: number, u1: number, v1: number, color?: THREE.Color, building = -1) {
    if (Batch.place) [a, b, c, d, n] = placed([a, b, c, d], n, Batch.place);
    this.pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    for (let i = 0; i < 6; i++) {
      this.nor.push(n[0], n[1], n[2]);
      if (this.withColor) this.col.push(color!.r, color!.g, color!.b);
      if (this.withBuilding) this.bid.push(building);
    }
  }

  /** a flat rectangle on the ground at height y, with UVs in metres so textures keep their real size */
  ground(x0: number, z0: number, x1: number, z1: number, y: number, color?: THREE.Color) {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], x0, z1, x1, z0, color);
  }

  /** the four walls of a box standing on y0; UVs count window cells (cw wide, fh tall) */
  walls(cx: number, y0: number, cz: number, w: number, h: number, d: number, cw: number, fh: number, color?: THREE.Color, building = -1, vBase = 0) {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h;
    const nx = Math.max(1, Math.round(w / cw)), nz = Math.max(1, Math.round(d / cw)), ny = Math.max(1, Math.round(h / fh)), v1 = vBase + ny;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], 0, vBase, nx, v1, color, building);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], 0, vBase, nz, v1, color, building);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], 0, vBase, nx, v1, color, building);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], 0, vBase, nz, v1, color, building);
  }

  /** a plain box: walls and top (and the underside, for things you can see from below) */
  box(cx: number, y0: number, cz: number, w: number, h: number, d: number, color?: THREE.Color, underside = false, building = -1) {
    this.walls(cx, y0, cz, w, h, d, 4, 4, color, building);
    this.roof(cx, y0 + h, cz, w, d, color, building);
    if (underside) { const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2; this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], 0, 0, 1, 1, color, building); }
  }

  /** the top of a box */
  roof(cx: number, y: number, cz: number, w: number, d: number, color?: THREE.Color, building = -1) {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], x0, z1, x1, z0, color, building);
  }

  /** any flat polygon given as a fan around its first point (used for ground shadows) */
  fan(points: number[][], n: number[], color?: THREE.Color, building = -1) {
    if (Batch.place) { const all = placed(points, n, Batch.place); n = all.pop()!; points = all; }
    for (let i = 1; i + 1 < points.length; i++) {
      this.pos.push(...points[0], ...points[i], ...points[i + 1]);
      // a far-off cell, so wall shaders draw no window on these faces
      this.uv.push(0.5, -8.5, 0.5, -8.5, 0.5, -8.5);
      for (let k = 0; k < 3; k++) { this.nor.push(n[0], n[1], n[2]); if (this.withColor) this.col.push(color!.r, color!.g, color!.b); if (this.withBuilding) this.bid.push(building); }
    }
  }

  mesh(mat: THREE.Material, name = "") {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.withColor) g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    if (this.withBuilding) g.setAttribute("aBuilding", new THREE.Float32BufferAttribute(this.bid, 1));
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    return m;
  }
}
