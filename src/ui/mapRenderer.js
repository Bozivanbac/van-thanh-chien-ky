import {
  GAME_WIDTH,
  GAME_HEIGHT,
  PLAYER_FACTION,
  BOT_FACTIONS,
  BOT_LABELS,
  STARTING_CITY_IDS,
  SUPPLY_TROOP_LIMIT,
  MAX_FARM_LEVEL,
  MAX_CITY_LEVEL,
  WORKER_CREW_SIZE,
  MIN_GARRISON_KEEP,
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
  createBattleSoundEngine,
  createFortressSharedMaterials,
  createUnitGeometryCache,
  createFallbackTerrainTexture,
  createEarthGlobe,
  createTerritoryRegions,
  updateTerritoryRegionOwner,
  disposeTerritoryRegions,
  createRouteDots,
  createContactShadow,
  createFortressGroundBlend,
  createFortress,
  createSoldier,
  createHorse,
  createTree,
  createDeer,
  createFarmField,
  makeRoundedLabel,
  paintLabel,
  disposeObjectTree,
  addStyle
} from './mapRendererHelpers.js';

export function createMapRenderer(arg1, arg2, arg3, arg4, arg5) {
  let THREE;
  let root;
  let state;
  let config;
  let handlers;

  if (arg1 && typeof arg1.Scene === 'function') {
    THREE = arg1;
    root = arg2;
    state = arg3;
    config = arg4 || {};
    handlers = arg5 || {};
  } else {
    THREE = (typeof window !== 'undefined' && window.THREE) ? window.THREE : null;
    root = arg1;
    state = arg2;
    config = arg3 || {};
    handlers = arg4 || {};
  }

  if (!THREE || typeof THREE.Scene !== 'function') {
    throw new Error('createMapRenderer: Không tìm thấy thư viện THREE.js (window.THREE). Hãy kiểm tra lại game.js hoặc import Three.js.');
  }
  if (!root || !state) {
    throw new Error('createMapRenderer requires root and state.');
  }

  addStyle(root);
  const sound = createBattleSoundEngine();

  // Ensure baseline state fields exist so nothing crashes
  if (!Array.isArray(state.territories)) state.territories = [];
  if (!Array.isArray(state.marches)) state.marches = [];
  if (!Array.isArray(state.workerTeams)) state.workerTeams = [];
  if (!Array.isArray(state.resourceSites)) state.resourceSites = [];
  if (!state.resources) state.resources = { gold: 120, wood: 80, food: 60 };
  if (typeof state.capitalProtected !== 'boolean') state.capitalProtected = true;

  // Ensure every faction has a MAIN city recorded
  if (!state.mainCities) state.mainCities = {};
  for (const faction of [PLAYER_FACTION, ...BOT_FACTIONS]) {
    if (!state.mainCities[faction]) {
      const candidate = state.territories.find((c) => c.owner === faction && (c.isCapital || c.isMain))
        || state.territories.find((c) => c.owner === faction);
      if (candidate) {
        state.mainCities[faction] = candidate.id;
        candidate.isMain = true;
      }
    }
  }

  // ---------- Scene & Renderer ----------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1d4b69');

  const camera = new THREE.OrthographicCamera(-16, 16, 10, -10, 0.1, 220);
  const canvasRenderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  canvasRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  canvasRenderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasRenderer.domElement.style.display = 'block';
  canvasRenderer.domElement.style.width = '100%';
  canvasRenderer.domElement.style.height = '100%';
  canvasRenderer.domElement.style.touchAction = 'none';
  root.innerHTML = '';
  root.style.position = 'relative';
  root.style.overflow = 'hidden';
  root.appendChild(canvasRenderer.domElement);

  const hemiLight = new THREE.HemisphereLight('#fffdf5', '#34495e', 1.15);
  scene.add(hemiLight);
  const sunLight = new THREE.DirectionalLight('#fff5db', 1.15);
  sunLight.position.set(28, 48, 22);
  scene.add(sunLight);

  // ---------- World Layers ----------
  const oceanMaterial = new THREE.MeshBasicMaterial({ color: '#1d4b69' });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), oceanMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.34;
  scene.add(ground);

  const fallbackTerrain = createFallbackTerrainTexture(THREE, state.territories);
  const grassMaterial = new THREE.MeshLambertMaterial({ color: '#ffffff', map: fallbackTerrain });

  // Full-coverage continuous landmass plane so zero cities ever float in the sea
  const landmassGeo = new THREE.PlaneGeometry(240, 240);
  landmassGeo.rotateX(-Math.PI / 2);
  const landmassMesh = new THREE.Mesh(landmassGeo, grassMaterial);
  landmassMesh.position.y = -0.12;
  scene.add(landmassMesh);

  // 3D Earth Globe declared BEFORE terrain texture loader to avoid TDZ errors
  const globeGroup = createEarthGlobe(THREE, fallbackTerrain);
  globeGroup.position.set(0, -4, 0);
  scene.add(globeGroup);

  const terrainAsset = window.lib?.getAsset?.('island_terrain');
  if (terrainAsset?.url) {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      terrainAsset.url,
      (loadedTex) => {
        loadedTex.colorSpace = THREE.SRGBColorSpace;
        loadedTex.wrapS = THREE.RepeatWrapping;
        loadedTex.wrapT = THREE.RepeatWrapping;
        loadedTex.needsUpdate = true;
        grassMaterial.map = loadedTex;
        grassMaterial.needsUpdate = true;
        if (globeGroup?.userData?.landMat) {
          globeGroup.userData.landMat.map = loadedTex;
          globeGroup.userData.landMat.needsUpdate = true;
        }
      },
      undefined,
      (error) => window.lib?.log?.(`Terrain texture unavailable: ${error.message}`)
    );
  }

  // ---------- Positions & Voronoi Territory Regions ----------
  const positionsMap = new Map();
  for (const city of state.territories) {
    positionsMap.set(city.id, worldPosition(city));
  }

  const regions = createTerritoryRegions(THREE, scene, state.territories, positionsMap, config);
  const routeDots = createRouteDots(THREE, scene, state.territories, positionsMap);
  scene.add(routeDots);

  // ---------- Shared Materials & Geometries ----------
  const sharedMats = createFortressSharedMaterials(THREE);
  const unitGeo = createUnitGeometryCache(THREE);
  const contactShadow = createContactShadow(THREE);
  const groundBlendMat = createFortressGroundBlend(THREE);

  const flagMaterials = new Map();
  function getFlagMaterial(owner) {
    const key = owner || 'neutral';
    if (!flagMaterials.has(key)) {
      flagMaterials.set(
        key,
        new THREE.MeshBasicMaterial({ color: ownerColor(key, config), side: THREE.DoubleSide })
      );
    }
    return flagMaterials.get(key);
  }

  const unitMats = {
    soldierBody: new THREE.MeshStandardMaterial({ color: '#3b82f6', roughness: 0.72 }),
    skin: new THREE.MeshStandardMaterial({ color: '#f1c27d', roughness: 0.8 }),
    helmet: new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.5, metalness: 0.45 }),
    boots: new THREE.MeshStandardMaterial({ color: '#3e2723', roughness: 0.88 }),
    wood: new THREE.MeshStandardMaterial({ color: '#6d4c41', roughness: 0.85 }),
    metal: new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.65, roughness: 0.3 }),
    horse: new THREE.MeshStandardMaterial({ color: '#795548', roughness: 0.82 }),
    horseDark: new THREE.MeshStandardMaterial({ color: '#4e342e', roughness: 0.85 }),
    horseArmor: new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.55, roughness: 0.35 })
  };

  const siteMaterials = {
    trunk: new THREE.MeshStandardMaterial({ color: '#6d4c41', roughness: 0.9 }),
    leaves: new THREE.MeshStandardMaterial({ color: '#2e7d32', roughness: 0.85 }),
    leavesLight: new THREE.MeshStandardMaterial({ color: '#43a047', roughness: 0.82 }),
    animal: new THREE.MeshStandardMaterial({ color: '#a1887f', roughness: 0.85 }),
    animalLight: new THREE.MeshStandardMaterial({ color: '#bcaaa4', roughness: 0.82 }),
    animalDark: new THREE.MeshStandardMaterial({ color: '#5d4037', roughness: 0.9 })
  };

  const sharedSkinMats = {
    1: {
      armorMat: new THREE.MeshStandardMaterial({ color: '#5c6bc0', roughness: 0.78 }),
      weaponMat: unitMats.metal,
      shieldMat: new THREE.MeshStandardMaterial({ color: '#8d6e63', roughness: 0.85 })
    },
    2: {
      armorMat: new THREE.MeshStandardMaterial({ color: '#78909c', roughness: 0.55, metalness: 0.4 }),
      weaponMat: unitMats.metal,
      shieldMat: new THREE.MeshStandardMaterial({ color: '#455a64', roughness: 0.6 }),
      crestMat: new THREE.MeshStandardMaterial({ color: '#feca57', roughness: 0.4 })
    },
    3: {
      armorMat: new THREE.MeshStandardMaterial({ color: '#95a5a6', roughness: 0.38, metalness: 0.6 }),
      weaponMat: new THREE.MeshStandardMaterial({ color: '#ecf0f1', metalness: 0.7, roughness: 0.25 }),
      shieldMat: new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 }),
      capeMat: new THREE.MeshStandardMaterial({ color: '#2563eb', side: THREE.DoubleSide }),
      crestMat: new THREE.MeshStandardMaterial({ color: '#74b9ff', roughness: 0.35 })
    },
    4: {
      armorMat: new THREE.MeshStandardMaterial({ color: '#f1c40f', roughness: 0.28, metalness: 0.75 }),
      weaponMat: new THREE.MeshStandardMaterial({ color: '#fff3b0', metalness: 0.7, roughness: 0.22 }),
      shieldMat: new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.4 }),
      capeMat: new THREE.MeshStandardMaterial({ color: '#991b1b', side: THREE.DoubleSide }),
      crestMat: new THREE.MeshStandardMaterial({ color: '#ffeaa7', roughness: 0.25 })
    }
  };

  // ---------- Visual Maps ----------
  const cityVisuals = new Map();
  const marchVisuals = new Map();
  const workerVisuals = new Map();
  const resourceSiteVisuals = new Map();
  const localScoutExpiry = new Map();

  // Selection ring & attack preview arrow (Million Lords drag style)
  const selectionRingGeo = new THREE.RingGeometry(0.95, 1.16, 32);
  selectionRingGeo.rotateX(-Math.PI / 2);
  const selectionRingMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.92, side: THREE.DoubleSide });
  const selectionRing = new THREE.Mesh(selectionRingGeo, selectionRingMat);
  selectionRing.position.y = -0.02;
  selectionRing.visible = false;
  scene.add(selectionRing);

  const arrowLineMat = new THREE.LineBasicMaterial({ color: '#ff7675', linewidth: 3 });
  const arrowLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(0, 0.3, 0)]);
  const arrowLine = new THREE.Line(arrowLineGeo, arrowLineMat);
  arrowLine.visible = false;
  scene.add(arrowLine);

  const arrowHeadGeo = new THREE.ConeGeometry(0.32, 0.72, 6);
  arrowHeadGeo.rotateX(Math.PI / 2);
  const arrowHeadMat = new THREE.MeshBasicMaterial({ color: '#ff7675' });
  const arrowHead = new THREE.Mesh(arrowHeadGeo, arrowHeadMat);
  arrowHead.visible = false;
  scene.add(arrowHead);

  // ---------- Build Resource Sites ----------
  for (const site of state.resourceSites) {
    const wp = worldPosition(site);
    const group = new THREE.Group();
    if (site.type === 'wood') {
      const t1 = createTree(THREE, siteMaterials);
      const t2 = createTree(THREE, siteMaterials);
      t2.position.set(0.36, 0, 0.22);
      t2.scale.setScalar(0.84);
      group.add(t1, t2);
    } else if (site.type === 'food') {
      const d1 = createDeer(THREE, siteMaterials);
      const d2 = createDeer(THREE, siteMaterials);
      d2.position.set(0.38, 0, -0.2);
      group.add(d1, d2);
    } else {
      group.add(createFarmField(THREE, siteMaterials));
    }
    group.position.set(wp.x, -0.11, wp.z);
    scene.add(group);
    resourceSiteVisuals.set(site.id, group);
  }

  // ---------- State & Camera ----------
  let mode = 'play';
  let selectedCityId = state.territories.find((c) => c.owner === PLAYER_FACTION)?.id || state.territories[0]?.id || null;
  let attackModeSourceId = null;
  let interiorCityId = null;
  let pendingDeploy = null; // { sourceId, targetId, isAttack }
  let workerQty = WORKER_CREW_SIZE;
  let toastTimer = null;

  const cameraTarget = { x: 0, z: 0 };
  const initialCity = state.territories.find((c) => c.id === selectedCityId);
  if (initialCity) {
    const wp = worldPosition(initialCity);
    cameraTarget.x = wp.x;
    cameraTarget.z = wp.z;
  }

  let viewHeight = 22;
  const MIN_VIEW_HEIGHT = 11;
  const MAX_VIEW_HEIGHT = 64;
  let halfViewX = 12;
  let halfViewZ = 10;

  function updateFrustum() {
    const width = Math.max(1, root.clientWidth || GAME_WIDTH);
    const height = Math.max(1, root.clientHeight || GAME_HEIGHT);
    const aspect = width / height;
    const isLandscape = aspect > 1.05;
    const effectiveHeight = isLandscape ? viewHeight * 0.85 : viewHeight;

    camera.left = -effectiveHeight * aspect * 0.5;
    camera.right = effectiveHeight * aspect * 0.5;
    camera.top = effectiveHeight * 0.5;
    camera.bottom = -effectiveHeight * 0.5;

    halfViewX = (camera.right - camera.left) * 0.52;
    halfViewZ = effectiveHeight * 0.72;

    camera.updateProjectionMatrix();
    canvasRenderer.setSize(width, height, false);
  }

  function clampCameraTarget() {
    const maxOffset = Math.max(24, 92 - viewHeight * 0.42);
    cameraTarget.x = Math.max(-maxOffset, Math.min(maxOffset, cameraTarget.x));
    cameraTarget.z = Math.max(-maxOffset, Math.min(maxOffset, cameraTarget.z));
    camera.position.set(cameraTarget.x, 38, cameraTarget.z + 24);
    camera.lookAt(cameraTarget.x, 0, cameraTarget.z);
  }

  updateFrustum();
  clampCameraTarget();

  // ---------- HUD & Modals ----------
  const hud = document.createElement('div');
  hud.className = 'vc-hud';
  hud.innerHTML = `
    <div class="vc-top">
      <div class="vc-headrow">
        <h1 class="vc-title">VẠN THÀNH CHIẾN KỲ</h1>
        <div class="vc-head-controls">
          <button class="vc-mini-ctrl" type="button" data-action="home" aria-label="Trở về thành chính">⌂<span class="vc-home-label"> THÀNH CHÍNH</span></button>
          <button class="vc-mini-ctrl restart" type="button" data-action="open-restart" aria-label="Tải lại ván mới">🔄 VÁN MỚI</button>
        </div>
      </div>

      <div class="vc-card vc-stats">
        <div class="vc-stat"><b data-el="statCities">0/0</b><span>THÀNH</span></div>
        <div class="vc-stat" data-el="statTroopsBox"><b data-el="statTroops">0/0</b><span>QUÂN / TRẦN</span></div>
        <button class="vc-stat vc-score-button" type="button" data-action="open-scoreboard"><b data-el="statVp">0</b><span>VP · BXH</span></button>
        <div class="vc-stat"><b data-el="statGold">0/0</b><span>VÀNG / KHO</span></div>
      </div>

      <div class="vc-card vc-resources">
        <div class="vc-resource">🪵 <b data-el="resWood">0</b></div>
        <div class="vc-resource">🍖 <b data-el="resFood">0</b></div>
        <div class="vc-resource">🌾 <b data-el="resWorkers">0</b>/${SUPPLY_TROOP_LIMIT}</div>
      </div>

      <div class="vc-map-legend">
        <div class="vc-regen-pill" data-el="regenPill">⚔️ +2.0 lính/s</div>
        <div class="vc-legend-dots">
          <span>▲ Ta</span><span>⚔ Đánh</span><span>👑 MAIN</span>
        </div>
      </div>

      <div class="vc-attack-banner" data-el="attackBanner">
        <span data-el="attackBannerText">⚔️ Chọn mục tiêu để xuất quân</span>
        <button type="button" data-action="cancel-attack">Hủy</button>
      </div>

      <div class="vc-battle-toast" data-el="battleToast">
        <span class="vc-bt-icon" data-el="toastIcon">⚔️</span>
        <div>
          <div class="vc-bt-title" data-el="toastTitle">Thông báo</div>
          <div class="vc-bt-desc" data-el="toastDesc"></div>
        </div>
      </div>
    </div>

    <div class="vc-card vc-bottom" data-el="bottomBar">
      <button class="vc-capital-action" type="button" data-action="open-capital-confirm" data-el="capitalBtn">👑 BỎ BẢO HỘ THÀNH MAIN</button>
      <div class="vc-bottom-row">
        <div class="vc-bottom-info">
          <div class="vc-cityname" data-el="bottomCityName">Chọn một thành trì</div>
          <div class="vc-citystats" data-el="bottomCityStats"></div>
          <div class="vc-status" data-el="bottomStatus">Kéo mũi tên từ thành của bạn tới thành bất kỳ để tấn công / chi viện</div>
        </div>
        <div class="vc-bottom-btns">
          <button class="vc-enter-main-btn" type="button" data-action="enter-city" data-el="enterCityBtn">
            <span>🏰</span><span>VÀO THÀNH</span>
          </button>
        </div>
      </div>
      <div class="vc-editnote">Chế độ chỉnh sửa bản đồ</div>
    </div>

    <!-- City Detail Modal -->
    <div class="vc-city-modal" data-el="cityModal">
      <div class="vc-ml-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
          <div>
            <span class="vc-ml-badge" data-el="cmBadge">THÀNH</span>
            <h2 class="vc-ml-title" data-el="cmTitle">Tên Thành</h2>
          </div>
          <button class="vc-ml-close" type="button" data-action="close-city-modal">✕</button>
        </div>
        <div class="vc-ml-stats">
          <div class="vc-ml-stat-box"><span>LEVEL</span><b data-el="cmLevel">Cấp 1</b><small data-el="cmGoldCap">Kho: 430</small></div>
          <div class="vc-ml-stat-box"><span>QUÂN / TRẦN</span><b data-el="cmUnits">0/120</b><small data-el="cmRegen">+2.0/s</small></div>
          <div class="vc-ml-stat-box"><span>PHÒNG THỦ</span><b data-el="cmDef">+10%</b><small data-el="cmPower">Lực thủ: 0</small></div>
        </div>
        <div class="vc-ml-intel-banner" data-el="cmIntel"></div>
        <div class="vc-ml-guard-box" data-el="cmGuardBox">
          <div><b>🛡️ Lính tuần tra ngoài thành</b><small data-el="cmGuardInfo">Đang tuần tra: 0 · Trong trại: 0</small></div>
          <div class="vc-ml-guard-btns">
            <button type="button" data-action="guard-out">+1 Ra</button>
            <button type="button" data-action="guard-in">-1 Về</button>
          </div>
        </div>
        <div class="vc-ml-actions">
          <button class="vc-ml-btn attack" type="button" data-action="cm-attack" data-el="cmAttackBtn">
            <b>⚔️ TẤN CÔNG</b><span>Xuất quân từ duy nhất thành này</span>
          </button>
          <button class="vc-ml-btn scout" type="button" data-action="cm-scout" data-el="cmScoutBtn">
            <b>👁️ DÒ THÁM</b><span>15V + 20🌾 · Soi quân địch</span>
          </button>
          <button class="vc-ml-btn gather" type="button" data-action="cm-gather" data-el="cmGatherBtn">
            <b>🧲 GOM QUÂN</b><span>Tụ quân đồng minh về thành</span>
          </button>
          <button class="vc-ml-btn upgrade" type="button" data-action="cm-upgrade" data-el="cmUpgradeBtn">
            <b>⬆️ NÂNG CẤP</b><span data-el="cmUpgradeCost">40V + 9🪵</span>
          </button>
          <button class="vc-ml-btn enter" type="button" data-action="enter-city" data-el="cmEnterBtn">
            <b>🏰 VÀO THÀNH</b><span>Farm gỗ, săn bắn, trồng trọt & nâng cấp công trình</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Deployment Modal -->
    <div class="vc-deployment" data-el="deployModal">
      <div class="vc-deploy-card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h2 class="vc-deploy-title" data-el="dpTitle">LỆNH XUẤT CHINH</h2>
          <button class="vc-deploy-close" type="button" data-action="close-deploy">✕</button>
        </div>
        <div class="vc-deploy-count-row">
          <button class="vc-deploy-adjust" type="button" data-action="dp-minus">−</button>
          <div>
            <b class="vc-deploy-count" data-el="dpCount">1</b>
            <span class="vc-deploy-count-label">QUÂN SẼ ĐI</span>
          </div>
          <button class="vc-deploy-adjust" type="button" data-action="dp-plus">+</button>
        </div>
        <input class="vc-deploy-slider" type="range" min="1" max="10" value="1" data-el="dpSlider" />
        <div class="vc-deploy-limits">
          <span>Tối thiểu: 1 quân</span>
          <span data-el="dpMaxLabel">Tối đa: 1</span>
        </div>
        <div class="vc-deploy-strength" data-el="dpStrength">
          <span data-el="dpStrengthText">Đánh giá lực chiến</span>
          <button class="vc-deploy-recommended" type="button" data-action="dp-recommend">ĐỦ ĐỂ CHIẾM</button>
        </div>
        <div class="vc-deploy-meta" data-el="dpMeta">Thời gian hành quân: 5.0s · Chiếm thành sẽ giảm 1 cấp</div>
        <div class="vc-deploy-actions">
          <button class="vc-deploy-action" type="button" data-action="close-deploy">HỦY</button>
          <button class="vc-deploy-action confirm" type="button" data-action="dp-confirm" data-el="dpConfirmBtn">ĐIỀU QUÂN</button>
        </div>
      </div>
    </div>

    <!-- Scoreboard Modal -->
    <div class="vc-scoreboard" data-el="scoreboardModal">
      <div class="vc-scorecard">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <b>BẢNG XẾP HẠNG VP</b>
          <button class="vc-scoreclose" type="button" data-action="close-scoreboard">ĐÓNG</button>
        </div>
        <div data-el="scoreboardList"></div>
      </div>
    </div>

    <!-- Capital Unprotect Confirm -->
    <div class="vc-capital-confirm" data-el="capitalModal">
      <div class="vc-capital-card">
        <b>🛡️ BỎ BẢO HỘ THÀNH CHÍNH?</b>
        <span style="font-size:12px;color:#cbd5e1;">Sau khi xác nhận, các phe địch có thể đánh chiếm thành MAIN của bạn.</span>
        <div class="vc-capital-buttons">
          <button type="button" data-action="close-capital-confirm">GIỮ BẢO HỘ</button>
          <button class="danger" type="button" data-action="confirm-unprotect">BỎ BẢO HỘ</button>
        </div>
      </div>
    </div>

    <!-- Restart Confirm -->
    <div class="vc-restart-confirm" data-el="restartModal">
      <div class="vc-capital-card">
        <b>🔄 TẢI LẠI VÁN MỚI?</b>
        <span style="font-size:12px;color:#cbd5e1;">Toàn bộ tiến trình ván hiện tại sẽ được đặt lại từ đầu.</span>
        <div class="vc-capital-buttons">
          <button type="button" data-action="close-restart">TIẾP TỤC CHƠI</button>
          <button class="danger" type="button" data-action="confirm-restart">🔄 TẢI LẠI</button>
        </div>
      </div>
    </div>

    <!-- City Interior -->
    <div class="vc-city-interior" data-el="interiorOverlay">
      <div class="vc-interior-head">
        <button class="vc-city-back" type="button" data-action="close-interior">← Bản đồ</button>
        <div class="vc-interior-title">
          <b data-el="inTitle">Thành trì</b>
          <span data-el="inSubtitle">Cấp 1</span>
        </div>
        <div class="vc-interior-resources">
          <span>💰 <b data-el="inGold">0</b></span>
          <span>🪵 <b data-el="inWood">0</b></span>
          <span>🍖 <b data-el="inFood">0</b></span>
        </div>
      </div>
      <div class="vc-city-buildings">
        <div class="vc-building-card">
          <div class="icon">⚔️</div>
          <b data-el="inBarracksTitle">Trại lính C1</b>
          <div class="vc-building-bonus" data-el="inBarracksBonus">Hồi quân +2.0/s</div>
          <small data-el="inBarracksDesc">Tăng trần quân và tốc độ hồi quân</small>
          <button class="vc-building-upgrade" type="button" data-action="upgrade-barracks" data-el="inBarracksBtn">Nâng cấp</button>
        </div>
        <div class="vc-building-card">
          <div class="icon">🌾</div>
          <b data-el="inFarmTitle">Ruộng lúa C0</b>
          <div class="vc-building-bonus" data-el="inFarmBonus">+0% sản lượng</div>
          <small>Tăng kho vàng và giảm thời gian farm</small>
          <button class="vc-building-upgrade" type="button" data-action="upgrade-farm" data-el="inFarmBtn">Nâng cấp</button>
        </div>
        <div class="vc-building-card">
          <div class="icon">🐄</div>
          <b data-el="inPastureTitle">Chăn nuôi C0</b>
          <div class="vc-building-bonus" data-el="inPastureBonus">+0% thịt</div>
          <small>Tăng sản lượng thịt săn bắn</small>
          <button class="vc-building-upgrade" type="button" data-action="upgrade-pasture" data-el="inPastureBtn">Nâng cấp</button>
        </div>
      </div>
      <div class="vc-supply-panel">
        <div class="vc-supply-head"><b>CỬ LÍNH ĐI FARM TÀI NGUYÊN</b><span data-el="inCrewAvail">Sẵn sàng: 0 lính</span></div>
        <div class="vc-supply-qty-top">
          <span>Số lính mỗi đội</span>
          <div class="vc-supply-qty-controls">
            <button class="vc-qty-btn" type="button" data-action="qty-minus">−</button>
            <span class="vc-qty-val" data-el="inQtyVal">5</span>
            <button class="vc-qty-btn" type="button" data-action="qty-plus">+</button>
          </div>
        </div>
        <div class="vc-actions">
          <button class="vc-action wood" type="button" data-action="farm-wood"><b>🪵 Đốn gỗ</b><span>+Gỗ</span></button>
          <button class="vc-action food" type="button" data-action="farm-food"><b>🍖 Săn bắn</b><span>+Thịt</span></button>
          <button class="vc-action farm" type="button" data-action="farm-rice"><b>🌾 Làm rẫy</b><span>+Vàng & Thịt</span></button>
        </div>
      </div>
      <div class="vc-interior-status" data-el="inStatus"></div>
    </div>

    <!-- Victory / Defeat Overlay -->
    <div class="vc-victory" data-el="victoryOverlay">
      <div class="vc-victorycard">
        <b data-el="victoryTitle">CHIẾN THẮNG!</b>
        <span data-el="victoryDesc">Bạn đã thống nhất thiên hạ.</span>
        <button class="vc-victory-restart" type="button" data-action="confirm-restart">🔄 TẢI LẠI VÁN MỚI</button>
      </div>
    </div>
  `;
  root.appendChild(hud);

  const el = {};
  hud.querySelectorAll('[data-el]').forEach((node) => {
    el[node.getAttribute('data-el')] = node;
  });

  function showToast(title, desc = '', isLose = false, icon = '⚔️') {
    el.toastTitle.textContent = title;
    el.toastDesc.textContent = desc;
    el.toastIcon.textContent = icon;
    el.battleToast.classList.toggle('lose', isLose);
    el.battleToast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.battleToast.classList.remove('show'), 3200);
  }

  function getCityById(id) {
    return state.territories.find((c) => c.id === id) || null;
  }

  function isCityIntelVisible(city) {
    if (!city) return false;
    if (city.owner === PLAYER_FACTION || city.owner === 'neutral') return true;
    const expiry = localScoutExpiry.get(city.id) || 0;
    return expiry > Date.now();
  }

  function getScoutRemainingSeconds(city) {
    const expiry = localScoutExpiry.get(city?.id) || 0;
    return Math.max(0, Math.ceil((expiry - Date.now()) / 1000));
  }

  function focusCity(cityId) {
    const city = getCityById(cityId);
    if (!city) return;
    const wp = worldPosition(city);
    cameraTarget.x = wp.x;
    cameraTarget.z = wp.z;
    clampCameraTarget();
  }

  function setAttackMode(sourceId) {
    const src = getCityById(sourceId);
    if (!src || src.owner !== PLAYER_FACTION) {
      showToast('Chưa chọn thành của bạn', 'Hãy chọn một thành thuộc phe ta để xuất quân.', true, '⚠️');
      return;
    }
    if (Math.floor(src.units) <= 1) {
      showToast('Không đủ quân', `${src.name} cần ít nhất 2 lính để xuất quân.`, true, '⚠️');
      return;
    }
    attackModeSourceId = src.id;
    sound.unlock();
    sound.playMarchHorn();
    el.attackBannerText.textContent = `⚔️ Xuất quân từ ${src.name}: Chạm thành địch để đánh · thành ta để chi viện`;
    el.attackBanner.classList.add('show');
    el.bottomBar.classList.add('attacking');
    el.cityModal.classList.remove('show');
  }

  function clearAttackMode() {
    attackModeSourceId = null;
    el.attackBanner.classList.remove('show');
    el.bottomBar.classList.remove('attacking');
  }

  function openCityModal(cityId) {
    selectedCityId = cityId;
    const city = getCityById(cityId);
    if (!city) return;
    refreshCityModal(city);
    el.cityModal.classList.add('show');
  }

  function refreshCityModal(city) {
    if (!city) return;
    const isAlly = city.owner === PLAYER_FACTION;
    const isProtected = isProtectedCapital(state, city);
    const isMain = isMainCity(state, city);
    const intel = isCityIntelVisible(city);
    const troopCap = getCityTroopCap(city);
    const regen = getCityTroopRegenRate(city, state.resources.food > 0);
    const defPct = Math.round(getDefenseBonus(city.level) * 100);
    const unitsVal = Math.floor(city.units || 0);
    const guardVal = Math.floor(city.guardUnits || 0);
    const defPower = Math.round((unitsVal + guardVal) * (1 + getDefenseBonus(city.level)));

    el.cmBadge.textContent = isMain ? `${ownerLabel(city.owner)} · 👑 MAIN` : ownerLabel(city.owner);
    el.cmBadge.style.background = ownerColor(city.owner, config);
    el.cmBadge.style.color = '#0f172a';
    el.cmTitle.textContent = city.name || city.id;
    el.cmLevel.textContent = `Cấp ${city.level || 1}`;
    el.cmGoldCap.textContent = `Kho: ${getCityGoldCap(city)}`;
    el.cmUnits.textContent = intel ? `${unitsVal}/${troopCap}` : `???/${troopCap}`;
    el.cmRegen.textContent = isAlly ? `+${regen.toFixed(1)}/s` : 'Quân địch';
    el.cmDef.textContent = `+${defPct}%`;
    el.cmPower.textContent = intel ? `Lực thủ: ${defPower}` : 'Chưa dò thám';

    if (isProtected && !isAlly) {
      el.cmIntel.textContent = '👑 Thành MAIN đang được bảo hộ! Hãy chiếm hết thành phụ của phe này trước.';
      el.cmIntel.classList.add('visible');
      el.cmIntel.classList.remove('revealed');
    } else if (!intel) {
      el.cmIntel.textContent = 'Chưa có thông tin quân số. Hãy cử trinh sát dò thám.';
      el.cmIntel.classList.add('visible');
      el.cmIntel.classList.remove('revealed');
    } else if (!isAlly && getScoutRemainingSeconds(city) > 0) {
      el.cmIntel.textContent = `Đã dò thám (${getScoutRemainingSeconds(city)}s còn lại).`;
      el.cmIntel.classList.add('visible', 'revealed');
    } else {
      el.cmIntel.classList.remove('visible');
    }

    el.cmGuardBox.style.display = isAlly ? 'flex' : 'none';
    el.cmGuardInfo.textContent = `Đang tuần tra: ${guardVal} · Trong trại: ${unitsVal}`;

    el.cmAttackBtn.style.display = isAlly ? 'flex' : 'none';
    el.cmAttackBtn.disabled = unitsVal <= 1;
    el.cmScoutBtn.style.display = isAlly ? 'none' : 'flex';
    el.cmGatherBtn.style.display = isAlly ? 'flex' : 'none';
    el.cmUpgradeBtn.style.display = isAlly ? 'flex' : 'none';
    el.cmEnterBtn.style.display = isAlly ? 'flex' : 'none';

    const uGold = getUpgradeCost(city.level);
    const uWood = getUpgradeWoodCost(city.level);
    el.cmUpgradeCost.textContent = `${uGold}V + ${uWood}🪵`;
    el.cmUpgradeBtn.disabled = (city.level || 1) >= MAX_CITY_LEVEL || state.resources.gold < uGold || state.resources.wood < uWood;
  }

  function openDeployModal(sourceId, targetId) {
    const src = getCityById(sourceId);
    const tgt = getCityById(targetId);
    if (!src || !tgt || src.id === tgt.id) return;
    if (src.owner !== PLAYER_FACTION) return;
    const maxTroops = Math.max(1, Math.floor(src.units || 0) - 1);
    if (Math.floor(src.units || 0) <= 1) {
      showToast('Không đủ quân', `${src.name} cần giữ lại ít nhất 1 lính thủ thành.`, true, '⚠️');
      return;
    }
    const isAttack = tgt.owner !== PLAYER_FACTION;
    if (isAttack && isProtectedCapital(state, tgt)) {
      showToast('Thành MAIN được bảo hộ', 'Hãy chiếm các thành phụ của phe địch trước khi công thành chính.', true, '👑');
      return;
    }

    pendingDeploy = { sourceId: src.id, targetId: tgt.id, isAttack };
    el.dpTitle.textContent = isAttack ? `⚔️ Đánh ${tgt.name}` : `🛡️ Chi viện ${tgt.name}`;
    el.dpSlider.min = '1';
    el.dpSlider.max = String(maxTroops);
    const defaultVal = Math.max(1, Math.floor(maxTroops * 0.6));
    el.dpSlider.value = String(defaultVal);
    el.dpMaxLabel.textContent = `Tối đa: ${maxTroops}`;
    el.dpConfirmBtn.textContent = isAttack ? 'XUẤT QUÂN ĐÁNH' : 'CHUYỂN QUÂN';
    updateDeployStrength();
    el.deployModal.classList.add('show');
    el.cityModal.classList.remove('show');
  }

  function updateDeployStrength() {
    if (!pendingDeploy) return;
    const src = getCityById(pendingDeploy.sourceId);
    const tgt = getCityById(pendingDeploy.targetId);
    if (!src || !tgt) return;
    const count = Math.max(1, Math.floor(Number(el.dpSlider.value) || 1));
    el.dpCount.textContent = String(count);
    const duration = computeMarchDuration(src, tgt);
    if (!pendingDeploy.isAttack) {
      el.dpStrength.className = 'vc-deploy-strength can-capture';
      el.dpStrengthText.textContent = `Chi viện +${count} quân cho ${tgt.name}`;
      el.dpMeta.textContent = `Thời gian di chuyển: ${duration}s`;
      return;
    }
    const atkPower = count * getAttackMultiplier(src.level);
    const defUnits = (tgt.units || 0) + (tgt.guardUnits || 0);
    const defPower = defUnits * (1 + getDefenseBonus(tgt.level));
    const canCapture = atkPower > defPower;
    el.dpStrength.className = `vc-deploy-strength ${canCapture ? 'can-capture' : 'cannot-capture'}`;
    el.dpStrengthText.textContent = isCityIntelVisible(tgt)
      ? (canCapture ? `ĐỦ SỨC CHIẾM (${Math.round(atkPower)} vs ${Math.round(defPower)})` : `CHƯA ĐỦ (${Math.round(atkPower)} vs ${Math.round(defPower)})`)
      : `Lực công: ${Math.round(atkPower)} (chưa rõ địch)`;
    el.dpMeta.textContent = `Hành quân: ${duration}s · Khi chiếm, thành giảm 1 cấp`;
  }

  function launchMarch(sourceId, targetId, troopCount) {
    const src = getCityById(sourceId);
    const tgt = getCityById(targetId);
    if (!src || !tgt || troopCount < 1) return;
    const available = Math.max(0, Math.floor(src.units || 0) - 1);
    const troops = Math.min(available, Math.floor(troopCount));
    if (troops < 1) return;

    src.units = Math.max(1, (src.units || 0) - troops);
    const duration = computeMarchDuration(src, tgt);
    state.marches.push({
      id: `march_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      factionId: src.owner,
      sourceId: src.id,
      targetId: tgt.id,
      troops,
      atkMult: getAttackMultiplier(src.level),
      elapsed: 0,
      duration
    });

    sound.unlock();
    sound.playMarchHorn();
    clearAttackMode();
    showToast(
      tgt.owner === src.owner ? 'Đang chuyển quân' : 'Đang xuất quân tấn công',
      `${troops} quân từ ${src.name} → ${tgt.name} (${duration}s)`,
      false,
      tgt.owner === src.owner ? '🛡️' : '⚔️'
    );
  }

  function resolveMarchArrival(march) {
    const tgt = getCityById(march.targetId);
    if (!tgt) return;

    if (tgt.owner === march.factionId) {
      tgt.units = Math.min(getCityTroopCap(tgt), (tgt.units || 0) + march.troops);
      if (march.factionId === PLAYER_FACTION) {
        showToast('Chi viện hoàn tất', `+${march.troops} quân đã vào ${tgt.name}`, false, '🛡️');
      }
      return;
    }

    const atkPower = march.troops * (march.atkMult || 1);
    const defUnits = (tgt.units || 0) + (tgt.guardUnits || 0);
    const defMult = 1 + getDefenseBonus(tgt.level);
    const defPower = defUnits * defMult;
    sound.playBattleClash();

    if (atkPower > defPower) {
      const remaining = Math.max(1, Math.round((atkPower - defPower) / (march.atkMult || 1)));
      tgt.owner = march.factionId;
      tgt.units = remaining;
      tgt.guardUnits = 0;
      // Drop city level by 1 upon capture (minimum Lv1)
      tgt.level = Math.max(1, (tgt.level || 1) - 1);
      updateTerritoryRegionOwner(regions, tgt.id, tgt.owner, ownerColor(tgt.owner, config));

      if (march.factionId === PLAYER_FACTION) {
        sound.playVictoryFanfare();
        showToast(`CHIẾM ĐƯỢC ${tgt.name}!`, `Còn ${remaining} quân · Thành hạ xuống Cấp ${tgt.level}`, false, '🏆');
      } else {
        showToast(`MẤT THÀNH ${tgt.name}!`, `Phe ${BOT_LABELS[march.factionId] || march.factionId} đã chiếm thành`, true, '🔥');
      }
      checkVictoryState();
    } else {
      const survivors = Math.max(0, Math.round((defPower - atkPower) / defMult));
      tgt.units = survivors;
      tgt.guardUnits = 0;
      if (march.factionId === PLAYER_FACTION) {
        sound.playDefeatHorn();
        showToast(`CÔNG ${tgt.name} THẤT BẠI`, `Địch còn ${survivors} quân thủ thành`, true, '⚔️');
      }
    }
  }

  function checkVictoryState() {
    const playerCities = getFactionCount(state, PLAYER_FACTION);
    const enemyCities = state.territories.filter((c) => c.owner !== PLAYER_FACTION && c.owner !== 'neutral').length;
    if (playerCities === 0 && !state.winner) {
      state.winner = 'enemy';
      el.victoryTitle.textContent = 'THẤT BẠI!';
      el.victoryDesc.textContent = 'Bạn đã mất toàn bộ thành trì.';
      el.victoryOverlay.classList.add('show');
    } else if (enemyCities === 0 && playerCities > 0 && !state.winner) {
      state.winner = PLAYER_FACTION;
      el.victoryTitle.textContent = 'ĐẠI THẮNG!';
      el.victoryDesc.textContent = 'Bạn đã thống nhất toàn bộ bản đồ!';
      el.victoryOverlay.classList.add('show');
    }
  }

  function dispatchWorkerTeam(type) {
    const city = getCityById(interiorCityId || selectedCityId);
    if (!city || city.owner !== PLAYER_FACTION) return;
    const avail = Math.max(0, Math.floor(city.units || 0) - MIN_GARRISON_KEEP);
    const sendCount = Math.min(avail, workerQty);
    if (sendCount < 1) {
      el.inStatus.textContent = `Cần giữ lại tối thiểu ${MIN_GARRISON_KEEP} lính trong thành.`;
      return;
    }
    const matchingSite = state.resourceSites.find((s) => s.type === type) || state.resourceSites[0];
    const targetSiteId = matchingSite?.id || city.id;
    city.units -= sendCount;
    const reducePct = getFarmTimeReductionPercent(city.farmLevel || 0);
    const duration = Math.max(2.5, 6.0 * (1 - reducePct / 100));
    state.workerTeams.push({
      id: `wt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      factionId: PLAYER_FACTION,
      cityId: city.id,
      siteId: targetSiteId,
      type,
      workers: sendCount,
      elapsed: 0,
      duration
    });
    el.inStatus.textContent = `Đã cử ${sendCount} lính đi ${type === 'wood' ? 'đốn gỗ' : type === 'food' ? 'săn bắn' : 'làm rẫy'} (${duration.toFixed(1)}s).`;
    refreshInterior();
  }

  function refreshInterior() {
    const city = getCityById(interiorCityId);
    if (!city) return;
    el.inTitle.textContent = city.name || city.id;
    el.inSubtitle.textContent = `Cấp ${city.level || 1} · Quân: ${Math.floor(city.units || 0)}/${getCityTroopCap(city)}`;
    el.inGold.textContent = Math.floor(state.resources.gold || 0);
    el.inWood.textContent = Math.floor(state.resources.wood || 0);
    el.inFood.textContent = Math.floor(state.resources.food || 0);
    el.inQtyVal.textContent = String(workerQty);
    el.inCrewAvail.textContent = `Sẵn sàng: ${Math.max(0, Math.floor(city.units || 0) - MIN_GARRISON_KEEP)} lính`;

    const bInfo = getCityBuildingInfo(city, 'barracks');
    el.inBarracksTitle.textContent = `Trại lính C${bInfo.level}`;
    el.inBarracksBonus.textContent = `Hồi quân +${getCityTroopRegenRate(city, state.resources.food > 0).toFixed(1)}/s`;
    el.inBarracksBtn.textContent = bInfo.maxed ? 'Tối đa' : `Nâng (${bInfo.goldCost}V · ${bInfo.woodCost}🪵)`;
    el.inBarracksBtn.disabled = bInfo.maxed || state.resources.gold < bInfo.goldCost || state.resources.wood < bInfo.woodCost;

    const fTier = getFarmTierConfig(city.farmLevel || 0);
    el.inFarmTitle.textContent = `Ruộng lúa C${city.farmLevel || 0}`;
    el.inFarmBonus.textContent = `+${getFarmBonusPercent(city.farmLevel || 0)}% sản lượng`;
    el.inFarmBtn.textContent = !fTier ? 'Tối đa' : `Nâng (${fTier.gold}V · ${fTier.wood}🪵)`;
    el.inFarmBtn.disabled = !fTier || state.resources.gold < fTier.gold || state.resources.wood < fTier.wood;

    const pInfo = getCityBuildingInfo(city, 'pasture');
    el.inPastureTitle.textContent = `Chăn nuôi C${pInfo.level}`;
    el.inPastureBonus.textContent = `+${getPastureBonusPercent(pInfo.level)}% thịt`;
    el.inPastureBtn.textContent = pInfo.maxed ? 'Tối đa' : `Nâng (${pInfo.goldCost}V · ${pInfo.woodCost}🪵)`;
    el.inPastureBtn.disabled = pInfo.maxed || state.resources.gold < pInfo.goldCost || state.resources.wood < pInfo.woodCost;
  }

  function openScoreboard() {
    const factions = [PLAYER_FACTION, ...BOT_FACTIONS].map((f) => ({
      id: f,
      name: f === PLAYER_FACTION ? 'Bạn' : BOT_LABELS[f] || f,
      color: ownerColor(f, config),
      vp: getFactionVP(state, f),
      cities: getFactionCount(state, f)
    })).sort((a, b) => b.vp - a.vp);
    el.scoreboardList.innerHTML = factions.map((f, idx) => `
      <div class="vc-score-row">
        <span>#${idx + 1}</span>
        <span class="vc-score-dot" style="background:${f.color}"></span>
        <span class="vc-score-name">${f.name} (${f.cities} thành)</span>
        <span class="vc-score-vp">${f.vp} VP</span>
      </div>
    `).join('');
    el.scoreboardModal.classList.add('show');
  }

  function restartGame() {
    el.restartModal.classList.remove('show');
    el.victoryOverlay.classList.remove('show');
    if (typeof handlers.onRestart === 'function') {
      handlers.onRestart();
      return;
    }
    window.location.reload();
  }

  // ---------- HUD Button Events ----------
  hud.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    const activeCity = getCityById(selectedCityId);

    switch (action) {
      case 'home': {
        const homeCity = state.territories.find((c) => c.owner === PLAYER_FACTION && isMainCity(state, c))
          || state.territories.find((c) => c.owner === PLAYER_FACTION);
        if (homeCity) {
          selectedCityId = homeCity.id;
          focusCity(homeCity.id);
        }
        break;
      }
      case 'open-restart':
        el.restartModal.classList.add('show');
        break;
      case 'close-restart':
        el.restartModal.classList.remove('show');
        break;
      case 'confirm-restart':
        restartGame();
        break;
      case 'open-scoreboard':
        openScoreboard();
        break;
      case 'close-scoreboard':
        el.scoreboardModal.classList.remove('show');
        break;
      case 'open-capital-confirm':
        el.capitalModal.classList.add('show');
        break;
      case 'close-capital-confirm':
        el.capitalModal.classList.remove('show');
        break;
      case 'confirm-unprotect':
        state.capitalProtected = false;
        el.capitalModal.classList.remove('show');
        showToast('Đã bỏ bảo hộ thành MAIN', 'Các phe địch giờ có thể công thành chính của bạn.', true, '👑');
        break;
      case 'cancel-attack':
        clearAttackMode();
        break;
      case 'close-city-modal':
        el.cityModal.classList.remove('show');
        break;
      case 'cm-attack':
        if (activeCity) setAttackMode(activeCity.id);
        break;
      case 'cm-scout': {
        if (!activeCity) break;
        if (state.resources.gold < 15 || state.resources.food < 20) {
          showToast('Thiếu tài nguyên', 'Dò thám cần 15 Vàng + 20 Thịt.', true, '👁️');
          break;
        }
        state.resources.gold -= 15;
        state.resources.food -= 20;
        localScoutExpiry.set(activeCity.id, Date.now() + 45000);
        showToast('Dò thám thành công', `Đã soi rõ quân số tại ${activeCity.name} trong 45s.`, false, '👁️');
        refreshCityModal(activeCity);
        break;
      }
      case 'cm-gather': {
        if (!activeCity || activeCity.owner !== PLAYER_FACTION) break;
        let sent = 0;
        for (const ally of state.territories) {
          if (ally.owner === PLAYER_FACTION && ally.id !== activeCity.id && Math.floor(ally.units || 0) > 2) {
            const amount = Math.floor(ally.units * 0.5);
            if (amount > 0) {
              launchMarch(ally.id, activeCity.id, amount);
              sent += 1;
            }
          }
        }
        if (sent === 0) showToast('Không có thành chi viện', 'Cần ít nhất 1 thành đồng minh khác có >2 quân.', true, '🧲');
        el.cityModal.classList.remove('show');
        break;
      }
      case 'cm-upgrade': {
        if (!activeCity || activeCity.owner !== PLAYER_FACTION) break;
        const gCost = getUpgradeCost(activeCity.level);
        const wCost = getUpgradeWoodCost(activeCity.level);
        if (state.resources.gold >= gCost && state.resources.wood >= wCost && (activeCity.level || 1) < MAX_CITY_LEVEL) {
          state.resources.gold -= gCost;
          state.resources.wood -= wCost;
          activeCity.level = (activeCity.level || 1) + 1;
          rebuildCityFortress(activeCity);
          showToast(`Nâng cấp ${activeCity.name}`, `Đã đạt Cấp ${activeCity.level}!`, false, '⬆️');
          refreshCityModal(activeCity);
        }
        break;
      }
      case 'guard-out':
        if (activeCity && activeCity.owner === PLAYER_FACTION && Math.floor(activeCity.units || 0) > 1) {
          activeCity.units -= 1;
          activeCity.guardUnits = (activeCity.guardUnits || 0) + 1;
          refreshCityModal(activeCity);
        }
        break;
      case 'guard-in':
        if (activeCity && activeCity.owner === PLAYER_FACTION && Math.floor(activeCity.guardUnits || 0) > 0) {
          activeCity.guardUnits -= 1;
          activeCity.units = (activeCity.units || 0) + 1;
          refreshCityModal(activeCity);
        }
        break;
      case 'enter-city': {
        const target = activeCity?.owner === PLAYER_FACTION
          ? activeCity
          : state.territories.find((c) => c.owner === PLAYER_FACTION);
        if (target) {
          interiorCityId = target.id;
          el.cityModal.classList.remove('show');
          el.interiorOverlay.classList.add('show');
          refreshInterior();
        }
        break;
      }
      case 'close-interior':
        el.interiorOverlay.classList.remove('show');
        interiorCityId = null;
        break;
      case 'upgrade-barracks': {
        const c = getCityById(interiorCityId);
        const info = getCityBuildingInfo(c, 'barracks');
        if (c && !info.maxed && state.resources.gold >= info.goldCost && state.resources.wood >= info.woodCost) {
          state.resources.gold -= info.goldCost;
          state.resources.wood -= info.woodCost;
          c.barracksLevel = (c.barracksLevel || 1) + 1;
          refreshInterior();
        }
        break;
      }
      case 'upgrade-farm': {
        const c = getCityById(interiorCityId);
        const tier = getFarmTierConfig(c?.farmLevel || 0);
        if (c && tier && state.resources.gold >= tier.gold && state.resources.wood >= tier.wood) {
          state.resources.gold -= tier.gold;
          state.resources.wood -= tier.wood;
          c.farmLevel = tier.level;
          refreshInterior();
        }
        break;
      }
      case 'upgrade-pasture': {
        const c = getCityById(interiorCityId);
        const info = getCityBuildingInfo(c, 'pasture');
        if (c && !info.maxed && state.resources.gold >= info.goldCost && state.resources.wood >= info.woodCost) {
          state.resources.gold -= info.goldCost;
          state.resources.wood -= info.woodCost;
          c.pastureLevel = (c.pastureLevel || 0) + 1;
          refreshInterior();
        }
        break;
      }
      case 'qty-minus':
        workerQty = Math.max(1, workerQty - 1);
        refreshInterior();
        break;
      case 'qty-plus':
        workerQty = Math.min(20, workerQty + 1);
        refreshInterior();
        break;
      case 'farm-wood':
        dispatchWorkerTeam('wood');
        break;
      case 'farm-food':
        dispatchWorkerTeam('food');
        break;
      case 'farm-rice':
        dispatchWorkerTeam('rice');
        break;
      case 'close-deploy':
        pendingDeploy = null;
        el.deployModal.classList.remove('show');
        break;
      case 'dp-minus':
        el.dpSlider.value = String(Math.max(1, Number(el.dpSlider.value) - 1));
        updateDeployStrength();
        break;
      case 'dp-plus':
        el.dpSlider.value = String(Math.min(Number(el.dpSlider.max), Number(el.dpSlider.value) + 1));
        updateDeployStrength();
        break;
      case 'dp-recommend': {
        if (!pendingDeploy) break;
        const src = getCityById(pendingDeploy.sourceId);
        const tgt = getCityById(pendingDeploy.targetId);
        if (!src || !tgt) break;
        const needed = Math.ceil(((tgt.units || 0) + (tgt.guardUnits || 0)) * (1 + getDefenseBonus(tgt.level)) / getAttackMultiplier(src.level)) + 2;
        const clamped = Math.max(1, Math.min(Number(el.dpSlider.max), needed));
        el.dpSlider.value = String(clamped);
        updateDeployStrength();
        break;
      }
      case 'dp-confirm':
        if (pendingDeploy) {
          launchMarch(pendingDeploy.sourceId, pendingDeploy.targetId, Number(el.dpSlider.value));
          pendingDeploy = null;
          el.deployModal.classList.remove('show');
        }
        break;
    }
  });

  el.dpSlider.addEventListener('input', updateDeployStrength);

  // ---------- Pointer & Million Lords Drag-Arrow Interaction ----------
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();

  let draggingPan = false;
  let dragArrowSourceId = null;
  let pointerDownX = 0;
  let pointerDownY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let movedDistance = 0;
  let activePinchDist = null;
  const activeTouches = new Map();

  function setRayFromClient(clientX, clientY) {
    const rect = canvasRenderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    return raycaster.ray.intersectPlane(groundPlane, hitPoint);
  }

  function findCityNearPoint(x, z, radius = 2.0) {
    let best = null;
    let bestDist = radius;
    for (const city of state.territories) {
      const wp = positionsMap.get(city.id);
      if (!wp) continue;
      const d = Math.hypot(wp.x - x, wp.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = city;
      }
    }
    return best;
  }

  function updateArrowVisual(srcCity, targetX, targetZ, isAllyTarget) {
    if (!srcCity) {
      arrowLine.visible = false;
      arrowHead.visible = false;
      return;
    }
    const sp = positionsMap.get(srcCity.id);
    if (!sp) return;
    const dx = targetX - sp.x;
    const dz = targetZ - sp.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.8) {
      arrowLine.visible = false;
      arrowHead.visible = false;
      return;
    }
    const col = isAllyTarget ? '#34d399' : '#ff7675';
    arrowLineMat.color.set(col);
    arrowHeadMat.color.set(col);
    const pos = arrowLineGeo.attributes.position;
    pos.setXYZ(0, sp.x, 0.36, sp.z);
    pos.setXYZ(1, targetX, 0.36, targetZ);
    pos.needsUpdate = true;
    arrowHead.position.set(targetX, 0.36, targetZ);
    arrowHead.rotation.y = Math.atan2(dx, dz);
    arrowLine.visible = true;
    arrowHead.visible = true;
  }

  const canvasEl = canvasRenderer.domElement;

  canvasEl.addEventListener('pointerdown', (ev) => {
    sound.unlock();
    activeTouches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (activeTouches.size === 2) {
      const pts = Array.from(activeTouches.values());
      activePinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      draggingPan = false;
      dragArrowSourceId = null;
      arrowLine.visible = false;
      arrowHead.visible = false;
      return;
    }
    pointerDownX = ev.clientX;
    pointerDownY = ev.clientY;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
    movedDistance = 0;

    if (setRayFromClient(ev.clientX, ev.clientY)) {
      const hitCity = findCityNearPoint(hitPoint.x, hitPoint.z, 1.9);
      if (hitCity && hitCity.owner === PLAYER_FACTION && Math.floor(hitCity.units || 0) > 1 && !attackModeSourceId) {
        dragArrowSourceId = hitCity.id;
        return;
      }
    }
    draggingPan = true;
  });

  window.addEventListener('pointermove', (ev) => {
    if (activeTouches.has(ev.pointerId)) {
      activeTouches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    }
    if (activeTouches.size === 2) {
      const pts = Array.from(activeTouches.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (activePinchDist && dist > 10) {
        const factor = activePinchDist / dist;
        viewHeight = Math.max(MIN_VIEW_HEIGHT, Math.min(MAX_VIEW_HEIGHT, viewHeight * factor));
        updateFrustum();
        clampCameraTarget();
      }
      activePinchDist = dist;
      return;
    }

    const dx = ev.clientX - lastPointerX;
    const dy = ev.clientY - lastPointerY;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
    movedDistance += Math.hypot(dx, dy);

    if (dragArrowSourceId) {
      if (setRayFromClient(ev.clientX, ev.clientY)) {
        const hoverCity = findCityNearPoint(hitPoint.x, hitPoint.z, 2.2);
        const tx = hoverCity ? positionsMap.get(hoverCity.id).x : hitPoint.x;
        const tz = hoverCity ? positionsMap.get(hoverCity.id).z : hitPoint.z;
        updateArrowVisual(getCityById(dragArrowSourceId), tx, tz, hoverCity?.owner === PLAYER_FACTION);
      }
      return;
    }

    if (draggingPan) {
      const rect = canvasEl.getBoundingClientRect();
      const worldPerPxX = (camera.right - camera.left) / Math.max(1, rect.width);
      const worldPerPxZ = (camera.top - camera.bottom) / Math.max(1, rect.height) * 1.15;
      cameraTarget.x -= dx * worldPerPxX;
      cameraTarget.z -= dy * worldPerPxZ;
      clampCameraTarget();
    }
  });

  window.addEventListener('pointerup', (ev) => {
    activeTouches.delete(ev.pointerId);
    if (activeTouches.size < 2) activePinchDist = null;

    if (dragArrowSourceId) {
      const srcId = dragArrowSourceId;
      dragArrowSourceId = null;
      arrowLine.visible = false;
      arrowHead.visible = false;

      if (movedDistance > 16 && setRayFromClient(ev.clientX, ev.clientY)) {
        const targetCity = findCityNearPoint(hitPoint.x, hitPoint.z, 2.4);
        if (targetCity && targetCity.id !== srcId) {
          openDeployModal(srcId, targetCity.id);
          return;
        }
      }
      // Short click on own city
      if (movedDistance <= 12) {
        if (attackModeSourceId && attackModeSourceId !== srcId) {
          openDeployModal(attackModeSourceId, srcId);
        } else {
          openCityModal(srcId);
        }
      }
      return;
    }

    draggingPan = false;
    if (movedDistance <= 12 && ev.target === canvasEl && setRayFromClient(ev.clientX, ev.clientY)) {
      const clickedCity = findCityNearPoint(hitPoint.x, hitPoint.z, 2.1);
      if (!clickedCity) return;
      if (attackModeSourceId) {
        if (clickedCity.id === attackModeSourceId) {
          clearAttackMode();
        } else {
          openDeployModal(attackModeSourceId, clickedCity.id);
        }
      } else {
        openCityModal(clickedCity.id);
      }
    }
  });

  canvasEl.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const factor = ev.deltaY > 0 ? 1.09 : 0.92;
    viewHeight = Math.max(MIN_VIEW_HEIGHT, Math.min(MAX_VIEW_HEIGHT, viewHeight * factor));
    updateFrustum();
    clampCameraTarget();
  }, { passive: false });

  // ---------- Visual Sync Functions ----------
  function rebuildCityFortress(city) {
    const entry = cityVisuals.get(city.id);
    if (!entry) return;
    entry.group.remove(entry.fortress);
    disposeObjectTree(entry.fortress);
    const fortress = createFortress(THREE, city.owner, config, city.level, sharedMats, getFlagMaterial(city.owner));
    entry.fortress = fortress;
    entry.group.add(fortress);
  }

  function syncCityVisuals() {
    for (const city of state.territories) {
      let entry = cityVisuals.get(city.id);
      const pos = positionsMap.get(city.id) || worldPosition(city);

      if (!entry) {
        const group = new THREE.Group();
        group.position.set(pos.x, -0.1, pos.z);

        const shadow = new THREE.Mesh(contactShadow.geometry, contactShadow.material);
        shadow.rotation.x = -Math.PI / 2;
        shadow.scale.setScalar(1.05);
        shadow.position.y = 0.01;
        group.add(shadow);

        const blend = new THREE.Mesh(contactShadow.geometry, groundBlendMat);
        blend.rotation.x = -Math.PI / 2;
        blend.scale.setScalar(1.25);
        blend.position.y = 0.005;
        group.add(blend);

        const fortress = createFortress(THREE, city.owner, config, city.level, sharedMats, getFlagMaterial(city.owner));
        group.add(fortress);

        const label = makeRoundedLabel(THREE, 220, 74);
        label.sprite.scale.set(2.45, 0.82, 1);
        label.sprite.position.set(0, 2.05, 0);
        group.add(label.sprite);

        scene.add(group);
        entry = { group, fortress, label, lastOwner: city.owner, lastLevel: city.level, lastText: '' };
        cityVisuals.set(city.id, entry);
      }

      if (entry.lastOwner !== city.owner) {
        entry.lastOwner = city.owner;
        updateTerritoryRegionOwner(regions, city.id, city.owner, ownerColor(city.owner, config));
        const flagMesh = entry.fortress?.userData?.flagMesh;
        if (flagMesh) flagMesh.material = getFlagMaterial(city.owner);
      }
      if (entry.lastLevel !== city.level) {
        entry.lastLevel = city.level;
        rebuildCityFortress(city);
      }

      const isAlly = city.owner === PLAYER_FACTION;
      const isMain = isMainCity(state, city);
      const intel = isCityIntelVisible(city);
      const unitsText = intel ? `${Math.floor(city.units || 0)}/${getCityTroopCap(city)}` : `??? quân`;
      const subtitle = `${unitsText} · C${city.level || 1}`;
      const actionMarker = isMain ? 'capital' : (attackModeSourceId && !isAlly && !isProtectedCapital(state, city) ? 'attackable' : null);
      const key = `${city.name}|${subtitle}|${city.owner}|${actionMarker}`;
      if (entry.lastText !== key) {
        entry.lastText = key;
        paintLabel(entry.label, city.name || city.id, subtitle, ownerColor(city.owner, config), actionMarker, isAlly);
      }
    }

    const sel = getCityById(selectedCityId);
    if (sel) {
      const sp = positionsMap.get(sel.id);
      selectionRing.position.set(sp.x, -0.02, sp.z);
      selectionRingMat.color.set(attackModeSourceId ? '#ff7675' : '#38bdf8');
      selectionRing.visible = true;
    } else {
      selectionRing.visible = false;
    }
  }

  function syncMarchVisuals() {
    const aliveIds = new Set();
    for (const march of state.marches) {
      aliveIds.add(march.id);
      let mesh = marchVisuals.get(march.id);
      if (!mesh) {
        const src = getCityById(march.sourceId);
        mesh = (src?.barracksLevel || 1) >= 3
          ? createHorse(THREE, unitMats, true, src?.barracksLevel || 3, unitGeo, sharedSkinMats)
          : createSoldier(THREE, unitMats, 'spear', src?.barracksLevel || 1, unitGeo, sharedSkinMats);
        mesh.scale.setScalar(0.95);
        scene.add(mesh);
        marchVisuals.set(march.id, mesh);
      }
      const sp = positionsMap.get(march.sourceId);
      const tp = positionsMap.get(march.targetId);
      if (sp && tp) {
        const t = Math.max(0, Math.min(1, march.elapsed / Math.max(0.1, march.duration)));
        const mx = sp.x + (tp.x - sp.x) * t;
        const mz = sp.z + (tp.z - sp.z) * t;
        mesh.position.set(mx, -0.08, mz);
        mesh.rotation.y = Math.atan2(tp.x - sp.x, tp.z - sp.z);
      }
    }
    for (const [id, mesh] of marchVisuals.entries()) {
      if (!aliveIds.has(id)) {
        scene.remove(mesh);
        marchVisuals.delete(id);
      }
    }
  }

  function syncWorkerVisuals() {
    const aliveIds = new Set();
    for (const team of state.workerTeams) {
      aliveIds.add(team.id);
      let mesh = workerVisuals.get(team.id);
      if (!mesh) {
        mesh = createSoldier(THREE, unitMats, 'spear', 1, unitGeo, sharedSkinMats);
        mesh.scale.setScalar(0.68);
        scene.add(mesh);
        workerVisuals.set(team.id, mesh);
      }
      const cp = positionsMap.get(team.cityId);
      const site = state.resourceSites.find((s) => s.id === team.siteId);
      const sp = site ? worldPosition(site) : cp;
      if (cp && sp) {
        const t = Math.max(0, Math.min(1, team.elapsed / Math.max(0.1, team.duration)));
        const outBack = t < 0.5 ? t * 2 : (1 - t) * 2;
        mesh.position.set(cp.x + (sp.x - cp.x) * outBack, -0.09, cp.z + (sp.z - cp.z) * outBack);
      }
    }
    for (const [id, mesh] of workerVisuals.entries()) {
      if (!aliveIds.has(id)) {
        scene.remove(mesh);
        workerVisuals.delete(id);
      }
    }
  }

  function updateHUD() {
    const ownedCities = getFactionCount(state, PLAYER_FACTION);
    const totalTroops = getPlayerTroopCount(state);
    const totalCap = getFactionTotalTroopCap(state, PLAYER_FACTION);
    const goldCap = getFactionTotalGoldCap(state, PLAYER_FACTION);
    const workerCount = state.workerTeams.reduce((s, t) => s + (t.workers || 0), 0);

    el.statCities.textContent = `${ownedCities}/${state.territories.length}`;
    el.statTroops.textContent = `${totalTroops}/${totalCap}`;
    el.statTroopsBox.classList.toggle('warn', totalTroops >= totalCap);
    el.statVp.textContent = String(getFactionVP(state, PLAYER_FACTION));
    el.statGold.textContent = `${Math.floor(state.resources.gold || 0)}/${goldCap}`;
    el.resWood.textContent = String(Math.floor(state.resources.wood || 0));
    el.resFood.textContent = String(Math.floor(state.resources.food || 0));
    el.resWorkers.textContent = String(workerCount);

    const active = getCityById(selectedCityId);
    if (active) {
      const isAlly = active.owner === PLAYER_FACTION;
      const regen = getCityTroopRegenRate(active, state.resources.food > 0);
      el.bottomCityName.textContent = `${active.name || active.id} · Cấp ${active.level || 1}${isMainCity(state, active) ? ' · 👑 MAIN' : ''}`;
      el.bottomCityStats.textContent = isAlly
        ? `${Math.floor(active.units || 0)}/${getCityTroopCap(active)} lính (+${regen.toFixed(1)}/s) · DEF +${Math.round(getDefenseBonus(active.level) * 100)}%`
        : `${ownerLabel(active.owner)} · ${isCityIntelVisible(active) ? `${Math.floor(active.units || 0)} quân` : 'Chưa dò thám'}`;
      el.regenPill.textContent = isAlly
        ? `⚔️ ${active.name}: +${regen.toFixed(1)} lính/s${state.resources.food <= 0 ? ' (Đói: 50%)' : ''}`
        : `⚔️ Hồi quân cơ bản: +2.0 lính/s`;
      el.capitalBtn.classList.toggle('visible', isAlly && isMainCity(state, active) && state.capitalProtected);
    }
    el.enterCityBtn.disabled = ownedCities === 0 || Boolean(state.winner);
  }

  // ---------- Main Animation Loop ----------
  let lastTime = performance.now();
  let animFrameId = 0;
  let hudTimer = 0;
  let disposed = false;

  function stepSimulation(dt) {
    const hasFood = (state.resources.food || 0) > 0;
    const goldCap = getFactionTotalGoldCap(state, PLAYER_FACTION);

    // City troop regeneration & gold income
    for (const city of state.territories) {
      if (!city.owner || city.owner === 'neutral') continue;
      const cap = getCityTroopCap(city);
      const regen = getCityTroopRegenRate(city, city.owner === PLAYER_FACTION ? hasFood : true);
      if ((city.units || 0) < cap) {
        city.units = Math.min(cap, (city.units || 0) + regen * dt);
      }
      if (city.owner === PLAYER_FACTION) {
        state.resources.gold = Math.min(goldCap, (state.resources.gold || 0) + getCityGoldIncomeRate(city) * dt);
      }
    }

    // Advance marches
    for (let i = state.marches.length - 1; i >= 0; i -= 1) {
      const m = state.marches[i];
      m.elapsed += dt;
      if (m.elapsed >= m.duration) {
        state.marches.splice(i, 1);
        resolveMarchArrival(m);
      }
    }

    // Advance worker teams
    for (let i = state.workerTeams.length - 1; i >= 0; i -= 1) {
      const team = state.workerTeams[i];
      team.elapsed += dt;
      if (team.elapsed >= team.duration) {
        state.workerTeams.splice(i, 1);
        const home = getCityById(team.cityId);
        if (home && home.owner === PLAYER_FACTION) {
          home.units = Math.min(getCityTroopCap(home), (home.units || 0) + team.workers);
        }
        const farmMult = 1 + getFarmBonusPercent(home?.farmLevel || 0) / 100;
        const pastMult = 1 + getPastureBonusPercent(home?.pastureLevel || 0) / 100;
        if (team.type === 'wood') {
          state.resources.wood += Math.round(team.workers * 4 * farmMult);
        } else if (team.type === 'food') {
          state.resources.food += Math.round(team.workers * 5 * pastMult);
        } else {
          state.resources.gold = Math.min(goldCap, state.resources.gold + Math.round(team.workers * 6 * farmMult));
          state.resources.food += Math.round(team.workers * 2 * farmMult);
        }
      }
    }
  }

  function animate(now) {
    if (disposed) return;
    animFrameId = requestAnimationFrame(animate);
    const clampedDelta = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    if (!state.winner) stepSimulation(clampedDelta);

    // Smoothly transition into 3D Earth Globe when zoomed far out
    const globeStart = 38;
    const globeFull = 58;
    const globeFactor = Math.max(0, Math.min(1, (viewHeight - globeStart) / (globeFull - globeStart)));
    if (globeFactor > 0.01) {
      globeGroup.visible = true;
      globeGroup.position.set(cameraTarget.x, -4, cameraTarget.z);
      globeGroup.rotation.y += clampedDelta * 0.12;
      globeGroup.scale.setScalar(0.85 + globeFactor * 0.25);
      const u = globeGroup.userData;
      u.sphereMat.opacity = globeFactor * 0.96;
      u.landMat.opacity = globeFactor * 0.9;
      u.atmoMat.opacity = globeFactor * 0.45;
      u.gridMat.opacity = globeFactor * 0.22;
      landmassMesh.visible = globeFactor < 0.92;
    } else {
      globeGroup.visible = false;
      landmassMesh.visible = true;
    }

    syncCityVisuals();
    syncMarchVisuals();
    syncWorkerVisuals();

    hudTimer += clampedDelta;
    if (hudTimer >= 0.2) {
      hudTimer = 0;
      updateHUD();
      if (interiorCityId) refreshInterior();
      if (el.cityModal.classList.contains('show') && selectedCityId) {
        refreshCityModal(getCityById(selectedCityId));
      }
    }

    canvasRenderer.render(scene, camera);
  }

  function onResize() {
    updateFrustum();
    clampCameraTarget();
  }
  window.addEventListener('resize', onResize);

  updateHUD();
  animFrameId = requestAnimationFrame(animate);

  return {
    setMode(nextMode) {
      mode = nextMode || 'play';
      hud.classList.toggle('vc-edit', mode === 'edit');
    },
    render() {
      updateHUD();
      canvasRenderer.render(scene, camera);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(animFrameId);
      window.removeEventListener('resize', onResize);
      disposeTerritoryRegions(scene, regions);
      for (const m of [oceanMaterial, grassMaterial]) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
      landmassGeo.dispose();
      disposeObjectTree(globeGroup);
      canvasRenderer.dispose();
      hud.remove();
    }
  };
}
