// ============================================================================
//  KARTOON CUP · 卡趣大奖赛 — Main controller (UI, input, flow, render loop)
// ============================================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  COLORS, DIFFICULTIES, MODES, MODE_ORDER, THEMES, THEME_ORDER, TRACK_DEFS, TRACK_SIZES, TRACK_SIZE_ORDER, medalsFor, GP_POINTS, PELICAN_RIDER,
  CHARACTERS, STAT_LABELS, ITEMS, ITEM_ROULETTE, formatTime, formatGap, clamp, lerp, TAU,
} from './data.js';
import { audio } from './audio.js';
import { Showroom } from './showroom.js';
import { RaceGame } from './race.js';
import { BattleGame } from './battle.js';
import { ICONS, icon, faceSvg } from './icons.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

function hydrate(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => {
    if (el.querySelector('svg')) return;
    const n = el.getAttribute('data-icon');
    if (ICONS[n]) el.innerHTML = ICONS[n];
  });
}

// ---------------------------------------------------------------------------
//  Device / save
// ---------------------------------------------------------------------------
const params = new URLSearchParams(location.search);
const IS_TOUCH = params.get('touch') === '1' || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints || 0) > 0;
if (IS_TOUCH) document.body.classList.add('is-touch');

// ---- Landscape / fullscreen helpers (touch devices) ------------------------
const rotateHintEl = $('#rotateHint');
let rotateDismissed = false;
try { rotateDismissed = sessionStorage.getItem('kc_rotate_skip') === '1'; } catch (e) { /* ignore */ }
function isPortraitView() { return window.innerHeight > window.innerWidth; }
function refreshRotateHint() {
  if (!rotateHintEl) return;
  if (!IS_TOUCH) { rotateHintEl.classList.add('hidden'); return; }
  const onMenu = (state.screen === 'title' || state.screen === 'garage') && !state.game && !state.launching;
  rotateHintEl.classList.toggle('hidden', !(isPortraitView() && onMenu && !rotateDismissed));
}
async function enterLandscape() {
  const el = document.documentElement;
  try {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fsEl) {
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) await req.call(el);
    }
  } catch (e) { /* fullscreen unavailable or blocked */ }
  try {
    if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
    else if (screen.lockOrientation) screen.lockOrientation('landscape');
  } catch (e) {
    if (isPortraitView()) handleToast('请把手机横过来，并确认系统已开启自动旋转', 'info');
  }
  setTimeout(() => { resizeAll && resizeAll(); refreshRotateHint(); }, 260);
}
async function toggleLandscape() {
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (fsEl) {
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { /* ignore */ }
    try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) { /* ignore */ }
    setTimeout(refreshRotateHint, 260);
    return;
  }
  await enterLandscape();
}
function dismissRotateHint() {
  rotateDismissed = true;
  try { sessionStorage.setItem('kc_rotate_skip', '1'); } catch (e) { /* ignore */ }
  refreshRotateHint();
}

const SAVE_KEY = 'kartoon-cup-save-v2';
const DEFAULT_SAVE = {
  settings: { music: 0.55, sfx: 0.78, muted: false, autoAccel: null, quality: 'auto', shake: true, dayNight: true },
  selection: { mode: 'quick', themeId: 'candy', characterId: 'cat', difficulty: 'normal', trackSize: 'std' },
  records: {
    quickBest: { candy: null, neon: null, snow: null },
    timeBest: { candy: null, neon: null, snow: null },
    timeMedal: { candy: 0, neon: 0, snow: 0 },
    battleWins: 0, battlePlayed: 0, battleBest: 0,
    gpCups: 0, gpPlayed: 0, gpBestPoints: 0, gpBestPlace: 0,
    pelicanBest: { candy: null, neon: null, snow: null }, pelicanRides: 0, pelicanWins: 0,
    races: 0, driftTotal: 0,
  },
};

function cloneDefault() { return JSON.parse(JSON.stringify(DEFAULT_SAVE)); }
function loadSave() {
  const base = cloneDefault();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return base;
    const d = JSON.parse(raw);
    if (d && typeof d === 'object') {
      for (const g of ['settings', 'selection', 'records']) {
        if (d[g] && typeof d[g] === 'object') {
          for (const k of Object.keys(base[g])) {
            if (d[g][k] !== undefined && d[g][k] !== null) base[g][k] = d[g][k];
          }
        }
      }
      // allow explicit null for autoAccel
      if (d.settings && d.settings.autoAccel === null) base.settings.autoAccel = null;
      // merge every record map key (including length variants like candy@long / candy@mega)
      const mergeNums = (src, dst) => {
        if (!src || typeof src !== 'object') return;
        for (const k of Object.keys(src)) {
          if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
          if (typeof src[k] === 'number' && Number.isFinite(src[k])) dst[k] = src[k];
        }
      };
      mergeNums(d.records && d.records.quickBest, base.records.quickBest);
      mergeNums(d.records && d.records.timeBest, base.records.timeBest);
      mergeNums(d.records && d.records.timeMedal, base.records.timeMedal);
      mergeNums(d.records && d.records.pelicanBest, base.records.pelicanBest);
    }
  } catch (e) { /* ignore corrupt saves */ }
  return base;
}
let save = loadSave();
const settings = save.settings;
if (!MODES[save.selection.mode]) save.selection.mode = 'quick';
if (!THEMES[save.selection.themeId]) save.selection.themeId = 'candy';
if (!CHARACTERS.some(c => c.id === save.selection.characterId)) save.selection.characterId = 'cat';
if (!DIFFICULTIES[save.selection.difficulty]) save.selection.difficulty = 'normal';
if (params.get('q') === 'low' || params.get('q') === 'high') settings.quality = params.get('q');
settings.music = clamp(Number(settings.music), 0, 1);
settings.sfx = clamp(Number(settings.sfx), 0, 1);
save.records.battleWins = Number(save.records.battleWins) || 0;
save.records.gpCups = Number(save.records.gpCups) || 0;

function saveGame() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ } }
function saveSelection() { save.selection = { ...state.setup }; saveGame(); }
function persistSettings() { save.settings = settings; saveGame(); }
function autoAccelOn() { return settings.autoAccel === null || settings.autoAccel === undefined ? IS_TOUCH : !!settings.autoAccel; }

// ---------------------------------------------------------------------------
//  DOM refs
// ---------------------------------------------------------------------------
const app = $('#app');
const canvas = $('#gl');
const flashEl = $('#flash');
const titleEl = $('#screen-title');
const garageEl = $('#screen-garage');
const guideEl = $('#screen-guide');
const hudEl = $('#hud');
const resultsEl = $('#screen-results');
const resultsWrap = $('#resultsWrap');
const resConfetti = $('#resConfetti');
const pauseOverlay = $('#overlay-pause');
const settingsOverlay = $('#overlay-settings');
const loadingEl = $('#loading');
const loadingTextEl = $('.loading-text', loadingEl);
const toastsEl = $('#toasts');
const countdownEl = $('#countdown');
const wrongWayEl = $('#wrongWay');

const hud = {
  placeChip: $('#placeChip'), placeLabel: $('#placeLabel'), placeNum: $('#placeNum'), placeTotal: $('#placeTotal'), placeSub: $('#placeSub'),
  battleChip: $('#battleChip'), balloonRow: $('#balloonRow'), battleAlive: $('#battleAlive'), battleHits: $('#battleHits'),
  minimap: $('#minimap'), hudTime: $('#hudTime'), hudTimeSub: $('#hudTimeSub'), hudMeta: $('#hudMeta'),
  btnPause: $('#btnPause'), itemSlot: $('#itemSlot'), itemIcon: $('#itemIcon'), itemName: $('#itemName'), itemKey: $('#itemKey'),
  aimLabel: $('#aimLabel'), boostChip: $('#boostChip'),
  speedo: $('#speedo'), driftMeter: $('#driftMeter'), driftLabel: $('#driftLabel'), driftPips: $('#driftPips'), driftFill: $('#driftFill'),
  speedArc: $('#speedArc'), speedNum: $('#speedNum'), keyHints: $('#keyHints'), tcItem: $('#tcItem'), touchControls: $('#touchControls'),
  wrongWay: $('#wrongWay'), dayChip: $('#dayChip'), dayIco: $('#dayIco'), dayText: $('#dayText'),
};
const minimapCtx = hud.minimap.getContext('2d');
const defaultKeyHints = hud.keyHints ? hud.keyHints.innerHTML : '';

const _txt = new WeakMap();
function setText(el, v) {
  if (!el) return;
  const s = String(v);
  if (_txt.get(el) !== s) { _txt.set(el, s); el.textContent = s; }
}
function setHTML(el, html) {
  if (!el) return;
  if (_txt.get(el) !== html) { _txt.set(el, html); el.innerHTML = html; }
}

// ---------------------------------------------------------------------------
//  State
// ---------------------------------------------------------------------------
const state = {
  screen: 'title',
  setup: { mode: save.selection.mode, themeId: save.selection.themeId, characterId: save.selection.characterId, difficulty: save.selection.difficulty, trackSize: save.selection.trackSize || 'std' },
  game: null,            // { kind, inst, mode, themeId, characterId, difficulty, gp, laps, finished }
  launch: null,          // descriptor for retry/restart
  paused: false,
  overlay: null,         // 'pause' | 'settings' | null
  settingsFrom: null,
  guideReturn: 'title',
  gp: null,
  results: null,
  autoPilot: false,
  launching: false,
  effectiveQuality: 'high',
  resultMode: null,
};
app.dataset.screen = 'title';

const keys = { up: false, down: false, left: false, right: false, drift: false };
const touch = { left: false, right: false, accel: false, brake: false, drift: false };
function clearInputs() {
  for (const k of Object.keys(keys)) keys[k] = false;
  for (const k of Object.keys(touch)) touch[k] = false;
  $$('.tc-btn.pressed').forEach(b => b.classList.remove('pressed'));
}

// ---------------------------------------------------------------------------
//  Audio glue
// ---------------------------------------------------------------------------
let musicDesired = 'candy';
function setMusicDesired(type) {
  if (!type || !['candy', 'neon', 'snow', 'battle', 'pelican'].includes(type)) type = 'candy';
  musicDesired = type;
  if (audio.ready) audio.setMusic(type);
}
function ensureAudio() {
  if (!audio.ready) {
    audio.init();
    if (audio.ready) {
      audio.setMusicVolume(settings.music);
      audio.setSfxVolume(settings.sfx);
      audio.setMuted(settings.muted);
      audio.setMusic(musicDesired);
      audio.applyVolumes();
    }
  } else audio.resume();
}
function syncSoundIcons() {
  $$('[data-action="sound"]').forEach(btn => {
    const ico = btn.querySelector('.ico');
    if (ico) ico.innerHTML = ICONS[settings.muted ? 'mute' : 'sound'] || '';
    btn.setAttribute('aria-label', settings.muted ? '开启声音' : '静音');
  });
}
function toggleSound() {
  settings.muted = !settings.muted;
  audio.setMuted(settings.muted);
  syncSoundIcons();
  persistSettings();
  if (!settings.muted) audio.sfx('click');
}

// ---------------------------------------------------------------------------
//  Renderer, composer, showroom
// ---------------------------------------------------------------------------
let renderer = null;
let showroom = null;
let composerWrap = null;
let bootTime = performance.now();

function effectiveQuality() {
  if (settings.quality === 'high' || settings.quality === 'low') return settings.quality;
  const mem = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 4;
  if (IS_TOUCH && (mem < 4 || cores <= 4)) return 'low';
  return 'high';
}

function buildComposer() {
  if (!renderer.capabilities.isWebGL2) return null;
  const pr = 1;
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: IS_TOUCH ? 2 : 4 });
  const comp = new EffectComposer(renderer, rt);
  comp.setPixelRatio(pr);
  const rp = new RenderPass(showroom.scene, showroom.camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.4, 0.55, 0.85);
  const output = new OutputPass();
  comp.addPass(rp); comp.addPass(bloom); comp.addPass(output);
  return { comp, rp, bloom, output };
}

function applyQuality() {
  const q = effectiveQuality();
  state.effectiveQuality = q;
  if (composerWrap) { try { composerWrap.comp.dispose(); } catch (e) { /* noop */ } composerWrap = null; }
  if (q === 'high') {
    try { composerWrap = buildComposer(); } catch (e) { console.warn('[KARTOON] bloom disabled:', e); composerWrap = null; }
  }
  resizeAll();
  syncSettingsUI();
}

function pixelRatio() {
  const dpr = window.devicePixelRatio || 1;
  if (state.effectiveQuality === 'high') return Math.min(dpr, IS_TOUCH ? 1.75 : 2);
  return Math.min(dpr, 1) * 0.8;
}

function resizeAll() {
  if (!renderer) return;
  const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight), aspect = w / h;
  const pr = pixelRatio();
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  if (composerWrap) {
    composerWrap.comp.setPixelRatio(pr);
    composerWrap.comp.setSize(w, h);
  }
  if (showroom) showroom.resize(aspect);
  if (state.game) state.game.inst.resize(aspect);
}

const SHOWROOM_EXPOSURE = { candy: 0.98, neon: 1.04, snow: 0.93 };
const SHOWROOM_BLOOM = { candy: { strength: 0.10, radius: 0.3, threshold: 1.0 }, neon: { strength: 0.55, radius: 0.6, threshold: 0.72 }, snow: { strength: 0.10, radius: 0.3, threshold: 1.0 } };

function render(dt = 0) {
  if (!renderer) return;
  const g = state.game;
  const view = g ? { scene: g.inst.scene, camera: g.inst.camera } : { scene: showroom.scene, camera: showroom.camera };
  const themeId = g ? g.themeId : state.setup.themeId;
  const th = THEMES[themeId] || THEMES.candy;
  let exposure = th.exposure;
  let bloomMul = 1, bloomStrength = th.bloom.strength;
  let bloomRadius = th.bloom.radius, bloomThreshold = th.bloom.threshold;
  if (!g) {
    exposure *= SHOWROOM_EXPOSURE[themeId] || 0.95;
    const sb = SHOWROOM_BLOOM[themeId] || SHOWROOM_BLOOM.candy;
    bloomStrength = sb.strength; bloomRadius = sb.radius; bloomThreshold = sb.threshold;
  }
  if (g && g.inst && g.inst.dayEnv) {
    const de = g.inst.dayEnv;
    exposure = de.exposure;
    bloomStrength = de.bloomStrength;
    bloomRadius = de.bloomRadius;
    bloomThreshold = de.bloomThreshold;
  }
  renderer.toneMappingExposure = exposure;
  if (composerWrap) {
    composerWrap.rp.scene = view.scene;
    composerWrap.rp.camera = view.camera;
    composerWrap.bloom.strength = bloomStrength;
    composerWrap.bloom.radius = bloomRadius;
    composerWrap.bloom.threshold = bloomThreshold;
    composerWrap.comp.render(dt);
  } else {
    renderer.render(view.scene, view.camera);
  }
}

// ---------------------------------------------------------------------------
//  SCREENS: title / garage / guide
// ---------------------------------------------------------------------------
function fmtBest(v) { return typeof v === 'number' && isFinite(v) ? formatTime(v) : '—'; }
// Records are stored per theme + track length ("candy@long"); standard keeps the legacy bare key
function sizeKey(themeId, sizeId) { return (!sizeId || sizeId === 'std') ? themeId : `${themeId}@${sizeId}`; }
function sizeOf(sizeId) { return TRACK_SIZES[sizeId] || TRACK_SIZES.std; }
const MEDAL_NAMES = ['无奖牌', '铜牌', '银牌', '金牌'];

function updateTitleTexts() {
  const ch = CHARACTERS.find(c => c.id === state.setup.characterId) || CHARACTERS[0];
  const th = THEMES[state.setup.themeId] || THEMES.candy;
  const tc = $('#titleCharName'), tt = $('#titleThemeName'), tr = $('#titleRecord');
  if (tc) tc.textContent = `${ch.name} ${ch.en}`;
  if (tt) tt.textContent = th.name;
  if (tr) {
    const rec = save.records;
    const bits = [];
    const zs = state.setup.trackSize || 'std';
    for (const id of THEME_ORDER) {
      const rk = sizeKey(id, zs);
      if (rec.timeBest[rk] != null) bits.push(`计时 ${THEMES[id].name} ${formatTime(rec.timeBest[rk])}`);
      else if (rec.quickBest[rk] != null) bits.push(`竞速 ${THEMES[id].name} ${formatTime(rec.quickBest[rk])}`);
    }
    if (rec.gpCups > 0) bits.push(`卡趣杯 ×${rec.gpCups}`);
    if (rec.battleWins > 0) bits.push(`大乱斗冠军 ×${rec.battleWins}`);
    tr.innerHTML = bits.length ? `最佳纪录：<b>${bits.slice(0, 3).join(' · ')}</b>` : '还没有纪录 · 去写下第一条吧';
  }
}

function showScreen(name) {
  state.screen = name;
  app.dataset.screen = name;
  titleEl.classList.toggle('hidden', name !== 'title');
  garageEl.classList.toggle('hidden', name !== 'garage');
  guideEl.classList.toggle('hidden', name !== 'guide');
  hudEl.classList.add('hidden');
  resultsEl.classList.add('hidden');
  resConfetti.innerHTML = '';
  renderer && renderer.domElement && (app.classList.remove('paused'));
  if (name === 'title' || name === 'garage') {
    audio.duck(false);
    showroom.setLayout(name);
    showroom.setTheme(state.setup.themeId);
    showroom.setCharacter(state.setup.mode === 'pelican' ? 'pelican' : state.setup.characterId);
    setMusicDesired(THEMES[state.setup.themeId].music);
  } else if (name === 'guide') {
    showroom.setLayout('guide');
    showroom.setTheme(state.setup.themeId);
    showroom.setCharacter(state.setup.mode === 'pelican' ? 'pelican' : state.setup.characterId);
  }
  if (name === 'title') updateTitleTexts();
  if (name === 'garage') renderAllGarage();
  syncSoundIcons();
  if (typeof refreshRotateHint === 'function') refreshRotateHint();
}

// ---- Garage rendering ------------------------------------------------------
function renderAllGarage() {
  renderModes(); renderChars(); renderThemes(); renderSizes(); renderDiffs(); renderGarageSummary(); renderGarageTip();
}

function renderModes() {
  const grid = $('#modeGrid');
  grid.innerHTML = MODE_ORDER.map(id => {
    const m = MODES[id];
    return `<button class="mode-card ${state.setup.mode === id ? 'active' : ''} ${m.egg ? 'egg' : ''}" data-mode="${id}" type="button">
      <span class="mc-ico" style="background:linear-gradient(145deg, ${m.egg ? '#FFB020' : m.color}, ${m.egg ? '#FF5C93' : m.color + 'bb'})">${icon(m.icon)}</span>
      <span class="mc-txt"><b>${m.name}${m.egg ? '<em class="mc-egg">彩蛋</em>' : ''}</b><small>${m.en}</small></span>
      <span class="mc-check">${icon('check')}</span>
    </button>`;
  }).join('');
}

function renderChars() {
  const row = $('#charRow');
  if (state.setup.mode === 'pelican') {
    row.innerHTML = `<button class="char-chip pelican-chip active" type="button" style="--accent:${PELICAN_RIDER.ui}">
        <span class="avatar" style="--c1:${PELICAN_RIDER.ui};--c2:${PELICAN_RIDER.ui2}">${faceSvg(PELICAN_RIDER, 46)}</span>
        <b>${PELICAN_RIDER.name}</b>
      </button>
      <span class="pelican-note">${icon('spark')}<span>彩蛋车手 · 6 只鹈鹕同场骑行</span></span>`;
    renderCharDetail();
    return;
  }
  row.innerHTML = CHARACTERS.map(ch => {
    const on = state.setup.characterId === ch.id;
    return `<button class="char-chip ${on ? 'active' : ''}" data-char="${ch.id}" type="button" style="--accent:${ch.ui}">
      <span class="avatar" style="--c1:${ch.ui};--c2:${ch.ui2}">${faceSvg(ch, 46)}</span>
      <b>${ch.name}</b>
    </button>`;
  }).join('');
  renderCharDetail();
}

function renderCharDetail() {
  const box = $('#charDetail');
  const isPel = state.setup.mode === 'pelican';
  const ch = isPel ? PELICAN_RIDER : (CHARACTERS.find(c => c.id === state.setup.characterId) || CHARACTERS[0]);
  const stats = STAT_LABELS.map(s => {
    const val = ch.stats[s.key];
    return `<div class="stat" style="--sc1:${ch.ui};--sc2:${ch.ui2}">
      <span class="st-name">${s.name}</span>
      <span class="st-bar">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= val ? 'on' : ''}"></i>`).join('')}</span>
      <span class="st-val">${val}</span>
    </div>`;
  }).join('');
  box.innerHTML = `<div class="cd-top"><span class="cd-name">${ch.name}</span><span class="cd-en">${ch.en} · No.${ch.number}</span><span class="cd-role">${ch.role}</span></div>
    <p class="cd-desc">${isPel ? '彩蛋模式专属：没有道具、不能漂移，只有一辆装着小鱼和火箭助推器的单车。从午后晴空骑到星夜，看尽一路天光与车灯的变换。' : ch.desc}${isPel ? '<br><b>规则：</b>6 只鹈鹕 · 3 圈 · 难度决定对手速度。' : ''}</p><div class="cd-stats">${stats}</div>`;
}

function renderThemes() {
  const row = $('#themeRow');
  const gp = state.setup.mode === 'gp';
  row.innerHTML = THEME_ORDER.map((id, i) => {
    const th = THEMES[id];
    const active = gp ? i === 0 : state.setup.themeId === id;
    const dimmed = gp && i > 0;
    return `<button class="theme-card ${active ? 'active' : ''} ${dimmed ? 'dimmed' : ''}" data-theme="${id}" type="button" aria-label="${th.name}">
      <span class="th-bg" style="background:${th.css}"></span>
      <span class="th-no">0${i + 1}</span>
      <span class="th-name">${th.name}</span>
      <span class="th-en">${th.en}</span>
      <span class="th-check">${icon('check')}</span>
    </button>`;
  }).join('');
}

function renderSizes() {
  const row = $('#sizeRow'); if (!row) return;
  const cur = state.setup.trackSize || 'std';
  row.innerHTML = TRACK_SIZE_ORDER.map(id => {
    const z = TRACK_SIZES[id];
    return `<button class="size-btn ${cur === id ? 'active' : ''}" data-size="${id}" type="button">
      <span class="sz-top"><b>${z.name}</b><em>${z.tag}</em></span>
      <small>${z.en} · ${z.meters} m</small>
    </button>`;
  }).join('');
  const desc = $('#sizeDesc');
  if (desc) desc.textContent = sizeOf(cur).desc;
}

function renderDiffs() {
  const row = $('#diffRow');
  row.innerHTML = Object.values(DIFFICULTIES).map(d => {
    const on = state.setup.difficulty === d.id;
    const stars = [1, 2, 3].map(i => icon('star', i <= d.stars ? 'on' : '')).join('');
    return `<button class="diff-btn ${on ? 'active' : ''}" data-diff="${d.id}" type="button"><span class="stars">${stars}</span><span>${d.name}</span></button>`;
  }).join('');
  setText($('#diffDesc'), DIFFICULTIES[state.setup.difficulty].desc);
}

function renderGarageSummary() {
  const setup = state.setup;
  const m = MODES[setup.mode], th = THEMES[setup.themeId], d = DIFFICULTIES[setup.difficulty];
  const ch = CHARACTERS.find(c => c.id === setup.characterId) || CHARACTERS[0];
  const sum = $('#setupSummary');
  if (!sum) return;
  const sz = sizeOf(setup.trackSize);
  const szTxt = setup.mode === 'battle' ? '' : ` <i>·</i> ${sz.name} ${sz.tag}`;
  if (setup.mode === 'gp') {
    sum.innerHTML = `三站积分巡回 <i>·</i> 车手 <b>${ch.name}</b> <i>·</i> 难度 <b>${d.name}</b>${szTxt}`;
  } else if (setup.mode === 'pelican') {
    sum.innerHTML = `<b>${m.name}</b> <i>·</i> 彩蛋骑行 <i>·</i> 6 只鹈鹕 <i>·</i> ${th.name}${szTxt} <i>·</i> ${d.name}`;
  } else {
    sum.innerHTML = `<b>${m.name}</b> <i>·</i> ${ch.name} <i>·</i> ${th.name}${szTxt} <i>·</i> ${d.name}`;
  }
  const btnTxt = $('#btnStartText');
  if (btnTxt) btnTxt.textContent = setup.mode === 'gp' ? '开始大奖赛' : setup.mode === 'time' ? '开始计时赛' : setup.mode === 'battle' ? '开始大乱斗' : setup.mode === 'pelican' ? '开始鹈鹕骑行' : '开始比赛';
  app.classList.toggle('pelican-mode', setup.mode === 'pelican');
  document.body.classList.toggle('mode-pelican', setup.mode === 'pelican');
  const note = $('#gpNote');
  if (note) note.classList.toggle('hidden', setup.mode !== 'gp');
}

function renderGarageTip() {
  const setup = state.setup;
  const th = THEMES[setup.themeId];
  const rec = save.records;
  const sz = sizeOf(setup.trackSize);
  const rk = sizeKey(th.id, setup.trackSize);
  const nameEl = $('#gtName'), descEl = $('#gtDesc'), recEl = $('#gtRecord');
  if (!nameEl) return;
  nameEl.textContent = `${th.name} · ${sz.tag}`;
  descEl.textContent = th.desc;
  const szLine = `赛道长度 <b>${sz.name}（${sz.tag}）</b> · 3 圈`;
  let info = '';
  if (setup.mode === 'time') {
    const md = medalsFor(th.id, setup.trackSize);
    info = `计时最佳 <b>${fmtBest(rec.timeBest[rk])}</b> · 最高奖牌 <b>${MEDAL_NAMES[rec.timeMedal[rk] || 0]}</b><br>${szLine}<br>奖牌线：金 ${formatTime(md[0])} / 银 ${formatTime(md[1])} / 铜 ${formatTime(md[2])}`;
  } else if (setup.mode === 'quick') {
    info = `竞速最佳 <b>${fmtBest(rec.quickBest[rk])}</b><br>${szLine} · 6 车 · 第 6 位发车`;
  } else if (setup.mode === 'battle') {
    info = `大乱斗冠军 <b>${rec.battleWins || 0}</b> 次 · 最佳名次 <b>${rec.battleBest ? `第 ${rec.battleBest} 名` : '—'}</b><br>3 个气球 · 4 位选手 · 限时 2 分钟`;
  } else if (setup.mode === 'pelican') {
    const pb = rec.pelicanBest || {};
    info = `彩蛋最佳 <b>${fmtBest(pb[rk])}</b> · 鹈鹕杯夺冠 <b>${rec.pelicanWins || 0}</b> 次<br>${szLine} · 无道具 · 从午后一路骑进星夜`;
  } else {
    info = `卡趣杯冠军 <b>${rec.gpCups || 0}</b> 次 · 最佳积分 <b>${rec.gpBestPoints || 0}</b><br>三站积分：10 / 7 / 5 / 3 / 2 / 1 · ${szLine}`;
  }
  recEl.innerHTML = info;
  descEl.textContent = `${th.desc}（${th.tags.join(' · ')}）`;
}

function setMode(id, silent = false) {
  if (!MODES[id] || state.setup.mode === id) return;
  state.setup.mode = id;
  if (id === 'gp') state.setup.themeId = 'candy';
  if (!silent) audio.sfx('click');
  if (showroom) { showroom.setTheme(state.setup.themeId); showroom.setCharacter(state.setup.mode === 'pelican' ? 'pelican' : state.setup.characterId); }
  setMusicDesired(THEMES[state.setup.themeId].music);
  renderModes(); renderChars(); renderThemes(); renderGarageSummary(); renderGarageTip(); updateTitleTexts();
  saveSelection();
}

function bindGarage() {
  $('#modeGrid').addEventListener('click', e => {
    ensureAudio();
    const b = e.target.closest('.mode-card'); if (!b) return;
    setMode(b.dataset.mode);
  });
  $('#charRow').addEventListener('click', e => {
    ensureAudio();
    const b = e.target.closest('.char-chip'); if (!b) return;
    if (state.setup.mode === 'pelican') return;
    if (!CHARACTERS.some(c => c.id === b.dataset.char)) return;
    if (state.setup.characterId === b.dataset.char) return;
    state.setup.characterId = b.dataset.char;
    audio.sfx('select', 1);
    showroom.setCharacter(b.dataset.char);
    renderChars(); renderGarageSummary(); updateTitleTexts();
    saveSelection();
  });
  $('#themeRow').addEventListener('click', e => {
    ensureAudio();
    const b = e.target.closest('.theme-card'); if (!b) return;
    if (state.setup.mode === 'gp') {
      audio.sfx('back'); handleToast('大奖赛将依次挑战全部三站主题', 'info'); return;
    }
    const id = b.dataset.theme;
    if (state.setup.themeId === id) return;
    state.setup.themeId = id;
    audio.sfx('select', 1);
    showroom.setTheme(id);
    setMusicDesired(THEMES[id].music);
    renderThemes(); renderGarageSummary(); renderGarageTip(); updateTitleTexts();
    saveSelection();
  });
  const sizeRow = $('#sizeRow');
  if (sizeRow) sizeRow.addEventListener('click', e => {
    ensureAudio();
    const b = e.target.closest('.size-btn'); if (!b) return;
    if (state.setup.trackSize === b.dataset.size) return;
    state.setup.trackSize = b.dataset.size;
    audio.sfx('select', 1);
    renderSizes(); renderGarageSummary(); renderGarageTip(); updateTitleTexts();
    saveSelection();
  });
  $('#diffRow').addEventListener('click', e => {
    ensureAudio();
    const b = e.target.closest('.diff-btn'); if (!b) return;
    if (state.setup.difficulty === b.dataset.diff) return;
    state.setup.difficulty = b.dataset.diff;
    audio.sfx('select', 1);
    renderDiffs(); renderGarageSummary();
    saveSelection();
  });
  $('#btnStart').addEventListener('click', () => {
    ensureAudio();
    if (state.launching) return;
    audio.sfx('start');
    startFromSetup();
  });
}

// ---------------------------------------------------------------------------
//  Settings overlay
// ---------------------------------------------------------------------------
function syncSettingsUI() {
  const setMusic = $('#setMusic'), setSfx = $('#setSfx'), setMusicOut = $('#setMusicOut'), setSfxOut = $('#setSfxOut');
  if (!setMusic) return;
  setMusic.value = Math.round(settings.music * 100);
  setSfx.value = Math.round(settings.sfx * 100);
  setMusicOut.textContent = String(Math.round(settings.music * 100));
  setSfxOut.textContent = String(Math.round(settings.sfx * 100));
  const swM = $('#setMuted'), swA = $('#setAutoAccel'), swS = $('#setShake');
  swM.classList.toggle('on', !!settings.muted); swM.setAttribute('aria-checked', settings.muted ? 'true' : 'false');
  const auto = autoAccelOn();
  swA.classList.toggle('on', auto); swA.setAttribute('aria-checked', auto ? 'true' : 'false');
  swS.classList.toggle('on', settings.shake !== false); swS.setAttribute('aria-checked', settings.shake !== false ? 'true' : 'false');
  const swD = $('#setDayNight');
  if (swD) { const dn = settings.dayNight !== false; swD.classList.toggle('on', dn); swD.setAttribute('aria-checked', dn ? 'true' : 'false'); }
  $$('#setQuality button').forEach(b => b.classList.toggle('active', b.dataset.q === settings.quality));
}

function bindSettings() {
  const setMusic = $('#setMusic'), setSfx = $('#setSfx');
  setMusic.addEventListener('input', () => {
    settings.music = Number(setMusic.value) / 100;
    $('#setMusicOut').textContent = setMusic.value;
    audio.setMusicVolume(settings.music);
    persistSettings();
  });
  setSfx.addEventListener('input', () => {
    settings.sfx = Number(setSfx.value) / 100;
    $('#setSfxOut').textContent = setSfx.value;
    audio.setSfxVolume(settings.sfx);
    persistSettings();
  });
  $('#setMuted').addEventListener('click', () => {
    ensureAudio();
    settings.muted = !settings.muted;
    audio.setMuted(settings.muted);
    if (!settings.muted) audio.sfx('click');
    syncSettingsUI(); syncSoundIcons(); persistSettings();
  });
  $('#setAutoAccel').addEventListener('click', () => {
    ensureAudio();
    settings.autoAccel = !autoAccelOn();
    if (state.game && state.game.inst.settings) state.game.inst.settings.autoAccel = settings.autoAccel;
    audio.sfx('click');
    syncSettingsUI(); persistSettings();
  });
  $('#setShake').addEventListener('click', () => {
    ensureAudio();
    settings.shake = !(settings.shake !== false);
    if (state.game && state.game.inst.settings) state.game.inst.settings.shake = settings.shake;
    audio.sfx('click');
    syncSettingsUI(); persistSettings();
  });
  const swDay = $('#setDayNight');
  if (swDay) swDay.addEventListener('click', () => {
    ensureAudio();
    settings.dayNight = !(settings.dayNight !== false);
    if (state.game && state.game.inst && state.game.inst.dayNightOn !== undefined) {
      const inst = state.game.inst;
      inst.dayNightOn = settings.dayNight !== false;
      if (!inst.dayNightOn) { inst.nightT = 0; inst.dayEnv = null; if (inst.world && inst.world.resetDayNight) inst.world.resetDayNight(); if (inst.karts) for (const k of inst.karts) k.night = 0; }
      else if (inst.world) inst.dayEnv = inst.world.setDayNight(clamp(inst.raceTime / inst.dayCycle, 0, 1));
    }
    audio.sfx('click');
    syncSettingsUI(); persistSettings();
  });
  $('#setQuality').addEventListener('click', e => {
    const b = e.target.closest('button[data-q]'); if (!b) return;
    ensureAudio();
    if (settings.quality === b.dataset.q) return;
    settings.quality = b.dataset.q;
    audio.sfx('click');
    applyQuality(); persistSettings();
  });
  $('#btnResetRecords').addEventListener('click', () => {
    ensureAudio();
    audio.sfx('back');
    save.records = cloneDefault().records;
    saveGame();
    updateTitleTexts(); renderGarageTip();
    handleToast('全部纪录已清除', 'info');
    syncSettingsUI();
  });
  $('#setMusic').addEventListener('change', () => audio.sfx('click'));
  $('#setSfx').addEventListener('change', () => audio.sfx('click'));
}

function openSettings() {
  state.settingsFrom = (state.overlay === 'pause' && state.paused) ? 'pause' : null;
  if (state.settingsFrom === 'pause') pauseOverlay.classList.add('hidden');
  state.overlay = 'settings';
  settingsOverlay.classList.remove('hidden');
  syncSettingsUI(); hydrate(settingsOverlay);
  audio.sfx('click');
}

function closeSettings() {
  settingsOverlay.classList.add('hidden');
  audio.sfx('back');
  persistSettings();
  if (state.settingsFrom === 'pause' && state.paused) {
    pauseOverlay.classList.remove('hidden');
    state.overlay = 'pause';
  } else {
    state.overlay = null;
  }
  state.settingsFrom = null;
}

// ---------------------------------------------------------------------------
//  Pause
// ---------------------------------------------------------------------------
function pauseGame() {
  if (!state.game || state.game.finished || state.paused || state.overlay) return;
  state.paused = true; state.overlay = 'pause';
  app.classList.add('paused');
  app.dataset.paused = '1';
  const sub = $('#pauseSub');
  if (sub) sub.textContent = state.game.gp ? `大奖赛第 ${state.game.gp.station + 1} 站进行中，深呼吸再出发。` : '深呼吸，调整好状态再出发。';
  pauseOverlay.classList.remove('hidden');
  hydrate(pauseOverlay);
  audio.duck(true); audio.stopEngine();
  clearInputs();
}

function resumeGame() {
  if (!state.game || !state.paused) return;
  state.paused = false; state.overlay = null; state.settingsFrom = null;
  delete app.dataset.paused;
  app.classList.remove('paused');
  pauseOverlay.classList.add('hidden');
  settingsOverlay.classList.add('hidden');
  audio.duck(false); audio.sfx('click');
  clearInputs();
  lastFrame = performance.now();
}

// ---------------------------------------------------------------------------
//  Toasts / countdown / flash
// ---------------------------------------------------------------------------
const TOAST_ICON = { boost: 'spark', super: 'spark', rocket: 'rocket', hit: 'target', shield: 'shield', jump: 'boost', rank: 'trophy', best: 'star', final: 'flag', warn: 'target', info: 'spark' };
function handleToast(text, kind = 'info') {
  if (!toastsEl) return;
  while (toastsEl.children.length >= 3) toastsEl.removeChild(toastsEl.firstChild);
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `<span class="t-ico">${ICONS[TOAST_ICON[kind] || 'spark'] || ''}</span><span>${text}</span>`;
  toastsEl.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, 1750);
}

let cdTimer = 0;
function showCountdown(text, kind = '') {
  countdownEl.className = `countdown ${kind}`;
  countdownEl.textContent = text;
  void countdownEl.offsetWidth;
  countdownEl.classList.add('show');
  clearTimeout(cdTimer);
  cdTimer = setTimeout(() => countdownEl.classList.remove('show'), 960);
}
function handleCountdown(v) {
  if (typeof v === 'number') showCountdown(String(v));
  else if (v === 'GO') showCountdown('GO!', 'go');
  else if (v === 'FINISH') showCountdown('FINISH!', 'finish');
  else if (v === 'WIN') showCountdown('WIN!', 'finish');
}
let flashAnim = null;
function handleFlash(color, alpha = 0.3) {
  if (!flashEl) return;
  flashEl.style.background = color || '#fff';
  if (flashEl.animate) {
    if (flashAnim) { try { flashAnim.cancel(); } catch (e) { /* noop */ } }
    flashAnim = flashEl.animate([{ opacity: alpha }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
  }
}

// ---------------------------------------------------------------------------
//  Minimap
// ---------------------------------------------------------------------------
function makeRaceMap(track) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of track.P) { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z; }
  const cx = 180, cy = 180, R = 138;
  const scale = Math.min((R * 2) / Math.max(1e-3, maxX - minX), (R * 2) / Math.max(1e-3, maxZ - minZ));
  const ox = cx - ((minX + maxX) / 2) * scale, oy = cy - ((minZ + maxZ) / 2) * scale;
  const pts = track.P.map(p => [p.x * scale + ox, p.z * scale + oy]);
  return { pts, scale, ox, oy };
}

function drawKartArrow(ctx, x, y, yaw, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI - yaw);
  ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(9.5, 9.5); ctx.lineTo(0, 4.5); ctx.lineTo(-9.5, 9.5); ctx.closePath();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(8,10,30,.85)'; ctx.lineWidth = 3.5; ctx.lineJoin = 'round';
  ctx.stroke(); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, TAU); ctx.fillStyle = color; ctx.fill();
  ctx.restore();
}

function drawMinimap(g) {
  const ctx = minimapCtx; if (!ctx) return;
  ctx.clearRect(0, 0, 360, 360);
  const th = THEMES[g.themeId] || THEMES.candy;
  if (g.kind === 'battle') {
    const arena = g.inst.arena; const R = arena.radius || 40; const s = 130 / R; const cx = 180, cy = 180;
    ctx.beginPath(); ctx.arc(cx, cy, 130, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.42)'; ctx.stroke();
    if (arena.obstacles) for (const o of arena.obstacles) {
      ctx.beginPath(); ctx.arc(cx + o.x * s, cy + o.z * s, Math.max(3, o.r * s), 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fill();
    }
    for (const p of g.inst.pickups || []) if (p.active) {
      ctx.beginPath(); ctx.arc(cx + p.x * s, cy + p.z * s, 4.5, 0, TAU);
      ctx.fillStyle = '#C4B5FD'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    for (const k of g.inst.karts) {
      if (k.isPlayer || k.eliminated) continue;
      ctx.beginPath(); ctx.arc(cx + k.x * s, cy + k.z * s, 6.5, 0, TAU);
      ctx.fillStyle = k.character.ui; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(8,10,30,.6)'; ctx.stroke();
    }
    const k = g.inst.player;
    if (k && !k.eliminated) drawKartArrow(ctx, cx + k.x * s, cy + k.z * s, k.yaw, k.character.ui);
    return;
  }
  if (!g.map) g.map = makeRaceMap(g.inst.track);
  const md = g.map;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  md.pts.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(8,10,30,.78)'; ctx.lineWidth = 18; ctx.stroke();
  ctx.strokeStyle = th.minimap; ctx.lineWidth = 5; ctx.globalAlpha = 0.9; ctx.stroke(); ctx.globalAlpha = 1;
  // start line
  const s0 = md.pts[0];
  ctx.beginPath(); ctx.arc(s0[0], s0[1], 5.5, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(8,10,30,.7)'; ctx.stroke();
  // AI dots
  for (const k of g.inst.karts) {
    if (k.isPlayer) continue;
    const x = k.x * md.scale + md.ox, y = k.z * md.scale + md.oy;
    ctx.beginPath(); ctx.arc(x, y, 6.5, 0, TAU);
    ctx.fillStyle = k.character.ui; ctx.fill();
    ctx.lineWidth = 2.2; ctx.strokeStyle = 'rgba(8,10,30,.65)'; ctx.stroke();
  }
  const k = g.inst.player;
  if (k) drawKartArrow(ctx, k.x * md.scale + md.ox, k.z * md.scale + md.oy, k.yaw, k.character.ui);
}

// ---------------------------------------------------------------------------
//  HUD
// ---------------------------------------------------------------------------
let hudCache = {};
function resetHud() {
  hudCache = { battle: undefined, balloons: -1, hits: -1, alive: -1, placeKey: '', placeMode: '', timeMain: '', itemState: '', rollKey: '', chip: '', chipShield: false, driftPct: -1, driftLvl: -1, driftActive: null, speed: -1, tcReady: null, wrong: null, aim: '', meta: '' };
  hud.battleChip.classList.add('hidden');
  hud.dayChip.className = 'day-chip glass-chip hidden';
  hud.itemSlot.classList.remove('hidden');
  hud.placeChip.classList.remove('hidden', 'p1', 'p2', 'p3');
  hud.balloonRow.innerHTML = '';
  hud.itemSlot.classList.remove('has-item', 'rolling');
  hud.itemSlot.style.removeProperty('--item-col');
  hud.itemIcon.innerHTML = icon('bubble', 'empty');
  setText(hud.itemName, '道具');
  hud.aimLabel.classList.add('hidden');
  hud.boostChip.classList.add('hidden');
  hud.boostChip.classList.remove('shield');
  hud.wrongWay.classList.add('hidden');
  hud.driftMeter.className = 'drift-meter';
  hud.driftMeter.style.display = '';
  hud.driftFill.style.width = '0%';
  setText(hud.driftLabel, '漂移蓄力');
  setText(hud.driftPips, 'Lv 0');
  setText(hud.placeLabel, '名次');
  setText(hud.placeNum, '6');
  setText(hud.placeTotal, '/ 6');
  setText(hud.placeSub, '圈数 0 / 3');
  setText(hud.hudTime, '0:00.00');
  setText(hud.hudTimeSub, '最快圈 --:--.--');
  setText(hud.speedNum, '0');
  hud.speedArc.style.strokeDashoffset = '273';
  hud.speedo.style.setProperty('--speed-col', '#5EE7FF');
  hud.tcItem.classList.remove('ready');
  toastsEl.innerHTML = '';
  countdownEl.className = 'countdown';
  countdownEl.textContent = '';
}

function balloonSvg(color, pop = false) {
  return `<svg viewBox="0 0 26 36" class="${pop ? 'pop' : ''}"><ellipse cx="13" cy="13.5" rx="10" ry="12.2" fill="${color}" stroke="rgba(255,255,255,.85)" stroke-width="1.6"/><path d="M13 25.7l-2.3 3 2.3 2.2 2.3-2.2z" fill="rgba(255,255,255,.88)"/><path d="M13 30.9c-1.6 1.6 1.6 2.4 0 4.2" fill="none" stroke="rgba(255,255,255,.7)" stroke-width="1.3" stroke-linecap="round"/><ellipse cx="9" cy="9" rx="2.4" ry="3.8" fill="rgba(255,255,255,.55)" transform="rotate(24 9 9)"/></svg>`;
}

function updateHUD(g) {
  if (!g || state.game !== g) return;
  const inst = g.inst, p = inst.player; if (!p) return;
  const isBattle = g.kind === 'battle';
  const isTT = g.mode === 'time';
  const isPelican = g.mode === 'pelican';
  const noItem = isTT || isPelican;
  document.body.classList.toggle('mode-pelican', isPelican);

  // ---- left chip(s) ---------------------------------------------------------
  if (isBattle) {
    if (!hudCache.battle) {
      hudCache.battle = true;
      hud.battleChip.classList.remove('hidden'); hud.placeChip.classList.add('hidden');
      hud.driftMeter.style.display = 'none';
    }
    const b = clamp(p.balloons | 0, 0, 3);
    if (hudCache.balloons !== b) {
      hudCache.balloons = b;
      const ch = p.character;
      const cols = [ch.ui, ch.ui2, '#' + (ch.accent || 0xFFFFFF).toString(16).padStart(6, '0')];
      hud.balloonRow.innerHTML = [0, 1, 2].map(i => balloonSvg(cols[i], i >= b)).join('');
    }
    const hits = (p.stats && p.stats.hits) || 0;
    if (hudCache.hits !== hits) { hudCache.hits = hits; setText(hud.battleHits, `击破 ${hits}`); }
    const alive = inst.karts.filter(k => !k.eliminated).length;
    if (hudCache.alive !== alive) { hudCache.alive = alive; setText(hud.battleAlive, `${alive} 人存活`); }
  } else {
    if (hudCache.battle !== false) {
      hudCache.battle = false;
      hud.battleChip.classList.add('hidden'); hud.placeChip.classList.remove('hidden');
      hud.driftMeter.style.display = isPelican ? 'none' : '';
    }
    if (hudCache.noItem !== noItem) { hudCache.noItem = noItem; hud.itemSlot.classList.toggle('hidden', noItem); }
    if (hudCache.pelicanHints !== isPelican) {
      hudCache.pelicanHints = isPelican;
      hud.keyHints.innerHTML = isPelican
        ? '<span><kbd>W</kbd><kbd>↑</kbd>加速</span><span><kbd>A</kbd><kbd>D</kbd>转向</span><span><kbd>R</kbd>复位</span><span><kbd>Esc</kbd>暂停</span>'
        : defaultKeyHints;
    }
    if (isTT) {
      const lap = Math.min(g.laps, p.lapsDone + 1);
      const key = `tt${lap}`;
      if (hudCache.placeKey !== key || hudCache.placeMode !== 'tt') {
        hudCache.placeKey = key; hudCache.placeMode = 'tt';
        setText(hud.placeLabel, '当前圈'); setText(hud.placeNum, String(lap)); setText(hud.placeTotal, `/ ${g.laps}`);
        hud.placeChip.classList.remove('p1', 'p2', 'p3');
      }
      const best = p.bestLap != null ? formatTime(p.bestLap) : '--:--.--';
      setText(hud.placeSub, `最佳 ${best}`);
    } else {
      const pl = p.place || 1;
      if (hudCache.placeKey !== pl || hudCache.placeMode !== 'race') {
        hudCache.placeKey = pl; hudCache.placeMode = 'race';
        setText(hud.placeLabel, '名次 / POSITION'); setText(hud.placeNum, String(pl)); setText(hud.placeTotal, `/ ${inst.karts.length}`);
        hud.placeChip.classList.toggle('p1', pl === 1); hud.placeChip.classList.toggle('p2', pl === 2); hud.placeChip.classList.toggle('p3', pl === 3);
      }
      const lap = Math.min(g.laps, p.lapsDone + 1);
      setText(hud.placeSub, `圈数 ${lap} / ${g.laps}`);
    }
  }

  // ---- timer ----------------------------------------------------------------
  if (isBattle) {
    const remain = Math.max(0, (inst.timeLimit || 120) - (inst.matchTime || 0));
    setText(hud.hudTime, formatTime(remain));
    setText(hud.hudTimeSub, inst.state === 'racing' || inst.state === 'finishing' ? '剩余时间' : (inst.state === 'countdown' || inst.state === 'intro' ? '准备开始' : '本局结束'));
  } else {
    setText(hud.hudTime, formatTime(inst.raceTime || 0));
    if (isTT) setText(hud.hudTimeSub, `个人最佳 ${fmtBest(save.records.timeBest[sizeKey(g.themeId, g.trackSize)])}`);
    else setText(hud.hudTimeSub, `最快圈 ${p.bestLap != null ? formatTime(p.bestLap) : '--:--.--'}`);
  }

  // ---- item slot ------------------------------------------------------------
  const rolling = !isBattle && p.roulette > 0;
  const item = p.item || null;
  let slotKey = 'empty', rollKey = '', slotIcon = 'bubble', slotName = '道具', slotColor = '';
  if (rolling) {
    const idx = Math.floor((p.rouletteTime || 0) * 12) % ITEM_ROULETTE.length;
    rollKey = 'r' + idx;
    slotKey = 'rolling';
    const def = ITEMS[ITEM_ROULETTE[idx]];
    slotIcon = def.icon; slotName = '抽取中…'; slotColor = def.color;
  } else if (item && ITEMS[item]) {
    const def = ITEMS[item];
    slotKey = 'has:' + item;
    slotIcon = def.icon; slotName = def.name; slotColor = def.color;
  }
  if (hudCache.itemState !== slotKey || (rolling && hudCache.rollKey !== rollKey)) {
    hudCache.itemState = slotKey; hudCache.rollKey = rollKey;
    hud.itemSlot.classList.toggle('rolling', rolling);
    hud.itemSlot.classList.toggle('has-item', slotKey.startsWith('has:'));
    if (slotColor) hud.itemSlot.style.setProperty('--item-col', slotColor); else hud.itemSlot.style.removeProperty('--item-col');
    hud.itemIcon.innerHTML = slotKey === 'empty' ? icon('bubble', 'empty') : icon(slotIcon);
    setText(hud.itemName, slotName);
    hud.itemSlot.setAttribute('aria-label', slotKey === 'empty' ? '道具栏（空）' : slotName);
  }
  const ready = !!item && !rolling && inst.state === 'racing';
  if (hudCache.tcReady !== ready) { hudCache.tcReady = ready; hud.tcItem.classList.toggle('ready', ready); }

  // aim label (battle)
  let aim = '';
  if (isBattle && item === 'bubble' && inst.aimTarget && inst.state === 'racing') aim = inst.aimTarget.character.name;
  if (hudCache.aim !== aim) {
    hudCache.aim = aim;
    if (aim) { setText(hud.aimLabel, `锁定 ${aim}`); hud.aimLabel.classList.remove('hidden'); }
    else hud.aimLabel.classList.add('hidden');
  }

  // boost / shield chip
  let chipText = '', shield = false;
  if (p.boostTime > 0) chipText = `加速 ${p.boostTime.toFixed(1)}s`;
  else if (!isBattle && p.shieldTime > 0) { chipText = `护盾 ${p.shieldTime.toFixed(1)}s`; shield = true; }
  if (hudCache.chip !== chipText || hudCache.chipShield !== shield) {
    hudCache.chip = chipText; hudCache.chipShield = shield;
    if (chipText) { setText(hud.boostChip, chipText); hud.boostChip.classList.remove('hidden'); hud.boostChip.classList.toggle('shield', shield); }
    else hud.boostChip.classList.add('hidden');
  }

  // day-night phase chip (all race tracks while the day-night cycle is on)
  if (hud.dayChip) {
    if (!isBattle && inst.dayNightOn) {
      const ph = nightPhase(inst.nightT || 0);
      if (hudCache.day !== ph.key) {
        hudCache.day = ph.key;
        hud.dayChip.className = `day-chip glass-chip ${ph.key}`;
        hud.dayIco.innerHTML = icon(ph.icon);
        setText(hud.dayText, ph.name);
      }
    } else if (hudCache.day !== 'off') {
      hudCache.day = 'off';
      hud.dayChip.className = 'day-chip glass-chip hidden';
    }
  }

  // wrong way
  const wrong = !isBattle && !isTT && !isPelican && p.wrongTime > 0.55 && inst.state === 'racing' && !p.finished;
  if (hudCache.wrong !== wrong) { hudCache.wrong = wrong; hud.wrongWay.classList.toggle('hidden', !wrong); }

  // drift meter
  if (!isBattle && !isPelican) {
    const dr = p.drift || { active: false, charge: 0, level: 0 };
    const active = !!dr.active;
    const pct = Math.round(clamp(active ? dr.charge : 0, 0, 2.5) / 2.5 * 1000) / 10;
    if (hudCache.driftPct !== pct) { hudCache.driftPct = pct; hud.driftFill.style.width = pct + '%'; }
    const lvl = active ? (dr.level || 0) : 0;
    if (hudCache.driftLvl !== lvl || hudCache.driftActive !== active) {
      hudCache.driftLvl = lvl; hudCache.driftActive = active;
      hud.driftMeter.classList.toggle('active', active);
      hud.driftMeter.classList.toggle('lvl1', active && lvl === 1);
      hud.driftMeter.classList.toggle('lvl2', active && lvl === 2);
      hud.driftMeter.classList.toggle('lvl3', active && lvl === 3);
      setText(hud.driftLabel, active ? ['蓄力中', 'Lv1 青焰', 'Lv2 橙焰', 'Lv3 粉焰'][lvl] : '漂移蓄力');
      setText(hud.driftPips, active ? `Lv ${lvl}` : 'Lv 0');
    }
  }

  // speedometer
  const kmh = Math.round(Math.abs(p.speed || 0) * 3.4);
  if (hudCache.speed !== kmh) {
    hudCache.speed = kmh;
    setText(hud.speedNum, String(kmh));
    const ratio = clamp(kmh / 300, 0, 1);
    hud.speedArc.style.strokeDashoffset = String(273 * (1 - ratio));
    const col = kmh >= 250 ? '#FF5C93' : kmh >= 185 ? '#FFD23F' : '#5EE7FF';
    hud.speedo.style.setProperty('--speed-col', col);
  }

  drawMinimap(g);
}

// ---------------------------------------------------------------------------
//  Game lifecycle
// ---------------------------------------------------------------------------
function disposeScene(scene) {
  if (!scene) return;
  const mats = new Set(), texs = new Set();
  scene.traverse(o => {
    if (o.geometry && o.geometry.dispose) o.geometry.dispose();
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) {
      if (!m) continue;
      mats.add(m);
      for (const k of ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap']) if (m[k]) texs.add(m[k]);
    }
  });
  mats.forEach(m => { try { m.dispose(); } catch (e) { /* noop */ } });
  texs.forEach(t => { try { t.dispose(); } catch (e) { /* noop */ } });
  try { scene.clear(); } catch (e) { /* noop */ }
  if (renderer) { renderer.renderLists.dispose(); }
}

function stopCurrentGame() {
  if (state.game) {
    audio.stopEngine();
    try { disposeScene(state.game.inst.scene); } catch (e) { console.warn('[KARTOON] dispose:', e); }
    state.game = null;
  }
  delete app.dataset.paused;
  delete app.dataset.resultMode;
}

function showLoading(text) {
  if (loadingTextEl) loadingTextEl.textContent = text || '正在搭建童话赛道…';
  loadingEl.classList.remove('done');
}
function hideLoading() { loadingEl.classList.add('done'); }

function makeGP() {
  return { station: 0, totals: {}, stations: [], characterId: state.setup.characterId, difficulty: state.setup.difficulty, trackSize: state.setup.trackSize || 'std' };
}

function createGame(cfg) {
  stopCurrentGame();
  const kind = cfg.mode === 'battle' ? 'battle' : 'race';
  const sizeId = (cfg.trackSize && TRACK_SIZES[cfg.trackSize]) ? cfg.trackSize : ((cfg.gp && cfg.gp.trackSize) || state.setup.trackSize || 'std');
  const size = sizeOf(sizeId);
  const gameSettings = { autoAccel: autoAccelOn(), shake: settings.shake !== false, dayNight: settings.dayNight !== false };
  const common = {
    themeId: cfg.themeId, characterId: cfg.characterId, difficulty: cfg.difficulty,
    settings: gameSettings, quality: state.effectiveQuality,
    onCountdown: handleCountdown, onToast: handleToast, onFinish: handleFinish, onFlash: handleFlash,
  };
  let inst;
  if (kind === 'battle') inst = new BattleGame(common);
  else inst = new RaceGame({ ...common, mode: cfg.mode, laps: 3, trackSize: sizeId });
  inst.resize(window.innerWidth / Math.max(1, window.innerHeight));
  const th = THEMES[cfg.themeId];
  state.game = { kind, inst, mode: cfg.mode, themeId: cfg.themeId, characterId: cfg.characterId, difficulty: cfg.difficulty, gp: cfg.gp || null, laps: 3, finished: false, trackSize: sizeId };
  state.launch = { kind, mode: cfg.mode, themeId: cfg.themeId, characterId: cfg.characterId, difficulty: cfg.difficulty, trackSize: sizeId };
  state.results = null; state.paused = false; state.overlay = null; state.settingsFrom = null; state.screen = kind;
  app.classList.remove('paused');
  app.dataset.screen = kind; app.dataset.theme = cfg.themeId; app.dataset.mode = cfg.mode;
  titleEl.classList.add('hidden'); garageEl.classList.add('hidden'); guideEl.classList.add('hidden');
  resultsEl.classList.add('hidden'); pauseOverlay.classList.add('hidden'); settingsOverlay.classList.add('hidden');
  resConfetti.innerHTML = '';
  hudEl.classList.remove('hidden');
  resetHud();
  const sizeTag = kind === 'battle' ? '' : ` · ${size.name} ${size.tag}`;
  const metaText = cfg.mode === 'pelican'
    ? `${MODES.pelican.name} · ${th.name} · 彩蛋模式${sizeTag}`
    : `${MODES[cfg.mode].name} · ${th.name}${sizeTag}${cfg.mode === 'gp' && cfg.gp ? ` · 第 ${cfg.gp.station + 1}/${THEME_ORDER.length} 站` : cfg.mode === 'time' ? ' · 3 圈计时' : cfg.mode === 'battle' ? ' · 活到最后' : ' · 3 圈'}`;
  setText(hud.hudMeta, metaText);
  setMusicDesired(kind === 'battle' ? 'battle' : cfg.mode === 'pelican' ? 'pelican' : th.music);
  audio.duck(false);
  clearInputs();
  lastFrame = performance.now();
  hideLoading();
}

function launchWithLoading(fn, text) {
  if (state.launching) return;
  state.launching = true;
  showLoading(text);
  const run = () => {
    try { fn(); }
    catch (err) {
      console.error('[KARTOON] launch failed', err);
      state.launching = false;
      hideLoading();
      stopCurrentGame();
      state.gp = null;
      showScreen('garage');
      handleToast('赛道加载失败，请重试', 'warn');
    }
    state.launching = false;
  };
  requestAnimationFrame(() => requestAnimationFrame(run));
}

function startFromSetup() {
  if (state.launching || state.game) return;
  const setup = state.setup;
  if (setup.mode === 'gp') {
    if (!state.gp) state.gp = makeGP();
    const gp = state.gp;
    const themeId = THEME_ORDER[gp.station];
    launchWithLoading(() => createGame({ mode: 'gp', themeId, characterId: gp.characterId, difficulty: gp.difficulty, gp }), `第 ${gp.station + 1} 站 · ${THEMES[themeId].name}`);
  } else {
    const { mode, themeId, characterId, difficulty } = setup;
    const text = mode === 'battle' ? '气球竞技场加载中…' : mode === 'time' ? '计时赛道加载中…' : '正在搭建童话赛道…';
    launchWithLoading(() => createGame({ mode, themeId, characterId, difficulty, gp: null }), text);
  }
}

function retryCurrent() {
  if (state.launching) return;
  const L = state.launch;
  if (!L) return;
  audio.sfx('start');
  if (state.overlay === 'pause') { state.paused = false; state.overlay = null; app.classList.remove('paused'); audio.duck(false); pauseOverlay.classList.add('hidden'); }
  if (L.mode === 'gp' && state.gp) {
    const gp = state.gp; const themeId = THEME_ORDER[gp.station];
    launchWithLoading(() => createGame({ mode: 'gp', themeId, characterId: gp.characterId, difficulty: gp.difficulty, gp }), `重新开始 · 第 ${gp.station + 1} 站`);
  } else {
    launchWithLoading(() => createGame({ ...L, mode: L.mode, gp: null }), '重新开始比赛');
  }
}

function gpNext() {
  const gp = state.gp;
  if (!gp || state.launching) return;
  if (gp.station >= THEME_ORDER.length - 1) return;
  audio.sfx('start');
  gp.station++;
  state.setup.themeId = THEME_ORDER[gp.station];
  const themeId = THEME_ORDER[gp.station];
  launchWithLoading(() => createGame({ mode: 'gp', themeId, characterId: gp.characterId, difficulty: gp.difficulty, gp }), `第 ${gp.station + 1} 站 · ${THEMES[themeId].name}`);
}

function gpRestart() {
  if (state.launching) return;
  audio.sfx('start');
  state.gp = makeGP();
  state.setup.themeId = THEME_ORDER[0];
  const gp = state.gp;
  launchWithLoading(() => createGame({ mode: 'gp', themeId: THEME_ORDER[0], characterId: gp.characterId, difficulty: gp.difficulty, gp }), `第 1 站 · ${THEMES[THEME_ORDER[0]].name}`);
}

function endGameToMenu(dest) {
  audio.sfx('back');
  audio.duck(false);
  state.paused = false; state.overlay = null; state.settingsFrom = null; state.results = null; state.resultMode = null;
  app.classList.remove('paused');
  pauseOverlay.classList.add('hidden'); settingsOverlay.classList.add('hidden');
  clearInputs();
  stopCurrentGame();
  state.gp = null; state.launch = null;
  showScreen(dest);
}

// ---------------------------------------------------------------------------
//  Finish → results
// ---------------------------------------------------------------------------
function medalFor(total, medals) {
  if (!medals) return 0;
  if (total <= medals[0]) return 3;
  if (total <= medals[1]) return 2;
  if (total <= medals[2]) return 1;
  return 0;
}

function computeGPStandings(gp) {
  const n = gp.stations.length;
  const arr = CHARACTERS.map((ch, order) => {
    const stations = gp.stations.map(st => {
      const e = st.entries.find(x => x.character.id === ch.id);
      const place = e ? e.place : 6;
      return { themeId: st.themeId, place, points: GP_POINTS[place - 1] || 0 };
    });
    const points = stations.reduce((a, b) => a + b.points, 0);
    const bestPlace = stations.length ? Math.min(...stations.slice(0, n).map(s => s.place)) : 6;
    return { character: ch, points, stations, bestPlace, order };
  });
  arr.sort((a, b) => b.points - a.points || a.bestPlace - b.bestPlace || a.order - b.order);
  arr.forEach((s, i) => { s.place = i + 1; });
  return arr;
}

function handleFinish(result) {
  const g = state.game;
  if (!g || g.finished) return;
  g.finished = true;
  state.paused = false;
  clearInputs();
  state.resultMode = result.mode;
  app.dataset.resultMode = result.mode;
  const rec = save.records;
  const meta = { newRecord: false, firstRecord: false };
  const mode = result.mode;
  const rk = sizeKey(result.themeId, result.trackSize || g.trackSize || 'std');

  if (mode === 'quick') {
    const prev = rec.quickBest[rk];
    if (prev == null || result.totalTime < prev) {
      meta.firstRecord = prev == null; meta.newRecord = prev != null;
      rec.quickBest[rk] = result.totalTime;
    }
    rec.races = (rec.races || 0) + 1;
  } else if (mode === 'time') {
    const prev = rec.timeBest[rk];
    if (prev == null || result.totalTime < prev) {
      meta.firstRecord = prev == null; meta.newRecord = prev != null;
      rec.timeBest[rk] = result.totalTime;
    }
    const m = medalFor(result.totalTime, result.medals);
    result.medal = m;
    rec.timeMedal[rk] = Math.max(rec.timeMedal[rk] || 0, m);
    rec.races = (rec.races || 0) + 1;
    if (m > 0) meta.medal = m;
  } else if (mode === 'battle') {
    rec.battlePlayed = (rec.battlePlayed || 0) + 1;
    if (result.place === 1) rec.battleWins = (rec.battleWins || 0) + 1;
    rec.battleBest = rec.battleBest ? Math.min(rec.battleBest, result.place) : result.place;
    rec.races = (rec.races || 0) + 1;
    meta.won = result.place === 1;
  } else if (mode === 'pelican') {
    const pb = rec.pelicanBest || (rec.pelicanBest = {});
    const prev = pb[rk];
    if (prev == null || result.totalTime < prev) {
      meta.firstRecord = prev == null; meta.newRecord = prev != null;
      pb[rk] = result.totalTime;
    }
    rec.pelicanRides = (rec.pelicanRides || 0) + 1;
    if (result.place === 1) rec.pelicanWins = (rec.pelicanWins || 0) + 1;
    rec.races = (rec.races || 0) + 1;
    meta.won = result.place === 1;
  } else if (mode === 'gp') {
    const gp = g.gp || state.gp;
    if (gp) {
      gp.stations.push({
        themeId: result.themeId,
        entries: result.entries.map(e => ({ ...e })),
        place: result.place, bestLap: result.bestLap, totalTime: result.totalTime,
      });
      for (const e of result.entries) gp.totals[e.character.id] = (gp.totals[e.character.id] || 0) + (GP_POINTS[e.place - 1] || 0);
      const isFinal = gp.station >= THEME_ORDER.length - 1;
      meta.standings = computeGPStandings(gp);
      meta.me = meta.standings.find(s => s.character.id === gp.characterId);
      meta.isFinal = isFinal;
      meta.points = GP_POINTS[result.place - 1] || 0;
      meta.nextTheme = isFinal ? null : THEME_ORDER[gp.station + 1];
      if (isFinal) {
        meta.champion = meta.me.place === 1;
        rec.gpPlayed = (rec.gpPlayed || 0) + 1;
        if (meta.champion) rec.gpCups = (rec.gpCups || 0) + 1;
        rec.gpBestPoints = Math.max(rec.gpBestPoints || 0, meta.me.points);
        rec.gpBestPlace = rec.gpBestPlace ? Math.min(rec.gpBestPlace, meta.me.place) : meta.me.place;
        rec.races = (rec.races || 0) + 1;
      }
    }
  }
  if (result.stats && result.stats.driftCount) rec.driftTotal = (rec.driftTotal || 0) + result.stats.driftCount;
  saveGame();
  if (meta.newRecord || meta.medal === 3) { try { audio.sfx('best'); } catch (e) { /* noop */ } }
  state.results = { result, meta };
  showResults(g, result, meta);
}

// ---- results builders ------------------------------------------------------
const ACT = (action, iconName, label, cls = 'btn-ghost') => `<button class="btn ${cls}" data-action="${action}" type="button">${icon(iconName)}<span>${label}</span></button>`;

function rankBadge(place) {
  const cls = place === 1 ? 'gold' : place === 2 ? 'silver' : place === 3 ? 'bronze' : '';
  const suf = place === 1 ? 'ST' : place === 2 ? 'ND' : place === 3 ? 'RD' : 'TH';
  return `<div class="res-rank-badge ${cls}"><span class="rb-label">名次</span><span class="rb-num">${place}</span><span class="rb-suf">${suf}</span></div>`;
}
function medalBadge(m) {
  const cls = ['', 'bronze', 'silver', 'gold'][m] || '';
  const ch = ['—', '铜', '银', '金'][m] || '—';
  return `<div class="res-rank-badge ${cls}"><span class="rb-label">${m ? '奖牌' : '完赛'}</span><span class="rb-num">${ch}</span><span class="rb-suf">${m ? 'MEDAL' : 'FINISH'}</span></div>`;
}
const pill = (iconName, text, cls = '') => `<span class="res-pill ${cls}">${icon(iconName)}<span>${text}</span></span>`;
const statBox = (label, value, unit = '') => `<div class="res-stat"><small>${label}</small><b>${value}${unit ? `<small> ${unit}</small>` : ''}</b></div>`;

function avatarMini(ch) {
  return `<span class="mini-av" style="--c1:${ch.ui};--c2:${ch.ui2}">${faceSvg(ch, 30)}</span>`;
}
function driverCell(ch, isPlayer) {
  return `<div class="c-driver">${avatarMini(ch)}<div class="c-name"><b>${ch.name}${isPlayer ? '<span class="you-tag">你</span>' : ''}</b><small>${ch.en} · ${ch.role}</small></div></div>`;
}
function raceRows(entries, withPoints = false) {
  return entries.map(e => {
    const p = e.place, ch = e.character;
    const placeCls = p <= 3 ? 'p' + p : '';
    const timeMain = p === 1 ? formatTime(e.time) : formatGap(e.gap);
    const timeSub = p === 1 ? '完赛时间' : formatTime(e.time);
    const pts = withPoints ? `<td class="c-pts">+${GP_POINTS[p - 1] || 0}</td>` : '';
    return `<tr class="${e.isPlayer ? 'me' : ''}">
      <td class="c-place ${placeCls}">${p}</td>
      <td>${driverCell(ch, e.isPlayer)}</td>
      <td class="c-time">${timeMain}<span class="c-sub">${timeSub}</span></td>${pts}
    </tr>`;
  }).join('');
}

function gpProgressHtml(gp, isFinal) {
  return `<div class="gp-progress">${THEME_ORDER.map((id, i) => {
    const th = THEMES[id];
    const done = isFinal || i < gp.station;
    const now = !isFinal && i === gp.station;
    return `<span class="gp-step ${done ? 'done' : ''} ${now ? 'now' : ''}">${done ? icon('check') : '<span class="gp-dot"></span>'}${th.name}</span>${i < THEME_ORDER.length - 1 ? '<span style="opacity:.35;font-weight:900">→</span>' : ''}`;
  }).join('')}</div>`;
}

function quickResultsHTML(g, result, meta) {
  const th = THEMES[result.themeId];
  const place = result.place;
  const title = place === 1 ? '冠军冲线！' : place === 2 ? '亚军！差一点就登顶' : place === 3 ? '季军登上领奖台' : `第 ${place} 名 · 继续冲刺`;
  const badges = [];
  if (meta.newRecord) badges.push(pill('spark', '新纪录', 'new'));
  else if (meta.firstRecord) badges.push(pill('spark', '首次纪录'));
  if (place <= 3) badges.push(pill('trophy', place === 1 ? '最高领奖台' : '登上领奖台', 'gold'));
  const rk = sizeKey(result.themeId, result.trackSize);
  const sz = sizeOf(result.trackSize);
  if (save.records.quickBest[rk] === result.totalTime) badges.push(pill('medal', `赛道最佳 ${formatTime(result.totalTime)}`));
  const sub = `${MODES.quick.name} · ${th.name} · ${sz.name} ${sz.tag} · 难度 <b>${DIFFICULTIES[result.difficulty].name}</b> · 最快圈 <b>${formatTime(result.bestLap)}</b> · 极速 <b>${result.topSpeed} km/h</b>`;
  const stats = result.stats || {};
  return `<div class="res-card">
    <div class="res-head">
      ${rankBadge(place)}
      <div class="res-headline">
        <div class="res-eyebrow">${icon('bolt')}<span>QUICK RACE · ${th.en}</span></div>
        <h2 class="res-title">${title}</h2>
        <p class="res-sub">${sub}</p>
        <div class="res-badges">${badges.join('')}</div>
      </div>
    </div>
    <div class="res-grid">
      <div class="res-card-box glass"><div class="rb-title"><span>比赛成绩</span><small>RACE RESULT</small></div><table class="res-table">${raceRows(result.entries)}</table></div>
      <div class="res-side-col">
        <div class="res-card-box glass"><div class="rb-title"><span>本局数据</span><small>STATS</small></div><div class="res-stats">
          ${statBox('最快单圈', formatTime(result.bestLap))}${statBox('漂移次数', stats.driftCount || 0)}${statBox('小喷次数', stats.boostCount || 0)}${statBox('极速', result.topSpeed, 'km/h')}
        </div></div>
        <div class="res-card-box glass"><div class="rb-title"><span>赛道纪录</span><small>YOUR BEST</small></div>
          <div class="res-stat" style="width:100%"><small>${th.name} · ${sz.name} 竞速最佳</small><b>${fmtBest(save.records.quickBest[rk])}</b></div>
        </div>
      </div>
    </div>
    <div class="res-actions">${ACT('retry', 'restart', '再来一局', 'btn-primary btn-lg')}${ACT('results-garage', 'gear', '更换设置')}${ACT('results-title', 'home', '返回主页')}</div>
  </div>`;
}

function timeResultsHTML(g, result, meta) {
  const th = THEMES[result.themeId];
  const m = result.medal || 0;
  const title = m === 3 ? '金牌圈速！' : m === 2 ? '银牌圈速！' : m === 1 ? '铜牌圈速！' : '完成计时赛';
  const badges = [];
  if (meta.newRecord) badges.push(pill('spark', '新纪录', 'new'));
  else if (meta.firstRecord) badges.push(pill('spark', '首次纪录'));
  if (m > 0) badges.push(pill('medal', `${MEDAL_NAMES[m]}达成`, 'gold'));
  const rk = sizeKey(result.themeId, result.trackSize);
  const sz = sizeOf(result.trackSize);
  badges.push(pill('stopwatch', `最佳 ${fmtBest(save.records.timeBest[rk])}`));
  const sub = `${th.name} · ${sz.name} ${sz.tag} · 3 圈计时 · 难度 <b>${DIFFICULTIES[result.difficulty].name}</b> · 最快单圈 <b>${formatTime(result.bestLap)}</b> · 极速 <b>${result.topSpeed} km/h</b>`;
  const laps = result.lapTimes.map((t, i) => `<div class="lap-row ${Math.abs(t - result.bestLap) < 1e-6 ? 'best' : ''}"><span>第 ${i + 1} 圈${Math.abs(t - result.bestLap) < 1e-6 ? ' · 最快' : ''}</span><b>${formatTime(t)}</b></div>`).join('');
  const medals = [0, 1, 2].map(i => {
    const cls = ['gold', 'silver', 'bronze'][i];
    const label = ['金牌', '银牌', '铜牌'][i];
    const thr = result.medals[i];
    const earned = result.totalTime <= thr;
    return `<div class="medal-item ${cls} ${earned ? 'earned' : ''}">${icon('medal')}<b>${label}</b><small>≤ ${formatTime(thr)}</small></div>`;
  }).join('');
  const stats = result.stats || {};
  return `<div class="res-card">
    <div class="res-head">
      ${medalBadge(m)}
      <div class="res-headline">
        <div class="res-eyebrow">${icon('stopwatch')}<span>TIME TRIAL · ${th.en}</span></div>
        <h2 class="res-title">${title}</h2>
        <p class="res-sub">${sub}</p>
        <div class="res-badges">${badges.join('')}</div>
      </div>
    </div>
    <div class="res-grid">
      <div class="res-card-box glass">
        <div class="rb-title"><span>总成绩</span><small>TOTAL TIME</small></div>
        <div style="display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;padding:2px 2px 10px"><b style="font-family:var(--display);font-weight:900;font-size:42px;line-height:1;letter-spacing:.01em">${formatTime(result.totalTime)}</b><span style="font-size:12px;font-weight:700;color:var(--ink-soft)">${th.name} · 3 圈总用时</span></div>
        <div class="lap-list">${laps}</div>
      </div>
      <div class="res-side-col">
        <div class="res-card-box glass"><div class="rb-title"><span>奖牌挑战</span><small>MEDALS</small></div><div class="medal-strip">${medals}</div></div>
        <div class="res-card-box glass"><div class="rb-title"><span>本局数据</span><small>STATS</small></div><div class="res-stats">
          ${statBox('最快单圈', formatTime(result.bestLap))}${statBox('漂移次数', stats.driftCount || 0)}${statBox('小喷次数', stats.boostCount || 0)}${statBox('极速', result.topSpeed, 'km/h')}
        </div></div>
      </div>
    </div>
    <div class="res-actions">${ACT('retry', 'restart', '再计时一次', 'btn-primary btn-lg')}${ACT('results-garage', 'gear', '更换设置')}${ACT('results-title', 'home', '返回主页')}</div>
  </div>`;
}

function battleResultsHTML(g, result, meta) {
  const th = THEMES[result.themeId];
  const won = result.place === 1;
  const hits = (result.player && result.player.hits) || (result.stats && result.stats.hits) || 0;
  const left = result.player ? result.player.balloons : 0;
  const title = won ? '大乱斗冠军！' : result.finishReason === 'timeup' ? '时间到！' : '气球被全部击破';
  const badges = [];
  if (won) badges.push(pill('balloon', '最后的气球王', 'gold'));
  badges.push(pill('target', `击破 ${hits} 个气球`));
  badges.push(pill('shield', `剩余 ${left} 个气球`));
  const sub = won
    ? `你坚持到了最后，成为 ${th.name} 竞技场里唯一的幸存者！`
    : `止步 <b>第 ${result.place} 名</b>，击破 <b>${hits}</b> 个气球。抢箱子、瞄准最近的对手，下一局一定行！`;
  const rows = result.entries.map(e => {
    const p = e.place, ch = e.character;
    const placeCls = p <= 3 ? 'p' + p : '';
    return `<tr class="${e.isPlayer ? 'me' : ''}">
      <td class="c-place ${placeCls}">${p}</td>
      <td>${driverCell(ch, e.isPlayer)}</td>
      <td class="c-time">${e.balloons} 个气球<span class="c-sub">${e.eliminated ? '已出局' : '存活到最后'}</span></td>
      <td class="c-stat">击破 ${e.hits || 0}</td>
    </tr>`;
  }).join('');
  const st = result.stats || {};
  return `<div class="res-card">
    <div class="res-head">
      ${rankBadge(result.place)}
      <div class="res-headline">
        <div class="res-eyebrow">${icon('balloon')}<span>BALLOON BATTLE · ${th.en}</span></div>
        <h2 class="res-title">${title}</h2>
        <p class="res-sub">${sub}</p>
        <div class="res-badges">${badges.join('')}</div>
      </div>
    </div>
    <div class="res-grid">
      <div class="res-card-box glass"><div class="rb-title"><span>对战排名</span><small>BATTLE RESULT</small></div><table class="res-table">${rows}</table></div>
      <div class="res-side-col">
        <div class="res-card-box glass"><div class="rb-title"><span>本局数据</span><small>STATS</small></div><div class="res-stats">
          ${statBox('击破气球', hits)}${statBox('被击破', st.hitsTaken || 0)}${statBox('存活时间', formatTime(result.totalTime))}${statBox('胜场累计', save.records.battleWins || 0, '次')}
        </div></div>
      </div>
    </div>
    <div class="res-actions">${ACT('retry', 'restart', '再来一局', 'btn-primary btn-lg')}${ACT('results-garage', 'gear', '更换设置')}${ACT('results-title', 'home', '返回主页')}</div>
  </div>`;
}

function gpStationResultsHTML(g, result, meta) {
  const gp = g.gp;
  const th = THEMES[result.themeId];
  const place = result.place;
  const title = `第 ${gp.station + 1} 站 · ${place === 1 ? '分站冠军！' : place === 2 ? '分站亚军' : place === 3 ? '分站季军' : `第 ${place} 名`}`;
  const badges = [pill('trophy', `+${meta.points} 积分`, 'gold')];
  if (place <= 3) badges.push(pill('flag', `分站第 ${place} 名`));
  badges.push(pill('spark', `总积分 ${meta.me ? meta.me.points : 0}`));
  const sub = `在 ${th.name} 收获 <b>${meta.points}</b> 积分，三站总积分 <b>${meta.me ? meta.me.points : 0}</b> 分（暂列第 <b>${meta.me ? meta.me.place : '-'}</b> 名）。下一站：<b>${THEMES[meta.nextTheme].name}</b>`;
  const rowsStanding = meta.standings.map(s => `<tr class="${s.character.id === gp.characterId ? 'me' : ''}">
    <td class="c-place ${s.place <= 3 ? 'p' + s.place : ''}">${s.place}</td>
    <td>${driverCell(s.character, s.character.id === gp.characterId)}</td>
    <td class="c-time">${s.points}<span class="c-sub">总积分</span></td>
  </tr>`).join('');
  return `<div class="res-card">
    ${gpProgressHtml(gp, false)}
    <div class="res-head">
      ${rankBadge(place)}
      <div class="res-headline">
        <div class="res-eyebrow">${icon('trophy')}<span>GRAND PRIX · STAGE ${gp.station + 1} / ${THEME_ORDER.length} · ${th.en}</span></div>
        <h2 class="res-title">${title}</h2>
        <p class="res-sub">${sub}</p>
        <div class="res-badges">${badges.join('')}</div>
      </div>
    </div>
    <div class="res-grid">
      <div class="res-card-box glass"><div class="rb-title"><span>分站成绩</span><small>积分 10 · 7 · 5 · 3 · 2 · 1</small></div><table class="res-table">${raceRows(result.entries, true)}</table></div>
      <div class="res-side-col">
        <div class="res-card-box glass"><div class="rb-title"><span>积分榜</span><small>STANDINGS</small></div><table class="res-table">${rowsStanding}</table></div>
      </div>
    </div>
    <div class="res-actions">${ACT('gp-next', 'arrowRight', `前往下一站：${THEMES[meta.nextTheme].name}`, 'btn-primary btn-lg')}${ACT('gp-quit', 'exit', '退出大奖赛')}</div>
  </div>`;
}

function gpFinalResultsHTML(g, result, meta) {
  const gp = g.gp;
  const me = meta.me;
  const champ = meta.champion;
  const title = champ ? '卡趣杯总冠军！' : `大奖赛第 ${me.place} 名`;
  const badges = [];
  if (champ) badges.push(pill('trophy', '卡趣杯 · GRAND PRIX CUP', 'gold'));
  badges.push(pill('spark', `总积分 ${me.points} 分`));
  badges.push(pill('flag', `分站 ${me.stations.map(s => '第' + s.place + '名').join(' · ')}`));
  const sub = champ
    ? `三站 <b>${me.points}</b> 分登顶！糖果海湾、霓虹港湾与云端雪峰都见证了你的冠军之路。`
    : `三站总积分 <b>${me.points}</b> 分，最终位列 <b>第 ${me.place} 名</b>。调整车手与漂移节奏，下一届卡趣杯再战！`;
  const rows = meta.standings.map(s => {
    const st = s.stations.map((x, i) => `${THEMES[THEME_ORDER[i]].name.slice(0, 2)} ${x.place}`).join(' · ');
    return `<tr class="${s.character.id === gp.characterId ? 'me' : ''}">
      <td class="c-place ${s.place <= 3 ? 'p' + s.place : ''}">${s.place}</td>
      <td><div class="c-driver">${avatarMini(s.character)}<div class="c-name"><b>${s.character.name}${s.character.id === gp.characterId ? '<span class="you-tag">你</span>' : ''}</b><small>${st}</small></div></div></td>
      <td class="c-pts" style="width:74px;font-size:19px">${s.points}<span class="c-sub" style="display:inline;margin-left:2px">分</span></td>
    </tr>`;
  }).join('');
  const mine = me.stations.map((s, i) => `<div class="lap-row"><span>${THEMES[THEME_ORDER[i]].name} · 第 ${s.place} 名</span><b>${s.points} 分</b></div>`).join('');
  return `<div class="res-card">
    ${gpProgressHtml(gp, true)}
    <div class="res-head">
      ${rankBadge(me.place)}
      <div class="res-headline">
        <div class="res-eyebrow">${icon('trophy')}<span>GRAND PRIX · FINAL STANDINGS</span></div>
        <h2 class="res-title">${title}</h2>
        <p class="res-sub">${sub}</p>
        <div class="res-badges">${badges.join('')}</div>
      </div>
    </div>
    <div class="res-grid">
      <div class="res-card-box glass"><div class="rb-title"><span>三站总积分榜</span><small>FINAL STANDINGS</small></div><table class="res-table">${rows}</table></div>
      <div class="res-side-col">
        <div class="res-card-box glass"><div class="rb-title"><span>你的三站战绩</span><small>YOUR RALLY</small></div><div class="lap-list">${mine}</div></div>
        <div class="res-card-box glass"><div class="rb-title"><span>赛事荣誉</span><small>HONOURS</small></div><div class="res-stats">
          ${statBox('卡趣杯冠军', save.records.gpCups || 0, '次')}${statBox('最佳总积分', save.records.gpBestPoints || 0, '分')}
        </div></div>
      </div>
    </div>
    <div class="res-actions">${ACT('gp-restart', 'restart', '再来一届', 'btn-primary btn-lg')}${ACT('results-garage', 'gear', '更换设置')}${ACT('results-title', 'home', '返回主页')}</div>
  </div>`;
}

function launchConfetti(colors, count = 56) {
  resConfetti.innerHTML = '';
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const s = document.createElement('i');
    const size = 6 + Math.random() * 9;
    s.style.left = (Math.random() * 100) + '%';
    s.style.width = size + 'px';
    s.style.height = (size * 0.45 + Math.random() * size * 0.8) + 'px';
    s.style.background = colors[i % colors.length];
    s.style.animationDuration = (2.4 + Math.random() * 2.4) + 's';
    s.style.animationDelay = (Math.random() * 0.9) + 's';
    s.style.setProperty('--dx', ((Math.random() - 0.5) * 240) + 'px');
    s.style.setProperty('--rot', (540 + Math.random() * 900) + 'deg');
    frag.appendChild(s);
  }
  resConfetti.appendChild(frag);
}

function nightPhase(t) {
  if (t < 0.24) return { key: 'p0', name: '午后晴空', icon: 'sun', en: 'AFTERNOON' };
  if (t < 0.5) return { key: 'p1', name: '金色黄昏', icon: 'sunset', en: 'GOLDEN HOUR' };
  if (t < 0.78) return { key: 'p2', name: '暮色渐浓', icon: 'sunset', en: 'DUSK' };
  return { key: 'p3', name: '星夜流光', icon: 'moon', en: 'STARRY NIGHT' };
}

function pelicanResultsHTML(g, result, meta) {
  const th = THEMES[result.themeId];
  const place = result.place;
  const ph = nightPhase(result.nightT != null ? result.nightT : 1);
  const rk = sizeKey(result.themeId, result.trackSize);
  const sz = sizeOf(result.trackSize);
  const prevBest = (save.records.pelicanBest || {})[rk];
  const title = place === 1 ? '鹈鹕夺冠！一路骑进星夜' : place === 2 ? '亚军鹈鹕！夜风里差一点' : place === 3 ? `季军鹈鹕！登上领奖台` : `第 ${place} 名 · 铃铛再响一次`;
  const badges = [];
  if (meta.newRecord) badges.push(pill('spark', '彩蛋新纪录', 'new'));
  else if (meta.firstRecord) badges.push(pill('spark', '首次完赛'));
  if (place === 1) badges.push(pill('trophy', '鹈鹕杯冠军', 'gold'));
  badges.push(pill(ph.icon, `骑行于${ph.name.replace('骑行', '')}`));
  badges.push(pill('bike', `彩蛋最佳 ${fmtBest(prevBest)}`));
  const sub = `${MODES.pelican.name} · ${th.name} · ${sz.name} ${sz.tag} · 彩蛋模式 <b>${ph.en}</b> · 6 只鹈鹕 3 圈 · 最快圈 <b>${formatTime(result.bestLap)}</b> · 极速 <b>${result.topSpeed} km/h</b>`;
  const laps = result.lapTimes.map((t, i) => `<div class="lap-row ${Math.abs(t - result.bestLap) < 1e-6 ? 'best' : ''}"><span>第 ${i + 1} 圈${Math.abs(t - result.bestLap) < 1e-6 ? ' · 最快' : ''}</span><b>${formatTime(t)}</b></div>`).join('');
  const journey = `<div class="day-journey">
      <span class="dj-step p0">${icon('sun')}<b>午后</b><small>晴空出发</small></span><i class="dj-line"></i>
      <span class="dj-step p1">${icon('sunset')}<b>黄昏</b><small>金色逆光</small></span><i class="dj-line"></i>
      <span class="dj-step p2">${icon('sunset')}<b>暮色</b><small>路灯亮起</small></span><i class="dj-line"></i>
      <span class="dj-step p3">${icon('moon')}<b>星夜</b><small>车灯与星光</small></span>
    </div>`;
  return `<div class="res-card pelican-res">
    <div class="res-head">
      ${rankBadge(place)}
      <div class="res-headline">
        <div class="res-eyebrow">${icon('bird')}<span>PELICAN RIDE · EASTER EGG · ${th.en}</span></div>
        <h2 class="res-title">${title}</h2>
        <p class="res-sub">${sub}</p>
        <div class="res-badges">${badges.join('')}</div>
      </div>
    </div>
    ${journey}
    <div class="res-grid">
      <div class="res-card-box glass"><div class="rb-title"><span>鹈鹕杯成绩</span><small>PELICAN CUP</small></div><table class="res-table">${raceRows(result.entries)}</table></div>
      <div class="res-side-col">
        <div class="res-card-box glass"><div class="rb-title"><span>骑行数据</span><small>RIDE STATS</small></div><div class="res-stats">
          ${statBox('总用时', formatTime(result.totalTime))}${statBox('最快单圈', formatTime(result.bestLap))}${statBox('极速', result.topSpeed, 'km/h')}${statBox('完赛名次', `第 ${place} 名`)}
        </div></div>
        <div class="res-card-box glass"><div class="rb-title"><span>三圈用时</span><small>LAPS</small></div><div class="lap-list">${laps}</div></div>
        <div class="res-card-box glass"><div class="rb-title"><span>彩蛋纪录</span><small>EASTER EGG BEST</small></div>
          <div class="res-stat" style="width:100%"><small>${th.name} · ${sz.name} 鹈鹕骑行最佳</small><b>${fmtBest(prevBest)}</b></div>
        </div>
      </div>
    </div>
    <div class="res-actions">${ACT('retry', 'restart', '再骑一圈', 'btn-primary btn-lg')}${ACT('results-garage', 'gear', '更换设置')}${ACT('results-title', 'home', '返回主页')}</div>
  </div>`;
}

function buildResultsHTML(g, result, meta) {
  switch (result.mode) {
    case 'quick': return quickResultsHTML(g, result, meta);
    case 'time': return timeResultsHTML(g, result, meta);
    case 'battle': return battleResultsHTML(g, result, meta);
    case 'pelican': return pelicanResultsHTML(g, result, meta);
    case 'gp': return meta.isFinal ? gpFinalResultsHTML(g, result, meta) : gpStationResultsHTML(g, result, meta);
    default: return '';
  }
}

function showResults(g, result, meta) {
  hudEl.classList.add('hidden');
  const toastEl = $('#toasts'); if (toastEl) toastEl.innerHTML = '';
  const cdEl = $('#countdown'); if (cdEl) cdEl.className = '';
  clearInputs();
  // safety: stop any paused state
  state.paused = false; state.overlay = null;
  app.classList.remove('paused');
  pauseOverlay.classList.add('hidden'); settingsOverlay.classList.add('hidden');
  resultsWrap.innerHTML = buildResultsHTML(g, result, meta);
  hydrate(resultsWrap);
  resultsWrap.scrollTop = 0;
  resultsEl.classList.remove('hidden');
  app.dataset.screen = 'results';
  state.screen = 'results';
  audio.duck(false);
  setMusicDesired(g.kind === 'battle' ? 'battle' : result.mode === 'pelican' ? 'pelican' : THEMES[g.themeId].music);
  const th = THEMES[result.themeId] || THEMES.candy;
  let confetti = false;
  if (result.mode === 'quick') confetti = result.place <= 3;
  else if (result.mode === 'pelican') confetti = result.place <= 3;
  else if (result.mode === 'time') confetti = (result.medal || 0) >= 2;
  else if (result.mode === 'battle') confetti = result.place === 1;
  else if (result.mode === 'gp') confetti = meta.isFinal ? meta.champion : result.place === 1;
  if (confetti) launchConfetti([th.accent, th.accent2, th.accent3, '#FFFFFF', th.minimap, '#FFD23F']);
  else resConfetti.innerHTML = '';
}

// ---------------------------------------------------------------------------
//  Actions & input
// ---------------------------------------------------------------------------
function useItem() {
  const g = state.game;
  if (!g || state.paused || state.overlay) return;
  const p = g.inst.player;
  if (!p || g.inst.state !== 'racing') return;
  if (g.kind === 'battle') { if (p.item && !p.eliminated) g.inst.usePlayerItem(); return; }
  if (p.item && p.roulette <= 0 && p.spinTime <= 0) g.inst.usePlayerItem();
}

document.addEventListener('click', e => {
  ensureAudio();
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  switch (action) {
    case 'sound': toggleSound(); break;
    case 'open-guide': {
      if (state.game) break;
      state.guideReturn = state.screen === 'guide' ? state.guideReturn : state.screen;
      audio.sfx('click');
      showScreen('guide');
      break;
    }
    case 'close-guide': {
      audio.sfx('back');
      showScreen(state.guideReturn || 'title');
      break;
    }
    case 'rotate': toggleLandscape(); break;
    case 'open-settings': openSettings(); break;
    case 'close-settings': closeSettings(); break;
    case 'goto-garage': {
      if (state.game) break;
      audio.sfx('click');
      if (el.dataset.mode && MODES[el.dataset.mode]) setMode(el.dataset.mode, true);
      showScreen('garage');
      break;
    }
    case 'goto-title': {
      if (state.game) break;
      audio.sfx('back');
      showScreen('title');
      break;
    }
    case 'resume': resumeGame(); break;
    case 'restart': retryCurrent(); break;
    case 'quit-race': {
      audio.sfx('back');
      audio.duck(false);
      state.paused = false; state.overlay = null; app.classList.remove('paused');
      pauseOverlay.classList.add('hidden');
      endGameToMenu('garage');
      break;
    }
    case 'retry': retryCurrent(); break;
    case 'results-garage': endGameToMenu('garage'); break;
    case 'results-title': endGameToMenu('title'); break;
    case 'gp-next': gpNext(); break;
    case 'gp-quit': endGameToMenu('title'); break;
    case 'gp-restart': gpRestart(); break;
    default: break;
  }
});

hud.btnPause.addEventListener('click', e => { e.preventDefault(); ensureAudio(); pauseGame(); });
hud.itemSlot.addEventListener('click', e => { e.preventDefault(); ensureAudio(); useItem(); });

// touch controls
$$('.tc-btn').forEach(btn => {
  const key = btn.dataset.touch;
  const isItem = btn.id === 'tcItem';
  const down = e => {
    e.preventDefault();
    ensureAudio();
    if (!state.game || state.paused || state.overlay) return;
    btn.classList.add('pressed');
    if (isItem) { useItem(); return; }
    if (key) touch[key] = true;
    try { btn.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
  };
  const up = e => {
    btn.classList.remove('pressed');
    if (key) touch[key] = false;
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
  btn.addEventListener('contextmenu', e => e.preventDefault());
});

window.addEventListener('keydown', e => {
  ensureAudio();
  const code = e.code;
  if (state.game && !state.overlay) {
    if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' || code === 'Space') e.preventDefault();
    if (e.repeat) return;
  }
  if (e.repeat) return;
  if (code === 'Escape') {
    if (state.overlay === 'settings') { closeSettings(); return; }
    if (state.overlay === 'pause') { resumeGame(); return; }
    if (state.screen === 'guide') { audio.sfx('back'); showScreen(state.guideReturn || 'title'); return; }
    if (state.game && !state.paused) { pauseGame(); return; }
    return;
  }
  if (code === 'KeyP') {
    if (state.overlay === 'settings') return;
    if (state.overlay === 'pause') { resumeGame(); return; }
    if (state.game && !state.paused && !state.overlay) pauseGame();
    return;
  }
  if (state.screen === 'guide') {
    if (code === 'Enter') { audio.sfx('back'); showScreen(state.guideReturn || 'title'); }
    return;
  }
  if (state.overlay) return;
  if (!state.game) return;
  if (code === 'KeyW' || code === 'ArrowUp') keys.up = true;
  else if (code === 'KeyS' || code === 'ArrowDown') keys.down = true;
  else if (code === 'KeyA' || code === 'ArrowLeft') keys.left = true;
  else if (code === 'KeyD' || code === 'ArrowRight') keys.right = true;
  else if (code === 'Space') keys.drift = true;
  else if (code === 'KeyE' || code === 'Enter') useItem();
  else if (code === 'KeyR') {
    if (state.game.kind === 'race' && state.game.inst.state === 'racing') {
      state.game.inst.resetPlayer(); audio.sfx('land'); handleToast('已复位到赛道中央', 'info');
    }
  }
});

window.addEventListener('keyup', e => {
  const code = e.code;
  if (code === 'KeyW' || code === 'ArrowUp') keys.up = false;
  else if (code === 'KeyS' || code === 'ArrowDown') keys.down = false;
  else if (code === 'KeyA' || code === 'ArrowLeft') keys.left = false;
  else if (code === 'KeyD' || code === 'ArrowRight') keys.right = false;
  else if (code === 'Space') keys.drift = false;
});

window.addEventListener('blur', () => {
  clearInputs();
  if (state.game && !state.paused && !state.game.finished && !state.overlay) pauseGame();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.game && !state.paused && !state.game.finished && !state.overlay) pauseGame();
});

// ---------------------------------------------------------------------------
//  Input application & debug autopilot
// ---------------------------------------------------------------------------
function applyInput(g) {
  const pi = g.inst.playerInput;
  const steer = (keys.right || touch.right ? 1 : 0) - (keys.left || touch.left ? 1 : 0);
  pi.accel = !!(keys.up || touch.accel);
  pi.brake = !!(keys.down || touch.brake);
  pi.steer = steer;
  pi.drift = !!(keys.drift || touch.drift);
}

function applyAutopilot(g) {
  const inst = g.inst, k = inst.player; if (!k) return;
  const pi = inst.playerInput;
  if (g.kind === 'race') {
    const tr = inst.track;
    if (inst.state === 'countdown') { pi.accel = inst.countdown <= 0.38; pi.brake = false; pi.steer = 0; pi.drift = false; return; }
    if (inst.state !== 'racing' || k.finished) { pi.accel = true; pi.brake = false; pi.steer = 0; pi.drift = false; return; }
    const lookS = k.s + 12 + Math.max(0, k.speed) * 0.25;
    const li = Math.floor(tr.idxFromS(lookS)) % tr.N;
    const target = tr.samplePosS(lookS, tr.raceLine[li] * 0.85);
    const diff = Math.atan2(target.x - k.x, target.z - k.z) - k.yaw;
    const d = Math.atan2(Math.sin(diff), Math.cos(diff));
    const steer = clamp(-d * 2.8, -1, 1);
    pi.accel = true; pi.brake = false; pi.steer = steer;
    const i0 = Math.round(k.idx) % tr.N;
    let tight = 0; for (let j = 2; j < 22; j += 3) tight = Math.max(tight, Math.abs(tr.curvature[(i0 + j) % tr.N]));
    const wantDrift = Math.abs(steer) > 0.55 && tight > 0.012 && k.speed > 22;
    pi.drift = k.drift.active ? (Math.abs(d) > 0.12 || k.drift.charge < 1.2) : wantDrift;
    if (k.item && k.roulette <= 0 && k.spinTime <= 0) inst.usePlayerItem();
  } else {
    if (inst.state === 'countdown') { pi.accel = inst.countdown <= 0.38; pi.brake = false; pi.steer = 0; pi.drift = false; return; }
    if (inst.state !== 'racing' || k.eliminated) { pi.accel = inst.state === 'countdown'; pi.brake = false; pi.steer = 0; pi.drift = false; return; }
    let tx = 0, tz = 0, best = 1e9, found = false;
    const R = inst.arena.radius;
    // nearest pickup, preferring ones reasonably inside the arena
    for (const pu of inst.pickups || []) if (pu.active) {
      const pr = Math.hypot(pu.x, pu.z);
      const d = Math.hypot(pu.x - k.x, pu.z - k.z) + (pr > R - 9 ? 26 : 0);
      if (d < best) { best = d; tx = pu.x; tz = pu.z; found = true; }
    }
    if (!found || (k.item && best > 24)) {
      let bd = 1e9, ex = 0, ez = 0;
      for (const o of inst.karts) { if (o === k || o.eliminated) continue; const d = Math.hypot(o.x - k.x, o.z - k.z); if (d < bd) { bd = d; ex = o.x; ez = o.z; } }
      if (bd < 1e8) { tx = ex; tz = ez; }
    }
    // stay away from the arena wall
    const kd = Math.hypot(k.x, k.z);
    if (kd > R - 8.5) { const pull = (kd - (R - 8.5)) / 8.5; tx = tx * (1 - pull) + (-k.x / kd) * 14 * pull; tz = tz * (1 - pull) + (-k.z / kd) * 14 * pull; }
    // dodge incoming bubbles
    let dodge = false;
    for (const b of inst.bubbles || []) {
      const bx = k.x - b.pos.x, bz = k.z - b.pos.z, bd2 = Math.hypot(bx, bz);
      if (b.target === k && bd2 < 17) {
        const side = (bx * b.dir.z - bz * b.dir.x) >= 0 ? 1 : -1;
        tx = k.x - b.dir.z * side * 16; tz = k.z + b.dir.x * side * 16; dodge = true; break;
      }
    }
    const diff = Math.atan2(tx - k.x, tz - k.z) - k.yaw;
    const d = Math.atan2(Math.sin(diff), Math.cos(diff));
    pi.accel = dodge || Math.abs(d) < 1.25; pi.brake = Math.abs(d) > 2.2; pi.steer = clamp(-d * 2.4, -1, 1); pi.drift = false;
    if (k.item === 'bubble' && inst.aimTarget && Math.hypot(inst.aimTarget.x - k.x, inst.aimTarget.z - k.z) < 28) inst.usePlayerItem();
  }
}

function stepGame(dt, time, isSim) {
  const g = state.game; if (!g) return;
  if (!isSim) applyInput(g);
  if (state.autoPilot) applyAutopilot(g);
  g.inst.update(dt, time);
  if (state.game === g && !g.finished) updateHUD(g);
}

// ---------------------------------------------------------------------------
//  Main loop
// ---------------------------------------------------------------------------
let lastFrame = performance.now();
let timeGlobal = 0;
let firstFrameSeen = false;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastFrame) / 1000;
  lastFrame = now;
  if (!isFinite(dt) || dt < 0) dt = 0;
  if (dt > 0.05) dt = 0.05;
  const g = state.game;
  const frozen = state.paused || (g && g.finished);
  if (!frozen) {
    timeGlobal += dt;
    if (g) stepGame(dt, timeGlobal, false);
    else if (showroom) showroom.update(dt, timeGlobal);
  }
  render(dt);
  if (!firstFrameSeen) {
    firstFrameSeen = true;
    const wait = Math.max(0, 380 - (performance.now() - bootTime));
    setTimeout(() => { if (!state.launching) loadingEl.classList.add('done'); }, wait);
  }
}

// ---------------------------------------------------------------------------
//  Boot
// ---------------------------------------------------------------------------
function boot() {
  hydrate(document);
  // item guide
  const ig = $('#itemGuide');
  if (ig) {
    ig.innerHTML = ['turbo', 'rocket', 'banana', 'shield'].map(id => {
      const it = ITEMS[id];
      return `<div class="ig-item"><span class="ig-ico" style="background:${it.color}">${icon(it.icon)}</span><div><b>${it.name}</b><small>${it.desc}</small></div></div>`;
    }).join('');
  }
  bindGarage(); bindSettings(); syncSettingsUI(); syncSoundIcons();
  updateTitleTexts();

  let rendererOk = false;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: state.effectiveQuality === 'low' ? false : true, powerPreference: 'high-performance', alpha: false, stencil: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererOk = true;
  } catch (e) {
    console.error('[KARTOON] WebGL init failed', e);
  }
  if (!rendererOk) {
    if (loadingTextEl) loadingTextEl.textContent = '当前环境不支持 WebGL，请更换浏览器或开启硬件加速';
    const bar = loadingEl.querySelector('.loading-bar'); if (bar) bar.style.display = 'none';
    return;
  }
  try {
    showroom = new Showroom();
    const aspect = Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight);
    showroom.resize(aspect);
    showroom.setLayout('title');
    showroom.setTheme(state.setup.themeId);
    showroom.setCharacter(state.setup.mode === 'pelican' ? 'pelican' : state.setup.characterId);
  } catch (e) {
    console.error('[KARTOON] showroom init failed', e);
  }
  state.effectiveQuality = effectiveQuality();
  if (state.effectiveQuality === 'high') {
    try { composerWrap = buildComposer(); } catch (e) { console.warn('[KARTOON] bloom disabled:', e); composerWrap = null; }
  }
  resizeAll();
  syncSettingsUI();
  showScreen('title');
  window.addEventListener('resize', () => { resizeAll(); refreshRotateHint(); });
  window.addEventListener('orientationchange', () => { setTimeout(() => { resizeAll(); refreshRotateHint(); }, 160); });
  const btnRotateGo = $('#btnRotateGo'), btnRotateSkip = $('#btnRotateSkip');
  if (btnRotateGo) btnRotateGo.addEventListener('click', () => { ensureAudio(); audio.sfx('click'); enterLandscape(); });
  if (btnRotateSkip) btnRotateSkip.addEventListener('click', () => { ensureAudio(); audio.sfx('back'); dismissRotateHint(); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); handleToast('图形上下文丢失，请刷新页面', 'warn'); });
  requestAnimationFrame(frame);
}

// Debug / QA hooks (harmless in production)
window.__kc = {
  get state() { return state; },
  get showroom() { return showroom; },
  get renderer() { return renderer; },
  get compose() { return composerWrap; },
  audio, save, settings,
  showScreen, setMode, startFromSetup, retryCurrent, gpNext, gpRestart, endGameToMenu,
  pauseGame, resumeGame, useItem,
  setAutopilot(v) { state.autoPilot = !!v; },
  simulate(seconds, opts = {}) {
    const prev = state.autoPilot;
    if (opts.autopilot !== undefined) state.autoPilot = !!opts.autopilot;
    const steps = Math.max(1, Math.round(seconds * 30));
    for (let i = 0; i < steps; i++) {
      const g = state.game;
      if (!g || g.finished || state.paused) break;
      timeGlobal += 1 / 30;
      stepGame(1 / 30, timeGlobal, false);
    }
    state.autoPilot = prev;
    return window.__kc.summarize();
  },
  summarize() {
    const g = state.game;
    if (!g) return { screen: state.screen, game: null };
    const inst = g.inst, p = inst.player;
    const out = { screen: state.screen, kind: g.kind, mode: g.mode, themeId: g.themeId, instState: inst.state, paused: state.paused, finished: g.finished,
      player: p ? { place: p.place, lapsDone: p.lapsDone, speed: Math.round(p.speed || 0), x: p.x, z: p.z, item: p.item || null, balloons: p.balloons, eliminated: !!p.eliminated, driftActive: !!(p.drift && p.drift.active), driftLevel: p.drift ? p.drift.level : 0 } : null,
      raceTime: inst.raceTime != null ? Math.round(inst.raceTime * 100) / 100 : undefined, nightT: inst.nightT != null ? Math.round(inst.nightT * 1000) / 1000 : undefined, hasEnv: !!inst.dayEnv, matchTime: inst.matchTime != null ? Math.round(inst.matchTime * 100) / 100 : undefined,
      resultsShown: !resultsEl.classList.contains('hidden'), resultMode: app.dataset.resultMode || null,
      gp: state.gp ? { station: state.gp.station, totals: { ...state.gp.totals }, stations: state.gp.stations.length } : null,
    };
    return out;
  },
  render() { render(0); },
};

boot();