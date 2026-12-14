/**
 * Vạn Thành Chiến Kỳ V3.1 — Million Lords Style Targeting & Cross-Device (PC/Mobile) Responsive.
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
      touch-action: none;
      -webkit-user-select: none;
      user-select: none;
      -webkit-tap-highlight-color: transparent;
    }

    /* Banner chỉ dẫn khi đang chọn mục tiêu tấn công kiểu Million Lords */
    #vtc-target-banner {
      position: fixed;
      top: 76px;
      left: 50%;
      transform: translateX(-50%) translateY(-16px);
      z-index: 1200;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 14px;
      border-radius: 999px;
      background: rgba(153, 27, 27, 0.94);
      border: 1.5px solid rgba(254, 202, 202, 0.7);
      color: #fff;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 13px;
      font-weight: 700;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s ease, transform 0.2s ease;
      max-width: calc(100vw - 24px);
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
      padding: 4px 10px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      flex-shrink: 0;
    }
    #vtc-target-banner button:hover {
      background: rgba(0, 0, 0, 0.55);
    }

    /* Tối ưu hiển thị trên Điện thoại (màn hình dọc & ngang nhỏ) */
    @media (max-width: 768px) {
      #vtc-target-banner {
        top: 108px;
        font-size: 12px;
        padding: 7px 12px;
      }
      /* Thu gọn các nút góc trên để không đè vào bảng tài nguyên */
      #btn-vtc-sound .vtc-btn-label,
      #btn-vtc-save .vtc-btn-label,
      #btn-vtc-reset .vtc-btn-label {
        display: none !important;
      }
      /* Tối ưu Popup Thành & Bảng điều quân trên màn hình điện thoại */
      [data-field="cityPopup"],
      [data-field="deployPanel"],
      [data-field="cityInterior"] {
        width: calc(100vw - 16px) !important;
        max-width: none !important;
        left: 8px !important;
        right: 8px !important;
        bottom: max(8px, env(safe-area-inset-bottom)) !important;
        transform: none !important;
        border-radius: 16px !important;
        max-height: 76vh !important;
        overflow-y: auto !important;
      }
    }

    /* Tối ưu hiển thị trên PC màn hình rộng */
    @media (min-width: 769px) {
      [data-field="cityPopup"] {
        max-width: 440px !important;
      }
      [data-field="deployPanel"] {
        max-width: 420px !important;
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

  injectResponsiveStyles();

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

  /* Tạo thanh banner chỉ dẫn xuất quân kiểu Million Lords */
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

  /* Nút Tấn công bên trong Popup Thành:
     1. Nếu đang xem Popup của thành ĐỊCH / TRUNG LẬP -> Đóng popup thành, mở ngay bảng kéo số quân đánh thành đó.
     2. Nếu đang xem Popup của thành TA -> Đóng popup thành ngay lập tức để lộ bản đồ cho người chơi chạm chọn thành mục tiêu (kiểu Million Lords)! */
  function handleAttackModeToggle() {
    if (currentMode !== 'play') return;
    const inspected = inspectedCityId ? state.territories.find((entry) => entry.id === inspectedCityId) : null;

    if (inspected && inspected.owner !== PLAYER_FACTION) {
      const result = interactTerritory(state, inspected.id);
      if (result.action === 'confirm-attack') {
        inspectedCityId = null;
        renderer.closeCityPopup?.();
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
    renderer.closeCityPopup?.(); // ĐÓNG POPUP ĐỂ NGƯỜI CHƠI CHỌN THÀNH TRÊN BẢN ĐỒ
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

  /* Chạm vào thành trên bản đồ:
     - Nếu đang trong chế độ chọn mục tiêu (attackModeActive = true):
       + Chạm thành địch kề bên -> Mở ngay bảng kéo quân tấn công!
       + Chạm thành ta khác -> Gửi viện binh 1 chạm (kiểu Million Lords)!
     - Nếu bình thường:
       + Chạm bất kỳ thành nào -> Mở Popup thông tin & nút lệnh của thành đó. */
  function runTerritoryAction(id) {
    const tappedCity = state.territories.find((territory) => territory.id === id);
    if (!tappedCity) return;

    if (attackModeActive) {
      if (tappedCity.owner === PLAYER_FACTION) {
        if (tappedCity.id === state.selectedSource) {
          setAttackMode(false);
          inspectedCityId = id;
          renderer.openCityPopup?.(id);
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
        renderer.closeCityPopup?.();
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
    renderer.openCityPopup?.(id);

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
    const result = assignWorker(state, type);
    if (result.action === 'assigned') {
      window.lib?.haptics?.play('tap');
    } else {
      state.lastAction = { type: result.action, message: result.message };
      showToastMessage(result.message, true);
      window.lib?.haptics?.play('error');
    }
    renderer.render();
  }

  const handleWoodClick = () => runWorkerAction('wood');
  const handleHuntClick = () => runWorkerAction('food');
  const handleFarmClick = () => runWorkerAction('farm');

  function handleEnterCity() {
    if (currentMode !== 'play') return;
    const targetId = inspectedCityId || state.selectedSource;
    const city = state.territories.find((entry) => entry.id === targetId);
    if (!city || city.owner !== PLAYER_FACTION) return;
    interiorCityId = city.id;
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
    if (currentMode !== 'play' || !interiorCityId) return;
    const result = assignCityGuard(state, interiorCityId, amount);
    if (result.action === 'guard-posted' || result.action === 'guard-recalled') {
      window.lib?.haptics?.play('success');
      saveGameProgress(state, true);
    } else {
      showToastMessage(result.message, true);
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
      showToastMessage(result.message, true);
      window.lib?.haptics?.play('error');
    }
    renderer.render();
  }

  buttons.enterCity?.addEventListener('click', handleEnterCity);
  buttons.cityBack?.addEventListener('click', handleCityBack);
  buttons.guardOut?.addEventListener('click', () => handleCityGuard(1));
  buttons.guardIn?.addEventListener('click', () => handleCityGuard(-1));
  if (buttons.buildingUpgrade) {
    for (const [type, button] of Object.entries(buttons.buildingUpgrade)) {
      button?.addEventListener('click', () => handleBuildingUpgrade(type));
    }
  }
  buttons.upgrade?.addEventListener('click', runUpgradeAction);
  buttons.wood?.addEventListener('click', handleWoodClick);
  buttons.food?.addEventListener('click', handleHuntClick);
  buttons.farm?.addEventListener('click', handleFarmClick);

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
        inspectedCityId = null;
        renderer.closeCityPopup?.();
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
      renderer.closeCityPopup?.();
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
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handlePointerUp);
    window.removeEventListener('resize', handleViewportChange);
    window.removeEventListener('orientationchange', handleViewportChange);
    window.removeEventListener('keydown', handleKeyDown);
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
    buttons.upgrade?.removeEventListener('click', runUpgradeAction);
    buttons.wood?.removeEventListener('click', handleWoodClick);
    buttons.food?.removeEventListener('click', handleHuntClick);
    buttons.farm?.removeEventListener('click', handleFarmClick);
    renderer.destroy();
  };
}

window.run = run;
