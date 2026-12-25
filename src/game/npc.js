import * as THREE from 'three';
import { WEAPONS, getWeaponStats, RARITY, setWeaponRarity, makeWeapon } from '../data/weapons.js';
import { FURNITURE, computeRoomBuffs, furnitureStats, furnitureUpgradeCost, furnitureTierName, doorMaxHp } from '../data/furniture.js';
import { getDoorTier, getWallTier, nextDoorTier, nextWallTier, WALL_SIDES, WALL_SIDE_NAMES, FURNITURE_PROD, BENCH_RECIPES, HALL_BARRICADES, HALL_TRAPS, expansionInfo, expansionCost, emptyMaterials, addMaterials, nextPortInfo } from '../data/fortification.js';
import { AI_TIERS, freshMemory, observePlayer, computeNeeds, pickAction, adaptToPlayer } from './ai.js';
import { RESEARCH_BY_ID } from '../data/fortification.js';
import { buildWeaponMesh } from '../engine/weapons3d.js';
import { buildCharacter, setCharacterWeapon, animateCharacter } from '../engine/character.js';
import { rollLoot, rollWeaponLoot } from './loot.js';
import { clamp, rand, randInt, pick, damp, dist2 } from '../systems/util.js';
import { sound } from '../systems/audio.js';
import { dampAngle } from './player.js';

const WANTED = {
  brutal: ['generator', 'turret', 'armory', 'trap', 'barricade', 'med_station', 'storage', 'armor_stand'],
  hunter: ['generator', 'turret', 'armory', 'trap', 'barricade', 'med_station', 'storage', 'stove'],
  cunning: ['generator', 'security', 'turret', 'trap', 'barricade', 'armory', 'med_station', 'storage'],
  scavenger: ['generator', 'storage', 'armory', 'med_station', 'stove', 'barricade', 'turret', 'armor_stand'],
  cautious: ['generator', 'barricade', 'med_station', 'trap', 'turret', 'security', 'storage', 'armor_stand'],
  paranoid: ['generator', 'security', 'trap', 'turret', 'barricade', 'med_station', 'storage', 'stove'],
};
const PREF_RANGE = { shotgun: 4.2, smg: 8, rifle: 13, sniper: 20, sidearm: 9, launcher: 15, melee: 1.8 };

export class NPC {
  constructor(game, opts) {
    this.game = game; this.id = opts.id; this.name = opts.name;
    this.personality = opts.personality; this.skill = clamp(opts.skill, 0.2, 0.98);
    this.aggression = clamp(opts.personality.aggression + rand(-0.08, 0.08), 0.15, 1);
    this.fear = clamp(opts.personality.fear + rand(-0.08, 0.08), 0.1, 1);
    this.caution = clamp(opts.personality.caution + rand(-0.08, 0.08), 0.1, 1);
    this.look = opts.look; this.room = opts.room; this.roomId = opts.room.id; this.ownerRoom = opts.room;
    this.x = 0; this.z = 0; this.faceYaw = 0; this.alive = true; this.hidden = false;
    this.health = 100; this.maxHealth = 100; this.armor = opts.armor || 0; this.hurtT = 0; this.recoilKick = 0;
    this.resources = { gash: opts.resources?.gash ?? randInt(55, 80), gold: opts.resources?.gold ?? randInt(20, 34), electric: opts.resources?.electric ?? randInt(9, 17) };
    this.mats = { scrap: 6, mech_parts: 2, elec_parts: 1, iron_plate: 1, steel_plate: 0, titanium_plate: 0, compounds: 2, ammo_parts: 2 };
    this.weapon = opts.weapon; this.maxWeaponRarity = 3;
    this.speed = 0; this.animSpeed = 0; this.moveFrac = 1;
    this.mode = 'room'; this.task = null; this.path = null; this.pathIdx = 0; this.pathGoal = null; this.pathAt = 0;
    this.target = null; this.lastSeen = null; this.alerted = false; this.alert = 0; this.stimulus = null; this.ignoreUntil = 0; this.fleeFrom = null;
    this.thinkAt = 0; this.perceiveAt = 0; this.nextOutingAt = 0; this.nextIncomeAt = 0; this.nextNoiseAt = 0; this.nextGunAt = 0; this.lastNoiseId = game.noiseCounter || 0;
    this.aimReadyAt = 0; this.fireAt = 0; this.reloadUntil = 0; this.reloadStart = 0; this.reloadTotal = 0; this.reloading = false;
    this.attackT = -1; this.attackDur = 0.4; this.attackAt = 0; this.pendingMeleeAt = 0; this.meleeTarget = null;
    this.breachAt = 0; this.searchT = 0; this.searchContainer = null; this.restUntil = 0; this.medReadyAt = 0;
    this.strafeAt = 0; this.strafeDir = 1; this.strafeTarget = null; this.repathAt = 0; this.repathGoal = null;
    this.stuckT = 0; this.lastMoveD = 1; this.combatLostAt = 0; this.lastAimAt = 0; this.aimingVisual = false;
    this.allyId = null; this.kills = 0; this.hitCount = 0; this.crouchSneak = false;
    this.wanted = WANTED[this.personality.id] || WANTED.cautious;
    this.aiTier = opts.aiTier || opts.ai?.key || 'normal';
    this.ai = { ...(AI_TIERS[this.aiTier] || AI_TIERS.normal), ...(opts.ai || {}) };
    this.aiTier = this.ai.key || this.aiTier;
    this.difficulty = opts.difficulty || game.difficulty;
    this.isNPC = true; this.tier = this.aiTier;
    this.intel = freshMemory(); this.adapt = {}; this.obsAt = 0; this.craftAt = 0; this.hallAt = 0; this.turretAggroAt = 0; this.breachBarricadeAt = 0;
    this.ammo = {}; this.outOfAmmo = false; this.research = 0; this.researchUnlocked = new Set();
    this.medkits = 0;
    this.deathT = 0;
    this.downed = false; this.bleedOut = 0; this.lastAttacker = null; this.execStrikeAt = 0;

    const room = this.room;
    const hp = game.world.roomLocal(room, 0, room.depth * 0.52);
    this.homePoint = { x: hp.x, z: hp.z };
    this.x = hp.x; this.z = hp.z; this.faceYaw = room.baseYaw;
    this.ch = buildCharacter(opts.look);
    this.ch.root.position.set(this.x, 0, this.z);
    game.scene.add(this.ch.root);
    this.refreshWeaponMesh();
    this.refreshStats();
    const cal0 = WEAPONS[this.weapon.defId]?.ammo;
    if (cal0) this.ammo[cal0] = (this.ai.startAmmoPacks || 2) * (this.weaponStats?.mag || 8);
    this.mats = { ...emptyMaterials(), scrap: 6, mech_parts: 2, elec_parts: 1, iron_plate: 1, compounds: 2, ammo_parts: 2 };
  }

  refreshWeaponMesh() {
    const mesh = buildWeaponMesh(this.weapon);
    if (this.ch) setCharacterWeapon(this.ch, mesh);
    this.weaponStats = getWeaponStats(this.weapon, {});
    this.melee = !!this.weaponStats.melee;
    this.prefRange = this.melee ? 1.8 : (PREF_RANGE[WEAPONS[this.weapon.defId].cat] || 9);
  }
  refreshStats() {
    this.maxHealth = 100 + (this.personality.id === 'brutal' ? 12 : 0);
    this.health = Math.min(this.health, this.maxHealth);
  }
  refreshDoorMax(full = false) {
    const d = this.room.door;
    const nm = Math.max(1, doorMaxHp(this.room.furniture, d.level, {}));
    const old = d.maxHp; d.maxHp = nm;
    if (full || d.hp >= old - 1) d.hp = nm; else d.hp = Math.min(nm, d.hp + Math.max(0, nm - old));
    if (this.room.wallSides) this.game.world.updateDoorVisual(d);
  }
  isAlly(id) { return !!this.allyId && this.allyId === id && this.game.allianceActive && this.game.aliveCount() > 3; }
  getActor(id) { return this.game.getActor(id); }
  reactionTime() {
    const g = this.game;
    const reaction = this.ai?.reaction ?? g.difficulty.reaction;
    return (reaction * (0.75 + (1 - this.skill) * 0.55) + Math.max(0, g.skillFx.acquireSlow || 0) * 0.6 + rand(0, 0.08));
  }
  faceToward(x, z, dt, rate = 10) { this.faceYaw = dampAngle(this.faceYaw, Math.atan2(-(x - this.x), -(z - this.z)), rate, dt); }
  movingDir(dx, dz, dt) { if (Math.abs(dx) + Math.abs(dz) > 1e-4) this.faceYaw = dampAngle(this.faceYaw, Math.atan2(-dx, -dz), rate16(dt), dt); }

  // ================== PERCEPTION ==================
  perceive(now) {
    const g = this.game, actors = g.getActors();
    let best = null, bestScore = Infinity, bestDist = 0;
    for (const a of actors) {
      if (a === this || !a.alive) continue;
      if (this.isAlly(a.id)) continue;
      if (a.downed && a.id !== 'player') continue; // downed NPCs are not valid targets — survivors go for standing foes
      if (this.fleeFrom === a.id && now < this.ignoreUntil) continue;
      const dx = a.x - this.x, dz = a.z - this.z, dist = Math.hypot(dx, dz);
      let range = 14.5 + this.skill * 5.5;
      if (a.id !== 'player') {
        // Phase 1 is Survival: survivors keep their distance from each other unless attacked first.
        if (g.phase <= 1 && this.mode !== 'combat') continue;
        if (g.phase === 2) range = Math.min(range, 8.5 + this.skill * 3.5);
        else if (g.phase === 3) range = Math.min(range, 12 + this.skill * 4.5);
      }
      if (a.id === 'player') {
        if (a.downed) range = Math.max(range, 9); // a downed player is easy to notice
        const fx = g.skillFx;
        range *= 1 + Math.min(0, fx.detectMult || 0);
        if (a.stance === 'crouch') range *= 0.72 * (1 + Math.min(0, fx.crouchDetect || 0));
        else if (a.stance === 'prone') range *= 0.5;
        if (a.search) range *= 0.85;
      }
      if (this.game.phase >= 4) range += 3;
      if (dist > range) continue;
      const fwdX = -Math.sin(this.faceYaw), fwdZ = -Math.cos(this.faceYaw);
      const dot = dist > 0.01 ? (dx * fwdX + dz * fwdZ) / dist : 1;
      const alertMode = this.alerted || this.mode === 'combat' || this.mode === 'breach';
      const inCone = dist < 2.4 || (a.id === 'player' && a.downed) || (alertMode && (dist < 5.5 || dot > -0.2)) || dot > 0.28;
      if (!inCone) continue;
      if (!g.world.hasLOS(this.x, this.z, a.x, a.z)) continue;
      let score = dist / range;
      if (this.target === a) score *= 0.72;
      if (a.id === 'player') score *= 0.93;
      if (a.health / a.maxHealth < 0.45) score *= 0.86;
      if (score < bestScore) { best = a; bestScore = score; bestDist = dist; }
    }
    if (best) {
      const changed = this.target !== best;
      if (this.mode !== 'combat') this.enterCombat(best, now);
      else {
        this.target = best; this.lastSeen = { x: best.x, z: best.z, t: now }; this.alerted = true;
        if (changed) this.aimReadyAt = Math.max(this.aimReadyAt, now + this.reactionTime() * 0.6);
      }
    }
  }

  enterCombat(actor, now) {
    if (this.mode === 'combat') { this.target = actor; this.lastSeen = { x: actor.x, z: actor.z, t: now }; return; }
    if (this.mode === 'breach' && this.task?.type === 'raid' && this.breachAt > now + 0.1) {
      // finish door hit soon; switch target once inside
    }
    this.target = actor; this.lastSeen = { x: actor.x, z: actor.z, t: now }; this.alerted = true;
    this.mode = 'combat'; this.task = null; this.path = null; this.pathAt = 0; this.pathGoal = null;
    this.aimReadyAt = now + this.reactionTime(); this.fireAt = now + 0.2; this.attackT = -1; this.pendingMeleeAt = 0;
    this.reloading = false; this.reloadUntil = 0; this.restUntil = 0; this.searchContainer = null; this.searchT = 0;
    this.strafeAt = now + rand(0.5, 1.3); this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.stuckT = 0; this.ignoreUntil = 0; this.alert = 1;
  }

  exitCombat(now, goHome = true) {
    this.target = null; this.alerted = false; this.alert = Math.max(this.alert, 0.5); this.attackT = -1; this.pendingMeleeAt = 0;
    this.path = null; this.pathGoal = null; this.reloading = false; this.reloadUntil = 0;
    if (goHome) this.goHome(3.5, now); else { this.mode = 'room'; this.task = null; }
  }

  processNoises(now) {
    const g = this.game;
    for (const ev of g.noises) {
      if (ev.id <= this.lastNoiseId) continue;
      this.lastNoiseId = ev.id;
      if (ev.sourceId === this.id || this.isAlly(ev.sourceId)) continue;
      if (this.mode === 'combat' || this.mode === 'breach') continue;
      const d = Math.hypot(ev.x - this.x, ev.z - this.z);
      let r = ev.radius * (0.72 + this.skill * 0.4) * (ev.type === 'gunshot' || ev.type === 'explosion' ? 1.12 : 1);
      if (!g.world.hasLOS(ev.x, ev.z, this.x, this.z)) r *= 0.55;
      if (d > r) continue;
      if (ev.type === 'step') {
        if (now < this.nextNoiseAt) continue;
        this.nextNoiseAt = now + 2.6; this.alert = Math.min(1, this.alert + 0.4);
        if (this.mode === 'resting') { this.restUntil = Math.min(this.restUntil, now + 0.2); }
        if ((this.mode === 'room' || this.mode === 'travel' || this.mode === 'search') && d < r * 0.86) this.startInvestigate(ev.x, ev.z, null, now);
      } else if (ev.type === 'gunshot' || ev.type === 'explosion') {
        if (now < this.nextGunAt) continue;
        this.nextGunAt = now + 1.3; this.alert = 1;
        const src = ev.sourceId && ev.sourceId !== 'player' ? g.npcs.find(n => n.id === ev.sourceId) : (ev.sourceId === 'player' ? g.player : null);
        if (src && src.alive && !this.isAlly(src.id) && (this.aggression > 0.42 || d < 13 || g.phase >= 3)) this.startInvestigate(ev.x, ev.z, src, now);
        else this.startInvestigate(ev.x, ev.z, null, now);
      } else if (ev.type === 'melee' || ev.type === 'door' || ev.type === 'breach' || ev.type === 'trap') {
        if (this.mode === 'resting') this.restUntil = Math.min(this.restUntil, now + 0.3);
        if ((this.mode === 'room' || this.mode === 'search' || this.mode === 'travel') && d < r * 0.9 && now >= this.nextNoiseAt) {
          this.nextNoiseAt = now + 2.8; this.alert = Math.min(1, this.alert + 0.4);
          this.startInvestigate(ev.x, ev.z, null, now);
        }
      }
    }
  }

  startInvestigate(x, z, huntActor, now) {
    if (this.mode === 'combat' || this.mode === 'breach') return;
    this.reloading = false; this.searchContainer = null; this.searchT = 0; this.restUntil = 0;
    const task = { type: 'investigate', x, z, huntId: huntActor ? huntActor.id : null, waitUntil: 0, flee: false };
    if (!this.startTravelTo(x, z, task, 3.3)) { this.goHome(3.3, now); return; }
    this.mode = 'investigate';
  }

  onHomeAttacked(door, attacker, now) {
    if (!this.alive) return;
    if (attacker && this.isAlly(attacker.id)) return;
    this.alerted = true; this.alert = 1;
    if (this.mode === 'combat' || this.mode === 'breach') return;
    if (this.mode === 'resting') this.restUntil = 0;
    this.searchContainer = null; this.searchT = 0;
    const task = { type: 'defend', x: this.homePoint.x, z: this.homePoint.z, waitUntil: now + 6, flee: false };
    if (this.startTravelTo(this.homePoint.x, this.homePoint.z, task, 4.2)) this.mode = 'travel';
    else { this.mode = 'room'; this.task = null; }
  }

  // ================== MAIN UPDATE ==================
  update(dt) {
    const g = this.game, now = g.time;
    this.hurtT = Math.max(0, this.hurtT - dt); this.recoilKick = Math.max(0, (this.recoilKick || 0) - dt * 5);
    if (!this.alive) { this.ch.dead = true; animateCharacter(this.ch, dt, { stance: 'stand', speed: 0, lying: false }); this.ch.root.position.set(this.x, 0, this.z); this.ch.root.rotation.y = this.faceYaw; return; }
    if (this.downed) {
      // downed survivors bleed out unless someone finishes them; they crawl in place and cannot fight
      this.bleedOut = (this.bleedOut ?? 14) - dt;
      if (this.bleedOut <= 0) { g.killNpc(this, this.lastAttacker || 'Loss of blood', { bleed: true }); return; }
      this.animSpeed = 0; this.aimingVisual = false; this.reloading = false; this.attackT = -1; this.pendingMeleeAt = 0; this.ch.dead = false;
      animateCharacter(this.ch, dt, { stance: 'prone', downed: true, speed: 0, aiming: false, sprinting: false, reloadT: -1, resting: false, pitch: 0, hitT: this.hurtT, lying: false });
      this.ch.root.position.set(this.x, 0, this.z); this.ch.root.rotation.y = this.faceYaw; this.ch.stance = 'prone';
      return;
    }
    if (!(this.target && this.target.id === 'player' && this.target.downed)) this.execStrikeAt = 0;
    this.alert = Math.max(0, this.alert - dt * 0.12);
    const slowed = now < (this.slowUntil || 0);

    // melee swing & wind-up
    if (this.attackT >= 0) { this.attackT += dt / this.attackDur; if (this.attackT >= 1) this.attackT = -1; }
    if (this.pendingMeleeAt && now >= this.pendingMeleeAt) { this.pendingMeleeAt = 0; this.applyMeleeHit(now); }

    // perception + hearing
    if (now >= this.perceiveAt) { this.perceiveAt = now + 0.17 + (1 - this.skill) * 0.06; this.perceive(now); }
    this.processNoises(now);
    if (this.target && !this.target.alive) {
      if (this.mode === 'combat') {
        // If we just killed someone inside their room, take what we can before leaving.
        const r = this.roomAtPosition(this.x, this.z);
        if (r && r.id !== this.roomId && r.ownerId === this.target.id) g.npcSteals(this, r, this.target);
        this.exitCombat(now);
      } else this.target = null;
    }
    if (this.mode === 'combat' && this.target && this.isAlly(this.target.id)) this.exitCombat(now);

    // movement speed modifier
    const speedMult = slowed ? 0.45 : 1;
    if (this.mode !== 'combat' && this.mode !== 'breach') this.senseTactical(now);
    if (this.mode === 'combat' && this.target) this.updateTurretAggro(dt, now);
    this.animSpeed = 0;
    let moveSpeed = 0;
    const beforeX = this.x, beforeZ = this.z;

    switch (this.mode) {
      case 'combat': this.updateCombat(dt, now, speedMult); break;
      case 'breach': this.updateBreach(dt, now, speedMult); break;
      case 'search': this.updateSearch(dt, now); break;
      case 'resting': this.updateResting(dt, now); break;
      case 'travel': case 'investigate': this.updateTravel(dt, now, speedMult); break;
      case 'room': default: this.updateRoom(dt, now); break;
    }

    const movedD = Math.hypot(this.x - beforeX, this.z - beforeZ);
    this.animSpeed = movedD / Math.max(dt, 0.0001);
    if (movedD < 0.002 && this.mode === 'travel') this.handleBlockedPath(now);
    if (movedD > 0.004 && this.mode !== 'room' && this.mode !== 'resting') {
      // footstep noise for NPCs too (helps stealth / awareness)
      this.footT = (this.footT || 0) - dt;
      if (this.footT <= 0) { this.footT = this.animSpeed > 3.8 ? 0.34 : 0.55; g.addNoise(this.x, this.z, this.animSpeed > 3.8 ? 7 : 4, this, 'step'); }
    }
    // safety: if we fell into a bad spot, nudge to nearest floor cell center
    if (g.world.regionAt(this.x, this.z) < 0) { const c = g.world.nearestCellFor(this.x, this.z, null); if (c >= 0) { const p = g.world.cellCenter(c); this.x = p.x; this.z = p.z; this.path = null; } }

    // animation state
    const aiming = this.aimingVisual && this.mode === 'combat' || (this.mode === 'breach') || (this.mode === 'combat' && this.melee === false);
    const stance = this.mode === 'resting' ? 'crouch' : (this.mode === 'combat' && this.melee && this.animSpeed > 0 ? 'stand' : 'stand');
    animateCharacter(this.ch, dt, {
      speed: this.animSpeed, stance, aiming: aiming && !this.melee, sprinting: this.animSpeed > 4.0, attackT: this.attackT,
      reloadT: this.reloading ? clamp(1 - (this.reloadUntil - now) / Math.max(0.1, this.reloadTotal), 0, 1) : -1,
      resting: this.mode === 'resting', pitch: 0, hitT: this.hurtT, lying: false, hitDir: this.hitDir || 1, recoil: this.recoilKick || 0,
    });
    this.ch.root.position.set(this.x, 0, this.z); this.ch.root.rotation.y = this.faceYaw;
    this.ch.dead = false;
  }

  roomAtPosition(x, z) { return this.game.world.roomAt(x, z); }

  // ================== TRAVEL / PATHS ==================
  startTravelTo(x, z, task, speed = 3.3) {
    const p = this.game.world.findPath(this.x, this.z, x, z, this);
    if (!p) return false;
    this.path = p; this.pathIdx = 0; this.pathAt = this.game.time; this.task = task; this.task.travelSpeed = speed;
    this.pathGoal = { x, z }; this.goalReached = false; this.stuckT = 0;
    return true;
  }
  goHome(speed = 3.4, now = this.game.time) {
    this.task = { type: 'return', x: this.homePoint.x, z: this.homePoint.z, waitUntil: 0, flee: false, travelSpeed: speed };
    const p = this.game.world.findPath(this.x, this.z, this.homePoint.x, this.homePoint.z, this);
    if (!p || !p.length) {
      // already at home cell
      if (this.game.world.regionAt(this.x, this.z) === this.roomId) { this.mode = 'room'; this.task = null; this.path = null; return; }
      // path can be empty even if inside; handled above. If unreachable, stay put and idle
      this.mode = 'room'; this.task = null; this.path = null; return;
    }
    // If path is a single point close to home cell centre, still walk there.
    this.path = p; this.pathIdx = 0; this.mode = 'travel'; this.pathGoal = { x: this.homePoint.x, z: this.homePoint.z }; this.stuckT = 0;
    this.task.leaveAt = 0;
  }

  followPath(dt, speed) {
    if (!this.path) return true;
    if (this.pathIdx >= this.path.length) return true;
    const pt = this.path[this.pathIdx];
    const dx = pt.x - this.x, dz = pt.z - this.z, d = Math.hypot(dx, dz);
    if (d < 0.34) { this.pathIdx++; return this.pathIdx >= this.path.length; }
    const step = Math.min(d, speed * dt);
    const beforeX = this.x, beforeZ = this.z;
    this.game.world.moveActor(this, dx / d * step, dz / d * step, 0.34, true);
    const actual = Math.hypot(this.x - beforeX, this.z - beforeZ);
    if (actual > 0.002) { this.faceYaw = dampAngle(this.faceYaw, Math.atan2(-dx, -dz), 11, dt); }
    this.lastMoveD = actual / Math.max(step, 0.0001);
    if (this.lastMoveD < 0.25) { this.stuckT += dt; } else this.stuckT = Math.max(0, this.stuckT - dt * 0.5);
    return false;
  }

  updateTravel(dt, now, speedMult) {
    const t = this.task;
    if (!t) { this.goHome(3.3, now); return; }
    if (t.waitUntil && (t.type === 'patrol' || t.type === 'investigate' || t.type === 'hold')) {
      // standing watch / listening at a point
      if (now < t.waitUntil) { this.faceYaw += Math.sin(now * 0.6 + this.skill * 9) * dt * 0.35; return; }
      this.goHome(t.travelSpeed || 3.2, now); return;
    }
    if (t.type === 'hunt') {
      // refresh path toward victim every 0.8 s
      this.repathAt -= dt;
      if (this.repathAt <= 0) {
        this.repathAt = 0.8;
        const v = this.getActor(t.victimId);
        if (!v || !v.alive) { this.goHome(3.4, now); return; }
        const need = !this.path || !this.pathGoal || Math.hypot(this.pathGoal.x - v.x, this.pathGoal.z - v.z) > 1.3;
        if (need) {
          const p = this.game.world.findPath(this.x, this.z, v.x, v.z, this);
          if (p) { this.path = p; this.pathIdx = 0; this.pathGoal = { x: v.x, z: v.z }; this.stuckT = 0; }
          else { // victim is sealed in a room: raid it
            const room = this.game.getRoomOfActor(v);
            if (room) { this.task = { type: 'raid', victimId: v.id, roomId: room.id, doorId: room.door.id, stealBonus: 0, travelSpeed: 3.6 }; const out = this.game.world.roomDoorOutsidePoint(room); if (!this.startTravelTo(out.x, out.z, this.task, 3.6)) this.goHome(3.4, now); }
            else this.goHome(3.4, now);
            return;
          }
        }
      }
    }
    if (this.stuckT > 1.1) {
      // retry path once; if that fails, abandon outing
      this.stuckT = 0;
      if (t.type === 'defend' || t.type === 'return') { const p = this.game.world.findPath(this.x, this.z, t.x, t.z, this); if (p) { this.path = p; this.pathIdx = 0; } else { this.mode = 'room'; this.task = null; return; } }
      else { this.goHome(3.4, now); return; }
    }
    if (this.followPath(dt, (t.travelSpeed || 3.2) * speedMult)) {
      this.path = null;
      this.onArrive(t, now);
    }
  }

  onArrive(t, now) {
    const g = this.game;
    if (t.type === 'return' || t.type === 'defend') {
      this.mode = 'room'; this.task = null;
      if (t.type === 'defend' && this.target && this.target.alive) { /* perception handles */ }
      this.nextOutingAt = Math.max(this.nextOutingAt, now + 1.5);
    } else if (t.type === 'scavenge') {
      const c = g.world.containers.find(x => x.id === t.containerId);
      if (!c || c.opened) { this.releaseContainer(c); this.nextOutingAt = now + 1; this.goHome(3.3, now); return; }
      this.mode = 'search'; this.searchContainer = c; this.searchT = 0; this.task = t; this.faceYaw = Math.atan2(-(c.x - this.x), -(c.z - this.z));
    } else if (t.type === 'patrol') {
      t.waitUntil = now + rand(1.2, 2.6); this.path = null;
    } else if (t.type === 'investigate') {
      if (t.huntId) { const src = this.getActor(t.huntId); if (src && src.alive) { t.x = src.x; t.z = src.z; if (!t.deadline) t.deadline = now + 9; if (now < t.deadline && Math.hypot(src.x - this.x, src.z - this.z) > 1.2) { const p = g.world.findPath(this.x, this.z, src.x, src.z, this); if (p) { this.path = p; this.pathIdx = 0; this.pathGoal = { x: src.x, z: src.z }; this.stuckT = 0; return; } } } }
      t.waitUntil = now + rand(0.9, 1.8);
    } else if (t.type === 'raid') {
      const victim = this.getActor(t.victimId); const room = g.world.rooms[t.roomId];
      if (!room) { this.goHome(3.2, now); return; }
      const door = room.door;
      if (g.world.doorPassable(door, this) || door.broken) {
        // door is open/broken: go in or fight the owner outside
        const victimInside = victim && victim.alive && g.world.regionAt(victim.x, victim.z) === room.id;
        if (victimInside) { this.enterCombat(victim, now); if (this.mode === 'combat') { g.world.moveActor(this, Math.sin(-0) * 0, 0, 0.34, true); } return; }
        const vp = victim && victim.alive ? { x: victim.x, z: victim.z } : g.world.roomLocal(room, 0, room.depth * 0.5);
        const lootTask = { type: 'raidLoot', victimId: t.victimId, roomId: room.id, waitUntil: 0, stealBonus: t.stealBonus || 0 };
        if (this.startTravelTo(vp.x, vp.z, lootTask, 3.6) || this.startTravelTo(g.world.roomLocal(room, 0, room.depth * 0.5).x, g.world.roomLocal(room, 0, room.depth * 0.5).z, lootTask, 3.6)) { this.mode = 'travel'; return; }
        this.goHome(3.4, now); return;
      }
      // locked door: breach
      this.mode = 'breach'; this.path = null; this.breachAt = now + 0.45; this.task = t;
      this.faceYaw = Math.atan2(-(door.mid.x - this.x), -(door.mid.z - this.z));
    } else if (t.type === 'raidLoot') {
      const victim = this.getActor(t.victimId); const room = g.world.rooms[t.roomId];
      if (victim && victim.alive && g.world.regionAt(victim.x, victim.z) === room?.id) { this.enterCombat(victim, now); return; }
      if (room && victim) g.npcSteals(this, room, victim);
      this.task = { type: 'patrol', x: this.x, z: this.z, waitUntil: now + 0.7, travelSpeed: 3.4 };
      // linger briefly then go home
      this.mode = 'travel';
    } else {
      this.goHome(3.3, now);
    }
  }
  releaseContainer(c) { if (c && c.reservedBy === this.id) c.reservedBy = null; }

  // ================== ROOM ACTIONS ==================
  updateRoom(dt, now) {
    this.path = null; this.animSpeed = 0;
    // drift back toward the home spot if displaced
    const hd = Math.hypot(this.homePoint.x - this.x, this.homePoint.z - this.z);
    if (hd > 0.7 && this.mode === 'room') {
      const p = this.game.world.findPath(this.x, this.z, this.homePoint.x, this.homePoint.z, this);
      if (p && p.length) { this.path = p; this.pathIdx = 0; this.mode = 'travel'; this.task = { type: 'return', x: this.homePoint.x, z: this.homePoint.z, _silent: true }; return; }
    }
    // No passive income: every GASH, material and round is gathered, produced or crafted.
    this.observe(now);
    if (now < this.thinkAt) return;
    this.thinkAt = now + rand(this.ai.thinkMin, this.ai.thinkMax);
    if (this.health < this.maxHealth * (0.55 + this.fear * 0.12)) { this.startRest(now); return; }
    this.tryNpcEconomy(now);
    this.tryTacticalChores(now);
    if (now >= this.nextOutingAt) {
      if (this.tryRoomInvestment(now)) { this.nextOutingAt = Math.max(this.nextOutingAt, now + 1.8); return; }
      if (this.chooseAndStartTask(now)) return;
      this.nextOutingAt = now + rand(1.5, 3.0);
      return;
    }
    this.tryRoomInvestment(now);
  }

  startRest(now) {
    this.mode = 'resting'; this.task = { type: 'rest' }; this.reloading = false; this.reloadUntil = 0;
    const buffs = computeRoomBuffs(this.room.furniture).fx;
    this.restBuffs = buffs; this.medUsed = false;
    this.restUntil = now + clamp(3 + (this.maxHealth - this.health) / 3.2, 3, 12);
    if (buffs.medActive && now >= this.medReadyAt) { this.health = Math.min(this.maxHealth, this.health + buffs.treatHp); this.medReadyAt = now + buffs.treatCooldown; this.medUsed = true; }
  }
  updateResting(dt, now) {
    this.path = null; this.animSpeed = 0;
    const buffs = this.restBuffs || {};
    const rate = 3.0 + (buffs.restHeal || 0) * 0.07 + (buffs.healRate || 0) * 4;
    this.health = Math.min(this.maxHealth, this.health + rate * dt);
    if (now >= this.restUntil || this.health >= this.maxHealth * 0.84) {
      this.mode = 'room'; this.task = null; this.thinkAt = now + 0.4;
      this.nextOutingAt = Math.max(this.nextOutingAt, now + rand(2.5, 5));
    }
  }

  _legacyWeaponUpgrade(now) {
    const target = Math.min(5, 2 + Math.floor(this.game.phase * 0.9) + (this.aggression > 0.72 ? 1 : 0) + (this.game.difficulty.id === 'nightmare' ? 1 : 0));
    if (this.weapon.rarity >= target) return false;
    const r = this.resources, tier = this.weapon.rarity;
    const cost = { gash: 10 * tier, gold: 18 * tier, electric: 4 * tier };
    if (r.gash < cost.gash || r.gold < cost.gold || r.electric < cost.electric) return false;
    r.gash -= cost.gash; r.gold -= cost.gold; r.electric -= cost.electric;
    setWeaponRarity(this.weapon, tier + 1);
    const st = getWeaponStats(this.weapon, {}); this.weapon.mag = st.mag || 0;
    this.refreshWeaponMesh();
    if (tier + 1 >= 4) this.game.emitFeed(`${this.name} upgraded to a ${RARITY[tier + 1].name} ${WEAPONS[this.weapon.defId].name}`, 'warn');
    return true;
  }

  // ================== STRATEGIC BRAIN (utility AI + observation layer) ==================
  observe(now) {
    if (now < this.obsAt) return; this.obsAt = now + 1.3;
    const g = this.game, p = g.player; if (!p || !p.alive || g.state !== 'playing') return;
    const d = Math.hypot(p.x - this.x, p.z - this.z);
    const heard = g.noises.some(n => n.time > now - 2.2 && n.sourceId === 'player' && Math.hypot(n.x - this.x, n.z - this.z) <= n.radius + 3);
    const seen = d <= 18 && g.world.hasLOS(this.x, this.z, p.x, p.z);
    if (!(seen || heard || (this.alerted && d < 26))) return;
    observePlayer(this.intel, g.playerIntelSummary(), now);
    this.adapt = adaptToPlayer(this.intel);
    const strength = this.aiTier === 'veteran' ? 1 : this.aiTier === 'normal' ? 0.65 : 0.22;
    for (const k of Object.keys(this.adapt)) this.adapt[k] = this.adapt[k] && Math.random() < strength + 0.35;
  }
  think(now) {
    this.tryNpcEconomy(now); this.tryTacticalChores(now);
    if (now >= this.nextOutingAt) {
      if (this.tryRoomInvestment(now)) { this.nextOutingAt = Math.max(this.nextOutingAt, now + 1.8); return; }
      if (this.chooseAndStartTask(now)) return;
      this.nextOutingAt = now + rand(1.5, 3.0); return;
    }
    this.tryRoomInvestment(now);
  }
  _baseFurniture() { const out = []; for (const r of this.game.baseRooms(this.id)) out.push(...r.furniture); return out; }
  _weaponPower(w) {
    if (!w) return 0; const d = WEAPONS[w.defId]; if (!d) return 0;
    return (d.rarity || 1) + ((w.rarity || 1) > 2 ? 0.6 : 0) + ((d.cat === 'rifle' || d.cat === 'smg') ? 0.6 : 0) + (d.melee ? -0.6 : 0);
  }
  _applyRecipeOut(out, yMult = 1) {
    if (!out) return;
    const add = (k, q) => { if (k === 'research') this.research = (this.research || 0) + q; else if (['gash', 'gold', 'electric'].includes(k)) this.resources[k] = (this.resources[k] || 0) + q; else this.mats[k] = (this.mats[k] || 0) + q; };
    for (const k of ['gash', 'gold', 'electric', 'research']) if (out[k]) add(k, Math.max(1, Math.round(out[k] * yMult)));
    for (const [k, v] of Object.entries(out.mats || {})) add(k, Math.max(1, Math.round(v * yMult)));
    for (const [a, n] of Object.entries(out.ammo || {})) { this.ammo[a] = (this.ammo[a] || 0) + Math.max(1, Math.round(n * yMult)); if (a === WEAPONS[this.weapon.defId]?.ammo) this.outOfAmmo = false; }
    if (out.medkits) this.medkits = (this.medkits || 0) + Math.max(1, Math.round(out.medkits * yMult));
    if (out.armor) this.armor = Math.min(100, (this.armor || 0) + Math.max(1, Math.round(out.armor * yMult)));
  }
  _bench(list, type) { return list.find(f => f.type === type && !f.sabotaged && f.on !== false); }
  tryNpcEconomy(now) {
    if (now < this.craftAt) return false; this.craftAt = now + rand(3.2, 6.2) / (0.55 + this.ai.plan * 0.9);
    const g = this.game, all = this._baseFurniture(); let did = false;
    const wdef = WEAPONS[this.weapon.defId]; const cal = wdef?.ammo; const magSize = this.weaponStats.mag || 8;
    const reserve = this.melee ? 999 : (this.ammo[cal] || 0);
    const benchF = (t) => {
      const b = this._bench(all, t); if (!b) return null;
      const bdef = FURNITURE[t];
      if (bdef?.power > 0) { const res = computeRoomBuffs(all); this._powered = res.powered; if (!res.powered[b.id]) return null; }
      return b;
    };
    // 1) ammunition: same Ammunition Bench recipes and full cost as the player
    if (!this.melee && reserve < magSize * 3) {
      const bench = benchF('ammo_bench');
      if (bench) {
        const recipes = BENCH_RECIPES.ammo_bench || [];
        let idx = recipes.findIndex(r => r.out?.ammo && r.out.ammo[cal]);
        if (idx < 0 && reserve <= 0) idx = recipes.findIndex(r => r.out?.mats?.ammo_parts);
        if (idx >= 0) { const rec = recipes[idx]; if (this.canAffordScaled(rec.cost, 1)) { this.payScaled(rec.cost, 1); this._applyRecipeOut(rec.out, 1); did = true; } }
      }
      // 2) emergency resupply at the Armory: convert one Ammo Component pack into loaded rounds
      const arm = this._bench(all, 'armory');
      if (!did && reserve <= 0 && arm && (this.mats.ammo_parts || 0) >= 1) {
        this.mats.ammo_parts -= 1; this.ammo[cal] = (this.ammo[cal] || 0) + magSize * 2; this.outOfAmmo = false; did = true;
      }
    }
    // 3) weapon crafting at the Armory when the current gun is weak for the phase
    const armory = this._bench(all, 'armory');
    const wantPower = 1.4 + g.phase * 0.75 + (this.aiTier === 'veteran' ? 0.8 : 0);
    if (armory && this._weaponPower(this.weapon) < wantPower) {
      const options = [];
      for (const w of Object.values(WEAPONS)) {
        if (!w.craft || w.melee) continue;
        if ((w.tierReq || 1) > Math.max(1, g.phase + (this.aiTier === 'veteran' ? 1 : 0))) continue;
        if (w.rarity > 2 + Math.floor(g.phase * 0.8) + (this.aiTier === 'veteran' ? 1 : 0)) continue;
        if (this._weaponPower({ defId: w.id, rarity: w.rarity }) <= this._weaponPower(this.weapon)) continue;
        const st = getWeaponStats(makeWeapon(w.id, 1, { durability: 100 }), {});
        if (st.melee || !st.mag) continue;
        options.push({ w, st, cost: w.craft });
      }
      options.sort((a, b) => this._weaponPower({ defId: a.w.id, rarity: a.w.rarity }) - this._weaponPower({ defId: b.w.id, rarity: b.w.rarity }));
      const pickOpt = options.find(o => this._weaponPower({ defId: o.w.id, rarity: o.w.rarity }) >= wantPower);
      const choice = pickOpt || (this.aiTier === 'veteran' ? options[options.length - 1] : null);
      if (choice && this.canAffordScaled(choice.cost, 1)) {
        this.payScaled(choice.cost, 1);
        const nw = makeWeapon(choice.w.id, Math.min(3, choice.w.rarity), { durability: 100 });
        nw.mag = choice.st.mag || 0;
        this.weapon = nw; this.maxWeaponRarity = choice.w.rarity;
        this.refreshWeaponMesh();
        if (this.ammo[choice.w.ammo] == null) this.ammo[choice.w.ammo] = 0;
        this.outOfAmmo = false; this.reloading = false; this.reloadUntil = 0;
        g.emitFeed(`${this.name} crafted a ${choice.w.name} at their armory.`, 'npc'); did = true;
      }
    }
    // 4) repair damaged turrets in the base with materials
    for (const r of g.baseRooms(this.id)) for (const f of r.furniture) {
      if (f.type !== 'turret') continue; g._ensureTurretState(f);
      if (f.disabled || f.hp < f.maxHp * 0.8) {
        const frac = clamp((f.maxHp - f.hp) / f.maxHp, 0.2, 1);
        const sc = { gash: Math.ceil(24 * frac), gold: Math.ceil(8 * frac), mats: { mech_parts: 1, iron_plate: 1 } };
        if (this.canAffordScaled(sc, 1)) { this.payScaled(sc, 1); f.hp = f.maxHp; f.disabled = false; f.on = true; if (f.mesh) f.mesh.rotation.z = 0; did = true; }
      }
    }
    // 5) craft medicine at the Medical Laboratory when hurt
    if (this.health < this.maxHealth * 0.7) {
      const lab = benchF('medical_lab');
      if (lab) {
        const recipes = BENCH_RECIPES.medical_lab || []; const idx = recipes.findIndex(r => r.out?.medkits);
        if (idx >= 0 && this.canAffordScaled(recipes[idx].cost, 1)) { this.payScaled(recipes[idx].cost, 1); this._applyRecipeOut(recipes[idx].out, 1); this.health = Math.min(this.maxHealth, this.health + 22); did = true; }
      }
    }
    // 6b) Ops Computer: idle/tap income while the terminal has power (same terminal as the player)
    const comp = all.find(f => f.type === 'computer' && f.on !== false && !f.sabotaged);
    if (comp && now >= (this.computerAt || 0)) {
      const pw = computeRoomBuffs(all).powered;
      if (pw[comp.id]) {
        const mult = (1 + 0.35 * ((comp.level || 1) - 1)) * (this.aiTier === 'veteran' ? 1.25 : this.aiTier === 'normal' ? 1 : 0.7);
        this.resources.gash = (this.resources.gash || 0) + Math.round(3 * mult);
        this.resources.gold = (this.resources.gold || 0) + Math.round(1 * mult);
        this.resources.electric = (this.resources.electric || 0) + Math.round(1 * mult);
        this.resources.cash = (this.resources.cash || 0) + Math.round(4 * mult);
        this.computerAt = now + 20; did = true;
      }
    }
    // 6) production chains: craft materials the base is short on
    if ((this.mats.iron_plate || 0) < 2 || (this.mats.mech_parts || 0) < 2 || (this.mats.ammo_parts || 0) < 2) {
      const chains = [['mechanical_bench', r => r.out?.mats?.mech_parts], ['construction_desk', r => r.out?.mats?.mech_parts || r.out?.mats?.compounds], ['foundry', r => r.out?.mats?.iron_plate || r.out?.mats?.steel_plate], ['chemical_bench', r => r.out?.mats?.compounds], ['recycling_bench', r => r.out?.mats?.scrap || r.out?.mats?.iron_plate]];
      for (const [bt, match] of chains) {
        const b = benchF(bt); if (!b) continue;
        const recipes = BENCH_RECIPES[bt] || []; const rec = recipes.find(r => match(r) && !r.research && this.canAffordScaled(r.cost, 1));
        if (rec) { this.payScaled(rec.cost, 1); this._applyRecipeOut(rec.out, 1); did = true; break; }
      }
    }
    return did;
  }
  tryTacticalChores(now) {
    const g = this.game, w = g.world;
    // lie in bed to earn CASH: NPCs use the same bed cash-per-second rate as the player
    const choresFurn = this._baseFurniture();
    const choreBed = this._bench(choresFurn, 'bed');
    if (choreBed && now >= (this.bedCashAt || 0)) {
      const rate = furnitureStats('bed', choreBed.level).sleepCash || 9;
      const reward = Math.max(5, Math.round(rate * 5));
      this.resources.cash = (this.resources.cash || 0) + reward;
      this.bedCashAt = now + (this.aiTier === 'veteran' ? 16 : this.aiTier === 'normal' ? 22 : 32);
    }
    // medical station / lab / medkits
    if (this.health < this.maxHealth * 0.6) {
      const all = this._baseFurniture(); const med = this._bench(all, 'med_station') || this._bench(all, 'medical_lab');
      if (med) {
        const buffs = computeRoomBuffs(all).fx; const heal = buffs.treatHp || 26; const cd = buffs.treatCooldown || 40;
        if (now >= (this.medReadyAt || 0)) { const before = this.health; this.health = Math.min(this.maxHealth, this.health + heal); this.medReadyAt = now + cd; if (this.health > before) return; }
      }
      if ((this.medkits || 0) > 0 && now >= (this.medReadyAt || 0)) { this.medkits -= 1; this.health = Math.min(this.maxHealth, this.health + 28); this.medReadyAt = now + 8; return; }
    }
    // hallway defenses near the base: barricades and traps
    if (now < this.hallAt) return; this.hallAt = now + rand(9, 15) / (0.5 + this.ai.barricade);
    const room = this.room; if (!room) return;
    const baseCells = [];
    for (const rid of [room.id, ...(room.extraRoomIds || [])]) { const r = w.rooms[rid]; if (!r) continue; for (let gy = r.y0; gy <= r.y1; gy++) for (let gx = r.x0; gx <= r.x1; gx++) baseCells.push({ gx, gy }); }
    const corridorCells = [];
    for (const bc of baseCells) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const gx = bc.gx + dx, gy = bc.gy + dy; if (!w.inGrid(gx, gy)) continue; const c = gy * w.C + gx; if (w.reg[c] === 0) corridorCells.push(c); }
    if (!corridorCells.length) return;
    const pressure = this.adapt?.intercept ? 1.6 : 1;
    const wantBarricade = (this.ai.barricade >= 0.4 || this.aiTier === 'veteran') && this.resources.gash > 80 && (this.mats?.scrap || 0) >= 6;
    const wantTrap = (this.aiTier !== 'easy' || Math.random() < 0.35) && this.resources.gash > 95 && (this.mats?.elec_parts || 0) + (this.mats?.scrap || 0) >= 3;
    if (wantBarricade && Math.random() < 0.6 * pressure) {
      const mine = w.barricades.filter(b => !b.broken && b.ownerId === this.id).length;
      if (mine < 4) {
        const cell = pick(corridorCells);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const gx = cell % w.C + dx, gy = Math.floor(cell / w.C) + dy; if (!w.inGrid(gx, gy)) continue; const nb = gy * w.C + gx;
          if (w.reg[nb] !== 0 || w.edgeDoor(cell, nb) || w.edgeBarricade(cell, nb)) continue;
          const type = this.aiTier === 'veteran' ? ((this.mats?.steel_plate || 0) >= 2 ? 'steel' : (this.mats?.iron_plate || 0) >= 2 ? 'metal' : 'timber') : (this.aiTier === 'normal' ? ((this.mats?.iron_plate || 0) >= 2 ? 'metal' : 'timber') : 'wood');
          const def = HALL_BARRICADES[type] || HALL_BARRICADES.wood;
          if (!this.canAffordScaled(def.cost, 1)) continue;
          this.payScaled(def.cost, 1);
          w.placeBarricade(type, cell, nb, this.id, def);
          g.emitFeed(`${this.name} barricaded a hallway near their base.`, 'npc');
          this.hallAt = now + rand(14, 22); return;
        }
      }
    }
    if (wantTrap && Math.random() < 0.5) {
      const mine = w.hallTraps.filter(t => t.armed && t.ownerId === this.id).length;
      if (mine < 4) {
        const free = corridorCells.filter(c => !w.trapAtCell(c) && !w.barricades.some(b => !b.broken && (b.a === c || b.b === c)));
        if (free.length) {
          const cell = pick(free); const type = pick(this.aiTier === 'veteran' ? ['shock', 'alarm', 'sensor', 'tripwire', 'noise'] : this.aiTier === 'normal' ? ['alarm', 'noise', 'tripwire', 'shock'] : ['noise', 'tripwire']);
          const def = HALL_TRAPS[type];
          if (def && this.canAffordScaled(def.cost, 1)) { this.payScaled(def.cost, 1); const c = w.cellCenter(cell); w.placeHallTrap(type, c.x, c.z, cell, this.id, def); g.emitFeed(`${this.name} rigged a ${def.name.toLowerCase()} in the hallway.`, 'npc'); this.hallAt = now + rand(14, 22); }
        }
      }
    }
  }
  senseTactical(now) {
    const g = this.game, w = g.world; const sense = this.ai?.trapSense || 0; if (sense <= 0) return;
    if (w.hallTraps.length) {
      for (const tr of w.hallTraps) {
        if (!tr.armed || tr.ownerId === this.id) continue;
        const d = Math.hypot(tr.x - this.x, tr.z - this.z); if (d > 1.25 + sense * 0.6) continue;
        if (Math.random() < sense * 0.9) { w.removeHallTrap(tr); if (this.aiTier === 'veteran') g.emitFeed(`${this.name} disarmed a hallway trap.`, 'npc'); }
      }
    }
  }
  handleBlockedPath(now) {
    if (now < this.breachBarricadeAt) return; const w = this.game.world;
    const bc = w.barricadeAt(this.x, this.z, 2.3); if (!bc || bc.ownerId === this.id) return;
    const minDelay = this.aiTier === 'veteran' ? 0.65 : this.aiTier === 'normal' ? 1.05 : 1.8;
    this.breachBarricadeAt = now + minDelay;
    const melee = this.melee; const stats = this.weaponStats;
    const dmg = (melee ? Math.max(10, stats.dmg * 0.9) : 10 + stats.dmg * 0.38) * (0.85 + this.skill * 0.35);
    if (!melee) { this.weapon.mag = Math.max(0, (this.weapon.mag || 1) - 1); this.game.addNoise(this.x, this.z, stats.noise || 12, this, 'gunshot'); }
    this.attackDur = 0.4; this.attackT = 0; this.pendingMeleeAt = 0;
    this.faceYaw = Math.atan2(-(bc.x - this.x), -(bc.z - this.z));
    this.game.damageBarricade(bc, dmg, this, { ranged: !melee });
    if (!melee) this.game.spawnTracer({ x: this.x, y: 1.4, z: this.z }, { x: bc.x, y: 1.0, z: bc.z }, '#ffd28a', 0.03);
  }
  attackNearbyBarricade(now) { this.breachBarricadeAt = 0; this.handleBlockedPath(now); }
  updateTurretAggro(dt, now) {
    if (now < this.turretAggroAt) return; const g = this.game, room = g.world.roomAt(this.x, this.z);
    if (!room || room.ownerId == null || room.ownerId === this.id) return;
    if (room.ownerId !== 'player' && this.isAlly(room.ownerId)) return;
    this.turretAggroAt = now + 1.15;
    for (const f of room.furniture) {
      if (f.type !== 'turret') continue; g._ensureTurretState(f); if (f.disabled || f.hp <= 0) continue;
      const s = g.world.furniturePos(room, f); const d = Math.hypot(s.x - this.x, s.z - this.z); if (d > 9) continue;
      if (!g.world.hasLOS(this.x, this.z, s.x, s.z)) continue;
      const stats = this.weaponStats; const melee = this.melee;
      const dmg = (melee ? stats.dmg * 0.7 : stats.dmg * 0.55) * (0.8 + this.skill * 0.3);
      if (!melee) this.weapon.mag = Math.max(0, (this.weapon.mag || 1) - 1);
      g.damageTurret(room, f, dmg, this);
      g.spawnTracer({ x: this.x, y: 1.4, z: this.z }, { x: s.x, y: 1.05, z: s.z }, '#ffd28a', 0.03);
      break;
    }
  }
  canAffordScaled(cost, factor = 1) {
    for (const [k, v] of Object.entries(cost || {})) {
      if (k === 'mats') { for (const [mk, mv] of Object.entries(v)) if ((this.mats?.[mk] || 0) < Math.max(1, Math.round(mv * factor))) return false; }
      else if ((this.resources[k] || 0) < Math.max(1, Math.round(v * factor))) return false;
    }
    return true;
  }
  payScaled(cost, factor = 1) {
    for (const [k, v] of Object.entries(cost || {})) {
      if (k === 'mats') { this.mats = this.mats || {}; for (const [mk, mv] of Object.entries(v)) this.mats[mk] = Math.max(0, (this.mats[mk] || 0) - Math.max(1, Math.round(mv * factor))); }
      else this.resources[k] -= Math.max(1, Math.round(v * factor));
    }
  }

  tryRoomInvestment(now) {
    const g = this.game, room = this.room, w = g.world; if (!room) return false;
    const baseRooms = g.baseRooms(this.id); const all = []; for (const r of baseRooms) for (const f of r.furniture) all.push(f);
    const has = (t) => all.some(f => f.type === t);
    const buffs = computeRoomBuffs(all).fx;
    const walls = WALL_SIDES.map(s => room.wallSides?.[s]?.tier ?? 1); const lowestWall = Math.min(...walls);
    const tierNow = 1 + (room.extraRoomIds?.length || 0); const infoNow = expansionInfo(tierNow);
    const cal = WEAPONS[this.weapon.defId]?.ammo; const magSize = this.weaponStats.mag || 8;
    const ammoShort = !this.melee && ((this.ammo[cal] || 0) < magSize * 3);
    const weaponTarget = Math.min(5, 2 + Math.floor(g.phase * 0.9) + (this.aiTier === 'veteran' ? 1 : 0));
    const expCost = expansionCost(tierNow); const expCands = expCost ? w.expansionCandidates(room) : [];
    const state = {
      walls: lowestWall, doorLevel: room.door.level, has, tier: tierNow, capRooms: infoNow.extraRooms,
      canExpand: tierNow < 5 && expCands.length > 0 && baseRooms.length < 6 && room.expandTarget == null,
      powerCap: buffs.powerCap || 0, powerUsed: buffs.powerUsed || 0,
      ammoShort, healthLow: this.health < this.maxHealth * 0.6, weaponGap: weaponTarget - this.weapon.rarity, phase: g.phase,
    };
    const needs = computeNeeds(state, this.adapt || {}, this.aiTier, g.phase);
    const actions = []; let saving = false;
    const push = (kind, score, data) => { if (score > 0) actions.push({ kind, score, ...data }); };
    const needFor = (type) => {
      if (type === 'generator') return needs.power;
      if (['turret', 'security', 'trap', 'barricade'].includes(type)) return needs.defense;
      if (type === 'armory') return needs.weapon;
      if (['med_station', 'medical_lab', 'stove'].includes(type)) return needs.health;
      if (['armor_stand', 'armorsmith_bench'].includes(type)) return needs.armor;
      if (type === 'ammo_bench') return needs.ammo;
      if (['construction_desk', 'foundry', 'fab_bench', 'furniture_workshop'].includes(type)) return needs.construction;
      if (['research_lab', 'data_gen'].includes(type)) return needs.research;
      if (type === 'storage') return needs.production * 0.8 + 0.2;
      return needs.production;
    };
    const benchPool = ['scrap_gen', 'mechanical_bench', 'electronics_bench', 'ammo_bench', 'chemical_bench', 'recycling_bench', 'construction_desk', 'armorsmith_bench', 'medical_lab', 'foundry', 'research_lab', 'processor', 'gold_gen', 'recycling_plant', 'data_gen', 'fab_bench', 'furniture_workshop'];
    const capTotal = infoNow.buildCap + (tierNow - 1) * 8;
    const tryAdd = (type) => {
      const def = FURNITURE[type]; if (!def) return;
      if (def.research && !this.researchUnlocked.has(def.research)) {
        // NPCs must own a research station and spend research points on the blueprint, like the player
        const lab = all.find(f => f.type === 'research_lab' || f.type === 'data_gen');
        if (!lab || (this.research || 0) < 2 || g.phase < 2) return;
        this.research -= 2; this.researchUnlocked.add(def.research);
        g.emitFeed(`${this.name} researched ${RESEARCH_BY_ID[def.research]?.name || def.research}.`, 'npc');
      }
      if (all.length >= capTotal) return;
      const need = needFor(type); const afford = this.canAffordScaled(def.cost, 1);
      if (!afford && need > 0.9 && this.ai.save > 0.3) { saving = true; return; }
      push('add', need * (def.bench ? 0.95 : 1) + (afford ? 0.15 : 0), { type, cost: def.cost, afford, need });
    };
    for (const type of this.wanted) if (!has(type)) tryAdd(type);
    for (const type of benchPool) if (!has(type)) tryAdd(type);
    for (const f of all) {
      if (f.level >= 12) continue; const c = furnitureUpgradeCost(f.type, f.level); if (!c) continue;
      const need = needFor(f.type); const afford = this.canAffordScaled(c, 1);
      if (!afford && need > 1.0) { saving = true; continue; }
      push('upgrade', need * 0.42 * (0.6 + this.ai.plan * 0.5), { item: f, type: f.type, cost: c, afford, need });
    }
    for (const side of WALL_SIDES) {
      const sec = room.wallSides?.[side]; if (!sec || sec.tier >= 12) continue;
      const c = nextWallTier(sec.tier).cost; if (!c) continue;
      const afford = this.canAffordScaled(c, 1);
      if (!afford) { if (needs.defense > 1.0) saving = true; continue; }
      push('wall', needs.defense * (sec.tier === lowestWall ? 0.75 : 0.45) * (0.6 + this.ai.plan * 0.5), { side, cost: c, afford });
    }
    const d = room.door; const nd = nextDoorTier(d.level);
    if (d.level < 12 && nd.cost) {
      const afford = this.canAffordScaled(nd.cost, 1);
      if (!afford) { if (needs.defense > 1.1) saving = true; }
      else push('door', needs.defense * (d.level < 2 ? 0.7 : 0.45) * (0.6 + this.ai.plan * 0.5), { cost: nd.cost });
    }
    if (has('construction_desk')) {
      for (const side of WALL_SIDES) {
        const sec = room.wallSides?.[side]; if (!sec) continue;
        const pinfo = nextPortInfo(sec, sec.tier); if (pinfo.locked || !pinfo.need) continue;
        if (pinfo.need.req && g.phase < 4) continue;
        if (!this.canAffordScaled(pinfo.need.cost, 1)) continue;
        push('port', needs.defense * 0.9 + 0.35, { side, cost: pinfo.need.cost, afford: true, level: pinfo.need.level, need: needs.defense });
      }
    }
    if (state.canExpand && expCost) {
      const afford = this.canAffordScaled(expCost, 1);
      if (!afford) { if (needs.expansion > 1.1) saving = true; }
      else push('expand', needs.expansion * 0.9 + 0.25, { cost: expCost, afford, target: expCands[0].room.id });
    }
    const affordable = actions.filter(a => a.afford !== false);
    if (!affordable.length) return false;
    if (saving && this.aiTier !== 'easy' && Math.random() < this.ai.save * 0.7) {
      const best = affordable.filter(a => a.kind !== 'upgrade');
      if (best.length && Math.max(...best.map(a => a.need || 0)) > 0.95) return false;
    }
    const chosen = pickAction(affordable, this.aiTier);
    if (!chosen) return false;
    switch (chosen.kind) {
      case 'add': {
        const def = FURNITURE[chosen.type]; const half = w.furnitureHalf(room, { type: chosen.type });
        let px = null, pz = null;
        for (let tries = 0; tries < 40; tries++) { const tx = room.cx + rand(-room.width * 0.32, room.width * 0.32), tz = room.cy + rand(-room.depth * 0.32, room.depth * 0.32); if (w.canPlaceFurniture(room, tx, tz, half, null).ok) { px = tx; pz = tz; break; } }
        if (px == null) return false;
        const slot = room.slotItems.findIndex(x => !x); if (slot < 0) return false;
        this.payScaled(def.cost, 1);
        const item = w.addFurniture(room, { type: chosen.type, level: 1, rot: 0, on: true, px, pz, yaw: room.baseYaw }, slot);
        if (!item) return false;
        if (item.type === 'storage') item.stock = 20;
        w.syncFurnitureState(room); this.refreshDoorMax(false);
        if (['turret', 'security', 'trap', 'barricade'].includes(chosen.type) || def.bench || FURNITURE_PROD[chosen.type]) g.emitFeed(`${this.name} installed a ${def.name}`, 'npc');
        return true;
      }
      case 'upgrade': {
        this.payScaled(chosen.cost, 1); chosen.item.level++; w.refreshFurnitureMesh(room, chosen.item); w.syncFurnitureState(room); this.refreshDoorMax(false); return true;
      }
      case 'wall': {
        const sec = room.wallSides[chosen.side]; this.payScaled(chosen.cost, 1); w.setWallTier(room, chosen.side, sec.tier + 1, null);
        if (sec.tier >= 3) g.emitFeed(`${this.name} reinforced their ${WALL_SIDE_NAMES[chosen.side]}: ${getWallTier(sec.tier).name}`, 'npc'); return true;
      }
      case 'door': {
        this.payScaled(chosen.cost, 1); d.level++; d.broken = false; d.hp = 1e9; this.refreshDoorMax(true); w.updateDoorVisual(d);
        g.emitFeed(`${this.name} reinforced their door: ${getDoorTier(d.level).name}`, 'npc'); return true;
      }
      case 'port': {
        this.payScaled(chosen.cost, 1); w.installPort(room, chosen.side, chosen.level);
        g.emitFeed(`${this.name} cut a firing port into their ${WALL_SIDE_NAMES[chosen.side]} wall.`, 'npc'); return true;
      }
      case 'expand': {
        const res = g.beginExpansion(this, room, chosen.target);
        if (res.ok) { g.emitFeed(`${this.name} started expanding their base.`, 'npc'); return true; }
        return false;
      }
      default: return false;
    }
  }
  _legacyRoomInvestment(now) {
    const g = this.game, room = this.room, r = this.resources, factor = 1;
    const actions = [];
    for (const type of this.wanted) {
      const def = FURNITURE[type]; if (!def) continue;
      const existing = room.furniture.find(f => f.type === type);
      if (!existing) {
        if (this.canAffordScaled(def.cost, factor)) actions.push({ kind: 'add', type, w: type === 'generator' ? 5 : type === 'turret' || type === 'security' ? 2.6 : 2.0 });
      } else if (existing.level < 12) {
        const c = furnitureUpgradeCost(existing.type, existing.level);
        if (c && this.canAffordScaled(c, factor)) actions.push({ kind: 'upgrade', item: existing, type, w: 1.25 });
      }
    }
    // NPC engineering progression: as the match escalates they build the same workshops the player can
    const advanced = ['scrap_gen', 'mechanical_bench', 'electronics_bench', 'ammo_bench', 'chemical_bench', 'recycling_bench', 'construction_desk', 'armorsmith_bench', 'medical_lab', 'foundry', 'research_lab', 'processor', 'gold_gen', 'recycling_plant', 'data_gen', 'computer'];
    if (g.phase >= 2 && room.furniture.length < 20) {
      for (const type of advanced) {
        if (room.furniture.some(f => f.type === type)) continue;
        const def = FURNITURE[type]; if (!def) continue;
        if (type === 'computer' && !room.furniture.some(f => f.type === 'generator' && f.on !== false && !f.sabotaged)) continue;
        if ((def.research === 'mat_steel' || def.research === 'mat_titanium' || def.research === 'mat_iron') && g.phase < 3) continue;
        if (this.canAffordScaled(def.cost, factor) && Math.random() < 0.5) actions.push({ kind: 'add', type, w: 1.1 });
      }
    }
    // walls: reinforce the weakest section with the next material tier
    if (room.wallSides && room._wallsBuilt) {
      for (const side of WALL_SIDES) {
        const sec = room.wallSides[side]; if (!sec || sec.tier >= 12) continue;
        const c = nextWallTier(sec.tier).cost;
        if (c && this.canAffordScaled(c, factor * 1.15)) actions.push({ kind: 'wall', side, w: sec.tier <= 2 ? 2.4 : 1.5 });
      }
    }
    const d = room.door; const nd = nextDoorTier(d.level);
    if (d.level < 12 && nd.cost && this.canAffordScaled(nd.cost, factor)) actions.push({ kind: 'door', w: d.level < 2 && g.phase >= 2 ? 3.2 : 1.7 });
    if (!actions.length) return false;
    let total = 0; for (const a of actions) total += a.w; let roll = Math.random() * total, chosen = actions[0];
    for (const a of actions) { roll -= a.w; if (roll <= 0) { chosen = a; break; } }
    if (chosen.kind === 'add') {
      const def = FURNITURE[chosen.type];
      let slot = -1; for (let s = 0; s < room.slotItems.length; s++) if (!room.slotItems[s]) { slot = s; break; }
      if (slot < 0) return false;
      // find a clear spot inside the room
      const half = g.world.furnitureHalf(room, { type: chosen.type }); let px = null, pz = null;
      for (let tries = 0; tries < 24; tries++) {
        const tx = room.cx + rand(-room.width * 0.32, room.width * 0.32), tz = room.cy + rand(-room.depth * 0.32, room.depth * 0.32);
        if (g.world.canPlaceFurniture(room, tx, tz, half, null).ok) { px = tx; pz = tz; break; }
      }
      if (px == null) return false;
      this.payScaled(def.cost, factor);
      const item = g.world.addFurniture(room, { type: chosen.type, level: 1, rot: 0, on: true, px, pz, yaw: room.baseYaw }, slot);
      if (!item) return false;
      if (item.type === 'storage') item.stock = 20;
      g.world.syncFurnitureState(room); this.refreshDoorMax(false);
      if (['turret', 'security', 'trap'].includes(chosen.type) || def.bench || FURNITURE_PROD[chosen.type]) g.emitFeed(`${this.name} installed a ${def.name}`, 'npc');
    } else if (chosen.kind === 'upgrade') {
      const c = furnitureUpgradeCost(chosen.type, chosen.item.level); this.payScaled(c, factor);
      chosen.item.level++; g.world.refreshFurnitureMesh(room, chosen.item); g.world.syncFurnitureState(room);
      this.refreshDoorMax(false);
    } else if (chosen.kind === 'door') {
      const c = nextDoorTier(d.level).cost; this.payScaled(c, factor);
      d.level++; d.broken = false; d.hp = 1e9; this.refreshDoorMax(true); g.world.updateDoorVisual(d);
      g.emitFeed(`${this.name} reinforced their door: ${getDoorTier(d.level).name}`, 'npc');
    } else if (chosen.kind === 'wall') {
      const sec = room.wallSides[chosen.side]; const c = nextWallTier(sec.tier).cost; this.payScaled(c, factor * 1.15);
      g.world.setWallTier(room, chosen.side, sec.tier + 1, null);
      if (sec.tier >= 3) g.emitFeed(`${this.name} reinforced their ${WALL_SIDE_NAMES[chosen.side]}: ${getWallTier(sec.tier).name}`, 'npc');
    }
    return true;
  }

  chooseVictim() {
    const g = this.game, list = g.getActors().filter(a => a !== this && a.alive && !this.isAlly(a.id));
    if (!list.length) return null;
    let best = null, bestScore = -1;
    for (const a of list) {
      const room = g.getRoomOfActor(a); if (!room) continue;
      const d = Math.hypot(a.x - this.x, a.z - this.z);
      let score = 0.6 + Math.random() * 0.8;
      // Generator noise & heat signatures expose rich bases: a powerful industrial room is a bigger raid target.
      const heatSig = room.buffs?.heat || 0;
      if (heatSig > 0) score *= 1 + Math.min(0.85, heatSig * 0.006);
      if (room.furniture?.some(f => FURNITURE_PROD[f.type] || FURNITURE[f.type]?.bench)) score *= 1.08;
      if (a.id === 'player') score *= 1.25 + (this.aggression - 0.5) * 0.5;
      // adaptive targeting: exploit weakness, avoid a fortress the player has clearly built
      if (a.id === 'player') {
        if (this.adapt?.punishWeak) score *= 1 + clamp(1.2 - a.health / Math.max(1, a.maxHealth), 0, 1) * 0.5;
        const avgWall = WALL_SIDES.reduce((s, sd) => s + (room.wallSides?.[sd]?.tier || 1), 0) / 4;
        const strength = (avgWall - 1) / 6 + room.door.level / 8 + room.furniture.filter(f => f.type === 'turret' && !f.disabled).length * 0.12;
        if (this.adapt?.avoidFortress && strength > 0.45) score *= this.aiTier === 'veteran' ? 0.45 : this.aiTier === 'normal' ? 0.7 : 0.9;
      } else if (this.adapt?.avoidFortress) score *= 1.15;
      score *= clamp(1.35 - (a.health / Math.max(1, a.maxHealth)) * 0.45, 0.6, 1.4);
      score *= clamp(1.3 - room.door.level * 0.14, 0.55, 1.3);
      if (g.phase >= 4) score *= clamp(1.6 - d / 70, 0.6, 1.6);
      else score *= clamp(1.25 - d / 90, 0.7, 1.25);
      if (a.id === 'player' && this.personality.id === 'brutal') score *= 1.15;
      if (score > bestScore) { bestScore = score; best = a; }
    }
    return best;
  }

  chooseAndStartTask(now) {
    const g = this.game, phase = g.phase, p = this.personality;
    let scavP = [0.82, 0.64, 0.38, 0.12][phase - 1] ?? 0.1;
    const patrolP = [0.12, 0.14, 0.12, 0.06][phase - 1] ?? 0.05;
    if (this.adapt?.counterStealth) scavP = Math.max(0.2, scavP - 0.08);
    if (this.adapt?.punishWeak) scavP = Math.max(0.08, scavP - 0.18);
    const roll = Math.random();
    if (roll < scavP) {
      if (this.startScavenge(now)) return true;
      // fall through to patrol if no containers
    } else if (roll < scavP + patrolP) {
      if (this.startPatrol(now)) return true;
    }
    // Attack: raid or hunt — nobody raids in Phase 1 (Survival); aggression starts in Phase 2 (Escalation).
    if (phase === 1) { if (this.startScavenge(now) || this.startPatrol(now)) return true; return false; }
    const victim = this.chooseVictim(); if (!victim) return false;
    const room = g.getRoomOfActor(victim); if (!room) return false;
    const hunting = (phase >= 3 && (this.aggression >= 0.62 || ['hunter', 'brutal', 'paranoid'].includes(p.id))) || (phase >= 2 && victim.id === 'player' && this.adapt?.punishWeak && this.aiTier !== 'easy');
    if (hunting) {
      const task = { type: 'hunt', victimId: victim.id, roomId: room.id, waitUntil: 0, flee: false, travelSpeed: 3.7, deadline: now + 22 };
      this.repathAt = 0;
      if (this.startTravelTo(victim.x, victim.z, task, 3.7)) { this.mode = 'travel'; return true; }
      return this.startRaid(victim, room, now);
    }
    return this.startRaid(victim, room, now);
  }

  startRaid(victim, room, now) {
    const out = this.game.world.roomDoorOutsidePoint(room);
    const task = { type: 'raid', victimId: victim.id, roomId: room.id, stealBonus: this.personality.id === 'scavenger' ? 0.12 : 0, waitUntil: 0, flee: false, travelSpeed: 3.6 };
    if (this.startTravelTo(out.x, out.z, task, 3.6)) { this.mode = 'travel'; return true; }
    return false;
  }

  startScavenge(now) {
    const g = this.game;
    const pool = g.world.containers.filter(c => !c.opened && !c.reservedBy && g.world.rooms[c.roomId]?.kind === 'neutral');
    if (!pool.length) return false;
    pool.sort((a, b) => dist2(a.x, a.z, this.x, this.z) - dist2(b.x, b.z, this.x, this.z));
    const top = pool.slice(0, Math.min(6, pool.length));
    // prefer nearby, avoid ones too far when cautious
    let c = pick(top);
    let tries = 0;
    while (tries++ < 3) {
      const d = Math.hypot(c.x - this.x, c.z - this.z);
      if (d < 35 + g.phase * 8) break;
      c = pick(top);
    }
    const room = g.world.rooms[c.roomId];
    const task = { type: 'scavenge', containerId: c.id, roomId: room.id, waitUntil: 0, flee: false, travelSpeed: 3.0 };
    if (this.startTravelTo(c.approach.x, c.approach.z, task, 3.0)) { c.reservedBy = this.id; this.mode = 'travel'; return true; }
    return false;
  }

  startPatrol(now) {
    const g = this.game, w = g.world;
    for (let i = 0; i < 12; i++) {
      const gx = randInt(1, w.C - 2), gy = randInt(1, w.R - 2), cell = gy * w.C + gx;
      if (w.reg[cell] !== 0) continue;
      const p = w.cellCenter(cell); const d = Math.hypot(p.x - this.x, p.z - this.z);
      if (d < 12 || d > 38) continue;
      const task = { type: 'patrol', x: p.x, z: p.z, waitUntil: 0, flee: false, travelSpeed: 3.0 };
      if (this.startTravelTo(p.x, p.z, task, 3.0)) { this.mode = 'travel'; return true; }
    }
    return false;
  }

  // ================== SEARCH ==================
  updateSearch(dt, now) {
    if (!this.searchContainer) { this.goHome(3.2, now); return; }
    const c = this.searchContainer; this.animSpeed = 0; this.faceYaw = Math.atan2(-(c.x - this.x), -(c.z - this.z));
    // another actor opened it first?
    if (c.opened) { this.releaseContainer(c); this.searchContainer = null; this.nextOutingAt = now + rand(1, 2); this.goHome(3.2, now); return; }
    this.searchT += dt;
    if (now < (this.searchAlertAt || 0)) { /* still searching */ }
    if (this.searchT >= 1.15) {
      c.opened = true; c.openedBy = this.id; c.reservedBy = null; this.game.world.openContainer(c, true); c.looted = true;
      const res = rollLoot(this.game, c, { npc: true });
      this.resources.gash += res.gash || 0; this.resources.gold += res.gold || 0; this.resources.electric += res.electric || 0;
      if (res.materials) addMaterials(this, res.materials);
      for (const [t, n] of Object.entries(res.ammo || {})) if (n) { this.ammo[t] = (this.ammo[t] || 0) + n; if (t === WEAPONS[this.weapon.defId]?.ammo) this.outOfAmmo = false; }
      if (res.medkits) this.medkits = (this.medkits || 0) + res.medkits;
      if (res.research) this.research = (this.research || 0) + res.research;
      if (res.armor) this.armor = Math.min(100, (this.armor || 0) + res.armor);
      if (Array.isArray(res.weapons)) {
        for (const w of res.weapons) { if (!w || !w.defId) continue; if (this._weaponPower(w) > this._weaponPower(this.weapon)) { const nw = w; const st = getWeaponStats(nw, {}); nw.mag = st.mag || 0; this.weapon = nw; this.refreshWeaponMesh(); this.ammo[WEAPONS[nw.defId]?.ammo] = (this.ammo[WEAPONS[nw.defId]?.ammo] || 0); this.outOfAmmo = false; break; } }
      }
      this.searchContainer = null; this.task = { type: 'patrol', x: this.x, z: this.z, waitUntil: now + 0.5, travelSpeed: 3.2 };
      this.mode = 'travel'; this.path = null;
      this.nextOutingAt = now + this.game.nextOutingDelay(this, this.task);
      this.task.waitUntil = now + 0.45;
    }
  }

  getTaskDelay(now) { return this.game.nextOutingDelay(this); }

  // ================== COMBAT ==================
  updateCombat(dt, now, speedMult) {
    const g = this.game, target = this.target;
    if (!target || !target.alive) { this.exitCombat(now); return; }
    const dx = target.x - this.x, dz = target.z - this.z, dist = Math.hypot(dx, dz);
    const los = g.world.hasLOS(this.x, this.z, target.x, target.z);
    if (los) { this.lastSeen = { x: target.x, z: target.z, t: now }; this.combatLostAt = now; }
    else if (!this.combatLostAt) this.combatLostAt = now;

    // downed player → walk over and finish them (interruptible if they get up)
    if (target.id === 'player' && target.downed) {
      this.aimingVisual = false; this.reloading = false; this.meleeTarget = null; this.pendingMeleeAt = 0; this.attackT = -1;
      if (dist > 0.3) this.faceYaw = dampAngle(this.faceYaw, Math.atan2(-dx, -dz), 10, dt);
      if (los && dist <= 1.75) {
        this.path = null;
        if (!this.execStrikeAt) this.execStrikeAt = now + 1.15;
        if (now >= this.execStrikeAt) { this.execStrikeAt = 0; g.executeDownedPlayer(target, this); }
        return;
      }
      this.execStrikeAt = 0;
      this.repathAt -= dt;
      const goalMoved = !this.repathGoal || Math.hypot(this.repathGoal.x - target.x, this.repathGoal.z - target.z) > 0.9;
      if (this.repathAt <= 0 || goalMoved || !this.path || this.pathIdx >= this.path.length) {
        this.repathAt = 0.5;
        const p = g.world.findPath(this.x, this.z, target.x, target.z, this);
        if (p && p.length) { this.path = p; this.pathIdx = 0; this.repathGoal = { x: target.x, z: target.z }; this.stuckT = 0; this.pathAt = now; }
        else if (p) { this.path = p; this.pathIdx = 0; this.repathGoal = { x: target.x, z: target.z }; }
      }
      if (this.path) this.followPath(dt, 3.4 * speedMult);
      return;
    }
    const stats = this.weaponStats;
    const cat = WEAPONS[this.weapon.defId].cat;
    const ideal = this.melee ? 1.6 : (this.prefRange + (this.personality.id === 'brutal' ? -1.5 : 0));

    // target stuck behind a locked door → raid it
    const targetRoom = g.world.roomAt(target.x, target.z);
    const doorBlocked = targetRoom && targetRoom.door && !g.world.doorPassable(targetRoom.door, this) && g.world.regionAt(this.x, this.z) !== targetRoom.id;
    if (doorBlocked && !los) {
      const door = targetRoom.door;
      const dToDoor = Math.hypot(door.mid.x - this.x, door.mid.z - this.z);
      if (dToDoor < 2.6) {
        // close enough: breach directly
        this.mode = 'breach'; this.path = null; this.breachAt = now + 0.3;
        this.task = { type: 'raid', victimId: target.id, roomId: targetRoom.id, stealBonus: 0, travelSpeed: 3.6 };
        this.faceYaw = Math.atan2(-(door.mid.x - this.x), -(door.mid.z - this.z));
        return;
      }
      const out = g.world.roomDoorOutsidePoint(targetRoom);
      const task = { type: 'raid', victimId: target.id, roomId: targetRoom.id, stealBonus: 0, waitUntil: 0, flee: false, travelSpeed: 4.0 };
      if (this.startTravelTo(out.x, out.z, task, 4.0)) { this.mode = 'travel'; return; }
    }

    // lost sight for a while: push to last seen, then give up
    const lostFor = now - (this.lastSeen?.t ?? now);
    if (!los && lostFor > 2.4) {
      if (this.lastSeen && Math.hypot(this.lastSeen.x - this.x, this.lastSeen.z - this.z) > 1.4 && lostFor < 6) {
        // fall through to movement toward last seen
      } else { this.exitCombat(now); return; }
    }

    // flee check — survivors break off from each other sooner than they do from the player
    const npcFoe = target.id !== 'player';
    const minDist = npcFoe ? 0.9 : 3.0;
    const lowHp = this.health / this.maxHealth < (npcFoe ? 0.6 + this.fear * 0.1 : 0.24 + this.fear * 0.2);
    if (lowHp && dist > minDist && this.mode === 'combat') {
      const threshold = npcFoe ? 0.5 + this.fear * 0.12 : (this.personality.id === 'brutal' ? 0.14 : 0.26 + this.fear * 0.16);
      if (this.health / this.maxHealth < threshold && dist > minDist) {
        this.fleeFrom = target.id; this.ignoreUntil = now + (npcFoe ? 9.5 : 5.0); this.target = null; this.alerted = false; this.alert = 0.6;
        this.task = { type: 'return', x: this.homePoint.x, z: this.homePoint.z, waitUntil: 0, flee: true, travelSpeed: 4.4 };
        const p = g.world.findPath(this.x, this.z, this.homePoint.x, this.homePoint.z, this);
        if (p) { this.path = p; this.pathIdx = 0; this.mode = 'travel'; this.reloading = false; this.reloadUntil = 0; return; }
        this.target = target; this.fleeFrom = null;
      }
    }

    // reload handling — NPCs draw from their own finite reserve ammunition (crafted or looted)
    const cal = WEAPONS[this.weapon.defId]?.ammo;
    if (this.melee) { this.reloading = false; this.weapon.mag = stats.mag || 0; }
    else if (this.reloading) {
      if (now >= this.reloadUntil) {
        this.reloading = false;
        const need = Math.max(0, (stats.mag || 0) - (this.weapon.mag || 0));
        const take = Math.min(this.ammo[cal] || 0, need);
        this.ammo[cal] = (this.ammo[cal] || 0) - take; this.weapon.mag = (this.weapon.mag || 0) + take;
        if (this.weapon.mag <= 0) { this.outOfAmmo = true; this.reloadUntil = 0; }
      }
    } else if ((this.weapon.mag || 0) <= 0) {
      if ((this.ammo[cal] || 0) > 0) {
        this.reloading = true; this.reloadStart = now; this.reloadTotal = Math.max(1.4, stats.reload * 1.15); this.reloadUntil = now + this.reloadTotal;
        sound.play('reload', { volume: 0.3 });
      } else { this.outOfAmmo = true; }
    } else this.outOfAmmo = false;
    // no ammunition left: break off toward home to craft more (unless the enemy is in melee range)
    if (!this.melee && this.outOfAmmo && dist > 2.4 && this.mode === 'combat') {
      const hp = g.world.findPath(this.x, this.z, this.homePoint.x, this.homePoint.z, this);
      this.target = null; this.alerted = false; this.alert = 0.7; this.fleeFrom = target.id; this.ignoreUntil = now + 5;
      this.task = { type: 'return', x: this.homePoint.x, z: this.homePoint.z, waitUntil: 0, flee: true, travelSpeed: 4.0 };
      if (hp) { this.path = hp; this.pathIdx = 0; this.mode = 'travel'; this.reloading = false; return; }
    }

    // aiming at target
    this.aimingVisual = true;
    if (dist > 0.3) this.faceYaw = dampAngle(this.faceYaw, Math.atan2(-dx, -dz), 13, dt);

    // movement
    const canShoot = los && !this.reloading && !this.melee && this.weapon.mag > 0;
    let needMove = false, moveTargetX = target.x, moveTargetZ = target.z;
    if (this.melee) {
      needMove = dist > 1.5;
    } else if (!los) {
      needMove = true;
      if (this.lastSeen) { moveTargetX = this.lastSeen.x; moveTargetZ = this.lastSeen.z; }
    } else {
      needMove = dist > ideal * 1.12;
    }
    if (needMove) {
      this.repathAt -= dt;
      const goalMoved = !this.repathGoal || Math.hypot(this.repathGoal.x - moveTargetX, this.repathGoal.z - moveTargetZ) > 1.3;
      if (this.repathAt <= 0 && (goalMoved || !this.path || this.pathIdx >= this.path.length)) {
        this.repathAt = 0.55;
        const p = g.world.findPath(this.x, this.z, moveTargetX, moveTargetZ, this);
        if (p && p.length) { this.path = p; this.pathIdx = 0; this.pathGoal = { x: moveTargetX, z: moveTargetZ }; this.stuckT = 0; }
        else if (p) { this.path = p; this.pathIdx = 0; this.repathGoal = { x: moveTargetX, z: moveTargetZ }; }
        else { this.path = null; }
      }
      if (this.path) this.followPath(dt, 3.85 * speedMult * (this.personality.id === 'brutal' && this.melee ? 1.18 : 1));
    } else if (!this.melee && los) {
      // tactical strafe while holding a shooting position
      if (now >= this.strafeAt) {
        this.strafeAt = now + rand(1.1, 2.2); this.strafeDir = Math.random() < 0.5 ? 1 : -1;
        if (dist < 4.2) this.strafeDir = 1; // avoid backing off too far
      }
      if (dist > 3.4 && this.personality.id !== 'brutal') {
        const nx = -dz / (dist || 1) * this.strafeDir, nz = dx / (dist || 1) * this.strafeDir;
        // move perpendicular briefly; only if standable
        if (g.world.canStandAt(this.x + nx * 0.55, this.z + nz * 0.55, this, 0.34, true)) g.world.moveActor(this, nx * 1.0 * dt, nz * 1.0 * dt, 0.34, true);
      }
    } else {
      this.path = null; this.faceYaw = dampAngle(this.faceYaw, Math.atan2(-dx, -dz), 13, dt);
    }

    if (this.stuckT > 0.7) { this.stuckT = 0; this.attackNearbyBarricade(now); }
    // attack
    if (this.melee) {
      if (dist <= 2.15 && los && now >= this.attackAt && this.attackT < 0) {
        this.attackAt = now + Math.max(0.55, stats.rate * 1.05);
        this.attackDur = Math.max(0.36, stats.rate * 0.62); this.attackT = 0; this.pendingMeleeAt = now + this.attackDur * 0.42; this.meleeTarget = target;
        sound.play('melee', { volume: 0.45 });
        g.addNoise(this.x, this.z, 4, this, 'melee');
      }
    } else if (canShoot && now >= this.aimReadyAt && now >= this.fireAt) {
      if (now - (this.lastAimAt || 0) > 0.8) { this.lastAimAt = now; }
      this.npcShoot(target, dist, los, stats, cat, now);
    }
  }

  applyMeleeHit(now) {
    const t = this.meleeTarget; this.meleeTarget = null;
    if (!t || !t.alive) return;
    const dist = Math.hypot(t.x - this.x, t.z - this.z);
    if (dist > 2.75) return;
    if (!this.game.world.hasLOS(this.x, this.z, t.x, t.z)) return;
    const stats = this.weaponStats;
    const gp = this.game.phase;
    const restraint = t.id === 'player' ? 1 : (gp <= 2 ? 0.3 : gp === 3 ? 0.55 : 0.8);
    const dmg = stats.dmg * 0.82 * (this.ai?.damage ?? this.game.difficulty.dmg) * (0.9 + this.skill * 0.25) * restraint;
    this.game.damageActor(t, dmg, this, { melee: true, weapon: this.weapon, pen: stats.pen || 0, stagger: stats.stagger || 0, point: { x: t.x, y: 1.2, z: t.z } });
    sound.play('melee_hit', { volume: clamp(1.2 - dist * 0.12, 0.2, 0.8) });
    this.lastAttackDealtAt = now;
  }

  npcShoot(target, dist, los, stats, cat, now) {
    const g = this.game;
    this.weapon.mag = Math.max(0, (this.weapon.mag || 0) - 1);
    const isShotgun = cat === 'shotgun';
    let acc = 0.58 - dist * (isShotgun ? 0.032 : 0.011) + this.skill * 0.3;
    acc += clamp((now - this.aimReadyAt) * 0.12, 0, 0.12);
    if (target.stance === 'crouch') acc -= 0.12; else if (target.stance === 'prone') acc -= 0.2;
    if (target.moving || target.animSpeed > 0.5) acc -= 0.09;
    if (isShotgun) acc += dist < 5 ? 0.22 : dist > 10 ? -0.22 : 0;
    if (cat === 'sniper') acc += 0.08;
    if (this.melee === false && stats.aiming) acc += 0.05;
    acc = clamp(acc, 0.06, 0.92);
    const hit = Math.random() < acc;
    // muzzle/tracer origin
    const originY = 1.42;
    const mx = this.x, mz = this.z;
    let ex = target.x, ey = 1.35, ez = target.z;
    if (!hit) { const perp = Math.atan2(target.x - this.x, target.z - this.z) + Math.PI / 2; const off = (Math.random() < 0.5 ? -1 : 1) * rand(0.5, 1.4); ex += Math.sin(perp) * off; ez += Math.cos(perp) * off; ey += rand(-0.5, 0.6); }
    g.spawnTracer({ x: mx, y: originY, z: mz }, { x: ex, y: ey, z: ez }, '#ffd28a', 0.035);
    g.spawnMuzzleFlash({ x: mx - Math.sin(this.faceYaw) * 0.6, y: originY, z: mz - Math.cos(this.faceYaw) * 0.6 }, stats, WEAPONS[this.weapon.defId], this, 0.7);
    this.recoilKick = 1;
    sound.play('shoot', { cat, suppressed: !!stats.suppressed, volume: clamp(0.75 - dist * 0.012, 0.18, 0.75) });
    g.addNoise(this.x, this.z, stats.noise, this, 'gunshot');
    if (hit) {
      let dmg = stats.dmg * (isShotgun ? (stats.pellets || 1) * (dist < 6 ? 0.72 : dist < 10 ? 0.45 : 0.24) : 1) * (this.ai?.damage ?? g.difficulty.dmg) * (0.82 + this.skill * 0.26);
      if (target.id !== 'player') dmg *= g.phase <= 2 ? 0.3 : g.phase === 3 ? 0.55 : 0.8;
      if (stats.explosive) {
        g.explode(ex, ey, ez, stats.explosive, stats.dmg * 0.7 * (this.ai?.damage ?? g.difficulty.dmg), this, { weapon: this.weapon });
      } else {
        g.damageActor(target, dmg, this, { ranged: true, weapon: this.weapon, pen: stats.pen || 0, point: { x: ex, y: ey, z: ez }, cat });
      }
      this.hitCount++;
    } else {
      g.spawnImpact({ x: ex, y: Math.max(0.4, ey - 0.2), z: ez }, 'wall');
    }
    // cadence: burst-like pauses
    if (this.reloading) return;
    let cadence;
    if (isShotgun) cadence = Math.max(0.85, stats.rate * 1.1);
    else if (cat === 'sniper') cadence = Math.max(1.5, stats.rate);
    else if (stats.auto) cadence = Math.max(0.42, stats.rate * 3.0 + 0.22) + rand(0, 0.3);
    else cadence = Math.max(0.36, stats.rate * 1.6) + rand(0, 0.25);
    cadence *= (1.25 - this.skill * 0.45) * (0.9 + this.aggression * 0.15);
    this.fireAt = now + cadence;
    // occasional re-position between bursts
    if (Math.random() < 0.35) this.strafeAt = Math.min(this.strafeAt, now + rand(0.25, 0.6));
  }

  // ================== BREACH ==================
  updateBreach(dt, now, speedMult) {
    const t = this.task; const g = this.game;
    if (!t || t.type !== 'raid') { this.goHome(3.3, now); return; }
    const room = g.world.rooms[t.roomId]; if (!room) { this.goHome(3.3, now); return; }
    const door = room.door; this.path = null; this.animSpeed = 0;
    if (door.broken || g.world.doorPassable(door, this)) {
      // door opened; switch to the arrival logic
      this.mode = 'travel'; this.path = [{ x: door.mid.x - Math.sin(door.yaw) * 0, z: door.mid.z }];
      // simpler: manually route inside
      this.onArrive(t, now); return;
    }
    const outside = g.world.roomDoorOutsidePoint(room);
    // step to the outside spot if drifted
    const dOut = Math.hypot(outside.x - this.x, outside.z - this.z);
    if (dOut > 0.65) { const p = g.world.findPath(this.x, this.z, outside.x, outside.z, this); if (p) { this.path = p; this.pathIdx = 0; this.followPath(dt, 3.4 * speedMult); } }
    if (dOut < 2.9) this.faceYaw = dampAngle(this.faceYaw, Math.atan2(-(door.mid.x - this.x), -(door.mid.z - this.z)), 12, dt);
    this.aimingVisual = true;
    if (now >= this.breachAt && dOut < 2.9) {
      const stats = this.weaponStats;
      const melee = this.melee;
      const dmg = (melee ? Math.max(10, stats.dmg * 0.8) : 9 + stats.dmg * 0.32) * (0.9 + this.skill * 0.35) * (melee ? 0.85 : 1) * g.npcDoorDamageMult();
      this.breachAt = now + (melee ? 0.72 : clamp(stats.rate * 2.2, 0.55, 1.1)) * (1.2 - this.skill * 0.25);
      g.damageDoor(door, dmg, this, { npcBreach: true });
      if (door.broken) {
        const v = this.getActor(t.victimId);
        this.task = null; this.path = null; this.repathGoal = null; this.repathAt = 0;
        if (v && v.alive) {
          this.target = v; this.lastSeen = { x: v.x, z: v.z, t: now }; this.alerted = true; this.mode = 'combat';
          this.combatLostAt = 0; this.aimReadyAt = now + this.reactionTime(); this.aimingVisual = true;
        } else {
          const p = g.world.roomLocal(room, 0, room.depth * 0.5);
          this.task = { type: 'raidLoot', victimId: t.victimId, roomId: t.roomId, waitUntil: 0, stealBonus: t.stealBonus || 0 };
          if (this.startTravelTo(p.x, p.z, this.task, 3.6)) this.mode = 'travel'; else this.goHome(3.4, now);
        }
        return;
      }
    }
  }

  // ================== DAMAGE HOOKS ==================
  onDamaged(source, now) {
    if (this.downed) return;
    this.hurtT = 0.35; this.alert = 1; this.alerted = true; this.alertedAt = now;
    if (source && source.id !== this.id && source.alive && !this.isAlly(source.id) && this.mode !== 'breach') {
      if (this.mode !== 'combat') {
        this.fleeFrom = null; this.ignoreUntil = 0;
        this.enterCombat(source, now);
      } else { this.target = source; this.lastSeen = { x: source.x, z: source.z, t: now }; }
    }
  }
  onKilled(bySource) { /* handled by Game */ }
}

export function createNpcWeapon(index, phase, difficulty) {
  const early = ['pistol', 'snub', 'pump', 'smg_compact', 'revolver', 'bat', 'crowbar', 'machete', 'ak'];
  const id = early[index % early.length];
  const tier = difficulty.id === 'nightmare' ? (index % 3 === 0 ? 3 : 2) : (index % 4 === 0 ? 2 : 1);
  return { id, weapon: makeWeapon(id, tier, { durability: 100 }) };
}
