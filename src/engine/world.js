import * as THREE from 'three';
import { MAX_FURNITURE, computeRoomBuffs, FURNITURE } from '../data/furniture.js';
import { getWallTier, getDoorTier, WALL_SIDES, WALL_SIDE_NAMES, FURNITURE_PROD } from '../data/fortification.js';
import { buildFurnitureMesh, buildContainerMesh, setContainerOpen, buildLampMesh } from './furniture3d.js';
import { buildPipeRun, buildDuct, buildExitSign, buildSecurityCamera, buildFireExtinguisher, buildTrashPile, buildDebrisPile, buildElectricalBox, buildNoticeBoard, buildBrokenWindow, buildCeilingVent, buildBrokenChair, buildOldMattress, buildWallStain } from './props3d.js';
import { PROP_MODELS } from '../data/modelRecipes.js';
import { makeModel, makePart } from './models.js';
import { standard, flat, decalTexture, signMaterial, shade, getTexture } from './textures.js';
import { clamp, rand, pick, dist2 } from '../systems/util.js';

export const CELL = 2.0;
export const WALL_H = 3.0;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const SAMPLE_DIRS = [];
for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; SAMPLE_DIRS.push([Math.cos(a), Math.sin(a)]); }
const FLOOR_STYLES = {
  apartment: ['wood', 'tile', 'carpet', 'wood'],
  hospital: ['tile', 'tile', 'concrete', 'tile'],
  shelter: ['concrete', 'concrete', 'tile', 'metal'],
  hotel: ['carpet', 'wood', 'carpet', 'tile'],
  industrial: ['concrete', 'metal', 'concrete', 'tile'],
};

function splitRange(a, b, n) {
  const len = b - a + 1, nn = Math.max(1, Math.min(n, len));
  const base = Math.floor(len / nn), extra = len % nn; let cur = a; const out = [];
  for (let i = 0; i < nn; i++) { const sz = base + (i < extra ? 1 : 0); out.push([cur, cur + sz - 1]); cur += sz; }
  return out;
}

function baySegments(bands, end) {
  const out = []; let cur = 0;
  for (const b of bands) { if (b.x0 !== undefined) { if (b.x0 > cur) out.push([cur, b.x0 - 1]); cur = b.x1 + 1; } }
  if (cur <= end) out.push([cur, end]);
  return out;
}

let uid = 1;
export function nextId(prefix = 'i') { return prefix + (uid++); }

export class World {
  constructor(scene, mapDef, quality = 'high', mapConfig = {}) {
    this.scene = scene; this.map = mapDef; this.theme = mapDef.theme; this.quality = quality;
    this.mapConfig = mapConfig || {};
    const L = mapDef.layout;
    this.L = L; this.C = L.cols; this.R = L.rows; this.CELL = CELL;
    this.reg = new Int16Array(this.C * this.R).fill(-1);
    this.rooms = [null]; this.doors = []; this.edgeDoors = new Map(); this.containers = []; this.lamps = [];
    this.barricades = []; this.hallTraps = []; this._barricadeSeq = 1; this._trapSeq = 1;
    this.corridorColliders = []; this.bloodDecals = 0; this._poolTimer = 0; this._usedLights = [];
    this.hemi = null; this.lightPool = [];
    this.WALL_H = WALL_H;

    this._buildLayout();
    this._buildDoors();
    this._buildGraphics();
    this._buildLamps();
    this._buildLightPool();
    this._buildDecor();
  }

  // ---------- Grid helpers ----------
  cellIdx(gx, gy) { return gy * this.C + gx; }
  inGrid(gx, gy) { return gx >= 0 && gy >= 0 && gx < this.C && gy < this.R; }
  cellAt(x, z) {
    const gx = Math.round(x / CELL + (this.C - 1) / 2), gy = Math.round(z / CELL + (this.R - 1) / 2);
    if (!this.inGrid(gx, gy)) return -1;
    return gy * this.C + gx;
  }
  cellGX(idx) { return idx % this.C; }
  cellGY(idx) { return Math.floor(idx / this.C); }
  cellCenter(gx, gy) {
    if (gy === undefined) { gy = Math.floor(gx / this.C); gx = gx % this.C; }
    return { x: (gx - (this.C - 1) / 2) * CELL, z: (gy - (this.R - 1) / 2) * CELL };
  }
  regionAt(x, z) { const c = this.cellAt(x, z); return c < 0 ? -1 : this.reg[c]; }
  roomAt(x, z) { const c = this.cellAt(x, z); if (c < 0) return null; const r = this.reg[c]; return r > 0 ? this.rooms[r] : null; }
  edgeKey(a, b) { return a < b ? a + '_' + b : b + '_' + a; }
  edgeDoor(a, b) { return this.edgeDoors.get(this.edgeKey(a, b)); }

  // ---------- Layout ----------
  _buildLayout() {
    const { L, C, R, reg } = this;
    for (const hb of L.hBands) for (let gy = hb.y; gy < hb.y + hb.h; gy++) for (let gx = 0; gx < C; gx++) if (this.inGrid(gx, gy)) reg[gy * C + gx] = 0;
    for (const vb of L.vBands) for (let gx = vb.x; gx < vb.x + vb.w; gx++) for (let gy = 0; gy < R; gy++) if (this.inGrid(gx, gy)) reg[gy * C + gx] = 0;
    const hSegs = baySegments(L.hBands.map(b => ({ x0: b.y, x1: b.y + b.h - 1 })), R - 1);
    const vSegs = baySegments(L.vBands.map(b => ({ x0: b.x, x1: b.x + b.w - 1 })), C - 1);
    this.xBays = vSegs; this.yBays = hSegs;
    let roomIndex = 0;
    // Match configuration: size presets add/remove room splits, room-size presets change room dimensions.
    const cfg = this.mapConfig || {};
    const sizeBonus = { small: -1, medium: 0, large: 1, extralarge: 2 }[cfg.mapSize] ?? 0;
    const roomSize = cfg.roomSize || 'standard';
    const splitFor = (base, bay, axis) => {
      let mul = roomSize === 'compact' ? 1.85 : roomSize === 'large' ? 0.55 : 1;
      if (roomSize === 'mixed') mul = [0.55, 1, 1.85][(bay + axis * 2) % 3];
      const add = roomSize === 'compact' ? 0.35 : 0;
      // Row splits are capped at 2 so every room keeps a corridor-facing edge (no sealed interior rooms).
      const cap = axis === 1 ? 2 : 6;
      return Math.max(1, Math.min(cap, Math.round(((base || 1) + sizeBonus) * mul + add)));
    };
    this._splitCols = (L.bayCols || []).map((v, i) => splitFor(v, i, 0));
    this._splitRows = (L.bayRows || []).map((v, i) => splitFor(v, i, 1));
    for (let yi = 0; yi < hSegs.length; yi++) {
      for (let xi = 0; xi < vSegs.length; xi++) {
        if (L.skipCorners && (xi === 0 || xi === vSegs.length - 1) && (yi === 0 || yi === hSegs.length - 1)) continue;
        const [x0, x1] = vSegs[xi], [y0, y1] = hSegs[yi];
        if (x1 - x0 < 2 || y1 - y0 < 2) continue;
        // Only split a bay's rows when it faces a corridor on both sides; otherwise a split-off room would have no door.
        const corridorAbove = y0 - 1 >= 0 && reg[(y0 - 1) * this.C + x0] === 0;
        const corridorBelow = y1 + 1 < this.R && reg[(y1 + 1) * this.C + x0] === 0;
        const nx = this._splitCols[xi] || 1, ny = (corridorAbove && corridorBelow) ? (this._splitRows[yi] || 1) : 1;
        const xs = splitRange(x0, x1, nx), ys = splitRange(y0, y1, ny);
        for (let ry = 0; ry < ys.length; ry++) for (let rx = 0; rx < xs.length; rx++) {
          const id = this.rooms.length;
          this._createRoom(id, xs[rx][0], xs[rx][1], ys[ry][0], ys[ry][1], roomIndex++);
        }
      }
    }
  }

  _createRoom(id, x0, x1, y0, y1, index) {
    const { C, reg, map } = this;
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) reg[gy * C + gx] = id;
    const room = {
      id, index, x0, x1, y0, y1, gw: x1 - x0 + 1, gh: y1 - y0 + 1,
      name: map.roomNames[index % map.roomNames.length], kind: 'neutral', ownerId: null,
      furniture: [], slotItems: new Array(MAX_FURNITURE).fill(null), slots: [], containers: [], colliders: [], usedContainerSpots: [],
      discovered: false, built: false, wallSides: null, _wallsBuilt: false,
      tier: 1, baseId: id, extraRoomIds: [], expandTarget: null, expandUntil: 0, claimed: false,
    };
    // Fortification: every room has four upgradeable wall sections (N/E/S/W). They start as flimsy sheetrock.
    room.wallSides = {};
    for (const side of WALL_SIDES) { const tier = getWallTier(1); room.wallSides[side] = { side, tier: 1, hp: tier.hp, maxHp: tier.hp, breached: false, panels: [], group: null, port: null, portIdx: -1 }; }
    // pick door
    let best = null, bestScore = Infinity;
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      for (const [dx, dy] of DIRS) {
        const nx = gx + dx, ny = gy + dy;
        if (!this.inGrid(nx, ny) || reg[ny * C + nx] !== 0) continue;
        const score = dy !== 0 ? Math.abs(gx - (x0 + x1) / 2) : Math.abs(gy - (y0 + y1) / 2);
        if (score < bestScore) { bestScore = score; best = { in: { x: gx, y: gy }, out: { x: nx, y: ny } }; }
      }
    }
    if (!best) { // should not happen; pick any edge towards corridor
      for (let gy = y0; gy <= y1 && !best; gy++) for (let gx = x0; gx <= x1 && !best; gx++) for (const [dx, dy] of DIRS) {
        const nx = gx + dx, ny = gy + dy; if (this.inGrid(nx, ny) && reg[ny * C + nx] === 0) { best = { in: { x: gx, y: gy }, out: { x: nx, y: ny } }; break; }
      }
    }
    const inW = this.cellCenter(best.in.x, best.in.y), outW = this.cellCenter(best.out.x, best.out.y);
    const fx = Math.sign(best.in.x - best.out.x), fz = Math.sign(best.in.y - best.out.y);
    room.doorInfo = { ...best, mid: { x: (inW.x + outW.x) / 2, z: (inW.z + outW.z) / 2 }, f: { x: fx, z: fz }, r: { x: -fz, z: fx }, yaw: fx !== 0 ? Math.PI / 2 : 0 };
    const alongX = fx !== 0;
    room.depth = (alongX ? room.gw : room.gh) * CELL;
    room.width = (alongX ? room.gh : room.gw) * CELL;
    // true room centre
    let sx = 0, sz = 0, n = 0;
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) { const p = this.cellCenter(gx, gy); sx += p.x; sz += p.z; n++; }
    room.cx = sx / n; room.cy = sz / n;
    room.floorStyle = FLOOR_STYLES[map.id] ? FLOOR_STYLES[map.id][index % 4] : 'concrete';
    room.floorColor = map.theme.floors[index % map.theme.floors.length];
    room.baseYaw = Math.atan2(fx, fz); // furniture front (-Z) faces the door
    // furniture slots: 3 across, 2 deep, measured from the doorway
    const lat = Math.min(room.width / 2 - 1.05, room.width * 0.3);
    const d1 = clamp(room.depth * 0.34, 2.3, 2.8), d2 = clamp(room.depth * 0.72, 4.9, 6.2);
    const laterals = [-lat, 0, lat];
    room.slots = [];
    for (let row = 0; row < 2; row++) for (let col = 0; col < 3; col++) {
      const p = this.roomLocal(room, laterals[col], row === 0 ? d1 : d2);
      room.slots.push({ x: p.x, z: p.z, yaw: room.baseYaw, col, row });
    }
    // container spots near walls
    const cw = room.width / 2 - 0.85;
    room.containerSpots = [
      { l: -cw, d: room.depth - 0.95 }, { l: cw, d: room.depth - 0.95 },
      { l: -cw, d: room.depth * 0.42 }, { l: cw, d: room.depth * 0.42 },
    ].map(s => this.roomLocal(room, s.l, s.d));
    this.rooms.push(room);
  }

  roomLocal(room, l, d) {
    const di = room.doorInfo;
    return { x: di.mid.x + di.f.x * d + di.r.x * l, z: di.mid.z + di.f.z * d + di.r.z * l };
  }
  /** World position of a placed furniture item. Free-placed items carry px/pz; legacy items fall back to their slot. */
  furniturePos(room, item) {
    if (item && item.px != null && item.pz != null) return { x: item.px, z: item.pz };
    const s = room?.slots?.[item?.slot];
    return s ? { x: s.x, z: s.z } : { x: room.cx, z: room.cy };
  }
  furnitureYaw(room, item) {
    if (item && item.yaw != null) return item.yaw;
    const s = room?.slots?.[item?.slot];
    return (s ? s.yaw : room.baseYaw) + (item?.rot || 0) * Math.PI / 2;
  }
  furnitureHalf(room, item) {
    const def = FURNITURE[item?.type]; return Math.max(0.35, (def?.radius || 0.7) * 0.82);
  }
  /** True when a furniture item at (x,z) with half-extent r fits inside the room without touching walls, doors, containers or other furniture. */
  canPlaceFurniture(room, x, z, r, ignore = null) {
    if (!room) return { ok: false, reason: 'No room.' };
    const reg = this.regionAt(x, z);
    if (reg !== room.id) return { ok: false, reason: 'Must be inside your room.' };
    // wall clearance: sample around footprint
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; const sx = x + Math.cos(a) * (r + 0.22), sz = z + Math.sin(a) * (r + 0.22); if (this.regionAt(sx, sz) !== room.id) return { ok: false, reason: 'Too close to the wall.' }; }
    const door = room.doorInfo;
    if (door && door.mid && Math.hypot(x - door.mid.x, z - door.mid.z) < r + 0.95) return { ok: false, reason: 'Blocks the door.' };
    for (const c of room.containers) { if (Math.hypot(x - c.x, z - c.z) < r + 0.5) return { ok: false, reason: 'Blocked by a container.' }; }
    for (const f of room.furniture) {
      if (!f || f === ignore) continue;
      const def = FURNITURE[f.type]; if (!def || !def.solid) continue;
      const p = this.furniturePos(room, f);
      if (Math.hypot(x - p.x, z - p.z) < r + Math.max(0.35, (def.radius || 0.7) * 0.82)) return { ok: false, reason: 'Overlaps existing furniture.' };
    }
    return { ok: true, reason: '' };
  }
  placeFurnitureMesh(room, item) {
    const p = this.furniturePos(room, item);
    item.x = p.x; item.z = p.z;
    if (item.mesh) { item.mesh.position.set(p.x, 0, p.z); item.mesh.rotation.y = this.furnitureYaw(room, item); }
    this.rebuildColliders(room);
  }
  localToWorld(room, l, d) { return this.roomLocal(room, l, d); }

  // ---------- Doors ----------
  _buildDoors() {
    const doorMatBase = standard('wood', '#7b5637', { roughness: 0.82, metalness: 0.1 });
    const frameMat = flat('#2a2c2b', { roughness: 0.7, metalness: 0.35 });
    const steelBar = flat('#7e868d', { roughness: 0.4, metalness: 0.75 });
    const goldBar = flat('#c7a04a', { roughness: 0.3, metalness: 0.85 });
    for (const room of this.rooms) {
      if (!room) continue;
      const di = room.doorInfo;
      const group = new THREE.Group(); group.position.set(di.mid.x, 0, di.mid.z); group.rotation.y = di.yaw;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.34, 0.34), frameMat); lintel.position.set(0, WALL_H - 0.17, 0); group.add(lintel);
      for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.13, WALL_H, 0.34), frameMat); post.position.set(sx * 0.985, WALL_H / 2, 0); group.add(post); }
      const pivot = new THREE.Group(); pivot.position.set(-0.92, 0, 0); group.add(pivot);
      const pmat = doorMatBase.clone();
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.84, 2.56, 0.09), pmat); panel.position.set(0.92, 1.3, 0); pivot.add(panel);
      // door handle + lock housing + hinges
      const handleMat = flat('#b9b19f', { roughness: 0.35, metalness: 0.8 });
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.16), handleMat); handle.position.set(1.66, 1.15, 0); pivot.add(handle);
      const lockPlate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.07), flat('#4a4f54', { roughness: 0.4, metalness: 0.8 })); lockPlate.position.set(1.66, 1.15, 0.075); pivot.add(lockPlate);
      const lockLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.04), flat('#49e07c', { emissive: '#49e07c', emissiveIntensity: 0.7 })); lockLed.position.set(1.66, 1.24, 0.115); pivot.add(lockLed);
      // Real GLB door leaf fitted into the door frame (procedural panel stays as the broken fallback).
      let doorModel = null;
      const doorFiles = PROP_MODELS.door;
      if (Array.isArray(doorFiles)) {
        const rel = doorFiles[room.index % doorFiles.length];
        const inst = makeModel(rel, { fitXYZ: { w: 1.82, h: 2.56, d: 0.09 }, rot: [0, 0, 0], pos: [0.92, 1.3, 0], cloneMats: true, lod: false });
        if (inst) {
          doorModel = new THREE.Group(); doorModel.add(inst); pivot.add(doorModel);
          panel.visible = false; lockLed.position.set(0.9, 1.24, 0.08);
        }
      }
      for (const hy of [0.42, 1.3, 2.18]) { const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 8), steelBar); hinge.position.set(-0.03, hy, 0.03); pivot.add(hinge); }
      // reinforcement bars (shown by tier)
      const plates = [];
      for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.86, i === 3 ? 0.09 : 0.11, 0.17), i === 3 ? goldBar : steelBar); b.position.set(0.92, 0.36 + i * 0.62, 0); b.visible = false; pivot.add(b); plates.push(b); }
      const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.2), goldBar); emblem.position.set(0.92, 1.35, 0); emblem.rotation.z = Math.PI / 4; emblem.visible = false; pivot.add(emblem);
      // damage cracks (shown as the door loses health)
      const crackMat = flat('#141210', { roughness: 0.95 });
      const cracks = [];
      for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.5 + (i % 2) * 0.35, 0.02), crackMat); c.position.set(0.45 + i * 0.34, 0.85 + (i % 3) * 0.42, 0.055); c.rotation.z = (i % 2 ? 1 : -1) * (0.5 + i * 0.12); c.visible = false; pivot.add(c); cracks.push(c); }
      const localZ = { x: Math.sin(di.yaw), z: Math.cos(di.yaw) };
      const dot = localZ.x * (-di.f.x) + localZ.z * (-di.f.z);
      const door = {
        id: 'door_' + room.id, roomId: room.id, inside: di.in, outside: di.out, mid: di.mid, f: di.f, r: di.r, yaw: di.yaw,
        ownerId: null, level: 0, hp: getDoorTier(0).hp, maxHp: getDoorTier(0).hp, opened: false, openTarget: 0, openAmt: 0, broken: false,
        pivot, mesh: group, panel, panelMat: pmat, plates, emblem, swingSign: dot > 0 ? -1 : 1, baseColor: new THREE.Color('#69482f'), cracks: [], model: doorModel,
      };
      group.userData.door = door;
      room.door = door;
      this.doors.push(door);
      this.edgeDoors.set(this.edgeKey(this.cellIdx(di.in.x, di.in.y), this.cellIdx(di.out.x, di.out.y)), door);
      this.scene.add(group);
      this.updateDoorVisual(door);
    }
  }

  updateDoorVisual(door) {
    const tier = getDoorTier(door.level);
    const lv = door.level;
    if (door.model) { door.model.visible = !door.broken; if (door.panel) door.panel.visible = !!door.broken; }
    // more reinforcement plates and the emblem appear as the door climbs the material tiers
    door.plates.forEach((p, i) => { p.visible = !door.broken && (lv >= 1) && (i < Math.min(4, 1 + lv)); if (i === 3) p.visible = !door.broken && lv >= 4; });
    door.emblem.visible = !door.broken && lv >= 5;
    const ratio = clamp(door.hp / Math.max(1, door.maxHp), 0, 1);
    if (door.cracks) door.cracks.forEach((c, i) => { c.visible = !door.broken && ratio < 0.75 && i < Math.ceil((1 - ratio) * 5); });
    if (door.broken) {
      door.panelMat.color.set('#2e2a25'); door.panelMat.metalness = 0.1; door.panelMat.roughness = 0.95;
      if (door.panelMat.emissive) { door.panelMat.emissive.set('#000000'); door.panelMat.emissiveIntensity = 0; }
      return;
    }
    const col = new THREE.Color(tier.color || '#6b4a30');
    if (ratio < 0.45) col.multiplyScalar(0.72);
    if (ratio < 0.2) col.multiplyScalar(0.8);
    door.panelMat.color.copy(col); door.panelMat.metalness = tier.metal ?? 0.1; door.panelMat.roughness = tier.rough ?? 0.85;
    if (door.panelMat.emissive) {
      if (tier.level >= 5) { door.panelMat.emissive.set(tier.key === 'titanium' ? '#1c4e5c' : '#231c0e'); door.panelMat.emissiveIntensity = tier.key === 'titanium' ? 0.55 : 0.75; }
      else { door.panelMat.emissive.set('#000000'); door.panelMat.emissiveIntensity = 0; }
    }
    if (door.emblem && door.emblem.material && door.emblem.material.color) {
      if (tier.level >= 5) { door.emblem.material.color.set(tier.key === 'titanium' ? '#63d8f0' : '#c9a14a'); }
    }
  }

  setDoorOwner(room, ownerId, level = 0, hp = null) {
    const d = room.door;
    d.ownerId = ownerId; d.level = level;
    const tier = getDoorTier(level);
    d.maxHp = tier.hp;
    d.hp = hp != null ? Math.min(hp, d.maxHp) : d.maxHp;
    d.broken = d.hp <= 0; d.opened = false; d.openTarget = 0; d.openAmt = 0;
    this.updateDoorVisual(d);
    if (room.wallSides) this.ensureRoomWalls(room);
    return d;
  }

  breakDoor(door) {
    if (door.broken) return;
    door.hp = 0; door.broken = true; door.opened = true; door.openTarget = 1;
    this.updateDoorVisual(door);
    // debris coloured by the door material
    const tier = getDoorTier(door.level);
    const debris = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.3 + Math.random() * 0.7, 0.08, 0.16), flat(tier.color || '#5a5148', { roughness: 0.9, metalness: (tier.metal || 0.1) * 0.7 }));
      m.position.set(door.mid.x + (Math.random() - 0.5) * 1.7, 0.06 + Math.random() * 0.05, door.mid.z + (Math.random() - 0.5) * 1.7);
      m.rotation.set(Math.random() * 0.4, Math.random() * 6, (Math.random() - 0.5) * 0.5); debris.add(m);
    }
    this.scene.add(debris);
  }

  // ============================================================ FORTIFICATION WALLS
  /** Build upgradeable interior wall panels for a room (called when a room gets an owner). */
  ensureRoomWalls(room) {
    if (!room || room._wallsBuilt || !room.wallSides) return;
    room._wallsBuilt = true;
    for (const side of WALL_SIDES) {
      const sec = room.wallSides[side];
      const dx = side === 'E' ? 1 : side === 'W' ? -1 : 0, dy = side === 'S' ? 1 : side === 'N' ? -1 : 0;
      const layout = [];
      for (let gy = room.y0; gy <= room.y1; gy++) for (let gx = room.x0; gx <= room.x1; gx++) {
        const nx = gx + dx, ny = gy + dy;
        if (nx >= room.x0 && nx <= room.x1 && ny >= room.y0 && ny <= room.y1) continue;
        const c = gy * this.C + gx;
        const inGrid = this.inGrid(nx, ny);
        const nc = inGrid ? ny * this.C + nx : -1;
        const nr = inGrid ? this.reg[nc] : -1;
        if (inGrid && nr === room.id) continue;
        if (inGrid && nr >= 0 && this.edgeDoor(c, nc)) continue; // doorway goes here
        const wc = this.cellCenter(gx, gy);
        const bx = wc.x + dx * CELL / 2, bz = wc.z + dy * CELL / 2;
        layout.push({ bx, bz, dx, dy, seed: layout.length + room.id * 7 + gx * 3 + gy * 5 });
      }
      sec.panels = layout;
      // the firing-port panel is the segment closest to the middle of this wall side
      const mid = this.cellCenter((room.x0 + room.x1) / 2, (room.y0 + room.y1) / 2);
      let best = -1, bd = Infinity;
      layout.forEach((p, i) => { const d = Math.abs((dx ? p.bz - mid.z : p.bx - mid.x)); if (d < bd) { bd = d; best = i; } });
      sec.portIdx = best;
      this.refreshWallSide(room, side);
    }
  }
  /** Install or upgrade a firing port in a wall section. */
  installPort(room, side, level, hp = null) {
    const sec = room?.wallSides?.[side]; if (!sec) return null;
    const old = sec.port;
    sec.port = { level, open: true, hp: hp != null ? hp : 90 + level * 70, maxHp: 90 + level * 70 };
    if (old && old.hp != null) sec.port.hp = Math.min(sec.port.maxHp, old.hp + 40);
    this.refreshWallSide(room, side);
    return sec.port;
  }
  /** World point and inward/outward direction of a wall firing port. */
  portInfo(room, side) {
    const sec = room?.wallSides?.[side]; if (!sec || !sec.port || sec.portIdx < 0) return null;
    const p = sec.panels[sec.portIdx]; if (!p) return null;
    return { x: p.bx + p.dx * 0.25, y: 1.3, z: p.bz + p.dy * 0.25, dx: p.dx, dy: p.dy, sec, hp: sec.port.hp, maxHp: sec.port.maxHp };
  }
  /** Would a shot crossing the wall section at this world point pass through the firing port aperture? */
  portPass(wi, wx, wy, wz) {
    const sec = wi?.sec, port = sec?.port;
    if (!port || port.open === false || port.hp <= 0 || sec.breached || sec.portIdx < 0) return false;
    const p = sec.panels[sec.portIdx]; if (!p) return false;
    const along = p.dx ? (wz - p.bz) : (wx - p.bx);
    return Math.abs(along) <= 0.52 && wy >= 1.03 && wy <= 1.60;
  }
  _wallMat(tier, c) {
    const key = tier.key + '|' + (tier.mk || 0) + '|' + c;
    this._wallMatCache = this._wallMatCache || {};
    if (this._wallMatCache[key]) return this._wallMatCache[key];
    let mat;
    if (tier.key === 'sheetrock') mat = standard('plaster', '#d0cabc', { roughness: 0.96 });
    else if (tier.key === 'wood') mat = standard('wood', '#7a5538', { roughness: 0.86 });
    else if (tier.key === 'concrete') mat = standard('concrete_wall', '#858883', { roughness: 0.94 });
    else if (tier.key === 'iron') mat = standard('metal', '#6b5b4c', { roughness: 0.64, metalness: 0.68 });
    else if (tier.key === 'steel') mat = standard('metal', '#3b4652', { roughness: 0.38, metalness: 0.86 });
    else { mat = standard('metal', '#a9bdd0', { roughness: 0.24, metalness: 0.9 }); mat.emissive = new THREE.Color('#173d48'); mat.emissiveIntensity = 0.3; }
    if (tier.mk) { mat = mat.clone(); mat.color.offsetHSL(((tier.mk || 1) * 0.07) % 1, 0.04, 0); if (mat.emissive) mat.emissiveIntensity = 0.45; }
    this._wallMatCache[key] = mat;
    return mat;
  }
  /** Rebuild the 3D panels for one wall section to match its tier and damage state. */
  refreshWallSide(room, side) {
    if (!room || !room.wallSides) return;
    const sec = room.wallSides[side]; const tier = getWallTier(sec.tier);
    const ratio = clamp(sec.hp / Math.max(1, sec.maxHp), 0, 1);
    if (!sec.group) { sec.group = new THREE.Group(); this.scene.add(sec.group); }
    while (sec.group.children.length) sec.group.remove(sec.group.children[0]);
    const mat = this._wallMat(tier, tier.key === 'titanium' ? '#9fb4c6' : tier.color).clone();
    const baseCol = new THREE.Color(tier.key === 'titanium' ? (tier.mk ? new THREE.Color('#9fb4c6').offsetHSL((tier.mk * 0.07) % 1, 0.04, 0) : new THREE.Color('#9fb4c6')) : new THREE.Color(tier.color));
    if (ratio < 0.6) baseCol.multiplyScalar(0.78 + ratio * 0.22);
    if (sec.breached) baseCol.multiplyScalar(0.35);
    mat.color.copy(baseCol);
    const accentBase = flat(tier.accent || '#7d766a', { roughness: 0.6, metalness: tier.key === 'iron' || tier.key === 'steel' || tier.key === 'titanium' ? 0.6 : 0.15 });
    const accent = accentBase.clone();
    const glow = tier.key === 'titanium' ? flat('#63d8f0', { emissive: '#63d8f0', emissiveIntensity: 0.85, roughness: 0.3 }) : null;
    const crackMat = flat('#171412', { roughness: 0.95 });
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mk = (m, x, y, z, sx, sy, sz, rx, rz) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); if (rx) mesh.rotation.x = rx; if (rz) mesh.rotation.z = rz; sec.group.add(mesh); return mesh; };
    const floorPanels = [];
    sec.panels.forEach((p, pi) => {
      const { bx, bz, dx, dy, seed } = p;
      const px = bx - dx * 0.09, pz = bz - dy * 0.09;
      // Firing port: a real aperture cut into the panel (solid wall above, below and beside the slot).
      if (sec.port && sec.portIdx === pi && !sec.breached) {
        const PY0 = 1.02, PY1 = 1.60, HW = 0.54;
        const frameM = flat(sec.port.level >= 3 ? '#9fb8cc' : sec.port.level >= 2 ? '#687684' : '#4b4f55', { roughness: 0.38, metalness: 0.82 });
        const dark = flat('#040506', { roughness: 0.96 });
        const whole = dx ? 0.12 : CELL - 0.02, wholeZ = dy ? 0.12 : CELL - 0.02;
        if (sec.port.hp <= 0) {
          mk(mat, px, WALL_H / 2, pz, whole, WALL_H - 0.02, wholeZ);
        } else {
          mk(mat, px, PY0 / 2, pz, whole, PY0, wholeZ);
          mk(mat, px, (PY1 + WALL_H) / 2, pz, whole, WALL_H - PY1, wholeZ);
          const jamb = Math.max(0.05, (CELL - HW * 2) / 2);
          for (const s of [-1, 1]) {
            const off = s * (HW + jamb / 2);
            mk(mat, dx ? px : px + off, (PY0 + PY1) / 2, dx ? pz + off : pz, dx ? 0.12 : jamb, PY1 - PY0, dy ? 0.12 : jamb);
          }
          // aperture slot (dark open interior) + reinforced frame around it
          mk(dark, px, (PY0 + PY1) / 2, pz, dx ? 0.04 : HW * 2, PY1 - PY0 - 0.02, dy ? 0.04 : HW * 2);
          const fSx = dx ? 0.24 : HW * 2 + 0.14, fSz = dy ? 0.24 : HW * 2 + 0.14;
          mk(frameM, px - dx * 0.02, PY0 - 0.035, pz - dy * 0.02, fSx, 0.07, fSz);
          mk(frameM, px - dx * 0.02, PY1 + 0.035, pz - dy * 0.02, fSx, 0.07, fSz);
          for (const s of [-1, 1]) {
            const off = s * (HW + 0.035);
            mk(frameM, dx ? px - dx * 0.02 : px + off, (PY0 + PY1) / 2, dx ? pz + off : pz - dy * 0.02, dx ? 0.24 : 0.07, PY1 - PY0 + 0.14, dy ? 0.24 : 0.07);
          }
          // steel shutter (closed when the port is locked down) and status LED
          if (sec.port.open === false) mk(frameM, px - dx * 0.05, (PY0 + PY1) / 2, pz - dy * 0.05, dx ? 0.16 : HW * 2, PY1 - PY0, dy ? 0.16 : HW * 2);
          const led = flat(sec.port.level >= 2 ? '#63d8f0' : '#ff9c4a', { emissive: sec.port.level >= 2 ? '#63d8f0' : '#ff9c4a', emissiveIntensity: 0.9, roughness: 0.3 });
          mk(led, px - dx * 0.16, PY1 + 0.14, pz - dy * 0.16, 0.05, 0.05, 0.05);
          if (sec.port.hp < sec.port.maxHp * 0.5) mk(crackMat, px - dx * 0.16, PY0 + 0.25, pz - dy * 0.16, dx ? 0.02 : 0.1, 0.4, dy ? 0.02 : 0.1, 0.5, 0.5);
        }
        p.port = true;
        return;
      }
      p.port = false;
      const hidden = sec.breached && (seed % 3 !== 0);
      if (!hidden) {
        mk(mat, px, WALL_H / 2, pz, dx ? 0.12 : CELL - 0.02, WALL_H - 0.02, dy ? 0.12 : CELL - 0.02);
      }
      // trim sits proud of the panel, facing into the room
      const tx = bx - dx * 0.17, tz = bz - dy * 0.17;
      const along = (sx, sy, sz, y, off, m = accent, rot = 0) => {
        const lenAxis = dx ? 'z' : 'x';
        if (dx) mk(m, tx, y, tz + off, sx, sy, sz, 0, rot); else mk(m, tx + off, y, tz, sx, sy, sz, 0, rot);
      };
      if (!hidden) {
        if (tier.key === 'sheetrock') {
          // exposed seam and tape lines on cheap panels
          mk(accent, tx, 1.45, tz, dx ? 0.035 : CELL - 0.1, 0.045, dy ? 0.035 : CELL - 0.1);
          if (seed % 3 === 0) mk(crackMat, tx, 2.2, tz, dx ? 0.03 : 0.5, 0.02, dy ? 0.03 : 0.5, 0, 0.6);
        } else if (tier.key === 'wood') {
          for (const y of [0.55, 1.5, 2.45]) mk(accent, tx, y, tz, dx ? 0.045 : CELL - 0.08, 0.1, dy ? 0.045 : CELL - 0.08);
          mk(mat, tx, 1.0, tz, dx ? 0.05 : 0.08, 2.9, dy ? 0.05 : 0.08);
        } else if (tier.key === 'concrete') {
          mk(accent, tx, 1.5, tz, dx ? 0.035 : 0.05, 2.94, dy ? 0.035 : 0.05);
          mk(crackMat, tx, 2.1, tz, dx ? 0.03 : 0.026, 0.03, dy ? 0.03 : 0.026);
          mk(crackMat, bx - dx * 0.15, 1.1, bz - dy * 0.15, dx ? 0.03 : 0.026, 0.03, dy ? 0.03 : 0.026);
        } else if (tier.key === 'iron') {
          for (const y of [0.5, 1.5, 2.5]) mk(accent, tx, y, tz, dx ? 0.04 : CELL - 0.08, 0.08, dy ? 0.04 : CELL - 0.08);
          for (const y of [0.82, 1.22]) for (const off of [-0.6, 0.6]) mk(accent, dx ? tx : tx + off, y, dx ? tz + off : tz, 0.06, 0.06, 0.06);
        } else if (tier.key === 'steel') {
          mk(accent, tx, 1.55, tz, dx ? 0.05 : CELL - 0.06, 0.12, dy ? 0.05 : CELL - 0.06);
          for (const y of [0.35, 2.65]) mk(mat, tx, y, tz, dx ? 0.035 : 0.06, 0.18, dy ? 0.035 : 0.06);
          for (const y of [0.9, 2.1]) for (const off of [-0.65, 0.65]) mk(flat('#8a97a3', { roughness: 0.35, metalness: 0.8 }), dx ? tx : tx + off, y, dx ? tz + off : tz, 0.055, 0.055, 0.055);
        } else if (tier.key === 'titanium') {
          mk(glow, tx, 2.2, tz, dx ? 0.04 : CELL - 0.14, 0.07, dy ? 0.04 : CELL - 0.14);
          for (const y of [0.35, 1.1]) for (const off of [-0.68, 0.68]) mk(mat, dx ? tx : tx + off, y, dx ? tz + off : tz, dx ? 0.04 : 0.16, 0.16, dy ? 0.04 : 0.16, 0, 0.5);
        }
        // damage cracks grow as the section loses health
        if (!sec.breached) {
          if (ratio < 0.72) { mk(crackMat, bx - dx * 0.155, 1.7 + (seed % 5) * 0.12, bz - dy * 0.155, dx ? 0.02 : 0.09, 0.5, dy ? 0.02 : 0.09, 0, dx ? 0.7 : 0.7); }
          if (ratio < 0.4) { mk(crackMat, bx - dx * 0.155, 0.9 + (seed % 4) * 0.15, bz - dy * 0.155, dx ? 0.02 : 0.11, 0.65, dy ? 0.02 : 0.11, dx ? 0.9 : 0, 0.9); }
          if (ratio < 0.18) { mk(crackMat, bx - dx * 0.155, 1.5, bz - dy * 0.155, dx ? 0.02 : 0.13, 0.85, dy ? 0.02 : 0.13, dx ? 0.6 : 0, 0.6); }
        }
      } else {
        floorPanels.push(p);
      }
    });
    sec.group.userData.floorPanels = floorPanels;
  }
  /** Set a wall section's material tier. hp defaults to the new tier's full health. */
  setWallTier(room, side, tierLevel, hp = null) {
    if (!room?.wallSides?.[side]) return;
    const sec = room.wallSides[side]; const tier = getWallTier(tierLevel);
    sec.tier = Math.max(1, Math.floor(tierLevel)); sec.maxHp = tier.hp;
    sec.hp = hp != null ? clamp(hp, 0, sec.maxHp) : sec.maxHp;
    sec.breached = sec.hp <= 0;
    this.refreshWallSide(room, side);
  }
  /** Rooms that a base can expand into next: unowned rooms close to any of the base's current rooms. */
  expansionCandidates(baseRoom) {
    if (!baseRoom) return [];
    const ids = [baseRoom.id, ...(baseRoom.extraRoomIds || [])];
    const baseCells = [];
    for (const rid of ids) {
      const r = this.rooms[rid]; if (!r) continue;
      for (let gy = r.y0; gy <= r.y1; gy++) for (let gx = r.x0; gx <= r.x1; gx++) baseCells.push({ gx, gy });
    }
    const out = [];
    for (const room of this.rooms) {
      if (!room || ids.includes(room.id)) continue;
      if (room.ownerId != null || room.claimed) continue;
      let best = Infinity;
      for (let gy = room.y0; gy <= room.y1 && best > 1; gy++) for (let gx = room.x0; gx <= room.x1; gx++) {
        for (const b of baseCells) { const d = Math.abs(b.gx - gx) + Math.abs(b.gy - gy); if (d < best) best = d; }
        if (best <= 1) break;
      }
      if (best <= 3) out.push({ room, dist: best });
    }
    out.sort((a, b) => a.dist - b.dist || a.room.id - b.room.id);
    return out;
  }
  /** Transfer an unowned room into a base. Door ownership, walls and collision update immediately. */
  claimRoom(target, baseRoom, ownerId) {
    if (!target || !baseRoom || target.ownerId != null || target.claimed) return false;
    target.ownerId = ownerId; target.kind = 'expansion'; target.baseId = baseRoom.id; target.claimed = true; target.built = true;
    if (!baseRoom.extraRoomIds.includes(target.id)) baseRoom.extraRoomIds.push(target.id);
    this.setDoorOwner(target, ownerId, baseRoom.door.level, null);
    // defensive walls for the new room
    for (const side of WALL_SIDES) {
      const wt = baseRoom.wallSides?.[side]?.tier ?? 1;
      this.setWallTier(target, side, wt);
    }
    return true;
  }
  // ---------- Hallway barricades & traps ----------
  edgeBarricade(a, b) {
    if (!this.barricades.length) return null;
    const k = this.edgeKey(a, b);
    for (const bc of this.barricades) if (!bc.broken && bc.key === k) return bc;
    return null;
  }
  placeBarricade(type, cellA, cellB, ownerId, def, hp = null) {
    const key = this.edgeKey(cellA, cellB);
    if (this.edgeBarricade(cellA, cellB) || this.edgeDoor(cellA, cellB)) return null;
    const a = this.cellCenter(cellA), b = this.cellCenter(cellB);
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    const acrossZ = Math.abs(a.z - b.z) > 0.01; // boundary is perpendicular to z → barrier spans x
    const g = new THREE.Group();
    const color = def.color || '#7a5a3a', metal = def.metal || 0.1;
    const bodyM = flat(color, { roughness: def.tier >= 3 ? 0.45 : 0.85, metalness: metal });
    const trimM = flat(def.trim || '#3c3a37', { roughness: 0.5, metalness: Math.min(0.85, metal * 1.3 + 0.15) });
    const w = CELL - 0.12, h = def.height || 1.5, th = 0.16 + def.tier * 0.035;
    const add = (m, x, y, z, sx, sy, sz) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m); mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh; };
    const sx = acrossZ ? w : th, sz = acrossZ ? th : w;
    // stacked planks / plates
    const planks = def.tier >= 3 ? 1 : 4;
    if (planks === 1) {
      add(bodyM, 0, h / 2, 0, sx, h, sz);
      const step = acrossZ ? [0.34, -0.34] : [0.34, -0.34];
      for (const o of step) add(trimM, acrossZ ? 0 : 0, h * (0.35 + o * 0.5 + 0.2), acrossZ ? o : 0, acrossZ ? th * 1.5 : w * 0.94, 0.07, acrossZ ? w * 0.94 : th * 1.5);
    } else {
      for (let i = 0; i < planks; i++) add(bodyM, 0, 0.14 + i * (h / planks), 0, sx, h / planks - 0.04, sz);
      for (const o of [-w * 0.32, w * 0.32]) add(trimM, acrossZ ? o : 0, h / 2, acrossZ ? 0 : o, acrossZ ? 0.1 : th * 1.4, h, acrossZ ? th * 1.4 : 0.1);
    }
    for (const s of [-1, 1]) {
      const foot = add(trimM, acrossZ ? s * w * 0.38 : 0, 0.08, acrossZ ? 0 : s * w * 0.38, acrossZ ? 0.34 : th * 2.2, 0.16, acrossZ ? th * 2.2 : 0.34);
      foot.castShadow = false;
    }
    g.position.set(mx, 0, mz);
    this.scene.add(g);
    const bc = {
      id: 'bc' + (this._barricadeSeq++), kind: type, tier: def.tier || 1, key, a: cellA, b: cellB, x: mx, z: mz,
      ownerId, hp: hp != null ? hp : def.hp, maxHp: def.hp, broken: false, mesh: g,
    };
    this.barricades.push(bc);
    return bc;
  }
  barricadeAt(x, z, range = 2.2) {
    let best = null, bd = range;
    for (const bc of this.barricades) {
      if (bc.broken) continue;
      const d = Math.hypot(bc.x - x, bc.z - z); if (d < bd) { bd = d; best = bc; }
    }
    return best;
  }
  /** Refresh barricade visuals to show damage, or remove it from the scene when destroyed. */
  refreshBarricade(bc) {
    if (!bc.mesh) return;
    if (bc.broken) { bc.mesh.visible = false; return; }
    const ratio = clamp(bc.hp / Math.max(1, bc.maxHp), 0, 1);
    bc.mesh.scale.y = 0.72 + ratio * 0.28;
    bc.mesh.rotation.z = ratio < 0.5 ? (1 - ratio) * 0.06 : 0;
  }
  trapAtCell(cell) {
    if (cell < 0) return null;
    for (const t of this.hallTraps) if (t.armed && t.cell === cell) return t;
    return null;
  }
  placeHallTrap(type, x, z, cell, ownerId, def) {
    if (this.hallTraps.some(t => t.cell === cell && t.armed)) return null;
    const g = new THREE.Group();
    const c = this.cellCenter(cell);
    const baseM = flat(def.color || '#3a3d40', { roughness: 0.55, metalness: def.metal || 0.4 });
    const glow = flat(def.glow || '#ff5b3a', { emissive: def.glow || '#ff5b3a', emissiveIntensity: 0.9, roughness: 0.35 });
    const add = (m, px, py, pz, sx, sy, sz) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m); mesh.position.set(px, py, pz); mesh.scale.set(sx, sy, sz); g.add(mesh); return mesh; };
    add(baseM, 0, 0.03, 0, 0.62, 0.06, 0.62);
    add(baseM, 0, 0.16, 0, 0.2, 0.24, 0.2);
    const led = add(glow, 0, 0.31, 0, 0.09, 0.06, 0.09);
    if (type === 'tripwire' || type === 'snare') { add(baseM, 0.32, 0.2, 0, 0.03, 0.03, 0.56); add(baseM, -0.32, 0.2, 0, 0.03, 0.03, 0.56); }
    if (type === 'shock') { for (const s of [-0.4, 0.4]) add(glow, s, 0.04, s, 0.09, 0.03, 0.09); }
    g.position.set(c.x, 0, c.z);
    this.scene.add(g);
    const tr = { id: 'tr' + (this._trapSeq++), kind: type, x: c.x, z: c.z, cell, ownerId, hp: def.hp || 45, armed: true, at: 0, mesh: g, led };
    this.hallTraps.push(tr);
    return tr;
  }
  removeHallTrap(tr) {
    tr.armed = false; if (tr.mesh) tr.mesh.visible = false;
  }
  wallSideAtPosition(room, x, z) {
    if (!room) return 'N';
    const minX = (room.x0 - (this.C - 1) / 2) * CELL - CELL / 2, maxX = (room.x1 - (this.C - 1) / 2) * CELL + CELL / 2;
    const minZ = (room.y0 - (this.R - 1) / 2) * CELL - CELL / 2, maxZ = (room.y1 - (this.R - 1) / 2) * CELL + CELL / 2;
    const d = { W: x - minX, E: maxX - x, N: z - minZ, S: maxZ - z };
    let best = 'N'; for (const k of WALL_SIDES) if (d[k] < d[best]) best = k;
    return { side: best, dist: Math.max(0, d[best]) };
  }
  /** Which owned room wall section (if any) lies between two neighbouring cells? */
  wallInfoForCrossing(c1, c2) {
    if (c1 < 0 || c2 < 0) return null;
    const r1 = this.reg[c1], r2 = this.reg[c2];
    let roomId = -1;
    if (r1 > 0 && this.rooms[r1]?._wallsBuilt) roomId = r1;
    else if (r2 > 0 && this.rooms[r2]?._wallsBuilt) roomId = r2;
    if (roomId < 0) return null;
    const room = this.rooms[roomId];
    const gx1 = c1 % this.C, gy1 = Math.floor(c1 / this.C), gx2 = c2 % this.C, gy2 = Math.floor(c2 / this.C);
    let dx, dy;
    if (r1 === roomId) { dx = gx2 - gx1; dy = gy2 - gy1; } else { dx = gx1 - gx2; dy = gy1 - gy2; }
    const side = dx > 0 ? 'E' : dx < 0 ? 'W' : dy > 0 ? 'S' : 'N';
    const sec = room.wallSides[side];
    return sec ? { room, side, sec, tier: getWallTier(sec.tier) } : null;
  }

  doorPassable(door, actor) {
    if (!door) return false;
    if (door.broken) return true;
    if (door.ownerId == null) return true;
    if (actor && (actor.id === door.ownerId || actor.team === 'player')) return true;
    return !!door.opened;
  }

  // ---------- Movement / collision ----------
  edgeAllowed(cellA, cellB, actor, opts = null) {
    if (cellA < 0 || cellB < 0) return false;
    const ra = this.reg[cellA], rb = this.reg[cellB];
    if (rb < 0) return false;
    // barricades block movement across a hallway edge unless the actor owns it (or is planning a breach)
    if (this.barricades.length) {
      const bc = this.edgeBarricade(cellA, cellB);
      if (bc) {
        const owner = actor && (actor.id === bc.ownerId || actor.team === 'player');
        if (!owner && !(opts && opts.forPath)) return false;
      }
    }
    if (ra === rb) return true;
    const d = this.edgeDoor(cellA, cellB);
    return d ? this.doorPassable(d, actor) : false;
  }

  _boundaryOpen(c1, c2, actor) {
    const C = this.C, g1x = c1 % C, g1y = Math.floor(c1 / C), g2x = c2 % C, g2y = Math.floor(c2 / C);
    const dx = Math.sign(g2x - g1x), dy = Math.sign(g2y - g1y);
    if (dx && dy) {
      const a = g1y * C + (g1x + dx), b = (g1y + dy) * C + g1x;
      return (this.edgeAllowed(c1, a, actor) && this.edgeAllowed(a, c2, actor)) || (this.edgeAllowed(c1, b, actor) && this.edgeAllowed(b, c2, actor));
    }
    return this.edgeAllowed(c1, c2, actor);
  }

  canStandAt(x, z, actor, radius = 0.36, ignoreFurniture = false) {
    const c = this.cellAt(x, z);
    if (c < 0) return false;
    const myReg = this.reg[c];
    if (myReg < 0) return false;
    for (const [ox, oz] of SAMPLE_DIRS) {
      const s = this.cellAt(x + ox * radius, z + oz * radius);
      if (s < 0 || this.reg[s] < 0) return false;
      if (s !== c && this.reg[s] !== myReg) { if (!this._boundaryOpen(c, s, actor)) return false; }
      else if (s !== c && this.barricades.length && this.reg[s] === 0) {
        const bc = this.edgeBarricade(c, s);
        if (bc && !(actor && (actor.id === bc.ownerId || actor.team === 'player'))) return false;
      }
    }
    if (ignoreFurniture) return true;
    if (myReg > 0) {
      const cols = this.rooms[myReg].colliders;
      for (let i = 0; i < cols.length; i++) { const col = cols[i]; const rr = radius + col.r; if ((x - col.x) ** 2 + (z - col.z) ** 2 < rr * rr) return false; }
    }
    for (let i = 0; i < this.corridorColliders.length; i++) { const col = this.corridorColliders[i]; const rr = radius + col.r; if ((x - col.x) ** 2 + (z - col.z) ** 2 < rr * rr) return false; }
    return true;
  }

  moveActor(actor, dx, dz, radius = 0.36, ignoreFurniture = false) {
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return 1;
    const steps = Math.max(1, Math.ceil(len / 0.16)), sx = dx / steps, sz = dz / steps;
    let moved = 0;
    for (let i = 0; i < steps; i++) {
      if (this.canStandAt(actor.x + sx, actor.z + sz, actor, radius, ignoreFurniture)) { actor.x += sx; actor.z += sz; moved++; }
      else if (Math.abs(sx) > 1e-5 && this.canStandAt(actor.x + sx, actor.z, actor, radius, ignoreFurniture)) { actor.x += sx; moved += 0.7; }
      else if (Math.abs(sz) > 1e-5 && this.canStandAt(actor.x, actor.z + sz, actor, radius, ignoreFurniture)) { actor.z += sz; moved += 0.7; }
      else break;
    }
    return moved / steps;
  }

  // ---------- Pathfinding ----------
  nearestCellFor(x, z, region = null) {
    let c = this.cellAt(x, z);
    if (c >= 0 && this.reg[c] >= 0 && (region === null || this.reg[c] === region)) return c;
    let best = -1, bd = Infinity;
    for (let i = 0; i < this.reg.length; i++) {
      const r = this.reg[i]; if (r < 0) continue; if (region !== null && r !== region) continue;
      const gx = i % this.C, gy = Math.floor(i / this.C); const cx = (gx - (this.C - 1) / 2) * CELL, cz = (gy - (this.R - 1) / 2) * CELL;
      const d = (cx - x) ** 2 + (cz - z) ** 2; if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  findPath(sx, sz, tx, tz, actor, opts = {}) {
    const C = this.C, reg = this.reg;
    const start = this.nearestCellFor(sx, sz, opts.startRegion ?? null);
    let goalRegion = opts.goalRegion;
    const goal = this.nearestCellFor(tx, tz, goalRegion ?? null);
    if (start < 0 || goal < 0) return null;
    if (goalRegion === undefined && reg[goal] !== reg[start]) {
      // might still be reachable through doors; A* decides
    }
    const open = [start]; const came = new Map(); const gScore = new Map(); gScore.set(start, 0);
    const fScore = new Map(); fScore.set(start, this._heur(start, goal));
    const closed = new Set(); let guard = 0;
    while (open.length && guard++ < 5000) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (fScore.get(open[i]) < fScore.get(open[bi])) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur === goal) break;
      if (closed.has(cur)) continue; closed.add(cur);
      const gx = cur % C, gy = Math.floor(cur / C);
      for (const [dx, dy] of DIRS) {
        const nx = gx + dx, ny = gy + dy; if (!this.inGrid(nx, ny)) continue;
        const n = ny * C + nx; if (reg[n] < 0 || closed.has(n)) continue;
        if (!this.edgeAllowed(cur, n, actor, actor && actor.isNPC ? { forPath: true } : null)) continue;
        let extra = reg[n] !== reg[cur] ? 0.6 : 0;
        if (actor && actor.isNPC) {
          // NPCs plan through barricades (they will breach them) and skilled survivors avoid known hallway traps
          if (this.barricades.length && this.edgeBarricade(cur, n)) extra += 10;
          const ts = actor.ai?.trapSense || 0;
          if (ts > 0 && this.hallTraps.length) { const tr = this.trapAtCell(n); if (tr && tr.ownerId !== actor.id) extra += ts >= 0.8 ? 45 : ts * 8; }
        }
        const tentative = gScore.get(cur) + 1 + extra;
        if (tentative < (gScore.get(n) ?? Infinity)) {
          came.set(n, cur); gScore.set(n, tentative); fScore.set(n, tentative + this._heur(n, goal));
          if (!open.includes(n)) open.push(n);
        }
      }
    }
    if (!came.has(goal) && goal !== start) return null;
    const cells = [goal]; let cur = goal, cnt = 0;
    while (cur !== start && cnt++ < 3000) { cur = came.get(cur); if (cur === undefined) return null; cells.push(cur); }
    cells.reverse();
    const pts = [];
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]; const p = this.cellCenter(c);
      if (i === cells.length - 1) {
        // use exact target if it lies in the goal cell and is stand-able
        const tc = this.cellAt(tx, tz);
        if (tc === c && this.canStandAt(tx, tz, actor, 0.35, true)) pts.push({ x: tx, z: tz, cell: c });
        else pts.push({ x: p.x, z: p.z, cell: c });
      } else pts.push({ x: p.x, z: p.z, cell: c });
    }
    if (pts.length > 1 && Math.hypot(pts[0].x - sx, pts[0].z - sz) < 0.45) pts.shift();
    return pts;
  }

  _heur(a, b) { const C = this.C; return Math.abs((a % C) - (b % C)) + Math.abs(Math.floor(a / C) - Math.floor(b / C)); }

  roomDoorOutsidePoint(room) {
    const p = this.cellCenter(room.door.outside.x, room.door.outside.y);
    return { x: p.x, z: p.z, cell: this.cellIdx(room.door.outside.x, room.door.outside.y) };
  }

  // ---------- Line of sight & bullet ray ----------
  _sightEdge(a, b) {
    const ra = this.reg[a], rb = this.reg[b];
    if (rb < 0) return false;
    if (ra === rb) return true;
    const d = this.edgeDoor(a, b);
    if (!d) return false;
    return d.broken || d.ownerId == null || d.opened;
  }

  hasLOS(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 0.01) return true;
    const steps = Math.ceil(len / 0.22);
    let prev = this.cellAt(ax, az);
    if (prev < 0 || this.reg[prev] < 0) return false;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, px = ax + dx * t, pz = az + dz * t;
      const c = this.cellAt(px, pz);
      if (c < 0 || this.reg[c] < 0) return false;
      if (c !== prev) {
        const pgx = prev % this.C, pgy = Math.floor(prev / this.C), cgx = c % this.C, cgy = Math.floor(c / this.C);
        const ddx = Math.sign(cgx - pgx), ddy = Math.sign(cgy - pgy);
        let ok;
        if (ddx && ddy) {
          const a = pgy * this.C + pgx + ddx, b = (pgy + ddy) * this.C + pgx;
          ok = (this._sightEdge(prev, a) && this._sightEdge(a, c)) || (this._sightEdge(prev, b) && this._sightEdge(b, c));
        } else ok = this._sightEdge(prev, c);
        if (!ok) return false;
        prev = c;
      }
    }
    return true;
  }

  /** Walk a ray through walls and doors. Direction dir is a THREE.Vector3-like object. Returns hit info. */
  raycastWorld(ox, oy, oz, dir, maxDist, opts = {}) {
    const hx = Math.hypot(dir.x, dir.z);
    let prev = this.cellAt(ox, oz);
    let wallHit = null;
    const wallHits = [];
    if (hx > 1e-5 && prev >= 0) {
      const step = 0.2, n = Math.ceil(maxDist / step);
      for (let i = 1; i <= n; i++) {
        const t = i * step; if (t > maxDist) break;
        const px = ox + dir.x * t, pz = oz + dir.z * t;
        const c = this.cellAt(px, pz);
        if (c < 0 || this.reg[c] < 0) { wallHit = { t, type: 'wall' }; break; }
        if (c !== prev) {
          const pgx = prev % this.C, pgy = Math.floor(prev / this.C), cgx = c % this.C, cgy = Math.floor(c / this.C);
          const ddx = Math.sign(cgx - pgx), ddy = Math.sign(cgy - pgy);
          // Crossing between two cells of the same room (or corridor): open floor, no wall.
          const sameRegion = this.reg[c] === this.reg[prev];
          if (!sameRegion && ddx && ddy) { wallHit = { t, type: 'wall' }; break; }
          if (this.barricades.length && !opts.ignoreBarricades) {
            const bc = this.edgeBarricade(prev, c);
            if (bc) { wallHit = { t, type: 'barricade', barricade: bc }; break; }
          }
          if (sameRegion) { prev = c; continue; }
          const door = this.edgeDoor(prev, c);
          if (!door) {
            const wi = this.wallInfoForCrossing(prev, c);
            // bullets can pass through some wall materials. opts.penetrate decides; damage is applied by the caller.
            if (wi && opts.penetrate) {
              const res = opts.penetrate(wi, t);
              if (res && res.pass) { wallHits.push({ ...wi, t, res }); prev = c; continue; }
              wallHit = { t, type: 'wall', wall: wi, blocked: res || null }; break;
            }
            wallHit = { t, type: 'wall', wall: wi || null }; break;
          }
          if (door.broken || door.opened || door.openAmt > 0.55 || door.ownerId == null) { prev = c; continue; }
          wallHit = { t, type: 'door', door }; break;
        }
      }
    }
    // vertical bounds
    let vt = null, vtype = null;
    if (dir.y < -1e-5) { vt = (0.02 - oy) / dir.y; vtype = 'floor'; }
    else if (dir.y > 1e-5) { vt = (WALL_H - 0.05 - oy) / dir.y; vtype = 'ceiling'; }
    if (vt != null && vt > 0.2 && vt <= maxDist && (!wallHit || vt < wallHit.t)) return { t: vt, type: vtype, hits: wallHits };
    if (wallHit) { wallHit.hits = wallHits; return wallHit; }
    return { t: maxDist, type: 'none', hits: wallHits };
  }

  // ---------- Rendering ----------
  _buildGraphics() {
    const { scene, C, R, reg, theme, map } = this;
    // ----- Floors -----
    const groups = new Map();
    for (let gy = 0; gy < R; gy++) for (let gx = 0; gx < C; gx++) {
      const c = gy * C + gx, r = reg[c]; if (r < 0) continue;
      let style, color;
      if (r === 0) { style = 'concrete'; color = theme.floorCorr; }
      else { const room = this.rooms[r]; style = room.floorStyle; color = room.floorColor; }
      const key = style + '|' + color;
      if (!groups.has(key)) groups.set(key, { style, color, cells: [] });
      groups.get(key).cells.push(c);
    }
    const plane = new THREE.PlaneGeometry(1, 1), dummy = new THREE.Object3D();
    for (const g of groups.values()) {
      const mat = standard(g.style, g.color, { roughness: g.style === 'metal' ? 0.5 : 0.88, metalness: g.style === 'metal' ? 0.5 : 0.05 });
      const mesh = new THREE.InstancedMesh(plane, mat, g.cells.length);
      g.cells.forEach((c, i) => {
        const p = this.cellCenter(c);
        dummy.position.set(p.x, 0.015, p.z); dummy.rotation.set(-Math.PI / 2, 0, 0); dummy.scale.set(CELL, CELL, 1); dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        const v = 0.82 + ((c * 37) % 23) / 23 * 0.2; mesh.setColorAt(i, new THREE.Color(v, v, v));
      });
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.receiveShadow = false; mesh.frustumCulled = false;
      scene.add(mesh);
    }
    // ----- Ceilings -----
    const floorCells = [];
    for (let c = 0; c < reg.length; c++) if (reg[c] >= 0) floorCells.push(c);
    const ceilMat = standard('ceiling', theme.ceil, { roughness: 0.96 });
    const ceil = new THREE.InstancedMesh(plane, ceilMat, floorCells.length);
    floorCells.forEach((c, i) => {
      const p = this.cellCenter(c);
      dummy.position.set(p.x, WALL_H, p.z); dummy.rotation.set(Math.PI / 2, 0, 0); dummy.scale.set(CELL, CELL, 1); dummy.updateMatrix();
      ceil.setMatrixAt(i, dummy.matrix);
    });
    ceil.instanceMatrix.needsUpdate = true; ceil.frustumCulled = false; scene.add(ceil);

    // ----- Walls + skirting -----
    const walls = [], skirts = [];
    for (let gy = 0; gy < R; gy++) for (let gx = 0; gx < C; gx++) {
      const c = gy * C + gx, r = reg[c]; if (r < 0) continue;
      const wc = this.cellCenter(gx, gy);
      for (const [dx, dy] of DIRS) {
        const nx = gx + dx, ny = gy + dy;
        let ncell = -1, nr = -1;
        if (this.inGrid(nx, ny)) { ncell = ny * C + nx; nr = reg[ncell]; }
        if (nr === r) continue;
        // add each boundary once
        if (nr >= 0 && ncell < c) continue;
        const bx = wc.x + dx * CELL / 2, bz = wc.z + dy * CELL / 2;
        if (nr >= 0 && this.edgeDoor(c, ncell)) continue; // door frame goes here
        const seg = dx !== 0 ? { x: bx, z: wc.z, sx: 0.26, sz: CELL } : { x: wc.x, z: bz, sx: CELL, sz: 0.24 };
        walls.push(seg);
        skirts.push({ ...seg, dx, dy });
      }
    }
    const wallGeo = new THREE.BoxGeometry(1, 1, 1);
    const wallStyle = { apartment: 'plaster', hospital: 'concrete_wall', shelter: 'concrete_wall', hotel: 'plaster', industrial: 'brick' }[map.id] || 'plaster';
    const wallMat = standard(wallStyle, theme.wall, { roughness: 0.93 });
    const wallMesh = new THREE.InstancedMesh(wallGeo, wallMat, walls.length);
    walls.forEach((w, i) => { dummy.position.set(w.x, WALL_H / 2, w.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(w.sx, WALL_H, w.sz); dummy.updateMatrix(); wallMesh.setMatrixAt(i, dummy.matrix); });
    wallMesh.instanceMatrix.needsUpdate = true; wallMesh.frustumCulled = false; scene.add(wallMesh);
    const skirtMat = standard('wood', theme.wallDark, { roughness: 0.85 });
    const skirtMesh = new THREE.InstancedMesh(wallGeo, skirtMat, skirts.length);
    skirts.forEach((w, i) => {
      const inset = 0.05; // protrude slightly from wall into the room
      dummy.position.set(w.x - w.dx * inset, 0.12, w.z - w.dy * inset); dummy.rotation.set(0, 0, 0); dummy.scale.set(w.sx + Math.abs(w.dx) * 0.04 + (w.dx ? 0 : 0), 0.22, w.sz + (w.dy ? 0.04 : 0)); dummy.updateMatrix(); skirtMesh.setMatrixAt(i, dummy.matrix);
    });
    skirtMesh.instanceMatrix.needsUpdate = true; skirtMesh.frustumCulled = false; scene.add(skirtMesh);
  }

  _buildLamps() {
    const { theme, L, C, R } = this;
    const spots = [];
    const addSpot = (x, z, style, yaw = 0, intensity = 1) => {
      if (spots.some(s => (s.x - x) ** 2 + (s.z - z) ** 2 < 7)) return;
      spots.push({ x, z, style, yaw, intensity });
    };
    // corridor lamps along horizontal bands
    const idxX = [];
    for (let gx = 2; gx < C - 1; gx += 6) idxX.push(gx);
    for (const hb of L.hBands) {
      const gz = hb.y + (hb.h - 1) / 2;
      idxX.forEach((gx, i) => { const p = this.cellCenter(gx, gz); addSpot(p.x, p.z, 'corridor', 0, 1.0); });
    }
    const idxY = [];
    for (let gy = 2; gy < R - 1; gy += 6) idxY.push(gy);
    for (const vb of L.vBands) {
      const gx = vb.x + (vb.w - 1) / 2;
      idxY.forEach((gy) => { const p = this.cellCenter(gx, gy); addSpot(p.x, p.z, 'corridor', Math.PI / 2, 1.0); });
    }
    // room lamps
    for (const room of this.rooms) {
      if (!room) continue;
      const p = this.roomLocal(room, 0, room.depth * 0.52);
      addSpot(p.x, p.z, 'room', room.baseYaw, 1.06);
    }
    let i = 0;
    for (const s of spots) {
      const color = (s.style === 'corridor' && i % 4 === 3) ? theme.accent : theme.lamp;
      const { group, bulbMat } = buildLampMesh(color, s.style);
      group.position.set(s.x, WALL_H - (s.style === 'corridor' ? 0.16 : 0.03), s.z);
      group.rotation.y = s.yaw;
      this.scene.add(group);
      this.lamps.push({ x: s.x, z: s.z, y: 2.35, color, style: s.style, intensity: s.intensity, seed: i * 1.73 + 0.5, bulbMat, baseEmissive: 2.0, flicker: s.style === 'corridor' && i % 5 === 4 });
      i++;
    }
  }

  _buildLightPool() {
    const theme = this.theme, n = this.quality === 'low' ? 4 : this.quality === 'medium' ? 6 : 8;
    this.hemi = new THREE.HemisphereLight(theme.ambientSky, theme.ambientGround, theme.ambient);
    this.scene.add(this.hemi);
    // a very low fill so faces and characters remain readable
    const fill = new THREE.PointLight(theme.ambientSky, 8, 18, 2); fill.position.set(0, 2.4, 0); this.scene.add(fill); this.fillLight = fill;
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight('#ffffff', 0, 11, 2); l.position.set(0, 2.4, 0); this.scene.add(l);
      this.lightPool.push({ light: l, lamp: null });
    }
  }

  _buildDecor() {
    const { scene, theme, map } = this;
    // Blood / scorch decals
    const cells = [];
    for (let c = 0; c < this.reg.length; c++) if (this.reg[c] >= 0) cells.push(c);
    const dmat = new THREE.MeshBasicMaterial({ map: decalTexture('blood', '#4d0d0d'), transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    for (let i = 0; i < 22; i++) {
      const c = cells[Math.floor(Math.random() * cells.length)]; const p = this.cellCenter(c);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2 + Math.random() * 1.1, 1.2 + Math.random() * 1.1), dmat);
      m.position.set(p.x + (Math.random() - 0.5) * 1.2, 0.045, p.z + (Math.random() - 0.5) * 1.2); m.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28); scene.add(m);
    }
    const scorchMat = new THREE.MeshBasicMaterial({ map: decalTexture('scorch'), transparent: true, opacity: 0.6, depthWrite: false });
    for (let i = 0; i < 4; i++) { const c = cells[Math.floor(Math.random() * cells.length)]; const p = this.cellCenter(c); const m = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), scorchMat); m.position.set(p.x, 0.05, p.z); m.rotation.x = -Math.PI / 2; scene.add(m); }

    // Room name plates on the back wall
    for (const room of this.rooms) {
      if (!room) continue;
      const p = this.roomLocal(room, 0, room.depth - 0.16);
      const f = room.doorInfo.f;
      const mat = signMaterial(room.name.toUpperCase(), { w: 512, h: 120, size: 52, color: '#e5dac2', bg: 'rgba(17,15,13,0.88)' });
      const w = Math.min(2.4, room.width * 0.34);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.235), mat);
      m.position.set(p.x, 2.05, p.z); m.rotation.y = Math.atan2(-f.x, -f.z); scene.add(m);
      // occasional poster from map labels on a side wall
      if (room.index % 3 === 0) {
        const label = map.labels[(room.index + room.id) % map.labels.length];
        const pp = this.roomLocal(room, room.width / 2 - 0.14, Math.min(room.depth * 0.35, 3.0));
        const pm = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.34), signMaterial(label, { w: 512, h: 140, size: 48, color: '#d8d0bc', bg: 'rgba(35,32,26,0.9)' }));
        pm.position.set(pp.x, 1.72, pp.z); pm.rotation.y = Math.atan2(-room.doorInfo.r.x, -room.doorInfo.r.z); scene.add(pm);
      }
    }
    // corridor clutter (barrels, crates, overturned chairs) tucked against walls
    const propMat = { wood: standard('wood', '#5a452f', { roughness: 0.9 }), metal: standard('metal', '#4e565b', { roughness: 0.6, metalness: 0.45 }), fabric: flat('#4a3f38', { roughness: 0.95 }), red: flat('#7c3a2d', { roughness: 0.7, metalness: 0.3 }) };
    const addProp = (kind, x, z, rot = 0) => {
      const g = new THREE.Group();
      const rec = PROP_MODELS[kind];
      if (rec && !Array.isArray(rec)) {
        const inst = makePart(rec, { lod: true, lodDist: 16 });
        if (inst) {
          g.add(inst); g.position.set(x, 0, z); g.rotation.y = rot;
          if (rec.tilt) g.rotation.z = rec.tilt * 0.16;
          scene.add(g); this.corridorColliders.push({ x, z, r: kind === 'chair' ? 0.3 : 0.38 }); return;
        }
      }
      if (kind === 'barrel') {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.86, 12), propMat.metal); m.position.y = 0.43; g.add(m);
        for (const y of [0.16, 0.7]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.315, 0.315, 0.05, 12), propMat.red); r.position.y = y; g.add(r); }
      } else if (kind === 'crate') {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.62, 0.72), propMat.wood); m.position.y = 0.31; g.add(m);
        const m2 = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.76), propMat.fabric); m2.position.y = 0.61; g.add(m2);
      } else {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.5), propMat.fabric); seat.position.set(0, 0.42, 0); g.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.07), propMat.fabric); back.position.set(0, 0.72, 0.22); back.rotation.x = -0.18; g.add(back);
        for (const sx of [-0.2, 0.2]) for (const sz of [-0.2, 0.2]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.05), propMat.metal); leg.position.set(sx, 0.21, sz); g.add(leg); }
      }
      g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
      this.corridorColliders.push({ x, z, r: kind === 'chair' ? 0.3 : 0.38 });
    };
    // place props along horizontal corridor edges, avoiding doorways
    let pi = 0;
    for (const hb of this.L.hBands) {
      const edgeZ0 = ((hb.y - 0.5) - (this.R - 1) / 2) * CELL, edgeZ1 = ((hb.y + hb.h - 0.5) - (this.R - 1) / 2) * CELL;
      for (let gx = 3; gx < this.C - 2; gx += 7) {
        const side = (pi % 2 === 0) ? -1 : 1;
        const x = (gx - (this.C - 1) / 2) * CELL, z = side < 0 ? edgeZ0 + 0.48 : edgeZ1 - 0.48;
        if (this.doors.some(d => Math.hypot(d.mid.x - x, d.mid.z - z) < 2.6)) { pi++; continue; }
        const kind = ['barrel', 'crate', 'chair'][pi % 3]; addProp(kind, x, z, pi * 0.7); pi++;
      }
    }

    // ----- Wall-mounted and ceiling environment dressing (all non-colliding) -----
    const addAt = (prop, x, y, z, yaw = 0, rx = 0, rz = 0) => { prop.position.set(x, y, z); prop.rotation.set(rx, yaw, rz); scene.add(prop); return prop; };
    const doorNear = (x, z, r = 2.5) => this.doors.some(d => Math.hypot(d.mid.x - x, d.mid.z - z) < r);
    let di = 0;
    // Ceiling pipes + ducts run down every corridor, just under the ceiling slab.
    for (const hb of this.L.hBands) {
      const gz = hb.y + (hb.h - 1) / 2, zMid = this.cellCenter(0, gz).z;
      const sideZ = zMid + ((hb.h * CELL) / 2) - 0.42;
      for (let gx = 2; gx < this.C - 1; gx += 6) {
        const p = this.cellCenter(gx, gz);
        const len = Math.min(5.2, this.C * CELL - gx * CELL); if (len < 2.2) continue;
        const prop = (di % 3 === 0) ? buildDuct(len) : buildPipeRun(len, { rust: di % 3 === 1, radius: di % 3 === 1 ? 0.06 : 0.075 });
        if (di % 2) addAt(prop, p.x, WALL_H - 0.26, zMid - ((hb.h * CELL) / 2) + 0.42, Math.PI / 2);
        else addAt(prop, p.x, WALL_H - 0.22, sideZ - 0.24, Math.PI / 2);
        // vertical conduit drop to a wall box
        if (di % 2 === 0) { const box = buildElectricalBox(); const nz = zMid + ((hb.h * CELL) / 2) - 0.16; addAt(box, p.x + 0.9, 1.55, nz, Math.PI); const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.25, 8), propMat.metal); drop.position.set(p.x + 0.9, 2.45, nz); scene.add(drop); }
        di++;
      }
    }
    for (const vb of this.L.vBands) {
      const gx = vb.x + (vb.w - 1) / 2, xMid = this.cellCenter(gx, 0).x;
      const sideX = xMid + ((vb.w * CELL) / 2) - 0.42;
      for (let gy = 3; gy < this.R - 1; gy += 6) {
        const p = this.cellCenter(gx, gy);
        const len = Math.min(5.2, this.R * CELL - gy * CELL); if (len < 2.2) continue;
        const prop = (di % 3 === 0) ? buildDuct(len) : buildPipeRun(len, { rust: di % 3 === 1, radius: di % 3 === 1 ? 0.06 : 0.075 });
        addAt(prop, xMid - ((vb.w * CELL) / 2) + 0.66, WALL_H - 0.22, p.z + len * 0.5, 0);
        if (di % 2) { const box = buildElectricalBox(); addAt(box, xMid + ((vb.w * CELL) / 2) - 0.16, 1.55, p.z + 0.6, Math.PI / 2); }
        di++;
      }
    }
    // Exit sign, extinguisher and security camera over/near corridor-side doors.
    let doorIdx = 0;
    for (const door of this.doors) {
      const f = door.f; // points from corridor into the room
      const nx = -f.x, nz = -f.z; // wall normal facing the corridor
      const yaw = Math.atan2(-nx, -nz);
      if (doorIdx % 1 === 0) {
        const sign = buildExitSign();
        addAt(sign, door.mid.x + nx * 0.19, WALL_H - 0.3, door.mid.z + nz * 0.19, yaw);
      }
      if (doorIdx % 2 === 0) {
        const ext = buildFireExtinguisher();
        const ox = door.mid.x + door.r.x * 1.55 + nx * 0.2, oz = door.mid.z + door.r.z * 1.55 + nz * 0.2;
        addAt(ext, ox, 1.25, oz, yaw);
      }
      if (doorIdx % 3 === 1) {
        const cam = buildSecurityCamera();
        const ox = door.mid.x - door.r.x * 1.7 + nx * 0.22, oz = door.mid.z - door.r.z * 1.7 + nz * 0.22;
        addAt(cam, ox, 2.62, oz, yaw + Math.PI);
        this.cameras = this.cameras || []; this.cameras.push({ x: ox, z: oz, head: cam.userData.head, seed: doorIdx * 1.9 });
      }
      doorIdx++;
    }
    // Corridor walls: broken windows, notice boards, stains, vents and floor clutter.
    let wi = 0;
    for (const hb of this.L.hBands) {
      const zMid = this.cellCenter(0, hb.y + (hb.h - 1) / 2).z, half = (hb.h * CELL) / 2 - 0.16;
      for (let gx = 2; gx < this.C - 1; gx += 4) {
        const x = (gx - (this.C - 1) / 2) * CELL; if (doorNear(x, zMid, 2.2)) { wi++; continue; }
        const north = wi % 2 === 0, z = zMid + (north ? -half : half), yaw = north ? Math.PI : 0;
        if (wi % 3 === 0) addAt(buildBrokenWindow(1.5, 1.1), x, 1.75, z, yaw);
        else if (wi % 3 === 1) addAt(buildNoticeBoard(wi, this.map.labels[wi % this.map.labels.length]), x, 1.7, z, yaw);
        else addAt(buildWallStain(wi), x + 0.5, 1.4, z + (north ? 0.012 : -0.012), yaw);
        if (wi % 4 === 1) addAt(buildCeilingVent(), x + 1.0, WALL_H - 0.012, zMid, 0);
        if (wi % 3 === 2) addAt(wi % 2 ? buildTrashPile(wi) : buildDebrisPile(wi), x - 0.7, 0, z + (north ? 0.42 : -0.42), wi * 0.8);
        wi++;
      }
    }
    for (const vb of this.L.vBands) {
      const xMid = this.cellCenter(vb.x + (vb.w - 1) / 2, 0).x, half = (vb.w * CELL) / 2 - 0.16;
      for (let gy = 4; gy < this.R - 1; gy += 5) {
        const z = (gy - (this.R - 1) / 2) * CELL; if (doorNear(xMid, z, 2.2)) { wi++; continue; }
        const west = wi % 2 === 0, x = xMid + (west ? -half : half), yaw = west ? -Math.PI / 2 : Math.PI / 2;
        if (wi % 3 === 0) addAt(buildNoticeBoard(wi, this.map.labels[wi % this.map.labels.length]), x, 1.7, z, yaw);
        else if (wi % 3 === 1) addAt(buildWallStain(wi), x + (west ? 0.012 : -0.012), 1.35, z + 0.4, yaw);
        else addAt(buildBrokenWindow(1.35, 1.05), x, 1.75, z, yaw);
        if (wi % 4 === 0) addAt(wi % 2 ? buildTrashPile(wi) : buildDebrisPile(wi), x + (west ? 0.4 : -0.4), 0, z - 0.8, wi);
        wi++;
      }
    }
    // Inside rooms: wall dressing high on walls and clutter in corners.
    for (const room of this.rooms) {
      if (!room) continue; const r = room.doorInfo.r, f = room.doorInfo.f, halfW = room.width / 2;
      const placeRoom = (prop, l, d, y, nx, nz, yaw) => { const p = this.roomLocal(room, l, d); addAt(prop, p.x, y, p.z, yaw ?? Math.atan2(-nx, -nz)); };
      // side window / notice board near mid-depth
      const side = room.index % 2 === 0 ? 1 : -1;
      const nx = -r.x * side, nz = -r.z * side;
      if (room.index % 3 === 0) placeRoom(buildBrokenWindow(1.5, 1.1), side * (halfW - 0.16), Math.min(room.depth * 0.52, 3.4), 1.75, nx, nz);
      else if (room.index % 3 === 1) placeRoom(buildNoticeBoard(room.id, this.map.labels[room.id % this.map.labels.length]), side * (halfW - 0.16), Math.min(room.depth * 0.5, 3.2), 1.7, nx, nz);
      else placeRoom(buildWallStain(room.id), side * (halfW - 0.17), Math.min(room.depth * 0.66, 4.0), 1.45, nx, nz);
      // ceiling vent in larger rooms
      if (room.width > 4.5) { const p = this.roomLocal(room, -1.2, room.depth * 0.7); addAt(buildCeilingVent(), p.x, WALL_H - 0.012, p.z, room.baseYaw); }
      // back wall stain / electrical box
      if (room.index % 4 === 0) { placeRoom(buildElectricalBox(), side * 1.1, room.depth - 0.16, 1.55, -f.x, -f.z); }
      // corner clutter (kept away from furniture slots and container spots)
      if (room.index % 2 === 0) { const p = this.roomLocal(room, -halfW + 0.62, Math.min(room.depth - 0.7, 1.1)); addAt(room.index % 4 === 0 ? buildDebrisPile(room.id) : buildTrashPile(room.id), p.x, 0, p.z, room.baseYaw + room.index); }
      if (room.index % 5 === 2) { const p = this.roomLocal(room, halfW - 0.8, room.depth * 0.84); addAt(buildOldMattress(), p.x, 0, p.z, room.baseYaw + Math.PI / 2); }
      if (room.index % 7 === 3) { const p = this.roomLocal(room, halfW - 0.62, 1.15); addAt(buildBrokenChair(), p.x, 0, p.z, room.baseYaw + 0.6); }
    }
  }

  // ---------- Furniture & containers ----------
  rebuildColliders(room) {
    const cols = [];
    for (const item of room.furniture) {
      const def = FURNITURE[item.type];
      if (def && def.solid) { const p = this.furniturePos(room, item); cols.push({ x: p.x, z: p.z, r: def.radius || 0.7 }); }
    }
    for (const c of room.containers) cols.push({ x: c.x, z: c.z, r: 0.46 });
    room.colliders = cols;
  }

  addFurniture(room, data, slot) {
    const item = { id: data.id || nextId('f'), type: data.type, level: data.level || 1, rot: data.rot || 0, on: data.on !== false, sabotaged: !!data.sabotaged, slot, mesh: null, stock: data.stock, stockMax: data.stockMax, genProgress: data.genProgress || 0, cooldownUntil: data.cooldownUntil || 0, scanUntil: 0, px: data.px != null ? data.px : null, pz: data.pz != null ? data.pz : null, yaw: data.yaw != null ? data.yaw : null };
    if (slot == null || slot < 0 || slot >= room.slotItems.length) { slot = room.slotItems.findIndex(x => !x); if (slot < 0) return null; item.slot = slot; }
    if (room.slotItems[slot]) this.removeFurniture(room, slot, false);
    const def = FURNITURE[item.type];
    if (def && item.type === 'storage') { item.stock = item.stock ?? 25; }
    if (def && item.stock == null) item.stock = 0;
    room.furniture.push(item); room.slotItems[slot] = item;
    const fpos = this.furniturePos(room, item);
    item.x = fpos.x; item.z = fpos.z;
    const mesh = buildFurnitureMesh(item.type, item.level, item);
    mesh.position.set(fpos.x, 0, fpos.z); mesh.rotation.y = this.furnitureYaw(room, item);
    mesh.userData.item = item; mesh.userData.roomId = room.id;
    this.scene.add(mesh); item.mesh = mesh;
    this.rebuildColliders(room); this.syncFurnitureState(room);
    return item;
  }

  refreshFurnitureMesh(room, item) {
    if (item.mesh) { this.scene.remove(item.mesh); item.mesh.traverse(o => { if (o.isMesh && o.material && o.material._cloned) o.material.dispose(); }); }
    const fpos = this.furniturePos(room, item);
    const mesh = buildFurnitureMesh(item.type, item.level, item);
    mesh.position.set(fpos.x, 0, fpos.z); mesh.rotation.y = this.furnitureYaw(room, item);
    mesh.userData.item = item; mesh.userData.roomId = room.id;
    this.scene.add(mesh); item.mesh = mesh;
    this.rebuildColliders(room); this.syncFurnitureState(room);
  }

  rotateFurniture(room, item) {
    if (item.yaw != null) item.yaw += Math.PI / 2; else item.rot = (item.rot + 1) % 4;
    this.placeFurnitureMesh(room, item);
  }

  removeFurniture(room, slot, rebuild = true) {
    const item = room.slotItems[slot];
    if (!item) return null;
    if (item.mesh) { this.scene.remove(item.mesh); item.mesh.traverse(o => { if (o.isMesh && o.material && o.material._cloned) o.material.dispose(); }); }
    item.mesh = null;
    room.slotItems[slot] = null;
    room.furniture = room.furniture.filter(f => f !== item);
    if (rebuild) { this.rebuildColliders(room); this.syncFurnitureState(room); }
    return item;
  }

  syncFurnitureState(room, skillFx = {}) {
    const { fx, powered } = computeRoomBuffs(room.furniture, skillFx);
    room.buffs = fx; room.powered = powered;
    for (const item of room.furniture) {
      const mesh = item.mesh; if (!mesh) continue;
      const ud = mesh.userData;
      if (item.type === 'generator' && ud.indicator) setGlow(ud.indicator, item.on && !item.sabotaged ? '#49e07c' : (item.sabotaged ? '#ff4b4b' : '#57421e'));
      if (item.type === 'trap' && ud.base) { ud.base.visible = item.on !== false; }
      // Generic status lights for every producer / machine / workshop built by furniture3d
      if (FURNITURE_PROD[item.type] && ud.indicator) {
        const def = FURNITURE[item.type]; const ok = item.on !== false && !item.sabotaged && (def.power <= 0 || powered[item.id] || item.type === 'generator');
        setGlow(ud.indicator, ok ? '#49e07c' : (item.sabotaged ? '#ff4b4b' : '#6b4a1f'), ok ? 0.95 : 0.3);
      } else if (def0Power(item.type) > 0 && ud.indicator) {
        setGlow(ud.indicator, powered[item.id] && item.on !== false && !item.sabotaged ? '#49e07c' : '#6b4a1f', powered[item.id] && item.on !== false ? 0.95 : 0.3);
      }
      if (item.type === 'security' && ud.screens) { if (powered[item.id]) setGlow(ud.screens, '#4bd6b8', 0.75); else { ud.screens.color.set('#2c3836'); ud.screens.emissive.set('#2c3836'); ud.screens.emissiveIntensity = 0.16; } }
      if (item.type === 'computer' && ud.screens) { if (powered[item.id] && item.on !== false) setGlow(ud.screens, '#4bd6b8', 0.95); else { ud.screens.color.set('#22302e'); ud.screens.emissive.set('#22302e'); ud.screens.emissiveIntensity = 0.2; } }
      if (item.type === 'generator' && ud.screens) { if (item.on && !item.sabotaged) setGlow(ud.screens, '#4bd6b8', 0.8); else { ud.screens.color.set('#2c332e'); ud.screens.emissive.set('#2c332e'); ud.screens.emissiveIntensity = 0.18; } }
      if (item.type === 'med_station' && ud.indicator) setGlow(ud.indicator, powered[item.id] ? '#49e07c' : '#5a3a1d', powered[item.id] ? 1 : 0.2);
      if (item.type === 'turret' && ud.indicator) setGlow(ud.indicator, powered[item.id] && item.on !== false ? '#ff4b4b' : '#5c3a20', powered[item.id] && item.on !== false ? 1.0 : 0.25);
      if (item.type === 'armor_stand' && ud.indicator) setGlow(ud.indicator, '#ffb347', 0.8);
    }
    return { fx, powered };
  }

  addContainer(room, type, preferredSpot = null) {
    let spotIdx = preferredSpot;
    if (spotIdx == null || room.usedContainerSpots.includes(spotIdx)) spotIdx = null;
    if (spotIdx == null) for (let i = 0; i < 4; i++) if (!room.usedContainerSpots.includes(i)) { spotIdx = i; break; }
    if (spotIdx == null) return null;
    room.usedContainerSpots.push(spotIdx);
    const s = room.containerSpots[spotIdx];
    // keep inside the room edge
    const mesh = buildContainerMesh(type);
    const yaw = room.baseYaw;
    mesh.position.set(s.x, 0, s.z); mesh.rotation.y = yaw; this.scene.add(mesh);
    // approach point: move from the container toward the room centre
    let dx = room.cx - s.x, dz = room.cy - s.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    let ax = s.x + dx * 1.35, az = s.z + dz * 1.35;
    if (!this.canStandAt(ax, az, null, 0.35, true)) { ax = s.x + dx * 0.65; az = s.z + dz * 0.65; }
    const c = { id: nextId('c'), roomId: room.id, type, x: s.x, z: s.z, yaw, approach: { x: ax, z: az }, mesh, opened: false, openedBy: null, looted: false, reservedBy: null };
    mesh.userData.container = c;
    room.containers.push(c); this.containers.push(c);
    this.rebuildColliders(room);
    return c;
  }

  openContainer(c, open = true) {
    c.opened = open;
    setContainerOpen(c.mesh, open);
  }

  pickContainerType(bias = 'mixed', rng = Math.random) {
    const pools = {
      weapons: ['locker', 'weapon_case', 'toolbox', 'cabinet', 'supply_crate', 'weapon_case'],
      medical: ['med_cabinet', 'cabinet', 'med_cabinet', 'locker', 'supply_crate', 'drawer'],
      electric: ['toolbox', 'locker', 'toolbox', 'supply_crate', 'cabinet', 'drawer'],
      gold: ['drawer', 'cabinet', 'drawer', 'locker', 'weapon_case', 'supply_crate'],
      heavy: ['weapon_case', 'toolbox', 'supply_crate', 'locker', 'cabinet', 'weapon_case'],
      mixed: ['locker', 'cabinet', 'drawer', 'toolbox', 'supply_crate', 'weapon_case', 'med_cabinet'],
    };
    const pool = pools[bias] || pools.mixed;
    return pool[Math.floor(rng() * pool.length)];
  }

  // ---------- Per-frame update ----------
  update(dt, time, player, npcs, ownRoomId) {
    const actors = [];
    if (player) actors.push(player);
    for (const n of npcs) if (n.alive) actors.push(n);
    for (const door of this.doors) {
      if (door.broken) { door.openTarget = 1; }
      else if (door.ownerId == null) {
        let near = false;
        for (const a of actors) { if (Math.hypot(a.x - door.mid.x, a.z - door.mid.z) < 1.35) { near = true; break; } }
        door.opened = near; door.openTarget = near ? 1 : 0;
      } else if (door.ownerId === 'player') {
        door.openTarget = door.opened ? 1 : 0;
      } else {
        const owner = actors.find(a => a.id === door.ownerId);
        if (owner) {
          const d = Math.hypot(owner.x - door.mid.x, owner.z - door.mid.z);
          if (d < 1.3) door.opened = true;
          else if (door.opened && d > 1.9) door.opened = false;
        }
        door.openTarget = door.opened ? 1 : 0;
      }
      door.openAmt = THREE.MathUtils.damp(door.openAmt, door.openTarget, 10, dt);
      if (door.broken) { door.pivot.rotation.y = door.swingSign * Math.min(2.2, 1.1 + door.openAmt * 0.9); door.pivot.rotation.z = -0.22 * door.swingSign; }
      else { door.pivot.rotation.y = door.swingSign * door.openAmt * 1.62; door.pivot.rotation.z = 0; }
    }
    // lamp pool
    this._poolTimer -= dt;
    const px = player ? player.x : 0, pz = player ? player.z : 0;
    if (this._poolTimer <= 0 && this.lamps.length) {
      this._poolTimer = 0.25;
      const sorted = [...this.lamps].sort((a, b) => ((a.x - px) ** 2 + (a.z - pz) ** 2) - ((b.x - px) ** 2 + (b.z - pz) ** 2));
      const n = Math.min(this.lightPool.length, sorted.length);
      for (let i = 0; i < this.lightPool.length; i++) {
        const slot = this.lightPool[i]; const lamp = sorted[i] || null; slot.lamp = lamp;
        if (lamp) { slot.light.position.set(lamp.x, lamp.y, lamp.z); slot.light.color.set(lamp.color); slot.light.distance = lamp.style === 'corridor' ? 10.5 : 12.5; }
      }
      if (this.fillLight && player) { this.fillLight.position.set(px, 2.3, pz); }
    }
    for (const slot of this.lightPool) {
      if (!slot.lamp) { slot.light.intensity = 0; continue; }
      const l = slot.lamp;
      let fl = 0.9 + 0.1 * Math.sin(time * 5.3 + l.seed) + 0.03 * Math.sin(time * 21 + l.seed * 2.2);
      if (l.flicker) { const s = Math.sin(time * 1.7 + l.seed * 3); if (s > 0.93) fl *= 0.35 + 0.5 * Math.abs(Math.sin(time * 37 + l.seed)); }
      const boost = 1.0;
      slot.light.intensity = (l.style === 'corridor' ? 30 : 38) * l.intensity * boost * fl;
      if (l.bulbMat) l.bulbMat.emissiveIntensity = 1.5 + 0.8 * fl;
    }
  }
}

function def0Power(type) { return FURNITURE[type]?.power || 0; }
function setGlow(mat, hex, intensity = 1) {
  if (!mat) return;
  mat.color.set(hex); if (mat.emissive) { mat.emissive.set(hex); mat.emissiveIntensity = intensity; }
}
