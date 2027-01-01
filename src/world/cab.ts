// The driver's cab, as seen from the seat. +z is forwards, y = 0 is the track bed, the city is on the right (-x).
// The model and the way light falls in it are worked out beforehand by scripts/cab (real ray tracing: daylight through the
// windows, the ceiling lamps and the glow of the displays, each kept apart). What changes as the train turns is added
// here: the sun through the glass and the reflections of the windows.
import * as THREE from "three";
import type { World } from "./context";

/** where the eyes are */
export const EYE = new THREE.Vector3(0.06, 2.46, 4.72);

export interface Dash { speed: number; stops: string[]; next: number; waiting: boolean; way: number }
export interface Cab {
  group: THREE.Group;
  show: (d: Dash) => void;
  /** fetches the model the first time someone boards */
  ready: () => Promise<void>;
  /** the sun as seen from the cab, which turns with the line */
  face: () => void;
}

interface Model { geometry: THREE.BufferGeometry; light: THREE.Texture; scale: THREE.Vector3; low: THREE.Vector3 }
let model: Promise<Model> | null = null;
const BASE = import.meta.env.BASE_URL;
/** raise this after running scripts/cab again: browsers keep both files for a week, and they only fit each other */
const EDITION = "?v=1";

async function fetchModel(): Promise<Model> {
  const [packed, picture] = await Promise.all([
    fetch(`${BASE}assets/cab.bin${EDITION}`).then((r) => { if (!r.ok || !r.body) throw new Error("The train's cab could not be loaded"); return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); }),
    fetch(`${BASE}assets/cab_light.webp${EDITION}`).then((r) => r.blob()).then((b) => createImageBitmap(b)),
  ]);
  const size = new DataView(packed).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(packed, 4, size))) as { corners: number; indices: number; groups: Record<string, [number, number]>; light: [number, number, number]; low: [number, number, number]; grainLow: number };
  let at = 4 + size;
  const V = head.corners;
  const next = <T>(Type: { new (b: ArrayBuffer, o: number, n: number): T; BYTES_PER_ELEMENT: number }, n: number) => { const a = new Type(packed, at, n); at += Math.ceil((n * Type.BYTES_PER_ELEMENT) / 4) * 4; return a; };
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(next(Uint16Array, V * 4), 4));
  g.setAttribute("normal", new THREE.BufferAttribute(next(Int8Array, V * 4), 4, true));
  g.setAttribute("aTint", new THREE.BufferAttribute(next(Uint8Array, V * 4), 4, true));
  g.setAttribute("aFinish", new THREE.BufferAttribute(next(Uint8Array, V * 4), 4, true));
  g.setAttribute("aLight", new THREE.BufferAttribute(next(Uint16Array, V * 2), 2, true));
  g.setAttribute("aGrain", new THREE.BufferAttribute(next(Uint16Array, V * 2), 2));
  g.setIndex(new THREE.BufferAttribute(next(Uint16Array, head.indices), 1));
  ["solid", "ink", "screen"].forEach((k, i) => g.addGroup(head.groups[k][0], head.groups[k][1], i));
  g.userData.grainLow = head.grainLow;
  // the three grey pictures lie side by side in the file; on the card they become one picture's red, green and blue
  const S = picture.height, cv = document.createElement("canvas"); cv.width = S; cv.height = S;
  const c = cv.getContext("2d", { willReadFrequently: true })!, rgb = new Uint8Array(S * S * 4);
  for (let k = 0; k < 3; k++) { c.drawImage(picture, -k * S, 0); const px = c.getImageData(0, 0, S, S).data; for (let i = 0; i < S * S; i++) rgb[i * 4 + k] = px[i * 4]; }
  picture.close();
  const light = new THREE.DataTexture(rgb, S, S, THREE.RGBAFormat);
  light.minFilter = light.magFilter = THREE.LinearFilter; light.needsUpdate = true;
  return { geometry: g, light, scale: new THREE.Vector3(...head.light), low: new THREE.Vector3(...head.low) };
}

let grain: THREE.Texture | null = null;
/** red, green: the slope of a moulded surface; blue: smudges and dust; alpha: brushing */
function grainMap() {
  if (grain) return grain;
  const S = 256, d = new Uint8Array(S * S * 4), h = new Float32Array(S * S);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wrap = (v: number) => (v + S) % S;
  // pebbles: the distance to the nearest of many points
  const P = Array.from({ length: 2400 }, () => [rnd() * S, rnd() * S]), cell = 8, grid: number[][] = Array.from({ length: (S / cell) ** 2 }, () => []);
  P.forEach(([x, y], i) => grid[Math.floor(y / cell) * (S / cell) + Math.floor(x / cell)].push(i));
  const soft = (n: number) => { const a = Float32Array.from({ length: n * n }, rnd); return (x: number, y: number) => { const u = (x / S) * n, v = (y / S) * n, i = Math.floor(u), j = Math.floor(v), e = (t: number) => t * t * (3 - 2 * t), f = e(u - i), g = e(v - j), q = (a1: number, b1: number) => a[(b1 % n) * n + (a1 % n)]; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g; }; };
  const n1 = soft(5), n2 = soft(13), n3 = soft(40), lines = Float32Array.from({ length: S }, rnd);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let a = 99, b = 99; const cx = Math.floor(x / cell), cy = Math.floor(y / cell), G = S / cell;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const k of grid[((cy + j + G) % G) * G + ((cx + i + G) % G)]) { let dx = Math.abs(P[k][0] - x), dy = Math.abs(P[k][1] - y); dx = Math.min(dx, S - dx); dy = Math.min(dy, S - dy); const r = Math.hypot(dx, dy); if (r < a) { b = a; a = r; } else if (r < b) b = r; }
    h[y * S + x] = Math.min(1, (b - a) / 2.4);
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, gx = h[y * S + wrap(x + 1)] - h[y * S + wrap(x - 1)], gy = h[wrap(y + 1) * S + x] - h[wrap(y - 1) * S + x];
    d[i] = 128 + gx * 110; d[i + 1] = 128 + gy * 110; d[i + 2] = 255 * (n1(x, y) * 0.5 + n2(x, y) * 0.3 + n3(x, y) * 0.2); d[i + 3] = 255 * (0.65 * lines[y] + 0.35 * rnd());
  }
  grain = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.minFilter = THREE.LinearMipmapLinearFilter; grain.magFilter = THREE.LinearFilter; grain.generateMipmaps = true; grain.anisotropy = 4; grain.needsUpdate = true;
  return grain;
}

/** the glass, as scripts/cab/model.mjs builds it: where a ray through the cab leaves by a window, 0 to 1 */
const WINDOWS = /* glsl */ `
const float LEAN = 0.26;
float inside(vec2 lo, vec2 hi, vec2 q, float s) { vec2 a = smoothstep(-s, s, q - lo) * smoothstep(-s, s, hi - q); return a.x * a.y; }
/** wide = how blurred the edge is for every metre the light has travelled */
float windowAlong(vec3 p, vec3 d, float wide) {
  float sum = 0.0, den = d.z + LEAN * d.y;
  if (den > 0.0) {
    float t = (6.58 - p.z - LEAN * p.y) / den; vec2 q = p.xy + d.xy * t; float w = mix(1.2, 1.1, (q.y - 2.02) / 1.22);
    if (t > 0.0) sum = inside(vec2(-w, 2.02), vec2(w, 3.05), q, wide * t + 0.003);
  }
  if (abs(d.x) > 1e-4) {
    float t = (sign(d.x) * 1.36 - p.x) / d.x; vec2 q = p.zy + d.zy * t; float s = wide * t + 0.003;
    sum += inside(vec2(3.72, 2.02), vec2(5.92 - (q.y - 2.02) * 0.27, 3.2), q, s) + inside(vec2(1.5, 1.7), vec2(3.2, 3.2), q, s);
  }
  return min(sum, 1.0);
}
vec3 outside(vec3 d) { return mix(uLow, mix(uHaze, uSky, smoothstep(0.02, 0.6, d.y)), smoothstep(-0.06, 0.04, d.y)); }
`;
const UNIFORMS = /* glsl */ `
uniform vec3 uEye, uSun, uSunCol, uSky, uHaze, uLow, uLamp, uGlow, uScale;
`;
const VERT = /* glsl */ `
uniform vec3 uCorner; uniform float uGrainLow;
attribute vec4 aTint, aFinish; attribute vec2 aLight, aGrain;
varying vec3 vP, vN, vC; varying vec4 vF; varying vec2 vL, vG;
void main() {
  vP = position * 1e-4 + uCorner; vN = normal; vC = aTint.rgb * aTint.rgb; vF = aFinish; vL = aLight; vG = aGrain / 4000.0 + uGrainLow;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0);
}`;
const FRAG = /* glsl */ `
uniform sampler2D uLight, uGrain;
#ifdef SHEET
uniform sampler2D uSheet;
#endif
varying vec3 vP, vN, vC; varying vec4 vF; varying vec2 vL, vG;
${UNIFORMS}${WINDOWS}
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vP), tint = vC; float alpha = 1.0, gloss = vF.x, metal = vF.y;
  vec3 glow = vC * vF.w;
  #ifdef SHEET
    vec4 sheet = texture2D(uSheet, vG);
    #ifdef DISPLAY
      tint = vec3(0.008); glow = sheet.rgb * uGlow * 1.0; gloss = 0.9;
    #else
      tint = sheet.rgb; alpha = sheet.a; if (alpha < 0.02) discard; gloss = 0.3; glow = vec3(0.0);
    #endif
  #else
    // the surface itself: moulded pebbles, brushed metal, a little dust on what looks up, smudges on what shines
    vec4 g = texture2D(uGrain, vG * 5.0); float smudge = texture2D(uGrain, vG * 1.3 + 0.31).b;
    float brushed = step(0.95, vF.z), rough = vF.z * (1.0 - brushed);
    vec3 T = normalize(cross(N, vec3(0.31, 0.2, 0.93))), B = cross(N, T);
    N = normalize(N + (T * (g.r - 0.5) + B * (g.g - 0.5)) * rough * 0.55);
    tint *= 1.0 + (smudge - 0.5) * mix(0.02, 0.22, smoothstep(0.3, 0.7, rough)) + (g.a - 0.5) * 0.16 * brushed;
    tint = mix(tint, vec3(0.34, 0.32, 0.29), max(0.0, vN.y) * smoothstep(0.45, 0.8, smudge) * 0.03 * (1.0 - metal));
    gloss *= 1.0 - 0.1 * smoothstep(0.4, 0.75, smudge) - brushed * (1.0 - g.a) * 0.15;
  #endif
  vec3 baked = texture2D(uLight, vL).rgb; baked *= baked * uScale;
  vec3 fall = baked.r * mix(uSky, uHaze, 0.72) + baked.g * uLamp + baked.b * uGlow * vec3(1.0, 1.15, 1.4);
  float open = clamp(baked.r * 5.0, 0.0, 1.0);
  float sunny = dot(N, uSun) > 0.0 ? windowAlong(vP, uSun, 0.006) * open : 0.0;
  vec3 col = tint * (1.0 - metal) * (fall + uSunCol * sunny * max(dot(N, uSun), 0.0));
  // what the surface mirrors: the bright windows, sharp on gloss, a soft sheen on moulded plastic
  vec3 R = reflect(-V, N); float rest = 1.0 - gloss, f = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
  vec3 F = mix(vec3(0.04), vC, metal); F += (1.0 - F) * f * gloss * gloss;
  vec3 seen = outside(R) * windowAlong(vP, R, 0.02 + rest * rest * 0.9) * open * mix(0.45, 1.0, gloss) + fall * mix(0.35, 1.3, metal);
  float shine = pow(max(dot(R, uSun), 0.0), mix(12.0, 600.0, gloss * gloss)) * mix(0.25, 9.0, gloss * gloss);
  col += F * (seen + uSunCol * sunny * shine);
  col += glow;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** light outside and inside, by time of day: [sky, haze by the horizon, sea and town below, ceiling lamps, displays and lit keys] */
const AIR = {
  day: { sky: "#7ba6d6", skyK: 2.1, haze: "#e6eaee", hazeK: 2.5, low: "#93918a", lowK: 0.9, lamp: 0.0, glow: 0.8, sun: 4.6 },
  evening: { sky: "#6b6f94", skyK: 0.8, haze: "#e6b692", hazeK: 2.0, low: "#6b5450", lowK: 0.5, lamp: 5, glow: 0.7, sun: 4.0 },
  night: { sky: "#1b2f66", skyK: 0.1, haze: "#2c4177", hazeK: 0.16, low: "#33302e", lowK: 0.08, lamp: 8.5, glow: 0.6, sun: 0 },
};

const FONT = '"Bahnschrift", "DIN Alternate", "Segoe UI", system-ui, sans-serif';

/** everything printed in the cab on one sheet: the two panels, the ring round the emergency stop, the timetable */
function printed(stops: string[]) {
  const cv = document.createElement("canvas"); cv.width = 2048; cv.height = 1024;
  const g = cv.getContext("2d")!; g.scale(2, 2); g.textAlign = "center"; g.textBaseline = "middle";
  const ink = "rgba(222,222,214,.92)", say = (t: string, x: number, y: number, px = 13, w = 600) => { g.font = `${w} ${px}px ${FONT}`; g.fillText(t, x, y); };
  // left panel, 688 x 360 for 430 x 225 mm: 1.6 to the millimetre
  const X = (mm: number) => 344 + mm * 1.6, Y = (mm: number) => 180 - mm * 1.6;
  g.fillStyle = ink; g.strokeStyle = ink; g.lineWidth = 1.3;
  ["DOORS L", "DOORS R", "HORN", "HAZARD", "WIPER"].forEach((t, i) => say(t, X(-160 + i * 66), Y(81)));
  ["CAB LIGHT", "SANDING", "RESET"].forEach((t, i) => say(t, X(-160 + i * 66), Y(-14)));
  say("HEADLIGHT", X(55), Y(-14)); say("HEATING", X(145), Y(-14)); say("MODE", X(168), Y(84));
  for (const [x, y] of [[55, -45], [145, -45], [168, 52]]) for (let i = -2; i <= 2; i++) { const a = -Math.PI / 2 + i * 0.55; g.beginPath(); g.moveTo(X(x) + Math.cos(a) * 36, Y(y) + Math.sin(a) * 36); g.lineTo(X(x) + Math.cos(a) * 42, Y(y) + Math.sin(a) * 42); g.stroke(); }
  g.strokeStyle = "rgba(222,222,214,.35)"; g.beginPath(); g.moveTo(X(-195), Y(4)); g.lineTo(X(98), Y(4)); g.stroke();
  // pictures on the keys
  const on = (i: number, y: number, c: string, draw: (x: number, y: number) => void) => { g.save(); g.strokeStyle = g.fillStyle = c; g.lineWidth = 2; draw(X(-160 + i * 66), Y(y)); g.restore(); };
  void on;
  // right panel, 245 x 360 from x = 700 for 170 x 250 mm: 1.44 to the millimetre
  const PX = (mm: number) => 822.5 + mm * 1.44, PY = (mm: number) => 180 - mm * 1.44;
  g.fillStyle = ink; g.strokeStyle = ink; g.textAlign = "right";
  [["P4", 78], ["P3", 60], ["P2", 42], ["P1", 24], ["0", 0], ["B1", -24], ["B2", -42], ["B3", -60], ["EB", -78]].forEach(([t, y]) => { g.fillStyle = t === "EB" ? "#d9483c" : t === "0" ? "#fff" : ink; say(t as string, PX(-18), PY(y as number), 14); g.fillRect(PX(-14), PY(y as number) - 1, t === "0" ? 17 : 11, 2); });
  g.textAlign = "center"; g.fillStyle = ink; say("POWER", PX(18), PY(109), 13); say("BRAKE", PX(18), PY(-109), 13);
  // the ring: 128 x 128 at 704, 372
  g.save(); g.translate(768, 436); g.fillStyle = "#16130a"; g.font = `700 15px ${FONT}`; const ring = "EMERGENCY  STOP  •  "; [...ring].forEach((c, i) => { g.save(); g.rotate((i / ring.length) * Math.PI * 2 - 1.3); g.fillText(c, 0, -52); g.restore(); }); g.restore();
  // the timetable: 216 x 146 at 0, 366
  g.save(); g.translate(0, 366); g.fillStyle = "#26282c"; g.textAlign = "left"; say("LINE 1   CITY LOOP", 14, 30, 12, 700); g.textAlign = "right"; say("Weekdays", 202, 30, 9, 400); g.fillRect(14, 39, 188, 1.4);
  stops.forEach((s, i) => { g.textAlign = "left"; say(s, 14, 54 + i * 20, 10, 600); g.textAlign = "right"; for (let k = 0; k < 4; k++) say(`${String(7 + Math.floor((i * 4 + k * 15) / 60)).padStart(2, "0")}:${String((i * 4 + k * 15) % 60).padStart(2, "0")}`, 106 + k * 32, 54 + i * 20, 9, 400); g.fillStyle = "rgba(38,40,44,.3)"; g.fillRect(14, 64 + i * 20, 188, 0.7); g.fillStyle = "#26282c"; }); g.restore();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** the windscreen: its black printed border, old rain and dust outside the reach of the wipers */
function windscreen(mode: World["mode"]) {
  const cv = document.createElement("canvas"); cv.width = 2048; cv.height = 1040;
  const g = cv.getContext("2d")!; g.scale(2, 2); let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dirt = mode === "night" ? 0.25 : 1;
  for (let i = 0; i < 900; i++) {
    const x = rnd() * 1024, y = rnd() * 520, wiped = [300, 740].some((c) => { const r = Math.hypot(x - c, y - 540); return r < 430 && r > 90; });
    if (wiped && rnd() > 0.12) continue;
    g.fillStyle = `rgba(235,232,222,${(0.05 + rnd() * 0.13) * dirt})`; g.beginPath(); g.ellipse(x, y, 0.5 + rnd() * 1.3, 0.5 + rnd() * 1.9, 0.2, 0, 7); g.fill();
  }
  // the edge of the wiped arcs
  for (const c of [300, 740]) { g.strokeStyle = `rgba(235,232,222,${0.014 * dirt})`; g.lineWidth = 9; g.beginPath(); g.arc(c, 540, 430, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); }
  // ink fired onto the glass, ending in dots
  g.fillStyle = "#050506"; const B = 15;
  g.fillRect(0, 0, 1024, B); g.fillRect(0, 520 - B, 1024, B);
  const edge = (y: number) => 43 * (1 - y / 520); // the sides lean in
  g.beginPath(); g.moveTo(0, 0); g.lineTo(edge(0) + B, 0); g.lineTo(edge(520) + B, 520); g.lineTo(0, 520); g.fill();
  g.beginPath(); g.moveTo(1024, 0); g.lineTo(1024 - edge(0) - B, 0); g.lineTo(1024 - edge(520) - B, 520); g.lineTo(1024, 520); g.fill();
  for (let r = 0; r < 4; r++) { const d = 1.75 - r * 0.38, o = B + 1.5 + r * 3.6; for (let x = (r % 2) * 2.1; x < 1024; x += 4.2) for (const y of [o, 520 - o]) { g.beginPath(); g.arc(x, y, d, 0, 7); g.fill(); } for (let y = (r % 2) * 2.1; y < 520; y += 4.2) for (const x of [edge(y) + o, 1024 - edge(y) - o]) { g.beginPath(); g.arc(x, y, d, 0, 7); g.fill(); } }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function makeCab(w: World, stops: string[]): Cab {
  const { mode } = w, air = AIR[mode], group = new THREE.Group();
  group.name = "cab"; group.userData.dynamic = true;
  const C = (hex: string, k: number) => new THREE.Color(hex).multiplyScalar(k);
  const cv = document.createElement("canvas"); cv.width = 1376; cv.height = 320;
  const g = cv.getContext("2d")!, display = new THREE.CanvasTexture(cv);
  display.colorSpace = THREE.SRGBColorSpace; display.generateMipmaps = false; display.minFilter = THREE.LinearFilter;
  const uniforms = {
    uEye: { value: EYE }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: C(w.P.keyCol, air.sun) },
    uSky: { value: C(air.sky, air.skyK) }, uHaze: { value: C(air.haze, air.hazeK) }, uLow: { value: C(air.low, air.lowK) },
    uLamp: { value: C("#ffeddb", air.lamp) }, uGlow: { value: C("#ffffff", air.glow) },
    uScale: { value: new THREE.Vector3(1, 1, 1) }, uCorner: { value: new THREE.Vector3() }, uGrainLow: { value: 0 },
    uLight: { value: null as THREE.Texture | null }, uGrain: { value: null as THREE.Texture | null },
  };
  const own: THREE.Texture[] = [display];
  const material = (sheet: THREE.Texture | null, isDisplay = false) => new THREE.ShaderMaterial({
    uniforms: sheet ? { ...uniforms, uSheet: { value: sheet } } : uniforms, vertexShader: VERT, fragmentShader: FRAG,
    defines: { ...(sheet ? { SHEET: "" } : {}), ...(isDisplay ? { DISPLAY: "" } : {}) }, transparent: !!sheet && !isDisplay,
    polygonOffset: !!sheet, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });

  let asked: Promise<void> | null = null;
  const ready = () => asked ||= (model ||= fetchModel().catch((e) => { model = null; throw e; })).then((m) => {
    const ink = printed(stops), glass = windscreen(mode);
    own.push(ink, glass);
    uniforms.uScale.value.copy(m.scale); uniforms.uCorner.value.copy(m.low); uniforms.uGrainLow.value = m.geometry.userData.grainLow;
    uniforms.uLight.value = m.light; uniforms.uGrain.value = grainMap();
    const body = new THREE.Mesh(m.geometry, [material(null), material(ink), material(display, true)]);
    body.frustumCulled = false; body.renderOrder = -1; // nearest of all: drawn first, so nothing is painted behind it
    body.onBeforeRender = () => {};
    // the glass, drawn last of all
    const p = new THREE.BufferGeometry(), y0 = 2.0, y1 = 3.26, z = (y: number) => 6.58 - 0.26 * y - 0.012;
    p.setAttribute("position", new THREE.Float32BufferAttribute([1.22, y0, z(y0), -1.22, y0, z(y0), -1.22, y1, z(y1), 1.22, y1, z(y1)], 3));
    p.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); p.setIndex([0, 1, 2, 0, 2, 3]);
    const pane = new THREE.Mesh(p, new THREE.MeshBasicMaterial({ map: glass, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    pane.renderOrder = 50; pane.frustumCulled = false;
    group.add(body, pane);
    body.material[0].addEventListener("dispose", () => own.forEach((t) => t.dispose()));
  }).catch((e) => { asked = null; throw e; });

  const back = new THREE.Quaternion();
  const face = () => { uniforms.uSun.value.copy(w.keyDir).applyQuaternion(back.copy(group.quaternion).invert()); };

  // ---------- the displays: speed on the left, the line with its stops on the right ----------
  let last = "";
  const font = (px: number, bold = 600) => `${bold} ${px}px ${FONT}`;
  const show = (d: Dash) => {
    const kmh = Math.round(d.speed), key = [kmh, d.next, d.waiting, Math.round(d.way * 60)].join();
    if (key === last) return;
    last = key;
    g.fillStyle = "#070a0e"; g.fillRect(0, 0, 1376, 320);
    const grey = "#8f9aa8", pale = "#e6e9ec", line = "#2a323d";
    // the dial, 0 to 120, with a needle
    const cx = 196, cy = 168, R = 128, a = (v: number) => Math.PI * (0.78 + 1.44 * (v / 120));
    g.lineCap = "butt"; g.lineWidth = 7; g.strokeStyle = "#39424e"; g.beginPath(); g.arc(cx, cy, R + 6, a(0), a(120)); g.stroke();
    g.strokeStyle = "#d8b25a"; g.beginPath(); g.arc(cx, cy, R + 6, a(0), a(Math.max(0.1, kmh))); g.stroke();
    g.strokeStyle = pale; g.fillStyle = pale; g.textAlign = "center"; g.textBaseline = "middle";
    for (let v = 0; v <= 120; v += 5) { const big = v % 20 === 0, c = Math.cos(a(v)), s = Math.sin(a(v)), r = R - (big ? 18 : 9); g.lineWidth = big ? 3 : 1.5; g.beginPath(); g.moveTo(cx + c * (R - 2), cy + s * (R - 2)); g.lineTo(cx + c * r, cy + s * r); g.stroke(); if (big) { g.font = font(19, 500); g.fillText(String(v), cx + c * (R - 35), cy + s * (R - 35)); } }
    { const c = Math.cos(a(kmh)), s = Math.sin(a(kmh)); g.strokeStyle = pale; g.lineWidth = 6; g.beginPath(); g.moveTo(cx + c * 40, cy + s * 40); g.lineTo(cx + c * (R - 22), cy + s * (R - 22)); g.stroke(); }
    g.fillStyle = "#e6e9ec"; g.beginPath(); g.arc(cx, cy, 41, 0, 7); g.fill(); g.fillStyle = "#0b0e12"; g.font = font(44, 700); g.fillText(String(kmh), cx, cy + 3);
    g.fillStyle = grey; g.font = font(18, 400); g.fillText("km/h", cx, cy + 92);
    // beside it: what the train is doing
    const row = (i: number, name: string, value: string, c = pale) => { const y = 54 + i * 56; g.textAlign = "left"; g.fillStyle = grey; g.font = font(19, 400); g.fillText(name, 388, y); g.textAlign = "right"; g.fillStyle = c; g.font = font(24); g.fillText(value, 660, y); g.fillStyle = line; g.fillRect(388, y + 26, 272, 1.5); };
    row(0, "Limit", d.waiting ? "0" : "90"); row(1, "Line voltage", "752 V"); row(2, "Brake pressure", d.waiting ? "3.8 bar" : "0.0 bar"); row(3, "Doors", d.waiting ? "Open" : "Closed", d.waiting ? "#6fd08c" : pale); row(4, "Mode", "ATO", "#6fb4e8");
    // the line
    const L = 736, x0 = 786, x1 = 1318, n = d.stops.length, x = (i: number) => x0 + ((x1 - x0) * i) / (n - 1);
    g.fillStyle = "#121922"; g.fillRect(L - 16, 0, 656, 50); g.textAlign = "left"; g.fillStyle = pale; g.font = font(22); g.fillText("Line 1  City loop", L + 8, 27); g.textAlign = "right"; g.fillStyle = grey; g.font = font(20, 400); g.fillText("Train 04", 1352, 27);
    g.textAlign = "left"; g.fillStyle = grey; g.font = font(23, 400); g.fillText(d.waiting ? "Now at" : "Next stop", L + 8, 92); g.fillStyle = "#f2d28a"; g.font = font(50); g.fillText(d.stops[d.next], L + 6, 138);
    g.strokeStyle = "#44505f"; g.lineWidth = 9; g.beginPath(); g.moveTo(x0, 218); g.lineTo(x1, 218); g.stroke();
    const px = d.next === 0 ? x0 - 40 * (1 - d.way) : x(d.next - 1) + (x(d.next) - x(d.next - 1)) * d.way; // on the closing stretch it comes back in from the left
    g.strokeStyle = "#d8b25a"; g.beginPath(); g.moveTo(x0, 218); g.lineTo(Math.max(x0, px), 218); g.stroke();
    g.textAlign = "center"; d.stops.forEach((s, i) => { g.fillStyle = "#070a0e"; g.strokeStyle = i === d.next ? "#f2d28a" : pale; g.lineWidth = 4; g.beginPath(); g.arc(x(i), 218, 10, 0, 7); g.fill(); g.stroke(); g.fillStyle = i === d.next ? "#f2d28a" : grey; g.font = font(21, i === d.next ? 600 : 400); g.fillText(s, x(i), 258); });
    g.fillStyle = pale; g.beginPath(); g.roundRect(px - 21, 208, 42, 20, 6); g.fill();
    display.needsUpdate = true;
  };
  return { group, show, ready, face };
}
