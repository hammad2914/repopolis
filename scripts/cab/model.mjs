// The driver's cab as a model: every part with its shape, colour and finish. +z is forwards, +x is the driver's left,
// y = 0 is the track bed. Only bake.mjs reads this; the page loads the finished files from public/assets.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeVertices, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

/** the windscreen: corners on the glass, which leans back as it rises (shared with src/world/cab.ts) */
export const LEAN = 0.26, GLASS = 6.06, FOOT = 2.02, TOP = 3.24, HALF = [1.2, 1.1];
export const SIDE_WINDOWS = [[[3.72, 2.02], [5.92, 2.02], [5.6, 3.2], [3.72, 3.2]], [[1.5, 1.7], [3.2, 1.7], [3.2, 3.2], [1.5, 3.2]]];

// finishes: how glossy, how metallic, how grained (0 smooth, .35 fine, .7 moulded, 1 brushed), glowing
const F = {
  shell: { c: "#b4b1a8", gloss: 0.34, grain: 0.3 }, // painted fibreglass
  dash: { c: "#47484a", gloss: 0.2, grain: 0.7 }, // soft moulded plastic
  dark: { c: "#2b2c2e", gloss: 0.3, grain: 0.5 },
  rubber: { c: "#0e0f10", gloss: 0.22, grain: 0.35 },
  gloss: { c: "#08090a", gloss: 0.94, grain: 0 }, // the glass front of the displays
  plate: { c: "#55575a", gloss: 0.46, grain: 0.35, metal: 0.2 }, // anodised panels
  steel: { c: "#a8a7a3", gloss: 0.68, grain: 1, metal: 1 },
  chrome: { c: "#c9c8c4", gloss: 0.9, grain: 0, metal: 1 },
  cap: { c: "#4a4d50", gloss: 0.55, grain: 0 },
  white: { c: "#d6d3c8", gloss: 0.5, grain: 0 },
  green: { c: "#1f9a56", gloss: 0.6, grain: 0, glow: 0.55 },
  amber: { c: "#d08a1c", gloss: 0.6, grain: 0, glow: 0.5 },
  red: { c: "#a81a14", gloss: 0.66, grain: 0 },
  yellow: { c: "#c99a12", gloss: 0.45, grain: 0.3 },
  cloth: { c: "#25272b", gloss: 0.05, grain: 0.7 },
  floor: { c: "#45474a", gloss: 0.3, grain: 0.5 },
  lamp: { c: "#fff3df", gloss: 0.2, grain: 0, glow: 1 },
  paper: { c: "#e4e0d4", gloss: 0.06, grain: 0 },
};

export function build() {
  const parts = [], screens = [];
  const at = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
  /** mm = size of a light texel; kind: solid, lamp (gives light), ink (printed words, casts no shadow), screen */
  const put = (geo, finish, m = null, { mm = 7, kind = "solid", glow } = {}) => {
    const g = geo.clone(); if (m) g.applyMatrix4(m);
    const f = F[finish];
    parts.push({ g, mm, kind, c: new THREE.Color(f.c), gloss: f.gloss, metal: f.metal || 0, grain: f.grain, glow: glow ?? f.glow ?? 0 });
  };
  const rbox = (w, h, d, r = 0.006, seg = 2) => new RoundedBoxGeometry(w, h, d, Math.max(1, seg - 1), Math.min(r, w / 2.01, h / 2.01, d / 2.01));
  const disc = (r0, r1, h, n = 20) => new THREE.CylinderGeometry(r0, r1, h, n).rotateX(Math.PI / 2); // stands on a surface: its axis is the local z
  const soft = (points, r) => {
    const s = new THREE.Path(), n = points.length;
    points.forEach((p, i) => {
      const a = points[(i + n - 1) % n], b = points[(i + 1) % n], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
      const from = [p[0] + ((a[0] - p[0]) / la) * r, p[1] + ((a[1] - p[1]) / la) * r], to = [p[0] + ((b[0] - p[0]) / lb) * r, p[1] + ((b[1] - p[1]) / lb) * r];
      if (i) s.lineTo(...from); else s.moveTo(...from);
      s.quadraticCurveTo(p[0], p[1], to[0], to[1]);
    });
    s.closePath(); return s;
  };
  const plate = (outer, r, holes, depth, bevel = 0.012, seg = 3) => {
    const s = new THREE.Shape(r ? soft(outer, r).getPoints(5) : outer.map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes.push(...holes);
    return toCreasedNormals(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: Math.max(1, seg - 1), curveSegments: 6 }), 0.75);
  };
  const rect = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const tube = (points, r, n = 40, k = 9) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "centripetal"), n, r, k);

  // ---------- the front wall around the windscreen ----------
  const lean = new THREE.Matrix4().makeShear(0, 0, 0, -LEAN, 0, 0), front = (z) => new THREE.Matrix4().makeTranslation(0, 0, z + LEAN * 2).multiply(lean);
  const pane = [[-HALF[0], FOOT], [HALF[0], FOOT], [HALF[1], TOP], [-HALF[1], TOP]], grow = (k) => pane.map(([x, y]) => [x + Math.sign(x) * k, y + (y > 2.5 ? k : -k)]);
  put(plate([[-1.5, 0.9], [1.5, 0.9], [1.5, 3.9], [-1.5, 3.9]], 0, [soft(grow(0.075), 0.2)], 0.1, 0.035, 5), "shell", front(5.99), { mm: 8 });
  put(plate(grow(0.05), 0.19, [soft(grow(-0.002), 0.15)], 0.035, 0.014, 4), "rubber", front(6.0), { mm: 5 });
  // ---------- the sides: a window beside the seat, a door with another behind it ----------
  for (const s of [-1, 1]) {
    const turn = new THREE.Matrix4().set(0, 0, s, s * 1.36, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1);
    const grown = (p, k) => { const cx = (p[0][0] + p[1][0]) / 2; return p.map(([z, y]) => [z + Math.sign(z - cx) * k, y + (y > 2.5 ? k : -k)]); };
    put(plate([[0.6, 0.9], [6.31, 0.9], [5.53, 3.9], [0.6, 3.9]], 0, SIDE_WINDOWS.map((p) => soft(grown(p, 0.03), 0.16)), 0.1, 0.03, 4), "shell", turn, { mm: 11 });
    for (const p of SIDE_WINDOWS) put(plate(grown(p, 0.026), 0.16, [soft(grown(p, -0.008), 0.14)], 0.03, 0.01, 3), "rubber", new THREE.Matrix4().makeTranslation(-s * 0.026, 0, 0).multiply(turn), { mm: 7 });
    // a padded sill, seams between the panels, the door with its lever
    put(rbox(0.09, 0.07, 2.35, 0.028, 4), "dash", at(s * 1.3, 1.94, 4.75), { mm: 6 });
    for (const z of [3.45, 1.28]) put(rbox(0.006, 2.5, 0.012, 0.002, 1), "rubber", at(s * 1.327, 2.3, z), { mm: 12 });
    put(rbox(0.006, 0.01, 2.2, 0.002, 1), "rubber", at(s * 1.327, 1.5, 2.36), { mm: 12 });
    put(rbox(0.02, 0.17, 0.05, 0.009), "steel", at(s * 1.318, 1.56, 3.3), { mm: 4 });
    put(tube([[s * 1.3, 1.6, 3.3], [s * 1.255, 1.6, 3.3], [s * 1.25, 1.598, 3.27], [s * 1.25, 1.595, 3.14]], 0.011, 14), "steel", null, { mm: 4 });
    // a handrail on the pillar by the windscreen
    put(tube([[s * 1.31, 2.18, 5.78 - 0.03], [s * 1.235, 2.2, 5.73], [s * 1.225, 2.26, 5.71], [s * 1.2, 2.7, 5.6], [s * 1.205, 2.9, 5.56], [s * 1.25, 2.95, 5.55], [s * 1.31, 2.97, 5.56]], 0.0125, 36, 10), "steel", null, { mm: 4 });
    put(rbox(0.03, 0.1, 0.07, 0.012), "dark", at(s * 1.32, 2.18, 5.75), { mm: 5 }); put(rbox(0.03, 0.1, 0.07, 0.012), "dark", at(s * 1.32, 2.97, 5.56), { mm: 5 });
    // side door window's own small handle and a coat hook
    put(disc(0.016, 0.02, 0.05), "steel", at(s * 1.29, 3.3, 1.38, 0, Math.PI / 2), { mm: 4 });
  }

  // ---------- above: header, roller blind, ceiling with its lamps ----------
  put(rbox(2.66, 0.16, 0.2, 0.05, 4), "shell", at(0, 3.47, 5.62), { mm: 9 });
  put(new THREE.CylinderGeometry(0.036, 0.036, 2.2, 18).rotateZ(Math.PI / 2), "dark", at(0, 3.3, 5.63), { mm: 6 });
  put(rbox(2.14, 0.24, 0.004, 0.001, 1), "cloth", at(0, 3.17, 5.665, LEAN), { mm: 7 });
  put(rbox(2.16, 0.022, 0.016, 0.006), "steel", at(0, 3.055, 5.696, LEAN), { mm: 5 });
  put(rbox(2.9, 0.1, 5.4, 0.02), "shell", at(0, 3.62, 3.4), { mm: 15 });
  for (const s of [-1, 1]) {
    put(plate(rect(0.16, 3.44), 0.05, [soft(rect(0.11, 3.39), 0.03)], 0.012, 0.006), "shell", at(s * 0.72, 3.56, 3.3, Math.PI / 2), { mm: 8 });
    put(rbox(0.11, 3.38, 0.012, 0.005, 1), "lamp", at(s * 0.72, 3.562, 3.3, Math.PI / 2), { mm: 20, kind: "lamp" });
  }
  for (const z of [1.6, 2.8, 4.0, 5.0]) put(rbox(2.6, 0.006, 0.008, 0.002, 1), "rubber", at(0, 3.568, z), { mm: 14 });
  for (let i = 0; i < 9; i++) put(rbox(0.3, 0.008, 0.012, 0.003, 1), "dark", at(0, 3.566, 4.4 + i * 0.028), { mm: 8 });
  // ---------- behind: a bulkhead with a glazed door, a cabinet, a fire extinguisher ----------
  put(rbox(2.9, 3, 0.1, 0.01), "shell", at(0, 2.3, 0.7), { mm: 16 });
  put(plate(rect(0.84, 2.3), 0.05, [soft(rect(0.5, 0.98).map(([x, y]) => [x, y + 0.42]), 0.08)], 0.03, 0.01), "plate", at(-0.25, 2.18, 0.755), { mm: 10 });
  put(rbox(0.56, 1.04, 0.012, 0.004, 1), "gloss", at(-0.25, 2.6, 0.765), { mm: 14 });
  put(rbox(0.03, 0.22, 0.03, 0.012), "steel", at(0.08, 2.0, 0.82), { mm: 5 });
  put(rbox(0.66, 2.3, 0.3, 0.025, 3), "shell", at(0.86, 2.16, 0.9), { mm: 11 });
  put(rbox(0.008, 2.24, 0.006, 0.002, 1), "rubber", at(0.86, 2.16, 1.052), { mm: 12 }); put(rbox(0.62, 0.008, 0.006, 0.002, 1), "rubber", at(0.86, 2.4, 1.052), { mm: 12 });
  for (const x of [0.81, 0.91]) put(rbox(0.014, 0.11, 0.024, 0.006), "dark", at(x, 2.15, 1.06), { mm: 5 });
  put(new THREE.CapsuleGeometry(0.07, 0.3, 8, 20), "red", at(-1.1, 1.6, 0.86), { mm: 6 }); put(disc(0.02, 0.026, 0.06).rotateX(Math.PI / 2), "dark", at(-1.1, 1.86, 0.86), { mm: 5 });
  put(tube([[-1.1, 1.88, 0.88], [-1.05, 1.86, 0.93], [-1.02, 1.7, 0.94], [-1.03, 1.52, 0.93]], 0.009, 24), "rubber", null, { mm: 5 });
  put(rbox(0.17, 0.018, 0.02, 0.004), "steel", at(-1.1, 1.66, 0.925), { mm: 6 });
  put(rbox(2.9, 0.06, 5.6, 0.01), "floor", at(0, 0.98, 3.4), { mm: 18 });
  // the seat: the cushion and its back are behind the eyes, met when looking round
  put(rbox(0.5, 0.12, 0.48, 0.05, 4), "cloth", at(0.06, 1.53, 4.42), { mm: 9 }); put(rbox(0.48, 0.62, 0.1, 0.048, 4), "cloth", at(0.06, 1.88, 4.14, 0.14), { mm: 9 });
  put(new THREE.CylinderGeometry(0.06, 0.1, 0.46, 20), "dark", at(0.06, 1.24, 4.42), { mm: 10 });

  // ---------- the dashboard: one moulding, swept across the cab and drawn towards the driver at its ends ----------
  const line = soft([[6.3, 1.985], [5.9, 1.985], [5.74, 1.955], [5.36, 1.805], [5.2, 1.79], [5.155, 1.735], [5.19, 1.66], [5.6, 1.52], [5.64, 0.99], [6.3, 0.99]], 0.034).getPoints(4);
  const pull = (z) => THREE.MathUtils.smoothstep(6.0 - z, 0.05, 0.75), bow = (x) => -0.3 * Math.pow(Math.min(1, Math.abs(x) / 1.33), 2.3);
  {
    const U = 40, K = line.length, P = [], I = [];
    for (let i = 0; i <= U; i++) { const x = -1.335 + (2.67 * i) / U; for (const p of line) P.push(x, p.y, p.x + bow(x) * pull(p.x)); }
    for (let i = 0; i < U; i++) for (let k = 0; k < K - 1; k++) { const a = i * K + k, b = a + K; I.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    // the top must look up
    const n = g.attributes.normal; let up = 0; for (let i = 0; i < n.count; i++) if (P[i * 3 + 1] > 1.98) up += n.getY(i);
    if (up < 0) { for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]; g.setIndex(I); g.computeVertexNormals(); }
    put(g, "dash", null, { mm: 4 });
  }
  /** a place on the sloping panel: local x to the driver's right, y up the slope, z out of it; t = 0 near the driver, 1 by the glass */
  const spot = (x, t) => {
    const f = (X, T) => { const z = 5.36 + 0.38 * T; return new THREE.Vector3(X, 1.805 + 0.15 * T, z + bow(X) * pull(z)); };
    const p = f(x, t), X = f(x - 0.01, t).sub(f(x + 0.01, t)).normalize(), Z = new THREE.Vector3().crossVectors(X, f(x, t + 0.02).sub(f(x, t - 0.02)).normalize()).normalize(), Y = new THREE.Vector3().crossVectors(Z, X);
    return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(p);
  };
  const on = (base, x, y, z = 0, rz = 0, rx = 0) => base.clone().multiply(at(x, y, z, rx, 0, rz));
  const fine = { mm: 2.5 }, mid = { mm: 3.5 };
  const screw = (base, x, y) => { put(disc(0.0042, 0.0048, 0.003, 12), "steel", on(base, x, y, 0.0045), fine); put(rbox(0.006, 0.0012, 0.001, 0.0004, 1), "rubber", on(base, x, y, 0.0061, x * 9 + y * 20), fine); };
  const panel = (base, w, h) => { put(rbox(w + 0.008, h + 0.008, 0.003, 0.0015, 1), "rubber", on(base, 0, 0, 0), mid); put(rbox(w, h, 0.007, 0.0032, 3), "plate", on(base, 0, 0, 0.001), fine); for (const a of [-1, 1]) for (const b of [-1, 1]) screw(base, a * (w / 2 - 0.011), b * (h / 2 - 0.011)); };
  /** printed words: a piece [u0, v0, u1, v1] of the sheet that cab.ts draws (1024 x 512) */
  const ink = (base, x, y, w, h, [u, v, du, dv], z = 0.0052) => {
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, (u + uv.getX(i) * du) / 1024, 1 - (v + (1 - uv.getY(i)) * dv) / 512);
    put(g, "white", on(base, x, y, z), { mm: 6, kind: "ink" });
  };
  /** a square key in a raised collar */
  const key = (base, x, y, finish) => { put(plate(rect(0.034, 0.034), 0.006, [soft(rect(0.0275, 0.0275), 0.004)], 0.006, 0.0014, 2), "rubber", on(base, x, y, 0.004), fine); put(rbox(0.0262, 0.0262, 0.014, 0.0032, 3), finish, on(base, x, y, 0.006), fine); };
  const knob = (base, x, y, turn) => { put(disc(0.0175, 0.019, 0.005, 28), "steel", on(base, x, y, 0.0065), fine); put(disc(0.0125, 0.0145, 0.016, 24), "rubber", on(base, x, y, 0.016), fine); put(rbox(0.007, 0.031, 0.011, 0.003, 2), "dark", on(base, x, y, 0.027, turn), fine); put(rbox(0.0016, 0.012, 0.001, 0.0004, 1), "white", on(base, x - Math.sin(turn) * 0.008, y + Math.cos(turn) * 0.008, 0.0328, turn), fine); };

  // ---------- two displays in one hood ----------
  const MID = 0.04, hood = at(MID, 2.034, 5.715, 0.42, Math.PI, 0); // local x to the right, y up, z towards the eyes
  {
    const W = 0.98, H = 0.258;
    put(plate(rect(W, H), 0.05, [soft(rect(W - 0.044, H - 0.044), 0.032)], 0.1, 0.008, 4), "dash", on(hood, 0, 0, -0.04), { mm: 3.5 });
    put(rbox(W - 0.02, H - 0.02, 0.05, 0.03, 4), "dark", on(hood, 0, 0, -0.045), { mm: 7 });
    put(rbox(W - 0.046, H - 0.046, 0.01, 0.004, 2), "gloss", on(hood, 0, 0, -0.016), { mm: 3.5 });
    for (const s of [-1, 1]) {
      const cx = s * 0.226;
      put(plate(rect(0.434, 0.209), 0.012, [soft(rect(0.408, 0.19), 0.004)], 0.004, 0.0022, 3), "dark", on(hood, cx, 0, -0.011), fine);
      const g = new THREE.PlaneGeometry(0.408, 0.19), uv = g.attributes.uv;
      for (let i = 0; i < 4; i++) uv.setX(i, uv.getX(i) * 0.5 + (s > 0 ? 0.5 : 0));
      put(g, "gloss", on(hood, cx, 0, -0.0098), { mm: 12, kind: "screen" });
    }
  }
  // ---------- on the left: lit keys, switches ----------
  const left = spot(0.84, 0.5);
  panel(left, 0.43, 0.225);
  ["green", "cap", "cap", "amber", "cap"].forEach((f, i) => key(left, -0.16 + i * 0.066, 0.05, f));
  ["white", "cap", "cap"].forEach((f, i) => key(left, -0.16 + i * 0.066, -0.045, f));
  knob(left, 0.055, -0.045, 0.6); knob(left, 0.145, -0.045, -0.5); knob(left, 0.168, 0.052, 0);
  ink(left, 0, 0, 0.43, 0.225, [0, 0, 688, 360]);
  // ---------- on the right: the driving lever, the emergency stop, a handset ----------
  const drive = spot(-0.68, 0.48);
  panel(drive, 0.17, 0.25);
  put(plate(rect(0.036, 0.19), 0.017, [soft(rect(0.018, 0.172), 0.0088)], 0.003, 0.0016, 2), "steel", on(drive, 0.018, 0, 0.005), fine);
  put(rbox(0.018, 0.172, 0.002, 0.0008, 1), "rubber", on(drive, 0.018, 0, 0.0046), fine);
  ink(drive, 0, 0, 0.17, 0.25, [700, 0, 245, 360]);
  put(disc(0.0095, 0.012, 0.11, 18), "chrome", on(drive, 0.018, 0.024, 0.055, 0, -0.16), mid);
  put(disc(0.019, 0.026, 0.018, 24), "rubber", on(drive, 0.018, 0.018, 0.013), fine);
  put(new THREE.CapsuleGeometry(0.0205, 0.072, 10, 22).rotateZ(Math.PI / 2), "rubber", on(drive, 0.018, 0.034, 0.118, 0, -0.16), mid);
  for (const s of [-1, 1]) put(new THREE.CylinderGeometry(0.0212, 0.0212, 0.005, 22).rotateZ(Math.PI / 2), "chrome", on(drive, 0.018 + s * 0.036, 0.034, 0.118, 0, -0.16), fine);
  const stop = spot(-0.9, 0.6);
  put(disc(0.041, 0.043, 0.007, 36), "yellow", on(stop, 0, 0, 0.003), mid); ink(stop, 0, 0, 0.082, 0.082, [704, 372, 128, 128], 0.0071);
  put(disc(0.0165, 0.0175, 0.024, 24), "steel", on(stop, 0, 0, 0.016), fine);
  put(new THREE.LatheGeometry([[0, 0.02], [0.012, 0.0195], [0.02, 0.0172], [0.0245, 0.013], [0.0255, 0.008], [0.0235, 0.003], [0.019, 0], [0, 0]].reverse().map(([r, y]) => new THREE.Vector2(r, y)), 32).rotateX(Math.PI / 2), "red", on(stop, 0, 0, 0.026), fine);
  const phone = spot(-1.12, 0.62);
  put(rbox(0.07, 0.2, 0.03, 0.012, 3), "dark", on(phone, 0, 0, 0.012), mid); put(rbox(0.05, 0.215, 0.026, 0.012, 4), "cap", on(phone, 0, 0.004, 0.038), mid);
  for (const y of [-0.075, 0.08]) put(rbox(0.058, 0.055, 0.03, 0.013, 4), "cap", on(phone, 0, y, 0.034), mid);
  { const c = []; for (let i = 0; i <= 130; i++) { const t = i / 130, a = t * Math.PI * 2 * 13; c.push(new THREE.Vector3(Math.cos(a) * 0.0075 + Math.sin(t * 3.1) * 0.06 + 0.02, -0.105 - Math.sin(t * Math.PI) * 0.055 + t * 0.03, 0.012 + Math.sin(a) * 0.0075)); } put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c), 260, 0.0021, 3), "rubber", phone, { mm: 5 }); }
  // ---------- a microphone on a bent neck ----------
  const M = [0.585, 1.945, 5.66];
  put(new THREE.CylinderGeometry(0.022, 0.027, 0.018, 28), "dark", at(M[0], M[1], M[2]), fine);
  put(tube([[M[0], M[1], M[2]], [M[0] + 0.004, M[1] + 0.07, M[2] + 0.006], [M[0] - 0.006, M[1] + 0.14, M[2] - 0.022], [M[0] - 0.03, M[1] + 0.176, M[2] - 0.075]], 0.0042, 24, 7), "steel", null, mid);
  put(new THREE.CapsuleGeometry(0.0115, 0.026, 8, 18), "cloth", new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.42, 0.34, -0.84).normalize())).setPosition(M[0] - 0.038, M[1] + 0.183, M[2] - 0.091), mid);
  // ---------- along the glass: air vents, the day's timetable on a clipboard ----------
  for (const s of [-1, 1]) {
    put(rbox(0.5, 0.004, 0.062, 0.0015, 1), "rubber", at(s * 0.86, 1.986, 5.985), { mm: 5 });
    put(plate(rect(0.52, 0.08), 0.014, [soft(rect(0.494, 0.054), 0.008)], 0.005, 0.0025, 2), "dark", at(s * 0.86, 1.9865, 5.985, -Math.PI / 2), { mm: 4 });
    for (let i = 0; i < 28; i++) put(new THREE.BoxGeometry(0.0042, 0.005, 0.054), "dark", at(s * 0.86 - 0.236 + i * 0.01748, 1.9895, 5.985, 0, 0, 0.5), { mm: 5 });
  }
  const board = at(0.9, 1.9895, 5.84, -Math.PI / 2 + 0.05, 0, Math.PI - 0.16);
  put(rbox(0.235, 0.165, 0.004, 0.0018, 2), "dark", on(board, 0, 0, 0.004), mid); put(rbox(0.222, 0.15, 0.001, 0.0004, 1), "paper", on(board, 0.002, -0.002, 0.0068), fine);
  ink(board, 0.002, -0.002, 0.222, 0.15, [0, 366, 216, 146], 0.0078); put(rbox(0.07, 0.016, 0.009, 0.003, 2), "chrome", on(board, 0, 0.073, 0.0105), fine);

  // ---------- the wiper, parked at the foot of the glass outside ----------
  for (const s of [-1, 1]) {
    put(rbox(0.78, 0.012, 0.016, 0.004), "rubber", front(GLASS + 0.05).multiply(at(s * 0.53 - 0.02, 2.058, 0, 0, 0, 0.012)), { mm: 7 });
    put(rbox(0.5, 0.017, 0.012, 0.004), "dark", front(GLASS + 0.066).multiply(at(s * 0.53 + 0.14, 2.04, 0, 0, 0, 0.02)), { mm: 7 });
  }
  void screens;
  return parts.map((p) => {
    let g = p.g; if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    if (p.kind === "solid" || p.kind === "lamp") { g.attributes.uv.array.fill(0); }
    return { ...p, g: mergeVertices(g, 1e-5) };
  });
}
