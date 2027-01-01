// A small ray tracer for triangles: a tree of boxes over them, and the nearest thing a ray meets.
/** P: 9 numbers a triangle */
export function makeScene(P) {
  const n = P.length / 9, lo = new Float32Array(n * 3), hi = new Float32Array(n * 3), idx = Array.from({ length: n }, (_, i) => i), nodes = [], kids = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = P[i * 9 + k], b = P[i * 9 + 3 + k], c = P[i * 9 + 6 + k]; lo[i * 3 + k] = Math.min(a, b, c); hi[i * 3 + k] = Math.max(a, b, c); }
  const fill = (id, from, to) => {
    const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], cb = [...bb];
    for (let i = from; i < to; i++) for (let k = 0; k < 3; k++) { const q = idx[i] * 3 + k, m = lo[q] + hi[q]; bb[k] = Math.min(bb[k], lo[q]); bb[k + 3] = Math.max(bb[k + 3], hi[q]); cb[k] = Math.min(cb[k], m); cb[k + 3] = Math.max(cb[k + 3], m); }
    nodes[id] = bb.map((v, k) => v + (k < 3 ? -1e-6 : 1e-6));
    const ax = [0, 1, 2].sort((a, b) => cb[b + 3] - cb[b] - (cb[a + 3] - cb[a]))[0];
    if (to - from <= 4 || cb[ax + 3] - cb[ax] < 1e-9) { kids[id] = [from, to - from]; return; }
    const seg = idx.slice(from, to).sort((a, b) => lo[a * 3 + ax] + hi[a * 3 + ax] - lo[b * 3 + ax] - hi[b * 3 + ax]); seg.forEach((v, i) => { idx[from + i] = v; });
    const mid = (from + to) >> 1, k0 = nodes.length; nodes.push(0, 0); kids.push(0, 0); kids[id] = [k0, 0]; fill(k0, from, mid); fill(k0 + 1, mid, to);
  };
  nodes.push(0); kids.push(0); fill(0, 0, n);
  const B = Float32Array.from(nodes.flat()), K = Int32Array.from(kids.flat()), T = new Float32Array(n * 9), id = Int32Array.from(idx);
  idx.forEach((q, i) => { for (let k = 0; k < 3; k++) { T[i * 9 + k] = P[q * 9 + k]; T[i * 9 + 3 + k] = P[q * 9 + 3 + k] - P[q * 9 + k]; T[i * 9 + 6 + k] = P[q * 9 + 6 + k] - P[q * 9 + k]; } });
  const stack = new Int32Array(64), hit = { i: -1, t: 0, u: 0, v: 0 };
  /** the nearest triangle on the way: its number (in P's order), how far, and where on it */
  hit.cast = (ox, oy, oz, dx, dy, dz, far = 1e9, skip = -1) => {
    const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0, m = 0, best = -1; hit.t = far;
    for (;;) {
      const b = m * 6, x0 = (B[b] - ox) * ix, x1 = (B[b + 3] - ox) * ix, y0 = (B[b + 1] - oy) * iy, y1 = (B[b + 4] - oy) * iy, z0 = (B[b + 2] - oz) * iz, z1 = (B[b + 5] - oz) * iz;
      if (Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0) <= Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), hit.t)) {
        const c = K[m * 2 + 1];
        if (!c) { stack[sp++] = K[m * 2] + 1; m = K[m * 2]; continue; }
        for (let i = K[m * 2], e = i + c; i < e; i++) {
          const q = i * 9, ax = T[q + 3], ay = T[q + 4], az = T[q + 5], bx = T[q + 6], by = T[q + 7], bz = T[q + 8], px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz;
          if (Math.abs(det) < 1e-14) continue;
          const inv = 1 / det, tx = ox - T[q], ty = oy - T[q + 1], tz = oz - T[q + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
          const qx = ty * az - tz * ay, qy = tz * ax - tx * az, qz = tx * ay - ty * ax, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
          const t = (bx * qx + by * qy + bz * qz) * inv; if (t > 1e-5 && t < hit.t && id[i] !== skip) { hit.t = t; hit.u = u; hit.v = v; best = i; }
        }
      }
      if (!sp) break; m = stack[--sp];
    }
    return (hit.i = best < 0 ? -1 : id[best]);
  };
  return hit;
}
