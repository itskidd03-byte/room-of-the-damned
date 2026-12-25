// NPC strategic brain: difficulty profiles, player profiling, utility scoring and adaptive responses.
// NPCs only act on what they own, craft, observe or infer. They never receive free resources or weapons.

export const AI_TIERS = {
  easy: {
    key: 'easy', label: 'Easy', thinkMin: 2.6, thinkMax: 4.6, plan: 0.35, mistakes: 0.42, trapSense: 0.12, save: 0.2,
    craftSkill: 0.35, expansion: 0.12, barricade: 0.12, reaction: 1.3, raid: 0.72, damage: 0.82, craftYield: 1,
    startTier: 'starter', startResources: { gash: 55, gold: 18, electric: 6, money: 70 }, startAmmoPacks: 1,
  },
  normal: {
    key: 'normal', label: 'Normal', thinkMin: 1.4, thinkMax: 2.4, plan: 0.72, mistakes: 0.13, trapSense: 0.58, save: 0.6,
    craftSkill: 0.72, expansion: 0.45, barricade: 0.5, reaction: 1.0, raid: 1.0, damage: 1.0, craftYield: 1,
    startTier: 'starter', startResources: { gash: 85, gold: 30, electric: 11, money: 140 }, startAmmoPacks: 2,
  },
  veteran: {
    key: 'veteran', label: 'Veteran', thinkMin: 0.7, thinkMax: 1.3, plan: 1.0, mistakes: 0.02, trapSense: 0.96, save: 0.92,
    craftSkill: 1.0, expansion: 0.85, barricade: 0.88, reaction: 0.85, raid: 1.25, damage: 1.06, craftYield: 1,
    startTier: 'starter', startResources: { gash: 110, gold: 42, electric: 16, money: 220 }, startAmmoPacks: 3,
  },
};

export const MIX_DEFAULT = { easy: 0.35, normal: 0.40, veteran: 0.25 };

export function normalizeMix(mix) {
  const m = { ...MIX_DEFAULT, ...(mix || {}) };
  for (const k of Object.keys(MIX_DEFAULT)) m[k] = Math.max(0, Number(m[k]) || 0);
  const total = m.easy + m.normal + m.veteran;
  if (total <= 0) return { ...MIX_DEFAULT };
  return { easy: m.easy / total, normal: m.normal / total, veteran: m.veteran / total };
}

/** Pick the AI tier for NPC index i given difficulty id and (optional) custom mix percentages. */
export function pickAiTier(difficultyId, index, count, mix = null) {
  if (difficultyId === 'easy' || difficultyId === 'recruit') return 'easy';
  if (difficultyId === 'normal' || difficultyId === 'survivor') return 'normal';
  if (difficultyId === 'veteran' || difficultyId === 'nightmare') return 'veteran';
  // mixed: deterministic shuffled distribution so every match has each kind of survivor
  const m = normalizeMix(mix);
  const order = ['easy', 'normal', 'veteran'];
  const slots = [];
  const n = Math.max(1, count);
  for (const t of order) slots.push(...Array(Math.round(m[t] * n)).fill(t));
  while (slots.length < n) slots.push('normal');
  slots.length = n;
  // distribute extras deterministically by index hash
  const idx = ((index % n) + n) % n;
  return slots[idx] || 'normal';
}

// ============================================================ PLAYER PROFILING
// Public, observable facts about the player's play style. Updated by Game.updateIntel().
export function createIntel() {
  return {
    samples: 0, sprint: 0, crouch: 0, prone: 0, rushing: 0, camping: 0, raiding: 0,
    shotRate: 0, lowHealth: 0, wallAvg: 1, doorAvg: 0, turretAvg: 0,
    shots: 0, reloads: 0, ammoDry: 0, doorHits: 0, category: {}, lastUpdate: 0, _lastShots: 0,
  };
}

/** Turn observed behaviour into a 0..1 profile. Uses only smoothed public indicators, never hidden state. */
export function summarizeIntel(intel) {
  const totalCat = Object.values(intel.category || {}).reduce((a, b) => a + b, 0) || 1;
  const topCat = Object.entries(intel.category || {}).sort((a, b) => b[1] - a[1])[0];
  const quiet = 1 - clamp01(intel.shotRate || 0);
  return {
    aggression: clamp01(0.1 + (intel.rushing || 0) * 0.32 + (intel.raiding || 0) * 0.45 + (intel.shotRate || 0) * 0.3),
    stealth: clamp01(0.08 + ((intel.crouch || 0) + (intel.prone || 0)) * 1.1 + quiet * 0.15 - (intel.rushing || 0) * 0.2),
    rush: clamp01(0.06 + (intel.rushing || 0) * 0.85 + (intel.sprint || 0) * 0.2),
    ammoWaste: clamp01(intel.ammoDry / Math.max(1, intel.reloads + 2)),
    vulnerable: clamp01((intel.lowHealth || 0) * 0.8 + clamp01(intel.ammoDry / Math.max(1, intel.reloads + 2)) * 0.5),
    fortress: clamp01((((intel.wallAvg || 1) - 1) / 6) + ((intel.doorAvg || 0) / 8) + ((intel.turretAvg || 0) * 0.12)),
    camping: clamp01(intel.camping || 0),
    weaponFocus: topCat ? topCat[0] : null, weaponFocusShare: topCat ? topCat[1] / totalCat : 0,
    samples: intel.samples,
  };
}

function clamp01(v) { return Math.max(0, Math.min(1, v)); }

/** NPC-side observation memory. Only called when the NPC can actually see or hear the player. */
export function observePlayer(memory, summary, now) {
  const l = (k, rate) => { memory[k] = (memory[k] || 0) + ((summary[k] || 0) - (memory[k] || 0)) * rate; };
  const rate = 0.34;
  for (const k of ['aggression', 'stealth', 'rush', 'ammoWaste', 'vulnerable', 'fortress', 'camping']) l(k, rate);
  if (summary.weaponFocus) {
    memory.weaponFocus = summary.weaponFocus; memory.weaponFocusShare = summary.weaponFocusShare || 0.5;
  }
  memory.lastObserved = now; memory.observations = (memory.observations || 0) + 1;
}

export function freshMemory() {
  return { aggression: 0, stealth: 0, rush: 0, ammoWaste: 0, vulnerable: 0, fortress: 0, camping: 0, weaponFocus: null, weaponFocusShare: 0, observations: 0, lastObserved: -999 };
}

// ============================================================ UTILITY AI
const need = (base, intel, key, adapt = 1) => base * (1 + clamp01(intel?.[key] || 0) * adapt);

/**
 * Build the priority map for an NPC's base. Each score is 0..~3; the brain then picks the best affordable action.
 * roomState helper values: walls (lowest tier), doorLevel, has(type), level(type), tier, extraRooms, capRooms, phase.
 */
export function computeNeeds(state, intel, tier, phase) {
  const t = AI_TIERS[tier] || AI_TIERS.normal;
  const fear = intel || {};
  const n = {};
  // --- defence: weak walls or door relative to the phase and observed player aggression
  const wallGap = Math.max(0, (1 + phase) - state.walls);
  const doorGap = Math.max(0, (phase) - state.doorLevel);
  n.defense = need(0.55 + wallGap * 0.5 + doorGap * 0.34, fear, 'aggression', 0.9) * (1 + t.plan * 0.25);
  // --- power: generator / capacity
  const powerShort = state.powerCap <= 0 || state.powerUsed >= state.powerCap - 0.5;
  n.power = powerShort ? (state.has('generator') ? 1.5 : 2.2) : 0.25 + (state.has('generator') ? 0 : 1.4);
  // --- weapon: armoury + better gun
  n.weapon = (!state.has('armory') ? 1.35 : 0.3) + Math.max(0, state.weaponGap) * 0.32;
  // --- ammo: weapon with little ammo supply or ammo bench missing
  n.ammo = (state.ammoShort ? 1.9 : 0.35) + (state.has('ammo_bench') ? 0 : 0.5 * (phase >= 2 ? 1 : 0.3));
  // --- health: medical station/lab and rest
  n.health = (state.has('med_station') ? 0.15 : 0.9) + (state.has('medical_lab') ? 0 : 0.35) + (state.healthLow ? 1.2 : 0);
  // --- armour
  n.armor = state.has('armor_stand') ? 0.25 : 0.75 + (state.has('armorsmith_bench') ? 0 : 0.25);
  // --- production / materials: producers and parts benches
  n.production = (state.has('scrap_gen') ? 0.2 : 0.95) + (state.has('mechanical_bench') ? 0.1 : 0.55) + (state.has('processor') || state.has('mining_rig') ? 0.1 : 0.4 + phase * 0.1);
  // --- security: cameras/sensors matter when the player plays stealthy or raids often
  n.security = (state.has('security') ? 0.2 : 0.7) + (state.has('electronics_bench') ? 0 : 0.25) + clamp01(fear.stealth) * 0.9;
  // --- construction infrastructure
  n.construction = (state.has('construction_desk') ? 0.1 : 1.15) + (state.has('foundry') ? 0 : 0.3 + phase * 0.12) + (state.has('fab_bench') ? 0 : (phase >= 3 ? 0.35 : 0.1));
  // --- research
  n.research = (state.has('research_lab') ? 0.15 : 0.5 + phase * 0.08) + (state.has('data_gen') ? 0 : 0.15);
  // --- expansion: rich, well-defended bases with rooms available
  n.expansion = (state.canExpand && state.tier < 5 ? 1.15 : 0) * (1 + t.expansion) + (state.tier < 2 ? 0.4 : 0);
  // --- hallway control: barricades and traps near home when the player rushes halls or raids
  n.hallway = 0.35 + clamp01(fear.rush) * 0.9 + clamp01(fear.aggression) * 0.5 + (phase >= 2 ? 0.25 : 0);
  if (phase === 1) { n.defense += 0.35; n.production += 0.25; n.hallway *= 0.55; }
  // easy NPCs are inconsistent: jitter every need strongly
  if (t.key === 'easy') for (const k of Object.keys(n)) n[k] *= 0.55 + Math.random() * 0.9;
  return n;
}

export function scoreAction(kind, needScore, utility) { return needScore * utility; }

/** Pick the highest-utility action. With `mistakes` chance an easy/normal NPC picks a random affordable one instead. */
export function pickAction(actions, tier, rng = Math.random) {
  if (!actions.length) return null;
  const t = AI_TIERS[tier] || AI_TIERS.normal;
  const sorted = [...actions].sort((a, b) => b.score - a.score);
  if (t.mistakes > 0 && rng() < t.mistakes) return sorted[Math.floor(rng() * Math.min(sorted.length, 4))];
  return sorted[0];
}

/** Adaptive response flags that other NPC systems read. */
export function adaptToPlayer(intel) {
  return {
    turtle: intel.aggression > 0.52,       // player fights head-on: fortify, avoid open fights
    counterStealth: intel.stealth > 0.5,   // player sneaks: cameras, alarms, investigations
    intercept: intel.rush > 0.52,          // player sprints the halls: barricades, ambush positions
    avoidFortress: intel.fortress > 0.62,  // player has a strong base: pick weaker targets, sabotage
    punishWeak: intel.vulnerable > 0.42,   // player is low on health/ammo: press the attack
  };
}
