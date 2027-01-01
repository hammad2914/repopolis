// Ships and boats: where they lie or sail, and the foam they leave. Their shapes are in craft.ts (small) and big.ts.
import * as THREE from "three";
import type { World } from "./context";
import { bigKit } from "./big";
import { Crowd, makeKit } from "./craft";

let wakeTexture: THREE.Texture | null = null;
function wakeMap() {
  if (!wakeTexture) {
    let s = 3; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const c = document.createElement("canvas"); c.width = 128; c.height = 512; const x2 = c.getContext("2d")!;
    for (let i = 0; i < 2200; i++) {
      const v = rnd(), spread = 6 + v * 58, side = rnd() < 0.5 ? -1 : 1, x = 64 + side * spread * (0.75 + rnd() * 0.25) * (rnd() < 0.3 ? rnd() : 1);
      x2.fillStyle = `rgba(255,255,255,${(1 - v) * 0.5 * rnd()})`; x2.beginPath(); x2.arc(x, v * 512, 1 + rnd() * 2.5, 0, 7); x2.fill();
    }
    wakeTexture = new THREE.CanvasTexture(c); wakeTexture.colorSpace = THREE.SRGBColorSpace;
  }
  return wakeTexture;
}
/** the water round a ship under way, seen from above: foam along its sides, a churned band behind it, two thin arms */
let shipWakeTexture: THREE.Texture | null = null;
const WAKE_LONG = 3.4, WAKE_WIDE = 0.9; // in ship lengths; the ship lies over the first of them
function shipWakeMap() {
  if (!shipWakeTexture) {
    let s = 9; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const c = document.createElement("canvas"); c.width = 256; c.height = 1024; const g = c.getContext("2d")!, per = 1024 / WAKE_LONG, across = 256 / WAKE_WIDE;
    const fleck = (x: number, v: number, r: number, a: number) => { g.fillStyle = `rgba(255,255,255,${a})`; g.beginPath(); g.ellipse(128 + x * across, v * per, r * 0.7, r * 1.6, 0, 0, 7); g.fill(); };
    for (let i = 0; i < 26000; i++) {
      const v = rnd(), m = rnd() < 0.5 ? -1 : 1, t = v * (WAKE_LONG - 1);
      fleck((rnd() + rnd() - 1) * (0.075 + t * 0.035), 0.97 + t, 0.5 + rnd() * 1.3, 0.42 * (1 - v) ** 1.3 * rnd()); // churned by the screw
      if (i % 3 === 0) fleck(m * (0.075 + v * 0.36 - rnd() ** 2 * (0.02 + v * 0.07)), 0.1 + v * 2.2, 0.4 + rnd() * 1.1, 0.34 * (1 - v) ** 1.5 * rnd()); // the wave from the bow
      if (i % 4 === 0) { const z = rnd(), half = 0.078 * Math.min(1, Math.sin(Math.min(1, z / 0.27) * 1.57)) ** 0.8; fleck(m * (half + rnd() ** 2 * 0.014), 0.015 + z * 0.97, 0.5 + rnd(), (z < 0.25 ? 0.6 : 0.25) * rnd()); } // along the sides
    }
    shipWakeTexture = new THREE.CanvasTexture(c); shipWakeTexture.colorSpace = THREE.SRGBColorSpace; shipWakeTexture.anisotropy = 4;
  }
  return shipWakeTexture;
}

/** a container ship: under way, or tied up at a quay */
export function containerShip(w: World, x: number, z: number, heading: number, L: number, moving: boolean) {
  const n = w.boats.filter((b) => b.kind.startsWith("cargo")).length;
  w.boats.push({ kind: (["cargo0", "cargo1", "cargo2"] as const)[n % 3], x, z, heading, L, speed: moving ? 6 : 0, colour: ["#1d3a5f", "#7d2320", "#22533f", "#23272d", "#2b5f86"][n % 5] });
}

/** a passenger ferry going round the island */
export function ferry(w: World, x: number, z: number, heading: number, L: number, colour: string) {
  w.boats.push({ kind: "ferry", x, z, heading, L, speed: 8, colour });
}

const HULLS = ["#fbfbf8", "#fbfbf8", "#f4f2ea", "#16243a", "#fbfbf8", "#7f1d1d", "#1e3d38", "#d9dde0"];
const paintOf = (w: World, x: number, z: number, list: string[]) => list[Math.abs(Math.floor(x * 7.3 + z * 3.1)) % list.length]; // from its place, so the city's other dice stay as they were

/** a motor yacht, moored or under way */
export function yacht(w: World, x: number, z: number, heading: number, L: number, moving: boolean) {
  w.boats.push({ kind: "yacht", x, z, heading, L, speed: moving ? 7 : 0, colour: paintOf(w, x, z, ["#fbfbf8", "#fbfbf8", "#fbfbf8", "#1a2536", "#e3e0d6", "#3a4149"]) });
}

/** a sailing boat: under sail if it has a speed, otherwise moored with its sails stowed */
export function sailboat(w: World, x: number, z: number, heading: number, L: number, speed = 0) {
  w.boats.push({ kind: speed ? "sailing" : "moored", x, z, heading, L, speed, colour: paintOf(w, x, z, HULLS) });
}

const SEA = -0.8;
/** puts every boat on the water, all of them together in a few draws. They rock; those under way sail round the island. */
export function launchBoats(w: World) {
  const all = w.boats; if (!all.length) return;
  const count = (k: string) => all.filter((b) => b.kind === k).length, d = w.tier.detail;
  const crowd = new Crowd(w, makeKit(), { sailing: count("sailing"), moored: count("moored"), yacht: count("yacht") }, [7, 16, 30][d], [46, 75, 120][d], (m) => { m.castShadow = !m.name.includes("sailing"); m.receiveShadow = false; });
  const big = new Crowd(w, bigKit(), { cargo0: count("cargo0"), cargo1: count("cargo1"), cargo2: count("cargo2"), ferry: count("ferry") }, [1, 2, 3][d], [70, 190, 420][d], (m) => { m.castShadow = true; m.receiveShadow = d > 0; });
  const boats = all.map((b, i) => {
    const r = Math.hypot(b.x, b.z), spin = Math.sin(b.heading) * -b.z + Math.cos(b.heading) * b.x >= 0 ? 1 : -1;
    return { ...b, r, spin, a: Math.atan2(b.z, b.x), at: new THREE.Vector3(b.x, SEA, b.z), paint: new THREE.Color(b.colour), beat: 0.8 + ((i * 37) % 11) * 0.04, turn: i * 2.4 };
  });
  // a trail of foam behind those under way, and a little round every hull
  const isBig = (b: { kind: string }) => b.kind === "ferry" || b.kind.startsWith("cargo"), under = boats.filter((b) => b.speed && !isBig(b)), trail = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ map: wakeMap(), transparent: true, depthWrite: false, opacity: w.mode === "night" ? 0.3 : w.mode === "evening" ? 0.6 : 0.85 }), Math.max(1, under.length));
  trail.count = under.length; trail.frustumCulled = false; trail.userData.dynamic = true; trail.name = "wakes"; w.scene.add(trail);
  const sailingBig = boats.filter((b) => b.speed && isBig(b)), churn = new THREE.InstancedMesh(new THREE.PlaneGeometry(WAKE_WIDE, WAKE_LONG).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, 0.5 - WAKE_LONG / 2), new THREE.MeshBasicMaterial({ map: shipWakeMap(), transparent: true, depthWrite: false, opacity: w.mode === "night" ? 0.3 : w.mode === "evening" ? 0.6 : 0.9 }), Math.max(1, sailingBig.length));
  churn.count = sailingBig.length; churn.frustumCulled = false; churn.userData.dynamic = true; churn.name = "ship wakes"; w.scene.add(churn);
  const E = new THREE.Euler(0, 0, 0, "YXZ"), T = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let clock = 0;
  const sail = (dt: number) => {
    clock += dt; crowd.begin(w.eye); big.begin(w.eye); let k = 0, j = 0;
    for (const b of boats) {
      if (b.speed) { b.a += (b.spin * b.speed * dt) / b.r; b.at.set(Math.cos(b.a) * b.r, SEA, Math.sin(b.a) * b.r); b.heading = Math.atan2(-Math.sin(b.a) * b.spin, Math.cos(b.a) * b.spin); }
      if (isBig(b)) { // too heavy to dance: a slow, small roll
        const t = clock * 0.45 + b.turn, lively = b.speed ? 1 : 0.15;
        E.set(Math.sin(t) * 0.004 * lively, b.heading, Math.sin(t * 0.8 + 1) * 0.008 * lively); big.put(b.kind as "ferry", b.at, T.compose(b.at, q.setFromEuler(E), s.setScalar(b.L)), b.paint);
        if (b.speed) churn.setMatrixAt(j++, T.compose(p.set(b.at.x, SEA + 0.1, b.at.z), q.setFromAxisAngle(UP, b.heading), s.set(b.L, 1, b.L)));
        continue;
      }
      const t = clock * b.beat + b.turn, lively = b.kind === "sailing" ? 1 : b.speed ? 0.5 : 0.35, lean = b.kind === "sailing" ? -0.19 : 0; // a boat under sail leans away from the wind
      E.set(Math.sin(t * 0.9) * 0.022 * lively, b.heading, lean + Math.sin(t * 1.17 + 1) * 0.03 * lively); q.setFromEuler(E);
      p.copy(b.at); p.y += Math.sin(t * 1.05) * 0.0075 * b.L * lively;
      crowd.put(b.kind as "yacht", b.at, T.compose(p, q, s.setScalar(b.L)), b.paint);
      if (b.speed) { const wide = b.kind === "yacht" ? 1.1 : 0.55, long = b.kind === "yacht" ? 3.2 : 1.5; p.set(b.at.x, SEA + 0.07, b.at.z); q.setFromAxisAngle(UP, b.heading); s.set(b.L * wide, 1, b.L * long); p.x -= Math.sin(b.heading) * b.L * 0.4; p.z -= Math.cos(b.heading) * b.L * 0.4; trail.setMatrixAt(k++, T.compose(p, q, s)); }
    }
    crowd.end(); big.end(); trail.instanceMatrix.needsUpdate = true; churn.instanceMatrix.needsUpdate = true;
  };
  sail(0);
  w.movers.push((_t, dt) => sail(dt));
}
const UP = new THREE.Vector3(0, 1, 0);
