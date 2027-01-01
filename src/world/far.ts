// The far shore: a mountain range across the water behind the city, pale with distance. It is what tells the eye
// how big everything is; with nothing but empty sea behind it, a city looks like a model on a table.
import * as THREE from "three";
import { ORDER, type World } from "./context";

export function farShore(w: World) {
  const haze = (w.scene.fog as THREE.FogExp2).color, night = w.mode === "night", day = w.mode === "day";
  const back = Math.atan2(w.LOOK.z - w.camPos.z, w.LOOK.x - w.camPos.x), size = Math.sqrt(w.k);
  const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), e = (t: number) => t * t * (3 - 2 * t), u = e(x - i), v = e(y - j);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  };
  /** sharp crests with smaller ones on their flanks */
  const ridges = (x: number, y: number) => { let h = 0, a = 0.56, f = 1; for (let o = 0; o < 5; o++) { const n = 1 - Math.abs(2 * noise(x * f + o * 7.3, y * f - o * 3.1) - 1); h += a * n * n; a *= 0.46; f *= 2.13; } return h; };
  const low = w.tier.detail === 0, A = low ? 220 : 340, R = low ? 16 : 26, SPAN = 2.7, r0 = 3600 * size, r1 = 9800 * size;
  const at = (i: number, j: number) => {
    const s = (i / A) * 2 - 1, a = back + s * SPAN * 0.5 + 0.12, t = j / R, r = r0 + (r1 - r0) * t + Math.sin(s * 9) * 260 * size;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, ends = Math.pow(Math.max(0, 1 - Math.abs(s) ** 2.6), 1.2);
    // foothills by the water, the high range far behind them, lower towards the middle so the towers keep the sky
    const rise = Math.pow(Math.min(1, t * 1.25), 1.1) * (0.62 + 0.38 * Math.min(1, Math.abs(s) * 2.2));
    return new THREE.Vector3(x, ends * rise * 1150 * size * ridges(x / (2300 * size) + 11, z / (2300 * size) + 4) - 4, z);
  };
  const P: THREE.Vector3[] = [], index: number[] = [];
  for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) P.push(at(i, j));
  for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry().setFromPoints(P);
  g.setIndex(index); g.computeVertexNormals();
  const n = g.attributes.normal, col = new Float32Array(P.length * 3), c = new THREE.Color(), v = new THREE.Vector3();
  const rock = new THREE.Color(day ? "#5d7280" : night ? "#1a2546" : "#6d5f6b"), sun = new THREE.Color(w.P.keyCol).multiplyScalar(day ? 0.34 : night ? 0.02 : 0.42);
  P.forEach((p, i) => {
    v.fromBufferAttribute(n, i); if (v.y < 0) v.negate();
    const facing = Math.max(0, v.dot(w.keyDir)), t = Math.floor(i / (A + 1)) / R;
    c.copy(rock).multiplyScalar(0.55 + 0.45 * v.y);
    c.r += sun.r * facing; c.g += sun.g * facing; c.b += sun.b * facing;
    // air between here and there: thickest low down and far off
    c.lerp(haze, Math.min(1, (day ? 0.3 : 0.44) + 0.26 * t + 0.45 * Math.exp(-p.y / (130 * size))));
    c.toArray(col, i * 3);
  });
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  m.name = "far-shore"; m.userData.dynamic = true; m.renderOrder = ORDER.sea + 1; m.frustumCulled = false;
  w.scene.add(m);
}
