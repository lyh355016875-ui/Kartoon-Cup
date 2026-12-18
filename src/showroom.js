import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { THEMES, THEME_ORDER, CHARACTERS, PELICAN_RIDER, clamp, lerp, damp, mulberry32, TAU } from './data.js';
import {
  pmat, basic, addMesh, canvasTexture, glowTexture, dotTexture, roundRect, star, buildKart, buildPelicanBike, buildBalloon, buildItemBox, makeWindowTexture,
} from './models.js';

const STAGE_Y = 0.72;

// ===========================================================================
// Showroom — 3D hero diorama for the title screen and the garage/setup page
// ===========================================================================
export class Showroom {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xC8F0FF, 38, 170);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 600);
    this.themeId = null;
    this.characterId = null;
    this.layout = 'title';
    this.aspect = 1.6;
    this.sets = {};
    this.rig = null;
    this.rigHolder = new THREE.Group();
    this.scene.add(this.rigHolder);
    this.time = 0;
    this.kartY = STAGE_Y;
    this.camTarget = new THREE.Vector3(0, 2, 0);
    this.camPos = new THREE.Vector3(0, 4, 14);
    this.orbitX = 0; this.orbitY = 0;
    this.introT = 0;
    this._skyTex = null;
    this.camShake = 0;
  }

  setAspect(aspect) { this.aspect = aspect; }
  setLayout(layout) { this.layout = layout; }

  setTheme(themeId) {
    if (this.themeId === themeId) return;
    this.themeId = themeId;
    const th = THEMES[themeId];
    this.scene.fog.color.set(th.fog.color);
    this.scene.fog.near = 46; this.scene.fog.far = 190;
    if (!this.sets[themeId]) {
      const set = this.buildSet(themeId);
      this.sets[themeId] = set;
      this.scene.add(set.group);
    }
    for (const id of Object.keys(this.sets)) this.sets[id].group.visible = id === themeId;
  }

  setCharacter(characterId) {
    if (this.characterId === characterId) return;
    this.characterId = characterId;
    const isPel = characterId === 'pelican';
    const ch = isPel ? PELICAN_RIDER : (CHARACTERS.find(c => c.id === characterId) || CHARACTERS[0]);
    if (this.rig) this.rigHolder.remove(this.rig.root);
    const rig = isPel ? buildPelicanBike(ch) : buildKart(ch);
    rig.root.position.set(0, STAGE_Y, 0);
    rig.root.rotation.y = 0.12;
    rig.flames.visible = !isPel;
    if (!isPel) rig.flames.children.forEach((g, i) => { g.children[0].material.color.setHex([0xFFD23F, 0xFF8A3D, 0xFF5C93][i % 3]); });
    rig.shield.visible = false;
    if (rig.bubble) rig.bubble.visible = false;
    if (rig.bubbleWire) rig.bubbleWire.visible = false;
    if (rig.blob) { rig.blob.position.y = 0.05; rig.blob.material.opacity = 0.5; }
    rig.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    this.rigHolder.add(rig.root);
    this.rig = rig;
    this.popT = 0;
    this.popBurst();
  }

  // ---- entry animation -----------------------------------------------------
  popBurst() {
    if (!this.rig) return;
    this.popT = 1;
  }

  // =========================================================================
  // Set building
  // =========================================================================
  buildSet(themeId) {
    const th = THEMES[themeId];
    const group = new THREE.Group();
    const rng = mulberry32(themeId === 'candy' ? 51 : themeId === 'neon' ? 52 : 53);
    const anim = []; // {obj, fn(t)}
    const sparksData = [];

    // ---- sky dome ----------------------------------------------------------
    const sky = this.buildSky(themeId);
    group.add(sky.mesh);
    anim.push({ obj: sky.mesh, fn: (t) => sky.tick(t), tick: true });

    // ---- lights ------------------------------------------------------------
    const hemi = new THREE.HemisphereLight(th.hemi.sky, th.hemi.ground, th.hemi.intensity * 0.95);
    group.add(hemi);
    const dir = new THREE.DirectionalLight(0xFFF4E0, themeId === 'neon' ? 1.1 : 1.9);
    dir.position.set(9, 15, 11);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.left = -11; dir.shadow.camera.right = 11; dir.shadow.camera.top = 11; dir.shadow.camera.bottom = -11;
    dir.shadow.camera.near = 1; dir.shadow.camera.far = 45; dir.shadow.bias = -0.001;
    group.add(dir);
    // coloured rims
    const rimColors = themeId === 'candy' ? [0xFF7FB0, 0x57E0FF] : themeId === 'neon' ? [0x22D3EE, 0xF472B6] : [0x8BE0FF, 0xB79CFF];
    const rim1 = new THREE.PointLight(rimColors[0], themeId === 'neon' ? 90 : 55, 40, 2); rim1.position.set(9, 5.5, -5); group.add(rim1);
    const rim2 = new THREE.PointLight(rimColors[1], themeId === 'neon' ? 90 : 50, 40, 2); rim2.position.set(-9, 4.5, 4); group.add(rim2);
    const key = new THREE.PointLight(0xFFF1D6, themeId === 'neon' ? 45 : 42, 26, 2); key.position.set(-2.5, 5.5, 7.5); group.add(key);

    // ---- ground ------------------------------------------------------------
    const groundCol = themeId === 'candy' ? 0x86E3C1 : themeId === 'neon' ? 0x0D0A2A : 0xE3F2FF;
    const groundMat = new THREE.MeshStandardMaterial({ color: groundCol, roughness: themeId === 'neon' ? 0.42 : 0.85, metalness: themeId === 'neon' ? 0.35 : 0.0 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(120, 64), groundMat);
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.62; ground.receiveShadow = true; group.add(ground);

    // ---- stage -------------------------------------------------------------
    const stage = new THREE.Group(); group.add(stage);
    const stageSideMat = new THREE.MeshStandardMaterial({
      color: themeId === 'candy' ? 0xFFF3E0 : themeId === 'neon' ? 0x1A1450 : 0xBFE3FF,
      roughness: 0.35, metalness: themeId === 'neon' ? 0.5 : 0.05,
    });
    const lower = addMesh(stage, new THREE.CylinderGeometry(8.6, 9.1, 0.42, 64), new THREE.MeshStandardMaterial({ color: themeId === 'candy' ? 0xFFC9DD : themeId === 'neon' ? 0x221A66 : 0xFFFFFF, roughness: 0.4, metalness: themeId === 'neon' ? 0.4 : 0.05 }), [0, -0.4, 0]);
    lower.receiveShadow = true;
    const mid = addMesh(stage, new THREE.CylinderGeometry(7.1, 7.4, 0.72, 64), stageSideMat, [0, 0.22, 0]);
    mid.receiveShadow = true; mid.castShadow = true;
    const topTex = this.makeStageTexture(themeId);
    const top = new THREE.Mesh(new THREE.CircleGeometry(6.6, 64), new THREE.MeshStandardMaterial({
      map: topTex, roughness: themeId === 'neon' ? 0.22 : 0.42, metalness: themeId === 'neon' ? 0.45 : 0.05,
      emissive: themeId === 'neon' ? 0x3A2AB5 : 0x000000, emissiveIntensity: themeId === 'neon' ? 0.4 : 0, emissiveMap: themeId === 'neon' ? topTex : null,
    }));
    top.rotation.x = -Math.PI / 2; top.position.y = 0.59; top.receiveShadow = true; stage.add(top);
    // glowing rim
    const rimMat = new THREE.MeshBasicMaterial({ color: th.accent, toneMapped: false, fog: false });
    const rim = addMesh(stage, new THREE.TorusGeometry(6.68, 0.14, 10, 80), rimMat, [0, 0.6, 0], [Math.PI / 2, 0, 0]);
    const rim2m = addMesh(stage, new THREE.TorusGeometry(8.88, 0.1, 8, 80), new THREE.MeshBasicMaterial({ color: th.accent2, toneMapped: false, fog: false }), [0, -0.18, 0], [Math.PI / 2, 0, 0]);
    // glowing runes / ticks around mid tier
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * TAU;
      const tick = addMesh(stage, new THREE.BoxGeometry(0.14, 0.34, 0.3), new THREE.MeshBasicMaterial({ color: i % 2 ? th.accent : 0xFFFFFF, toneMapped: false }), [Math.sin(a) * 7.24, 0.25, Math.cos(a) * 7.24], [0, a, 0], 1, false);
      if (themeId === 'neon') tick.material.opacity = 0.9;
    }
    // light beams (rotating translucent cones from above)
    const beamMat = new THREE.MeshBasicMaterial({ color: themeId === 'candy' ? 0xFFF1C9 : themeId === 'neon' ? 0x5EE7FF : 0xD9F2FF, transparent: true, opacity: themeId === 'neon' ? 0.055 : 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const beams = new THREE.Group(); stage.add(beams);
    for (let i = 0; i < 2; i++) {
      const beam = new THREE.Mesh(new THREE.ConeGeometry(4.8, 15, 24, 1, true), beamMat);
      beam.position.set(i === 0 ? 8.5 : -8.5, 8.5, i === 0 ? -4 : 4);
      beam.rotation.z = i === 0 ? -0.45 : 0.45; beam.rotation.x = i === 0 ? 0.18 : -0.18;
      beams.add(beam);
    }
    // stage base halo sprite (under glow)
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: th.accent, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    halo.scale.set(26, 26, 1); halo.position.set(0, 0.2, 0); stage.add(halo);

    // ---- theme decor -------------------------------------------------------
    const decor = new THREE.Group(); group.add(decor);
    if (themeId === 'candy') this.buildCandy(decor, anim, rng);
    else if (themeId === 'neon') this.buildNeon(decor, anim, rng);
    else this.buildSnow(decor, anim, rng);

    // ---- ambient floaters (balloons, item box, sparkles) -------------------
    this.buildFloaters(group, anim, themeId, rng);

    // ---- sparkle / confetti points -----------------------------------------
    const pcount = 140;
    const pos = new Float32Array(pcount * 3), col = new Float32Array(pcount * 3);
    const palette = themeId === 'candy' ? [0xFF5C93, 0xFFD23F, 0x2FD9C5, 0xFFFFFF, 0x9B8CFF] : themeId === 'neon' ? [0x22D3EE, 0xF472B6, 0xFDE047, 0xA78BFA, 0xFFFFFF] : [0xFFFFFF, 0xA5E4FF, 0xC4B5FD, 0xFDE68A, 0xBFE9FF];
    const data = [];
    for (let i = 0; i < pcount; i++) {
      const a = rng() * TAU, r = 4 + rng() * 15;
      const base = { x: Math.cos(a) * r, y: 0.5 + rng() * 11, z: Math.sin(a) * r, ph: rng() * TAU, sp: 0.3 + rng() * 0.9, amp: 0.3 + rng() * 0.7, rise: 0.12 + rng() * 0.3 };
      data.push(base); pos[i * 3] = base.x; pos[i * 3 + 1] = base.y; pos[i * 3 + 2] = base.z;
      const c = new THREE.Color(palette[Math.floor(rng() * palette.length)]);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    const pgeo = new THREE.BufferGeometry();
    pgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    pgeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pmatPts = new THREE.PointsMaterial({ size: themeId === 'neon' ? 0.42 : 0.36, map: dotTexture(), vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    const points = new THREE.Points(pgeo, pmatPts);
    group.add(points);
    const pAttr = pgeo.attributes.position;
    const pTick = (t, dt) => {
      for (let i = 0; i < pcount; i++) {
        const d = data[i];
        let y = d.y + Math.sin(t * d.sp + d.ph) * d.amp * 0.45 + ((t * d.rise) % 3) * 0.3;
        pAttr.array[i * 3] = d.x + Math.sin(t * d.sp * 0.7 + d.ph) * 0.6;
        pAttr.array[i * 3 + 1] = y;
        pAttr.array[i * 3 + 2] = d.z + Math.cos(t * d.sp * 0.6 + d.ph) * 0.6;
      }
      pAttr.needsUpdate = true;
    };

    // ---- soft shadow under kart --------------------------------------------
    return {
      group, anim, pTick, beams, stage,
      tick: (t, dt) => {
        for (const a of anim) {
          if (a.tick) a.fn(t, dt); else a.fn(t, dt);
        }
        pTick(t, dt);
        beams.rotation.y = t * 0.08;
        rim.rotation.z = t * 0.05; rim2m.rotation.z = -t * 0.07;
        halo.material.opacity = 0.32 + Math.sin(t * 1.4) * 0.06;
        rimMat.color.set(th.accent);
      },
    };
  }

  // -------------------------------------------------------------------------
  buildSky(themeId) {
    const th = THEMES[themeId];
    const geo = new THREE.SphereGeometry(260, 32, 20);
    const uniforms = {
      uTop: { value: new THREE.Color(th.sky.top) }, uMid: { value: new THREE.Color(th.sky.mid) }, uBottom: { value: new THREE.Color(th.sky.bottom) },
      uTime: { value: 0 }, uStars: { value: th.sky.stars },
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vDir; uniform vec3 uTop, uMid, uBottom; uniform float uTime, uStars;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uBottom, uMid, smoothstep(0.36, 0.56, h));
          col = mix(col, uTop, smoothstep(0.52, 0.92, h));
          // horizon glow band
          col += uMid * 0.12 * exp(-pow((h - 0.5) * 9.0, 2.0));
          // stars
          if (uStars > 0.01) {
            vec2 g = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * 34.0;
            vec2 cell = floor(g); vec2 f = fract(g) - 0.5;
            float rnd = hash(cell);
            float s = smoothstep(0.09, 0.0, length(f)) * step(0.965, rnd) * uStars;
            float tw = 0.65 + 0.35 * sin(uTime * (1.5 + rnd * 3.0) + rnd * 20.0);
            col += vec3(1.0, 0.96, 0.9) * s * tw * smoothstep(0.55, 0.75, h);
          }
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    // extra sky decorations per theme
    const deco = new THREE.Group();
    deco.position.set(0, -20, 0);
    if (themeId === 'candy') {
      // soft sun
      const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xFFF3C4, transparent: true, opacity: 0.95, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
      sun.position.set(-32, 36, -95); sun.scale.set(42, 42, 1); deco.add(sun);
      const sunCore = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xFFFFFF, transparent: true, opacity: 1, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
      sunCore.position.copy(sun.position); sunCore.scale.set(16, 16, 1); deco.add(sunCore);
    } else if (themeId === 'neon') {
      // giant striped retro sun
      const sunTex = canvasTexture(512, 512, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        const cx = w / 2, cy = h / 2, r = w * 0.47;
        const grad = ctx.createLinearGradient(0, cy - r, 0, cy + r);
        grad.addColorStop(0, '#FFF3A6'); grad.addColorStop(0.45, '#FFC15E'); grad.addColorStop(0.75, '#FF6E9B'); grad.addColorStop(1, '#C044E8');
        ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
        ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
        // horizontal cut stripes in lower half
        ctx.globalCompositeOperation = 'destination-out';
        for (let i = 0; i < 7; i++) {
          const y = cy + 18 + i * 28 + i * i * 0.9, hh = 4 + i * 2.2;
          ctx.fillRect(0, y, w, hh);
        }
        ctx.restore();
      });
      const sun = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshBasicMaterial({ map: sunTex, transparent: true, fog: false, depthWrite: false, toneMapped: false }));
      sun.position.set(9, 30, -92); deco.add(sun);
      const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xFF6E9B, transparent: true, opacity: 0.55, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
      sunGlow.position.set(9, 30, -94); sunGlow.scale.set(80, 80, 1); deco.add(sunGlow);
      // drifting fog layers
      const col = new THREE.Color(th.sky.bottom);
      const fogM = new THREE.Mesh(new THREE.PlaneGeometry(220, 26), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: { uColor: { value: new THREE.Color(0xFF6E8F) }, uTime: uniforms.uTime },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `varying vec2 vUv; uniform vec3 uColor; uniform float uTime;
          float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)))*43758.5); }
          float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
          void main(){ float y = smoothstep(0.0, 0.5, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
            float clouds = n(vec2(vUv.x*7.0 + uTime*0.02, vUv.y*3.0)) * 0.55 + n(vec2(vUv.x*15.0 - uTime*0.03, vUv.y*6.0)) * 0.3;
            float a = y * smoothstep(0.3, 0.85, clouds) * 0.55;
            gl_FragColor = vec4(mix(vec3(0.35,0.16,0.6), uColor, vUv.y*0.9+0.1), a); }`,
      }));
      fogM.position.set(0, 16, -80); deco.add(fogM);
    } else {
      // moon + aurora
      const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xF3F8FF, transparent: true, opacity: 0.95, fog: false, depthWrite: false }));
      moon.position.set(38, 44, -100); moon.scale.set(18, 18, 1); deco.add(moon);
      const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x9FD8FF, transparent: true, opacity: 0.5, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
      moonGlow.position.copy(moon.position); moonGlow.scale.set(52, 52, 1); deco.add(moonGlow);
      const auroraMat = (c1, c2, ph) => new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uTime: uniforms.uTime, uC1: { value: new THREE.Color(c1) }, uC2: { value: new THREE.Color(c2) }, uPh: { value: ph } },
        vertexShader: `varying vec2 vUv; uniform float uTime, uPh; void main(){ vUv = uv; vec3 p = position; p.y += sin(p.x*0.09 + uTime*0.5 + uPh) * 3.5; p.z += cos(p.x*0.07 + uTime*0.3 + uPh) * 3.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
        fragmentShader: `varying vec2 vUv; uniform vec3 uC1, uC2; uniform float uTime, uPh;
          void main(){ float edge = smoothstep(0.0, 0.25, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
            float curtain = 0.55 + 0.45 * sin(vUv.x * 28.0 + uTime * 0.8 + uPh);
            float a = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y)) * edge * curtain;
            vec3 c = mix(uC1, uC2, vUv.y + 0.25 * sin(vUv.x*8.0 + uTime*0.4));
            gl_FragColor = vec4(c, a * 0.62); }`,
      });
      const a1 = new THREE.Mesh(new THREE.PlaneGeometry(120, 26, 36, 4), auroraMat(0x5EEAD4, 0x818CF8, 0.0)); a1.position.set(-8, 44, -105); a1.rotation.z = 0.1; deco.add(a1);
      const a2 = new THREE.Mesh(new THREE.PlaneGeometry(100, 22, 30, 4), auroraMat(0xF0ABFC, 0x7DD3FC, 2.1)); a2.position.set(18, 48, -110); a2.rotation.z = -0.12; deco.add(a2);
      const a3 = new THREE.Mesh(new THREE.PlaneGeometry(90, 18, 24, 4), auroraMat(0x86EFAC, 0x60A5FA, 4.2)); a3.position.set(-26, 38, -100); a3.rotation.z = 0.26; deco.add(a3);
    }
    const wrapper = new THREE.Group();
    wrapper.add(mesh); wrapper.add(deco);
    // keep sky centered on camera target-ish; sphere radius huge so static is fine
    return { mesh: wrapper, tick: (t) => { uniforms.uTime.value = t; } };
  }

  // -------------------------------------------------------------------------
  // CANDY COVE decor
  // -------------------------------------------------------------------------
  buildCandy(g, anim, rng) {
    // pastel hills
    const hillCols = [0xA9EED3, 0xFFD3E5, 0xFFE9A8, 0xC9E4FF, 0xB8F0DA, 0xFFC9C9];
    const hillPos = [[-42, -46, 24, 9], [34, -52, 28, 11], [58, -18, 20, 7], [-58, -14, 22, 8], [18, -66, 36, 13], [-24, -70, 30, 12], [64, 12, 18, 6], [-66, 22, 16, 5]];
    hillPos.forEach((h, i) => {
      const m = addMesh(g, new THREE.SphereGeometry(h[2], 20, 14), new THREE.MeshStandardMaterial({ color: hillCols[i % hillCols.length], roughness: 0.85 }), [h[0], -h[2] + h[3], h[1]], [0, 0, 0], [1, 0.42 + (i % 3) * 0.08, 1], false);
    });

    // giant rainbow arc behind the stage
    const rainbowCols = [0xFF6B8E, 0xFF9F5A, 0xFFD84D, 0x6FE0A8, 0x56C8FF, 0xA78BFA];
    rainbowCols.forEach((c, i) => {
      const torus = new THREE.Mesh(new THREE.TorusGeometry(27 - i * 1.15, 0.62, 10, 72, Math.PI), new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, emissive: c, emissiveIntensity: 0.18 }));
      torus.position.set(6, -1.2, -42); g.add(torus);
    });
    // clouds around rainbow feet
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.9, emissive: 0xFFE9F4, emissiveIntensity: 0.25 });
    const cloudDefs = [[-22, 1.2, -39, 1.5], [34, 1.4, -39, 1.7], [-32, 15, -40, 1.1], [38, 18, -44, 1.2], [-6, 31, -45, 1.0]];
    cloudDefs.forEach((c, ci) => {
      const cg = new THREE.Group(); cg.position.set(c[0], c[1], c[2]); cg.scale.setScalar(c[3]);
      for (let i = 0; i < 5; i++) {
        const r = 1.5 + rng() * 1.2;
        addMesh(cg, new THREE.SphereGeometry(r, 14, 10), cloudMat, [(i - 2) * 1.8 + rng() * 0.4, rng() * 0.8, rng() * 1.2], [0, 0, 0], [1.3, 0.85, 1], false);
      }
      g.add(cg);
      anim.push({ obj: cg, fn: (t) => { cg.position.x = c[0] + Math.sin(t * 0.12 + ci * 1.7) * 2.2; } });
    });

    // lollipop forest
    const lollyCols = [[0xFF5C93, 0xFFFFFF], [0x2FD9C5, 0xFFFFFF], [0xFFD23F, 0xFF8A3D], [0x9B8CFF, 0xFFD3E8], [0x4FC3FF, 0xFFFFFF]];
    const lollyDefs = [[-17, -5, 2.4, 6.4, 0.25], [18.5, -6, 2.7, 7.2, -0.3], [-23, 4, 1.9, 4.6, 0.4], [24, 3, 2.0, 5.0, -0.35], [-11, -17, 2.2, 5.6, 0.15], [12, -18, 2.5, 6.2, -0.1]];
    lollyDefs.forEach((d, i) => {
      const [c1, c2] = lollyCols[i % lollyCols.length];
      const lg = new THREE.Group(); lg.position.set(d[0], 0, d[1]); lg.rotation.y = 0.12 + d[4] * 0.3;
      addMesh(lg, new THREE.CylinderGeometry(0.13, 0.17, d[3], 10), new THREE.MeshStandardMaterial({ color: 0xFFFDF7, roughness: 0.5 }), [0, d[3] / 2, 0]);
      const tex = canvasTexture(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        ctx.translate(w / 2, h / 2);
        ctx.fillStyle = '#' + new THREE.Color(c1).getHexString();
        ctx.beginPath(); ctx.arc(0, 0, w / 2, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#' + new THREE.Color(c2).getHexString(); ctx.lineWidth = 22; ctx.lineCap = 'round';
        ctx.beginPath();
        for (let a = 0; a < 22; a += 0.12) { const r = a * 6.4; const x = Math.cos(a) * r * 0.24, y = Math.sin(a) * r * 0.24; if (a === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(0, 0, w * 0.41, 0, TAU); ctx.stroke();
      });
      const headMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.22, metalness: 0.05 });
      const head = new THREE.Mesh(new THREE.CylinderGeometry(d[2], d[2], 0.42, 40), [new THREE.MeshStandardMaterial({ color: c1, roughness: 0.3 }), headMat, headMat]);
      head.rotation.x = Math.PI / 2; head.position.set(0, d[3] + d[2] * 0.72, 0.05); head.castShadow = true; lg.add(head);
      // highlight sticker on side
      addMesh(lg, new THREE.TorusGeometry(d[2] * 0.99, 0.08, 8, 36), new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.3 }), [0, d[3] + d[2] * 0.72, 0.29], [0, 0, 0], 1, false);
      g.add(lg);
    });

    // gumdrops
    for (let i = 0; i < 10; i++) {
      const a = rng() * TAU, r = 19 + rng() * 13;
      const x = Math.cos(a) * r, z = Math.sin(a) * r - 8;
      const c = [0xFF9EC4, 0x8DEBD1, 0xFFE27A, 0xB9A7FF, 0xFFB47A][i % 5];
      const s = 1.2 + rng() * 1.8;
      const gum = addMesh(g, new THREE.SphereGeometry(s, 18, 14), new THREE.MeshStandardMaterial({ color: c, roughness: 0.3 }), [x, s * 0.45 - 0.3, z], [0, 0, 0], [1, 0.85, 1], true);
      addMesh(g, new THREE.SphereGeometry(s * 0.55, 12, 10), new THREE.MeshStandardMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.35, roughness: 0.2 }), [x - s * 0.28, s * 0.6, z + s * 0.3], [0, 0, 0], [1, 0.5, 0.4], false);
    }

    // giant donut leaning at right
    const donut = new THREE.Group(); donut.position.set(21, 3.2, -15); donut.rotation.set(0.25, -0.6, 0.1);
    const dCols = [0xFF8FB8, 0xFFB3CF, 0xFF6B9A];
    const dMats = dCols.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.42 }));
    addMesh(donut, new THREE.TorusGeometry(4.4, 1.9, 18, 42), dMats[0], [0, 0, 0], [0, 0, 0], 1, true);
    for (let i = 0; i < 26; i++) {
      const a = rng() * TAU, r = 4.4 + (rng() - 0.5) * 2.0;
      const sp = [0xFFFFFF, 0xFFD23F, 0x2FD9C5, 0x9B8CFF, 0x56C8FF][i % 5];
      const len = 0.45 + rng() * 0.35;
      const m = addMesh(donut, new THREE.CapsuleGeometry(0.11, len, 3, 6), new THREE.MeshStandardMaterial({ color: sp, roughness: 0.35 }), [Math.cos(a) * r, Math.sin(a) * r, 1.72 + rng() * 0.12], [Math.PI / 2, 0, rng() * TAU], 1, false);
      m.rotation.z = rng() * TAU;
    }
    g.add(donut);

    // layered cake landmark at left
    const cake = new THREE.Group(); cake.position.set(-22, 0, -16);
    const tiers = [[4.6, 1.6, 0xFFF1D6, 0xFF8FB5], [3.4, 1.4, 0xFFC4DC, 0xFFFFFF], [2.2, 1.2, 0xFFE7A8, 0xFF8FB5]];
    let cy = 0.4;
    tiers.forEach((t, i) => {
      addMesh(cake, new THREE.CylinderGeometry(t[0], t[0] * 1.02, t[1], 40), new THREE.MeshStandardMaterial({ color: t[2], roughness: 0.45 }), [0, cy + t[1] / 2, 0]);
      // cream drips
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * TAU + i;
        addMesh(cake, new THREE.SphereGeometry(0.38 + rng() * 0.14, 10, 8), new THREE.MeshStandardMaterial({ color: t[3], roughness: 0.35 }), [Math.cos(a) * t[0] * 0.93, cy + t[1] - 0.08, Math.sin(a) * t[0] * 0.93], [0, 0, 0], [1, 1.5, 1], false);
      }
      cy += t[1];
    });
    // cherry on top
    addMesh(cake, new THREE.SphereGeometry(0.62, 14, 12), new THREE.MeshStandardMaterial({ color: 0xFF4D7A, roughness: 0.2 }), [0, cy + 0.5, 0]);
    addMesh(cake, new THREE.CylinderGeometry(0.05, 0.05, 0.8, 6), new THREE.MeshStandardMaterial({ color: 0x3D8B4F }), [0.1, cy + 1.15, 0], [0, 0, -0.3]);
    // candle
    addMesh(cake, new THREE.CylinderGeometry(0.14, 0.14, 1.3, 10), new THREE.MeshStandardMaterial({ color: 0x5EE7FF, roughness: 0.3 }), [0, cy + 1.2, 0]);
    const flameS = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xFFD23F, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
    flameS.position.set(0, cy + 2.1, 0); flameS.scale.set(1.8, 1.8, 1); cake.add(flameS);
    addMesh(cake, new THREE.ConeGeometry(0.16, 0.5, 8), new THREE.MeshBasicMaterial({ color: 0xFFE066, toneMapped: false }), [0, cy + 2.05, 0]);
    g.add(cake);
    anim.push({ obj: cake, fn: (t) => { flameS.scale.set(1.7 + Math.sin(t * 9) * 0.2, 1.9 + Math.cos(t * 7) * 0.25, 1); } });

    // scattered candy canes
    for (let i = 0; i < 5; i++) {
      const ang = -0.9 + i * 0.45;
      const x = Math.sin(ang) * 12.5, z = Math.cos(ang) * 10.5 - 1.5;
      if (z > 5) continue;
      const can = new THREE.Group(); can.position.set(x, 0, z); can.rotation.y = ang + rng() * 0.4;
      const cc = i % 2 ? 0xFF5C93 : 0x2FD9C5;
      addMesh(can, new THREE.CylinderGeometry(0.26, 0.26, 2.2, 12), new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.3 }), [0, 1.1, 0]);
      addMesh(can, new THREE.TorusGeometry(0.62, 0.25, 10, 18, Math.PI), new THREE.MeshStandardMaterial({ color: cc, roughness: 0.3 }), [0.62, 2.2, 0], [0, 0, 0]);
      addMesh(can, new THREE.TorusGeometry(0.63, 0.065, 6, 20), new THREE.MeshStandardMaterial({ color: cc, roughness: 0.3 }), [0, 0.6, 0], [Math.PI / 2, 0, 0], 1, false);
      addMesh(can, new THREE.TorusGeometry(0.63, 0.065, 6, 20), new THREE.MeshStandardMaterial({ color: cc, roughness: 0.3 }), [0, 1.5, 0], [Math.PI / 2, 0, 0], 1, false);
      g.add(can);
    }
  }

  // -------------------------------------------------------------------------
  // NEON HARBOR decor
  // -------------------------------------------------------------------------
  buildNeon(g, anim, rng) {
    // grid floor
    const grid = new THREE.GridHelper(200, 50, 0x22D3EE, 0xF472B6);
    grid.position.y = -0.58; grid.material.transparent = true; grid.material.opacity = 0.42; grid.material.depthWrite = false; g.add(grid);
    // a glowing runway road strip toward camera
    const roadMat = new THREE.MeshBasicMaterial({ color: 0x22D3EE, transparent: true, opacity: 0.75, toneMapped: false });
    for (let i = 0; i < 9; i++) {
      addMesh(g, new THREE.PlaneGeometry(0.5, 2.6), roadMat, [0, -0.55, 11 + i * 4.2], [-Math.PI / 2, 0, 0], 1, false);
    }
    for (const sx of [-1, 1]) addMesh(g, new THREE.PlaneGeometry(0.18, 60), new THREE.MeshBasicMaterial({ color: 0xF472B6, toneMapped: false, transparent: true, opacity: 0.8 }), [sx * 3.2, -0.54, 40], [-Math.PI / 2, 0, 0], 1, false);

    // skyline buildings
    const bCols = [0x17123F, 0x201861, 0x2A1D78, 0x1B1450, 0x2E1A6E];
    const winTexA = makeWindowTexture(0x1A1450, 0xFFD36E);
    const winTexB = makeWindowTexture(0x17123F, 0x38E8FF);
    const winTexC = makeWindowTexture(0x201861, 0xF472B6);
    const texes = [winTexA, winTexB, winTexC];
    for (let i = 0; i < 34; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (26 + rng() * 48) * (i % 3 === 0 ? 0.55 : 1);
      const z = -34 - rng() * 46;
      const w = 4.5 + rng() * 5, d = 4.5 + rng() * 4, h = 12 + rng() * 26;
      const tex = texes[i % 3].clone(); tex.needsUpdate = true; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(Math.max(1, Math.round(w / 3.2)), Math.max(1, Math.round(h / 4.2)));
      const mat = new THREE.MeshStandardMaterial({ color: bCols[i % bCols.length], map: tex, emissive: 0xFFFFFF, emissiveMap: tex, emissiveIntensity: 0.95, roughness: 0.4, metalness: 0.3 });
      const topMat = new THREE.MeshStandardMaterial({ color: 0x120E33, roughness: 0.5 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [mat, mat, topMat, topMat, mat, mat]);
      b.position.set(x, h / 2 - 0.6, z); b.rotation.y = side * 0.1 * rng(); g.add(b);
      // roof antenna + light
      if (rng() < 0.7) {
        addMesh(g, new THREE.CylinderGeometry(0.08, 0.08, 3 + rng() * 3, 5), new THREE.MeshStandardMaterial({ color: 0x2A2563 }), [x, h + 1.8, z], [0, 0, 0], 1, false);
        addMesh(g, new THREE.SphereGeometry(0.26, 8, 6), new THREE.MeshBasicMaterial({ color: rng() < 0.5 ? 0xFF5C93 : 0x38E8FF, toneMapped: false }), [x, h + 3.5 + rng(), z], [0, 0, 0], 1, false);
      }
    }
    // mid distance landmark towers (synthwave pylons)
    for (const sx of [-1, 1]) {
      const px = sx * 19, pz = -17;
      addMesh(g, new THREE.CylinderGeometry(1.1, 2.0, 12, 6), new THREE.MeshStandardMaterial({ color: 0x1B1554, roughness: 0.4, metalness: 0.4 }), [px, 5.6, pz]);
      addMesh(g, new THREE.TorusGeometry(1.45, 0.2, 8, 24), new THREE.MeshBasicMaterial({ color: sx < 0 ? 0x22D3EE : 0xF472B6, toneMapped: false }), [px, 11.4, pz], [Math.PI / 2, 0, 0], 1, false);
      addMesh(g, new THREE.SphereGeometry(0.85, 14, 10), new THREE.MeshBasicMaterial({ color: sx < 0 ? 0xFDE047 : 0x22D3EE, toneMapped: false }), [px, 12.5, pz], [0, 0, 0], 1, false);
      const beam = new THREE.Mesh(new THREE.ConeGeometry(3.6, 22, 16, 1, true), new THREE.MeshBasicMaterial({ color: sx < 0 ? 0x22D3EE : 0xF472B6, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      beam.position.set(px, 23, pz); g.add(beam);
    }
    // neon arch rings behind stage
    const archCols = [0x22D3EE, 0xF472B6, 0xFDE047];
    archCols.forEach((c, i) => {
      const t = new THREE.Mesh(new THREE.TorusGeometry(11.5 + i * 2.2, 0.13, 8, 80), new THREE.MeshBasicMaterial({ color: c, toneMapped: false, fog: false, transparent: true, opacity: 0.85 }));
      t.position.set(0, 3.0, -15 - i * 3.5); g.add(t);
    });
    // palms silhouettes
    const palmMat = new THREE.MeshStandardMaterial({ color: 0x14103E, roughness: 0.5, metalness: 0.3 });
    const palmDefs = [[-14.5, 2.5, -8, 0.3, 1.25], [15, 2, -9, -0.25, 1.4], [-26, 8, -14, 0.2, 1.0], [27, 9, -16, -0.15, 1.1]];
    palmDefs.forEach((d, pi) => {
      const pg = new THREE.Group(); pg.position.set(d[0], 0, d[1]); pg.rotation.z = d[3];
      let y = 0;
      for (let i = 0; i < 5; i++) {
        const seg = addMesh(pg, new THREE.CylinderGeometry(0.26 - i * 0.03, 0.34 - i * 0.03, 2.2, 8), palmMat, [Math.sin(i * 0.35) * d[4] * 0.5, y + 1.1, 0], [0, 0, -i * 0.16]);
        y += 2.0; addMesh(pg, new THREE.SphereGeometry(0.32 - i * 0.03, 8, 6), palmMat, [Math.sin(i * 0.35) * d[4] * 0.5, y, 0], [0, 0, 0], 1, false);
      }
      const topx = Math.sin(4 * 0.35) * d[4] * 0.5 - 0.5;
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * TAU;
        const leaf = addMesh(pg, new THREE.ConeGeometry(0.55, 4.6, 5), palmMat, [topx + Math.cos(a) * 1.7, y + 0.3 + Math.sin(a) * 0.35, Math.sin(a) * 1.7], [Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25], [0.55, 1, 0.22], false);
      }
      // neon ring at trunk base
      addMesh(pg, new THREE.TorusGeometry(0.9, 0.09, 6, 20), new THREE.MeshBasicMaterial({ color: pi % 2 ? 0xF472B6 : 0x22D3EE, toneMapped: false }), [0, 0.2, 0], [Math.PI / 2, 0, 0], 1, false);
      g.add(pg);
    });
    // floating neon wireframe ornaments orbiting
    const orbs = [];
    const shapeDefs = [[new THREE.OctahedronGeometry(1.1), 0x22D3EE, -11, 6.5, -3], [new THREE.TorusGeometry(1.2, 0.34, 8, 20), 0xF472B6, 11.5, 5.4, -2], [new THREE.IcosahedronGeometry(0.9, 0), 0xFDE047, -9.5, 3.4, 4.2], [new THREE.TorusKnotGeometry(0.75, 0.24, 48, 8), 0xA78BFA, 10, 7.2, 3.6]];
    shapeDefs.forEach((d, i) => {
      const m = new THREE.Mesh(d[0], new THREE.MeshBasicMaterial({ color: d[1], wireframe: true, toneMapped: false, transparent: true, opacity: 0.9 }));
      m.position.set(d[2], d[3], d[4]); g.add(m);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: d[1], transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.scale.set(4, 4, 1); m.add(glow);
      orbs.push({ m, base: [d[2], d[3], d[4]], ph: i * 1.6, i });
    });
    anim.push({
      obj: g, fn: (t) => {
        for (const o of orbs) {
          o.m.position.y = o.base[1] + Math.sin(t * 1.1 + o.ph) * 0.55;
          o.m.rotation.x = t * 0.4 + o.ph; o.m.rotation.y = t * 0.55 + o.ph;
        }
        grid.material.opacity = 0.36 + Math.sin(t * 1.2) * 0.06;
      },
    });
    // holographic billboard
    const bbTex = canvasTexture(512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#140F3F'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#22D3EE'; ctx.lineWidth = 8; ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.shadowColor = '#F472B6'; ctx.shadowBlur = 26; ctx.fillStyle = '#FDE047'; ctx.font = '900 92px Arial Black, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('KARTOON', w / 2, h / 2 - 28);
      ctx.shadowColor = '#22D3EE'; ctx.fillStyle = '#22D3EE'; ctx.font = '700 46px Arial, sans-serif';
      ctx.fillText('★ NEON HARBOR ★', w / 2, h / 2 + 62);
    });
    const bb = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), new THREE.MeshBasicMaterial({ map: bbTex, toneMapped: false, fog: false }));
    bb.position.set(0, 12.5, -26); g.add(bb);
    const bbGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xF472B6, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    bbGlow.position.set(0, 12.5, -26.5); bbGlow.scale.set(22, 14, 1); g.add(bbGlow);
  }

  // -------------------------------------------------------------------------
  // FROSTY PEAKS decor
  // -------------------------------------------------------------------------
  buildSnow(g, anim, rng) {
    // snow mounds
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.82, emissive: 0xBFE3FF, emissiveIntensity: 0.12 });
    const snowBlue = new THREE.MeshStandardMaterial({ color: 0xD6EEFF, roughness: 0.8 });
    const moundDefs = [[-24, -10, 14, 3.6], [26, -12, 16, 4.2], [-36, -34, 22, 6], [38, -36, 24, 7], [0, -46, 34, 8], [-14, -28, 12, 3], [18, -28, 13, 3.4], [48, 2, 15, 4], [-50, 6, 14, 3.5]];
    moundDefs.forEach((d, i) => addMesh(g, new THREE.SphereGeometry(d[2], 20, 14), i % 2 ? snowMat : snowBlue, [d[0], -d[2] * 0.62, d[1]], [0, 0, 0], [1, 0.62, 0.85], false));

    // mountain range
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x8CC2F2, roughness: 0.7, flatShading: true });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.65, flatShading: true, emissive: 0xCFE9FF, emissiveIntensity: 0.2 });
    const mtnDefs = [[-38, -62, 30, 46], [4, -78, 38, 58], [42, -66, 30, 48], [-68, -50, 24, 34], [72, -48, 24, 36], [-14, -58, 20, 30]];
    mtnDefs.forEach((d, i) => {
      const [x, z, r, h] = d;
      const m = addMesh(g, new THREE.ConeGeometry(r, h, 7), rockMat, [x, h / 2 - 1.5, z], [0, rng() * TAU, 0], [1, 1, 0.8], false);
      const cap = addMesh(g, new THREE.ConeGeometry(r * 0.5, h * 0.42, 7), capMat, [x, h - 1.5 - h * 0.21, z], [0, m.rotation.y, 0], [1, 1, 0.8], false);
      // snow shoulders
      addMesh(g, new THREE.ConeGeometry(r * 0.8, h * 0.25, 7), capMat, [x, h * 0.5, z], [0, m.rotation.y, 0], [1, 1, 0.82], false).visible = false;
    });

    // pine forest
    const pineDark = new THREE.MeshStandardMaterial({ color: 0x2C7C78, roughness: 0.75, flatShading: true });
    const pineMid = new THREE.MeshStandardMaterial({ color: 0x3C9B8C, roughness: 0.75, flatShading: true });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7A5540, roughness: 0.8 });
    const pineDefs = [[-15, -6, 1.5], [16.5, -8, 1.7], [-21, -13, 1.2], [23, -15, 1.3], [-11, -19, 1.4], [11, -21, 1.5], [-28, -4, 1.1], [29, -2, 1.25], [-19, 3, 0.9], [20, 4, 0.95], [-34, -22, 1.5], [36, -24, 1.6], [0, -27, 1.6]];
    pineDefs.forEach((d, i) => {
      const pg = new THREE.Group(); pg.position.set(d[0], 0, d[1]); pg.scale.setScalar(d[2]); pg.rotation.y = rng() * TAU;
      addMesh(pg, new THREE.CylinderGeometry(0.34, 0.46, 1.9, 8), trunkMat, [0, 0.95, 0]);
      const layers = [[2.5, 2.6, 2.4, pineDark], [1.95, 2.3, 3.7, pineMid], [1.35, 2.1, 5.0, pineDark], [0.8, 1.7, 6.2, pineMid]];
      layers.forEach((l, li) => {
        addMesh(pg, new THREE.ConeGeometry(l[0], l[1], 9), l[3], [0, l[2], 0]);
        // snow cap ring
        addMesh(pg, new THREE.ConeGeometry(l[0] * 0.72, l[1] * 0.45, 9), snowMat, [0, l[2] + l[1] * 0.3, 0], [0, 0, 0], 1, false);
      });
      g.add(pg);
    });

    // snowman at left foreground
    const sm = new THREE.Group(); sm.position.set(-11.2, 0, 5.4); sm.rotation.y = 0.5;
    addMesh(sm, new THREE.SphereGeometry(2.0, 20, 16), snowMat, [0, 1.7, 0]);
    addMesh(sm, new THREE.SphereGeometry(1.5, 20, 16), snowMat, [0, 4.2, 0]);
    addMesh(sm, new THREE.SphereGeometry(1.12, 20, 16), snowMat, [0, 6.1, 0]);
    // eyes & smile
    for (const sx of [-1, 1]) addMesh(sm, new THREE.SphereGeometry(0.13, 8, 8), new THREE.MeshStandardMaterial({ color: 0x22243A, roughness: 0.3 }), [sx * 0.38, 6.35, 0.98], [0, 0, 0], 1, false);
    for (let i = 0; i < 5; i++) addMesh(sm, new THREE.SphereGeometry(0.085, 8, 6), new THREE.MeshStandardMaterial({ color: 0x22243A }), [-0.36 + i * 0.18, 5.76 + Math.sin(i / 4 * Math.PI) * 0.12, 1.03 - Math.abs(i - 2) * 0.06], [0, 0, 0], 1, false);
    // carrot nose
    const nose = addMesh(sm, new THREE.ConeGeometry(0.2, 1.0, 10), new THREE.MeshStandardMaterial({ color: 0xFF8A3D, roughness: 0.5 }), [0, 6.12, 1.45], [Math.PI / 2, 0, 0]); 
    // scarf
    addMesh(sm, new THREE.TorusGeometry(1.05, 0.27, 10, 22), new THREE.MeshStandardMaterial({ color: 0xFF5C7A, roughness: 0.6 }), [0, 5.2, 0], [Math.PI / 2, 0, 0]);
    addMesh(sm, new RoundedBoxGeometry(0.5, 1.8, 0.22, 3, 0.08), new THREE.MeshStandardMaterial({ color: 0xFF5C7A, roughness: 0.6 }), [0.8, 4.3, 0.9], [0.2, 0, 0.16]);
    // twig arms
    for (const sx of [-1, 1]) {
      addMesh(sm, new THREE.CylinderGeometry(0.08, 0.1, 2.6, 6), new THREE.MeshStandardMaterial({ color: 0x7A5540 }), [sx * 2.0, 4.5, 0], [0, 0, sx * 1.0]);
      addMesh(sm, new THREE.CylinderGeometry(0.06, 0.07, 1.2, 6), new THREE.MeshStandardMaterial({ color: 0x7A5540 }), [sx * 2.9, 5.1, 0], [0, 0, sx * 0.3]);
    }
    // buttons
    for (const y of [3.9, 3.2, 2.5]) addMesh(sm, new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshStandardMaterial({ color: 0x22243A }), [0, y, 1.46 - Math.abs(y - 3.2) * 0.22], [0, 0, 0], 1, false);
    // top hat
    addMesh(sm, new THREE.CylinderGeometry(0.95, 0.95, 0.14, 20), new THREE.MeshStandardMaterial({ color: 0x282A4A, roughness: 0.5 }), [0, 7.16, 0]);
    addMesh(sm, new THREE.CylinderGeometry(0.62, 0.66, 1.25, 20), new THREE.MeshStandardMaterial({ color: 0x282A4A, roughness: 0.5 }), [0, 7.85, 0]);
    addMesh(sm, new THREE.CylinderGeometry(0.67, 0.67, 0.22, 20), new THREE.MeshStandardMaterial({ color: 0xFFD23F, roughness: 0.4 }), [0, 7.4, 0]);
    g.add(sm);

    // ice crystals at right
    const iceGroup = new THREE.Group(); iceGroup.position.set(12.5, 0, 4.2);
    const iceMat = new THREE.MeshPhysicalMaterial({ color: 0xA5E8FF, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.82, emissive: 0x58C7FF, emissiveIntensity: 0.55, clearcoat: 1, flatShading: true });
    const crystalDefs = [[0, 2.6, 0, 1.1, 5.4, 0, 0, 0], [-1.8, 1.6, 0.5, 0.8, 3.6, 0.8, 0, 0.35], [1.9, 1.4, -0.4, 0.75, 3.2, 0.4, 0, -0.4], [-0.6, 1.1, -1.6, 0.6, 2.6, -0.6, 0.2, 0.15], [1.0, 1.0, 1.3, 0.55, 2.4, 0.2, 0, -0.25]];
    crystalDefs.forEach((c) => {
      addMesh(iceGroup, new THREE.OctahedronGeometry(1, 0), iceMat, [c[0], c[1] + 0.4, c[2]], [c[5], c[6], c[7]], [c[3], c[4] * 0.5, c[3]]);
    });
    const iceGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x7DD3FC, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    iceGlow.position.set(0, 3, 0); iceGlow.scale.set(12, 10, 1); iceGroup.add(iceGlow);
    g.add(iceGroup);

    // cozy cabin far right
    const cabin = new THREE.Group(); cabin.position.set(26, 0, -15); cabin.rotation.y = -0.5;
    addMesh(cabin, new RoundedBoxGeometry(5.4, 3.6, 4.4, 3, 0.15), new THREE.MeshStandardMaterial({ color: 0x9C6B4E, roughness: 0.8 }), [0, 2.0, 0]);
    const roof = addMesh(cabin, new THREE.ConeGeometry(4.9, 2.9, 4), snowMat, [0, 5.2, 0], [0, Math.PI / 4, 0], [1.08, 1, 0.92]);
    const winMat = new THREE.MeshBasicMaterial({ color: 0xFFD36E, toneMapped: false });
    addMesh(cabin, new THREE.PlaneGeometry(1.3, 1.3), winMat, [1.2, 2.2, 2.23], [0, 0, 0], 1, false);
    addMesh(cabin, new THREE.PlaneGeometry(1.0, 1.3), winMat, [-1.5, 2.2, 2.23], [0, 0, 0], 1, false);
    addMesh(cabin, new THREE.PlaneGeometry(1.2, 2.0), new THREE.MeshStandardMaterial({ color: 0x5A3A2E, roughness: 0.7 }), [-0.1, 1.6, 2.23], [0, 0, 0], 1, false);
    addMesh(cabin, new THREE.BoxGeometry(1.1, 2.2, 1.1), new THREE.MeshStandardMaterial({ color: 0x8A8577, roughness: 0.8 }), [1.4, 5.4, -0.4]);
    const winGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xFFC46B, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    winGlow.position.set(0, 2.2, 2.6); winGlow.scale.set(5, 4, 1); cabin.add(winGlow);
    g.add(cabin);

    // falling snow
    const sc = 260; const spos = new Float32Array(sc * 3); const sdata = [];
    for (let i = 0; i < sc; i++) {
      sdata.push({ x: (rng() - 0.5) * 44, y: rng() * 20, z: -18 + rng() * 32, sp: 0.8 + rng() * 1.8, ph: rng() * TAU, amp: 0.4 + rng() * 1.2 });
      spos[i * 3] = sdata[i].x; spos[i * 3 + 1] = sdata[i].y; spos[i * 3 + 2] = sdata[i].z;
    }
    const sgeo = new THREE.BufferGeometry(); sgeo.setAttribute('position', new THREE.BufferAttribute(spos, 3));
    const snowPts = new THREE.Points(sgeo, new THREE.PointsMaterial({ size: 0.26, map: dotTexture(), color: 0xFFFFFF, transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true }));
    g.add(snowPts);
    anim.push({
      obj: snowPts, fn: (t, dt) => {
        const arr = sgeo.attributes.position.array;
        for (let i = 0; i < sc; i++) {
          const d = sdata[i];
          d.y -= d.sp * dt;
          if (d.y < -0.5) d.y = 19;
          arr[i * 3] = d.x + Math.sin(t * 0.6 + d.ph) * d.amp;
          arr[i * 3 + 1] = d.y; arr[i * 3 + 2] = d.z + Math.cos(t * 0.4 + d.ph) * 0.5;
        }
        sgeo.attributes.position.needsUpdate = true;
      },
    });
  }

  // -------------------------------------------------------------------------
  buildFloaters(g, anim, themeId, rng) {
    const th = THEMES[themeId];
    const cols = themeId === 'candy' ? [0xFF5C93, 0xFFD23F, 0x2FD9C5, 0x9B8CFF, 0xFF8FB8] : themeId === 'neon' ? [0x22D3EE, 0xF472B6, 0xFDE047, 0xA78BFA] : [0xFF6B8A, 0x7DD3FC, 0xC4B5FD, 0xFDE68A, 0xFFFFFF];
    const bdefs = [[-8.8, 5.6, -2.5, 1.05, 0], [9.2, 4.8, -1.6, 0.9, 1], [7.6, 7.2, -4.8, 0.8, 2], [-10.2, 3.8, -5.2, 0.75, 3], [-6.4, 8.6, -6.4, 0.7, 4], [10.6, 8.2, -6.8, 0.72, 1]];
    bdefs.forEach((d, i) => {
      const b = buildBalloon(cols[d[4] % cols.length]);
      b.position.set(d[0], d[1], d[2]); b.scale.setScalar(d[3]);
      g.add(b);
      anim.push({ obj: b, fn: (t) => { b.position.y = d[1] + Math.sin(t * 1.2 + i * 1.4) * 0.35; b.rotation.z = Math.sin(t * 0.9 + i) * 0.14; b.rotation.y = t * 0.25 + i; } });
    });
    // floating item box
    const box = buildItemBox(); box.position.set(-7.0, 3.2, 5.6); box.scale.setScalar(0.92); g.add(box);
    const box2 = buildItemBox(); box2.position.set(7.8, 5.8, -7.2); box2.scale.setScalar(0.8); g.add(box2);
    anim.push({ obj: box, fn: (t) => { box.position.y = 3.25 + Math.sin(t * 1.5) * 0.3; box.rotation.y = t * 0.6; box.userData.cube.rotation.x = t * 0.45; box.userData.cube.rotation.y = t * 0.3; box2.position.y = 5.9 + Math.sin(t * 1.3 + 2) * 0.3; box2.rotation.y = -t * 0.4; box2.userData.cube.rotation.x = t * 0.35; } });
    // mini balloons drifting up around stage front-sides
    for (let i = 0; i < 3; i++) {
      const b = buildBalloon(cols[i % cols.length]); const r = 9.8 + i * 0.8, a = 0.5 + i * 0.72;
      const bx = Math.sin(a) * r, bz = Math.cos(a) * r * 0.9 + 1.2;
      b.position.set(bx, 2.6 + i * 0.7, bz); b.scale.setScalar(0.62);
      g.add(b);
      anim.push({ obj: b, fn: (t) => { b.position.y = 2.8 + i * 0.7 + Math.sin(t * 1.4 + i * 2.1) * 0.3; b.rotation.z = Math.sin(t + i) * 0.16; } });
    }
  }

  makeStageTexture(themeId) {
    const th = THEMES[themeId];
    return canvasTexture(1024, 1024, (ctx, w, h) => {
      const cx = w / 2, cy = h / 2;
      const g = ctx.createRadialGradient(cx, cy, 30, cx, cy, w / 2);
      if (themeId === 'candy') { g.addColorStop(0, '#FFF8EC'); g.addColorStop(0.45, '#FFE9F1'); g.addColorStop(0.8, '#FFD9E6'); g.addColorStop(1, '#BCEFE0'); }
      else if (themeId === 'neon') { g.addColorStop(0, '#2A1E7A'); g.addColorStop(0.55, '#1B1556'); g.addColorStop(0.86, '#120E3D'); g.addColorStop(1, '#3A1B7A'); }
      else { g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.5, '#E3F3FF'); g.addColorStop(0.85, '#C4E5FF'); g.addColorStop(1, '#A9D8FF'); }
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // rays
      ctx.save(); ctx.translate(cx, cy);
      for (let i = 0; i < 20; i++) {
        const a = i / 20 * TAU;
        ctx.fillStyle = i % 2 === 0 ? (themeId === 'neon' ? 'rgba(94,231,255,0.08)' : 'rgba(255,255,255,0.45)') : (themeId === 'neon' ? 'rgba(244,114,182,0.06)' : 'rgba(255,214,235,0.28)');
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 500, Math.sin(a) * 500); ctx.lineTo(Math.cos(a + 0.314) * 500, Math.sin(a + 0.314) * 500); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      // rings
      const ringCols = themeId === 'neon' ? ['rgba(34,211,238,0.9)', 'rgba(244,114,182,0.8)', 'rgba(253,224,71,0.85)'] : themeId === 'candy' ? ['#FF7CAE', '#FFD23F', '#2FD9C5'] : ['#7DD3FC', '#C4B5FD', '#FFFFFF'];
      [[0.93, 26, 0], [0.82, 12, 1], [0.56, 9, 2], [0.3, 7, 0]].forEach((r) => {
        ctx.strokeStyle = ringCols[r[2]]; ctx.lineWidth = r[1];
        ctx.beginPath(); ctx.arc(cx, cy, w * 0.5 * r[0], 0, TAU); ctx.stroke();
      });
      // checker rim
      const n = 32, r0 = w * 0.5 * 0.955;
      for (let i = 0; i < n; i++) {
        const a0 = i / n * TAU, a1 = (i + 1) / n * TAU;
        ctx.fillStyle = i % 2 === 0 ? (themeId === 'neon' ? '#22D3EE' : '#1E2448') : '#FFFDF7';
        ctx.beginPath(); ctx.arc(cx, cy, r0, a0, a1); ctx.arc(cx, cy, w * 0.5 * 0.99, a1, a0, true); ctx.closePath(); ctx.fill();
      }
      // center star emblem
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-Math.PI / 2);
      const grd = ctx.createLinearGradient(-120, -120, 120, 120);
      if (themeId === 'candy') { grd.addColorStop(0, '#FFD23F'); grd.addColorStop(1, '#FF7CAE'); }
      else if (themeId === 'neon') { grd.addColorStop(0, '#FDE047'); grd.addColorStop(1, '#F472B6'); }
      else { grd.addColorStop(0, '#7DD3FC'); grd.addColorStop(1, '#C4B5FD'); }
      ctx.fillStyle = grd; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 16; ctx.lineJoin = 'round';
      star(ctx, 0, 0, 118, 52, 5); ctx.fill(); ctx.stroke();
      ctx.restore();
      // dots ring
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * TAU; ctx.fillStyle = ringCols[i % 3];
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * w * 0.5 * 0.67, cy + Math.sin(a) * w * 0.5 * 0.67, 11, 0, TAU); ctx.fill();
      }
    });
  }

  // =========================================================================
  // Per-frame update
  // =========================================================================
  update(dt, time) {
    dt = Math.min(dt, 0.05);
    this.time = time;
    this.introT = Math.min(1, this.introT + dt * 0.8);
    const set = this.themeId ? this.sets[this.themeId] : null;
    if (set) set.tick(time, dt);

    // kart idle animation
    if (this.rig) {
      const rig = this.rig;
      const pop = this.popT > 0 ? Math.sin(this.popT * Math.PI) : 0;
      if (this.popT > 0) this.popT = Math.max(0, this.popT - dt * 2.2);
      const bounce = pop * 0.28;
      const speedT = 0.6 + Math.sin(time * 1.6) * 0.12;
      rig.root.position.set(0, STAGE_Y + Math.abs(Math.sin(time * 2.2)) * 0.035 + bounce, 0);
      rig.root.rotation.y = 0.16 + Math.sin(time * 0.5) * 0.08;
      rig.tilt.rotation.z = Math.sin(time * 1.3) * 0.018;
      rig.tilt.rotation.x = -0.015 + Math.sin(time * 1.7 + 0.7) * 0.012;
      for (const w of rig.wheels) if (w.front) w.pivot.rotation.y = Math.sin(time * 0.9) * 0.22;
      rig.head.rotation.y = Math.sin(time * 0.7) * 0.28;
      rig.head.rotation.z = Math.sin(time * 1.4) * 0.05;
      if (rig.pelican) {
        rig.onUpdate({ wheelSpin: time * 5.5, night: 0.16, idx: 0, boostTime: 0, airborne: false }, dt, time, 0.22);
        rig.driver.rotation.y = Math.sin(time * 0.9 + 0.4) * 0.16;
      } else {
        rig.driver.position.y = 1.26 + Math.sin(time * 2.0) * 0.035;
        rig.flames.visible = true;
        rig.flames.children.forEach((g, i) => { g.scale.set(0.8, 0.8, 0.7 + Math.sin(time * 14 + i * 2.1) * 0.22 + pop * 1.6); });
        rig.driver.rotation.y = Math.sin(time * 0.9 + 0.4) * 0.12;
      }
      rig.scarfTails.forEach((tail, i) => { tail.rotation.x = 0.7 + Math.sin(time * 2.4 + i * 1.7) * 0.16; tail.rotation.z = Math.sin(time * 1.8 + i * 2.2) * 0.18; });
      if (rig.blob) { rig.blob.visible = true; rig.blob.material.opacity = 0.42; rig.blob.scale.set(1, 1, 1); rig.blob.position.y = 0.05; }
    }

    // camera composition
    const aspect = this.aspect;
    const portrait = aspect < 0.82;
    const compact = aspect < 1.15 && aspect >= 0.82;
    let cam, look, fov;
    const a = Math.sin(time * 0.16) * 0.22 + 0.1;
    const orbitY = Math.sin(time * 0.11) * 0.35;
    if (this.layout === 'title') {
      if (portrait) {
        fov = 46; look = new THREE.Vector3(0, 0.55, 0);
        cam = new THREE.Vector3(Math.sin(a) * 15.4, 4.0, Math.cos(a) * 15.4);
      } else {
        fov = 38; look = new THREE.Vector3(compact ? -2.5 : -3.6, 2.15, 0);
        cam = new THREE.Vector3((compact ? -1.2 : -2.0) + Math.sin(a) * 13.6, 4.35 + orbitY * 0.3, Math.cos(a) * 13.6);
      }
    } else if (this.layout === 'garage') {
      if (portrait) {
        fov = 46; look = new THREE.Vector3(0, 0.5, 0);
        cam = new THREE.Vector3(Math.sin(a) * 14.8, 3.9, Math.cos(a) * 14.8);
      } else {
        fov = 38; look = new THREE.Vector3(compact ? -2.6 : -3.8, 2.0, 0);
        cam = new THREE.Vector3((compact ? -1.4 : -2.4) + Math.sin(a) * 13.2, 4.15 + orbitY * 0.25, Math.cos(a) * 13.2);
      }
    } else {
      // guide / other overlays: centered behind translucent panel
      fov = 42; look = new THREE.Vector3(0, 2.2, 0);
      cam = new THREE.Vector3(Math.sin(a + time * 0.05) * 14.5, 4.6, Math.cos(a + time * 0.05) * 14.5);
    }
    // gentle intro push-in
    const k = 1 - Math.pow(1 - this.introT, 3);
    if (this.introT < 1) {
      cam = cam.clone();
      const back = (1 - k) * 2.5;
      const dir = cam.clone().sub(look).normalize();
      cam.addScaledVector(dir, back);
    }
    this.camPos.lerp(cam, 1 - Math.exp(-4.5 * dt));
    this.camTarget.lerp(look, 1 - Math.exp(-4.5 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
    // subtle handheld float
    this.camera.position.y += Math.sin(time * 0.7) * 0.06;
    this.camera.fov = fov; this.camera.aspect = aspect; this.camera.updateProjectionMatrix();
  }

  resize(aspect) {
    this.aspect = aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}