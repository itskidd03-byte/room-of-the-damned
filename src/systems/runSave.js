// Persistent single-run save. One active run is stored so a player can back out and continue later.
const KEY = 'rotd_run_v1';
const VERSION = 1;
let memoryFallback = null;

export function storeRun(snap) {
  if (!snap || snap.v !== VERSION || !snap.opts) return false;
  try { localStorage.setItem(KEY, JSON.stringify(snap)); return true; }
  catch (e) { memoryFallback = snap; return true; }
}

export function loadRun() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return memoryFallback;
    const data = JSON.parse(raw);
    if (!data || data.v !== VERSION || !data.opts || !data.player) return null;
    if (!Array.isArray(data.rooms) || !Array.isArray(data.npcs)) return null;
    return data;
  } catch (e) { return memoryFallback; }
}

export function hasRun() { return !!loadRun(); }

export function clearRun() {
  memoryFallback = null;
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
}
