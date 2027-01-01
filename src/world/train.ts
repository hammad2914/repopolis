// The train as something to ride: where its front seat is at any moment, the cab around that seat, the street
// signs with the names of the buildings beside the line, and what there is to see on either side.
import * as THREE from "three";
import type { FeatureKey } from "../profile";
import { makeCab, type Dash } from "./cab";
import { hashString, YUP, type World } from "./context";
import type { TownPlan } from "./plan";

/** something to point out on the way; s = how far along the line it is */
export interface Sight { s: number; building?: number; feature?: FeatureKey; homes?: "houses" | "flats" }

export interface Train {
  /** added to the clock: the trains can run slower, faster, or be somewhere else */
  shift: number;
  /** the shift that puts the train at the platform where a ride begins, just before it leaves */
  board: (t: number) => number;
  /** puts the cab where the train is now, and returns how far along the line its nose is */
  seat: (t: number) => number;
  /** is it standing at a station, and which one comes next (or is this) */
  stop: (t: number) => { waiting: boolean; name: string; index: number; way: number };
  /** the display on the desk: speed in km/h, the stops and how far it is to the next one */
  dash: (d: Dash) => void;
  names: string[];
  /** the cab is fetched when someone boards, not before */
  ready: () => Promise<void>;
  /** the group the camera rides in: +z is forwards, the city is on the right */
  cab: THREE.Group;
  /** the signs with names on them: only out while someone rides */
  signs: THREE.Object3D | null;
  sights: Sight[];
  length: number;
}

/** everything about the line that the drawing in town.ts already knows */
export interface Line {
  pos: (s: number) => [number, number];
  length: number;
  deck: number;
  /** how far the train has come at clock time t, whether it stands still, and the number of its next stop */
  progress: (t: number) => { s: number; waiting: boolean; stop: number; way: number };
  /** clock time at which the train is about to leave a stop */
  leaves: (stop: number) => number;
  /** time after which all of this repeats */
  round: number;
  /** from the middle of the train to its nose, and to the driver's seat */
  nose: number; seat: number;
}

/** a building whose middle is this close to the line stands in the first row and gets a sign */
const FIRST_ROW = 47;

export function makeTrain(w: World, plan: TownPlan, line: Line): Train {
  const { pos, length, deck } = line;
  const N = 1200, spots = Array.from({ length: N }, (_, i) => pos((i / N) * length));
  /** the nearest point of the line: how far along, and how far away */
  const near = (x: number, z: number) => {
    let best = 0, d = Infinity;
    spots.forEach(([a, b], i) => { const q = (a - x) ** 2 + (b - z) ** 2; if (q < d) { d = q; best = i; } });
    return { s: (best / N) * length, d: Math.sqrt(d) };
  };

  const sights: Sight[] = [];
  const row: { i: number; s: number }[] = [];
  w.buildings.forEach((b, i) => {
    const n = near(b.top.x, b.top.z);
    if (n.d < FIRST_ROW) { sights.push({ s: n.s, building: i }); row.push({ i, s: n.s }); }
  });
  for (const [key, site] of [["port", plan.port], ["airport", plan.airport], ["stadium", plan.stadium]] as const)
    if (site) { const [x, z] = site.place.at(0, 0); sights.push({ s: near(x, z).s, feature: key }); }
  // the turbines stand in the sea behind the hill, on the far side from the sea front
  if (plan.turbines > 0) { const m = plan.bend.at(0, -plan.hd - 7); sights.push({ s: near(m[0], m[1]).s, feature: "windfarm" }); }
  for (const c of plan.cells) if (c.use.kind === "houses" || c.use.kind === "flats") {
    const [x, z] = plan.bend.at(c.x0 + c.w / 2, c.z0 + c.d / 2), n = near(x, z);
    if (n.d < 60) sights.push({ s: n.s, homes: c.use.kind });
  }

  const signs = row.length ? makeSigns(w, row, pos) : null;
  if (signs) { signs.visible = false; w.scene.add(signs); }

  // stops are numbered the way the train meets them, from the sea front on
  const names = ["Sea Front", plan.airport ? "Airport" : "Marina", "Hillside", plan.port ? "Harbour" : "East Side"];
  const { group: cab, show, ready, face } = makeCab(w, names);
  cab.visible = false;
  w.scene.add(cab);
  const train: Train = {
    shift: 0, cab, signs, sights, length, names, dash: show, ready,
    board: (t) => { const at = line.leaves(3); return at + Math.ceil((t - at) / line.round) * line.round - t; },
    seat: (t) => {
      const { s } = line.progress(t + train.shift), m = s + line.seat;
      // a little ahead of and behind the seat: the cab swings gently into the bends
      const a = pos(m - 7), b = pos(m + 7), p0 = pos(m - 2.5), p1 = pos(m + 2.5);
      cab.position.set((p0[0] + p1[0]) / 2, deck, (p0[1] + p1[1]) / 2);
      cab.quaternion.setFromAxisAngle(YUP, Math.atan2(b[0] - a[0], b[1] - a[1]));
      face();
      return s + line.nose;
    },
    stop: (t) => { const p = line.progress(t + train.shift); return { waiting: p.waiting, name: names[p.stop % 4], index: p.stop % 4, way: p.waiting ? 1 : p.way }; },
  };
  return train;
}

const SIGN_W = 9.6, SIGN_H = 3.6, CELL_W = 512, CELL_H = 192, ACROSS = 4;

/** a name over one or two lines, broken where a reader would break it */
function linesOf(name: string): string[] {
  if (name.length <= 15) return [name];
  const breaks = [...name].map((c, i) => (/[-_. /]/.test(c) && i > 1 && i < name.length - 2 ? i + 1 : -1)).filter((i) => i > 0);
  const mid = name.length / 2, at = breaks.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
  return at ? [name.slice(0, at), name.slice(at)] : [name];
}

/** signs that stand out from the walls over the street, turned towards the coming train; all of them are one mesh */
function makeSigns(w: World, row: { i: number; s: number }[], pos: (s: number) => [number, number]) {
  const rows = Math.ceil(row.length / ACROSS), cv = document.createElement("canvas");
  cv.width = CELL_W * ACROSS; cv.height = CELL_H * rows;
  const g = cv.getContext("2d")!;
  g.textAlign = "center"; g.textBaseline = "middle";
  const P: number[] = [], U: number[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u0: number, v0: number, u1: number, v1: number) => {
    for (const [p, u, v] of [[a, u0, v0], [b, u1, v0], [c, u1, v1], [a, u0, v0], [c, u1, v1], [d, u0, v1]] as [THREE.Vector3, number, number][]) { P.push(p.x, p.y, p.z); U.push(u, v); }
  };
  const flat = new THREE.Vector3(), back = new THREE.Matrix4(), q = new THREE.Vector3();
  row.forEach(({ i, s }, k) => {
    const b = w.buildings[i], cx = (k % ACROSS) * CELL_W, cy = Math.floor(k / ACROSS) * CELL_H;
    // the picture: a dark board with a thin lit edge
    const board = g.createLinearGradient(0, cy, 0, cy + CELL_H);
    board.addColorStop(0, "#1b2740"); board.addColorStop(1, "#0d1424");
    g.fillStyle = board; g.fillRect(cx, cy, CELL_W, CELL_H);
    g.strokeStyle = "#ffd39a"; g.lineWidth = 5; g.strokeRect(cx + 9, cy + 9, CELL_W - 18, CELL_H - 18);
    const lines = linesOf(b.file.path.slice(b.file.path.lastIndexOf("/") + 1)), n = b.file.commits;
    let size = lines.length > 1 ? 56 : 84;
    const font = (px: number) => `600 ${px}px "Bahnschrift", "Segoe UI", system-ui, sans-serif`;
    g.font = font(size);
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    if (widest > CELL_W - 56) { size = Math.floor((size * (CELL_W - 56)) / widest); g.font = font(size); }
    g.fillStyle = "#fff6e6";
    lines.forEach((l, j) => g.fillText(l, cx + CELL_W / 2, cy + (lines.length > 1 ? 50 + j * 55 : 74)));
    g.font = font(36); g.fillStyle = "#ffc67d";
    g.fillText(`${n.toLocaleString("en-US")} commit${n === 1 ? "" : "s"}`, cx + CELL_W / 2, cy + (lines.length > 1 ? 157 : 143));

    // where it hangs: on the wall that faces the line, at about the height of the train
    const [rx, rz] = pos(s), [ax, az] = pos(s - 3), [bx, bz] = pos(s + 3);
    flat.set(rx, 0, rz); if (b.frame) flat.applyMatrix4(b.frame);
    const topOf = Math.max(...b.boxes.slice(0, 6).map((x) => x.max.y));
    const y = Math.min(15.5 + (hashString(b.file.path) % 3) * 1.4, Math.max(SIGN_H / 2 + 3.2, topOf - SIGN_H / 2 - 0.4));
    // of the parts at that height, the one that reaches farthest towards the line
    let wall = -Infinity, alongX = true, sign = 1, px = 0, pz = 0;
    for (const box of b.boxes) {
      if (box.min.y > y + 0.5 || box.max.y < y - 0.5) continue;
      const mx = (box.min.x + box.max.x) / 2, mz = (box.min.z + box.max.z) / 2, dx = flat.x - mx, dz = flat.z - mz;
      const onX = Math.abs(dx) - (box.max.x - box.min.x) / 2 > Math.abs(dz) - (box.max.z - box.min.z) / 2;
      const face = onX ? (dx > 0 ? box.max.x : -box.min.x) : dz > 0 ? box.max.z : -box.min.z;
      if (face <= wall) continue;
      wall = face; alongX = onX; sign = (onX ? dx : dz) > 0 ? 1 : -1;
      px = onX ? sign * face : mx; pz = onX ? mz : sign * face;
    }
    if (wall === -Infinity) return;
    if (b.frame) back.copy(b.frame).invert(); else back.identity();
    const foot = new THREE.Vector3(px, 0, pz).applyMatrix4(back), out = q.set(alongX ? sign : 0, 0, alongX ? 0 : sign).transformDirection(back).clone();
    const go = new THREE.Vector3(bx - ax, 0, bz - az).normalize();
    // across the board, from the wall outwards and a little forwards: its face looks back at the train and slightly at the track
    const across = out.multiplyScalar(0.95).addScaledVector(go, 0.31).normalize(), face = new THREE.Vector3().crossVectors(across, YUP);
    if (face.dot(go) > 0) face.negate();
    const gap = Math.hypot(rx - foot.x, rz - foot.z), W = Math.min(SIGN_W, Math.max(5, gap - 9)), H = (W * SIGN_H) / SIGN_W;
    const corner = (u: number, v: number, f: number) => foot.clone().addScaledVector(across, 0.7 + u * W).addScaledVector(face, f).setY(y + (v - 0.5) * H);
    const u0 = cx / cv.width, u1 = (cx + CELL_W) / cv.width, v1 = 1 - cy / cv.height, v0 = 1 - (cy + CELL_H) / cv.height, du = (u0 + u1) / 2, dv = v0 + 2 / cv.height;
    // the reader stands in front of the face: which end of the board is on the left?
    const right = new THREE.Vector3().crossVectors(YUP, face).dot(across) > 0;
    const [l, r] = right ? [0, 1] : [1, 0];
    quad(corner(l, 0, 0.12), corner(r, 0, 0.12), corner(r, 1, 0.12), corner(l, 1, 0.12), u0, v0, u1, v1);
    quad(corner(r, 0, -0.12), corner(l, 0, -0.12), corner(l, 1, -0.12), corner(r, 1, -0.12), du, dv, du, dv);
    // two arms hold it to the wall
    for (const v of [0.2, 0.8]) for (const f of [0.13, -0.13]) {
      const a = corner(0, v, f).addScaledVector(across, -1.3), e = corner(0.03, v, f), up = new THREE.Vector3(0, 0.22, 0);
      const [m0, m1] = (f > 0) === right ? [a, e] : [e, a];
      quad(m0, m1, m1.clone().add(up), m0.clone().add(up), du, dv, du, dv);
    }
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  mat.color.setScalar(w.mode === "day" ? 1.05 : 1.35);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "signs"; mesh.userData.dynamic = true; mesh.frustumCulled = false;
  mat.addEventListener("dispose", () => tex.dispose());
  return mesh;
}
