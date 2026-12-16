export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;
export const PLAYER_FACTION = 'player';
export const BOT_FACTIONS = ['red', 'yellow', 'purple', 'orange', 'cyan'];
export const BOT_LABELS = {
  red: 'Xích Đế',
  yellow: 'Hoàng Kim',
  purple: 'Tử Vân',
  orange: 'Hỏa Long',
  cyan: 'Băng Hà',
  neutral: 'Trung Lập'
};
export const STARTING_CITY_IDS = {
  player: 'city_0'
};

export const SUPPLY_TROOP_LIMIT = 60;
export const MAX_FARM_LEVEL = 10;
export const MAX_CITY_LEVEL = 10;
export const WORKER_CREW_SIZE = 5;
export const GATHER_RADIUS_MAP_UNITS = 320;
export const MIN_GARRISON_KEEP = 2;

const FACTION_PALETTE = {
  player: '#2f9e66',
  red: '#d94b43',
  yellow: '#d99b26',
  purple: '#8854d0',
  orange: '#e67e22',
  cyan: '#17a2b8',
  neutral: '#7f8c8d'
};

export function ownerColor(factionId, config) {
  if (!factionId) return FACTION_PALETTE.neutral;
  const custom = config?.factions?.[factionId]?.color || config?.colors?.[factionId];
  return custom || FACTION_PALETTE[factionId] || FACTION_PALETTE.neutral;
}

export function ownerLabel(factionId) {
  if (factionId === PLAYER_FACTION) return 'THÀNH CỦA BẠN';
  if (!factionId || factionId === 'neutral') return 'THÀNH TRUNG LẬP';
  return `PHE ${BOT_LABELS[factionId]?.toUpperCase() || factionId.toUpperCase()}`;
}

export function worldPosition(entity) {
  const rawX = Number(entity?.x ?? 500);
  const rawY = Number(entity?.y ?? 500);
  if (Math.abs(rawX) <= 45 && Math.abs(rawY) <= 45) {
    return { x: rawX, z: rawY };
  }
  if (rawX >= -20 && rawX <= 1020 && rawY >= -20 && rawY <= 1020) {
    return {
      x: (rawX - 500) * 0.072,
      z: (rawY - 500) * 0.072
    };
  }
  return { x: rawX * 0.072, z: rawY * 0.072 };
}

export function mapPosition(vec3) {
  const x = Math.max(40, Math.min(960, Math.round(vec3.x / 0.072 + 500)));
  const y = Math.max(40, Math.min(960, Math.round(vec3.z / 0.072 + 500)));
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

export function getCityTroopRegenRate(city, hasFood = true) {
  const lvl = Math.max(1, Math.floor(city?.level || 1));
  const bLvl = Math.max(1, Math.floor(city?.barracksLevel || 1));
  const base = 0.85 + (lvl - 1) * 0.22 + (bLvl - 1) * 0.28;
  return hasFood ? base : base * 0.35;
}

export function getCityGoldIncomeRate(city) {
  const lvl = Math.max(1, Math.floor(city?.level || 1));
  const fLvl = Math.max(0, Math.floor(city?.farmLevel || 0));
  return 1.6 + (lvl - 1) * 0.65 + fLvl * 0.35;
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

export function getArmyUpkeepCost(armyCount) {
  if (armyCount <= 100) return { goldPerSec: 0, foodPerSec: 0 };
  const excess = armyCount - 100;
  return {
    goldPerSec: Number((excess * 0.015).toFixed(1)),
    foodPerSec: Number((excess * 0.01).toFixed(1))
  };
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
  if (!state?.capitalProtected || !city) return false;
  if (city.isCapital) return true;
  if (city.id === STARTING_CITY_IDS.player && city.owner === PLAYER_FACTION) return true;
  return false;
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
  if (Array.isArray(cityA.neighbors) && cityA.neighbors.includes(cityB.id)) return true;
  if (Array.isArray(cityB.neighbors) && cityB.neighbors.includes(cityA.id)) return true;
  const routes = state?.routes || state?.connections || state?.edges || [];
  for (const r of routes) {
    const a = Array.isArray(r) ? r[0] : (r.from || r.a || r.source);
    const b = Array.isArray(r) ? r[1] : (r.to || r.b || r.target);
    if ((a === cityA.id && b === cityB.id) || (b === cityA.id && a === cityB.id)) return true;
  }
  const dist = Math.hypot((cityA.x || 0) - (cityB.x || 0), (cityA.y || 0) - (cityB.y || 0));
  return dist <= 340;
}

export function getAttackAvailability(state, targetCity) {
  if (!targetCity || targetCity.owner === PLAYER_FACTION || isProtectedCapital(state, targetCity)) {
    return { canAttack: false, reason: 'Protected or allied' };
  }
  const allies = (state.territories || []).filter((c) => c.owner === PLAYER_FACTION && Math.floor(c.units) > 1);
  if (allies.length === 0) return { canAttack: false, reason: 'No troops' };
  const connected = allies.filter((c) => areCitiesConnected(state, c, targetCity));
  return {
    canAttack: connected.length > 0 || allies.length > 0,
    connectedCount: connected.length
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
    stone: new THREE.MeshStandardMaterial({ color: '#c4b89f', roughness: 0.86 }),
    stoneDark: new THREE.MeshStandardMaterial({ color: '#8d816b', roughness: 0.9 }),
    roof: new THREE.MeshStandardMaterial({ color: '#9c4134', roughness: 0.72 }),
    wood: new THREE.MeshStandardMaterial({ color: '#6b472b', roughness: 0.88 }),
    goldTrim: new THREE.MeshStandardMaterial({ color: '#e5b84b', metalness: 0.65, roughness: 0.3 }),
    pole: new THREE.MeshStandardMaterial({ color: '#543822', roughness: 0.85 })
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

export function createFallbackTerrainTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(256, 256, 20, 256, 256, 256);
  grad.addColorStop(0, '#5a9451');
  grad.addColorStop(0.65, '#467d43');
  grad.addColorStop(1, '#3b6a38');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 650; i += 1) {
    const x = (Math.sin(i * 12.9898) * 0.5 + 0.5) * 512;
    const y = (Math.sin(i * 78.233) * 0.5 + 0.5) * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 185, 95, 0.14)' : 'rgba(32, 65, 34, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y, 4 + (i % 9), 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createIslandLayer(THREE, scene, { radiusX, radiusZ, y, phase = 0, material }) {
  const shape = new THREE.Shape();
  const segments = 64;
  for (let i = 0; i <= segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    const wobble = 1 + 0.035 * Math.sin(a * 5 + phase) + 0.02 * Math.cos(a * 3 - phase);
    const x = Math.cos(a) * radiusX * wobble;
    const z = Math.sin(a) * radiusZ * wobble;
    if (i === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  }
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = y;
  scene.add(mesh);
  return mesh;
}

export function createLake(THREE, scene, x, z, rx, rz, sandMat, waterMat) {
  const sand = new THREE.Mesh(new THREE.CircleGeometry(1, 20), sandMat);
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(x, -0.115, z);
  sand.scale.set(rx * 1.18, rz * 1.18, 1);
  scene.add(sand);

  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 20), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(x, -0.105, z);
  water.scale.set(rx, rz, 1);
  scene.add(water);
}

export function createTerritoryRegions(THREE, scene, territories, positionsMap, config) {
  const regions = new Map();
  const ringGeo = new THREE.RingGeometry(1.45, 1.62, 24);
  const fillGeo = new THREE.CircleGeometry(1.45, 24);
  for (const city of territories) {
    const pos = positionsMap.get(city.id) || worldPosition(city);
    const tint = ownerColor(city.owner, config);
    const fillMat = new THREE.MeshBasicMaterial({
      color: tint,
      transparent: true,
      opacity: city.owner === 'neutral' ? 0.05 : 0.11,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: tint,
      transparent: true,
      opacity: city.owner === 'neutral' ? 0.18 : 0.34,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const fill = new THREE.Mesh(fillGeo, fillMat);
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(pos.x, -0.11, pos.z);
    scene.add(fill);

    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, -0.108, pos.z);
    scene.add(ring);

    regions.set(city.id, { fill, ring, owner: city.owner });
  }
  return regions;
}

export function updateTerritoryRegionOwner(regions, cityId, owner, tint) {
  const entry = regions?.get(cityId);
  if (!entry || entry.owner === owner) return;
  entry.owner = owner;
  entry.fill.material.color.set(tint);
  entry.fill.material.opacity = owner === 'neutral' ? 0.05 : 0.12;
  entry.ring.material.color.set(tint);
  entry.ring.material.opacity = owner === 'neutral' ? 0.18 : 0.38;
}

export function disposeTerritoryRegions(scene, regions) {
  if (!regions) return;
  for (const entry of regions.values()) {
    scene.remove(entry.fill);
    scene.remove(entry.ring);
    entry.fill.geometry.dispose();
    entry.fill.material.dispose();
    entry.ring.geometry.dispose();
    entry.ring.material.dispose();
  }
  regions.clear();
}

export function createRouteDots(THREE, scene, territories, positionsMap) {
  const points = [];
  const seen = new Set();
  for (const city of territories) {
    const a = positionsMap.get(city.id) || worldPosition(city);
    for (const neighborId of city.neighbors || []) {
      const pair = [city.id, neighborId].sort().join('::');
      if (seen.has(pair)) continue;
      seen.add(pair);
      const b = positionsMap.get(neighborId);
      if (!b) continue;
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(4, Math.floor(dist / 0.55));
      for (let s = 2; s <= steps - 2; s += 1) {
        const t = s / steps;
        points.push(new THREE.Vector3(a.x + (b.x - a.x) * t, -0.095, a.z + (b.z - a.z) * t));
      }
    }
  }
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const mat = new THREE.PointsMaterial({ color: '#f3e5be', size: 0.16, transparent: true, opacity: 0.65 });
  const dots = new THREE.Points(geo, mat);
  scene.add(dots);
  return dots;
}

export function createContactShadow(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(15, 22, 16, 0.46)');
  grad.addColorStop(1, 'rgba(15, 22, 16, 0)');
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
  const grad = ctx.createRadialGradient(32, 32, 6, 32, 32, 30);
  grad.addColorStop(0, 'rgba(132, 114, 78, 0.55)');
  grad.addColorStop(1, 'rgba(132, 114, 78, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(canvas);
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
}

export function createFortress(THREE, owner, config, level, sharedMats, flagMat) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const flagCloths = [];
  const lvl = Math.max(1, Math.floor(level || 1));

  // Outer stone curtain wall (contained inside radius ~0.68 before scale)
  const wallHeight = 0.34;
  const wallSegments = [
    { w: 1.06, d: 0.12, x: 0, z: -0.48 },
    { w: 0.34, d: 0.12, x: -0.36, z: 0.48 },
    { w: 0.34, d: 0.12, x: 0.36, z: 0.48 },
    { w: 0.12, d: 1.06, x: -0.48, z: 0 },
    { w: 0.12, d: 1.06, x: 0.48, z: 0 }
  ];
  for (const seg of wallSegments) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(seg.w, wallHeight, seg.d), sharedMats.stone);
    wall.position.set(seg.x, wallHeight * 0.5, seg.z);
    body.add(wall);
  }

  // Front gatehouse arch
  const gateL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.2), sharedMats.stoneDark);
  gateL.position.set(-0.18, 0.22, 0.5);
  const gateR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.2), sharedMats.stoneDark);
  gateR.position.set(0.18, 0.22, 0.5);
  const gateTop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.22), sharedMats.wood);
  gateTop.position.set(0, 0.42, 0.5);
  body.add(gateL, gateR, gateTop);

  // Corner towers for level >= 2
  if (lvl >= 2) {
    const towerHeight = lvl >= 4 ? 0.64 : 0.5;
    for (const [tx, tz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, towerHeight, 8), sharedMats.stoneDark);
      tower.position.set(tx, towerHeight * 0.5, tz);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.22, 8), sharedMats.roof);
      cap.position.set(tx, towerHeight + 0.11, tz);
      body.add(tower, cap);
    }
  }

  // Central keep
  const keepHeight = lvl >= 5 ? 0.92 : lvl >= 3 ? 0.72 : 0.56;
  const keepWidth = lvl >= 4 ? 0.54 : 0.44;
  const keep = new THREE.Mesh(new THREE.BoxGeometry(keepWidth, keepHeight, keepWidth), sharedMats.stone);
  keep.position.set(0, keepHeight * 0.5, -0.05);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(keepWidth * 0.85, 0.34, 4), lvl >= 5 ? sharedMats.goldTrim : sharedMats.roof);
  roof.rotation.y = Math.PI / 4;
  roof.position.set(0, keepHeight + 0.17, -0.05);
  body.add(keep, roof);

  // Flagpole & waving banner
  const poleY = keepHeight + 0.32;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.48, 6), sharedMats.pole);
  pole.position.set(0, poleY + 0.24, -0.05);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.18), flagMat);
  flag.position.set(0.16, poleY + 0.36, -0.05);
  flag.userData.wavePhase = (lvl * 1.1) % 6.28;
  flagCloths.push(flag);
  body.add(pole, flag);

  root.add(body);
  root.userData.body = body;
  root.userData.flagCloths = flagCloths;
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
  ctx.fillStyle = isAlly ? 'rgba(13, 34, 24, 0.88)' : 'rgba(18, 22, 30, 0.86)';
  ctx.beginPath();
  ctx.roundRect(pad, pad, width - pad * 2, height - pad * 2, r);
  ctx.fill();

  ctx.lineWidth = actionMarker === 'attackable' ? 3.5 : 2.5;
  ctx.strokeStyle = actionMarker === 'attackable' ? '#ff7675' : tint;
  ctx.stroke();

  const prefix = actionMarker === 'attackable' ? '⚔ ' : actionMarker === 'capital' ? '🛡 ' : '';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.round(height * 0.3)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${prefix}${title}`, width * 0.5, height * 0.36, width - 20);

  ctx.fillStyle = actionMarker === 'attackable' ? '#ffeaa7' : '#d2dae2';
  ctx.font = `600 ${Math.round(height * 0.25)}px system-ui, sans-serif`;
  ctx.fillText(subtitle, width * 0.5, height * 0.7, width - 20);
  texture.needsUpdate = true;
}

export function disposeObjectTree(root, skipMatSet = null) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!skipMatSet || !skipMatSet.has(m)) m.dispose();
      }
    }
  });
}

export function addStyle(root) {
  const style = document.createElement('style');
  style.textContent = `
    .vc-hud { position:absolute; inset:0; pointer-events:none; font-family:system-ui,-apple-system,sans-serif; color:#f5f6fa; z-index:10; user-select:none; }
    .vc-hud button, .vc-hud input { pointer-events:auto; font-family:inherit; }
    .vc-top { position:absolute; top:10px; left:10px; right:10px; display:flex; flex-direction:column; gap:6px; }
    .vc-headrow { display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .vc-title { margin:0; font-size:15px; font-weight:900; letter-spacing:0.6px; color:#ffeaa7; text-shadow:0 2px 6px rgba(0,0,0,0.75); }
    .vc-head-controls { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
    .vc-mini-ctrl { background:rgba(17,24,39,0.88); color:#f8fafc; border:1px solid rgba(255,255,255,0.22); border-radius:10px; padding:6px 10px; font-size:12px; font-weight:800; cursor:pointer; box-shadow:0 3px 10px rgba(0,0,0,0.35); }
    .vc-mini-ctrl:active { transform:scale(0.96); }
    .vc-mini-ctrl.restart { background:linear-gradient(135deg,#b45309,#d97706); border-color:#fcd34d; color:#fff; }
    .vc-card { background:rgba(15,23,42,0.86); border:1px solid rgba(255,255,255,0.14); border-radius:12px; backdrop-filter:blur(6px); box-shadow:0 6px 18px rgba(0,0,0,0.35); }
    .vc-stats { display:grid; grid-template-columns:repeat(4,1fr); padding:6px 8px; gap:4px; text-align:center; }
    .vc-stat { display:flex; flex-direction:column; align-items:center; justify-content:center; background:transparent; border:none; color:inherit; padding:2px; border-radius:8px; }
    .vc-stat b { font-size:13px; color:#fff; }
    .vc-stat span { font-size:9px; color:#94a3b8; font-weight:700; }
    .vc-stat.warn b { color:#ff7675; }
    .vc-score-button { cursor:pointer; background:rgba(255,255,255,0.06); }
    .vc-resources { display:flex; justify-content:space-around; padding:5px 10px; font-size:12px; }
    .vc-resource { display:flex; align-items:center; gap:5px; }
    .vc-map-legend { display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:11px; padding:0 4px; text-shadow:0 1px 4px rgba(0,0,0,0.8); }
    .vc-upkeep-pill { background:rgba(15,23,42,0.8); padding:3px 8px; border-radius:999px; border:1px solid rgba(255,255,255,0.14); color:#a7f3d0; font-weight:700; }
    .vc-upkeep-pill.drain { color:#fca5a5; border-color:rgba(248,113,113,0.45); }
    .vc-legend-dots { display:flex; gap:8px; background:rgba(15,23,42,0.75); padding:3px 8px; border-radius:999px; }
    .vc-attack-banner { display:none; align-items:center; justify-content:space-between; gap:8px; background:linear-gradient(135deg,rgba(185,28,28,0.94),rgba(220,38,38,0.94)); border:1px solid #fca5a5; border-radius:12px; padding:8px 12px; font-size:12px; font-weight:800; box-shadow:0 6px 18px rgba(185,28,28,0.45); pointer-events:auto; }
    .vc-attack-banner.show { display:flex; }
    .vc-attack-banner button { background:#fff; color:#991b1b; border:none; border-radius:8px; padding:4px 10px; font-weight:900; font-size:11px; cursor:pointer; }
    .vc-battle-toast { display:none; align-items:center; gap:10px; padding:9px 12px; border-radius:12px; background:rgba(6,78,59,0.94); border:1px solid #6ee7b7; box-shadow:0 8px 20px rgba(0,0,0,0.45); }
    .vc-battle-toast.lose { background:rgba(127,29,29,0.94); border-color:#fca5a5; }
    .vc-battle-toast.show { display:flex; }
    .vc-bt-icon { font-size:20px; }
    .vc-bt-title { font-size:12px; font-weight:900; }
    .vc-bt-desc { font-size:11px; color:#e2e8f0; }

    .vc-bottom { position:absolute; left:10px; right:10px; bottom:10px; padding:10px; display:flex; flex-direction:column; gap:8px; pointer-events:auto; }
    .vc-capital-action { display:none; width:100%; background:#991b1b; color:#fff; border:1px solid #fca5a5; border-radius:9px; padding:6px 10px; font-size:11px; font-weight:800; cursor:pointer; }
    .vc-capital-action.visible { display:block; }
    .vc-bottom-row { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
    .vc-bottom-info { flex:1; min-width:150px; }
    .vc-cityname { font-size:14px; font-weight:900; color:#fde68a; }
    .vc-citystats { font-size:12px; color:#cbd5e1; font-weight:700; }
    .vc-status { font-size:11px; color:#94a3b8; margin-top:2px; line-height:1.3; }
    .vc-bottom-btns { display:flex; gap:6px; flex-wrap:wrap; }
    .vc-enter-main-btn { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; min-width:74px; padding:8px 10px; border-radius:11px; border:1px solid rgba(255,255,255,0.22); background:linear-gradient(135deg,#1d4ed8,#2563eb); color:#fff; font-size:10px; font-weight:900; cursor:pointer; }
    .vc-enter-main-btn.attack { background:linear-gradient(135deg,#b91c1c,#ef4444); border-color:#fca5a5; }
    .vc-enter-main-btn.attack.active { background:linear-gradient(135deg,#f59e0b,#d97706); border-color:#fef08a; }
    .vc-enter-main-btn.gather { background:linear-gradient(135deg,#047857,#10b981); border-color:#6ee7b7; }
    .vc-enter-main-btn:disabled { opacity:0.45; cursor:not-allowed; }
    .vc-editnote { display:none; font-size:11px; color:#fde68a; text-align:center; }
    .vc-hud.vc-edit .vc-editnote { display:block; }
    .vc-hud.vc-edit .vc-bottom-btns { display:none; }

    .vc-city-modal, .vc-deployment, .vc-scoreboard, .vc-capital-confirm, .vc-restart-confirm { position:absolute; inset:0; background:rgba(2,6,23,0.72); display:none; align-items:center; justify-content:center; padding:14px; z-index:40; pointer-events:auto; }
    .vc-city-modal.show, .vc-deployment.show, .vc-scoreboard.show, .vc-capital-confirm.show, .vc-restart-confirm.show { display:flex; }
    .vc-ml-card, .vc-deploy-card, .vc-scorecard, .vc-capital-card { width:100%; max-width:420px; background:#0f172a; border:1px solid rgba(255,255,255,0.18); border-radius:16px; padding:14px; box-shadow:0 18px 40px rgba(0,0,0,0.65); display:flex; flex-direction:column; gap:10px; }
    .vc-ml-head, .vc-deploy-head, .vc-scorehead { display:flex; align-items:center; justify-content:space-between; }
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
