import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  TRACK_DEFS, THEMES, buildPolarLayout, clamp, lerp, mod, wrapAngle, angleDiff, mulberry32,
} from './data.js';
import {
  pmat, emat, basic, addMesh, makeRoadTexture, makeCheckerTexture, makeBannerTexture, makeSignTexture,
  buildItemBox, buildBoostPad, glowTexture, star,
} from './models.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

export class Track {
  constructor(themeId, def = TRACK_DEFS[themeId], opts = {}) {
    this.themeId = themeId;
    this.theme = THEMES[themeId];
    this.def = def;
    this.width = def.width;
    // Track size selects one of THREE independent per-theme layouts (not a scaled copy).
    this.sizeMul = Math.max(1, Math.round(opts.sizeMul || 1));
    this.sizeId = opts.sizeId || 'std';
    this.N = 560 * this.sizeMul;
    const lay = (def.layouts && (def.layouts[this.sizeId] || def.layouts.std)) || def;
    this.layout = lay;

    // ---- Sample the closed spline, evenly in arc length --------------------
    const polar = lay.blocks ? buildPolarLayout(lay.blocks) : { angles: lay.angles || def.angles, radii: lay.radii || def.radii };
    const M = polar.angles.length;
    const baseH = lay.heights || def.heights || [];
    const heightAt = (t) => {
      if (!baseH.length) return 0;
      const f = mod(t, 1) * baseH.length, i0 = Math.floor(f) % baseH.length, i1 = (i0 + 1) % baseH.length;
      return lerp(baseH[i0], baseH[i1], f - Math.floor(f));
    };
    const ctrl = polar.angles.map((a, i) => {
      const rad = a * Math.PI / 180;
      const r = polar.radii[i];
      const h = lay.heights ? lay.heights[i] : heightAt(i / M);
      return new THREE.Vector3(Math.cos(rad) * r, h, Math.sin(rad) * r);
    });
    const curve = new THREE.CatmullRomCurve3(ctrl, true, 'catmullrom', 0.5);
    curve.arcLengthDivisions = 1600 * this.sizeMul;
    this.curve = curve;
    this.length = curve.getLength();
    this.segLen = this.length / this.N;
    const raw = curve.getSpacedPoints(this.N);
    raw.pop();
    const shift = lay.shiftFrac != null ? Math.round(lay.shiftFrac * this.N) : ((def.startShift || 0) % this.N);

    const P = [], T = [], R = [], yaw = [];
    for (let i = 0; i < this.N; i++) P.push(raw[(i + shift) % this.N].clone());
    // light smoothing on elevation to avoid kinks after shifting
    for (let i = 0; i < this.N; i++) {
      const a = P[(i - 1 + this.N) % this.N], b = P[i], c = P[(i + 1) % this.N];
      const tx = c.x - a.x, tz = c.z - a.z;
      const len = Math.hypot(tx, tz) || 1;
      const t = new THREE.Vector3(tx / len, 0, tz / len);
      T.push(t);
      R.push(new THREE.Vector3(-t.z, 0, t.x)); // right-hand side of travel
      yaw.push(Math.atan2(t.x, t.z));
    }
    this.P = P; this.T = T; this.R = R; this.yaw = yaw;

    // ---- Curvature & racing line ------------------------------------------
    this.curvature = new Array(this.N).fill(0);
    for (let i = 0; i < this.N; i++) {
      const a = this.yaw[(i - 5 + this.N) % this.N], b = this.yaw[(i + 5) % this.N];
      this.curvature[i] = angleDiff(b, a) / (10 * this.segLen); // + = left turn
    }
    // smooth curvature
    for (let pass = 0; pass < 2; pass++) {
      const src = this.curvature.slice();
      for (let i = 0; i < this.N; i++) {
        this.curvature[i] = (src[(i - 1 + this.N) % this.N] + src[i] * 2 + src[(i + 1) % this.N]) / 4;
      }
    }
    this.raceLine = new Array(this.N).fill(0);
    let rawLine = [];
    for (let i = 0; i < this.N; i++) {
      rawLine.push(clamp(-this.curvature[i] * 155, -3.7, 3.7));
    }
    for (let i = 0; i < this.N; i++) {
      let s = 0, w = 0;
      for (let k = -6; k <= 6; k++) { const wt = 7 - Math.abs(k); s += rawLine[(i + k + this.N) % this.N] * wt; w += wt; }
      this.raceLine[i] = clamp(s / w, -(this.width - 2.2), this.width - 2.2);
    }

    // ---- Zones: approach ramps, elevated viaduct, mountain tunnel ----------
    this.zones = { tunnel: null, bridge: null };
    const zdef = lay.zones || def.zones || {};
    const smooth01 = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
    this.bridgeGap = zdef.bridge && zdef.bridge.gap != null ? zdef.bridge.gap : 18;
    this.valleyY = (this.theme.ocean ? this.theme.ocean.y : -5) - 3.3;
    for (const key of ['bridge', 'tunnel']) {
      const z = zdef[key]; if (!z) continue;
      const s0 = z.f0 * this.length, s1 = z.f1 * this.length;
      this.zones[key] = {
        key, s0, s1, len: s1 - s0,
        i0: Math.round(this.idxFromS(s0)), i1: Math.round(this.idxFromS(s1)),
        rampS: (key === 'bridge' ? 0.03 : 0.024) * this.length,
        gap: this.bridgeGap, name: z.name || '', en: z.en || '',
      };
    }
    this.bridgeOpen = new Array(this.N).fill(0);
    this.tunnelLift = new Array(this.N).fill(0);
    for (let i = 0; i < this.N; i++) {
      const s = i * this.segLen;
      const bz = this.zones.bridge;
      if (bz) {
        const d0 = this.sDelta(s, bz.s0), d1 = this.sDelta(s, bz.s1);
        let v = 0;
        if (d0 >= 0 && d1 <= 0) v = 1;
        else if (d0 < 0 && d0 > -bz.rampS) v = smooth01(1 + d0 / bz.rampS);
        else if (d1 > 0 && d1 < bz.rampS) v = smooth01(1 - d1 / bz.rampS);
        this.bridgeOpen[i] = v;
      }
      const tz = this.zones.tunnel;
      if (tz) {
        const d0 = this.sDelta(s, tz.s0), d1 = this.sDelta(s, tz.s1);
        let v = 0;
        if (d0 >= 0 && d1 <= 0) v = 1;
        else if (d0 < 0 && d0 > -tz.rampS) v = smooth01(1 + d0 / tz.rampS);
        else if (d1 > 0 && d1 < tz.rampS) v = smooth01(1 - d1 / tz.rampS);
        this.tunnelLift[i] = v;
      }
    }
    this.plain = new Array(this.N).fill(true);
    for (let i = 0; i < this.N; i++) {
      if (this.bridgeOpen[i] > 0.001 || this.tunnelLift[i] > 0.001) this.plain[i] = false;
    }
    const inTunnelNear = (s, margin) => {
      const tz = this.zones.tunnel; if (!tz) return false;
      const d0 = this.sDelta(s, tz.s0), d1 = this.sDelta(s, tz.s1);
      return d0 > -(tz.rampS + margin) && d1 < (tz.rampS + margin);
    };

    // ---- Feature placement -------------------------------------------------
    this.boostPadDefs = (lay.boostPads || def.boostPads).map(p => ({ s: p.f * this.length, lat: p.lat }));
    this.itemRowS = (lay.itemRows || def.itemRows).map(f => f * this.length);
    // keep item rows and boost pads out of the tunnel interior
    for (let k = 0; k < this.itemRowS.length; k++) {
      if (inTunnelNear(this.itemRowS[k], 10)) this.itemRowS[k] = mod(this.zones.tunnel.s1 + this.zones.tunnel.rampS + 24 + k * 6, this.length);
    }
    for (const bp of this.boostPadDefs) {
      if (inTunnelNear(bp.s, 10)) bp.s = mod(this.zones.tunnel.s1 + this.zones.tunnel.rampS + 30, this.length);
    }
    this.jumpS = (lay.jumpFrac != null ? lay.jumpFrac : def.jumpFrac) * this.length;
    // snap jump to a moderately straight area near target
    this.jumpS = this.findStraightS(this.jumpS, 0.09);
    for (let guard = 0; guard < 8 && inTunnelNear(this.jumpS, 14); guard++) {
      this.jumpS = mod(this.zones.tunnel.s1 + this.zones.tunnel.rampS + 34 + guard * 10, this.length);
      this.jumpS = this.findStraightS(this.jumpS, 0.035);
    }
    // make sure jump is not on top of an item row or boost pad
    for (const s of this.itemRowS) {
      if (Math.abs(this.sDelta(s, this.jumpS)) < 16) { this.jumpS += 18; break; }
    }
    for (const bp of this.boostPadDefs) {
      if (Math.abs(this.sDelta(bp.s, this.jumpS)) < 12) bp.s = mod(bp.s + 20, this.length);
    }
    this.jumpS = mod(this.jumpS, this.length);

    // terrain profile constants
    this.terrainLats = [this.width + 1.12, this.width + 4.6, this.width + 9.2, this.width + 14.8, this.width + 21.0, this.width + 27.5];
    this.baseY = -9;
    this._rng = mulberry32(themeId === 'candy' ? 1234 : themeId === 'neon' ? 5678 : 9012);
  }

  // -------------------------------------------------------------------------
  isPlainIdx(i, margin = 0) {
    for (let k = -margin; k <= margin; k++) if (!this.plain[mod(i + k, this.N)]) return false;
    return true;
  }
  // Nearest sample index to a track fraction that is outside tunnel / bridge zones
  findPlainIdx(f, margin = 0) {
    const target = Math.round(mod(f, 1) * this.N);
    for (let k = 0; k < this.N / 2; k++) {
      const cands = k === 0 ? [target] : [mod(target + k, this.N), mod(target - k, this.N)];
      for (const i of cands) if (this.isPlainIdx(i, margin)) return i;
    }
    return mod(target, this.N);
  }
  zoneAtS(s) {
    const tz = this.zones && this.zones.tunnel, bz = this.zones && this.zones.bridge;
    const near = (z, extra) => {
      if (!z) return false;
      const d0 = this.sDelta(s, z.s0), d1 = this.sDelta(s, z.s1);
      return d0 >= -(z.rampS + extra) && d1 <= (z.rampS + extra);
    };
    if (near(tz, 0)) return 'tunnel';
    if (near(bz, 0)) return 'bridge';
    return null;
  }
  sDelta(a, b) {
    let d = a - b;
    while (d > this.length / 2) d -= this.length;
    while (d < -this.length / 2) d += this.length;
    return d;
  }
  idxFromS(s) { return mod(s / this.segLen, this.N); }
  findStraightS(targetS, windowFrac) {
    const center = Math.floor(this.idxFromS(targetS));
    const half = Math.floor(this.N * windowFrac);
    let best = Infinity, bestI = center;
    for (let k = -half; k <= half; k++) {
      const i = (center + k + this.N) % this.N;
      let sum = 0;
      for (let j = 0; j < 26; j += 2) sum += Math.abs(this.curvature[(i + j) % this.N]);
      sum += Math.abs(k) * 0.00008;
      if (sum < best) { best = sum; bestI = i; }
    }
    return bestI * this.segLen;
  }

  samplePos(i, lat = 0, up = 0, out = new THREE.Vector3()) {
    const idx = mod(i, this.N);
    const a = this.P[Math.floor(idx) % this.N], b = this.P[(Math.floor(idx) + 1) % this.N];
    const f = idx - Math.floor(idx);
    const rA = this.R[Math.floor(idx) % this.N], rB = this.R[(Math.floor(idx) + 1) % this.N];
    out.set(
      lerp(a.x, b.x, f) + lerp(rA.x, rB.x, f) * lat,
      lerp(a.y, b.y, f) + up,
      lerp(a.z, b.z, f) + lerp(rA.z, rB.z, f) * lat,
    );
    return out;
  }

  roadY(idx) {
    const i0 = Math.floor(mod(idx, this.N));
    const i1 = (i0 + 1) % this.N;
    const f = mod(idx, 1);
    return lerp(this.P[i0].y, this.P[i1].y, f);
  }

  // Height of the terrain ribbon at a sample and absolute lateral distance.
  // - bridge zones: terrain recedes outward and dips under the sea (lagoon under the viaduct)
  // - tunnel zones: terrain is lifted into a mountain ridge wrapping over the tunnel roof
  terrainYAt(i, absLat) {
    const N = this.N;
    const idx = mod(i, N);
    const i0 = Math.floor(idx) % N, i1 = (i0 + 1) % N, f = idx - Math.floor(idx);
    const b = lerp(this.bridgeOpen[i0], this.bridgeOpen[i1], f);
    const lift = lerp(this.tunnelLift[i0], this.tunnelLift[i1], f);
    const W = this.width;
    const inner = W + 1.12 + b * this.bridgeGap;
    const span = Math.max(1, (27.5 - 1.12) * (1 - 0.35 * b));
    const t = clamp((absLat - inner) / span, 0, 1.15);
    const baseRoad = this.roadY(idx) - 0.03;
    let h = lerp(baseRoad, this.valleyY, b);
    h += Math.pow(Math.max(0, t), 1.15) * 1.95;
    h += Math.sin(idx * 0.21 + absLat * 0.37) * 0.26 * Math.min(1, t * 3) * (1 - b);
    h += Math.sin(idx * 0.083 + 1.7 + absLat * 0.12) * 0.34 * Math.min(1, t * 2) * (1 - b);
    if (lift > 0) h += lift * (7.5 - 2.8 * clamp(t, 0, 1));
    return h;
  }

  terrainPoint(i, lat, extraY = 0, out = new THREE.Vector3()) {
    const idx = mod(i, this.N);
    const i0 = Math.floor(idx), f = idx - i0;
    const i1 = (i0 + 1) % this.N;
    const P0 = this.P[i0], P1 = this.P[i1];
    const R0 = this.R[i0], R1 = this.R[i1];
    const y0 = this.terrainYAt(i0, Math.abs(lat)), y1 = this.terrainYAt(i1, Math.abs(lat));
    out.set(
      lerp(P0.x, P1.x, f) + lerp(R0.x, R1.x, f) * lat,
      lerp(y0, y1, f) + extraY,
      lerp(P0.z, P1.z, f) + lerp(R0.z, R1.z, f) * lat,
    );
    return out;
  }

  // Project a world position onto the track, returns nearest info
  nearest(pos, hintIdx = -1, out = {}) {
    const N = this.N, P = this.P;
    let bestI = 0, bestD = Infinity;
    if (hintIdx < 0) {
      for (let i = 0; i < N; i++) {
        const dx = P[i].x - pos.x, dz = P[i].z - pos.z;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; bestI = i; }
      }
    } else {
      const h = Math.round(hintIdx);
      for (let k = -16; k <= 16; k++) {
        const i = (h + k + N * 2) % N;
        const dx = P[i].x - pos.x, dz = P[i].z - pos.z;
        const d = dx * dx + dz * dz;
        // bias towards hint center to prevent skipping on close parallel sections
        const score = d + Math.abs(k) * 0.0001;
        if (score < bestD) { bestD = score; bestI = i; }
      }
    }
    const p = P[bestI], t = this.T[bestI], r = this.R[bestI];
    const dx = pos.x - p.x, dz = pos.z - p.z;
    const along = dx * t.x + dz * t.z;
    const lat = dx * r.x + dz * r.z;
    let fIdx = bestI + along / this.segLen;
    fIdx = mod(fIdx, N);
    out.idx = fIdx;
    out.sample = bestI;
    out.lat = lat;
    out.s = fIdx * this.segLen;
    out.y = this.roadY(fIdx);
    return out;
  }

  // -------------------------------------------------------------------------
  //  Geometry builders
  // -------------------------------------------------------------------------
  buildInto(scene) {
    this.group = new THREE.Group();
    this.group.name = 'track-' + this.themeId;
    scene.add(this.group);
    this.buildRoad();
    this.buildCurbsAndTerrain();
    this.buildBarriers();
    this.buildBridge();
    this.buildTunnel();
    this.buildStartArch();
    this.buildBoostPads();
    this.buildItemBoxes();
    this.buildJumpRamp();
    return this;
  }

  buildRoad() {
    const N = this.N, W = this.width, cols = 5;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const ii = i % N;
      const s = i * this.segLen;
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1); // 0..1 across
        const lat = (u * 2 - 1) * W;
        const crown = (1 - Math.abs(u * 2 - 1)) * 0.045;
        pos.push(this.P[ii].x + this.R[ii].x * lat, this.P[ii].y + crown, this.P[ii].z + this.R[ii].z * lat);
        uv.push(u, s / 12);
      }
    }
    for (let i = 0; i < N; i++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = i * cols + c, b = (i + 1) * cols + c, d = i * cols + c + 1, e = (i + 1) * cols + c + 1;
        // left-to-right across (+R): order a, d, b and d, e, b gives +Y
        idx.push(a, d, b, d, e, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const tex = makeRoadTexture(this.themeId);
    tex.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshStandardMaterial({
      map: tex, roughness: this.themeId === 'neon' ? 0.36 : 0.68,
      metalness: this.themeId === 'neon' ? 0.32 : 0.04, envMapIntensity: 0.4,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'road';
    this.group.add(mesh);
    this.roadMesh = mesh;

    // start / finish checker strip
    const checker = new THREE.Mesh(
      new THREE.PlaneGeometry(W * 2 - 0.2, 3.2),
      new THREE.MeshStandardMaterial({ map: makeCheckerTexture(10, 2), roughness: 0.55 }),
    );
    checker.rotation.x = -Math.PI / 2;
    const g = new THREE.Group();
    g.position.copy(this.P[0]); g.position.y += 0.085;
    g.rotation.y = this.yaw[0];
    g.add(checker);
    checker.receiveShadow = true;
    this.group.add(g);

    // neon edge light strips
    if (this.themeId === 'neon' || this.themeId === 'snow') {
      const lats = [-(W - 0.32), (W - 0.32)];
      lats.forEach((lat, k) => {
        const strip = this.makeFlatRibbon(lat - 0.11, lat + 0.11, 0.06, 0.06, null,
          this.themeId === 'neon' ? (k === 0 ? 0x22D3EE : 0xF472B6) : 0xBFF2FF,
          0.95, true);
        strip.renderOrder = 3;
        this.group.add(strip);
      });
    }
    // thin road-edge shadow / depth line
    for (const side of [-1, 1]) {
      const skirt = this.makeFlatRibbon(side * W, side * (W + 0.14), 0.02, -0.22, null, null, 1, false, 0x1B1738);
      this.group.add(skirt);
    }
  }

  makeFlatRibbon(latA, latB, upA, upB, colorFn, flatColor, opacity = 1, additive = false, tailColor = null) {
    const N = this.N;
    const pos = [], col = [], idx = [];
    const cA = flatColor != null ? new THREE.Color(flatColor) : null;
    const cT = tailColor != null ? new THREE.Color(tailColor) : null;
    for (let i = 0; i <= N; i++) {
      const ii = i % N;
      const p = this.P[ii], r = this.R[ii];
      const y0 = typeof upA === 'function' ? upA(i) : upA;
      const y1 = typeof upB === 'function' ? upB(i) : upB;
      pos.push(p.x + r.x * latA, p.y + y0, p.z + r.z * latA);
      pos.push(p.x + r.x * latB, p.y + y1, p.z + r.z * latB);
      if (colorFn) {
        const c0 = colorFn(i, 0), c1 = colorFn(i, 1);
        col.push(c0.r, c0.g, c0.b, c1.r, c1.g, c1.b);
      } else if (cA || cT) {
        const baseC = cA || cT;
        const c0 = baseC.clone().lerp(cT || baseC, i / N), c1 = c0.clone();
        col.push(c0.r, c0.g, c0.b, c1.r, c1.g, c1.b);
      }
    }
    for (let i = 0; i < N; i++) {
      const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1;
      if (latB > latA) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (col.length) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    let mat;
    if (additive) {
      mat = new THREE.MeshBasicMaterial({ vertexColors: !!colorFn || !!tailColor, color: (!colorFn && !tailColor) ? 0xffffff : 0xffffff, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    } else if (colorFn || (cA || cT)) {
      mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.03, side: THREE.DoubleSide });
    } else {
      mat = new THREE.MeshStandardMaterial({ color: flatColor != null ? flatColor : 0xffffff, roughness: 0.6, metalness: 0.02, side: THREE.DoubleSide });
    }
    return new THREE.Mesh(geo, mat);
  }

  buildCurbsAndTerrain() {
    const N = this.N, W = this.width, th = this.theme;
    const cA = new THREE.Color(th.curb[0]), cB = new THREE.Color(th.curb[1]);

    // ---- Curbs (alternating colored segments) ----
    for (const side of [-1, 1]) {
      const pos = [], col = [], idx = [];
      const latIn = side * (W + 0.02), latOut = side * (W + 1.12);
      let vi = 0;
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        const c = (Math.floor(i / 2) % 2 === 0) ? cA : cB;
        const pts = [
          [i, latIn, 0.045], [i, latOut, 0.18], [j, latOut, 0.18], [j, latIn, 0.045],
        ];
        for (const [ii, lat, dy] of pts) {
          pos.push(this.P[ii].x + this.R[ii].x * lat, this.P[ii].y + dy, this.P[ii].z + this.R[ii].z * lat);
          col.push(c.r, c.g, c.b);
        }
        if (side > 0) idx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        else idx.push(vi, vi + 2, vi + 1, vi, vi + 3, vi + 2);
        vi += 4;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.03, side: THREE.DoubleSide }));
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    // ---- Terrain ribbon on both sides ----
    const cols = this.terrainLats.map((v, k) => (k === 0 ? W + 1.12 : v));
    const palette = th.terrain.map(h => new THREE.Color(h));
    const pickColor = (i, c) => {
      // stylized patches: inner bands mostly base, further bands shift through palette
      let n = Math.sin(i * 0.055 + c * 1.7) * 0.5 + 0.5;
      let m = Math.sin(i * 0.021 + 2.1) * 0.5 + 0.5;
      let pi = 0;
      if (this.themeId === 'candy') {
        pi = c <= 1 ? 0 : (m > 0.55 ? 1 : n > 0.62 ? 2 : n < 0.24 ? 3 : 0);
      } else if (this.themeId === 'neon') {
        pi = c <= 1 ? 0 : (n > 0.6 ? 1 : m > 0.6 ? 3 : 0);
      } else {
        pi = c <= 1 ? 0 : (n > 0.58 ? 1 : m > 0.57 ? 2 : n < 0.22 ? 3 : 0);
      }
      const col = palette[pi % palette.length].clone();
      const shade = 0.93 + 0.1 * Math.sin(i * 0.13 + c * 2.3);
      col.multiplyScalar(shade);
      return col;
    };

    for (const side of [-1, 1]) {
      const pos = [], col = [], idx = [];
      const rows = N + 1, nc = cols.length;
      for (let i = 0; i <= N; i++) {
        const ii = i % N;
        const inner = W + 1.12 + this.bridgeOpen[ii] * this.bridgeGap;
        const ratio = ((W + 27.5) - inner) / 26.38;
        for (let c = 0; c < nc; c++) {
          const colLat = c === 0 ? inner : inner + (cols[c] - (W + 1.12)) * ratio;
          const lat = side * colLat;
          const y = this.terrainYAt(ii, colLat) + (c === 0 ? 0.02 : 0);
          pos.push(this.P[ii].x + this.R[ii].x * lat, y, this.P[ii].z + this.R[ii].z * lat);
          const cc = pickColor(ii, c);
          col.push(cc.r, cc.g, cc.b);
        }
      }
      for (let i = 0; i < N; i++) {
        for (let c = 0; c < nc - 1; c++) {
          const a = i * nc + c, b = i * nc + c + 1, d = (i + 1) * nc + c, e = (i + 1) * nc + c + 1;
          if (side > 0) idx.push(a, b, d, b, e, d);
          else idx.push(a, d, b, b, d, e);
        }
      }
      let geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx);
      geo = geo.toNonIndexed();
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, flatShading: true, side: THREE.DoubleSide }));
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    // ---- Outer cliff skirt down to base level ----
    const skirtColTop = new THREE.Color(th.skirt), skirtColBot = new THREE.Color(th.skirt).multiplyScalar(0.55);
    for (const side of [-1, 1]) {
      const lat = side * cols[cols.length - 1];
      const pos = [], col = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const ii = i % N;
        const x = this.P[ii].x + this.R[ii].x * lat, z = this.P[ii].z + this.R[ii].z * lat;
        const top = this.terrainYAt(ii, cols[cols.length - 1]);
        pos.push(x, top, z, x, this.baseY, z);
        col.push(skirtColTop.r, skirtColTop.g, skirtColTop.b, skirtColBot.r, skirtColBot.g, skirtColBot.b);
      }
      for (let i = 0; i < N; i++) {
        const a = i * 2, b = a + 1, c = (i + 1) * 2, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: THREE.DoubleSide }));
      this.group.add(mesh);
    }

    // ---- Neon overlay decals on terrain (glowing rings / streaks) ----
    if (this.themeId === 'neon') {
      for (const side of [-1, 1]) {
        const colorFn = (i) => {
          const on = (Math.floor(i / 4) % 2 === 0);
          return on ? new THREE.Color(side > 0 ? 0x22D3EE : 0xF472B6).multiplyScalar(0.72) : new THREE.Color(0x1b1548);
        };
        const ribbon = this.makeFlatRibbon(side * (W + 4.6), side * (W + 4.95), 0.72, 0.72, colorFn, null, 1, false);
        // height follows terrain approximately; raise slightly above terrain profile
        const posAttr = ribbon.geometry.attributes.position;
        for (let i = 0; i <= N; i++) {
          const ii = i % N;
          for (let k = 0; k < 2; k++) {
            const v = i * 2 + k;
            const lat = (k === 0 ? W + 4.6 : W + 4.95) * side;
            const yy = this.terrainYAt(ii, Math.abs(lat)) + 0.06;
            posAttr.setY(v, yy);
          }
        }
        ribbon.material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
        this.group.add(ribbon);
      }
    }
  }

  buildBarriers() {
    const N = this.N, W = this.width, th = this.theme;
    const B = W + 3.02;
    const cA = new THREE.Color(th.barrier[0]), cB = new THREE.Color(th.barrier[1]);
    const topCol = new THREE.Color(th.barrierTop);
    const step = 2;

    for (const side of [-1, 1]) {
      // vertical inner wall + horizontal cap, alternating colors
      const pos = [], col = [], idx = [];
      let vi = 0;
      for (let i = 0; i < N; i += step) {
        const j = Math.min(N, i + step);
        const ii = i % N, jj = j % N;
        const c = (Math.floor(i / step) % 2 === 0) ? cA : cB;
        const c2 = c.clone().multiplyScalar(0.86);
        const mk = (idxS, lat, dy, cc) => {
          pos.push(this.P[idxS].x + this.R[idxS].x * lat, this.P[idxS].y + dy, this.P[idxS].z + this.R[idxS].z * lat);
          col.push(cc.r, cc.g, cc.b);
        };
        // inner wall (at lat = side*B) from terrain base to 1.05
        mk(ii, side * B, -0.05, c); mk(ii, side * B, 1.05, c);
        mk(jj, side * B, -0.05, c); mk(jj, side * B, 1.05, c);
        // top cap from B to B+0.42
        mk(ii, side * (B + 0.42), 1.05, c2); mk(jj, side * (B + 0.42), 1.05, c2);
        // 8 verts per quad pair
        if (side > 0) {
          idx.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
          idx.push(vi + 1, vi + 4, vi + 3, vi + 4, vi + 5, vi + 3);
        } else {
          idx.push(vi, vi + 2, vi + 1, vi + 1, vi + 2, vi + 3);
          idx.push(vi + 1, vi + 3, vi + 4, vi + 4, vi + 3, vi + 5);
        }
        vi += 6;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      const wall = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.05, side: THREE.DoubleSide }));
      wall.castShadow = false; wall.receiveShadow = true;
      this.group.add(wall);

      // glowing top rail
      const railLat = side * (B + 0.21);
      const railColorFn = (i, k) => {
        if (this.themeId === 'neon') {
          const phase = Math.floor(i / 12) % 2;
          const c = phase === 0 ? new THREE.Color(0x22D3EE) : new THREE.Color(0xF472B6);
          return c.multiplyScalar(0.8);
        }
        const c = topCol.clone().multiplyScalar(0.62 + 0.16 * Math.sin(i * 0.22));
        return c;
      };
      const rail = this.makeFlatRibbon(railLat - 0.09, railLat + 0.09, 1.09, 1.09, railColorFn, null, 1, true);
      this.group.add(rail);
    }

    // Posts with colored caps every 8 samples
    const postGeo = new RoundedBoxGeometry(0.26, 1.3, 0.26, 2, 0.08);
    const capGeo = new THREE.SphereGeometry(0.23, 10, 8);
    const countPerSide = Math.ceil(N / 8);
    const total = countPerSide * 2;
    const postMat = new THREE.MeshStandardMaterial({ color: this.themeId === 'neon' ? 0x2a2466 : 0xfff7ea, roughness: 0.4 });
    const posts = new THREE.InstancedMesh(postGeo, postMat, total);
    const caps = new THREE.InstancedMesh(capGeo, new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.1 }), total);
    const dummy = new THREE.Object3D();
    let pi = 0;
    for (const side of [-1, 1]) {
      for (let k = 0; k < countPerSide; k++) {
        const i = (k * 8) % N;
        const lat = side * (B + 0.21);
        dummy.position.set(this.P[i].x + this.R[i].x * lat, this.P[i].y + 0.75, this.P[i].z + this.R[i].z * lat);
        dummy.rotation.set(0, this.yaw[i], 0);
        dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        posts.setMatrixAt(pi, dummy.matrix);
        dummy.position.y = this.P[i].y + 1.42;
        dummy.updateMatrix();
        caps.setMatrixAt(pi, dummy.matrix);
        const capCols = this.themeId === 'candy' ? [0xFF5C93, 0xFFD23F, 0x2FD9C5] : this.themeId === 'neon' ? [0x22D3EE, 0xF472B6] : [0x7DD3FC, 0xFFFFFF, 0xC4B5FD];
        caps.setColorAt(pi, new THREE.Color(capCols[k % capCols.length]));
        pi++;
      }
    }
    posts.instanceMatrix.needsUpdate = true; caps.instanceMatrix.needsUpdate = true;
    if (caps.instanceColor) caps.instanceColor.needsUpdate = true;
    posts.castShadow = false; caps.castShadow = false;
    this.group.add(posts, caps);
  }

  // -------------------------------------------------------------------------
  //  ELEVATED VIADUCT + APPROACH RAMPS (高架桥 / 匝道)
  // -------------------------------------------------------------------------
  buildBridge() {
    const z = this.zones.bridge; if (!z) return;
    const N = this.N, W = this.width, B = W + 3.02, eW = B + 0.5;
    const th = this.theme, oc = th.ocean;
    const run = [];
    for (let i = 0; i < N; i++) if (this.bridgeOpen[i] > 0.012) run.push(i);
    if (run.length < 4) return;
    const M = run.length;
    const isNeon = this.themeId === 'neon';
    const fasciaC = new THREE.Color(oc.fascia);
    const darkC = new THREE.Color(oc.pillar).multiplyScalar(0.42);

    const ribbon = (latA, latB, dyA, dyB, color, opts = {}) => {
      const pos = [], idx = [];
      for (let k = 0; k < M; k++) {
        const i = run[k], p = this.P[i], r = this.R[i];
        pos.push(p.x + r.x * latA, p.y + dyA, p.z + r.z * latA, p.x + r.x * latB, p.y + dyB, p.z + r.z * latB);
      }
      for (let k = 0; k < M - 1; k++) { const a = k * 2, b = a + 1, d = a + 2, e = a + 3; idx.push(a, b, d, b, e, d); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color, roughness: opts.roughness != null ? opts.roughness : 0.62, metalness: opts.metalness != null ? opts.metalness : 0.08,
        side: THREE.DoubleSide, emissive: opts.emissive != null ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
        emissiveIntensity: opts.emissiveI != null ? opts.emissiveI : 0,
      });
      const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.castShadow = false;
      this.group.add(mesh); return mesh;
    };

    // deck surface (fills the strip between curb and barrier + spans full width under everything)
    ribbon(-eW, eW, -0.2, -0.2, oc.deck, { roughness: 0.7 });
    // glowing / painted edge stripes just inside the barriers
    ribbon(-eW + 0.04, -eW + 0.46, -0.17, -0.17, oc.fascia, { roughness: 0.5, emissive: isNeon ? oc.fascia : null, emissiveI: 0.9 });
    ribbon(eW - 0.46, eW - 0.04, -0.17, -0.17, oc.fascia, { roughness: 0.5, emissive: isNeon ? oc.fascia : null, emissiveI: 0.9 });
    // center lane dashes on the strip outside barriers are hidden; underside slab
    ribbon(-eW, eW, -1.42, -1.42, darkC, { roughness: 0.86 });
    // side fascia beams (two-tone)
    for (const side of [-1, 1]) {
      ribbon(side * eW, side * eW, -0.2, -0.98, oc.fascia, { roughness: 0.5, emissive: isNeon ? oc.fascia : null, emissiveI: 0.75 });
      ribbon(side * eW, side * eW, -0.98, -1.42, oc.deck, { roughness: 0.7 });
    }

    // ---- Piers & cross beams ----
    const pierIdx = [];
    let lastK = -99;
    for (let k = 2; k < M - 2; k++) {
      const i = run[k];
      if (this.bridgeOpen[i] < 0.94) continue;
      if (k - lastK < 10) continue;
      lastK = k; pierIdx.push(i);
    }
    if (pierIdx.length) {
      const baseY = this.valleyY - 1.4;
      const colGeo = new THREE.CylinderGeometry(0.62, 1.0, 1, 10);
      const pillarMat = new THREE.MeshStandardMaterial({ color: oc.pillar, roughness: 0.72, metalness: 0.05 });
      const pillars = new THREE.InstancedMesh(colGeo, pillarMat, pierIdx.length * 2);
      const beamGeo = new THREE.BoxGeometry(W * 1.12 + 2.2, 1.05, 1.8);
      const beamMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(oc.pillar).multiplyScalar(0.8), roughness: 0.75 });
      const beams = new THREE.InstancedMesh(beamGeo, beamMat, pierIdx.length);
      const ringGeo = new THREE.TorusGeometry(0.8, 0.16, 8, 18);
      const ringMat = new THREE.MeshStandardMaterial({ color: oc.fascia, roughness: 0.4, metalness: 0.15, emissive: new THREE.Color(oc.fascia), emissiveIntensity: isNeon ? 1.0 : 0.25 });
      const rings = new THREE.InstancedMesh(ringGeo, ringMat, pierIdx.length * 2);
      const dummy = new THREE.Object3D();
      let pi = 0, ri = 0;
      for (const i of pierIdx) {
        const p = this.P[i], r = this.R[i], yTop = p.y - 1.42;
        const h = yTop - baseY;
        const lat = W * 0.56;
        for (const side of [-1, 1]) {
          dummy.position.set(p.x + r.x * side * lat, baseY + h / 2, p.z + r.z * side * lat);
          dummy.rotation.set(0, this.yaw[i], 0);
          dummy.scale.set(1, h, 1); dummy.updateMatrix();
          pillars.setMatrixAt(pi++, dummy.matrix);
          dummy.position.set(p.x + r.x * side * lat, p.y - 4.0, p.z + r.z * side * lat);
          dummy.rotation.set(Math.PI / 2, 0, 0);
          dummy.scale.set(1.02, 1.02, 1); dummy.updateMatrix();
          rings.setMatrixAt(ri++, dummy.matrix);
        }
        dummy.position.set(p.x, yTop - 0.42, p.z);
        dummy.rotation.set(0, this.yaw[i], 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        beams.setMatrixAt(pierIdx.indexOf(i), dummy.matrix);
      }
      pillars.instanceMatrix.needsUpdate = true; beams.instanceMatrix.needsUpdate = true; rings.instanceMatrix.needsUpdate = true;
      pillars.castShadow = false; beams.castShadow = false; rings.castShadow = false;
      this.group.add(pillars, beams, rings);
    }

    // ---- Bridge lamps on barrier posts ----
    const lampIdx = [];
    for (let k = 0; k < M; k += 4) { if (this.bridgeOpen[run[k]] > 0.45) lampIdx.push(run[k]); }
    if (lampIdx.length) {
      const lampGeo = new THREE.SphereGeometry(0.22, 10, 8);
      const lampMat = new THREE.MeshBasicMaterial({ color: oc.lamp, toneMapped: false });
      const lamps = new THREE.InstancedMesh(lampGeo, lampMat, lampIdx.length * 2);
      const dummy = new THREE.Object3D();
      let li = 0;
      for (const i of lampIdx) {
        for (const side of [-1, 1]) {
          const lat = side * (B + 0.21);
          dummy.position.set(this.P[i].x + this.R[i].x * lat, this.P[i].y + 1.88, this.P[i].z + this.R[i].z * lat);
          dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
          lamps.setMatrixAt(li++, dummy.matrix);
        }
      }
      lamps.instanceMatrix.needsUpdate = true; lamps.castShadow = false;
      this.group.add(lamps);
    }

    // ---- Bridge name gates at both ends ----
    const bg = isNeon ? '#101A56' : (this.themeId === 'candy' ? '#FFF2E6' : '#EAF7FF');
    const fg = isNeon ? '#5EF0FF' : (this.themeId === 'candy' ? '#D63A78' : '#1E4E9C');
    const gateK = [Math.min(M - 2, Math.max(1, 3)), Math.max(1, M - 4)];
    gateK.forEach((k, gi) => {
      const i = run[k];
      const grp = new THREE.Group();
      grp.position.copy(this.P[i]); grp.rotation.y = this.yaw[i];
      const postMat = new THREE.MeshStandardMaterial({ color: oc.pillar, roughness: 0.5, metalness: 0.1 });
      const px = W + 2.35;
      for (const sx of [-1, 1]) {
        addMesh(grp, new RoundedBoxGeometry(0.42, 4.9, 0.42, 2, 0.14), postMat, [sx * px, 2.45, 0], [0, 0, 0], 1, false);
        addMesh(grp, new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: oc.lamp, toneMapped: false }), [sx * px, 5.05, 0], [0, 0, 0], 1, false);
      }
      addMesh(grp, new RoundedBoxGeometry(px * 2 + 0.5, 0.4, 0.46, 2, 0.14), postMat, [0, 4.75, 0], [0, 0, 0], 1, false);
      const tex = makeSignTexture(z.en || 'BRIDGE', (z.name || '高架桥') + ' · 高架桥', bg, fg);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 2.0), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }));
      sign.position.set(0, 5.95, 0);
      if (gi === 0) sign.rotation.y = Math.PI;
      grp.add(sign);
      this.group.add(grp);
    });
  }

  // -------------------------------------------------------------------------
  //  MOUNTAIN TUNNEL (隧道)
  // -------------------------------------------------------------------------
  buildTunnel() {
    const z = this.zones.tunnel; if (!z) return;
    const N = this.N, W = this.width, B = W + 3.02;
    const th = this.theme, oc = th.ocean;
    const isNeon = this.themeId === 'neon', isCandy = this.themeId === 'candy';
    const halfW = B + 0.62, spring = 2.5, apex = 7.25, bot = -0.4;
    const dims = { halfW, spring, apex, bot };
    const iA = z.i0 - 2, iB = z.i1 + 2;
    const rings = iB - iA + 1;

    // ---- interior shell ----
    const prof = [[-halfW, bot], [-halfW, 0.9], [-halfW, spring]];
    const ARCH_N = 18;
    for (let k = 1; k < ARCH_N; k++) {
      const a = Math.PI * (1 - k / ARCH_N);
      prof.push([Math.cos(a) * halfW, spring + Math.sin(a) * (apex - spring)]);
    }
    prof.push([halfW, spring], [halfW, 0.9], [halfW, bot]);
    const PN = prof.length;
    const shellCol = new THREE.Color(oc.inner);
    const pos = [], col = [], idx = [];
    for (let r = 0; r < rings; r++) {
      const i = mod(iA + r, N), p = this.P[i], rv = this.R[i];
      for (let c = 0; c < PN; c++) {
        const lat = prof[c][0], dy = prof[c][1];
        pos.push(p.x + rv.x * lat, p.y + dy, p.z + rv.z * lat);
        const shade = 0.78 + 0.26 * clamp((dy - bot) / (apex - bot), 0, 1);
        col.push(shellCol.r * shade, shellCol.g * shade, shellCol.b * shade);
      }
    }
    for (let r = 0; r < rings - 1; r++) for (let c = 0; c < PN - 1; c++) {
      const a = r * PN + c, b = a + 1, d = (r + 1) * PN + c, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
    const shellGeo = new THREE.BufferGeometry();
    shellGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    shellGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    shellGeo.setIndex(idx); shellGeo.computeVertexNormals();
    const shell = new THREE.Mesh(shellGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.04, side: THREE.DoubleSide }));
    shell.castShadow = false; shell.receiveShadow = false;
    this.group.add(shell);

    // ---- painted side bands (glow on neon) ----
    const wallStrip = (side, y0, y1, colorHex, emissiveI) => {
      const p2 = [], id2 = [];
      for (let r = 0; r < rings; r++) {
        const i = mod(iA + r, N), p = this.P[i], rv = this.R[i], lat = side * (halfW - 0.07);
        p2.push(p.x + rv.x * lat, p.y + y0, p.z + rv.z * lat, p.x + rv.x * lat, p.y + y1, p.z + rv.z * lat);
      }
      for (let r = 0; r < rings - 1; r++) { const a = r * 2, b = a + 1, d = a + 2, e = a + 3; id2.push(a, b, d, b, e, d); }
      const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); g2.setIndex(id2); g2.computeVertexNormals();
      const m2 = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide });
      m2.emissive = new THREE.Color(colorHex); m2.emissiveIntensity = emissiveI;
      const mesh2 = new THREE.Mesh(g2, m2); mesh2.castShadow = false; this.group.add(mesh2);
    };
    wallStrip(-1, 0.95, 1.72, oc.portalTrim, isNeon ? 1.0 : 0.22);
    wallStrip(1, 0.95, 1.72, oc.portalTrim, isNeon ? 1.0 : 0.22);

    // ---- ceiling light strips ----
    const lightSlots = [];
    for (let r = 5; r < rings - 5; r += 4) lightSlots.push(mod(iA + r, N));
    const dummy = new THREE.Object3D();
    if (lightSlots.length) {
      const lightGeo = new THREE.BoxGeometry(1.3, 0.09, 2.5 * this.segLen);
      const lightMat = new THREE.MeshBasicMaterial({ color: oc.lamp, toneMapped: false });
      const lights = new THREE.InstancedMesh(lightGeo, lightMat, lightSlots.length);
      lightSlots.forEach((i, k) => {
        dummy.position.set(this.P[i].x, this.P[i].y + apex - 0.12, this.P[i].z);
        dummy.rotation.set(0, this.yaw[i], 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        lights.setMatrixAt(k, dummy.matrix);
      });
      lights.instanceMatrix.needsUpdate = true; lights.castShadow = false;
      this.group.add(lights);
    }

    // ---- small side wall marker lights ----
    const sideSlots = [];
    for (let r = 3; r < rings - 3; r += 3) sideSlots.push(mod(iA + r, N));
    if (sideSlots.length) {
      const sGeo = new THREE.BoxGeometry(0.1, 0.42, 0.85);
      const sMat = new THREE.MeshBasicMaterial({ color: oc.portalTrim, toneMapped: false });
      const sMesh = new THREE.InstancedMesh(sGeo, sMat, sideSlots.length * 2);
      let si = 0;
      for (const i of sideSlots) for (const side of [-1, 1]) {
        const lat = side * (halfW - 0.12);
        dummy.position.set(this.P[i].x + this.R[i].x * lat, this.P[i].y + 2.05, this.P[i].z + this.R[i].z * lat);
        dummy.rotation.set(0, this.yaw[i], 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        sMesh.setMatrixAt(si++, dummy.matrix);
      }
      sMesh.instanceMatrix.needsUpdate = true; sMesh.castShadow = false;
      this.group.add(sMesh);
    }

    // ---- portal facades ----
    this.group.add(this.makePortal(z.i0, dims, z));
    this.group.add(this.makePortal(z.i1, dims, z));

    // ---- mountain peaks sitting on the lifted ridge above the tunnel ----
    const seed = isCandy ? 4111 : isNeon ? 4222 : 4333;
    const rng = mulberry32(seed);
    const rocks = oc.rock.map(c => new THREE.Color(c));
    const peakGeo = new THREE.ConeGeometry(1, 1, 6, 2);
    for (let r = 7; r < rings - 7; r += 8) {
      const i = mod(iA + r, N);
      for (const side of [-1, 1]) {
        if (rng() < 0.12) continue;
        const lat = side * (W + 11.2 + rng() * 7.6);
        const h = 10.5 + rng() * 7.5, rad = 8.2 + rng() * 4.2;
        const base = this.terrainPoint(i, lat, -2.4);
        const ry = rng() * Math.PI;
        const mat = new THREE.MeshStandardMaterial({ color: rocks[Math.floor(rng() * rocks.length)], roughness: 0.84, flatShading: true });
        const m = new THREE.Mesh(peakGeo, mat);
        m.position.copy(base); m.position.y += h * 0.46; m.scale.set(rad, h, rad); m.rotation.y = ry;
        m.castShadow = false; m.receiveShadow = false; this.group.add(m);
        const capCol = isNeon ? new THREE.Color(oc.portalTrim) : new THREE.Color(0xFFFFFF);
        const capMat = new THREE.MeshStandardMaterial({ color: capCol, roughness: 0.7, flatShading: true, emissive: capCol.clone(), emissiveIntensity: isNeon ? 0.45 : 0.0 });
        const cap = new THREE.Mesh(peakGeo, capMat);
        cap.position.copy(base); cap.position.y += h * 0.46 + h * 0.21;
        cap.scale.set(rad * 0.5, h * 0.44, rad * 0.5); cap.rotation.y = ry;
        cap.castShadow = false; this.group.add(cap);
      }
    }
  }

  makePortal(i, dims, z) {
    const { halfW, spring, apex, bot } = dims;
    const N = this.N, th = this.theme, oc = th.ocean;
    const isNeon = this.themeId === 'neon', isCandy = this.themeId === 'candy';
    const im = mod(i, N);
    const grp = new THREE.Group();
    grp.position.copy(this.P[im]);
    grp.rotation.y = this.yaw[im];
    const ow = halfW + 3.0, top = apex + 4.6;
    const shape = new THREE.Shape();
    shape.moveTo(-ow, bot - 1.8);
    shape.lineTo(-ow, top - 4.0);
    shape.quadraticCurveTo(-ow, top, -ow + 4.2, top);
    shape.lineTo(ow - 4.2, top);
    shape.quadraticCurveTo(ow, top, ow, top - 4.0);
    shape.lineTo(ow, bot - 1.8);
    shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-halfW, bot - 0.5);
    hole.lineTo(-halfW, spring);
    hole.absellipse(0, spring, halfW, apex - spring, Math.PI, 0, true);
    hole.lineTo(halfW, bot - 0.5);
    hole.closePath();
    shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.75, bevelEnabled: true, bevelThickness: 0.22, bevelSize: 0.22, bevelSegments: 2, curveSegments: 28 });
    geo.translate(0, 0, -0.875);
    const wall = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: oc.portal, roughness: 0.62, metalness: 0.06 }));
    wall.castShadow = false; wall.receiveShadow = false;
    grp.add(wall);

    // glowing trim around the arch opening (both faces)
    const trimMat = new THREE.MeshStandardMaterial({
      color: oc.portalTrim, roughness: 0.4, metalness: 0.15,
      emissive: new THREE.Color(oc.portalTrim), emissiveIntensity: isNeon ? 0.95 : 0.25,
    });
    const pts = [];
    for (let k = 0; k <= 20; k++) {
      const a = Math.PI * (1 - k / 20);
      pts.push(new THREE.Vector3(Math.cos(a) * (halfW + 0.4), spring + Math.sin(a) * (apex - spring + 0.34), 0));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    for (const zOff of [-0.98, 0.98]) {
      const trim = new THREE.Mesh(new THREE.TubeGeometry(curve, 26, 0.3, 8, false), trimMat);
      trim.position.z = zOff; grp.add(trim);
      for (const sx of [-1, 1]) {
        addMesh(grp, new RoundedBoxGeometry(0.85, spring + 0.7, 0.62, 2, 0.2), trimMat, [sx * (halfW + 0.36), (spring - 0.6) / 2, zOff], [0, 0, 0], 1, false);
      }
    }
    // name sign facing approaching riders
    const bg = isNeon ? '#0F1550' : (isCandy ? '#FFF2F7' : '#EAF7FF');
    const fg = isNeon ? '#5EF0FF' : (isCandy ? '#D63A78' : '#1E4E9C');
    const tex = makeSignTexture(z.en || 'TUNNEL', (z.name || '山体隧道') + ' · 山体隧道', bg, fg);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 3.15), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }));
    sign.position.set(0, top - 2.15, -1.32); sign.rotation.y = Math.PI;
    grp.add(sign);
    // portal lanterns
    for (const sx of [-1, 1]) {
      addMesh(grp, new THREE.SphereGeometry(0.42, 12, 10), new THREE.MeshBasicMaterial({ color: oc.lamp, toneMapped: false }), [sx * (ow - 2.4), top - 0.55, -1.15], [0, 0, 0], 1, false);
    }
    // little flag / reflector posts at portal feet
    for (const sx of [-1, 1]) {
      addMesh(grp, new THREE.CylinderGeometry(0.14, 0.18, 1.7, 8), new THREE.MeshStandardMaterial({ color: oc.pillar, roughness: 0.5 }), [sx * (halfW + 1.5), 0.85, -1.25], [0, 0, 0], 1, false);
      addMesh(grp, new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshBasicMaterial({ color: oc.fascia, toneMapped: false }), [sx * (halfW + 1.5), 1.78, -1.25], [0, 0, 0], 1, false);
    }
    return grp;
  }

  buildStartArch() {
    const W = this.width, th = this.theme;
    const g = new THREE.Group();
    g.position.copy(this.P[0]); g.position.y += 0.02;
    g.rotation.y = this.yaw[0];
    this.group.add(g);
    this.arch = g;

    const dark = this.themeId === 'neon' ? 0x191542 : 0x1c1b45;
    const pillarCol = this.themeId === 'candy' ? 0xfff6e6 : this.themeId === 'neon' ? 0x251d5e : 0xe8f6ff;
    const accentMat = pmat(th.accent, { roughness: 0.3 });
    const accent2Mat = pmat(th.accent2, { roughness: 0.3 });
    const colMat = pmat(pillarCol, { roughness: 0.35 });

    const px = W + 2.85, H = 9.2;
    for (const sx of [-1, 1]) {
      // base plinth
      addMesh(g, new RoundedBoxGeometry(2.0, 1.0, 2.0, 4, 0.3), pmat(dark, { roughness: 0.45 }), [sx * px, 0.5, 0]);
      addMesh(g, new RoundedBoxGeometry(1.36, 7.2, 1.36, 4, 0.34), colMat, [sx * px, 4.45, 0]);
      // candy stripes / accent bands around pillar
      for (let k = 0; k < 3; k++) {
        addMesh(g, new RoundedBoxGeometry(1.46, 0.36, 1.46, 3, 0.14), k % 2 === 0 ? accentMat : accent2Mat, [sx * px, 2.2 + k * 2.1, 0]);
      }
      // top finial star / ball
      addMesh(g, new THREE.SphereGeometry(0.64, 18, 14), accent2Mat, [sx * px, 8.55, 0]);
      addMesh(g, new THREE.ConeGeometry(0.3, 1.1, 5), accentMat, [sx * px, 9.45, 0], [0, 0, 0]);
      // bunting / flags small
      addMesh(g, new THREE.CylinderGeometry(0.055, 0.055, 2.6, 8), pmat(0xffffff), [sx * px, 10.4, 0]);
      const flagTex = makeCheckerTexture(3, 2);
      const flag = addMesh(g, new THREE.PlaneGeometry(1.35, 0.85), new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.6 }), [sx * px + 0.7, 11.15, 0], [0, 0, 0], 1, false);
      // lights strip on pillars
      addMesh(g, new THREE.BoxGeometry(0.24, 4.8, 0.16), new THREE.MeshBasicMaterial({ color: th.accent, toneMapped: false }), [sx * px, 4.6, 0.7], [0, 0, 0], 1, false);
    }
    // top beam
    addMesh(g, new RoundedBoxGeometry(px * 2 + 2.4, 1.15, 1.35, 4, 0.3), pmat(dark, { roughness: 0.4 }), [0, 8.6, 0]);
    addMesh(g, new RoundedBoxGeometry(px * 2 + 2.9, 0.26, 1.52, 3, 0.1), accentMat, [0, 9.24, 0]);
    addMesh(g, new RoundedBoxGeometry(px * 2 + 2.9, 0.2, 1.52, 3, 0.08), accent2Mat, [0, 7.98, 0]);
    // banner (double-sided, hangs below beam)
    const bannerTex = makeBannerTexture(this.themeId);
    const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide, toneMapped: false });
    const banner = addMesh(g, new THREE.PlaneGeometry(px * 2 - 2.2, 2.35), bannerMat, [0, 6.9, 0], [0, Math.PI, 0], 1, false);
    // Hanging wires
    for (const sx of [-1, 1]) addMesh(g, new THREE.CylinderGeometry(0.035, 0.035, 0.9, 6), pmat(0xffffff), [sx * (px - 1.3), 7.95, 0], [0, 0, 0], 1, false);

    // Start lights (3 spheres on both front/back faces so visible from grid)
    this.archLights = [];
    const lightGeo = new THREE.SphereGeometry(0.34, 16, 12);
    for (const zside of [-1, 1]) {
      for (let k = -1; k <= 1; k++) {
        const m = new THREE.MeshBasicMaterial({ color: 0x3a355c, toneMapped: false });
        const l = addMesh(g, lightGeo, m, [k * 1.15, 8.62, zside * 0.7], [0, 0, 0], 1, false);
        l.userData = { mat: m };
        this.archLights.push(m);
        // housing ring
        addMesh(g, new THREE.TorusGeometry(0.4, 0.08, 8, 18), pmat(dark), [k * 1.15, 8.62, zside * 0.68], [0, 0, 0], 1, false);
      }
    }
    // side flags on beam
    for (const sx of [-1, 1]) {
      addMesh(g, new THREE.ConeGeometry(0.42, 0.95, 4), sx < 0 ? accentMat : accent2Mat, [sx * (px * 0.62), 9.7, 0], [0, Math.PI / 4, 0]);
    }
  }

  setStartLights(state) {
    if (!this.archLights) return;
    for (const m of this.archLights) {
      if (state === 'red') { m.color.setHex(0xFF3B5C); m.color.multiplyScalar(1.2); }
      else if (state === 'go') { m.color.setHex(0x3BFF8F); m.color.multiplyScalar(1.3); }
      else m.color.setHex(0x3a355c);
    }
  }

  buildBoostPads() {
    this.boostPads = [];
    const padGeo = new RoundedBoxGeometry(4.9, 0.12, 7.1, 2, 0.1);
    for (const def of this.boostPadDefs) {
      const idx = this.idxFromS(def.s);
      const i = Math.floor(idx) % this.N;
      const pad = buildBoostPad(this.themeId, 4.2, 6.4);
      const g = new THREE.Group();
      g.position.copy(this.samplePosS(def.s, def.lat, 0.085));
      g.rotation.y = this.yaw[i];
      g.add(pad);
      this.group.add(g);
      this.boostPads.push({ s: def.s, lat: def.lat, mesh: pad, group: g });
    }
  }

  samplePosS(s, lat = 0, up = 0, out = new THREE.Vector3()) {
    const idx = this.idxFromS(s);
    const i0 = Math.floor(idx) % this.N, i1 = (i0 + 1) % this.N, f = idx - Math.floor(idx);
    const x = lerp(this.P[i0].x, this.P[i1].x, f) + lerp(this.R[i0].x, this.R[i1].x, f) * lat;
    const z = lerp(this.P[i0].z, this.P[i1].z, f) + lerp(this.R[i0].z, this.R[i1].z, f) * lat;
    const y = lerp(this.P[i0].y, this.P[i1].y, f) + up;
    return out.set(x, y, z);
  }

  buildItemBoxes() {
    this.itemBoxes = [];
    const lats = [-4.7, 0, 4.7];
    for (let r = 0; r < this.itemRowS.length; r++) {
      const s = this.itemRowS[r];
      const idx = this.idxFromS(s);
      const i = Math.floor(idx) % this.N;
      for (let k = 0; k < 3; k++) {
        const lat = lats[k];
        const mesh = buildItemBox();
        const base = this.samplePosS(s, lat, 1.55);
        mesh.position.copy(base);
        mesh.rotation.y = this.yaw[i] + k * 0.4;
        this.group.add(mesh);
        this.itemBoxes.push({
          mesh, base: base.clone(), row: r, lat, s, offset: k * 0.5 + r,
          active: true, respawnAt: 0, pop: 0, scale: 1,
        });
      }
    }
  }

  buildJumpRamp() {
    const W = 3.15;
    const s0 = this.jumpS - 6.4, s1 = this.jumpS;
    const steps = 12;
    const pos = [], uv = [], idx = [];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const s = lerp(s0, s1, t);
      const idxF = this.idxFromS(s);
      const i = Math.floor(idxF) % this.N;
      const p = this.samplePosS(s, 0, 0);
      const y = p.y + 0.08 + Math.pow(t, 2.2) * 1.25;
      for (let c = 0; c <= 2; c++) {
        const lat = (c - 1) * W;
        const x = p.x + this.R[i].x * lat, z = p.z + this.R[i].z * lat;
        pos.push(x, y, z); uv.push(c / 2, t * 2.0);
      }
    }
    for (let k = 0; k < steps; k++) for (let c = 0; c < 2; c++) {
      const a = k * 3 + c, b = a + 1, d = (k + 1) * 3 + c, e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const tex = this.themeId === 'neon' ? 'neonRamp' : 'ramp';
    // reuse boost texture look, tinted
    const rampTex = new THREE.CanvasTexture((() => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 256;
      const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, 0, 256);
      if (this.themeId === 'candy') { g.addColorStop(0, '#FF8FB8'); g.addColorStop(1, '#FFE06E'); }
      else if (this.themeId === 'neon') { g.addColorStop(0, '#7B5CFF'); g.addColorStop(1, '#22D3EE'); }
      else { g.addColorStop(0, '#4FA8FF'); g.addColorStop(1, '#C7F3FF'); }
      x.fillStyle = g; x.fillRect(0, 0, 256, 256);
      x.strokeStyle = 'rgba(255,255,255,0.92)'; x.lineWidth = 26; x.lineJoin = 'round';
      for (let i = 0; i < 3; i++) {
        const y = 48 + i * 78;
        x.beginPath(); x.moveTo(40, y + 34); x.lineTo(128, y - 8); x.lineTo(216, y + 34); x.stroke();
      }
      x.fillStyle = '#FFF8EC'; x.fillRect(0, 0, 22, 256); x.fillRect(234, 0, 22, 256);
      return c;
    })());
    rampTex.colorSpace = THREE.SRGBColorSpace;
    rampTex.wrapT = THREE.RepeatWrapping;
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: rampTex, roughness: 0.4, metalness: 0.1, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: rampTex, emissiveIntensity: this.themeId === 'neon' ? 0.35 : 0.06 }));
    mesh.receiveShadow = true;
    this.group.add(mesh);

    // side rails + flags at ramp start
    for (const side of [-1, 1]) {
      const iEdge = Math.floor(this.idxFromS(this.jumpS - 2)) % this.N;
      const p = this.samplePosS(this.jumpS - 5.8, side * (W + 0.65), 0);
      const pole = new THREE.Group();
      pole.position.copy(p);
      this.group.add(pole);
      addMesh(pole, new THREE.CylinderGeometry(0.07, 0.08, 3.1, 8), pmat(0xffffff), [0, 1.5, 0]);
      addMesh(pole, new THREE.ConeGeometry(0.32, 0.9, 4), pmat(this.theme.accent2), [0, 2.75, 0], [0, Math.PI / 4, 0]);
      addMesh(pole, new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: this.theme.accent, toneMapped: false }), [0, 3.22, 0]);
    }
    this.jumpRamp = mesh;
    // sparkle chevrons at take-off lip
    this.jumpGlowMat = new THREE.MeshBasicMaterial({ color: this.theme.accent3, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const lip = this.makeFlatRibbon(-W, W, 0, 0, null, null, 1, true, this.theme.accent3);
    // position lip at jumpS
    const posAttr = lip.geometry.attributes.position;
    const baseLip = this.samplePosS(this.jumpS, 0, 1.38);
    const jIdx = Math.floor(this.idxFromS(this.jumpS)) % this.N;
    for (let k = 0; k <= this.N; k++) {
      const t = k / this.N;
      // collapse ribbon to a small lip plane around jump point
      const lat = lerp(-W, W, (k % 2 === 0) ? 0 : 1);
      const p = this.samplePosS(this.jumpS, lat, 1.43);
      posAttr.setXYZ(k, p.x, p.y, p.z);
    }
    lip.material.opacity = 0.5;
    this.group.add(lip);
  }

  // -------------------------------------------------------------------------
  update(dt, time) {
    // item boxes
    for (const b of this.itemBoxes) {
      b.mesh.position.y = b.base.y + Math.sin(time * 2.2 + b.offset) * 0.22;
      b.mesh.rotation.y += dt * 1.15;
      if (b.mesh.userData.cube) b.mesh.userData.cube.rotation.x += dt * 0.45;
      if (!b.active && time >= b.respawnAt) {
        b.active = true;
        b.pop = 1;
      }
      if (b.pop > 0) {
        b.pop = Math.max(0, b.pop - dt * 3.2);
        const s = b.active ? 1 + Math.sin(b.pop * Math.PI) * 0.35 : 0;
        b.mesh.scale.setScalar(s);
      } else {
        b.mesh.scale.setScalar(b.active ? 1 : 0);
      }
      b.mesh.visible = b.active || b.pop > 0;
      const halo = b.mesh.userData.halo;
      if (halo) halo.material.opacity = 0.42 + Math.sin(time * 3 + b.offset) * 0.14;
    }
    // boost pads
    for (const p of this.boostPads) {
      const u = p.mesh.userData;
      if (u.tex) u.tex.offset.y = (time * 1.6) % 1;
      if (u.strip) u.strip.material.opacity = 0.82 + Math.sin(time * 6) * 0.16;
    }
    // jump glow pulse
    if (this.jumpGlowMat) this.jumpGlowMat.opacity = 0.35 + 0.25 * Math.sin(time * 5.2);
  }

  setBoostsGlow(extra) {}
}

// ---------------------------------------------------------------------------
// Arena geometry for Balloon Battle
// ---------------------------------------------------------------------------
export class Arena {
  constructor(themeId) {
    this.themeId = themeId;
    this.theme = THEMES[themeId];
    this.radius = 43;
    this.wallH = 2.4;
    this.obstacles = [];
    this._rng = mulberry32(themeId === 'candy' ? 701 : themeId === 'neon' ? 702 : 703);
  }

  buildInto(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    const th = this.theme, R = this.radius;
    // main disc (multi-ring for color)
    const floorTex = makeArenaTexture(this.themeId);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 64), new THREE.MeshStandardMaterial({
      map: floorTex, roughness: this.themeId === 'neon' ? 0.34 : 0.62, metalness: this.themeId === 'neon' ? 0.3 : 0.03,
    }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    this.group.add(floor);

    // outer ring rim
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.2, 0.7, 10, 80), new THREE.MeshStandardMaterial({ color: th.accent, roughness: 0.35, emissive: th.accent, emissiveIntensity: this.themeId === 'neon' ? 0.55 : 0.08 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.15; this.group.add(rim);

    // outer wall (transparent energy / fairytale fence)
    const wallMat = new THREE.MeshPhysicalMaterial({
      color: th.accent, transparent: true, opacity: this.themeId === 'neon' ? 0.22 : 0.16,
      roughness: 0.1, metalness: 0.1, side: THREE.DoubleSide, emissive: th.accent, emissiveIntensity: 0.4, depthWrite: false,
    });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.4, R + 0.4, this.wallH, 64, 1, true), wallMat);
    wall.position.y = this.wallH / 2; this.group.add(wall);
    // neon rings on wall
    for (const y of [0.1, this.wallH]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 0.4, 0.13, 8, 80), new THREE.MeshBasicMaterial({ color: th.accent2, toneMapped: false }));
      ring.rotation.x = Math.PI / 2; ring.position.y = y; this.group.add(ring);
    }
    const posts = 16;
    for (let i = 0; i < posts; i++) {
      const a = i / posts * Math.PI * 2;
      const py = new THREE.Group();
      py.position.set(Math.cos(a) * (R + 0.4), 0, Math.sin(a) * (R + 0.4));
      addMesh(py, new RoundedBoxGeometry(1.3, 3.0, 1.3, 3, 0.25), pmat(this.themeId === 'neon' ? 0x1d1750 : 0xfff6e6), [0, 1.5, 0]);
      addMesh(py, new THREE.SphereGeometry(0.85, 16, 12), pmat(th.accent2), [0, 3.35, 0]);
      addMesh(py, new THREE.ConeGeometry(0.42, 1.3, 4), pmat(th.accent), [0, 4.4, 0], [0, Math.PI / 4, 0]);
      this.group.add(py);
    }

    // obstacles: 4 low round bumpers + 2 tall towers (positions away from center spawn)
    const obsDefs = [
      { x: 0, z: -17, r: 2.4, h: 1.5, kind: 'bumper' },
      { x: -17, z: 6, r: 2.4, h: 1.5, kind: 'bumper' },
      { x: 17, z: 8, r: 2.4, h: 1.5, kind: 'bumper' },
      { x: 12, z: -11, r: 2.0, h: 1.4, kind: 'bumper' },
      { x: -14, z: -15, r: 2.0, h: 1.4, kind: 'bumper' },
      { x: -21, z: -4, r: 1.5, h: 3.4, kind: 'tower' },
      { x: 21, z: -4, r: 1.5, h: 3.4, kind: 'tower' },
      { x: 4, z: 20, r: 1.7, h: 3.0, kind: 'tower' },
    ];
    for (const o of obsDefs) {
      this.obstacles.push(o);
      const g = new THREE.Group(); g.position.set(o.x, 0, o.z); this.group.add(g);
      if (o.kind === 'bumper') {
        addMesh(g, new THREE.CylinderGeometry(o.r, o.r * 1.06, o.h, 20), pmat(th.accent2, { roughness: 0.35 }), [0, o.h / 2, 0]);
        addMesh(g, new THREE.CylinderGeometry(o.r * 0.86, o.r * 0.86, 0.2, 20), pmat(0xfff8ec), [0, o.h + 0.08, 0]);
        const glowT = addMesh(g, new THREE.TorusGeometry(o.r * 0.74, 0.11, 8, 24), new THREE.MeshBasicMaterial({ color: th.accent, toneMapped: false }), [0, o.h + 0.22, 0], [Math.PI / 2, 0, 0], 1, false);
        // center emblem
        addMesh(g, new THREE.CylinderGeometry(o.r * 0.45, o.r * 0.45, 0.12, 6), pmat(th.accent), [0, o.h + 0.24, 0], [0, 0, 0], 1, false);
      } else {
        addMesh(g, new THREE.CylinderGeometry(o.r, o.r * 1.08, o.h + 1.2, 8), pmat(this.themeId === 'neon' ? 0x1c1650 : 0x2a285c, { roughness: 0.4 }), [0, 1.3, 0]);
        addMesh(g, new THREE.SphereGeometry(o.r * 1.25, 16, 12), pmat(th.accent), [0, 3.4, 0]);
        addMesh(g, new THREE.ConeGeometry(o.r * 0.9, 2.0, 6), pmat(th.accent2), [0, 4.8, 0]);
        addMesh(g, new THREE.TorusGeometry(o.r * 0.95, 0.12, 8, 24), new THREE.MeshBasicMaterial({ color: th.accent, toneMapped: false }), [0, 2.4, 0], [Math.PI / 2, 0, 0], 1, false);
      }
    }

    // pickup pedestals
    this.pickupPoints = [
      { x: 0, z: 0 }, { x: -26, z: -20 }, { x: 26, z: -19 }, { x: -27, z: 21 }, { x: 27, z: 20 }, { x: 0, z: -31 }, { x: 0, z: 31 },
    ];
    // grounded shadow skirt
    const under = new THREE.Mesh(new THREE.CylinderGeometry(R + 2.2, R - 2, 8, 48), new THREE.MeshStandardMaterial({ color: th.skirt, roughness: 0.85, flatShading: true }));
    under.position.y = -4.6; this.group.add(under);
    return this;
  }

  // distance/collision resolution helper: keeps pos inside arena & outside obstacles
  resolve(pos, vel, radius = 1.35, onBounce) {
    // outer wall
    const d = Math.hypot(pos.x, pos.z);
    const maxR = this.radius - 1.7;
    if (d > maxR) {
      const nx = pos.x / d, nz = pos.z / d;
      pos.x = nx * maxR; pos.z = nz * maxR;
      const vn = vel.x * nx + vel.z * nz;
      if (vn > 0) { vel.x -= nx * vn * 1.5; vel.z -= nz * vn * 1.5; }
      if (onBounce) onBounce('wall', nx, nz);
    }
    // obstacles
    for (const o of this.obstacles) {
      const dx = pos.x - o.x, dz = pos.z - o.z;
      const dd = Math.hypot(dx, dz);
      if (dd < o.r + radius && dd > 0.001) {
        const nx = dx / dd, nz = dz / dd;
        pos.x = o.x + nx * (o.r + radius);
        pos.z = o.z + nz * (o.r + radius);
        const vn = vel.x * nx + vel.z * nz;
        if (vn < 0) { vel.x -= nx * vn * 1.6; vel.z -= nz * vn * 1.6; }
        if (onBounce) onBounce('obstacle', nx, nz);
      }
    }
  }

  update(dt, time) {}
}

function makeArenaTexture(themeId) {
  const th = THEMES[themeId];
  return new THREE.CanvasTexture((() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(512, 512, 80, 512, 512, 512);
    if (themeId === 'candy') { g.addColorStop(0, '#FFF3D6'); g.addColorStop(0.38, '#FFC4DD'); g.addColorStop(0.72, '#A8ECDD'); g.addColorStop(1, '#FFE27A'); }
    else if (themeId === 'neon') { g.addColorStop(0, '#3B2387'); g.addColorStop(0.42, '#24195E'); g.addColorStop(0.78, '#17123F'); g.addColorStop(1, '#3A155F'); }
    else { g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.42, '#D7EEFF'); g.addColorStop(0.78, '#A9D8FF'); g.addColorStop(1, '#F5FBFF'); }
    x.fillStyle = g; x.fillRect(0, 0, 1024, 1024);
    // rings
    x.strokeStyle = themeId === 'neon' ? 'rgba(56,232,255,0.5)' : themeId === 'snow' ? 'rgba(90,160,255,0.45)' : 'rgba(255,255,255,0.72)';
    x.lineWidth = themeId === 'neon' ? 5 : 10;
    for (let r = 90; r < 500; r += 85) { x.beginPath(); x.arc(512, 512, r, 0, Math.PI * 2); x.stroke(); }
    // radial rays
    x.save(); x.translate(512, 512);
    for (let i = 0; i < 12; i++) {
      x.rotate(Math.PI / 6);
      x.fillStyle = themeId === 'neon' ? 'rgba(244,114,182,0.13)' : 'rgba(255,255,255,0.19)';
      x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 512, -0.12, 0.12); x.closePath(); x.fill();
    }
    x.restore();
    // checkered center ring
    for (let i = 0; i < 24; i++) {
      for (let j = 0; j < 2; j++) {
        const a0 = i / 24 * Math.PI * 2, r0 = 100 + j * 28;
        x.fillStyle = (i + j) % 2 === 0 ? '#FFF8EC' : '#1C1B45';
        x.beginPath(); x.arc(512, 512, r0 + 28, a0, a0 + Math.PI * 2 / 24); x.arc(512, 512, r0, a0 + Math.PI * 2 / 24, a0, true); x.closePath(); x.fill();
      }
    }
    x.fillStyle = themeId === 'neon' ? '#FDE047' : '#1C1B45';
    x.font = '900 64px "Arial Rounded MT Bold","Noto Sans CJK SC",sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = themeId === 'neon' ? '#38E8FF' : '#FFF8EC';
    x.fillText('BALLOON BATTLE', 512, 512);
    return c;
  })());
}