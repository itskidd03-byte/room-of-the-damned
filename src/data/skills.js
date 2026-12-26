// Twelve skill branches. Eight core branches fork into two specialisations (A / B).
// Each specialisation has its own mini branch (a3 / b3) after the two core nodes.
// Those mini branches lead into four ascendant branches on the outer ring:
// Revenant, Warlord, Phantom and Marauder. Every branch ends in a capstone.
// Layout is generated in the UI: each branch is a spoke in a radial tree, prerequisites are SVG lines.

export const BRANCHES = [
  {
    id: 'survival', name: 'Survival', color: '#8fce7a', icon: '✚',
    desc: 'Endurance, recovery and carrying capacity.',
    t1: { id: 'survival_t1', name: 'Second Wind', cost: 1, desc: 'Max stamina +15. Stamina recovery +15%.', fx: { staminaMax: 15, staminaRegen: 0.15 } },
    a: [
      { id: 'survival_a1', name: 'Long Stride', cost: 1, desc: 'Movement speed +5%. Crouch speed +8%.', fx: { moveSpeed: 0.05, crouchSpeed: 0.08 }, req: 'survival_t1' },
      { id: 'survival_a2', name: 'Pack Mule', cost: 1, desc: 'Carry capacity +8 kg. Overweight slowdown reduced.', fx: { carryMax: 8, overweightRelief: 0.25 }, req: 'survival_a1' },
      { id: 'survival_a3', name: 'Long Haul', cost: 1, desc: 'Mini branch: stamina costs -10%. Stamina recovery +10%.', fx: { staminaCost: 0.1, staminaRegen: 0.1 }, req: 'survival_a2' },
    ],
    b: [
      { id: 'survival_b1', name: 'Field Dressing', cost: 1, desc: 'All healing +20%. Rest heals 15% faster.', fx: { healRate: 0.2, restRate: 0.15 }, req: 'survival_t1' },
      { id: 'survival_b2', name: 'Iron Stomach', cost: 1, desc: 'Max health +15. Stamina costs reduced by 15%.', fx: { maxHealth: 15, staminaCost: 0.15 }, req: 'survival_b1' },
      { id: 'survival_b3', name: 'Battle Scars', cost: 1, desc: 'Mini branch: all healing +15%. Near-death stamina recovery +15%.', fx: { healRate: 0.15, lastStandRegen: 0.15 }, req: 'survival_b2' },
    ],
    cap: { id: 'survival_cap', name: 'Unbroken', cost: 2, desc: 'Below 35% health: +20% damage and +25% stamina recovery.', fx: { lastStand: 0.2, lastStandRegen: 0.25 }, reqAny: ['survival_a3', 'survival_b3'] },
  },
  {
    id: 'stealth', name: 'Stealth', color: '#8fa9d9', icon: '◒',
    desc: 'Move unseen, strike first and vanish.',
    t1: { id: 'stealth_t1', name: 'Soft Soles', cost: 1, desc: 'Footstep noise -25%. Enemy detection range against you -10%.', fx: { footNoise: -0.25, detectMult: -0.1 } },
    a: [
      { id: 'stealth_a1', name: 'Low Profile', cost: 1, desc: 'Crouch/prone noise -30%. Crouch detection -15%.', fx: { crouchNoise: -0.3, crouchDetect: -0.15 }, req: 'stealth_t1' },
      { id: 'stealth_a2', name: 'Quiet Hands', cost: 1, desc: 'Lockpicking and looting speed +35%. Crouch movement +10%.', fx: { lootSpeed: 0.35, crouchSpeed: 0.1 }, req: 'stealth_a1' },
      { id: 'stealth_a3', name: 'Quiet Exit', cost: 1, desc: 'Mini branch: loot speed +20%. Footstep noise -15%.', fx: { lootSpeed: 0.2, footNoise: -0.15 }, req: 'stealth_a2' },
    ],
    b: [
      { id: 'stealth_b1', name: 'Back-Alley Tactics', cost: 1, desc: 'Melee attacks from behind deal +35% damage. Sneak attacks +15%.', fx: { backstab: 0.35, sneakAttack: 0.15 }, req: 'stealth_t1' },
      { id: 'stealth_b2', name: 'Now You See Me', cost: 1, desc: 'Enemy vision range against you -12%. Loot search time -20%.', fx: { detectMult: -0.12, lootSpeedHold: 0.2 }, req: 'stealth_b1' },
      { id: 'stealth_b3', name: 'Cold Read', cost: 1, desc: 'Mini branch: sneak attacks +20%. Enemy detection range against you -10%.', fx: { sneakAttack: 0.2, detectMult: -0.1 }, req: 'stealth_b2' },
    ],
    cap: { id: 'stealth_cap', name: 'Ghost', cost: 2, desc: 'First shot on an unaware enemy deals +50% damage. Footstep noise -20%.', fx: { ambush: 0.5, footNoise: -0.2 }, reqAny: ['stealth_a3', 'stealth_b3'] },
  },
  {
    id: 'combat', name: 'Combat', color: '#e0705e', icon: '✕',
    desc: 'Recoil control, handling, reloads and melee.',
    t1: { id: 'combat_t1', name: 'Steady Grip', cost: 1, desc: 'Weapon spread -12%. Aim speed +10%.', fx: { spreadMult: -0.12, aimSpeed: 0.1 } },
    a: [
      { id: 'combat_a1', name: 'Quick Hands', cost: 1, desc: 'Reload speed +18%. Weapon swap speed +20%.', fx: { reloadMult: -0.18, swapSpeed: 0.2 }, req: 'combat_t1' },
      { id: 'combat_a2', name: 'Trigger Discipline', cost: 1, desc: 'Automatic spread growth -25%. Fire rate +4%.', fx: { recoilMult: -0.25, fireRate: 0.04 }, req: 'combat_a1' },
      { id: 'combat_a3', name: 'Gunfighter', cost: 1, desc: 'Mini branch: firearm damage +8%. Weapon swap speed +15%.', fx: { gunMult: 0.08, swapSpeed: 0.15 }, req: 'combat_a2' },
    ],
    b: [
      { id: 'combat_b1', name: 'Brutal Swing', cost: 1, desc: 'Melee damage +25%. Melee stamina cost -20%.', fx: { meleeMult: 0.25, meleeStamina: 0.2 }, req: 'combat_t1' },
      { id: 'combat_b2', name: 'Weapon Specialist', cost: 1, desc: 'Firearm damage +10%. Durability loss -20%.', fx: { gunMult: 0.1, durabilityLoss: -0.2 }, req: 'combat_b1' },
      { id: 'combat_b3', name: 'Berserker', cost: 1, desc: 'Mini branch: melee damage +20%. Melee stamina cost -15%.', fx: { meleeMult: 0.2, meleeStamina: 0.15 }, req: 'combat_b2' },
    ],
    cap: { id: 'combat_cap', name: 'Deadeye', cost: 2, desc: 'Aimed shots deal +15% damage. Spread while aiming -20%.', fx: { aimDamage: 0.15, aimSpread: -0.2 }, reqAny: ['combat_a3', 'combat_b3'] },
  },
  {
    id: 'engineering', name: 'Engineering', color: '#e0b45e', icon: '⚙',
    desc: 'Cheaper building, stronger doors and better machines.',
    t1: { id: 'engineering_t1', name: 'Handy', cost: 1, desc: 'Building and upgrading furniture costs 8% less.', fx: { buildDiscount: 0.08 } },
    a: [
      { id: 'engineering_a1', name: 'Rivet Gun', cost: 1, desc: 'Door and barricade strength +20%. Repair efficiency +25%.', fx: { doorHp: 0.2, repairBoost: 0.25 }, req: 'engineering_t1' },
      { id: 'engineering_a2', name: 'Overclock', cost: 1, desc: 'Generator power capacity +1. Generator electricity output +20%.', fx: { powerCap: 1, generator: 0.2 }, req: 'engineering_a1' },
      { id: 'engineering_a3', name: 'Grid Master', cost: 1, desc: 'Mini branch: generator output +25%. Every producer outputs +15%.', fx: { generator: 0.25, prodResearch: 0.15 }, req: 'engineering_a2' },
    ],
    b: [
      { id: 'engineering_b1', name: 'Scrap Savant', cost: 1, desc: 'Upgrade and repair costs 12% less. Dismantle refunds +15%.', fx: { upgradeDiscount: 0.12, refund: 0.15 }, req: 'engineering_t1' },
      { id: 'engineering_b2', name: 'Trapsmith', cost: 1, desc: 'Trap damage +30%. Trap cooldown -20%.', fx: { trapDmg: 0.3, trapCooldown: -0.2 }, req: 'engineering_b1' },
      { id: 'engineering_b3', name: 'Demolitionist', cost: 1, desc: 'Mini branch: trap damage +20%. Door breach damage +25%.', fx: { trapDmg: 0.2, breachMult: 0.25 }, req: 'engineering_b2' },
    ],
    cap: { id: 'engineering_cap', name: 'Fortress Architect', cost: 2, desc: 'Door and barricade strength +20% more. Room damage reduction +5%.', fx: { doorHp: 0.2, roomDR: 0.05 }, reqAny: ['engineering_a3', 'engineering_b3'] },
  },
  {
    id: 'armory', name: 'Armory', color: '#c18be6', icon: '⌖',
    desc: 'Crafting, modifications, ammunition and upkeep.',
    t1: { id: 'armory_t1', name: 'Gunsmith', cost: 1, desc: 'Ammo crafting yields +25%. Armory craft costs 8% less.', fx: { ammoYield: 0.25, craftDiscount: 0.08 } },
    a: [
      { id: 'armory_a1', name: 'Mod Enthusiast', cost: 1, desc: 'All weapons gain +1 modification slot. Mods cost 15% less.', fx: { modSlots: 1, modDiscount: 0.15 }, req: 'armory_t1' },
      { id: 'armory_a2', name: 'Master Smith', cost: 1, desc: 'Unlocks tier-3 work at tier-2 stations and allows crafting legendary gear.', fx: { craftTierBoost: 1, epicCraft: 1 }, req: 'armory_a1' },
      { id: 'armory_a3', name: 'Master Armorer', cost: 1, desc: 'Mini branch: craft and mod costs 10% less. Mods cost 15% less more.', fx: { craftDiscount: 0.1, modDiscount: 0.15 }, req: 'armory_a2' },
    ],
    b: [
      { id: 'armory_b1', name: 'Tinkerer', cost: 1, desc: 'Weapon durability loss -30%. Repair costs 20% less.', fx: { durabilityLoss: -0.3, repairDiscount: 0.2 }, req: 'armory_t1' },
      { id: 'armory_b2', name: 'Heavy Ordnance', cost: 1, desc: 'Rifles, SMGs and shotguns deal +8% damage. Reload speed +8%.', fx: { heavyMult: 0.08, reloadMult: -0.08 }, req: 'armory_b1' },
      { id: 'armory_b3', name: 'Ammo Depot', cost: 1, desc: 'Mini branch: ammo crafting yields +25%. Reload speed +10%.', fx: { ammoYield: 0.25, reloadMult: -0.1 }, req: 'armory_b2' },
    ],
    cap: { id: 'armory_cap', name: 'Arsenal Master', cost: 2, desc: 'All firearms deal +10% damage. +1 modification slot.', fx: { gunMult: 0.1, modSlots: 1 }, reqAny: ['armory_a3', 'armory_b3'] },
  },
  {
    id: 'tactical', name: 'Tactical', color: '#68c7c0', icon: '◈',
    desc: 'Awareness, radar, target acquisition and movement.',
    t1: { id: 'tactical_t1', name: 'Keen Senses', cost: 1, desc: 'Radar range +6 m. Noise pings last 50% longer.', fx: { radar: 6, pingTime: 0.5 } },
    a: [
      { id: 'tactical_a1', name: 'Threat Read', cost: 1, desc: 'Detection meters fill 25% slower and enemies need longer to acquire you.', fx: { acquireSlow: 0.25, detectionMeter: 0.25 }, req: 'tactical_t1' },
      { id: 'tactical_a2', name: 'Tactical Reload', cost: 1, desc: 'Reload speed +12%. Weapon swap speed +25%.', fx: { reloadMult: -0.12, swapSpeed: 0.25 }, req: 'tactical_a1' },
      { id: 'tactical_a3', name: 'Watchman', cost: 1, desc: 'Mini branch: radar range +5 m. Security scans last 25% longer.', fx: { radar: 5, scanTime: 0.25 }, req: 'tactical_a2' },
    ],
    b: [
      { id: 'tactical_b1', name: 'Corner Fighter', cost: 1, desc: 'Aim speed +20%. Spread while aiming -12%.', fx: { aimSpeed: 0.2, aimSpread: -0.12 }, req: 'tactical_t1' },
      { id: 'tactical_b2', name: 'Pathfinder', cost: 1, desc: 'Movement speed +6%. Stamina costs -10%.', fx: { moveSpeed: 0.06, staminaCost: 0.1 }, req: 'tactical_b1' },
      { id: 'tactical_b3', name: 'Skirmisher', cost: 1, desc: 'Mini branch: movement speed +5%. Spread while aiming -12%.', fx: { moveSpeed: 0.05, aimSpread: -0.12 }, req: 'tactical_b2' },
    ],
    cap: { id: 'tactical_cap', name: 'Hunter\'s Eye', cost: 2, desc: 'Radar reveals all living survivors for 8 s after each kill. Radar range +8 m.', fx: { radar: 8, killReveal: 8 }, reqAny: ['tactical_a3', 'tactical_b3'] },
  },
  {
    id: 'raider', name: 'Raider', color: '#d9865a', icon: '⚒',
    desc: 'Breaching, looting and theft.',
    t1: { id: 'raider_t1', name: 'Street Thief', cost: 1, desc: 'Loot yields +15%. Loot search time -25%.', fx: { lootBonus: 0.15, lootSpeedHold: 0.25 } },
    a: [
      { id: 'raider_a1', name: 'Battering Ram', cost: 1, desc: 'Door breach damage +40%. You take 20% less trap and turret damage while raiding.', fx: { breachMult: 0.4, trapResist: 0.2 }, req: 'raider_t1' },
      { id: 'raider_a2', name: 'Clean Exit', cost: 1, desc: 'Steal 25% more resources from raided rooms. Locked containers open 40% faster.', fx: { stealBonus: 0.25, lootSpeedHold: 0.4 }, req: 'raider_a1' },
      { id: 'raider_a3', name: 'Vault Cracker', cost: 1, desc: 'Mini branch: loot yields +25%. Salvage refunds +15%.', fx: { lootBonus: 0.25, refund: 0.15 }, req: 'raider_a2' },
    ],
    b: [
      { id: 'raider_b1', name: 'Scavenger', cost: 1, desc: 'Chance for an extra roll from every container. Storage stockpiles generate 20% faster.', fx: { extraRoll: 0.25, storageRate: 0.2 }, req: 'raider_t1' },
      { id: 'raider_b2', name: 'Deep Pockets', cost: 1, desc: 'Carry capacity +7 kg. Move 4% faster while carrying loot.', fx: { carryMax: 7, lootMove: 0.04 }, req: 'raider_b1' },
      { id: 'raider_b3', name: 'Mule', cost: 1, desc: 'Mini branch: carry capacity +6 kg. Loot speed +15%.', fx: { carryMax: 6, lootSpeed: 0.15 }, req: 'raider_b2' },
    ],
    cap: { id: 'raider_cap', name: 'King of Thieves', cost: 2, desc: 'Breach damage +30%. Loot yields +20%.', fx: { breachMult: 0.3, lootBonus: 0.2 }, reqAny: ['raider_a3', 'raider_b3'] },
  },
  {
    id: 'guardian', name: 'Guardian', color: '#79a7d8', icon: '⛨',
    desc: 'Defend your room with traps, turrets and grit.',
    t1: { id: 'guardian_t1', name: 'Home Advantage', cost: 1, desc: 'Deal +12% damage while inside your own room. Room damage reduction +3%.', fx: { homeDamage: 0.12, roomDR: 0.03 } },
    a: [
      { id: 'guardian_a1', name: 'Sentry Duty', cost: 1, desc: 'Turret damage +25%. Turret range +2 m.', fx: { turretDmg: 0.25, turretRange: 2 }, req: 'guardian_t1' },
      { id: 'guardian_a2', name: 'Overwatch', cost: 1, desc: 'Security scan lasts 50% longer. Intruder alarms slow raiders briefly.', fx: { scanTime: 0.5, alarmSlow: 0.3 }, req: 'guardian_a1' },
      { id: 'guardian_a3', name: 'Turret Network', cost: 1, desc: 'Mini branch: turret damage +20%. Turret range +2 m.', fx: { turretDmg: 0.2, turretRange: 2 }, req: 'guardian_a2' },
    ],
    b: [
      { id: 'guardian_b1', name: 'Kill Box', cost: 1, desc: 'Trap damage +25%. Trap cooldown -25%.', fx: { trapDmg: 0.25, trapCooldown: -0.25 }, req: 'guardian_t1' },
      { id: 'guardian_b2', name: 'Bulwark', cost: 1, desc: 'Door strength +25%. Barricades repair 25% more.', fx: { doorHp: 0.25, repairBoost: 0.25 }, req: 'guardian_b1' },
      { id: 'guardian_b3', name: 'Iron Walls', cost: 1, desc: 'Mini branch: room damage reduction +5%. Barricade repairs +20%.', fx: { roomDR: 0.05, repairBoost: 0.2 }, req: 'guardian_b2' },
    ],
    cap: { id: 'guardian_cap', name: 'Last Bastion', cost: 2, desc: 'Inside your room: damage +15%, damage taken -15%, turrets fire 15% faster.', fx: { homeDamage: 0.15, homeDR: 0.15, turretRate: 0.15 }, reqAny: ['guardian_a3', 'guardian_b3'] },
  },
  // ============================================================ ASCENDANT BRANCHES
  // Each one opens when a mini branch (a3 or b3) from either parent branch is unlocked.
  {
    id: 'revenant', name: 'Revenant', color: '#c6e05a', icon: '☠', outer: true, between: ['survival', 'stealth'],
    desc: 'Ascendant branch of Survival and Stealth. Refuse to die and vanish from sight.',
    t1: { id: 'revenant_t1', name: 'Back From the Dead', cost: 2, desc: 'Max health +20. All healing +15%.', fx: { maxHealth: 20, healRate: 0.15 }, reqAny: ['survival_a3', 'survival_b3', 'stealth_a3', 'stealth_b3'] },
    a: [
      { id: 'revenant_a1', name: 'Second Heart', cost: 1, desc: 'Below 35% health: +15% damage.', fx: { lastStand: 0.15 }, req: 'revenant_t1' },
      { id: 'revenant_a2', name: 'Undying', cost: 1, desc: 'Below 35% health: +30% stamina recovery. Max stamina +15.', fx: { lastStandRegen: 0.3, staminaMax: 15 }, req: 'revenant_a1' },
    ],
    b: [
      { id: 'revenant_b1', name: 'Grave Step', cost: 1, desc: 'Footstep noise -20%. Crouch speed +12%.', fx: { footNoise: -0.2, crouchSpeed: 0.12 }, req: 'revenant_t1' },
      { id: 'revenant_b2', name: 'From the Dark', cost: 1, desc: 'First shot on an unaware enemy deals +25% damage. Enemy detection range against you -12%.', fx: { ambush: 0.25, detectMult: -0.12 }, req: 'revenant_b1' },
    ],
    cap: { id: 'revenant_cap', name: 'Revenant', cost: 3, desc: 'First strike +25% damage. Near death: +20% damage and +25% stamina recovery.', fx: { ambush: 0.25, lastStand: 0.2, lastStandRegen: 0.25 }, reqAny: ['revenant_a2', 'revenant_b2'] },
  },
  {
    id: 'warlord', name: 'Warlord', color: '#ff8a4c', icon: '⚔', outer: true, between: ['combat', 'engineering'],
    desc: 'Ascendant branch of Combat and Engineering. Win with firepower and war machines.',
    t1: { id: 'warlord_t1', name: 'War Machine', cost: 2, desc: 'All firearms deal +10% damage. Generator output +15%.', fx: { gunMult: 0.1, generator: 0.15 }, reqAny: ['combat_a3', 'combat_b3', 'engineering_a3', 'engineering_b3'] },
    a: [
      { id: 'warlord_a1', name: 'Executioner', cost: 1, desc: 'Aimed shots deal +12% damage. Spread while aiming -10%.', fx: { aimDamage: 0.12, aimSpread: -0.1 }, req: 'warlord_t1' },
      { id: 'warlord_a2', name: 'Overdrive', cost: 1, desc: 'Fire rate +8%. Reload speed +12%.', fx: { fireRate: 0.08, reloadMult: -0.12 }, req: 'warlord_a1' },
    ],
    b: [
      { id: 'warlord_b1', name: 'Siege Captain', cost: 1, desc: 'Door breach damage +30%. Door and barricade strength +15%.', fx: { breachMult: 0.3, doorHp: 0.15 }, req: 'warlord_t1' },
      { id: 'warlord_b2', name: 'Automated Defense', cost: 1, desc: 'Turrets deal +25% damage and fire 15% faster.', fx: { turretDmg: 0.25, turretRate: 0.15 }, req: 'warlord_b1' },
    ],
    cap: { id: 'warlord_cap', name: 'Warlord', cost: 3, desc: 'All firearms deal +15% damage. Inside your room: +15% damage.', fx: { gunMult: 0.15, homeDamage: 0.15 }, reqAny: ['warlord_a2', 'warlord_b2'] },
  },
  {
    id: 'phantom', name: 'Phantom', color: '#9d8cff', icon: '✦', outer: true, between: ['armory', 'tactical'],
    desc: 'Ascendant branch of Armory and Tactical. Precision weapons and total awareness.',
    t1: { id: 'phantom_t1', name: 'Phantom Sight', cost: 2, desc: 'Radar range +8 m. Weapon spread -10%.', fx: { radar: 8, spreadMult: -0.1 }, reqAny: ['armory_a3', 'armory_b3', 'tactical_a3', 'tactical_b3'] },
    a: [
      { id: 'phantom_a1', name: 'Deadeye Shot', cost: 1, desc: 'Aimed shots deal +12% damage. Spread while aiming -15%.', fx: { aimDamage: 0.12, aimSpread: -0.15 }, req: 'phantom_t1' },
      { id: 'phantom_a2', name: 'Quick Draw', cost: 1, desc: 'Weapon swap speed +25%. Reload speed +10%.', fx: { swapSpeed: 0.25, reloadMult: -0.1 }, req: 'phantom_a1' },
    ],
    b: [
      { id: 'phantom_b1', name: 'Eagle Eye', cost: 1, desc: 'Radar range +6 m. Noise pings last 50% longer.', fx: { radar: 6, pingTime: 0.5 }, req: 'phantom_t1' },
      { id: 'phantom_b2', name: 'Silent Precision', cost: 1, desc: 'First shot on an unaware enemy deals +20% damage. Footstep noise -15%.', fx: { ambush: 0.2, footNoise: -0.15 }, req: 'phantom_b1' },
    ],
    cap: { id: 'phantom_cap', name: 'Phantom', cost: 3, desc: 'Aimed shots deal +15% damage. All firearms deal +8% damage.', fx: { aimDamage: 0.15, gunMult: 0.08 }, reqAny: ['phantom_a2', 'phantom_b2'] },
  },
  {
    id: 'marauder', name: 'Marauder', color: '#e8c95a', icon: '♜', outer: true, between: ['raider', 'guardian'],
    desc: 'Ascendant branch of Raider and Guardian. Take everything and hold your ground.',
    t1: { id: 'marauder_t1', name: 'Marauder', cost: 2, desc: 'Loot yields +15%. Inside your room: +10% damage.', fx: { lootBonus: 0.15, homeDamage: 0.1 }, reqAny: ['raider_a3', 'raider_b3', 'guardian_a3', 'guardian_b3'] },
    a: [
      { id: 'marauder_a1', name: 'Plunderer', cost: 1, desc: 'Loot yields +20%. Chance for an extra roll from every container.', fx: { lootBonus: 0.2, extraRoll: 0.2 }, req: 'marauder_t1' },
      { id: 'marauder_a2', name: 'Warload', cost: 1, desc: 'Carry capacity +8 kg. Movement speed +5%.', fx: { carryMax: 8, moveSpeed: 0.05 }, req: 'marauder_a1' },
    ],
    b: [
      { id: 'marauder_b1', name: 'Castellan', cost: 1, desc: 'Inside your room: damage taken -8%. Room damage reduction +4%.', fx: { homeDR: 0.08, roomDR: 0.04 }, req: 'marauder_t1' },
      { id: 'marauder_b2', name: 'Trap Line', cost: 1, desc: 'Trap damage +25%. Trap cooldown -20%.', fx: { trapDmg: 0.25, trapCooldown: -0.2 }, req: 'marauder_b1' },
    ],
    cap: { id: 'marauder_cap', name: 'Marauder Lord', cost: 3, desc: 'Loot yields +20%. Inside your room: +15% damage, turrets +20% damage.', fx: { lootBonus: 0.2, homeDamage: 0.15, turretDmg: 0.2 }, reqAny: ['marauder_a2', 'marauder_b2'] },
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
