// The town: a whole GitHub profile, or the history of one project, drawn from its plan (plan.ts).
// Every repo (or busy file) on its own plot with space around it; houses and apartment buildings for everyday contributions; parks;
// and landmarks the profile has to earn. Everything in the streets is drawn on a flat sheet and bent into place as it
// is drawn (Batch.place), so this file can think in straight lines while the city curves with its coast.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { languageColour, languageOf, quarterOf } from "../profile";
import { add as addWorld, hashString, ORDER, Q, S1, YUP, type Building, type World } from "./context";
import { Batch, facadeMaterial, partMaterial, STYLES, type StyleName } from "./facade";
import { heightOf, Life, lifeDepthMaterial } from "./life";
import { box, midrise, MID_KINDS, rounded, tower, TOWER_KINDS, type Outline, type Tier } from "./forms";
import { GREENS } from "./island";
import { weather } from "./surface";
import { makeTrain } from "./train";
import { uneven, type Mats } from "./materials";
import { bigKit, planeShadow } from "./big";
import { GATES, landmarkKit, TOWER_Z, type Landmark } from "./landmarks";
import { Crowd, material as paintOf } from "./craft";
import { containerShip } from "./ships";
import { AVENUE, evenLoop, FIRST_HOUSES, rigid, roundRect, sideOf, STREET, WALK, type Cell, type Place, type TownPlan } from "./plan";
import type { Circuit } from "./traffic";

/** top of the road surface, and of the pavements */
const ROAD_Y = 0.12, KERB = 0.3;

/**
 * Height from commits, the same for every profile so two cities can be compared:
 * 1 commit = 3 floors, 100 = a 60 m tower, 10,000 = 145 m.
 */
export const repoHeight = (commits: number) => 5 + 13 * Math.log2(1 + commits / 6);
/** Files of one project are measured against its busiest one, so that a project of any size has towers and low streets. */
export const fileHeights = (busiest: number) => {
  const top = Math.min(118, 10 + 13.5 * Math.log2(1 + busiest / 4));
  return (commits: number) => 6 + (top - 6) * Math.pow(Math.min(1, commits / Math.max(1, busiest)), 0.62);
};
const WALLS = ["#d9cfc0", "#cfc4b2", "#e4dccf", "#c8b8a0", "#d6c7b8", "#bfb5a6", "#e9e2d6", "#b9a892"];
const BRICK = ["#9a5a44", "#8a4f3c", "#a8674e", "#7d4a3a"];
const CONCRETE = ["#d5d2cb", "#c6c3bc", "#dedbd3", "#b9b6af"];
/** towers: blue and green glass, bronze, pale and dark ones */
const TOWER = ["#6f8ea6", "#7a9ab3", "#5f858c", "#b3a58c", "#93826c", "#c9c6bd", "#4f6f88", "#8fa79f", "#a9b4bd", "#7b6a58"];
const GLASS = ["#6f8ea6", "#5d8194", "#7a9ab3", "#5f858c", "#8799ad", "#93826c", "#4f6f88"];
const SHED = ["#c9ccd0", "#b8bcc2", "#d8d3c8", "#aeb6bd"];
const HOUSE = ["#efe6d6", "#e6d9c3", "#f3efe6", "#d9c7a8", "#e9dfd0", "#d4c0a4", "#c9b79c"];
const TILES = ["#a5523a", "#8f4a36", "#b0603f", "#6b5a50", "#59606a", "#7a4636"];
const ROOF_GARDEN = ["#5d7a3a", "#6a8542", "#52703a"];
const PIERS = ["#d9cfbf", "#cbbfa9", "#b98f6a", "#e2ddd2", "#a9826a", "#c9c3b6"];
const FLAT_ROOF = ["#7d7b78", "#8d8a86", "#6f6d6a", "#9a958c"];
const BOXES = ["#8a4438", "#3d5a72", "#4c6b5c", "#a5764a", "#b9b6ae", "#6b4238", "#474f59", "#8f8a5c", "#7d8288"];
const UP = [0, 1, 0];

interface Plot { x0: number; z0: number; w: number; d: number }
interface Lot { x0: number; z0: number; x1: number; z1: number; fx: number; fz: number; single?: boolean }

export function buildTown(w: World, mats: Mats, plan: TownPlan) {
  const { rnd, scene, city } = w, files = city.files, low = w.tier.detail === 0;
  const repoOf = new Map((city.profile?.repos || []).map((r) => [r.name, r]));
  const G = { pave: new Batch(), grass: new Batch(), asphalt: new Batch(), marks: new Batch(true), water: new Batch() };
  const F: Record<StyleName, Batch> = { punched: new Batch(true, true), ribbon: new Batch(true, true), glass: new Batch(true, true), blank: new Batch(true, true), house: new Batch(true, true), fins: new Batch(true, true), flats: new Batch(true, true) };
  const roofs = new Batch(true, true), bands = new Batch(true, true), solid = new Batch(true), lights = new Batch(true), shade = new Batch(), contact = new Batch(false, true);
  const circuits: Circuit[] = [];
  /** draw something in another place: the bent city, or land of its own */
  const within = (place: Place | null, draw: () => void) => { const was = Batch.place; Batch.place = place; draw(); Batch.place = was; };
  /** a shared model (a tree, a lamp) put where the drawing around it goes */
  const add = (key: string, pos: THREE.Vector3, quat: THREE.Quaternion = Q, scale: THREE.Vector3 = S1, colour?: string, building = -1) => {
    if (!Batch.place) return addWorld(w, key, pos, quat, scale, colour, building);
    const [x, z] = Batch.place.at(pos.x, pos.z);
    addWorld(w, key, new THREE.Vector3(x, pos.y, z), new THREE.Quaternion().setFromAxisAngle(YUP, -Batch.place.turn(pos.x, pos.z)).multiply(quat), scale, colour, building);
  };
  const extras: { born: number; lit: number }[] = [];
  const colours = new Map<string, THREE.Color>();
  const C = (hex: string) => colours.get(hex) || (colours.set(hex, new THREE.Color(hex)), colours.get(hex)!);
  const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const WHITE = C("#e9e6dc"), YELLOW = C("#d8b53a");

  // ---------- flat shadows ----------
  // Weak graphics cards skip the shadow pass, so every box lays a dark shape on the ground, away from the sun.
  const flat = w.tier.shadowMap === 0 && w.mode !== "night";
  const sLen = Math.hypot(w.keyDir.x, w.keyDir.z) / w.keyDir.y, sK = Math.min(1, 1.5 / Math.max(sLen, 0.01));
  const sdx = (-w.keyDir.x / w.keyDir.y) * sK, sdz = (-w.keyDir.z / w.keyDir.y) * sK;
  const castShape = (shape: Outline, top: number) => {
    if (!flat) return;
    const dx = sdx * top, dz = sdz * top, y = KERB + 0.06, place = Batch.place, q = place ? shape.map(([x, z]) => place.at(x, z)) : shape;
    Batch.place = null; // the sun is in the same direction for everything, however the ground is turned
    q.forEach((a, e) => { const b = q[(e + 1) % q.length]; shade.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0] + dx, y, b[1] + dz], [a[0] + dx, y, a[1] + dz], UP, 0, 0, 0, 0); });
    shade.fan(q.map(([x, z]) => [x + dx, y, z + dz]), UP);
    Batch.place = place;
  };
  const shadowOf = (cx: number, cz: number, bw: number, bd: number, top: number) => castShape(box(bw, bd, cx, cz), top);
  /** where a wall meets the ground little light gets in: a soft dark rim round the foot of every building */
  const footOf = (cx: number, cz: number, bw: number, bd: number, h: number, bi: number) => {
    const reach = Math.min(5, 1.4 + h * 0.1), y = KERB + 0.1, a = box(bw - 0.2, bd - 0.2, cx, cz), b = box(bw + reach * 2, bd + reach * 2, cx, cz);
    for (let e = 0; e < 4; e++) { const f = (e + 1) % 4; contact.quad([b[e][0], y, b[e][1]], [b[f][0], y, b[f][1]], [a[f][0], y, a[f][1]], [a[e][0], y, a[e][1]], UP, 0, 0, 1, 1, undefined, bi); }
  };

  /** one box of a building: walls with windows, a roof, a shadow; b = the repo it belongs to (for hovering) */
  const part = (style: StyleName, b: Building | null, bi: number, cx: number, y0: number, cz: number, bw: number, bh: number, bd: number, wall: THREE.Color, roof: THREE.Color) => {
    const S = STYLES[style];
    F[style].walls(cx, y0, cz, bw, bh, bd, S.cw, S.fh, wall, bi, y0 > 1 ? 1 : 0);
    roofs.roof(cx, y0 + bh, cz, bw, bd, roof, bi);
    if (b) b.boxes.push(new THREE.Box3(new THREE.Vector3(cx - bw / 2, y0, cz - bd / 2), new THREE.Vector3(cx + bw / 2, y0 + bh, cz + bd / 2)));
    shadowOf(cx, cz, bw, bd, y0 + bh);
    if (y0 < 1) footOf(cx, cz, bw, bd, bh, bi);
  };
  /** one tier of a building with a shape of its own (forms.ts): walls, roof, roof edge, shadow */
  const tierOf = (t: Tier, b: Building, bi: number, cx: number, y: number, cz: number, wall: THREE.Color, roof: THREE.Color, band: THREE.Color | null) => {
    const S = STYLES[t.style], foot = t.y0 === 0;
    const line = (scale = 1, turn = 0): Outline => { const c = Math.cos(turn) * scale, s = Math.sin(turn) * scale; return t.outline.map(([x, z]) => [cx + x * c - z * s, cz + x * s + z * c]); };
    const from = line(t.scale0, t.turn0), to = line(t.scale, t.turn);
    const xs = to.map((p) => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), zs = to.map((p) => p[1]), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const top = (i: number) => y + t.y1 - (t.slope || 0) * ((to[i][0] - x0) / (x1 - x0));
    F[t.style].prism(from, to, y + t.y0, top, S.cw, S.fh, wall, bi, foot ? 0 : 1);
    b.boxes.push(new THREE.Box3(new THREE.Vector3(x0, y + t.y0, z0), new THREE.Vector3(x1, y + t.y1, z1)));
    castShape(to, y + t.y1);
    if (foot) footOf(cx + (t.outline[0][0] + t.outline[t.outline.length >> 1][0]) / 2, cz + (t.outline[0][1] + t.outline[t.outline.length >> 1][1]) / 2, x1 - x0, z1 - z0, t.y1, bi);
    if (t.plain && !band) { if (t.style === "blank") roofs.fan(to.map(([x, z], i) => [x, top(i), z]), UP, roof, bi); return; }
    roofs.fan(to.map(([x, z], i) => [x, top(i), z]), UP, roof, bi);
    // the roof has an edge standing up round it; on the highest tier it wears the repo's main language
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, out = to.map(([x, z]): [number, number] => [x + Math.sign(x - mx) * 0.12, z + Math.sign(z - mz) * 0.12]);
    if (band) bands.strip(out, (i) => top(i) + 0.12, (i) => top(i) + 0.55, band, bi);
    else roofs.strip(out, (i) => top(i) - 0.3, (i) => top(i) + 0.6, wall, bi);
    if (!low || band) roofs.strip(out, top, (i) => top(i) + (band ? 0.55 : 0.6), wall, bi, true);
    if (t.garden) roofs.fan(to.map(([x, z], i) => [mx + (x - mx) * 0.93, top(i) + 0.15, mz + (z - mz) * 0.93]), UP, C(pick(ROOF_GARDEN)), bi);
  };
  const lamp = (x: number, z: number, ox: number, oz: number, y = KERB) => {
    add("pole", new THREE.Vector3(x, y + 1.4, z));
    add("lampHead", new THREE.Vector3(x + ox * 0.9, y + 2.75, z + oz * 0.9));
    add("pool", new THREE.Vector3(x + ox * 2.6, (ox || oz ? ROAD_Y : y) + 0.04, z + oz * 2.6));
  };
  const tree = (x: number, z: number, s = 1, key = "tree", y = KERB) =>
    add(key, new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(YUP, rnd() * 6.28), new THREE.Vector3(s, s * (0.85 + rnd() * 0.4), s), pick(GREENS));

  // ---------- one block: pavement all round, street trees, lamps ----------
  // rim > 0: only that much pavement round the edge (the middle is lawn, drawn separately)
  const blockGround = ({ x0, z0, w: bw, d: bd }: Plot, furniture = true, rim = 0) => {
    const x1 = x0 + bw, z1 = z0 + bd;
    if (!rim) G.pave.ground(x0, z0, x1, z1, KERB);
    else {
      G.pave.ground(x0, z0, x1, z0 + rim, KERB); G.pave.ground(x0, z1 - rim, x1, z1, KERB);
      G.pave.ground(x0, z0 + rim, x0 + rim, z1 - rim, KERB); G.pave.ground(x1 - rim, z0 + rim, x1, z1 - rim, KERB);
    }
    G.pave.walls(x0 + bw / 2, ROAD_Y - 0.1, z0 + bd / 2, bw, KERB - ROAD_Y + 0.1, bd, 1.6, 1.6);
    if (!furniture) return;
    for (let t = 5.5; t < bw - 4; t += 8.25) { tree(x0 + t, z0 + 1.1, 0.9, "streetTree"); tree(x0 + t, z1 - 1.1, 0.9, "streetTree"); }
    for (let t = 5.5; t < bd - 4; t += 8.25) { tree(x0 + 1.1, z0 + t, 0.9, "streetTree"); tree(x1 - 1.1, z0 + t, 0.9, "streetTree"); }
    for (const f of [0.03, 0.5]) {
      lamp(x0 + bw * f, z0 + 0.7, 0, -1); lamp(x1 - bw * f, z1 - 0.7, 0, 1);
      lamp(x0 + 0.7, z1 - bd * f, -1, 0); lamp(x1 - 0.7, z0 + bd * f, 1, 0);
    }
  };

  /** world positions back to the flat sheet, right around one building (for pointing at it) */
  const frameAt = (cx: number, cz: number) => {
    const [wx, wz] = plan.bend.at(cx, cz), m = new THREE.Matrix4().makeRotationY(-plan.bend.turn(cx, cz));
    m.setPosition(wx, 0, wz);
    return m.multiply(new THREE.Matrix4().makeTranslation(-cx, 0, -cz)).invert();
  };

  // ---------- a repo: one building on its plot ----------
  const kindSeed = hashString(city.name) % 56;
  let towers = 0, mids = 0;
  const repoBuilding = (fi: number, lot: Lot) => {
    const f = files[fi], repo = repoOf.get(f.path), h = heightOf(f.commits), side = sideOf(f) * (lot.single ? 1.2 : 1);
    const bi = w.buildings.length, hs = hashString(f.path), r1 = (hs % 1000) / 1000, r2 = ((hs >>> 10) % 1000) / 1000;
    const b: Building = { file: f, top: new THREE.Vector3(), boxes: [] };
    const along = lot.fz !== 0, LW = along ? lot.x1 - lot.x0 : lot.z1 - lot.z0, LD = along ? lot.z1 - lot.z0 : lot.x1 - lot.x0;
    const annexes = Math.min(4, Math.max(0, (repo?.branches || 1) - 1));
    const maxW = LW - 2.4, maxD = LD - (lot.single ? 9 : 4.6) - (annexes ? 5 : 0);
    let bw = Math.min(maxW, side * (0.9 + r1 * 0.3)), bd = (side * side) / bw;
    if (bd > maxD) { bd = maxD; bw = Math.min(maxW, (side * side) / bd); }
    const front = lot.single ? (LD - bd) / 2 : 2.6;
    // centre of the building, and its size along x and z
    const mid = along ? (lot.x0 + lot.x1) / 2 : (lot.z0 + lot.z1) / 2;
    const edge = along ? (lot.fz < 0 ? lot.z0 + front + bd / 2 : lot.z1 - front - bd / 2) : (lot.fx < 0 ? lot.x0 + front + bd / 2 : lot.x1 - front - bd / 2);
    const cx = along ? mid : edge, cz = along ? edge : mid, wx = along ? bw : bd, wz = along ? bd : bw;
    const roof = C(pick(FLAT_ROOF)), y0 = KERB;
    const band = C(languageColour(languageOf(city, f.path))).clone().lerp(C("#8d8780"), 0.55); // paint, not neon
    let tw = wx, td = wz, tx = cx, tz = cz, sharp = false; // the highest roof, for the things that stand on it
    const raise = (tiers: Tier[], wall: THREE.Color, second: THREE.Color) => {
      const most = Math.max(...tiers.map((t) => t.y1));
      for (const t of tiers) {
        const crown = t.y1 === most;
        tierOf(t, b, bi, cx, y0, cz, t.second ? second : wall, roof, crown ? band : null);
        if (!crown) continue;
        const { min, max } = b.boxes[b.boxes.length - 1];
        tw = max.x - min.x; td = max.z - min.z; tx = (min.x + max.x) / 2; tz = (min.z + max.z) / 2; sharp = !!t.slope;
      }
    };
    // neighbours are never the same kind of building: the kinds take turns, starting somewhere else in every city
    if (h >= 38) raise(tower((towers++ * 3 + kindSeed) % TOWER_KINDS, wx, wz, h, r2, low), C(pick(TOWER)), C(pick(PIERS)));
    else if (h >= 15) {
      const kind = (mids++ * 3 + kindSeed) % MID_KINDS, wall = kind === 4 ? pick(GLASS) : kind === 0 ? pick(CONCRETE) : kind === 5 ? pick(BRICK) : pick(WALLS);
      raise(midrise(kind, wx, wz, h, lot.fx, lot.fz, low), C(wall), C(pick(PIERS)));
    } else if (side >= 14.4) {
      // lots of code, few commits: a big store with skylights
      raise([{ outline: box(wx, wz), y0: 0, y1: h, style: "blank" }], C(pick(SHED)), roof);
      for (const k of [-0.26, 0, 0.26]) roofs.box(cx + (along ? k * wx : 0), y0 + h, cz + (along ? 0 : k * wz), along ? 1.8 : wx * 0.7, 0.55, along ? wz * 0.7 : 1.8, C("#aebfca"), false, bi);
      sharp = true;
    } else raise([{ outline: r1 < 0.3 ? rounded(wx, wz, 2.6, 2) : box(wx, wz), y0: 0, y1: h, style: r1 < 0.62 ? "punched" : "flats" }], C(r2 < 0.3 ? pick(BRICK) : pick(WALLS)), roof);
    b.frame = frameAt(cx, cz);
    // branches other than the main one: small buildings at the back of the plot
    for (let a = 0; a < annexes; a++) {
      const aw = 4.2, ah = 6.2 + ((hs >>> (a * 3)) % 3) * 1.6, off = (a - (annexes - 1) / 2) * (aw + 1.2), back = bd / 2 + 2.6;
      const ax = along ? cx + off : cx - lot.fx * back, az = along ? cz - lot.fz * back : cz + off;
      part("punched", b, bi, ax, y0, az, aw, ah, aw, C(pick(WALLS)), roof);
    }
    // roof clutter
    if (!sharp && Math.min(tw, td) > 7) { // the stair and lift house, and a duct
      const sx = tx + (r1 - 0.5) * tw * 0.34, sz = tz + (r2 - 0.5) * td * 0.34, sw = 2.6 + r1 * 1.8, sd = 2.6 + r2 * 2;
      roofs.box(sx, y0 + h, sz, sw, 2.5, sd, C(pick(FLAT_ROOF)), false, bi);
      roofs.box(sx, y0 + h + 2.5, sz, sw + 0.4, 0.16, sd + 0.4, C("#6f6d6a"), false, bi);
      roofs.box(tx - (r2 - 0.5) * tw * 0.4, y0 + h, tz, 0.6, 0.55, td * 0.62, C("#85898c"), false, bi);
    }
    if (!sharp) for (let i = 0, m = Math.min(9, Math.max(2, Math.floor((tw * td) / 26))); i < m; i++) {
      const q = new THREE.Vector3(tx + (rnd() - 0.5) * tw * 0.66, y0 + h, tz + (rnd() - 0.5) * td * 0.66);
      if (rnd() < 0.4) add("tank", q.setY(y0 + h + 0.45), Q, S1, undefined, bi);
      else add("ac", q.setY(y0 + h + 0.3), Q, new THREE.Vector3(1 + rnd() * 1.2, 0.6, 0.9 + rnd() * 0.9), undefined, bi);
    }
    if (h > 50 && !sharp) { const tall = 1 + (h - 50) / 26; add("mast", new THREE.Vector3(tx, y0 + h + 2 * tall, tz), Q, new THREE.Vector3(1.3, tall, 1.3), undefined, bi); add("beacon", new THREE.Vector3(tx, y0 + h + 4.1 * tall, tz), Q, S1, undefined, bi); }
    // the back of the plot is a garden; a flagship stands in a small square with lawns
    const used = front + bd + (annexes ? 5.4 : 0);
    if (!lot.single && LD - used > 2.6) {
      const g0 = used + 0.8, g1 = LD - 0.6;
      const [gx0, gz0, gx1, gz1] = along
        ? [lot.x0 + 1, lot.fz < 0 ? lot.z0 + g0 : lot.z1 - g1, lot.x1 - 1, lot.fz < 0 ? lot.z0 + g1 : lot.z1 - g0]
        : [lot.fx < 0 ? lot.x0 + g0 : lot.x1 - g1, lot.z0 + 1, lot.fx < 0 ? lot.x0 + g1 : lot.x1 - g0, lot.z1 - 1];
      G.grass.ground(gx0, gz0, gx1, gz1, KERB + 0.08);
      for (let i = 0, m = Math.max(1, Math.round(LW / 9)); i < m; i++) tree(gx0 + 1 + rnd() * Math.max(0.1, gx1 - gx0 - 2), gz0 + 1 + rnd() * Math.max(0.1, gz1 - gz0 - 2), 0.8 + rnd() * 0.4);
    }
    if (lot.single) {
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const lx = sx < 0 ? lot.x0 + 0.8 : lot.x1 - 8.8, lz = sz < 0 ? lot.z0 + 0.8 : lot.z1 - 8.8;
        if (Math.abs(lx + 4 - cx) < wx / 2 + 4.4 && Math.abs(lz + 4 - cz) < wz / 2 + 4.4) continue;
        G.grass.ground(lx, lz, lx + 8, lz + 8, KERB + 0.08);
        tree(lx + 2.5, lz + 2.5, 1.1); tree(lx + 5.6, lz + 5.4, 0.9);
      }
    }
    { const [wx0, wz0] = plan.bend.at(cx, cz); b.top.set(wx0, y0 + h, wz0); }
    w.buildings.push(b);
  };

  /** the plots of a block: 1 (the whole block), 2 halves, 4 quarters or 6; each faces the street on its outer side */
  const lotsOf = (count: 1 | 2 | 4 | 6, c: Plot, turned: boolean): Lot[] => {
    const x0 = c.x0 + WALK, z0 = c.z0 + WALK, across = (turned ? c.d : c.w) - WALK * 2, deep = (turned ? c.w : c.d) - WALK * 2;
    const cols = count === 6 ? 3 : count === 4 ? 2 : 1, rows = count === 1 ? 1 : 2, out: Lot[] = [];
    for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
      const u0 = (k / cols) * across, u1 = ((k + 1) / cols) * across, v0 = (r / rows) * deep, v1 = ((r + 1) / rows) * deep, f = r === 0 ? -1 : 1;
      out.push(turned
        ? { x0: x0 + v0, z0: z0 + u0, x1: x0 + v1, z1: z0 + u1, fx: f, fz: 0, single: count === 1 }
        : { x0: x0 + u0, z0: z0 + v0, x1: x0 + u1, z1: z0 + v1, fx: 0, fz: f, single: count === 1 });
    }
    return out;
  };
  /** a plot nobody built on: a pocket park, or a car park */
  // ---------- the cranes, the airport and the stadium: whole models (landmarks.ts), finer once you are close ----------
  let landmarkPaint: THREE.Material | null = null;
  const stand = (kind: Landmark, reach: number, spots: { place: Place; x: number; y: number; z: number; colour?: string }[]) => {
    if (!spots.length) return;
    const kit = landmarkKit(), mat = (landmarkPaint ||= paintOf(w, kit)), at = new THREE.Vector3(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), feet: THREE.Vector3[] = [];
    const make = (g: THREE.BufferGeometry, name: string) => {
      const im = new THREE.InstancedMesh(g, mat, spots.length); im.name = `${name} ${kind}`; im.userData.dynamic = true; im.castShadow = im.receiveShadow = true;
      spots.forEach(({ place, x, y, z, colour }, i) => { const [wx, wz] = place.at(x, z); im.setMatrixAt(i, m4.compose(at.set(wx, y, wz), q.setFromAxisAngle(YUP, -place.turn(x, z)), S1)); im.setColorAt(i, C(colour || "#ffffff")); if (name === "far") feet.push(at.clone()); });
      im.computeBoundingSphere(); scene.add(im); return im;
    };
    const far = make(kit.far[kind], "far");
    if (kit.near[kind] === kit.far[kind]) return;
    const near = make(kit.near[kind], "near"), r2 = (reach * [0.5, 0.8, 1.3][w.tier.detail]) ** 2, choose = () => { near.visible = feet.some((f) => f.distanceToSquared(w.eye) < r2); far.visible = !near.visible; };
    choose(); w.movers.push(choose);
  };
  const spareLot = (l: Lot, k: number) => {
    if (k % 2 === 0) {
      G.grass.ground(l.x0 + 0.8, l.z0 + 0.8, l.x1 - 0.8, l.z1 - 0.8, KERB + 0.08);
      for (let i = 0; i < 5; i++) tree(l.x0 + 2 + rnd() * (l.x1 - l.x0 - 4), l.z0 + 2 + rnd() * (l.z1 - l.z0 - 4), 0.9 + rnd() * 0.5);
    } else {
      G.asphalt.ground(l.x0 + 1, l.z0 + 1, l.x1 - 1, l.z1 - 1, KERB + 0.08);
      const alongX = l.x1 - l.x0 >= l.z1 - l.z0;
      for (let t = 2.2; t < (alongX ? l.x1 - l.x0 : l.z1 - l.z0) - 2; t += 2.7) for (const s of [0, 1]) {
        if (alongX) { const z = s ? l.z1 - 1.2 : l.z0 + 1.2, z2 = z + (s ? -4.6 : 4.6); G.marks.ground(l.x0 + t - 0.07, Math.min(z, z2), l.x0 + t + 0.07, Math.max(z, z2), KERB + 0.12, WHITE); }
        else { const x = s ? l.x1 - 1.2 : l.x0 + 1.2, x2 = x + (s ? -4.6 : 4.6); G.marks.ground(Math.min(x, x2), l.z0 + t - 0.07, Math.max(x, x2), l.z0 + t + 0.07, KERB + 0.12, WHITE); }
      }
    }
  };

  // ---------- parks ----------
  const paths = ({ x0, z0, w: bw, d: bd }: Plot, wide: number) => {
    const mx = x0 + bw / 2, mz = z0 + bd / 2;
    G.pave.ground(mx - wide / 2, z0 + WALK, mx + wide / 2, z0 + bd - WALK, KERB + 0.08);
    G.pave.ground(x0 + WALK, mz - wide / 2, x0 + bw - WALK, mz + wide / 2, KERB + 0.08);
  };
  const disc = (batch: Batch, cx: number, cz: number, r: number, y: number, color?: THREE.Color, sides = low ? 12 : 20) => {
    const pts: number[][] = [[cx, y, cz]];
    for (let i = sides; i >= 0; i--) pts.push([cx + Math.cos((i / sides) * 6.2832) * r, y, cz + Math.sin((i / sides) * 6.2832) * r]);
    batch.fan(pts, UP, color);
  };
  const lawn = (c: Plot, rim = WALK) => { blockGround(c, rim === WALK, rim); G.grass.ground(c.x0 + rim, c.z0 + rim, c.x0 + c.w - rim, c.z0 + c.d - rim, KERB); };
  /** trees anywhere on a block except where skip says no */
  const wood = (c: Plot, count: number, skip: (dx: number, dz: number) => boolean) => {
    for (let i = 0; i < count; i++) {
      const dx = (rnd() - 0.5) * (c.w - 9.4), dz = (rnd() - 0.5) * (c.d - 9.4);
      if (!skip(dx, dz)) tree(c.x0 + c.w / 2 + dx, c.z0 + c.d / 2 + dz, 1 + rnd() * 0.9);
    }
  };
  const park = (c: Plot) => {
    const cx = c.x0 + c.w / 2, cz = c.z0 + c.d / 2;
    lawn(c); paths(c, 2.2);
    // a pond in one quarter
    const px = (rnd() < 0.5 ? -0.23 : 0.23) * c.w, pz = (rnd() < 0.5 ? -0.23 : 0.23) * c.d;
    disc(G.water, cx + px, cz + pz, 4.4 + rnd() * 1.4, KERB + 0.09);
    wood(c, 46, (dx, dz) => Math.abs(dx) < 2.2 || Math.abs(dz) < 2.2 || Math.hypot(dx - px, dz - pz) < 7);
    for (const [dx, dz] of [[-9, -1.6], [9, 1.6], [1.6, -9], [-1.6, 9]]) lamp(cx + dx, cz + dz, 0, 0, KERB + 0.05);
  };
  const central = (c: Plot) => {
    const cx = c.x0 + c.w / 2, cz = c.z0 + c.d / 2;
    lawn(c); paths(c, 3.4);
    disc(G.pave, cx, cz, 9.5, KERB + 0.14);
    disc(solid, cx, cz, 5.4, KERB + 0.45, C("#b9b4aa"));
    disc(G.water, cx, cz, 4.7, KERB + 0.5);
    // the column in the middle of the fountain
    solid.box(cx, KERB, cz, 1.7, 2.2, 1.7, C("#c9c4ba"));
    solid.box(cx, KERB + 2.2, cz, 1.0, 13, 1.0, C("#dcd7cc"));
    shadowOf(cx, cz, 1.0, 1.0, KERB + 15);
    wood(c, 60, (dx, dz) => Math.abs(dx) < 2.8 || Math.abs(dz) < 2.8 || Math.hypot(dx, dz) < 11);
    for (let a = 0; a < 8; a++) lamp(cx + Math.cos(a * 0.785 + 0.39) * 8.6, cz + Math.sin(a * 0.785 + 0.39) * 8.6, 0, 0, KERB + 0.07);
  };
  const pitch = (cx: number, cz: number, lx: number, lz: number, y: number) => {
    const t = 0.16, line = (ax: number, az: number, bx: number, bz: number) => G.marks.ground(Math.min(ax, bx) - t, Math.min(az, bz) - t, Math.max(ax, bx) + t, Math.max(az, bz) + t, y, WHITE);
    const x0 = cx - lx / 2, x1 = cx + lx / 2, z0 = cz - lz / 2, z1 = cz + lz / 2;
    line(x0, z0, x1, z0); line(x0, z1, x1, z1); line(x0, z0, x0, z1); line(x1, z0, x1, z1); line(cx, z0, cx, z1);
    for (const s of [-1, 1]) { const bx = s < 0 ? x0 : x1, ix = bx - s * lx * 0.16; line(ix, cz - lz * 0.3, ix, cz + lz * 0.3); line(bx, cz - lz * 0.3, ix, cz - lz * 0.3); line(bx, cz + lz * 0.3, ix, cz + lz * 0.3); }
    for (let a = 0; a < 12; a++) {
      const a0 = (a / 12) * 6.2832, a1 = ((a + 1) / 12) * 6.2832, r = lz * 0.16;
      G.marks.quad([cx + Math.cos(a1) * (r - t), y, cz + Math.sin(a1) * (r - t)], [cx + Math.cos(a1) * (r + t), y, cz + Math.sin(a1) * (r + t)], [cx + Math.cos(a0) * (r + t), y, cz + Math.sin(a0) * (r + t)], [cx + Math.cos(a0) * (r - t), y, cz + Math.sin(a0) * (r - t)], UP, 0, 0, 0, 0, WHITE);
    }
  };
  /** woods: only in a very small place, where there is not yet enough to fill the smallest island */
  const green = (c: Plot) => { lawn(c, 0.5); wood(c, 60, () => false); };

  // ---------- homes, appearing in the replay as the contributions were made ----------
  // the first 1,600 contributions are houses; after that, apartment buildings and more houses
  const cumulative: [number, number][] = [];
  { let run = 0; const q0 = quarterOf(city.first); for (const [month, count] of city.months) { run += count; cumulative.push([quarterOf(`${month}-01`) - q0, run]); } }
  const lastQ = cumulative.length ? cumulative[cumulative.length - 1][0] : 0;
  const bornAt = (want: number) => {
    for (const [q, run] of cumulative) if (run >= want) return q;
    return lastQ;
  };
  /** when home number k of so many went up, if the first ones cover contributions from a to b */
  const bornOf = (k: number, of: number, a: number, b: number) => bornAt(a + ((k + 0.5) / Math.max(1, of)) * (b - a));
  const litFor = (born: number) => (lastQ - born < 4 ? 0.85 : 0.45);
  let houseCount = 0, flatCount = 0;
  const houseBlock = (c: Cell, count: number) => {
    const { x0, z0, turned } = c, across = (turned ? c.d : c.w) - WALK * 2, DEEP = turned ? c.w : c.d, lw = across / 6;
    lawn(c);
    for (let k = 0; k < count; k++) {
      const col = k >> 1, row = k & 1, f = row ? 1 : -1;
      const hw = lw * (0.74 + rnd() * 0.12), hd = Math.min(DEEP / 2 - WALK - 4.4, 8.2 + rnd() * 2), floors = rnd() < 0.42 ? 2 : 1, hh = floors * 3 + 0.3;
      const u = WALK + lw * (col + 0.5), v = row ? DEEP - WALK - 2.2 - hd / 2 : WALK + 2.2 + hd / 2;
      const cx = x0 + (turned ? v : u), cz = z0 + (turned ? u : v), wx = turned ? hd : hw, wz = turned ? hw : hd;
      const slot = w.buildings.length + extras.length, born = bornOf(houseCount, plan.houses, 0, city.commits), wall = C(pick(HOUSE)), tiles = C(pick(TILES));
      houseCount++;
      extras.push({ born, lit: litFor(born) });
      F.house.walls(cx, KERB, cz, wx, hh, wz, STYLES.house.cw, STYLES.house.fh, wall, slot);
      // a pitched roof with its ridge along the length of the house
      const y = KERB + hh, rise = hw * 0.34, o = 0.35, ex = wx / 2 + o, ez = wz / 2 + o;
      if (turned) {
        roofs.quad([cx - ex, y, cz + ez], [cx + ex, y, cz + ez], [cx + ex, y + rise, cz], [cx - ex, y + rise, cz], [0, 0.83, 0.56], 0, 0, 1, 1, tiles, slot);
        roofs.quad([cx + ex, y, cz - ez], [cx - ex, y, cz - ez], [cx - ex, y + rise, cz], [cx + ex, y + rise, cz], [0, 0.83, -0.56], 0, 0, 1, 1, tiles, slot);
        for (const s of [-1, 1]) F.house.fan(s > 0 ? [[cx + wx / 2, y, cz + wz / 2], [cx + wx / 2, y, cz - wz / 2], [cx + wx / 2, y + rise, cz]] : [[cx - wx / 2, y, cz - wz / 2], [cx - wx / 2, y, cz + wz / 2], [cx - wx / 2, y + rise, cz]], [s, 0, 0], wall, slot);
      } else {
        roofs.quad([cx + ex, y, cz + ez], [cx + ex, y, cz - ez], [cx, y + rise, cz - ez], [cx, y + rise, cz + ez], [0.56, 0.83, 0], 0, 0, 1, 1, tiles, slot);
        roofs.quad([cx - ex, y, cz - ez], [cx - ex, y, cz + ez], [cx, y + rise, cz + ez], [cx, y + rise, cz - ez], [-0.56, 0.83, 0], 0, 0, 1, 1, tiles, slot);
        for (const s of [-1, 1]) F.house.fan(s > 0 ? [[cx - wx / 2, y, cz + wz / 2], [cx + wx / 2, y, cz + wz / 2], [cx, y + rise, cz + wz / 2]] : [[cx + wx / 2, y, cz - wz / 2], [cx - wx / 2, y, cz - wz / 2], [cx, y + rise, cz - wz / 2]], [0, 0, s], wall, slot);
      }
      shadowOf(cx, cz, wx, wz, KERB + hh + rise * 0.6);
      footOf(cx, cz, wx, wz, hh, slot);
      // a path from the pavement to the door, and a tree in some back gardens
      const px = x0 + (turned ? (row ? DEEP - WALK - 1.1 : WALK + 1.1) : u), pz = z0 + (turned ? u : row ? DEEP - WALK - 1.1 : WALK + 1.1);
      G.pave.ground(px - (turned ? 1.1 : 0.6), pz - (turned ? 0.6 : 1.1), px + (turned ? 1.1 : 0.6), pz + (turned ? 0.6 : 1.1), KERB + 0.08);
      if (rnd() < 0.5) { const back = DEEP / 2 - f * (0.8 + rnd() * 2), side = u + (rnd() - 0.5) * 3; tree(x0 + (turned ? back : side), z0 + (turned ? side : back), 0.7 + rnd() * 0.4); }
    }
  };

  // ---------- apartment buildings: one for every 200 contributions after the first houses ----------
  const flatBlock = (c: Cell, count: number) => {
    blockGround(c);
    lotsOf(6, c, c.turned).forEach((lot, k) => {
      if (k >= count) return spareLot(lot, spare++);
      const along = lot.fz !== 0, LW = along ? lot.x1 - lot.x0 : lot.z1 - lot.z0, LD = along ? lot.z1 - lot.z0 : lot.x1 - lot.x0;
      const bw = LW - 2.2 - rnd() * 1.2, bd = Math.min(LD - 4.5, 10.5 + rnd() * 2.5), floors = 5 + Math.floor(rnd() * rnd() * 7), h = floors * 3.1 + 0.6;
      const mid = along ? (lot.x0 + lot.x1) / 2 : (lot.z0 + lot.z1) / 2, off = 1.6 + bd / 2;
      const edge = along ? (lot.fz < 0 ? lot.z0 + off : lot.z1 - off) : (lot.fx < 0 ? lot.x0 + off : lot.x1 - off);
      const cx = along ? mid : edge, cz = along ? edge : mid, wx = along ? bw : bd, wz = along ? bd : bw;
      const slot = w.buildings.length + extras.length, born = bornOf(flatCount++, plan.flats, FIRST_HOUSES, Math.max(FIRST_HOUSES, city.commits));
      extras.push({ born, lit: litFor(born) });
      const wall = C(rnd() < 0.24 ? pick(BRICK) : pick(WALLS)), roof = C(pick(FLAT_ROOF));
      part(rnd() < 0.55 ? "flats" : rnd() < 0.7 ? "punched" : "ribbon", null, slot, cx, KERB, cz, wx, h, wz, wall, roof);
      // the stair and lift house on the roof
      part("blank", null, slot, cx + (rnd() - 0.5) * wx * 0.3, KERB + h, cz + (rnd() - 0.5) * wz * 0.3, 3.4, 2.6, 3.4, wall, roof);
      if (rnd() < 0.7) add("tank", new THREE.Vector3(cx + wx * 0.3, KERB + h + 0.45, cz - wz * 0.28), Q, S1, undefined, slot);
      // the shared garden behind
      if (LD - off - bd / 2 > 3) {
        const a = along ? (lot.fz < 0 ? lot.z0 + off + bd / 2 + 1 : lot.z0 + 0.4) : lot.fx < 0 ? lot.x0 + off + bd / 2 + 1 : lot.x0 + 0.4, b = a + LD - off - bd / 2 - 1.4;
        if (along) G.grass.ground(lot.x0, a, lot.x1, b, KERB + 0.08); else G.grass.ground(a, lot.z0, b, lot.z1, KERB + 0.08);
        for (let i = 0; i < 2; i++) { const t = a + 1 + rnd() * Math.max(0.2, b - a - 2), u = (along ? lot.x0 : lot.z0) + 1.5 + rnd() * (LW - 3); tree(along ? u : t, along ? t : u, 0.85 + rnd() * 0.4); }
      }
    });
  };

  const campus = (c: Plot) => {
    blockGround(c);
    const { x0, z0 } = c, cx = x0 + c.w / 2, cz = z0 + c.d / 2, brick = C(BRICK[0]), stone = C("#d8cdb8"), roof = C("#6b5a50");
    const wing = Math.min(21, c.d - 21), wingZ = z0 + c.d - WALK - 1.5 - wing / 2;
    G.grass.ground(x0 + WALK + 11, z0 + WALK + 12, x0 + c.w - WALK - 11, z0 + c.d - WALK - 1, KERB + 0.08);
    // three wings around a lawn, open to the south, and a clock tower over the main door
    part("punched", null, -1, cx, KERB, z0 + WALK + 6.5, 30, 12.4, 9, brick, roof);
    for (const s of [-1, 1]) part("punched", null, -1, cx + s * (c.w / 2 - WALK - 6), KERB, wingZ, 8.5, 9.3, wing, brick, roof);
    part("punched", null, -1, cx, KERB + 12.4, z0 + WALK + 6.5, 5.2, 12.4, 5.2, stone, roof);
    // a pointed roof on the tower
    const ty = KERB + 24.8, tz = z0 + WALK + 6.5, r = 3.9, spire = C("#3f5f58");
    for (let s = 0; s < 4; s++) {
      const a = s * 1.5708 + 0.7854, b = a + 1.5708;
      solid.fan([[cx + Math.cos(b) * r, ty, tz + Math.sin(b) * r], [cx + Math.cos(a) * r, ty, tz + Math.sin(a) * r], [cx, ty + 6, tz]], [Math.cos(a + 0.7854) * 0.8, 0.6, Math.sin(a + 0.7854) * 0.8], spire);
    }
    for (let i = 0; i < 9; i++) tree(cx + (rnd() - 0.5) * (c.w - 34), cz + 4 + (rnd() - 0.5) * (c.d - 26), 0.9 + rnd() * 0.5);
  };

  // ---------- the blocks ----------
  let spare = 0;
  Batch.place = plan.bend;
  for (const cell of plan.cells) {
    const { use } = cell;
    if (use.kind === "repos") {
      blockGround(cell);
      lotsOf(use.lots, cell, cell.turned).forEach((lot, k) => (k < use.items.length ? repoBuilding(use.items[k], lot) : spareLot(lot, spare++)));
    } else if (use.kind === "park") park(cell);
    else if (use.kind === "central") central(cell);
    else if (use.kind === "green") green(cell);
    else if (use.kind === "campus") campus(cell);
  }
  // homes come after the repos: they take the places after them in the life texture
  for (const cell of plan.cells) {
    if (cell.use.kind === "houses") houseBlock(cell, cell.use.count);
    else if (cell.use.kind === "flats") flatBlock(cell, cell.use.count);
  }

  // ---------- streets: lane lines, planted middles on the avenues, crossings ----------
  const mark = (alongZ: boolean, a: number, half: number, b0: number, b1: number, colour = WHITE, y = ROAD_Y + 0.02) =>
    alongZ ? G.marks.ground(a - half, b0, a + half, b1, y, colour) : G.marks.ground(b0, a - half, b1, a + half, y, colour);
  const step = low ? 2.3 : 1.15, bar = low ? 0.55 : 0.28;
  const zebra = (alongZ: boolean, a: number, wd: number, e: number) => { for (let x = -wd / 2 + 0.9; x < wd / 2 - 0.6; x += step) mark(alongZ, a + x + bar, bar, e, e + 2.6); };
  const { hw, hd } = plan;
  for (const { alongZ, at, from, to, width } of plan.streets) {
    // an avenue's planted middle stops where another avenue crosses it
    const crossings = width === AVENUE ? plan.streets.filter((s) => s.alongZ !== alongZ && s.width === AVENUE && s.at > from && s.at < to).map((s) => s.at) : [];
    const clearOf = (t: number, pad: number) => crossings.every((c) => Math.abs(t - c) > AVENUE / 2 + pad);
    if (width === AVENUE) {
      for (let t = from + 3; t < to - 10; t += 8) {
        if (!clearOf(t + 4, 5)) continue;
        if (alongZ) G.grass.ground(at - 1.3, t, at + 1.3, t + 8, ROAD_Y + 0.1); else G.grass.ground(t, at - 1.3, t + 8, at + 1.3, ROAD_Y + 0.1);
        tree(alongZ ? at : t + 4, alongZ ? t + 4 : at, 0.95, "streetTree", ROAD_Y + 0.1);
      }
      for (let t = from + 12; t < to - 8; t += 24) if (clearOf(t, 4)) for (const s of [-1, 1]) lamp(alongZ ? at : t, alongZ ? t : at, alongZ ? s : 0, alongZ ? 0 : s, ROAD_Y + 0.1);
      for (const s of [-1, 1]) for (let t = from + 4; t < to - 6; t += 7.5) if (clearOf(t, 3)) mark(alongZ, at + s * 4.65, 0.09, t, t + 3);
    } else for (let t = from + 4; t < to - 5; t += 7.5) mark(alongZ, at, 0.09, t, t + 3, YELLOW);
    // zebra crossings where the street meets the next one
    zebra(alongZ, at, width, from + 0.5); zebra(alongZ, at, width, to - 3.1);
  }
  for (const s of [-1, 1]) {
    for (let t = -hw + 14; t < hw - 14; t += 7.5) mark(false, s * (hd - STREET / 2), 0.09, t, t + 3);
    for (let t = -hd + 14; t < hd - 14; t += 7.5) mark(true, s * (hw - STREET / 2), 0.09, t, t + 3);
  }
  Batch.place = null;

  // ---------- traffic: every car drives a closed loop, so none appears or disappears at the end of a street ----------
  const bent = (line: [number, number][]) => evenLoop(line.map(([x, z]) => plan.bend.at(x, z)), 3);
  // round each block in the lane beside its kerb; the other way round on the outside of the ring road
  for (const c of plan.cells) circuits.push({ loop: bent(roundRect(c.x0 - 2.8, c.z0 - 2.8, c.x0 + c.w + 2.8, c.z0 + c.d + 2.8, 3.6, 5)), speed: 7 + rnd() * 1.5, perMetre: 1 / 21 });
  circuits.push({ loop: bent(roundRect(-hw + 2.6, -hd + 2.6, hw - 2.6, hd - 2.6, 9, 5).reverse()), speed: 10, perMetre: 1 / 24 });
  // up one side of an avenue and back down the other
  for (const { alongZ, at, from, to, width } of plan.streets) if (width === AVENUE) {
    const line = alongZ ? roundRect(at - 3, from + 1, at + 3, to - 1, 2.8, 5) : roundRect(from + 1, at - 3, to - 1, at + 3, 2.8, 5);
    circuits.push({ loop: bent(line.reverse()), speed: 10.5, perMetre: 1 / 19 });
  }

  // ---------- the railway: a raised line round the outside of the city, with four stations ----------
  if (plan.rail) {
    const { pts, step: gap, length } = plan.rail, N = pts.length, DECK = 7.4, concrete = C("#9c978d"), dark = C("#3a3d42"), stone = C("#b9b1a2"), sleeper = C("#8a857b"), steel = C("#6e7176"), gravel = new Batch();
    const pos = (s: number): [number, number] => { const f = (((s / length) % 1) + 1) % 1 * N, i = Math.floor(f), a = pts[i % N], b = pts[(i + 1) % N], k = f - i; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
    /** a point beside the line: side > 0 is the inland side (the line runs clockwise seen from above) */
    const beside = (s: number, side: number, y: number) => { const a = pos(s - 1), b = pos(s + 1), m = pos(s), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [m[0] - ((b[1] - a[1]) / l) * side, y, m[1] + ((b[0] - a[0]) / l) * side]; };
    const turnAt = (s: number) => { const a = pos(s - 1), b = pos(s + 1); return Math.atan2(b[1] - a[1], b[0] - a[0]); };
    /** a strip along the line from s0 to s1, between two distances beside it: its top, and its edges if it has a thickness */
    const strip = (s0: number, s1: number, in0: number, in1: number, y: number, thick: number, colour: THREE.Color, into = solid) => {
      const n = Math.max(1, Math.round((s1 - s0) / gap));
      for (let i = 0; i < n; i++) {
        const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
        const p0 = beside(a, in0, y), p1 = beside(b, in0, y), q0 = beside(a, in1, y), q1 = beside(b, in1, y), t = turnAt((a + b) / 2), nx = -Math.sin(t), nz = Math.cos(t);
        into.quad(q0, q1, p1, p0, UP, 0, 0, 1, 1, colour);
        if (!thick) continue;
        const dn = (v: number[]) => [v[0], v[1] - thick, v[2]];
        solid.quad(dn(q0), dn(q1), q1, q0, [nx, 0, nz], 0, 0, 1, 1, colour);
        solid.quad(dn(p1), dn(p0), p0, p1, [-nx, 0, -nz], 0, 0, 1, 1, colour);
        solid.quad(dn(p0), dn(p1), dn(q1), dn(q0), [0, -1, 0], 0, 0, 1, 1, colour);
      }
    };
    strip(0, length, -2.1, 2.1, DECK, 1.3, concrete);
    // a bed of gravel between low walls, concrete sleepers, steel rails standing on them
    strip(0, length, -1.72, 1.72, DECK + 0.14, 0, concrete, gravel);
    for (const x of [-2.1, 1.92]) strip(0, length, x, x + 0.18, DECK + 0.62, 0.62, concrete);
    for (const x of [-0.785, 0.715]) strip(0, length, x, x + 0.07, DECK + 0.4, 0.17, steel);
    const STOPS = 4, start = length * 0.585;
    const inStation = (s: number, pad: number) => { for (let k = 0; k < STOPS; k++) { const d = Math.abs(((((s - start - (k * length) / STOPS) % length) + length * 1.5) % length) - length / 2); if (d < pad) return true; } return false; };
    for (let s = 0, every = low ? 1.3 : 0.75; s < length; s += every) {
      const [x, z] = pos(s);
      within(rigid(x, z, turnAt(s)), () => {
        const h = 0.13, y0 = DECK + 0.12, y1 = y0 + 0.1;
        solid.quad([-h, y1, 1.25], [h, y1, 1.25], [h, y1, -1.25], [-h, y1, -1.25], UP, 0, 0, 1, 1, sleeper);
        solid.quad([-h, y0, -1.25], [-h, y0, 1.25], [-h, y1, 1.25], [-h, y1, -1.25], [-1, 0, 0], 0, 0, 1, 1, sleeper);
      });
    }
    for (let s = 0; s < length - 10; s += 24) {
      const [x, z] = pos(s), t = turnAt(s);
      within(rigid(x, z, t), () => {
        solid.box(0, 0, 0, 1.6, DECK - 1.3, 2.2, concrete); shadowOf(0, 0, 24, 4.2, DECK);
        // a mast on the sea side holds the overhead wire
        if (!inStation(s, 32)) { solid.box(0, DECK - 0.6, -2.3, 0.15, 7.1, 0.15, steel); solid.box(0, DECK + 5.95, -1.1, 0.09, 0.09, 2.4, dark, true); solid.box(0, DECK + 5.4, -0.55, 0.05, 0.05, 1.3, dark, true); }
      });
    }
    for (const [y, r] of [[5.36, 0.018], [5.92, 0.012]]) strip(0, length, -r, r, DECK + y, r * 2, dark);
    if (!gravel.empty) { const m = new THREE.MeshStandardMaterial({ color: "#8a8178", roughness: 1 }); m.customProgramCacheKey = () => "gravel"; m.onBeforeCompile = (sh) => weather(sh, true); const g = gravel.mesh(m, "gravel"); g.receiveShadow = true; g.userData.dynamic = true; scene.add(g); }
    // stations: platforms on both sides under a long roof, a hall on the ground at the inland side
    for (let k = 0; k < STOPS; k++) {
      const s = start + (k * length) / STOPS;
      for (const side of [-1, 1]) strip(s - 27, s + 27, side < 0 ? -5.2 : 2.2, side < 0 ? -2.2 : 5.2, DECK + 1.1, 1.8, stone);
      for (const side of [-1, 1]) strip(s - 27, s + 27, side < 0 ? -2.55 : 2.4, side < 0 ? -2.4 : 2.55, DECK + 1.12, 0, C("#d9b13a"));
      strip(s - 24, s + 24, -5.9, 5.9, DECK + 6.6, 0.45, C("#dfe3e6"));
      // under the roof: slim posts, a steel beam across each pair, rows of lamps between them and a few benches
      const lampOn = C(w.P.lamps ? "#fff0d8" : "#e9ecee").clone().multiplyScalar(w.P.lamps ? 1.7 : 0.9);
      for (let t = -21; t <= 21; t += 10.5) {
        const q = pos(s + t);
        within(rigid(q[0], q[1], turnAt(s + t)), () => {
          for (const side of [-4.7, 4.7]) solid.box(0, 0, side, 0.3, DECK + 6.2, 0.3, dark); // x runs along the line here
          solid.box(0, DECK + 5.86, 0, 0.2, 0.3, 11.4, dark, true);
        });
        if (t < 21) { const m = pos(s + t + 5.25); within(rigid(m[0], m[1], turnAt(s + t + 5.25)), () => {
          for (const side of [-3.5, 3.5]) { lights.box(0, DECK + 6.03, side, 7.5, 0.08, 0.16, lampOn, true); solid.box(0, DECK + 1.5, side * 1.28, 2.2, 0.09, 0.5, C("#7a5a3c")); solid.box(0, DECK + 1.1, side * 1.3, 1.7, 0.45, 0.12, dark); }
        }); }
      }
      const [x, z] = pos(s);
      within(rigid(x, z, turnAt(s)), () => { part("ribbon", null, -1, 0, 0.1, 0, 26, DECK - 0.3, 9.4, stone, concrete); shadowOf(0, 0, 48, 11.8, DECK + 6.6); });
    }

    // two trains, always half the line apart, resting at the stations together
    const CARS = 4, LONG = 12.4, stripe = C(languageColour(w.buildings[0] && languageOf(city, w.buildings[0].file.path)));
    const trains = new Crowd(w, bigKit(), { head: 2, tail: 2, car: 2, power: 2 }, 2, [36, 62, 120][w.tier.detail]), KIND = ["head", "power", "car", "tail"] as const;
    const leg = length / STOPS, ride = leg / 21 + 3, wait = 6, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3();
    const progress = (t: number) => {
      const u = (t + 3) / (ride + wait), k = Math.floor(u), f = Math.min(1, Math.max(0, ((u - k) * (ride + wait) - wait) / ride));
      return { s: start + (k + f * f * (3 - 2 * f)) * leg, waiting: f <= 0 || f >= 1, way: f * f * (3 - 2 * f), stop: (((f > 0 ? k + 1 : k) % STOPS) + STOPS) % STOPS };
    };
    const front = ((CARS - 1) / 2) * (LONG + 0.5);
    w.train = makeTrain(w, plan, { pos, length, deck: DECK, progress, leaves: (k) => k * (ride + wait) + wait - 3 - 1.8, round: STOPS * (ride + wait), nose: front + LONG / 2, seat: front });
    const run = (clock: number) => {
      const t = clock + w.train!.shift, s0 = progress(t).s;
      trains.begin(w.eye);
      for (let i = 0; i < CARS * 2; i++) {
        if (!i && w.train!.cab.visible) continue; // whoever rides sits in this one, inside the cab
        const s = s0 + (i < CARS ? 0 : length / 2) - ((i % CARS) - (CARS - 1) / 2) * (LONG + 0.5), a = pos(s - LONG * 0.36), b = pos(s + LONG * 0.36);
        q.setFromAxisAngle(YUP, Math.atan2(b[0] - a[0], b[1] - a[1]) + (i % CARS === CARS - 1 ? Math.PI : 0)); // the last one looks back
        v.set((a[0] + b[0]) / 2, DECK, (a[1] + b[1]) / 2); trains.put(KIND[i % CARS], v, m4.compose(v, q, S1), stripe);
      }
      trains.end();
    };
    run(0);
    w.movers.push((t) => run(t));
  }

  /** a road from the ring road out to a landmark's land */
  const linkRoad = (along: number, into: number) => {
    G.asphalt.ground(-46, along - 4.6, into, along + 4.6, ROAD_Y - 0.01);
    for (let x = -12; x < into - 3; x += 7.5) mark(false, along, 0.09, x, x + 3, YELLOW, ROAD_Y + 0.05);
  };

  // ---------- the stadium: a full bowl under a ring roof, on its own land by the sea ----------
  if (plan.stadium) {
    const site = plan.stadium, [ox, oz] = site.place.at(site.depth / 2, 0), facing = site.place.turn(0, 0) - Math.PI / 2;
    stand("stadium", 260, [{ place: rigid(ox, oz, facing), x: 0, y: ROAD_Y, z: 0 }]);
    within(site.place, () => {
      G.pave.ground(0, -site.length / 2, site.depth, site.length / 2, ROAD_Y);
      for (const s of [-1, 1]) {
        // corners the bowl leaves free: a car park on the city side, lawns towards the sea
        spareLot({ x0: 2, z0: s > 0 ? site.length / 2 - 26 : -site.length / 2 + 7, x1: 22, z1: s > 0 ? site.length / 2 - 7 : -site.length / 2 + 26, fx: 1, fz: 0 }, 1);
        spareLot({ x0: site.depth - 22, z0: s > 0 ? site.length / 2 - 26 : -site.length / 2 + 7, x1: site.depth - 2, z1: s > 0 ? site.length / 2 - 7 : -site.length / 2 + 26, fx: 1, fz: 0 }, 0);
      }
      linkRoad(0, 2);
      for (const s of [-1, 1]) for (let x = 6; x < site.depth - 4; x += 9) { if (Math.abs(x - site.depth / 2) > 17) tree(x, s * (site.length / 2 - 3), 1.2, "tree", ROAD_Y); if (x % 2 && Math.abs(x - site.depth / 2) > 26) lamp(x, s * (site.length / 2 - 6), 0, 0, ROAD_Y); }
    });
    within(rigid(ox, oz, facing), () => {
      const ring = (rx: number, rz: number, y: number, a: number) => [Math.cos(a) * rx, y, Math.sin(a) * rz];
      if (flat) {
        // the bowl's shadow is as round as the bowl
        const place = Batch.place!; Batch.place = null;
        const rim = Array.from({ length: 20 }, (_, i) => { const r = ring(53, 43, 0, (i / 20) * 6.2832), [x, z] = place.at(r[0], r[2]); return [x, KERB + 0.06, z]; });
        rim.forEach((a, i) => { const b = rim[(i + 1) % 20], dx = sdx * 25, dz = sdz * 25; shade.quad(a, b, [b[0] + dx, b[1], b[2] + dz], [a[0] + dx, a[1], a[2] + dz], UP, 0, 0, 0, 0); });
        Batch.place = place;
      }
    });
  }

  // ---------- the port: a quay with cranes, stacks of containers, two sheds and a ship alongside ----------
  if (plan.port) {
    const site = plan.port, L = site.length, D = site.depth;
    within(site.place, () => {
      solid.box(D / 2 - 1, -4, 0, D + 2, 4.35, L, C("#b4b0a7"));
      linkRoad(0, 0);
      const red = "#b2492f", cx = D - 9, ship = Math.min(120, L * 0.7) / 2, atWork: { place: Place; x: number; y: number; z: number; colour: string }[] = [], resting: typeof atWork = [];
      for (let z = -L / 2 + 18; z < L / 2 - 12; z += Math.max(26, L / 4.6)) {
        // cranes beside the ship have their boom down over it, the others keep it lifted
        (Math.abs(z) < ship - 12 ? atWork : resting).push({ place: site.place, x: cx, y: 0.35, z, colour: red });
        add("beacon", new THREE.Vector3(cx + 3.4, 48.8, z));
        for (const x of [-4, -16]) add("pool", new THREE.Vector3(cx + x, 0.42, z), Q, new THREE.Vector3(3.4, 1, 3.4));
        for (const x of [-9, 6]) for (const s of [-1, 1]) shadowOf(cx + x, z + s * 8, 1.3, 1.3, 30);
        for (const s of [-1, 1]) shadowOf(cx - 1.5, z + s * 8, 15, 0.8, 30);
      }
      for (const x of [-9.3, -8.7, 5.7, 6.3]) G.marks.ground(cx + x - 0.06, -L / 2 + 3, cx + x + 0.06, L / 2 - 3, 0.38, C("#4a4643")); // the rails they roll on
      stand("crane", 260, atWork); stand("craneUp", 260, resting);
      // the yard: rows of stacked containers with aisles between
      let row = 0;
      const boxes: typeof atWork = [];
      for (let x = D - 36; x > 26; x -= row % 5 === 4 ? 9.5 : 2.75, row++) for (let z = -L / 2 + 8; z < L / 2 - 14; z += 12.8) {
        const high = Math.floor(rnd() * 5);
        for (let k = 0; k < high; k++) boxes.push({ place: site.place, x, y: 0.35 + k * 2.61, z: z + 6.1, colour: pick(BOXES) });
        if (high > 2) shadowOf(x, z + 6.1, 2.45, 12.2, high * 2.6);
      }
      stand("container", 0, boxes);
      for (const s of [-1, 1]) part("blank", null, -1, 11, 0.35, s * L * 0.27, 15, 9, Math.min(40, L * 0.3), C(pick(SHED)), C("#8d8a86"));
      for (let z = -L / 2 + 10; z < L / 2 - 6; z += 26) lamp(D - 24, z, 0, 0, 0.35);
    });
    const [sx, sz] = site.place.at(D + 11, 0);
    containerShip(w, sx, sz, -site.place.turn(0, 0), Math.min(120, L * 0.7), false);
  }

  // ---------- the airport: on the mainland beside the city; its planes take off, fly round and land ----------
  if (plan.airport) {
    const site = plan.airport, L = site.length, D = site.depth, y = ROAD_Y - 0.02, z0 = -L / 2, z1 = L / 2, taxi = 52, rx = 84, gates = GATES;
    within(site.place, () => {
      G.grass.ground(0, z0, D, z1, y);
      linkRoad(0, 4);
      G.asphalt.ground(rx - 13, z0 + 10, rx + 13, z1 - 10, y + 0.04);
      G.asphalt.ground(taxi - 5, z0 + 14, taxi + 5, z1 - 26, y + 0.04);
      for (const z of [z0 + 14, 0, z1 - 36]) G.asphalt.ground(taxi + 5, z, rx - 13, z + 10, y + 0.04);
      G.asphalt.ground(13, -64, taxi - 5, 64, y + 0.04);
      for (let z = z0 + 42; z < z1 - 46; z += 24) mark(true, rx, 0.45, z, z + 12, WHITE, y + 0.06);
      for (const z of [z0 + 13, z1 - 25]) for (let x = -10; x <= 10; x += 2.5) mark(true, rx + x, 0.7, z, z + 12, WHITE, y + 0.06);
      for (const s of [-1, 1]) mark(true, rx + s * 12, 0.25, z0 + 11, z1 - 11, WHITE, y + 0.06);
      for (let z = z0 + 20; z < z1 - 30; z += 9) mark(true, taxi, 0.12, z, z + 4.5, YELLOW, y + 0.06);
      if (w.P.lamps) { const bright = C("#ffe9b8").clone().multiplyScalar(5); for (let z = z0 + 12; z < z1 - 11; z += 14) for (const s of [-1, 1]) lights.ground(rx + s * 13.6 - 0.45, z, rx + s * 13.6 + 0.45, z + 0.9, y + 0.08, bright); }
      // terminal, control tower, two hangars
      shadowOf(7.8, 0, 19, 92, 11); shadowOf(7.5, -52, 9, 12, 4.6); shadowOf(7.5, TOWER_Z, 4, 4, 30); shadowOf(7.5, TOWER_Z, 9, 9, 33);
      add("beacon", new THREE.Vector3(7.5, y + 38.9, TOWER_Z));
      const sheds = [82, 112].filter((z) => z < z1 - 20);
      if (sheds.length) G.asphalt.ground(26, 68, taxi - 5, sheds[sheds.length - 1] + 14, y + 0.04);
      for (const z of sheds) { shadowOf(15, z, 22, 24, 9.5); footOf(15, z, 22, 24, 9, -1); }
      footOf(7.8, 0, 11, 88, 10, -1);
      const wide = new THREE.Vector3(5, 1, 5); for (const z of [-51, -17, 17, 51]) add("pool", new THREE.Vector3(31, y + 0.1, z), Q, wide); // under the floodlight masts
      stand("airport", 220, [{ place: site.place, x: 0, y, z: 0 }]); stand("hangar", 160, sheds.map((z) => ({ place: site.place, x: 15, y, z })));
      for (const z of gates) shadowOf(32, z, 24, 24, 2.2);
    });
    const heading = -site.place.turn(0, 0);
    const SIZE = 0.8, size = new THREE.Vector3(SIZE, SIZE, SIZE), COLOURS = ["#1c4e80", "#b3272d", "#0f7a6c"].map((c) => new THREE.Color(c));
    const planes = new Crowd(w, bigKit(), { parked: gates.length, taxi: 3, flying: 3 }, [1, 3, 6][w.tier.detail], [40, 90, 190][w.tier.detail], (m) => { m.castShadow = m.name.includes("parked"); });
    const waiting = gates.map((z) => { const [x, wz] = site.place.at(32, z), at = new THREE.Vector3(x, y + 0.04, wz); return { at, m: new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromAxisAngle(YUP, heading - Math.PI / 2), size) }; });

    // One trip, as points in the airport's own frame: [x, height, z, speed there]. Out of the taxiway, along the
    // runway and up, once round the city over the sea, down to the runway again, and back along the taxiway.
    const [ax, az] = site.place.at(0, 0), far = Math.hypot(ax, az), R = plan.reach + 190, up = 150 + plan.reach * 0.3; // high enough to pass over the opening view, not through it
    const trip: [number, number, number, number][] = [[taxi, 0, z0 + 40, 9], [taxi, 0, z0 + 22, 7], [taxi + 14, 0, z0 + 19, 6], [rx - 5, 0, z0 + 21, 6], [rx, 0, z0 + 34, 8], [rx, 0, z0 + 90, 34], [rx, 0, L * 0.1, 56], [rx, 7, L * 0.3, 62], [rx, 48, z1 + 130, 66]];
    for (let k = 0; k <= 8; k++) { const a = 0.95 + (k / 8) * (Math.PI * 2 - 1.9); trip.push([-far + Math.cos(a) * R, k === 0 ? up * 0.8 : k === 8 ? up * 0.72 : up, Math.sin(a) * R, 66]); }
    trip.push([rx, 46, z0 - 230, 60], [rx, 9, z0 - 40, 56], [rx, 0, z0 + 46, 52], [rx, 0, L * 0.1, 26], [rx, 0, z1 - 60, 9], [rx - 4, 0, z1 - 34, 6], [taxi + 14, 0, z1 - 31, 6], [taxi + 1, 0, z1 - 36, 6], [taxi, 0, z1 - 56, 10], [taxi, 0, 0, 13]);
    const curve = new THREE.CatmullRomCurve3(trip.map(([x, h, z]) => { const [wx, wz] = site.place.at(x, z); return new THREE.Vector3(wx, h, wz); }), true, "centripetal");
    // the same trip cut into equal moments of time, so a frame only has to look its moment up
    const FINE = trip.length * 40, path: THREE.Vector3[] = [], clock: number[] = [0];
    for (let i = 0; i <= FINE; i++) {
      const f = (i / FINE) * trip.length, k = Math.floor(f) % trip.length, t = f - Math.floor(f), v = trip[k][3] * (1 - t) + trip[(k + 1) % trip.length][3] * t;
      path.push(curve.getPoint(i / FINE));
      if (path[i].y < 0) path[i].y = 0;
      if (i) clock.push(clock[i - 1] + path[i].distanceTo(path[i - 1]) / v);
    }
    const cycle = clock[FINE], TICKS = Math.round(cycle * 4), when: THREE.Vector3[] = [];
    for (let k = 0, i = 1; k < TICKS; k++) {
      const s = (k / TICKS) * cycle;
      while (clock[i] < s) i++;
      when.push(path[i - 1].clone().lerp(path[i], (s - clock[i - 1]) / Math.max(1e-6, clock[i] - clock[i - 1])));
    }
    const whereAt = (t: number, out: THREE.Vector3) => { const f = (((t / cycle) % 1) + 1) % 1 * TICKS, i = Math.floor(f); return out.copy(when[i % TICKS]).lerp(when[(i + 1) % TICKS], f - i); };
    // three planes; their start times are chosen so that they stay as far from each other as possible
    let lag = [cycle / 3, (cycle * 2) / 3], widest = -1;
    for (let i = 2; i < 22; i++) for (let j = i + 2; j < 23; j++) {
      const a = Math.round((i / 24) * TICKS), b = Math.round((j / 24) * TICKS);
      let near = Infinity;
      for (let k = 0; k < TICKS; k += 3) near = Math.min(near, when[k].distanceToSquared(when[(k + a) % TICKS]), when[k].distanceToSquared(when[(k + b) % TICKS]), when[(k + a) % TICKS].distanceToSquared(when[(k + b) % TICKS]));
      if (near > widest) { widest = near; lag = [(a / TICKS) * cycle, (b / TICKS) * cycle]; }
    }
    // the city's shadows stay where they are, so a plane that moves brings its own
    const under = new THREE.InstancedMesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: planeShadow(), transparent: true, opacity: w.mode === "day" ? 0.55 : w.mode === "evening" ? 0.4 : 0.25, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 3);
    under.name = "under planes"; under.frustumCulled = false; under.userData.dynamic = true; under.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(under);
    const here = new THREE.Vector3(), flat3 = new THREE.Vector3(), behind = new THREE.Vector3(), ahead = new THREE.Vector3(), tilt = new THREE.Euler(0, 0, 0, "YXZ"), q = new THREE.Quaternion(), m4 = new THREE.Matrix4();
    const fly = (t: number) => {
      planes.begin(w.eye); waiting.forEach((g, i) => planes.put("parked", g.at, g.m, COLOURS[(i + 1) % 3]));
      [0, ...lag].forEach((late, i) => {
        const s = t + late + 8;
        whereAt(s, here); whereAt(s - 0.9, behind); whereAt(s + 0.9, ahead);
        const a0 = Math.atan2(here.x - behind.x, here.z - behind.z), a1 = Math.atan2(ahead.x - here.x, ahead.z - here.z), dx = ahead.x - behind.x, dz = ahead.z - behind.z, dy = ahead.y - behind.y;
        const bend = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), flying = Math.min(1, here.y / 30);
        // nose along the way it goes, a little up while climbing, wings leaning into the turn
        const slant = Math.atan2(dy, Math.hypot(dx, dz)); // on the way down the nose stays nearly level, as an airliner's does
        tilt.set(-(slant > 0 ? slant * 0.9 : slant * 0.15 + Math.min(0.05, -slant) * flying), Math.atan2(dx, dz), -bend * 1.6 * flying);
        const kind = here.y > (dy < 0 ? 46 : 14) ? "flying" : "taxi"; // wheels in once it has climbed a little, out again on the way down
        const near = Math.max(0, 1 - here.y / 26), slope = here.y / Math.max(0.25, w.keyDir.y); // gone once it is well up
        under.setMatrixAt(i, m4.compose(flat3.set(here.x - w.keyDir.x * slope, y + 0.09, here.z - w.keyDir.z * slope), q.setFromAxisAngle(YUP, tilt.y), behind.setScalar(SIZE * near)));
        here.y += y + 0.04; planes.put(kind, here, m4.compose(here, q.setFromEuler(tilt), size), COLOURS[i]);
      });
      planes.end(); under.instanceMatrix.needsUpdate = true;
    };
    fly(0);
    w.movers.push((t) => fly(t));
  }

  // ---------- the wind farm: one turbine for every 150 contributions this year, out at sea ----------
  if (plan.turbines > 0) {
    const N = plan.turbines, white = new THREE.MeshStandardMaterial({ color: "#eeeeea", roughness: 0.5 }), hub = 78;
    const blade = new THREE.BoxGeometry(1.5, 34, 0.45).translate(0, 18.4, 0), blades: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(1.5, 1.5, 3.2, 8).rotateX(Math.PI / 2)];
    for (let i = 0; i < 3; i++) blades.push(blade.clone().rotateZ((i * Math.PI * 2) / 3));
    const rotors = new THREE.InstancedMesh(mergeGeometries(blades.map((g) => g.toNonIndexed()))!, white, N);
    rotors.name = "rotors"; rotors.frustumCulled = false; rotors.userData.dynamic = true; rotors.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const face = new THREE.Quaternion().setFromAxisAngle(YUP, 0.86), spots: THREE.Vector3[] = [], phase: number[] = [];
    for (let i = 0; i < N; i++) {
      const rowN = Math.ceil(N / 2), a = 3.7 + (rowN > 1 ? (Math.floor(i / 2) / (rowN - 1)) * 0.62 : 0.3), r = plan.landEdge(a) + 250 + (i % 2) * 110;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.1, hub + 3, low ? 6 : 10), white); mast.position.set(x, hub / 2 - 1.5, z); scene.add(mast);
      const nac = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.2, 8), white); nac.position.set(x, hub, z); nac.quaternion.copy(face); scene.add(nac);
      add("beacon", new THREE.Vector3(x, hub + 2.2, z));
      spots.push(new THREE.Vector3(x, hub, z).add(new THREE.Vector3(0, 0, 5).applyQuaternion(face))); phase.push(rnd() * 6.28);
    }
    scene.add(rotors);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), spin = new THREE.Quaternion(), ZA = new THREE.Vector3(0, 0, 1);
    const turn = (t: number) => {
      for (let i = 0; i < N; i++) { spin.setFromAxisAngle(ZA, phase[i] + t * 0.9); q.copy(face).multiply(spin); rotors.setMatrixAt(i, m4.compose(spots[i], q, S1)); }
      rotors.instanceMatrix.needsUpdate = true;
    };
    turn(0);
    w.movers.push((t) => turn(t));
  }

  // ---------- everything into a few meshes ----------
  // the life texture needs to know how many buildings and houses there are, so it is made here
  const life = (w.life = new Life(w, extras));
  const put = (batch: Batch, mat: THREE.Material, name: string, opts: { cast?: boolean; receive?: boolean; alive?: boolean; order?: number } = {}) => {
    if (batch.empty) return;
    const m = batch.mesh(mat, name);
    m.renderOrder = opts.order || 0;
    m.castShadow = !!opts.cast; m.receiveShadow = opts.receive !== false;
    m.userData.dynamic = true;
    if (opts.alive) m.customDepthMaterial = lifeDepthMaterial(life, false);
    scene.add(m);
  };
  put(G.pave, mats.pavement, "pavements", { order: ORDER.pavement });
  // mown lawns are a fresher green than the rough grass of the shore
  const mown = uneven(mats.grass.clone(), 0.9); mown.color.setRGB(0.5, 0.86, 0.36);
  const lots = uneven(mats.asphalt.clone(), 1);
  put(G.grass, mown, "lawns", { order: ORDER.lawn });
  put(G.asphalt, lots, "tarmac", { order: ORDER.lawn });
  put(G.marks, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), "road-markings", { order: ORDER.marks });
  put(G.water, new THREE.MeshStandardMaterial({ color: w.mode === "day" ? "#3f7f93" : "#1d3a4f", roughness: 0.08, metalness: 0.2, envMapIntensity: 1.6 }), "ponds", { order: ORDER.marks });
  for (const style of Object.keys(F) as StyleName[]) put(F[style], facadeMaterial(w, life, style), `walls-${style}`, { cast: true, alive: true });
  put(roofs, partMaterial(w, life, { roughness: 0.92, roof: true }), "roofs", { cast: true, alive: true });
  put(bands, partMaterial(w, life, { roughness: 0.7, glow: 0.45 }), "language-bands", { alive: true });
  const built = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  built.customProgramCacheKey = () => "weathered"; built.onBeforeCompile = (sh) => weather(sh);
  put(solid, built, "structures", { cast: true });
  put(lights, new THREE.MeshBasicMaterial({ vertexColors: true }), "lights", { receive: false });
  {
    const soft = new THREE.MeshBasicMaterial({ color: "#05070c", transparent: true, opacity: w.mode === "day" ? 0.5 : 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    soft.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, life.uniforms);
      sh.vertexShader = "uniform sampler2D uLife;\nuniform float uLifeN;\nattribute float aBuilding;\nvarying float vNear;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  vNear = uv.y * (aBuilding < -0.5 ? 1.0 : step(0.02, texture2D(uLife, vec2((aBuilding + 0.5) / uLifeN, 0.5)).r));");
      sh.fragmentShader = "varying float vNear;\n" + sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n  diffuseColor.a *= vNear * vNear;");
    };
    put(contact, soft, "contact-shade", { receive: false });
  }
  if (flat) put(shade, new THREE.MeshBasicMaterial({
    color: w.mode === "day" ? "#0d1420" : "#0a0f1e", transparent: true, opacity: w.mode === "day" ? 0.36 : 0.42, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    // each pixel is darkened once, however many shadows overlap there
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
  }), "ground-shadows", { receive: false });
  return { circuits };
}
