// Building walls with their windows painted by the shader, instead of one small shape per window.
// A city of 40,000 windows then costs the graphics card nothing extra: the wall is still two triangles.
// Wall UVs are in "cells" (one window wide, one floor tall), so every wall shows whole windows.
import * as THREE from "three";
import type { World } from "./context";
import type { Life } from "./life";
import type { Place } from "./plan";
import { photo } from "./materials";
import { roofing, surfaceMap, weather } from "./surface";

export interface FacadeStyle {
  /** width of one window cell and height of one floor, in metres */
  cw: number;
  fh: number;
  /** the pane inside its cell, as fractions */
  x0: number; x1: number; y0: number; y1: number;
  /** how far the glass sits behind the wall, and how deep the room behind it is, in metres */
  set: number; room: number;
  /** upright bars across the pane */
  bars: number;
  /** curtain wall: the whole face is glass with thin frames, and whole floors light up together */
  glass?: boolean;
  /** a pale floor edge under each row of windows, with the shade of the one above on them (balconies) */
  slab?: boolean;
  /** a prepared picture of a real-looking front: its name, how many cells it holds across and up, the colour of its bare wall, and how far our own wall colour replaces that */
  front?: { name: string; nx: number; ny: number; mean: number[]; tint: number };
  /** the bare wall between the windows we draw ourselves: a photo, the metres it covers, its average colour */
  bare?: { name: string; size: number; mean: number[] };
  /** street level is a shopfront band */
  shop?: boolean;
}

export const STYLES = {
  /** flats and older offices: separate windows in a solid wall */
  punched: { set: 0.26, room: 4.5, bars: 1, front: { name: "front_018", nx: 6, ny: 6, mean: [0.328, 0.267, 0.229], tint: 0.8 }, cw: 3.1, fh: 3.1, x0: 0.22, x1: 0.78, y0: 0.26, y1: 0.76, shop: true },
  /** offices: long bands of glass between solid floor edges */
  ribbon: { set: 0.16, room: 7, bars: 0, front: { name: "front_025", nx: 12, ny: 12, mean: [0.133, 0.126, 0.118], tint: 0.62 }, cw: 3.3, fh: 3.3, x0: 0.03, x1: 0.97, y0: 0.3, y1: 0.76, shop: true },
  /** tall narrow piers with glass between them, from floor to floor */
  fins: { set: 0.42, room: 6, bars: 0, front: { name: "front_021", nx: 16, ny: 12, mean: [0.332, 0.281, 0.196], tint: 0.6 }, cw: 2.55, fh: 3.4, x0: 0.26, x1: 0.86, y0: 0.14, y1: 0.98, shop: true },
  /** flats with a balcony along every floor */
  flats: { set: 0.35, room: 5, bars: 2, front: { name: "front_022", nx: 12, ny: 12, mean: [0.244, 0.174, 0.139], tint: 0.85 }, cw: 3.3, fh: 3.2, x0: 0.08, x1: 0.92, y0: 0.3, y1: 0.86, slab: true, shop: true },
  /** towers: all glass */
  glass: { set: 0.05, room: 7, bars: 0, front: { name: "front_023", nx: 16, ny: 8, mean: [0.216, 0.217, 0.219], tint: 0.5 }, cw: 1.8, fh: 3.7, x0: 0.05, x1: 0.95, y0: 0.07, y1: 0.93, glass: true },
  /** big sheds and stores: a blank wall with a strip of high windows */
  blank: { set: 0.2, room: 9, bars: 3, bare: { name: "wall_panels", size: 7, mean: [0.317, 0.235, 0.165] }, cw: 5.2, fh: 5.6, x0: 0.2, x1: 0.8, y0: 0.62, y1: 0.82 },
  /** houses: a few small windows, no shopfront */
  house: { set: 0.16, room: 3.6, bars: 1, bare: { name: "wall_brick", size: 2.6, mean: [0.358, 0.235, 0.167] }, cw: 2.6, fh: 3.0, x0: 0.28, x1: 0.72, y0: 0.3, y1: 0.74 },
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
varying float vUp;
varying vec2 vCell;
`;
const VERT_BODY = /* glsl */ `#include <begin_vertex>
  // -1 = belongs to no repo (station, terminal, sheds): always standing, a third of the windows lit
  vec4 lifeV = aBuilding < -0.5 ? vec4(1.0, 0.34 * uLitAll, 0.0, 0.0) : texture2D(uLife, vec2((aBuilding + 0.5) / uLifeN, 0.5));
  transformed.y *= lifeV.r;
  vLit = lifeV.g;
  vUp = transformed.y;
  vBid = aBuilding;
  vCell = uv;`;

/** a wall material for one window style; the wall colour comes from the vertex colours */
export function facadeMaterial(w: World, life: Life, name: StyleName) {
  const litAll = { value: w.P.lit }, day = w.mode === "day", S: FacadeStyle = STYLES[name];
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: S.glass ? 0.45 : 0.92, metalness: 0 });
  mat.userData.shiny = false; // its windows mirror the sky by themselves
  mat.name = `facade-${name}`;
  mat.customProgramCacheKey = () => `facade-${name}-${day}`;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, life.uniforms, {
      uLitAll: litAll,
      uSurface: { value: surfaceMap() },
      ...(S.front ? { uFront: { value: photo(S.front.name) }, uKnow: { value: photo(`${S.front.name}_k`, false) } } : {}),
      ...(S.bare ? { uBare: { value: photo(S.bare.name) } } : {}),
      uWinGlow: { value: new THREE.Color("#ffb066").multiplyScalar((S.glass ? 1.9 : 2.3) * w.P.lit) },
      uShopGlow: { value: new THREE.Color("#ffd2a0").multiplyScalar(day ? 0.5 : 2.4) },
      // daylight that falls into a room through its window
      uInside: { value: new THREE.Color(day ? "#8fa0ae" : "#3c4356").multiplyScalar(day ? 0.34 : w.mode === "evening" ? 0.16 : 0.05) },
      // the sky as window glass mirrors it, and the bright side where the light comes from
      uSkyLow: { value: w.sky.horizon.clone() }, uSkyHigh: { value: w.mode === "evening" ? new THREE.Color("#7488b4") : w.sky.zenith.clone().lerp(w.sky.horizon, 0.25) },
      uSunSide: { value: new THREE.Color(w.P.keyCol).multiplyScalar(w.mode === "evening" ? 1.3 : day ? 0.7 : 0.05) }, uSunAt: { value: w.keyDir.clone() },
    });
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace("#include <begin_vertex>", VERT_BODY);
    const cover = (S.x1 - S.x0) * (S.y1 - S.y0);
    sh.fragmentShader = /* glsl */ `
uniform vec3 uWinGlow, uShopGlow, uInside, uSkyLow, uSkyHigh, uSunSide, uSunAt;
uniform sampler2D uSurface${S.front ? ", uFront, uKnow" : ""}${S.bare ? ", uBare" : ""};
varying float vLit;
varying float vBid;
varying float vUp;
varying vec2 vCell;
float fHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
/** 1 inside the rectangle lo..hi, with edges as soft as a pixel */
float fBox(vec2 p, vec2 lo, vec2 hi, vec2 aa) { vec2 k = smoothstep(lo - aa, lo + aa, p) - smoothstep(hi - aa, hi + aa, p); return clamp(k.x * k.y, 0.0, 1.0); }
/** what a line of sight meets inside a room: at = where it passes the glass (in cells), go = how far it drifts per metre inwards */
vec3 fRoom(vec2 at, vec2 go, float deep, float r, float s) {
  vec2 far2 = (step(0.0, go) - at) * vec2(${f(S.cw)}, ${f(S.fh)}) / (go + (step(0.0, go) - 0.5) * 0.002);
  float t = min(deep, min(far2.x, far2.y));
  vec2 p = at + go * t / vec2(${f(S.cw)}, ${f(S.fh)});
  vec3 wall = mix(vec3(0.82, 0.72, 0.58), r > 0.6 ? vec3(0.62, 0.7, 0.74) : vec3(0.86, 0.82, 0.76), s);
  vec3 c;
  if (t == deep) { // the wall at the back: a picture or a shelf, and dark furniture along the floor
    c = wall * 0.72;
    c = mix(c, vec3(0.2, 0.15, 0.11) * (0.6 + s), step(p.y, 0.2 + 0.24 * fHash(vec2(floor(p.x * 3.0 + r * 9.0), r * 31.0))));
    c = mix(c, vec3(0.3 * r, 0.22, 0.32 * s), step(abs(p.x - 0.3 - 0.4 * r), 0.13) * step(abs(p.y - 0.62), 0.09));
  } else if (t == far2.y) c = go.y > 0.0 ? vec3(0.95, 0.92, 0.86) + 1.5 * step(abs(p.x - 0.5), 0.16) * step(abs(t - 0.45 * deep), 0.13 * deep) : vec3(0.26, 0.19, 0.13);
  else c = wall * 0.55;
  return c * (1.0 - 0.4 * t / deep);
}
` + sh.fragmentShader
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
  float fWin = 0.0, fPane = 0.0;
  vec3 fGlow = vec3(0.0), fTilt = vec3(0.0);
  {
    vec2 M = vec2(${f(S.cw)}, ${f(S.fh)});
    vec2 id = floor(vCell), fc = fract(vCell), aa = fwidth(vCell) * 0.75 + 0.0001; float bid = floor(vBid + 0.5); // whole again: the tiniest drift across a wall would speckle the windows
    float r1 = fHash(id + bid * 3.7), r2 = fHash(id.yx * 1.7 + bid * 0.61), r3 = fHash(id * 2.3 + bid * 1.9 + 4.0);
    float wide = max(aa.x, aa.y);
    // up close a window has depth and a room; from far away only its average is left, so it doesn't shimmer
    float near = 1.0 - smoothstep(0.05, 0.12, wide), far = clamp((wide - 0.22) * 2.4, 0.0, 1.0);
    vec2 lo = vec2(${f(S.x0)}, ${f(S.y0)}), hi = vec2(${f(S.x1)}, ${f(S.y1)});
    float shop = ${S.shop ? "step(id.y, 0.5) * step(-0.5, id.y)" : "0.0"};
    ${S.shop ? "lo = mix(lo, vec2(0.04, 0.05), shop); hi = mix(hi, vec2(0.96, 0.78), shop);" : ""}
    fWin = mix(fBox(fc, lo, hi, aa), ${f(cover)}, far) * step(-0.5, id.y);

    // the line of sight, seen from the wall: along it, up it, and into it
    vec3 N = normalize(vNormal), U = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), T = normalize(cross(U, N) + vec3(1e-5)), D = -normalize(vViewPosition);
    float into = max(-dot(D, N), 0.06);
    vec2 go = clamp(vec2(dot(D, T), dot(D, cross(N, T))) / into, -6.0, 6.0);

    // the wall itself: brick courses on red walls, grain and panel joints on the others, stains running down from the sills
    vec2 metres = vCell * M;
    float red = step(4.2, diffuseColor.r / max(diffuseColor.b, 0.001));
    vec4 fine = texture2D(uSurface, metres * mix(vec2(0.26), vec2(0.52, 0.78), red)), wideMap = texture2D(uSurface, metres * vec2(0.055, 0.037) + bid * 0.137);
    vec3 wall = diffuseColor.rgb;
    wall *= mix(0.66 + 0.68 * fine.r, 1.0, 0.0) * (1.0 - red) + red * (0.55 + 0.95 * fine.g);
    wall = mix(wall, vec3(0.42, 0.39, 0.35), red * smoothstep(0.76, 0.88, fine.g) * 0.75);
    ${S.bare ? `wall = diffuseColor.rgb * mix(vec3(1.0), texture2D(uBare, metres / ${f(S.bare.size)}).rgb / vec3(${S.bare.mean.map(f).join(", ")}), ${name === "house" ? "0.45" : "0.75"});` : ""}
    wall *= 0.68 + 0.64 * wideMap.b;
    float under = (1.0 - smoothstep(0.0, lo.y, lo.y - fc.y)) * step(fc.y, lo.y) * step(lo.x, fc.x) * step(fc.x, hi.x);
    wall *= 1.0 - 0.2 * under * wideMap.b * 1.6 * (1.0 - shop);
    vec2 edge = min(fc, 1.0 - fc) * M;
    wall *= 1.0 - (1.0 - red) * near * 0.3 * (1.0 - smoothstep(0.01, 0.035, min(edge.x + ${name === "house" ? "9.0" : "0.0"}, edge.y)));
    ${S.slab ? "{ float sl = (1.0 - smoothstep(0.13 - aa.y, 0.13 + aa.y, fc.y)) * step(0.5, id.y) * (1.0 - far); wall = mix(wall * (1.0 - 0.45 * smoothstep(0.55, 1.0, fc.y) * (1.0 - far)), vec3(0.6, 0.58, 0.54) * (0.6 + 0.6 * fine.r), sl); }" : ""}
    // a stone sill catches the light under each window
    ${S.glass || S.slab ? "" : "{ float sill = fBox(fc, vec2(lo.x - 0.03, lo.y - 0.045), vec2(hi.x + 0.03, lo.y), aa) * (1.0 - shop) * near; wall = mix(wall, vec3(0.66, 0.63, 0.57) * (0.7 + 0.5 * fine.r), sill * 0.85); }"}
    ${S.shop ? `{ // over a shopfront: a painted board with something written on it, another one every few metres
      float g3 = floor(id.x / 3.0), h3 = fHash(vec2(g3 * 3.1 + 1.0, bid * 0.77 + 2.0)), u3 = (id.x / 3.0 - g3 + fc.x / 3.0);
      float board = shop * smoothstep(0.8 - aa.y, 0.8 + aa.y, fc.y) * (1.0 - smoothstep(0.96 - aa.y, 0.96 + aa.y, fc.y));
      vec3 paint = h3 < 0.25 ? vec3(0.02, 0.07, 0.06) : h3 < 0.5 ? vec3(0.03, 0.045, 0.1) : h3 < 0.75 ? vec3(0.14, 0.025, 0.03) : vec3(0.035);
      float write = step(0.22, u3) * step(u3, 0.5 + 0.3 * h3) * step(abs(fc.y - 0.88), 0.035) * step(0.3, fHash(vec2(floor(u3 * 34.0), g3 + bid))) * near;
      wall = mix(wall, mix(paint, vec3(0.85, 0.8, 0.7), write), board);
      fGlow += board * write * uShopGlow * 0.4;
    }` : ""}

    // is somebody in?
    ${S.glass
      ? "float on = step(r1, vLit * (0.12 + 0.95 * fHash(vec2(id.y, bid * 1.3)) * fHash(vec2(floor(id.x / 5.0) + id.y, bid))));"
      : "float on = step(r1, vLit * 0.62);"}
    float lamp = on * (0.35 + 0.95 * r2 * r2);
    vec3 tone = r3 > 0.8 ? vec3(0.72, 1.05, 1.7) : mix(vec3(1.0), vec3(1.0, 1.14, 1.4), r2); // most lamps are warm, a few rooms are lit white

    vec2 at = fc + go * ${f(S.set)} / M * near; // where the eye meets the glass, set back in its opening
    vec2 rim = 0.045 / M;
    float pane = mix(fWin, fWin * fBox(at, lo + rim, hi - rim, aa), near);
    ${S.bars ? `pane *= mix(1.0, smoothstep(0.022, 0.022 + aa.x * M.x, abs(fract((at.x - lo.x) / (hi.x - lo.x) * ${f(S.bars + 1)} + 0.5) - 0.5) * (hi.x - lo.x) / ${f(S.bars + 1)} * M.x), near * (1.0 - shop));` : ""}
    vec3 seen = vec3(0.42, 0.37, 0.3);
    if (near > 0.01 && fWin > 0.01) {
      vec3 room = fRoom(clamp(at, 0.002, 0.998), go, mix(${f(S.room)}, 6.0, shop), r2, r3);
      ${S.glass || name === "blank" ? "" : `// curtains, drawn a little or nearly shut
      float cloth = step(r3, 0.55) * (1.0 - shop), open = 0.5 * fHash(id * 5.1 + bid), side = abs(at.x - (lo.x + hi.x) * 0.5) / (hi.x - lo.x);
      room = mix(room, vec3(0.75, 0.68, 0.58) * (0.62 + 0.25 * sin(at.x * M.x * 42.0)), cloth * step(open, side));`}
      seen = mix(seen, room, near);
    }
    // what glass mirrors: the sky, the bright side of it, and the dark street below. No two panes hang quite straight.
    fTilt = (T * (r1 - 0.5) + U * (r2 - 0.5)) * ${S.glass ? "0.035" : "0.02"};
    vec3 R = (vec4(reflect(D, normalize(N + fTilt)), 0.0) * viewMatrix).xyz;
    vec3 sky = mix(uSkyLow, uSkyHigh, clamp(R.y * 1.6, 0.0, 1.0)) + uSunSide * pow(max(dot(R, uSunAt), 0.0), 7.0);
    sky = mix(uSkyLow * vec3(0.14, 0.15, 0.17), sky, smoothstep(-0.06 - vUp * 0.004, 0.2 - min(vUp * 0.004, 0.2), R.y));
    float mirror = ${S.glass ? (day ? "0.52" : "0.34") : day ? "0.24" : "0.13"} + ${S.glass ? "0.6" : "0.7"} * pow(1.0 - into, 4.0);
    ${S.glass ? "float spandrel = (1.0 - smoothstep(0.24 - aa.y, 0.24 + aa.y, fc.y)) * (1.0 - far); lamp *= 1.0 - spandrel; seen *= 1.0 - 0.75 * spandrel; vec3 dye = mix(vec3(1.0), diffuseColor.rgb * 1.7 + 0.12, 0.85);" : "vec3 dye = vec3(1.0);"}
    fPane = pane;
    vec3 light = mix(uWinGlow * tone * mix(lamp, vLit * 0.24, far), uShopGlow * (0.55 + 0.6 * r2), shop);
    fGlow += pane * (seen * (light + uInside) * (1.0 - mirror * 0.7) + sky * mirror * dye);
    ${S.front ? `{ // above the shops the prepared picture takes over
      vec2 grid = vec2(${f(S.front.nx)}, ${f(S.front.ny)}), puv = (vCell + floor(vec2(fHash(vec2(bid, 3.1)), fHash(vec2(bid, 8.7))) * grid)) / grid;
      vec3 ph = texture2D(uFront, puv).rgb, know = texture2D(uKnow, puv).rgb;
      float body = step(-0.5, id.y), glassy = know.b * body, up = body * (1.0 - shop);
      // our wall colour on their wall: the picture keeps its courses, joints and shade
      vec3 paint = diffuseColor.rgb / vec3(${S.front.mean.map(f).join(", ")}), skin = ph * mix(mix(vec3(1.0), paint, ${f(S.front.tint)}), vec3(1.0), glassy);
      skin *= (0.8 + 0.4 * wideMap.b) * mix(1.0, 0.8 + 0.4 * fine.r, near * (1.0 - glassy));
      // which rooms are lit is ours to say, what they look like is theirs
      float some = mix(on, vLit * ${S.glass ? "0.42" : "0.62"}, far) * (0.55 + 0.75 * r2);
      vec3 room = know.r * uWinGlow * mix(vec3(0.62, 0.95, 1.5), vec3(1.05, 0.92, 0.72), know.g) * some * 0.9;
      vec3 shine = sky * mix(vec3(1.0), diffuseColor.rgb * 1.5 + 0.2, ${S.glass ? "0.8" : "0.0"}) * glassy * mirror * (1.0 - 0.35 * r3);
      fWin *= shop; fPane = mix(glassy, pane, shop);
      wall = mix(diffuseColor.rgb * 0.8, mix(skin * (1.0 - 0.6 * glassy * mirror), wall, shop), body);
      fGlow = mix(room + shine, fGlow, 1.0 - up);
    }` : ""}
    // frame and the sides of the opening, in the shade of the wall
    vec3 reveal = ${S.glass ? "vec3(0.16, 0.17, 0.18)" : "mix(wall * 0.45, vec3(0.2, 0.19, 0.18), 0.35)"};
    diffuseColor.rgb = mix(wall, mix(reveal, vec3(0.012), pane / max(fWin, 0.001)), fWin);
    // streets are deep: walls darken towards the pavement, as if every corner kept a little shade
    diffuseColor.rgb *= ${name === "house" ? "mix(0.72, 1.0, smoothstep(0.0, 3.0, vUp))" : "mix(0.55, 1.0, smoothstep(0.0, 14.0, vUp))"};
  }`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.12, fPane);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n  normal = normalize(normal + fTilt * fPane);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n  totalEmissiveRadiance += fGlow;`);
  };
  return mat;
}

/**
 * A plain coloured material that follows a building's height through the replay (roofs, sign bands).
 * glow > 0 makes the vertex colour shine at dusk and night, for the coloured bands.
 */
export function partMaterial(w: World, life: Life, opts: { roughness?: number; glow?: number; roof?: boolean } = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: opts.roughness ?? 0.9 });
  const glow = (opts.glow || 0) * (w.mode === "day" ? 0 : 1);
  mat.customProgramCacheKey = () => `part-${glow ? "g" : "p"}${opts.roof ? "r" : ""}`;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, life.uniforms, { uPartGlow: { value: glow } });
    sh.vertexShader = "uniform sampler2D uLife;\nuniform float uLifeN;\nattribute float aBuilding;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
  transformed.y *= aBuilding < -0.5 ? 1.0 : texture2D(uLife, vec2((aBuilding + 0.5) / uLifeN, 0.5)).r;`);
    if (opts.roof) roofing(sh, photo("roof_flat"), photo("roof_tiles")); else weather(sh);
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
    this.face(a, b, c, d, n, [u0, v0, u1, v0, u1, v1, u0, v1], color, building);
  }

  /** the same with its own uv at each corner */
  face(a: number[], b: number[], c: number[], d: number[], n: number[], uv: number[], color?: THREE.Color, building = -1) {
    if (Batch.place) [a, b, c, d, n] = placed([a, b, c, d], n, Batch.place);
    this.pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    this.uv.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5], uv[0], uv[1], uv[4], uv[5], uv[6], uv[7]);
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

  /**
   * Walls between two outlines with the same number of corners, one at height y0 and one at height top(corner).
   * inside = seen from within (the back of a roof edge). vBase: 1 for walls that don't start at street level.
   */
  prism(low: [number, number][], high: [number, number][], y0: number, top: (i: number) => number, cw: number, fh: number, color?: THREE.Color, building = -1, vBase = 0, inside = false) {
    const n = low.length, floors = Math.max(1, Math.round((Math.min(...low.map((_, i) => top(i))) - y0) / fh)), tall = Math.min(...low.map((_, i) => top(i))) - y0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, dx = low[j][0] - low[i][0], dz = low[j][1] - low[i][1], len = Math.hypot(dx, dz) || 1, cells = Math.max(1, Math.round(len / cw));
      const a = [low[i][0], y0, low[i][1]], b = [low[j][0], y0, low[j][1]], c = [high[j][0], top(j), high[j][1]], d = [high[i][0], top(i), high[i][1]];
      const v = (k: number) => vBase + (floors * (top(k) - y0)) / tall;
      if (inside) this.face(b, a, d, c, [dz / len, 0, -dx / len], [cells, vBase, 0, vBase, 0, v(i), cells, v(j)], color, building);
      else this.face(a, b, c, d, [-dz / len, 0, dx / len], [0, vBase, cells, vBase, cells, v(j), 0, v(i)], color, building);
    }
  }

  /** a strip round an outline between two heights, each given per corner: roof edges and their coloured bands */
  strip(line: [number, number][], from: (i: number) => number, to: (i: number) => number, color?: THREE.Color, building = -1, inside = false) {
    for (let i = 0, n = line.length; i < n; i++) {
      const j = (i + 1) % n, [ax, az] = line[i], [bx, bz] = line[j], len = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / len, nz = (bx - ax) / len;
      const a = [ax, from(i), az], b = [bx, from(j), bz], c = [bx, to(j), bz], d = [ax, to(i), az];
      if (inside) this.face(b, a, d, c, [-nx, 0, -nz], [0, 0, 1, 0, 1, 1, 0, 1], color, building);
      else this.face(a, b, c, d, [nx, 0, nz], [0, 0, 1, 0, 1, 1, 0, 1], color, building);
    }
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
