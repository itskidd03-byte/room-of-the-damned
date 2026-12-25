// Fully procedural WebAudio sound effects. No external audio assets are required.

export class SoundManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.ambientNodes = null;
    this.noiseBuffer = null;
    this.lastShot = 0;
    this.ready = false;
  }

  init() {
    if (this.ready) { if (this.ctx?.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 20; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
      this.master.connect(comp); comp.connect(this.ctx.destination);
      // 1.5 s noise buffer
      const len = this.ctx.sampleRate * 1.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
      this.ready = true;
    } catch (e) { this.ready = false; }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.55;
  }

  noise(dur, gain, filterType, freq, q = 1, sweepTo = null, delay = 0) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = filterType; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(30, sweepTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.05);
  }

  tone(freq, dur, gain, type = 'sine', slideTo = null, delay = 0) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  play(name, opts = {}) {
    if (!this.ready || this.muted) return;
    const v = opts.volume ?? 1;
    switch (name) {
      case 'shoot': {
        const cat = opts.cat || 'sidearm'; const sup = !!opts.suppressed; const now = performance.now();
        if (now - this.lastShot < 28) return; this.lastShot = now;
        const k = sup ? 0.32 : 1;
        if (cat === 'sidearm') { this.noise(0.11, 0.5 * v * k, 'bandpass', sup ? 1400 : 900, 0.7, 300); this.tone(sup ? 180 : 120, 0.09, 0.35 * v * k, 'square', 55); }
        else if (cat === 'smg') { this.noise(0.075, 0.4 * v * k, 'bandpass', 1100, 0.8, 350); this.tone(150, 0.06, 0.26 * v * k, 'square', 70); }
        else if (cat === 'shotgun') { this.noise(0.32, 0.85 * v * k, 'lowpass', 1700, 0.6, 180); this.tone(75, 0.25, 0.65 * v * k, 'sawtooth', 34); }
        else if (cat === 'rifle') { this.noise(0.15, 0.58 * v * k, 'bandpass', 1250, 0.6, 260); this.tone(110, 0.12, 0.45 * v * k, 'square', 48); }
        else if (cat === 'sniper') { this.noise(0.42, 0.9 * v, 'lowpass', 2200, 0.7, 140); this.tone(68, 0.35, 0.7 * v, 'sawtooth', 28); }
        else if (cat === 'launcher') { this.noise(0.5, 0.8 * v, 'lowpass', 700, 0.8, 90); this.tone(60, 0.45, 0.7 * v, 'sine', 24); }
        else if (cat === 'explosion') { this.noise(0.9, 1.0 * v, 'lowpass', 900, 0.7, 60); this.tone(52, 0.7, 0.9 * v, 'sine', 20); }
        break;
      }
      case 'melee': this.noise(0.13, 0.16 * v, 'bandpass', 700, 1.2, 1700); break;
      case 'melee_hit': this.tone(95, 0.12, 0.4 * v, 'sine', 45); this.noise(0.08, 0.3 * v, 'lowpass', 700, 0.8); break;
      case 'hit': this.noise(0.06, 0.25 * v, 'bandpass', 1500, 1.5, 500); break;
      case 'hurt': this.tone(160, 0.2, 0.3 * v, 'sawtooth', 80); this.noise(0.12, 0.2 * v, 'lowpass', 500); break;
      case 'breath': this.noise(0.22, 0.2 * v, 'bandpass', 760, 1.4, 1500); this.noise(0.34, 0.26 * v, 'bandpass', 560, 1.1, 260, 0.24); break;
      case 'death': this.tone(130, 0.55, 0.35 * v, 'sawtooth', 42); this.noise(0.3, 0.25 * v, 'lowpass', 300); break;
      case 'reload': this.noise(0.05, 0.22 * v, 'highpass', 2200); this.tone(420, 0.035, 0.12 * v, 'square'); this.noise(0.05, 0.2 * v, 'highpass', 1700, 1, null, opts.dur ? Math.min(1.2, opts.dur * 0.65) : 0.45); break;
      case 'empty': this.tone(720, 0.035, 0.12 * v, 'square'); break;
      case 'pickup': this.tone(620, 0.07, 0.12 * v, 'triangle', 880); break;
      case 'craft': this.tone(310, 0.1, 0.15 * v, 'square', 210); this.tone(520, 0.12, 0.15 * v, 'triangle', 780, 0.11); this.noise(0.1, 0.15 * v, 'highpass', 2500, null, null, 0.05); break;
      case 'upgrade': this.tone(260, 0.12, 0.16 * v, 'triangle', 390); this.tone(390, 0.12, 0.16 * v, 'triangle', 520, 0.12); this.tone(520, 0.2, 0.18 * v, 'triangle', 780, 0.24); break;
      case 'door': this.noise(0.14, 0.26 * v, 'lowpass', 500, 1.2, 230); this.tone(80, 0.08, 0.18 * v, 'sine', 55); break;
      case 'door_hit': this.noise(0.12, 0.5 * v, 'lowpass', 900, 1, 170); this.tone(85, 0.18, 0.45 * v, 'square', 38); break;
      case 'door_break': this.noise(0.45, 0.8 * v, 'lowpass', 1800, 0.7, 120); this.tone(70, 0.35, 0.5 * v, 'sawtooth', 30); break;
      case 'trap': this.noise(0.1, 0.55 * v, 'highpass', 1600); this.tone(110, 0.18, 0.4 * v, 'square', 46); break;
      case 'turret': this.noise(0.055, 0.25 * v, 'bandpass', 1500, 0.9, 500); break;
      case 'alarm': this.tone(880, 0.1, 0.14 * v, 'square'); this.tone(660, 0.1, 0.14 * v, 'square', null, 0.14); break;
      case 'heal': this.tone(420, 0.2, 0.12 * v, 'sine', 660); this.tone(660, 0.25, 0.1 * v, 'sine', 880, 0.15); break;
      case 'noise_ping': this.tone(980, 0.06, 0.06 * v, 'sine', 760); break;
      case 'ricochet': this.tone(1900, 0.09, 0.2 * v, 'triangle', 900); this.noise(0.05, 0.15 * v, 'highpass', 3000); break;
      case 'ui': this.tone(700, 0.035, 0.08 * v, 'triangle', 900); break;
      case 'deny': this.tone(180, 0.12, 0.14 * v, 'square', 120); break;
      default: break;
    }
  }

  startAmbient() {
    if (!this.ready || this.ambientNodes) return;
    try {
      const ctx = this.ctx;
      const g = ctx.createGain(); g.gain.value = 0.0001; g.connect(this.master);
      g.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 2.0);
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 170; f.Q.value = 0.4;
      src.connect(f); f.connect(g); src.start();
      // Low room hum
      const hum = ctx.createOscillator(); hum.type = 'sine'; hum.frequency.value = 49;
      const hg = ctx.createGain(); hg.gain.value = 0.025;
      hum.connect(hg); hg.connect(this.master); hum.start();
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
      const lg = ctx.createGain(); lg.gain.value = 0.018;
      lfo.connect(lg); lg.connect(g.gain); lfo.start();
      this.ambientNodes = { g, src, hum, lfo };
    } catch (e) { /* ignore */ }
  }

  stopAmbient() {
    if (!this.ambientNodes) return;
    try {
      const { g, src, hum, lfo } = this.ambientNodes;
      g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.6);
      setTimeout(() => { try { src.stop(); hum.stop(); lfo.stop(); } catch (e) { /* ignore */ } }, 700);
    } catch (e) { /* ignore */ }
    this.ambientNodes = null;
  }
}

export const sound = new SoundManager();
