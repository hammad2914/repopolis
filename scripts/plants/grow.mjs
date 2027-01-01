// Plants grown from a seed number. Each comes twice: in full (every leaf a small folded shape), to be photographed by
// bake.mjs, and light (every twig one card that carries a picture of it), to be drawn when it stands close by.
import * as THREE from "three";
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
export const random = (seed) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
/** where each picture lies on the sheet of leaves (1024 x 1024), and how large it is in the plant's own units */
export const SHEET = { size: 1024, twigs: [[0, 0], [512, 0], [0, 512]], twig: 512, half: 0.32, from: -0.05, frond: [512, 512, 512, 192], frondLength: 3, frondHalf: 0.56, bark: [512, 768, 256, 256], palmBark: [768, 768, 256, 256] };

const mixCol = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
/** a leaf: base, two corners a side, tip; folded along its middle and hanging a little. Colours are what the eye sees (sRGB) */
function leaf(out, base, dir, side, L, wide, col) {
  const n = V().crossVectors(side, dir).normalize(), at = (a, b, c) => base.clone().addScaledVector(dir, a * L).addScaledVector(side, b * L).addScaledVector(n, c * L);
  const b = at(0, 0, 0), m1 = at(0.36, 0, -0.02), m2 = at(0.72, 0, -0.07), t = at(1, 0, -0.16), r1 = at(0.34, wide, 0.06), r2 = at(0.7, wide * 0.72, 0), l1 = at(0.34, -wide, 0.06), l2 = at(0.7, -wide * 0.72, 0);
  for (const [p, q, r, k] of [[b, m1, r1, 1.04], [m1, r2, r1, 1.04], [m1, m2, r2, 1.02], [m2, t, r2, 1], [b, l1, m1, 0.93], [m1, l1, l2, 0.93], [m1, l2, m2, 0.92], [m2, l2, t, 0.9]]) out.tri(p, q, r, col.map((c) => c * k), 1);
}
const sheetOf = () => { const P = [], C = [], K = []; return { P, C, K, tri(a, b, c, col, kind) { P.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); C.push(...col); K.push(kind); } }; };

/** the three twigs every broadleaf tree is made of: stem along +y, leaves alternating */
export function twig(k) {
  const rnd = random(101 + k * 37), o = sheetOf(), N = 38, H = 0.42;
  const stem = (t) => V(Math.sin(t * 2.4 + k) * 0.022, t * H, Math.sin(t * 3 + k * 2) * 0.012);
  for (let i = 0; i < 6; i++) { const a = stem(i / 6), b = stem((i + 1) / 6), w = 0.0038 * (1 - i / 8); o.tri(a.clone().add(V(-w)), b.clone().add(V(-w)), b.clone().add(V(w)), [0.36, 0.3, 0.2], 0); o.tri(a.clone().add(V(-w)), b.clone().add(V(w)), a.clone().add(V(w)), [0.36, 0.3, 0.2], 0); }
  for (let i = 0; i < N; i++) {
    const t = 0.06 + 0.94 * Math.pow((i + 0.5) / N, 0.85), s = i % 2 ? 1 : -1, side = i === N - 1 ? 0 : s * (0.75 + rnd() * 0.35), far = i > 3 && rnd() < 0.55 ? 0.035 + rnd() * 0.075 : 0.008, a = stem(t);
    const d = V(Math.sin(side), Math.cos(side) * 0.9, (rnd() - 0.5) * 0.9).normalize(), base = a.clone().addScaledVector(V(Math.sin(side * 1.2), Math.cos(side), (rnd() - 0.5) * 0.5).normalize(), far);
    const across = V().crossVectors(d, V((rnd() - 0.5) * 1.5, (rnd() - 0.5) * 0.9, 1)).normalize(), young = Math.pow(t, 3) * rnd(), tone = 0.82 + rnd() * 0.32;
    leaf(o, base, d, across, 0.066 + rnd() * 0.03, 0.24 + rnd() * 0.05, mixCol([0.345, 0.425, 0.205], [0.5, 0.54, 0.26], young * 0.7 + rnd() * 0.15).map((c) => c * tone));
  }
  return o;
}

/** branches that grow towards free space (space colonisation), thick enough for what they carry */
function skeleton(rnd, { trunk, lobes, points, step = 0.085, lean = 0.05 }) {
  let pts = Array.from({ length: points }, () => { const l = lobes[Math.floor(rnd() * lobes.length)], a = rnd() * 6.283, y = rnd() * 2 - 1, q = Math.sqrt(1 - y * y), r = Math.cbrt(0.2 + 0.8 * rnd()); return V(l[0] + Math.cos(a) * q * r * l[3], l[1] + y * r * l[3] * (l[4] || 0.85), l[2] + Math.sin(a) * q * r * l[3]); });
  const nodes = [{ p: V(), parent: -1, d: V(0, 1, 0) }], a0 = rnd() * 6.283;
  for (let y = step; y < trunk; y += step) nodes.push({ p: V(Math.cos(a0) * lean * y * y + Math.sin(y * 3.1) * 0.015, y, Math.sin(a0) * lean * y * y + Math.cos(y * 2.3) * 0.015 - 0.015), parent: nodes.length - 1, d: V(0, 1, 0) });
  const near = pts.map(() => [-1, 1e9]); let seen = 0;
  for (let it = 0; it < 220 && pts.length; it++) {
    for (let j = 0; j < pts.length; j++) for (let i = seen; i < nodes.length; i++) { const d = nodes[i].p.distanceToSquared(pts[j]); if (d < near[j][1]) { near[j][0] = i; near[j][1] = d; } }
    seen = nodes.length;
    const keep = pts.map((_, j) => near[j][1] > (step * 1.5) ** 2); pts = pts.filter((_, j) => keep[j]); { let w = 0; near.forEach((v, j) => { if (keep[j]) near[w++] = v; }); near.length = w; }
    const pull = new Map(); pts.forEach((p, j) => { const i = near[j][0]; (pull.get(i) || pull.set(i, V()).get(i)).add(p.clone().sub(nodes[i].p).normalize()); });
    let added = 0;
    for (const [i, d] of pull) { const n = nodes[i]; d.normalize().addScaledVector(n.d, 0.45).add(V((rnd() - 0.5) * 0.35, 0.1 + (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.35)).normalize(); const p = n.p.clone().addScaledVector(d, step); if (n.kids?.some((k) => nodes[k].p.distanceTo(p) < step * 0.4)) continue; (n.kids ||= []).push(nodes.length); nodes.push({ p, parent: i, d }); added++; }
    if (!added) break;
  }
  for (const n of nodes) { n.r = 0; n.n = 0; } for (let i = nodes.length - 1; i >= 0; i--) { const n = nodes[i]; n.r = n.n ? Math.pow(n.r, 1 / 2.25) : 0.0058; if (n.parent >= 0) { nodes[n.parent].r += Math.pow(n.r, 2.25); nodes[n.parent].n++; } }
  return nodes;
}
/** runs of branches as tubes */
function tubes(nodes, thinnest, every, sides, emit) {
  const kids = nodes.map(() => []); nodes.forEach((n, i) => { if (n.parent >= 0) kids[n.parent].push(i); });
  const run = (start, from) => {
    const line = from >= 0 ? [from, start] : [start]; let i = start; while (kids[i].length) { const ks = [...kids[i]].sort((a, b) => nodes[b].r - nodes[a].r); for (const k of ks.slice(1)) if (nodes[k].r > thinnest) run(k, i); if (nodes[ks[0]].r <= thinnest) break; i = ks[0]; line.push(i); }
    const pts = line.filter((_, k) => k === 0 || k === line.length - 1 || k % every === 0); if (pts.length < 2) return;
    let ring = null; pts.forEach((id, k) => {
      const n = nodes[id], t = nodes[pts[Math.min(k + 1, pts.length - 1)]].p.clone().sub(nodes[pts[Math.max(k - 1, 0)]].p).normalize(), x = V().crossVectors(Math.abs(t.y) > 0.9 ? V(1, 0, 0) : UP, t).normalize(), z = V().crossVectors(x, t), r0 = (k === 0 && from >= 0 ? Math.min(n.r, nodes[pts[1]].r * 1.15) : n.r) * (n.p.y < 0.25 ? 1 + 0.7 * (1 - n.p.y / 0.25) ** 2 : 1);
      const now = Array.from({ length: sides + 1 }, (_, s) => { const a = (s / sides) * 6.28319, d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)); return { p: n.p.clone().addScaledVector(d, r0), n: d, u: s / sides, v: k % 2 }; });
      if (ring) for (let s = 0; s < sides; s++) { emit(ring[s], now[s + 1], now[s]); emit(ring[s], ring[s + 1], now[s + 1]); } ring = now;
    });
  };
  run(0, -1);
}

const lobed = (rnd, n, cx, cy, rx, ry, size) => Array.from({ length: n }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - y * y), a = i * 2.39996 + rnd(); return [cx + Math.cos(a) * q * rx * (0.85 + rnd() * 0.3), cy + y * ry, Math.sin(a) * q * rx * (0.85 + rnd() * 0.3), size * (0.8 + rnd() * 0.45)]; });
/** round street tree, spreading tree, tall tree */
const TREES = [
  { name: "round", seed: 11, trunk: 1.15, points: 900, shape: (r) => [...lobed(r, 10, 0, 2.3, 0.74, 0.7, 0.45), [0, 2.3, 0, 0.5]] },
  { name: "broad", seed: 29, trunk: 0.95, points: 1000, lean: 0.12, shape: (r) => [...lobed(r, 11, 0.05, 2.15, 1.08, 0.5, 0.44), [0, 2.1, 0, 0.5]] },
  { name: "tall", seed: 47, trunk: 1.0, points: 900, shape: (r) => [...lobed(r, 11, 0, 2.6, 0.5, 1.1, 0.4), [0, 2.4, 0, 0.45]] },
];

function tree(o) {
  const rnd = random(o.seed), lobes = o.shape(rnd), nodes = skeleton(rnd, { trunk: o.trunk, lobes, points: o.points, lean: o.lean }), full = sheetOf(), N = [], cards = [], wood = [];
  const mid = V(); let k = 0; for (const n of nodes) if (n.r < 0.01) { mid.add(n.p); k++; } mid.divideScalar(k);
  const outward = (p) => { const d = p.clone().sub(mid); d.y = d.y * 1.1 + 0.25; return d.normalize(); };
  tubes(nodes, 0.0045, 1, 6, (a, b, c) => { full.tri(a.p, b.p, c.p, [0.38, 0.345, 0.3].map((v) => v * (0.85 + rnd() * 0.3)), 0); });
  tubes(nodes, 0.0125, 3, 5, (a, b, c) => wood.push(a, b, c));
  const twigs = [0, 1, 2].map(twig), slots = nodes.filter((n) => n.r < 0.0105), want = 430;
  for (const n of slots) for (let rep = 0; rep < 2; rep++) {
    if (rnd() > want / (slots.length * 2)) continue;
    const out = outward(n.p), d = n.d.clone().multiplyScalar(0.5).add(out.clone().multiplyScalar(0.75)).add(V(rnd() - 0.5, (rnd() - 0.5) * 0.7 - 0.05, rnd() - 0.5).multiplyScalar(1.1)).normalize();
    const face = out.clone().add(V(rnd() - 0.5, rnd() * 0.6, rnd() - 0.5).multiplyScalar(1.3)); face.addScaledVector(d, -face.dot(d)).normalize(); const x = V().crossVectors(d, face).multiplyScalar(rnd() < 0.5 ? 1 : -1);
    const t = Math.floor(rnd() * 3), size = 0.92 + rnd() * 0.3, tone = 0.88 + rnd() * 0.24, M = new THREE.Matrix4().makeBasis(x, d, V().crossVectors(x, d)).scale(V(size, size, size)).setPosition(n.p), T = twigs[t], q = V();
    for (let i = 0; i < T.K.length; i++) { const p = [0, 1, 2].map((e) => q.set(T.P[i * 9 + e * 3], T.P[i * 9 + e * 3 + 1], T.P[i * 9 + e * 3 + 2]).applyMatrix4(M).clone()); full.tri(p[0], p[1], p[2], [0, 1, 2].map((e) => T.C[i * 3 + e] * tone), T.K[i]); }
    const { half, from } = SHEET; cards.push({ tone, mid: n.p.clone().addScaledVector(d, 0.2 * size), corners: [[-half, from], [half, from], [half, from + half * 2], [-half, from + half * 2]].map(([a, b]) => V(a, b, 0).applyMatrix4(M)), uv: [[0, 1], [1, 1], [1, 0], [0, 0]].map(([u, v]) => [(SHEET.twigs[t][0] + 2 + u * 508) / 1024, (SHEET.twigs[t][1] + 2 + v * 508) / 1024]) });
  }
  void N; return { name: o.name, full, cards, wood, outward, mid, leaves: 38 * cards.length };
}

/** the line of a palm frond: up, out and over */
const frondAt = (t, rise, drop, L) => { const a = rise - t * t * drop - t * 0.25, r = V(); let x = 0, y = 0; const n = 24; for (let i = 0; i < n * t; i++) { const s = (i + 0.5) / n, b = rise - s * s * drop - s * 0.25; x += (Math.cos(b) * L) / n; y += (Math.sin(b) * L) / n; } return { p: r.set(x, y, 0), a }; };
/** the leaflets of a frond, each given as where it starts along the stem, how long it is and how it stands */
function leaflets(rnd) { const out = []; for (let i = 0; i < 74; i++) for (const s of [-1, 1]) { const t = 0.16 + 0.84 * ((i + 0.3 + rnd() * 0.4) / 74), L = 0.62 * Math.pow(Math.sin(Math.min(1, (t - 0.1) * 1.18) * Math.PI * 0.82 + 0.25), 0.8) * (0.85 + rnd() * 0.25); out.push({ t, s, L: Math.max(0.12, L), open: 1.02 - t * 0.5 + (rnd() - 0.5) * 0.16, up: 0.32 + (rnd() - 0.5) * 0.5, tone: 0.82 + rnd() * 0.34, dry: rnd() }); } return out; }
function palm() {
  const rnd = random(71), full = sheetOf(), cards = [], wood = [], H = 5.7, line = (y) => V(Math.pow(y / H, 1.8) * 0.75, y, Math.sin(y * 0.7) * 0.06), top = line(H), mid = top.clone().add(V(0, 0.1, 0));
  // the trunk: thick foot, old leaf scars
  const ringAt = (y, sides, rough) => { const r = 0.135 + 0.1 * Math.exp(-y * 2.2) + (y > H - 0.5 ? 0.05 * ((y - H + 0.5) / 0.5) : 0) + (rough ? 0.011 * ((y * 7.5) % 1) : 0.005); return Array.from({ length: sides + 1 }, (_, s) => { const a = (s / sides) * 6.28319, d = V(Math.cos(a), 0, Math.sin(a)); return { p: line(y).addScaledVector(d, r), n: d, u: s / sides, v: 0 }; }); };
  for (let i = 0; i < 300; i++) { const a = ringAt((i / 300) * H, 12, true), b = ringAt(((i + 0.98) / 300) * H, 12, true), k = 0.78 + 0.35 * (((i / 300) * H * 7.5) % 1); for (let s = 0; s < 12; s++) { const c = [0.47, 0.41, 0.34].map((v) => v * k * (0.9 + rnd() * 0.2)); full.tri(a[s].p, b[s].p, b[s + 1].p, c, 0); full.tri(a[s].p, b[s + 1].p, a[s + 1].p, c, 0); } }
  for (let i = 0; i < 9; i++) { const a = ringAt((i / 9) * H, 7, false), b = ringAt(((i + 1) / 9) * H, 7, false); a.forEach((v) => { v.v = i % 2; }); b.forEach((v) => { v.v = (i + 1) % 2; }); for (let s = 0; s < 7; s++) wood.push(a[s], b[s], b[s + 1], a[s], b[s + 1], a[s + 1]); }
  const F = 34;
  for (let f = 0; f < F; f++) {
    // young ones stand up in the middle, old ones hang
    const age = f / (F - 1), yaw = f * 2.39996 + (rnd() - 0.5) * 0.3, rise = 1.38 - age * 1.55 + (rnd() - 0.5) * 0.2, drop = 1.15 + age * 0.35 + rnd() * 0.3, L = (2.5 + rnd() * 0.5) * (age < 0.12 ? 0.72 : 1), roll = (rnd() - 0.5) * 0.7, dry = age > 0.9 ? 0.85 : 0, tone = 0.86 + rnd() * 0.25;
    const M = new THREE.Matrix4().makeRotationY(yaw).setPosition(top.clone().add(V(0, 0.12 - age * 0.2, 0))), at = (t) => { const q = frondAt(t, rise, drop, L), X = V(Math.cos(q.a), Math.sin(q.a), 0), S = V(0, 0, 1).applyAxisAngle(X, roll * t); return { p: q.p, X, S, N: V().crossVectors(S, X) }; };
    const C = (a, b) => mixCol(a, [0.56, 0.46, 0.27], b), w = (p) => p.applyMatrix4(M);
    for (let i = 0; i < 20; i++) { const a = at(i / 20), b = at((i + 1) / 20), r = 0.02 * (1 - i / 24); const c = C([0.5, 0.52, 0.27], dry); full.tri(w(a.p.clone().addScaledVector(a.S, -r)), w(b.p.clone().addScaledVector(b.S, r)), w(b.p.clone().addScaledVector(b.S, -r)), c, 0); full.tri(w(a.p.clone().addScaledVector(a.S, -r)), w(a.p.clone().addScaledVector(a.S, r)), w(b.p.clone().addScaledVector(b.S, r)), c, 0); }
    for (const l of leaflets(rnd)) {
      const a = at(l.t), d = a.X.clone().multiplyScalar(Math.cos(l.open)).addScaledVector(a.S, l.s * Math.sin(l.open)).addScaledVector(a.N, l.up).normalize(), wide = V().crossVectors(d, a.N).normalize().multiplyScalar(0.0165), m = a.p.clone().addScaledVector(d, l.L * 0.45 * (L / 3)), e = a.p.clone().addScaledVector(d, l.L * (L / 3)).add(V(0, -l.L * 0.3, 0));
      const c = C(mixCol([0.36, 0.45, 0.2], [0.5, 0.55, 0.26], l.dry * 0.5), dry + (l.dry > 0.93 ? 0.4 : 0)).map((v) => v * l.tone * tone), p = a.p, q = (x, k) => w(x.clone().addScaledVector(wide, k));
      full.tri(q(p, -0.6), q(m, 1), q(m, -1), c, 1); full.tri(q(p, -0.6), q(p, 0.6), q(m, 1), c, 1); full.tri(q(m, -1), q(m, 1), w(e.clone()), c.map((v) => v * 1.06), 1);
    }
    // light: two strips folded along the stem
    const [fx, fy, fw, fh] = SHEET.frond, n = 6, strip = [];
    for (let i = 0; i <= n; i++) { const t = i / n, a = at(t), W = SHEET.frondHalf * (L / 3); strip.push([-1, 0, 1].map((s) => ({ p: w(a.p.clone().addScaledVector(a.S, s * W * 0.94).addScaledVector(a.N, Math.abs(s) * W * 0.3)).add(V(0, -Math.abs(s) * 0.09, 0)), uv: [(fx + 2 + t * (fw - 4)) / 1024, (fy + 2 + ((s + 1) / 2) * (fh - 4)) / 1024] }))); }
    cards.push({ tone, dry, strip, mid: w(at(0.55).p.clone()) });
  }
  return { name: "palm", full, cards, wood, mid, outward: (p) => { const d = p.clone().sub(mid); d.y = d.y * 0.7 + 0.9; return d.normalize(); } };
}
/** one frond laid flat, for its picture: along +x, leaflets to both sides */
export function flatFrond() {
  const rnd = random(7), o = sheetOf();
  for (let i = 0; i < 30; i++) { const r = 0.02 * (1 - i / 36), x0 = i * 0.095, x1 = x0 + 0.095; o.tri(V(x0, -r, 0.01), V(x1, -r, 0.01), V(x1, r, 0.01), [0.55, 0.57, 0.3], 0); o.tri(V(x0, -r, 0.01), V(x1, r, 0.01), V(x0, r, 0.01), [0.55, 0.57, 0.3], 0); }
  for (const l of leaflets(rnd)) { const d = V(Math.cos(l.open), l.s * Math.sin(l.open), 0), wide = V(-d.y, d.x, (rnd() - 0.5) * 1.2).multiplyScalar(0.0165), p = V(l.t * 2.84, 0, l.up * 0.01), m = p.clone().addScaledVector(d, l.L * 0.45), e = p.clone().addScaledVector(d, l.L); e.x += l.L * 0.12; const c = mixCol([0.36, 0.45, 0.2], [0.5, 0.55, 0.26], l.dry * 0.5).map((v) => v * l.tone), q = (x, k) => x.clone().addScaledVector(wide, k); o.tri(q(p, -0.6), q(m, -1), q(m, 1), c, 1); o.tri(q(p, -0.6), q(m, 1), q(p, 0.6), c, 1); o.tri(q(m, -1), e, q(m, 1), c.map((v) => v * 1.06), 1); }
  return o;
}
export const plants = () => [...TREES.map(tree), palm()];
