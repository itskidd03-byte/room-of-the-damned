import * as THREE from 'three';
import { standard, flat, decalTexture, signMaterial } from './textures.js';
import { PROP_MODELS } from '../data/modelRecipes.js';
import { makePart } from './models.js';

// ============================================================ ENVIRONMENT PROP LIBRARY
// Real modular low-poly props used to dress corridors and rooms. Geometry is shared and
// materials use the CC0 Poly Haven PBR maps through textures.js.

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const CYL6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
const SPH = new THREE.SphereGeometry(0.5, 10, 7);
const CONE = new THREE.ConeGeometry(0.5, 1, 8);
const TORUS = new THREE.TorusGeometry(0.5, 0.08, 6, 14);

function add(parent, geo, mat, pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0]) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]); m.scale.set(scale[0], scale[1], scale[2]); m.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(m); return m;
}

let MATS = null;
function mats() {
  if (MATS) return MATS;
  MATS = {
    steel: standard('metal', '#515a61', { roughness: 0.46, metalness: 0.72 }),
    steelDark: flat('#24292d', { roughness: 0.55, metalness: 0.6 }),
    rust: standard('metal', '#7d5638', { roughness: 0.8, metalness: 0.38 }),
    pipe: flat('#56605d', { roughness: 0.5, metalness: 0.55 }),
    pipeRust: flat('#6e4a34', { roughness: 0.85, metalness: 0.3 }),
    duct: flat('#7c8488', { roughness: 0.48, metalness: 0.62 }),
    wood: standard('wood', '#70543a', { roughness: 0.86 }),
    woodDark: flat('#2e241a', { roughness: 0.9 }),
    red: flat('#8f2b26', { roughness: 0.5, metalness: 0.18 }),
    white: flat('#d3d2c8', { roughness: 0.72 }),
    paper: flat('#d8d2be', { roughness: 0.95, side: THREE.DoubleSide }),
    fabric: flat('#33383c', { roughness: 0.95 }),
    black: flat('#0f1113', { roughness: 0.6, metalness: 0.2 }),
    glass: flat('#7fb0bb', { roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.34, depthWrite: false }),
    ledRed: flat('#ff4a3d', { emissive: '#ff4a3d', emissiveIntensity: 1.2 }),
    ledGreen: flat('#54e08e', { emissive: '#54e08e', emissiveIntensity: 1.1 }),
    ledAmber: flat('#ffb04a', { emissive: '#ffb04a', emissiveIntensity: 1.0 }),
  };
  return MATS;
}

/** Horizontal pipe run centered at origin, running along local Z. Includes brackets and a valve. */
export function buildPipeRun(length = 4, opts = {}) {
  const M = mats(), g = new THREE.Group();
  const r = opts.radius || 0.075;
  add(g, CYL, opts.rust ? M.pipeRust : M.pipe, [0, 0, 0], [r * 2, length, r * 2], [Math.PI / 2, 0, 0]);
  const flanges = Math.max(2, Math.round(length / 1.6));
  for (let i = 0; i < flanges; i++) {
    const z = -length / 2 + (i / (flanges - 1)) * length;
    add(g, CYL, M.steelDark, [0, 0, z], [r * 2.7, 0.07, r * 2.7], [Math.PI / 2, 0, 0]);
    if (i % 2 === 0) add(g, BOX, M.steelDark, [0, 0.02, z], [r * 5.6, 0.07, 0.07]);
  }
  // valve wheel at quarter length
  const vz = -length * 0.25;
  add(g, CYL, M.rust, [0.02, -r - 0.06, vz], [0.11, 0.16, 0.11]);
  add(g, TORUS, M.red, [0.02 + r + 0.05, -r - 0.06, vz], [0.34, 0.34, 0.34], [0, Math.PI / 2, 0]);
  add(g, CYL, M.steel, [r + 0.02, 0.06, vz], [0.035, 0.24, 0.035]);
  return g;
}

/** Rectangular ventilation duct with slats. Runs along local Z. */
export function buildDuct(length = 4) {
  const M = mats(), g = new THREE.Group();
  add(g, BOX, M.duct, [0, 0, 0], [0.52, 0.34, length]);
  const n = Math.max(3, Math.round(length / 1.1));
  for (let i = 0; i < n; i++) {
    const z = -length / 2 + 0.3 + i * ((length - 0.6) / Math.max(1, n - 1));
    add(g, BOX, M.steelDark, [0, 0, z], [0.56, 0.38, 0.045]);
  }
  // bottom grille
  const gz = length * 0.18;
  add(g, BOX, M.steelDark, [0, -0.185, gz], [0.4, 0.03, 0.62]);
  for (let i = 0; i < 7; i++) add(g, BOX, M.pipe, [-0.16 + i * 0.053, -0.2, gz], [0.016, 0.02, 0.56]);
  // hanging rods
  for (const z of [-length * 0.32, length * 0.32]) for (const x of [-0.2, 0.2]) add(g, CYL, M.steelDark, [x, 0.34, z], [0.03, 0.5, 0.03]);
  return g;
}

/** Glowing emergency exit sign, facing local -Z. */
export function buildExitSign() {
  const M = mats(), g = new THREE.Group();
  add(g, BOX, M.steelDark, [0, 0, 0], [0.62, 0.24, 0.07]);
  const mat = signMaterial('EXIT', { w: 384, h: 144, size: 74, color: '#9dffb0', bg: '#0c3521', border: true });
  mat.emissive = new THREE.Color('#3bd071'); mat.emissiveMap = mat.map; mat.emissiveIntensity = 0.75;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.19), mat); face.position.set(0, 0, -0.037); g.add(face);
  add(g, BOX, M.steelDark, [-0.2, 0.16, 0], [0.025, 0.14, 0.025]); add(g, BOX, M.steelDark, [0.2, 0.16, 0], [0.025, 0.14, 0.025]);
  g.userData.light = { color: '#4be08a', intensity: 0.5 };
  return g;
}

/** Wall-mounted security camera with swivel bracket and LED. Faces local -Z. */
export function buildSecurityCamera() {
  const M = mats(), g = new THREE.Group();
  add(g, BOX, M.steelDark, [0, 0, 0.02], [0.14, 0.2, 0.06]);
  add(g, CYL, M.steel, [0, -0.02, -0.08], [0.045, 0.2, 0.045], [Math.PI / 2, 0, 0]);
  const head = new THREE.Group(); head.position.set(0, -0.02, -0.2); head.rotation.x = 0.24; g.add(head);
  add(head, BOX, M.white, [0, 0, 0], [0.2, 0.15, 0.34]);
  add(head, BOX, M.steelDark, [0, 0.085, 0.02], [0.24, 0.035, 0.4]);
  add(head, CYL, M.black, [0, 0, -0.18], [0.13, 0.08, 0.13], [Math.PI / 2, 0, 0]);
  add(head, CYL, M.glass, [0, 0, -0.215], [0.095, 0.02, 0.095], [Math.PI / 2, 0, 0]);
  add(head, SPH, M.ledRed, [0.065, 0.05, -0.17], [0.032, 0.032, 0.02]);
  g.userData.head = head;
  return g;
}

/** Red wall fire extinguisher with hose and gauge. */
export function buildFireExtinguisher() {
  const M = mats(), g = new THREE.Group();
  add(g, CYL, M.red, [0, 0, 0], [0.19, 0.46, 0.19]);
  add(g, SPH, M.red, [0, 0.23, 0], [0.19, 0.14, 0.19]);
  add(g, CYL, M.steelDark, [0, 0.32, 0], [0.07, 0.1, 0.07]);
  add(g, BOX, M.steelDark, [0.02, 0.37, 0], [0.2, 0.035, 0.05]);
  add(g, BOX, M.white, [0, 0.07, -0.095], [0.12, 0.1, 0.012]);
  add(g, CYL, M.black, [-0.12, 0.2, 0], [0.035, 0.32, 0.035], [0, 0, 0.35]);
  add(g, CYL, M.black, [-0.08, 0.32, 0], [0.025, 0.18, 0.025], [0, 0, -0.8]);
  add(g, BOX, M.steelDark, [0, -0.08, 0.09], [0.2, 0.06, 0.04]);
  return g;
}

/** Floor trash pile: bags, cans, papers. No collider (kept close to walls). */
export function buildTrashPile(seed = 1) {
  const built = buildPropCluster(PROP_MODELS.trash, seed);
  if (built) return built;
  const M = mats(), g = new THREE.Group();
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 233280 + 9301) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 4; i++) {
    const m = add(g, SPH, M.fabric, [(rnd() - 0.5) * 0.7, 0.14 + rnd() * 0.06, (rnd() - 0.5) * 0.6], [0.32 + rnd() * 0.2, 0.3 + rnd() * 0.14, 0.3 + rnd() * 0.16]);
    m.rotation.y = rnd() * 3;
  }
  for (let i = 0; i < 3; i++) add(g, CYL, i % 2 ? M.rust : M.steel, [(rnd() - 0.5) * 0.9, 0.06, (rnd() - 0.5) * 0.8], [0.075, 0.14, 0.075], [Math.PI / 2, 0, rnd() * 2]);
  for (let i = 0; i < 4; i++) add(g, BOX, M.paper, [(rnd() - 0.5) * 1.0, 0.012 + i * 0.004, (rnd() - 0.5) * 0.9], [0.22, 0.008, 0.3], [0, rnd() * 3, 0]);
  return g;
}

/** Broken furniture / rubble debris. */
export function buildDebrisPile(seed = 1) {
  const built = buildPropCluster(PROP_MODELS.debris, seed);
  if (built) return built;
  const M = mats(), g = new THREE.Group();
  let s = seed * 4271 + 7919;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < 7; i++) add(g, BOX, i % 3 === 0 ? M.woodDark : M.concrete || M.steelDark, [(rnd() - 0.5) * 0.9, 0.05 + rnd() * 0.1, (rnd() - 0.5) * 0.8], [0.16 + rnd() * 0.26, 0.08 + rnd() * 0.1, 0.14 + rnd() * 0.2], [rnd() * 0.6, rnd() * 3, rnd() * 0.5]);
  // snapped plank + bent pipe
  add(g, BOX, M.wood, [0.15, 0.1, 0.1], [0.95, 0.045, 0.16], [0.2, 0.5, 0.35]);
  add(g, CYL, M.rust, [-0.2, 0.09, -0.05], [0.035, 0.9, 0.035], [Math.PI / 2, 0, 0.7]);
  return g;
}

/** Wall-mounted electrical box with conduits and a warning lamp. */
export function buildElectricalBox() {
  const M = mats(), g = new THREE.Group();
  add(g, BOX, M.steelDark, [0, 0, 0], [0.5, 0.68, 0.16]);
  add(g, BOX, M.duct, [0, 0, -0.085], [0.42, 0.58, 0.03]);
  add(g, CYL, M.pipe, [-0.12, 0.52, 0], [0.045, 0.38, 0.045]);
  add(g, CYL, M.pipe, [0.12, 0.52, 0], [0.035, 0.38, 0.035]);
  add(g, CYL, M.pipeRust, [0.1, -0.52, 0], [0.04, 0.38, 0.04]);
  add(g, BOX, M.steel, [-0.11, 0.08, -0.105], [0.1, 0.24, 0.04]);
  add(g, BOX, M.steel, [0.11, 0.08, -0.105], [0.1, 0.24, 0.04]);
  add(g, SPH, M.ledAmber, [0, 0.22, -0.105], [0.05, 0.05, 0.03]);
  add(g, BOX, M.red, [0, -0.12, -0.105], [0.2, 0.12, 0.015]);
  return g;
}

/** Faded notice board / posters. Facing local -Z. */
export function buildNoticeBoard(seed = 1, label = 'SHELTER NOTICE') {
  const M = mats(), g = new THREE.Group();
  add(g, BOX, M.woodDark, [0, 0, 0.015], [1.25, 0.86, 0.045]);
  add(g, BOX, M.wood, [0, 0.46, -0.005], [1.33, 0.06, 0.07]);
  add(g, BOX, M.wood, [0, -0.46, -0.005], [1.33, 0.06, 0.07]);
  add(g, new THREE.PlaneGeometry(1.05, 0.3), signMaterial(label, { w: 512, h: 150, size: 46, color: '#d9cfb4', bg: 'rgba(28,24,19,0.94)' }), [0, 0.24, -0.011]);
  // pinned papers
  let s = seed * 733 + 11;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < 4; i++) {
    const w = 0.22 + rnd() * 0.12, h = 0.26 + rnd() * 0.1;
    add(g, BOX, M.paper, [-0.38 + i * 0.25 + rnd() * 0.05, -0.14 + rnd() * 0.1, -0.012], [w, h, 0.008], [0, 0, (rnd() - 0.5) * 0.24]);
    add(g, SPH, M.red, [-0.38 + i * 0.25 + rnd() * 0.05, 0.02 + rnd() * 0.04, -0.02], [0.022, 0.022, 0.014]);
  }
  return g;
}

/** Dark window with boards and broken glass shards. Mounted on a wall, facing local -Z. */
export function buildBrokenWindow(w = 1.5, h = 1.15) {
  const inst = makePart(w > 1.4 ? PROP_MODELS.window_large : PROP_MODELS.window_small, { lod: true, lodDist: 16 });
  if (inst) { const g = new THREE.Group(); g.add(inst); return g; }
  const M = mats(), g = new THREE.Group();
  add(g, BOX, M.woodDark, [0, 0, 0], [w + 0.18, h + 0.18, 0.1]);
  add(g, BOX, M.black, [0, 0, -0.045], [w, h, 0.04]);
  add(g, BOX, M.woodDark, [0, 0, -0.07], [0.06, h, 0.05]); add(g, BOX, M.woodDark, [0, 0, -0.07], [w, 0.06, 0.05]);
  // glass shards left in frame
  for (let i = 0; i < 5; i++) add(g, CONE, M.glass, [-w / 2 + 0.14 + i * (w / 5.5), h / 2 - 0.18 - (i % 2) * 0.08, -0.085], [0.32, 0.38, 0.01], [Math.PI, 0, (i - 2) * 0.22]);
  // nailed planks
  add(g, BOX, M.wood, [0.2, 0.12, -0.1], [w + 0.25, 0.16, 0.04], [0, 0, 0.19]);
  add(g, BOX, M.wood, [-0.1, -0.22, -0.11], [w + 0.2, 0.15, 0.04], [0, 0, -0.13]);
  // sill
  add(g, BOX, M.wood, [0, -h / 2 - 0.11, -0.07], [w + 0.3, 0.07, 0.2]);
  return g;
}

/** Ceiling vent grille. Faces local -Y (mounted on ceiling). */
export function buildCeilingVent() {
  const M = mats(), g = new THREE.Group();
  add(g, BOX, M.duct, [0, 0, 0], [0.72, 0.05, 0.72]);
  add(g, BOX, M.steelDark, [0, -0.035, 0], [0.62, 0.03, 0.62]);
  for (let i = 0; i < 7; i++) add(g, BOX, M.pipe, [-0.24 + i * 0.08, -0.055, 0], [0.035, 0.02, 0.54]);
  return g;
}

/** Overturned / broken chair or stool. */
export function buildBrokenChair() {
  const inst = makePart(PROP_MODELS.broken_chair, { lod: true, lodDist: 16 });
  if (inst) { const g = new THREE.Group(); g.add(inst); return g; }
  const M = mats(), g = new THREE.Group();
  add(g, BOX, M.wood, [0, 0.25, 0], [0.48, 0.06, 0.46], [0.2, 0, 0.3]);
  add(g, BOX, M.woodDark, [0.12, 0.56, 0.18], [0.46, 0.5, 0.055], [0.35, 0.2, 0.28]);
  for (const [x, z, r] of [[-0.2, 0.16, 0.25], [-0.16, -0.2, -0.3], [0.22, -0.12, 0.5]]) add(g, BOX, M.woodDark, [x, 0.14, z], [0.055, 0.34, 0.055], [r, 0, r * 0.7]);
  add(g, BOX, M.wood, [0.36, 0.035, -0.22], [0.5, 0.045, 0.07], [0, 0.5, 0]);
  return g;
}

/** Old mattress / abandoned bedding pile. */
export function buildOldMattress() {
  const inst = makePart(PROP_MODELS.old_mattress, { lod: true, lodDist: 16 });
  if (inst) { const g = new THREE.Group(); g.add(inst); return g; }
  const M = mats(), g = new THREE.Group();
  add(g, BOX, flat('#6d6a5c', { roughness: 0.96 }), [0, 0.11, 0], [0.95, 0.22, 1.85], [0, 0.1, 0]);
  add(g, BOX, flat('#57483c', { roughness: 0.97 }), [0.05, 0.25, 0.35], [0.9, 0.07, 1.0], [0.08, 0.15, 0.06]);
  add(g, BOX, flat('#84806f', { roughness: 0.95 }), [-0.08, 0.26, -0.62], [0.56, 0.12, 0.34], [0.1, 0.2, 0.2]);
  return g;
}

/** Wall stain / damage decal quad facing local -Z. */
export function buildWallStain(seed = 1) {
  const tex = decalTexture(seed % 3 === 0 ? 'scorch' : 'blood', seed % 2 ? '#3b1c14' : '#4d1410');
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1 + (seed % 4) * 0.22, 1.0 + (seed % 3) * 0.2), m);
  return mesh;
}

/** Compose a cluster of real GLB props (trash, debris). Returns null until models are loaded. */
function buildPropCluster(list, seed = 1) {
  if (!Array.isArray(list) || !list.length) return null;
  const g = new THREE.Group(); let s = seed * 733 + 17;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (const part of list) {
    const inst = makePart(part, { lod: true, lodDist: 15 });
    if (!inst) return null;
    inst.position.x += (rnd() - 0.5) * 0.3; inst.position.z += (rnd() - 0.5) * 0.3;
    inst.rotation.y += (rnd() - 0.5) * 0.6;
    g.add(inst);
  }
  return g;
}
