// Trains, ships and airliners, made the same way as the cars (see craft.ts): shapes worked out from their real
// proportions, and one painted picture for windows, doors, seams, names and lamps.
import * as THREE from "three";
import { box, disc, line, pictures, poly, Shape, Sheet, uvOf, type Area, type Kit, type Look, type P3 } from "./craft";

const GLASS: Look = { rough: 0.05 }, MATT: Look = { rough: 0.6 }, PAINT: Look = { paint: 1, rough: 0.3 };
const mix = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (v: number) => Math.min(1, Math.max(0, v)), ease = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
type Uv = [number, number];

/** a skin whose picture is chosen face by face, from the way the face looks (n) and where its middle is (c) */
function wrap(o: Shape, lines: P3[][], pick: (n: P3, c: P3) => (p: P3) => Uv) {
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  o.drawn();
  for (let i = 0; i + 1 < lines.length; i++) for (let k = 0; k + 1 < lines[i].length; k++) {
    const q = [lines[i][k], lines[i + 1][k], lines[i + 1][k + 1], lines[i][k + 1]];
    a.set(q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]); b.set(q[3][0] - q[1][0], q[3][1] - q[1][1], q[3][2] - q[1][2]); a.cross(b).normalize();
    const c = [0, 1, 2].map((j) => (q[0][j] + q[1][j] + q[2][j] + q[3][j]) / 4) as P3, uv = pick([Math.abs(a.x), Math.abs(a.y), Math.abs(a.z)], c);
    o.quad(q[0], q[1], q[2], q[3], q.map(uv));
  }
}
/** a plain box */
export function crate(o: Shape, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  o.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); o.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
  o.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); o.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  o.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); o.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
}
/** a round body along z: rows of [z, radius] about a middle */
export function turned(o: Shape, x: number, y: number, rows: [number, number][], n: number, squash = 1) {
  o.skin(rows.map(([z, r]) => Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * Math.PI * 2; return [x + Math.cos(t) * r, y + Math.sin(t) * r * squash, z] as P3; })));
}
export function wheel(o: Shape, x: number, y: number, z: number, r: number, wide: number, n: number) {
  const ring = (at: number, q: number) => Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * Math.PI * 2; return [at, y + Math.sin(t) * q, z + Math.cos(t) * q] as P3; }), a = x - wide / 2, b = x + wide / 2;
  o.look({ tone: "#151517", rough: 0.9 }); o.skin([ring(a, r * 0.6), ring(a, r * 0.94), ring(a + wide * 0.15, r), ring(b - wide * 0.15, r), ring(b, r * 0.94), ring(b, r * 0.6)]);
  o.look({ tone: "#9a9ea3", rough: 0.35 }); for (const at of [a + 0.01, b - 0.01]) o.skin([ring(at, r * 0.6), ring(at, 0.001)]);
}
/** a picture laid on a surface: at(u, v) is the place for u from the reader's left, v from the foot */
export function label(o: Shape, a: Area, w: number, h: number, nu: number, nv: number, at: (u: number, v: number) => P3) {
  o.drawn(); o.skin(Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => at(i / nu, j / nv))), (_p, i, k) => uvOf(a, a.u0 + (i / nu) * w, a.v0 + (k / nv) * h));
}

// ---------- the train (metres; y = 0 is the top of the bridge, forwards is +z) ----------
const CAR = 12.4, END = CAR / 2, FOOT = 0.72, TOP = 3.64, WIDE = 1.42, WHITE = "#e9e7e1";
type TrainCar = "head" | "tail" | "car" | "power";
interface TrainArt { head: Area; car: Area; roof: Area; front: Area; rear: Area }

function trainArt(sh: Sheet): TrainArt {
  const side = () => sh.area(CAR, 3.05, 82, -END, 0.65), a: TrainArt = { head: side(), car: side(), roof: sh.area(CAR, 1.5, 44, -END), front: sh.area(2.9, 3.05, 112, -1.45, 0.65), rear: sh.area(2.9, 3.05, 112, -1.45, 0.65) };
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** a window with what is behind it once the lamps are on: seats, people, the row of lights */
  const pane = (t: Area, x0: number, x1: number, y0 = 1.98, y1 = 3.0) => {
    sh.draw(t, box(x0, y0, x1, y1, 0.07), "#141b22", { rough: 0.05, glow: 0.46 });
    sh.draw(t, box(x0 + 0.03, y1 - 0.17, x1 - 0.03, y1 - 0.11), "#26303a", { rough: 0.05, glow: 0.58 });
    for (let x = x0 + 0.22; x < x1 - 0.2; x += 0.58) { sh.draw(t, box(x, y0 - 0.02, x + 0.3, y0 + 0.3, 0.07), "#101820", { rough: 0.05, glow: 0.16 }); if (rnd() < 0.5) { sh.draw(t, disc(x + 0.14, y0 + 0.47, 0.105), "#0e141a", { rough: 0.05, glow: 0.07 }); sh.draw(t, box(x - 0.02, y0 - 0.02, x + 0.31, y0 + 0.37, 0.12), "#0e141a", { rough: 0.05, glow: 0.09 }); } }
  };
  for (const [t, head] of [[a.head, true], [a.car, false]] as const) {
    sh.draw(t, box(-9, 0, 9, 5), WHITE, { rough: 0.24 });
    sh.draw(t, box(-9, 0, 9, 0.98), "#3b3e43", MATT); sh.draw(t, box(-9, 1.0, 9, 1.34), "#ffffff", PAINT); sh.draw(t, box(-9, 1.39, 9, 1.43), "#ffffff", PAINT);
    sh.shade(t, 0.7, 1.9, 0.3);
    for (let x = -END + 0.5; x < END; x += 1.9) { sh.draw(t, box(x, 0.76, x + 1.3, 0.94, 0.02), "#2c2e32", MATT); for (let k = 0; k < 7; k++) sh.draw(t, line([[x + 0.1 + k * 0.17, 0.79], [x + 0.1 + k * 0.17, 0.91]]), "#17181a", MATT, 0.05); }
    // the dark band the windows sit in, and a bright rail above it
    const to = head ? 5.34 : END - 0.35; sh.draw(t, box(-END + 0.35, 1.84, to, 3.13, 0.16), "#15171a", { rough: 0.2 }); sh.draw(t, line([[-9, 3.27], [9, 3.27]]), "#c6c6c2", { rough: 0.3 }, 0.035);
    const doors = head ? [-3.55, 1.45] : [-3.1, 3.1];
    const edges = [-END + 0.45, ...doors.flatMap((d) => [d - 0.86, d + 0.86]), head ? 3.55 : END - 0.45];
    for (let i = 0; i < edges.length; i += 2) { const w = edges[i + 1] - edges[i], n = Math.max(1, Math.round(w / 1.7)); for (let k = 0; k < n; k++) if (w > 0.5) pane(t, edges[i] + (w * k) / n + 0.045, edges[i] + (w * (k + 1)) / n - 0.045); }
    for (const d of doors) {
      sh.draw(t, box(d - 0.81, 0.98, d + 0.81, 3.2, 0.06), "#101113", MATT);
      for (const m of [-0.77, 0.02]) { sh.draw(t, box(d + m, 1.02, d + m + 0.75, 3.15, 0.05), "#ffffff", PAINT); sh.draw(t, box(d + m + 0.13, 1.72, d + m + 0.62, 3.0, 0.09), "#101113", { rough: 0.3 }); sh.draw(t, box(d + m + 0.16, 1.75, d + m + 0.59, 2.97, 0.08), "#141b22", { rough: 0.05, glow: 0.42 }); }
      sh.draw(t, disc(d + 0.94, 1.66, 0.055), "#43d17a", { rough: 0.3, glow: 0.8 }); sh.draw(t, box(d - 0.5, 3.17, d + 0.5, 3.23, 0.03), "#d9dad7", { rough: 0.3 });
    }
    if (head) { // the driver's side window, his door, and the dark mask that reaches round from the front
      sh.draw(t, poly([[5.2, 1.76], [6.4, 1.72], [6.4, 3.5], [5.2, 3.36]]), "#121417", { rough: 0.18 }); sh.draw(t, box(3.64, 1.0, 4.28, 3.16, 0.05), "#bdbcb7", MATT, 0.02); pane(t, 3.72, 4.2, 2.05, 2.95);
      sh.draw(t, poly([[4.42, 2.02], [5.6, 2.02], [5.42, 3.02], [4.42, 3.02]]), "#141b22", { rough: 0.05, glow: 0.12 });
    }
    for (const x of head ? [-END + 0.16, -0.95, 3.5, 4.38] : [-END + 0.16, 0, END - 0.16]) sh.draw(t, line([[x, 1.0], [x, 3.45]]), "#c2c0ba", MATT, 0.014);
  }
  sh.draw(a.roof, box(-9, -1, 9, 3), "#a9abaa", MATT); for (let x = -END + 0.3; x < END; x += 0.3) sh.draw(a.roof, line([[x, 0], [x, 1.25]]), "#8f9291", MATT, 0.035); for (const v of [0.35, 1.28]) sh.draw(a.roof, line([[-9, v], [9, v]]), "#7f8281", MATT, 0.04);
  for (const [t, ahead] of [[a.front, true], [a.rear, false]] as const) {
    sh.draw(t, box(-2, 0, 2, 5), WHITE, { rough: 0.24 }); sh.draw(t, box(-2, 0, 2, 1.0), "#34373b", MATT); sh.draw(t, box(-2, 1.0, 2, 1.62), "#ffffff", PAINT); sh.shade(t, 0.7, 1.5, 0.3);
    sh.draw(t, poly([[-1.3, 1.66], [1.3, 1.66], [1.36, 1.95], [1.24, 3.5], [-1.24, 3.5], [-1.36, 1.95]]), "#101215", { rough: 0.16 });
    sh.draw(t, poly([[-1.17, 2.03], [1.17, 2.03], [1.07, 3.06], [-1.07, 3.06]]), "#0f161d", { rough: 0.05, glow: 0.06 }); sh.draw(t, box(-1.09, 2.04, 1.09, 2.16, 0.02), "#07090b", { rough: 0.4 });
    sh.draw(t, box(-0.82, 3.13, 0.82, 3.37, 0.03), "#150d04", { rough: 0.3 }); sh.text(t, ahead ? "1  City Loop" : "1", 0, 3.185, 0.13, "#ffb03a", { rough: 0.3, glow: 1 }, undefined, true);
    for (const m of [-1, 1]) { // lamps: white ahead, red behind
      sh.draw(t, poly([[m * 0.72, 1.74], [m * 1.24, 1.78], [m * 1.28, 1.95], [m * 0.78, 1.86]]), "#26292d", { rough: 0.15 });
      sh.draw(t, poly([[m * 0.77, 1.765], [m * 1.2, 1.8], [m * 1.24, 1.9], [m * 0.82, 1.83]]), ahead ? "#dfe8f2" : "#d01a10", { rough: 0.1, glow: 1 });
      sh.draw(t, line([[m * 0.5, 2.06], [m * 0.14, 2.68]]), "#050607", MATT, 0.03); sh.draw(t, line([[m * 0.24, 2.5], [m * 0.06, 2.86]]), "#050607", MATT, 0.045);
      sh.draw(t, line([[m * 1.33, 1.0], [m * 1.33, 1.6]]), "#cfcfcb", PAINT, 0.014);
    }
    sh.draw(t, box(-0.36, 0.68, 0.36, 0.98, 0.05), "#131416", MATT); sh.draw(t, line([[-1.1, 1.06], [1.1, 1.06]]), "#d8d8d4", PAINT, 0.02); sh.text(t, ahead ? "04" : "07", 0, 1.24, 0.2, "#ffffff", { rough: 0.4 }, undefined, true);
  }
  return a;
}

function trainCar(kind: TrainCar, art: TrainArt, near: boolean) {
  const o = new Shape(), cab = kind === "head" || kind === "tail", sidePic = cab ? art.head : art.car, facePic = kind === "tail" ? art.rear : art.front;
  /** one cut through the body, from one foot over the roof to the other; grown or shrunk about its middle for the rounded front */
  const half: [number, number][] = near ? [[0.94, FOOT], [1, 1.02], [1, 1.75], [0.992, 2.9], [0.965, 3.16], [0.89, 3.38], [0.74, 3.53], [0.5, 3.61], [0, TOP]] : [[0.95, FOOT], [1, 1.1], [0.985, 2.95], [0.84, 3.44], [0, TOP]];
  const cut = [...half.map(([x, y]) => [x * WIDE, y]), ...half.slice(0, -1).reverse().map(([x, y]) => [-x * WIDE, y])]; cut.push([0, FOOT], cut[0]);
  const pick = (n: P3, c: P3) => (c[2] > 5.5 && n[2] > 0.55 && cab ? (p: P3) => uvOf(facePic, p[0], p[1]) : n[1] > 0.72 ? (p: P3) => uvOf(art.roof, p[2], Math.abs(p[0])) : (p: P3) => uvOf(sidePic, Math.min(p[2], END), p[1]));
  const at = (z: number) => cut.map(([x, y]) => [x, y, z] as P3);
  if (cab) {
    // an upright front with soft edges; its windscreen stands where the one in the cab does (cab.ts)
    const front = (y: number) => (y > 2 ? 6.58 - 0.26 * y : 6.06 + 0.1 * Math.sin(clamp((2 - y) / 1.28) * 2.6)), mid = 2.1;
    const rows = (near ? [[0.985, 0.36], [0.955, 0.17], [0.9, 0.065], [0.8, 0.015], [0.4, 0], [0.001, 0]] : [[0.94, 0.16], [0.8, 0.02], [0.001, 0]]).map(([k, back]) => cut.map(([x, y]) => { const q = mid + (y - mid) * k; return [x * k, q, front(q) - back] as P3; }));
    wrap(o, [at(-END), at(3.5), at(5.42), ...rows], pick);
  } else wrap(o, [at(-END), at(END)], pick);
  o.look({ tone: "#1b1c1f", rough: 0.9 });
  for (const s of cab ? [-1] : [-1, 1]) { // the folded passage to the next carriage
    const lid = at(s * END); o.skin([lid, lid.map((p) => [0, Math.max(p[1] * 0.5 + 1, 1), p[2]] as P3)]);
    const fold = near ? 6 : 1, ring = (i: number) => { const out = i % 2 ? 0.93 : 1, z = s * (END + (0.27 * i) / fold); return [[1.12, 0.95], [1.16, 2.9], [0.9, 3.25], [0, 3.3], [-0.9, 3.25], [-1.16, 2.9], [-1.12, 0.95]].map(([x, y]) => [x * out, 2.1 + (y - 2.1) * out, z] as P3); };
    o.skin(Array.from({ length: fold + 1 }, (_, i) => ring(i)));
  }
  // under the floor: equipment boxes and the two bogies
  o.look({ tone: "#232528", rough: 0.85 }); crate(o, -1.2, 1.2, 0.5, FOOT + 0.05, -2.5, 2.5); for (const z of [-4.2, 4.2]) crate(o, -1.05, 1.05, 0.56, 0.92, z - 1.25, z + 1.25);
  if (near) { for (const z of [-4.2, 4.2]) for (const d of [-0.8, 0.8]) for (const x of [-0.78, 0.78]) wheel(o, x, 0.76, z + d, 0.36, 0.13, 12); if (cab) { o.look({ tone: "#3d4045", rough: 0.5 }); o.rod([0, 0.82, 5.9], [0, 0.82, 6.5], 0.1, 0.1, 8); crate(o, -0.16, 0.16, 0.68, 0.96, 6.42, 6.56); } }
  // on the roof: air conditioning, and the arm that reaches the wire
  const unit = (z0: number, z1: number, w = 0.82) => { o.look({ tone: "#b9bbba", rough: 0.55 }); o.block([[z1, w * 0.9], [z1 - 0.1, w], [z0 + 0.1, w], [z0, w * 0.9]], TOP - 0.16, TOP + 0.2, (z, x) => [z * 0.985 + (z0 + z1) * 0.0075, x * 0.86]); if (near) { o.look({ tone: "#55585a", rough: 0.8 }); for (let k = 0; k < 2; k++) { const z = mix(z0, z1, 0.3 + k * 0.4); o.skin([Array.from({ length: 13 }, (_, i) => [Math.cos((i / 12) * 6.283) * 0.34, TOP + 0.212, z + Math.sin((i / 12) * 6.283) * 0.34] as P3), Array.from({ length: 13 }, () => [0, TOP + 0.212, z] as P3)]); } } };
  if (kind === "power") {
    unit(1.6, 4.4); unit(-5.4, -3.6);
    const n = near ? 6 : 3; o.look({ tone: "#a33a2c", rough: 0.5 }); for (const x of [-0.5, 0.5]) for (const z of [-1.9, -0.6]) o.rod([x, TOP - 0.1, z], [x, TOP + 0.2, z], 0.07, 0.07, n);
    o.look({ tone: "#3b3e42", rough: 0.45 }); for (const x of [-0.5, 0.5]) o.rod([x, TOP + 0.2, -2], [x, TOP + 0.2, -0.5], 0.04, 0.04, n); for (const z of [-2, -0.5]) o.rod([-0.5, TOP + 0.2, z], [0.5, TOP + 0.2, z], 0.04, 0.04, n);
    o.rod([0, TOP + 0.22, -1.9], [0, 4.62, -0.35], 0.055, 0.045, n); for (const x of [-0.42, 0.42]) o.rod([0, 4.62, -0.35], [x, 5.28, -1.5], 0.03, 0.025, n); for (const z of [-1.35, -1.65]) { o.rod([-0.62, 5.325, z], [0.62, 5.325, z], 0.028, 0.028, n); for (const m of [-1, 1]) o.rod([m * 0.62, 5.325, z], [m * 0.86, 5.16, z], 0.026, 0.02, n); }
  } else { unit(-4.6, -2.0); unit(0.2, 2.8); }
  return o.build(0.6);
}

// ---------- ships (length 1, water at y = 0, bow towards +z) ----------
interface Lines { beam: number; deck: (z: number) => number; /** how long the pointed part of the bow is at the water and at the deck */ bow: [number, number]; rake: number; stern: number; foot: number }
function shipHull(o: Shape, near: boolean, L: Lines, art: Area, deckTone: string) {
  const B = L.beam / 2;
  const wide = (z: number, h: number) => { const tip = 0.5 - (1 - h) * L.rake, e = mix(L.bow[0], L.bow[1], h), u = clamp((z - (tip - e)) / e), run = clamp((-0.3 - z) / 0.2); return B * Math.pow(Math.max(0, 1 - Math.pow(u, 1.8 + h * 0.9)), 0.9) * (1 - run * run * mix(L.stern, 0.05, Math.pow(h, 0.6))); };
  const heights = near ? [-0.3, 0, 0.14, 0.4, 0.7, 1] : [-0.3, 0.14, 1], n = near ? 30 : 13;
  const rows = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, z = -0.5 + (t < 0.3 ? t * 0.7 : t < 0.5 ? 0.21 + (t - 0.3) * 2 : 0.61 + 0.39 * (1 - Math.pow(1 - (t - 0.5) / 0.5, 1.5))); // most cuts where the shape changes most
    return heights.map((h) => { const y = h * L.deck(z), zz = z - (z > 0.3 ? ((z - 0.3) / 0.2) ** 2 * (1 - Math.max(0, h)) * L.rake : 0); return [wide(zz, Math.max(0, h)) * (h < 0 ? 0.97 : 1), y, zz] as P3; }); });
  const side = (p: P3): Uv => uvOf(art, p[2], Math.max(-0.011, p[1]));
  for (const m of [1, -1]) {
    wrap(o, rows.map((r) => r.map((p) => [p[0] * m, p[1], p[2]] as P3)), () => side);
    const back = rows[0].map((p) => [p[0] * m, p[1], p[2]] as P3); o.drawn(); o.skin([back, back.map((p) => [0, p[1], p[2] - 0.003] as P3)], (p) => uvOf(art, -0.3, Math.max(-0.011, p[1])));
  }
  o.look({ tone: deckTone, rough: 0.8 }); o.skin(rows.map((r) => { const p = r[r.length - 1], y = p[1] - (near ? 0.006 : 0.002); return [[p[0] * 0.995, y, p[2]], [0, y, p[2]], [-p[0] * 0.995, y, p[2]]] as P3[]; }));
  return { wide: (z: number) => wide(z, 1) };
}
/** the side of a hull: plates, a red foot, draught marks, rust where water runs off */
function hullArt(sh: Sheet, high: number, upper: [string, Look], rust: number) {
  const a = sh.area(1.01, high + 0.012, 1000, -0.505, -0.012); let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  sh.draw(a, box(-1, -1, 1, 1), upper[0], upper[1]); sh.shade(a, 0, high * 0.6, 0.35);
  for (let x = -0.48; x < 0.5; x += 0.037) sh.draw(a, line([[x, 0], [x, high]]), "#d2d2d2", upper[1], 0.0008); for (const y of [0.016, 0.028]) sh.draw(a, line([[-1, y], [1, y]]), "#d6d6d6", upper[1], 0.0008);
  for (let i = 0; i < rust; i++) { const x = rnd() - 0.5, y = high * (0.45 + rnd() * 0.5), l = 0.006 + rnd() * 0.016; sh.draw(a, poly([[x - 0.0009, y], [x + 0.0009, y], [x + 0.0003, y - l], [x - 0.0003, y - l]]), "#8a5138", { rough: 0.8, paint: 0.25 }); }
  sh.draw(a, box(-1, -1, 1, 0.0055), "#8d2f25", MATT); sh.draw(a, line([[-1, 0.0062], [1, 0.0062]]), "#dcd9d0", MATT, 0.0011);
  for (const x of [-0.45, 0.02, 0.425]) for (let y = 0.009; y < 0.03; y += 0.0032) sh.draw(a, line([[x, y], [x + 0.0022, y]]), "#f0eee8", MATT, 0.0011);
  return a;
}

const BOX_L = 0.08, BOX_W = 0.0158, BOX_H = 0.0172;
interface ShipArt { hull: Area; name: Area; sides: Area[]; ends: Area[]; lid: Area; house: Area; flank: Area; ferryHull: Area; ferryName: Area; ferrySide: Area; ferryFront: Area }
function shipArt(sh: Sheet): ShipArt {
  const hull = hullArt(sh, 0.062, ["#ffffff", { paint: 1, rough: 0.42 }], 46), ferryHull = hullArt(sh, 0.062, ["#f3f2ee", { rough: 0.25 }], 8);
  // an anchor in its pocket, and a white line under the rail
  sh.draw(hull, disc(0.424, 0.04, 0.0042), "#17181a", MATT); sh.draw(hull, line([[0.424, 0.04], [0.424, 0.032]]), "#2b2d30", MATT, 0.0018); sh.draw(hull, line([[0.4205, 0.0335], [0.424, 0.0312], [0.4275, 0.0335]]), "#2b2d30", MATT, 0.0018);
  // the ferry's coloured foot, its round windows and side doors
  sh.draw(ferryHull, box(-1, 0.0068, 1, 0.027), "#ffffff", PAINT); sh.draw(ferryHull, line([[-1, 0.0305], [1, 0.0305]]), "#ffffff", PAINT, 0.0016); sh.shade(ferryHull, 0.005, 0.03, 0.25);
  for (let x = -0.3; x < 0.38; x += 0.0135) sh.draw(ferryHull, disc(x, 0.0385, 0.0021), "#121920", { rough: 0.05, glow: 0.4 }); for (const x of [-0.37, 0.12]) sh.draw(ferryHull, box(x, 0.009, x + 0.022, 0.032, 0.001), "#9da3a8", MATT, 0.0009);
  const name = sh.area(0.3, 0.026, 1100), ferryName = sh.area(0.2, 0.02, 1200);
  sh.draw(name, box(-1, -1, 1, 1), "#ffffff", { paint: 1, rough: 0.42 }); sh.text(name, "REPO LINE", 0.15, 0.0035, 0.0185, "#f4f2ec", { rough: 0.5 }, undefined, true);
  sh.draw(ferryName, box(-1, -1, 1, 1), "#f6f5f1", { rough: 0.25 }); sh.text(ferryName, "City Ferries", 0.1, 0.0052, 0.0112, "#ffffff", PAINT, undefined, true);
  // containers: ribbed steel, doors with locking bars; drawn in greys so that each takes its own colour
  const sides: Area[] = [], ends: Area[] = [], W = 4.65;
  const steel = (a: Area, w: number, ribs: number) => { sh.draw(a, box(-1, -1, 9, 9), "#d9d9d9", { rough: 0.6 }); for (let i = 0; i < ribs; i++) { const x = ((i + 0.5) / ribs) * w; sh.draw(a, line([[x, 0.08], [x, 0.92]]), "#adadad", { rough: 0.6 }, (w / ribs) * 0.36); sh.draw(a, line([[x + (w / ribs) * 0.3, 0.08], [x + (w / ribs) * 0.3, 0.92]]), "#eeeeee", { rough: 0.6 }, (w / ribs) * 0.16); } sh.draw(a, box(0.02, 0.02, w - 0.02, 0.98), "#a2a2a2", { rough: 0.6 }, 0.07); sh.shade(a, 0, 0.5, 0.25); };
  for (const words of ["", "TIDELINE", "KITE"]) { const a = sh.area(W, 1, 46); steel(a, W, 26); if (words) sh.text(a, words, words === "KITE" ? 3.3 : 2.3, 0.32, 0.36, "#ffffff", { rough: 0.5 }, undefined, true); sides.push(a); }
  for (const door of [true, false]) { const a = sh.area(0.92, 1, 46); if (door) { sh.draw(a, box(-1, -1, 9, 9), "#cfcfcf", { rough: 0.6 }); sh.draw(a, box(0.03, 0.03, 0.89, 0.97), "#9b9b9b", MATT, 0.05); sh.draw(a, line([[0.46, 0], [0.46, 1]]), "#7d7d7d", MATT, 0.025); for (const x of [0.17, 0.34, 0.58, 0.75]) sh.draw(a, line([[x, 0.05], [x, 0.95]]), "#f2f2f2", { rough: 0.4 }, 0.03); } else steel(a, 0.92, 7); ends.push(a); }
  const lid = sh.area(W, 0.92, 40); steel(lid, W, 24);
  // the house where the crew lives: from the front (half of it) and from the side
  const house = sh.area(0.06, 0.13, 1500, 0, 0.03), flank = sh.area(0.05, 0.13, 1500, 0, 0.03);
  for (const [a, w, step] of [[house, 0.06, 0.0078], [flank, 0.05, 0.0094]] as const) {
    sh.draw(a, box(-1, -1, 1, 1), "#efeee9", { rough: 0.4 }); sh.shade(a, 0.03, 0.1, 0.18); let i = 0;
    for (let y = 0.053; y < 0.142; y += 0.0145) { sh.draw(a, line([[-1, y - 0.0062], [1, y - 0.0062]]), "#c9c8c2", MATT, 0.0009); for (let x = 0.0036; x < w; x += step) sh.draw(a, box(x, y, x + 0.0036, y + 0.0048, 0.0006), "#10161c", { rough: 0.05, glow: (i = (i * 7 + 3) % 11) < 5 ? 0.5 : 0.04 }); }
  }
  sh.draw(flank, line([[0.04, 0.04], [0.04, 0.15]]), "#7e8286", MATT, 0.004);
  // the ferry above its hull: rows of windows, open walkways, doors
  const ferrySide = sh.area(0.86, 0.09, 1180, -0.49, 0.046), ferryFront = sh.area(0.09, 0.09, 1180, 0, 0.046);
  for (const [a, x0, x1] of [[ferrySide, -0.49, 0.37], [ferryFront, 0, 0.09]] as const) {
    sh.draw(a, box(-1, -1, 1, 1), "#f6f5f1", { rough: 0.25 });
    for (const [y, h, step, gap, glow] of [[0.0575, 0.008, 0.0165, 0.0035, 0.5], [0.083, 0.0115, 0.026, 0.0022, 0.56], [0.1085, 0.0085, 0.0145, 0.004, 0.46]]) {
      if (h > 0.01) sh.draw(a, box(x0 + 0.02, y - 0.0016, x1 - 0.004, y + h + 0.0016, 0.003), "#15181b", { rough: 0.2 });
      for (let x = x0 + 0.024, i = 0; x < x1 - 0.008; x += step, i++) sh.draw(a, box(x, y, x + step - gap, y + h, 0.0012), "#121920", { rough: 0.05, glow: (i * 7) % 10 < 8 ? glow : 0.05 });
    }
    for (const y of [0.0505, 0.0768, 0.1032]) { sh.draw(a, line([[-1, y], [1, y]]), "#c3c5c5", MATT, 0.0012); }
    sh.draw(a, line([[-1, 0.0735], [1, 0.0735]]), "#ffffff", PAINT, 0.0024);
  }
  return { hull, name, sides, ends, lid, house, flank, ferryHull, ferryName, ferrySide, ferryFront };
}

const BOXES = ["#a8392b", "#1f5a8a", "#c77f28", "#3d7247", "#6d2c4f", "#b9b4a8", "#27655f", "#d8d6cf", "#7f3a2b", "#2d3d73", "#8f9498", "#b0532c"];
function cargoShip(art: ShipArt, near: boolean, variant: number) {
  const o = new Shape(), deck = (z: number) => 0.042 + 0.015 * ease(0.375, 0.405, z) + 0.003 * ease(-0.42, -0.45, z);
  const h = shipHull(o, near, { beam: 0.15, deck, bow: [0.27, 0.17], rake: 0.03, stern: 0.5, foot: 0 }, art.hull, "#6b5a50");
  let seed = 91 + variant * 977; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const m of [1, -1]) label(o, art.name, 0.3, 0.026, near ? 6 : 1, 1, (u, v) => { const z = m > 0 ? 0.2 - u * 0.3 : -0.1 + u * 0.3; return [m * (h.wide(z) + 0.0009), 0.011 + v * 0.026, z]; });
  // the bulb under the bow, just breaking the surface
  if (near) { o.look({ tone: "#8d2f25", rough: 0.5 }); turned(o, 0, -0.006, [[0.44, 0.008], [0.475, 0.0095], [0.49, 0.008], [0.499, 0.004], [0.501, 0.0005]], 10); }
  // the cargo: bays of stacks with walkways between; only faces that can be seen are made
  const bays: number[] = []; for (let z = 0.335; z > -0.24; z -= BOX_L + 0.0085) bays.push(z); bays.push(-0.428);
  const Y0 = 0.0455, high = (b: number) => (b === bays.length - 1 ? 3 : b === 0 ? 3 : b === 1 ? 4 : 5 + ((b * 3 + variant) % 2));
  const plan = bays.map((z, b) => Array.from({ length: 9 }, (_, c) => { const x = (c - 4) * BOX_W; if (Math.abs(x) + BOX_W / 2 > h.wide(Math.min(0.49, z + BOX_L / 2)) - 0.001) return 0; return Math.max(1, high(b) - (rnd() < 0.34 ? 1 + Math.floor(rnd() * 2.4) : 0)); }));
  const W = 4.65, put = (a: Area, w: number, p: P3[], flip = false) => { const u = flip ? [w, 0, 0, w] : [0, w, w, 0]; o.quad(p[0], p[1], p[2], p[3], [uvOf(a, u[0], 0), uvOf(a, u[1], 0), uvOf(a, u[2], 1), uvOf(a, u[3], 1)]); };
  bays.forEach((z, b) => plan[b].forEach((n, c) => {
    for (let t = 0; t < n; t++) {
      const x0 = (c - 4.5) * BOX_W + 0.0003, x1 = x0 + BOX_W - 0.0006, y0 = Y0 + t * BOX_H, y1 = y0 + BOX_H - 0.0005, z0 = z - BOX_L / 2, z1 = z + BOX_L / 2, tone = BOXES[Math.floor(rnd() * BOXES.length)], side = art.sides[rnd() < 0.55 ? 0 : 1 + Math.floor(rnd() * 2)], left = plan[b][c - 1] || 0, right = plan[b][c + 1] || 0;
      o.look({ tone, rough: 1 });
      if (right <= t) put(side, W, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]);
      if (left <= t) put(side, W, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
      const ahead = b && b < bays.length - 1 ? plan[b - 1][c] : 0, behind = b < bays.length - 2 ? plan[b + 1][c] : 0;
      if (near || ahead <= t) put(art.ends[1], 0.92, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
      if (near || behind <= t) put(art.ends[0], 0.92, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
      if (t === n - 1) o.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [uvOf(art.lid, W, 0), uvOf(art.lid, W, 0.92), uvOf(art.lid, 0, 0.92), uvOf(art.lid, 0, 0)]);
    }
  }));
  // hatch edge under the cargo, and the steel frames men climb to tie the stacks down
  o.look({ tone: "#8f8d86", rough: 0.7 }); crate(o, -0.066, 0.066, 0.036, Y0, -0.245, 0.3); crate(o, -0.05, 0.05, 0.036, Y0, 0.3, 0.375); crate(o, -0.062, 0.062, 0.036, Y0, -0.47, -0.386);
  o.look({ tone: "#767a7d", rough: 0.6 });
  bays.slice(1, -1).forEach((z) => { const at = z + BOX_L / 2 + 0.00425, w = h.wide(at) - 0.002, top = Y0 + BOX_H * 2.4; if (near) { for (let x = -w; x <= w + 1e-6; x += w / 4.5) crate(o, x - 0.0007, x + 0.0007, 0.04, top, at - 0.002, at + 0.002); for (const y of [Y0 + BOX_H, top]) crate(o, -w, w, y, y + 0.0011, at - 0.0026, at + 0.0026); } else o.quad([-w, 0.04, at], [w, 0.04, at], [w, top, at], [-w, top, at]); });
  // the house, the bridge across the whole ship, the funnel behind it
  const hz0 = -0.338, hz1 = -0.29, hw = 0.056, roof = 0.149;
  wrap(o, [[0.036], [roof]].map(([y]) => [[hw, y, hz1], [hw, y, hz0], [-hw, y, hz0], [-hw, y, hz1], [hw, y, hz1]] as P3[]), (n) => (n[0] > 0.5 ? (p) => uvOf(art.flank, hz1 - p[2], p[1]) : (p) => uvOf(art.house, Math.abs(p[0]), p[1])));
  const white: Look = { tone: "#f2f1ec", rough: 0.4 }; o.look(white); crate(o, -hw, hw, roof - 0.001, roof, hz0, hz1);
  const bridge = (y0: number, y1: number, grow: number) => crate(o, -0.0745 - grow, 0.0745 + grow, y0, y1, -0.322 - grow, -0.287 + grow);
  bridge(roof, roof + 0.0045, 0); o.look({ tone: "#0d1319", rough: 0.05, glow: 0.3 }); bridge(roof + 0.0045, roof + 0.0115, -0.0006); o.look(white); bridge(roof + 0.0115, roof + 0.0145, 0.0012);
  if (near) { for (let x = -0.072; x < 0.075; x += 0.0096) crate(o, x - 0.0004, x + 0.0004, roof + 0.0045, roof + 0.0115, -0.2874, -0.2868); o.look({ tone: "#9b3529", rough: 0.8 }); crate(o, -0.071, 0.071, roof + 0.0145, roof + 0.0149, -0.32, -0.29); }
  const masts = roof + 0.0145, r = near ? 6 : 3; o.look({ tone: "#e8e7e2", rough: 0.4 }); o.rod([0, masts, -0.307], [0, masts + 0.03, -0.307], 0.0017, 0.0011, r); o.rod([-0.01, masts + 0.017, -0.307], [0.01, masts + 0.017, -0.307], 0.0008, 0.0008, 3); crate(o, -0.0085, 0.0085, masts + 0.0205, masts + 0.022, -0.3055, -0.3035);
  if (near) { for (const x of [-0.03, 0.034]) turned(o, x, masts + 0.005, [[-0.312, 0.0002], [-0.3105, 0.003], [-0.307, 0.0045], [-0.3035, 0.003], [-0.302, 0.0002]], 8); }
  const fz0 = -0.381, fz1 = -0.348; o.look({ tone: "#ffffff", paint: 1, rough: 0.35 }); const funnel: [number, number][] = [[fz1, 0.008], [fz1 - 0.006, 0.0135], [fz0 + 0.006, 0.0135], [fz0, 0.008]]; o.block(funnel, 0.036, 0.152, (z, x) => [z - 0.002, x * 0.94]); o.look(white); o.block(funnel.map(([z, x]) => [z - 0.0015, x * 0.985]), 0.128, 0.138, (z, x) => [z, x]); o.look({ tone: "#17181a", rough: 0.7 }); o.block(funnel.map(([z, x]) => [z - 0.002, x * 0.95]), 0.152, 0.159, (z, x) => [z, x]); if (near) for (const x of [-0.005, 0.005]) o.rod([x, 0.155, -0.366], [x, 0.168, -0.369], 0.0024, 0.0024, 8);
  // lifeboats, the mast at the bow, winches, bollards
  o.look({ tone: "#d9541e", rough: 0.45 }); for (const m of [1, -1]) turned(o, m * 0.064, 0.083, [[-0.337, 0.0008], [-0.334, 0.0045], [-0.325, 0.0062], [-0.309, 0.0062], [-0.3, 0.0045], [-0.297, 0.0008]], near ? 10 : 5, 1.05);
  o.look({ tone: "#e8e7e2", rough: 0.4 }); o.rod([0, 0.05, 0.43], [0, 0.103, 0.43], 0.0018, 0.001, r); if (near) { o.rod([-0.007, 0.085, 0.43], [0.007, 0.085, 0.43], 0.0007, 0.0007, 4); for (const m of [1, -1]) o.rod([m * 0.012, 0.05, 0.42], [0, 0.09, 0.43], 0.0007, 0.0006, 4); o.look({ tone: "#55635a", rough: 0.6 }); for (const m of [1, -1]) { o.rod([m * 0.006, 0.0555, 0.409], [m * 0.021, 0.0555, 0.409], 0.0042, 0.0042, 9); crate(o, m * 0.021, m * 0.026, 0.051, 0.0605, 0.404, 0.414); } for (const m of [1, -1]) for (const z of [0.4, 0.44, -0.48]) o.rod([m * (h.wide(z) - 0.006), 0.038, z], [m * (h.wide(z) - 0.006), deck(z) - 0.001, z], 0.0014, 0.0014, 6); }
  for (const [x, y, z, tone] of [[-0.0755, roof + 0.008, -0.3, "#20ff66"], [0.0755, roof + 0.008, -0.3, "#ff2a1a"], [0, masts + 0.031, -0.307, "#fff1d6"], [0, 0.104, 0.43, "#fff1d6"]] as const) { o.look({ tone, rough: 0.3, glow: 1 }); crate(o, x - 0.0012, x + 0.0012, y - 0.0012, y + 0.0012, z - 0.0012, z + 0.0012); }
  return o.build(0.5);
}

function ferryShip(art: ShipArt, near: boolean) {
  const o = new Shape(), deck = (z: number) => 0.05 + 0.011 * ease(0.12, 0.5, z), h = shipHull(o, near, { beam: 0.17, deck, bow: [0.4, 0.28], rake: 0.05, stern: 0.3, foot: 0 }, art.ferryHull, "#5c6a66");
  const white: Look = { tone: "#f5f4f0", rough: 0.25 }, glass: Look = { tone: "#0d1319", rough: 0.05, glow: 0.3 }, green: Look = { tone: "#66736f", rough: 0.85 };
  /** one storey with a rounded front that leans back */
  const storey = (z0: number, z1: number, w: number, y0: number, y1: number, lean: number) => {
    const half = (near ? [[0, 0.001], [0.004, 0.34], [0.016, 0.64], [0.04, 0.87], [0.075, 0.98], [0.11, 1]] : [[0, 0.3], [0.03, 0.82], [0.11, 1]]).map(([d, k]) => [z0 - d, w * k] as Uv), all = [...half, [z1, w] as Uv], ring = (y: number, s: number) => [...all.map(([z, x], i) => [x, y, i < half.length ? z - s * (1 - (z0 - z) / 0.11) : z] as P3), ...[...all].reverse().map(([z, x], i) => [-x, y, i > 0 ? z - s * (1 - (z0 - z) / 0.11) : z] as P3)], foot = ring(y0, 0), roof = ring(y1, lean);
    wrap(o, [[...foot, foot[0]], [...roof, roof[0]]], (n) => (n[0] > 0.6 ? (p) => uvOf(art.ferrySide, Math.max(-0.48, p[2]), p[1]) : (p) => uvOf(art.ferryFront, Math.abs(p[0]), p[1])));
    o.look(green); const k = all.length; for (let i = 0; i + 1 < k; i++) o.quad(roof[i], roof[i + 1], roof[2 * k - 2 - i], roof[2 * k - 1 - i]);
    if (near) { o.look({ tone: "#dfe3e5", rough: 0.3 }); const rail = all.map(([z, x], i) => [x * 0.985, y1 + 0.0062, i < half.length ? z - lean * (1 - (z0 - z) / 0.11) : z] as P3); for (const m of [1, -1]) for (const up of [0, -0.003]) for (let i = 0; i + 1 < rail.length; i++) o.rod([rail[i][0] * m, rail[i][1] + up, rail[i][2]], [rail[i + 1][0] * m, rail[i + 1][1] + up, rail[i + 1][2]], 0.0005, 0.0005, 3); for (const m of [1, -1]) for (let z = z0 - 0.12; z > z1; z -= 0.026) o.rod([m * w * 0.985, y1, z], [m * w * 0.985, y1 + 0.0062, z], 0.0005, 0.0005, 3); }
  };
  storey(0.335, -0.475, 0.0835, 0.047, 0.0755, 0.006); storey(0.315, -0.44, 0.08, 0.0755, 0.102, 0.008); storey(0.285, -0.3, 0.068, 0.102, 0.124, 0.008);
  for (const m of [1, -1]) label(o, art.ferryName, 0.2, 0.02, near ? 4 : 1, 1, (u, v) => { const z = m > 0 ? -0.05 - u * 0.2 : -0.25 + u * 0.2; return [m * (h.wide(z) + 0.0008), 0.0295 + v * 0.02, z]; });
  // the foredeck: a white wall round the bow, winches, hatch and a short mast
  o.look(white); for (const m of [1, -1]) o.skin(Array.from({ length: near ? 10 : 4 }, (_, i) => { const z = 0.34 + (i / (near ? 9 : 3)) * 0.157, x = m * h.wide(Math.min(z, 0.4995)) * 0.995; return [[x, deck(z) - 0.002, z], [x * 1.01, deck(z) + 0.0075, z + 0.001]] as P3[]; }));
  o.rod([0, deck(0.43), 0.43], [0, deck(0.43) + 0.034, 0.428], 0.0012, 0.0007, 4);
  if (near) { o.look({ tone: "#8c9693", rough: 0.6 }); crate(o, -0.012, 0.012, deck(0.375) - 0.002, deck(0.375) + 0.006, 0.362, 0.385); o.look({ tone: "#3b4347", rough: 0.5 }); for (const m of [1, -1]) { o.rod([m * 0.006, deck(0.41) + 0.005, 0.41], [m * 0.02, deck(0.41) + 0.005, 0.41], 0.0042, 0.0042, 9); for (const z of [0.365, 0.45]) for (const d of [0, 0.006]) o.rod([m * h.wide(z) * 0.8, deck(z) - 0.002, z + d], [m * h.wide(z) * 0.8, deck(z) + 0.005, z + d], 0.0014, 0.0014, 6); } }
  // the bridge, as wide as the ship, its glass leaning out
  const plan: Uv[] = [[0.262, 0.001], [0.259, 0.04], [0.25, 0.084], [0.222, 0.086], [0.205, 0.062], [0.19, 0.06]]; o.look(white); o.block(plan, 0.124, 0.13, (z, x) => [z, x]); o.look(glass); o.block(plan, 0.13, 0.1385, (z, x) => [z + (z > 0.24 ? 0.0035 : 0), x * 1.006], false); o.look(white); o.block(plan.map(([z, x]) => [z + (z > 0.24 ? 0.0055 : 0), x * 1.02]), 0.1385, 0.142, (z, x) => [z - 0.002, x * 0.985]);
  // funnel, mast and domes
  const f: Uv[] = near ? [[-0.1, 0.004], [-0.112, 0.016], [-0.135, 0.021], [-0.175, 0.019], [-0.19, 0.01]] : [[-0.1, 0.008], [-0.135, 0.021], [-0.19, 0.012]]; o.look({ tone: "#ffffff", paint: 1, rough: 0.3 }); o.block(f, 0.124, 0.163, (z, x) => [z - 0.016, x * 0.82]); o.look(white); o.block(f.map(([z, x]) => [z - 0.0085, x * 0.93]), 0.144, 0.15, (z, x) => [z - 0.0025, x * 0.985], false); o.look({ tone: "#1a1b1e", rough: 0.6 }); o.block(f.map(([z, x]) => [z - 0.016, x * 0.8]), 0.163, 0.1675, (z, x) => [z - 0.002, x * 0.95]);
  const r = near ? 6 : 3; o.look(white); o.block([[0.21, 0.005], [0.19, 0.005]], 0.14, 0.168, (z) => [z - 0.01, 0.0022]); o.rod([-0.011, 0.157, 0.194], [0.011, 0.157, 0.194], 0.0008, 0.0008, 3); crate(o, -0.008, 0.008, 0.1615, 0.1628, 0.197, 0.1995); o.rod([0, 0.167, 0.19], [0, 0.185, 0.187], 0.0008, 0.0004, r);
  if (near) for (const [x, z] of [[-0.03, 0.17], [0.03, 0.17]]) turned(o, x, 0.1305, [[z - 0.007, 0.0003], [z - 0.0055, 0.0045], [z, 0.0068], [z + 0.0055, 0.0045], [z + 0.007, 0.0003]], 10);
  if (near) { // what stands on the top deck: rafts in white drums, ventilators, skylights, things on the bridge roof
    o.look({ tone: "#f1f0ec", rough: 0.35 }); for (const m of [1, -1]) for (let z = -0.02; z > -0.285; z -= 0.017) o.rod([m * 0.058, 0.1275, z], [m * 0.058, 0.1275, z - 0.011], 0.0032, 0.0032, 8);
    for (const [x, z, a, b, c] of [[0.02, 0.12, 0.012, 0.007, 0.014], [-0.022, 0.1, 0.01, 0.009, 0.01], [0.024, 0.02, 0.014, 0.006, 0.02], [-0.026, -0.03, 0.012, 0.008, 0.016], [0.03, -0.07, 0.01, 0.01, 0.01]]) { crate(o, x - a, x + a, 0.124, 0.124 + b, z - c, z + c); }
    o.look({ tone: "#9aa2a3", rough: 0.6 }); for (const [x, z] of [[0.02, 0.12], [0.024, 0.02], [-0.026, -0.03]]) crate(o, x - 0.008, x + 0.008, 0.1305, 0.1325, z - 0.008, z + 0.008);
    o.look(glass); crate(o, -0.012, 0.012, 0.1235, 0.1262, 0.045, 0.082); o.look({ tone: "#8e9695", rough: 0.8 }); crate(o, -0.07, 0.07, 0.142, 0.1424, 0.205, 0.248); o.look(white); for (const x of [-0.055, 0.05]) crate(o, x - 0.006, x + 0.006, 0.142, 0.1455, 0.212, 0.226);
  }
  // lifeboats on the walkway beside the top storey, benches and a canopy on the open deck
  for (const m of [1, -1]) for (const z of [0.1, 0.02, -0.06, -0.14]) { o.look({ tone: "#e0601f", rough: 0.4 }); turned(o, m * 0.0755, 0.114, [[z - 0.027, 0.0006], [z - 0.024, 0.0042], [z - 0.014, 0.0062], [z + 0.014, 0.0062], [z + 0.024, 0.0042], [z + 0.027, 0.0006]], near ? 9 : 4, 0.95); if (near) { o.look(white); for (const d of [-0.019, 0.019]) o.rod([m * 0.069, 0.102, z + d], [m * 0.074, 0.1245, z + d], 0.0009, 0.0009, 4); } }
  if (near) { o.look({ tone: "#b9733c", rough: 0.7 }); for (let z = -0.33; z > -0.42; z -= 0.014) for (const x of [-0.045, 0, 0.045]) crate(o, x - 0.014, x + 0.014, 0.1025, 0.1055, z - 0.002, z + 0.002); o.look({ tone: "#f0efeb", rough: 0.6 }); crate(o, -0.05, 0.05, 0.1365, 0.138, -0.285, -0.215); for (const x of [-0.046, 0.046]) for (const z of [-0.28, -0.22]) o.rod([x, 0.124, z], [x, 0.137, z], 0.0009, 0.0009, 4); }
  for (const [x, y, z, tone] of [[-0.088, 0.134, 0.235, "#20ff66"], [0.088, 0.134, 0.235, "#ff2a1a"], [0, 0.186, 0.187, "#fff1d6"]] as const) { o.look({ tone, rough: 0.3, glow: 1 }); crate(o, x - 0.0016, x + 0.0016, y - 0.0016, y + 0.0016, z - 0.0016, z + 0.0016); }
  return o.build(0.5);
}

// ---------- the airliner (metres, standing on y = 0, nose towards +z) ----------
interface PlaneArt { fore: Area; aft: Area; wing: Area; fin: Area; fan: Area; title: Area }
const NOSE = 18.5, TAIL = -19.1, MID = 3.55, R = 2.0;
function planeArt(sh: Sheet): PlaneArt {
  const a: PlaneArt = { fore: sh.area(18.6, 4.8, 54, 0, 1.2), aft: sh.area(19.3, 4.8, 52, -19.3, 1.2), wing: sh.area(17.8, 11.2, 30, 0, -6.9), fin: sh.area(9.4, 7.6, 30, -19.8, 4.9), fan: sh.area(2.2, 2.2, 52, -1.1, -1.1), title: sh.area(7.4, 1.5, 62) }, white = "#f5f5f2";
  for (const [t, fore] of [[a.fore, true], [a.aft, false]] as const) {
    sh.draw(t, box(-30, -1, 30, 9), white, { rough: 0.2 }); sh.draw(t, box(-30, -1, 30, 2.25), "#c5c9cc", { rough: 0.35 });
    if (!fore) { sh.draw(t, poly([[-12.3, 9], [-14, 4.4], [-16.6, 1], [-25, 1], [-25, 9]]), "#ffffff", PAINT); sh.draw(t, poly([[-11.6, 9], [-13.3, 4.4], [-15.9, 1], [-16.25, 1], [-13.65, 4.4], [-11.95, 9]]), "#c9ccd0", { rough: 0.25 }); }
    for (let z = -18; z < 18; z += 2.65) sh.draw(t, line([[z, 1], [z, 6]]), "#dcdcd9", { rough: 0.3, paint: !fore && z < -15 ? 1 : 0 }, 0.022); for (const y of [2.72, 4.86]) sh.draw(t, line([[fore ? -1 : -13, y], [17, y]]), "#e0e0dd", { rough: 0.3 }, 0.018);
    for (let z = -12.1; z < 13.1; z += 0.53) { if (Math.abs(z - 14.3) < 0.8) continue; const lit = Math.abs(Math.sin(z * 37.7)) < 0.72; sh.draw(t, box(z - 0.15, 3.68, z + 0.15, 4.16, 0.13), "#cfd1d1", { rough: 0.3 }); sh.draw(t, box(z - 0.115, 3.72, z + 0.115, 4.12, 0.1), "#161c23", { rough: 0.05, glow: lit ? 0.55 : 0.06 }); }
    for (const z of [14.25, -13.35]) { sh.draw(t, box(z - 0.42, 2.85, z + 0.42, 4.78, 0.16), "#9fa3a6", { rough: 0.35 }, 0.045); sh.draw(t, box(z - 0.1, 3.95, z + 0.1, 4.25, 0.07), "#161c23", { rough: 0.05, glow: 0.5 }); sh.draw(t, line([[z + 0.2, 3.5], [z + 0.34, 3.5]]), "#777b7f", MATT, 0.05); }
    for (const z of [0.55, 1.85]) sh.draw(t, box(z - 0.26, 3.2, z + 0.26, 4.3, 0.1), "#aeb1b3", { rough: 0.35 }, 0.03);
    for (const z of [8.5, -9.5]) sh.draw(t, box(z - 0.9, 2.05, z + 0.9, 3.1, 0.08), "#b3b6b8", { rough: 0.35 }, 0.03);
  }
  // the wing from above: a polished front edge, flaps, spoilers, ailerons
  const w = a.wing, le = (x: number) => 3.7 - Math.max(0, x - 1.6) * 0.52, te = (x: number) => (x < 6.4 ? -3.35 : -3.35 - (x - 6.4) * 0.235), at = (x: number, k: number): Uv => [x, le(x) + (te(x) - le(x)) * k];
  sh.draw(w, box(-1, -9, 20, 9), "#b4b9bd", { rough: 0.34 }); const strip = (x0: number, x1: number, k0: number, k1: number, tone: string, l: Look) => sh.draw(w, poly([at(x0, k0), at(x1, k0), at(x1, k1), at(x0, k1)]), tone, l);
  strip(0, 18, -0.2, 0.085, "#e2e5e7", { rough: 0.16 }); strip(0, 18, 0.72, 1.2, "#a5abb0", { rough: 0.38 }); for (const x of [1.7, 6.4, 12.6, 16.2]) sh.draw(w, line([at(x, 0.72), at(x, 1.1)]), "#61666b", MATT, 0.07); sh.draw(w, line([at(1, 0.72), at(17, 0.72)]), "#61666b", MATT, 0.06); sh.draw(w, line([at(1, 0.09), at(17, 0.09)]), "#8d9398", MATT, 0.04);
  for (let x = 4.4; x < 12; x += 1.9) sh.draw(w, poly([at(x, 0.56), at(x + 1.75, 0.56), at(x + 1.75, 0.7), at(x, 0.7)]), "#7e848a", MATT, 0.04); for (let x = 3; x < 17; x += 1.4) sh.draw(w, line([at(x, 0.1), at(x, 0.55)]), "#a7adb1", { rough: 0.4 }, 0.025); sh.draw(w, line([at(2.2, 0.2), at(4.6, 0.3), at(4.6, 0.52)]), "#2f3336", MATT, 0.05);
  // the fin: the company's colour with two lighter sweeps; the rudder's edge
  const f = a.fin; sh.draw(f, box(-30, 0, 9, 20), "#ffffff", PAINT); for (const [d, wd, tone] of [[0, 1.5, "#f4f4f1"], [2.1, 0.5, "#f4f4f1"]] as const) sh.draw(f, poly([[-20, 8.6 - d], [-15.2, 6.3 - d], [-11, 5.2 - d], [-11, 5.2 - d - 0.1], [-15.2, 6.3 - d - wd * 0.55], [-20, 8.6 - d - wd]]), tone, { rough: 0.25 }); sh.draw(f, line([[-17.1, 5], [-18.75, 11.6]]), "#8a8a8a", { paint: 1, rough: 0.5 }, 0.06);
  const g = a.fan; sh.draw(g, disc(0, 0, 1.2), "#0c0d0f", { rough: 0.5 }); for (let i = 0; i < 22; i++) { const t = (i / 22) * 6.283; sh.draw(g, poly([[Math.cos(t) * 0.25, Math.sin(t) * 0.25], [Math.cos(t + 0.07) * 0.95, Math.sin(t + 0.07) * 0.95], [Math.cos(t + 0.19) * 0.95, Math.sin(t + 0.19) * 0.95], [Math.cos(t + 0.16) * 0.25, Math.sin(t + 0.16) * 0.25]]), "#6a7077", { rough: 0.3 }); } sh.draw(g, disc(0, 0, 0.3), "#33373b", { rough: 0.3 }); sh.draw(g, line([[0.02, 0.02], [0.12, 0.1], [0.05, 0.2], [-0.12, 0.16]]), "#f0f0ee", MATT, 0.05);
  sh.draw(a.title, box(-1, -1, 20, 9), white, { rough: 0.2 }); sh.text(a.title, "Repopolis Air", 3.7, 0.34, 0.8, "#ffffff", PAINT, undefined, true);
  return a;
}

function airliner(art: PlaneArt, near: boolean, wheels: boolean) {
  const o = new Shape(), n = near ? 22 : 10;
  const body = (z: number): [number, number] => { const d = NOSE - z, t = clamp((-6.5 - z) / 12.6); let r = R, y = MID; if (d < 6.2) { const u = 1 - d / 6.2; r = R * Math.pow(Math.max(0, 1 - Math.pow(u, 2.05)), 0.6); y -= 0.62 * u * u; } if (t > 0) { const k = Math.pow(t, 1.55); r = R * (1 - 0.87 * k); y += R * 0.68 * k; } return [Math.max(0.002, r), y]; };
  const skin = (z: number, a: number, out = 0): P3 => { const [r, y] = body(z); return [Math.cos(a) * (r + out), y + Math.sin(a) * (r + out) * 1.03, z]; };
  const cuts = near ? [18.5, 18.44, 18.25, 17.9, 17.4, 16.8, 16.1, 15.3, 14.3, 13.2, 12.3, 6, 0, -6.5, -8.5, -10.5, -12.5, -14.5, -16.5, -18, -18.9, TAIL] : [18.5, 18.2, 17.3, 15.8, 12.3, 0, -6.5, -11, -15.5, TAIL];
  wrap(o, cuts.map((z) => Array.from({ length: n + 1 }, (_, i) => skin(z, (i / n) * Math.PI * 2 - Math.PI / 2))), (_n, c) => { const a = c[2] > 0 ? art.fore : art.aft; return (p) => uvOf(a, p[2], p[1]); });
  for (const m of [1, -1]) label(o, art.title, 7.4, 1.5, near ? 4 : 1, near ? 4 : 2, (u, v) => { const z = m > 0 ? 11.6 - u * 7.4 : 4.2 + u * 7.4, a = Math.asin((4.28 + v * 1.16 - MID) / (R * 1.03)); return skin(z, m > 0 ? a : Math.PI - a, 0.02); });
  // cockpit windows: three panes to a side, laid on the skin
  { const pane = (m: number, q: [number, number][]) => { const at = ([z, a]: number[], out: number) => skin(z, m > 0 ? a : Math.PI - a, out), N = near ? 4 : 1, P = (u: number, v: number) => { const a = q[0][0] + (q[1][0] - q[0][0]) * u, b = q[3][0] + (q[2][0] - q[3][0]) * u, c = q[0][1] + (q[1][1] - q[0][1]) * u, d = q[3][1] + (q[2][1] - q[3][1]) * u; return at([a + (b - a) * v, c + (d - c) * v], 0.022); }; o.skin(Array.from({ length: N + 1 }, (_, i) => Array.from({ length: N + 1 }, (_, j) => P(i / N, j / N)))); };
    for (const m of [1, -1]) { o.look({ tone: "#0c1117", rough: 0.05, glow: 0.05 }); pane(m, [[17.18, 1.53], [17.02, 0.86], [16.3, 0.98], [16.42, 1.53]]); pane(m, [[17.0, 0.8], [16.45, 0.34], [15.92, 0.62], [16.28, 0.93]]); pane(m, [[16.37, 0.32], [15.55, 0.27], [15.4, 0.52], [15.86, 0.59]]); } }
  /** a wing, stabiliser or fin: cuts of [LE z, chord, thickness] placed by at(along, up) */
  const foil = (cuts: { z: number; c: number; t: number; at: (up: number) => [number, number] }[], uv?: (p: P3) => Uv) => {
    const S: Uv[] = near ? [[0, 0], [0.02, 0.28], [0.1, 0.5], [0.32, 0.62], [0.65, 0.4], [1, 0.02], [0.65, -0.16], [0.3, -0.36], [0.08, -0.32], [0, 0]] : [[0, 0], [0.3, 0.6], [1, 0], [0.3, -0.36], [0, 0]], rows = cuts.map(({ z, c, t, at }) => S.map(([u, v]) => { const [x, y] = at(v * t); return [x, y, z - u * c] as P3; }));
    if (uv) wrap(o, rows, () => uv); else o.skin(rows); const last = rows[rows.length - 1], mid = last.reduce((a, p) => [a[0] + p[0] / last.length, a[1] + p[1] / last.length, a[2] + p[2] / last.length] as P3, [0, 0, 0] as P3); o.skin([last, last.map(() => mid)], uv);
  };
  const LE = (x: number) => 3.7 - Math.max(0, x - 1.6) * 0.52, TE = (x: number) => (x < 6.4 ? -3.35 : -3.35 - (x - 6.4) * 0.235), rise = (x: number) => 2.42 + Math.max(0, x - 1.6) * 0.088 + (x / 17) ** 3 * 0.35;
  for (const m of [1, -1]) {
    const cut = (x: number, t: number) => ({ z: LE(x), c: LE(x) - TE(x), t, at: (up: number): Uv => [m * x, rise(x) + up] });
    foil([cut(0.9, 1.35), cut(2.2, 1.05), cut(6.4, 0.62), ...(near ? [cut(11.5, 0.42)] : []), cut(16.3, 0.26)], (p) => uvOf(art.wing, Math.min(17.7, Math.abs(p[0])), Math.max(-6.8, Math.min(4.2, p[2]))));
    // the wing tip turned up
    o.look({ tone: "#ffffff", paint: 1, rough: 0.25 }); const t = rise(16.3), z = LE(16.3); foil([{ z, c: 1.75, t: 0.24, at: (u) => [m * 16.3, t + u] }, { z: z - 0.42, c: 1.5, t: 0.2, at: (u) => [m * (16.82 - u * 0.5), t + 0.22 + u * 0.8] }, { z: z - 0.95, c: 1.15, t: 0.14, at: (u) => [m * (17.06 - u), t + 0.9] }, { z: z - 1.9, c: 0.6, t: 0.07, at: (u) => [m * (17.24 - u), t + 2.35] }]);
    o.look({ tone: m > 0 ? "#ff2a1a" : "#20ff66", rough: 0.3, glow: 1 }); crate(o, m * 16.62 - 0.1, m * 16.62 + 0.1, t + 0.04, t + 0.2, z - 0.42, z - 0.14);
    // flap rails under the wing
    if (near) { o.look({ tone: "#a9afb3", rough: 0.35 }); for (const x of [4.3, 8.2, 11.6]) turned(o, m * x, rise(x) - 0.26, [[TE(x) + 2.4, 0.02], [TE(x) + 1.7, 0.16], [TE(x) + 0.2, 0.17], [TE(x) - 0.75, 0.02]], 8, 1.35); }
    // engine: bright lip, fan, white cowling, hot end
    const ex = m * 5.75, ey = 1.78, k = near ? 20 : 9; o.look({ tone: "#dfe3e6", rough: 0.14 }); turned(o, ex, ey, [[4.55, 0.86], [4.95, 0.9], [5.06, 0.96], [5.02, 1.03], [4.78, 1.09]], k);
    o.look({ tone: "#f5f5f2", rough: 0.2 }); turned(o, ex, ey, [[4.78, 1.09], [4.1, 1.17], [3, 1.18], [1.9, 1.08], [1.25, 0.94]], k); o.look({ tone: "#1c1e21", rough: 0.6 }); turned(o, ex, ey, [[4.55, 0.86], [4.3, 0.9]], k); turned(o, ex, ey, [[1.25, 0.94], [1.3, 0.84], [1.3, 0.55]], k); o.look({ tone: "#6f6a64", rough: 0.3 }); turned(o, ex, ey, [[1.3, 0.62], [0.6, 0.55], [0.15, 0.42], [0.2, 0.3], [-0.55, 0.03]], near ? 14 : 6);
    o.drawn(); o.skin([Array.from({ length: k + 1 }, (_, i) => [ex + Math.cos((i / k) * 6.2832) * 0.9, ey + Math.sin((i / k) * 6.2832) * 0.9, 4.32] as P3), Array.from({ length: k + 1 }, () => [ex, ey, near ? 4.5 : 4.32] as P3)], (p) => uvOf(art.fan, p[0] - ex, p[1] - ey));
    if (near) { o.look({ tone: "#b9bdc0", rough: 0.3 }); turned(o, ex, ey, [[3.02, 1.184], [2.96, 1.184]], k); }
    o.look({ tone: "#e9e9e6", rough: 0.25 }); { const top = rise(5.75) - 0.05, half = 0.16, a: Uv[] = [[3.9, ey + 1.1], [2.2, top + 0.14], [-0.9, top - 0.18], [-0.4, ey + 0.55], [1.2, ey + 0.7]]; for (const s of [half, -half]) for (let i = 1; i + 1 < a.length; i++) o.tri([ex + s, a[0][1], a[0][0]], [ex + s, a[i][1], a[i][0]], [ex + s, a[i + 1][1], a[i + 1][0]]); for (let i = 0; i < a.length; i++) { const p = a[i], q = a[(i + 1) % a.length]; o.quad([ex - half, p[1], p[0]], [ex + half, p[1], p[0]], [ex + half, q[1], q[0]], [ex - half, q[1], q[0]]); } }
    o.look({ tone: "#d9dcde", rough: 0.28 }); foil([{ z: -14.5, c: 3.7, t: 0.34, at: (u) => [m * 0.3, 4.75 + u] }, { z: -17.75, c: 1.45, t: 0.14, at: (u) => [m * 6.1, 5.2 + u] }]);
    if (wheels) { const x = m * 3.75; o.look({ tone: "#c9cdd0", rough: 0.3 }); o.rod([x, 0.55, -1.25], [x, 2.5, -1.2], 0.13, 0.17, near ? 8 : 4); o.rod([x, 1.1, -1.25], [m * 2.2, 2.3, -1.2], 0.07, 0.07, near ? 6 : 3); for (const d of [-0.42, 0.42]) wheel(o, x + d, 0.58, -1.25, 0.58, 0.38, near ? 16 : 7); if (near) { o.look({ tone: "#eceeed", rough: 0.3 }); crate(o, x + m * 0.24, x + m * 0.28, 0.95, 2.4, -1.75, -0.7); } }
  }
  // belly fairing, the fin with its root, small things along the back
  o.look({ tone: "#c9cdd0", rough: 0.32 }); turned(o, 0, 2.55, [[5.4, 0.3], [4.3, 1.15], [2.6, 1.72], [-3, 1.76], [-5, 1.25], [-6.4, 0.3]], near ? 18 : 8, 0.66);
  o.drawn(); foil([{ z: -10.4, c: 7.9, t: 0.12, at: (u) => [u, 5.35] }, { z: -12.3, c: 5.9, t: 0.4, at: (u) => [u, 5.9] }, { z: -16.9, c: 2.15, t: 0.18, at: (u) => [u, 11.3] }], (p) => uvOf(art.fin, Math.max(-19.7, p[2]), p[1]));
  o.look({ tone: "#3b3e42", rough: 0.5 }); turned(o, 0, body(TAIL)[1], [[TAIL + 0.02, 0.24], [TAIL - 0.14, 0.2], [TAIL - 0.1, 0.02]], near ? 10 : 5);
  if (near) { o.look({ tone: "#e5e6e4", rough: 0.3 }); for (const z of [9.5, -3.5]) { o.quad([0, 5.55, z + 0.3], [0, 5.55, z - 0.3], [0, 5.98, z - 0.35], [0, 5.98, z - 0.05]); } turned(o, 0, 5.62, [[3.1, 0.02], [2.5, 0.26], [0.9, 0.3], [0, 0.03]], 10, 0.8); }
  for (const [x, y, z, tone] of [[0, 1.42, 1, "#ff2a1a"], [0, 5.66, -1.5, "#ff2a1a"], [0, body(TAIL)[1] + 0.05, TAIL - 0.14, "#fff1d6"], [1.5, 2.05, 3.9, "#fff1d6"], [-1.5, 2.05, 3.9, "#fff1d6"]] as const) { o.look({ tone, rough: 0.3, glow: 1 }); crate(o, x - 0.09, x + 0.09, y - 0.08, y + 0.08, z - 0.1, z + 0.1); }
  if (wheels) { o.look({ tone: "#c9cdd0", rough: 0.3 }); o.rod([0, 0.4, 13.1], [0, 2.1, 12.9], 0.09, 0.12, near ? 8 : 4); for (const d of [-0.24, 0.24]) wheel(o, d, 0.38, 13.1, 0.38, 0.22, near ? 14 : 6); if (near) { o.look({ tone: "#eceeed", rough: 0.3 }); for (const m of [1, -1]) crate(o, m * 0.42 - 0.02, m * 0.42 + 0.02, 1.15, 1.85, 12.3, 14); o.look({ tone: "#fff1d6", rough: 0.2, glow: 1 }); crate(o, -0.12, 0.12, 1.2, 1.42, 13.14, 13.24); } }
  return o.build(0.6);
}

/** the shadow of a plane on the ground, soft at the edges: 40 m across, nose up in the picture */
export function planeShadow() {
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d")!; g.setTransform(3.2, 0, 0, -3.2, 64, 64); g.filter = "blur(1.6px)"; g.fillStyle = "#000";
  g.fill(box(-2, -18, 2, 18, 2)); for (const m of [1, -1]) { g.fill(poly([[0, 4.5], [m * 17, -4.4], [m * 17, -6], [m * 6.4, -3.4], [0, -3.4]])); g.fill(poly([[0, -14], [m * 6.1, -17.7], [m * 6.1, -19.2], [0, -18.3]])); g.fill(box(m * 5.75 - 1.1, 0.5, m * 5.75 + 1.1, 5, 1)); }
  return new THREE.CanvasTexture(c);
}

// ---------- all of it together ----------
export type Big = TrainCar | "cargo0" | "cargo1" | "cargo2" | "ferry" | "parked" | "taxi" | "flying";
let kit: Kit<Big> | null = null;
export function bigKit(): Kit<Big> {
  if (kit) return kit;
  const sh = new Sheet(2432), t = trainArt(sh), s = shipArt(sh), p = planeArt(sh), made = (near: boolean): Record<Big, THREE.BufferGeometry> => { const parked = airliner(p, near, true); return {
    head: trainCar("head", t, near), tail: trainCar("tail", t, near), car: trainCar("car", t, near), power: trainCar("power", t, near),
    cargo0: cargoShip(s, near, 0), cargo1: cargoShip(s, near, 1), cargo2: cargoShip(s, near, 2), ferry: ferryShip(s, near), parked, taxi: parked, flying: airliner(p, near, false),
  }; };
  return (kit = { far: made(false), near: made(true), ...pictures(sh) });
}
