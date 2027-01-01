// What surfaces are made of, up close: grain, brick courses, stains. One small tiling picture is worked out here
// (nothing to download) and used by walls, roofs, the railway and every other built thing.
import * as THREE from "three";

let made: THREE.DataTexture | null = null;
/** red: plaster and concrete grain; green: brickwork (8 bricks by 16 courses); blue: large stains and rain streaks */
export function surfaceMap() {
  if (made) return made;
  const S = 512, data = new Uint8Array(S * S * 4);
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** smooth noise that repeats after nx by ny cells */
  const noise = (nx: number, ny: number) => {
    const v = Float32Array.from({ length: nx * ny }, rnd), ease = (t: number) => t * t * (3 - 2 * t);
    return (x: number, y: number) => {
      const a = (x / S) * nx, b = (y / S) * ny, i = Math.floor(a), j = Math.floor(b), u = ease(a - i), w = ease(b - j), i1 = (i + 1) % nx, j1 = (j + 1) % ny;
      return (v[j * nx + i] * (1 - u) + v[j * nx + i1] * u) * (1 - w) + (v[j1 * nx + i] * (1 - u) + v[j1 * nx + i1] * u) * w;
    };
  };
  const g = [noise(9, 9), noise(37, 37), noise(128, 128), noise(256, 256)], big = [noise(4, 3), noise(11, 7), noise(40, 5), noise(90, 9)];
  const bricks = Float32Array.from({ length: 9 * 16 }, rnd);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, speck = rnd();
    const grain = g[0](x, y) * 0.26 + g[1](x, y) * 0.26 + g[2](x, y) * 0.2 + g[3](x, y) * 0.16 + speck * 0.12;
    const row = y >> 5, bx = (x + (row & 1) * 32) % S, inX = bx % 64, inY = y % 32, joint = inX < 4 || inY < 4;
    const brick = joint ? 0.86 + speck * 0.1 : 0.3 + bricks[row * 9 + (bx >> 6)] * 0.36 + (grain - 0.5) * 0.35 + (inY > 28 ? 0.08 : 0);
    const stain = big[0](x, y) * 0.34 + big[1](x, y) * 0.26 + big[2](x, y) * 0.24 + big[3](x, y) * 0.16;
    data[i] = grain * 255; data[i + 1] = Math.max(0, Math.min(1, brick)) * 255; data[i + 2] = stain * 255; data[i + 3] = 255;
  }
  made = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  made.wrapS = made.wrapT = THREE.RepeatWrapping;
  made.magFilter = THREE.LinearFilter; made.minFilter = THREE.LinearMipmapLinearFilter;
  made.generateMipmaps = true; made.anisotropy = 4; made.needsUpdate = true;
  return made;
}

/** Roofs: roofing felt on what is flat, clay tiles on what slopes, plain walls and edges weathered. flat, tiles = the photos. */
export function roofing(sh: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }, flat: THREE.Texture, tiles: THREE.Texture) {
  Object.assign(sh.uniforms, { uSurface: { value: surfaceMap() }, uFelt: { value: flat }, uTiles: { value: tiles } });
  sh.vertexShader = "varying vec3 vOnWorld;\nvarying vec3 vOnNormal;\n" + sh.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
  vOnWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vOnNormal = mat3(modelMatrix) * objectNormal;`);
  sh.fragmentShader = "uniform sampler2D uSurface, uFelt, uTiles;\nvarying vec3 vOnWorld;\nvarying vec3 vOnNormal;\n" + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
  {
    vec3 n = normalize(vOnNormal);
    float level = smoothstep(0.93, 0.99, n.y), pitched = smoothstep(0.3, 0.5, n.y) * (1.0 - level);
    vec2 side = abs(n.x) + abs(n.z) > 0.01 ? normalize(vec2(-n.z, n.x)) : vec2(1.0, 0.0);
    float along = dot(vOnWorld.xz, side);
    vec3 tile = texture2D(uTiles, vec2(along, vOnWorld.y / max(0.2, sqrt(max(0.0, 1.0 - n.y * n.y)))) / 3.4).rgb / vec3(0.311, 0.086, 0.027);
    vec3 felt = texture2D(uFelt, vOnWorld.xz / 6.0).rgb / vec3(0.043, 0.038, 0.035);
    float grain = texture2D(uSurface, vOnWorld.xz / 2.7).r, pool = texture2D(uSurface, vOnWorld.zx / 23.0).b, wall = texture2D(uSurface, vec2(along, vOnWorld.y) / 2.3).r;
    // gravel and old puddles on flat roofs
    felt = mix(vec3(1.0), felt, 0.7) * (0.6 + 0.8 * grain) * (0.55 + 0.9 * smoothstep(0.32, 0.6, pool));
    diffuseColor.rgb *= mix(vec3(0.78 + 0.44 * wall), felt, level);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb / (0.78 + 0.44 * wall) * mix(vec3(dot(tile, vec3(0.6, 0.3, 0.1))), tile, 0.35), pitched);
  }`);
}

/** gives a plain coloured material that grain and those stains, measured in world metres. Call it on the shader being compiled. */
export function weather(sh: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }, gravel = false) {
  sh.uniforms.uSurface = { value: surfaceMap() };
  sh.vertexShader = "varying vec3 vOnWorld;\nvarying vec3 vOnNormal;\n" + sh.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
  vOnWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vOnNormal = mat3(modelMatrix) * objectNormal;`);
  sh.fragmentShader = "uniform sampler2D uSurface;\nvarying vec3 vOnWorld;\nvarying vec3 vOnNormal;\n" + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
  {
    vec3 an = abs(vOnNormal);
    vec2 at = an.y > max(an.x, an.z) ? vOnWorld.xz : vec2(an.x > an.z ? vOnWorld.z : vOnWorld.x, vOnWorld.y);
    ${gravel ? "float st = texture2D(uSurface, at / 0.83).r * 0.55 + texture2D(uSurface, at.yx / 2.3).r * 0.45; diffuseColor.rgb *= 0.12 + 1.9 * smoothstep(0.34, 0.68, st);" : ""}
    diffuseColor.rgb *= (0.78 + 0.44 * texture2D(uSurface, at / 2.3).r) * (0.8 + 0.4 * texture2D(uSurface, at / vec2(19.0, 27.0)).b);
  }`);
}
