// TapNet idle tapper data: stage ladder, tiers and payout math for the Ops Computer.
// Currencies paid by the terminal: GASH, GOLD, ELECTRIC and CASH.
// Every stage upgrade feeds ONE resource. Tiers then give a bigger buff to that resource.
import { scaleCost } from './fortification.js';

export const CURRENCY_KEYS = ['gash', 'gold', 'electric', 'cash'];
export const CURRENCY_SYMBOL = { gash: '◆', gold: '●', electric: '⚡', cash: '$' };
export const CURRENCY_NAME = { gash: 'GASH', gold: 'GOLD', electric: 'ELECTRIC', cash: 'CASH' };

// Stage ladder. Unlock in order: each stage needs the stage before it.
// rate = resource per second per stage level, tap = resource per tap per stage level.
export const IDLE_STAGES = [
  { id: 'scrap', name: 'Scrap Bot', icon: '🔩', resource: 'gash', desc: 'Sorts loose scrap into GASH. Each level adds one bot.', baseCost: { gash: 20 }, costMult: 1.45, tap: 1, rate: 1.0 },
  { id: 'gold', name: 'Gold Pan', icon: '🪙', resource: 'gold', desc: 'Pans GOLD from the scrap line. Each level adds one pan.', baseCost: { gash: 45, gold: 12 }, costMult: 1.5, tap: 1, rate: 0.5 },
  { id: 'power', name: 'Dynamo', icon: '⚡', resource: 'electric', desc: 'Spins a dynamo for ELECTRIC. Each level adds one dynamo.', baseCost: { gash: 60, gold: 20, electric: 4 }, costMult: 1.52, tap: 1, rate: 0.4 },
  { id: 'till', name: 'Cash Till', icon: '💵', resource: 'cash', desc: 'Sells salvage for CASH. Each level adds one till.', baseCost: { gash: 90, gold: 30, cash: 20 }, costMult: 1.55, tap: 2, rate: 1.2 },
  { id: 'salvage', name: 'Salvage Line', icon: '🏭', resource: 'gash', desc: 'A conveyor line that makes GASH faster. Each level adds one line.', baseCost: { gash: 260, electric: 15, cash: 60 }, costMult: 1.5, tap: 5, rate: 6 },
  { id: 'mint', name: 'Gold Mint', icon: '🏦', resource: 'gold', desc: 'Mints GOLD bars at scale. Each level adds one mint.', baseCost: { gash: 420, gold: 60, cash: 150 }, costMult: 1.5, tap: 4, rate: 4 },
  { id: 'reactor', name: 'Micro Reactor', icon: '🔋', resource: 'electric', desc: 'Runs a micro reactor for steady ELECTRIC. Each level adds one core.', baseCost: { gash: 600, gold: 80, electric: 30 }, costMult: 1.5, tap: 3, rate: 3 },
  { id: 'bank', name: 'Data Bank', icon: '💳', resource: 'cash', desc: 'Streams subscription CASH on its own. Each level adds one server.', baseCost: { gash: 900, gold: 150, electric: 40, cash: 200 }, costMult: 1.5, tap: 10, rate: 10 },
];
export const IDLE_STAGES_BY_ID = Object.fromEntries(IDLE_STAGES.map((s, i) => [s.id, { ...s, index: i }]));
export const IDLE_KEYS = IDLE_STAGES.map(s => s.id);

// Tiers: each tier is a stronger buff to that stage's resource (multiplier on its tap + idle output).
export const IDLE_MAX_TIER = 5;
export const IDLE_TIER_MULT = [1, 1.25, 1.6, 2.1, 2.9, 4.0];
export const IDLE_TIER_COST_MULT = [0, 8, 26, 80, 240, 720]; // next-tier cost = stage base cost x this

export function idleDefaults() { return { stages: {}, tiers: {}, taps: 0, earned: 0 }; }

/** Normalise old and new saves. Old saves used cpu / auto / gpu levels. */
export function normalizeIdle(raw) {
  const out = idleDefaults();
  if (!raw || typeof raw !== 'object') return out;
  out.taps = Math.max(0, Number(raw.taps) || 0);
  out.earned = Math.max(0, Number(raw.earned) || 0);
  const st = raw.stages && typeof raw.stages === 'object' ? raw.stages : {};
  const ti = raw.tiers && typeof raw.tiers === 'object' ? raw.tiers : {};
  for (const s of IDLE_STAGES) {
    out.stages[s.id] = Math.max(0, Math.floor(Number(st[s.id]) || 0));
    out.tiers[s.id] = Math.max(0, Math.min(IDLE_MAX_TIER, Math.floor(Number(ti[s.id]) || 0)));
  }
  const oldAuto = Math.floor(Number(raw.auto) || 0), oldCpu = Math.floor(Number(raw.cpu) || 0), oldGpu = Math.floor(Number(raw.gpu) || 0);
  if (!out.stages.scrap && oldAuto) out.stages.scrap = Math.min(20, oldAuto);
  if (!out.tiers.scrap && oldCpu) out.tiers.scrap = Math.min(IDLE_MAX_TIER, oldCpu);
  if (!out.stages.gold && oldGpu) out.stages.gold = Math.min(20, oldGpu);
  return out;
}

export function idleStageCost(id, level) {
  const s = IDLE_STAGES_BY_ID[id]; if (!s) return null;
  return scaleCost(s.baseCost, Math.pow(s.costMult || 1.5, Math.max(0, Number(level) || 0)));
}

export function idleTierCost(id, tier) {
  const s = IDLE_STAGES_BY_ID[id]; if (!s) return null;
  const next = Math.max(0, Math.min(IDLE_MAX_TIER - 1, Number(tier) || 0)) + 1;
  if (next > IDLE_MAX_TIER) return null;
  return scaleCost(s.baseCost, IDLE_TIER_COST_MULT[next]);
}

export function idleTierMult(tier) {
  return IDLE_TIER_MULT[Math.max(0, Math.min(IDLE_MAX_TIER, Number(tier) || 0))] || 1;
}

/** Stage 1 is open from the start. Later stages open when the stage before has level 1. */
export function idleStageOpen(levels, id) {
  const s = IDLE_STAGES_BY_ID[id]; if (!s) return false;
  if (s.index === 0) return true;
  const prev = IDLE_STAGES[s.index - 1];
  return ((levels?.stages?.[prev.id]) || 0) > 0;
}

/** Payout math. levels = profile.idle, computerLevel = furniture level, boost = room buff idleBoost. */
export function idleRates(levels = {}, computerLevel = 1, boost = 0) {
  const lvlMult = 1 + Math.max(0, (computerLevel || 1) - 1) * 0.35;
  const mult = (1 + Math.max(0, boost || 0)) * lvlMult;
  const tap = { gash: 1 * mult, gold: 0, electric: 0, cash: 0 };
  const idle = { gash: 0, gold: 0, electric: 0, cash: 0 };
  const stages = levels?.stages || {}; const tiers = levels?.tiers || {};
  for (const s of IDLE_STAGES) {
    const lv = Math.max(0, Math.floor(Number(stages[s.id]) || 0)); if (lv <= 0) continue;
    const tm = idleTierMult(tiers[s.id] || 0);
    tap[s.resource] += lv * s.tap * tm * mult;
    idle[s.resource] += lv * s.rate * tm * mult;
  }
  for (const k of CURRENCY_KEYS) tap[k] = tap[k] > 0 ? Math.max(1, Math.round(tap[k])) : 0;
  return { tap, idle, mult };
}

/** One stage's own output (already includes its tier buff and the computer mult). */
export function stageOutput(stageId, levels = {}, mult = 1) {
  const s = IDLE_STAGES_BY_ID[stageId]; if (!s) return { tap: 0, rate: 0, mult: 1 };
  const lv = Math.max(0, Math.floor(Number(levels?.stages?.[stageId]) || 0));
  const tm = idleTierMult(levels?.tiers?.[stageId] || 0);
  const m = tm * mult;
  return { tap: lv * s.tap * m, rate: lv * s.rate * m, mult: m };
}
