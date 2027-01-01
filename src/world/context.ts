// Shared state for one build of the world. Every builder module reads and adds to this.
import * as THREE from "three";
import type { City, CityFile, Mode } from "../types";
import type { Life } from "./life";
import type { Train } from "./train";

export interface Preset {
  hdr: string;
  bg: number;
  env: number;
  sunAz: number;
  moon?: boolean;
  key: number;
  keyCol: string;
  /** where the sunlight comes from, if not from the sun in the photo: [degrees from the view, height in degrees] */
  keyFrom?: [number, number];
  /** light from the open sky where the sun does not reach: [from above, from below, how much] */
  fill?: [string, string, number];
  exp: number;
  /** 0 or 1: are windows lit at all */
  lit: number;
  lamps: number;
  cars: number;
  bloom: number;
  water: string;
  cap: number;
  fog: number;
  /** colour of the far haze, and of the sky the sea reflects; left out = taken from the sky photo */
  haze?: [string, string];
  /** how far above the horizon the sky still melts into the haze (0.3 if left out) */
  melt?: number;
  /** crisper, more colourful picture (ACES instead of AgX) */
  vivid?: boolean;
}

export const PRESETS: Record<Mode, Preset> = {
  // by day the sun stands to one side: lit walls, shaded walls and shadows across the streets give everything its depth
  day: { hdr: "kloofendal_48d_partly_cloudy_puresky", bg: 1.0, env: 0.72, sunAz: 132, keyFrom: [106, 33], key: 3.9, keyCol: "#ffedd2", exp: 0.95, lit: 0, lamps: 0, cars: 0.25, bloom: 0, water: "#0d6690", cap: 40, fog: 0.00062, haze: ["#a6c6e6", "#94bfe4"], melt: 0.15, vivid: true },
  evening: { hdr: "belfast_sunset_puresky", bg: 0.44, env: 0.26, sunAz: -34, keyFrom: [-98, 21], key: 4.3, keyCol: "#ffb87c", fill: ["#93a5bf", "#57504a", 0.95], exp: 0.82, lit: 1, lamps: 1, cars: 1, bloom: 0.6, water: "#1a3550", cap: 3, fog: 0.00085, haze: ["#d8935f", "#e3a67e"], melt: 0.2, vivid: true },
  night: { hdr: "qwantani_night_puresky", bg: 0.07, env: 0.12, sunAz: -26, moon: true, keyFrom: [-60, 34], key: 0.32, keyCol: "#b6c8ff", exp: 1.0, lit: 1, lamps: 1, cars: 1, bloom: 0.8, water: "#0b1a30", cap: 14, fog: 0.0008 },
};

/** A building the viewer can point at: its file(s) and the meshes that make it up. */
export interface Building {
  file: CityFile;
  top: THREE.Vector3;
  /** one box per tier, used to find the building under the pointer */
  boxes: THREE.Box3[];
  /** for a building that stands at an angle: turns world positions into the ones the boxes are given in */
  frame?: THREE.Matrix4;
}

/** position, rotation, scale, colour (or a 0..1 value), and the building it belongs to (-1 = none) */
export type InstRow = [THREE.Vector3, THREE.Quaternion, THREE.Vector3, string | number | undefined, number];

export interface World {
  city: City;
  mode: Mode;
  P: Preset;
  scene: THREE.Scene;
  /** seeded random number, 0..1: the same repo always builds the same island */
  rnd: () => number;
  /** "now" for the data: lit windows mean changed within 2 years of this date */
  now: number;
  /** scale of the whole island: 1 = built land reaches 200 m from the middle */
  k: number;
  LOOK: THREE.Vector3;
  camPos: THREE.Vector3;
  /** towards the sun seen in the sky, and towards the light that falls on the city */
  sunDir: THREE.Vector3;
  keyDir: THREE.Vector3;
  inst: Record<string, InstRow[]>;
  buildings: Building[];
  /** things that move, updated each frame */
  movers: ((t: number, dt: number) => void)[];
  /** where the viewer is: set before the movers run */
  eye: THREE.Vector3;
  /** boats to launch once all are known */
  boats: { kind: "sailing" | "moored" | "yacht" | "cargo0" | "cargo1" | "cargo2" | "ferry"; x: number; z: number; heading: number; L: number; speed: number; colour: string }[];
  /** turns the trees around the viewer into models: call it before drawing */
  plants: ((eye: THREE.Vector3) => void) | null;
  /** materials shared within this build, so meshes that look alike can be merged into one draw */
  shared: Map<string, THREE.Material>;
  /** how much the device can draw: see TIERS */
  quality: Quality;
  tier: Tier;
  /** building heights and lights over time; made once the buildings exist */
  life: Life | null;
  /** the train and its front seat, in a city that has a railway */
  train: Train | null;
  /** the sky's colour at the horizon and high up (set when the sky is loaded) */
  sky: { horizon: THREE.Color; zenith: THREE.Color; /** the light of the whole sky (lowest level only, see lean.ts) */ light?: THREE.Vector3[] };
  /** land kept free of trees, rocks, jetties and boats: a landmark stands there */
  sites: { inside: (x: number, z: number, pad: number) => boolean }[];
}

/** is this spot outside the land kept for landmarks? */
export const isClear = (w: World, x: number, z: number, pad = 0) => !w.sites.some((s) => s.inside(x, z, pad));

export type Quality = "high" | "mid" | "low";

/**
 * What each quality level draws. Weak graphics cards are limited by how many shapes they draw, not by pixels,
 * so "low" draws the city once (no sea mirror, no glow pass) with simple trees. Its shadows are drawn once and kept.
 */
export interface Tier {
  /** the sea mirrors the city by drawing it a second time */
  mirror: boolean;
  /** shadow map size, 0 = none (buildings get flat ground shadows instead) */
  shadowMap: number;
  /** glow (bloom) pass */
  post: boolean;
  msaa: number;
  pixelRatio: number;
  /** 0 = simplest models and fewest of them, 2 = full detail */
  detail: 0 | 1 | 2;
}
export const TIERS: Record<Quality, Tier> = {
  high: { mirror: true, shadowMap: 4096, post: true, msaa: 4, pixelRatio: 2, detail: 2 },
  mid: { mirror: false, shadowMap: 2048, post: true, msaa: 0, pixelRatio: 1.25, detail: 1 },
  low: { mirror: false, shadowMap: 2048, post: false, msaa: 0, pixelRatio: 1, detail: 0 },
};

/** one material per look: the same key always returns the same material in this build */
export function shared<T extends THREE.Material>(w: World, key: string, make: () => T): T {
  let m = w.shared.get(key) as T | undefined;
  if (!m) w.shared.set(key, (m = make()));
  return m;
}

/**
 * Drawing order. Weak graphics cards are limited by how many pixels they shade, and a pixel that is drawn
 * and then covered is wasted work. So things are drawn top-most first and whatever lies underneath is skipped:
 * buildings and trees, then lawns, pavements, roads, the land, the sea, and the sky last of all.
 */
export const ORDER = { marks: 1, lawn: 2, pavement: 3, road: 4, land: 5, sea: 6, sky: 10 };

/** objects on this layer are drawn by the main camera but skipped by the sea reflection and the shadow pass */
export const DETAIL_LAYER = 1;
/** objects on this layer cast shadows but are skipped by the sea reflection (city things far from the water) */
export const NOREFLECT_LAYER = 2;

export const M = new THREE.Matrix4();
export const Q = new THREE.Quaternion();
export const V = new THREE.Vector3();
export const S1 = new THREE.Vector3(1, 1, 1);
export const YUP = new THREE.Vector3(0, 1, 0);

export function makeRand(seed: number) {
  let s = (seed % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function hashString(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export const pickOf = <T>(w: World, a: T[]): T => a[Math.floor(w.rnd() * a.length)];

/** queue one instance of a shared model; all of them are drawn together later */
export function add(w: World, key: string, pos: THREE.Vector3, quat: THREE.Quaternion = Q, scale: THREE.Vector3 = S1, color?: string | number, building = -1) {
  (w.inst[key] ||= []).push([pos.clone(), quat.clone(), scale.clone(), color, building]);
}

export const ryQ = (w: World) => new THREE.Quaternion().setFromAxisAngle(YUP, w.rnd() * Math.PI * 2);

/** how recently something changed, 4 = within a year … 0 = untouched for 8+ years */
export const ageLevel = (w: World, last: string) => {
  const y = (w.now - Date.parse(last)) / 3.156e10;
  return y < 1 ? 4 : y < 2 ? 3 : y < 4 ? 2 : y < 8 ? 1 : 0;
};
