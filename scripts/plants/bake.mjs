// Photographs the plants of grow.mjs: node scripts/plants/bake.mjs <work folder> [rays]   then   python scripts/plants/pack.py <work folder>
//   plants.bin    the light models that stand close by (gzip: header, then arrays)
//   views.raw     every plant from 8 sides at 4 heights: colour + outline, and which way it faces + how much sky it sees
//   sheet.raw     the twigs, the palm frond and the bark that the light models carry
import fs from "node:fs"; import path from "node:path"; import zlib from "node:zlib"; import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { makeScene } from "./trace.mjs";
import { plants, twig, flatFrond, SHEET, random } from "./grow.mjs";

export const TILE = 192, SIDES = 8, HEIGHTS = [4, 26, 48, 72], SS = 3;
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const frame = (p) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], P = p.full.P; for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); } const c = lo.map((v, k) => (v + hi[k]) / 2); let R = 0; for (let i = 0; i < P.length; i += 3) R = Math.max(R, Math.hypot(P[i] - c[0], P[i + 1] - c[1], P[i + 2] - c[2])); return { c, R: R * 1.02 }; };

/** how much of the sky a point sees; leaves in the way let a little light through */
function sky(S, K, rnd, x, y, z, n, rays, skip) {
  let sum = 0, all = 0; const spin = rnd() * 6.283;
  for (let i = 0; i < rays; i++) {
    const u = (i + rnd()) / rays, a = i * 2.39996 + spin, h = 1 - 2 * u, q = Math.sqrt(1 - h * h); let dx = Math.cos(a) * q + n[0] * 1.02, dy = h + n[1] * 1.02, dz = Math.sin(a) * q + n[2] * 1.02; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    const w = dy > 0 ? 0.55 + 0.45 * dy : 0.3, t = S.cast(x, y, z, dx, dy, dz, 3, skip); all += w; sum += t < 0 ? w : K[t] ? w * 0.16 : 0;
  }
  return sum / all;
}

if (!isMainThread) {
  const { rays } = workerData, list = plants().map((p) => ({ p, S: makeScene(Float32Array.from(p.full.P)), ...frame(p) }));
  const flats = [0, 1, 2].map(twig).concat(flatFrond()).map((o) => ({ o, S: makeScene(Float32Array.from(o.P)) }));
  const shade = (o, t, d) => { const q = t * 9, P = o.P, ax = P[q + 3] - P[q], ay = P[q + 4] - P[q + 1], az = P[q + 5] - P[q + 2], bx = P[q + 6] - P[q], by = P[q + 7] - P[q + 1], bz = P[q + 8] - P[q + 2]; let n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]; const l = Math.hypot(...n) || 1, s = n[0] * d[0] + n[1] * d[1] + n[2] * d[2] > 0 ? -1 / l : 1 / l; return n.map((v) => v * s); };
  parentPort.on("message", (job) => {
    const rnd = random(job.id * 7919 + 13);
    if (job.kind === "near") { // light models: what each corner sees of the sky
      const { p, S } = list[job.plant], K = p.full.K, out = [], at = (v) => { const n = p.outward(v); return Math.round(255 * Math.min(1, sky(S, K, rnd, v.x + n.x * 0.05, v.y + n.y * 0.05, v.z + n.z * 0.05, [n.x, n.y, n.z], rays * 4, -1))); };
      for (const c of p.cards) for (const v of c.corners || c.strip.flat().map((s) => s.p)) out.push(at(v));
      for (const v of p.wood) { const n = v.n, q = v.p; out.push(Math.round(255 * Math.min(1, sky(S, K, rnd, q.x + n.x * 0.03, q.y + n.y * 0.03, q.z + n.z * 0.03, [n.x, n.y, n.z], rays * 2, -1)))); }
      parentPort.postMessage({ id: job.id, out: Uint8Array.from(out) }); return;
    }
    const { w, h } = job, out = new Uint8Array(w * h * 7);
    let S, o, K, c, R, D, X, Y, p = null, rx, ry;
    if (job.kind === "view") { const a = (job.side / SIDES) * 6.283185, e = (HEIGHTS[job.height] * Math.PI) / 180; ({ p, S, c, R } = list[job.plant]); o = p.full; D = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]; X = [Math.cos(a), 0, -Math.sin(a)]; Y = [D[1] * X[2] - D[2] * X[1], D[2] * X[0] - D[0] * X[2], D[0] * X[1] - D[1] * X[0]]; rx = ry = (R * w) / (w - 4); }
    else { ({ o, S } = flats[job.plant]); D = [0, 0, 1]; X = [1, 0, 0]; Y = [0, 1, 0]; if (job.plant < 3) { c = [0, SHEET.from + SHEET.half, 0]; rx = ry = (SHEET.half * w) / (w - 4); } else { c = [SHEET.frondLength / 2, 0, 0]; rx = ((SHEET.frondLength / 2) * w) / (w - 4); ry = (SHEET.frondHalf * h) / (h - 4); } R = 2; }
    K = o.K;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let hit = 0, r = 0, g = 0, b = 0, nx = 0, ny = 0, ao = 0;
      for (let s = 0; s < SS * SS; s++) {
        const u = (((x + ((s % SS) + 0.5) / SS) / w) * 2 - 1) * rx, v = (1 - ((y + (Math.floor(s / SS) + 0.5) / SS) / h) * 2) * ry, ox = c[0] + X[0] * u + Y[0] * v + D[0] * R * 1.5, oy = c[1] + X[1] * u + Y[1] * v + D[1] * R * 1.5, oz = c[2] + X[2] * u + Y[2] * v + D[2] * R * 1.5;
        const t = S.cast(ox, oy, oz, -D[0], -D[1], -D[2]); if (t < 0) continue; const far = S.t, q = [ox - D[0] * far, oy - D[1] * far, oz - D[2] * far]; let n = shade(o, t, [-D[0], -D[1], -D[2]]); hit++;
        if (p && K[t]) { const m = p.outward({ clone: () => ({ x: q[0], y: q[1], z: q[2], sub(k) { this.x -= k.x; this.y -= k.y; this.z -= k.z; return this; }, normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } }) }); n = [m.x + n[0] * 0.55, m.y + n[1] * 0.55, m.z + n[2] * 0.55]; const l = Math.hypot(...n); n = n.map((e) => e / l); }
        const a = p ? sky(S, K, rnd, q[0] + D[0] * 0.006, q[1] + D[1] * 0.006, q[2] + D[2] * 0.006, n, rays, t) : 0.35 + 0.65 * sky(S, K, rnd, q[0], q[1], q[2] + 0.002, n, rays, t);
        r += lin(Math.min(1, o.C[t * 3])); g += lin(Math.min(1, o.C[t * 3 + 1])); b += lin(Math.min(1, o.C[t * 3 + 2])); nx += n[0] * X[0] + n[1] * X[1] + n[2] * X[2]; ny += n[0] * Y[0] + n[1] * Y[1] + n[2] * Y[2]; ao += a;
      }
      if (!hit) continue; const i = (y * w + x) * 7, k = p ? 1 / hit : ao / hit / hit;
      out[i] = 255 * srgb(r * k); out[i + 1] = 255 * srgb(g * k); out[i + 2] = 255 * srgb(b * k); out[i + 3] = (255 * hit) / (SS * SS); out[i + 4] = 127.5 + (127.5 * nx) / hit; out[i + 5] = 127.5 + (127.5 * ny) / hit; out[i + 6] = 255 * Math.min(1, ao / hit);
    }
    parentPort.postMessage({ id: job.id, out }, [out.buffer]);
  });
} else {
  const work = process.argv[2], rays = +(process.argv[3] || 14), root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), t0 = Date.now(), all = plants(), jobs = [];
  fs.mkdirSync(work, { recursive: true });
  all.forEach((_, plant) => { jobs.push({ kind: "near", plant }); for (let height = 0; height < 4; height++) for (let side = 0; side < SIDES; side++) jobs.push({ kind: "view", plant, side, height, w: TILE, h: TILE }); });
  SHEET.twigs.forEach((_, plant) => jobs.push({ kind: "flat", plant, w: 512, h: 512 })); jobs.push({ kind: "flat", plant: 3, w: SHEET.frond[2], h: SHEET.frond[3] });
  jobs.forEach((j, id) => { j.id = id; }); const done = []; let next = 0;
  await Promise.all(Array.from({ length: 20 }, () => new Promise((ok, no) => { const wk = new Worker(fileURLToPath(import.meta.url), { workerData: { rays } }), feed = () => { if (next < jobs.length) wk.postMessage(jobs[next++]); else { wk.terminate(); ok(); } }; wk.on("message", (m) => { done[m.id] = m.out; feed(); }); wk.on("error", no); feed(); })));
  const VW = TILE * SIDES, VH = TILE * 4 * all.length, views = new Uint8Array(VW * VH * 7), sheet = new Uint8Array(1024 * 1024 * 7);
  const put = (to, W, x0, y0, j) => { for (let y = 0; y < j.h; y++) to.set(done[j.id].subarray(y * j.w * 7, (y + 1) * j.w * 7), ((y0 + y) * W + x0) * 7); };
  for (const j of jobs) { if (j.kind === "view") put(views, VW, j.side * TILE, (j.plant * 4 + j.height) * TILE, j); if (j.kind === "flat") put(sheet, 1024, ...(j.plant < 3 ? SHEET.twigs[j.plant] : SHEET.frond.slice(0, 2)), j); }
  fs.writeFileSync(path.join(work, "views.raw"), views); fs.writeFileSync(path.join(work, "sheet.raw"), sheet); fs.writeFileSync(path.join(work, "size.txt"), `${VW} ${VH}`);

  // the light models: leaves first, in mixed order, so that a part of them is still the whole crown
  const head = { tile: TILE, sides: SIDES, heights: HEIGHTS, plants: [] }, bodies = []; let at = 0;
  all.forEach((p, i) => {
    const sees = done[jobs.find((j) => j.kind === "near" && j.plant === i).id], pos = [], nor = [], uv = [], col = [], idx = []; let s = 0; const { c, R } = frame(p);
    const v = (q, n, u, tone, see, leaf) => { pos.push(q.x, q.y, q.z); nor.push(...[n.x, n.y, n.z].map((e) => Math.round(127 * e)), 0); uv.push(Math.round(u[0] * 65535), Math.round(u[1] * 65535)); col.push(Math.round(tone * 170), see, leaf ? 255 : 0, Math.round(255 * Math.min(1, q.y / 4))); return pos.length / 3 - 1; };
    for (const card of p.cards) { const old = Math.min(1.5, card.tone);
      if (card.corners) { const k = card.corners.map((q, e) => v(q, p.outward(q), card.uv[e], old, sees[s++], 1)); idx.push(k[0], k[1], k[2], k[0], k[2], k[3]); }
      else { const rows = card.strip.map((r) => r.map((e) => v(e.p, p.outward(e.p), e.uv, old * (card.dry ? 1.12 : 1), sees[s++], 1))); for (let r = 0; r + 1 < rows.length; r++) for (const e of [0, 1]) idx.push(rows[r][e], rows[r + 1][e], rows[r + 1][e + 1], rows[r][e], rows[r + 1][e + 1], rows[r][e + 1]); } }
    const leaves = idx.length, B = i === all.length - 1 ? SHEET.palmBark : SHEET.bark;
    for (const e of p.wood) idx.push(v(e.p, e.n, [(B[0] + 3 + e.u * (B[2] - 6)) / 1024, (B[1] + 3 + e.v * (B[3] - 6)) / 1024], 1, sees[s++], 0));
    const parts = [Float32Array.from(pos), Int8Array.from(nor), Uint16Array.from(uv), Uint8Array.from(col), Uint16Array.from(idx)].map((a) => Buffer.from(a.buffer)); head.plants.push({ name: p.name, c, R, n: pos.length / 3, leaves, idx: idx.length, at }); for (const b of parts) { const pad = Buffer.alloc((4 - (b.length % 4)) % 4); bodies.push(b, pad); at += b.length + pad.length; }
  });
  const json = Buffer.from(JSON.stringify(head).padEnd(1200, " ")), len = Buffer.alloc(4); len.writeUInt32LE(json.length); const bin = zlib.gzipSync(Buffer.concat([len, json, ...bodies]), { level: 9 });
  fs.writeFileSync(path.join(root, "public/assets/plants.bin"), bin); console.log(`plants.bin ${bin.length >> 10} KB; views ${VW} x ${VH}; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
