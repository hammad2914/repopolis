// Shared state for one build of the world. Every builder module reads and adds to this.
import * as THREE from "three";
import type { City, CityFile, Mode } from "../types";

export interface Preset {
  hdr: string;
  bg: number;
  env: number;
  sunAz: number;
  moon?: boolean;
  key: number;
  keyCol: string;
  exp: number;
  /** 0 or 1: are windows lit at all */
  lit: number;
  lamps: number;
  cars: number;
  bloom: number;
  water: string;
  cap: number;
  fog: number;
}

export const PRESETS: Record<Mode, Preset> = {
  day: { hdr: "kloofendal_48d_partly_cloudy_puresky", bg: 1.0, env: 1.0, sunAz: -38, key: 2.6, keyCol: "#fff3e2", exp: 0.85, lit: 0, lamps: 0, cars: 0.25, bloom: 0, water: "#164e6e", cap: 40, fog: 0.00045 },
  evening: { hdr: "belfast_sunset_puresky", bg: 0.4, env: 0.45, sunAz: -34, key: 2.6, keyCol: "#ffa060", exp: 0.8, lit: 1, lamps: 1, cars: 1, bloom: 0.6, water: "#1a3550", cap: 3, fog: 0.00018 },
  night: { hdr: "qwantani_night_puresky", bg: 0.07, env: 0.12, sunAz: -26, moon: true, key: 0.25, keyCol: "#b6c8ff", exp: 1.0, lit: 1, lamps: 1, cars: 1, bloom: 0.8, water: "#0b1a30", cap: 14, fog: 0.0005 },
};

/** A building the viewer can point at: its file(s) and the meshes that make it up. */
export interface Building {
  file: CityFile;
  /** when several small files are grouped into one building */
  group?: CityFile[];
  top: THREE.Vector3;
  /** one box per tier, used to find the building under the pointer */
  boxes: THREE.Box3[];
}

export type InstRow = [THREE.Vector3, THREE.Quaternion, THREE.Vector3, string | number | undefined];

export interface World {
  city: City;
  mode: Mode;
  P: Preset;
  scene: THREE.Scene;
  /** seeded random number, 0..1: the same repo always builds the same island */
  rnd: () => number;
  /** "now" for the data: lit windows mean changed within 2 years of this date */
  now: number;
  /** scale of the whole island relative to the Express-sized original (1) */
  k: number;
  SIZE: number;
  ISL: number;
  ROAD: number;
  LOOK: THREE.Vector3;
  camPos: THREE.Vector3;
  sunDir: THREE.Vector3;
  inst: Record<string, InstRow[]>;
  buildings: Building[];
  /** things that move, updated each frame */
  movers: ((t: number, dt: number) => void)[];
  /** materials shared within this build, so meshes that look alike can be merged into one draw */
  shared: Map<string, THREE.Material>;
  /** "high" on desktops, "low" on phones and weak devices */
  quality: Quality;
}

export type Quality = "high" | "low";

/** one material per look: the same key always returns the same material in this build */
export function shared<T extends THREE.Material>(w: World, key: string, make: () => T): T {
  let m = w.shared.get(key) as T | undefined;
  if (!m) w.shared.set(key, (m = make()));
  return m;
}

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
export function add(w: World, key: string, pos: THREE.Vector3, quat: THREE.Quaternion = Q, scale: THREE.Vector3 = S1, color?: string | number) {
  (w.inst[key] ||= []).push([pos.clone(), quat.clone(), scale.clone(), color]);
}

export const ryQ = (w: World) => new THREE.Quaternion().setFromAxisAngle(YUP, w.rnd() * Math.PI * 2);
