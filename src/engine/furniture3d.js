import * as THREE from 'three';
import { flat, getTexture } from './textures.js';
import { FURNITURE_MODELS, CONTAINER_MODELS } from '../data/modelRecipes.js';
import { makePart, findMaterial } from './models.js';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
const CYL8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const SPH = new THREE.SphereGeometry(0.5, 10, 8);
const CONE = new THREE.ConeGeometry(0.5, 1, 6);

function M(color, rough = 0.8, metal = 0.05) { return flat(color, { roughness: rough, metalness: metal }); }
function P(parent, geo, mat, pos, scale, rot) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos); m.scale.set(...scale); if (rot) m.rotation.set(...rot);
  parent.add(m); return m;
}

const MATS = {
  steelDark: M('#2c3136', 0.45, 0.72), steel: M('#596168', 0.4, 0.75), steelLight: M('#8a9299', 0.35, 0.8),
  black: M('#141618', 0.65, 0.3), rubber: M('#1d1f20', 0.9, 0.02), rust: M('#6e452d', 0.9, 0.25),
  wood: M('#6b4b2f', 0.85), woodDark: M('#3f2d1d', 0.85), cloth: M('#6b6a5f', 0.95), clothBlue: M('#3e4a57', 0.95),
  mattress: M('#b6b09c', 0.95), pillow: M('#ded8c8', 0.95), blanket: M('#5b3b34', 0.96), blanket2: M('#3d4a52', 0.96),
  red: M('#8f2b2a', 0.55, 0.3), white: M('#c8ccc7', 0.6, 0.1), green: M('#3c5c44', 0.8, 0.1),
  brass: M('#b08a42', 0.35, 0.82), gold: M('#c9a14a', 0.35, 0.85), concrete: M('#7c7c75', 0.95),
  screen: flat('#3d7f72', { emissive: '#3d7f72', emissiveIntensity: 0.65, roughness: 0.3 }),
  ledGreen: flat('#49e07c', { emissive: '#49e07c', emissiveIntensity: 1.0 }),
  ledRed: flat('#ff4b4b', { emissive: '#ff4b4b', emissiveIntensity: 1.0 }),
  ledAmber: flat('#ffb347', { emissive: '#ffb347', emissiveIntensity: 1.0 }),
};

function upTrim(g, level, w = 1.2, d = 0.8, y = 0.08) {
  if (level >= 2) P(g, BOX, MATS.steel, [0, y, 0], [w, 0.04, d]);
  if (level >= 3) { P(g, BOX, MATS.gold, [-w / 2, 0.3, 0], [0.03, 0.5, 0.03]); P(g, BOX, MATS.gold, [w / 2, 0.3, 0], [0.03, 0.5, 0.03]); }
}

// Tier dressing: every upgrade level gets a visibly different frame, plating and light package.
const TIER_PALETTE = ['#8a9299', '#4bb39c', '#c9a14a', '#9aa7b4', '#63d8f0', '#f0b24a'];
function tierDress(g, level, w = 1.55, d = 0.95) {
  if (level < 2) return;
  const col = TIER_PALETTE[Math.min(5, level - 2)];
  const frame = M(col, 0.35, 0.72);
  P(g, BOX, frame, [0, 0.035, 0], [w + 0.14, 0.055, d + 0.14]);
  if (level >= 3) for (const sx of [-1, 1]) for (const sz of [-1, 1]) P(g, BOX, frame, [sx * (w / 2), 0.52, sz * (d / 2 - 0.02)], [0.055, 0.96, 0.055]);
  if (level >= 4) {
    P(g, BOX, frame, [0, 1.22, d / 2 + 0.03], [w * 0.84, 0.26, 0.05]);
    P(g, BOX, flat('#63d8f0', { emissive: '#63d8f0', emissiveIntensity: 0.85 }), [0, 1.22, d / 2 + 0.062], [w * 0.58, 0.045, 0.02]);
    for (const sx of [-1, 1]) P(g, BOX, frame, [sx * (w / 2 + 0.02), 0.8, 0], [0.05, 0.6, d * 0.7]);
  }
  if (level >= 5) {
    const ti = M('#b9c8d6', 0.22, 0.9);
    for (const sx of [-1, 1]) P(g, CYL, ti, [sx * (w / 2), 0.9, -d / 2 + 0.04], [0.075, 1.62, 0.075]);
    P(g, BOX, ti, [0, 1.78, -d / 2 + 0.04], [w * 0.92, 0.07, 0.07]);
    P(g, BOX, flat('#63d8f0', { emissive: '#63d8f0', emissiveIntensity: 0.9 }), [0, 1.7, d / 2 + 0.07], [w * 0.72, 0.04, 0.03]);
  }
  if (level >= 7) {
    const fins = Math.min(6, level - 6);
    const finMat = M('#e8b04c', 0.3, 0.85);
    for (let i = 0; i < fins; i++) {
      const sx = i % 2 ? 1 : -1, k = Math.floor(i / 2);
      P(g, BOX, finMat, [sx * (w / 2 + 0.08 + k * 0.07), 1.2 + k * 0.12, 0.2 - k * 0.2], [0.05, 0.9 + k * 0.15, 0.3]);
    }
  }
}

// Shared workshop / machine building blocks.
function legFrame(g, w, d, h, mat = MATS.steelDark, topMat = null) {
  P(g, BOX, topMat || MATS.steel, [0, h, 0], [w, 0.09, d]);
  for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) for (const z of [-d / 2 + 0.08, d / 2 - 0.08]) P(g, BOX, mat, [x, h / 2, z], [0.075, h, 0.075]);
  P(g, BOX, mat, [0, h * 0.42, d / 2 - 0.08], [w - 0.16, 0.06, 0.06]);
}
function indicator(g, x, y, z, col = 'ledGreen', scale = 0.1) {
  const mat = MATS[col].clone();
  P(g, SPH, mat, [x, y, z], [scale, scale, scale]);
  return mat;
}
function screenBox(g, x, y, z, w, h, mat) {
  P(g, BOX, MATS.black, [x, y, z + 0.03], [w + 0.06, h + 0.06, 0.09]);
  P(g, BOX, mat, [x, y, z - 0.025], [w, h, 0.025]);
}
function pipeStack(g, x, y, z, mat = MATS.steel, n = 3, h = 0.6) {
  for (let i = 0; i < n; i++) P(g, CYL, i % 2 ? mat : MATS.rust, [x, y + i * 0.16, z], [0.11, h, 0.11], [Math.PI / 2, 0, 0]);
}
function buildBenchBase(g, topMat, w = 1.7, d = 0.9, h = 0.86) {
  legFrame(g, w, d, h, MATS.steelDark, topMat);
  P(g, BOX, MATS.steelDark, [0, h * 0.28, 0.1], [w - 0.3, 0.05, d - 0.34]);
}


/** Build a real-model furniture piece from the Quaternius recipes. Returns null when a model is not ready. */
function buildModelFurniture(type, level, recipe) {
  const g = new THREE.Group(); const fx = {};
  let host = g;
  if (type === 'trap') { host = new THREE.Group(); g.add(host); fx.base = host; }
  for (const part of recipe.parts || []) {
    if ((part.min || 1) > level || level > (part.max || 99)) continue;
    const inst = makePart(part);
    if (!inst) return null;
    host.add(inst);
  }
  if (host.children.length === 0) return null;
  if (recipe.screenMat) { const m = findMaterial(g, recipe.screenMat); if (m) fx.screens = m; }
  if (recipe.screen && recipe.screen[3] > 0) {
    const [x, y, z, w, h] = recipe.screen; const sm = MATS.screen.clone();
    P(g, BOX, sm, [x, y, z], [w, h, 0.02]); fx.screens = sm;
  }
  if (recipe.indicator) {
    const col = recipe.indicatorColor || '#49e07c';
    const im = flat(col, { emissive: col, emissiveIntensity: 0.9, roughness: 0.35 });
    P(g, SPH, im, recipe.indicator, [0.09, 0.09, 0.09]); fx.indicator = im;
  }
  return { g, fx };
}

/** Build a real-model loot container. Returns null when a model is not ready. */
function buildModelContainer(type, recipe) {
  const g = new THREE.Group();
  for (const part of recipe.parts || []) { const inst = makePart(part, { lod: true, lodDist: 16 }); if (!inst) return null; g.add(inst); }
  if (!g.children.length) return null;
  const glowMat = flat('#49e07c', { emissive: '#49e07c', emissiveIntensity: 0.25, roughness: 0.4 });
  g.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(g);
  const gx = THREE.MathUtils.clamp(bb.max.x * 0.55, 0.12, 0.6), gy = bb.max.y * 0.55, gz = bb.min.z - 0.015;
  P(g, SPH, glowMat, [gx, gy, gz], [0.07, 0.07, 0.07]);
  g.userData = { type, openers: [], opened: false, glowMat };
  return g;
}

// ============================================================ STATION DRESSING
// Real-model stations get extra procedural hardware around their GLB parts: a proper desk or bench
// shell, a live screen, keyboard keys, glassware, axles and meshing gear wheels.
const BRONZE = M('#b0723c', 0.45, 0.55);

function beam(parent, a, b, r, mat, seg = 8) {
  const A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]);
  const len = Math.max(0.001, A.distanceTo(B));
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  parent.add(m); return m;
}

/** Toothed gear wheel facing +Z: hub, rim, crossed spokes and teeth. */
function gearWheel(parent, x, y, z, r, thick, teeth, mat, faceY = 0) {
  const grp = new THREE.Group(); grp.position.set(x, y, z); if (faceY) grp.rotation.y = faceY; parent.add(grp);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.24, r * 0.24, thick * 1.7, 12), mat); hub.rotation.x = Math.PI / 2; grp.add(hub);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.66, r * 0.2, 6, 20), mat); grp.add(rim);
  for (let i = 0; i < 2; i++) { const sp = new THREE.Mesh(BOX, mat); sp.scale.set(r * 0.8, r * 0.13, thick * 0.7); sp.rotation.z = i * Math.PI / 2; grp.add(sp); }
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2; const t = new THREE.Mesh(BOX, mat);
    t.scale.set(r * 0.2, r * 0.24, thick); t.position.set(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92, 0); t.rotation.z = a; grp.add(t);
  }
  return grp;
}

function flask(parent, x, y, z, r, liquid, mat = MATS.white) {
  P(parent, SPH, mat, [x, y + r, z], [r * 2, r * 2, r * 2]);
  P(parent, CYL, mat, [x, y + r * 2.3, z], [r * 0.7, r * 1.2, r * 0.7]);
  P(parent, SPH, liquid, [x, y + r * 0.9, z], [r * 1.5, r * 1.2, r * 1.5]);
}

function decorateComputerDesk(g, fx, level) {
  // Ops desk shell: wooden top, steel frame, modesty panel, cable tray and a PC tower.
  P(g, BOX, MATS.wood, [0, 0.763, 0], [1.8, 0.054, 0.86]);
  P(g, BOX, MATS.steelDark, [0, 0.735, 0], [1.84, 0.022, 0.9]);
  for (const sx of [-1, 1]) {
    P(g, BOX, MATS.steelDark, [sx * 0.84, 0.36, 0.34], [0.055, 0.72, 0.055]);
    P(g, BOX, MATS.steelDark, [sx * 0.84, 0.36, -0.34], [0.055, 0.72, 0.055]);
    P(g, BOX, MATS.steel, [sx * 0.84, 0.1, 0], [0.05, 0.045, 0.72]);
  }
  P(g, BOX, MATS.steelDark, [0, 0.5, 0.4], [1.66, 0.42, 0.03]);
  P(g, BOX, MATS.steelDark, [0, 0.7, 0.4], [1.62, 0.035, 0.1]);
  P(g, BOX, MATS.black, [0.56, 0.27, 0.06], [0.24, 0.48, 0.46]);
  P(g, BOX, MATS.steelDark, [0.56, 0.52, 0.06], [0.26, 0.03, 0.48]);
  P(g, BOX, flat('#35e0b0', { emissive: '#35e0b0', emissiveIntensity: 0.9 }), [0.56, 0.36, -0.174], [0.03, 0.3, 0.012]);
  for (let i = 0; i < 3; i++) P(g, BOX, MATS.steel, [0.49 + i * 0.06, 0.44, -0.174], [0.04, 0.012, 0.012]);
  // Widescreen monitor on a steel neck, with dark terminal panels on the screen.
  const sm = flat('#2fd8a8', { emissive: '#2fd8a8', emissiveIntensity: 0.95, roughness: 0.22 });
  P(g, BOX, MATS.black, [0.08, 0.8, 0.16], [0.4, 0.022, 0.22]);
  beam(g, [0.08, 0.8, 0.2], [0.08, 1.0, 0.24], 0.03, MATS.steelDark);
  P(g, BOX, MATS.black, [0.08, 1.26, 0.2], [0.98, 0.6, 0.05]);
  P(g, BOX, MATS.steelDark, [0.08, 1.26, 0.235], [0.86, 0.48, 0.03]);
  P(g, BOX, sm, [0.08, 1.27, 0.172], [0.9, 0.5, 0.012]);
  const uiMat = flat('#0c3b30', { roughness: 0.5 });
  P(g, BOX, uiMat, [0.08, 1.44, 0.164], [0.86, 0.055, 0.012]);
  for (let i = 0; i < 5; i++) P(g, BOX, uiMat, [-0.26 + i * 0.09, 1.27 - i * 0.012, 0.164], [0.055, 0.11 + i * 0.05, 0.012]);
  P(g, BOX, uiMat, [0.3, 1.31, 0.164], [0.18, 0.26, 0.012]);
  fx.screens = sm;
  const led = flat('#49e07c', { emissive: '#49e07c', emissiveIntensity: 1 });
  P(g, SPH, led, [0.5, 0.985, 0.17], [0.032, 0.032, 0.032]); fx.indicator = led;
  // Keyboard with real key rows, mouse pad and mouse, mug, desk lamp, cables.
  P(g, BOX, MATS.black, [0.08, 0.802, -0.16], [0.58, 0.024, 0.2]);
  const keys = new THREE.InstancedMesh(BOX, MATS.steelLight, 44);
  const km = new THREE.Matrix4(); const kq = new THREE.Quaternion(); const ks = new THREE.Vector3(0.036, 0.014, 0.03); const kp = new THREE.Vector3();
  let ki = 0;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 11; c++) { kp.set(-0.11 + c * 0.038, 0.821, -0.219 + r * 0.041); km.compose(kp, kq, ks); keys.setMatrixAt(ki++, km); }
  keys.instanceMatrix.needsUpdate = true; keys.castShadow = false; g.add(keys);
  P(g, BOX, MATS.clothBlue, [0.56, 0.792, -0.16], [0.26, 0.008, 0.24]);
  P(g, SPH, MATS.black, [0.56, 0.815, -0.16], [0.075, 0.05, 0.11]);
  P(g, CYL, MATS.white, [0.7, 0.845, 0.04], [0.09, 0.105, 0.09]);
  P(g, CYL, MATS.rust, [0.7, 0.872, 0.04], [0.076, 0.03, 0.076]);
  P(g, new THREE.TorusGeometry(0.035, 0.009, 6, 12), MATS.white, [0.746, 0.845, 0.04], [1, 1, 1]);
  P(g, CYL, MATS.steelDark, [0.74, 0.8, 0.32], [0.15, 0.022, 0.15]);
  beam(g, [0.74, 0.81, 0.32], [0.62, 1.2, 0.27], 0.012, MATS.steel);
  beam(g, [0.62, 1.2, 0.27], [0.46, 1.38, 0.06], 0.012, MATS.steel);
  P(g, CONE, MATS.steelDark, [0.44, 1.34, 0.02], [0.16, 0.14, 0.16], [0.9, 0, 0.2]);
  P(g, SPH, flat('#ffe3a8', { emissive: '#ffd27a', emissiveIntensity: 0.9 }), [0.43, 1.29, -0.01], [0.07, 0.07, 0.07]);
  beam(g, [0.08, 1.02, 0.26], [0.22, 0.8, 0.36], 0.012, MATS.rubber);
  beam(g, [0.22, 0.8, 0.36], [0.5, 0.5, 0.36], 0.012, MATS.rubber);
  beam(g, [0.5, 0.5, 0.36], [0.56, 0.42, 0.18], 0.012, MATS.rubber);
  if (level >= 2) { // headset and a spare drive on the desk
    P(g, new THREE.TorusGeometry(0.085, 0.014, 6, 16, Math.PI), MATS.black, [-0.62, 1.02, 0.06], [1, 1, 1], [0, Math.PI / 2, 0]);
    P(g, CYL, MATS.rubber, [-0.6, 0.9, 0.0], [0.07, 0.04, 0.07], [0, 0, Math.PI / 2]);
    P(g, CYL, MATS.rubber, [-0.6, 0.9, 0.12], [0.07, 0.04, 0.07], [0, 0, Math.PI / 2]);
    P(g, BOX, MATS.steelDark, [-0.16, 0.8, 0.02], [0.16, 0.022, 0.26]);
  }
}

function decorateResearchBench(g, fx, level) {
  // White lab bench on a steel cabinet with drawers, legs and a reagent shelf.
  P(g, BOX, MATS.white, [0, 0.87, 0], [1.76, 0.06, 0.9]);
  P(g, BOX, MATS.steelDark, [0, 0.837, 0], [1.8, 0.025, 0.94]);
  P(g, BOX, MATS.steelDark, [0, 0.42, 0.02], [1.64, 0.8, 0.78]);
  P(g, BOX, MATS.black, [0, 0.035, 0.02], [1.5, 0.07, 0.7]);
  for (const sx of [-1, 1]) P(g, BOX, MATS.white, [sx * 0.84, 0.45, 0.02], [0.035, 0.76, 0.8]);
  for (let i = 0; i < 3; i++) {
    P(g, BOX, MATS.steelLight, [-0.52 + i * 0.52, 0.62, -0.375], [0.47, 0.22, 0.022]);
    P(g, BOX, MATS.steel, [-0.52 + i * 0.52, 0.68, -0.392], [0.2, 0.022, 0.022]);
  }
  for (const sx of [-1, 1]) P(g, BOX, MATS.steel, [sx * 0.8, 1.28, 0.4], [0.05, 0.76, 0.05]);
  P(g, BOX, MATS.white, [0, 1.64, 0.32], [1.66, 0.045, 0.3]);
  P(g, BOX, flat('#7fe6ff', { emissive: '#7fe6ff', emissiveIntensity: 0.9 }), [0, 1.605, 0.25], [1.5, 0.018, 0.03]);
  for (let i = 0; i < 6; i++) {
    const col = ['#49e07c', '#4bd6c8', '#c979e8', '#e8c14a', '#ff8f5a'][i % 5];
    P(g, CYL, MATS.white, [-0.66 + i * 0.2, 1.72, 0.32], [0.07, 0.13 + (i % 3) * 0.03, 0.07]);
    P(g, CYL, flat(col, { emissive: col, emissiveIntensity: 0.45, roughness: 0.3 }), [-0.66 + i * 0.2, 1.71, 0.32], [0.056, 0.075, 0.056]);
  }
  // Data screen on a steel pole, with dark readout panels.
  const sm = flat('#35d0c0', { emissive: '#35d0c0', emissiveIntensity: 0.92, roughness: 0.24 });
  beam(g, [-0.34, 0.9, 0.34], [-0.34, 1.12, 0.32], 0.028, MATS.steelDark);
  P(g, BOX, MATS.black, [-0.34, 1.34, 0.26], [0.6, 0.4, 0.045]);
  P(g, BOX, sm, [-0.34, 1.34, 0.232], [0.54, 0.34, 0.012]);
  const uiMat = flat('#0b3a34', { roughness: 0.5 });
  P(g, BOX, uiMat, [-0.34, 1.45, 0.224], [0.5, 0.05, 0.012]);
  for (let i = 0; i < 4; i++) P(g, BOX, uiMat, [-0.5 + i * 0.11, 1.33 - i * 0.01, 0.224], [0.07, 0.12 + i * 0.035, 0.012]);
  P(g, BOX, uiMat, [-0.12, 1.31, 0.224], [0.14, 0.16, 0.012]);
  fx.screens = sm;
  const led = flat('#49e07c', { emissive: '#49e07c', emissiveIntensity: 1 });
  P(g, SPH, led, [-0.08, 1.165, 0.232], [0.032, 0.032, 0.032]); fx.indicator = led;
  // Microscope on a weighted base.
  P(g, BOX, MATS.black, [0.24, 0.922, -0.04], [0.2, 0.045, 0.26]);
  beam(g, [0.24, 0.94, 0.06], [0.24, 1.3, 0.08], 0.026, MATS.steelLight);
  beam(g, [0.24, 1.32, 0.08], [0.24, 1.2, -0.06], 0.026, MATS.steelLight);
  P(g, CYL, MATS.steel, [0.24, 1.1, -0.09], [0.05, 0.2, 0.05], [0.35, 0, 0]);
  P(g, CYL, MATS.black, [0.24, 1.19, -0.035], [0.036, 0.09, 0.036], [0.35, 0, 0]);
  P(g, BOX, MATS.steel, [0.24, 1.0, -0.09], [0.16, 0.015, 0.16]);
  P(g, CYL, MATS.steelDark, [0.15, 1.03, 0.0], [0.05, 0.03, 0.05], [0, 0, Math.PI / 2]);
  // Glassware and sample rack.
  flask(g, -0.62, 0.9, -0.2, 0.085, flat('#63e08a', { emissive: '#63e08a', emissiveIntensity: 0.6, roughness: 0.3 }));
  flask(g, -0.44, 0.9, -0.26, 0.06, flat('#5fc8ff', { emissive: '#5fc8ff', emissiveIntensity: 0.6, roughness: 0.3 }));
  P(g, BOX, MATS.woodDark, [-0.18, 0.925, -0.28], [0.26, 0.05, 0.09]);
  for (let i = 0; i < 4; i++) {
    const col = ['#49e07c', '#e8c14a', '#c979e8', '#ff8f5a'][i];
    P(g, CYL, MATS.white, [-0.27 + i * 0.06, 0.99, -0.28], [0.032, 0.11 + (i % 2) * 0.03, 0.032]);
    P(g, CYL, flat(col, { emissive: col, emissiveIntensity: 0.5, roughness: 0.3 }), [-0.27 + i * 0.06, 0.965, -0.28], [0.026, 0.05, 0.026]);
  }
  P(g, BOX, MATS.white, [0.13, 0.912, -0.24], [0.24, 0.014, 0.3], [0, 0.14, 0]);
  P(g, BOX, MATS.steel, [0.13, 0.925, -0.36], [0.12, 0.02, 0.05], [0, 0.14, 0]);
  for (let i = 0; i < 4; i++) P(g, BOX, MATS.steelLight, [0.1 + i * 0.02, 0.921, -0.3 + i * 0.02], [0.16, 0.006, 0.012], [0, 0.14, 0]);
  if (level >= 2) { // sample fridge with green glow on the right
    P(g, BOX, MATS.white, [0.82, 1.12, 0.2], [0.14, 0.46, 0.44]);
    P(g, BOX, MATS.steelDark, [0.81, 1.12, 0.0], [0.1, 0.34, 0.04]);
    P(g, BOX, flat('#63e08a', { emissive: '#63e08a', emissiveIntensity: 0.5, roughness: 0.3 }), [0.805, 1.12, -0.024], [0.07, 0.24, 0.012]);
  }
  if (level >= 3) { // overhead light bar on a gantry
    for (const sx of [-1, 1]) beam(g, [sx * 0.7, 0.9, 0.5], [sx * 0.7, 1.98, 0.36], 0.02, MATS.steelLight);
    P(g, BOX, MATS.steel, [0, 1.98, 0.34], [1.46, 0.05, 0.08]);
    P(g, BOX, flat('#dff6ff', { emissive: '#cfefff', emissiveIntensity: 0.85 }), [0, 1.95, 0.32], [1.3, 0.028, 0.1]);
  }
}

function decorateGearBench(g, fx, level) {
  // Steel workbench with wood edge, lower shelf, red toolbox, pegboard and a gear drive plate.
  P(g, BOX, MATS.steel, [0, 0.865, 0], [1.78, 0.07, 0.92]);
  P(g, BOX, MATS.woodDark, [0, 0.86, -0.47], [1.78, 0.05, 0.025]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P(g, BOX, MATS.steelDark, [sx * 0.82, 0.415, sz * 0.38], [0.08, 0.83, 0.08]);
  P(g, BOX, MATS.steelDark, [0, 0.26, 0], [1.66, 0.035, 0.78]);
  P(g, BOX, MATS.steelDark, [0, 0.76, 0.44], [1.66, 0.14, 0.035]);
  P(g, BOX, MATS.red, [-0.36, 0.41, 0.04], [0.52, 0.27, 0.34]);
  P(g, BOX, MATS.steelDark, [-0.36, 0.555, 0.04], [0.54, 0.03, 0.36]);
  P(g, BOX, MATS.steel, [-0.36, 0.6, -0.14], [0.2, 0.03, 0.03]);
  P(g, BOX, MATS.woodDark, [0, 1.42, 0.45], [1.64, 0.8, 0.04]);
  P(g, BOX, MATS.steelDark, [0, 1.06, 0.46], [1.66, 0.05, 0.06]);
  for (let i = 0; i < 4; i++) {
    const x = 0.28 + i * 0.16;
    P(g, BOX, MATS.steelLight, [x, 1.5, 0.42], [0.035, 0.36 - i * 0.03, 0.035]);
    P(g, CYL, MATS.steelLight, [x, 1.7 - i * 0.015, 0.42], [0.08, 0.035, 0.08], [Math.PI / 2, 0, 0]);
  }
  P(g, BOX, MATS.steelLight, [-0.62, 1.56, 0.42], [0.24, 0.045, 0.035]);
  P(g, CYL, MATS.wood, [-0.62, 1.36, 0.42], [0.045, 0.36, 0.045]);
  // Gear drive: steel plate, axles and a brass wheel meshing with the real bronze gear.
  P(g, BOX, MATS.steelDark, [-0.34, 1.16, 0.19], [0.66, 0.56, 0.035]);
  P(g, BOX, MATS.steelDark, [-0.34, 0.94, 0.16], [0.74, 0.07, 0.24]);
  gearWheel(g, -0.06, 1.05, 0.05, 0.115, 0.055, 10, BRONZE);
  P(g, CYL, MATS.steel, [-0.36, 1.11, 0.13], [0.07, 0.16, 0.07], [Math.PI / 2, 0, 0]);
  P(g, CYL, MATS.steel, [-0.06, 1.05, 0.13], [0.06, 0.16, 0.06], [Math.PI / 2, 0, 0]);
  P(g, CYL, MATS.steelLight, [-0.36, 1.11, 0.06], [0.11, 0.045, 0.11], [Math.PI / 2, 0, 0]);
  P(g, CYL, MATS.steelLight, [-0.06, 1.05, 0.06], [0.085, 0.04, 0.085], [Math.PI / 2, 0, 0]);
  // Vise at the front left, bolts tray and a loose wrench.
  P(g, BOX, MATS.steelDark, [-0.62, 0.935, -0.24], [0.26, 0.07, 0.3]);
  P(g, BOX, MATS.steel, [-0.62, 1.02, -0.3], [0.2, 0.12, 0.08]);
  P(g, BOX, MATS.steel, [-0.62, 1.02, -0.18], [0.2, 0.12, 0.08]);
  beam(g, [-0.62, 1.0, -0.34], [-0.62, 0.86, -0.48], 0.014, MATS.steelLight);
  P(g, BOX, MATS.steelDark, [-0.06, 0.91, -0.31], [0.3, 0.03, 0.18]);
  for (let i = 0; i < 6; i++) P(g, CYL, MATS.brass, [-0.16 + (i % 3) * 0.07, 0.935, -0.34 + Math.floor(i / 3) * 0.07], [0.04, 0.035, 0.04]);
  P(g, BOX, MATS.steelLight, [-0.94 + 0.56, 0.915, -0.3], [0.24, 0.02, 0.04], [0, 0.4, 0]);
  P(g, CYL, MATS.steelLight, [0.02, 0.915, -0.36], [0.07, 0.02, 0.07], [Math.PI / 2, 0, 0]);
  const led = flat('#ffb347', { emissive: '#ffb347', emissiveIntensity: 1 });
  P(g, SPH, led, [0.74, 1.78, 0.42], [0.06, 0.06, 0.06]); fx.indicator = led;
  P(g, BOX, MATS.steelDark, [0.74, 1.72, 0.44], [0.16, 0.1, 0.06]);
  if (level >= 2) { // idler gear next to the big wheel
    gearWheel(g, -0.54, 1.32, 0.05, 0.07, 0.045, 8, BRONZE);
    P(g, CYL, MATS.steel, [-0.54, 1.32, 0.13], [0.04, 0.16, 0.04], [Math.PI / 2, 0, 0]);
  }
  if (level >= 3) { // drawer unit under the bench
    P(g, BOX, MATS.steelDark, [0.42, 0.44, 0.04], [0.56, 0.72, 0.56]);
    for (let i = 0; i < 3; i++) { P(g, BOX, MATS.steel, [0.42, 0.2 + i * 0.23, -0.25], [0.5, 0.19, 0.025]); P(g, BOX, MATS.steelLight, [0.42, 0.24 + i * 0.23, -0.27], [0.2, 0.02, 0.02]); }
  }
}

function decorateElectronicsBench(g, fx, level) {
  // Steel bench, anti-static mat, oscilloscope shelf, soldering station, boards and a gear motor pair.
  P(g, BOX, MATS.steel, [0, 0.865, 0], [1.78, 0.07, 0.92]);
  P(g, BOX, MATS.steelDark, [0, 0.86, -0.47], [1.78, 0.05, 0.025]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P(g, BOX, MATS.steelDark, [sx * 0.82, 0.415, sz * 0.38], [0.08, 0.83, 0.08]);
  P(g, BOX, MATS.steelDark, [0, 0.26, 0], [1.66, 0.035, 0.78]);
  P(g, BOX, flat('#1f3a33', { roughness: 0.92 }), [0.06, 0.907, -0.1], [1.24, 0.014, 0.56]);
  P(g, BOX, flat('#2f5a4c', { roughness: 0.9 }), [0.06, 0.912, -0.37], [1.24, 0.012, 0.03]);
  for (const sx of [-1, 1]) P(g, BOX, MATS.steel, [sx * 0.78, 1.1, 0.36], [0.05, 0.42, 0.05]);
  P(g, BOX, MATS.steel, [0, 1.3, 0.32], [1.62, 0.04, 0.34]);
  // Oscilloscope with live screen and knobs.
  P(g, BOX, MATS.steelDark, [-0.34, 1.55, 0.3], [0.66, 0.44, 0.32]);
  P(g, BOX, MATS.black, [-0.44, 1.55, 0.135], [0.46, 0.34, 0.025]);
  const sm = flat('#3fe0b8', { emissive: '#3fe0b8', emissiveIntensity: 0.9, roughness: 0.25 });
  P(g, BOX, sm, [-0.44, 1.55, 0.112], [0.4, 0.28, 0.012]);
  fx.screens = sm;
  const uiMat = flat('#0b3530', { roughness: 0.5 });
  P(g, BOX, uiMat, [-0.44, 1.62, 0.104], [0.36, 0.035, 0.01]);
  for (let i = 0; i < 4; i++) P(g, BOX, uiMat, [-0.58 + i * 0.09, 1.52 + (i % 2) * 0.03, 0.104], [0.05, 0.12 - (i % 2) * 0.04, 0.01]);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) P(g, CYL, MATS.steelLight, [-0.04 + i * 0.09, 1.64 - j * 0.16, 0.135], [0.05, 0.03, 0.05], [Math.PI / 2, 0, 0]);
  const led = flat('#49e07c', { emissive: '#49e07c', emissiveIntensity: 1 });
  P(g, SPH, led, [-0.07, 1.4, 0.135], [0.03, 0.03, 0.03]); fx.indicator = led;
  // Soldering station and iron.
  P(g, BOX, MATS.steelDark, [0.44, 0.94, 0.1], [0.2, 0.08, 0.16]);
  P(g, BOX, MATS.steel, [0.44, 0.985, 0.1], [0.14, 0.015, 0.1]);
  P(g, CYL, MATS.steelLight, [0.44, 1.03, 0.03], [0.035, 0.11, 0.035]);
  beam(g, [0.44, 1.02, 0.03], [0.32, 1.16, -0.06], 0.016, MATS.red);
  beam(g, [0.32, 1.16, -0.06], [0.4, 1.02, 0.0], 0.007, MATS.steelLight);
  P(g, CYL, MATS.black, [0.54, 0.94, 0.04], [0.04, 0.04, 0.04]);
  // Circuit boards on the mat with chips, caps and wires to the scope.
  P(g, BOX, flat('#1f6b3a', { roughness: 0.6 }), [0.1, 0.921, -0.12], [0.34, 0.014, 0.24]);
  for (let i = 0; i < 4; i++) P(g, BOX, MATS.black, [-0.04 + i * 0.08, 0.936, -0.12 - (i % 2) * 0.05], [0.07, 0.022, 0.05]);
  for (let i = 0; i < 4; i++) P(g, CYL, MATS.steelLight, [-0.02 + i * 0.07, 0.94, -0.02], [0.03, 0.03, 0.03]);
  P(g, BOX, MATS.brass, [0.0, 0.93, -0.22], [0.26, 0.008, 0.02]);
  beam(g, [-0.22, 1.36, 0.14], [-0.04, 1.1, 0.06], 0.008, MATS.red);
  beam(g, [-0.04, 1.1, 0.06], [0.06, 0.94, -0.1], 0.008, MATS.red);
  beam(g, [-0.2, 1.36, 0.14], [0.02, 1.06, 0.04], 0.008, MATS.black);
  beam(g, [0.02, 1.06, 0.04], [0.16, 0.94, -0.14], 0.008, MATS.black);
  // Gear motor: steel bracket and a small brass wheel meshing with the real gear.
  P(g, BOX, MATS.steelDark, [-0.28, 1.0, 0.25], [0.34, 0.3, 0.08]);
  gearWheel(g, -0.2, 0.98, 0.16, 0.06, 0.04, 8, BRONZE);
  P(g, CYL, MATS.steelDark, [-0.36, 0.98, 0.25], [0.1, 0.24, 0.1], [Math.PI / 2, 0, 0]);
  // Magnifier lamp.
  P(g, CYL, MATS.steelDark, [0.74, 0.91, 0.3], [0.13, 0.02, 0.13]);
  beam(g, [0.74, 0.92, 0.3], [0.66, 1.32, 0.26], 0.012, MATS.steel);
  beam(g, [0.66, 1.32, 0.26], [0.5, 1.42, 0.06], 0.012, MATS.steel);
  P(g, new THREE.TorusGeometry(0.11, 0.014, 8, 20), MATS.steel, [0.48, 1.38, 0.02], [1, 1, 1], [0.9, 0, 0.15]);
  P(g, new THREE.TorusGeometry(0.11, 0.014, 8, 20), MATS.steel, [0.48, 1.38, 0.02], [0.96, 0.96, 0.96], [0.9, 0, 0.15]);
  // Wire spools at the front right.
  for (let i = 0; i < 3; i++) {
    const col = [MATS.red, MATS.black, MATS.steelLight][i];
    P(g, CYL, col, [0.62 + i * 0.07, 0.94, -0.22 + (i % 2) * 0.05], [0.075, 0.05, 0.075]);
  }
  if (level >= 2) { // parts drawer stack under the bench
    P(g, BOX, MATS.steelDark, [-0.44, 0.44, 0.04], [0.5, 0.72, 0.56]);
    for (let i = 0; i < 4; i++) { P(g, BOX, MATS.steel, [-0.44, 0.16 + i * 0.18, -0.25], [0.44, 0.14, 0.025]); P(g, BOX, MATS.steelLight, [-0.44, 0.18 + i * 0.18, -0.27], [0.16, 0.02, 0.02]); }
  }
  if (level >= 3) { // second display beside the scope
    P(g, BOX, MATS.black, [0.36, 1.5, 0.2], [0.4, 0.3, 0.04]);
    P(g, BOX, sm, [0.36, 1.5, 0.176], [0.35, 0.25, 0.012]);
    P(g, BOX, MATS.steelDark, [0.36, 1.33, 0.22], [0.06, 0.12, 0.06]);
  }
}

function decorateModelFurniture(type, g, fx, level) {
  if (type === 'computer') decorateComputerDesk(g, fx, level);
  else if (type === 'research_lab') decorateResearchBench(g, fx, level);
  else if (type === 'mechanical_bench') decorateGearBench(g, fx, level);
  else if (type === 'electronics_bench') decorateElectronicsBench(g, fx, level);
  else return;
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
}

/** Build a piece of room furniture. Local origin sits on the floor in the middle of its slot. Front faces -Z. */
export function buildFurnitureMesh(type, level = 1, item = null) {
  const modelRecipe = FURNITURE_MODELS[type];
  if (modelRecipe) {
    const built = buildModelFurniture(type, level, modelRecipe);
    if (built) {
      decorateModelFurniture(type, built.g, built.fx, level);
      built.g.userData = { ...built.fx, type, level };
      return built.g;
    }
  }
  const g = new THREE.Group();
  const fx = {};
  switch (type) {
    case 'bed': {
      P(g, BOX, MATS.woodDark, [0, 0.2, 0], [1.14, 0.12, 2.04]); // timber frame
      P(g, BOX, MATS.steelDark, [0, 0.26, 0], [1.02, 0.1, 1.92]);
      for (const x of [-0.46, 0.46]) for (const z of [-0.88, 0.88]) P(g, BOX, MATS.steelDark, [x, 0.1, z], [0.07, 0.2, 0.07]);
      P(g, BOX, MATS.mattress, [0, 0.4, 0], [1.0, 0.24, 1.86]);
      P(g, BOX, MATS.mattress, [0, 0.535, -0.68], [0.86, 0.03, 0.46]); // quilted pad
      P(g, BOX, MATS.pillow, [0, 0.56, -0.68], [0.8, 0.15, 0.4], [0.08, 0, 0]);
      P(g, BOX, MATS.blanket, [0, 0.54, 0.26], [1.03, 0.09, 1.16]);
      P(g, BOX, level >= 2 ? MATS.blanket2 : MATS.blanket, [0, 0.595, 0.62], [1.04, 0.035, 0.34]); // folded top sheet
      P(g, BOX, MATS.cloth, [0, 0.545, -0.3], [1.04, 0.08, 0.2]);
      P(g, BOX, MATS.woodDark, [0, 0.62, -1.02], [1.16, 1.05, 0.08]); // headboard
      P(g, BOX, MATS.wood, [0, 1.02, -1.05], [1.2, 0.11, 0.12]);
      for (const x of [-0.42, 0, 0.42]) P(g, BOX, MATS.wood, [x, 0.66, -1.07], [0.22, 0.5, 0.03]);
      P(g, BOX, MATS.steelDark, [0, 0.32, 0.99], [1.14, 0.4, 0.08]); // footboard
      P(g, BOX, MATS.wood, [0, 0.5, 1.02], [1.16, 0.07, 0.11]);
      if (level >= 2) { P(g, BOX, MATS.woodDark, [0.72, 0.32, -0.55], [0.36, 0.52, 0.42]); P(g, BOX, MATS.brass, [0.72, 0.62, -0.55], [0.1, 0.1, 0.1]); P(g, CYL, MATS.brass, [0.72, 0.74, -0.55], [0.04, 0.2, 0.04]); P(g, SPH, MATS.ledAmber.clone(), [0.72, 0.86, -0.55], [0.17, 0.17, 0.17]); }
      if (level >= 3) { for (const x of [-0.52, 0.52]) for (const z of [-0.98, 0.98]) P(g, BOX, MATS.steel, [x, 1.25, z], [0.055, 2.5, 0.055]); P(g, BOX, MATS.clothBlue, [0, 2.42, 0], [1.15, 0.07, 2.05]); P(g, BOX, MATS.blanket2, [0.52, 1.25, 0], [0.04, 1.8, 1.4]); }
      upTrim(g, level, 1.1, 1.9, 0.5);
      break;
    }
    case 'melee_bench': {
      P(g, BOX, MATS.wood, [0, 0.86, 0], [1.7, 0.09, 0.88]);
      P(g, BOX, MATS.steelDark, [0, 0.78, 0], [1.62, 0.06, 0.8]);
      for (const x of [-0.75, 0.75]) for (const z of [-0.34, 0.34]) P(g, BOX, MATS.steelDark, [x, 0.42, z], [0.075, 0.84, 0.075]);
      P(g, BOX, MATS.steelDark, [0, 0.3, 0.34], [1.45, 0.05, 0.05]);
      P(g, BOX, MATS.woodDark, [0, 1.45, 0.36], [1.72, 0.95, 0.07]); // tool pegboard
      P(g, BOX, MATS.steel, [0.52, 0.98, -0.04], [0.26, 0.2, 0.2]); // vice
      P(g, BOX, MATS.steelDark, [0.52, 1.06, -0.04], [0.36, 0.05, 0.08]);
      P(g, CYL, MATS.steel, [-0.48, 1.04, 0.12], [0.26, 0.09, 0.26], [Math.PI / 2, 0, 0]); // grinder wheel
      P(g, BOX, MATS.rust, [-0.48, 0.97, 0.2], [0.2, 0.12, 0.14]);
      P(g, BOX, MATS.red, [0.02, 0.95, 0.24], [0.3, 0.07, 0.12]); // hammer
      P(g, CYL, MATS.wood, [0.02, 0.96, 0.06], [0.035, 0.34, 0.035], [Math.PI / 2, 0, 0]);
      P(g, CYL, MATS.steel, [-0.3, 0.95, 0.1], [0.04, 0.6, 0.04], [Math.PI / 2, 0, 0.1]);
      P(g, CYL, MATS.steel, [0.74, 0.93, 0.05], [0.05, 0.7, 0.05], [Math.PI / 2, 0, 0.08]);
      for (let i = 0; i < 4; i++) P(g, BOX, MATS.steelDark, [-0.6 + i * 0.28, 1.5, 0.3], [0.035, 0.45 + (i % 2) * 0.15, 0.035]);
      if (level >= 2) { P(g, BOX, MATS.rust, [-0.55, 0.91, -0.25], [0.35, 0.06, 0.22]); P(g, CYL, MATS.steel, [0.12, 1.27, 0.29], [0.3, 0.05, 0.3], [Math.PI / 2, 0, 0]); }
      if (level >= 3) { P(g, BOX, MATS.steel, [0, 1.98, 0.3], [1.72, 0.07, 0.45]); for (let i = -2; i <= 2; i++) P(g, BOX, MATS.steelLight, [i * 0.32, 2.06, 0.3], [0.04, 0.12, 0.4]); }
      upTrim(g, level, 1.6, 0.75, 0.04);
      break;
    }
    case 'armory': {
      P(g, BOX, MATS.woodDark, [0, 1.25, 0.36], [1.9, 2.0, 0.28]); // back board
      P(g, BOX, MATS.steel, [0, 1.28, 0.2], [1.82, 1.86, 0.04]);
      P(g, BOX, MATS.wood, [0, 0.86, -0.04], [1.8, 0.09, 0.78]); // bench
      P(g, BOX, MATS.steelDark, [0, 0.78, -0.04], [1.72, 0.07, 0.7]);
      for (const x of [-0.8, 0.8]) for (const z of [-0.32, 0.28]) P(g, BOX, MATS.steelDark, [x, 0.42, z], [0.07, 0.84, 0.07]);
      // silhouettes of long guns on the board
      for (let i = 0; i < 4; i++) {
        const x = -0.66 + i * 0.44, yy = 1.52;
        P(g, BOX, MATS.black, [x, yy, 0.13], [0.07, 0.05, 0.52], [0, 0, i % 2 ? 0.18 : -0.12]);
        P(g, BOX, MATS.black, [x + (i % 2 ? 0.04 : -0.03), yy - 0.06, 0.27], [0.16, 0.26, 0.06], [0, 0, i % 2 ? 0.18 : -0.12]);
        P(g, BOX, MATS.black, [x, yy, -0.02], [0.1, 0.2, 0.06], [0, 0, i % 2 ? 0.18 : -0.12]);
        P(g, BOX, MATS.steelDark, [x, yy + 0.22, 0.14], [0.08, 0.03, 0.05]);
      }
      P(g, BOX, MATS.green, [-0.55, 0.99, -0.12], [0.36, 0.2, 0.26]); // ammo cans
      P(g, BOX, MATS.green, [-0.22, 0.97, -0.2], [0.3, 0.16, 0.22]);
      P(g, BOX, MATS.steel, [0.45, 0.95, -0.1], [0.4, 0.12, 0.3]); // parts tray
      P(g, CYL, MATS.brass, [0.36, 1.02, -0.1], [0.06, 0.16, 0.06], [0, 0, 0.3]);
      P(g, CYL, MATS.brass, [0.48, 1.02, -0.12], [0.05, 0.2, 0.05], [0, 0, -0.2]);
      P(g, BOX, MATS.ledGreen, [0.82, 2.15, 0.14], [0.05, 0.03, 0.02]);
      if (level >= 2) { P(g, BOX, MATS.steel, [0, 2.35, 0.25], [1.9, 0.12, 0.5]); P(g, BOX, MATS.red, [-0.45, 2.48, 0.24], [0.5, 0.16, 0.36]); }
      if (level >= 3) { P(g, BOX, MATS.gold, [0, 2.47, 0.02], [1.94, 0.05, 0.05]); P(g, BOX, MATS.black, [0.6, 2.44, 0.24], [0.6, 0.06, 0.32]); P(g, CYL, MATS.steelLight, [-0.86, 1.25, 0.02], [0.1, 1.9, 0.1]); }
      upTrim(g, level, 1.7, 0.7, 0.04);
      break;
    }
    case 'storage': {
      P(g, BOX, MATS.steelDark, [0, 0.95, 0.05], [1.35, 1.9, 0.62]);
      for (const x of [-0.34, 0.34]) {
        P(g, BOX, MATS.steel, [x, 0.97, -0.28], [0.62, 1.7, 0.045]);
        for (let i = 0; i < 3; i++) P(g, BOX, MATS.black, [x, 1.55 - i * 0.08, -0.31], [0.36, 0.025, 0.015]);
        P(g, BOX, MATS.steelLight, [x + (x < 0 ? 0.23 : -0.23), 0.95, -0.325], [0.035, 0.18, 0.035]);
      }
      P(g, BOX, MATS.brass, [0, 1.12, -0.33], [0.12, 0.14, 0.035]); // lock plate
      P(g, BOX, MATS.steelDark, [0, 1.95, 0.05], [1.45, 0.08, 0.7]);
      P(g, BOX, MATS.rust, [0.38, 2.14, 0.08], [0.5, 0.3, 0.42]); // box on top
      P(g, BOX, MATS.steel, [-0.3, 2.08, 0.06], [0.46, 0.2, 0.36]);
      if (level >= 2) P(g, BOX, MATS.wood, [0.82, 0.36, 0.12], [0.34, 0.7, 0.46]); // side crate
      if (level >= 3) { P(g, BOX, MATS.steel, [-0.82, 0.5, 0.12], [0.34, 0.96, 0.48]); P(g, BOX, MATS.gold, [0, 1.38, -0.34], [0.2, 0.05, 0.02]); }
      upTrim(g, level, 1.3, 0.6, 0.05);
      break;
    }
    case 'generator': {
      P(g, BOX, MATS.steelDark, [0, 0.12, 0], [1.5, 0.24, 0.85]); // skid base
      for (const x of [-0.62, 0.62]) P(g, BOX, MATS.steelDark, [x, 0.2, 0], [0.12, 0.4, 0.9]);
      P(g, BOX, MATS.steel, [0, 0.68, 0.05], [1.2, 0.78, 0.62]); // engine block
      P(g, BOX, MATS.rust, [-0.45, 0.6, -0.3], [0.36, 0.5, 0.16]);
      P(g, CYL, MATS.steel, [0.08, 0.92, 0.02], [0.5, 0.22, 0.5]); // flywheel
      P(g, CYL, MATS.steelDark, [0.08, 0.92, -0.14], [0.28, 0.3, 0.28], [Math.PI / 2, 0, 0]);
      P(g, CYL, MATS.rust, [0.55, 1.25, 0.2], [0.11, 0.95, 0.11]); // exhaust
      P(g, CYL, MATS.steelDark, [0.55, 1.76, 0.2], [0.16, 0.16, 0.16]);
      P(g, BOX, MATS.red, [-0.45, 1.18, 0.05], [0.5, 0.36, 0.5]); // fuel tank
      P(g, CYL, MATS.brass, [-0.45, 1.39, 0.05], [0.09, 0.07, 0.09]);
      // copper coils
      for (let i = 0; i < 4; i++) P(g, CYL, MATS.brass, [-0.22 + i * 0.2, 1.1, -0.28], [0.11, 0.44, 0.11], [0, 0, 0]);
      const ind = P(g, SPH, MATS.ledGreen.clone(), [0.86, 1.08, -0.28], [0.1, 0.1, 0.1]);
      P(g, BOX, MATS.steelDark, [0.82, 1.05, -0.22], [0.26, 0.3, 0.2]);
      // control panel: status screen, output gauge, fuel cap and warning lamp
      const gscr = MATS.screen.clone();
      P(g, BOX, MATS.steelDark, [0.3, 1.0, -0.36], [0.42, 0.28, 0.05]);
      P(g, BOX, gscr, [0.3, 1.0, -0.39], [0.34, 0.2, 0.02]);
      P(g, CYL, MATS.brass, [0.62, 0.98, -0.38], [0.15, 0.03, 0.15], [Math.PI / 2, 0, 0]);
      P(g, BOX, MATS.ledRed, [0.62, 1.0, -0.41], [0.02, 0.1, 0.012]);
      P(g, CYL, MATS.steelLight, [-0.45, 1.45, 0.05], [0.13, 0.06, 0.13]);
      fx.screens = gscr;
      fx.indicator = ind.material;
      P(g, CYL, MATS.black, [0.9, 0.3, 0], [0.3, 0.12, 0.3], [0, 0, Math.PI / 2]); // wheel/starter
      if (level >= 2) { P(g, CYL, MATS.steel, [-0.05, 1.36, 0.16], [0.11, 1.0, 0.11]); P(g, CYL, MATS.brass, [-0.05, 1.25, 0.16], [0.24, 0.34, 0.24]); }
      if (level >= 3) { P(g, BOX, MATS.gold, [0, 1.15, -0.34], [0.7, 0.06, 0.04]); P(g, CYL, MATS.steel, [0.42, 1.45, -0.22], [0.08, 0.6, 0.08]); P(g, BOX, MATS.steel, [0, 2.0, 0.1], [1.5, 0.08, 0.95]); for (const x of [-0.7, 0.7]) P(g, BOX, MATS.steelDark, [x, 1.6, 0.1], [0.07, 0.8, 0.07]); }
      upTrim(g, level, 1.4, 0.8, 0.05);
      break;
    }
    case 'med_station': {
      P(g, BOX, MATS.white, [0, 1.15, 0.28], [1.15, 1.9, 0.48]); // cabinet
      P(g, BOX, MATS.red, [0, 0.88, 0.02], [0.34, 0.1, 0.03]); P(g, BOX, MATS.red, [0, 0.88, 0.02], [0.1, 0.34, 0.03]);
      P(g, BOX, MATS.steelLight, [-0.3, 1.6, 0.0], [0.5, 0.42, 0.05]); P(g, BOX, MATS.steelLight, [0.3, 1.6, 0.0], [0.5, 0.42, 0.05]);
      P(g, BOX, MATS.steel, [0, 1.82, 0.02], [1.2, 0.08, 0.55]);
      P(g, BOX, MATS.steel, [0.2, 0.77, -0.28], [0.9, 0.06, 0.52]); // tray table
      P(g, BOX, MATS.steelDark, [0.55, 0.38, -0.28], [0.06, 0.75, 0.44]);
      P(g, CYL, MATS.white, [0.05, 0.86, -0.3], [0.14, 0.16, 0.14]); P(g, BOX, MATS.red, [0.05, 0.95, -0.3], [0.08, 0.02, 0.02]);
      P(g, BOX, MATS.steelLight, [-0.18, 0.83, -0.2], [0.2, 0.05, 0.11], [0, 0.3, 0]);
      const lamp = P(g, SPH, MATS.ledGreen.clone(), [0, 2.16, 0.02], [0.14, 0.07, 0.14]);
      fx.indicator = lamp.material;
      if (level >= 2) { P(g, CYL, MATS.steelLight, [-0.68, 1.45, 0.05], [0.04, 2.4, 0.04]); P(g, BOX, MATS.steelLight, [-0.62, 2.64, 0.02], [0.12, 0.05, 0.05]); P(g, CYL, MATS.white, [-0.4, 2.35, -0.04], [0.12, 0.28, 0.12]); }
      if (level >= 3) { P(g, BOX, MATS.white, [-0.86, 0.9, 0.14], [0.2, 1.8, 1.0], [0, 0, 0]); P(g, BOX, MATS.clothBlue, [-0.86, 0.72, -0.24], [0.22, 0.16, 0.4]); P(g, BOX, MATS.steelLight, [0, 2.15, 0.02], [1.3, 0.06, 0.6]); }
      upTrim(g, level, 1.1, 0.5, 0.05);
      break;
    }
    case 'security': {
      P(g, BOX, MATS.steelDark, [0, 0.8, 0], [1.6, 0.08, 0.78]); // desk
      P(g, BOX, MATS.wood, [0, 0.84, 0], [1.68, 0.06, 0.84]);
      P(g, BOX, MATS.steelDark, [-0.72, 0.4, 0], [0.08, 0.8, 0.7]); P(g, BOX, MATS.steelDark, [0.72, 0.4, 0], [0.08, 0.8, 0.7]);
      P(g, BOX, MATS.steelDark, [0, 1.48, 0.22], [1.7, 1.15, 0.14]); // back board
      const screens = [];
      const screenMat = MATS.screen.clone();
      for (let i = 0; i < 3; i++) {
        const x = -0.48 + i * 0.48;
        P(g, BOX, MATS.black, [x, 1.3 + (i === 1 ? 0.14 : 0), 0.02], [0.48, 0.34, 0.1]);
        screens.push(P(g, BOX, screenMat, [x, 1.3 + (i === 1 ? 0.14 : 0), -0.035], [0.41, 0.27, 0.02]));
        P(g, BOX, MATS.black, [x, 1.1, 0.08], [0.1, 0.16, 0.1]);
      }
      P(g, BOX, MATS.black, [0.1, 0.9, -0.2], [0.62, 0.04, 0.22]); // keyboard
      P(g, BOX, MATS.steel, [-0.5, 0.97, -0.12], [0.22, 0.12, 0.16]); // radio
      P(g, CYL, MATS.black, [-0.6, 1.25, -0.15], [0.025, 0.55, 0.025]); P(g, SPH, MATS.ledRed.clone(), [-0.6, 1.54, -0.15], [0.045, 0.045, 0.045]);
      P(g, BOX, MATS.white, [-0.64, 0.9, -0.32], [0.24, 0.025, 0.26]); // paper map
      fx.screens = screenMat;
      if (level >= 2) { const s2 = screenMat; P(g, BOX, MATS.black, [0.78, 1.7, 0.05], [0.3, 0.42, 0.1]); P(g, BOX, s2, [0.78, 1.7, -0.005], [0.25, 0.35, 0.02]); P(g, CYL, MATS.steel, [-0.7, 0.42, 0.25], [0.32, 0.7, 0.32]); }
      if (level >= 3) { P(g, BOX, MATS.steel, [0, 1.0, -0.02], [1.8, 0.06, 0.95]); for (const x of [-0.82, 0.82]) for (let i = 0; i < 4; i++) P(g, CYL, MATS.steelLight, [x, 1.05, -0.3 + i * 0.2], [0.033, 0.22, 0.033]); }
      upTrim(g, level, 1.5, 0.75, 0.05);
      break;
    }
    case 'turret': {
      // tripod and base
      const head = new THREE.Group(); head.position.set(0, 1.3, 0.05); g.add(head);
      for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; P(g, CYL, MATS.steelDark, [Math.cos(a) * 0.28, 0.36, Math.sin(a) * 0.28], [0.055, 0.82, 0.055], [Math.sin(a) * 0.42, 0, Math.cos(a) * 0.42]); }
      P(g, CYL, MATS.steel, [0, 0.85, 0.08], [0.2, 0.2, 0.2]); P(g, CYL, MATS.steelDark, [0, 1.06, 0.08], [0.15, 0.36, 0.15]);
      P(g, BOX, MATS.steelDark, [0, 0.02, 0.02], [0.75, 0.07, 0.75]);
      // head
      P(head, BOX, MATS.steel, [0, 0.04, 0], [0.42, 0.32, 0.48]);
      P(head, BOX, MATS.steelLight, [-0.18, 0.04, 0], [0.06, 0.24, 0.4]); P(head, BOX, MATS.steelLight, [0.18, 0.04, 0], [0.06, 0.24, 0.4]);
      P(head, CYL, MATS.black, [-0.09, 0.07, -0.48], [0.065, 0.68, 0.065], [Math.PI / 2, 0, 0]);
      P(head, CYL, MATS.black, [0.09, 0.07, -0.48], [0.065, 0.68, 0.065], [Math.PI / 2, 0, 0]);
      P(head, CYL, MATS.steelDark, [-0.09, 0.07, -0.82], [0.095, 0.12, 0.095], [Math.PI / 2, 0, 0]);
      P(head, CYL, MATS.steelDark, [0.09, 0.07, -0.82], [0.095, 0.12, 0.095], [Math.PI / 2, 0, 0]);
      P(head, BOX, MATS.steelDark, [0, 0.2, 0.1], [0.24, 0.09, 0.28]); // optic box
      const eye = P(head, SPH, MATS.ledRed.clone(), [0, 0.2, -0.11], [0.068, 0.068, 0.04]);
      P(head, BOX, MATS.red, [0.24, 0.05, 0.04], [0.08, 0.16, 0.2]);
      P(head, CYL, MATS.brass, [-0.29, 0.02, 0.08], [0.16, 0.28, 0.16], [Math.PI / 2, 0, 0]);
      P(head, BOX, MATS.brass, [-0.24, 0.13, 0.08], [0.06, 0.03, 0.16]); // ammo belt hint
      if (level >= 2) { P(head, BOX, MATS.steel, [0, 0.1, -0.3], [0.62, 0.42, 0.06], [-0.15, 0, 0]); P(head, BOX, MATS.gold, [0, 0.29, -0.24], [0.46, 0.04, 0.04]); }
      if (level >= 3) { P(head, CYL, MATS.steelDark, [0, 0.06, -0.86], [0.14, 0.3, 0.14], [Math.PI / 2, 0, 0]); P(head, BOX, MATS.red, [0, 0.24, -0.06], [0.34, 0.06, 0.3]); }
      fx.head = head; fx.indicator = eye.material;
      break;
    }
    case 'trap': {
      const base = new THREE.Group(); g.add(base);
      P(base, CYL, MATS.steelDark, [0, 0.035, 0], [0.62, 0.06, 0.62]);
      P(base, CYL, MATS.rust, [0, 0.07, 0], [0.3, 0.03, 0.3]); P(base, CYL, MATS.brass, [0, 0.1, 0], [0.15, 0.06, 0.15]);
      for (let side = -1; side <= 1; side += 2) {
        const jaw = new THREE.Group(); jaw.position.set(0, 0.07, side * 0.26); base.add(jaw);
        P(jaw, BOX, MATS.steel, [0, 0.02, side * 0.1], [0.9, 0.035, 0.06]);
        P(jaw, BOX, MATS.steel, [-0.42, 0.02, 0], [0.06, 0.035, 0.26]);
        P(jaw, BOX, MATS.steel, [0.42, 0.02, 0], [0.06, 0.035, 0.26]);
        for (let i = 0; i < 7; i++) P(jaw, CONE, MATS.steelLight, [-0.36 + i * 0.12, 0.04, side * 0.08], [0.055, 0.16, 0.055], [side * -1.05, 0, 0]);
      }
      P(g, CYL, MATS.steel, [0, 0.08, -0.44], [0.03, 0.42, 0.03], [0, 0, Math.PI / 2]);
      P(g, CYL, MATS.red, [0, 0.08, 0.44], [0.03, 0.42, 0.03], [0, 0, Math.PI / 2]);
      if (level >= 2) { for (let i = 0; i < 5; i++) P(g, CONE, MATS.steelLight, [-0.32 + i * 0.16, 0.1, 0], [0.06, 0.2, 0.06]); }
      if (level >= 3) { P(g, BOX, MATS.gold, [0, 0.09, -0.36], [0.2, 0.025, 0.04]); P(g, BOX, MATS.ledRed, [0.36, 0.1, 0.36], [0.06, 0.04, 0.06]); }
      fx.base = base;
      break;
    }
    case 'barricade': {
      P(g, BOX, MATS.steel, [0, 0.5, 0], [1.5, 1.0, 0.14]);
      P(g, BOX, MATS.rust, [0, 1.15, 0.02], [1.46, 0.5, 0.12]);
      P(g, BOX, MATS.woodDark, [-0.6, 0.65, -0.09], [0.14, 1.5, 0.06], [0, 0, 0.5]); P(g, BOX, MATS.woodDark, [0.6, 0.65, -0.09], [0.14, 1.5, 0.06], [0, 0, -0.5]);
      P(g, BOX, MATS.woodDark, [0, 0.65, -0.1], [1.5, 0.13, 0.06], [0, 0, 0]);
      for (let i = 0; i < 5; i++) P(g, SPH, MATS.cloth, [-0.56 + i * 0.28, 0.16, -0.28], [0.36, 0.3, 0.36]);
      P(g, BOX, MATS.steelDark, [-0.64, 0.9, -0.1], [0.18, 0.18, 0.05]); P(g, BOX, MATS.steelDark, [0.64, 0.9, -0.1], [0.18, 0.18, 0.05]);
      if (level >= 2) { P(g, BOX, MATS.steel, [0, 1.58, 0.02], [1.5, 0.36, 0.13]); for (let i = 0; i < 4; i++) P(g, CONE, MATS.steelLight, [-0.5 + i * 0.34, 1.86, 0.02], [0.1, 0.22, 0.1]); }
      if (level >= 3) { P(g, BOX, MATS.gold, [0, 1.2, -0.08], [1.5, 0.07, 0.04]); P(g, BOX, MATS.steel, [0.86, 0.7, 0.0], [0.14, 1.4, 0.8]); P(g, BOX, MATS.steel, [-0.86, 0.7, 0.0], [0.14, 1.4, 0.8]); }
      upTrim(g, level, 1.3, 0.5, 0.03);
      break;
    }
    case 'stove': {
      P(g, BOX, MATS.steelDark, [0, 0.45, 0], [1.15, 0.7, 0.72]); // counter body
      P(g, BOX, MATS.steel, [0, 0.82, 0], [1.22, 0.07, 0.78]);
      P(g, BOX, MATS.black, [0, 0.2, -0.36], [0.9, 0.06, 0.03]); P(g, BOX, MATS.brass, [-0.36, 0.62, -0.37], [0.1, 0.05, 0.03]);
      P(g, CYL, MATS.black, [-0.25, 0.9, -0.05], [0.44, 0.1, 0.44]); // burner
      P(g, CYL, MATS.steel, [-0.25, 1.02, -0.05], [0.48, 0.26, 0.48]); // pot
      P(g, CYL, MATS.brass, [-0.25, 1.18, -0.05], [0.52, 0.045, 0.52]);
      P(g, CYL, MATS.steelDark, [-0.25, 1.24, -0.05], [0.05, 0.14, 0.05]);
      P(g, CYL, MATS.red, [0.38, 1.03, 0.12], [0.2, 0.38, 0.2]); P(g, CYL, MATS.steelDark, [0.38, 1.24, 0.12], [0.08, 0.08, 0.08]);
      P(g, BOX, MATS.white, [0.32, 0.88, -0.18], [0.32, 0.05, 0.28]); P(g, CYL, MATS.steelLight, [0.26, 0.93, -0.18], [0.2, 0.025, 0.2]);
      const glowM = flat('#ff9c4a', { emissive: '#ff7b2a', emissiveIntensity: 0.9 });
      const flame = P(g, CYL, glowM, [-0.25, 0.87, -0.05], [0.26, 0.06, 0.26]);
      fx.flame = flame;
      if (level >= 2) { P(g, CYL, MATS.black, [0.36, 0.9, 0.0], [0.32, 0.1, 0.32]); P(g, CYL, MATS.steelDark, [0.36, 0.97, 0.0], [0.32, 0.06, 0.32]); P(g, BOX, MATS.wood, [0, 0.66, -0.37], [1.02, 0.25, 0.03]); }
      if (level >= 3) { P(g, BOX, MATS.steel, [0, 1.42, 0.26], [1.15, 1.0, 0.2]); P(g, BOX, MATS.wood, [0, 1.4, 0.1], [1.0, 0.06, 0.28]); P(g, CYL, MATS.steelDark, [-0.3, 1.56, 0.1], [0.16, 0.26, 0.16]); P(g, CYL, MATS.steelDark, [0.0, 1.56, 0.1], [0.16, 0.26, 0.16]); P(g, CYL, MATS.brass, [0.3, 1.54, 0.1], [0.14, 0.2, 0.14]); }
      upTrim(g, level, 1.1, 0.7, 0.05);
      break;
    }
    case 'armor_stand': {
      P(g, CYL, MATS.steelDark, [0, 0.05, 0], [0.6, 0.08, 0.6]); P(g, CYL, MATS.steel, [0, 0.65, 0], [0.06, 1.2, 0.06]);
      P(g, BOX, MATS.black, [0, 1.22, 0], [0.56, 0.62, 0.3]); // torso form
      P(g, SPH, MATS.black, [0, 1.58, 0], [0.28, 0.26, 0.28]); // neck/head form
      P(g, BOX, MATS.steel, [0, 1.28, -0.17], [0.5, 0.48, 0.09]); // chest plate
      P(g, BOX, MATS.steel, [-0.31, 1.42, -0.02], [0.16, 0.18, 0.4], [0, 0, 0.35]); P(g, BOX, MATS.steel, [0.31, 1.42, -0.02], [0.16, 0.18, 0.4], [0, 0, -0.35]);
      P(g, SPH, MATS.steel, [0, 1.73, 0], [0.3, 0.25, 0.33]); // helmet
      P(g, BOX, MATS.black, [0, 1.66, -0.15], [0.24, 0.06, 0.06]);
      P(g, BOX, MATS.woodDark, [0.62, 0.7, 0.1], [0.36, 1.3, 0.28]); // locker rail
      P(g, BOX, MATS.clothBlue, [0.62, 0.95, -0.04], [0.34, 0.42, 0.1]);
      P(g, SPH, MATS.steel, [0.62, 1.55, 0.1], [0.26, 0.22, 0.28]);
      P(g, BOX, MATS.accentPlate || MATS.steelDark, [-0.6, 0.55, 0.16], [0.3, 0.52, 0.42]); // crate
      const topLight = P(g, SPH, MATS.ledAmber, [0, 1.95, 0], [0.09, 0.06, 0.09]);
      if (level >= 2) { P(g, CYL, MATS.steel, [-0.62, 1.05, 0.12], [0.44, 0.08, 0.44]); P(g, BOX, MATS.steel, [0.62, 1.22, -0.04], [0.34, 0.1, 0.07]); }
      if (level >= 3) { P(g, BOX, MATS.gold, [0, 1.53, -0.19], [0.52, 0.06, 0.07]); P(g, BOX, MATS.steel, [0, 1.06, -0.2], [0.44, 0.26, 0.08]); P(g, SPH, MATS.steel, [0.78, 1.8, 0.1], [0.26, 0.24, 0.3]); P(g, BOX, MATS.red, [-0.63, 0.98, -0.12], [0.3, 0.24, 0.14]); }
      upTrim(g, level, 1.15, 0.7, 0.04);
      break;
    }
    case 'mechanical_bench': {
      buildBenchBase(g, MATS.steel, 1.75, 0.92);
      P(g, BOX, MATS.woodDark, [0, 1.75, 0.36], [1.7, 1.1, 0.07]);
      for (let i = 0; i < 4; i++) P(g, BOX, MATS.steelLight, [-0.6 + i * 0.4, 1.82, 0.3], [0.07, 0.36 + (i % 2) * 0.2, 0.05]);
      P(g, BOX, MATS.steel, [-0.55, 1.0, 0.05], [0.3, 0.3, 0.34]); P(g, CYL, MATS.steelLight, [-0.42, 1.12, -0.1], [0.16, 0.42, 0.16], [Math.PI / 2, 0, 0]);
      P(g, CYL, MATS.brass, [0.42, 1.06, 0.05], [0.34, 0.18, 0.34]); P(g, CYL, MATS.steelDark, [0.42, 1.26, 0.05], [0.2, 0.2, 0.2]);
      P(g, BOX, MATS.steelDark, [0.85, 0.35, 0.1], [0.5, 0.7, 0.6]); P(g, CYL, MATS.red, [0.85, 1.02, 0.1], [0.12, 0.28, 0.12], [0, 0, Math.PI / 2]);
      P(g, CYL, MATS.rust, [0.1, 0.95, -0.24], [0.08, 1.0, 0.08], [0, 0, Math.PI / 2]);
      fx.indicator = indicator(g, 0.78, 1.2, -0.32);
      break;
    }
    case 'foundry': {
      P(g, BOX, MATS.steelDark, [0, 0.12, 0], [1.7, 0.24, 1.0]);
      P(g, BOX, MATS.rust, [0, 0.85, 0.12], [1.3, 1.3, 0.78]);
      P(g, BOX, MATS.steel, [0, 1.52, 0.12], [1.42, 0.14, 0.9]);
      const heat = flat('#ff8a3a', { emissive: '#ff6a1c', emissiveIntensity: 1.0 });
      P(g, BOX, MATS.black, [0, 0.82, -0.28], [0.8, 0.62, 0.06]); P(g, BOX, heat, [0, 0.82, -0.315], [0.62, 0.46, 0.02]);
      P(g, CYL, MATS.steelDark, [-0.45, 2.3, 0.3], [0.24, 1.5, 0.24]); P(g, CYL, MATS.rust, [-0.45, 3.08, 0.3], [0.34, 0.22, 0.34]);
      P(g, BOX, MATS.steel, [0.42, 1.75, 0.2], [0.6, 0.34, 0.56]); P(g, CYL, MATS.brass, [0.42, 2.02, 0.2], [0.2, 0.32, 0.2]);
      P(g, CYL, MATS.rust, [0.78, 0.55, -0.12], [0.08, 0.8, 0.08]);
      P(g, BOX, MATS.steelDark, [-0.35, 0.6, -0.62], [0.56, 0.14, 0.06]);
      for (let i = 0; i < 3; i++) P(g, BOX, heat, [-0.6 + i * 0.24, 1.68, -0.3], [0.12, 0.1, 0.12]);
      fx.indicator = indicator(g, -0.62, 1.38, -0.32, 'ledAmber');
      break;
    }
    case 'fab_bench': {
      P(g, BOX, MATS.steelDark, [0, 0.15, 0], [1.85, 0.3, 1.0]);
      P(g, BOX, MATS.steel, [0, 0.86, 0], [1.7, 0.1, 0.9]);
      for (const sx of [-1, 1]) P(g, CYL, MATS.steelLight, [sx * 0.82, 1.4, 0.36], [0.07, 2.2, 0.07]);
      P(g, BOX, MATS.steelLight, [0, 2.5, 0.36], [1.72, 0.08, 0.1]);
      P(g, BOX, MATS.steelDark, [0, 2.32, 0.36], [0.3, 0.3, 0.3]);
      P(g, CYL, MATS.steel, [-0.22, 1.95, 0.36], [0.09, 0.7, 0.09], [0.5, 0, 0.4]); P(g, CYL, MATS.steelLight, [0.1, 1.65, 0.1], [0.08, 0.8, 0.08], [0.9, 0, -0.5]);
      P(g, CYL, MATS.brass, [0.42, 1.45, -0.1], [0.13, 0.24, 0.13]);
      const holo = flat('#63d8f0', { emissive: '#63d8f0', emissiveIntensity: 0.85 });
      P(g, BOX, holo, [0.15, 0.98, 0.05], [0.5, 0.03, 0.5]);
      const h2 = P(g, BOX, holo, [0.15, 1.3, 0.05], [0.34, 0.34, 0.34]); h2.material = holo.clone(); h2.material.transparent = true; h2.material.opacity = 0.28;
      P(g, BOX, MATS.steelLight, [-0.55, 1.05, 0.05], [0.35, 0.05, 0.55]); P(g, BOX, MATS.steelLight, [-0.55, 1.13, 0.05], [0.3, 0.04, 0.5]);
      fx.indicator = indicator(g, 0.72, 1.5, -0.34);
      break;
    }
    case 'electronics_bench': {
      buildBenchBase(g, MATS.steelDark, 1.75, 0.92);
      const sm = MATS.screen.clone();
      screenBox(g, -0.48, 1.32, 0.28, 0.46, 0.32, sm); screenBox(g, 0.04, 1.42, 0.28, 0.46, 0.4, sm); screenBox(g, 0.56, 1.3, 0.28, 0.42, 0.3, sm);
      P(g, BOX, MATS.steelDark, [0.5, 0.98, 0.02], [0.48, 0.2, 0.3]);
      const scope = flat('#7fe6b0', { emissive: '#7fe6b0', emissiveIntensity: 0.6 });
      P(g, BOX, scope, [0.5, 1.09, -0.12], [0.3, 0.12, 0.03]);
      P(g, CYL, MATS.red, [-0.52, 0.98, 0.06], [0.09, 0.2, 0.09]); P(g, CYL, MATS.steelLight, [-0.52, 1.12, 0.06], [0.025, 0.24, 0.025], [0.6, 0, 0.2]);
      for (let i = 0; i < 6; i++) P(g, BOX, i % 2 ? MATS.red : MATS.steelLight, [-0.62 + i * 0.06, 0.9, -0.3], [0.035, 0.035, 0.46]);
      P(g, BOX, MATS.green, [-0.58, 1.75, 0.3], [0.5, 0.26, 0.22]);
      fx.screens = sm; fx.indicator = indicator(g, 0.84, 1.3, -0.28);
      break;
    }
    case 'research_lab': {
      P(g, BOX, MATS.white, [0, 0.86, 0], [1.75, 0.1, 0.92]); P(g, BOX, MATS.steelDark, [0, 0.42, 0.3], [1.6, 0.78, 0.26]);
      P(g, BOX, MATS.steelLight, [-0.55, 0.4, -0.28], [0.6, 0.8, 0.32]);
      P(g, CYL, MATS.steelLight, [-0.25, 1.18, 0.08], [0.06, 0.5, 0.06]); P(g, CYL, MATS.steelLight, [-0.3, 1.44, 0.08], [0.08, 0.36, 0.08], [0, 0, 0.6]); P(g, CYL, MATS.black, [-0.42, 1.58, 0.08], [0.08, 0.12, 0.08], [0, 0, 1.2]);
      for (let i = 0; i < 4; i++) { P(g, CYL, MATS.steelLight, [0.1 + i * 0.22, 1.02, -0.1 + (i % 2) * 0.2], [0.13, 0.24 + (i % 3) * 0.06, 0.13]); P(g, CYL, flat(['#49e07c', '#4bd6c8', '#c979e8', '#e8c14a'][i], { emissive: ['#49e07c', '#4bd6c8', '#c979e8', '#e8c14a'][i], emissiveIntensity: 0.5 }), [0.1 + i * 0.22, 1.03, -0.1 + (i % 2) * 0.2], [0.09, 0.12, 0.09]); }
      const sm2 = MATS.screen.clone();
      P(g, BOX, MATS.steelDark, [0.58, 1.36, 0.3], [0.52, 0.44, 0.1]); P(g, BOX, sm2, [0.58, 1.36, 0.24], [0.44, 0.34, 0.025]);
      P(g, BOX, MATS.white, [0.58, 1.02, 0.02], [0.4, 0.04, 0.26]);
      P(g, BOX, MATS.white, [-0.58, 1.85, 0.32], [0.52, 1.9, 0.12]); P(g, BOX, MATS.red, [-0.58, 1.6, 0.24], [0.14, 0.14, 0.03]);
      fx.indicator = indicator(g, -0.58, 2.86, 0.3, 'ledGreen');
      break;
    }
    case 'recruitment_desk': {
      buildBenchBase(g, MATS.wood, 1.75, 0.95, 0.82);
      P(g, BOX, MATS.woodDark, [0, 0.45, 0.42], [1.7, 0.62, 0.07]);
      P(g, BOX, MATS.steelDark, [0, 1.55, 0.42], [1.3, 0.72, 0.07]);
      P(g, BOX, flat('#e6d9a8', { roughness: 0.85 }), [0, 1.58, 0.38], [1.14, 0.52, 0.03]);
      P(g, BOX, MATS.red, [0, 1.66, 0.363], [0.66, 0.06, 0.02]);
      P(g, BOX, MATS.red, [0, 1.52, 0.363], [0.44, 0.05, 0.02]);
      P(g, BOX, MATS.steelDark, [0, 1.57, 0.34], [0.02, 0.7, 0.06]);
      for (const x of [-0.72, 0.72]) P(g, BOX, MATS.steel, [x, 1.92, 0.38], [0.05, 0.5, 0.05]);
      P(g, BOX, MATS.gold, [0, 2.17, 0.38], [1.5, 0.05, 0.05]);
      P(g, BOX, MATS.woodDark, [-0.48, 0.89, -0.1], [0.36, 0.08, 0.28], [0, 0.2, 0]);
      P(g, BOX, MATS.white, [-0.48, 0.95, -0.1], [0.32, 0.02, 0.24], [0, 0.2, 0]);
      P(g, BOX, MATS.steelLight, [0.42, 0.88, -0.12], [0.3, 0.04, 0.22]);
      P(g, BOX, MATS.white, [0.42, 0.905, -0.12], [0.26, 0.015, 0.18]);
      fx.indicator = indicator(g, 0.78, 1.55, -0.3, 'ledAmber');
      break;
    }
    case 'armorsmith_bench': {
      buildBenchBase(g, MATS.steel, 1.75, 0.95, 0.82);
      P(g, BOX, MATS.steelDark, [-0.45, 0.5, 0.2], [0.42, 0.42, 0.42]); P(g, BOX, MATS.steelDark, [-0.45, 0.26, 0.2], [0.54, 0.22, 0.54]);
      P(g, CONE, MATS.steel, [-0.45, 0.98, 0.2], [0.44, 0.34, 0.6], [Math.PI, 0, 0]);
      P(g, BOX, MATS.black, [0.32, 1.2, 0.18], [0.5, 0.64, 0.3]); P(g, BOX, MATS.steel, [0.32, 1.26, 0.02], [0.44, 0.46, 0.08]);
      P(g, SPH, MATS.black, [0.32, 1.62, 0.18], [0.26, 0.24, 0.26]); P(g, SPH, MATS.steelLight, [0.32, 1.7, 0.16], [0.3, 0.24, 0.32]);
      P(g, BOX, MATS.steelLight, [-0.3, 1.05, -0.2], [0.08, 0.05, 0.32]); P(g, BOX, MATS.woodDark, [-0.3, 1.08, -0.33], [0.06, 0.06, 0.3]);
      P(g, BOX, MATS.woodDark, [0.82, 0.6, 0.1], [0.4, 1.2, 0.5]); P(g, BOX, MATS.steel, [0.82, 1.3, 0.1], [0.48, 0.08, 0.58]);
      for (let i = 0; i < 3; i++) P(g, BOX, MATS.clothBlue, [0.82, 0.92 - i * 0.26, -0.16], [0.3, 0.18, 0.05]);
      fx.indicator = indicator(g, -0.82, 1.1, -0.28, 'ledAmber');
      break;
    }
    case 'medical_lab': {
      P(g, BOX, MATS.white, [0, 0.84, 0], [1.75, 0.1, 0.92]); P(g, BOX, MATS.steelLight, [0, 0.42, 0], [1.55, 0.74, 0.72]);
      P(g, BOX, MATS.steelDark, [-0.4, 1.0, 0.05], [0.5, 0.2, 0.34]); P(g, BOX, MATS.white, [0.1, 0.9, 0.0], [0.34, 0.02, 0.24]);
      P(g, CYL, MATS.steelLight, [0.55, 1.08, 0.12], [0.24, 0.36, 0.24]); P(g, CYL, MATS.steelDark, [0.55, 1.28, 0.12], [0.28, 0.08, 0.28]);
      P(g, CYL, MATS.steelLight, [0.72, 1.5, 0.24], [0.035, 1.3, 0.035]); P(g, BOX, MATS.white, [0.72, 2.1, 0.24], [0.2, 0.3, 0.1]);
      P(g, CYL, flat('#7fe6a8', { emissive: '#5fd08a', emissiveIntensity: 0.5 }), [0.72, 1.92, 0.24], [0.11, 0.22, 0.11]);
      P(g, BOX, MATS.white, [-0.55, 0.98, -0.08], [0.46, 0.22, 0.34]);
      const cross = MATS.red;
      P(g, BOX, cross, [-0.55, 1.02, -0.255], [0.2, 0.055, 0.02]); P(g, BOX, cross, [-0.55, 1.02, -0.255], [0.055, 0.2, 0.02]);
      P(g, BOX, MATS.white, [0.1, 1.6, 0.32], [0.5, 0.98, 0.1]); P(g, BOX, MATS.steelLight, [0.1, 1.6, 0.26], [0.42, 0.84, 0.04]);
      fx.indicator = indicator(g, 0.84, 1.6, -0.3, 'ledGreen');
      break;
    }
    case 'chemical_bench': {
      buildBenchBase(g, MATS.steelDark, 1.75, 0.92);
      for (let i = 0; i < 3; i++) { const liq = flat(['#7ddc6a', '#6ac8dc', '#d8a34a'][i], { emissive: ['#7ddc6a', '#6ac8dc', '#d8a34a'][i], emissiveIntensity: 0.45, roughness: 0.2 }); P(g, CYL, MATS.white, [-0.55 + i * 0.3, 1.12, 0.1], [0.22, 0.4, 0.22]); P(g, CYL, liq, [-0.55 + i * 0.3, 1.08, 0.1], [0.18, 0.24, 0.18]); P(g, CYL, MATS.steelLight, [-0.55 + i * 0.3, 1.34, 0.1], [0.1, 0.08, 0.1]); }
      P(g, CYL, MATS.steelLight, [0.25, 1.32, 0.1], [0.03, 0.44, 0.03], [0, 0, -0.9]); P(g, CYL, MATS.steelLight, [0.25, 1.54, 0.1], [0.03, 0.52, 0.03], [Math.PI / 2, 0, 0]); P(g, CYL, MATS.steelLight, [0.25, 1.3, -0.12], [0.03, 0.48, 0.03], [0, 0, 0.9]);
      P(g, CYL, MATS.steelDark, [0.62, 1.0, -0.08], [0.3, 0.3, 0.3]); P(g, CYL, MATS.brass, [0.62, 1.24, -0.08], [0.16, 0.2, 0.16]);
      P(g, CYL, MATS.red, [-0.72, 0.55, 0.3], [0.42, 0.8, 0.42]); P(g, CYL, MATS.steel, [-0.72, 0.98, 0.3], [0.44, 0.06, 0.44]);
      P(g, CYL, MATS.steel, [0.72, 0.55, 0.28], [0.38, 0.8, 0.38]); P(g, BOX, MATS.steelDark, [0.72, 1.0, 0.28], [0.3, 0.12, 0.3]);
      fx.indicator = indicator(g, 0.8, 1.26, -0.34, 'ledAmber');
      break;
    }
    case 'ammo_bench': {
      buildBenchBase(g, MATS.wood, 1.75, 0.92);
      P(g, BOX, MATS.steelDark, [-0.42, 1.12, 0.06], [0.34, 0.5, 0.34]); P(g, CYL, MATS.steel, [-0.42, 1.46, 0.06], [0.05, 0.5, 0.05]); P(g, BOX, MATS.red, [-0.42, 1.74, 0.06], [0.3, 0.07, 0.1]);
      P(g, CYL, MATS.brass, [-0.42, 1.03, -0.1], [0.07, 0.26, 0.07]); P(g, BOX, MATS.steel, [-0.05, 1.04, 0.16], [0.4, 0.2, 0.3]); P(g, CYL, MATS.steelDark, [0.2, 1.08, 0.06], [0.12, 0.24, 0.12], [0, 0, Math.PI / 2]);
      const boxMat = MATS.green.clone();
      P(g, BOX, boxMat, [0.48, 1.0, 0.16], [0.36, 0.2, 0.26]); P(g, BOX, MATS.brass, [0.48, 1.11, 0.16], [0.3, 0.03, 0.2]);
      for (let i = 0; i < 5; i++) P(g, CYL, MATS.brass, [-0.7 + i * 0.1, 0.95, -0.26], [0.035, 0.12, 0.035]);
      for (let i = 0; i < 3; i++) P(g, CYL, i === 1 ? MATS.red : MATS.green, [0.62, 0.92 + i * 0.01, -0.2 - i * 0.12], [0.09, 0.24, 0.09], [0, 0, Math.PI / 2]);
      P(g, BOX, MATS.woodDark, [0, 1.72, 0.34], [1.6, 0.85, 0.07]);
      for (let i = 0; i < 3; i++) P(g, BOX, MATS.steel, [-0.5 + i * 0.5, 1.68, 0.28], [0.36, 0.44, 0.06]);
      fx.indicator = indicator(g, 0.8, 1.35, 0.3);
      break;
    }
    case 'recycling_bench': {
      P(g, BOX, MATS.steelDark, [0, 0.1, 0], [1.85, 0.2, 1.0]);
      P(g, BOX, MATS.green, [0, 0.75, 0.1], [1.25, 1.1, 0.8]);
      P(g, BOX, MATS.steel, [0, 1.34, 0.1], [1.35, 0.12, 0.9]);
      P(g, BOX, MATS.steelDark, [0, 1.62, 0.2], [1.1, 0.5, 0.7], [0.3, 0, 0]);
      P(g, BOX, MATS.black, [0, 0.82, -0.3], [0.9, 0.35, 0.05]);
      for (let i = 0; i < 4; i++) P(g, CYL, i % 2 ? MATS.rust : MATS.steelLight, [-0.42 + i * 0.28, 0.99, -0.24], [0.16, 0.36, 0.16]);
      P(g, BOX, MATS.rust, [0.78, 0.46, 0.18], [0.44, 0.72, 0.5]); P(g, BOX, MATS.steel, [-0.8, 0.42, 0.14], [0.42, 0.64, 0.56]);
      P(g, CYL, MATS.steel, [0.42, 1.78, -0.02], [0.08, 0.9, 0.08], [0.5, 0, 0.2]);
      const scr = MATS.screen.clone(); P(g, BOX, MATS.steelDark, [-0.42, 1.72, -0.3], [0.42, 0.3, 0.1]); P(g, BOX, scr, [-0.42, 1.72, -0.36], [0.34, 0.22, 0.02]);
      fx.indicator = indicator(g, 0.58, 1.46, -0.32);
      break;
    }
    case 'furniture_workshop': {
      buildBenchBase(g, MATS.wood, 1.8, 0.95, 0.84);
      P(g, BOX, MATS.woodDark, [0, 1.8, 0.36], [1.75, 1.1, 0.07]);
      for (let i = 0; i < 3; i++) { P(g, BOX, MATS.steelLight, [-0.6 + i * 0.55, 1.72, 0.3], [0.05, 0.5, 0.04]); P(g, BOX, MATS.wood, [-0.6 + i * 0.55, 2.1, 0.29], [0.3, 0.12, 0.05]); }
      P(g, CYL, MATS.steelLight, [0.15, 1.04, 0.04], [0.34, 0.04, 0.34], [Math.PI / 2, 0, 0]);
      P(g, BOX, MATS.steel, [0.15, 1.02, 0.04], [0.7, 0.03, 0.5]); P(g, CYL, MATS.steelDark, [0.15, 1.04, 0.3], [0.08, 0.3, 0.08]);
      P(g, CYL, MATS.steelLight, [0.55, 1.0, 0.06], [0.12, 0.04, 0.12], [0, 0, 0]);
      for (let i = 0; i < 4; i++) P(g, BOX, MATS.wood, [-0.72 + i * 0.06, 1.0 + i * 0.05, 0.3], [0.05, 0.16, 0.9]);
      P(g, BOX, MATS.red, [-0.68, 1.05, -0.2], [0.36, 0.22, 0.26]); P(g, BOX, MATS.steelDark, [-0.68, 1.2, -0.2], [0.2, 0.06, 0.08]);
      fx.indicator = indicator(g, 0.8, 1.3, -0.3, 'ledAmber');
      break;
    }
    case 'construction_desk': {
      P(g, BOX, MATS.steelDark, [0, 0.4, 0], [1.5, 0.8, 0.6]);
      P(g, BOX, MATS.wood, [0, 0.98, 0.05], [1.65, 0.07, 0.95], [0.24, 0, 0]);
      P(g, BOX, MATS.steelLight, [-0.45, 1.04, 0.06], [0.8, 0.02, 0.56], [0.24, 0, 0]);
      P(g, BOX, flat('#e6e2d4', { roughness: 0.9 }), [-0.45, 1.06, 0.06], [0.66, 0.02, 0.44], [0.24, 0, 0]);
      P(g, BOX, MATS.red, [-0.3, 1.085, 0.04], [0.3, 0.015, 0.03], [0.24, 0, 0]); P(g, BOX, MATS.steelDark, [-0.3, 1.085, -0.02], [0.03, 0.015, 0.3], [0.24, 0, 0]);
      P(g, CYL, MATS.steelLight, [0.58, 1.12, 0.16], [0.04, 1.14, 0.04], [0.24, 0, 0]); P(g, CYL, MATS.brass, [0.58, 1.24, 0.36], [0.1, 0.24, 0.1], [0.24, 0, 0]);
      for (let i = 0; i < 3; i++) P(g, CYL, i === 0 ? MATS.steelLight : i === 1 ? MATS.accentPlate || MATS.steel : MATS.wood, [0.6, 0.72 - i * 0.2, 0.34], [0.2, 0.3, 0.2]);
      P(g, BOX, MATS.woodDark, [-0.62, 0.85, -0.32], [0.4, 0.5, 0.08], [-0.2, 0, 0]);
      const lamp = flat('#ffe6a8', { emissive: '#ffd27a', emissiveIntensity: 0.85 }); P(g, BOX, lamp, [-0.55, 1.5, -0.12], [0.14, 0.06, 0.14]); P(g, CYL, MATS.steel, [-0.55, 1.38, -0.16], [0.03, 0.42, 0.03], [0.3, 0, 0]);
      fx.indicator = indicator(g, 0.68, 1.12, -0.3, 'ledAmber');
      break;
    }
    case 'trade_terminal': {
      P(g, BOX, MATS.steelDark, [0, 0.08, 0], [1.5, 0.16, 0.9]);
      P(g, BOX, MATS.steel, [0, 0.55, 0.06], [0.95, 0.86, 0.6]);
      P(g, BOX, MATS.steelLight, [0, 1.04, 0.0], [1.1, 0.08, 0.7]);
      P(g, BOX, MATS.black, [0, 1.42, 0.1], [1.15, 0.72, 0.14]);
      const scr = MATS.screen.clone(); P(g, BOX, scr, [0, 1.44, 0.02], [1.0, 0.58, 0.025]);
      P(g, BOX, MATS.gold, [0, 1.78, 0.12], [1.2, 0.05, 0.16]);
      P(g, BOX, MATS.steelDark, [0, 1.1, -0.26], [0.7, 0.08, 0.34], [0.3, 0, 0]);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) P(g, BOX, MATS.steelLight, [-0.12 + i * 0.12, 1.12 + j * 0.02, -0.3 + j * 0.1], [0.07, 0.03, 0.07]);
      P(g, BOX, MATS.brass, [0.6, 1.12, 0.1], [0.18, 0.04, 0.32]); P(g, BOX, MATS.gold, [0.6, 1.16, 0.02], [0.12, 0.05, 0.12]);
      for (const sx of [-1, 1]) P(g, CYL, MATS.steel, [sx * 0.7, 0.9, 0.28], [0.05, 1.4, 0.05]);
      fx.screens = scr; fx.indicator = indicator(g, 0.48, 1.06, -0.32, 'ledAmber');
      break;
    }
    case 'scrap_gen': {
      P(g, BOX, MATS.steelDark, [0, 0.1, 0], [1.6, 0.2, 0.9]);
      P(g, BOX, MATS.rust, [-0.15, 0.68, 0.05], [1.05, 0.95, 0.72], [0.08, 0, 0.05]);
      P(g, BOX, MATS.steel, [-0.15, 1.2, 0.05], [1.15, 0.1, 0.82]);
      P(g, BOX, MATS.black, [-0.15, 0.9, -0.34], [0.7, 0.5, 0.06]);
      for (let i = 0; i < 5; i++) P(g, BOX, i % 2 ? MATS.steelLight : MATS.rust, [-0.48 + i * 0.14, 0.9 + (i % 2) * 0.12, -0.38], [0.1, 0.16 + (i % 3) * 0.08, 0.05], [0, 0, 0.3 * (i % 2 ? 1 : -1)]);
      P(g, CYL, MATS.steel, [0.55, 0.78, 0.14], [0.32, 0.3, 0.32], [0, 0, Math.PI / 2]); P(g, CYL, MATS.steelLight, [0.8, 0.78, 0.14], [0.05, 0.36, 0.05], [0, 0, Math.PI / 2]);
      P(g, BOX, MATS.wood, [0.72, 0.8, -0.2], [0.06, 0.5, 0.06], [0.5, 0, 0]); P(g, CYL, MATS.woodDark, [0.72, 0.98, -0.3], [0.1, 0.3, 0.1], [0, 0, Math.PI / 2]);
      const hopper = P(g, CONE, MATS.rust, [-0.15, 1.5, 0.05], [0.72, 0.5, 0.72], [Math.PI, 0, 0]);
      for (let i = 0; i < 4; i++) P(g, BOX, i % 2 ? MATS.steelLight : MATS.rust, [-0.34 + i * 0.12, 1.46 + (i % 2) * 0.08, 0.05], [0.12, 0.12, 0.12], [i, i, 0]);
      fx.indicator = indicator(g, 0.5, 1.3, -0.28);
      break;
    }
    case 'gold_gen': {
      P(g, BOX, MATS.steelDark, [0, 0.12, 0], [1.6, 0.24, 0.95]);
      P(g, CYL, MATS.steel, [0, 1.05, 0.06], [0.85, 1.5, 0.85]);
      P(g, CYL, MATS.steelDark, [0, 1.84, 0.06], [0.95, 0.12, 0.95]); P(g, CYL, MATS.steelDark, [0, 0.34, 0.06], [0.95, 0.12, 0.95]);
      for (let i = 0; i < 3; i++) P(g, CYL, MATS.brass, [0, 0.62 + i * 0.36, 0.06], [0.9, 0.08, 0.9]);
      P(g, BOX, MATS.gold, [0, 1.38, -0.42], [0.7, 0.9, 0.08]); P(g, BOX, MATS.steelDark, [0, 1.38, -0.46], [0.8, 1.0, 0.04]);
      const gl = flat('#ffd76a', { emissive: '#ffc94a', emissiveIntensity: 0.8 }); P(g, BOX, gl, [0, 0.76, -0.5], [0.56, 0.3, 0.03]);
      P(g, BOX, MATS.steel, [-0.62, 0.7, 0.12], [0.4, 0.9, 0.5]); P(g, CYL, MATS.brass, [-0.62, 1.2, 0.12], [0.2, 0.3, 0.2]);
      P(g, CYL, MATS.rust, [0.42, 1.9, 0.2], [0.16, 0.8, 0.16], [0, 0, 0.2]); P(g, CYL, MATS.steel, [0, 2.3, 0.06], [0.2, 0.7, 0.2]);
      fx.indicator = indicator(g, 0.56, 1.18, -0.3, 'ledAmber');
      break;
    }
    case 'processor': {
      P(g, BOX, MATS.steelDark, [0, 0.1, 0], [1.8, 0.2, 0.95]);
      for (let i = 0; i < 6; i++) P(g, CYL, MATS.steelLight, [-0.72 + i * 0.29, 0.52, 0.0], [0.13, 0.78, 0.13], [Math.PI / 2, 0, 0]);
      P(g, BOX, MATS.black, [0, 0.62, 0], [1.66, 0.07, 0.56]);
      for (let i = 0; i < 4; i++) P(g, BOX, i % 2 ? MATS.rust : MATS.steelLight, [-0.54 + i * 0.36, 0.68, 0.02], [0.24, 0.1, 0.32]);
      P(g, BOX, MATS.steel, [-0.62, 0.85, 0.04], [0.42, 0.85, 0.72]); P(g, CONE, MATS.rust, [-0.62, 1.5, 0.04], [0.72, 0.66, 0.72]);
      P(g, BOX, MATS.steelDark, [0.66, 0.9, 0.04], [0.4, 0.8, 0.68]); P(g, BOX, MATS.green, [0.66, 1.34, 0.04], [0.3, 0.18, 0.52]);
      P(g, CYL, MATS.steel, [0.66, 1.1, -0.42], [0.3, 0.3, 0.3], [Math.PI / 2, 0, 0]);
      const scr2 = MATS.screen.clone(); P(g, BOX, MATS.steelDark, [-0.62, 1.26, -0.34], [0.34, 0.24, 0.08]); P(g, BOX, scr2, [-0.62, 1.26, -0.39], [0.27, 0.17, 0.02]);
      fx.indicator = indicator(g, 0.86, 1.04, -0.32);
      break;
    }
    case 'mining_rig': {
      P(g, BOX, MATS.steelDark, [0, 0.1, 0], [1.65, 0.2, 1.0]);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; P(g, BOX, MATS.steel, [Math.cos(a) * 0.48, 1.35, Math.sin(a) * 0.34], [0.12, 2.5, 0.12]); }
      P(g, BOX, MATS.rust, [0, 2.6, 0], [0.9, 0.24, 0.7]); P(g, CYL, MATS.steelLight, [0, 2.86, 0], [0.34, 0.34, 0.34]);
      P(g, CYL, MATS.steel, [0, 1.45, 0], [0.22, 2.2, 0.22]); P(g, CYL, MATS.steelDark, [0, 0.42, 0], [0.5, 0.3, 0.5]);
      P(g, CONE, MATS.steelLight, [0, 0.14, 0], [0.52, 0.5, 0.52], [Math.PI, 0, 0]);
      P(g, BOX, MATS.steel, [0.62, 0.62, 0.1], [0.4, 0.62, 0.66]); P(g, CYL, MATS.rust, [0.62, 0.86, -0.38], [0.2, 0.4, 0.2], [0, 0, Math.PI / 2]);
      P(g, BOX, MATS.brass, [0.62, 1.0, 0.1], [0.46, 0.07, 0.72]); P(g, CYL, MATS.steel, [-0.62, 1.0, 0.16], [0.3, 0.7, 0.3]);
      for (let i = 0; i < 3; i++) P(g, CYL, MATS.brass, [-0.62 + i * 0.2, 1.42, 0.16], [0.08, 0.18, 0.08]);
      fx.indicator = indicator(g, 0.4, 2.5, -0.36, 'ledAmber');
      break;
    }
    case 'recycling_plant': {
      P(g, BOX, MATS.steelDark, [0, 0.12, 0], [1.85, 0.24, 1.0]);
      P(g, BOX, MATS.green, [-0.35, 0.95, 0.12], [1.0, 1.5, 0.78]); P(g, BOX, MATS.steel, [-0.35, 1.74, 0.12], [1.08, 0.12, 0.86]);
      P(g, BOX, MATS.rust, [-0.35, 0.7, -0.3], [0.74, 0.6, 0.08]); P(g, BOX, MATS.black, [-0.35, 0.7, -0.34], [0.54, 0.4, 0.03]);
      for (let i = 0; i < 3; i++) P(g, CYL, i === 1 ? MATS.steelLight : MATS.rust, [-0.6 + i * 0.24, 0.7, -0.38], [0.14, 0.14, 0.14], [0, 0, 0]);
      P(g, CYL, MATS.steel, [0.56, 1.62, 0.2], [0.42, 1.9, 0.42]); P(g, CYL, MATS.steelDark, [0.56, 2.6, 0.2], [0.5, 0.16, 0.5]);
      P(g, CONE, MATS.rust, [0.56, 0.5, 0.2], [0.5, 0.5, 0.5], [Math.PI, 0, 0]); P(g, BOX, MATS.steel, [0.56, 0.27, 0.2], [0.36, 0.14, 0.36]);
      for (let i = 0; i < 3; i++) { P(g, BOX, MATS.steelLight, [0.25 + (i % 2) * 0.5, 0.56, -0.28], [0.42, 0.42, 0.3]); P(g, BOX, i % 2 ? MATS.rust : MATS.brass, [0.25 + (i % 2) * 0.5, 0.76, -0.28], [0.3, 0.14, 0.22]); }
      P(g, CYL, MATS.steel, [-0.78, 1.2, 0.1], [0.16, 1.2, 0.16], [0, 0, 0.1]); P(g, CYL, MATS.rust, [-0.9, 1.86, 0.1], [0.12, 0.5, 0.12], [0, 0, 1.1]);
      const scr3 = MATS.screen.clone(); P(g, BOX, MATS.steelDark, [-0.35, 1.4, -0.34], [0.42, 0.3, 0.08]); P(g, BOX, scr3, [-0.35, 1.4, -0.39], [0.34, 0.22, 0.02]);
      fx.indicator = indicator(g, 0.68, 2.36, -0.26);
      break;
    }
    case 'data_gen': {
      P(g, BOX, MATS.steelDark, [0, 0.1, 0], [1.7, 0.2, 0.9]);
      for (let r = 0; r < 2; r++) { const x = -0.42 + r * 0.84; P(g, BOX, MATS.steelDark, [x, 1.2, 0.1], [0.74, 2.0, 0.7]); P(g, BOX, MATS.black, [x, 1.2, -0.26], [0.64, 1.82, 0.04]);
        for (let i = 0; i < 7; i++) { const on = flat(i % 3 === 0 ? '#63d8f0' : '#49e07c', { emissive: i % 3 === 0 ? '#63d8f0' : '#49e07c', emissiveIntensity: 0.9 }); P(g, BOX, on, [x - 0.2, 0.5 + i * 0.24, -0.29], [0.05, 0.03, 0.02]); P(g, BOX, MATS.steel, [x + 0.06, 0.5 + i * 0.24, -0.28], [0.38, 0.13, 0.03]); } }
      P(g, CYL, MATS.steelLight, [0, 2.6, 0.2], [0.035, 0.9, 0.035]); P(g, SPH, MATS.ledRed.clone(), [0, 3.06, 0.2], [0.06, 0.06, 0.06]);
      P(g, BOX, MATS.steel, [0.62, 0.62, -0.02], [0.36, 0.64, 0.62]); const scr = MATS.screen.clone(); P(g, BOX, scr, [0.62, 1.0, -0.02], [0.34, 0.3, 0.34]);
      for (let i = 0; i < 3; i++) P(g, CYL, MATS.black, [-0.6 + i * 0.1, 1.0, 0.48], [0.035, 0.9, 0.035]);
      fx.indicator = indicator(g, 0.72, 1.25, -0.3);
      break;
    }
    case 'fab_facility': {
      P(g, BOX, MATS.steelDark, [0, 0.12, 0], [1.9, 0.24, 1.05]);
      for (const sx of [-1, 1]) { P(g, BOX, MATS.steelLight, [sx * 0.82, 1.25, 0.1], [0.14, 2.2, 0.82]); P(g, BOX, MATS.steel, [sx * 0.82, 2.36, 0.1], [0.2, 0.14, 0.92]); }
      P(g, BOX, MATS.steel, [0, 2.32, 0.1], [1.72, 0.14, 0.2]); P(g, BOX, MATS.steelDark, [0, 2.32, 0.1], [0.44, 0.3, 0.3]);
      P(g, CYL, MATS.steel, [0, 2.06, 0.1], [0.085, 0.3, 0.085]); P(g, CONE, MATS.steelLight, [0, 1.86, 0.1], [0.12, 0.2, 0.12], [Math.PI, 0, 0]);
      P(g, BOX, MATS.steelDark, [0, 0.62, 0.08], [1.45, 0.16, 0.82]); P(g, BOX, MATS.black, [0, 0.72, 0.08], [1.24, 0.05, 0.66]);
      const bed = flat('#63d8f0', { emissive: '#63d8f0', emissiveIntensity: 0.5 }); P(g, BOX, bed, [0, 0.755, 0.08], [0.8, 0.02, 0.46]);
      for (let i = 0; i < 3; i++) { P(g, CYL, MATS.steelLight, [-0.52, 0.86 + i * 0.08, 0.08], [0.12, 0.1, 0.12]); P(g, CYL, MATS.steelLight, [-0.52, 0.86 + i * 0.16 + 0.12, 0.08], [0.06, 0.1, 0.06]); }
      P(g, BOX, MATS.steelLight, [0.56, 1.02, -0.14], [0.34, 0.34, 0.34]); P(g, CYL, MATS.steel, [0.56, 0.82, 0.04], [0.07, 0.36, 0.07], [0.4, 0, 0]);
      const scan = flat('#63d8f0', { emissive: '#63d8f0', emissiveIntensity: 0.85 }); P(g, BOX, scan, [0.56, 0.78, -0.2], [0.24, 0.03, 0.16]);
      P(g, BOX, MATS.steel, [0, 0.36, 0.1], [1.3, 0.28, 0.74]);
      fx.indicator = indicator(g, 0.9, 2.12, -0.28, 'ledAmber');
      break;
    }
    case 'computer': {
      // Ops Computer: steel desk, tower, monitor with live code screen, keyboard, mouse, lamp and cable runs
      P(g, BOX, MATS.steelDark, [0, 0.76, 0.05], [1.7, 0.08, 0.86]);
      P(g, BOX, MATS.steel, [0, 0.71, 0.05], [1.56, 0.04, 0.74]);
      for (const x of [-0.76, 0.76]) for (const z of [-0.32, 0.42]) P(g, BOX, MATS.steelDark, [x, 0.38, z], [0.07, 0.76, 0.07]);
      P(g, BOX, MATS.steelDark, [0.52, 0.38, 0.05], [0.54, 0.62, 0.6]); // drawer unit
      for (let i = 0; i < 3; i++) { P(g, BOX, MATS.steel, [0.52, 0.2 + i * 0.2, -0.26], [0.46, 0.16, 0.03]); P(g, BOX, MATS.steelLight, [0.52, 0.2 + i * 0.2, -0.29], [0.2, 0.03, 0.03]); }
      // tower PC under the desk
      P(g, BOX, MATS.black, [-0.48, 0.36, 0.06], [0.28, 0.58, 0.5]);
      P(g, BOX, MATS.steelDark, [-0.48, 0.36, -0.19], [0.24, 0.52, 0.03]);
      P(g, BOX, MATS.ledGreen, [-0.48, 0.55, -0.21], [0.16, 0.025, 0.015]);
      P(g, BOX, MATS.ledAmber, [-0.48, 0.49, -0.21], [0.1, 0.02, 0.015]);
      P(g, CYL, MATS.rubber, [-0.48, 0.12, -0.2], [0.1, 0.04, 0.1], [Math.PI / 2, 0, 0]);
      // monitor
      const scr = MATS.screen.clone();
      const scr2 = flat('#63d8f0', { emissive: '#63d8f0', emissiveIntensity: 0.55, roughness: 0.3 });
      P(g, BOX, MATS.steelDark, [-0.1, 0.93, 0.18], [0.3, 0.03, 0.2]);
      P(g, CYL, MATS.steel, [-0.1, 1.13, 0.22], [0.06, 0.38, 0.06]);
      P(g, BOX, MATS.black, [-0.1, 1.44, 0.19], [1.04, 0.62, 0.07]);
      P(g, BOX, scr, [-0.1, 1.44, 0.15], [0.94, 0.52, 0.02]);
      for (let i = 0; i < 5; i++) P(g, BOX, MATS.ledGreen, [-0.36 + (i % 2) * 0.12, 1.58 - i * 0.07, 0.137], [0.26 + (i % 3) * 0.12, 0.022, 0.01]);
      // keyboard + mouse
      P(g, BOX, MATS.black, [-0.08, 0.81, -0.18], [0.62, 0.035, 0.2], [-0.06, 0, 0]);
      for (let i = 0; i < 4; i++) P(g, BOX, MATS.steelDark, [-0.08, 0.83, -0.25 + i * 0.045], [0.52, 0.012, 0.022]);
      P(g, SPH, MATS.black, [0.36, 0.82, -0.18], [0.11, 0.06, 0.16]);
      // desk lamp and cables
      P(g, CYL, MATS.steelDark, [0.72, 1.0, 0.28], [0.035, 0.42, 0.035]);
      P(g, CONE, MATS.steelDark, [0.64, 1.22, 0.22], [0.24, 0.18, 0.24], [0, 0, 0.5]);
      P(g, SPH, MATS.ledAmber.clone(), [0.6, 1.12, 0.2], [0.08, 0.08, 0.08]);
      P(g, CYL, MATS.rubber, [-0.34, 0.79, 0.3], [0.025, 0.7, 0.025], [0, 0, Math.PI / 2]);
      if (level >= 2) { P(g, BOX, MATS.black, [0.54, 1.4, 0.12], [0.42, 0.46, 0.06], [0, -0.35, 0]); P(g, BOX, scr2, [0.54, 1.4, 0.085], [0.36, 0.38, 0.02], [0, -0.35, 0]); }
      if (level >= 3) { P(g, BOX, MATS.steelDark, [-0.76, 1.0, 0.32], [0.28, 1.72, 0.36]); for (let i = 0; i < 4; i++) { P(g, BOX, MATS.black, [-0.76, 0.38 + i * 0.36, 0.13], [0.2, 0.26, 0.04]); P(g, BOX, MATS.ledGreen, [-0.81, 0.46 + i * 0.36, 0.105], [0.05, 0.02, 0.012]); P(g, BOX, MATS.ledAmber, [-0.73, 0.46 + i * 0.36, 0.105], [0.03, 0.02, 0.012]); } }
      fx.indicator = indicator(g, 0.32, 1.7, 0.15, 'ledGreen', 0.06);
      fx.screens = scr;
      break;
    }
    default: {
      P(g, BOX, MATS.woodDark, [0, 0.5, 0], [1, 1, 1]);
    }
  }
  // Per-level visual package: plinths, corner guards, armor plates, titanium frames and endgame fins.
  if (level >= 2) tierDress(g, level, 1.5, 0.95);
  g.userData = { ...fx, type, level };
  return g;
}

/** Loot containers. Returns a Group; userData.doors/lid can be animated open. */
export function buildContainerMesh(type) {
  const modelRecipe = CONTAINER_MODELS[type];
  if (modelRecipe) { const built = buildModelContainer(type, modelRecipe); if (built) return built; }
  const g = new THREE.Group();
  const fx = { type };
  const openers = [];
  switch (type) {
    case 'locker': {
      P(g, BOX, MATS.steelDark, [0, 0.95, 0], [0.95, 1.9, 0.5]);
      P(g, BOX, MATS.steel, [0, 2.0, 0], [1.0, 0.08, 0.55]);
      for (const sx of [-1, 1]) {
        const d = new THREE.Group(); d.position.set(sx * 0.235, 0.95, -0.26); g.add(d);
        P(d, BOX, MATS.steel, [sx * 0.225, 0, 0], [0.44, 1.72, 0.04]);
        for (let i = 0; i < 4; i++) P(d, BOX, MATS.black, [sx * 0.225, 0.6 - i * 0.07, -0.025], [0.3, 0.025, 0.015]);
        P(d, BOX, MATS.steelLight, [sx * 0.06, 0, -0.035], [0.035, 0.2, 0.03]);
        openers.push({ obj: d, angle: sx * 2.0, axis: 'y' });
      }
      P(g, BOX, MATS.red, [0, 1.55, -0.265], [0.24, 0.1, 0.02]);
      break;
    }
    case 'cabinet': {
      P(g, BOX, MATS.woodDark, [0, 0.85, 0], [0.98, 1.7, 0.5]);
      P(g, BOX, MATS.wood, [0, 1.72, -0.015], [1.04, 0.06, 0.54]);
      for (let i = 0; i < 3; i++) {
        const d = new THREE.Group(); d.position.set(0, 1.25 - i * 0.48, -0.25); g.add(d);
        P(d, BOX, MATS.wood, [0, 0, 0], [0.86, 0.42, 0.04]); P(d, BOX, MATS.brass, [0, 0, -0.035], [0.14, 0.04, 0.03]);
        openers.push({ obj: d, angle: -1.4, axis: 'x' });
      }
      P(g, BOX, MATS.white, [0.32, 1.5, -0.27], [0.18, 0.08, 0.02]);
      break;
    }
    case 'drawer': {
      P(g, BOX, MATS.woodDark, [0, 0.45, 0], [0.82, 0.9, 0.5]);
      P(g, BOX, MATS.wood, [0, 0.91, -0.01], [0.88, 0.05, 0.55]);
      for (let i = 0; i < 2; i++) {
        const d = new THREE.Group(); d.position.set(0, 0.65 - i * 0.36, -0.25); g.add(d);
        P(d, BOX, MATS.wood, [0, 0, -0.02], [0.72, 0.3, 0.05]); P(d, BOX, MATS.brass, [0, 0.02, -0.08], [0.26, 0.035, 0.04]);
        openers.push({ obj: d, angle: -0.9, axis: 'x' });
      }
      P(g, SPH, MATS.brass, [0.28, 0.97, 0.12], [0.16, 0.16, 0.12]); // lamp base
      break;
    }
    case 'toolbox': {
      P(g, BOX, MATS.red, [0, 0.24, 0], [0.68, 0.38, 0.38]);
      const lid = new THREE.Group(); lid.position.set(0, 0.43, 0.19); g.add(lid);
      P(lid, BOX, MATS.red, [0, 0.043, -0.19], [0.7, 0.1, 0.4]);
      P(lid, BOX, MATS.steelDark, [0, 0.09, -0.19], [0.32, 0.035, 0.04]); // handle
      P(lid, BOX, MATS.steelDark, [-0.24, 0.08, -0.19], [0.035, 0.07, 0.04]); P(lid, BOX, MATS.steelDark, [0.24, 0.08, -0.19], [0.035, 0.07, 0.04]);
      P(g, BOX, MATS.brass, [0, 0.36, -0.2], [0.12, 0.1, 0.035]);
      openers.push({ obj: lid, angle: -1.4, axis: 'x' });
      break;
    }
    case 'weapon_case': {
      P(g, BOX, MATS.black, [0, 0.19, 0], [1.4, 0.34, 0.48]);
      const lid = new THREE.Group(); lid.position.set(0, 0.36, 0.24); g.add(lid);
      P(lid, BOX, MATS.black, [0, 0.04, -0.24], [1.4, 0.1, 0.5]);
      P(lid, BOX, MATS.steel, [0, 0.1, -0.24], [1.32, 0.02, 0.42]);
      for (const x of [-0.5, 0.5]) P(g, BOX, MATS.brass, [x, 0.36, -0.25], [0.14, 0.1, 0.035]);
      P(g, BOX, MATS.red, [0, 0.2, -0.245], [0.3, 0.1, 0.02]);
      openers.push({ obj: lid, angle: -1.25, axis: 'x' });
      break;
    }
    case 'med_cabinet': {
      P(g, BOX, MATS.white, [0, 1.0, 0.12], [0.86, 1.3, 0.36]);
      P(g, BOX, MATS.red, [0, 1.2, -0.075], [0.3, 0.09, 0.03]); P(g, BOX, MATS.red, [0, 1.2, -0.075], [0.09, 0.3, 0.03]);
      for (const sx of [-1, 1]) {
        const d = new THREE.Group(); d.position.set(sx * 0.215, 1.0, -0.07); g.add(d);
        P(d, BOX, MATS.white, [sx * 0.21, 0, 0], [0.4, 1.16, 0.04]);
        P(d, BOX, MATS.steelLight, [sx * 0.08, 0, -0.03], [0.035, 0.18, 0.03]);
        P(d, BOX, MATS.screen, [sx * 0.21, 0.36, -0.025], [0.24, 0.14, 0.015]);
        openers.push({ obj: d, angle: sx * 1.9, axis: 'y' });
      }
      P(g, BOX, MATS.steelLight, [0, 0.18, 0.12], [0.88, 0.08, 0.4]);
      break;
    }
    case 'supply_crate':
    default: {
      P(g, BOX, MATS.wood, [0, 0.32, 0], [0.95, 0.64, 0.62]);
      P(g, BOX, MATS.woodDark, [-0.42, 0.32, 0], [0.08, 0.68, 0.66]); P(g, BOX, MATS.woodDark, [0.42, 0.32, 0], [0.08, 0.68, 0.66]);
      P(g, BOX, MATS.woodDark, [0, 0.32, -0.285], [0.94, 0.08, 0.05]);
      const lid = new THREE.Group(); lid.position.set(0, 0.65, 0.31); g.add(lid);
      P(lid, BOX, MATS.wood, [0, 0.035, -0.31], [1.0, 0.08, 0.68]);
      P(lid, BOX, MATS.woodDark, [-0.44, 0.075, -0.31], [0.06, 0.05, 0.7]); P(lid, BOX, MATS.woodDark, [0.44, 0.075, -0.31], [0.06, 0.05, 0.7]);
      P(g, BOX, MATS.red, [0, 0.38, -0.315], [0.22, 0.14, 0.02]);
      openers.push({ obj: lid, angle: -1.15, axis: 'x' });
      break;
    }
  }
  g.userData = { ...fx, openers, opened: false };
  return g;
}

export function setContainerOpen(group, open) {
  const ud = group.userData;
  if (!ud || ud.opened === open) return;
  ud.opened = open;
  for (const o of ud.openers || []) {
    if (o.axis === 'y') o.obj.rotation.y = open ? o.angle : 0;
    else o.obj.rotation.x = open ? o.angle : 0;
  }
  if (ud.glowMat) ud.glowMat.emissiveIntensity = open ? 1.15 : 0.25;
}

/** Ceiling/wall lamp fixture. Returns { group, bulbMat }. */
export function buildLampMesh(color = '#ffd08a', style = 'corridor') {
  const g = new THREE.Group();
  const bulbMat = flat(color, { emissive: color, emissiveIntensity: 2.1, roughness: 0.4 });
  const metal = MATS.steelDark;
  if (style === 'corridor') {
    P(g, CYL, metal, [0, 0.18, 0], [0.035, 0.32, 0.035]);
    P(g, BOX, metal, [0, 0.0, 0], [0.9, 0.08, 0.26]);
    P(g, BOX, bulbMat, [0, -0.06, 0], [0.74, 0.05, 0.16]);
    P(g, BOX, metal, [0, 0.06, 0], [0.94, 0.04, 0.3]);
  } else {
    P(g, CYL, metal, [0, 0.1, 0], [0.34, 0.12, 0.34]);
    P(g, SPH, bulbMat, [0, -0.02, 0], [0.3, 0.18, 0.3]);
  }
  return { group: g, bulbMat };
}
