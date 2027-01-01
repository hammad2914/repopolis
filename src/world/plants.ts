// Trees and palms. They are grown, leaf by leaf, and photographed from all around by scripts/plants: far off a tree is
// one picture that turns to the viewer (two triangles), close by it is a light model whose twigs carry pictures of leaves.
// Both are lit here: the pictures hold only colour, which way each leaf faces and how much sky it sees.
import * as THREE from "three";
import { M, NOREFLECT_LAYER, type InstRow, type World } from "./context";

const BASE = import.meta.env.BASE_URL;
/** raise this after running scripts/plants again: browsers keep the files for a week, and they only fit each other */
const EDITION = "?v=1";

interface Kind { name: string; c: [number, number, number]; R: number; n: number; leaves: number; idx: number; at: number }
interface Plants { head: { tile: number; sides: number; heights: number[]; plants: Kind[] }; models: THREE.BufferGeometry[]; views: THREE.Texture; facing: THREE.Texture; leaves: THREE.Texture }

/** the lowest level uses pictures of half the size (made by scripts/plants/pack.py), and only one of them per tree */
const loading: (Promise<Plants> | null)[] = [null, null];
export function loadPlants(small: boolean): Promise<Plants> {
  const at = small ? 1 : 0, s = small ? "_s" : "";
  return (loading[at] ||= (async () => {
    const tl = new THREE.TextureLoader(), pic = (name: string) => tl.loadAsync(`${BASE}assets/${name}.webp${EDITION}`).then((t) => { t.flipY = false; t.anisotropy = 4; return t; });
    const [views, facing, leaves, buf] = await Promise.all([pic(`plants${s}`), pic(`plants_n${s}`), pic("leaves"), fetch(`${BASE}assets/plants.bin${EDITION}`).then((r) => {
      if (!r.ok || !r.body) throw new Error("The trees could not be loaded");
      return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    })]);
    views.colorSpace = leaves.colorSpace = THREE.SRGBColorSpace;
    const n0 = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n0))) as Plants["head"];
    const models = head.plants.map((p) => {
      let at = 4 + n0 + p.at; const g = new THREE.BufferGeometry(), pad = (n: number) => { const from = at; at += Math.ceil(n / 4) * 4; return from; };
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(buf, pad(p.n * 12), p.n * 3), 3));
      const nor = new THREE.InterleavedBuffer(new Int8Array(buf, pad(p.n * 4), p.n * 4), 4); g.setAttribute("normal", new THREE.InterleavedBufferAttribute(nor, 3, 0, true));
      g.setAttribute("uv", new THREE.BufferAttribute(new Uint16Array(buf, pad(p.n * 4), p.n * 2), 2, true));
      g.setAttribute("aLook", new THREE.BufferAttribute(new Uint8Array(buf, pad(p.n * 4), p.n * 4), 4, true));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, pad(p.idx * 2), p.idx), 1));
      return g;
    });
    return { head, models, views, facing, leaves };
  })().catch((e) => { loading[at] = null; throw e; }));
}

/** light on leaves, the same for pictures and models. uses: see (how much sky), leafy (1 for leaves, 0 for bark), faces (world direction) */
const LIT = /* glsl */ `#include <lights_fragment_end>
  {
    float open = see * see * (1.6 - 0.6 * see); vec3 calm = mix(vec3(1.0), vec3(0.72, 0.83, 0.86), leafy); // the sun here is strong and golden: unchecked it turns leaves yellow
    reflectedLight.directDiffuse *= calm; reflectedLight.indirectDiffuse *= calm;
    reflectedLight.directDiffuse *= smoothstep(0.1, 0.62, see);
    reflectedLight.indirectDiffuse *= mix(0.16, 1.18, open);
    // leaves are thin: the sun behind them glows through
    float through = max(0.0, 0.25 - dot(faces, uSun)) * smoothstep(0.15, 0.7, see);
    reflectedLight.directDiffuse += uGlow * through * diffuseColor.rgb * vec3(1.15, 1.2, 0.5) * leafy;
  }`;
const SPECKLE = /* glsl */ `float speckle(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }\n`;
/** the edge of a leaf: a clean cut, or soft where the picture is drawn with several samples a pixel */
const edgeOf = (soft: boolean) => (soft ? "diffuseColor.a = clamp((leafA - 0.42) / max(fwidth(leafA), 0.02) + 0.5, 0.0, 1.0); if (diffuseColor.a < 0.04) discard;" : "if (leafA < 0.42) discard; diffuseColor.a = 1.0;");

const GROUND = { tree: [0, 1, 2], hillTree: [0, 1, 1], streetTree: [0, 2, 0], palm: [3] } as Record<string, number[]>;
/** the mean of the greens the builders ask for: a tree is its own photo, pushed a little towards the green it was given */
const MEAN = new THREE.Color("#556b41"), DEEP = new THREE.Color("#35582e");

export async function plantTrees(w: World) {
  const rows: { row: InstRow; kind: number; key: string; tint: THREE.Color; mid: THREE.Vector3 }[] = [];
  for (const [key, kinds] of Object.entries(GROUND)) {
    const all = w.inst[key] || []; delete w.inst[key];
    all.forEach((row, i) => {
      const h = ((i * 2654435761) >>> 0) / 4294967296, tint = new THREE.Color(1, 1, 1);
      if (typeof row[3] === "string") { const m = key === "hillTree" ? DEEP : MEAN; tint.set(row[3]); tint.setRGB(tint.r / m.r, tint.g / m.g, tint.b / m.b).lerp(new THREE.Color(1, 1, 1), 0.45); }
      tint.multiplyScalar(0.86 + ((h * 97) % 1) * 0.28);
      rows.push({ row, kind: kinds[Math.floor(h * kinds.length)], key, tint, mid: new THREE.Vector3() });
    });
  }
  if (!rows.length) return;
  let P: Plants;
  const lean = w.tier.detail === 0;
  try { P = await loadPlants(lean); } catch (e) { console.warn("The city has no trees:", e); return; }
  const { head, models, views, facing, leaves } = P, { tile, sides, heights, plants } = head, soft = w.quality !== "mid";
  const uniforms = {
    uViews: { value: views }, uFacing: { value: facing }, uSun: { value: w.keyDir.clone() }, uNear: { value: new THREE.Vector2() }, uTime: { value: 0 },
    uMid: { value: plants.map((p) => new THREE.Vector4(...p.c, p.R * (tile / (tile - 4)))) },
    uGlow: { value: new THREE.Color(w.P.keyCol).multiplyScalar(w.P.key * 0.045) },
  };
  for (const r of rows) { const [p, q, s] = r.row; r.mid.fromArray(plants[r.kind].c).multiply(s).applyQuaternion(q).add(p); }

  // ---------- far: pictures ----------
  const place = /* glsl */ `
    vec3 wide = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), 0.0); wide.z = wide.x;
    vec4 kind = uMid[int(aKind + 0.5)];
    vec3 mid = (instanceMatrix * vec4(kind.xyz, 1.0)).xyz, toEye = TO_EYE;
    vec2 turn = instanceMatrix[0].xz / wide.x; // the plant's own x axis
    vec3 own = vec3(dot(toEye.xz, turn), toEye.y, dot(toEye.xz, vec2(-turn.y, turn.x)));
    float high = degrees(asin(clamp(own.y, -1.0, 1.0))), row = high < ${(heights[0] + heights[1]) / 2}. ? 0.0 : high < ${(heights[1] + heights[2]) / 2}. ? 1.0 : high < ${(heights[2] + heights[3]) / 2}. ? 2.0 : 3.0;
    float e = radians(row < 0.5 ? ${heights[0]}.0 : row < 1.5 ? ${heights[1]}.0 : row < 2.5 ? ${heights[2]}.0 : ${heights[3]}.0), side = fract(atan(own.x, own.z) / 6.2831853 + 1.0) * ${sides}.0;
    vec2 flatEye = normalize(toEye.xz + vec2(1e-5, 0.0));
    vec3 D = vec3(flatEye.x * cos(e), sin(e), flatEye.y * cos(e)), X = vec3(D.z, 0.0, -D.x) / cos(e), Y = cross(D, X);
    vec2 cell = vec2(1.0 / ${sides}.0, 1.0 / ${plants.length * 4}.0), at = uv; at.y = 1.0 - at.y;
    float line = floor(aKind + 0.5) * 4.0 + row;
    vViewA = (vec2(floor(side), line) + at) * cell; vViewB = (vec2(mod(floor(side) + 1.0, ${sides}.0), line) + at) * cell; vMix = smoothstep(0.35, 0.65, fract(side));${lean ? " if (vMix > 0.5) vViewA = vViewB;" : ""}
    vec3 stands = mid + (X * position.x + Y * position.y) * kind.w * wide;`.replace(/(\d)\. \?/g, "$1.0 ?").replace(/(\.\d+)\.0/g, "$1");
  // (not "flat" varyings, though these are the same all over a tree: on Windows browsers turn those into an extra drawing stage, which cost an old card 7 ms a frame)
  const head0 = "attribute float aKind;\nuniform vec4 uMid[4];\nuniform vec3 uSun;\nvarying vec2 vViewA, vViewB;\nvarying float vMix;\n";
  const pic = /* glsl */ `
    vec4 leaf = ${lean ? "texture2D(uViews, vViewA)" : "mix(texture2D(uViews, vViewA), texture2D(uViews, vViewB), vMix)"};
    vec2 span = vec2(${(tile * sides) / (lean ? 2 : 1)}.0, ${(tile * plants.length * 4) / (lean ? 2 : 1)}.0); float shrink = 0.5 * log2(max(1.0, max(dot(dFdx(vViewA) * span, dFdx(vViewA) * span), dot(dFdy(vViewA) * span, dFdy(vViewA) * span))));
    float leafA = leaf.a * (1.0 + 0.3 * shrink);`; // a shrunken picture loses its thin leaves: make up for it
  const far = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, alphaToCoverage: soft });
  far.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = head0 + "uniform vec2 uNear;\nvarying vec3 vX, vY, vD;\nvarying float vFade;\n" + sh.vertexShader
      .replace("#include <project_vertex>", place.replace("TO_EYE", "normalize(cameraPosition - mid)") + "\n vX = X; vY = Y; vD = D; float within = aKind > 2.5 ? uNear.y : uNear.x; vFade = smoothstep(within * 0.88, within, distance(cameraPosition, mid));\n if (within > 0.0 && vFade <= 0.0) stands = vec3(0.0, -1e4, 0.0);\n vec4 mvPosition = viewMatrix * vec4(stands, 1.0);\n gl_Position = projectionMatrix * mvPosition;")
      // the picture stands in the middle of its tree, half of which would shade it: ask for the shadow at the sunny side
      .replace("#include <worldpos_vertex>", "vec4 worldPosition = vec4(stands + uSun * kind.w * wide.x * 1.25, 1.0);");
    sh.fragmentShader = "uniform sampler2D uViews, uFacing;\nuniform vec3 uSun, uGlow;\nvarying vec2 vViewA, vViewB;\nvarying float vMix;\nvarying vec3 vX, vY, vD;\nvarying float vFade;\n" + SPECKLE + sh.fragmentShader
      .replace("#include <map_fragment>", `if (speckle(gl_FragCoord.xy) >= vFade) discard;\n${pic}\n ${edgeOf(soft)}\n diffuseColor.rgb *= leaf.rgb;`)
      .replace("#include <normal_fragment_begin>", `vec3 look = ${lean ? "texture2D(uFacing, vViewA).xyz" : "mix(texture2D(uFacing, vViewA).xyz, texture2D(uFacing, vViewB).xyz, vMix)"};
        vec2 tilt = look.xy * 2.0 - 1.0; float see = look.z, leafy = step(leaf.r * 1.06, leaf.g);
        vec3 faces = normalize(vX * tilt.x + vY * tilt.y + vD * sqrt(max(0.03, 1.0 - dot(tilt, tilt))));
        vec3 normal = normalize((viewMatrix * vec4(faces, 0.0)).xyz), nonPerturbedNormal = normal;`)
      .replace("#include <lights_fragment_end>", LIT);
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = head0 + sh.vertexShader.replace("#include <project_vertex>", place.replace("TO_EYE", "uSun") + "\n vec4 mvPosition = viewMatrix * vec4(stands, 1.0);\n gl_Position = projectionMatrix * mvPosition;");
    sh.fragmentShader = "uniform sampler2D uViews;\nvarying vec2 vViewA, vViewB;\nvarying float vMix;\n" + sh.fragmentShader.replace("#include <map_fragment>", pic + "\n if (leafA < 0.4) discard;");
  };
  const card = new THREE.PlaneGeometry(2, 2), stands: { im: THREE.InstancedMesh; set: typeof rows }[] = [];
  for (const reflects of [true, false]) {
    const set = rows.filter((r) => (r.key !== "streetTree") === reflects); if (!set.length) continue;
    const im = new THREE.InstancedMesh(card.clone(), far, set.length); im.name = "trees";
    set.forEach((r, i) => { im.setMatrixAt(i, M.compose(r.row[0], r.row[1], r.row[2])); im.setColorAt(i, r.tint); });
    im.geometry.setAttribute("aKind", new THREE.InstancedBufferAttribute(Float32Array.from(set, (r) => r.kind), 1));
    im.customDepthMaterial = depth; im.castShadow = im.receiveShadow = true; im.frustumCulled = false;
    if (!reflects) im.layers.set(NOREFLECT_LAYER);
    w.scene.add(im); stands.push({ im, set });
  }
  /** nearest first: a tree hidden behind others is then never painted. Worth it where painting is slow. */
  const sorted = new THREE.Vector3(1e9, 0, 0);
  const inOrder = (eye: THREE.Vector3) => {
    if (!lean || eye.distanceTo(sorted) < 12 + eye.length() * 0.06) return;
    sorted.copy(eye);
    for (const { im, set } of stands) {
      const d = new Map(set.map((r) => [r, r.mid.distanceToSquared(eye)])), kind = im.geometry.attributes.aKind as THREE.InstancedBufferAttribute;
      set.sort((a, b) => d.get(a)! - d.get(b)!);
      set.forEach((r, i) => { im.setMatrixAt(i, M.compose(r.row[0], r.row[1], r.row[2])); im.setColorAt(i, r.tint); kind.setX(i, r.kind); });
      im.instanceMatrix.needsUpdate = true; im.instanceColor!.needsUpdate = true; kind.needsUpdate = true;
    }
  };

  // ---------- near: models ----------
  const most = [14, 24, 40][w.tier.detail], reach = [[30, 62], [44, 90], [70, 130]][w.tier.detail], share = [0.62, 0.8, 1][w.tier.detail];
  const close = new THREE.MeshStandardMaterial({ map: leaves, roughness: 0.92, side: THREE.DoubleSide, alphaToCoverage: soft });
  close.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = "attribute vec4 aLook;\nattribute vec4 aMid;\nuniform vec2 uNear;\nuniform float uTime;\nvarying vec4 vLook;\nvarying float vFade;\nvarying vec3 vFaces;\n" + sh.vertexShader
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vLook = aLook; float within = aMid.w > 2.5 ? uNear.y : uNear.x; vFade = smoothstep(within * 0.88, within, distance(cameraPosition, aMid.xyz)); vFaces = normalize(mat3(instanceMatrix) * normal);
        { float gust = uTime * 1.3 + aMid.x * 0.21 + aMid.z * 0.17, give = aLook.w * aLook.w; transformed.xz += give * 0.035 * vec2(sin(gust), cos(gust * 0.83)); transformed += aLook.z * 0.012 * sin(uTime * 3.1 + position.yzx * 9.0); }`);
    sh.fragmentShader = "uniform vec3 uSun, uGlow;\nvarying vec4 vLook;\nvarying float vFade;\nvarying vec3 vFaces;\n" + SPECKLE + sh.fragmentShader
      .replace("#include <map_fragment>", `if (speckle(gl_FragCoord.xy) < vFade) discard;
        vec4 leaf = texture2D(map, vMapUv); vec2 pix = vMapUv * 1024.0; float leafA = leaf.a * (1.0 + 0.25 * 0.5 * log2(max(1.0, max(dot(dFdx(pix), dFdx(pix)), dot(dFdy(pix), dFdy(pix))))));
        ${edgeOf(soft)}
        diffuseColor.rgb *= leaf.rgb * vLook.x * 1.5;`)
      .replace("#include <normal_fragment_begin>", `float see = vLook.y, leafy = vLook.z;
        // a leaf card turns a little to the side it shows, so a crown is made of separate twigs
        vec3 flat0 = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); vec3 faces = normalize(normalize(vFaces) + leafy * 0.45 * (vec4(flat0, 0.0) * viewMatrix).xyz);
        vec3 normal = normalize((viewMatrix * vec4(faces, 0.0)).xyz), nonPerturbedNormal = normal;`)
      .replace("#include <lights_fragment_end>", LIT);
  };
  const near = plants.map((p, k) => {
    const g = new THREE.BufferGeometry(), from = models[k]; for (const [n, a] of Object.entries(from.attributes)) g.setAttribute(n, a);
    const per = k === 3 ? 1 : share, kept = Math.floor((p.leaves / 6) * per) * 6, all = from.index!.array as Uint16Array;
    g.setIndex(new THREE.BufferAttribute(per === 1 ? all : Uint16Array.from([...all.subarray(0, kept), ...all.subarray(p.leaves)]), 1));
    g.setAttribute("aMid", new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4));
    const im = new THREE.InstancedMesh(g, close, most); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.count = 0; im.visible = false; im.frustumCulled = false; im.receiveShadow = true; im.name = `near ${p.name}`; im.layers.set(NOREFLECT_LAYER);
    w.scene.add(im); return im;
  });
  const was = new THREE.Vector3(1e9, 0, 0), lists: { r: (typeof rows)[number]; d: number }[][] = [[], []];
  /** called before each picture: the trees around the viewer become models */
  w.plants = (eye) => {
    inOrder(eye);
    if (eye.distanceToSquared(was) < 0.25) return;
    was.copy(eye); for (const l of lists) l.length = 0;
    for (const r of rows) { const d = r.mid.distanceTo(eye), k = r.kind === 3 ? 1 : 0; if (d < reach[k]) lists[k].push({ r, d }); }
    lists.forEach((l, k) => { l.sort((a, b) => a.d - b.d); uniforms.uNear.value.setComponent(k, l.length > most ? l[most].d : l.length ? reach[k] : 0); });
    const n = near.map(() => 0);
    for (const l of lists) for (const { r } of l.slice(0, most)) {
      const im = near[r.kind], i = n[r.kind]++, a = im.geometry.attributes.aMid as THREE.InstancedBufferAttribute;
      im.setMatrixAt(i, M.compose(r.row[0], r.row[1], r.row[2])); im.setColorAt(i, r.tint); a.setXYZW(i, r.mid.x, r.mid.y, r.mid.z, r.kind);
    }
    near.forEach((im, k) => { im.count = n[k]; im.visible = n[k] > 0; if (n[k]) { im.instanceMatrix.needsUpdate = true; im.instanceColor!.needsUpdate = true; im.geometry.attributes.aMid.needsUpdate = true; } });
  };
  w.movers.push((t) => { uniforms.uTime.value = t; });
}
