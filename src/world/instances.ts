// Shared models (windows, lamps, cars, trees, palms, umbrellas, rocks…). Each is drawn once as an InstancedMesh.
import * as THREE from "three";
import * as BufferGeometryUtils from "three/addons/utils/BufferGeometryUtils.js";
import { DETAIL_LAYER, M, NOREFLECT_LAYER, V, type World } from "./context";
import { lifeDepthMaterial, patchLife } from "./life";

type Part = [THREE.BufferGeometry, THREE.Material];

function profileGeo(pts: number[][], width: number, simple = false) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) s.lineTo(p[0], p[1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: !simple, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -width / 2); g.rotateY(-Math.PI / 2); // length now runs along +z (forward)
  return g;
}

/** cars and buses (used by the traffic, which moves them every frame) */
export function carModels(w: World): Record<string, Part | Part[]> {
  const { P } = w, simple = w.tier.detail === 0; // from the air a car is a few pixels: weak cards get plain shapes
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const out: Record<string, Part | Part[]> = {
    head: [new THREE.BoxGeometry(0.62, 0.09, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff6e0").multiplyScalar(0.6 + P.cars * 3) })],
    tail: [new THREE.BoxGeometry(0.62, 0.09, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff2418").multiplyScalar(0.5 + P.cars * 1.8) })],
  };
  // car: side profile extruded across its width; cabin glass; four wheels
  {
    const body = profileGeo([[-0.8, 0.14], [0.82, 0.14], [0.84, 0.3], [0.78, 0.38], [0.42, 0.44], [-0.62, 0.46], [-0.8, 0.4]], 0.7, simple);
    const roof = profileGeo([[-0.5, 0.69], [0.14, 0.7], [0.12, 0.74], [-0.46, 0.74]], 0.62, simple);
    const cabin = profileGeo([[-0.62, 0.45], [0.42, 0.44], [0.14, 0.71], [-0.5, 0.71]], 0.64, simple);
    const wheels = simple ? BufferGeometryUtils.mergeGeometries([-0.52, 0.54].map((z) => new THREE.BoxGeometry(0.82, 0.28, 0.28).translate(0, 0.14, z))) : BufferGeometryUtils.mergeGeometries([[-0.52, -1], [-0.52, 1], [0.54, -1], [0.54, 1]].map(([z, sx]) => {
      const wh = new THREE.CylinderGeometry(0.15, 0.15, 0.12, 12); wh.rotateZ(Math.PI / 2); wh.translate(sx * 0.36, 0.15, z); return wh;
    }));
    out.car = [
      [BufferGeometryUtils.mergeGeometries([body, roof]), std({ color: "#ffffff", metalness: 0.6, roughness: 0.25, envMapIntensity: 1.3 })],
      [cabin, std({ color: "#0e1319", metalness: 0.8, roughness: 0.06 })],
      [wheels, std({ color: "#151515", roughness: 0.8 })],
    ];
    const busBody = new THREE.BoxGeometry(0.95, 1.1, 5.2); busBody.translate(0, 0.72, 0);
    const busGlass = new THREE.BoxGeometry(0.97, 0.38, 4.6); busGlass.translate(0, 0.95, 0.1);
    out.bus = [busBody, std({ color: "#ffffff", roughness: 0.4, metalness: 0.2 })];
    out.busGlass = [busGlass, std({ color: "#121820", metalness: 0.7, roughness: 0.08, emissive: "#ffe2b0", emissiveIntensity: P.lit * 1.2 })];
  }
  return out;
}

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
  // broadleaf tree: lumpy crown from a few blobs, slim trunk. Street trees use a lighter crown of three blobs.
  {
    const crownOf = (spec: number[][]) => {
      const blobs = spec.map(([x, y, z, r]) => {
        const b = new THREE.IcosahedronGeometry(r, d === 0 ? 0 : 1), p = b.attributes.position;
        for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i); V.multiplyScalar(1 + (Math.sin(V.x * 7 + V.y * 5) * 0.5 + Math.sin(V.z * 9) * 0.5) * 0.09); p.setXYZ(i, V.x, V.y, V.z); }
        // the simple crown has 20 faces; round normals keep it from looking like a gem
        if (d === 0) { const n = b.attributes.normal; for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, V.x, V.y, V.z); } }
        return b.translate(x, y, z);
      });
      const crown = BufferGeometryUtils.mergeGeometries(blobs);
      if (d > 0) crown.computeVertexNormals();
      return crown;
    };
    const leaf = std({ color: "#ffffff", roughness: 0.95 }), bark = std({ color: "#5b4634", roughness: 1 });
    const trunk = new THREE.CylinderGeometry(0.09, 0.15, 1.9, pick(3, 4, 5), 1, true); trunk.translate(0, 0.95, 0);
    const full = [[0, 2.3, 0, 1.0], [0.55, 2.0, 0.2, 0.7], [-0.5, 2.05, -0.15, 0.72], [0.1, 2.85, -0.2, 0.68], [-0.15, 1.85, 0.5, 0.6]];
    out.tree = [[crownOf(pick([[0, 2.2, 0, 1.12], [0.25, 2.9, -0.1, 0.78]], full.slice(0, 3), full)), leaf], [trunk, bark]];
    out.hillTree = out.tree;
    out.streetTree = [[crownOf(pick([[0, 2.3, 0, 1.08], [0.2, 2.9, 0.1, 0.7]], [[0, 2.35, 0, 1.0], [0.45, 2.05, 0.25, 0.72]], [[0, 2.35, 0, 1.0], [0.45, 2.05, 0.25, 0.72], [-0.4, 2.1, -0.2, 0.74]])), leaf], [trunk, bark]];
  }
  // palm: curved ringed trunk and drooping feathery fronds
  {
    const c = document.createElement("canvas"); c.width = 64; c.height = 256; const g = c.getContext("2d")!;
    g.strokeStyle = "#fff"; g.lineCap = "round";
    for (let y = 6; y < 250; y += 5) { const len = 28 * Math.sin((y / 256) * Math.PI) + 4; g.lineWidth = 2.2; g.beginPath(); g.moveTo(32, y); g.lineTo(32 - len, y + 10); g.moveTo(32, y); g.lineTo(32 + len, y + 10); g.stroke(); }
    g.lineWidth = 3; g.beginPath(); g.moveTo(32, 0); g.lineTo(32, 256); g.stroke();
    const frondTex = new THREE.CanvasTexture(c);
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.25, 2, 0), new THREE.Vector3(0.75, 4, 0), new THREE.Vector3(1.4, 5.6, 0)]);
    const trunk = new THREE.TubeGeometry(curve, pick(5, 9, 16), 0.16, pick(4, 5, 7), false);
    { const p = trunk.attributes.position; for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i); const ring = 1 + 0.08 * Math.sin(V.y * 9); p.setXYZ(i, V.x * ring, V.y, V.z * ring); } trunk.computeVertexNormals(); }
    const crownAt = curve.getPoint(1), fronds: THREE.BufferGeometry[] = [], NF = pick(6, 8, 11);
    for (let i = 0; i < NF; i++) {
      const f = new THREE.PlaneGeometry(pick(1.5, 1.25, 1.1), 3.2, 1, pick(3, 5, 10)), p = f.attributes.position, L = 3.2;
      for (let k = 0; k < p.count; k++) {
        const u = p.getX(k) / 1.1, v = p.getY(k) / L + 0.5; // u across (-.5..+.5), v along (0..1)
        p.setXYZ(k, v * L, Math.sin(v * Math.PI * 0.55) * 0.9 - v * v * 1.9 + Math.abs(u) * 0.25, u * Math.sin(v * Math.PI * 0.95 + 0.1) * 1.1);
      }
      f.rotateY((i / NF) * Math.PI * 2 + (i % 2) * 0.2); f.translate(crownAt.x, crownAt.y, crownAt.z); fronds.push(f);
    }
    const frondGeo = BufferGeometryUtils.mergeGeometries(fronds); frondGeo.computeVertexNormals();
    out.palm = [
      [trunk, std({ color: "#8b7356", roughness: 1 })],
      [frondGeo, std({ color: "#4f7a36", alphaMap: frondTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 })],
    ];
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
const NOREFLECT = ["streetTree", "pole"];
// on weak devices only this share of each is kept (the middle level keeps halfway between this and all)
const LOW_SHARE: Record<string, number> = { tree: 0.5, hillTree: 0.2, streetTree: 0.45, palm: 0.5, rock: 0.25, umbrella: 0.5, lounger: 0.3, pool: 0.6, ac: 0.3, tank: 0.3, pole: 0.6, lampHead: 0.6 };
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
