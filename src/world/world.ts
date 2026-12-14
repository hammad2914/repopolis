// Builds the whole scene for one city and one time of day. A city is either one repo (every file a building)
// or a whole GitHub profile (every repo a building, on a planned street grid).
import * as THREE from "three";
import type { City, Mode } from "../types";
import { hashString, isClear, makeRand, PRESETS, TIERS, TOWN_DAY, type Quality, type World } from "./context";
import { mergeStatic } from "./merge";
import { fitHeights, Life, lifeDepthMaterial, patchLife, useHeights } from "./life";
import { buildTraffic } from "./traffic";
import { buildCity, cityWeight } from "./city";
import { flushInstances } from "./instances";
import { buildIsland, buildSea, edgeLamps, makeCoast } from "./island";
import { makeMaterials } from "./materials";
import { buildSky } from "./sky";
import { containerShip, ferry, sailboat, yacht } from "./ships";
import { planTown, type TownPlan } from "./plan";
import { buildTown, repoHeight } from "./town";

/** the original concept was tuned for Express: SIZE 210 for its file weights */
const SIZE_PER_SQRT_WEIGHT = 3.2257;

export function worldScale(city: City) {
  const SIZE = Math.max(150, SIZE_PER_SQRT_WEIGHT * Math.sqrt(cityWeight(city.files)));
  return { SIZE, k: SIZE / 210 };
}

export interface BuildOptions {
  /** show every landmark, earned or not (the ?unlock=all preview) */
  unlockAll?: boolean;
}

export async function buildWorld(city: City, mode: Mode, quality: Quality = "high", opts: BuildOptions = {}): Promise<World> {
  // a profile is planned first: the island is as big as its street grid
  const plan: TownPlan | null = city.profile ? planTown(city, opts.unlockAll) : null;
  const { SIZE, k } = plan ? { SIZE: plan.reach * 1.05, k: (plan.reach * 1.05) / 210 } : worldScale(city);
  const ISL = SIZE + 46;
  const w: World = {
    city, mode, P: plan && mode === "day" ? TOWN_DAY : PRESETS[mode], scene: new THREE.Scene(),
    rnd: makeRand(hashString(city.name)),
    now: Date.parse(city.generatedAt),
    k, SIZE, ISL, ROAD: 7,
    // big cities open a little closer than their size, so buildings still read as buildings
    LOOK: new THREE.Vector3(-30, 38, -40).multiplyScalar(Math.pow(k, 0.65)),
    camPos: new THREE.Vector3(262, 96, 322).multiplyScalar(Math.pow(k, 0.65)),
    sunDir: new THREE.Vector3(0, 1, 0),
    inst: {}, buildings: [], movers: [], shared: new Map(), quality, tier: TIERS[quality], life: null,
    clear: [],
    sites: plan ? [plan.airport, plan.stadium, plan.port].filter((s) => s !== null) : [],
    sky: { horizon: new THREE.Color("#9db4c8"), zenith: new THREE.Color("#4d7fb5") },
  };
  if (plan) {
    // a town opens from out at sea, a little above the skyline, with its streets still readable behind the towers
    const d = plan.reach * 1.68 + 95;
    w.LOOK.set(0, plan.reach * 0.1, 0);
    w.camPos.set(Math.cos(0.89) * d * 0.93, d * 0.29, Math.sin(0.89) * d * 0.93);
    useHeights(repoHeight);
  } else fitHeights(city.files.reduce((m, f) => Math.max(m, f.commits), 0), city.tallest);
  await buildSky(w);
  const mats = makeMaterials(w);
  buildSea(w);
  const coast = makeCoast(w, plan);
  buildIsland(w, coast, mats);
  if (plan) {
    const { circuits } = buildTown(w, mats, plan);
    buildTraffic(w, [], circuits);
  } else {
    const { meshes, lanes } = buildCity(w, mats);
    // buildings rise and light up through the history playback: their materials read the life texture
    const life = (w.life = new Life(w));
    for (const m of meshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      patchLife(mat, life, false, { glow: mat === mats.glass || mat === mats.glassCopper });
      m.customDepthMaterial = lifeDepthMaterial(life, false);
      m.userData.dynamic = true;
    }
    buildTraffic(w, lanes);
  }
  edgeLamps(w, plan);
  fleet(w, plan ? plan.reach / 185 : null);
  flushInstances(w);
  mergeStatic(w.scene);
  return w;
}

/** ships out at sea; the same repo always gets the same fleet */
function fleet(w: World, scale: number | null) {
  const { rnd } = w, k = scale ?? w.k, s = Math.max(1, k);
  containerShip(w, -430 * s, -640 * s, 0.35, 75, true);
  containerShip(w, 420 * s, -1000 * s, -1.2, 90, true);
  containerShip(w, -980 * s, -1550 * s, 0.9, 95, false);
  containerShip(w, 900 * s, -420 * s, -0.5, 70, false);
  ferry(w, -280 * s, -360 * s, 1.4, 30, true);
  ferry(w, 360 * s, -260 * s, 2.6, 24, true);
  // moving yachts sail circles around the island, so they start beyond the hill's far side
  for (let i = 0, n = w.tier.detail === 0 ? 4 : 9; i < n; i++) { const a = -1.9 - rnd() * 2.3, r = (340 + rnd() * 220) * s; yacht(w, Math.cos(a) * r, Math.sin(a) * r, rnd() * 6.28, 9 + rnd() * 7, true); }
  for (let i = 0; i < 12; i++) { const a = -2.6 + rnd() * 3.6, r = (scale ? 290 + rnd() * 160 : 215 + rnd() * 140) * k, x = Math.cos(a) * r, z = Math.sin(a) * r, turn = rnd() * 6.28, len = 5 + rnd() * 3; if (isClear(w, x, z, 20)) sailboat(w, x, z, turn, len); }
}
