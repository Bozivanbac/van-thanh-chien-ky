/**
 * Pure strategy rules for Vạn Thành Chiến Kỳ.
 * An 81-city kingdom map, six rival lords, per-second recruitment, city guards
 * and resource haulers (capped at 100 supply troops for the player).
 * Friendly cities can be reinforced with one tap;
 * battles resolve when infantry, cavalry or knights arrive at a hostile fortress.
 */

export const MAX_DT = 0.11;
export const BOT_TURN_BASE_INTERVAL = 10;
export const BOT_TURN_INTERVAL_STEP = 1;
export const PLAYER_FACTION = 'player';
export const BOT_FACTIONS = Object.freeze(['bot_ember', 'bot_iris', 'bot_azure', 'bot_jade', 'bot_ash', 'bot_sand']);
export const BOT_LABELS = Object.freeze({ bot_ember: 'Hỏa', bot_iris: 'Tím', bot_azure: 'Lam', bot_jade: 'Lục', bot_ash: 'Tro', bot_sand: 'Cát' });
export const CITY_COLUMNS = 9;
export const CITY_ROWS = 9;
export const CITY_COUNT = CITY_COLUMNS * CITY_ROWS;
export const MAX_CITY_LEVEL = 100;
export const BASE_CITY_DEFENSE = 70;
export const FIRST_UPGRADE_DEFENSE_MULTIPLIER = 1.2;
export const DEFENSE_GROWTH_PER_LEVEL = 1.17;
export const DEFENSE_BONUS_PER_LEVEL = 0.10;
export const MAX_DEFENSE_BONUS = 0.75;
export const TROOPS_PER_LEVEL_PER_SECOND = 5;
export const BARRACKS_RECRUIT_BONUS = 2;
export const BARRACKS_STRENGTH_BONUS = 0.04;
export const PASTURE_FOOD_PER_LEVEL_PER_SECOND = 1;
export const GOLD_PER_LEVEL_PER_SECOND = 5;
export const UPGRADE_COST_PER_LEVEL = 12;
export const UPGRADE_COST_GROWTH = 1.18;
export const WOOD_COST_PER_LEVEL = 30;
export const WORKER_CREW_SIZE = 1;
export const PLAYER_MAX_SUPPLY_TROOPS = 100;
export const WORKER_CARRY_CAPACITY = 500;
export const WOOD_PER_TEAM_PER_SECOND = 6;
export const FOOD_PER_TEAM_PER_SECOND = 9;
export const FARM_FOOD_PER_TEAM_PER_SECOND = 7;
export const FARM_FOOD_BONUS_PER_LEVEL = 2;
export const FOOD_PER_SOLDIER_PER_SECOND = 0.008;
export const BOT_FOOD_PER_CITY_PER_SECOND = 1.5;
export const BOT_MAX_WORKER_TEAMS_PER_FACTION = 10;
export const RESOURCE_SITE_YIELD = 1000;
export const RESOURCE_RESPAWN_MIN_SECONDS = 60;
export const RESOURCE_RESPAWN_MAX_SECONDS = 120;
export const VP_PER_CITY_LEVEL = 20;
export const VP_GROWTH_PER_LEVEL = 1.10;
export const VP_PER_TROOP_PRODUCED = 0.0005;
export const MIN_RIVAL_CAPTURE_VP = 20;
export const STARTING_CITY_IDS = Object.freeze({ player: 'city_40', bot_ember: 'city_0', bot_iris: 'city_4', bot_azure: 'city_8', bot_jade: 'city_80', bot_ash: 'city_72', bot_sand: 'city_76' });

const CITY_NAMES_BASE = Object.freeze([
  'Vạn An', 'Cổ Trấn', 'Bắc Môn', 'Nhạc Lĩnh', 'Hạc Lâm', 'Hỏa Thành', 'Nam Sơn',
  'Tây Đồ', 'Phúc Lộc', 'Trà Cốc', 'Sao Mai', 'Ngọc Môn', 'Đại Đô', 'Thiên Mã',
  'Vân Thành', 'Lạc Thủy', 'Lam Khê', 'Túc Sơn', 'Bình Nguyên', 'An Lộc', 'Tùng Lâm',
  'Gia Trại', 'Kim Giang', 'Minh Châu', 'Tân Mộc', 'Hỏa Vũ', 'Hạ Long', 'Thanh Trì',
  'Hồng Lĩnh', 'Tử Kinh', 'Bạch Hà', 'Trường Sơn', 'Ngân Giang', 'Bình Sa', 'Thiên Phúc',
  'Linh Sơn', 'Cẩm Tú', 'Thạch Môn', 'Hải Vân', 'Lạc Viên', 'Vọng Nguyệt', 'Tử Thành'
]);

function createCityNames() {
  const prefixes = ['Thanh', 'Vạn', 'Linh', 'Ngọc', 'Thạch', 'Phù', 'Thiên', 'Minh', 'Kim', 'Lam', 'Long', 'Sơn', 'Hải', 'Tân', 'Bạch', 'Hồng', 'Tử', 'Cẩm', 'An', 'Bình', 'Đông', 'Tây', 'Nam', 'Bắc', 'Vân', 'Lạc', 'Hoàng', 'Trúc', 'Mộc', 'Phúc'];
  const suffixes = ['An', 'Lộc', 'Châu', 'Giang', 'Thành', 'Sơn', 'Hà', 'Môn', 'Lĩnh', 'Khê', 'Viên', 'Trấn', 'Cốc', 'Phong', 'Hải', 'Mã', 'Vân', 'Tú', 'Nguyệt', 'Nguyên', 'Sa', 'Đô', 'Đình', 'Hòa', 'Tùng', 'Lâm', 'Bình', 'Long', 'Phúc', 'Ngọc'];
  const names = [...CITY_NAMES_BASE];
  const seen = new Set(names);
  for (const prefix of prefixes) {
    for (const suffix of suffixes) {
      const name = `${prefix} ${suffix}`;
      if (!seen.has(name)) {
        names.push(name);
        seen.add(name);
      }
      if (names.length >= CITY_COUNT) return Object.freeze(names.slice(0, CITY_COUNT));
    }
  }
  return Object.freeze(names.slice(0, CITY_COUNT));
}

const CITY_NAMES = createCityNames();
const LEVEL_TWO_NEUTRALS = new Set([12, 21, 28, 36, 45, 56, 64]);

function cityDefenseBase(level) {
  const cityLevel = Math.max(1, Math.floor(Number(level) || 1));
  if (cityLevel === 1) return BASE_CITY_DEFENSE;
  return Math.round(BASE_CITY_DEFENSE * FIRST_UPGRADE_DEFENSE_MULTIPLIER * DEFENSE_GROWTH_PER_LEVEL ** (cityLevel - 2));
}

export function getCityLevelVP(level) {
  const cityLevel = Math.max(1, Math.floor(Number(level) || 1));
  return Math.floor(VP_PER_CITY_LEVEL * VP_GROWTH_PER_LEVEL ** (cityLevel - 1));
}

const CITY_BUILDING_RULES = Object.freeze({
  barracks: { field: 'barracksLevel', initialLevel: 1, maxLevel: 10, title: 'Trại lính', goldBase: 35, goldStep: 20, woodBase: 40, woodStep: 20 },
  farm: { field: 'farmLevel', initialLevel: 0, maxLevel: 6, title: 'Đất trồng trọt', goldBase: 25, goldStep: 20, woodBase: 35, woodStep: 20 },
  pasture: { field: 'pastureLevel', initialLevel: 0, maxLevel: 5, title: 'Trang trại chăn nuôi', goldBase: 20, goldStep: 15, woodBase: 30, woodStep: 18 }
});

export function getCityBuildingInfo(city, type) {
  const rules = CITY_BUILDING_RULES[type];
  if (!city || !rules) return null;
  const level = Math.max(rules.initialLevel, Math.floor(Number(city[rules.field]) || 0));
  let effect;
  if (type === 'barracks') {
    const recruits = city.level * TROOPS_PER_LEVEL_PER_SECOND + Math.max(0, level - 1) * BARRACKS_RECRUIT_BONUS;
    const strength = Math.round(Math.max(0, level - 1) * BARRACKS_STRENGTH_BONUS * 100);
    effect = `${recruits} lính/giây${strength ? ` · +${strength}% quân lực` : ''}`;
  }
  else if (type === 'farm') effect = `${getFarmWorkerOutput(city.level, level)} thức ăn/đội nông dân/giây`;
  else effect = `${level * PASTURE_FOOD_PER_LEVEL_PER_SECOND} thức ăn/giây`;
  const maxed = level >= rules.maxLevel;
  return {
    type,
    title: rules.title,
    level,
    maxLevel: rules.maxLevel,
    effect,
    goldCost: maxed ? null : rules.goldBase + level * rules.goldStep,
    woodCost: maxed ? null : rules.woodBase + level * rules.woodStep
  };
}

function createSeededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let next = value;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

function createRandomCityPositions() {
  const random = createSeededRandom(0x51A7C0DE);
  const positions = Array(CITY_COUNT).fill(null);
  const startCapitals = [
    [0, 0], [4, Math.PI / 3], [8, (2 * Math.PI) / 3],
    [72, Math.PI], [76, (4 * Math.PI) / 3], [80, (5 * Math.PI) / 3]
  ];
  positions[40] = { x: 0, y: 0 };
  for (const [cityIndex, baseAngle] of startCapitals) {
    const angle = baseAngle + (random() - 0.5) * 0.05;
    const radius = 1120 + (random() - 0.5) * 70;
    positions[cityIndex] = {
      x: Math.round(Math.cos(angle) * radius),
      y: Math.round(Math.sin(angle) * radius)
    };
  }

  for (let cityIndex = 0; cityIndex < CITY_COUNT; cityIndex += 1) {
    if (positions[cityIndex]) continue;
    let best = null;
    let bestDistance = -1;
    for (let sample = 0; sample < 64; sample += 1) {
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * 1300;
      const candidate = {
        x: Math.round(Math.cos(angle) * radius),
        y: Math.round(Math.sin(angle) * radius)
      };
      let nearestDistance = Infinity;
      for (const placed of positions) {
        if (!placed) continue;
        nearestDistance = Math.min(nearestDistance, Math.hypot(candidate.x - placed.x, candidate.y - placed.y));
      }
      if (nearestDistance > bestDistance) {
        bestDistance = nearestDistance;
        best = candidate;
      }
    }
    positions[cityIndex] = best;
  }
  return positions;
}

function createSpatialNeighbors(positions) {
  const neighborSets = positions.map(() => new Set());
  for (let cityIndex = 0; cityIndex < positions.length; cityIndex += 1) {
    const source = positions[cityIndex];
    const nearest = positions
      .map((position, otherIndex) => ({
        otherIndex,
        distance: Math.hypot(source.x - position.x, source.y - position.y)
      }))
      .filter((entry) => entry.otherIndex !== cityIndex)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 6);
    for (const entry of nearest) {
      neighborSets[cityIndex].add(entry.otherIndex);
      neighborSets[entry.otherIndex].add(cityIndex);
    }
  }
  return neighborSets.map((neighbors) => [...neighbors].map((index) => `city_${index}`));
}

function createTerritorySeeds() {
  const positions = createRandomCityPositions();
  const spatialNeighbors = createSpatialNeighbors(positions);
  return CITY_NAMES.map((name, index) => {
    let owner = 'neutral';
    if (index === 40) owner = PLAYER_FACTION;
    if (index === 0) owner = 'bot_ember';
    if (index === 4) owner = 'bot_iris';
    if (index === 8) owner = 'bot_azure';
    if (index === 80) owner = 'bot_jade';
    if (index === 72) owner = 'bot_ash';
    if (index === 76) owner = 'bot_sand';

    const level = owner === 'neutral' && LEVEL_TWO_NEUTRALS.has(index) ? 2 : 1;
    return {
      id: `city_${index}`,
      name,
      owner,
      level,
      units: owner === 'neutral' ? cityDefenseBase(level) : 250,
      neighbors: spatialNeighbors[index],
      x: positions[index].x,
      y: positions[index].y
    };
  });
}

export const TERRITORY_SEEDS = Object.freeze(createTerritorySeeds());

function createResourceSiteSeeds() {
  const sites = [];
  const goldenAngle = 2.399963229728653;
  const resourcePosition = (city, index, phase) => {
    const angle = index * goldenAngle + phase;
    const radius = 68 + ((index * 17 + Math.round(phase * 11)) % 24);
    return {
      x: Math.round(city.x + Math.cos(angle) * radius),
      y: Math.round(city.y + Math.sin(angle) * radius)
    };
  };
  const makeSite = (id, type, city, index, phase) => {
    const position = resourcePosition(city, index, phase);
    const delayRange = RESOURCE_RESPAWN_MAX_SECONDS - RESOURCE_RESPAWN_MIN_SECONDS + 1;
    return {
      id, type, ...position,
      stock: RESOURCE_SITE_YIELD,
      maxStock: RESOURCE_SITE_YIELD,
      regrowDelay: RESOURCE_RESPAWN_MIN_SECONDS + ((index * 23 + Math.round(phase * 17)) % delayRange),
      respawnTimer: 0,
      depleted: false
    };
  };
  for (let index = 0; index < TERRITORY_SEEDS.length; index += 1) {
    const city = TERRITORY_SEEDS[index];
    if (index % 3 === 0) sites.push(makeSite(`forest_${index}`, 'wood', city, index, 0.25));
    if (index % 4 === 1) sites.push(makeSite(`hunting_${index}`, 'food', city, index, 2.2));
    if (index % 4 === 2) sites.push(makeSite(`farm_${index}`, 'farm', city, index, 4.4));
  }
  return sites;
}

export const RESOURCE_SITE_SEEDS = Object.freeze(createResourceSiteSeeds());

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

export function createInitialState(config = {}) {
  const startingTroops = Math.floor(clampNumber(config.startingTroops, 20, 9999, 250));
  const botStartingTroops = Math.floor(clampNumber(config.botStartingTroops, 20, 9999, 250));
  const startingGold = Math.floor(clampNumber(config.startingGold, 0, 100000, 100));
  const startingWood = Math.floor(clampNumber(config.startingWood, 0, 100000, 100));
  const startingFood = Math.floor(clampNumber(config.startingFood, 0, 100000, 500));
  const layout = config.layout || {};

  const territories = TERRITORY_SEEDS.map((seed) => {
    const position = layout[seed.id] || {};
    let units = seed.units;
    if (seed.owner === PLAYER_FACTION) units = startingTroops;
    else if (BOT_FACTIONS.includes(seed.owner)) units = botStartingTroops;
    return {
      ...seed,
      neighbors: [...seed.neighbors],
      units,
      guardUnits: Math.max(0, seed.guardUnits || 0),
      barracksLevel: Math.max(1, seed.barracksLevel || 1),
      farmLevel: Math.max(0, seed.farmLevel || 0),
      pastureLevel: Math.max(0, seed.pastureLevel || 0),
      x: clampNumber(position.x, -1800, 1800, seed.x),
      y: clampNumber(position.y, -1800, 1800, seed.y)
    };
  });

  return {
    territories,
    selectedSource: STARTING_CITY_IDS.player,
    sourceSelectionExplicit: false,
    selectedTarget: null,
    pendingSourceId: null,
    capitalProtected: true,
    gold: startingGold,
    wood: startingWood,
    food: startingFood,
    elapsed: 0,
    scoutedCities: {},
    scouts: [],
    troopsProduced: Object.fromEntries([PLAYER_FACTION, ...BOT_FACTIONS].map((factionId) => [
      factionId,
      factionId === PLAYER_FACTION ? startingTroops : botStartingTroops
    ])),
    botResources: Object.fromEntries(BOT_FACTIONS.map((factionId) => [factionId, { gold: 180, wood: 160, food: 500 }])),
    botTurnCounts: Object.fromEntries(BOT_FACTIONS.map((factionId) => [factionId, 0])),
    incomeTimer: 0,
    resourceSites: RESOURCE_SITE_SEEDS.map((site) => ({ ...site })),
    workerTeams: [],
    nextWorkerTeamId: 1,
    aiTimers: Object.fromEntries(BOT_FACTIONS.map((factionId, index) => [factionId, 0.45 + index * 0.38])),
    effects: [],
    marches: [],
    nextMarchId: 1,
    lastAction: null,
    lastBotAction: null,
    winner: null
  };
}

export function getTerritory(state, id) {
  return state.territories.find((territory) => territory.id === id) || null;
}

export function isProtectedCapital(state, territory) {
  return Boolean(state.capitalProtected && territory?.id === STARTING_CITY_IDS.player && territory.owner === PLAYER_FACTION);
}

export function abandonCapitalProtection(state) {
  if (!state.capitalProtected) return { action: 'already-abandoned', message: 'Thành chính đã bỏ bảo hộ.' };
  state.capitalProtected = false;
  const message = 'Đã bỏ bảo hộ thành chính — địch giờ có thể chiếm được!';
  state.lastAction = { type: 'capital-unprotected', message };
  return { action: 'unprotected', message };
}

export function getFactionCount(state, factionId) {
  return state.territories.reduce((count, territory) => count + (territory.owner === factionId ? 1 : 0), 0);
}

export function getFactionTroopCount(state, factionId) {
  const stationed = state.territories.reduce((count, territory) => count + (territory.owner === factionId ? territory.units + (territory.guardUnits || 0) : 0), 0);
  const marching = (state.marches || []).reduce((count, march) => count + (march.factionId === factionId ? march.troops : 0), 0);
  const workers = state.workerTeams.reduce((count, team) => count + ((team.factionId || PLAYER_FACTION) === factionId ? team.workers : 0), 0);
  return stationed + marching + workers;
}

export function getPlayerSupplyTroopCount(state) {
  return state.workerTeams.reduce((count, team) => count + ((team.factionId || PLAYER_FACTION) === PLAYER_FACTION ? team.workers : 0), 0);
}

export function getOwnedCount(state) {
  return getFactionCount(state, PLAYER_FACTION);
}

export function getPlayerTroopCount(state) {
  return getFactionTroopCount(state, PLAYER_FACTION);
}

export function getFactionVP(state, factionId) {
  const cityPoints = state.territories.reduce(
    (points, city) => points + (city.owner === factionId ? getCityLevelVP(city.level) : 0),
    0
  );
  const troopPoints = Math.floor((state.troopsProduced?.[factionId] || 0) * VP_PER_TROOP_PRODUCED);
  return cityPoints + troopPoints;
}

export function getCaptureVPRequirement(state, target, attackerFactionId = PLAYER_FACTION) {
  const isRivalOwned = target.owner !== 'neutral';
  const cityThreshold = getCityLevelVP(target.level);
  if (!isRivalOwned) return cityThreshold;

  const rivalThreshold = Math.max(cityThreshold, MIN_RIVAL_CAPTURE_VP);
  const attackerVP = getFactionVP(state, attackerFactionId);
  const defenderVP = getFactionVP(state, target.owner);
  return attackerVP >= defenderVP ? Math.max(rivalThreshold, defenderVP) : rivalThreshold;
}

export function getAvailableTargets(state, sourceId = state.selectedSource) {
  const source = getTerritory(state, sourceId);
  if (!source || source.owner !== PLAYER_FACTION) return [];
  const hostileDestinations = source.neighbors
    .map((id) => getTerritory(state, id))
    .filter((territory) => territory && territory.owner !== PLAYER_FACTION);
  const friendlyDestinations = state.territories.filter(
    (territory) => territory.owner === PLAYER_FACTION && territory.id !== source.id
  );
  return [...hostileDestinations, ...friendlyDestinations];
}

export function selectSourceTerritory(state, territoryId) {
  if (state.winner) return { action: 'game-over', message: 'Cuộc chinh phạt đã kết thúc.' };
  const territory = getTerritory(state, territoryId);
  if (!territory || territory.owner !== PLAYER_FACTION) {
    return { action: 'invalid', message: 'Hãy chọn một thành đang thuộc phe bạn làm nguồn xuất quân.' };
  }
  state.selectedSource = territory.id;
  state.sourceSelectionExplicit = true;
  state.selectedTarget = null;
  state.pendingSourceId = null;
  const message = `${territory.name} được chọn làm nguồn xuất quân.`;
  state.lastAction = { type: 'selected', territoryId: territory.id, message };
  return { action: 'selected', message, sourceId: territory.id };
}

export function getUnitClass(level) {
  if (level >= 4) return 'knights';
  if (level >= 3) return 'cavalry';
  return 'infantry';
}

export function getAttackMultiplier(level, barracksLevel = 1) {
  const classMultiplier = level >= 4 ? 1.5 : level >= 3 ? 1.25 : 1;
  const trainingMultiplier = 1 + Math.max(0, Math.floor(Number(barracksLevel) || 1) - 1) * BARRACKS_STRENGTH_BONUS;
  return classMultiplier * trainingMultiplier;
}

export function getDefenseBonus(level) {
  return Math.min(MAX_DEFENSE_BONUS, Math.max(0, level - 1) * DEFENSE_BONUS_PER_LEVEL);
}

export function getRequiredDefense(level) {
  return cityDefenseBase(level);
}

export function getTerritoryDefense(city) {
  if (!city) return 0;
  const troops = Math.max(0, city.units || 0) + Math.max(0, city.guardUnits || 0);
  const troopStrength = Math.floor(troops * getAttackMultiplier(city.level, city.barracksLevel));
  return Math.max(troopStrength, getRequiredDefense(city.level));
}

export function getFarmWorkerOutput(cityLevel, farmLevel = 0) {
  const level = Math.max(1, Math.floor(Number(cityLevel) || 1));
  const farmImprovements = Math.min(6, Math.floor((level - 1) / 2));
  const builtFields = Math.min(6, Math.max(0, Math.floor(Number(farmLevel) || 0)));
  return FARM_FOOD_PER_TEAM_PER_SECOND + farmImprovements * FARM_FOOD_BONUS_PER_LEVEL + builtFields * 3;
}

// Giới hạn quân số tối đa của từng thành dựa theo cấp thành và cấp Trại lính
export function getCityTroopCap(city) {
  const lvl = Math.max(1, Math.floor(Number(city?.level) || 1));
  const bLvl = Math.max(1, Math.floor(Number(city?.barracksLevel) || 1));
  return 180 + (lvl - 1) * 45 + (bLvl - 1) * 55;
}

export function getMarchDuration(troopCount, distance = 0) {
  const troops = Math.max(1, Number(troopCount) || 1);
  const travelDistance = Math.max(0, Number(distance) || 0);
  const troopSpeedBonus = Math.min(0.6, (troops - 1) * 0.004);
  return Math.max(3.6, Math.min(11.5, 3.8 + travelDistance / 180 - troopSpeedBonus));
}

export function getUpgradeCost(level) {
  const currentLevel = Math.max(1, Math.floor(Number(level) || 1));
  return Math.max(1, Math.round(UPGRADE_COST_PER_LEVEL * UPGRADE_COST_GROWTH ** (currentLevel - 1)));
}

export function getUpgradeWoodCost(level) {
  return Math.max(1, Math.floor(Number(level) || 1)) * WOOD_COST_PER_LEVEL;
}

export function upgradeCity(state, cityId = state.selectedSource) {
  if (state.winner) return { action: 'game-over', message: 'Cuộc chinh phạt đã kết thúc.' };
  const city = getTerritory(state, cityId);
  if (!city || city.owner !== PLAYER_FACTION) {
    return { action: 'invalid', message: 'Chọn một thành của bạn trước.' };
  }
  if (city.level >= MAX_CITY_LEVEL) {
    return { action: 'max-level', message: `${city.name} đã đạt cấp tối đa.` };
  }
  const goldCost = getUpgradeCost(city.level);
  const woodCost = getUpgradeWoodCost(city.level);
  if (state.gold < goldCost || state.wood < woodCost) {
    const message = `Cần ${goldCost} vàng và ${woodCost} gỗ để nâng ${city.name}.`;
    return { action: 'insufficient', message, goldCost, woodCost };
  }
  state.gold -= goldCost;
  state.wood -= woodCost;
  city.level += 1;
  const message = `${city.name} lên cấp ${city.level}: +${Math.round(getDefenseBonus(city.level) * 100)}% phòng thủ.`;
  state.lastAction = { type: 'upgraded', territoryId: city.id, message };
  return { action: 'upgraded', message, goldCost, woodCost, level: city.level, defenseBonus: getDefenseBonus(city.level) };
}

export function upgradeCityBuilding(state, territoryId, buildingType) {
  if (state.winner) return { action: 'game-over', message: 'Cuộc chinh phạt đã kết thúc.' };
  const city = getTerritory(state, territoryId);
  if (!city || city.owner !== PLAYER_FACTION) return { action: 'invalid', message: 'Chỉ có thể xây dựng trong thành của phe ta.' };
  const info = getCityBuildingInfo(city, buildingType);
  if (!info) return { action: 'invalid', message: 'Công trình không hợp lệ.' };
  if (info.goldCost === null) return { action: 'maxed', message: `${info.title} đã đạt cấp tối đa.` };
  if (state.gold < info.goldCost || state.wood < info.woodCost) {
    return { action: 'insufficient', message: `Cần ${info.goldCost} vàng và ${info.woodCost} gỗ để nâng ${info.title.toLowerCase()}.`, goldCost: info.goldCost, woodCost: info.woodCost };
  }
  const rules = CITY_BUILDING_RULES[buildingType];
  city[rules.field] = info.level + 1;
  state.gold -= info.goldCost;
  state.wood -= info.woodCost;
  const upgraded = getCityBuildingInfo(city, buildingType);
  const message = `${info.title} của ${city.name} lên cấp ${upgraded.level}: ${upgraded.effect}.`;
  state.lastAction = { type: 'building-upgraded', territoryId: city.id, buildingType, message };
  return { action: 'building-upgraded', message, goldCost: info.goldCost, woodCost: info.woodCost, level: upgraded.level, effect: upgraded.effect };
}

export function assignCityGuard(state, territoryId, amount = 1) {
  if (state.winner) return { action: 'game-over', message: 'Cuộc chinh phạt đã kết thúc.' };
  const city = getTerritory(state, territoryId);
  if (!city || city.owner !== PLAYER_FACTION) return { action: 'invalid', message: 'Chọn thành của phe ta.' };
  const change = Math.trunc(Number(amount));
  if (!Number.isFinite(change) || change === 0) return { action: 'invalid', message: 'Chọn số lính cần điều.' };
  if (change > 0) {
    const sent = Math.min(change, city.units);
    if (!sent) return { action: 'insufficient', message: 'Trong thành không còn lính để điều ra đồn canh.' };
    city.units -= sent;
    city.guardUnits = (city.guardUnits || 0) + sent;
    const message = `${sent} lính đã ra đồn canh bên ngoài ${city.name}.`;
    state.lastAction = { type: 'guard-posted', territoryId: city.id, message };
    return { action: 'guard-posted', message, sent, guardUnits: city.guardUnits };
  }
  const returned = Math.min(-change, city.guardUnits || 0);
  if (!returned) return { action: 'no-guards', message: 'Đồn canh chưa có lính để thu về.' };
  city.guardUnits -= returned;
  city.units += returned;
  city._reinforceCredit = (city._reinforceCredit || 0) + returned;
  const message = `${returned} lính tuần canh đã trở về ${city.name}.`;
  state.lastAction = { type: 'guard-recalled', territoryId: city.id, message };
  return { action: 'guard-recalled', message, returned, guardUnits: city.guardUnits };
}

function findNearestResourceSite(state, type, x, y, excludeId = null) {
  let nearest = null;
  let bestDistance = Infinity;
  for (const site of state.resourceSites) {
    if (site.type !== type || site.id === excludeId || site.stock < 1) continue;
    const distance = Math.hypot(site.x - x, site.y - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      nearest = site;
    }
  }
  return nearest;
}

function getCompatibleWorkerSiteTypes(type) {
  return type === 'wood' ? ['wood'] : ['food', 'farm'];
}

function retargetWorkerTeam(state, team, fromSite) {
  const origin = fromSite || team.travelFrom || getTerritory(state, team.sourceId);
  if (!origin) return false;
  const acceptedTypes = getCompatibleWorkerSiteTypes(team.type);
  let best = null;
  for (const site of state.resourceSites) {
    if (!acceptedTypes.includes(site.type) || site.stock < 1) continue;
    const distance = Math.hypot(site.x - origin.x, site.y - origin.y);
    const otherTeamsAtSite = state.workerTeams.reduce((count, other) =>
      count + (other.id !== team.id && other.siteId === site.id ? 1 : 0), 0);
    const score = distance + otherTeamsAtSite * 110 + (site.stock < 100 ? 100 : 0);
    if (!best || score < best.score) best = { site, distance, score };
  }
  if (!best) return false;

  team.travelFrom = { x: origin.x, y: origin.y };
  team.siteId = best.site.id;
  team.type = best.site.type;
  team.status = 'travelling';
  team.elapsed = 0;
  team.workTimer = 0;
  team.retargetTimer = 0;
  team.travelDuration = getMarchDuration(team.workers, best.distance);
  return true;
}

export function assignWorker(state, type) {
  if (state.winner) return { action: 'game-over', message: 'Cuộc chinh phạt đã kết thúc.' };
  if (type !== 'wood' && type !== 'food' && type !== 'farm') return { action: 'invalid', message: 'Lệnh lao động không hợp lệ.' };

  const currentSupplyTroops = getPlayerSupplyTroopCount(state);
  if (currentSupplyTroops + WORKER_CREW_SIZE > PLAYER_MAX_SUPPLY_TROOPS) {
    const message = `Đã đạt giới hạn tối đa ${PLAYER_MAX_SUPPLY_TROOPS} lính đi tìm vật tư!`;
    state.lastAction = { type: 'supply-limit', message };
    return { action: 'supply-limit', message };
  }

  const source = getTerritory(state, state.selectedSource);
  if (!source || source.owner !== PLAYER_FACTION) {
    return { action: 'invalid', message: 'Chọn thành xuất quân trước.' };
  }
  if (source.units < WORKER_CREW_SIZE) {
    return { action: 'insufficient', message: `Cần ${WORKER_CREW_SIZE} lính tại thành để lập đội tìm vật tư.` };
  }
  const site = findNearestResourceSite(state, type, source.x, source.y);
  if (!site) return { action: 'no-site', message: 'Không tìm thấy bãi tài nguyên.' };

  source.units -= WORKER_CREW_SIZE;
  const team = {
    id: state.nextWorkerTeamId++,
    factionId: PLAYER_FACTION,
    type,
    workers: WORKER_CREW_SIZE,
    carried: 0,
    carryCapacity: WORKER_CARRY_CAPACITY,
    sourceId: source.id,
    siteId: site.id,
    status: 'travelling',
    elapsed: 0,
    travelDuration: getMarchDuration(WORKER_CREW_SIZE, Math.hypot(site.x - source.x, site.y - source.y)),
    workTimer: 0
  };
  state.workerTeams.push(team);
  const totalOut = currentSupplyTroops + WORKER_CREW_SIZE;
  const message = type === 'wood'
    ? `${WORKER_CREW_SIZE} lính đang tới rừng đốn cây (${totalOut}/${PLAYER_MAX_SUPPLY_TROOPS}).`
    : type === 'farm'
      ? `${WORKER_CREW_SIZE} lính đang tới ruộng trồng trọt (${totalOut}/${PLAYER_MAX_SUPPLY_TROOPS}).`
      : `${WORKER_CREW_SIZE} lính đang đi săn tìm thức ăn (${totalOut}/${PLAYER_MAX_SUPPLY_TROOPS}).`;
  state.lastAction = { type: 'worker', workerType: type, territoryId: source.id, message };
  return { action: 'assigned', message, teamId: team.id, siteId: site.id };
}

function addAttackEffect(state, source, target, factionId, captured) {
  state.effects.push({ fromId: source.id, toId: target.id, factionId, kind: captured ? 'capture' : 'clash', age: 0, duration: 0.7 });
  if (state.effects.length > 12) state.effects.shift();
}

function launchMarch(state, source, target, factionId, troopCount = Math.floor(source.units / 2)) {
  const sent = Math.min(Math.max(0, source.units - 1), Math.floor(Number(troopCount) || 0));
  if (sent < 1) return { action: 'insufficient', sent: 0 };
  source.units -= sent;
  const march = {
    id: state.nextMarchId++,
    sourceId: source.id,
    targetId: target.id,
    factionId,
    troops: sent,
    strength: Math.floor(sent * getAttackMultiplier(source.level, source.barracksLevel)),
    unitClass: getUnitClass(source.level),
    elapsed: 0,
    duration: getMarchDuration(sent, Math.hypot(target.x - source.x, target.y - source.y)),
    selectionAtLaunch: state.selectedSource
  };
  state.marches.push(march);
  return { action: 'marching', sent, strength: march.strength, duration: march.duration, marchId: march.id, unitClass: march.unitClass };
}

function factionLabel(factionId) {
  if (factionId === PLAYER_FACTION) return 'Quân ta';
  return `Lãnh chúa ${BOT_LABELS[factionId] || 'Địch'}`;
}

function resolveMarchArrival(state, march) {
  const source = getTerritory(state, march.sourceId);
  const target = getTerritory(state, march.targetId);
  if (!source || !target) return;

  if (march.factionId !== PLAYER_FACTION && isProtectedCapital(state, target)) {
    state.lastBotAction = { factionId: march.factionId, targetId: target.id, type: 'repelled', message: `${target.name} được bảo hộ, không thể bị chiếm.` };
    return;
  }

  if (target.owner === march.factionId || march.isReinforcement) {
    if (target.owner === march.factionId) {
      target.units += march.troops;
      target._reinforceCredit = (target._reinforceCredit || 0) + march.troops;
      if (march.factionId === PLAYER_FACTION && (state.lastAction?.marchId === march.id || march.isReinforcement)) {
        state.lastAction = {
          type: 'reinforced',
          toId: target.id,
          territoryId: target.id,
          message: `✅ +${march.troops} quân viện binh đã hội quân tại ${target.name}!`
        };
      } else if (march.factionId !== PLAYER_FACTION) {
        state.lastBotAction = { factionId: march.factionId, targetId: target.id, type: 'reinforced', message: `Quân tiếp viện tới ${target.name}.` };
      }
    }
    return;
  }

  const defense = getTerritoryDefense(target);
  const captured = march.strength >= defense;
  if (captured) {
    target.owner = march.factionId;
    target.guardUnits = 0;
    const survivingTroops = Math.floor(march.troops - defense / getAttackMultiplier(source.level, source.barracksLevel));
    target.units = Math.max(1, survivingTroops);
  } else {
    let softenedDamage = Math.max(1, Math.floor(march.strength * (1 - getDefenseBonus(target.level))));
    const guardLoss = Math.min(target.guardUnits || 0, softenedDamage);
    target.guardUnits = Math.max(0, (target.guardUnits || 0) - guardLoss);
    softenedDamage -= guardLoss;
    target.units = Math.max(1, target.units - softenedDamage);
  }
  addAttackEffect(state, source, target, march.factionId, captured);

  const message = captured
    ? `${factionLabel(march.factionId)} đã chiếm ${target.name}!`
    : `${factionLabel(march.factionId)} bị chặn tại ${target.name}.`;

  if (march.factionId === PLAYER_FACTION) {
    if (captured && state.selectedSource === march.selectionAtLaunch) state.selectedSource = target.id;
    if (state.lastAction?.marchId === march.id) {
      state.lastAction = { type: captured ? 'capture' : 'clash', toId: target.id, message };
    }
  } else {
    if (captured && state.selectedSource === target.id) {
      state.selectedSource = null;
      state.sourceSelectionExplicit = false;
    }
    state.lastBotAction = { factionId: march.factionId, targetId: target.id, message, type: captured ? 'capture' : 'clash' };
  }
}

function chooseAutomaticAttackSource(state, target, preferredSource) {
  if (preferredSource?.owner === PLAYER_FACTION && preferredSource.units >= 2 && preferredSource.neighbors.includes(target.id)) {
    return preferredSource;
  }
  const candidates = state.territories.filter((city) =>
    city.owner === PLAYER_FACTION && city.units >= 2 && city.neighbors.includes(target.id)
  );
  candidates.sort((a, b) => {
    const strengthA = Math.floor(a.units / 2) * getAttackMultiplier(a.level, a.barracksLevel);
    const strengthB = Math.floor(b.units / 2) * getAttackMultiplier(b.level, b.barracksLevel);
    if (strengthA !== strengthB) return strengthB - strengthA;
    return Math.hypot(a.x - target.x, a.y - target.y) - Math.hypot(b.x - target.x, b.y - target.y);
  });
  return candidates[0] || null;
}

export function getAttackAvailability(state, target) {
  if (!target || state.winner) return { canAttack: false, reason: 'not-hostile' };
  if (isProtectedCapital(state, target)) return { canAttack: false, reason: 'protected-capital' };
  if (target.owner === PLAYER_FACTION) return { canAttack: false, reason: 'not-hostile' };
  const currentVP = getFactionVP(state, PLAYER_FACTION);
  const requiredVP = getCaptureVPRequirement(state, target, PLAYER_FACTION);
  if (currentVP < requiredVP) {
    return { canAttack: false, reason: 'insufficient-vp', requiredVP, currentVP };
  }
  const preferredSource = getTerritory(state, state.selectedSource);
  const source = state.sourceSelectionExplicit
    ? (preferredSource?.owner === PLAYER_FACTION && preferredSource.units >= 2 && preferredSource.neighbors.includes(target.id) ? preferredSource : null)
    : chooseAutomaticAttackSource(state, target, preferredSource);
  if (!source) return { canAttack: false, reason: 'no-source', requiredVP, currentVP };
  return { canAttack: true, reason: null, requiredVP, currentVP, sourceId: source.id };
}

export function interactTerritory(state, targetId) {
  if (state.winner) return { action: 'game-over', message: 'Cuộc chinh phạt đã kết thúc.' };
  const target = getTerritory(state, targetId);
  if (!target) return { action: 'missing', message: 'Không tìm thấy thành.' };

  const source = getTerritory(state, state.selectedSource);
  if (target.owner === PLAYER_FACTION) {
    if (!source) {
      state.selectedSource = target.id;
      state.sourceSelectionExplicit = true;
      state.selectedTarget = null;
      const message = `Đã chọn ${target.name} làm nguồn xuất quân.`;
      state.lastAction = { type: 'selected', territoryId: target.id, message };
      return { action: 'selected', message };
    }
    if (source.id === target.id) {
      if (!state.sourceSelectionExplicit) {
        state.sourceSelectionExplicit = true;
        state.selectedTarget = null;
        const message = `${target.name} được chọn làm nguồn xuất quân.`;
        state.lastAction = { type: 'selected', territoryId: target.id, message };
        return { action: 'selected', message, sourceId: target.id };
      }
      state.selectedSource = null;
      state.sourceSelectionExplicit = false;
      state.selectedTarget = null;
      const message = 'Đã bỏ chọn nguồn. Chạm thành bạn muốn xuất quân.';
      state.lastAction = { type: 'deselected', message };
      return { action: 'deselected', message };
    }
    if (!state.sourceSelectionExplicit) {
      state.selectedSource = target.id;
      state.sourceSelectionExplicit = true;
      state.selectedTarget = null;
      const message = `${target.name} được chọn làm nguồn xuất quân.`;
      state.lastAction = { type: 'selected', territoryId: target.id, message };
      return { action: 'selected', message, sourceId: target.id };
    }
    const result = launchMarch(state, source, target, PLAYER_FACTION);
    if (result.action === 'insufficient') {
      const message = 'Cần thêm quân để điều viện.';
      state.lastAction = { type: 'insufficient', territoryId: source.id, message };
      return { action: 'insufficient', message };
    }
    state.selectedTarget = null;
    const message = `${result.sent} quân đang tiếp viện tới ${target.name} · ${result.duration.toFixed(1)} giây.`;
    state.lastAction = { type: 'transferring', fromId: source.id, toId: target.id, sent: result.sent, marchId: result.marchId, message };
    return { action: 'marching', message, sent: result.sent, duration: result.duration, transferring: true };
  }

  const availability = getAttackAvailability(state, target);
  if (!availability.canAttack && availability.reason === 'insufficient-vp') {
    const defenderVP = target.owner === 'neutral' ? 0 : getFactionVP(state, target.owner);
    const message = `Cần ${availability.requiredVP} VP để đánh ${target.name}; bạn đang có ${availability.currentVP} VP${defenderVP ? ` · địch ${defenderVP} VP` : ''}.`;
    state.lastAction = { type: 'insufficient-vp', territoryId: target.id, requiredVP: availability.requiredVP, currentVP: availability.currentVP, message };
    return { action: 'insufficient-vp', message, requiredVP: availability.requiredVP, currentVP: availability.currentVP };
  }

  if (!availability.canAttack) {
    const message = 'Chưa có thành đồng minh kề bên đủ quân để xuất chinh.';
    state.lastAction = { type: 'invalid', message };
    return { action: 'invalid', message };
  }
  const attackSource = getTerritory(state, availability.sourceId);
  if (!attackSource) return { action: 'invalid', message: 'Không tìm thấy thành xuất quân.' };
  state.selectedSource = attackSource.id;
  state.selectedTarget = target.id;
  const defense = getTerritoryDefense(target);
  const minCaptureTroops = Math.ceil(defense / getAttackMultiplier(attackSource.level, attackSource.barracksLevel));
  const maxTroops = Math.max(1, Math.floor(attackSource.units - 1));
  const recommendedTroops = Math.min(maxTroops, minCaptureTroops);
  const canCaptureWithMax = Math.floor(maxTroops * getAttackMultiplier(attackSource.level, attackSource.barracksLevel)) >= defense;
  const message = `Chọn số quân muốn điều từ ${attackSource.name} tới ${target.name}.`;
  state.lastAction = { type: 'targeted', fromId: attackSource.id, toId: target.id, message };
  return {
    action: 'confirm-attack', message, sourceId: attackSource.id, targetId: target.id,
    sourceName: attackSource.name, targetName: target.name, maxTroops, minCaptureTroops,
    recommendedTroops, canCaptureWithMax, targetDefense: defense, unitClass: getUnitClass(attackSource.level)
  };
}

export function launchAttack(state, targetId, troopCount, sourceId = state.selectedSource) {
  if (state.winner) return { action: 'game-over', message: 'Cuộc chinh phạt đã kết thúc.' };
  const target = getTerritory(state, targetId);
  const source = getTerritory(state, sourceId);
  if (!target || !source) return { action: 'missing', message: 'Không tìm thấy thành xuất quân hoặc mục tiêu.' };
  if (target.owner === PLAYER_FACTION) return { action: 'invalid', message: 'Mục tiêu đã thuộc phe ta.' };
  const currentVP = getFactionVP(state, PLAYER_FACTION);
  const requiredVP = getCaptureVPRequirement(state, target, PLAYER_FACTION);
  if (currentVP < requiredVP) {
    const message = `Cần ${requiredVP} VP để đánh ${target.name}; bạn đang có ${currentVP} VP.`;
    state.lastAction = { type: 'insufficient-vp', territoryId: target.id, requiredVP, currentVP, message };
    return { action: 'insufficient-vp', message, requiredVP, currentVP };
  }
  if (source.owner !== PLAYER_FACTION || source.units < 2 || !source.neighbors.includes(target.id)) {
    return { action: 'invalid', message: 'Thành xuất quân không còn đủ điều kiện đánh mục tiêu này.' };
  }
  const sent = Math.floor(Number(troopCount));
  const maxTroops = Math.max(1, Math.floor(source.units - 1));
  if (!Number.isFinite(sent) || sent < 1 || sent > maxTroops) {
    return { action: 'invalid', message: `Chỉ có thể điều từ 1 đến ${maxTroops} quân.` };
  }
  const defense = getTerritoryDefense(target);
  const result = launchMarch(state, source, target, PLAYER_FACTION, sent);
  if (result.action === 'insufficient') return { action: 'insufficient', message: 'Cần thêm quân để xuất chinh.' };
  state.selectedSource = source.id;
  state.sourceSelectionExplicit = false;
  state.selectedTarget = null;
  const unitName = result.unitClass === 'cavalry' ? 'kỵ binh' : result.unitClass === 'knights' ? 'hiệp sĩ' : 'lính bộ';
  const message = `${result.sent} ${unitName} từ ${source.name} đang tới ${target.name} · ${result.duration.toFixed(1)} giây.`;
  state.lastAction = { type: 'marching', fromId: source.id, toId: target.id, sent: result.sent, marchId: result.marchId, message };
  return {
    action: 'marching', message, sent: result.sent, duration: result.duration,
    unitClass: result.unitClass, sourceId: source.id, targetId: target.id,
    strength: result.strength, targetDefense: defense, canCapture: result.strength >= defense
  };
}

function chooseBotAttack(state, factionId) {
  let best = null;
  const factionVP = getFactionVP(state, factionId);
  for (const source of state.territories) {
    if (source.owner !== factionId || source.units < 2) continue;
    const sent = Math.floor(source.units / 2);
    const strength = Math.floor(sent * getAttackMultiplier(source.level, source.barracksLevel));
    for (const targetId of source.neighbors) {
      const target = getTerritory(state, targetId);
      if (!target || target.owner === factionId || isProtectedCapital(state, target) || factionVP < getCaptureVPRequirement(state, target, factionId)) continue;
      const defense = getTerritoryDefense(target);
      const canCapture = strength >= defense;
      const score = canCapture
        ? 1000 + (strength - defense) * 4 - defense
        : (strength / Math.max(1, defense)) * 100 - defense * 0.15;
      if (!best || score > best.score) best = { source, target, score };
    }
  }
  return best;
}

function chooseBotUpgradeCity(state, factionId) {
  const treasury = state.botResources[factionId];
  if (!treasury) return null;
  const candidates = state.territories.filter((city) => {
    if (city.owner !== factionId || city.level >= MAX_CITY_LEVEL) return false;
    return treasury.gold >= getUpgradeCost(city.level) && treasury.wood >= getUpgradeWoodCost(city.level);
  });
  candidates.sort((a, b) => {
    const pressure = (city) => city.neighbors.reduce((count, id) => count + (getTerritory(state, id)?.owner !== factionId ? 1 : 0), 0);
    const scoreA = pressure(a) * 120 - a.level * 18 + Math.min(40, a.units * 0.08);
    const scoreB = pressure(b) * 120 - b.level * 18 + Math.min(40, b.units * 0.08);
    return scoreB - scoreA;
  });
  return candidates[0] || null;
}

function upgradeBotCity(state, factionId, city) {
  const treasury = state.botResources[factionId];
  const goldCost = getUpgradeCost(city.level);
  const woodCost = getUpgradeWoodCost(city.level);
  treasury.gold -= goldCost;
  treasury.wood -= woodCost;
  city.level += 1;
  state.lastBotAction = {
    factionId,
    targetId: city.id,
    type: 'upgraded',
    message: `${factionLabel(factionId)} củng cố ${city.name} lên cấp ${city.level}.`
  };
  return state.lastBotAction;
}

function getWorkerOutputForTeam(state, team) {
  if (team.type === 'wood') return WOOD_PER_TEAM_PER_SECOND;
  if (team.type === 'farm') {
    const source = getTerritory(state, team.sourceId);
    return getFarmWorkerOutput(source?.level || 1, source?.farmLevel || 0);
  }
  return FOOD_PER_TEAM_PER_SECOND;
}

function getBotWorkerOutput(state, factionId, resourceKind) {
  return state.workerTeams.reduce((total, team) => {
    if ((team.factionId || PLAYER_FACTION) !== factionId || team.status === 'returning') return total;
    const matches = resourceKind === 'food' ? team.type === 'food' || team.type === 'farm' : team.type === resourceKind;
    if (!matches) return total;
    const site = state.resourceSites.find((entry) => entry.id === team.siteId);
    if (!site || site.stock <= 0) return total;
    return total + getWorkerOutputForTeam(state, team);
  }, 0);
}

function dispatchBotWorker(state, factionId, resourceKind) {
  if (state.workerTeams.filter((team) => team.factionId === factionId).length >= BOT_MAX_WORKER_TEAMS_PER_FACTION) return null;
  const types = resourceKind === 'food' ? ['food', 'farm'] : [resourceKind];
  const cities = state.territories.filter((city) => city.owner === factionId && city.units >= WORKER_CREW_SIZE + 2);
  let best = null;
  for (const source of cities) {
    for (const site of state.resourceSites) {
      if (!types.includes(site.type) || site.stock <= 0) continue;
      const distance = Math.hypot(site.x - source.x, site.y - source.y);
      const ownTeamsAtSite = state.workerTeams.filter((team) => team.factionId === factionId && team.siteId === site.id).length;
      const score = distance + ownTeamsAtSite * 320 + (site.stock < 100 ? 100 : 0) - Math.min(500, source.units) * 0.015;
      if (!best || score < best.score) best = { source, site, score, distance };
    }
  }
  if (!best) return null;

  best.source.units -= WORKER_CREW_SIZE;
  const team = {
    id: state.nextWorkerTeamId++,
    factionId,
    type: best.site.type,
    workers: WORKER_CREW_SIZE,
    carried: 0,
    carryCapacity: WORKER_CARRY_CAPACITY,
    sourceId: best.source.id,
    siteId: best.site.id,
    status: 'travelling',
    elapsed: 0,
    travelDuration: getMarchDuration(WORKER_CREW_SIZE, best.distance),
    workTimer: 0
  };
  state.workerTeams.push(team);
  const jobName = team.type === 'wood' ? 'đốn rừng' : team.type === 'farm' ? 'gieo ruộng' : 'săn thức ăn';
  state.lastBotAction = {
    factionId,
    targetId: best.site.id,
    type: 'gathering',
    message: `${factionLabel(factionId)} cử ${WORKER_CREW_SIZE} lính đi ${jobName}.`
  };
  return team;
}

function runBotTurn(state, factionId) {
  state.botTurnCounts[factionId] += 1;
  const treasury = state.botResources[factionId];
  const cities = getFactionCount(state, factionId);
  const army = getFactionTroopCount(state, factionId);
  const foodRequired = Math.ceil(army * FOOD_PER_SOLDIER_PER_SECOND);
  const passiveFood = cities * BOT_FOOD_PER_CITY_PER_SECOND;
  const foodOutput = passiveFood + getBotWorkerOutput(state, factionId, 'food');
  const foodBuffer = Math.max(180, foodRequired * 35);
  if (treasury.food < foodBuffer && foodOutput < foodRequired + 1) {
    let expectedOutput = foodOutput;
    let sent = 0;
    while (expectedOutput < foodRequired + 1 && sent < 4) {
      const team = dispatchBotWorker(state, factionId, 'food');
      if (!team) break;
      expectedOutput += getWorkerOutputForTeam(state, team);
      sent += 1;
    }
    if (sent > 0) return state.lastBotAction;
  }

  const move = chooseBotAttack(state, factionId);
  const upgrade = chooseBotUpgradeCity(state, factionId);
  const nextWoodUpgrade = state.territories
    .filter((city) => city.owner === factionId && city.level < MAX_CITY_LEVEL && treasury.gold >= getUpgradeCost(city.level) && treasury.wood < getUpgradeWoodCost(city.level))
    .sort((a, b) => a.level - b.level)[0];
  const woodOutput = getBotWorkerOutput(state, factionId, 'wood');
  const shouldGatherWood = nextWoodUpgrade && woodOutput < WOOD_PER_TEAM_PER_SECOND
    && (!move || move.score < 700 || state.botTurnCounts[factionId] % 3 === 0);
  if (shouldGatherWood && dispatchBotWorker(state, factionId, 'wood')) return state.lastBotAction;

  const shouldUpgrade = upgrade && (!move || move.score < 700 || state.botTurnCounts[factionId] % 3 === 1);
  if (shouldUpgrade) return upgradeBotCity(state, factionId, upgrade);
  if (!move) return upgrade ? upgradeBotCity(state, factionId, upgrade) : null;
  const result = launchMarch(state, move.source, move.target, factionId);
  if (result.action === 'insufficient') return null;
  state.lastBotAction = {
    factionId,
    targetId: move.target.id,
    message: `${factionLabel(factionId)} điều ${result.sent} ${result.unitClass} tới ${move.target.name}.`,
    type: 'marching',
    duration: result.duration
  };
  return state.lastBotAction;
}

function getWorkerHome(state, team, fromSite) {
  const factionId = team.factionId || PLAYER_FACTION;
  const preferred = getTerritory(state, team.sourceId);
  if (preferred?.owner === factionId) return preferred;
  return state.territories
    .filter((city) => city.owner === factionId)
    .sort((a, b) => Math.hypot(a.x - fromSite.x, a.y - fromSite.y) - Math.hypot(b.x - fromSite.x, b.y - fromSite.y))[0] || null;
}

function beginWorkerReturn(state, team, site) {
  const home = getWorkerHome(state, team, site);
  if (home) {
    team.sourceId = home.id;
    team.status = 'returning';
    team.returnFrom = { x: site.x, y: site.y };
    team.travelFrom = null;
    team.elapsed = 0;
    team.workTimer = 0;
    team.travelDuration = getMarchDuration(team.workers, Math.hypot(site.x - home.x, site.y - home.y));
  } else {
    team.status = 'returned';
    team.travelFrom = null;
  }
}

function depositWorkerCargo(state, team) {
  const factionId = team.factionId || PLAYER_FACTION;
  const treasury = factionId === PLAYER_FACTION ? state : state.botResources[factionId];
  if (treasury) {
    if (team.type === 'wood') treasury.wood += team.carried;
    else treasury.food += team.carried;
  }
  const site = state.resourceSites.find((entry) => entry.id === team.siteId);
  const home = getWorkerHome(state, team, site || { x: 0, y: 0 });
  if (home) {
    team.sourceId = home.id;
    home.units += team.workers;
    home._reinforceCredit = (home._reinforceCredit || 0) + team.workers;
  }
  team.carried = 0;
  team.returnFrom = null;
  team.travelFrom = null;
  team.status = 'returned';
}

function processWorkerTeams(state, dt) {
  for (const team of state.workerTeams) {
    if (team.customBalanced) continue;
    if (team.status === 'returning') {
      const factionId = team.factionId || PLAYER_FACTION;
      const home = getTerritory(state, team.sourceId);
      if (!home || home.owner !== factionId) {
        const site = state.resourceSites.find((entry) => entry.id === team.siteId);
        const origin = team.returnFrom || (site ? { x: site.x, y: site.y } : { x: home?.x || 0, y: home?.y || 0 });
        const progress = Math.max(0, Math.min(1, team.elapsed / Math.max(0.01, team.travelDuration)));
        const destination = home ? { x: home.x, y: home.y } : origin;
        const current = {
          x: origin.x + (destination.x - origin.x) * progress,
          y: origin.y + (destination.y - origin.y) * progress
        };
        const replacement = state.territories
          .filter((city) => city.owner === factionId)
          .sort((a, b) => Math.hypot(a.x - current.x, a.y - current.y) - Math.hypot(b.x - current.x, b.y - current.y))[0];
        if (!replacement) {
          depositWorkerCargo(state, team);
          continue;
        }
        team.returnFrom = current;
        team.sourceId = replacement.id;
        team.elapsed = 0;
        team.travelDuration = getMarchDuration(team.workers, Math.hypot(replacement.x - current.x, replacement.y - current.y));
      }
    }
    if (team.status === 'travelling' || team.status === 'returning') {
      team.elapsed += dt;
      if (team.elapsed >= team.travelDuration) {
        if (team.status === 'returning') depositWorkerCargo(state, team);
        else {
          team.status = 'working';
          team.travelFrom = null;
          team.elapsed = 0;
          team.workTimer = 0;
        }
      }
      continue;
    }
    if (team.status !== 'working' && team.status !== 'waiting') continue;
    const site = state.resourceSites.find((entry) => entry.id === team.siteId);
    if (!site || site.stock <= 0) {
      team.status = 'waiting';
      team.retargetTimer = (team.retargetTimer || 0) + dt;
      if (team.retargetTimer >= 2) {
        team.retargetTimer = 0;
        if (retargetWorkerTeam(state, team, site)) continue;
      }
      continue;
    }
    team.retargetTimer = 0;
    const outputPerSecond = getWorkerOutputForTeam(state, team);
    team.status = 'working';
    team.workTimer += dt;
    while (team.workTimer >= 1 && site.stock > 0 && team.carried < team.carryCapacity) {
      team.workTimer -= 1;
      const harvested = Math.min(outputPerSecond, site.stock, team.carryCapacity - team.carried);
      site.stock = Math.max(0, site.stock - harvested);
      team.carried += harvested;
      if (site.stock <= 0) {
        site.depleted = true;
        site.respawnTimer = 0;
        team.status = 'waiting';
      }
      if (team.carried >= team.carryCapacity) {
        beginWorkerReturn(state, team, site);
        break;
      }
      if (site.stock <= 0) {
        team.retargetTimer = 0;
        retargetWorkerTeam(state, team, site);
        break;
      }
    }
  }
  state.workerTeams = state.workerTeams.filter((team) => team.status !== 'returned');
}

function applyFactionAttrition(state, factionId, armySize) {
  let attrition = Math.max(1, Math.ceil(armySize * 0.005));
  const largestGarrisons = state.territories
    .filter((territory) => territory.owner === factionId)
    .sort((a, b) => (b.units + (b.guardUnits || 0)) - (a.units + (a.guardUnits || 0)));
  for (const city of largestGarrisons) {
    const garrisonLoss = Math.min(city.units, attrition);
    city.units -= garrisonLoss;
    attrition -= garrisonLoss;
    const guardLoss = Math.min(city.guardUnits || 0, attrition);
    city.guardUnits = Math.max(0, (city.guardUnits || 0) - guardLoss);
    attrition -= guardLoss;
    if (attrition <= 0) break;
  }
}

function runIncomeCycle(state) {
  const fedByFaction = new Map();
  const armySizes = new Map();
  const playerCityCount = getFactionCount(state, PLAYER_FACTION);
  const playerArmySize = getPlayerTroopCount(state);
  const playerFoodAvailable = (state.food || 0) + playerCityCount * BOT_FOOD_PER_CITY_PER_SECOND;
  const playerFoodRequired = Math.ceil(playerArmySize * FOOD_PER_SOLDIER_PER_SECOND);
  const playerFed = playerFoodAvailable >= playerFoodRequired;
  state.food = Math.max(0, playerFoodAvailable - playerFoodRequired);
  fedByFaction.set(PLAYER_FACTION, playerFed);
  armySizes.set(PLAYER_FACTION, playerArmySize);

  for (const factionId of BOT_FACTIONS) {
    const treasury = state.botResources[factionId];
    const cityCount = getFactionCount(state, factionId);
    const armySize = getFactionTroopCount(state, factionId);
    const foodAvailable = (treasury.food || 0) + cityCount * BOT_FOOD_PER_CITY_PER_SECOND;
    const foodRequired = Math.ceil(armySize * FOOD_PER_SOLDIER_PER_SECOND);
    fedByFaction.set(factionId, foodAvailable >= foodRequired);
    armySizes.set(factionId, armySize);
    treasury.food = Math.max(0, foodAvailable - foodRequired);
  }

  for (const territory of state.territories) {
    if (territory.owner === 'neutral') continue;
    if (fedByFaction.get(territory.owner)) {
      const barracksLevel = Math.max(1, territory.barracksLevel || 1);
      const troopCap = getCityTroopCap(territory);
      if (territory.units < troopCap) {
        const recruited = territory.level * TROOPS_PER_LEVEL_PER_SECOND + Math.max(0, barracksLevel - 1) * BARRACKS_RECRUIT_BONUS;
        const actualRecruited = Math.min(recruited, troopCap - territory.units);
        territory.units += actualRecruited;
        state.troopsProduced[territory.owner] = (state.troopsProduced[territory.owner] || 0) + actualRecruited;
      }
    }
    if (territory.owner === PLAYER_FACTION) {
      state.gold += territory.level * GOLD_PER_LEVEL_PER_SECOND;
      state.food += Math.min(5, territory.pastureLevel || 0) * PASTURE_FOOD_PER_LEVEL_PER_SECOND;
    } else if (state.botResources[territory.owner]) {
      state.botResources[territory.owner].gold += territory.level * GOLD_PER_LEVEL_PER_SECOND;
    }
  }
  for (const factionId of [PLAYER_FACTION, ...BOT_FACTIONS]) {
    const armySize = armySizes.get(factionId);
    if (fedByFaction.get(factionId) || armySize <= 0) continue;
    applyFactionAttrition(state, factionId, armySize);
    if (factionId === PLAYER_FACTION) {
      if (state.lastAction?.type !== 'starving') {
        state.lastAction = { type: 'starving', message: 'Thiếu thức ăn! Lính đói, hãy cử thợ săn.' };
      }
    } else if (state.lastBotAction?.factionId !== factionId || state.lastBotAction?.type !== 'starving') {
      state.lastBotAction = { factionId, type: 'starving', message: `${factionLabel(factionId)} đang thiếu lương thực.` };
    }
  }
}

export function advanceGame(state, deltaSeconds) {
  if (state.winner) return;
  const dt = Math.min(MAX_DT, Math.max(0, Number(deltaSeconds) || 0));
  state.elapsed = (Number(state.elapsed) || 0) + dt;
  for (const site of state.resourceSites) {
    if (site.stock <= 0 || site.depleted) {
      site.stock = 0;
      site.depleted = true;
      site.respawnTimer = (site.respawnTimer || 0) + dt;
      if (site.respawnTimer >= site.regrowDelay) {
        site.stock = site.maxStock;
        site.respawnTimer = 0;
        site.depleted = false;
        site.regrowthCount = (site.regrowthCount || 0) + 1;
      }
    }
  }
  state.workerTeams = state.workerTeams.filter((team) => {
    const factionId = team.factionId || PLAYER_FACTION;
    return factionId === PLAYER_FACTION || getFactionCount(state, factionId) > 0;
  });
  processWorkerTeams(state, dt);
  state.incomeTimer += dt;

  let incomeCycles = 0;
  while (state.incomeTimer >= 1 && incomeCycles < 4) {
    state.incomeTimer -= 1;
    runIncomeCycle(state);
    incomeCycles += 1;
  }

  for (const factionId of BOT_FACTIONS) {
    state.aiTimers[factionId] += dt;
    const interval = BOT_TURN_BASE_INTERVAL + BOT_FACTIONS.indexOf(factionId) * BOT_TURN_INTERVAL_STEP;
    if (state.aiTimers[factionId] >= interval) {
      state.aiTimers[factionId] -= interval;
      runBotTurn(state, factionId);
    }
  }

  for (let i = state.marches.length - 1; i >= 0; i -= 1) {
    const march = state.marches[i];
    march.elapsed += dt;
    if (march.elapsed >= march.duration) {
      resolveMarchArrival(state, march);
      state.marches.splice(i, 1);
    }
  }

  for (let i = state.effects.length - 1; i >= 0; i -= 1) {
    state.effects[i].age += dt;
    if (state.effects[i].age >= state.effects[i].duration) state.effects.splice(i, 1);
  }

  if (BOT_FACTIONS.every((factionId) => getFactionCount(state, factionId) === 0)) {
    state.winner = PLAYER_FACTION;
    state.lastAction = { type: 'victory', message: 'Cả sáu lãnh chúa đã thất thủ!' };
  }
}

export function clampMapPosition(position) {
  const x = clampNumber(position.x, -1800, 1800, 0);
  const y = clampNumber(position.y, -1800, 1800, 0);
  return { x: Math.round(x), y: Math.round(y) };
}
