// Replays the repo's history: one month at a time, buildings rise as their files appear and windows light
// where work is happening. The timeline can also be dragged to any month.
import type { City } from "./types";
import type { World } from "./world/context";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (n: number) => n.toLocaleString("en-US");
const monthName = (abs: number) => new Date(Math.floor(abs / 12), abs % 12, 1).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
const absMonth = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;

export class Playback {
  /** months from the first commit's month; null = today */
  private at: number | null = null;
  private playing = false;
  private span = 1;
  /** first month with a building: files deleted since aren't in the data, so earlier months would show an empty city */
  private start = 0;
  private m0 = 0;
  private q0 = 0;
  private city: City | null = null;
  private world: World | null = null;
  private cumMonths: number[] = [];
  private lastShownMonth = -1;
  private readonly btn = $<HTMLButtonElement>("play");
  private readonly scrub = $<HTMLInputElement>("scrub");
  private readonly head = $("head");
  private readonly now = $("now");

  constructor(private onChange: (history: boolean) => void) {
    this.btn.addEventListener("click", () => this.toggle());
    this.scrub.addEventListener("input", () => {
      const f = Number(this.scrub.value) / 1000;
      this.playing = false;
      this.seek(f >= 0.999 ? null : Math.max(this.start, f * this.span));
    });
    addEventListener("keydown", (e) => {
      if (e.key === " " && !(e.target as HTMLElement).closest("button, input, [role=listbox]")) { e.preventDefault(); this.toggle(); }
    });
  }

  /** a new city or a new time of day: keep the moment in history if one is shown */
  attach(city: City, world: World) {
    const sameCity = this.city === city;
    this.city = city; this.world = world;
    this.m0 = absMonth(city.first);
    this.q0 = Math.floor(this.m0 / 3);
    this.span = absMonth(city.last) - this.m0 + 1;
    const by = new Map(city.months);
    this.cumMonths = [];
    let run = 0;
    for (let i = 0; i < this.span; i++) {
      const abs = this.m0 + i, key = `${Math.floor(abs / 12)}-${String((abs % 12) + 1).padStart(2, "0")}`;
      run += by.get(key) || 0;
      this.cumMonths.push(run);
    }
    this.start = Math.max(0, Math.min(...city.files.map((f) => absMonth(f.born))) - this.m0 - 1);
    if (!sameCity) { this.playing = false; this.at = null; }
    this.lastShownMonth = -1;
    this.apply();
  }

  get active() { return this.at !== null; }

  /** true while the timeline is put away (during a train ride) */
  asleep = false;
  /** back to today */
  today() { this.playing = false; if (this.at !== null) this.seek(null); }

  toggle() {
    if (!this.city || this.asleep) return;
    if (this.playing) { this.playing = false; this.syncButton(); return; }
    if (this.at === null || this.at >= this.span - 0.01) this.at = this.start;
    this.playing = true;
    this.apply();
  }

  /** advance by dt seconds; returns true when something changed */
  tick(dt: number) {
    if (!this.playing || this.at === null) return false;
    // the whole history plays in 15–40 seconds, depending on how long it is
    const seconds = Math.min(40, Math.max(15, this.span * 0.12));
    this.at += (this.span / seconds) * dt;
    if (this.at >= this.span) { this.playing = false; this.at = null; }
    this.apply();
    return true;
  }

  private seek(month: number | null) { this.at = month; this.apply(); }

  private apply() {
    const { world, city } = this;
    if (!world || !city) return;
    world.life?.setTime(this.at === null ? null : (this.m0 + this.at) / 3 - this.q0);
    const frac = this.at === null ? 1 : this.at / this.span;
    this.head.hidden = this.at === null;
    this.head.style.left = `${frac * 100}%`;
    if (document.activeElement !== this.scrub) this.scrub.value = String(Math.round(frac * 1000));
    const month = this.at === null ? this.span - 1 : Math.min(this.span - 1, Math.floor(this.at));
    this.now.textContent = this.at === null ? monthName(this.m0 + this.span - 1) : monthName(this.m0 + month);
    this.scrub.setAttribute("aria-valuetext", this.now.textContent);
    if (month !== this.lastShownMonth || this.at === null) { this.lastShownMonth = month; this.showNumbers(this.at === null ? null : month); }
    this.syncButton();
    document.body.classList.toggle("history", this.at !== null);
    this.onChange(this.at !== null);
  }

  private syncButton() {
    this.btn.innerHTML = this.playing ? "&#10073;&#10073;" : "&#9654;";
    this.btn.setAttribute("aria-label", this.playing ? "Pause" : this.at === null ? "Play the history" : "Carry on playing");
  }

  /** commits so far, buildings standing, and files changed in the two years before this month */
  private showNumbers(month: number | null) {
    const city = this.city!;
    if (month === null) return this.onNumbers(city.commits, city.files.length, null);
    const absQ = Math.floor((this.m0 + month) / 3) - this.q0;
    let standing = 0, recent = 0;
    for (const f of city.files) {
      const q = f.q;
      if (!q || !q.length) { if (absMonth(f.born) <= this.m0 + month) standing++; continue; }
      if (q[0] > absQ) continue;
      standing++;
      let last = q[0];
      for (let i = 0; i < q.length && q[i] <= absQ; i += 2) last = q[i];
      if (absQ - last < 8) recent++;
    }
    this.onNumbers(this.cumMonths[month], standing, recent);
  }

  /** set by the page: shows the numbers in the header */
  onNumbers: (commits: number, files: number, recent: number | null) => void = () => {};
}

export { fmt };
