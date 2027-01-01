// The harbour cranes, the airport's buildings and the stadium, made like the vehicles (see craft.ts): shapes worked out
// here, and one painted picture for glass, seats, steel and signs. In metres; y = 0 is the ground.
import * as THREE from "three";
import { crate, label, turned, wheel } from "./big";
import { box, disc, line, pictures, poly, Shape, Sheet, uvOf, type Area, type Kit, type Look, type P3 } from "./craft";

const MATT: Look = { rough: 0.7 }, WHITE: Look = { tone: "#f0efeb", rough: 0.4 }, CONCRETE: Look = { tone: "#bdb9b0", rough: 0.85 }, STEEL: Look = { tone: "#6c7176", rough: 0.5 };
/** the picture's own surface, but in another colour */
const tinted = (o: Shape, tone: string) => o.look({ tone, rough: 1, paint: 1, glow: 1 });

/** a beam of w by h between two points */
function beam(o: Shape, a: P3, b: P3, w: number, h = w) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), D = B.clone().sub(A).normalize(), X = (Math.abs(D.y) > 0.98 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)).cross(D).normalize(), Y = D.clone().cross(X);
  const ends = [A, B].map((p) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => p.clone().addScaledVector(X, (x * w) / 2).addScaledVector(Y, (y * h) / 2).toArray() as P3));
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; o.quad(ends[0][i], ends[0][j], ends[1][j], ends[1][i]); }
  o.quad(ends[0][3], ends[0][2], ends[0][1], ends[0][0]); o.quad(ends[1][0], ends[1][1], ends[1][2], ends[1][3]);
}
/** a handrail along points */
function railing(o: Shape, pts: P3[], high = 1.05, r = 0.035) {
  for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2.4)), up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]]; for (const h of [high, high * 0.5]) o.rod(up(a, h), up(b, h), r, r, 3); for (let k = 0; k <= n; k++) { const p = a.map((v, j) => v + ((b[j] - v) * k) / n) as P3; o.rod(p, up(p, high), r, r, 3); } }
}

// ---------- the picture ----------
interface Art { port: Area; house: Area; cab: Area; side: Area; end: Area; lid: Area; air: Area; land: Area; gable: Area; roof: Area; sign: Area; doors: Area; sheet: Area; seats: Area; skin: Area; top: Area; pitch: Area; screen: Area }
function paintAll(sh: Sheet): Art {
  let seed = 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const a: Art = {
    pitch: sh.area(65, 45, 11, -32.5, -22.5), air: sh.area(16, 12, 19), land: sh.area(16, 8.6, 19), gable: sh.area(12, 12, 19, 2, 0), skin: sh.area(12, 22, 15), seats: sh.area(12, 9, 26), roof: sh.area(8, 20, 15), top: sh.area(12, 18, 13),
    doors: sh.area(24, 11.6, 14, -12), sheet: sh.area(8, 7, 14), sign: sh.area(34, 2.2, 26), port: sh.area(14, 1.4, 34), house: sh.area(10, 4.2, 20), cab: sh.area(3, 2.6, 40), side: sh.area(12.2, 2.6, 18), end: sh.area(2.45, 2.6, 18), lid: sh.area(12.2, 2.45, 14), screen: sh.area(12, 5, 22),
  };
  /** tall glass between slim frames, with people and lamps behind it after dark */
  const glass = (t: Area, x0: number, x1: number, y0: number, y1: number, step: number, rows: number[], glow: number, people = true) => {
    sh.draw(t, box(x0, y0, x1, y1), "#1b2a35", { rough: 0.05, glow: glow * 0.62 });
    // the hall behind it: some parts brighter than others, pillars, desks and flight boards
    for (let x = x0; x < x1; x += step) { const k = 0.6 + rnd() * 0.6, h = y1 - y0; sh.draw(t, box(x, y0 + h * 0.3, x + step, y1), "#1b2a35", { rough: 0.05, glow: Math.min(0.58, glow * k) }); sh.draw(t, box(x, y0 + h * 0.8, x + step, y1), "#1b2a35", { rough: 0.05, glow: Math.min(0.58, glow * (k + 0.25)) }); if (rnd() < 0.5) sh.draw(t, box(x + 0.5, y0, x + 0.8, y1), "#131d25", { rough: 0.05, glow: 0.14 }); if (people && rnd() < 0.55) sh.draw(t, box(x + 0.3, y0 + 0.1, x + step * 0.8, y0 + 0.95), "#131d25", { rough: 0.05, glow: 0.16 }); if (people && rnd() < 0.3) sh.draw(t, box(x + 0.25, y0 + 2.35, x + step - 0.25, y0 + 3.1), "#14304f", { rough: 0.05, glow: 0.12 }); }
    for (let x = x0 + 0.6; people && x < x1 - 0.4; x += 0.55 + rnd() * 1.7) { const h = 1.55 + rnd() * 0.25, f = y0 + 0.1; sh.draw(t, disc(x, f + h, 0.15), "#101820", { rough: 0.05, glow: 0.1 }); sh.draw(t, box(x - 0.24, f, x + 0.24, f + h - 0.14, 0.15), "#101820", { rough: 0.05, glow: 0.1 }); }
    for (let x = x0 + 1; x < x1; x += 2) sh.draw(t, box(x - 0.55, y1 - 0.5, x + 0.55, y1 - 0.38), "#ffffff", { rough: 0.05, glow: 0.58 });
    for (const y of rows) sh.draw(t, line([[x0, y], [x1, y]]), "#d5d8d9", { rough: 0.35 }, 0.11); for (let x = x0; x <= x1 + 0.01; x += step) sh.draw(t, line([[x, y0], [x, y1]]), "#e3e5e5", { rough: 0.35 }, 0.15);
  };
  // the terminal from the apron: doors for luggage and machines below, the gate lounge above
  sh.draw(a.air, box(-1, -1, 20, 20), "#c9c6be", MATT); sh.shade(a.air, 0, 2.5, 0.35);
  for (const [x, w, dark] of [[0.7, 3.4, 1], [4.9, 3.4, 0], [9.1, 1.2, 1], [11.2, 4, 0]]) { sh.draw(a.air, box(x, 0, x + w, 2.7), dark ? "#26292c" : "#8f979c", { rough: 0.6, glow: dark ? 0.25 : 0 }); if (!dark) for (let y = 0.25; y < 2.7; y += 0.25) sh.draw(a.air, line([[x, y], [x + w, y]]), "#757d82", MATT, 0.05); sh.draw(a.air, box(x - 0.08, 2.7, x + w + 0.08, 2.86), "#e0b43a", MATT); }
  sh.draw(a.air, box(-1, 3.25, 20, 3.75), "#eceae5", { rough: 0.4 }); glass(a.air, 0, 16, 3.75, 11.7, 2, [5.9, 7.8, 9.7], 0.46);
  sh.draw(a.land, box(-1, -1, 20, 20), "#dedbd3", MATT); glass(a.land, 0, 16, 0, 8.3, 2, [2.7, 4.4, 6.3], 0.5); for (const x of [2.2, 10.2]) { sh.draw(a.land, box(x - 0.1, 0, x + 3.7, 2.7), "#2b3035", { rough: 0.3 }); for (const d of [0.05, 1.85]) sh.draw(a.land, box(x + d, 0.05, x + d + 1.7, 2.5), "#1b2a35", { rough: 0.05, glow: 0.58 }); } sh.draw(a.land, box(-1, 2.72, 20, 3.3), "#1b3150", { rough: 0.4 });
  sh.text(a.land, "Departures", 4, 2.88, 0.27, "#ffffff", { rough: 0.4, glow: 1 }, undefined, true); sh.text(a.land, "Arrivals", 12, 2.88, 0.27, "#ffffff", { rough: 0.4, glow: 1 }, undefined, true);
  sh.draw(a.gable, box(-1, -1, 20, 20), "#dad7cf", MATT); sh.shade(a.gable, 0, 2.5, 0.3); glass(a.gable, 3, 13, 3.75, 12, 2, [5.9, 7.8, 9.7], 0.44); for (const x of [4, 9]) sh.draw(a.gable, box(x, 0, x + 1.1, 2.3), "#4e565c", MATT);
  // roof sheets with standing seams, and a band of skylights
  sh.draw(a.roof, box(-1, -1, 30, 30), "#dfe1e1", { rough: 0.45 }); for (let x = 0; x <= 8; x += 0.5) sh.draw(a.roof, line([[x, 0], [x, 20]]), "#c0c4c5", { rough: 0.45 }, 0.07); for (const y of [7.4, 12.6]) { sh.draw(a.roof, box(0.9, y, 7.1, y + 1.5, 0.1), "#c9cccd", MATT); for (let k = 0; k < 4; k++) sh.draw(a.roof, box(1.05 + k * 1.52, y + 0.14, 2.45 + k * 1.52, y + 1.36), "#223442", { rough: 0.05, glow: 0.35 }); }
  sh.draw(a.sign, box(-1, -1, 40, 9), "#16263e", { rough: 0.35 }); sh.text(a.sign, "Repopolis International Airport", 17, 0.62, 1.1, "#ffffff", { rough: 0.3, glow: 0.7 }, undefined, true);
  // hangars: ribbed sheet, and doors in six leaves
  sh.draw(a.sheet, box(-1, -1, 30, 30), "#c3c8ca", { rough: 0.55 }); for (let x = 0.2; x < 8; x += 0.4) { sh.draw(a.sheet, line([[x, -1], [x, 9]]), "#a7adb0", { rough: 0.55 }, 0.13); sh.draw(a.sheet, line([[x + 0.13, -1], [x + 0.13, 9]]), "#d8dcdd", { rough: 0.55 }, 0.06); } sh.shade(a.sheet, 0, 3, 0.35);
  sh.draw(a.doors, box(-20, -1, 20, 20), "#c3c8ca", { rough: 0.55 }); for (let x = -12; x < 12; x += 0.5) sh.draw(a.doors, line([[x, 7.6], [x, 12]]), "#aab0b3", { rough: 0.55 }, 0.12);
  for (let k = 0; k < 6; k++) { const x = -10.5 + k * 3.5; sh.draw(a.doors, box(x + 0.05, 0.05, x + 3.45, 7.5), k === 2 || k === 3 ? "#2a2f33" : "#e6e8e8", { rough: 0.5, glow: k === 2 || k === 3 ? 0.5 : 0 }); if (k !== 2 && k !== 3) { for (let y = 1.2; y < 7.4; y += 1.2) sh.draw(a.doors, line([[x + 0.05, y], [x + 3.45, y]]), "#c5cacc", MATT, 0.06); for (let j = 0; j < 3; j++) sh.draw(a.doors, box(x + 0.3 + j * 1.02, 5.1, x + 1.05 + j * 1.02, 5.9), "#1b2a35", { rough: 0.05, glow: 0.45 }); } }
  sh.draw(a.doors, box(-20, 7.5, 20, 7.75), "#6d7478", MATT); sh.text(a.doors, "Repopolis Air", 0, 8.35, 0.95, "#1c4e80", { rough: 0.5 }, undefined, true); sh.shade(a.doors, 0, 2, 0.3);
  // cranes: the name on the boom, the winch house, the driver's cab
  sh.draw(a.port, box(-1, -1, 40, 9), "#ffffff", { paint: 1, rough: 0.45 }); sh.text(a.port, "PORT OF REPOPOLIS", 7, 0.34, 0.74, "#f4f2ec", { rough: 0.5 }, undefined, true);
  sh.draw(a.house, box(-1, -1, 20, 9), "#e9e8e3", { rough: 0.5 }); for (let x = 0.25; x < 10; x += 0.5) sh.draw(a.house, line([[x, 0], [x, 4.2]]), "#d0cfc9", MATT, 0.07); for (const x of [1, 6.6]) { sh.draw(a.house, box(x, 1.5, x + 2.2, 3), "#55595c", MATT); for (let y = 1.65; y < 3; y += 0.22) sh.draw(a.house, line([[x, y], [x + 2.2, y]]), "#888d90", MATT, 0.06); } sh.draw(a.house, box(4.3, 0.1, 5.3, 2.2), "#8c9296", MATT); sh.shade(a.house, 0, 1.2, 0.25);
  sh.draw(a.cab, box(-1, -1, 9, 9), "#f0efeb", { rough: 0.35 }); sh.draw(a.cab, box(0.15, 0.35, 2.85, 2.3, 0.1), "#16212b", { rough: 0.05, glow: 0.35 }); for (const x of [1.05, 1.95]) sh.draw(a.cab, line([[x, 0.35], [x, 2.3]]), "#e3e2dd", MATT, 0.07);
  // containers in the yard
  const steel = (t: Area, w: number, h: number, ribs: number) => { const P: Look = { paint: 1, rough: 0.6 }; sh.draw(t, box(-1, -1, 20, 9), "#e2e2e2", P); for (let i = 0; i < ribs; i++) { const x = ((i + 0.5) / ribs) * w; sh.draw(t, line([[x, 0.2], [x, h - 0.2]]), "#a6a6a6", P, (w / ribs) * 0.36); sh.draw(t, line([[x + (w / ribs) * 0.3, 0.2], [x + (w / ribs) * 0.3, h - 0.2]]), "#ffffff", P, (w / ribs) * 0.15); } sh.draw(t, box(0.07, 0.07, w - 0.07, h - 0.07), "#9c9c9c", P, 0.16); };
  steel(a.side, 12.2, 2.6, 30); steel(a.lid, 12.2, 2.45, 26); steel(a.end, 2.45, 2.6, 1); for (const x of [0.45, 0.9, 1.55, 2]) sh.draw(a.end, line([[x, 0.15], [x, 2.45]]), "#f0f0f0", { paint: 0.5, rough: 0.4 }, 0.07); sh.draw(a.end, line([[1.22, 0], [1.22, 2.6]]), "#6e6e6e", { paint: 1, rough: 0.6 }, 0.06); sh.shade(a.side, 0, 1.2, 0.25);
  // the stadium: rows of seats with stairs, the lattice round the outside, roof sheets, the screen
  sh.draw(a.seats, box(-1, -1, 20, 20), "#77756f", MATT); for (let y = 0.1; y < 9; y += 0.72) { sh.draw(a.seats, box(-1, y - 0.1, 20, y + 0.08), "#4d4c49", MATT); for (let x = 1.0; x < 11.4; x += 0.5) { if (Math.abs(x - 5.9) < 0.5) continue; const v = Math.round(200 + rnd() * 55); sh.draw(a.seats, box(x, y + 0.1, x + 0.41, y + 0.52, 0.08), `rgb(${v},${v},${v})`, { rough: 0.5, glow: 0.14 }); } }
  for (const x of [0, 5.9, 12]) for (let y = 0; y < 9; y += 0.36) sh.draw(a.seats, box(x - 0.42, y, x + 0.42, y + 0.2), "#c9c6bd", MATT); sh.draw(a.seats, box(3, 2.6, 4.5, 4.4, 0.05), "#17181a", { rough: 0.8, glow: 0.3 }); sh.draw(a.seats, box(2.85, 2.5, 4.65, 4.5, 0.05), "#c9c6bd", MATT, 0.14);
  sh.draw(a.skin, box(-1, -1, 20, 30), "#39424a", { rough: 0.3, glow: 0.3 }); sh.draw(a.skin, box(-1, 0, 20, 4.2), "#1b2a35", { rough: 0.05, glow: 0.46 }); for (let x = 0; x <= 12; x += 1.5) sh.draw(a.skin, line([[x, 0], [x, 4.2]]), "#cfd2d2", MATT, 0.16); for (const x of [3.1, 9.1]) { sh.draw(a.skin, box(x - 1.2, 0, x + 1.2, 3.1), "#22272b", { rough: 0.5, glow: 0.56 }); sh.draw(a.skin, box(x - 1.4, 3.1, x + 1.4, 3.7), "#b3272d", { rough: 0.4 }); } sh.draw(a.skin, box(-1, 4.2, 20, 4.9), "#e4e3de", MATT);
  for (let j = 0; j < 6; j++) for (let i = -1; i < 5; i++) { const w = 3, h = 2.85, x = i * w + (j % 2 ? w / 2 : 0) + w / 2, y = 5 + j * h * 1.0 + h * 0.5, lit = rnd(), q = (k: number) => poly([[x, y - h * k], [x + (w / 2) * k * 1.0, y], [x, y + h * k], [x - (w / 2) * k, y]]); sh.draw(a.skin, q(0.93), lit < 0.3 ? "#aebcc6" : lit < 0.65 ? "#eef0ef" : "#dfe2e2", { rough: lit < 0.3 ? 0.18 : 0.4, glow: lit < 0.3 ? 0.5 : 0.08 }); }
  sh.draw(a.top, box(-1, -1, 20, 30), "#e6e6e2", { rough: 0.85 }); for (let x = 0; x <= 12; x += 2) sh.draw(a.top, line([[x, 0], [x, 18]]), "#cfd1d0", MATT, 0.14); for (let y = 0; y < 18; y += 3) sh.draw(a.top, line([[0, y], [12, y]]), "#dcdddb", MATT, 0.08); sh.draw(a.top, box(-1, 12.2, 20, 17.4), "#b4c5cd", { rough: 0.6, glow: 0.3 }); for (let x = 0; x <= 12; x += 1) sh.draw(a.top, line([[x, 12.2], [x, 17.4]]), "#e6eaeb", MATT, 0.1); for (const y of [12.2, 14.8, 17.4]) sh.draw(a.top, line([[0, y], [12, y]]), "#dfe3e4", MATT, 0.16);
  const field: Look = { rough: 0.9, glow: 0.68 }, L = "#dfe6dc"; sh.draw(a.pitch, box(-40, -40, 40, 40), "#a8553c", field); sh.draw(a.pitch, box(-27.5, -18.5, 27.5, 18.5, 3), "#47753a", field); for (let k = 0; k < 10; k++) sh.draw(a.pitch, box(-25 + k * 5, -16, -20 + k * 5, 16), k % 2 ? "#56883f" : "#467539", field);
  for (let i = 0; i < 2200; i++) sh.draw(a.pitch, disc(rnd() * 54 - 27, rnd() * 36 - 18, 0.1 + rnd() * 0.25), rnd() < 0.5 ? "rgba(30,70,20,.16)" : "rgba(150,190,90,.12)", field);
  const mark = (p: Path2D) => sh.draw(a.pitch, p, L, field, 0.2); mark(box(-23.5, -14.5, 23.5, 14.5)); mark(line([[0, -14.5], [0, 14.5]])); mark(disc(0, 0, 4.1)); sh.draw(a.pitch, disc(0, 0, 0.25), L, field); for (const m of [-1, 1]) { const at = (d: number, w: number) => box(Math.min(m * 23.5, m * (23.5 - d)), -w, Math.max(m * 23.5, m * (23.5 - d)), w); mark(at(7.4, 9)); mark(at(2.5, 4.1)); sh.draw(a.pitch, disc(m * 18.5, 0, 0.22), L, field); for (const z of [-14.5, 14.5]) { const c = new Path2D(); c.arc(m * 23.5, z, 0.9, 0, 7); sh.draw(a.pitch, c, L, field, 0.12); } }
  for (const r of [0.6, 1.7]) sh.draw(a.pitch, box(-30 - r, -20.5 - r * 0.6, 30 + r, 20.5 + r * 0.6, 12), "#d8a08c", field, 0.1);
  sh.draw(a.screen, box(-1, -1, 20, 9), "#0b1422", { rough: 0.3 }); sh.draw(a.screen, box(0.2, 0.2, 11.8, 4.8), "#12305a", { rough: 0.3, glow: 1 }); sh.draw(a.screen, box(0.2, 3.5, 11.8, 4.8), "#1d4f86", { rough: 0.3, glow: 1 }); sh.text(a.screen, "REPO UNITED", 6, 3.82, 0.65, "#c9d6e6", { rough: 0.3, glow: 1 }, undefined, true); sh.text(a.screen, "2 : 1", 6, 0.95, 1.7, "#c9d6e6", { rough: 0.3, glow: 1 }, undefined, true);
  return a;
}

// ---------- a harbour crane (x towards the water, z along the quay) ----------
function crane(art: Art, near: boolean, up: boolean) {
  const o = new Shape(), steel: Look = { paint: 1, rough: 0.45 }, n = near ? 6 : 3, LAND = -9, SEA = 6, Z = 8.6, G = 31;
  o.look(steel);
  for (const z of [-Z, Z]) {
    beam(o, [LAND, 2.2, z], [LAND, G, z * 0.82], 1.25); beam(o, [SEA, 2.2, z], [SEA, G + 1, z * 0.82], 1.35);
    beam(o, [LAND, 11.8, z * 0.95], [SEA, 11.8, z * 0.95], 1, 1.5); beam(o, [LAND, 12.4, z * 0.95], [SEA, G - 1.4, z * 0.83], 0.6); beam(o, [LAND, G - 0.9, z * 0.82], [SEA, G - 0.9, z * 0.82], 0.9, 1.2);
  }
  for (const x of [LAND, SEA]) { beam(o, [x, 2.3, -Z - 1.2], [x, 2.3, Z + 1.2], 1.3, 1.5); beam(o, [x, 12, -Z], [x, 12, Z], 1.1, 1.7); beam(o, [x, G - 0.4, -Z * 0.86], [x, G - 0.4, Z * 0.86], 1.1, 1.5); }
  // the girder over the quay, then the boom over the ship; it is lifted when no ship lies there
  const hinge: P3 = [SEA + 1.6, G + 1.4, 0], a = up ? 1.36 : 0, at = (d: number, h: number, z: number): P3 => [hinge[0] + Math.cos(a) * d - Math.sin(a) * h, hinge[1] + Math.sin(a) * d + Math.cos(a) * h, z], LONG = 33;
  for (const z of [-2.9, 2.9]) { beam(o, [-25, G + 1.4, z], [hinge[0], G + 1.4, z], 0.95, 2); beam(o, at(0.1, 0, z), at(LONG - 6, 0, z), 0.9, 1.9); beam(o, at(LONG - 6, 0.2, z), at(LONG, 0.45, z), 0.85, 1.2); }
  for (let x = -24.5; x < hinge[0]; x += near ? 4.5 : 9) beam(o, [x, G + 1.9, -2.9], [x, G + 1.9, 2.9], 0.5); for (let d = 3; d <= LONG; d += near ? 4.9 : 9.8) beam(o, at(d, 0.5, -2.9), at(d, 0.5, 2.9), 0.5);
  // the tall frame and the bars that carry the boom
  const peak: P3 = [3.4, 47.5, 0]; for (const z of [-3, 3]) { beam(o, [SEA, G + 1.5, z * 1.7], [peak[0], peak[1], z * 0.5], 0.75); beam(o, [LAND + 1, G + 2, z * 1.2], [peak[0] - 0.3, peak[1] - 0.4, z * 0.5], 0.5); } beam(o, [peak[0], peak[1], -2.2], [peak[0], peak[1], 2.2], 0.9); beam(o, [4.5, 40, -3.1], [4.5, 40, 3.1], 0.5);
  o.look({ tone: "#8d9296", rough: 0.4 }); for (const z of [-1.9, 1.9]) { o.rod([peak[0], peak[1], z * 0.8], [-23.5, G + 2.3, z * 1.45], 0.14, 0.14, n); if (up) o.rod([peak[0], peak[1], z * 0.8], at(15, 0.9, z * 1.45), 0.13, 0.13, n); else for (const d of [14, LONG - 4]) o.rod([peak[0], peak[1], z * 0.8], at(d, 0.9, z * 1.45), 0.14, 0.14, n); }
  for (const s of [1, -1]) label(o, art.port, 14, 1.4, 1, 1, (u, v) => at(s > 0 ? 9 + u * 14 : 23 - u * 14, -0.7 + v * 1.4, s * 3.38));
  // the winch house at the back
  const hx0 = -22.5, hx1 = -12.5, hy = G + 2.5; o.drawn(); for (const z of [-3.3, 3.3]) o.quad([hx0, hy, z], [hx1, hy, z], [hx1, hy + 4.2, z], [hx0, hy + 4.2, z], [uvOf(art.house, 0, 0), uvOf(art.house, 10, 0), uvOf(art.house, 10, 4.2), uvOf(art.house, 0, 4.2)]); for (const x of [hx0, hx1]) o.quad([x, hy, -3.3], [x, hy, 3.3], [x, hy + 4.2, 3.3], [x, hy + 4.2, -3.3], [uvOf(art.house, 0, 0), uvOf(art.house, 6.6, 0), uvOf(art.house, 6.6, 4.2), uvOf(art.house, 0, 4.2)]); o.look({ tone: "#cfd0cc", rough: 0.6 }); crate(o, hx0 - 0.2, hx1 + 0.2, hy + 4.2, hy + 4.45, -3.5, 3.5); crate(o, hx0 - 0.9, hx1 + 0.9, hy - 0.15, hy, -4.1, 4.1);
  // the trolley, the driver's cab under it, and a box on its ropes
  const tx = up ? -3 : 18.4, ty = G + 0.2; o.look(STEEL); crate(o, tx - 2, tx + 2, ty - 0.1, ty + 0.5, -2.6, 2.6);
  { const cx = tx - 3.6, y0 = ty - 3; o.drawn(); for (const [p, q] of [[[cx - 1.1, 1.2], [cx + 1.1, 1.2]], [[cx + 1.1, 1.2], [cx + 1.1, 3.4]], [[cx + 1.1, 3.4], [cx - 1.1, 3.4]], [[cx - 1.1, 3.4], [cx - 1.1, 1.2]]]) o.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y0 + 2.6, q[1]], [p[0], y0 + 2.6, p[1]], [uvOf(art.cab, 0, 0), uvOf(art.cab, 3, 0), uvOf(art.cab, 3, 2.6), uvOf(art.cab, 0, 2.6)]); o.look(WHITE); crate(o, cx - 1.2, cx + 1.2, y0 + 2.6, y0 + 2.8, 1.1, 3.5); o.look({ tone: "#16212b", rough: 0.05 }); crate(o, cx - 1.1, cx + 1.1, y0 - 0.05, y0, 1.2, 3.4); }
  const drop = up ? 9 : 10.5; o.look({ tone: "#2a2c2f", rough: 0.6 }); for (const x of [-0.9, 0.9]) for (const z of [-2.2, 2.2]) o.rod([tx + x, ty, z], [tx + x * 0.8, ty - drop, z * 1.3], 0.05, 0.05, 3); o.look({ tone: "#d9a520", rough: 0.5 }); crate(o, tx - 1.2, tx + 1.2, ty - drop - 0.4, ty - drop, -5.9, 5.9);
  if (!up) { const y = ty - drop - 3.05, x0 = tx - 1.22, x1 = tx + 1.22; tinted(o, "#ffffff"); for (const x of [x0, x1]) o.quad([x, y, -6.1], [x, y, 6.1], [x, y + 2.6, 6.1], [x, y + 2.6, -6.1], [uvOf(art.side, 0, 0), uvOf(art.side, 12.2, 0), uvOf(art.side, 12.2, 2.6), uvOf(art.side, 0, 2.6)]); for (const z of [-6.1, 6.1]) o.quad([x0, y, z], [x1, y, z], [x1, y + 2.6, z], [x0, y + 2.6, z], [uvOf(art.end, 0, 0), uvOf(art.end, 2.45, 0), uvOf(art.end, 2.45, 2.6), uvOf(art.end, 0, 2.6)]); o.look({ paint: 1, rough: 0.6 }); crate(o, x0, x1, y + 2.55, y + 2.6, -6.1, 6.1); crate(o, x0, x1, y, y + 0.05, -6.1, 6.1); }
  // wheels on the quay's rails, warning stripes, stairs up one leg, walkways, lamps
  for (const x of [LAND, SEA]) for (const z of [-Z, Z]) { o.look({ tone: "#d9a520", rough: 0.6 }); crate(o, x - 0.55, x + 0.55, 0.75, 1.6, z - 2.3, z + 2.3); if (near) for (const d of [-1.7, -0.6, 0.6, 1.7]) wheel(o, x, 0.42, z + d, 0.42, 0.3, 10); else { o.look({ tone: "#1b1c1e", rough: 0.9 }); crate(o, x - 0.2, x + 0.2, 0, 0.75, z - 2.1, z + 2.1); } }
  if (near) {
    o.look({ tone: "#c9ccce", rough: 0.5 }); for (let k = 0, y = 2.2; y < G - 2; k++, y += 3.2) { const s = k % 2 ? 1 : -1, z = -Z * 0.9 - 1.3, p: P3 = [LAND - s * 1.8, y, z], q: P3 = [LAND + s * 1.8, Math.min(G, y + 3.2), z]; beam(o, p, q, 0.8, 0.1); railing(o, [p, q], 1); crate(o, q[0] - 0.5, q[0] + 0.5, q[1] - 0.06, q[1], z - 0.45, z + 0.45); }
    for (const z of [-1.95, 1.95]) { crate(o, -25, hinge[0], G + 0.6, G + 0.66, Math.min(z, z * 1.24), Math.max(z, z * 1.24)); railing(o, [[-25, G + 1.6, z], [hinge[0], G + 1.6, z]]); railing(o, [at(0.5, -0.7, z), at(LONG, -0.7, z)]); }
    railing(o, [[hx0 - 0.9, hy, -4.1], [hx1 + 0.9, hy, -4.1], [hx1 + 0.9, hy, 4.1], [hx0 - 0.9, hy, 4.1], [hx0 - 0.9, hy, -4.1]]);
    o.look({ tone: "#33383c", rough: 0.6 }); for (const z of [-1.2, 1.2]) turned(o, peak[0], peak[1] + 0.9, [[z - 0.15, 0.01], [z - 0.15, 0.75], [z + 0.15, 0.75], [z + 0.15, 0.01]], 12);
  }
  o.look({ tone: "#fff1d2", rough: 0.3, glow: 1 }); for (const [x, z] of [[LAND + 1.2, 6], [LAND + 1.2, -6], [SEA - 1.2, 6], [SEA - 1.2, -6]]) crate(o, x - 0.35, x + 0.35, G - 1.55, G - 1.35, z - 0.35, z + 0.35); if (!up) for (const d of [8, 24]) for (const z of [-2.9, 2.9]) crate(o, hinge[0] + d - 0.35, hinge[0] + d + 0.35, hinge[1] - 1.15, hinge[1] - 0.97, z - 0.3, z + 0.3);
  return o.build(0.5);
}

/** one container, 12.2 m long along z, its foot in the middle at the origin */
function container(art: Art) {
  const o = new Shape(), x = 1.22, z = 6.1, h = 2.6; o.drawn();
  const q = (t: Area, w: number, v: number, p: P3[]) => o.quad(p[0], p[1], p[2], p[3], [uvOf(t, 0, 0), uvOf(t, w, 0), uvOf(t, w, v), uvOf(t, 0, v)]);
  q(art.side, 12.2, h, [[x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z]]); q(art.side, 12.2, h, [[-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z]]); q(art.end, 2.45, h, [[-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z]]); q(art.end, 2.45, h, [[x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z]]); q(art.lid, 12.2, 2.45, [[-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z]].map((_, i) => [[-x, h, z], [-x, h, -z], [x, h, -z], [x, h, z]][i] as P3));
  return o.build(0.3);
}

// ---------- the airport, in its own frame: x from the city towards the runway, z along it ----------
export const GATES = [-34, 0, 34], TOWER_Z = -58;
function airport(art: Art, near: boolean) {
  const o = new Shape(), END = 46, BAYS = 11, BAY = (END * 2 - 4) / BAYS;
  // a roof like one long wave, timber underneath
  const wave: [number, number][] = near ? [[-1.8, 7.5], [0.2, 8.05], [2.4, 8.85], [4.6, 9.85], [6.8, 10.85], [9, 11.7], [11.2, 12.3], [13.4, 12.55], [15.4, 12.45], [17.4, 12]] : [[-1.8, 7.5], [2.4, 8.85], [6.8, 10.85], [11.2, 12.3], [17.4, 12]], R = BAYS + 1;
  const long = wave.map((p, i) => (i ? Math.hypot(p[0] - wave[i - 1][0], p[1] - wave[i - 1][1]) : 0)); for (let i = 1; i < long.length; i++) long[i] += long[i - 1];
  const roofAt = (x: number) => { let i = 1; while (i < wave.length - 1 && wave[i][0] < x) i++; const [a, b] = [wave[i - 1], wave[i]]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]); };
  for (let k = 0; k < R; k++) { const z0 = -END + (k * 2 * END) / R, z1 = z0 + (2 * END) / R; o.drawn(); o.skin(wave.map(([x, y]) => [[x, y, z0], [x, y, z1]] as P3[]), (_p, i, j) => uvOf(art.roof, j * 8, Math.min(20, long[i]))); }
  o.look({ tone: "#a9825a", rough: 0.6 }); o.skin(wave.map(([x, y]) => [[x, y - 0.55, -END], [x, y - 0.55, END]] as P3[])); o.look(WHITE); for (const [x, y] of [wave[0], wave[wave.length - 1]]) o.quad([x, y - 0.55, -END], [x, y - 0.55, END], [x, y, END], [x, y, -END]); for (const z of [-END, END]) o.skin(wave.map(([x, y]) => [[x, y - 0.55, z], [x, y, z]] as P3[]));
  // walls: glass leaning out over the apron, doors towards the city, glass ends
  const F = 13.1, lean = 1.1, hi = roofAt(F + lean) - 0.5, B = 2.4, bi = roofAt(B) - 0.5;
  for (let k = 0; k < BAYS; k++) {
    const z0 = -END + 2 + k * BAY, z1 = z0 + BAY, u = (k % 2) * 8; o.drawn();
    o.quad([F, 0, z1], [F, 0, z0], [F + lean, hi, z0], [F + lean, hi, z1], [uvOf(art.air, u, 0), uvOf(art.air, u + 8, 0), uvOf(art.air, u + 8, 12), uvOf(art.air, u, 12)]);
    o.quad([B, 0, z0], [B, 0, z1], [B, bi, z1], [B, bi, z0], [uvOf(art.land, u, 0), uvOf(art.land, u + 8, 0), uvOf(art.land, u + 8, 8.6), uvOf(art.land, u, 8.6)]);
    if (near) { o.look(WHITE); for (const z of k === BAYS - 1 ? [z0, z1] : [z0]) { beam(o, [F + 0.2, 3.5, z], [F + lean + 0.25, hi, z], 0.16, 0.5); o.rod([16.2, 0, z], [15.4, roofAt(15.4) - 0.5, z - 1.5], 0.14, 0.12, 7); o.rod([16.2, 0, z], [15.4, roofAt(15.4) - 0.5, z + 1.5], 0.14, 0.12, 7); o.rod([-0.6, 0, z], [-0.6, roofAt(-0.6) - 0.5, z], 0.16, 0.16, 8); } }
  }
  for (const z of [-END + 2, END - 2]) { o.drawn(); const xs = [B, ...wave.map((p) => p[0]).filter((x) => x > B + 0.3 && x < F), F + 0.1]; o.skin(xs.map((x) => [[x, 0, z], [x + (x > F ? lean : 0), roofAt(x) - 0.5, z]] as P3[]), (p) => uvOf(art.gable, Math.min(14, p[0]), Math.min(12, p[1]))); }
  // its name, over the apron and over the entrance
  for (const s of [1, -1]) { const x = s > 0 ? 15.2 : -0.4, y = s > 0 ? 12.95 : 8.5; label(o, art.sign, 34, 2.2, 1, 1, (u, v) => [x + s * 0.13, y + v * 2.2, s > 0 ? 17 - u * 34 : -17 + u * 34]); o.look({ tone: "#1d2e47", rough: 0.5 }); crate(o, x - 0.1, x + 0.1, y, y + 2.2, -17, 17); for (const z of [-14, -5, 5, 14]) o.rod([x, y + 0.1, z], [x - s * 1.5, roofAt(x - s * 1.5), z], 0.07, 0.07, 4); }
  if (near) { o.look({ tone: "#b4b8ba", rough: 0.6 }); for (const z of [-38, -25, -11, 11, 25, 38]) { const x = 5.2, y = roofAt(x); crate(o, x - 1.1, x + 1.1, y - 0.4, y + 1, z - 1.6, z + 1.6); } }
  // a low wing joins the terminal to the control tower
  o.look(CONCRETE); crate(o, 3, 12, 0, 4.6, TOWER_Z - 5, -END + 2); o.look({ tone: "#1b2a35", rough: 0.05, glow: 0.45 }); for (const x of [2.96, 12.04]) for (let z = TOWER_Z - 4; z < -END + 1; z += 2.6) crate(o, x - 0.02, x + 0.02, 1.6, 3.5, z, z + 2.1); o.look({ tone: "#8b8f90", rough: 0.9 }); crate(o, 2.8, 12.2, 4.6, 4.9, TOWER_Z - 5.2, -END + 2);
  // the tower: a slim shaft that opens out under a ring of glass
  const tx = 7.5, tn = near ? 16 : 8, round = (rows: [number, number][]) => o.skin(rows.map(([y, r]) => Array.from({ length: tn + 1 }, (_, i) => { const t = (i / tn) * 6.28319; return [tx + Math.cos(t) * r, y, TOWER_Z + Math.sin(t) * r] as P3; })));
  o.look({ tone: "#e2e0da", rough: 0.6 }); round([[4.6, 2.35], [12, 2.0], [24, 1.85], [26, 2.3], [28.2, 4.1], [29.2, 4.25]]); o.look({ tone: "#1b2a35", rough: 0.05, glow: 0.3 }); round([[29.2, 4.15], [32.3, 4.95]]); o.look(WHITE); round([[32.3, 5.3], [32.9, 5.35], [33.1, 4.4], [33.5, 0.01]]); round([[32.3, 5.3], [32.3, 0.01]]);
  o.look({ tone: "#1b2a35", rough: 0.05, glow: 0.5 }); for (let y = 8; y < 24; y += 3.2) crate(o, tx + 1.9, tx + 2.16, y, y + 1.5, TOWER_Z - 0.35, TOWER_Z + 0.35); o.look(WHITE); for (let i = 0; i < tn; i++) { const t = (i / tn) * 6.28319; o.rod([tx + Math.cos(t) * 4.17, 29.2, TOWER_Z + Math.sin(t) * 4.17], [tx + Math.cos(t) * 4.97, 32.3, TOWER_Z + Math.sin(t) * 4.97], 0.07, 0.07, 3); }
  o.rod([tx, 33.3, TOWER_Z], [tx, 38.6, TOWER_Z], 0.12, 0.05, 5); if (near) { railing(o, Array.from({ length: 17 }, (_, i) => [tx + Math.cos((i / 16) * 6.28319) * 4.9, 29.1, TOWER_Z + Math.sin((i / 16) * 6.28319) * 4.9] as P3), 0.9); o.skin([[tx - 0.0, 0.01], [0, 1]].map((_, j) => Array.from({ length: 13 }, (_, i) => [tx + 2 + Math.cos((i / 12) * 6.28319) * (j ? 0.9 : 0.6), 33.2 + j * 1.1, TOWER_Z + Math.sin((i / 12) * 6.28319) * (j ? 0.9 : 0.6)] as P3))); turned(o, tx + 2, 34.9, [[TOWER_Z - 0.9, 0.02], [TOWER_Z - 0.6, 0.7], [TOWER_Z, 0.95], [TOWER_Z + 0.6, 0.7], [TOWER_Z + 0.9, 0.02]], 12); }
  // at every gate: the walkway to the door, and the vehicles round a plane (whose nose points at the building)
  for (const g of GATES) {
    const r: P3 = [16.6, 3.1, g + 8.8], d: P3 = [20.7, 2.2, g + 2.75], tube = (a: P3, b: P3, w: number, h: number, tone: string) => { o.look({ tone, rough: 0.35 }); beam(o, [a[0], a[1] + h / 2, a[2]], [b[0], b[1] + h / 2, b[2]], w, h); };
    tube([13.3, 3.3, g + 8.8], [16.6, 3.1, g + 8.8], 2.3, 2.5, "#e9e9e6"); o.look({ tone: "#d2d5d6", rough: 0.4 }); const ring = (y: number, q: number) => Array.from({ length: 13 }, (_, i) => [r[0] + Math.cos((i / 12) * 6.28319) * q, y, r[2] + Math.sin((i / 12) * 6.28319) * q] as P3); o.skin([ring(2.9, 0.01), ring(2.9, 1.7), ring(5.75, 1.7), ring(5.95, 0.01)]); o.look(STEEL); o.rod([r[0], 0, r[2]], [r[0], 3, r[2]], 0.4, 0.4, near ? 10 : 5);
    const m: P3 = [(r[0] + d[0]) / 2, (r[1] + d[1]) / 2, (r[2] + d[2]) / 2]; tube(r, m, 2.15, 2.45, "#e9e9e6"); tube(m, d, 1.9, 2.2, "#dcdedd"); o.look({ tone: "#1b2a35", rough: 0.05, glow: 0.5 }); { const q = new THREE.Vector3(d[0] - r[0], 0, d[2] - r[2]).normalize(), sx = -q.z * 1.09, sz = q.x * 1.09; for (const s of [1, -1]) for (let t = 0.1; t < 0.95; t += 0.14) { const k = t < 0.5 ? 1 : 0.89, p = (v: number, h: number): P3 => [r[0] + (d[0] - r[0]) * v + sx * s * k, r[1] + (d[1] - r[1]) * v + h, r[2] + (d[2] - r[2]) * v + sz * s * k]; o.quad(p(t, 0.95), p(t + 0.11, 0.95), p(t + 0.11, 1.75), p(t, 1.75)); } }
    o.look({ tone: "#2b2e31", rough: 0.9 }); crate(o, d[0] - 1.1, d[0] + 1.1, d[1] - 0.1, d[1] + 2.5, d[2] - 1.3, d[2] + 0.5); o.look(STEEL); for (const s of [-0.7, 0.7]) o.rod([m[0] + 1 + s, 0.4, m[2] - 1.4], [m[0] + 1 + s, m[1] - 0.2, m[2] - 1.4], 0.12, 0.12, 5); for (const s of [-0.7, 0.7]) wheel(o, m[0] + 1 + s, 0.36, m[2] - 1.4, 0.36, 0.28, near ? 12 : 6);
    /** a small vehicle: where its middle stands, half its length along x, half its width */
    const car = (x: number, z: number, l: number, w: number, cabLong: number, cabHigh: number, tone: string, rear: (y: number) => void) => { o.look({ tone, rough: 0.35 }); crate(o, x - l, x + l, 0.28, 0.6, z - w, z + w); crate(o, x + l - cabLong, x + l, 0.6, 0.85, z - w, z + w); o.look({ tone: "#131c24", rough: 0.05, glow: 0.2 }); crate(o, x + l - cabLong + 0.06, x + l - 0.05, 0.85, cabHigh - 0.08, z - w * 0.96, z + w * 0.96); o.look({ tone, rough: 0.35 }); crate(o, x + l - cabLong, x + l - 0.02, cabHigh - 0.08, cabHigh, z - w, z + w); for (const a of [x - l * 0.62, x + l * 0.62]) for (const b of [-1, 1]) wheel(o, a, 0.24, z + b * w * 0.82, 0.24, 0.16, near ? 10 : 5); rear(0.6); };
    car(30.5, g - 8.6, 2.5, 0.62, 1, 1.5, "#f2f1ec", (y) => { o.look({ tone: "#e3e6e7", rough: 0.2 }); const n = near ? 12 : 6; o.skin([28.1, 28.25, 31.7, 31.85].map((x, i) => Array.from({ length: n + 1 }, (_, k) => { const t = (k / n) * 6.28319, q = i % 3 ? 0.62 : 0.3; return [x, y + 0.62 + Math.sin(t) * q * 0.85, g - 8.6 + Math.cos(t) * q] as P3; }))); o.look({ tone: "#c9302c", rough: 0.4 }); crate(o, 28.3, 31.6, y + 0.55, y + 0.67, g - 9.24, g - 7.96); });
    car(18.2, g, 1, 0.5, 0.7, 1.05, "#e0b02e", () => {}); o.look({ tone: "#3b3f43", rough: 0.6 }); beam(o, [19.2, 0.42, g], [21.2, 0.42, g], 0.1); // the tug that pushes it out
    car(25.5, g - 4.4, 1.5, 0.45, 0.6, 1.05, "#e0b02e", (y) => { o.look({ tone: "#26282a", rough: 0.9 }); beam(o, [24.2, y + 0.1, g - 4.4], [26.9, y + 1.05, g - 3.0], 0.5, 0.14); }); // the belt to the hold
    car(28.2, g - 5.9, 0.7, 0.4, 0.5, 1, "#3c6ea5", () => {}); for (let k = 0; k < 3; k++) { const x = 26.5 - k * 1.55; o.look({ tone: "#4f565b", rough: 0.6 }); crate(o, x - 0.65, x + 0.65, 0.25, 0.36, g - 6.3, g - 5.5); if (near) for (const a of [-0.45, 0.45]) for (const b of [-6.2, -5.6]) wheel(o, x + a, 0.13, g + b, 0.13, 0.09, 7); ["#7c3a30", "#2f4661", "#55604a", "#3a3a3d"].forEach((t, i) => { o.look({ tone: t, rough: 0.8 }); crate(o, x - 0.55 + (i % 2) * 0.55, x - 0.08 + (i % 2) * 0.55, 0.36 + (i >> 1) * 0.28, 0.62 + (i >> 1) * 0.28, g - 6.2, g - 5.6); }); }
    if (near) { o.look({ tone: "#e8642a", rough: 0.7 }); for (const [x, z] of [[17, 1.5], [17, -1.5], [33.5, 14.4], [33.5, -14.4], [47, 0]]) turned3(o, x, g + z); }
  }
  // floodlight masts between the gates
  for (const z of [-51, -17, 17, 51]) { o.look({ tone: "#9da2a5", rough: 0.45 }); o.rod([23, 0, z], [23, 17, z], 0.2, 0.11, near ? 8 : 4); crate(o, 22.6, 23.4, 16.7, 17, z - 1.5, z + 1.5); o.look({ tone: "#fff3da", rough: 0.3, glow: 1 }); for (let k = -1; k <= 1; k++) crate(o, 23.05, 23.5, 16.35, 16.72, z + k * 0.95 - 0.35, z + k * 0.95 + 0.35); }
  return o.build(0.5);
}
/** a traffic cone */
function turned3(o: Shape, x: number, z: number) { o.rod([x, 0, z], [x, 0.5, z], 0.14, 0.02, 7); crate(o, x - 0.18, x + 0.18, 0, 0.04, z - 0.18, z + 0.18); }

/** a hangar for two planes, its doors towards +x */
function hangar(art: Art, near: boolean) {
  const o = new Shape(), X = 11, Z = 12, n = near ? 14 : 6, arch = Array.from({ length: n + 1 }, (_, i) => { const t = -1 + (2 * i) / n; return [t * Z, 7 + 4.5 * Math.pow(Math.max(0, 1 - Math.abs(t) ** 2.3), 0.62)] as [number, number]; });
  o.drawn(); for (const s of [1, -1]) for (let k = 0; k < 3; k++) { const x0 = -X + (k * 22) / 3, x1 = x0 + 22 / 3; o.quad([x0, 0, s * Z], [x1, 0, s * Z], [x1, 7, s * Z], [x0, 7, s * Z], [uvOf(art.sheet, 0, 0), uvOf(art.sheet, 7.4, 0), uvOf(art.sheet, 7.4, 7), uvOf(art.sheet, 0, 7)]); }
  for (let k = 0; k < 3; k++) { const x0 = -X - 0.3 + (k * 22.6) / 3, x1 = x0 + 22.6 / 3; o.skin(arch.map(([z, y]) => [[x0, y, z * 1.02], [x1, y, z * 1.02]] as P3[]), (_p, i, j) => uvOf(art.roof, j * 8, 0.2 + (i / n) * 6.8)); }
  for (const x of [X, -X]) o.skin(arch.map(([z, y]) => [[x, 0, z], [x, y, z]] as P3[]), (p) => uvOf(art.doors, x > 0 ? -p[2] : p[2], Math.min(11.5, p[1])));
  o.look({ tone: "#6d7478", rough: 0.5 }); crate(o, X, X + 0.5, 7.5, 7.8, -Z, Z); if (near) for (const x of [-6, 0, 6]) turned(o, x, 11.7, [[-0.9, 0.02], [-0.8, 0.5], [0.8, 0.5], [0.9, 0.02]], 10);
  return o.build(0.5);
}

// ---------- the stadium (its long side along x) ----------
function stadium(art: Art, near: boolean) {
  const o = new Shape(), N = near ? 72 : 36, at = (rx: number, rz: number, y: number, i: number): P3 => { const t = (i / N) * 6.2831853; return [Math.cos(t) * rx, y, Math.sin(t) * rz]; };
  /** a band round the bowl between two rings; each picture covers two steps of it */
  const band = (p: [number, number, number], q: [number, number, number], area?: Area, w = 12, v0 = 0, v1 = 1, tone?: (i: number) => string) => { for (let i = 0; i < N; i++) { if (area) { if (tone) tinted(o, tone(i)); else o.drawn(); } const u = (i % 2) * (w / 2); o.quad(at(...p, i), at(...p, i + 1), at(...q, i + 1), at(...q, i), area && [uvOf(area, u, v0), uvOf(area, u + w / 2, v0), uvOf(area, u + w / 2, v1), uvOf(area, u, v1)]); } };
  // the field, a low wall with boards round it, two tiers of seats with a glazed storey between them
  o.drawn(); o.quad([-32.5, 0.9, 22.5], [32.5, 0.9, 22.5], [32.5, 0.9, -22.5], [-32.5, 0.9, -22.5], [uvOf(art.pitch, -32.5, -22.5), uvOf(art.pitch, 32.5, -22.5), uvOf(art.pitch, 32.5, 22.5), uvOf(art.pitch, -32.5, 22.5)]);
  o.look({ tone: "#1d4f86", rough: 0.4 }); band([32.2, 22.2, 0.5], [32.2, 22.2, 1.9]); const red = (i: number) => (Math.floor((i / N) * 12 + 0.5) % 3 === 0 ? "#e9e5da" : "#b92d2b");
  band([32.3, 22.3, 1.7], [40.5, 30.5, 8], art.seats, 12, 0, 9, red); o.look(CONCRETE); band([40.5, 30.5, 8], [41.6, 31.6, 8]); o.look({ tone: "#1b2a35", rough: 0.05, glow: 0.52 }); band([41.6, 31.6, 8], [41.6, 31.6, 10.4]); o.look({ tone: "#d9d6ce", rough: 0.6 }); band([41.6, 31.6, 10.4], [39.6, 29.6, 10.4]); band([39.6, 29.6, 10.2], [39.6, 29.6, 11.3]);
  band([39.8, 29.8, 10.9], [49, 39, 21], art.seats, 12, 0, 9, red); o.look(CONCRETE); band([49, 39, 21], [51, 41, 21]); band([49.6, 39.6, 21], [49.6, 39.6, 24.6]);
  // outside: a glazed foot, then a lattice of panels that leans out to meet the roof
  band([50.2, 40.2, 0], [50.6, 40.6, 4.5], art.skin, 12, 0, 4.5); o.look(WHITE); band([50.6, 40.6, 4.5], [52.2, 42.2, 4.7]); band([52.2, 42.2, 4.7], [53.9, 43.9, 24.4], art.skin, 12, 4.9, 22);
  // the roof: a bright edge, sheets, then a clear strip so that the grass gets light; steel under it
  o.look({ tone: "#ecece8", rough: 0.8 }); band([53.9, 43.9, 24.4], [54.4, 44.4, 25.2]); band([54.4, 44.4, 25.2], [53.6, 43.6, 26]); band([53.6, 43.6, 26], [45.5, 35.5, 28.3], art.top, 12, 0, 9); band([45.5, 35.5, 28.3], [36.4, 26.4, 27.6], art.top, 12, 9, 18); o.look({ tone: "#ecece8", rough: 0.8 }); band([36.4, 26.4, 27.6], [36.2, 26.2, 26.7]); o.look({ tone: "#b9bcbc", rough: 0.7 }); band([36.2, 26.2, 26.7], [49.5, 39.5, 24.5]);
  o.look({ tone: "#e3e5e5", rough: 0.4 }); const step = near ? 3 : 6; for (let i = 0; i < N; i += step) { beam(o, at(36.3, 26.3, 26.2, i), at(49.6, 39.6, 23.4, i), 0.3, 0.5); if (near) { beam(o, at(50.9, 40.9, 0, i), at(52.1, 42.1, 4.6, i), 0.45); for (let k = 0; k < 4; k++) { const r = 37.5 + k * 3; beam(o, at(r, r - 10, 26 - k * 0.63, i), at(r + 1.5, r - 8.5, 26.6 - k * 0.3, i), 0.14); } } }
  if (near) for (let i = 0; i < N; i++) { const a = at(37.4, 27.4, 25.5, i), b = at(37.4, 27.4, 25.5, i + 1); o.rod(a, b, 0.11, 0.11, 4); }
  // floodlights along the inner edge, two screens, goals, the dugouts
  for (let i = 0; i < N; i++) { const a = at(37, 27, 25.35, i + 0.2), b = at(37, 27, 25.35, i + 0.8); o.look({ tone: "#fff6e4", rough: 0.3, glow: 1 }); beam(o, a, b, 0.28, 0.5); }
  for (const s of [1, -1]) { label(o, art.screen, 12, 5, 1, 1, (u, v) => [s * (37.4 + v * 0.7), 19.2 + v * 5, s > 0 ? -6 + u * 12 : 6 - u * 12]); o.look({ tone: "#26292c", rough: 0.6 }); crate(o, Math.min(s * 38.2, s * 38.7), Math.max(s * 38.2, s * 38.7), 19, 24.4, -6.2, 6.2); o.look(STEEL); for (const z of [-4, 4]) beam(o, [s * 38.5, 24.3, z], [s * 39, 26, z], 0.25);
    o.look({ tone: "#f6f6f4", rough: 0.4 }); const r = near ? 0.09 : 0.12; for (const z of [-2.1, 2.1]) o.rod([s * 23.5, 0.9, z], [s * 23.5, 2.55, z], r, r, 5); o.rod([s * 23.5, 2.55, -2.1], [s * 23.5, 2.55, 2.1], r, r, 5); if (near) { for (const z of [-2.1, 2.1]) { o.rod([s * 23.5, 2.55, z], [s * 25.1, 0.9, z], 0.04, 0.04, 3); } for (let k = 0; k <= 10; k++) o.rod([s * 23.5, 2.55, -2.1 + k * 0.42], [s * 25.1, 0.9, -2.1 + k * 0.42], 0.018, 0.018, 3); for (let k = 1; k < 5; k++) o.rod([s * (23.5 + k * 0.32), 2.55 - k * 0.33, -2.1], [s * (23.5 + k * 0.32), 2.55 - k * 0.33, 2.1], 0.018, 0.018, 3); }
    o.look({ tone: "#cfd6da", rough: 0.15 }); crate(o, s * 7 - 2.6, s * 7 + 2.6, 0.9, 2.5, -17.9, -16.9); o.look({ tone: "#1d4f86", rough: 0.6 }); crate(o, s * 7 - 2.4, s * 7 + 2.4, 1.1, 1.6, -16.95, -16.8);
  }
  return o.build(0.5);
}

// ---------- all of it together ----------
export type Landmark = "crane" | "craneUp" | "container" | "airport" | "hangar" | "stadium";
let kit: Kit<Landmark> | null = null;
export function landmarkKit(): Kit<Landmark> {
  if (kit) return kit;
  const sh = new Sheet(1600), a = paintAll(sh), one = container(a), made = (near: boolean): Record<Landmark, THREE.BufferGeometry> => ({ crane: crane(a, near, false), craneUp: crane(a, near, true), container: one, airport: airport(a, near), hangar: hangar(a, near), stadium: stadium(a, near) });
  return (kit = { far: made(false), near: made(true), ...pictures(sh) });
}
