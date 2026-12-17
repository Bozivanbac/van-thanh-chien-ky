export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;
export const PLAYER_FACTION = 'player';
export const BOT_FACTIONS = ['bot_ember', 'bot_iris', 'bot_azure', 'bot_jade', 'bot_ash', 'bot_sand'];
export const BOT_LABELS = {
  bot_ember: 'Hỏa',
  bot_iris: 'Tím',
  bot_azure: 'Lam',
  bot_jade: 'Lục',
  bot_ash: 'Tro',
  bot_sand: 'Cát',
  neutral: 'Trung Lập'
};
export const STARTING_CITY_IDS = {
  player: 'city_40'
};

export const SUPPLY_TROOP_LIMIT = 100;
export const MAX_FARM_LEVEL = 10;
export const MAX_CITY_LEVEL = 100;
export const WORKER_CREW_SIZE = 1;
export const GATHER_RADIUS_MAP_UNITS = 340;
export const MIN_GARRISON_KEEP = 2;

const FACTION_PALETTE = {
  player: '#489cff',
  bot_ember: '#e56852',
  bot_iris: '#ae7bea',
  bot_azure: '#49c1cc',
  bot_jade: '#6ec46f',
  bot_ash: '#d48b3f',
  bot_sand: '#e2cf69',
  neutral: '#c9ad72'
};

const FACTION_CONFIG_KEYS = {
  player: 'playerColor',
  bot_ember: 'botEmberColor',
  bot_iris: 'botIrisColor',
  bot_azure: 'botAzureColor',
  bot_jade: 'botJadeColor',
  bot_ash: 'botAshColor',
  bot_sand: 'botSandColor',
  neutral: 'neutralColor'
};

export function ownerColor(factionId, config) {
  if (!factionId) return config?.neutralColor || FACTION_PALETTE.neutral;
  const cfgKey = FACTION_CONFIG_KEYS[factionId];
  const custom = (cfgKey && config?.[cfgKey]) || config?.factions?.[factionId]?.color || config?.colors?.[factionId];
  return custom || FACTION_PALETTE[factionId] || FACTION_PALETTE.neutral;
}

export function ownerLabel(factionId) {
  if (factionId === PLAYER_FACTION) return 'THÀNH CỦA BẠN';
  if (!factionId || factionId === 'neutral') return 'THÀNH TRUNG LẬP';
  return `PHE ${BOT_LABELS[factionId]?.toUpperCase() || factionId.toUpperCase()}`;
}

export const WORLD_SCALE = 0.019;

export function worldPosition(entity) {
  const rawX = Number(entity?.x ?? 0);
  const rawY = Number(entity?.y ?? 0);
  return { x: rawX * WORLD_SCALE, z: rawY * WORLD_SCALE };
}

export function mapPosition(vec3) {
  const x = Math.max(-1800, Math.min(1800, Math.round(vec3.x / WORLD_SCALE)));
  const y = Math.max(-1800, Math.min(1800, Math.round(vec3.z / WORLD_SCALE)));
  return { x, y };
}

export function getCityTroopCap(city) {
  const lvl = Math.max(1, Math.floor(city?.level || 1));
  const bLvl = Math.max(1, Math.floor(city?.barracksLevel || 1));
  return 120 + (lvl - 1) * 25 + (bLvl - 1) * 35;
}

export function getCityGoldCap(city) {
  const lvl = Math.max(1, Math.floor(city?.level || 1));
  const fLvl = Math.max(0, Math.floor(city?.farmLevel || 0));
  return 430 + (lvl - 1) * 140 + fLvl * 120;
}

export function getFactionTotalGoldCap(state, factionId) {
  let total = 0;
  for (const city of state.territories || []) {
    if (city.owner === factionId) total += getCityGoldCap(city);
  }
  return Math.max(430, total);
}

export function getFactionTotalTroopCap(state, factionId) {
  let total = 0;
  for (const city of state.territories || []) {
    if (city.owner === factionId) total += getCityTroopCap(city);
  }
  return total;
}

// Balanced RTS troop regeneration: Base 2.0 troops/sec at Lv1, scaling with city & barracks level.
// Even if food runs low, cities still regenerate at 50% speed (1.0/s) so armies never permanently stall.
export function getCityTroopRegenRate(city, hasFood = true) {
  if (!city || city.owner === 'neutral') return 0;
  const lvl = Math.max(1, Math.floor(city?.level || 1));
  const bLvl = Math.max(1, Math.floor(city?.barracksLevel || 1));
  const base = 2.0 + (lvl - 1) * 0.4 + (bLvl - 1) * 0.5;
  return hasFood ? base : base * 0.5;
}

export function getCityGoldIncomeRate(city) {
  const lvl = Math.max(1, Math.floor(city?.level || 1));
  const fLvl = Math.max(0, Math.floor(city?.farmLevel || 0));
  return 1.8 + (lvl - 1) * 0.7 + fLvl * 0.4;
}

export function getPlayerTroopCount(state) {
  let sum = 0;
  for (const city of state.territories || []) {
    if (city.owner === PLAYER_FACTION) {
      sum += (city.units || 0) + (city.guardUnits || 0);
    }
  }
  for (const march of state.marches || []) {
    if (march.factionId === PLAYER_FACTION) sum += (march.troops || 0);
  }
  for (const team of state.workerTeams || []) {
    if ((team.factionId || PLAYER_FACTION) === PLAYER_FACTION) sum += (team.workers || 0);
  }
  return Math.floor(sum);
}

export function getFarmTierConfig(currentLevel) {
  const lvl = Math.max(0, Math.floor(currentLevel || 0));
  if (lvl >= MAX_FARM_LEVEL) return null;
  const next = lvl + 1;
  return {
    level: next,
    gold: 45 + lvl * 28,
    wood: 20 + lvl * 14,
    timeReducePct: next * 5,
    yieldPct: next * 12
  };
}

export function getFarmTimeReductionPercent(farmLevel) {
  const lvl = Math.max(0, Math.min(MAX_FARM_LEVEL, Math.floor(farmLevel || 0)));
  return lvl * 5;
}

export function getFarmBonusPercent(farmLevel) {
  const lvl = Math.max(0, Math.min(MAX_FARM_LEVEL, Math.floor(farmLevel || 0)));
  return lvl * 12;
}

export function getPastureBonusPercent(pastureLevel) {
  const lvl = Math.max(0, Math.floor(pastureLevel || 0));
  return lvl * 10;
}

export function getDefenseBonus(cityLevel) {
  const lvl = Math.max(1, Math.floor(cityLevel || 1));
  return 0.1 + (lvl - 1) * 0.08;
}

export function getAttackMultiplier(cityLevel) {
  const lvl = Math.max(1, Math.floor(cityLevel || 1));
  return 1 + (lvl - 1) * 0.06;
}

export function isProtectedCapital(state, city) {
  if (!city || !city.owner || city.owner === 'neutral') return false;
  const mainId = state?.mainCities?.[city.owner]
    || (city.owner === PLAYER_FACTION ? STARTING_CITY_IDS.player : null);
  const isMain = Boolean(city.isCapital || city.isMain || (mainId && city.id === mainId));
  if (!isMain) return false;

  if (city.owner === PLAYER_FACTION) {
    return Boolean(state?.capitalProtected);
  }
  // Enemy MAIN city is protected while that faction still holds at least 1 outer territory
  const factionCities = (state?.territories || []).filter((c) => c.owner === city.owner).length;
  return factionCities > 1;
}

export function isMainCity(state, city) {
  if (!city || !city.owner || city.owner === 'neutral') return false;
  const mainId = state?.mainCities?.[city.owner]
    || (city.owner === PLAYER_FACTION ? STARTING_CITY_IDS.player : null);
  return Boolean(city.isCapital || city.isMain || (mainId && city.id === mainId));
}

export function computeMarchDuration(sourceCity, targetCity) {
  if (!sourceCity || !targetCity) return 6.0;
  const a = worldPosition(sourceCity);
  const b = worldPosition(targetCity);
  const worldDist = Math.hypot(b.x - a.x, b.z - a.z);
  // Balanced RTS travel time: ~4.5s for nearby cities up to ~15s across the expanded continent
  return Number(Math.max(4.5, Math.min(15.0, 3.2 + worldDist * 0.15)).toFixed(1));
}

export function getUpgradeCost(cityLevel) {
  const lvl = Math.max(1, Math.floor(cityLevel || 1));
  return 40 + (lvl - 1) * 35;
}

export function getUpgradeWoodCost(cityLevel) {
  const lvl = Math.max(1, Math.floor(cityLevel || 1));
  return 9 + (lvl - 1) * 12;
}

export function getFactionCount(state, factionId) {
  let count = 0;
  for (const city of state.territories || []) {
    if (city.owner === factionId) count += 1;
  }
  return count;
}

export function getFactionVP(state, factionId) {
  let vp = 0;
  for (const city of state.territories || []) {
    if (city.owner === factionId) {
      vp += 20 + (Math.max(1, city.level || 1) - 1) * 10;
    }
  }
  return vp;
}

export function getBarracksSkinInfo(barracksLevel) {
  const lvl = Math.max(1, Math.floor(barracksLevel || 1));
  if (lvl >= 4) {
    return {
      tier: 4,
      name: 'Cấm Vệ Hoàng Gia',
      icon: '👑⚔️🛡️',
      armorHex: '#f1c40f',
      weaponHex: '#fff3b0',
      shieldHex: '#c0392b',
      capeHex: '#8e1b1b',
      crestHex: '#ffeaa7'
    };
  }
  if (lvl === 3) {
    return {
      tier: 3,
      name: 'Thiết Kỵ Trọng Giáp',
      icon: '🐎🛡️⚔️',
      armorHex: '#95a5a6',
      weaponHex: '#ecf0f1',
      shieldHex: '#2c3e50',
      capeHex: '#2980b9',
      crestHex: '#74b9ff'
    };
  }
  if (lvl === 2) {
    return {
      tier: 2,
      name: 'Bộ Binh Giáp Sắt',
      icon: '🛡️🗡️🪖',
      armorHex: '#7f8c8d',
      weaponHex: '#dfe6e9',
      shieldHex: '#576574',
      capeHex: null,
      crestHex: '#feca57'
    };
  }
  return {
    tier: 1,
    name: 'Dân Binh Giáo Gỗ',
    icon: '⛺🛡️⚔️',
    armorHex: null,
    weaponHex: '#b2bec3',
    shieldHex: '#8c6239',
    capeHex: null,
    crestHex: null
  };
}

export function getCityBuildingInfo(city, type) {
  if (type === 'barracks') {
    const level = Math.max(1, Math.floor(city?.barracksLevel || 1));
    const maxLevel = 6;
    return {
      level,
      maxed: level >= maxLevel,
      goldCost: 50 + (level - 1) * 40,
      woodCost: 25 + (level - 1) * 20
    };
  }
  const level = Math.max(0, Math.floor(city?.pastureLevel || 0));
  const maxLevel = 6;
  return {
    level,
    maxed: level >= maxLevel,
    goldCost: 40 + level * 30,
    woodCost: 18 + level * 15
  };
}

export function areCitiesConnected(state, cityA, cityB) {
  if (!cityA || !cityB || cityA.id === cityB.id) return false;
  return true;
}

export function getAttackAvailability(state, targetCity, specificSourceId = null) {
  if (!targetCity || targetCity.owner === PLAYER_FACTION || isProtectedCapital(state, targetCity)) {
    return { canAttack: false, reason: 'Protected or allied' };
  }
  if (specificSourceId) {
    const src = (state.territories || []).find((c) => c.id === specificSourceId && c.owner === PLAYER_FACTION);
    return {
      canAttack: Boolean(src && Math.floor(src.units) > 1),
      connectedCount: src ? 1 : 0
    };
  }
  const allies = (state.territories || []).filter((c) => c.owner === PLAYER_FACTION && Math.floor(c.units) > 1);
  return {
    canAttack: allies.length > 0,
    connectedCount: allies.length
  };
}

export function createBattleSoundEngine() {
  let ctx = null;
  function getCtx() {
    if (!ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        try {
          ctx = new AudioCtx();
        } catch {
          ctx = null;
        }
      }
    }
    return ctx;
  }
  function tone(freq, duration, type = 'triangle', gainVal = 0.08, delay = 0) {
    const audio = getCtx();
    if (!audio) return;
    try {
      const now = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Ignore blocked audio context
    }
  }
  return {
    unlock() {
      const audio = getCtx();
      if (audio && audio.state === 'suspended') {
        audio.resume().catch(() => {});
      }
    },
    playMarchHorn() {
      tone(220, 0.24, 'sawtooth', 0.06, 0);
      tone(293.66, 0.34, 'sawtooth', 0.07, 0.14);
    },
    playBattleClash() {
      tone(150, 0.18, 'square', 0.07, 0);
      tone(110, 0.25, 'sawtooth', 0.08, 0.08);
    },
    playVictoryFanfare() {
      tone(392, 0.18, 'triangle', 0.09, 0);
      tone(493.88, 0.18, 'triangle', 0.09, 0.14);
      tone(587.33, 0.36, 'triangle', 0.11, 0.28);
    },
    playDefeatHorn() {
      tone(246.94, 0.24, 'sawtooth', 0.07, 0);
      tone(185, 0.4, 'sawtooth', 0.08, 0.2);
    }
  };
}

export function createFortressSharedMaterials(THREE) {
  return {
    stone: new THREE.MeshStandardMaterial({ color: '#cfc5b0', roughness: 0.82, metalness: 0.06 }),
    stoneDark: new THREE.MeshStandardMaterial({ color: '#7f7460', roughness: 0.88, metalness: 0.08 }),
    darkStone: new THREE.MeshStandardMaterial({ color: '#4d4842', roughness: 0.92, metalness: 0.08 }),
    weatheredStone: new THREE.MeshStandardMaterial({ color: '#787167', roughness: 0.86, metalness: 0.06 }),
    slateRoof: new THREE.MeshStandardMaterial({ color: '#3b424c', roughness: 0.74, metalness: 0.14 }),
    timberMat: new THREE.MeshStandardMaterial({ color: '#593d28', roughness: 0.88 }),
    courtyardMat: new THREE.MeshStandardMaterial({ color: '#6b604e', roughness: 0.95 }),
    plinth: new THREE.MeshStandardMaterial({ color: '#686052', roughness: 0.92 }),
    roof: new THREE.MeshStandardMaterial({ color: '#9e382b', roughness: 0.68, metalness: 0.1 }),
    wood: new THREE.MeshStandardMaterial({ color: '#5c3c22', roughness: 0.86 }),
    goldTrim: new THREE.MeshStandardMaterial({ color: '#f1c40f', metalness: 0.72, roughness: 0.26 }),
    windowGlow: new THREE.MeshBasicMaterial({ color: '#ffeaa7' }),
    pole: new THREE.MeshStandardMaterial({ color: '#4a301c', roughness: 0.84 }),
    merlonGeo: new THREE.BoxGeometry(0.075, 0.07, 0.075),
    motteGeo: new THREE.CylinderGeometry(0.76, 0.88, 0.08, 12),
    courtyardGeo: new THREE.BoxGeometry(1.06, 0.04, 1.06),
    gateTowerGeo: new THREE.CylinderGeometry(0.11, 0.125, 0.48, 8),
    poleGeo: new THREE.CylinderGeometry(0.016, 0.018, 0.48, 5),
    flagGeo: new THREE.PlaneGeometry(0.36, 0.20)
  };
}

export function createSoftParticleTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createUnitGeometryCache(THREE) {
  return {
    torso: new THREE.BoxGeometry(0.24, 0.32, 0.16),
    head: new THREE.SphereGeometry(0.105, 8, 8),
    helmet: new THREE.ConeGeometry(0.125, 0.14, 8),
    limb: new THREE.BoxGeometry(0.075, 0.24, 0.08),
    shield: new THREE.BoxGeometry(0.04, 0.24, 0.2),
    spearShaft: new THREE.CylinderGeometry(0.015, 0.015, 0.68, 5),
    spearTip: new THREE.ConeGeometry(0.035, 0.11, 5),
    cape: new THREE.PlaneGeometry(0.24, 0.32),
    horseBody: new THREE.BoxGeometry(0.32, 0.28, 0.62),
    horseNeck: new THREE.BoxGeometry(0.16, 0.28, 0.18),
    horseHead: new THREE.BoxGeometry(0.14, 0.15, 0.24),
    horseLeg: new THREE.BoxGeometry(0.075, 0.28, 0.075)
  };
}

// High-detail realistic RTS continent texture with lush meadows, highland ridges, river basins, and earth paths
export function createFallbackTerrainTexture(THREE, territories = []) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Base rich grassland gradient
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 20, size * 0.5, size * 0.5, size * 0.52);
  grad.addColorStop(0, '#5a8f49');
  grad.addColorStop(0.55, '#4b7e3e');
  grad.addColorStop(0.88, '#3f6e34');
  grad.addColorStop(1, '#4f7a3d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Organic elevation & biome patches (optimized count for instant startup)
  for (let i = 0; i < 320; i += 1) {
    const nx = Math.sin(i * 12.9898 + 1.3) * 0.5 + 0.5;
    const ny = Math.sin(i * 78.233 + 4.7) * 0.5 + 0.5;
    const x = nx * size;
    const y = ny * size;
    const r = 8 + (i % 18);
    if (i % 3 === 0) {
      ctx.fillStyle = 'rgba(118, 166, 78, 0.14)';
    } else if (i % 3 === 1) {
      ctx.fillStyle = 'rgba(42, 74, 34, 0.15)';
    } else {
      ctx.fillStyle = 'rgba(122, 112, 72, 0.09)';
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle contour ridges for RTS topographic realism
  ctx.strokeStyle = 'rgba(34, 62, 28, 0.16)';
  ctx.lineWidth = 1.5;
  for (let c = 0; c < 14; c += 1) {
    const cx = (Math.sin(c * 9.13) * 0.35 + 0.5) * size;
    const cy = (Math.cos(c * 7.41) * 0.35 + 0.5) * size;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 22 + (c % 5) * 10, 14 + (c % 4) * 8, c * 0.4, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Dirt clearing pads under each city
  for (const city of territories || []) {
    const wp = worldPosition(city);
    const u = (wp.x / 86 + 0.5) * size;
    const v = (wp.z / 86 + 0.5) * size;
    const padGrad = ctx.createRadialGradient(u, v, 2, u, v, 14);
    padGrad.addColorStop(0, 'rgba(138, 122, 86, 0.68)');
    padGrad.addColorStop(0.65, 'rgba(115, 108, 74, 0.32)');
    padGrad.addColorStop(1, 'rgba(115, 108, 74, 0)');
    ctx.fillStyle = padGrad;
    ctx.beginPath();
    ctx.arc(u, v, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createEarthGlobe(THREE, terrainTexture) {
  const group = new THREE.Group();

  // Quả cầu đại dương độ phân giải cao, không dùng lưới wireframe
  const sphereGeo = new THREE.SphereGeometry(26, 64, 48);
  const sphereMat = new THREE.MeshStandardMaterial({
    color: '#0f4c81',
    roughness: 0.52,
    metalness: 0.14,
    transparent: true,
    opacity: 0
  });
  const oceanSphere = new THREE.Mesh(sphereGeo, sphereMat);
  group.add(oceanSphere);

  // Lớp lục địa phủ texture bản đồ sắc nét
  const landGeo = new THREE.SphereGeometry(26.18, 64, 48);
  const landMat = new THREE.MeshStandardMaterial({
    map: terrainTexture,
    roughness: 0.82,
    metalness: 0.05,
    transparent: true,
    opacity: 0,
    depthWrite: false
  });
  const landSphere = new THREE.Mesh(landGeo, landMat);
  group.add(landSphere);

  // Hào quang khí quyển xanh dịu bao quanh trái đất
  const atmoGeo = new THREE.SphereGeometry(28.4, 48, 36);
  const atmoMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0,
    side: THREE.BackSide,
    depthWrite: false
  });
  const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
  group.add(atmoMesh);

  // Lớp khí quyển mỏng bên ngoài tạo chiều sâu 3D
  const rimGeo = new THREE.SphereGeometry(29.4, 48, 36);
  const rimMat = new THREE.MeshBasicMaterial({
    color: '#7dd3fc',
    transparent: true,
    opacity: 0,
    side: THREE.BackSide,
    depthWrite: false
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  group.add(rimMesh);

  group.visible = false;
  group.userData = { oceanSphere, landSphere, atmoMesh, rimMesh, sphereMat, landMat, atmoMat, rimMat };
  return group;
}

export function createIslandLayer(THREE, scene, { radiusX, radiusZ, y, phase = 0, material }) {
  const segments = 72;
  const geo = new THREE.CircleGeometry(1, segments);
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.attributes.position;
  const uvAttr = geo.attributes.uv;
  if (posAttr) {
    for (let i = 0; i < posAttr.count; i += 1) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const r = Math.hypot(vx, vz);
      const a = Math.atan2(vz, vx);
      const wobble = 1
        + 0.032 * Math.sin(a * 5 + phase)
        + 0.02 * Math.cos(a * 3 - phase)
        + 0.01 * Math.sin(a * 9 + phase * 1.7);
      const wx = vx * radiusX * wobble;
      const wz = vz * radiusZ * wobble;
      posAttr.setXYZ(i, wx, 0, wz);
      if (uvAttr) {
        if (r < 0.0001) {
          uvAttr.setXY(i, 0.5, 0.5);
        } else {
          uvAttr.setXY(i, wx / 86 + 0.5, 1 - (wz / 86 + 0.5));
        }
      }
    }
    posAttr.needsUpdate = true;
    if (uvAttr) uvAttr.needsUpdate = true;
    geo.computeVertexNormals();
  }

  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = y;
  scene.add(mesh);
  return mesh;
}

export function createLake(THREE, scene, x, z, rx, rz, sandMat, waterMat) {
  // Disabled artificial oval lakes so the satellite terrain artwork shows cleanly
  return null;
}

export function createMapScenery(THREE, scene, territories, resourceSites) {
  // Removed low-poly gray rock cones and scattered mini-trees that cluttered the satellite terrain
  return new THREE.Group();
}

// Clip a convex polygon against half-plane: dot(p - mid, normal) <= 0
function clipPolygonHalfPlane(poly, midX, midZ, normX, normZ) {
  if (!poly || poly.length === 0) return [];
  const out = [];
  for (let i = 0; i < poly.length; i += 1) {
    const curr = poly[i];
    const next = poly[(i + 1) % poly.length];
    const dCurr = (curr.x - midX) * normX + (curr.z - midZ) * normZ;
    const dNext = (next.x - midX) * normX + (next.z - midZ) * normZ;
    const currInside = dCurr <= 0;
    const nextInside = dNext <= 0;

    if (currInside && nextInside) {
      out.push(next);
    } else if (currInside && !nextInside) {
      const t = dCurr / (dCurr - dNext);
      out.push({ x: curr.x + (next.x - curr.x) * t, z: curr.z + (next.z - curr.z) * t });
    } else if (!currInside && nextInside) {
      const t = dCurr / (dCurr - dNext);
      out.push({ x: curr.x + (next.x - curr.x) * t, z: curr.z + (next.z - curr.z) * t });
      out.push(next);
    }
  }
  return out;
}

// Builds true Voronoi territory cells & crisp RTS border lines for every fortress on the island
export function createTerritoryRegions(THREE, scene, territories, positionsMap, config) {
  const regions = new Map();
  const islandRadius = 46.0;
  const baseSegments = 24;
  const baseIslandPoly = [];
  for (let i = 0; i < baseSegments; i += 1) {
    const a = (i / baseSegments) * Math.PI * 2;
    baseIslandPoly.push({ x: Math.cos(a) * islandRadius, z: Math.sin(a) * islandRadius });
  }

  for (const city of territories) {
    const pos = positionsMap.get(city.id) || worldPosition(city);
    let cell = baseIslandPoly.map((p) => ({ x: p.x, z: p.z }));

    // Thu gọn bán kính lãnh thổ cho khớp với khoảng cách thành sát nhau hơn
    const maxProvRadius = 5.8;
    const octSides = 12;
    for (let s = 0; s < octSides; s += 1) {
      const a = (s / octSides) * Math.PI * 2;
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      cell = clipPolygonHalfPlane(cell, pos.x + nx * maxProvRadius, pos.z + nz * maxProvRadius, nx, nz);
    }

    // Bisect against every other city to form exact Voronoi borders
    for (const other of territories) {
      if (other.id === city.id) continue;
      const oPos = positionsMap.get(other.id) || worldPosition(other);
      const dx = oPos.x - pos.x;
      const dz = oPos.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.01 || dist > maxProvRadius * 2.2) continue;
      const midX = (pos.x + oPos.x) * 0.5;
      const midZ = (pos.z + oPos.z) * 0.5;
      cell = clipPolygonHalfPlane(cell, midX, midZ, dx / dist, dz / dist);
      if (cell.length < 3) break;
    }

    if (cell.length < 3) continue;

    // Slightly inset polygon so neighboring border lines sit cleanly side-by-side
    const insetCell = cell.map((pt) => {
      const vx = pos.x - pt.x;
      const vz = pos.z - pt.z;
      const d = Math.max(0.01, Math.hypot(vx, vz));
      return { x: pt.x + (vx / d) * 0.08, z: pt.z + (vz / d) * 0.08 };
    });

    const shape = new THREE.Shape();
    insetCell.forEach((pt, idx) => {
      if (idx === 0) shape.moveTo(pt.x, -pt.z);
      else shape.lineTo(pt.x, -pt.z);
    });
    shape.closePath();

    const fillGeo = new THREE.ShapeGeometry(shape);
    fillGeo.rotateX(-Math.PI / 2);

    const tint = ownerColor(city.owner, config);
    const isNeutral = !city.owner || city.owner === 'neutral';
    const isPlayer = city.owner === PLAYER_FACTION;

    const fillMat = new THREE.MeshBasicMaterial({
      color: tint,
      transparent: true,
      opacity: isNeutral ? 0.04 : isPlayer ? 0.2 : 0.16,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const fill = new THREE.Mesh(fillGeo, fillMat);
    fill.position.y = -0.114;
    scene.add(fill);

    // Crisp outer border loop
    const borderPoints = insetCell.map((pt) => new THREE.Vector3(pt.x, -0.104, pt.z));
    const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPoints);
    const borderMat = new THREE.LineBasicMaterial({
      color: isNeutral ? '#e2e8f0' : tint,
      transparent: true,
      opacity: isNeutral ? 0.28 : 0.92
    });
    const border = new THREE.LineLoop(borderGeo, borderMat);
    scene.add(border);

    regions.set(city.id, { fill, border, owner: city.owner });
  }
  return regions;
}

export function updateTerritoryRegionOwner(regions, cityId, owner, tint) {
  const entry = regions?.get(cityId);
  if (!entry || entry.owner === owner) return;
  entry.owner = owner;
  const isNeutral = !owner || owner === 'neutral';
  const isPlayer = owner === PLAYER_FACTION;
  entry.fill.material.color.set(tint);
  entry.fill.material.opacity = isNeutral ? 0.03 : isPlayer ? 0.17 : 0.14;
  entry.border.material.color.set(isNeutral ? '#d5d8dc' : tint);
  entry.border.material.opacity = isNeutral ? 0.35 : 0.92;
}

export function disposeTerritoryRegions(scene, regions) {
  if (!regions) return;
  for (const entry of regions.values()) {
    scene.remove(entry.fill);
    scene.remove(entry.border);
    entry.fill.geometry.dispose();
    entry.fill.material.dispose();
    entry.border.geometry.dispose();
    entry.border.material.dispose();
  }
  regions.clear();
}

export function createRouteDots(THREE, scene, territories, positionsMap) {
  // Removed polka-dot route markers for a clean RTS battlefield view
  const geo = new THREE.BufferGeometry();
  const mat = new THREE.PointsMaterial({ visible: false });
  const dots = new THREE.Points(geo, mat);
  return dots;
}

export function createContactShadow(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(12, 18, 12, 0.52)');
  grad.addColorStop(1, 'rgba(12, 18, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  const geometry = new THREE.CircleGeometry(1, 16);
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
  return { geometry, material, texture };
}

export function createFortressGroundBlend(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 8, 32, 32, 30);
  grad.addColorStop(0, 'rgba(54, 48, 38, 0.72)');
  grad.addColorStop(0.55, 'rgba(72, 64, 50, 0.35)');
  grad.addColorStop(1, 'rgba(72, 64, 50, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(canvas);
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
}

// Realistic medieval stone citadel reusing shared materials & geometries for 60fps performance
export function createFortress(THREE, owner, config, level, sharedMats, flagMat) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const flagCloths = [];
  const lvl = Math.max(1, Math.floor(level || 1));

  const { darkStone, weatheredStone, slateRoof, timberMat, courtyardMat } = sharedMats;

  // Outer earthen & cobblestone motte (hillock base)
  const motte = new THREE.Mesh(sharedMats.motteGeo, darkStone);
  motte.position.set(0, 0.04, 0);
  body.add(motte);

  const courtyard = new THREE.Mesh(sharedMats.courtyardGeo, courtyardMat);
  courtyard.position.set(0, 0.09, 0);
  body.add(courtyard);

  // Thick stone curtain walls
  const wallHeight = 0.34;
  const wallSegments = [
    { w: 1.04, d: 0.13, x: 0, z: -0.47 },
    { w: 0.32, d: 0.13, x: -0.36, z: 0.47 },
    { w: 0.32, d: 0.13, x: 0.36, z: 0.47 },
    { w: 0.13, d: 1.04, x: -0.47, z: 0 },
    { w: 0.13, d: 1.04, x: 0.47, z: 0 }
  ];
  for (const seg of wallSegments) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(seg.w, wallHeight, seg.d), weatheredStone);
    wall.position.set(seg.x, 0.08 + wallHeight * 0.5, seg.z);
    body.add(wall);
  }

  // Stone battlements (merlons) along walls using shared geometry
  for (let mx = -0.36; mx <= 0.36; mx += 0.36) {
    const mBack = new THREE.Mesh(sharedMats.merlonGeo, darkStone);
    mBack.position.set(mx, 0.455, -0.47);
    body.add(mBack);
  }
  for (let mz = -0.28; mz <= 0.28; mz += 0.28) {
    const mLeft = new THREE.Mesh(sharedMats.merlonGeo, darkStone);
    mLeft.position.set(-0.47, 0.455, mz);
    const mRight = new THREE.Mesh(sharedMats.merlonGeo, darkStone);
    mRight.position.set(0.47, 0.455, mz);
    body.add(mLeft, mRight);
  }

  // Heavy twin-tower barbican gatehouse with iron portcullis & timber bridge
  const gateL = new THREE.Mesh(sharedMats.gateTowerGeo, darkStone);
  gateL.position.set(-0.18, 0.32, 0.49);
  const gateR = new THREE.Mesh(sharedMats.gateTowerGeo, darkStone);
  gateR.position.set(0.18, 0.32, 0.49);
  const gateArch = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.22), weatheredStone);
  gateArch.position.set(0, 0.49, 0.49);
  const portcullis = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.04), darkStone);
  portcullis.position.set(0, 0.26, 0.48);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.26), timberMat);
  bridge.position.set(0, 0.09, 0.62);
  body.add(gateL, gateR, gateArch, portcullis, bridge);

  // Four round stone corner bastions with slate conical roofs
  const towerHeight = lvl >= 4 ? 0.64 : lvl >= 2 ? 0.52 : 0.42;
  const bastionGeo = new THREE.CylinderGeometry(0.125, 0.145, towerHeight, 8);
  const capGeo = new THREE.ConeGeometry(0.16, 0.22, 8);
  for (const [tx, tz] of [[-0.49, -0.49], [0.49, -0.49], [-0.49, 0.49], [0.49, 0.49]]) {
    const tower = new THREE.Mesh(bastionGeo, darkStone);
    tower.position.set(tx, 0.08 + towerHeight * 0.5, tz);
    const cap = new THREE.Mesh(capGeo, slateRoof);
    cap.position.set(tx, 0.08 + towerHeight + 0.11, tz);
    body.add(tower, cap);
  }

  // Central stone donjon (keep) with pitched slate roof & warm lit arrow-slits
  const keepHeight = lvl >= 5 ? 0.92 : lvl >= 3 ? 0.74 : 0.58;
  const keepWidth = lvl >= 4 ? 0.52 : 0.44;
  const keep = new THREE.Mesh(new THREE.BoxGeometry(keepWidth, keepHeight, keepWidth), weatheredStone);
  keep.position.set(0.04, 0.08 + keepHeight * 0.5, -0.05);
  const windowStrip = new THREE.Mesh(new THREE.BoxGeometry(keepWidth + 0.015, 0.055, keepWidth * 0.45), sharedMats.windowGlow);
  windowStrip.position.set(0.04, 0.08 + keepHeight * 0.68, -0.05);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(keepWidth * 0.84, 0.36, 4), slateRoof);
  roof.rotation.y = Math.PI / 4;
  roof.position.set(0.04, 0.08 + keepHeight + 0.18, -0.05);
  body.add(keep, windowStrip, roof);

  // Faction war banner flying atop the keep
  const poleY = 0.08 + keepHeight + 0.34;
  const pole = new THREE.Mesh(sharedMats.poleGeo, sharedMats.pole);
  pole.position.set(0.04, poleY + 0.24, -0.05);
  const flag = new THREE.Mesh(sharedMats.flagGeo, flagMat);
  flag.position.set(0.22, poleY + 0.36, -0.05);
  flag.userData.wavePhase = (lvl * 1.1) % 6.28;
  flagCloths.push(flag);
  body.add(pole, flag);

  root.add(body);
  root.userData.body = body;
  root.userData.flagCloths = flagCloths;
  root.userData.flagMesh = flag;
  return root;
}

export function createSoldier(THREE, mats, toolType = 'spear', barracksLevel = 1, unitGeo, sharedSkinMats) {
  const root = new THREE.Group();
  const skinInfo = getBarracksSkinInfo(barracksLevel);
  const skinMats = sharedSkinMats?.[skinInfo.tier] || {};

  const torsoMat = skinMats.armorMat || mats.soldierBody;
  const torso = new THREE.Mesh(unitGeo.torso, torsoMat);
  torso.position.y = 0.36;
  root.add(torso);

  const head = new THREE.Mesh(unitGeo.head, mats.skin);
  head.position.y = 0.6;
  root.add(head);

  const helmet = new THREE.Mesh(unitGeo.helmet, skinMats.crestMat || mats.helmet);
  helmet.position.y = 0.7;
  root.add(helmet);

  if (skinMats.capeMat) {
    const cape = new THREE.Mesh(unitGeo.cape, skinMats.capeMat);
    cape.position.set(0, 0.36, -0.1);
    cape.rotation.x = 0.16;
    root.add(cape);
  }

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.065, 0.22, 0);
  const leftLegMesh = new THREE.Mesh(unitGeo.limb, mats.boots);
  leftLegMesh.position.y = -0.1;
  leftLeg.add(leftLegMesh);
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.065, 0.22, 0);
  const rightLegMesh = new THREE.Mesh(unitGeo.limb, mats.boots);
  rightLegMesh.position.y = -0.1;
  rightLeg.add(rightLegMesh);
  root.add(rightLeg);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.16, 0.48, 0);
  const leftArmMesh = new THREE.Mesh(unitGeo.limb, torsoMat);
  leftArmMesh.position.y = -0.09;
  leftArm.add(leftArmMesh);
  if (toolType === 'spear' && skinMats.shieldMat) {
    const shield = new THREE.Mesh(unitGeo.shield, skinMats.shieldMat);
    shield.position.set(-0.04, -0.1, 0.06);
    leftArm.add(shield);
  }
  root.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.16, 0.48, 0);
  const rightArmMesh = new THREE.Mesh(unitGeo.limb, torsoMat);
  rightArmMesh.position.y = -0.09;
  rightArm.add(rightArmMesh);

  const shaft = new THREE.Mesh(unitGeo.spearShaft, mats.wood);
  shaft.position.set(0, -0.02, 0.12);
  shaft.rotation.x = Math.PI * 0.35;
  rightArm.add(shaft);

  const tip = new THREE.Mesh(unitGeo.spearTip, skinMats.weaponMat || mats.metal);
  tip.position.set(0, 0.12, 0.42);
  tip.rotation.x = Math.PI * 0.35;
  rightArm.add(tip);
  root.add(rightArm);

  root.userData.leftLeg = leftLeg;
  root.userData.rightLeg = rightLeg;
  root.userData.leftArm = leftArm;
  root.userData.rightArm = rightArm;
  root.userData.torsoMesh = torso;
  return root;
}

export function createHorse(THREE, mats, isArmored = false, barracksLevel = 3, unitGeo, sharedSkinMats) {
  const root = new THREE.Group();
  const bodyMat = isArmored ? mats.horseArmor : mats.horse;
  const body = new THREE.Mesh(unitGeo.horseBody, bodyMat);
  body.position.y = 0.36;
  root.add(body);

  const neck = new THREE.Mesh(unitGeo.horseNeck, mats.horse);
  neck.position.set(0, 0.52, 0.28);
  neck.rotation.x = -0.35;
  root.add(neck);

  const head = new THREE.Mesh(unitGeo.horseHead, mats.horseDark);
  head.position.set(0, 0.62, 0.42);
  root.add(head);

  const legs = [];
  const legOffsets = [[-0.1, 0.2], [0.1, 0.2], [-0.1, -0.2], [0.1, -0.2]];
  legOffsets.forEach(([lx, lz], idx) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(lx, 0.24, lz);
    const legMesh = new THREE.Mesh(unitGeo.horseLeg, mats.horseDark);
    legMesh.position.y = -0.12;
    legPivot.add(legMesh);
    legPivot.userData.phase = idx * 1.57;
    root.add(legPivot);
    legs.push(legPivot);
  });

  const rider = createSoldier(THREE, mats, 'spear', barracksLevel, unitGeo, sharedSkinMats);
  rider.scale.setScalar(0.76);
  rider.position.set(0, 0.36, -0.02);
  root.add(rider);

  root.userData.legs = legs;
  return root;
}

export function createTree(THREE, siteMaterials) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.36, 6), siteMaterials.trunk);
  trunk.position.y = 0.18;
  const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.48, 7), siteMaterials.leaves);
  c1.position.y = 0.5;
  const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.38, 7), siteMaterials.leavesLight);
  c2.position.y = 0.74;
  tree.add(trunk, c1, c2);
  return tree;
}

export function createDeer(THREE, siteMaterials) {
  const deer = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.36), siteMaterials.animal);
  body.position.y = 0.22;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.16), siteMaterials.animalLight);
  head.position.set(0, 0.34, 0.2);
  deer.add(body, head);
  for (const [lx, lz] of [[-0.07, 0.12], [0.07, 0.12], [-0.07, -0.12], [0.07, -0.12]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.04), siteMaterials.animalDark);
    leg.position.set(lx, 0.08, lz);
    deer.add(leg);
  }
  return deer;
}

export function createFarmField(THREE, materials) {
  const field = new THREE.Group();
  const plot = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.72), materials.trunk);
  plot.position.y = 0.02;
  field.add(plot);
  const crops = [];
  const cropMat = new THREE.MeshStandardMaterial({ color: '#e1b12c', roughness: 0.8 });
  const cropGeo = new THREE.ConeGeometry(0.055, 0.22, 5);
  for (let gx = -0.32; gx <= 0.32; gx += 0.21) {
    for (let gz = -0.22; gz <= 0.22; gz += 0.22) {
      const stalk = new THREE.Mesh(cropGeo, cropMat);
      stalk.position.set(gx, 0.14, gz);
      field.add(stalk);
      crops.push(stalk);
    }
  }
  field.userData.crops = crops;
  return field;
}

export function makeRoundedLabel(THREE, width = 220, height = 76) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  return { canvas, ctx, texture, sprite, width, height };
}

export function paintLabel(label, title, subtitle, tint, actionMarker = null, isAlly = false) {
  const { canvas, ctx, texture, width, height } = label;
  ctx.clearRect(0, 0, width, height);
  const pad = 4;
  const r = 14;
  ctx.fillStyle = isAlly ? 'rgba(13, 34, 24, 0.90)' : 'rgba(18, 22, 30, 0.88)';
  ctx.beginPath();
  ctx.roundRect(pad, pad, width - pad * 2, height - pad * 2, r);
  ctx.fill();

  ctx.lineWidth = actionMarker === 'capital' ? 3.5 : actionMarker === 'attackable' ? 3.2 : 2.5;
  ctx.strokeStyle = actionMarker === 'capital' ? '#fbbf24' : actionMarker === 'attackable' ? '#ff7675' : tint;
  ctx.stroke();

  const prefix = actionMarker === 'capital' ? '👑 ' : actionMarker === 'attackable' ? '⚔ ' : '';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.round(height * 0.3)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${prefix}${title}`, width * 0.5, height * 0.36, width - 20);

  ctx.fillStyle = actionMarker === 'capital' ? '#fde68a' : actionMarker === 'attackable' ? '#ffeaa7' : '#d2dae2';
  ctx.font = `600 ${Math.round(height * 0.25)}px system-ui, sans-serif`;
  ctx.fillText(subtitle, width * 0.5, height * 0.7, width - 20);
  texture.needsUpdate = true;
}

// Vẽ nhãn nổi hiển thị số lính và thời gian di chuyển còn lại cho đạo quân đang hành quân
export function paintMarchLabel(label, troops, remainingSeconds, tint, isReinforcement = false) {
  const { canvas, ctx, texture, width, height } = label;
  ctx.clearRect(0, 0, width, height);
  const pad = 4;
  const r = 12;
  ctx.fillStyle = isReinforcement ? 'rgba(13, 38, 28, 0.92)' : 'rgba(42, 16, 20, 0.92)';
  ctx.beginPath();
  ctx.roundRect(pad, pad, width - pad * 2, height - pad * 2, r);
  ctx.fill();

  ctx.lineWidth = 2.6;
  ctx.strokeStyle = isReinforcement ? '#34d399' : tint || '#ff7675';
  ctx.stroke();

  const icon = isReinforcement ? '🛡️' : '⚔️';
  const timeText = `${Math.max(0, Number(remainingSeconds) || 0).toFixed(1)}s`;
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${Math.round(height * 0.32)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${icon} ${Math.floor(troops)} lính`, width * 0.5, height * 0.36, width - 16);

  ctx.fillStyle = '#fde68a';
  ctx.font = `700 ${Math.round(height * 0.28)}px system-ui, sans-serif`;
  ctx.fillText(`⏱ ${timeText}`, width * 0.5, height * 0.71, width - 16);
  texture.needsUpdate = true;
}

export function addStyle(root) {
  const style = document.createElement('style');
  style.textContent = `
    .vc-hud { position:absolute; inset:0; pointer-events:none; font-family:system-ui,-apple-system,sans-serif; color:#f5f6fa; z-index:10; user-select:none; }
    .vc-hud button, .vc-hud input { pointer-events:auto; font-family:inherit; }
    .vc-top { position:absolute; top:8px; left:50%; transform:translateX(-50%); width:min(680px, calc(100% - 16px)); display:flex; flex-direction:column; gap:5px; }
    .vc-headrow { display:flex; align-items:center; justify-content:space-between; gap:6px; }
    .vc-title { margin:0; font-size:14px; font-weight:900; letter-spacing:0.5px; color:#ffeaa7; text-shadow:0 2px 6px rgba(0,0,0,0.85); white-space:nowrap; }
    .vc-head-controls { display:flex; align-items:center; gap:5px; flex-wrap:wrap; }
    .vc-mini-ctrl { background:rgba(15,23,42,0.92); color:#f8fafc; border:1px solid rgba(255,255,255,0.22); border-radius:9px; padding:5px 9px; font-size:11px; font-weight:800; cursor:pointer; box-shadow:0 3px 8px rgba(0,0,0,0.35); }
    .vc-mini-ctrl:active { transform:scale(0.96); }
    .vc-mini-ctrl.restart { background:linear-gradient(135deg,#b45309,#d97706); border-color:#fcd34d; color:#fff; }
    .vc-card { background:rgba(15,23,42,0.92); border:1px solid rgba(255,255,255,0.16); border-radius:11px; box-shadow:0 4px 14px rgba(0,0,0,0.4); }
    .vc-stats { display:grid; grid-template-columns:repeat(4,1fr); padding:5px 6px; gap:4px; text-align:center; }
    .vc-stat { display:flex; flex-direction:column; align-items:center; justify-content:center; background:transparent; border:none; color:inherit; padding:2px; border-radius:7px; }
    .vc-stat b { font-size:12px; color:#fff; }
    .vc-stat span { font-size:9px; color:#94a3b8; font-weight:700; }
    .vc-stat.warn b { color:#ff7675; }
    .vc-score-button { cursor:pointer; background:rgba(255,255,255,0.06); }
    .vc-resources { display:flex; justify-content:space-around; padding:4px 8px; font-size:11px; }
    .vc-resource { display:flex; align-items:center; gap:4px; }
    .vc-map-legend { display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:10px; padding:0 2px; text-shadow:0 1px 4px rgba(0,0,0,0.85); }
    .vc-regen-pill { background:rgba(15,23,42,0.92); padding:3px 8px; border-radius:999px; border:1px solid rgba(52,211,153,0.45); color:#6ee7b7; font-weight:800; }
    .vc-legend-dots { display:flex; gap:7px; background:rgba(15,23,42,0.88); padding:3px 8px; border-radius:999px; }
    .vc-attack-banner { display:none; align-items:center; justify-content:space-between; gap:8px; background:linear-gradient(135deg,#991b1b,#dc2626); border:2px solid #fca5a5; border-radius:10px; padding:8px 11px; font-size:11px; font-weight:900; box-shadow:0 6px 18px rgba(185,28,28,0.55); pointer-events:auto; }
    .vc-attack-banner.show { display:flex; }
    .vc-attack-banner button { background:#fff; color:#991b1b; border:none; border-radius:7px; padding:5px 10px; font-weight:900; font-size:11px; cursor:pointer; flex-shrink:0; }
    .vc-battle-toast { display:none; align-items:center; gap:8px; padding:8px 10px; border-radius:10px; background:rgba(6,78,59,0.96); border:1px solid #6ee7b7; box-shadow:0 6px 16px rgba(0,0,0,0.45); }
    .vc-battle-toast.lose { background:rgba(127,29,29,0.96); border-color:#fca5a5; }
    .vc-battle-toast.show { display:flex; }
    .vc-bt-icon { font-size:18px; }
    .vc-bt-title { font-size:11px; font-weight:900; }
    .vc-bt-desc { font-size:10px; color:#e2e8f0; }

    .vc-bottom { position:absolute; left:50%; transform:translateX(-50%); bottom:10px; width:min(540px, calc(100% - 20px)); padding:8px 11px; display:flex; flex-direction:column; gap:6px; pointer-events:auto; transition:border-color 0.15s; }
    .vc-bottom.attacking { border-color:#ff7675; background:rgba(45,14,18,0.94); }
    .vc-capital-action { display:none; width:100%; background:#991b1b; color:#fff; border:1px solid #fca5a5; border-radius:8px; padding:5px 8px; font-size:10px; font-weight:800; cursor:pointer; }
    .vc-capital-action.visible { display:block; }
    .vc-bottom-row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .vc-bottom-info { flex:1; min-width:0; }
    .vc-cityname { font-size:13px; font-weight:900; color:#fde68a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .vc-citystats { font-size:11px; color:#cbd5e1; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .vc-status { font-size:10px; color:#94a3b8; margin-top:1px; line-height:1.25; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .vc-bottom-btns { display:flex; gap:6px; flex-shrink:0; }
    .vc-enter-main-btn { display:flex; align-items:center; justify-content:center; gap:5px; padding:8px 12px; border-radius:10px; border:1px solid rgba(255,255,255,0.22); background:linear-gradient(135deg,#1d4ed8,#2563eb); color:#fff; font-size:11px; font-weight:900; cursor:pointer; white-space:nowrap; }
    .vc-enter-main-btn:disabled { opacity:0.45; cursor:not-allowed; }
    .vc-editnote { display:none; font-size:11px; color:#fde68a; text-align:center; }
    .vc-hud.vc-edit .vc-editnote { display:block; }
    .vc-hud.vc-edit .vc-bottom-btns { display:none; }
    @media (max-width: 520px) {
      .vc-home-label { display:none; }
      .vc-title { font-size:12px; }
      .vc-bottom { bottom:8px; padding:7px 9px; }
      .vc-enter-main-btn { padding:7px 10px; font-size:10px; }
    }
    .vc-city-modal, .vc-scoreboard, .vc-deployment, .vc-capital-confirm, .vc-restart-confirm { position:fixed; inset:0; background:rgba(2,6,23,0.78); display:none; align-items:center; justify-content:center; padding:16px; z-index:50; pointer-events:auto; }
    .vc-city-modal.show, .vc-scoreboard.show, .vc-deployment.show, .vc-capital-confirm.show, .vc-restart-confirm.show { display:flex; }
    .vc-ml-card, .vc-deploy-card, .vc-scorecard, .vc-capital-card { width:100%; max-width:420px; background:#0f172a; border:1px solid rgba(255,255,255,0.18); border-radius:16px; padding:14px; box-shadow:0 14px 32px rgba(0,0,0,0.65); display:flex; flex-direction:column; gap:10px; }
    .vc-ml-badge { font-size:10px; font-weight:900; padding:3px 8px; border-radius:999px; display:inline-block; }
    .vc-ml-title, .vc-deploy-title { margin:4px 0 0; font-size:17px; font-weight:900; color:#fff; }
    .vc-ml-close, .vc-deploy-close, .vc-scoreclose { background:rgba(255,255,255,0.1); color:#fff; border:none; border-radius:8px; padding:5px 10px; font-size:14px; font-weight:800; cursor:pointer; }
    .vc-ml-stats { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; }
    .vc-ml-stat-box { background:rgba(30,41,59,0.85); border:1px solid rgba(255,255,255,0.1); border-radius:10px; padding:8px; text-align:center; display:flex; flex-direction:column; gap:2px; }
    .vc-ml-stat-box span { font-size:9px; color:#94a3b8; font-weight:800; }
    .vc-ml-stat-box b { font-size:14px; color:#fff; }
    .vc-ml-stat-box small { font-size:10px; color:#cbd5e1; }
    .vc-ml-intel-banner { display:none; background:rgba(30,41,59,0.9); border:1px solid rgba(148,163,184,0.3); border-radius:10px; padding:8px 10px; font-size:11px; color:#cbd5e1; }
    .vc-ml-intel-banner.visible { display:block; }
    .vc-ml-intel-banner.revealed { border-color:#34d399; color:#a7f3d0; }
    .vc-ml-guard-box { display:flex; align-items:center; justify-content:space-between; gap:8px; background:rgba(30,41,59,0.75); border-radius:10px; padding:8px 10px; font-size:11px; }
    .vc-ml-guard-box small { display:block; color:#94a3b8; margin-top:2px; }
    .vc-ml-guard-btns { display:flex; gap:5px; }
    .vc-ml-guard-btns button { background:#1e293b; color:#e2e8f0; border:1px solid rgba(255,255,255,0.2); border-radius:8px; padding:6px 8px; font-size:11px; font-weight:800; cursor:pointer; }
    .vc-ml-actions { display:grid; grid-template-columns:1fr 1fr; gap:7px; }
    .vc-ml-btn { display:flex; flex-direction:column; align-items:flex-start; gap:2px; padding:9px 10px; border-radius:11px; border:1px solid rgba(255,255,255,0.18); background:#1e293b; color:#fff; cursor:pointer; text-align:left; }
    .vc-ml-btn b { font-size:12px; }
    .vc-ml-btn span { font-size:10px; color:#cbd5e1; }
    .vc-ml-btn.attack { background:linear-gradient(135deg,#991b1b,#dc2626); border-color:#fca5a5; }
    .vc-ml-btn.scout { background:linear-gradient(135deg,#0f766e,#0d9488); border-color:#5eead4; }
    .vc-ml-btn.gather { background:linear-gradient(135deg,#065f46,#059669); border-color:#6ee7b7; }
    .vc-ml-btn.upgrade { background:linear-gradient(135deg,#92400e,#d97706); border-color:#fcd34d; }
    .vc-ml-btn.enter { grid-column:1 / -1; background:linear-gradient(135deg,#1e3a8a,#2563eb); border-color:#93c5fd; }
    .vc-ml-btn:disabled { opacity:0.42; cursor:not-allowed; }

    .vc-city-interior { position:absolute; inset:0; background:#0b1324; display:none; flex-direction:column; gap:10px; padding:12px; overflow-y:auto; z-index:45; pointer-events:auto; }
    .vc-city-interior.show { display:flex; }
    .vc-interior-head { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; background:#111c33; padding:8px 10px; border-radius:12px; border:1px solid rgba(255,255,255,0.14); }
    @media (min-width: 769px) {
      .vc-interior-head { padding-right:250px; }
    }
    .vc-city-back { background:#1e293b; color:#fff; border:1px solid rgba(255,255,255,0.22); border-radius:9px; padding:6px 10px; font-size:12px; font-weight:800; cursor:pointer; }
    .vc-interior-title { display:flex; flex-direction:column; }
    .vc-interior-title b { font-size:14px; color:#fde68a; }
    .vc-interior-title span { font-size:11px; color:#cbd5e1; }
    .vc-interior-resources { display:flex; gap:10px; font-size:12px; }
    .vc-estate-scene { background:#111c33; border:1px solid rgba(255,255,255,0.12); border-radius:12px; padding:10px; display:flex; flex-direction:column; gap:8px; }
    .vc-estate-banner { display:flex; justify-content:space-between; font-size:11px; font-weight:800; color:#fde68a; }
    .vc-estate-grid { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
    .vc-zone-card { background:#172542; border:1px solid rgba(255,255,255,0.12); border-radius:10px; padding:8px; display:flex; flex-direction:column; gap:4px; }
    .vc-zone-badge { font-size:9px; font-weight:900; color:#93c5fd; }
    .vc-zone-visual { background:rgba(15,23,42,0.6); border-radius:8px; padding:6px; text-align:center; font-size:15px; }
    .vc-zone-footer b { display:block; font-size:11px; color:#fff; }
    .vc-zone-footer small { font-size:10px; color:#94a3b8; }
    .vc-city-buildings { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; }
    .vc-building-card { background:#111c33; border:1px solid rgba(255,255,255,0.14); border-radius:12px; padding:8px; display:flex; flex-direction:column; gap:4px; font-size:11px; }
    .vc-building-card .icon { font-size:18px; }
    .vc-building-bonus { font-size:10px; color:#6ee7b7; font-weight:800; }
    .vc-building-card small { font-size:10px; color:#94a3b8; flex:1; }
    .vc-building-upgrade { background:#d97706; color:#fff; border:none; border-radius:8px; padding:6px; font-size:10px; font-weight:900; cursor:pointer; }
    .vc-building-upgrade:disabled { opacity:0.42; cursor:not-allowed; }
    .vc-supply-panel, .vc-guard-panel { background:#111c33; border:1px solid rgba(255,255,255,0.14); border-radius:12px; padding:10px; display:flex; flex-direction:column; gap:8px; }
    .vc-supply-head { display:flex; justify-content:space-between; font-size:11px; color:#fde68a; }
    .vc-supply-qty-top { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:11px; }
    .vc-supply-qty-controls { display:flex; align-items:center; gap:5px; }
    .vc-qty-btn { background:#1e293b; color:#fff; border:1px solid rgba(255,255,255,0.2); border-radius:7px; padding:4px 9px; font-weight:900; cursor:pointer; }
    .vc-qty-val { font-weight:900; min-width:22px; text-align:center; }
    .vc-supply-slider, .vc-deploy-slider { width:100%; }
    .vc-actions { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; }
    .vc-action { display:flex; flex-direction:column; align-items:center; gap:3px; padding:8px 6px; border-radius:10px; border:1px solid rgba(255,255,255,0.2); background:#1d4ed8; color:#fff; cursor:pointer; }
    .vc-action.wood { background:#78350f; border-color:#fcd34d; }
    .vc-action.food { background:#065f46; border-color:#6ee7b7; }
    .vc-action.farm { background:#3f6212; border-color:#bef264; }
    .vc-action b { font-size:11px; }
    .vc-action span { font-size:10px; color:#e2e8f0; }
    .vc-action:disabled { opacity:0.42; cursor:not-allowed; }
    .vc-guard-actions { display:flex; gap:8px; }
    .vc-guard-actions button { flex:1; background:#1e293b; color:#fff; border:1px solid rgba(255,255,255,0.2); border-radius:8px; padding:7px; font-size:11px; font-weight:800; cursor:pointer; }
    .vc-interior-status { font-size:11px; color:#93c5fd; text-align:center; padding:4px; }

    .vc-deploy-count-row { display:flex; align-items:center; justify-content:space-between; background:#1e293b; padding:8px 12px; border-radius:12px; }
    .vc-deploy-adjust { width:36px; height:36px; border-radius:10px; border:1px solid rgba(255,255,255,0.2); background:#0f172a; color:#fff; font-size:18px; font-weight:900; cursor:pointer; }
    .vc-deploy-count { font-size:22px; color:#fde68a; display:block; text-align:center; }
    .vc-deploy-count-label { font-size:10px; color:#94a3b8; display:block; text-align:center; }
    .vc-deploy-limits { display:flex; justify-content:space-between; font-size:11px; color:#94a3b8; }
    .vc-deploy-strength { display:flex; align-items:center; justify-content:space-between; background:#1e293b; padding:8px 10px; border-radius:10px; font-size:11px; font-weight:800; }
    .vc-deploy-strength.can-capture { border:1px solid #34d399; color:#6ee7b7; }
    .vc-deploy-strength.cannot-capture { border:1px solid #f87171; color:#fca5a5; }
    .vc-deploy-recommended { background:#2563eb; color:#fff; border:none; border-radius:8px; padding:5px 9px; font-size:10px; font-weight:900; cursor:pointer; }
    .vc-deploy-meta { font-size:11px; color:#cbd5e1; }
    .vc-deploy-actions, .vc-capital-buttons { display:flex; gap:8px; }
    .vc-deploy-action, .vc-capital-buttons button { flex:1; padding:10px; border-radius:10px; border:1px solid rgba(255,255,255,0.2); background:#1e293b; color:#fff; font-size:12px; font-weight:900; cursor:pointer; }
    .vc-deploy-action.confirm, .vc-capital-buttons button.danger { background:#dc2626; border-color:#fca5a5; }

    .vc-victory { position:absolute; inset:0; background:rgba(2,6,23,0.82); display:none; align-items:center; justify-content:center; padding:16px; z-index:60; pointer-events:auto; }
    .vc-victory.show { display:flex; }
    .vc-victorycard { background:#0f172a; border:2px solid #fbbf24; border-radius:18px; padding:22px 18px; text-align:center; max-width:360px; width:100%; display:flex; flex-direction:column; gap:10px; box-shadow:0 20px 50px rgba(0,0,0,0.75); }
    .vc-victorycard b { font-size:20px; color:#fde68a; }
    .vc-victorycard span { font-size:13px; color:#e2e8f0; }
    .vc-victory-restart { margin-top:6px; background:linear-gradient(135deg,#059669,#10b981); color:#fff; border:1px solid #6ee7b7; border-radius:12px; padding:12px 16px; font-size:14px; font-weight:900; cursor:pointer; }
    .vc-score-row { display:flex; align-items:center; gap:8px; padding:7px 8px; border-bottom:1px solid rgba(255,255,255,0.08); font-size:12px; }
    .vc-score-dot { width:10px; height:10px; border-radius:50%; }
    .vc-score-name { flex:1; font-weight:700; }
    .vc-score-vp { font-weight:900; color:#fde68a; }
  `;
  (document.head || root).appendChild(style);
  return style;
}
