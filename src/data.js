// ============================================================================
//  KARTOON CUP · 卡趣大奖赛 — 数据与设计常量
// ============================================================================

export const COLORS = {
  ink: '#1C1B45',
  cream: '#FFF8EC',
  pink: '#FF5C93',
  yellow: '#FFD23F',
  cyan: '#28D7E5',
  purple: '#7B5CFF',
  green: '#3CD98B',
  orange: '#FF8A3D',
  blue: '#3B82F6',
};

export const DIFFICULTIES = {
  easy: {
    id: 'easy', name: '轻松', en: 'CHILL', stars: 1,
    desc: '对手会放慢节奏，适合熟悉赛道与漂移',
    aiSpeed: [0.84, 0.885], rubberUp: 1.025, rubberDown: 0.94,
    aiItemDelay: [1.8, 3.4], aiFireDelay: [2.4, 4.2], aiDrift: 0.3, aiPerfect: 0.25,
  },
  normal: {
    id: 'normal', name: '标准', en: 'STANDARD', stars: 2,
    desc: '旗鼓相当的对手，享受紧张刺激的攻防',
    aiSpeed: [0.90, 0.94], rubberUp: 1.04, rubberDown: 0.955,
    aiItemDelay: [1.0, 2.3], aiFireDelay: [1.6, 3.0], aiDrift: 0.62, aiPerfect: 0.5,
  },
  hard: {
    id: 'hard', name: '大师', en: 'MASTER', stars: 3,
    desc: '对手又稳又狠，只有掌握漂移才能登顶',
    aiSpeed: [0.97, 1.01], rubberUp: 1.045, rubberDown: 0.985,
    aiItemDelay: [0.6, 1.5], aiFireDelay: [1.0, 2.1], aiDrift: 0.9, aiPerfect: 0.8,
  },
};

export const MODES = {
  quick: {
    id: 'quick', name: '快速竞速', en: 'QUICK RACE', icon: 'bolt',
    tagline: '单场 3 圈极速对决', desc: '选一条赛道，和 5 位对手来一场说跑就跑的 3 圈竞速。',
    color: '#FF5C93',
  },
  gp: {
    id: 'gp', name: '大奖赛', en: 'GRAND PRIX', icon: 'trophy',
    tagline: '三站积分巡回赛', desc: '连续挑战三大主题赛道，按积分加冕卡趣杯总冠军。',
    color: '#FFB020',
  },
  time: {
    id: 'time', name: '极速计时', en: 'TIME TRIAL', icon: 'stopwatch',
    tagline: '独自刷圈挑战纪录', desc: '没有对手和道具，用最完美的漂移刷新你的最佳纪录。',
    color: '#28B8E8',
  },
  battle: {
    id: 'battle', name: '气球大乱斗', en: 'BALLOON BATTLE', icon: 'balloon',
    tagline: '击破气球活到最后', desc: '在主题竞技场里抢夺泡泡弹，击破对手的全部气球！',
    color: '#7B5CFF',
  },
  pelican: {
    id: 'pelican', name: '鹈鹕骑行', en: 'PELICAN RIDE', icon: 'bird',
    tagline: '彩蛋模式 · 从午后骑到星夜', desc: '一只鹈鹕，一辆单车，一群骑车的小伙伴。没有道具与漂移，只有一路从白天骑进星夜的浪漫比赛！',
    color: '#FFB020', egg: true,
  },
};

export const MODE_ORDER = ['quick', 'gp', 'time', 'battle', 'pelican'];

// ---------------------------------------------------------------------------
// Themes (visual worlds)
// ---------------------------------------------------------------------------
export const THEMES = {
  candy: {
    id: 'candy', name: '糖果海湾', en: 'CANDY COVE', no: '01',
    tagline: '在糖霜与彩虹之间，来一场甜蜜漂移',
    tags: ['均衡', '明快', '新手友好'], difficulty: 1,
    accent: '#FF5C93', accent2: '#FFD23F', accent3: '#2FD9C5', css: 'linear-gradient(135deg,#FFB3D1 0%,#FFE7A8 48%,#96EED8 100%)',
    sky: {
      top: '#2F9BFF', mid: '#A9E6FF', bottom: '#FFE9CE',
      sunColor: '#FFF6C9', sunDir: [-0.46, 0.58, 0.66], sunSize: 0.026, stars: 0.0,
    },
    fog: { color: '#C8F0FF', near: 165, far: 700 },
    ocean: { y: -5.1, color: '#49CBE3', deep: '#0E7FB8', accent: '#FFF3B0', rock: [0xFFC2D9, 0xFFE3EE, 0xF4A8C6], portal: '#FFE3EE', portalTrim: '#FF8FB5', inner: '#F3C8DA', lamp: '#FFF3C4', deck: '#FFF1E2', fascia: '#FF8FB5', pillar: '#FFE9DC' },
    hemi: { sky: '#E6F9FF', ground: '#FFD9B8', intensity: 1.05 },
    dir: { color: '#FFF2D2', intensity: 2.15, pos: [-95, 150, 85] },
    exposure: 1.03,
    bloom: { strength: 0.16, radius: 0.38, threshold: 0.9 },
    road: { base: '#6D6A9C', noise: '#807CB0', line: '#FFF7E8', dash: '#FFE06E', edge: '#FFA6CC' },
    curb: ['#FF5C93', '#FFF7E8'],
    terrain: ['#7DE3B4', '#9BE8A6', '#FFE39A', '#FFB6D5'],
    barrier: ['#FFF6E8', '#FF8FB5'], barrierTop: '#FFD23F', skirt: '#4CAF8B',
    minimap: '#FF7CAE', particle: 'confetti', music: 'candy',
    baseColor: '#7FE0C1',
    desc: '晴空、糖霜与巨大的甜甜圈——最适合第一次踩下油门的梦幻海湾。',
  },
  neon: {
    id: 'neon', name: '霓虹港湾', en: 'NEON HARBOR', no: '02',
    tagline: '穿过不夜霓虹，追逐粉紫色的晚风',
    tags: ['高速', '夜景', '进阶'], difficulty: 2,
    accent: '#22D3EE', accent2: '#F472B6', accent3: '#FDE047', css: 'linear-gradient(135deg,#241B5E 0%,#7B2CBF 46%,#FF6B9E 100%)',
    sky: {
      top: '#090728', mid: '#3D1F83', bottom: '#FF6E8F',
      sunColor: '#FFD36E', sunDir: [0.5, 0.085, -0.82], sunSize: 0.075, stars: 1.0,
    },
    fog: { color: '#2B1A5C', near: 130, far: 600 },
    ocean: { y: -5.0, color: '#111A5C', deep: '#050626', accent: '#22D3EE', rock: [0x3A2C86, 0x2A2466, 0x4B3A9E], portal: '#2A2466', portalTrim: '#22D3EE', inner: '#231E5C', lamp: '#7DF3FF', deck: '#242154', fascia: '#22D3EE', pillar: '#2B2569' },
    hemi: { sky: '#8C7BFF', ground: '#FF5C9E', intensity: 0.9 },
    dir: { color: '#A9D9FF', intensity: 1.35, pos: [85, 110, -70] },
    exposure: 1.08,
    bloom: { strength: 0.52, radius: 0.55, threshold: 0.68 },
    road: { base: '#1C1948', noise: '#29245F', line: '#38E8FF', dash: '#FF6FB7', edge: '#22D3EE' },
    curb: ['#22D3EE', '#F472B6'],
    terrain: ['#2A2563', '#352C7C', '#26225A', '#3E2E88'],
    barrier: ['#15133C', '#211A56'], barrierTop: '#22D3EE', skirt: '#141033',
    minimap: '#38E8FF', particle: 'motes', music: 'neon',
    baseColor: '#0E0B2C',
    desc: '夕阳沉入霓虹海，棕榈与全息广告牌从耳畔呼啸而过。',
  },
  snow: {
    id: 'snow', name: '云端雪峰', en: 'FROSTY PEAKS', no: '03',
    tagline: '冲向极光之巅，在冰雪回旋中甩尾',
    tags: ['起伏', '雪景', '挑战'], difficulty: 3,
    accent: '#7DD3FC', accent2: '#C4B5FD', accent3: '#FDE68A', css: 'linear-gradient(135deg,#2563EB 0%,#93C5FD 50%,#FFE4E6 100%)',
    sky: {
      top: '#1F55C9', mid: '#8FD5FF', bottom: '#FFE6D6',
      sunColor: '#FFF8E6', sunDir: [0.42, 0.3, 0.85], sunSize: 0.032, stars: 0.28,
    },
    fog: { color: '#D4EBFF', near: 155, far: 720 },
    ocean: { y: -5.0, color: '#8FD2F0', deep: '#2E7FBF', accent: '#FFFFFF', rock: [0x7BA8E0, 0x9FC4EC, 0x6D9BD8], portal: '#9CC3EE', portalTrim: '#7DD3FC', inner: '#5E8AC9', lamp: '#CFF4FF', deck: '#E8F6FF', fascia: '#9FD8FF', pillar: '#CFE7FA' },
    hemi: { sky: '#D7EEFF', ground: '#F5FAFF', intensity: 1.18 },
    dir: { color: '#FFF4E0', intensity: 2.0, pos: [70, 150, 110] },
    exposure: 1.0,
    bloom: { strength: 0.17, radius: 0.38, threshold: 0.88 },
    road: { base: '#6A84B8', noise: '#7D96C7', line: '#F4FBFF', dash: '#FFE66D', edge: '#A5E8FF' },
    curb: ['#3B9CFF', '#FFFFFF'],
    terrain: ['#F4FBFF', '#DCEFFF', '#C8E5FF', '#FFFFFF'],
    barrier: ['#DDF4FF', '#9FD8FF'], barrierTop: '#7DD3FC', skirt: '#7AA6D8',
    minimap: '#A5E4FF', particle: 'snow', music: 'snow',
    baseColor: '#E8F5FF',
    desc: '极光在雪山之上流动，高低起伏的雪道考验每一次入弯。',
  },
};
export const THEME_ORDER = ['candy', 'neon', 'snow'];

// ---------------------------------------------------------------------------
// Tracks — each theme ships three independent hand-tuned layouts (std/long/mega)
// ---------------------------------------------------------------------------
export const TRACK_SIZES = {
  std:  { id: 'std',  name: '标准', en: 'STANDARD', meters: 1200, mul: 1, tag: '约 1.2 km', desc: '经典童话环线 · 大直道 + 发卡弯 + S 弯 · 3 圈轻松开跑' },
  long: { id: 'long', name: '加长', en: 'EXTENDED', meters: 2400, mul: 2, tag: '约 2.4 km', desc: '独立加长布局 · 双直道 + 深发卡弯 · 3 圈耐力赛' },
  mega: { id: 'mega', name: '超长', en: 'MARATHON', meters: 3600, mul: 3, tag: '约 3.6 km', desc: '独立 3.6 km 超级环线 · 超长直道 + 连续弯道组合 · 3 圈马拉松' },
};
export const TRACK_SIZE_ORDER = ['std', 'long', 'mega'];

// Build polar control points from compact layout blocks:
//   ['S', halfDeg, radius] -> 3 collinear points forming a straight tangent (consumes 3*halfDeg deg)
//   ['P', gapDeg, radius]  -> a polar control point; all P gaps are scaled to close the 360-degree loop
export function buildPolarLayout(blocks) {
  let pGap = 0, sGap = 0;
  for (const b of blocks) { if (b[0] === 'P') pGap += b[1]; else sGap += 4 * b[1]; }
  const k = (360 - sGap) / Math.max(1e-6, pGap);
  let ang = 0; const angles = [], radii = [];
  for (const b of blocks) {
    if (b[0] === 'P') { angles.push(ang); radii.push(b[2]); ang += b[1] * k; }
    else {
      const d = b[1], r = b[2], dk = d * Math.PI / 180, re = r / Math.cos(dk);
      angles.push(ang, ang + d, ang + 2 * d); radii.push(re, r, re); ang += 3 * d;
    }
  }
  return { angles, radii };
}

// Each theme has THREE hand-tuned independent layouts (std / long / mega) — not scaled copies.
// Features (zones / pads / item rows / jump) are positioned per layout in path-fraction coordinates.
export const TRACK_DEFS = {
  candy: {
    theme: 'candy',
    heights: [0,2,7,11,14,18,17,11,6,5,13,16,15,6],
    width: 8.6,
    layouts: {
      std: {
        blocks: [['S',12,205],['P',26,223],['P',24,201],['P',18,173],['P',15,148],['P',14,122],['P',14,116],['P',14,131],['P',16,158],['P',20,184],['S',11,182],['P',22,190],['P',20,169],['P',17,141],['P',15,122],['P',15,118],['P',16,135],['P',18,163],['P',22,193],['P',22,210],['P',20,193]],
        shiftFrac: 0.0375,
        zones: {
          tunnel: { f0: 0.09, f1: 0.195, name: '彩虹隧道', en: 'RAINBOW TUNNEL' },
          bridge: { f0: 0.81, f1: 0.93, gap: 18, name: '糖霜高架', en: 'FROSTING VIADUCT' },
        },
        boostPads: [{ f: 0.304, lat: 2.8 },{ f: 0.408, lat: -2.8 },{ f: 0.676, lat: 2.5 }],
        itemRows: [0.06, 0.252, 0.588],
        jumpFrac: 0.459,
      },
      long: {
        blocks: [['S',13,363],['P',16,370],['P',14,314],['P',12,233],['P',14,180],['P',16,165],['P',16,190],['P',12,245],['P',14,331],['P',14,370],['P',12,297],['P',12,333],['P',14,382],['S',13,355],['P',14,392],['P',12,331],['P',12,274],['P',12,257],['P',12,312],['P',14,380],['P',16,412],['P',14,390]],
        shiftFrac: 0.0358,
        zones: {
          tunnel: { f0: 0.465, f1: 0.55, name: '彩虹隧道', en: 'RAINBOW TUNNEL' },
          bridge: { f0: 0.83, f1: 0.93, gap: 18, name: '糖霜高架', en: 'FROSTING VIADUCT' },
        },
        boostPads: [{ f: 0.1, lat: 2.8 },{ f: 0.364, lat: -2.8 },{ f: 0.58, lat: 2.5 },{ f: 0.748, lat: -2.5 }],
        itemRows: [0.06, 0.148, 0.424, 0.716],
        jumpFrac: 0.642,
      },
      mega: {
        blocks: [['S',15,497],['P',14,564],['P',12,492],['P',10,379],['P',10,292],['P',14,228],['P',18,195],['P',18,203],['P',14,264],['P',12,359],['P',12,482],['P',10,405],['P',10,456],['P',12,559],['P',12,589],['S',13,477],['P',12,538],['P',10,456],['P',10,338],['P',12,279],['P',10,318],['P',12,456],['P',12,548],['P',12,600],['P',12,554],['P',12,513]],
        shiftFrac: 0.0383,
        zones: {
          tunnel: { f0: 0.242, f1: 0.312, name: '彩虹隧道', en: 'RAINBOW TUNNEL' },
          bridge: { f0: 0.845, f1: 0.93, gap: 18, name: '糖霜高架', en: 'FROSTING VIADUCT' },
        },
        boostPads: [{ f: 0.176, lat: 2.8 },{ f: 0.38, lat: -2.8 },{ f: 0.472, lat: 2.5 },{ f: 0.644, lat: -2.5 },{ f: 0.792, lat: 1.9 }],
        itemRows: [0.06, 0.144, 0.346, 0.564, 0.762],
        jumpFrac: 0.527,
      },
    },
    medals: [39,53,71],
    medals_long: [89,103,121],
    medals_mega: [135,149,167],
  },
  neon: {
    theme: 'neon',
    heights: [0,1,3,5,6,4,2,1,0,2,4,9,13,14,7],
    width: 8.3,
    layouts: {
      std: {
        blocks: [['S',13,190],['P',20,208],['P',18,186],['P',16,160],['P',12,138],['P',12,120],['P',12,122],['P',13,140],['P',16,178],['S',11,175],['P',16,182],['P',13,158],['P',12,136],['P',11,126],['P',11,128],['P',12,144],['P',14,172],['P',20,200],['P',20,214],['P',20,196],['P',24,190]],
        shiftFrac: 0.0392,
        zones: {
          tunnel: { f0: 0.107, f1: 0.212, name: '霓虹隧道', en: 'NEON TUNNEL' },
          bridge: { f0: 0.81, f1: 0.93, gap: 19, name: '星港大桥', en: 'STARPORT BRIDGE' },
        },
        boostPads: [{ f: 0.28, lat: 2.8 },{ f: 0.484, lat: -2.8 },{ f: 0.768, lat: 2.5 }],
        itemRows: [0.06, 0.25, 0.536],
        jumpFrac: 0.407,
      },
      long: {
        blocks: [['S',14,391],['P',16,417],['P',14,381],['P',12,299],['P',11,216],['P',12,192],['P',13,183],['P',12,202],['P',12,252],['P',14,367],['P',12,358],['S',12,361],['P',14,379],['P',12,319],['P',12,345],['P',12,288],['P',11,211],['P',12,187],['P',12,179],['P',12,198],['P',12,245],['P',14,309],['P',14,361],['P',14,400]],
        shiftFrac: 0.0417,
        zones: {
          tunnel: { f0: 0.257, f1: 0.342, name: '霓虹隧道', en: 'NEON TUNNEL' },
          bridge: { f0: 0.83, f1: 0.93, gap: 19, name: '星港大桥', en: 'STARPORT BRIDGE' },
        },
        boostPads: [{ f: 0.2, lat: 2.8 },{ f: 0.488, lat: -2.8 },{ f: 0.64, lat: 2.5 },{ f: 0.748, lat: -2.5 }],
        itemRows: [0.06, 0.16, 0.396, 0.716],
        jumpFrac: 0.457,
      },
      mega: {
        blocks: [['S',13,526],['P',16,565],['P',14,510],['P',12,355],['P',11,257],['P',12,213],['P',13,203],['P',12,224],['P',12,280],['P',13,359],['P',13,521],['S',12,515],['P',13,528],['P',12,378],['P',11,308],['P',11,280],['P',12,369],['P',13,526],['S',11,510],['P',12,493],['P',12,387],['P',12,504],['P',13,528]],
        shiftFrac: 0.0358,
        zones: {
          tunnel: { f0: 0.24, f1: 0.31, name: '霓虹隧道', en: 'NEON TUNNEL' },
          bridge: { f0: 0.845, f1: 0.93, gap: 19, name: '星港大桥', en: 'STARPORT BRIDGE' },
        },
        boostPads: [{ f: 0.18, lat: 2.8 },{ f: 0.384, lat: -2.8 },{ f: 0.592, lat: 2.5 },{ f: 0.688, lat: -2.5 },{ f: 0.796, lat: 1.9 }],
        itemRows: [0.06, 0.14, 0.354, 0.56, 0.754],
        jumpFrac: 0.499,
      },
    },
    medals: [44,58,76],
    medals_long: [89,103,121],
    medals_mega: [141,155,173],
  },
  snow: {
    theme: 'snow',
    heights: [0,5,12,19,24,21,14,8,7,10,14,16,15,10,4],
    width: 8.0,
    layouts: {
      std: {
        blocks: [['S',11,188],['P',18,192],['P',14,168],['P',12,134],['P',12,112],['P',12,118],['P',13,142],['P',16,176],['P',14,196],['S',12,188],['P',14,200],['P',13,182],['P',12,158],['P',12,136],['P',12,128],['P',12,146],['P',14,176],['P',16,202],['P',16,206],['P',16,192],['P',14,184]],
        shiftFrac: 0.0317,
        zones: {
          tunnel: { f0: 0.348, f1: 0.453, name: '雪峰隧道', en: 'FROST PEAK TUNNEL' },
          bridge: { f0: 0.81, f1: 0.93, gap: 18, name: '云端冰桥', en: 'CLOUD ICE BRIDGE' },
        },
        boostPads: [{ f: 0.244, lat: 2.8 },{ f: 0.644, lat: -2.8 },{ f: 0.748, lat: 2.5 }],
        itemRows: [0.072, 0.148, 0.504],
        jumpFrac: 0.565,
      },
      long: {
        blocks: [['S',13,353],['P',16,395],['P',14,351],['P',12,220],['P',12,174],['P',14,150],['P',13,158],['P',13,196],['P',13,244],['P',14,372],['S',12,365],['P',14,381],['P',12,254],['P',11,206],['P',12,180],['P',13,196],['P',13,248],['P',14,372],['P',14,411],['P',14,435],['P',14,410]],
        shiftFrac: 0.035,
        zones: {
          tunnel: { f0: 0.133, f1: 0.218, name: '雪峰隧道', en: 'FROST PEAK TUNNEL' },
          bridge: { f0: 0.83, f1: 0.93, gap: 18, name: '云端冰桥', en: 'CLOUD ICE BRIDGE' },
        },
        boostPads: [{ f: 0.28, lat: 2.8 },{ f: 0.388, lat: -2.8 },{ f: 0.528, lat: 2.5 },{ f: 0.76, lat: -2.5 }],
        itemRows: [0.096, 0.25, 0.42, 0.68],
        jumpFrac: 0.558,
      },
      mega: {
        blocks: [['S',14,547],['P',14,586],['P',12,498],['P',10,381],['P',10,264],['P',9,186],['P',9,160],['P',10,166],['P',10,207],['P',10,303],['P',11,430],['P',12,542],['S',13,552],['P',12,567],['P',11,469],['P',10,361],['P',9,264],['P',9,181],['P',10,149],['P',10,158],['P',10,200],['P',10,303],['P',11,420],['P',11,547],['P',12,596],['P',12,576]],
        shiftFrac: 0.0392,
        zones: {
          tunnel: { f0: 0.413, f1: 0.483, name: '雪峰隧道', en: 'FROST PEAK TUNNEL' },
          bridge: { f0: 0.845, f1: 0.93, gap: 18, name: '云端冰桥', en: 'CLOUD ICE BRIDGE' },
        },
        boostPads: [{ f: 0.192, lat: 2.8 },{ f: 0.296, lat: -2.8 },{ f: 0.576, lat: 2.5 },{ f: 0.724, lat: -2.5 },{ f: 0.816, lat: 1.9 }],
        itemRows: [0.06, 0.14, 0.338, 0.544, 0.758],
        jumpFrac: 0.693,
      },
    },
    medals: [39,53,71],
    medals_long: [90,104,122],
    medals_mega: [132,146,164],
  },
};

export function medalsFor(themeId, sizeId = 'std') {
  const d = TRACK_DEFS[themeId];
  if (!d) return [100, 120, 140];
  if (sizeId === 'std' || !d['medals_' + sizeId]) {
    if (sizeId === 'std') return d.medals;
    const mul = TRACK_SIZES[sizeId] ? TRACK_SIZES[sizeId].mul : 1;
    return d.medals.map(v => Math.round(v * mul));
  }
  return d['medals_' + sizeId];
}


// Easter-egg rider for the pelican bicycle mode
export const PELICAN_RIDER = {
  id: 'pelican', name: '鹈鹕骑士', en: 'PELICAN', role: '彩蛋车手', species: 'pelican', number: '00',
  desc: '一只骑着单车、篮子里装着鱼的鹈鹕，从午后一路骑进星夜。',
  stats: { speed: 3, accel: 3, handling: 4, weight: 2 },
  body: 0xFFB020, body2: 0xFF7A45, accent: 0x22B8CF, suit: 0x22B8CF, scarf: 0xFF5C93,
  fur: 0xFFFFFF, fur2: 0xFFE9C8, nose: 0xFF9F1C, ui: '#FFB020', ui2: '#FF7A45',
};

export const GP_POINTS = [10, 7, 5, 3, 2, 1];

// ---------------------------------------------------------------------------
// Characters / Karts
// ---------------------------------------------------------------------------
export const CHARACTERS = [
  {
    id: 'cat', name: '阿橘', en: 'MILO', role: '全能新星', species: 'cat', number: '07',
    desc: '均衡的四维属性，无论直道还是弯道都游刃有余。',
    stats: { speed: 3, accel: 3, handling: 3, weight: 3 },
    body: 0xFF9A3C, body2: 0xFFD166, accent: 0x1FB8C9, suit: 0x1FB8C9, scarf: 0x1FB8C9,
    fur: 0xFFA94D, fur2: 0xFFE8C7, nose: 0xFF7B8A, ui: '#FF9A3C', ui2: '#FFD166',
  },
  {
    id: 'bunny', name: '薄荷', en: 'MINT', role: '弯道兔兔', species: 'bunny', number: '23',
    desc: '轻巧车身与迅猛起步，让你在第一个弯就抢占先机。',
    stats: { speed: 2, accel: 5, handling: 4, weight: 2 },
    body: 0x35D6AE, body2: 0xFFF6DC, accent: 0xFF6B9E, suit: 0xFF6B9E, scarf: 0xFF6B9E,
    fur: 0xFFF1E0, fur2: 0xFFD3DD, nose: 0xFF8FA8, ui: '#35D6AE', ui2: '#FF6B9E',
  },
  {
    id: 'frog', name: '跳跳', en: 'HOP', role: '操控大师', species: 'frog', number: '11',
    desc: '精准的转向手感，连续弯道也能走出完美线路。',
    stats: { speed: 3, accel: 4, handling: 5, weight: 2 },
    body: 0x8CD44E, body2: 0x2F6FED, accent: 0xFFD23F, suit: 0x2F6FED, scarf: 0xFFD23F,
    fur: 0x86D957, fur2: 0xDFFFB8, nose: 0x3F8C3A, ui: '#8CD44E', ui2: '#2F6FED',
  },
  {
    id: 'dog', name: '豆柴', en: 'BOLT', role: '直线之王', species: 'dog', number: '01',
    desc: '极速上限最高，适合在长直道和涡轮加速中一骑绝尘。',
    stats: { speed: 5, accel: 2, handling: 2, weight: 4 },
    body: 0xFF5D5D, body2: 0xFFE066, accent: 0x1E88E5, suit: 0x1E88E5, scarf: 0x1E88E5,
    fur: 0xE8A25C, fur2: 0xFFF0D8, nose: 0x3B2A2A, ui: '#FF5D5D', ui2: '#FFE066',
  },
  {
    id: 'panda', name: '团子', en: 'MOCHI', role: '重量担当', species: 'panda', number: '88',
    desc: '敦实耐撞，过弯稳如泰山，对抗中从不吃亏。',
    stats: { speed: 4, accel: 2, handling: 2, weight: 5 },
    body: 0x8B5CF6, body2: 0x34D399, accent: 0x34D399, suit: 0x34D399, scarf: 0x34D399,
    fur: 0xFFFFFF, fur2: 0x2B2445, nose: 0xFF8FA8, ui: '#8B5CF6', ui2: '#34D399',
  },
  {
    id: 'penguin', name: '波波', en: 'PIP', role: '漂移高手', species: 'penguin', number: '66',
    desc: '漂移蓄力更快，松开漂移的瞬间化身冰上闪电。',
    stats: { speed: 3, accel: 3, handling: 4, weight: 3 }, driftMul: 1.28,
    body: 0x38BDF8, body2: 0xFB7185, accent: 0xFB7185, suit: 0xFB7185, scarf: 0xFB7185,
    fur: 0x2B335E, fur2: 0xFFFFFF, nose: 0xFFB703, ui: '#38BDF8', ui2: '#FB7185',
  },
];

export const STAT_LABELS = [
  { key: 'speed', name: '极速', en: 'SPEED' },
  { key: 'accel', name: '加速', en: 'ACCEL' },
  { key: 'handling', name: '操控', en: 'HANDLING' },
  { key: 'weight', name: '对抗', en: 'WEIGHT' },
];

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------
export const ITEMS = {
  turbo: { id: 'turbo', name: '涡轮加速', en: 'TURBO', color: '#FF8A3D', icon: 'turbo', desc: '瞬间喷射，短时间大幅提速' },
  rocket: { id: 'rocket', name: '追踪导弹', en: 'HOMING ROCKET', color: '#FF4D6D', icon: 'rocket', desc: '锁定前一名对手，命中后让其打转' },
  banana: { id: 'banana', name: '香蕉皮', en: 'BANANA', color: '#FFD23F', icon: 'banana', desc: '丢在身后，碰到的人会打滑' },
  shield: { id: 'shield', name: '泡泡护盾', en: 'SHIELD', color: '#38BDF8', icon: 'shield', desc: '抵挡一次攻击，持续 8 秒' },
  bubble: { id: 'bubble', name: '追踪泡泡', en: 'HOMING BUBBLE', color: '#A78BFA', icon: 'bubble', desc: '自动追踪最近的对手，击破一个气球' },
};

export const ITEM_ROULETTE = ['turbo', 'rocket', 'banana', 'shield'];

export const ITEM_TABLE = [
  // rank 1 .. 6
  { turbo: 0.18, rocket: 0.00, banana: 0.46, shield: 0.36 },
  { turbo: 0.26, rocket: 0.18, banana: 0.30, shield: 0.26 },
  { turbo: 0.32, rocket: 0.34, banana: 0.15, shield: 0.19 },
  { turbo: 0.36, rocket: 0.42, banana: 0.07, shield: 0.15 },
  { turbo: 0.38, rocket: 0.45, banana: 0.04, shield: 0.13 },
  { turbo: 0.40, rocket: 0.44, banana: 0.03, shield: 0.13 },
];

export function rollItem(rank, total, rng = Math.random) {
  const row = ITEM_TABLE[Math.max(0, Math.min(5, rank - 1))];
  let r = rng();
  for (const k of ITEM_ROULETTE) {
    r -= row[k];
    if (r <= 0) return k;
  }
  return 'turbo';
}

// ---------------------------------------------------------------------------
// Kart performance from stats
// ---------------------------------------------------------------------------
export function kartPerformance(character) {
  const s = character.stats;
  return {
    topSpeed: 43.8 * (0.938 + s.speed * 0.0248),       // ~42.0 .. 45.9
    accel: 26.0 * (0.80 + s.accel * 0.08),             // 24.3 .. 31.2
    turnRate: 2.28 * (0.83 + s.handling * 0.066),      // 2.18 .. 2.58
    weight: 0.76 + s.weight * 0.095,                   // 0.95 .. 1.24
    driftMul: character.driftMul || 1.0,
  };
}

// Race modes run on a 300 km/h scale: 1 km/h = 1/3.4 m/s, throttle caps at MAX_SPEED.
export const SPEED_SCALE = 1.923;
export const MAX_SPEED = 300 / 3.4; // 88.235 m/s
export function racePerformance(character) {
  const p = kartPerformance(character);
  return {
    ...p,
    topSpeed: Math.min(MAX_SPEED, p.topSpeed * SPEED_SCALE),
    accel: p.accel * SPEED_SCALE,
    turnRate: p.turnRate * SPEED_SCALE,
  };
}

// ---------------------------------------------------------------------------
// Small shared math helpers
// ---------------------------------------------------------------------------
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const TAU = Math.PI * 2;

export function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}
export function angleDiff(target, current) {
  return wrapAngle(target - current);
}
export function dampAngle(a, b, lambda, dt) {
  return a + angleDiff(b, a) * (1 - Math.exp(-lambda * dt));
}
export function mod(n, m) { return ((n % m) + m) % m; }
export function formatTime(sec) {
  if (sec == null || !isFinite(sec)) return '--:--.--';
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${String(m).padStart(2, '0')}:${r.toFixed(2).padStart(5, '0')}`;
}
export function formatGap(sec) {
  if (sec == null || !isFinite(sec)) return '--';
  return `+${Math.max(0, sec).toFixed(2)}s`;
}
export function pad(n, l = 2) { return String(n).padStart(l, '0'); }

// deterministic pseudo random for consistent decor
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}