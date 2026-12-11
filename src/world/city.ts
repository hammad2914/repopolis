// The city: folders become districts laid out as a squarified treemap, files become buildings.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { CityFile } from "../types";
import { add, pickOf, Q, YUP, type Building, type World } from "./context";
import { GREENS } from "./island";
import { boxUV, type Mats } from "./materials";

/** most buildings a city gets; the smallest files of big repos are grouped per folder */
export const MAX_BUILDINGS = 1600;

interface Item { w: number }
interface FileItem extends Item { f: CityFile; group?: CityFile[] }
interface Dir extends Item { name: string; kids: Record<string, Dir>; files: FileItem[] }

const weight = (size: number) => Math.pow(size, 0.33) + 9;

export function cityWeight(files: CityFile[]) {
  return prepare(files).w;
}

/** groups the smallest files when a repo has more than MAX_BUILDINGS, then builds the folder tree */
function prepare(files: CityFile[]) {
  let items: FileItem[];
  if (files.length <= MAX_BUILDINGS) items = files.map((f) => ({ f, w: 0 }));
  else {
    const keep = new Set([...files].sort((a, b) => b.commits - a.commits || b.size - a.size).slice(0, MAX_BUILDINGS - 200));
    items = files.filter((f) => keep.has(f)).map((f) => ({ f, w: 0 }));
    const rest = new Map<string, CityFile[]>();
    for (const f of files) if (!keep.has(f)) {
      const dir = f.path.split("/").slice(0, -1).slice(0, 3).join("/");
      (rest.get(dir) || rest.set(dir, []).get(dir)!).push(f);
    }
    for (const [dir, group] of rest) {
      if (group.length === 1) { items.push({ f: group[0], w: 0 }); continue; }
      const f: CityFile = {
        path: `${dir ? dir + "/" : ""}(${group.length} smaller files)`,
        size: group.reduce((s, g) => s + g.size, 0),
        commits: Math.max(...group.map((g) => g.commits)),
        born: group.reduce((m, g) => (g.born < m ? g.born : m), group[0].born),
        last: group.reduce((m, g) => (g.last > m ? g.last : m), group[0].last),
        top: group[0].top,
      };
      items.push({ f, group, w: 0 });
    }
  }
  const root: Dir = { name: "", kids: {}, files: [], w: 0 };
  for (const it of items) {
    const parts = it.f.path.split("/");
    let n = root;
    for (const p of parts.slice(0, -1)) n = n.kids[p] ||= { name: p, kids: {}, files: [], w: 0 };
    n.files.push(it);
  }
  const weigh = (n: Dir): number => (n.w = n.files.reduce((s, it) => s + (it.w = weight(it.f.size)), 0) + Object.values(n.kids).reduce((s, k) => s + weigh(k), 0));
  weigh(root);
  return root;
}

type Cell<T> = [T, number, number, number, number];
function squarify<T extends Item>(items: T[], x: number, y: number, w: number, h: number, out: Cell<T>[]) {
  items = items.filter((i) => i.w > 0).sort((a, b) => b.w - a.w);
  const total = items.reduce((s, i) => s + i.w, 0), k = (w * h) / total;
  let rest = items.map((item) => ({ item, a: item.w * k }));
  const worst = (row: { a: number }[], s: number) => {
    const sum = row.reduce((t, r) => t + r.a, 0), mx = Math.max(...row.map((r) => r.a)), mn = Math.min(...row.map((r) => r.a));
    return Math.max((s * s * mx) / (sum * sum), (sum * sum) / (s * s * mn));
  };
  while (rest.length) {
    const s = Math.min(w, h);
    const row = [rest[0]];
    let best = worst(row, s);
    for (let i = 1; i < rest.length; i++) { const n = worst([...row, rest[i]], s); if (n > best) break; row.push(rest[i]); best = n; }
    const sum = row.reduce((t, r) => t + r.a, 0);
    if (w >= h) { const cw = sum / h; let cy = y; for (const r of row) { const ch = r.a / cw; out.push([r.item, x, cy, cw, ch]); cy += ch; } x += cw; w -= cw; }
    else { const ch = sum / w; let cx = x; for (const r of row) { const cw = r.a / ch; out.push([r.item, cx, y, cw, ch]); cx += cw; } y += ch; h -= ch; }
    rest = rest.slice(row.length);
  }
}

/** how recently a file changed, 4 = within a year … 0 = untouched for 8+ years */
export const ageLevel = (w: World, last: string) => {
  const y = (w.now - Date.parse(last)) / 3.156e10;
  return y < 1 ? 4 : y < 2 ? 3 : y < 4 ? 2 : y < 8 ? 1 : 0;
};
const LIT = [0.04, 0.14, 0.34, 0.6, 0.82];
const faceQ = [0, Math.PI / 2, Math.PI, -Math.PI / 2].map((a) => new THREE.Quaternion().setFromAxisAngle(YUP, a));
const CAR_COLS = ["#f2f2ef", "#f2f2ef", "#c9ccd1", "#1d1f24", "#1d1f24", "#7d838c", "#9b1d20", "#1f3c6e", "#e8e2d2", "#2f4a3a", "#f2c230"];

export function buildCity(w: World, mats: Mats) {
  const { SIZE, ROAD, scene, rnd, P } = w;
  const tree = prepare(w.city.files);
  const districts: Cell<Dir>[] = [];
  squarify([...Object.values(tree.kids), { name: "(root)", kids: {}, files: tree.files, w: tree.files.reduce((s, f) => s + f.w, 0) }], -SIZE / 2, -SIZE / 2, SIZE, SIZE, districts);

  // every building side and roof is collected per material, then merged: a few draws for the whole city
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const partCache = new Map<string, { sides: THREE.BufferGeometry; top: THREE.BufferGeometry }>();
  const boxParts = (bw: number, bh: number, bd: number) => {
    const key = `${bw.toFixed(2)}|${bh.toFixed(2)}|${bd.toFixed(2)}`;
    let p = partCache.get(key);
    if (!p) {
      // BoxGeometry faces in order: +x, -x, +y, -y, +z, -z (6 indices each); the bottom is never seen
      const box = boxUV(new THREE.BoxGeometry(bw, bh, bd), bw, bh, bd), idx = box.index!.array;
      const sub = (ranges: [number, number][]) => {
        const g = box.clone();
        g.setIndex(ranges.flatMap(([a, b]) => Array.from(idx.slice(a, b))));
        g.clearGroups();
        return g.toNonIndexed();
      };
      p = { sides: sub([[0, 12], [24, 36]]), top: sub([[12, 18]]) };
      partCache.set(key, p);
    }
    return p;
  };
  const put = (mat: THREE.Material, g: THREE.BufferGeometry, x: number, y: number, z: number) => {
    (parts.get(mat) || parts.set(mat, []).get(mat)!).push(g.clone().translate(x, y, z));
  };
  const building = (it: FileItem, cx: number, cz: number, bw: number, bd: number) => {
    const f = it.f, h = 2.5 + Math.sqrt(f.commits) * 2.0;
    const lit = P.lit ? LIT[ageLevel(w, f.last)] : 0;
    const tower = h > 22, tiers = h > 45 ? 3 : h > 22 ? 2 : 1;
    const wallMat = pickOf(w, mats.walls);
    const b: Building = { file: f, group: it.group, top: new THREE.Vector3(), boxes: [] };
    let y = 0, tw = bw, td = bd;
    for (let t = 0; t < tiers; t++) {
      const th = tiers === 1 ? h : t === 0 ? h * 0.55 : t === 1 ? h * (tiers === 2 ? 0.45 : 0.3) : h * 0.15;
      const mat = tower ? (rnd() < 0.7 ? mats.glass : mats.glassCopper) : wallMat;
      const { sides, top } = boxParts(tw, th, td);
      put(mat, sides, cx, y + th / 2, cz);
      put(mats.roof, top, cx, y + th / 2, cz);
      b.boxes.push(new THREE.Box3(new THREE.Vector3(cx - tw / 2, y, cz - td / 2), new THREE.Vector3(cx + tw / 2, y + th, cz + td / 2)));
      if (!tower) {
        // real windows: recessed dark glass panes; the lit ones glow warm
        const sides: [number, number, number][] = [[0, td / 2, tw], [tw / 2, 0, td], [0, -td / 2, tw], [-tw / 2, 0, td]];
        sides.forEach(([ox, oz, len], s) => {
          const cols = Math.max(1, Math.floor(len / 1.05)), rows = Math.max(1, Math.floor(th / 1.15) - 1), step = len / cols;
          for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
            const local = new THREE.Vector3(-len / 2 + step * (k + 0.5), 0, 0.03).applyQuaternion(faceQ[s]);
            add(w, rnd() < lit ? "winLit" : "win", new THREE.Vector3(cx + ox + local.x, y + 1.25 + r * 1.15, cz + oz + local.z), faceQ[s], new THREE.Vector3(0.5, 0.68, 1), rnd());
          }
          // shopfront band at street level
          if (t === 0) add(w, "shop", new THREE.Vector3(cx + ox, 0.62, cz + oz).add(new THREE.Vector3(0, 0, 0.04).applyQuaternion(faceQ[s])), faceQ[s], new THREE.Vector3(len * 0.86, 0.9, 1));
        });
      }
      y += th; tw *= 0.8; td *= 0.8;
    }
    // roof clutter: water tanks and AC units
    for (let i = 0, n = Math.max(1, Math.floor((tw * td) / 10)); i < n; i++) {
      const p = new THREE.Vector3(cx + (rnd() - 0.5) * tw * 0.7, y, cz + (rnd() - 0.5) * td * 0.7);
      if (rnd() < 0.5) add(w, "tank", p.clone().setY(y + 0.45));
      else add(w, "ac", p.clone().setY(y + 0.25), Q, new THREE.Vector3(0.6 + rnd() * 0.6, 0.5, 0.5 + rnd() * 0.5));
    }
    if (h > 40) { add(w, "mast", new THREE.Vector3(cx, y + 2, cz)); add(w, "beacon", new THREE.Vector3(cx, y + 4.1, cz)); }
    b.top.set(cx, y, cz);
    w.buildings.push(b);
  };
  const fill = (node: Dir, x: number, z: number, fw: number, fd: number) => {
    if (fw <= 0.5 || fd <= 0.5) return;
    const cells: Cell<Item>[] = [];
    squarify<Item>([...Object.values(node.kids), ...node.files], x, z, fw, fd, cells);
    for (const [it, cx, cz, cw, cd] of cells) {
      if ("f" in it) building(it as FileItem, cx + cw / 2, cz + cd / 2, Math.max(cw - 1.8, 0.9), Math.max(cd - 1.8, 0.9));
      else fill(it as Dir, cx + 1.2, cz + 1.2, cw - 2.4, cd - 2.4);
    }
  };

  // blocks, streets, lamps and street trees, then the buildings on each block
  const lanes: [number, number, number, number][] = []; // centre lines of the avenues
  for (const [dn, x, z, dw, dd] of districts) {
    const bw = dw - ROAD, bd = dd - ROAD;
    if (bw <= 1 || bd <= 1) continue;
    const blk = new THREE.Mesh(boxUV(new THREE.BoxGeometry(bw, 0.3, bd), bw, 0.3, bd), mats.block);
    blk.position.set(x + dw / 2, 0.2, z + dd / 2); blk.receiveShadow = true; scene.add(blk);
    const x0 = x + ROAD / 2, z0 = z + ROAD / 2, x1 = x + dw - ROAD / 2, z1 = z + dd - ROAD / 2, r2 = ROAD / 2;
    lanes.push([x0 - r2, z1 + r2, x1 + r2, z1 + r2], [x1 + r2, z0 - r2, x1 + r2, z1 + r2], [x0 - r2, z0 - r2, x1 + r2, z0 - r2], [x0 - r2, z0 - r2, x0 - r2, z1 + r2]);
    const edge: [number, number, number, number, number][] = [[x0, z1, x1, z1, 0], [x1, z0, x1, z1, 1], [x0, z0, x1, z0, 2], [x0, z0, x0, z1, 3]];
    for (const [ax, az, bx, bz, side] of edge) {
      const L = Math.hypot(bx - ax, bz - az), out = [[0, 0.5], [0.5, 0], [0, -0.5], [-0.5, 0]][side];
      for (let t = 3; t < L - 2; t += 7.5) {
        const px = ax + (bx - ax) * (t / L), pz = az + (bz - az) * (t / L);
        add(w, "pole", new THREE.Vector3(px + out[0], 1.4, pz + out[1]));
        add(w, "lampHead", new THREE.Vector3(px + out[0] * 2.4, 2.75, pz + out[1] * 2.4));
        add(w, "pool", new THREE.Vector3(px + out[0] * 3, 0.14, pz + out[1] * 3));
        const tt = t + 3.7;
        if (tt < L - 2) add(w, "streetTree", new THREE.Vector3(ax + (bx - ax) * (tt / L) + out[0] * 0.2, 0, az + (bz - az) * (tt / L) + out[1] * 0.2), Q, new THREE.Vector3(0.9, 0.8 + rnd() * 0.5, 0.9), pickOf(w, GREENS));
      }
    }
    fill(dn.name === "(root)" ? { ...dn, kids: {} } : dn, x0 + 2.4, z0 + 2.4, x1 - x0 - 4.8, z1 - z0 - 4.8);
  }
  for (const [mat, list] of parts) {
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }

  // cars: shaped bodies, glass cabins, wheels; head and tail lights
  const S1 = new THREE.Vector3(1, 1, 1);
  for (const [ax, az, bx, bz] of lanes) {
    const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
    for (let i = 0, n = Math.floor((L / 5.5) * (0.5 + rnd() * 0.6)); i < n; i++) {
      const dir = rnd() < 0.5 ? 1 : -1, t = 2 + rnd() * (L - 4), lane = dir * (rnd() < 0.5 ? 0.95 : 2.1);
      const p = new THREE.Vector3(ax + dx * t - dz * lane, 0.12, az + dz * t + dx * lane);
      const q = new THREE.Quaternion().setFromAxisAngle(YUP, Math.atan2(dx * dir, dz * dir));
      if (rnd() < 0.035) {
        add(w, "bus", p, q, S1, pickOf(w, ["#f4f1ea", "#c8372d", "#1f5d8c"])); add(w, "busGlass", p, q);
        add(w, "head", p.clone().add(new THREE.Vector3(0, 0.55, 2.62).applyQuaternion(q)), q, new THREE.Vector3(1.3, 1, 1));
        add(w, "tail", p.clone().add(new THREE.Vector3(0, 0.55, -2.62).applyQuaternion(q)), q, new THREE.Vector3(1.3, 1, 1));
        continue;
      }
      const sc = rnd() < 0.3 ? new THREE.Vector3(1.06, 1.22, 1.08) : S1;
      add(w, "car", p, q, sc, pickOf(w, CAR_COLS));
      add(w, "head", p.clone().add(new THREE.Vector3(0, 0.34 * sc.y, 0.84).applyQuaternion(q)), q);
      add(w, "tail", p.clone().add(new THREE.Vector3(0, 0.4 * sc.y, -0.83).applyQuaternion(q)), q);
    }
  }
}
