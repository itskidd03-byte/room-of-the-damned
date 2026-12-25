// TapNet idle terminal data: permanent upgrades and payout math for the Ops Computer.
// Currencies paid by the terminal: GASH, GOLD, ELECTRIC and CASH.
import { scaleCost } from './fortification.js';

export const IDLE_UPGRADES = {
  cpu: { name: 'Overclock CPU', icon: '🧠', desc: 'Each level raises every tap payout. No level cap.', baseCost: { gash: 30, gold: 14, cash: 35 } },
  auto: { name: 'Auto Script', icon: '🤖', desc: 'Each level adds idle income every second. Runs on its own while the computer has power.', baseCost: { gash: 40, gold: 20, cash: 50, electric: 4 } },
  gpu: { name: 'GPU Rig', icon: '🎛', desc: 'Each level raises all tap and idle income by +50%. No level cap.', baseCost: { electric: 8, gold: 26, cash: 65, gash: 50 } },
};
export const IDLE_KEYS = Object.keys(IDLE_UPGRADES);

export function idleDefaults() { return { cpu: 0, auto: 0, gpu: 0, taps: 0, earned: 0 }; }

export function idleUpgradeCost(key, level) {
  const def = IDLE_UPGRADES[key]; if (!def) return null;
  return scaleCost(def.baseCost, Math.pow(1.8, Math.max(0, Number(level) || 0)));
}

/** Payout math. levels = profile.idle, computerLevel = furniture level, boost = room buff idleBoost. */
export function idleRates(levels = {}, computerLevel = 1, boost = 0) {
  const cpu = Math.max(0, levels.cpu || 0), auto = Math.max(0, levels.auto || 0), gpu = Math.max(0, levels.gpu || 0);
  const lvlMult = 1 + Math.max(0, (computerLevel || 1) - 1) * 0.35;
  const mult = (1 + gpu * 0.5) * (1 + Math.max(0, boost || 0)) * lvlMult;
  const tap = {
    gash: Math.max(1, Math.round((2 + cpu * 2) * mult)),
    gold: Math.max(1, Math.round((1 + cpu) * mult)),
    electric: Math.max(1, Math.round((1 + cpu) * mult)),
    cash: Math.max(1, Math.round((3 + cpu * 3) * mult)),
  };
  const idle = {
    gash: (0.5 + auto * 0.8) * mult,
    gold: (0.25 + auto * 0.4) * mult,
    electric: (0.25 + auto * 0.4) * mult,
    cash: (0.6 + auto * 0.9) * mult,
  };
  return { tap, idle, mult };
}

export const CURRENCY_KEYS = ['gash', 'gold', 'electric', 'cash'];
export const CURRENCY_SYMBOL = { gash: '◆', gold: '●', electric: '⚡', cash: '$' };
