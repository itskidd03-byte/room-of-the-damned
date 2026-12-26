// Fortification, material tiers, research, producers and workshop recipes.
// Every tier has its own stats and cost. Beyond the six named tiers upgrades continue without a cap:
// health, output and costs double each level, and names/colours roll into higher Mk variants.

// ============================================================ CRAFTING MATERIALS
export const MATERIAL_INFO = {
  scrap: { name: 'Scrap', icon: '⚙', desc: 'Raw salvage used by every workshop.' },
  iron_plate: { name: 'Iron Plate', icon: '▤', desc: 'Smelted ferrous plating.' },
  steel_plate: { name: 'Steel Plate', icon: '▥', desc: 'Hardened structural steel.' },
  titanium_plate: { name: 'Titanium Plate', icon: '◈', desc: 'Endgame composite armour plate.' },
  mech_parts: { name: 'Mechanical Parts', icon: '⛭', desc: 'Gears, hinges and actuators.' },
  elec_parts: { name: 'Electronic Parts', icon: '⚡', desc: 'Circuits, sensors and coils.' },
  compounds: { name: 'Compounds', icon: '⚗', desc: 'Adhesives and protective coatings.' },
  ammo_parts: { name: 'Ammo Components', icon: '●', desc: 'Casings, primers and propellant.' },
};
export const MATERIAL_KEYS = Object.keys(MATERIAL_INFO);

export function emptyMaterials() {
  const m = {};
  for (const k of MATERIAL_KEYS) m[k] = 0;
  return m;
}

export function matText(mats, mult = 1) {
  if (!mats) return '';
  const out = [];
  for (const [k, v] of Object.entries(mats)) { const n = Math.ceil(v * mult); if (n > 0) out.push(`${n} ${MATERIAL_INFO[k]?.name || k}`); }
  return out.join(' · ');
}

export function scaleCost(cost, mult = 1) {
  if (!cost) return cost;
  const out = {};
  for (const [k, v] of Object.entries(cost)) {
    if (k === 'mats') { out.mats = {}; for (const [mk, mv] of Object.entries(v)) { const n = Math.ceil(mv * mult); if (n > 0) out.mats[mk] = n; } }
    else if (typeof v === 'number') { const n = Math.ceil(v * mult); if (n > 0) out[k] = n; }
  }
  return out;
}
export function discountCostFull(cost, pct) {
  if (!cost) return cost;
  const out = scaleCost(cost, 1 - Math.max(0, Math.min(0.75, pct)));
  return out;
}
export function costToText(cost) {
  if (!cost) return '';
  const parts = [];
  if (cost.gash) parts.push(`${cost.gash} GASH`);
  if (cost.gold) parts.push(`${cost.gold} GOLD`);
  if (cost.electric) parts.push(`${cost.electric} ELECTRIC`);
  if (cost.cash) parts.push(`$${cost.cash} CASH`);
  if (cost.mats) { const t = matText(cost.mats); if (t) parts.push(t); }
  if (cost.points) parts.push(`${cost.points} RESEARCH`);
  return parts.join(' · ');
}
export function canAffordFull(p, cost) {
  if (!cost) return true;
  if ((p.resources?.gash || 0) < (cost.gash || 0)) return false;
  if ((p.resources?.gold || 0) < (cost.gold || 0)) return false;
  if ((p.resources?.electric || 0) < (cost.electric || 0)) return false;
  if ((p.resources?.cash || 0) < (cost.cash || 0)) return false;
  if (cost.points && (p.research || 0) < cost.points) return false;
  for (const [k, v] of Object.entries(cost.mats || {})) if ((p.materials?.[k] || 0) < v) return false;
  return true;
}
export function payFull(p, cost) {
  if (!cost) return;
  if (p.resources) { p.resources.gash -= cost.gash || 0; p.resources.gold -= cost.gold || 0; p.resources.electric -= cost.electric || 0; p.resources.cash = Math.max(0, (p.resources.cash || 0) - (cost.cash || 0)); }
  if (cost.points) p.research = Math.max(0, (p.research || 0) - cost.points);
  for (const [k, v] of Object.entries(cost.mats || {})) if (p.materials) p.materials[k] = Math.max(0, (p.materials[k] || 0) - v);
}
export function addMaterials(p, mats, mult = 1) {
  if (!p.materials) p.materials = emptyMaterials();
  for (const [k, v] of Object.entries(mats || {})) { const n = Math.ceil(v * mult); if (n > 0) p.materials[k] = (p.materials[k] || 0) + n; }
}
export function resourceOnlyCost(cost) {
  if (!cost) return {};
  const o = {}; if (cost.gash) o.gash = cost.gash; if (cost.gold) o.gold = cost.gold; if (cost.electric) o.electric = cost.electric; if (cost.cash) o.cash = cost.cash;
  return o;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
export function roman(n) { return ROMAN[n - 1] || String(n); }

// ============================================================ WALL MATERIALS (levels start at 1)
// stopAt: minimum bullet class that can pierce (1 sidearm/shotgun, 2 SMG/rifle, 3 sniper/heavy). 99 = bulletproof.
// penLoss: fraction of damage a penetrating bullet keeps. bulletproof: standard bullets never pass and deal no wall damage.
const WALL_TIERS_BASE = [
  {
    tier: 1, key: 'sheetrock', name: 'Sheetrock Panel', short: 'Sheetrock', hp: 160, meleeRes: 1.0, bulletRes: 1.0,
    stopAt: 0.5, penLoss: 0.82, bulletproof: false, wallDmgFrac: 0.9, breachRes: 1.35, cost: null, research: null,
    color: '#c7c2b2', accent: '#8f897a', desc: 'Thin drywall over bare studs. Bullets tear straight through and melee attacks shred it.',
  },
  {
    tier: 2, key: 'wood', name: 'Reinforced Wood', short: 'Wood', hp: 320, meleeRes: 0.65, bulletRes: 0.55,
    stopAt: 1.5, penLoss: 0.48, bulletproof: false, wallDmgFrac: 0.5, breachRes: 0.95, research: null,
    cost: { gash: 45, gold: 8, electric: 1, mats: { scrap: 4 } },
    color: '#7a5538', accent: '#4a3321', desc: 'Thick planks on heavy timber framing. Handguns stop; rifle rounds still pierce.',
  },
  {
    tier: 3, key: 'concrete', name: 'Concrete Wall', short: 'Concrete', hp: 640, meleeRes: 0.35, bulletRes: 0.3,
    stopAt: 2.5, penLoss: 0.26, bulletproof: false, wallDmgFrac: 0.24, breachRes: 0.6, research: 'mat_concrete',
    cost: { gash: 90, gold: 24, electric: 6, mats: { scrap: 8, mech_parts: 2 } },
    color: '#8b8e8a', accent: '#5a5d59', desc: 'Poured reinforced concrete. Resists handguns and most long guns; only heavy rounds punch through.',
  },
  {
    tier: 4, key: 'iron', name: 'Iron Plating', short: 'Iron', hp: 1280, meleeRes: 0.16, bulletRes: 0.16,
    stopAt: 2.5, penLoss: 0.18, bulletproof: false, wallDmgFrac: 0.15, breachRes: 0.36, research: 'mat_iron',
    cost: { gash: 150, gold: 45, electric: 15, mats: { scrap: 12, iron_plate: 4, mech_parts: 3 } },
    color: '#5d5750', accent: '#8b5d3c', desc: 'Riveted iron plates on a reinforced frame. Rust and weld seams; heavy rounds barely scratch it.',
  },
  {
    tier: 5, key: 'steel', name: 'Steel Armour', short: 'Steel', hp: 2560, meleeRes: 0.07, bulletRes: 0.07,
    stopAt: 3.5, penLoss: 0.08, bulletproof: false, wallDmgFrac: 0.07, breachRes: 0.2, research: 'mat_steel',
    cost: { gash: 230, gold: 75, electric: 32, mats: { steel_plate: 4, iron_plate: 2, mech_parts: 4 } },
    color: '#333c46', accent: '#6f879b', desc: 'Dark gunmetal armour panels. Stops every standard firearm round; only breaching charges work.',
  },
  {
    tier: 6, key: 'titanium', name: 'Titanium Composite', short: 'Titanium', hp: 5120, meleeRes: 0.03, bulletRes: 0, stopAt: 99,
    penLoss: 0, bulletproof: true, wallDmgFrac: 0, breachRes: 0.08, research: 'mat_titanium',
    cost: { gash: 360, gold: 130, electric: 70, mats: { titanium_plate: 4, steel_plate: 2, elec_parts: 3 } },
    color: '#9fb4c6', accent: '#63d8f0', desc: 'Advanced titanium composite. COMPLETELY bulletproof against every standard firearm; explosive breaching only.',
  },
];

/** Wall tier for any level >= 1. Level 7+ continues as Titanium Mk II, Mk III ... with doubled HP and cost. */
export function getWallTier(level) {
  const lv = Math.max(1, Math.floor(level || 1));
  if (lv <= 6) return { ...WALL_TIERS_BASE[lv - 1], level: lv };
  const ex = lv - 6, base = WALL_TIERS_BASE[5];
  return {
    ...base, level: lv, tier: lv, key: 'titanium', name: `Titanium MK ${roman(ex + 1)}`, short: `Titanium MK ${roman(ex + 1)}`,
    hp: base.hp * Math.pow(2, ex), cost: scaleCost(base.cost, Math.pow(2, ex)), desc: base.desc, mk: ex + 1,
  };
}
export const WALL_TIERS = { length: 1e9, get: getWallTier };
export function nextWallTier(level) { return getWallTier((level || 1) + 1); }
export function wallUpgradeCost(level) { return nextWallTier(level).cost; }
export const WALL_SIDES = ['N', 'E', 'S', 'W'];
export const WALL_SIDE_NAMES = { N: 'North Wall', E: 'East Wall', S: 'South Wall', W: 'West Wall' };

/** Bullet penetration class: 1 = sidearm/shotgun, 2 = SMG/rifle, 3 = sniper/.50/launcher. */
export function bulletClassForWeapon(def, stats = {}) {
  if (!def) return 1;
  if (def.cat === 'sniper' || def.cat === 'launcher' || def.ammo === '.50' || def.ammo === '.308') return 3;
  if (def.cat === 'rifle' || def.cat === 'smg') return 2;
  return 1;
}

/** Resolve a bullet impact on a wall tier. */
export function resolveWallBullet(tier, cls, dmg) {
  if (!tier) return { pass: true, loss: 1, wallDmg: 0, blocked: false, bulletproof: false };
  if (tier.bulletproof) return { pass: false, loss: 0, wallDmg: 0, blocked: true, bulletproof: true };
  if (tier.key === 'sheetrock' || tier.stopAt <= 0.5) {
    return { pass: true, loss: tier.penLoss, wallDmg: dmg * tier.wallDmgFrac, blocked: false, bulletproof: false };
  }
  const pass = cls >= tier.stopAt;
  return { pass, loss: pass ? tier.penLoss : 0, wallDmg: dmg * tier.wallDmgFrac * (1 + (cls - 1) * 0.2), blocked: !pass, bulletproof: false };
}

// ============================================================ DOOR MATERIALS (level 0 starts the room)
const DOOR_TIERS_BASE = [
  { level: 0, key: 'panel', name: 'Basic Panel Door', hp: 70, meleeRes: 1.0, bulletRes: 1.0, bulletproof: false, wallDmgFrac: 1.0, breachRes: 1.35, cost: null, research: null, color: '#9b927d', metal: 0.05, rough: 0.9, desc: 'Hollow panel door with a weak lock. Easy to smash.' },
  { level: 1, key: 'wood', name: 'Reinforced Wooden Door', hp: 140, meleeRes: 0.6, bulletRes: 0.55, bulletproof: false, wallDmgFrac: 0.55, breachRes: 0.9, research: null, cost: { gash: 40, gold: 8, mats: { scrap: 3 } }, color: '#7a5538', metal: 0.08, rough: 0.82, desc: 'Solid timber with steel bands and a better lock.' },
  { level: 2, key: 'concrete', name: 'Concrete Reinforced Door', hp: 280, meleeRes: 0.35, bulletRes: 0.3, bulletproof: false, wallDmgFrac: 0.28, breachRes: 0.6, research: 'mat_concrete', cost: { gash: 85, gold: 22, electric: 6, mats: { scrap: 6, iron_plate: 1, mech_parts: 2 } }, color: '#8b8e8a', metal: 0.1, rough: 0.88, desc: 'Heavy concrete core in a reinforced steel frame.' },
  { level: 3, key: 'iron', name: 'Iron Security Door', hp: 560, meleeRes: 0.18, bulletRes: 0.15, bulletproof: false, wallDmgFrac: 0.15, breachRes: 0.38, research: 'mat_iron', cost: { gash: 140, gold: 42, electric: 14, mats: { scrap: 10, iron_plate: 4, mech_parts: 2 } }, color: '#514c47', metal: 0.65, rough: 0.48, desc: 'Riveted iron slab with a heavy security lock.' },
  { level: 4, key: 'steel', name: 'Heavy Steel Door', hp: 1120, meleeRes: 0.08, bulletRes: 0.06, bulletproof: false, wallDmgFrac: 0.07, breachRes: 0.22, research: 'mat_steel', cost: { gash: 220, gold: 70, electric: 30, mats: { steel_plate: 3, iron_plate: 2, mech_parts: 3 } }, color: '#323b45', metal: 0.85, rough: 0.34, desc: 'Layered steel door with advanced locks and heavy breach resistance.' },
  { level: 5, key: 'titanium', name: 'Titanium Security Door', hp: 2240, meleeRes: 0.03, bulletRes: 0, bulletproof: true, wallDmgFrac: 0.02, breachRes: 0.08, research: 'mat_titanium', cost: { gash: 340, gold: 120, electric: 65, mats: { titanium_plate: 4, steel_plate: 2, elec_parts: 2 } }, color: '#9fb4c6', metal: 0.8, rough: 0.26, desc: 'Endgame security. Bulletproof, self-locking titanium frame and slab.' },
];

/** Door tier for level >= 0. Level 6+ continues beyond titanium with doubled HP and cost. */
export function getDoorTier(level) {
  const lv = Math.max(0, Math.floor(level || 0));
  if (lv <= 5) return { ...DOOR_TIERS_BASE[lv], level: lv };
  const ex = lv - 5, base = DOOR_TIERS_BASE[5];
  return { ...base, level: lv, key: 'titanium', name: `Titanium Security Door MK ${roman(ex + 1)}`, hp: base.hp * Math.pow(2, ex), cost: scaleCost(base.cost, Math.pow(2, ex)) };
}
export function nextDoorTier(level) { return getDoorTier((level || 0) + 1); }
export function doorUpgradeCost(level) { return nextDoorTier(level).cost; }
export const DOOR_TIERS = DOOR_TIERS_BASE.map((d, i) => ({ ...d }));
// Backwards-compatible view used by older UI code.
export const DOOR_LEVELS = DOOR_TIERS;

// Door/wall damage from non-bullet sources (melee, explosion, breaching).
export function structureDamage(tier, amount, kind = 'melee') {
  if (!tier) return amount;
  if (kind === 'bullet') return tier.bulletproof ? 0 : amount * tier.wallDmgFrac;
  if (kind === 'explosive') return amount * (tier.breachRes || 0.5);
  return amount * (tier.meleeRes || 0.5);
}

// ============================================================ RESEARCH
export const RESEARCH_NODES = [
  { id: 'mat_concrete', name: 'Material Science I — Concrete', icon: '▦', desc: 'Unlocks Concrete walls and doors. Concrete resists handguns and long guns.', cost: { points: 2, gash: 30, gold: 10 }, req: null, unlocks: 'Wall & Door Tier 3 (Concrete)' },
  { id: 'mat_iron', name: 'Ferrous Metallurgy — Iron', icon: '▤', desc: 'Unlocks Iron plating for walls and doors, and the Iron mining rig.', cost: { points: 4, gash: 60, gold: 24, electric: 5, mats: { scrap: 10, mech_parts: 2 } }, req: 'mat_concrete', unlocks: 'Wall & Door Tier 4 (Iron)' },
  { id: 'mat_steel', name: 'Steel Alloys', icon: '▥', desc: 'Unlocks Steel armour for walls and doors, and the Advanced Fabrication Bench.', cost: { points: 6, gash: 100, gold: 45, electric: 15, mats: { iron_plate: 4 } }, req: 'mat_iron', unlocks: 'Wall & Door Tier 5 (Steel)' },
  { id: 'mat_titanium', name: 'Titanium Composite', icon: '◈', desc: 'Unlocks Titanium walls and doors — completely bulletproof endgame fortification.', cost: { points: 10, gash: 180, gold: 80, electric: 40, mats: { steel_plate: 4, elec_parts: 3 } }, req: 'mat_steel', unlocks: 'Wall & Door Tier 6 (Titanium)' },
  { id: 'weapons_advanced', name: 'Advanced Ballistics', icon: '⌖', desc: 'Weapon reinforcement costs 15% less. Improves weapon handling at high tiers.', cost: { points: 4, gash: 60, gold: 30 }, req: null, unlocks: 'Weapon workshop efficiency' },
  { id: 'power_grid', name: 'High-Output Grid', icon: '⚡', desc: 'Generator power capacity +1 and electrical output +50%.', cost: { points: 3, gash: 50, gold: 20, electric: 10 }, req: null, unlocks: 'Power grid upgrade' },
  { id: 'production', name: 'Lean Production', icon: '⛭', desc: 'Every producer outputs +35% and holds +50% stock.', cost: { points: 3, gash: 40, gold: 15 }, req: null, unlocks: 'Production efficiency' },
  { id: 'security_ai', name: 'Automated Security', icon: '📡', desc: 'Turrets deal +50% damage with +2 m range. Security scans last 25% longer.', cost: { points: 3, gash: 60, gold: 25, electric: 8 }, req: null, unlocks: 'Security network' },
  { id: 'endgame', name: 'Endgame Fabrication', icon: '🛰', desc: 'Unlocks the High-Tier Fabrication Facility and endgame composite recipes.', cost: { points: 8, gash: 150, gold: 70, electric: 35, mats: { titanium_plate: 2 } }, req: 'mat_titanium', unlocks: 'Endgame fabrication' },
];
export const RESEARCH_BY_ID = Object.fromEntries(RESEARCH_NODES.map(n => [n.id, n]));

export function researchUnlocked(profile, id) { return !!(profile?.research?.unlocked || []).includes(id); }
export function computeResearchFx(unlocked = []) {
  const fx = {};
  const has = id => unlocked.includes(id);
  if (has('power_grid')) { fx.generator = (fx.generator || 0) + 0.5; fx.powerCap = (fx.powerCap || 0) + 1; }
  if (has('security_ai')) { fx.turretDmg = (fx.turretDmg || 0) + 0.5; fx.turretRange = (fx.turretRange || 0) + 2; fx.scanTime = (fx.scanTime || 0) + 0.25; }
  if (has('weapons_advanced')) fx.reinforceDiscount = 0.15;
  return fx;
}

// ============================================================ PRODUCERS
// Each producer accumulates stock in item.stock up to its cap. Collecting converts it into the resource/material.
// Currency producers and the Storage Locker pay the player automatically (see autoCollects).
export const FURNITURE_PROD = {
  generator: { key: 'electric', rateStat: 'genRate', capStat: 'stockCap', capBase: 12, name: 'Generator', bonusKey: 'scrap', bonusRate: 0.5 },
  scrap_gen: { key: 'scrap', rateStat: 'genRate', capStat: 'stockCap', capBase: 12, name: 'Basic Scrap Generator' },
  gold_gen: { key: 'gold', rateStat: 'genRate', capStat: 'stockCap', capBase: 8, name: 'Gold Recovery Machine', bonusKey: 'scrap' },
  processor: { key: 'scrap', rateStat: 'genRate', capStat: 'stockCap', capBase: 24, name: 'Industrial Resource Processor' },
  mining_rig: { key: 'iron_plate', rateStat: 'genRate', capStat: 'stockCap', capBase: 6, name: 'Advanced Mining Machine' },
  recycling_plant: { key: 'scrap', rateStat: 'genRate', capStat: 'stockCap', capBase: 36, name: 'Automated Recycling Facility', bonusKey: 'gash', bonusRate: 0.5 },
  data_gen: { key: 'research', rateStat: 'genRate', capStat: 'stockCap', capBase: 6, name: 'Research Data Generator' },
  research_lab: { key: 'research', rateStat: 'genRate', capStat: 'stockCap', capBase: 4, name: 'Research Laboratory' },
  fab_facility: { key: 'titanium_plate', rateStat: 'genRate', capStat: 'stockCap', capBase: 3, name: 'High-Tier Fabrication Facility' },
};
export const PRODUCER_TYPES = Object.keys(FURNITURE_PROD);
// GASH, GOLD, ELECTRIC and CASH are the wallet currencies.
export const CURRENCY_KEYS = ['gash', 'gold', 'electric', 'cash'];
export function isCurrencyKey(k) { return CURRENCY_KEYS.includes(k); }
/** True when a producer or locker gives currency and collects itself without a manual Collect action. */
export function autoCollects(type) {
  if (type === 'storage') return true;
  if (type === 'generator') return true; // generator pays every second already
  const pr = FURNITURE_PROD[type]; if (!pr) return false;
  return CURRENCY_KEYS.includes(pr.key) || (!!pr.bonusKey && CURRENCY_KEYS.includes(pr.bonusKey));
}
export function prodKeyName(key) {
  if (key === 'electric') return 'ELECTRIC';
  if (key === 'gash') return 'GASH';
  if (key === 'gold') return 'GOLD';
  if (key === 'cash') return 'CASH';
  if (key === 'research') return 'RESEARCH';
  return MATERIAL_INFO[key]?.name || key;
}

// ============================================================ WORKSHOP RECIPES
// outputs: mats, ammo, medkits, armor, resources, research. Costs use gash/gold/electric/mats.
const R = (name, desc, cost, out, extra = {}) => ({ name, desc, cost, out, ...extra });

export const BENCH_RECIPES = {
  mechanical_bench: [
    R('Mechanical Parts ×2', 'Machine gears, hinges and brackets from scrap.', { gash: 12, gold: 4, mats: { scrap: 4 } }, { mats: { mech_parts: 2 } }),
    R('Generator Coil', 'Rebuild a coil assembly: yields parts and stored charge.', { gash: 18, gold: 6, electric: 2, mats: { scrap: 5, mech_parts: 1 } }, { electric: 10, mats: { mech_parts: 1 } }),
    R('Door Mechanism', 'Heavy hinges and lock bars for reinforced doors.', { gash: 22, gold: 8, mats: { scrap: 6, mech_parts: 2 } }, { mats: { mech_parts: 3, iron_plate: 1 } }),
    R('Repair Components', 'Precision components for machinery and structures.', { gash: 16, gold: 6, mats: { scrap: 6 } }, { mats: { mech_parts: 2, compounds: 1 } }),
  ],
  foundry: [
    R('Iron Plate ×2', 'Smelt scrap into iron plating.', { gash: 12, mats: { scrap: 6 } }, { mats: { iron_plate: 2 } }),
    R('Steel Plate', 'Alloy iron plates into hardened steel (needs Steel Alloys research).', { gash: 18, electric: 4, mats: { iron_plate: 2, scrap: 4 } }, { mats: { steel_plate: 1 } }, { research: 'mat_steel' }),
    R('Structural Metal Panels', 'Thick panels for walls and machinery.', { gash: 20, electric: 3, mats: { scrap: 8, iron_plate: 1 } }, { mats: { iron_plate: 2, steel_plate: 1 } }, { research: 'mat_iron' }),
  ],
  fab_bench: [
    R('Titanium Plate', 'Fabricate a titanium composite plate (needs Titanium Composite research).', { gash: 40, electric: 14, mats: { steel_plate: 2, elec_parts: 1 } }, { mats: { titanium_plate: 1 } }, { research: 'mat_titanium', power: 4 }),
    R('Advanced Armour Panel', 'Composite plating for endgame fortifications.', { gash: 46, electric: 16, mats: { titanium_plate: 1, steel_plate: 2 } }, { mats: { titanium_plate: 1, steel_plate: 1 } }, { research: 'endgame', power: 4 }),
    R('Precision Machine Parts', 'High-grade components for endgame machines.', { gash: 24, electric: 8, mats: { steel_plate: 1, mech_parts: 2 } }, { mats: { mech_parts: 3, elec_parts: 2 } }, { power: 4 }),
  ],
  electronics_bench: [
    R('Electronic Parts ×2', 'Strip and rebuild circuits from salvage.', { gash: 10, gold: 6, electric: 3, mats: { scrap: 3 } }, { mats: { elec_parts: 2 } }),
    R('Sensor Array', 'Motion sensors and camera modules.', { gash: 18, gold: 8, electric: 4, mats: { elec_parts: 1 } }, { mats: { elec_parts: 2, mech_parts: 1 } }),
    R('Battery Bank', 'Store charge in a battery pack.', { gash: 16, electric: 2, mats: { scrap: 4, elec_parts: 1 } }, { electric: 14, mats: { elec_parts: 1 } }),
  ],
  armorsmith_bench: [
    R('Body Armour', 'Hammer plates and strap a vest. Restores 25 armour.', { gash: 20, gold: 6, mats: { scrap: 5 } }, { armor: 25 }),
    R('Steel Helmet & Plates', 'Reinforced protection. Restores 40 armour.', { gash: 28, gold: 12, mats: { scrap: 6, iron_plate: 1 } }, { armor: 40 }, { power: 1 }),
    R('Composite Armour', 'Advanced plates. Restores 80 armour.', { gash: 45, gold: 24, mats: { steel_plate: 1, compounds: 1 } }, { armor: 80 }, { power: 2 }),
  ],
  medical_lab: [
    R('Medkit ×2', 'Sterile trauma kits.', { gash: 22, gold: 10, mats: { compounds: 1 } }, { medkits: 2 }),
    R('Advanced Recovery Kit', 'Concentrated stimulants and dressings: 3 medkits.', { gash: 34, gold: 18, electric: 4, mats: { compounds: 2, elec_parts: 1 } }, { medkits: 3 }, { power: 1 }),
  ],
  chemical_bench: [
    R('Compounds ×3', 'Process scrap and solvents into adhesives and coatings.', { gash: 8, electric: 2, mats: { scrap: 4 } }, { mats: { compounds: 3 } }),
    R('Protective Coating', 'Coat metal for fortification work.', { gash: 16, electric: 3, mats: { scrap: 5, compounds: 1 } }, { mats: { compounds: 2, steel_plate: 1 } }, { power: 1 }),
    R('Industrial Adhesive', 'Bonding agent for composite panels.', { gash: 12, gold: 4, mats: { scrap: 6 } }, { mats: { compounds: 2 } }),
  ],
  ammo_bench: [
    R('Ammo Components ×3', 'Form casings, primers and propellant from scrap.', { gash: 10, gold: 4, mats: { scrap: 4 } }, { mats: { ammo_parts: 3 } }),
    R('9mm Rounds ×24', 'Load pistol and SMG ammunition.', { gash: 12, mats: { ammo_parts: 2 } }, { ammo: { '9mm': 24 } }),
    R('5.56 Rounds ×30', 'Load rifle ammunition.', { gash: 18, gold: 4, mats: { ammo_parts: 3 } }, { ammo: { '5.56': 30 } }, { power: 1 }),
    R('12g Shells ×16', 'Load shotgun shells.', { gash: 16, mats: { ammo_parts: 3 } }, { ammo: { '12g': 16 } }, { power: 1 }),
    R('7.62 Rounds ×24', 'Load heavy rifle ammunition.', { gash: 22, gold: 6, mats: { ammo_parts: 4 } }, { ammo: { '7.62': 24 } }, { power: 1 }),
  ],
  recycling_bench: [
    R('Sort Scrap', 'Strip recyclable material into usable scrap.', { gash: 6, electric: 1 }, { mats: { scrap: 6 } }),
    R('Reclaim Iron', 'Melt scrap down into an iron plate.', { gash: 8, electric: 2, mats: { scrap: 8 } }, { mats: { iron_plate: 1 } }),
    R('Reclaim Electronics', 'Recover circuits from scrapped devices.', { gash: 10, mats: { scrap: 4 } }, { mats: { elec_parts: 1, scrap: 2 } }),
  ],
  furniture_workshop: [
    R('Locker Kit', 'Pre-fabricated panels for storage builds.', { gash: 14, gold: 4, mats: { scrap: 5 } }, { mats: { mech_parts: 1, compounds: 1 } }),
    R('Reinforced Frame', 'Timber and steel framing kit.', { gash: 18, mats: { scrap: 6, mech_parts: 1 } }, { mats: { iron_plate: 1, mech_parts: 1 } }),
  ],
  construction_desk: [
    R('Structural Supports', 'Bracing stock for wall and door upgrades.', { gash: 12, mats: { scrap: 4 } }, { mats: { mech_parts: 1, compounds: 1 } }),
    R('Blueprint Set', 'Plan review: converts scrap into research references.', { gash: 16, gold: 6, mats: { scrap: 4 } }, { research: 1 }),
  ],
  trade_terminal: [
    R('Sell Scrap ×5', 'Trade raw scrap for GASH.', { mats: { scrap: 5 } }, { gash: 22, gold: 2 }),
    R('Sell Iron Plate', 'Trade smelted iron for GOLD.', { mats: { iron_plate: 1 } }, { gold: 18, gash: 6 }),
    R('Buy Scrap ×4', 'Buy raw scrap with GASH.', { gash: 24 }, { mats: { scrap: 4 } }),
    R('Buy Iron Plate', 'Buy smelted iron with currency.', { gash: 32, gold: 16 }, { mats: { iron_plate: 1 } }),
    R('Buy Mechanical Parts', 'Buy precision parts with currency.', { gash: 20, gold: 12 }, { mats: { mech_parts: 1 } }),
  ],
  research_lab: [],
};
export const BENCH_TYPES = Object.keys(BENCH_RECIPES);

export function outputText(out) {
  if (!out) return '';
  const bits = [];
  if (out.gash) bits.push(`+${out.gash} GASH`); if (out.gold) bits.push(`+${out.gold} GOLD`); if (out.electric) bits.push(`+${out.electric} ELECTRIC`);
  if (out.research) bits.push(`+${out.research} RESEARCH`);
  if (out.mats) { const t = matText(out.mats); if (t) bits.push('+' + t); }
  for (const [a, n] of Object.entries(out.ammo || {})) bits.push(`+${n} ${a} ROUNDS`);
  if (out.medkits) bits.push(`+${out.medkits} MEDKIT${out.medkits > 1 ? 'S' : ''}`);
  if (out.armor) bits.push(`+${out.armor} ARMOUR`);
  return bits.join(' · ');
}

// ============================================================ ROOM EXPANSION
export const EXPANSION_TIERS = [
  { tier: 1, name: 'Starter Room', desc: 'Single room. Basic walls, basic door, minimal storage.', extraRooms: 0, storageBonus: 0, buildCap: 48 },
  { tier: 2, name: 'Expanded Room', desc: 'Claim an adjacent section: extra space, storage and a second work area.', extraRooms: 1, storageBonus: 60, buildCap: 56, cost: { gash: 110, gold: 38, electric: 14, mats: { scrap: 14, mech_parts: 2 } } },
  { tier: 3, name: 'Large Room', desc: 'Two extra sections. Dedicated storage, armory and manufacturing space.', extraRooms: 2, storageBonus: 170, buildCap: 64, cost: { gash: 210, gold: 75, electric: 30, mats: { scrap: 26, iron_plate: 4, mech_parts: 4 } } },
  { tier: 4, name: 'Industrial Base', desc: 'Three extra sections. Bigger power grid, advanced machinery, multiple defenses.', extraRooms: 3, storageBonus: 340, buildCap: 72, cost: { gash: 380, gold: 140, electric: 60, mats: { steel_plate: 4, mech_parts: 8, elec_parts: 4 } } },
  { tier: 5, name: 'Endgame Bunker', desc: 'Full bunker: four extra sections, titanium-grade security and maximum storage.', extraRooms: 4, storageBonus: 600, buildCap: 80, cost: { gash: 650, gold: 260, electric: 110, mats: { titanium_plate: 3, steel_plate: 6, elec_parts: 8 } } },
];
export function expansionInfo(tier) { return EXPANSION_TIERS[Math.max(0, Math.min(EXPANSION_TIERS.length - 1, (tier || 1) - 1))]; }
/** Cost to upgrade a base from `tier` to `tier + 1`. */
export function expansionCost(tier) {
  const cur = expansionInfo(tier), next = EXPANSION_TIERS[cur.tier];
  return next ? next.cost : null;
}

// ============================================================ HALLWAY BARRICADES
export const HALL_BARRICADES = {
  wood: { key: 'wood', name: 'Wooden Barricade', tier: 1, hp: 190, cost: { gash: 24, mats: { scrap: 6 } }, color: '#7a5a3a', trim: '#4a3524', metal: 0.05, height: 1.35, bulletRes: 0.7, desc: 'Cheap plank barrier. Blocks hallways; burns through bullets quickly.' },
  timber: { key: 'timber', name: 'Reinforced Timber', tier: 2, hp: 430, cost: { gash: 46, gold: 12, mats: { scrap: 8, mech_parts: 1 } }, color: '#8b6238', trim: '#3d3f44', metal: 0.35, height: 1.5, bulletRes: 0.48, desc: 'Braced timber with steel straps. Holds a hallway chokepoint.' },
  metal: { key: 'metal', name: 'Metal Barricade', tier: 3, hp: 920, cost: { gash: 72, gold: 24, electric: 5, mats: { iron_plate: 2, scrap: 6 } }, color: '#6f7479', trim: '#3a3e43', metal: 0.75, height: 1.62, bulletRes: 0.26, desc: 'Riveted iron plates on a heavy frame.' },
  steel: { key: 'steel', name: 'Steel Barricade', tier: 4, hp: 1850, cost: { gash: 118, gold: 40, electric: 12, mats: { steel_plate: 2, mech_parts: 2 } }, color: '#3f4b57', trim: '#222a32', metal: 0.88, height: 1.8, bulletRes: 0.1, desc: 'Welded steel slab. Soaks enormous damage and stops most rounds.' },
};
export const HALL_BARRICADE_KEYS = Object.keys(HALL_BARRICADES);

// ============================================================ HALLWAY TRAPS
export const HALL_TRAPS = {
  alarm: { key: 'alarm', name: 'Alarm Trap', kind: 'alarm', hp: 40, cost: { gash: 32, gold: 9, electric: 2, mats: { elec_parts: 1 } }, color: '#4a3a3a', glow: '#ff4a3a', desc: 'Screams when an enemy crosses it and wakes the building.' },
  shock: { key: 'shock', name: 'Electrical Trap', kind: 'shock', hp: 55, dmg: 46, slow: 2.6, cost: { gash: 44, gold: 14, electric: 6, mats: { elec_parts: 1, mech_parts: 1 } }, color: '#3a4048', glow: '#63d8f0', desc: 'Hidden floor capacitor. Shocks and slows intruders.' },
  tripwire: { key: 'tripwire', name: 'Tripwire', kind: 'snare', hp: 30, slow: 3.2, cost: { gash: 20, mats: { scrap: 4, compounds: 1 } }, color: '#4a463a', glow: '#ffb84a', desc: 'Near-invisible wire that snags legs and slows enemies.' },
  noise: { key: 'noise', name: 'Noise Trap', kind: 'noise', hp: 30, cost: { gash: 18, mats: { scrap: 3, mech_parts: 1 } }, color: '#3d4038', glow: '#c8ff6a', desc: 'Loud can-and-wire alarm. Draws survivors to the hallway.' },
  sensor: { key: 'sensor', name: 'Motion Sensor', kind: 'sensor', hp: 45, cost: { gash: 36, gold: 10, electric: 3, mats: { elec_parts: 1 } }, color: '#343d46', glow: '#8affd0', desc: 'Marks intruders on your HUD and alerts you when someone passes.' },
};
export const HALL_TRAP_KEYS = Object.keys(HALL_TRAPS);

export function hallRepairCost(def, missingFrac) {
  const f = Math.max(0.1, Math.min(1, missingFrac));
  const c = { gash: Math.ceil((def.cost.gash || 0) * 0.45 * f), gold: Math.ceil((def.cost.gold || 0) * 0.45 * f), electric: Math.ceil((def.cost.electric || 0) * 0.3 * f), mats: {} };
  for (const [k, v] of Object.entries(def.cost.mats || {})) c.mats[k] = Math.max(1, Math.ceil(v * 0.5 * f));
  return c;
}
/** Cost to upgrade a barricade to the next tier (difference in price plus labour). */
export function barricadeUpgradeCost(def) {
  const keys = HALL_BARRICADE_KEYS; const i = keys.indexOf(def.key);
  if (i < 0 || i >= keys.length - 1) return null;
  const next = HALL_BARRICADES[keys[i + 1]];
  const c = { gash: Math.max(1, Math.ceil(next.cost.gash - (def.cost.gash || 0) * 0.5)), gold: Math.max(0, Math.ceil((next.cost.gold || 0) - (def.cost.gold || 0) * 0.5)), electric: Math.max(0, Math.ceil((next.cost.electric || 0) - (def.cost.electric || 0) * 0.5)), mats: {} };
  for (const [k, v] of Object.entries(next.cost.mats || {})) c.mats[k] = Math.max(1, Math.ceil(v - (def.cost.mats?.[k] || 0) * 0.4));
  return c;
}

// ============================================================ TURRET FIRING PORTS
export const FIRING_PORTS = [
  { level: 1, name: 'Reinforced Firing Port', minWall: 2, hpBonus: 70, cost: { gash: 48, gold: 16, electric: 4, mats: { iron_plate: 1, mech_parts: 1 } }, desc: 'Narrow armored slot cut into the wall. Bullets and turrets fire through the aperture only.' },
  { level: 2, name: 'Armored Turret Aperture', minWall: 4, hpBonus: 140, cost: { gash: 96, gold: 34, electric: 10, mats: { steel_plate: 1, mech_parts: 2, elec_parts: 1 } }, desc: 'Wider reinforced mount with a steel shutter and status light.' },
  { level: 3, name: 'Titanium Firing Port', minWall: 6, req: 'mat_titanium', hpBonus: 260, cost: { gash: 170, gold: 60, electric: 22, mats: { titanium_plate: 1, elec_parts: 2 } }, desc: 'Titanium-framed aperture. The surrounding titanium wall stays bulletproof.' },
];
export function nextPortInfo(sec, wallTierLevel) {
  const cur = sec?.port?.level || 0;
  for (const p of FIRING_PORTS) {
    if (p.level <= cur) continue;
    if (wallTierLevel < p.minWall) return { locked: true, need: p, reason: `Requires wall tier ${p.minWall}` };
    return { locked: false, need: p, upgrade: cur > 0 };
  }
  return { locked: true, maxed: true, need: null, reason: 'Maximum port level' };
}
