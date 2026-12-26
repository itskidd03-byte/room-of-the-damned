import * as THREE from 'three';
import {
  DEFAULT_APPEARANCE, SKIN_TONES, HAIR_COLORS, EYE_COLORS, CLOTH_COLORS, PANTS_COLORS,
  HEIGHTS, BUILDS, BACKPACKS, GLOVES, BOOT_COLORS, TOPS,
} from '../data/characters.js';
import { flat, getTexture, fabricMat } from './textures.js';
import { CHARACTER_MODELS } from '../data/modelRecipes.js';
import { makeModel, getCharacterClips } from './models.js';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const SPH = new THREE.SphereGeometry(0.5, 12, 9);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const capCache = new Map();
function cap(r, len) { const k = r + '|' + len; if (!capCache.has(k)) capCache.set(k, new THREE.CapsuleGeometry(r, len, 3, 8)); return capCache.get(k); }
function domeGeo(ratio = 0.56) { return new THREE.SphereGeometry(1, 12, 7, 0, Math.PI * 2, 0, Math.PI * ratio); }
const DOME = domeGeo(0.56);
const DOME_FULL = domeGeo(0.72);
const taperCache = new Map();
function taper(rTop, rBot, len, seg = 8) {
  const k = rTop + '|' + rBot + '|' + len + '|' + seg;
  if (!taperCache.has(k)) taperCache.set(k, new THREE.CylinderGeometry(rBot, rTop, len, seg, 2));
  return taperCache.get(k);
}

function add(parent, geo, mat, pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0]) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos); m.scale.set(...scale); m.rotation.set(...rot);
  parent.add(m); return m;
}

function col(list, id) { return (list.find(o => o.id === id) || list[0]).c; }

export function resolveLook(app = {}) {
  const a = { ...DEFAULT_APPEARANCE, ...app };
  return {
    ...a,
    skinC: col(SKIN_TONES, a.skin), hairC: col(HAIR_COLORS, a.hairColor), eyeC: col(EYE_COLORS, a.eyes),
    clothC: col(CLOTH_COLORS, a.clothColor), accentC: col(CLOTH_COLORS, a.accentColor || 'olive'),
    pantsC: col(PANTS_COLORS, a.pantsColor), gloveC: a.gloves === 'none' ? col(SKIN_TONES, a.skin) : col(GLOVES, a.gloves),
    bootC: col(BOOT_COLORS, a.boots), packC: (BACKPACKS.find(b => b.id === a.backpack) || {}).c || '#5a5245',
    heightV: (HEIGHTS.find(h => h.id === a.height) || HEIGHTS[1]).v, buildV: (BUILDS.find(b => b.id === a.build) || BUILDS[1]).v,
  };
}

/** Pick a real rigged Quaternius character model that matches the chosen look. */
function pickCharacterModel(L) {
  const female = L.body === 'female', top = L.top || 'streetwear';
  let idx = 0;
  if (female) idx = top === 'coat' ? 3 : (top === 'jacket' || top === 'flannel' || top === 'streetwear') ? 2 : (top === 'tactical' || top === 'hoodie') ? 1 : 0;
  else idx = top === 'coat' ? 3 : (top === 'jacket' || top === 'flannel') ? 2 : (top === 'tactical' || top === 'hoodie') ? 1 : 0;
  const list = CHARACTER_MODELS[female ? 'female' : 'male'] || [];
  return [list[idx], ...list.filter((_, i) => i !== idx)].filter(Boolean);
}

function playClip(m, name, once = false) {
  const clip = m.clips[name] || (name === 'run' ? m.clips.walk : null) || (name === 'walk' ? m.clips.idle : null) || m.clips.idle;
  if (!clip) return;
  if (m.currentName === name) return;
  const old = m.current;
  const action = m.mixer.clipAction(clip);
  action.enabled = true;
  action.setEffectiveWeight(1);
  action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
  action.clampWhenFinished = !!once;
  action.reset();
  if (old && old !== action) { action.crossFadeFrom(old, 0.16, false); } else { action.fadeIn(0.12); }
  action.play();
  m.current = action; m.currentName = name; m.currentClip = clip;
}

/** Drive the real rigged character: real GLB animation clips for idle / walk / run / attack / death / rest. */
function updateGlbCharacter(ch, dt, p = {}) {
  const m = ch.glb; if (!m) return;
  const speed = p.speed || 0;
  const stance = p.stance || ch.stance || 'stand';
  const lying = !!p.downed || !!p.lying || stance === 'prone';
  const resting = !!p.resting;
  const attacking = p.attackT >= 0 && p.attackT <= 1;
  const clamber = p.clamberT != null && p.clamberT >= 0 && p.clamberT <= 1;
  const downed = !!p.downed;
  const reloadNow = p.reloadT != null && p.reloadT >= 0 && p.reloadT <= 1 && ch.weaponHold !== 'melee' && !ch.dead && !lying && !downed && !resting && !attacking && !clamber;
  const jumping = p.jumpT != null && p.jumpT >= 0 && p.jumpT <= 1 && !ch.dead && !lying && !downed && !resting && !attacking && !clamber;
  const landing = p.landT > 0 && !ch.dead && !lying && !downed && !resting && !attacking && !clamber && !jumping;
  let name = 'idle', once = false;
  if (ch.dead) { name = 'death'; once = true; }
  else if (resting) name = 'sit';
  else if (lying) name = 'idle';
  else if (attacking) { name = 'attack'; once = true; }
  else if (clamber || jumping || landing) name = 'idle';
  else if (speed > 3.9) name = 'run';
  else if (speed > 0.25) name = 'walk';
  playClip(m, name, once);
  // Playback speed follows movement speed so feet do not slide.
  if (m.current) {
    const rate = name === 'run' ? THREE.MathUtils.clamp(speed / 4.8, 0.65, 1.55) : name === 'walk' ? THREE.MathUtils.clamp(speed / 1.6, 0.55, 1.6) : 1;
    m.current.setEffectiveTimeScale(rate);
  }
  // The mixer only rewrites a bone when its clip value changed since the last frame,
  // so undo our last additive pose first and let the clip pose come back clean.
  restoreRigBones(ch);
  m.mixer.update(dt);
  // Pose offsets for states that have no matching clip: lying tips the whole model;
  // crouch, kneel, aim, recoil, hurt flinch and hard breathing are applied to the bones below.
  const g = m.group;
  const targetY = (!ch.dead && lying) ? 0.14 : 0;
  const targetRX = (!ch.dead && lying) ? -1.32 : 0;
  g.position.y = THREE.MathUtils.damp(g.position.y, targetY, 12, dt);
  g.rotation.x = THREE.MathUtils.damp(g.rotation.x, targetRX, 10, dt);

  const kneel = stance === 'kneel' && !ch.dead && !lying && !downed && !resting && !clamber && !jumping && !landing;
  const crouch = stance === 'crouch' && !kneel && !ch.dead && !lying && !downed && !resting && !clamber && !jumping && !landing;
  const aimingNow = !!p.aiming && !ch.dead && !lying && !downed && !resting && !attacking && !clamber && !reloadNow;
  // additive bone pose: aim, reload, jump, vault, kneel, recoil, hurt flinch, heavy breathing
  const bob = applyRigPose(ch, m, dt, p, { lying, downed, resting, attacking, clamber, kneel, crouch, aimingNow, reloadNow, jumping, landing });

  // Hold the weapon in the real right-hand bone so the gun follows the posed arm.
  if (m.handMount) {
    const w = ch.currentWeapon;
    if (w && w.visible !== false) {
      m.handMount.visible = true;
      const recoil = THREE.MathUtils.clamp(p.recoil || 0, 0, 1);
      const breath = THREE.MathUtils.clamp(p.breath || 0, 0, 1);
      const hurtF = p.hitT > 0 ? Math.min(1, p.hitT * 4) : 0;
      if (m.palm) {
        ch.root.updateWorldMatrix(true, true);
        m.palm.getWorldPosition(m.tmpV);
        ch.root.worldToLocal(m.tmpV);
        m.handMount.position.set(m.tmpV.x, m.tmpV.y + 0.02, m.tmpV.z - 0.02);
      } else {
        m.handMount.position.set(0.24, 0.82, -0.1);
      }
      // recoil kicks the gun up and back; breathing and hurt make it bob
      m.handMount.position.y += recoil * 0.025 + bob * 0.022 * breath;
      m.handMount.position.z += recoil * 0.055;
      const at = (p.attackT != null && p.attackT >= 0 && p.attackT <= 1) ? p.attackT : (p.executeT != null && p.executeT >= 0 && p.executeT <= 1 ? p.executeT : -1);
      let rx = -0.2 + THREE.MathUtils.clamp(p.pitch || 0, -0.8, 0.8) * 0.6;
      let ry = 0.06, rz = 0;
      if (aimingNow) { rx = 0.03 + THREE.MathUtils.clamp(p.pitch || 0, -0.8, 0.8) * 0.8; ry = 0.04; rz = 0.03; }
      if (at >= 0) { rx = 0.85 - at * 1.95; ry = 0.25 - at * 0.5; }
      if (reloadNow) {
        const r = THREE.MathUtils.clamp(p.reloadT, 0, 1);
        const seat = Math.sin(THREE.MathUtils.clamp((r - 0.70) / 0.14, 0, 1) * Math.PI);
        rx = 0.62 + Math.sin(r * Math.PI) * 0.32 - seat * 0.1; ry = 0.2; rz = Math.sin(r * Math.PI) * 0.5;
      }
      rx += recoil * 0.3 - hurtF * 0.16 + bob * 0.02 * breath;
      rz += Math.sin((p.hitT || 0) * 34) * 0.12 * hurtF * (p.hitDir || 1);
      m.handMount.rotation.set(rx, ry, rz);
    } else {
      m.handMount.visible = false;
    }
  }

  // Detachable magazine prop in the left palm during the reload: old mag out, fresh mag in.
  if (m.magGlb) {
    const rT = p.reloadT;
    const showMag = reloadNow && m.palmL && ((rT >= 0.10 && rT <= 0.40) || (rT >= 0.56 && rT <= 0.87));
    if (showMag) {
      m.magGlb.visible = true;
      ch.root.updateWorldMatrix(true, true);
      m.palmL.getWorldPosition(m.tmpV); ch.root.worldToLocal(m.tmpV);
      m.magGlb.position.set(m.tmpV.x, m.tmpV.y - 0.04, m.tmpV.z - 0.045);
      m.magGlb.rotation.set(0.35, 0, 0.12);
    } else if (m.magGlb.visible) m.magGlb.visible = false;
  }
}

/** Apply additive character-space bone rotations (X = right, Y = up, -Z = forward) after the mixer update.
 *  Each bone's extra rotation is composed on top of the clip pose in hierarchy order. */
function restoreRigBones(ch) {
  const m = ch.glb; if (!m || !m.clean) return;
  for (const [bone, v] of m.clean) { bone.quaternion.copy(v.q); bone.position.copy(v.p); }
  m.clean.clear();
}

function applyRigPose(ch, m, dt, p, f) {
  const B = m.bones; if (!B) return 0;
  const stance = p.stance || ch.stance || 'stand';
  const hold = ch.weaponHold || 'melee';
  const breath = THREE.MathUtils.clamp(p.breath || 0, 0, 1);
  const recoil = THREE.MathUtils.clamp(p.recoil || 0, 0, 1);
  const hurtF = p.hitT > 0 ? Math.min(1, p.hitT * 4) : 0;
  const hurtOsc = p.hitT > 0 ? Math.sin((p.hitT || 0) * 34) : 0;
  const dir = p.hitDir || 1;
  const pitch = THREE.MathUtils.clamp(p.pitch || 0, -0.8, 0.8);
  const list = [];
  const add = (bone, rx, ry, rz) => { if (bone) list.push({ bone, rx, ry, rz }); };
  let hipsDy = 0, bob = 0;

  if (f.reloadNow) {
    // Reload: gun pulled in at the chest, off hand strips the mag, stows it at the belt,
    // brings up a fresh mag, seats it, then racks the slide. Matches the staged reload timer.
    const r = THREE.MathUtils.clamp(p.reloadT, 0, 1);
    const ss = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const w = Math.min(1, Math.min(r, 1 - r) / 0.07);
    let hb;
    if (r < 0.10) hb = ss(0, 0.10, r);
    else if (r < 0.18) hb = 1;
    else if (r < 0.34) hb = 1 - ss(0.18, 0.34, r);
    else if (r < 0.56) hb = 0;
    else if (r < 0.70) hb = ss(0.56, 0.70, r);
    else hb = 1;
    const seat = Math.sin(THREE.MathUtils.clamp((r - 0.70) / 0.14, 0, 1) * Math.PI);
    const rack = Math.sin(THREE.MathUtils.clamp((r - 0.86) / 0.12, 0, 1) * Math.PI);
    add(B.upperArmR, w * (0.86 + seat * 0.08), 0, w * -0.24);
    add(B.lowerArmR, w * (1.16 + seat * 0.1), 0, w * 0.08);
    add(B.upperArmL, w * (0.12 + hb * 0.62 + rack * 0.10), 0, w * (0.14 + hb * 0.86));
    add(B.lowerArmL, w * (0.70 + hb * 0.62 - rack * 0.32), 0, w * hb * 0.15);
    add(B.abdomen, w * (0.05 + seat * 0.03), 0, 0);
    add(B.torso, w * (0.10 + seat * 0.05), w * 0.06, 0);
    add(B.neck, w * 0.07, 0, 0);
    add(B.head, w * (0.2 + seat * 0.05), w * 0.08, 0);
    hipsDy -= w * (0.015 + seat * 0.02) * ch.sc;
  } else if (f.jumping) {
    // Jump: knees tuck up, arms swing out for balance and the torso leans into the arc.
    const k = Math.sin(THREE.MathUtils.clamp(p.jumpT, 0, 1) * Math.PI);
    add(B.abdomen, 0.10 * k, 0, 0);
    add(B.torso, 0.16 * k, 0, 0);
    add(B.head, -0.14 * k, 0, 0);
    add(B.upperLegR, 1.05 * k, 0, 0.05 * k); add(B.lowerLegR, -1.65 * k, 0, 0);
    add(B.upperLegL, 0.55 * k, 0, -0.04 * k); add(B.lowerLegL, -1.05 * k, 0, 0);
    if (!f.aimingNow) {
      add(B.upperArmR, 0.32 * k, 0, -0.5 * k); add(B.lowerArmR, 0.85 * k, 0, 0);
      add(B.upperArmL, 0.28 * k, 0, 0.5 * k); add(B.lowerArmL, 0.8 * k, 0, 0);
    }
  } else if (f.clamber) {
    // Vault: torso pitches over the obstacle, right hand plants, both knees tuck and swing left.
    const t = THREE.MathUtils.clamp(p.clamberT, 0, 1);
    const k = Math.sin(t * Math.PI);
    const plant = Math.sin(THREE.MathUtils.clamp(t / 0.62, 0, 1) * Math.PI);
    const swing = Math.pow(k, 0.85);
    add(B.abdomen, 0.3 * k, 0, -0.05 * k);
    add(B.torso, 0.48 * k, 0.08 * k, -0.12 * k);
    add(B.neck, -0.22 * k, 0, 0.05 * k);
    add(B.head, -0.32 * k, 0, 0.04 * k);
    add(B.upperArmR, 0.95 * plant + 0.2 * k, 0, -0.22 * k); add(B.lowerArmR, 0.3 * plant, 0, 0);
    add(B.upperArmL, 0.72 * plant + 0.5 * k, 0, 0.34 * k); add(B.lowerArmL, 0.5 * k, 0, 0);
    add(B.upperLegR, 1.28 * swing, 0, -0.46 * swing); add(B.lowerLegR, -1.85 * swing, 0, 0);
    add(B.upperLegL, 0.62 * swing, 0, -0.28 * swing); add(B.lowerLegL, -1.25 * swing, 0, 0);
    hipsDy += 0.02 * k * ch.sc;
  } else if (f.landing) {
    // Landing from a jump: knees absorb the drop, torso folds forward briefly.
    const l = THREE.MathUtils.clamp(p.landT, 0, 1);
    add(B.abdomen, 0.1 * l, 0, 0);
    add(B.torso, 0.16 * l, 0, 0);
    add(B.head, -0.08 * l, 0, 0);
    add(B.upperLegR, 0.45 * l, 0, 0.04 * l); add(B.lowerLegR, -0.78 * l, 0, 0);
    add(B.upperLegL, 0.4 * l, 0, -0.04 * l); add(B.lowerLegL, -0.68 * l, 0, 0);
    if (!f.aimingNow) { add(B.upperArmR, 0.12 * l, 0, -0.18 * l); add(B.upperArmL, 0.12 * l, 0, 0.18 * l); }
    hipsDy -= 0.1 * l * ch.sc;
  } else if (f.kneel) {
    // one knee down (right), left foot planted forward
    add(B.upperLegR, 0.10, 0, 0.05); add(B.lowerLegR, -1.78, 0, 0);
    add(B.upperLegL, 2.0, 0, -0.10); add(B.lowerLegL, -2.0, 0, 0);
    hipsDy -= 0.46 * ch.sc;
  } else if (f.crouch) {
    add(B.upperLegR, 1.15, 0, 0.08); add(B.lowerLegR, -1.65, 0, 0);
    add(B.upperLegL, 0.85, 0, -0.1); add(B.lowerLegL, -1.35, 0, 0);
    hipsDy -= 0.30 * ch.sc;
  }

  if (f.aimingNow) {
    if (hold === 'melee') {
      add(B.upperArmR, 0.78 + pitch * 0.3, 0, -0.24); add(B.lowerArmR, 0.95, 0, 0);
      add(B.upperArmL, 0.62 + pitch * 0.3, 0, 0.2); add(B.lowerArmL, 0.85, 0, 0);
    } else {
      const k = f.kneel ? 0.86 : 1;
      add(B.upperArmR, 1.22 * k + pitch * 0.35, 0, -0.34 * k); add(B.lowerArmR, 0.56, 0, -0.16);
      add(B.upperArmL, 1.34 * k + pitch * 0.35, 0, 0.56 * k); add(B.lowerArmL, 0.72, 0, 0.22);
    }
    add(B.abdomen, -0.05, 0, 0); add(B.torso, -0.09, 0, 0);
    add(B.neck, 0.05, 0, 0); add(B.head, 0.06, 0, 0);
  } else if (f.crouch || f.kneel) {
    add(B.abdomen, -0.06, 0, 0); add(B.torso, -0.1, 0, 0); add(B.head, 0.06, 0, 0);
  }

  if (recoil > 0.001 && !f.lying && !f.downed) {
    add(B.abdomen, 0.05 * recoil, 0, 0); add(B.torso, 0.11 * recoil, 0, 0.02 * recoil); add(B.head, -0.06 * recoil, 0, 0);
    if (f.aimingNow) {
      add(B.upperArmR, 0.16 * recoil, 0, 0); add(B.lowerArmR, 0.22 * recoil, 0, 0); add(B.upperArmL, 0.14 * recoil, 0, 0);
    } else add(B.upperArmR, 0.2 * recoil, 0, 0);
  }

  if (hurtF > 0.01 && !f.lying && !f.downed) {
    const hf = hurtF * (0.62 + 0.38 * hurtOsc);
    add(B.abdomen, 0.22 * hf, 0, 0.16 * dir * hf);
    add(B.torso, 0.2 * hf, -0.2 * dir * hf, 0.12 * dir * hf);
    add(B.head, -0.28 * hf, 0.18 * dir * hf, 0.14 * dir * hf);
    add(B.upperArmR, -0.22 * hf, 0, 0.16 * hf); add(B.lowerArmR, 0.26 * hf, 0, 0);
    add(B.upperArmL, -0.18 * hf, 0, -0.2 * hf); add(B.lowerArmL, 0.24 * hf, 0, 0);
    hipsDy -= 0.035 * hf;
  }

  if (breath > 0.02 && !ch.dead && !f.lying && !f.downed && !f.resting) {
    m.breathPhase = (m.breathPhase || 0) + dt * (2.2 + breath * 3.6);
    const h = Math.sin(m.breathPhase); bob = h;
    add(B.abdomen, -0.045 * breath + h * 0.09 * breath, 0, 0);
    add(B.torso, -0.04 * breath + h * 0.095 * breath, 0, 0);
    add(B.neck, h * 0.05 * breath, 0, 0);
    add(B.head, -0.07 * breath + h * 0.075 * breath, 0, 0);
    add(B.upperArmR, h * 0.08 * breath, 0, 0.05 * breath + h * 0.08 * breath);
    add(B.upperArmL, h * 0.08 * breath, 0, -0.05 * breath - h * 0.08 * breath);
    hipsDy += h * 0.02 * breath;
  }

  if (!list.length && Math.abs(hipsDy) < 1e-4) { m.breathPhase = m.breathPhase || 0; return 0; }
  ch.root.updateMatrixWorld(true);
  const rootQ = new THREE.Quaternion(); ch.root.getWorldQuaternion(rootQ);
  const rootInv = rootQ.clone().invert();
  // capture each parent's world rotation from the untouched clip pose first
  const work = [];
  for (const it of list) {
    if (Math.abs(it.rx) + Math.abs(it.ry) + Math.abs(it.rz) < 0.0005) continue;
    const pq = new THREE.Quaternion(); it.bone.parent.getWorldQuaternion(pq);
    work.push({ bone: it.bone, pq, rx: it.rx, ry: it.ry, rz: it.rz });
  }
  const clean = m.clean;
  for (const a of work) if (!clean.has(a.bone)) clean.set(a.bone, { q: a.bone.quaternion.clone(), p: a.bone.position.clone() });
  for (const a of work) {
    _rigE.set(a.rx, a.ry, a.rz, 'XYZ'); _rigQ.setFromEuler(_rigE);
    const corr = a.pq.clone().invert().multiply(rootQ).multiply(_rigQ).multiply(rootInv).multiply(a.pq);
    a.bone.quaternion.premultiply(corr);
  }
  // body drop / rise in character space (Y = up): Body carries both the spine and the leg joints
  const bodyBone = B.body || B.hips;
  if (bodyBone && Math.abs(hipsDy) > 1e-4) {
    if (!clean.has(bodyBone)) clean.set(bodyBone, { q: bodyBone.quaternion.clone(), p: bodyBone.position.clone() });
    const p = bodyBone.parent; const pq = new THREE.Quaternion(); p.getWorldQuaternion(pq);
    const ps = p.getWorldScale(_rigS);
    _rigV.set(0, hipsDy, 0).applyQuaternion(rootQ).applyQuaternion(pq.invert());
    bodyBone.position.x += _rigV.x / (ps.x || 1); bodyBone.position.y += _rigV.y / (ps.y || 1); bodyBone.position.z += _rigV.z / (ps.z || 1);
  }
  ch.root.updateMatrixWorld(true);
  return bob;
}
const _rigQ = new THREE.Quaternion(); const _rigE = new THREE.Euler(); const _rigV = new THREE.Vector3(); const _rigS = new THREE.Vector3();

/** Create a humanoid low-poly character. Returns a group of rig references for procedural animation. */
export function buildCharacter(appearance = {}) {
  const L = resolveLook(appearance);
  const sc = L.heightV, bulk = L.buildV, female = L.body === 'female';
  const shoulderW = bulk * (female ? 0.86 : 1.03);
  const hipW = bulk * (female ? 1.08 : 0.98);

  const M = {
    skin: flat(L.skinC, { roughness: 0.68 }),
    cloth: fabricMat(L.clothC, { roughness: 0.93 }),
    accent: fabricMat(L.accentC, { roughness: 0.9 }),
    pants: fabricMat(L.pantsC, { roughness: 0.93 }),
    gloves: flat(L.gloveC, { roughness: 0.78 }),
    boots: flat(L.bootC, { roughness: 0.7, metalness: 0.08 }),
    hair: flat(L.hairC, { roughness: 0.95 }),
    dark: flat('#15171a', { roughness: 0.8 }),
    steel: flat('#3d4449', { roughness: 0.4, metalness: 0.65 }),
    pack: fabricMat(L.packC, { roughness: 0.92 }),
    eyeW: flat('#d8d2c4', { roughness: 0.5 }),
    eyeI: flat(L.eyeC, { roughness: 0.35 }),
    sole: flat('#111214', { roughness: 0.9 }),
    scar: flat('#7c3d32', { roughness: 0.8 }),
  };

  const root = new THREE.Group();
  const body = new THREE.Group(); body.position.y = 0.0; root.add(body);
  const hips = new THREE.Group(); hips.position.y = 0.90 * sc; body.add(hips);

  // pelvis
  add(hips, cap(0.125, 0.09), M.pants, [0, 0.02, 0], [1.25 * hipW, 1, 0.84]);
  add(hips, BOX, M.dark, [0, 0.075, 0], [0.275 * hipW, 0.038, 0.19]); // belt
  add(hips, BOX, M.steel, [0.02, 0.075, -0.1], [0.055, 0.045, 0.02]); // buckle

  // torso
  const torso = new THREE.Group(); torso.position.y = 0.05 * sc; hips.add(torso);
  const chest = add(torso, cap(0.15, 0.22), M.cloth, [0, 0.275, 0], [1.28 * shoulderW, 1, 0.74 + (bulk - 1) * 0.25]);
  add(torso, cap(0.12, 0.1), M.cloth, [0, 0.1, 0], [1.1 * shoulderW, 1, 0.74]);

  // top layers
  const top = L.top;
  if (top === 'jacket' || top === 'coat') {
    const shell = add(torso, cap(0.165, 0.24), M.cloth, [0, 0.29, 0.005], [1.24 * shoulderW, 1, 0.8]);
    add(torso, BOX, M.accent, [0, 0.38, -0.145], [0.035, 0.46, 0.02]); // zip
    add(torso, BOX, M.cloth, [-0.075, 0.54, -0.04], [0.09, 0.07, 0.18], [0, 0, 0.45]); // collar
    add(torso, BOX, M.cloth, [0.075, 0.54, -0.04], [0.09, 0.07, 0.18], [0, 0, -0.45]);
    if (top === 'coat') add(hips, cap(0.17, 0.26), M.cloth, [0, -0.17, 0.01], [1.18 * hipW, 1, 0.86]);
  } else if (top === 'hoodie') {
    add(torso, cap(0.168, 0.23), M.cloth, [0, 0.285, 0.01], [1.25 * shoulderW, 1, 0.84]);
    add(torso, SPH, M.cloth, [0, 0.52, 0.14], [0.34, 0.26, 0.25]); // hood
    add(torso, BOX, M.accent, [0, 0.14, -0.145], [0.22, 0.12, 0.04]); // pouch
    add(torso, BOX, M.accent, [-0.06, 0.4, -0.165], [0.014, 0.16, 0.01], [0, 0, 0.12]);
    add(torso, BOX, M.accent, [0.06, 0.4, -0.165], [0.014, 0.16, 0.01], [0, 0, -0.12]);
  } else if (top === 'tactical') {
    add(torso, cap(0.155, 0.22), M.cloth, [0, 0.275, 0], [1.3 * shoulderW, 1, 0.76]);
    add(torso, BOX, M.dark, [0, 0.3, -0.095], [0.31 * shoulderW, 0.3, 0.06]); // carrier
    for (let i = 0; i < 3; i++) add(torso, BOX, M.accent, [-0.1 + i * 0.1, 0.24, -0.135], [0.07, 0.12, 0.04]);
    add(torso, BOX, M.dark, [0, 0.42, 0.12], [0.3 * shoulderW, 0.24, 0.1]);
  } else if (top === 'flannel') {
    const plaid = flat('#ffffff', { roughness: 0.92 });
    plaid.map = getTexture('carpet', L.clothC); plaid.color.set(L.clothC); plaid.map.repeat.set(2, 2);
    add(torso, cap(0.164, 0.24), plaid, [0, 0.29, 0.005], [1.25 * shoulderW, 1, 0.8]);
    add(torso, BOX, M.accent, [0, 0.38, -0.15], [0.03, 0.44, 0.02]);
    add(torso, BOX, M.accent, [-0.075, 0.54, -0.04], [0.09, 0.06, 0.17], [0, 0, 0.45]);
    add(torso, BOX, M.accent, [0.075, 0.54, -0.04], [0.09, 0.06, 0.17], [0, 0, -0.45]);
  } else { // streetwear
    add(torso, cap(0.165, 0.23), M.cloth, [0, 0.285, 0.006], [1.25 * shoulderW, 1, 0.82]);
    add(torso, BOX, M.accent, [0, 0.33, -0.135], [0.3 * shoulderW, 0.13, 0.025]); // chest stripe
    add(torso, BOX, M.dark, [0, 0.42, -0.13], [0.2, 0.035, 0.026]);
    add(hips, BOX, M.accent, [0, 0.02, 0.11], [0.2, 0.08, 0.02]); // back print hint
  }

  // armor over top
  if (L.armor === 'vest' || L.armor === 'heavy') {
    const heavy = L.armor === 'heavy';
    add(torso, BOX, M.dark, [0, 0.3, -0.135], [0.32 * shoulderW, 0.3, 0.055]);
    add(torso, BOX, M.steel, [0, 0.33, 0.135], [0.3 * shoulderW, 0.32, 0.05]);
    if (heavy) {
      add(torso, BOX, M.steel, [-0.17 * shoulderW, 0.35, -0.13], [0.12, 0.17, 0.05], [0, 0, 0.3]);
      add(torso, BOX, M.steel, [0.17 * shoulderW, 0.35, -0.13], [0.12, 0.17, 0.05], [0, 0, -0.3]);
      add(torso, BOX, M.steel, [0, 0.47, 0.0], [0.38 * shoulderW, 0.05, 0.26]);
    }
    add(torso, BOX, M.steel, [0, 0.42, -0.14], [0.24 * shoulderW, 0.04, 0.06]);
  }

  // backpack
  const packDef = BACKPACKS.find(b => b.id === L.backpack);
  if (packDef && packDef.id !== 'none') {
    const big = packDef.id === 'military' ? 1.15 : packDef.id === 'tactical' ? 0.95 : 0.85;
    add(torso, BOX, M.pack, [0, 0.3, 0.2], [0.3 * big, 0.38 * big, 0.17]);
    add(torso, BOX, M.dark, [0, 0.24, 0.3], [0.2 * big, 0.13, 0.05]);
    add(torso, BOX, M.dark, [0, 0.42, 0.3], [0.18 * big, 0.1, 0.045]);
    add(torso, BOX, M.accent, [-0.14, 0.34, -0.105], [0.035, 0.4, 0.02], [0, 0, 0.05]);
    add(torso, BOX, M.accent, [0.14, 0.34, -0.105], [0.035, 0.4, 0.02], [0, 0, -0.05]);
  }

  // neck + head
  add(torso, CYL, M.skin, [0, 0.59, 0.005], [0.095, 0.1, 0.095]);
  const head = new THREE.Group(); head.position.set(0, 0.62, -0.005); torso.add(head);
  const faceKind = L.face || 'Oval';
  const faceScale = { Angular: [1.0, 1, 0.95], Oval: [0.95, 1.02, 1.0], Square: [1.08, 0.97, 0.96], Long: [0.93, 1.07, 1.02], Round: [1.05, 0.96, 1.0] }[faceKind] || [1, 1, 1];
  const headMesh = add(head, cap(0.102, 0.1), M.skin, [0, 0.125, 0], [faceScale[0], faceScale[1], faceScale[2]]);
  add(head, SPH, M.skin, [0, 0.035, -0.035], [0.17 * faceScale[0], 0.16, 0.17]); // jaw
  // ears
  add(head, SPH, M.skin, [-0.108, 0.135, 0.005], [0.045, 0.075, 0.055]);
  add(head, SPH, M.skin, [0.108, 0.135, 0.005], [0.045, 0.075, 0.055]);
  // eyes, brows, nose, mouth
  for (const sx of [-1, 1]) {
    add(head, SPH, M.eyeW, [sx * 0.04, 0.152, -0.097], [0.042, 0.028, 0.02]);
    add(head, SPH, M.eyeI, [sx * 0.04, 0.152, -0.106], [0.023, 0.024, 0.012]);
    add(head, BOX, M.hair, [sx * 0.04, 0.185, -0.103], [0.056, 0.013, 0.02], [0, 0, sx * -0.12]);
  }
  add(head, BOX, M.skin, [0, 0.115, -0.108], [0.032, 0.062, 0.045], [-0.15, 0, 0]);
  add(head, BOX, flat('#4a2b25', { roughness: 0.8 }), [0, 0.058, -0.098], [0.062, 0.012, 0.02]);

  // facial hair
  const fh = L.facialHair || 'Clean Shaven';
  const beardMat = flat(L.hairC, { roughness: 0.95 });
  if (fh === 'Stubble') { const m = add(head, SPH, beardMat, [0, 0.035, -0.04], [0.182, 0.15, 0.175]); m.material = flat(L.hairC, { roughness: 0.95, transparent: true, opacity: 0.24, depthWrite: false }); }
  if (fh === 'Mustache') add(head, BOX, beardMat, [0, 0.082, -0.108], [0.078, 0.022, 0.02]);
  if (fh === 'Goatee') { add(head, BOX, beardMat, [0, 0.082, -0.108], [0.074, 0.02, 0.02]); add(head, BOX, beardMat, [0, 0.015, -0.095], [0.05, 0.075, 0.04]); }
  if (fh === 'Full Beard') { add(head, SPH, beardMat, [0, 0.01, -0.045], [0.195, 0.18, 0.185]); add(head, BOX, beardMat, [0, 0.076, -0.108], [0.085, 0.022, 0.025]); }
  if (fh === 'Long Beard') { add(head, SPH, beardMat, [0, -0.01, -0.04], [0.205, 0.24, 0.19]); add(head, BOX, beardMat, [0, 0.076, -0.108], [0.085, 0.024, 0.025]); }

  // hair
  const hs = L.hairStyle || 'Short Crop';
  if (hs !== 'Bald') {
    const size = hs === 'Long Loose' || hs === 'Messy' || hs === 'Bun' ? 1.04 : 1.0;
    add(head, DOME, M.hair, [0, 0.19, 0.012], [0.222 * size * faceScale[0], 0.2 * size, 0.225 * size]);
    if (hs === 'Buzz Cut') add(head, BOX, M.hair, [0, 0.185, -0.092], [0.2, 0.035, 0.04]);
    if (hs === 'Short Crop') { add(head, BOX, M.hair, [-0.098, 0.15, -0.02], [0.028, 0.095, 0.13]); add(head, BOX, M.hair, [0.098, 0.15, -0.02], [0.028, 0.095, 0.13]); }
    if (hs === 'Slick Back') { add(head, SPH, M.hair, [0, 0.225, 0.035], [0.21, 0.12, 0.24]); }
    if (hs === 'Long Loose') { add(head, cap(0.085, 0.2), M.hair, [0, 0.02, 0.085], [1.55, 1, 0.55]); add(head, BOX, M.hair, [-0.105, 0.07, 0.015], [0.036, 0.26, 0.13]); add(head, BOX, M.hair, [0.105, 0.07, 0.015], [0.036, 0.26, 0.13]); }
    if (hs === 'Ponytail') { add(head, cap(0.045, 0.18), M.hair, [0, 0.03, 0.13], [1, 1, 1], [0.5, 0, 0]); add(head, SPH, M.dark, [0, 0.14, 0.075], [0.07, 0.035, 0.05]); }
    if (hs === 'Bun') { add(head, SPH, M.hair, [0, 0.24, 0.09], [0.14, 0.13, 0.13]); }
    if (hs === 'Mohawk') { add(head, BOX, M.hair, [0, 0.285, 0.005], [0.055, 0.11, 0.24]); add(head, BOX, M.hair, [0, 0.24, -0.09], [0.055, 0.08, 0.06]); }
    if (hs === 'Messy') { for (let i = 0; i < 5; i++) add(head, SPH, M.hair, [-0.07 + i * 0.035, 0.275 + (i % 2) * 0.02, 0.01 + (i % 2 ? 0.04 : -0.03)], [0.075, 0.065, 0.1]); }
  }

  // scar
  if (L.scar === 'Cheek Scar') add(head, BOX, M.scar, [0.063, 0.09, -0.1], [0.012, 0.085, 0.015], [0, 0, -0.25]);
  if (L.scar === 'Brow Scar') add(head, BOX, M.scar, [-0.044, 0.185, -0.105], [0.06, 0.014, 0.018], [0, 0, 0.2]);
  if (L.scar === 'Burn Mark') add(head, SPH, flat('#6b3830', { roughness: 0.85, transparent: true, opacity: 0.7 }), [-0.07, 0.09, -0.068], [0.085, 0.11, 0.07]);

  // headgear (draw before mask)
  const hg = L.headgear || 'none';
  if (hg === 'beanie') { add(head, DOME_FULL, M.accent, [0, 0.2, 0.008], [0.235, 0.245, 0.235]); add(head, CYL, M.dark, [0, 0.185, 0.005], [0.235, 0.052, 0.238]); }
  if (hg === 'cap') { add(head, DOME_FULL, M.accent, [0, 0.21, 0.008], [0.23, 0.2, 0.23]); add(head, BOX, M.accent, [0, 0.19, -0.17], [0.22, 0.025, 0.15], [-0.12, 0, 0]); }
  if (hg === 'helmet') { add(head, DOME, M.steel, [0, 0.19, 0.005], [0.245, 0.235, 0.255]); add(head, BOX, M.dark, [0, 0.2, -0.01], [0.25, 0.035, 0.27]); add(head, BOX, M.steel, [-0.11, 0.15, 0], [0.04, 0.11, 0.16]); add(head, BOX, M.steel, [0.11, 0.15, 0], [0.04, 0.11, 0.16]); }
  if (hg === 'hardhat') { add(head, DOME, flat('#d9a52c', { roughness: 0.5 }), [0, 0.19, 0.0], [0.235, 0.22, 0.25]); add(head, BOX, flat('#d9a52c', { roughness: 0.5 }), [0, 0.205, -0.12], [0.24, 0.028, 0.21]); add(head, BOX, flat('#c18f1f', { roughness: 0.5 }), [0, 0.28, 0.0], [0.035, 0.045, 0.25]); }
  if (hg === 'hood') { add(head, SPH, M.cloth, [0, 0.14, 0.085], [0.33, 0.36, 0.27]); add(head, BOX, M.cloth, [-0.125, 0.12, 0.0], [0.07, 0.32, 0.24]); add(head, BOX, M.cloth, [0.125, 0.12, 0.0], [0.07, 0.32, 0.24]); }

  // mask
  const mk = L.mask || 'none';
  if (mk === 'bandana') { add(head, SPH, M.accent, [0, 0.035, -0.045], [0.2, 0.135, 0.19]); add(head, BOX, M.accent, [0, 0.05, 0.1], [0.2, 0.07, 0.06], [0.25, 0, 0]); }
  if (mk === 'surgical') { add(head, BOX, flat('#9cb9bf', { roughness: 0.9 }), [0, 0.055, -0.1], [0.15, 0.1, 0.055]); add(head, BOX, flat('#d7e3e2'), [-0.085, 0.135, -0.04], [0.012, 0.008, 0.12], [0, 0.2, 0]); add(head, BOX, flat('#d7e3e2'), [0.085, 0.135, -0.04], [0.012, 0.008, 0.12], [0, -0.2, 0]); }
  if (mk === 'skull') { add(head, SPH, flat('#d6d1c3', { roughness: 0.7 }), [0, 0.045, -0.055], [0.205, 0.15, 0.19]); add(head, BOX, flat('#151515'), [-0.045, 0.065, -0.146], [0.045, 0.05, 0.02]); add(head, BOX, flat('#151515'), [0.045, 0.065, -0.146], [0.045, 0.05, 0.02]); for (let i = -1; i <= 1; i++) add(head, BOX, flat('#151515'), [i * 0.03, 0.005, -0.135], [0.012, 0.045, 0.02]); }
  if (mk === 'gas') { add(head, SPH, M.dark, [0, 0.085, -0.06], [0.23, 0.2, 0.23]); add(head, CYL, M.steel, [-0.058, 0.145, -0.115], [0.085, 0.035, 0.085], [Math.PI / 2, 0, 0]); add(head, CYL, M.steel, [0.058, 0.145, -0.115], [0.085, 0.035, 0.085], [Math.PI / 2, 0, 0]); add(head, CYL, M.accent, [-0.07, 0.03, -0.11], [0.075, 0.09, 0.075]); add(head, CYL, M.accent, [0.07, 0.03, -0.11], [0.075, 0.09, 0.075]); add(head, CYL, M.dark, [0, 0.015, -0.125], [0.1, 0.08, 0.1], [Math.PI / 2, 0, 0]); }
  if (mk === 'balaclava') { add(head, SPH, flat('#1b1e21', { roughness: 0.95 }), [0, 0.135, 0.02], [0.235, 0.29, 0.235]); add(head, BOX, flat('#1b1e21'), [0, 0.06, -0.08], [0.19, 0.105, 0.07]); add(head, BOX, flat('#0c0d0e'), [-0.04, 0.15, -0.108], [0.048, 0.024, 0.014]); add(head, BOX, flat('#0c0d0e'), [0.04, 0.15, -0.108], [0.048, 0.024, 0.014]); }
  if (hg === 'helmet') { add(head, BOX, M.dark, [0, 0.125, -0.115], [0.055, 0.022, 0.012]); }

  // ------ Arms ------
  const armX = 0.225 * shoulderW + 0.035;
  function makeArm(sx) {
    const sleeveMat = (top === 'tactical' || top === 'streetwear') && L.sleeves === 'short' ? M.skin : M.cloth;
    const shoulder = new THREE.Group(); shoulder.position.set(sx * armX, 0.455, 0); torso.add(shoulder);
    // deltoid / shoulder cap: round outer cap plus rolled sleeve seam
    add(shoulder, SPH, sleeveMat, [0, 0.015, 0], [0.185 * bulk, 0.17, 0.185]);
    add(shoulder, taper(0.060 * bulk, 0.050 * bulk, 0.31), sleeveMat, [0, -0.155, 0], [1, 1, 0.94]);
    add(shoulder, BOX, M.accent, [sx * 0.045, -0.13, 0], [0.014, 0.19, 0.085]); // sleeve seam
    if (top === 'jacket' || top === 'coat' || top === 'flannel') add(shoulder, BOX, M.accent, [sx * 0.07, -0.1, 0], [0.012, 0.24, 0.11]);
    if (L.armor === 'heavy') { add(shoulder, SPH, M.steel, [sx * 0.028, 0.025, 0], [0.205, 0.18, 0.21]); add(shoulder, BOX, M.dark, [sx * 0.09, 0.02, 0], [0.035, 0.02, 0.15]); }
    const elbow = new THREE.Group(); elbow.position.set(0, -0.32, 0); shoulder.add(elbow);
    add(elbow, SPH, sleeveMat, [0, 0, 0], [0.105, 0.105, 0.105]);
    if (L.armor !== 'none' && L.armor !== 'light') add(elbow, BOX, M.steel, [0, 0.005, 0.055], [0.09, 0.105, 0.05]); // elbow pad
    add(elbow, taper(0.050 * bulk, 0.040 * bulk, 0.27), sleeveMat, [0, -0.15, 0], [1, 1, 0.94]);
    if (top === 'tactical' || top === 'hoodie' || top === 'streetwear' || top === 'coat') add(elbow, CYL, M.accent, [0, -0.265, 0], [0.1, 0.055, 0.1]); // ribbed cuff
    // wrist + articulated gloved hand
    const hand = new THREE.Group(); hand.position.set(0, -0.32, 0); elbow.add(hand);
    add(hand, CYL, M.glove, [0, 0.015, 0], [0.082, 0.055, 0.082]);
    add(hand, BOX, M.glove, [0, -0.045, -0.008], [0.094, 0.095, 0.062]); // palm
    add(hand, BOX, M.glove, [0, -0.075, -0.046], [0.088, 0.05, 0.035]); // knuckle guard
    for (let i = 0; i < 4; i++) {
      const fx = -0.033 + i * 0.022;
      add(hand, cap(0.0105, 0.045), M.glove, [fx, -0.115, -0.02], [1, 1, 1], [0.42, 0, 0]);
      add(hand, cap(0.009, 0.03), M.glove, [fx, -0.145, -0.046], [1, 1, 1], [0.95, 0, 0]);
    }
    add(hand, cap(0.012, 0.042), M.glove, [sx * -0.058, -0.058, -0.022], [1, 1, 1], [0.45, 0, sx * 0.72]); // thumb
    if (L.gloves !== 'none') add(hand, BOX, M.dark, [0, -0.035, 0.03], [0.07, 0.04, 0.03]); // glove strap
    return { shoulder, elbow, hand };
  }
  const armR = makeArm(1), armL = makeArm(-1);

  // ------ Legs ------
  function makeLeg(sx) {
    const hip = new THREE.Group(); hip.position.set(sx * 0.105 * hipW, -0.01, 0); hips.add(hip);
    // shaped thigh with outer seam and cargo pocket
    add(hip, taper(0.088 * bulk, 0.066 * bulk, 0.42), M.pants, [0, -0.225, 0], [1.06, 1, 1.08]);
    add(hip, BOX, M.pants, [sx * 0.075 * bulk, -0.22, 0.008], [0.028, 0.15, 0.12]); // cargo pocket
    add(hip, BOX, M.dark, [sx * 0.09 * bulk, -0.165, 0.008], [0.012, 0.03, 0.125]); // pocket flap
    if (L.armor === 'heavy') add(hip, BOX, M.steel, [sx * 0.02, -0.2, -0.058], [0.11, 0.19, 0.055]);
    if (top === 'streetwear' || top === 'flannel') add(hip, BOX, M.accent, [sx * 0.078, -0.22, 0.0], [0.012, 0.38, 0.1]); // side stripe
    if (sx > 0) { // thigh holster on right leg
      add(hip, BOX, M.dark, [0.095, -0.22, 0.02], [0.042, 0.16, 0.09]);
      add(hip, BOX, M.dark, [0.095, -0.13, 0.02], [0.055, 0.025, 0.11]);
    }
    const knee = new THREE.Group(); knee.position.set(0, -0.43, 0); hip.add(knee);
    add(knee, SPH, M.pants, [0, 0, 0], [0.124, 0.118, 0.126]);
    // articulated knee pad on armoured / tactical outfits
    if (L.armor !== 'none' || top === 'tactical') add(knee, BOX, M.dark, [0, 0.0, -0.062], [0.105, 0.11, 0.055]);
    add(knee, taper(0.066 * bulk, 0.050 * bulk, 0.33), M.pants, [0, -0.19, 0.004], [1.05, 1, 1.02]);
    // lace-up combat boot
    add(knee, CYL, M.boots, [0, -0.30, 0], [0.118, 0.15, 0.122]); // boot shaft
    add(knee, CYL, M.dark, [0, -0.228, 0], [0.126, 0.038, 0.128]); // padded collar
    add(knee, BOX, M.boots, [0, -0.39, -0.035], [0.105, 0.085, 0.235]); // foot upper
    add(knee, SPH, M.boots, [0, -0.405, -0.155], [0.108, 0.088, 0.12]); // rounded toe cap
    add(knee, BOX, M.dark, [0, -0.405, 0.075], [0.098, 0.08, 0.07]); // heel counter
    add(knee, BOX, M.sole, [0, -0.448, -0.035], [0.112, 0.03, 0.27]);
    add(knee, BOX, M.sole, [0, -0.46, 0.07], [0.105, 0.022, 0.09]);
    for (let i = 0; i < 3; i++) add(knee, BOX, M.cloth, [0, -0.295 - i * 0.043, -0.078 + i * 0.008], [0.082, 0.012, 0.02]); // laces
    const foot = new THREE.Group(); foot.position.set(0, -0.39, -0.035); knee.add(foot);
    return { hip, knee, foot };
  }
  const legR = makeLeg(1), legL = makeLeg(-1);

  // extra torso detail: jacket collar, shoulder yoke, chest pockets, belt pouches, backpack straps
  if (top === 'jacket' || top === 'coat' || top === 'flannel') {
    add(torso, BOX, M.accent, [0, 0.235, -0.146], [0.26, 0.022, 0.015]); // chest seam
    for (const sx of [-1, 1]) {
      add(torso, BOX, M.cloth, [sx * 0.1, 0.2, -0.137], [0.105, 0.085, 0.035]); // chest pocket
      add(torso, BOX, M.accent, [sx * 0.1, 0.245, -0.158], [0.11, 0.018, 0.012]); // pocket flap
      add(torso, SPH, M.steel, [sx * 0.1, 0.235, -0.166], [0.02, 0.02, 0.012]); // snap
    }
  }
  // belt pouches and canteen
  add(hips, BOX, M.pack, [-0.15 * hipW, 0.045, -0.02], [0.085, 0.11, 0.075]);
  add(hips, BOX, M.dark, [-0.15 * hipW, 0.1, -0.02], [0.09, 0.025, 0.08]);
  add(hips, CYL, M.steel, [0.17 * hipW, 0.04, 0.02], [0.075, 0.13, 0.075]);

  // weapon mount on torso (right shoulder side)
  const weaponMount = new THREE.Group(); torso.add(weaponMount);
  weaponMount.position.set(0.17, 0.22, -0.14);

  // detachable magazine prop for reload animations
  const magProp = new THREE.Group();
  add(magProp, BOX, flat('#1b1e21', { roughness: 0.45, metalness: 0.65 }), [0, -0.05, 0], [0.035, 0.13, 0.055]);
  add(magProp, BOX, flat('#c7a04a', { roughness: 0.35, metalness: 0.75 }), [0, -0.115, 0], [0.04, 0.02, 0.06]);
  magProp.visible = false; torso.add(magProp);

  // Real rigged GLB character (Quaternius CC0 animated men / women). The procedural body stays hidden as a fallback.
  let glb = null;
  if (typeof window !== 'undefined') {
    const tint = { Skin: L.skinC, Hair: L.hairC, Shirt: L.clothC, Pants: L.pantsC, Socks: L.accentC, Eyes: L.eyeC };
    for (const rel of pickCharacterModel(L)) {
      const g = makeModel(rel, { fit: { h: 1.78 * sc }, rot: [0, Math.PI, 0], skinned: true, cloneMats: true, tint });
      if (!g) continue;
      g.scale.x *= 1 + (bulk - 1) * 0.12; g.scale.z *= 1 + (bulk - 1) * 0.12;
      root.add(g);
      // hide the procedural body meshes but keep the weapon mount + groups (weapon handling still uses them)
      body.traverse((o) => { if (o.isMesh) o.visible = false; });
      const clips = getCharacterClips(rel) || {};
      const mixer = new THREE.AnimationMixer(g);
      const handMount = new THREE.Group(); handMount.visible = false; root.add(handMount);
      const find = (n) => g.getObjectByName(n) || g.getObjectByName(n.replace(/\./g, '')) || null;
      const palm = find('Palm.R') || find('MiddleHand.R') || null;
      const palmL = find('Palm.L') || find('MiddleHand.L') || null;
      // detachable magazine that rides the left palm during reloads
      const magGlb = new THREE.Group();
      add(magGlb, BOX, flat('#1b1e21', { roughness: 0.45, metalness: 0.65 }), [0, -0.06, 0], [0.035, 0.13, 0.055]);
      add(magGlb, BOX, flat('#c7a04a', { roughness: 0.35, metalness: 0.75 }), [0, -0.125, 0], [0.04, 0.02, 0.06]);
      magGlb.visible = false; root.add(magGlb);
      const bones = {
        body: find('Body'), hips: find('Hips'), abdomen: find('Abdomen'), torso: find('Torso'), neck: find('Neck'), head: find('Head'),
        upperArmR: find('UpperArm.R'), lowerArmR: find('LowerArm.R'), shoulderR: find('Shoulder.R'),
        upperArmL: find('UpperArm.L'), lowerArmL: find('LowerArm.L'), shoulderL: find('Shoulder.L'),
        upperLegR: find('UpperLeg.R'), lowerLegR: find('LowerLeg.R'), footR: find('Foot.R'),
        upperLegL: find('UpperLeg.L'), lowerLegL: find('LowerLeg.L'), footL: find('Foot.L'),
      };
      glb = { group: g, mixer, clips, current: null, currentName: '', rel, clipsAll: clips.all || [], handMount, palm, palmL, magGlb, bones, breathPhase: 0, clean: new Map(), tmpV: new THREE.Vector3() };
      playClip(glb, 'idle');
      if (clips.run) { const a = mixer.clipAction(clips.run); a.play(); a.stop(); }
      break;
    }
  }
  const ch = {
    root, body, hips, torso, head, armR, armL, legR, legL, weaponMount, magProp, look: L, sc, bulk, shoulderW, glb,
    materials: M, flashMats: [M.skin, M.cloth, M.pants], height: 1.78 * sc,
    phase: 0, moveAmt: 0, stance: 'stand', currentWeapon: null, weaponHold: 'melee', weaponWeight: 2, baseHipsY: 0.90 * sc,
    dead: false, deadT: 0, lean: 0, sprint: 0, limpAmt: 0,
  };
  return ch;
}

export function setCharacterWeapon(ch, mesh) {
  // mesh built by buildWeaponMesh (not added to a scene yet) or null
  const wParent = (ch.glb && ch.glb.handMount) ? ch.glb.handMount : ch.weaponMount;
  if (ch.currentWeapon && (ch.currentWeapon.parent === ch.weaponMount || ch.currentWeapon.parent === (ch.glb && ch.glb.handMount))) ch.currentWeapon.parent.remove(ch.currentWeapon);
  ch.currentWeapon = mesh;
  if (mesh) {
    wParent.add(mesh);
    ch.weaponHold = mesh.userData.hold || 'melee';
    mesh.visible = !mesh.userData.hide;
  } else { ch.weaponHold = 'melee'; }
}

/** Procedural animation. p: { speed, stance, aiming, sprinting, attack (0..1 or -1), reload (0..1 or -1), resting, lean, pitch, strafe, hitT, weaponDrawn } */
export function animateCharacter(ch, dt, p = {}) {
  const stance = p.stance || ch.stance || 'stand';
  ch.stance = stance;
  const speed = p.speed || 0;
  const aiming = !!p.aiming;
  const sprinting = !!p.sprinting;
  const resting = !!p.resting;
  const lying = !!p.lying;
  const downed = !!p.downed;
  const limp = THREE.MathUtils.clamp(p.limp || 0, 0, 1);
  const clamber = (p.clamberT != null && p.clamberT >= 0 && p.clamberT <= 1) ? p.clamberT : -1;
  const execution = (p.executeT != null && p.executeT >= 0 && p.executeT <= 1) ? p.executeT : -1;
  const swapT = THREE.MathUtils.clamp(p.swapT || 0, 0, 1);
  const hold = p.hold || ch.weaponHold;
  const heavy = Math.min(1, Math.max(0.55, 1.15 - (ch.weaponWeight || 2) * 0.055));
  const moving = speed > 0.25;
  const proneLike = stance === 'prone' || downed;
  const ampTarget = clamber >= 0 ? 0.35 : sprinting ? 0.92 * heavy : stance === 'crouch' ? 0.36 : stance === 'kneel' ? 0.28 : proneLike ? 0.34 : 0.55;
  ch.moveAmt = THREE.MathUtils.damp(ch.moveAmt, moving && !resting ? 1 : 0, 9, dt);
  if (moving) ch.phase += dt * (clamber >= 0 ? 6 : sprinting ? 10.2 : stance === 'crouch' ? 5.4 : stance === 'kneel' ? 3.8 : proneLike ? 4.4 : 7.2) * (0.75 + Math.min(1, speed / 6) * 0.4);
  const backward = !!p.backward && !sprinting;
  const strafe = THREE.MathUtils.clamp(p.strafe || 0, -1, 1);
  ch.deadT = ch.dead ? Math.min(1, ch.deadT + dt * 2.6) : 0;
  const sw = Math.sin(ch.phase), cw = Math.cos(ch.phase);
  const amp = ampTarget * ch.moveAmt;
  const D = (cur, target, rate = 12) => THREE.MathUtils.damp(cur, target, rate, dt);

  // Body / stance
  let targetBodyRotX = 0, targetBodyY = 0.175, targetLean = 0, targetBodyRoll = 0;
  if (ch.dead) {
    targetBodyRotX = 1.45 * easeOut(ch.deadT); targetBodyY = 0.16 * easeOut(ch.deadT);
  } else if (lying) {
    targetBodyRotX = -1.35; targetBodyY = 0.22;
  } else if (downed) {
    targetBodyRotX = aiming ? -0.72 : -1.28; targetBodyY = aiming ? 0.36 : 0.3;
  } else if (stance === 'prone') {
    targetBodyRotX = aiming ? -0.62 : -1.2; targetBodyY = aiming ? 0.34 : 0.3;
  }
  if (clamber >= 0) {
    // clamber / vault over a waist-high obstacle: crouch body, lean forward, tuck legs
    const k = Math.sin(clamber * Math.PI);
    targetBodyRotX = -0.55 * k; targetBodyY = 0.2 + 0.22 * k;
  }
  targetLean = (p.lean || 0) * (aiming ? 0.3 : 0.16);
  // limp adds a rolling gait to the whole body and a slight sideways shift
  targetBodyRoll = limp > 0 ? -Math.sin(ch.phase) * 0.055 * limp * ch.moveAmt : 0;
  if (limp > 0.05) targetBodyY -= Math.abs(Math.sin(ch.phase)) * 0.025 * limp * ch.moveAmt;
  ch.body.rotation.x = D(ch.body.rotation.x, targetBodyRotX, ch.dead ? 8 : 10);
  ch.body.position.y = D(ch.body.position.y, targetBodyY, 10);
  ch.body.position.x = D(ch.body.position.x, (p.lean || 0) * 0.075, 10);
  ch.body.rotation.z = D(ch.body.rotation.z, -targetLean + targetBodyRoll, 12);
  ch.body.rotation.y = D(ch.body.rotation.y, -strafe * 0.07, 10);

  // Hips height
  let hipY = ch.baseHipsY;
  if (stance === 'crouch') hipY = ch.baseHipsY - 0.3 * ch.sc;
  if (stance === 'kneel') hipY = ch.baseHipsY - 0.42 * ch.sc;
  if (resting) hipY = ch.baseHipsY - 0.42 * ch.sc;
  if (stance === 'prone' || lying || ch.dead || downed) hipY = ch.baseHipsY;
  if (clamber >= 0) hipY = ch.baseHipsY - 0.18 * Math.sin(clamber * Math.PI) * ch.sc;
  ch.hips.position.y = D(ch.hips.position.y, hipY, 12);

  // torso
  let tRotX = 0, tRotY = 0, tRotZ = 0;
  if (resting) tRotX = 0.05;
  else if (stance === 'crouch') tRotX = -0.18;
  else if (stance === 'kneel') tRotX = -0.12;
  else if (sprinting) tRotX = -0.16;
  else if (backward) tRotX = 0.08;
  else if (proneLike) tRotX = aiming ? 0.25 : 0.06;
  if (aiming) tRotX += (p.pitch || 0) * 0.18;
  if (p.hitT > 0) {
    const hk = Math.sin(p.hitT * 32) * Math.min(1, p.hitT * 3);
    tRotX += hk * 0.12; tRotY += hk * 0.14 * (p.hitDir || 1); tRotZ += hk * 0.06 * (p.hitDir || 1);
  }
  if (p.attackT >= 0 && p.attackT <= 1) tRotY = Math.sin(p.attackT * Math.PI) * 0.55 - 0.12;
  if (execution >= 0) tRotY = -Math.sin(execution * Math.PI) * 0.7 + 0.25;
  if (stance === 'prone' || downed) tRotY += (p.crawlTurn || 0) * 0.18;
  ch.torso.rotation.x = D(ch.torso.rotation.x, tRotX, 12);
  ch.torso.rotation.y = D(ch.torso.rotation.y, tRotY, 20);
  ch.torso.rotation.z = D(ch.torso.rotation.z, resting ? 0.24 : strafe * -0.09 + (limp > 0.05 ? -Math.sin(ch.phase) * 0.04 * limp * ch.moveAmt : 0), 10);
  ch.head.rotation.x = D(ch.head.rotation.x, aiming ? -(p.pitch || 0) * 0.45 : (stance === 'prone' || downed) ? -0.55 : resting ? 0.3 : 0, 10);
  ch.head.rotation.y = D(ch.head.rotation.y, -(p.lean || 0) * 0.18, 10);

  // Legs
  let legRSwing = sw * amp, legLSwing = -sw * amp;
  let kneeR = -Math.max(0, cw) * amp * 1.35, kneeL = -Math.max(0, -cw) * amp * 1.35;
  let legRZ = ch.dead ? 0.16 : 0.025, legLZ = ch.dead ? -0.16 : -0.025;
  if (backward) { legRSwing *= -0.82; legLSwing *= -0.82; kneeR = -Math.max(0, -cw) * amp * 1.15; kneeL = -Math.max(0, cw) * amp * 1.15; }
  if (stance === 'crouch' && !resting) { legRSwing += 0.72; legLSwing += 0.35; kneeR = -1.25; kneeL = -1.05; }
  if (stance === 'kneel' && !resting && !proneLike) { legRSwing = 1.2; legLSwing = -0.3; kneeR = -1.5; kneeL = -1.7; }
  if (resting) { legRSwing = 1.05; legLSwing = 1.0; kneeR = -1.45; kneeL = -1.45; }
  if (ch.dead) { legRSwing = 0.12; legLSwing = -0.15; kneeR = -0.25; kneeL = -0.35; }
  if (proneLike && !ch.dead) {
    // crawling: alternating knee drive and small leg kicks
    const c = Math.sin(ch.phase) * amp;
    legRSwing = 0.10 + c * 0.7; legLSwing = 0.10 - c * 0.7;
    kneeR = -0.25 - Math.max(0, c) * 0.9; kneeL = -0.25 - Math.max(0, -c) * 0.9;
    legRZ = 0.12; legLZ = -0.12;
  }
  if (clamber >= 0) {
    const k = Math.sin(clamber * Math.PI);
    legRSwing = 1.1 * k + 0.15; legLSwing = 0.75 * k + 0.05; kneeR = -1.6 * k; kneeL = -1.2 * k;
  }
  // strafing: lead leg steps sideways with abduction at the hip
  if (!proneLike && Math.abs(strafe) > 0.25 && moving) { legRZ += strafe * 0.2 * Math.max(0, sw) * ch.moveAmt; legLZ += strafe * 0.2 * Math.max(0, -sw) * ch.moveAmt; }
  // leg injury: right leg drags, stride shortens and knee stays stiffer
  if (limp > 0.05 && !ch.dead) {
    const drag = Math.max(0, Math.sin(ch.phase));
    legRSwing = legRSwing * (1 - 0.5 * limp) - 0.12 * limp * ch.moveAmt;
    kneeR = kneeR * (1 - 0.45 * limp) - 0.28 * limp * drag;
    legLSwing *= 1 + 0.12 * limp;
  }
  ch.legR.hip.rotation.x = D(ch.legR.hip.rotation.x, legRSwing, 16);
  ch.legL.hip.rotation.x = D(ch.legL.hip.rotation.x, legLSwing, 16);
  ch.legR.knee.rotation.x = D(ch.legR.knee.rotation.x, kneeR, 16);
  ch.legL.knee.rotation.x = D(ch.legL.knee.rotation.x, kneeL, 16);
  ch.legR.hip.rotation.z = D(ch.legR.hip.rotation.z, legRZ, 8);
  ch.legL.hip.rotation.z = D(ch.legL.hip.rotation.z, legLZ, 8);

  // Arms + weapon
  const attack = p.attackT >= 0 && p.attackT <= 1 ? p.attackT : -1;
  const reload = p.reloadT >= 0 && p.reloadT <= 1 ? p.reloadT : -1;
  let rX, rZ, rElb, lX, lZ, lElb, mX, mY, mZ, mRotX, mRotY, mRotZ;
  if (resting) {
    rX = 0.28; rZ = 0.3; rElb = 0.5; lX = 0.28; lZ = -0.3; lElb = 0.5;
    mX = 0.2; mY = 0.25; mZ = -0.02; mRotX = -0.7; mRotY = 0; mRotZ = 0;
  } else if (ch.dead || lying) {
    rX = 0.5; rZ = 0.9; rElb = 0.3; lX = 0.6; lZ = -0.9; lElb = 0.4;
    mX = 0.25; mY = 0.18; mZ = 0.02; mRotX = -0.3; mRotY = 0; mRotZ = 0;
  } else if (clamber >= 0) {
    // clamber / vault: arms reach forward to plant on the obstacle, then push off
    const k = Math.sin(clamber * Math.PI);
    rX = 1.1 + k * 1.0; rZ = 0.18; rElb = 0.5 - k * 0.25;
    lX = 0.95 + k * 0.95; lZ = -0.18; lElb = 0.55 - k * 0.2;
    mX = 0.2; mY = 0.2 + k * 0.05; mZ = -0.18; mRotX = -0.35 - k * 0.35; mRotY = 0; mRotZ = 0.06;
  } else if (execution >= 0) {
    // contextual finisher: overhead wind-up then driven strike, off-hand braces the target
    const wind = Math.min(1, execution / 0.35);
    const strike = execution > 0.38 ? Math.sin(Math.min(1, (execution - 0.38) / 0.42) * Math.PI) : 0;
    rX = 2.25 * wind - strike * 2.15; rZ = -0.22; rElb = 0.35 + wind * 0.55 - strike * 0.3;
    lX = 1.1 + wind * 0.25 + strike * 0.25; lZ = 0.22; lElb = 0.5;
    mX = 0.13; mY = 0.43; mZ = -0.26; mRotX = 0.4 - strike * 1.25; mRotY = 0; mRotZ = -strike * 0.35;
  } else if (proneLike) {
    if (aiming && !downed && hold !== 'melee') {
      // braced prone / downed aim
      const sight = (p.pitch || 0) * 0.45;
      rX = 1.2 + sight; rZ = -0.2; rElb = 0.38; lX = 1.3 + sight; lZ = 0.42; lElb = 0.42;
      mX = hold === 'long' ? 0.13 : 0.11; mY = 0.34; mZ = hold === 'long' ? -0.26 : -0.3; mRotX = (p.pitch || 0) - 0.14; mRotY = 0; mRotZ = 0;
    } else {
      // crawling: alternate reaching arms with elbow drag
      const c = Math.sin(ch.phase) * amp * 1.25;
      rX = 1.22 + c * 0.75; rZ = 0.22; rElb = 0.72 - Math.max(0, c) * 0.5;
      lX = 1.22 - c * 0.75; lZ = -0.22; lElb = 0.72 - Math.max(0, -c) * 0.5;
      mX = 0.2; mY = 0.18; mZ = -0.22; mRotX = -0.35; mRotY = 0; mRotZ = 0.05;
    }
  } else if (hold === 'melee' || (!ch.currentWeapon && p.unarmed) || ch.weaponHold === 'melee') {
    // melee / fists
    const swing = attack >= 0 ? Math.sin(attack * Math.PI) : 0;
    const unarmed = !ch.currentWeapon || ch.currentWeapon.userData.hide;
    rX = 0.42 + swing * (unarmed ? 1.35 : 1.05) + (unarmed ? 0 : 0.15);
    rZ = 0.05 - swing * 0.25; rElb = 0.62 - swing * 0.35;
    lX = -sw * amp * 0.8 + (unarmed && attack >= 0 ? 0.25 - swing * 0.6 : 0.14);
    lZ = -0.08; lElb = 0.25 + (unarmed && attack >= 0 ? 0.5 * swing : 0);
    if (unarmed && attack >= 0) { rX = 0.5 + Math.max(0, Math.sin(attack * Math.PI)) * 1.35; }
    // left hand counter-swing when armed melee
    if (!unarmed) { lX = -sw * amp * 0.55 + 0.2; lElb = 0.45; }
    mX = 0.2; mY = 0.2; mZ = -0.18; mRotX = -0.55 + swing * 1.25 - (attack < 0 ? 0.1 : 0); mRotY = 0; mRotZ = 0.06;
    if (sprinting) { rX = 0.25; rElb = 0.75; mRotX = -0.8; }
  } else if (aiming && !sprinting) {
    // aimed firearm
    const sight = (p.pitch || 0) * 0.55;
    rX = 1.18 + sight; rZ = -0.17; rElb = 0.42;
    lX = 1.27 + sight; lZ = 0.42; lElb = 0.46;
    const longGun = hold === 'long';
    mX = longGun ? 0.135 : 0.12; mY = longGun ? 0.46 : 0.43; mZ = longGun ? -0.28 : -0.34;
    mRotX = (p.pitch || 0) - (reload >= 0 ? Math.sin(reload * Math.PI) * 0.55 : 0);
    mRotY = 0; mRotZ = reload >= 0 ? Math.sin(reload * Math.PI) * 0.35 : (p.strafe || 0) * -0.04;
    if (reload >= 0) { lX = 0.95 + Math.sin(reload * Math.PI) * 0.35; lZ = 0.5; rX = 1.0; }
  } else {
    // lowered / hip carry
    const bob = moving ? Math.sin(ch.phase * 2) * 0.02 * ch.moveAmt : 0;
    if (hold === 'pistol') {
      rX = sprinting ? 0.3 : 0.45; rZ = 0.03; rElb = 0.78;
      lX = -sw * amp * 0.75; lZ = -0.07; lElb = 0.18 + Math.max(0, sw) * 0.25;
      mX = 0.165; mY = 0.2 + bob; mZ = -0.18; mRotX = -0.62; mRotY = 0; mRotZ = 0.03;
    } else {
      rX = sprinting ? 0.32 : 0.42; rZ = 0.1; rElb = 0.66;
      lX = -sw * amp * 0.65; lZ = 0.35; lElb = 0.62;
      mX = 0.19; mY = 0.18 + bob; mZ = -0.22; mRotX = -0.5; mRotY = 0.06; mRotZ = 0.05;
    }
    if (reload >= 0) { mRotZ = Math.sin(reload * Math.PI) * 0.5; mRotX = -0.2; lX = 0.85 + Math.sin(reload * Math.PI * 2) * 0.15; lZ = 0.45; lElb = 0.85; }
  }
  // lean shifts right arm, already via body rotation
  // weapon switch / draw lowers the weapon briefly
  mY -= swapT * 0.1; mZ += swapT * 0.05; mRotX += swapT * 0.25;
  // limp reduces arm swing on the injured side
  if (limp > 0.05 && !aiming && !resting && !proneLike) rX += Math.sin(ch.phase) * 0.1 * limp * ch.moveAmt;
  ch.armR.shoulder.rotation.x = D(ch.armR.shoulder.rotation.x, rX, 14);
  ch.armR.shoulder.rotation.z = D(ch.armR.shoulder.rotation.z, rZ, 14);
  ch.armR.elbow.rotation.x = D(ch.armR.elbow.rotation.x, rElb, 14);
  ch.armL.shoulder.rotation.x = D(ch.armL.shoulder.rotation.x, lX, 14);
  ch.armL.shoulder.rotation.z = D(ch.armL.shoulder.rotation.z, lZ, 14);
  ch.armL.elbow.rotation.x = D(ch.armL.elbow.rotation.x, lElb, 14);
  ch.weaponMount.position.set(D(ch.weaponMount.position.x, mX, 14), D(ch.weaponMount.position.y, mY, 14), D(ch.weaponMount.position.z, mZ, 14));
  ch.weaponMount.rotation.x = D(ch.weaponMount.rotation.x, mRotX, 16);
  ch.weaponMount.rotation.y = D(ch.weaponMount.rotation.y, mRotY || 0, 12);
  ch.weaponMount.rotation.z = D(ch.weaponMount.rotation.z, mRotZ || 0, 14);

  // detachable magazine prop follows the reload phases (remove → stow → fresh mag → seat)
  const rm = p.reloadT >= 0 && p.reloadT <= 1 ? p.reloadT : -1;
  if (rm >= 0 && hold !== 'melee' && !p.noMagProp) {
    ch.magProp.visible = true;
    let px, py, pz, pr = 0.12;
    if (rm < 0.35) { const k = rm / 0.35; px = 0.17; py = 0.25 - k * 0.25; pz = -0.25 + k * 0.12; pr = 0.12 + k * 0.5; }
    else if (rm < 0.62) { const k = (rm - 0.35) / 0.27; px = 0.16 - k * 0.02; py = -0.02; pz = -0.1 + k * 0.02; pr = 0.6; }
    else { const k = (rm - 0.62) / 0.38; px = 0.17; py = 0.02 + k * 0.27; pz = -0.1 - k * 0.17; pr = 0.6 - k * 0.45; }
    ch.magProp.position.set(D(ch.magProp.position.x, px, 22), D(ch.magProp.position.y, py, 22), D(ch.magProp.position.z, pz, 22));
    ch.magProp.rotation.x = D(ch.magProp.rotation.x, pr, 18);
  } else if (ch.magProp.visible) ch.magProp.visible = false;

  // hit flash
  const em = p.hitT > 0 ? 0.45 * Math.min(1, p.hitT * 4) : 0;
  for (const m of ch.flashMats) { if (m.emissive) m.emissive.setRGB(em, em * 0.12, em * 0.1); }
  updateGlbCharacter(ch, dt, p);
}

function easeOut(t) { return 1 - (1 - t) * (1 - t); }

/** Change height of a built character slightly for per-actor variation (used rarely). */
export function randomizeLook(base = {}) { return { ...DEFAULT_APPEARANCE, ...base }; }
