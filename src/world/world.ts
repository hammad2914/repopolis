// Builds the whole scene for one city and one time of day. A city is either a whole GitHub profile (every repo a
// building) or one project (its busiest files are the buildings); both are planned the same way.
import * as THREE from "three";
import type { City, Mode } from "../types";
import { hashString, isClear, makeRand, PRESETS, TIERS, type Quality, type World } from "./context";
import { makeLean } from "./lean";
import { mergeStatic } from "./merge";
import { useHeights } from "./life";
import { buildTraffic } from "./traffic";
import { flushInstances } from "./instances";
import { buildIsland, edgeLamps, makeCoast } from "./island";
import { makeMaterials } from "./materials";
import { buildSea } from "./sea";
import { buildSky } from "./sky";
import { farShore } from "./far";
import { containerShip, ferry, launchBoats, sailboat, yacht } from "./ships";
import { planTown } from "./plan";
import { loadPlants, plantTrees } from "./plants";
import { buildTown, fileHeights, repoHeight } from "./town";

export interface BuildOptions {
  /** show every landmark, earned or not (the ?unlock=all preview) */
  unlockAll?: boolean;
}

export async function buildWorld(city: City, mode: Mode, quality: Quality = "high", opts: BuildOptions = {}): Promise<World> {
  // planned first: the island is as big as its streets
  useHeights(city.profile ? repoHeight : fileHeights(city.files.reduce((m, f) => Math.max(m, f.commits), 0)));
  const plan = planTown(city, opts.unlockAll), k = plan.reach / 200;
  const w: World = {
    city, mode, P: PRESETS[mode], scene: new THREE.Scene(),
    rnd: makeRand(hashString(city.name)),
    now: Date.parse(city.generatedAt),
    k,
    LOOK: new THREE.Vector3(0, plan.reach * 0.13, 0),
    // a city opens from out at sea, low enough for its towers to stand against the sky
    camPos: new THREE.Vector3(Math.cos(0.89) * 0.93, 0.105, Math.sin(0.89) * 0.93).multiplyScalar(plan.reach * 1.36 + 80),
    sunDir: new THREE.Vector3(0, 1, 0), keyDir: new THREE.Vector3(0, 1, 0),
    inst: {}, buildings: [], movers: [], shared: new Map(), quality, tier: TIERS[quality], life: null, train: null, plants: null, eye: new THREE.Vector3(1e6, 0, 0), boats: [],
    sites: [plan.airport, plan.stadium, plan.port].filter((s) => s !== null),
    sky: { horizon: new THREE.Color("#9db4c8"), zenith: new THREE.Color("#4d7fb5") },
  };
  loadPlants(w.tier.detail === 0).catch(() => {}); // asked for now, used once the trees have their places
  await buildSky(w);
  farShore(w);
  const mats = makeMaterials(w);
  const coast = makeCoast(w, plan);
  buildSea(w, coast);
  buildIsland(w, coast, mats);
  const { circuits } = buildTown(w, mats, plan);
  buildTraffic(w, circuits);
  edgeLamps(w, plan);
  fleet(w, plan.reach / 185);
  launchBoats(w);
  await plantTrees(w);
  flushInstances(w);
  mergeStatic(w.scene);
  if (w.tier.detail === 0) makeLean(w);
  return w;
}

/** ships out at sea; the same repo always gets the same fleet */
function fleet(w: World, k: number) {
  const { rnd } = w, s = Math.max(1, k);
  containerShip(w, -430 * s, -640 * s, 0.35, 96, true);
  containerShip(w, 420 * s, -1000 * s, -1.2, 110, true);
  containerShip(w, -980 * s, -1550 * s, 0.9, 115, false);
  containerShip(w, 900 * s, -420 * s, -0.5, 92, false);
  ferry(w, -300 * s, -380 * s, 1.4, 50, "#1f4f86");
  ferry(w, 380 * s, -275 * s, 2.6, 42, "#a82f2a");
  // moving yachts sail circles around the island, so they start beyond the hill's far side
  for (let i = 0, n = w.tier.detail === 0 ? 4 : 9; i < n; i++) { const a = -1.9 - rnd() * 2.3, r = (340 + rnd() * 220) * s; yacht(w, Math.cos(a) * r, Math.sin(a) * r, rnd() * 6.28, 9 + rnd() * 7, true); }
  // sailing boats go round the island too, all at the same pace, spread out so that a few are always in view
  for (let i = 0; i < 14; i++) { const a = ((i + rnd() * 0.7) / 14) * 6.28, r = (350 + rnd() * 190) * s; sailboat(w, Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.sin(a), Math.cos(a)), 5.5 + rnd() * 2.5, r * 0.0062); }
}
