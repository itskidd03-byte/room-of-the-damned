import './style.css';
import * as THREE from 'three';
import { Game } from './game/game.js';
import { HUD } from './ui/hud.js';
import { Menu } from './ui/menu.js';
import { loadProfile, saveProfile } from './systems/profile.js';
import { loadRun, clearRun } from './systems/runSave.js';
import { sound } from './systems/audio.js';
import { clamp } from './systems/util.js';
import { preloadModels, modelsReady, modelProgress, modelStats, isModelsReady, makeModel, getTemplate } from './engine/models.js';

const appEl = document.getElementById('app');
const canvas = document.getElementById('game-canvas');
const menuRoot = document.getElementById('menu-root');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
} catch (err) {
  menuRoot.innerHTML = `<div class="menu-screen home-screen"><div class="home-wrap"><div class="home-title"><span class="ht-kicker">ROOM OF THE</span><h1>DAMNED</h1></div><p class="home-blurb">WebGL could not start in this browser. Enable hardware acceleration or open the game in a recent Chrome, Edge, Firefox or Safari.</p></div></div>`;
  throw err;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.setSize(window.innerWidth, window.innerHeight, false);
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); });

const profile = loadProfile();
const game = new Game(renderer, profile);
// Start streaming the CC0 Quaternius GLB models in the background right away.
preloadModels();

// Small loading overlay shown only when a match is requested before the models finish loading.
let modelLoadEl = null;
function showModelLoading() {
  if (!modelLoadEl) {
    modelLoadEl = document.createElement('div');
    modelLoadEl.id = 'model-loading'; modelLoadEl.className = 'hidden';
    modelLoadEl.innerHTML = '<div class="ml-box"><div class="ml-label">LOADING MODELS</div><div class="ml-bar"><i></i></div><div class="ml-count"></div></div>';
    document.getElementById('app').appendChild(modelLoadEl);
  }
  modelLoadEl.classList.remove('hidden');
  const tick = () => {
    const p = modelProgress();
    const bar = modelLoadEl.querySelector('i'), cnt = modelLoadEl.querySelector('.ml-count');
    if (bar) bar.style.width = Math.round((p.loaded / Math.max(1, p.total)) * 100) + '%';
    if (cnt) cnt.textContent = `${p.loaded} / ${p.total}`;
  };
  tick(); clearInterval(modelLoadEl._iv); modelLoadEl._iv = setInterval(tick, 100);
}
function hideModelLoading() { if (!modelLoadEl) return; clearInterval(modelLoadEl._iv); modelLoadEl.classList.add('hidden'); }
let touchOn = false;
let modalOpen = false;
let lastHint = null;
let lastUnlockAt = 0;
let wasLocked = false;

function detectTouch() {
  const mode = profile.settings.touch || 'auto';
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
    return (navigator.maxTouchPoints || 0) > 0 && !(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
  } catch (e) { return 'ontouchstart' in window; }
}

// Screen orientation: 'auto' follows the phone. 'portrait' / 'landscape' lock the page.
// Android Chrome only allows the lock inside fullscreen, so a tap in Settings turns fullscreen on.
function applyOrientation(pref, gesture) {
  const mode = pref === 'portrait' || pref === 'landscape' ? pref : '';
  let so = null;
  try { so = (typeof screen !== 'undefined' && screen.orientation) || null; } catch (e) { so = null; }
  if (!so) return;
  try {
    if (!mode) { if (typeof so.unlock === 'function') so.unlock(); return; }
    if (typeof so.lock !== 'function') return;
    const lockNow = () => { try { const r = so.lock(mode); if (r && r.catch) r.catch(() => {}); } catch (e) { /* ignore */ } };
    if (!gesture || !touchOn || document.fullscreenElement) { lockNow(); return; }
    if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().then(lockNow).catch(lockNow);
    else lockNow();
  } catch (e) { /* ignore */ }
}

const app = {
  profile, renderer, game, hud: null, menu: null, isTouch: false, lastOpts: null,
  perf: { bootMs: 0, matchMs: 0 },
  startMatch(opts = {}, resume = null) {
    sound.init(); sound.resume?.();
    if (!resume) clearRun();
    const legacy = { recruit: 'easy', survivor: 'normal', nightmare: 'veteran' };
    const diffIn = opts.difficulty || profile.settings.difficulty || 'normal';
    const o = {
      mapId: opts.mapId || profile.settings.lastMap || 'apartment',
      difficulty: legacy[diffIn] || diffIn,
      npcCount: Number.isFinite(+opts.npcCount) ? +opts.npcCount : (Number.isFinite(+profile.settings.npcCount) ? +profile.settings.npcCount : 6),
      speed: opts.speed || profile.settings.speed || 'normal',
      bloodHunt: opts.bloodHunt !== undefined ? !!opts.bloodHunt : profile.settings.bloodHunt !== false,
      mapSize: opts.mapSize || profile.settings.mapSize || 'medium',
      roomSize: opts.roomSize || profile.settings.roomSize || 'standard',
      resourceDensity: Number.isFinite(+opts.resourceDensity) ? +opts.resourceDensity : (Number.isFinite(+profile.settings.resourceDensity) ? +profile.settings.resourceDensity : 1),
      trapDensity: Number.isFinite(+opts.trapDensity) ? +opts.trapDensity : (Number.isFinite(+profile.settings.trapDensity) ? +profile.settings.trapDensity : 1),
      mix: opts.mix || profile.settings.mix || { easy: 0.35, normal: 0.4, veteran: 0.25 },
      oneLife: opts.oneLife !== undefined ? !!opts.oneLife : profile.settings.oneLife === true,
    };
    o.npcCount = clamp(o.npcCount, 2, 14);
    profile.appearance.name = String(profile.appearance.name || '').trim().slice(0, 16) || 'Rook';
    profile.settings.lastMap = o.mapId; profile.settings.difficulty = o.difficulty; profile.settings.speed = o.speed;
    profile.settings.bloodHunt = o.bloodHunt; profile.settings.npcCount = o.npcCount;
    profile.settings.mapSize = o.mapSize; profile.settings.roomSize = o.roomSize; profile.settings.resourceDensity = o.resourceDensity;
    profile.settings.trapDensity = o.trapDensity; profile.settings.mix = { ...o.mix }; profile.settings.oneLife = o.oneLife;
    saveProfile(profile);
    this.lastOpts = { ...o };
    if (hud.isModalOpen()) hud.forceCloseModal();
    modalOpen = false;
    app.applySettings();
    const token = (this._modelToken = (this._modelToken || 0) + 1);
    const begin = () => {
      if (token !== this._modelToken) return; // superseded by a newer request or a quit
      hideModelLoading();
      menu.hide();
      const tMatch = performance.now();
      game.startMatch({ ...o }, resume);
      app.perf.matchMs = Math.round(performance.now() - tMatch);
      hud.onMatchStart();
      lastHint = null;
      refreshHints();
      if (!touchOn) setTimeout(() => { if (game.state === 'playing' && !hud.isModalOpen()) requestLock(); }, 40);
    };
    if (isModelsReady()) begin();
    else { showModelLoading(); menu.hide(); modelsReady.then(begin); }
  },
  restartMatch() {
    const o = this.lastOpts || { mapId: profile.settings.lastMap, difficulty: profile.settings.difficulty, npcCount: profile.settings.npcCount, speed: profile.settings.speed, bloodHunt: profile.settings.bloodHunt };
    this.startMatch(o);
  },
  continueRun() {
    const snap = loadRun();
    if (!snap) { menu.show('home'); return; }
    this.startMatch(snap.opts || {}, snap);
  },
  quitToMenu(screen = 'home') {
    this._modelToken = (this._modelToken || 0) + 1; hideModelLoading();
    if (hud.isModalOpen()) hud.forceCloseModal();
    modalOpen = false;
    try { game.abandonMatch(); } catch (e) { /* ignore */ }
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) { /* ignore */ } }
    hud.onMatchEnd();
    lastHint = null; refreshHints();
    menu.show(screen || 'home');
    this.applySettings();
  },
  onModalChange(open) {
    modalOpen = !!open;
    if (open) { game.input.fireHeld = false; game.input.aimHeld = false; game.input.moveX = 0; game.input.moveZ = 0; }
    refreshHints();
  },
  afterModalClose() {
    if (game.state === 'playing' && !touchOn) requestLock();
    refreshHints();
  },
  setOrientation(pref) { touchOn = detectTouch(); this.isTouch = touchOn; applyOrientation(pref, true); },
  onSkillsChanged() { saveProfile(profile); },
  onProfileReset() {
    try { game.onSkillsChanged(); } catch (e) { /* ignore */ }
    sound.setMuted(!!profile.settings.muted);
    this.applySettings();
    saveProfile(profile);
  },
  applySettings() {
    touchOn = detectTouch(); this.isTouch = touchOn;
    appEl.classList.toggle('touch', touchOn);
    const q = profile.settings.quality || 'high';
    const dpr = window.devicePixelRatio || 1;
    // Graphics presets: enhanced/high = full shadows; medium = reduced pixel ratio; low/performance = mobile speed; battery = minimum draw cost
    const cap = q === 'battery' ? 0.75 : (q === 'low' || q === 'performance') ? 1 : q === 'medium' ? 1.35 : 2;
    const shadows = q === 'high' || q === 'enhanced';
    renderer.setPixelRatio(Math.min(dpr, Math.max(0.75, cap)));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = shadows;
    game.quality = q === 'medium' ? 'medium' : q === 'low' || q === 'performance' || q === 'battery' ? 'low' : 'high';
    sound.setMuted(!!profile.settings.muted);
    applyOrientation(profile.settings.orientation, false);
    if (game.camera && game.scene) { game.camera.aspect = Math.max(0.1, window.innerWidth / Math.max(1, window.innerHeight)); game.camera.updateProjectionMatrix(); }
    return touchOn;
  },
};

const hud = new HUD(game, profile, app);
const menu = new Menu(menuRoot, profile, game, app);
app.hud = hud; app.menu = menu;
game.hud = hud;
game.ui = {
  open: (name, data) => {
    if (!name) return;
    if (name === 'end') hud.openModal('end', data || game.endData || {});
    else hud.openModal(name, data || {});
  },
  closeAll: () => { if (hud.isModalOpen()) hud.closeModal(); },
  close: () => { if (hud.isModalOpen()) hud.closeModal(); },
};

function requestLock() {
  if (touchOn || hud.isModalOpen() || menu.isActive() || game.state !== 'playing') return;
  if (document.pointerLockElement === canvas) return;
  try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
}

function refreshHints() {
  const want = game.state === 'playing' && !hud.isModalOpen() && !menu.isActive() && !touchOn && document.pointerLockElement !== canvas;
  if (want !== lastHint) { lastHint = want; hud.setClickHint(want); }
}

// ============================================================ INPUT
const KEY_ALIAS = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD' };
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'KeyQ', 'KeyX']);
function normCode(e) {
  if (e.code) return e.code;
  const k = e.key || '';
  if (k.length === 1) {
    if (k === ' ') return 'Space';
    if (k >= '1' && k <= '9') return 'Digit' + k;
    if (/[a-z]/i.test(k)) return 'Key' + k.toUpperCase();
  }
  if (k === 'Shift') return 'ShiftLeft';
  return k;
}

window.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName ? e.target.tagName : '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  if (hud.isModalOpen()) {
    if (e.code === 'Escape' || e.code === 'Tab') {
      e.preventDefault();
      if (hud.modal && hud.modal.name === 'pause' && performance.now() - lastUnlockAt < 400) return;
      hud.handleEscape();
    }
    return;
  }
  if (menu.isActive()) {
    if (e.code === 'Escape' && menu.screen !== 'home') { e.preventDefault(); menu.show('home'); }
    return;
  }
  const rawCode = normCode(e);
  if (game.state === 'spectating' && rawCode === 'Escape') { e.preventDefault(); hud.openModal('pause'); return; }
  if (game.state !== 'playing') return;
  const inp = game.input;
  const code = KEY_ALIAS[rawCode] || rawCode;
  // furniture placement mode: rotate / snap / confirm / cancel replace combat keys
  if (game.placement) {
    switch (rawCode) {
      case 'KeyQ': case 'KeyZ': game.rotatePlacement(-Math.PI / 12); e.preventDefault(); return;
      case 'KeyE': case 'KeyC': game.rotatePlacement(Math.PI / 12); e.preventDefault(); return;
      case 'KeyR': game.rotatePlacement(Math.PI / 4); e.preventDefault(); return;
      case 'KeyG': if (!e.repeat) game.togglePlacementSnap(); e.preventDefault(); return;
      case 'Enter': case 'Space': if (!e.repeat) game.confirmPlacement(); e.preventDefault(); return;
      case 'Escape': if (!e.repeat) game.cancelPlacement(); e.preventDefault(); return;
      case 'KeyB': if (!e.repeat) { e.preventDefault(); hud.openModal('room'); } return;
      case 'Tab': case 'KeyI': if (!e.repeat) { e.preventDefault(); hud.openModal('inventory'); } return;
      case 'KeyK': if (!e.repeat) { e.preventDefault(); hud.openModal('skills'); } return;
      default: break;
    }
    return;
  }
  if (MOVE_KEYS.has(code)) { inp.keys.add(code); e.preventDefault(); return; }
  if (e.repeat) return;
  switch (code) {
    case 'Tab': e.preventDefault(); hud.openModal('inventory'); break;
    case 'KeyI': hud.openModal('inventory'); break;
    case 'KeyB': hud.openModal('room'); break;
    case 'KeyK': hud.openModal('skills'); break;
    case 'Escape': e.preventDefault(); hud.openModal('pause'); break;
    case 'KeyC': inp.stancePressed = true; break;
    case 'Space': e.preventDefault(); inp.jumpPressed = true; break;
    case 'KeyE': inp.interactPressed = true; break;
    case 'KeyR': inp.reloadPressed = true; break;
    case 'KeyH': inp.medPressed = true; break;
    case 'KeyF': inp.flashPressed = true; break;
    case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': inp.slotPressed = Number(code.slice(-1)) - 1; break;
    default: break;
  }
});

window.addEventListener('keyup', (e) => {
  const rawCode = normCode(e);
  const code = KEY_ALIAS[rawCode] || rawCode;
  game.input.keys.delete(code);
});

canvas.addEventListener('mousedown', (e) => {
  sound.init();
  if (game.state !== 'playing' || hud.isModalOpen() || menu.isActive()) return;
  if (!touchOn && document.pointerLockElement !== canvas) { requestLock(); return; }
  const inp = game.input;
  // placement mode: LMB confirms, RMB rotates 45°
  if (game.placement) { if (e.button === 0) game.confirmPlacement(); else if (e.button === 2) game.rotatePlacement(Math.PI / 4); return; }
  if (e.button === 0) { inp.fireHeld = true; inp.firePressed = true; }
  else if (e.button === 2) { inp.aimHeld = true; }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) game.input.fireHeld = false;
  else if (e.button === 2) game.input.aimHeld = false;
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  const p = game.player; if (!p || game.state !== 'playing' || hud.isModalOpen()) return;
  const s = profile.settings.sensitivity || 0.0023;
  p.yaw -= (e.movementX || 0) * s;
  p.pitch = Math.max(-0.85, Math.min(0.85, p.pitch - (e.movementY || 0) * s));
});
canvas.addEventListener('contextmenu', e => e.preventDefault());

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  hud.setLockHint(false);
  if (!locked && wasLocked) {
    game.input.fireHeld = false; game.input.aimHeld = false;
    if (game.state === 'playing' && !hud.isModalOpen() && !touchOn && !menu.isActive()) {
      lastUnlockAt = performance.now();
      hud.openModal('pause');
    }
  }
  wasLocked = locked;
  lastHint = null; refreshHints();
});

function releaseHeld() {
  game.input.keys.clear(); game.input.fireHeld = false; game.input.aimHeld = false;
  game.input.moveX = 0; game.input.moveZ = 0; game.input.leanLeft = false; game.input.leanRight = false;
}
window.addEventListener('blur', () => { releaseHeld(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { releaseHeld(); try { game.saveRunNow?.(); } catch (e) { /* ignore */ } if (game.state === 'playing' && !hud.isModalOpen() && !menu.isActive()) hud.openModal('pause'); }
});
window.addEventListener('pagehide', () => { try { game.saveRunNow?.(); } catch (e) { /* ignore */ } });
window.addEventListener('pointerdown', () => { sound.init(); if (sound.ready && sound.ctx && sound.ctx.state === 'suspended') sound.ctx.resume(); });

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  if (game.camera) { game.camera.aspect = Math.max(0.1, window.innerWidth / Math.max(1, window.innerHeight)); game.camera.updateProjectionMatrix(); }
  lastHint = null; refreshHints();
});

// ============================================================ BOOT
app.applySettings();
menu.show('home');
hud.show(false);
modelsReady.then(() => { app.perf.bootMs = Math.round(performance.now()); menu.refreshPerf?.(); }).catch(() => {});

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.0005, (now - last) / 1000)); last = now;
  const paused = modalOpen || hud.isModalOpen();
  if (!paused && (game.state === 'playing' || game.state === 'dead' || game.state === 'spectating')) {
    try { game.update(dt); } catch (err) { console.error('Game update error', err); }
  } else if (paused && hud.modal && hud.modal.name === 'computer' && game.state === 'playing') {
    // TapNet keeps earning while its window is open, then shows the new totals.
    try { game.updateComputer(dt); hud.updateIdleModal(); } catch (err) { console.error('Idle update error', err); }
  }
  if (game.scene && game.camera) {
    try { renderer.render(game.scene, game.camera); } catch (err) { console.error('Render error', err); }
  }
  if (hud.visible) { try { hud.update(dt); } catch (err) { console.error('HUD error', err); } }
  menu.update(dt);
  refreshHints();
}
requestAnimationFrame(frame);

// expose a small debug handle for automated smoke checks
window.__ROTD__ = { game, app, hud, menu, profile, renderer, models: { makeModel, getTemplate, modelStats, modelProgress, isModelsReady, modelsReady } };
