// The shapes buildings are made of, as outlines seen from above. Every form is a list of tiers: an outline that is
// pulled up from one height to the next, and may shrink, turn or end in a slope on the way (Batch.prism draws them).
import type { StyleName } from "./facade";

/** corners round the middle, in the order the walls run: anticlockwise seen from above */
export type Outline = [number, number][];

export const box = (w: number, d: number, ox = 0, oz = 0): Outline => [[ox - w / 2, oz + d / 2], [ox + w / 2, oz + d / 2], [ox + w / 2, oz - d / 2], [ox - w / 2, oz - d / 2]];
/** a rectangle with its corners rounded off (or, with one step, cut off) */
export function rounded(w: number, d: number, r: number, steps: number): Outline {
  const out: Outline = [], x = w / 2 - r, z = d / 2 - r;
  for (const [cx, cz, a0] of [[-x, z, Math.PI], [x, z, Math.PI * 1.5], [x, -z, 0], [-x, -z, Math.PI / 2]]) for (let i = 0; i <= steps; i++) {
    const a = a0 + (i / steps) * (Math.PI / 2);
    out.push([cx + Math.cos(a) * r, cz - Math.sin(a) * r]);
  }
  return out;
}
export const oval = (w: number, d: number, sides: number): Outline => Array.from({ length: sides }, (_, i) => { const a = (i / sides) * Math.PI * 2; return [(Math.cos(a) * w) / 2, (-Math.sin(a) * d) / 2]; });

export interface Tier {
  outline: Outline;
  /** from and to, in metres above the pavement */
  y0: number; y1: number;
  style: StyleName;
  /** size and turn at the top compared with the bottom */
  scale?: number; turn?: number; turn0?: number; scale0?: number;
  /** the roof rises this much from one side to the other */
  slope?: number;
  /** which of the building's two wall colours it wears */
  second?: boolean;
  /** planted roof */
  garden?: boolean;
  /** no roof edge: another tier follows without a step */
  plain?: boolean;
}

/** eight kinds of tower: a podium of shops, and very different things standing on it. low = fewer corners for weak cards */
export const TOWER_KINDS = 8;
export function tower(kind: number, w: number, d: number, h: number, r: number, low: boolean): Tier[] {
  const base = Math.min(9, h * 0.15), W = w * 0.84, D = d * 0.84, out: Tier[] = [{ outline: box(w, d), y0: 0, y1: base, style: "ribbon", second: true, garden: true }];
  const S = Math.min(W, D), rise = h - base;
  if (kind === 4 && Math.max(W, D) * 0.5 < h / 9) kind = 7; // two slabs this thin would look like sheets of paper
  switch (kind) {
    case 0: // stone tower that steps back three times
      out.push({ outline: box(W, D), y0: base, y1: base + rise * 0.55, style: "fins", second: true });
      out.push({ outline: box(W * 0.8, D * 0.8), y0: base + rise * 0.55, y1: base + rise * 0.8, style: "fins", second: true });
      out.push({ outline: box(W * 0.58, D * 0.58), y0: base + rise * 0.8, y1: h, style: "fins", second: true });
      break;
    case 1: // glass with soft corners
      out.push({ outline: rounded(W, D, S * 0.32, low ? 3 : 5), y0: base, y1: h, style: "glass" });
      break;
    case 2: { // turns as it rises
      const n = low ? 9 : 16, all = 0.95 + r * 0.5, o = rounded(S * 1.02, S * 1.02, S * 0.16, 1), at = (k: number) => 1 - 0.2 * k;
      for (let i = 0; i < n; i++) out.push({ outline: o, y0: base + (rise * i) / n, y1: base + (rise * (i + 1)) / n, style: "glass", turn0: (all * i) / n, turn: (all * (i + 1)) / n, scale0: at(i / n), scale: at((i + 1) / n), plain: i < n - 1 });
      break;
    }
    case 3: // eight sides, drawn in towards a sloping crown
      out.push({ outline: rounded(W, D, S * 0.27, 1), y0: base, y1: h, style: "glass", scale: 0.66, slope: rise * 0.09 });
      break;
    case 4: { // two slabs side by side, one taller
      const flat = W > D, a = (flat ? W : D) * 0.5, off = (flat ? W : D) * 0.27;
      const slab = (s: number): Outline => (flat ? box(a, D, s * off, s * D * 0.05) : box(W, a, s * W * 0.05, s * off));
      out.push({ outline: slab(-1), y0: base, y1: h, style: "fins", second: true });
      out.push({ outline: slab(1), y0: base, y1: base + rise * 0.76, style: "glass" });
      break;
    }
    case 5: { // boxes stacked a little out of line
      const n = 4;
      for (let i = 0; i < n; i++) { const s = 1 - i * 0.07, o = (i % 2 ? 1 : -1) * 0.055; out.push({ outline: box(W * s, D * s, W * o, -D * o), y0: base + (rise * i) / n, y1: base + (rise * (i + 1)) / n, style: i % 2 ? "ribbon" : "glass", second: i % 2 === 1, garden: true }); }
      break;
    }
    case 6: // a sharp sloping top
      out.push({ outline: box(W, D * 0.94), y0: base, y1: h, style: "glass", slope: Math.min(16, rise * 0.17) });
      break;
    default: // round
      out.push({ outline: oval(W * 1.06, D * 1.06, low ? 14 : 24), y0: base, y1: h - Math.min(7, rise * 0.1), style: "ribbon", second: true });
      out.push({ outline: oval(W * 0.78, D * 0.78, low ? 10 : 18), y0: h - Math.min(7, rise * 0.1), y1: h, style: "glass" });
  }
  return out;
}

/** offices and flats of 5 to 12 floors; fx, fz = the side the street is on */
export const MID_KINDS = 7;
export function midrise(kind: number, w: number, d: number, h: number, fx: number, fz: number, low: boolean): Tier[] {
  const S = Math.min(w, d), along = fz !== 0;
  switch (kind) {
    case 0: // round-cornered offices
      return [{ outline: rounded(w, d, S * 0.24, low ? 2 : 4), y0: 0, y1: h, style: "ribbon" }];
    case 1: { // terraces, each floor group stepping back from the street and planted
      const n = 3;
      return Array.from({ length: n }, (_, i) => { const back = i * 0.2; return { outline: along ? box(w, d * (1 - back), 0, (-fz * d * back) / 2) : box(w * (1 - back), d, (-fx * w * back) / 2, 0), y0: i ? h * (0.46 + 0.27 * (i - 1)) : 0, y1: h * (0.46 + 0.27 * i), style: "flats" as const, garden: i < n - 1 }; });
    }
    case 2: // a low wing and a taller one at the corner
      return [
        { outline: along ? box(w * 0.56, d, w * 0.22, 0) : box(w, d * 0.56, 0, d * 0.22), y0: 0, y1: h * 0.6, style: "punched", garden: true },
        { outline: along ? box(w * 0.44, d, -w * 0.28, 0) : box(w, d * 0.44, 0, -d * 0.28), y0: 0, y1: h, style: "fins", second: true },
      ];
    case 3: // flats with balconies along every floor
      return [{ outline: box(w, d), y0: 0, y1: h, style: "flats" }, { outline: box(w * 0.5, d * 0.5), y0: h, y1: h + 2.6, style: "blank", second: true, plain: true }];
    case 4: // a glass box on a solid ground floor
      return [{ outline: box(w * 0.9, d * 0.9), y0: 0, y1: 4.6, style: "ribbon", second: true, plain: true }, { outline: box(w, d), y0: 4.6, y1: h, style: "glass" }];
    case 5: // brick with a set-back top floor
      return [{ outline: box(w, d), y0: 0, y1: h - 3.6, style: "punched", garden: true }, { outline: box(w * 0.76, d * 0.76), y0: h - 3.6, y1: h, style: "glass" }];
    default: // tall narrow piers
      return [{ outline: box(w, d), y0: 0, y1: h, style: "fins", second: true }];
  }
}
