// The island: coast outline, beaches, lagoon, one hill, waterfronts, jetties, lighthouses, marina.
// Every stretch of coast gets its own character, and the seed moves them a little so no two repos match.
import * as THREE from "three";
import { Water } from "three/addons/objects/Water.js";
import { add, isClear, ORDER, pickOf, ryQ, S1, shared, type World } from "./context";
import { boxUV, waterNormals, type Mats } from "./materials";
import { FRONT, type TownPlan } from "./plan";
import { sailboat, yacht } from "./ships";

export const GREENS = ["#4f7d3f", "#5e8a45", "#3f6b37", "#6b8f4a", "#4a7442", "#7a9a52"];
const DARK_GREENS = ["#2f5a2c", "#355f30", "#2a4f2a", "#3e6a35", "#456f3a"];
const UMB = ["#f4f1ea", "#1f6fb2", "#d9442f", "#f2b632", "#2a9d8f", "#f4f1ea"];

type ZoneKey = "port" | "busy" | "quiet" | "head" | "calm" | "modern2" | "mount" | "modern" | "wild";

const angD = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const bump = (a: number, c: number, wd: number) => Math.exp(-((angD(a, c) / wd) ** 2));
const se = (a: number, R: number, p: number) => R / Math.pow(Math.pow(Math.abs(Math.cos(a)), p) + Math.pow(Math.abs(Math.sin(a)), p), 1 / p);

export interface Coast {
  ZONES: Record<ZoneKey, [number, number]>;
  zoneOf: (a: number) => ZoneKey;
  zw: (a: number, k: ZoneKey) => number;
  /** outer edge of the park belt */
  R_GRASS: (a: number) => number;
  /** where the sand meets the sea */
  R_SHORE: (a: number) => number;
  /** edge of the paved city square */
  sq: (a: number) => number;
  at: (a: number, r: number, y: number) => THREE.Vector3;
  terrainH: (x: number, z: number) => number;
  /** direction of the marina */
  marina: number;
  /** a profile city: its streets end here, and landmarks lie between this and sq */
  plan: TownPlan | null;
}

export function makeCoast(w: World, plan: TownPlan | null = null): Coast {
  const { ISL, rnd } = w;
  // angles in radians around the island (0 = +x, pi/2 = +z). The opening camera looks from about 0.9 toward 4.0.
  const j = () => (rnd() - 0.5) * 0.16;
  // A profile city looks out to sea: its beaches lie in front of the skyline, with the marina beside them, the
  // stadium, the airport and the port round the sides (see plan.ts) and the hill at the back.
  const ZONES: Coast["ZONES"] = plan ? {
    port: [FRONT + 0.74, 0.16], busy: [FRONT + 0.12, 0.3], quiet: [FRONT - 0.36, 0.2], modern2: [FRONT - 0.84 + Math.PI * 2, 0.2],
    head: [FRONT + 2.35, 0.14], mount: [FRONT + 3.1, 0.3], calm: [FRONT + 3.72, 0.16], modern: [FRONT + 4.1, 0.16], wild: [FRONT + 4.7, 0.3],
  } : {
    port: [5.9 + j(), 0.32],   // marina and a stone breakwater with a lighthouse
    busy: [0.35 + j(), 0.3],   // main public beach: crowded umbrellas
    quiet: [0.95 + j(), 0.3],  // wide empty beach
    head: [1.6 + j(), 0.22],   // low rocky point with a lighthouse
    calm: [2.25 + j(), 0.28],  // smaller beach, a few umbrellas
    modern2: [2.85 + j(), 0.3], // second modern waterfront with concrete jetties
    mount: [3.45 + j(), 0.3],  // the one hill, rising out of the sea behind the city
    modern: [4.45 + j(), 0.42], // modern waterfront: promenade, seawall, rock armour, no beach
    wild: [5.3 + j(), 0.28],   // rocky wild shore
  };
  const ph1 = rnd() * 6.28, ph2 = rnd() * 6.28, ph3 = rnd() * 6.28;
  const wob = (a: number, k: number) => Math.sin(a * 3 + k) * 0.5 + Math.sin(a * 7 + 2 * k) * 0.3 + Math.sin(a * 13 + 3 * k) * 0.2;
  const zw = (a: number, k: ZoneKey) => bump(a, ZONES[k][0], ZONES[k][1]);
  const zoneOf = (a: number) => {
    let best: ZoneKey = "busy", bv = -1;
    for (const k of Object.keys(ZONES) as ZoneKey[]) { const v = zw(a, k); if (v > bv) { bv = v; best = k; } }
    return best;
  };
  // built on by a landmark: the shore runs close past it
  const R_GRASS = plan ? (a: number) => plan.landEdge(a) + 9 : (a: number) => se(a, ISL / 2 + 17, 8) + wob(a, ph1) * 2.5;
  const R_SHORE = plan ? (a: number) => R_GRASS(a) + 9 + wob(a, ph2) * 3 + 34 * zw(a, "busy") + 40 * zw(a, "quiet") + 24 * zw(a, "calm") + 8 * zw(a, "mount") - 5 * zw(a, "modern2") - 5 * zw(a, "modern")
    : (a: number) => se(a, ISL / 2 + 44, 5) + wob(a, ph2) * 8 + wob(a * 2, ph3) * 3
    + 24 * zw(a, "quiet") + 8 * zw(a, "busy") - 30 * zw(a, "modern2") - 14 * zw(a, "port") - 10 * zw(a, "head") - 12 * zw(a, "mount") - 30 * zw(a, "modern");
  const sq = plan ? plan.landEdge : (a: number) => ISL / 2 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
  const at = (a: number, r: number, y: number) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  // the hill: a height field that rises out of the sand and the sea
  const noise2 = (x: number, z: number) => Math.sin(x * 0.071 + Math.sin(z * 0.053) * 2) * 0.5 + Math.sin(z * 0.089 + Math.sin(x * 0.041) * 2.3) * 0.35 + Math.sin((x + z) * 0.19) * 0.15;
  const hill = { a: ZONES.mount[0], r: plan ? sq(ZONES.mount[0]) + 66 * Math.sqrt(w.k) : ISL / 2 + 96, h: 36 * Math.sqrt(w.k), s: 62 * Math.sqrt(w.k), rough: 0.12 };
  const hc = at(hill.a, hill.r, 0);
  const platformFade = plan ? (x: number, z: number) => Math.min(1, Math.max(0, (Math.hypot(x, z) - sq(Math.atan2(z, x)) - 4) / 24)) : (x: number, z: number) => Math.min(1, Math.max(0, (Math.max(Math.abs(x), Math.abs(z)) - (ISL / 2 + 4)) / 22));
  const terrainH = (x: number, z: number) => {
    const d = Math.hypot(x - hc.x, z - hc.z) / hill.s;
    return hill.h * Math.exp(-d * d * (1 + hill.rough * noise2(x * 1.7, z * 1.7))) * (1 + hill.rough * 0.5 * noise2(x * 3.1, z * 3.1)) * platformFade(x, z);
  };
  const coast: Coast = { ZONES, zoneOf, zw, R_GRASS, R_SHORE, sq, at, terrainH, marina: plan ? ZONES.port[0] : ZONES.port[0] - 5.9 - 0.35, plan };
  (coast as any).hill = { ...hill, c: hc, noise2 };
  return coast;
}

/** a ring between two outlines; prof(t) gives [radius-blend, y, alpha?] for t in 0..1 */
function ring(w: World, rIn: (a: number) => number, rOut: (a: number) => number, prof: (t: number) => number[], steps: number, mat: THREE.Material, opts: { span?: [number, number]; colors?: (t: number, a: number) => number[] } = {}) {
  const lean = w.tier.detail === 0;
  const N = opts.span ? (lean ? 80 : 160) : lean ? 300 : 540, pos: number[] = [], col: number[] = [], idx: number[] = [];
  const [a0, a1] = opts.span || [0, Math.PI * 2];
  for (let i = 0; i <= N; i++) {
    const a = a0 + (i / N) * (a1 - a0), r0 = rIn(a), r1 = rOut(a);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, [f, y, alpha] = prof(t), r = r0 + (r1 - r0) * f;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      if (opts.colors) col.push(...opts.colors(t, a), alpha ?? 1);
    }
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < steps; k++) {
    const p = i * (steps + 1) + k, q = p + steps + 1;
    idx.push(p, q, p + 1, q, q + 1, p + 1); // faces point up
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  if (opts.colors) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  const uv: number[] = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i], pos[i + 2]); // world-unit UVs
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = !opts.colors; m.renderOrder = ORDER.land; w.scene.add(m);
  return m;
}

/**
 * The sea's surface: a disc made of rings that are small near the island and grow towards the horizon.
 * It used to be one sheet of two 60 km triangles. Weak graphics cards work out depth and position across such a
 * huge triangle imprecisely, and differently on every frame as the camera turns: the water and the waterline
 * jumped about. Measured on an NVIDIA NVS 310: with the sheet, up to 10% of the picture changed from one frame to
 * the next; with this disc, nothing visible does. (It lies flat in X/Y like a PlaneGeometry and is turned over by the caller.)
 */
function seaSurface() {
  const radii = [0];
  for (let r = 60; r < 45000; r *= 1.45) radii.push(r);
  radii.push(45000);
  const N = 96, pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const r of radii) for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * r;
    pos.push(x, y, 0); nor.push(0, 0, 1); uv.push(x / 60000 + 0.5, y / 60000 + 0.5);
  }
  for (let k = 0; k < radii.length - 1; k++) for (let i = 0; i < N; i++) {
    const p = k * N + i, q = k * N + ((i + 1) % N);
    idx.push(p, p + N, q, q, p + N, q + N);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * The sea without a mirror pass: the sky is reflected from the environment map, ripples are two scrolling
 * layers of a wave normal map, and the sun's glint comes from the ordinary light. Costs one flat quad.
 */
function cheapSea(w: World) {
  const time = { value: 4 };
  const mat = new THREE.MeshStandardMaterial({ color: w.P.water, roughness: 0.16, metalness: 0, envMapIntensity: 1.5 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.uniforms.uWaves = { value: waterNormals() };
    sh.vertexShader = "varying vec3 vSeaPos;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vSeaPos = (modelMatrix * vec4(position, 1.0)).xyz;");
    sh.fragmentShader = "uniform float uTime;\nuniform sampler2D uWaves;\nvarying vec3 vSeaPos;\n" + sh.fragmentShader.replace("#include <normal_fragment_maps>", /* glsl */ `
      vec2 seaUv = vSeaPos.xz;
      vec3 w1 = texture2D(uWaves, seaUv * 0.011 + vec2(uTime * 0.011, uTime * 0.006)).xyz * 2.0 - 1.0;
      vec3 w2 = texture2D(uWaves, seaUv * 0.029 - vec2(uTime * 0.008, -uTime * 0.013)).xyz * 2.0 - 1.0;
      vec3 w3 = texture2D(uWaves, seaUv * 0.0027 + vec2(-uTime * 0.003, uTime * 0.002)).xyz * 2.0 - 1.0;
      // ripples flatten with distance, or the horizon shimmers
      float seaFar = clamp(length(vSeaPos - cameraPosition) / 2600.0, 0.0, 1.0);
      vec2 tilt = (w1.xy + w2.xy * 0.8 + w3.xy * 0.9) * (0.34 - 0.27 * seaFar);
      normal = normalize((viewMatrix * vec4(normalize(vec3(tilt.x, 1.0, tilt.y)), 0.0)).xyz);
    `).replace("#include <lights_fragment_end>", /* glsl */ `#include <lights_fragment_end>
      // a low sun on flat water is a tiny spot hundreds of times too bright, which the glow pass spreads over the whole city: level it off
      reflectedLight.directSpecular /= 1.0 + reflectedLight.directSpecular / 1.1;
      reflectedLight.indirectSpecular /= 1.0 + reflectedLight.indirectSpecular / 4.0;
    `);
  };
  const sea = new THREE.Mesh(seaSurface(), mat);
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.8;
  sea.userData.dynamic = true; sea.renderOrder = ORDER.sea; sea.name = "sea";
  w.scene.add(sea);
  w.movers.push((t) => { time.value = 4 + t; });
  return sea;
}

/**
 * The lightest sea, for weak graphics cards: no light maths at all. The sky it reflects is two colours
 * (horizon and overhead), the ripples are two samples of the wave map, the sun leaves a glint.
 */
function simpleSea(w: World) {
  const fog = w.scene.fog as THREE.FogExp2, night = w.mode === "night";
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 4 }, uWaves: { value: waterNormals() },
      uDeep: { value: new THREE.Color(w.P.water).multiplyScalar(night ? 0.5 : 0.75) },
      uHorizon: { value: w.sky.horizon.clone() }, uZenith: { value: w.sky.zenith.clone() },
      uSun: { value: w.sunDir.clone() }, uSunCol: { value: new THREE.Color(w.P.keyCol).multiplyScalar(night ? 0.5 : w.mode === "evening" ? 2.4 : 1.6) },
      uFog: { value: fog.color.clone() }, uFogDensity: { value: fog.density },
    },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() { vec4 p = modelMatrix * vec4(position, 1.0); vPos = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform sampler2D uWaves;
      uniform vec3 uDeep, uHorizon, uZenith, uSun, uSunCol, uFog; uniform float uFogDensity;
      varying vec3 vPos;
      void main() {
        vec3 toEye = cameraPosition - vPos; float dist = length(toEye); vec3 v = toEye / dist;
        vec2 a = texture2D(uWaves, vPos.xz * 0.011 + vec2(uTime * 0.011, uTime * 0.006)).xy * 2.0 - 1.0;
        vec2 b = texture2D(uWaves, vPos.xz * 0.0031 - vec2(uTime * 0.004, -uTime * 0.003)).xy * 2.0 - 1.0;
        vec2 tilt = (a + b) * (0.30 - 0.27 * clamp(dist / 1500.0, 0.0, 1.0));
        vec3 n = normalize(vec3(tilt.x, 1.0, tilt.y));
        vec3 r = reflect(-v, n); r.y = abs(r.y);
        float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 sky = mix(uHorizon, uZenith, pow(r.y, 0.55));
        vec3 col = mix(uDeep, sky, fres) + uSunCol * 0.3 * pow(max(dot(r, uSun), 0.0), 220.0);
        float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        gl_FragColor = vec4(mix(col, uFog, f), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sea = new THREE.Mesh(seaSurface(), mat);
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.8;
  sea.userData.dynamic = true; sea.renderOrder = ORDER.sea; sea.name = "sea";
  w.scene.add(sea);
  w.movers.push((t) => { mat.uniforms.uTime.value = 4 + t; });
  return sea;
}

export function buildSea(w: World) {
  if (w.tier.detail === 0) return simpleSea(w);
  if (!w.tier.mirror) return cheapSea(w);
  const water = new Water(seaSurface(), {
    textureWidth: 1024, textureHeight: 1024, waterNormals: waterNormals(), sunDirection: w.sunDir.clone(),
    sunColor: new THREE.Color(w.P.keyCol), waterColor: new THREE.Color(w.P.water), distortionScale: 1.6, fog: true,
  });
  // with the sun behind the viewer its plain white light would turn the whole sea grey: let the water colour it
  if (w.P.vivid) water.material.fragmentShader = water.material.fragmentShader.replace("sunColor * diffuseLight * 0.3 + scatter", "waterColor * (diffuseLight * 1.1 + 0.25) + scatter * 0.8");
  water.rotation.x = -Math.PI / 2; water.position.y = -0.8;
  water.material.uniforms.size.value = 3.5; water.material.uniforms.time.value = 4.0;
  water.userData.dynamic = true; water.renderOrder = ORDER.sea; water.name = "sea";
  w.scene.add(water);
  w.movers.push((t) => { water.material.uniforms.time.value = 4 + t * 0.35; });
  return water;
}

export function buildIsland(w: World, c: Coast, mats: Mats) {
  const { ISL, SIZE, scene, mode, rnd } = w;
  const { ZONES, zoneOf, zw, R_GRASS, R_SHORE, sq, at, terrainH, plan } = c;

  if (plan) {
    // a profile city: the ground, the road surface under its blocks, and what lies between the ring road and the sea
    const zero = () => 0.05, TWO = Math.PI * 2;
    ring(w, zero, (a) => sq(a) + 0.5, (t) => [t, 0], 2, mats.pavement);
    const road = ring(w, zero, plan.cityEdge, (t) => [t, 0.12], 3, mats.asphalt); road.renderOrder = ORDER.road;
    // a paved promenade along the sea front; grass everywhere else round the edge
    const paved: [number, number] = [FRONT - 0.5, FRONT + 0.98];
    ring(w, (a) => plan.cityEdge(a) - 0.5, R_GRASS, (t) => [t, 0.07], 3, mats.paving, { span: paved });
    ring(w, (a) => plan.cityEdge(a) - 0.5, R_GRASS, (t) => [t, 0.07], 3, mats.grass, { span: [paved[1], paved[0] + TWO] });
  } else {
  // city platform and the road grid under the blocks
  const land = new THREE.Mesh(boxUV(new THREE.BoxGeometry(ISL, 3, ISL), ISL, 3, ISL), mats.pavement);
  land.position.y = -1.5; land.receiveShadow = true; land.renderOrder = ORDER.land; scene.add(land);
  const road = new THREE.Mesh(boxUV(new THREE.BoxGeometry(SIZE + 16, 0.12, SIZE + 16), SIZE + 16, 0.12, SIZE + 16), mats.asphalt);
  road.position.y = 0.06; road.receiveShadow = true; road.renderOrder = ORDER.road; scene.add(road);

  // park belt, beach (dry sand sloping under the water), shallow turquoise lagoon, white surf line
  ring(w, (a) => sq(a) - 1, R_GRASS, (t) => [t, 0.04], 2, mats.grass);
  }
  ring(w, R_GRASS, R_SHORE, (t) => [t, 0.04 - Math.pow(t, 1.6) * 0.95], 8, mats.sand);
  ring(w, R_SHORE, (a) => R_SHORE(a) + 40, (t) => [t, -0.91 - t * 5], 4, mats.sand);
  const lagoonCol = mode === "day" ? [0.25, 0.75, 0.72] : mode === "evening" ? [0.3, 0.55, 0.55] : [0.06, 0.14, 0.2];
  ring(w, (a) => R_SHORE(a) - 1.5, (a) => R_SHORE(a) + 60, (t) => [t, -0.74, (1 - t) ** 1.7 * (mode === "night" ? 0.35 : 0.62)], 8,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: true }), { colors: () => lagoonCol });
  const wob5 = (a: number) => Math.sin(a * 15 + 2) * 0.5 + Math.sin(a * 35 + 4) * 0.3 + Math.sin(a * 65 + 6) * 0.2;
  ring(w, (a) => R_SHORE(a) - 1.2, (a) => R_SHORE(a) + 3.5 + wob5(a) * 1.5, (t) => [t, -0.72, t < 0.25 ? t * 3.2 : (1 - t) * 1.07 * (mode === "night" ? 0.25 : 0.8)], 6,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), { colors: () => [1, 1, 1] });

  // the hill
  const hill = (c as any).hill;
  const treeSpots: [number, number, number][] = [];
  {
    const size = hill.s * (plan ? 4.6 : 3.2), seg = Math.round(size / (plan ? 4 : 2.2));
    const g = new THREE.PlaneGeometry(size, size, seg, seg); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, uv = g.attributes.uv, col: number[] = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + hill.c.x, z = p.getZ(i) + hill.c.z;
      p.setXYZ(i, x, terrainH(x, z) - 1.3, z); uv.setXY(i, x, z);
    }
    g.computeVertexNormals();
    const n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) + 1.3, steep = 1 - n.getY(i), v = hill.noise2(p.getX(i) * 2.3, p.getZ(i) * 2.3) * 0.08;
      let rgb: number[];
      if (y < 1.2) rgb = [0.62, 0.53, 0.4];                                       // sandy foot
      else if (steep > 0.55 || y > hill.h * 0.95) rgb = [0.2 + v, 0.19 + v, 0.16 + v]; // bare rock on cliffs and the top
      else if (y > hill.h * 0.6) rgb = [0.17 + v, 0.24 + v, 0.11];                    // scrub
      else rgb = [0.15 + v, 0.24 + v, 0.11];                                          // forest floor
      col.push(...rgb);
      if (y > 1.6 && y < hill.h * 0.93 && steep < 0.5) treeSpots.push([p.getX(i), p.getY(i), p.getZ(i)]);
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, normalMap: mats.grass.normalMap }));
    m.receiveShadow = m.castShadow = true; m.renderOrder = ORDER.land; scene.add(m);
  }

  // park belt: mostly leafy trees, some palms; nothing on the modern waterfronts (they are paved)
  // (a profile city has a promenade there: a row of palms along the sea, and trees only at the back, see below)
  const n = plan ? 0 : Math.round(700 * w.k);
  if (plan) {
    for (let a = 0; a < Math.PI * 2; ) {
      const r = R_GRASS(a) - 3, p = at(a, r, 0.07), front = Math.abs(angD(a, FRONT)) < 1.2;
      const free = isClear(w, p.x, p.z, 3) && terrainH(p.x, p.z) < 1.5;
      if (front && free) add(w, "palm", p, ryQ(w), new THREE.Vector3(1, 1, 1).multiplyScalar(1.15 + rnd() * 0.35));
      else if (free) add(w, "tree", at(a, r - 5 + rnd() * 6, 0.07), ryQ(w), new THREE.Vector3(1, 1, 1).multiplyScalar(1.3 + rnd() * 0.9), pickOf(w, GREENS));
      a += (front ? 8 : 5) / r;
    }
    // trees in the corners between the railway and the landmarks
    const gap = plan.rail ? 18 : 7;
    for (let i = 0; i < 900; i++) {
      const a = rnd() * Math.PI * 2, r0 = plan.cityEdge(a) + gap, r1 = sq(a) - 2;
      if (r1 - r0 < 8) continue;
      const p = at(a, r0 + rnd() * (r1 - r0), 0.07);
      if (isClear(w, p.x, p.z, -4) && terrainH(p.x, p.z) < 2) add(w, "tree", p, ryQ(w), new THREE.Vector3(1, 1, 1).multiplyScalar(1.3 + rnd() * 1.1), pickOf(w, GREENS));
    }
  }
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, r0 = sq(a) + 1.5, r1 = R_GRASS(a) - 1;
    const mid = at(a, (r0 + r1) / 2, 0);
    if (r1 <= r0 || terrainH(mid.x, mid.z) > 2) continue;
    if (zw(a, "modern") > 0.35 || zw(a, "modern2") > 0.35) continue;
    const p = at(a, r0 + rnd() * (r1 - r0), 0.04);
    if (!isClear(w, p.x, p.z, 3)) continue;
    if (zoneOf(a) === "mount" || rnd() < 0.6) add(w, "tree", p, ryQ(w), new THREE.Vector3(1, 1, 1).multiplyScalar(0.9 + rnd() * 0.7), pickOf(w, GREENS));
    else add(w, "palm", p, ryQ(w), new THREE.Vector3(1, 1, 1).multiplyScalar(0.8 + rnd() * 0.5));
  }

  // the beach, stretch by stretch: umbrellas only on the busy and calm beaches; nothing grows on the sand
  const UMBS: Partial<Record<ZoneKey, number>> = { busy: 1, calm: 0.3 };
  const sandY = (a: number, r: number) => { const g = R_GRASS(a), s = R_SHORE(a), t = Math.min(1, Math.max(0, (r - g) / (s - g))); return 0.04 - Math.pow(t, 1.6) * 0.95; };
  const YUP = new THREE.Vector3(0, 1, 0);
  for (let i = 0, N = Math.round(4200 * w.k); i < N; i++) {
    const a = rnd() * Math.PI * 2, z = zoneOf(a), u = UMBS[z];
    if (!u || (plan && zw(a, z) < 0.25)) continue;
    const g = R_GRASS(a), s = R_SHORE(a), r = g + 1 + rnd() * (s - g - 4), y = sandY(a, r), p = at(a, r, y);
    if (terrainH(p.x, p.z) > 1.2 || !isClear(w, p.x, p.z, 3)) continue;
    if (rnd() < u * 0.6 && r > g + (s - g) * 0.3 && r < g + (s - g) * 0.72) {
      add(w, "umbrella", p, ryQ(w), S1, pickOf(w, UMB));
      const side = new THREE.Vector3(Math.cos(a + Math.PI / 2), 0, Math.sin(a + Math.PI / 2)), face = new THREE.Quaternion().setFromAxisAngle(YUP, -a + Math.PI / 2);
      for (const o of [-0.7, 0.7]) if (rnd() < 0.8) add(w, "lounger", p.clone().addScaledVector(side, o).setY(y + 0.12), face);
    }
  }

  // jetty: deck on piles reaching straight out to sea; concrete ones end in a T with boats moored
  const jetty = (a: number, r0: number, len: number, kind: "wood" | "concrete") => {
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-dir.z, 0, dir.x), wood = kind === "wood";
    const deck = shared(w, `deck${kind}`, () => new THREE.MeshStandardMaterial({ color: wood ? "#8a7155" : "#c9c4ba", roughness: 0.85 }));
    const pileM = shared(w, `pile${kind}`, () => new THREE.MeshStandardMaterial({ color: wood ? "#4e3d2c" : "#9d978d", roughness: 0.9 }));
    const wd = wood ? 3 : 5.5, start = at(a, r0, 0);
    { const end = start.clone().addScaledVector(dir, len); if (!isClear(w, start.x, start.z, 22) || !isClear(w, end.x, end.z, 22)) return; }
    const put = (centre: THREE.Vector3, along: THREE.Vector3, lenA: number, lenB: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(lenB, 0.45, lenA), deck);
      m.position.copy(centre).setY(0.25); m.lookAt(m.position.clone().add(along)); m.castShadow = m.receiveShadow = true; scene.add(m);
    };
    put(start.clone().addScaledVector(dir, len / 2), dir, len, wd);
    const pileGeo = new THREE.CylinderGeometry(0.22, 0.22, 4);
    for (let t = 3; t < len; t += 5) for (const s of [-1, 1]) {
      const pile = new THREE.Mesh(pileGeo, pileM);
      pile.position.copy(start).addScaledVector(dir, t).addScaledVector(side, s * (wd / 2 - 0.3)).setY(-1.6); scene.add(pile);
    }
    for (let t = 6; t < len; t += 10) {
      const p = start.clone().addScaledVector(dir, t).addScaledVector(side, wd / 2 - 0.4);
      add(w, "pole", p.clone().setY(1.85)); add(w, "lampHead", p.clone().setY(3.2)); add(w, "pool", p.clone().setY(0.52));
    }
    if (!wood) {
      const end = start.clone().addScaledVector(dir, len);
      put(end, side, 34, 5); // the T head
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
        if (rnd() < 0.25) continue;
        const p = end.clone().addScaledVector(side, s * (6 + k * 5.5)).addScaledVector(dir, 6.5 + rnd());
        yacht(w, p.x, p.z, Math.atan2(side.x, side.z) * s + (s < 0 ? Math.PI : 0), 8 + rnd() * 6, false);
      }
    } else {
      for (let k = 0; k < 3; k++) {
        const p = start.clone().addScaledVector(dir, len * (0.55 + k * 0.15)).addScaledVector(side, (k % 2 ? 1 : -1) * 5);
        sailboat(w, p.x, p.z, Math.atan2(dir.x, dir.z), 5 + rnd() * 2);
      }
    }
  };

  // modern waterfront: paved promenade over the park belt, a straight seawall, rock armour in the water
  const waterfront = (key: ZoneKey, jetties: number[]) => {
    const span: [number, number] = [ZONES[key][0] - ZONES[key][1], ZONES[key][0] + ZONES[key][1]], edge = (a: number) => R_SHORE(a) + 0.5;
    ring(w, (a) => sq(a) - 1, edge, (t) => [t, 0.09], 3, mats.paving, { span });
    const wall = ring(w, edge, edge, (t) => [1, 0.09 - t * 3.2], 2, mats.seawall, { span });
    (wall.material as THREE.Material).side = THREE.DoubleSide;
    for (let a = span[0] + 0.02; a < span[1] - 0.02; a += 0.0016 / w.k) for (let k = 0; k < 3; k++) {
      const r = edge(a) + 0.8 + rnd() * 5.5, sc = 0.9 + rnd() * 1.1;
      if (!isClear(w, Math.cos(a) * r, Math.sin(a) * r, 1)) continue;
      add(w, "rock", at(a, r, -0.95 + rnd() * 0.55 - (r - edge(a)) * 0.05), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3)), new THREE.Vector3(sc, sc * 0.75, sc), pickOf(w, ["#b8b2a8", "#a59f95", "#c4beb3"]));
    }
    for (let a = span[0] + 0.03; a < span[1] - 0.03; a += 0.022 / w.k) {
      const e = edge(a) - 2.2;
      if (!isClear(w, Math.cos(a) * e, Math.sin(a) * e, 2)) continue;
      add(w, "pole", at(a, e, 1.45)); add(w, "lampHead", at(a, e - 0.6, 2.8)); add(w, "pool", at(a, e - 1, 0.17));
      add(w, "palm", at(a + 0.011 / w.k, e - 6, 0.09), ryQ(w), new THREE.Vector3(1, 1, 1).multiplyScalar(0.95 + rnd() * 0.3));
    }
    for (const ja of jetties) jetty(ZONES[key][0] + ja, edge(ZONES[key][0] + ja), 46 + rnd() * 18, "concrete");
  };
  waterfront("modern", [-0.2, 0.05, 0.28]);
  waterfront("modern2", [-0.15, 0.12]);
  jetty(ZONES.busy[0] + 0.12, R_GRASS(ZONES.busy[0] + 0.12) + 2, 78, "wood"); // a long wooden pier off the main beach

  // trees on the hill
  // fewer, bigger trees read the same from a distance and cost half as much to draw
  // (on weak cards only a fifth are kept, each a good deal bigger)
  const hillScale = w.tier.detail === 0 ? 1.55 : w.tier.detail === 1 ? 1.2 : 1;
  for (const [x, y, z] of treeSpots) if (rnd() < 0.4) add(w, "hillTree", new THREE.Vector3(x + (rnd() - 0.5) * 2, y - 0.3, z + (rnd() - 0.5) * 2), ryQ(w), new THREE.Vector3(1, 1, 1).multiplyScalar((1.4 + rnd() * 1.0) * hillScale), pickOf(w, DARK_GREENS));

  // rocks along the headland, the hill's foot, the wild shore and a few at the port
  for (let i = 0, N = Math.round(1400 * w.k); i < N; i++) {
    const a = rnd() * Math.PI * 2, z = zoneOf(a);
    if (!["head", "mount", "wild", "port"].includes(z) || (z === "port" && rnd() < 0.7)) continue;
    const r = R_SHORE(a) - 4 + rnd() * 9, sc = 0.5 + rnd() * rnd() * 3.2;
    if (!isClear(w, Math.cos(a) * r, Math.sin(a) * r, 2)) continue;
    add(w, "rock", at(a, r, -0.9 + rnd() * 0.4), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3)), new THREE.Vector3(sc, sc * (0.5 + rnd() * 0.4), sc * (0.7 + rnd() * 0.5)), pickOf(w, ["#8a8378", "#7a746b", "#958d80", "#6d675f"]));
  }

  // lighthouses: one on the rocky point, one at the end of the port breakwater
  const lighthouse = (x: number, z: number, y0: number, H: number) => {
    const g = new THREE.Group();
    const white = shared(w, "lhWhite", () => new THREE.MeshStandardMaterial({ color: "#f3f0e8", roughness: 0.6 }));
    const red = shared(w, "lhRed", () => new THREE.MeshStandardMaterial({ color: "#b8322a", roughness: 0.6 }));
    for (let i = 0; i < 5; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(1.1 - (i + 1) * 0.1, 1.1 - i * 0.1, H / 5, 16), i % 2 ? red : white);
      seg.position.y = H / 10 + (i * H) / 5; seg.castShadow = true; g.add(seg);
    }
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 12), new THREE.MeshStandardMaterial({ color: "#222", emissive: "#fff1c4", emissiveIntensity: w.P.lamps ? 8 : 0.2 }));
    lamp.position.y = H + 0.55; g.add(lamp);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.9, 12), red); cap.position.y = H + 1.55; g.add(cap);
    if (w.P.lamps) {
      const pivot = new THREE.Group(); pivot.position.y = H + 0.55; pivot.userData.dynamic = true; g.add(pivot);
      const beam = new THREE.Mesh(new THREE.ConeGeometry(4, 60, 24, 1, true), new THREE.MeshBasicMaterial({ color: "#fff3d0", transparent: true, opacity: mode === "night" ? 0.09 : 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      beam.rotation.z = Math.PI / 2; beam.position.set(-30, 0, 0); pivot.add(beam); pivot.rotation.y = 0.7;
      w.movers.push((_t, dt) => { pivot.rotation.y += dt * 0.6; });
    }
    g.position.set(x, y0, z); scene.add(g);
  };
  { const p = at(ZONES.head[0], R_SHORE(ZONES.head[0]) + 3, 0); lighthouse(p.x, p.z, 0.4, 11); }
  {
    const stone = new THREE.MeshStandardMaterial({ color: "#8f887d", roughness: 0.95 }), geo = new THREE.BoxGeometry(5, 2.2, 5);
    let last = new THREE.Vector3();
    for (let t = 0; t <= 1; t += 0.025) {
      const a = ZONES.port[0] + 0.3 - t * 0.07, p = at(a, R_SHORE(a) - 2 + t * 62, -0.6);
      const b = new THREE.Mesh(geo, stone); b.position.copy(p); b.rotation.y = -a; b.castShadow = b.receiveShadow = true; scene.add(b); last = p;
    }
    lighthouse(last.x, last.z, 0.5, 8);
  }

  // marina: wooden piers with moored yachts and lamps
  {
    const wood = new THREE.MeshStandardMaterial({ color: "#8a7458", roughness: 0.9 });
    const a = c.marina, base = at(a, R_GRASS(a) + 2, 0);
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-dir.z, 0, dir.x), spine = 90;
    for (let p = -2; p <= 2; p++) {
      const start = base.clone().addScaledVector(side, p * 20);
      const piece = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, spine), wood);
      piece.position.copy(start).addScaledVector(dir, spine / 2); piece.position.y = -0.35;
      piece.lookAt(piece.position.clone().add(dir)); piece.receiveShadow = true; scene.add(piece);
      for (let k = 1; k < 8; k++) {
        const cpos = start.clone().addScaledVector(dir, 40 + k * 6.5);
        for (const s of [-1, 1]) {
          if (rnd() < 0.2) continue;
          const pos = cpos.clone().addScaledVector(side, s * 5.2);
          yacht(w, pos.x, pos.z, Math.atan2(dir.x, dir.z) + (rnd() - 0.5) * 0.06 + (s > 0 ? 0 : Math.PI), 7 + rnd() * 5, false);
        }
        if (k % 2) { add(w, "pole", cpos.clone().addScaledVector(side, 1).setY(0.9)); add(w, "lampHead", cpos.clone().addScaledVector(side, 1).setY(2.25)); }
      }
    }
  }
}

/** promenade lamps along the edge of the paved city square */
export function edgeLamps(w: World, plan: TownPlan | null = null) {
  const { ISL } = w;
  if (plan) {
    for (let a = 0; a < Math.PI * 2; ) {
      const r = plan.landEdge(a) + 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (isClear(w, x, z, 2)) { add(w, "pole", new THREE.Vector3(x, 1.45, z)); add(w, "lampHead", new THREE.Vector3(x, 2.8, z)); add(w, "pool", new THREE.Vector3(x, 0.16, z)); }
      a += 11 / r;
    }
    return;
  }
  for (let t = -ISL / 2 + 8; t < ISL / 2 - 8; t += 9) {
    for (const [px, pz] of [[t, -ISL / 2 + 4], [t, ISL / 2 - 4], [-ISL / 2 + 4, t], [ISL / 2 - 4, t]]) {
      add(w, "pole", new THREE.Vector3(px, 1.4, pz)); add(w, "lampHead", new THREE.Vector3(px, 2.75, pz)); add(w, "pool", new THREE.Vector3(px, 0.14, pz));
    }
  }
}

