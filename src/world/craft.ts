// Cars, vans, buses, sailing boats and motor yachts. Their shapes are worked out here (nothing to download): bodies are
// drawn through cross-sections, and doors, windows, lamps and seams come from one picture painted at the start.
// Everything of one kind is one draw: a light shape far off, a fuller one close by.
import * as THREE from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import type { World } from "./context";

export type P3 = [number, number, number];
export type Look = { tone?: string; rough?: number; paint?: number; glow?: number; thin?: number };

// ---------- the picture ----------
const AW = 1024, AH = 2048;
export interface Area { x: number; y: number; w: number; h: number; s: number; u0: number; v0: number; /** the height of the whole picture */ H: number }
/** a place in the picture for a drawing of w by h units (measured from u0, v0), s points to a unit */
export const uvOf = (a: Area, u: number, v: number): [number, number] => [(a.x + 2 + (u - a.u0) * a.s) / AW, (a.y + a.h - 2 - (v - a.v0) * a.s) / a.H];

export class Sheet {
  colour = document.createElement("canvas"); surface = document.createElement("canvas");
  private c: CanvasRenderingContext2D; private d: CanvasRenderingContext2D; private rows: { y: number; h: number; x: number }[] = []; private foot = 8;
  constructor(private H = AH) {
    this.colour.width = AW; this.colour.height = H; this.surface.width = AW / 2; this.surface.height = H / 2;
    this.c = this.colour.getContext("2d")!; this.d = this.surface.getContext("2d")!;
    for (const g of [this.c, this.d]) { g.fillStyle = "#fff"; g.fillRect(0, 0, AW, H); g.lineJoin = g.lineCap = "round"; } // plain white: shapes without a drawing point here
  }
  area(w: number, h: number, s: number, u0 = 0, v0 = 0): Area {
    const pw = Math.ceil(w * s) + 4, ph = Math.ceil(h * s) + 4; // in the lowest row with room for it, or in a new one
    let row = this.rows.filter((r) => r.h >= ph && r.x + pw <= AW).sort((a, b) => a.h - b.h)[0]; if (!row) { row = { y: this.foot, h: ph, x: 0 }; this.rows.push(row); this.foot += ph + 3; }
    const { x, y } = row; row.x += pw + 3; if (y + ph > this.H) console.warn(`A picture of the vehicles is too low: it needs ${y + ph}`);
    return { x, y, w: pw, h: ph, s, u0, v0, H: this.H };
  }
  /** fills (or draws along, if line > 0) a path given in units. rough, paint (takes the car's own colour) and glow: 0..1 */
  draw(a: Area, path: Path2D, tone: string, { rough = 0.3, paint = 0, glow = 0 }: Look = {}, line = 0) {
    for (const [g, k] of [[this.c, 1], [this.d, 0.5]] as const) {
      g.save(); g.beginPath(); g.rect(a.x * k, a.y * k, a.w * k, a.h * k); g.clip();
      g.setTransform(a.s * k, 0, 0, -a.s * k, (a.x + 2 - a.u0 * a.s) * k, (a.y + a.h - 2 + a.v0 * a.s) * k);
      g.fillStyle = g.strokeStyle = k === 1 ? tone : `rgb(${rough * 255},${paint * 255},${glow * 255})`;
      if (line) { g.lineWidth = line; g.stroke(path); } else g.fill(path);
      g.restore();
    }
  }
  /** words, from (x, y) at the left of their foot; high = the size of the letters, in units */
  text(a: Area, words: string, x: number, y: number, high: number, tone: string, { rough = 0.3, paint = 0, glow = 0 }: Look = {}, font = "700 {} \"Bahnschrift\", \"Segoe UI\", system-ui, sans-serif", middle = false) {
    for (const [g, k] of [[this.c, 1], [this.d, 0.5]] as const) {
      g.save(); g.beginPath(); g.rect(a.x * k, a.y * k, a.w * k, a.h * k); g.clip();
      g.fillStyle = k === 1 ? tone : `rgb(${rough * 255},${paint * 255},${glow * 255})`; g.font = font.replace("{}", `${high * 1.38 * a.s * k}px`); g.textAlign = middle ? "center" : "left"; g.textBaseline = "alphabetic";
      g.fillText(words, (a.x + 2 + (x - a.u0) * a.s) * k, (a.y + a.h - 2 - (y - a.v0) * a.s) * k); g.restore();
    }
  }
  /** darkens towards one edge: dirt and shade */
  shade(a: Area, v0: number, v1: number, dark: number) {
    const g = this.c, y0 = a.y + a.h - 2 - (v0 - a.v0) * a.s, y1 = a.y + a.h - 2 - (v1 - a.v0) * a.s, gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, `rgba(20,18,16,${dark})`); gr.addColorStop(1, "rgba(20,18,16,0)"); g.fillStyle = gr; g.fillRect(a.x, Math.min(y0, y1), a.w, Math.abs(y1 - y0));
  }
}
export const poly = (pts: [number, number][]) => { const p = new Path2D(); pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p; };
export const line = (pts: [number, number][]) => { const p = new Path2D(); pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); return p; };
export const box = (x0: number, y0: number, x1: number, y1: number, r = 0) => { const p = new Path2D(); p.roundRect(x0, y0, x1 - x0, y1 - y0, r); return p; };
export const disc = (x: number, y: number, r: number) => { const p = new Path2D(); p.arc(x, y, r, 0, 7); return p; };

// ---------- shapes ----------
export class Shape {
  pos: number[] = []; uv: number[] = []; tone: number[] = []; surf: number[] = [];
  private t = [1, 1, 1]; private s = [1, 1, 1, 0];
  look({ tone = "#ffffff", rough = 0.5, paint = 0, glow = 0, thin = 0 }: Look) { const c = new THREE.Color(tone); this.t = [c.r, c.g, c.b]; this.s = [rough, paint, glow, thin]; return this; }
  /** everything about the surface comes from the picture */
  drawn(thin = 0) { this.t = [1, 1, 1]; this.s = [1, 1 - thin, 1 - thin, thin]; return this; }
  tri(a: P3, b: P3, c: P3, uv?: [number, number][]) { [a, b, c].forEach((p, i) => { this.pos.push(...p); this.uv.push(...(uv ? uv[i] : [4 / AW, 3 / AH])); this.tone.push(...this.t); this.surf.push(...this.s); }); }
  quad(a: P3, b: P3, c: P3, d: P3, uv?: [number, number][]) { if (uv) { this.tri(a, b, c, [uv[0], uv[1], uv[2]]); this.tri(a, c, d, [uv[0], uv[2], uv[3]]); } else { this.tri(a, b, c); this.tri(a, c, d); } }
  /** a skin between lines of points: lines[i][k] joins lines[i + 1][k] */
  skin(lines: P3[][], uv?: (p: P3, i: number, k: number) => [number, number], flip = false) {
    for (let i = 0; i + 1 < lines.length; i++) for (let k = 0; k + 1 < lines[i].length; k++) {
      const at: [number, number][] = [[i, k], [i + 1, k], [i + 1, k + 1], [i, k + 1]], q = flip ? [...at].reverse() : at, p = q.map(([a, b]) => lines[a][b]);
      this.quad(p[0], p[1], p[2], p[3], uv && q.map(([a, b], j) => uv(p[j], a, b)));
    }
  }
  /** a pole between two points */
  rod(a: P3, b: P3, r0: number, r1 = r0, n = 5) {
    const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), X = new THREE.Vector3(Math.abs(D.y) > D.length() * 0.9 ? 1 : 0, Math.abs(D.y) > D.length() * 0.9 ? 0 : 1, 0).cross(D).normalize(), Y = D.clone().normalize().cross(X);
    const ring = (at: P3, r: number) => Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * 6.28319, c = Math.cos(t) * r, s = Math.sin(t) * r; return [at[0] + X.x * c + Y.x * s, at[1] + X.y * c + Y.y * s, at[2] + X.z * c + Y.z * s] as P3; });
    this.skin([ring(a, r0), ring(b, r1)]);
  }
  /** a block with an outline seen from above (half of it: [z, half width], front to back), whose top is smaller than its foot */
  block(half: [number, number][], y0: number, y1: number, top: (z: number, x: number) => [number, number], lid = true, rise = 0) {
    const foot = [...half.map(([z, x]) => [x, y0, z] as P3), ...[...half].reverse().map(([z, x]) => [-x, y0, z] as P3)], roof = foot.map(([x, , z]) => { const [tz, tx] = top(z, x); return [tx, y1, tz] as P3; });
    this.skin([[...foot, foot[0]], [...roof, roof[0]]]);
    if (lid) { const n = half.length; for (let i = 0; i + 1 < n; i++) { const a = roof[i], b = roof[i + 1], c = roof[2 * n - 2 - i], d = roof[2 * n - 1 - i], m = (p: P3, q: P3): P3 => [0, y1 + rise, (p[2] + q[2]) / 2]; this.quad(a, b, m(b, c), m(a, d)); this.quad(m(a, d), m(b, c), c, d); } }
  }
  /** soft: two faces that meet at less than this angle (radians) look like one round surface */
  build(soft = 0.75) {
    let g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); g = toCreasedNormals(g, soft);
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute("aTone", new THREE.Float32BufferAttribute(this.tone, 3)); g.setAttribute("aSurf", new THREE.Float32BufferAttribute(this.surf, 4));
    return g;
  }
}
/** a line through points, read at any place */
export const along = (pts: [number, number][]) => (z: number) => { const p = pts[0][0] > pts[pts.length - 1][0] ? [...pts].reverse() : pts; if (z <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (z <= p[i][0]) { const t = (z - p[i - 1][0]) / (p[i][0] - p[i - 1][0] || 1); return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t; } return p[p.length - 1][1]; };

// ---------- cars ----------
interface CarPlan { /** where the mirrors sit, if not by a car's windscreen */ screenZ?: number; L: number; W: number; H: number; s: number; R: number; zf: number; zr: number; sill: number; top: [number, number][]; belt: [number, number][]; tuck: number; round: number; stations: number[]; far: number[]; paint: (sh: Sheet, a: { side: Area; top: Area; front: Area; back: Area }, p: CarPlan) => void }
const GLASS = { rough: 0.05 }, TRIM = { rough: 0.55 }, SEAM = "#4e4e50";

function wheelPicture(sh: Sheet, a: Area, x: number, y: number, r: number) {
  sh.draw(a, disc(x, y, r), "#141415", { rough: 0.85 }); sh.draw(a, disc(x, y, r * 0.7), "#4b4e53", { rough: 0.35 });
  for (let i = 0; i < 5; i++) { const t = (i / 5) * 6.283 + 0.3; sh.draw(a, line([[x + Math.cos(t) * r * 0.12, y + Math.sin(t) * r * 0.12], [x + Math.cos(t) * r * 0.64, y + Math.sin(t) * r * 0.64]]), "#c9cdd3", { rough: 0.25 }, r * 0.17); }
  sh.draw(a, disc(x, y, r * 0.68), "#c9cdd3", { rough: 0.25 }, r * 0.06); sh.draw(a, disc(x, y, r * 0.15), "#8d9197", { rough: 0.3 });
}
/** what every car has on its sides: wheels for the far shape, sills, door lines, handles */
function sides(sh: Sheet, a: Area, p: CarPlan, doors: [number, number][][], handles: [number, number][]) {
  sh.draw(a, box(-9, -1, 9, 9), "#ffffff", { paint: 1, rough: 0.3 }); sh.shade(a, 0.04, p.H * 0.5, 0.42);
  sh.draw(a, box(-9, -1, 9, p.sill + 0.028), "#1b1c1e", TRIM);
  for (const d of doors) sh.draw(a, line(d), SEAM, { paint: 1, rough: 0.6 }, 0.007);
  for (const [x, y] of handles) { sh.draw(a, box(x, y - 0.008, x + 0.06, y + 0.008, 0.006), "#9a9a9c", { paint: 1, rough: 0.35 }); }
  for (const z of [p.zf, p.zr]) { sh.draw(a, disc(z, p.R, p.R * 1.2), "#0b0b0c", { rough: 0.9 }); wheelPicture(sh, a, z, p.R, p.R); }
}
function face(sh: Sheet, a: Area, p: CarPlan) { sh.draw(a, box(-1, -1, 9, 9), "#ffffff", { paint: 1, rough: 0.3 }); sh.shade(a, 0.05, p.H * 0.5, 0.35); sh.draw(a, box(-1, -1, 9, p.sill + 0.03), "#1b1c1e", TRIM); }
const PLATE = (sh: Sheet, a: Area, y: number) => { sh.draw(a, box(-1, y, 0.075, y + 0.036, 0.004), "#e9e7dc", { rough: 0.5 }); sh.draw(a, line([[0.01, y + 0.018], [0.055, y + 0.018]]), "#2b2b2e", TRIM, 0.012); };

const passenger = (o: { glass: [number, number][]; pillars: number[]; doors: [number, number][][]; handles: [number, number][]; screen: [number, number, number, number]; rear: [number, number, number, number]; lampY: number; grille: number; rack?: boolean }): CarPlan["paint"] => (sh, a, p) => {
  sides(sh, a.side, p, o.doors, o.handles);
  sh.draw(a.side, poly(o.glass), "#101113", { rough: 0.3 }, 0.022); sh.draw(a.side, poly(o.glass), "#0b0f14", GLASS);
  for (const z of o.pillars) sh.draw(a.side, line([[z, 0.2], [z - 0.02, p.H]].map(([x, y]) => [x, Math.max(y, o.glass[0][1])] as [number, number])), "#101113", { rough: 0.3 }, 0.026);
  const n = p.L / 2; // lamps reach round the corners
  sh.draw(a.side, poly([[n - 0.13, o.lampY + 0.03], [n + 0.1, o.lampY + 0.02], [n + 0.1, o.lampY - 0.03], [n - 0.07, o.lampY - 0.02]]), "#c3ced9", { rough: 0.12, glow: 1 }); sh.draw(a.side, line([[n - 0.13, o.lampY + 0.03], [n - 0.07, o.lampY - 0.02], [n + 0.1, o.lampY - 0.03]]), "#17191c", { rough: 0.3 }, 0.008);
  sh.draw(a.side, poly([[-n + 0.13, o.lampY + 0.065], [-n - 0.1, o.lampY + 0.07], [-n - 0.1, o.lampY + 0.005], [-n + 0.08, o.lampY + 0.015]]), "#c2150d", { rough: 0.15, glow: 1 });
  // from above: bonnet, windscreen, roof, rear window
  const t = a.top, w = p.W / 2, pane = ([z0, x0, z1, x1]: number[]) => poly([[z0, -1], [z0 + 0.012, x0 * 0.5], [z0, x0], [z1, x1], [z1, -1]]);
  sh.draw(t, box(-9, -1, 9, 9), "#ffffff", { paint: 1, rough: 0.27 });
  sh.draw(t, line([[n - 0.03, w * 0.74], [o.screen[0] + 0.03, w * 0.84]]), SEAM, { paint: 1, rough: 0.6 }, 0.006); sh.draw(t, line([[o.screen[0] + 0.02, -1], [o.screen[0] + 0.02, w * 0.86]]), "#17181a", TRIM, 0.022);
  for (const q of [o.screen, o.rear]) { sh.draw(t, pane(q), "#0e0f11", { rough: 0.25 }, 0.02); sh.draw(t, pane(q), "#0c1118", GLASS); }
  const roofF = o.screen[2], roofB = o.rear[2];
  if (o.rack) for (const z of [0]) sh.draw(t, line([[roofF - 0.05 + z, w * 0.62], [roofB + 0.04, w * 0.62]]), "#26282b", TRIM, 0.02); else sh.draw(t, box(roofF - 0.26, -1, roofF - 0.05, w * 0.42, 0.02), "#0d1015", { rough: 0.08 });
  // front
  const f = a.front; face(sh, f, p);
  sh.draw(f, box(-1, o.lampY - o.grille, w * 0.5, o.lampY + 0.012, 0.02), "#0d0e10", { rough: 0.45 });
  for (let k = 1; k < 5; k++) sh.draw(f, line([[-1, o.lampY + 0.012 - (k * (o.grille + 0.01)) / 5], [w * 0.47, o.lampY + 0.012 - (k * (o.grille + 0.01)) / 5]]), "#50545a", { rough: 0.3 }, 0.006);
  sh.draw(f, disc(0, o.lampY - 0.02, 0.018), "#d5d9de", { rough: 0.15 }); sh.draw(f, box(-1, p.sill + 0.03, w * 0.72, p.sill + 0.07, 0.02), "#0c0d0e", { rough: 0.6 });
  sh.draw(f, poly([[w * 0.53, o.lampY - 0.02], [w * 0.56, o.lampY + 0.022], [w * 1.1, o.lampY + 0.034], [w * 1.1, o.lampY - 0.024]]), "#17191c", { rough: 0.2 }); sh.draw(f, poly([[w * 0.58, o.lampY - 0.012], [w * 0.6, o.lampY + 0.014], [w * 1.1, o.lampY + 0.026], [w * 1.1, o.lampY - 0.014]]), "#c9d3de", { rough: 0.1, glow: 1 });
  PLATE(sh, f, p.sill + 0.075);
  // back
  const b = a.back; face(sh, b, p); const y = o.lampY + 0.035;
  sh.draw(b, box(-1, p.sill + 0.02, w * 0.8, p.sill + 0.075, 0.02), "#1a1b1d", TRIM); sh.draw(b, line([[-1, y - 0.06], [w * 0.78, y - 0.06], [w * 0.8, y + 0.06]]), SEAM, { paint: 1, rough: 0.6 }, 0.006);
  sh.draw(b, poly([[w * 0.45, y - 0.014], [w * 0.47, y + 0.02], [w * 1.1, y + 0.034], [w * 1.1, y - 0.03]]), "#c2150d", { rough: 0.15, glow: 1 }); sh.draw(b, box(w * 0.66, y - 0.012, w * 0.8, y + 0.004, 0.004), "#efe3df", { rough: 0.15 }); PLATE(sh, b, y - 0.05);
};

const PLANS: Record<"sedan" | "suv" | "van" | "bus", CarPlan> = {
  sedan: {
    L: 1.72, W: 0.69, H: 0.55, s: 285, R: 0.122, zf: 0.52, zr: -0.52, sill: 0.07, tuck: 0.25, round: 0.3,
    top: [[0.86, 0.255], [0.83, 0.3], [0.72, 0.335], [0.42, 0.378], [0.36, 0.39], [0.06, 0.528], [-0.1, 0.548], [-0.32, 0.532], [-0.6, 0.415], [-0.66, 0.405], [-0.82, 0.392], [-0.86, 0.34]],
    belt: [[0.86, 0.245], [0.8, 0.29], [0.42, 0.355], [-0.6, 0.378], [-0.86, 0.33]],
    stations: [0.86, 0.845, 0.8, 0.72, 0.665, 0.62, 0.57, 0.52, 0.47, 0.42, 0.37, 0.28, 0.17, 0.06, -0.1, -0.22, -0.32, -0.38, -0.42, -0.47, -0.52, -0.57, -0.6, -0.66, -0.74, -0.82, -0.86], far: [0.86, 0.8, 0.38, 0.06, -0.3, -0.6, -0.81, -0.86],
    paint: passenger({ glass: [[0.27, 0.392], [0.05, 0.492], [-0.1, 0.506], [-0.29, 0.492], [-0.47, 0.405]], pillars: [-0.1], doors: [[[0.3, 0.12], [0.31, 0.34], [0.27, 0.385]], [[-0.1, 0.1], [-0.1, 0.39]], [[-0.34, 0.2], [-0.42, 0.28], [-0.45, 0.39]]], handles: [[-0.06, 0.335], [-0.42, 0.34]], screen: [0.36, 0.275, 0.07, 0.235], rear: [-0.59, 0.25, -0.34, 0.225], lampY: 0.265, grille: 0.07 }),
  },
  suv: {
    L: 1.74, W: 0.72, H: 0.65, s: 285, R: 0.137, zf: 0.52, zr: -0.53, sill: 0.1, tuck: 0.19, round: 0.24,
    top: [[0.87, 0.3], [0.85, 0.36], [0.74, 0.405], [0.44, 0.438], [0.39, 0.45], [0.14, 0.618], [-0.05, 0.645], [-0.6, 0.63], [-0.74, 0.6], [-0.83, 0.44], [-0.87, 0.37]],
    belt: [[0.87, 0.29], [0.82, 0.345], [0.42, 0.41], [-0.7, 0.435], [-0.87, 0.36]],
    stations: [0.87, 0.85, 0.8, 0.74, 0.68, 0.63, 0.58, 0.52, 0.46, 0.41, 0.37, 0.27, 0.14, -0.05, -0.2, -0.36, -0.41, -0.47, -0.53, -0.59, -0.65, -0.7, -0.74, -0.79, -0.83, -0.87], far: [0.87, 0.82, 0.41, 0.14, -0.25, -0.7, -0.82, -0.87],
    paint: passenger({ glass: [[0.3, 0.45], [0.11, 0.578], [-0.1, 0.6], [-0.56, 0.588], [-0.69, 0.47]], pillars: [-0.07, -0.47], doors: [[[0.31, 0.14], [0.33, 0.4], [0.29, 0.445]], [[-0.07, 0.13], [-0.07, 0.45]], [[-0.34, 0.24], [-0.45, 0.32], [-0.47, 0.45]]], handles: [[-0.03, 0.385], [-0.43, 0.39]], screen: [0.385, 0.305, 0.15, 0.27], rear: [-0.825, 0.29, -0.75, 0.27], lampY: 0.325, grille: 0.1, rack: true }),
  },
  van: {
    L: 2.06, W: 0.76, H: 0.86, s: 240, R: 0.132, zf: 0.66, zr: -0.58, sill: 0.1, tuck: 0.07, round: 0.14,
    top: [[1.03, 0.32], [1.01, 0.4], [0.82, 0.475], [0.76, 0.5], [0.46, 0.8], [0.3, 0.85], [-0.96, 0.855], [-1.03, 0.82]],
    belt: [[1.03, 0.31], [0.97, 0.39], [0.76, 0.455], [-1.03, 0.47]],
    stations: [1.03, 1.01, 0.95, 0.86, 0.82, 0.77, 0.72, 0.66, 0.6, 0.55, 0.5, 0.46, 0.38, 0.3, 0, -0.42, -0.46, -0.52, -0.58, -0.64, -0.7, -0.74, -0.96, -1.01, -1.03], far: [1.03, 0.97, 0.78, 0.46, 0.3, -0.4, -0.97, -1.03],
    paint: (sh, a, p) => {
      const w = p.W / 2; sides(sh, a.side, p, [[[0.62, 0.3], [0.63, 0.5], [0.44, 0.78]], [[0.22, 0.13], [0.22, 0.8]], [[-0.38, 0.14], [-0.38, 0.8], [0.22, 0.8]], [[-0.38, 0.45], [-0.98, 0.45]]], [[0.26, 0.45], [-0.34, 0.45]]);
      const g: [number, number][] = [[0.64, 0.51], [0.45, 0.735], [0.27, 0.745], [0.27, 0.51]]; sh.draw(a.side, poly(g), "#101113", { rough: 0.3 }, 0.022); sh.draw(a.side, poly(g), "#0b0f14", GLASS);
      sh.draw(a.side, box(0.9, 0.345, 1.2, 0.41, 0.01), "#c3ced9", { rough: 0.12, glow: 1 }); sh.draw(a.side, box(-1.2, 0.34, -1, 0.52), "#c2150d", { rough: 0.15, glow: 1 });
      sh.draw(a.top, box(-9, -1, 9, 9), "#ffffff", { paint: 1, rough: 0.35 }); sh.draw(a.top, box(0.48, -1, 0.745, w * 0.86), "#0c1118", GLASS); sh.draw(a.top, line([[0.765, -1], [0.765, w * 0.9]]), "#17181a", TRIM, 0.03);
      for (let z = 0.2; z > -1; z -= 0.17) sh.draw(a.top, line([[z, -1], [z, w * 0.75]]), "#c9c9c9", { paint: 1, rough: 0.4 }, 0.012);
      face(sh, a.front, p); sh.draw(a.front, box(-1, 0.28, w * 0.55, 0.385, 0.02), "#0d0e10", TRIM); sh.draw(a.front, box(w * 0.6, 0.345, 1, 0.41, 0.01), "#c9d3de", { rough: 0.1, glow: 1 }); sh.draw(a.front, box(-1, 0.13, w * 0.9, 0.22, 0.02), "#1a1b1d", TRIM); PLATE(sh, a.front, 0.15);
      face(sh, a.back, p); sh.draw(a.back, line([[0, 0.14], [0, 0.82]]), SEAM, { paint: 1, rough: 0.6 }, 0.01); sh.draw(a.back, box(0.05, 0.53, w * 0.72, 0.74, 0.02), "#0b0f14", GLASS); sh.draw(a.back, box(w * 0.86, 0.34, 1, 0.52), "#c2150d", { rough: 0.15, glow: 1 }); sh.draw(a.back, box(-1, 0.1, 1, 0.16), "#1a1b1d", TRIM); PLATE(sh, a.back, 0.25);
    },
  },
  bus: {
    L: 4.5, W: 0.94, H: 1.16, s: 222, R: 0.18, zf: 1.35, zr: -1.15, sill: 0.13, tuck: 0.05, round: 0.1,
    top: [[2.25, 1.06], [2.2, 1.12], [2.05, 1.14], [-2.1, 1.14], [-2.21, 1.11], [-2.25, 1.05]], belt: [[2.25, 0.62], [-2.25, 0.62]],
    stations: [2.25, 2.235, 2.2, 2.05, 1.6, 1.55, 1.48, 1.42, 1.35, 1.28, 1.22, 1.15, 1.1, 0.5, -0.4, -0.9, -0.95, -1.02, -1.08, -1.15, -1.22, -1.28, -1.35, -1.4, -1.9, -2.1, -2.2, -2.25], far: [2.25, 2.2, 0.8, -0.8, -2.2, -2.25],
    paint: (sh, a, p) => {
      const w = p.W / 2, warm = { rough: 0.06, glow: 0.34 }; sides(sh, a.side, p, [], []);
      sh.draw(a.side, box(-9, 0.47, 9, 0.5), "#8f9297", { paint: 0.5, rough: 0.3 }); sh.draw(a.side, box(-2.12, 0.56, 2.3, 0.98, 0.02), "#0c0d0f", { rough: 0.2 });
      for (let z = -2.06; z < 2.1; z += 0.52) sh.draw(a.side, box(z, 0.585, Math.min(z + 0.49, 2.3), 0.955, 0.015), "#141b22", warm);
      for (const z of [1.72, 0.02]) { sh.draw(a.side, box(z, 0.14, z + 0.38, 0.97, 0.01), "#111214", { rough: 0.3 }); for (const k of [0, 1]) sh.draw(a.side, box(z + 0.02 + k * 0.18, 0.19, z + 0.18 + k * 0.18, 0.94, 0.01), "#161d25", warm); }
      sh.draw(a.side, box(-2.3, 0.3, -2.2, 0.5), "#c2150d", { rough: 0.15, glow: 1 });
      sh.draw(a.top, box(-9, -1, 9, 9), "#e9e9e6", { paint: 0.5, rough: 0.5 }); for (const z of [-1.3, 0.4]) { sh.draw(a.top, box(z, -1, z + 0.75, w * 0.62, 0.03), "#b9bbbb", { rough: 0.6 }); for (let k = 1; k < 6; k++) sh.draw(a.top, line([[z + k * 0.125, -1], [z + k * 0.125, w * 0.5]]), "#7f8284", TRIM, 0.02); }
      face(sh, a.front, p); sh.draw(a.front, box(-1, 0.46, w * 0.95, 1.07, 0.04), "#0c0d0f", { rough: 0.2 }); sh.draw(a.front, box(-1, 0.49, w * 0.9, 0.92, 0.04), "#131a21", { rough: 0.05, glow: 0.2 }); sh.draw(a.front, box(-1, 0.95, w * 0.66, 1.04, 0.01), "#2a1b07", { rough: 0.3 });
      for (let x = 0.02; x < w * 0.6; x += 0.05) sh.draw(a.front, box(x, 0.97, x + 0.032, 1.02, 0.004), "#ffab2e", { rough: 0.3, glow: 1 }); sh.draw(a.front, box(w * 0.66, 0.29, w * 0.94, 0.37, 0.03), "#c9d3de", { rough: 0.1, glow: 1 }); PLATE(sh, a.front, 0.2); sh.draw(a.front, line([[0.02, 0.5], [w * 0.55, 0.74]]), "#0a0a0b", TRIM, 0.012);
      face(sh, a.back, p); sh.draw(a.back, box(-1, 0.68, w * 0.8, 0.98, 0.03), "#131a21", warm); sh.draw(a.back, box(w * 0.8, 0.3, w * 0.94, 0.56, 0.01), "#c2150d", { rough: 0.15, glow: 1 }); for (let k = 0; k < 6; k++) sh.draw(a.back, line([[-1, 0.34 + k * 0.045], [w * 0.55, 0.34 + k * 0.045]]), "#26282b", TRIM, 0.016); PLATE(sh, a.back, 0.2);
    },
  },
};

function carShape(p: CarPlan, a: { side: Area; top: Area; front: Area; back: Area }, near: boolean) {
  const o = new Shape().drawn(), topAt = along(p.top), beltAt = along(p.belt), half = p.L / 2;
  const cut = (z: number) => { if (!near) return p.sill; let y = p.sill; for (const c of [p.zf, p.zr]) { const d = Math.abs(z - c), r = p.R * 1.19; if (d < r) y = Math.max(y, p.R + Math.sqrt(r * r - d * d)); } return y; };
  const stations = near ? p.stations : p.far, rows = stations.map((z) => {
    const e = Math.max(0, (Math.abs(z) - half + p.round) / p.round), w = (p.W / 2) * (1 - 0.2 * e ** 2.6), y0 = cut(z), belt = Math.max(y0 + 0.01, beltAt(z)), top = Math.max(belt + 0.004, topAt(z)), glass = Math.min(1, (top - belt) / (p.H * 0.28)), x = w * (0.945 - p.tuck * glass), up = (t: number) => p.sill + (belt - p.sill) * t;
    const low: P3[] = near ? [[w * 0.94, y0, z], [w * (y0 > p.sill + 0.02 ? 1.005 : 0.985), Math.max(y0 + 0.004, up(0.3)), z], [w, Math.max(y0 + 0.006, up(0.68)), z], [w * 0.965, belt, z]] : [[w * 0.96, y0, z], [w, up(0.6), z], [w * 0.965, belt, z]];
    return { side: [...low, [x, top - 0.02 * glass - 0.006, z] as P3], top: (near ? [[x, top - 0.02 * glass - 0.006, z], [x * 0.86, top - 0.004, z], [x * 0.45, top + 0.003, z], [0, top + 0.005, z]] : [[x, top - 0.02 * glass - 0.006, z], [0, top + 0.005, z]]) as P3[] };
  });
  for (const m of [1, -1]) {
    const M = (q: P3): P3 => [q[0] * m, q[1], q[2]];
    o.skin(rows.map((r) => r.side.map(M)), (q) => uvOf(a.side, q[2], q[1]), m < 0); o.skin(rows.map((r) => r.top.map(M)), (q) => uvOf(a.top, q[2], Math.abs(q[0])), m < 0);
    // nose and tail, a little rounded
    for (const [r, ar, s] of [[rows[0], a.front, 1], [rows[rows.length - 1], a.back, -1]] as const) {
      const edge = [...r.side.slice(0, -1), ...r.top.slice(0, -1)].map(M), z = s * (half + 0.02), y1 = r.top[r.top.length - 1][1], mid = edge.map((q) => [0, Math.min(q[1], y1), z] as P3); edge.push([0, y1, s * half]); mid.push([0, y1, s * half]);
      o.skin([edge, mid], (q) => uvOf(ar, Math.abs(q[0]), q[1]), m * s < 0);
    }
  }
  const disc0 = (x: number, z: number, r: number, n: number, m: number) => { const at = (i: number): P3 => { const t = (i / n) * 6.28319; return [x * m, p.R + Math.sin(t) * r, z + Math.cos(t) * r]; }; const uv = (q: P3) => uvOf(a.side, (z > 0 ? p.zf : p.zr) + (q[2] - z) * 0.97, p.R + (q[1] - p.R) * 0.97); for (let i = 0; i < n; i++) { const q: P3[] = [[x * m, p.R, z], at(i), at(i + 1)]; o.tri(q[0], q[1], q[2], q.map(uv)); } };
  for (const z of [p.zf, p.zr]) for (const m of [1, -1]) {
    const x = p.W / 2 - 0.012, n = near ? 18 : 7; o.drawn(); disc0(near ? x - 0.02 : x + 0.014, z, p.R * (near ? 0.74 : 1), n, m);
    o.look({ tone: "#111112", rough: 0.9 });
    const ring = (x0: number, r: number) => Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * 6.28319; return [x0 * m, p.R + Math.sin(t) * r, z + Math.cos(t) * r] as P3; });
    if (near) { o.skin([ring(x - 0.02, p.R * 0.74), ring(x + 0.004, p.R * 0.78), ring(x + 0.002, p.R * 0.95), ring(x - 0.012, p.R), ring(x - 0.1, p.R)], undefined, m < 0); o.look({ tone: "#050506", rough: 1 }); o.skin([ring(x - 0.0, p.R * 1.2), ring(x - 0.13, p.R * 1.2)]); o.skin([ring(x - 0.13, p.R * 1.2), ring(x - 0.13, 0.001)]); }
  }
  o.look({ tone: "#08090a", rough: 1 }); { const x = p.W * (near ? 0.38 : 0.47), y = near ? p.sill : p.R * 0.6; o.quad([-x, y, half - 0.03], [x, y, half - 0.03], [x, y, -half + 0.03], [-x, y, -half + 0.03]); if (!near) for (const z of [p.zf, p.zr]) o.quad([-x, 0.01, z], [x, 0.01, z], [x, p.sill + 0.05, z], [-x, p.sill + 0.05, z]); }
  if (near) { // mirrors, wipers and an aerial
    const z = p === PLANS.bus ? 2.2 : p.screenZ ?? 0.3, y = p === PLANS.bus ? 0.95 : beltAt(z) + 0.035;
    for (const m of [1, -1]) { o.look({ tone: "#ffffff", paint: p === PLANS.bus ? 0 : 1, rough: 0.3 }); const x = (p.W / 2) * 0.93; const from = o.pos.length; o.block([[z + 0.03, 0.0], [z + 0.012, 0.034], [z - 0.018, 0.034], [z - 0.02, 0]], y - 0.018, y + 0.026, (a1, b1) => [a1, b1 * 0.9]); for (let i = from; i < o.pos.length; i += 3) o.pos[i] += m * (x + 0.045); }
  }
  return o.build(0.7);
}
PLANS.van.screenZ = 0.56;

// ---------- boats (length 1, water at y = 0, bow towards +z) ----------
type Section = { b: number; deck: number };
function hull(o: Shape, near: boolean, { beam, deck, bow, stern, full, flare }: { beam: number; deck: number; bow: number; stern: number; full: number; flare: number }, stripe: string) {
  const n = near ? 20 : 8, at = (t: number): Section => { const u = Math.max(0, (t - (1 - full)) / full); return { b: (beam / 2) * Math.pow(Math.max(0, 1 - Math.pow(u, 2.1)), 0.9) * (t < 0.35 ? stern + (1 - stern) * Math.sin((t / 0.35) * 1.5708) : 1), deck: deck + bow * Math.pow(Math.max(0, t - 0.35) / 0.65, 2) + 0.006 * (1 - t) }; };
  const lines = Array.from({ length: n + 1 }, (_, i) => { const t = near ? 1 - Math.pow(1 - i / n, 1.35) : 1 - Math.pow(1 - i / n, 1.5), s = at(t), rake = (y: number) => (t > 0.5 ? (t - 0.5) * 2 : 0) ** 3 * (y - s.deck) * 0.75, pt = (k: number, y: number): P3 => [s.b * k, y, t - 0.5 + rake(y)]; return { s, pts: [pt(1 - flare * 2.6, -0.035), pt(1 - flare * 1.5, 0.002), pt(1 - flare * 1.3, 0.014), pt(1 - flare * 0.5, s.deck * 0.62), pt(1, s.deck)], t }; });
  for (const m of [1, -1]) {
    const M = (p: P3): P3 => [p[0] * m, p[1], p[2]], skin = (a: number, b: number) => o.skin(lines.map((l) => l.pts.slice(a, b + 1).map(M)), undefined, m < 0);
    o.look({ tone: stripe, rough: 0.35 }); skin(0, 2); o.look({ tone: "#ffffff", paint: 1, rough: 0.16 }); skin(2, 4);
    o.look({ tone: "#e4e2da", rough: 0.55 }); o.skin(lines.map((l) => [M(l.pts[4]), [0, l.s.deck + 0.008 * Math.min(1, l.s.b * 12), l.pts[4][2]]] as P3[]), undefined, m < 0);
    const e = lines[0]; o.look({ tone: "#ffffff", paint: 1, rough: 0.16 }); o.skin([e.pts.map(M), e.pts.map((p) => [0, p[1], p[2] - 0.004] as P3)], undefined, m < 0);
    if (near) { o.look({ tone: "#7a5a3a", rough: 0.5 }); o.skin(lines.map((l) => { const q = M(l.pts[4]); return [q, [q[0], q[1] + 0.007, q[2]]] as P3[]; })); } // toe rail
  }
  return { deckAt: (z: number) => at(z + 0.5).deck, wide: (z: number) => at(z + 0.5).b };
}
function rails(o: Shape, h: ReturnType<typeof hull>, z0: number, z1: number, n: number, high: number, r: number) {
  o.look({ tone: "#d9dde0", rough: 0.25 }); for (const m of [1, -1]) { let was: P3 | null = null; for (let i = 0; i <= n; i++) { const z = z0 + ((z1 - z0) * i) / n, f: P3 = [m * h.wide(z) * 0.95, h.deckAt(z), z], t: P3 = [f[0], f[1] + high, z]; o.rod(f, t, r, r, 3); if (was) { o.rod(was, t, r * 0.8, r * 0.8, 3); if (high > 0.03) o.rod([was[0], was[1] - high * 0.5, was[2]], [t[0], t[1] - high * 0.5, z], r * 0.5, r * 0.5, 3); } was = t; } }
}
const SAIL: { area: Area | null } = { area: null };

function sailing(near: boolean, up: boolean) {
  const o = new Shape(), h = hull(o, near, { beam: 0.3, deck: 0.078, bow: 0.03, stern: 0.74, full: 0.66, flare: 0.09 }, up ? "#7c2622" : "#1c2f4a"), mastZ = 0.1, mastH = 1.3, d = h.deckAt(0);
  // cabin with long dark windows, hood over the hatch, teak cockpit
  const cabin: [number, number][] = near ? [[0.25, 0.012], [0.235, 0.045], [0.17, 0.073], [0.05, 0.09], [-0.12, 0.094], [-0.125, 0]] : [[0.25, 0.02], [0.17, 0.073], [-0.12, 0.094]];
  o.look({ tone: "#efeee8", rough: 0.35 }); o.block(cabin, d - 0.004, d + 0.014, (z, x) => [z, x * 0.98], false); o.look({ tone: "#0d1319", rough: 0.07, glow: 0.3 }); o.block(cabin.map(([z, x]) => [z, x * 0.98]), d + 0.014, d + 0.03, (z, x) => [z - (z > 0.2 ? 0.02 : 0), x * 0.93], false); o.look({ tone: "#f1f0ea", rough: 0.35 }); o.block(cabin.map(([z, x]) => [z - (z > 0.2 ? 0.02 : 0), x * 0.93]), d + 0.03, d + 0.042, (z, x) => [z - (z > 0.2 ? 0.02 : 0), x * 0.84], true, 0.006);
  o.look({ tone: up ? "#22395c" : "#2b3038", rough: 0.9 }); o.block([[-0.1, 0.07], [-0.16, 0.085], [-0.19, 0.085]], d + 0.02, d + 0.088, (z, x) => [z < -0.15 ? z : z - 0.045, x * 0.85]);
  o.look({ tone: "#9b7447", rough: 0.7 }); { const y = d + 0.011; o.quad([-0.07, y, -0.2], [0.07, y, -0.2], [0.066, y, -0.47], [-0.066, y, -0.47]); } o.look({ tone: "#eceae3", rough: 0.4 }); for (const m of [1, -1]) o.skin([[[m * 0.07, d + 0.004, -0.18], [m * 0.066, d + 0.002, -0.46]], [[m * 0.074, d + 0.032, -0.18], [m * 0.07, d + 0.022, -0.46]], [[m * 0.088, d + 0.03, -0.18], [m * 0.082, d + 0.02, -0.46]], [[m * 0.1, d + 0.002, -0.18], [m * 0.092, d, -0.46]]]);
  // mast and boom
  const top = d + mastH, swing = up ? 0.3 : 0, boomL = 0.42, by = d + 0.135, B = (t: number, y = by): P3 => [Math.sin(swing) * boomL * t, y, mastZ - Math.cos(swing) * boomL * t];
  o.look({ tone: "#cdd1d5", rough: 0.3 }); o.rod([0, d, mastZ], [0, top, mastZ - 0.012], 0.0075, 0.005, near ? 8 : 4); o.rod(B(0), B(1), 0.0065, 0.005, near ? 6 : 3);
  if (near) {
    for (const y of [0.45, 0.85]) { const s = 0.075 * (1.15 - y * 0.35); o.rod([-s, d + mastH * y, mastZ - 0.02], [s, d + mastH * y, mastZ - 0.02], 0.0028, 0.0028, 4); }
    o.look({ tone: "#8f979e", rough: 0.35 }); const r = 0.0013, w = h.wide(mastZ) * 0.93; for (const m of [1, -1]) { o.rod([m * w, d, mastZ - 0.02], [m * 0.075, d + mastH * 0.45, mastZ - 0.02], r, r, 3); o.rod([m * 0.075, d + mastH * 0.45, mastZ - 0.02], [0, top - 0.02, mastZ - 0.01], r, r, 3); o.rod([m * w * 0.9, d, mastZ + 0.01], [0, d + mastH * 0.45, mastZ], r, r, 3); }
    o.rod([0, h.deckAt(-0.49), -0.49], [0, top, mastZ - 0.015], r, r, 3); o.rod([0, h.deckAt(0.47), 0.475], [0, d + mastH * 0.93, mastZ], r, r, 3); o.rod(B(0.9), [0, d + 0.02, -0.24], r, r, 3);
    rails(o, h, -0.46, 0.42, 9, 0.045, 0.0014);
    o.look({ tone: "#22262b", rough: 0.4 }); { let was: P3 | null = null; for (let i = 0; i <= 14; i++) { const t = (i / 14) * 6.283, p: P3 = [Math.cos(t) * 0.042, d + 0.055 + Math.sin(t) * 0.042, -0.38]; if (was) o.rod(was, p, 0.002, 0.002, 3); was = p; } o.rod([0, d, -0.37], [0, d + 0.055, -0.38], 0.006, 0.004, 5); }
  }
  const A = SAIL.area!;
  if (up) {
    const nu = near ? 9 : 4, nv = near ? 16 : 6, grid = (f: (u: number, v: number) => P3, u0: number) => { const L = Array.from({ length: nv + 1 }, (_, j) => Array.from({ length: nu + 1 }, (_, i) => f(i / nu, j / nv))); o.drawn(1); o.skin(L, (_p, j, i) => uvOf(A, u0 + (i / nu) * 0.48, j / nv)); };
    // mainsail: bellies out to one side, twists open towards the top, its back edge curves outwards
    grid((u, v) => { const y = by + 0.012 + v * (top - by - 0.03), chord = boomL * 0.97 * Math.pow(1 - v, 0.86) + 0.012 + 0.05 * Math.sin(v * 3.14), ang = swing + v * 0.22, belly = chord * 0.13 * Math.sin(Math.PI * Math.pow(u, 0.8)); return [Math.sin(ang) * chord * u + Math.cos(ang) * belly, y, mastZ - 0.008 - Math.cos(ang) * chord * u + Math.sin(ang) * belly]; }, 0);
    // headsail, set on the wire from the bow
    const f0: P3 = [0, h.deckAt(0.46) + 0.02, 0.468], f1: P3 = [0, d + mastH * 0.9, mastZ + 0.01];
    grid((u, v) => { const lz = f0[2] + (f1[2] - f0[2]) * v, y = f0[1] + (f1[1] - f0[1]) * v + 0.05 * u * (1 - v), chord = (0.44 * (1 - v) + 0.004) * (1 - 0.06 * Math.sin(v * 3.14)), ang = 0.3 + v * 0.24, belly = chord * 0.15 * Math.sin(Math.PI * Math.pow(u, 0.75)); return [Math.sin(ang) * chord * u + Math.cos(ang) * belly, y, lz - Math.cos(ang) * chord * u + Math.sin(ang) * belly]; }, 0.5);
  } else {
    // sails stowed: one under a cover on the boom, one rolled up on its wire
    o.look({ tone: "#27415f", rough: 0.95 }); const n = near ? 8 : 4, k = near ? 8 : 5, rows = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, r = 0.03 * (1 - t * 0.55) * (t === 0 || t === 1 ? 0.25 : 1), c = B(t * 0.98 + 0.01, by + 0.022); return Array.from({ length: k + 1 }, (_, j) => { const a = (j / k) * 6.28319; return [c[0] + Math.cos(a) * r * 0.62, c[1] + Math.sin(a) * r, c[2]] as P3; }); }); o.skin(rows);
    o.look({ tone: "#e8e5db", rough: 0.85 }); o.rod([0, h.deckAt(0.46) + 0.03, 0.465], [0, d + mastH * 0.88, mastZ + 0.02], 0.0055, 0.004, near ? 7 : 4);
    if (near) { o.look({ tone: "#e9ecef", rough: 0.5 }); for (const m of [1, -1]) for (const z of [-0.25, 0, 0.2]) { const x = m * (h.wide(z) + 0.012); o.rod([x, 0.02, z], [x, 0.066, z], 0.011, 0.011, 7); } }
  }
  return o.build(0.6);
}

function motorYacht(near: boolean) {
  const o = new Shape(), h = hull(o, near, { beam: 0.25, deck: 0.088, bow: 0.035, stern: 0.94, full: 0.56, flare: 0.1 }, "#1b2735"), d = h.deckAt(-0.1);
  const r = near ? 1 : 0, glass: Look = { tone: "#0a0f15", rough: 0.05, glow: 0.34 }, white: Look = { tone: "#f5f5f2", rough: 0.2 };
  // windows in the hull
  o.look(glass); for (const m of [1, -1]) for (const [a, b] of r ? [[-0.2, -0.1], [-0.07, 0.03], [0.06, 0.13]] : [[-0.2, 0.13]]) { const q = (z: number, y: number): P3 => [m * (h.wide(z) * (1 - 0.1 * 0.5 * (y < 0.06 ? 1.15 : 0.9)) + 0.0025), y, z]; o.quad(q(a, 0.046), q(b, 0.05), q(b - 0.01, 0.066), q(a, 0.064)); }
  /** one storey: white foot, dark wraparound glass leaning in, white roof that reaches past it */
  const storey = (plan: [number, number][], y: number, foot: number, pane: number, lean: number, roofFrom: number, roofTo: number, over: number) => {
    const z0 = plan[0][0], front = (z: number) => Math.max(0, (z - z0 + 0.16) / 0.16), L = (k: number) => (z: number, x: number): [number, number] => [z - front(z) * lean * k, x * (1 - 0.1 * k)];
    o.look(white); o.block(plan, y, y + foot, L(foot / (foot + pane)), false); o.look(glass); const p2 = plan.map(([z, x]) => L(foot / (foot + pane))(z, x)) as [number, number][]; o.block(p2, y + foot, y + foot + pane, (z, x) => [z - front(z + lean * (foot / (foot + pane))) * lean * (pane / (foot + pane)), x * 0.93], false);
    const w = Math.max(...plan.map((e) => e[1])), rf: [number, number][] = near ? [[roofFrom, 0.006], [roofFrom - 0.02, w * 0.5], [roofFrom - 0.07, w * 0.84], [roofFrom - 0.14, w * over], [roofTo + 0.02, w * over], [roofTo, w * over * 0.92]] : [[roofFrom, w * 0.3], [roofFrom - 0.12, w * over], [roofTo, w * over]];
    o.look(white); o.block(rf, y + foot + pane, y + foot + pane + 0.008, (z, x) => [z, x]); o.look({ tone: "#c9cac8", rough: 0.6 }); o.block(rf, y + foot + pane, y + foot + pane + 0.0005, (z, x) => [z, x]);
    if (near) { o.look(white); for (const m of [1, -1]) for (const t of [0.3, 0.55, 0.78]) { const z = z0 - 0.16 + (plan[plan.length - 1][0] - z0 + 0.16) * t; o.rod([m * w * 0.965, y + foot - 0.002, z + 0.012], [m * w * 0.91, y + foot + pane, z - 0.004], 0.0042, 0.0042, 4); } }
    return y + foot + pane + 0.008;
  };
  const plan = (z0: number, z1: number, w: number): [number, number][] => (near ? [[z0, 0.004], [z0 - 0.012, w * 0.36], [z0 - 0.04, w * 0.68], [z0 - 0.09, w * 0.92], [z0 - 0.16, w], [z1, w], [z1 - 0.001, 0.0]] : [[z0, w * 0.3], [z0 - 0.07, w * 0.85], [z0 - 0.16, w], [z1, w]]);
  const y1 = storey(plan(0.2, -0.26, 0.094), d - 0.002, 0.014, 0.036, 0.1, 0.1, -0.4, 1.06), y2 = storey(plan(0.05, -0.18, 0.066), y1, 0.01, 0.027, 0.06, 0.0, -0.27, 1.12);
  // sun deck forward, teak aft, swimming platform, mast with radar
  o.look({ tone: "#a27c4f", rough: 0.7 }); o.quad([-0.1, d + 0.011, -0.27], [0.1, d + 0.011, -0.27], [0.1, d + 0.011, -0.48], [-0.1, d + 0.011, -0.48]); o.block([[-0.49, 0.1], [-0.545, 0.085]], 0.016, 0.022, (z, x) => [z, x]);
  if (near) o.look({ tone: "#e9e2d3", rough: 0.9 }).block([[0.3, 0.03], [0.22, 0.05]], h.deckAt(0.26) + 0.006, h.deckAt(0.26) + 0.018, (z, x) => [z, x * 0.95]); if (near) o.block([[-0.42, 0.075], [-0.465, 0.075]], d + 0.01, d + 0.024, (z, x) => [z, x * 0.97]);
  o.look(white); o.block([[-0.12, 0.012], [-0.16, 0.012]], y2, y2 + 0.045, (z) => [z - 0.02, 0.006], near); if (near) o.block([[-0.13, 0.03], [-0.15, 0.03]], y2 + 0.03, y2 + 0.036, (z, x) => [z, x]);
  if (near) { o.rod([0, y2 + 0.04, -0.16], [0, y2 + 0.12, -0.175], 0.0018, 0.001, 4); rails(o, h, 0.0, 0.47, 7, 0.034, 0.0015); o.look({ tone: "#dfe3e6", rough: 0.2 }); for (const m of [1, -1]) o.rod([m * 0.096, d + 0.01, -0.39], [m * 0.096, y1 - 0.008, -0.385], 0.003, 0.003, 5); }
  return o.build(0.6);
}

// ---------- all of it together ----------
export type Craft = "sedan" | "suv" | "van" | "bus" | "sailing" | "moored" | "yacht";
/** every shape that shares one picture: a light one for far off and a fuller one for close by */
export interface Kit<K extends string = Craft> { far: Record<K, THREE.BufferGeometry>; near: Record<K, THREE.BufferGeometry>; colour: THREE.Texture; surface: THREE.Texture }
export const pictures = (sh: Sheet) => { const tex = (c: HTMLCanvasElement, srgb: boolean) => { const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }; return { colour: tex(sh.colour, true), surface: tex(sh.surface, false) }; };
let kit: Kit | null = null;
export function makeKit(): Kit {
  if (kit) return kit;
  const sh = new Sheet(), far = {} as Kit["far"], near = {} as Kit["near"];
  for (const [name, p] of Object.entries(PLANS) as [keyof typeof PLANS, CarPlan][]) {
    const a = { side: sh.area(p.L + 0.06, p.H + 0.02, p.s, -p.L / 2 - 0.03), top: sh.area(p.L + 0.06, p.W / 2 + 0.01, p.s, -p.L / 2 - 0.03), front: sh.area(p.W / 2 + 0.01, p.H + 0.02, p.s), back: sh.area(p.W / 2 + 0.01, p.H + 0.02, p.s) };
    p.paint(sh, a, p); far[name] = carShape(p, a, false); near[name] = carShape(p, a, true);
  }
  // sailcloth: panels sewn together, battens, a strengthened foot and corners
  const A = (SAIL.area = sh.area(0.98, 1, 380)); sh.draw(A, box(-1, -1, 2, 2), "#f4f1e8", { rough: 0.75 });
  for (const u of [0, 0.5]) {
    for (let v = 0.06; v < 1; v += 0.085) { sh.draw(A, line([[u, v + 0.012], [u + 0.48, v]]), "#e2ddd0", { rough: 0.75 }, 0.003); sh.draw(A, line([[u, v + 0.02], [u + 0.48, v + 0.008]]), "#f8f6ee", { rough: 0.75 }, 0.003); }
    if (!u) for (const v of [0.24, 0.42, 0.6, 0.78]) sh.draw(A, line([[u + (v > 0.7 ? 0.02 : 0.16), v + 0.01], [u + 0.48, v]]), "#cbc6b8", { rough: 0.6 }, 0.0045);
    sh.draw(A, line([[u + 0.474, 0], [u + 0.474, 1]]), u ? "#31486b" : "#c9c4b6", { rough: 0.8 }, u ? 0.022 : 0.01); sh.draw(A, line([[u, 0.005], [u + 0.48, 0.005]]), "#c9c4b6", { rough: 0.8 }, 0.02);
    for (const c of [[u, 0], [u + 0.48, 0], [u, 1]]) sh.draw(A, disc(c[0], c[1], 0.07), "#e9e4d7", { rough: 0.8 });
  }
  far.sailing = sailing(false, true); near.sailing = sailing(true, true); far.moored = sailing(false, false); near.moored = sailing(true, false); far.yacht = motorYacht(false); near.yacht = motorYacht(true);
  return (kit = { far, near, ...pictures(sh) });
}

export function material(w: World, k: Pick<Kit, "colour" | "surface">) {
  const m = new THREE.MeshStandardMaterial({ map: k.colour, side: THREE.DoubleSide, envMapIntensity: 1.25 });
  m.userData.shiny = true;
  const key = new THREE.Color(w.P.keyCol).multiplyScalar(w.P.key * 0.16);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uSurface: { value: k.surface }, uLamps: { value: w.mode === "day" ? 0.12 : w.mode === "evening" ? 3.2 : 4.5 }, uRooms: { value: w.P.lit * 0.5 }, uKey: { value: key }, uSun: { value: w.keyDir.clone() } });
    sh.vertexShader = "attribute vec3 aTone;\nattribute vec4 aSurf;\nvarying vec3 vTone;\nvarying vec4 vSurf;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vTone = aTone; vSurf = aSurf;");
    sh.fragmentShader = "uniform sampler2D uSurface;\nuniform float uLamps, uRooms;\nuniform vec3 uKey, uSun;\nvarying vec3 vTone;\nvarying vec4 vSurf;\n" + sh.fragmentShader
      .replace("#include <map_fragment>", "vec4 drawn = texture2D(map, vMapUv); vec3 how = texture2D(uSurface, vMapUv).rgb * vSurf.xyz; vec3 tone = drawn.rgb * vTone; diffuseColor.rgb *= tone;")
      .replace("#include <color_fragment>", "diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, how.y);")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = max(0.05, how.x);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = how.y * 0.2; { float glass = (1.0 - smoothstep(0.07, 0.11, how.x)) * (1.0 - how.y); metalnessFactor = mix(metalnessFactor, 0.75, glass); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.18, 0.21), glass); } // dark glass shows the sky")
      // lamps shine in their own colour (0.6 to 0.75: a surface in strong floodlight); a little glow means a lit room behind glass
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += how.z > 0.6 ? tone * uLamps * (how.z < 0.75 ? 0.2 : 1.0) * (tone.g < tone.r * 0.3 ? 0.4 : 1.0) : vec3(1.0, 0.68, 0.36) * how.z * uRooms;")
      // sailcloth: the sun behind it shines through
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n reflectedLight.directDiffuse += vSurf.w * uKey * max(0.0, -dot(normal, normalize((viewMatrix * vec4(uSun, 0.0)).xyz))) * diffuseColor.rgb;");
  };
  return m;
}

/** many things of a few kinds. Each frame: begin(eye), put(…) for every one, end() */
export class Crowd<K extends string = Craft> {
  private sets = new Map<K, { far: THREE.InstancedMesh; near: THREE.InstancedMesh; f: number; n: number }>();
  private eye = new THREE.Vector3(); private reach: number;
  constructor(w: World, k: Kit<K>, counts: Partial<Record<K, number>>, most: number, reach: number, each: (m: THREE.InstancedMesh) => void = () => {}) {
    const mat = material(w, k); this.reach = reach;
    for (const [name, count] of Object.entries(counts) as [K, number][]) {
      if (!count) continue;
      const make = (g: THREE.BufferGeometry, n: number, label: string) => { const im = new THREE.InstancedMesh(g, mat, n); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.count = 0; im.frustumCulled = false; im.receiveShadow = true; im.userData.dynamic = true; im.name = `${label} ${name}`; each(im); w.scene.add(im); return im; };
      this.sets.set(name, { far: make(k.far[name], count, "far"), near: make(k.near[name], Math.min(most, count), "near"), f: 0, n: 0 });
    }
  }
  begin(eye: THREE.Vector3) { this.eye.copy(eye); for (const s of this.sets.values()) s.f = s.n = 0; }
  put(kind: K, at: THREE.Vector3, m: THREE.Matrix4, colour: THREE.Color) {
    const s = this.sets.get(kind)!, near = s.n < s.near.instanceMatrix.count && at.distanceToSquared(this.eye) < this.reach ** 2, im = near ? s.near : s.far, i = near ? s.n++ : s.f++;
    im.setMatrixAt(i, m); im.setColorAt(i, colour);
  }
  end() { for (const s of this.sets.values()) for (const [im, n] of [[s.near, s.n], [s.far, s.f]] as const) { im.count = n; im.visible = n > 0; if (n) { im.instanceMatrix.needsUpdate = true; im.instanceColor!.needsUpdate = true; } } }
}
