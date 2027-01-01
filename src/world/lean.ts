// The light of the lowest quality level. three.js works out every pixel with film-grade formulas: five shadow samples, two
// looks into a blurred sky photo, a table of reflections. Old graphics cards spend most of each frame on that. Here the same
// sun, sky and shadows are kept and the rest is left out: one shadow sample, the sky's light as nine numbers, and mirrored
// sky only on glass and polished things. Measured on an NVIDIA NVS 310.
import * as THREE from "three";
import type { World } from "./context";

/** the light a surface gets from the whole sky, for every direction it may face, as nine colours (spherical harmonics) */
export function skyLight(w: World, pixels: Float32Array, W: number, H: number, rotY: number): THREE.Vector3[] {
  const c = Array.from({ length: 9 }, () => new THREE.Vector3()), step = Math.max(1, Math.round(W / 256)), cos = Math.cos(-rotY), sin = Math.sin(-rotY); let all = 0;
  for (let y = step >> 1; y < H; y += step) {
    const lat = (0.5 - (y + 0.5) / H) * Math.PI, flat = Math.cos(lat), Y = Math.sin(lat);
    for (let x = step >> 1; x < W; x += step) {
      const lon = ((x + 0.5) / W - 0.5) * Math.PI * 2, sx = Math.cos(lon) * flat, sz = Math.sin(lon) * flat, X = cos * sx + sin * sz, Z = -sin * sx + cos * sz, i = (y * W + x) * 4; all += flat;
      // each term with its weight already in it: 1, 2/3 and 1/4 are how much a matt surface keeps of each
      [1, 2 * X, 2 * Y, 2 * Z, 3.75 * X * Y, 3.75 * Y * Z, 0.3125 * (3 * Y * Y - 1), 3.75 * X * Z, 0.9375 * (X * X - Z * Z)].forEach((k, j) => { c[j].x += pixels[i] * k * flat; c[j].y += pixels[i + 1] * k * flat; c[j].z += pixels[i + 2] * k * flat; });
    }
  }
  for (const v of c) v.multiplyScalar(w.P.env / all);
  if (w.P.fill) { // the soft light from above and below, in the same terms
    const [up, down, k] = w.P.fill, a = new THREE.Color(up), b = new THREE.Color(down), m = k / Math.PI / 2;
    c[0].add(new THREE.Vector3(a.r + b.r, a.g + b.g, a.b + b.b).multiplyScalar(m)); c[2].add(new THREE.Vector3(a.r - b.r, a.g - b.g, a.b - b.b).multiplyScalar(m));
  }
  return c;
}

const LIGHT = /* glsl */ `
  vec3 facesW = (vec4(normal, 0.0) * viewMatrix).xyz, toSun = directionalLights[0].direction;
  float lit = clamp(dot(normal, toSun), 0.0, 1.0);
  #ifdef USE_SHADOWMAP
    if (receiveShadow && lit > 0.0) {
      vec3 spot = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w; spot.z += directionalLightShadows[0].shadowBias;
      if (spot.z <= 1.0 && all(greaterThanEqual(spot.xy, vec2(0.0))) && all(lessThanEqual(spot.xy, vec2(1.0)))) lit *= texture(directionalShadowMap[0], spot);
    }
  #endif
  vec3 sunny = directionalLights[0].color * lit, sky = uAmb[0] + uAmb[1] * facesW.x + uAmb[2] * facesW.y + uAmb[3] * facesW.z + uAmb[4] * (facesW.x * facesW.y) + uAmb[5] * (facesW.y * facesW.z) + uAmb[6] * (3.0 * facesW.y * facesW.y - 1.0) + uAmb[7] * (facesW.x * facesW.z) + uAmb[8] * (facesW.x * facesW.x - facesW.z * facesW.z);
  sky = max(sky, vec3(0.0));
  vec3 matt = diffuseColor.rgb * (1.0 - metalnessFactor), shine = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);
  reflectedLight.directDiffuse += sunny * matt * (0.96 * RECIPROCAL_PI);
  reflectedLight.indirectDiffuse += sky * matt * 0.95;
  #ifdef SHINY
  if (roughnessFactor < 0.5) { // glass, paint and water mirror the sky and the sun
    vec3 toEye = normalize(vViewPosition), R = (vec4(reflect(-toEye, normal), 0.0) * viewMatrix).xyz, half1 = normalize(toEye + toSun);
    float edge = 1.0 - clamp(dot(normal, toEye), 0.0, 1.0), tight = min(2.0 / pow(max(roughnessFactor, 0.12), 4.0), 600.0);
    vec3 above = mix(uLow, uHigh, sqrt(clamp(R.y, 0.0, 1.0))), mirrored = mix(mix(uLow * 0.35, above, smoothstep(-0.12, 0.1, R.y)), sky, roughnessFactor * 1.4);
    vec3 keeps = shine + (1.0 - shine) * (1.0 - roughnessFactor) * edge * edge * edge * edge * edge;
    reflectedLight.indirectSpecular += mirrored * keeps;
    reflectedLight.directSpecular += sunny * keeps * (tight + 2.0) * 0.04 * pow(clamp(dot(normal, half1), 0.0, 1.0), tight);
  } else
  #endif
  reflectedLight.indirectSpecular += sky * shine * 0.9;
`;

/** gives everything lit in the city this light. Call it last, before anything is drawn. */
export function makeLean(w: World) {
  const scale = w.P.env / w.P.bg, uniforms = { uAmb: { value: w.sky.light! }, uLow: { value: w.sky.horizon.clone().multiplyScalar(scale) }, uHigh: { value: w.sky.zenith.clone().multiplyScalar(scale) } };
  const seen = new Set<THREE.Material>();
  w.scene.traverse((o) => {
    for (const m of [(o as THREE.Mesh).material || []].flat()) {
      if (seen.has(m) || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
      seen.add(m);
      const own = m.onBeforeCompile, key = m.customProgramCacheKey.call(m);
      // asked once per material, not once per pixel: the question alone costs an old card 4 ms a frame
      const shiny = m.userData.shiny ?? (m as THREE.MeshStandardMaterial).roughness < 0.5;
      m.onBeforeCompile = (sh, r) => {
        own.call(m, sh, r); Object.assign(sh.uniforms, uniforms);
        sh.fragmentShader = (shiny ? "#define SHINY\n" : "") + "uniform vec3 uAmb[9]; uniform vec3 uLow, uHigh;\n" + sh.fragmentShader
          .replace("#include <lights_physical_fragment>", "").replace("#include <lights_fragment_begin>", LIGHT).replace("#include <lights_fragment_maps>", "").replace("#include <lights_fragment_end>", "");
      };
      m.customProgramCacheKey = () => `lean${shiny ? " shiny" : ""} ${key}`; m.needsUpdate = true;
    }
  });
}
