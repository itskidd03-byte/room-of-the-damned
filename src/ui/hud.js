import { FURNITURE, FURNITURE_ORDER, DOOR_LEVELS, MAX_FURNITURE, BUILD_CATEGORIES, furnitureStats, furnitureTierName, furnitureLevelText, furnitureProdStats } from '../data/furniture.js';
import { getWallTier, getDoorTier, nextWallTier, nextDoorTier, WALL_SIDES, WALL_SIDE_NAMES, FURNITURE_PROD, BENCH_TYPES, BENCH_RECIPES, RESEARCH_NODES, RESEARCH_BY_ID, MATERIAL_INFO, MATERIAL_KEYS, costToText as fullCostText, matText, outputText, prodKeyName, researchUnlocked, canAffordFull, discountCostFull, autoCollects, HALL_BARRICADES, HALL_TRAPS, HALL_BARRICADE_KEYS, HALL_TRAP_KEYS, FIRING_PORTS } from '../data/fortification.js';
import { WEAPONS, WEAPON_LIST, getWeaponStats, RARITY, ATTACHMENTS, AMMO, CATEGORY_NAMES, TRAITS } from '../data/weapons.js';
import { SKILL_NODES } from '../data/skills.js';
import { PHASE_DEFS, DIFFICULTIES } from '../data/maps.js';
import { fmtTime, escapeHtml, costText, canAfford, clamp, discountCost } from '../systems/util.js';
import { containerName } from '../game/loot.js';
import { sound } from '../systems/audio.js';
import { mountSkillTree } from './skilltree.js';
import { IDLE_STAGES, IDLE_STAGES_BY_ID, IDLE_MAX_TIER, CURRENCY_KEYS as IDLE_CURRENCY_KEYS, CURRENCY_SYMBOL, CURRENCY_NAME, idleStageCost, idleTierCost, idleTierMult, idleStageOpen, stageOutput } from '../data/idle.js';

const AMMO_TIER = { '9mm': 1, '.357': 1, '.45': 1, '12g': 1, '5.56': 2, '7.62': 2, '.308': 3, '.50': 3, '40mm': 3, rocket: 99 };
const UPG = (lvl) => ({ gash: 18 + lvl * 16, gold: 8 + lvl * 8, electric: 2 + lvl * 3 });
const SLOT_NAMES = ['TOP LEFT', 'TOP MIDDLE', 'TOP RIGHT', 'BACK LEFT', 'BACK MIDDLE', 'BACK RIGHT'];

export class HUD {
  constructor(game, profile, app) {
    this.game = game; this.profile = profile; this.app = app;
    this.modal = null; this.modalData = null;
    this._cache = {}; this._feedKey = ''; this._qKey = ''; this._timers = {};
    this._lastRoom = -1; this._fps = 60;
    this.hudEl = document.getElementById('hud');
    this.modalRoot = document.getElementById('modal-root');
    this.toastRoot = document.getElementById('toast-root');
    this.visible = false;
    this._build();
    this._bind();
  }

  el(id) { if (!(id in this._cache)) this._cache[id] = document.getElementById(id); return this._cache[id]; }
  txt(id, v) { const e = this.el(id); if (e && e._v !== v) { e._v = v; e.textContent = v; } }
  html(id, v) { const e = this.el(id); if (e && e._v !== v) { e._v = v; e.innerHTML = v; } }
  cls(id, name, on) { const e = this.el(id); if (e) e.classList.toggle(name, !!on); }
  width(id, pct) { const e = this.el(id); if (e) { const v = clamp(pct, 0, 100).toFixed(1) + '%'; if (e._w !== v) { e._w = v; e.style.width = v; } } }

  // ============================================================ DOM SHELL
  _build() {
    this.hudEl.innerHTML = `
    <div id="damage-vignette"></div>
    <div id="hud-dmg" class="hidden"></div>
    <div id="hud-top-left" class="hud-panel">
      <div class="hud-id"><span class="hud-dot"></span><span id="hud-name">SURVIVOR</span><span id="hud-room-tag">YOUR ROOM</span></div>
      <div class="bar-row"><span class="bar-ico hp">✚</span><div class="bar hp"><i id="hud-hp-fill"></i></div><span id="hud-hp-text" class="bar-num">100</span></div>
      <div class="bar-row"><span class="bar-ico armor">⛨</span><div class="bar armor"><i id="hud-armor-fill"></i></div><span id="hud-armor-text" class="bar-num">0</span></div>
      <div class="bar-row"><span class="bar-ico st">⚡</span><div class="bar stamina"><i id="hud-stamina-fill"></i></div><span id="hud-stamina-text" class="bar-num">100</span></div>
      <div class="hud-tags"><span id="hud-stance">STANDING</span><span id="hud-injury" class="hidden">LIMPING</span><span id="hud-weight">0 / 26 kg</span><span id="hud-fed" class="hidden">WELL FED</span><span id="hud-lives">♥ 3 LIVES</span></div>
    </div>
    <div id="stealth-panel" class="hud-panel">
      <div class="meter"><span class="m-ico">👁</span><div class="bar eye"><i id="hud-eye-fill"></i></div><span id="hud-eye-text">HIDDEN</span></div>
      <div class="meter"><span class="m-ico">🔊</span><div class="bar noise"><i id="hud-noise-fill"></i></div><span id="hud-noise-text">SILENT</span></div>
    </div>
    <div id="hud-top-center">
      <div class="center-pills"><div id="phase-pill"><span id="phase-name">PHASE 1 · SURVIVAL</span><span class="pill-sep">•</span><span id="phase-timer">0:00</span></div>
      <div id="alive-pill"><span class="alive-dot"></span><span id="alive-count">6 ALIVE</span></div><span id="hud-fps" class="hidden">60 FPS</span></div>
      <div id="banner" class="hidden"><b id="banner-title"></b><small id="banner-sub"></small></div>
      <div id="dmg-indicator" class="hidden"></div>
    </div>
    <div id="hud-top-right">
      <div id="minimap-wrap" class="hud-panel"><canvas id="minimap" width="184" height="136"></canvas><div class="mm-label" id="mm-label">RADAR</div></div>
      <div id="hud-actions">
        <button class="hud-btn" data-hud="inventory" title="Pack (Tab / I)"><span>🎒</span><small>PACK</small></button>
        <button class="hud-btn" data-hud="room" title="Room (B)"><span>▦</span><small>ROOM</small></button>
        <button class="hud-btn" data-hud="skills" title="Skills (K)"><span>✥</span><small>SKILLS</small></button>
        <button class="hud-btn" data-hud="pause" title="Pause (Esc)"><span>⏸</span><small>PAUSE</small></button>
      </div>
      <div id="kill-feed"></div>
    </div>
    <div id="hud-bottom-left">
      <div id="weapon-card" class="hud-panel">
        <div class="wc-top"><span id="wc-rarity">COMMON</span><span id="wc-ammo-type">MELEE</span></div>
        <div id="wc-name">Lead Pipe</div>
        <div id="wc-sub"></div>
        <div class="wc-bottom"><span id="wc-ammo">—</span><span id="wc-reserve">—</span></div>
        <div class="bar thin dura"><i id="wc-dura-fill"></i></div>
        <div class="wc-slots" id="wc-slots"></div>
      </div>
    </div>
    <div id="hud-bottom-right">
      <div id="resource-bar" class="hud-panel">
        <div class="res gash"><b>◆</b><span id="res-gash">0</span><small>GASH</small></div>
        <div class="res gold"><b>●</b><span id="res-gold">0</span><small>GOLD</small></div>
        <div class="res elec"><b>⚡</b><span id="res-electric">0</span><small>ELECTRIC</small></div>
        <div class="res cash"><b>$</b><span id="res-cash">0</span><small>CASH</small></div>
        <button id="btn-medkit" title="Use medkit (H)">✚ <span id="medkit-count">1</span></button>
      </div>
    </div>
    <div id="crosshair"><i></i></div>
    <div id="hitmarker"></div>
    <div id="interact-prompt" class="hidden"><span class="key" id="interact-key">E</span><div class="ip-text"><b id="interact-label"></b><small id="interact-sub"></small></div></div>
    <div id="search-progress" class="hidden"><div class="bar thin"><i id="search-fill"></i></div><span id="search-label">Searching…</span></div>
    <div id="resting-indicator" class="hidden">RESTING</div>
    <div id="downed-overlay" class="hidden"><b>DOWNED — CRAWL TO COVER OR RECOVER</b><span id="downed-timer">BLEED OUT 0:20</span><button class="btn btn-primary btn-sm" id="downed-heal" data-action="downed-heal">USE MEDKIT (H)</button><small>WASD / stick to crawl · aim with the camera · enemies can execute you</small></div>
    <div id="placement-bar" class="hidden">
      <div class="pl-head"><b id="pl-title">PLACE FURNITURE</b><span id="pl-status" class="pl-ok">VALID</span></div>
      <div class="pl-row">
        <button class="btn btn-ghost btn-sm" data-place="rotl">⟲ 15°</button>
        <button class="btn btn-ghost btn-sm" data-place="rotr">⟳ 15°</button>
        <button class="btn btn-ghost btn-sm" data-place="rotl45">⟲ 45°</button>
        <button class="btn btn-ghost btn-sm" data-place="rotr45">⟳ 45°</button>
        <button class="btn btn-ghost btn-sm" id="pl-snap" data-place="snap">SNAP: 25 cm</button>
        <button class="btn btn-ghost btn-sm" data-place="cancel">CANCEL</button>
        <button class="btn btn-primary btn-sm" data-place="confirm">CONFIRM (ENTER)</button>
      </div>
      <div class="pl-help">Aim at the floor to move the preview · Q / E rotate 15° · R rotate 45° · G grid / fine · Enter confirm · Esc cancel</div>
    </div>
    <div id="spectator-bar" class="hidden"><span class="spec-tag">SPECTATING</span><b id="spec-name">—</b><span id="spec-info" class="spec-info"></span><button class="btn btn-ghost btn-sm" data-action="spec-next">NEXT ▸</button><button class="btn btn-ghost btn-sm" data-action="spec-speed" id="spec-speed">1×</button><button class="btn btn-ghost btn-sm" data-action="spec-leave">LEAVE</button></div>
    <div id="click-hint" class="hidden">Click the scene to capture the mouse · Esc releases it</div>
    <div id="lock-hint" class="hidden">🔒 LOCKED — click to resume control</div>
    `;
  }

  _bind() {
    // HUD shortcut buttons
    this.hudEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hud]');
      if (b) { const n = b.dataset.hud; if (this.game.state === 'playing') this.openModal(n); else if (n === 'pause' && this.game.state === 'spectating') this.openModal('pause'); return; }
      const pb = e.target.closest('[data-place]');
      if (pb) {
        const g = this.game, k = pb.dataset.place;
        if (k === 'rotl') g.rotatePlacement(-Math.PI / 12); else if (k === 'rotr') g.rotatePlacement(Math.PI / 12);
        else if (k === 'rotl45') g.rotatePlacement(-Math.PI / 4); else if (k === 'rotr45') g.rotatePlacement(Math.PI / 4);
        else if (k === 'snap') g.togglePlacementSnap(); else if (k === 'confirm') g.confirmPlacement(); else if (k === 'cancel') g.cancelPlacement();
        return;
      }
      const sp = e.target.closest('[data-action]');
      if (sp) this._action(sp.dataset.action, sp.dataset, sp);
    });
    this.el('btn-medkit')?.addEventListener('click', () => { if (this.game.state === 'playing' && !this.modal) this.game.input.medPressed = true; });
    this.modalRoot.addEventListener('click', (e) => {
      if (e.target.dataset && e.target.dataset.backdropClose) { if (['pause', 'inventory', 'room', 'skills'].includes(this.modal?.name)) this.closeModal(); return; }
      const el = e.target.closest('[data-action]'); if (!el || el.disabled) return;
      this._action(el.dataset.action, el.dataset, el);
    });
    this.modalRoot.addEventListener('contextmenu', e => e.preventDefault());
    this._bindTouch();
    window.addEventListener('resize', () => { this._cache = {}; });
  }

  _bindTouch() {
    const g = this.game;
    const joy = this.el('joy-zone'), base = this.el('joy-base'), knob = this.el('joy-knob');
    if (joy && base && knob) {
      let joyId = null;
      const setJoy = (e) => {
        const r = base.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
        const len = Math.hypot(dx, dy); if (len > 1) { dx /= len; dy /= len; }
        g.input.moveX = dx; g.input.moveZ = -dy;
        knob.style.transform = `translate(${(dx * 34).toFixed(1)}px, ${(dy * 34).toFixed(1)}px)`;
      };
      joy.addEventListener('pointerdown', (e) => { if (this.modal || g.state !== 'playing') return; e.preventDefault(); joyId = e.pointerId; try { joy.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } setJoy(e); });
      joy.addEventListener('pointermove', (e) => { if (e.pointerId !== joyId) return; e.preventDefault(); setJoy(e); });
      const endJoy = (e) => { if (e.pointerId !== joyId) return; joyId = null; g.input.moveX = 0; g.input.moveZ = 0; knob.style.transform = 'translate(0px, 0px)'; };
      joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
    }
    const look = this.el('look-zone');
    if (look) {
      let lid = null, lx = 0, ly = 0;
      look.addEventListener('pointerdown', (e) => { if (this.modal || g.state !== 'playing') return; e.preventDefault(); lid = e.pointerId; lx = e.clientX; ly = e.clientY; try { look.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } });
      look.addEventListener('pointermove', (e) => {
        if (e.pointerId !== lid) return; e.preventDefault();
        const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
        const p = g.player; if (p && p.alive) { const s = 0.0044 * (this.profile.settings.touchSens || 1); p.yaw -= dx * s; p.pitch = clamp(p.pitch - dy * s * 0.82, -0.85, 0.85); }
      });
      const endLook = (e) => { if (e.pointerId === lid) lid = null; };
      look.addEventListener('pointerup', endLook); look.addEventListener('pointercancel', endLook);
    }
    document.querySelectorAll('[data-touch]').forEach(btn => {
      const k = btn.dataset.touch;
      const down = (e) => {
        e.preventDefault(); e.stopPropagation(); if (this.modal || g.state !== 'playing') return;
        btn.classList.add('down'); const inp = g.input;
        if (k === 'fire') { inp.fireHeld = true; inp.firePressed = true; }
        else if (k === 'aim') { inp.aimHeld = !inp.aimHeld; btn.classList.toggle('on', inp.aimHeld); btn.setAttribute('aria-pressed', inp.aimHeld ? 'true' : 'false'); }
        else if (k === 'sprint') inp.sprintHeld = true;
        else if (k === 'crouch') inp.stancePressed = true;
        else if (k === 'reload') inp.reloadPressed = true;
        else if (k === 'interact') inp.interactPressed = true;
        else if (k === 'jump') inp.jumpPressed = true;
        else if (k === 'peekleft') inp.leanLeft = true;
        else if (k === 'peekright') inp.leanRight = true;
        else if (k === 'swap') { const p = g.player; if (p && p.alive && !p.downed) { const n = p.weapons.length; for (let i = 1; i <= n; i++) { const idx = (p.activeSlot + i) % n; if (p.weapons[idx]) { p.switchSlot(idx, true); break; } } } }
        else if (k === 'build') { if (g.playerRoom && !g.placement) this.openModal('room'); }
      };
      const up = (e) => {
        btn.classList.remove('down'); const inp = g.input;
        if (k === 'fire') inp.fireHeld = false; else if (k === 'sprint') inp.sprintHeld = false;
        else if (k === 'peekleft') inp.leanLeft = false; else if (k === 'peekright') inp.leanRight = false;
      };
      btn.addEventListener('pointerdown', down); btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up); btn.addEventListener('pointerleave', up);
      btn.addEventListener('contextmenu', e => e.preventDefault());
    });
  }

  // ============================================================ HUD VISIBILITY / FEEDBACK
  show(on) { this.visible = on; this.hudEl.classList.toggle('hidden', !on); if (!on) { this.modalRoot.innerHTML = ''; this.modalRoot.classList.remove('open'); } }
  onMatchStart() {
    this.modal = null; this.modalData = null; this.modalRoot.innerHTML = ''; this.modalRoot.classList.remove('open');
    this._feedKey = ''; this._qKey = ''; this._lastRoom = -1; this.toastRoot.innerHTML = '';
    this.el('spectator-bar')?.classList.add('hidden'); this.el('damage-vignette')?.classList.remove('on');
    this.el('click-hint')?.classList.add('hidden'); this.el('lock-hint')?.classList.add('hidden');
    this.show(true);
    const p = this.game.player; if (p) this.txt('hud-name', p.name.toUpperCase());
    if (!this.profile.seenGuide) { this.profile.seenGuide = true; }
  }
  onMatchEnd() { this.show(false); }
  isModalOpen() { return !!this.modal; }
  forceCloseModal() { this.modal = null; this.modalData = null; this.modalRoot.innerHTML = ''; this.modalRoot.classList.remove('open'); }
  closeModal(silent = false) {
    if (!this.modal) return;
    this.modal = null; this.modalData = null; this.modalRoot.innerHTML = ''; this.modalRoot.classList.remove('open');
    if (!silent) { this.app.onModalChange?.(false); this.app.afterModalClose?.(); }
  }
  handleEscape() {
    if (!this.modal) return false;
    if (this.modal.name === 'death' || this.modal.name === 'end') return true;
    this.closeModal(); sound.play('ui'); return true;
  }
  toast(text, type = 'info', ms = 2600) {
    if (!this.toastRoot) return;
    const d = document.createElement('div'); d.className = `toast ${type}`; d.textContent = text;
    this.toastRoot.appendChild(d);
    while (this.toastRoot.children.length > 5) this.toastRoot.removeChild(this.toastRoot.firstChild);
    setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 300); }, ms);
  }
  hitMarker(headshot, kill) {
    const e = this.el('hitmarker'); if (!e) return;
    e.className = ''; void e.offsetWidth;
    e.className = 'show' + (headshot ? ' head' : '') + (kill ? ' kill' : '');
    clearTimeout(this._timers.hit); this._timers.hit = setTimeout(() => { e.className = ''; }, kill ? 320 : 150);
  }
  flashDamage(dmg, source) {
    const v = this.el('damage-vignette'); if (v) { v.classList.remove('on'); void v.offsetWidth; v.classList.add('on'); }
    const d = this.el('hud-dmg'); if (d) { d.textContent = `−${Math.max(1, Math.round(dmg))}` + (source ? `  ${typeof source === 'string' ? source.toUpperCase() : (source.name || '').toUpperCase()}` : ''); d.classList.remove('hidden'); d.classList.remove('pop'); void d.offsetWidth; d.classList.add('pop'); clearTimeout(this._timers.dmg); this._timers.dmg = setTimeout(() => d.classList.add('hidden'), 1100); }
    const ind = this.el('dmg-indicator'); if (ind) { ind.textContent = 'YOU ARE HIT'; ind.classList.remove('hidden'); clearTimeout(this._timers.dmgInd); this._timers.dmgInd = setTimeout(() => ind.classList.add('hidden'), 900); }
  }
  resourceFlash() { const e = this.el('resource-bar'); if (!e) return; e.classList.remove('pulse'); void e.offsetWidth; e.classList.add('pulse'); }
  roomBanner(name, sub) {
    const b = this.el('banner'); if (!b) return;
    this.txt('banner-title', name || ''); this.txt('banner-sub', sub || '');
    b.classList.remove('hidden'); b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
    clearTimeout(this._timers.banner); this._timers.banner = setTimeout(() => { b.classList.remove('show'); b.classList.add('hidden'); }, 2800);
  }
  onSpectate(on) {
    this.el('spectator-bar')?.classList.toggle('hidden', !on);
    if (on) { this.el('interact-prompt')?.classList.add('hidden'); }
  }
  setClickHint(on) { this.el('click-hint')?.classList.toggle('hidden', !on); }
  setLockHint(on) { this.el('lock-hint')?.classList.toggle('hidden', !on); }

  // ============================================================ ACTIONS
  _action(action, d, el) {
    const g = this.game, p = g.player, app = this.app;
    const run = (res) => { if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); };
    switch (action) {
      case 'close-modal': this.closeModal(); break;
      case 'resume': this.closeModal(); break;
      case 'pause-quit': g.saveRunNow?.(); this.forceCloseModal(); app.quitToMenu('home'); break;
      case 'room-tab': if (this.modalData) { this.modalData.tab = d.tab; this.modalData.moveItem = null; this.refreshModal(); } break;
      case 'slot-select': {
        if (!this.modalData || !g.playerRoom) break;
        const md = this.modalData, slot = Number(d.slot);
        if (md.moveItem) {
          const item = g.playerRoom.furniture.find(f => f.id === md.moveItem);
          md.moveItem = null;
          if (item) { const res = g.moveFurniture(item, slot); if (res.ok) { md.selectedSlot = slot; } else if (res.msg) this.toast(res.msg, 'warn'); }
        } else md.selectedSlot = slot;
        this.refreshModal(); break;
      }
      case 'furn-upgrade': { const item = g.playerRoom?.furniture.find(f => f.id === d.id); if (item) run(g.upgradeFurniture(item)); break; }
      case 'furn-rotate': { const item = g.playerRoom?.furniture.find(f => f.id === d.id); if (item) { g.rotateFurniture(item); this.refreshModal(); } break; }
      case 'furn-move': { const item = g.playerRoom?.furniture.find(f => f.id === d.id); if (item && !g.placement) { const res = g.startPlacement(item.type, { moveItem: item }); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); } break; }
      case 'downed-heal': g.input.medPressed = true; break;
      case 'furn-move-cancel': if (this.modalData) { this.modalData.moveItem = null; this.modalData.selectedSlot = g.playerRoom?.furniture.find(f => f.id === d.id)?.slot ?? 0; this.refreshModal(); } break;
      case 'furn-dismantle': {
        const item = g.playerRoom?.furniture.find(f => f.id === d.id);
        if (item) { const slot = item.slot; const res = g.dismantleFurniture(item); if (this.modalData) { this.modalData.selectedSlot = slot; this.modalData.moveItem = null; } run(res); }
        break;
      }
      case 'furn-use': { const item = g.playerRoom?.furniture.find(f => f.id === d.id); if (item) { g.useFurniture(g.playerRoom, item); if (this.modal && this.modal.name === 'room') this.refreshModal(); } break; }
      case 'build': {
        if (!g.playerRoom) break;
        const res = g.startPlacement(d.type);
        if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn');
        break;
      }
      case 'door-upgrade': run(g.upgradeDoor()); break;
      case 'door-toggle': g.toggleOwnDoor(); this.refreshModal(); break;
      case 'door-repair': run(g.repairDoor()); break;
      case 'furn-toggle': { const item = g.playerRoom?.furniture.find(f => f.id === d.id); if (item) g.toggleFurniture(item); this.refreshModal(); break; }
      case 'wall-upgrade': run(g.upgradeWall(d.side)); break;
      case 'wall-repair': run(g.repairWall(d.side)); break;
      case 'wall-port': run(g.installFiringPort(d.side)); break;
      case 'base-expand': { const res = g.expandBase(Number(d.id)); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); break; }
      case 'hall-place': { const res = g.startHallPlacement(d.kind, d.type); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); break; }
      case 'turret-repair': { const item = g.playerRoom?.furniture.find(f => f.id === d.id); if (item) run(g.repairTurret(item)); break; }
      case 'hire': { const res = g.hireStaff(d.kind); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); break; }
      case 'armour-self': run(g.armourSelf()); break;
      case 'armour-guards': run(g.armourGuards()); break;
      case 'idle-tap': {
        const r = g.tapComputer();
        if (r && r.ok) {
          const setT = (id, v) => { const e = this.modalRoot.querySelector('#' + id); if (e) e.textContent = String(v); };
          setT('idle-gash', p.resources.gash); setT('idle-gold', p.resources.gold); setT('idle-electric', p.resources.electric); setT('idle-cash', p.resources.cash);
          setT('res-gash', p.resources.gash); setT('res-gold', p.resources.gold); setT('res-electric', p.resources.electric); setT('res-cash', p.resources.cash);
          const idle = g.ensureIdle(); setT('idle-taps', idle.taps); setT('idle-earned', Math.floor(idle.earned || 0));
          const fl = this.modalRoot.querySelector('#idle-float'); if (fl) { fl.textContent = IDLE_CURRENCY_KEYS.filter(k => r.gain[k] > 0).map(k => `+${r.gain[k]} ${CURRENCY_SYMBOL[k]}`).join('  '); fl.classList.remove('pop'); void fl.offsetWidth; fl.classList.add('pop'); }
          this.updateIdleModal();
          sound.play('pickup', { volume: 0.22 });
        } else if (r && r.msg) this.toast(r.msg, 'warn');
        break;
      }
      case 'idle-stage': { const res = g.buyIdleUpgrade('stage', d.key); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); break; }
      case 'idle-tier': { const res = g.buyIdleUpgrade('tier', d.key); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); break; }
      case 'bench-craft': { const res = g.craftBenchItem(d.bench, Number(d.idx)); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); break; }
      case 'research': run(g.doResearch(d.id)); break;
      case 'craft-weapon': { const res = g.craftWeapon(d.station, d.id); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); break; }
      case 'craft-ammo': { const res = g.craftAmmo(d.type); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); break; }
      case 'craft-medkit': { const res = g.craftMedkit(); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); break; }
      case 'reinforce-weapon': { const res = g.upgradeActiveWeapon(); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); break; }
      case 'repair-weapon': { const res = g.repairActiveWeapon(); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); break; }
      case 'install-mod': { const res = g.attachMod(d.id); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); break; }
      case 'remove-mod': { const res = g.removeMod(d.id); if (res && res.ok === false && res.msg) this.toast(res.msg, 'warn'); this.refreshModal(); break; }
      case 'inv-use': if (p) { p.useMedkit(); this.refreshModal(); } break;
      case 'inv-take': if (p) { if (p.takeFromStash(Number(d.idx))) { sound.play('reload', { volume: 0.4 }); } this.refreshModal(); } break;
      case 'inv-equip-quick': if (p) { p.switchSlot(Number(d.idx), true); sound.play('reload', { volume: 0.4 }); this.refreshModal(); } break;
      case 'inv-salvage-pack': if (p) { p.salvage('stash', Number(d.idx)); this.refreshModal(); } break;
      case 'inv-salvage-quick': if (p) { p.salvage('quick', Number(d.idx)); this.refreshModal(); } break;
      case 'death-spectate': g.startSpectating(); break;
      case 'death-restart': this.forceCloseModal(); app.restartMatch(); break;
      case 'death-menu': this.forceCloseModal(); app.quitToMenu('home'); break;
      case 'end-again': this.forceCloseModal(); app.restartMatch(); break;
      case 'end-setup': this.forceCloseModal(); app.quitToMenu('setup'); break;
      case 'end-menu': this.forceCloseModal(); app.quitToMenu('home'); break;
      case 'spec-next': g.spectateNext(); break;
      case 'spec-speed': g.setTimeScale(g.timeScale >= 4 ? 1 : g.timeScale >= 2 ? 4 : 2); this.txt('spec-speed', g.timeScale + '×'); break;
      case 'spec-leave': this.forceCloseModal(); app.quitToMenu('home'); break;
      default: break;
    }
  }

  // ============================================================ MODALS
  openModal(name, data = {}) {
    if (name === 'pause' && this.game.state === 'playing') { try { this.game.saveRunNow?.(); } catch (e) { /* ignore */ } }
    if (this.game.placement) this.game.cancelPlacement(true);
    this.game.input.clear();
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) { /* ignore */ } }
    this.modal = { name }; this.modalData = { ...data };
    if (name === 'room') {
      const g = this.game, room = g.playerRoom;
      let tab = data.tab === 'melee_bench' ? 'melee' : (data.tab || 'room');
      const needs = { melee: 'melee_bench', armory: 'armory', medical: 'med_station', staff: 'recruitment_desk' };
      const benchTab = BENCH_TYPES.includes(tab) && tab !== 'armory';
      if (tab !== 'room' && tab !== 'fortify' && !needs[tab] && !benchTab) tab = 'room';
      if (needs[tab] && !room?.furniture.some(f => f.type === needs[tab])) tab = 'room';
      if (benchTab && !room?.furniture.some(f => f.type === tab)) tab = 'room';
      this.modalData.tab = tab;
      let sl = null;
      if (data.itemId && room) { const it = room.furniture.find(f => f.id === data.itemId); if (it) sl = it.slot; }
      if (sl == null && room) { sl = room.furniture[0]?.slot ?? 0; }
      this.modalData.selectedSlot = sl; this.modalData.moveItem = null;
    }
    if (name === 'skills') this.modalData = {};
    this._renderModal();
    this.app.onModalChange?.(true);
  }

  refreshModal() {
    if (!this.modal) return;
    const sc = this.modalRoot.querySelector('.modal-body');
    this._keepScroll = sc ? sc.scrollTop : 0;
    this._renderModal();
  }

  _renderModal() {
    const name = this.modal?.name; if (!name) return;
    let html = '';
    if (name === 'pause') html = this._pauseHTML();
    else if (name === 'inventory') html = this._inventoryHTML();
    else if (name === 'room') html = this._roomHTML();
    else if (name === 'skills') html = this._skillsHTML();
    else if (name === 'death') html = this._deathHTML(this.modalData);
    else if (name === 'end') html = this._endHTML(this.modalData);
    else if (name === 'computer') html = this._computerHTML();
    this.modalRoot.innerHTML = html;
    this.modalRoot.classList.add('open');
    const sc = this.modalRoot.querySelector('.modal-body');
    if (sc && this._keepScroll > 0) sc.scrollTop = this._keepScroll;
    this._keepScroll = 0;
    if (name === 'skills') {
      const host = this.modalRoot.querySelector('#skill-tree-host');
      if (host) mountSkillTree(host, this.profile, { inMatch: true, game: this.game, onChanged: () => { this.game.onSkillsChanged(); this.app.onSkillsChanged?.(); } });
    }
  }

  _card(cls, kicker, title, body, opts = {}) {
    return `<div class="modal-backdrop ${opts.dark ? 'dark' : ''}" ${opts.backdropClose ? 'data-backdrop-close="1"' : ''}>
      <div class="modal-card ${cls}" role="dialog" aria-modal="true">
        ${opts.rawHead ? '' : `<header class="modal-head"><div class="modal-title-wrap"><span class="modal-kicker">${kicker}</span><h2>${title}</h2></div>${opts.noClose ? '' : '<button class="modal-x" data-action="close-modal" aria-label="Close">✕</button>'}</header>`}
        <div class="modal-body">${body}</div>
      </div>
    </div>`;
  }

  _resStrip(res, extra = '', p = null) {
    p = p || this.game.player;
    const mats = p ? MATERIAL_KEYS.map(k => `<span class="res-pill mat" title="${MATERIAL_INFO[k].desc}">${MATERIAL_INFO[k].icon} <b>${p.materials?.[k] || 0}</b> ${MATERIAL_INFO[k].name.toUpperCase()}</span>`).join('') : '';
    const rp = p ? `<span class="res-pill research">🔬 <b>${p.research || 0}</b> RESEARCH</span>` : '';
    return `<div class="res-strip"><span class="res-pill gash">◆ <b>${res.gash || 0}</b> GASH</span><span class="res-pill gold">● <b>${res.gold || 0}</b> GOLD</span><span class="res-pill elec">⚡ <b>${res.electric || 0}</b> ELECTRIC</span><span class="res-pill cash">$ <b>${res.cash || 0}</b> CASH</span>${mats}${rp}${extra}</div>`;
  }
  _matStrip(p) {
    return `<div class="mat-strip">${MATERIAL_KEYS.map(k => `<span class="mat-pill" title="${MATERIAL_INFO[k].desc}">${MATERIAL_INFO[k].icon} <b>${p.materials?.[k] || 0}</b> ${MATERIAL_INFO[k].name}</span>`).join('')}<span class="mat-pill research">🔬 <b>${p.research || 0}</b> Research${p.research !== (this.profile.research?.points || 0) ? '' : ''}</span></div>`;
  }

  // ---------- PAUSE ----------
  _pauseHTML() {
    const g = this.game, p = g.player;
    const controlsD = `<div class="ctrl-grid">
      <span><kbd>W A S D</kbd> Move</span><span><kbd>Shift</kbd> Sprint</span><span><kbd>C</kbd> Stand / Crouch / Prone</span>
      <span><kbd>Space</kbd> Jump</span><span><kbd>E</kbd> Use / Search / Open</span><span><kbd>R</kbd> Reload</span>
      <span><kbd>LMB</kbd> Fire / Attack</span><span><kbd>RMB</kbd> Aim</span><span><kbd>1–4</kbd> Quick slots</span>
      <span><kbd>Q</kbd> / <kbd>X</kbd> Lean</span><span><kbd>F</kbd> Flashlight</span><span><kbd>H</kbd> Medkit</span>
      <span><kbd>Tab</kbd> / <kbd>I</kbd> Pack</span><span><kbd>B</kbd> Room panel</span><span><kbd>K</kbd> Skill tree</span>
      <span><kbd>Esc</kbd> Pause / release mouse</span><span></span><span></span></div>`;
    const controlsT = `<p class="hint-p">Left stick moves. Drag the right side to look. Use the on-screen buttons to fire, aim, sprint, crouch, reload, jump and interact. PACK / ROOM / SKILLS / PAUSE sit under the radar.</p>`;
    const buffs = p ? this._buffList(g.ownBuffs || {}) : '';
    return this._card('modal-lg', g.mapDef?.subtitle?.toUpperCase() + ' · PAUSED', 'TAKE A BREATH', `
      <div class="pause-grid">
        <div>
          <h3 class="sec-title">CONTROLS — KEYBOARD & MOUSE</h3>${controlsD}
          <h3 class="sec-title">TOUCH CONTROLS</h3>${controlsT}
        </div>
        <div>
          <h3 class="sec-title">YOUR STANDING</h3>
          <div class="mini-grid">
            <div><small>SURVIVOR</small><b>${escapeHtml(p?.name || '—')}</b></div>
            <div><small>TIME</small><b>${fmtTime(g.time)}</b></div>
            <div><small>PHASE</small><b>${g.phase} · ${PHASE_DEFS[Math.min(3, g.phase - 1)]?.name || 'Final'}</b></div>
            <div><small>SURVIVORS ALIVE</small><b>${g.getActors().length}</b></div>
            <div><small>SKILL POINTS</small><b>${this.profile.skills.points}</b></div>
            <div><small>ROOM</small><b>${escapeHtml(g.playerRoom?.name?.replace('YOUR ROOM · ', '') || '—')}</b></div>
          </div>
          <h3 class="sec-title">ROOM BUFFS</h3>
          ${buffs ? `<ul class="buff-list">${buffs.map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : '<p class="hint-p">No room buffs yet. Build and upgrade furniture inside your room.</p>'}
          <p class="hint-p">Your run saves automatically. SAVE &amp; EXIT keeps this match so you can pick up where you left off from the home screen.</p>
          <div class="btn-row"><button class="btn btn-primary" data-action="resume">RESUME</button><button class="btn btn-ghost" data-action="pause-quit">SAVE & EXIT TO MENU</button></div>
        </div>
      </div>`, { backdropClose: true });
  }

  // ---------- SKILLS ----------
  _skillsHTML() {
    return this._card('modal-xl', 'PROGRESSION · SPENT POINTS ARE IMMEDIATE', 'SKILL TREE', `<div id="skill-tree-host"></div>`, { backdropClose: true });
  }

  // ---------- INVENTORY ----------
  _inventoryHTML() {
    const g = this.game, p = g.player; if (!p) return '';
    const res = p.resources, weight = p.currentWeight(), cap = p.carryCap(), over = weight > cap;
    const stat = g.stats;
    const weaponCard = (w, source, idx) => {
      if (!w) return `<div class="wcard empty"><div class="wc-slot">${source === 'quick' ? `QUICK ${idx + 1}` : 'PACK'}</div><small>Empty slot — found weapons fill quick slots first.</small></div>`;
      const def = WEAPONS[w.defId]; const st = getWeaponStats(w, g.skillFx); const r = RARITY[w.rarity] || RARITY[1];
      const durMax = w.durabilityMax || st.durabilityMax; const durPct = clamp((w.durability || 0) / durMax * 100, 0, 100);
      const active = source === 'quick' && idx === p.activeSlot;
      const trait = w.trait && TRAITS[w.trait] ? `<span class="trait-chip" title="${escapeHtml(TRAITS[w.trait].desc)}">${escapeHtml(w.trait)}</span>` : '';
      const mods = (w.mods || []).map(m => `<span class="mod-chip">${escapeHtml(ATTACHMENTS[m]?.name || m)}</span>`).join('');
      const stats = def.melee ? `DMG ${Math.round(st.dmg)} · Rate ${st.rate.toFixed(2)}s · Range ${st.range}m · Weight ${st.weight}kg` : `DMG ${Math.round(st.dmg)}${def.pellets ? `×${def.pellets}` : ''} · Mag ${w.mag ?? '—'}/${st.mag} · Reload ${st.reload.toFixed(2)}s · Range ${st.range}m`;
      const actions = source === 'quick'
        ? `${active ? '<span class="active-tag">ACTIVE</span>' : `<button class="btn btn-sm btn-secondary" data-action="inv-equip-quick" data-idx="${idx}">EQUIP</button>`}<button class="btn btn-sm btn-ghost" data-action="inv-salvage-quick" data-idx="${idx}">SALVAGE</button>`
        : `<button class="btn btn-sm btn-secondary" data-action="inv-take" data-idx="${idx}">EQUIP TO SLOT ${p.activeSlot + 1}</button><button class="btn btn-sm btn-ghost" data-action="inv-salvage-pack" data-idx="${idx}">SALVAGE</button>`;
      return `<div class="wcard ${active ? 'active' : ''}" style="--rc:${r.color}">
        <div class="wcard-head"><span class="rarity-tag" style="color:${r.color}">${r.name.toUpperCase()}${w.upgrade ? ` +${w.upgrade}` : ''}</span><b>${escapeHtml(def.name)}</b>${trait}<span class="wc-slot">${source === 'quick' ? `SLOT ${idx + 1}` : 'PACK'}</span></div>
        <div class="wcard-stats">${stats}</div>
        <div class="wcard-dura"><div class="bar thin"><i style="width:${durPct}%"></i></div><small>${Math.round(w.durability || 0)}/${durMax}${(w.durability || 0) <= 0 ? ' · BROKEN' : st.worn ? ' · WORN' : ''}</small></div>
        ${mods ? `<div class="mod-row">${mods}</div>` : ''}
        <div class="wcard-actions">${actions}</div>
      </div>`;
    };
    const quick = p.weapons.map((w, i) => weaponCard(w, 'quick', i)).join('');
    const pack = p.stash.length ? p.stash.map((w, i) => weaponCard(w, 'pack', i)).join('') : '<p class="hint-p">Your pack is empty. Quick slots hold 4 weapons; extra finds go here.</p>';
    const ammoBits = Object.entries(p.ammo).filter(([, n]) => n > 0).map(([t, n]) => `<span class="res-pill ammo">${escapeHtml(AMMO[t]?.short || t)} <b>${n}</b></span>`).join('') || '<span class="hint-p">No spare ammunition.</span>';
    const activeDef = p.weapons[p.activeSlot] ? WEAPONS[p.weapons[p.activeSlot].defId] : null;
    const acc = stat.shotsFired ? Math.round(stat.shotsHit / stat.shotsFired * 100) : 0;
    return this._card('modal-xl', `${escapeHtml(g.playerRoom?.name?.replace('YOUR ROOM · ', 'ROOM · ') || '')} · ${fmtTime(g.time)} ELAPSED`, 'PACK & LOADOUT', `
      <div class="inv-top">${this._resStrip(res, `<span class="res-pill weight ${over ? 'over' : ''}">WEIGHT <b>${weight.toFixed(1)} / ${cap} kg</b></span><span class="res-pill">✚ MEDKITS <b>${p.medkits}</b></span>`)}</div>
      ${over ? '<p class="warn-line">Overweight: you move slower and tire faster. Salvage extra weapons or upgrade Storage.</p>' : ''}
      <div class="inv-grid">
        <div>
          <h3 class="sec-title">QUICK SLOTS <small>keys 1 – 4 · ${activeDef ? 'active: ' + escapeHtml(activeDef.name) : 'bare knuckles'}</small></h3>
          <div class="inv-quick">${quick}</div>
          <h3 class="sec-title">PACK <small>extra weapons</small></h3>
          <div class="inv-stash">${pack}</div>
        </div>
        <aside class="inv-side">
          <h3 class="sec-title">SUPPLIES</h3>
          <div class="side-box"><div class="side-row"><span>Medkits (heal 42 HP × healing bonus)</span><button class="btn btn-sm btn-primary" data-action="inv-use" ${p.medkits <= 0 ? 'disabled' : ''}>USE MEDKIT</button></div>
          <div class="ammo-row">${ammoBits}</div></div>
          <h3 class="sec-title">MATCH SO FAR</h3>
          <div class="mini-grid"><div><small>ELIMINATIONS</small><b>${stat.kills}</b></div><div><small>HEADSHOTS</small><b>${stat.headshots}</b></div><div><small>ACCURACY</small><b>${acc}%</b></div><div><small>DAMAGE DEALT</small><b>${Math.round(stat.damageDealt)}</b></div><div><small>BUILT / UPGRADED</small><b>${stat.furnitureBuilt} / ${stat.upgrades}</b></div><div><small>ROOMS RAIDED</small><b>${stat.roomsRaided}</b></div></div>
          <h3 class="sec-title">TIPS</h3>
          <p class="hint-p">Salvaging a weapon returns GASH and sometimes GOLD. Switch to a melee weapon before opening the Room panel when you want to reinforce or repair it at the Melee Workstation; firearms are handled at the Armory.</p>
        </aside>
      </div>`, { backdropClose: true });
  }

  // ---------- ROOM ----------
  itemTag(item, room) {
    const g = this.game, now = g.time, powered = room.powered || {};
    const cd = (item.cooldownUntil || 0) - now;
    switch (item.type) {
      case 'generator': { if (item.sabotaged) return { text: 'SABOTAGED', cls: 'bad' }; return item.on ? { text: 'RUNNING', cls: 'good' } : { text: 'OFF', cls: 'off' }; }
      case 'turret': if (item.on === false) return { text: 'DISARMED', cls: 'off' }; return powered[item.id] ? { text: 'ARMED', cls: 'good' } : { text: 'NO POWER', cls: 'bad' };
      case 'security': if (item.on === false) return { text: 'OFF', cls: 'off' }; if (!powered[item.id]) return { text: 'NO POWER', cls: 'bad' }; if (g.time < g.scanUntil) return { text: 'SCANNING', cls: 'good' }; return cd > 0 ? { text: `RECHARGE ${Math.ceil(cd)}s`, cls: 'off' } : { text: 'READY', cls: 'good' };
      case 'med_station': if (item.on === false) return { text: 'OFF', cls: 'off' }; if (!powered[item.id]) return { text: 'NO POWER', cls: 'bad' }; return cd > 0 ? { text: `RECHARGE ${Math.ceil(cd)}s`, cls: 'off' } : { text: 'READY', cls: 'good' };
      case 'trap': return item.on !== false ? { text: 'ARMED', cls: 'good' } : { text: 'DISARMED', cls: 'off' };
      case 'storage': return { text: 'AUTO-COLLECT', cls: 'good' };
      case 'barricade': return cd > 0 ? { text: `PATCH ${Math.ceil(cd)}s`, cls: 'off' } : { text: 'READY', cls: 'good' };
      case 'stove': return cd > 0 ? { text: `HOT ${Math.ceil(cd)}s`, cls: 'off' } : { text: 'READY', cls: 'good' };
      case 'armor_stand': return cd > 0 ? { text: `RECHARGE ${Math.ceil(cd)}s`, cls: 'off' } : { text: 'READY', cls: 'good' };
      case 'bed': return g.player?.resting ? { text: 'IN BED', cls: 'good' } : { text: 'READY', cls: 'good' };
      default: {
        const prod = FURNITURE_PROD[item.type]; const def = FURNITURE[item.type];
        if (item.sabotaged) return { text: 'SABOTAGED', cls: 'bad' };
        if (def?.power > 0 && !powered[item.id]) return { text: 'NO POWER', cls: 'bad' };
        if (item.on === false) return { text: 'OFF', cls: 'off' };
        if (prod) { if (item.type !== 'generator' && autoCollects(item.type)) return { text: 'AUTO-COLLECT', cls: 'good' }; const st = furnitureProdStats(item.type, item.level); return { text: `${Math.floor(item.stock || 0)}/${Math.round(st.cap)}`, cls: 'info' }; }
        if (def?.bench) return { text: 'READY', cls: 'good' };
        return { text: 'READY', cls: 'good' };
      }
    }
  }

  _buffList(b) {
    const out = [];
    const pct = v => `${Math.round(v * 100)}%`;
    if (b.maxHealth) out.push(`Max health +${b.maxHealth}`);
    if (b.staminaRegen) out.push(`Stamina recovery +${pct(b.staminaRegen)}`);
    if (b.restHeal) out.push(`Bed rest heals ${b.restHeal} HP`);
    if (b.sleepCash) out.push(`Lying in bed earns $${Math.round(b.sleepCash)} CASH/s`);
    if (b.meleeMult) out.push(`Melee damage +${pct(b.meleeMult)}`);
    if (b.repairBoost) out.push(`Repair effectiveness +${pct(b.repairBoost)}`);
    if (b.reloadSpeed) out.push(`Reload speed +${pct(b.reloadSpeed)}`);
    if (b.ammoYield) out.push(`Ammo crafting +${pct(b.ammoYield)}`);
    if (b.carryMax) out.push(`Carry capacity +${b.carryMax} kg`);
    if (b.healRate) out.push(`All healing +${pct(b.healRate)}`);
    if (b.treatHp) out.push(`Treat wounds +${b.treatHp} HP`);
    if (b.stockCap) out.push(`Locker holds up to ${b.stockCap} supplies`);
    if (b.securityRange) out.push(`Intruder sensors ${b.securityRange} m`);
    if (b.scanTime) out.push(`Radar scan lasts ${b.scanTime} s`);
    if (b.turretDmg) out.push(`Turret damage ${b.turretDmg} · range ${b.turretRange} m · shot every ${Number(b.turretInterval).toFixed(2)} s`);
    if (b.trapDmg) out.push(`Trap snap ${b.trapDmg} dmg · slows ${b.trapSlow} s`);
    if (b.doorHpBonus) out.push(`Door +${b.doorHpBonus} HP`);
    if (b.roomDR) out.push(`Damage taken in room −${pct(b.roomDR)}`);
    if (b.repairHp) out.push(`Barricade patches +${b.repairHp} HP`);
    if (b.armorCap) out.push(`Armor cap +${b.armorCap}`);
    if (b.donArmor) out.push(`Don Armor +${b.donArmor}`);
    if (b.mealHeal) out.push(`Meal heals ${b.mealHeal} HP`);
    if (b.fedTime) out.push(`Well Fed lasts ${b.fedTime} s`);
    return out;
  }

  _roomHTML() {
    const g = this.game, p = g.player, room = g.playerRoom; if (!p || !room) return '';
    const md = this.modalData, res = p.resources, buffs = g.ownBuffs || {}, fx = g.skillFx || {};
    const owned = new Set(room.furniture.map(f => f.type));
    const tabs = [
      { id: 'room', label: 'ROOM', icon: '▦' },
      { id: 'fortify', label: 'FORTIFY', icon: '🧱' },
    ];
    if (owned.has('melee_bench')) tabs.push({ id: 'melee', label: 'MELEE BENCH', icon: '🔨' });
    if (owned.has('armory')) tabs.push({ id: 'armory', label: 'ARMORY', icon: '🔫' });
    if (owned.has('med_station')) tabs.push({ id: 'medical', label: 'MEDICAL BAY', icon: '🩹' });
    if (owned.has('recruitment_desk')) tabs.push({ id: 'staff', label: 'RECRUITMENT', icon: '🧑‍💼' });
    for (const bt of BENCH_TYPES) { if (owned.has(bt)) tabs.push({ id: bt, label: FURNITURE[bt].name.toUpperCase(), icon: FURNITURE[bt].icon }); }
    const tabBar = tabs.map(t => `<button class="tab-btn ${md.tab === t.id ? 'on' : ''}" data-action="room-tab" data-tab="${t.id}">${t.icon} ${t.label}</button>`).join('');

    let body = '';
    if (md.tab === 'fortify') body = this._fortifyTab(room, p, res, buffs, fx, md);
    else if (md.tab === 'melee') body = this._meleeTab(room, p, res, buffs, fx);
    else if (md.tab === 'armory') body = this._armoryTab(room, p, res, buffs, fx);
    else if (md.tab === 'medical') body = this._medicalTab(room, p, res, buffs, fx);
    else if (md.tab === 'staff') body = this._staffTab(room, p, res);
    else if (md.tab !== 'room' && owned.has(md.tab)) body = this._benchTab(md.tab, room, p, res, buffs, fx);
    else if (md.tab !== 'room') body = this._roomTab(room, p, res, buffs, fx, md);
    else body = this._roomTab(room, p, res, buffs, fx, md);

    const roomName = room.name.replace('YOUR ROOM · ', '');
    const door = room.door; const dtier = door ? getDoorTier(door.level) : null;
    const doorPct = door ? clamp(door.hp / door.maxHp * 100, 0, 100) : 0;
    return this._card('modal-xl room-modal', `${escapeHtml(roomName.toUpperCase())} · ${room.furniture.length}/${MAX_FURNITURE} FURNITURE`, 'YOUR ROOM', `
      <div class="room-top">${this._resStrip(res, `<span class="res-pill door-pill ${door?.broken ? 'bad' : ''}">🚪 ${dtier ? dtier.name.toUpperCase() : 'DOOR'} <b>${door ? `${Math.ceil(door.hp)}/${door.maxHp}` : '—'}</b>${door?.broken ? ' · BREACHED' : ''}</span><div class="door-prog"><div class="bar thin"><i style="width:${doorPct}%"></i></div></div>`, p)}</div>
      <div class="tab-bar">${tabBar}</div>
      ${body}`, { backdropClose: true });
  }

  _staffTab(room, p, res) {
    const g = this.game; const caps = g.staffCaps(); const staff = (g.staff || []).filter(s => s.alive);
    const workers = staff.filter(s => s.kind === 'worker'); const guards = staff.filter(s => s.kind === 'guard');
    const desk = room.furniture.find(f => f.type === 'recruitment_desk');
    const card = (kind, title, icon, desc, list, cap) => {
      const cost = g.staffCost(kind); const afford = g.canPay(cost); const full = list.length >= cap;
      return `<div class="side-card">
        <div class="side-card-head"><span>${icon} ${title}</span><span class="tag ${full ? 'bad' : 'info'}">${list.length} / ${cap}</span></div>
        <p class="hint-p">${desc}</p>
        <div class="btn-row"><button class="btn btn-primary btn-sm" data-action="hire" data-kind="${kind}" ${(full || !afford) ? 'disabled' : ''}>HIRE ${kind === 'worker' ? 'WORKER' : 'GUARD'} · ${fullCostText(cost)}</button></div>
        ${full ? '<small class="hint-p warn">Desk is full. Upgrade the Recruitment Desk for more staff.</small>' : !afford ? '<small class="hint-p">Not enough resources. Each crew member makes the next hire cost more.</small>' : ''}
        ${list.length ? `<ul class="buff-list">${list.map(s => `<li><b>${escapeHtml(s.name)}</b> — ${escapeHtml(s.status || '')}${s.kind === 'guard' ? ` · armour ${Math.round(s.armor || 0)}/${s.maxArmor}` : ''}</li>`).join('')}</ul>` : '<p class="hint-p">Nobody hired yet.</p>'}
      </div>`;
    };
    return `<div class="bench-banner"><span class="detail-ico">🧑‍💼</span><div><b>RECRUITMENT DESK · ${desk ? furnitureTierName('recruitment_desk', desk.level).toUpperCase() : 'MK I'}</b><small>Workers walk to an open bench or the Research Laboratory, then collect or build for you. Guards stand in the hallway near your door and shoot enemies. You pay for materials they use.</small></div></div>
      <div class="med-grid">
        ${card('worker', 'WORKERS', '🛠', 'Workers pick a free bench or the Research Laboratory. They craft affordable recipes, or collect research data, and put the results straight into your pack.', workers, caps.workerCap)}
        ${card('guard', 'GUARDS', '🛡', 'Guards hold the hallway near your room door and shoot any enemy they see. Enemies can shoot them back.', guards, caps.guardCap)}
      </div>
      <p class="hint-p">Armour yourself and your guards at the Firearms Armory tab. Recruit more staff by upgrading the Recruitment Desk in the ROOM tab.</p>`;
  }

  _roomTab(room, p, res, buffs, fx, md) {
    const g = this.game;
    const selSlot = md.selectedSlot ?? (room.furniture[0]?.slot ?? 0);
    const selItem = room.furniture.find(f => f.slot === selSlot) || null;
    const moveItem = md.moveItem ? room.furniture.find(f => f.id === md.moveItem) : null;

    const ownedHtml = room.furniture.map((item, i) => {
      const def = FURNITURE[item.type]; const tag = this.itemTag(item, room); const isSel = selItem && item.id === selItem.id;
      return `<button class="slot-card filled ${isSel ? 'sel' : ''}" data-action="slot-select" data-slot="${item.slot}">
        <span class="slot-num">#${i + 1}</span>
        <span class="slot-ico">${def.icon}</span>
        <b>${def.name}</b>
        <span class="slot-meta"><span class="lv-chip">${furnitureTierName(item.type, item.level).toUpperCase()}</span><span class="tag ${tag.cls}">${tag.text}</span></span>
      </button>`;
    }).join('') || '<p class="hint-p">No furniture built yet. Pick a station, producer or upgrade from the catalog below — every piece is placed freely on the floor.</p>';

    let detail = '';
    if (moveItem) detail += `<div class="move-note"><b>MOVING: ${FURNITURE[moveItem.type].icon} ${escapeHtml(FURNITURE[moveItem.type].name)} (${furnitureTierName(moveItem.type, moveItem.level)})</b><span>Aim at the floor and click BUILD to place it. Use CANCEL to abort.</span></div>`;
    if (selItem) {
      const def = FURNITURE[selItem.type], lv = selItem.level, next = lv + 1;
      const cost = g.getUpgradeCost(selItem), afford = cost && g.canPay(cost);
      const prod = FURNITURE_PROD[selItem.type]; const pr = prod ? furnitureProdStats(selItem.type, lv) : null;
      const toggleable = (prod && !autoCollects(selItem.type)) || ['turret', 'trap', 'generator'].includes(selItem.type);
      const idx = room.furniture.indexOf(selItem) + 1;
      detail += `<div class="detail-card">
        <div class="detail-head"><span class="detail-ico">${def.icon}</span><div><h3>${def.name} <small>${furnitureTierName(selItem.type, lv)} · LV ${lv}</small></h3><span class="tag ${this.itemTag(selItem, room).cls}">${this.itemTag(selItem, room).text}</span></div><span class="detail-key">#${idx}${def.power > 0 ? ` · ${def.power} POWER` : ''}</span></div>
        <p class="detail-desc">${def.desc}</p>
        ${pr ? (selItem.type === 'generator' ? `<div class="prod-line"><span>OUTPUT <b>+${pr.rate.toFixed(2)} ${prodKeyName(pr.key)}/s</b></span><span>BONUS <b>+${pr.bonusRate.toFixed(2)} ${prodKeyName(prod.bonusKey || 'scrap')}/s</b></span><span>PAYS YOU EVERY SECOND</span></div>` : `<div class="prod-line"><span>OUTPUT <b>${(pr.rate * 60).toFixed(2)} ${prodKeyName(pr.key)}/min</b></span>${autoCollects(selItem.type) ? `<span>AUTO-COLLECT <b>ON</b></span>` : `<span>STOCK <b>${Math.floor(selItem.stock || 0)} / ${Math.round(pr.cap)}</b></span>`}${prod.bonusKey ? `<span>BONUS <b>${(pr.bonusRate * 60).toFixed(2)} ${prodKeyName(prod.bonusKey)}/min</b></span>` : `<span>TIER <b>${furnitureTierName(selItem.type, lv)}</b></span>`}</div>`) : ''}
        <div class="lvl-row"><div class="lvl-box cur"><small>CURRENT · ${furnitureTierName(selItem.type, lv)}</small><span>${furnitureLevelText(selItem.type, lv)}</span></div><div class="lvl-box next"><small>NEXT · ${furnitureTierName(selItem.type, next)}</small><span>${furnitureLevelText(selItem.type, next)}</span></div></div>
        <div class="use-note"><b>Use (E):</b> ${def.activeDesc}${def.power > 0 ? ` <em>Draws ${def.power} power.</em>` : ''}</div>
        ${selItem.type === 'turret' ? `<div class="prod-line"><span>AMMO <b>${selItem.ammo != null ? selItem.ammo : '—'} / ${selItem.ammoMax ?? '—'}</b></span><span>ARMOUR <b>${Math.ceil(selItem.hp ?? 0)} / ${selItem.maxHp ?? 0}</b></span></div>` : ''}
        <div class="detail-actions">
          ${selItem.type === 'turret' && ((selItem.hp != null && selItem.hp < selItem.maxHp - 0.5) || selItem.disabled) ? `<button class="btn btn-secondary btn-sm" data-action="turret-repair" data-id="${selItem.id}">REPAIR TURRET</button>` : ''}
          <button class="btn btn-primary btn-sm" data-action="furn-upgrade" data-id="${selItem.id}" ${afford ? '' : 'disabled'}>UPGRADE → ${furnitureTierName(selItem.type, next)} · ${fullCostText(cost)}</button>
          <button class="btn btn-secondary btn-sm" data-action="furn-use" data-id="${selItem.id}">${selItem.type === 'generator' ? (selItem.on === false ? 'SWITCH ON' : 'SWITCH OFF') : prod && selItem.type !== 'research_lab' ? (autoCollects(selItem.type) ? (selItem.on === false ? 'SWITCH ON' : 'SWITCH OFF') : 'COLLECT') : def.bench ? 'OPEN' : selItem.type === 'bed' ? (g.player?.resting ? 'GET UP' : 'LIE DOWN') : selItem.type === 'computer' ? 'OPEN TERMINAL' : 'USE'}</button>
          ${toggleable ? `<button class="btn btn-ghost btn-sm" data-action="furn-toggle" data-id="${selItem.id}">${selItem.on === false ? 'SWITCH ON' : 'SWITCH OFF'}</button>` : ''}
          <button class="btn btn-ghost btn-sm" data-action="furn-rotate" data-id="${selItem.id}">ROTATE</button>
          <button class="btn btn-ghost btn-sm" data-action="furn-move" data-id="${selItem.id}">MOVE</button>
          <button class="btn btn-ghost btn-sm danger" data-action="furn-dismantle" data-id="${selItem.id}">DISMANTLE</button>
        </div>
        ${!afford ? `<small class="hint-p">Not enough resources for the next tier. Need ${fullCostText(cost)}. Every upgrade doubles this item's stats and changes its 3D model.</small>` : '<small class="hint-p">Upgrades are uncapped: every tier doubles stats and changes the model.</small>'}
      </div>`;
    }

    const buildCats = BUILD_CATEGORIES.map(cat => {
      const cards = cat.types.map(type => {
        const def = FURNITURE[type]; const cost = g.getBuildCost(type); const gate = g.buildGate(type); const afford = g.canPay(cost);
        return `<button class="build-card ${(afford && !gate) ? '' : 'cant'}" data-action="build" data-type="${type}" ${(gate || !afford) ? 'disabled' : ''}>
          <span class="bc-ico">${def.icon}</span>
          <span class="bc-main"><b>${def.name}</b><small>${def.desc}</small><em>Mk I: ${furnitureLevelText(type, 1)}${def.power > 0 ? ` · needs ${def.power} power` : ''}${def.research ? ` · ${RESEARCH_BY_ID[def.research]?.name || def.research}` : ''}</em></span>
          <span class="bc-cost">${fullCostText(cost)}</span>${gate ? `<span class="bc-gate">${escapeHtml(gate)}</span>` : ''}
        </button>`;
      }).join('');
      return `<div class="build-cat"><h4>${cat.name}</h4><div class="build-list">${cards}</div></div>`;
    }).join('');

    const door = room.door; const dtier = getDoorTier(door.level); const ndtier = nextDoorTier(door.level);
    const dcost = g.getDoorUpgradeCost(), dgate = g.doorFortifyGate(), dafford = g.canPay(dcost);
    const doorCard = `<div class="side-card">
      <div class="side-card-head"><span>🚪 ROOM DOOR</span><span class="tag ${door.broken ? 'bad' : dtier.bulletproof ? 'gold' : 'good'}">TIER ${dtier.level + 1}</span></div>
      <div class="door-name">${dtier.name}${door.broken ? ' · BREACHED' : ''}</div>
      <div class="bar"><i style="width:${clamp((door.hp || 0) / (door.maxHp || 1) * 100, 0, 100)}%"></i></div>
      <div class="door-meta"><span>${Math.ceil(door.hp)} / ${door.maxHp} HP</span><span>${door.opened ? 'OPEN' : 'SHUT'}</span></div>
      <div class="door-next"><small>NEXT · ${ndtier.name} — ${ndtier.hp} HP${ndtier.bulletproof ? ' · BULLETPROOF' : ''}</small>
        <div class="btn-row"><button class="btn btn-primary btn-sm" data-action="door-upgrade" ${(dgate || !dafford) ? 'disabled' : ''}>UPGRADE · ${fullCostText(dcost)}</button><button class="btn btn-ghost btn-sm" data-action="room-tab" data-tab="fortify">FORTIFY TAB</button></div>
        ${dgate ? `<small class="hint-p warn">${escapeHtml(dgate)}</small>` : !dafford ? '<small class="hint-p">Not enough resources.</small>' : ''}</div>
    </div>`;

    const cap = Math.round(buffs.powerCap || 0), used = buffs.powerUsed || 0, left = buffs.powerLeft || 0;
    const gens = room.furniture.filter(f => f.type === 'generator');
    const genText = !gens.length ? 'No generator built. Buy one with CASH. Powered stations stay offline.' : buffs.generatorSabotaged ? 'Generator SABOTAGED — interact with it to repair (22 GASH · 8 GOLD · 4 ELECTRIC).' : buffs.genOn ? `Generator running — adds +${(buffs.genRate || 0).toFixed(2)} ELECTRIC/s and +${((buffs.genRate || 0) * 0.5).toFixed(2)} SCRAP/s.` : 'Generator switched OFF — interact to start it.';
    const heat = Math.round(buffs.heat || 0);
    const powerCard = `<div class="side-card">
      <div class="side-card-head"><span>⚡ POWER GRID</span><span class="tag ${used > cap ? 'bad' : buffs.genOn ? 'good' : 'off'}">${used} / ${cap} USED</span></div>
      <div class="bar power"><i style="width:${cap ? clamp(used / cap * 100, 0, 100) : 0}%"></i></div>
      <div class="door-meta"><span>${left} power free</span><span>Priority: defences → computers → production</span></div>
      <p class="power-text ${buffs.generatorSabotaged ? 'bad' : buffs.genOn ? '' : 'dim'}">${genText}</p>
      <div class="prod-line"><span>HEAT / NOISE <b>${heat}</b></span><span>GENERATION <b>+${(buffs.genRate || 0).toFixed(2)} ELECTRIC/s · +${((buffs.genRate || 0) * 0.5).toFixed(2)} SCRAP/s</b></span></div>
      <small class="hint-p">High-output machines make your base hot: more heat means louder generator noise and more raiders investigating. Overloaded grids shut down lower-priority stations.</small>
    </div>`;

    const buffsList = this._buffList(buffs);
    const buffCard = `<div class="side-card">
      <div class="side-card-head"><span>✦ ROOM BUFFS</span><span class="tag info">${buffsList.length} ACTIVE</span></div>
      ${buffsList.length ? `<ul class="buff-list">${buffsList.slice(0, 14).map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : '<p class="hint-p">No furniture buffs yet. Build a bed, stove, storage or workstation to start stacking bonuses.</p>'}
    </div>`;

    const defTypes = ['generator', 'turret', 'trap', 'security', 'barricade', 'med_station'];
    const defs = room.furniture.filter(f => defTypes.includes(f.type));
    const defRows = defs.map(item => {
      const def = FURNITURE[item.type]; const tag = this.itemTag(item, room);
      return `<div class="def-row"><span class="def-ico">${def.icon}</span><div><b>${def.name} <small>${furnitureTierName(item.type, item.level)}</small></b><small>${furnitureLevelText(item.type, item.level)}</small></div><span class="tag ${tag.cls}">${tag.text}</span></div>`;
    }).join('');
    const defenseCard = `<div class="side-card">
      <div class="side-card-head"><span>⛨ DEFENSES INSIDE</span><span class="tag ${defs.length ? 'good' : 'off'}">${defs.length} INSTALLED</span></div>
      ${defs.length ? defRows : '<p class="hint-p">No defences installed. Sentry Turrets shoot intruders, Bear Traps snap raiders, Security Console alarms and scans, Steel Barricades repair the door, Medical Station treats wounds, Generator powers it all.</p>'}
    </div>`;

    return `<div class="room-grid">
      <div class="room-left">
        <h3 class="sec-title">YOUR FACILITIES <small>${room.furniture.length} / ${g.baseBuildCap()} built · select to manage · uncapped upgrades</small></h3>
        <div class="slot-grid">${ownedHtml}</div>
        ${detail}
        <h3 class="sec-title">BUILD CATALOG <small>free floor placement · all functional &amp; persistent</small></h3>
        ${buildCats}
        <h3 class="sec-title">HALLWAY DEFENSES <small>shared corridors · barricades block movement · traps detect or hurt intruders</small></h3>
        <div class="build-cat"><h4>BARRICADES · ${g.world.barricades.filter(b => !b.broken && b.ownerId === 'player').length} / ${g.maxBarricades} placed</h4><div class="build-list">
          ${HALL_BARRICADE_KEYS.map(k => { const def = HALL_BARRICADES[k]; const afford = g.canPay(def.cost); return `<button class="build-card ${afford ? '' : 'cant'}" data-action="hall-place" data-kind="barricade" data-type="${k}" ${afford ? '' : 'disabled'}><span class="bc-ico">🧱</span><span class="bc-main"><b>${def.name}</b><small>${def.desc}</small><em>${def.hp} HP · blocks bullets ${Math.round((1 - (def.bulletRes ?? 0.6)) * 100)}% · click, aim at a hallway cell, confirm</em></span><span class="bc-cost">${fullCostText(def.cost)}</span></button>`; }).join('')}
        </div></div>
        <div class="build-cat"><h4>HALLWAY TRAPS · ${g.world.hallTraps.filter(t => t.armed && t.ownerId === 'player').length} / ${g.maxHallTraps} placed</h4><div class="build-list">
          ${HALL_TRAP_KEYS.map(k => { const def = HALL_TRAPS[k]; const afford = g.canPay(def.cost); return `<button class="build-card ${afford ? '' : 'cant'}" data-action="hall-place" data-kind="trap" data-type="${k}" ${afford ? '' : 'disabled'}><span class="bc-ico">🪤</span><span class="bc-main"><b>${def.name}</b><small>${def.desc}</small><em>${def.hp} HP · hidden floor trap · does not trigger for you</em></span><span class="bc-cost">${fullCostText(def.cost)}</span></button>`; }).join('')}
        </div></div>
      </div>
      <aside class="room-right">${doorCard}${powerCard}${buffCard}${defenseCard}</aside>
    </div>`;
  }

  _computerHTML() {
    const g = this.game, p = g.player; if (!p) return '';
    const idle = g.ensureIdle(); const comp = g.poweredComputer(); const online = !!comp; const rates = g.idleRatesFor();
    const lvl = comp?.level || 1; const res = p.resources; const f2 = v => Number(v || 0).toFixed(2);
    const costChips = (cost) => [['gash', '◆'], ['gold', '●'], ['electric', '⚡'], ['cash', '$']].filter(([k]) => cost && cost[k]).map(([k, s]) => `<span class="idle-chip ${k}">${s} ${cost[k]}</span>`).join('');
    const tapTxt = IDLE_CURRENCY_KEYS.filter(k => rates.tap[k] > 0).map(k => `+${rates.tap[k]} ${CURRENCY_SYMBOL[k]}`).join(' · ');
    const idleTxt = IDLE_CURRENCY_KEYS.map(k => `${f2(rates.idle[k])} ${CURRENCY_SYMBOL[k]}`).join(' · ');
    const stageCards = IDLE_STAGES.map((s, i) => {
      const lv = idle.stages[s.id] || 0, tier = idle.tiers[s.id] || 0;
      const open = idleStageOpen(idle, s.id); const prev = i > 0 ? IDLE_STAGES[i - 1] : null;
      const sCost = idleStageCost(s.id, lv), sOk = online && open && g.canPay(sCost);
      const tCost = idleTierCost(s.id, tier), tOk = online && lv > 0 && tier < IDLE_MAX_TIER && g.canPay(tCost);
      const out = stageOutput(s.id, idle, rates.mult); const cur = idleTierMult(tier); const next = idleTierMult(Math.min(IDLE_MAX_TIER, tier + 1));
      const sym = CURRENCY_SYMBOL[s.resource];
      const pips = Array.from({ length: IDLE_MAX_TIER }, (_, k) => `<i class="${k < tier ? 'on' : ''}"></i>`).join('');
      const prod = lv > 0
        ? `<b>+${f2(out.rate)} ${sym}/s</b> · tap <b>+${Math.round(out.tap)} ${sym}</b> · tier buff <b>×${cur.toFixed(2)}</b>`
        : (open ? 'Not built yet. Buy stage level 1 to start this line.' : `Locked. Unlock ${prev.name} first.`);
      const tierBtn = tier >= IDLE_MAX_TIER
        ? `<button class="btn btn-secondary btn-sm idle-buy-btn" data-action="idle-tier" data-key="${s.id}" disabled><span class="idle-buy-lbl">TIER MAX</span></button>`
        : `<button class="btn btn-primary btn-sm idle-buy-btn" data-action="idle-tier" data-key="${s.id}" ${tOk ? '' : 'disabled'}><span class="idle-buy-lbl">TIER ${tier + 1} · ×${next.toFixed(2)}</span><span class="idle-cost">${costChips(tCost)}</span></button>`;
      const cant = !sOk && !tOk;
      return `<div class="idle-up idle-stage-card ${cant ? 'cant' : ''} ${open ? '' : 'locked'}" data-up="${s.id}">
        <div class="idle-up-head"><span class="idle-up-ico">${s.icon}</span><b>${i + 1}. ${s.name}</b><span class="idle-res-badge ${s.resource}">${sym} ${CURRENCY_NAME[s.resource]}</span><em>LV ${lv}</em></div>
        <div class="idle-tier-row"><span class="idle-tier-pips" title="Tier buff">${pips}</span><span class="idle-tier-lbl">TIER ${tier}/${IDLE_MAX_TIER}${tier < IDLE_MAX_TIER ? ` · next ×${next.toFixed(2)}` : ' · MAX'}</span></div>
        <p>${s.desc} <span class="idle-prod">${prod}</span></p>
        <div class="idle-btns">
          <button class="btn btn-primary btn-sm idle-buy-btn" data-action="idle-stage" data-key="${s.id}" ${sOk ? '' : 'disabled'}><span class="idle-buy-lbl">STAGE +1</span><span class="idle-cost">${costChips(sCost)}</span></button>
          ${tierBtn}
        </div>
      </div>`;
    }).join('');
    return this._card('modal-lg computer-modal', `TAPNET · OPS COMPUTER MK ${lvl} · ${online ? 'ONLINE' : 'NO POWER'}`, 'IDLE TAPPER', `
      <div class="idle-game">
        <div class="res-strip idle-res">
          <span class="res-pill gash">◆ <b id="idle-gash">${res.gash || 0}</b> GASH</span>
          <span class="res-pill gold">● <b id="idle-gold">${res.gold || 0}</b> GOLD</span>
          <span class="res-pill elec">⚡ <b id="idle-electric">${res.electric || 0}</b> ELECTRIC</span>
          <span class="res-pill cash">$ <b id="idle-cash">${res.cash || 0}</b> CASH</span>
        </div>
        <div class="idle-grid">
          <div class="idle-stage">
            <button class="idle-tap-btn" data-action="idle-tap" ${online ? '' : 'disabled'}>
              <span class="idle-tap-title">TAP TO EARN</span>
              <span class="idle-tap-sub">${tapTxt}</span>
            </button>
            <div class="idle-float" id="idle-float"></div>
            <div class="idle-read"><span>IDLE INCOME / SEC</span><b>${idleTxt}</b></div>
            <div class="idle-stats">TAPS <b id="idle-taps">${idle.taps || 0}</b> · TOTAL EARNED <b id="idle-earned">${Math.floor(idle.earned || 0)}</b></div>
          </div>
          <div class="idle-side">
            <h3 class="sec-title">STAGE LADDER <small>each stage feeds one resource · tiers buff it</small></h3>
            <div class="idle-stages">${stageCards}</div>
          </div>
        </div>
        <p class="idle-hint ${online ? '' : 'warn'}">${online ? 'Tap the pad to earn the resources of the stages you own. Every stage level adds one producer for its resource. Each tier raises that resource buff: T1 ×1.25, T2 ×1.6, T3 ×2.1, T4 ×2.9, T5 ×4.0. Idle income runs while the computer has power.' : 'The Ops Computer needs 2 power. Build a Generator and switch it on to go online.'}</p>
      </div>`);
  }

  /** Live refresh of the TapNet terminal counters while idle income ticks with the window open. */
  updateIdleModal() {
    if (!this.modal || this.modal.name !== 'computer') return;
    const g = this.game, p = g.player; if (!p || !g.world) return;
    const setT = (id, v) => { const el = this.modalRoot.querySelector('#' + id); if (el && el.textContent !== String(v)) el.textContent = String(v); };
    setT('idle-gash', p.resources.gash); setT('idle-gold', p.resources.gold); setT('idle-electric', p.resources.electric); setT('idle-cash', p.resources.cash || 0);
    const idle = g.ensureIdle(); setT('idle-taps', idle.taps || 0); setT('idle-earned', Math.floor(idle.earned || 0));
    const online = g.computerOnline();
    this.modalRoot.querySelectorAll('[data-action="idle-stage"],[data-action="idle-tier"]').forEach(btn => {
      const k = btn.dataset.key; const stage = IDLE_STAGES_BY_ID[k]; if (!stage) return;
      const kind = btn.dataset.action === 'idle-stage' ? 'stage' : 'tier';
      let afford;
      if (kind === 'stage') afford = online && idleStageOpen(idle, k) && g.canPay(idleStageCost(k, idle.stages[k] || 0));
      else { const t = idle.tiers[k] || 0; afford = online && (idle.stages[k] || 0) > 0 && t < IDLE_MAX_TIER && g.canPay(idleTierCost(k, t)); }
      if (btn.disabled !== !afford) btn.disabled = !afford;
      const card = btn.closest('.idle-up');
      if (card) { const anyOk = !!card.querySelector('[data-action="idle-stage"]:not(:disabled), [data-action="idle-tier"]:not(:disabled)'); card.classList.toggle('cant', !anyOk); }
    });
  }

  _fortifyTab(room, p, res, buffs, fx, md) {
    const g = this.game; const door = room.door; const dtier = getDoorTier(door.level); const ntier = nextDoorTier(door.level);
    const dcost = g.getDoorUpgradeCost(), dgate = g.doorFortifyGate(), dafford = g.canPay(dcost);
    const dhp = clamp((door.hp || 0) / (door.maxHp || 1) * 100, 0, 100);
    const doorCard = `<div class="side-card fort-card ${md.side === 'door' ? 'sel' : ''}">
      <div class="side-card-head"><span>🚪 ROOM DOOR</span><span class="tag ${door.broken ? 'bad' : dtier.bulletproof ? 'gold' : 'good'}">TIER ${dtier.level + 1}</span></div>
      <div class="door-name">${dtier.name}${door.broken ? ' · DESTROYED' : ''}</div>
      <div class="bar"><i style="width:${dhp}%"></i></div>
      <div class="door-meta"><span>${Math.ceil(door.hp)} / ${door.maxHp} HP</span><span>${door.broken ? 'BREACHED' : door.opened ? 'OPEN' : 'LOCKED / SHUT'}</span></div>
      <p class="hint-p">${dtier.desc}</p>
      <div class="prod-line"><span>MELEE RES <b>${Math.round((dtier.meleeRes ?? 1) * 100)}%</b></span><span>BULLET RES <b>${dtier.bulletproof ? 'IMMUNE' : Math.round((dtier.bulletRes ?? 1) * 100) + '%'}</b></span><span>BREACH RES <b>${Math.round((dtier.breachRes ?? 1) * 100)}%</b></span><span>LOOK <b>${dtier.key.toUpperCase()}${dtier.level >= 6 ? ' MK' : ''}</b></span></div>
      <div class="door-next"><small>NEXT · ${ntier.name} — ${ntier.hp} HP${ntier.bulletproof ? ' · BULLETPROOF vs all standard firearms' : ''}</small>
        <div class="btn-row">
          <button class="btn btn-primary btn-sm" data-action="door-upgrade" ${(dgate || !dafford) ? 'disabled' : ''}>UPGRADE DOOR · ${fullCostText(dcost)}</button>
          <button class="btn btn-secondary btn-sm" data-action="door-toggle" ${door.broken ? 'disabled' : ''}>${door.opened ? 'CLOSE DOOR' : 'OPEN DOOR'}</button>
          ${(!door.broken && door.hp < door.maxHp - 0.5) ? '<button class="btn btn-secondary btn-sm" data-action="door-repair">REPAIR DOOR</button>' : ''}
        </div>
        ${dgate ? `<small class="hint-p warn">${escapeHtml(dgate)}</small>` : !dafford ? '<small class="hint-p">Not enough resources.</small>' : ''}
      </div>
    </div>`;

    const walls = WALL_SIDES.map(side => {
      const info = g.getWallInfo(side); if (!info) return '';
      const { sec, tier, next, cost, gate, canAfford } = info; const hpPct = clamp(info.hpRatio * 100, 0, 100);
      const prot = tier.bulletproof ? 'BULLETPROOF vs every standard firearm' : tier.stopAt <= 0.5 ? 'No ballistic protection — every bullet penetrates' : tier.stopAt <= 1.5 ? `Handguns stop · SMG/rifle rounds pierce (class ${tier.stopAt}+)` : tier.stopAt <= 2.5 ? `Handguns, SMG &amp; rifle stop · heavy rounds pierce` : 'All standard firearms stop · breaching charges only';
      return `<div class="side-card fort-card ${md.side === side ? 'sel' : ''}">
        <div class="side-card-head"><span>🧱 ${WALL_SIDE_NAMES[side].toUpperCase()}</span><span class="tag ${sec.breached ? 'bad' : tier.bulletproof ? 'gold' : 'good'}">TIER ${tier.level}</span></div>
        <div class="door-name">${tier.name}${sec.breached ? ' · BREACHED' : ''}</div>
        <div class="bar"><i style="width:${hpPct}%"></i></div>
        <div class="door-meta"><span>${Math.ceil(sec.hp)} / ${sec.maxHp} HP</span><span>MELEE RES ${Math.round(tier.meleeRes * 100)}%</span></div>
        <p class="hint-p">${tier.desc}</p>
        <div class="prod-line"><span>BALLISTICS <b>${prot}</b></span></div>
        <div class="door-next"><small>NEXT · ${next.name} — ${next.hp} HP${next.bulletproof ? ' · BULLETPROOF' : ''}${next.stopAt > tier.stopAt && next.stopAt < 99 ? ` · stops class ${next.stopAt - 0.5} and below` : ''}</small>
          <div class="btn-row">
            <button class="btn btn-primary btn-sm" data-action="wall-upgrade" data-side="${side}" ${(gate || !canAfford) ? 'disabled' : ''}>UPGRADE · ${fullCostText(cost)}</button>
            ${(!sec.breached && sec.hp < sec.maxHp - 0.5) ? `<button class="btn btn-secondary btn-sm" data-action="wall-repair" data-side="${side}">REPAIR</button>` : ''}
          </div>
          ${gate ? `<small class="hint-p warn">${escapeHtml(gate)}</small>` : !canAfford ? '<small class="hint-p">Not enough resources.</small>' : ''}
        </div>
        ${(() => { const ps = g.portStatus(side); if (!ps) return ''; const pname = ps.port ? (FIRING_PORTS[ps.port.level - 1]?.name || 'Firing Port') : 'No firing port'; return `<div class="prod-line"><span>FIRING PORT <b>${pname}${ps.port ? ` · ${Math.ceil(ps.port.hp)}/${ps.port.maxHp} HP` : ''}</b></span></div>${ps.req && !ps.gate ? `<div class="btn-row"><button class="btn btn-secondary btn-sm" data-action="wall-port" data-side="${side}" ${ps.canAfford ? '' : 'disabled'}>${ps.port ? 'UPGRADE' : 'INSTALL'} ${ps.req.name.toUpperCase()} · ${fullCostText(ps.cost)}</button></div>` : ''}${ps.gate && !ps.info.maxed ? `<small class="hint-p warn">${escapeHtml(ps.gate)}</small>` : ''}`; })()}
      </div>`;
    }).join('');

    return `<div class="fortify-wrap">
      <p class="hint-p">Each wall section (N/E/S/W) and the door has its own material tier, health, damage state and 3D look. Stand near a wall or your door and press E to open that section. Upgrading only needs the listed resources — any tier, up to MK II, MK III and beyond.</p>
      <div class="fort-grid">${doorCard}${walls}</div>
      ${(() => { const ex = g.expansionStatus(); if (!ex) return ''; return `<div class="side-card"><div class="side-card-head"><span>🏗 BASE EXPANSION</span><span class="tag ${ex.maxed ? 'gold' : 'info'}">TIER ${ex.tier} · ${ex.info.name.toUpperCase()}</span></div><p class="hint-p">${ex.info.desc} · storage bonus +${ex.info.storageBonus} · furniture cap ${ex.info.buildCap + (ex.tier - 1) * 8} · extra sections ${ex.extraRooms}${ex.maxed ? ` / ${ex.cap}` : ''}</p>${ex.building ? `<div class="prod-line"><span>CONSTRUCTION <b>${Math.max(0, Math.ceil(ex.until - g.time))} s remaining</b></span></div>` : ex.maxed ? '<p class="hint-p">Endgame Bunker reached — maximum expansion.</p>' : `<div class="door-next"><small>NEXT · Tier ${ex.tier + 1} ${ex.nextInfo.name} — ${fullCostText(ex.cost)}</small><div class="btn-row">${ex.candidates.length ? ex.candidates.slice(0, 4).map(c => `<button class="btn btn-primary btn-sm" data-action="base-expand" data-id="${c.room.id}" ${g.canPay(ex.cost) ? '' : 'disabled'}>CLAIM ${escapeHtml(c.room.name)}</button>`).join('') : '<small class="hint-p">No unowned rooms close enough to claim.</small>'}</div></div>`}</div>`; })()}
      <div class="side-card"><div class="side-card-head"><span>🛠️ MATERIAL STOCK</span><span class="tag info">PERSISTS PER ROOM</span></div>${this._matStrip(p)}<small class="hint-p">Bullets that penetrate a wall lose damage based on its material; titanium stops every standard round. Melee strikes and explosions also damage walls in your room and rival rooms.</small></div>
    </div>`;
  }

  _researchTabBody(room, p, res, def, powered) {
    const g = this.game; const lab = room.furniture.find(f => f.type === 'research_lab');
    const st = lab ? furnitureProdStats('research_lab', lab.level) : null;
    const cards = RESEARCH_NODES.map(node => {
      const done = g.hasResearch(node.id); const gate = done ? null : g.researchGate(node.id);
      const cost = discountCostFull(node.cost, clamp(Math.max(0, g.skillFx.craftDiscount || 0), 0, 0.5));
      const afford = g.canPay(cost);
      return `<div class="research-card ${done ? 'done' : ''} ${(gate || !afford) && !done ? 'cant' : ''}">
        <div class="recipe-head"><span class="research-ico">${node.icon}</span><b>${escapeHtml(node.name)}</b>${done ? '<span class="tag good">RESEARCHED</span>' : node.req ? `<span class="recipe-cat">Requires ${escapeHtml(RESEARCH_BY_ID[node.req]?.name || node.req)}</span>` : ''}</div>
        <p class="recipe-desc">${escapeHtml(node.desc)}</p>
        <div class="recipe-stats">Unlocks: ${escapeHtml(node.unlocks || '')}</div>
        <div class="recipe-buy"><span class="recipe-cost">${fullCostText(cost)}</span>${done ? '' : `<button class="btn btn-sm ${(gate || !afford) ? 'btn-disabled' : 'btn-primary'}" data-action="research" data-id="${node.id}" ${(gate || !afford) ? 'disabled' : ''}>RESEARCH</button>`}${gate && !done ? `<small class="hint-p">${escapeHtml(gate)}</small>` : ''}</div>
      </div>`;
    }).join('');
    const collect = lab ? `<div class="bench-banner"><span class="detail-ico">🔬</span><div><b>RESEARCH DATA · ${Math.floor(lab.stock || 0)} / ${Math.round(st?.cap || 4)} STORED</b><small>+${((st?.rate || 0) * 60).toFixed(1)} RESEARCH/min · ${powered ? 'Collecting data now.' : 'NO POWER — data collection paused.'}</small></div><button class="btn btn-secondary btn-sm" data-action="furn-use" data-id="${lab.id}" ${(lab.stock || 0) < 1 ? 'disabled' : ''}>COLLECT RESEARCH</button></div>` : '';
    return `${collect}<h3 class="sec-title">RESEARCH TREE <small>spend research points, materials and currency — unlocks persist across matches</small></h3><div class="recipe-list">${cards}</div>`;
  }

  _benchTab(benchType, room, p, res, buffs, fx) {
    const g = this.game; const def = FURNITURE[benchType]; const bench = room.furniture.find(f => f.type === benchType);
    if (!bench || !def) return '<p class="hint-p">This bench is not built in your room.</p>';
    const powered = def.power <= 0 || !!room.powered?.[bench.id];
    const st = furnitureStats(benchType, bench.level);
    const yMult = Math.max(1, st.yieldMult || 1) * (1 + Math.max(0, g.ownBuffs.prodBonus || 0));
    const head = `<div class="bench-banner"><span class="detail-ico">${def.icon}</span><div><b>${def.name.toUpperCase()} · ${furnitureTierName(benchType, bench.level).toUpperCase()}</b><small>${def.desc} ${def.power > 0 ? `Draws ${def.power} power.` : 'No power needed.'} · Yield ×${Math.round(yMult * 10) / 10} · ${furnitureLevelText(benchType, bench.level)}</small></div><span class="tag ${powered ? 'good' : 'bad'}">${powered ? 'ONLINE' : 'NO POWER'}</span></div>`;
    const recipes = BENCH_RECIPES[benchType] || [];
    let body = '';
    if (benchType === 'research_lab') body += this._researchTabBody(room, p, res, def, powered);
    if (benchType === 'fab_bench' || benchType === 'fab_facility') { const fac = room.furniture.find(f => f.type === 'fab_facility'); if (fac && benchType === 'fab_bench') { const fs = furnitureProdStats('fab_facility', fac.level); body += `<div class="bench-banner"><span class="detail-ico">🛰</span><div><b>FABRICATION FACILITY · ${Math.floor(fac.stock || 0)} / ${Math.round(fs.cap)} TITANIUM STORED</b><small>Auto-produces titanium plates at ${(fs.rate * 60).toFixed(2)}/min while powered.</small></div></div>`; } }
    if (recipes.length) {
      body += `<h3 class="sec-title">RECIPES <small>costs use currency + materials · output scales with bench tier</small></h3><div class="recipe-list">${recipes.map((r, idx) => {
        const cost = discountCostFull(r.cost, clamp(Math.max(0, g.skillFx.craftDiscount || 0), 0, 0.5));
        const afford = g.canPay(cost);
        const rGate = !powered ? `Needs ${def.power} power — start a generator.` : (r.research && !g.hasResearch(r.research)) ? `Requires ${RESEARCH_BY_ID[r.research]?.name || r.research} research.` : null;
        const locked = !!rGate;
        return `<div class="recipe ${locked ? 'locked' : ''} ${(!afford || locked) ? 'cant' : ''}">
          <div class="recipe-main"><div class="recipe-head"><b>${escapeHtml(r.name)}</b>${r.research ? `<span class="recipe-cat">${escapeHtml(RESEARCH_BY_ID[r.research]?.name || r.research)}</span>` : ''}</div><p class="recipe-desc">${escapeHtml(r.desc)}</p><div class="recipe-stats">→ ${escapeHtml(outputText(r.out))}${yMult > 1.01 ? ` · ×${Math.round(yMult * 10) / 10} output` : ''}</div></div>
          <div class="recipe-buy"><span class="recipe-cost">${fullCostText(cost)}</span><button class="btn btn-sm ${(locked || !afford) ? 'btn-disabled' : 'btn-primary'}" data-action="bench-craft" data-bench="${benchType}" data-idx="${idx}" ${(locked || !afford) ? 'disabled' : ''}>${locked ? 'LOCKED' : afford ? 'CRAFT' : 'NEED RESOURCES'}</button>${rGate ? `<small class="hint-p">${escapeHtml(rGate)}</small>` : ''}</div>
        </div>`;
      }).join('')}</div>`;
    }
    if (benchType === 'trade_terminal') body += `<p class="hint-p">Trade raw scrap and processed plates for GASH and GOLD, or buy materials with currency. Every trade consumes or produces real resources and scales with the terminal tier.</p>`;
    return head + body;
  }

  _roomTabLegacy(room, p, res, buffs, fx, md) {
    const g = this.game, now = g.time;
    const selSlot = md.selectedSlot ?? 0;
    const selItem = room.slotItems[selSlot];
    const moveItem = md.moveItem ? room.furniture.find(f => f.id === md.moveItem) : null;

    // ----- slot grid
    const slotsHtml = room.slotItems.map((item, i) => {
      const isSel = i === selSlot;
      const isMoveTarget = moveItem && !item && i !== moveItem.slot;
      if (!item) return `<button class="slot-card empty ${isSel ? 'sel' : ''} ${isMoveTarget ? 'move-target' : ''}" data-action="slot-select" data-slot="${i}"><span class="slot-num">${SLOT_NAMES[i]}</span><span class="slot-plus">+</span><small>${isMoveTarget ? 'MOVE HERE' : 'EMPTY SLOT'}</small></button>`;
      const def = FURNITURE[item.type]; const tag = this.itemTag(item, room);
      return `<button class="slot-card filled ${isSel ? 'sel' : ''}" data-action="slot-select" data-slot="${i}">
        <span class="slot-num">${SLOT_NAMES[i]}</span>
        <span class="slot-ico">${def.icon}</span>
        <b>${def.name}</b>
        <span class="slot-meta"><span class="lv-chip">LV ${item.level}${item.level >= 3 ? ' ★' : ''}</span><span class="tag ${tag.cls}">${tag.text}</span></span>
      </button>`;
    }).join('');

    // ----- selected detail
    let detail = '';
    if (moveItem) {
      detail = `<div class="move-note"><b>MOVING: ${FURNITURE[moveItem.type].icon} ${escapeHtml(FURNITURE[moveItem.type].name)} (Lv ${moveItem.level})</b><span>Pick an empty slot above, or cancel.</span><button class="btn btn-sm btn-ghost" data-action="furn-move-cancel" data-id="${moveItem.id}">CANCEL</button></div>`;
    }
    if (selItem) {
      const def = FURNITURE[selItem.type]; const lv = selItem.level; const lvDef = def.levels[lv - 1]; const nextLv = lv < 3 ? def.levels[lv] : null;
      const tag = this.itemTag(selItem, room); const cost = nextLv ? g.getUpgradeCost(selItem) : null; const affordUp = cost && canAfford(res, cost);
      const maxDura = selItem.durability; const st = selItem.level;
      detail += `<div class="detail-card">
        <div class="detail-head"><span class="detail-ico">${def.icon}</span><div><h3>${def.name} <small>LV ${lv}/3</small></h3><span class="tag ${tag.cls}">${tag.text}</span></div><span class="detail-key">SLOT ${selSlot + 1} · ${SLOT_NAMES[selSlot]}</span></div>
        <p class="detail-desc">${def.desc}</p>
        <div class="lvl-row"><div class="lvl-box cur"><small>ACTIVE · LV ${lv}</small><span>${lvDef.text}</span></div>${nextLv ? `<div class="lvl-box next"><small>NEXT · LV ${lv + 1}</small><span>${nextLv.text}</span></div>` : '<div class="lvl-box maxed"><small>MAX LEVEL</small><span>Fully upgraded.</span></div>'}</div>
        <div class="use-note"><b>Use (E):</b> ${def.activeDesc}${def.power > 0 ? ` <em>Draws ${def.power} power.</em>` : ''}</div>
        <div class="detail-actions">
          ${nextLv ? `<button class="btn btn-primary btn-sm" data-action="furn-upgrade" data-id="${selItem.id}" ${affordUp ? '' : 'disabled'}>UPGRADE → LV ${lv + 1} · ${costText(cost)}</button>` : '<span class="maxed-tag">MAX LEVEL</span>'}
          <button class="btn btn-secondary btn-sm" data-action="furn-use" data-id="${selItem.id}">USE</button>
          <button class="btn btn-ghost btn-sm" data-action="furn-rotate" data-id="${selItem.id}">ROTATE</button>
          <button class="btn btn-ghost btn-sm" data-action="furn-move" data-id="${selItem.id}">MOVE</button>
          <button class="btn btn-ghost btn-sm danger" data-action="furn-dismantle" data-id="${selItem.id}">DISMANTLE</button>
        </div>
        ${nextLv && !affordUp ? '<small class="hint-p">Not enough resources for the next level yet. Scavenge, loot rivals, or collect from storage.</small>' : ''}
      </div>`;
    } else {
      detail += `<div class="detail-card build-card-wrap">
        <div class="detail-head"><span class="detail-ico">＋</span><div><h3>BUILD &amp; PLACE FREELY <small>${room.slotItems.filter(Boolean).length}/6 used</small></h3></div></div>
        <p class="detail-desc">Pick a piece to enter placement mode: move it anywhere on your room floor, rotate it freely, check the green/red ghost, then confirm. Every piece is interactive, gives a passive buff, and upgrades twice (three levels).</p>
        <div class="build-list">${FURNITURE_ORDER.map(type => {
          const def = FURNITURE[type]; const cost = g.getBuildCost(type); const afford = canAfford(res, cost);
          return `<button class="build-card ${afford ? '' : 'cant'}" data-action="build" data-type="${type}" ${afford ? '' : 'disabled'}>
            <span class="bc-ico">${def.icon}</span>
            <span class="bc-main"><b>${def.name}</b><small>${def.desc}</small><em>Lv1: ${def.levels[0].text}${def.power > 0 ? ` · needs ${def.power} power` : ''}</em></span>
            <span class="bc-cost">${costText(cost)}</span>
          </button>`;
        }).join('')}</div>
      </div>`;
    }

    // ----- right column: door, power, buffs, defenses
    const door = room.door; const doorLvl = door?.level ?? 0; const nextDoor = doorLvl < 5 ? DOOR_LEVELS[doorLvl + 1] : null; const doorCost = g.getDoorUpgradeCost(); const affordDoor = doorCost && canAfford(res, doorCost);
    const doorCard = `<div class="side-card">
      <div class="side-card-head"><span>🚪 ROOM DOOR</span><span class="tag ${door?.broken ? 'bad' : doorLvl >= 5 ? 'gold' : 'good'}">${doorLvl >= 5 ? 'MAX LEVEL' : `LV ${doorLvl + 1}/6`}</span></div>
      <div class="door-name">${DOOR_LEVELS[doorLvl].name}${door?.broken ? ' · BREACHED' : ''}</div>
      <div class="bar"><i style="width:${clamp((door?.hp || 0) / (door?.maxHp || 1) * 100, 0, 100)}%"></i></div>
      <div class="door-meta"><span>${door ? `${Math.ceil(door.hp)} / ${door.maxHp} HP` : ''}</span><span>${door?.opened ? 'OPEN' : 'SHUT'}</span></div>
      ${nextDoor ? `<div class="door-next"><small>NEXT · ${nextDoor.name} (${nextDoor.hp} base HP)</small><button class="btn btn-primary btn-sm" data-action="door-upgrade" ${affordDoor ? '' : 'disabled'}>UPGRADE DOOR · ${costText(doorCost)}</button></div>` : '<div class="door-next"><small>Fortress Gate — the strongest door in the building.</small></div>'}
      ${!affordDoor && nextDoor ? '<small class="hint-p">Not enough resources.</small>' : ''}
      <small class="hint-p">${fx.doorHp ? `Skill bonus: door strength +${Math.round(fx.doorHp * 100)}%. ` : ''}Enemies must break this door to raid you. Steel Barricades add HP and let you patch damage; Reinforced Lock and above slow raiders down.</small>
    </div>`;

    const cap = Math.round(buffs.powerCap || 0), used = buffs.powerUsed || 0, left = buffs.powerLeft || 0;
    const gens = room.furniture.filter(f => f.type === 'generator');
    const genText = !gens.length ? 'No generator built. Powered stations stay offline.' : buffs.generatorSabotaged ? 'Generator SABOTAGED — interact with it to repair (22 GASH · 8 GOLD · 4 ELECTRIC).' : buffs.genOn ? `Generator running — adds +${(buffs.genRate || 0).toFixed(2)} ELECTRIC/s and +${((buffs.genRate || 0) * 0.5).toFixed(2)} SCRAP/s.` : 'Generator switched OFF — interact to start it.';
    const powerCard = `<div class="side-card">
      <div class="side-card-head"><span>⚡ POWER GRID</span><span class="tag ${used > cap ? 'bad' : buffs.genOn ? 'good' : 'off'}">${used} / ${cap} USED</span></div>
      <div class="bar power"><i style="width:${cap ? clamp(used / cap * 100, 0, 100) : 0}%"></i></div>
      <div class="door-meta"><span>${left} power free</span><span>Priority: turret → security → medical</span></div>
      <p class="power-text ${buffs.generatorSabotaged ? 'bad' : buffs.genOn ? '' : 'dim'}">${genText}</p>
      ${gens.length ? `<small class="hint-p">ELECTRIC reserve: ${res.electric}. Generator upgrades add capacity and output.${fx.powerCap ? ` Skill bonus: +${fx.powerCap} capacity.` : ''}</small>` : ''}
    </div>`;

    const buffsList = this._buffList(buffs);
    const buffCard = `<div class="side-card">
      <div class="side-card-head"><span>✦ ROOM BUFFS</span><span class="tag info">${buffsList.length} ACTIVE</span></div>
      ${buffsList.length ? `<ul class="buff-list">${buffsList.map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : '<p class="hint-p">No furniture buffs yet. Build a bed, stove, storage or workstation to start stacking bonuses.</p>'}
      ${Object.keys(fx).length ? '<small class="hint-p">Skill-tree bonuses apply on top of these room buffs.</small>' : ''}
    </div>`;

    const defTypes = ['generator', 'turret', 'trap', 'security', 'barricade', 'med_station'];
    const defs = room.furniture.filter(f => defTypes.includes(f.type));
    const defRows = defs.map(item => {
      const def = FURNITURE[item.type]; const tag = this.itemTag(item, room);
      return `<div class="def-row"><span class="def-ico">${def.icon}</span><div><b>${def.name} <small>LV ${item.level}</small></b><small>${def.levels[item.level - 1].text}</small></div><span class="tag ${tag.cls}">${tag.text}</span></div>`;
    }).join('');
    const defenseCard = `<div class="side-card">
      <div class="side-card-head"><span>⛨ DEFENSES INSIDE</span><span class="tag ${defs.length ? 'good' : 'off'}">${defs.length} INSTALLED</span></div>
      ${defs.length ? defRows : '<p class="hint-p">No defences installed. Sentry Turrets shoot intruders who enter your room, Bear Traps snap and slow raiders, Security Console scans the building and sounds an alarm, Steel Barricades toughen and repair the door, Medical Station treats wounds, Generator powers it all.</p>'}
      <small class="hint-p">Defences only act while you are away too: turrets and traps fire at any intruder inside your room.</small>
    </div>`;

    return `<div class="room-grid">
      <div class="room-left">
        <h3 class="sec-title">FURNITURE SLOTS <small>all interactive · all upgradable</small></h3>
        <div class="slot-grid">${slotsHtml}</div>
        ${detail}
      </div>
      <aside class="room-right">${doorCard}${powerCard}${buffCard}${defenseCard}</aside>
    </div>`;
  }

  _activeWeaponHeader(p, kind, res) {
    const g = this.game, w = p.weapons[p.activeSlot];
    const def = w ? WEAPONS[w.defId] : null;
    const wantMelee = kind === 'melee';
    if (!w || !!def.melee !== wantMelee) {
      return `<div class="aw-card none"><div><small>ACTIVE WEAPON</small><b>${w ? escapeHtml((w.trait ? '' : '') + def.name) + ' (equipped)' : 'Bare Knuckles'}</b><p class="hint-p">${wantMelee ? 'Equip a melee weapon in a quick slot (keys 1–4) to reinforce or repair it here.' : 'Equip a firearm in a quick slot (keys 1–4) to tune, repair or modify it here.'}</p></div></div>`;
    }
    const st = getWeaponStats(w, g.skillFx); const r = RARITY[w.rarity] || RARITY[1];
    const durMax = w.durabilityMax || st.durabilityMax; const durPct = clamp((w.durability || 0) / durMax * 100, 0, 100); const missing = durMax - (w.durability || 0);
    const upgCost = g.weaponUpgradeCost(w.upgrade || 0); const affordUp = g.canPay(upgCost);
    const trait = w.trait && TRAITS[w.trait] ? `<span class="trait-chip" title="${escapeHtml(TRAITS[w.trait].desc)}">${escapeHtml(w.trait)}</span>` : '';
    const lines = [];
    if (wantMelee) {
      lines.push(`<span>DMG <b>${Math.round(st.dmg)}</b></span><span>Rate <b>${st.rate.toFixed(2)}s</b></span><span>Range <b>${st.range} m</b></span><span>Weight <b>${st.weight} kg</b></span>${st.pen ? `<span>Pen <b>${Math.round(st.pen * 100)}%</b></span>` : ''}${st.backstab ? `<span>Backstab <b>×${st.backstab}</b></span>` : ''}`);
    } else {
      lines.push(`<span>DMG <b>${Math.round(st.dmg)}${def.pellets ? `×${def.pellets}` : ''}</b></span><span>Mag <b>${w.mag ?? '—'}/${st.mag}</b></span><span>Ammo <b>${AMMO[def.ammo]?.short || '—'} (${p.ammo[def.ammo] || 0})</b></span><span>Reload <b>${st.reload.toFixed(2)}s</b></span><span>Spread <b>${st.spread.toFixed(1)}°</b></span><span>Range <b>${Math.round(st.range)} m</b></span>`);
    }
    return `<div class="aw-card" style="--rc:${r.color}">
      <div class="aw-head"><span class="rarity-tag" style="color:${r.color}">${r.name.toUpperCase()}</span><b>${escapeHtml(def.name)}${w.upgrade ? ` +${w.upgrade}` : ''}</b>${trait}<span class="wc-slot">${CATEGORY_NAMES[def.cat] || ''} · SLOT ${p.activeSlot + 1}</span></div>
      <div class="aw-stats">${lines.join('')}</div>
      <div class="wcard-dura"><div class="bar thin"><i style="width:${durPct}%"></i></div><small>Durability ${Math.round(w.durability || 0)}/${durMax}${(w.durability || 0) <= 0 ? ' · BROKEN' : st.worn ? ' · WORN: +25% spread, slower reload' : ''}</small></div>
      <div class="detail-actions">
        <button class="btn btn-primary btn-sm" data-action="reinforce-weapon" ${affordUp ? '' : 'disabled'}>REINFORCE → +${(w.upgrade || 0) + 1} · ${fullCostText(upgCost)}</button>
        <button class="btn btn-secondary btn-sm" data-action="repair-weapon" ${missing < 0.5 ? 'disabled' : ''}>REPAIR WEAPON</button>
        <small class="hint-p">Reinforcement is uncapped: every level DOUBLES damage, tightens spread/reload, raises durability and fits a new visual package. Repair restores durability.</small>
      </div>
    </div>`;
  }

  _recipeCard(def, stationType, res, buffs, fx) {
    const g = this.game;
    const bench = stationType === 'melee' ? 'melee_bench' : 'armory';
    const lvl = g.stationLevel(bench); const need = def.tierReq || 1; const lvlOk = need <= lvl;
    const skillOk = !def.skillReq || this.profile.skills.unlocked.includes(def.skillReq);
    const cost = g.craftCost(def.craft); const afford = canAfford(res, cost); const r = RARITY[def.rarity];
    const why = !lvlOk ? `Needs workstation Lv ${need}` : !skillOk ? `Needs skill: ${SKILL_NODES[def.skillReq]?.name || def.skillReq}` : !afford ? 'Not enough resources' : '';
    const locked = !lvlOk || !skillOk;
    const stats = def.melee
      ? `DMG ${def.dmg} · Speed ${def.rate}s · Range ${def.range}m · Weight ${def.weight}kg${def.pen ? ` · Pen ${Math.round(def.pen * 100)}%` : ''}${def.backstab ? ` · Backstab ×${def.backstab}` : ''}`
      : `DMG ${def.dmg}${def.pellets ? `×${def.pellets}` : ''} · Mag ${def.mag} · Reload ${def.reload}s · Range ${def.range}m · Weight ${def.weight}kg · ${AMMO[def.ammo]?.short || ''}`;
    const traitHint = r.trait ? ` · rolls ${r.name} trait` : '';
    return `<div class="recipe ${locked ? 'locked' : ''} ${afford && !locked ? '' : 'cant'}" style="--rc:${r.color}">
      <div class="recipe-main">
        <div class="recipe-head"><span class="rarity-tag" style="color:${r.color}">${r.name.toUpperCase()}</span><b>${escapeHtml(def.name)}</b><span class="recipe-cat">${CATEGORY_NAMES[def.cat] || ''}${need > 1 ? ` · Workstation Lv ${need}` : ''}${def.skillReq ? ` · ${SKILL_NODES[def.skillReq]?.name || def.skillReq}` : ''}</span></div>
        <p class="recipe-desc">${escapeHtml(def.desc)}</p>
        <div class="recipe-stats">${stats}${traitHint}</div>
      </div>
      <div class="recipe-buy"><span class="recipe-cost">${costText(cost)}</span><button class="btn btn-sm ${locked || !afford ? 'btn-disabled' : 'btn-primary'}" data-action="craft-weapon" data-station="${stationType}" data-id="${def.id}" ${locked || !afford ? 'disabled' : ''}>${locked ? 'LOCKED' : afford ? 'CRAFT' : 'NEED RESOURCES'}</button>${why ? `<small class="hint-p">${escapeHtml(why)}</small>` : ''}</div>
    </div>`;
  }

  _meleeTab(room, p, res, buffs, fx) {
    const g = this.game; const lvl = g.stationLevel('melee_bench'); const item = room.furniture.find(f => f.type === 'melee_bench');
    const recipes = WEAPON_LIST.filter(d => d.station === 'melee' && d.craft);
    const benchNote = `<div class="bench-banner"><span class="detail-ico">🔨</span><div><b>MELEE WORKSTATION · LV ${item?.level || 1}</b><small>Effective tier: ${lvl}${fx.craftTierBoost ? ` (includes +${fx.craftTierBoost} from Master Smith)` : ''} · Bench bonus: +${Math.round((buffs.meleeMult || 0) * 100)}% melee damage · Upgrading the bench unlocks higher-tier recipes (Lv2 / Lv3).</small></div></div>`;
    return `${benchNote}
      <h3 class="sec-title">ACTIVE MELEE WEAPON</h3>
      ${this._activeWeaponHeader(p, 'melee', res)}
      <h3 class="sec-title">CRAFT MELEE WEAPONS <small>crafted weapons enter an empty quick slot, or your pack when full</small></h3>
      <div class="recipe-list">${recipes.map(d => this._recipeCard(d, 'melee', res, buffs, fx)).join('')}</div>`;
  }

  _armoryTab(room, p, res, buffs, fx) {
    const g = this.game; const lvl = g.stationLevel('armory'); const item = room.furniture.find(f => f.type === 'armory');
    const recipes = WEAPON_LIST.filter(d => d.station === 'armory' && d.craft);
    const w = p.weapons[p.activeSlot]; const wDef = w ? WEAPONS[w.defId] : null; const isGun = w && wDef && !wDef.melee;
    const benchNote = `<div class="bench-banner"><span class="detail-ico">🔫</span><div><b>FIREARMS ARMORY · LV ${item?.level || 1}</b><small>Effective tier: ${lvl}${fx.craftTierBoost ? ` (includes +${fx.craftTierBoost} from Master Smith)` : ''} · Reload +${Math.round((buffs.reloadSpeed || 0) * 100)}% · Ammo crafts +${Math.round(((buffs.ammoYield || 0) + (fx.ammoYield || 0)) * 100)}% · Upgrading unlocks higher-tier guns, ammo and mods.</small></div></div>`;

    // ----- mods
    let modsHtml = '<p class="hint-p">Equip a firearm to fit, swap or remove modifications.</p>';
    if (isGun) {
      const st = getWeaponStats(w, g.skillFx); const slots = st.slots; const used = (w.mods || []).length;
      const disc = clamp(Math.max(0, (fx.modDiscount || 0) + (fx.craftDiscount || 0)), 0, 0.6);
      const rows = Object.entries(ATTACHMENTS).map(([id, att]) => {
        const fits = att.cats.includes(wDef.cat); const installed = (w.mods || []).includes(id);
        const cost = discountCost(att.cost, disc); const afford = canAfford(res, cost);
        let btn;
        if (installed) btn = `<button class="btn btn-sm btn-ghost danger" data-action="remove-mod" data-id="${id}">REMOVE</button>`;
        else if (!fits) btn = '<span class="tag off">DOES NOT FIT</span>';
        else if (used >= slots) btn = '<button class="btn btn-sm btn-disabled" disabled>NO FREE SLOT</button>';
        else btn = `<button class="btn btn-sm ${afford ? 'btn-primary' : 'btn-disabled'}" data-action="install-mod" data-id="${id}" ${afford ? '' : 'disabled'}>INSTALL</button>`;
        return `<div class="mod-item ${installed ? 'installed' : ''} ${fits ? '' : 'nofit'}"><span class="mod-ico">${att.icon}</span><div class="mod-main"><b>${att.name}</b><small>${att.desc}</small><em>${att.cats.map(c => CATEGORY_NAMES[c] || c).join(', ')}</em></div><div class="mod-buy"><span class="recipe-cost">${costText(cost)}</span>${btn}</div></div>`;
      }).join('');
      modsHtml = `<div class="mods-head"><span>Slots <b>${used} / ${slots}</b> on ${escapeHtml(wDef.name)}</span><small>${fx.modSlots ? `+${fx.modSlots} slot${fx.modSlots > 1 ? 's' : ''} from Armory skills · ` : ''}Rarity adds slots: Rare +1 · Epic/Legendary +2 · Mythic +3</small></div><div class="mod-list">${rows}</div>`;
    }

    // ----- ammo
    const ammoRows = Object.keys(AMMO).map(type => {
      const am = AMMO[type]; const need = AMMO_TIER[type] || 1; const lvlOk = need <= lvl && need < 90;
      const cost = g.craftCost(am.cost); const afford = canAfford(res, cost);
      const yld = Math.round(am.pack * (1 + Math.max(0, buffs.ammoYield || 0) + Math.max(0, fx.ammoYield || 0)));
      const owned = p.ammo[type] || 0;
      let btn;
      if (need >= 90) btn = '<span class="tag off">LOOT ONLY</span>';
      else btn = `<button class="btn btn-sm ${lvlOk && afford ? 'btn-primary' : 'btn-disabled'}" data-action="craft-ammo" data-type="${type}" ${lvlOk && afford ? '' : 'disabled'}>CRAFT ×${yld}</button>`;
      return `<div class="ammo-item ${lvlOk ? '' : 'locked'}"><span class="ammo-dot" style="background:${am.color}"></span><div class="ammo-main"><b>${am.name}</b><small>Owned ${owned}${need < 90 ? ` · Armory Lv ${need}` : ' · cannot be crafted'}</small></div><div class="ammo-buy"><span class="recipe-cost">${costText(cost)}</span>${btn}</div></div>`;
    }).join('');

    return `${benchNote}
      ${this._armourSection(p)}
      <h3 class="sec-title">ACTIVE FIREARM</h3>
      ${this._activeWeaponHeader(p, 'armory', res)}
      <h3 class="sec-title">MODIFICATIONS <small>fit attachments to the active firearm</small></h3>
      ${modsHtml}
      <h3 class="sec-title">AMMUNITION BENCH <small>yields include armory + skill bonuses</small></h3>
      <div class="ammo-list">${ammoRows}</div>
      <h3 class="sec-title">CRAFT FIREARMS <small>all rarities listed; higher tiers need an upgraded armory</small></h3>
      <div class="recipe-list">${recipes.map(d => this._recipeCard(d, 'armory', res, buffs, fx)).join('')}</div>`;
  }

  _armourSection(p) {
    const g = this.game;
    const selfCost = g.armourSelfCost(); const selfFull = (p.armor || 0) >= p.maxArmor - 0.5;
    const guardCost = g.armourGuardsCost();
    const guards = (g.staff || []).filter(s => s.alive && s.kind === 'guard');
    const need = guards.filter(s => (s.armor || 0) < s.maxArmor - 0.5).length;
    let guardNote = '';
    if (!guards.length) guardNote = '<small class="hint-p">No guards hired yet. Hire guards at the Recruitment Desk.</small>';
    else if (!need) guardNote = '<small class="hint-p">All guards are fully armoured.</small>';
    else if (guardCost && !g.canPay(guardCost)) guardNote = '<small class="hint-p">Not enough resources.</small>';
    return `<h3 class="sec-title">ARMOUR STATION <small>strap plates on yourself and your guards</small></h3>
      <div class="med-grid">
        <div class="side-card">
          <div class="side-card-head"><span>🛡 ARMOUR YOURSELF</span><span class="tag info">${Math.round(p.armor || 0)} / ${Math.round(p.maxArmor || 50)}</span></div>
          <p class="hint-p">Adds 25 armour. Armour absorbs 65% of incoming damage until it breaks.</p>
          <div class="med-craft"><span class="recipe-cost">${fullCostText(selfCost)} → +25 ARMOUR</span><button class="btn btn-primary btn-sm" data-action="armour-self" ${(selfFull || !g.canPay(selfCost)) ? 'disabled' : ''}>ARMOUR ME</button></div>
          ${selfFull ? '<small class="hint-p">Your armour is full.</small>' : !g.canPay(selfCost) ? '<small class="hint-p">Not enough resources.</small>' : ''}
        </div>
        <div class="side-card">
          <div class="side-card-head"><span>⛨ ARMOUR YOUR GUARDS</span><span class="tag info">${guards.length} GUARD${guards.length === 1 ? '' : 'S'}</span></div>
          <p class="hint-p">Adds 25 armour to each guard who needs it. Armoured guards wear heavier plates.</p>
          <div class="med-craft"><span class="recipe-cost">${guardCost ? `${fullCostText(guardCost)} → +25 FOR ${need} GUARD${need === 1 ? '' : 'S'}` : '—'}</span><button class="btn btn-primary btn-sm" data-action="armour-guards" ${(!guardCost || !g.canPay(guardCost)) ? 'disabled' : ''}>ARMOUR GUARDS</button></div>
          ${guardNote}
        </div>
      </div>`;
  }

  _medicalTab(room, p, res, buffs, fx) {
    const g = this.game; const item = room.furniture.find(f => f.type === 'med_station'); const tag = this.itemTag(item, room);
    const cd = Math.max(0, (item.cooldownUntil || 0) - g.time);
    const cost = { gash: 16, gold: 7, electric: 3 }; const afford = canAfford(res, cost);
    const yieldN = Math.max(1, Math.round(Math.pow(2, item.level - 1)));
    return `<div class="bench-banner"><span class="detail-ico">🩹</span><div><b>MEDICAL STATION · ${furnitureTierName('med_station', item.level)}</b><small>${furnitureLevelText('med_station', item.level)}. Uses 1 power. Stand next to it and press E / USE to treat wounds. Craft medkits here; output doubles every tier.</small></div></div>
      <div class="med-grid">
        <div class="side-card">
          <div class="side-card-head"><span>STATION STATUS</span><span class="tag ${tag.cls}">${tag.text}</span></div>
          <div class="med-rows">
            <div><small>TREAT HEAL</small><b>${Math.round((buffs.treatHp || 30) * (1 + Math.max(0, buffs.healRate || 0) + Math.max(0, fx.healRate || 0)))} HP</b></div>
            <div><small>COOLDOWN</small><b>${buffs.treatCooldown || 40} s${cd > 0 ? ` · ${Math.ceil(cd)} s left` : ''}</b></div>
            <div><small>HEALING BONUS</small><b>+${Math.round(((buffs.healRate || 0) + (fx.healRate || 0)) * 100)}%</b></div>
            <div><small>YOUR HEALTH</small><b>${Math.ceil(p.health)} / ${Math.round(p.maxHealth)}</b></div>
          </div>
        </div>
        <div class="side-card">
          <div class="side-card-head"><span>MEDKIT CRAFTING</span><span class="tag info">${p.medkits} CARRIED</span></div>
          <p class="hint-p">A medkit heals 42 HP × your healing bonus (${Math.round(42 * (1 + (buffs.healRate || 0) + (fx.healRate || 0)))} HP). This station crafts ${yieldN} per batch.</p>
          <div class="med-craft"><span class="recipe-cost">${costText(cost)} → ${yieldN} MEDKIT${yieldN > 1 ? 'S' : ''}</span><button class="btn btn-primary btn-sm" data-action="craft-medkit" ${afford ? '' : 'disabled'}>CRAFT MEDKIT</button></div>
          ${!afford ? '<small class="hint-p">Not enough resources.</small>' : ''}
        </div>
      </div>
      <p class="hint-p">Upgrade the Medical Station in the ROOM tab to raise healing %, treat HP and lower the cooldown. A Generator must run for the station to work.</p>`;
  }

  // ---------- DEATH ----------
  _deathHTML(d) {
    const g = this.game, s = d.stats || g.stats; const total = (g.matchOpts?.npcCount || g.npcs.length) + 1;
    const acc = s.shotsFired ? Math.round(s.shotsHit / s.shotsFired * 100) : 0;
    const el = (s.eliminations || []).slice().reverse().map(e => `<li><span>${fmtTime(e.time)}</span><b>${escapeHtml(e.name)}</b><em>${escapeHtml(e.weapon || '')}${e.headshot ? ' · HEADSHOT' : ''}</em></li>`).join('') || '<li class="empty-li">No survivors eliminated.</li>';
    const living = (d.living || []).map(n => `<li><span class="dot-red"></span><b>${escapeHtml(n.name)}</b><em>${escapeHtml(n.personality)} · ${n.kills} elimination${n.kills === 1 ? '' : 's'}</em></li>`).join('') || '<li class="empty-li">Nobody left standing.</li>';
    const statCard = (label, value) => `<div class="stat-card"><small>${label}</small><b>${value}</b></div>`;
    return `<div class="modal-backdrop dark death-backdrop"><div class="modal-card death-card" role="dialog" aria-modal="true">
      <div class="death-head">
        <span class="death-kicker">${escapeHtml(d.map?.name?.toUpperCase() || '')} · PHASE ${d.phase || 1} · ${escapeHtml(d.map?.subtitle?.toUpperCase() || '')}</span>
        <h1>YOU ARE DEAD</h1>
        <p>${escapeHtml(d.killer || 'The building')} eliminated you. You placed <b>#${d.placement || total}</b> of ${total} survivors. ${(d.lives || 1) > 1 ? `You used all ${d.lives} lives.` : 'One life — no second chances.'}</p>
      </div>
      <div class="stat-grid">
        ${statCard('SURVIVED', fmtTime(d.time || 0))}${statCard('ELIMINATIONS', s.kills)}${statCard('HEADSHOTS', s.headshots)}${statCard('ACCURACY', acc + '%')}
        ${statCard('DAMAGE DEALT', Math.round(s.damageDealt))}${statCard('DOORS BREACHED', s.doorBreaches)}${statCard('ROOMS RAIDED', s.roomsRaided)}${statCard('FURNITURE BUILT', s.furnitureBuilt)}
      </div>
      <div class="death-two">
        <div><h4>YOUR ELIMINATIONS</h4><ul class="death-list">${el}</ul></div>
        <div><h4>STILL STANDING</h4><ul class="death-list living">${living}</ul></div>
      </div>
      <div class="death-note">Skill points earned this match are saved. Spectate to watch how the building ends.</div>
      <div class="modal-btns"><button class="btn btn-primary" data-action="death-spectate">SPECTATE SURVIVORS</button><button class="btn btn-secondary" data-action="death-restart">NEW MATCH</button><button class="btn btn-ghost" data-action="death-menu">MAIN MENU</button></div>
    </div></div>`;
  }

  // ---------- END ----------
  _endHTML(d) {
    const g = this.game; const s = d.stats || g.stats;
    const acc = Math.round((d.accuracy || 0) * 100);
    const total = g.npcs.length + 1;
    const statCard = (label, value) => `<div class="stat-card"><small>${label}</small><b>${value}</b></div>`;
    const el = (s.eliminations || []).slice().reverse().map(e => `<li><span>${fmtTime(e.time)}</span><b>${escapeHtml(e.name)}</b><em>${escapeHtml(e.weapon || '')}${e.headshot ? ' · HEADSHOT' : ''}</em></li>`).join('') || '<li class="empty-li">No eliminations this match.</li>';
    const npcs = (d.npcs || []).map(n => `<li class="npc-li ${n.alive ? 'alive' : 'dead'}"><span class="npc-state">${n.alive ? 'ALIVE' : 'DEAD'}</span><b>${escapeHtml(n.name)}</b><em>${escapeHtml(n.personality)} · ${n.kills} elim · ${escapeHtml(n.weapon || '')}</em></li>`).join('');
    const kicker = d.won ? 'VICTORY · LAST SURVIVOR STANDING' : 'DEFEAT · THE BUILDING KEEPS ITS SURVIVORS';
    const title = d.won ? 'LAST MAN STANDING' : 'ELIMINATED';
    const sub = d.won ? `You outbuilt, outfought and outlasted ${total - 1} other survivors.` : (d.winnerName ? `${escapeHtml(d.winnerName)} is the last survivor standing.` : `${escapeHtml(d.killer || 'The building')} ended your run.`) + ` You placed #${d.placement || total} of ${total}.`;
    return `<div class="modal-backdrop dark end-backdrop"><div class="modal-card end-card ${d.won ? 'won' : 'lost'}" role="dialog" aria-modal="true">
      <div class="end-head"><span class="end-kicker">${kicker}</span><h1>${title}</h1><p>${sub}</p><span class="end-map">${escapeHtml(d.map?.name || '')} · ${escapeHtml(d.map?.subtitle || '')} · ${escapeHtml((d.difficulty?.name || 'Survivor').toUpperCase())} · ${fmtTime(d.matchTime || d.time || 0)} elapsed</span></div>
      <div class="stat-grid">
        ${statCard('SURVIVAL TIME', fmtTime(d.time || 0))}${statCard('PLACEMENT', '#' + (d.placement || total))}${statCard('ELIMINATIONS', s.kills)}${statCard('HEADSHOTS', s.headshots)}
        ${statCard('ACCURACY', acc + '%')}${statCard('DAMAGE DEALT', Math.round(s.damageDealt))}${statCard('RESOURCES GATHERED', Math.round(s.resourcesGathered))}${statCard('RESOURCES STOLEN', Math.round(s.resourcesStolen))}
        ${statCard('FURNITURE BUILT', s.furnitureBuilt)}${statCard('UPGRADES', s.upgrades)}${statCard('ITEMS CRAFTED', s.itemsCrafted)}${statCard('DOORS BREACHED', s.doorBreaches)}
      </div>
      <div class="end-progress"><span>✥ <b>${d.skillPoints ?? this.profile.skills.points}</b> skill points available</span><span>Profile: ${this.profile.stats.matches} matches · ${this.profile.stats.wins} wins · ${this.profile.stats.kills} lifetime eliminations</span><span>Spend points in the Survivor Menu → Skill Tree.</span></div>
      <div class="death-two">
        <div><h4>YOUR ELIMINATIONS</h4><ul class="death-list">${el}</ul></div>
        <div><h4>SURVIVORS</h4><ul class="death-list npcs">${npcs}</ul></div>
      </div>
      <div class="modal-btns"><button class="btn btn-primary" data-action="end-again">PLAY AGAIN</button><button class="btn btn-secondary" data-action="end-setup">CHANGE MAP / DIFFICULTY</button><button class="btn btn-ghost" data-action="end-menu">MAIN MENU</button></div>
    </div></div>`;
  }

  // ============================================================ PER-FRAME HUD
  update(dt) {
    const g = this.game, p = g.player; if (!p || !g.world) return;
    const now = g.time;
    this._fps = this._fps * 0.92 + (1 / Math.max(0.001, dt)) * 0.08;

    // --- vitals
    const hpPct = p.maxHealth ? p.health / p.maxHealth * 100 : 0;
    this.width('hud-hp-fill', hpPct); this.el('hud-hp-fill')?.parentElement?.classList.toggle('low', hpPct < 30);
    this.txt('hud-hp-text', `${Math.ceil(Math.max(0, p.health))}`);
    this.width('hud-armor-fill', p.maxArmor ? p.armor / p.maxArmor * 100 : 0);
    this.txt('hud-armor-text', `${Math.round(p.armor)}`);
    const stPct = p.maxStamina ? p.stamina / p.maxStamina * 100 : 0; this.width('hud-stamina-fill', stPct);
    this.txt('hud-stamina-text', `${Math.round(p.stamina)}`);
    this.el('hud-armor-fill')?.parentElement?.classList.toggle('has', p.armor > 0.5);
    const stTxt = p.stance.toUpperCase() + (p.yOffset > 0.2 ? ' · AIR' : '');
    this.txt('hud-stance', p.downed ? 'DOWNED' : stTxt); this.cls('hud-stance', 'crouched', p.stance !== 'stand' || p.downed);
    this.el('hud-injury')?.classList.toggle('hidden', !(p.legHurt > 0 && !p.downed));
    const wt = p.currentWeight(), cap = p.carryCap();
    this.txt('hud-weight', `${wt.toFixed(1)} / ${cap} kg`); this.cls('hud-weight', 'over', wt > cap);
    const livesL = g.livesLeft ?? 1, livesMax = g.maxLives ?? 1;
    this.txt('hud-lives', `♥ ${livesL} ${livesL === 1 ? 'LIFE' : 'LIVES'}${livesMax > 1 ? ` / ${livesMax}` : ''}`); this.cls('hud-lives', 'low', livesL <= 1);
    const fed = now < p.fedUntil; this.el('hud-fed')?.classList.toggle('hidden', !fed); if (fed) this.txt('hud-fed', `WELL FED ${Math.ceil(p.fedUntil - now)}s`);

    // --- room tag
    let rm = null; try { rm = g.world.roomAt(p.x, p.z); } catch (e) { rm = null; }
    if (rm) { const rid = rm.id; if (rid !== this._lastRoom) { this._lastRoom = rid; this.txt('hud-room-tag', rm.id === g.playerRoom?.id ? 'YOUR ROOM' : rm.name); } }
    else if (this._lastRoom !== -2) { this._lastRoom = -2; this.txt('hud-room-tag', 'HALLWAY'); }

    // --- phase / alive
    const living = g.getActors().length;
    const pd = PHASE_DEFS[Math.min(3, Math.max(0, g.phase - 1))];
    this.txt('phase-name', `PHASE ${g.phase} · ${(pd?.name || 'FINAL').toUpperCase()}`);
    this.txt('phase-timer', fmtTime(now));
    this.txt('alive-count', `${living} ALIVE`);
    const showPerf = this.profile.settings.showPerf !== false;
    const fpsEl = this.el('hud-fps'); if (fpsEl) fpsEl.classList.toggle('hidden', !showPerf);
    if (showPerf) { const ms = (this.app && this.app.perf && this.app.perf.bootMs) || 0; this.txt('hud-fps', ms > 0 ? `${Math.round(this._fps)} FPS · LOAD ${(ms / 1000).toFixed(1)}s` : `${Math.round(this._fps)} FPS`); }
    if (!this._aimBtn) this._aimBtn = document.querySelector('[data-touch="aim"]');
    if (this._aimBtn) { const on = !!g.input.aimHeld; this._aimBtn.classList.toggle('on', on); this._aimBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); }

    // --- weapon card
    const w = p.weapons[p.activeSlot];
    const held = p.getActiveWeapon(); const def = WEAPONS[held.defId] || WEAPONS.fists; const st = p.getActiveStats();
    const rarity = RARITY[held.rarity || 1] || RARITY[1];
    const wc = this.el('weapon-card');
    if (wc) wc.style.setProperty('--rc', rarity.color);
    this.txt('wc-rarity', rarity.name.toUpperCase()); this.txt('wc-ammo-type', def.melee ? 'MELEE' : (AMMO[def.ammo]?.short || def.ammo || '').toUpperCase());
    this.txt('wc-name', `${def.name}${held.upgrade ? ` +${held.upgrade}` : ''}${(held.durability || 0) <= 0 && w ? ' · BROKEN' : ''}`);
    const subBits = [];
    if (def.melee) subBits.push(`DMG ${Math.round(st.dmg)}`); else subBits.push(`DMG ${Math.round(st.dmg)}${def.pellets ? `×${def.pellets}` : ''}`);
    if (held.trait && TRAITS[held.trait]) subBits.push(held.trait);
    if (def.cat) subBits.push(CATEGORY_NAMES[def.cat] || '');
    if (p.reloading) subBits.push('RELOADING…');
    this.txt('wc-sub', subBits.join(' · '));
    if (def.melee) { this.txt('wc-ammo', '—'); this.txt('wc-reserve', p.overweight ? '' : ''); this.txt('wc-reserve', 'MELEE'); }
    else { this.txt('wc-ammo', `${w?.mag ?? '—'} / ${p.ammo[def.ammo] || 0}`); this.txt('wc-reserve', p.reloading ? `${(Math.max(0, p.reloadTimer || 0)).toFixed(1)}s` : (AMMO[def.ammo]?.name || '')); }
    const duraMax = held.durabilityMax || 100; const duraPct = clamp((held.durability ?? 100) / duraMax * 100, 0, 100);
    this.width('wc-dura-fill', duraPct); this.el('wc-dura-fill')?.parentElement?.classList.toggle('low', duraPct < 25);
    const qKey = p.activeSlot + '|' + p.weapons.map(x => x ? WEAPONS[x.defId].name : '').join('|');
    if (qKey !== this._qKey) {
      this._qKey = qKey;
      this.html('wc-slots', p.weapons.map((x, i) => `<div class="qslot ${i === p.activeSlot ? 'on' : ''} ${x ? '' : 'empty'}"><b>${i + 1}</b><span>${x ? escapeHtml(WEAPONS[x.defId].name) : '—'}</span></div>`).join(''));
    }

    // --- resources
    this.txt('res-gash', String(p.resources.gash)); this.txt('res-gold', String(p.resources.gold)); this.txt('res-electric', String(p.resources.electric)); this.txt('res-cash', String(p.resources.cash || 0));
    this.txt('medkit-count', String(p.medkits));

    // --- stealth meters
    const exp = p.spotted ? 1 : clamp(g.exposure || 0, 0, 1);
    this.width('hud-eye-fill', exp * 100);
    this.txt('hud-eye-text', p.spotted ? 'SPOTTED' : exp > 0.6 ? 'EXPOSED' : exp > 0.25 ? 'SUSPICIOUS' : 'HIDDEN');
    this.cls('hud-eye-text', 'bad', p.spotted || exp > 0.6); this.cls('hud-eye-text', 'warn', !p.spotted && exp > 0.25 && exp <= 0.6);
    const noise = clamp(p.noiseLevel || 0, 0, 1); this.width('hud-noise-fill', noise * 100);
    const nTxt = p.resting || p.search ? 'QUIET' : noise > 0.66 ? 'LOUD' : noise > 0.3 ? 'AUDIBLE' : noise > 0.05 ? 'QUIET STEP' : 'SILENT';
    this.txt('hud-noise-text', nTxt); this.cls('hud-noise-text', 'bad', noise > 0.66); this.cls('hud-noise-text', 'warn', noise > 0.3 && noise <= 0.66);

    // --- prompts
    const playing = g.state === 'playing' && !this.modal;
    const searching = !!p.search;
    this.el('search-progress')?.classList.toggle('hidden', !searching);
    if (searching) {
      this.width('search-fill', p.search.t / p.search.hold * 100);
      this.txt('search-label', `Searching ${containerName(p.search.container.type)}…`);
    }
    const resting = !!p.resting;
    this.el('resting-indicator')?.classList.toggle('hidden', !resting || !!this.modal);
    if (resting) this.txt('resting-indicator', `IN BED · +$${p.restCash || 0} CASH/s · ${this.app.isTouch ? 'USE' : 'E'} TO GET UP · $${Math.floor(p.restEarned || 0)} EARNED`);
    const downed = !!p.downed;
    const placing = !!g.placement;
    const showPrompt = playing && !searching && !resting && !downed && !placing && p.alive && p.interact;
    this.el('interact-prompt')?.classList.toggle('hidden', !showPrompt);
    if (showPrompt) {
      this.txt('interact-key', this.app.isTouch ? 'USE' : 'E'); this.txt('interact-label', p.interact.label || ''); this.txt('interact-sub', p.interact.sub || '');
      if (p.interact.type === 'execute') { this.el('interact-key').textContent = this.app.isTouch ? 'USE' : 'E'; }
    }

    // --- downed overlay
    this.el('downed-overlay')?.classList.toggle('hidden', !downed || !!this.modal || g.state !== 'playing');
    if (downed) {
      const t = Math.max(0, p.bleedOut || 0);
      this.txt('downed-timer', `BLEED OUT ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')} · MEDKITS ${p.medkits}`);
      const db = this.el('downed-heal'); if (db) db.disabled = p.medkits <= 0;
    }

    // --- furniture placement bar
    const pl = g.placement;
    this.el('placement-bar')?.classList.toggle('hidden', !pl || !!this.modal || g.state !== 'playing');
    if (pl) {
      if (pl.hall) {
        const hd = pl.hall.kind === 'trap' ? HALL_TRAPS[pl.hall.type] : HALL_BARRICADES[pl.hall.type];
        this.txt('pl-title', `DEPLOY: ${(hd?.name || pl.hall.type).toUpperCase()} · ${hd ? fullCostText(hd.cost) : ''}`);
      } else this.txt('pl-title', `${pl.item ? 'MOVE' : 'PLACE'}: ${(FURNITURE[pl.type]?.name || pl.type).toUpperCase()}${pl.item ? '' : ` · ${costText(g.getBuildCost(pl.type))}`}`);
      const ps = this.el('pl-status'); if (ps) { ps.textContent = pl.valid ? 'VALID SPOT' : (pl.reason || 'INVALID'); ps.className = pl.valid ? 'pl-ok' : 'pl-bad'; }
      this.txt('pl-snap', pl.fine ? 'FINE: 5 cm' : 'SNAP: 25 cm');
    }
    this.hudEl.classList.toggle('placing', placing);
    document.getElementById('app')?.classList.toggle('placing', placing);

    // --- crosshair visibility
    this.el('crosshair')?.classList.toggle('hidden', !(playing && p.alive && !placing && !downed));

    // --- kill feed
    const feedKey = g.feed.map(f => f.time + f.type + f.text).join('|');
    if (feedKey !== this._feedKey) {
      this._feedKey = feedKey;
      this.html('kill-feed', g.feed.slice(-6).reverse().map(f => `<div class="feed-item ${f.type}"><span class="feed-t">${fmtTime(f.time)}</span>${escapeHtml(f.text)}</div>`).join(''));
    }

    // --- spectator
    if (g.state === 'spectating') {
      const t = g.getActor(g.spectateId);
      if (t) {
        this.txt('spec-name', t.name);
        this.txt('spec-info', `${t.personality?.name || ''} · ${Math.ceil(t.health)} HP · ${t.kills || 0} elim · ${t.mode ? t.mode.toUpperCase() : ''}`);
      }
      this.txt('spec-speed', `${g.timeScale || 1}×`);
    }

    // --- minimap
    this._drawMinimap();
  }

  _drawMinimap() {
    const g = this.game, p = g.player, w = g.world; const cv = this.el('minimap'); if (!cv || !w || !p) return;
    const ctx = cv.getContext('2d'); const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(9,12,15,0.92)'; ctx.fillRect(0, 0, W, H);
    const CELL = w.CELL, mw = w.C * CELL, mh = w.R * CELL, pad = 5;
    const s = Math.min((W - pad * 2) / mw, (H - pad * 2) / mh);
    const X = x => W / 2 + x * s, Z = z => H / 2 + z * s;
    const cs = CELL * s;
    // cells
    for (let gy = 0; gy < w.R; gy++) for (let gx = 0; gx < w.C; gx++) {
      const rg = w.reg[gy * w.C + gx]; if (rg < 0) continue;
      const wx = (gx - (w.C - 1) / 2) * CELL, wz = (gy - (w.R - 1) / 2) * CELL;
      let col;
      if (rg === 0) col = 'rgba(118,132,146,0.20)';
      else {
        const room = w.rooms[rg];
        if (room.ownerId === 'player') col = 'rgba(84,206,186,0.62)';
        else if (room.kind === 'npc' && room.discovered) col = 'rgba(200,86,72,0.42)';
        else if (room.kind === 'npc') col = 'rgba(120,78,72,0.24)';
        else if (room.discovered) col = 'rgba(150,150,142,0.30)';
        else col = 'rgba(82,90,98,0.26)';
      }
      ctx.fillStyle = col; ctx.fillRect(X(wx) - cs / 2 + 0.4, Z(wz) - cs / 2 + 0.4, cs - 0.8, cs - 0.8);
    }
    // own room border
    const own = g.playerRoom;
    if (own) {
      ctx.strokeStyle = 'rgba(120,240,220,0.55)'; ctx.lineWidth = 1;
      for (let gy = own.y0; gy <= own.y1; gy++) for (let gx = own.x0; gx <= own.x1; gx++) {
        const wx = (gx - (w.C - 1) / 2) * CELL, wz = (gy - (w.R - 1) / 2) * CELL;
        ctx.strokeRect(X(wx) - cs / 2 + 0.5, Z(wz) - cs / 2 + 0.5, cs - 1, cs - 1);
      }
    }
    // doors (owned / known)
    for (const door of w.doors) {
      if (door.broken) { ctx.strokeStyle = 'rgba(255,120,100,0.6)'; ctx.beginPath(); ctx.moveTo(X(door.mid.x) - 2.5, Z(door.mid.z) - 2.5); ctx.lineTo(X(door.mid.x) + 2.5, Z(door.mid.z) + 2.5); ctx.stroke(); continue; }
      if (door.ownerId == null) continue;
      const room = w.rooms[door.roomId];
      ctx.fillStyle = door.ownerId === 'player' ? '#78e6d2' : (room?.discovered ? '#d87a6a' : 'rgba(160,120,110,0.45)');
      ctx.beginPath(); ctx.arc(X(door.mid.x), Z(door.mid.z), 1.9, 0, Math.PI * 2); ctx.fill();
    }
    // containers in own / discovered rooms
    ctx.fillStyle = '#e8c66a';
    for (const c of w.containers) {
      if (c.opened) continue; const room = w.rooms[c.roomId]; if (!room) continue;
      if (room.ownerId !== 'player' && !room.discovered) continue;
      ctx.fillRect(X(c.x) - 1.2, Z(c.z) - 1.2, 2.4, 2.4);
    }
    // noise pings from others
    const fx = g.skillFx || {}; const pingBase = 1.1 * (1 + (fx.pingTime || 0));
    for (const n of g.noises) {
      if (n.sourceId === 'player' || n.sourceId === 'defense') continue;
      if (n.type === 'step') continue;
      const age = g.time - n.time; const dur = pingBase * (n.type === 'gunshot' || n.type === 'explosion' ? 1.6 : 1);
      if (age < 0 || age > dur) continue;
      const k = age / dur; ctx.strokeStyle = `rgba(255,204,92,${(1 - k) * 0.85})`; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(X(n.x), Z(n.z), 2.5 + k * 8, 0, Math.PI * 2); ctx.stroke();
    }
    // revealed survivors
    const buffs = g.ownBuffs || {}; const baseRange = 9 + (fx.radar || 0);
    const scanning = g.time < g.scanUntil;
    if (scanning) { ctx.strokeStyle = 'rgba(110,230,210,0.5)'; ctx.lineWidth = 1.5; ctx.strokeRect(1.5, 1.5, W - 3, H - 3); }
    for (const n of g.npcs) {
      if (!n.alive) continue;
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      let show = scanning || d <= baseRange;
      if (!show && buffs.securityActive && own && Math.hypot(n.x - own.cx, n.z - own.cy) <= (buffs.securityRange || 0)) show = true;
      if (!show && n.alerted && n.target === p && d < 24) show = true;
      if (!show) continue;
      const px = X(n.x), pz = Z(n.z);
      ctx.fillStyle = 'rgba(255,86,72,0.25)'; ctx.beginPath(); ctx.arc(px, pz, 5.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff5a4a'; ctx.beginPath(); ctx.arc(px, pz, 2.6, 0, Math.PI * 2); ctx.fill();
      if (n.alerted && (n.target === p || n.mode === 'combat')) { ctx.strokeStyle = 'rgba(255,196,80,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(px, pz, 4.6, 0, Math.PI * 2); ctx.stroke(); }
    }
    // player arrow
    const yaw = p.yaw; const F = { x: -Math.sin(yaw), z: -Math.cos(yaw) }; const R = { x: Math.cos(yaw), z: -Math.sin(yaw) };
    const px = X(p.x), pz = Z(p.z); const tip = { x: px + F.x * 8, y: pz + F.z * 8 };
    const b1 = { x: px - F.x * 5 + R.x * 4.2, y: pz - F.z * 5 + R.z * 4.2 }, b2 = { x: px - F.x * 5 - R.x * 4.2, y: pz - F.z * 5 - R.z * 4.2 };
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.lineTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y); ctx.closePath();
    ctx.fillStyle = '#8ff3df'; ctx.fill(); ctx.strokeStyle = 'rgba(6,18,18,0.9)'; ctx.lineWidth = 1; ctx.stroke();
    // label
    const label = scanning ? 'SCANNING ALL SURVIVORS' : `RADAR · ${baseRange} m · ${livingCount(g)} ALIVE`;
    this.txt('mm-label', label);
  }
}

function livingCount(g) { return g.getActors().length; }
