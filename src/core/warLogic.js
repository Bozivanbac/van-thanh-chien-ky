mport test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_DT,
  MAX_CITY_LEVEL,
  BOT_TURN_BASE_INTERVAL,
  RESOURCE_SITE_YIELD,
  RESOURCE_RESPAWN_MIN_SECONDS,
  RESOURCE_RESPAWN_MAX_SECONDS,
  WORKER_CREW_SIZE,
  WORKER_CARRY_CAPACITY,
  getFarmWorkerOutput,
  getCityBuildingInfo,
  upgradeCityBuilding,
  BASE_CITY_DEFENSE,
  TROOPS_PER_LEVEL_PER_SECOND,
  GOLD_PER_LEVEL_PER_SECOND,
  TERRITORY_SEEDS,
  BOT_FACTIONS,
  STARTING_CITY_IDS,
  createInitialState,
  getOwnedCount,
  getFactionCount,
  getPlayerTroopCount,
  getFactionVP,
  getCityLevelVP,
  getCaptureVPRequirement,
  isProtectedCapital,
  abandonCapitalProtection,
  getAttackAvailability,
  selectSourceTerritory,
  launchAttack,
  getAvailableTargets,
  getTerritory,
  getTerritoryDefense,
  getMarchDuration,
  getUnitClass,
  getAttackMultiplier,
  getDefenseBonus,
  getRequiredDefense,
  getUpgradeCost,
  getUpgradeWoodCost,
  assignWorker,
  assignCityGuard,
  interactTerritory,
  upgradeCity,
  advanceGame,
  clampMapPosition
} from '../src/core/warLogic.js';

function advanceFor(state, seconds) {
  let remaining = seconds;
  while (remaining > 0) {
    const dt = Math.min(MAX_DT, remaining);
    advanceGame(state, dt);
    remaining -= dt;
  }
}

function disableBotTurns(state) {
  for (const factionId of BOT_FACTIONS) state.aiTimers[factionId] = -1000;
}

test('expanded 81-city island starts with player and six rival lords', () => {
  const state = createInitialState();
  assert.equal(state.territories.length, 81);
  assert.equal(new Set(state.territories.map((city) => city.name)).size, 81);
  assert.equal(getOwnedCount(state), 1);
  for (const factionId of BOT_FACTIONS) assert.equal(getFactionCount(state, factionId), 1);
  assert.equal(getPlayerTroopCount(state), 250);
  assert.equal(state.gold, 100);
  assert.ok(TERRITORY_SEEDS.every((city) => city.neighbors.length > 0));
  assert.ok(getAvailableTargets(state).length > 0);
});

test('81 cities use deterministic random island positions, generous spacing and spatial neighbors', () => {
  assert.equal(TERRITORY_SEEDS.length, 81);
  const capital = TERRITORY_SEEDS.find((city) => city.id === STARTING_CITY_IDS.player);
  assert.equal(capital.x, 0);
  assert.equal(capital.y, 0);
  let minimumSpacing = Infinity;
  for (let i = 0; i < TERRITORY_SEEDS.length; i += 1) {
    const city = TERRITORY_SEEDS[i];
    assert.ok(Math.hypot(city.x, city.y) <= 1701);
    for (let j = i + 1; j < TERRITORY_SEEDS.length; j += 1) {
      const other = TERRITORY_SEEDS[j];
      minimumSpacing = Math.min(minimumSpacing, Math.hypot(city.x - other.x, city.y - other.y));
    }
    for (const neighborId of city.neighbors) {
      assert.ok(TERRITORY_SEEDS.find((neighbor) => neighbor.id === neighborId)?.neighbors.includes(city.id));
    }
  }
  assert.ok(minimumSpacing >= 150, `minimum city spacing was ${minimumSpacing}`);
  const capitalDistances = [0, 4, 8, 72, 76, 80].map((id) => {
    const city = TERRITORY_SEEDS[id];
    return Math.hypot(city.x - capital.x, city.y - capital.y);
  });
  assert.ok(capitalDistances.every((distance) => distance >= 1200));
  const homeNeighbors = capital.neighbors.map((id) => TERRITORY_SEEDS.find((city) => city.id === id));
  assert.ok(homeNeighbors.length >= 6);
  assert.ok(homeNeighbors.every((city) => Math.hypot(city.x - capital.x, city.y - capital.y) < 600));
  const freshState = createInitialState();
  freshState.troopsProduced.player = 4000;
  assert.ok(homeNeighbors.every((city) => getAttackAvailability(freshState, getTerritory(freshState, city.id)).canAttack));
  assert.ok(new Set(TERRITORY_SEEDS.map((city) => `${city.x},${city.y}`)).size === TERRITORY_SEEDS.length);
});

test('the player capital is protected until the player explicitly abandons its shield', () => {
  const state = createInitialState();
  const capital = getTerritory(state, STARTING_CITY_IDS.player);
  const attacker = getTerritory(state, STARTING_CITY_IDS.bot_ember);
  assert.equal(state.capitalProtected, true);
  assert.equal(isProtectedCapital(state, capital), true);
  assert.equal(getAttackAvailability(state, capital).reason, 'protected-capital');

  state.marches.push({ id: 9001, sourceId: attacker.id, targetId: capital.id, factionId: 'bot_ember', troops: 500, strength: 500, elapsed: 0, duration: 0.05 });
  advanceGame(state, 0.11);
  assert.equal(capital.owner, 'player');
  assert.equal(state.lastBotAction.type, 'repelled');

  assert.equal(abandonCapitalProtection(state).action, 'unprotected');
  assert.equal(isProtectedCapital(state, capital), false);
  state.marches.push({ id: 9002, sourceId: attacker.id, targetId: capital.id, factionId: 'bot_ember', troops: 500, strength: 500, elapsed: 0, duration: 0.05 });
  advanceGame(state, 0.11);
  assert.equal(capital.owner, 'bot_ember');
  assert.equal(state.selectedSource, null);
});

test('city tiers follow the supplied wall-garrison and VP milestones through level 100', () => {
  assert.equal(MAX_CITY_LEVEL, 100);
  assert.equal(getRequiredDefense(1), 70);
  assert.equal(getRequiredDefense(2), 84);
  assert.equal(getRequiredDefense(3), 98);
  assert.ok(getRequiredDefense(10) >= 250 && getRequiredDefense(10) <= 350);
  assert.ok(getRequiredDefense(20) >= 1000 && getRequiredDefense(20) <= 2000);
  assert.ok(getRequiredDefense(40) >= 25000 && getRequiredDefense(40) <= 40000);
  assert.ok(getRequiredDefense(60) >= 600000 && getRequiredDefense(60) <= 900000);
  assert.ok(getRequiredDefense(70) >= 3000000 && getRequiredDefense(70) <= 4000000);
  assert.ok(getRequiredDefense(85) >= 30000000 && getRequiredDefense(85) <= 45000000);
  assert.ok(getRequiredDefense(100) >= 350000000 && getRequiredDefense(100) <= 450000000);
  assert.equal(getCityLevelVP(1), 20);
  assert.equal(getCityLevelVP(2), 22);
  assert.equal(getDefenseBonus(1), 0);
  assert.equal(getDefenseBonus(2), 0.1);
  assert.equal(getDefenseBonus(100), 0.75);
});

test('compound gold upgrade costs match the supplied early and level-70-to-85 anchors', () => {
  assert.equal(getUpgradeCost(1), 9);
  assert.equal(getUpgradeCost(2), 11);
  assert.ok(getUpgradeCost(20) >= 250 && getUpgradeCost(20) <= 350);
  let seventyToEightyFive = 0;
  for (let level = 70; level < 85; level += 1) seventyToEightyFive += getUpgradeCost(level);
  assert.ok(Math.abs(seventyToEightyFive - 209_000_000) < 1_000_000);
});

test('marches take distance-based travel time and larger armies move somewhat faster', () => {
  assert.equal(getMarchDuration(1), 2.4);
  assert.ok(getMarchDuration(80) < getMarchDuration(5));
  assert.ok(getMarchDuration(80) > 1.8);
  assert.ok(getMarchDuration(20, 500) > getMarchDuration(20, 100));
  assert.equal(getUnitClass(1), 'infantry');
  assert.equal(getUnitClass(3), 'cavalry');
  assert.equal(getUnitClass(4), 'knights');
  assert.equal(getAttackMultiplier(3), 1.25);
  assert.equal(getAttackMultiplier(4), 1.5);
});

test('level-1 city is captured by 100 troops when the march arrives', () => {
  const state = createInitialState();
  disableBotTurns(state);
  const source = getTerritory(state, STARTING_CITY_IDS.player);
  source.units = 200;
  const target = getTerritory(state, source.neighbors.find((id) => {
    const city = getTerritory(state, id);
    return city.owner === 'neutral' && city.level === 1;
  }));
  target.units = 100;
  const targeting = interactTerritory(state, target.id);
  assert.equal(targeting.action, 'confirm-attack');
  assert.equal(targeting.recommendedTroops, 100);
  const result = launchAttack(state, target.id, 100, source.id);
  assert.equal(result.action, 'marching');
  assert.equal(result.sent, 100);
  assert.equal(source.units, 100);
  assert.equal(target.owner, 'neutral');
  advanceFor(state, result.duration + 0.05);
  assert.equal(target.owner, 'player');
  assert.equal(target.units, 1);
});

test('level-2 fortress needs 150 strength and its 10% defense reduces a weak assault', () => {
  const state = createInitialState();
  disableBotTurns(state);
  const source = getTerritory(state, STARTING_CITY_IDS.player);
  source.units = 200;
  const target = getTerritory(state, 'city_4');
  target.level = 2;
  target.units = 150;
  target.owner = 'neutral';
  state.troopsProduced.player = 4000;
  source.neighbors = [...new Set([...source.neighbors, target.id])];

  const targeting = interactTerritory(state, target.id);
  assert.equal(targeting.action, 'confirm-attack');
  assert.equal(targeting.minCaptureTroops, 150);
  const result = launchAttack(state, target.id, 100, source.id);
  assert.equal(result.sent, 100);
  advanceFor(state, result.duration + 0.05);
  assert.equal(target.owner, 'neutral');
  assert.equal(target.units, 60); // 100 attack power × (1 - 10% fortification)
});

test('tapping an enemy fortress dispatches automatically from an adjacent allied city', () => {
  const state = createInitialState();
  const capital = getTerritory(state, STARTING_CITY_IDS.player);
  const target = getTerritory(state, capital.neighbors.find((id) => {
    const city = getTerritory(state, id);
    return city.owner === 'neutral' && city.level === 1;
  }));
  state.selectedSource = null;
  const targeting = interactTerritory(state, target.id);
  assert.equal(targeting.action, 'confirm-attack');
  assert.equal(targeting.sourceId, capital.id);
  assert.equal(state.selectedSource, capital.id);
  assert.equal(state.marches.length, 0);
  const result = launchAttack(state, target.id, targeting.recommendedTroops, capital.id);
  assert.equal(result.action, 'marching');
  assert.equal(state.marches[0].targetId, target.id);
  assert.match(result.message, new RegExp(`từ ${capital.name}`));
});

test('deployment sends the chosen troop count and always leaves a reserve in the source city', () => {
  const state = createInitialState({ startingTroops: 20 });
  const source = getTerritory(state, STARTING_CITY_IDS.player);
  const target = getTerritory(state, source.neighbors.find((id) => {
    const city = getTerritory(state, id);
    return city.owner === 'neutral' && city.level === 1;
  }));
  const plan = interactTerritory(state, target.id);
  assert.equal(plan.action, 'confirm-attack');
  assert.equal(plan.maxTroops, 19);
  assert.equal(launchAttack(state, target.id, 0, source.id).action, 'invalid');
  assert.equal(launchAttack(state, target.id, 20, source.id).action, 'invalid');
  const march = launchAttack(state, target.id, 13, source.id);
  assert.equal(march.sent, 13);
  assert.equal(source.units, 7);
});

test('attack-availability markers match adjacency, VP and source-garrison rules', () => {
  const state = createInitialState();
  const capital = getTerritory(state, STARTING_CITY_IDS.player);
  const adjacent = getTerritory(state, capital.neighbors.find((id) => {
    const city = getTerritory(state, id);
    return city.owner === 'neutral' && city.level === 1;
  }));
  const distant = state.territories.find((city) => city.owner === 'neutral' && !capital.neighbors.includes(city.id));
  assert.equal(getAttackAvailability(state, adjacent).canAttack, true);
  assert.equal(getAttackAvailability(state, adjacent).sourceId, capital.id);
  assert.equal(getAttackAvailability(state, distant).reason, 'no-source');
  capital.units = 1;
  assert.equal(getAttackAvailability(state, adjacent).reason, 'no-source');
  capital.units = 2;
  adjacent.owner = 'bot_ember';
  adjacent.level = 2;
  state.troopsProduced.bot_ember = 5000;
  assert.equal(getAttackAvailability(state, adjacent).reason, 'insufficient-vp');
});

test('one tap transfers troops to any friendly city after entering reinforcement selection', () => {
  const state = createInitialState();
  disableBotTurns(state);
  state.sourceSelectionExplicit = true;
  const source = getTerritory(state, STARTING_CITY_IDS.player);
  source.units = 200;
  const target = state.territories.find((city) => city.owner === 'neutral' && !source.neighbors.includes(city.id));
  target.level = 1;
  target.owner = 'player';
  target.units = 25;
  assert.ok(!source.neighbors.includes(target.id));
  assert.ok(getAvailableTargets(state).some((city) => city.id === target.id));

  const result = interactTerritory(state, target.id);
  assert.equal(result.action, 'marching');
  assert.equal(result.transferring, true);
  assert.equal(source.units, 100);
  assert.equal(target.units, 25);
  advanceFor(state, result.duration + 1.05);
  assert.ok(target.units >= 125); // selected troops arrive; the garrison also recruits during the longer march
});

test('an explicitly selected source can be cleared and another owned city selected', () => {
  const state = createInitialState();
  state.sourceSelectionExplicit = true;
  const source = getTerritory(state, STARTING_CITY_IDS.player);
  const other = getTerritory(state, 'city_20');
  other.owner = 'player';
  assert.equal(interactTerritory(state, source.id).action, 'deselected');
  assert.equal(state.selectedSource, null);
  assert.equal(interactTerritory(state, other.id).action, 'selected');
  assert.equal(state.selectedSource, other.id);
});

test('choosing a friendly source city opens a deployment plan for an adjacent enemy', () => {
  const state = createInitialState();
  const capital = getTerritory(state, STARTING_CITY_IDS.player);
  const capturedCity = getTerritory(state, capital.neighbors.find((id) => getTerritory(state, id).owner === 'neutral'));
  capturedCity.owner = 'player';
  capturedCity.units = 200;
  const selected = selectSourceTerritory(state, capturedCity.id);
  assert.equal(selected.action, 'selected');
  assert.equal(state.selectedSource, capturedCity.id);
  assert.equal(state.marches.length, 0);
  const target = getTerritory(state, capturedCity.neighbors.find((id) => getTerritory(state, id).owner === 'neutral'));
  const plan = interactTerritory(state, target.id);
  assert.equal(plan.action, 'confirm-attack');
  assert.equal(plan.sourceId, capturedCity.id);
});

test('explicit source selection changes the departure city without sending troops', () => {
  const state = createInitialState();
  const capital = getTerritory(state, STARTING_CITY_IDS.player);
  const capturedCity = getTerritory(state, capital.neighbors.find((id) => getTerritory(state, id).owner === 'neutral'));
  capturedCity.owner = 'player';
  capturedCity.units = 200;
  assert.equal(state.selectedSource, capital.id);
  state.pendingSourceId = capturedCity.id;
  const chosen = selectSourceTerritory(state, capturedCity.id);
  assert.equal(chosen.action, 'selected');
  assert.equal(state.selectedSource, capturedCity.id);
  assert.equal(state.pendingSourceId, null);
  assert.equal(state.marches.length, 0);

  const target = getTerritory(state, capturedCity.neighbors.find((id) => getTerritory(state, id).owner === 'neutral'));
  const targeting = interactTerritory(state, target.id);
  assert.equal(targeting.action, 'confirm-attack');
  assert.equal(targeting.sourceId, capturedCity.id);
  const attack = launchAttack(state, target.id, targeting.recommendedTroops, capturedCity.id);
  assert.equal(attack.action, 'marching');
  assert.equal(attack.sourceId, capturedCity.id);
});

test('city upgrades spend gold, increase defense, recruits and gold production', () => {
  const state = createInitialState({ startingGold: 9 });
  const capital = getTerritory(state, STARTING_CITY_IDS.player);
  assert.equal(getUpgradeCost(1), 9);
  assert.equal(getUpgradeWoodCost(1), 40);
  const upgraded = upgradeCity(state, capital.id);
  assert.equal(upgraded.action, 'upgraded');
  assert.equal(capital.level, 2);
  assert.equal(state.gold, 0);
  assert.equal(state.wood, 60);
  assert.equal(getDefenseBonus(capital.level), 0.1);

  advanceFor(state, 1.05);
  assert.equal(capital.units, 250 + 2 * TROOPS_PER_LEVEL_PER_SECOND);
  assert.equal(state.gold, 2 * GOLD_PER_LEVEL_PER_SECOND);

  capital.level = MAX_CITY_LEVEL;
  assert.equal(upgradeCity(state, capital.id).action, 'max-level');
});

test('city interior buildings improve barracks, farming and pasture output', () => {
  const state = createInitialState({ startingTroops: 100, startingGold: 200, startingWood: 200, startingFood: 2000 });
  disableBotTurns(state);
  const city = getTerritory(state, STARTING_CITY_IDS.player);
  assert.equal(getCityBuildingInfo(city, 'barracks').effect, '5 lính/giây');
  assert.deepEqual([getCityBuildingInfo(city, 'farm').goldCost, getCityBuildingInfo(city, 'farm').woodCost], [25, 35]);
  assert.equal(getCityBuildingInfo(city, 'farm').level, 0);
  assert.equal(getCityBuildingInfo(city, 'pasture').level, 0);

  assert.equal(upgradeCityBuilding(state, city.id, 'farm').level, 1);
  assert.equal(state.gold, 175);
  assert.equal(state.wood, 165);
  assert.equal(city.farmLevel, 1);
  assert.equal(getFarmWorkerOutput(city.level, city.farmLevel), 9);
  assert.equal(upgradeCityBuilding(state, city.id, 'pasture').level, 1);
  assert.equal(state.gold, 155);
  assert.equal(state.wood, 135);
  assert.equal(city.pastureLevel, 1);
  assert.equal(upgradeCityBuilding(state, city.id, 'barracks').level, 2);
  assert.equal(state.gold, 100);
  assert.equal(state.wood, 75);
  assert.equal(getCityBuildingInfo(city, 'barracks').effect, '7 lính/giây · +4% quân lực');

  const troopsBefore = city.units;
  const foodBefore = state.food;
  advanceFor(state, 1.05);
  assert.equal(city.units, troopsBefore + 7);
  assert.equal(state.food, foodBefore);
});

test('city guards move out of the garrison, add to defense, and can be recalled', () => {
  const state = createInitialState({ startingTroops: 100 });
  const city = getTerritory(state, STARTING_CITY_IDS.player);
  city.units = 100;
  city.barracksLevel = 3;
  const troopCount = getPlayerTroopCount(state);
  const defense = getTerritoryDefense(city);

  const posted = assignCityGuard(state, city.id, 30);
  assert.equal(posted.action, 'guard-posted');
  assert.equal(city.units, 70);
  assert.equal(city.guardUnits, 30);
  assert.equal(getPlayerTroopCount(state), troopCount);
  assert.equal(getTerritoryDefense(city), defense);

  assert.equal(assignCityGuard(state, city.id, -7).returned, 7);
  assert.equal(city.units, 77);
  assert.equal(city.guardUnits, 23);
  assert.equal(assignCityGuard(state, city.id, -100).action, 'guard-recalled');
  assert.equal(city.units, 100);
  assert.equal(city.guardUnits, 0);
  assert.equal(assignCityGuard(state, city.id, -1).action, 'no-guards');
});

test('soldier work crews chop trees and hunt food to feed the army', () => {
  const state = createInitialState({ startingTroops: 50, startingFood: 300, startingWood: 0 });
  const capital = getTerritory(state, STARTING_CITY_IDS.player);
  const woodTeam = assignWorker(state, 'wood');
  assert.equal(woodTeam.action, 'assigned');
  assert.equal(capital.units, 49);
  assert.equal(state.workerTeams[0].workers, WORKER_CREW_SIZE);
  assert.equal(state.workerTeams[0].carryCapacity, WORKER_CARRY_CAPACITY);
  assert.equal(state.workerTeams[0].status, 'travelling');
  advanceFor(state, state.workerTeams[0].travelDuration + 2.2);
  assert.ok(state.workerTeams[0].carried >= 5);
  assert.equal(state.workerTeams[0].status, 'working');

  const beforeFood = state.food;
  const huntTeam = assignWorker(state, 'food');
  assert.equal(huntTeam.action, 'assigned');
  advanceFor(state, state.workerTeams[1].travelDuration + 2.2);
  assert.ok(state.workerTeams[1].carried > 0, 'the hunter should carry gathered food instead of depositing it in the field');
  assert.ok(state.food <= beforeFood);
  assert.equal(state.workerTeams[1].type, 'food');
});

test('VP follows city-tier milestones with a small lifetime troop bonus', () => {
  const state = createInitialState({ startingTroops: 100 });
  const capital = getTerritory(state, STARTING_CITY_IDS.player);
  assert.equal(getFactionVP(state, 'player'), 20);
  capital.level = 2;
  assert.equal(getFactionVP(state, 'player'), 22);
  capital.level = 1;
  state.troopsProduced.player = 200000;
  assert.equal(getFactionVP(state, 'player'), 120);
  state.troopsProduced.player = 100;
  advanceFor(state, 1.05);
  assert.equal(getFactionVP(state, 'player'), 20);
});

test('underdogs may attack higher-VP rivals while city-tier VP still gates the assault', () => {
  const state = createInitialState({ startingTroops: 100 });
  const capital = getTerritory(state, STARTING_CITY_IDS.player);
  const target = getTerritory(state, capital.neighbors.find((id) => {
    const city = getTerritory(state, id);
    return city.owner === 'neutral' && city.level === 1;
  }));
  target.level = 1;
  target.owner = 'bot_ember';
  target.units = 100;
  state.troopsProduced.bot_ember = 1920000;
  assert.equal(getFactionVP(state, 'player'), 20);
  assert.equal(getFactionVP(state, 'bot_ember'), 1000);
  assert.equal(getCaptureVPRequirement(state, target), 20);
  assert.equal(getCaptureVPRequirement(state, target, 'bot_jade'), 20);
  assert.equal(interactTerritory(state, target.id).action, 'confirm-attack');

  target.level = 2;
  assert.equal(getCaptureVPRequirement(state, target), 22);
  assert.equal(interactTerritory(state, target.id).action, 'insufficient-vp');
  state.troopsProduced.player = 4000;
  assert.equal(getFactionVP(state, 'player'), 22);
  assert.equal(getCaptureVPRequirement(state, target), 22);
  assert.equal(interactTerritory(state, target.id).action, 'confirm-attack');

  // A leading attacker must meet the defender's total VP before attacking downward.
  state.troopsProduced.player = 1960000;
  state.troopsProduced.bot_ember = 0;
  target.level = 1;
  assert.equal(getFactionVP(state, 'player'), 1000);
  assert.equal(getFactionVP(state, 'bot_ember'), 40);
  assert.equal(getCaptureVPRequirement(state, target), 40);
  assert.equal(interactTerritory(state, target.id).action, 'confirm-attack');
});

test('one worker carries 500 timber home from a finite forest; depleted patches regrow', () => {
  const state = createInitialState({ startingTroops: 50, startingFood: 5000, startingWood: 0 });
  disableBotTurns(state);
  const sites = state.resourceSites;
  assert.ok(sites.filter((site) => site.type === 'wood' || site.type === 'food' || site.type === 'farm').every((site) => site.stock === RESOURCE_SITE_YIELD));
  const forestTeam = assignWorker(state, 'wood');
  assert.equal(forestTeam.action, 'assigned');
  const team = state.workerTeams[0];
  const capital = getTerritory(state, STARTING_CITY_IDS.player);
  const forest = sites.find((site) => site.id === team.siteId);
  assert.equal(forest.type, 'wood');
  assert.equal(team.workers, 1);
  assert.equal(team.carryCapacity, 500);
  assert.ok(forest.regrowDelay >= RESOURCE_RESPAWN_MIN_SECONDS && forest.regrowDelay <= RESOURCE_RESPAWN_MAX_SECONDS);
  forest.stock = WORKER_CARRY_CAPACITY;
  advanceFor(state, team.travelDuration + WORKER_CARRY_CAPACITY / 5 + 0.2);
  assert.equal(team.carried, WORKER_CARRY_CAPACITY);
  assert.equal(team.status, 'returning');
  assert.equal(state.wood, 0);
  assert.ok(capital.units > 49, 'the home garrison continues recruiting while its worker is away');
  const garrisonWhileWorkerReturns = capital.units;
  assert.equal(forest.stock, 0);
  assert.equal(forest.depleted, true);

  advanceFor(state, team.travelDuration + 0.2);
  assert.equal(state.wood, WORKER_CARRY_CAPACITY);
  assert.ok(capital.units >= garrisonWhileWorkerReturns + 1, 'the returning worker rejoins the garrison');
  assert.equal(state.workerTeams.length, 0);
  assert.equal(getFarmWorkerOutput(1), 6);
  assert.equal(getFarmWorkerOutput(2), 6);
  assert.equal(getFarmWorkerOutput(3), 8);
  assert.equal(getFarmWorkerOutput(5), 10);
  assert.equal(getFarmWorkerOutput(13), 18);
  assert.equal(getFarmWorkerOutput(100), 18);

  const remaining = forest.regrowDelay - forest.respawnTimer - 0.1;
  advanceFor(state, remaining);
  assert.equal(forest.stock, 0);
  advanceFor(state, 0.2);
  assert.equal(forest.stock, RESOURCE_SITE_YIELD);
  assert.equal(forest.depleted, false);

  assert.equal(assignWorker(state, 'farm').action, 'assigned');
  const farmTeam = state.workerTeams[0];
  const farmSite = sites.find((site) => site.id === farmTeam.siteId);
  const farmStockBefore = farmSite.stock;
  advanceFor(state, farmTeam.travelDuration + 2.1);
  assert.ok(farmSite.stock < farmStockBefore);
  assert.equal(farmTeam.type, 'farm');
});

test('workers stay out for a full 500 load and retarget another patch instead of returning short', () => {
  const state = createInitialState({ startingTroops: 50, startingFood: 100000, startingWood: 0 });
  disableBotTurns(state);
  assert.equal(assignWorker(state, 'wood').action, 'assigned');
  const team = state.workerTeams[0];
  const forest = state.resourceSites.find((site) => site.id === team.siteId);
  const alternateForest = state.resourceSites.find((site) => site.type === 'wood' && site.id !== forest.id);
  assert.ok(alternateForest);

  for (const site of state.resourceSites.filter((entry) => entry.type === 'wood')) {
    site.stock = 0;
    site.depleted = true;
    site.respawnTimer = 0;
    site.regrowDelay = 10000;
  }
  forest.stock = 10;
  forest.depleted = false;

  advanceFor(state, team.travelDuration + 2.2);
  assert.equal(team.carried, 10);
  assert.equal(team.status, 'waiting');
  assert.equal(state.wood, 0, 'the crew must not return its partial load');

  alternateForest.stock = 490;
  alternateForest.depleted = false;
  advanceFor(state, 2.2);
  assert.equal(team.siteId, alternateForest.id);
  assert.equal(team.status, 'travelling');
  assert.deepEqual(team.travelFrom, { x: forest.x, y: forest.y });

  const travelToAlternate = team.travelDuration;
  advanceFor(state, travelToAlternate + WORKER_CARRY_CAPACITY / 5 + 0.5);
  assert.equal(team.carried, WORKER_CARRY_CAPACITY);
  assert.equal(team.status, 'returning');
  assert.equal(state.wood, 0);

  const returnTravel = team.travelDuration;
  advanceFor(state, returnTravel + 0.3);
  assert.equal(state.wood, WORKER_CARRY_CAPACITY);
  assert.equal(state.workerTeams.length, 0);
});

test('a returning worker retargets a safe city if its home is captured', () => {
  const state = createInitialState({ startingTroops: 50, startingFood: 5000, startingWood: 0 });
  disableBotTurns(state);
  const source = getTerritory(state, STARTING_CITY_IDS.player);
  const alternateHome = getTerritory(state, 'city_39');
  alternateHome.owner = 'player';
  alternateHome.units = 10;

  assert.equal(assignWorker(state, 'wood').action, 'assigned');
  const team = state.workerTeams[0];
  const site = state.resourceSites.find((entry) => entry.id === team.siteId);
  site.stock = WORKER_CARRY_CAPACITY;
  advanceFor(state, team.travelDuration + WORKER_CARRY_CAPACITY / 5 + 0.2);
  assert.equal(team.status, 'returning');
  source.owner = 'bot_ember';

  advanceFor(state, 0.2);
  assert.equal(team.sourceId, alternateHome.id);
  const redirectedDuration = team.travelDuration;
  advanceFor(state, redirectedDuration + 0.2);
  assert.equal(state.wood, WORKER_CARRY_CAPACITY);
  assert.ok(alternateHome.units >= 11, 'the worker joins a remaining friendly garrison');
  assert.equal(state.workerTeams.length, 0);
});

test('AI rivals upgrade exposed cities and spend timber like strategic players', () => {
  const state = createInitialState();
  const capital = getTerritory(state, STARTING_CITY_IDS.bot_ember);
  advanceFor(state, 11.5);
  assert.ok(capital.level >= 2);
  assert.ok(state.botResources.bot_ember.gold < 180 + 5 * 12);
  assert.ok(state.botResources.bot_ember.wood < 160);
});

test('an unfed player army loses soldiers and stops recruiting, including city guards', () => {
  const state = createInitialState({ startingTroops: 100, startingFood: 0 });
  const capital = getTerritory(state, STARTING_CITY_IDS.player);
  advanceFor(state, 1.05);
  assert.equal(state.food, 0);
  assert.ok(capital.units < 100);
  assert.equal(state.lastAction.type, 'starving');

  const guardedState = createInitialState({ startingTroops: 100, startingFood: 0 });
  const guardedCapital = getTerritory(guardedState, STARTING_CITY_IDS.player);
  guardedCapital.units = 0;
  guardedCapital.guardUnits = 100;
  advanceFor(guardedState, 1.05);
  assert.ok(guardedCapital.guardUnits < 100, 'guards are still army and suffer famine attrition');
});

test('AI food crews harvest the same finite food nodes as the player', () => {
  const state = createInitialState({ botStartingTroops: 250 });
  disableBotTurns(state);
  const botCity = getTerritory(state, STARTING_CITY_IDS.bot_ember);
  state.botResources.bot_ember.food = 0;
  state.aiTimers.bot_ember = BOT_TURN_BASE_INTERVAL - 1;
  advanceFor(state, 1.2);
  const team = state.workerTeams.find((worker) => worker.factionId === 'bot_ember');
  assert.ok(team);
  assert.ok(team.type === 'food' || team.type === 'farm');
  assert.equal(botCity.units, 247); // hunger attrition is followed by a single-soldier work crew
  const site = state.resourceSites.find((resource) => resource.id === team.siteId);
  const stockBefore = site.stock;
  advanceFor(state, team.travelDuration + 1.1);
  assert.ok(site.stock < stockBefore);
  assert.ok(team.carried > 0, 'AI haulers also carry food back before it enters the faction stores');
});

test('six bot lords wait through development before staggered expansion', () => {
  const state = createInitialState({ botStartingTroops: 250 });
  advanceFor(state, 8);
  assert.ok(BOT_FACTIONS.every((factionId) => getFactionCount(state, factionId) === 1));
  advanceFor(state, 17);
  assert.ok(BOT_FACTIONS.some((factionId) => getFactionCount(state, factionId) > 1));
  assert.ok(state.lastBotAction);
});

test('victory is declared when all six rival lords lose their cities', () => {
  const state = createInitialState();
  for (const factionId of BOT_FACTIONS) {
    for (const city of state.territories) {
      if (city.owner === factionId) city.owner = 'player';
    }
  }
  advanceGame(state, 0.05);
  assert.equal(state.winner, 'player');
  assert.equal(state.lastAction.type, 'victory');
  assert.equal(interactTerritory(state, 'city_0').action, 'game-over');
  assert.equal(upgradeCity(state, STARTING_CITY_IDS.player).action, 'game-over');
});

test('non-adjacent hostile cities cannot be attacked and node editing stays in bounds', () => {
  const state = createInitialState();
  const capital = getTerritory(state, STARTING_CITY_IDS.player);
  const nonNeighbor = state.territories.find((city) => city.owner === 'neutral' && !capital.neighbors.includes(city.id));
  assert.equal(interactTerritory(state, nonNeighbor.id).action, 'invalid');
  assert.deepEqual(clampMapPosition({ x: -3000, y: 2400 }), { x: -1800, y: 1800 });
  assert.deepEqual(clampMapPosition({ x: 0, y: 0 }), { x: 0, y: 0 });
});
