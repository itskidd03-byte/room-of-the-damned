// Real CC0 Quaternius GLB models (see public/models/LICENSES.md) mapped to gameplay objects.
// Each part: m = file under public/models/quaternius/, fit = target size in metres,
// pos = [x, y, z], rot = [rx, ry, rz] in radians, anchor = 'floor' (default) | 'center'.
// The game's furniture front faces -Z; models authored facing +Z use ry = Math.PI.

const T = Math.PI;
const p = (m, fit, pos = [0, 0, 0], ry = 0, extra = {}) => ({ m, fit, pos, rot: [0, ry, 0], ...extra });
const rx = (m, fit, pos = [0, 0, 0], rx = 0, extra = {}) => ({ m, fit, pos, rot: [rx, 0, 0], ...extra });

// A shared wooden workbench base used by most crafting stations. The raw table is 1.94 x 1.15 x 1.94,
// so fitting height 0.86 gives a 1.45 m round table whose top sits at y = 0.86.
const TOP = 0.86;
const benchBase = () => p('house_interior/Table_RoundSmall.glb', { h: 0.86, w: 1.45 }, [0, 0, 0], 0);

// ============================================================ ROOM FURNITURE (33 types)
// Fit rules: one or two matching dimensions keep the real model proportions; single-dimension
// fits (e.g. { w } or { h } or { len }) are used where only one size matters.
export const FURNITURE_MODELS = {
  bed: {
    parts: [
      p('house_interior/Bed_Single.glb', { w: 1.12, d: 2.0 }, [0, 0, 0], 0, { max: 1 }),
      p('house_interior/Bed_Bunk.glb', { w: 1.2, d: 2.02 }, [0, 0, 0], 0, { min: 2, max: 2 }),
      p('house_interior/Bed_King.glb', { d: 2.05 }, [0, 0, 0], 0, { min: 3 }),
    ],
  },
  stove: {
    parts: [
      p('house_interior/Kitchen_Oven.glb', { h: 0.98, d: 0.8 }, [0, 0, 0], T),
      p('survival/Pot.glb', { w: 0.32 }, [-0.06, 0.98, -0.02], 0),
    ],
    indicator: [0.3, 0.62, -0.36], indicatorColor: '#ff8a3a',
  },
  storage: {
    parts: [
      p('house_interior/Shelf_Large.glb', { w: 1.45 }, [0, 0, 0], T),
      p('survival/Backpack.glb', { h: 0.42 }, [-0.34, 0.86, -0.16], 0),
      p('rpg_items/Chest_Closed.glb', { w: 0.34 }, [0.32, 1.28, -0.13], 0),
    ],
  },
  med_station: {
    parts: [
      p('house_interior/Kitchen_Cabinet2.glb', { h: 1.15, d: 0.8 }, [0, 0, 0], T),
      p('survival/FirstAidKit_Hard.glb', { w: 0.56 }, [0, 1.16, 0.0], 0),
    ],
    indicator: [0, 1.62, 0.0],
  },
  armor_stand: {
    parts: [
      p('sci_fi/Props_Crate.glb', { w: 0.62 }, [0, 0, 0], 0),
      p('rpg_items/Armor_Metal.glb', { h: 0.72 }, [0, 0.62, -0.02], T),
      p('medieval_weapons/Sword_2.glb', { len: 0.95 }, [0.56, 0.48, -0.12], 0, { rot: [0, 0, 0.22], anchor: 'center' }),
    ],
    indicator: [0, 1.46, -0.02], indicatorColor: '#ffb347',
  },
  barricade: {
    parts: [
      p('cyberpunk/Fence.glb', { h: 1.2 }, [-0.42, 0, 0.14], 0),
      p('cyberpunk/Fence.glb', { h: 1.2 }, [0.36, 0, 0.14], 0),
      p('survival/WoodLog.glb', { len: 1.15 }, [0.0, 0.14, -0.3], 0.3, { rot: [0, 0.3, 0.08] }),
      p('sci_fi/Props_Crate.glb', { w: 0.52 }, [-0.52, 0, -0.36], 0.3),
      p('sci_fi/Props_Crate.glb', { w: 0.4 }, [0.52, 0, -0.32], 0.5),
    ],
  },
  security: {
    parts: [
      benchBase(),
      p('cyberpunk/Computer_Large.glb', { h: 1.15 }, [0, TOP, 0.06], T, { cloneMats: true }),
    ],
    screenMat: 'Screen',
  },
  turret: {
    parts: [
      p('sci_fi/Props_Base.glb', { w: 0.8 }, [0, 0, 0], 0),
      p('cyberpunk/Turret_GunDouble.glb', { w: 0.95 }, [0, 0.1, 0], T, { cloneMats: true }),
    ],
    indicator: [0, 0.72, -0.3], indicatorColor: '#ff4b4b', screenMat: 'Red',
  },
  trap: {
    parts: [
      p('survival/BearTrap_Open.glb', { len: 0.95 }, [0, 0, 0], T),
    ],
  },
  generator: {
    parts: [
      p('cyberpunk/Tank.glb', { h: 1.08 }, [-0.38, 0, 0.06], 0),
      p('cyberpunk/AC.glb', { w: 0.92, h: 0.72 }, [0.24, 0, 0.08], T),
      p('survival/PropaneTank.glb', { h: 0.64 }, [0.6, 0, -0.12], 0),
    ],
    indicator: [0.24, 0.76, -0.3], screen: [0.24, 0.52, -0.385, 0.2, 0.11],
  },
  // Retro desktop unit from the real pack stands on the left of the procedural ops desk.
  computer: {
    parts: [
      p('cyberpunk/Computer.glb', { h: 0.4 }, [-0.62, 0.79, 0.1], T - 0.22, { cloneMats: true }),
    ],
  },
  scrap_gen: {
    parts: [
      p('sci_fi/Props_Crate.glb', { w: 0.72 }, [0.2, 0, 0.08], 0.3),
      p('survival/GasCan.glb', { h: 0.72 }, [-0.42, 0, 0.0], 0.2),
      p('survival/WoodLog.glb', { len: 0.9 }, [-0.06, 0.05, 0.42], 0.5, { rot: [0, 0.6, 0.1] }),
    ],
    indicator: [0.2, 0.8, -0.3],
  },
  gold_gen: {
    parts: [
      p('sci_fi/Props_Vessel_Tall.glb', { h: 1.35 }, [-0.3, 0, 0.04], 0),
      p('rpg_items/Gold_Ingots.glb', { w: 0.46 }, [0.42, 0, -0.1], 0.4),
      p('survival/Battery_Big.glb', { h: 0.34 }, [0.36, 0, 0.26], 0),
    ],
    indicator: [-0.3, 1.42, 0.04], indicatorColor: '#ffb347',
  },
  processor: {
    parts: [
      p('sci_fi/Props_Vessel.glb', { h: 1.55 }, [-0.3, 0, 0.06], 0),
      p('sci_fi/Props_CrateLong.glb', { w: 1.05 }, [0.38, 0, 0.1], 0.05),
    ],
    indicator: [-0.3, 1.62, 0.06],
  },
  mining_rig: {
    parts: [
      p('sci_fi/Props_Base.glb', { w: 1.2 }, [0, 0, 0], 0),
      p('sci_fi/Props_Laser.glb', { w: 1.65, h: 0.8 }, [0, 0.16, 0], 0),
    ],
    indicator: [0, 0.85, 0.1],
  },
  recycling_plant: {
    parts: [
      p('sci_fi/Props_ContainerFull.glb', { w: 1.25 }, [0, 0, 0.06], T),
      p('survival/Trashcan.glb', { h: 0.82 }, [0.82, 0, 0.08], 0.3),
    ],
    indicator: [0, 0.72, 0.1],
  },
  data_gen: {
    parts: [
      p('sci_fi/Props_ComputerSmall.glb', { h: 1.5 }, [0, 0, 0.04], T),
      p('cyberpunk/Antenna_1.glb', { h: 1.1 }, [0.56, 0, 0.12], 0),
    ],
    indicator: [0.08, 1.56, 0.06], screen: [0.04, 1.18, -0.19, 0.42, 0.24],
  },
  trade_terminal: {
    parts: [
      benchBase(),
      p('cyberpunk/Computer.glb', { h: 0.72 }, [-0.38, TOP, 0.06], T + 0.25),
      p('rpg_items/Gold_Ingots.glb', { w: 0.36 }, [0.42, TOP, -0.02], 0.3),
      p('rpg_items/Gold_Ingots.glb', { w: 0.28 }, [0.2, TOP, 0.2], -0.4),
    ],
    indicator: [0.58, TOP + 0.1, 0.02],
  },
  fab_facility: {
    parts: [
      p('sci_fi/Props_Pod.glb', { h: 1.9 }, [-0.2, 0, 0.04], 0),
      p('sci_fi/Props_Capsule.glb', { h: 0.95 }, [0.72, 0, -0.02], 0),
    ],
    indicator: [-0.2, 1.98, -0.4],
  },

  // ---- workshops ----
  melee_bench: {
    parts: [
      benchBase(),
      rx('medieval_weapons/Axe_Small.glb', { len: 0.62 }, [-0.46, TOP + 0.05, 0.02], -T / 2, { anchor: 'center' }),
      p('medieval_weapons/Hammer_Small.glb', { len: 0.52 }, [0.02, TOP + 0.05, 0], 0, { rot: [T / 2, 0, 0.2], anchor: 'center' }),
      p('medieval_weapons/Sword_2.glb', { len: 1.05 }, [0.68, 0.5, 0.14], 0.3, { rot: [0, 0, 0.3], anchor: 'center' }),
      p('rpg_items/Axe_small.glb', { len: 0.42 }, [0.36, TOP + 0.05, 0.16], 0.6, { rot: [T / 2, 0.6, 0], anchor: 'center' }),
    ],
    indicator: [-0.62, TOP + 0.1, 0.04], indicatorColor: '#ffb347',
  },
  armory: {
    parts: [
      p('sci_fi/Props_Shelf_Tall.glb', { w: 1.55, h: 2.0 }, [0, 0, 0.08], T),
      p('guns/AR_1.glb', { len: 0.72 }, [-0.36, 1.56, -0.12], -T / 2),
      p('guns/Sniper_1.glb', { len: 0.86 }, [0.1, 1.56, -0.12], -T / 2),
      p('guns/SMG_1.glb', { len: 0.58 }, [-0.34, 1.06, -0.12], -T / 2),
      p('guns/Pistol_2.glb', { len: 0.28 }, [0.14, 1.06, -0.12], -T / 2),
      p('guns/Pistol_3.glb', { len: 0.3 }, [0.38, 1.06, -0.12], -T / 2),
      p('guns/Grenade.glb', { h: 0.16 }, [0.44, 0.42, -0.14], 0),
    ],
    indicator: [0.62, 1.84, -0.16],
  },
  // Real bronze gear meshes with a procedural brass gear on the drive plate (see decorateModelFurniture).
  mechanical_bench: {
    parts: [
      p('cyberpunk/Collectible_Gear.glb', { h: 0.42 }, [-0.36, 1.11, 0.04], T, { anchor: 'center', cloneMats: true }),
      p('cyberpunk/Collectible_Gear.glb', { h: 0.28 }, [0.34, 0.9, 0.16], 0.3, { rot: [T / 2, 0.3, 0] }),
      p('survival/Battery_Big.glb', { h: 0.26 }, [0.56, 0.9, 0.08], 0),
      rx('rpg_items/Hammer_Double.glb', { len: 0.46 }, [0.12, 0.94, -0.24], -T / 2, { anchor: 'center' }),
    ],
  },
  foundry: {
    parts: [
      p('sci_fi/Props_Vessel_Tall.glb', { h: 1.55 }, [0.3, 0, 0.1], 0),
      p('sci_fi/Props_CrateLong.glb', { w: 1.15 }, [-0.32, 0, 0.06], T),
      p('rpg_items/Gold_Ingots.glb', { w: 0.38 }, [-0.2, 0.72, 0.04], 0.3),
    ],
    indicator: [0.3, 1.62, 0.1], indicatorColor: '#ff7a2e',
  },
  fab_bench: {
    parts: [
      p('sci_fi/Props_CrateLong.glb', { w: 1.45 }, [0, 0, 0.12], T),
      p('sci_fi/Props_Laser.glb', { w: 1.5, h: 0.85 }, [0, 0.91, -0.06], 0),
      p('sci_fi/Props_Vessel_Short.glb', { h: 0.55 }, [0.86, 0, 0.1], 0),
    ],
    indicator: [0.86, 0.64, 0.1],
  },
  electronics_bench: {
    parts: [
      p('cyberpunk/Collectible_Gear.glb', { h: 0.22 }, [-0.36, 1.02, 0.16], T, { anchor: 'center', cloneMats: true }),
      p('survival/Radio.glb', { w: 0.4 }, [-0.58, 0.9, 0.02], T + 0.22),
      p('survival/Battery_Big.glb', { h: 0.24 }, [0.56, 0.9, 0.12], 0),
    ],
  },
  // Lab bench top sits at y = 0.9 (procedural cabinet below). Real GLB terminal, sample vessel, potions and logbook sit on it.
  research_lab: {
    parts: [
      p('sci_fi/Props_ComputerSmall.glb', { h: 0.44 }, [0.56, 0.9, 0.14], T, { cloneMats: true }),
      p('sci_fi/Props_Vessel_Short.glb', { h: 0.26 }, [0.56, 1.665, 0.32], 0, { cloneMats: true }),
      p('rpg_items/Potion1_Filled.glb', { h: 0.2 }, [-0.36, 0.9, 0.02], 0),
      p('rpg_items/Potion3_Filled.glb', { h: 0.18 }, [-0.2, 0.9, 0.1], 0),
      p('rpg_items/Potion4_Filled.glb', { h: 0.18 }, [-0.5, 0.9, 0.12], 0),
      p('rpg_items/Book1_Closed.glb', { len: 0.28 }, [-0.06, 0.92, 0.26], 0.25, { rot: [T / 2, 0.25, 0], anchor: 'center' }),
    ],
  },
  armorsmith_bench: {
    parts: [
      benchBase(),
      p('rpg_items/Armor_Metal2.glb', { h: 0.5 }, [-0.32, TOP, 0.02], T),
      p('rpg_items/Armor_Black.glb', { h: 0.48 }, [0.28, TOP, 0.04], T + 0.2),
      p('medieval_weapons/Shield_Heater.glb', { h: 0.52 }, [0.8, 0, 0.06], 0.3),
    ],
    indicator: [-0.62, TOP + 0.09, 0.06], indicatorColor: '#ffb347',
  },
  medical_lab: {
    parts: [
      benchBase(),
      p('survival/FirstAidKit_Hard.glb', { w: 0.48 }, [0.4, TOP, 0.06], T),
      p('rpg_items/Potion3_Filled.glb', { h: 0.22 }, [-0.46, TOP, 0.02], 0),
      p('rpg_items/Potion4_Filled.glb', { h: 0.2 }, [-0.2, TOP, -0.06], 0),
      p('survival/Bandages.glb', { w: 0.24 }, [0.04, TOP, 0.12], 0.2),
    ],
    indicator: [-0.62, TOP + 0.09, 0.06],
  },
  chemical_bench: {
    parts: [
      benchBase(),
      p('rpg_items/Potion5_Filled.glb', { h: 0.24 }, [-0.44, TOP, 0.02], 0),
      p('rpg_items/Potion1_Filled.glb', { h: 0.2 }, [0.02, TOP, 0.08], 0),
      p('survival/PropaneTank.glb', { h: 0.4 }, [0.44, TOP, 0.02], 0),
    ],
    indicator: [-0.62, TOP + 0.09, 0.06],
  },
  ammo_bench: {
    parts: [
      benchBase(),
      p('guns/Magazine_AR.glb', { len: 0.3 }, [-0.44, TOP + 0.03, 0.02], 0, { rot: [T / 2, 0.3, 0], anchor: 'center' }),
      p('guns/Magazine_AR.glb', { len: 0.3 }, [-0.2, TOP + 0.03, 0.12], 0, { rot: [T / 2, 0.7, 0], anchor: 'center' }),
      p('guns/Grenade.glb', { h: 0.16 }, [0.16, TOP, 0.02], 0),
      p('guns/Grenade.glb', { h: 0.16 }, [0.4, TOP, 0.1], 0.4),
      p('sci_fi/Props_Crate.glb', { w: 0.42 }, [0.66, 0, 0.18], 0.3),
    ],
    indicator: [-0.62, TOP + 0.09, 0.06],
  },
  recycling_bench: {
    parts: [
      benchBase(),
      p('survival/Trashcan.glb', { h: 0.78 }, [0.7, 0, 0.12], 0.3),
      p('survival/WoodLog.glb', { len: 0.5 }, [-0.38, TOP + 0.02, 0.0], 0.2, { rot: [0, 0.2, 0.1] }),
      p('rpg_items/Mineral.glb', { w: 0.26 }, [0.08, TOP, 0.04], 0),
    ],
    indicator: [-0.62, TOP + 0.09, 0.06],
  },
  furniture_workshop: {
    parts: [
      benchBase(),
      p('survival/WoodLog.glb', { len: 0.5 }, [-0.38, TOP + 0.02, 0.02], 0.15, { rot: [0, 0.15, 0.1] }),
      p('rpg_items/Hammer_Double.glb', { len: 0.48 }, [0.2, TOP + 0.05, 0.0], 0.5, { rot: [T / 2, 0.5, 0], anchor: 'center' }),
      p('house_interior/Stool.glb', { h: 0.48 }, [0.84, 0, 0.14], 0),
    ],
    indicator: [-0.62, TOP + 0.09, 0.06],
  },
  construction_desk: {
    parts: [
      benchBase(),
      p('rpg_items/Parchment.glb', { w: 0.46 }, [-0.32, TOP, 0.04], 0.2),
      p('rpg_items/Book1_Closed.glb', { w: 0.3 }, [0.16, TOP, 0.08], -0.3, { rot: [0, -0.3, T / 2] }),
      p('rpg_items/Key1.glb', { len: 0.2 }, [0.46, TOP + 0.01, 0.12], 0.6, { rot: [0, 0.6, T / 2], anchor: 'center' }),
    ],
    indicator: [-0.62, TOP + 0.09, 0.06],
  },
};

// ============================================================ LOOT CONTAINERS
export const CONTAINER_MODELS = {
  locker: { parts: [p('sci_fi/Props_Shelf_Tall.glb', { w: 1.15, h: 1.9 }, [0, 0, 0], T)] },
  cabinet: { parts: [p('house_interior/Drawer_4.glb', { w: 1.05 }, [0, 0, 0], T)] },
  drawer: { parts: [p('house_interior/Drawer_1.glb', { w: 0.86 }, [0, 0, 0], T)] },
  toolbox: { parts: [p('sci_fi/Props_Crate.glb', { w: 0.7 }, [0, 0, 0], T)] },
  weapon_case: { parts: [p('sci_fi/Props_CrateLong.glb', { w: 1.3, h: 0.5 }, [0, 0, 0], T)] },
  med_cabinet: {
    parts: [
      p('house_interior/Kitchen_Cabinet2.glb', { h: 1.35 }, [0, 0, 0.08], T),
      p('survival/FirstAidKit_Hard.glb', { w: 0.42 }, [0, 1.04, -0.4], 0),
    ],
  },
  supply_crate: { parts: [p('house_interior/Drawer_1.glb', { w: 0.92 }, [0, 0, 0], T)] },
};

// ============================================================ WEAPONS
// yaw: models in the modular sci-fi gun pack lie along X with the muzzle at -X (-PI/2 turns it to -Z).
// Models in the survival pack (pistols, shotguns) point +X (+PI/2 turns them to -Z).
// length: target length in metres (muzzle to stock). grip: fraction of length behind the hold point.
export const WEAPON_MODELS = {
  pipe: { m: 'survival/Shovel.glb', len: 0.9, grip: 0.14, yaw: 0, rx: -T / 2, hold: 'melee', melee: true },
  bat: { m: 'survival/WoodLog.glb', len: 0.82, grip: 0.1, yaw: 0, rx: -T / 2, hold: 'melee', melee: true },
  crowbar: { m: 'rpg_items/Axe_small.glb', len: 0.72, grip: 0.14, yaw: 0, rx: -T / 2, rz: 0, hold: 'melee', melee: true },
  knife: { m: 'survival/Knife.glb', len: 0.32, grip: 0.12, yaw: 0, rx: -T / 2, hold: 'melee', melee: true },
  machete: { m: 'medieval_weapons/Dagger_2.glb', len: 0.62, grip: 0.12, yaw: 0, rx: -T / 2, hold: 'melee', melee: true },
  axe: { m: 'survival/Axe.glb', len: 0.88, grip: 0.13, yaw: 0, rx: -T / 2, hold: 'melee', melee: true },
  sledge: { m: 'medieval_weapons/Hammer_Double.glb', len: 1.0, grip: 0.1, yaw: 0, rx: -T / 2, hold: 'melee', melee: true },
  breaker: { m: 'medieval_weapons/Dagger.glb', len: 0.74, grip: 0.12, yaw: 0, rx: -T / 2, hold: 'melee', melee: true },

  pistol: { m: 'survival/Pistol_1.glb', len: 0.27, grip: 0.24, yaw: T / 2, hold: 'pistol' },
  snub: { m: 'survival/Pistol_2.glb', len: 0.22, grip: 0.24, yaw: T / 2, hold: 'pistol' },
  revolver: { m: 'survival/Revolver_1.glb', len: 0.31, grip: 0.23, yaw: T / 2, hold: 'pistol' },
  heavy_pistol: { m: 'survival/Revolver_3.glb', len: 0.34, grip: 0.24, yaw: T / 2, hold: 'pistol' },
  pump: { m: 'survival/Shotgun_1.glb', len: 0.98, grip: 0.3, yaw: T / 2, hold: 'long' },
  double: { m: 'survival/Shotgun_SawedOff.glb', len: 0.64, grip: 0.28, yaw: T / 2, hold: 'long' },
  auto_shotgun: { m: 'survival/Shotgun_2.glb', len: 0.92, grip: 0.28, yaw: T / 2, hold: 'long' },
  smg_compact: { m: 'guns/SMG_1.glb', len: 0.56, grip: 0.3, yaw: -T / 2, hold: 'pistol' },
  smg_tactical: { m: 'guns/SMG_2.glb', len: 0.62, grip: 0.3, yaw: -T / 2, hold: 'pistol' },
  smg_highcap: { m: 'guns/SMG_1.glb', len: 0.66, grip: 0.3, yaw: -T / 2, hold: 'pistol' },
  ak: { m: 'guns/AR_2.glb', len: 0.94, grip: 0.3, yaw: -T / 2, hold: 'long' },
  m4: { m: 'guns/AR_4.glb', len: 0.92, grip: 0.3, yaw: -T / 2, hold: 'long' },
  burst: { m: 'guns/AR_5.glb', len: 0.9, grip: 0.3, yaw: -T / 2, hold: 'long' },
  fullauto: { m: 'guns/AR_6.glb', len: 1.02, grip: 0.3, yaw: -T / 2, hold: 'long' },
  bolt: { m: 'guns/Sniper_1.glb', len: 1.16, grip: 0.3, yaw: -T / 2, hold: 'long' },
  marksman: { m: 'guns/Sniper_2.glb', len: 1.12, grip: 0.3, yaw: -T / 2, hold: 'long' },
  antimateriel: { m: 'guns/Sniper_3.glb', len: 1.36, grip: 0.3, yaw: -T / 2, hold: 'long' },
  grenade_launcher: { m: 'survival/FlareGun.glb', len: 0.72, grip: 0.26, yaw: T / 2, hold: 'long' },
  rocket_launcher: { m: 'guns/AR_3.glb', len: 1.28, grip: 0.3, yaw: -T / 2, hold: 'long' },
};

// Real attachment models for weapon mods: [model, length in metres, position as fraction of weapon length, yaw, rx]
export const WEAPON_ATTACHMENTS = {
  scope: { m: 'guns/Scope_1.glb', len: 0.22, y: 0.145, z: -0.08, yaw: -T / 2 },
  scope_big: { m: 'guns/Scope_2.glb', len: 0.26, y: 0.15, z: -0.08, yaw: -T / 2 },
  red_dot: { m: 'guns/Sight_1.glb', len: 0.075, y: 0.13, z: -0.04, yaw: -T / 2 },
  foregrip: { m: 'guns/Grip_AR_1.glb', len: 0.2, y: -0.085, z: -0.24, yaw: -T / 2 },
  extended_mag: { m: 'guns/Magazine_AR.glb', len: 0.2, y: -0.13, z: 0.04, yaw: -T / 2 },
  suppressor: { m: 'guns/Barrel_Pistol_1.glb', len: 0.19, y: 0, z: -1.06, yaw: -T / 2 },
  heavy_kit: { m: 'guns/Barrel_AR_1.glb', len: 0.2, y: 0, z: -1.02, yaw: -T / 2 },
};

// ============================================================ CHARACTERS (rigged + animated)
export const CHARACTER_MODELS = {
  male: ['characters/Male_Casual.glb', 'characters/Male_Shirt.glb', 'characters/Male_LongSleeve.glb', 'characters/Male_Suit.glb'],
  female: ['characters/Female_Casual.glb', 'characters/Female_TankTop.glb', 'characters/Female_Alternative.glb', 'characters/Female_Dress.glb'],
};

// ============================================================ WORLD PROPS (clutter, windows, doors)
export const PROP_MODELS = {
  barrel: { m: 'survival/PropaneTank.glb', fit: { h: 0.86 } },
  crate: { m: 'sci_fi/Props_Crate.glb', fit: { w: 0.74 } },
  chair: { m: 'house_interior/Chair_2.glb', fit: { h: 0.92 }, tilt: 0.4 },
  broken_chair: { m: 'house_interior/Chair_3.glb', fit: { h: 0.95 }, rot: [1.25, 0.5, 0.2], anchor: 'center', pos: [0, 0.24, 0] },
  old_mattress: { m: 'house_interior/Bed_Single.glb', fit: { w: 0.96, d: 1.85 } },
  trash: [
    { m: 'survival/Trashcan.glb', fit: { h: 0.7 }, pos: [0, 0, 0] },
    { m: 'survival/Can_Open.glb', fit: { h: 0.13 }, pos: [0.34, 0, -0.16], rot: [0.4, 0.7, 0.5] },
    { m: 'survival/Can_Red.glb', fit: { h: 0.13 }, pos: [-0.3, 0, 0.2], rot: [0.2, 0.3, -0.4] },
    { m: 'rpg_items/Pouch.glb', fit: { w: 0.26 }, pos: [0.12, 0, 0.3], rot: [0, 0.5, 0] },
  ],
  debris: [
    { m: 'survival/WoodLog.glb', fit: { len: 0.76 }, pos: [-0.06, 0.04, 0], rot: [0.1, 0.6, 0.08] },
    { m: 'rpg_items/Bone.glb', fit: { len: 0.3 }, pos: [0.28, 0.04, 0.16], rot: [0, 0.4, 0.2] },
    { m: 'survival/Can_Broken.glb', fit: { h: 0.1 }, pos: [-0.22, 0.03, 0.26], rot: [0.3, 0.8, 1.2] },
  ],
  window_small: { m: 'house_interior/Window_Small1.glb', fit: { h: 1.05 } },
  window_large: { m: 'house_interior/Window_Large1.glb', fit: { h: 1.34 } },
  door: ['house_interior/Door_1.glb', 'house_interior/Door_3.glb', 'house_interior/Door_5.glb', 'house_interior/Door_2.glb', 'house_interior/Door_4.glb', 'house_interior/Door_6.glb'],
};

/** Every GLB file referenced by a recipe (used for preloading and the licence manifest). */
export function collectModelFiles() {
  const files = new Set();
  const add = (part) => { if (part && part.m) files.add(part.m); };
  for (const rec of Object.values(FURNITURE_MODELS)) (rec.parts || []).forEach(add);
  for (const rec of Object.values(CONTAINER_MODELS)) (rec.parts || []).forEach(add);
  for (const rec of Object.values(WEAPON_MODELS)) add(rec);
  for (const rec of Object.values(WEAPON_ATTACHMENTS)) add(rec);
  for (const list of Object.values(CHARACTER_MODELS)) list.forEach((m) => files.add(m));
  for (const rec of Object.values(PROP_MODELS)) {
    if (Array.isArray(rec)) rec.forEach(add);
    else if (Array.isArray(rec.m)) rec.m.forEach((m) => files.add(m));
    else add(rec);
  }
  return [...files].sort();
}
