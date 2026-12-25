// Weapon definitions, rarities, attachments and ammunition.
// Rarity changes handling, durability, modification slots and traits — never a flat damage multiplier.

export const RARITY = [
  null,
  { tier: 1, name: 'Common', color: '#aeb6bd', glow: '#9aa5ad', dura: 1.0, spread: 1.0, reload: 1.0, noise: 1.0, slots: 0, trait: null, xp: 0 },
  { tier: 2, name: 'Uncommon', color: '#73c98d', glow: '#3e8e57', dura: 1.15, spread: 0.95, reload: 0.96, noise: 1.0, slots: 0, trait: null, xp: 10 },
  { tier: 3, name: 'Rare', color: '#65aeea', glow: '#2e73ad', dura: 1.3, spread: 0.9, reload: 0.9, noise: 0.96, slots: 1, trait: null, xp: 25 },
  { tier: 4, name: 'Epic', color: '#c184f2', glow: '#7c3bb0', dura: 1.5, spread: 0.85, reload: 0.84, noise: 0.92, slots: 2, trait: 'epic', xp: 60 },
  { tier: 5, name: 'Legendary', color: '#ffb648', glow: '#b06a12', dura: 1.8, spread: 0.8, reload: 0.78, noise: 0.86, slots: 2, trait: 'legendary', xp: 130 },
  { tier: 6, name: 'Mythic', color: '#ff4d5a', glow: '#a3121e', dura: 2.2, spread: 0.74, reload: 0.72, noise: 0.8, slots: 3, trait: 'mythic', xp: 300 },
];

export const TRAITS = {
  Steady: { name: 'Steady', desc: '-15% spread while aiming', tier: 4 },
  Swift: { name: 'Swift', desc: '-12% reload time', tier: 4 },
  Keen: { name: 'Keen', desc: '+12% effective range and +8% accuracy', tier: 4 },
  Vampiric: { name: 'Vampiric', desc: 'Restore 9 health on kill', tier: 5 },
  Silent: { name: 'Silent', desc: '-45% weapon noise', tier: 5 },
  Executioner: { name: 'Executioner', desc: '+28% damage to targets under 40% health', tier: 5 },
  Rending: { name: 'Rending', desc: 'Shots ignore 50% of target armor', tier: 5 },
  LastRite: { name: 'Last Rite', desc: '+30% damage to targets under 35% health, heal 14 on kill, -25% noise', tier: 6 },
};
const TRAIT_POOLS = {
  epic: ['Steady', 'Swift', 'Keen'],
  legendary: ['Vampiric', 'Silent', 'Executioner', 'Rending'],
  mythic: ['LastRite'],
};

export function rollTrait(tier, rng = Math.random) {
  const key = RARITY[tier]?.trait;
  if (!key) return null;
  const pool = TRAIT_POOLS[key];
  return pool[Math.floor(rng() * pool.length)];
}

export const ATTACHMENTS = {
  suppressor: { name: 'Suppressor', icon: '◉', desc: '-55% noise, slight damage and range loss', cats: ['sidearm', 'smg', 'rifle', 'sniper'], cost: { gash: 30, gold: 18, electric: 4 }, fx: { noise: 0.45, dmg: 0.94, range: 0.9 } },
  red_dot: { name: 'Red Dot Sight', icon: '⌖', desc: '-18% spread', cats: ['sidearm', 'smg', 'rifle', 'shotgun'], cost: { gash: 22, gold: 14, electric: 3 }, fx: { spread: 0.82 } },
  scope: { name: 'Marksman Scope', icon: '◎', desc: '-32% spread, +25% range, slower aim', cats: ['rifle', 'sniper'], cost: { gash: 35, gold: 24, electric: 5 }, fx: { spread: 0.68, range: 1.25, aimSlow: 1.12 } },
  extended_mag: { name: 'Extended Magazine', icon: '▤', desc: '+40% magazine capacity', cats: ['sidearm', 'smg', 'rifle', 'shotgun'], cost: { gash: 28, gold: 12, electric: 2 }, fx: { mag: 1.4 } },
  foregrip: { name: 'Foregrip', icon: '⊢', desc: '-14% spread, slightly faster follow-up', cats: ['smg', 'rifle', 'shotgun'], cost: { gash: 25, gold: 10, electric: 2 }, fx: { spread: 0.86, rate: 0.97 } },
  heavy_kit: { name: 'Heavy Caliber Kit', icon: '▲', desc: '+8% damage, slower fire, heavier', cats: ['sidearm', 'rifle', 'sniper'], cost: { gash: 40, gold: 30, electric: 6 }, fx: { dmg: 1.08, rate: 1.06, weight: 1.15 } },
};

export const AMMO = {
  '9mm': { name: '9mm Rounds', short: '9mm', pack: 12, cost: { gash: 8, gold: 3 }, color: '#c8a85a' },
  '.357': { name: '.357 Magnum', short: '.357', pack: 6, cost: { gash: 10, gold: 4 }, color: '#d4b263' },
  '.45': { name: '.45 ACP', short: '.45', pack: 8, cost: { gash: 11, gold: 5 }, color: '#c9a35e' },
  '12g': { name: '12 Gauge Shells', short: '12g', pack: 6, cost: { gash: 12, gold: 4 }, color: '#b95c4a' },
  '5.56': { name: '5.56 Rifle Rounds', short: '5.56', pack: 15, cost: { gash: 16, gold: 7, electric: 1 }, color: '#b7a478' },
  '7.62': { name: '7.62 Rifle Rounds', short: '7.62', pack: 12, cost: { gash: 20, gold: 9, electric: 2 }, color: '#b89a6d' },
  '.308': { name: '.308 Precision', short: '.308', pack: 8, cost: { gash: 26, gold: 14, electric: 2 }, color: '#b09a7a' },
  '.50': { name: '.50 BMG', short: '.50', pack: 4, cost: { gash: 40, gold: 24, electric: 4 }, color: '#a8a39a' },
  '40mm': { name: '40mm Grenades', short: '40mm', pack: 1, cost: { gash: 45, gold: 30, electric: 6 }, color: '#c5a339' },
  rocket: { name: 'Rocket', short: 'RKT', pack: 1, cost: { gash: 70, gold: 50, electric: 10 }, color: '#c96b3c' },
};

export const CATEGORY_NAMES = {
  melee: 'Melee', sidearm: 'Sidearm', shotgun: 'Shotgun', smg: 'SMG', rifle: 'Assault Rifle', sniper: 'Sniper', launcher: 'Launcher',
};

// range = effective range in metres. spread = cone half-angle in degrees. noise = metres the sound travels.
export const WEAPONS = {
  fists: { id: 'fists', name: 'Bare Knuckles', cat: 'melee', rarity: 1, dmg: 11, rate: 0.5, range: 1.9, spread: 0, noise: 3, weight: 0, melee: true, craft: null, desc: 'Quiet and desperate.' },
  pipe: { id: 'pipe', name: 'Lead Pipe', cat: 'melee', rarity: 1, dmg: 21, rate: 0.62, range: 2.3, spread: 0, noise: 6, weight: 2.2, melee: true, craft: { gash: 25 }, station: 'melee', desc: 'A bent length of plumbing. Better than nothing.' },
  bat: { id: 'bat', name: 'Barbed Bat', cat: 'melee', rarity: 1, dmg: 27, rate: 0.72, range: 2.5, spread: 0, noise: 6, weight: 2.8, melee: true, craft: { gash: 35, gold: 5 }, station: 'melee', desc: 'Home-run finish. Slow swing.' },
  crowbar: { id: 'crowbar', name: 'Steel Crowbar', cat: 'melee', rarity: 2, dmg: 25, rate: 0.58, range: 2.3, spread: 0, noise: 6, weight: 2.6, melee: true, pen: 0.35, craft: { gash: 40, gold: 10 }, station: 'melee', desc: 'Armor-piercing hook. Opens more than doors.' },
  knife: { id: 'knife', name: 'Combat Knife', cat: 'melee', rarity: 2, dmg: 19, rate: 0.36, range: 1.85, spread: 0, noise: 2, weight: 0.8, melee: true, pen: 0.15, backstab: 2.0, craft: { gash: 35, gold: 10 }, station: 'melee', desc: 'Fast and silent. Double damage from behind.' },
  machete: { id: 'machete', name: 'Jungle Machete', cat: 'melee', rarity: 3, dmg: 33, rate: 0.54, range: 2.2, spread: 0, noise: 4, weight: 1.6, melee: true, pen: 0.2, craft: { gash: 55, gold: 20, electric: 4 }, station: 'melee', desc: 'Wide blade, clean cuts.' },
  axe: { id: 'axe', name: 'Fire Axe', cat: 'melee', rarity: 3, dmg: 45, rate: 0.88, range: 2.4, spread: 0, noise: 6, weight: 3.6, melee: true, pen: 0.25, craft: { gash: 65, gold: 25, electric: 6 }, station: 'melee', desc: 'Heavy head, brutal damage.' },
  sledge: { id: 'sledge', name: 'Sledgehammer', cat: 'melee', rarity: 4, dmg: 64, rate: 1.22, range: 2.65, spread: 0, noise: 8, weight: 6.2, melee: true, pen: 0.5, stagger: 0.8, craft: { gash: 95, gold: 45, electric: 15 }, station: 'melee', desc: 'Slow, exhausting, crushing.' },
  breaker: { id: 'breaker', name: 'Riot Breaker', cat: 'melee', rarity: 5, dmg: 42, rate: 0.5, range: 2.25, spread: 0, noise: 5, weight: 3.2, melee: true, pen: 0.5, stagger: 0.5, craft: { gash: 140, gold: 70, electric: 35 }, station: 'melee', tierReq: 3, skillReq: 'armory_a2', desc: 'Electrified shock baton. Staggers survivors.' },

  pistol: { id: 'pistol', name: 'Worn M1911', cat: 'sidearm', rarity: 1, dmg: 23, rate: 0.27, mag: 8, reload: 1.55, spread: 1.0, range: 34, noise: 22, weight: 1.1, ammo: '9mm', craft: { gash: 45, gold: 12 }, station: 'armory', desc: 'Reliable sidearm with a worn grip.' },
  snub: { id: 'snub', name: 'Compact Nine', cat: 'sidearm', rarity: 1, dmg: 17, rate: 0.2, mag: 7, reload: 1.25, spread: 1.4, range: 26, noise: 20, weight: 0.9, ammo: '9mm', craft: { gash: 35, gold: 8 }, station: 'armory', desc: 'Light, fast to reload, easy to carry.' },
  revolver: { id: 'revolver', name: 'Rusty .357', cat: 'sidearm', rarity: 2, dmg: 41, rate: 0.55, mag: 6, reload: 2.15, spread: 0.6, range: 42, noise: 30, weight: 1.3, ammo: '.357', craft: { gash: 65, gold: 25, electric: 2 }, station: 'armory', desc: 'Six heavy shots. Slow to reload.' },
  heavy_pistol: { id: 'heavy_pistol', name: 'Warhammer .45', cat: 'sidearm', rarity: 3, dmg: 35, rate: 0.33, mag: 7, reload: 1.75, spread: 0.95, range: 38, noise: 28, weight: 1.6, ammo: '.45', craft: { gash: 80, gold: 40, electric: 6 }, station: 'armory', tierReq: 2, desc: 'Hard-hitting hand cannon.' },

  pump: { id: 'pump', name: 'Pump Shotgun', cat: 'shotgun', rarity: 2, dmg: 11, pellets: 8, rate: 0.92, mag: 6, reload: 3.0, spread: 4.6, range: 15, noise: 38, weight: 3.4, ammo: '12g', craft: { gash: 85, gold: 30, electric: 3 }, station: 'armory', tierReq: 2, desc: 'Devastating in tight hallways.' },
  double: { id: 'double', name: 'Sawed-Off Double', cat: 'shotgun', rarity: 2, dmg: 15, pellets: 8, rate: 0.95, mag: 2, reload: 1.9, spread: 5.2, range: 12, noise: 40, weight: 2.6, ammo: '12g', craft: { gash: 75, gold: 24 }, station: 'armory', desc: 'Two brutal shots. Very loud.' },
  auto_shotgun: { id: 'auto_shotgun', name: 'Breacher Auto', cat: 'shotgun', rarity: 4, dmg: 9, pellets: 8, rate: 0.42, mag: 8, reload: 2.6, spread: 4.0, range: 17, noise: 38, weight: 4.2, ammo: '12g', auto: true, craft: { gash: 140, gold: 70, electric: 18 }, station: 'armory', tierReq: 3, skillReq: 'armory_b2', desc: 'Semi-auto room clearer.' },

  smg_compact: { id: 'smg_compact', name: 'Skorpion SMG', cat: 'smg', rarity: 2, dmg: 13, rate: 0.075, mag: 20, reload: 1.65, spread: 2.0, range: 24, noise: 28, weight: 2.2, ammo: '9mm', auto: true, craft: { gash: 75, gold: 25, electric: 4 }, station: 'armory', tierReq: 2, desc: 'Light machine pistol, sprays fast.' },
  smg_tactical: { id: 'smg_tactical', name: 'MP-5 Tactical', cat: 'smg', rarity: 3, dmg: 17, rate: 0.085, mag: 30, reload: 2.1, spread: 1.45, range: 31, noise: 28, weight: 2.9, ammo: '9mm', auto: true, craft: { gash: 105, gold: 45, electric: 10 }, station: 'armory', tierReq: 2, desc: 'Controlled bursts and a steady sight picture.' },
  smg_highcap: { id: 'smg_highcap', name: 'Vector .45', cat: 'smg', rarity: 4, dmg: 18, rate: 0.065, mag: 40, reload: 2.4, spread: 1.65, range: 28, noise: 29, weight: 3.0, ammo: '.45', auto: true, craft: { gash: 150, gold: 65, electric: 20 }, station: 'armory', tierReq: 3, desc: 'Forty rounds of .45 and a hungry appetite.' },

  ak: { id: 'ak', name: 'Worn AKM', cat: 'rifle', rarity: 2, dmg: 26, rate: 0.11, mag: 30, reload: 2.6, spread: 1.35, range: 45, noise: 35, weight: 3.8, ammo: '7.62', auto: true, craft: { gash: 110, gold: 40, electric: 8 }, station: 'armory', tierReq: 2, desc: 'Loose tolerances, hard kicks.' },
  m4: { id: 'm4', name: 'M4 Tactical', cat: 'rifle', rarity: 3, dmg: 24, rate: 0.085, mag: 30, reload: 2.25, spread: 0.95, range: 48, noise: 32, weight: 3.4, ammo: '5.56', auto: true, craft: { gash: 130, gold: 55, electric: 14 }, station: 'armory', tierReq: 2, desc: 'Balanced, accurate, modular.' },
  burst: { id: 'burst', name: 'Burst Carbine', cat: 'rifle', rarity: 4, dmg: 27, rate: 0.095, mag: 24, reload: 2.1, spread: 0.75, range: 48, noise: 32, weight: 3.3, ammo: '5.56', burst: 3, craft: { gash: 160, gold: 75, electric: 22 }, station: 'armory', tierReq: 3, desc: 'Three-round bursts with a tight group.' },
  fullauto: { id: 'fullauto', name: 'Heavy Auto Rifle', cat: 'rifle', rarity: 4, dmg: 29, rate: 0.08, mag: 40, reload: 2.75, spread: 1.05, range: 50, noise: 36, weight: 4.6, ammo: '7.62', auto: true, craft: { gash: 175, gold: 80, electric: 26 }, station: 'armory', tierReq: 3, skillReq: 'armory_b2', desc: 'Belt-fed brute. Heavy, loud, relentless.' },

  bolt: { id: 'bolt', name: 'Bolt-Action Rifle', cat: 'sniper', rarity: 3, dmg: 82, rate: 1.35, mag: 5, reload: 3.0, spread: 0.22, range: 80, noise: 46, weight: 4.2, ammo: '7.62', craft: { gash: 135, gold: 60, electric: 12 }, station: 'armory', tierReq: 2, slotsBonus: 1, desc: 'One shot, one statement.' },
  marksman: { id: 'marksman', name: 'Marksman Rifle', cat: 'sniper', rarity: 4, dmg: 62, rate: 0.55, mag: 10, reload: 2.6, spread: 0.32, range: 72, noise: 42, weight: 4.0, ammo: '.308', craft: { gash: 175, gold: 85, electric: 24 }, station: 'armory', tierReq: 3, slotsBonus: 1, desc: 'Semi-auto precision rifle.' },
  antimateriel: { id: 'antimateriel', name: 'Anti-Materiel Rifle', cat: 'sniper', rarity: 5, dmg: 135, rate: 1.8, mag: 3, reload: 3.6, spread: 0.18, range: 95, noise: 55, weight: 7.5, ammo: '.50', craft: { gash: 220, gold: 120, electric: 45 }, station: 'armory', tierReq: 3, skillReq: 'armory_b2', slotsBonus: 1, desc: 'A cannon with a trigger. Punishes everything it touches.' },

  grenade_launcher: { id: 'grenade_launcher', name: 'Grenade Launcher', cat: 'launcher', rarity: 5, dmg: 85, explosive: 4.2, rate: 0.9, mag: 1, reload: 2.8, spread: 1.4, range: 35, noise: 48, weight: 5.2, ammo: '40mm', craft: null, desc: 'Single-shot 40mm launcher. Loot only.' },
  rocket_launcher: { id: 'rocket_launcher', name: 'Rocket Launcher', cat: 'launcher', rarity: 6, dmg: 160, explosive: 5.5, rate: 1.2, mag: 1, reload: 4.0, spread: 1.2, range: 45, noise: 60, weight: 8.0, ammo: 'rocket', craft: null, desc: 'Mythic endgame launcher. One rocket. One answer.' },
};

export const WEAPON_LIST = Object.values(WEAPONS);

/** Compute effective statistics for a weapon instance, including rarity, trait, mods, upgrades and wear. */
export function getWeaponStats(w, skill = {}) {
  const def = WEAPONS[w.defId];
  const r = RARITY[w.rarity] || RARITY[1];
  const s = {
    dmg: def.dmg, rate: def.rate, mag: def.mag || 0, reload: def.reload || 0, spread: def.spread || 0,
    range: def.range, noise: def.noise, weight: def.weight, pellets: def.pellets || 1,
    auto: !!def.auto, burst: def.burst || 0, melee: !!def.melee, explosive: def.explosive || 0,
    pen: def.pen || 0, backstab: def.backstab || 0, stagger: def.stagger || 0,
    slots: Math.min(4, r.slots + (def.slotsBonus || 0) + (skill.modSlots || 0)),
    trait: w.trait || null,
  };
  s.spread *= r.spread;
  s.reload *= r.reload;
  s.noise *= r.noise;
  s.scopeZoom = 1;
  for (const modId of w.mods || []) {
    const fx = ATTACHMENTS[modId]?.fx;
    if (!fx) continue;
    if (fx.dmg) s.dmg *= fx.dmg;
    if (fx.rate) s.rate *= fx.rate;
    if (fx.mag) s.mag = Math.round(s.mag * fx.mag);
    if (fx.spread) s.spread *= fx.spread;
    if (fx.range) s.range *= fx.range;
    if (fx.noise) s.noise *= fx.noise;
    if (fx.weight) s.weight *= fx.weight;
    if (fx.aimSlow) s.aimSlow = (s.aimSlow || 1) * fx.aimSlow;
    if (modId === 'scope') s.scopeZoom = 1.45;
    if (modId === 'red_dot') s.redDot = true;
    if (modId === 'suppressor') s.suppressed = true;
  }
  const tr = s.trait && TRAITS[s.trait];
  if (tr) {
    if (s.trait === 'Steady') s.aimSpreadMult = 0.85;
    if (s.trait === 'Swift') s.reload *= 0.88;
    if (s.trait === 'Keen') { s.range *= 1.12; s.spread *= 0.92; }
    if (s.trait === 'Silent') s.noise *= 0.55;
    if (s.trait === 'LastRite') s.noise *= 0.75;
  }
  const up = w.upgrade || 0;
  // Uncapped reinforcement: every level doubles damage and improves handling.
  s.dmg *= Math.pow(2, up);
  s.spread *= Math.max(0.35, 1 - up * 0.04);
  s.reload *= Math.max(0.5, 1 - up * 0.03);
  s.durabilityMax = Math.round(100 * r.dura * Math.pow(1.5, up));
  if ((w.durability ?? s.durabilityMax) < 25) { s.spread *= 1.25; s.reload *= 1.12; s.worn = true; }
  if ((w.durability ?? s.durabilityMax) <= 0) s.broken = true;
  s.noise = Math.round(s.noise);
  return s;
}

let uidCounter = 1;
export function makeWeapon(defId, rarity, opts = {}) {
  const def = WEAPONS[defId];
  const tier = Math.max(1, Math.min(6, rarity ?? def.rarity));
  const w = {
    uid: 'w' + (uidCounter++), defId, rarity: tier, upgrade: opts.upgrade || 0,
    mods: opts.mods ? [...opts.mods] : [], trait: opts.trait !== undefined ? opts.trait : rollTrait(tier),
    durability: 0,
  };
  w.durability = w.durabilityMax || getWeaponStats(w).durabilityMax;
  if (opts.durability != null) w.durability = opts.durability;
  w.durabilityMax = getWeaponStats(w).durabilityMax;
  const s = getWeaponStats(w);
  if (!def.melee) w.mag = opts.mag != null ? Math.min(opts.mag, s.mag) : s.mag;
  return w;
}

/** Upgrade an existing weapon instance in place so rarity changes recompute its durability cap. */
export function setWeaponRarity(w, tier) {
  w.rarity = Math.max(1, Math.min(6, tier));
  w.trait = rollTrait(w.rarity);
  const s = getWeaponStats(w);
  w.durabilityMax = s.durabilityMax;
  w.durability = Math.max(w.durability || 0, s.durabilityMax * 0.75);
  return w;
}

export function weaponDisplayName(w) {
  const d = WEAPONS[w.defId];
  return `${RARITY[w.rarity].name} ${d.name}`;
}

export function rollRarity(minTier = 1, bonus = 0, rng = Math.random) {
  const weights = [58, 26, 11, 4, 1, 0.22];
  // bonus shifts chance upward (0..3)
  let total = 0;
  const wts = weights.map((v, i) => {
    const tier = i + 1;
    if (tier < minTier) return 0;
    const w = v * (1 + Math.max(0, tier - 1) * bonus * 0.65);
    total += w; return w;
  });
  let roll = rng() * total;
  for (let i = 0; i < wts.length; i++) { roll -= wts[i]; if (roll <= 0) return i + 1; }
  return Math.min(6, Math.max(minTier, 1));
}

export function randomWeaponForTier(minTier, maxRarityPool, bonus = 0, rng = Math.random) {
  const pool = WEAPON_LIST.filter(d => d.craft !== undefined && d.cat !== 'launcher' && d.baseOnly !== true && d.rarity <= maxRarityPool);
  // Weight choice by category: melee rarer in loot, guns more useful.
  const catW = { melee: 1.2, sidearm: 2.8, shotgun: 2.0, smg: 2.0, rifle: 2.3, sniper: 1.2, launcher: 0 };
  let total = 0;
  const wts = pool.map(d => { const w = (catW[d.cat] || 1) / Math.sqrt(d.rarity); total += w; return w; });
  let roll = rng() * total, pick = pool[0];
  for (let i = 0; i < pool.length; i++) { roll -= wts[i]; if (roll <= 0) { pick = pool[i]; break; } }
  return makeWeapon(pick.id, rollRarity(minTier, bonus, rng));
}

export function ammoName(type) { return AMMO[type]?.name || type; }
