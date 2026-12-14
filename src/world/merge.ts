// Merges every mesh that never moves and shares a material into one mesh: jetty piles, breakwater
// stones, moored boats, city blocks… Hundreds of draws become a few dozen.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function isDynamic(o: THREE.Object3D | null) {
  for (; o; o = o.parent) if (o.userData.dynamic) return true;
  return false;
}

/**
 * A moving thing (a ship) keeps its own meshes so it can move, but its parts that share a material
 * become one mesh: a ship is then three or four draws instead of a dozen.
 */
export function mergeGroup(group: THREE.Object3D) {
  group.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(group.matrixWorld).invert(), local = new THREE.Matrix4();
  const sets = new Map<string, THREE.Mesh[]>();
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material)) return;
    const g = m.geometry, key = [m.material.uuid, m.castShadow, m.receiveShadow, Object.keys(g.attributes).sort().join(","), g.index ? 1 : 0].join("|");
    (sets.get(key) || sets.set(key, []).get(key)!).push(m);
  });
  for (const list of sets.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => { const g = m.geometry.clone().applyMatrix4(local.multiplyMatrices(inverse, m.matrixWorld)); g.clearGroups(); return g; });
    const geo = mergeGeometries(geos);
    if (!geo) continue;
    const out = new THREE.Mesh(geo, list[0].material);
    out.castShadow = list[0].castShadow; out.receiveShadow = list[0].receiveShadow;
    for (const m of list) m.removeFromParent();
    group.add(out);
  }
}

export function mergeStatic(scene: THREE.Scene) {
  scene.updateMatrixWorld(true);
  const groups = new Map<string, THREE.Mesh[]>();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || isDynamic(m)) return;
    const g = m.geometry;
    const attrs = Object.keys(g.attributes).sort().join(",");
    const key = [m.material.uuid, m.castShadow, m.receiveShadow, m.renderOrder, m.layers.mask, attrs, g.index ? 1 : 0].join("|");
    (groups.get(key) || groups.set(key, []).get(key)!).push(m);
  });
  let merged = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
      g.clearGroups();
      for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k];
      return g;
    });
    const geo = mergeGeometries(geos);
    if (!geo) continue;
    const first = list[0], out = new THREE.Mesh(geo, first.material);
    out.castShadow = first.castShadow; out.receiveShadow = first.receiveShadow;
    out.renderOrder = first.renderOrder; out.layers.mask = first.layers.mask;
    for (const m of list) m.removeFromParent();
    for (const g of geos) if (g !== geo) g.dispose();
    scene.add(out);
    merged += list.length;
  }
  return merged;
}
