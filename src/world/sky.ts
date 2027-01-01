// Real sky photos (Poly Haven HDRIs, CC0) light the scene and fill the background.
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { skyLight } from "./lean";
import { DETAIL_LAYER, NOREFLECT_LAYER, ORDER, type World } from "./context";

const cache = new Map<string, Promise<THREE.DataTexture>>();

/** Loads a sky photo once and caps its sun so bloom doesn't wash out the frame (the directional light carries the sunlight). */
function loadSky(name: string, cap: number) {
  const key = `${name}@${cap}`;
  if (!cache.has(key)) cache.set(key, new HDRLoader().setDataType(THREE.FloatType).loadAsync(`${import.meta.env.BASE_URL}assets/${name}.hdr`).then((hdr) => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const { width: HW, height: HH, data: HD } = hdr.image as { width: number; height: number; data: Float32Array };
    // find the sun (or moon) first: the brightest pixel above the horizon
    let best = -1, bx = 0, by = 0;
    for (let y = 0; y < HH / 2; y++) for (let x = 0; x < HW; x += 2) {
      const i = (y * HW + x) * 4, l = HD[i] * 0.2126 + HD[i + 1] * 0.7152 + HD[i + 2] * 0.0722;
      if (l > best) { best = l; bx = x; by = y; }
    }
    for (let i = 0; i < HD.length; i += 4) {
      const m = Math.max(HD[i], HD[i + 1], HD[i + 2]);
      if (m > cap) { const k = cap / m; HD[i] *= k; HD[i + 1] *= k; HD[i + 2] *= k; }
    }
    hdr.userData.sunPx = [bx, by];
    // the numbers stay for reading the sun and the horizon; the graphics card gets a half-float copy, which old cards sample much faster
    hdr.userData.pixels = HD;
    const half = new Uint16Array(HD.length);
    for (let i = 0; i < HD.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.min(HD[i], 60000));
    (hdr.image as { data: unknown }).data = half;
    hdr.type = THREE.HalfFloatType;
    hdr.needsUpdate = true;
    return hdr;
  }));
  return cache.get(key)!;
}

export const toDir = (el: number, az: number) => new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - el), THREE.MathUtils.degToRad(az));

export async function buildSky(w: World) {
  const { P, scene } = w;
  // phones get the 1k version of the sky photo (about a quarter of the download)
  const hdr = await loadSky(w.tier.detail < 2 ? `${P.hdr}_1k` : P.hdr, P.cap);
  const { width: HW, height: HH } = hdr.image as { width: number; height: number }, HD = hdr.userData.pixels as Float32Array;
  const [bx, by] = hdr.userData.sunPx as [number, number];
  const lonOf = (px: number) => (px / HW - 0.5) * Math.PI * 2; // three's equirect: angle = atan2(z, x)
  const latOf = (py: number) => (0.5 - py / HH) * Math.PI;    // row 0 = top of sky
  const srcSun = new THREE.Vector3(Math.cos(lonOf(bx)) * Math.cos(latOf(by)), Math.sin(latOf(by)), Math.sin(lonOf(bx)) * Math.cos(latOf(by)));
  // rotate the sky so the sun sits where we want it relative to the opening camera view
  const view = new THREE.Vector3().subVectors(w.LOOK, w.camPos).setY(0).normalize();
  const wantAng = Math.atan2(view.z, view.x) + THREE.MathUtils.degToRad(P.sunAz);
  const rotY = -(wantAng - Math.atan2(srcSun.z, srcSun.x));
  if (w.tier.detail > 0) scene.environment = hdr; // the lowest level has its own, lighter way to light from the sky
  scene.environmentRotation.set(0, rotY, 0);
  scene.environmentIntensity = P.env;
  const haze = new THREE.Color(); // filled in below, once the colour of the horizon is known
  // The sky photo is shown on a dome that is drawn last, so only the pixels where sky is really visible are shaded
  // (the built-in background paints the whole screen first, even when the city covers all of it).
  if (!P.moon) {
    const paint = new THREE.MeshBasicMaterial({ map: hdr, color: new THREE.Color(P.bg, P.bg, P.bg), side: THREE.DoubleSide, fog: false, depthWrite: false });
    // with a haze colour of its own the far sea would end in a hard line against the photo, so the sky fades into the haze near the horizon
    if (P.haze) {
      paint.onBeforeCompile = (sh) => {
        sh.uniforms.uHaze = { value: haze };
        sh.uniforms.uMelt = { value: P.melt || 0.3 };
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vUp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvUp = position.y / 40000.0;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vUp; uniform vec3 uHaze; uniform float uMelt;").replace("#include <opaque_fragment>", "outgoingLight = mix(uHaze, outgoingLight, smoothstep(0.0, uMelt, vUp));\n#include <opaque_fragment>");
      };
    }
    const dome = new THREE.Mesh(new THREE.SphereGeometry(40000, 48, 24), paint);
    dome.scale.x = -1; dome.rotation.y = Math.PI - rotY; // lines the photo up with the light it gives
    dome.renderOrder = ORDER.sky; dome.frustumCulled = false; dome.userData.dynamic = true; dome.name = "sky";
    scene.add(dome);
  }
  const sunDir = srcSun.clone().applyEuler(new THREE.Euler(0, -rotY, 0)).normalize();
  if (P.moon) sunDir.copy(toDir(8.5, 232)); // the moon, low and in view
  if (sunDir.y < 0.12) sunDir.y = 0.12;     // keep shadows sensible when the sun is on the horizon
  sunDir.normalize();
  w.sunDir = sunDir;
  if (P.keyFrom) {
    const a = Math.atan2(view.z, view.x) + THREE.MathUtils.degToRad(P.keyFrom[0]), up = THREE.MathUtils.degToRad(P.keyFrom[1]);
    w.keyDir.set(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up));
  } else w.keyDir.copy(sunDir);

  // fog = the sky's own colour just above the horizon, averaged all the way round
  let fr = 0, fg = 0, fb = 0, fn = 0;
  for (let k = -180; k < 180; k += 2) {
    const ang = Math.atan2(view.z, view.x) + rotY + THREE.MathUtils.degToRad(k);
    const px = Math.floor((((ang / (Math.PI * 2) + 0.5) % 1) + 1) % 1 * HW), py = Math.floor(HH * 0.485);
    const i = (py * HW + px) * 4, l = Math.max(HD[i], HD[i + 1], HD[i + 2]), c = l > 1.2 ? 1.2 / l : 1;
    fr += HD[i] * c; fg += HD[i + 1] * c; fb += HD[i + 2] * c; fn++;
  }
  const fogCol = new THREE.Color(fr / fn, fg / fn, fb / fn).multiplyScalar(P.bg * 0.85);
  // the sky well above the horizon, for the simple sea's reflection
  let zr = 0, zg = 0, zb = 0, zn = 0;
  for (let px = 0; px < HW; px += 8) { const i = (Math.floor(HH * 0.22) * HW + px) * 4, l = Math.max(HD[i], HD[i + 1], HD[i + 2]), c = l > 1.2 ? 1.2 / l : 1; zr += HD[i] * c; zg += HD[i + 1] * c; zb += HD[i + 2] * c; zn++; }
  if (P.haze) fogCol.set(P.haze[0]);
  haze.copy(fogCol);
  w.sky = { horizon: fogCol.clone().multiplyScalar(1 / 0.85), zenith: new THREE.Color(zr / zn, zg / zn, zb / zn).multiplyScalar(P.bg) };
  if (P.haze) w.sky.horizon.set(P.haze[1]);
  if (w.tier.detail === 0) w.sky.light = skyLight(w, HD, HW, HH, rotY);
  scene.fog = new THREE.FogExp2(fogCol, P.fog / Math.sqrt(w.k));

  if (P.moon) nightSky(w);

  const sun = new THREE.DirectionalLight(P.keyCol, P.key);
  sun.position.copy(w.keyDir).multiplyScalar(600 * w.k);
  sun.castShadow = w.tier.shadowMap > 0;
  sun.shadow.mapSize.set(w.tier.shadowMap || 512, w.tier.shadowMap || 512);
  sun.shadow.camera.layers.enable(NOREFLECT_LAYER);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.35;
  const half = 250 * w.k;
  Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 10, far: 1600 * w.k });
  scene.add(sun);
  if (P.fill && !w.sky.light) scene.add(new THREE.HemisphereLight(...P.fill));
}

/** The photo sky is light-polluted brown at night, so draw a clear one; the photo still lights the scene, dimly. */
function nightSky(w: World) {
  const { scene, rnd } = w;
  scene.background = null;
  const c = document.createElement("canvas"); c.width = 4; c.height = 1024;
  const g = c.getContext("2d")!, gr = g.createLinearGradient(0, 0, 0, 1024);
  gr.addColorStop(0, "#0a1230"); gr.addColorStop(0.45, "#16244d"); gr.addColorStop(0.52, "#2a3a68"); gr.addColorStop(0.56, "#3a4672"); gr.addColorStop(1, "#0d1428");
  g.fillStyle = gr; g.fillRect(0, 0, 4, 1024);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40000, 32, 32), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = ORDER.sky; dome.userData.dynamic = true; dome.name = "sky";
  scene.add(dome);
  const starPos: number[] = [];
  for (let i = 0; i < 2600; i++) { const v = toDir(4 + rnd() * 80, rnd() * 360).multiplyScalar(30000); starPos.push(v.x, v.y, v.z); }
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3)),
    new THREE.PointsMaterial({ color: "#dfe8ff", size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
  stars.layers.set(DETAIL_LAYER); // reflected in the sea they read as rain
  scene.add(stars);
  const moonPos = w.sunDir.clone().multiplyScalar(20000);
  const m = document.createElement("canvas"); m.width = m.height = 256; const q = m.getContext("2d")!;
  const base = q.createRadialGradient(110, 105, 10, 128, 128, 128); base.addColorStop(0, "#fffdf3"); base.addColorStop(1, "#d9d6cc");
  q.fillStyle = base; q.beginPath(); q.arc(128, 128, 126, 0, 7); q.fill();
  for (const [x, y, r, a] of [[90, 80, 30, 0.16], [160, 120, 22, 0.14], [120, 170, 26, 0.12], [70, 140, 14, 0.1], [175, 70, 12, 0.1]]) { q.fillStyle = `rgba(120,118,110,${a})`; q.beginPath(); q.arc(x, y, r, 0, 7); q.fill(); }
  const moonTex = new THREE.CanvasTexture(m); moonTex.colorSpace = THREE.SRGBColorSpace;
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, fog: false, depthWrite: false }));
  moon.position.copy(moonPos); moon.scale.setScalar(620); scene.add(moon);
  const h = document.createElement("canvas"); h.width = h.height = 256; const hq = h.getContext("2d")!;
  const gg = hq.createRadialGradient(128, 128, 0, 128, 128, 128); gg.addColorStop(0, "rgba(200,215,255,.55)"); gg.addColorStop(0.12, "rgba(170,190,245,.2)"); gg.addColorStop(0.4, "rgba(140,160,230,.05)"); gg.addColorStop(0.95, "rgba(120,140,220,0)");
  hq.fillStyle = gg; hq.fillRect(0, 0, 256, 256);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(h), fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
  halo.position.copy(moonPos).multiplyScalar(1.01); halo.scale.setScalar(5200); scene.add(halo);
  (scene.fog as THREE.FogExp2).color.set("#22315f");
}
