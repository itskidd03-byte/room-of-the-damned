// Room furniture, workshops, producers, door upgrades and the room-buff aggregator.
// Every piece of furniture upgrades without a cap. Each level doubles its stats and changes its 3D model tier.
import { DOOR_TIERS, FURNITURE_PROD, BENCH_TYPES, getDoorTier, scaleCost, roman } from './fortification.js';

export const FURNITURE_ORDER = [
  'bed', 'stove', 'storage', 'med_station', 'armor_stand', 'recruitment_desk', 'barricade', 'security', 'turret', 'trap',
  'generator', 'computer', 'scrap_gen', 'gold_gen', 'processor', 'mining_rig', 'recycling_plant', 'data_gen', 'trade_terminal', 'fab_facility',
  'melee_bench', 'armory', 'mechanical_bench', 'foundry', 'fab_bench', 'electronics_bench', 'research_lab', 'armorsmith_bench',
  'medical_lab', 'chemical_bench', 'ammo_bench', 'recycling_bench', 'furniture_workshop', 'construction_desk',
];
export const BUILD_CATEGORIES = [
  { id: 'survival', name: 'Survival & Defence', types: ['bed', 'stove', 'storage', 'med_station', 'armor_stand', 'recruitment_desk', 'barricade', 'security', 'turret', 'trap'] },
  { id: 'production', name: 'Power & Production', types: ['generator', 'computer', 'scrap_gen', 'gold_gen', 'processor', 'mining_rig', 'recycling_plant', 'data_gen', 'trade_terminal', 'fab_facility'] },
  { id: 'bench', name: 'Workshops & Research', types: ['melee_bench', 'armory', 'mechanical_bench', 'foundry', 'fab_bench', 'electronics_bench', 'research_lab', 'armorsmith_bench', 'medical_lab', 'chemical_bench', 'ammo_bench', 'recycling_bench', 'furniture_workshop', 'construction_desk'] },
];
export const MAX_FURNITURE = 48;

export const FURNITURE = {
  bed: {
    name: 'Survivor Bed', icon: '🛏', power: 0, solid: true, radius: 0.85, action: 'Sleep',
    desc: 'Lie in bed to heal, recover stamina and earn CASH every second. Press USE again to get up. Upgrades raise the cash rate.',
    activeDesc: 'Lie down or get up. While lying in bed you earn CASH every second and recover health and stamina. Press USE again to get up.',
    cost: { gash: 20 }, upgradeCosts: [{ gash: 35, electric: 2 }, { gash: 55, gold: 15, electric: 8 }],
    levels: [
      { stats: { staminaRegen: 0.15, restHeal: 22, sleepCash: 9 }, text: 'Stamina regen +15% · Lying in bed earns $9 CASH/s' },
      { stats: { staminaRegen: 0.25, restHeal: 32 }, text: 'Stamina regen +25% · Rest heals 32 HP · $18 CASH/s' },
      { stats: { staminaRegen: 0.35, restHeal: 44 }, text: 'Stamina regen +35% · Rest heals 44 HP · $36 CASH/s' },
    ],
  },
  melee_bench: {
    name: 'Melee Workstation', icon: '🔨', power: 0, solid: true, radius: 0.9, action: 'Open Workbench',
    desc: 'Craft, reinforce and repair melee weapons.',
    activeDesc: 'Open the melee workbench: craft melee weapons, reinforce your active melee weapon or repair it.',
    cost: { gash: 35, gold: 5 }, upgradeCosts: [{ gash: 45, gold: 10 }, { gash: 60, gold: 25, electric: 10 }],
    levels: [
      { stats: { meleeMult: 0.06, repairBoost: 0.2 }, text: 'Melee damage +6% · Armory repairs +20% effective' },
      { stats: { meleeMult: 0.12, repairBoost: 0.35 }, text: 'Melee damage +12% · Repairs +35% effective' },
      { stats: { meleeMult: 0.18, repairBoost: 0.5 }, text: 'Melee damage +18% · Repairs +50% effective' },
    ],
  },
  armory: {
    name: 'Firearms Armory', icon: '🔫', power: 0, solid: true, radius: 0.95, action: 'Open Armory',
    desc: 'Craft firearms and ammunition. Fit modifications and tune weapons.',
    activeDesc: 'Open the armory: craft guns and ammo, fit attachments, tune or repair firearms.',
    cost: { gash: 55, gold: 12, electric: 6 }, upgradeCosts: [{ gash: 60, gold: 20, electric: 10 }, { gash: 85, gold: 35, electric: 25 }],
    levels: [
      { stats: { reloadSpeed: 0.06, ammoYield: 0.10 }, text: 'Reload speed +6% · Ammo crafts +10%' },
      { stats: { reloadSpeed: 0.10, ammoYield: 0.20 }, text: 'Reload speed +10% · Ammo crafts +20% · Tier 2 recipes' },
      { stats: { reloadSpeed: 0.14, ammoYield: 0.30 }, text: 'Reload speed +14% · Ammo crafts +30% · Tier 3 recipes' },
    ],
  },
  storage: {
    name: 'Storage Locker', icon: '🗄', power: 0, solid: true, radius: 0.85, action: 'Collect Supplies',
    desc: 'A lockbox that slowly fills with scavenged supplies and turns them into currency automatically. Increases carry weight.',
    activeDesc: 'The locker collects supplies and pays GASH, GOLD and ELECTRIC automatically.',
    cost: { gash: 30 }, upgradeCosts: [{ gash: 35, gold: 8 }, { gash: 50, gold: 20, electric: 5 }],
    levels: [
      { stats: { carryMax: 8, stockCap: 60, stockGen: 0.6 }, text: 'Carry +8 kg · Locker stock up to 60' },
      { stats: { carryMax: 16, stockCap: 110, stockGen: 0.9 }, text: 'Carry +16 kg · Locker stock up to 110' },
      { stats: { carryMax: 24, stockCap: 170, stockGen: 1.2 }, text: 'Carry +24 kg · Locker stock up to 170' },
    ],
  },
  generator: {
    name: 'Generator', icon: '⚡', power: -1, solid: true, radius: 0.9, action: 'Toggle Power',
    desc: 'Buy a generator with CASH. While it runs it adds ELECTRIC and SCRAP every second, and powers turrets, security, computers and benches.',
    activeDesc: 'Switch the generator on or off. While on it adds ELECTRIC and SCRAP every second.',
    cost: { cash: 100, gash: 25, mats: { scrap: 4 } }, upgradeCosts: [{ gash: 60, gold: 12, electric: 25 }, { gash: 90, gold: 30, electric: 45 }],
    levels: [
      { stats: { powerCap: 3, genRate: 0.5 }, text: 'Power capacity 3 · gives ELECTRIC and SCRAP every second' },
      { stats: { powerCap: 5, genRate: 0.091 }, text: 'Power capacity 5 · double output' },
      { stats: { powerCap: 7, genRate: 0.125 }, text: 'Power capacity 7 · quadruple output' },
    ],
  },
  med_station: {
    name: 'Medical Station', icon: '🩹', power: 1, solid: true, radius: 0.9, action: 'Treat Wounds',
    desc: 'Treats injuries with a short cooldown and improves all healing you receive.',
    activeDesc: 'Treat wounds: instantly restores health. Needs 1 power. Short cooldown.',
    cost: { gash: 45, gold: 5, electric: 6 }, upgradeCosts: [{ gash: 40, gold: 15, electric: 15 }, { gash: 65, gold: 25, electric: 30 }],
    levels: [
      { stats: { healRate: 0.20, treatHp: 30, treatCooldown: 40 }, text: 'Healing +20% · Treat restores 30 HP' },
      { stats: { healRate: 0.35, treatHp: 47, treatCooldown: 34 }, text: 'Healing +35% · Treat restores 47 HP' },
      { stats: { healRate: 0.50, treatHp: 65, treatCooldown: 28 }, text: 'Healing +50% · Treat restores 65 HP' },
    ],
  },
  security: {
    name: 'Security Console', icon: '📡', power: 1, solid: true, radius: 0.85, action: 'Run Scan',
    desc: 'Cameras and motion sensors watch for intruders. Reveals nearby rooms.',
    activeDesc: 'Run a sensor scan: reveals every living survivor on your radar for a short time. Needs 1 power.',
    cost: { gash: 50, gold: 15, electric: 8 }, upgradeCosts: [{ gash: 50, gold: 20, electric: 20 }, { gash: 75, gold: 30, electric: 35 }],
    levels: [
      { stats: { securityRange: 16, scanTime: 10, scanCooldown: 35 }, text: 'Intruder detection 16 m · Scan lasts 10 s' },
      { stats: { securityRange: 24, scanTime: 15, scanCooldown: 30 }, text: 'Intruder detection 24 m · Scan lasts 15 s' },
      { stats: { securityRange: 32, scanTime: 20, scanCooldown: 25 }, text: 'Intruder detection 32 m · Scan lasts 20 s' },
    ],
  },
  turret: {
    name: 'Sentry Turret', icon: '🤖', power: 2, solid: true, radius: 0.75, action: 'Toggle Turret',
    desc: 'An automatic defence inside your room. Shoots any hostile who breaks in.',
    activeDesc: 'Arm or disarm the turret. It needs 2 power and fires only at intruders inside your room.',
    cost: { gash: 80, gold: 30, electric: 15 }, upgradeCosts: [{ gash: 70, gold: 30, electric: 25 }, { gash: 100, gold: 50, electric: 45 }],
    levels: [
      { stats: { turretDmg: 10, turretRange: 9, turretInterval: 0.8 }, text: 'Turret: 10 dmg · 9 m · 0.8 s per shot' },
      { stats: { turretDmg: 16, turretRange: 11, turretInterval: 0.68 }, text: 'Turret: 16 dmg · 11 m · 0.68 s per shot' },
      { stats: { turretDmg: 24, turretRange: 13, turretInterval: 0.58 }, text: 'Turret: 24 dmg · 13 m · 0.58 s per shot' },
    ],
  },
  trap: {
    name: 'Bear Trap', icon: '🪤', power: 0, solid: false, radius: 0.45, action: 'Toggle Trap',
    desc: 'A vicious floor trap. Snaps shut on hostile intruders, then resets itself.',
    activeDesc: 'Arm or disarm the trap. Deals heavy damage and slows an intruder in your room.',
    cost: { gash: 30, gold: 8, electric: 3 }, upgradeCosts: [{ gash: 30, gold: 10, electric: 10 }, { gash: 45, gold: 15, electric: 20 }],
    levels: [
      { stats: { trapDmg: 30, trapSlow: 2.0, trapCooldown: 14 }, text: 'Snap: 30 dmg · slows 2 s · resets in 14 s' },
      { stats: { trapDmg: 45, trapSlow: 2.5, trapCooldown: 12 }, text: 'Snap: 45 dmg · slows 2.5 s · resets in 12 s' },
      { stats: { trapDmg: 65, trapSlow: 3.0, trapCooldown: 10 }, text: 'Snap: 65 dmg · slows 3 s · resets in 10 s' },
    ],
  },
  barricade: {
    name: 'Steel Barricade', icon: '🧱', power: 0, solid: true, radius: 0.8, action: 'Repair Door',
    desc: 'Plating and boards that strengthen the room door and shield you while inside.',
    activeDesc: 'Patch the room door, restoring its health. Has a short cooldown.',
    cost: { gash: 40, gold: 15 }, upgradeCosts: [{ gash: 45, gold: 15, electric: 5 }, { gash: 65, gold: 25, electric: 15 }],
    levels: [
      { stats: { doorHpBonus: 30, roomDR: 0.06, repairHp: 20, repairCooldown: 20 }, text: 'Door +30 HP · Room damage -6% · Patch 20 HP' },
      { stats: { doorHpBonus: 50, roomDR: 0.10, repairHp: 30, repairCooldown: 20 }, text: 'Door +50 HP · Room damage -10% · Patch 30 HP' },
      { stats: { doorHpBonus: 75, roomDR: 0.14, repairHp: 42, repairCooldown: 20 }, text: 'Door +75 HP · Room damage -14% · Patch 42 HP' },
    ],
  },
  stove: {
    name: 'Camp Stove', icon: '🍲', power: 0, solid: true, radius: 0.8, action: 'Cook Meal',
    desc: 'A hot meal raises your maximum health and keeps you moving.',
    activeDesc: 'Cook a meal: restores health and grants Well Fed (+20% stamina regen, +4% speed) for a while.',
    cost: { gash: 30, gold: 5, electric: 2 }, upgradeCosts: [{ gash: 30, gold: 8, electric: 8 }, { gash: 45, gold: 15, electric: 15 }],
    levels: [
      { stats: { maxHealth: 10, mealHeal: 15, fedTime: 45 }, text: 'Max health +10 · Meal heals 15 HP · Well Fed 45 s' },
      { stats: { maxHealth: 20, mealHeal: 22, fedTime: 55 }, text: 'Max health +20 · Meal heals 22 HP · Well Fed 55 s' },
      { stats: { maxHealth: 30, mealHeal: 30, fedTime: 65 }, text: 'Max health +30 · Meal heals 30 HP · Well Fed 65 s' },
    ],
  },
  recruitment_desk: {
    name: 'Recruitment Desk', icon: '🧑‍💼', power: 0, solid: true, radius: 0.95, action: 'Open Recruitment Desk',
    desc: 'Hire workers and guards. Workers walk to an open bench or the Research Laboratory and collect or build for you. Guards stand in the hallway and shoot enemies.',
    activeDesc: 'Open the Recruitment Desk to hire workers and guards. Upgrading the desk lets you hire more of them.',
    cost: { gash: 90, gold: 35, electric: 12, mats: { scrap: 10, mech_parts: 2 } },
    upgradeCosts: [{ gash: 80, gold: 30, electric: 20 }, { gash: 120, gold: 55, electric: 40 }],
    baseStats: { workerCap: 2, guardCap: 2 },
    levels: [
      { stats: { workerCap: 2, guardCap: 2 }, text: 'Hire up to 2 workers and 2 guards' },
      { stats: { workerCap: 4, guardCap: 4 }, text: 'Hire up to 4 workers and 4 guards' },
      { stats: { workerCap: 8, guardCap: 8 }, text: 'Hire up to 8 workers and 8 guards' },
    ],
  },
  armor_stand: {
    name: 'Armor Stand', icon: '🛡', power: 0, solid: true, radius: 0.8, action: 'Don Armor',
    desc: 'A rack of plates and vests. Raises your armor cap and lets you strap on protection.',
    activeDesc: 'Don armor plates, gaining armor points up to your increased cap. Short cooldown.',
    cost: { gash: 50, gold: 20 }, upgradeCosts: [{ gash: 45, gold: 20, electric: 8 }, { gash: 70, gold: 35, electric: 20 }],
    levels: [
      { stats: { armorCap: 20, donArmor: 20, donCooldown: 50 }, text: 'Armor cap +20 · Don Armor +20' },
      { stats: { armorCap: 35, donArmor: 32, donCooldown: 45 }, text: 'Armor cap +35 · Don Armor +32' },
      { stats: { armorCap: 50, donArmor: 46, donCooldown: 40 }, text: 'Armor cap +50 · Don Armor +46' },
    ],
  },
};

// ============================================================ WORKSHOPS, PRODUCERS & MACHINES
function mk(name, icon, category, desc, activeDesc, cost, baseStats, extra = {}) {
  const st = { yieldMult: 1, ...baseStats };
  return {
    name, icon, category, power: 0, solid: true, radius: 0.95, action: 'Open Workshop', desc, activeDesc, cost,
    baseStats: st, levels: [{ stats: st, text: '' }, { stats: st, text: '' }, { stats: st, text: '' }],
    ...extra,
  };
}
Object.assign(FURNITURE, {
  // ---- power & production (currency producers and the Storage Locker auto-collect; other producers use E / Collect to gather) ----
  computer: mk('Ops Computer', '🖥', 'production', 'Buy with ELECTRIC. Runs the TapNet idle tapper: every stage feeds one resource (GASH, GOLD, ELECTRIC, CASH) and tiers buff it. Needs 2 power.', 'Open TapNet: tap to earn, buy stage levels and buy tiers for bigger resource buffs.', { electric: 20, gold: 10, mats: { scrap: 4 } }, { idleBoost: 0.35 }, { power: 2, radius: 0.9, action: 'Use Computer' }),
  scrap_gen: mk('Basic Scrap Generator', '♻', 'production', 'Slowly produces scrap from loose debris. Quiet, needs no power.', 'Collect the scrap it has gathered.', { gash: 35, gold: 6 }, { genRate: 0.12, stockCap: 12 }, { radius: 0.8 }),
  gold_gen: mk('Gold Recovery Machine', '🪙', 'production', 'Leaches GOLD from processed scrap and pays it to you automatically. Needs 1 power.', 'Switch on or off. Gold and bonus scrap are collected automatically.', { gash: 70, gold: 10, electric: 5, mats: { scrap: 8 } }, { genRate: 0.055, stockCap: 8 }, { power: 1, radius: 0.85 }),
  processor: mk('Industrial Resource Processor', '🏭', 'production', 'Processes raw salvage into a steady scrap feed. Needs 1 power.', 'Collect processed scrap.', { gash: 80, gold: 20, electric: 10, mats: { scrap: 10, mech_parts: 1 } }, { genRate: 0.28, stockCap: 24 }, { power: 1, radius: 0.95 }),
  mining_rig: mk('Advanced Mining Machine', '⛏', 'production', 'Drills industrial material and refines iron plates. Needs 2 power. Requires Iron research.', 'Collect refined iron plates.', { gash: 120, gold: 40, electric: 20, mats: { scrap: 10, mech_parts: 2 } }, { genRate: 0.035, stockCap: 6 }, { power: 2, radius: 0.95, research: 'mat_iron' }),
  recycling_plant: mk('Automated Recycling Facility', '🔄', 'production', 'Processes collected materials into scrap and a trickle of GASH. Pays GASH automatically. Needs 2 power.', 'Switch on or off. GASH is collected automatically; scrap waits for a manual Collect.', { gash: 130, gold: 45, electric: 25, mats: { scrap: 14, mech_parts: 2 } }, { genRate: 0.6, stockCap: 36 }, { power: 2, radius: 0.95 }),
  data_gen: mk('Research Data Generator', '💾', 'production', 'Runs simulations and produces research points. Needs 1 power.', 'Collect research data.', { gash: 90, gold: 25, electric: 10, mats: { scrap: 6, elec_parts: 1 } }, { genRate: 0.07, stockCap: 6 }, { power: 1, radius: 0.8 }),
  trade_terminal: mk('Commercial Trade Terminal', '💱', 'production', 'Trade scrap and materials for GASH and GOLD, or buy materials with currency. Needs 1 power.', 'Open the trade terminal.', { gash: 70, gold: 25, electric: 8, mats: { scrap: 4, elec_parts: 1 } }, { yieldMult: 1 }, { power: 1, radius: 0.8, bench: true }),
  fab_facility: mk('High-Tier Fabrication Facility', '🛰', 'production', 'Automatic endgame facility that fabricates titanium plates. Needs 4 power. Requires Endgame Fabrication research.', 'Collect fabricated titanium plates.', { gash: 250, gold: 100, electric: 60, mats: { steel_plate: 6, elec_parts: 4, titanium_plate: 1 } }, { genRate: 0.012, stockCap: 3 }, { power: 4, radius: 0.95, research: 'endgame' }),
  // ---- workshops & research ----
  mechanical_bench: mk('Mechanical Engineering Bench', '⛭', 'bench', 'Crafts mechanical parts, generator coils, door mechanisms and repair components.', 'Open the Mechanical Engineering Bench.', { gash: 55, gold: 12, mats: { scrap: 4 } }, { yieldMult: 1, buildDiscount: 0 }, { bench: true, radius: 0.9 }),
  foundry: mk('Metal Foundry', '🔥', 'bench', 'Smelts scrap into iron plates and alloys steel. Needs 2 power.', 'Open the Metal Foundry.', { gash: 90, gold: 30, electric: 8, mats: { scrap: 8 } }, { yieldMult: 1 }, { power: 2, bench: true, radius: 0.95 }),
  fab_bench: mk('Advanced Fabrication Bench', '🛠', 'bench', 'Fabricates titanium plates and endgame composite components. Needs 4 power. Requires Steel Alloys research.', 'Open the Advanced Fabrication Bench.', { gash: 160, gold: 60, electric: 25, mats: { iron_plate: 2, scrap: 8 } }, { yieldMult: 1 }, { power: 4, bench: true, radius: 0.95, research: 'mat_steel' }),
  electronics_bench: mk('Electronics Bench', '📻', 'bench', 'Builds circuits, sensors, battery banks and electronic parts. Needs 1 power.', 'Open the Electronics Bench.', { gash: 55, gold: 20, electric: 8, mats: { scrap: 4 } }, { yieldMult: 1 }, { power: 1, bench: true, radius: 0.9 }),
  research_lab: mk('Research Laboratory', '🔬', 'bench', 'Slowly generates research points and unlocks wall, door, weapon, power and production technologies. Needs 1 power.', 'Open the Research Laboratory.', { gash: 65, gold: 25, electric: 6, mats: { scrap: 4 } }, { yieldMult: 1, genRate: 0.03, stockCap: 4, researchBonus: 0.05 }, { power: 1, bench: true, radius: 0.9 }),
  armorsmith_bench: mk('Armorsmith Bench', '🛡', 'bench', 'Crafts helmets, body armour and advanced protective gear.', 'Open the Armorsmith Bench.', { gash: 60, gold: 20, mats: { scrap: 4 } }, { yieldMult: 1 }, { bench: true, radius: 0.9 }),
  medical_lab: mk('Medical Laboratory', '🧪', 'bench', 'Produces medkits, bandages, recovery supplies and stimulants. Needs 1 power.', 'Open the Medical Laboratory.', { gash: 60, gold: 20, electric: 5, mats: { scrap: 4 } }, { yieldMult: 1 }, { power: 1, bench: true, radius: 0.9 }),
  chemical_bench: mk('Chemical Processing Bench', '⚗', 'bench', 'Processes raw industrial resources into adhesives, coatings and construction compounds.', 'Open the Chemical Processing Bench.', { gash: 50, gold: 18, electric: 4, mats: { scrap: 4 } }, { yieldMult: 1 }, { power: 1, bench: true, radius: 0.9 }),
  ammo_bench: mk('Ammunition Bench', '🧨', 'bench', 'Crafts ammunition, casings and components. Needs 1 power for rifle and shotgun loads.', 'Open the Ammunition Bench.', { gash: 55, gold: 15, electric: 4, mats: { scrap: 4 } }, { yieldMult: 1 }, { power: 1, bench: true, radius: 0.9 }),
  recycling_bench: mk('Recycling Bench', '♻', 'bench', 'Converts scrap and broken equipment into useful materials and iron.', 'Open the Recycling Bench.', { gash: 40, gold: 10, mats: { scrap: 4 } }, { yieldMult: 1 }, { bench: true, radius: 0.9 }),
  furniture_workshop: mk('Furniture Workshop', '🪚', 'bench', 'Crafts furniture kits and framing. Each level lowers all furniture build costs.', 'Open the Furniture Workshop.', { gash: 50, gold: 12, mats: { scrap: 5 } }, { yieldMult: 1, buildDiscount: 0.08 }, { bench: true, radius: 0.9 }),
  construction_desk: mk('Construction Planning Desk', '📐', 'bench', 'Lowers wall, door and furniture build costs. Each level gives a bigger discount.', 'Open the Construction Planning Desk.', { gash: 45, gold: 15, electric: 2, mats: { scrap: 4 } }, { yieldMult: 1, buildDiscount: 0.05, wallDiscount: 0.05 }, { bench: true, radius: 0.9 }),
});

// Stations (workshop benches) are manual workstations: they do not draw power and always work.
for (const f of Object.values(FURNITURE)) {
  if (!f.bench) continue;
  f.power = 0;
  if (typeof f.desc === 'string') f.desc = f.desc.replace(/\s*Needs \d+ power\.?/ig, '').trim();
}

// ============================================================ DOORS
export { DOOR_TIERS, FURNITURE_PROD };
export const DOOR_LEVELS = DOOR_TIERS;

// ============================================================ UNCAPPED LEVEL SCALING
// Positive stats double every level. Cooldowns/intervals halve every level. Costs double every level.
const DIVIDE_KEYS = /Interval|Cooldown/;
const STAT_LABELS = {
  staminaRegen: (v) => `Stamina regen +${Math.round(v * 100)}%`, restHeal: (v) => `Rest heals ${Math.round(v)} HP`, sleepCash: (v) => `Lying in bed earns $${Math.round(v)} CASH/s`, idleBoost: (v) => `Terminal output +${Math.round(v * 100)}%`,
  idleRate: (v) => `Idle rate ${v.toFixed(2)}/s`,
  meleeMult: (v) => `Melee damage +${Math.round(v * 100)}%`, repairBoost: (v) => `Repairs +${Math.round(v * 100)}%`,
  reloadSpeed: (v) => `Reload speed +${Math.round(v * 100)}%`, ammoYield: (v) => `Ammo yield +${Math.round(v * 100)}%`,
  carryMax: (v) => `Carry +${Math.round(v)} kg`, stockCap: (v) => `Stock cap ${Math.round(v)}`, stockGen: (v) => `Supply rate ${v.toFixed(2)}/s`,
  powerCap: (v) => `Power capacity ${Math.round(v)}`, genRate: (v) => `Output ${v.toFixed(3)}/s`, yieldMult: (v) => `Craft output ×${v}`,
  healRate: (v) => `Healing +${Math.round(v * 100)}%`, treatHp: (v) => `Treat ${Math.round(v)} HP`, treatCooldown: (v) => `Treat cooldown ${v.toFixed(1)} s`,
  securityRange: (v) => `Detection ${Math.round(v)} m`, scanTime: (v) => `Scan ${Math.round(v)} s`, scanCooldown: (v) => `Scan cooldown ${v.toFixed(1)} s`,
  turretDmg: (v) => `Turret dmg ${Math.round(v)}`, turretRange: (v) => `Range ${Math.round(v)} m`, turretInterval: (v) => `Shot every ${v.toFixed(2)} s`,
  trapDmg: (v) => `Trap dmg ${Math.round(v)}`, trapSlow: (v) => `Slow ${v.toFixed(1)} s`, trapCooldown: (v) => `Trap reset ${v.toFixed(1)} s`,
  doorHpBonus: (v) => `Door +${Math.round(v)} HP`, roomDR: (v) => `Room damage −${Math.round(Math.min(0.75, v) * 100)}%`, repairHp: (v) => `Patch ${Math.round(v)} HP`, repairCooldown: (v) => `Patch cooldown ${v.toFixed(1)} s`,
  maxHealth: (v) => `Max health +${Math.round(v)}`, mealHeal: (v) => `Meal heals ${Math.round(v)} HP`, fedTime: (v) => `Well Fed ${Math.round(v)} s`,
  armorCap: (v) => `Armor cap +${Math.round(v)}`, donArmor: (v) => `Don armour +${Math.round(v)}`, donCooldown: (v) => `Don cooldown ${v.toFixed(1)} s`,
  workerCap: (v) => `Workers ${Math.round(v)}`, guardCap: (v) => `Guards ${Math.round(v)}`,
  buildDiscount: (v) => `Build discount ${Math.round(Math.min(0.6, v) * 100)}%`, wallDiscount: (v) => `Fortify discount ${Math.round(Math.min(0.65, v) * 100)}%`,
  researchBonus: (v) => `Research bonus +${Math.round(v * 100)}%`,
};
export function furnitureTierName(type, level) {
  const lv = Math.max(1, Math.floor(level || 1));
  return `Mk ${roman(lv)}`;
}
/** Base (level 1) stats of a furniture type. */
export function furnitureBaseStats(type) {
  const def = FURNITURE[type]; if (!def) return {};
  const base = { ...(def.baseStats || def.levels?.[0]?.stats || {}) };
  const pr = FURNITURE_PROD[type];
  if (pr && base[pr.capStat] == null && pr.capBase != null) base[pr.capStat] = pr.capBase;
  return base;
}
/** Stats at any level >= 1. Each upgrade doubles stats; cooldown/interval stats halve. */
export function furnitureStats(type, level) {
  const lv = Math.max(1, Math.floor(level || 1));
  const base = furnitureBaseStats(type);
  const mult = Math.pow(2, lv - 1);
  const out = {};
  for (const [k, v] of Object.entries(base)) {
    if (typeof v !== 'number') { out[k] = v; continue; }
    if (k === 'yieldMult') out[k] = v * Math.pow(2, lv - 1);
    else if (DIVIDE_KEYS.test(k)) out[k] = Math.max(k === 'turretInterval' ? 0.05 : 1, v / mult);
    else out[k] = v * mult;
  }
  return out;
}
/** Cost to upgrade from level → level+1. Doubles every level. */
export function furnitureUpgradeCost(type, level) {
  const def = FURNITURE[type]; if (!def) return null;
  const lv = Math.max(1, Math.floor(level || 1));
  const base = scaleCost(def.cost, 1.2 * Math.pow(2, lv - 1));
  return base;
}
export function furnitureLevelText(type, level) {
  const st = furnitureStats(type, level);
  const bits = [];
  for (const [k, v] of Object.entries(st)) { if (k === 'yieldMult' && type !== 'melee_bench' && type !== 'armory' && !FURNITURE[type]?.bench) continue; const f = STAT_LABELS[k]; if (f) bits.push(f(v)); }
  if (FURNITURE_PROD[type] && FURNITURE_PROD[type].key !== 'research') bits.splice(0, 0, `Produces ${FURNITURE_PROD[type].key === 'electric' ? 'ELECTRIC' : FURNITURE_PROD[type].key === 'gash' ? 'GASH' : FURNITURE_PROD[type].key === 'gold' ? 'GOLD' : (FURNITURE_PROD[type].key).replace('_', ' ')}`);
  return bits.slice(0, 4).join(' · ') || 'Improved machinery';
}
export function furnitureProdStats(type, level) {
  const pr = FURNITURE_PROD[type]; if (!pr) return null;
  const st = furnitureStats(type, level);
  return { key: pr.key, rate: st[pr.rateStat] || 0, cap: st[pr.capStat] || 1, bonusKey: pr.bonusKey || null, bonusRate: st[pr.rateStat] * (pr.bonusRate || 0.5) };
}
/** Door durability including furniture bonuses and skills. */
export function doorMaxHp(roomFurniture, level, skillFx = {}) {
  const base = getDoorTier(level).hp;
  const { fx } = computeRoomBuffs(roomFurniture || [], skillFx);
  return Math.max(1, Math.round((base + (fx.doorHpBonus || 0)) * (1 + Math.max(0, skillFx.doorHp || 0))));
}

// ============================================================ ROOM BUFFS
const POWER_PRIORITY = ['turret', 'security', 'med_station', 'armory', 'melee_bench', ...BENCH_TYPES.filter(t => t !== 'armory' && t !== 'melee_bench' && t !== 'research_lab'), 'research_lab'];
/** Compute aggregated buffs for a room's furniture. Also returns which powered items actually receive power. */
export function computeRoomBuffs(furniture, skillFx = {}) {
  const fx = {
    staminaRegen: 0, restHeal: 0, meleeMult: 0, repairBoost: 0, reloadSpeed: 0, ammoYield: 0,
    carryMax: 0, stockCap: 0, stockGen: 0, powerCap: 0, powerUsed: 0, genRate: 0, genOn: false, powerLeft: 0,
    healRate: 0, treatHp: 0, treatCooldown: 0, securityRange: 0, scanTime: 0, scanCooldown: 0,
    turretDmg: 0, turretRange: 0, turretInterval: 1, trapDmg: 0, trapSlow: 0, trapCooldown: 0,
    doorHpBonus: 0, roomDR: 0, repairHp: 0, repairCooldown: 0, maxHealth: 0, mealHeal: 0, fedTime: 0,
    armorCap: 0, donArmor: 0, donCooldown: 0, turretActive: false, securityActive: false, medActive: false,
    generatorSabotaged: false, generatorOff: false, trapArmed: false, buildDiscount: 0, wallDiscount: 0,
    yieldMult: 1, prodBonus: 0, researchBonus: 0, heat: 0,
  };
  const powered = {};
  // Generator first: it produces power capacity.
  const gens = furniture.filter(f => f.type === 'generator');
  let capacity = 0;
  for (const g of gens) {
    const st = furnitureStats('generator', g.level);
    if (!g.on) { fx.generatorOff = true; continue; }
    if (g.sabotaged) { fx.generatorSabotaged = true; continue; }
    capacity += st.powerCap || 0; fx.genRate += st.genRate * (1 + (skillFx.generator || 0)); fx.genOn = true;
    fx.heat += (st.genRate || 0) * 40 * Math.pow(1.35, g.level - 1);
  }
  capacity += skillFx.powerCap || 0;
  fx.powerCap = capacity;
  let left = capacity;
  // Powered devices in priority order.
  const order = [...POWER_PRIORITY];
  for (const f of furniture) { const def = FURNITURE[f.type]; if (def && def.power > 0 && !order.includes(f.type)) order.push(f.type); }
  for (const type of order) {
    for (const f of furniture.filter(x => x.type === type)) {
      const def = FURNITURE[type]; if (!def) continue;
      const need = def.power;
      const enabled = f.on !== false && !f.sabotaged;
      if (enabled && left >= need) {
        left -= need; powered[f.id] = true; fx.powerUsed += need;
        addStats(fx, furnitureStats(type, f.level));
        if (type === 'turret') fx.turretActive = true;
        if (type === 'security') fx.securityActive = true;
        if (type === 'med_station') fx.medActive = true;
        if (FURNITURE_PROD[type]) fx.heat += (furnitureStats(type, f.level).genRate || 0) * 40 * Math.pow(1.35, f.level - 1);
      } else { powered[f.id] = false; if (type === 'turret') f._active = false; }
    }
  }
  fx.powerLeft = left;
  // Items with no power requirement are always active.
  for (const f of furniture) {
    if (powered[f.id] !== undefined) continue;
    if (f.type === 'generator') continue;
    const def = FURNITURE[f.type]; if (!def) continue;
    if (def.power > 0) continue;
    addStats(fx, furnitureStats(f.type, f.level));
    if (f.type === 'trap') fx.trapArmed = f.on !== false;
    if (FURNITURE_PROD[f.type] && f.on !== false && !f.sabotaged) fx.heat += (furnitureStats(f.type, f.level).genRate || 0) * 40 * Math.pow(1.35, f.level - 1);
  }
  fx.roomDR = Math.min(0.75, fx.roomDR || 0);
  fx.buildDiscount = Math.min(0.6, fx.buildDiscount || 0);
  fx.wallDiscount = Math.min(0.65, fx.wallDiscount || 0);
  fx.prodBonus = skillFx.prodResearch || 0;
  return { fx, powered };
}

function addStats(fx, stats) {
  for (const [k, v] of Object.entries(stats)) {
    if (k === 'yieldMult') { fx.yieldMult = Math.max(fx.yieldMult || 1, v); continue; }
    if (k === 'genRate' && fx.genRate > 0) { fx.genRate += v; continue; }
    fx[k] = (typeof v === 'number' ? (fx[k] || 0) + v : v);
  }
}

export function furnitureValue(item) {
  const def = FURNITURE[item.type];
  const c = scaleCost(def.cost, 1 + (item.level - 1) * 0.8);
  let base = 0; for (const [k, v] of Object.entries(c)) { if (k === 'mats') { for (const mv of Object.values(v)) base += mv * 4; } else base += v * 3; }
  return Math.round(base);
}

export function maxDoorHp(furniture, level, skillFx = {}) {
  return doorMaxHp(furniture, level, skillFx);
}
