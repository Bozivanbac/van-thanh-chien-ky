import {
  PLAYER_FACTION,
  BOT_FACTIONS,
  BOT_LABELS,
  SUPPLY_TROOP_LIMIT,
  MAX_FARM_LEVEL,
  MAX_CITY_LEVEL,
  WORKER_CREW_SIZE,
  ownerColor,
  ownerLabel,
  worldPosition,
  mapPosition,
  getCityTroopCap,
  getCityGoldCap,
  getFactionTotalGoldCap,
  getFactionTotalTroopCap,
  getCityTroopRegenRate,
  getCityGoldIncomeRate,
  getPlayerTroopCount,
  getFarmTierConfig,
  getFarmTimeReductionPercent,
  getFarmBonusPercent,
  getPastureBonusPercent,
  getDefenseBonus,
  getAttackMultiplier,
  isProtectedCapital,
  isMainCity,
  computeMarchDuration,
  getUpgradeCost,
  getUpgradeWoodCost,
  getFactionCount,
  getFactionVP,
  getBarracksSkinInfo,
  getCityBuildingInfo,
  getAttackAvailability,
  createFortressSharedMaterials,
  createUnitGeometryCache,
  createFallbackTerrainTexture,
  createEarthGlobe,
  createIslandLayer,
  createTerritoryRegions,
  updateTerritoryRegionOwner,
  disposeTerritoryRegions,
  getFortressTier,
  createFortress,
  createSoldier,
  createHorse,
  createTree,
  createDeer,
  createFarmField,
  makeRoundedLabel,
  paintLabel,
  paintMarchLabel,
  addStyle
} from './mapRendererHelpers.js';
import { assignWorker } from '../core/warLogic.js';

const MIN_VIEW_HEIGHT = 9;
const MAX_VIEW_HEIGHT = 96;
const DEFAULT_VIEW_HEIGHT = 34;
const CAMERA_OFFSET_Y = 48;
const CAMERA_OFFSET_Z = 34;
const MAX_PAN_RADIUS = 44;

function disposeObjectTree(obj) {
  if (!obj) return;
  obj.traverse((child) => {
    if (child.geometry) {
      try { child.geometry.dispose(); } catch (_) { /* ignore */ }
    }
    if (child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m.map) try { m.map.dispose(); } catch (_) { /* ignore */ }
        try { m.dispose(); } catch (_) { /* ignore */ }
      }
    }
  });
}

function buildHudMarkup() {
  return `
    <div class="vc-top">
      <div class="vc-headrow">
        <h1 class="vc-title">VẠN THÀNH CHIẾN KỲ</h1>
        <div class="vc-head-controls">
          <button type="button" class="vc-mini-ctrl" data-action="focus-home">🏰 <span class="vc-home-label">THÀNH CHÍNH</span></button>
          <button type="button" class="vc-mini-ctrl restart" data-action="open-scoreboard">🏆 BXH</button>
        </div>
      </div>

      <div class="vc-card vc-stats">
        <div class="vc-stat"><b data-el="stat-cities">1/81</b><span>THÀNH</span></div>
        <div class="vc-stat"><b data-el="stat-troops">0</b><span>QUÂN / TRẦN</span></div>
        <button type="button" class="vc-stat vc-score-button" data-action="open-scoreboard">
          <b data-el="stat-vp">20</b><span>VP · BXH</span>
        </button>
        <div class="vc-stat"><b data-el="stat-gold-cap">0</b><span>VÀNG / KHO</span></div>
      </div>

      <div class="vc-card vc-resources">
        <div class="vc-resource"><span>💰</span><b data-el="res-gold">0</b></div>
        <div class="vc-resource"><span>🪵</span><b data-el="res-wood">0</b></div>
        <div class="vc-resource"><span>🍖</span><b data-el="res-food">0</b></div>
        <div class="vc-resource"><span>👷</span><b data-el="res-supply">0/100</b></div>
      </div>

      <div class="vc-map-legend">
        <span class="vc-regen-pill" data-el="regen-pill">⚡ +2.0 lính/s</span>
        <div class="vc-legend-dots">
          <span style="color:#489cff">● Ta</span>
          <span style="color:#ff7675">● Địch</span>
          <span style="color:#fde68a">● MAIN</span>
        </div>
      </div>

      <div class="vc-battle-toast" data-el="battle-toast">
        <div class="vc-bt-icon" data-el="bt-icon">⚔️</div>
        <div>
          <div class="vc-bt-title" data-el="bt-title"></div>
          <div class="vc-bt-desc" data-el="bt-desc"></div>
        </div>
      </div>
    </div>

    <div class="vc-card vc-bottom" data-el="bottom-bar">
      <button type="button" class="vc-capital-action" data-action="open-capital-confirm" data-el="capital-btn">
        👑 BỎ BẢO HỘ THÀNH MAIN
      </button>
      <div class="vc-bottom-row">
        <div class="vc-bottom-info">
          <div class="vc-cityname" data-el="bottom-city-name">Thành Chính</div>
          <div class="vc-citystats" data-el="bottom-city-stats">Cấp 1 · 250 lính</div>
          <div class="vc-status" data-el="bottom-status">Chạm vào thành để xem thông tin hoặc xuất quân</div>
        </div>
        <div class="vc-bottom-btns">
          <button type="button" class="vc-enter-main-btn" data-action="enter-city" data-el="enter-city-btn">🏰 VÀO THÀNH</button>
        </div>
      </div>
      <div class="vc-editnote">Chế độ chỉnh sửa: kéo thả các thành trên bản đồ.</div>
    </div>

    <!-- Modal thông tin thành -->
    <div class="vc-city-modal" data-el="city-modal">
      <div class="vc-ml-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
          <div>
            <span class="vc-ml-badge" data-el="cm-badge">THÀNH</span>
            <h2 class="vc-ml-title" data-el="cm-title">Tên thành</h2>
          </div>
          <button type="button" class="vc-ml-close" data-action="close-city-modal">✕</button>
        </div>

        <div class="vc-ml-stats">
          <div class="vc-ml-stat-box"><span>QUÂN SỐ</span><b data-el="cm-units">0</b><small data-el="cm-regen">+0/s</small></div>
          <div class="vc-ml-stat-box"><span>PHÒNG THỦ</span><b data-el="cm-def">0</b><small data-el="cm-def-bonus">+0%</small></div>
          <div class="vc-ml-stat-box"><span>CẤP ĐỘ</span><b data-el="cm-level">1</b><small data-el="cm-vp">20 VP</small></div>
        </div>

        <div class="vc-ml-intel-banner" data-el="cm-intel-banner"></div>

        <div class="vc-ml-guard-box" data-el="cm-guard-box">
          <div>
            <b>Đồn canh: <span data-el="cm-guard-count">0</span> lính</b>
            <small>Tăng phòng thủ trực tiếp trước cổng thành</small>
          </div>
          <div class="vc-ml-guard-btns">
            <button type="button" data-action="guard-out">+1 Ra</button>
            <button type="button" data-action="guard-in">-1 Về</button>
          </div>
        </div>

        <div class="vc-ml-actions">
          <button type="button" class="vc-ml-btn attack" data-action="cm-attack" data-el="cm-attack-btn">
            <b data-el="cm-attack-title">⚔️ XUẤT QUÂN</b>
            <span data-el="cm-attack-sub">Chọn mục tiêu để đánh / chi viện</span>
          </button>
          <button type="button" class="vc-ml-btn scout" data-action="cm-scout" data-el="cm-scout-btn">
            <b>👁️ DO THÁM</b>
            <span data-el="cm-scout-sub">15 Vàng · 20 Lương</span>
          </button>
          <button type="button" class="vc-ml-btn upgrade" data-action="cm-upgrade" data-el="cm-upgrade-btn">
            <b>⬆️ NÂNG CẤP THÀNH</b>
            <span data-el="cm-upgrade-sub">Chi phí</span>
          </button>
          <button type="button" class="vc-ml-btn enter" data-action="enter-city" data-el="cm-enter-btn">
            <b>🏰 VÀO NỘI THÀNH</b>
            <span>Nâng cấp Trại lính, Ruộng lúa, Trang trại & điều phu</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Giao diện Nội thành -->
    <div class="vc-city-interior" data-el="interior-overlay">
      <div class="vc-interior-head">
        <button type="button" class="vc-city-back" data-action="close-interior">← Bản đồ</button>
        <div class="vc-interior-title">
          <b data-el="in-title">Nội thành</b>
          <span data-el="in-sub">Cấp 1 · Quân số 0</span>
        </div>
        <div class="vc-interior-resources">
          <span>💰 <b data-el="in-gold">0</b></span>
          <span>🪵 <b data-el="in-wood">0</b></span>
          <span>🍖 <b data-el="in-food">0</b></span>
        </div>
      </div>

      <div class="vc-estate-scene">
        <div class="vc-estate-banner">
          <span>KHU ĐẤT NỘI THÀNH</span>
          <span data-el="in-barracks-skin">Dân Binh Giáo Gỗ</span>
        </div>
        <div class="vc-estate-grid">
          <div class="vc-zone-card">
            <span class="vc-zone-badge">QUÂN ĐỘI</span>
            <div class="vc-zone-visual">🛡️⚔️</div>
            <div class="vc-zone-footer"><b data-el="in-zone-army">0 lính</b><small data-el="in-zone-regen">+0 lính/giây</small></div>
          </div>
          <div class="vc-zone-card">
            <span class="vc-zone-badge">KHO TÀNG</span>
            <div class="vc-zone-visual">🏛️💰</div>
            <div class="vc-zone-footer"><b data-el="in-zone-gold">0 vàng</b><small data-el="in-zone-income">+0 vàng/giây</small></div>
          </div>
        </div>
      </div>

      <div class="vc-city-buildings">
        <div class="vc-building-card">
          <div class="icon">⚔️</div>
          <b>Trại lính (Cấp <span data-el="in-barracks-lvl">1</span>)</b>
          <div class="vc-building-bonus" data-el="in-barracks-eff">Tăng quân lực & tuyển binh</div>
          <small data-el="in-barracks-cost"></small>
          <button type="button" class="vc-building-upgrade" data-action="upgrade-barracks" data-el="in-barracks-btn">Nâng cấp</button>
        </div>
        <div class="vc-building-card">
          <div class="icon">🌾</div>
          <b>Ruộng lúa (Cấp <span data-el="in-farm-lvl">0</span>)</b>
          <div class="vc-building-bonus" data-el="in-farm-eff">Tăng sản lượng nông dân</div>
          <small data-el="in-farm-cost"></small>
          <button type="button" class="vc-building-upgrade" data-action="upgrade-farm" data-el="in-farm-btn">Nâng cấp</button>
        </div>
        <div class="vc-building-card">
          <div class="icon">🐄</div>
          <b>Trang trại (Cấp <span data-el="in-pasture-lvl">0</span>)</b>
          <div class="vc-building-bonus" data-el="in-pasture-eff">Tạo thức ăn tự động</div>
          <small data-el="in-pasture-cost"></small>
          <button type="button" class="vc-building-upgrade" data-action="upgrade-pasture" data-el="in-pasture-btn">Nâng cấp</button>
        </div>
      </div>

      <div class="vc-guard-panel">
        <div class="vc-supply-head">
          <b>ĐỒN CANH NGOẠI VI</b>
          <span data-el="in-guard-count">0 lính đang canh</span>
        </div>
        <div class="vc-guard-actions">
          <button type="button" data-action="in-guard-out">➕ Điều 1 lính ra canh</button>
          <button type="button" data-action="in-guard-in">↩️ Thu 1 lính về thành</button>
        </div>
      </div>

      <div class="vc-supply-panel">
        <div class="vc-supply-head">
          <b>ĐIỀU PHU TÌM VẬT TƯ</b>
          <span data-el="in-supply-count">0/100 lính</span>
        </div>
        <div class="vc-supply-qty-top">
          <span>Số đội cử đi:</span>
          <div class="vc-supply-qty-controls">
            <button type="button" class="vc-qty-btn" data-action="supply-minus">−</button>
            <span class="vc-qty-val" data-el="in-supply-qty">1</span>
            <button type="button" class="vc-qty-btn" data-action="supply-plus">+</button>
          </div>
        </div>
        <input type="range" class="vc-supply-slider" data-el="in-supply-slider" min="1" max="10" value="1" />
        <div class="vc-actions">
          <button type="button" class="vc-action wood" data-action="dispatch-wood" data-el="in-wood-btn">
            <b>🪵 Đốn gỗ</b>
            <span>Tới rừng gần nhất</span>
          </button>
          <button type="button" class="vc-action food" data-action="dispatch-food" data-el="in-food-btn">
            <b>🏹 Đi săn</b>
            <span>Tìm lương thực</span>
          </button>
          <button type="button" class="vc-action farm" data-action="dispatch-farm" data-el="in-farm-worker-btn">
            <b>🌾 Làm ruộng</b>
            <span>Gieo trồng lúa</span>
          </button>
        </div>
      </div>

      <div class="vc-interior-status" data-el="in-status">Nâng cấp công trình để gia tăng sức mạnh và kinh tế cho thành.</div>
    </div>

    <!-- Modal điều quân -->
    <div class="vc-deployment" data-el="deploy-modal">
      <div class="vc-deploy-card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h2 class="vc-deploy-title" data-el="dp-title">⚔️ LỆNH XUẤT CHINH</h2>
          <button type="button" class="vc-deploy-close" data-action="close-deploy">✕</button>
        </div>

        <div class="vc-deploy-count-row">
          <button type="button" class="vc-deploy-adjust" data-action="dp-minus">−</button>
          <div>
            <b class="vc-deploy-count" data-el="dp-count">10</b>
            <span class="vc-deploy-count-label">Số quân xuất chinh</span>
          </div>
          <button type="button" class="vc-deploy-adjust" data-action="dp-plus">+</button>
        </div>

        <input type="range" class="vc-deploy-slider" data-el="dp-slider" min="1" max="100" value="10" />
        <div class="vc-deploy-limits">
          <span>Tối thiểu: 1</span>
          <span data-el="dp-max-label">Tối đa: 100</span>
        </div>

        <div class="vc-deploy-strength can-capture" data-el="dp-strength-box">
          <span data-el="dp-strength-text">Đủ sức đánh chiếm</span>
          <button type="button" class="vc-deploy-recommended" data-action="dp-recommend">GỢI Ý</button>
        </div>

        <div class="vc-deploy-meta" data-el="dp-meta">Thời gian di chuyển dự kiến: ~4.0s</div>

        <div class="vc-deploy-actions">
          <button type="button" class="vc-deploy-action" data-action="close-deploy">HỦY</button>
          <button type="button" class="vc-deploy-action confirm" data-action="dp-confirm" data-el="dp-confirm-btn">XUẤT QUÂN</button>
        </div>
      </div>
    </div>

    <!-- Modal xác nhận bỏ bảo hộ -->
    <div class="vc-capital-confirm" data-el="capital-modal">
      <div class="vc-capital-card">
        <h2 class="vc-deploy-title">⚠️ Bỏ bảo hộ thành chính?</h2>
        <p style="font-size:12px;color:#cbd5e1;line-height:1.45;">Sau khi bỏ bảo hộ, các lãnh chúa địch có thể tấn công và chiếm đóng thành chính của bạn.</p>
        <div class="vc-capital-buttons">
          <button type="button" data-action="close-capital-confirm">GIỮ BẢO HỘ</button>
          <button type="button" class="danger" data-action="confirm-unprotect">BỎ BẢO HỘ</button>
        </div>
      </div>
    </div>

    <!-- Bảng xếp hạng -->
    <div class="vc-scoreboard" data-el="scoreboard-modal">
      <div class="vc-scorecard">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h2 class="vc-deploy-title">🏆 BẢNG XẾP HẠNG LÃNH CHÚA</h2>
          <button type="button" class="vc-scoreclose" data-action="close-scoreboard">✕</button>
        </div>
        <div data-el="scoreboard-list"></div>
      </div>
    </div>

    <!-- Màn hình chiến thắng -->
    <div class="vc-victory" data-el="victory-modal">
      <div class="vc-victorycard">
        <b>🎉 THỐNG NHẤT THIÊN HẠ!</b>
        <span>Bạn đã chinh phục toàn bộ 6 lãnh chúa đối địch.</span>
        <button type="button" class="vc-victory-restart" data-action="victory-restart">CHƠI VÁN MỚI</button>
      </div>
    </div>
  `;
}

export function createMapRenderer(arg1, arg2, arg3, arg4, arg5) {
  const THREE = window.THREE;
  let root;
  let state;
  let config;
  let initialMode = 'play';
  let externalControl = false;

  if (arg1 && typeof arg1 === 'object' && arg1.Scene) {
    // Signature: (THREE, root, state, config, handlers)
    root = arg2;
    state = arg3;
    config = arg4 || {};
    initialMode = arg5?.mode || 'play';
    externalControl = false;
  } else {
    // Signature from game.js: (root, state, config, mode)
    root = arg1;
    state = arg2;
    config = arg3 || {};
    initialMode = arg4 === 'edit' ? 'edit' : 'play';
    externalControl = true;
  }

  if (!THREE) {
    throw new Error('Three.js chưa được tải.');
  }

  const styleEl = addStyle(root);

  const canvasRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  canvasRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  canvasRenderer.setSize(root.clientWidth || window.innerWidth, root.clientHeight || window.innerHeight);
  canvasRenderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  canvasRenderer.toneMappingExposure = 1.08;

  const canvasEl = canvasRenderer.domElement;
  canvasEl.style.display = 'block';
  canvasEl.style.width = '100%';
  canvasEl.style.height = '100%';
  canvasEl.tabIndex = 0;
  root.innerHTML = '';
  root.appendChild(canvasEl);

  const hud = document.createElement('div');
  hud.className = 'vc-hud';
  hud.innerHTML = buildHudMarkup();
  root.appendChild(hud);

  const q = (name) => hud.querySelector(`[data-el="${name}"]`);
  const el = {
    statCities: q('stat-cities'),
    statTroops: q('stat-troops'),
    statVp: q('stat-vp'),
    statGoldCap: q('stat-gold-cap'),
    resGold: q('res-gold'),
    resWood: q('res-wood'),
    resFood: q('res-food'),
    resSupply: q('res-supply'),
    regenPill: q('regen-pill'),
    battleToast: q('battle-toast'),
    btIcon: q('bt-icon'),
    btTitle: q('bt-title'),
    btDesc: q('bt-desc'),
    bottomBar: q('bottom-bar'),
    capitalBtn: q('capital-btn'),
    bottomCityName: q('bottom-city-name'),
    bottomCityStats: q('bottom-city-stats'),
    bottomStatus: q('bottom-status'),
    enterCityBtn: q('enter-city-btn'),
    cityModal: q('city-modal'),
    cmBadge: q('cm-badge'),
    cmTitle: q('cm-title'),
    cmUnits: q('cm-units'),
    cmRegen: q('cm-regen'),
    cmDef: q('cm-def'),
    cmDefBonus: q('cm-def-bonus'),
    cmLevel: q('cm-level'),
    cmVp: q('cm-vp'),
    cmIntelBanner: q('cm-intel-banner'),
    cmGuardBox: q('cm-guard-box'),
    cmGuardCount: q('cm-guard-count'),
    cmAttackBtn: q('cm-attack-btn'),
    cmAttackTitle: q('cm-attack-title'),
    cmAttackSub: q('cm-attack-sub'),
    cmScoutBtn: q('cm-scout-btn'),
    cmScoutSub: q('cm-scout-sub'),
    cmUpgradeBtn: q('cm-upgrade-btn'),
    cmUpgradeSub: q('cm-upgrade-sub'),
    cmEnterBtn: q('cm-enter-btn'),
    interiorOverlay: q('interior-overlay'),
    inTitle: q('in-title'),
    inSub: q('in-sub'),
    inGold: q('in-gold'),
    inWood: q('in-wood'),
    inFood: q('in-food'),
    inBarracksSkin: q('in-barracks-skin'),
    inZoneArmy: q('in-zone-army'),
    inZoneRegen: q('in-zone-regen'),
    inZoneGold: q('in-zone-gold'),
    inZoneIncome: q('in-zone-income'),
    inBarracksLvl: q('in-barracks-lvl'),
    inBarracksEff: q('in-barracks-eff'),
    inBarracksCost: q('in-barracks-cost'),
    inBarracksBtn: q('in-barracks-btn'),
    inFarmLvl: q('in-farm-lvl'),
    inFarmEff: q('in-farm-eff'),
    inFarmCost: q('in-farm-cost'),
    inFarmBtn: q('in-farm-btn'),
    inPastureLvl: q('in-pasture-lvl'),
    inPastureEff: q('in-pasture-eff'),
    inPastureCost: q('in-pasture-cost'),
    inPastureBtn: q('in-pasture-btn'),
    inGuardCount: q('in-guard-count'),
    inSupplyCount: q('in-supply-count'),
    inSupplyQty: q('in-supply-qty'),
    inSupplySlider: q('in-supply-slider'),
    inWoodBtn: q('in-wood-btn'),
    inFoodBtn: q('in-food-btn'),
    inFarmWorkerBtn: q('in-farm-worker-btn'),
    inStatus: q('in-status'),
    deployModal: q('deploy-modal'),
    dpTitle: q('dp-title'),
    dpCount: q('dp-count'),
    dpSlider: q('dp-slider'),
    dpMaxLabel: q('dp-max-label'),
    dpStrengthBox: q('dp-strength-box'),
    dpStrengthText: q('dp-strength-text'),
    dpMeta: q('dp-meta'),
    dpConfirmBtn: q('dp-confirm-btn'),
    capitalModal: q('capital-modal'),
    scoreboardModal: q('scoreboard-modal'),
    scoreboardList: q('scoreboard-list'),
    victoryModal: q('victory-modal')
  };

  // ---------- Scene & Lights ----------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(config.backgroundColor || '#0d2238');

  const ambientLight = new THREE.AmbientLight('#dbeafe', 0.92);
  scene.add(ambientLight);

  const sunLight = new THREE.DirectionalLight('#fff8e1', 1.45);
  sunLight.position.set(28, 52, 34);
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight('#93c5fd', 0.48);
  rimLight.position.set(-34, 24, -28);
  scene.add(rimLight);

  // ---------- Camera ----------
  let viewHeight = DEFAULT_VIEW_HEIGHT;
  const cameraTarget = new THREE.Vector3(0, 0, 0);
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 400);

  function updateFrustum() {
    const w = Math.max(1, root.clientWidth || window.innerWidth);
    const h = Math.max(1, root.clientHeight || window.innerHeight);
    const aspect = w / h;
    canvasRenderer.setSize(w, h, false);
    camera.left = -viewHeight * aspect * 0.5;
    camera.right = viewHeight * aspect * 0.5;
    camera.top = viewHeight * 0.5;
    camera.bottom = -viewHeight * 0.5;
    camera.position.set(cameraTarget.x, CAMERA_OFFSET_Y, cameraTarget.z + CAMERA_OFFSET_Z);
    camera.lookAt(cameraTarget.x, 0, cameraTarget.z);
    camera.updateProjectionMatrix();
  }

  function clampCameraTarget() {
    const dist = Math.hypot(cameraTarget.x, cameraTarget.z);
    if (dist > MAX_PAN_RADIUS) {
      const s = MAX_PAN_RADIUS / dist;
      cameraTarget.x *= s;
      cameraTarget.z *= s;
    }
    camera.position.set(cameraTarget.x, CAMERA_OFFSET_Y, cameraTarget.z + CAMERA_OFFSET_Z);
    camera.lookAt(cameraTarget.x, 0, cameraTarget.z);
  }

  updateFrustum();

  // ---------- Terrain & Earth Globe ----------
  const oceanGeo = new THREE.PlaneGeometry(420, 420);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMaterial = new THREE.MeshStandardMaterial({
    color: '#133a5c',
    roughness: 0.48,
    metalness: 0.18
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMaterial);
  oceanMesh.position.y = -0.35;
  scene.add(oceanMesh);

  const terrainTexture = createFallbackTerrainTexture(THREE, state.territories);
  const grassMaterial = new THREE.MeshStandardMaterial({
    map: terrainTexture,
    roughness: 0.88,
    metalness: 0.04
  });

  const landMesh = createIslandLayer(THREE, scene, {
    radiusX: 43,
    radiusZ: 43,
    y: -0.16,
    phase: 0.6,
    material: grassMaterial
  });
  const landmassGeo = landMesh.geometry;

  const globeGroup = createEarthGlobe(THREE, terrainTexture);
  globeGroup.position.set(0, -16, 0);
  scene.add(globeGroup);

  // Tải ảnh nền vệ tinh island_terrain thay cho nền xanh dự phòng
  let loadedTerrainTexture = null;
  const islandAsset = window.lib?.getAsset?.('island_terrain');
  if (islandAsset?.url) {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      islandAsset.url,
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        loadedTerrainTexture = tex;
        grassMaterial.map = tex;
        grassMaterial.needsUpdate = true;
        if (globeGroup.userData?.landMat) {
          globeGroup.userData.landMat.map = tex;
          globeGroup.userData.landMat.needsUpdate = true;
        }
        renderOnce(0);
      },
      undefined,
      (err) => {
        console.warn('Không tải được ảnh nền island_terrain, giữ nền dự phòng:', err);
      }
    );
  }
  const positionsMap = new Map(state.territories.map((c) => [c.id, worldPosition(c)]));
  const regions = createTerritoryRegions(THREE, scene, state.territories, positionsMap, config);

  // ---------- Shared Materials & Geometries ----------
  const sharedMats = createFortressSharedMaterials(THREE);
  const unitGeo = createUnitGeometryCache(THREE);
  const sharedSkinMats = {
    1: {
      shieldMat: new THREE.MeshStandardMaterial({ color: '#8c6239', roughness: 0.85 }),
      weaponMat: new THREE.MeshStandardMaterial({ color: '#b2bec3', metalness: 0.65, roughness: 0.32 })
    },
    2: {
      armorMat: new THREE.MeshStandardMaterial({ color: '#7f8c8d', metalness: 0.52, roughness: 0.4 }),
      shieldMat: new THREE.MeshStandardMaterial({ color: '#576574', metalness: 0.48, roughness: 0.42 }),
      crestMat: new THREE.MeshStandardMaterial({ color: '#feca57', metalness: 0.55, roughness: 0.35 }),
      weaponMat: new THREE.MeshStandardMaterial({ color: '#dfe6e9', metalness: 0.78, roughness: 0.24 })
    },
    3: {
      armorMat: new THREE.MeshStandardMaterial({ color: '#95a5a6', metalness: 0.65, roughness: 0.32 }),
      shieldMat: new THREE.MeshStandardMaterial({ color: '#2c3e50', metalness: 0.58, roughness: 0.36 }),
      capeMat: new THREE.MeshStandardMaterial({ color: '#2980b9', roughness: 0.72, side: THREE.DoubleSide }),
      crestMat: new THREE.MeshStandardMaterial({ color: '#74b9ff', metalness: 0.5, roughness: 0.3 }),
      weaponMat: new THREE.MeshStandardMaterial({ color: '#ecf0f1', metalness: 0.85, roughness: 0.2 })
    },
    4: {
      armorMat: new THREE.MeshStandardMaterial({ color: '#f1c40f', metalness: 0.78, roughness: 0.24 }),
      shieldMat: new THREE.MeshStandardMaterial({ color: '#c0392b', metalness: 0.55, roughness: 0.35 }),
      capeMat: new THREE.MeshStandardMaterial({ color: '#8e1b1b', roughness: 0.7, side: THREE.DoubleSide }),
      crestMat: new THREE.MeshStandardMaterial({ color: '#ffeaa7', metalness: 0.7, roughness: 0.25 }),
      weaponMat: new THREE.MeshStandardMaterial({ color: '#fff3b0', metalness: 0.88, roughness: 0.18 })
    }
  };
  const flagMats = new Map();
  function getFlagMat(factionId) {
    if (!flagMats.has(factionId)) {
      flagMats.set(
        factionId,
        new THREE.MeshBasicMaterial({ color: ownerColor(factionId, config), side: THREE.DoubleSide })
      );
    }
    return flagMats.get(factionId);
  }

  const unitMatsCache = new Map();
  function getUnitMats(factionId) {
    if (!unitMatsCache.has(factionId)) {
      unitMatsCache.set(factionId, {
        soldierBody: new THREE.MeshStandardMaterial({ color: ownerColor(factionId, config), roughness: 0.65 }),
        skin: new THREE.MeshStandardMaterial({ color: '#f1c27d', roughness: 0.72 }),
        helmet: new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.45, roughness: 0.4 }),
        boots: new THREE.MeshStandardMaterial({ color: '#3e2723', roughness: 0.9 }),
        wood: new THREE.MeshStandardMaterial({ color: '#6d4c41', roughness: 0.85 }),
        metal: new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.75, roughness: 0.25 }),
        horse: new THREE.MeshStandardMaterial({ color: '#795548', roughness: 0.8 }),
        horseArmor: new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.55, roughness: 0.35 }),
        horseDark: new THREE.MeshStandardMaterial({ color: '#4e342e', roughness: 0.85 })
      });
    }
    return unitMatsCache.get(factionId);
  }

  const siteMaterials = {
    trunk: new THREE.MeshStandardMaterial({ color: '#5d4037', roughness: 0.9 }),
    leaves: new THREE.MeshStandardMaterial({ color: '#2e7d32', roughness: 0.82 }),
    leavesLight: new THREE.MeshStandardMaterial({ color: '#43a047', roughness: 0.8 }),
    animal: new THREE.MeshStandardMaterial({ color: '#a1887f', roughness: 0.85 }),
    animalLight: new THREE.MeshStandardMaterial({ color: '#bcaaa4', roughness: 0.85 }),
    animalDark: new THREE.MeshStandardMaterial({ color: '#4e342e', roughness: 0.9 })
  };

  // ---------- Resource Sites ----------
  const siteMeshes = [];
  for (const site of state.resourceSites || []) {
    const wp = worldPosition(site);
    let mesh;
    if (site.type === 'wood') mesh = createTree(THREE, siteMaterials);
    else if (site.type === 'farm') mesh = createFarmField(THREE, siteMaterials);
    else mesh = createDeer(THREE, siteMaterials);
    mesh.position.set(wp.x, -0.14, wp.z);
    mesh.scale.setScalar(0.82);
    scene.add(mesh);
    siteMeshes.push(mesh);
  }

  // ---------- City Nodes ----------
  const cityNodes = new Map();
  for (const city of state.territories) {
    const wp = positionsMap.get(city.id);
    const fortress = createFortress(THREE, city.owner, config, city.level, sharedMats, getFlagMat(city.owner));
    fortress.position.set(wp.x, -0.15, wp.z);
    fortress.scale.setScalar(0.9);
    scene.add(fortress);

    const label = makeRoundedLabel(THREE, 210, 74);
    label.sprite.scale.set(2.95, 1.04, 1);
    label.sprite.position.set(wp.x, 1.85, wp.z);
    scene.add(label.sprite);

    cityNodes.set(city.id, {
      id: city.id,
      group: fortress,
      label,
      owner: city.owner,
      level: city.level,
      visualTier: getFortressTier(city.level),
      lastLabelKey: ''
    });
  }

  // ---------- Marches & Workers ----------
  const marchNodes = new Map();
  const workerNodes = new Map();

  let mode = initialMode;
  let selectedCityId = state.selectedSource || state.territories.find((c) => c.owner === PLAYER_FACTION)?.id || state.territories[0]?.id || null;
  let interiorCityId = null;
  let pendingDeploy = null;
  let panVelX = 0;
  let panVelZ = 0;
  let disposed = false;
  let animFrameId = 0;
  const localScoutExpiry = new Map();

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();

  function getCityById(id) {
    return state.territories.find((c) => c.id === id) || null;
  }

  function isCityIntelVisible(city) {
    if (!city) return false;
    if (city.owner === PLAYER_FACTION || city.owner === 'neutral') return true;
    if (state.scoutedCities && typeof state.elapsed === 'number' && (state.scoutedCities[city.id] || 0) > state.elapsed) {
      return true;
    }
    return (localScoutExpiry.get(city.id) || 0) > Date.now();
  }

  function getScoutRemainingSeconds(city) {
    if (state.scoutedCities && typeof state.elapsed === 'number') {
      const rem = Math.ceil((state.scoutedCities[city?.id] || 0) - state.elapsed);
      if (rem > 0) return rem;
    }
    return Math.max(0, Math.ceil(((localScoutExpiry.get(city?.id) || 0) - Date.now()) / 1000));
  }

  function syncResourcesFromState() {
    if (!state.resources) {
      state.resources = { gold: state.gold || 0, wood: state.wood || 0, food: state.food || 0 };
    }
  }

  function setRayFromClient(clientX, clientY) {
    const rect = canvasEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    return Boolean(raycaster.ray.intersectPlane(groundPlane, hitPoint));
  }

  function findCityNearPoint(wx, wz, maxRadius = 2.0) {
    let best = null;
    let bestDist = maxRadius;
    for (const city of state.territories) {
      const wp = positionsMap.get(city.id) || worldPosition(city);
      const d = Math.hypot(wp.x - wx, wp.z - wz);
      if (d < bestDist) {
        bestDist = d;
        best = city;
      }
    }
    return best;
  }

  function focusCity(cityId) {
    const wp = positionsMap.get(cityId);
    if (!wp) return;
    cameraTarget.x = wp.x;
    cameraTarget.z = wp.z;
    clampCameraTarget();
  }

  function updateGlobeTransition() {
    const globeStart = Math.max(46, MAX_VIEW_HEIGHT * 0.62);
    const globeFull = Math.max(globeStart + 18, MAX_VIEW_HEIGHT * 0.92);
    const blend = Math.max(0, Math.min(1, (viewHeight - globeStart) / (globeFull - globeStart)));
    const showGlobe = blend > 0.02;

    globeGroup.visible = showGlobe;
    if (globeGroup.userData) {
      const { sphereMat, landMat, atmoMat, rimMat } = globeGroup.userData;
      if (sphereMat) sphereMat.opacity = blend;
      if (landMat) landMat.opacity = blend * 0.96;
      if (atmoMat) atmoMat.opacity = blend * 0.28;
      if (rimMat) rimMat.opacity = blend * 0.14;
      if (showGlobe && globeGroup.userData.landSphere) {
        globeGroup.userData.landSphere.rotation.y += 0.0016;
      }
    }

    // Ẩn toàn bộ thành trì, đường viền lãnh thổ, bãi tài nguyên và đảo phẳng khi chuyển sang góc nhìn Trái Đất
    const showFlatMap = blend < 0.28;
    landMesh.visible = showFlatMap;
    for (const s of siteMeshes) s.visible = showFlatMap;
    for (const entry of regions.values()) {
      if (entry.fill) entry.fill.visible = showFlatMap;
      if (entry.border) entry.border.visible = showFlatMap;
    }
    for (const node of cityNodes.values()) {
      if (node.group) node.group.visible = showFlatMap;
      if (node.label?.sprite) node.label.sprite.visible = showFlatMap;
    }
    for (const node of marchNodes.values()) {
      if (node.group) node.group.visible = showFlatMap;
      if (node.label?.sprite) node.label.sprite.visible = showFlatMap;
    }
    for (const node of workerNodes.values()) {
      if (node.group) node.group.visible = showFlatMap;
    }
  }

  function syncCityVisuals() {
    for (const city of state.territories) {
      const node = cityNodes.get(city.id);
      if (!node) continue;
      const wp = worldPosition(city);
      positionsMap.set(city.id, wp);
      node.group.position.set(wp.x, -0.15, wp.z);
      node.label.sprite.position.set(wp.x, 1.85, wp.z);

      if (node.owner !== city.owner) {
        node.owner = city.owner;
        const flagMesh = node.group.userData?.flagMesh;
        if (flagMesh) flagMesh.material = getFlagMat(city.owner);
        updateTerritoryRegionOwner(regions, city.id, city.owner, ownerColor(city.owner, config));
      }

      // Cập nhật lại hình dáng thành trì khi cấp độ bước sang bậc skin mới (cấp 1 -> 80+)
      const targetTier = getFortressTier(city.level);
      if (node.visualTier !== targetTier) {
        scene.remove(node.group);
        disposeObjectTree(node.group);
        const rebuilt = createFortress(THREE, city.owner, config, city.level, sharedMats, getFlagMat(city.owner));
        rebuilt.position.set(wp.x, -0.15, wp.z);
        rebuilt.scale.setScalar(0.9);
        scene.add(rebuilt);
        node.group = rebuilt;
        node.visualTier = targetTier;
        node.level = city.level;
      }

      const flag = node.group.userData?.flagMesh;
      if (flag) {
        flag.rotation.y = Math.sin((state.elapsed || 0) * 3.2 + (flag.userData.wavePhase || 0)) * 0.16;
      }
      const techRings = node.group.userData?.techRings;
      if (techRings && techRings.length) {
        const t = state.elapsed || 0;
        for (let i = 0; i < techRings.length; i += 1) {
          techRings[i].rotation.y = t * (i % 2 === 0 ? 1.1 : -1.4);
        }
      }

      const visible = isCityIntelVisible(city);
      const isMain = isMainCity(state, city);
      const marker = isMain ? 'capital' : null;
      const unitStr = visible ? `${Math.floor(city.units)}` : '?';
      const subtitle = `Cấp ${city.level} · ${unitStr} lính`;
      const key = `${city.name}|${subtitle}|${city.owner}|${marker}`;
      if (node.lastLabelKey !== key) {
        node.lastLabelKey = key;
        paintLabel(
          node.label,
          city.name,
          subtitle,
          ownerColor(city.owner, config),
          marker,
          city.owner === PLAYER_FACTION
        );
      }
    }
  }

  function syncMarchVisuals() {
    const activeIds = new Set();
    const nowTime = (state.elapsed || performance.now() / 1000) * 1.0;
    const squadOffsets = [
      [0, 0.55],
      [-0.78, 0.08],
      [0.78, 0.08],
      [-0.46, -0.68],
      [0.46, -0.68]
    ];

    for (const march of state.marches || []) {
      activeIds.add(march.id);
      const src = positionsMap.get(march.sourceId);
      const dst = positionsMap.get(march.targetId);
      if (!src || !dst) continue;
      let node = marchNodes.get(march.id);
      if (!node) {
        const mats = getUnitMats(march.factionId);
        const srcCity = getCityById(march.sourceId);
        const bLevel = srcCity?.barracksLevel || 1;
        const isMounted = march.unitClass === 'cavalry' || march.unitClass === 'knights' || bLevel >= 3;
        const group = new THREE.Group();
        const units = [];

        // Đội hình 5 lính cưỡi ngựa hoặc cuốc bộ
        squadOffsets.forEach(([ox, oz], idx) => {
          const unit = isMounted
            ? createHorse(THREE, mats, march.unitClass === 'knights' || bLevel >= 4, bLevel, unitGeo, sharedSkinMats)
            : createSoldier(THREE, mats, 'spear', bLevel, unitGeo, sharedSkinMats);
          unit.position.set(ox, 0, oz);
          unit.scale.setScalar(idx === 0 ? 1.04 : 0.94);
          group.add(unit);
          units.push(unit);
        });

        scene.add(group);
        node = { group, units, isMounted, label: null };
        marchNodes.set(march.id, node);
      }

      const t = Math.max(0, Math.min(1, (march.elapsed || 0) / Math.max(0.01, march.duration || 1)));
      const x = src.x + (dst.x - src.x) * t;
      const z = src.z + (dst.z - src.z) * t;
      node.group.position.set(x, -0.05, z);
      node.group.rotation.y = Math.atan2(dst.x - src.x, dst.z - src.z);

      // Hoạt ảnh bước chân / phi ngựa cho cả 5 lính trong đội hình
      node.units.forEach((unit, idx) => {
        const phase = nowTime * (node.isMounted ? 12 : 9.5) + idx * 0.9;
        if (node.isMounted && unit.userData?.legs) {
          unit.position.y = Math.abs(Math.sin(phase)) * 0.08;
          for (const leg of unit.userData.legs) {
            leg.rotation.x = Math.sin(phase + (leg.userData.phase || 0)) * 0.62;
          }
        } else if (unit.userData) {
          unit.position.y = Math.abs(Math.sin(phase)) * 0.04;
          if (unit.userData.leftLeg) unit.userData.leftLeg.rotation.x = Math.sin(phase) * 0.58;
          if (unit.userData.rightLeg) unit.userData.rightLeg.rotation.x = -Math.sin(phase) * 0.58;
          if (unit.userData.leftArm) unit.userData.leftArm.rotation.x = -Math.sin(phase) * 0.42;
          if (unit.userData.rightArm) unit.userData.rightArm.rotation.x = Math.sin(phase) * 0.42;
        }
      });

      const rem = Math.max(0, (march.duration || 0) - (march.elapsed || 0));
      if (!node.label) {
        node.label = makeRoundedLabel(THREE, 190, 68);
        node.label.sprite.scale.set(3.4, 1.22, 1);
        node.label.sprite.position.set(0, 1.9, 0);
        node.group.add(node.label.sprite);
      }
      paintMarchLabel(
        node.label,
        march.troops || 0,
        rem,
        ownerColor(march.factionId, config),
        Boolean(march.isReinforcement)
      );
    }

    for (const [id, node] of marchNodes.entries()) {
      if (!activeIds.has(id)) {
        scene.remove(node.group);
        disposeObjectTree(node.group);
        marchNodes.delete(id);
      }
    }
  }

  function syncWorkerVisuals() {
    const activeIds = new Set();
    for (const team of state.workerTeams || []) {
      activeIds.add(team.id);
      const home = getCityById(team.sourceId);
      const site = (state.resourceSites || []).find((s) => s.id === team.siteId);
      if (!home || !site) continue;
      let node = workerNodes.get(team.id);
      if (!node) {
        const mats = getUnitMats(team.factionId || PLAYER_FACTION);
        const group = createSoldier(THREE, mats, 'worker', 1, unitGeo, sharedSkinMats);
        group.scale.setScalar(0.75);
        scene.add(group);
        node = { group };
        workerNodes.set(team.id, node);
      }
      const pHome = worldPosition(home);
      const pSite = worldPosition(site);
      let x = pSite.x;
      let z = pSite.z;
      if (team.status === 'travelling') {
        const t = Math.max(0, Math.min(1, (team.elapsed || 0) / Math.max(0.01, team.travelDuration || 1)));
        x = pHome.x + (pSite.x - pHome.x) * t;
        z = pHome.z + (pSite.z - pHome.z) * t;
      } else if (team.status === 'returning') {
        const t = Math.max(0, Math.min(1, (team.elapsed || 0) / Math.max(0.01, team.travelDuration || 1)));
        x = pSite.x + (pHome.x - pSite.x) * t;
        z = pSite.z + (pHome.z - pSite.z) * t;
      }
      node.group.position.set(x, -0.08, z);
    }

    for (const [id, node] of workerNodes.entries()) {
      if (!activeIds.has(id)) {
        scene.remove(node.group);
        disposeObjectTree(node.group);
        workerNodes.delete(id);
      }
    }
  }

  function updateHUD() {
    syncResourcesFromState();
    const owned = getFactionCount(state, PLAYER_FACTION);
    const total = state.territories.length;
    const troops = getPlayerTroopCount(state);
    const troopCap = getFactionTotalTroopCap(state, PLAYER_FACTION);
    const vp = getFactionVP(state, PLAYER_FACTION);
    const goldCap = getFactionTotalGoldCap(state, PLAYER_FACTION);
    const supplyOut = (state.workerTeams || []).reduce(
      (s, t) => s + ((t.factionId || PLAYER_FACTION) === PLAYER_FACTION ? t.workers : 0),
      0
    );

    el.statCities.textContent = `${owned}/${total}`;
    el.statTroops.textContent = `${troops}/${troopCap}`;
    el.statVp.textContent = String(vp);
    el.statGoldCap.textContent = `${Math.floor(state.gold || 0)}/${goldCap}`;
    el.resGold.textContent = String(Math.floor(state.gold || 0));
    el.resWood.textContent = String(Math.floor(state.wood || 0));
    el.resFood.textContent = String(Math.floor(state.food || 0));
    el.resSupply.textContent = `${supplyOut}/${SUPPLY_TROOP_LIMIT}`;

    const activeCity = getCityById(state.selectedSource || selectedCityId);
    if (activeCity) {
      const rate = getCityTroopRegenRate(activeCity, (state.food || 0) > 0);
      el.regenPill.textContent = `⚡ ${activeCity.name}: +${rate.toFixed(1)} lính/s`;
      el.bottomCityName.textContent = `${activeCity.name} · Cấp ${activeCity.level}${isMainCity(state, activeCity) ? ' · 👑 MAIN' : ''}`;
      el.bottomCityStats.textContent = `${Math.floor(activeCity.units)} lính · DEF +${Math.round(getDefenseBonus(activeCity.level) * 100)}%`;
      el.enterCityBtn.disabled = activeCity.owner !== PLAYER_FACTION;
      el.capitalBtn.classList.toggle(
        'visible',
        Boolean(state.capitalProtected && activeCity.owner === PLAYER_FACTION && isMainCity(state, activeCity))
      );
    }
    el.bottomStatus.textContent = state.lastAction?.message || 'Chạm vào thành để xem thông tin hoặc xuất quân';

    if (state.winner === PLAYER_FACTION) {
      el.victoryModal.classList.add('show');
    }
  }

  function refreshCityModal(city) {
    if (!city) return;
    selectedCityId = city.id;
    const isPlayer = city.owner === PLAYER_FACTION;
    const visible = isCityIntelVisible(city);
    const scoutRem = getScoutRemainingSeconds(city);

    el.cmBadge.textContent = ownerLabel(city.owner);
    el.cmBadge.style.background = ownerColor(city.owner, config);
    el.cmBadge.style.color = '#0b1324';
    el.cmTitle.textContent = `${city.name}${isMainCity(state, city) ? ' 👑' : ''}`;
    el.cmUnits.textContent = visible ? String(Math.floor(city.units)) : '???';
    el.cmRegen.textContent = visible ? `+${getCityTroopRegenRate(city, true).toFixed(1)}/s` : 'Chưa do thám';
    el.cmDef.textContent = visible ? String(Math.round(city.units * getAttackMultiplier(city.level))) : '???';
    el.cmDefBonus.textContent = `+${Math.round(getDefenseBonus(city.level) * 100)}%`;
    el.cmLevel.textContent = String(city.level);
    el.cmVp.textContent = `${20 + (city.level - 1) * 10} VP`;
    el.cmGuardCount.textContent = String(city.guardUnits || 0);

    el.cmGuardBox.style.display = isPlayer ? 'flex' : 'none';
    el.cmEnterBtn.style.display = isPlayer ? 'flex' : 'none';
    el.cmUpgradeBtn.style.display = isPlayer ? 'flex' : 'none';
    el.cmScoutBtn.style.display = isPlayer ? 'none' : 'flex';

    if (isPlayer) {
      el.cmIntelBanner.className = 'vc-ml-intel-banner';
      el.cmAttackTitle.textContent = '⚔️ XUẤT QUÂN';
      el.cmAttackSub.textContent = 'Chọn thành đích để đánh / chi viện';
      const goldCost = getUpgradeCost(city.level);
      const woodCost = getUpgradeWoodCost(city.level);
      el.cmUpgradeSub.textContent = `${goldCost} Vàng · ${woodCost} Gỗ`;
      el.cmUpgradeBtn.disabled = city.level >= MAX_CITY_LEVEL || state.gold < goldCost || state.wood < woodCost;
    } else {
      el.cmAttackTitle.textContent = '⚔️ TẤN CÔNG';
      el.cmAttackSub.textContent = isProtectedCapital(state, city) ? 'Thành MAIN đang bảo hộ' : 'Điều quân công thành';
      el.cmScoutSub.textContent = scoutRem > 0 ? `Đã lộ (${scoutRem}s)` : '15 Vàng · 20 Lương';
      el.cmIntelBanner.className = `vc-ml-intel-banner visible${visible ? ' revealed' : ''}`;
      el.cmIntelBanner.textContent = visible
        ? `👁️ Tình báo rõ ràng${scoutRem > 0 ? ` (còn ${scoutRem}s)` : ''}: Quân số ${Math.floor(city.units)}.`
        : '🔒 Quân số đang bị che giấu. Hãy cử trinh sát để do thám trước khi đánh!';
    }
  }

  function refreshInterior() {
    const city = getCityById(interiorCityId);
    if (!city) return;
    el.inTitle.textContent = `Nội thành ${city.name}`;
    el.inSub.textContent = `Cấp ${city.level} · Quân số ${Math.floor(city.units)}`;
    el.inGold.textContent = String(Math.floor(state.gold || 0));
    el.inWood.textContent = String(Math.floor(state.wood || 0));
    el.inFood.textContent = String(Math.floor(state.food || 0));
    el.inBarracksSkin.textContent = getBarracksSkinInfo(city.barracksLevel).name;
    el.inZoneArmy.textContent = `${Math.floor(city.units)} lính`;
    el.inZoneRegen.textContent = `+${getCityTroopRegenRate(city, true).toFixed(1)} lính/giây`;
    el.inZoneGold.textContent = `${Math.floor(state.gold || 0)} vàng`;
    el.inZoneIncome.textContent = `+${getCityGoldIncomeRate(city).toFixed(1)} vàng/giây`;
    el.inGuardCount.textContent = `${city.guardUnits || 0} lính đang canh`;
    const supplyOut = (state.workerTeams || []).reduce(
      (s, t) => s + ((t.factionId || PLAYER_FACTION) === PLAYER_FACTION ? t.workers : 0),
      0
    );
    if (el.inSupplyCount) el.inSupplyCount.textContent = `${supplyOut}/${SUPPLY_TROOP_LIMIT} lính`;
    const canDispatch = city.units >= WORKER_CREW_SIZE && supplyOut < SUPPLY_TROOP_LIMIT;
    if (el.inWoodBtn) el.inWoodBtn.disabled = !canDispatch;
    if (el.inFoodBtn) el.inFoodBtn.disabled = !canDispatch;
    if (el.inFarmWorkerBtn) el.inFarmWorkerBtn.disabled = !canDispatch;

    const bInfo = getCityBuildingInfo(city, 'barracks');
    el.inBarracksLvl.textContent = String(bInfo.level);
    el.inBarracksCost.textContent = bInfo.maxed ? 'Đã tối đa' : `${bInfo.goldCost} Vàng · ${bInfo.woodCost} Gỗ`;
    el.inBarracksBtn.disabled = bInfo.maxed || state.gold < bInfo.goldCost || state.wood < bInfo.woodCost;

    const fCfg = getFarmTierConfig(city.farmLevel || 0);
    el.inFarmLvl.textContent = String(city.farmLevel || 0);
    el.inFarmCost.textContent = fCfg ? `${fCfg.gold} Vàng · ${fCfg.wood} Gỗ` : 'Đã tối đa';
    el.inFarmBtn.disabled = !fCfg || state.gold < fCfg.gold || state.wood < fCfg.wood;

    const pInfo = getCityBuildingInfo(city, 'pasture');
    el.inPastureLvl.textContent = String(pInfo.level);
    el.inPastureCost.textContent = pInfo.maxed ? 'Đã tối đa' : `${pInfo.goldCost} Vàng · ${pInfo.woodCost} Gỗ`;
    el.inPastureBtn.disabled = pInfo.maxed || state.gold < pInfo.goldCost || state.wood < pInfo.woodCost;
  }

  function updateDeployStrength() {
    const val = Math.max(1, Math.floor(Number(el.dpSlider.value) || 1));
    el.dpCount.textContent = String(val);
    if (!pendingDeploy) return;
    const src = getCityById(pendingDeploy.sourceId);
    const tgt = getCityById(pendingDeploy.targetId);
    if (!src || !tgt) return;

    const atkPower = Math.floor(val * getAttackMultiplier(src.level));
    const visible = isCityIntelVisible(tgt);
    const defPower = Math.round(tgt.units * (1 + getDefenseBonus(tgt.level)));
    const canCapture = !visible || atkPower >= defPower;

    el.dpStrengthBox.className = `vc-deploy-strength ${canCapture ? 'can-capture' : 'cannot-capture'}`;
    el.dpStrengthText.textContent = !visible
      ? `Sức công: ${atkPower} · Thủ địch: ???`
      : canCapture
        ? `✅ Đủ sức chiếm (${atkPower} vs ${defPower})`
        : `⚠️ Chưa đủ lực (${atkPower} vs ${defPower})`;
    el.dpMeta.textContent = `⏱ Thời gian di chuyển dự kiến: ~${computeMarchDuration(src, tgt).toFixed(1)}s`;
  }

  function openCityModal(cityId) {
    const city = getCityById(cityId);
    if (!city) return;
    refreshCityModal(city);
    el.cityModal.classList.add('show');
  }

  function renderScoreboard() {
    const factions = [PLAYER_FACTION, ...BOT_FACTIONS].map((fid) => ({
      id: fid,
      name: fid === PLAYER_FACTION ? 'Bạn' : `Lãnh chúa ${BOT_LABELS[fid] || fid}`,
      vp: getFactionVP(state, fid),
      cities: getFactionCount(state, fid)
    }));
    factions.sort((a, b) => b.vp - a.vp);
    el.scoreboardList.innerHTML = factions
      .map(
        (f) => `
          <div class="vc-score-row">
            <span class="vc-score-dot" style="background:${ownerColor(f.id, config)}"></span>
            <span class="vc-score-name">${f.name} (${f.cities} thành)</span>
            <span class="vc-score-vp">${f.vp} VP</span>
          </div>
        `
      )
      .join('');
    el.scoreboardModal.classList.add('show');
  }

  hud.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    if (action === 'close-city-modal') el.cityModal.classList.remove('show');
    else if (action === 'focus-home') focusHome();
    else if (action === 'open-scoreboard') renderScoreboard();
    else if (action === 'close-scoreboard') el.scoreboardModal.classList.remove('show');
    else if (action === 'victory-restart') window.location.reload();
    else if (action === 'supply-minus' || action === 'supply-plus') {
      if (!el.inSupplySlider) return;
      const cur = Number(el.inSupplySlider.value) || 1;
      const next = Math.max(1, Math.min(10, cur + (action === 'supply-plus' ? 1 : -1)));
      el.inSupplySlider.value = String(next);
      if (el.inSupplyQty) el.inSupplyQty.textContent = String(next);
    } else if (action === 'dispatch-wood' || action === 'dispatch-food' || action === 'dispatch-farm') {
      if (!interiorCityId) return;
      const workerType = action === 'dispatch-wood' ? 'wood' : action === 'dispatch-farm' ? 'farm' : 'food';
      const qty = Math.max(1, Number(el.inSupplySlider?.value) || 1);
      state.selectedSource = interiorCityId;
      let lastRes = null;
      for (let i = 0; i < qty; i += 1) {
        lastRes = assignWorker(state, workerType);
        if (lastRes.action !== 'assigned') break;
      }
      if (el.inStatus && lastRes?.message) el.inStatus.textContent = lastRes.message;
      window.lib?.haptics?.play(lastRes?.action === 'assigned' ? 'tick' : 'error');
      refreshInterior();
      renderOnce(0);
    }
  });

  el.inSupplySlider?.addEventListener('input', () => {
    if (el.inSupplyQty) el.inSupplyQty.textContent = String(el.inSupplySlider.value);
  });

  const buttons = {
    attackMode: el.cmAttackBtn,
    scoutCity: el.cmScoutBtn,
    upgrade: el.cmUpgradeBtn,
    mapGuardOut: hud.querySelector('[data-action="guard-out"]'),
    mapGuardIn: hud.querySelector('[data-action="guard-in"]'),
    enterCity: el.enterCityBtn,
    modalEnterCity: el.cmEnterBtn,
    cityBack: hud.querySelector('[data-action="close-interior"]'),
    guardOut: hud.querySelector('[data-action="in-guard-out"]'),
    guardIn: hud.querySelector('[data-action="in-guard-in"]'),
    buildingUpgrade: {
      barracks: el.inBarracksBtn,
      farm: el.inFarmBtn,
      pasture: el.inPastureBtn
    },
    troopSlider: el.dpSlider,
    troopMinus: hud.querySelector('[data-action="dp-minus"]'),
    troopPlus: hud.querySelector('[data-action="dp-plus"]'),
    troopRecommended: hud.querySelector('[data-action="dp-recommend"]'),
    deployCancel: hud.querySelector('.vc-deploy-actions [data-action="close-deploy"]'),
    deployClose: hud.querySelector('.vc-deploy-close'),
    deployConfirm: el.dpConfirmBtn,
    abandonCapital: el.capitalBtn,
    capitalCancel: hud.querySelector('[data-action="close-capital-confirm"]'),
    capitalConfirm: hud.querySelector('[data-action="confirm-unprotect"]')
  };

  function panBy(dxPx, dyPx) {
    const rect = canvasEl.getBoundingClientRect();
    const worldPerPxX = (camera.right - camera.left) / Math.max(1, rect.width);
    const worldPerPxZ = ((camera.top - camera.bottom) / Math.max(1, rect.height)) * 1.15;
    cameraTarget.x -= dxPx * worldPerPxX;
    cameraTarget.z -= dyPx * worldPerPxZ;
    clampCameraTarget();
  }

  function flingPan(vx, vy) {
    const rect = canvasEl.getBoundingClientRect();
    const worldPerPxX = (camera.right - camera.left) / Math.max(1, rect.width);
    const worldPerPxZ = ((camera.top - camera.bottom) / Math.max(1, rect.height)) * 1.15;
    panVelX = -vx * worldPerPxX * 0.4;
    panVelZ = -vy * worldPerPxZ * 0.4;
  }

  function zoomBy(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    viewHeight = Math.max(MIN_VIEW_HEIGHT, Math.min(MAX_VIEW_HEIGHT, viewHeight * factor));
    updateFrustum();
    clampCameraTarget();
  }

  function pickCity(clientX, clientY) {
    if (!setRayFromClient(clientX, clientY)) return null;
    const hit = findCityNearPoint(hitPoint.x, hitPoint.z, 2.25);
    return hit ? hit.id : null;
  }

  function screenToMap(clientX, clientY) {
    if (!setRayFromClient(clientX, clientY)) return null;
    return mapPosition(hitPoint);
  }

  function focusHome() {
    const homeCity = state.territories.find((c) => c.owner === PLAYER_FACTION && isMainCity(state, c))
      || state.territories.find((c) => c.owner === PLAYER_FACTION);
    if (homeCity) {
      selectedCityId = homeCity.id;
      focusCity(homeCity.id);
    }
  }

  function onResize() {
    updateFrustum();
    clampCameraTarget();
  }
  window.addEventListener('resize', onResize);

  function renderOnce(dt = 0) {
    if (disposed) return;
    if (dt > 0 && (Math.abs(panVelX) > 0.05 || Math.abs(panVelZ) > 0.05)) {
      cameraTarget.x += panVelX * dt;
      cameraTarget.z += panVelZ * dt;
      const damp = Math.exp(-6 * dt);
      panVelX *= damp;
      panVelZ *= damp;
      clampCameraTarget();
    }
    updateGlobeTransition();
    syncCityVisuals();
    syncMarchVisuals();
    syncWorkerVisuals();
    updateHUD();
    if (interiorCityId) refreshInterior();
    if (el.cityModal.classList.contains('show') && selectedCityId) {
      refreshCityModal(getCityById(selectedCityId));
    }
    canvasRenderer.render(scene, camera);
  }

  function disposeRenderer() {
    disposed = true;
    cancelAnimationFrame(animFrameId);
    window.removeEventListener('resize', onResize);
    disposeTerritoryRegions(scene, regions);
    disposeObjectTree(globeGroup);
    for (const node of cityNodes.values()) {
      scene.remove(node.group);
      scene.remove(node.label.sprite);
      disposeObjectTree(node.group);
    }
    for (const node of marchNodes.values()) {
      scene.remove(node.group);
      disposeObjectTree(node.group);
    }
    for (const node of workerNodes.values()) {
      scene.remove(node.group);
      disposeObjectTree(node.group);
    }
    oceanGeo.dispose();
    oceanMaterial.dispose();
    grassMaterial.dispose();
    terrainTexture.dispose();
    if (loadedTerrainTexture) loadedTerrainTexture.dispose();
    landmassGeo.dispose();
    canvasRenderer.dispose();
    hud.remove();
    styleEl?.remove();
  }

  hud.classList.toggle('vc-edit', mode === 'edit');
  renderOnce(0);

  return {
    canvas: canvasEl,
    buttons,
    setMode(nextMode) {
      mode = nextMode === 'edit' ? 'edit' : 'play';
      hud.classList.toggle('vc-edit', mode === 'edit');
    },
    render: renderOnce,
    resize: onResize,
    panBy,
    flingPan,
    zoomBy,
    pickCity,
    screenToMap,
    focusHome,
    openCityModal,
    closeCityModal() {
      el.cityModal.classList.remove('show');
    },
    openDeployment(order) {
      if (!order) return;
      const maxTroops = Math.max(1, Math.floor(order.maxTroops || 1));
      pendingDeploy = {
        sourceId: order.sourceId,
        targetId: order.targetId,
        isAttack: order.action !== 'reinforce'
      };
      el.dpTitle.textContent = order.targetName ? `⚔️ Đánh ${order.targetName}` : '⚔️ LỆNH XUẤT CHINH';
      el.dpSlider.min = '1';
      el.dpSlider.max = String(maxTroops);
      const defaultVal = order.recommendedTroops || Math.max(1, Math.floor(maxTroops * 0.6));
      el.dpSlider.value = String(Math.max(1, Math.min(maxTroops, defaultVal)));
      el.dpMaxLabel.textContent = `Tối đa: ${maxTroops}`;
      updateDeployStrength();
      el.deployModal.classList.add('show');
      el.cityModal.classList.remove('show');
    },
    closeDeployment() {
      pendingDeploy = null;
      el.deployModal.classList.remove('show');
    },
    setDeploymentCount(val) {
      el.dpSlider.value = String(val);
      updateDeployStrength();
    },
    openCapitalConfirm() {
      el.capitalModal.classList.add('show');
    },
    closeCapitalConfirm() {
      el.capitalModal.classList.remove('show');
    },
    openCityInterior(cityId) {
      interiorCityId = cityId;
      el.cityModal.classList.remove('show');
      el.interiorOverlay.classList.add('show');
      refreshInterior();
    },
    closeCityInterior() {
      interiorCityId = null;
      el.interiorOverlay.classList.remove('show');
    },
    dispose: disposeRenderer,
    destroy: disposeRenderer
  };
}
