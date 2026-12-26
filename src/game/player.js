import * as THREE from 'three';
import { WEAPONS, getWeaponStats, makeWeapon, RARITY, AMMO } from '../data/weapons.js';
import { buildWeaponMesh } from '../engine/weapons3d.js';
import { setCharacterWeapon, animateCharacter } from '../engine/character.js';
import { clamp, rand } from '../systems/util.js';
import { sound } from '../systems/audio.js';

export const FISTS = { defId: 'fists', rarity: 1, mods: [], upgrade: 0, durability: 100, _fists: true };

export class Player {
  constructor(game, profile) {
    this.game = game; this.profile = profile;
    this.id = 'player'; this.name = profile.appearance.name || 'Rook';
    this.x = 0; this.z = 0; this.yOffset = 0; this.vy = 0;
    this.yaw = 0; this.pitch = -0.06; this.faceYaw = 0;
    this.health = 100; this.maxHealth = 100; this.armor = 0; this.maxArmor = 50;
    this.stamina = 100; this.maxStamina = 100; this.staminaLock = 0;
    this.alive = true; this.stance = 'stand';
    this.roomId = -1; this.inOwnRoom = true;
    this.weapons = [null, null, null, null]; this.stash = [];
    this.activeSlot = 0; this.weaponMesh = null;
    this.ammo = {}; this.medkits = 1; this.resources = { gash: 25, gold: 10, electric: 5, cash: 0 };
    this.fireCooldown = 0; this.swapCooldown = 0; this.reloadTimer = 0; this.reloadTotal = 0; this.reloading = false;
    this.attackT = -1; this.attackDur = 0.35; this.pendingMelee = false; this.meleeHitAt = 0.14; this.attackStats = null; this.attackWeapon = null;
    this.bloom = 0; this.recoilKick = 0; this.hurtT = 0; this.breathAmt = 0; this.breathSndT = 0; this.resting = false; this.restEnd = 0; this.restHeal = 0; this.restStart = 0; this.restCash = 0; this.restAccum = 0; this.restEarned = 0;
    this.search = null; this.medCooldown = 0; this.breachCooldown = 0; this.footTimer = 0; this.noiseLevel = 0;
    this.fedUntil = 0; this.flashlight = true; this.lean = 0; this.aiming = false; this.sprinting = false; this.moving = false;
    this.lastShotTime = -10; this.kills = 0; this.stealthKills = 0; this.armorAbsorbed = 0; this.burstRemaining = 0;
    this.buffs = null; this.interact = null; this.brokenMsgAt = -10; this.autoReloadAt = -10; this.lastCombatTime = -20;
    // injury, downed, traversal and staged reload state
    this.legHurt = 0; this.hitDir = 1; this.downed = false; this.bleedOut = 0; this.lastAttacker = null;
    this.vault = null; this.vaultCooldown = 0; this.executing = null; this.execT = 0; this.execDur = 1.05; this.execHit = false;
    this.reloadApplied = false; this.reloadStage = 0; this.crawlTurn = 0; this.animSpeed = 0; this.animMoving = false;
    this.jumpT = -1; this.landT = 0;
    this.ch = null;
  }

  initAtRoom(room) {
    this.roomId = room.id;
    const p = this.game.world.roomLocal(room, 0, room.depth * 0.52);
    this.x = p.x; this.z = p.z; this.yaw = room.baseYaw; this.faceYaw = room.baseYaw; this.pitch = -0.05;
    this.weapons = [makeWeapon('pipe', 1, { durability: 100 }), makeWeapon('pistol', 1, { durability: 100, mag: 8 }), null, null];
    this.ammo = { '9mm': 16 };
    this.activeSlot = 0; this.alive = true;
    this.refreshActiveMesh(true);
  }

  getActiveWeapon() { const w = this.weapons[this.activeSlot]; return (w && w.durability > 0) ? w : (w && w.durability <= 0 ? w : FISTS); }
  getActiveStats() { const w = this.weapons[this.activeSlot] || FISTS; return getWeaponStats(w, this.game.skillFx); }
  getWeaponWeight() { return getWeaponStats(this.getActiveWeapon(), this.game.skillFx).weight || 0; }
  getBuffs() { return this.buffs || this.game.getOwnBuffs(); }
  get fx() { return this.game.skillFx; }

  carryCap() { return 26 + (this.getBuffs().carryMax || 0) + (this.fx.carryMax || 0); }
  currentWeight() {
    let w = 0; const fxx = this.game.skillFx;
    for (const wp of [...this.weapons, ...this.stash]) if (wp) w += getWeaponStats(wp, fxx).weight;
    for (const v of Object.values(this.ammo)) w += (v || 0) * 0.012;
    w += this.medkits * 0.55;
    return Math.round(w * 10) / 10;
  }
  isOverweight() { return this.currentWeight() > this.carryCap(); }

  refreshActiveMesh(force = false) {
    const w = this.weapons[this.activeSlot];
    const holding = w && w.durability > 0 ? w : (w || FISTS);
    if (!this.ch) return;
    if (force || !this.weaponMesh || this.weaponMesh.userData.uid !== holding.uid + ':' + (holding.rarity || 1) + ':' + (holding.mods || []).join(',') + ':' + (holding.upgrade || 0)) {
      const mesh = buildWeaponMesh(holding);
      mesh.userData.uid = holding.uid + ':' + (holding.rarity || 1) + ':' + (holding.mods || []).join(',') + ':' + (holding.upgrade || 0);
      this.weaponMesh = mesh; setCharacterWeapon(this.ch, mesh);
    } else if (force) setCharacterWeapon(this.ch, this.weaponMesh);
    this.ch.weaponWeight = getWeaponStats(holding, this.game.skillFx).weight || 0.5;
  }

  addWeapon(w) {
    for (let i = 0; i < 4; i++) if (!this.weapons[i]) { this.weapons[i] = w; return i; }
    this.stash.push(w); return -1;
  }
  takeFromStash(stashIndex) {
    const w = this.stash[stashIndex]; if (!w) return false;
    const old = this.weapons[this.activeSlot];
    this.weapons[this.activeSlot] = w; this.stash.splice(stashIndex, 1); if (old) this.stash.push(old);
    this.switchSlot(this.activeSlot, true); return true;
  }
  salvage(source, index) {
    let w = null;
    if (source === 'quick') { w = this.weapons[index]; if (!w) return; if (index === this.activeSlot) { this.weapons[index] = null; this.switchSlot(this.nearestSlot(), true); } else this.weapons[index] = null; }
    else { w = this.stash[index]; if (!w) return; this.stash.splice(index, 1); }
    const r = w.rarity || 1, def = WEAPONS[w.defId];
    const refund = Math.max(0, this.fx.refund || 0);
    const gash = Math.round((8 + r * 7) * (1 + refund * 0.5 + 0.2));
    const gold = r >= 3 ? Math.round(r * 3 * (1 + refund * 0.5)) : 0;
    this.resources.gash += gash; this.resources.gold += gold;
    this.game.notify(`Salvaged ${def.name}: +${gash} GASH${gold ? `, +${gold} GOLD` : ''}`, 'info');
    sound.play('pickup');
    this.game.refreshRoomDerived(); this.game.onPlayerAction('salvage');
  }
  nearestSlot() { for (let i = 0; i < 4; i++) if (this.weapons[i]) return i; return 0; }
  switchSlot(i, force = false) {
    if (i === this.activeSlot && !force) return;
    if (!force && this.swapCooldown > 0) return;
    if (!force && i !== this.activeSlot && !this.weapons[i] && i !== 0) return;
    this.activeSlot = i; this.reloading = false; this.reloadTimer = 0; this.reloadTotal = 0; this.reloadStage = 0; this.reloadApplied = false; this.burstRemaining = 0;
    this.swapCooldown = force ? 0.1 : 0.34 / (1 + Math.max(0, this.fx.swapSpeed || 0));
    this.refreshActiveMesh(true);
    const w = this.weapons[i]; if (w) { this.reloadTotal = 0; }
    sound.play('reload', { volume: 0.4 });
  }
  addAmmo(type, count) { if (!AMMO[type]) return; this.ammo[type] = (this.ammo[type] || 0) + count; }

  // ---------- Healing / status ----------
  heal(amount, reason = '') {
    if (!this.alive) return 0;
    const mult = 1 + (this.getBuffs().healRate || 0) + (this.fx.healRate || 0);
    const before = this.health; this.health = Math.min(this.maxHealth, this.health + amount * mult);
    return this.health - before;
  }
  useMedkit() {
    if (!this.alive) return false;
    if (this.medkits <= 0) { this.game.notify('No medkits left.', 'warn'); sound.play('deny'); return false; }
    if (this.health >= this.maxHealth - 0.5) { this.game.notify('Health is already full.', 'warn'); return false; }
    if (this.medCooldown > 0) return false;
    this.medkits--; const healed = this.heal(42, 'medkit'); this.medCooldown = 1.6; this.cancelRest(); this.legHurt = 0;
    this.game.notify(`Used medkit: +${Math.round(healed)} health`, 'good'); sound.play('heal');
    this.game.onPlayerAction('heal');
    return true;
  }
  cancelRest() { if (this.resting) { this.resting = false; this.restEnd = 0; this.restCash = 0; } }
  /** Lie in bed. duration = 0 means stay in bed until the player gets up (USE again) or takes damage. cashRate = CASH per second. */
  startRest(duration, healTotal, cashRate = 0) {
    if (this.resting) return;
    this.resting = true; this.restStart = this.game.time; this.restEnd = duration > 0 ? this.game.time + duration : Infinity; this.restHeal = healTotal; this.restCash = cashRate || 0; this.restAccum = 0; this.restEarned = 0; this.cancelSearch();
  }

  // ---------- Searching containers ----------
  startSearch(container) {
    if (this.search) return;
    const speed = 1 + Math.max(0, this.fx.lootSpeed || 0) + Math.max(0, this.fx.lootSpeedHold || 0);
    const hold = Math.max(0.28, 0.9 / speed);
    this.search = { container, t: 0, hold }; this.cancelRest(); this.reloading = false; this.reloadTimer = 0;
    sound.play('door', { volume: 0.35 });
  }
  cancelSearch() { this.search = null; }

  // ---------- Update ----------
  update(dt) {
    if (!this.alive) { this.aiming = false; this.moving = false; return; }
    const g = this.game, fxx = g.skillFx, inp = g.input, now = g.time;
    this.vaultCooldown = Math.max(0, this.vaultCooldown - dt);
    if (this.downed) { this.updateDowned(dt); return; }
    this.fireCooldown = Math.max(0, this.fireCooldown - dt); this.swapCooldown = Math.max(0, this.swapCooldown - dt);
    this.medCooldown = Math.max(0, this.medCooldown - dt); this.breachCooldown = Math.max(0, this.breachCooldown - dt);
    this.hurtT = Math.max(0, this.hurtT - dt); this.bloom = Math.max(0, this.bloom - dt * 2.2); this.recoilKick = Math.max(0, this.recoilKick - dt * 5);
    this.noiseLevel = Math.max(0, this.noiseLevel - dt * 2.5);
    this.buffs = g.getOwnBuffs();
    this.inOwnRoom = g.world.regionAt(this.x, this.z) === this.roomId;

    // contextual execution finisher locks normal control until the animation resolves
    if (this.executing) { this.updateExecution(dt); return; }

    // fed buff
    const fed = now < this.fedUntil;

    // stance toggle: stand → crouch (kneels while aiming) → prone (crawl) → stand
    if (inp.stancePressed && !this.resting && !this.search) {
      this.stance = this.stance === 'stand' ? 'crouch' : this.stance === 'crouch' ? 'prone' : 'stand';
      if (this.stance === 'prone') this.sprinting = false;
      if (this.stance === 'stand') this.cancelRest();
    }

    // vault / jump
    if (inp.jumpPressed && this.yOffset <= 0.01 && this.stance !== 'prone' && !this.resting && !this.search && this.stamina > 8) {
      if (this.vaultCooldown <= 0 && this.tryStartVault()) { /* vault started */ }
      else { this.vy = 3.3; this.yOffset = 0.02; this.jumpT = 0; this.stamina = Math.max(0, this.stamina - 7 * (1 - Math.max(0, fxx.staminaCost || 0))); sound.play('melee', { volume: 0.25 }); }
    }
    if (this.vault) { this.updateVault(dt); return; }
    if (this.yOffset > 0 || this.vy > 0) {
      this.vy -= 9.8 * dt; this.yOffset += this.vy * dt;
      if (this.yOffset <= 0) { this.yOffset = 0; this.vy = 0; if (this.jumpT >= 0) { this.jumpT = -1; this.landT = 1; } }
    }
    if (this.jumpT >= 0) this.jumpT = Math.min(1, this.jumpT + dt / 0.68);
    this.landT = Math.max(0, this.landT - dt * 4.2);

    // input direction
    let mx = 0, mz = 0;
    if (inp.keys.has('KeyW') || inp.keys.has('ArrowUp')) mz += 1;
    if (inp.keys.has('KeyS') || inp.keys.has('ArrowDown')) mz -= 1;
    if (inp.keys.has('KeyD') || inp.keys.has('ArrowRight')) mx += 1;
    if (inp.keys.has('KeyA') || inp.keys.has('ArrowLeft')) mx -= 1;
    mx += inp.moveX || 0; mz += inp.moveZ || 0;
    const il = Math.hypot(mx, mz); if (il > 1) { mx /= il; mz /= il; }
    const hasMove = il > 0.12;
    const wantSprint = (inp.keys.has('ShiftLeft') || inp.keys.has('ShiftRight') || inp.sprintHeld) && hasMove && mz > -0.2 && !inp.aimHeld;

    // channel cancel
    if (this.search) {
      if (hasMove || inp.firePressed || inp.fireHeld) { this.cancelSearch(); }
      else {
        this.search.t += dt;
        this.aiming = false; this.sprinting = false; this.moving = false;
        if (this.search.t >= this.search.hold) { const c = this.search.container; this.search = null; g.finishSearch(c); }
      }
    }
    if (this.resting) {
      // Lying in bed lasts until the player gets up (press USE again) or takes damage.
      this.moving = false; this.sprinting = false; this.aiming = false;
    }

    // sprint rules — a leg injury prevents sprinting
    this.sprinting = wantSprint && this.stamina > 1 && this.staminaLock <= 0 && this.stance === 'stand' && !this.resting && !this.search && this.yOffset <= 0.02 && this.legHurt <= 0;
    // aiming
    this.aiming = !!inp.aimHeld && !this.sprinting && !this.search && !this.resting;
    // corner peeking (left / right) works while aiming and from the hip; touch buttons feed leanLeft/leanRight
    this.lean = this.sprinting ? 0 : (((inp.keys.has('KeyQ') || inp.leanLeft) ? -1 : 0) + ((inp.keys.has('KeyX') || inp.leanRight) ? 1 : 0));

    // weapon keys / reload / medkit / flashlight
    if (inp.slotPressed != null) this.switchSlot(inp.slotPressed);
    if (inp.medPressed) this.useMedkit();
    if (inp.flashPressed) { this.flashlight = !this.flashlight; sound.play('ui'); }

    const slotW = this.weapons[this.activeSlot];
    const activeW = slotW || FISTS;
    let stats = getWeaponStats(activeW, fxx);

    if (inp.reloadPressed) this.tryReload();

    // movement
    let speed = 0, moving = false;
    let localStrafe = 0, localBackward = false;
    if (!this.resting && !this.search) {
      const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw), rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
      let dx = fwdX * mz + rightX * mx, dz = fwdZ * mz + rightZ * mx;
      const dl = Math.hypot(dx, dz);
      localStrafe = clamp(mx, -1, 1); localBackward = mz < -0.15;
      if (dl > 0.05) {
        dx /= dl; dz /= dl;
        speed = this.stance === 'stand' ? (this.sprinting ? 6.5 : 4.25) : this.stance === 'crouch' ? 2.35 : 1.2;
        speed *= 1 + Math.max(0, fxx.moveSpeed || 0);
        if (this.stance === 'crouch') speed *= 1 + Math.max(0, fxx.crouchSpeed || 0);
        if (this.legHurt > 0) speed *= 0.72; // limping slows every gait
        if (this.stance === 'prone') speed *= 1.1;
        const wt = stats.weight || 0;
        speed *= clamp(1 - Math.max(0, wt - 2.5) * 0.022, 0.8, 1); // heavy gear slows you
        if (this.aiming) speed *= 0.72;
        if (this.reloading) speed *= 0.85;
        if (this.health < this.maxHealth * 0.25) speed *= 0.88;
        if (fed) speed *= 1.04;
        const weight = this.currentWeight(), cap = this.carryCap();
        if (weight > cap) speed *= Math.max(0.6, 1 - Math.min(0.3, (weight - cap) / cap * (1 - Math.max(0, fxx.overweightRelief || 0))));
        const stepLen = speed * dt;
        const before = { x: this.x, z: this.z };
        g.world.moveActor(this, dx * stepLen, dz * stepLen, 0.36);
        moving = Math.hypot(this.x - before.x, this.z - before.z) > stepLen * 0.2;
        this.moving = moving; this.animSpeed = moving ? speed : 0;
        // face movement unless aiming / attacking / recently fighting
        if (!this.aiming && this.attackT < 0 && now - this.lastShotTime > 0.9) {
          const ty = Math.atan2(-dx, -dz);
          this.faceYaw = dampAngle(this.faceYaw, ty, 12, dt);
        }
        // footsteps noise
        if (moving) {
          this.footTimer -= dt;
          if (this.footTimer <= 0) {
            this.footTimer = this.sprinting ? 0.3 : this.stance === 'stand' ? 0.45 : this.stance === 'crouch' ? 0.62 : 0.8;
            let nr = this.sprinting ? 11 : this.stance === 'stand' ? 5.4 : this.stance === 'crouch' ? 2.2 : 1.0;
            if (this.stance === 'crouch' || this.stance === 'prone') nr *= 1 + Math.min(0, fxx.crouchNoise || 0);
            nr *= 1 + Math.min(0, fxx.footNoise || 0);
            nr *= 1 + Math.min(0, fxx.detectMult || 0) * 0.4;
            if (fed) nr *= 0.95;
            g.addNoise(this.x, this.z, nr, this, 'step');
            this.noiseLevel = Math.max(this.noiseLevel, clamp(nr / 11, 0.1, 1));
            if (this.stance === 'stand' && !this.sprinting && Math.random() < 0.5) sound.play('step', { volume: 0.25 });
          }
        }
      } else { this.moving = false; this.animSpeed = 0; }
    } else { this.moving = false; this.animSpeed = 0; }

    // stamina
    if (this.sprinting) {
      this.stamina -= 10.5 * (1 - Math.max(0, fxx.staminaCost || 0)) * dt;
      if (this.stamina <= 0) { this.stamina = 0; this.staminaLock = 1.6; this.sprinting = false; }
    } else {
      let regen = 13.5 * (1 + (this.getBuffs().staminaRegen || 0) + Math.max(0, fxx.staminaRegen || 0) + (fed ? 0.2 : 0));
      if (this.stance !== 'stand') regen *= 1.15;
      if (this.health / this.maxHealth < 0.35) regen *= 1 + Math.max(0, fxx.lastStandRegen || 0);
      if (this.staminaLock > 0) { this.staminaLock -= dt; regen *= 0.35; }
      if (this.resting) regen *= 2.2;
      this.stamina = Math.min(this.maxStamina, this.stamina + regen * dt);
    }
    // heavy breathing: lungs heave when stamina is low or the sprint ran dry
    {
      const stRatio = this.maxStamina ? this.stamina / this.maxStamina : 1;
      let bTarget = (this.sprinting || this.resting) ? 0 : clamp((0.45 - stRatio) / 0.45, 0, 1);
      if (this.staminaLock > 0) bTarget = Math.max(bTarget, 0.9);
      this.breathAmt = THREE.MathUtils.damp(this.breathAmt, bTarget, 3.5, dt);
      this.breathSndT -= dt;
      if (this.breathAmt > 0.3 && this.breathSndT <= 0) { sound.play('breath', { volume: 0.35 + 0.5 * this.breathAmt }); this.breathSndT = 1.3 - 0.65 * this.breathAmt; }
    }

    // resting / well fed effects
    if (this.resting) {
      const frac = clamp((now - this.restStart) / Math.max(0.1, this.restEnd - this.restStart), 0, 1);
      this.health = Math.min(this.maxHealth, this.health + (this.restHeal / 4.0) * dt * (1 + (this.getBuffs().healRate || 0)));
    }
    if (fed) this.health = Math.min(this.maxHealth, this.health + 0.15 * dt);

    // reload timer — staged magazine reload: remove (32%) → stow / fresh mag (62%) → seat & chamber (86%).
    // Ammunition only moves from reserve to magazine at the insertion event, so interrupting a reload
    // leaves the weapon with its original magazine contents.
    if (this.reloading) {
      this.reloadTimer -= dt;
      const prog = 1 - this.reloadTimer / Math.max(0.01, this.reloadTotal);
      if (this.reloadStage === 0 && prog >= 0.32) { this.reloadStage = 1; sound.play('reload', { volume: 0.5, dur: 0.18 }); }
      if (this.reloadStage === 1 && prog >= 0.62) { this.reloadStage = 2; sound.play('reload', { volume: 0.45, dur: 0.16 }); }
      if (!this.reloadApplied && prog >= 0.86) { this.applyReloadAmmo(); this.reloadApplied = true; sound.play('reload', { volume: 0.5, dur: 0.12 }); }
      if (this.reloadTimer <= 0) {
        if (!this.reloadApplied) this.applyReloadAmmo();
        this.reloading = false; this.reloadTimer = 0; this.reloadTotal = 0; this.reloadStage = 0; this.reloadApplied = false;
      }
    }

    // melee swing resolution
    if (this.attackT >= 0) {
      this.attackT += dt / this.attackDur;
      if (this.pendingMelee && this.attackT >= this.meleeHitAt) { this.pendingMelee = false; this.resolveMelee(); }
      if (this.attackT >= 1) { this.attackT = -1; this.attackStats = null; }
    }

    // firing
    this.handleFiring(dt, stats, activeW, slotW, now);

    // face camera yaw while aiming/firing
    if (this.aiming || now - this.lastShotTime < 1.0 || this.attackT >= 0 || this.reloading || this.search) {
      this.faceYaw = dampAngle(this.faceYaw, this.yaw, 16, dt);
    }
    this.updateAnim(dt, { strafe: localStrafe, backward: localBackward });
  }

  // ============================================================ ANIMATION DRIVER
  updateAnim(dt, extra = {}) {
    if (!this.ch) return;
    const ch = this.ch;
    ch.root.position.set(this.x, this.yOffset, this.z);
    ch.root.rotation.y = this.faceYaw;
    ch.stance = this.stance; ch.dead = !this.alive;
    const stance = this.downed ? 'prone' : (this.stance === 'crouch' && this.aiming ? 'kneel' : this.stance);
    const reloadT = this.reloading ? clamp(1 - this.reloadTimer / Math.max(0.01, this.reloadTotal), 0, 1) : -1;
    animateCharacter(ch, dt, {
      speed: this.downed ? (extra.moving ? 1.0 : 0) : (this.animSpeed || 0), stance,
      aiming: this.aiming && !this.downed && !this.sprinting, sprinting: this.sprinting && !this.downed,
      attackT: this.attackT >= 0 && this.attackT <= 1 ? this.attackT : (this.executing ? -1 : -1),
      reloadT, resting: this.resting && !this.downed, lean: this.lean, pitch: this.pitch,
      strafe: extra.strafe || 0, backward: !!extra.backward, hitT: this.hurtT, hitDir: this.hitDir,
      limp: this.legHurt > 0 ? 1 : 0, clamberT: this.vault ? 1 - this.vault.t / this.vault.dur : -1,
      executeT: this.executing ? clamp(this.execT / this.execDur, 0, 1) : -1,
      downed: this.downed, crawlTurn: this.crawlTurn || 0,
      swapT: this.swapCooldown > 0 ? clamp(this.swapCooldown / 0.34, 0, 1) : 0,
      recoil: this.recoilKick, breath: this.breathAmt,
      jumpT: this.vault ? -1 : this.jumpT, landT: this.landT,
    });
  }

  // ============================================================ DOWNED / CRAWL / RECOVERY
  goDown(source, opts = {}) {
    if (this.downed) return;
    this.downed = true; this.health = 0; this.bleedOut = 20; this.lastAttacker = source || this.lastAttacker || 'Loss of blood';
    this.aiming = false; this.sprinting = false; this.reloading = false; this.reloadStage = 0; this.reloadApplied = false;
    this.attackT = -1; this.pendingMelee = false; this.cancelRest(); this.cancelSearch(); this.executing = null;
    this.stance = 'prone'; this.moving = false; this.animSpeed = 0; this.jumpT = -1; this.landT = 0;
    this.game.notify('You are DOWNED. Crawl, use a medkit to get up, or you will bleed out!', 'bad', 4200);
    this.game.emitFeed(`${this.game._sname(source, 'Unknown')} downed you`, 'base');
    sound.play('hurt', { volume: 1 });
  }
  updateDowned(dt) {
    if (!this.alive) return;
    const g = this.game, now = g.time, inp = g.input;
    this.hurtT = Math.max(0, this.hurtT - dt); this.bleedOut -= dt;
    this.breathAmt = THREE.MathUtils.damp(this.breathAmt, 0, 4, dt);
    this.medCooldown = Math.max(0, this.medCooldown - dt);
    if (now - this.lastShotTime < 1) { /* keep */ }
    // self-recovery with a medkit
    if (inp.medPressed) {
      if (this.medkits > 0) {
        this.medkits--; this.downed = false; this.bleedOut = 0; this.stance = 'crouch';
        this.health = Math.max(28, this.maxHealth * 0.32); this.legHurt = 0; this.executing = null;
        g.notify('You dragged yourself up with a medkit.', 'good'); sound.play('heal'); g.onPlayerAction('heal');
        this.updateAnim(dt, {}); return;
      } else { g.notify('No medkits left. You cannot recover alone.', 'warn'); }
    }
    // crawling: slow, low, and only flips the body toward the camera yaw when the player turns
    let mx = 0, mz = 0;
    if (inp.keys.has('KeyW') || inp.keys.has('ArrowUp')) mz += 1;
    if (inp.keys.has('KeyS') || inp.keys.has('ArrowDown')) mz -= 1;
    if (inp.keys.has('KeyD') || inp.keys.has('ArrowRight')) mx += 1;
    if (inp.keys.has('KeyA') || inp.keys.has('ArrowLeft')) mx -= 1;
    mx += inp.moveX || 0; mz += inp.moveZ || 0;
    const il = Math.hypot(mx, mz); if (il > 1) { mx /= il; mz /= il; }
    let moving = false; this.crawlTurn = mx;
    if (il > 0.15) {
      const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw), rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
      let dx = fwdX * mz + rightX * mx, dz = fwdZ * mz + rightZ * mx; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      const step = 1.05 * dt;
      const bx = this.x, bz = this.z;
      g.world.moveActor(this, dx * step, dz * step, 0.36);
      moving = Math.hypot(this.x - bx, this.z - bz) > step * 0.2;
      this.faceYaw = dampAngle(this.faceYaw, this.yaw, 6, dt);
      if (moving) { this.noiseLevel = Math.max(this.noiseLevel, 0.25); }
    } else {
      this.faceYaw = dampAngle(this.faceYaw, this.yaw, 5, dt);
    }
    this.moving = moving; this.animSpeed = moving ? 1.0 : 0;
    this.updateAnim(dt, { moving, strafe: 0, backward: false });
    if (this.bleedOut <= 0) {
      g.killPlayer(this.lastAttacker, { bleed: true });
      g.notify('You bled out.', 'death');
    }
  }

  // ============================================================ EXECUTION FINISHER
  startExecution(npc) {
    if (!npc || !npc.alive || !npc.downed || this.executing || this.downed) return false;
    this.executing = npc; this.execT = 0; this.execHit = false; this.faceYaw = Math.atan2(-(npc.x - this.x), -(npc.z - this.z));
    this.aiming = false; this.sprinting = false; this.reloading = false; this.reloadStage = 0; this.cancelRest(); this.cancelSearch();
    this.attackT = -1; this.pendingMelee = false;
    sound.play('melee', { volume: 0.9 });
    this.game.notify(`Executing ${npc.name}…`, 'info');
    return true;
  }
  updateExecution(dt) {
    const g = this.game, npc = this.executing;
    this.hurtT = Math.max(0, this.hurtT - dt); this.noiseLevel = Math.max(0, this.noiseLevel - dt * 2.5);
    if (!npc) { this.executing = null; return; }
    if (!npc.alive) { this.executing = null; this.execT = 0; return; }
    this.moving = false; this.animSpeed = 0; this.aiming = false; this.sprinting = false;
    // align facing during the wind-up
    this.faceYaw = dampAngle(this.faceYaw, Math.atan2(-(npc.x - this.x), -(npc.z - this.z)), 14, dt);
    this.execT += dt;
    if (!this.execHit && this.execT >= this.execDur * 0.6) {
      this.execHit = true;
      if (Math.hypot(npc.x - this.x, npc.z - this.z) > 2.6) { this.executing = null; this.execT = 0; g.notify('Execution interrupted.', 'warn'); return; }
      g.executeDownedNpc(npc, this);
      sound.play('melee_hit', { volume: 1 }); g.addShake(0.25);
    }
    this.updateAnim(dt, { strafe: 0, backward: false });
    if (this.execT >= this.execDur) { this.executing = null; this.execT = 0; }
  }

  // ============================================================ VAULT / CLAMBER
  tryStartVault() {
    const g = this.game, w = g.world;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const room = w.roomAt(this.x, this.z);
    const cols = room ? room.colliders : [];
    let best = null, bestD = 1.5;
    const scan = (list) => { for (const c of list) { const r = c.r || 0.4; if (r > 0.95) continue; const dx = c.x - this.x, dz = c.z - this.z; const d = Math.hypot(dx, dz) - r; const dot = d > 0.01 ? (dx * fx + dz * fz) / Math.hypot(dx, dz) : 1; if (dot < 0.45) continue; if (d < bestD && d > -0.2) { bestD = d; best = c; } } };
    scan(cols); scan(w.corridorColliders);
    if (!best) return false;
    // candidate landing point beyond the obstacle along the facing direction
    const od = Math.hypot(best.x - this.x, best.z - this.z) || 1;
    const ux = (best.x - this.x) / od, uz = (best.z - this.z) / od;
    const landDist = od + (best.r || 0.4) + 0.72;
    const ex = this.x + ux * landDist, ez = this.z + uz * landDist;
    const reg = w.regionAt(this.x, this.z);
    if (w.regionAt(ex, ez) !== reg || reg < 0) return false;
    if (!w.canStandAt(ex, ez, this, 0.36, true)) return false; // landing must be clear of walls/furniture
    // ceiling check for the arc height
    const peak = Math.min(1.25, 0.55 + (best.r || 0.4) * 0.9);
    this.vault = { t: 0, dur: 0.55, sx: this.x, sz: this.z, ex, ez, peak };
    this.vaultCooldown = 0.9; this.faceYaw = Math.atan2(-ux, -uz); this.jumpT = -1;
    this.cancelRest(); this.cancelSearch(); this.aiming = false; this.sprinting = false; this.reloading = false;
    this.stamina = Math.max(0, this.stamina - 6 * (1 - Math.max(0, g.skillFx.staminaCost || 0)));
    this.moving = false; this.animSpeed = 0;
    g.addNoise(this.x, this.z, 4, this, 'step'); sound.play('step', { volume: 0.5 });
    return true;
  }
  updateVault(dt) {
    const v = this.vault; if (!v) return;
    v.t = Math.min(v.dur, v.t + dt); const k = v.t / v.dur;
    this.x = v.sx + (v.ex - v.sx) * k; this.z = v.sz + (v.ez - v.sz) * k;
    this.yOffset = Math.sin(k * Math.PI) * v.peak + 0.02;
    this.moving = false; this.animSpeed = 0;
    this.updateAnim(dt, { strafe: 0, backward: false });
    if (k >= 1) { this.x = v.ex; this.z = v.ez; this.yOffset = 0; this.vault = null; }
  }

  onDamaged(dmg, opts = {}) {
    if (!this.alive || this.downed) return;
    this.hitDir = Math.random() < 0.5 ? -1 : 1;
    // heavy blows to the legs cause a limp; medkits and rest clear it
    if (dmg >= 15 && !opts.trap) { this.legHurt = Math.max(this.legHurt, 14); }
    // taking a hit interrupts an execution unless the target is already dead
    if (this.executing && !this.execHit) { this.executing = null; this.execT = 0; this.game.notify('Execution interrupted!', 'warn'); }
  }

  applyReloadAmmo() {
    const w = this.weapons[this.activeSlot]; if (!w || w._fists) return;
    const st = getWeaponStats(w, this.game.skillFx); const need = Math.max(0, st.mag - (w.mag || 0));
    const have = this.ammo[WEAPONS[w.defId].ammo] || 0; const take = Math.min(need, have);
    w.mag = (w.mag || 0) + take; this.ammo[WEAPONS[w.defId].ammo] = have - take;
  }

  tryReload() {
    if (this.reloading || !this.alive) return;
    const w = this.weapons[this.activeSlot]; if (!w || w._fists) return;
    const def = WEAPONS[w.defId]; if (def.melee) return;
    const st = getWeaponStats(w, this.game.skillFx);
    if (w.durability <= 0) { this.game.notify('Weapon is broken. Repair it at a station.', 'warn'); return; }
    if ((w.mag || 0) >= st.mag) return;
    const reserve = this.ammo[def.ammo] || 0;
    const intel = this.game.playerIntel; if (intel) { intel.reloads++; if (reserve <= 0) intel.ammoDry++; else if (reserve <= (st.mag || 1)) intel.ammoDry += 0.5; }
    if (reserve <= 0) { this.game.notify(`No ${AMMO[def.ammo]?.name || def.ammo} in reserve.`, 'warn'); sound.play('empty'); return; }
    const fx = this.game.skillFx, buffs = this.getBuffs();
    const mult = Math.max(0.35, (1 + Math.min(0, fx.reloadMult || 0)) * (1 - (buffs.reloadSpeed || 0)));
    const total = Math.max(0.4, st.reload * mult);
    this.reloading = true; this.reloadTimer = total; this.reloadTotal = total; this.burstRemaining = 0;
    this.reloadStage = 0; this.reloadApplied = false;
    sound.play('reload', { dur: total });
  }

  getSpread(st) {
    const fx = this.game.skillFx;
    let spr = st.spread;
    if (this.aiming) {
      spr *= 0.62 * (1 + Math.min(0, fx.aimSpread || 0)) * (st.aimSpreadMult || 1);
      if (st.scopeZoom > 1) spr *= 0.8;
    } else spr *= 1.35;
    if (this.stance === 'crouch') spr *= 0.82; else if (this.stance === 'prone') spr *= 0.62;
    if (this.moving) spr *= this.sprinting ? 2.0 : 1.28;
    spr *= (1 + Math.min(0, fx.spreadMult || 0));
    spr += this.bloom * (st.auto ? 1.0 : 0.7) * (1 + Math.min(0, fx.recoilMult || 0));
    if (this.reloading) spr *= 1.5;
    return Math.max(0.03, spr);
  }

  handleFiring(dt, stats, activeW, slotW, now) {
    const g = this.game, inp = g.input, fx = g.skillFx;
    if (!inp.fireHeld && !inp.firePressed && this.burstRemaining <= 0) return;
    const w = slotW; const def = WEAPONS[(w || FISTS).defId];
    if (this.search || this.resting) return;
    if (this.swapCooldown > 0) return;
    // melee / fists
    if (!w || def.melee) {
      if ((inp.firePressed || inp.fireHeld) && this.fireCooldown <= 0 && this.attackT < 0) this.startMelee(stats, w || FISTS);
      return;
    }
    if (this.reloading) return;
    if (this.fireCooldown > 0) return;
    if (w.durability <= 0) {
      if (now - this.brokenMsgAt > 1.5) { this.brokenMsgAt = now; g.notify('Weapon broken! Repair it at a workstation.', 'bad'); sound.play('empty'); }
      return;
    }
    // burst continuation
    if (this.burstRemaining > 0) {
      if ((w.mag || 0) <= 0) { this.burstRemaining = 0; this.tryReload(); return; }
      this.shootOne(stats, w, def, now); this.burstRemaining--;
      this.fireCooldown = this.burstRemaining > 0 ? 0.065 : stats.rate;
      return;
    }
    const wants = stats.auto ? (inp.fireHeld || inp.firePressed) : inp.firePressed;
    if (!wants) return;
    if ((w.mag || 0) <= 0) {
      if (inp.firePressed) sound.play('empty');
      if (now - this.autoReloadAt > 0.6) { this.autoReloadAt = now; this.tryReload(); }
      return;
    }
    if (stats.burst > 1) {
      this.shootOne(stats, w, def, now); this.burstRemaining = stats.burst - 1; this.fireCooldown = 0.065;
    } else {
      this.shootOne(stats, w, def, now);
      this.fireCooldown = stats.rate / (1 + Math.max(0, fx.fireRate || 0));
    }
  }

  startMelee(stats, w) {
    const fx = this.game.skillFx, now = this.game.time;
    this.attackDur = Math.max(0.3, stats.rate * 0.62);
    this.attackT = 0; this.meleeHitAt = 0.36; this.pendingMelee = true; this.attackStats = stats; this.attackWeapon = w;
    this.fireCooldown = Math.max(0.28, stats.rate);
    const cost = (7 + (stats.weight || 0) * 1.3) * (1 - Math.max(0, fx.meleeStamina || 0));
    this.stamina = Math.max(0, this.stamina - cost);
    this.lastCombatTime = now;
    this.faceYaw = this.yaw;
    this.cancelRest(); this.cancelSearch();
    sound.play('melee', { volume: 0.8 });
  }

  resolveMelee() {
    const g = this.game, st = this.attackStats; if (!st) return;
    const fx = g.skillFx, buffs = this.getBuffs(); const w = this.attackWeapon;
    const def = WEAPONS[(w || FISTS).defId];
    const fwdX = -Math.sin(this.faceYaw), fwdZ = -Math.cos(this.faceYaw);
    let best = null, bestD = Infinity;
    for (const n of g.npcs) {
      if (!n.alive) continue;
      const dx = n.x - this.x, dz = n.z - this.z, dist = Math.hypot(dx, dz);
      if (dist > st.range + 0.45) continue;
      const dot = (dx * fwdX + dz * fwdZ) / (dist || 1);
      if (dot < 0.35 && dist > 1.0) continue;
      if (dist < bestD) { bestD = dist; best = n; }
    }
    const highHp = this.health / this.maxHealth < 0.35;
    if (best) {
      const away = Math.atan2(this.x - best.x, this.z - best.z);
      const behindDot = Math.cos(away - best.faceYaw ?? away);
      // NPC facing direction is (-sin(faceYaw), -cos(faceYaw)); vector from NPC to player:
      const pdx = this.x - best.x, pdz = this.z - best.z; const pl = Math.hypot(pdx, pdz) || 1;
      const npcFx = -Math.sin(best.faceYaw || 0), npcFz = -Math.cos(best.faceYaw || 0);
      const behind = (pdx * npcFx + pdz * npcFz) / pl < -0.15;
      const unaware = !best.alerted;
      let dmg = st.dmg;
      dmg *= 1 + (buffs.meleeMult || 0) + Math.max(0, fx.meleeMult || 0);
      if (behind) dmg *= 1 + Math.max(0, (st.backstab ? st.backstab - 1 : 0) + (fx.backstab || 0));
      if (unaware) dmg *= 1 + Math.max(0, fx.sneakAttack || 0) + (this.stance !== 'stand' ? 0.1 : 0);
      if (this.inOwnRoom) dmg *= 1 + Math.max(0, fx.homeDamage || 0);
      if (best.inOwnRoom) dmg *= 1;
      if (highHp) dmg *= 1 + Math.max(0, fx.lastStand || 0);
      if (this.aiming) dmg *= 1 + Math.max(0, fx.aimDamage || 0) * 0.5;
      dmg *= 1 + Math.max(0, fx.heavyMult || 0) * 0.4;
      const pen = Math.min(1, (st.pen || 0) + (behind ? (fx.backstab || 0) * 0.3 : 0));
      const dealt = g.damageActor(best, dmg, 'player', { melee: true, weapon: w, pen, stagger: st.stagger, behind, sneak: behind && unaware, point: { x: best.x, y: 1.2, z: best.z } });
      if (unaware && behind) this.stealthKills++;
      g.addNoise(this.x, this.z, st.noise + (def.melee ? 5 : 7), this, 'melee');
      this.noiseLevel = Math.max(this.noiseLevel, 0.8);
      sound.play('melee_hit');
      this.bloom = 0;
      if (w && !w._fists) { w.durability = Math.max(0, (w.durability || 100) - 1.0 * Math.max(0.25, 1 + (fx.durabilityLoss || 0))); if (w.durability <= 0) g.notify(`${def.name} broke!`, 'bad'); }
      return;
    }
    // Try to hit a locked door in front of us
    for (const door of g.world.doors) {
      if (door.broken || door.ownerId == null || door.ownerId === 'player') continue;
      const dx = door.mid.x - this.x, dz = door.mid.z - this.z, dist = Math.hypot(dx, dz);
      if (dist > st.range + 0.9) continue;
      const dot = (dx * fwdX + dz * fwdZ) / (dist || 1);
      if (dot < 0.35) continue;
      let dmg = st.dmg * 0.85 * (1 + (buffs.meleeMult || 0) + Math.max(0, fx.meleeMult || 0)) * (1 + Math.max(0, fx.breachMult || 0));
      g.damageDoor(door, dmg, 'player', { melee: true });
      g.addNoise(this.x, this.z, 10, this, 'melee');
      sound.play('door_hit', { volume: 0.6 });
      if (w && !w._fists) w.durability = Math.max(0, w.durability - 0.8);
      return;
    }
    // Otherwise strike a fortification wall section in front of us (melee breaching)
    const wpx = this.x + fwdX * 1.3, wpz = this.z + fwdZ * 1.3;
    const wi = g.world.wallInfoForCrossing(g.world.cellAt(this.x, this.z), g.world.cellAt(wpx, wpz))
      || (g.playerRoom && g.world.regionAt(wpx, wpz) !== g.playerRoom.id ? (() => { const ws = g.world.wallSideAtPosition(g.playerRoom, wpx, wpz); const sec = g.playerRoom.wallSides?.[ws.side]; return sec ? { room: g.playerRoom, side: ws.side, sec, tier: null } : null; })() : null);
    if (wi) {
      const raw = st.dmg * 0.85 * (1 + (buffs.meleeMult || 0) + Math.max(0, fx.meleeMult || 0)) * (1 + Math.max(0, fx.breachMult || 0));
      g.damageWall(wi, raw, 'melee'); g.addNoise(this.x, this.z, 10, this, 'melee');
      sound.play('door_hit', { volume: 0.5 }); this.attackT = 0; this.attackDur = 0.32;
      g.spawnImpact({ x: wpx, y: 1.2, z: wpz }, 'wall');
      if (w && !w._fists) w.durability = Math.max(0, (w.durability || 100) - 0.7);
    }
  }

  shootOne(stats, w, def, now) {
    const g = this.game, fx = g.skillFx;
    w.mag = Math.max(0, (w.mag || 0) - 1); this.shotsFired = (this.shotsFired || 0) + 1; g.stats.shotsFired++;
    this.lastShotTime = now; this.lastCombatTime = now;
    this.faceYaw = this.yaw;
    const origin = new THREE.Vector3(this.x, 1.45 + this.yOffset, this.z);
    const aimPoint = g.aimPoint; // updated by camera
    const baseDir = aimPoint.clone().sub(origin).normalize();
    const spreadDeg = this.getSpread(stats);
    // muzzle world position
    let muzzlePos;
    if (this.weaponMesh && this.weaponMesh.userData.muzzle) {
      this.ch.root.updateMatrixWorld(true);
      muzzlePos = this.weaponMesh.userData.muzzle.getWorldPosition(new THREE.Vector3());
    } else muzzlePos = origin.clone().add(baseDir.clone().multiplyScalar(0.7));
    const pellets = Math.max(1, stats.pellets);
    for (let i = 0; i < pellets; i++) {
      const dir = spreadDirection(baseDir, spreadDeg);
      g.fireBullet(this, w, stats, origin, dir, { aiming: this.aiming, spread: spreadDeg, muzzle: muzzlePos, pellet: i });
    }
    g.spawnCasing(muzzlePos, this.yaw);
    g.spawnMuzzleFlash(muzzlePos, stats, def, this);
    sound.play('shoot', { cat: def.cat, suppressed: !!stats.suppressed, volume: clamp(0.8 + (stats.dmg / 150), 0.7, 1.15) });
    g.addNoise(this.x, this.z, stats.noise, this, 'gunshot');
    this.noiseLevel = Math.max(this.noiseLevel, clamp(stats.noise / 30, 0.35, 1));
    // bloom & recoil
    const kick = (def.cat === 'shotgun' ? 0.028 : def.cat === 'sniper' ? 0.034 : def.cat === 'rifle' ? 0.016 : def.cat === 'smg' ? 0.009 : def.cat === 'sidearm' ? 0.018 : 0.026) * (1 + Math.min(0, fx.recoilMult || 0)) * (this.aiming ? 0.82 : 1.15) * (this.stance === 'prone' ? 0.65 : this.stance === 'crouch' ? 0.85 : 1);
    this.pitch = clamp(this.pitch + kick * (0.75 + Math.random() * 0.4), -0.85, 0.85);
    this.yaw += (Math.random() - 0.5) * kick * 0.9;
    this.bloom = Math.min(3.5, this.bloom + (stats.auto ? 0.22 : 0.38) * (1 + Math.min(0, fx.recoilMult || 0)) * (this.stance === 'prone' ? 0.6 : 1));
    this.recoilKick = Math.min(1, this.recoilKick + kick * 40);
    g.addShake(Math.min(0.5, kick * 10));
    // durability
    const loss = (0.22 + stats.weight * 0.035) * Math.max(0.25, 1 + (fx.durabilityLoss || 0));
    w.durability = Math.max(0, (w.durability || 0) - loss);
    if (w.durability <= 0) { g.notify(`${def.name} broke! Repair it at a station.`, 'bad'); this.burstRemaining = 0; }
    if (stats.pellets > 1) g.addShake(Math.min(0.7, 0.14 * stats.weight));
  }
}

export function spreadDirection(baseDir, spreadDeg) {
  if (spreadDeg <= 0.001) return baseDir.clone();
  const up = Math.abs(baseDir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(baseDir, up).normalize();
  const upv = new THREE.Vector3().crossVectors(right, baseDir).normalize();
  const ang = spreadDeg * Math.PI / 180;
  const r = Math.sqrt(Math.random()) * Math.tan(ang), a = Math.random() * Math.PI * 2;
  return baseDir.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(upv, Math.sin(a) * r).normalize();
}

export function dampAngle(cur, target, rate, dt) {
  let d = (target - cur) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
  return cur + d * (1 - Math.exp(-rate * dt));
}
