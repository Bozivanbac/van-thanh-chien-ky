/**
- Vạn Thành Chiến Kỳ — Bản hoàn chỉnh đã đồng bộ nâng cấp nội thành, modal, do thám và điều khiển PC/Mobile.
 */

import {
  MAX_DT,
  PLAYER_FACTION,
  TERRITORY_SEEDS,
  abandonCapitalProtection,
  STARTING_CITY_IDS,
  createInitialState,
  getAvailableTargets,
  interactTerritory,
  selectSourceTerritory,
  launchAttack,
  upgradeCity,
  assignWorker,
  upgradeCityBuilding,
  assignCityGuard,
  advanceGame,
  clampMapPosition
} from './src/core/warLogic.js';
import { createMapRenderer } from './src/ui/mapRenderer.js';

let activeCleanup = null;
const SAVE_STORAGE_KEY = 'van_thanh_chien_ky_save_v2';
const SCOUT_GOLD_COST = 15;
const SCOUT_FOOD_COST = 20;
const SCOUT_INTEL_DURATION = 90;

const DEFAULT_CONFIG = {
  backgroundColor: '#101a26',
  panelColor: '#1a2736',
  playerColor: '#489cff',
  neutralColor: '#c9ad72',
  botEmberColor: '#e56852',
  botIrisColor: '#ae7bea',
  botAzureColor: '#49c1cc',
  botJadeColor: '#6ec46f',
  botAshColor: '#d48b3f',
  botSandColor: '#e2cf69',
  startingTroops: 250,
  botStartingTroops: 250,
  startingGold: 100,
  startingWood: 100,
  startingFood: 500,
  layout: Object.fromEntries(TERRITORY_SEEDS.map(({ id, x, y }) => [id, { x, y }]))
};

async function ensureThreeLoaded() {
  if (window.THREE) return window.THREE;
  const cdns = [
    'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
    'https://unpkg.com/three@0.160.0/build/three.module.js'
  ];
  for (const url of cdns) {
    try {
      const mod = await import(url);
      if (mod && Object.keys(mod).length) {
        window.THREE = mod;
        return mod;
      }
    } catch (err) {
      console.warn('Thử tải Three.js từ nguồn dự phòng:', url, err);
    }
  }
  throw new Error('Không thể tải thư viện đồ họa 3D Three.js.');
}

function isTouchDevice() {
  return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
}

function injectResponsiveStyles() {
  const styleId = 'vtc-responsive-pc-mobile-css';
  if (document.getElementById(styleId)) return;
  const style = document.createElement('style');
  style.id = styleId;
  style.textContent = `
    html, body, #game-root {
      width: 100%;
      height: 100%;
      margin: 0;
      padding: 0;
      overflow: hidden;
      -webkit-user-select: none;
      user-select: none;
      -webkit-tap-highlight-color: transparent;
    }

    #game-root canvas {
      touch-action: none;
    }

    .vc-mini-ctrl.zoom {
      display: none !important;
    }

    #vtc-toast {
      top: auto !important;
      bottom: 84px !important;
      font-size: 12px !important;
      padding: 6px 12px !important;
      max-width: calc(100vw - 24px);
    }

    #vtc-target-banner {
      position: fixed;
      top: 112px;
      left: 50%;
      transform: translateX(-50%) translateY(-16px);
      z-index: 1200;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 12px;
      border-radius: 999px;
      background: rgba(153, 27, 27, 0.94);
      border: 1.5px solid rgba(254, 202, 202, 0.7);
      color: #fff;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 12px;
      font-weight: 700;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s ease, transform 0.2s ease;
      max-width: calc(100vw - 20px);
      white-space: nowrap;
    }
    #vtc-target-banner.active {
      opacity: 1;
      pointer-events: auto;
      transform: translateX(-50%) translateY(0);
    }
    #vtc-target-banner .vtc-banner-text {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #vtc-target-banner button {
      background: rgba(0, 0, 0, 0.35);
      border: 1px solid rgba(255, 255, 255, 0.45);
      color: #fff;
      border-radius: 999px;
      padding: 3px 9px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      flex-shrink: 0;
    }

    @media (max-width: 768px), (max-height: 540px) {
      #vtc-top-controls, .vtc-controls {
        top: 6px !important;
        left: 6px !important;
        gap: 4px !important;
      }
      #btn-vtc-sound, #btn-vtc-save, #btn-vtc-reset {
        padding: 4px 7px !important;
        font-size: 12px !important;
        min-height: 28px !important;
        border-radius: 8px !important;
      }
      #btn-vtc-sound .vtc-btn-label,
      #btn-vtc-save .vtc-btn-label,
      #btn-vtc-reset .vtc-btn-label {
        display: none !important;
      }
      #vtc-target-banner {
        top: 102px;
        font-size: 11.5px;
      }
    }
  `;
  document.head.appendChild(style);
}

function showToastMessage(text, isWarning = false) {
  const toast = document.getElementById('vtc-toast');
  if (!toast) return;
  toast.textContent = text;
  toast.style.color = isWarning ? '#ffa8a8' : '#8ce99a';
  toast.style.borderColor = isWarning ? 'rgba(255, 168, 168, 0.45)' : 'rgba(140, 233, 154, 0.4)';
  toast.classList.add('show');
  window.clearTimeout(toast._hideTimer);
  toast._hideTimer = window.setTimeout(() => toast.classList.remove('show'), 2200);
}

function saveGameProgress(state, silent = false) {
  try {
    const snapshot = {
      savedAt: Date.now(),
      gold: state.gold,
      wood: state.wood,
      food: state.food,
      elapsed: state.elapsed,
      capitalProtected: state.capitalProtected,
      scoutedCities: state.scoutedCities || {},
      territories: state.territories.map((t) => ({
        id: t.id,
        owner: t.owner,
        units: t.units,
        level: t.level,
        guardUnits: t.guardUnits,
        barracksLevel: t.barracksLevel,
        farmLevel: t.farmLevel,
        pastureLevel: t.pastureLevel
      }))
    };
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(snapshot));
    if (!silent) showToastMessage('Đã lưu tiến trình chiến dịch!');
  } catch (e) {
    console.warn('Không thể lưu game:', e);
  }
}

function restoreGameProgress(state) {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return false;
    const snapshot = JSON.parse(raw);
    if (!snapshot || !Array.isArray(snapshot.territories)) return false;

    if (typeof snapshot.gold === 'number') state.gold = snapshot.gold;
    if (typeof snapshot.wood === 'number') state.wood = snapshot.wood;
    if (typeof snapshot.food === 'number') state.food = snapshot.food;
    if (typeof snapshot.elapsed === 'number') state.elapsed = snapshot.elapsed;
    if (typeof snapshot.capitalProtected === 'boolean') state.capitalProtected = snapshot.capitalProtected;
    if (snapshot.scoutedCities && typeof snapshot.scoutedCities === 'object') {
      state.scoutedCities = { ...snapshot.scoutedCities };
    }

    const savedMap = new Map(snapshot.territories.map((item) => [item.id, item]));
    for (const territory of state.territories) {
      const saved = savedMap.get(territory.id);
      if (!saved) continue;
      territory.owner = saved.owner;
      if (typeof saved.units === 'number') territory.units = saved.units;
      if (typeof saved.level === 'number') territory.level = saved.level;
      if (typeof saved.guardUnits === 'number') territory.guardUnits = saved.guardUnits;
      if (typeof saved.barracksLevel === 'number') territory.barracksLevel = saved.barracksLevel;
      if (typeof saved.farmLevel === 'number') territory.farmLevel = saved.farmLevel;
      if (typeof saved.pastureLevel === 'number') territory.pastureLevel = saved.pastureLevel;
    }
    return true;
  } catch (e) {
    console.warn('Không thể khôi phục bản lưu:', e);
    return false;
  }
}

function getRuntimeConfig(mode) {
  const supplied = window.gameConfig || {};
  const config = {
    ...DEFAULT_CONFIG,
    ...supplied,
    layout: { ...DEFAULT_CONFIG.layout, ...(supplied.layout || {}) }
  };
  if (mode === 'edit') {
    window.gameConfig = { ...supplied, ...config, layout: { ...config.layout } };
    return window.gameConfig;
  }
  return config;
}

function advanceScouts(state, dt) {
  if (!state.scoutedCities) state.scoutedCities = {};
  if (!Array.isArray(state.scouts) || !state.scouts.length) return;

  for (let i = state.scouts.length - 1; i >= 0; i -= 1) {
    const scout = state.scouts[i];
    scout.elapsed += dt;
    if (scout.elapsed >= scout.duration) {
      state.scoutedCities[scout.targetId] = state.elapsed + SCOUT_INTEL_DURATION;
      const target = state.territories.find((c) => c.id === scout.targetId);
      const msg = `👁️ Trinh sát đã báo về từ ${target?.name || 'thành địch'}: Lộ rõ quân số & DEF trong ${SCOUT_INTEL_DURATION}s!`;
      state.lastAction = { type: 'scout-complete', message: msg };
      showToastMessage(msg);
      window.lib?.haptics?.play('success');
      state.scouts.splice(i, 1);
    }
  }
}

async function run(mode) {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }

  injectResponsiveStyles();
  await ensureThreeLoaded();

  const currentMode = mode === 'edit' ? 'edit' : 'play';
  const root = document.getElementById('game-root') || document.body;
  const config = getRuntimeConfig(currentMode);
  const state = createInitialState(config);
  state.scoutedCities = state.scoutedCities || {};
  state.scouts = state.scouts || [];

  if (currentMode === 'play' && restoreGameProgress(state)) {
    state.lastAction = {
      type: 'restored',
      message: 'Đã khôi phục tiến trình ván đấu trước đó.'
    };
    window.setTimeout(() => showToastMessage('Đã tải lại ván đấu đang chơi!'), 500);
  }

  const renderer = createMapRenderer(root, state, config, currentMode);
  const canvas = renderer.canvas;
  const buttons = renderer.buttons;
  canvas.style.touchAction = 'none';

  let targetBanner = document.getElementById('vtc-target-banner');
  if (!targetBanner) {
    targetBanner = document.createElement('div');
    targetBanner.id = 'vtc-target-banner';
    targetBanner.innerHTML = `
      <span class="vtc-banner-text">⚔️ Chạm thành địch để đánh hoặc thành ta để chi viện</span>
      <button type="button" id="vtc-cancel-target-btn">Hủy</button>
    `;
    document.body.appendChild(targetBanner);
  }
  const bannerTextEl = targetBanner.querySelector('.vtc-banner-text');
  const cancelTargetBtn = document.getElementById('vtc-cancel-target-btn');

  const soundBtn = document.getElementById('btn-vtc-sound');
  const saveBtn = document.getElementById('btn-vtc-save');
  const resetBtn = document.getElementById('btn-vtc-reset');

  function syncSoundButtonUI() {
    if (!soundBtn || !window.warAudio) return;
    const icon = window.warAudio.enabled ? '🔊' : '🔇';
    const label = window.warAudio.enabled ? ' Âm thanh' : ' Tắt tiếng';
    soundBtn.innerHTML = `${icon}<span class="vtc-btn-label">${label}</span>`;
  }
  syncSoundButtonUI();

  const handleSoundToggle = () => {
    window.warAudio?.toggle();
    syncSoundButtonUI();
  };
  const handleManualSave = () => {
    if (currentMode === 'play') saveGameProgress(state, false);
  };
  const handleResetGame = () => {
    if (window.confirm('Bạn có chắc muốn xóa bản lưu hiện tại và bắt đầu chinh phạt lại từ đầu không?')) {
      localStorage.removeItem(SAVE_STORAGE_KEY);
      run('play');
      showToastMessage('Đã khởi tạo chiến dịch mới!');
    }
  };

  soundBtn?.addEventListener('click', handleSoundToggle);
  saveBtn?.addEventListener('click', handleManualSave);
  resetBtn?.addEventListener('click', handleResetGame);

  const activePointers = new Map();
  let lastPinchDist = null;
  let lastPinchMid = null;
  let draggingId = null;
  let activePointerId = null;
  let pendingCityId = null;
  let pointerStart = null;
  let pointerLast = null;
  let isPanning = false;
  let pointerMoved = false;
  let pointerLastTime = 0;
  let panVelocityX = 0;
  let panVelocityY = 0;
  let attackModeActive = false;
  let pendingDeployment = null;
  let interiorCityId = null;
  let capitalConfirmOpen = false;
  let inspectedCityId = null;
  let scoutSeq = 1;

  const DRAG_THRESHOLD_PX = isTouchDevice() ? 14 : 7;

  function setAttackMode(active) {
    attackModeActive = Boolean(active);
    state.sourceSelectionExplicit = attackModeActive;
    if (buttons.attackMode) {
      buttons.attackMode.classList.toggle('active', attackModeActive);
      buttons.attackMode.setAttribute('aria-pressed', String(attackModeActive));
    }
    const source = state.territories.find((entry) => entry.id === state.selectedSource);
    if (attackModeActive && source && source.owner === PLAYER_FACTION) {
      if (bannerTextEl) {
        bannerTextEl.textContent = `⚔️ Xuất quân từ ${source.name}: Chạm thành địch để đánh · thành ta để chi viện`;
      }
      targetBanner.classList.add('active');
    } else {
      targetBanner.classList.remove('active');
    }
  }

  const handleCancelTargetBanner = () => {
    setAttackMode(false);
    state.lastAction = { type: 'attack-cancelled', message: 'Đã hủy lệnh xuất quân.' };
    window.lib?.haptics?.play('tick');
    renderer.render();
  };
  cancelTargetBtn?.addEventListener('click', handleCancelTargetBanner);

  function handleScoutCity() {
    if (currentMode !== 'play' || !inspectedCityId) return;
    const target = state.territories.find((entry) => entry.id === inspectedCityId);
    if (!target || target.owner === PLAYER_FACTION) return;

    if (state.gold < SCOUT_GOLD_COST || state.food < SCOUT_FOOD_COST) {
      const msg = `Cần ${SCOUT_GOLD_COST} Vàng và ${SCOUT_FOOD_COST} Lương thực để cử trinh sát!`;
      showToastMessage(msg, true);
      window.lib?.haptics?.play('error');
      return;
    }

    if (state.scouts.some((s) => s.targetId === target.id)) {
      showToastMessage(`Trinh sát đang trên đường tới ${target.name}!`, true);
      return;
    }

    const ownedCities = state.territories.filter((c) => c.owner === PLAYER_FACTION);
    if (!ownedCities.length) return;
    let nearestSource = ownedCities[0];
    let bestDist = Infinity;
    for (const c of ownedCities) {
      const d = Math.hypot(c.x - target.x, c.y - target.y);
      if (d < bestDist) {
        bestDist = d;
        nearestSource = c;
      }
    }

    state.gold -= SCOUT_GOLD_COST;
    state.food -= SCOUT_FOOD_COST;
    const travelDuration = Math.max(2.2, Math.min(6.5, bestDist / 120));
    state.scouts.push({
      id: scoutSeq++,
      sourceId: nearestSource.id,
      targetId: target.id,
      elapsed: 0,
      duration: travelDuration
    });

    const msg = `🐎 Đã cử trinh sát từ ${nearestSource.name} đi do thám ${target.name}!`;
    state.lastAction = { type: 'scouting', message: msg };
    showToastMessage(msg);
    window.warAudio?.play('march');
    window.lib?.haptics?.play('tick');
    renderer.render();
  }
  buttons.scoutCity?.addEventListener('click', handleScoutCity);

  function handleAttackModeToggle() {
    if (currentMode !== 'play') return;
    const inspected = inspectedCityId ? state.territories.find((entry) => entry.id === inspectedCityId) : null;

    if (inspected && inspected.owner !== PLAYER_FACTION) {
      const result = interactTerritory(state, inspected.id);
      if (result.action === 'confirm-attack') {
        inspectedCityId = null;
        renderer.closeCityModal();
        pendingDeployment = result;
        renderer.openDeployment(result);
        window.lib?.haptics?.play('tick');
      } else {
        state.lastAction = { type: result.action, message: result.message };
        showToastMessage(result.message, true);
        window.lib?.haptics?.play('error');
      }
      renderer.render();
      return;
    }

    const sourceId = (inspected && inspected.owner === PLAYER_FACTION) ? inspected.id : state.selectedSource;
    const source = state.territories.find((entry) => entry.id === sourceId);
    if (!source || source.owner !== PLAYER_FACTION) return;

    if (source.units < 2) {
      const msg = `${source.name} cần tối thiểu 2 quân để xuất chinh!`;
      state.lastAction = { type: 'insufficient', message: msg };
      showToastMessage(msg, true);
      window.lib?.haptics?.play('error');
      renderer.render();
      return;
    }

    state.selectedSource = source.id;
    inspectedCityId = null;
    renderer.closeCityModal();
    setAttackMode(true);

    state.lastAction = {
      type: 'attack-ready',
      message: `Xuất quân từ ${source.name}: Chạm vào thành địch để tấn công hoặc thành ta để chi viện!`
    };
    window.lib?.haptics?.play('tick');
    renderer.render();
  }
  buttons.attackMode?.addEventListener('click', handleAttackModeToggle);
  setAttackMode(false);

  function handleMapGuard(amount) {
    if (currentMode !== 'play') return;
    const targetId = inspectedCityId || state.selectedSource;
    if (!targetId) return;
    const result = assignCityGuard(state, targetId, amount);
    if (result.action === 'guard-posted' || result.action === 'guard-recalled') {
      window.lib?.haptics?.play('success');
      saveGameProgress(state, true);
    } else {
      showToastMessage(result.message, true);
      window.lib?.haptics?.play('error');
    }
    renderer.render();
  }
  buttons.mapGuardOut?.addEventListener('click', () => handleMapGuard(1));
  buttons.mapGuardIn?.addEventListener('click', () => handleMapGuard(-1));

  function handleTroopSliderInput() {
    renderer.setDeploymentCount(Number(buttons.troopSlider.value));
  }

  function changeDeploymentCount(delta) {
    const slider = buttons.troopSlider;
    slider.value = String(Math.max(Number(slider.min), Math.min(Number(slider.max), Number(slider.value) + delta)));
    handleTroopSliderInput();
    window.lib?.haptics?.play('tick');
  }

  const handleTroopMinus = () => changeDeploymentCount(-1);
  const handleTroopPlus = () => changeDeploymentCount(1);

  function setRecommendedDeployment() {
    if (!pendingDeployment) return;
    const target = state.territories.find((c) => c.id === pendingDeployment.targetId);
    const revealed = !target || target.owner === PLAYER_FACTION || (state.scoutedCities?.[target.id] || 0) > state.elapsed;
    const value = !revealed
      ? Math.max(1, Math.floor(pendingDeployment.maxTroops * 0.5))
      : pendingDeployment.canCaptureWithMax
        ? pendingDeployment.minCaptureTroops
        : pendingDeployment.maxTroops;
    buttons.troopSlider.value = String(Math.max(1, Math.min(pendingDeployment.maxTroops, value)));
    handleTroopSliderInput();
    window.lib?.haptics?.play('tick');
  }

  function closeDeployment(message = '') {
    if (!pendingDeployment) return;
    pendingDeployment = null;
    state.selectedTarget = null;
    setAttackMode(false);
    renderer.closeDeployment();
    if (message) state.lastAction = { type: 'deployment-cancelled', message };
    renderer.render();
  }

  function handleCancelDeployment() {
    closeDeployment('Đã hủy điều quân.');
    window.lib?.haptics?.play('tick');
  }

  function handleConfirmDeployment() {
    if (!pendingDeployment) return;
    const order = pendingDeployment;
    const result = launchAttack(state, order.targetId, Number(buttons.troopSlider.value), order.sourceId);
    pendingDeployment = null;
    setAttackMode(false);
    renderer.closeDeployment();
    if (result.action === 'marching') {
      window.warAudio?.play('march');
      if (navigator.vibrate) navigator.vibrate(18);
    } else {
      showToastMessage(result.message, true);
      window.lib?.haptics?.play('error');
    }
    if (result.action !== 'marching') state.lastAction = { type: result.action, message: result.message };
    renderer.render();
  }

  buttons.troopSlider?.addEventListener('input', handleTroopSliderInput);
  buttons.troopMinus?.addEventListener('click', handleTroopMinus);
  buttons.troopPlus?.addEventListener('click', handleTroopPlus);
  buttons.troopRecommended?.addEventListener('click', setRecommendedDeployment);
  buttons.deployCancel?.addEventListener('click', handleCancelDeployment);
  buttons.deployClose?.addEventListener('click', handleCancelDeployment);
  buttons.deployConfirm?.addEventListener('click', handleConfirmDeployment);

  function handleAbandonCapitalRequest() {
    const capital = state.territories.find((city) => city.id === STARTING_CITY_IDS.player);
    if (!state.capitalProtected || state.selectedSource !== capital?.id) return;
    capitalConfirmOpen = true;
    renderer.openCapitalConfirm();
  }

  function handleCapitalConfirmCancel() {
    capitalConfirmOpen = false;
    renderer.closeCapitalConfirm();
  }

  function handleCapitalConfirmAbandon() {
    if (!capitalConfirmOpen) return;
    const result = abandonCapitalProtection(state);
    capitalConfirmOpen = false;
    renderer.closeCapitalConfirm();
    window.lib?.haptics?.play(result.action === 'unprotected' ? 'warning' : 'tick');
    renderer.render();
  }

  buttons.abandonCapital?.addEventListener('click', handleAbandonCapitalRequest);
  buttons.capitalCancel?.addEventListener('click', handleCapitalConfirmCancel);
  buttons.capitalConfirm?.addEventListener('click', handleCapitalConfirmAbandon);

  function runTerritoryAction(id) {
    const tappedCity = state.territories.find((territory) => territory.id === id);
    if (!tappedCity) return;

    if (attackModeActive) {
      if (tappedCity.owner === PLAYER_FACTION) {
        if (tappedCity.id === state.selectedSource) {
          setAttackMode(false);
          inspectedCityId = id;
          renderer.openCityModal(id);
          renderer.render();
          return;
        }
        const result = interactTerritory(state, id);
        if (result.action === 'marching') {
          window.warAudio?.play('march');
          showToastMessage(result.message);
          setAttackMode(false);
        } else {
          showToastMessage(result.message, true);
          window.lib?.haptics?.play('error');
        }
        renderer.render();
        return;
      }

      const result = interactTerritory(state, id);
      if (result.action === 'confirm-attack') {
        inspectedCityId = null;
        renderer.closeCityModal();
        pendingDeployment = result;
        renderer.openDeployment(result);
        window.lib?.haptics?.play('tick');
      } else {
        showToastMessage(result.message, true);
        window.lib?.haptics?.play('error');
      }
      renderer.render();
      return;
    }

    inspectedCityId = id;
    renderer.openCityModal(id);

    if (tappedCity.owner === PLAYER_FACTION) {
      const selection = selectSourceTerritory(state, id);
      if (selection.action === 'selected') {
        window.lib?.haptics?.play('tick');
      } else {
        window.lib?.haptics?.play('error');
      }
    } else {
      window.lib?.haptics?.play('tick');
    }
    renderer.render();
  }

  function runUpgradeAction() {
    if (currentMode !== 'play') return;
    const targetId = inspectedCityId || state.selectedSource;
    const result = upgradeCity(state, targetId);
    if (result.action === 'upgraded') {
      window.lib?.haptics?.play('success');
      saveGameProgress(state, true);
    } else {
      state.lastAction = { type: result.action, message: result.message };
      showToastMessage(result.message, true);
      window.lib?.haptics?.play('error');
    }
    renderer.render();
  }

  function runWorkerAction(type) {
    if (currentMode !== 'play') return;
    if (interiorCityId) {
      state.selectedSource = interiorCityId;
    }
    const result = assignWorker(state, type);
    if (result.action === 'assigned') {
      state.lastAction = { type: 'assigned', territoryId: interiorCityId || state.selectedSource, message: result.message };
      window.lib?.haptics?.play('tap');
    } else {
      state.lastAction = { type: result.action, territoryId: interiorCityId || state.selectedSource, message: result.message };
      showToastMessage(result.message, true);
      window.lib?.haptics?.play('error');
    }
    renderer.render();
  }

  const handleWoodClick = () => runWorkerAction('wood');
  const handleHuntClick = () => runWorkerAction('food');
  const handleFarmClick = () => runWorkerAction('farm');

  function handleEnterCity(e) {
    e?.stopPropagation?.();
    if (currentMode !== 'play') return;
    const targetId = inspectedCityId || state.selectedSource;
    const city = state.territories.find((entry) => entry.id === targetId);
    if (!city || city.owner !== PLAYER_FACTION) return;
    inspectedCityId = null;
    interiorCityId = city.id;
    state.selectedSource = city.id;
    renderer.openCityInterior(city.id);
    window.lib?.haptics?.play('tick');
    renderer.render();
  }

  function handleCityBack() {
    interiorCityId = null;
    renderer.closeCityInterior();
    window.lib?.haptics?.play('tick');
    renderer.render();
  }

  function handleCityGuard(amount) {
    if (currentMode !== 'play') return;
    const targetId = interiorCityId || state.selectedSource;
    if (!targetId) return;
    const result = assignCityGuard(state, targetId, amount);
    if (result.action === 'guard-posted' || result.action === 'guard-recalled') {
      state.lastAction = { type: result.action, territoryId: targetId, message: result.message };
      window.lib?.haptics?.play('success');
      saveGameProgress(state, true);
    } else {
      showToastMessage(result.message, true);
      window.lib?.haptics?.play('error');
    }
    renderer.render();
  }

  function handleBuildingUpgrade(type) {
    if (currentMode !== 'play') return;
    const targetId = interiorCityId || state.selectedSource;
    if (!targetId) return;
    const result = upgradeCityBuilding(state, targetId, type);
    if (result.action === 'building-upgraded') {
      state.lastAction = { type: 'building-upgraded', territoryId: targetId, message: result.message };
      window.lib?.haptics?.play('success');
      saveGameProgress(state, true);
    } else {
      state.lastAction = { type: result.action, territoryId: targetId, message: result.message };
      showToastMessage(result.message, true);
      window.lib?.haptics?.play('error');
    }
    renderer.render();
  }

  buttons.enterCity?.addEventListener('click', handleEnterCity);
  buttons.modalEnterCity?.addEventListener('click', handleEnterCity);
  buttons.cityBack?.addEventListener('click', handleCityBack);
  buttons.guardOut?.addEventListener('click', () => handleCityGuard(1));
  buttons.guardIn?.addEventListener('click', () => handleCityGuard(-1));
  if (buttons.buildingUpgrade) {
    for (const [type, button] of Object.entries(buttons.buildingUpgrade)) {
      button?.addEventListener('click', () => handleBuildingUpgrade(type));
    }
  }
  buttons.upgrade?.addEventListener('click', runUpgradeAction);
  // buttons.wood?.addEventListener('click', handleWoodClick);
  // buttons.food?.addEventListener('click', handleHuntClick);
  // buttons.farm?.addEventListener('click', handleFarmClick);

  function pickCityWithTouchAssist(clientX, clientY) {
    const directHit = renderer.pickCity(clientX, clientY);
    if (directHit || !isTouchDevice()) return directHit;
    const offsets = [
      [0, -16], [0, 16], [-16, 0], [16, 0],
      [-12, -12], [12, -12], [-12, 12], [12, 12]
    ];
    for (const [dx, dy] of offsets) {
      const hit = renderer.pickCity(clientX + dx, clientY + dy);
      if (hit) return hit;
    }
    return null;
  }

  function getPinchMetrics() {
    const pts = Array.from(activePointers.values());
    if (pts.length < 2) return null;
    return {
      dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
      midX: (pts[0].x + pts[1].x) * 0.5,
      midY: (pts[0].y + pts[1].y) * 0.5
    };
  }

  function handlePointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture?.(event.pointerId);

    if (activePointers.size === 2) {
      const metrics = getPinchMetrics();
      lastPinchDist = metrics?.dist ?? null;
      lastPinchMid = metrics ? { x: metrics.midX, y: metrics.midY } : null;
      isPanning = true;
      pointerMoved = true;
      pendingCityId = null;
      draggingId = null;
      return;
    }

    if (activePointers.size > 2) return;

    activePointerId = event.pointerId;
    pointerStart = { x: event.clientX, y: event.clientY };
    pointerLast = { x: event.clientX, y: event.clientY };
    pointerLastTime = event.timeStamp || performance.now();
    panVelocityX = 0;
    panVelocityY = 0;
    pointerMoved = false;
    pendingCityId = pickCityWithTouchAssist(event.clientX, event.clientY);
    isPanning = !pendingCityId;
    draggingId = currentMode === 'edit' ? pendingCityId : null;
  }

  function handlePointerMove(event) {
    if (activePointers.has(event.pointerId)) {
      activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }

    if (activePointers.size === 2) {
      const metrics = getPinchMetrics();
      if (metrics && lastPinchDist && lastPinchDist > 10 && metrics.dist > 10) {
        const ratio = lastPinchDist / metrics.dist;
        renderer.zoomBy?.(ratio);
        if (lastPinchMid) {
          renderer.panBy(metrics.midX - lastPinchMid.x, metrics.midY - lastPinchMid.y);
        }
        renderer.render();
      }
      lastPinchDist = metrics?.dist ?? null;
      lastPinchMid = metrics ? { x: metrics.midX, y: metrics.midY } : null;
      return;
    }

    if (event.pointerId !== activePointerId || !pointerStart || !pointerLast) return;
    const totalDistance = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
    const deltaX = event.clientX - pointerLast.x;
    const deltaY = event.clientY - pointerLast.y;
    const now = event.timeStamp || performance.now();
    const elapsedSeconds = Math.max(0.001, (now - pointerLastTime) / 1000);
    if (totalDistance > DRAG_THRESHOLD_PX) pointerMoved = true;

    if (currentMode === 'edit' && draggingId) {
      if (pointerMoved) {
        const mapPoint = renderer.screenToMap(event.clientX, event.clientY);
        if (mapPoint) {
          const position = clampMapPosition(mapPoint);
          const territory = state.territories.find((entry) => entry.id === draggingId);
          if (territory) {
            territory.x = position.x;
            territory.y = position.y;
            config.layout[draggingId] = { ...position };
            if (window.gameConfig?.layout) window.gameConfig.layout[draggingId] = { ...position };
            renderer.render();
          }
        }
      }
      pointerLast = { x: event.clientX, y: event.clientY };
      pointerLastTime = now;
      return;
    }

    if (totalDistance > DRAG_THRESHOLD_PX) isPanning = true;
    if (isPanning) {
      renderer.panBy(deltaX, deltaY);
      const instantX = deltaX / elapsedSeconds;
      const instantY = deltaY / elapsedSeconds;
      panVelocityX = panVelocityX * 0.38 + instantX * 0.62;
      panVelocityY = panVelocityY * 0.38 + instantY * 0.62;
      renderer.render();
    }
    pointerLast = { x: event.clientX, y: event.clientY };
    pointerLastTime = now;
  }

  function handlePointerUp(event) {
    activePointers.delete(event.pointerId);
    try { canvas.releasePointerCapture?.(event.pointerId); } catch (_) { /* already released */ }

    if (activePointers.size < 2) {
      lastPinchDist = null;
      lastPinchMid = null;
    }

    if (event.pointerId !== activePointerId) {
      if (activePointers.size === 0) {
        activePointerId = null;
        isPanning = false;
        pointerMoved = false;
      }
      return;
    }

    if (currentMode === 'play' && !isPanning && !pointerMoved) {
      if (pendingCityId) {
        runTerritoryAction(pendingCityId);
      } else {
        inspectedCityId = null;
        renderer.closeCityModal();
        if (attackModeActive) setAttackMode(false);
      }
    }
    if (currentMode === 'edit' && draggingId) {
      const territory = state.territories.find((entry) => entry.id === draggingId);
      if (territory && window.gameConfig?.layout) {
        window.gameConfig.layout[draggingId] = { x: territory.x, y: territory.y };
      }
    }
    if (isPanning && event.type !== 'pointercancel') renderer.flingPan(panVelocityX, panVelocityY);

    activePointerId = null;
    pendingCityId = null;
    pointerStart = null;
    pointerLast = null;
    pointerLastTime = 0;
    draggingId = null;
    isPanning = false;
    pointerMoved = false;
    panVelocityX = 0;
    panVelocityY = 0;
    renderer.render();
  }

  function handleWheel(event) {
    event.preventDefault();
    if (!event.deltaY) return;
    const factor = event.deltaY > 0 ? 1.12 : 0.89;
    renderer.zoomBy?.(factor);
    renderer.render();
  }

  const handleViewportChange = () => {
    renderer.resize();
    renderer.render();
  };

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('wheel', handleWheel, { passive: false });
  window.addEventListener('pointermove', handlePointerMove);
  window.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointercancel', handlePointerUp);
  window.addEventListener('resize', handleViewportChange);
  window.addEventListener('orientationchange', handleViewportChange);

  function handleKeyDown(event) {
    if (currentMode !== 'play') return;
    const targets = getAvailableTargets(state);
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      if (!targets.length) return;
      event.preventDefault();
      const currentIndex = targets.findIndex((territory) => territory.id === state.selectedTarget);
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      const nextIndex = currentIndex < 0
        ? (direction > 0 ? 0 : targets.length - 1)
        : (currentIndex + direction + targets.length) % targets.length;
      state.selectedTarget = targets[nextIndex].id;
      renderer.render();
    } else if (event.key === 'Enter' || event.code === 'Space') {
      if (state.selectedTarget) {
        event.preventDefault();
        runTerritoryAction(state.selectedTarget);
      }
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      renderer.zoomBy?.(0.85);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      renderer.zoomBy?.(1.18);
    } else if (event.key.toLowerCase() === 'a') {
      event.preventDefault();
      handleAttackModeToggle();
    } else if (event.key.toLowerCase() === 'u') {
      event.preventDefault();
      runUpgradeAction();
    } else if (event.key.toLowerCase() === 'w') {
      event.preventDefault();
      runWorkerAction('wood');
    } else if (event.key.toLowerCase() === 'h') {
      event.preventDefault();
      runWorkerAction('food');
    } else if (event.key.toLowerCase() === 'p') {
      event.preventDefault();
      runWorkerAction('farm');
    } else if (event.key === 'Home') {
      event.preventDefault();
      renderer.focusHome();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (pendingDeployment) {
        handleCancelDeployment();
        return;
      }
      if (capitalConfirmOpen) {
        handleCapitalConfirmCancel();
        return;
      }
      inspectedCityId = null;
      renderer.closeCityModal();
      setAttackMode(false);
      state.selectedSource = STARTING_CITY_IDS.player;
      state.sourceSelectionExplicit = false;
      state.selectedTarget = null;
      renderer.render();
    }
  }
  window.addEventListener('keydown', handleKeyDown);

  let rafId = 0;
  let lastTime = performance.now();
  let autoSaveAccumulator = 0;

  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, MAX_DT);
    lastTime = now;
    if (currentMode === 'play') {
      const previousAction = state.lastAction;
      const previousWinner = state.winner;
      advanceGame(state, dt);
      advanceScouts(state, dt);

      if (state.lastAction !== previousAction && state.lastAction?.type === 'capture') {
        window.lib?.haptics?.play('capture');
        saveGameProgress(state, true);
      }
      if (!previousWinner && state.winner === 'player') {
        window.lib?.haptics?.play('capture');
        saveGameProgress(state, true);
      }

      autoSaveAccumulator += dt;
      if (autoSaveAccumulator >= 12) {
        autoSaveAccumulator = 0;
        saveGameProgress(state, true);
      }
    }
    renderer.render(dt);
    rafId = requestAnimationFrame(loop);
  }
  rafId = requestAnimationFrame(loop);

  activeCleanup = () => {
    cancelAnimationFrame(rafId);
    soundBtn?.removeEventListener('click', handleSoundToggle);
    saveBtn?.removeEventListener('click', handleManualSave);
    resetBtn?.removeEventListener('click', handleResetGame);
    cancelTargetBtn?.removeEventListener('click', handleCancelTargetBanner);
    canvas.removeEventListener('pointerdown', handlePointerDown);
    canvas.removeEventListener('wheel', handleWheel);
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handlePointerUp);
    window.removeEventListener('resize', handleViewportChange);
    window.removeEventListener('orientationchange', handleViewportChange);
    window.removeEventListener('keydown', handleKeyDown);
    buttons.scoutCity?.removeEventListener('click', handleScoutCity);
    buttons.attackMode?.removeEventListener('click', handleAttackModeToggle);
    buttons.troopSlider?.removeEventListener('input', handleTroopSliderInput);
    buttons.troopMinus?.removeEventListener('click', handleTroopMinus);
    buttons.troopPlus?.removeEventListener('click', handleTroopPlus);
    buttons.troopRecommended?.removeEventListener('click', setRecommendedDeployment);
    buttons.deployCancel?.removeEventListener('click', handleCancelDeployment);
    buttons.deployClose?.removeEventListener('click', handleCancelDeployment);
    buttons.deployConfirm?.removeEventListener('click', handleConfirmDeployment);
    buttons.abandonCapital?.removeEventListener('click', handleAbandonCapitalRequest);
    buttons.capitalCancel?.removeEventListener('click', handleCapitalConfirmCancel);
    buttons.capitalConfirm?.removeEventListener('click', handleCapitalConfirmAbandon);
    buttons.enterCity?.removeEventListener('click', handleEnterCity);
    buttons.modalEnterCity?.removeEventListener('click', handleEnterCity);
    buttons.cityBack?.removeEventListener('click', handleCityBack);
    buttons.upgrade?.removeEventListener('click', runUpgradeAction);
    // buttons.wood?.removeEventListener('click', handleWoodClick);
    // buttons.food?.removeEventListener('click', handleHuntClick);
    // buttons.farm?.removeEventListener('click', handleFarmClick);
    renderer.destroy();
  };
}
window.run = run;
