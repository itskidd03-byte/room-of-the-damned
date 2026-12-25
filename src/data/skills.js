// Eight interconnected skill branches. Every branch forks into two specialisations and ends in a capstone.
// Layout is generated: each branch is a spoke in a radial tree. Prerequisites are drawn as SVG lines in the UI.

export const BRANCHES = [
  {
    id: 'survival', name: 'Survival', color: '#8fce7a', icon: '✚',
    desc: 'Endurance, recovery and carrying capacity.',
    t1: { id: 'survival_t1', name: 'Second Wind', cost: 1, desc: 'Max stamina +15. Stamina recovery +15%.', fx: { staminaMax: 15, staminaRegen: 0.15 } },
    a: [
      { id: 'survival_a1', name: 'Long Stride', cost: 1, desc: 'Movement speed +5%. Crouch speed +8%.', fx: { moveSpeed: 0.05, crouchSpeed: 0.08 }, req: 'survival_t1' },
      { id: 'survival_a2', name: 'Pack Mule', cost: 1, desc: 'Carry capacity +8 kg. Overweight slowdown reduced.', fx: { carryMax: 8, overweightRelief: 0.25 }, req: 'survival_a1' },
    ],
    b: [
      { id: 'survival_b1', name: 'Field Dressing', cost: 1, desc: 'All healing +20%. Rest heals 15% faster.', fx: { healRate: 0.2, restRate: 0.15 }, req: 'survival_t1' },
      { id: 'survival_b2', name: 'Iron Stomach', cost: 1, desc: 'Max health +15. Stamina costs reduced by 15%.', fx: { maxHealth: 15, staminaCost: 0.15 }, req: 'survival_b1' },
    ],
    cap: { id: 'survival_cap', name: 'Unbroken', cost: 2, desc: 'Below 35% health: +20% damage and +25% stamina recovery.', fx: { lastStand: 0.2, lastStandRegen: 0.25 }, reqAny: ['survival_a2', 'survival_b2'] },
  },
  {
    id: 'stealth', name: 'Stealth', color: '#8fa9d9', icon: '◒',
    desc: 'Move unseen, strike first and vanish.',
    t1: { id: 'stealth_t1', name: 'Soft Soles', cost: 1, desc: 'Footstep noise -25%. Enemy detection range against you -10%.', fx: { footNoise: -0.25, detectMult: -0.1 } },
    a: [
      { id: 'stealth_a1', name: 'Low Profile', cost: 1, desc: 'Crouch/prone noise -30%. Crouch detection -15%.', fx: { crouchNoise: -0.3, crouchDetect: -0.15 }, req: 'stealth_t1' },
      { id: 'stealth_a2', name: 'Quiet Hands', cost: 1, desc: 'Lockpicking and looting speed +35%. Crouch movement +10%.', fx: { lootSpeed: 0.35, crouchSpeed: 0.1 }, req: 'stealth_a1' },
    ],
    b: [
      { id: 'stealth_b1', name: 'Back-Alley Tactics', cost: 1, desc: 'Melee attacks from behind deal +35% damage. Sneak attacks +15%.', fx: { backstab: 0.35, sneakAttack: 0.15 }, req: 'stealth_t1' },
      { id: 'stealth_b2', name: 'Now You See Me', cost: 1, desc: 'Enemy vision range against you -12%. Loot search time -20%.', fx: { detectMult: -0.12, lootSpeedHold: 0.2 }, req: 'stealth_b1' },
    ],
    cap: { id: 'stealth_cap', name: 'Ghost', cost: 2, desc: 'First shot on an unaware enemy deals +50% damage. Footstep noise -20%.', fx: { ambush: 0.5, footNoise: -0.2 }, reqAny: ['stealth_a2', 'stealth_b2'] },
  },
  {
    id: 'combat', name: 'Combat', color: '#e0705e', icon: '✕',
    desc: 'Recoil control, handling, reloads and melee.',
    t1: { id: 'combat_t1', name: 'Steady Grip', cost: 1, desc: 'Weapon spread -12%. Aim speed +10%.', fx: { spreadMult: -0.12, aimSpeed: 0.1 } },
    a: [
      { id: 'combat_a1', name: 'Quick Hands', cost: 1, desc: 'Reload speed +18%. Weapon swap speed +20%.', fx: { reloadMult: -0.18, swapSpeed: 0.2 }, req: 'combat_t1' },
      { id: 'combat_a2', name: 'Trigger Discipline', cost: 1, desc: 'Automatic spread growth -25%. Fire rate +4%.', fx: { recoilMult: -0.25, fireRate: 0.04 }, req: 'combat_a1' },
    ],
    b: [
      { id: 'combat_b1', name: 'Brutal Swing', cost: 1, desc: 'Melee damage +25%. Melee stamina cost -20%.', fx: { meleeMult: 0.25, meleeStamina: 0.2 }, req: 'combat_t1' },
      { id: 'combat_b2', name: 'Weapon Specialist', cost: 1, desc: 'Firearm damage +10%. Durability loss -20%.', fx: { gunMult: 0.1, durabilityLoss: -0.2 }, req: 'combat_b1' },
    ],
    cap: { id: 'combat_cap', name: 'Deadeye', cost: 2, desc: 'Aimed shots deal +15% damage. Spread while aiming -20%.', fx: { aimDamage: 0.15, aimSpread: -0.2 }, reqAny: ['combat_a2', 'combat_b2'] },
  },
  {
    id: 'engineering', name: 'Engineering', color: '#e0b45e', icon: '⚙',
    desc: 'Cheaper building, stronger doors and better machines.',
    t1: { id: 'engineering_t1', name: 'Handy', cost: 1, desc: 'Building and upgrading furniture costs 8% less.', fx: { buildDiscount: 0.08 } },
    a: [
      { id: 'engineering_a1', name: 'Rivet Gun', cost: 1, desc: 'Door and barricade strength +20%. Repair efficiency +25%.', fx: { doorHp: 0.2, repairBoost: 0.25 }, req: 'engineering_t1' },
      { id: 'engineering_a2', name: 'Overclock', cost: 1, desc: 'Generator power capacity +1. Generator electricity output +20%.', fx: { powerCap: 1, generator: 0.2 }, req: 'engineering_a1' },
    ],
    b: [
      { id: 'engineering_b1', name: 'Scrap Savant', cost: 1, desc: 'Upgrade and repair costs 12% less. Dismantle refunds +15%.', fx: { upgradeDiscount: 0.12, refund: 0.15 }, req: 'engineering_t1' },
      { id: 'engineering_b2', name: 'Trapsmith', cost: 1, desc: 'Trap damage +30%. Trap cooldown -20%.', fx: { trapDmg: 0.3, trapCooldown: -0.2 }, req: 'engineering_b1' },
    ],
    cap: { id: 'engineering_cap', name: 'Fortress Architect', cost: 2, desc: 'Door and barricade strength +20% more. Room damage reduction +5%.', fx: { doorHp: 0.2, roomDR: 0.05 }, reqAny: ['engineering_a2', 'engineering_b2'] },
  },
  {
    id: 'armory', name: 'Armory', color: '#c18be6', icon: '⌖',
    desc: 'Crafting, modifications, ammunition and upkeep.',
    t1: { id: 'armory_t1', name: 'Gunsmith', cost: 1, desc: 'Ammo crafting yields +25%. Armory craft costs 8% less.', fx: { ammoYield: 0.25, craftDiscount: 0.08 } },
    a: [
      { id: 'armory_a1', name: 'Mod Enthusiast', cost: 1, desc: 'All weapons gain +1 modification slot. Mods cost 15% less.', fx: { modSlots: 1, modDiscount: 0.15 }, req: 'armory_t1' },
      { id: 'armory_a2', name: 'Master Smith', cost: 1, desc: 'Unlocks tier-3 work at tier-2 stations and allows crafting legendary gear.', fx: { craftTierBoost: 1, epicCraft: 1 }, req: 'armory_a1' },
    ],
    b: [
      { id: 'armory_b1', name: 'Tinkerer', cost: 1, desc: 'Weapon durability loss -30%. Repair costs 20% less.', fx: { durabilityLoss: -0.3, repairDiscount: 0.2 }, req: 'armory_t1' },
      { id: 'armory_b2', name: 'Heavy Ordnance', cost: 1, desc: 'Rifles, SMGs and shotguns deal +8% damage. Reload speed +8%.', fx: { heavyMult: 0.08, reloadMult: -0.08 }, req: 'armory_b1' },
    ],
    cap: { id: 'armory_cap', name: 'Arsenal Master', cost: 2, desc: 'All firearms deal +10% damage. +1 modification slot.', fx: { gunMult: 0.1, modSlots: 1 }, reqAny: ['armory_a2', 'armory_b2'] },
  },
  {
    id: 'tactical', name: 'Tactical', color: '#68c7c0', icon: '◈',
    desc: 'Awareness, radar, target acquisition and movement.',
    t1: { id: 'tactical_t1', name: 'Keen Senses', cost: 1, desc: 'Radar range +6 m. Noise pings last 50% longer.', fx: { radar: 6, pingTime: 0.5 } },
    a: [
      { id: 'tactical_a1', name: 'Threat Read', cost: 1, desc: 'Detection meters fill 25% slower and enemies need longer to acquire you.', fx: { acquireSlow: 0.25, detectionMeter: 0.25 }, req: 'tactical_t1' },
      { id: 'tactical_a2', name: 'Tactical Reload', cost: 1, desc: 'Reload speed +12%. Weapon swap speed +25%.', fx: { reloadMult: -0.12, swapSpeed: 0.25 }, req: 'tactical_a1' },
    ],
    b: [
      { id: 'tactical_b1', name: 'Corner Fighter', cost: 1, desc: 'Aim speed +20%. Spread while aiming -12%.', fx: { aimSpeed: 0.2, aimSpread: -0.12 }, req: 'tactical_t1' },
      { id: 'tactical_b2', name: 'Pathfinder', cost: 1, desc: 'Movement speed +6%. Stamina costs -10%.', fx: { moveSpeed: 0.06, staminaCost: 0.1 }, req: 'tactical_b1' },
    ],
    cap: { id: 'tactical_cap', name: 'Hunter\'s Eye', cost: 2, desc: 'Radar reveals all living survivors for 8 s after each kill. Radar range +8 m.', fx: { radar: 8, killReveal: 8 }, reqAny: ['tactical_a2', 'tactical_b2'] },
  },
  {
    id: 'raider', name: 'Raider', color: '#d9865a', icon: '⚒',
    desc: 'Breaching, looting and theft.',
    t1: { id: 'raider_t1', name: 'Street Thief', cost: 1, desc: 'Loot yields +15%. Loot search time -25%.', fx: { lootBonus: 0.15, lootSpeedHold: 0.25 } },
    a: [
      { id: 'raider_a1', name: 'Battering Ram', cost: 1, desc: 'Door breach damage +40%. You take 20% less trap and turret damage while raiding.', fx: { breachMult: 0.4, trapResist: 0.2 }, req: 'raider_t1' },
      { id: 'raider_a2', name: 'Clean Exit', cost: 1, desc: 'Steal 25% more resources from raided rooms. Locked containers open 40% faster.', fx: { stealBonus: 0.25, lootSpeedHold: 0.4 }, req: 'raider_a1' },
    ],
    b: [
      { id: 'raider_b1', name: 'Scavenger', cost: 1, desc: 'Chance for an extra roll from every container. Storage stockpiles generate 20% faster.', fx: { extraRoll: 0.25, storageRate: 0.2 }, req: 'raider_t1' },
      { id: 'raider_b2', name: 'Deep Pockets', cost: 1, desc: 'Carry capacity +7 kg. Move 4% faster while carrying loot.', fx: { carryMax: 7, lootMove: 0.04 }, req: 'raider_b1' },
    ],
    cap: { id: 'raider_cap', name: 'King of Thieves', cost: 2, desc: 'Breach damage +30%. Loot yields +20%.', fx: { breachMult: 0.3, lootBonus: 0.2 }, reqAny: ['raider_a2', 'raider_b2'] },
  },
  {
    id: 'guardian', name: 'Guardian', color: '#79a7d8', icon: '⛨',
    desc: 'Defend your room with traps, turrets and grit.',
    t1: { id: 'guardian_t1', name: 'Home Advantage', cost: 1, desc: 'Deal +12% damage while inside your own room. Room damage reduction +3%.', fx: { homeDamage: 0.12, roomDR: 0.03 } },
    a: [
      { id: 'guardian_a1', name: 'Sentry Duty', cost: 1, desc: 'Turret damage +25%. Turret range +2 m.', fx: { turretDmg: 0.25, turretRange: 2 }, req: 'guardian_t1' },
      { id: 'guardian_a2', name: 'Overwatch', cost: 1, desc: 'Security scan lasts 50% longer. Intruder alarms slow raiders briefly.', fx: { scanTime: 0.5, alarmSlow: 0.3 }, req: 'guardian_a1' },
    ],
    b: [
      { id: 'guardian_b1', name: 'Kill Box', cost: 1, desc: 'Trap damage +25%. Trap cooldown -25%.', fx: { trapDmg: 0.25, trapCooldown: -0.25 }, req: 'guardian_t1' },
      { id: 'guardian_b2', name: 'Bulwark', cost: 1, desc: 'Door strength +25%. Barricades repair 25% more.', fx: { doorHp: 0.25, repairBoost: 0.25 }, req: 'guardian_b1' },
    ],
    cap: { id: 'guardian_cap', name: 'Last Bastion', cost: 2, desc: 'Inside your room: damage +15%, damage taken -15%, turrets fire 15% faster.', fx: { homeDamage: 0.15, homeDR: 0.15, turretRate: 0.15 }, reqAny: ['guardian_a2', 'guardian_b2'] },
  },
];

const byId = {};
for (const br of BRANCHES) {
  for (const n of [br.t1, ...br.a, ...br.b, br.cap]) { n.branch = br.id; byId[n.id] = n; }
}
export const SKILL_NODES = byId;
export const SKILL_LIST = Object.values(byId);

export function defaultSkills() { return { unlocked: [], points: 2, spent: 0 }; }

/** Aggregate all unlocked passive effects into one modifier object. */
export function computeSkillFx(skills) {
  const fx = {};
  for (const id of skills.unlocked || []) {
    const node = byId[id];
    if (!node) continue;
    for (const [k, v] of Object.entries(node.fx)) fx[k] = (fx[k] || 0) + v;
  }
  return fx;
}

export function canUnlock(skills, nodeId) {
  const n = byId[nodeId];
  if (!n || skills.unlocked.includes(nodeId)) return { ok: false, why: 'Already unlocked' };
  if (skills.points < n.cost) return { ok: false, why: 'Not enough skill points' };
  if (n.req && !skills.unlocked.includes(n.req)) return { ok: false, why: 'Requires ' + byId[n.req].name };
  if (n.reqAny && !n.reqAny.some(r => skills.unlocked.includes(r))) return { ok: false, why: 'Requires ' + n.reqAny.map(r => byId[r].name).join(' or ') };
  return { ok: true };
}

export function unlockNode(skills, nodeId) {
  const c = canUnlock(skills, nodeId);
  if (!c.ok) return c;
  skills.unlocked.push(nodeId);
  skills.points -= byId[nodeId].cost;
  skills.spent += byId[nodeId].cost;
  return { ok: true };
}

export function respecSkills(skills) {
  skills.points += skills.spent;
  skills.unlocked = [];
  skills.spent = 0;
}
