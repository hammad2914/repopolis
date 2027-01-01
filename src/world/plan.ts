// The plan of a city, before anything is drawn: how many blocks, what stands on each, and the shape of it all.
//
// The streets are worked out on a flat sheet first (x across, z from the hills down to the sea) and the sheet is then
// bent: its corners are rounded, its middle pulled back into a bay, and it gets a few slow waves. Streets, pavements
// and buildings are drawn through that same bend, so the avenues curve with the coast and no two blocks are alike.
// The skyline stands along the sea; homes lie behind it; the airport, the stadium and the port have their own land
// at the edge, and the railway runs round the outside of the city.
import type { City } from "../types";
import { features, turbineCount, type FeatureKey } from "../profile";
import { hashString, makeRand } from "./context";
import { heightOf } from "./life";

/** a usual city block including its pavements, a street, an avenue (with its planted middle), a pavement */
export const BLOCK = 44, STREET = 11, AVENUE = 19, WALK = 3.2;
/** the most buildings with a name: repos of a profile, files of a project (which can have thousands) */
export const MAX_REPOS = 240, MAX_FILES = 160, HOUSES_PER_BLOCK = 12, FLATS_PER_BLOCK = 6;
/** contributions behind one house, and behind one apartment building; the first 1,600 are always houses */
export const PER_HOUSE = 16, PER_FLATS = 200, FIRST_HOUSES = 1600;
/** the sea front faces this way (radians, 0 = +x, a quarter turn = +z); the opening camera looks from about 0.89 */
export const FRONT = 0.74;

/** side of the footprint from the size of the code: 10 m for a few KB, 26 m for tens of MB */
const codeSide = (bytes: number) => Math.min(26, 10 + 1.15 * Math.log2(1 + bytes / 8192));
/** the footprint a building really gets: a tall one is never so thin that it looks like a needle */
export const sideOf = (f: { size: number; commits: number }) => Math.max(codeSide(f.size), Math.min(24, heightOf(f.commits) / 5));

/** where a point of a flat drawing ends up in the world, and how far the drawing is turned there */
export interface Place { at: (x: number, z: number) => [number, number]; turn: (x: number, z: number) => number }
export const rigid = (ox: number, oz: number, a: number): Place => {
  const c = Math.cos(a), s = Math.sin(a);
  return { at: (x, z) => [ox + c * x - s * z, oz + s * x + c * z], turn: () => a };
};

export type Use =
  | { kind: "repos"; lots: 1 | 2 | 4 | 6; items: number[]; rank: number }
  | { kind: "houses" | "flats"; count: number }
  | { kind: "park" | "central" | "campus" | "green" };
export interface Cell { x0: number; z0: number; w: number; d: number; use: Use; turned: boolean }

/** land at the edge of the city with one landmark on it; local x runs out to sea, local z along the coast */
export interface Site { place: Place; depth: number; length: number; inside: (x: number, z: number, pad: number) => boolean }

/** a closed line in the world, as points at equal distances */
export interface Loop { pts: [number, number][]; step: number; length: number }

export interface TownPlan {
  bend: Place;
  /** half the width and half the depth of the flat sheet, ring road included */
  hw: number; hd: number;
  cells: Cell[];
  /** streets on the flat sheet: along z (or x), centre line, from, to, width */
  streets: { alongZ: boolean; at: number; from: number; to: number; width: number }[];
  houses: number; flats: number;
  feats: Record<FeatureKey, boolean>;
  turbines: number;
  /** repos that got a building (very large profiles keep their busiest) */
  shown: number;
  /** distance from the middle to the outer edge of the ring road, by direction */
  cityEdge: (a: number) => number;
  /** the same for all built land: the city, the railway round it and the landmark sites */
  landEdge: (a: number) => number;
  /** the farthest landEdge reaches */
  reach: number;
  rail: Loop | null;
  airport: Site | null; stadium: Site | null; port: Site | null;
}

/** points at equal distances along a closed line */
export function evenLoop(raw: [number, number][], want: number): Loop {
  const closed = [...raw, raw[0]], run = [0];
  for (let i = 1; i < closed.length; i++) run.push(run[i - 1] + Math.hypot(closed[i][0] - closed[i - 1][0], closed[i][1] - closed[i - 1][1]));
  const length = run[run.length - 1], n = Math.max(8, Math.round(length / want)), step = length / n, pts: [number, number][] = [];
  for (let k = 0, i = 1; k < n; k++) {
    const s = k * step;
    while (run[i] < s) i++;
    const t = (s - run[i - 1]) / Math.max(1e-6, run[i] - run[i - 1]);
    pts.push([closed[i - 1][0] + (closed[i][0] - closed[i - 1][0]) * t, closed[i - 1][1] + (closed[i][1] - closed[i - 1][1]) * t]);
  }
  return { pts, step, length };
}

/** a rectangle with rounded corners as a closed line, clockwise seen from above (x right, z down) */
export function roundRect(x0: number, z0: number, x1: number, z1: number, r: number, gap = 6): [number, number][] {
  const out: [number, number][] = [];
  const line = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / gap));
    for (let i = 0; i < n; i++) out.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
  };
  const turn = (cx: number, cz: number, a0: number) => { for (let i = 0; i < 4; i++) { const a = a0 + (i / 4) * (Math.PI / 2); out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } };
  line(x0 + r, z0, x1 - r, z0); turn(x1 - r, z0 + r, -Math.PI / 2);
  line(x1, z0 + r, x1, z1 - r); turn(x1 - r, z1 - r, 0);
  line(x1 - r, z1, x0 + r, z1); turn(x0 + r, z1 - r, Math.PI / 2);
  line(x0, z1 - r, x0, z0 + r); turn(x0 + r, z0 + r, Math.PI);
  return out;
}

const BINS = 720;
/** how far a closed shape reaches from the middle, for every direction */
function reachOf(shape: [number, number][], into: Float64Array) {
  for (let e = 0; e < shape.length; e++) {
    const [ax, az] = shape[e], [bx, bz] = shape[(e + 1) % shape.length], ex = bx - ax, ez = bz - az;
    for (let i = 0; i < BINS; i++) {
      const a = (i / BINS) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), det = ex * dz - ez * dx;
      if (Math.abs(det) < 1e-9) continue;
      const r = (ex * az - ez * ax) / det, t = (dx * az - dz * ax) / det;
      if (r > 0 && t >= -1e-6 && t <= 1 + 1e-6 && r > into[i]) into[i] = r;
    }
  }
}
const readRing = (ring: Float64Array) => (a: number) => {
  const f = ((((a / (Math.PI * 2)) % 1) + 1) % 1) * BINS, i = Math.floor(f), t = f - i;
  return ring[i % BINS] * (1 - t) + ring[(i + 1) % BINS] * t;
};
/** rounds a ring off without ever cutting into it: widen by a few steps, then average over the same few steps */
function soften(ring: Float64Array, steps: number) {
  const wide = new Float64Array(BINS), out = new Float64Array(BINS);
  for (let i = 0; i < BINS; i++) { let m = 0; for (let k = -steps; k <= steps; k++) m = Math.max(m, ring[(i + k + BINS) % BINS]); wide[i] = m; }
  for (let i = 0; i < BINS; i++) { let s = 0; for (let k = -steps; k <= steps; k++) s += wide[(i + k + BINS) % BINS]; out[i] = s / (steps * 2 + 1); }
  return out;
}

export function planTown(city: City, unlockAll = false): TownPlan {
  const files = city.files;
  const feats = Object.fromEntries(features(city, unlockAll).map((f) => [f.key, f.unlocked])) as Record<FeatureKey, boolean>;
  const rnd = makeRand(hashString(city.name) ^ 0x51ed27);

  // ---------- what has to be built ----------
  // repos, busiest first; the busiest one (three in a big profile) gets a block to itself
  const order = files.map((_, i) => i).sort((a, b) => files[b].commits - files[a].commits || files[b].size - files[a].size).slice(0, city.profile ? MAX_REPOS : MAX_FILES);
  const flagships = order.length >= 60 ? 3 : order.length >= 6 ? 1 : 0;
  const byLots: Record<number, number[]> = { 1: [], 2: [], 4: [], 6: [] };
  order.forEach((fi, k) => { const side = sideOf(files[fi]); byLots[k < flagships ? 1 : side <= 14 ? 6 : side <= 18 ? 4 : 2].push(fi); });
  let repoBlocks: Use[] = [];
  for (const lots of [1, 2, 4, 6] as const) for (let k = 0; k < byLots[lots].length; k += lots) {
    const items = byLots[lots].slice(k, k + lots);
    repoBlocks.push({ kind: "repos", lots, items, rank: Math.max(...items.map((i) => files[i].commits)) });
  }
  repoBlocks.sort((a, b) => (b as { rank: number }).rank - (a as { rank: number }).rank);
  repoBlocks = repoBlocks.slice(0, 96);

  // the first 1,600 contributions are houses; after that seven tenths are apartment buildings
  const total = city.commits, more = Math.max(0, total - FIRST_HOUSES);
  const flats = Math.min(150, Math.floor((more * 0.7) / PER_FLATS));
  const houses = Math.min(240, Math.round((Math.min(total, FIRST_HOUSES) + more * 0.3) / PER_HOUSE));
  const homes: Use[] = [];
  for (let left = flats; left > 0; left -= FLATS_PER_BLOCK) homes.push({ kind: "flats", count: Math.min(left, FLATS_PER_BLOCK) });
  for (let left = houses; left > 0; left -= HOUSES_PER_BLOCK) homes.push({ kind: "houses", count: Math.min(left, HOUSES_PER_BLOCK) });

  const built = [...repoBlocks, ...homes];
  const parks = Math.max(1, Math.round(built.length / 10));
  // exactly as many blocks as there is something to put on them (a very small profile gets some woods)
  const need = Math.max(6, built.length + parks + (feats.university ? 1 : 0));

  // ---------- the flat sheet: columns of blocks, each cut into its own number of rows ----------
  const nx = Math.max(3, Math.min(13, Math.round(Math.sqrt(need * 1.45))));
  const twoBands = need / nx >= 4.2; // bigger cities get a boulevard between the sea-front district and the rest
  const avenueAt = new Set(nx >= 9 ? [Math.round(nx / 3), Math.round((nx * 2) / 3)] : nx >= 4 ? [Math.round(nx / 2)] : []);
  const cols: { x0: number; w: number }[] = [];
  let x = STREET;
  const xLines: { at: number; width: number }[] = [];
  for (let i = 0; i < nx; i++) {
    if (i > 0) { const width = avenueAt.has(i) ? AVENUE : STREET; xLines.push({ at: x + width / 2, width }); x += width; }
    const w = BLOCK * (0.9 + rnd() * 0.24);
    cols.push({ x0: x, w }); x += w;
  }
  const hw = (x + STREET) / 2;

  const frontRows = twoBands ? 2 : 0, rest = need - nx * frontRows;
  const base = Math.floor(rest / nx), extra = rest - base * nx;
  const depthFor = (rows: number, share: number) => rows * (BLOCK + STREET) - STREET + (share ? 12 + share * 30 : 0);
  const bands = [{ rows: base, extra, depth: depthFor(base, extra / nx) }];
  if (twoBands) bands.push({ rows: frontRows, extra: 0, depth: depthFor(frontRows, 0) });
  // which columns get one row more: spread out, not side by side
  const bonus = new Set(Array.from({ length: nx }, (_, i) => i).sort((a, b) => ((a * 5 + 2) % nx) - ((b * 5 + 2) % nx) || a - b).slice(0, extra));
  const streets: TownPlan["streets"] = [], slots: Omit<Cell, "use">[] = [], rowOf: { band: number; fromFront: number }[] = [];
  let z = STREET, boulevard: number | null = null;
  bands.forEach((band, bi) => {
    if (bi) { boulevard = z + AVENUE / 2; z += AVENUE; }
    cols.forEach((col, i) => {
      const rows = band.rows + (bi === 0 && bonus.has(i) ? 1 : 0), room = band.depth - (rows - 1) * STREET;
      // unequal rows, so a street that arrives at an avenue rarely carries straight on across it
      const share = Array.from({ length: rows }, () => 0.86 + rnd() * 0.28), sum = share.reduce((a, b) => a + b, 0);
      let zz = z;
      for (let r = 0; r < rows; r++) {
        const d = (room * share[r]) / sum;
        slots.push({ x0: col.x0 - hw, z0: zz, w: col.w, d, turned: (i + r + bi) % 2 === 1 });
        rowOf.push({ band: bi, fromFront: rows - 1 - r });
        zz += d;
        if (r < rows - 1) { streets.push({ alongZ: false, at: zz + STREET / 2, from: col.x0 - hw, to: col.x0 + col.w - hw, width: STREET }); zz += STREET; }
      }
    });
    z += band.depth;
  });
  const hd = (z + STREET) / 2;
  for (const s of slots) s.z0 -= hd;
  for (const s of streets) s.at -= hd;
  for (const l of xLines) streets.push({ alongZ: true, at: l.at - hw, from: -hd + STREET, to: hd - STREET, width: l.width });
  if (boulevard !== null) streets.push({ alongZ: false, at: (boulevard as number) - hd, from: -hw + STREET, to: hw - STREET, width: AVENUE });

  // ---------- what goes where ----------
  // how far a block is from the middle of the sea front decides its turn: the busiest repos along the water,
  // then the other repos, apartment buildings, and houses towards the hills
  const last = bands.length - 1, frontRow = (k: number) => rowOf[k].band === last && rowOf[k].fromFront === 0;
  const middle = slots.map((s, k) => ({ k, u: (s.x0 + s.w / 2) / hw, v: (s.z0 + s.d / 2) / hd }));
  const uses = new Map<number, Use>();
  const free = () => middle.filter((m) => !uses.has(m.k));
  // the central park lies on the boulevard, in the middle of town; the university a little way off
  const nearest = (u: number, v: number) => free().filter((m) => !frontRow(m.k) || slots.length < 10).sort((a, b) => Math.hypot(a.u - u, a.v - v) - Math.hypot(b.u - u, b.v - v))[0];
  const heart = nearest(0.05, twoBands ? (boulevard! - hd - 30) / hd : 0);
  uses.set(heart.k, { kind: "central" });
  if (feats.university) { const m = nearest(-0.5, -0.25); if (m) uses.set(m.k, { kind: "campus" }); }
  // the other parks as far from each other as possible, never on the water
  const green = [heart];
  for (let i = 1; i < parks; i++) {
    const spot = free().filter((m) => !frontRow(m.k)).map((m) => ({ m, d: Math.min(...green.map((g) => Math.hypot((g.u - m.u) * 1.3, g.v - m.v))) })).sort((a, b) => b.d - a.d)[0];
    if (!spot) break;
    green.push(spot.m); uses.set(spot.m.k, { kind: "park" });
  }
  const turnOf = new Map(middle.map((m) => [m.k, (1 - m.v) * 1.25 + Math.abs(m.u - 0.08) * 0.62 + rnd() * 0.16]));
  const line = free().sort((a, b) => turnOf.get(a.k)! - turnOf.get(b.k)!);
  line.forEach((m, i) => uses.set(m.k, built[i] || { kind: "green" }));
  const cells: Cell[] = slots.map((s, k) => ({ ...s, use: uses.get(k)! }));

  // ---------- the bend ----------
  const ROUND = nx <= 4 ? 0.4 : 0.62, bay = hd * (nx <= 4 ? 0.12 : 0.2), A = Math.min(13, hw * 0.05);
  const p1 = rnd() * 6.28, p2 = rnd() * 6.28, p3 = rnd() * 6.28, theta = FRONT - Math.PI / 2, ct = Math.cos(theta), st = Math.sin(theta);
  const lim = (n: number) => Math.max(-1.3, Math.min(1.3, n));
  const at = (px: number, pz: number): [number, number] => {
    const u = lim(px / hw), v = lim(pz / hd);
    let X = px * Math.sqrt(1 - (ROUND * v * v) / 2) * 1.06, Z = pz * Math.sqrt(1 - (ROUND * u * u) / 2) * 1.06;
    Z += bay * (0.45 - (1 - u * u) * (0.6 + 0.2 * (v + 1)));
    X += A * Math.sin(pz / 62 + p1) + A * 0.4 * Math.sin(pz / 29 + p2);
    Z += A * 0.8 * Math.sin(px / 70 + p3);
    return [ct * X - st * Z, st * X + ct * Z];
  };
  const bend: Place = {
    at,
    turn: (px, pz) => {
      const a = at(px + 2, pz), b = at(px - 2, pz), c = at(px, pz + 2), d = at(px, pz - 2);
      // the average of the two street directions
      const ux = a[0] - b[0] + (c[1] - d[1]), uz = a[1] - b[1] - (c[0] - d[0]);
      return Math.atan2(uz, ux);
    },
  };
  const round = (out: number, r: number) => roundRect(-hw - out, -hd - out, hw + out, hd + out, r, 5).map(([a, b]) => at(a, b));

  const rim = round(0, 8), edge = new Float64Array(BINS);
  reachOf(rim, edge);
  // between the ring road and everything outside it: room for the railway, or just a pavement
  const corridor = feats.railway ? 15 : 4;
  const all = new Float64Array(BINS);
  reachOf(round(corridor, 30), all);

  // ---------- landmark sites: their inner side follows the edge of the city ----------
  const site = (angle: number, length: number, depth: number, shift: number): Site => {
    const nxA = Math.cos(angle), nzA = Math.sin(angle);
    let far = 0;
    for (const [px, pz] of rim) { const t = -nzA * px + nxA * pz; if (Math.abs(t - shift) < length / 2 + 6) far = Math.max(far, nxA * px + nzA * pz); }
    const d = far + corridor + 2, place = rigid(nxA * d - nzA * shift, nzA * d + nxA * shift, angle);
    const [ox, oz] = place.at(0, 0);
    return {
      place, depth, length,
      inside: (px, pz, pad) => { const lx = nxA * (px - ox) + nzA * (pz - oz), lz = -nzA * (px - ox) + nxA * (pz - oz); return lx > -8 - pad && lx < depth + pad && Math.abs(lz) < length / 2 + pad; },
    };
  };
  const runway = Math.min(400, Math.max(270, hd * 1.5));
  const airport = feats.airport ? site(FRONT + Math.PI / 2 + 0.12, runway, 104, 46) : null;
  const stadium = feats.stadium ? site(FRONT - 0.84, 118, 100, 0) : null;
  // in a small place the port moves along the coast until it is clear of the stadium
  const portAt = (shift: number) => site(FRONT - Math.PI / 2 - 0.02, Math.min(230, Math.max(130, hd * 1.05)), 96, shift);
  let port = feats.port ? portAt(-hd * 0.12) : null;
  const touches = (a: Site, b: Site) => { for (let u = 0; u <= 1; u += 0.1) for (let v = -0.5; v <= 0.5; v += 0.1) { const [px, pz] = a.place.at(u * a.depth, v * a.length); if (b.inside(px, pz, 14)) return true; } return false; };
  if (port && stadium) for (let shift = -hd * 0.12; shift > -220 && touches(port, stadium); ) port = portAt((shift -= 8));
  // the island grows out under them (the port's quay stands in the sea beyond the first stretch)
  for (const [s, out] of [[airport, 104], [stadium, 100], [port, 34]] as [Site | null, number][]) if (s) {
    const corners: [number, number][] = [[-20, -s.length / 2], [out, -s.length / 2], [out, s.length / 2], [-20, s.length / 2]];
    reachOf(corners.map(([a, b]) => s.place.at(a, b)), all);
  }

  const land = soften(all, 7);
  return {
    bend, hw, hd, cells, streets, houses, flats, feats, turbines: turbineCount(city, unlockAll), shown: order.length,
    cityEdge: readRing(edge), landEdge: readRing(land), reach: Math.max(...land),
    rail: feats.railway ? evenLoop(round(7.5, 30), 6) : null, airport, stadium, port,
  };
}
