// ============================================================================
//  GameAudio — 100% procedural WebAudio sound & music engine
// ============================================================================
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

const MUSIC = {
  candy: {
    bpm: 126, leadWave: 'square', leadGain: 0.085, leadFilter: 3200,
    chords: [
      { root: 60, type: 'maj' }, { root: 55, type: 'maj' }, { root: 57, type: 'min' }, { root: 53, type: 'maj' },
    ],
    // absolute MIDI melody per bar, 16 steps (16th notes)
    lead: [
      [76, null, 79, 84, null, 79, 76, null, 74, null, 76, 79, 76, null, 72, null],
      [74, null, 79, 83, null, 79, 74, null, 71, null, 74, 79, 74, null, 71, null],
      [72, null, 76, 81, null, 76, 72, null, 71, null, 72, 76, 79, null, 76, null],
      [72, null, 77, 81, null, 77, 72, null, 74, 76, 77, 81, 79, null, 76, null],
    ],
    kick: [0, 8, 10], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], openHat: [6, 14],
    bassPattern: [0, 3, 6, 8, 11, 14], arp: true, arpWave: 'triangle', padGain: 0.03, padWave: 'triangle',
  },
  neon: {
    bpm: 106, leadWave: 'sawtooth', leadGain: 0.06, leadFilter: 1500,
    chords: [
      { root: 57, type: 'min' }, { root: 53, type: 'maj' }, { root: 60, type: 'maj' }, { root: 55, type: 'maj' },
    ],
    lead: [
      [69, null, null, 72, null, 76, null, 74, 72, null, 69, null, 67, null, 69, null],
      [65, null, null, 69, null, 72, null, 69, 67, null, 65, null, 64, null, 65, null],
      [67, null, null, 72, null, 76, null, 74, 72, null, 76, null, 79, null, 76, null],
      [71, null, null, 74, null, 79, null, 76, 74, null, 71, null, 69, null, 74, null],
    ],
    kick: [0, 8], snare: [4, 12], hat: [2, 6, 10, 14], openHat: [14],
    bassPattern: [0, 2, 4, 6, 8, 10, 12, 14], arp: true, arpWave: 'sawtooth', padGain: 0.045, padWave: 'sawtooth',
  },
  snow: {
    bpm: 116, leadWave: 'triangle', leadGain: 0.095, leadFilter: 4200,
    chords: [
      { root: 53, type: 'maj' }, { root: 60, type: 'maj' }, { root: 62, type: 'min' }, { root: 58, type: 'maj' },
    ],
    lead: [
      [77, null, 81, null, 84, null, 81, 77, null, 79, 81, null, 77, null, 72, null],
      [76, null, 79, null, 84, null, 79, 76, null, 74, 76, null, 72, null, 76, null],
      [74, null, 77, null, 81, null, 79, 74, null, 77, 79, null, 81, null, 84, null],
      [74, null, 77, null, 82, null, 77, 74, null, 72, 74, 77, 81, null, 77, null],
    ],
    kick: [0, 8], snare: [12], hat: [0, 4, 8, 12], openHat: [], smash: [4],
    bassPattern: [0, 4, 8, 12], arp: true, arpWave: 'sine', padGain: 0.04, padWave: 'sine',
  },
  pelican: {
    bpm: 118, leadWave: 'triangle', leadGain: 0.095, leadFilter: 4200,
    chords: [
      { root: 60, type: 'maj' }, { root: 57, type: 'min' }, { root: 65, type: 'maj' }, { root: 55, type: 'maj' },
    ],
    lead: [
      [79, null, 76, 79, 84, null, 79, 76, 81, null, 79, 76, 72, null, 76, null],
      [76, null, 72, 76, 81, null, 76, 72, 79, null, 76, 72, 71, null, 74, null],
      [72, null, 77, 81, 84, null, 81, 77, 79, null, 77, 81, 84, null, 81, null],
      [79, null, 74, 79, 83, null, 79, 74, 76, 79, 81, null, 83, null, 86, null],
    ],
    kick: [0, 8], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], openHat: [6, 14],
    bassPattern: [0, 4, 8, 12, 14], arp: true, arpWave: 'triangle', padGain: 0.036, padWave: 'sine',
  },
  battle: {
    bpm: 138, leadWave: 'square', leadGain: 0.08, leadFilter: 2800,
    chords: [
      { root: 52, type: 'min' }, { root: 48, type: 'maj' }, { root: 55, type: 'maj' }, { root: 50, type: 'maj' },
    ],
    lead: [
      [76, 76, null, 79, 76, null, 74, 76, null, 79, 81, null, 79, 76, 74, null],
      [72, 72, null, 76, 72, null, 71, 72, null, 76, 79, null, 76, 72, 71, null],
      [74, 74, null, 79, 74, null, 76, 79, null, 83, 81, null, 79, 74, 71, null],
      [74, null, 74, 76, null, 78, null, 81, 79, null, 76, 74, 71, null, 74, null],
    ],
    kick: [0, 4, 8, 12, 10, 14], snare: [4, 12], hat: [1, 3, 5, 7, 9, 11, 13, 15], openHat: [2, 6, 10, 14],
    bassPattern: [0, 2, 3, 6, 8, 10, 11, 14], arp: true, arpWave: 'square', padGain: 0.028, padWave: 'sawtooth',
  },
};

const CHORD_INTERVALS = { maj: [0, 4, 7], min: [0, 3, 7] };

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.musicType = 'candy';
    this.musicVol = 0.6;
    this.sfxVol = 0.8;
    this.muted = false;
    this.ducked = false;
    this.step = 0;
    this.nextTime = 0;
    this._timer = null;
    this._lastRoulette = 0;
    this._engine = null;
    this._musicFactor = 1;
  }

  init() {
    if (this.ready) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) { return; }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16; this.comp.knee.value = 18; this.comp.ratio.value = 5; this.comp.attack.value = 0.004; this.comp.release.value = 0.2;
    this.master.connect(this.comp); this.comp.connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.musicVol * 0.72; this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.sfxVol; this.sfxBus.connect(this.master);
    // noise buffer
    const len = ctx.sampleRate * 1.2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.ready = true;
    this.nextTime = ctx.currentTime + 0.08;
    this._initEngine();
    if (this._timer) clearInterval(this._timer);
    this._timer = setInterval(() => this._schedule(), 25);
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }

  applyVolumes() {
    if (!this.ready) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.03);
    const targetMusic = this.musicVol * 0.72 * (this.ducked ? 0.38 : 1);
    this.musicBus.gain.setTargetAtTime(targetMusic, this.ctx.currentTime, 0.12);
    this.sfxBus.gain.setTargetAtTime(this.sfxVol, this.ctx.currentTime, 0.05);
  }
  setMusicVolume(v) { this.musicVol = v; this.applyVolumes(); }
  setSfxVolume(v) { this.sfxVol = v; if (this.ready && this._engine) this._engine.throttleGain = v; this.applyVolumes(); }
  setMuted(m) { this.muted = m; this.applyVolumes(); }
  duck(on) { this.ducked = on; this.applyVolumes(); }

  setMusic(type) {
    if (!MUSIC[type]) type = 'candy';
    if (type === this.musicType) return;
    this.musicType = type;
    this.step = 0;
    if (this.ready) this.nextTime = this.ctx.currentTime + 0.06;
  }

  // -------------------------------------------------------------------------
  //  Tiny synth helpers
  // -------------------------------------------------------------------------
  _tone(t, freq, dur, opt = {}) {
    const ctx = this.ctx;
    const {
      type = 'square', gain = 0.1, attack = 0.005, decay = null, to = null,
      filter = null, q = 0.8, dest = this.sfxBus, detune = 0,
    } = opt;
    const osc = ctx.createOscillator();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (detune) osc.detune.setValueAtTime(detune, t);
    if (to != null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = ctx.createGain();
    const d = decay != null ? decay : dur;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, d));
    let last = g;
    if (filter) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(filter, t); f.Q.value = q;
      g.connect(f); last = f;
    }
    osc.connect(g); last.connect(dest);
    osc.start(t); osc.stop(t + Math.max(dur, d) + 0.05);
    return osc;
  }

  _noise(t, dur, opt = {}) {
    const ctx = this.ctx;
    const { gain = 0.1, attack = 0.004, type = 'bandpass', freq = 1200, to = null, q = 0.8, dest = this.sfxBus } = opt;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (to != null) f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random()); src.stop(t + dur + 0.03);
  }

  // -------------------------------------------------------------------------
  //  Music scheduler
  // -------------------------------------------------------------------------
  _schedule() {
    if (!this.ready || this.ctx.state !== 'running') return;
    const cfg = MUSIC[this.musicType];
    if (!this.nextTime) this.nextTime = this.ctx.currentTime + 0.05;
    const stepDur = 60 / cfg.bpm / 4;
    let guard = 0;
    while (this.nextTime < this.ctx.currentTime + 0.14 && guard++ < 12) {
      this._playStep(this.step, this.nextTime, cfg, stepDur);
      this.nextTime += stepDur;
      this.step++;
    }
  }

  _playStep(step, t, cfg, sd) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = cfg.chords[bar];
    const ints = CHORD_INTERVALS[chord.type];
    const root = chord.root;
    const mBus = this.musicBus;
    // drums
    if (cfg.kick.includes(s)) this._kick(t, 0.42, mBus);
    if (cfg.snare.includes(s)) this._snare(t, 0.16, mBus);
    if (cfg.smash && cfg.smash.includes(s)) this._noise(t, 0.14, { gain: 0.07, type: 'bandpass', freq: 3200, q: 0.6, dest: mBus });
    if (cfg.hat.includes(s)) this._hat(t, s % 4 === 0 ? 0.05 : 0.03, 0.023, mBus);
    if (cfg.openHat.includes(s)) this._hat(t, 0.08, 0.09, mBus, true);
    // bass
    if (cfg.bassPattern.includes(s)) {
      const oct = (s === 6 || s === 14) ? 12 : 0;
      const note = root - 24 + oct;
      this._tone(t, midi(note), sd * 1.45, {
        type: this.musicType === 'neon' || this.musicType === 'battle' ? 'sawtooth' : 'triangle',
        gain: 0.17, attack: 0.008, decay: sd * 1.8, filter: 520, q: 2.2, dest: mBus,
      });
    }
    // pad at bar start
    if (s === 0) {
      for (let k = 0; k < 3; k++) {
        const n = root - 12 + ints[k];
        this._tone(t, midi(n), sd * 16, { type: cfg.padWave, gain: cfg.padGain, attack: 0.35, decay: sd * 17, filter: this.musicType === 'neon' ? 900 : 1400, detune: k === 1 ? 7 : -5, dest: mBus });
      }
    }
    // arpeggio 16ths
    if (cfg.arp && s % 2 === 0) {
      const seq = [0, 1, 2, 1, 0, 2, 1, 2];
      const idx = seq[(step / 2) % 8];
      const n = root + 12 + ints[idx] + (s % 8 === 4 ? 12 : 0);
      this._tone(t, midi(n), sd * 1.1, {
        type: cfg.arpWave, gain: this.musicType === 'neon' ? 0.032 : 0.045, attack: 0.004, decay: sd * 1.5,
        filter: cfg.leadFilter, q: 1.5, dest: mBus,
      });
    }
    // lead melody
    const ln = cfg.lead[bar][s];
    if (ln != null) {
      let dur = sd * 0.9;
      for (let k = 1; k < 4; k++) { if (cfg.lead[bar][(s + k) % 16] != null) break; dur += sd; }
      this._tone(t, midi(ln), dur, {
        type: cfg.leadWave, gain: cfg.leadGain, attack: 0.012, decay: Math.max(dur * 1.2, 0.16),
        filter: cfg.leadFilter, q: 1.2, dest: mBus,
      });
      if (this.musicType === 'neon' || this.musicType === 'snow') {
        this._tone(t + 0.008, midi(ln + 12), dur, { type: 'sine', gain: cfg.leadGain * 0.35, attack: 0.01, decay: dur * 1.2, dest: mBus });
      }
    }
  }

  _kick(t, gain, dest) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(155, t); osc.frequency.exponentialRampToValueAtTime(44, t + 0.12);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(g); g.connect(dest); osc.start(t); osc.stop(t + 0.26);
  }
  _snare(t, gain, dest) {
    this._noise(t, 0.14, { gain, type: 'highpass', freq: 1500, q: 0.5, dest });
    this._tone(t, 190, 0.09, { type: 'triangle', gain: gain * 0.6, to: 110, dest });
  }
  _hat(t, gain, dur, dest, open = false) {
    this._noise(t, dur, { gain, type: 'highpass', freq: open ? 6200 : 7800, q: 0.6, dest });
  }

  // -------------------------------------------------------------------------
  //  Engine + loops
  // -------------------------------------------------------------------------
  _initEngine() {
    const ctx = this.ctx;
    const out = ctx.createGain(); out.gain.value = 0.0; out.connect(this.sfxBus);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 1.2; lp.connect(out);
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 70;
    const g1 = ctx.createGain(); g1.gain.value = 0.32; o1.connect(g1); g1.connect(lp);
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 105;
    const g2 = ctx.createGain(); g2.gain.value = 0.16; o2.connect(g2); g2.connect(lp);
    o1.start(); o2.start();
    // drift loop
    const dSrc = ctx.createBufferSource(); dSrc.buffer = this.noiseBuf; dSrc.loop = true;
    const dF = ctx.createBiquadFilter(); dF.type = 'bandpass'; dF.frequency.value = 1900; dF.Q.value = 5;
    const dG = ctx.createGain(); dG.gain.value = 0; dSrc.connect(dF); dF.connect(dG); dG.connect(this.sfxBus); dSrc.start();
    // offroad loop
    const oSrc = ctx.createBufferSource(); oSrc.buffer = this.noiseBuf; oSrc.loop = true;
    const oF = ctx.createBiquadFilter(); oF.type = 'lowpass'; oF.frequency.value = 380;
    const oG = ctx.createGain(); oG.gain.value = 0; oSrc.connect(oF); oF.connect(oG); oG.connect(this.sfxBus); oSrc.start();
    // boost roar
    const bSrc = ctx.createBufferSource(); bSrc.buffer = this.noiseBuf; bSrc.loop = true;
    const bF = ctx.createBiquadFilter(); bF.type = 'bandpass'; bF.frequency.value = 900; bF.Q.value = 0.8;
    const bG = ctx.createGain(); bG.gain.value = 0; bSrc.connect(bF); bF.connect(bG); bG.connect(this.sfxBus); bSrc.start();
    this._engine = { out, lp, o1, o2, dG, dF, oG, bG, bF, oSrc, dSrc, bSrc };
  }

  setEngine(active, ratio = 0, drift = 0, offroad = 0, boost = 0) {
    if (!this.ready || !this._engine) return;
    const e = this._engine, t = this.ctx.currentTime;
    const on = active && !this.muted ? 1 : 0;
    const vol = on * (this.sfxVol) * (0.05 + ratio * 0.055 + boost * 0.03);
    e.out.gain.setTargetAtTime(vol, t, 0.08);
    const f = 58 + ratio * 145 + boost * 38 + Math.sin(t * 30) * 1.5;
    e.o1.frequency.setTargetAtTime(f, t, 0.06);
    e.o2.frequency.setTargetAtTime(f * 1.5, t, 0.06);
    e.lp.frequency.setTargetAtTime(420 + ratio * 900 + boost * 700, t, 0.08);
    e.dG.gain.setTargetAtTime(on * drift * 0.055 * this.sfxVol, t, 0.05);
    e.dF.frequency.setTargetAtTime(1500 + ratio * 1200, t, 0.1);
    e.oG.gain.setTargetAtTime(on * offroad * 0.09 * this.sfxVol, t, 0.06);
    e.bG.gain.setTargetAtTime(on * boost * 0.07 * this.sfxVol, t, 0.08);
    e.bF.frequency.setTargetAtTime(700 + boost * 900, t, 0.1);
  }
  stopEngine() {
    if (!this.ready || !this._engine) return;
    const e = this._engine, t = this.ctx.currentTime;
    e.out.gain.setTargetAtTime(0, t, 0.08);
    e.dG.gain.setTargetAtTime(0, t, 0.05);
    e.oG.gain.setTargetAtTime(0, t, 0.05);
    e.bG.gain.setTargetAtTime(0, t, 0.05);
  }

  // -------------------------------------------------------------------------
  //  SFX
  // -------------------------------------------------------------------------
  sfx(name, data = 0) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime, bus = this.sfxBus;
    switch (name) {
      case 'click':
        this._tone(t, 620, 0.06, { type: 'triangle', gain: 0.16, to: 840, dest: bus });
        break;
      case 'back':
        this._tone(t, 560, 0.08, { type: 'triangle', gain: 0.13, to: 360, dest: bus });
        break;
      case 'hover':
        this._tone(t, 920, 0.035, { type: 'sine', gain: 0.045, dest: bus });
        break;
      case 'select':
        [660, 880, 1100].forEach((f, i) => this._tone(t + i * 0.055, f, 0.12, { type: 'triangle', gain: 0.12, dest: bus }));
        break;
      case 'start':
        this._tone(t, 520, 0.12, { type: 'square', gain: 0.13, dest: bus });
        this._tone(t + 0.09, 780, 0.2, { type: 'square', gain: 0.12, dest: bus });
        break;
      case 'countdown':
        this._tone(t, 440, 0.18, { type: 'square', gain: 0.19, filter: 2000, dest: bus });
        this._tone(t, 880, 0.14, { type: 'sine', gain: 0.1, dest: bus });
        break;
      case 'go':
        this._tone(t, 990, 0.45, { type: 'square', gain: 0.16, filter: 3200, dest: bus });
        this._tone(t, 1320, 0.4, { type: 'triangle', gain: 0.12, dest: bus });
        break;
      case 'box':
        [660, 880, 1100, 1320].forEach((f, i) => this._tone(t + i * 0.04, f, 0.1, { type: 'triangle', gain: 0.12, dest: bus }));
        break;
      case 'roulette': {
        const now = performance.now();
        if (now - this._lastRoulette < 55) break;
        this._lastRoulette = now;
        this._tone(t, 700 + (data || 0) * 40, 0.03, { type: 'square', gain: 0.055, dest: bus });
        break;
      }
      case 'itemGet':
        [880, 1180, 1480].forEach((f, i) => this._tone(t + i * 0.06, f, 0.2, { type: 'triangle', gain: 0.13, dest: bus }));
        break;
      case 'use':
        this._noise(t, 0.2, { gain: 0.12, freq: 600, to: 2800, q: 1.5, dest: bus });
        this._tone(t, 320, 0.18, { type: 'square', gain: 0.1, to: 760, dest: bus });
        break;
      case 'turbo':
        this._noise(t, 0.65, { gain: 0.25, type: 'bandpass', freq: 500, to: 3400, q: 0.9, dest: bus });
        this._tone(t, 170, 0.55, { type: 'sawtooth', gain: 0.11, to: 680, filter: 1800, dest: bus });
        this._tone(t + 0.06, 880, 0.3, { type: 'triangle', gain: 0.09, to: 1600, dest: bus });
        break;
      case 'driftStart':
        this._noise(t, 0.16, { gain: 0.09, type: 'highpass', freq: 2400, q: 1, dest: bus });
        break;
      case 'driftLevel':
        this._tone(t, data === 1 ? 660 : data === 2 ? 880 : 1180, 0.14, { type: 'triangle', gain: 0.13, to: data === 1 ? 780 : data === 2 ? 1100 : 1580, dest: bus });
        break;
      case 'driftRelease':
        this._noise(t, 0.38, { gain: 0.16, type: 'bandpass', freq: 900, to: 3200, q: 1.2, dest: bus });
        this._tone(t, 480 + (data || 0) * 160, 0.24, { type: 'square', gain: 0.11, to: 920 + (data || 0) * 200, filter: 2600, dest: bus });
        break;
      case 'jump':
        this._tone(t, 260, 0.25, { type: 'triangle', gain: 0.13, to: 620, dest: bus });
        break;
      case 'land':
        this._noise(t, 0.18, { gain: 0.16, type: 'lowpass', freq: 480, q: 0.8, dest: bus });
        this._tone(t, 120, 0.16, { type: 'sine', gain: 0.18, to: 55, dest: bus });
        break;
      case 'rocket':
        this._noise(t, 0.5, { gain: 0.18, freq: 500, to: 2200, q: 1.1, dest: bus });
        this._tone(t, 420, 0.45, { type: 'sawtooth', gain: 0.08, to: 1250, filter: 2000, dest: bus });
        break;
      case 'explosion':
        this._noise(t, 0.55, { gain: 0.42, type: 'lowpass', freq: 1600, to: 180, q: 0.7, dest: bus });
        this._tone(t, 150, 0.5, { type: 'sine', gain: 0.32, to: 38, dest: bus });
        break;
      case 'hit':
        this._tone(t, 380, 0.55, { type: 'sawtooth', gain: 0.14, to: 90, filter: 1200, dest: bus });
        this._noise(t, 0.25, { gain: 0.15, freq: 900, to: 300, q: 1.4, dest: bus });
        break;
      case 'shield':
        this._tone(t, 1250, 0.36, { type: 'sine', gain: 0.12, to: 1800, dest: bus });
        this._tone(t + 0.04, 1560, 0.3, { type: 'triangle', gain: 0.08, dest: bus });
        break;
      case 'shieldBreak':
        this._noise(t, 0.3, { gain: 0.18, type: 'highpass', freq: 2800, q: 1, dest: bus });
        this._tone(t, 1500, 0.28, { type: 'triangle', gain: 0.15, to: 460, dest: bus });
        break;
      case 'banana':
        this._tone(t, 460, 0.22, { type: 'triangle', gain: 0.14, to: 180, dest: bus });
        this._noise(t, 0.16, { gain: 0.08, type: 'bandpass', freq: 1500, q: 2, dest: bus });
        break;
      case 'lap':
        [784, 988].forEach((f, i) => this._tone(t + i * 0.11, f, 0.22, { type: 'triangle', gain: 0.14, dest: bus }));
        break;
      case 'finalLap':
        [659, 784, 988, 1319].forEach((f, i) => this._tone(t + i * 0.1, f, 0.28, { type: 'square', gain: 0.11, filter: 2800, dest: bus }));
        break;
      case 'finish':
        [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => {
          this._tone(t + i * 0.11, f, 0.5, { type: 'square', gain: 0.1, filter: 3600, dest: bus });
          this._tone(t + i * 0.11, f / 2, 0.5, { type: 'triangle', gain: 0.1, dest: bus });
        });
        this._noise(t, 0.9, { gain: 0.08, type: 'highpass', freq: 5000, q: 0.6, dest: bus });
        break;
      case 'best':
        [1047, 1319, 1568, 2093].forEach((f, i) => this._tone(t + i * 0.085, f, 0.32, { type: 'triangle', gain: 0.13, dest: bus }));
        break;
      case 'pop':
        this._noise(t, 0.16, { gain: 0.34, type: 'bandpass', freq: 1300, q: 1.4, dest: bus });
        this._tone(t, 640, 0.16, { type: 'square', gain: 0.15, to: 130, dest: bus });
        break;
      case 'bubble':
        this._tone(t, 300, 0.3, { type: 'sine', gain: 0.15, to: 980, dest: bus });
        this._tone(t + 0.04, 500, 0.2, { type: 'sine', gain: 0.07, to: 1400, dest: bus });
        break;
      case 'balloonOut':
        this._tone(t, 700, 0.5, { type: 'triangle', gain: 0.14, to: 120, dest: bus });
        break;
      case 'bell':
        this._tone(t, 1760, 0.36, { type: 'sine', gain: 0.13, dest: bus });
        this._tone(t + 0.015, 2637, 0.3, { type: 'sine', gain: 0.06, dest: bus });
        this._tone(t + 0.2, 1760, 0.42, { type: 'sine', gain: 0.11, dest: bus });
        this._tone(t + 0.215, 2637, 0.34, { type: 'sine', gain: 0.05, dest: bus });
        break;
      case 'honk':
        this._tone(t, 300, 0.16, { type: 'sawtooth', gain: 0.12, to: 200, filter: 900, dest: bus });
        this._tone(t + 0.02, 150, 0.16, { type: 'square', gain: 0.06, to: 110, filter: 700, dest: bus });
        break;
      case 'warn':
        this._tone(t, 330, 0.1, { type: 'square', gain: 0.08, dest: bus });
        this._tone(t + 0.13, 330, 0.1, { type: 'square', gain: 0.08, dest: bus });
        break;
      default: break;
    }
  }
}

export const audio = new GameAudio();