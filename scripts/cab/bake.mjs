// Works out how light falls in the cab and writes what the page loads:
//   public/assets/cab.bin        the model (positions, normals, colours, finishes, light coordinates)
//   <work>/cab_light.pgm         three grey pictures in a row: daylight through the windows, the ceiling lamps, the displays
// node scripts/cab/bake.mjs [samples] [work folder]      then make the .webp from the .pgm (see the end of this file)
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { writeFileSync, mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import os from "node:os";
import * as THREE from "three";
import { build } from "./model.mjs";

const SIZE = 1536;

// ---------- tracing ----------
function tracer({ tri, nor, alb, node, kids, lights }) {
  const stack = new Int32Array(64);
  /** nearest hit up to far: triangle index and distance, or -1 */
  const hit = { i: -1, t: 0 };
  const cast = (ox, oy, oz, dx, dy, dz, far, any) => {
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let sp = 0, n = 0; hit.i = -1; hit.t = far;
    for (;;) {
      const b = n * 6, x0 = (node[b] - ox) * ix, x1 = (node[b + 3] - ox) * ix, y0 = (node[b + 1] - oy) * iy, y1 = (node[b + 4] - oy) * iy, z0 = (node[b + 2] - oz) * iz, z1 = (node[b + 5] - oz) * iz;
      const lo = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), hi = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), hit.t);
      if (lo <= hi) {
        const c = kids[n * 2 + 1];
        if (c) { // a leaf: c triangles from kids[n * 2]
          for (let i = kids[n * 2], e = i + c; i < e; i++) {
            const q = i * 9, e1x = tri[q + 3], e1y = tri[q + 4], e1z = tri[q + 5], e2x = tri[q + 6], e2y = tri[q + 7], e2z = tri[q + 8];
            const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
            if (det > -1e-12 && det < 1e-12) continue;
            const inv = 1 / det, tx = ox - tri[q], ty = oy - tri[q + 1], tz = oz - tri[q + 2], u = (tx * px + ty * py + tz * pz) * inv;
            if (u < 0 || u > 1) continue;
            const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
            if (v < 0 || u + v > 1) continue;
            const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
            if (t > 1e-5 && t < hit.t) { hit.t = t; hit.i = i; if (any) return true; }
          }
        } else { stack[sp++] = kids[n * 2] + 1; n = kids[n * 2]; continue; }
      }
      if (!sp) return hit.i >= 0;
      n = stack[--sp];
    }
  };
  let seed = 1; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const EPS = 0.0004, out = [0, 0, 0];
  /** the light arriving at a point, as a share of an open sky (or of the lamp's own brightness) */
  return (px, py, pz, nx, ny, nz, samples, s0) => {
    seed = (s0 * 2654435761) | 1; out[0] = out[1] = out[2] = 0; let buried = 0;
    const side = Math.round(Math.sqrt(samples));
    for (let s = 0; s < side * side; s++) {
      let ox = px + nx * EPS, oy = py + ny * EPS, oz = pz + nz * EPS, ax = nx, ay = ny, az = nz, through = 1;
      for (let bounce = 0; bounce < 4; bounce++) {
        // straight from the lamps and displays
        for (let k = 0; k < 2; k++) {
          const L = lights[k][(rnd() * 2) | 0], a = rnd() - 0.5, b = rnd() - 0.5;
          const lx = L.c[0] + L.u[0] * a + L.v[0] * b - ox, ly = L.c[1] + L.u[1] * a + L.v[1] * b - oy, lz = L.c[2] + L.u[2] * a + L.v[2] * b - oz, d2 = lx * lx + ly * ly + lz * lz, d = Math.sqrt(d2);
          const c0 = (lx * ax + ly * ay + lz * az) / d, c1 = -(lx * L.n[0] + ly * L.n[1] + lz * L.n[2]) / d;
          if (c0 > 0 && c1 > 0 && !cast(ox, oy, oz, lx / d, ly / d, lz / d, d - 0.012, true)) out[k + 1] += (through * 2 * L.area * c0 * c1) / (Math.PI * Math.max(d2, 0.002));
        }
        // on to the next surface, or out of a window
        const u = bounce ? rnd() : ((s % side) + rnd()) / side, v = bounce ? rnd() : (((s / side) | 0) + rnd()) / side, r = Math.sqrt(u), phi = 6.283185307 * v, lx = r * Math.cos(phi), ly = r * Math.sin(phi), lz = Math.sqrt(1 - u);
        const sg = az >= 0 ? 1 : -1, m = -1 / (sg + az), q = ax * ay * m, dx = lx * (1 + sg * ax * ax * m) + ly * q + lz * ax, dy = lx * sg * q + ly * (sg + ay * ay * m) + lz * ay, dz = -lx * sg * ax - ly * ay + lz * az;
        if (!cast(ox, oy, oz, dx, dy, dz, 50, false)) { out[0] += through * (dy > 0 ? 0.9 + 0.25 * dy : 0.34); break; } // sky above, sea and town below
        const i = hit.i; let hx = nor[i * 3], hy = nor[i * 3 + 1], hz = nor[i * 3 + 2];
        if (hx * dx + hy * dy + hz * dz > 0) { if (!bounce) buried++; break; } // the inside of a part
        through *= alb[i]; ox += dx * hit.t + hx * EPS; oy += dy * hit.t + hy * EPS; oz += dz * hit.t + hz * EPS; ax = hx; ay = hy; az = hz;
      }
    }
    for (let k = 0; k < 3; k++) out[k] /= side * side;
    if (buried > side * side * 0.2) out[0] = -1; // this spot lies inside another part: nobody sees it, and it must not darken the edge beside it
    return out;
  };
}

if (!isMainThread) {
  os.setPriority(0, 10); // the computer stays usable meanwhile
  const { texels, light, count, next, samples } = workerData, light3 = tracer(workerData);
  for (;;) { const a = Atomics.add(next, 0, 512); if (a >= count) break; for (let i = a; i < Math.min(count, a + 512); i++) { const q = i * 6, o = light3(texels[q], texels[q + 1], texels[q + 2], texels[q + 3], texels[q + 4], texels[q + 5], samples, i + 1); light[i * 3] = o[0]; light[i * 3 + 1] = o[1]; light[i * 3 + 2] = o[2]; } }
  parentPort.postMessage("done");
} else {
  const samples = +(process.argv[2] || 64), work = process.argv[3] || ".", t0 = Date.now(), parts = build();
  // ---------- triangles, all wound the way their normals say ----------
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
  const T = []; // {part, v: [3 corner numbers], p: [3 points], n: face normal}
  parts.forEach((part) => {
    const P = part.g.attributes.position, N = part.g.attributes.normal, I = part.g.index.array; part.tris = [];
    for (let i = 0; i < I.length; i += 3) {
      const v = [I[i], I[i + 1], I[i + 2]]; a.fromBufferAttribute(P, v[0]); b.fromBufferAttribute(P, v[1]); c.fromBufferAttribute(P, v[2]);
      n.crossVectors(b.clone().sub(a), c.clone().sub(a)); if (n.length() < 1e-12) continue; n.normalize();
      m.fromBufferAttribute(N, v[0]).add(new THREE.Vector3().fromBufferAttribute(N, v[1])).add(new THREE.Vector3().fromBufferAttribute(N, v[2]));
      if (m.dot(n) < 0) { [v[1], v[2]] = [v[2], v[1]]; n.negate(); }
      const t = { part, v, p: v.map((k) => new THREE.Vector3().fromBufferAttribute(P, k)), n: n.clone(), chart: null }; part.tris.push(t); T.push(t);
    }
  });
  // ---------- charts: neighbouring triangles that face about the same way are laid out flat together ----------
  const charts = [], keyOf = (p) => `${Math.round(p.x * 2e4)},${Math.round(p.y * 2e4)},${Math.round(p.z * 2e4)}`;
  for (const part of parts) {
    const edges = new Map();
    for (const t of part.tris) { t.k = t.p.map(keyOf); for (let e = 0; e < 3; e++) { const k = [t.k[e], t.k[(e + 1) % 3]].sort().join("|"); (edges.get(k) || edges.set(k, []).get(k)).push(t); } }
    const area = (t) => b.subVectors(t.p[1], t.p[0]).cross(c.subVectors(t.p[2], t.p[0])).length();
    for (const seed of [...part.tris].sort((x, y) => area(y) - area(x))) {
      if (seed.chart) continue;
      const ch = { part, tris: [], n: seed.n }; const todo = [seed]; seed.chart = ch;
      while (todo.length) { const t = todo.pop(); ch.tris.push(t); for (let e = 0; e < 3; e++) for (const o of edges.get([t.k[e], t.k[(e + 1) % 3]].sort().join("|"))) if (!o.chart && o.n.dot(seed.n) > 0.66) { o.chart = ch; todo.push(o); } }
      // axes: along the longest edge of the largest triangle
      let U = null, best = 0; for (let e = 0; e < 3; e++) { const d = new THREE.Vector3().subVectors(seed.p[(e + 1) % 3], seed.p[e]), l = d.length(); if (l > best) { best = l; U = d; } }
      U.addScaledVector(seed.n, -U.dot(seed.n)).normalize();
      // right-angled triangles have their longest edge across: prefer an axis of the world when one lies in the plane
      for (const w of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)]) if (Math.abs(w.dot(seed.n)) < 0.3) { U = w.addScaledVector(seed.n, -w.dot(seed.n)).normalize(); break; }
      ch.U = U; ch.V = new THREE.Vector3().crossVectors(seed.n, U);
      ch.x0 = ch.y0 = Infinity; ch.x1 = ch.y1 = -Infinity;
      for (const t of ch.tris) for (const p of t.p) { const x = p.dot(ch.U), y = p.dot(ch.V); ch.x0 = Math.min(ch.x0, x); ch.x1 = Math.max(ch.x1, x); ch.y0 = Math.min(ch.y0, y); ch.y1 = Math.max(ch.y1, y); }
      charts.push(ch);
    }
  }
  // ---------- packing into one square picture ----------
  let scale = 1;
  for (;; scale *= 1.04) {
    for (const ch of charts) { const s = (ch.part.mm / 1000) * scale; ch.s = s; ch.w = Math.ceil((ch.x1 - ch.x0) / s) + 3; ch.h = Math.ceil((ch.y1 - ch.y0) / s) + 3; ch.turned = ch.h > ch.w; if (ch.turned) [ch.w, ch.h] = [ch.h, ch.w]; }
    const order = [...charts].sort((p, q) => q.h - p.h), shelves = []; let y = 0, ok = true;
    for (const ch of order) { let sh = shelves.find((s) => s.x + ch.w <= SIZE && ch.h <= s.h); if (!sh) { sh = { x: 0, y, h: ch.h }; y += ch.h; shelves.push(sh); if (y > SIZE || ch.w > SIZE) { ok = false; break; } } ch.px = sh.x; ch.py = sh.y; sh.x += ch.w; }
    if (ok) break;
  }
  const inPicture = (ch, p) => { const x = 1.5 + (p.dot(ch.U) - ch.x0) / ch.s, y = 1.5 + (p.dot(ch.V) - ch.y0) / ch.s; return ch.turned ? [ch.px + y, ch.py + x] : [ch.px + x, ch.py + y]; };
  // ---------- the texels to light ----------
  const owner = new Int32Array(SIZE * SIZE).fill(-1), cells = [], tex = [], N3 = new THREE.Vector3();
  for (const ch of charts) {
    const N = ch.part.g.attributes.normal;
    for (const t of ch.tris) {
      const q = t.p.map((p) => inPicture(ch, p)), D = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
      if (Math.abs(D) < 1e-9) continue;
      const lo = [0, 1].map((k) => Math.floor(Math.min(q[0][k], q[1][k], q[2][k]) - 0.5)), hi = [0, 1].map((k) => Math.ceil(Math.max(q[0][k], q[1][k], q[2][k]) + 0.5));
      for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) {
        const X = x + 0.5, Y = y + 0.5; let w1 = ((X - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (Y - q[0][1])) / D, w2 = ((q[1][0] - q[0][0]) * (Y - q[0][1]) - (X - q[0][0]) * (q[1][1] - q[0][1])) / D, w0 = 1 - w1 - w2;
        const inside = w0 >= -1e-6 && w1 >= -1e-6 && w2 >= -1e-6, id = y * SIZE + x;
        if (!inside) { // a texel that only touches the edge takes the nearest point of the triangle, unless another one covers it
          if (owner[id] >= 0) continue;
          w0 = Math.max(0, w0); w1 = Math.max(0, w1); w2 = Math.max(0, w2); const sum = w0 + w1 + w2; w0 /= sum; w1 /= sum; w2 /= sum;
          if (Math.hypot(w0 * q[0][0] + w1 * q[1][0] + w2 * q[2][0] - X, w0 * q[0][1] + w1 * q[1][1] + w2 * q[2][1] - Y) > 1) continue;
        }
        N3.set(0, 0, 0); [w0, w1, w2].forEach((w, k) => N3.addScaledVector(a.fromBufferAttribute(N, t.v[k]), w)); N3.normalize(); if (N3.dot(t.n) < 0.2) N3.copy(t.n);
        a.set(0, 0, 0); [w0, w1, w2].forEach((w, k) => a.addScaledVector(t.p[k], w));
        const e = [a.x, a.y, a.z, N3.x, N3.y, N3.z];
        if (owner[id] >= 0) tex[owner[id]] = e; else { owner[id] = cells.length; cells.push(id); tex.push(e); }
      }
    }
  }
  const count = cells.length, share = (A, arr) => { const s = new A(new SharedArrayBuffer(arr.length * A.BYTES_PER_ELEMENT)); s.set(arr); return s; };
  const texels = share(Float32Array, tex.flat()), light = new Float32Array(new SharedArrayBuffer(count * 12));
  // ---------- a tree of boxes over everything solid ----------
  const S = T.filter((t) => t.part.kind === "solid" || t.part.kind === "lamp"), lo = S.map((t) => [0, 1, 2].map((k) => Math.min(...t.p.map((p) => p.getComponent(k))))), hi = S.map((t) => [0, 1, 2].map((k) => Math.max(...t.p.map((p) => p.getComponent(k)))));
  const mid = S.map((_, i) => [0, 1, 2].map((k) => (lo[i][k] + hi[i][k]) / 2)), idx = S.map((_, i) => i), nodes = [], kids = [];
  const fill = (id, from, to) => {
    const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], cb = [...bb];
    for (let i = from; i < to; i++) for (let k = 0; k < 3; k++) { const q = idx[i]; bb[k] = Math.min(bb[k], lo[q][k]); bb[k + 3] = Math.max(bb[k + 3], hi[q][k]); cb[k] = Math.min(cb[k], mid[q][k]); cb[k + 3] = Math.max(cb[k + 3], mid[q][k]); }
    nodes[id] = bb.map((v, k) => v + (k < 3 ? -1e-6 : 1e-6));
    if (to - from <= 4) { kids[id] = [from, to - from]; return; }
    // the cheapest of 12 cuts along each axis
    let cost = Infinity, cut = null;
    for (let k = 0; k < 3; k++) { const ext = cb[k + 3] - cb[k]; if (ext < 1e-9) continue; for (let j = 1; j < 12; j++) { const at = cb[k] + (ext * j) / 12; const A = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], B = [...A]; let na = 0, nb = 0; for (let i = from; i < to; i++) { const q = idx[i], X = mid[q][k] < at ? (na++, A) : (nb++, B); for (let d = 0; d < 3; d++) { if (lo[q][d] < X[d]) X[d] = lo[q][d]; if (hi[q][d] > X[d + 3]) X[d + 3] = hi[q][d]; } } if (!na || !nb) continue; const sa = (X) => { const [w, h, l] = [X[3] - X[0], X[4] - X[1], X[5] - X[2]]; return w * h + h * l + l * w; }, cst = sa(A) * na + sa(B) * nb; if (cst < cost) { cost = cst; cut = [k, at]; } } }
    let split; const seg = idx.slice(from, to);
    if (cut) { const L = seg.filter((q) => mid[q][cut[0]] < cut[1]), R = seg.filter((q) => mid[q][cut[0]] >= cut[1]); [...L, ...R].forEach((q, i) => { idx[from + i] = q; }); split = from + L.length; } else split = (from + to) >> 1;
    const k0 = nodes.length; nodes.push(null, null); kids.push(null, null); kids[id] = [k0, 0]; fill(k0, from, split); fill(k0 + 1, split, to);
  };
  nodes.push(null); kids.push(null); fill(0, 0, S.length);
  const tri = [], nor = [], alb = [];
  for (const i of idx) { const t = S[i], [p, q, r] = t.p; tri.push(p.x, p.y, p.z, q.x - p.x, q.y - p.y, q.z - p.z, r.x - p.x, r.y - p.y, r.z - p.z); nor.push(t.n.x, t.n.y, t.n.z); const k = t.part.c; alb.push(Math.min(0.8, 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b)); }
  // ---------- what gives light: the two strips in the ceiling, the two displays ----------
  const lamps = [-1, 1].map((s) => ({ c: [s * 0.72, 3.55, 3.3], u: [0.11, 0, 0], v: [0, 0, 3.38], n: [0, -1, 0], area: 0.11 * 3.38 }));
  const shown = parts.filter((p) => p.kind === "screen").map((p) => { const P = p.g.attributes.position, v = (i) => new THREE.Vector3().fromBufferAttribute(P, i), u = v(1).sub(v(0)), w = v(2).sub(v(0)), cc = v(0).add(v(1)).add(v(2)).add(v(3)).multiplyScalar(0.25); return { c: cc.toArray(), u: u.toArray(), v: w.toArray(), n: p.tris[0].n.toArray(), area: u.length() * w.length() }; });
  const data = { texels, light, count, samples, next: new Int32Array(new SharedArrayBuffer(4)), tri: share(Float32Array, tri), nor: share(Float32Array, nor), alb: share(Float32Array, alb), node: share(Float32Array, nodes.flat()), kids: share(Int32Array, kids.flat()), lights: [lamps, shown] };
  console.log(`parts ${parts.length}, triangles ${T.length}, charts ${charts.length}, texels ${count} (${((count / SIZE / SIZE) * 100) | 0}% full, scale ${scale.toFixed(2)}), prepared in ${Date.now() - t0} ms`);
  const t1 = Date.now(), crew = Math.max(1, Math.min(18, os.availableParallelism() - 8));
  await Promise.all(Array.from({ length: crew }, () => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: data }); w.on("message", ok); w.on("error", no); })));
  console.log(`lit with ${samples} rays each by ${crew} workers in ${((Date.now() - t1) / 1000).toFixed(1)} s`);

  // ---------- smoothing the grain of the rays away, only between texels of one surface that lie together ----------
  const smooth = (src, far) => { const dst = new Float32Array(src.length); for (let i = 0; i < count; i++) { const id = cells[i], q = i * 6; if (src[i * 3] < 0) { dst[i * 3] = -1; continue; } let w = 0, s = [0, 0, 0]; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const j = owner[id + dy * SIZE + dx]; if (j === undefined || j < 0 || src[j * 3] < 0) continue; const r = j * 6, d = Math.hypot(texels[r] - texels[q], texels[r + 1] - texels[q + 1], texels[r + 2] - texels[q + 2]), dot = texels[r + 3] * texels[q + 3] + texels[r + 4] * texels[q + 4] + texels[r + 5] * texels[q + 5]; if (dot < 0.9 || d > far) continue; let k = Math.exp(-(dx * dx + dy * dy) / 2.5); const la = src[i * 3] + 0.02, lb = src[j * 3] + 0.02; k *= Math.exp(-((Math.log(la / lb) / 0.35) ** 2)); w += k; for (let e = 0; e < 3; e++) s[e] += k * src[j * 3 + e]; } for (let e = 0; e < 3; e++) dst[i * 3 + e] = s[e] / w; } return dst; };
  const clean = smooth(light, 0.06);
  // ---------- the picture ----------
  const top = [0, 1, 2].map((e) => { const v = Float32Array.from({ length: count }, (_, i) => clean[i * 3 + e]).sort(); return v[Math.floor(count * 0.998)]; });
  const img = new Float32Array(SIZE * SIZE * 3), has = new Uint8Array(SIZE * SIZE);
  cells.forEach((id, i) => { if (clean[i * 3] < 0) return; has[id] = 1; for (let e = 0; e < 3; e++) img[id * 3 + e] = Math.sqrt(Math.min(1, clean[i * 3 + e] / top[e])); });
  for (let pass = 0; pass < 24; pass++) { const was = has.slice(); for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const id = y * SIZE + x; if (was[id]) continue; let k = 0, s = [0, 0, 0]; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const X = x + dx, Y = y + dy, j = Y * SIZE + X; if (X < 0 || Y < 0 || X >= SIZE || Y >= SIZE || !was[j]) continue; k++; for (let e = 0; e < 3; e++) s[e] += img[j * 3 + e]; } if (k) { has[id] = 1; for (let e = 0; e < 3; e++) img[id * 3 + e] = s[e] / k; } } }
  const grey = Buffer.alloc(SIZE * 3 * SIZE); for (let e = 0; e < 3; e++) for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) grey[y * SIZE * 3 + e * SIZE + x] = Math.round(img[(y * SIZE + x) * 3 + e] * 255);
  mkdirSync(work, { recursive: true }); writeFileSync(`${work}/cab_light.pgm`, Buffer.concat([Buffer.from(`P5\n${SIZE * 3} ${SIZE}\n255\n`), grey]));

  // ---------- the model: solid parts first, then the printed words, then the displays ----------
  const P = [], N = [], C = [], FN = [], L = [], D = [], I = [], groups = {};
  for (const kind of ["solid", "ink", "screen"]) {
    const start = I.length, seen = new Map();
    for (const t of T) { const k = t.part.kind === "lamp" ? "solid" : t.part.kind; if (k !== kind) continue; const ch = t.chart, { part } = t;
      for (let e = 0; e < 3; e++) { const key = charts.indexOf ? `${(ch.id ??= groups.n = (groups.n || 0) + 1)}:${t.v[e]}` : ""; let i = seen.get(key);
        if (i === undefined) { i = P.length / 3; seen.set(key, i); const p = t.p[e], x = p.dot(ch.U), y = p.dot(ch.V); P.push(p.x, p.y, p.z); a.fromBufferAttribute(part.g.attributes.normal, t.v[e]).normalize(); N.push(a.x, a.y, a.z, 0); C.push(part.c.r, part.c.g, part.c.b, 1); FN.push(part.gloss, part.metal, part.grain, part.glow);
          L.push(...inPicture(ch, p).map((v) => v / SIZE)); if (kind === "solid") D.push(x, y); else D.push(part.g.attributes.uv.getX(t.v[e]), part.g.attributes.uv.getY(t.v[e])); }
        I.push(i); } }
    groups[kind] = [start, I.length - start];
  }
  delete groups.n;
  const V = P.length / 3, pad = (buf) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4)]), raw = (A, arr) => pad(Buffer.from(new A(arr).buffer));
  // positions in steps of a tenth of a millimetre from the lowest corner; stored one kind after another, which packs well
  const low = [0, 1, 2].map((k) => P.reduce((m, v, i) => (i % 3 === k ? Math.min(m, v) : m), Infinity)), grainLow = Math.min(...D.slice(0, 2), D.reduce((m, v) => Math.min(m, v), 0));
  const P4 = []; for (let i = 0; i < V; i++) P4.push(...[0, 1, 2].map((k) => Math.round((P[i * 3 + k] - low[k]) * 1e4)), 0);
  const body = [raw(Uint16Array, P4), raw(Int8Array, N.map((v) => Math.round(v * 127))), raw(Uint8Array, C.map((v) => Math.round(Math.sqrt(v) * 255))), raw(Uint8Array, FN.map((v) => Math.round(v * 255))), raw(Uint16Array, L.map((v) => Math.round(v * 65535))), raw(Uint16Array, D.map((v) => Math.round((v - grainLow) * 4000))), raw(Uint16Array, I)];
  if (V > 65535) throw new Error("too many corners for 16-bit numbers");
  const head = pad(Buffer.from(JSON.stringify({ corners: V, indices: I.length, groups, light: top, low, grainLow }).padEnd(400)));
  const size = Buffer.alloc(4); size.writeUInt32LE(head.length);
  const packed = gzipSync(Buffer.concat([size, head, ...body]), { level: 9 });
  writeFileSync(new URL("../../public/assets/cab.bin", import.meta.url), packed);
  console.log(`cab.bin ${V} corners, ${I.length / 3} triangles, ${(packed.length / 1024) | 0} KB, brightest`, top.map((v) => v.toFixed(3)).join(" "));
}
// then: python scripts/cab/light.py <work folder>
