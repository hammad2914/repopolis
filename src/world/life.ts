// How tall each building is and how lit its windows are, at any moment of the repo's history.
// One small texture holds a value per building; the shaders of buildings, windows and roof clutter read it,
// so replaying history only rewrites ~1,600 numbers per frame.
import * as THREE from "three";
import type { CityFile } from "../types";
import type { World } from "./context";

/** share of windows lit, by how recently the file changed (4 = within a year … 0 = 8+ years ago) */
export const LIT = [0.04, 0.14, 0.34, 0.6, 0.82];
const ageLevelYears = (y: number) => (y < 1 ? 4 : y < 2 ? 3 : y < 4 ? 2 : y < 8 ? 1 : 0);

interface Series {
  /** quarter of each change (from the repo's first quarter), ascending */
  q: Int32Array;
  /** commits up to and including that quarter */
  cum: Float32Array;
  /** total commits the building's height is made from */
  total: number;
  hFull: number;
  lastDay: string;
}

/**
 * How tall a building is for a number of commits. File cities use a square root, stretched so small repos
 * still get a skyline; profile cities set their own rule (see town.ts) so that two profiles can be compared.
 */
let heightFn = (commits: number) => 2.5 + Math.sqrt(commits) * 2.0;
export function fitHeights(maxCommits: number, tallest = 45) {
  const scale = Math.max(1, (tallest - 2.5) / (2 * Math.sqrt(Math.max(1, maxCommits))));
  heightFn = (commits) => 2.5 + Math.sqrt(commits) * 2.0 * scale;
}
export function useHeights(fn: (commits: number) => number) { heightFn = fn; }
export const heightOf = (commits: number) => heightFn(commits);

export class Life {
  readonly tex: THREE.DataTexture;
  readonly uniforms: { uLife: { value: THREE.DataTexture }; uLifeN: { value: number } };
  private data: Float32Array;
  private series: Series[] = [];

  /** extras: things that are not repos but still appear over time (houses): the quarter they are built, and their lit share */
  constructor(private w: World, private extras: { born: number; lit: number }[] = []) {
    const n = Math.max(1, w.buildings.length + extras.length);
    this.data = new Float32Array(n * 4);
    this.tex = new THREE.DataTexture(this.data, n, 1, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    this.uniforms = { uLife: { value: this.tex }, uLifeN: { value: n } };
    for (const b of w.buildings) this.series.push(seriesOf(b.file, b.group));
    this.setTime(null);
  }

  /**
   * t = quarters since the repo's first quarter (fractional), or null for today.
   * R = height scale (0 = not built yet), G = share of windows lit.
   */
  setTime(t: number | null) {
    const { data, w } = this, lit = w.P.lit;
    this.series.forEach((s, i) => {
      let scale = 1, lightShare: number;
      if (t === null) {
        lightShare = LIT[ageLevelYears((w.now - Date.parse(s.lastDay)) / 3.156e10)];
      } else {
        // commits so far, growing smoothly through the current quarter
        let k = -1;
        while (k + 1 < s.q.length && s.q[k + 1] <= t) k++;
        if (k < 0) { scale = 0; lightShare = 0; }
        else {
          const prev = k > 0 ? s.cum[k - 1] : 0, into = Math.min(1, t - s.q[k]);
          const cum = prev + (s.cum[k] - prev) * Math.min(1, into * 1.5 + 0.35);
          scale = heightOf((cum / s.cum[s.cum.length - 1]) * s.total) / s.hFull;
          lightShare = LIT[ageLevelYears((t - s.q[k]) / 4)];
        }
      }
      data[i * 4] = scale;
      data[i * 4 + 1] = lit ? lightShare : 0;
    });
    const base = this.series.length;
    this.extras.forEach((e, k) => {
      const scale = t === null ? 1 : Math.min(1, Math.max(0, (t - e.born) * 4));
      data[(base + k) * 4] = scale;
      data[(base + k) * 4 + 1] = lit && scale > 0 ? e.lit : 0;
    });
    this.tex.needsUpdate = true;
  }
}

function seriesOf(f: CityFile, group?: CityFile[]): Series {
  const files = group || [f];
  const byQ = new Map<number, number>();
  for (const g of files) {
    const q = g.q;
    if (q && q.length) for (let i = 0; i < q.length; i += 2) byQ.set(q[i], (byQ.get(q[i]) || 0) + q[i + 1]);
  }
  const keys = [...byQ.keys()].sort((a, b) => a - b);
  const cum = new Float32Array(Math.max(1, keys.length));
  let run = 0;
  keys.forEach((k, i) => { run += byQ.get(k)!; cum[i] = run; });
  return { q: Int32Array.from(keys.length ? keys : [0]), cum: keys.length ? cum : Float32Array.from([1]), total: f.commits, hFull: heightOf(f.commits), lastDay: f.last };
}

// ---------- shader patch ----------
// Every material on a building-linked mesh reads its building's values. Instanced meshes scale their world
// height after the instance transform; merged building geometry scales its own vertices.
const VERT_HEAD = /* glsl */ `
uniform sampler2D uLife;
uniform float uLifeN;
attribute float aBuilding;
#ifdef LIFE_WINDOWS
attribute float aRand;
varying float vLit;
#endif
#ifdef LIFE_GLOW
varying float vGlow;
#endif
`;

export interface LifeOptions {
  /** windows: lit or dark per window, by the building's lit share */
  windows?: boolean;
  /** tower glass: dim the glowing office floors of buildings nobody works on */
  glow?: boolean;
  /** extra emissive colour for lit windows */
  windowGlow?: THREE.Color;
}

export function patchLife(mat: THREE.Material, life: Life, instanced: boolean, opts: LifeOptions = {}) {
  const key = `life${instanced ? "I" : "M"}${opts.windows ? "W" : ""}${opts.glow ? "G" : ""}`;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, life.uniforms);
    if (opts.windows) sh.uniforms.uWinGlow = { value: opts.windowGlow || new THREE.Color(0, 0, 0) };
    sh.defines = { ...sh.defines, ...(opts.windows ? { LIFE_WINDOWS: "" } : {}), ...(opts.glow ? { LIFE_GLOW: "" } : {}) };
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
      // -1 = belongs to no building: always standing
      vec4 lifeV = aBuilding < -0.5 ? vec4(1.0, 0.3, 0.0, 0.0) : texture2D(uLife, vec2((aBuilding + 0.5) / uLifeN, 0.5));
      float lifeS = lifeV.r;
      #ifdef LIFE_WINDOWS
        vLit = step(aRand, lifeV.g) * step(0.001, lifeS);
      #endif
      #ifdef LIFE_GLOW
        vGlow = 0.2 + 0.8 * lifeV.g / 0.82;
      #endif
      ${instanced ? "" : "transformed.y *= lifeS;"}`);
    if (instanced) {
      sh.vertexShader = sh.vertexShader
        .replace("#include <project_vertex>", THREE.ShaderChunk.project_vertex.replace("mvPosition = instanceMatrix * mvPosition;", "mvPosition = instanceMatrix * mvPosition; mvPosition.y *= lifeS;"))
        .replace("#include <worldpos_vertex>", THREE.ShaderChunk.worldpos_vertex.replace("worldPosition = instanceMatrix * worldPosition;", "worldPosition = instanceMatrix * worldPosition; worldPosition.y *= lifeS;"));
    }
    if (opts.windows) {
      sh.fragmentShader = "uniform vec3 uWinGlow;\nvarying float vLit;\n" + sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += uWinGlow * vLit;");
    }
    if (opts.glow) {
      sh.fragmentShader = "varying float vGlow;\n" + sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance *= vGlow;");
    }
  };
  mat.needsUpdate = true;
}

/** a depth material for shadows that follows the same heights */
export function lifeDepthMaterial(life: Life, instanced: boolean) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  patchLife(m, life, instanced);
  return m;
}
