import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { THEMES } from './data.js';

// ---------------------------------------------------------------------------
// Material helpers
// ---------------------------------------------------------------------------
const matCache = new Map();
export function pmat(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color, roughness: 0.36, metalness: 0.06, ...opts,
  });
  matCache.set(key, m);
  return m;
}
export function emat(color, intensity = 1.0, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: intensity, roughness: 0.4, metalness: 0.0, ...opts,
  });
}
export function basic(color, opts = {}) {
  return new THREE.MeshBasicMaterial({ color, ...opts });
}
export function addMesh(parent, geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(p[0], p[1], p[2]);
  m.rotation.set(r[0], r[1], r[2]);
  if (Array.isArray(s)) m.scale.set(s[0], s[1], s[2]); else m.scale.setScalar(s);
  m.castShadow = shadow;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------------------
// Canvas textures
// ---------------------------------------------------------------------------
export function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = opts.aniso || 8;
  if (opts.repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  if (opts.wrapS) t.wrapS = THREE.RepeatWrapping;
  if (opts.wrapT) t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

let _glowTex = null;
export function glowTexture() {
  if (_glowTex) return _glowTex;
  _glowTex = canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  return _glowTex;
}

let _shadowTex = null;
export function shadowTexture() {
  if (_shadowTex) return _shadowTex;
  _shadowTex = canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(10,8,40,0.62)');
    g.addColorStop(0.55, 'rgba(10,8,40,0.3)');
    g.addColorStop(1, 'rgba(10,8,40,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  return _shadowTex;
}

let _dotTex = null;
export function dotTexture() {
  if (_dotTex) return _dotTex;
  _dotTex = canvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  return _dotTex;
}

export function makeRoadTexture(themeId) {
  const th = THEMES[themeId];
  const r = th.road;
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = r.base; ctx.fillRect(0, 0, w, h);
    // fine grain / speckles
    let seed = themeId === 'candy' ? 11 : themeId === 'neon' ? 23 : 37;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 900; i++) {
      ctx.globalAlpha = 0.08 + rnd() * 0.16;
      ctx.fillStyle = i % 3 ? r.noise : '#ffffff';
      const s = 1 + rnd() * 4;
      ctx.fillRect(rnd() * w, rnd() * h, s, s);
    }
    ctx.globalAlpha = 1;
    // subtle soft streaks along travel direction
    for (let i = 0; i < 6; i++) {
      ctx.globalAlpha = 0.055;
      ctx.fillStyle = i % 2 ? '#ffffff' : '#000000';
      ctx.fillRect(40 + i * 75, 0, 16 + (i % 3) * 8, h);
    }
    ctx.globalAlpha = 1;
    // side edge lines
    ctx.fillStyle = r.edge;
    ctx.fillRect(18, 0, 11, h);
    ctx.fillRect(w - 29, 0, 11, h);
    if (themeId === 'neon') {
      ctx.globalAlpha = 0.35; ctx.fillStyle = '#67f7ff';
      ctx.fillRect(8, 0, 30, h); ctx.fillRect(w - 38, 0, 30, h);
      ctx.globalAlpha = 1;
      // horizontal light grid joints
      ctx.fillStyle = 'rgba(120,110,255,0.22)';
      ctx.fillRect(34, 0, w - 68, 4);
      ctx.fillRect(34, 256, w - 68, 4);
    }
    // inner thin lanes
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = r.line;
    ctx.fillRect(w * 0.30, 0, 5, h);
    ctx.fillRect(w * 0.70, 0, 5, h);
    ctx.globalAlpha = 1;
    // dashed center line — vertically seamless (4 blocks)
    ctx.fillStyle = r.dash;
    for (let i = 0; i < 4; i++) {
      const y0 = i * 128 + 22;
      roundRect(ctx, w / 2 - 9, y0, 18, 84, 9); ctx.fill();
    }
    // tiny star glints
    ctx.fillStyle = r.line;
    for (let i = 0; i < 14; i++) {
      const x = 50 + rnd() * (w - 100), y = rnd() * h, s = 2 + rnd() * 3;
      ctx.globalAlpha = 0.25 + rnd() * 0.25;
      ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }, { wrapT: true, aniso: 12 });
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function makeCheckerTexture(nx = 10, ny = 2) {
  return canvasTexture(512, 128, (ctx, w, h) => {
    const cw = w / (nx * 2);
    for (let y = 0; y < ny * 2; y++) {
      for (let x = 0; x < nx * 2; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#FFF9EE' : '#1C1B45';
        ctx.fillRect(x * cw, y * (h / (ny * 2)), cw + 0.5, h / (ny * 2) + 0.5);
      }
    }
  }, { aniso: 8 });
}

export function makeBannerTexture(themeId, titleOverride) {
  const th = THEMES[themeId];
  const dark = themeId === 'neon';
  return canvasTexture(1024, 256, (ctx, w, h) => {
    const bg = dark ? '#15123F' : '#FFF8EC';
    const ink = dark ? '#F6F4FF' : '#1C1B45';
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // border
    ctx.lineWidth = 18; ctx.strokeStyle = th.accent; ctx.strokeRect(9, 9, w - 18, h - 18);
    // checkered ends
    const cs = 32;
    for (let side = 0; side < 2; side++) {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 3; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? ink : (dark ? '#F472B6' : '#FFFFFF');
        const bx = side === 0 ? 18 + x * cs : w - 18 - (x + 1) * cs;
        ctx.fillRect(bx, 18 + y * cs, cs, cs);
      }
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = th.accent;
    ctx.font = '900 34px "Arial Rounded MT Bold","Noto Sans CJK SC","Microsoft YaHei",sans-serif';
    ctx.fillText('K A R T O O N   C U P  ·  ' + th.en, w / 2, 62);
    ctx.fillStyle = ink;
    ctx.font = '900 112px "Noto Sans CJK SC","Microsoft YaHei",sans-serif';
    ctx.fillText(titleOverride || th.name, w / 2, 156);
    // little star accents
    star(ctx, w / 2 - 300, 150, 20, th.accent);
    star(ctx, w / 2 + 300, 150, 20, dark ? '#FDE047' : th.accent2);
  });
}

export function star(ctx, cx, cy, r, color) {
  ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
}

export function makeSignTexture(text, sub, bg = '#FF5C93', fg = '#FFF8EC') {
  return canvasTexture(512, 192, (ctx, w, h) => {
    ctx.fillStyle = bg; roundRect(ctx, 6, 6, w - 12, h - 12, 36); ctx.fill();
    ctx.lineWidth = 10; ctx.strokeStyle = '#1C1B45'; roundRect(ctx, 6, 6, w - 12, h - 12, 36); ctx.stroke();
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 92px "Arial Rounded MT Bold","Noto Sans CJK SC",sans-serif';
    ctx.fillText(text, w / 2, h / 2 - (sub ? 16 : 0));
    if (sub) {
      ctx.font = '700 28px "Arial Rounded MT Bold","Noto Sans CJK SC",sans-serif';
      ctx.globalAlpha = 0.85; ctx.fillText(sub, w / 2, h - 42); ctx.globalAlpha = 1;
    }
  });
}

export function makeBoostTexture() {
  return canvasTexture(128, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const drawChevron = (y, color, lineW, alpha) => {
      ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = lineW;
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(18, y + 46); ctx.lineTo(w / 2, y + 4); ctx.lineTo(w - 18, y + 46);
      ctx.stroke();
    };
    drawChevron(20, '#FFF7AE', 18, 1);
    drawChevron(146, '#FFF7AE', 18, 1);
    drawChevron(146, '#FFD23F', 10, 0.9);
  }, { wrapT: true, wrapS: true });
}

export function makeItemBoxTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#FF7AB8'); g.addColorStop(0.35, '#FFD23F'); g.addColorStop(0.68, '#36E0D0'); g.addColorStop(1, '#8C6BFF');
    ctx.fillStyle = g; roundRect(ctx, 22, 22, w - 44, h - 44, 46); ctx.fill();
    ctx.lineWidth = 14; ctx.strokeStyle = '#FFF8EC'; roundRect(ctx, 22, 22, w - 44, h - 44, 46); ctx.stroke();
    // highlight
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    roundRect(ctx, 40, 38, w - 80, 54, 26); ctx.fill();
    ctx.fillStyle = '#FFF8EC'; ctx.strokeStyle = '#1C1B45'; ctx.lineWidth = 14;
    ctx.font = '900 170px "Arial Rounded MT Bold","Noto Sans CJK SC",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeText('?', w / 2, h / 2 + 8);
    ctx.fillText('?', w / 2, h / 2 + 8);
  });
}

export function makeNumberTexture(character) {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const c = '#' + new THREE.Color(character.accent).getHexString();
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#FFF8EC'; ctx.beginPath(); ctx.arc(w / 2, h / 2, 56, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 9; ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(w / 2, h / 2, 50, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#1C1B45'; ctx.font = '900 64px "Arial Rounded MT Bold",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(character.number, w / 2, h / 2 + 4);
  });
}

export function makeWindowTexture(colA, colB, cols = 4, rows = 6, litProb = 0.72, seed = 3) {
  return canvasTexture(256, 384, (ctx, w, h) => {
    ctx.fillStyle = '#17133F'; ctx.fillRect(0, 0, w, h);
    const cw = w / cols, ch = h / rows;
    let s = seed * 9301 + 49297;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const on = rnd() < litProb;
      ctx.fillStyle = on ? (rnd() < 0.3 ? colB : colA) : '#2A2460';
      ctx.globalAlpha = on ? 0.92 : 0.8;
      roundRect(ctx, x * cw + cw * 0.16, y * ch + ch * 0.18, cw * 0.68, ch * 0.56, 5); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }, { aniso: 4 });
}

// ---------------------------------------------------------------------------
// KART + DRIVER
// ---------------------------------------------------------------------------
export function buildKart(character) {
  const C = character;
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt);
  const spinGroup = new THREE.Group();
  tilt.add(spinGroup);
  const model = new THREE.Group();
  spinGroup.add(model);

  const body = pmat(C.body, { roughness: 0.28 });
  const body2 = pmat(C.body2, { roughness: 0.3 });
  const accent = pmat(C.accent, { roughness: 0.3 });
  const suit = pmat(C.suit, { roughness: 0.45 });
  const dark = pmat(0x221F3F, { roughness: 0.55 });
  const metal = pmat(0xCBD5E1, { roughness: 0.25, metalness: 0.7 });
  const cream = pmat(0xFFF7E8, { roughness: 0.4 });
  const tireMat = pmat(0x1B1930, { roughness: 0.82 });

  const RB = (w, h, d, r = 0.16, seg = 4) => new RoundedBoxGeometry(w, h, d, seg, r);

  // ---- Chassis -------------------------------------------------------------
  addMesh(model, RB(1.62, 0.5, 2.55, 0.2, 5), body, [0, 0.72, 0.02]);
  addMesh(model, RB(1.92, 0.26, 0.56, 0.12), body2, [0, 0.6, 1.32]);              // front bumper
  addMesh(model, RB(1.86, 0.3, 0.44, 0.12), body2, [0, 0.66, -1.3]);              // rear bumper
  addMesh(model, RB(0.46, 0.4, 1.72, 0.16), accent, [0.98, 0.62, 0.02]);          // side pod R
  addMesh(model, RB(0.46, 0.4, 1.72, 0.16), accent, [-0.98, 0.62, 0.02]);
  addMesh(model, RB(1.1, 0.24, 0.92, 0.11), body2, [0, 0.99, 0.86]);              // hood
  addMesh(model, RB(1.4, 0.16, 0.34, 0.08), dark, [0, 0.42, 1.42]);               // splitter
  // racing stripe
  addMesh(model, RB(0.34, 0.035, 2.3, 0.014, 2), body2, [0, 0.985, 0.05]);
  // number plate
  const numTex = makeNumberTexture(C);
  const plate = addMesh(model, new THREE.CircleGeometry(0.34, 28), new THREE.MeshStandardMaterial({ map: numTex, roughness: 0.5 }), [0, 1.125, 0.92], [-Math.PI / 2 + 0.12, 0, 0], 1, false);
  plate.castShadow = false;
  // headlights
  const lightMat = emat(0xFFF2B0, 1.4, { roughness: 0.25 });
  addMesh(model, new THREE.SphereGeometry(0.13, 12, 10), lightMat, [0.56, 0.86, 1.5], [0, 0, 0], [1, 0.8, 0.6]);
  addMesh(model, new THREE.SphereGeometry(0.13, 12, 10), lightMat, [-0.56, 0.86, 1.5], [0, 0, 0], [1, 0.8, 0.6]);
  // rear lights
  const tailMat = emat(0xFF4D6D, 1.3);
  addMesh(model, RB(0.3, 0.11, 0.08, 0.04, 2), tailMat, [0.5, 0.82, -1.5]);
  addMesh(model, RB(0.3, 0.11, 0.08, 0.04, 2), tailMat, [-0.5, 0.82, -1.5]);

  // ---- Seat & cockpit ------------------------------------------------------
  addMesh(model, RB(0.98, 0.42, 0.88, 0.17), dark, [0, 1.06, -0.5]);
  addMesh(model, RB(0.9, 0.86, 0.26, 0.16), dark, [0, 1.42, -0.98], [0.12, 0, 0]);
  addMesh(model, RB(0.96, 0.14, 0.3, 0.07), body, [0, 1.86, -1.04], [0.12, 0, 0]);
  // engine block
  addMesh(model, RB(0.92, 0.42, 0.62, 0.13), dark, [0, 0.98, -1.14]);
  addMesh(model, RB(0.66, 0.12, 0.56, 0.06), accent, [0, 1.22, -1.14]);
  // exhaust pipes
  for (const sx of [-1, 1]) {
    addMesh(model, new THREE.CylinderGeometry(0.12, 0.15, 0.46, 12), metal, [sx * 0.34, 0.86, -1.48], [Math.PI / 2, 0, 0]);
    addMesh(model, new THREE.CylinderGeometry(0.085, 0.085, 0.06, 12), dark, [sx * 0.34, 0.86, -1.72], [Math.PI / 2, 0, 0]);
  }
  // spoiler
  addMesh(model, RB(0.12, 0.52, 0.18, 0.05), dark, [0.58, 1.56, -1.3], [-0.16, 0, 0]);
  addMesh(model, RB(0.12, 0.52, 0.18, 0.05), dark, [-0.58, 1.56, -1.3], [-0.16, 0, 0]);
  addMesh(model, RB(2.02, 0.15, 0.5, 0.07), body2, [0, 1.84, -1.36], [-0.16, 0, 0]);
  addMesh(model, RB(0.1, 0.34, 0.56, 0.06), accent, [0.99, 1.86, -1.36], [-0.16, 0, 0]);
  addMesh(model, RB(0.1, 0.34, 0.56, 0.06), accent, [-0.99, 1.86, -1.36], [-0.16, 0, 0]);

  // ---- Wheels --------------------------------------------------------------
  const wheels = [];
  const makeWheel = (x, z, r, w, front) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, r, z);
    model.add(pivot);
    const spin = new THREE.Group();
    pivot.add(spin);
    const tireGeo = new THREE.CylinderGeometry(r, r, w, 22);
    tireGeo.rotateZ(Math.PI / 2);
    addMesh(spin, tireGeo, tireMat, [0, 0, 0]);
    const hubGeo = new THREE.CylinderGeometry(r * 0.58, r * 0.58, w + 0.04, 16);
    hubGeo.rotateZ(Math.PI / 2);
    addMesh(spin, hubGeo, body2, [0, 0, 0]);
    const capGeo = new THREE.CylinderGeometry(r * 0.24, r * 0.24, w + 0.09, 12);
    capGeo.rotateZ(Math.PI / 2);
    addMesh(spin, capGeo, cream, [0, 0, 0]);
    // tread blocks for visible spin
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      const b = addMesh(spin, RB(0.08, r * 0.28, w * 0.94, 0.03, 2), pmat(0x353157, { roughness: 0.85 }),
        [0, Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98], [0, 0, 0], 1, false);
      b.rotation.x = a;
    }
    // hub star
    addMesh(spin, RB(w + 0.07, r * 0.16, r * 0.72, 0.04, 2), accent, [0, 0, 0]);
    addMesh(spin, RB(w + 0.07, r * 0.72, r * 0.16, 0.04, 2), accent, [0, 0, 0]);
    wheels.push({ pivot, spin, front, x, z, r });
  };
  makeWheel(1.02, 0.98, 0.44, 0.4, true);
  makeWheel(-1.02, 0.98, 0.44, 0.4, true);
  makeWheel(1.05, -0.98, 0.52, 0.48, false);
  makeWheel(-1.05, -0.98, 0.52, 0.48, false);

  // steering wheel
  addMesh(model, new THREE.TorusGeometry(0.23, 0.05, 8, 20), dark, [0, 1.42, 0.22], [-0.62, 0, 0]);
  addMesh(model, RB(0.08, 0.3, 0.07, 0.025, 2), dark, [0, 1.38, 0.26], [-0.62, 0, 0]);

  // ---- Driver --------------------------------------------------------------
  const driver = new THREE.Group();
  driver.position.set(0, 1.28, -0.34);
  model.add(driver);

  // torso
  addMesh(driver, RB(0.76, 0.66, 0.52, 0.22, 5), suit, [0, 0.16, -0.02]);
  // chest star badge
  addMesh(driver, new THREE.CylinderGeometry(0.11, 0.11, 0.04, 12), body2, [0, 0.24, 0.25], [Math.PI / 2, 0, 0]);
  // arms
  for (const sx of [-1, 1]) {
    addMesh(driver, new THREE.CapsuleGeometry(0.13, 0.42, 5, 10), suit, [sx * 0.4, 0.26, 0.22], [1.05, 0, sx * -0.26]);
    addMesh(driver, new THREE.SphereGeometry(0.155, 12, 10), pmat(C.fur, { roughness: 0.5 }), [sx * 0.33, 0.14, 0.46]);
  }
  // scarf ring
  const scarfMat = pmat(C.scarf, { roughness: 0.64 });
  addMesh(driver, new THREE.TorusGeometry(0.36, 0.115, 10, 24), scarfMat, [0, 0.56, -0.02], [Math.PI / 2, 0, 0]);
  const scarfTails = [];
  for (let i = 0; i < 2; i++) {
    const tail = new THREE.Group();
    tail.position.set((i === 0 ? -0.16 : 0.13), 0.53, -0.38);
    const piece = addMesh(tail, RB(0.2, 0.62, 0.09, 0.045, 3), scarfMat, [0, -0.28, 0]);
    driver.add(tail);
    scarfTails.push(tail);
  }

  // head
  const head = new THREE.Group();
  head.position.set(0, 1.02, 0.0);
  driver.add(head);
  const furMat = pmat(C.fur, { roughness: 0.48 });
  const fur2Mat = pmat(C.fur2, { roughness: 0.5 });
  const pinkMat = pmat(C.nose, { roughness: 0.45 });
  const eyeWhite = pmat(0xFFFFFF, { roughness: 0.25 });
  const eyeDark = pmat(0x1B1938, { roughness: 0.2 });
  const glint = basic(0xFFFFFF);

  const addEyes = (xs = [-0.21, 0.21], y = 0.08, z = 0.48) => {
    for (const sx of xs) {
      const eg = new THREE.Group();
      eg.position.set(sx, y, z);
      head.add(eg);
      addMesh(eg, new THREE.SphereGeometry(0.14, 16, 12), eyeWhite, [0, 0, 0], [0, 0, 0], [0.86, 1.14, 0.55], false);
      addMesh(eg, new THREE.SphereGeometry(0.08, 14, 12), eyeDark, [sx > 0 ? 0.022 : -0.022, 0.0, 0.07], [0, 0, 0], [0.9, 1.1, 0.6], false);
      addMesh(eg, new THREE.SphereGeometry(0.03, 8, 8), glint, [sx > 0 ? 0.005 : -0.04, 0.05, 0.125], [0, 0, 0], 1, false);
    }
  };

  let headScale = [1.04, 0.96, 0.98];
  addMesh(head, new THREE.SphereGeometry(0.56, 28, 22), furMat, [0, 0, 0], [0, 0, 0], headScale);

  if (C.species === 'cat') {
    // pointy ears
    for (const sx of [-1, 1]) {
      addMesh(head, new THREE.ConeGeometry(0.24, 0.44, 14), furMat, [sx * 0.34, 0.48, -0.02], [0, 0, sx * -0.24]);
      addMesh(head, new THREE.ConeGeometry(0.13, 0.28, 12), pinkMat, [sx * 0.33, 0.46, 0.075], [0, 0, sx * -0.24], 1, false);
    }
    // muzzle + cheeks
    addMesh(head, new THREE.SphereGeometry(0.29, 18, 14), fur2Mat, [0, -0.13, 0.38], [0, 0, 0], [1.12, 0.72, 0.72]);
    addEyes();
    addMesh(head, new THREE.SphereGeometry(0.075, 12, 10), pinkMat, [0, -0.04, 0.62], [0, 0, 0], [1.15, 0.85, 0.8], false);
    // whisker dots
    for (const sx of [-1, 1]) {
      addMesh(head, new THREE.SphereGeometry(0.028, 8, 6), pmat(0xC97A3A), [sx * 0.2, -0.13, 0.59], [0, 0, 0], 1, false).castShadow = false;
    }
    // forehead stripes
    for (let i = -1; i <= 1; i++) {
      addMesh(head, RB(0.07, 0.2, 0.06, 0.03, 2), pmat(0xE07B25), [i * 0.13, 0.46, 0.2], [0.5, 0, 0], 1, false).castShadow = false;
    }
  } else if (C.species === 'bunny') {
    for (const sx of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(sx * 0.2, 0.42, -0.06);
      ear.rotation.z = -sx * 0.2; ear.rotation.x = -0.12;
      head.add(ear);
      addMesh(ear, new THREE.CapsuleGeometry(0.145, 0.66, 6, 12), furMat, [0, 0.42, 0]);
      addMesh(ear, new THREE.CapsuleGeometry(0.075, 0.46, 5, 10), pinkMat, [0, 0.42, 0.075], [0, 0, 0], [0.9, 1, 0.55], false);
    }
    addMesh(head, new THREE.SphereGeometry(0.28, 18, 14), furMat, [0, -0.14, 0.4], [0, 0, 0], [1.14, 0.72, 0.68]);
    addEyes();
    addMesh(head, new THREE.SphereGeometry(0.062, 12, 10), pinkMat, [0, -0.06, 0.645], [0, 0, 0], [1.25, 0.85, 0.7], false);
    // tooth
    addMesh(head, RB(0.1, 0.12, 0.04, 0.02, 2), eyeWhite, [0, -0.22, 0.62], [0, 0, 0], 1, false);
    // flower accent
    const fl = new THREE.Group(); fl.position.set(0.36, 0.48, 0.1); fl.rotation.z = -0.4; head.add(fl);
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5;
      addMesh(fl, new THREE.SphereGeometry(0.07, 10, 8), pmat(C.accent), [Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0], [0, 0, 0], 1, false);
    }
    addMesh(fl, new THREE.SphereGeometry(0.065, 10, 8), pmat(0xFFD23F), [0, 0, 0.04], [0, 0, 0], 1, false);
  } else if (C.species === 'frog') {
    // wide head
    head.scale.set(1.16, 0.86, 0.98);
    // eye bumps
    for (const sx of [-1, 1]) {
      addMesh(head, new THREE.SphereGeometry(0.25, 18, 14), furMat, [sx * 0.25, 0.42, 0.12]);
      const eg = new THREE.Group(); eg.position.set(sx * 0.25, 0.46, 0.33); head.add(eg);
      addMesh(eg, new THREE.SphereGeometry(0.2, 16, 12), eyeWhite, [0, 0, 0], [0, 0, 0], [0.95, 1.05, 0.55], false);
      addMesh(eg, new THREE.SphereGeometry(0.1, 14, 12), eyeDark, [sx * 0.02, 0.01, 0.1], [0, 0, 0], [0.95, 1.1, 0.55], false);
      addMesh(eg, new THREE.SphereGeometry(0.038, 8, 8), glint, [sx * 0.065, 0.07, 0.15], [0, 0, 0], 1, false);
    }
    // lower jaw / belly face
    addMesh(head, new THREE.SphereGeometry(0.4, 18, 14), fur2Mat, [0, -0.16, 0.27], [0, 0, 0], [1.15, 0.52, 0.62]);
    // smile cheek blush
    for (const sx of [-1, 1]) {
      addMesh(head, new THREE.SphereGeometry(0.11, 12, 8), pinkMat, [sx * 0.47, -0.08, 0.34], [0, 0, 0], [1.2, 0.6, 0.4], false);
      addMesh(head, new THREE.SphereGeometry(0.025, 8, 6), pmat(0x3E7B32), [sx * 0.08, 0.02, 0.6], [0, 0, 0], 1, false).castShadow = false;
    }
    // tiny nostrils
    // little crown tuft
    addMesh(head, new THREE.ConeGeometry(0.12, 0.24, 10), pmat(C.accent), [0, 0.57, -0.02], [0, 0, 0], 1, false);
  } else if (C.species === 'dog') {
    // shiba pointy ears
    for (const sx of [-1, 1]) {
      addMesh(head, new THREE.ConeGeometry(0.25, 0.42, 4), furMat, [sx * 0.35, 0.48, -0.02], [0, Math.PI / 4, sx * -0.24]);
      addMesh(head, new THREE.ConeGeometry(0.12, 0.24, 4), fur2Mat, [sx * 0.34, 0.45, 0.07], [0, Math.PI / 4, sx * -0.24], 1, false);
    }
    // cream cheeks + muzzle
    addMesh(head, new THREE.SphereGeometry(0.3, 18, 14), fur2Mat, [0, -0.14, 0.38], [0, 0, 0], [1.2, 0.74, 0.7]);
    addEyes();
    // shiba eyebrow dots
    for (const sx of [-1, 1]) {
      addMesh(head, new THREE.SphereGeometry(0.07, 10, 8), fur2Mat, [sx * 0.21, 0.29, 0.43], [0, 0, 0], [1.2, 0.75, 0.4], false);
    }
    addMesh(head, new THREE.SphereGeometry(0.095, 12, 10), pmat(0x2B2445), [0, -0.04, 0.635], [0, 0, 0], [1.25, 0.85, 0.75], false);
  } else if (C.species === 'panda') {
    for (const sx of [-1, 1]) {
      addMesh(head, new THREE.SphereGeometry(0.23, 16, 12), fur2Mat, [sx * 0.37, 0.44, -0.02], [0, 0, 0], [1, 1, 0.8]);
      addMesh(head, new THREE.SphereGeometry(0.165, 14, 10), fur2Mat, [sx * 0.21, 0.09, 0.44], [0, 0, 0], [1.05, 1.25, 0.42], false);
    }
    addEyes([-0.21, 0.21], 0.075, 0.505);
    addMesh(head, new THREE.SphereGeometry(0.075, 12, 10), pinkMat, [0, -0.05, 0.615], [0, 0, 0], [1.25, 0.85, 0.75], false);
    // tiny mouth
    addMesh(head, new THREE.SphereGeometry(0.07, 10, 8), pmat(0x2B2445), [0, -0.18, 0.55], [0, 0, 0], [1, 0.45, 0.4], false);
  } else if (C.species === 'penguin') {
    // white face mask
    addMesh(head, new THREE.SphereGeometry(0.44, 20, 16), fur2Mat, [0, -0.07, 0.27], [0, 0, 0], [1.16, 1.02, 0.72]);
    addEyes([-0.2, 0.2], 0.09, 0.545);
    // beak
    addMesh(head, new THREE.ConeGeometry(0.15, 0.34, 14), pmat(C.nose, { roughness: 0.4 }), [0, -0.1, 0.65], [Math.PI / 2, 0, 0]);
    // headphone cap for racer vibe
    const capMat = pmat(C.accent);
    addMesh(head, new THREE.TorusGeometry(0.5, 0.07, 10, 24, Math.PI), capMat, [0, 0.02, -0.02], [0, 0, 0]);
    for (const sx of [-1, 1]) {
      addMesh(head, new THREE.CylinderGeometry(0.16, 0.16, 0.12, 16), capMat, [sx * 0.58, 0.02, -0.02], [0, 0, Math.PI / 2]);
      addMesh(head, new THREE.CylinderGeometry(0.09, 0.09, 0.15, 16), body2, [sx * 0.59, 0.02, -0.02], [0, 0, Math.PI / 2], 1, false);
    }
    // little tuft
    addMesh(head, new THREE.ConeGeometry(0.1, 0.24, 10), furMat, [0.08, 0.56, 0.05], [0.2, 0, -0.2], 1, false);
  }

  // blush for non-frog / non-panda
  if (C.species !== 'frog') {
    for (const sx of [-1, 1]) {
      addMesh(head, new THREE.SphereGeometry(0.095, 12, 8), pinkMat, [sx * 0.37, -0.1, 0.41], [0, 0, 0], [1.25, 0.6, 0.35], false).castShadow = false;
    }
  }

  // ---- Effects -------------------------------------------------------------
  // exhaust flames
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xFFB347, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameCore = new THREE.MeshBasicMaterial({ color: 0xFFF7C2, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = new THREE.Group();
  flames.visible = false;
  for (const sx of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(sx * 0.34, 0.86, -1.74);
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.05, 10), flameMat);
    outer.rotation.x = -Math.PI / 2; outer.position.z = -0.5; g.add(outer);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.62, 8), flameCore);
    inner.rotation.x = -Math.PI / 2; inner.position.z = -0.3; g.add(inner);
    g.userData.phase = sx * 0.8;
    flames.add(g);
  }
  model.add(flames);

  // shield bubble
  const shield = new THREE.Group();
  shield.visible = false;
  const bubbleMat = new THREE.MeshBasicMaterial({ color: 0x5EE7FF, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(2.15, 24, 18), bubbleMat);
  bubble.position.y = 1.35; shield.add(bubble);
  const bubbleWire = new THREE.Mesh(new THREE.IcosahedronGeometry(2.18, 2), new THREE.MeshBasicMaterial({ color: 0xB8F6FF, wireframe: true, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
  bubbleWire.position.y = 1.35; shield.add(bubbleWire);
  model.add(shield);

  // blob shadow
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 3.5), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, opacity: 0.5, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.04; blob.renderOrder = 2;
  root.add(blob);

  return {
    root, tilt, spinGroup, model, driver, head, wheels, flames, shield, bubble, bubbleWire, blob, scarfTails,
    character: C,
  };
}

// ---------------------------------------------------------------------------
// Pelican on a bicycle — easter-egg rider (same rig interface as buildKart)
// ---------------------------------------------------------------------------
export function buildPelicanBike(character = null) {
  const C = character || { id: 'pelican', name: '鹈鹕骑士', en: 'PELICAN', number: '00' };
  const root = new THREE.Group();
  const tilt = new THREE.Group(); root.add(tilt);
  const spinGroup = new THREE.Group(); tilt.add(spinGroup);
  const model = new THREE.Group(); spinGroup.add(model);

  const frameMat = pmat(0xFF6B6B, { roughness: 0.3, metalness: 0.3 });
  const frame2 = pmat(0x22B8CF, { roughness: 0.32, metalness: 0.25 });
  const cream = pmat(0xFFF7E8, { roughness: 0.4 });
  const dark = pmat(0x2A2547, { roughness: 0.55 });
  const metal = pmat(0xCFD8E6, { roughness: 0.22, metalness: 0.75 });
  const tireMat = pmat(0x1B1930, { roughness: 0.82 });
  const leather = pmat(0x8B5A3C, { roughness: 0.6 });
  const wicker = pmat(0xD9A05B, { roughness: 0.72 });
  const white = pmat(0xFDFBF4, { roughness: 0.55 });
  const featherGrey = pmat(0xD8E0EC, { roughness: 0.6 });
  const beakMat = pmat(0xFFB020, { roughness: 0.35 });
  const pouchMat = pmat(0xFF9A4D, { roughness: 0.45 });
  const orange = pmat(0xFF9A3C, { roughness: 0.45 });
  const eyeWhite = pmat(0xFFFFFF, { roughness: 0.25 });
  const eyeDark = pmat(0x1B1938, { roughness: 0.2 });
  const glint = basic(0xFFFFFF);
  const pinkMat = pmat(0xFF7EB3, { roughness: 0.45 });

  const RB = (w, h, d, r = 0.1, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, r);
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const tube = (a, b, radius, mat, parent = model) => {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va); const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 8), mat);
    m.position.copy(va).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(Y_AXIS, dir.clone().normalize());
    m.castShadow = true; parent.add(m); return m;
  };

  // ---- Wheels --------------------------------------------------------------
  const wheels = [];
  const makeWheel = (z, r, front) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, r, z);
    model.add(pivot);
    const spin = new THREE.Group(); pivot.add(spin);
    addMesh(spin, new THREE.TorusGeometry(r - 0.075, 0.085, 10, 28), tireMat, [0, 0, 0], [0, Math.PI / 2, 0]);
    addMesh(spin, new THREE.TorusGeometry(r - 0.17, 0.028, 6, 26), metal, [0, 0, 0], [0, Math.PI / 2, 0], 1, false);
    addMesh(spin, new THREE.CylinderGeometry(0.075, 0.075, 0.16, 10), metal, [0, 0, 0], [0, 0, Math.PI / 2], 1, false);
    for (let k = 0; k < 3; k++) {
      addMesh(spin, RB(0.045, (r - 0.12) * 2, 0.045, 0.018, 2), cream, [0, 0, 0], [k * Math.PI / 3, 0, 0], 1, false);
    }
    // valve dot to make spinning obvious
    addMesh(spin, new THREE.SphereGeometry(0.055, 8, 6), frame2, [0, r - 0.25, 0], [0, 0, 0], 1, false);
    wheels.push({ pivot, spin, front, x: 0, z, r });
    return pivot;
  };
  makeWheel(-0.92, 0.54, false);
  const frontPivot = makeWheel(0.98, 0.54, true);

  // ---- Frame ---------------------------------------------------------------
  const BB = [0, 0.47, -0.02], ST = [0, 1.06, -0.36], HB = [0, 0.94, 0.70], HT = [0, 1.24, 0.60];
  tube(BB, ST, 0.055, frameMat);
  tube(ST, HT, 0.05, frameMat);
  tube(BB, HB, 0.065, frame2);
  tube(HB, HT, 0.07, frame2);
  for (const sx of [-1, 1]) {
    tube(BB, [sx * 0.14, 0.54, -0.92], 0.035, frameMat);
    tube([0, 1.0, -0.34], [sx * 0.14, 0.54, -0.92], 0.034, frameMat);
  }
  // head badge
  addMesh(model, new THREE.CircleGeometry(0.1, 14), pmat(0xFFD23F, { roughness: 0.3 }), [0, 1.09, 0.665], [-0.35, 0, 0], 1, false);
  // front fork (turns with steering pivot)
  for (const sx of [-1, 1]) {
    tube([sx * 0.12, 0, 0], [sx * 0.075, 0.45, -0.24], 0.035, metal, frontPivot);
  }
  tube([-0.09, 0.45, -0.24], [0.09, 0.45, -0.24], 0.04, metal, frontPivot);
  // fenders (arcs hugging the wheels)
  addMesh(model, new THREE.TorusGeometry(0.63, 0.045, 6, 18, Math.PI * 0.9), cream, [0, 0.54, -0.92], [0, Math.PI / 2, 0.55], 1, false);
  addMesh(model, new THREE.TorusGeometry(0.63, 0.045, 6, 18, Math.PI * 0.78), cream, [0, 0.54, 0.98], [0, Math.PI / 2, -0.35], 1, false);
  // saddle
  addMesh(model, RB(0.36, 0.1, 0.58, 0.06), leather, [0, 1.105, -0.42]);
  addMesh(model, RB(0.18, 0.085, 0.34, 0.05), leather, [0, 1.1, -0.06]);
  addMesh(model, new THREE.CylinderGeometry(0.045, 0.055, 0.2, 8), metal, [0, 1.02, -0.38]);
  // chainring + chain
  addMesh(model, new THREE.CylinderGeometry(0.19, 0.19, 0.05, 18), metal, [0.12, 0.47, -0.02], [0, 0, Math.PI / 2], 1, false);
  addMesh(model, new THREE.CylinderGeometry(0.1, 0.1, 0.06, 12), frame2, [0.12, 0.47, -0.02], [0, 0, Math.PI / 2], 1, false);
  tube([0.12, 0.64, -0.02], [0.12, 0.64, -0.92], 0.018, dark);
  tube([0.12, 0.3, -0.02], [0.12, 0.44, -0.92], 0.018, dark);
  // crank & pedals (animated)
  const crank = new THREE.Group();
  crank.position.set(0, 0.47, -0.02);
  model.add(crank);
  for (const sx of [-1, 1]) {
    addMesh(crank, RB(0.05, 0.36, 0.07, 0.02, 2), metal, [sx * 0.15, sx * 0.17, 0]);
    addMesh(crank, RB(0.3, 0.055, 0.18, 0.02, 2), dark, [sx * 0.24, sx * 0.34, 0.02]);
    addMesh(crank, new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), metal, [sx * 0.2, sx * 0.34, 0.02], [0, 0, Math.PI / 2], 1, false);
  }

  // ---- Handlebar, bell & basket -------------------------------------------
  tube(HT, [0, 1.43, 0.68], 0.04, metal);
  tube([-0.44, 1.43, 0.69], [0.44, 1.43, 0.69], 0.036, metal);
  for (const sx of [-1, 1]) {
    addMesh(model, new THREE.CylinderGeometry(0.058, 0.058, 0.22, 10), frameMat, [sx * 0.44, 1.43, 0.69], [0, 0, Math.PI / 2]);
    addMesh(model, new THREE.SphereGeometry(0.068, 10, 8), cream, [sx * 0.56, 1.43, 0.69], [0, 0, 0], 1, false);
  }
  // bell
  addMesh(model, new THREE.SphereGeometry(0.085, 12, 10), pmat(0xFFD23F, { roughness: 0.2, metalness: 0.6 }), [0.28, 1.49, 0.7], [0, 0, 0], [1, 0.85, 1], false);
  addMesh(model, new THREE.SphereGeometry(0.025, 8, 6), metal, [0.28, 1.57, 0.7], [0, 0, 0], 1, false);
  // basket with fish
  addMesh(model, RB(0.62, 0.36, 0.44, 0.09), wicker, [0, 1.02, 1.0]);
  addMesh(model, RB(0.68, 0.07, 0.5, 0.04), pmat(0xB97C3C, { roughness: 0.7 }), [0, 1.21, 1.0]);
  tube([0.15, 0.96, 0.62], [0.16, 0.9, 0.86], 0.028, metal);
  tube([-0.15, 0.96, 0.62], [-0.16, 0.9, 0.86], 0.028, metal);
  // the fish!
  const fish = new THREE.Group();
  fish.position.set(0.05, 1.36, 1.02); fish.rotation.set(-0.5, 0.5, 0.25);
  addMesh(fish, new THREE.SphereGeometry(0.14, 12, 10), pmat(0x7CC8F8, { roughness: 0.3, metalness: 0.25 }), [0, 0, 0], [0, 0, 0], [1, 0.72, 2.2]);
  addMesh(fish, new THREE.ConeGeometry(0.12, 0.22, 4), pmat(0x4AA3E8, { roughness: 0.35 }), [0, 0, -0.42], [-Math.PI / 2, 0, 0], [1, 1, 0.4], false);
  addMesh(fish, new THREE.SphereGeometry(0.03, 8, 6), eyeDark, [0.085, 0.04, 0.22], [0, 0, 0], 1, false);
  addMesh(fish, new THREE.SphereGeometry(0.03, 8, 6), eyeDark, [-0.085, 0.04, 0.22], [0, 0, 0], 1, false);
  model.add(fish);

  // ---- Rear rack + rocket booster -----------------------------------------
  addMesh(model, RB(0.44, 0.06, 0.66, 0.03), metal, [0, 1.02, -0.94]);
  tube([0.16, 1.0, -0.68], [0.14, 0.56, -0.9], 0.028, metal);
  tube([-0.16, 1.0, -0.68], [-0.14, 0.56, -0.9], 0.028, metal);
  addMesh(model, new THREE.CylinderGeometry(0.13, 0.13, 0.62, 14), pmat(0xFF5C6C, { roughness: 0.35, metalness: 0.2 }), [0, 0.82, -1.16], [Math.PI / 2, 0, 0]);
  addMesh(model, new THREE.SphereGeometry(0.13, 12, 10), cream, [0, 0.82, -1.47], [0, 0, 0], [1, 1, 0.8]);
  addMesh(model, new THREE.CylinderGeometry(0.09, 0.14, 0.2, 12), dark, [0, 0.82, -1.66], [Math.PI / 2, 0, 0]);
  addMesh(model, new THREE.CylinderGeometry(0.136, 0.136, 0.1, 14), cream, [0, 0.82, -1.0], [Math.PI / 2, 0, 0]);
  // pennant flag
  const flagPole = addMesh(model, new THREE.CylinderGeometry(0.022, 0.022, 0.95, 6), metal, [0.18, 1.5, -0.94]);
  const flagGrp = new THREE.Group(); flagGrp.position.set(0.18, 1.88, -0.94); model.add(flagGrp);
  const fShape = new THREE.Shape(); fShape.moveTo(0, 0.15); fShape.lineTo(-0.46, 0); fShape.lineTo(0, -0.15); fShape.closePath();
  const flagMesh = new THREE.Mesh(new THREE.ShapeGeometry(fShape), new THREE.MeshStandardMaterial({ color: 0xFFD23F, roughness: 0.55, side: THREE.DoubleSide }));
  flagMesh.rotation.y = Math.PI / 2; flagGrp.add(flagMesh);

  // ---- Headlamp + night beam ----------------------------------------------
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xFFF6C8, emissive: 0xFFF2B0, emissiveIntensity: 0.7, roughness: 0.2 });
  addMesh(model, new THREE.SphereGeometry(0.1, 12, 10), lampMat, [0, 1.16, 1.19], [0, 0, 0], [1, 0.9, 0.7], false);
  const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xFFF3B8, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
  lampGlow.scale.set(1.5, 1.5, 1); lampGlow.position.set(0, 1.16, 1.26); model.add(lampGlow);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xFFF0A8, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const beam = new THREE.Mesh(new THREE.ConeGeometry(1.5, 6.2, 18, 1, true), beamMat);
  beam.rotation.x = -Math.PI / 2; beam.position.set(0, 0.5, 4.2); model.add(beam);

  // ---- Pelican rider -------------------------------------------------------
  const driver = new THREE.Group();
  driver.position.set(0, 1.28, -0.34);
  model.add(driver);
  // torso (leaning forward)
  const torso = new THREE.Group(); torso.position.set(0, 0.34, 0.04); torso.rotation.x = 0.3; driver.add(torso);
  addMesh(torso, new THREE.SphereGeometry(0.47, 22, 18), white, [0, 0, 0], [0, 0, 0], [1.0, 1.22, 0.95]);
  // chest bib
  addMesh(torso, new THREE.SphereGeometry(0.33, 16, 12), cream, [0, 0.06, 0.22], [0, 0, 0], [0.86, 1.05, 0.72], false);
  // racing bib / suit stripe
  addMesh(torso, RB(0.52, 0.2, 0.06, 0.04, 3), pmat(0x22B8CF, { roughness: 0.5 }), [0, 0.12, 0.44], [0.05, 0, 0], 1, false);
  // tail feathers
  for (let k = -1; k <= 1; k++) {
    addMesh(torso, RB(0.14, 0.08, 0.42, 0.04, 2), featherGrey, [k * 0.16, -0.22, -0.45], [0.5 + Math.abs(k) * 0.1, k * 0.3, 0], 1, false);
  }
  // neck ring scarf
  addMesh(driver, new THREE.TorusGeometry(0.2, 0.075, 8, 18), pmat(0xFF5C93, { roughness: 0.5 }), [0, 0.78, 0.12], [Math.PI / 2 - 0.35, 0, 0]);
  // scarf tails (flap in wind)
  const scarfTails = [];
  for (let i = 0; i < 2; i++) {
    const tailPivot = new THREE.Group();
    tailPivot.position.set(i === 0 ? -0.08 : 0.09, 0.8, -0.04);
    driver.add(tailPivot);
    addMesh(tailPivot, RB(0.13, 0.05, 0.52, 0.025, 2), pmat(i === 0 ? 0xFF5C93 : 0xFFD23F, { roughness: 0.5 }), [0, 0, -0.26], [0, i === 0 ? 0.16 : -0.16, 0], 1, false);
    scarfTails.push(tailPivot);
  }
  // wings reaching to the grips (anchored in model space)
  for (const sx of [-1, 1]) {
    tube([sx * 0.36, 1.74, -0.14], [sx * 0.46, 1.48, 0.56], 0.105, white);
    tube([sx * 0.46, 1.48, 0.56], [sx * 0.44, 1.45, 0.68], 0.085, featherGrey);
    addMesh(model, new THREE.SphereGeometry(0.1, 10, 8), featherGrey, [sx * 0.44, 1.44, 0.69], [0, 0, 0], [1.05, 0.9, 1.15], false);
  }
  // legs to the pedals
  for (const sx of [-1, 1]) {
    tube([sx * 0.19, 1.36, -0.08], [sx * 0.21, 0.86, 0.12], 0.055, orange);
    tube([sx * 0.21, 0.86, 0.12], [sx * 0.23, 0.62, 0.04], 0.05, orange);
    addMesh(model, RB(0.2, 0.06, 0.34, 0.03, 2), orange, [sx * 0.24, 0.58, 0.16], [0, 0, 0], 1, false);
  }
  // head
  const head = new THREE.Group();
  head.position.set(0, 1.02, 0.3);
  driver.add(head);
  addMesh(head, new THREE.SphereGeometry(0.31, 22, 18), white, [0, 0, 0], [0, 0, 0], [0.92, 0.98, 1.02]);
  // eyes
  for (const sx of [-1, 1]) {
    const eg = new THREE.Group(); eg.position.set(sx * 0.185, 0.075, 0.19); eg.rotation.y = sx * 0.35; head.add(eg);
    addMesh(eg, new THREE.SphereGeometry(0.085, 12, 10), eyeWhite, [0, 0, 0], [0, 0, 0], [0.85, 1.12, 0.6], false);
    addMesh(eg, new THREE.SphereGeometry(0.045, 10, 8), eyeDark, [sx * 0.012, 0.0, 0.045], [0, 0, 0], [0.9, 1.1, 0.65], false);
    addMesh(eg, new THREE.SphereGeometry(0.017, 8, 6), glint, [sx * 0.012 - 0.02, 0.03, 0.08], [0, 0, 0], 1, false);
  }
  // beak: upper mandible + hooked tip + big pouch
  addMesh(head, RB(0.2, 0.1, 0.62, 0.045), beakMat, [0, 0.02, 0.52], [0.04, 0, 0]);
  addMesh(head, new THREE.ConeGeometry(0.075, 0.2, 8), pmat(0xFF7A2F, { roughness: 0.4 }), [0, -0.04, 0.86], [1.25, 0, 0], 1, false);
  const pouch = addMesh(head, new THREE.SphereGeometry(0.3, 18, 14), pouchMat, [0, -0.19, 0.4], [0.22, 0, 0], [0.72, 0.62, 1.38]);
  // pouch highlight
  addMesh(head, new THREE.SphereGeometry(0.2, 12, 10), pmat(0xFFB56B, { roughness: 0.45 }), [0, -0.12, 0.46], [0.22, 0, 0], [0.64, 0.4, 1.1], false);
  // cycling cap
  const capMat = pmat(0x22B8CF, { roughness: 0.45 });
  const capGeo = new THREE.SphereGeometry(0.325, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
  addMesh(head, capGeo, capMat, [0, 0.06, -0.01], [0, 0, 0], [0.98, 0.72, 1.04]);
  addMesh(head, RB(0.42, 0.045, 0.24, 0.02, 2), capMat, [0, 0.11, 0.3], [-0.18, 0, 0]);
  addMesh(head, new THREE.CylinderGeometry(0.33, 0.33, 0.05, 20, 1, true), cream, [0, 0.1, -0.01], [0, 0, 0], [0.985, 1, 1.03], false);
  // tiny cap button
  addMesh(head, new THREE.SphereGeometry(0.05, 8, 6), pmat(0xFFD23F), [0, 0.3, -0.01], [0, 0, 0], 1, false);

  // ---- Boost flames (rocket nozzle) ---------------------------------------
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xFFB347, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameCoreMat = new THREE.MeshBasicMaterial({ color: 0xFFF7C2, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = new THREE.Group();
  flames.visible = false;
  const fg = new THREE.Group();
  fg.position.set(0, 0.82, -1.76);
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.19, 1.0, 10), flameMat); outer.rotation.x = -Math.PI / 2; outer.position.z = -0.5; fg.add(outer);
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.6, 8), flameCoreMat); inner.rotation.x = -Math.PI / 2; inner.position.z = -0.3; fg.add(inner);
  fg.userData.phase = 0;
  flames.add(fg);
  model.add(flames);

  // ---- Shield placeholders (no items in pelican mode) ----------------------
  const shield = new THREE.Group(); shield.visible = false;
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.01, 4, 4), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }));
  const bubbleWire = new THREE.Mesh(new THREE.SphereGeometry(0.01, 4, 4), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }));
  shield.add(bubble, bubbleWire); model.add(shield);

  // ---- Blob shadow ---------------------------------------------------------
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 3.3), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, opacity: 0.5, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.04; blob.renderOrder = 2;
  root.add(blob);

  const rig = {
    root, tilt, spinGroup, model, driver, head, wheels, flames, shield, bubble, bubbleWire, blob, scarfTails,
    character: C, pelican: true,
    onUpdate: (k, dt, time, speedRatio) => {
      crank.rotation.x = k.wheelSpin * 0.42;
      const night = clamp01(k.night || 0);
      lampMat.emissiveIntensity = 0.6 + night * 2.6;
      lampGlow.material.opacity = 0.14 + night * 0.62;
      beamMat.opacity = 0.03 + night * 0.2 + (k.boostTime > 0 ? 0.05 : 0);
      pouch.scale.set(0.72, 0.62 * (1 + Math.sin(time * 6.5 + k.idx * 1.3) * 0.055 + speedRatio * 0.05), 1.38);
      flagGrp.rotation.y = Math.sin(time * 9 + k.idx) * 0.28 + Math.sin(time * 3.7) * 0.2;
      driver.rotation.x = 0.04 + speedRatio * 0.08 + (k.boostTime > 0 ? 0.08 : 0) + (k.airborne ? -0.06 : 0);
    },
  };
  return rig;
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

// ---------------------------------------------------------------------------
// Item boxes, pads, projectiles
// ---------------------------------------------------------------------------
export function buildItemBox() {
  const g = new THREE.Group();
  const tex = makeItemBoxTexture();
  const faceMat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.1, roughness: 0.25, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.45 });
  const cube = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.42, 1.42), faceMat);
  g.add(cube);
  const shell = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.62, 1.62), new THREE.MeshBasicMaterial({ color: 0x9FEFFF, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(shell);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.7, 1.7, 1.7)), new THREE.LineBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.85 }));
  g.add(edges);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xFFE48A, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.set(3.6, 3.6, 1); g.add(halo);
  g.userData = { cube, shell, edges, halo };
  return g;
}

export function buildBoostPad(themeId, width = 4.2, length = 6.4) {
  const th = THEMES[themeId];
  const tex = makeBoostTexture().clone();
  tex.needsUpdate = true;
  tex.wrapT = THREE.RepeatWrapping;
  const g = new THREE.Group();
  // base frame
  const base = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.7, length + 0.7), new THREE.MeshBasicMaterial({ color: themeId === 'neon' ? 0x1D2B7A : 0x28306B, transparent: true, opacity: 0.72 }));
  base.rotation.x = -Math.PI / 2; base.position.y = 0.05; g.add(base);
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(width, length), new THREE.MeshBasicMaterial({ map: tex, color: themeId === 'snow' ? 0x9FF6FF : 0xFFE879, transparent: true, opacity: 0.98, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  strip.rotation.x = Math.PI / 2; strip.position.y = 0.075; // double-sided, +Y points +Z
  g.add(strip);
  // side rails glow
  const railMat = new THREE.MeshBasicMaterial({ color: themeId === 'neon' ? 0x22D3EE : 0xFFE879, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, length), railMat);
    rail.position.set(sx * (width / 2 + 0.25), 0.09, 0); g.add(rail);
  }
  g.userData = { tex, strip, railMat };
  return g;
}

export function buildRocket(color = 0xFF4D6D) {
  const g = new THREE.Group();
  const white = pmat(0xFFF7E8, { roughness: 0.25 });
  const red = pmat(color, { roughness: 0.3 });
  const bodyGeo = new THREE.CapsuleGeometry(0.3, 0.95, 6, 14);
  bodyGeo.rotateX(Math.PI / 2);
  addMesh(g, bodyGeo, white, [0, 0, 0], [0, 0, 0], [1, 1, 1]);
  const nose = addMesh(g, new THREE.ConeGeometry(0.3, 0.6, 16), red, [0, 0, 0.86], [Math.PI / 2, 0, 0]);
  addMesh(g, new THREE.TorusGeometry(0.3, 0.055, 8, 18), red, [0, 0, 0.46]);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    addMesh(g, new RoundedBoxGeometry(0.06, 0.42, 0.46, 2, 0.025), red, [Math.cos(a) * 0.34, Math.sin(a) * 0.34, -0.48], [0, 0, a - Math.PI / 2]);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.1, 10), new THREE.MeshBasicMaterial({ color: 0xFFB347, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  flame.rotation.x = -Math.PI / 2; flame.position.z = -0.95; g.add(flame);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xFF9A3C, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.set(2.4, 2.4, 1); glow.position.z = -0.7; g.add(glow);
  g.userData = { flame, glow };
  return g;
}

export function buildBanana() {
  const g = new THREE.Group();
  const yellow = pmat(0xFFD23F, { roughness: 0.42 });
  const brown = pmat(0x8B5A2B, { roughness: 0.6 });
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    const arm = new THREE.Group();
    arm.rotation.y = a;
    const geo = new THREE.TorusGeometry(0.5, 0.17, 8, 12, 1.75);
    addMesh(arm, geo, yellow, [0.12, 0.25, 0], [Math.PI / 2, 0, 0.35], [1, 1, 0.7]);
    addMesh(arm, new THREE.SphereGeometry(0.09, 8, 6), brown, [0.05, 0.34, 0.63], [0, 0, 0], 1, false);
    g.add(arm);
  }
  const center = addMesh(g, new THREE.SphereGeometry(0.16, 10, 8), brown, [0, 0.2, 0], [0, 0, 0], [1, 0.7, 1]);
  return g;
}

export function buildBubbleProjectile(color = 0xA78BFA) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.62, clearcoat: 1, clearcoatRoughness: 0.05, emissive: color, emissiveIntensity: 0.35 });
  addMesh(g, new THREE.SphereGeometry(0.62, 20, 16), m, [0, 0, 0]);
  const rim = addMesh(g, new THREE.SphereGeometry(0.62, 18, 14), new THREE.MeshBasicMaterial({ color: 0xFFFFFF, wireframe: true, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false }), [0, 0, 0], [0, 0, 0], 1.02, false);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.set(3.2, 3.2, 1); g.add(glow);
  addMesh(g, new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.85 }), [-0.24, 0.26, 0.4], [0, 0, 0], [1, 0.6, 0.6], false);
  g.userData = { rim, glow };
  return g;
}

// ---------------------------------------------------------------------------
// Balloon (for battle display) — small procedural balloon mesh
// ---------------------------------------------------------------------------
export function buildBalloon(color = 0xFF5C93) {
  const g = new THREE.Group();
  const mat = pmat(color, { roughness: 0.2, metalness: 0.05 });
  const b = addMesh(g, new THREE.SphereGeometry(0.62, 20, 16), mat, [0, 0.8, 0], [0, 0, 0], [1, 1.15, 1]);
  addMesh(g, new THREE.ConeGeometry(0.12, 0.2, 10), mat, [0, 0.12, 0], [Math.PI, 0, 0]);
  const str = addMesh(g, new THREE.CylinderGeometry(0.018, 0.018, 0.55, 5), pmat(0xFFFFFF), [0, -0.2, 0], [0, 0, 0], 1, false);
  // highlight
  addMesh(g, new THREE.SphereGeometry(0.12, 10, 8), basic(0xFFFFFF, { transparent: true, opacity: 0.55 }), [-0.25, 1.12, 0.42], [0, 0, 0], [1, 1.5, 0.4], false);
  g.userData = { balloon: b, mat };
  return g;
}