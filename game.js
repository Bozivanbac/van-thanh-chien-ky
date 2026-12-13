/**
 * Vạn Thành Chiến Kỳ V3.2 — City Popover & Single Capital Entrance.
 */

import * as ThreeBundle from 'https://unpkg.com/three@0.160.0/build/three.module.js';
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

if (!window.THREE && Object.keys(ThreeBundle).length) window.THREE = ThreeBundle;

let activeCleanup = null;
const SAVE_STORAGE_KEY = 'van_thanh_chien_ky_save_v2';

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

function isTouchDevice() {
  return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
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

function run(mode) {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }

  const currentMode = mode === 'edit' ? 'edit' : 'play';
  const root = document.getElementById('game-root') || document.body;
  const config = getRuntimeConfig(currentMode);
  const state = createInitialState(config);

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

  const DRAG_THRESHOLD_PX = isTouchDevice() ? 14 : 7;

  function updateAttackModeUI() {
    buttons.attackMode.classList.toggle('active', attackModeActive);
    buttons.attackMode.setAttribute('aria-pressed', String(attackModeActive));
  }

  /* Nút TẤN CÔNG / XUẤT QUÂN ngay trong Popup của thành đang chọn */
  function handleAttackModeAction() {
    if (currentMode !== 'play') return;
    const inspectedId = renderer.getInspectedCityId();
    const inspectedCity = state.territories.find((entry) => entry.id === inspectedId);
    if (!inspectedCity) return;

    // Nếu đang xem thành địch -> mở thẳng bảng điều quân tấn công thành đó
    if (inspectedCity.owner !== PLAYER_FACTION) {
      const result = interactTerritory(state, inspectedCity.id);
      if (result.action === 'confirm-attack') {
        pendingDeployment = result;
        renderer.closeCityPopover();
        renderer.openDeployment(result);
        window.lib?.haptics?.play('tick');
      } else {
        window.lib?.haptics?.play('error');
      }
      renderer.render();
      return;
    }

    // Nếu đang xem thành của ta -> bật chế độ chọn mục tiêu trên bản đồ
    attackModeActive = !attackModeActive;
    state.sourceSelectionExplicit = attackModeActive;
    state.lastAction = {
      type: attackModeActive ? 'attack-ready' : 'attack-cancelled',
      message: attackModeActive
        ? `Xuất quân từ ${inspectedCity.name}: Chạm thành địch để đánh hoặc thành đồng minh để chi viện!`
        : 'Đã tắt chế độ chọn mục tiêu.'
    };
    if (attackModeActive) renderer.closeCityPopover();
    window.lib?.haptics?.play('tick');
    updateAttackModeUI();
    renderer.render();
  }
  buttons.attackMode.addEventListener('click', handleAttackModeAction);
  updateAttackModeUI();

  /* Bật/tắt thanh đồn canh trong popup thành */
  function handleToggleGuardBar() {
    const bar = root.querySelector('[data-field="quickGuardBar"]');
    if (!bar) return;
    const isHidden = bar.style.display === 'none';
    bar.style.display = isHidden ? 'flex' : 'none';
    window.lib?.haptics?.play('tick');
  }
  buttons.toggleGuardBar.addEventListener('click', handleToggleGuardBar);

  function handleMapGuardAdjust(delta) {
    if (currentMode !== 'play') return;
    const targetCityId = renderer.getInspectedCityId() || state.selectedSource;
    if (!targetCityId) return;
    const result = assignCityGuard(state, targetCityId, delta);
    if (result.action === 'guard-posted' || result.action === 'guard-recalled') {
      window.lib?.haptics?.play('success');
      saveGameProgress(state, true);
    } else {
      state.lastAction = { type: result.action, message: result.message };
      window.lib?.haptics?.play('error');
    }
    renderer.render();
  }
  buttons.mapGuardOut.addEventListener('click', () => handleMapGuardAdjust(1));
  buttons.mapGuardIn.addEventListener('click', () => handleMapGuardAdjust(-1));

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
    const value = pendingDeployment.canCaptureWithMax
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
    attackModeActive = false;
    state.sourceSelectionExplicit = false;
    updateAttackModeUI();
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
    attackModeActive = false;
    state.sourceSelectionExplicit = false;
    updateAttackModeUI();
    renderer.closeDeployment();
    if (result.action === 'marching') {
      window.warAudio?.play('march');
      if (navigator.vibrate) navigator.vibrate(18);
    } else {
      window.lib?.haptics?.play('error');
    }
    if (result.action !== 'marching') state.lastAction = { type: result.action, message: result.message };
    renderer.render();
  }

  buttons.troopSlider.addEventListener('input', handleTroopSliderInput);
  buttons.troopMinus.addEventListener('click', handleTroopMinus);
  buttons.troopPlus.addEventListener('click', handleTroopPlus);
  buttons.troopRecommended.addEventListener('click', setRecommendedDeployment);
  buttons.deployCancel.addEventListener('click', handleCancelDeployment);
  buttons.deployClose.addEventListener('click', handleCancelDeployment);
  buttons.deployConfirm.addEventListener('click', handleConfirmDeployment);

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

  buttons.abandonCapital.addEventListener('click', handleAbandonCapitalRequest);
  buttons.capitalCancel.addEventListener('click', handleCapitalConfirmCancel);
  buttons.capitalConfirm.addEventListener('click', handleCapitalConfirmAbandon);

  /* Chạm vào thành trên bản đồ:
     - Nếu đang bật chế độ Xuất quân (attackModeActive) và chạm sang thành khác:
       + Thành địch -> mở bảng điều quân đánh.
       + Thành ta khác -> gửi quân chi viện.
     - Bình thường: Chạm vào bất kỳ thành nào (thành ta hay địch) đều hiện Popup ngay tại thành đó
       hiển thị chỉ số DEF + Số lính + Level thành + các nút điều khiển của thành đó! */
  function runTerritoryAction(id) {
    const tappedCity = state.territories.find((territory) => territory.id === id);
    if (!tappedCity) return;

    if (attackModeActive && state.selectedSource && state.selectedSource !== id) {
      const result = interactTerritory(state, id);
      attackModeActive = false;
      state.sourceSelectionExplicit = false;
      updateAttackModeUI();
      if (result.action === 'confirm-attack') {
        pendingDeployment = result;
        renderer.openDeployment(result);
        window.lib?.haptics?.play('tick');
      } else if (result.action === 'marching') {
        window.warAudio?.play('march');
      } else {
        window.lib?.haptics?.play('error');
      }
      renderer.render();
      return;
    }

    if (tappedCity.owner === PLAYER_FACTION) {
      selectSourceTerritory(state, id);
    }
    renderer.openCityPopover(id);
    window.lib?.haptics?.play('tick');
    renderer.render();
  }

  function runUpgradeAction() {
    if (currentMode !== 'play') return;
    const targetCityId = renderer.getInspectedCityId() || state.selectedSource;
    const result = upgradeCity(state, targetCityId);
    if (result.action === 'upgraded') {
      window.lib?.haptics?.play('success');
      saveGameProgress(state, true);
    } else {
      state.lastAction = { type: result.action, message: result.message };
      window.lib?.haptics?.play('error');
    }
    renderer.render();
  }

  function runWorkerAction(type) {
    if (currentMode !== 'play') return;
    const result = assignWorker(state, type);
    if (result.action === 'assigned') window.lib?.haptics?.play('tap');
    else {
      state.lastAction = { type: result.action, message: result.message };
      window.lib?.haptics?.play('error');
    }
    renderer.render();
  }

  const handleWoodClick = () => runWorkerAction('wood');
  const handleHuntClick = () => runWorkerAction('food');
  const handleFarmClick = () => runWorkerAction('farm');

  /* Nút to duy nhất ở góc dưới phải: Luôn đưa vào Thành Chính */
  function handleEnterCapital() {
    if (currentMode !== 'play') return;
    const capital = state.territories.find((entry) => entry.id === STARTING_CITY_IDS.player);
    if (!capital || capital.owner !== PLAYER_FACTION) {
      showToastMessage('Thành chính hiện không thuộc quyền kiểm soát của bạn!', true);
      window.lib?.haptics?.play('error');
      return;
    }
    interiorCityId = capital.id;
    renderer.openCityInterior(capital.id);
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
    if (currentMode !== 'play' || !interiorCityId) return;
    const result = assignCityGuard(state, interiorCityId, amount);
    if (result.action === 'guard-posted' || result.action === 'guard-recalled') {
      window.lib?.haptics?.play('success');
      saveGameProgress(state, true);
    } else {
      window.lib?.haptics?.play('error');
    }
    renderer.render();
  }

  function handleBuildingUpgrade(type) {
    if (currentMode !== 'play' || !interiorCityId) return;
    const result = upgradeCityBuilding(state, interiorCityId, type);
    if (result.action === 'building-upgraded') {
      window.lib?.haptics?.play('success');
      saveGameProgress(state, true);
    } else {
      state.lastAction = { type: result.action, territoryId: interiorCityId, message: result.message };
      window.lib?.haptics?.play('error');
    }
    renderer.render();
  }

  buttons.enterCapital.addEventListener('click', handleEnterCapital);
  buttons.cityBack.addEventListener('click', handleCityBack);
  buttons.guardOut.addEventListener('click', () => handleCityGuard(1));
  buttons.guardIn.addEventListener('click', () => handleCityGuard(-1));
  for (const [type, button] of Object.entries(buttons.buildingUpgrade)) {
    button.addEventListener('click', () => handleBuildingUpgrade(type));
  }
  buttons.upgrade.addEventListener('click', runUpgradeAction);
  buttons.wood.addEventListener('click', handleWoodClick);
  buttons.food.addEventListener('click', handleHuntClick);
  buttons.farm.addEventListener('click', handleFarmClick);

  function pickCityWithTouchAssist(clientX, clientY) {
    const directHit = renderer.pickCity(clientX, clientY);
    if (directHit || !isTouchDevice()) return directHit;
    const offsets = [
      [0, -14], [0, 14], [-14, 0], [14, 0],
      [-10, -10], [10, -10], [-10, 10], [10, 10]
    ];
    for (const [dx, dy] of offsets) {
      const hit = renderer.pickCity(clientX + dx, clientY + dy);
      if (hit) return hit;
    }
    return null;
  }

  function handlePointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    if (activePointerId !== null) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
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
    canvas.setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event) {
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
    if (event.pointerId !== activePointerId) return;
    if (currentMode === 'play' && !isPanning && !pointerMoved) {
      if (pendingCityId) {
        runTerritoryAction(pendingCityId);
      } else {
        // Chạm ra vùng đất trống trên bản đồ -> đóng popup thành
        renderer.closeCityPopover();
      }
    }
    if (currentMode === 'edit' && draggingId) {
      const territory = state.territories.find((entry) => entry.id === draggingId);
      if (territory && window.gameConfig?.layout) {
        window.gameConfig.layout[draggingId] = { x: territory.x, y: territory.y };
      }
    }
    if (isPanning && event.type !== 'pointercancel') renderer.flingPan(panVelocityX, panVelocityY);
    try { canvas.releasePointerCapture?.(event.pointerId); } catch (_) { /* already released */ }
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

  const handleViewportChange = () => {
    renderer.resize();
    renderer.render();
  };

  canvas.addEventListener('pointerdown', handlePointerDown);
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
      attackModeActive = false;
      updateAttackModeUI();
      renderer.closeCityPopover();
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
    canvas.removeEventListener('pointerdown', handlePointerDown);
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handlePointerUp);
    window.removeEventListener('resize', handleViewportChange);
    window.removeEventListener('orientationchange', handleViewportChange);
    window.removeEventListener('keydown', handleKeyDown);
    buttons.enterCapital.removeEventListener('click', handleEnterCapital);
    buttons.attackMode.removeEventListener('click', handleAttackModeAction);
    buttons.toggleGuardBar.removeEventListener('click', handleToggleGuardBar);
    buttons.troopSlider.removeEventListener('input', handleTroopSliderInput);
    buttons.troopMinus.removeEventListener('click', handleTroopMinus);
    buttons.troopPlus.removeEventListener('click', handleTroopPlus);
    buttons.troopRecommended.removeEventListener('click', setRecommendedDeployment);
    buttons.deployCancel.removeEventListener('click', handleCancelDeployment);
    buttons.deployClose.removeEventListener('click', handleCancelDeployment);
    buttons.deployConfirm.removeEventListener('click', handleConfirmDeployment);
    buttons.abandonCapital.removeEventListener('click', handleAbandonCapitalRequest);
    buttons.capitalCancel.removeEventListener('click', handleCapitalConfirmCancel);
    buttons.capitalConfirm.removeEventListener('click', handleCapitalConfirmAbandon);
    buttons.upgrade.removeEventListener('click', runUpgradeAction);
    buttons.wood.removeEventListener('click', handleWoodClick);
    buttons.food.removeEventListener('click', handleHuntClick);
    buttons.farm.removeEventListener('click', handleFarmClick);
    renderer.destroy();
  };
}

window.run = run;
