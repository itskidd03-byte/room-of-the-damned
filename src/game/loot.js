import { AMMO, WEAPONS, WEAPON_LIST, rollRarity, makeWeapon, RARITY, rollTrait } from '../data/weapons.js';
import { randInt, pick, clamp } from '../systems/util.js';
import { matText } from '../data/fortification.js';

const CONTAINER_NAMES = {
  locker: 'Locker', cabinet: 'Cabinet', drawer: 'Drawer', toolbox: 'Toolbox', weapon_case: 'Weapon Case',
  med_cabinet: 'Medical Cabinet', supply_crate: 'Supply Crate',
};
export function containerName(type) { return CONTAINER_NAMES[type] || 'Container'; }

export function rollWeaponLoot(minTier = 1, bonus = 0.2, allowHeavy = false) {
  const tier = rollRarity(minTier, bonus);
  if (tier >= 6 && Math.random() < 0.45) return makeWeapon('rocket_launcher', 6);
  if (tier >= 5 && allowHeavy && Math.random() < 0.28) return makeWeapon('grenade_launcher', Math.max(5, tier));
  const pool = WEAPON_LIST.filter(d => d.craft && d.cat !== 'launcher');
  const catW = { melee: 1.2, sidearm: 2.8, shotgun: 2.1, smg: 2.2, rifle: 2.5, sniper: 1.4 };
  let total = 0; const wts = pool.map(d => { const w = (catW[d.cat] || 1) / Math.sqrt(d.rarity); total += w; return w; });
  let roll = Math.random() * total, p = pool[0];
  for (let i = 0; i < pool.length; i++) { roll -= wts[i]; if (roll <= 0) { p = pool[i]; break; } }
  return makeWeapon(p.id, tier);
}

function rollAmmoPack(phase, bias) {
  const weights = [
    ['9mm', 30], ['12g', 18], ['.357', 7], ['.45', 10], ['5.56', 15], ['7.62', 14], ['.308', phase >= 2 ? 6 : 2],
    ['.50', phase >= 3 ? 3 : 0.5], ['40mm', phase >= 3 ? 1.3 : 0.2], ['rocket', phase >= 4 ? 0.5 : 0.1],
  ].map(([t, w]) => [t, t === '9mm' && bias === 'electric' ? w * 0.8 : w]);
  const total = weights.reduce((n, [, w]) => n + w, 0); let roll = Math.random() * total, type = '9mm';
  for (const [t, w] of weights) { roll -= w; if (roll <= 0) { type = t; break; } }
  const packs = (type === '9mm' || type === '5.56' || type === '7.62') && Math.random() < 0.5 ? 2 : 1;
  return { type, count: AMMO[type].pack * packs };
}

/** Roll the contents of a container for the given game state. */
export function rollLoot(game, container, opts = {}) {
  const phase = game.phase, bias = game.mapDef.lootBias, fx = opts.ignoreSkill ? {} : game.skillFx;
  const type = container.type, npc = !!opts.npc;
  const res = { gash: 0, gold: 0, electric: 0, ammo: {}, medkits: 0, armor: 0, weapons: [], materials: {} };
  const R = (a, b) => randInt(a, b);
  const addMat = (k, a, b) => { res.materials[k] = (res.materials[k] || 0) + R(a, b); };
  const weaponChance = { locker: 0.22, cabinet: 0.13, drawer: 0.04, toolbox: 0.1, weapon_case: 0.82, med_cabinet: 0.02, supply_crate: 0.16 }[type] ?? 0.1;
  const ammoChance = { locker: 0.48, cabinet: 0.3, drawer: 0.22, toolbox: 0.3, weapon_case: 0.92, med_cabinet: 0.08, supply_crate: 0.52 }[type] ?? 0.3;
  const add = (k, a, b) => { res[k] += R(a, b); };
  switch (type) {
    case 'locker': add('gash', 10, 23); add('gold', 0, 7); if (Math.random() < 0.4) add('electric', 1, 4); if (Math.random() < 0.25) res.medkits++; break;
    case 'cabinet': add('gash', 5, 15); add('gold', 7, 17); if (Math.random() < 0.35) add('electric', 1, 3); if (Math.random() < 0.25) res.medkits++; break;
    case 'drawer': add('gash', 2, 8); add('gold', 8, 20); add('electric', 1, 5); if (Math.random() < 0.22) res.medkits++; break;
    case 'toolbox': add('gash', 6, 14); add('gold', 0, 5); add('electric', 4, 10); break;
    case 'weapon_case': add('gash', 5, 14); add('gold', 5, 14); add('electric', 3, 8); break;
    case 'med_cabinet': add('gash', 4, 10); add('gold', 3, 9); res.medkits += R(1, 2); if (Math.random() < 0.5) add('electric', 1, 2); break;
    default: add('gash', 8, 20); add('gold', 2, 10); add('electric', 2, 6); if (Math.random() < 0.4) res.medkits++; break;
  }
  // bias
  if (bias === 'gold') res.gold = Math.round(res.gold * 1.55 + R(2, 6));
  if (bias === 'electric') res.electric = Math.round(res.electric * 1.6 + 1);
  if (bias === 'medical') { if (Math.random() < 0.45) res.medkits += 1; res.gash = Math.round(res.gash * 0.9); }
  if (bias === 'weapons') res.gash = Math.round(res.gash * 1.1);
  // phase escalation
  res.gold = Math.round(res.gold * (1 + 0.1 * (phase - 1)));
  res.electric = Math.round(res.electric * (1 + 0.12 * (phase - 1)));
  // skill bonus
  const lb = 1 + (fx.lootBonus || 0) + (npc ? 0.1 : 0);
  res.gash = Math.round(res.gash * lb); res.gold = Math.round(res.gold * lb); res.electric = Math.round(res.electric * lb);
  // guaranteed small amount so no container is completely empty
  if (res.gash + res.gold + res.electric === 0) res.gash = R(3, 8);
  // crafting materials: every container gives some scrap, better containers give processed parts
  addMat('scrap', 2 + phase, 5 + phase * 2);
  if (['toolbox', 'locker', 'supply_crate', 'weapon_case'].includes(type)) {
    if (Math.random() < 0.5 + phase * 0.05) addMat('mech_parts', 1, 1 + (phase >= 3 ? 1 : 0));
    if (Math.random() < 0.45 + phase * 0.05) addMat('elec_parts', 1, 1 + (phase >= 3 ? 1 : 0));
    if (Math.random() < 0.3) addMat('iron_plate', 1, 1);
    if (Math.random() < 0.3) addMat('ammo_parts', 1, 2 + phase);
  }
  if (type === 'toolbox' || type === 'supply_crate') { if (Math.random() < 0.35) addMat('iron_plate', 1, 1); if (Math.random() < 0.2 + phase * 0.04) addMat('steel_plate', 1, 1); if (Math.random() < 0.35) addMat('compounds', 1, 2); }
  if (type === 'med_cabinet' || bias === 'medical') { if (Math.random() < 0.7) addMat('compounds', 1, 2); }
  if ((bias === 'heavy' || type === 'weapon_case') && phase >= 3 && Math.random() < 0.18) addMat('titanium_plate', 1, 1);
  if (npc) { for (const k of Object.keys(res.materials)) res.materials[k] = Math.max(1, Math.round(res.materials[k] * 0.6)); }

  // ammo
  let ammoRolls = Math.random() < ammoChance ? 1 : 0;
  if (ammoRolls || type === 'weapon_case' || type === 'supply_crate') {
    const ap = rollAmmoPack(phase, bias); res.ammo[ap.type] = (res.ammo[ap.type] || 0) + ap.count;
  }
  // armor
  if (['locker', 'cabinet', 'supply_crate', 'weapon_case'].includes(type) && Math.random() < (bias === 'heavy' ? 0.3 : 0.16)) res.armor += R(8, 18);
  // weapon
  let wChance = weaponChance;
  if (bias === 'weapons' || bias === 'heavy') wChance += type === 'weapon_case' ? 0.12 : 0.06;
  if (phase >= 3) wChance += 0.08;
  if (npc) wChance *= 0.55;
  if (Math.random() < wChance) {
    const minTier = type === 'weapon_case' ? (phase >= 3 ? 2 : 1) + (bias === 'heavy' ? 1 : 0) : (phase >= 2 ? 2 : 1);
    const bonus = 0.3 + (type === 'weapon_case' ? 0.55 : 0.1) + (phase - 1) * 0.22 + (bias === 'heavy' ? 0.25 : 0) + (fx.extraRoll || 0) * 0.3;
    res.weapons.push(rollWeaponLoot(Math.min(5, minTier), bonus, type === 'weapon_case' || bias === 'heavy'));
  }
  // Scavenger extra roll: extra resources and maybe a bonus ammo/med
  if (!npc && fx.extraRoll && Math.random() < fx.extraRoll) {
    res.gash += R(4, 12); res.gold += R(2, 8); res.electric += R(1, 5);
    if (Math.random() < 0.35) res.medkits++;
    if (Math.random() < 0.4) { const ap = rollAmmoPack(phase, bias); res.ammo[ap.type] = (res.ammo[ap.type] || 0) + Math.ceil(ap.count / 2); }
  }
  return res;
}

export function lootSummary(res) {
  const bits = [];
  if (res.gash) bits.push(`+${res.gash} GASH`); if (res.gold) bits.push(`+${res.gold} GOLD`); if (res.electric) bits.push(`+${res.electric} ELECTRIC`);
  for (const [t, n] of Object.entries(res.ammo || {})) if (n) bits.push(`+${n} ${AMMO[t]?.short || t}`);
  if (res.medkits) bits.push(`+${res.medkits} Medkit`);
  if (res.armor) bits.push(`+${res.armor} Armor`);
  for (const w of res.weapons || []) bits.push(`${RARITY[w.rarity].name} ${WEAPONS[w.defId].name}`);
  if (res.materials) { const t = matText(res.materials); if (t) bits.push('+' + t); }
  if (res.research) bits.push(`+${res.research} RESEARCH`);
  return bits.length ? bits.join(' · ') : 'Nothing useful';
}

/** Build a random NPC stash drop for an eliminated survivor. */
export function rollCorpseLoot(npc) {
  const res = { gash: 0, gold: 0, electric: 0, ammo: {}, medkits: 0, armor: 0, weapons: [], materials: {} };
  if (npc.mats) for (const [k, v] of Object.entries(npc.mats)) { const n = Math.floor((v || 0) * 0.5); if (n > 0) res.materials[k] = n; }
  res.materials.scrap = (res.materials.scrap || 0) + randInt(2, 5);
  res.gash = Math.round(npc.resources.gash * 0.55 + randInt(8, 22));
  res.gold = Math.round(npc.resources.gold * 0.55 + randInt(2, 10));
  res.electric = Math.round(npc.resources.electric * 0.55 + randInt(0, 5));
  if (Math.random() < 0.5) res.medkits = 1;
  const def = WEAPONS[npc.weapon.defId];
  if (def.ammo && Math.random() < 0.75) res.ammo[def.ammo] = AMMO[def.ammo].pack;
  if (npc.weapon.rarity >= 3 && Math.random() < 0.45) {
    res.weapons.push(makeWeapon(npc.weapon.defId, Math.max(1, npc.weapon.rarity - 1), { durability: 70, trait: rollTrait(Math.max(1, npc.weapon.rarity - 1)), mag: 0 }));
  }
  return res;
}
