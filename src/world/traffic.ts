// Cars and buses driving the avenues. Every car keeps to its own lane at that lane's speed,
// so cars in a lane never run into each other; at the end of a street a car comes back in at the other end.
import * as THREE from "three";
import { NOREFLECT_LAYER, pickOf, YUP, type World } from "./context";
import { carModels } from "./instances";
import type { Loop } from "./plan";

type Part = [THREE.BufferGeometry, THREE.Material];
const CAR_COLS = ["#f2f2ef", "#f2f2ef", "#c9ccd1", "#1d1f24", "#1d1f24", "#7d838c", "#9b1d20", "#1f3c6e", "#e8e2d2", "#2f4a3a", "#f2c230"];
const BUS_COLS = ["#f4f1ea", "#c8372d", "#1f5d8c"];
/** metres per second for the inner and outer lane: slow enough to read from up high */
const LANE_SPEED = [7.5, 10];

interface Car { ax: number; az: number; dx: number; dz: number; L: number; t: number; v: number; off: number; q: THREE.Quaternion; s: THREE.Vector3; bus: boolean; i: number; loop?: Loop }

/** a closed line cars follow round and round (round a block, the ring road, up and down an avenue) */
export interface Circuit { loop: Loop; speed: number; perMetre: number }

/** a street's centre line, and its kind: 0 = file-city street, 1 = town street (one lane each way), 2 = town avenue (two lanes each way, planted middle) */
export type Lane = [number, number, number, number, number?];
/** how far from the centre line the inner and outer lanes run, per kind */
const LANE_OFF = [[0.95, 2.1], [2.0, 2.0], [3.0, 6.3]];

export function buildTraffic(w: World, lanesIn: Lane[], circuits: Circuit[] = []) {
  const { rnd } = w;
  // the same street is listed by the blocks on both sides of it; keep it once
  const seen = new Set<string>(), lanes: typeof lanesIn = [];
  for (const l of lanesIn) {
    const [a, b, c, d] = l.slice(0, 4).map((v) => Math.round(v! * 2) / 2);
    const key = a < c || (a === c && b <= d) ? `${a},${b},${c},${d}` : `${c},${d},${a},${b}`;
    if (!seen.has(key)) { seen.add(key); lanes.push(l); }
  }
  const cars: Car[] = [], buses: Car[] = [], carCols: string[] = [], busCols: string[] = [];
  const share = [0.5, 0.8, 1][w.tier.detail];
  for (const [ax, az, bx, bz, kind = 0] of lanes) {
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 8) continue;
    const dx = (bx - ax) / L, dz = (bz - az) / L;
    // town streets carry fewer cars per metre than the packed avenues of a file city
    const density = kind === 0 ? 1 / 5.5 : kind === 1 ? 1 / 26 : 1 / 11;
    for (let i = 0, n = Math.floor(L * density * (0.5 + rnd() * 0.6) * share * (kind ? 0.4 + 0.6 * w.P.cars : 1)); i < n; i++) {
      const dir = rnd() < 0.5 ? 1 : -1, outer = kind !== 1 && rnd() < 0.5 ? 1 : 0;
      const c: Car = {
        ax, az, dx: dx * dir, dz: dz * dir, L, t: rnd() * L, v: LANE_SPEED[outer], off: LANE_OFF[kind][outer], // the side flips with the direction
        q: new THREE.Quaternion().setFromAxisAngle(YUP, Math.atan2(dx * dir, dz * dir)),
        s: new THREE.Vector3(1, 1, 1), bus: rnd() < 0.035, i: 0,
      };
      if (dir < 0) { c.ax = bx; c.az = bz; } // drive from the other end
      if (c.bus) { c.i = buses.length; buses.push(c); busCols.push(pickOf(w, BUS_COLS)); continue; }
      if (rnd() < 0.3) c.s.set(1.06, 1.22, 1.08); // SUV
      c.i = cars.length; cars.push(c); carCols.push(pickOf(w, CAR_COLS));
    }
  }

  for (const { loop, speed, perMetre } of circuits) {
    const n = Math.max(1, Math.round(loop.length * perMetre * share * (0.45 + 0.55 * w.P.cars) * (0.7 + rnd() * 0.6))), slot = loop.length / n;
    for (let i = 0; i < n; i++) {
      // each car has its own stretch of the loop to start in, so no two start on top of each other
      const c: Car = { ax: 0, az: 0, dx: 0, dz: 0, L: loop.length, t: (i + 0.2 + rnd() * 0.5) * slot, v: speed, off: 0, q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1), bus: slot > 14 && rnd() < 0.035, i: 0, loop };
      if (c.bus) { c.i = buses.length; buses.push(c); busCols.push(pickOf(w, BUS_COLS)); continue; }
      if (rnd() < 0.3) c.s.set(1.06, 1.22, 1.08);
      c.i = cars.length; cars.push(c); carCols.push(pickOf(w, CAR_COLS));
    }
  }

  const specs = carModels(w);
  const meshes: Record<string, THREE.InstancedMesh[]> = {};
  const make = (key: string, n: number, cols?: string[]) => {
    const spec = specs[key], parts = (Array.isArray(spec[0]) ? spec : [spec]) as Part[];
    meshes[key] = parts.map(([geo, mat], pi) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
      im.count = n;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (cols && pi === 0) cols.forEach((c, i) => im.setColorAt(i, new THREE.Color(c)));
      im.frustumCulled = false; // cars move across the whole city
      im.castShadow = false; // the shadow map is only redrawn when buildings change, so moving things don't cast
      im.receiveShadow = true;
      im.layers.set(NOREFLECT_LAYER);
      im.userData.dynamic = true;
      w.scene.add(im);
      return im;
    });
  };
  make("car", cars.length, carCols);
  make("bus", buses.length, busCols);
  make("busGlass", buses.length);
  make("head", cars.length + buses.length);
  make("tail", cars.length + buses.length);
  for (const im of [...meshes.head, ...meshes.tail]) { im.castShadow = false; }

  const M = new THREE.Matrix4(), O = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3();
  const offs = {
    carHead: new THREE.Vector3(0, 0.34, 0.84), carTail: new THREE.Vector3(0, 0.4, -0.83),
    busHead: new THREE.Vector3(0, 0.55, 2.62), busTail: new THREE.Vector3(0, 0.55, -2.62),
  };
  const lightScale = new THREE.Vector3(1, 1, 1), busLightScale = new THREE.Vector3(1.3, 1, 1);
  const place = (c: Car, body: THREE.InstancedMesh[], lightIndex: number, head: THREE.Vector3, tail: THREE.Vector3, ls: THREE.Vector3) => {
    if (c.loop) {
      const { pts, step } = c.loop, f = c.t / step, i = Math.floor(f) % pts.length, a = pts[i], b = pts[(i + 1) % pts.length], e = pts[(i + 2) % pts.length], k = f - Math.floor(f);
      P.set(a[0] + (b[0] - a[0]) * k, 0.12, a[1] + (b[1] - a[1]) * k);
      // facing eases from this stretch to the next, so cars turn round corners instead of snapping
      c.q.setFromAxisAngle(YUP, Math.atan2((b[0] - a[0]) * (1 - k) + (e[0] - b[0]) * k, (b[1] - a[1]) * (1 - k) + (e[1] - b[1]) * k));
    } else P.set(c.ax + c.dx * c.t - c.dz * c.off, 0.12, c.az + c.dz * c.t + c.dx * c.off);
    M.compose(P, c.q, c.s);
    for (const im of body) im.setMatrixAt(c.i, M);
    S.copy(head).multiply(c.s).applyQuaternion(c.q).add(P);
    meshes.head[0].setMatrixAt(lightIndex, O.compose(S, c.q, ls));
    S.copy(tail).multiply(c.s).applyQuaternion(c.q).add(P);
    meshes.tail[0].setMatrixAt(lightIndex, O.compose(S, c.q, ls));
  };
  const busBody = [...meshes.bus, ...meshes.busGlass];
  const update = (dt: number) => {
    for (const c of cars) { c.t = (c.t + c.v * dt) % c.L; place(c, meshes.car, c.i, offs.carHead, offs.carTail, lightScale); }
    for (const c of buses) { c.t = (c.t + c.v * (c.loop ? 1 : 0.85) * dt) % c.L; place(c, busBody, cars.length + c.i, offs.busHead, offs.busTail, busLightScale); }
    for (const list of Object.values(meshes)) for (const im of list) im.instanceMatrix.needsUpdate = true;
  };
  update(0);
  w.movers.push((_t, dt) => update(dt));
  return { cars: cars.length, buses: buses.length };
}
