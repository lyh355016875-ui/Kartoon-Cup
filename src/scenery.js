import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { THEMES, clamp, lerp, mod, mulberry32, TAU } from './data.js';
import {
  pmat, emat, basic, addMesh, canvasTexture, glowTexture, dotTexture, makeSignTexture,
  makeWindowTexture, makeCheckerTexture,
} from './models.js';

const _o = new THREE.Object3D();
const _c = new THREE.Color();
const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

function mat4(pos, rot = [0, 0, 0], scale = 1) {
  _o.position.set(pos[0], pos[1], pos[2]);
  _o.rotation.set(rot[0], rot[1], rot[2]);
  if (Array.isArray(scale)) _o.scale.set(scale[0], scale[1], scale[2]); else _o.scale.setScalar(scale);
  _o.updateMatrix();
  return _o.matrix.clone();
}
function mulM(parent, local) { return parent.clone().multiply(local); }
function entry(m, c) { return { m, c: c != null ? new THREE.Color(c) : null }; }

function buildInstanced(parent, geo, mat, list, opts = {}) {
  if (!list.length) return null;
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  let hasColor = false;
  for (let i = 0; i < list.length; i++) {
    im.setMatrixAt(i, list[i].m);
    if (list[i].c) { hasColor = true; }
  }
  if (hasColor) {
    for (let i = 0; i < list.length; i++) im.setColorAt(i, list[i].c || _c.set(0xffffff));
    im.instanceColor.needsUpdate = true;
  }
  im.instanceMatrix.needsUpdate = true;
  im.castShadow = !!opts.cast;
  im.receiveShadow = !!opts.receive;
  im.frustumCulled = false;
  parent.add(im);
  return im;
}

// ===========================================================================
//  SKY
// ===========================================================================
function buildSky(scene, theme, radius = 900) {
  const s = theme.sky;
  const uniforms = {
    uTop: { value: new THREE.Color(s.top) },
    uMid: { value: new THREE.Color(s.mid) },
    uBot: { value: new THREE.Color(s.bottom) },
    uSunColor: { value: new THREE.Color(s.sunColor) },
    uSunColor2: { value: new THREE.Color(theme.id === 'neon' ? '#FF5C93' : s.sunColor) },
    uSunDir: { value: new THREE.Vector3(...s.sunDir).normalize() },
    uSunCos: { value: Math.cos(s.sunSize * 6.2) },
    uStars: { value: s.stars },
    uStripes: { value: theme.id === 'neon' ? 1.0 : 0.0 },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTop, uMid, uBot, uSunColor, uSunColor2, uSunDir;
      uniform float uSunCos, uStars, uStripes, uTime;
      float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uMid, uTop, smoothstep(0.02, 0.72, h));
        col = mix(col, uBot, smoothstep(0.06, -0.32, h));
        // horizon glow
        float horizon = exp(-abs(h) * 14.0);
        col += uSunColor * horizon * 0.10;
        // sun / moon
        vec3 sd = normalize(uSunDir);
        float s = max(dot(d, sd), 0.0);
        float disc = smoothstep(uSunCos, uSunCos + 0.004, s);
        float halo = pow(s, 26.0) * 0.42 + pow(s, 130.0) * 0.65;
        col += uSunColor * halo;
        vec3 sunCol = mix(uSunColor2, uSunColor, smoothstep(-0.02, 0.16, d.y - sd.y));
        float stripeMask = 1.0;
        if (uStripes > 0.5) {
          float band = fract((d.y + 0.14) * 21.0);
          float w = smoothstep(0.0, 0.22, smoothstep(0.16, 0.0, d.y + 0.03)) ;
          stripeMask = mix(1.0, step(0.30, band), 1.0 - smoothstep(0.06, 0.30, d.y - sd.y));
        }
        col = mix(col, sunCol * 1.15, disc * stripeMask);
        // stars
        if (uStars > 0.001 && d.y > 0.01) {
          vec2 uv = vec2(atan(d.z, d.x) * 1.3, asin(clamp(d.y, -1.0, 1.0)) * 1.9);
          vec2 g = uv * 72.0; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
          float rnd = hash21(id);
          float star = step(0.982 - uStars * 0.022, rnd) * smoothstep(0.16, 0.0, length(f - (vec2(hash21(id + 3.1), hash21(id + 7.7)) - 0.5) * 0.5));
          float tw = 0.6 + 0.4 * sin(uTime * (1.0 + rnd * 3.0) + rnd * 40.0);
          col += vec3(0.9, 0.95, 1.0) * star * tw * uStars * smoothstep(0.01, 0.25, d.y) * (1.0 - disc);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 40, 24), mat);
  mesh.renderOrder = -20;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return { mesh, uniforms };
}

// ===========================================================================
//  WORLD DRESSING
// ===========================================================================
export class WorldDressing {
  constructor(scene, themeId, track, opts = {}) {
    this.scene = scene;
    this.themeId = themeId;
    this.theme = THEMES[themeId];
    this.track = track;
    this.isArena = !!opts.arena;
    this.sizeMul = this.isArena ? 1 : Math.max(1, Math.round(track.sizeMul || 1));
    this.fogMul = 1 + (this.sizeMul - 1) * 0.55;
    this.quality = opts.quality || 'auto';
    this.group = new THREE.Group();
    this.group.name = 'world-dressing';
    scene.add(this.group);
    this.animated = [];
    this.rng = mulberry32(themeId === 'candy' ? 4242 : themeId === 'neon' ? 2424 : 8484);
    this.focus = new THREE.Vector3();

    if (this.scene.fog) { this.scene.fog.near *= this.fogMul; this.scene.fog.far *= this.fogMul; }
    this.buildLights();
    this.buildBase();
    this.buildOcean();
    this.buildOceanDeco();
    this.buildClouds();
    this.buildSitesAndProps();
    this.buildParticles();
    if (!this.isArena) {
      this.buildGrandstands();
      if (themeId === 'candy') this.buildCandyLandmarks();
      if (themeId === 'neon') this.buildNeonLandmarks();
      if (themeId === 'snow') this.buildSnowLandmarks();
    } else {
      if (themeId === 'candy') this.buildCandyLandmarks(true);
      if (themeId === 'neon') this.buildNeonLandmarks(true);
      if (themeId === 'snow') this.buildSnowLandmarks(true);
    }
  }

  // -------------------------------------------------------------------------
  buildLights() {
    const th = this.theme;
    const hemi = new THREE.HemisphereLight(th.hemi.sky, th.hemi.ground, th.hemi.intensity);
    this.scene.add(hemi);
    this.hemi = hemi;
    const dir = new THREE.DirectionalLight(th.dir.color, th.dir.intensity);
    dir.position.set(...th.dir.pos);
    dir.castShadow = true;
    const size = this.quality === 'low' ? 1024 : 2048;
    dir.shadow.mapSize.set(size, size);
    const d = 58;
    dir.shadow.camera.left = -d; dir.shadow.camera.right = d;
    dir.shadow.camera.top = d; dir.shadow.camera.bottom = -d;
    dir.shadow.camera.near = 20; dir.shadow.camera.far = 320;
    dir.shadow.bias = -0.0008;
    dir.shadow.normalBias = 0.04;
    this.scene.add(dir);
    this.scene.add(dir.target);
    this.dir = dir;

    // follow-directional offset so the shadow camera tracks the player
    this.dirOffset = new THREE.Vector3(...th.dir.pos).normalize().multiplyScalar(120);

    if (this.themeId === 'neon') {
      const p1 = new THREE.PointLight(0x22D3EE, 90, 70, 2); p1.position.set(-20, 10, 20); this.scene.add(p1);
      const p2 = new THREE.PointLight(0xF472B6, 80, 70, 2); p2.position.set(24, 9, -16); this.scene.add(p2);
      this.neonLights = [p1, p2];
    }
    // ambient fill for readable shadows
    const amb = new THREE.AmbientLight(th.id === 'neon' ? 0x7a68ff : 0xffffff, th.id === 'neon' ? 0.28 : 0.22);
    this.scene.add(amb);
    this.amb = amb;
  }

  // -------------------------------------------------------------------------
  //  OCEAN — themed animated sea surrounding the island circuit
  // -------------------------------------------------------------------------
  buildOcean() {
    const th = this.theme, oc = th.ocean; if (!oc) return;
    const isNeon = this.themeId === 'neon', isCandy = this.themeId === 'candy';
    const tex = canvasTexture(512, 512, (ctx, w, h) => {
      const rng = mulberry32(isCandy ? 71 : isNeon ? 72 : 73);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
      // stylised wave strokes (tinted by material color)
      for (let i = 0; i < 30; i++) {
        ctx.strokeStyle = isNeon ? (i % 3 === 0 ? 'rgba(120,72,180,0.55)' : i % 3 === 1 ? 'rgba(40,120,170,0.6)' : 'rgba(90,70,160,0.5)') : 'rgba(120,190,220,0.55)';
        ctx.lineWidth = 2 + rng() * 5;
        const y0 = rng() * h;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 16) {
          const y = y0 + Math.sin(x * 0.045 + i * 1.3) * 9 + Math.sin(x * 0.02 + i) * 5;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      for (let i = 0; i < 150; i++) {
        ctx.fillStyle = isNeon ? (i % 2 ? 'rgba(70,180,220,0.9)' : 'rgba(190,90,170,0.85)') : 'rgba(255,255,255,0.9)';
        const r = 1 + rng() * 2.8;
        ctx.beginPath(); ctx.arc(rng() * w, rng() * h, r, 0, Math.PI * 2); ctx.fill();
      }
    }, { repeat: true, wrapS: true, wrapT: true, aniso: 4 });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(26 * this.sizeMul, 26 * this.sizeMul);
    const mat = new THREE.MeshStandardMaterial({
      map: tex, color: new THREE.Color(oc.color), roughness: 0.24, metalness: 0.26,
      emissive: new THREE.Color(oc.deep), emissiveIntensity: isNeon ? 0.55 : 0.16,
    });
    const OCEAN_SIZE = 2600 * this.sizeMul;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(OCEAN_SIZE, OCEAN_SIZE), mat);
    mesh.rotation.x = -Math.PI / 2; mesh.position.y = oc.y; mesh.renderOrder = -2;
    mesh.frustumCulled = false; mesh.receiveShadow = false;
    this.scene.add(mesh);
    this.oceanMesh = mesh; this.oceanMat = mat; this.oceanTex = tex;

    // additive glints floating on the surface
    const gtex = canvasTexture(256, 256, (ctx, w, h) => {
      const rng = mulberry32(991);
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < 64; i++) {
        const x = rng() * w, y = rng() * h, r = 1.4 + rng() * 2.6;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, Math.PI * 2); ctx.fill();
      }
    }, { repeat: true, wrapS: true, wrapT: true });
    gtex.repeat.set(32 * this.sizeMul, 32 * this.sizeMul);
    const gmat = new THREE.MeshBasicMaterial({ map: gtex, transparent: true, opacity: isNeon ? 0.5 : 0.4, blending: THREE.AdditiveBlending, depthWrite: false, color: isNeon ? 0x86E9FF : 0xFFFFFF });
    const glint = new THREE.Mesh(new THREE.PlaneGeometry(OCEAN_SIZE, OCEAN_SIZE), gmat);
    glint.rotation.x = -Math.PI / 2; glint.position.y = oc.y + 0.06; glint.renderOrder = -1;
    glint.frustumCulled = false;
    this.scene.add(glint);
    this.oceanGlint = glint; this.oceanGlintTex = gtex; this.oceanGlintMat = gmat;
  }

  // Floating sailboats / neon cruisers / icebergs out on the water
  buildOceanDeco() {
    const th = this.theme, oc = th.ocean; if (!oc || this.isArena) return;
    const rng = mulberry32(this.themeId === 'candy' ? 8101 : this.themeId === 'neon' ? 8102 : 8103);
    const g = this.group, y = oc.y;
    const sm = this.sizeMul;
    const bobbers = [];
    const addBobber = (grp, amp, speed, phase) => bobbers.push({ grp, by: grp.position.y, amp, speed, phase });
    if (this.themeId === 'candy') {
      const sailCols = [[0xFF7EB3, 0xFFF8EC], [0xFFD23F, 0xFF8A3D], [0x35D6C4, 0xFFF8EC], [0xA78BFA, 0xFFD6E6], [0xFF8A3D, 0xFFF8EC]];
      const sailShape = new THREE.Shape();
      sailShape.moveTo(0, 0); sailShape.lineTo(0, 5.4); sailShape.quadraticCurveTo(3.0, 2.4, 4.3, 0); sailShape.closePath();
      const sailGeo = new THREE.ShapeGeometry(sailShape);
      const nB = Math.round(9 * sm);
      for (let k = 0; k < nB; k++) {
        const a = (k / nB) * TAU + 0.2 + rng() * 0.4;
        const dist = (252 + rng() * 190) * sm;
        const grp = new THREE.Group();
        grp.position.set(Math.cos(a) * dist, y, Math.sin(a) * dist);
        grp.rotation.y = rng() * TAU; grp.scale.setScalar(1.5 + rng() * 1.0);
        const cols = sailCols[k % sailCols.length];
        addMesh(grp, new RoundedBoxGeometry(2.6, 1.1, 6.2, 3, 0.5), pmat(cols[1], { roughness: 0.42 }), [0, 0.28, 0], [0, 0, 0], 1, false);
        addMesh(grp, new RoundedBoxGeometry(2.7, 0.4, 6.35, 2, 0.18), pmat(cols[0], { roughness: 0.35 }), [0, 0.8, 0], [0, 0, 0], 1, false);
        addMesh(grp, new THREE.CylinderGeometry(0.12, 0.16, 7.4, 8), pmat(0x8B5E3C, { roughness: 0.6 }), [0, 4.4, 0.4], [0, 0, 0], 1, false);
        const sail = new THREE.Mesh(sailGeo, new THREE.MeshStandardMaterial({ color: cols[0], roughness: 0.55, side: THREE.DoubleSide }));
        sail.position.set(0.05, 1.75, 0.75); sail.rotation.y = Math.PI / 2; grp.add(sail);
        const sail2 = new THREE.Mesh(sailGeo, new THREE.MeshStandardMaterial({ color: 0xFFF8EC, roughness: 0.55, side: THREE.DoubleSide }));
        sail2.scale.setScalar(0.6); sail2.position.set(-0.05, 1.75, 0.15); sail2.rotation.y = -Math.PI / 2; grp.add(sail2);
        addMesh(grp, new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ color: 0xFF5C93 }), [0, 8.15, 0.4], [0, 0, 0], 1, false);
        g.add(grp); addBobber(grp, 0.45, 0.8 + rng() * 0.5, k * 1.7);
      }
      // giant swirl lollipop buoys
      const nL = Math.round(7 * sm);
      for (let k = 0; k < nL; k++) {
        const a = (k / nL) * TAU + 0.55 + rng() * 0.4, dist = (240 + rng() * 165) * sm;
        const grp = new THREE.Group(); grp.position.set(Math.cos(a) * dist, y, Math.sin(a) * dist); grp.scale.setScalar(1.5 + rng() * 0.9);
        addMesh(grp, new THREE.CylinderGeometry(0.32, 0.4, 6.4, 8), pmat(0xFFF8EC, { roughness: 0.4 }), [0, 1.5, 0], [0, 0, 0], 1, false);
        const lc = [0xFF5C93, 0xFFD23F, 0x35D6C4, 0xA78BFA][k % 4];
        addMesh(grp, new THREE.CylinderGeometry(2.1, 2.1, 0.8, 22), pmat(lc, { roughness: 0.3 }), [0, 4.9, 0], [Math.PI / 2, 0, k], 1, false);
        addMesh(grp, new THREE.CylinderGeometry(1.32, 1.32, 0.86, 20), pmat(0xFFF8EC, { roughness: 0.3 }), [0, 4.9, 0], [Math.PI / 2, 0, k], 1, false);
        addMesh(grp, new THREE.CylinderGeometry(0.62, 0.62, 0.92, 16), pmat(lc, { roughness: 0.3 }), [0, 4.9, 0], [Math.PI / 2, 0, k], 1, false);
        g.add(grp); addBobber(grp, 0.32, 0.7 + rng() * 0.4, k * 2.3);
      }
    } else if (this.themeId === 'neon') {
      const glowCols = [0x22D3EE, 0xF472B6, 0xFDE047, 0x8B5CF6];
      const nC = Math.round(8 * sm);
      for (let k = 0; k < nC; k++) {
        const a = (k / nC) * TAU + 0.15 + rng() * 0.4, dist = (250 + rng() * 190) * sm;
        const grp = new THREE.Group(); grp.position.set(Math.cos(a) * dist, y, Math.sin(a) * dist); grp.rotation.y = rng() * TAU; grp.scale.setScalar(1.6 + rng() * 0.9);
        const c1 = glowCols[k % 4], c2 = glowCols[(k + 1) % 4];
        addMesh(grp, new RoundedBoxGeometry(2.8, 1.0, 7.2, 3, 0.45), pmat(0x171440, { roughness: 0.35, metalness: 0.3 }), [0, 0.35, 0], [0, 0, 0], 1, false);
        addMesh(grp, new THREE.BoxGeometry(2.9, 0.16, 7.0), new THREE.MeshBasicMaterial({ color: c1, toneMapped: false }), [0, 0.9, 0], [0, 0, 0], 1, false);
        addMesh(grp, new RoundedBoxGeometry(2.1, 0.9, 2.6, 3, 0.3), pmat(0x0f0c2e, { roughness: 0.3 }), [0, 1.55, -1.2], [0, 0, 0], 1, false);
        addMesh(grp, new THREE.BoxGeometry(2.2, 0.5, 2.7), new THREE.MeshBasicMaterial({ color: c2, toneMapped: false, transparent: true, opacity: 0.85 }), [0, 1.62, -1.2], [0, 0, 0], 1, false);
        addMesh(grp, new THREE.CylinderGeometry(0.08, 0.1, 4.8, 6), pmat(0x2a2560, { metalness: 0.4 }), [0, 3.6, 1.0], [0, 0, 0], 1, false);
        addMesh(grp, new THREE.SphereGeometry(0.34, 10, 8), new THREE.MeshBasicMaterial({ color: c1, toneMapped: false }), [0, 6.1, 1.0], [0, 0, 0], 1, false);
        g.add(grp); addBobber(grp, 0.4, 0.75 + rng() * 0.5, k * 1.9);
      }
      const nR = Math.round(6 * sm);
      for (let k = 0; k < nR; k++) {
        const a = (k / nR) * TAU + 0.7 + rng() * 0.3, dist = (236 + rng() * 130) * sm;
        const grp = new THREE.Group(); grp.position.set(Math.cos(a) * dist, y + 0.2, Math.sin(a) * dist); grp.scale.setScalar(1.6 + rng() * 0.8);
        const c = glowCols[(k + 2) % 4];
        addMesh(grp, new THREE.TorusGeometry(2.3, 0.34, 10, 26), new THREE.MeshBasicMaterial({ color: c, toneMapped: false }), [0, 0.2, 0], [Math.PI / 2, 0, 0], 1, false);
        addMesh(grp, new THREE.TorusGeometry(1.1, 0.2, 8, 22), new THREE.MeshBasicMaterial({ color: 0xFDE047, toneMapped: false }), [0, 0.35, 0], [Math.PI / 2, 0, 0], 1, false);
        g.add(grp); addBobber(grp, 0.28, 0.9 + rng() * 0.5, k * 2.4);
      }
    } else {
      const nI = Math.round(12 * sm);
      for (let k = 0; k < nI; k++) {
        const a = (k / nI) * TAU + 0.1 + rng() * 0.4, dist = (250 + rng() * 200) * sm;
        const grp = new THREE.Group(); grp.position.set(Math.cos(a) * dist, y - 0.3, Math.sin(a) * dist); grp.rotation.y = rng() * TAU;
        const sc = 1.8 + rng() * 2.2, h = 5 + rng() * 6.5;
        addMesh(grp, new THREE.ConeGeometry(2.6, h, 5, 2), pmat(0xEAF7FF, { roughness: 0.55, flatShading: true }), [0, h * 0.42, 0], [0, 0, 0], sc, false);
        addMesh(grp, new THREE.ConeGeometry(1.7, h * 0.55, 5, 1), pmat(0x9FD8FF, { roughness: 0.4, flatShading: true, emissive: 0x3E8FD0, emissiveIntensity: 0.2 }), [sc * 1.4, h * 0.22, sc * 0.5], [0.12, 0.8, 0.1], sc, false);
        addMesh(grp, new THREE.ConeGeometry(1.3, h * 0.4, 5, 1), pmat(0xFFFFFF, { roughness: 0.5, flatShading: true }), [-sc * 1.1, h * 0.18, -sc * 0.4], [0, 0.3, -0.1], sc, false);
        addMesh(grp, new THREE.CylinderGeometry(sc * 1.9, sc * 2.1, 0.5, 9), pmat(0xCFEAFF, { roughness: 0.5 }), [0, -0.15, 0], [0, 0, 0], 1, false);
        g.add(grp); addBobber(grp, 0.22, 0.45 + rng() * 0.3, k * 1.3);
      }
      const nF = Math.round(10 * sm);
      for (let k = 0; k < nF; k++) {
        const a = rng() * TAU, dist = (236 + rng() * 160) * sm;
        const floe = addMesh(g, new THREE.CylinderGeometry(2.4 + rng() * 3, 2.8 + rng() * 3, 0.45, 7), pmat(0xEAF8FF, { roughness: 0.45, flatShading: true }), [Math.cos(a) * dist, y + 0.1, Math.sin(a) * dist], [0, rng() * 3, 0], 1, false);
        addBobber(floe, 0.12, 0.5 + rng() * 0.3, k * 1.1);
      }
    }
    this.animated.push((dt, time) => {
      for (const b of bobbers) {
        b.grp.position.y = b.by + Math.sin(time * b.speed + b.phase) * b.amp;
        b.grp.rotation.z = Math.sin(time * b.speed * 0.8 + b.phase) * 0.045;
        b.grp.rotation.x = Math.cos(time * b.speed * 0.6 + b.phase) * 0.03;
      }
    });
  }


  buildBase() {
    const th = this.theme;
    let tex, mat, y = -9.05;
    if (this.themeId === 'neon') {
      tex = canvasTexture(512, 512, (ctx, w, h) => {
        ctx.fillStyle = '#0A0727'; ctx.fillRect(0, 0, w, h);
        // grid
        ctx.strokeStyle = 'rgba(64, 214, 255, 0.42)'; ctx.lineWidth = 4;
        for (let i = 0; i <= 8; i++) {
          const p = i * 64;
          ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(244, 114, 182, 0.26)'; ctx.lineWidth = 12;
        ctx.strokeRect(6, 6, w - 12, h - 12);
      }, { repeat: true, wrapS: true, wrapT: true, aniso: 4 });
      tex.repeat.set(26, 26);
      mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: true });
      y = -9.1;
      this.waterTex = tex;
    } else {
      const pal = this.themeId === 'candy'
        ? ['#7CE0BE', '#96E8C4', '#8BE8D4', '#FFE29A', '#FFC3DC']
        : ['#EAF6FF', '#D7EEFF', '#F8FCFF', '#C6E4FF', '#FFFFFF'];
      tex = canvasTexture(512, 512, (ctx, w, h) => {
        const rng = mulberry32(this.themeId === 'candy' ? 55 : 66);
        ctx.fillStyle = pal[0]; ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 26; i++) {
          ctx.fillStyle = pal[1 + Math.floor(rng() * (pal.length - 1))];
          ctx.globalAlpha = 0.55 + rng() * 0.35;
          ctx.beginPath();
          ctx.ellipse(rng() * w, rng() * h, 40 + rng() * 90, 30 + rng() * 70, rng() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        // small decorative dots
        for (let i = 0; i < 40; i++) {
          ctx.fillStyle = this.themeId === 'candy' ? '#FFF8EC' : '#FFFFFF';
          ctx.globalAlpha = 0.5;
          const r = 2 + rng() * 5;
          ctx.beginPath(); ctx.arc(rng() * w, rng() * h, r, 0, Math.PI * 2); ctx.fill();
        }
      }, { repeat: true, wrapS: true, wrapT: true, aniso: 4 });
      tex.repeat.set(10, 10);
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.94, metalness: 0 });
      if (this.themeId === 'snow') y = -8.4;
    }
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1700, 1700), mat);
    plane.rotation.x = -Math.PI / 2; plane.position.y = y;
    plane.receiveShadow = false;
    this.scene.add(plane);
    this.basePlane = plane;

    if (this.isArena) {
      // decorative ring platform outside the arena
      const ringTex = canvasTexture(512, 512, (ctx, w, h) => {
        const c1 = this.themeId === 'candy' ? '#8BE7C5' : this.themeId === 'neon' ? '#1C1650' : '#DDEFFF';
        const c2 = this.themeId === 'candy' ? '#FFD6E6' : this.themeId === 'neon' ? '#2A1F72' : '#BFE1FF';
        ctx.fillStyle = c1; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = c2;
        for (let i = 0; i < 24; i++) {
          const a0 = i / 24 * Math.PI * 2, a1 = a0 + Math.PI / 24;
          ctx.beginPath(); ctx.moveTo(256, 256);
          ctx.arc(256, 256, 400, a0, a1); ctx.closePath(); ctx.fill();
        }
      });
      const platform = new THREE.Mesh(
        new THREE.CylinderGeometry(78, 70, 6, 48),
        new THREE.MeshStandardMaterial({ map: ringTex, roughness: 0.8 }),
      );
      platform.position.y = -4.25; platform.receiveShadow = true;
      this.scene.add(platform);
      this.arenaPlatform = platform;
    }
  }

  buildClouds() {
    const rng = this.rng;
    const geo = new THREE.SphereGeometry(1, 12, 9);
    const isNeon = this.themeId === 'neon';
    const mat = new THREE.MeshStandardMaterial({
      color: isNeon ? 0x4B2B96 : 0xffffff, roughness: 1.0, metalness: 0,
      emissive: isNeon ? 0x8A3BC6 : 0xfff2df, emissiveIntensity: isNeon ? 0.3 : 0.12,
      flatShading: false, fog: true,
    });
    const list = [];
    const clusters = 14 + (this.sizeMul - 1) * 5;
    for (let c = 0; c < clusters; c++) {
      const ang = rng() * TAU, rad = (130 + rng() * 440) * this.sizeMul;
      const cx = Math.cos(ang) * rad, cz = Math.sin(ang) * rad;
      const cy = 46 + rng() * 52 + (this.themeId === 'neon' ? -12 : 0);
      const sc = 8 + rng() * 8;
      const blobs = 5;
      for (let b = 0; b < blobs; b++) {
        const bx = cx + (b - 2) * sc * 1.25 + (rng() - 0.5) * 4;
        const by = cy + Math.sin(b * 1.7) * sc * 0.24 + rng() * 2;
        const bz = cz + (rng() - 0.5) * sc * 1.2;
        const s = sc * (0.62 + rng() * 0.55) * (b === 2 ? 1.15 : 0.9);
        list.push(entry(mat4([bx, by, bz], [0, rng() * 3, 0], [s * 1.2, s * 0.62, s * 0.95]), null));
      }
    }
    this.cloudMat = mat;
    this.clouds = buildInstanced(this.group, geo, mat, list);
    this.animated.push((dt) => { if (this.clouds) this.clouds.rotation.y += dt * 0.0035; });
  }

  // -------------------------------------------------------------------------
  //  Sites
  // -------------------------------------------------------------------------
  getSites(countPerSide = 52) {
    const t = this.track, rng = this.rng, sites = [];
    if (!this.isArena) {
      for (const side of [-1, 1]) {
        for (let n = 0; n < countPerSide; n++) {
          let i = Math.floor((n + 0.25 + rng() * 0.5) / countPerSide * t.N) % t.N;
          const s = i * t.segLen;
          if (Math.abs(t.sDelta(s, 0)) < 27) continue;
          // don't crowd the jump ramp area
          if (Math.abs(t.sDelta(s, t.jumpS)) < 10) continue;
          // keep the bay under the viaduct and the tunnel mouth clear
          if (t.bridgeOpen && t.bridgeOpen[i] > 0.004) continue;
          const lat = side * (t.width + 5.0 + rng() * 19.5);
          if (t.tunnelLift && t.tunnelLift[i] > 0.02 && Math.abs(lat) < t.width + 9.5) continue;
          const base = t.terrainPoint(i, lat, -0.18);
          sites.push({ base, yaw: rng() * TAU, rng, side, i, lat, s });
        }
      }
    } else {
      for (let n = 0; n < 66; n++) {
        const a = (n + rng() * 0.6) / 66 * TAU;
        const rad = 49 + rng() * 21;
        const base = new THREE.Vector3(Math.cos(a) * rad, -1.25, Math.sin(a) * rad);
        sites.push({ base, yaw: rng() * TAU, rng, side: 1, flat: true });
      }
    }
    return sites;
  }

  buildSitesAndProps() {
    const sites = this.getSites(this.isArena ? 0 : Math.round(52 * this.sizeMul));
    const R = this.rng;
    if (this.themeId === 'candy') this.buildCandyProps(sites);
    else if (this.themeId === 'neon') this.buildNeonProps(sites);
    else this.buildSnowProps(sites);
  }

  // -------------------------------------------------------------------------
  //  CANDY PROPS
  // -------------------------------------------------------------------------
  buildCandyProps(sites) {
    const rng = this.rng;
    const candyCols = [0xFF7EB3, 0xFFD23F, 0x35D6C4, 0xA78BFA, 0xFF9A5A, 0x6FD6FF];
    const cream = 0xFFF8EC;
    const lollis = [], sticks = [], rings = [], gumCone = [], gumTop = [], gumTrunk = [];
    const donuts = [], sprinkles = [], cupcakesWrap = [], cupcakesTop = [], cupcakesCherry = [];
    const balloonBalls = [], balloonStrings = [];

    for (const site of sites) {
      const r = rng();
      const parent = mat4([site.base.x, site.base.y, site.base.z], [0, site.yaw, 0], 1);
      if (r < 0.33) {
        // lollipop
        const h = 3.2 + rng() * 3.2;
        const col = candyCols[Math.floor(rng() * candyCols.length)];
        const yawFace = rng() * TAU;
        sticks.push(entry(mulM(parent, mat4([0, h / 2, 0], [0, 0, 0], [1, h, 1])), null));
        const top = [0, h + 1.05, 0];
        lollis.push(entry(mulM(parent, mat4(top, [0, yawFace, 0], [1.25, 1.25, 0.42])), col));
        rings.push(entry(mulM(parent, mat4(top, [0, yawFace, 0], [1.25, 1.25, 1.0])), cream));
        // little second lollipop sometimes
      } else if (r < 0.62) {
        // gumdrop ice-cream tree
        const sc = 0.8 + rng() * 0.85;
        const col = candyCols[Math.floor(rng() * candyCols.length)];
        gumTrunk.push(entry(mulM(parent, mat4([0, 0.55 * sc, 0], [0, 0, 0], [0.9 * sc, 1.1 * sc, 0.9 * sc])), 0xb67a55));
        gumCone.push(entry(mulM(parent, mat4([0, (1.1 + 1.55) * sc, 0], [0, rng() * TAU, 0], [1.45 * sc, 3.1 * sc, 1.45 * sc])), col));
        gumTop.push(entry(mulM(parent, mat4([0, (1.1 + 3.12) * sc, 0], [0, 0, 0], [0.42 * sc, 0.42 * sc, 0.42 * sc])), cream));
      } else if (r < 0.82) {
        // donut
        const sc = 0.8 + rng() * 0.9;
        const col = candyCols[Math.floor(rng() * candyCols.length)];
        const upright = rng() < 0.45;
        const rot = upright ? [0, rng() * TAU, 0] : [Math.PI / 2, 0, rng() * TAU];
        const cy = upright ? 2.0 * sc : 0.85 * sc;
        const donutRot = upright ? [0.15, rng() * TAU, 0] : [Math.PI / 2, 0, rng() * TAU];
        const dm = mulM(parent, mat4([0, cy, 0], donutRot, [sc, sc, sc]));
        donuts.push(entry(dm, col));
        // sprinkles around torus ring
        const nSpr = 9;
        for (let k = 0; k < nSpr; k++) {
          const a = k / nSpr * TAU + rng() * 0.4;
          const rr = 1.58 + (rng() - 0.5) * 0.5;
          const lp = mat4([Math.cos(a) * rr, Math.sin(a) * rr, 0.55 + rng() * 0.16], [rng() * 3, rng() * 3, rng() * 3], [0.11, 0.34, 0.11]);
          const scol = [0xFFF8EC, 0x35D6C4, 0xFFD23F, 0x8B5CF6, 0xFF5C93][Math.floor(rng() * 5)];
          sprinkles.push(entry(mulM(dm, lp), scol));
        }
      } else if (r < 0.93) {
        // cupcake
        const sc = 0.9 + rng() * 0.6;
        cupcakesWrap.push(entry(mulM(parent, mat4([0, 1.0 * sc, 0], [0, rng() * TAU, 0], [1.4 * sc, 1.9 * sc, 1.4 * sc])), [0xFFD6A5, 0xFFB8CB, 0xA7E8DA][Math.floor(rng() * 3)]));
        cupcakesTop.push(entry(mulM(parent, mat4([0, 2.25 * sc, 0], [0, rng() * TAU, 0], [1.45 * sc, 1.15 * sc, 1.45 * sc])), [0xFFF8EC, 0xFFC3DD, 0xFFE79A, 0xB9F2E2][Math.floor(rng() * 4)]));
        cupcakesCherry.push(entry(mulM(parent, mat4([0, 3.25 * sc, 0], [0, 0, 0], [0.36 * sc, 0.36 * sc, 0.36 * sc])), 0xFF4D6D));
      }
    }
    // floating balloons
    for (let k = 0; k < 26; k++) {
      const site = sites[Math.floor(rng() * sites.length)];
      if (!site) continue;
      const h = 4.5 + rng() * 5.5;
      const col = candyCols[Math.floor(rng() * candyCols.length)];
      const bx = site.base.x + (rng() - 0.5) * 7, bz = site.base.z + (rng() - 0.5) * 7, by = site.base.y + h;
      balloonBalls.push(entry(mat4([bx, by, bz], [0, 0, 0], [0.62, 0.78, 0.62]), col));
      balloonStrings.push(entry(mat4([bx, by - 1.25, bz], [0, 0, 0], [1, 1.35, 1]), null));
    }

    const g = this.group;
    // stick (unit cylinder scaled in Y)
    buildInstanced(g, new THREE.CylinderGeometry(0.11, 0.12, 1, 6), pmat(0xFFF8EC, { roughness: 0.45 }), sticks);
    buildInstanced(g, new THREE.SphereGeometry(1, 16, 12), pmat(0xffffff, { roughness: 0.28 }), lollis, { cast: false });
    buildInstanced(g, new THREE.TorusGeometry(1.02, 0.115, 8, 22), pmat(0xffffff, { roughness: 0.3 }), rings);
    // gumdrop tree: unit cylinder -> scale sets height; cone with radius .5? We used ConeGeometry radius 1, height 1, radial 12
    buildInstanced(g, new THREE.CylinderGeometry(0.16, 0.22, 1, 8), pmat(0xffffff, { roughness: 0.6 }), gumTrunk);
    buildInstanced(g, new THREE.ConeGeometry(1.0, 1.0, 16, 2), pmat(0xffffff, { roughness: 0.38 }), gumCone);
    buildInstanced(g, new THREE.SphereGeometry(1, 12, 10), pmat(0xffffff, { roughness: 0.3 }), gumTop);
    // donut: TorusGeometry(1.6, 0.72) then scaled; base geometry radius 1.6+0.72=2.32*sc; earlier assumed 1.58 radius; ok
    buildInstanced(g, new THREE.TorusGeometry(1.58, 0.72, 14, 26), pmat(0xffffff, { roughness: 0.42 }), donuts, { cast: false });
    buildInstanced(g, new RoundedBoxGeometry(1, 1, 1, 2, 0.28), pmat(0xffffff, { roughness: 0.4 }), sprinkles);
    // cupcake
    buildInstanced(g, new THREE.CylinderGeometry(1.0, 0.72, 1, 14), pmat(0xffffff, { roughness: 0.5 }), cupcakesWrap);
    buildInstanced(g, new THREE.SphereGeometry(1, 16, 12), pmat(0xffffff, { roughness: 0.38 }), cupcakesTop);
    buildInstanced(g, new THREE.SphereGeometry(1, 12, 10), pmat(0xffffff, { roughness: 0.25 }), cupcakesCherry);
    // balloons
    this.balloonBalls = buildInstanced(g, new THREE.SphereGeometry(1, 16, 12), pmat(0xffffff, { roughness: 0.22 }), balloonBalls);
    buildInstanced(g, new THREE.CylinderGeometry(0.018, 0.018, 1, 4), basic(0xffffff, { transparent: true, opacity: 0.55 }), balloonStrings);
  }

  // -------------------------------------------------------------------------
  //  NEON PROPS
  // -------------------------------------------------------------------------
  buildNeonProps(sites) {
    const rng = this.rng;
    const g = this.group;
    const winTexs = [
      makeWindowTexture('#22D3EE', '#FDE047', 4, 6, 0.72, 3),
      makeWindowTexture('#F472B6', '#FDE047', 4, 7, 0.68, 7),
      makeWindowTexture('#8B5CF6', '#22D3EE', 5, 8, 0.6, 11),
      makeWindowTexture('#38BDF8', '#FB7185', 3, 5, 0.78, 15),
    ];

    // near towers, split by material index
    const towerLists = [[], [], [], []];
    const trunks = [], frondLists = [];
    const bodyMats = [0, 1, 2, 3].map(i => new THREE.MeshStandardMaterial({
      map: winTexs[i], color: 0x8d86c9, roughness: 0.42, metalness: 0.22,
      emissive: 0xffffff, emissiveMap: winTexs[i], emissiveIntensity: 1.25,
    }));

    for (const site of sites) {
      const r = rng();
      const parent = mat4([site.base.x, site.base.y, site.base.z], [0, site.yaw, 0], 1);
      if (r < 0.5) {
        const w = 3.2 + rng() * 3.2, d = 3.2 + rng() * 3.2, h = 6 + rng() * 15;
        const mi = Math.floor(rng() * 4);
        const y0 = site.flat ? 0 : 0;
        towerLists[mi].push(entry(mulM(parent, mat4([0, h / 2 + 0.2, 0], [0, rng() * 0.5, 0], [w, h, d])), null));
      } else if (r < 0.82) {
        const h = 4.2 + rng() * 3.4;
        trunks.push(entry(mulM(parent, mat4([0, h / 2, 0], [0, 0, (rng() - 0.5) * 0.18], [1.4, h, 1.4])), null));
        const topY = h;
        const nf = 6;
        for (let k = 0; k < nf; k++) {
          const ang = k / nf * TAU + site.yaw;
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.32, ang, 0, 'YXZ'));
          const off = new THREE.Vector3(0, 0, 1.35).applyQuaternion(q);
          const local = new THREE.Matrix4().compose(new THREE.Vector3(off.x, topY + off.y + 0.15, off.z), q, new THREE.Vector3(0.42, 0.1, 2.1));
          frondLists.push(entry(mulM(parent, local), k % 2 === 0 ? 0x1FC98F : 0x18B3A0));
        }
      }
    }

    // build near towers
    for (let mi = 0; mi < 4; mi++) {
      buildInstanced(g, new THREE.BoxGeometry(1, 1, 1), bodyMats[mi], towerLists[mi], { cast: false });
    }
    // outer skyline ring (far silhouettes)
    const skyTex = [winTexs[0], winTexs[1], winTexs[2], winTexs[3]];
    const farLists = [[], [], [], []];
    for (let k = 0; k < 58; k++) {
      const ang = (k / 58 + rng() * 0.01) * TAU;
      const rad = 195 + rng() * 110;
      const w = 14 + rng() * 16, d = 14 + rng() * 16, h = 32 + rng() * 75;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      farLists[k % 4].push(entry(mat4([x, -9 + h / 2, z], [0, -ang, 0], [w, h, d]), null));
    }
    for (let mi = 0; mi < 4; mi++) {
      const mat = new THREE.MeshBasicMaterial({ map: skyTex[mi], fog: true, toneMapped: false, color: 0x9d8cff });
      buildInstanced(g, new THREE.BoxGeometry(1, 1, 1), mat, farLists[mi]);
    }
    // palms
    if (trunks.length) buildInstanced(g, new THREE.CylinderGeometry(0.2, 0.34, 1, 7), pmat(0x5B3B8C, { roughness: 0.7 }), trunks);
    if (frondLists.length) buildInstanced(g, new THREE.SphereGeometry(1, 8, 5), pmat(0xffffff, { roughness: 0.65, flatShading: true }), frondLists);

    // neon light pillars around arena or landmarks
    if (this.isArena) {
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * TAU + 0.2;
        const x = Math.cos(a) * 63, z = Math.sin(a) * 63;
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.25, 1.8, 34, 10, 1, true),
          new THREE.MeshBasicMaterial({ color: k % 2 ? 0xF472B6 : 0x22D3EE, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
        );
        beam.position.set(x, 16, z); beam.rotation.z = (k % 2 ? 1 : -1) * 0.16; g.add(beam);
      }
    }
  }

  // -------------------------------------------------------------------------
  //  SNOW PROPS
  // -------------------------------------------------------------------------
  buildSnowProps(sites) {
    const rng = this.rng, g = this.group;
    const trunks = [], pine1 = [], pine2 = [], pine3 = [], snow1 = [], snow2 = [], snow3 = [];
    const crystals = [], snowBalls = [], snowEyes = [], snowNose = [], snowArms = [], snowScarf = [];
    const colors = [0x1D6B82, 0x227C8E, 0x1A5F7A, 0x2B8A9A];

    for (const site of sites) {
      const r = rng();
      const parent = mat4([site.base.x, site.base.y, site.base.z], [0, site.yaw, 0], 1);
      if (r < 0.56) {
        // pine (sometimes cluster of 2)
        const cluster = rng() < 0.28 ? 2 : 1;
        for (let c = 0; c < cluster; c++) {
          const sc = (0.85 + rng() * 0.8) * (cluster === 2 ? 0.78 : 1);
          const px = c === 0 ? 0 : (rng() - 0.5) * 3.2, pz = c === 0 ? 0 : (rng() - 0.5) * 2.4;
          const p = mulM(parent, mat4([px, 0, pz], [0, rng() * TAU, 0], 1));
          const col = colors[Math.floor(rng() * colors.length)];
          trunks.push(entry(mulM(p, mat4([0, 0.9 * sc, 0], [0, 0, 0], [0.9 * sc, 1.8 * sc, 0.9 * sc])), 0x6B4A3A));
          const coneGeoScale = (radius, h, y) => mat4([0, y * sc, 0], [0, 0, 0], [radius * sc, h * sc, radius * sc]);
          pine1.push(entry(mulM(p, mat4([0, 2.6 * sc, 0], [0, 0, 0], [2.0 * sc, 2.8 * sc, 2.0 * sc])), col));
          pine2.push(entry(mulM(p, mat4([0, 4.2 * sc, 0], [0, 0, 0], [1.55 * sc, 2.4 * sc, 1.55 * sc])), col));
          pine3.push(entry(mulM(p, mat4([0, 5.55 * sc, 0], [0, 0, 0], [1.05 * sc, 2.0 * sc, 1.05 * sc])), col));
          // snow caps sit a bit higher and smaller
          snow1.push(entry(mulM(p, mat4([0, 3.18 * sc, 0], [0, 0, 0], [1.12 * sc, 1.1 * sc, 1.12 * sc])), 0xffffff));
          snow2.push(entry(mulM(p, mat4([0, 4.62 * sc, 0], [0, 0, 0], [0.9 * sc, 0.85 * sc, 0.9 * sc])), 0xffffff));
          snow3.push(entry(mulM(p, mat4([0, 5.95 * sc, 0], [0, 0, 0], [0.6 * sc, 0.75 * sc, 0.6 * sc])), 0xffffff));
        }
      } else if (r < 0.82) {
        // crystal cluster
        const palette = [0x7DD3FC, 0xC4B5FD, 0xBAE6FD, 0xF0ABFC];
        const n = 2 + Math.floor(rng() * 3);
        for (let c = 0; c < n; c++) {
          const h = 1.4 + rng() * 2.6;
          const lx = (rng() - 0.5) * 1.8, lz = (rng() - 0.5) * 1.8;
          const rx = (rng() - 0.5) * 0.7, rz = (rng() - 0.5) * 0.7;
          const col = palette[Math.floor(rng() * palette.length)];
          crystals.push(entry(mulM(parent, mat4([lx, h * 0.82, lz], [rx, rng() * TAU, rz], [0.62 + rng() * 0.35, h, 0.62 + rng() * 0.35])), col));
        }
      } else if (r < 0.92) {
        // snowman
        const sc = 0.75 + rng() * 0.35;
        const p = mulM(parent, mat4([0, 0, 0], [0, rng() * TAU, 0], sc));
        snowBalls.push(entry(mulM(p, mat4([0, 1.05, 0], [0, 0, 0], [1.35, 1.25, 1.35])), 0xffffff));
        snowBalls.push(entry(mulM(p, mat4([0, 2.45, 0], [0, 0, 0], [0.98, 0.96, 0.98])), 0xffffff));
        snowBalls.push(entry(mulM(p, mat4([0, 3.55, 0], [0, 0, 0], [0.7, 0.7, 0.7])), 0xffffff));
        snowEyes.push(entry(mulM(p, mat4([-0.23, 3.68, 0.62], [0, 0, 0], 0.085)), 0x1c1b45));
        snowEyes.push(entry(mulM(p, mat4([0.23, 3.68, 0.62], [0, 0, 0], 0.085)), 0x1c1b45));
        snowNose.push(entry(mulM(p, mat4([0, 3.48, 0.92], [Math.PI / 2, 0, 0], [0.14, 0.5, 0.14])), 0xFF8A3D));
        snowArms.push(entry(mulM(p, mat4([-1.15, 2.65, 0], [0, 0, 0.85], [0.07, 1.25, 0.07])), 0x6B4A3A));
        snowArms.push(entry(mulM(p, mat4([1.15, 2.65, 0], [0, 0, -0.85], [0.07, 1.25, 0.07])), 0x6B4A3A));
        snowScarf.push(entry(mulM(p, mat4([0, 2.98, 0], [0, 0, 0], [0.82, 0.82, 0.82])), [0xFF5C93, 0x38BDF8, 0x8B5CF6][Math.floor(rng() * 3)]));
      }
    }

    buildInstanced(g, new THREE.CylinderGeometry(0.18, 0.25, 1, 7), pmat(0xffffff, { roughness: 0.7 }), trunks);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, flatShading: true });
    buildInstanced(g, new THREE.ConeGeometry(1, 1, 9), pineMat, pine1);
    buildInstanced(g, new THREE.ConeGeometry(1, 1, 9), pineMat, pine2);
    buildInstanced(g, new THREE.ConeGeometry(1, 1, 9), pineMat, pine3);
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, flatShading: true });
    buildInstanced(g, new THREE.ConeGeometry(1, 1, 9), snowMat, snow1);
    buildInstanced(g, new THREE.ConeGeometry(1, 1, 9), snowMat, snow2);
    buildInstanced(g, new THREE.ConeGeometry(1, 1, 9), snowMat, snow3);
    // crystals: octahedron elongated in Y already via scale
    const crystalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.88, emissive: 0x9bdcff, emissiveIntensity: 0.55, flatShading: true });
    buildInstanced(g, new THREE.OctahedronGeometry(1, 0), crystalMat, crystals);
    // snowman parts
    buildInstanced(g, new THREE.SphereGeometry(1, 16, 12), pmat(0xffffff, { roughness: 0.55 }), snowBalls, { cast: false });
    buildInstanced(g, new THREE.SphereGeometry(1, 8, 6), pmat(0x1c1b45, { roughness: 0.4 }), snowEyes);
    buildInstanced(g, new THREE.ConeGeometry(1, 1, 8), pmat(0xffffff, { roughness: 0.4 }), snowNose);
    buildInstanced(g, new THREE.CylinderGeometry(1, 0.6, 1, 5), pmat(0xffffff, { roughness: 0.8 }), snowArms);
    buildInstanced(g, new THREE.TorusGeometry(1, 0.2, 8, 18), pmat(0xffffff, { roughness: 0.6 }), snowScarf);
  }

  // -------------------------------------------------------------------------
  //  LANDMARKS — CANDY
  // -------------------------------------------------------------------------
  buildCandyLandmarks(arena = false) {
    const g = this.group, rng = mulberry32(777);
    // big layered cake mountains at the horizon
    const cakeCols = [
      [0xFFC1D9, 0xFFF0D8, 0xFF8FB5], [0xFFE08A, 0xFFF8EC, 0xFFB347],
      [0xA6EFE0, 0xFFF8EC, 0xFF8FB5], [0xC9B8FF, 0xFFF0D8, 0xFFD23F],
      [0xFFB8A8, 0xFFF8EC, 0x7DD3FC],
    ];
    const n = arena ? 7 : 6;
    for (let k = 0; k < n; k++) {
      const ang = (k / n) * TAU + 0.35 + rng() * 0.35;
      const sm2 = this.sizeMul;
      const dist = arena ? 135 + rng() * 60 : (340 + rng() * 110) * sm2;
      const cx = Math.cos(ang) * dist, cz = Math.sin(ang) * dist;
      const sc = 0.8 + rng() * 0.7;
      const cake = new THREE.Group();
      cake.position.set(cx, -9, cz); cake.rotation.y = rng() * TAU; cake.scale.setScalar(sc);
      const cols = cakeCols[k % cakeCols.length];
      const layers = 3;
      for (let l = 0; l < layers; l++) {
        const r = 38 - l * 9.5, h = 15 - l * 2;
        addMesh(cake, new THREE.CylinderGeometry(r, r * 1.04, h, 28), pmat(cols[l % 2], { roughness: 0.55 }), [0, 7.5 + l * 13, 0], [0, 0, 0], 1, false);
        addMesh(cake, new THREE.TorusGeometry(r * 0.99, 1.5, 8, 30), pmat(0xFFF8EC, { roughness: 0.45 }), [0, 7.5 + l * 13 + h / 2, 0], [Math.PI / 2, 0, 0], 1, false);
        // drips
        const dripN = 14;
        for (let d = 0; d < dripN; d++) {
          const a = d / dripN * TAU + l;
          addMesh(cake, new THREE.SphereGeometry(2.0 + (d % 3) * 0.55, 8, 6), pmat(0xFFF8EC, { roughness: 0.5 }), [Math.cos(a) * r, 7.5 + l * 13 + h / 2 - 1.2 - (d % 2) * 1.4, Math.sin(a) * r], [0, 0, 0], [1, 1.25, 1], false);
        }
      }
      // cherry on top
      addMesh(cake, new THREE.SphereGeometry(7.5, 16, 12), pmat(0xFF4D6D, { roughness: 0.25 }), [0, 46, 0], [0, 0, 0], 1, false);
      addMesh(cake, new THREE.CylinderGeometry(0.8, 0.9, 9, 8), pmat(0x3F8C3A), [1.2, 55, 0], [0, 0, -0.25], 1, false);
      g.add(cake);
    }

    if (arena) {
      // giant candy arch entrance around arena at far side
      return;
    }

    const t = this.track;
    // hot-air balloons floating over track
    const cols = [[0xFF7EB3, 0xFFF8EC], [0xFFD23F, 0xFF9A3C], [0x35D6C4, 0xFFF8EC], [0xA78BFA, 0xFFD6E6]];
    for (let k = 0; k < 4; k++) {
      const i = t.findPlainIdx([0.13, 0.36, 0.6, 0.84][k], 6);
      const side = k % 2 === 0 ? 1 : -1;
      const p = t.terrainPoint(i, side * (t.width + 15), 0);
      const bal = this.buildHotAirBalloon(cols[k][0], cols[k][1], 1.25 + (k % 2) * 0.3);
      bal.position.set(p.x, p.y + 20 + k * 3, p.z);
      bal.rotation.y = rng() * TAU;
      g.add(bal);
      const baseY = bal.position.y;
      this.animated.push((dt, time) => { bal.position.y = baseY + Math.sin(time * 0.55 + k * 2.1) * 1.6; bal.rotation.y += dt * 0.08; });
    }
    // giant donuts + lollipop arches near start and notable corners
    const landmarks = [
      { f: 0.1, side: 1, type: 'donut' }, { f: 0.52, side: -1, type: 'lolli' },
      { f: 0.72, side: 1, type: 'donut' }, { f: 0.3, side: -1, type: 'lolli' },
    ];
    for (const lm of landmarks) {
      const i = t.findPlainIdx(lm.f, 5);
      const p = t.terrainPoint(i, lm.side * (t.width + 8.5), 0);
      const grp = new THREE.Group(); grp.position.copy(p); grp.position.y -= 0.2; grp.rotation.y = t.yaw[i];
      if (lm.type === 'donut') {
        const d = addMesh(grp, new THREE.TorusGeometry(4.2, 2.0, 16, 32), pmat(0xFF7EB3, { roughness: 0.38 }), [0, 6.2, 0], [0.08, 0.4, 0.12]);
        const d2 = addMesh(grp, new THREE.TorusGeometry(4.2, 1.25, 14, 30), pmat(0xFFF8EC, { roughness: 0.45 }), [0, 6.2, 0], [0.08, 0.4, 0.12], 1.25, false);
        // front frosting highlight
        addMesh(grp, new THREE.TorusGeometry(4.25, 0.5, 10, 30), pmat(0xFFC3DD, { roughness: 0.3 }), [0, 6.2, 0.9], [0.08, 0.4, 0.12], 1, false);
        for (let k = 0; k < 12; k++) {
          const a = k / 12 * TAU;
          const sp = addMesh(grp, new RoundedBoxGeometry(0.25, 0.85, 0.25, 2, 0.1), pmat([0x35D6C4, 0xFFD23F, 0x8B5CF6, 0xFFF8EC][k % 4]), [Math.cos(a) * 4.4, 6.2 + Math.sin(a) * 4.4, 1.35], [0.4, 0.3, k * 0.8], 1, false);
        }
      } else {
        addMesh(grp, new THREE.CylinderGeometry(0.42, 0.5, 15, 10), pmat(0xFFF8EC, { roughness: 0.4 }), [0, 7.5, 0]);
        addMesh(grp, new THREE.SphereGeometry(4.4, 24, 18), pmat(0xFFD23F, { roughness: 0.28 }), [0, 16.6, 0], [0, 0.35, 0], [1, 1, 0.42]);
        addMesh(grp, new THREE.TorusGeometry(3.55, 0.55, 10, 28), pmat(0xFFF8EC, { roughness: 0.3 }), [0, 16.6, 0], [0, 0.35, 0], [1, 1, 1.2]);
        addMesh(grp, new THREE.TorusGeometry(2.1, 0.5, 10, 26), pmat(0xFF7EB3, { roughness: 0.3 }), [0, 16.6, 0], [0, 0.35, 0], [1, 1, 1.5]);
      }
      g.add(grp);
    }
  }

  buildHotAirBalloon(c1, c2, scale = 1) {
    const grp = new THREE.Group();
    const env = addMesh(grp, new THREE.SphereGeometry(4.2, 20, 16), pmat(c1, { roughness: 0.35 }), [0, 0, 0], [0, 0, 0], [1, 1.18, 1], false);
    // stripes (torus vertical)
    const stripe = addMesh(grp, new THREE.TorusGeometry(4.2, 0.55, 8, 26), pmat(c2, { roughness: 0.35 }), [0, 0, 0], [0, 0, 0], [1, 1.18, 1.0], false);
    const stripe2 = addMesh(grp, new THREE.TorusGeometry(4.15, 0.5, 8, 26), pmat(c2, { roughness: 0.35 }), [0, 0, 0], [0, Math.PI / 2, 0], [1, 1.18, 1.0], false);
    // collar
    addMesh(grp, new THREE.TorusGeometry(1.25, 0.2, 8, 18), pmat(0xFFF8EC), [0, -4.6, 0], [Math.PI / 2, 0, 0], 1, false);
    // basket
    addMesh(grp, new RoundedBoxGeometry(1.7, 1.25, 1.7, 3, 0.25), pmat(0xB67A55, { roughness: 0.6 }), [0, -6.45, 0], [0, 0, 0], 1, false);
    addMesh(grp, new RoundedBoxGeometry(1.85, 0.25, 1.85, 2, 0.1), pmat(0xFFD23F), [0, -5.8, 0], [0, 0, 0], 1, false);
    // ropes
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      addMesh(grp, new THREE.CylinderGeometry(0.05, 0.05, 3.8, 5), pmat(0xFFF8EC), [dx * 0.72, -4.0, dz * 0.72], [dz * 0.15, 0, -dx * 0.15], 1, false);
    }
    grp.scale.setScalar(scale);
    return grp;
  }

  // -------------------------------------------------------------------------
  //  LANDMARKS — NEON
  // -------------------------------------------------------------------------
  buildNeonLandmarks(arena = false) {
    const g = this.group, t = this.track;
    // Blimp
    const blimp = new THREE.Group();
    addMesh(blimp, new THREE.SphereGeometry(6, 22, 16), new THREE.MeshStandardMaterial({ color: 0x2a1c6e, roughness: 0.35, metalness: 0.3, emissive: 0x4c1d95, emissiveIntensity: 0.5 }), [0, 0, 0], [0, 0, 0], [2.8, 0.95, 0.95], false);
    for (const zz of [-1.3, 1.3]) addMesh(blimp, new THREE.TorusGeometry(5.8, 0.35, 8, 30), new THREE.MeshBasicMaterial({ color: zz < 0 ? 0xF472B6 : 0x22D3EE, toneMapped: false }), [0, 0, zz * 3.4], [0, 0, 0], [0.95, 0.95, 1], false);
    addMesh(blimp, new RoundedBoxGeometry(4.2, 1.2, 2.2, 3, 0.4), pmat(0x18133f), [0, -6.2, 0], [0, 0, 0], 1, false);
    addMesh(blimp, new THREE.ConeGeometry(2.2, 4, 4), pmat(0xF472B6), [0, 1.4, -15.5], [Math.PI / 2, 0, 0], 1, false);
    addMesh(blimp, new THREE.ConeGeometry(1.6, 3.5, 4), pmat(0x22D3EE), [0, 0, 15.5], [-Math.PI / 2, 0, 0], 1, false);
    const signTex = makeSignTexture('KARTOON', 'NEON HARBOR NIGHTS', '#15123F', '#38E8FF');
    const sign = addMesh(blimp, new THREE.PlaneGeometry(14, 5.2), new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide, toneMapped: false }), [0, -1.2, 8.4], [0, 0, 0], 1, false);
    blimp.scale.setScalar(1.35);
    const center = arena ? new THREE.Vector3(0, 44, -30) : new THREE.Vector3(t.P[0].x * 0.4, 56, t.P[0].z * 0.4);
    blimp.position.copy(center);
    g.add(blimp);
    this.animated.push((dt, time) => {
      const a = time * 0.045;
      blimp.position.x = center.x + Math.cos(a) * 42;
      blimp.position.z = center.z + Math.sin(a) * 42;
      blimp.position.y = center.y + Math.sin(time * 0.4) * 2.2;
      blimp.rotation.y = -a + Math.PI * 0.5;
    });
    // light beams far around
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * TAU + 0.5;
      const dist = arena ? 105 : 170 * this.sizeMul;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 4.2, 58, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: k % 2 ? 0x22D3EE : 0xF472B6, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }),
      );
      beam.position.set(Math.cos(a) * dist, 30, Math.sin(a) * dist);
      beam.rotation.z = 0.3 * Math.sin(k * 2.3);
      g.add(beam);
      this.animated.push((dt, time) => { beam.rotation.z = 0.28 * Math.sin(time * 0.3 + k * 2.3); });
    }

    if (!arena) {
      // neon arch gates across the track
      const gates = [
        { f: 0.30, text: 'NEON HARBOR', sub: '霓虹港湾', c1: 0x22D3EE, c2: 0xF472B6 },
        { f: 0.60, text: 'TURBO ZONE', sub: '全速冲线', c1: 0xF472B6, c2: 0xFDE047 },
        { f: 0.495, text: 'DRIFT CITY', sub: '甩尾入弯', c1: 0x8B5CF6, c2: 0x22D3EE },
      ];
      for (const gate of gates) {
        const i = t.findPlainIdx(gate.f, 8);
        const s = i * t.segLen;
        const W = t.width;
        const grp = new THREE.Group();
        grp.position.copy(t.samplePosS(s, 0, 0));
        grp.rotation.y = t.yaw[i];
        const px = W + 3.9;
        for (const sx of [-1, 1]) {
          addMesh(grp, new RoundedBoxGeometry(0.9, 9.2, 0.9, 3, 0.22), pmat(0x15123F, { roughness: 0.4, metalness: 0.3 }), [sx * px, 4.6, 0]);
          addMesh(grp, new THREE.BoxGeometry(0.16, 7.4, 0.12), new THREE.MeshBasicMaterial({ color: gate.c1, toneMapped: false }), [sx * px, 4.6, 0.48], [0, 0, 0], 1, false);
          addMesh(grp, new THREE.BoxGeometry(0.16, 7.4, 0.12), new THREE.MeshBasicMaterial({ color: gate.c2, toneMapped: false }), [sx * px, 4.6, -0.48], [0, 0, 0], 1, false);
          addMesh(grp, new THREE.OctahedronGeometry(0.65, 0), new THREE.MeshBasicMaterial({ color: gate.c2, toneMapped: false }), [sx * px, 9.9, 0], [0, 0.5, 0], 1.2, false);
        }
        // top truss
        addMesh(grp, new RoundedBoxGeometry(px * 2 + 1.2, 0.8, 0.9, 3, 0.2), pmat(0x15123F, { roughness: 0.4, metalness: 0.3 }), [0, 8.9, 0]);
        addMesh(grp, new THREE.BoxGeometry(px * 2 - 1.2, 0.14, 0.12), new THREE.MeshBasicMaterial({ color: gate.c1, toneMapped: false }), [0, 8.5, 0.47], [0, 0, 0], 1, false);
        addMesh(grp, new THREE.BoxGeometry(px * 2 - 1.2, 0.14, 0.12), new THREE.MeshBasicMaterial({ color: gate.c2, toneMapped: false }), [0, 8.5, -0.47], [0, 0, 0], 1, false);
        const signTex = makeSignTexture(gate.text, gate.sub, '#14113C', gate.c1 === 0x22D3EE ? '#38E8FF' : '#FF7AB8');
        const signMat = new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide, toneMapped: false });
        addMesh(grp, new THREE.PlaneGeometry(10.5, 3.9), signMat, [0, 9.6, 0], [0, 0, 0], 1, false);
        // make sign face both directions with second plane rotated
        const sign2 = addMesh(grp, new THREE.PlaneGeometry(10.5, 3.9), signMat, [0, 9.6, 0], [0, Math.PI, 0], 1, false);
        g.add(grp);
      }
      // neon billboards
      const signs = [
        { f: 0.045, side: 1, text: 'DRIFT!', sub: '漂移蓄力 · 松开小喷', bg: '#FF4F9A', fg: '#FFF8EC' },
        { f: 0.33, side: -1, text: 'TURBO', sub: '踩上加速带 全速冲刺', bg: '#22D3EE', fg: '#14113C' },
        { f: 0.56, side: 1, text: 'KARTOON', sub: '卡趣大奖赛', bg: '#FDE047', fg: '#1C1B45' },
        { f: 0.90, side: -1, text: 'FINISH!', sub: '冲过终点线', bg: '#8B5CF6', fg: '#FFF8EC' },
      ];
      for (const sg of signs) {
        const i = t.findPlainIdx(sg.f, 6);
        const p = t.terrainPoint(i, sg.side * (t.width + 7.6), 0);
        const grp = new THREE.Group();
        grp.position.copy(p);
        // face perpendicular-ish to track, towards approaching karts
        grp.rotation.y = t.yaw[i] + Math.PI + sg.side * 0.36;
        addMesh(grp, new THREE.CylinderGeometry(0.22, 0.3, 5.2, 8), pmat(0x1a1548, { metalness: 0.4, roughness: 0.35 }), [0, 2.6, 0]);
        addMesh(grp, new RoundedBoxGeometry(7.6, 3.2, 0.35, 3, 0.18), pmat(0x120f36, { roughness: 0.4, metalness: 0.3 }), [0, 6.8, 0]);
        const st = makeSignTexture(sg.text, sg.sub, sg.bg, sg.fg);
        addMesh(grp, new THREE.PlaneGeometry(7.1, 2.65), new THREE.MeshBasicMaterial({ map: st, toneMapped: false }), [0, 6.8, 0.2], [0, 0, 0], 1, false);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: sg.bg, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
        glow.scale.set(12, 8, 1); glow.position.set(0, 6.8, -0.25); grp.add(glow);
        g.add(grp);
      }
    }
  }

  // -------------------------------------------------------------------------
  //  LANDMARKS — SNOW
  // -------------------------------------------------------------------------
  buildSnowLandmarks(arena = false) {
    const g = this.group, rng = mulberry32(999);
    // giant low-poly mountains
    const n = arena ? 10 : 14;
    for (let k = 0; k < n; k++) {
      const ang = k / n * TAU + 0.2 + rng() * 0.2;
      const dist = (arena ? 145 : 350 * this.sizeMul) + rng() * 110 * this.sizeMul;
      const h = 65 + rng() * 75, r = 46 + rng() * 32;
      const x = Math.cos(ang) * dist, z = Math.sin(ang) * dist;
      const cols = [0x6D9BD8, 0x7BA8E0, 0x5B8ECB, 0x86B4E8];
      const mat = pmat(cols[k % 4], { roughness: 0.85, flatShading: true });
      const m = addMesh(g, new THREE.ConeGeometry(r, h, 6, 3), mat, [x, -9 + h / 2, z], [0, rng() * TAU, 0], 1, false);
      addMesh(g, new THREE.ConeGeometry(r * 0.56, h * 0.43, 6, 2), pmat(0xFFFFFF, { roughness: 0.75, flatShading: true }), [x, -9 + h * 0.79, z], [0, m.rotation.y, 0], 1, false);
    }
    // aurora ribbons
    const auroraMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: { value: 0 }, uC1: { value: new THREE.Color('#3BFFD2') }, uC2: { value: new THREE.Color('#8B7BFF') }, uC3: { value: new THREE.Color('#FF8EC7') } },
      vertexShader: `
        uniform float uTime; varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float wave = sin(uv.x * 12.0 + uTime * 0.45) * 6.0 + sin(uv.x * 23.0 - uTime * 0.3) * 3.0;
          p.z += wave * smoothstep(0.0, 1.0, uv.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uC1, uC2, uC3; varying vec2 vUv;
        void main() {
          float x = vUv.x, y = vUv.y;
          float curtain = 0.55 + 0.45 * sin(x * 38.0 + uTime * 0.9 + sin(x * 11.0 + uTime * 0.3) * 2.0);
          curtain *= 0.6 + 0.4 * sin(x * 83.0 - uTime * 0.7);
          float vertical = smoothstep(0.0, 0.25, y) * smoothstep(1.0, 0.45, y);
          float rays = 0.45 + 0.55 * smoothstep(0.2, 0.95, y);
          vec3 col = mix(uC1, uC2, smoothstep(0.0, 0.55, x + 0.18 * sin(uTime * 0.2)));
          col = mix(col, uC3, smoothstep(0.55, 1.0, x + 0.12 * sin(uTime * 0.17 + 2.0)));
          float alpha = curtain * vertical * rays * 0.62;
          gl_FragColor = vec4(col, alpha);
        }`,
    });
    const arcs = [
      { a0: 0.35, a1: 1.55, r: 300, y: 95, h: 64 },
      { a0: 2.6, a1: 3.85, r: 290, y: 110, h: 74 },
      { a0: 4.55, a1: 5.75, r: 305, y: 88, h: 58 },
    ];
    for (const arc of arcs) {
      const segX = 40, segY = 8;
      const pos = [], uv = [], idx = [];
      for (let iy = 0; iy <= segY; iy++) for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX, v = iy / segY;
        const a = lerp(arc.a0, arc.a1, u);
        const topH = arc.h * (0.7 + 0.3 * Math.sin(u * Math.PI));
        const r = arc.r + Math.sin(u * 18) * 12;
        pos.push(Math.cos(a) * r, arc.y + v * topH, Math.sin(a) * r);
        uv.push(u, v);
      }
      for (let iy = 0; iy < segY; iy++) for (let ix = 0; ix < segX; ix++) {
        const a = iy * (segX + 1) + ix, b = a + 1, c = a + segX + 1, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, auroraMat);
      mesh.renderOrder = -5; mesh.frustumCulled = false;
      g.add(mesh);
    }
    this.animated.push((dt, time) => { auroraMat.uniforms.uTime.value = time; });

    if (arena) {
      // crystal spires ring around arena
      for (let k = 0; k < 10; k++) {
        const a = k / 10 * TAU + 0.3;
        const r = 56 + (k % 3) * 4;
        const grp = new THREE.Group(); grp.position.set(Math.cos(a) * r, -1.2, Math.sin(a) * r);
        for (let j = 0; j < 3; j++) {
          const h = 12 + rng() * 16;
          addMesh(grp, new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: [0x7DD3FC, 0xC4B5FD, 0xBAE6FD][j % 3], roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.9, emissive: 0x8EDBFF, emissiveIntensity: 0.45, flatShading: true }), [(j - 1) * 2.6, h * 0.65, (j % 2) * 1.4], [0.12 * (j - 1), rng() * 3, 0.16 * (j - 1)], [1.9, h, 1.9], false);
        }
        g.add(grp);
      }
      return;
    }

    const t = this.track;
    // ice crystal gates
    const gateFs = [0.352, 0.868];
    for (let gi = 0; gi < gateFs.length; gi++) {
      const i = t.findPlainIdx(gateFs[gi], 8);
      const s = i * t.segLen;
      const grp = new THREE.Group();
      grp.position.copy(t.samplePosS(s, 0, 0));
      grp.rotation.y = t.yaw[i];
      const px = t.width + 3.9;
      const iceMat = new THREE.MeshPhysicalMaterial({ color: 0x9BDCFF, roughness: 0.1, metalness: 0.05, transparent: true, opacity: 0.82, emissive: 0x5CC8FF, emissiveIntensity: 0.35, clearcoat: 1 });
      for (const sx of [-1, 1]) {
        addMesh(grp, new RoundedBoxGeometry(1.25, 9.0, 1.25, 4, 0.32), iceMat, [sx * px, 4.5, 0]);
        addMesh(grp, new THREE.OctahedronGeometry(0.85, 0), iceMat, [sx * px, 9.55, 0], [0, 0.5, 0], [1, 1.5, 1]);
        addMesh(grp, new THREE.OctahedronGeometry(0.55, 0), pmat(0xffffff, { roughness: 0.2 }), [sx * px * 0.985, 10.6, 0], [0, 0.2, 0.3], [1, 1.4, 1]);
      }
      addMesh(grp, new RoundedBoxGeometry(px * 2 + 1.4, 1.15, 1.25, 4, 0.3), iceMat, [0, 9.0, 0]);
      // icicles hanging
      for (let k = -3; k <= 3; k++) {
        const len = 1.0 + ((k + 7) % 3) * 0.6;
        addMesh(grp, new THREE.ConeGeometry(0.28, len, 8), pmat(0xE8F8FF, { roughness: 0.15 }), [k * 2.25, 8.35 - len / 2, 0], [0, 0, 0], 1, false);
      }
      const signTex = makeSignTexture(gi === 0 ? 'FROSTY PEAKS' : 'AURORA RIDGE', gi === 0 ? '云端雪峰 · 极光之巅' : '最后冲刺', '#EAF7FF', '#1E4E9C');
      addMesh(grp, new THREE.PlaneGeometry(10.5, 3.95), new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide, toneMapped: false }), [0, 9.25, 0.66], [0, 0, 0], 1, false);
      g.add(grp);
    }
    // cable car
    const i1 = t.findPlainIdx(0.43, 4), i2 = t.findPlainIdx(0.56, 4);
    const side = 1;
    const p1 = t.terrainPoint(i1, side * (t.width + 13), 0);
    const p2 = t.terrainPoint(i2, side * (t.width + 13), 0);
    for (const p of [p1, p2]) {
      const tower = new THREE.Group(); tower.position.copy(p);
      addMesh(tower, new THREE.CylinderGeometry(0.35, 0.55, 15, 8), pmat(0x475569, { metalness: 0.5, roughness: 0.4 }), [0, 7.5, 0], [0, 0, 0], 1, false);
      addMesh(tower, new THREE.BoxGeometry(4.2, 0.4, 0.5), pmat(0x475569, { metalness: 0.5, roughness: 0.4 }), [0, 14.6, 0], [0, 0.3, 0], 1, false);
      g.add(tower);
    }
    const top1 = p1.clone().add(new THREE.Vector3(0, 14.8, 0)), top2 = p2.clone().add(new THREE.Vector3(0, 14.8, 0));
    const mid = top1.clone().lerp(top2, 0.5); mid.y -= 5.5;
    const curve = new THREE.QuadraticBezierCurve3(top1, mid, top2);
    const pts = curve.getPoints(24);
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    g.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x334155 })));
    const p1b = p1.clone(); p1b.y += 0.5; const p2b = p2.clone(); p2b.y += 0.5;
    const mid2 = p1b.clone().lerp(p2b, 0.5); mid2.y -= 5.3;
    const curve2 = new THREE.QuadraticBezierCurve3(p1b, mid2, p2b);
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve2.getPoints(24)), new THREE.LineBasicMaterial({ color: 0x334155 })));
    const cabin = new THREE.Group();
    addMesh(cabin, new RoundedBoxGeometry(2.4, 2.2, 2.8, 3, 0.45), pmat(0xFF5C5C, { roughness: 0.35 }), [0, 0, 0], [0, 0, 0], 1, false);
    addMesh(cabin, new RoundedBoxGeometry(2.0, 0.95, 2.85, 2, 0.2), pmat(0xBFEBFF, { roughness: 0.15, metalness: 0.1 }), [0, 0.35, 0], [0, 0, 0], 1, false);
    addMesh(cabin, new THREE.CylinderGeometry(0.08, 0.08, 1.6, 6), pmat(0x334155), [0, 1.8, 0], [0, 0, 0], 1, false);
    g.add(cabin);
    this.animated.push((dt, time) => {
      const u = 0.5 + 0.42 * Math.sin(time * 0.085);
      const pos = curve.getPoint(u), pos2 = curve2.getPoint(u);
      cabin.position.copy(pos).lerp(pos2, 0.5); cabin.position.y -= 2.6;
      cabin.rotation.z = Math.sin(time * 0.7) * 0.035;
    });
  }

  // -------------------------------------------------------------------------
  //  GRANDSTANDS + banners at the start
  // -------------------------------------------------------------------------
  buildGrandstands() {
    const t = this.track, th = this.theme;
    const defs = [
      { s: 19, side: 1 }, { s: 30, side: -1 },
    ];
    const crowdCols = [0xFF5C93, 0xFFD23F, 0x28D7E5, 0x7B5CFF, 0x3CD98B, 0xFF8A3D, 0xFFFFFF, 0x6FD6FF];
    for (const def of defs) {
      const idxF = t.idxFromS(def.s);
      const i = Math.floor(idxF) % t.N;
      const lat = def.side * (t.width + 9.2);
      const base = t.samplePosS(def.s, lat, 0);
      // height should match terrain around the stand
      base.y = t.terrainYAt(i, Math.abs(lat)) - 0.2;
      const grp = new THREE.Group();
      grp.position.copy(base);
      grp.rotation.y = t.yaw[i];
      // local +X = towards world -R. For side=+1 (stand at +R), track is towards -R = local +X. For side=-1, track is towards +R = local -X.
      const toward = def.side > 0 ? 1 : -1;
      const bodyCol = th.id === 'neon' ? 0x1b1650 : th.id === 'snow' ? 0xDDEEFF : 0xFFF3E2;
      // platform & tiers (3 rows receding away from track)
      addMesh(grp, new RoundedBoxGeometry(7.0, 1.0, 16.5, 3, 0.3), pmat(bodyCol, { roughness: 0.5 }), [-toward * 0.4, 0.4, 0]);
      for (let r = 0; r < 3; r++) {
        const x = toward * (0.6 - r * 1.5);
        const y = 0.95 + r * 0.72;
        addMesh(grp, new RoundedBoxGeometry(2.0, 0.5, 15.6, 3, 0.18), pmat(r % 2 === 0 ? th.accent : bodyCol, { roughness: 0.45 }), [x, y, 0]);
      }
      // back wall + canopy
      addMesh(grp, new RoundedBoxGeometry(0.5, 5.2, 16.5, 3, 0.18), pmat(bodyCol, { roughness: 0.5 }), [-toward * 3.8, 3.0, 0]);
      for (const zz of [-7.6, 0, 7.6]) {
        addMesh(grp, new THREE.CylinderGeometry(0.16, 0.16, 5.6, 8), pmat(th.id === 'neon' ? 0xF472B6 : bodyCol, { roughness: 0.4 }), [-toward * 3.4, 3.4, zz]);
        addMesh(grp, new THREE.CylinderGeometry(0.13, 0.13, 5.2, 8), pmat(th.id === 'neon' ? 0x22D3EE : bodyCol, { roughness: 0.4 }), [toward * 0.5, 3.2, zz]);
      }
      const roof = addMesh(grp, new RoundedBoxGeometry(8.8, 0.35, 17.6, 3, 0.16), pmat(th.accent2, { roughness: 0.4 }), [-toward * 1.3, 6.1, 0], [0, 0, toward * 0.1]);
      // valance stripes
      for (let k = -4; k <= 4; k++) {
        addMesh(grp, new RoundedBoxGeometry(1.1, 0.95, 0.2, 2, 0.08), pmat(k % 2 === 0 ? th.accent : 0xFFF8EC, { roughness: 0.5 }), [toward * 3.0, 5.7, k * 1.8], [0, 0, 0], 1, false);
      }
      // front sponsor strip
      const signTex = makeSignTexture(t.themeId === 'candy' ? 'GO! GO! GO!' : t.themeId === 'neon' ? 'NEON NIGHTS' : 'ICE CHEERS', th.en, th.id === 'neon' ? '#15123F' : th.accent, th.id === 'neon' ? '#38E8FF' : '#FFF8EC');
      addMesh(grp, new THREE.PlaneGeometry(11.5, 1.9), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, side: THREE.DoubleSide }), [toward * 3.16, 2.5, 0], [0, toward > 0 ? Math.PI / 2 : -Math.PI / 2, 0], 1, false);
      // crowd (instanced heads + bodies) parented to stand
      const bodies = [], heads = [];
      const rng = mulberry32(400 + def.s);
      for (let r = 0; r < 3; r++) {
        const x = toward * (0.55 - r * 1.5);
        const y = 1.2 + r * 0.72;
        for (let k = 0; k < 10; k++) {
          if (rng() < 0.12) continue;
          const z = -7.0 + k * 1.55 + (rng() - 0.5) * 0.4;
          const col = crowdCols[Math.floor(rng() * crowdCols.length)];
          const bob = rng() * 0.35;
          bodies.push(entry(mat4([x, y + 0.62 + bob, z], [0, toward > 0 ? Math.PI / 2 : -Math.PI / 2, 0], [0.62, 0.9, 0.62]), col));
          heads.push(entry(mat4([x, y + 1.42 + bob, z], [0, 0, 0], 0.4), rng() < 0.5 ? 0xFFF1DC : 0xFFD9B8));
          // foam finger / flag
          if (rng() < 0.28) {
            bodies.push(entry(mat4([x + toward * 0.35, y + 1.55 + bob, z + 0.25], [0, 0, toward * 0.3], [0.16, 0.75, 0.16]), th.accent2));
          }
        }
      }
      buildInstanced(grp, new THREE.CapsuleGeometry(0.5, 0.9, 4, 8), pmat(0xffffff, { roughness: 0.5 }), bodies);
      buildInstanced(grp, new THREE.SphereGeometry(1, 12, 10), pmat(0xffffff, { roughness: 0.5 }), heads);
      this.group.add(grp);
    }
  }

  // -------------------------------------------------------------------------
  //  AMBIENT PARTICLES
  // -------------------------------------------------------------------------
  buildParticles() {
    const type = this.theme.particle;
    const count = this.quality === 'low' ? 150 : 260;
    const rng = mulberry32(31337);
    this.pRange = 54;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const seeds = [];
    const palette = type === 'snow' ? [0xffffff, 0xE8F6FF, 0xCDEBFF]
      : type === 'motes' ? [0x22D3EE, 0xF472B6, 0xFDE047, 0xA78BFA]
      : [0xFFB3D1, 0xFFE58A, 0x9FF0DF, 0xFFFFFF, 0xC7B8FF];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rng() * 2 - 1) * this.pRange;
      positions[i * 3 + 1] = rng() * 26 - 2;
      positions[i * 3 + 2] = (rng() * 2 - 1) * this.pRange;
      _c.set(palette[Math.floor(rng() * palette.length)]);
      colors[i * 3] = _c.r; colors[i * 3 + 1] = _c.g; colors[i * 3 + 2] = _c.b;
      seeds.push({ fall: type === 'snow' ? 2.2 + rng() * 2.6 : type === 'motes' ? 0.25 + rng() * 0.5 : 0.9 + rng() * 1.1, drift: 0.5 + rng() * 1.2, phase: rng() * TAU });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      map: dotTexture(), size: type === 'snow' ? 0.62 : type === 'motes' ? 0.75 : 0.55,
      vertexColors: true, transparent: true, opacity: type === 'motes' ? 0.9 : type === 'snow' ? 0.95 : 0.78,
      depthWrite: false, blending: type === 'motes' ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.points = points;
    this.pSeeds = seeds;
    this.pCount = count;
    this.group.add(points);
  }

  updateParticles(dt, time, focus) {
    if (!this.points) return;
    const arr = this.points.geometry.attributes.position.array;
    const R = this.pRange, n = this.pCount;
    const cx = focus.x, cy = focus.y + 9, cz = focus.z;
    for (let i = 0; i < n; i++) {
      const sd = this.pSeeds[i];
      let x = arr[i * 3], y = arr[i * 3 + 1], z = arr[i * 3 + 2];
      y -= sd.fall * dt;
      x += Math.sin(time * 0.5 + sd.phase) * sd.drift * dt;
      z += Math.cos(time * 0.37 + sd.phase * 1.3) * sd.drift * 0.7 * dt;
      // wrap relative to focus
      const rx = x - cx; if (rx > R) x -= R * 2; else if (rx < -R) x += R * 2;
      const rz = z - cz; if (rz > R) z -= R * 2; else if (rz < -R) z += R * 2;
      const ry = y - (cy - 10); if (y < cy - 11) y += 26; else if (y > cy + 15) y -= 26;
      arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  //  TIME OF DAY (pelican easter-egg ride): 0 = afternoon, 1 = starry night
  // -------------------------------------------------------------------------
  // Snapshot the theme's static (default) lighting once, so day-night can be switched off cleanly.
  _captureDayBase() {
    if (this._dayBase) return;
    const su = this.skyUniforms, fog = this.scene.fog;
    this._dayBase = {
      su: su ? {
        top: su.uTop.value.clone(), mid: su.uMid.value.clone(), bot: su.uBot.value.clone(),
        sun: su.uSunColor.value.clone(), sun2: su.uSunColor2.value.clone(), stars: su.uStars.value,
        sunDir: su.uSunDir.value.clone(), sunCos: su.uSunCos.value,
      } : null,
      bg: this.scene.background && this.scene.background.isColor ? this.scene.background.clone() : null,
      dirCol: this.dir ? this.dir.color.clone() : null, dirI: this.dir ? this.dir.intensity : 0,
      hemiSky: this.hemi ? this.hemi.color.clone() : null, hemiGround: this.hemi ? this.hemi.groundColor.clone() : null, hemiI: this.hemi ? this.hemi.intensity : 0,
      amb: this.amb ? this.amb.intensity : 0,
      fog: fog ? { c: fog.color.clone(), near: fog.near, far: fog.far } : null,
      ocean: this.oceanMat ? this.oceanMat.color.clone() : null, oceanEm: this.oceanMat ? this.oceanMat.emissiveIntensity : 0,
      glint: this.oceanGlintMat ? this.oceanGlintMat.opacity : 0,
      cloud: this.cloudMat ? this.cloudMat.color.clone() : null,
      neon: this.neonLights ? this.neonLights.map(l => l.intensity) : null,
      dirOffset: this.dirOffset ? this.dirOffset.clone() : null,
    };
  }
  // Restore the theme's static lighting (used when the day-night setting is turned off mid-race).
  resetDayNight() {
    const b = this._dayBase; if (!b) { this.dayEnv = null; return null; }
    const su = this.skyUniforms;
    if (su && b.su) {
      su.uTop.value.copy(b.su.top); su.uMid.value.copy(b.su.mid); su.uBot.value.copy(b.su.bot);
      su.uSunColor.value.copy(b.su.sun); su.uSunColor2.value.copy(b.su.sun2); su.uStars.value = b.su.stars;
      su.uSunDir.value.copy(b.su.sunDir); su.uSunCos.value = b.su.sunCos;
    }
    if (b.bg && this.scene.background && this.scene.background.isColor) this.scene.background.copy(b.bg);
    if (this.dir) { this.dir.color.copy(b.dirCol); this.dir.intensity = b.dirI; }
    if (this.hemi) { this.hemi.color.copy(b.hemiSky); this.hemi.groundColor.copy(b.hemiGround); this.hemi.intensity = b.hemiI; }
    if (this.amb) this.amb.intensity = b.amb;
    const fog = this.scene.fog;
    if (fog && b.fog) { fog.color.copy(b.fog.c); fog.near = b.fog.near; fog.far = b.fog.far; }
    if (this.oceanMat && b.ocean) { this.oceanMat.color.copy(b.ocean); this.oceanMat.emissiveIntensity = b.oceanEm; }
    if (this.oceanGlintMat) this.oceanGlintMat.opacity = b.glint;
    if (this.cloudMat && b.cloud) this.cloudMat.color.copy(b.cloud);
    if (this.neonLights && b.neon) this.neonLights.forEach((l, i) => { l.intensity = b.neon[i]; });
    if (this.dirOffset && b.dirOffset) this.dirOffset.copy(b.dirOffset);
    this.dayEnv = null;
    return null;
  }

  setDayNight(t) {
    const stops = DAYNIGHT[this.themeId]; if (!stops) return null;
    this._captureDayBase();
    t = clamp(t, 0, 1);
    let i = 0; while (i < stops.length - 2 && t > stops[i + 1].t) i++;
    const a = stops[i], b = stops[i + 1];
    const k = clamp((t - a.t) / Math.max(0.0001, b.t - a.t), 0, 1);
    const kk = k * k * (3 - 2 * k);
    const num = (key) => a[key] + (b[key] - a[key]) * kk;
    const col = (key, out) => { _cA.set(a[key]); _cB.set(b[key]); return out.copy(_cA).lerp(_cB, kk); };
    const su = this.skyUniforms;
    if (su) {
      col('top', su.uTop.value); col('mid', su.uMid.value); col('bot', su.uBot.value);
      col('sun', su.uSunColor.value); col('sun2', su.uSunColor2.value);
      su.uStars.value = num('stars');
      const sd = _v.set(lerp(a.sunDir[0], b.sunDir[0], kk), lerp(a.sunDir[1], b.sunDir[1], kk), lerp(a.sunDir[2], b.sunDir[2], kk)).normalize();
      su.uSunDir.value.copy(sd);
      su.uSunCos.value = Math.cos(num('sunSize') * 6.2);
      this.dirOffset.copy(sd).multiplyScalar(130);
      if (this.dirOffset.y < 30) this.dirOffset.y = 30;
      if (this.scene.background && this.scene.background.isColor) this.scene.background.copy(su.uMid.value);
    }
    if (this.dir) { col('dirCol', this.dir.color); this.dir.intensity = num('dirI'); }
    if (this.hemi) { col('hemiSky', this.hemi.color); col('hemiGround', this.hemi.groundColor); this.hemi.intensity = num('hemiI'); }
    if (this.amb) this.amb.intensity = num('amb');
    const fog = this.scene.fog;
    if (fog) { col('fog', fog.color); fog.near = num('fogNear') * this.fogMul; fog.far = num('fogFar') * this.fogMul; }
    if (this.oceanMat) { col('ocean', this.oceanMat.color); this.oceanMat.emissiveIntensity = num('oceanEm'); }
    if (this.oceanGlintMat) this.oceanGlintMat.opacity = (this.themeId === 'neon' ? 0.5 : 0.4) * (0.35 + 0.65 * clamp(num('stars'), 0, 1));
    if (this.cloudMat) col('cloud', this.cloudMat.color);
    if (this.neonLights) for (const l of this.neonLights) l.intensity = 90 * (0.7 + 0.5 * t);
    this.dayEnv = { exposure: num('exp'), bloomStrength: num('bloomS'), bloomRadius: num('bloomR'), bloomThreshold: num('bloomT') };
    return this.dayEnv;
  }

  update(dt, time, focus, camera) {
    if (focus) this.focus.copy(focus);
    // sun shader time
    if (this.skyUniforms) this.skyUniforms.uTime.value = time;
    if (this.sky && this.sky.mesh && camera) this.sky.mesh.position.copy(camera.position);
    // water grid scroll
    if (this.waterTex) this.waterTex.offset.y = (time * 0.015) % 1;
    if (this.oceanTex) { this.oceanTex.offset.x = (time * 0.009) % 1; this.oceanTex.offset.y = (time * 0.006) % 1; }
    if (this.oceanGlintTex) { this.oceanGlintTex.offset.x = (-time * 0.006) % 1; this.oceanGlintTex.offset.y = (time * 0.004) % 1; }
    this.updateParticles(dt, time, this.focus);
    for (const fn of this.animated) fn(dt, time);
    // shadow camera follows player
    if (this.dir && this.focus) {
      this.dir.target.position.set(this.focus.x, this.focus.y - 2, this.focus.z);
      this.dir.position.set(this.focus.x + this.dirOffset.x, this.focus.y - 2 + this.dirOffset.y, this.focus.z + this.dirOffset.z);
      this.dir.target.updateMatrixWorld();
    }
  }
}

const DAYNIGHT = {
  candy: [
    { t: 0.0, top: '#2F9BFF', mid: '#A9E6FF', bot: '#FFE9CE', sun: '#FFF6C9', sun2: '#FFF6C9', sunSize: 0.026, sunDir: [-0.46, 0.58, 0.66], stars: 0.0,
      hemiSky: '#E6F9FF', hemiGround: '#FFD9B8', hemiI: 1.05, dirCol: '#FFF2D2', dirI: 2.15, amb: 0.22, fog: '#C8F0FF', fogNear: 165, fogFar: 700,
      exp: 1.03, bloomS: 0.16, bloomR: 0.38, bloomT: 0.9, ocean: '#49CBE3', oceanEm: 0.16, cloud: '#FFFFFF' },
    { t: 0.32, top: '#3E74D8', mid: '#FFC078', bot: '#FFE2B0', sun: '#FFD27A', sun2: '#FF9E7A', sunSize: 0.046, sunDir: [-0.72, 0.26, 0.64], stars: 0.02,
      hemiSky: '#FFE0C4', hemiGround: '#FFB98F', hemiI: 0.98, dirCol: '#FFBE86', dirI: 2.05, amb: 0.22, fog: '#FFD8B8', fogNear: 160, fogFar: 690,
      exp: 1.04, bloomS: 0.22, bloomR: 0.42, bloomT: 0.88, ocean: '#FFE3CC', oceanEm: 0.24, cloud: '#FFE3C8' },
    { t: 0.52, top: '#4A3C9E', mid: '#FF7E8E', bot: '#FFB36B', sun: '#FF9A5C', sun2: '#FF5C93', sunSize: 0.064, sunDir: [-0.9, 0.09, 0.42], stars: 0.2,
      hemiSky: '#FFA8B0', hemiGround: '#8A6BBE', hemiI: 0.8, dirCol: '#FF9468', dirI: 1.5, amb: 0.24, fog: '#E89BA8', fogNear: 150, fogFar: 650,
      exp: 1.05, bloomS: 0.3, bloomR: 0.5, bloomT: 0.85, ocean: '#F2B8C4', oceanEm: 0.3, cloud: '#FFB7B0' },
    { t: 0.74, top: '#1B1E64', mid: '#5A46A8', bot: '#C06BA8', sun: '#FFD2A6', sun2: '#FF8FBF', sunSize: 0.042, sunDir: [-0.55, 0.16, 0.82], stars: 0.64,
      hemiSky: '#8E8AE0', hemiGround: '#4E4188', hemiI: 0.58, dirCol: '#B8B8FF', dirI: 0.75, amb: 0.26, fog: '#4C4290', fogNear: 140, fogFar: 600,
      exp: 1.0, bloomS: 0.4, bloomR: 0.55, bloomT: 0.8, ocean: '#8E8CD4', oceanEm: 0.4, cloud: '#8E86C8' },
    { t: 1.0, top: '#060A2B', mid: '#18246A', bot: '#3C3E92', sun: '#EAF1FF', sun2: '#C9D8FF', sunSize: 0.032, sunDir: [0.3, 0.34, 0.9], stars: 1.0,
      hemiSky: '#5D70C4', hemiGround: '#282A60', hemiI: 0.46, dirCol: '#A9C0FF', dirI: 0.62, amb: 0.3, fog: '#1F2A66', fogNear: 130, fogFar: 560,
      exp: 0.99, bloomS: 0.5, bloomR: 0.58, bloomT: 0.72, ocean: '#44589E', oceanEm: 0.55, cloud: '#5A66A8' },
  ],
  neon: [
    { t: 0.0, top: '#2B2A86', mid: '#A55BC8', bot: '#FFA07A', sun: '#FFD36E', sun2: '#FF5C93', sunSize: 0.07, sunDir: [0.55, 0.24, -0.8], stars: 0.22,
      hemiSky: '#A896FF', hemiGround: '#FF6BA8', hemiI: 0.98, dirCol: '#FFD9B0', dirI: 1.7, amb: 0.28, fog: '#4B2C86', fogNear: 140, fogFar: 640,
      exp: 1.08, bloomS: 0.42, bloomR: 0.55, bloomT: 0.72, ocean: '#7E72C8', oceanEm: 0.5, cloud: '#C08AD8' },
    { t: 0.25, top: '#090728', mid: '#3D1F83', bot: '#FF6E8F', sun: '#FFD36E', sun2: '#FF5C93', sunSize: 0.075, sunDir: [0.5, 0.085, -0.82], stars: 1.0,
      hemiSky: '#8C7BFF', hemiGround: '#FF5C9E', hemiI: 0.9, dirCol: '#A9D9FF', dirI: 1.35, amb: 0.28, fog: '#2B1A5C', fogNear: 130, fogFar: 600,
      exp: 1.08, bloomS: 0.52, bloomR: 0.55, bloomT: 0.68, ocean: '#111A5C', oceanEm: 0.55, cloud: '#4B2B96' },
    { t: 0.6, top: '#05041C', mid: '#22125E', bot: '#7E2C8E', sun: '#E6E9FF', sun2: '#FF5C93', sunSize: 0.045, sunDir: [0.6, 0.22, -0.75], stars: 1.0,
      hemiSky: '#6F62E8', hemiGround: '#B2459E', hemiI: 0.76, dirCol: '#B7C8FF', dirI: 1.0, amb: 0.3, fog: '#1E1450', fogNear: 125, fogFar: 580,
      exp: 1.06, bloomS: 0.6, bloomR: 0.58, bloomT: 0.64, ocean: '#141040', oceanEm: 0.7, cloud: '#3A2378' },
    { t: 1.0, top: '#020214', mid: '#0F0B3A', bot: '#3A1E66', sun: '#DCE6FF', sun2: '#B06CFF', sunSize: 0.036, sunDir: [0.35, 0.42, -0.85], stars: 1.0,
      hemiSky: '#4C4CC0', hemiGround: '#7A2E92', hemiI: 0.62, dirCol: '#9FB6FF', dirI: 0.8, amb: 0.3, fog: '#120F3C', fogNear: 120, fogFar: 560,
      exp: 1.05, bloomS: 0.68, bloomR: 0.55, bloomT: 0.62, ocean: '#0A0A2C', oceanEm: 0.8, cloud: '#2A1F5E' },
  ],
  snow: [
    { t: 0.0, top: '#1F55C9', mid: '#8FD5FF', bot: '#FFE6D6', sun: '#FFF8E6', sun2: '#FFF8E6', sunSize: 0.032, sunDir: [0.42, 0.3, 0.85], stars: 0.28,
      hemiSky: '#D7EEFF', hemiGround: '#F5FAFF', hemiI: 1.18, dirCol: '#FFF4E0', dirI: 2.0, amb: 0.22, fog: '#D4EBFF', fogNear: 155, fogFar: 720,
      exp: 1.0, bloomS: 0.17, bloomR: 0.38, bloomT: 0.88, ocean: '#8FD2F0', oceanEm: 0.16, cloud: '#FFFFFF' },
    { t: 0.32, top: '#3A5FCE', mid: '#FFB98A', bot: '#FFD9C2', sun: '#FFE0A8', sun2: '#FF9A8A', sunSize: 0.05, sunDir: [0.7, 0.24, 0.68], stars: 0.2,
      hemiSky: '#FFE4CC', hemiGround: '#E8D8F8', hemiI: 1.05, dirCol: '#FFC69A', dirI: 1.95, amb: 0.22, fog: '#F2D3C8', fogNear: 155, fogFar: 710,
      exp: 1.01, bloomS: 0.22, bloomR: 0.4, bloomT: 0.86, ocean: '#FFD9C8', oceanEm: 0.22, cloud: '#FFE1D0' },
    { t: 0.52, top: '#3C3C98', mid: '#FF7E9A', bot: '#FFB07E', sun: '#FF9E6B', sun2: '#C88BFF', sunSize: 0.062, sunDir: [0.9, 0.08, 0.4], stars: 0.34,
      hemiSky: '#FFB4C4', hemiGround: '#8E8CD8', hemiI: 0.86, dirCol: '#FF9E82', dirI: 1.4, amb: 0.24, fog: '#D8A2BC', fogNear: 150, fogFar: 660,
      exp: 1.0, bloomS: 0.3, bloomR: 0.45, bloomT: 0.84, ocean: '#F0B8C8', oceanEm: 0.28, cloud: '#F0B4C4' },
    { t: 0.74, top: '#14205C', mid: '#3B56A8', bot: '#A47ECE', sun: '#FFD9B0', sun2: '#B4A6FF', sunSize: 0.042, sunDir: [0.4, 0.17, -0.9], stars: 0.72,
      hemiSky: '#8296E0', hemiGround: '#5E62A8', hemiI: 0.66, dirCol: '#B4C4FF', dirI: 0.8, amb: 0.26, fog: '#4E5E9E', fogNear: 145, fogFar: 620,
      exp: 0.99, bloomS: 0.4, bloomR: 0.5, bloomT: 0.82, ocean: '#7090D0', oceanEm: 0.38, cloud: '#8C9CCB' },
    { t: 1.0, top: '#04082A', mid: '#12245E', bot: '#2F4A8A', sun: '#EAF3FF', sun2: '#9FD8FF', sunSize: 0.038, sunDir: [0.2, 0.5, -0.84], stars: 1.0,
      hemiSky: '#5C78C8', hemiGround: '#33447E', hemiI: 0.52, dirCol: '#A9C8FF', dirI: 0.68, amb: 0.3, fog: '#1B2A5A', fogNear: 140, fogFar: 600,
      exp: 0.98, bloomS: 0.48, bloomR: 0.55, bloomT: 0.78, ocean: '#4E6EB8', oceanEm: 0.5, cloud: '#5A6FA8' },
  ],
};

// Attach sky to the dressing so we can render separately
export function attachSky(dressing, scene) {
  const rad = 900 * (dressing.sizeMul || 1);
  dressing.sky = buildSky(scene, dressing.theme, rad);
  dressing.skyUniforms = dressing.sky.uniforms;
}