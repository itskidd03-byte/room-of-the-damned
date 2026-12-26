import { DEFAULT_APPEARANCE } from '../data/characters.js';
import { defaultSkills } from '../data/skills.js';
import { idleDefaults } from '../data/idle.js';
import { clearRun } from './runSave.js';

const KEY = 'rotd_last_man_v1';

export function defaultProfile() {
  return {
    version: 1,
    appearance: { ...DEFAULT_APPEARANCE },
    skills: defaultSkills(),
    settings: {
      quality: 'high', sensitivity: 0.0023, muted: false, bloodHunt: true,
      difficulty: 'normal', speed: 'normal', lastMap: 'apartment', touch: 'auto', orientation: 'auto', showPerf: true, oneLife: false,
      mapSize: 'medium', roomSize: 'standard', resourceDensity: 1, trapDensity: 1, mix: { easy: 0.35, normal: 0.4, veteran: 0.25 },
    },
    stats: { matches: 0, wins: 0, kills: 0, bestTime: 0, totalSurvival: 0, itemsCrafted: 0, furnitureBuilt: 0, upgrades: 0, doorBreaches: 0, roomsRaided: 0, xp: 0, bestKills: 0 },
    research: { unlocked: [] },
    idle: idleDefaults(),
    bunker: {},
    seenGuide: false,
  };
}

export function loadProfile() {
  const base = defaultProfile();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const data = JSON.parse(raw);
    return {
      ...base, ...data,
      appearance: { ...base.appearance, ...(data.appearance || {}) },
      skills: { ...base.skills, ...(data.skills || {}) },
      settings: { ...base.settings, ...(data.settings || {}) },
      stats: { ...base.stats, ...(data.stats || {}) },
      research: { unlocked: Array.isArray(data.research?.unlocked) ? data.research.unlocked : [] },
      idle: { ...idleDefaults(), ...(data.idle || {}) },
      bunker: { ...(data.bunker || {}) },
    };
  } catch (e) { return base; }
}

export function saveProfile(profile) {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); return true; } catch (e) { return false; }
}

export function resetProfile() {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  clearRun();
  return defaultProfile();
}

export function xpForNextLevel(xp) { return 100 + Math.floor(xp / 400) * 50; }
