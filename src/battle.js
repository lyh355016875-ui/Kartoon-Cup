import * as THREE from 'three';
import {
  CHARACTERS, THEMES, DIFFICULTIES, kartPerformance, clamp, lerp, damp, dampAngle, angleDiff, mod, TAU, mulberry32, smoothstep,
} from './data.js';
import { buildKart, buildBubbleProjectile, buildBalloon, buildItemBox, glowTexture } from './models.js';
import { Arena } from './track.js';
import { WorldDressing, attachSky } from './scenery.js';
import { Particles } from './race.js';
import { audio } from './audio.js';

export class BattleGame {
  constructor(opts) {
    this.opts = opts;
    this.mode = 'battle';
    this.themeId = opts.themeId || 'candy';
    this.theme = THEMES[this.themeId];
    this.difficulty = DIFFICULTIES[opts.difficulty || 'normal'];
    this.settings = opts.settings || {};
    this.onCountdown = opts.onCountdown || (() => {});
    this.onToast = opts.onToast || (() => {});
    this.onFinish = opts.onFinish || (() => {});
    this.onFlash = opts.onFlash || (() => {});
    this.rng = mulberry32(opts.seed || 998877);

    this.scene = new THREE.Scene();
    const th = this.theme;
    this.scene.fog = new THREE.Fog(th.fog.color, th.fog.near * 0.9, th.fog.far * 0.95);
    this.scene.background = new THREE.Color(th.sky.mid);
    this.arena = new Arena(this.themeId);
    this.arena.buildInto(this.scene);
    this.world = new WorldDressing(this.scene, this.themeId, this.arena, { quality: opts.quality || 'auto', arena: true });
    attachSky(this.world, this.scene);

    this.camera = new THREE.PerspectiveCamera(66, 1, 0.1, 2000);
    this.camPos = new THREE.Vector3();
    this.camTarget = new THREE.Vector3();
    this.camYaw = 0;
    this.camFov = 66;
    this.shake = 0; this.shakeTime = 0;

    this.sparks = new Particles(this.scene, { count: 520, size: 0.44, additive: true });
    this.confetti = new Particles(this.scene, { count: 280, size: 0.58, additive: false });

    this.karts = [];
    this.bubbles = [];
    this.time = 0;
    this.state = 'intro';
    this.stateTime = 0;
    this.introDuration = 0.9;
    this.countdown = 3.0;
    this.lastCount = 4;
    this.finishTimer = 0;
    this.matchTime = 0;
    this.playerInput = { accel: false, brake: false, steer: 0, drift: false };
    this.maxBalloons = 3;
    this.timeLimit = 120;
    this.pickups = [];
    this.aimTarget = null;
    this.elimOrder = [];
    this.buildPickups();
    this.buildKarts();
    this.aimRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.9, 0.14, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xC4B5FD, transparent: true, opacity: 0.9, toneMapped: false }),
    );
    this.aimRing.rotation.x = Math.PI / 2; this.aimRing.visible = false;
    this.scene.add(this.aimRing);

    const p = this.player;
    this.camYaw = p.yaw;
    const pf = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    this.camPos.set(p.x + pf.x * 11 - pf.z * 6, 5.5, p.z + pf.z * 11 + pf.x * 6);
    this.camTarget.set(p.x, 1.8, p.z);
  }

  buildPickups() {
    const pts = this.arena.pickupPoints;
    for (let i = 0; i < pts.length; i++) {
      const mesh = buildItemBox();
      mesh.position.set(pts[i].x, 1.65, pts[i].z);
      mesh.scale.setScalar(1.15);
      this.scene.add(mesh);
      this.pickups.push({ mesh, x: pts[i].x, z: pts[i].z, baseY: 1.65, active: true, respawnAt: 0, pop: 0, offset: i * 0.7 });
    }
  }

  spawnBattleKart(character, isPlayer, x, z, idxAI) {
    const perf = kartPerformance(character);
    const rig = buildKart(character);
    this.scene.add(rig.root);
    // attach three balloons to the rear of the kart
    const bg = new THREE.Group();
    bg.position.set(0, 2.55, -0.85);
    rig.tilt.add(bg);
    const cols = [character.body, character.accent, 0xFFFFFF];
    const balloons = [];
    const offsets = [[-1.25, 0.25, 0], [0, 0.82, -0.15], [1.25, 0.25, 0]];
    for (let i = 0; i < 3; i++) {
      const b = buildBalloon(cols[i]);
      b.scale.setScalar(0.72);
      b.position.set(offsets[i][0], offsets[i][1], offsets[i][2]);
      // string to kart
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.2, 5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 }));
      str.position.set(offsets[i][0] * 0.55, -0.25, 0.2); str.rotation.z = -offsets[i][0] * 0.23;
      b.add(str);
      bg.add(b); balloons.push(b);
    }
    rig.balloons = balloons;

    const yaw = Math.atan2(-x, -z);
    let speedFactor = 1;
    if (!isPlayer) {
      const base = this.difficulty.aiSpeed[0] + (this.difficulty.aiSpeed[1] - this.difficulty.aiSpeed[0]) * (0.35 + 0.3 * idxAI);
      speedFactor = base + (this.rng() - 0.5) * 0.015;
    }
    const k = {
      id: (isPlayer ? 'p' : 'ai') + idxAI, character, perf, rig, isPlayer,
      x, z, yaw, speed: 0, vyaw: 0,
      steerVis: 0, steerTarget: 0, accelVis: 0, wheelSpin: 0, hop: 0, landImpact: 0,
      drift: { active: false, dir: 0, charge: 0, level: 0, time: 0 }, driftCooldown: 0,
      boostTime: 0, boostMax: 1, boostColor: 0xC4B5FD,
      spinTime: 0, spinAngle: 0, invuln: 2.0, eliminated: false, elimY: 0, eliminatedAt: null,
      balloons: 3, item: null, startWindow: false, earlyThrottle: false, perfectStart: false,
      stats: { hits: 0, driftCount: 0, boostCount: 0, topSpeed: 0 },
      speedFactor,
      ai: isPlayer ? null : {
        speedFactor, fireTimer: 2.2 + this.rng() * 2.0, stall: 0, avoidSide: this.rng() < 0.5 ? 1 : -1, wanderOff: this.rng() * TAU,
        fireDelay: lerp(this.difficulty.aiFireDelay[0], this.difficulty.aiFireDelay[1], this.rng()),
        preferPlayer: (this.difficulty.id === 'easy' ? 0.05 : this.difficulty.id === 'normal' ? 0.09 : 0.16) + this.rng() * (this.difficulty.id === 'easy' ? 0.1 : this.difficulty.id === 'normal' ? 0.15 : 0.2),
      },
      _bounceSfx: 0,
    };
    rig.root.position.set(x, 0, z);
    rig.root.rotation.y = yaw;
    this.karts.push(k);
    return k;
  }

  buildKarts() {
    const chars = CHARACTERS;
    const playerChar = chars.find(c => c.id === this.opts.characterId) || chars[0];
    const others = chars.filter(c => c.id !== playerChar.id);
    const pi = chars.findIndex(c => c.id === playerChar.id);
    const rotated = [...others.slice(pi % others.length), ...others.slice(0, pi % others.length)].slice(0, 3);
    const spots = [
      { x: 0, z: 15 },
      { x: 15, z: 0 },
      { x: -15, z: 0 },
      { x: 0, z: -15 },
    ];
    // player at front spot, AI around
    this.player = this.spawnBattleKart(playerChar, true, spots[0].x, spots[0].z, 0);
    for (let i = 0; i < 3; i++) {
      this.spawnBattleKart(rotated[i], false, spots[i + 1].x, spots[i + 1].z, i + 1);
    }
    }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  usePlayerItem() {
    const k = this.player;
    if (!k || this.state !== 'racing' || k.eliminated || k.spinTime > 0) return;
    if (k.item === 'bubble') this.fireBubble(k);
  }

  fireBubble(k) {
    if (!k.item) return;
    k.item = null; k.stats.hits; // no-op
    const enemies = this.karts.filter(o => o !== k && !o.eliminated);
    if (!enemies.length) return;
    let target;
    if (k.isPlayer) {
      // nearest enemy, slight preference to closer to reticle
      enemies.sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z));
      target = enemies[0];
    } else {
      // AI: prefer player some of the time, otherwise nearest
      const p = this.player;
      if (p && !p.eliminated && this.rng() < k.ai.preferPlayer) target = p;
      else {
        enemies.sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z));
        target = enemies[0];
      }
    }
    const color = k.character.accent;
    const mesh = buildBubbleProjectile(k.isPlayer ? 0xA78BFA : color);
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    const pos = new THREE.Vector3(k.x + fx * 2.6, 1.45, k.z + fz * 2.6);
    mesh.position.copy(pos);
    const desired = new THREE.Vector3(target.x - pos.x, 0, target.z - pos.z).normalize();
    // if target too close, initial dir along forward
    if (desired.lengthSq() < 0.01) desired.set(fx, 0, fz);
    const dir = desired.clone();
    this.scene.add(mesh);
    this.bubbles.push({
      mesh, pos, dir, speed: k.isPlayer ? 32.5 : (this.difficulty.id === 'easy' ? 23.5 : this.difficulty.id === 'normal' ? 26.0 : 29.0),
      homing: k.isPlayer ? 2.7 : (this.difficulty.id === 'easy' ? 0.85 : this.difficulty.id === 'normal' ? 1.2 : 1.7),
      owner: k, target, life: 5.2, age: 0, color,
    });
    if (k.isPlayer) {
      audio.sfx('bubble');
      this.onToast(`追踪泡泡！锁定 ${target.character.name}`, 'rocket');
      this.onFlash('#A78BFA', 0.18);
    } else if (Math.hypot(k.x - this.player.x, k.z - this.player.z) < 34) {
      audio.sfx('bubble');
      if (target === this.player) this.onToast(`${k.character.name} 向你发射了泡泡！`, 'warn');
    }
    k.ai && (k.ai.fireTimer = k.ai.fireDelay * (0.7 + this.rng() * 0.5));
  }

  updatePickups(dt, time) {
    for (const p of this.pickups) {
      p.mesh.position.y = p.baseY + Math.sin(time * 2.4 + p.offset) * 0.22;
      p.mesh.rotation.y += dt * 1.2;
      if (p.mesh.userData.cube) p.mesh.userData.cube.rotation.x += dt * 0.45;
      if (!p.active && time >= p.respawnAt) { p.active = true; p.pop = 1; }
      if (p.pop > 0) { p.pop = Math.max(0, p.pop - dt * 3); p.mesh.scale.setScalar(1.15 * (p.active ? 1 + Math.sin(p.pop * Math.PI) * 0.4 : 0)); }
      else p.mesh.scale.setScalar(p.active ? 1.15 : 0);
      p.mesh.visible = p.active || p.pop > 0;
      if (!p.active) continue;
      for (const k of this.karts) {
        if (k.eliminated || k.item || k.spinTime > 0.2) continue;
        const dx = k.x - p.x, dz = k.z - p.z;
        if (dx * dx + dz * dz < 2.35 * 2.35) {
          p.active = false; p.pop = 1; p.respawnAt = time + 5.5;
          k.item = 'bubble';
          if (k.isPlayer) {
            audio.sfx('box');
            this.onToast('获得追踪泡泡！按 E 发射', 'info');
            this.sparks.burst(new THREE.Vector3(p.x, 1.8, p.z), { count: 12, colors: [0xC4B5FD, 0x5EE7FF, 0xFFFFFF, 0xFFD23F], speed: 6, life: 0.5, up: 2 });
          }
          break;
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  update(dt, time) {
    dt = Math.min(dt, 0.05);
    this.time = time;
    this.stateTime += dt;
    if (this.state === 'intro') {
      if (this.stateTime >= this.introDuration) { this.state = 'countdown'; this.stateTime = 0; this.countdown = 3.0; this.lastCount = 4; }
    } else if (this.state === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown - 1e-5);
      if (n !== this.lastCount && n >= 1 && n <= 3) { this.lastCount = n; this.onCountdown(n); audio.sfx('countdown'); }
      const k = this.player;
      const accel = this.playerInput.accel;
      if (this.settings.autoAccel) { if (this.countdown <= 0.4 && this.countdown > 0) k.startWindow = true; }
      else {
        if (this.countdown > 0.5 && accel) k.earlyThrottle = true;
        if (this.countdown <= 0.36 && this.countdown > 0 && accel && !k.earlyThrottle) k.startWindow = true;
      }
      if (this.countdown <= 0) this.startBattle();
    } else if (this.state === 'racing' || this.state === 'finishing') {
      if (this.state === 'racing') this.matchTime += dt;
      else this.finishTimer += dt;
      this.updateBattle(dt, time);
      if (this.state === 'finishing' && this.finishTimer >= 1.75) this.finalize();
    }
    this.updatePickups(dt, time);
    this.world.update(dt, time, this.player ? new THREE.Vector3(this.player.x, 0, this.player.z) : null, this.camera);
    this.sparks.update(dt);
    this.confetti.update(dt);
    this.updateAimRing(time);
    this.updateVisuals(dt, time);
    this.updateCamera(dt, time);
    this.updateEngineSound();
  }

  startBattle() {
    this.state = 'racing';
    this.stateTime = 0; this.matchTime = 0;
    this.onCountdown('GO');
    audio.sfx('go');
    for (const k of this.karts) {
      k.invuln = 1.2;
      if (k.isPlayer) {
        if (k.startWindow && (this.playerInput.accel || this.settings.autoAccel)) {
          k.boostTime = 0.95; k.boostMax = 0.95; k.speed = 8;
          this.onToast('完美起步！', 'boost'); this.onFlash('#FFD23F', 0.3);
        }
      } else if (k.ai && this.rng() < this.difficulty.aiPerfect) {
        k.boostTime = 0.8; k.boostMax = 0.8; k.speed = 7;
      }
    }
  }

  aliveKarts() { return this.karts.filter(k => !k.eliminated); }

  updateBattle(dt, time) {
    const R = this.arena.radius;
    // inputs + physics
    for (const k of this.karts) {
      if (k.eliminated) continue;
      let input;
      if (k.isPlayer && this.state === 'racing') {
        const pi = this.playerInput;
        input = { throttle: pi.brake ? -1 : ((pi.accel || this.settings.autoAccel) && !pi.brake ? 1 : 0), steer: clamp(pi.steer, -1, 1), drift: !!pi.drift };
      } else if (k.isPlayer) {
        input = { throttle: 0.3, steer: 0, drift: false };
      } else {
        input = this.computeAIInput(k, dt);
      }
      this.stepKart(k, input, dt, time);
      if (k.ai && this.state === 'racing') {
        if (Math.abs(k.speed) < 2.5 && k.spinTime <= 0) k.ai.stuckT = (k.ai.stuckT || 0) + dt; else k.ai.stuckT = 0;
        if (k.ai.stuckT > 1.1) {
          // nudge to a clear patch near the center
          const a = this.rng() * TAU, r = 8 + this.rng() * 12;
          k.x = Math.sin(a) * r; k.z = Math.cos(a) * r; k.speed = 12; k.ai.stuckT = 0; k.ai.avoidSide = -k.ai.avoidSide;
          k.yaw = Math.atan2(-k.x, -k.z);
        }
      }
    }
    // kart-to-kart collisions
    for (let i = 0; i < this.karts.length; i++) for (let j = i + 1; j < this.karts.length; j++) {
      const a = this.karts[i], b = this.karts[j];
      if (a.eliminated || b.eliminated) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d < 2.45 && d > 0.001) {
        const nx = dx / d, nz = dz / d, ov = 2.45 - d;
        const wa = a.perf.weight, wb = b.perf.weight, sum = wa + wb;
        a.x -= nx * ov * (wb / sum) * 0.85; a.z -= nz * ov * (wb / sum) * 0.85;
        b.x += nx * ov * (wa / sum) * 0.85; b.z += nz * ov * (wa / sum) * 0.85;
        const va = a.speed, vb = b.speed;
        if (va > vb + 2) { b.speed += (va - vb) * 0.2; a.speed *= 0.95; }
        else if (vb > va + 2) { a.speed += (vb - va) * 0.2; b.speed *= 0.95; }
        if ((a.isPlayer || b.isPlayer) && time - (this._bumpSfx || 0) > 0.3) { this._bumpSfx = time; audio.sfx('land'); this.shake = Math.max(this.shake, 0.2); }
      }
    }
    // AI fire logic
    if (this.state === 'racing') {
      for (const k of this.karts) {
        if (k.eliminated || !k.ai) continue;
        if (k.item && k.spinTime <= 0) {
          k.ai.fireTimer -= dt;
          if (k.ai.fireTimer <= 0) {
            const enemies = this.karts.filter(o => o !== k && !o.eliminated);
            if (enemies.length) {
              const p = this.player;
              let target = null;
              if (p && !p.eliminated && this.rng() < k.ai.preferPlayer) target = p;
              else {
                // attack the closest / most threatening rival (weighted random among all rivals)
                const rivals = enemies.filter(o => o !== p || !p || p.eliminated);
                const pool = rivals.length ? rivals : enemies;
                pool.sort((a, b) => a.balloons - b.balloons || Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z));
                target = pool[Math.min(pool.length - 1, Math.floor(this.rng() * Math.min(2, pool.length)))];
              }
              const dist = Math.hypot(target.x - k.x, target.z - k.z);
              // blocked only matters at longer range; close shots curve around obstacles
              const blocked = dist > 15 && this.arena.obstacles.some(o => pointSegDist(o.x, o.z, k.x, k.z, target.x, target.z) < o.r + 0.3);
              if (dist < 30 && !blocked) this.fireBubble(k);
              else k.ai.fireTimer = 0.25;
            }
          }
        }
      }
    }
    // bubbles
    this.updateBubbles(dt, time);
    // end conditions
    if (this.state === 'racing') {
      const alive = this.aliveKarts();
      const p = this.player;
      if (p.eliminated) {
        this.endBattle('lose');
      } else if (alive.length === 1 && alive[0] === p) {
        this.endBattle('win');
      } else if (this.matchTime >= this.timeLimit) {
        this.endBattle('timeup');
      }
    }
  }

  stepKart(k, input, dt, time) {
    const perf = k.perf;
    k.invuln = Math.max(0, k.invuln - dt);
    k.spinTime = Math.max(0, k.spinTime - dt);
    k.driftCooldown = Math.max(0, k.driftCooldown - dt);
    k.boostTime = Math.max(0, k.boostTime - dt);
    k.hop = Math.max(0, k.hop - dt * 3.5);
    k.landImpact = Math.max(0, k.landImpact - dt * 4.5);
    const spinning = k.spinTime > 0;
    let steerIn = spinning ? 0 : clamp(input.steer || 0, -1, 1);
    let throttle = spinning ? 0 : clamp(input.throttle || 0, -1, 1);
    let driftHeld = !spinning && !!input.drift;
    const speedAbs = Math.abs(k.speed);
    const dr = k.drift;

    // drift state
    if (dr.active) {
      if (!driftHeld || k.speed < 8) {
        const lvl = dr.level;
        if (lvl > 0 && k.speed >= 8) {
          const dur = [0, 0.7, 1.15, 1.65][lvl];
          k.boostTime = Math.max(k.boostTime, dur); k.boostMax = Math.max(k.boostMax, dur);
          k.boostColor = lvl === 1 ? 0x5EE7FF : lvl === 2 ? 0xFFA63C : 0xFF5CCB;
          k.speed += 2.4 + lvl * 1.3; k.stats.driftCount++; k.stats.boostCount++;
          k.driftCooldown = 0.18;
          if (k.isPlayer) { audio.sfx('driftRelease', lvl); this.onToast(['', '小喷加速！', '强力小喷！', '超级小喷！'][lvl], lvl >= 3 ? 'super' : 'boost'); this.onFlash(lvl === 1 ? '#5EE7FF' : lvl === 2 ? '#FFA63C' : '#FF5CCB', 0.18); this.emitBurst(k, lvl); }
        }
        dr.active = false; dr.level = 0; dr.charge = 0; dr.time = 0;
      }
    } else if (driftHeld && Math.abs(steerIn) > 0.25 && k.speed > 14 && k.driftCooldown <= 0) {
      dr.active = true; dr.dir = Math.sign(steerIn); dr.charge = 0; dr.level = 0; dr.time = 0; k.hop = 1;
      if (k.isPlayer) audio.sfx('driftStart');
    }
    k.steerTarget = dr.active ? dr.dir * 0.6 : steerIn;

    const speedR = clamp(speedAbs / perf.topSpeed, 0, 1.25);
    const steerEff = clamp(speedAbs / 8, 0, 1) * (1 - 0.24 * clamp(speedR, 0.8, 1.2));
    if (!spinning) {
      if (dr.active) {
        const into = clamp(steerIn * dr.dir, -1, 1);
        k.yaw -= dr.dir * (perf.turnRate + 0.2) * (1.08 + into * 0.42) * steerEff * dt;
        dr.charge += dt * perf.driftMul * (0.82 + 0.26 * Math.max(0, into));
        dr.time += dt;
        let lvl = dr.charge >= 2.4 ? 3 : dr.charge >= 1.6 ? 2 : dr.charge >= 0.78 ? 1 : 0;
        if (lvl > dr.level) { dr.level = lvl; if (k.isPlayer) audio.sfx('driftLevel', lvl); }
      } else {
        k.yaw -= steerIn * perf.turnRate * steerEff * dt;
      }
    }

    // speed
    let top = perf.topSpeed * 0.72 * (k.isPlayer ? 1 : k.speedFactor);
    if (k.boostTime > 0) top *= 1.27;
    if (dr.active) top *= 0.985;
    if (!spinning) {
      if (throttle > 0) {
        k.accelVis = damp(k.accelVis, 1, 8, dt);
        const acc = perf.accel * 0.9 * (k.boostTime > 0 ? 1.6 : 1);
        if (k.speed < -0.5) k.speed += 45 * dt;
        else if (k.speed < top) k.speed += acc * (1 - clamp(k.speed / top, 0, 1) * 0.4) * dt * throttle;
        if (k.speed > top) k.speed = damp(k.speed, top, 2.4, dt);
      } else if (throttle < 0) {
        k.accelVis = damp(k.accelVis, -0.6, 8, dt);
        if (k.speed > 0.6) k.speed -= 48 * dt * -throttle; else k.speed -= perf.accel * 0.5 * dt;
        if (k.speed < -10) k.speed = -10;
      } else {
        k.accelVis = damp(k.accelVis, 0, 6, dt);
        k.speed = damp(k.speed, 0, 0.7, dt);
      }
    } else {
      k.accelVis = 0; k.speed = damp(k.speed, 4.5, 1.4, dt); k.spinAngle += dt * 13.5;
      if (k.spinTime <= 0) k.spinAngle = 0;
    }
    if (Math.abs(k.speed) > k.stats.topSpeed) k.stats.topSpeed = Math.abs(k.speed);

    // integrate
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    k.x += fx * k.speed * dt; k.z += fz * k.speed * dt;
    const vel = { x: fx * k.speed, z: fz * k.speed };
    const posObj = { x: k.x, z: k.z };
    let hitWall = false, hitObs = false;
    this.arena.resolve(posObj, vel, 1.35, (kind) => { if (kind === 'wall') hitWall = true; else hitObs = true; });
    k.x = posObj.x; k.z = posObj.z;
    // project resolved velocity back onto forward axis (lets karts slide along walls/obstacles)
    let newSpeed = vel.x * fx + vel.z * fz;
    if (hitWall || hitObs) {
      const lateral = Math.abs(vel.x * fz - vel.z * fx);
      if ((hitWall || hitObs) && Math.abs(k.speed) > 6) {
        if (k.isPlayer && time - (this._bumpSfx || 0) > 0.35) { this._bumpSfx = time; audio.sfx('land'); this.shake = Math.max(this.shake, clamp(Math.abs(k.speed) / 60, 0.12, 0.5)); }
        if (dr.active) { dr.active = false; dr.level = 0; dr.charge = 0; }
      }
      newSpeed *= 0.9;
    }
    k.speed = clamp(newSpeed, -10, 48);
  }

  emitBurst(k, lvl) {
    const cols = lvl === 1 ? [0x5EE7FF, 0xFFFFFF] : lvl === 2 ? [0xFFA63C, 0xFFE066] : [0xFF5CCB, 0xFFB86B, 0xFFFFFF];
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    for (let i = 0; i < 10 + lvl * 5; i++) {
      this.sparks.spawn(k.x - fx * 1.2 + (Math.random() - 0.5) * 1.6, 0.4, k.z - fz * 1.2 + (Math.random() - 0.5) * 1.6, {
        vx: -fx * (3 + Math.random() * 5) + (Math.random() - 0.5) * 4, vy: 1.2 + Math.random() * 2.4, vz: -fz * (3 + Math.random() * 5) + (Math.random() - 0.5) * 4,
        color: cols[Math.floor(Math.random() * cols.length)], life: 0.35 + Math.random() * 0.2, grav: -7, drag: 1.2,
      });
    }
  }

  computeAIInput(k, dt) {
    const R = this.arena.radius, ai = k.ai;
    const alive = this.karts.filter(o => o !== k && !o.eliminated);
    let tx = 0, tz = 0, mode = 'pickup';
    if (k.item && alive.length) {
      mode = 'hunt';
      const p = this.player;
      let target = alive[0];
      const othersAlive = alive.filter(o => o !== p);
      if (p && !p.eliminated && (this.rng() < 0.4 || !othersAlive.length)) target = p;
      else if (othersAlive.length) target = othersAlive[Math.floor(this.rng() * othersAlive.length)];
      // orbit around the target, keeping a comfortable firing distance
      const ang = Math.atan2(k.x - target.x, k.z - target.z);
      const dist = Math.hypot(k.x - target.x, k.z - target.z);
      const want = 15;
      const radial = ang + 0.75 * ai.avoidSide;
      tx = target.x + Math.sin(radial) * want * (dist > want ? 1.1 : 0.85);
      tz = target.z + Math.cos(radial) * want * (dist > want ? 1.1 : 0.85);
    } else {
      // nearest active pickup
      let best = null, bd = 1e9;
      for (const p of this.pickups) {
        if (!p.active) continue;
        const d = (p.x - k.x) ** 2 + (p.z - k.z) ** 2;
        if (d < bd) { bd = d; best = p; }
      }
      if (best) { tx = best.x; tz = best.z; mode = 'pickup'; }
      else {
        // glide toward a point between center and current position
        const ang = Math.atan2(k.x, k.z) + 0.5 * ai.avoidSide;
        tx = Math.sin(ang) * 16; tz = Math.cos(ang) * 16;
        mode = 'wander';
      }
      // if being chased by a bubble, dodge sideways
      for (const b of this.bubbles) {
        if (b.target === k && Math.hypot(b.pos.x - k.x, b.pos.z - k.z) < 14) {
          const bx = b.pos.x - k.x, bz = b.pos.z - k.z;
          tx = k.x - bz * 0.9 - bx * 0.15; tz = k.z + bx * 0.9 - bz * 0.15;
          mode = 'dodge';
        }
      }
    }
    // while waiting for fire cooldown, go grab a fresh pickup if one is close
    if (mode === 'hunt' && ai.fireTimer > 0.45) {
      let best = null, bd = 1e9;
      for (const p of this.pickups) {
        if (!p.active) continue;
        const d = (p.x - k.x) ** 2 + (p.z - k.z) ** 2;
        if (d < bd) { bd = d; best = p; }
      }
      if (best && bd < 36 * 36) { tx = best.x; tz = best.z; }
    }
    let dx = tx - k.x, dz = tz - k.z;
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    // obstacle avoidance (radial + look-ahead slide)
    let ax = 0, az = 0;
    const fx0 = Math.sin(k.yaw), fz0 = Math.cos(k.yaw);
    for (const o of this.arena.obstacles) {
      const ox = k.x - o.x, oz = k.z - o.z, od = Math.hypot(ox, oz) || 1;
      const margin = o.r + 5.6;
      if (od < margin) {
        const push = (margin - od) * 0.85;
        ax += (ox / od) * push; az += (oz / od) * push;
        // add tangential slide so karts don't get pinned
        ax += (-oz / od) * ai.avoidSide * push * 0.7; az += (ox / od) * ai.avoidSide * push * 0.7;
      }
      // stay clear of obstacles directly ahead
      const tox = o.x - k.x, toz = o.z - k.z, proj = tox * fx0 + toz * fz0;
      if (proj > 0 && proj < o.r + 7) {
        const lat = tox * fz0 - toz * fx0;
        if (Math.abs(lat) < o.r + 2.6) {
          const dir = lat >= 0 ? 1 : -1; // pass on the other side
          const w = (1 - proj / (o.r + 7)) * 1.5;
          ax += -fz0 * dir * w; az += fx0 * dir * w;
        }
      }
    }
    // wall avoidance
    const cd = Math.hypot(k.x, k.z);
    if (cd > R - 9) { const push = (cd - (R - 9)) * 0.3; ax -= (k.x / cd) * push; az -= (k.z / cd) * push; }
    dx += ax; dz += az;
    const desired = Math.atan2(dx, dz);
    const diff = angleDiff(desired, k.yaw);
    let steer = clamp(-diff * 2.5, -1, 1);
    let throttle = 1;
    if (Math.abs(diff) > 1.4) throttle = 0.45;
    if (Math.abs(diff) > 2.2) throttle = -0.2;
    // avoid getting pinned against obstacle directly ahead
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    for (const o of this.arena.obstacles) {
      const ox = o.x - k.x, oz = o.z - k.z, proj = ox * fx + oz * fz;
      if (proj > 0 && proj < o.r + 4 && Math.abs(ox * fz - oz * fx) < o.r + 1.8) throttle = Math.min(throttle, 0.35);
    }
    // occasional drift for style when turning hard and not near obstacles
    let drift = false;
    if (!k.drift.active && Math.abs(diff) > 0.65 && k.speed > 17 && k.driftCooldown <= 0 && Math.abs(ax) + Math.abs(az) < 0.2 && this.rng() < 0.04) { drift = true; }
    if (k.drift.active) drift = Math.abs(diff) > 0.16;
    return { throttle, steer, drift };
  }

  updateBubbles(dt, time) {
    const R = this.arena.radius;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.age += dt; b.life -= dt;
      let remove = b.life <= 0;
      // homing toward target
      if (b.target && !b.target.eliminated) {
        const tp = new THREE.Vector3(b.target.x - b.pos.x, 0, b.target.z - b.pos.z);
        if (tp.lengthSq() > 0.01) {
          tp.normalize();
          const k = clamp(dt * b.homing, 0, 1);
          b.dir.x = lerp(b.dir.x, tp.x, k); b.dir.z = lerp(b.dir.z, tp.z, k);
          const l = Math.hypot(b.dir.x, b.dir.z) || 1; b.dir.x /= l; b.dir.z /= l;
        }
      }
      b.pos.x += b.dir.x * b.speed * dt; b.pos.z += b.dir.z * b.speed * dt;
      b.pos.y = 1.45 + Math.sin(time * 6 + i) * 0.12;
      b.mesh.position.copy(b.pos);
      b.mesh.rotation.y += dt * 2.0;
      if (b.mesh.userData.rim) b.mesh.userData.rim.rotation.x += dt * 1.6;
      // trail
      if (Math.random() < 0.8) this.sparks.spawn(b.pos.x + (Math.random() - 0.5) * 0.6, b.pos.y + (Math.random() - 0.5) * 0.6, b.pos.z + (Math.random() - 0.5) * 0.6, {
        vx: (Math.random() - 0.5) * 1.5, vy: 0.5 + Math.random(), vz: (Math.random() - 0.5) * 1.5,
        color: Math.random() < 0.6 ? b.color : 0xFFFFFF, life: 0.35, grav: 0, drag: 1.2,
      });
      // world bounds & obstacles
      if (!remove) {
        if (Math.hypot(b.pos.x, b.pos.z) > R - 1.2) { remove = true; this.popBubbleFx(b); }
        for (const o of this.arena.obstacles) {
          if (Math.hypot(b.pos.x - o.x, b.pos.z - o.z) < o.r + 0.7) { remove = true; this.popBubbleFx(b); break; }
        }
      }
      // kart hit
      if (!remove) {
        for (const k of this.karts) {
          if (k.eliminated || k === b.owner && b.age < 0.35) continue;
          if (k.invuln > 0) continue;
          if (Math.hypot(k.x - b.pos.x, k.z - b.pos.z) < 2.15) {
            this.popBubbleFx(b);
            this.popBalloon(k, b.owner);
            remove = true; break;
          }
        }
      }
      if (remove) { this.scene.remove(b.mesh); this.bubbles.splice(i, 1); }
    }
  }

  popBubbleFx(b) {
    this.sparks.burst(b.pos.clone(), { count: 16, colors: [b.color, 0xFFFFFF, 0xC4B5FD, 0x5EE7FF], speed: 6, life: 0.45, up: 2.4, grav: -3 });
    audio.sfx('bubble');
  }

  popBalloon(k, attacker) {
    if (k.eliminated) return;
    k.balloons = Math.max(0, k.balloons - 1);
    k.invuln = 1.5; k.spinTime = 1.05; k.speed *= 0.35; k.boostTime = 0;
    k.drift.active = false; k.drift.level = 0; k.drift.charge = 0;
    const pos = new THREE.Vector3(k.x, 3.4, k.z);
    this.sparks.burst(pos, { count: 20, colors: [k.character.body, k.character.accent, 0xFFFFFF, 0xFFD23F], speed: 8, life: 0.55, up: 3, grav: -6 });
    audio.sfx('pop');
    if (attacker && attacker.isPlayer && attacker !== k) {
      attacker.stats.hits++;
      this.onToast(`击破 ${k.character.name} 的气球！对方还剩 ${k.balloons} 个`, 'hit');
      this.onFlash('#FFD23F', 0.25);
    } else if (attacker && attacker !== k) {
      attacker.stats.hits++;
      if (k.isPlayer) this.onToast(`${attacker.character.name} 击破了你的气球`, 'warn');
    }
    if (k.isPlayer) {
      this.shake = Math.max(this.shake, 0.75);
      this.onFlash('#FF3B5C', 0.4);
      this.onToast(k.balloons > 0 ? `气球被击破！还剩 ${k.balloons} 个` : '气球全部被击破！', 'hit');
      audio.sfx('balloonOut');
    }
    if (k.balloons <= 0) {
      // eliminated!
      k.eliminated = true;
      k.eliminatedAt = this.matchTime;
      k.spinTime = 0;
      this.elimOrder.push(k);
      this.confetti.burst(pos, { count: 26, colors: [k.character.body, k.character.accent, 0xFFD23F, 0xFFFFFF], speed: 8, life: 1.0, up: 5, grav: -5 });
      if (!k.isPlayer) this.onToast(`${k.character.name} 出局！场上还剩 ${this.aliveKarts().length} 人`, 'info');
    }
  }

  endBattle(reason) {
    if (this.state !== 'racing') return;
    this.state = 'finishing';
    this.finishTimer = 0;
    this.finishReason = reason;
    if (reason === 'win') {
      audio.sfx('finish');
      this.onCountdown('WIN');
      const p = this.player;
      const cols = [0xFF5C93, 0xFFD23F, 0x28D7E5, 0x7B5CFF, 0x3CD98B, 0xFFFFFF, 0xFF8A3D];
      for (let i = 0; i < 130; i++) {
        const a = Math.random() * TAU, sp = 2 + Math.random() * 8;
        this.confetti.spawn(p.x + Math.cos(a) * Math.random() * 7, 5 + Math.random() * 5, p.z + Math.sin(a) * Math.random() * 7, {
          vx: Math.cos(a) * sp * 0.7, vy: 2 + Math.random() * 7, vz: Math.sin(a) * sp * 0.7, color: cols[i % cols.length], life: 2.0 + Math.random(), grav: -5.2, drag: 0.9,
        });
      }
      this.onToast('最后的赢家！气球大乱斗冠军！', 'final');
    } else if (reason === 'lose') {
      audio.sfx('balloonOut');
      this.finishCameraYaw = this.player.yaw;
    } else {
      audio.sfx('finish');
    }
  }

  finalize() {
    if (this._finalized) return;
    this._finalized = true;
    this.state = 'finished';
    audio.stopEngine();
    const karts = [...this.karts];
    // ranking: alive first sorted by balloons desc (player wins ties), then eliminated by time desc
    const alive = karts.filter(k => !k.eliminated).sort((a, b) => b.balloons - a.balloons || (b.isPlayer ? 1 : 0) - (a.isPlayer ? 1 : 0));
    const dead = karts.filter(k => k.eliminated).sort((a, b) => (b.eliminatedAt ?? 0) - (a.eliminatedAt ?? 0));
    const order = [...alive, ...dead];
    const entries = order.map((k, i) => ({
      place: i + 1, character: k.character, isPlayer: k.isPlayer, balloons: k.balloons,
      hits: k.stats.hits, eliminated: k.eliminated, bestLap: null, time: k.eliminated ? k.eliminatedAt : this.matchTime,
      gap: 0, points: 0,
    }));
    const pEntry = entries.find(e => e.isPlayer);
    const result = {
      mode: 'battle', themeId: this.themeId, characterId: this.player.character.id,
      place: pEntry.place, entries, player: pEntry,
      totalTime: this.matchTime, bestLap: null, lapTimes: [], topSpeed: Math.round(this.player.stats.topSpeed * 3.4),
      stats: { ...this.player.stats, hitsTaken: this.maxBalloons - this.player.balloons, balloonsLeft: this.player.balloons },
      medals: null, finishReason: this.finishReason, aliveCount: alive.length,
      laps: 0, difficulty: this.difficulty.id,
    };
    this.onFinish(result);
  }

  updateAimRing(time) {
    const p = this.player;
    if (!p) return;
    let target = null;
    if (p.item === 'bubble' && !p.eliminated && this.state === 'racing') {
      const enemies = this.aliveKarts().filter(o => o !== p);
      if (enemies.length) {
        enemies.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
        target = enemies[0];
      }
    }
    this.aimTarget = target;
    this.aimRing.visible = !!target;
    if (target) {
      this.aimRing.position.set(target.x, 4.4 + Math.sin(time * 5) * 0.15, target.z);
      this.aimRing.rotation.z = time * 1.5;
      const s = 1 + Math.sin(time * 6) * 0.08;
      this.aimRing.scale.setScalar(s);
    }
  }

  updateVisuals(dt, time) {
    for (const k of this.karts) {
      const rig = k.rig;
      if (k.eliminated) {
        // sink & spin out of the arena
        k.elimY = damp(k.elimY, -9, 1.7, dt);
        rig.root.position.set(k.x, k.elimY, k.z);
        rig.root.rotation.y += dt * 1.4;
        rig.tilt.rotation.z += dt * 1.1;
        if (k.elimY < -8) rig.root.visible = false;
        if (rig.blob) rig.blob.visible = false;
        continue;
      }
      rig.root.position.set(k.x, 0, k.z);
      rig.root.rotation.y = k.yaw;
      const speedRatio = clamp(Math.abs(k.speed) / (k.perf.topSpeed * 0.72), 0, 1.25);
      k.steerVis = damp(k.steerVis, k.steerTarget || 0, 10, dt);
      let spinYaw = 0, spinRoll = 0;
      if (k.spinTime > 0) { const t = 1 - k.spinTime / 1.05; spinYaw = t * TAU * 1.5; spinRoll = Math.sin(t * TAU * 2) * 0.18; }
      rig.spinGroup.rotation.y = spinYaw + (k.drift.active ? -k.drift.dir * 0.34 : 0);
      const lean = k.drift.active ? 0.15 * k.drift.dir : -k.steerVis * 0.085 * speedRatio;
      rig.tilt.rotation.z = damp(rig.tilt.rotation.z, lean + spinRoll, 10, dt);
      rig.tilt.rotation.x = damp(rig.tilt.rotation.x, -k.accelVis * 0.045, 8, dt);
      rig.tilt.position.y = (k.hop > 0 ? Math.sin(k.hop * Math.PI) * 0.24 : 0) + (Math.abs(k.speed) < 1 && this.state !== 'racing' ? Math.sin(time * 18 + 1) * 0.012 : 0);
      k.wheelSpin += (k.speed * dt) / 0.45;
      for (const w of rig.wheels) { w.spin.rotation.x = k.wheelSpin; if (w.front) w.pivot.rotation.y = -k.steerVis * 0.42 - (k.drift.active ? k.drift.dir * 0.22 : 0); }
      rig.head.rotation.y = k.steerVis * 0.22 + (k.spinTime > 0 ? Math.sin(time * 24) * 0.3 : 0);
      const flutter = 0.72 + speedRatio * 0.65 + (k.boostTime > 0 ? 0.25 : 0);
      rig.scarfTails.forEach((tail, i) => { tail.rotation.x = flutter + Math.sin(time * 13 + i * 1.8) * 0.14 * (0.5 + speedRatio); });
      // balloons
      rig.balloons.forEach((b, i) => {
        b.visible = i < k.balloons;
        b.position.y += Math.sin(time * 3 + i * 1.6 + k.x) * 0.003;
        b.rotation.z = Math.sin(time * 2.4 + i * 1.1) * 0.12;
      });
      // flames
      const boosting = k.boostTime > 0;
      rig.flames.visible = boosting;
      if (boosting) {
        rig.flames.children.forEach((g) => { g.scale.set(1, 1, (0.8 + Math.sin(time * 36 + g.userData.phase) * 0.2) * (0.85 + Math.random() * 0.3)); g.children[0].material.color.setHex(k.boostColor || 0xFFB347); });
      }
      // invulnerability blink
      if (k.invuln > 0 && k.spinTime <= 0) rig.model.visible = Math.sin(time * 28 + k.x) > -0.35;
      else rig.model.visible = true;
      rig.shield.visible = false;
      rig.blob.visible = true;
    }
  }

  updateCamera(dt, time) {
    const k = this.player;
    const cam = this.camera;
    const speedRatio = clamp(Math.abs(k.speed) / (k.perf.topSpeed * 0.72), 0, 1.3);
    this.shake = Math.max(0, this.shake - dt * 1.9);
    this.shakeTime += dt;
    const shakeAmp = this.settings.shake === false ? 0 : this.shake * 0.45 + (k.boostTime > 0 ? 0.035 : 0);
    if (this.state === 'intro' || this.state === 'countdown') {
      this.camYaw = dampAngle(this.camYaw, k.yaw, 5, dt);
      const cy = this.camYaw;
      const fwd = new THREE.Vector3(Math.sin(cy), 0, Math.cos(cy));
      const chasePos = new THREE.Vector3(k.x, 0, k.z).addScaledVector(fwd, -9.4).add(new THREE.Vector3(0, 4.6, 0));
      const chaseLook = new THREE.Vector3(k.x, 1.6, k.z).addScaledVector(fwd, 6.0);
      const introT = this.state === 'intro' ? smoothstep(0, 1, this.stateTime / this.introDuration) : 1;
      const pf = new THREE.Vector3(Math.sin(k.yaw), 0, Math.cos(k.yaw));
      const pr = new THREE.Vector3(-pf.z, 0, pf.x);
      const heroPos = new THREE.Vector3(k.x, 0, k.z).addScaledVector(pf, 13).addScaledVector(pr, 8).add(new THREE.Vector3(0, 6.2, 0));
      const heroLook = new THREE.Vector3(k.x, 1.9, k.z);
      let fromPos, fromLook;
      if (this.state === 'intro') {
        fromPos = heroPos.clone().lerp(chasePos, introT * 0.3);
        fromLook = heroLook.clone().lerp(chaseLook, introT * 0.3);
      } else {
        const orbit = clamp(this.stateTime / 0.95, 0, 1);
        fromPos = new THREE.Vector3(k.x, 0, k.z).addScaledVector(pf, lerp(7, -9.4, orbit)).addScaledVector(pr, lerp(9, 0, orbit)).add(new THREE.Vector3(0, lerp(5.4, 4.6, orbit), 0));
        fromLook = new THREE.Vector3(k.x, 1.6, k.z).addScaledVector(pf, lerp(2, 6, orbit));
      }
      this.camPos.lerp(fromPos, 1 - Math.exp(-6 * dt));
      this.camTarget.lerp(fromLook, 1 - Math.exp(-7 * dt));
      if (this.state === 'intro' && this.stateTime < 0.05) { this.camPos.copy(fromPos); this.camTarget.copy(fromLook); }
    } else if (this.state === 'finishing') {
      const ang = (this.finishCameraYaw || k.yaw) + 0.7 + this.finishTimer * 0.6;
      const orbitPos = new THREE.Vector3(k.x + Math.sin(ang) * 9.2, 4.6, k.z + Math.cos(ang) * 9.2);
      const orbitLook = new THREE.Vector3(k.x, 1.8, k.z);
      this.camPos.lerp(orbitPos, 1 - Math.exp(-4 * dt));
      this.camTarget.lerp(orbitLook, 1 - Math.exp(-6 * dt));
    } else if (this.state === 'racing') {
      // keep the camera inside the arena wall
      const maxCamR = this.arena.radius - 1.2;
      const cr = Math.hypot(this.camPos.x, this.camPos.z);
      if (cr > maxCamR) { this.camPos.x *= maxCamR / cr; this.camPos.z *= maxCamR / cr; this.camPos.y += 0.6; }
      this.camYaw = dampAngle(this.camYaw, k.yaw, k.drift.active ? 3.4 : 5.8, dt);
      const fwd = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
      const dist = 9.0 + speedRatio * 1.6 + (k.boostTime > 0 ? 0.8 : 0);
      const desired = new THREE.Vector3(k.x, 0, k.z).addScaledVector(fwd, -dist).add(new THREE.Vector3(0, 4.5 + speedRatio * 0.55, 0));
      const look = new THREE.Vector3(k.x, 1.55, k.z).addScaledVector(fwd, 6.0 + speedRatio * 2.0);
      this.camPos.x = damp(this.camPos.x, desired.x, 7.5, dt); this.camPos.y = damp(this.camPos.y, desired.y, 6, dt); this.camPos.z = damp(this.camPos.z, desired.z, 7.5, dt);
      this.camTarget.x = damp(this.camTarget.x, look.x, 9, dt); this.camTarget.y = damp(this.camTarget.y, look.y, 8, dt); this.camTarget.z = damp(this.camTarget.z, look.z, 9, dt);
    } else {
      return;
    }
    cam.position.copy(this.camPos);
    if (shakeAmp > 0.002) {
      cam.position.x += Math.sin(this.shakeTime * 61) * shakeAmp;
      cam.position.y += Math.cos(this.shakeTime * 53) * shakeAmp * 0.8;
      cam.position.z += Math.sin(this.shakeTime * 47 + 1.3) * shakeAmp;
    }
    cam.lookAt(this.camTarget);
    const targetFov = 66 + clamp(speedRatio, 0, 1.2) * 6 + (k.boostTime > 0 ? 6.5 : 0);
    this.camFov = damp(this.camFov, targetFov, 4.5, dt);
    if (Math.abs(this.camFov - cam.fov) > 0.01) { cam.fov = this.camFov; cam.updateProjectionMatrix(); }
  }

  updateEngineSound() {
    const k = this.player;
    if (!k) return;
    const active = this.state !== 'finished';
    const ratio = clamp(Math.abs(k.speed) / (k.perf.topSpeed * 0.72), 0, 1.25);
    let rev = ratio;
    if (this.state === 'countdown' || this.state === 'intro') {
      const holding = this.playerInput.accel || this.settings.autoAccel;
      rev = holding ? 0.32 + 0.14 * Math.sin(this.time * 18) : 0.06;
    }
    audio.setEngine(active && !k.eliminated, rev, k.drift.active ? 0.8 : 0, 0, k.boostTime > 0 ? 1 : 0);
  }
}

function pointSegDist(px, pz, ax, az, bx, bz) {
  const abx = bx - ax, abz = bz - az;
  const t = clamp(((px - ax) * abx + (pz - az) * abz) / (abx * abx + abz * abz || 1), 0, 1);
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}