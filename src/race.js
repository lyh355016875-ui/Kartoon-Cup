import * as THREE from 'three';
import {
  CHARACTERS, PELICAN_RIDER, THEMES, DIFFICULTIES, GP_POINTS, TRACK_DEFS, TRACK_SIZES, medalsFor,
  racePerformance, MAX_SPEED, rollItem, clamp, lerp, damp, dampAngle, angleDiff, mod, TAU, mulberry32, smoothstep,
} from './data.js';
import {
  buildKart, buildPelicanBike, buildRocket, buildBanana, glowTexture, dotTexture, buildBalloon,
} from './models.js';
import { Track, Arena } from './track.js';
import { WorldDressing, attachSky } from './scenery.js';
import { audio } from './audio.js';

const KART_COLORS = CHARACTERS.map(c => c.ui);

// ---------------------------------------------------------------------------
//  GPU-light particle pool (Points)
// ---------------------------------------------------------------------------
export class Particles {
  constructor(scene, { count = 400, size = 0.38, additive = true } = {}) {
    this.count = count;
    this.cursor = 0;
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.data = [];
    for (let i = 0; i < count; i++) {
      this.pos[i * 3 + 1] = -9999;
      this.data.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, grav: 0, drag: 0 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      map: dotTexture(), size, vertexColors: true, transparent: true, opacity: 0.95,
      depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this._c = new THREE.Color();
  }
  spawn(x, y, z, opts = {}) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    const d = this.data[i];
    d.life = d.max = opts.life ?? 0.6;
    d.vx = opts.vx ?? 0; d.vy = opts.vy ?? 0; d.vz = opts.vz ?? 0;
    d.grav = opts.grav ?? 0; d.drag = opts.drag ?? 0;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this._c.set(opts.color ?? 0xffffff);
    this.col[i * 3] = this._c.r; this.col[i * 3 + 1] = this._c.g; this.col[i * 3 + 2] = this._c.b;
  }
  burst(pos, opts = {}) {
    const n = opts.count ?? 10;
    const colors = opts.colors || [0xffffff];
    const speed = opts.speed ?? 6;
    const up = opts.up ?? 2;
    const life = opts.life ?? 0.6;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * TAU, el = Math.random() * 0.9 + 0.1;
      const sp = speed * (0.35 + Math.random() * 0.8);
      this.spawn(pos.x + (Math.random() - 0.5) * (opts.spread ?? 0.6), pos.y + (Math.random() - 0.5) * 0.5, pos.z + (Math.random() - 0.5) * (opts.spread ?? 0.6), {
        vx: Math.cos(a) * sp, vy: up * (0.4 + Math.random()) + Math.sin(el) * sp * 0.4, vz: Math.sin(a) * sp,
        color: colors[Math.floor(Math.random() * colors.length)], life: life * (0.6 + Math.random() * 0.7),
        grav: opts.grav ?? -9, drag: opts.drag ?? 1.2,
      });
    }
  }
  update(dt) {
    const arr = this.pos;
    for (let i = 0; i < this.count; i++) {
      const d = this.data[i];
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) { arr[i * 3 + 1] = -9999; continue; }
      d.vy += d.grav * dt;
      if (d.drag) { const f = Math.max(0, 1 - d.drag * dt); d.vx *= f; d.vz *= f; }
      arr[i * 3] += d.vx * dt; arr[i * 3 + 1] += d.vy * dt; arr[i * 3 + 2] += d.vz * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
  clear() { for (let i = 0; i < this.count; i++) { this.data[i].life = 0; this.pos[i * 3 + 1] = -9999; } }
}

// ---------------------------------------------------------------------------
//  RACE GAME — quick / grand prix / time trial
// ---------------------------------------------------------------------------
export class RaceGame {
  constructor(opts) {
    this.opts = opts;
    this.mode = opts.mode || 'quick';
    this.themeId = opts.themeId || 'candy';
    this.theme = THEMES[this.themeId];
    this.difficulty = DIFFICULTIES[opts.difficulty || 'normal'];
    this.laps = opts.laps || 3;
    this.isTT = this.mode === 'time';
    this.isGP = this.mode === 'gp';
    this.isPelican = this.mode === 'pelican';
    this.noItems = this.isTT || this.isPelican;
    this.trackSize = TRACK_SIZES[opts.trackSize] || TRACK_SIZES.std;
    this.settings = opts.settings || {};
    this.dayNightOn = this.settings.dayNight !== false; // dynamic afternoon → starry night cycle (settings toggle)
    this.dayCycle = 60;          // seconds from afternoon to starry night; scaled by track length below
    this.nightT = 0;
    this.dayEnv = null;
    this.onCountdown = opts.onCountdown || (() => {});
    this.onToast = opts.onToast || (() => {});
    this.onLap = opts.onLap || (() => {});
    this.onFinish = opts.onFinish || (() => {});
    this.onFlash = opts.onFlash || (() => {});
    this.rng = mulberry32(opts.seed || 20261218);

    // ---- Scene & world ----------------------------------------------------
    this.scene = new THREE.Scene();
    const th = this.theme;
    this.scene.fog = new THREE.Fog(th.fog.color, th.fog.near, th.fog.far);
    this.scene.background = new THREE.Color(th.sky.mid);
    this.track = new Track(this.themeId, TRACK_DEFS[this.themeId], { sizeMul: this.trackSize.mul, sizeId: this.trackSize.id });
    this.dayCycle = 52 * (this.track.length / 1200);
    this.track.buildInto(this.scene);
    this.world = new WorldDressing(this.scene, this.themeId, this.track, { quality: opts.quality || 'auto' });
    attachSky(this.world, this.scene);

    this.camera = new THREE.PerspectiveCamera(64, 1, 0.1, 800 + 1400 * this.trackSize.mul);
    this.camPos = new THREE.Vector3();
    this.camTarget = new THREE.Vector3();
    this.camYaw = 0;
    this.camFov = 64;
    this.shake = 0;
    this.shakeTime = 0;

    // ---- Particles --------------------------------------------------------
    this.sparks = new Particles(this.scene, { count: 560, size: 0.42, additive: true });
    this.confetti = new Particles(this.scene, { count: 300, size: 0.55, additive: false });

    // ---- Karts ------------------------------------------------------------
    this.karts = [];
    this.projectiles = [];
    this.bananas = [];
    this.time = 0;
    this.raceTime = 0;
    this.state = 'intro';
    this.stateTime = 0;
    this.introDuration = 0.95;
    this.countdown = 3.0;
    this.lastCount = 4;
    this.finishTimer = 0;
    this.finishOrder = [];
    this.lastRankToast = 0;
    this.wrongTime = 0;
    this.playerInput = { accel: false, brake: false, steer: 0, drift: false, useItem: false };
    this.buildKarts();

    if (this.noItems) {
      for (const b of this.track.itemBoxes) {
        b.active = false; b.respawnAt = Infinity; b.pop = 0;
        b.mesh.visible = false; b.mesh.scale.setScalar(0);
      }
    }
    if (this.dayNightOn) this.dayEnv = this.world.setDayNight(0);
    this.ranking = [...this.karts];
    this.camYaw = this.player ? this.player.yaw : 0;
    // initial camera position (front-side hero shot of grid)
    const p = this.player;
    const pv = new THREE.Vector3(p.x, p.y, p.z);
    this.camPos.copy(pv).add(new THREE.Vector3(-Math.cos(p.yaw) * 9, 6.4, Math.sin(p.yaw) * 9)).addScaledVector(new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)), 17);
    this.camTarget.copy(pv).add(new THREE.Vector3(0, 2, 0)).addScaledVector(new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)), 3);
  }

  // -------------------------------------------------------------------------
  spawnKart(character, isPlayer, s, lat, slot) {
    const perf = racePerformance(character);
    const rig = this.isPelican ? buildPelicanBike(character) : buildKart(character);
    this.scene.add(rig.root);
    const idxF = this.track.idxFromS(s);
    const pos = this.track.samplePosS(s, lat, 0);
    const i = Math.floor(idxF) % this.track.N;
    const k = {
      id: (isPlayer ? 'p' : 'ai') + slot,
      character, perf, rig, isPlayer,
      x: pos.x, z: pos.z, y: pos.y, yaw: this.track.yaw[i],
      speed: 0, vertical: 0, vy: 0, airborne: false, jumpCooldown: 0,
      steerVis: 0, steerTarget: 0, accelVis: 0, wheelSpin: 0, hop: 0, landImpact: 0, wallImpact: 0,
      drift: { active: false, dir: 0, charge: 0, level: 0, time: 0 },
      driftCooldown: 0, lastDriftLevel: 0,
      boostTime: 0, boostMax: 1, boostColor: 0xFFB347,
      shieldTime: 0, spinTime: 0, spinAngle: 0, hitCooldown: 0, padCooldown: 0,
      item: null, roulette: 0, rouletteResult: null, rouletteTime: 0,
      idx: idxF, lastSample: i, lat, s, lapsDone: 0, lapStartTime: 0, lapTimes: [], bestLap: null,
      finished: false, finishTime: null, place: slot + 1, progress: s,
      offroad: false, lastOffroadSfx: 0,
      startWindow: false, earlyThrottle: false, perfectStart: false,
      stats: { driftCount: 0, hits: 0, hitsTaken: 0, topSpeed: 0, boostCount: 0, itemUses: 0, airTime: 0, shieldBlocks: 0 },
      ai: null, wrongTime: 0, stuckTime: 0, finishCelebrate: 0,
      ghost: false, autoPilot: false,
      lastSafe: { x: pos.x, z: pos.z, yaw: this.track.yaw[i], s },
    };
    if (!isPlayer && !this.isTT) {
      const idxAI = slot; // 0..4
      const diff = this.difficulty;
      const base = lerp(diff.aiSpeed[1], diff.aiSpeed[0], idxAI / 4) + (this.rng() - 0.5) * 0.012;
      k.ai = {
        laneBias: (this.rng() * 2 - 1) * 2.1,
        skillBase: base,
        speedFactor: base,
        // NOTE: autonomous drift was unstable/slow in testing, so AI karts rely on cornering grip + items + boost pads instead.
        driftAppetite: 0,
        drifting: false, driftHold: 0, driftCool: 0,
        itemTimer: 0,
        stuckTime: 0, wrongTime: 0,
      };
    }
    rig.root.position.set(k.x, k.y, k.z);
    rig.root.rotation.y = k.yaw;
    this.karts.push(k);
    return k;
  }

  buildKarts() {
    if (this.isPelican) {
      // easter-egg ride: six pelicans on bicycles, player starts at the back of the grid
      const flock = [
        { name: '鹈鹕·浪花', number: '01', ui: '#4FC3F7', ui2: '#1E88E5', body: 0xF2F7FF, body2: 0x8FC7FF, accent: 0x1E88E5, suit: 0x1E88E5, scarf: 0x4FC3F7, fur: 0xFFFFFF, fur2: 0xE3F2FD },
        { name: '鹈鹕·阿橙', number: '02', ui: '#FFA726', ui2: '#F4511E', body: 0xFFB74D, body2: 0xF4511E, accent: 0xF4511E, suit: 0xF4511E, scarf: 0xFFD54F, fur: 0xFFF3E0, fur2: 0xFFCC80 },
        { name: '鹈鹕·小桃', number: '03', ui: '#F06292', ui2: '#AD1457', body: 0xFFD3E0, body2: 0xF48FB1, accent: 0xEC407A, suit: 0xEC407A, scarf: 0xCE93D8, fur: 0xFFF0F5, fur2: 0xFFC1D6 },
        { name: '鹈鹕·薄荷', number: '04', ui: '#4DB6AC', ui2: '#00695C', body: 0xC8F5EA, body2: 0x80CBC4, accent: 0x26A69A, suit: 0x26A69A, scarf: 0xB2DFDB, fur: 0xF1FFFB, fur2: 0xB2DFDB },
        { name: '鹈鹕·紫云', number: '05', ui: '#9575CD', ui2: '#4527A0', body: 0xD1C4E9, body2: 0x9575CD, accent: 0x7E57C2, suit: 0x7E57C2, scarf: 0xB39DDB, fur: 0xF6F2FF, fur2: 0xD1C4E9 },
      ];
      this.player = null;
      for (let slot = 0; slot < 6; slot++) {
        const row = Math.floor(slot / 2), lane = slot % 2 === 0 ? -1 : 1;
        const s = 14 + row * 5.2 + (lane === 1 ? 1.15 : 0);
        const ch = slot === 5 ? PELICAN_RIDER : { ...PELICAN_RIDER, ...flock[slot] };
        const k = this.spawnKart(ch, slot === 5, s, lane * 3.05, slot);
        if (slot === 5) this.player = k;
      }
      return;
    }
    const playerChar = CHARACTERS.find(c => c.id === this.opts.characterId) || CHARACTERS[0];
    if (this.isTT) {
      this.player = this.spawnKart(playerChar, true, 14, 0, 0);
      return;
    }
    const others = CHARACTERS.filter(c => c.id !== playerChar.id);
    // stable pseudo-shuffle based on player's index
    const pi = CHARACTERS.findIndex(c => c.id === playerChar.id);
    const rotated = [...others.slice(pi % others.length), ...others.slice(0, pi % others.length)];
    // grid: 5 AI in front rows, player starts P6 for a comeback drive
    const grid = [...rotated.slice(0, 5), playerChar];
    this.player = null;
    for (let slot = 0; slot < 6; slot++) {
      const row = Math.floor(slot / 2), lane = slot % 2 === 0 ? -1 : 1;
      const s = 14 + row * 5.2 + (lane === 1 ? 1.15 : 0);
      const lat = lane * 3.05;
      const isPlayer = slot === 5;
      const k = this.spawnKart(grid[slot], isPlayer, s, lat, slot);
      if (isPlayer) this.player = k;
    }
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  usePlayerItem() {
    const k = this.player;
    if (!k || this.state !== 'racing' || k.finished) return;
    if (k.item && k.roulette <= 0 && k.spinTime <= 0) this.applyItem(k);
  }

  resetPlayer() {
    const k = this.player;
    if (!k || k.finished) return;
    const i = Math.round(k.idx) % this.track.N;
    const p = this.track.samplePosS(k.idx * this.track.segLen, 0, 0);
    k.x = p.x; k.z = p.z; k.yaw = this.track.yaw[i];
    k.speed = 7; k.vertical = 0; k.vy = 0; k.airborne = false; k.spinTime = 0; k.drift.active = false;
    k.lat = 0; k.wrongTime = 0; k.idx = mod(k.idx, this.track.N); k.lastSample = i;
    this.camYaw = k.yaw;
    this.shake = Math.max(this.shake, 0.3);
  }

  // =========================================================================
  //  UPDATE
  // =========================================================================
  update(dt, time) {
    dt = Math.min(dt, 0.05);
    this.time = time;
    this.stateTime += dt;

    if (this.state === 'intro') {
      if (this.stateTime >= this.introDuration) {
        this.state = 'countdown';
        this.stateTime = 0;
        this.countdown = 3.0;
        this.lastCount = 4;
        this.track.setStartLights('red');
      }
      this.updateIdleVisuals(dt, time);
    } else if (this.state === 'countdown') {
      this.updateCountdown(dt, time);
    } else if (this.state === 'racing' || this.state === 'finishing') {
      this.raceTime += dt;
      this.updateRace(dt, time);
      if (this.state === 'finishing') {
        this.finishTimer += dt;
        if (this.finishTimer >= 2.3) this.finalize();
      }
    }
    // dynamic day-night cycle: afternoon → sunset → starry night (all race tracks; can be disabled in settings)
    if (this.dayNightOn) {
      const running = this.state === 'racing' || this.state === 'finishing' || this.state === 'finished';
      const target = running ? clamp(this.raceTime / this.dayCycle, 0, 1) : 0;
      this.nightT = target;
      this.dayEnv = this.world.setDayNight(target);
    } else {
      this.nightT = 0;
      this.dayEnv = null;
    }
    // world & particles & visuals
    this.track.update(dt, time);
    this.world.update(dt, time, this.player ? this.player.rig.root.position : null, this.camera);
    this.sparks.update(dt);
    this.confetti.update(dt);
    this.updateCamera(dt, time);
    this.updateVisuals(dt, time);
    this.updateEngineSound();
  }

  updateCountdown(dt, time) {
    this.countdown -= dt;
    const n = Math.ceil(this.countdown - 1e-5);
    if (n !== this.lastCount && n >= 1 && n <= 3) {
      this.lastCount = n;
      this.onCountdown(n);
      audio.sfx('countdown');
    }
    // perfect-start window detection for player
    const k = this.player;
    const accel = this.playerInput.accel && !this.playerInput.brake;
    if (this.settings.autoAccel) {
      if (this.countdown <= 0.4 && this.countdown > 0) k.startWindow = true;
    } else {
      if (this.countdown > 0.5 && accel) k.earlyThrottle = true;
      if (this.countdown <= 0.36 && this.countdown > 0 && accel && !k.earlyThrottle) k.startWindow = true;
    }
    this.updateIdleVisuals(dt, time);
    if (this.countdown <= 0) {
      this.countdown = 0;
      this.startRace();
    }
  }

  startRace() {
    this.state = 'racing';
    this.stateTime = 0;
    this.raceTime = 0;
    this.track.setStartLights('go');
    this.onCountdown('GO');
    audio.sfx('go');
    if (this.isPelican) { audio.sfx('bell'); setTimeout(() => audio.sfx('honk'), 180); }
    for (const k of this.karts) {
      k.lapStartTime = 0;
      if (k.isPlayer) {
        if (k.startWindow && (this.playerInput.accel || this.settings.autoAccel)) {
          k.perfectStart = true;
          k.boostTime = 1.15; k.boostMax = 1.15; k.speed = 22;
          this.onToast('完美起步！火箭加速', 'boost');
          this.onFlash('#FFD23F', 0.35);
        }
      } else if (k.ai && this.rng() < this.difficulty.aiPerfect) {
        k.boostTime = 0.9; k.boostMax = 0.9; k.speed = 17;
      }
    }
    setTimeout(() => { if (this.state === 'racing' && this.track) this.track.setStartLights('off'); }, 1600);
  }

  updateIdleVisuals(dt, time) {
    // idle engine rev & tiny bounce while waiting on the grid
    for (const k of this.karts) {
      k.wheelSpin += dt * 0.4;
      k.hop = Math.max(0, k.hop - dt * 3);
    }
  }

  updateRace(dt, time) {
    const W = this.track.width;
    // ---- Inputs & physics ------------------------------------------------
    for (const k of this.karts) {
      let input;
      if (k.isPlayer && !k.finished) {
        const pi = this.playerInput;
        let accel = pi.accel && !pi.brake;
        let brake = pi.brake;
        if (this.settings.autoAccel && !pi.brake) accel = true;
        // if autoAccel off and no keys, coast
        input = { throttle: brake ? -1 : (accel ? 1 : 0), steer: clamp(pi.steer, -1, 1), drift: !!pi.drift };
        if (k.roulette > 0) this.updateRoulette(k, dt);
      } else if (k.isPlayer && k.finished) {
        input = this.computeCruiseInput(k);
      } else if (k.ai) {
        if (k.finished) input = this.computeCruiseInput(k);
        else input = this.computeAIInput(k, dt);
        if (k.roulette > 0) this.updateRoulette(k, dt);
        if (k.item && k.roulette <= 0 && k.spinTime <= 0 && !k.finished) this.updateAIItem(k, dt);
      } else {
        input = { throttle: 0, steer: 0, drift: false };
      }
      this.updateKart(k, input, dt, time, W);
    }

    // ---- Kart-to-kart collisions ----------------------------------------
    this.resolveKartCollisions(dt);

    // ---- Pickups: item boxes, boost pads handled inside updateKart -------
    if (!this.noItems) this.updateItemBoxes(dt);

    // ---- Projectiles / bananas ------------------------------------------
    this.updateProjectiles(dt, time);

    // ---- Ranking ---------------------------------------------------------
    this.computeRanking();
    if (this.state === 'racing' && !this.player.finished) {
      // gentle position toasts
      if (this.player.place !== this.player._lastPlace) {
        const prev = this.player._lastPlace;
        if (prev && this.player.place < prev && time - this.lastRankToast > 1.4) {
          this.onToast(`超越！升至第 ${this.player.place} 名`, 'rank');
          this.lastRankToast = time;
        }
        this.player._lastPlace = this.player.place;
      }
    }

    // ---- Wrong way warning -------------------------------------------------
    const p = this.player;
    const ti = Math.round(p.idx) % this.track.N;
    const fwdDot = Math.sin(p.yaw) * this.track.T[ti].x + Math.cos(p.yaw) * this.track.T[ti].z;
    if (fwdDot < -0.25 && p.speed > 4) this.wrongTime += dt; else this.wrongTime = Math.max(0, this.wrongTime - dt * 2);
    p.wrongTime = this.wrongTime;

    // ---- Start lights off --------------------------------------------------
    if (this.raceTime > 1.8 && this.track._lightsOn !== false) {
      this.track.setStartLights('off'); this.track._lightsOn = false;
    }
  }

  updateRoulette(k, dt) {
    k.roulette -= dt;
    k.rouletteTime += dt;
    if (k.isPlayer && k.roulette > 0) {
      const step = Math.floor(k.rouletteTime * 12) % 4;
      audio.sfx('roulette', step);
    }
    if (k.roulette <= 0) {
      k.roulette = 0;
      k.item = k.rouletteResult || 'turbo';
      if (k.ai) k.ai.itemTimer = lerp(this.difficulty.aiItemDelay[0], this.difficulty.aiItemDelay[1], this.rng());
      if (k.isPlayer) audio.sfx('itemGet');
    }
  }

  updateItemBoxes(dt) {
    const N = this.track.N;
    for (const b of this.track.itemBoxes) {
      if (!b.active) continue;
      for (const k of this.karts) {
        if (k.finished || k.roulette > 0 || k.item) continue;
        const dx = k.x - b.base.x, dz = k.z - b.base.z;
        if (dx * dx + dz * dz < 2.35 * 2.35) {
          b.active = false;
          b.pop = 1;
          b.respawnAt = this.time + 4.0;
          k.roulette = 0.85;
          k.rouletteTime = 0;
          k.rouletteResult = rollItem(k.place, this.karts.length, this.rng);
          if (k.isPlayer) {
            audio.sfx('box');
            this.sparks.burst(new THREE.Vector3(b.base.x, b.base.y, b.base.z), { count: 14, colors: [0xFFD23F, 0xFF6BB5, 0x5EE7FF, 0xFFFFFF], speed: 7, life: 0.6, up: 2.5 });
          }
          break;
        }
      }
    }
  }

  updateAIItem(k, dt) {
    k.ai.itemTimer -= dt;
    if (k.ai.itemTimer > 0) return;
    // decide whether now is a good time
    const i = Math.round(k.idx) % this.track.N;
    let tight = 0;
    for (let j = 0; j < 26; j += 4) tight = Math.max(tight, Math.abs(this.track.curvature[(i + j) % this.track.N]));
    let use = false;
    if (k.item === 'shield') use = true;
    else if (k.item === 'banana') use = true;
    else if (k.item === 'turbo') use = tight < 0.02;
    else if (k.item === 'rocket') {
      const ahead = this.ranking.filter(o => o !== k && (o.progress > k.progress) && o.progress - k.progress < 120);
      use = ahead.length > 0 || k.ai.itemTimer < -2.5;
    }
    if (use) { this.applyItem(k); }
    else k.ai.itemTimer = 0.35;
  }

  applyItem(k) {
    if (!k.item) return;
    const item = k.item;
    k.item = null;
    k.stats.itemUses++;
    const fwd = new THREE.Vector3(Math.sin(k.yaw), 0, Math.cos(k.yaw));
    const basePos = new THREE.Vector3(k.x, k.y + 1.2, k.z);
    if (item === 'turbo') {
      k.boostTime = Math.max(k.boostTime, 2.25); k.boostMax = 2.25; k.boostColor = 0xFF8A3D;
      k.speed += 8.5; k.stats.boostCount++;
      if (k.isPlayer) { audio.sfx('turbo'); this.onToast('涡轮加速！', 'boost'); this.onFlash('#FF9A3C', 0.3); this.shake = Math.max(this.shake, 0.32); }
      this.sparks.burst(basePos.clone().addScaledVector(fwd, -2), { count: 12, colors: [0xFFB347, 0xFFE066, 0xFFFFFF], speed: 6, life: 0.5, up: 1 });
    } else if (item === 'shield') {
      k.shieldTime = 8.0;
      if (k.isPlayer || (this.player && Math.hypot(k.x - this.player.x, k.z - this.player.z) < 26)) audio.sfx('shield');
      if (k.isPlayer) this.onToast('泡泡护盾展开', 'shield');
      this.sparks.burst(basePos, { count: 16, colors: [0x5EE7FF, 0xA7F3FF, 0xFFFFFF], speed: 5, life: 0.7, up: 1.5 });
    } else if (item === 'banana') {
      const p = new THREE.Vector3(k.x, k.y, k.z).addScaledVector(fwd, -3.3);
      const mesh = buildBanana();
      mesh.position.copy(p); mesh.rotation.y = k.yaw + 0.5;
      this.scene.add(mesh);
      this.bananas.push({ mesh, x: p.x, y: p.y, z: p.z, owner: k, life: 28, age: 0 });
      if (k.isPlayer) audio.sfx('banana');
    } else if (item === 'rocket') {
      // target = kart directly ahead in ranking, wrap if leader
      const sorted = this.ranking;
      let idx = sorted.indexOf(k);
      let target = sorted[(idx - 1 + sorted.length) % sorted.length];
      if (!target || target === k) target = sorted.find(o => o !== k);
      const mesh = buildRocket(k.isPlayer ? 0xFF4D6D : 0xFF8A3D);
      const pos = new THREE.Vector3(k.x, k.y + 1.25, k.z).addScaledVector(fwd, 3.4);
      mesh.position.copy(pos);
      const tpos = new THREE.Vector3(target.x, target.y + 1.2, target.z);
      const dir = tpos.sub(pos).normalize();
      mesh.lookAt(pos.clone().add(dir));
      this.scene.add(mesh);
      this.projectiles.push({ mesh, pos, dir, speed: 108, owner: k, target, life: 7.5, age: 0, kind: 'rocket' });
      audio.sfx('rocket');
      if (k.isPlayer) { this.onToast(`追踪导弹！锁定 ${target.character.name}`, 'rocket'); this.onFlash('#FF6B7A', 0.22); }
    }
  }

  updateProjectiles(dt, time) {
    // ---- homing rockets ---------------------------------------------------
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.age += dt; pr.life -= dt;
      const target = pr.target;
      if (target) {
        const tp = new THREE.Vector3(target.x, target.y + 1.25 + target.vertical, target.z);
        const desired = tp.clone().sub(pr.pos).normalize();
        // steer toward target
        const k = clamp(dt * (2.7 + pr.age * 0.5), 0, 1);
        pr.dir.lerp(desired, k).normalize();
      }
      pr.pos.addScaledVector(pr.dir, pr.speed * dt);
      pr.mesh.position.copy(pr.pos);
      pr.mesh.lookAt(pr.pos.clone().add(pr.dir));
      // trail sparks
      if (Math.random() < 0.7) this.sparks.spawn(pr.pos.x, pr.pos.y, pr.pos.z, { vx: -pr.dir.x * 3 + (Math.random() - 0.5), vy: 1.2 + Math.random(), vz: -pr.dir.z * 3 + (Math.random() - 0.5), color: Math.random() < 0.5 ? 0xFFB347 : 0xFF5C6C, life: 0.35, grav: -1, drag: 1.5 });
      let hit = false;
      for (const k of this.karts) {
        if (k === pr.owner && pr.age < 0.55) continue;
        if (k.finished) continue;
        const dx = k.x - pr.pos.x, dz = k.z - pr.pos.z;
        if (dx * dx + dz * dz < 2.45 * 2.45) {
          if (pr.target === k || pr.age > 0.9) {
            this.applyHit(k, pr.owner, 'rocket');
            this.sparks.burst(pr.pos.clone(), { count: 26, colors: [0xFF5C6C, 0xFFB347, 0xFFF3B0, 0xFFFFFF], speed: 10, life: 0.7, up: 3.5, grav: -8 });
            audio.sfx('explosion');
            if (pr.owner && pr.owner.isPlayer) this.shake = Math.max(this.shake, 0.35);
            hit = true; break;
          }
        }
      }
      if (hit || pr.life <= 0) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
    // ---- bananas ----------------------------------------------------------
    for (let i = this.bananas.length - 1; i >= 0; i--) {
      const b = this.bananas[i];
      b.age += dt; b.life -= dt;
      b.mesh.rotation.y += dt * 0.6;
      b.mesh.position.y = b.y + 0.06 + Math.sin(time * 3 + i) * 0.05;
      let remove = b.life <= 0;
      if (b.age > 0.55) {
        for (const k of this.karts) {
          if (k.finished || k.airborne || k.vertical > 0.8) continue;
          const dx = k.x - b.x, dz = k.z - b.z;
          if (dx * dx + dz * dz < 2.15 * 2.15) {
            if (k === b.owner && b.age < 1.6) continue;
            if (this.applyHit(k, b.owner, 'banana')) {
              this.sparks.burst(new THREE.Vector3(b.x, b.y + 0.6, b.z), { count: 12, colors: [0xFFD23F, 0xFFF3B0, 0xFFFFFF], speed: 6, life: 0.5, up: 2 });
              remove = true; break;
            } else if (k === b.owner) { /* shielded owner drove over own banana */ }
          }
        }
      }
      if (remove) { this.scene.remove(b.mesh); this.bananas.splice(i, 1); }
    }
  }

  applyHit(target, attacker, type) {
    if (!target || target.finished || target.spinTime > 0.2 || target.hitCooldown > 0) return false;
    if (target.shieldTime > 0) {
      target.shieldTime = 0;
      target.hitCooldown = 0.7;
      target.stats.shieldBlocks++;
      audio.sfx('shieldBreak');
      this.sparks.burst(new THREE.Vector3(target.x, target.y + 1.4, target.z), { count: 20, colors: [0x5EE7FF, 0xB8F6FF, 0xFFFFFF], speed: 7, life: 0.6, up: 2.5 });
      if (target.isPlayer) { this.onToast('护盾抵挡了攻击！', 'shield'); this.onFlash('#5EE7FF', 0.25); }
      else if (attacker && attacker.isPlayer) this.onToast(`${target.character.name} 的护盾挡住了！`, 'info');
      return false;
    }
    // spin out
    target.spinTime = 1.35;
    target.spinAngle = 0;
    target.speed *= 0.3;
    target.boostTime = 0;
    target.drift.active = false; target.drift.level = 0; target.drift.charge = 0;
    target.hitCooldown = 1.8;
    target.stats.hitsTaken++;
    if (target.spinTime > 0.1) target.spinAngle = 0;
    audio.sfx('hit');
    this.sparks.burst(new THREE.Vector3(target.x, target.y + 1.1, target.z), { count: 16, colors: [0xFFE066, 0xFFFFFF, 0xFF8FB8, 0x9FEFFF], speed: 7, life: 0.55, up: 2.5, grav: -5 });
    if (target.isPlayer) {
      this.shake = Math.max(this.shake, 0.85);
      this.onFlash('#FF3B5C', 0.42);
      this.onToast(attacker && attacker !== target ? `被 ${attacker.character.name} 击中了！` : '滑倒了！', 'hit');
    } else if (attacker && attacker.isPlayer) {
      attacker.stats.hits++;
      this.onToast(`命中 ${target.character.name}！`, 'hit');
      this.onFlash('#FFD23F', 0.22);
    }
    return true;
  }

  // -------------------------------------------------------------------------
  //  AI driving
  // -------------------------------------------------------------------------
  computeAIInput(k, dt) {
    const t = this.track, W = t.width, N = t.N;
    const ai = k.ai;
    ai.driftCool = Math.max(0, ai.driftCool - dt);
    const spd = Math.max(0, k.speed);
    const i = Math.round(k.idx) % N;
    // look ahead
    const lookDist = 13 + spd * 0.42;
    const lookS = k.s + lookDist;
    const li = Math.floor(t.idxFromS(lookS)) % N;
    // curve tightness ahead (next ~34 samples)
    let tight = 0, tightNear = 0;
    for (let j = 2; j <= 30; j += 3) {
      const c = Math.abs(t.curvature[(i + j) % N]);
      if (c > tight) tight = c;
      if (j <= 14 && c > tightNear) tightNear = c;
    }
    // lane target: racing line + driver bias; avoid crowds slightly
    let targetLat = t.raceLine[li] * 0.86 + ai.laneBias * 0.62;
    for (const o of this.karts) {
      if (o === k) continue;
      const ds = t.sDelta(o.s, k.s);
      if (ds > 0.5 && ds < 7.0 && Math.abs(o.lat - k.lat) < 2.2) {
        targetLat += (k.lat >= o.lat ? 1 : -1) * (2.5 - Math.abs(o.lat - k.lat)) * 0.9;
      }
    }
    targetLat = clamp(targetLat, -W + 1.9, W - 1.9);
    const target = t.samplePosS(lookS, targetLat);
    const dx = target.x - k.x, dz = target.z - k.z;
    const desiredYaw = Math.atan2(dx, dz);
    const diff = angleDiff(desiredYaw, k.yaw);
    let steer;
    // drift state machine
    if (!k.drift.active) {
      steer = clamp(-diff * 2.7, -1, 1);
      const wantsDrift = spd > 21 && Math.abs(steer) > 0.33 && tight > 0.013 && ai.driftAppetite > 0.22 && ai.driftCool <= 0 && k.driftCooldown <= 0 && t.curvature[(i + 8) % N] * steer < 0;
      if (wantsDrift) {
        ai.drifting = true; ai.driftHold = 0;
      }
    } else {
      // steer into the drift to tighten, out to widen
      const into = (-diff * k.drift.dir);
      steer = k.drift.dir * clamp(0.28 + into * 1.65, -0.85, 1);
      ai.driftHold += dt;
    }
    const driftHeld = ai.drifting;
    // release drift when corner is done
    if (ai.drifting) {
      const driftDirEnds = (Math.abs(diff) < 0.07 && tight < 0.011) || ai.driftHold > 2.9 || spd < 14 || (!k.drift.active && ai.driftHold > 0.25);
      if (driftDirEnds) { ai.drifting = false; ai.driftCool = 0.45; }
    }
    return this.aiThrottle(k, { steer, drift: driftHeld, tight, tightNear, spd, autoPilot: false });
  }

  computeCruiseInput(k) {
    const t = this.track, N = t.N;
    const lookS = k.s + 24;
    const li = Math.floor(t.idxFromS(lookS)) % N;
    const target = t.samplePosS(lookS, t.raceLine[li] * 0.8);
    const dx = target.x - k.x, dz = target.z - k.z;
    const diff = angleDiff(Math.atan2(dx, dz), k.yaw);
    const steer = clamp(-diff * 2.2, -1, 1);
    const throttle = k.speed > 46 ? 0.15 : 0.65;
    return { throttle, steer, drift: false };
  }

  aiThrottle(k, { steer, drift, tight, tightNear, spd, autoPilot }) {
    const t = this.track;
    const ai = k.ai;
    if (k.spinTime > 0) return { throttle: 0, steer, drift: false };
    const baseTop = k.perf.topSpeed * (autoPilot ? 0.93 : ai.speedFactor);
    let cornerFactor;
    if (drift || k.drift.active) cornerFactor = 1 - clamp((tight - 0.012) * 4.6, 0, 0.16);
    else cornerFactor = 1 - clamp((tight - 0.008) * 7.6, 0, 0.3);
    // slow slightly before very sharp bends
    let targetSpeed = baseTop * cornerFactor;
    if (!drift && !k.drift.active && tightNear > 0.03) targetSpeed *= 0.94;
    let throttle;
    if (spd < targetSpeed - 1.0) throttle = 1;
    else if (spd > targetSpeed + 5.0) throttle = -0.35;
    else throttle = 0.2;
    if (k.boostTime > 0 && !k.drift.active) throttle = 1;
    return { throttle, steer, drift };
  }

  // -------------------------------------------------------------------------
  //  Core kart physics
  // -------------------------------------------------------------------------
  updateKart(k, input, dt, time, W) {
    const t = this.track, N = t.N;
    const perf = k.perf;
    // timers
    k.spinTime = Math.max(0, k.spinTime - dt);
    k.hitCooldown = Math.max(0, k.hitCooldown - dt);
    k.padCooldown = Math.max(0, k.padCooldown - dt);
    k.jumpCooldown = Math.max(0, k.jumpCooldown - dt);
    k.driftCooldown = Math.max(0, k.driftCooldown - dt);
    k.boostTime = Math.max(0, k.boostTime - dt);
    k.shieldTime = Math.max(0, k.shieldTime - dt);
    k.hop = Math.max(0, k.hop - dt * 3.5);
    k.landImpact = Math.max(0, k.landImpact - dt * 4.5);
    k.wallImpact = Math.max(0, k.wallImpact - dt * 5.0);

    const speedAbs = Math.abs(k.speed);
    const speedRatio = clamp(speedAbs / perf.topSpeed, 0, 1.35);
    const spinning = k.spinTime > 0;
    let steerIn = spinning ? 0 : clamp(input.steer || 0, -1, 1);
    let throttle = spinning ? 0 : clamp(input.throttle || 0, -1, 1);
    let driftHeld = !spinning && !!input.drift && !this.isPelican;

    // ---- drift state ------------------------------------------------------
    const dr = k.drift;
    if (dr.active) {
      if (!driftHeld || k.airborne || k.speed < 17) {
        // release drift
        const lvl = dr.level;
        if (lvl > 0 && !k.airborne && k.speed >= 17) {
          const dur = [0, 0.8, 1.3, 1.9][lvl];
          k.boostTime = Math.max(k.boostTime, dur);
          k.boostMax = Math.max(k.boostMax, dur);
          k.boostColor = lvl === 1 ? 0x5EE7FF : lvl === 2 ? 0xFFA63C : 0xFF5CCB;
          k.speed += (2.6 + lvl * 1.4) * 1.923;
          k.stats.driftCount++;
          k.stats.boostCount++;
          k.driftCooldown = 0.18;
          k.driftLaunchPop = 1;
          if (k.isPlayer) {
            audio.sfx('driftRelease', lvl);
            const labels = ['', '小喷加速！', '强力小喷！', '超级小喷！'];
            this.onToast(labels[lvl], lvl >= 3 ? 'super' : 'boost');
            this.onFlash(lvl === 1 ? '#5EE7FF' : lvl === 2 ? '#FFA63C' : '#FF5CCB', 0.2);
            this.shake = Math.max(this.shake, 0.18 + lvl * 0.06);
          }
          this.emitDriftBurst(k, lvl);
        }
        dr.active = false; dr.level = 0; dr.charge = 0; dr.time = 0;
      }
    } else if (driftHeld && Math.abs(steerIn) > 0.25 && k.speed > 30 && !k.airborne && k.driftCooldown <= 0) {
      dr.active = true; dr.dir = Math.sign(steerIn); dr.charge = 0; dr.level = 0; dr.time = 0;
      k.hop = 1;
      if (k.isPlayer) audio.sfx('driftStart');
    }
    k.steerTarget = dr.active ? dr.dir * 0.6 : steerIn;

    // ---- steering ---------------------------------------------------------
    const speedR = clamp(speedAbs / perf.topSpeed, 0, 1.25);
    const steerEff = clamp(speedAbs / 15.4, 0, 1) * (1 - 0.25 * clamp(speedR, 0, 1));
    if (!spinning) {
      if (dr.active) {
        const into = clamp(steerIn * dr.dir, -1, 1);
        const turnMul = 1.08 + into * 0.42;
        k.yaw -= dr.dir * perf.turnRate * turnMul * steerEff * dt;
        // gradual charge; steering into the drift charges a little faster
        dr.charge += dt * perf.driftMul * (0.82 + 0.26 * Math.max(0, into));
        dr.time += dt;
        const thresholds = [0.8, 1.65, 2.5];
        let lvl = 0;
        if (dr.charge >= thresholds[2]) lvl = 3; else if (dr.charge >= thresholds[1]) lvl = 2; else if (dr.charge >= thresholds[0]) lvl = 1;
        if (lvl > dr.level) {
          dr.level = lvl;
          if (k.isPlayer) audio.sfx('driftLevel', lvl);
        }
      } else {
        const dirSign = k.speed < -0.5 ? -1 : 1;
        k.yaw -= steerIn * perf.turnRate * steerEff * dirSign * dt;
      }
    }

    // ---- top speed & acceleration -----------------------------------------
    let topSpeed = perf.topSpeed * (k.isPlayer || this.isTT ? 1 : k.ai.speedFactor);
    // rubber banding for AI (keep the pack exciting)
    if (!k.isPlayer && k.ai && !k.finished && this.player) {
      const gap = this.player.progress - k.progress; // + means AI is behind player
      if (gap > 28) topSpeed *= lerp(1, this.difficulty.rubberUp, clamp((gap - 28) / 85, 0, 1));
      else if (gap < -52) topSpeed *= lerp(1, this.difficulty.rubberDown, clamp((-gap - 52) / 105, 0, 1));
    }
    const offroad = !k.airborne && Math.abs(k.lat) > W + 0.95;
    k.offroad = offroad;
    if (offroad) topSpeed *= 0.56;
    if (k.boostTime > 0) topSpeed *= 1.285;
    if (dr.active) topSpeed *= 0.985;
    topSpeed = Math.min(topSpeed, MAX_SPEED); // hard throttle ceiling: 300 km/h

    if (!spinning) {
      if (throttle > 0) {
        k.accelVis = damp(k.accelVis, 1, 8, dt);
        const acc = perf.accel * (k.boostTime > 0 ? 1.65 : 1) * (k.isPlayer || this.isTT ? 1 : Math.pow(k.ai.speedFactor, 1.5));
        if (k.speed < 0) k.speed += 92 * dt;
        else if (k.speed < topSpeed) {
          const curve = 1 - clamp(k.speed / topSpeed, 0, 1) * 0.42;
          k.speed += acc * curve * dt * clamp(throttle, 0, 1);
        }
        if (k.speed > topSpeed) k.speed = damp(k.speed, topSpeed, k.boostTime > 0 ? 1.6 : 2.6, dt);
      } else if (throttle < 0) {
        k.accelVis = damp(k.accelVis, -0.6, 8, dt);
        if (k.speed > 0.6) k.speed -= 100 * dt * -throttle;
        else k.speed -= perf.accel * 0.55 * dt;
        if (k.speed < -25) k.speed = -25;
      } else {
        k.accelVis = damp(k.accelVis, 0, 6, dt);
        k.speed = damp(k.speed, 0, 0.62, dt);
      }
    } else {
      k.accelVis = 0;
      k.speed = damp(k.speed, 10.5, 1.35, dt);
      k.spinAngle += dt * 13.5;
      if (k.spinTime <= 0) k.spinAngle = 0;
    }
    // offroad extra drag when above off-road cap
    if (offroad && k.speed > topSpeed) k.speed = damp(k.speed, topSpeed, 2.2, dt);
    if (k.speed > MAX_SPEED) k.speed = Math.min(k.speed, MAX_SPEED);
    if (Math.abs(k.speed) > k.stats.topSpeed) k.stats.topSpeed = Math.abs(k.speed);

    // ---- integrate position ------------------------------------------------
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    k.x += fx * k.speed * dt;
    k.z += fz * k.speed * dt;

    // ---- project onto track ------------------------------------------------
    const info = t.nearest({ x: k.x, z: k.z }, k.idx, this._info || (this._info = {}));
    // wall collision
    const maxLat = W + 2.7;
    if (Math.abs(info.lat) > maxLat) {
      const side = Math.sign(info.lat);
      const over = Math.abs(info.lat) - maxLat;
      const i = info.sample;
      k.x -= t.R[i].x * side * over;
      k.z -= t.R[i].z * side * over;
      info.lat = side * maxLat;
      const hitStrength = Math.min(1, speedAbs / 67);
      k.speed *= (1 - 0.22 * hitStrength * clamp(dt * 60, 0, 1));
      if (hitStrength > 0.20) {
        k.wallImpact = Math.max(k.wallImpact, hitStrength);
        if (k.isPlayer && time - (k._lastWallSfx || 0) > 0.25) {
          k._lastWallSfx = time;
          this.shake = Math.max(this.shake, 0.3 * hitStrength);
          audio.sfx('land');
          this.sparks.burst(new THREE.Vector3(k.x + t.R[i].x * side, k.y + 0.9, k.z + t.R[i].z * side), { count: 8, colors: [0xFFFFFF, 0xFFE066], speed: 5, life: 0.35, up: 1.5, grav: -8 });
        }
      }
    }
    // wrong way / safety
    k.idx = info.idx;
    k.lat = info.lat;
    k.s = info.s;
    k.y = info.y;

    // ---- ramp / jump --------------------------------------------------------
    if (!k.airborne && k.jumpCooldown <= 0 && k.speed > 22) {
      const ds = t.sDelta(info.s, t.jumpS);
      if (ds > -1.4 && ds < 1.4 && Math.abs(info.lat) < 3.25) {
        k.airborne = true;
        k.vy = 7.0 + clamp(k.speed / perf.topSpeed, 0, 1.25) * 3.4;
        k.vertical = 1.15;
        k.jumpCooldown = 2.2;
        dr.active = false; dr.level = 0; dr.charge = 0;
        if (k.isPlayer) { audio.sfx('jump'); this.onToast('飞跃跳台！', 'jump'); this.sparks.burst(new THREE.Vector3(k.x, k.y + 1.2, k.z), { count: 10, colors: [0xFFE066, 0xFFFFFF, 0x5EE7FF], speed: 5, life: 0.4, up: 2, grav: -6 }); }
        else if (k.rig && this.player && Math.hypot(k.x - this.player.x, k.z - this.player.z) < 25) audio.sfx('jump');
      }
    }
    if (k.airborne) {
      k.vertical += k.vy * dt;
      k.vy -= 25.5 * dt;
      k.stats.airTime += dt;
      if (k.vertical <= 0) {
        k.vertical = 0; k.vy = 0; k.airborne = false;
        k.landImpact = 1;
        if (k.isPlayer) {
          audio.sfx('land');
          this.shake = Math.max(this.shake, 0.34);
          this.sparks.burst(new THREE.Vector3(k.x, k.y + 0.15, k.z), { count: 14, colors: [0xFFFFFF, 0xFFE9B0, 0xCFEFFF], speed: 4.5, life: 0.42, up: 1.2, grav: -4 });
          if (!this.isPelican && this.playerInput.drift && k.speed > 38) { k.boostTime = Math.max(k.boostTime, 0.55); k.boostMax = 0.55; }
        }
      }
    }

    // ---- boost pads ---------------------------------------------------------
    for (const pad of t.boostPads) {
      if (k.padCooldown <= 0 && Math.abs(t.sDelta(info.s, pad.s)) < 3.3 && Math.abs(info.lat - pad.lat) < 2.5) {
        k.boostTime = Math.max(k.boostTime, 1.25); k.boostMax = 1.25; k.boostColor = 0xFFB347;
        k.speed = Math.min(MAX_SPEED, Math.max(k.speed, perf.topSpeed * 1.14));
        k.padCooldown = 1.0; k.stats.boostCount++;
        if (k.isPlayer) {
          audio.sfx('turbo'); this.onToast('加速带！冲！', 'boost'); this.onFlash('#FFD23F', 0.22);
          this.shake = Math.max(this.shake, 0.22);
        }
        this.sparks.burst(new THREE.Vector3(k.x, k.y + 0.4, k.z), { count: 12, colors: [0xFFE066, 0xFFB347, 0xFFFFFF], speed: 6, life: 0.45, up: 2 });
      }
    }

    // ---- lap / finish logic -------------------------------------------------
    if (!k.finished) {
      const prevS = k.lastSample, curS = info.sample;
      if (prevS > N * 0.72 && curS < N * 0.28) {
        const dotT = fx * t.T[curS].x + fz * t.T[curS].z;
        if (dotT > 0.15) this.completeLap(k, time);
        else if (k.lapsDone > 0) { k.lapsDone--; k.s--; }
      } else if (prevS < N * 0.28 && curS > N * 0.72) {
        if (k.lapsDone > 0) { k.lapsDone = Math.max(0, k.lapsDone - 1); }
      }
      k.lastSample = curS;
      k.progress = k.lapsDone * t.length + info.s;
    }
    k.lastSafe.x = k.x; k.lastSafe.z = k.z; k.lastSafe.yaw = k.yaw;

    // AI stuck & wrong-way recovery
    if (k.ai && !k.isPlayer && !k.finished && this.state === 'racing') {
      const ai = k.ai;
      if (Math.abs(k.speed) < 2.2) ai.stuckTime += dt; else ai.stuckTime = 0;
      const ti = info.sample;
      const dot = fx * t.T[ti].x + fz * t.T[ti].z;
      if (dot < -0.15) ai.wrongTime += dt; else ai.wrongTime = 0;
      if (ai.stuckTime > 1.0 || ai.wrongTime > 0.85) {
        const j = (Math.round(k.idx) + 2) % N;
        const p = t.samplePosS(j * t.segLen, t.raceLine[j] * 0.6, 0);
        k.x = p.x; k.z = p.z; k.yaw = t.yaw[j]; k.speed = 18; k.vertical = 0; k.vy = 0; k.airborne = false;
        k.spinTime = 0; k.drift.active = false; k.drift.level = 0; ai.drifting = false; ai.stuckTime = 0; ai.wrongTime = 0;
        k.idx = j; k.lastSample = j;
      }
    }

    // ---- special effects: sparks / dust ------------------------------------
    if (dr.active && dr.level >= 1) {
      const col = dr.level === 1 ? [0x5EE7FF, 0x9FF3FF, 0xFFFFFF] : dr.level === 2 ? [0xFFA63C, 0xFFD23F, 0xFFFFFF] : [0xFF5CCB, 0xFFB86B, 0xFFFFFF];
      const n = dr.level === 3 ? 3 : 2;
      for (let s = 0; s < n; s++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const lx = side * 1.05, lz = -1.0;
        const wx = k.x + Math.cos(k.yaw) * lx + Math.sin(k.yaw) * lz;
        const wz = k.z - Math.sin(k.yaw) * lx + Math.cos(k.yaw) * lz;
        this.sparks.spawn(wx, k.y + 0.25 + k.vertical, wz, {
          vx: -fx * 3 + (Math.random() - 0.5) * 3.5 - Math.cos(k.yaw) * side * 1.2,
          vy: 1.8 + Math.random() * 2.2,
          vz: -fz * 3 + (Math.random() - 0.5) * 3.5 + Math.sin(k.yaw) * side * 1.2,
          color: col[Math.floor(Math.random() * col.length)], life: 0.28 + Math.random() * 0.18, grav: -9, drag: 1.0,
        });
      }
    }
    if (k.boostTime > 0 && Math.random() < 0.55) {
      const col = k.boostColor || 0xFFB347;
      this.sparks.spawn(k.x - fx * 2.0 + (Math.random() - 0.5) * 0.6, k.y + 0.9 + k.vertical, k.z - fz * 2.0 + (Math.random() - 0.5) * 0.6, {
        vx: -fx * 5 + (Math.random() - 0.5) * 2, vy: 0.8 + Math.random() * 1.2, vz: -fz * 5 + (Math.random() - 0.5) * 2,
        color: Math.random() < 0.5 ? col : 0xFFFFFF, life: 0.24, grav: 0, drag: 1,
      });
    }
    if (offroad && speedAbs > 8 && Math.random() < 0.45) {
      const dustCol = this.themeId === 'snow' ? 0xFFFFFF : this.themeId === 'candy' ? 0xFFE3B0 : 0xB59BFF;
      this.sparks.spawn(k.x - fx * 1.4 + (Math.random() - 0.5) * 2, k.y + 0.2, k.z - fz * 1.4 + (Math.random() - 0.5) * 2, {
        vx: -fx * 2 + (Math.random() - 0.5) * 2, vy: 1.4 + Math.random() * 1.2, vz: -fz * 2 + (Math.random() - 0.5) * 2,
        color: dustCol, life: 0.38, grav: -2, drag: 1.2,
      });
    }
  }

  emitDriftBurst(k, lvl) {
    const col = lvl === 1 ? [0x5EE7FF, 0xFFFFFF] : lvl === 2 ? [0xFFA63C, 0xFFE066] : [0xFF5CCB, 0xFFB86B, 0xFFFFFF];
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    for (let i = 0; i < 10 + lvl * 5; i++) {
      this.sparks.spawn(k.x - fx * 1.3 + (Math.random() - 0.5) * 1.5, k.y + 0.45 + k.vertical, k.z - fz * 1.3 + (Math.random() - 0.5) * 1.5, {
        vx: -fx * (4 + Math.random() * 5) + (Math.random() - 0.5) * 4, vy: 1.2 + Math.random() * 2.6, vz: -fz * (4 + Math.random() * 5) + (Math.random() - 0.5) * 4,
        color: col[Math.floor(Math.random() * col.length)], life: 0.35 + Math.random() * 0.25, grav: -7, drag: 1.2,
      });
    }
  }

  completeLap(k, time) {
    k.lapsDone++;
    const lapTime = this.raceTime - k.lapStartTime;
    k.lapTimes.push(lapTime);
    const isBest = k.bestLap == null || lapTime < k.bestLap;
    if (isBest) k.bestLap = lapTime;
    k.lapStartTime = this.raceTime;
    if (k.lapsDone >= this.laps) {
      // finished!
      k.finished = true;
      k.finishTime = this.raceTime;
      k.finishCelebrate = 1;
      this.finishOrder.push(k);
      if (k.isPlayer) {
        this.state = 'finishing';
        this.finishTimer = 0;
        this.finishCameraYaw = k.yaw;
        audio.sfx('finish');
        this.onCountdown('FINISH');
        this.onLap({ lap: this.laps, total: this.laps, lapTime, bestLap: k.bestLap, isBest, final: true });
        this.celebrate();
      }
    } else if (k.isPlayer) {
      const finalLap = k.lapsDone === this.laps - 1;
      audio.sfx(finalLap ? 'finalLap' : 'lap');
      this.onLap({ lap: k.lapsDone, total: this.laps, lapTime, bestLap: k.bestLap, isBest, final: finalLap });
      if (finalLap) this.onToast('最后一圈！全力冲刺', 'final');
      else if (isBest) this.onToast(`最快圈 ${lapTime.toFixed(2)}s`, 'info');
    }
  }

  celebrate() {
    const k = this.player;
    const th = this.theme;
    const cols = [0xFF5C93, 0xFFD23F, 0x28D7E5, 0x7B5CFF, 0x3CD98B, 0xFFFFFF, 0xFF8A3D];
    for (let i = 0; i < 130; i++) {
      const a = Math.random() * TAU, sp = 2 + Math.random() * 8;
      this.confetti.spawn(k.x + Math.cos(a) * (Math.random() * 7), k.y + 5 + Math.random() * 5, k.z + Math.sin(a) * (Math.random() * 7), {
        vx: Math.cos(a) * sp * 0.7, vy: 2 + Math.random() * 7, vz: Math.sin(a) * sp * 0.7,
        color: cols[i % cols.length], life: 2.2 + Math.random() * 1.2, grav: -5.2, drag: 0.9,
      });
    }
  }

  // -------------------------------------------------------------------------
  resolveKartCollisions(dt) {
    const ks = this.karts;
    const minD = 2.45;
    for (let i = 0; i < ks.length; i++) {
      for (let j = i + 1; j < ks.length; j++) {
        const a = ks[i], b = ks[j];
        if (Math.abs(a.y - b.y) > 4.5) continue;
        let dx = b.x - a.x, dz = b.z - a.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > minD * minD || d2 < 1e-5) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, nz = dz / d;
        const overlap = minD - d;
        const wa = a.perf.weight, wb = b.perf.weight, sum = wa + wb;
        const pa = overlap * (wb / sum) * 0.8, pb = overlap * (wa / sum) * 0.8;
        a.x -= nx * pa; a.z -= nz * pa;
        b.x += nx * pb; b.z += nz * pb;
        // speed exchange: the faster kart bumps the slower forward, both lose a bit
        const va = a.speed, vb = b.speed;
        if (va > vb + 5) { b.speed += (va - vb) * 0.24 * (wa / sum) * 2; a.speed *= 0.955; }
        else if (vb > va + 5) { a.speed += (vb - va) * 0.24 * (wb / sum) * 2; b.speed *= 0.955; }
        else { a.speed *= 0.975; b.speed *= 0.975; }
        if ((a.isPlayer || b.isPlayer) && this.time - (this._lastBumpSfx || 0) > 0.3) {
          this._lastBumpSfx = this.time;
          const impulse = Math.min(0.5, Math.abs(va - vb) / 58 + 0.12);
          this.shake = Math.max(this.shake, impulse);
          audio.sfx('land');
        }
      }
    }
  }

  computeRanking() {
    const L = this.track.length;
    for (const k of this.karts) k.progress = k.lapsDone * L + k.s;
    this.ranking.sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    for (let i = 0; i < this.ranking.length; i++) this.ranking[i].place = i + 1;
  }

  // -------------------------------------------------------------------------
  //  Camera
  // -------------------------------------------------------------------------
  updateCamera(dt, time) {
    const k = this.player;
    const cam = this.camera;
    if (!k) return;
    const visY = k.y + k.vertical;
    const perf = k.perf;
    const speedRatio = clamp(Math.abs(k.speed) / perf.topSpeed, 0, 1.3);
    // shake
    this.shake = Math.max(0, this.shake - dt * 1.9);
    this.shakeTime += dt;
    const shakeAmp = this.settings.shake === false ? 0 : this.shake * 0.45 + (k.offroad && Math.abs(k.speed) > 10 ? 0.05 * speedRatio : 0) + (k.boostTime > 0 ? 0.035 : 0);

    if (this.state === 'intro' || this.state === 'countdown') {
      // chase target
      this.camYaw = dampAngle(this.camYaw, k.yaw, 5, dt);
      const cy = this.camYaw;
      const fwd = new THREE.Vector3(Math.sin(cy), 0, Math.cos(cy));
      const chasePos = new THREE.Vector3(k.x, visY, k.z).addScaledVector(fwd, -9.2).add(new THREE.Vector3(0, 4.25, 0));
      const chaseLook = new THREE.Vector3(k.x, visY + 1.55, k.z).addScaledVector(fwd, 6.5);
      const introT = this.state === 'intro' ? smoothstep(0, 1, this.stateTime / this.introDuration) : 1;
      // hero shot from front-right of the grid, sweeping behind
      const pFwd = new THREE.Vector3(Math.sin(k.yaw), 0, Math.cos(k.yaw));
      const pRight = new THREE.Vector3(-pFwd.z, 0, pFwd.x);
      const heroPos = new THREE.Vector3(k.x, visY, k.z).addScaledVector(pFwd, 15).addScaledVector(pRight, 7.5).add(new THREE.Vector3(0, 5.6, 0));
      const heroLook = new THREE.Vector3(k.x, visY + 1.8, k.z).addScaledVector(pFwd, 1.5);
      // during countdown, add a gentle orbit from behind
      let fromPos, fromLook;
      if (this.state === 'intro') {
        fromPos = heroPos.clone().lerp(chasePos, introT * 0.35);
        fromLook = heroLook.clone().lerp(chaseLook, introT * 0.35);
      } else {
        const orbit = clamp(this.stateTime / 1.0, 0, 1);
        fromPos = new THREE.Vector3(k.x, visY, k.z).addScaledVector(pFwd, lerp(7, -9.2, orbit)).addScaledVector(pRight, lerp(9, 0, orbit)).add(new THREE.Vector3(0, lerp(5.2, 4.25, orbit), 0));
        fromLook = new THREE.Vector3(k.x, visY + 1.6, k.z).addScaledVector(pFwd, lerp(2, 6.5, orbit));
      }
      this.camPos.lerp(fromPos, 1 - Math.exp(-6 * dt));
      this.camTarget.lerp(fromLook, 1 - Math.exp(-7 * dt));
      // during intro before lerp started, snap near hero
      if (this.state === 'intro' && this.stateTime < 0.05) { this.camPos.copy(fromPos); this.camTarget.copy(fromLook); }
    } else if (this.state === 'finishing') {
      const ang = k.yaw + 0.7 + this.finishTimer * 0.55;
      const orbitPos = new THREE.Vector3(k.x + Math.sin(ang) * 8.8, visY + 4.3, k.z + Math.cos(ang) * 8.8);
      const orbitLook = new THREE.Vector3(k.x, visY + 1.7, k.z);
      this.camPos.lerp(orbitPos, 1 - Math.exp(-4.0 * dt));
      this.camTarget.lerp(orbitLook, 1 - Math.exp(-6 * dt));
    } else {
      // chase camera with smoothed heading (shows the kart sideways in drifts!)
      const yawFollow = k.drift.active ? 3.2 : 5.8;
      this.camYaw = dampAngle(this.camYaw, k.yaw, yawFollow, dt);
      const fwd = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
      const dist = 8.1 + speedRatio * 1.7 + (k.boostTime > 0 ? 0.9 : 0) - (this.isPelican ? 0.9 : 0);
      const height = 3.85 + speedRatio * 0.6 + (k.airborne ? k.vertical * 0.25 : 0) - (this.isPelican ? 0.35 : 0);
      const desired = new THREE.Vector3(k.x, visY, k.z).addScaledVector(fwd, -dist).add(new THREE.Vector3(0, height, 0));
      const look = new THREE.Vector3(k.x, visY + 1.6, k.z).addScaledVector(fwd, 6.8 + speedRatio * 4.4);
      this.camPos.x = damp(this.camPos.x, desired.x, 9.2, dt);
      this.camPos.y = damp(this.camPos.y, desired.y, 6.8, dt);
      this.camPos.z = damp(this.camPos.z, desired.z, 9.2, dt);
      this.camTarget.x = damp(this.camTarget.x, look.x, 11, dt);
      this.camTarget.y = damp(this.camTarget.y, look.y, 8.5, dt);
      this.camTarget.z = damp(this.camTarget.z, look.z, 11, dt);
    }
    cam.position.copy(this.camPos);
    if (shakeAmp > 0.002) {
      cam.position.x += Math.sin(this.shakeTime * 61) * shakeAmp;
      cam.position.y += Math.cos(this.shakeTime * 53) * shakeAmp * 0.8;
      cam.position.z += Math.sin(this.shakeTime * 47 + 1.3) * shakeAmp;
    }
    cam.lookAt(this.camTarget);
    if (shakeAmp > 0.05) cam.rotation.z += Math.sin(this.shakeTime * 44) * shakeAmp * 0.035;
    // FOV kick on boost
    const targetFov = 64 + clamp(speedRatio, 0, 1.2) * 7 + (k.boostTime > 0 ? 7.5 : 0);
    this.camFov = damp(this.camFov, targetFov, 4.5, dt);
    if (Math.abs(this.camFov - cam.fov) > 0.01) { cam.fov = this.camFov; cam.updateProjectionMatrix(); }
  }

  // -------------------------------------------------------------------------
  //  Kart visuals
  // -------------------------------------------------------------------------
  updateVisuals(dt, time) {
    for (const k of this.karts) {
      const rig = k.rig;
      k.night = this.dayNightOn ? this.nightT : 0;
      rig.root.position.set(k.x, k.y + k.vertical, k.z);
      rig.root.rotation.y = k.yaw;
      const perf = k.perf;
      const speedRatio = clamp(Math.abs(k.speed) / perf.topSpeed, 0, 1.25);
      // smoothing visual steer (derived from actual steering / drift direction)
      k.steerVis = damp(k.steerVis, k.steerTarget || 0, 10, dt);

      // spinout yaw + drift offset
      let spinYaw = 0, spinRoll = 0;
      if (k.spinTime > 0) {
        const t = 1 - k.spinTime / 1.35;
        spinYaw = t * TAU * 1.5;
        spinRoll = Math.sin(t * TAU * 2) * 0.18;
      }
      rig.spinGroup.rotation.y = spinYaw + (k.drift.active ? -k.drift.dir * 0.34 : 0);
      // tilt: lean into turns, pitch under accel/brake, suspension bob
      const lean = k.drift.active ? 0.15 * k.drift.dir : -k.steerVis * 0.085 * speedRatio;
      const pitch = -k.accelVis * 0.045 + k.landImpact * 0.1;
      rig.tilt.rotation.z = damp(rig.tilt.rotation.z, lean + spinRoll, 10, dt);
      rig.tilt.rotation.x = damp(rig.tilt.rotation.x, pitch - (k.airborne ? k.vy * 0.012 : 0), 8, dt);
      const hopY = k.hop > 0 ? Math.sin(k.hop * Math.PI) * 0.24 : 0;
      const idleBob = Math.abs(k.speed) < 1 && this.state !== 'racing' ? Math.sin(time * 18 + (k.isPlayer ? 0 : 1.7)) * 0.012 : 0;
      rig.tilt.position.y = hopY + idleBob + k.landImpact * -0.1;
      rig.tilt.scale.set(1 + k.landImpact * 0.08, 1 - k.landImpact * 0.14 + (k.jumpLaunchPop || 0) * 0.1, 1 + k.landImpact * 0.08);

      // wheels
      k.wheelSpin += (k.speed * dt) / 0.45;
      for (const w of rig.wheels) {
        w.spin.rotation.x = k.wheelSpin;
        if (w.front) w.pivot.rotation.y = -k.steerVis * 0.42 - (k.drift.active ? k.drift.dir * 0.22 : 0);
      }
      // driver head & scarf
      rig.driver.position.y = 1.28 + Math.sin(time * 11 + k.idx) * 0.012 * (0.4 + speedRatio);
      rig.head.rotation.y = k.steerVis * 0.22 + (k.spinTime > 0 ? Math.sin(time * 24) * 0.3 : 0);
      rig.head.rotation.z = -k.steerVis * 0.07;
      const flutter = 0.72 + speedRatio * 0.65 + (k.boostTime > 0 ? 0.25 : 0);
      rig.scarfTails.forEach((tail, i) => {
        tail.rotation.x = flutter + Math.sin(time * 13 + i * 1.8 + k.idx) * 0.14 * (0.5 + speedRatio);
        tail.rotation.z = Math.sin(time * 9 + i * 2.2 + k.idx) * 0.12 * speedRatio + (i === 0 ? -0.12 : 0.08);
      });
      // flames
      const boosting = k.boostTime > 0;
      rig.flames.visible = boosting;
      if (boosting) {
        const pulse = 0.85 + Math.sin(time * 38 + k.idx) * 0.22;
        rig.flames.children.forEach((g) => {
          g.scale.set(0.9 + Math.sin(time * 30 + g.userData.phase) * 0.12, 0.9 + Math.cos(time * 34 + g.userData.phase) * 0.12, pulse * (0.85 + Math.random() * 0.35));
        });
        const c = k.boostColor || 0xFFB347;
        rig.flames.children.forEach((g) => {
          g.children[0].material.color.setHex(c);
        });
      }
      // shield
      const shielded = k.shieldTime > 0;
      rig.shield.visible = shielded;
      if (shielded) {
        const s = 1 + Math.sin(time * 5 + k.idx) * 0.035;
        rig.shield.scale.setScalar(s);
        rig.bubbleWire.rotation.y += dt * 0.8;
        rig.bubbleWire.rotation.x += dt * 0.35;
        const blink = k.shieldTime < 1.6 ? (Math.sin(time * 16) > 0 ? 0.5 : 1) : 1;
        rig.bubble.material.opacity = 0.16 * blink;
        rig.bubbleWire.material.opacity = 0.25 * blink;
      }
      // blob shadow stays on the ground & shrinks in air
      rig.blob.position.y = 0.045 - k.vertical;
      const airScale = 1 - clamp(k.vertical / 6, 0, 0.45);
      rig.blob.scale.set(airScale, airScale, 1);
      rig.blob.material.opacity = k.airborne ? 0.36 * airScale : 0.5;
      // rider rig hook (pelican bicycle: pedals, headlamp, beak pouch, pennant)
      if (rig.onUpdate) rig.onUpdate(k, dt, time, speedRatio);
      // celebrate wiggle
      if (k.finished && k.isPlayer) rig.tilt.rotation.z += Math.sin(time * 12) * 0.03;
    }
    // banana bob handled in updateProjectiles; rockets are points; okay
  }

  updateEngineSound() {
    const k = this.player;
    if (!k) return;
    const active = (this.state === 'racing' || this.state === 'finishing' || this.state === 'countdown' || this.state === 'intro');
    const ratio = clamp(Math.abs(k.speed) / k.perf.topSpeed, 0, 1.25);
    let rev = ratio;
    if (this.state === 'countdown' || this.state === 'intro') {
      // rev engine while throttle held
      const holding = this.playerInput.accel || this.settings.autoAccel;
      rev = holding ? 0.35 + 0.15 * Math.sin(this.time * 18) : 0.06;
    }
    const drift = k.drift.active ? clamp(0.55 + k.drift.level * 0.2, 0, 1) : 0;
    const offroad = k.offroad ? 1 : 0;
    const boost = k.boostTime > 0 ? 1 : 0;
    audio.setEngine(active, this.isPelican ? 0.3 + rev * 0.55 : rev, drift, offroad, boost);
  }

  // -------------------------------------------------------------------------
  //  Finalize results
  // -------------------------------------------------------------------------
  finalize() {
    if (this._finalized) return;
    this._finalized = true;
    this.state = 'finished';
    audio.stopEngine();
    this.computeRanking();
    const L = this.track.length;
    const order = [...this.ranking];
    const winnerTime = order[0].finished ? order[0].finishTime : this.raceTime;
    const entries = order.map((k, i) => {
      let time;
      if (k.finished) time = k.finishTime;
      else {
        const remain = Math.max(0, this.laps * L - k.progress);
        const avg = Math.max(38, Math.abs(k.speed) > 30 ? Math.abs(k.speed) : 55);
        time = this.raceTime + remain / avg;
      }
      return {
        place: i + 1, character: k.character, isPlayer: k.isPlayer, time,
        gap: time - winnerTime, bestLap: k.bestLap, lapTimes: k.lapTimes,
        points: GP_POINTS[i] || 0, finished: k.finished,
      };
    });
    // ensure player entry gap is 0 if player won
    const playerEntry = entries.find(e => e.isPlayer);
    const p = this.player;
    const result = {
      mode: this.mode, themeId: this.themeId, characterId: p.character.id,
      place: playerEntry.place, entries, player: playerEntry,
      totalTime: p.finishTime, bestLap: p.bestLap, lapTimes: p.lapTimes,
      topSpeed: Math.min(300, Math.round(p.stats.topSpeed * 3.4)),
      stats: p.stats,
      medals: medalsFor(this.themeId, this.trackSize.id),
      laps: this.laps,
      difficulty: this.difficulty.id,
      trackSize: this.trackSize.id,
      trackLen: Math.round(L),
      pelican: this.isPelican,
      nightT: this.nightT,
    };
    this.onFinish(result);
  }
}