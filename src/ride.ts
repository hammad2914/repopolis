// The front seat of the train. Boarding fades to black and opens in the cab; from then on the camera sits in the
// train, the visitor looks around by dragging, and a bar below tells what is passing on either side.
import * as THREE from "three";
import type { City } from "./types";
import type { World } from "./world/context";
import { EYE } from "./world/cab";
import type { Sight } from "./world/train";
import { addressOf, passing } from "./ui";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** how fast the trains' clock runs with someone aboard: slower between stations, so names can be read; shorter stops */
const RUNNING = 0.68, STANDING = 1.5;
/** seconds a name stays in the bar at least */
const READ = 2.4;
/** the first look: out of the windscreen, a touch to the right, where the city is, with the desk in view below */
const YAW = -0.1, PITCH = -0.075;

export interface Stage { camera: THREE.PerspectiveCamera; canvas: HTMLCanvasElement; world: () => World | null; city: () => City | null; clock: () => number; begin: () => void; end: () => void }

export class Ride {
  active = false;
  private moving = false;
  private yaw = YAW;
  private pitch = PITCH;
  private grab: { id: number; x: number; y: number; yaw: number; pitch: number } | null = null;
  private before = { pos: new THREE.Vector3(), turn: new THREE.Quaternion(), fov: 38, near: 4 };
  private shown = "";
  /** the repo named in the bar, and since when: each one stays long enough to be read */
  private named: Sight | null = null;
  private namedAt = 0;
  private shift = 0;
  private clockAt = -1;
  private noseAt = 0;
  private speed = 0;
  private readonly head = new THREE.Vector3();
  private readonly look = new THREE.Quaternion();
  private readonly tilt = new THREE.Euler(0, 0, 0, "YXZ");

  constructor(private stage: Stage) {
    $("ride-open").addEventListener("click", () => this.board());
    $("ride-end").addEventListener("click", () => this.leave());
    const { canvas } = stage;
    canvas.addEventListener("pointerdown", (e) => {
      if (!this.active || !e.isPrimary) return;
      this.grab = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      const g = this.grab;
      if (!g || e.pointerId !== g.id) return;
      const k = (stage.camera.fov * Math.PI) / 180 / innerHeight; // the point under the finger stays under it
      this.aim(g.yaw + (e.clientX - g.x) * k, g.pitch + (e.clientY - g.y) * k);
    });
    for (const ev of ["pointerup", "pointercancel"] as const) canvas.addEventListener(ev, () => { this.grab = null; });
    addEventListener("keydown", (e) => {
      if (!this.active || (e.target as HTMLElement).closest("input, dialog")) return;
      if (e.key === "Escape") return void this.leave();
      const step = { ArrowLeft: [0.09, 0], ArrowRight: [-0.09, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.key];
      if (!step || (e.target as HTMLElement).closest("[role=radiogroup]")) return;
      e.preventDefault();
      this.aim(this.yaw + step[0], this.pitch + step[1]);
    });
  }

  private aim(yaw: number, pitch: number) {
    this.yaw = Math.max(-2, Math.min(2, yaw));
    this.pitch = Math.max(-0.35, Math.min(0.9, pitch));
  }

  async board() {
    const w = this.stage.world();
    if (!w?.train || this.active || this.moving) return;
    this.moving = true;
    $("curtain").classList.add("down");
    await Promise.all([wait(420), w.train.ready().catch((e) => console.warn("The cab is missing:", e))]);
    const now = this.stage.world(); // another city may have opened meanwhile
    if (now?.train) {
      const { camera } = this.stage;
      this.stage.begin();
      this.before = { pos: camera.position.clone(), turn: camera.quaternion.clone(), fov: camera.fov, near: camera.near };
      this.yaw = camera.aspect < 0.8 ? YAW - 0.25 : YAW; this.pitch = PITCH; // a narrow screen turns further to the city this.grab = null; this.shown = ""; this.named = null; this.clockAt = -1;
      this.shift = now.train.board(this.stage.clock());
      this.active = true;
      this.dress();
      document.body.classList.add("riding");
      $("ride").hidden = false;
      $("ride-end").focus({ preventScroll: true });
      await wait(120);
    }
    $("curtain").classList.remove("down");
    this.moving = false;
  }

  async leave() {
    if (!this.active || this.moving) return;
    this.moving = true;
    $("curtain").classList.add("down");
    await wait(420);
    this.stop();
    await wait(80);
    $("curtain").classList.remove("down");
    this.moving = false;
    $("ride-open").focus({ preventScroll: true });
  }

  /** back to the view from before the ride, at once */
  stop() {
    if (!this.active) return;
    this.active = false; this.grab = null;
    const { camera } = this.stage, t = this.stage.world()?.train;
    camera.position.copy(this.before.pos); camera.quaternion.copy(this.before.turn);
    camera.fov = this.before.fov; camera.near = this.before.near;
    camera.updateProjectionMatrix();
    if (t) { t.cab.visible = false; if (t.signs) t.signs.visible = false; }
    document.body.classList.remove("riding");
    $("ride").hidden = true;
    this.stage.end();
  }

  /** the cab and the signs come out; also for a city that was rebuilt during the ride (another time of day) */
  dress() {
    const t = this.stage.world()?.train;
    if (!this.active) return;
    if (!t) return this.stop();
    t.ready().catch((e) => console.warn("The cab is missing:", e));
    t.shift = this.shift;
    t.cab.visible = true;
    if (t.signs) t.signs.visible = true;
    this.lens();
  }

  /** the lens of the front seat: wide, and wider still on a screen held upright */
  lens() {
    if (!this.active) return;
    const { camera } = this.stage;
    camera.fov = camera.aspect < 0.8 ? 80 : camera.aspect < 1.3 ? 72 : 64;
    camera.near = 0.25;
    camera.updateProjectionMatrix();
  }

  /** once a frame, before the trains move */
  clock(dt: number) {
    const t = this.active ? this.stage.world()?.train : null;
    if (!t) return;
    this.shift += dt * ((t.stop(this.stage.clock()).waiting ? STANDING : RUNNING) - 1);
    t.shift = this.shift;
  }

  /** once a frame, after the trains have moved: the camera takes its seat */
  sit() {
    const t = this.active ? this.stage.world()?.train : null;
    if (!t) return;
    const { camera } = this.stage, now = this.stage.clock(), nose = t.seat(now);
    // the head sways a little with the running of the train, and is still at the stops
    const sway = Math.min(1, this.speed / 50), t0 = now * 6.28;
    this.head.set(Math.sin(t0 * 0.43) * 0.003 + Math.sin(t0 * 0.97) * 0.0012, Math.sin(t0 * 1.31) * 0.0018 + Math.sin(t0 * 2.9) * 0.0007, 0).multiplyScalar(sway).add(EYE);
    camera.position.copy(this.head).applyQuaternion(t.cab.quaternion).add(t.cab.position);
    camera.quaternion.copy(t.cab.quaternion).multiply(this.look.setFromEuler(this.tilt.set(this.pitch, Math.PI + this.yaw, Math.sin(t0 * 0.43) * 0.0016 * sway)));
    const stop = t.stop(now), gone = now - this.clockAt;
    // speed as the passenger feels it: metres of line per second of the clock on the wall
    if (gone > 0.2 || gone < 0) {
      const d = nose - this.noseAt;
      this.speed = gone > 0 && gone < 1.5 && d >= 0 && d < 120 ? (d / gone) * 3.6 : 0;
      this.clockAt = now; this.noseAt = nose;
      t.dash({ speed: this.speed, stops: t.names, next: stop.index, waiting: stop.waiting, way: stop.way });
    }
    this.tell(t.sights, nose, t.length, stop);
  }

  /** the bar: what is passing on the right (the city) and on the left (the coast), and the next stop */
  private tell(sights: Sight[], nose: number, length: number, stop: { waiting: boolean; name: string }) {
    const w = this.stage.world()!, city = this.stage.city()!;
    let repo: Sight | null = null, homes: Sight | null = null, mark: Sight | null = null, dr = Infinity, dh = Infinity, dm = Infinity;
    for (const s of sights) {
      const d = ((((s.s - nose) % length) + length * 1.5) % length) - length / 2; // metres ahead (+) or behind (-)
      if (s.building !== undefined) { if (d > 2 && d < 75 && d < dr) { dr = d; repo = s; } }
      else if (s.homes) { if (Math.abs(d) < 60 && Math.abs(d) < dh) { dh = Math.abs(d); homes = s; } }
      else if (d > -40 && d < 110 && Math.abs(d) < dm) { dm = Math.abs(d); mark = s; }
    }
    const now = this.stage.clock(), held = now - this.namedAt;
    if (repo !== this.named && (!this.named || held < 0 || held > READ)) { this.named = repo; this.namedAt = now; }
    const right = this.named || homes, key = [right?.building, right?.homes, mark?.feature, stop.name, stop.waiting].join();
    if (key === this.shown) return;
    this.shown = key;
    const side = (id: string, html: string | null, href: string | null = null) => {
      const el = $<HTMLAnchorElement>(id);
      el.classList.toggle("none", !html);
      if (html) el.innerHTML = html;
      if (href) el.href = href; else el.removeAttribute("href");
    };
    side("ride-right", right ? passing(city, w, right) : null, right?.building !== undefined ? addressOf(city, w.buildings[right.building]) : null);
    side("ride-left", mark ? passing(city, w, mark) : null);
    $("ride-stop").innerHTML = `<span>${stop.waiting ? "Now at" : "Next stop"}</span><b>${stop.name}</b>`;
  }
}
