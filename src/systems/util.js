export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const dist2sq = (ax, az, bx, bz) => (ax - bx) ** 2 + (az - bz) ** 2;
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const shuffle = arr => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const fmtTime = s => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const deepClone = o => JSON.parse(JSON.stringify(o));
export function angleDelta(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
export function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
export function costText(cost) {
  if (!cost) return '';
  const parts = [];
  if (cost.gash) parts.push(`${cost.gash} GASH`);
  if (cost.gold) parts.push(`${cost.gold} GOLD`);
  if (cost.electric) parts.push(`${cost.electric} ELECTRIC`);
  if (cost.money) parts.push(`$${cost.money} MONEY`);
  return parts.join(' · ');
}
export function canAfford(res, cost) {
  if (!cost) return true;
  return (res.gash || 0) >= (cost.gash || 0) && (res.gold || 0) >= (cost.gold || 0) && (res.electric || 0) >= (cost.electric || 0) && (res.money || 0) >= (cost.money || 0);
}
export function payCost(res, cost) {
  if (!cost) return true;
  res.gash -= cost.gash || 0; res.gold -= cost.gold || 0; res.electric -= cost.electric || 0; res.money -= cost.money || 0;
  return true;
}
export function discountCost(cost, pct) {
  if (!cost) return cost;
  const out = {};
  for (const [k, v] of Object.entries(cost)) { const nv = Math.max(1, Math.round(v * (1 - pct))); if (nv > 0) out[k] = nv; }
  return out;
}
export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
