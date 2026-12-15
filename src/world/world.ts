// Builds the whole scene for one city and one time of day. A city is either a whole GitHub profile (every repo a
// building) or one project (its busiest files are the buildings); both are planned the same way.
import * as THREE from "three";
import type { City, Mode } from "../types";
import { hashString, isClear, makeRand, PRESETS, TIERS, type Quality, type World } from "./context";
import { mergeStatic } from "./merge";
import { useHeights } from "./life";
import { buildTraffic } from "./traffic";
import { flushInstances } from "./instances";
import { buildIsland, buildSea, edgeLamps, makeCoast } from "./island";
import { makeMaterials } from "./materials";
import { buildSky } from "./sky";
import { containerShip, ferry, sailboat, yacht } from "./ships";
import { planTown } from "./plan";
import { buildTown, fileHeights, repoHeight } from "./town";

export interface BuildOptions {
  /** show every landmark, earned or not (the ?unlock=all preview) */
  unlockAll?: boolean;
}

export async function buildWorld(city: City, mode: Mode, quality: Quality = "high", opts: BuildOptions = {}): Promise<World> {
  // planned first: the island is as big as its streets
  const plan = planTown(city, opts.unlockAll), k = plan.reach / 200;
  const w: World = {
    city, mode, P: PRESETS[mode], scene: new THREE.Scene(),
    rnd: makeRand(hashString(city.name)),
    now: Date.parse(city.generatedAt),
    k,
    LOOK: new THREE.Vector3(0, plan.reach * 0.1, 0),
    // a city opens from out at sea, a little above the skyline, with its streets still readable behind the towers
    camPos: new THREE.Vector3(Math.cos(0.89) * 0.93, 0.29, Math.sin(0.89) * 0.93).multiplyScalar(plan.reach * 1.68 + 95),
    sunDir: new THREE.Vector3(0, 1, 0),
    inst: {}, buildings: [], movers: [], shared: new Map(), quality, tier: TIERS[quality], life: null,
    sites: [plan.airport, plan.stadium, plan.port].filter((s) => s !== null),
    sky: { horizon: new THREE.Color("#9db4c8"), zenith: new THREE.Color("#4d7fb5") },
  };
  useHeights(city.profile ? repoHeight : fileHeights(city.files.reduce((m, f) => Math.max(m, f.commits), 0)));
  await buildSky(w);
  const mats = makeMaterials(w);
  buildSea(w);
  const coast = makeCoast(w, plan);
  buildIsland(w, coast, mats);
  const { circuits } = buildTown(w, mats, plan);
  buildTraffic(w, circuits);
  edgeLamps(w, plan);
  fleet(w, plan.reach / 185);
  flushInstances(w);
  mergeStatic(w.scene);
  return w;
}

/** ships out at sea; the same repo always gets the same fleet */
function fleet(w: World, k: number) {
  const { rnd } = w, s = Math.max(1, k);
  containerShip(w, -430 * s, -640 * s, 0.35, 75, true);
  containerShip(w, 420 * s, -1000 * s, -1.2, 90, true);
  containerShip(w, -980 * s, -1550 * s, 0.9, 95, false);
  containerShip(w, 900 * s, -420 * s, -0.5, 70, false);
  ferry(w, -280 * s, -360 * s, 1.4, 30, true);
  ferry(w, 360 * s, -260 * s, 2.6, 24, true);
  // moving yachts sail circles around the island, so they start beyond the hill's far side
  for (let i = 0, n = w.tier.detail === 0 ? 4 : 9; i < n; i++) { const a = -1.9 - rnd() * 2.3, r = (340 + rnd() * 220) * s; yacht(w, Math.cos(a) * r, Math.sin(a) * r, rnd() * 6.28, 9 + rnd() * 7, true); }
  for (let i = 0; i < 12; i++) { const a = -2.6 + rnd() * 3.6, r = (290 + rnd() * 160) * k, x = Math.cos(a) * r, z = Math.sin(a) * r, turn = rnd() * 6.28, len = 5 + rnd() * 3; if (isClear(w, x, z, 20)) sailboat(w, x, z, turn, len); }
}
