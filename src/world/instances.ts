// Shared models (windows, lamps, umbrellas, rocks…). Each is drawn once as an InstancedMesh.
import * as THREE from "three";
import { DETAIL_LAYER, M, NOREFLECT_LAYER, V, type World } from "./context";
import { lifeDepthMaterial, patchLife } from "./life";

type Part = [THREE.BufferGeometry, THREE.Material];

function models(w: World): Record<string, Part | Part[]> {
  const { P, mode } = w, night = mode !== "day";
  // weak graphics cards are limited by triangle count, so every shared model has a simple version
  const d = w.tier.detail, pick = <T>(low: T, mid: T, high: T) => [low, mid, high][d];
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const out: Record<string, Part | Part[]> = {
    win: [new THREE.PlaneGeometry(1, 1), std({ color: "#2a3340", metalness: 0.6, roughness: 0.12, envMapIntensity: 1.1 })],
    shop: [new THREE.PlaneGeometry(1, 1), std({ color: "#1d2128", metalness: 0.5, roughness: 0.15, emissive: "#ffe3b8", emissiveIntensity: night ? 3.4 : 0 })],
    tank: [new THREE.CylinderGeometry(0.42, 0.42, 0.9, pick(6, 8, 12)), std({ color: "#1c1d20", roughness: 0.6 })],
    ac: [new THREE.BoxGeometry(1, 1, 1), std({ color: "#9aa0a6", roughness: 0.5, metalness: 0.3 })],
    mast: [new THREE.CylinderGeometry(0.1, 0.14, 4, pick(4, 6, 8)), std({ color: "#555", metalness: 0.6 })],
    beacon: [new THREE.SphereGeometry(0.35, pick(5, 6, 8), pick(3, 5, 8)), new THREE.MeshBasicMaterial({ color: "#ff2a1f" })],
    pole: [new THREE.CylinderGeometry(0.06, 0.09, 2.8, pick(3, 5, 6), 1, d === 0), std({ color: "#3b3f45", metalness: 0.5, roughness: 0.5 })],
    lampHead: [new THREE.BoxGeometry(0.5, 0.12, 0.24), std({ color: "#2a2d31", emissive: "#ffd28c", emissiveIntensity: P.lamps * 5 })],
  };
  // warm light pools under lamps (soft decal, additive)
  {
    const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,200,130,.9)"); gr.addColorStop(0.4, "rgba(255,180,110,.35)"); gr.addColorStop(1, "rgba(255,170,100,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const geo = new THREE.PlaneGeometry(6.5, 6.5); geo.rotateX(-Math.PI / 2);
    out.pool = [geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: P.lamps * (mode === "night" ? 0.85 : 0.55), blending: THREE.AdditiveBlending, depthWrite: false })];
  }
  // rock
  {
    const rock = new THREE.IcosahedronGeometry(1, d === 0 ? 0 : 1), rp = rock.attributes.position;
    for (let i = 0; i < rp.count; i++) { V.fromBufferAttribute(rp, i); V.multiplyScalar(0.75 + Math.abs(Math.sin(V.x * 4.1 + V.y * 2.7) * 0.25 + Math.sin(V.z * 5.3) * 0.15)); rp.setXYZ(i, V.x, V.y, V.z); }
    rock.computeVertexNormals();
    out.rock = [rock, std({ color: "#ffffff", roughness: 0.95, flatShading: true })];
  }
  // beach umbrella and lounger
  {
    const top = new THREE.ConeGeometry(1.15, 0.45, pick(6, 8, 10), 1, true); top.translate(0, 2.0, 0);
    const pole = new THREE.CylinderGeometry(0.03, 0.03, 2.1, pick(3, 4, 5), 1, true); pole.translate(0, 1.0, 0);
    out.umbrella = [[top, std({ color: "#ffffff", roughness: 0.8, side: THREE.DoubleSide })], [pole, std({ color: "#d8d2c4" })]];
    out.lounger = [new THREE.BoxGeometry(0.55, 0.12, 1.7), std({ color: "#f2efe8", roughness: 0.6 })];
  }
  return out;
}

const NO_SHADOW = ["pool", "win", "shop", "beacon", "lampHead"];
/** these belong to a building and follow its height and lights through the history playback */
const LIFE_KEYS = ["win", "shop", "tank", "ac", "mast", "beacon"];
// small things the sea reflection and the shadow pass can skip without anyone noticing
const DETAIL = ["pool", "win", "shop", "beacon", "lampHead", "ac", "tank", "lounger"];
// city things far from the water: they cast shadows but the sea reflection skips them
const NOREFLECT = ["pole"];
// on weak devices only this share of each is kept (the middle level keeps halfway between this and all)
const LOW_SHARE: Record<string, number> = { rock: 0.25, umbrella: 0.5, lounger: 0.3, pool: 0.6, ac: 0.8, tank: 0.6, pole: 0.6, lampHead: 0.6 };
/** big sets are split into map tiles, so tiles behind the camera or off screen aren't drawn */
const TILE = 90, TILE_FROM = 3000;

export function flushInstances(w: World) {
  const specs = models(w), lifeMats = new Set<THREE.Material>();
  for (const [key, all] of Object.entries(w.inst)) {
    const low = LOW_SHARE[key] ?? 1, share = [low, (low + 1) / 2, 1][w.tier.detail];
    const rows = share < 1 ? all.filter((_, i) => ((i * 2654435761) >>> 0) % 1000 < share * 1000) : all;
    const spec = specs[key];
    if (!spec || !rows.length) continue;
    if (key === "pool" && !w.P.lamps) continue;
    const parts = (Array.isArray(spec[0]) ? spec : [spec]) as Part[];
    const hasCol = rows.some((r) => typeof r[3] === "string");
    const tiles = new Map<string, typeof rows>();
    if (rows.length < TILE_FROM) tiles.set("all", rows);
    else for (const r of rows) { const k = `${Math.floor(r[0].x / TILE)},${Math.floor(r[0].z / TILE)}`; (tiles.get(k) || tiles.set(k, []).get(k)!).push(r); }
    const c = new THREE.Color(), dark = new THREE.Color("#2a3340"), light = new THREE.Color("#4a5a6c");
    for (const tileRows of tiles.values()) parts.forEach(([geo, mat], pi) => {
      const im = new THREE.InstancedMesh(geo, mat, tileRows.length);
      im.name = key;
      tileRows.forEach(([p, q, s, col], i) => {
        im.setMatrixAt(i, M.compose(p, q, s));
        if (pi === 0 && hasCol) im.setColorAt(i, c.set(typeof col === "string" ? col : "#ffffff"));
        if (key === "win") im.setColorAt(i, c.copy(dark).lerp(light, col as number));
      });
      im.castShadow = !NO_SHADOW.includes(key);
      im.receiveShadow = key !== "pool";
      if (DETAIL.includes(key)) im.layers.set(DETAIL_LAYER);
      else if (NOREFLECT.includes(key)) im.layers.set(NOREFLECT_LAYER);
      if (LIFE_KEYS.includes(key) && w.life) {
        im.geometry = geo.clone(); // per-mesh instance attributes
        im.geometry.setAttribute("aBuilding", new THREE.InstancedBufferAttribute(Float32Array.from(tileRows, (r) => r[4]), 1));
        if (key === "win") im.geometry.setAttribute("aRand", new THREE.InstancedBufferAttribute(Float32Array.from(tileRows, (r) => ((r[3] as number) * 91.7 + 0.13) % 1), 1));
        if (!lifeMats.has(mat)) {
          patchLife(mat, w.life, true, key === "win" ? { windows: true, windowGlow: new THREE.Color("#ffae55").multiplyScalar(3.6) } : {});
          lifeMats.add(mat);
        }
        if (im.castShadow) im.customDepthMaterial = lifeDepthMaterial(w.life, true);
        im.userData.dynamic = true;
      }
      im.computeBoundingSphere();
      w.scene.add(im);
    });
  }
}
