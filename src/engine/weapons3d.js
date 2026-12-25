import * as THREE from 'three';
import { WEAPONS, RARITY, ATTACHMENTS } from '../data/weapons.js';
import { flat } from './textures.js';
import { WEAPON_MODELS, WEAPON_ATTACHMENTS } from '../data/modelRecipes.js';
import { makeModel, findMaterial } from './models.js';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const CONE = new THREE.ConeGeometry(0.5, 1, 8);
const SPH = new THREE.SphereGeometry(0.5, 10, 8);

function add(g, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz);
  m.castShadow = false; g.add(m); return m;
}

const MODEL_HOLD = { pistol: 0.03, long: 0.05, melee: 0.02 };
/** Build a real Quaternius GLB weapon (plus real scope / sight / grip / magazine / barrel mods). Returns null when not loaded. */
function buildModelWeapon(weapon, def, wm, tier, rar) {
  const L = wm.len || 0.7, grip = wm.grip != null ? wm.grip : 0.28;
  const g = new THREE.Group();
  const root = makeModel(wm.m, {
    fit: { len: L }, rot: [wm.rx || 0, wm.yaw || 0, wm.rz || 0], anchor: 'center',
    pos: [0, 0, (grip - 0.5) * L], cloneMats: true, lod: false,
  });
  if (!root) return null;
  g.add(root);
  const muzzleZ = -(1 - grip) * L;
  if (!def.melee) {
    const mods = weapon.mods || [];
    const addAtt = (key) => {
      const a = WEAPON_ATTACHMENTS[key]; if (!a) return;
      const atMuzzle = key === 'suppressor' || key === 'heavy_kit';
      const pz = atMuzzle ? muzzleZ - a.len * 0.45 : (a.z || 0) * L;
      const inst = makeModel(a.m, {
        fit: { len: a.len }, rot: [a.rx || 0, a.yaw || 0, 0], anchor: 'center',
        pos: [0, (a.y || 0) * L, pz], cloneMats: true, lod: false,
      });
      if (inst) g.add(inst);
    };
    if (mods.includes('scope')) addAtt(def.cat === 'sniper' ? 'scope_big' : 'scope');
    if (mods.includes('red_dot')) addAtt('red_dot');
    if (mods.includes('foregrip')) addAtt('foregrip');
    if (mods.includes('extended_mag')) addAtt('extended_mag');
    if (mods.includes('suppressor')) addAtt('suppressor');
    if (mods.includes('heavy_kit')) addAtt('heavy_kit');
  }
  // rarity / reinforcement finish: subtle emissive accent tint on real materials
  const upg = weapon.upgrade || 0;
  if (tier >= 4 || upg > 0) {
    root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m || !m.emissive) continue;
        m.emissive.set(rar.color);
        m.emissiveIntensity = tier >= 4 ? 0.22 + Math.min(0.2, upg * 0.04) : 0.12;
      }
    });
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, MODEL_HOLD[wm.hold] || 0.04, muzzleZ);
  g.add(muzzle);
  g.userData = {
    muzzle, hold: wm.hold || 'long', hide: false, model: wm.m,
    uid: weapon.uid + ':' + (weapon.rarity || 1) + ':' + (weapon.mods || []).join(',') + ':' + upg,
  };
  return g;
}

/** Build a low-poly weapon model pointing down -Z. Returns a Group with userData.muzzle and userData.hold. */
export function buildWeaponMesh(weapon) {
  const def = WEAPONS[weapon.defId];
  const tier = weapon.rarity || def.rarity || 1;
  const rar = RARITY[tier];
  const g = new THREE.Group();
  const steel = flat('#3d4348', { metalness: 0.78, roughness: 0.36 });
  const dark = flat('#1d2023', { metalness: 0.55, roughness: 0.5 });
  const polymer = flat('#26292c', { metalness: 0.1, roughness: 0.82 });
  const wood = flat(tier >= 4 ? '#4a2d1d' : '#5a3d27', { roughness: 0.8 });
  const accent = flat(rar.color, { metalness: 0.7, roughness: 0.32, emissive: tier >= 4 ? rar.glow : '#000000', emissiveIntensity: tier >= 4 ? 0.4 : 0 });
  const brass = flat('#b08b3f', { metalness: 0.85, roughness: 0.3 });
  const glowMat = flat(rar.color, { metalness: 0.2, roughness: 0.4, emissive: rar.color, emissiveIntensity: 0.9 });
  const id = def.id;
  const wm = WEAPON_MODELS[id];
  if (wm) { const built = buildModelWeapon(weapon, def, wm, tier, rar); if (built) return built; }
  const muzzle = new THREE.Object3D();
  let hold = 'long';
  let len = 0.7;

  if (def.melee) {
    hold = 'melee';
    if (id === 'fists') {
      g.userData = { muzzle, hold, hide: true };
      g.add(muzzle); return g;
    }
    if (id === 'knife') {
      add(g, BOX, polymer, 0, 0, 0.03, 0.035, 0.045, 0.14); add(g, BOX, accent, 0, 0, -0.0, 0.09, 0.022, 0.025);
      add(g, BOX, steel, 0, 0, -0.13, 0.05, 0.012, 0.25); add(g, BOX, accent, 0, 0.008, -0.13, 0.054, 0.006, 0.25);
      len = 0.27; muzzle.position.set(0, 0, -0.27);
    } else if (id === 'machete') {
      add(g, BOX, polymer, 0, 0, 0.04, 0.04, 0.05, 0.17); add(g, BOX, accent, 0, 0, -0.05, 0.11, 0.025, 0.03);
      add(g, BOX, steel, 0.012, 0, -0.32, 0.065, 0.014, 0.52); add(g, BOX, accent, 0.012, 0.008, -0.32, 0.07, 0.006, 0.5);
      len = 0.6; muzzle.position.set(0, 0, -0.6);
    } else if (id === 'pipe') {
      add(g, CYL, steel, 0, 0, -0.28, 0.034, 0.62, 0.034, Math.PI / 2); add(g, CYL, accent, 0, 0.055, 0.03, 0.045, 0.11, 0.045, 0.25);
      add(g, CYL, steel, 0, 0.07, 0.075, 0.036, 0.12, 0.036, Math.PI / 2 + 0.5); add(g, BOX, polymer, 0.0, -0.03, 0.03, 0.05, 0.06, 0.12);
      len = 0.62; muzzle.position.set(0, 0, -0.6);
    } else if (id === 'bat') {
      add(g, CYL, polymer, 0, 0, 0.06, 0.032, 0.16, 0.032, Math.PI / 2);
      add(g, CYL, wood, 0, 0, -0.28, 0.07, 0.62, 0.07, Math.PI / 2); add(g, CYL, accent, 0, 0, -0.57, 0.078, 0.035, 0.078, Math.PI / 2);
      for (let i = 0; i < 4; i++) { add(g, CONE, steel, i % 2 ? 0.055 : -0.055, 0.03, -0.42 - i * 0.05, 0.02, 0.05, 0.02, 1.57, 0, i % 2 ? -1.2 : 1.2); }
      len = 0.62; muzzle.position.set(0, 0, -0.6);
    } else if (id === 'crowbar') {
      add(g, CYL, steel, 0, 0, -0.24, 0.03, 0.72, 0.03, Math.PI / 2); add(g, CYL, accent, 0, 0.03, 0.09, 0.034, 0.14, 0.034, Math.PI / 2);
      add(g, BOX, steel, 0, 0.06, -0.58, 0.07, 0.14, 0.045, 0.7); add(g, BOX, accent, 0, 0.11, -0.62, 0.07, 0.055, 0.05, 0.7);
      len = 0.66; muzzle.position.set(0, 0, -0.63);
    } else if (id === 'axe') {
      add(g, CYL, wood, 0, 0, -0.26, 0.038, 0.82, 0.038, Math.PI / 2);
      add(g, BOX, steel, 0, 0.04, -0.6, 0.055, 0.24, 0.2); add(g, BOX, accent, 0.0, 0.04, -0.73, 0.045, 0.34, 0.09);
      add(g, BOX, dark, 0, 0.04, -0.5, 0.06, 0.16, 0.08);
      len = 0.76; muzzle.position.set(0, 0, -0.72);
    } else if (id === 'sledge') {
      add(g, CYL, wood, 0, 0, -0.34, 0.045, 1.08, 0.045, Math.PI / 2);
      add(g, BOX, dark, 0, 0, -0.84, 0.19, 0.19, 0.36); add(g, BOX, steel, 0, 0, -0.88, 0.2, 0.2, 0.12); add(g, BOX, accent, 0, 0, -0.99, 0.17, 0.17, 0.05);
      len = 1.0; muzzle.position.set(0, 0, -1.0);
    } else { // breaker
      add(g, CYL, dark, 0, 0, 0.02, 0.05, 0.24, 0.05, Math.PI / 2); add(g, CYL, steel, 0, 0, -0.36, 0.036, 0.7, 0.036, Math.PI / 2);
      for (let i = 0; i < 3; i++) add(g, CYL, glowMat, 0, 0, -0.22 - i * 0.17, 0.05, 0.035, 0.05, Math.PI / 2);
      add(g, SPH, glowMat, 0, 0, -0.73, 0.09, 0.09, 0.09); add(g, BOX, accent, 0, 0, -0.03, 0.09, 0.03, 0.05);
      len = 0.75; muzzle.position.set(0, 0, -0.74);
    }
    g.userData = { muzzle, hold, hide: false };
    g.add(muzzle);
    return g;
  }

  // ---------- Firearms ----------
  const cat = def.cat;
  if (cat === 'sidearm') {
    hold = 'pistol';
    const long = id === 'heavy_pistol' ? 1.12 : id === 'revolver' ? 1.05 : id === 'snub' ? 0.85 : 1;
    add(g, BOX, polymer, 0, -0.055, 0.035, 0.034, 0.125, 0.052, 0.2); // grip
    if (id === 'revolver') {
      add(g, CYL, steel, 0, 0.03, -0.01, 0.075, 0.085, 0.075, Math.PI / 2); // drum
      add(g, BOX, dark, 0, 0.04, -0.05, 0.04, 0.06, 0.12); add(g, CYL, steel, 0, 0.055, -0.24 * long, 0.032, 0.32 * long, 0.032, Math.PI / 2);
      add(g, BOX, accent, 0, 0.085, -0.24 * long, 0.018, 0.014, 0.28 * long);
      len = 0.25 + 0.16 * long;
    } else {
      const sl = 0.3 * long;
      add(g, BOX, steel, 0, 0.055, -0.06 * long, 0.042, 0.062, sl); add(g, BOX, dark, 0, 0.02, -0.02, 0.034, 0.045, 0.16 * long);
      add(g, BOX, polymer, 0, 0.018, -0.05, 0.012, 0.04, 0.012, 0.2); // trigger guard
      add(g, CYL, dark, 0, 0.058, -0.07 - sl / 2, 0.025, 0.07, 0.025, Math.PI / 2); // barrel
      add(g, BOX, accent, 0, 0.09, -0.07 * long, 0.014, 0.014, 0.05 * long); // sight accent
      maybeAttachments(g, weapon, def, 0.055, -0.08 - sl / 2, 0.03);
      len = 0.09 + sl / 2 + 0.05; muzzle.position.set(0, 0.058, -len);
    }
    muzzle.position.set(0, id === 'revolver' ? 0.055 : 0.058, -len);
  } else if (cat === 'shotgun') {
    add(g, BOX, wood, 0, -0.02, 0.26, 0.05, 0.125, 0.34, -0.12); // stock
    add(g, BOX, steel, 0, 0.045, 0.02, 0.06, 0.095, 0.3); // receiver
    if (id === 'double') {
      add(g, CYL, steel, -0.022, 0.08, -0.32, 0.03, 0.66, 0.03, Math.PI / 2); add(g, CYL, steel, 0.022, 0.08, -0.32, 0.03, 0.66, 0.03, Math.PI / 2);
      add(g, BOX, wood, 0, -0.02, -0.18, 0.075, 0.055, 0.22, 0.05); add(g, BOX, accent, 0, 0.1, 0.05, 0.04, 0.025, 0.12); len = 0.66;
    } else {
      const bl = id === 'auto_shotgun' ? 0.62 : 0.66;
      add(g, CYL, steel, 0, 0.075, -0.12 - bl / 2, 0.032, bl, 0.032, Math.PI / 2); // barrel
      add(g, CYL, dark, 0, 0.03, -0.12 - bl / 2, 0.028, bl * 0.85, 0.028, Math.PI / 2); // tube
      add(g, BOX, wood, 0, 0.018, -0.26, 0.075, 0.068, 0.24); // pump
      if (id === 'auto_shotgun') add(g, BOX, dark, 0, -0.07, -0.01, 0.055, 0.14, 0.085, -0.1);
      maybeAttachments(g, weapon, def, 0.075, -0.12 - bl, 0.1);
      len = 0.12 + bl + 0.04;
    }
    muzzle.position.set(0, 0.078, -len);
    add(g, BOX, accent, 0, 0.11, 0.02, 0.02, 0.02, 0.1);
  } else if (cat === 'smg') {
    hold = 'pistol';
    add(g, BOX, steel, 0, 0.045, -0.02, 0.056, 0.1, 0.36);
    add(g, CYL, dark, 0, 0.05, -0.32, 0.028, 0.28, 0.028, Math.PI / 2);
    add(g, BOX, polymer, 0, -0.07, 0.035, 0.04, 0.14, 0.055, 0.18);
    add(g, BOX, dark, 0, -0.11, -0.08, 0.045, 0.2, 0.075, 0.12);
    add(g, BOX, accent, 0, 0.1, -0.04, 0.036, 0.025, 0.16);
    if (id === 'smg_tactical') { add(g, BOX, dark, 0, 0.03, 0.24, 0.045, 0.09, 0.2); add(g, BOX, polymer, 0, 0.045, 0.33, 0.05, 0.12, 0.03); }
    else if (id === 'smg_highcap') { add(g, BOX, dark, 0, -0.14, -0.1, 0.05, 0.3, 0.08, 0.24); add(g, BOX, accent, 0, 0.055, -0.15, 0.06, 0.04, 0.18); }
    else { add(g, BOX, dark, 0, 0.03, 0.2, 0.03, 0.035, 0.2); }
    maybeAttachments(g, weapon, def, 0.05, -0.46, 0.06);
    len = 0.5; muzzle.position.set(0, 0.05, -len);
  } else if (cat === 'rifle') {
    add(g, BOX, wood, 0, -0.01, 0.3, 0.052, 0.13, 0.36, -0.08); // stock
    add(g, BOX, steel, 0, 0.05, 0.03, 0.06, 0.105, 0.36); // receiver
    add(g, BOX, id === 'ak' ? wood : polymer, 0, 0.045, -0.24, 0.065, 0.075, 0.24); // handguard
    add(g, CYL, dark, 0, 0.058, -0.44, 0.026, 0.42, 0.026, Math.PI / 2);
    add(g, CYL, steel, 0, 0.058, -0.65, 0.022, 0.12, 0.022, Math.PI / 2);
    add(g, BOX, polymer, 0, -0.07, 0.04, 0.04, 0.14, 0.055, 0.22);
    const curved = id === 'ak' || id === 'fullauto';
    add(g, BOX, dark, 0, -0.13, -0.07, 0.05, curved ? 0.24 : 0.17, 0.085, curved ? 0.28 : 0.08);
    add(g, BOX, accent, 0, 0.11, -0.1, 0.035, 0.022, 0.2);
    // front sight
    add(g, BOX, dark, 0, 0.1, -0.53, 0.018, 0.06, 0.025);
    if (id === 'm4') { add(g, BOX, polymer, 0, 0.035, 0.23, 0.045, 0.08, 0.2); }
    maybeAttachments(g, weapon, def, 0.058, -0.72, 0.085);
    len = 0.76; muzzle.position.set(0, 0.058, -len);
  } else if (cat === 'sniper') {
    add(g, BOX, wood, 0, -0.015, 0.32, 0.055, 0.135, 0.42, -0.07);
    add(g, BOX, id === 'antimateriel' ? dark : steel, 0, 0.045, 0.04, 0.065, 0.1, 0.42);
    add(g, BOX, polymer, 0, 0.04, -0.22, 0.06, 0.07, 0.22);
    add(g, CYL, dark, 0, 0.058, -0.62, id === 'antimateriel' ? 0.036 : 0.026, 0.74, id === 'antimateriel' ? 0.036 : 0.026, Math.PI / 2);
    add(g, BOX, id === 'antimateriel' ? accent : dark, 0, 0.058, -0.94, 0.075, 0.06, 0.12);
    add(g, BOX, polymer, 0, -0.065, 0.04, 0.04, 0.14, 0.055, 0.22);
    add(g, BOX, dark, 0, -0.11, -0.05, 0.045, 0.16, 0.08);
    // scope
    add(g, CYL, dark, 0, 0.14, -0.02, 0.048, 0.34, 0.048, Math.PI / 2); add(g, CYL, accent, 0, 0.14, -0.19, 0.058, 0.04, 0.058, Math.PI / 2); add(g, CYL, accent, 0, 0.14, 0.15, 0.055, 0.035, 0.055, Math.PI / 2);
    add(g, BOX, dark, 0, 0.1, -0.04, 0.025, 0.05, 0.05); add(g, BOX, dark, 0, 0.1, 0.06, 0.025, 0.05, 0.05);
    if (id === 'antimateriel') { add(g, BOX, accent, 0, 0.12, 0.06, 0.075, 0.03, 0.24); }
    maybeAttachments(g, weapon, def, 0.058, -1.0, 0.1, true);
    len = 1.02; muzzle.position.set(0, 0.058, -len);
  } else { // launcher
    hold = 'long';
    add(g, CYL, id === 'rocket_launcher' ? dark : steel, 0, 0.085, -0.18, 0.075, 0.95, 0.075, Math.PI / 2);
    add(g, CYL, accent, 0, 0.085, -0.62, 0.088, 0.055, 0.088, Math.PI / 2); add(g, CYL, accent, 0, 0.085, 0.26, 0.088, 0.05, 0.088, Math.PI / 2);
    add(g, BOX, polymer, 0, -0.06, 0.02, 0.045, 0.14, 0.06, 0.25); add(g, BOX, dark, 0, -0.03, -0.15, 0.045, 0.11, 0.06, -0.1);
    if (id === 'grenade_launcher') add(g, CYL, dark, 0, 0.02, -0.02, 0.105, 0.12, 0.105, Math.PI / 2);
    else add(g, CONE, accent, 0, 0.085, -0.7, 0.11, 0.16, 0.11, -Math.PI / 2);
    add(g, BOX, dark, 0, 0.17, -0.04, 0.025, 0.06, 0.26);
    len = 0.84; muzzle.position.set(0, 0.085, -len);
  }

  // Mod visual add-ons
  const mods = weapon.mods || [];
  if (mods.includes('suppressor') && cat !== 'launcher') {
    add(g, CYL, dark, 0, 0.06, muzzle.position.z - 0.07, 0.046, 0.2, 0.046, Math.PI / 2);
    muzzle.position.z -= 0.17;
  }
  if (mods.includes('scope') && (cat === 'rifle' || cat === 'sniper')) {
    add(g, CYL, accent, 0, 0.155, -0.1, 0.052, 0.3, 0.052, Math.PI / 2);
  }
  if (mods.includes('red_dot')) {
    add(g, BOX, dark, 0, 0.12, -0.02, 0.03, 0.045, 0.06); add(g, BOX, glowMat, 0, 0.145, -0.02, 0.004, 0.02, 0.02);
  }
  if (mods.includes('extended_mag') && cat !== 'shotgun') {
    add(g, BOX, accent, 0, -0.2, -0.06, 0.048, 0.11, 0.055, 0.15);
  }
  if (mods.includes('foregrip')) {
    add(g, BOX, polymer, 0, -0.02, -0.28, 0.035, 0.11, 0.045);
  }
  if (mods.includes('heavy_kit')) {
    add(g, BOX, accent, 0, 0.06, muzzle.position.z - 0.01, 0.055, 0.05, 0.065);
  }

  // Reinforcement visuals: every upgrade level changes the weapon silhouette and finish.
  const upg = weapon.upgrade || 0;
  if (upg > 0) {
    const pal = ['#8fc7e8', '#c9a14a', '#63d8f0', '#e8b04c', '#ff7bd5', '#9dff8a'];
    const col = pal[Math.min(pal.length - 1, (upg - 1) % pal.length)];
    const uMat = flat(col, { metalness: 0.85, roughness: 0.25, emissive: col, emissiveIntensity: upg >= 4 ? 0.4 : 0.08 });
    const uDark = flat('#20262b', { metalness: 0.7, roughness: 0.4 });
    const plateN = Math.min(5, upg);
    for (let i = 0; i < plateN; i++) add(g, BOX, i % 2 ? uMat : uDark, 0, 0.1 + i * 0.008, 0.04 - i * 0.085, 0.058 + i * 0.004, 0.022, 0.07);
    if (upg >= 2) add(g, CYL, uMat, 0, 0.06, muzzle.position.z - 0.05, 0.05, 0.14, 0.05, Math.PI / 2);
    if (upg >= 3) add(g, BOX, uMat, 0.052, -0.005, -0.18, 0.022, 0.05, 0.3);
    if (upg >= 4) add(g, CYL, uMat, 0, 0.155, -0.06, 0.036, 0.24, 0.036, Math.PI / 2);
    if (upg >= 5) for (const sx of [-1, 1]) add(g, BOX, uMat, sx * 0.062, 0.03, -0.28, 0.02, 0.07, 0.34);
    if (upg >= 6 && cat !== 'launcher') add(g, CONE, uMat, 0, 0.06, muzzle.position.z - 0.14, 0.09, 0.14, 0.09, -Math.PI / 2);
    if (upg >= 7) { const fins = Math.min(5, upg - 6); for (let i = 0; i < fins; i++) add(g, BOX, uMat, 0, 0.16 + i * 0.02, -0.04 - i * 0.12, 0.06, 0.05 + i * 0.015, 0.03); }
  }

  g.userData = { muzzle, hold, hide: false };
  g.add(muzzle);
  return g;
}

function maybeAttachments(g, weapon, def, y, z, r, skip = false) {
  // Models for optics are in the main builder. This adds a rail detail.
  const rail = new THREE.Mesh(BOX, flat('#181b1e', { metalness: 0.7, roughness: 0.4 }));
  rail.scale.set(0.02, 0.012, 0.18); rail.position.set(0, y + 0.057, Math.min(0.05, z + 0.3)); g.add(rail);
}
