// Ships and boats, built from lofted hulls rather than boxes.
import * as THREE from "three";
import { M, Q, S1, V, pickOf, shared, type World } from "./context";
import { mergeGroup } from "./merge";

/** hull lofted from cross-sections: flat sides and bottom, a pointed bow that rises a little */
function hullGeometry(L: number, B: number, top: number, bottom: number, bowLen = 0.25, fine = 1.6) {
  // cross-sections along the hull and points around each: far fewer on weak graphics cards (there are ~100 boats)
  const NL = [12, 24, 48][cur.tier.detail], NS = [5, 8, 16][cur.tier.detail], pos: number[] = [], idx: number[] = [];
  const halfW = (t: number) => {
    if (t > 1 - bowLen) { const u = (t - (1 - bowLen)) / bowLen; return (B / 2) * Math.pow(Math.max(0, 1 - Math.pow(u, fine)), 0.75); }
    if (t < 0.05) return (B / 2) * (0.9 + 2 * t);
    return B / 2;
  };
  const tops: [number, number, number][] = [];
  for (let i = 0; i <= NL; i++) {
    const t = i / NL, z = (t - 0.5) * L, w = Math.max(halfW(t), 0.002);
    const tp = top + (t > 0.75 ? Math.pow((t - 0.75) / 0.25, 2) * (top - bottom) * 0.25 : 0);
    tops.push([w, tp, z]);
    for (let k = 0; k <= NS; k++) {
      const a = -Math.PI / 2 + (Math.PI * k) / NS;
      pos.push(w * Math.sin(a), tp - (tp - bottom) * Math.pow(Math.cos(a), 0.28), z);
    }
  }
  for (let i = 0; i < NL; i++) for (let k = 0; k < NS; k++) {
    const p = i * (NS + 1) + k, q = p + NS + 1;
    idx.push(p, p + 1, q, q, p + 1, q + 1);
  }
  const deck = pos.length / 3; // deck
  for (const [w, tp, z] of tops) pos.push(-w, tp - 0.02, z, w, tp - 0.02, z);
  for (let i = 0; i < NL; i++) { const p = deck + i * 2; idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
  const c0 = pos.length / 3; // flat stern (transom)
  pos.push(0, (top + bottom) / 2, -L / 2);
  for (let k = 0; k < NS; k++) idx.push(c0, k + 1, k);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

let cur: World;
const shipMat = (c: string, r = 0.5, m = 0.2) => shared(cur, `ship${c}${r}${m}`, () => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, side: THREE.DoubleSide }));

/** window strips: a canvas of small panes, some lit at dusk and night */
function windowTex(w: World, cols: number, rows: number, litShare: number, frame = "#e9e6df") {
  const c = document.createElement("canvas"); c.width = cols * 8; c.height = rows * 12; const g = c.getContext("2d")!;
  g.fillStyle = frame; g.fillRect(0, 0, c.width, c.height);
  const e = document.createElement("canvas"); e.width = c.width; e.height = c.height; const q = e.getContext("2d")!;
  q.fillStyle = "#000"; q.fillRect(0, 0, e.width, e.height);
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    g.fillStyle = "#1c2633"; g.fillRect(k * 8 + 1, r * 12 + 3, 6, 6);
    if (w.rnd() < litShare) { q.fillStyle = "#ffcf8a"; q.fillRect(k * 8 + 1, r * 12 + 3, 6, 6); }
  }
  const a = new THREE.CanvasTexture(c), b = new THREE.CanvasTexture(e);
  a.colorSpace = b.colorSpace = THREE.SRGBColorSpace;
  return [a, b] as const;
}

function block(g: THREE.Group, w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m);
  return m;
}

function navLights(w: World, g: THREE.Group, L: number, B: number, top: number, mastH: number) {
  if (!w.P.lamps || w.tier.detail === 0) return;
  const s = Math.max(0.12, L * 0.006);
  const dot = (c: string, x: number, y: number, z: number) => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(s, 6, 4), shared(w, `nav${c}`, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3) })));
    l.position.set(x, y, z); g.add(l);
  };
  dot("#ff3a2a", -B / 2, top + 0.4, L * 0.15); dot("#3aff7a", B / 2, top + 0.4, L * 0.15);
  dot("#fff4dd", 0, mastH, L * 0.38); dot("#fff4dd", 0, top + 0.6, -L / 2);
}

let wakeTexture: THREE.Texture | null = null;
function wake(w: World, g: THREE.Group, L: number, B: number, len: number) {
  if (!wakeTexture) {
    let s = 3; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const c = document.createElement("canvas"); c.width = 128; c.height = 512; const x2 = c.getContext("2d")!;
    for (let i = 0; i < 2200; i++) {
      const v = rnd(), spread = 6 + v * 58, side = rnd() < 0.5 ? -1 : 1, x = 64 + side * spread * (0.75 + rnd() * 0.25) * (rnd() < 0.3 ? rnd() : 1);
      x2.fillStyle = `rgba(255,255,255,${(1 - v) * 0.5 * rnd()})`; x2.beginPath(); x2.arc(x, v * 512, 1 + rnd() * 2.5, 0, 7); x2.fill();
    }
    wakeTexture = new THREE.CanvasTexture(c); wakeTexture.colorSpace = THREE.SRGBColorSpace;
  }
  const geo = new THREE.PlaneGeometry(B * 4.5, len); geo.rotateX(-Math.PI / 2); geo.rotateY(Math.PI);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: wakeTexture, transparent: true, depthWrite: false, opacity: w.mode === "night" ? 0.35 : 0.9 }));
  m.position.set(0, -0.72, -L / 2 - len / 2 + 1); g.add(m);
}

/**
 * Moving ships sail a circle around the island through their starting point, at sea speed.
 * Their heading follows the circle; the direction (clockwise or not) comes from their starting heading.
 */
function place(w: World, g: THREE.Group, x: number, z: number, heading: number, speed: number) {
  if (speed) mergeGroup(g);
  g.position.set(x, 0, z); g.rotation.y = heading; w.scene.add(g);
  if (speed) {
    g.userData.dynamic = true; // keeps its own meshes so it can move
    const r = Math.hypot(x, z), fwd = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const spin = fwd.x * -z + fwd.z * x >= 0 ? 1 : -1; // matches the side the ship was pointing
    let a = Math.atan2(z, x);
    const step = (dt: number) => {
      a += (spin * speed * dt) / r;
      g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      g.rotation.y = Math.atan2(-Math.sin(a) * spin, Math.cos(a) * spin);
    };
    step(0);
    w.movers.push((_t, dt) => step(dt));
  }
  return g;
}

export function containerShip(w: World, x: number, z: number, heading: number, L: number, moving: boolean) {
  cur = w;
  const g = new THREE.Group(), B = L * 0.15, top = L * 0.045, bottom = -L * 0.06;
  g.add(Object.assign(new THREE.Mesh(hullGeometry(L, B, top, bottom, 0.22), shipMat(pickOf(w, ["#1f2a36", "#7a1f1f", "#1d3b2f", "#22252b"]))), { castShadow: true }));
  // containers: rows across the deck, stacked unevenly
  const cw = (B * 0.9) / 7, ch = L * 0.022, cl = L * 0.055;
  const cols = ["#b23a2a", "#1f5d8c", "#d18b2a", "#4b7a3a", "#7a2d55", "#c9c2b5", "#2a6f6a", "#e0e0dc", "#8c3b2a", "#2f3f7a"];
  const boxes: [number, number, number, string][] = [];
  for (let zz = -L * 0.3; zz < L * 0.3; zz += cl * 1.08) for (let k = 0; k < 7; k++) {
    const stack = 2 + Math.floor(w.rnd() * 4);
    for (let s = 0; s < stack; s++) boxes.push([-B * 0.45 + cw * (k + 0.5), top + ch * (s + 0.5), zz, pickOf(w, cols)]);
  }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(cw * 0.96, ch * 0.96, cl), new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.2 }), boxes.length);
  boxes.forEach(([bx, by, bz, c], i) => { im.setMatrixAt(i, M.compose(V.set(bx, by, bz), Q, S1)); im.setColorAt(i, new THREE.Color(c)); });
  im.castShadow = true; g.add(im);
  // accommodation block at the stern with lit windows, funnel behind
  const [wt, we] = windowTex(w, 14, 6, w.P.lit * 0.6);
  const acc = new THREE.MeshStandardMaterial({ map: wt, emissiveMap: we, emissive: "#ffffff", emissiveIntensity: w.P.lit * 2.5, roughness: 0.45 });
  const plain = shipMat("#efece5", 0.45, 0.1);
  block(g, B * 0.8, L * 0.11, L * 0.07, [plain, plain, plain, plain, acc, acc], 0, top + L * 0.055, -L * 0.38);
  block(g, B * 1.02, L * 0.012, L * 0.05, plain, 0, top + L * 0.105, -L * 0.37); // bridge wings
  block(g, B * 0.22, L * 0.06, L * 0.05, shipMat("#c23b22"), 0, top + L * 0.09, -L * 0.45); // funnel
  navLights(w, g, L, B, top, top + L * 0.14);
  if (moving) wake(w, g, L, B, L * 1.6);
  return place(w, g, x, z, heading, moving ? 6 : 0);
}

export function ferry(w: World, x: number, z: number, heading: number, L: number, moving: boolean) {
  cur = w;
  const g = new THREE.Group(), B = L * 0.2, top = L * 0.05, bottom = -L * 0.05;
  g.add(Object.assign(new THREE.Mesh(hullGeometry(L, B, top, bottom, 0.3, 1.4), shipMat("#f4f3ef", 0.35, 0.1)), { castShadow: true }));
  const plain = shipMat("#f7f6f2", 0.35, 0.1);
  for (let d = 0; d < 3; d++) {
    const len = L * (0.72 - d * 0.12), wd = B * (0.92 - d * 0.06), h = L * 0.035;
    const [wt, we] = windowTex(w, Math.round(len * 2), 1, w.P.lit * 0.85, "#f7f6f2");
    const side = new THREE.MeshStandardMaterial({ map: wt, emissiveMap: we, emissive: "#ffffff", emissiveIntensity: w.P.lit * 2.2, roughness: 0.35 });
    block(g, wd, h, len, [side, side, plain, plain, plain, plain], 0, top + h * (d + 0.5), -L * 0.04 - d * L * 0.03);
  }
  block(g, B * 0.12, L * 0.06, B * 0.2, shipMat("#1f5d8c"), 0, top + L * 0.13, -L * 0.2);
  navLights(w, g, L, B, top, top + L * 0.16);
  if (moving) wake(w, g, L, B, L * 2.2);
  return place(w, g, x, z, heading, moving ? 8 : 0);
}

export function yacht(w: World, x: number, z: number, heading: number, L: number, moving: boolean) {
  cur = w;
  const g = new THREE.Group(), B = L * 0.24, top = L * 0.07, bottom = -L * 0.05;
  const white = shipMat("#fbfbf8", 0.2, 0.1);
  g.add(Object.assign(new THREE.Mesh(hullGeometry(L, B, top, bottom, 0.42, 1.25), white), { castShadow: true }));
  const glass = shared(w, "yachtGlass", () => new THREE.MeshStandardMaterial({ color: "#0f1720", metalness: 0.8, roughness: 0.05, emissive: "#ffcf8a", emissiveIntensity: w.P.lit * 0.6 }));
  // two tapered decks with dark glass bands, like a motor yacht
  for (let d = 0; d < 2; d++) {
    const len = L * (0.5 - d * 0.16), wd = B * (0.8 - d * 0.14), h = L * 0.05, y = top + h * d;
    const s = new THREE.Shape(); s.moveTo(-len / 2, 0); s.lineTo(len / 2, 0); s.lineTo(len / 2 - h * 1.6, h); s.lineTo(-len / 2 + h * 0.4, h); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: wd, bevelEnabled: false }); geo.translate(0, 0, -wd / 2); geo.rotateY(-Math.PI / 2);
    const m = new THREE.Mesh(geo, white); m.position.set(0, y, -L * 0.05 - d * L * 0.04); m.castShadow = true; g.add(m);
    const band = new THREE.Mesh(geo.clone().scale(1.01, 0.42, 0.98), glass); band.position.set(0, y + h * 0.3, -L * 0.05 - d * L * 0.04); g.add(band);
  }
  navLights(w, g, L, B, top, top + L * 0.17);
  if (moving) wake(w, g, L, B, L * 3);
  return place(w, g, x, z, heading, moving ? 7 : 0);
}

export function sailboat(w: World, x: number, z: number, heading: number, L: number) {
  cur = w;
  const g = new THREE.Group(), B = L * 0.3, top = L * 0.06, bottom = -L * 0.05;
  g.add(Object.assign(new THREE.Mesh(hullGeometry(L, B, top, bottom, 0.45, 1.3), shipMat("#f6f5f1", 0.3, 0.05)), { castShadow: true }));
  const mastH = L * 1.35;
  block(g, 0.08, mastH, 0.08, shipMat("#d8d8d8", 0.3, 0.7), 0, top + mastH / 2, L * 0.08);
  const sailMat = shared(w, "sail", () => new THREE.MeshStandardMaterial({ color: "#f8f6ef", side: THREE.DoubleSide, roughness: 0.8 }));
  const sail = (pts: number[][]) => {
    const geo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    geo.setIndex([0, 1, 2]); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, sailMat); m.castShadow = true; g.add(m);
  };
  sail([[0.05, top + 0.4, L * 0.08], [0.05, top + mastH * 0.97, L * 0.08], [0.35, top + 0.5, -L * 0.36]]); // main
  sail([[0.05, top + 0.3, L * 0.1], [0.05, top + mastH * 0.85, L * 0.09], [0.05, top + 0.2, L * 0.48]]);   // jib
  navLights(w, g, L, B, top, top + mastH);
  const grp = place(w, g, x, z, heading, 0);
  grp.rotation.z = 0.06;
  return grp;
}
