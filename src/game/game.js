import * as THREE from 'three';
import { World } from '../engine/world.js';
import { MAPS, MAP_BY_ID, DIFFICULTIES, PHASE_DEFS, MAP_SIZES, ROOM_SIZES } from '../data/maps.js';
import { computeSkillFx, SKILL_NODES } from '../data/skills.js';
import { buildCharacter, animateCharacter, setCharacterWeapon } from '../engine/character.js';
import { FURNITURE, FURNITURE_ORDER, computeRoomBuffs, MAX_FURNITURE, BUILD_CATEGORIES, furnitureStats, furnitureBaseStats, furnitureUpgradeCost, furnitureTierName, furnitureLevelText, doorMaxHp, furnitureProdStats, furnitureValue } from '../data/furniture.js';
import { getWallTier, getDoorTier, nextWallTier, nextDoorTier, WALL_SIDES, WALL_SIDE_NAMES, FURNITURE_PROD, BENCH_TYPES, BENCH_RECIPES, RESEARCH_NODES, RESEARCH_BY_ID, researchUnlocked, computeResearchFx, bulletClassForWeapon, resolveWallBullet, structureDamage, emptyMaterials, addMaterials, canAffordFull, payFull, scaleCost, discountCostFull, costToText, matText, prodKeyName, outputText, autoCollects, expansionInfo, expansionCost, HALL_BARRICADES, HALL_TRAPS, HALL_BARRICADE_KEYS, HALL_TRAP_KEYS, hallRepairCost, barricadeUpgradeCost, nextPortInfo } from '../data/fortification.js';
import { AI_TIERS, pickAiTier, normalizeMix, createIntel, summarizeIntel, freshMemory, observePlayer, computeNeeds, pickAction, adaptToPlayer } from './ai.js';
import { SURVIVOR_NAMES, PERSONALITIES, NPC_LOOKS } from '../data/characters.js';
import { Player, FISTS, dampAngle } from './player.js';
import { NPC, createNpcWeapon } from './npc.js';
import { rollLoot, lootSummary, rollCorpseLoot, containerName } from './loot.js';
import { WEAPONS, WEAPON_LIST, getWeaponStats, RARITY, AMMO, weaponDisplayName, ATTACHMENTS, CATEGORY_NAMES, makeWeapon, TRAITS, setWeaponRarity } from '../data/weapons.js';
import { clamp, rand, randInt, pick, shuffle, fmtTime, canAfford, payCost, discountCost, costText, lerp, dist2 } from '../systems/util.js';
import { buildFurnitureMesh } from '../engine/furniture3d.js';
import { buildWeaponMesh } from '../engine/weapons3d.js';
import { sound } from '../systems/audio.js';
import { saveProfile } from '../systems/profile.js';
import { storeRun, clearRun } from '../systems/runSave.js';
import { IDLE_STAGES, IDLE_STAGES_BY_ID, IDLE_MAX_TIER, normalizeIdle, idleStageCost, idleTierCost, idleStageOpen, idleRates, CURRENCY_KEYS as IDLE_CURRENCY_KEYS } from '../data/idle.js';

export class Input {
  constructor() {
    this.keys = new Set(); this.moveX = 0; this.moveZ = 0;
    this.fireHeld = false; this.firePressed = false; this.aimHeld = false;
    this.sprintHeld = false; this.reloadPressed = false; this.interactPressed = false;
    this.stancePressed = false; this.jumpPressed = false; this.medPressed = false; this.flashPressed = false; this.slotPressed = null;
    this.leanLeft = false; this.leanRight = false;
  }
  endFrame() {
    this.firePressed = false; this.reloadPressed = false; this.interactPressed = false; this.stancePressed = false;
    this.jumpPressed = false; this.medPressed = false; this.flashPressed = false; this.slotPressed = null;
  }
  clear() {
    this.keys.clear(); this.moveX = 0; this.moveZ = 0; this.fireHeld = false; this.firePressed = false; this.aimHeld = false;
    this.sprintHeld = false; this.endFrame();
  }
}

const AMMO_TIER = { '9mm': 1, '.357': 1, '.45': 1, '12g': 1, '5.56': 2, '7.62': 2, '.308': 3, '.50': 3, '40mm': 3, rocket: 99 };
const IMPACT_COLORS = { blood: '#7c1515', wall: '#ffd28a', wood: '#c49a6c', metal: '#fff1c9' };
const UPGRADE_COST = (lvl) => ({ gash: 18 + lvl * 16, gold: 8 + lvl * 8, electric: 2 + lvl * 3 });
const MOD_ORDER = ['suppressor', 'red_dot', 'scope', 'extended_mag', 'foregrip', 'heavy_kit'];

export class Game {
  constructor(renderer, profile) {
    this.renderer = renderer; this.profile = profile;
    this.input = new Input(); this.ui = null; this.hud = null;
    this.state = 'idle'; this.scene = null; this.camera = null; this.world = null;
    this.skillFx = this.computeAllSkillFx();
    this.time = 0; this.phase = 1; this.npcs = []; this.player = null; this.playerRoom = null; this.ownBuffs = {};
    this.noises = []; this.noiseCounter = 1; this.feed = []; this.aimPoint = new THREE.Vector3();
    this.cameraShake = 0; this.scanUntil = 0; this.timeScale = 1; this.quality = 'high';
    this.spectateId = null; this.exposure = 0; this.allianceActive = false; this.result = null;
    this.nextHuntPulseAt = 0; this.deathPlacement = null; this.deathTime = 0; this.killerName = null;
    this.fx = null; this.flashlight = null; this.stats = this.freshStats(); this.pointAwards = {};
    this._lastRoomId = -1; this._camInit = false;
    this.placement = null; this.ghost = null; this.ghostMats = [];
    this.playerIntel = createIntel(); this._intelAt = 0; this.baseTier = 1; this.mapConfig = {}; this.resourceMult = 1;
    this.hallTraps = []; this.maxBarricades = 6; this.maxHallTraps = 8; this._expandSeq = 1;
    this.staff = []; this.maxLives = 3; this.livesLeft = 3; this._staffSeq = 0; this._staffNames = { worker: 0, guard: 0 };
  }

  computeAllSkillFx() {
    const fx = { ...computeSkillFx(this.profile.skills) };
    const rfx = computeResearchFx(this.profile.research?.unlocked || []);
    for (const [k, v] of Object.entries(rfx)) {
      if (k === 'reinforceDiscount') fx[k] = v;
      else fx[k] = (typeof fx[k] === 'number' ? fx[k] : 0) + v;
    }
    return fx;
  }
  hasResearch(id) { return researchUnlocked(this.profile, id); }
  hasBench(type) { return !!this.playerRoom?.furniture?.some(f => f.type === type); }

  freshStats() {
    return {
      kills: 0, headshots: 0, shotsFired: 0, shotsHit: 0, meleeKills: 0, stealthKills: 0, eliminations: [],
      furnitureBuilt: 0,     upgrades: 0, itemsCrafted: 0, doorBreaches: 0, roomsRaided: 0, resourcesGathered: 0,
      resourcesStolen: 0, damageDealt: 0, damageTaken: 0, damageBlocked: 0, doorsRepaired: 0, roomsEntered: 0, potionsUsed: 0, executions: 0,
      wallUpgrades: 0, wallsFortified: 0, researchDone: 0, hallDefenses: 0, portsInstalled: 0,
    };
  }

  // ============================================================ MATCH SETUP
  startMatch(opts = {}, resume = null) {
    this.cleanup();
    const settings = this.profile.settings;
    this.quality = settings.quality || 'high';
    this.mapDef = MAP_BY_ID[opts.mapId] || MAP_BY_ID[settings.lastMap] || MAPS[0];
    this.difficulty = DIFFICULTIES[opts.difficulty || settings.difficulty] || DIFFICULTIES.survivor;
    // Lives: Easy gives 5, other modes give 3, One Life mode gives 1.
    const oneLife = opts.oneLife !== undefined ? !!opts.oneLife : settings.oneLife === true;
    this.maxLives = oneLife ? 1 : Math.max(1, this.difficulty.lives || 3); this.livesLeft = this.maxLives;
    // ----- match configuration: map size, room size, loot density, hall defense density, AI mix -----
    const cfg = {
      mapSize: MAP_SIZES[opts.mapSize || settings.mapSize] ? (opts.mapSize || settings.mapSize) : 'medium',
      roomSize: ROOM_SIZES[opts.roomSize || settings.roomSize] ? (opts.roomSize || settings.roomSize) : 'standard',
    };
    const sizeDef = MAP_SIZES[cfg.mapSize];
    this.mapConfig = cfg;
    this.resourceMult = sizeDef.lootMult * clamp(Number.isFinite(+opts.resourceDensity) ? +opts.resourceDensity : (Number.isFinite(+settings.resourceDensity) ? +settings.resourceDensity : 1), 0.5, 2);
    const trapDensity = clamp(Number.isFinite(+opts.trapDensity) ? +opts.trapDensity : (Number.isFinite(+settings.trapDensity) ? +settings.trapDensity : 1), 0, 2);
    const mix = normalizeMix(opts.mix || settings.mix);
    const maxN = sizeDef.maxNpcs || 8;
    const nc = clamp(Math.round(opts.npcCount ?? this.difficulty.npcs), 2, maxN);
    this.matchOpts = { speed: opts.speed || settings.speed || 'normal', bloodHunt: opts.bloodHunt !== undefined ? !!opts.bloodHunt : settings.bloodHunt !== false, npcCount: nc, mapSize: cfg.mapSize, roomSize: cfg.roomSize, resourceDensity: this.resourceMult, trapDensity, mix, difficulty: this.difficulty.id, oneLife, lives: this.maxLives };
    this.baseTier = 1; this.playerIntel = createIntel(); this._intelAt = 0; this.trapDensity = trapDensity;
    this.skillFx = this.computeAllSkillFx();
    this.profile.research = this.profile.research || { unlocked: [] };
    this.time = 0; this.phase = 1; this.noiseCounter = 1; this.feed = []; this.noises = []; this.scanUntil = 0; this.timeScale = 1;
    this.cameraShake = 0; this.exposure = 0; this.allianceActive = false; this.result = null; this.nextHuntPulseAt = 0;
    this.stats = this.freshStats(); this.pointAwards = {}; this.npcs = []; this._lastRoomId = -1; this._camInit = false; this.spectateId = null;
    this.deathPlacement = null; this.deathTime = 0; this.killerName = null;
    this.placement = null; this.ghost = null; this.ghostMats = [];

    const scene = new THREE.Scene(); this.scene = scene;
    const w = Math.max(320, this.renderer.domElement.clientWidth || window.innerWidth), h = Math.max(240, this.renderer.domElement.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(68, w / h, 0.08, 130);
    const world = new World(scene, this.mapDef, this.quality, cfg); this.world = world;
    const th = this.mapDef.theme; scene.background = new THREE.Color(th.fog); scene.fog = new THREE.FogExp2(th.fog, th.fogDensity);
    this.renderer.shadowMap.enabled = this.quality === 'high';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const rooms = world.rooms.filter(Boolean);
    // ----- player room -----
    const L = this.mapDef.layout, anchor = { x: ((L.cols * L.playerAnchor[0]) - 0.5 - (world.C - 1) / 2) * world.CELL, z: ((L.rows * L.playerAnchor[1]) - 0.5 - (world.R - 1) / 2) * world.CELL };
    let playerRoom = rooms[0], bestScore = Infinity;
    for (const r of rooms) {
      let score = Math.hypot(r.cx - anchor.x, r.cy - anchor.z);
      if (r.width < 9.5) score += 6; if (r.depth < 8.4) score += 4; if (r.width < 8.5) score += 8;
      if (score < bestScore) { bestScore = score; playerRoom = r; }
    }
    playerRoom.kind = 'player'; playerRoom.ownerId = 'player'; playerRoom.name = 'YOUR ROOM · ' + playerRoom.name;
    world.setDoorOwner(playerRoom, 'player', 0);
    world.addFurniture(playerRoom, { type: 'bed', level: 1, rot: 0, on: true }, 3);
    world.addContainer(playerRoom, 'supply_crate', 1);
    this.playerRoom = playerRoom;
    this.applyBunker(playerRoom);

    // ----- NPC rooms, farthest-point sampling -----
    const pool = shuffle(rooms.filter(r => r.id !== playerRoom.id));
    const mixDef = normalizeMix(mix);
    const chosen = [playerRoom];
    const npcRooms = [];
    const N = Math.min(nc, pool.length - 3);
    for (let i = 0; i < N; i++) {
      let best = null, bd = -1;
      for (const r of pool) {
        if (chosen.includes(r)) continue;
        let md = Infinity; for (const c of chosen) md = Math.min(md, Math.hypot(r.cx - c.cx, r.cy - c.cy));
        // small randomness so maps vary
        const sc = md * (0.85 + Math.random() * 0.3);
        if (sc > bd) { bd = sc; best = r; }
      }
      if (!best) break;
      npcRooms.push(best); chosen.push(best);
    }
    const names = shuffle(SURVIVOR_NAMES).slice(0, npcRooms.length);
    const pers = shuffle(PERSONALITIES);
    const dmgMult = this.difficulty.id;
    npcRooms.forEach((room, i) => {
      const id = 'npc' + (i + 1);
      const personality = pers[i % pers.length];
      const weaponD = createNpcWeapon(i, 1, this.difficulty);
      const baseLook = { ...NPC_LOOKS[i % NPC_LOOKS.length] };
      if (i >= NPC_LOOKS.length) { baseLook.top = pick(['jacket', 'hoodie', 'tactical', 'streetwear', 'coat', 'flannel']); baseLook.body = Math.random() < 0.5 ? 'female' : 'male'; }
      const tier = pickAiTier(this.difficulty.id, i, npcRooms.length, mixDef);
      const aiDef = AI_TIERS[tier] || AI_TIERS.normal;
      const tierSkill = { easy: 0.4, normal: 0.62, veteran: 0.86 }[tier];
      const skill = clamp(tierSkill + rand(-0.07, 0.07) + (personality.id === 'brutal' || personality.id === 'hunter' ? 0.04 : 0), 0.22, 0.97);
      const npcDiff = { ...this.difficulty, dmg: aiDef.damage, skill, reaction: aiDef.reaction * (this.difficulty.reaction / 0.56) };
      const npc = new NPC(this, { id, name: names[i], personality, skill, look: baseLook, room, weapon: weaponD.weapon, armor: tier === 'veteran' ? 12 : tier === 'normal' ? 4 : 0, ai: aiDef, difficulty: npcDiff, aiTier: tier });
      npc.height = npc.ch.height;
      npc.roomId = room.id; room.kind = 'npc'; room.ownerId = npc.id;
      // balanced starting resources from difficulty profile only; nothing is granted for free during the match
      npc.resources = { ...(aiDef.startResources || { gash: 70, gold: 24, electric: 8, cash: 100 }) };
      npc.mats = { ...emptyMaterials(), scrap: { easy: 8, normal: 12, veteran: 16 }[tier], mech_parts: { easy: 1, normal: 2, veteran: 3 }[tier] };
      npc.aiTier = tier;
      world.setDoorOwner(room, npc.id, tier === 'veteran' ? 1 : 0);
      world.addFurniture(room, { type: 'bed', level: 1, rot: 0, on: true }, 3);
      const starters = ['storage', 'stove', 'med_station', 'armory', 'security'];
      const stType = starters[i % starters.length];
      world.addFurniture(room, { type: stType, level: 1, rot: 0, on: true }, 4);
      const cnt = clamp(Math.round(2 * this.resourceMult), 1, 4);
      for (let k = 0; k < cnt; k++) world.addContainer(room, world.pickContainerType(this.mapDef.lootBias), null);
      world.syncFurnitureState(room);
      npc.refreshDoorMax(true);
      this.npcs.push(npc);
    });

    // ----- neutral rooms with loot -----
    for (const room of rooms) {
      if (room.kind !== 'neutral') continue;
      let cnt = 2 + (room.index % 3 === 0 ? 1 : 0);
      cnt = clamp(Math.round(cnt * this.resourceMult), 1, 4 + (this.resourceMult >= 1.4 ? 1 : 0));
      for (let k = 0; k < cnt; k++) world.addContainer(room, world.pickContainerType(this.mapDef.lootBias, Math.random), null);
    }

    // ----- pre-placed hallway hazards from the match configuration -----
    const corridorCells = []; for (let c = 0; c < world.C * world.R; c++) if (world.reg[c] === 0) corridorCells.push(c);
    const nTrap = Math.round(3 * trapDensity), nBar = Math.round(2 * trapDensity);
    for (let i = 0; i < nTrap && corridorCells.length; i++) {
      const cell = corridorCells.splice(Math.floor(Math.random() * corridorCells.length), 1)[0];
      const c = world.cellCenter(cell); const type = pick(['tripwire', 'noise', 'alarm', 'shock', 'sensor']); const def = HALL_TRAPS[type];
      if (def) world.placeHallTrap(type, c.x, c.z, cell, 'world', def);
    }
    let preBarricades = 0, guard = 0;
    while (preBarricades < nBar && guard++ < 240) {
      if (!corridorCells.length) break;
      const cell = corridorCells[Math.floor(Math.random() * corridorCells.length)];
      const [bx, by] = pick([[1, 0], [-1, 0], [0, 1], [0, -1]]); const gx = cell % world.C + bx, gy = Math.floor(cell / world.C) + by;
      if (!world.inGrid(gx, gy)) continue; const nb = gy * world.C + gx;
      if (world.reg[nb] !== 0 || world.reg[cell] !== 0 || world.edgeDoor(cell, nb) || world.edgeBarricade(cell, nb)) continue;
      const type = pick(['wood', 'timber', 'metal']); const def = HALL_BARRICADES[type];
      if (world.placeBarricade(type, cell, nb, 'world', def)) preBarricades++;
    }

    // ----- player -----
    const player = new Player(this, this.profile); this.player = player;
    player.materials = emptyMaterials();
    player.research = Math.max(0, this.profile.research?.points || 0);
    player.ch = buildCharacter(this.profile.appearance); player.ch.root.position.set(player.x, 0, player.z); scene.add(player.ch.root);
    player.initAtRoom(playerRoom); this.playerRoom = playerRoom;
    player.buffs = null; this.ownBuffs = {}; player.maxHealth = 100; player.health = 100; player.maxStamina = 100; player.stamina = 100; player.armor = 0;
    this.refreshRoomDerived(); player.health = player.maxHealth; player.stamina = player.maxStamina;
    // starter materials so early workshops and wood walls are reachable
    addMaterials(player, { scrap: 10 });
    player.switchSlot(0, true);

    // shadows on actors/furniture for high quality
    if (this.quality === 'high') {
      const cast = (root) => root.traverse(o => { if (o.isMesh) o.castShadow = true; });
      cast(player.ch.root); for (const n of this.npcs) cast(n.ch.root);
      for (const room of rooms) { for (const it of room.furniture) if (it.mesh) cast(it.mesh); for (const c of room.containers) cast(c.mesh); }
    }

    // alliance: two less aggressive survivors
    const allies = this.npcs.filter(n => ['cautious', 'paranoid', 'scavenger', 'cunning'].includes(n.personality.id));
    if (allies.length >= 2) {
      const a = pick(allies); const b = pick(allies.filter(n => n !== a));
      if (a && b) { a.allyId = b.id; b.allyId = a.id; this.allianceActive = true; this.emitFeed(`${a.name} and ${b.name} have formed a fragile alliance.`, 'info'); }
    }

    this.setupFx();
    this.setupFlashlight();
    this._specInit = false;
    this.state = 'playing';
    this.player.faceYaw = playerRoom.baseYaw; player.yaw = playerRoom.baseYaw;
    this.updateCamera(1);
    this.updateFlashlight();
    sound.startAmbient();
    if (resume) {
      try {
        if (this.applyRunSnapshot(resume)) {
          this.emitFeed('Run resumed where you left off.', 'info');
          saveProfile(this.profile);
          return;
        }
      } catch (err) { console.error('Run resume failed', err); clearRun(); }
    }
    this.emitFeed(`${this.matchOpts.npcCount} survivors. ${this.maxLives > 1 ? `You have ${this.maxLives} lives.` : 'One life.'} Last one standing wins.`, 'info');
    this.emitFeed(`Phase 1 — Survival. ${PHASE_DEFS[0].desc}`, 'phase');
    saveProfile(this.profile);
  }

  cleanup() {
    if (this.flashlight) { try { this.scene?.remove(this.flashlight); this.scene?.remove(this.flashlight.target); } catch (e) { /* ignore */ } }
    this.flashlight = null; this.world = null; this.scene = null; this.player = null; this.playerRoom = null; this.npcs = []; this.fx = null;
    this.staff = []; this._staffNames = { worker: 0, guard: 0 };
    this.placement = null; this.ghost = null; this.ghostMats = [];
  }

  setupFlashlight() {
    const sp = new THREE.SpotLight('#ffe4bd', 0, 26, 0.52, 0.55, 1.55);
    sp.position.set(0, 1.4, 0);
    sp.castShadow = this.quality === 'high';
    if (sp.castShadow) { sp.shadow.mapSize.set(1024, 1024); sp.shadow.camera.near = 0.25; sp.shadow.camera.far = 25; sp.shadow.bias = -0.0018; sp.shadow.normalBias = 0.03; }
    this.scene.add(sp); this.scene.add(sp.target); this.flashlight = sp;
  }

  // ============================================================ ROOM BUFFS & DOOR
  getOwnBuffs() { return this.ownBuffs || {}; }
  baseRooms(ownerId = 'player') { return !this.world ? [] : this.world.rooms.filter(r => r && r.ownerId === ownerId); }
  baseBuildCap() { return expansionInfo(this.baseTier || 1).buildCap || MAX_FURNITURE; }
  refreshRoomDerived() {
    const room = this.playerRoom, p = this.player; if (!room || !p) return;
    const baseRooms = this.baseRooms('player');
    for (const r of baseRooms) this.world.syncFurnitureState(r, this.skillFx);
    let fx, powered;
    if (baseRooms.length > 1) {
      const all = []; for (const r of baseRooms) for (const f of r.furniture) all.push(f);
      const res = computeRoomBuffs(all, this.skillFx); fx = res.fx; powered = res.powered;
      for (const r of baseRooms) { r.buffs = fx; r.powered = powered; }
    } else { fx = room.buffs || {}; powered = room.powered || {}; }
    fx = { ...fx, stockCap: (fx.stockCap || 60) + (expansionInfo(this.baseTier || 1).storageBonus || 0) };
    this.ownBuffs = fx; p.buffs = fx; room.buffs = fx;
    const fxx = this.skillFx;
    const newMaxHp = 100 + Math.max(0, fxx.maxHealth || 0) + (fx.maxHealth || 0);
    const oldMax = p.maxHealth || 100; if (newMaxHp > oldMax) p.health += newMaxHp - oldMax; p.maxHealth = newMaxHp; p.health = Math.min(p.health, p.maxHealth);
    p.maxStamina = 100 + Math.max(0, fxx.staminaMax || 0); p.stamina = Math.min(p.stamina, p.maxStamina);
    p.maxArmor = 50 + (fx.armorCap || 0); p.armor = Math.min(p.armor || 0, p.maxArmor);
    const door = room.door;
    const nm = Math.max(1, doorMaxHp(room.furniture, door.level, fxx));
    const oldD = door.maxHp; door.maxHp = nm;
    if (door.hp >= oldD - 1) door.hp = nm; else door.hp = Math.min(nm, door.hp + Math.max(0, nm - oldD));
    if (door.hp <= 0 && !door.broken) this.world.breakDoor(door);
    this.world.updateDoorVisual(door);
  }
  onSkillsChanged() {
    this.skillFx = this.computeAllSkillFx();
    if (this.playerRoom) this.refreshRoomDerived();
    saveProfile(this.profile);
  }
  syncRoom(room, isOwn = false) {
    if (!room) return;
    this.world.syncFurnitureState(room, isOwn ? this.skillFx : {});
  }

  // ---- costs: furniture, walls and doors all use full costs (currency + materials) and uncapped scaling ----
  buildDiscount() {
    return clamp(Math.max(0, this.skillFx.buildDiscount || 0) + Math.max(0, this.ownBuffs.buildDiscount || 0), 0, 0.75);
  }
  fortifyDiscount() {
    return clamp(Math.max(0, this.skillFx.buildDiscount || 0) + Math.max(0, this.skillFx.upgradeDiscount || 0) + Math.max(0, this.ownBuffs.buildDiscount || 0) + Math.max(0, this.ownBuffs.wallDiscount || 0), 0, 0.8);
  }
  getBuildCost(type) { return discountCostFull(FURNITURE[type].cost, this.buildDiscount()); }
  getUpgradeCost(item) { const base = furnitureUpgradeCost(item.type, item.level); if (!base) return null; return discountCostFull(base, this.fortifyDiscount()); }
  /** Gate for building a furniture type. Returns a reason string or null. */
  buildGate(type) {
    const def = FURNITURE[type]; if (!def) return 'Unknown furniture.';
    if (def.research && !this.hasResearch(def.research)) return `Requires ${RESEARCH_BY_ID[def.research]?.name || def.research} research.`;
    return null;
  }
  canPay(cost) { return !!this.player && canAffordFull(this.player, cost); }
  pay(cost) { if (this.player) payFull(this.player, cost); }
  /** Gate for upgrading the room door. Returns a reason string or null. */
  doorFortifyGate() {
    const room = this.playerRoom; if (!room) return 'No room.';
    if (!nextDoorTier(room.door.level)) return 'Maximum door tier.';
    return null;
  }
  getDoorUpgradeCost() {
    const lvl = this.playerRoom?.door?.level ?? 0;
    return discountCostFull(nextDoorTier(lvl).cost, this.fortifyDiscount());
  }
  /** Full information for a wall section's fortification card. */
  getWallInfo(side) {
    const room = this.playerRoom; if (!room?.wallSides?.[side]) return null;
    const sec = room.wallSides[side]; const tier = getWallTier(sec.tier); const next = nextWallTier(sec.tier);
    const gate = null;
    const cost = discountCostFull(next.cost, this.fortifyDiscount());
    return { side, sec, tier, next, cost, gate, canAfford: this.canPay(cost), hpRatio: clamp(sec.hp / Math.max(1, sec.maxHp), 0, 1) };
  }

  // ============================================================ BUNKER PERSISTENCE
  applyBunker(room) {
    const bp = this.profile.bunker?.[this.mapDef.id]; if (!bp || !room) return;
    if (bp.expanded) {
      const n = Math.min(4, bp.expanded | 0);
      for (let i = 0; i < n; i++) {
        const c = this.world.expansionCandidates(room)[0]; if (!c) break;
        if (!this.world.claimRoom(c.room, room, 'player')) break;
      }
      room.tier = 1 + room.extraRoomIds.length; this.baseTier = room.tier;
    }
    if (bp.doorLevel != null) {
      const lvl = Math.max(0, bp.doorLevel | 0); const d = room.door; d.level = lvl; d.maxHp = getDoorTier(lvl).hp; d.hp = d.maxHp; d.broken = false;
    }
    if (bp.walls) for (const side of WALL_SIDES) {
      const t = Math.max(1, (bp.walls[side]?.tier | 0) || 1); const sec = room.wallSides[side]; sec.tier = t; sec.maxHp = getWallTier(t).hp; sec.hp = sec.maxHp; sec.breached = false;
    }
    if (Array.isArray(bp.furniture)) {
      for (const it of [...room.furniture]) this.world.removeFurniture(room, it.slot, false);
      for (const f of bp.furniture) {
        if (!FURNITURE[f.type] || room.furniture.length >= this.baseBuildCap()) continue;
        this.world.addFurniture(room, { ...f, sabotaged: false, cooldownUntil: 0 }, null);
      }
    }
    if (!room.furniture.some(f => f.type === 'bed')) this.world.addFurniture(room, { type: 'bed', level: 1, rot: 0, on: true }, null);
    for (const side of WALL_SIDES) this.world.refreshWallSide(room, side);
    this.world.updateDoorVisual(room.door);
    this.world.syncFurnitureState(room, this.skillFx);
  }
  saveBunker() {
    const room = this.playerRoom; if (!room || !this.mapDef) return;
    const walls = {}; for (const side of WALL_SIDES) walls[side] = { tier: room.wallSides[side].tier };
    const furniture = room.furniture.map(f => ({
      type: f.type, level: f.level, rot: f.rot, on: f.on !== false, px: f.px, pz: f.pz, yaw: f.yaw,
      stock: Number.isFinite(f.stock) ? f.stock : undefined, stockMax: f.stockMax, genProgress: f.genProgress || 0,
    }));
    this.profile.bunker = this.profile.bunker || {};
    this.profile.bunker[this.mapDef.id] = { doorLevel: room.door.level, walls, furniture, expanded: room.extraRoomIds.length, tier: 1 + room.extraRoomIds.length };
    saveProfile(this.profile);
  }

  // ============================================================ FREE FURNITURE PLACEMENT
  startPlacement(type, opts = {}) {
    const room = this.playerRoom, p = this.player;
    if (!room || !p || this.state !== 'playing' || !FURNITURE[type]) return { ok: false, msg: 'Cannot build right now.' };
    if (p.downed || p.executing) return { ok: false, msg: 'You cannot build while downed.' };
    const moveItem = opts.moveItem || null;
    let slot;
    if (moveItem) slot = moveItem.slot;
    else {
      if (room.furniture.length >= this.baseBuildCap()) return { ok: false, msg: `Furniture capacity reached (${this.baseBuildCap()}). Dismantle something first.` };
      const gate = this.buildGate(type); if (gate) return { ok: false, msg: gate };
      const cost = this.getBuildCost(type);
      if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
      slot = room.slotItems.findIndex(x => !x);
    }
    this.cancelPlacement(true);
    const ghost = buildFurnitureMesh(type, moveItem ? moveItem.level : 1);
    const mats = [];
    ghost.traverse(o => {
      if (!o.isMesh) return;
      const src = Array.isArray(o.material) ? o.material : [o.material];
      const cloned = src.map(m => { if (!m) return m; const c = m.clone ? m.clone() : m; c.transparent = true; c.opacity = 0.66; c.depthWrite = false; c._cloned = true; return c; });
      o.material = Array.isArray(o.material) ? cloned : cloned[0];
      for (const c of cloned) mats.push(c);
      o.castShadow = false; o.receiveShadow = false; o.renderOrder = 6;
    });
    this.scene.add(ghost);
    // start in front of the player, pulled into the room when the wall is close
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    let x = p.x + fx * 2.0, z = p.z + fz * 2.0, found = false;
    for (let d = 2.0; d >= 0.4; d -= 0.4) { const tx = p.x + fx * d, tz = p.z + fz * d; if (this.world.regionAt(tx, tz) === room.id) { x = tx; z = tz; found = true; break; } }
    if (!found) { x = room.cx; z = room.cy; }
    const yaw = moveItem && moveItem.yaw != null ? moveItem.yaw : room.baseYaw;
    this.placement = { type, item: moveItem, slot, x, z, yaw, snap: opts.snap !== false, fine: false, valid: true, reason: '' };
    this.ghost = ghost; this.ghostMats = mats;
    if (moveItem && moveItem.mesh) moveItem.mesh.visible = false;
    if (this.hud?.modal) this.hud.closeModal();
    if (this.input) { this.input.firePressed = false; this.input.fireHeld = false; }
    this._validatePlacement();
    this.notify(moveItem ? 'Moving furniture — aim at the floor, rotate, then confirm.' : 'Placement mode — aim at the floor, rotate, then confirm.', 'info', 2800);
    return { ok: true };
  }
  _validatePlacement() {
    const pl = this.placement, w = this.world, room = this.playerRoom;
    if (!pl || !room) return false;
    if (pl.hall) return this._validateHallPlacement(pl);
    let x = pl.x, z = pl.z;
    const grid = pl.snap ? (pl.fine ? 0.05 : 0.25) : 0;
    if (grid > 0) { x = Math.round(x / grid) * grid; z = Math.round(z / grid) * grid; }
    // keep the preview inside the room when possible
    if (w.regionAt(x, z) !== room.id) {
      for (let k = 0.9; k >= 0; k -= 0.1) { const tx = x + (room.cx - x) * k, tz = z + (room.cy - z) * k; if (w.regionAt(tx, tz) === room.id) { x = tx; z = tz; break; } }
      if (grid > 0) { x = Math.round(x / grid) * grid; z = Math.round(z / grid) * grid; }
    }
    const half = w.furnitureHalf(room, { type: pl.type });
    const res = w.canPlaceFurniture(room, x, z, half, pl.item);
    pl.x = x; pl.z = z; pl.valid = res.ok; pl.reason = res.reason;
    if (this.ghost) {
      this.ghost.position.set(x, 0.02, z); this.ghost.rotation.y = pl.yaw;
      const col = res.ok ? 0x2f9e5f : 0xb3362b;
      for (const m of this.ghostMats || []) if (m && 'emissive' in m && m.emissive) { m.emissive.setHex(col); m.emissiveIntensity = 0.55; }
    }
    return res.ok;
  }
  updatePlacement(dt) {
    const pl = this.placement, p = this.player, w = this.world, room = this.playerRoom, cam = this.camera;
    if (!pl || !p || !room || !cam) return;
    let x = pl.x, z = pl.z;
    const aim = this.aimPoint;
    const dx = aim.x - cam.position.x, dy = aim.y - cam.position.y, dz = aim.z - cam.position.z;
    if (dy < -0.05) { const t = -cam.position.y / dy; x = cam.position.x + dx * t; z = cam.position.z + dz * t; }
    else { const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); x = p.x + fx * 2.4; z = p.z + fz * 2.4; }
    const ddx = x - p.x, ddz = z - p.z, dd = Math.hypot(ddx, ddz);
    if (dd > 8) { x = p.x + ddx / dd * 8; z = p.z + ddz / dd * 8; }
    pl.x = x; pl.z = z;
    this._validatePlacement();
  }
  rotatePlacement(delta) {
    const pl = this.placement; if (!pl) return;
    pl.yaw += delta; sound.play('ui', { volume: 0.4 }); this._validatePlacement();
  }
  togglePlacementSnap() {
    const pl = this.placement; if (!pl) return;
    pl.fine = !pl.fine; this.notify(pl.fine ? 'Fine placement: 5 cm steps' : 'Grid snap: 25 cm steps', 'info', 1300); this._validatePlacement();
  }
  togglePlacementFree() { // free rotation mode (15° steps instead of 45° feel)
    this.placement && this.rotatePlacement(Math.PI / 12);
  }
  confirmPlacement() {
    const pl = this.placement, room = this.playerRoom, p = this.player; if (!pl || !room || !p) return;
    if (pl.hall) { this._confirmHallPlacement(pl); return; }
    if (!this._validatePlacement()) { this.notify(pl.reason || 'Invalid position.', 'warn'); sound.play('empty', { volume: 0.5 }); return; }
    if (pl.item) {
      const item = pl.item; item.px = pl.x; item.pz = pl.z; item.yaw = pl.yaw;
      this.world.placeFurnitureMesh(room, item); if (item.mesh) item.mesh.visible = true;
      this.refreshRoomDerived(); this.syncCast(room);
      this.placement = null; this._disposeGhost();
      sound.play('door', { volume: 0.4 }); this.notify(`${FURNITURE[item.type].name} moved.`, 'good');
      this.addNoise(p.x, p.z, 4, 'player', 'door');
      return;
    }
    const cost = this.getBuildCost(pl.type);
    if (!this.canPay(cost)) { this.notify(`Not enough resources. Need ${costToText(cost)}.`, 'warn'); return; }
    this.pay(cost);
    const item = this.world.addFurniture(room, { type: pl.type, level: 1, rot: 0, on: true, px: pl.x, pz: pl.z, yaw: pl.yaw }, pl.slot);
    if (pl.type === 'storage') item.stock = 20;
    this.placement = null; this._disposeGhost();
    this.refreshRoomDerived(); this.syncCast(room);
    this.stats.furnitureBuilt++; sound.play('upgrade'); this.notify(`Built ${FURNITURE[pl.type].name}.`, 'good');
    this.onPlayerAction('build'); this.addNoise(p.x, p.z, 5, 'player', 'door'); this.saveBunker();
  }
  cancelPlacement(silent = false) {
    const pl = this.placement; if (!pl) return;
    if (pl.item && pl.item.mesh) pl.item.mesh.visible = true;
    this.placement = null; this._disposeGhost();
    if (!silent) this.notify('Placement cancelled.', 'info', 1200);
  }
  _disposeGhost() {
    if (this.ghost) {
      this.scene?.remove(this.ghost);
      this.ghost.traverse(o => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) if (m && m._cloned && m.dispose) m.dispose(); } });
    }
    this.ghost = null; this.ghostMats = [];
  }

  placeFurniture(type, slot) {
    const room = this.playerRoom; if (!room || !FURNITURE[type]) return { ok: false, msg: 'Unknown furniture.' };
    const gate = this.buildGate(type); if (gate) return { ok: false, msg: gate };
    if (slot == null) slot = room.slotItems.findIndex(x => !x);
    if (slot < 0 || slot >= room.slotItems.length || room.slotItems[slot]) return { ok: false, msg: 'No free slot.' };
    const cost = this.getBuildCost(type);
    if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
    this.pay(cost);
    const item = this.world.addFurniture(room, { type, level: 1, rot: 0, on: true }, slot);
    if (!item) return { ok: false, msg: 'No free slot.' };
    if (type === 'storage') item.stock = 20;
    this.refreshRoomDerived(); this.syncCast(room);
    this.stats.furnitureBuilt++;
    sound.play('upgrade'); this.notify(`Built ${FURNITURE[type].name}.`, 'good');
    this.onPlayerAction('build');
    this.addNoise(this.player.x, this.player.z, 5, 'player', 'door'); this.saveBunker();
    return { ok: true, item };
  }
  upgradeFurniture(item) {
    const room = this.playerRoom; if (!room || !item) return { ok: false, msg: 'No item.' };
    const cost = this.getUpgradeCost(item); if (!cost) return { ok: false, msg: 'Cannot upgrade this item.' };
    if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
    this.pay(cost);
    item.level++;
    this.world.refreshFurnitureMesh(room, item); this.refreshRoomDerived(); this.syncCast(room);
    this.stats.upgrades++; sound.play('upgrade'); this.notify(`${FURNITURE[item.type].name} → ${furnitureTierName(item.type, item.level)}.`, 'good');
    this.onPlayerAction('upgrade'); this.saveBunker();
    return { ok: true, level: item.level };
  }
  rotateFurniture(item) { if (!this.playerRoom) return; this.world.rotateFurniture(this.playerRoom, item); sound.play('ui'); }
  moveFurniture(item, newSlot) {
    const room = this.playerRoom; if (!room || newSlot < 0 || newSlot >= room.slotItems.length || newSlot === item.slot) return { ok: false, msg: 'Invalid slot.' };
    if (room.slotItems[newSlot]) return { ok: false, msg: 'Slot is not empty.' };
    const data = { id: item.id, type: item.type, level: item.level, rot: item.rot, on: item.on, sabotaged: item.sabotaged, stock: item.stock, genProgress: item.genProgress, cooldownUntil: item.cooldownUntil };
    this.world.removeFurniture(room, item.slot, false);
    const moved = this.world.addFurniture(room, data, newSlot);
    this.refreshRoomDerived(); this.syncCast(room); sound.play('door', { volume: 0.4 });
    return { ok: true, item: moved };
  }
  dismantleFurniture(item) {
    const room = this.playerRoom; if (!room || !item) return { ok: false };
    const def = FURNITURE[item.type];
    const refundPct = 0.5 + Math.max(0, this.skillFx.refund || 0);
    const base = furnitureValue(item);
    const gash = Math.round(base * refundPct * 0.65); const gold = Math.round(base * refundPct * 0.2 * 0.5); const electric = Math.round(base * refundPct * 0.15 * 0.5);
    // refund part of the materials spent on the build and every upgrade level
    const matsBack = {}; const addC = (c) => { for (const [k, v] of Object.entries(c?.mats || {})) matsBack[k] = (matsBack[k] || 0) + v; };
    addC(def.cost); for (let lv = 1; lv < item.level; lv++) addC(furnitureUpgradeCost(item.type, lv));
    const mats = {}; for (const [k, v] of Object.entries(matsBack)) { const n = Math.floor(v * refundPct * 0.5); if (n > 0) mats[k] = n; }
    this.world.removeFurniture(room, item.slot, true);
    this.player.resources.gash += gash; this.player.resources.gold += gold; this.player.resources.electric += electric;
    addMaterials(this.player, mats);
    this.refreshRoomDerived(); sound.play('door', { volume: 0.4 }); this.saveBunker();
    const mt = matText(mats);
    this.notify(`Dismantled ${def.name}: +${gash} GASH${gold ? `, +${gold} GOLD` : ''}${electric ? `, +${electric} ELECTRIC` : ''}${mt ? `, +${mt}` : ''}`, 'info');
    return { ok: true };
  }
  upgradeDoor() {
    const room = this.playerRoom, door = room?.door; if (!door) return { ok: false, msg: 'No door.' };
    const gate = this.doorFortifyGate(); if (gate) return { ok: false, msg: gate };
    const cost = this.getDoorUpgradeCost();
    if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
    this.pay(cost);
    door.level++; door.broken = false; door.hp = 1e9;
    this.refreshRoomDerived(); this.world.updateDoorVisual(door);
    this.stats.upgrades++; sound.play('upgrade'); this.notify(`Door upgraded: ${getDoorTier(door.level).name}.`, 'good');
    this.onPlayerAction('upgrade'); this.saveBunker();
    return { ok: true, level: door.level };
  }
  repairDoor() {
    const room = this.playerRoom, door = room?.door, p = this.player; if (!door || !p) return { ok: false, msg: 'No door.' };
    if (door.broken) return { ok: false, msg: 'The door is destroyed — upgrade or rebuild it.' };
    const missing = Math.max(0, door.maxHp - door.hp); if (missing < 1) return { ok: false, msg: 'Door is at full health.' };
    const tier = getDoorTier(door.level); const frac = missing / Math.max(1, door.maxHp);
    const cost = discountCostFull(scaleCost({ gash: 4 + (tier.cost?.gash || 10) * 0.25, gold: (tier.cost?.gold || 0) * 0.15, electric: (tier.cost?.electric || 0) * 0.12, mats: { scrap: 1, ...(tier.cost?.mats || {}) } }, Math.max(0.1, frac)), this.fortifyDiscount());
    for (const k of Object.keys(cost.mats || {})) cost.mats[k] = Math.max(1, Math.ceil(cost.mats[k] * 0.6));
    if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
    this.pay(cost); door.hp = door.maxHp; this.world.updateDoorVisual(door);
    this.stats.doorsRepaired++; sound.play('door', { volume: 0.5 }); this.notify(`${tier.name} repaired to full.`, 'good');
    return { ok: true };
  }
  // ---- WALL FORTIFICATION ----
  upgradeWall(side) {
    const room = this.playerRoom, p = this.player; if (!room?.wallSides?.[side] || !p) return { ok: false, msg: 'Invalid wall.' };
    const info = this.getWallInfo(side);
    if (info.gate) return { ok: false, msg: info.gate };
    if (!this.canPay(info.cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(info.cost)}.` };
    this.pay(info.cost);
    this.world.setWallTier(room, side, info.sec.tier + 1, null);
    this.stats.wallUpgrades++; this.stats.upgrades++; sound.play('upgrade');
    this.notify(`${WALL_SIDE_NAMES[side]} upgraded: ${info.next.name} (${info.next.hp} HP).`, 'good');
    this.playerAnim('build', 1.1); this.onPlayerAction('upgrade'); this.saveBunker();
    this.addNoise(p.x, p.z, 7, 'player', 'build');
    return { ok: true, tier: info.next };
  }
  repairWall(side) {
    const room = this.playerRoom, p = this.player; if (!room?.wallSides?.[side] || !p) return { ok: false, msg: 'Invalid wall.' };
    const sec = room.wallSides[side];
    if (sec.breached) return { ok: false, msg: 'Wall is breached — upgrade it to rebuild.' };
    const missing = Math.max(0, sec.maxHp - sec.hp); if (missing < 1) return { ok: false, msg: 'Wall is at full health.' };
    const tier = getWallTier(sec.tier); const frac = missing / Math.max(1, sec.maxHp);
    const baseC = tier.cost || { gash: 18, gold: 4, mats: { scrap: 4 } };
    const cost = discountCostFull(scaleCost({ gash: 6 + (baseC.gash || 0) * 0.3, gold: (baseC.gold || 0) * 0.2, electric: (baseC.electric || 0) * 0.15, mats: { ...(baseC.mats || { scrap: 2 }) } }, Math.max(0.12, frac)), this.fortifyDiscount());
    for (const k of Object.keys(cost.mats || {})) cost.mats[k] = Math.max(1, Math.ceil(cost.mats[k] * 0.6));
    if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
    this.pay(cost); sec.hp = sec.maxHp; sec.breached = false; this.world.refreshWallSide(room, side);
    sound.play('door', { volume: 0.5 }); this.notify(`${WALL_SIDE_NAMES[side]} repaired.`, 'good');
    this.stats.wallsFortified++; return { ok: true };
  }
  /** Apply damage to a room wall section from bullets, melee or explosions. */
  damageWall(wi, amount, kind = 'bullet') {
    if (!wi?.sec || !wi.room) return 0;
    const sec = wi.sec; const tier = wi.tier || getWallTier(sec.tier);
    const dmg = structureDamage(tier, amount, kind);
    if (dmg <= 0) return 0;
    sec.hp = Math.max(0, sec.hp - dmg);
    if (sec.hp <= 0 && !sec.breached) {
      sec.breached = true;
      if (wi.room.ownerId === 'player') { this.emitFeed(`${WALL_SIDE_NAMES[wi.side]} breached!`, 'warn'); this.notify(`${WALL_SIDE_NAMES[wi.side]} breached — upgrade it to rebuild.`, 'warn'); }
    }
    this.world.refreshWallSide(wi.room, wi.side);
    return dmg;
  }
  playerAnim(kind, secs = 0.8) {
    if (this.player?.ch?.userData !== undefined) { this.player.animAction = kind; this.player.animActionUntil = this.time + secs; }
    this.hud?.setProgress && this.hud.setProgress(kind === 'build' ? 'Fortifying…' : 'Working…', secs);
  }
  syncCast(room) {
    if (this.quality !== 'high' || !room) return;
    for (const it of room.furniture) if (it.mesh) it.mesh.traverse(o => { if (o.isMesh) o.castShadow = true; });
    for (const c of room.containers) c.mesh.traverse(o => { if (o.isMesh) o.castShadow = true; });
  }

  // ============================================================ ACTIONS & POINTS
  notify(text, type = 'info') { this.hud?.toast(text, type); }
  emitFeed(text, type = 'info') {
    this.feed.push({ text, type, time: this.time });
    if (this.feed.length > 7) this.feed.shift();
  }
  awardSkill(n, reason) {
    if (!n) return;
    this.profile.skills.points += n;
    saveProfile(this.profile);
    this.hud?.toast(`+${n} skill point${n > 1 ? 's' : ''} — ${reason}`, 'skill');
    sound.play('ui', { volume: 0.8 });
  }
  onPlayerAction(type) {
    const a = this.pointAwards;
    if (type === 'craft') { this.stats.itemsCrafted++; if ((a.craft || 0) < 4) { a.craft = (a.craft || 0) + 1; this.awardSkill(1, 'Crafted equipment'); } }
    else if (type === 'build') { if ((a.build || 0) < 3) { a.build = (a.build || 0) + 1; this.awardSkill(1, 'Built room furniture'); } }
    else if (type === 'upgrade') { if ((a.upgrade || 0) < 4) { a.upgrade = (a.upgrade || 0) + 1; this.awardSkill(1, 'Upgraded your base'); } }
    else if (type === 'raid') { if ((a.raid || 0) < 5) { a.raid = (a.raid || 0) + 1; this.awardSkill(1, 'Raided a survivor\'s room'); } }
  }
  addNoise(x, z, radius, sourceId, type = 'step') {
    if (radius <= 0.1) return;
    const ev = { id: this.noiseCounter++, x, z, radius, sourceId: sourceId?.id || sourceId || 'world', type, time: this.time };
    this.noises.push(ev);
    if (this.noises.length > 60) this.noises.shift();
  }
  nextOutingDelay(npc) {
    const base = [13, 10.5, 7.2, 5.0][this.phase - 1] ?? 7;
    return Math.max(2.0, base * (1.2 - npc.aggression * 0.45) / this.difficulty.raidFreq + rand(0, 2.4));
  }
  npcDoorDamageMult() { return this.difficulty.id === 'recruit' ? 0.8 : this.difficulty.id === 'nightmare' ? 1.22 : 1.0; }
  aliveCount() { return this.getActors().length; }
  getActors() { const a = []; if (this.player && this.player.alive) a.push(this.player); for (const n of this.npcs) if (n.alive) a.push(n); return a; }
  getActor(id) { if (id === 'player') return this.player; return this.npcs.find(n => n.id === id) || null; }
  getRoomOfActor(actor) { if (!actor) return null; if (actor.id === 'player') return this.playerRoom; return this.world.rooms[actor.roomId] || null; }

  // ============================================================ UPDATE LOOP
  update(dt) {
    if (this.state === 'idle' || this.state === 'ended' || !this.scene) return;
    const step = Math.min(0.05, dt);
    const times = this.state === 'spectating' ? Math.max(1, Math.round(this.timeScale)) : 1;
    for (let i = 0; i < times; i++) this.simulate(step);
    this.input.endFrame();
  }

  simulate(dt) {
    if (this.state === 'ended') return;
    this.time += dt; this.stats.timeSurvived = this.time;
    this.updatePhase();
    if (this.state === 'playing') {
      if (this.player.downed && this.placement) this.cancelPlacement(true);
      if (this.placement) {
        // build / move mode: player stays planted and aims the ghost with the camera
        const p = this.player; p.moving = false; p.aiming = false; p.sprinting = false; p.animSpeed = 0; p.interact = null;
        p.faceYaw = dampAngle(p.faceYaw, Math.atan2(-(this.placement.x - p.x), -(this.placement.z - p.z)), 8, dt);
        p.updateAnim(dt, {});
        this.updateFlashlight(); this.updateCamera(dt); this.updatePlacement(dt);
      } else {
        this.player.update(dt);
        this.updateRestIncome(dt);
        this.updateFlashlight();
        this.updateCamera(dt);
        this.updateInteractions();
        if (this.input.interactPressed) this.interact();
      }
    } else {
      this.updateSpectatorCamera(dt);
      if (this.player) this.player.interact = null;
      // animate the fallen player
      if (this.player?.ch) { this.player.ch.root.position.set(this.player.x, 0, this.player.z); animateCharacter(this.player.ch, dt, { stance: 'stand', speed: 0 }); }
    }
    for (const n of this.npcs) n.update(dt);
    this.world.update(dt, this.time, this.getFocusActor(), this.npcs, this.player?.roomId);
    this.updateProduction(dt);
    this.updateComputer(dt);
    this.updateAutoDefenses(dt);
    this.updateStaff(dt);
    this.updateExpansions();
    this.updateHallTraps(dt);
    this.updateIntel(dt);
    this.updateRoomEntry();
    this.updateFx(dt);
    this.updateDetection(dt);
    this.checkEnd();
    this._runSaveAcc = (this._runSaveAcc || 0) + dt;
    if (this._runSaveAcc >= 5) { this._runSaveAcc = 0; if (this.state === 'playing' && this.player?.alive) this.saveRunNow(); }
  }

  updatePhase() {
    const thresholds = this.matchOpts.speed === 'rapid' ? [0, 55, 120, 190] : [0, 120, 240, 360];
    let target = 1; for (let i = 1; i < 4; i++) if (this.time >= thresholds[i]) target = i + 1;
    if (target > this.phase) {
      this.phase = target; const def = PHASE_DEFS[this.phase - 1];
      this.emitFeed(`PHASE ${this.phase}: ${def.name.toUpperCase()} — ${def.desc}`, 'phase');
      this.notify(def.desc, 'phase'); sound.play('alarm', { volume: 0.6 });
      this.awardSkill(1, `Survived to Phase ${this.phase}`);
      for (const npc of this.npcs) {
        if (!npc.alive) continue;
        npc.nextOutingAt = Math.min(npc.nextOutingAt, this.time + rand(1.0, 4.0) / this.difficulty.raidFreq);
        npc.thinkAt = Math.min(npc.thinkAt, this.time + 0.5 + rand(0, 1.5));
      }
      if (this.phase >= 4 && this.matchOpts.bloodHunt) {
        this.scanUntil = Math.max(this.scanUntil, this.time + 10);
        this.emitFeed('BLOOD HUNT: every survivor is exposed. The building wants blood.', 'phase');
        this.notify('BLOOD HUNT — all survivors are revealed on your radar.', 'warn');
      }
    }
    if (this.phase >= 4 && this.matchOpts.bloodHunt && this.time >= this.nextHuntPulseAt) {
      this.nextHuntPulseAt = this.time + 28; this.scanUntil = Math.max(this.scanUntil, this.time + 8);
      this.emitFeed('The building groans. Their locations are exposed.', 'phase');
    }
    if (this.allianceActive && this.aliveCount() <= 3) {
      this.allianceActive = false;
      const pair = this.npcs.filter(n => n.allyId);
      if (pair.length >= 2) {
        this.emitFeed(`The pact is broken. ${pair[0].name} and ${pair[pair.length - 1].name} turn on each other.`, 'warn');
        this.notify('The fragile alliance has collapsed. Watch your back.', 'warn');
        for (const n of pair) { n.allyId = null; n.alerted = true; n.nextOutingAt = Math.min(n.nextOutingAt, this.time + 1); n.thinkAt = Math.min(n.thinkAt, this.time + 0.6); }
      }
    }
  }

  addShake(amt) { if (amt > 0) this.cameraShake = Math.max(this.cameraShake || 0, amt); }

  getFocusActor() {
    if (this.state === 'spectating') { const t = this.npcs.find(n => n.id === this.spectateId && n.alive); if (t) return t; const a = this.npcs.find(n => n.alive); return a || this.player; }
    return this.player;
  }

  // ============================================================ CAMERA
  updateCamera(dt) {
    const p = this.player, cam = this.camera, w = this.world; if (!p || !cam) return;
    const aiming = p.aiming && p.alive; const stats = p.getActiveStats(); const scope = aiming && stats.scopeZoom > 1;
    // Portrait screens are tall and narrow: widen the view so the player can see sideways.
    const portrait = (cam.aspect || 1.6) < 0.82;
    const targetFov = aiming ? (scope ? (portrait ? 46 : 42) : (portrait ? 60 : 54)) : (portrait ? 80 : 68);
    cam.fov = lerp(cam.fov, targetFov, 1 - Math.exp(-11 * dt)); cam.updateProjectionMatrix();
    const yaw = p.yaw, pitch = clamp(p.pitch, -0.85, 0.85);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const fwd = { x: -Math.sin(yaw) * cp, y: sp, z: -Math.cos(yaw) * cp };
    const fhX = -Math.sin(yaw), fhZ = -Math.cos(yaw), rX = Math.cos(yaw), rZ = -Math.sin(yaw);
    const baseX = p.x, baseY = (p.downed ? 0.5 : 1.45) + p.yOffset, baseZ = p.z;
    const dist = p.downed ? 3.0 : aiming ? (scope ? 1.55 : 2.15) : (p.sprinting ? 4.35 : 3.95);
    const shoulder = p.downed ? 0.26 : aiming ? 0.62 : 0.44; const height = p.downed ? 0.16 : aiming ? 0.5 : 1.12;
    const sh = shoulder + (p.lean || 0) * 0.5;
    let dx = baseX - fhX * dist + rX * sh, dy = baseY + height + pitch * 0.75, dz = baseZ - fhZ * dist + rZ * sh;
    const reg0 = w.regionAt(baseX, baseZ); let frac = 1;
    for (let i = 1; i <= 16; i++) { const t = i / 16; if (w.regionAt(baseX + (dx - baseX) * t, baseZ + (dz - baseZ) * t) !== reg0) { frac = (i - 1) / 16; break; } }
    if (frac < 1) { frac = Math.max(0.18, frac); dx = baseX + (dx - baseX) * frac; dz = baseZ + (dz - baseZ) * frac; dy = Math.max(p.downed ? 0.3 : 1.0, dy - (1 - frac) * 0.3); }
    dy = clamp(dy, p.downed ? 0.28 : 0.55, 2.82);
    if (!this._camInit || dt > 0.1) { cam.position.set(dx, dy, dz); this._camInit = true; }
    else cam.position.lerp(new THREE.Vector3(dx, dy, dz), 1 - Math.exp(-(aiming ? 22 : 16) * dt));
    // keep smoothed camera inside the same open region
    if (w.regionAt(cam.position.x, cam.position.z) !== reg0) {
      for (let f = 0.85; f >= 0.15; f -= 0.15) { const tx = baseX + (cam.position.x - baseX) * f, tz = baseZ + (cam.position.z - baseZ) * f; if (w.regionAt(tx, tz) === reg0) { cam.position.x = tx; cam.position.z = tz; break; } }
    }
    // shake
    const shake = this.cameraShake || 0; const shX = (Math.random() - 0.5) * shake * 0.035, shY = (Math.random() - 0.5) * shake * 0.035;
    this.cameraShake = Math.max(0, shake - dt * 5.5);
    cam.lookAt(cam.position.x + fwd.x * 10 + shX, cam.position.y + fwd.y * 10 + shY, cam.position.z + fwd.z * 10);
    // aim point: centre of screen
    const camDir = new THREE.Vector3(fwd.x + shX * 0.04, fwd.y + shY * 0.04, fwd.z).normalize();
    const wRay = w.raycastWorld(cam.position.x, cam.position.y, cam.position.z, camDir, 90);
    const aRay = this.raycastActors(cam.position, camDir, wRay.t, 'player');
    if (aRay) this.aimPoint.copy(aRay.point);
    else {
      const tAim = wRay.t < 1.2 ? 25 : Math.min(wRay.t, 80);
      this.aimPoint.copy(cam.position).addScaledVector(camDir, tAim);
    }
  }

  updateSpectatorCamera(dt) {
    const cam = this.camera; if (!cam) return;
    let t = this.npcs.find(n => n.id === this.spectateId && n.alive);
    if (!t) { this.spectateNext(true); t = this.npcs.find(n => n.id === this.spectateId && n.alive); }
    if (!t) { cam.position.set(this.player.x, 2.2, this.player.z + 4); cam.lookAt(this.player.x, 1.2, this.player.z); return; }
    cam.fov = lerp(cam.fov, 62, 1 - Math.exp(-4 * dt)); cam.updateProjectionMatrix();
    const ang = this.time * 0.22 + 0.7;
    let dx = t.x + Math.cos(ang) * 4.3, dz = t.z + Math.sin(ang) * 4.3, dy = 2.5;
    const reg0 = this.world.regionAt(t.x, t.z); let frac = 1;
    for (let i = 1; i <= 18; i++) { const tt = i / 18; if (this.world.regionAt(t.x + (dx - t.x) * tt, t.z + (dz - t.z) * tt) !== reg0) { frac = (i - 1) / 18; break; } }
    if (frac < 1) { frac = Math.max(0.18, frac); dx = t.x + (dx - t.x) * frac; dz = t.z + (dz - t.z) * frac; dy = Math.max(1.7, dy - (1 - frac) * 0.7); }
    dy = clamp(dy, 0.9, 2.8);
    if (!this._specInit) { cam.position.set(dx, dy, dz); this._specInit = true; } else cam.position.lerp(new THREE.Vector3(dx, dy, dz), 1 - Math.exp(-5 * dt));
    cam.lookAt(t.x, 1.25, t.z);
  }
  updateFlashlight() {
    const sp = this.flashlight; if (!sp) return;
    const p = this.player; const on = p && p.flashlight && p.alive && this.state === 'playing';
    sp.visible = true; if (!on) { sp.intensity = 0; return; }
    const yaw = p.yaw, pitch = clamp(p.pitch, -0.8, 0.8), cp = Math.cos(pitch);
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp, rx = Math.cos(yaw), rz = -Math.sin(yaw);
    sp.position.set(p.x + rx * 0.22, 1.36 + p.yOffset, p.z + rz * 0.22);
    sp.target.position.set(sp.position.x + dx * 10, sp.position.y + dy * 10 - 0.3, sp.position.z + dz * 10);
    sp.target.updateMatrixWorld(); sp.intensity = this.quality === 'low' ? 65 : 85;
  }
  updateRoomEntry() {
    const p = this.player; if (!p || !p.alive) return;
    const room = this.world.roomAt(p.x, p.z);
    const id = room?.id ?? -1;
    if (id !== this._lastRoomId) {
      this._lastRoomId = id;
      if (room) {
        if (!room.enteredByPlayer) { room.enteredByPlayer = true; this.stats.roomsEntered++; }
        const owner = room.ownerId && room.ownerId !== 'player' ? this.npcs.find(n => n.id === room.ownerId) : null;
        this.hud?.roomBanner?.(room.name, room.kind === 'player' ? 'Your room' : room.kind === 'npc' ? `${owner?.name || 'Survivor'}'s room · door ${room.door.level}` : 'Neutral room');
      }
    }
  }

  // ============================================================ INTERACTION
  updateInteractions() {
    const p = this.player; p.interact = null;
    if (!p || !p.alive || this.state !== 'playing' || p.search || p.resting || p.downed || p.executing) return;
    const w = this.world, now = this.time;
    let best = null, bestScore = Infinity;
    const consider = (score, data) => { if (score < bestScore) { bestScore = score; best = data; } };
    // downed survivors within reach can be finished with an execution finisher
    for (const n of this.npcs) {
      if (!n.alive || !n.downed) continue;
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d > 2.0) continue;
      if (!w.hasLOS(p.x, p.z, n.x, n.z)) continue;
      consider(d - 0.35, { type: 'execute', npc: n, label: `Execute ${n.name}`, sub: 'Finisher — locks you in place briefly' });
    }
    // furniture in own room
    if (this.playerRoom && w.regionAt(p.x, p.z) === this.playerRoom.id) {
      for (const item of this.playerRoom.furniture) {
        if (!item || !FURNITURE[item.type]) continue;
        const s = w.furniturePos(this.playerRoom, item); const d = Math.hypot(s.x - p.x, s.z - p.z);
        if (d > 2.15) continue;
        const def = FURNITURE[item.type]; const pr = FURNITURE_PROD[item.type];
        const tierTag = furnitureTierName(item.type, item.level);
        let sub = def.activeDesc;
        if (item.type === 'generator') {
          const stg = furnitureProdStats('generator', item.level);
          sub = item.sabotaged ? 'Sabotaged — USE to repair (22 GASH, 8 GOLD, 4 ELECTRIC)' : (item.on ? `ON · +${stg.rate.toFixed(2)} ELECTRIC/s · +${stg.bonusRate.toFixed(2)} SCRAP/s — USE to switch OFF` : 'OFF — USE to switch ON');
        } else if (pr) {
          const st = furnitureProdStats(item.type, item.level);
          const live = this.playerRoom.powered?.[item.id] || def.power <= 0;
          const stateText = autoCollects(item.type)
            ? `${item.on === false ? 'Switched OFF' : (live ? `AUTO-COLLECT · +${(st.rate * 60).toFixed(1)} ${prodKeyName(pr.key)}/min` : 'NO POWER — needs generator')}`
            : `${item.on === false ? 'Switched OFF' : (live ? `Stock ${Math.floor(item.stock || 0)}/${Math.round(st.cap)} · +${(st.rate * 60).toFixed(1)} ${prodKeyName(pr.key)}/min` : 'NO POWER — needs generator')}`;
          sub = `${stateText} · ${def.activeDesc}`;
        }
        consider(d, { type: 'furniture', item, room: this.playerRoom, label: `${def.action}: ${def.name} ${tierTag}${item.type === 'generator' ? ` · ${item.on ? 'ON' : 'OFF'}` : ''}`, sub });
      }
      // fortify wall sections by looking/standing near them
      const ws = w.wallSideAtPosition(this.playerRoom, p.x, p.z);
      if (ws && ws.dist < 1.5) {
        const sec = this.playerRoom.wallSides[ws.side]; const tier = getWallTier(sec.tier);
        const score = ws.dist + 0.45;
        if (score < bestScore) consider(score, { type: 'wall_fortify', side: ws.side, label: `Fortify ${WALL_SIDE_NAMES[ws.side]} — ${tier.name}`, sub: `${Math.ceil(sec.hp)}/${sec.maxHp} HP · ${tier.bulletproof ? 'Bulletproof' : 'Upgrade material'}` });
      }
    }
    // containers
    for (const c of w.containers) {
      if (c.opened) continue;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d > 2.0) continue;
      consider(d + 0.15, { type: 'container', c, label: `Search ${containerName(c.type)}`, sub: 'Hold position while searching' });
    }
    // corpse loot / hide
    for (const n of this.npcs) {
      if (n.alive || n.hidden) continue;
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d > 2.15) continue;
      if (!n.corpseLooted) consider(d + 0.1, { type: 'corpse_loot', npc: n, label: `Loot ${n.name}`, sub: 'Take their supplies' });
      else consider(d + 0.35, { type: 'corpse_hide', npc: n, label: `Conceal ${n.name}'s body`, sub: 'Remove the corpse from sight' });
    }
    // doors
    for (const door of w.doors) {
      const d = Math.hypot(door.mid.x - p.x, door.mid.z - p.z);
      if (door.roomId === this.playerRoom?.id) {
        if (d > 2.35) continue;
        if (door.broken) continue;
        const dt = getDoorTier(door.level);
        consider(d - 0.1, { type: 'own_door', door, label: `${door.opened ? 'Close' : 'Open'} / Fortify Door — ${dt.name}`, sub: `${Math.ceil(door.hp)}/${door.maxHp} HP · ${dt.bulletproof ? 'Bulletproof' : dt.desc}` });
      } else if (door.ownerId != null && door.ownerId !== 'player' && !door.broken && !door.opened) {
        if (d > 2.45) continue;
        const room = w.rooms[door.roomId];
        consider(d, { type: 'door_breach', door, room, label: `Breach ${room?.name || 'room'} door — ${Math.ceil(door.hp)}/${door.maxHp} HP`, sub: 'Damage the door with your weapon (or shoot it)' });
      }
    }
    p.interact = best;
  }

  interact() {
    const p = this.player; if (!p || !p.alive || this.state !== 'playing' || p.search || p.downed || p.executing) return;
    if (p.resting) { this.wakeFromBed(); return; }
    const it = p.interact; if (!it) return;
    if (it.type === 'execute') { p.startExecution(it.npc); return; }
    if (it.type === 'own_door') {
      // interacting with the door opens its fortification / control panel
      this.ui?.open('room', { tab: 'fortify' });
      sound.play('ui');
    } else if (it.type === 'wall_fortify') {
      this.ui?.open('room', { tab: 'fortify', side: it.side });
      sound.play('ui');
    } else if (it.type === 'door_breach') {
      if (p.breachCooldown > 0) return;
      const door = it.door, wp = p.weapons[p.activeSlot], st = getWeaponStats(wp || FISTS, this.skillFx), fx = this.skillFx;
      const factor = st.melee ? 1 : 0.42;
      let dmg = Math.max(9, st.dmg * factor) * (1 + Math.max(0, fx.breachMult || 0) + Math.max(0, fx.meleeMult || 0) * 0.5);
      p.breachCooldown = 0.38; p.faceYaw = p.yaw; p.lastCombatTime = this.time;
      if (st.melee) { p.attackT = 0; p.attackDur = 0.34; p.pendingMelee = false; }
      p.stamina = Math.max(0, p.stamina - 4 * (1 - Math.max(0, fx.staminaCost || 0)));
      this.damageDoor(door, dmg, this.player, { melee: true });
      sound.play('door_hit', { volume: 0.8 }); this.addShake(0.18);
      this.addNoise(p.x, p.z, 13, 'player', 'breach');
    } else if (it.type === 'container') {
      p.startSearch(it.c);
    } else if (it.type === 'corpse_loot') {
      const n = it.npc; n.corpseLooted = true;
      const res = rollCorpseLoot(n); this.applyLoot(res, `Looted ${n.name}`);
      this.emitFeed(`You looted ${n.name}'s body.`, 'info'); sound.play('pickup');
    } else if (it.type === 'corpse_hide') {
      it.npc.hidden = true; this.world.scene.remove(it.npc.ch.root);
      this.notify(`Concealed ${it.npc.name}'s body.`, 'info'); this.addNoise(p.x, p.z, 3, 'player', 'step');
    } else if (it.type === 'furniture') {
      this.useFurniture(it.room, it.item);
    }
  }

  useFurniture(room, item) {
    const p = this.player, fx = this.skillFx, buffs = this.ownBuffs || {}, now = this.time, def = FURNITURE[item.type];
    if (!room || room.id !== this.playerRoom?.id) return;
    const powered = this.playerRoom.powered || {};
    if (item.type === 'recruitment_desk') { this.ui?.open('room', { tab: 'staff', itemId: item.id }); sound.play('ui'); return; }
    if (item.type === 'generator') {
      if (item.sabotaged) {
        const cost = { gash: 22, gold: 8, electric: 4 };
        if (!canAfford(p.resources, cost)) { this.notify('Generator was sabotaged. Repair cost: 22 GASH, 8 GOLD, 4 ELECTRIC.', 'warn'); sound.play('deny'); return; }
        payCost(p.resources, cost); item.sabotaged = false; item.on = true; this.refreshRoomDerived(); sound.play('upgrade'); this.notify('Generator repaired and running.', 'good'); return;
      }
      item.on = !item.on; this.refreshRoomDerived(); sound.play('ui');
      const gout = furnitureStats('generator', item.level);
      this.notify(item.on ? `Generator ON — adds +${(gout.genRate || 0).toFixed(2)} ELECTRIC/s and +${((gout.genRate || 0) * 0.5).toFixed(2)} SCRAP/s.` : 'Generator switched OFF — power and output stopped.', item.on ? 'good' : 'warn');
      this.saveBunker();
      return;
    }
    if (item.type === 'turret') { item.on = !item.on; this.refreshRoomDerived(); sound.play('ui'); const on = item.on && powered[item.id]; this.notify(item.on ? (on ? 'Sentry Turret armed.' : 'Sentry Turret armed — but it needs 2 power.') : 'Sentry Turret disarmed.', on || !item.on ? 'good' : 'warn'); return; }
    if (item.type === 'trap') { item.on = !item.on; this.refreshRoomDerived(); sound.play('trap', { volume: 0.4 }); this.notify(item.on ? 'Bear Trap armed.' : 'Bear Trap disarmed.', 'info'); return; }
    if (item.type === 'bed') {
      if (p.resting) { this.wakeFromBed(); return; }
      const rate = furnitureStats('bed', item.level).sleepCash || 9; const heal = buffs.restHeal || 22;
      p.startRest(0, heal, rate); this.stats.rests = (this.stats.rests || 0) + 1;
      this.notify(`Lying in bed: +$${rate} CASH/s. Press USE again to get up.`, 'info'); sound.play('heal', { volume: 0.35 });
      return;
    }
    if (item.type === 'computer') {
      if (!powered[item.id]) { this.notify('Ops Computer needs 2 power. Buy and run a generator first.', 'warn'); sound.play('deny'); return; }
      this.ui?.open('computer', { itemId: item.id });
      return;
    }
    // producers: currency producers only switch on/off; other producers collect accumulated stock
    const prod = FURNITURE_PROD[item.type];
    if (prod && item.type !== 'generator' && item.type !== 'research_lab') {
      if (autoCollects(item.type)) { this.toggleFurniture(item); return; }
      const st = furnitureProdStats(item.type, item.level);
      if (item.on === false && (item.stock || 0) < 1) { this.toggleFurniture(item); return; }
      if ((item.stock || 0) < 1) { this.notify(`${def.name}: nothing to collect yet (${st.cap} cap). It is still producing.`, 'info'); sound.play('deny'); return; }
      this.collectProducer(item); return;
    }
    if (def.bench) { this.ui?.open('room', { tab: item.type, itemId: item.id }); return; }
    if (item.type === 'storage') {
      const stock = item.stock || 0; const cap = buffs.stockCap || 60;
      if (stock < 4) { this.notify(`Storage Locker collects supplies automatically (${Math.floor(stock)}/${cap} supplies).`, 'info'); return; }
      const gash = Math.round(stock * 0.62), gold = Math.round(stock * 0.24), electric = Math.round(stock * 0.14);
      p.resources.gash += gash; p.resources.gold += gold; p.resources.electric += electric; item.stock = 0;
      this.stats.resourcesGathered += gash + gold + electric;
      this.notify(`Collected supplies: +${gash} GASH, +${gold} GOLD, +${electric} ELECTRIC`, 'loot'); sound.play('pickup');
      return;
    }
    if (item.type === 'med_station') {
      if (!powered[item.id]) { this.notify('Medical Station needs 1 power. Check your generator.', 'warn'); sound.play('deny'); return; }
      const left = (item.cooldownUntil || 0) - now; if (left > 0) { this.notify(`Medical Station recharging (${Math.ceil(left)} s).`, 'info'); sound.play('deny'); return; }
      if (p.health >= p.maxHealth - 0.5) { this.notify('No wounds to treat.', 'info'); return; }
      const healed = p.heal(buffs.treatHp || 30, 'treat'); item.cooldownUntil = now + (buffs.treatCooldown || 40);
      this.notify(`Treated wounds: +${Math.round(healed)} HP`, 'good'); sound.play('heal'); this.addNoise(p.x, p.z, 3, 'player', 'step');
      return;
    }
    if (item.type === 'security') {
      if (!powered[item.id]) { this.notify('Security Console needs 1 power. Check your generator.', 'warn'); sound.play('deny'); return; }
      const left = (item.cooldownUntil || 0) - now; if (left > 0) { this.notify(`Sensor scan recharging (${Math.ceil(left)} s).`, 'info'); sound.play('deny'); return; }
      const dur = buffs.scanTime || 10; item.cooldownUntil = now + (buffs.scanCooldown || 35); this.scanUntil = Math.max(this.scanUntil, now + dur);
      this.notify(`Sensor scan complete: every survivor revealed for ${dur} s.`, 'good'); sound.play('alarm', { volume: 0.35 });
      return;
    }
    if (item.type === 'barricade') {
      const door = room.door; const left = (item.cooldownUntil || 0) - now; if (left > 0) { this.notify(`Barricade repair ready in ${Math.ceil(left)} s.`, 'info'); sound.play('deny'); return; }
      if (door.broken) { this.notify('The door is destroyed. Barricades cannot repair it.', 'warn'); return; }
      if (door.hp >= door.maxHp - 0.5) { this.notify('Door is already at full strength.', 'info'); return; }
      const amt = Math.round((buffs.repairHp || 20) * (1 + Math.max(0, fx.repairBoost || 0)));
      door.hp = Math.min(door.maxHp, door.hp + amt); item.cooldownUntil = now + (buffs.repairCooldown || 20); this.stats.doorsRepaired++;
      this.notify(`Door patched: +${amt} HP (${Math.ceil(door.hp)}/${door.maxHp})`, 'good'); sound.play('door'); this.addNoise(p.x, p.z, 5, 'player', 'door');
      this.onPlayerAction('repair');
      return;
    }
    if (item.type === 'stove') {
      const left = (item.cooldownUntil || 0) - now; if (left > 0) { this.notify(`Stove is still hot (${Math.ceil(left)} s).`, 'info'); sound.play('deny'); return; }
      const healed = p.heal(buffs.mealHeal || 15, 'meal'); p.fedUntil = now + (buffs.fedTime || 45); item.cooldownUntil = now + 38;
      this.notify(`Hot meal: +${Math.round(healed)} HP · Well Fed for ${buffs.fedTime || 45} s`, 'good'); sound.play('heal');
      return;
    }
    if (item.type === 'armor_stand') {
      const left = (item.cooldownUntil || 0) - now; if (left > 0) { this.notify(`Armor plates recharging (${Math.ceil(left)} s).`, 'info'); sound.play('deny'); return; }
      if (p.armor >= p.maxArmor - 0.5) { this.notify('Armor is already full.', 'info'); return; }
      const before = p.armor; p.armor = Math.min(p.maxArmor, p.armor + (buffs.donArmor || 20)); item.cooldownUntil = now + (buffs.donCooldown || 50);
      this.notify(`Armor equipped: +${Math.round(p.armor - before)} (${Math.round(p.armor)}/${p.maxArmor})`, 'good'); sound.play('craft');
      return;
    }
  }

  wakeFromBed() {
    const p = this.player; if (!p || !p.resting) return;
    const earned = Math.floor(p.restEarned || 0);
    p.cancelRest(); p.interact = null;
    sound.play('ui'); this.hud?.resourceFlash?.();
    this.notify(earned > 0 ? `Got up from bed. Earned $${earned} CASH.` : 'Got up from bed.', 'good');
  }
  /** Lying in bed pays CASH every second until the player gets up or takes damage. */
  updateRestIncome(dt) {
    const p = this.player; if (!p || !p.alive || !p.resting) return;
    const rate = p.restCash || 0; if (rate <= 0) return;
    p.restAccum = (p.restAccum || 0) + rate * dt;
    const whole = Math.floor(p.restAccum);
    if (whole >= 1) {
      p.restAccum -= whole; p.restEarned = (p.restEarned || 0) + whole;
      p.resources.cash = (p.resources.cash || 0) + whole;
      this.stats.cashEarned = (this.stats.cashEarned || 0) + whole;
    }
  }

  // ============================================================ TAPNET IDLE TERMINAL (OPS COMPUTER)
  ensureIdle() {
    const id = this.profile.idle;
    if (!id || typeof id !== 'object' || !id.stages || !id.tiers || typeof id.stages !== 'object' || typeof id.tiers !== 'object') {
      this.profile.idle = normalizeIdle(id);
    }
    return this.profile.idle;
  }
  poweredComputer() {
    if (!this.world) return null;
    for (const r of this.baseRooms('player')) {
      const powered = r.powered || {};
      for (const f of r.furniture) if (f.type === 'computer' && f.on !== false && !f.sabotaged && powered[f.id]) return f;
    }
    return null;
  }
  computerOnline() { return !!this.poweredComputer(); }
  idleRatesFor() {
    const comp = this.poweredComputer(); const lvl = comp?.level || 1;
    return idleRates(this.ensureIdle(), lvl, (this.ownBuffs || {}).idleBoost || 0);
  }
  tapComputer() {
    const p = this.player; if (!p || !p.alive) return { ok: false, msg: 'No survivor.' };
    if (!this.computerOnline()) return { ok: false, msg: 'Ops Computer needs 2 power from a running generator.' };
    const id = this.ensureIdle(); const gain = this.idleRatesFor().tap;
    for (const k of IDLE_CURRENCY_KEYS) p.resources[k] = (p.resources[k] || 0) + gain[k];
    id.taps = (id.taps || 0) + 1; id.earned = (id.earned || 0) + gain.gash + gain.gold + gain.electric + gain.cash;
    this.stats.resourcesGathered = (this.stats.resourcesGathered || 0) + gain.gash + gain.gold + gain.electric;
    this._idleSaveAt = (this._idleSaveAt || 0) + 1; if (this._idleSaveAt % 5 === 0) saveProfile(this.profile);
    return { ok: true, gain };
  }
  buyIdleUpgrade(kind, id) {
    const p = this.player; if (!p) return { ok: false, msg: 'No survivor.' };
    if (!IDLE_STAGES_BY_ID[id]) return { ok: false, msg: 'Unknown upgrade.' };
    if (!this.computerOnline()) return { ok: false, msg: 'Ops Computer needs 2 power from a running generator.' };
    const stage = IDLE_STAGES_BY_ID[id]; const data = this.ensureIdle();
    if (kind === 'stage') {
      if (!idleStageOpen(data, id)) { const prev = IDLE_STAGES[stage.index - 1]; return { ok: false, msg: `Unlock ${prev.name} first.` }; }
      const cost = idleStageCost(id, data.stages[id] || 0);
      if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
      this.pay(cost); data.stages[id] = (data.stages[id] || 0) + 1; saveProfile(this.profile); sound.play('upgrade', { volume: 0.5 });
      return { ok: true, kind, id, level: data.stages[id], name: stage.name };
    }
    if (kind === 'tier') {
      if ((data.stages[id] || 0) < 1) return { ok: false, msg: `Unlock ${stage.name} first.` };
      const tier = data.tiers[id] || 0;
      if (tier >= IDLE_MAX_TIER) return { ok: false, msg: `${stage.name} is at max tier.` };
      const cost = idleTierCost(id, tier);
      if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
      this.pay(cost); data.tiers[id] = tier + 1; saveProfile(this.profile); sound.play('upgrade', { volume: 0.5 });
      return { ok: true, kind, id, tier: data.tiers[id], name: stage.name };
    }
    return { ok: false, msg: 'Unknown upgrade.' };
  }
  updateComputer(dt) {
    if (!this.player || !this.player.alive) return;
    const comp = this.poweredComputer(); if (!comp) return;
    const id = this.ensureIdle(); const rates = this.idleRatesFor();
    this._idleFrac = this._idleFrac || {};
    for (const k of IDLE_CURRENCY_KEYS) {
      if (!(rates.idle[k] > 0)) { this._idleFrac[k] = 0; continue; }
      const add = rates.idle[k] * dt + (this._idleFrac[k] || 0);
      const whole = Math.floor(add);
      if (whole >= 1) {
        this.player.resources[k] = (this.player.resources[k] || 0) + whole; this._idleFrac[k] = add - whole;
        id.earned = (id.earned || 0) + whole;
        if (k !== 'cash') this.stats.resourcesGathered = (this.stats.resourcesGathered || 0) + whole;
      } else this._idleFrac[k] = add;
    }
  }

  startRestInterrupt() { /* reserved */ }

  // ============================================================ SEARCH & LOOT
  finishSearch(c) {
    if (!c) return;
    if (c.opened) { this.notify('Already picked clean.', 'info'); return; }
    const res = rollLoot(this, c, {});
    c.opened = true; c.openedBy = 'player'; c.looted = true; c.reservedBy = null;
    this.world.openContainer(c, true); sound.play('pickup');
    this.addNoise(this.player.x, this.player.z, 4, 'player', 'step');
    this.applyLoot(res, `Found: ${lootSummary(res)}`);
    const room = this.world.rooms[c.roomId]; if (room) room.discovered = true;
  }

  applyLoot(res, label) {
    const p = this.player, stats = this.stats;
    p.resources.gash += res.gash || 0; p.resources.gold += res.gold || 0; p.resources.electric += res.electric || 0;
    stats.resourcesGathered += (res.gash || 0) + (res.gold || 0) + (res.electric || 0);
    for (const [t, n] of Object.entries(res.ammo || {})) if (n) p.addAmmo(t, n);
    if (res.materials) addMaterials(p, res.materials);
    if (res.research) { p.research = (p.research || 0) + res.research; this.profile.research.points = p.research; }
    if (res.medkits) p.medkits += res.medkits;
    if (res.armor) p.armor = Math.min(p.maxArmor, (p.armor || 0) + res.armor);
    let weaponMsg = '';
    for (const w of res.weapons || []) {
      const slot = p.addWeapon(w); const def = WEAPONS[w.defId];
      weaponMsg += ` · ${RARITY[w.rarity].name} ${def.name} ${slot >= 0 ? `[slot ${slot + 1}]` : '[pack]'}`;
      if (w.rarity >= 3) this.emitFeed(`Found ${RARITY[w.rarity].name} ${def.name}${w.trait ? ` (${w.trait})` : ''}`, w.rarity >= 5 ? 'phase' : 'loot');
      // auto-equip if the player has no weapon in that slot and it is the first weapon
      if (!p.weapons[p.activeSlot] || p.weapons[p.activeSlot]._fists) p.switchSlot(slot >= 0 ? slot : p.activeSlot, true);
    }
    if (res.weapons?.length) p.refreshActiveMesh(true);
    this.hud?.toast((label || 'Loot') + weaponMsg, res.weapons?.length ? 'loot' : 'info', 3600);
    this.hud?.resourceFlash?.();
  }

  // ============================================================ FORTIFICATION / PRODUCTION / WORKSHOP ACTIONS
  toggleFurniture(item) {
    const room = this.playerRoom; if (!room || !item) return { ok: false };
    if (item.type === 'generator' && item.sabotaged) { return this.useFurniture(room, item); }
    item.on = item.on === false;
    this.refreshRoomDerived(); sound.play('ui', { volume: 0.5 });
    const def = FURNITURE[item.type];
    this.notify(`${def.name}: ${item.on ? 'ON' : 'OFF'}${item.on && def.power > 0 && !room.powered?.[item.id] ? ' (needs power)' : ''}`, item.on ? 'good' : 'info');
    this.saveBunker();
    return { ok: true, on: item.on };
  }
  toggleOwnDoor() {
    const room = this.playerRoom, door = room?.door; if (!door || door.broken) { this.notify('The door is destroyed.', 'warn'); return { ok: false }; }
    door.opened = !door.opened; sound.play('door');
    this.addNoise(this.player.x, this.player.z, door.opened ? 7 : 4, 'player', 'door');
    return { ok: true, opened: door.opened };
  }
  collectProducer(item) {
    const room = this.playerRoom, p = this.player; if (!room || !p) return { ok: false };
    const prod = FURNITURE_PROD[item.type]; if (!prod) return { ok: false };
    const def = FURNITURE[item.type]; const st = furnitureProdStats(item.type, item.level);
    if (def.power > 0 && item.type !== 'generator' && !room.powered?.[item.id]) { this.notify(`${def.name} has no power — start a generator.`, 'warn'); sound.play('deny'); return { ok: false }; }
    if (item.sabotaged) { this.notify(`${def.name} is sabotaged — repair it first.`, 'warn'); sound.play('deny'); return { ok: false }; }
    const raw = Math.floor((item.stock || 0) + 1e-6);
    if (raw < 1) { this.notify(`${def.name} has not produced anything yet.`, 'info'); sound.play('deny'); return { ok: false }; }
    let n = raw;
    const prodBonus = 1 + Math.max(0, this.ownBuffs.prodBonus || 0);
    if (prod.key === 'research') n = Math.max(1, Math.round(n * (1 + Math.max(0, this.ownBuffs.researchBonus || 0))));
    else n = Math.max(1, Math.round(n * prodBonus));
    item.stock = Math.max(0, (item.stock || 0) - raw); item.genProgress = item.genProgress || 0;
    const key = prod.key; let msg = '';
    const add = (k, q) => { if (q <= 0) return; if (k === 'research') { p.research = (p.research || 0) + q; this.profile.research.points = p.research; msg += `${msg ? ', ' : ''}+${q} RESEARCH`; }     else if (['gash', 'gold', 'electric', 'cash'].includes(k)) { p.resources[k] = (p.resources[k] || 0) + q; this.stats.resourcesGathered += q; msg += `${msg ? ', ' : ''}+${q} ${prodKeyName(k)}`; } else { p.materials[k] = (p.materials[k] || 0) + q; msg += `${msg ? ', ' : ''}+${q} ${prodKeyName(k)}`; } };
    add(key, n);
    if (prod.bonusKey) add(prod.bonusKey, Math.max(1, Math.round(n * (prod.bonusRate || 0.5))));
    sound.play('pickup'); this.notify(`Collected from ${def.name}: ${msg}`, 'loot');
    this.hud?.resourceFlash?.(); this.saveBunker();
    this.refreshRoomDerived();
    return { ok: true, amount: n, key };
  }
  /** Pay a currency producer's ready stock into the wallet as it fills. The fractional part stays in the machine. */
  autoCollectProducer(item) {
    const p = this.player, prod = FURNITURE_PROD[item.type]; if (!p || !prod) return;
    const raw = Math.floor((item.stock || 0) + 1e-6); if (raw < 1) return;
    item.stock = Math.max(0, (item.stock || 0) - raw);
    const n = Math.max(1, Math.round(raw * (1 + Math.max(0, this.ownBuffs.prodBonus || 0))));
    const credit = (k, q) => {
      if (q <= 0) return;
      if (['gash', 'gold', 'electric', 'cash'].includes(k)) {
        p.resources[k] = (p.resources[k] || 0) + q;
        if (k !== 'cash') this.stats.resourcesGathered = (this.stats.resourcesGathered || 0) + q;
      } else { p.materials[k] = (p.materials[k] || 0) + q; }
    };
    credit(prod.key, n);
    if (prod.bonusKey) credit(prod.bonusKey, Math.max(1, Math.round(n * (prod.bonusRate || 0.5))));
  }
  /** Convert a Storage Locker's supplies into currency once enough have gathered. */
  autoCollectStorage(item) {
    const p = this.player; if (!p || (item.stock || 0) < 4) return;
    const stock = item.stock || 0;
    const gash = Math.round(stock * 0.62), gold = Math.round(stock * 0.24), electric = Math.round(stock * 0.14);
    p.resources.gash += gash; p.resources.gold += gold; p.resources.electric += electric;
    this.stats.resourcesGathered += gash + gold + electric;
    item.stock = 0;
  }
  /** Give passively produced resources to the player or an NPC owner. */
  grantPassive(ownerId, gains) {
    const p = this.player;
    for (const k of Object.keys(gains)) {
      const n = gains[k]; if (!n) continue;
      if (ownerId === 'player') {
        if (!p) continue;
        if (['gash', 'gold', 'electric', 'cash'].includes(k)) { p.resources[k] = (p.resources[k] || 0) + n; if (k !== 'cash') this.stats.resourcesGathered = (this.stats.resourcesGathered || 0) + n; }
        else { p.materials[k] = (p.materials[k] || 0) + n; }
      } else {
        const owner = this.npcs.find(nc => nc.id === ownerId); if (!owner) continue;
        if (['gash', 'gold', 'electric', 'cash'].includes(k)) owner.resources[k] = (owner.resources[k] || 0) + n;
        else { owner.mats = owner.mats || {}; owner.mats[k] = (owner.mats[k] || 0) + n; }
      }
    }
  }
  /** Called every simulation step: all producers fill their stock while powered / switched on. Generators pay ELECTRIC + SCRAP every second instead. */
  updateProduction(dt) {
    if (!this.world) return;
    const rooms = this.world.rooms.filter(r => r && r.ownerId != null && (r.ownerId === 'player' || this.npcs.some(n => n.id === r.ownerId)));
    for (const room of rooms) {
      const isOwn = room.ownerId === 'player';
      const fx = isOwn ? this.ownBuffs : (room.buffs || {}); const powered = room.powered || {};
      for (const item of room.furniture) {
        if (item.type === 'generator') {
          if (item.on === false || item.sabotaged) continue;
          const stg = furnitureProdStats('generator', item.level);
          const gmult = 1 + (isOwn ? Math.max(0, fx.prodBonus || 0) : 0.25);
          const accKey = room.ownerId + ':' + item.id; const acc = this._genAcc || (this._genAcc = {});
          const a = acc[accKey] || (acc[accKey] = { e: 0, s: 0 });
          a.e += stg.rate * gmult * dt; a.s += stg.bonusRate * gmult * dt;
          const we = Math.floor(a.e), ws = Math.floor(a.s); a.e -= we; a.s -= ws;
          if (we > 0 || ws > 0) {
            this.grantPassive(room.ownerId, { electric: we, scrap: ws });
            if (we > 0) this.addNoise(room.cx, room.cy, 3 + item.level, room.ownerId, 'generator');
          }
          continue;
        }
        if (FURNITURE_PROD[item.type]) {
          const def = FURNITURE[item.type]; const st = furnitureProdStats(item.type, item.level);
          const ok = item.on !== false && !item.sabotaged && (def.power <= 0 || item.type === 'generator' || powered[item.id]);
          if (!ok) continue;
          const mult = 1 + (isOwn ? Math.max(0, fx.prodBonus || 0) : 0.25);
          if (isOwn && autoCollects(item.type)) {
            // currency producers pay the player directly: stock never waits for a manual Collect
            item.stock = Math.min(st.cap, (item.stock || 0) + st.rate * dt * mult);
            this.autoCollectProducer(item);
            continue;
          }
          if ((item.stock || 0) >= st.cap) { item.stock = st.cap; item.genProgress = 0; continue; }
          const before = Math.floor(item.stock || 0);
          item.stock = Math.min(st.cap, (item.stock || 0) + st.rate * dt * mult);
          if (Math.floor(item.stock) > before && item.type === 'generator') this.addNoise(room.cx, room.cy, 3 + item.level, room.ownerId, 'generator');
          // NPCs auto-collect their own producers (including generator stock: ELECTRIC + bonus GOLD)
          if (!isOwn && Math.floor(item.stock) >= Math.max(1, Math.floor(st.cap * 0.5))) {
            const owner = this.npcs.find(n => n.id === room.ownerId); const pdef = FURNITURE_PROD[item.type]; const key = pdef.key;
            const n = Math.floor(item.stock); item.stock -= n;
            if (owner) {
              if (key === 'research') { owner.research = (owner.research || 0) + n; }
              else if (['gash', 'gold', 'electric', 'cash'].includes(key)) owner.resources[key] = (owner.resources[key] || 0) + n;
              else { owner.mats = owner.mats || {}; owner.mats[key] = (owner.mats[key] || 0) + n; }
              if (pdef.bonusKey) {
                const bn = Math.max(1, Math.round(n * (pdef.bonusRate || 0.5))); const bk = pdef.bonusKey;
                if (['gash', 'gold', 'electric', 'cash'].includes(bk)) owner.resources[bk] = (owner.resources[bk] || 0) + bn;
                else { owner.mats = owner.mats || {}; owner.mats[bk] = (owner.mats[bk] || 0) + bn; }
              }
            }
          }
        } else if (item.type === 'storage') {
          // storage lockers keep their classic slow supply accumulation and auto-collect currency for the player
          const cap = isOwn ? (fx.stockCap || 60) : 40; const rate = isOwn ? (fx.stockGen || 0.6) : 0.3;
          item.stock = Math.min(cap, (item.stock || 0) + rate * dt);
          if (isOwn) this.autoCollectStorage(item);
        }
      }
      // generator heat / noise attracts raids: higher output = louder signature
      if (isOwn && fx.genOn && (fx.heat || 0) > 0) {
        this._heatNoise = (this._heatNoise || 0) + dt * Math.min(0.06, (fx.heat || 0) * 0.0006);
        if (this._heatNoise >= 1) { this._heatNoise = 0; const r = 8 + Math.min(14, (fx.heat || 0) * 0.12); this.addNoise(room.cx, room.cy, r, 'player', 'generator'); this.exposure = Math.min(1, (this.exposure || 0) + 0.012); }
      }
    }
  }
  craftBenchItem(benchType, idx) {
    const p = this.player, room = this.playerRoom; const recipe = BENCH_RECIPES[benchType]?.[idx];
    if (!p || !room || !recipe) return { ok: false, msg: 'Unknown recipe.' };
    const bench = room.furniture.find(f => f.type === benchType); const def = FURNITURE[benchType];
    if (!bench || !def) return { ok: false, msg: 'Build this bench first.' };
    if (def.power > 0 && !room.powered?.[bench.id]) return { ok: false, msg: `${def.name} needs ${def.power} power — start a generator.` };
    if (bench.sabotaged) return { ok: false, msg: `${def.name} is sabotaged.` };
    if (recipe.research && !this.hasResearch(recipe.research)) return { ok: false, msg: `Requires ${RESEARCH_BY_ID[recipe.research]?.name || recipe.research} research.` };
    const cost = discountCostFull(recipe.cost, clamp(Math.max(0, this.skillFx.craftDiscount || 0), 0, 0.5));
    if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
    this.pay(cost);
    const st = furnitureStats(benchType, bench.level);
    const yMult = Math.max(1, (st.yieldMult || 1)) * (1 + Math.max(0, this.ownBuffs.prodBonus || 0));
    const msg = this.applyBenchOutput(recipe.out, yMult);
    sound.play('craft'); this.notify(`${recipe.name}: ${msg}`, 'good');
    this.stats.itemsCrafted++; this.onPlayerAction('craft'); this.hud?.resourceFlash?.();
    return { ok: true, msg };
  }
  /** Give a bench recipe's output to the player. Shared by manual crafting and workers. */
  applyBenchOutput(out, yMult = 1) {
    const p = this.player; let msg = '';
    const add = (s) => { if (s) msg += `${msg ? ' · ' : ''}${s}`; };
    if (out.gash) { const n = Math.max(1, Math.round(out.gash * yMult)); p.resources.gash += n; add(`+${n} GASH`); }
    if (out.gold) { const n = Math.max(1, Math.round(out.gold * yMult)); p.resources.gold += n; add(`+${n} GOLD`); }
    if (out.electric) { const n = Math.max(1, Math.round(out.electric * yMult)); p.resources.electric += n; add(`+${n} ELECTRIC`); }
    if (out.research) { const n = Math.max(1, Math.round(out.research * yMult)); p.research = (p.research || 0) + n; this.profile.research.points = p.research; add(`+${n} RESEARCH`); }
    if (out.mats) { const m = {}; for (const [k, v] of Object.entries(out.mats)) m[k] = Math.max(1, Math.round(v * yMult)); addMaterials(p, m); add('+' + matText(m)); }
    for (const [a, n] of Object.entries(out.ammo || {})) { const q = Math.max(1, Math.round(n * yMult)); p.addAmmo(a, q); add(`+${q} ${a}`); }
    if (out.medkits) { const q = Math.max(1, Math.round(out.medkits * yMult)); p.medkits += q; add(`+${q} MEDKIT${q > 1 ? 'S' : ''}`); }
    if (out.armor) { const q = Math.max(1, Math.round(out.armor * yMult)); p.armor = Math.min(p.maxArmor, (p.armor || 0) + q); add(`+${q} ARMOUR`); }
    return msg;
  }
  researchGate(id) {
    const node = RESEARCH_BY_ID[id]; if (!node) return 'Unknown research.';
    if (this.hasResearch(id)) return 'Already researched.';
    if (node.req && !this.hasResearch(node.req)) return `Requires ${RESEARCH_BY_ID[node.req]?.name || node.req} first.`;
    const lab = this.playerRoom?.furniture.find(f => f.type === 'research_lab');
    if (!lab) return 'Build a Research Laboratory.';
    return null;
  }
  doResearch(id) {
    const node = RESEARCH_BY_ID[id]; if (!node) return { ok: false, msg: 'Unknown research.' };
    const gate = this.researchGate(id); if (gate) { sound.play('deny'); return { ok: false, msg: gate }; }
    const cost = discountCostFull(node.cost, clamp(Math.max(0, this.skillFx.craftDiscount || 0), 0, 0.5));
    if (!this.canPay(cost)) { sound.play('deny'); return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` }; }
    this.pay(cost);
    this.profile.research = this.profile.research || { unlocked: [] };
    this.profile.research.unlocked.push(id);
    this.profile.research.points = this.player.research;
    saveProfile(this.profile);
    this.skillFx = this.computeAllSkillFx(); this.refreshRoomDerived();
    this.stats.researchDone++; this.stats.upgrades++; sound.play('upgrade');
    this.notify(`Research complete: ${node.name}. ${node.unlocks || ''}`, 'good');
    this.onPlayerAction('upgrade');
    return { ok: true };
  }

  // ============================================================ SKILLS / CRAFTING QUOTES
  stationLevel(type) {
    const item = this.playerRoom?.furniture.find(f => f.type === type); if (!item) return 0;
    return item.level + (type === 'armory' || type === 'melee_bench' ? Math.max(0, this.skillFx.craftTierBoost || 0) : 0);
  }
  hasStation(type) { return !!this.playerRoom?.furniture.find(f => f.type === type); }
  craftCost(base) { return discountCost(base, clamp(Math.max(0, this.skillFx.craftDiscount || 0), 0, 0.5)); }

  craftWeapon(stationType, defId) {
    const def = WEAPONS[defId], p = this.player;
    if (!def || def.station !== stationType) return { ok: false, msg: 'Unknown recipe.' };
    const benchType = stationType === 'melee' ? 'melee_bench' : stationType;
    if (!this.hasStation(benchType)) return { ok: false, msg: `You need a ${stationType === 'melee' ? 'Melee Workstation' : 'Firearms Armory'}.` };
    const lvl = this.stationLevel(benchType);
    if ((def.tierReq || 1) > lvl) return { ok: false, msg: `Requires workstation level ${def.tierReq} (current ${lvl}).` };
    if (def.skillReq && !this.profile.skills.unlocked.includes(def.skillReq)) return { ok: false, msg: `Requires skill: ${SKILL_NODES[def.skillReq]?.name || def.skillReq}.` };
    const cost = this.craftCost(def.craft);
    if (!canAfford(p.resources, cost)) return { ok: false, msg: 'Not enough resources.' };
    payCost(p.resources, cost);
    const w = makeWeapon(defId, def.rarity);
    const slot = p.addWeapon(w);
    if (slot === p.activeSlot && (!p.weapons[p.activeSlot] || p.weapons[p.activeSlot]._fists)) { /* no-op */ }
    sound.play('craft'); this.notify(`Crafted ${RARITY[w.rarity].name} ${def.name}${w.trait ? ` (${w.trait})` : ''} → ${slot >= 0 ? `quick slot ${slot + 1}` : 'pack'}`, 'good');
    this.onPlayerAction('craft');
    return { ok: true, weapon: w, slot };
  }

  weaponUpgradeCost(up = 0) {
    const base = { gash: Math.round(22 * Math.pow(2, up)), gold: Math.round(10 * Math.pow(2, up)), electric: Math.round(3 * Math.pow(2, up)), mats: { mech_parts: 1 + Math.floor(up / 2) } };
    return discountCostFull(base, clamp(Math.max(0, this.skillFx.craftDiscount || 0) + Math.max(0, this.skillFx.reinforceDiscount || 0), 0, 0.6));
  }
  upgradeActiveWeapon() {
    const p = this.player, w = p.weapons[p.activeSlot]; if (!w || w._fists) return { ok: false, msg: 'Select a weapon first.' };
    const def = WEAPONS[w.defId];
    const station = def.melee ? 'melee_bench' : 'armory'; if (!this.hasStation(station)) return { ok: false, msg: 'Wrong workstation for this weapon.' };
    const bench = this.playerRoom.furniture.find(f => f.type === station);
    if (bench && FURNITURE[station].power > 0 && !this.playerRoom.powered?.[bench.id]) return { ok: false, msg: 'Workstation needs power.' };
    const cost = this.weaponUpgradeCost(w.upgrade || 0);
    if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
    this.pay(cost); w.upgrade = (w.upgrade || 0) + 1; w.durability = w.durabilityMax; p.refreshActiveMesh(true);
    sound.play('upgrade'); this.notify(`${def.name} reinforced to +${w.upgrade} — damage doubled, new look fitted.`, 'good');
    this.onPlayerAction('upgrade');
    return { ok: true, level: w.upgrade };
  }

  repairActiveWeapon() {
    const p = this.player, w = p.weapons[p.activeSlot]; if (!w || w._fists) return { ok: false, msg: 'Select a weapon first.' };
    const def = WEAPONS[w.defId]; if (def.melee && !this.hasStation('melee_bench')) return { ok: false, msg: 'Requires Melee Workstation.' };
    if (!def.melee && !this.hasStation('armory')) return { ok: false, msg: 'Requires Firearms Armory.' };
    const st = getWeaponStats(w, this.skillFx); const missing = Math.max(0, (w.durabilityMax || st.durabilityMax) - (w.durability || 0));
    if (missing < 0.5) return { ok: false, msg: 'Weapon is already in perfect condition.' };
    const station = def.melee ? this.playerRoom.furniture.find(f => f.type === 'melee_bench') : this.playerRoom.furniture.find(f => f.type === 'armory');
    const buffs = this.ownBuffs || {}; const eff = 1 + Math.max(0, this.skillFx.repairBoost || 0) + Math.max(0, (buffs.repairBoost || 0) * 0.5);
    const disc = clamp(Math.max(0, this.skillFx.repairDiscount || 0) + Math.max(0, this.skillFx.craftDiscount || 0), 0, 0.7);
    const base = { gash: Math.max(1, Math.ceil(missing * 0.32)), gold: Math.max(0, Math.ceil(missing * 0.09)), electric: missing > 15 ? Math.ceil(missing * 0.025) : 0 };
    const cost = discountCost(base, disc);
    if (!canAfford(p.resources, cost)) return { ok: false, msg: 'Not enough resources for repairs.' };
    payCost(p.resources, cost); w.durability = Math.min(w.durabilityMax, w.durability + missing * eff); p.refreshActiveMesh(true);
    sound.play('craft'); this.notify(`${def.name} repaired (${Math.round(w.durability)}/${w.durabilityMax}).`, 'good');
    return { ok: true };
  }

  attachMod(modId) {
    const p = this.player, w = p.weapons[p.activeSlot]; const att = ATTACHMENTS[modId];
    if (!w || w._fists || !att) return { ok: false, msg: 'Select a firearm first.' };
    const def = WEAPONS[w.defId]; if (!att.cats.includes(def.cat)) return { ok: false, msg: `${att.name} does not fit this weapon.` };
    if (!this.hasStation('armory')) return { ok: false, msg: 'Requires Firearms Armory.' };
    if (w.mods.includes(modId)) return { ok: false, msg: 'Already installed.' };
    const st = getWeaponStats(w, this.skillFx); if (w.mods.length >= st.slots) return { ok: false, msg: 'No free modification slots.' };
    const cost = discountCost(att.cost, clamp(Math.max(0, (this.skillFx.modDiscount || 0) + (this.skillFx.craftDiscount || 0)), 0, 0.6));
    if (!canAfford(p.resources, cost)) return { ok: false, msg: 'Not enough resources.' };
    payCost(p.resources, cost); w.mods.push(modId); p.refreshActiveMesh(true); sound.play('craft');
    this.notify(`${att.name} installed on ${def.name}.`, 'good'); this.onPlayerAction('craft');
    return { ok: true };
  }
  removeMod(modId) {
    const p = this.player, w = p.weapons[p.activeSlot]; if (!w || w._fists) return { ok: false };
    const i = w.mods.indexOf(modId); if (i < 0) return { ok: false, msg: 'Not installed.' };
    w.mods.splice(i, 1); p.refreshActiveMesh(true); sound.play('reload', { volume: 0.4 });
    this.notify(`${ATTACHMENTS[modId].name} removed.`, 'info'); return { ok: true };
  }

  craftAmmo(type) {
    const p = this.player, am = AMMO[type]; if (!am) return { ok: false };
    if (!this.hasStation('armory')) return { ok: false, msg: 'Requires Firearms Armory.' };
    const needLvl = AMMO_TIER[type] || 1; const lvl = this.stationLevel('armory');
    if (needLvl > lvl) return { ok: false, msg: `Requires Firearms Armory level ${needLvl}.` };
    const cost = this.craftCost(am.cost);
    if (!canAfford(p.resources, cost)) return { ok: false, msg: 'Not enough resources.' };
    payCost(p.resources, cost);
    const buffs = this.ownBuffs || {};
    const yieldN = Math.round(am.pack * (1 + Math.max(0, buffs.ammoYield || 0) + Math.max(0, this.skillFx.ammoYield || 0)));
    p.addAmmo(type, yieldN); sound.play('craft'); this.notify(`Crafted ${yieldN} × ${am.name}.`, 'good');
    this.onPlayerAction('craft');
    return { ok: true, amount: yieldN };
  }

  craftMedkit() {
    const p = this.player;
    const item = this.playerRoom?.furniture.find(f => f.type === 'med_station'); if (!item) return { ok: false, msg: 'Requires Medical Station.' };
    const cost = { gash: 16, gold: 7, electric: 3 };
    if (!canAfford(p.resources, cost)) return { ok: false, msg: 'Not enough resources.' };
    payCost(p.resources, cost);
    const n = Math.max(1, Math.round(Math.pow(2, item.level - 1))); p.medkits += n; sound.play('craft');
    this.notify(`Crafted ${n} Medkit${n > 1 ? 's' : ''}.`, 'good'); this.onPlayerAction('craft');
    return { ok: true };
  }

  // ============================================================ COMBAT
  _sid(source) { return typeof source === 'string' ? source : (source?.id ?? 'world'); }
  _sname(source, fallback = 'Unknown') { if (typeof source === 'string') return source === 'player' ? (this.player?.name || 'You') : source === 'defense' ? 'Defence' : source; return source?.name || fallback; }

  raycastActors(origin, dir, maxT, excludeId) {
    let best = null;
    const ox = origin.x, oy = origin.y, oz = origin.z;
    const dx = dir.x, dy = dir.y, dz = dir.z;
    const actors = this.getActors();
    // guards can be hit by enemy fire; the player's own shots ignore friendly crew
    for (const s of this.staff) if (s.alive && s.kind === 'guard' && excludeId !== 'player') actors.push(s);
    for (const a of actors) {
      if (a.id === excludeId) continue;
      const stance = a.stance || 'stand'; const height = a.height || (a.id === 'player' ? 1.78 : 1.78);
      let by = 0.99, br = 0.42, hy = height - 0.14, hr = 0.19;
      if (stance === 'crouch') { by = 0.65; br = 0.38; hy = height - 0.56; hr = 0.19; }
      else if (stance === 'prone') { by = 0.36; br = 0.36; hy = 0.6; hr = 0.18; }
      const spheres = [[by, br, false], [hy, hr, true]];
      for (const [cy, r, head] of spheres) {
        const ocx = ox - a.x, ocy = oy - cy, ocz = oz - a.z;
        const b = ocx * dx + ocy * dy + ocz * dz; const c = ocx * ocx + ocy * ocy + ocz * ocz - r * r;
        const disc = b * b - c; if (disc < 0) continue;
        let t = -b - Math.sqrt(disc); if (t < 0.05) t = -b + Math.sqrt(disc); if (t < 0.05 || t > maxT) continue;
        if (!best || t < best.t - 0.001) best = { actor: a, t, headshot: head, point: { x: ox + dx * t, y: Math.max(0.1, oy + dy * t), z: oz + dz * t } };
      }
    }
    return best;
  }

  fireBullet(source, w, stats, origin, dir, opts = {}) {
    const g = this, isPlayer = source === g.player || source === 'player';
    const def = WEAPONS[w.defId];
    const maxDist = stats.explosive ? Math.max(22, stats.range * 1.6) : (def.cat === 'sniper' ? stats.range * 1.5 : stats.range * 1.75);
    const cls = bulletClassForWeapon(def, stats);
    const rawWallDmg = stats.dmg * (isPlayer ? 0.7 : 0.45) * ((stats.pellets || 1) > 1 ? 0.55 : 1);
    let wallMult = 1; let hitMetal = false;
    const wHit = g.world.raycastWorld(origin.x, origin.y, origin.z, dir, maxDist, {
      penetrate: (wi, t) => {
        // firing port: a bullet that threads the aperture passes through; the surrounding wall keeps its full protection
        const px = origin.x + dir.x * t, py = origin.y + dir.y * t, pz = origin.z + dir.z * t;
        if (g.world.portPass(wi, px, py, pz)) return { pass: true, loss: 0.96 };
        const res = resolveWallBullet(wi.tier, cls, rawWallDmg * (1 + (cls - 1) * 0.2));
        if (res.bulletproof) { hitMetal = true; sound.play('ricochet', { volume: 0.35 }); return { pass: false, blocked: true, bulletproof: true }; }
        if (res.wallDmg > 0) g.damageWall(wi, rawWallDmg, 'bullet');
        if (res.pass) { wallMult *= res.loss; return { pass: true, loss: res.loss }; }
        return { pass: false, blocked: true };
      },
    });
    if (isPlayer) { const I = g.playerIntel; if (I) { I.shots++; I.category[def.cat] = (I.category[def.cat] || 0) + 1; } }
    for (const h of wHit.hits || []) g.spawnImpact({ x: origin.x + dir.x * h.t, y: Math.max(0.2, origin.y + dir.y * h.t), z: origin.z + dir.z * h.t }, 'wall');
    const shooterId = isPlayer ? 'player' : source.id;
    const aHit = g.raycastActors(origin, dir, wHit.t, shooterId);
    const turretHit = g.raycastTurrets ? g.raycastTurrets(origin, dir, Math.min(wHit.t, maxDist), shooterId) : null;
    const tracerFrom = opts.muzzle ? { x: opts.muzzle.x, y: opts.muzzle.y, z: opts.muzzle.z } : { x: origin.x, y: origin.y, z: origin.z };
    let endPoint, hitType = wHit.type, target = null;
    if (aHit) { target = aHit.actor; endPoint = aHit.point; hitType = 'actor'; }
    else endPoint = { x: origin.x + dir.x * wHit.t, y: origin.y + dir.y * wHit.t, z: origin.z + dir.z * wHit.t };
    g.spawnTracer(tracerFrom, endPoint, isPlayer ? '#ffd9a0' : '#ffb37a', 0.028);
    if (stats.explosive) {
      let dmg = stats.dmg;
      if (isPlayer) { const fx = g.skillFx; dmg *= 1 + Math.max(0, fx.gunMult || 0) + (['smg', 'rifle', 'shotgun'].includes(def.cat) ? Math.max(0, fx.heavyMult || 0) : 0); if (g.player.inOwnRoom) dmg *= 1 + Math.max(0, fx.homeDamage || 0); }
      g.explode(endPoint.x, endPoint.y, endPoint.z, stats.explosive, dmg, source, { weapon: w });
      return;
    }
    if (turretHit && (!aHit || turretHit.t < aHit.t)) {
      const tp = { x: origin.x + dir.x * turretHit.t, y: Math.max(0.3, origin.y + dir.y * turretHit.t), z: origin.z + dir.z * turretHit.t };
      g.spawnTracer(tracerFrom, tp, isPlayer ? '#ffd9a0' : '#ffb37a', 0.028);
      g.damageTurret(turretHit.room, turretHit.item, stats.dmg * wallMult * 0.65, isPlayer ? g.player : source);
      g.spawnImpact(tp, 'metal');
      if (isPlayer) { g.stats.shotsHit++; g.hud?.hitMarker?.(false, turretHit.item.disabled); }
      return;
    }
    if (aHit) {
      let dmg = stats.dmg * wallMult; const fx = g.skillFx, tr = stats.trait;
      if (isPlayer) {
        dmg *= 1 + Math.max(0, fx.gunMult || 0) + (['smg', 'rifle', 'shotgun'].includes(def.cat) ? Math.max(0, fx.heavyMult || 0) : 0);
        if (opts.aiming) dmg *= 1 + Math.max(0, fx.aimDamage || 0);
        if (g.player.inOwnRoom) dmg *= 1 + Math.max(0, fx.homeDamage || 0);
        if (g.player.health / g.player.maxHealth < 0.35) dmg *= 1 + Math.max(0, fx.lastStand || 0);
        const hpf = target.health / target.maxHealth;
        if (tr === 'Executioner' && hpf < 0.4) dmg *= 1.28;
        if (tr === 'LastRite' && hpf < 0.35) dmg *= 1.3;
        if (fx.ambush && target.alerted === false) dmg *= 1 + Math.max(0, fx.ambush);
        if (aHit.t > stats.range) {
          dmg *= clamp(1 - (aHit.t - stats.range) / Math.max(1, maxDist - stats.range) * 0.45, 0.5, 1);
          if (def.cat === 'shotgun') dmg *= clamp(1 - (aHit.t - stats.range) * 0.055, 0.3, 1);
        }
      }
      if (aHit.headshot) dmg *= 1.6;
      const pen = (stats.pen || 0) + (isPlayer && tr === 'Rending' ? 0.5 : 0) + (opts.pen || 0);
      g.damageActor(target, dmg, isPlayer ? g.player : source, { ranged: true, weapon: w, pen, headshot: aHit.headshot, point: endPoint, sneak: isPlayer && target.alerted === false, cat: def.cat });
      if (isPlayer) { if (opts.pellet === 0 || opts.pellet === undefined) g.stats.shotsHit++; g.hud?.hitMarker?.(aHit.headshot, !target.alive); }
      g.spawnImpact(endPoint, 'blood');
      return;
    }
    // world impacts
    g.spawnImpact(endPoint, hitType === 'door' ? 'wood' : hitMetal ? 'metal' : 'wall');
    if (wHit.type === 'door' && wHit.door) {
      const dmg = stats.dmg * (isPlayer ? 0.7 : 0.45) * ((stats.pellets || 1) > 1 ? 0.55 : 1);
      g.damageDoor(wHit.door, dmg, isPlayer ? g.player : source, { ranged: true });
      if (isPlayer && g.playerIntel) g.playerIntel.doorHits++;
      g.spawnImpact({ x: endPoint.x, y: Math.max(0.5, endPoint.y), z: endPoint.z }, 'wood');
    }
    if (wHit.type === 'barricade' && wHit.barricade) {
      g.damageBarricade(wHit.barricade, stats.dmg * wallMult * (isPlayer ? 0.75 : 0.5), isPlayer ? g.player : source, { ranged: true });
      g.spawnImpact({ x: endPoint.x, y: Math.max(0.5, endPoint.y), z: endPoint.z }, 'wood');
    }
  }

  damageActor(target, amount, source, opts = {}) {
    if (!target || !target.alive) return 0;
    const sid = this._sid(source), sname = this._sname(source, opts.sourceLabel);
    let dmg = Math.max(0, amount);
    const isPlayerTarget = target === this.player;
    if (isPlayerTarget) {
      if (this.state !== 'playing') return 0;
      if (this.time < (this.player.invulnerableUntil || 0)) return 0;
      if (this.player.inOwnRoom) dmg *= 1 - Math.min(0.55, (this.ownBuffs?.roomDR || 0) + Math.max(0, this.skillFx.roomDR || 0) + Math.max(0, this.skillFx.homeDR || 0));
      if (opts.trap) dmg *= 1 - clamp(this.skillFx.trapResist || 0, 0, 0.6);
    } else {
      // player-owned or NPC-owned defensive bonuses for NPC target?
    }
    // armor
    if ((target.armor || 0) > 0 && !opts.ignoreArmor) {
      const pen = clamp(opts.pen || 0, 0, 1); const absorb = Math.min(target.armor, dmg * 0.65 * (1 - pen));
      target.armor = Math.max(0, target.armor - absorb); dmg -= absorb;
      if (isPlayerTarget) this.stats.damageBlocked += absorb;
    }
    target.health -= dmg;
    if (isPlayerTarget) {
      this.player.hurtT = 0.4; this.stats.damageTaken += dmg; this.player.cancelRest();
      this.player.onDamaged?.(dmg, opts);
      this.hud?.flashDamage?.(dmg, sname);
      sound.play('hurt', { volume: 0.8 }); this.addShake(Math.min(0.6, 0.14 + dmg * 0.008));
      if (target.health <= 0) {
        if (opts.execute || opts.bleed) this.killPlayer(source, opts);
        else this.player.goDown(source, opts);
      }
    } else {
      if (target.kind === 'guard' || target.kind === 'worker') {
        // hired crew: armour absorbs damage above, then health decides if they fall
        target.hurtT = 0.4;
        if (target.health <= 0) this.killStaff(target, source);
        return dmg;
      }
      target.onDamaged?.(typeof source === 'string' ? (sid === 'player' ? this.player : null) : source, this.time);
      target.lastDamagedBy = sid;
      if (sid === 'player') {
        this.stats.damageDealt += dmg; this.player.lastCombatTime = this.time;
        // bear traps and turrets count as player eliminations; remember the source label for feed
        if (typeof source === 'object' && source?.name) target.lastSourceLabel = source.name;
        const w = opts.weapon || this.player.weapons[this.player.activeSlot];
        target.lastWeaponName = w ? WEAPONS[w.defId].name : opts.weaponName || null;
        target.lastHitHead = !!opts.headshot; target.lastHitMelee = !!opts.melee; target.lastHitSneak = !!opts.sneak;
      }
      if (target.health <= 0) {
        if (opts.execute || opts.headshot || opts.explosive) this.killNpc(target, source, opts);
        else if (target.downed) { target.health = 0; }
        else this.downNpc(target, source, opts);
      }
    }
    return dmg;
  }

  // ============================================================ DOWNED NPC, BLEED-OUT & EXECUTIONS
  downNpc(npc, source, opts = {}) {
    if (!npc || !npc.alive || npc.downed) return;
    npc.downed = true; npc.health = 0; npc.bleedOut = 14; npc.stance = 'prone'; npc.mode = 'downed';
    npc.path = null; npc.task = null; npc.target = null; npc.searchContainer = null; npc.stamina_busy = false; npc.hidden = false;
    npc.lastAttacker = source || npc.lastAttacker || null; npc.aimingVisual = false; npc.reloading = false; npc.melee = false; npc.attackT = -1;
    npc.alerted = true; npc.corpseLooted = false;
    const label = this._sname(source, 'Unknown');
    if (this._sid(source) === 'player') { this.emitFeed(`You downed ${npc.name} — finish them!`, 'kill'); this.notify(`${npc.name} is downed. Approach to execute.`, 'kill'); }
    else { this.emitFeed(`${npc.name} was downed by ${label}`, 'npc'); }
    this.addNoise(npc.x, npc.z, 9, npc.id, 'hurt');
    sound.play('hurt', { volume: 0.8 });
  }
  executeDownedNpc(npc, source) {
    if (!npc || !npc.alive || !npc.downed) return;
    this.stats.executions = (this.stats.executions || 0) + 1;
    this.killNpc(npc, source || this.player, { melee: true, execution: true });
    this.emitFeed(`You executed ${npc.name}.`, 'kill');
  }
  executeDownedPlayer(player, npc) {
    if (!player || !player.alive || !player.downed || !npc || !npc.alive) return;
    if (Math.hypot(npc.x - player.x, npc.z - player.z) > 2.2) return;
    this.emitFeed(`${npc.name} executed you`, 'death');
    this.killPlayer(npc, { execute: true });
  }

  killNpc(npc, source, opts = {}) {
    if (!npc.alive) return;
    const sid = this._sid(source), label = this._sname(source, 'Unknown');
    npc.alive = false; npc.health = 0; npc.downed = false; npc.mode = 'dead'; npc.ch.dead = true; npc.target = null; npc.path = null; npc.task = null; npc.searchContainer = null;
    npc.hidden = false; npc.corpseLooted = false; npc.deadAt = this.time; npc.stance = 'stand';
    if (sid === 'player') {
      this.player.kills++; this.stats.kills++;
      if (opts.headshot) this.stats.headshots++;
      if (opts.melee) this.stats.meleeKills++;
      if (opts.sneak) this.stats.stealthKills++;
      const w = this.player.weapons[this.player.activeSlot]; const st = w ? getWeaponStats(w, this.skillFx) : null;
      if (st && (st.trait === 'Vampiric' || st.trait === 'LastRite') && this.player.alive) this.player.heal(st.trait === 'Vampiric' ? 9 : 14, 'trait');
      const kr = this.skillFx.killReveal || 0; if (kr > 0) this.scanUntil = Math.max(this.scanUntil, this.time + kr);
      const weaponName = opts.weapon ? WEAPONS[opts.weapon.defId].name : (npc.lastWeaponName || (w ? WEAPONS[w.defId].name : 'Bare Hands'));
      const who = (typeof source === 'object' && source && source.id === 'player' && source.name && source.name !== this.player.name) ? source.name : 'You';
      const special = opts.headshot ? ' — HEADSHOT' : opts.melee ? ' — melee' : '';
      this.emitFeed(`${who} eliminated ${npc.name}${special}`, 'kill');
      this.audioKill?.(); sound.play('hit', { volume: 1 }); sound.play('death', { volume: 0.4 });
      this.stats.eliminations.push({ name: npc.name, time: this.time, weapon: opts.melee ? weaponName : (opts.weapon ? weaponName : (who === 'You' ? weaponName : who)), headshot: !!opts.headshot });
      this.awardSkill(2, `Eliminated ${npc.name}`);
      this.hud?.toast(`${npc.name} eliminated`, 'kill');
    } else {
      if (source && typeof source === 'object' && source.kills !== undefined) { source.kills++; source.resources.gash += randInt(10, 20); source.resources.gold += randInt(2, 8); }
      this.emitFeed(`${label} eliminated ${npc.name}`, 'npc');
      sound.play('death', { volume: 0.3 });
    }
    // release reservations
    for (const c of this.world.containers) if (c.reservedBy === npc.id) c.reservedBy = null;
  }

  killPlayer(source, opts = {}) {
    const p = this.player; if (!p.alive) return;
    const label = this._sname(source, 'Unknown');
    if (this.placement) this.cancelPlacement(true);
    // Lives: spend one life and respawn in your own room while lives remain.
    if ((this.livesLeft || 1) > 1) {
      this.livesLeft -= 1;
      p.alive = true; p.downed = false; p.ch.dead = false; p.health = p.maxHealth; p.bleedOut = 0; p.hurtT = 0; p.legHurt = 0;
      p.stance = 'stand'; p.aiming = false; p.sprinting = false; p.search = null; p.cancelRest(); p.executing = null; p.execT = 0; p.vault = null; p.jumpT = -1; p.landT = 0;
      p.stamina = p.maxStamina; p.invulnerableUntil = this.time + 3; p.interact = null;
      const room = this.playerRoom;
      if (room) {
        const s = this.world.roomLocal(room, 0, room.depth * 0.52);
        p.x = s.x; p.z = s.z; p.yaw = room.baseYaw; p.faceYaw = room.baseYaw; p.pitch = -0.05; p.roomId = room.id; p.inOwnRoom = true;
        this._camInit = false;
      }
      this.emitFeed(`${label} killed you — life ${this.livesLeft} of ${this.maxLives} remains.`, 'base');
      this.notify(`You died. ${this.livesLeft} ${this.livesLeft === 1 ? 'life' : 'lives'} left. Respawned in your room.`, 'bad', 4200);
      sound.play('heal', { volume: 0.7 }); this.hud?.resourceFlash?.();
      return;
    }
    p.alive = false; p.health = 0; p.ch.dead = true; p.stance = 'stand'; p.aiming = false; p.sprinting = false; p.search = null; p.cancelRest();
    p.downed = false; p.executing = null; p.execT = 0; p.vault = null; p.jumpT = -1; p.landT = 0;
    this.state = 'dead'; this.deathTime = this.time; this.killerName = label; this.input.clear();
    clearRun();
    const living = this.getActors(); this.deathPlacement = living.length + 1;
    this.emitFeed(`${label} eliminated you`, 'death'); sound.play('death', { volume: 1 });
    if (this.flashlight) this.flashlight.intensity = 0;
    if (living.length <= 1) { this.endMatch('defeat', living[0] || null, { killer: label, directDeath: true }); return; }
    this.hud?.toast('You died. The building keeps its survivors.', 'death');
    this.ui?.open('death', this.buildDeathData());
  }

  buildDeathData() {
    const living = this.npcs.filter(n => n.alive).sort((a, b) => (b.kills - a.kills) || (b.health - a.health));
    return {
      killer: this.killerName, placement: this.deathPlacement, time: this.deathTime, map: this.mapDef, phase: this.phase,
      lives: this.maxLives, stats: this.stats, player: this.player, living: living.map(n => ({ name: n.name, alive: n.alive, kills: n.kills, health: n.health, personality: n.personality.name })),
    };
  }

  damageDoor(door, amount, source, opts = {}) {
    if (!door || door.broken || door.ownerId == null) return;
    const sid = this._sid(source), label = this._sname(source, 'Unknown');
    const room = this.world.rooms[door.roomId];
    const dtier = getDoorTier(door.level);
    if (opts.ranged && dtier.bulletproof) {
      // Titanium doors are completely bulletproof; only explosives or breaching can hurt them
      this.world.updateDoorVisual(door); return;
    }
    let mult = opts.ranged ? (dtier.bulletRes ?? 1) : opts.explosive ? (dtier.breachRes ?? 1) : (dtier.meleeRes ?? 1);
    if (opts.npcBreach) mult = dtier.breachRes ?? 1;
    const real = Math.max(opts.ranged ? 0.4 : 1, amount * mult);
    door.hp = Math.max(0, door.hp - real); door.lastHitAt = this.time;
    if (door.roomId === this.playerRoom?.id) this.world.updateDoorVisual(door);
    const isPlayerOwner = door.ownerId === 'player';
    // alert owner
    if (!isPlayerOwner) {
      const owner = this.npcs.find(n => n.id === door.ownerId && n.alive);
      if (owner) owner.onHomeAttacked(door, typeof source === 'string' ? (sid === 'player' ? this.player : source) : source, this.time);
    } else {
      if (this.state === 'playing' && !(this.time < (door.warnUntil || 0))) {
        door.warnUntil = this.time + 6;
        this.notify(sid === 'player' ? 'You hit your own door.' : `${label} is breaking down your door! (${Math.ceil(door.hp)}/${door.maxHp} HP)`, sid === 'player' ? 'info' : 'bad');
        if (sid !== 'player') { sound.play('alarm', { volume: 0.35 }); this.emitFeed(`${label} is attacking your door`, 'base'); }
      }
    }
    if (door.hp <= 0) {
      this.world.breakDoor(door);
      sound.play('door_break', { volume: 0.9 }); this.addNoise(door.mid.x, door.mid.z, 34, source, 'breach');
      if (isPlayerOwner) {
        this.notify('Your door has been breached!', 'bad'); this.emitFeed(`${label} smashed your door`, 'base'); door.warnUntil = this.time + 2;
      } else if (sid === 'player') {
        door.breachedByPlayer = true; this.stats.doorBreaches++;
        this.emitFeed(`You breached ${room?.name || 'a room'}'s door.`, 'kill');
        this.notify(`Door breached: ${room?.name}. Loot what you can.`, 'good');
        this.onPlayerAction('raid');
        if (room) { room.raidedByPlayer = true; }
        const owner = this.npcs.find(n => n.id === door.ownerId && n.alive); if (owner) owner.onHomeAttacked(door, this.player, this.time);
      } else {
        this.emitFeed(`${label} breached ${room?.name || 'a room'}'s door.`, 'npc');
        const owner = this.npcs.find(n => n.id === door.ownerId && n.alive); if (owner) { owner.alerted = true; if (owner.mode !== 'combat') owner.onHomeAttacked(door, null, this.time); }
      }
    } else {
      if (sid === 'player') sound.play('door_hit', { volume: 0.55 });
      else if (isPlayerOwner || sid === 'player') sound.play('door_hit', { volume: 0.35 });
    }
  }

  explode(x, y, z, radius, baseDmg, source, opts = {}) {
    const sid = this._sid(source);
    sound.play('shoot', { cat: 'explosion', volume: 0.95 });
    this.addNoise(x, z, 46, source, 'explosion');
    this.fxExplosion(x, y, z, radius);
    const actors = this.getActors();
    for (const a of actors) {
      const d = Math.hypot(a.x - x, a.z - z); if (d > radius) continue;
      const fall = 1 - 0.62 * (d / radius);
      let dmg = baseDmg * fall;
      if (a.id === sid || (source && a.id === source.id)) dmg *= 0.55;
      if (!this.world.hasLOS(x, z, a.x, a.z) && d > 1.2) dmg *= 0.35;
      this.damageActor(a, dmg, source, { explosive: true, pen: 0.5, weapon: opts.weapon });
    }
    for (const door of this.world.doors) {
      if (door.broken || door.ownerId == null) continue;
      const d = Math.hypot(door.mid.x - x, door.mid.z - z); if (d > radius + 1.0) continue;
      const fall = 1 - 0.6 * Math.min(1, d / (radius + 1)); if (!this.world.hasLOS(x, z, door.mid.x, door.mid.z) && d > 1.4) continue;
      this.damageDoor(door, baseDmg * 0.85 * fall * (opts.npcBreach ? 0.6 : 1), source, opts);
    }
    // explosions also breach wall sections (the only way through titanium besides higher Mk upgrades)
    const CELL = 2.0;
    for (const room of this.world.rooms) {
      if (!room || !room._wallsBuilt || !room.wallSides) continue;
      const pts = { N: { x: room.cx, z: room.cy - room.depth * CELL / 2 }, S: { x: room.cx, z: room.cy + room.depth * CELL / 2 }, W: { x: room.cx - room.width * CELL / 2, z: room.cy }, E: { x: room.cx + room.width * CELL / 2, z: room.cy } };
      for (const side of WALL_SIDES) {
        const sec = room.wallSides[side]; if (!sec) continue;
        const d = Math.hypot(pts[side].x - x, pts[side].z - z); if (d > radius + 1.0) continue;
        const fall = 1 - 0.6 * Math.min(1, d / (radius + 1));
        const before = sec.hp;
        this.damageWall({ room, side, sec, tier: getWallTier(sec.tier) }, baseDmg * 0.9 * fall * (opts.npcBreach ? 0.55 : 1), 'explosive');
        if (sec.hp < before) { this.spawnImpact({ x: pts[side].x, y: Math.min(2.4, y + 0.5), z: pts[side].z }, 'wall'); if (room.ownerId === 'player') this.addShake(0.35); }
      }
    }
    this.addShake(clamp(0.9 - Math.hypot(this.player.x - x, this.player.z - z) * 0.03, 0, 0.8));
  }

  // ============================================================ NPC STEALS
  npcSteals(npc, room, victim) {
    if (!room || !victim) return;
    if (room.id === npc.roomId) return;
    const vres = victim.id === 'player' ? this.player.resources : victim.resources;
    if (!vres) return;
    const pct = clamp(0.28 + (npc.personality.id === 'scavenger' ? 0.08 : 0), 0.15, 0.5);
    const stolen = { gash: 0, gold: 0, electric: 0 };
    for (const k of ['gash', 'gold', 'electric']) { const amt = Math.floor((vres[k] || 0) * pct); if (amt > 0) { vres[k] -= amt; stolen[k] = amt; npc.resources[k] += amt; } }
    let sabotaged = false;
    for (const it of room.furniture) {
      if (it.type === 'generator' && (it.on || !it.sabotaged)) { it.on = false; it.sabotaged = true; sabotaged = true; }
    }
    this.world.syncFurnitureState(room, room.id === this.playerRoom?.id ? this.skillFx : {});
    if (room.id === this.playerRoom?.id) { this.refreshRoomDerived(); }
    const total = stolen.gash + stolen.gold + stolen.electric;
    if (total <= 0 && !sabotaged) return;
    if (victim.id === 'player') {
      this.stats.resourcesStolen += stolen.gash + stolen.gold + stolen.electric;
      const bits = []; if (stolen.gash) bits.push(`${stolen.gash} GASH`); if (stolen.gold) bits.push(`${stolen.gold} GOLD`); if (stolen.electric) bits.push(`${stolen.electric} ELECTRIC`);
      this.notify(`Raiders stole ${bits.join(', ') || 'nothing'}${sabotaged ? ' and sabotaged your generator' : ''}!`, 'bad', 3800);
      this.emitFeed(`${npc.name} ransacked your room${sabotaged ? ' and sabotaged your generator' : ''}.`, 'base');
      sound.play('alarm', { volume: 0.4 });
    } else {
      this.emitFeed(`${npc.name} ransacked ${victim.name}'s room.`, 'npc');
    }
  }

  // ============================================================ ROOM EXPANSION
  expansionStatus(baseRoom = this.playerRoom) {
    if (!baseRoom) return null;
    const tier = 1 + (baseRoom.extraRoomIds?.length || 0);
    const info = expansionInfo(tier); const nextInfo = expansionInfo(tier + 1);
    const cost = expansionCost(tier);
    const candidates = cost ? this.world.expansionCandidates(baseRoom) : [];
    return { tier, info, nextInfo, cost, candidates, building: baseRoom.expandTarget != null, until: baseRoom.expandUntil || 0, maxed: !cost, extraRooms: baseRoom.extraRoomIds?.length || 0, cap: info.extraRooms };
  }
  expandBase(targetRoomId) {
    const room = this.playerRoom, p = this.player; if (!room || !p) return { ok: false, msg: 'No room.' };
    const res = this.beginExpansion(p, room, targetRoomId);
    if (res.ok) {
      this.playerAnim('build', 2.0); this.addNoise(p.x, p.z, 7, 'player', 'build'); this.onPlayerAction('upgrade');
      this.notify(`Expansion started: ${this.world.rooms[targetRoomId].name}. Build completes in 4 s.`, 'info'); this.hud?.setProgress?.('Expanding the base…', 4);
    }
    return res;
  }
  /** Shared expansion path: player and NPCs pay the same cost and wait the same construction time. */
  beginExpansion(actor, baseRoom, targetRoomId) {
    if (!baseRoom || !this.world) return { ok: false, msg: 'No base.' };
    if (baseRoom.expandTarget != null) return { ok: false, msg: 'Construction already in progress.' };
    const tier = 1 + (baseRoom.extraRoomIds?.length || 0);
    const cost = expansionCost(tier); if (!cost) return { ok: false, msg: 'Maximum base tier reached (Endgame Bunker).' };
    const cand = this.world.expansionCandidates(baseRoom).find(c => c.room.id === targetRoomId);
    if (!cand) return { ok: false, msg: 'That room is not adjacent to your base or is already owned.' };
    const isPlayer = actor === this.player || actor?.id === 'player';
    if (isPlayer) { if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` }; this.pay(cost); }
    else { if (!actor.canAffordScaled(cost, 1)) return { ok: false, msg: 'Cannot afford expansion.' }; actor.payScaled(cost, 1); }
    baseRoom.expandTarget = targetRoomId; baseRoom.expandUntil = this.time + 4;
    return { ok: true, until: baseRoom.expandUntil, tier: tier + 1, cost };
  }
  updateExpansions() {
    if (!this.world) return;
    const bases = [];
    if (this.playerRoom) bases.push(this.playerRoom);
    for (const n of this.npcs) { const r = this.world.rooms[n.roomId]; if (r && !bases.includes(r)) bases.push(r); }
    for (const base of bases) {
      if (base.expandTarget == null || this.time < (base.expandUntil || 0)) continue;
      const target = this.world.rooms[base.expandTarget]; base.expandTarget = null; base.expandUntil = 0;
      if (!target) continue;
      const ok = this.world.claimRoom(target, base, base.ownerId);
      if (!ok) continue;
      base.tier = 1 + base.extraRoomIds.length;
      if (base.ownerId === 'player') {
        this.baseTier = base.tier; base.tier = base.tier; this.refreshRoomDerived(); this.saveBunker();
        this.emitFeed(`Base expanded: ${target.name} claimed — Tier ${base.tier} ${expansionInfo(base.tier).name}.`, 'base');
        this.notify(`Expansion complete: ${target.name} is now part of your base. Tier ${base.tier} — ${expansionInfo(base.tier).name}.`, 'good');
        sound.play('upgrade');
      }
    }
  }
  // ============================================================ FIRING PORTS
  portStatus(side, room = this.playerRoom) {
    const sec = room?.wallSides?.[side]; if (!sec) return null;
    const info = nextPortInfo(sec, sec.tier);
    const req = info.need; const cost = req ? discountCostFull(req.cost, this.fortifyDiscount()) : null;
    let gate = null;
    if (info.maxed) gate = 'Maximum port level.';
    else if (info.locked) gate = info.reason || 'Locked';
    return { sec, port: sec.port, info, req, cost, gate, canAfford: cost ? this.canPay(cost) : false };
  }
  installFiringPort(side) {
    const room = this.playerRoom, p = this.player; if (!room?.wallSides?.[side] || !p) return { ok: false, msg: 'Invalid wall.' };
    const st = this.portStatus(side);
    if (st.gate) return { ok: false, msg: st.gate };
    if (!st.canAfford) return { ok: false, msg: `Not enough resources. Need ${costToText(st.cost)}.` };
    this.pay(st.cost);
    this.world.installPort(room, side, st.req.level);
    this.stats.portsInstalled = (this.stats.portsInstalled || 0) + 1; this.stats.wallUpgrades++; sound.play('upgrade');
    this.notify(`${WALL_SIDE_NAMES[side]}: ${st.req.name} installed — bullets and turrets can fire through the aperture.`, 'good');
    this.playerAnim('build', 1.0); this.onPlayerAction('upgrade'); this.saveBunker(); this.addNoise(p.x, p.z, 6, 'player', 'build');
    return { ok: true, port: room.wallSides[side].port };
  }
  // ============================================================ HALLWAY BARRICADES & TRAPS
  startHallPlacement(kind, type) {
    const p = this.player; if (!p || this.state !== 'playing' || p.downed || p.executing) return { ok: false, msg: 'Cannot build right now.' };
    const def = kind === 'trap' ? HALL_TRAPS[type] : HALL_BARRICADES[type]; if (!def) return { ok: false, msg: 'Unknown defense.' };
    if (!this.canPay(def.cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(def.cost)}.` };
    this.cancelPlacement(true);
    const ghost = this._hallGhost(kind, type);
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    this.placement = { hall: { kind, type }, x: p.x + fx * 2.2, z: p.z + fz * 2.2, yaw: 0, valid: false, reason: '' };
    this.ghost = ghost; this.ghostMats = ghost.userData.mats || [];
    this.scene.add(ghost);
    if (this.hud?.modal) this.hud.closeModal();
    if (this.input) { this.input.firePressed = false; this.input.fireHeld = false; }
    this._validatePlacement();
    this.notify(kind === 'trap' ? `Placing ${def.name} — aim at a hallway floor cell, then confirm.` : `Placing ${def.name} — aim at a hallway cell; it blocks the passage ahead of you.`, 'info', 3000);
    return { ok: true };
  }
  _hallGhost(kind, type) {
    const g = new THREE.Group(); const mats = [];
    const mk = (sx, sy, sz, y) => { const m = new THREE.MeshStandardMaterial({ color: 0x2f9e5f, emissive: 0x2f9e5f, emissiveIntensity: 0.5, transparent: true, opacity: 0.55, depthWrite: false }); m._cloned = true; mats.push(m); const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); mesh.position.y = y; g.add(mesh); return mesh; };
    if (kind === 'trap') mk(0.72, 0.14, 0.72, 0.07);
    else { const def = HALL_BARRICADES[type]; const cellW = this.world?.CELL || 3; mk(cellW - 0.12, def?.height || 1.5, 0.24, (def?.height || 1.5) / 2); }
    g.userData.mats = mats;
    return g;
  }
  _validateHallPlacement(pl) {
    const w = this.world, p = this.player; if (!w || !pl) return false;
    const x = pl.x, z = pl.z; const cell = w.cellAt(x, z);
    const setGhost = (ok, px, pz, yaw = 0) => {
      pl.valid = ok;
      if (this.ghost) { this.ghost.position.set(px, 0.03, pz); this.ghost.rotation.y = yaw; const col = ok ? 0x2f9e5f : 0xb3362b; for (const m of this.ghostMats) { m.emissive.setHex(col); m.color.setHex(col); } }
      return ok;
    };
    if (cell < 0 || w.reg[cell] !== 0) { pl.reason = 'Hallway defenses must be placed in a shared hallway cell.'; return setGhost(false, x, z); }
    if (pl.hall.kind === 'trap') {
      const c = w.cellCenter(cell);
      const mine = w.hallTraps.filter(t => t.armed && t.ownerId === 'player').length;
      let ok = !w.trapAtCell(cell); let reason = ok ? '' : 'There is already a trap in this cell.';
      if (ok && mine >= this.maxHallTraps) { ok = false; reason = `Hallway trap limit reached (${this.maxHallTraps}).`; }
      if (ok && w.barricades.some(b => !b.broken && (b.a === cell || b.b === cell))) { ok = false; reason = 'A barricade blocks this cell.'; }
      pl.x = c.x; pl.z = c.z; pl.cell = cell; pl.reason = reason;
      return setGhost(ok, c.x, c.z);
    }
    // barricade: block the boundary between this hallway cell and the next cell in the direction the player is aiming
    const dx = x - p.x, dz = z - p.z; let ox = 0, oy = 0;
    if (Math.abs(dx) >= Math.abs(dz)) ox = Math.sign(dx) || 1; else oy = Math.sign(dz) || 1;
    const c = w.cellCenter(cell);
    const gx = cell % w.C + ox, gy = Math.floor(cell / w.C) + oy;
    const nb = w.inGrid(gx, gy) ? gy * w.C + gx : -1;
    const a = c, b = nb >= 0 ? w.cellCenter(nb) : null;
    const mx = b ? (a.x + b.x) / 2 : a.x, mz = b ? (a.z + b.z) / 2 : a.z;
    pl.x = mx; pl.z = mz; pl.edge = { a: cell, b: nb };
    let ok = nb >= 0 && w.reg[nb] === 0 && !w.edgeDoor(cell, nb) && !w.edgeBarricade(cell, nb);
    let reason = ok ? '' : 'A barricade must sit across a clear hallway passage.';
    const mine = w.barricades.filter(bc => !bc.broken && bc.ownerId === 'player').length;
    if (ok && mine >= this.maxBarricades) { ok = false; reason = `Barricade limit reached (${this.maxBarricades}).`; }
    pl.reason = reason;
    return setGhost(ok, mx, mz, ox ? Math.PI / 2 : 0);
  }
  _confirmHallPlacement(pl) {
    const p = this.player, w = this.world; if (!p || !w || !pl.hall) return;
    if (!this._validateHallPlacement(pl)) { this.notify(pl.reason || 'Invalid position.', 'warn'); sound.play('empty', { volume: 0.5 }); return; }
    const kind = pl.hall.kind, type = pl.hall.type;
    const def = kind === 'trap' ? HALL_TRAPS[type] : HALL_BARRICADES[type];
    if (!def) return;
    if (!this.canPay(def.cost)) { this.notify(`Not enough resources. Need ${costToText(def.cost)}.`, 'warn'); return; }
    this.pay(def.cost);
    if (kind === 'trap') { const tr = w.placeHallTrap(type, pl.x, pl.z, pl.cell, 'player', def); if (!tr) { this.notify('Cannot place there.', 'warn'); return; } }
    else { const bc = w.placeBarricade(type, pl.edge.a, pl.edge.b, 'player', def); if (!bc) { this.notify('Cannot place there.', 'warn'); return; } }
    this.placement = null; this._disposeGhost();
    this.stats.hallDefenses = (this.stats.hallDefenses || 0) + 1;
    sound.play('upgrade', { volume: 0.7 }); this.notify(`${def.name} deployed in the hallway.`, 'good');
    this.onPlayerAction('build'); this.addNoise(p.x, p.z, 4, 'player', 'door');
  }
  updateHallTraps(dt) {
    if (!this.world) return; const now = this.time;
    for (const tr of this.world.hallTraps) {
      if (!tr.armed || now < (tr.at || 0)) continue;
      const def = HALL_TRAPS[tr.kind]; if (!def) continue;
      for (const a of this.getActors()) {
        if (!a.alive || a.id === tr.ownerId) continue;
        if (tr.ownerId !== 'player') { const owner = this.npcs.find(n => n.id === tr.ownerId); if (owner && owner.isAlly && owner.isAlly(a.id)) continue; }
        if (Math.hypot(a.x - tr.x, a.z - tr.z) > 0.95) continue;
        const isPlayerTrap = tr.ownerId === 'player';
        const src = { id: tr.ownerId, name: def.name };
        tr.at = now + 6;
        if (def.kind === 'shock') { this.damageActor(a, def.dmg, src, { trap: true, weaponName: def.name }); if (a.alive) a.slowUntil = Math.max(a.slowUntil || 0, now + def.slow); this.spawnImpact({ x: a.x, y: 0.4, z: a.z }, 'blood'); }
        else if (def.kind === 'snare') { a.slowUntil = Math.max(a.slowUntil || 0, now + def.slow); }
        this.addNoise(tr.x, tr.z, def.kind === 'noise' ? 16 : 11, tr.ownerId, 'trap');
        if (def.kind === 'alarm' || def.kind === 'sensor' || def.kind === 'noise') {
          if (isPlayerTrap) { if (a.id !== 'player') { this.scanUntil = Math.max(this.scanUntil, now + 5); this.notify(`${def.name} triggered by ${a.name}!`, 'good'); } }
          else if (a.id === 'player') this.notify(`Hostile ${def.name.toLowerCase()} triggered! They know where you are.`, 'warn');
        }
        if (tr.ownerId !== 'player') {
          const owner = this.npcs.find(n => n.id === tr.ownerId);
          if (owner && a.id === 'player') { owner.alerted = true; owner.alert = 1; if (owner.mode !== 'combat' && owner.mode !== 'breach') owner.startInvestigate(tr.x, tr.z, a, now); }
        }
        sound.play('trap', { volume: 0.4 });
        this.emitFeed(`${def.name} triggered by ${a.id === 'player' ? 'you' : a.name}.`, a.id === 'player' ? 'warn' : 'base');
        break;
      }
    }
  }
  damageBarricade(bc, amount, source, opts = {}) {
    if (!bc || bc.broken) return 0;
    const def = HALL_BARRICADES[bc.kind] || { bulletRes: 0.6 };
    let dmg = amount * (opts.ranged ? (def.bulletRes ?? 0.6) : opts.explosive ? 1.5 : 1);
    dmg = Math.max(1, dmg);
    bc.hp = Math.max(0, bc.hp - dmg); this.world.refreshBarricade(bc);
    const srcId = source?.id || source || 'world';
    if (bc.hp <= 0) {
      bc.broken = true; this.world.refreshBarricade(bc); sound.play('door', { volume: 0.5 });
      this.emitFeed(`${def.name} destroyed by ${srcId === 'player' ? 'you' : (this.getActor(srcId)?.name || 'unknown')}.`, srcId === 'player' ? 'base' : 'warn');
      if (bc.ownerId === 'player') this.notify(`Hallway barricade destroyed!`, 'bad');
    }
    return dmg;
  }
  repairBarricade(bc) {
    if (!bc || bc.broken) return { ok: false, msg: 'Barricade is destroyed — build a new one.' };
    if (bc.ownerId !== 'player') return { ok: false, msg: 'Not your barricade.' };
    if (bc.hp >= bc.maxHp - 0.5) return { ok: false, msg: 'Barricade is at full health.' };
    const def = HALL_BARRICADES[bc.kind]; const cost = hallRepairCost(def, (bc.maxHp - bc.hp) / bc.maxHp);
    if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
    this.pay(cost); bc.hp = bc.maxHp; this.world.refreshBarricade(bc); sound.play('door'); this.notify(`${def.name} repaired.`, 'good'); return { ok: true };
  }
  upgradeBarricade(bc) {
    if (!bc || bc.broken) return { ok: false, msg: 'Barricade is destroyed.' };
    if (bc.ownerId !== 'player') return { ok: false, msg: 'Not your barricade.' };
    const def = HALL_BARRICADES[bc.kind]; const cost = barricadeUpgradeCost(def); if (!cost) return { ok: false, msg: 'Already the strongest barricade.' };
    if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
    const keys = HALL_BARRICADE_KEYS; const nextDef = HALL_BARRICADES[keys[keys.indexOf(bc.kind) + 1]]; if (!nextDef) return { ok: false, msg: 'Already the strongest barricade.' };
    this.pay(cost);
    if (bc.mesh) { this.scene?.remove(bc.mesh); }
    bc.broken = true; // remove old edge barrier
    this.world.barricades = this.world.barricades.filter(b => b !== bc);
    const nb = this.world.placeBarricade(nextDef.key, bc.a, bc.b, 'player', nextDef);
    if (nb) { nb.hp = nextDef.hp; this.world.refreshBarricade(nb); }
    sound.play('upgrade'); this.notify(`Barricade upgraded: ${nextDef.name}.`, 'good'); return { ok: true, barricade: nb };
  }
  // ============================================================ PLAYER INTEL (observable behaviour only)
  updateIntel(dt) {
    const p = this.player, I = this.playerIntel; if (!p || !I || !this.world) return;
    if (this.state === 'playing') {
      const sm = (k, target) => { I[k] = (I[k] || 0) + (target - (I[k] || 0)) * Math.min(1, dt * 0.45); };
      const moving = p.moving && p.animSpeed > 0.4;
      const sprinting = moving && p.sprinting;
      const inOwn = this.world.regionAt(p.x, p.z) === this.playerRoom.id;
      sm('sprint', sprinting ? 1 : 0); sm('crouch', p.stance === 'crouch' ? 1 : 0); sm('prone', p.stance === 'prone' ? 1 : 0);
      sm('rushing', (sprinting && !inOwn) ? 1 : 0.15); sm('camping', (inOwn && !moving) ? 1 : 0);
      sm('lowHealth', p.health / p.maxHealth < 0.42 ? 1 : 0); sm('raiding', (!inOwn && this.world.regionAt(p.x, p.z) > 0) ? 1 : 0);
    }
    if (this.time - (this._intelAt || 0) < 1) return; this._intelAt = this.time;
    I.samples += 1;
    const ds = I.shots - (I._lastShots || 0); I._lastShots = I.shots;
    const sm = (k, target) => { I[k] = (I[k] || 0) + (target - (I[k] || 0)) * 0.16; };
    sm('shotRate', ds > 0 ? 1 : 0);
    const rooms = this.baseRooms('player');
    let ws = 0, wsN = 0, doors = 0, turrets = 0;
    for (const r of rooms) { for (const side of WALL_SIDES) { ws += r.wallSides[side].tier; wsN++; } doors += r.door.level; turrets += r.furniture.filter(f => f.type === 'turret' && !f.disabled).length; }
    sm('wallAvg', wsN ? ws / wsN : 1); sm('doorAvg', doors); sm('turretAvg', turrets);
    I.lastUpdate = this.time; this.playerSummary = summarizeIntel(I);
  }
  playerIntelSummary() { return this.playerSummary || (this.playerSummary = summarizeIntel(this.playerIntel)); }

  // ============================================================ AUTO DEFENCES
  updateAutoDefenses(dt) {
    const now = this.time, fx = this.skillFx, rooms = this.world.rooms, p = this.player;
    for (const room of rooms) {
      if (!room) continue;
      const isOwn = room.ownerId === 'player';
      const buffs = isOwn ? (this.ownBuffs || {}) : room.buffs;
      if (!buffs) continue;
      const powered = room.powered || {};
      for (const item of room.furniture) {
        if (!item) continue;
        const s = this.world.furniturePos(room, item);
        if (item.type === 'generator' || item.type === 'storage' || (FURNITURE_PROD[item.type] && !FURNITURE[item.type].bench)) {
          continue; // production is handled by updateProduction()
        } else if (item.type === 'turret') {
          this.updateTurret(room, item, s, buffs, powered, isOwn, dt, now);
        } else if (item.type === 'trap') {
          this.updateTrap(room, item, s, buffs, isOwn, now);
        } else if (item.type === 'security') {
          if (!powered[item.id] || item.on === false) continue;
          room._secCheckAt = room._secCheckAt ?? 0;
          if (now < room._secCheckAt) continue;
          room._secCheckAt = now + 0.5;
          if (isOwn) {
            // alarm if a hostile is inside the room
            for (const n of this.npcs) {
              if (!n.alive) continue;
              if (this.world.regionAt(n.x, n.z) === room.id) {
                if (!n._alarmAt || now - n._alarmAt > 8) {
                  n._alarmAt = now; sound.play('alarm', { volume: 0.4 });
                  this.notify(`Security alarm: ${n.name} is inside your room!`, 'bad'); this.emitFeed(`Intruder alert: ${n.name} in your room`, 'base');
                  const slow = Math.max(0, fx.alarmSlow || 0); if (slow > 0) n.slowUntil = Math.max(n.slowUntil || 0, now + 0.8 + slow);
                  n.alerted = true;
                }
              }
            }
          } else {
            const owner = this.npcs.find(n => n.id === room.ownerId && n.alive);
            if (owner && this.state === 'playing' && this.world.regionAt(p.x, p.z) === room.id && (!room._alarmAt || now - room._alarmAt > 7)) {
              room._alarmAt = now; sound.play('alarm', { volume: 0.35 });
              this.emitFeed(`Alarm triggered in ${room.name}!`, 'warn');
              owner.alerted = true; owner.alert = 1;
              if (owner.mode !== 'combat' && owner.mode !== 'breach') owner.startInvestigate(p.x, p.z, p, now);
            }
          }
        }
      }
    }
  }

  _roomHostiles(room, isOwn) {
    const list = [];
    if (isOwn) {
      for (const n of this.npcs) if (n.alive && this.world.regionAt(n.x, n.z) === room.id) list.push(n);
    } else {
      const owner = this.npcs.find(n => n.id === room.ownerId);
      if (this.player && this.player.alive && this.state === 'playing' && this.world.regionAt(this.player.x, this.player.z) === room.id) list.push(this.player);
      for (const n of this.npcs) {
        if (!n.alive || n.id === room.ownerId) continue;
        if (owner && owner.isAlly(n.id)) continue;
        if (this.world.regionAt(n.x, n.z) === room.id) list.push(n);
      }
    }
    return list;
  }

  _ownerActor(room) { return room?.ownerId === 'player' ? this.player : (this.npcs.find(n => n.id === room?.ownerId && n.alive) || null); }
  _ensureTurretState(item) {
    if (item.ammo == null) {
      item.ammoMax = 18 + (item.level || 1) * 6; item.ammo = item.ammoMax;
      item.maxHp = Math.round(90 * Math.pow(1.45, (item.level || 1) - 1)); item.hp = item.maxHp;
      item.disabled = false; item.reloadAt = 0; item.turretAt = 0;
    }
  }
  turretReload(room, item, isOwn) {
    const cost = { gash: 8, mats: { ammo_parts: 1 } };
    if (isOwn) { if (!this.canPay(cost)) return false; this.pay(cost); }
    else { const owner = this.npcs.find(n => n.id === room.ownerId); if (!owner || !owner.payScaled(cost, 1.0)) return false; }
    item.ammo = item.ammoMax; return true;
  }
  turretHostileList(room, isOwn) {
    const ownerId = room.ownerId; const out = [];
    if (ownerId === 'player') { for (const n of this.npcs) if (n.alive) out.push(n); return out; }
    if (this.player?.alive && this.state === 'playing') out.push(this.player);
    const owner = this.npcs.find(n => n.id === ownerId);
    for (const n of this.npcs) { if (!n.alive || n.id === ownerId) continue; if (owner && owner.isAlly && owner.isAlly(n.id)) continue; out.push(n); }
    return out;
  }
  /** Validate that a turret shot reaches the target without crossing solid geometry (wall port apertures are the only exception). */
  turretShotClear(s, target) {
    const from = { x: s.x, y: 1.32, z: s.z };
    const to = { x: target.x, y: target.id === 'player' ? 1.2 : 1.1, z: target.z };
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z; const dist = Math.hypot(dx, dy, dz); if (dist < 0.2) return { clear: false };
    const dir = new THREE.Vector3(dx / dist, dy / dist, dz / dist);
    const wHit = this.world.raycastWorld(from.x, from.y, from.z, dir, dist - 0.12, {
      penetrate: (wi, t) => {
        const px = from.x + dir.x * t, py = from.y + dir.y * t, pz = from.z + dir.z * t;
        if (this.world.portPass(wi, px, py, pz)) return { pass: true, loss: 0.95 };
        return { pass: false };
      },
    });
    return { clear: wHit.type === 'none' || wHit.t >= dist - 0.35, to, dist };
  }
  findPortTarget(room, s, range, isOwn) {
    const w = this.world; let best = null, bd = Infinity;
    for (const side of WALL_SIDES) {
      const sec = room.wallSides?.[side]; if (!sec?.port || sec.port.open === false || sec.port.hp <= 0) continue;
      const pi = w.portInfo(room, side); if (!pi) continue;
      for (const a of this.turretHostileList(room, isOwn)) {
        if (w.regionAt(a.x, a.z) === room.id) continue;
        const dx = a.x - pi.x, dz = a.z - pi.z; const d = Math.hypot(dx, dz); if (d > range + 0.5 || d < 0.6) continue;
        const dot = (dx * pi.dx + dz * pi.dy) / d; if (dot < 0.55) continue;
        const dT = Math.hypot(a.x - s.x, a.z - s.z); if (dT > range + 3 || dT >= bd) continue;
        if (this.turretShotClear(s, a).clear) { bd = dT; best = a; }
      }
    }
    return best;
  }
  updateTurret(room, item, s, buffs, powered, isOwn, dt, now) {
    const mesh = item.mesh, head = mesh?.userData?.head;
    this._ensureTurretState(item);
    const active = powered[item.id] && item.on !== false && !item.sabotaged && !item.disabled && item.hp > 0;
    if (!active) { if (head) head.rotation.y = dampAngle(head.rotation.y, 0, 4, dt); item.turretTarget = null; return; }
    if (item.ammo <= 0) {
      item.turretTarget = null; if (head) head.rotation.y = dampAngle(head.rotation.y, 0, 3, dt);
      if (now >= (item.reloadAt || 0)) { item.reloadAt = now + 2.6; if (this.turretReload(room, item, isOwn)) { sound.play('reload', { volume: 0.25 }); if (isOwn) this.notify('Sentry Turret reloaded.', 'info', 1200); } }
      return;
    }
    const range = (buffs.turretRange || 9) + (isOwn ? Math.max(0, this.skillFx.turretRange || 0) : 0);
    let best = null, bd = Infinity;
    for (const a of this._roomHostiles(room, isOwn)) {
      const d = Math.hypot(a.x - s.x, a.z - s.z); if (d > range) continue;
      if (!this.world.hasLOS(s.x, s.z, a.x, a.z)) continue;
      if (d < bd) { bd = d; best = a; }
    }
    let viaPort = false;
    if (!best) { const pt = this.findPortTarget(room, s, range, isOwn); if (pt) { best = pt; viaPort = true; bd = Math.hypot(pt.x - s.x, pt.z - s.z); } }
    if (head && best) {
      const dx = best.x - s.x, dz = best.z - s.z;
      const want = Math.atan2(-dx, -dz) - mesh.rotation.y;
      head.rotation.y = dampAngle(head.rotation.y, want, 9, dt);
    } else if (head) head.rotation.y = dampAngle(head.rotation.y, 0, 3, dt);
    if (!best) { item.turretTarget = null; return; }
    item.turretTarget = best.id;
    if (head) {
      const dx = best.x - s.x, dz = best.z - s.z; const want = Math.atan2(-dx, -dz) - mesh.rotation.y;
      let diff = head.rotation.y - want; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > (viaPort ? 0.16 : 0.5)) return;
    }
    const interval = (buffs.turretInterval || 0.8) / (1 + (isOwn ? Math.max(0, this.skillFx.turretRate || 0) : 0));
    if (now < (item.turretAt || 0)) return;
    const shot = this.turretShotClear(s, best);
    if (!shot.clear) { item.turretAt = now + 0.3; return; } // never fire through an intact wall
    item.turretAt = now + interval; item.ammo = Math.max(0, item.ammo - 1);
    let dmg = buffs.turretDmg || 10; if (isOwn) dmg *= 1 + Math.max(0, this.skillFx.turretDmg || 0);
    const from = { x: s.x, y: 1.32, z: s.z };
    this.spawnTracer(from, shot.to, '#ff9c6a', 0.035); this.spawnMuzzleFlash(from, {}, { cat: 'sidearm' }, null, 0.65);
    sound.play('turret', { volume: clamp(1.2 - Math.hypot(this.player.x - s.x, this.player.z - s.z) * 0.03, 0.12, 0.6) });
    const src = isOwn ? { id: 'player', name: 'Sentry Turret' } : { id: room.ownerId || 'defense', name: 'Sentry Turret' };
    this.damageActor(best, dmg, src, { turret: true, pen: 0.2, weaponName: 'Sentry Turret' });
    this.addNoise(s.x, s.z, 8, room.ownerId || 'world', 'gunshot');
    if (best === this.player) this.hud?.flashDamage?.(dmg, 'Sentry Turret');
  }
  damageTurret(room, item, amount, source) {
    if (!item || item.type !== 'turret') return 0; this._ensureTurretState(item);
    if (item.hp <= 0 || item.disabled) return 0;
    item.hp = Math.max(0, item.hp - Math.max(1, amount));
    if (item.hp <= 0) {
      item.disabled = true; item.on = false; if (item.mesh) item.mesh.rotation.z = 0.2;
      if (room.ownerId === 'player') { this.emitFeed('Your Sentry Turret was destroyed!', 'warn'); this.notify('Sentry Turret destroyed — repair or rebuild it.', 'bad'); }
      else { const owner = this.npcs.find(n => n.id === room.ownerId); if (owner) this.emitFeed(`${owner.name}'s sentry turret was destroyed.`, 'info'); }
    }
    return amount;
  }
  repairTurret(item) {
    const room = this.playerRoom; if (!room || !item || item.type !== 'turret') return { ok: false, msg: 'No turret.' }; this._ensureTurretState(item);
    if (item.hp >= item.maxHp && !item.disabled) return { ok: false, msg: 'Turret is at full health.' };
    const frac = clamp((item.maxHp - item.hp) / item.maxHp, 0.15, 1);
    const cost = discountCostFull(scaleCost({ gash: 30, gold: 10, electric: 4, mats: { mech_parts: 1, iron_plate: 1 } }, Math.max(0.2, frac)), this.fortifyDiscount());
    if (!this.canPay(cost)) return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` };
    this.pay(cost); item.hp = item.maxHp; item.disabled = false; item.on = true; if (item.mesh) item.mesh.rotation.z = 0; this.refreshRoomDerived();
    sound.play('upgrade'); this.notify('Sentry Turret repaired.', 'good'); return { ok: true };
  }
  raycastTurrets(origin, dir, maxT, shooterId) {
    let best = null;
    for (const room of this.world.rooms) {
      if (!room || room.ownerId == null || room.ownerId === shooterId) continue;
      for (const item of room.furniture) {
        if (item.type !== 'turret') continue; this._ensureTurretState(item); if (item.hp <= 0 || item.disabled) continue;
        const s = this.world.furniturePos(room, item); const cx = s.x, cy = 0.95, cz = s.z, r = 0.5;
        const ox = origin.x - cx, oy = origin.y - cy, oz = origin.z - cz; const b = ox * dir.x + oy * dir.y + oz * dir.z; const c = ox * ox + oy * oy + oz * oz - r * r; const disc = b * b - c; if (disc < 0) continue;
        let t = -b - Math.sqrt(disc); if (t < 0.05) t = -b + Math.sqrt(disc); if (t < 0.05 || t > maxT) continue;
        if (!best || t < best.t) best = { t, room, item };
      }
    }
    return best;
  }

  updateTrap(room, item, s, buffs, isOwn, now) {
    const mesh = item.mesh, base = mesh?.userData?.base;
    const cooldown = (buffs.trapCooldown || 14) * (isOwn ? Math.max(0.4, 1 + Math.min(0, this.skillFx.trapCooldown || 0)) : 1);
    if (now < (item.trapAt || 0)) { if (base) base.visible = false; return; }
    if (base) base.visible = item.on !== false;
    if (item.on === false) return;
    const targets = this._roomHostiles(room, isOwn);
    for (const a of targets) {
      const d = Math.hypot(a.x - s.x, a.z - s.z); if (d > 1.0) continue;
      let dmg = buffs.trapDmg || 30; if (isOwn) dmg *= 1 + Math.max(0, this.skillFx.trapDmg || 0);
      const src = isOwn ? { id: 'player', name: 'Bear Trap' } : { id: 'defense', name: 'Bear Trap' };
      item.trapAt = now + cooldown; if (base) base.visible = false;
      sound.play('trap', { volume: clamp(1.3 - Math.hypot(this.player.x - s.x, this.player.z - s.z) * 0.035, 0.15, 0.8) });
      this.spawnImpact({ x: a.x, y: 0.3, z: a.z }, 'blood'); this.addShake(0.2);
      this.damageActor(a, dmg, src, { trap: true, pen: 0.25, weaponName: 'Bear Trap' });
      if (a.alive) a.slowUntil = now + (buffs.trapSlow || 2);
      if (isOwn) { this.emitFeed(`Bear Trap snapped on ${a.name}`, 'kill'); this.notify(`Bear Trap hit ${a.name} for ${Math.round(dmg)}.`, 'good'); }
      else { this.notify(`A bear trap snaps shut on your leg! (-${Math.round(dmg)} HP, slowed)`, 'bad'); }
      this.addNoise(s.x, s.z, 10, isOwn ? 'player' : 'defense', 'trap');
      break;
    }
  }

  // ============================================================ HIRED STAFF: WORKERS & GUARDS
  staffCaps() {
    let workerCap = 0, guardCap = 0;
    for (const r of this.baseRooms('player')) for (const it of r.furniture) {
      if (it.type !== 'recruitment_desk') continue;
      const st = furnitureStats('recruitment_desk', it.level);
      workerCap += st.workerCap || 0; guardCap += st.guardCap || 0;
    }
    return { workerCap: Math.max(0, Math.round(workerCap)), guardCap: Math.max(0, Math.round(guardCap)) };
  }
  staffCount(kind) { return this.staff.filter(s => s.alive && s.kind === kind).length; }
  /** Cost of the next hire. Each living crew member of that kind makes the next one 25% more expensive. */
  staffCost(kind) {
    const base = kind === 'guard' ? { gash: 80, gold: 35, electric: 8, mats: { ammo_parts: 2 } } : { gash: 60, gold: 20, mats: { scrap: 4 } };
    return scaleCost(base, 1 + this.staffCount(kind) * 0.25);
  }
  hireStaff(kind) {
    const isGuard = kind === 'guard'; const caps = this.staffCaps();
    if (caps.workerCap <= 0 && caps.guardCap <= 0) return { ok: false, msg: 'Build a Recruitment Desk first.' };
    const cap = isGuard ? caps.guardCap : caps.workerCap;
    const have = this.staffCount(isGuard ? 'guard' : 'worker');
    if (have >= cap) return { ok: false, msg: `Recruitment Desk is full (${have}/${cap}). Upgrade the desk for more staff.` };
    const cost = this.staffCost(isGuard ? 'guard' : 'worker');
    if (!this.canPay(cost)) { sound.play('deny'); return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` }; }
    this.pay(cost);
    const s = this.spawnStaff(isGuard ? 'guard' : 'worker');
    if (!s) return { ok: false, msg: 'Cannot hire right now.' };
    sound.play('upgrade');
    this.notify(isGuard ? `${s.name} hired — posted in the hallway to shoot enemies.` : `${s.name} hired — going to an open bench.`, 'good');
    this.emitFeed(`${s.name} joined your crew.`, 'base');
    return { ok: true, staff: s };
  }
  spawnStaff(kind) {
    const room = this.playerRoom, w = this.world; if (!room || !w) return null;
    const isGuard = kind === 'guard';
    this._staffNames = this._staffNames || { worker: 0, guard: 0 };
    this._staffNames[kind] = (this._staffNames[kind] || 0) + 1;
    const name = `${isGuard ? 'Guard' : 'Worker'} ${this._staffNames[kind]}`;
    const look = isGuard
      ? { top: 'tactical', clothColor: 'navy', pantsColor: 'black', armor: 'none', backpack: 'tactical', mask: 'none', headgear: 'helmet', skin: 'tan', hairStyle: 'Buzz Cut', hairColor: 'black', facialHair: 'Clean Shaven', gloves: 'tactical', boots: 'black' }
      : { top: 'flannel', clothColor: 'olive', pantsColor: 'khaki', armor: 'none', backpack: 'none', mask: 'none', headgear: 'cap', skin: 'brown', hairStyle: 'Short Crop', hairColor: 'brown', facialHair: 'Clean Shaven', gloves: 'leather', boots: 'brown' };
    const s = {
      id: 'staff' + (++this._staffSeq), kind, name, team: 'player', friendly: true, alive: true, stance: 'stand', height: 1.8,
      health: isGuard ? 90 : 50, maxHealth: isGuard ? 90 : 50, armor: 0, maxArmor: isGuard ? 60 : 0, hurtT: 0,
      x: 0, z: 0, faceYaw: room.baseYaw, walkSpeed: 0, path: null, pathIdx: 0, pathGoal: null, stuckT: 0, thinkAt: 0, repathAt: 0, workAt: 0, arriveAt: 0,
      fireAt: 0, shots: 0, targetId: null, benchId: null, status: isGuard ? 'On guard' : 'Looking for a bench', look, ch: null,
    };
    if (isGuard) {
      const post = this.guardPost();
      s.x = post.x; s.z = post.z; s.faceYaw = post.yaw;
    } else {
      const desk = room.furniture.find(f => f.type === 'recruitment_desk');
      const dp = desk ? w.furniturePos(room, desk) : w.roomLocal(room, 0, room.depth * 0.52);
      let sx = dp.x, sz = dp.z + 0.9;
      if (!w.canStandAt(sx, sz, s, 0.34, true)) { const c = w.roomLocal(room, 0, room.depth * 0.52); sx = c.x; sz = c.z; }
      s.x = sx; s.z = sz; s.faceYaw = room.baseYaw;
    }
    s.ch = buildCharacter(look);
    if (isGuard) { setCharacterWeapon(s.ch, buildWeaponMesh(makeWeapon('pistol', 1))); s.ch.weaponWeight = 1; }
    s.ch.root.position.set(s.x, 0, s.z); s.ch.root.rotation.y = s.faceYaw;
    if (this.quality === 'high') s.ch.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(s.ch.root);
    this.staff.push(s);
    if (!isGuard) this.ensureWorkerBench(s);
    return s;
  }
  killStaff(s, source) {
    if (!s || !s.alive) return;
    s.alive = false; s.health = 0;
    if (s.ch) { s.ch.dead = true; if (this.scene) this.scene.remove(s.ch.root); }
    const label = this._sname(source, 'Unknown');
    this.emitFeed(`${s.name} was killed by ${label}.`, 'warn');
    this.notify(`${s.name} was killed. Hire a replacement at the Recruitment Desk.`, 'bad');
  }
  /** Hallway post near your room door, different for each guard. */
  guardPost() {
    const w = this.world, room = this.playerRoom; if (!w || !room) return { x: 0, z: 0, yaw: 0 };
    const dp = w.roomDoorOutsidePoint(room);
    const taken = new Set(this.staff.filter(s => s.alive && s.kind === 'guard').map(s => w.cellAt(s.x, s.z)));
    let best = null, bd = Infinity;
    for (let c = 0; c < w.reg.length; c++) {
      if (w.reg[c] !== 0 || taken.has(c)) continue;
      if (w.trapAtCell && w.trapAtCell(c)) continue;
      if (w.barricades.some(b => !b.broken && (b.a === c || b.b === c))) continue;
      const cell = w.cellCenter(c); const d = Math.hypot(cell.x - dp.x, cell.z - dp.z);
      if (d > 8.5) continue;
      if (d < bd) { bd = d; best = { x: cell.x, z: cell.z }; }
    }
    if (!best) best = { x: dp.x, z: dp.z };
    const dx = best.x - room.doorInfo.mid.x, dz = best.z - room.doorInfo.mid.z;
    return { x: best.x, z: best.z, yaw: Math.atan2(-dx, -dz) };
  }
  baseFurniture() {
    const out = [];
    for (const r of this.baseRooms('player')) for (const f of r.furniture) out.push({ room: r, item: f });
    return out;
  }
  benchHasWork(entry) {
    if (!entry) return false;
    const { room, item } = entry; const def = FURNITURE[item.type];
    if (!def || !def.bench || item.on === false || item.sabotaged) return false;
    if (def.power > 0 && !(room.powered?.[item.id])) return false;
    if (item.type === 'research_lab') return (item.stock || 0) >= 1 || (room.powered?.[item.id] !== false);
    const disc = clamp(Math.max(0, this.skillFx.craftDiscount || 0), 0, 0.5);
    return (BENCH_RECIPES[item.type] || []).some(r => !(r.research && !this.hasResearch(r.research)) && this.canPay(discountCostFull(r.cost, disc)));
  }
  /** Pick a free bench / research station for a worker and walk them to it. */
  ensureWorkerBench(s) {
    const w = this.world; if (!w) return;
    const all = this.baseFurniture();
    const taken = new Set(this.staff.filter(x => x.alive && x !== s && x.kind === 'worker' && x.benchId).map(x => x.benchId));
    let cur = all.find(({ item }) => item.id === s.benchId);
    if (cur && (taken.has(cur.item.id) || cur.item.on === false || cur.item.sabotaged)) cur = null;
    if (!cur) {
      const cand = all.filter(({ item }) => {
        const def = FURNITURE[item.type];
        if (!def || !def.bench || taken.has(item.id) || item.on === false || item.sabotaged) return false;
        if (item.type === 'research_lab') return true;
        return (BENCH_RECIPES[item.type] || []).length > 0;
      });
      cand.sort((a, b) => (this.benchHasWork(b) ? 1 : 0) - (this.benchHasWork(a) ? 1 : 0));
      cur = cand[0] || null;
    }
    if (!cur) { s.benchId = null; s.path = null; s.status = 'No open bench'; return; }
    s.benchId = cur.item.id; s.benchType = cur.item.type;
    this.moveWorkerToBench(s, cur);
  }
  moveWorkerToBench(s, entry) {
    const w = this.world; if (!w || !entry) return;
    const { room, item } = entry; const p = w.furniturePos(room, item);
    const dx = room.cx - p.x, dz = room.cy - p.z; const dl = Math.hypot(dx, dz) || 1;
    const baseAng = Math.atan2(dz, dx);
    // stand next to the bench, facing the room centre; try nearby spots if furniture or walls block them
    let tx = p.x + dx / dl * 1.15, tz = p.z + dz / dl * 1.15;
    if (!w.canStandAt(tx, tz, s, 0.34)) {
      let found = false;
      for (const r of [1.2, 1.6, 0.9]) {
        for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.2, -2.2, Math.PI]) {
          const a = baseAng + off; const cx2 = p.x + Math.cos(a) * r, cz2 = p.z + Math.sin(a) * r;
          if (w.regionAt(cx2, cz2) === room.id && w.canStandAt(cx2, cz2, s, 0.34)) { tx = cx2; tz = cz2; found = true; break; }
        }
        if (found) break;
      }
    }
    const path = w.findPath(s.x, s.z, tx, tz, s);
    if (path && path.length) { s.path = path; s.pathIdx = 0; s.pathGoal = { x: tx, z: tz }; s.stuckT = 0; }
    else { s.path = [{ x: tx, z: tz }]; s.pathIdx = 0; s.pathGoal = { x: tx, z: tz }; s.stuckT = 0; }
    s.status = `Going to ${FURNITURE[item.type].name}`;
  }
  updateWorker(s, dt, now) {
    const w = this.world; if (!w) return;
    const entry = s.benchId ? this.baseFurniture().find(({ item }) => item.id === s.benchId) : null;
    if (s.benchId && (!entry || entry.item.on === false || entry.item.sabotaged)) { s.benchId = null; s.path = null; }
    if (!s.benchId && now >= (s.thinkAt || 0)) { s.thinkAt = now + 2; this.ensureWorkerBench(s); }
    let moving = 0;
    if (s.path && s.pathIdx < s.path.length) {
      const t = s.path[s.pathIdx]; const dx = t.x - s.x, dz = t.z - s.z; const d = Math.hypot(dx, dz);
      if (d < 0.32) s.pathIdx++;
      else {
        const step = Math.min(d, 1.75 * dt); const bx = s.x, bz = s.z;
        w.moveActor(s, dx / d * step, dz / d * step, 0.32, false);
        const moved = Math.hypot(s.x - bx, s.z - bz);
        if (moved < step * 0.25) {
          s.stuckT = (s.stuckT || 0) + dt;
          if (s.stuckT > 1.6) {
            s.stuckT = 0;
            if (s.pathIdx < s.path.length - 1) s.pathIdx++;
            else { const gp = s.pathGoal; s.path = null; if (gp && w.regionAt(gp.x, gp.z) >= 0) { s.x = gp.x; s.z = gp.z; } }
          }
        } else { s.stuckT = 0; moving = 1; s.faceYaw = Math.atan2(-dx, -dz); }
      }
      if (s.path && s.pathIdx >= s.path.length) s.path = null;
    }
    s.walkSpeed = moving ? 1.75 : 0;
    if (!entry) return;
    const bench = entry.item; const bp = w.furniturePos(entry.room, bench);
    const d = Math.hypot(bp.x - s.x, bp.z - s.z);
    if (s.path) return;
    if (d >= 2.2) {
      if (now >= (s.repathAt || 0)) { s.repathAt = now + 1.5; this.moveWorkerToBench(s, entry); }
      return;
    }
    s.faceYaw = Math.atan2(-(bp.x - s.x), -(bp.z - s.z));
    const def = FURNITURE[bench.type];
    if (def.power > 0 && !(entry.room.powered?.[bench.id])) { s.status = 'No power'; return; }
    if (now < (s.workAt || 0)) { return; }
    s.workAt = now + 8;
    if (bench.type === 'research_lab') {
      if ((bench.stock || 0) >= 1) {
        const n = Math.floor(bench.stock); bench.stock = Math.max(0, bench.stock - n);
        const b = 1 + Math.max(0, this.ownBuffs.researchBonus || 0);
        const q = Math.max(1, Math.round(n * b));
        this.player.research = (this.player.research || 0) + q; this.profile.research.points = this.player.research;
        s.status = `Collected +${q} RESEARCH`;
        this.notify(`${s.name} collected +${q} RESEARCH from the Research Laboratory.`, 'loot');
        this.emitFeed(`${s.name} collected ${q} research.`, 'base');
        this.hud?.resourceFlash?.(); sound.play('pickup', { volume: 0.4 });
      } else { s.status = 'Waiting for research data'; }
      return;
    }
    const recipes = BENCH_RECIPES[bench.type] || [];
    if (!recipes.length) { s.status = `${def.name}: nothing to build`; return; }
    const disc = clamp(Math.max(0, this.skillFx.craftDiscount || 0), 0, 0.5);
    for (const r of recipes) {
      if (r.research && !this.hasResearch(r.research)) continue;
      const cost = discountCostFull(r.cost, disc);
      if (!this.canPay(cost)) continue;
      this.pay(cost);
      const st = furnitureStats(bench.type, bench.level);
      const yMult = Math.max(1, st.yieldMult || 1) * (1 + Math.max(0, this.ownBuffs.prodBonus || 0));
      const msg = this.applyBenchOutput(r.out, yMult);
      s.status = `Built ${r.name}`;
      this.notify(`${s.name} built ${r.name}: ${msg}`, 'good');
      this.emitFeed(`${s.name} built ${r.name}.`, 'base');
      this.stats.itemsCrafted++; this.hud?.resourceFlash?.(); sound.play('craft', { volume: 0.45 });
      return;
    }
    s.status = 'Waiting for resources';
  }
  updateGuard(s, dt, now) {
    const w = this.world; if (!w) return;
    const range = 11.5; let best = null, bd = Infinity;
    for (const n of this.npcs) {
      if (!n.alive) continue;
      const d = Math.hypot(n.x - s.x, n.z - s.z);
      if (d > range || d >= bd) continue;
      if (!w.hasLOS(s.x, s.z, n.x, n.z)) continue;
      bd = d; best = n;
    }
    if (best) {
      const dx = best.x - s.x, dz = best.z - s.z;
      s.faceYaw = Math.atan2(-dx, -dz); s.targetId = best.id; s.status = `Shooting ${best.name}`;
      if (now < (s.fireAt || 0)) return;
      s.fireAt = now + 0.95; s.shots++; s.recoilKick = 1;
      const from = { x: s.x, y: 1.36, z: s.z }, to = { x: best.x, y: 1.15, z: best.z };
      this.spawnTracer(from, to, '#ffd9a0', 0.03); this.spawnMuzzleFlash(from, {}, { cat: 'sidearm' }, null, 0.6);
      sound.play('turret', { volume: clamp(1.2 - Math.hypot(this.player.x - s.x, this.player.z - s.z) * 0.03, 0.12, 0.6) });
      this.addNoise(s.x, s.z, 12, 'player', 'gunshot');
      if (Math.random() < 0.78) this.damageActor(best, 15, { id: 'player', name: s.name }, { ranged: true, pen: 0.15, weaponName: 'Guard Pistol' });
    } else {
      s.targetId = null; s.status = 'On guard';
      const dp = this.playerRoom?.doorInfo?.mid;
      if (dp && now >= (s.fireAt || 0)) { const dx = s.x - dp.x, dz = s.z - dp.z; if (Math.hypot(dx, dz) > 0.1) s.faceYaw = Math.atan2(-dx, -dz); }
    }
  }
  updateStaff(dt) {
    if (!this.world || !this.staff.length) return;
    const now = this.time;
    for (const s of this.staff) {
      if (!s.alive) continue;
      if (s.hurtT > 0) s.hurtT = Math.max(0, s.hurtT - dt);
      if (s.recoilKick > 0) s.recoilKick = Math.max(0, s.recoilKick - dt * 5);
      if (s.kind === 'guard') this.updateGuard(s, dt, now); else this.updateWorker(s, dt, now);
      if (s.ch) {
        s.ch.root.position.set(s.x, 0, s.z); s.ch.root.rotation.y = s.faceYaw;
        const aiming = s.kind === 'guard' && !!s.targetId;
        animateCharacter(s.ch, dt, { stance: 'stand', speed: s.kind === 'worker' ? (s.walkSpeed || 0) : 0, aiming, moving: (s.walkSpeed || 0) > 0.2, hitT: s.hurtT || 0, hitDir: s.hitDir || 1, recoil: s.recoilKick || 0, breath: s.hurtT > 0 ? 0.4 : 0 });
      }
    }
  }
  // ---- Armour station in the Firearms Armory: armour yourself and your guards
  _armorLook(amount) { return amount >= 30 ? 'heavy' : amount > 0 ? 'vest' : 'none'; }
  refreshStaffLook(s) {
    if (!s || !s.ch || !this.scene) return;
    this.scene.remove(s.ch.root);
    s.look = { ...s.look, armor: this._armorLook(s.armor || 0) };
    s.ch = buildCharacter(s.look);
    if (s.kind === 'guard') { setCharacterWeapon(s.ch, buildWeaponMesh(makeWeapon('pistol', 1))); s.ch.weaponWeight = 1; }
    s.ch.root.position.set(s.x, 0, s.z); s.ch.root.rotation.y = s.faceYaw;
    if (this.quality === 'high') s.ch.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(s.ch.root);
  }
  hasArmory() { return !!this.baseRooms('player').some(r => r.furniture.some(f => f.type === 'armory')); }
  armourSelfCost() { return discountCostFull({ gash: 25, gold: 8, mats: { scrap: 4 } }, this.buildDiscount()); }
  armourGuardsCost() {
    const need = this.staff.filter(s => s.alive && s.kind === 'guard' && (s.armor || 0) < s.maxArmor - 0.5);
    if (!need.length) return null;
    const unit = discountCostFull({ gash: 20, gold: 6, mats: { scrap: 3 } }, this.buildDiscount());
    const out = { mats: {} };
    for (const [k, v] of Object.entries(unit)) {
      if (k === 'mats') { for (const [mk, mv] of Object.entries(v)) out.mats[mk] = mv * need.length; }
      else out[k] = v * need.length;
    }
    return out;
  }
  armourSelf() {
    if (!this.hasArmory()) { sound.play('deny'); return { ok: false, msg: 'Build a Firearms Armory first.' }; }
    const p = this.player; if (!p) return { ok: false, msg: 'No player.' };
    if (p.armor >= p.maxArmor - 0.5) { sound.play('deny'); return { ok: false, msg: 'Your armour is already full.' }; }
    const cost = this.armourSelfCost();
    if (!this.canPay(cost)) { sound.play('deny'); return { ok: false, msg: `Not enough resources. Need ${costToText(cost)}.` }; }
    this.pay(cost);
    const before = p.armor || 0; p.armor = Math.min(p.maxArmor, before + 25);
    sound.play('craft'); this.notify(`Armoured yourself: +${Math.round(p.armor - before)} armour (${Math.round(p.armor)}/${p.maxArmor}).`, 'good');
    return { ok: true };
  }
  armourGuards() {
    if (!this.hasArmory()) { sound.play('deny'); return { ok: false, msg: 'Build a Firearms Armory first.' }; }
    const need = this.staff.filter(s => s.alive && s.kind === 'guard' && (s.armor || 0) < s.maxArmor - 0.5);
    if (!need.length) { sound.play('deny'); return { ok: false, msg: this.staffCount('guard') ? 'All guards are fully armoured.' : 'Hire a guard at the Recruitment Desk first.' }; }
    const cost = this.armourGuardsCost();
    if (!cost || !this.canPay(cost)) { sound.play('deny'); return { ok: false, msg: `Not enough resources. Need ${costToText(cost || {})}.` }; }
    this.pay(cost);
    for (const g of need) { const before = g.armor || 0; g.armor = Math.min(g.maxArmor, before + 25); this.refreshStaffLook(g); }
    sound.play('craft'); this.notify(`Armoured ${need.length} guard${need.length > 1 ? 's' : ''}: +25 armour each.`, 'good');
    return { ok: true };
  }

  // ============================================================ DETECTION
  updateDetection(dt) {
    let max = 0;
    if (this.state === 'playing' && this.player.alive) {
      const p = this.player;
      for (const n of this.npcs) {
        if (!n.alive) continue;
        const dx = p.x - n.x, dz = p.z - n.z, d = Math.hypot(dx, dz);
        let range = 14.5 + n.skill * 5.5; if (p.stance === 'crouch') range *= 0.72; else if (p.stance === 'prone') range *= 0.5;
        if (d > range * 1.3) continue;
        if (!this.world.hasLOS(n.x, n.z, p.x, p.z)) continue;
        if (n.alerted && n.target === p) { max = 1; break; }
        const fx = -Math.sin(n.faceYaw), fz = -Math.cos(n.faceYaw); const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
        if (dot > 0.25 || d < 2.6) max = Math.max(max, clamp(1 - d / range + 0.25, 0.12, 0.92));
        else if (n.alert > 0.5) max = Math.max(max, clamp(1 - d / range + 0.1, 0.05, 0.6));
      }
    }
    this.exposure = lerp(this.exposure || 0, max, 1 - Math.exp(-6 * dt));
    if (this.player) this.player.spotted = max > 0.95;
  }
  isPlayerSpotted() { return this.npcs.some(n => n.alive && n.alerted && n.target === this.player); }

  // ============================================================ FX
  setupFx() {
    const scene = this.scene;
    const fx = { tracers: [], parts: [], muzzleLights: [], flashes: [], partIdx: 0, tracerIdx: 0, flashIdx: 0, muzzleIdx: 0 };
    const tGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#ffd9a0', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
      const mesh = new THREE.Mesh(tGeo, mat); mesh.visible = false; mesh.frustumCulled = false; scene.add(mesh);
      fx.tracers.push({ mesh, life: 0, maxLife: 0.055 });
    }
    const pGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 70; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      const mesh = new THREE.Mesh(pGeo, mat); mesh.visible = false; mesh.frustumCulled = false; scene.add(mesh);
      fx.parts.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 1, grav: 9.8, baseScale: 0.05 });
    }
    for (let i = 0; i < 2; i++) { const l = new THREE.PointLight('#ffc37a', 0, 10, 2); l.visible = true; scene.add(l); fx.muzzleLights.push({ light: l, life: 0, maxLife: 0.08, base: 0 }); }
    const fGeo = new THREE.SphereGeometry(0.5, 8, 5);
    for (let i = 0; i < 5; i++) { const m = new THREE.MeshBasicMaterial({ color: '#ffd08a', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }); const mesh = new THREE.Mesh(fGeo, m); mesh.visible = false; scene.add(mesh); fx.flashes.push({ mesh, life: 0, maxLife: 0.055 }); }
    const exLight = new THREE.PointLight('#ff9a4a', 0, 20, 2); scene.add(exLight);
    const exMesh = new THREE.Mesh(fGeo, new THREE.MeshBasicMaterial({ color: '#ffb25e', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })); exMesh.visible = false; scene.add(exMesh);
    fx.explosion = { light: exLight, mesh: exMesh, life: 0, maxLife: 0.32 };
    this.fx = fx;
  }
  spawnTracer(from, to, color = '#ffd9a0', width = 0.03) {
    const fx = this.fx; if (!fx) return;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, len = Math.hypot(dx, dy, dz); if (len < 0.08) return;
    const tr = fx.tracers.find(t => t.life <= 0) || fx.tracers[(fx.tracerIdx++) % fx.tracers.length];
    tr.mesh.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    tr.mesh.lookAt(to.x, to.y, to.z); tr.mesh.scale.set(width, width, len); tr.mesh.material.color.set(color); tr.mesh.material.opacity = 0.9; tr.mesh.visible = true;
    tr.life = tr.maxLife;
  }
  spawnMuzzleFlash(pos, stats, def, source, scale = 1) {
    const fx = this.fx; if (!fx) return;
    const ml = fx.muzzleLights[(fx.muzzleIdx++) % fx.muzzleLights.length];
    ml.light.position.set(pos.x, pos.y + 0.05, pos.z); ml.life = 0.075; ml.maxLife = 0.075; ml.base = (source === this.player ? 85 : 50) * scale; ml.light.intensity = ml.base;
    const fl = fx.flashes[(fx.flashIdx++) % fx.flashes.length];
    const big = def?.cat === 'shotgun' || def?.cat === 'launcher';
    fl.mesh.position.set(pos.x, pos.y, pos.z); fl.mesh.scale.setScalar((big ? 0.42 : 0.24) * scale * (0.8 + Math.random() * 0.5));
    fl.mesh.material.color.set(def?.cat === 'launcher' ? '#ffbb66' : '#ffd79a'); fl.mesh.visible = true; fl.life = 0.055;
  }
  spawnCasing(pos, yaw) {
    const fx = this.fx; if (!fx) return;
    const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };
    this.spawnParticle(pos.x, pos.y - 0.05, pos.z, right.x * rand(1.2, 2.4) + rand(-0.4, 0.4), rand(1.2, 2.2), right.z * rand(1.2, 2.4) + rand(-0.4, 0.4), '#c9a250', 0.7, 9.8, 0.035, 0.016);
  }
  spawnImpact(point, kind = 'wall') {
    if (!point) return;
    const col = IMPACT_COLORS[kind] || '#ffd28a';
    const n = kind === 'blood' ? 6 : kind === 'wall' ? 4 : 4;
    for (let i = 0; i < n; i++) {
      const sp = kind === 'blood' ? 2.2 : 3.2;
      this.spawnParticle(point.x, point.y, point.z, rand(-1, 1) * sp, rand(-0.4, 1.4) * sp, rand(-1, 1) * sp, col, rand(0.25, 0.5), kind === 'blood' ? 14 : 8, kind === 'blood' ? rand(0.05, 0.1) : rand(0.03, 0.06), 0.02);
    }
    if (kind === 'wall' || kind === 'wood') this.spawnParticle(point.x, point.y, point.z, rand(-0.3, 0.3), rand(0.3, 0.8), rand(-0.3, 0.3), '#8f887c', 0.5, -0.4, 0.09, 0.04);
  }
  spawnParticle(x, y, z, vx, vy, vz, color, life, grav, size, shrink) {
    const fx = this.fx; if (!fx) return;
    let p = fx.parts.find(q => q.life <= 0);
    if (!p) p = fx.parts[(fx.partIdx++) % fx.parts.length];
    p.mesh.position.set(x, y, z); p.mesh.material.color.set(color); p.mesh.visible = true;
    p.vel.set(vx, vy, vz); p.life = life; p.maxLife = life; p.grav = grav; p.baseScale = size; p.shrink = shrink ?? 0.02;
    p.mesh.scale.setScalar(size); p.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
  }
  spawnExplosionFxVisual(x, y, z, radius) { this.fxExplosion(x, y, z, radius); }
  fxExplosion(x, y, z, radius) {
    const fx = this.fx; if (!fx) return;
    fx.explosion.life = fx.explosion.maxLife; fx.explosion.mesh.position.set(x, y + 0.4, z); fx.explosion.mesh.visible = true; fx.explosion.light.position.set(x, y + 0.8, z);
    fx.explosion.mesh.scale.setScalar(1); fx.explosion.light.intensity = 260; fx.explosion.radius = radius;
    for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28, s = rand(2.5, 7); this.spawnParticle(x, y + 0.3, z, Math.cos(a) * s, rand(1, 4.5), Math.sin(a) * s, i % 3 === 0 ? '#ffd27a' : i % 3 === 1 ? '#ff7c3a' : '#6d675f', rand(0.35, 0.75), 9, rand(0.07, 0.16), 0.03); }
    for (let i = 0; i < 6; i++) this.spawnParticle(x + rand(-0.6, 0.6), y + 0.5, z + rand(-0.6, 0.6), rand(-0.6, 0.6), rand(0.6, 1.6), rand(-0.6, 0.6), '#4a4640', rand(0.8, 1.3), -0.3, 0.3, 0.1);
  }
  spawnExplosion(x, y, z, radius) { this.fxExplosion(x, y, z, radius); }
  updateFx(dt) {
    const fx = this.fx; if (!fx) return;
    for (const t of fx.tracers) { if (t.life > 0) { t.life -= dt; t.mesh.material.opacity = Math.max(0, t.life / t.maxLife) * 0.9; if (t.life <= 0) t.mesh.visible = false; } }
    for (const p of fx.parts) {
      if (p.life <= 0) continue; p.life -= dt; if (p.life <= 0) { p.mesh.visible = false; continue; }
      p.vel.y -= p.grav * dt; p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.04) { p.mesh.position.y = 0.04; p.vel.y *= -0.35; p.vel.x *= 0.6; p.vel.z *= 0.6; }
      const sc = p.baseScale * (0.4 + 0.6 * (p.life / p.maxLife)); p.mesh.scale.setScalar(Math.max(0.01, sc));
    }
    for (const m of fx.muzzleLights) { if (m.life > 0) { m.life -= dt; m.light.intensity = Math.max(0, m.life / m.maxLife) * m.base; } else m.light.intensity = 0; }
    for (const f of fx.flashes) { if (f.life > 0) { f.life -= dt; if (f.life <= 0) f.mesh.visible = false; } }
    const ex = fx.explosion;
    if (ex.life > 0) {
      ex.life -= dt; const k = Math.max(0, ex.life / ex.maxLife);
      ex.mesh.scale.setScalar(1 + (1 - k) * (ex.radius || 4) * 1.2); ex.mesh.material.opacity = k * 0.85; ex.light.intensity = k * 260;
      if (ex.life <= 0) { ex.mesh.visible = false; ex.light.intensity = 0; }
    }
  }

  // ============================================================ END / SPECTATE
  checkEnd() {
    if (this.state === 'ended') return;
    const living = this.getActors();
    if (living.length <= 1) {
      if (this.state === 'playing' && this.player.alive) this.endMatch('victory', this.player);
      else if (this.state === 'dead' || this.state === 'spectating') this.endMatch('defeat', living[0] || null);
    }
  }

  startSpectating() {
    if (this.state !== 'dead') return;
    this.state = 'spectating'; this.timeScale = 1; this._specInit = false; this.spectateId = null; this.spectateNext(true);
    this.ui?.closeAll?.(); this.hud?.onSpectate?.(true);
  }
  spectateNext(initial = false) {
    const alive = this.npcs.filter(n => n.alive); if (!alive.length) return;
    let idx = alive.findIndex(n => n.id === this.spectateId); idx = (idx + 1) % alive.length;
    this.spectateId = alive[idx].id; this._specInit = false;
  }
  setTimeScale(n) { this.timeScale = clamp(n, 1, 4); }

  buildEndData(result, winner, extra = {}) {
    const won = result === 'victory';
    const living = this.getActors();
    const placement = won ? 1 : (this.deathPlacement || (living.length + 1));
    const survivorTime = won ? this.time : (this.deathTime || this.time);
    return {
      result, won, winnerName: winner?.name || extra.winnerName || null, killer: extra.killer || this.killerName, placement,
      time: survivorTime, matchTime: this.time, phase: this.phase, map: this.mapDef, difficulty: this.difficulty, stats: this.stats,
      player: this.player, kills: this.player.kills, accuracy: this.player.shotsFired ? (this.stats.shotsHit / this.player.shotsFired) : 0,
      npcs: this.npcs.map(n => ({ name: n.name, alive: n.alive, kills: n.kills, health: n.health, personality: n.personality.name, weapon: weaponDisplayName(n.weapon) })),
      skillPoints: this.profile.skills.points,
    };
  }

  endMatch(result, winner, extra = {}) {
    if (this.state === 'ended') return;
    this.state = 'ended'; this.result = result;
    clearRun();
    const won = result === 'victory';
    const survival = won ? this.time : (this.deathTime || this.time);
    const s = this.profile.stats, p = this.player;
    s.matches++; if (won) s.wins++;
    s.kills += p.kills; s.bestKills = Math.max(s.bestKills || 0, p.kills);
    s.totalSurvival += survival; s.bestTime = Math.max(s.bestTime || 0, survival);
    s.itemsCrafted += this.stats.itemsCrafted; s.furnitureBuilt += this.stats.furnitureBuilt; s.upgrades += this.stats.upgrades;
    s.doorBreaches += this.stats.doorBreaches; s.roomsRaided += this.stats.roomsRaided;
    s.xp += 40 + p.kills * 35 + (won ? 160 : 0) + (this.phase - 1) * 35;
    this.saveBunker();
    saveProfile(this.profile);
    if (this.flashlight) this.flashlight.intensity = 0;
    this.input.clear();
    const data = this.buildEndData(result, winner, extra);
    this.endData = data;
    this.hud?.onSpectate?.(false);
    this.ui?.open('end', data);
  }

  // ============================================================ RUN SAVE / RESUME
  saveRunNow() {
    if (this.state !== 'playing' || !this.player?.alive) return false;
    try { const snap = this.serializeRun(); return snap ? storeRun(snap) : false; }
    catch (err) { console.error('Run save failed', err); return false; }
  }
  serializeRun() {
    const w = this.world, p = this.player;
    if (!w || !p || !this.playerRoom || !this.mapDef || this.state !== 'playing' || !p.alive) return null;
    const roomList = w.rooms.filter(Boolean);
    const rooms = roomList.map(r => ({
      id: r.id, kind: r.kind, ownerId: r.ownerId ?? null, discovered: !!r.discovered, claimed: !!r.claimed, built: !!r.built,
      baseId: r.baseId ?? r.id, extraRoomIds: [...(r.extraRoomIds || [])], tier: r.tier || 1,
      walls: r.ownerId != null && r.wallSides ? Object.fromEntries(WALL_SIDES.map(side => {
        const sec = r.wallSides[side]; if (!sec) return [side, null];
        return [side, { tier: sec.tier || 1, hp: sec.hp, breached: !!sec.breached, port: sec.port ? { level: sec.port.level || 1, hp: sec.port.hp, maxHp: sec.port.maxHp, open: sec.port.open !== false } : null }];
      })) : null,
    }));
    const doors = roomList.filter(r => r.door).map(r => {
      const d = r.door;
      return { roomId: r.id, ownerId: d.ownerId ?? null, level: d.level || 0, hp: d.hp, maxHp: d.maxHp, broken: !!d.broken, opened: !!d.opened, breachedByPlayer: !!d.breachedByPlayer, warnUntil: d.warnUntil || 0 };
    });
    const furniture = roomList.map(r => ({ roomId: r.id, items: r.furniture.map(f => ({
      slot: f.slot, type: f.type, level: f.level || 1, rot: f.rot || 0, on: f.on !== false, sabotaged: !!f.sabotaged,
      px: f.px ?? null, pz: f.pz ?? null, yaw: f.yaw ?? null,
      stock: Number.isFinite(f.stock) ? f.stock : null, stockMax: f.stockMax ?? null, genProgress: f.genProgress || 0, cooldownUntil: f.cooldownUntil || 0, scanUntil: f.scanUntil || 0,
      ammo: f.ammo ?? null, ammoMax: f.ammoMax ?? null, hp: f.hp ?? null, maxHp: f.maxHp ?? null, disabled: f.disabled ?? null, reloadAt: f.reloadAt || 0, turretAt: f.turretAt || 0,
    })) }));
    const containers = roomList.flatMap(r => (r.containers || []).map(cont => {
      const spots = r.containerSpots || [];
      const spot = spots.findIndex(sp => Math.abs(sp.x - cont.x) < 0.05 && Math.abs(sp.z - cont.z) < 0.05);
      return { roomId: r.id, type: cont.type, spot: spot >= 0 ? spot : null, opened: !!cont.opened, openedBy: cont.openedBy ?? null, looted: !!cont.looted, reservedBy: cont.reservedBy ?? null };
    }));
    const barricades = w.barricades.filter(b => !b.broken).map(b => ({ kind: b.kind, a: b.a, b: b.b, ownerId: b.ownerId ?? null, hp: b.hp }));
    const traps = w.hallTraps.filter(t => t.armed).map(t => ({ kind: t.kind, cell: t.cell, ownerId: t.ownerId ?? null, hp: t.hp, at: t.at || 0 }));
    const npcs = this.npcs.map(n => ({
      id: n.id, name: n.name, personalityId: n.personality?.id || 'cautious', skill: n.skill,
      aggression: n.aggression, fear: n.fear, caution: n.caution, look: { ...n.look }, roomId: n.roomId, homePoint: n.homePoint ? { ...n.homePoint } : null,
      x: n.x, z: n.z, faceYaw: n.faceYaw || 0, alive: !!n.alive, hidden: !!n.hidden, downed: !!n.downed, bleedOut: n.bleedOut || 0,
      health: n.health, maxHealth: n.maxHealth, armor: n.armor || 0, resources: { ...(n.resources || {}) }, mats: { ...(n.mats || {}) },
      weapon: n.weapon ? { ...n.weapon, mods: [...(n.weapon.mods || [])] } : null, ammo: { ...(n.ammo || {}) },
      kills: n.kills || 0, aiTier: n.aiTier, ai: { ...(n.ai || {}) }, difficulty: { ...(n.difficulty || {}) },
      alerted: !!n.alerted, alert: n.alert || 0, allyId: n.allyId || null, corpseLooted: !!n.corpseLooted, deadAt: n.deadAt || 0,
      medkits: n.medkits || 0, outOfAmmo: !!n.outOfAmmo, research: n.research || 0,
    }));
    const staff = this.staff.filter(s => s.alive).map(s => ({
      kind: s.kind, name: s.name, health: s.health, maxHealth: s.maxHealth, armor: s.armor || 0, maxArmor: s.maxArmor || 0,
      x: s.x, z: s.z, faceYaw: s.faceYaw || 0, look: { ...s.look }, shots: s.shots || 0,
    }));
    return {
      v: 1, savedAt: Date.now(), mapName: this.mapDef.name,
      opts: { mapId: this.mapDef.id, difficulty: this.difficulty.id, npcCount: this.matchOpts.npcCount, speed: this.matchOpts.speed, bloodHunt: !!this.matchOpts.bloodHunt, mapSize: this.matchOpts.mapSize, roomSize: this.matchOpts.roomSize, resourceDensity: 1, trapDensity: this.trapDensity, mix: { ...(this.matchOpts.mix || {}) }, oneLife: !!this.matchOpts.oneLife },
      roomId: this.playerRoom.id,
      core: { time: this.time, phase: this.phase, livesLeft: this.livesLeft, maxLives: this.maxLives, baseTier: this.baseTier, exposure: this.exposure, scanUntil: this.scanUntil, nextHuntPulseAt: this.nextHuntPulseAt, allianceActive: !!this.allianceActive, resourceMult: this.resourceMult, trapDensity: this.trapDensity, noiseCounter: this.noiseCounter, stats: { ...this.stats }, pointAwards: { ...this.pointAwards } },
      player: {
        x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch, faceYaw: p.faceYaw, health: p.health, maxHealth: p.maxHealth, armor: p.armor || 0, maxArmor: p.maxArmor,
        stamina: p.stamina, maxStamina: p.maxStamina, stance: p.stance, roomId: p.roomId, downed: !!p.downed, inOwnRoom: !!p.inOwnRoom,
        weapons: p.weapons.map(wp => wp ? { ...wp, mods: [...(wp.mods || [])] } : null), stash: (p.stash || []).map(wp => ({ ...wp, mods: [...(wp.mods || [])] })),
        activeSlot: p.activeSlot, ammo: { ...(p.ammo || {}) }, medkits: p.medkits || 0, resources: { ...p.resources }, materials: { ...p.materials },
        research: p.research || 0, flashlight: p.flashlight !== false, fedUntil: p.fedUntil || 0, legHurt: p.legHurt || 0, kills: p.kills || 0, shotsFired: p.shotsFired || 0, stealthKills: p.stealthKills || 0,
      },
      rooms, doors, furniture, containers, barricades, traps, npcs, staff,
      staffMeta: { seq: this._staffSeq || 0, names: { ...(this._staffNames || {}) } },
      worldMeta: { barricadeSeq: w._barricadeSeq || 1, trapSeq: w._trapSeq || 1 },
    };
  }
  applyRunSnapshot(snap) {
    const w = this.world, p = this.player, scene = this.scene;
    if (!snap || !w || !p || !scene) return false;
    const c = snap.core || {};
    this.time = Number.isFinite(c.time) ? c.time : this.time;
    this.phase = c.phase || 1;
    this.livesLeft = Math.max(1, c.livesLeft || 1);
    this.maxLives = Math.max(1, c.maxLives || this.maxLives);
    this.baseTier = c.baseTier || 1;
    this.exposure = c.exposure || 0;
    this.scanUntil = c.scanUntil || 0;
    this.nextHuntPulseAt = c.nextHuntPulseAt || 0;
    this.allianceActive = !!c.allianceActive;
    this.resourceMult = Number.isFinite(c.resourceMult) ? c.resourceMult : this.resourceMult;
    this.trapDensity = Number.isFinite(c.trapDensity) ? c.trapDensity : this.trapDensity;
    this.stats = { ...this.freshStats(), ...(c.stats || {}) };
    this.pointAwards = { ...(c.pointAwards || {}) };
    this.noiseCounter = c.noiseCounter || 1;
    this.noises = []; this.feed = []; this.timeScale = 1;
    this.playerIntel = createIntel(); this._intelAt = 0;

    // ----- wipe generated actors and objects
    for (const n of this.npcs) { try { if (n.ch?.root) scene.remove(n.ch.root); } catch (e) { /* ignore */ } }
    this.npcs = [];
    for (const s of this.staff) { try { if (s.ch?.root) scene.remove(s.ch.root); } catch (e) { /* ignore */ } }
    this.staff = [];
    for (const cont of w.containers) { try { scene.remove(cont.mesh); } catch (e) { /* ignore */ } }
    w.containers = [];
    for (const bc of w.barricades) { try { scene.remove(bc.mesh); } catch (e) { /* ignore */ } }
    w.barricades = [];
    for (const tr of w.hallTraps) { try { scene.remove(tr.mesh); } catch (e) { /* ignore */ } }
    w.hallTraps = [];
    w._barricadeSeq = 1; w._trapSeq = 1;

    const roomsById = {};
    for (const r of w.rooms) {
      if (!r) continue;
      roomsById[r.id] = r;
      for (const f of [...r.furniture]) { try { w.removeFurniture(r, f.slot, false); } catch (e) { /* ignore */ } }
      r.furniture = []; r.slotItems = new Array(MAX_FURNITURE).fill(null); r.containers = []; r.usedContainerSpots = [];
      r.kind = 'neutral'; r.ownerId = null; r.claimed = false; r.discovered = false; r.built = false; r.baseId = r.id; r.extraRoomIds = []; r.tier = 1;
      r.raidedByPlayer = false; r.enteredByPlayer = false; r._wallsBuilt = false; r.buffs = {}; r.powered = {};
      for (const side of WALL_SIDES) {
        const sec = r.wallSides?.[side]; if (!sec) continue;
        if (sec.group) { try { scene.remove(sec.group); } catch (e) { /* ignore */ } sec.group = null; }
        const tier = getWallTier(1);
        sec.tier = 1; sec.maxHp = tier.hp; sec.hp = tier.hp; sec.breached = false; sec.port = null;
      }
      const d = r.door;
      if (d) {
        d.ownerId = null; d.level = 0; d.maxHp = getDoorTier(0).hp; d.hp = d.maxHp; d.broken = false; d.opened = false; d.openTarget = 0; d.openAmt = 0; d.breachedByPlayer = false; d.warnUntil = 0;
        w.updateDoorVisual(d);
      }
      try { w.rebuildColliders(r); } catch (e) { /* ignore */ }
    }

    // ----- rooms, ownership, walls
    for (const rs of (snap.rooms || [])) {
      const r = roomsById[rs.id]; if (!r) continue;
      r.kind = rs.kind || 'neutral'; r.ownerId = rs.ownerId ?? null; r.discovered = !!rs.discovered; r.claimed = !!rs.claimed; r.built = !!rs.built;
      r.baseId = rs.baseId ?? r.id; r.extraRoomIds = Array.isArray(rs.extraRoomIds) ? [...rs.extraRoomIds] : []; r.tier = rs.tier || 1;
      if (r.ownerId != null) {
        w.ensureRoomWalls(r);
        const walls = rs.walls || {};
        for (const side of WALL_SIDES) {
          const ws = walls[side], sec = r.wallSides?.[side]; if (!ws || !sec) continue;
          w.setWallTier(r, side, ws.tier || 1, ws.hp);
          sec.breached = !!ws.breached;
          sec.port = ws.port ? { level: ws.port.level || 1, hp: ws.port.hp, maxHp: ws.port.maxHp, open: ws.port.open !== false } : null;
          w.refreshWallSide(r, side);
        }
      }
    }
    // ----- doors
    for (const ds of (snap.doors || [])) {
      const r = roomsById[ds.roomId], d = r?.door; if (!d) continue;
      const tier = getDoorTier(ds.level || 0);
      d.ownerId = ds.ownerId ?? null; d.level = ds.level || 0; d.maxHp = ds.maxHp || tier.hp;
      d.hp = Math.max(0, Math.min(d.maxHp, ds.hp != null ? ds.hp : d.maxHp));
      d.broken = !!ds.broken || d.hp <= 0; d.opened = !!ds.opened; d.openTarget = d.opened ? 1 : 0; d.openAmt = d.opened ? 1 : 0;
      d.breachedByPlayer = !!ds.breachedByPlayer; d.warnUntil = ds.warnUntil || 0;
      w.updateDoorVisual(d);
    }
    // ----- furniture
    for (const fs of (snap.furniture || [])) {
      const r = roomsById[fs.roomId]; if (!r) continue;
      for (const f of (fs.items || [])) {
        const item = w.addFurniture(r, { type: f.type, level: f.level || 1, rot: f.rot || 0, on: f.on !== false, sabotaged: !!f.sabotaged,
          px: f.px ?? null, pz: f.pz ?? null, yaw: f.yaw ?? null, stock: f.stock != null ? f.stock : undefined, stockMax: f.stockMax != null ? f.stockMax : undefined,
          genProgress: f.genProgress || 0, cooldownUntil: f.cooldownUntil || 0 }, f.slot);
        if (!item) continue;
        if (item.type === 'turret') {
          this._ensureTurretState(item);
          if (f.maxHp != null) item.maxHp = f.maxHp;
          if (f.hp != null) item.hp = Math.min(item.maxHp, f.hp);
          if (f.ammoMax != null) item.ammoMax = f.ammoMax;
          if (f.ammo != null) item.ammo = f.ammo;
          if (f.disabled != null) item.disabled = !!f.disabled;
          item.reloadAt = f.reloadAt || 0; item.turretAt = f.turretAt || 0;
        } else {
          if (f.ammo != null) item.ammo = f.ammo;
          if (f.hp != null) item.hp = f.hp;
          if (f.stock != null) item.stock = f.stock;
          if (f.stockMax != null) item.stockMax = f.stockMax;
        }
        item.scanUntil = f.scanUntil || 0;
      }
    }
    // ----- containers
    for (const cs of (snap.containers || [])) {
      const r = roomsById[cs.roomId]; if (!r) continue;
      const cont = w.addContainer(r, cs.type, cs.spot != null ? cs.spot : null); if (!cont) continue;
      cont.opened = !!cs.opened; cont.openedBy = cs.openedBy ?? null; cont.looted = !!cs.looted; cont.reservedBy = cs.reservedBy ?? null;
      if (cont.opened) w.openContainer(cont, true);
    }
    // ----- hallway barricades and traps
    for (const bs of (snap.barricades || [])) {
      const def = HALL_BARRICADES[bs.kind]; if (!def) continue;
      const bc = w.placeBarricade(bs.kind, bs.a, bs.b, bs.ownerId ?? null, def, bs.hp != null ? bs.hp : null);
      if (bc) w.refreshBarricade(bc);
    }
    for (const ts of (snap.traps || [])) {
      const def = HALL_TRAPS[ts.kind]; if (!def) continue;
      const cc = w.cellCenter(ts.cell);
      const tr = w.placeHallTrap(ts.kind, cc.x, cc.z, ts.cell, ts.ownerId ?? null, def);
      if (tr) { if (ts.hp != null) tr.hp = ts.hp; tr.at = ts.at || 0; }
    }
    w._barricadeSeq = Math.max(1, snap.worldMeta?.barricadeSeq || 1);
    w._trapSeq = Math.max(1, snap.worldMeta?.trapSeq || 1);

    // ----- survivors
    for (const ns of (snap.npcs || [])) {
      const room = roomsById[ns.roomId]; if (!room) continue;
      const pers = PERSONALITIES.find(x => x.id === ns.personalityId) || PERSONALITIES[0];
      const npc = new NPC(this, { id: ns.id, name: ns.name, personality: pers, skill: ns.skill, look: { ...ns.look }, room,
        weapon: { ...ns.weapon, mods: [...(ns.weapon?.mods || [])] }, armor: ns.armor || 0, ai: ns.ai || {}, aiTier: ns.aiTier || 'normal',
        difficulty: { ...(this.difficulty || {}), ...(ns.difficulty || {}) } });
      Object.assign(npc, {
        aggression: ns.aggression ?? npc.aggression, fear: ns.fear ?? npc.fear, caution: ns.caution ?? npc.caution,
        x: ns.x, z: ns.z, faceYaw: ns.faceYaw || 0, alive: ns.alive !== false, hidden: !!ns.hidden, downed: !!ns.downed, bleedOut: ns.bleedOut || 0,
        health: ns.health != null ? ns.health : npc.health, maxHealth: ns.maxHealth || npc.maxHealth,
        armor: ns.armor || 0, resources: { ...(npc.resources || {}), ...(ns.resources || {}) }, mats: { ...(npc.mats || {}), ...(ns.mats || {}) },
        ammo: { ...(ns.ammo || {}) }, kills: ns.kills || 0, aiTier: ns.aiTier || npc.aiTier,
        alerted: !!ns.alerted, alert: ns.alert || 0, allyId: ns.allyId || null, corpseLooted: !!ns.corpseLooted, deadAt: ns.deadAt || 0,
        medkits: ns.medkits || 0, outOfAmmo: !!ns.outOfAmmo, research: ns.research || 0,
        mode: 'room', task: null, path: null, target: null, lastSeen: null, searchContainer: null, stimulus: null, lastAttacker: null,
        thinkAt: this.time + rand(0.2, 1.0), perceiveAt: 0, obsAt: 0, craftAt: 0, hallAt: 0, lastNoiseId: this.noiseCounter,
        nextOutingAt: this.time + rand(1.0, 3.5), ignoreUntil: 0, fleeFrom: null, restUntil: 0,
      });
      if (ns.homePoint) npc.homePoint = { ...ns.homePoint };
      npc.roomId = room.id; npc.ownerRoom = room;
      if (ns.health != null) npc.health = ns.health;
      if (ns.maxHealth) npc.maxHealth = ns.maxHealth;
      if (!npc.alive) { npc.mode = 'dead'; npc.ch.dead = true; npc.downed = false; }
      else if (npc.downed) { npc.mode = 'downed'; npc.stance = 'prone'; npc.ch.dead = false; }
      else { npc.mode = 'room'; npc.downed = false; npc.ch.dead = false; }
      npc.ch.root.position.set(npc.x, 0, npc.z); npc.ch.root.rotation.y = npc.faceYaw;
      if (npc.hidden && npc.ch.root.parent) scene.remove(npc.ch.root);
      this.npcs.push(npc);
    }

    // ----- hired staff
    if (snap.staffMeta) { this._staffSeq = snap.staffMeta.seq || 0; this._staffNames = { worker: 0, guard: 0, ...(snap.staffMeta.names || {}) }; }
    for (const ss of (snap.staff || [])) {
      const s = this.spawnStaff(ss.kind === 'guard' ? 'guard' : 'worker'); if (!s) continue;
      Object.assign(s, { name: ss.name || s.name, alive: true, health: ss.health, maxHealth: ss.maxHealth || s.maxHealth, armor: ss.armor || 0, maxArmor: ss.maxArmor != null ? ss.maxArmor : s.maxArmor,
        x: ss.x, z: ss.z, faceYaw: ss.faceYaw || 0, shots: ss.shots || 0, benchId: null, path: null, pathIdx: 0, pathGoal: null, thinkAt: 0, repathAt: 0, workAt: 0, fireAt: 0 });
      if (ss.look) { s.look = { ...ss.look }; this.refreshStaffLook(s); }
      s.ch.root.position.set(s.x, 0, s.z); s.ch.root.rotation.y = s.faceYaw;
      if (s.kind === 'worker') this.ensureWorkerBench(s);
    }

    // ----- player
    const ps = snap.player || {};
    p.weapons = (Array.isArray(ps.weapons) ? ps.weapons : [null, null, null, null]).map(wp => wp ? { ...wp, mods: [...(wp.mods || [])] } : null);
    p.stash = (ps.stash || []).map(wp => wp ? { ...wp, mods: [...(wp.mods || [])] } : null);
    p.ammo = { ...(ps.ammo || {}) };
    p.resources = { gash: 0, gold: 0, electric: 0, cash: 0, ...(ps.resources || {}) };
    p.materials = { ...emptyMaterials(), ...(ps.materials || {}) };
    p.research = ps.research || 0;
    this.profile.research.points = p.research;
    Object.assign(p, {
      x: ps.x ?? p.x, z: ps.z ?? p.z, yaw: ps.yaw ?? p.yaw, pitch: ps.pitch ?? p.pitch, faceYaw: ps.faceYaw ?? p.faceYaw,
      health: ps.health != null ? ps.health : p.health, maxHealth: ps.maxHealth || p.maxHealth, armor: ps.armor || 0, maxArmor: ps.maxArmor || p.maxArmor,
      stamina: ps.stamina != null ? ps.stamina : p.stamina, maxStamina: ps.maxStamina || p.maxStamina, stance: ps.stance || 'stand',
      roomId: ps.roomId ?? snap.roomId, inOwnRoom: !!ps.inOwnRoom, activeSlot: Math.max(0, Math.min(3, ps.activeSlot || 0)),
      medkits: ps.medkits || 0, flashlight: ps.flashlight !== false, fedUntil: ps.fedUntil || 0, legHurt: ps.legHurt || 0,
      kills: ps.kills || 0, shotsFired: ps.shotsFired || 0, stealthKills: ps.stealthKills || 0,
      alive: true, downed: false, bleedOut: 0, hurtT: 0, resting: false, restEnd: 0, restCash: 0, restAccum: 0, restEarned: 0,
      search: null, executing: null, execT: 0, vault: null, jumpT: -1, landT: 0, yOffset: 0, vy: 0,
      reloading: false, reloadTimer: 0, reloadTotal: 0, reloadStage: 0, reloadApplied: false, burstRemaining: 0, bloom: 0, recoilKick: 0,
      attackT: -1, pendingMelee: false, fireCooldown: 0, swapCooldown: 0, aiming: false, sprinting: false, moving: false, animSpeed: 0,
      invulnerableUntil: this.time + 1.5, interact: null, lastAttacker: null, brokenMsgAt: -10, autoReloadAt: -10, lastCombatTime: -20, lastShotTime: -10,
      stanceLock: 0, staminaLock: 0, medCooldown: 0, breachCooldown: 0, vaultCooldown: 0, hidenTimer: 0,
    });
    if (ps.downed) { p.health = Math.max(25, Math.round(p.maxHealth * 0.35)); p.stance = 'crouch'; }
    if (p.health <= 0) p.health = Math.max(1, Math.round(p.maxHealth * 0.25));
    p.ch.dead = false; p.ch.root.visible = true;
    p.ch.root.position.set(p.x, 0, p.z); p.ch.root.rotation.y = p.faceYaw;
    p.refreshActiveMesh(true);

    this.playerRoom = roomsById[snap.roomId] || roomsById[ps.roomId] || this.playerRoom;
    if (this.playerRoom) p.roomId = this.playerRoom.id;
    this.refreshRoomDerived();
    for (const r of w.rooms) { if (r && r.furniture?.length) w.syncFurnitureState(r, r.ownerId === 'player' ? this.skillFx : {}); }
    this._lastRoomId = -1; this._camInit = false; this._specInit = false; this._runSaveAcc = 0;
    this.state = 'playing';
    this.updateCamera(1);
    this.updateFlashlight();
    return true;
  }

  // ============================================================ STATE SAVE FOR EXIT
  abandonMatch() {
    if (this.state === 'playing' && this.player?.alive) {
      try { this.saveRunNow(); } catch (e) { /* ignore */ }
    }
    if (this.state === 'playing' || this.state === 'dead' || this.state === 'spectating') {
      // Persist partial progress
      saveProfile(this.profile);
    }
    this.state = 'idle'; this.input.clear();
    if (this.flashlight) this.flashlight.intensity = 0;
    sound.stopAmbient();
  }
}

window.__ROTD_GAME_CLASS__ = Game;
