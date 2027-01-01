// The sea: wind waves at three sizes, water that clears towards the beach, waves that break and run up the sand.
// All three quality levels share this; the strongest also mirrors the city in the water.
import * as THREE from "three";
import { Water } from "three/addons/objects/Water.js";
import { ORDER, type World } from "./context";
import type { Coast } from "./island";

/**
 * A square of open sea that repeats: red and green = slope, blue = height, alpha = where foam clings.
 * Worked out from a wind-sea spectrum (waves of every length from the whole square down to 3 points, most of them
 * running with the wind) with an inverse Fourier transform, the way films make oceans.
 */
let made: THREE.DataTexture | null = null;
function waveMap() {
  if (made) return made;
  const S = 256, re = new Float32Array(S * S), im = new Float32Array(S * S);
  let seed = 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.28318 * rnd());
  const spectrum = (low: number, high: number, fall: number, wind: number) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const kx = x < S / 2 ? x : x - S, ky = y < S / 2 ? y : y - S, k = Math.hypot(kx, ky), i = y * S + x; re[i] = im[i] = 0;
      if (k < low || k > high) continue;
      const along = Math.cos(Math.atan2(ky, kx) - 0.6), a = Math.pow(k, -fall) * (1 - wind + wind * along * along) * Math.exp(-((k / high) ** 4));
      re[i] = gauss() * a; im[i] = gauss() * a;
    }
    const n = S, line = (at: number, step: number) => { // one row or column, in place
      for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const a = at + i * step, b = at + j * step; [re[a], re[b]] = [re[b], re[a]]; [im[a], im[b]] = [im[b], im[a]]; } }
      for (let len = 2; len <= n; len <<= 1) { const ang = (2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = at + (i + k) * step, b = a + (len / 2) * step, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; const c = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = c; } } }
    };
    for (let y = 0; y < S; y++) line(y * S, 1); for (let x = 0; x < S; x++) line(x, S);
    let sum = 0; for (let i = 0; i < S * S; i++) sum += re[i] * re[i]; const k = 1 / Math.sqrt(sum / (S * S)); return Float32Array.from(re, (v) => v * k);
  };
  const h = spectrum(3, 100, 1.72, 0.62).map((v) => v + 0.3 * v * v * (v > 0 ? 1 : 0.4)), // crests are sharp, troughs are wide
     web = spectrum(7, 60, 1.25, 0), data = new Uint8Array(S * S * 4), at = (x: number, y: number) => h[((y + S) % S) * S + ((x + S) % S)], byte = (v: number) => Math.max(0, Math.min(255, v));
  let sl = 0; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) sl += (at(x + 1, y) - at(x - 1, y)) ** 2 + (at(x, y + 1) - at(x, y - 1)) ** 2; const g = 1 / Math.sqrt(sl / (S * S));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    data[i] = byte(127.5 + (at(x + 1, y) - at(x - 1, y)) * g * 52); data[i + 1] = byte(127.5 + (at(x, y + 1) - at(x, y - 1)) * g * 52); data[i + 2] = byte(127.5 + at(x, y) * 42);
    data[i + 3] = byte(255 * (1 - Math.min(1, Math.abs(web[y * S + x]) * 0.85))); // foam gathers in a net of thin lines
  }
  made = new THREE.DataTexture(data, S, S, THREE.RGBAFormat); made.wrapS = made.wrapT = THREE.RepeatWrapping; made.magFilter = THREE.LinearFilter; made.minFilter = THREE.LinearMipmapLinearFilter; made.generateMipmaps = true; made.anisotropy = 8; made.needsUpdate = true;
  return made;
}

/** how far out the beach ends in every direction, how hard the waves break there, and how the shore slants */
const MIDDLE = 300;
function shoreMap(c: Coast) {
  const N = 1024, d = new Uint16Array(N * 4), h = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * Math.PI * 2, r = c.R_SHORE(a), lean = (c.R_SHORE(a + 0.004) - c.R_SHORE(a - 0.004)) / 0.008 / r;
    d[i * 4] = h(r - MIDDLE); d[i * 4 + 1] = h(Math.min(1, 0.22 + c.zw(a, "busy") + c.zw(a, "quiet") + c.zw(a, "calm") * 0.7 + c.zw(a, "wild") * 0.9)); d[i * 4 + 2] = h(1 / Math.hypot(1, lean)); d[i * 4 + 3] = h(1);
  }
  const t = new THREE.DataTexture(d, N, 1, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const COMMON = /* glsl */ `
  uniform float uTime; uniform sampler2D uWaves, uShore;
  uniform vec3 uBody, uSand, uFoam;
  /** x: how far from the shore (out to sea is positive), y: how hard waves break here, z: position along the shore */
  vec3 shoreAt(vec2 p) {
    float a = atan(p.y, p.x), r = length(p); vec4 s = texture2D(uShore, vec2(a / 6.2831853, 0.5));
    return vec3((r - s.r - ${MIDDLE}.0) * s.b, s.g, a * (s.r + ${MIDDLE}.0));
  }
  /** the slope of the sea: long waves, wind waves, ripples. Each leaves the picture once it is finer than a pixel */
  vec2 slopeAt(vec2 p, float dist, out float lost) {
    vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * p;
    vec2 a = texture2D(uWaves, p / 170.0 + uTime * vec2(0.0105, 0.0072)).xy - 0.5, b = texture2D(uWaves, q / 47.0 - uTime * vec2(-0.021, 0.013)).xy - 0.5, c = texture2D(uWaves, p.yx / 13.0 + uTime * vec2(0.041, -0.05)).xy - 0.5;
    float gusts = 0.55 + 0.9 * texture2D(uWaves, p / 1150.0 + uTime * 0.0006).b, kb = 1.0 - smoothstep(260.0, 1500.0, dist), kc = 1.0 - smoothstep(50.0, 330.0, dist), ka = 1.0 - 0.8 * smoothstep(900.0, 5000.0, dist);
    lost = clamp((1.0 - ka * 0.45 - kb * 0.35 - kc * 0.2) * gusts, 0.0, 1.0);
    return (a * 0.4 * ka + (b * mat2(0.8, 0.6, -0.6, 0.8)) * 0.34 * kb + c * 0.3 * kc) * gusts;
  }
  /** breaking waves. In: shoreAt. Out: x = foam, y = the dark face in front of a crest, z = how much the water rises */
  vec3 surfAt(vec3 s, vec2 p) {
    vec2 gx = dFdx(p), gy = dFdy(p); if (s.x < -9.0 || s.x > 46.0) return vec3(0.0); // asked for here: the picture is read at a different place for each wave, and would blur where one ends
    float wander = textureLod(uWaves, vec2(s.z / 520.0, uTime * 0.0035), 4.0).b - 0.5, phase = s.x / 8.5 + uTime * 0.17 + wander * 3.0, id = floor(phase), f = fract(phase);
    // no wave breaks along its whole length, and the small ones only break close in
    float stretch = textureLod(uWaves, vec2(s.z / 330.0 + id * 0.37, id * 0.71), 2.0).b, size = 0.5 + 0.5 * sin(id * 2.4), out1 = 9.0 + 17.0 * size * s.y;
    float breaks = smoothstep(0.34, 0.6, stretch + (1.0 - s.x / out1) * 0.45) * smoothstep(out1 + 7.0, out1 - 3.0, s.x) * s.y;
    vec2 n = vec2(textureGrad(uWaves, p / 11.0 + id * 0.3, gx / 11.0, gy / 11.0).a, textureGrad(uWaves, p / 4.1 + vec2(id * 0.7, uTime * 0.02), gx / 4.1, gy / 4.1).a);
    float net = n.x * 0.62 + n.y * 0.38, edge = f + (n.x - 0.5) * 0.06;
    float roll = smoothstep(0.0, 0.025, edge) * (1.0 - smoothstep(0.07, 0.2, edge)), trail = exp(-f * 3.4) * smoothstep(0.02, 0.1, f);
    float foam = roll * smoothstep(0.25, 0.55, net + 0.22) + trail * smoothstep(0.62 + f * 0.25, 0.86 + f * 0.2, net + 0.1);
    float face = smoothstep(0.7, 0.97, f) * (1.0 - smoothstep(0.985, 1.0, f)) * smoothstep(40.0, 14.0, s.x) * (0.3 + 0.7 * s.y);
    return vec3(clamp(foam * breaks, 0.0, 1.0), face, face - roll * 0.5);
  }
  /** the colour of the water itself: clear over the sand, deep further out */
  vec3 bodyAt(vec3 s, vec2 p, float face) {
    float deep = max(0.0, s.x + 3.0), patches = texture2D(uWaves, p / 260.0 + 0.3).b - 0.5;
    vec3 clear = exp(-vec3(0.17, 0.034, 0.03) * deep * (1.0 + patches * 0.9) - face * vec3(0.5, 0.12, 0.16));
    return uBody * (1.0 - clear * vec3(0.6, 0.35, 0.3)) + uSand * clear;
  }`;

function uniformsOf(w: World, c: Coast) {
  { const t = waveMap(), slant = w.tier.detail === 0 ? 1 : 8; if (t.anisotropy !== slant) { t.anisotropy = slant; t.dispose(); t.needsUpdate = true; } }
  const day = w.mode === "day", night = w.mode === "night", key = new THREE.Color(w.P.keyCol), lit = day ? 1 : night ? 0.035 : 0.4;
  return {
    uTime: { value: 4 }, uWaves: { value: waveMap() }, uShore: { value: shoreMap(c) },
    uBody: { value: day ? new THREE.Color(0.006, 0.105, 0.19) : new THREE.Color(w.P.water).multiplyScalar(night ? 0.5 : 0.75) },
    uSand: { value: new THREE.Color(0.5, 0.47, 0.34).multiplyScalar(lit).multiply(day ? new THREE.Color(1, 1, 1) : key) },
    uFoam: { value: new THREE.Color(0.94, 0.97, 1).multiplyScalar(lit * (day ? 1.05 : 1.7)).lerp(key.clone().multiplyScalar(lit * (day ? 1 : 1.7)), day ? 0.1 : 0.5) },
  };
}

/**
 * The sea's surface: a disc made of rings that are small near the island and grow towards the horizon.
 * It used to be one sheet of two 60 km triangles. Weak graphics cards work out depth and position across such a
 * huge triangle imprecisely, and differently on every frame as the camera turns: the water and the waterline
 * jumped about. Measured on an NVIDIA NVS 310: with the sheet, up to 10% of the picture changed from one frame to
 * the next; with this disc, nothing visible does. (It lies flat in X/Y like a PlaneGeometry and is turned over by the caller.)
 */
function surface() {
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

/** the sea without a mirror: it reflects the sky's two colours (horizon and overhead) and the sun */
function plainSea(w: World, own: ReturnType<typeof uniformsOf>) {
  const fog = w.scene.fog as THREE.FogExp2, night = w.mode === "night";
  return new THREE.Mesh(surface(), new THREE.ShaderMaterial({
    uniforms: {
      ...own, uHorizon: { value: w.sky.horizon.clone() }, uZenith: { value: w.sky.zenith.clone() },
      uSun: { value: w.sunDir.clone() }, uSunCol: { value: new THREE.Color(w.P.keyCol).multiplyScalar(night ? 0.5 : w.mode === "evening" ? 2.4 : 1.6) },
      uFog: { value: fog.color.clone() }, uFogDensity: { value: fog.density },
    },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() { vec4 p = modelMatrix * vec4(position, 1.0); vPos = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: COMMON + /* glsl */ `
      uniform vec3 uHorizon, uZenith, uSun, uSunCol, uFog; uniform float uFogDensity;
      varying vec3 vPos;
      void main() {
        vec3 toEye = cameraPosition - vPos; float dist = length(toEye), lost; vec3 v = toEye / dist;
        vec2 tilt = slopeAt(vPos.xz, dist, lost); vec3 s = shoreAt(vPos.xz), surf = surfAt(s, vPos.xz);
        vec2 out1 = normalize(vPos.xz); tilt = tilt * mix(1.0, 0.55, smoothstep(14.0, -2.0, s.x)) + out1 * surf.z * 0.3;
        vec3 n = normalize(vec3(-tilt.x, 1.0, -tilt.y));
        // where waves are finer than a pixel, what is left of them is that the sea looks up more than a flat one
        float facing = clamp(dot(n, v) + lost * 0.11, 0.0, 1.0), fres = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
        vec3 r = reflect(-v, n); r.y = abs(r.y) + lost * 0.16;
        vec3 sky = mix(uHorizon, uZenith, pow(clamp(r.y, 0.0, 1.0), 0.5));
        vec3 body = bodyAt(s, vPos.xz, surf.y) * (0.82 + 0.9 * max(0.0, dot(tilt, normalize(v.xz + 1e-4))) + 0.18 * n.y);
        float tight = mix(420.0, 70.0, lost), glint = pow(max(dot(normalize(r), uSun), 0.0), tight) * tight / 420.0;
        vec3 col = mix(body, sky, fres) + uSunCol * glint * 1.6;
        col = mix(col, uFoam, surf.x * 0.92);
        float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        gl_FragColor = vec4(mix(col, uFog, f), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

/** the sea that mirrors the city (strong graphics cards): the same waves, colours and surf over a real reflection */
function mirrorSea(w: World, own: ReturnType<typeof uniformsOf>) {
  const water = new Water(surface(), { textureWidth: 1024, textureHeight: 1024, waterNormals: waveMap(), sunDirection: w.sunDir.clone(), sunColor: new THREE.Color(w.P.keyCol), waterColor: new THREE.Color(w.P.water), distortionScale: 1, fog: true });
  const m = water.material; Object.assign(m.uniforms, own);
  const swap = (from: string, to: string) => { if (!m.fragmentShader.includes(from)) console.warn("The mirrored sea has changed:", from.slice(0, 40)); m.fragmentShader = m.fragmentShader.replace(from, to); };
  swap("uniform sampler2D mirrorSampler;", "uniform sampler2D mirrorSampler;\n" + COMMON);
  swap("vec4 noise = getNoise( worldPosition.xz * size );", "vec2 here = worldPosition.xz; float lost; vec3 shore = shoreAt(here), surf = surfAt(shore, here); vec2 tilt = slopeAt(here, length(eye - worldPosition.xyz), lost); tilt = tilt * mix(1.0, 0.55, smoothstep(14.0, -2.0, shore.x)) + normalize(here) * surf.z * 0.3;");
  swap("normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) )", "normalize( vec3( -tilt.x, 1.0, -tilt.y ) )");
  swap("sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );", "sunLight( surfaceNormal, eyeDirection, mix( 420.0, 70.0, lost ), mix( 3.0, 0.6, lost ), 0.5, diffuseLight, specularLight );");
  // a wave shifts what is mirrored sideways a little and up and down a lot: reflections stretch towards the viewer
  swap("vec2 distortion = surfaceNormal.xz * ( 0.001 + 1.0 / distance ) * distortionScale;", "vec2 distortion = vec2( dot( surfaceNormal.xz, normalize( vec2( eyeDirection.z, -eyeDirection.x ) ) ) * 0.04, abs( dot( surfaceNormal.xz, normalize( eyeDirection.xz ) ) ) * 0.11 ) * ( 0.25 + 30.0 / ( distance + 40.0 ) );");
  swap("float theta = max( dot( eyeDirection, surfaceNormal ), 0.0 );", "float theta = clamp( dot( eyeDirection, surfaceNormal ) + lost * 0.11, 0.0, 1.0 );");
  swap("vec3 scatter = max( 0.0, dot( surfaceNormal, eyeDirection ) ) * waterColor;", "vec3 body = bodyAt( shore, here, surf.y ) * ( 1.0 + 0.9 * max( 0.0, dot( tilt, normalize( eyeDirection.xz ) ) ) );");
  swap("vec3 albedo = mix( ( sunColor * diffuseLight * 0.3 + scatter ) * getShadowMask(), reflectionSample + specularLight, reflectance );", "vec3 albedo = mix( body * ( 0.55 + 0.45 * getShadowMask() ), reflectionSample, reflectance ) + specularLight * 0.5; albedo = mix( albedo, uFoam, surf.x * 0.92 );");
  return water;
}

/** the last of each wave: a thin sheet that runs up the sand, leaves a line of foam and a dark wet strip, and slides back */
function runUp(w: World, c: Coast, own: ReturnType<typeof uniformsOf>) {
  const N = w.tier.detail === 0 ? 420 : 720, STEPS = [-10, -7.5, -5, -3, -1.5, 0.5, 3], pos: number[] = [], where: number[] = [], idx: number[] = [], n = STEPS.length;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2, g = c.R_GRASS(a), s = c.R_SHORE(a), hard = Math.min(1, 0.22 + c.zw(a, "busy") + c.zw(a, "quiet") + c.zw(a, "calm") * 0.7 + c.zw(a, "wild") * 0.9);
    for (const d of STEPS) { const r = Math.max(g + 0.5, s + d), t = Math.min(1, (r - g) / (s - g)); pos.push(Math.cos(a) * r, Math.max(-0.8, 0.04 - Math.pow(t, 1.6) * 0.95) + 0.05, Math.sin(a) * r); where.push(d, hard, a * s); }
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < n - 1; k++) { const p = i * n + k, q = p + n; idx.push(p, q, p + 1, q, q + 1, p + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aShore", new THREE.Float32BufferAttribute(where, 3)); g.setIndex(idx);
  const fog = w.scene.fog as THREE.FogExp2;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uTime: own.uTime, uWaves: own.uWaves, uFoam: own.uFoam, uSheen: { value: w.sky.horizon.clone() }, uFog: { value: fog.color.clone() }, uFogDensity: { value: fog.density } },
    vertexShader: /* glsl */ `attribute vec3 aShore; varying vec3 vShore, vPos;
      void main() { vShore = aShore; vec4 p = modelMatrix * vec4(position, 1.0); vPos = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: /* glsl */ `uniform float uTime, uFogDensity; uniform sampler2D uWaves; uniform vec3 uFoam, uSheen, uFog; varying vec3 vShore, vPos;
      void main() {
        float d = vShore.x, hard = vShore.y, along = vShore.z;
        float a = texture2D(uWaves, vec2(along / 95.0, uTime * 0.004), 3.0).b - 0.5, b = texture2D(uWaves, vec2(along / 27.0, 0.37 + uTime * 0.006), 3.0).b - 0.5;
        float beat = uTime * 1.07 + a * 9.0, up = pow(0.5 + 0.5 * sin(beat), 0.8), back = step(0.0, -cos(beat)); // the same rhythm as the breakers
        float reach = -3.0 - (0.5 + 4.2 * up) * hard + b * 1.5, most = -3.0 - 5.2 * hard + a * 2.0 + b * 1.2;
        float film = smoothstep(reach - 0.05, reach + 0.25, d), wet = smoothstep(most - 1.2, most + 0.6, d);
        float net = texture2D(uWaves, vPos.xz / 5.3).a * 0.6 + texture2D(uWaves, vPos.xz / 1.9 + 0.4).a * 0.4;
        float rim = film * (1.0 - smoothstep(reach + 0.35, reach + 0.9 + net, d)), lace = film * smoothstep(0.7, 0.9, net + 0.12 - back * 0.1) * smoothstep(3.0, -1.0, d) * 0.75;
        float foam = clamp(rim * (0.95 - 0.5 * back) * smoothstep(0.3, 0.62, net + 0.14) + lace, 0.0, 1.0) * (0.35 + 0.65 * hard) * (1.0 - smoothstep(-0.5, 2.5, d));
        vec3 toEye = normalize(cameraPosition - vPos); float gloss = pow(1.0 - max(0.0, toEye.y), 4.0);
        float dark = wet * 0.34 * (1.0 - smoothstep(-2.0, 1.0, d)), sheen = max(film * 0.5, wet * 0.35) * (0.08 + gloss * 0.8) * (1.0 - smoothstep(-2.5, 0.5, d));
        // dark wet sand, then the sky in it, then foam on top: written as one layer
        float alpha = 1.0 - (1.0 - dark) * (1.0 - sheen) * (1.0 - foam); if (alpha < 0.01) discard;
        vec3 col = (uSheen * sheen * (1.0 - foam) + uFoam * foam) / alpha; float dist = distance(cameraPosition, vPos);
        gl_FragColor = vec4(mix(col, uFog, 1.0 - exp(-uFogDensity * uFogDensity * dist * dist)), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.userData.dynamic = true; m.renderOrder = ORDER.sea; m.name = "run-up"; w.scene.add(m);
}

export function buildSea(w: World, c: Coast) {
  const own = uniformsOf(w, c), sea = w.tier.mirror ? mirrorSea(w, own) : plainSea(w, own);
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.8;
  sea.userData.dynamic = true; sea.renderOrder = ORDER.sea; sea.name = "sea";
  w.scene.add(sea);
  runUp(w, c, own);
  w.movers.push((t) => { own.uTime.value = 4 + t; });
}
