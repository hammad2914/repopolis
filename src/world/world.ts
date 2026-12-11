// Builds the whole scene for one repo and one time of day.
import * as THREE from "three";
import type { City, Mode } from "../types";
import { hashString, makeRand, PRESETS, type Quality, type World } from "./context";
import { mergeStatic } from "./merge";
import { buildCity, cityWeight } from "./city";
import { flushInstances } from "./instances";
import { buildIsland, buildSea, edgeLamps, makeCoast } from "./island";
import { makeMaterials } from "./materials";
import { buildSky } from "./sky";
import { containerShip, ferry, sailboat, yacht } from "./ships";

/** the original concept was tuned for Express: SIZE 210 for its file weights */
const SIZE_PER_SQRT_WEIGHT = 3.2257;

export function worldScale(city: City) {
  const SIZE = Math.max(150, SIZE_PER_SQRT_WEIGHT * Math.sqrt(cityWeight(city.files)));
  return { SIZE, k: SIZE / 210 };
}

export async function buildWorld(city: City, mode: Mode, quality: Quality = "high"): Promise<World> {
  const { SIZE, k } = worldScale(city);
  const ISL = SIZE + 46;
  const w: World = {
    city, mode, P: PRESETS[mode], scene: new THREE.Scene(),
    rnd: makeRand(hashString(city.name)),
    now: Date.parse(city.generatedAt),
    k, SIZE, ISL, ROAD: 7,
    // big cities open a little closer than their size, so buildings still read as buildings
    LOOK: new THREE.Vector3(-30, 38, -40).multiplyScalar(Math.pow(k, 0.65)),
    camPos: new THREE.Vector3(262, 96, 322).multiplyScalar(Math.pow(k, 0.65)),
    sunDir: new THREE.Vector3(0, 1, 0),
    inst: {}, buildings: [], movers: [], shared: new Map(), quality,
  };
  await buildSky(w);
  const mats = makeMaterials(w);
  buildSea(w);
  const coast = makeCoast(w);
  buildIsland(w, coast, mats);
  buildCity(w, mats);
  edgeLamps(w);
  fleet(w);
  flushInstances(w);
  mergeStatic(w.scene);
  return w;
}

/** ships out at sea; the same repo always gets the same fleet */
function fleet(w: World) {
  const { rnd, k } = w, s = Math.max(1, k);
  containerShip(w, -430 * s, -640 * s, 0.35, 75, true);
  containerShip(w, 420 * s, -1000 * s, -1.2, 90, true);
  containerShip(w, -980 * s, -1550 * s, 0.9, 95, false);
  containerShip(w, 900 * s, -420 * s, -0.5, 70, false);
  ferry(w, -280 * s, -360 * s, 1.4, 30, true);
  ferry(w, 360 * s, -260 * s, 2.6, 24, true);
  for (let i = 0; i < 9; i++) { const a = -1.9 - rnd() * 2.3, r = (260 + rnd() * 260) * s; yacht(w, Math.cos(a) * r, Math.sin(a) * r, rnd() * 6.28, 9 + rnd() * 7, true); }
  for (let i = 0; i < 12; i++) { const a = -2.6 + rnd() * 3.6, r = (215 + rnd() * 140) * k; sailboat(w, Math.cos(a) * r, Math.sin(a) * r, rnd() * 6.28, 5 + rnd() * 3); }
}
