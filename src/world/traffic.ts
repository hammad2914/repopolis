// Cars and buses. Every car drives round a closed loop at that loop's speed, so cars never run into each other
// and none appears or disappears at the end of a street.
import * as THREE from "three";
import { NOREFLECT_LAYER, pickOf, YUP, type World } from "./context";
import { Crowd, makeKit, type Craft } from "./craft";
import type { Loop } from "./plan";

// what people really drive: mostly white, silver, grey and black
const CAR_COLS = ["#f2f2ef", "#f2f2ef", "#c9ccd1", "#1d1f24", "#1d1f24", "#7d838c", "#9b1d20", "#1f3c6e", "#e8e2d2", "#2f4a3a", "#f2c230"];
const BUS_COLS = ["#f4f1ea", "#c8372d", "#1f5d8c"];
interface Car { L: number; t: number; v: number; kind: Craft; paint: THREE.Color; loop: Loop }

/** a closed line cars follow round and round (round a block, the ring road, up and down an avenue) */
export interface Circuit { loop: Loop; speed: number; perMetre: number }

export function buildTraffic(w: World, circuits: Circuit[]) {
  const { rnd } = w;
  const cars: Car[] = [], share = [0.5, 0.8, 1][w.tier.detail];
  for (const { loop, speed, perMetre } of circuits) {
    const n = Math.max(1, Math.round(loop.length * perMetre * share * (0.45 + 0.55 * w.P.cars) * (0.7 + rnd() * 0.6))), slot = loop.length / n;
    for (let i = 0; i < n; i++) {
      // each car has its own stretch of the loop to start in, so no two start on top of each other
      const t = (i + 0.2 + rnd() * 0.5) * slot, bus = slot > 14 && rnd() < 0.035, pick = bus ? 0 : rnd(), kind: Craft = bus ? "bus" : pick < 0.36 ? "suv" : pick < 0.45 ? "van" : "sedan";
      cars.push({ L: loop.length, t, v: speed, kind, paint: new THREE.Color(kind === "van" && pick < 0.43 ? "#eeeeea" : pickOf(w, bus ? BUS_COLS : CAR_COLS)), loop });
    }
  }
  const count = (k: Craft) => cars.filter((c) => c.kind === k).length, d = w.tier.detail;
  const crowd = new Crowd(w, makeKit(), { sedan: count("sedan"), suv: count("suv"), van: count("van"), bus: count("bus") }, [8, 16, 30][d], [34, 52, 80][d], (m) => m.layers.set(NOREFLECT_LAYER));
  const ground = underCars(w, cars);

  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
  const update = (dt: number) => {
    crowd.begin(w.eye);
    cars.forEach((c, n) => {
      c.t = (c.t + c.v * dt) % c.L;
      const { pts, step } = c.loop, f = c.t / step, i = Math.floor(f) % pts.length, a = pts[i], b = pts[(i + 1) % pts.length], e = pts[(i + 2) % pts.length], k = f - Math.floor(f);
      P.set(a[0] + (b[0] - a[0]) * k, 0.12, a[1] + (b[1] - a[1]) * k);
      // facing eases from this stretch to the next, so cars turn round corners instead of snapping
      Q.setFromAxisAngle(YUP, Math.atan2((b[0] - a[0]) * (1 - k) + (e[0] - b[0]) * k, (b[1] - a[1]) * (1 - k) + (e[1] - b[1]) * k));
      M.compose(P, Q, ONE); crowd.put(c.kind, P, M, c.paint); ground.setMatrixAt(n, M);
    });
    crowd.end(); ground.instanceMatrix.needsUpdate = true;
  };
  update(0);
  w.movers.push((_t, dt) => update(dt));
  return { cars: cars.length };
}

/**
 * What a car does to the road: its own shadow, the darkness right underneath, and the light of its lamps in the dark.
 * The city's shadows are drawn once and kept, so moving things work out theirs here: the sun's line from each spot on
 * the road either passes through the car's box or it does not.
 */
function underCars(w: World, cars: Car[]) {
  const SIZE: Partial<Record<Craft, [number, number, number]>> = { sedan: [0.3, 0.8, 0.44], suv: [0.32, 0.82, 0.56], van: [0.35, 0.98, 0.76], bus: [0.44, 2.2, 1.02] };
  const night = w.P.lamps > 0, ahead = night ? 6.5 : 0, side = 2.4, g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
  { const p = g.attributes.position; for (let i = 0; i < 4; i++) p.setXYZ(i, p.getX(i) * 2 * side, 0.02, p.getZ(i) > 0 ? 3.4 + ahead : -3.9); }
  const m = new THREE.ShaderMaterial({
    // pulled further forward than the white paint on the road (-2), or the two fight over which is on top
    lights: true, fog: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uSun: { value: w.keyDir.clone() }, uDeep: { value: w.mode === "day" ? 0.66 : w.mode === "evening" ? 0.5 : 0.15 }, uBeam: { value: new THREE.Color("#ffe9c4").multiplyScalar(w.mode === "night" ? 0.3 : w.mode === "evening" ? 0.16 : 0) } },
    vertexShader: /* glsl */ `attribute vec3 aSize; varying vec3 vSize, vSun; varying vec2 vAt; uniform vec3 uSun;
      #include <common>
      #include <fog_pars_vertex>
      #include <shadowmap_pars_vertex>
      void main() {
        vSize = aSize; vAt = position.xz; mat3 turn = mat3(instanceMatrix); vSun = uSun * turn;
        vec3 objectNormal = vec3(0.0, 1.0, 0.0), transformedNormal = normalize(normalMatrix * objectNormal);
        vec4 worldPosition = modelMatrix * instanceMatrix * vec4(position, 1.0), mvPosition = viewMatrix * worldPosition; gl_Position = projectionMatrix * mvPosition;
        #include <shadowmap_vertex>
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `varying vec3 vSize, vSun; varying vec2 vAt; uniform float uDeep; uniform vec3 uBeam;
      #include <common>
      #include <packing>
      #include <fog_pars_fragment>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      void main() {
        vec2 dir = vSun.xz / max(0.15, vSun.y); dir += sign(dir) * 1e-4;
        vec2 a = (-vSize.xy - vAt) / dir, b = (vSize.xy - vAt) / dir, lo = min(a, b), hi = max(a, b); // the way towards the sun, as height gained
        float through = min(min(hi.x, hi.y), vSize.z) - max(max(lo.x, lo.y), 0.0), shade = smoothstep(0.0, 0.16, through) * uDeep;
        #if NUM_DIR_LIGHT_SHADOWS > 0
          shade *= getShadowMask();
        #endif
        vec2 q = abs(vAt) - vSize.xy + 0.08; float gap = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), under = 0.72 * (1.0 - smoothstep(-0.16, 0.24, gap));
        float dark = 1.0 - (1.0 - shade) * (1.0 - under);
        float z = vAt.y - vSize.y, far = z / 6.0, spread = 0.3 + z * 0.2;
        float beam = z > 0.0 ? exp(-pow(abs(vAt.x) / spread, 2.2)) * smoothstep(0.0, 0.7, z) * pow(max(0.0, 1.0 - far), 1.6) : 0.0, back = z < 0.0 ? exp(-dot(vec2(vAt.x * 1.6, vAt.y + vSize.y + 0.3), vec2(vAt.x * 1.6, vAt.y + vSize.y + 0.3)) * 3.5) : 0.0;
        vec3 light = uBeam * beam + uBeam.r * vec3(0.3, 0.016, 0.01) * back; if (dark < 0.01 && beam + back < 0.01) discard;
        float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        gl_FragColor = vec4(light * (1.0 - fogFactor), dark * (1.0 - fogFactor));
      }`,
  });
  g.setAttribute("aSize", new THREE.InstancedBufferAttribute(Float32Array.from(cars.flatMap((c) => SIZE[c.kind]!)), 3));
  const im = new THREE.InstancedMesh(g, m, Math.max(1, cars.length)); im.count = cars.length; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.receiveShadow = true; im.userData.dynamic = true; im.name = "under cars"; im.layers.set(NOREFLECT_LAYER); w.scene.add(im);
  return im;
}
