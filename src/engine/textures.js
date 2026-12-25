import * as THREE from 'three';

const texCache = new Map();

// ============================================================ CC0 PBR TEXTURES (Poly Haven)
// Downloaded from polyhaven.com (CC0). Files live in /public/textures/polyhaven/.
const PH_BASE = `${(import.meta.env && import.meta.env.BASE_URL) || '/'}textures/polyhaven/`;
const PH_ASSETS = {
  old_wood_floor: { d: 'old_wood_floor_diffuse_1k.jpg', n: 'old_wood_floor_nor_gl_1k.jpg', r: 'old_wood_floor_rough_1k.jpg' },
  concrete_floor_01: { d: 'concrete_floor_01_diffuse_1k.jpg', n: 'concrete_floor_01_nor_gl_1k.jpg' },
  dirty_tiles: { d: 'dirty_tiles_diffuse_1k.jpg', n: 'dirty_tiles_nor_gl_1k.jpg' },
  damaged_plaster: { d: 'damaged_plaster_diffuse_1k.jpg', n: 'damaged_plaster_nor_gl_1k.jpg' },
  brick_wall_001: { d: 'brick_wall_001_diffuse_1k.jpg', n: 'brick_wall_001_nor_gl_1k.jpg' },
  metal_plate: { d: 'metal_plate_diffuse_1k.jpg', n: 'metal_plate_nor_gl_1k.jpg', r: 'metal_plate_rough_1k.jpg' },
  dirty_carpet: { d: 'dirty_carpet_diffuse_1k.jpg' },
  denim_fabric: { d: 'denim_fabric_diffuse_1k.jpg' },
  concrete_block_wall_02: { d: 'concrete_block_wall_02_diffuse_1k.jpg', n: 'concrete_block_wall_02_nor_gl_1k.jpg' },
};
const PH_STYLE = {
  wood: { a: 'old_wood_floor', rx: 1, ry: 1 },
  tile: { a: 'dirty_tiles', rx: 1, ry: 1 },
  carpet: { a: 'dirty_carpet', rx: 1, ry: 1 },
  concrete: { a: 'concrete_floor_01', rx: 1, ry: 1 },
  metal: { a: 'metal_plate', rx: 1, ry: 1 },
  plaster: { a: 'damaged_plaster', rx: 1.5, ry: 1.5 },
  wall: { a: 'damaged_plaster', rx: 1.5, ry: 1.5 },
  brick: { a: 'brick_wall_001', rx: 1.6, ry: 1.6 },
  concrete_wall: { a: 'concrete_block_wall_02', rx: 1.4, ry: 1.4 },
  ceiling: { a: 'concrete_floor_01', rx: 1.25, ry: 1.25 },
  fabric: { a: 'denim_fabric', rx: 1, ry: 1 },
};
export const PH_LICENSES = { source: 'Poly Haven (polyhaven.com)', license: 'CC0' };
const phFiles = new Map();
let phLoader = null;
function phFile(asset, kind, rx, ry) {
  const def = PH_ASSETS[asset]; if (!def || !def[kind]) return null;
  const key = asset + '|' + kind + '|' + rx + '|' + ry;
  if (phFiles.has(key)) return phFiles.get(key);
  if (!phLoader) phLoader = new THREE.TextureLoader();
  const tex = phLoader.load(PH_BASE + def[kind]);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 4;
  if (kind === 'd') tex.colorSpace = THREE.SRGBColorSpace;
  tex.name = asset + '_' + kind;
  phFiles.set(key, tex);
  return tex;
}
/** Attach real CC0 PBR maps to a material. Falls back to the procedural canvas texture if missing. */
function attachPbr(mat, style, color, rx = 1, ry = 1) {
  const spec = PH_STYLE[style]; if (!spec) return false;
  const asset = PH_ASSETS[spec.a]; if (!asset || !asset.d) return false;
  const d = phFile(spec.a, 'd', rx * spec.rx, ry * spec.ry); if (!d) return false;
  mat.map = d;
  const n = phFile(spec.a, 'n', rx * spec.rx, ry * spec.ry); if (n) { mat.normalMap = n; mat.normalScale.set(0.85, 0.85); }
  const r = phFile(spec.a, 'r', rx * spec.rx, ry * spec.ry); if (r) { mat.roughnessMap = r; mat.roughness = 1; }
  // The downloaded diffuse maps carry their own colour. Tint them lightly toward the theme colour
  // so each map keeps its identity while remaining distinct.
  if (color && color !== '#ffffff') { try { const tint = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.55); mat.color.copy(tint); } catch (e) { /* ignore */ } }
  mat.userData.pbr = spec.a;
  return true;
}
export function hasPbr(style) { return !!PH_STYLE[style]; }

export function shade(hex, amt) {
  const n = parseInt(hex.replace('#', ''), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

function rngFrom(seed) {
  let s = seed % 2147483647; if (s <= 0) s += 2147483646;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

function canvasOf(size = 256) { const c = document.createElement('canvas'); c.width = c.height = size; return c; }

function paint(style, color, seed = 1) {
  const S = 256, c = canvasOf(S), x = c.getContext('2d'), rnd = rngFrom(seed);
  x.fillStyle = color; x.fillRect(0, 0, S, S);
  if (style === 'plaster' || style === 'wall') {
    for (let i = 0; i < 70; i++) {
      const gx = rnd() * S, gy = rnd() * S, r = 12 + rnd() * 55;
      const g = x.createRadialGradient(gx, gy, 0, gx, gy, r);
      g.addColorStop(0, `rgba(${rnd() > 0.5 ? '0,0,0' : '255,255,255'},${0.015 + rnd() * 0.05})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(gx - r, gy - r, r * 2, r * 2);
    }
    // peeling patches
    for (let i = 0; i < 5; i++) {
      const gx = rnd() * S, gy = rnd() * S;
      x.fillStyle = `rgba(0,0,0,${0.06 + rnd() * 0.1})`;
      x.beginPath(); x.ellipse(gx, gy, 6 + rnd() * 16, 10 + rnd() * 30, rnd() * 0.6 - 0.3, 0, Math.PI * 2); x.fill();
    }
    // drips / water stains
    for (let i = 0; i < 12; i++) {
      const gx = rnd() * S, gy = rnd() * S * 0.6, len = 20 + rnd() * 80;
      const g = x.createLinearGradient(gx, gy, gx, gy + len);
      g.addColorStop(0, `rgba(10,8,6,${0.1 + rnd() * 0.14})`); g.addColorStop(1, 'rgba(10,8,6,0)');
      x.fillStyle = g; x.fillRect(gx, gy, 1 + rnd() * 3, len);
    }
    // cracks
    x.strokeStyle = 'rgba(0,0,0,0.22)'; x.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      let px = rnd() * S, py = rnd() * S; x.beginPath(); x.moveTo(px, py);
      for (let k = 0; k < 7; k++) { px += (rnd() - 0.5) * 30; py += (rnd() - 0.5) * 30; x.lineTo(px, py); }
      x.stroke();
    }
    // grime toward bottom of tile
    const gb = x.createLinearGradient(0, S * 0.7, 0, S); gb.addColorStop(0, 'rgba(0,0,0,0)'); gb.addColorStop(1, 'rgba(0,0,0,0.24)');
    x.fillStyle = gb; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 1800; i++) { x.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${rnd() * 0.05})`; x.fillRect(rnd() * S, rnd() * S, 1, 1); }
  } else if (style === 'concrete') {
    for (let i = 0; i < 90; i++) {
      x.fillStyle = `rgba(${rnd() > 0.5 ? '0,0,0' : '255,255,255'},${rnd() * 0.05})`;
      x.beginPath(); x.ellipse(rnd() * S, rnd() * S, 6 + rnd() * 28, 4 + rnd() * 18, rnd() * 3, 0, 6.3); x.fill();
    }
    x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 2;
    x.strokeRect(0, 0, S, S * 0.5); x.beginPath(); x.moveTo(S * 0.5, 0); x.lineTo(S * 0.5, S); x.stroke();
    for (let i = 0; i < 4; i++) { x.fillStyle = 'rgba(0,0,0,0.35)'; x.beginPath(); x.arc(18, 18 + i * 70, 3, 0, 6.3); x.fill(); }
    for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${rnd() * 0.06})`; x.fillRect(rnd() * S, rnd() * S, 1, 1); }
  } else if (style === 'wood') {
    const planks = 5, ph = S / planks;
    for (let p = 0; p < planks; p++) {
      x.fillStyle = shade(color, (rnd() - 0.5) * 0.22); x.fillRect(0, p * ph, S, ph);
      for (let g = 0; g < 22; g++) {
        x.strokeStyle = `rgba(${rnd() > 0.55 ? '255,220,170' : '20,10,0'},${0.04 + rnd() * 0.1})`; x.lineWidth = 1;
        const yy = p * ph + rnd() * ph; x.beginPath(); x.moveTo(0, yy);
        for (let xx = 0; xx <= S; xx += 32) x.lineTo(xx, yy + Math.sin(xx * 0.04 + g) * 2 + (rnd() - 0.5) * 2);
        x.stroke();
      }
      x.fillStyle = 'rgba(0,0,0,0.4)'; x.fillRect(0, p * ph, S, 2); x.fillRect(rnd() * S, p * ph + ph * 0.5, rnd() * S, 1.5);
      x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(rnd() * S, p * ph, 1.5, ph);
    }
    for (let i = 0; i < 5; i++) { const gx = rnd() * S, gy = rnd() * S; const g = x.createRadialGradient(gx, gy, 0, gx, gy, 40); g.addColorStop(0, 'rgba(0,0,0,0.2)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(gx - 40, gy - 40, 80, 80); }
  } else if (style === 'carpet') {
    for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${rnd() * 0.09})`; x.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1); }
    x.strokeStyle = shade(color, 0.2); x.lineWidth = 3;
    for (let k = -S; k < S * 2; k += 64) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + S, S); x.stroke(); x.beginPath(); x.moveTo(k + S, 0); x.lineTo(k, S); x.stroke(); }
    x.strokeStyle = shade(color, 0.1); x.lineWidth = 1.5; x.strokeRect(10, 10, S - 20, S - 20);
    for (let i = 0; i < 6; i++) { const gx = rnd() * S, gy = rnd() * S, r = 15 + rnd() * 40; const g = x.createRadialGradient(gx, gy, 0, gx, gy, r); g.addColorStop(0, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(gx - r, gy - r, r * 2, r * 2); }
  } else if (style === 'tile') {
    const n = 4, ts = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      x.fillStyle = shade(color, (rnd() - 0.5) * 0.16 + (rnd() < 0.08 ? 0.18 : 0)); x.fillRect(i * ts + 2, j * ts + 2, ts - 4, ts - 4);
      if (rnd() < 0.25) { x.strokeStyle = 'rgba(0,0,0,0.25)'; x.beginPath(); x.moveTo(i * ts + 4, j * ts + rnd() * ts); x.lineTo(i * ts + ts - 4, j * ts + rnd() * ts); x.stroke(); }
      const g = x.createRadialGradient(i * ts + ts * 0.5, j * ts + ts * 0.5, 2, i * ts + ts * 0.5, j * ts + ts * 0.5, ts * 0.7);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.18)'); x.fillStyle = g; x.fillRect(i * ts, j * ts, ts, ts);
    }
    x.strokeStyle = 'rgba(15,14,12,0.75)'; x.lineWidth = 3;
    for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * ts, 0); x.lineTo(i * ts, S); x.stroke(); x.beginPath(); x.moveTo(0, i * ts); x.lineTo(S, i * ts); x.stroke(); }
    for (let i = 0; i < 4; i++) { const gx = rnd() * S, gy = rnd() * S; const g = x.createRadialGradient(gx, gy, 0, gx, gy, 45); g.addColorStop(0, 'rgba(20,12,4,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(gx - 45, gy - 45, 90, 90); }
  } else if (style === 'metal') {
    for (let i = 0; i < 220; i++) { x.strokeStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${rnd() * 0.06})`; x.lineWidth = 1; const yy = rnd() * S; x.beginPath(); x.moveTo(0, yy); x.lineTo(S, yy + (rnd() - 0.5) * 3); x.stroke(); }
    x.strokeStyle = 'rgba(0,0,0,0.45)'; x.lineWidth = 3; x.strokeRect(1.5, 1.5, S - 3, S - 3); x.strokeRect(S * 0.5 - 1.5, 0, 3, S);
    x.fillStyle = 'rgba(0,0,0,0.5)'; for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(14 + (i % 2) * (S - 28), 14 + Math.floor(i / 2) * (S - 28), 3.5, 0, 6.3); x.fill(); }
    for (let i = 0; i < 6; i++) { const gx = rnd() * S, gy = rnd() * S, r = 12 + rnd() * 35; const g = x.createRadialGradient(gx, gy, 0, gx, gy, r); g.addColorStop(0, `rgba(105,52,20,${0.25 + rnd() * 0.25})`); g.addColorStop(1, 'rgba(105,52,20,0)'); x.fillStyle = g; x.fillRect(gx - r, gy - r, r * 2, r * 2); }
  } else { // stipple / ceiling
    for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${rnd() * 0.05})`; x.fillRect(rnd() * S, rnd() * S, 2, 2); }
    for (let i = 0; i < 4; i++) { const gx = rnd() * S, gy = rnd() * S, r = 20 + rnd() * 50; const g = x.createRadialGradient(gx, gy, 0, gx, gy, r); g.addColorStop(0, 'rgba(30,20,8,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(gx - r, gy - r, r * 2, r * 2); }
  }
  return c;
}

export function getTexture(style, color) {
  const key = `${style}|${color}`;
  if (texCache.has(key)) return texCache.get(key);
  const canvas = paint(style, color, [...key].reduce((a, ch) => a + ch.charCodeAt(0), 0) + 17);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  texCache.set(key, tex);
  return tex;
}

export function standard(style, color, opts = {}) {
  const usePh = !!style && hasPbr(style) && opts.pbr !== false;
  let tex = null;
  if (style && !usePh) tex = getTexture(style, color);
  const mat = new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : (usePh ? 0xffffff : color), map: tex || null,
    roughness: opts.roughness ?? 0.85, metalness: opts.metalness ?? 0.05,
    emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
  if (usePh) {
    const rx = opts.repeat ? opts.repeat[0] : 1, ry = opts.repeat ? opts.repeat[1] : 1;
    if (!attachPbr(mat, style, color, rx, ry)) tex = getTexture(style, color);
  }
  if (opts.color && (tex || mat.map)) mat.color.set(opts.color);
  if (tex && !mat.map) mat.map = tex;
  return mat;
}

export function flat(color, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color, roughness: opts.roughness ?? 0.8, metalness: opts.metalness ?? 0.05,
    emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: !!opts.transparent, opacity: opts.opacity ?? 1, side: opts.side ?? THREE.FrontSide,
    depthWrite: opts.depthWrite ?? true,
  });
  if (opts.style && hasPbr(opts.style)) {
    const rx = opts.repeat ? opts.repeat[0] : 1, ry = opts.repeat ? opts.repeat[1] : 1;
    attachPbr(mat, opts.style, null, rx, ry);
  }
  return mat;
}

/** Fabric-textured material for character clothing and soft furniture. */
export function fabricMat(color, opts = {}) {
  const mat = flat(color, { roughness: 0.94, ...opts });
  attachPbr(mat, 'fabric', null, opts.repeat ? opts.repeat[0] : 1.4, opts.repeat ? opts.repeat[1] : 1.4);
  // keep the requested clothing colour as the dominant tone
  try { mat.color.set(color).lerp(new THREE.Color('#ffffff'), 0.22); } catch (e) { mat.color.set(color); }
  return mat;
}

export function glow(color, intensity = 1) {
  return new THREE.MeshBasicMaterial({ color, toneMapped: false });
}

/** Draw a splatter decal texture (transparent background). */
export function decalTexture(kind = 'blood', color = '#5a0e0e') {
  const key = `decal|${kind}|${color}`;
  if (texCache.has(key)) return texCache.get(key);
  const S = 256, c = canvasOf(S), x = c.getContext('2d'), rnd = rngFrom(kind.length * 113 + 7);
  x.clearRect(0, 0, S, S);
  if (kind === 'blood') {
    for (let i = 0; i < 16; i++) {
      const a = rnd() * 6.3, d = rnd() * 62, r = 6 + rnd() * 28;
      x.fillStyle = color.replace('#', '#') ;
      x.globalAlpha = 0.35 + rnd() * 0.45;
      x.beginPath(); x.ellipse(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, r, r * (0.35 + rnd() * 0.8), a, 0, 6.3); x.fill();
    }
    x.globalAlpha = 0.7; x.fillStyle = color; x.beginPath(); x.arc(S / 2, S / 2, 40, 0, 6.3); x.fill();
    for (let i = 0; i < 30; i++) { const a = rnd() * 6.3, d = 70 + rnd() * 45; x.globalAlpha = 0.3 + rnd() * 0.5; x.beginPath(); x.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 1 + rnd() * 5, 0, 6.3); x.fill(); }
  } else if (kind === 'scorch') {
    const g = x.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(5,4,3,0.9)'); g.addColorStop(0.45, 'rgba(10,8,6,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export function labelTexture(text, opts = {}) {
  const key = `label|${text}|${opts.color || '#e8dfc8'}|${opts.bg || 'rgba(12,14,16,0.86)'}|${opts.w || 512}|${opts.h || 144}`;
  if (texCache.has(key)) return texCache.get(key);
  const w = opts.w || 512, h = opts.h || 144;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = opts.bg || 'rgba(12,14,16,0.86)'; x.fillRect(0, 0, w, h);
  if (opts.border !== false) { x.strokeStyle = 'rgba(255,255,255,0.18)'; x.lineWidth = 3; x.strokeRect(6, 6, w - 12, h - 12); }
  x.fillStyle = opts.color || '#e8dfc8';
  x.font = `${opts.italic ? 'italic ' : ''}700 ${opts.size || Math.round(h * 0.34)}px "Arial Narrow", "Roboto Condensed", Arial, sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const words = text.split('\n');
  words.forEach((line, i) => x.fillText(line, w / 2, h / 2 + (i - (words.length - 1) / 2) * (opts.size || h * 0.34) * 1.15, w - 36));
  // scratches / wear
  const rnd = rngFrom(text.length * 97 + 5);
  for (let i = 0; i < 26; i++) { x.strokeStyle = `rgba(0,0,0,${0.1 + rnd() * 0.25})`; x.lineWidth = 1 + rnd() * 2; x.beginPath(); const yy = rnd() * h; x.moveTo(rnd() * w, yy); x.lineTo(rnd() * w, yy + rnd() * 10 - 5); x.stroke(); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export function signMaterial(text, opts = {}) {
  const map = labelTexture(text, opts);
  return new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide });
}
