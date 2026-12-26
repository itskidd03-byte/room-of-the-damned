import * as THREE from 'three';
import {
  BODY_TYPES, HEIGHTS, BUILDS, SKIN_TONES, HAIR_STYLES, HAIR_COLORS, EYE_COLORS, FACIAL_HAIR, FACE_SHAPES,
  TOPS, CLOTH_COLORS, PANTS_COLORS, ARMORS, BACKPACKS, MASKS, HEADGEAR, SCARS, GLOVES, BOOT_COLORS,
} from '../data/characters.js';
import { MAPS, MAP_BY_ID, DIFFICULTIES, PHASE_DEFS, MAP_SIZES, ROOM_SIZES } from '../data/maps.js';
import { normalizeMix, MIX_DEFAULT } from '../game/ai.js';
import { FURNITURE, FURNITURE_ORDER, DOOR_LEVELS, furnitureLevelText } from '../data/furniture.js';
import { costToText as fullCostText } from '../data/fortification.js';
import { RARITY, TRAITS } from '../data/weapons.js';
import { BRANCHES } from '../data/skills.js';
import { buildCharacter, animateCharacter } from '../engine/character.js';
import { fmtTime, escapeHtml, costText, clamp } from '../systems/util.js';
import { saveProfile, resetProfile } from '../systems/profile.js';
import { loadRun } from '../systems/runSave.js';
import { sound } from '../systems/audio.js';
import { mountSkillTree } from './skilltree.js';

const APP_VERSION = (typeof __APP_VERSION__ !== 'undefined') ? String(__APP_VERSION__) : 'dev';
const asOpts = arr => arr.map(s => (typeof s === 'string' ? { id: s, name: s } : s));
const CHAR_ROWS = [
  ['Body Type', 'body', BODY_TYPES],
  ['Height', 'height', HEIGHTS],
  ['Build', 'build', BUILDS],
  ['Face Shape', 'face', asOpts(FACE_SHAPES)],
  ['Skin Tone', 'skin', SKIN_TONES],
  ['Eye Color', 'eyes', EYE_COLORS],
  ['Hairstyle', 'hairStyle', asOpts(HAIR_STYLES)],
  ['Hair Color', 'hairColor', HAIR_COLORS],
  ['Facial Hair', 'facialHair', asOpts(FACIAL_HAIR)],
  ['Top', 'top', TOPS],
  ['Jacket / Shirt Color', 'clothColor', CLOTH_COLORS],
  ['Accent / Trim Color', 'accentColor', CLOTH_COLORS],
  ['Pants', 'pantsColor', PANTS_COLORS],
  ['Boots', 'boots', BOOT_COLORS],
  ['Gloves', 'gloves', GLOVES],
  ['Armor', 'armor', ARMORS],
  ['Backpack', 'backpack', BACKPACKS],
  ['Mask', 'mask', MASKS],
  ['Headgear', 'headgear', HEADGEAR],
  ['Scars & Marks', 'scar', asOpts(SCARS)],
];

export class Menu {
  constructor(root, profile, game, app) {
    this.root = root; this.profile = profile; this.game = game; this.app = app;
    this.screen = 'home'; this.preview = null; this._confirmReset = false; this._raf = 0;
    this._update = { state: 'idle', remote: '' };
    this.setup = {
      mapId: 'apartment', difficulty: 'normal', npcCount: 6, speed: 'normal', bloodHunt: true,
      mapSize: 'medium', roomSize: 'standard', resourceDensity: 1, trapDensity: 1, mix: { ...MIX_DEFAULT }, oneLife: false,
    };
    this._loadSetup();
    this.char = { ...profile.appearance };
    this.root.addEventListener('click', e => this._onClick(e));
    this.root.addEventListener('input', e => this._onInput(e));
    this.root.addEventListener('change', e => this._onInput(e));
    this.root.addEventListener('contextmenu', e => { if (e.target.closest('.char-chips')) e.preventDefault(); });
  }

  _loadSetup() {
    const s = this.profile.settings;
    this.setup.mapId = MAP_BY_ID[s.lastMap] ? s.lastMap : 'apartment';
    const legacy = { recruit: 'easy', survivor: 'normal', nightmare: 'veteran' };
    let diff = DIFFICULTIES[s.difficulty] ? s.difficulty : 'normal'; if (legacy[diff]) diff = legacy[diff];
    this.setup.difficulty = diff;
    this.setup.mapSize = MAP_SIZES[s.mapSize] ? s.mapSize : 'medium';
    this.setup.roomSize = ROOM_SIZES[s.roomSize] ? s.roomSize : 'standard';
    this.setup.resourceDensity = Number.isFinite(+s.resourceDensity) ? clamp(+s.resourceDensity, 0.5, 2) : 1;
    this.setup.trapDensity = Number.isFinite(+s.trapDensity) ? clamp(+s.trapDensity, 0, 2) : 1;
    this.setup.mix = normalizeMix(s.mix);
    const maxN = MAP_SIZES[this.setup.mapSize].maxNpcs || 8;
    this.setup.npcCount = clamp(Number.isFinite(+s.npcCount) ? +s.npcCount : DIFFICULTIES[diff].npcs, 2, maxN);
    this.setup.speed = s.speed === 'rapid' ? 'rapid' : 'normal';
    this.setup.bloodHunt = s.bloodHunt !== false;
    this.setup.oneLife = s.oneLife === true;
  }
  /** Lives for the current setup: 5 on Easy, 3 on other modes, 1 in One Life mode. */
  _lives(diffId = this.setup.difficulty, oneLife = this.setup.oneLife) {
    if (oneLife) return 1;
    return Math.max(1, DIFFICULTIES[diffId]?.lives || 3);
  }
  _maxNpcs() { return MAP_SIZES[this.setup.mapSize]?.maxNpcs || 8; }
  _normMix() {
    const m = normalizeMix(this.setup.mix); this.setup.mix = m;
    for (const k of ['easy', 'normal', 'veteran']) this.setup.mix[k] = Math.round(m[k] * 100) / 100;
    const total = this.setup.mix.easy + this.setup.mix.normal + this.setup.mix.veteran;
    if (total > 0) for (const k of ['easy', 'normal', 'veteran']) this.setup.mix[k] = this.setup.mix[k] / total;
  }

  isActive() { return !this.root.classList.contains('hidden'); }
  show(screen = 'home') {
    if (this.screen === 'character' && screen !== 'character') this.destroyPreview();
    this.screen = screen; this._confirmReset = false;
    this.char = { ...this.profile.appearance };
    if (screen === 'setup') this._loadSetup();
    this.root.classList.remove('hidden');
    this.render();
  }
  hide() { if (this.screen === 'character') this.destroyPreview(); this.root.classList.add('hidden'); }

  // ============================================================ EVENTS
  _onClick(e) {
    const nav = e.target.closest('[data-nav]');
    if (nav) { sound.play('ui'); sound.init(); this.show(nav.dataset.nav); return; }
    const chip = e.target.closest('[data-char-field]');
    if (chip) { sound.play('ui', { volume: 0.5 }); this._pickChar(chip.dataset.charField, chip.dataset.charValue, chip); return; }
    const setEl = e.target.closest('[data-set]');
    if (setEl) {
      const k = setEl.dataset.set, v = setEl.dataset.val;
      this.profile.settings[k] = v; saveProfile(this.profile); this.app.applySettings?.(); if (k === 'orientation') this.app.setOrientation?.(v); sound.play('ui'); this.render(); return;
    }
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    switch (act) {
      case 'map': this.setup.mapId = el.dataset.id; this._persistSetup(); sound.play('ui'); this.render(); break;
      case 'diff': {
        const d = el.dataset.id; if (!DIFFICULTIES[d]) break;
        this.setup.difficulty = d; this.setup.npcCount = DIFFICULTIES[d].npcs; this._persistSetup(); sound.play('ui'); this.render(); break;
      }
      case 'npc-dec': this.setup.npcCount = clamp(this.setup.npcCount - 1, 2, this._maxNpcs()); this._persistSetup(); sound.play('ui'); this.render(); break;
      case 'npc-inc': this.setup.npcCount = clamp(this.setup.npcCount + 1, 2, this._maxNpcs()); this._persistSetup(); sound.play('ui'); this.render(); break;
      case 'map-size': this.setup.mapSize = MAP_SIZES[el.dataset.id] ? el.dataset.id : 'medium'; this.setup.npcCount = clamp(this.setup.npcCount, 2, this._maxNpcs()); this._persistSetup(); sound.play('ui'); this.render(); break;
      case 'room-size': this.setup.roomSize = ROOM_SIZES[el.dataset.id] ? el.dataset.id : 'standard'; this._persistSetup(); sound.play('ui'); this.render(); break;
      case 'res-density': { const vals = [0.75, 1, 1.25]; const i = vals.indexOf(this.setup.resourceDensity); this.setup.resourceDensity = vals[(i + 1) % vals.length]; this._persistSetup(); sound.play('ui'); this.render(); break; }
      case 'trap-density': this.setup.trapDensity = this.setup.trapDensity === 0 ? 1 : this.setup.trapDensity === 1 ? 2 : 0; this._persistSetup(); sound.play('ui'); this.render(); break;
      case 'mix-dec': case 'mix-inc': {
        const k = el.dataset.id; if (!['easy', 'normal', 'veteran'].includes(k)) break;
        const step = act === 'mix-inc' ? 0.05 : -0.05;
        const cur = this.setup.mix[k] || 0; const next = clamp(cur + step, 0, 1);
        const rest = ['easy', 'normal', 'veteran'].filter(x => x !== k); const restSum = rest.reduce((s2, x) => s2 + (this.setup.mix[x] || 0), 0);
        this.setup.mix[k] = next; for (const x of rest) this.setup.mix[x] = restSum > 0.001 ? (this.setup.mix[x] || 0) / restSum * (1 - next) : (1 - next) / 2;
        this._normMix(); this._persistSetup(); sound.play('ui'); this.render(); break;
      }
      case 'speed': this.setup.speed = el.dataset.v === 'rapid' ? 'rapid' : 'normal'; this._persistSetup(); sound.play('ui'); this.render(); break;
      case 'bloodhunt': this.setup.bloodHunt = !this.setup.bloodHunt; this._persistSetup(); sound.play('ui'); this.render(); break;
      case 'onelife': this.setup.oneLife = !this.setup.oneLife; this._persistSetup(); sound.play('ui'); this.render(); break;
      case 'start': this._persistSetup(); sound.init(); sound.play('ui'); this.app.startMatch({ ...this.setup }); break;
      case 'continue': sound.init(); sound.play('ui'); this.app.continueRun(); break;
      case 'char-random': this._randomChar(); break;
      case 'sound': this.profile.settings.muted = !this.profile.settings.muted; saveProfile(this.profile); this.app.applySettings?.(); sound.play('ui'); this.render(); break;
      case 'fps': case 'perf': this.profile.settings.showPerf = this.profile.settings.showPerf === false; saveProfile(this.profile); this.app.applySettings?.(); this.render(); break;
      case 'fullscreen': this._toggleFullscreen(); break;
      case 'update': this._checkForUpdate(); break;
      case 'reset': {
        if (!this._confirmReset) { this._confirmReset = true; this.render(); break; }
        const fresh = resetProfile(); Object.assign(this.profile, fresh);
        this._loadSetup(); this.char = { ...this.profile.appearance }; this._confirmReset = false;
        saveProfile(this.profile); sound.play('ui'); this.app.onProfileReset?.(); this.render(); break;
      }
      default: break;
    }
  }

  _onInput(e) {
    const t = e.target;
    if (t.dataset && t.dataset.charName !== undefined) {
      const v = String(t.value || '').slice(0, 16); this.char.name = v; this.profile.appearance.name = v;
      const prev = this.root.querySelector('#char-name-preview'); if (prev) prev.textContent = v || 'Unnamed';
      saveProfile(this.profile); return;
    }
    if (t.dataset && t.dataset.range) {
      const k = t.dataset.range; const v = parseFloat(t.value);
      if (Number.isFinite(v)) { this.profile.settings[k] = v; saveProfile(this.profile); const out = this.root.querySelector(`[data-range-out="${k}"]`); if (out) out.textContent = k === 'touchSens' ? `${v.toFixed(1)}×` : v.toFixed(4); }
    }
  }

  _persistSetup() {
    const s = this.profile.settings;
    s.lastMap = this.setup.mapId; s.difficulty = this.setup.difficulty; s.speed = this.setup.speed; s.bloodHunt = this.setup.bloodHunt; s.npcCount = this.setup.npcCount;
    s.mapSize = this.setup.mapSize; s.roomSize = this.setup.roomSize; s.resourceDensity = this.setup.resourceDensity; s.trapDensity = this.setup.trapDensity; s.mix = { ...this.setup.mix }; s.oneLife = this.setup.oneLife === true;
    saveProfile(this.profile);
  }

  async _toggleFullscreen() {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else { await document.documentElement.requestFullscreen(); this.app.applySettings?.(); } } catch (e) { /* ignore */ }
  }

  // Perf readouts: page load time (models ready) and last match build time.
  _loadText(ms) { return ms > 0 ? `${(ms / 1000).toFixed(1)}s` : '—'; }
  refreshPerf() {
    if (!this.isActive() || (this.screen !== 'home' && this.screen !== 'settings')) return;
    const st = this.root.scrollTop; this.render(); this.root.scrollTop = st;
  }

  _pickChar(field, value, chipEl) {
    if (!field) return;
    this.char[field] = value; this.profile.appearance[field] = value; saveProfile(this.profile);
    const row = chipEl.closest('[data-row]');
    if (row) row.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === chipEl));
    const prev = this.root.querySelector('#char-name-preview'); if (prev) prev.textContent = this.char.name || 'Unnamed';
    this._rebuildPreviewChar();
  }

  _randomChar() {
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    const pickId = arr => { const o = pick(arr); return typeof o === 'string' ? o : o.id; };
    const femaleNames = ['Mara', 'Ivy', 'Nadia', 'Tessa', 'Lena', 'Rhea', 'Wren', 'Astrid', 'Sable', 'Nora', 'Juno', 'Mina', 'Esme', 'Kira', 'Odessa', 'Priya'];
    const maleNames = ['Dexter', 'Silas', 'Owen', 'Cyrus', 'Bram', 'Jonah', 'Mateo', 'Dorian', 'Emmet', 'Viktor', 'Caleb', 'Roland', 'Tobias', 'Levi', 'Grant', 'Hector'];
    const c = this.char;
    for (const [field, opts] of CHAR_ROWS) {
      let pool = opts;
      if (field === 'facialHair' && c.body === 'female' && Math.random() < 0.75) { c[field] = 'Clean Shaven'; continue; }
      if (field === 'hairStyle' && c.headgear === 'helmet') { /* still pick */ }
      c[field] = pickId(pool);
    }
    c.name = pick(c.body === 'female' ? femaleNames : maleNames);
    this.profile.appearance = { ...c }; saveProfile(this.profile);
    sound.play('upgrade', { volume: 0.4 });
    this.render();
  }

  // ============================================================ RENDER
  render() {
    if (this.screen === 'character') this.destroyPreview();
    let html = '';
    if (this.screen === 'home') html = this._homeHTML();
    else if (this.screen === 'setup') html = this._setupHTML();
    else if (this.screen === 'character') html = this._charHTML();
    else if (this.screen === 'skills') html = this._skillsHTML();
    else if (this.screen === 'guide') html = this._guideHTML();
    else if (this.screen === 'settings') html = this._settingsHTML();
    this.root.innerHTML = html;
    this.root.scrollTop = 0;
    if (this.screen === 'character') this._setupPreview();
    if (this.screen === 'skills') {
      const host = this.root.querySelector('#menu-skill-host');
      if (host) mountSkillTree(host, this.profile, { inMatch: false, onChanged: () => { saveProfile(this.profile); const b = this.root.querySelector('#menu-skill-pts'); if (b) b.textContent = this.profile.skills.points; } });
    }
  }

  _subHead(kicker, title, back = 'home', extra = '') {
    return `<header class="sub-head"><button class="btn btn-ghost btn-sm" data-nav="${back}">← BACK</button><div class="sub-head-title"><small>${kicker}</small><h2>${title}</h2></div><div class="sub-head-extra">${extra}</div></header>`;
  }

  // ---------- HOME ----------
  _homeHTML() {
    const st = this.profile.stats, pts = this.profile.skills.points;
    const winRate = st.matches ? Math.round(st.wins / st.matches * 100) : 0;
    const saved = loadRun();
    const aliveSaved = saved ? (saved.npcs || []).filter(n => n.alive).length + 1 : 0;
    const savedLine = saved ? `<div class="continue-note">${escapeHtml(saved.mapName || 'Saved run')} · ${fmtTime(saved.core?.time || 0)} · PHASE ${saved.core?.phase || 1} · ${aliveSaved} ALIVE</div>` : '';
    return `<div class="menu-screen home-screen">
      <div class="home-bg"><div class="hb-fog"></div><div class="hb-hall"></div><div class="hb-door"></div><div class="hb-vignette"></div></div>
      <div class="home-wrap">
        <div class="home-top"><span class="home-stamp">SURVIVAL · EASY 5 LIVES · NORMAL 3 · ONE LIFE MODE 1</span><span class="home-stamp alt">v1.0 · LOCAL PROFILE SAVED${this.app.perf && this.app.perf.bootMs ? ` · LOAD ${this._loadText(this.app.perf.bootMs)}` : ''}</span></div>
        <div class="home-title">
          <span class="ht-kicker">ROOM OF THE</span>
          <h1>DAMNED</h1>
          <span class="ht-sub">LAST MAN STANDING</span>
        </div>
        <p class="home-blurb">One abandoned building. One room that is yours. Rival survivors are already fortifying theirs. Build, craft, sneak and raid through the dark — <b>the last one breathing wins</b>.</p>
        <div class="home-actions">
          ${saved ? `<button class="btn btn-primary btn-lg" data-act="continue">▶ CONTINUE RUN</button>${savedLine}` : ''}
          <button class="btn ${saved ? 'btn-secondary' : 'btn-primary'} btn-lg" data-nav="setup">${saved ? 'NEW RUN · DEPLOY' : 'DEPLOY · START MATCH'}</button>
          <div class="home-grid-btns">
            <button class="btn btn-secondary" data-nav="character">🧍 SURVIVOR</button>
            <button class="btn btn-secondary" data-nav="skills">✥ SKILL TREE <span class="badge">${pts}</span></button>
            <button class="btn btn-secondary" data-nav="guide">📖 FIELD GUIDE</button>
            <button class="btn btn-secondary" data-nav="settings">⚙ SETTINGS</button>
          </div>
        </div>
        <div class="home-stats">
          <div><small>MATCHES</small><b>${st.matches}</b></div>
          <div><small>WINS</small><b>${st.wins}</b></div>
          <div><small>WIN RATE</small><b>${winRate}%</b></div>
          <div><small>ELIMINATIONS</small><b>${st.kills}</b></div>
          <div><small>BEST SURVIVAL</small><b>${st.bestTime ? fmtTime(st.bestTime) : '—'}</b></div>
          <div><small>FURNITURE BUILT</small><b>${st.furnitureBuilt}</b></div>
        </div>
        <div class="home-foot"><span>DESKTOP: mouse + WASD · TOUCH: twin-stick buttons</span><span>Runs save automatically. Use SAVE &amp; EXIT to back out, then CONTINUE RUN to resume.</span></div>
      </div>
    </div>`;
  }

  // ---------- SETUP ----------
  _setupHTML() {
    const s = this.setup, map = MAP_BY_ID[s.mapId] || MAPS[0], diff = DIFFICULTIES[s.difficulty] || DIFFICULTIES.normal;
    const sizeDef = MAP_SIZES[s.mapSize] || MAP_SIZES.medium, roomDef = ROOM_SIZES[s.roomSize] || ROOM_SIZES.standard;
    const diffKeys = ['easy', 'normal', 'veteran', 'mixed'];
    const maps = MAPS.map(m => `<button class="map-card ${m.id === s.mapId ? 'on' : ''}" data-act="map" data-id="${m.id}" style="--accent:${m.accent}">
      <span class="map-threat">${'●'.repeat(m.threat)}${'○'.repeat(4 - m.threat)}</span>
      <span class="map-sub">${escapeHtml(m.subtitle)}</span>
      <b class="map-name">${escapeHtml(m.name)}</b>
      <span class="map-desc">${escapeHtml(m.desc)}</span>
      <span class="map-meta"><span>${escapeHtml(m.difficulty)}</span><span>Loot: ${escapeHtml(m.lootLabel)}</span></span>
      ${m.id === s.mapId ? '<span class="map-check">SELECTED</span>' : ''}
    </button>`).join('');
    const diffs = diffKeys.map(k => DIFFICULTIES[k]).filter(Boolean).map(d => `<button class="diff-card ${d.id === s.difficulty ? 'on' : ''}" data-act="diff" data-id="${d.id}">
      <b>${d.name.toUpperCase()}</b><span>${d.npcs} rivals · ${d.lives || 3} lives</span><small>${escapeHtml(d.desc)}</small>
      <em>${d.id === 'easy' ? 'BEGINNER' : d.id === 'normal' ? 'COMPETENT' : d.id === 'veteran' ? 'ELITE' : 'RANDOM POPULATION'}</em>
    </button>`).join('');
    const mixRow = ['easy', 'normal', 'veteran'].map(k => `<div class="stepper-row"><div class="stepper"><button data-act="mix-dec" data-id="${k}">−</button><b>${k.toUpperCase()} ${Math.round((s.mix[k] || 0) * 100)}%</b><button data-act="mix-inc" data-id="${k}">+</button></div><span class="stepper-note">${k === 'easy' ? 'Beginner survivors: slow, poor planning, frequent mistakes.' : k === 'normal' ? 'Competent survivors: about twice as efficient as Easy.' : 'Elite survivors: study your habits and build counters.'}</span></div>`).join('');
    return `<div class="menu-screen sub-screen setup-screen">
      ${this._subHead('MATCH SETUP', 'CHOOSE YOUR NIGHTMARE', 'home', `<span class="pt-pill">✥ ${this.profile.skills.points} SKILL POINTS</span>`)}
      <div class="setup-body">
        <section>
          <h3 class="sec-title">MAP <small>five buildings · different layouts, lighting, loot and AI routes</small></h3>
          <div class="map-grid">${maps}</div>
        </section>
        <section class="setup-two">
          <div class="setup-left">
            <h3 class="sec-title">DIFFICULTY</h3>
            <div class="diff-row">${diffs}</div>
            ${s.difficulty === 'mixed' ? `<h3 class="sec-title">DIFFICULTY MIX <small>adjust the share of Easy, Normal and Veteran survivors</small></h3>${mixRow}` : ''}
            <h3 class="sec-title">LIVES <small>you respawn in your room until your lives run out</small></h3>
            <button class="opt wide ${s.oneLife ? 'on' : ''}" data-act="onelife"><b>ONE LIFE MODE: ${s.oneLife ? 'ON' : 'OFF'}</b><small>${s.oneLife ? 'One life only. No respawns — like the old days.' : `You have ${this._lives()} ${this._lives() === 1 ? 'life' : 'lives'} on ${escapeHtml(diff.name)}. Easy gives 5 lives. Other modes give 3 lives. Turn ONE LIFE MODE on for 1 life.`}</small></button>
            <h3 class="sec-title">MAP CONFIGURATION <small>real layout, room-count, loot and hazard changes</small></h3>
            <div class="opt-row">${Object.values(MAP_SIZES).map(sz => `<button class="opt ${s.mapSize === sz.id ? 'on' : ''}" data-act="map-size" data-id="${sz.id}"><b>${sz.name.toUpperCase()} MAP</b><small>${escapeHtml(sz.desc)}</small></button>`).join('')}</div>
            <div class="opt-row">${Object.values(ROOM_SIZES).map(rz => `<button class="opt ${s.roomSize === rz.id ? 'on' : ''}" data-act="room-size" data-id="${rz.id}"><b>${rz.name.toUpperCase()} ROOMS</b><small>${escapeHtml(rz.desc)}</small></button>`).join('')}</div>
            <div class="opt-row three">
              <button class="opt ${s.resourceDensity !== 1 ? 'on' : ''}" data-act="res-density"><b>LOOT DENSITY: ${Math.round(s.resourceDensity * 100)}%</b><small>Container count and resource richness. Click to cycle 75% / 100% / 125%.</small></button>
              <button class="opt ${s.trapDensity !== 1 ? 'on' : ''}" data-act="trap-density"><b>HALLWAY HAZARDS: ${s.trapDensity === 0 ? 'NONE' : s.trapDensity === 1 ? 'STANDARD' : 'HEAVY'}</b><small>Extra hallway traps and barricades at match start. Click to cycle.</small></button>
              <div class="opt"><b>ROOM COUNT</b><small>${roomDef.name} rooms + ${sizeDef.name.toLowerCase()} map scale: about ${Math.round(12 * sizeDef.bayScale)}–${Math.round(26 * sizeDef.bayScale)} rooms before expansion.</small></div>
            </div>
            <h3 class="sec-title">SURVIVORS <small>rival NPC survivors · you are the +1</small></h3>
            <div class="stepper-row">
              <div class="stepper"><button data-act="npc-dec" ${s.npcCount <= 2 ? 'disabled' : ''}>−</button><b>${s.npcCount} RIVALS</b><button data-act="npc-inc" ${s.npcCount >= this._maxNpcs() ? 'disabled' : ''}>+</button></div>
              <span class="stepper-note">${s.npcCount + 1} survivors total (max ${this._maxNpcs()} rivals on ${sizeDef.name.toLowerCase()} maps).</span>
            </div>
            <h3 class="sec-title">MATCH PACE</h3>
            <div class="opt-row">
              <button class="opt ${s.speed === 'normal' ? 'on' : ''}" data-act="speed" data-v="normal"><b>STANDARD</b><small>New phase every 2 minutes (Survival → Escalation → Hunting → Final Survivors)</small></button>
              <button class="opt ${s.speed === 'rapid' ? 'on' : ''}" data-act="speed" data-v="rapid"><b>RAPID</b><small>Phases advance about every minute. Fast, bloody matches.</small></button>
            </div>
            <h3 class="sec-title">BLOOD HUNT <small>phase 4 pressure</small></h3>
            <button class="opt wide ${s.bloodHunt ? 'on' : ''}" data-act="bloodhunt"><b>BLOOD HUNT: ${s.bloodHunt ? 'ON' : 'OFF'}</b><small>${s.bloodHunt ? 'Final survivors are revealed to each other at intervals and pushed into risky encounters. No camping out the clock.' : 'Final survivors must find each other the hard way. Slower, quieter endgame.'}</small></button>
          </div>
          <aside class="setup-summary" style="--accent:${map.accent}">
            <div class="sum-map"><small>SELECTED MAP</small><b>${escapeHtml(map.name)}</b><span>${escapeHtml(map.subtitle)} · ${escapeHtml(diff.name)}</span></div>
            <div class="sum-line"><small>SURVIVORS</small><b>${s.npcCount + 1} (you + ${s.npcCount} rivals)</b></div>
            <div class="sum-line"><small>YOUR LIVES</small><b>${this._lives()} ${this._lives() === 1 ? 'life' : 'lives'}${s.oneLife ? ' · ONE LIFE MODE' : ''}</b></div>
            <div class="sum-line"><small>YOUR ROOM</small><b>Small flat · bed + supply crate · upgrade everything</b></div>
            <div class="sum-line"><small>LOOT FOCUS</small><b>${escapeHtml(map.lootLabel)} · ${Math.round(s.resourceDensity * 100)}% density</b></div>
            <div class="sum-line"><small>LAYOUT</small><b>${sizeDef.name} map · ${roomDef.name} rooms · hallway hazards ${s.trapDensity === 0 ? 'none' : s.trapDensity === 1 ? 'standard' : 'heavy'}</b></div>
            <div class="sum-line"><small>AI POPULATION</small><b>${s.difficulty === 'mixed' ? `${Math.round(s.mix.easy * 100)}% Easy · ${Math.round(s.mix.normal * 100)}% Normal · ${Math.round(s.mix.veteran * 100)}% Veteran` : `${(DIFFICULTIES[s.difficulty]?.aiTier || s.difficulty).toUpperCase()} brains`}</b></div>
            <div class="sum-rules"><b>HOW TO WIN</b><ul><li>${s.oneLife ? 'One life. No respawns.' : `You have ${this._lives()} lives. You respawn in your room.`}</li><li>Scavenge GASH, GOLD and ELECTRIC.</li><li>Build and upgrade your room and door.</li><li>Craft melee, firearms and ammo.</li><li>Raid rival rooms. Break their doors.</li><li>Be the last survivor alive.</li></ul></div>
            <div class="sum-phases">${PHASE_DEFS.map(p => `<span><b>P${p.id}</b> ${p.name}</span>`).join('')}</div>
            <button class="btn btn-primary btn-lg full" data-act="start">ENTER THE BUILDING</button>
            <small class="hint-p">Your choices save automatically. Difficulty, pace and Blood Hunt can also be changed from settings between matches.</small>
          </aside>
        </section>
      </div>
    </div>`;
  }

  // ---------- CHARACTER ----------
  _charHTML() {
    const c = this.char;
    return `<div class="menu-screen sub-screen char-screen">
      ${this._subHead('CHARACTER CREATOR', 'BUILD YOUR SURVIVOR', 'home', `<button class="btn btn-secondary btn-sm" data-act="char-random">🎲 RANDOMIZE</button>`)}
      <div class="char-layout">
        <aside class="char-preview-col">
          <div class="preview-frame"><canvas id="char-preview-canvas"></canvas><div class="pf-tag">LIVE PREVIEW</div><div class="preview-name"><small>OPERATIVE</small><b id="char-name-preview">${escapeHtml(c.name || 'Unnamed')}</b></div></div>
          <p class="hint-p">Your survivor appears in every match with this look. Rotate in real time above; body type, height, build, clothing, armor, pack, mask, helmet and scars all change the 3D model. Changes save instantly.</p>
        </aside>
        <section class="char-options">
          <div class="char-row name-row" data-row="name">
            <div class="char-label"><span>Survivor Name</span><small>shown in the kill feed</small></div>
            <div class="char-chips"><input class="name-input" type="text" maxlength="16" spellcheck="false" autocomplete="off" data-char-name value="${escapeHtml(c.name || '')}" placeholder="Rook"></div>
          </div>
          ${CHAR_ROWS.map(([label, field, opts]) => this._charRow(label, field, opts)).join('')}
        </section>
      </div>
    </div>`;
  }
  _charRow(label, field, opts) {
    const cur = String(this.char[field]);
    const chips = opts.map(o => `<button class="chip ${cur === String(o.id) ? 'on' : ''}" data-char-field="${field}" data-char-value="${escapeHtml(String(o.id))}">${o.c ? `<i class="sw" style="background:${o.c}"></i>` : ''}${escapeHtml(o.name)}</button>`).join('');
    return `<div class="char-row" data-row="${field}"><div class="char-label"><span>${label}</span></div><div class="char-chips">${chips}</div></div>`;
  }

  _setupPreview() {
    const canvas = this.root.querySelector('#char-preview-canvas'); if (!canvas) return;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (e) { canvas.parentElement.classList.add('no-gl'); return; }
    const wrap = canvas.parentElement;
    const w = Math.max(180, wrap.clientWidth || 320), h = Math.max(220, wrap.clientHeight || 420);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(33, w / h, 0.05, 30);
    cam.position.set(0.4, 1.42, 4.65); cam.lookAt(0, 1.02, 0);
    scene.add(new THREE.HemisphereLight(0xc4d3e2, 0x1c1612, 1.15));
    const key = new THREE.DirectionalLight(0xfff0dc, 2.7); key.position.set(1.9, 2.9, 2.6); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = -1.8; key.shadow.camera.right = 1.8; key.shadow.camera.top = 2.4; key.shadow.camera.bottom = -0.5; key.shadow.camera.near = 0.5; key.shadow.camera.far = 9; key.shadow.bias = -0.0015; key.shadow.normalBias = 0.02;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x7fa8c8, 1.35); fill.position.set(-2.3, 1.7, 1.4); scene.add(fill);
    const rim = new THREE.DirectionalLight(0xff6f5c, 2.6); rim.position.set(-1.3, 2.3, -2.5); scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0x5fd0c0, 1.1); rim2.position.set(1.6, 1.2, -2.2); scene.add(rim2);
    // floor disc + ring
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.55, 48), new THREE.MeshStandardMaterial({ color: 0x22272c, roughness: 0.78, metalness: 0.25 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.33, 64), new THREE.MeshBasicMaterial({ color: 0x76c9bb, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012; scene.add(ring);
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.82, 0.84, 64), new THREE.MeshBasicMaterial({ color: 0xb33a3a, transparent: true, opacity: 0.4, side: THREE.DoubleSide }));
    ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.012; scene.add(ring2);
    const ch = buildCharacter({ ...this.char });
    scene.add(ch.root);
    this.preview = { renderer, scene, cam, ch, t: 0.4, wrap };
    this._resizePreview = () => {
      const pv = this.preview; if (!pv) return;
      const w2 = Math.max(180, wrap.clientWidth || 320), h2 = Math.max(220, wrap.clientHeight || 420);
      pv.renderer.setSize(w2, h2, false); pv.cam.aspect = w2 / h2; pv.cam.updateProjectionMatrix();
    };
    window.addEventListener('resize', this._resizePreview);
  }

  _disposeGroup(root) {
    root.traverse(o => { if (o.isMesh) { o.geometry?.dispose?.(); const mats = Array.isArray(o.material) ? o.material : [o.material]; for (const m of mats) { if (!m) continue; for (const k of Object.keys(m)) { const v = m[k]; if (v && v.isTexture) v.dispose?.(); } m.dispose?.(); } } });
  }

  _rebuildPreviewChar() {
    const pv = this.preview; if (!pv) return;
    try { pv.scene.remove(pv.ch.root); this._disposeGroup(pv.ch.root); } catch (e) { /* ignore */ }
    try {
      pv.ch = buildCharacter({ ...this.char });
      pv.ch.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
      pv.scene.add(pv.ch.root);
    } catch (e) { /* ignore */ }
  }

  destroyPreview() {
    const pv = this.preview; if (!pv) return;
    if (this._resizePreview) { window.removeEventListener('resize', this._resizePreview); this._resizePreview = null; }
    try { cancelAnimationFrame(this._raf); } catch (e) { /* ignore */ }
    try { pv.scene.remove(pv.ch.root); this._disposeGroup(pv.ch.root); pv.scene.traverse(o => { if (o.isMesh) { o.geometry?.dispose?.(); o.material?.dispose?.(); } }); } catch (e) { /* ignore */ }
    try { pv.renderer.dispose(); pv.renderer.forceContextLoss?.(); } catch (e) { /* ignore */ }
    this.preview = null;
  }

  update(dt) {
    if (this.screen !== 'character' || !this.preview || !this.isActive()) return;
    const pv = this.preview; pv.t += dt;
    pv.ch.root.rotation.y = Math.PI + Math.sin(pv.t * 0.62) * 0.42;
    try {
      animateCharacter(pv.ch, Math.min(dt, 0.05), { speed: 0, moving: false, stance: 'stand', aiming: false, sprinting: false, resting: false, pitch: 0, hitT: 0, attackT: -1, reloading: false, dead: false });
    } catch (e) { /* ignore */ }
    try { pv.renderer.render(pv.scene, pv.cam); } catch (e) { /* ignore */ }
  }

  // ---------- SKILLS ----------
  _skillsHTML() {
    return `<div class="menu-screen sub-screen skills-screen">
      ${this._subHead('PROGRESSION', 'SKILL TREE', 'home', `<span class="pt-pill">✥ <b id="menu-skill-pts">${this.profile.skills.points}</b> SKILL POINTS</span>`)}
      <div class="skills-host" id="menu-skill-host"></div>
    </div>`;
  }

  // ---------- GUIDE ----------
  _guideHTML() {
    const furnRows = FURNITURE_ORDER.map(type => {
      const f = FURNITURE[type];
      return `<tr><td class="g-ico">${f.icon}</td><td><b>${f.name}</b><small>${f.desc}</small></td><td>${furnitureLevelText(type, 1)}<em>${furnitureLevelText(type, 3)}</em></td><td><b>${f.action}</b><small>${f.activeDesc || f.desc}</small></td><td class="g-cost">${fullCostText(f.cost)}${f.power > 0 ? `<em>needs ${f.power} power</em>` : ''}${f.research ? '<em>research required</em>' : ''}</td></tr>`;
    }).join('');
    const doorRows = DOOR_LEVELS.map((d, i) => `<tr><td><b>${i + 1}. ${d.name}</b></td><td>${d.hp} base HP${d.bulletproof ? ' · bulletproof' : ''}</td><td>${d.cost ? fullCostText(d.cost) : 'Starting door'}</td></tr>`).join('');
    const rarityRows = RARITY.slice(1).map(r => `<div class="g-rarity" style="--rc:${r.color}"><b>${r.tier} · ${r.name}</b><span>${r.slots} mod slot${r.slots === 1 ? '' : 's'} · ${Math.round((r.dura - 1) * 100)}% extra durability · ${Math.round((1 - r.spread) * 100)}% tighter spread · ${Math.round((1 - r.reload) * 100)}% faster reload${r.trait !== null ? ' · rolls a trait' : ''}</span></div>`).join('');
    const traitList = Object.values(TRAITS).map(t => `<li><b>${t.name}</b> — ${t.desc}</li>`).join('');
    const branchList = BRANCHES.map(b => `<div class="g-branch" style="--c:${b.color}"><span>${b.icon}</span><div><b>${b.name}</b><small>${b.desc}</small></div><em>${b.t1.name} → ${b.a[0].name} / ${b.b[0].name} → ${b.cap.name}</em></div>`).join('');
    return `<div class="menu-screen sub-screen guide-screen">
      ${this._subHead('FIELD GUIDE', 'HOW TO SURVIVE THE BUILDING', 'home', '<span class="pt-pill">LIVES · LAST SURVIVOR WINS</span>')}
      <div class="guide-body">
        <section class="g-card">
          <h3 class="sec-title">THE RULE</h3>
          <p>Every match starts with you and 2–8 NPC survivors, each locked in their own room with a bed and a little gear. You start with <b>5 lives on Easy, 3 lives on other modes, or 1 life in One Life mode</b>. When you die with lives left, you respawn in your room after 3 seconds of protection. Scavenge the building, fortify your room, craft weapons and eliminate the rest. When one survivor remains, the match ends. Death with no lives left lets you spectate the rest of the match.</p>
          <div class="g-phases">${PHASE_DEFS.map(p => `<div><b>PHASE ${p.id} · ${p.name.toUpperCase()}</b><small>${p.desc}</small></div>`).join('')}<div><b>PHASE 5 · LAST MAN STANDING</b><small>The final survivor wins.</small></div></div>
        </section>

        <section class="g-card">
          <h3 class="sec-title">CONTROLS</h3>
          <div class="g-controls">
            <div><b>DESKTOP</b><ul><li><kbd>W A S D</kbd> move · <kbd>Shift</kbd> sprint · <kbd>C</kbd> stand / crouch / prone · <kbd>Space</kbd> jump</li><li><kbd>Mouse</kbd> look · <kbd>LMB</kbd> fire or swing · <kbd>RMB</kbd> aim down sights</li><li><kbd>R</kbd> reload · <kbd>1–4</kbd> quick weapon slots · <kbd>Q</kbd>/<kbd>X</kbd> lean · <kbd>H</kbd> medkit · <kbd>F</kbd> flashlight</li><li><kbd>E</kbd> use furniture / search / open door / breach rival doors · <kbd>Tab</kbd>/<kbd>I</kbd> Pack · <kbd>B</kbd> Room panel · <kbd>K</kbd> Skill tree · <kbd>Esc</kbd> pause</li></ul></div>
            <div><b>TOUCH</b><ul><li>Left thumb zone: movement stick. Drag on the right side of the screen: look and aim.</li><li><b>FIRE</b> shoots; <b>AIM</b> holds aim; <b>RUN</b> sprints; <b>C</b> cycles stance; <b>⤒</b> jumps; <b>R</b> reloads; <b>USE</b> interacts.</li><li>PACK / ROOM / SKILLS / PAUSE buttons sit under the radar. The ✚ button on the resource bar uses a medkit.</li></ul></div>
          </div>
        </section>

        <section class="g-card">
          <h3 class="sec-title">THREE RESOURCES</h3>
          <div class="g-res"><div class="gash"><b>◆ GASH</b><small>Basic construction, furniture, repairs, melee crafting, doors. From eliminations, loot and survival.</small></div><div class="gold"><b>● GOLD</b><small>Advanced crafting, firearms, upgrades, mods, high-tier repairs. From valuable loot, high-tier rooms and raiding.</small></div><div class="elec"><b>⚡ ELECTRIC</b><small>Powered stations, traps, security, turrets, high-tier upgrades. From generators and electrical containers.</small></div></div>
        </section>

        <section class="g-card">
          <h3 class="sec-title">YOUR ROOM — 12 INTERACTIVE FURNITURE TYPES <small>each has 3 upgrade levels · each gives passive buffs</small></h3>
          <p class="hint-p">Press <kbd>B</kbd> or PACK → ROOM panel anywhere, or walk up to a piece and press <kbd>E</kbd>. Place, rotate, move, upgrade and dismantle furniture from the ROOM tab. Each slot holds one piece; start with a bed and one empty room. The door can be upgraded six tiers (levels 1–6).</p>
          <div class="g-table-wrap"><table class="g-table"><thead><tr><th></th><th>Furniture</th><th>Passive buff · Lv1 → Lv3</th><th>Active interaction (E)</th><th>Build cost</th></tr></thead><tbody>${furnRows}</tbody></table></div>
        </section>

        <section class="g-card">
          <h3 class="sec-title">DOOR UPGRADES & DEFENSES INSIDE</h3>
          <div class="g-two">
            <div><h4>ROOM DOOR</h4><table class="g-table small"><tbody>${doorRows}</tbody></table><p class="hint-p">Door HP also gains +HP from Steel Barricades and +% from Engineering/Guardian skills. Enemies must break the door before they can enter your room. When a rival is breaching your door, a warning fires and the raider is marked on your radar when close. Upgrading a broken door replaces it.</p></div>
            <div><h4>POWER & DEFENSE RULES</h4><ul class="g-list"><li><b>Generator</b> adds power capacity and, while on, adds ELECTRIC and SCRAP to you every second. Press E to switch it on or off. If it is sabotaged, repair it at the generator.</li><li><b>Power priority:</b> Sentry Turret (2) → Security Console (1) → Medical Station (1). If capacity is short, lower-priority devices go dark.</li><li><b>Sentry Turret</b> auto-fires at any hostile who gets inside your room — even while you are away. Toggle it on/off with E.</li><li><b>Bear Trap</b> snaps on the first hostile inside your room: heavy damage and a slow, then resets. Toggle with E.</li><li><b>Security Console</b> reveals all survivors on your radar for a scan, and sounds an alarm when an intruder enters its sensor range.</li><li><b>Steel Barricade</b> adds door HP, reduces damage taken inside the room, and repairs the door on a cooldown.</li><li><b>Medical Station</b> treats wounds on a cooldown and raises all healing you receive; it also crafts medkits.</li><li><b>Melee Workstation / Firearms Armory</b> unlock crafting tiers, reinforcement, repair, ammo and weapon mods. The Armory also has an Armour Station to armour yourself and your guards.</li><li><b>Recruitment Desk</b> hires workers and guards. Workers walk to an open bench or the Research Lab and build or collect for you. Guards stand in the hallway near your door and shoot enemies.</li></ul></div>
          </div>
        </section>

        <section class="g-card">
          <h3 class="sec-title">WEAPONS & RARITY</h3>
          <p>Weapons have real differences: damage, fire rate, magazine, reload, spread, range, noise, weight, durability, attachments and handling. Rarity never just multiplies damage — it improves handling and utility:</p>
          <div class="g-rarity-grid">${rarityRows}</div>
          <h4>TRAITS (Epic, Legendary and Mythic rolls)</h4><ul class="g-traits">${traitList}</ul>
          <p class="hint-p">Durability drops as you fight. Under 25% a weapon is WORN (+25% spread, +12% reload); at 0 it is BROKEN and cannot fire until repaired at the right station. Reinforce weapons up to +3 for damage, accuracy and reload. Attachments need free mod slots (Rare +1, Epic/Legendary +2, Mythic +3, plus skills and the bolt-action bonus).</p>
        </section>

        <section class="g-card">
          <h3 class="sec-title">STEALTH, NOISE & RAIDING</h3>
          <div class="g-two"><div><h4>STAYING HIDDEN</h4><ul class="g-list"><li>Standing still is silent. Walking makes a quiet step; sprinting, fighting and breaching are loud. Crouching and going prone cuts speed and noise, and shrinks how far enemies can see you.</li><li>The eye meter shows how close you are to being noticed; the speaker meter shows how far your current noise carries. If it fills red, expect company.</li><li>Gunshots carry for tens of metres and pull NPCs to investigate. Suppressors, knives and stealth skills are the quiet route.</li><li>Hide bodies with E after looting them. NPCs investigate missing allies.</li></ul></div>
          <div><h4>HUNTING & RAIDING</h4><ul class="g-list"><li>Use the radar: red dots are revealed survivors; yellow rings are noises from others; yellow squares are unopened containers in rooms you have visited.</li><li>At a rival door, hold E or shoot the door to breach it. Owners hear the hits and will come to defend or ambush.</li><li>Rival rooms contain their containers, stockpile and upgraded stations. If the owner is alive, check corners: they know the layout.</li><li>Eliminations award skill points and let you loot the body. Respec costs 50 GOLD during a match.</li></ul></div></div>
        </section>

        <section class="g-card">
          <h3 class="sec-title">SKILL TREE — TWELVE BRANCHES <small>core branches fork into mini branches that open ascendant branches</small></h3>
          <div class="g-branches">${branchList}</div>
          <p class="hint-p">You start with 2 skill points. Earn more by eliminating rivals, building, upgrading, crafting, raiding and surviving phases. Each of the eight core branches splits into A and B specialisations. Each specialisation ends in a mini branch node. Unlock a mini branch to open one of four ascendant branches on the outer ring: Revenant (Survival + Stealth), Warlord (Combat + Engineering), Phantom (Armory + Tactical) and Marauder (Raider + Guardian). Capstones need either specialisation of their branch. Builds are saved in your profile.</p>
        </section>
      </div>
    </div>`;
  }

  // ---------- UPDATE TO LATEST VERSION ----------
  _updateLabel() {
    const st = this._update ? this._update.state : 'idle';
    if (st === 'checking') return 'CHECKING FOR UPDATES…';
    if (st === 'found') return 'UPDATING…';
    if (st === 'latest') return 'CHECK AGAIN';
    return 'UPDATE TO LATEST VERSION';
  }
  _updateNote() {
    const u = this._update || { state: 'idle' };
    if (u.state === 'checking') return 'Checking the server for a newer build…';
    if (u.state === 'found') return `New version found (${escapeHtml(u.remote)}). Reloading the game now…`;
    if (u.state === 'latest') return `You are on the latest version (${escapeHtml(APP_VERSION)}).`;
    if (u.state === 'error') return 'Could not check for updates. Check your connection and try again.';
    return 'Checks the server for a newer build and reloads the game. Your saved progress stays on this device.';
  }
  async _checkForUpdate() {
    if (this._update && (this._update.state === 'checking' || this._update.state === 'found')) return;
    const keepScroll = () => { const st = this.root.scrollTop; this.render(); this.root.scrollTop = st; };
    this._update = { state: 'checking', remote: '' }; keepScroll();
    let remote = '';
    try {
      const dir = location.href.split('#')[0].split('?')[0].replace(/[^/]*$/, '');
      const res = await fetch(`${dir}version.json?ts=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('http ' + res.status);
      const data = await res.json();
      remote = String((data && data.version) || '').trim();
      if (!remote) throw new Error('missing version');
    } catch (e) {
      this._update = { state: 'error', remote: '' }; keepScroll(); return;
    }
    if (remote !== APP_VERSION) {
      this._update = { state: 'found', remote }; keepScroll();
      await new Promise((r) => setTimeout(r, 900));
      try { if (typeof caches !== 'undefined') { const keys = await caches.keys(); await Promise.all(keys.map((k) => caches.delete(k))); } } catch (e) { /* ignore */ }
      try {
        const target = new URL(location.href.split('#')[0].split('?')[0]);
        target.searchParams.set('v', remote);
        location.replace(target.href);
      } catch (e) { location.reload(); }
      return;
    }
    this._update = { state: 'latest', remote }; keepScroll();
  }

  // ---------- SETTINGS ----------
  _settingsHTML() {
    const s = this.profile.settings;
    const qbtn = (id, name, desc) => `<button class="opt ${s.quality === id ? 'on' : ''}" data-set="quality" data-val="${id}"><b>${name}</b><small>${desc}</small></button>`;
    const tbtn = (id, name, desc) => `<button class="opt ${(s.touch || 'auto') === id ? 'on' : ''}" data-set="touch" data-val="${id}"><b>${name}</b><small>${desc}</small></button>`;
    return `<div class="menu-screen sub-screen settings-screen">
      ${this._subHead('SETTINGS', 'OPTIONS & ACCESSIBILITY', 'home', `<span class="pt-pill">PROFILE SAVED LOCALLY</span>`)}
      <div class="settings-body">
        <section class="g-card update-card">
          <h3 class="sec-title">GAME VERSION <small>installed build: <b class="ver-code">${escapeHtml(APP_VERSION)}</b></small></h3>
          <div class="setting-row update-row">
            <div><b>Update game</b><small data-update-note>${this._updateNote()}</small></div>
            <button class="btn btn-primary" data-act="update" ${(this._update && (this._update.state === 'checking' || this._update.state === 'found')) ? 'disabled' : ''}>${this._updateLabel()}</button>
          </div>
          <small class="hint-p">Page load (all models ready): <b>${this._loadText(this.app.perf?.bootMs)}</b> · Last match build: <b>${this.app.perf?.matchMs ? `${Math.round(this.app.perf.matchMs)} ms` : '—'}</b></small>
        </section>
        <section class="g-card">
          <h3 class="sec-title">GRAPHICS QUALITY <small>applies to your next match</small></h3>
          <div class="opt-row three">${qbtn('battery', 'BATTERY', 'Minimum GPU load: 75% resolution, no shadows. Best for long sessions on phones.')}${qbtn('performance', 'PERFORMANCE', 'Fast and flat: 1× resolution, no shadows. Targets 60 FPS on weak devices.')}${qbtn('low', 'LOW', 'Low resolution, no shadows, fewer lights.')}${qbtn('medium', 'MEDIUM', 'Balanced. 1.35× pixel ratio, shadows off.')}${qbtn('high', 'HIGH', 'Cinematic shadows, flashlight shadows and sharp resolution.')}${qbtn('enhanced', 'ENHANCED', 'Maximum visual quality: full shadows and highest pixel ratio for capable devices.')}</div>
          <small class="hint-p">Presets scale pixel ratio, shadow maps and dynamic light cost. Performance and Battery modes are designed for Android phones.</small>
        </section>
        <section class="g-card">
          <h3 class="sec-title">SCREEN ORIENTATION <small>Android: lock inside fullscreen</small></h3>
          <div class="opt-row three">
            <button class="opt ${!s.orientation || s.orientation === 'auto' ? 'on' : ''}" data-set="orientation" data-val="auto"><b>AUTO</b><small>Follow the phone rotation.</small></button>
            <button class="opt ${s.orientation === 'portrait' ? 'on' : ''}" data-set="orientation" data-val="portrait"><b>PORTRAIT</b><small>Lock the game upright. Turns on fullscreen on Android Chrome.</small></button>
            <button class="opt ${s.orientation === 'landscape' ? 'on' : ''}" data-set="orientation" data-val="landscape"><b>LANDSCAPE</b><small>Lock the game sideways. Turns on fullscreen on Android Chrome.</small></button>
          </div>
          <small class="hint-p">The lock needs fullscreen on Android Chrome. If the browser cannot lock, the game follows the phone rotation.</small>
        </section>
        <section class="g-card">
          <h3 class="sec-title">CONTROLS</h3>
          <div class="setting-row"><div><b>Mouse sensitivity</b><small>Mouse look in matches (desktop)</small></div><div class="range-wrap"><input type="range" data-range="sensitivity" min="0.0008" max="0.0045" step="0.0001" value="${s.sensitivity || 0.0023}"><output data-range-out="sensitivity">${(s.sensitivity || 0.0023).toFixed(4)}</output></div></div>
          <h3 class="sec-title">TOUCH CONTROLS</h3>
          <div class="opt-row three">${tbtn('auto', 'AUTO', 'Show touch controls on phones and tablets.')}${tbtn('on', 'ALWAYS ON', 'Force the twin-stick touch overlay, even on desktop.')}${tbtn('off', 'OFF', 'Hide touch controls and use mouse and keyboard.')}</div>
          <div class="setting-row"><div><b>Touch look sensitivity</b><small>Drag speed on the right side of the screen</small></div><div class="range-wrap"><input type="range" data-range="touchSens" min="0.5" max="2" step="0.1" value="${s.touchSens || 1}"><output data-range-out="touchSens">${(s.touchSens || 1).toFixed(1)}×</output></div></div>
        </section>
        <section class="g-card">
          <h3 class="sec-title">AUDIO & DISPLAY</h3>
          <div class="opt-row three">
            <button class="opt ${!s.muted ? 'on' : ''}" data-act="sound"><b>SOUND: ${s.muted ? 'MUTED' : 'ON'}</b><small>Procedural gunshots, footsteps, doors, alarms and ambient dread. Click to ${s.muted ? 'unmute' : 'mute'}.</small></button>
            <button class="opt ${s.showPerf !== false ? 'on' : ''}" data-act="perf"><b>FPS + LOAD COUNTER: ${s.showPerf !== false ? 'ON' : 'OFF'}</b><small>Shows live FPS and page load time at the top of the match screen, and load time on the home screen.</small></button>
            <button class="opt" data-act="fullscreen"><b>FULLSCREEN</b><small>Toggle browser fullscreen for a cleaner view. Recommended on Android.</small></button>
          </div>
        </section>
        <section class="g-card danger-zone">
          <h3 class="sec-title">SAVE DATA</h3>
          <p class="hint-p">Your appearance, skill tree, settings and lifetime statistics live in this browser only. Progress saves automatically after every change and every match. Current profile: level points <b>${this.profile.skills.points}</b> · unlocked nodes <b>${this.profile.skills.unlocked.length}</b> · matches <b>${this.profile.stats.matches}</b>.</p>
          <button class="btn ${this._confirmReset ? 'btn-danger' : 'btn-ghost'}" data-act="reset">${this._confirmReset ? 'CLICK AGAIN TO ERASE ALL PROGRESS' : 'RESET ALL PROGRESS'}</button>
          ${this._confirmReset ? '<small class="hint-p">This deletes appearance, skills, settings and statistics. It cannot be undone.</small>' : ''}
        </section>
      </div>
    </div>`;
  }
}
