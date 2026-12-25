// ============================================================ REAL 3D MODEL LIBRARY
// Loads the downloaded CC0 Quaternius GLB packs from public/models/quaternius and turns them
// into game instances. Models are normalised to metres, cloned, given simple LOD proxies and
// cached textures so Android / mobile GPUs stay fast. Every helper returns null when a model
// has not loaded yet, so callers keep the procedural fallback.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { collectModelFiles } from '../data/modelRecipes.js';

const BASE = `${(import.meta.env && import.meta.env.BASE_URL) || '/'}models/quaternius/`;
const loader = new GLTFLoader();
const templates = new Map();
const failed = new Set();
const allFiles = collectModelFiles();
let loadedCount = 0;
let preloadStarted = false;
let coreDone = false;
const waiters = [];

export const modelStats = { total: allFiles.length, loaded: 0, failed: 0, triangles: 0, templateBytes: 0 };

/** Tint a material by name (used to match a character's chosen look). */
function tintObject(obj, tint) {
  if (!tint) return;
  obj.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      const col = tint[m.name];
      if (col && m.color) m.color.set(col);
    }
  });
}

/** Cap embedded textures at 512 px, cap anisotropy and keep mipmaps on (mobile texture optimisation). */
function optimizeTexture(tex, max = 512) {
  if (!tex) return tex;
  try {
    const img = tex.image;
    const w = img && (img.width || img.videoWidth);
    const h = img && (img.height || img.videoHeight);
    if (w && h && (w > max || h > max) && typeof document !== 'undefined') {
      const sc = Math.min(max / w, max / h);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const small = new THREE.CanvasTexture(c);
      small.flipY = tex.flipY; small.wrapS = tex.wrapS; small.wrapT = tex.wrapT;
      small.colorSpace = tex.colorSpace; small.channel = tex.channel;
      small.needsUpdate = true;
      tex.dispose();
      tex = small;
    }
    tex.anisotropy = Math.min(2, tex.anisotropy || 1);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  } catch (e) { /* keep the original texture */ }
  return tex;
}

/** Merge all static meshes of a template into one vertex-coloured geometry for the far LOD. */
function buildLowGeometry(scene) {
  try {
    scene.updateMatrixWorld(true);
    const geos = [];
    scene.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh) return;
      let g = o.geometry.clone();
      if (!g.attributes.position) return;
      g.applyMatrix4(o.matrixWorld);
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      const col = mat && mat.color ? mat.color : new THREE.Color('#888888');
      const n = g.attributes.position.count;
      const colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b; }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      g.morphAttributes = {};
      const nonIndexed = g.index ? g.toNonIndexed() : g;
      if (nonIndexed !== g) g.dispose();
      nonIndexed.clearGroups();
      if (!nonIndexed.index && nonIndexed.attributes.position) {
        // mergeGeometries needs matching attribute sets; non-indexed input is fine.
        const keep = {};
        for (const name of Object.keys(nonIndexed.attributes)) keep[name] = nonIndexed.attributes[name];
        const clean = new THREE.BufferGeometry();
        for (const [name, attr] of Object.entries(keep)) clean.setAttribute(name, attr);
        geos.push(clean);
      }
    });
    if (!geos.length) return null;
    let total = 0;
    for (const g of geos) total += g.attributes.position.count;
    if (total > 140000) return null; // never build a heavy proxy
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) return null;
    merged.computeBoundingSphere(); merged.computeBoundingBox();
    return merged;
  } catch (e) { return null; }
}

function prepareTemplate(gltf, rel) {
  const scene = gltf.scene || gltf.scenes[0];
  scene.updateMatrixWorld(true);
  let tris = 0;
  const seenTex = new Set();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = false;
    if (o.isSkinnedMesh) { o.frustumCulled = false; }
    const geo = o.geometry;
    if (geo) {
      if (geo.attributes.position) tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
      geo.computeBoundingBox(); geo.computeBoundingSphere();
    }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) {
        if (m[key] && !seenTex.has(m[key])) { seenTex.add(m[key]); m[key] = optimizeTexture(m[key]); }
      }
      m.envMapIntensity = 0.4;
    }
  });
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const hasSkin = scene.getObjectByProperty('isSkinnedMesh', true) != null;
  const tpl = {
    rel, scene, animations: gltf.animations || [], size, center, min: box.min.clone(), max: box.max.clone(),
    lowGeo: hasSkin ? null : buildLowGeometry(scene),
    lowMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.08 }),
    hasSkin,
  };
  modelStats.triangles += Math.round(tris);
  return tpl;
}

async function loadOne(rel) {
  if (templates.has(rel)) return templates.get(rel);
  try {
    const gltf = await loader.loadAsync(BASE + rel);
    const tpl = prepareTemplate(gltf, rel);
    templates.set(rel, tpl);
    loadedCount++;
    modelStats.loaded = loadedCount;
    return tpl;
  } catch (err) {
    failed.add(rel); modelStats.failed = failed.size;
    console.warn('[models] could not load', rel, err && err.message ? err.message : err);
    return null;
  }
}

/** Start loading every model used by the game. Safe to call more than once. */
export function preloadModels() {
  if (preloadStarted) return modelsReadyPromise;
  preloadStarted = true;
  const queue = allFiles.slice();
  let active = 0;
  const pump = () => {
    if (active >= 8) return;
    while (active < 8 && queue.length) {
      const rel = queue.shift(); active++;
      loadOne(rel).finally(() => { active--; pump(); });
    }
    if (!active && !queue.length && !coreDone) {
      coreDone = true;
      while (waiters.length) waiters.shift()(modelStats);
      document.dispatchEvent(new CustomEvent('rotd-models-ready', { detail: modelStats }));
    }
  };
  pump();
  return modelsReadyPromise;
}

export const modelsReadyPromise = new Promise((resolve) => {
  waiters.push(resolve);
  // If preloadModels was never called, resolve empty after boot to avoid a hanging promise.
  setTimeout(() => { if (!preloadStarted) resolve(modelStats); }, 0);
});

/** Promise that resolves when every core model is loaded (or failed). */
export const modelsReady = modelsReadyPromise;
export function isModelsReady() { return coreDone; }
export function modelProgress() { return { loaded: loadedCount, total: allFiles.length, failed: failed.size }; }
export function hasModel(rel) { return templates.has(rel); }
export function getTemplate(rel) { return templates.get(rel) || null; }

/**
 * Create an instance of a loaded model.
 * opts: { fit:{w,h,d,len}, scale, pos:[x,y,z], rot:[rx,ry,rz], anchor:'floor'|'center',
 *         cloneMats, tint, skinned, lod, lodDist, shadow }
 * Returns a Group (or THREE.LOD when opts.lod is true), or null if the model is not ready.
 */
export function makeModel(rel, opts = {}) {
  const tpl = templates.get(rel);
  if (!tpl) return null;
  let obj;
  if (tpl.hasSkin) {
    obj = skeletonClone(tpl.scene);
  } else {
    obj = tpl.scene.clone(true);
  }
  obj.traverse((o) => {
    if (!o.isMesh) return;
    if (o.isSkinnedMesh) o.frustumCulled = false;
    if (opts.cloneMats) o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    const cast = opts.shadow !== false;
    o.castShadow = cast; o.receiveShadow = false;
  });
  if (opts.tint) {
    if (!opts.cloneMats) {
      // Tinted (character) instances need private materials.
      obj.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); });
    }
    tintObject(obj, opts.tint);
  }

  const size = tpl.size;
  let k = opts.scale || 1;
  const fit = opts.fit || {};
  const fx = opts.fitXYZ || null;
  const ratios = [];
  if (fit.w) ratios.push(fit.w / Math.max(0.001, size.x));
  if (fit.h) ratios.push(fit.h / Math.max(0.001, size.y));
  if (fit.d) ratios.push(fit.d / Math.max(0.001, size.z));
  if (fit.len) ratios.push(fit.len / Math.max(0.001, size.x, size.y, size.z));
  if (ratios.length) k *= Math.min(...ratios);

  const anchor = opts.anchor === 'center' ? 'center' : 'floor';
  const offset = new THREE.Vector3(-tpl.center.x, -(anchor === 'center' ? tpl.center.y : tpl.min.y), -tpl.center.z);
  const rot = opts.rot || [0, 0, 0];

  const pivot = new THREE.Group();
  pivot.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
  if (fx) { pivot.scale.set((fx.w || size.x) / Math.max(0.001, size.x), (fx.h || size.y) / Math.max(0.001, size.y), (fx.d || size.z) / Math.max(0.001, size.z)); } else { pivot.scale.setScalar(k); }
  obj.position.copy(offset);
  pivot.add(obj);

  const holder = new THREE.Group();
  if (opts.pos) holder.position.set(opts.pos[0] || 0, opts.pos[1] || 0, opts.pos[2] || 0);
  holder.add(pivot);

  let out = holder;
  if (opts.lod && tpl.lowGeo) {
    const lod = new THREE.LOD();
    lod.addLevel(holder, 0);
    const lowMesh = new THREE.Mesh(tpl.lowGeo, tpl.lowMat);
    lowMesh.position.copy(offset);
    lowMesh.castShadow = false; lowMesh.receiveShadow = false;
    lowMesh.frustumCulled = true;
    const lowPivot = new THREE.Group();
    lowPivot.rotation.copy(pivot.rotation);
    lowPivot.scale.copy(pivot.scale);
    lowPivot.add(lowMesh);
    const lowHolder = new THREE.Group();
    lowHolder.position.copy(holder.position);
    lowHolder.add(lowPivot);
    lod.addLevel(lowHolder, opts.lodDist || 14);
    out = lod;
  }
  out.userData.template = rel;
  out.userData.size = size;
  out.userData.scale = k;
  return out;
}

/** Find a material by name inside an instance (materials cloned with cloneMats). */
export function findMaterial(root, name) {
  let found = null;
  if (!root) return null;
  root.traverse((o) => {
    if (found || !o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m && m.name === name) { found = m; break; }
  });
  return found;
}

/** Build an instance straight from a recipe part { m, fit, pos, rot, anchor, cloneMats, tint, lod, lodDist }. */
export function makePart(part, opts = {}) {
  if (!part || !part.m) return null;
  return makeModel(part.m, {
    fit: part.fit, scale: part.scale, pos: part.pos, rot: part.rot, anchor: part.anchor,
    cloneMats: part.cloneMats, tint: part.tint, skinned: false, lod: part.lod !== undefined ? part.lod : (opts.lod !== undefined ? opts.lod : true),
    lodDist: part.lodDist || opts.lodDist, shadow: opts.shadow,
  });
}

/** Return all clips of a loaded model keyed by short name, e.g. { idle, run, ... }. */
export function getCharacterClips(rel) {
  const tpl = templates.get(rel);
  if (!tpl) return null;
  const list = tpl.animations || [];
  const pick = (...words) => list.find((a) => words.some((w) => a.name.toLowerCase().includes(w)));
  return {
    all: list,
    idle: pick('idle', 'standing'),
    walk: pick('walk'),
    run: pick('run'),
    runJump: pick('runningjump'),
    jump: pick('jump'),
    attack: pick('swordslash', 'punch'),
    punch: pick('punch'),
    death: pick('death'),
    sit: pick('sitting'),
    clap: pick('clapping'),
  };
}
export { allFiles };
