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
  GATHER_RADIUS_MAP_UNITS,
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
  getFarmBonusPercent,
  getPastureBonusPercent,
  getFarmTimeReductionPercent,
  getDefenseBonus,
  getAttackMultiplier,
  isProtectedCapital,
  getAttackAvailability,
  getUpgradeCost,
  getUpgradeWoodCost,
  getFactionCount,
  getFactionVP,
  getCityBuildingInfo,
  getBarracksSkinInfo,
  addStyle,
  createBattleSoundEngine,
  createFortressSharedMaterials,
  createSoftParticleTexture,
  createUnitGeometryCache,
  createFallbackTerrainTexture,
  createIslandLayer,
  createLake,
  createMapScenery,
  createTerritoryRegions,
  createRouteDots,
  disposeTerritoryRegions,
  updateTerritoryRegionOwner,
  createSoldier,
  createHorse,
  createContactShadow,
  createFortressGroundBlend,
  createFortress,
  makeRoundedLabel,
  paintLabel,
  createTree,
  createDeer,
  createFarmField,
  disposeObjectTree
} from './mapRendererHelpers.js';

function getFortressScaleForLevel(level) {
  return Math.min(1.32, 0.92 + Math.max(0, (level || 1) - 1) * 0.032);
}

function positionCitySquadsAroundWalls(garrison, guardGroup, guardRing, fortressScale) {
  const gateZ = 0.78 * fortressScale;
  const gateX = 0.30 * fortressScale;
  if (garrison && garrison.children.length >= 2) {
    garrison.children[0].position.set(-gateX, -0.125, gateZ);
    garrison.children[1].position.set(gateX, -0.125, gateZ);
  }
  const guardOffset = 0.84 * fortressScale;
  const corners = [
    [-guardOffset, -guardOffset],
    [guardOffset, guardOffset],
    [-guardOffset, guardOffset],
    [guardOffset, -guardOffset]
  ];
  if (guardGroup) {
    guardGroup.children.forEach((guard, idx) => {
      const [gx, gz] = corners[idx % corners.length];
      guard.position.set(gx, -0.125, gz);
      guard.rotation.y = Math.atan2(gx, gz);
    });
  }
  if (guardRing) {
    guardRing.scale.set(fortressScale, fortressScale, 1);
  }
}

function computeWallSafePosition(fromPos, toPos, progress, territories, sourceId, targetId) {
  const dirX = toPos.x - fromPos.x;
  const dirZ = toPos.z - fromPos.z;
  const totalLen = Math.max(0.001, Math.hypot(dirX, dirZ));
  const ux = dirX / totalLen;
  const uz = dirZ / totalLen;

  const srcCity = territories.find((c) => c.id === sourceId);
  const tgtCity = territories.find((c) => c.id === targetId);
  const startClear = Math.min(totalLen * 0.32, 0.85 * getFortressScaleForLevel(srcCity?.level || 1));
  const endClear = Math.min(totalLen * 0.32, 0.85 * getFortressScaleForLevel(tgtCity?.level || 1));

  const sx = fromPos.x + ux * startClear;
  const sz = fromPos.z + uz * startClear;
  const ex = toPos.x - ux * endClear;
  const ez = toPos.z - uz * endClear;

  let x = sx + (ex - sx) * progress;
  let z = sz + (ez - sz) * progress;

  for (const city of territories) {
    if (city.id === sourceId || city.id === targetId) continue;
    const cPos = worldPosition(city);
    const avoidRadius = 1.08 * getFortressScaleForLevel(city.level || 1);
    const dx = x - cPos.x;
    const dz = z - cPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < avoidRadius) {
      const push = (avoidRadius - dist) + 0.12;
      if (dist > 0.01) {
        x += (dx / dist) * push;
        z += (dz / dist) * push;
      } else {
        x += -uz * push;
        z += ux * push;
      }
    }
  }
  return { x, z };
}

function createHud(root, mode) {
  const hud = document.createElement('div');
  hud.className = `vc-hud${mode === 'edit' ? ' vc-edit' : ''}`;
  hud.innerHTML = `
    <div class="vc-top">
      <div class="vc-headrow">
        <h1 class="vc-title">VẠN THÀNH CHIẾN KỲ</h1>
        <div class="vc-head-controls">
          <button class="vc-mini-ctrl zoom" type="button" data-action="zoom-out" aria-label="Thu nhỏ bản đồ">−</button>
          <button class="vc-mini-ctrl zoom" type="button" data-action="zoom-in" aria-label="Phóng to bản đồ">+</button>
          <button class="vc-mini-ctrl" type="button" data-action="home" aria-label="Trở về thành chính">⌂<span class="vc-home-label"> THÀNH CHÍNH</span></button>
          <button class="vc-mini-ctrl restart" type="button" data-action="open-restart" aria-label="Tải lại ván mới">🔄 VÁN MỚI</button>
        </div>
      </div>
      <div class="vc-card vc-stats">
        <div class="vc-stat"><b data-field="cities">1 / 81</b><span>THÀNH</span></div>
        <div class="vc-stat" data-field="armyStatBox"><b data-field="army">120 / 120</b><span>QUÂN / TRẦN</span></div>
        <button class="vc-stat vc-score-button" data-action="scoreboard" aria-label="Mở bảng xếp hạng VP"><b data-field="vp">20</b><span>VP · BXH</span></button>
        <div class="vc-stat" data-field="goldStatBox"><b data-field="gold">100 / 430</b><span>VÀNG / KHO</span></div>
      </div>
      <div class="vc-card vc-resources">
        <div class="vc-resource"><em>🪵</em><b data-field="wood">100</b></div>
        <div class="vc-resource"><em>🍖</em><b data-field="food">350</b></div>
        <div class="vc-resource"><em>👷</em><b data-field="workers">0 / ${SUPPLY_TROOP_LIMIT}</b></div>
      </div>
      <div class="vc-map-legend">
        <span class="vc-regen-pill" data-field="regenInfo">⚔️ Hồi quân: +2.0 lính/s</span>
        <div class="vc-legend-dots"><span><b class="ally">▲</b> Ta</span><span><b class="ready">⚔</b> Đánh</span><span><b class="blocked">🔒</b> Khóa</span><span><b class="capital">🛡</b> Thủ đô</span></div>
      </div>
      <div class="vc-attack-banner" data-field="attackModeBanner">
        <span data-field="attackModeText">⚔️ CHẾ ĐỘ TẤN CÔNG: Chạm vào thành địch để xuất quân!</span>
        <button type="button" data-action="cancel-attack-mode">HỦY</button>
      </div>
      <div class="vc-battle-toast win" data-field="battleToast">
        <div class="vc-bt-icon" data-field="battleToastIcon">⚔️🏆</div>
        <div class="vc-bt-body">
          <div class="vc-bt-title" data-field="battleToastTitle">CHIẾM THÀNH CÔNG!</div>
          <div class="vc-bt-desc" data-field="battleToastDesc">Quân ta đã chiếm quyền kiểm soát thành trì!</div>
        </div>
      </div>
    </div>

    <div class="vc-card vc-bottom">
      <button class="vc-capital-action" type="button" data-action="abandon-capital">🛡 BỎ BẢO HỘ THÀNH CHÍNH</button>
      <div class="vc-bottom-row">
        <div class="vc-bottom-info">
          <div class="vc-cityname" data-field="city">CHỌN THÀNH</div>
          <div class="vc-citystats" data-field="cityStats">Chạm vào thành trên bản đồ</div>
          <div class="vc-status" data-field="status">Kéo từ thành của ta sang thành bất kỳ (kiểu Million Lords) hoặc bấm ⚔️ TẤN CÔNG.</div>
        </div>
        <div class="vc-bottom-btns">
          <button class="vc-enter-main-btn attack" type="button" data-action="attack-mode-bottom">
            <span>⚔️</span><span>TẤN CÔNG</span>
          </button>
          <button class="vc-enter-main-btn gather" type="button" data-action="gather-troops-bottom">
            <span>🧲</span><span>GOM QUÂN</span>
          </button>
          <button class="vc-enter-main-btn" type="button" data-action="enter-city">
            <span>🏰</span><span>VÀO THÀNH</span>
          </button>
        </div>
      </div>
      <div class="vc-editnote">KÉO THÀNH để sắp xếp bản đồ<br>KÉO nền để di chuyển · 2 ngón để thu phóng</div>
    </div>

    <div class="vc-city-modal" data-field="cityModal">
      <div class="vc-ml-card" role="dialog" aria-modal="true" aria-labelledby="vc-ml-title">
        <div class="vc-ml-head">
          <div>
            <span class="vc-ml-badge" data-field="modalOwnerBadge">THÀNH CỦA BẠN</span>
            <h2 class="vc-ml-title" id="vc-ml-title" data-field="modalCityName">THÀNH</h2>
          </div>
          <button class="vc-ml-close" type="button" data-action="close-city-modal" aria-label="Đóng">×</button>
        </div>

        <div class="vc-ml-stats">
          <div class="vc-ml-stat-box">
            <span>LEVEL THÀNH</span>
            <b data-field="modalLevel">Cấp 1</b>
            <small data-field="modalCapNote">Kho vàng: +430</small>
          </div>
          <div class="vc-ml-stat-box" data-field="modalUnitsBox">
            <span>QUÂN / TRẦN</span>
            <b data-field="modalUnits">120 / 120</b>
            <small data-field="modalGuardSmall">+2.0 lính/s</small>
          </div>
          <div class="vc-ml-stat-box" data-field="modalDefBox">
            <span>CHỈ SỐ DEF</span>
            <b data-field="modalDef">+10%</b>
            <small data-field="modalDefPower">Lực thủ: 132</small>
          </div>
        </div>

        <div class="vc-ml-intel-banner" data-field="modalIntelBanner">
          <span data-field="modalIntelText">🌫️ Sương mù tình báo: Cử trinh sát để biết quân số & lực thủ.</span>
        </div>

        <div class="vc-ml-guard-box" data-field="modalGuardRow">
          <div>
            <b>🛡️ Điều lính ra ngoài thành</b>
            <small data-field="modalGuardDetail">Đang tuần tra: 0 lính · Trong trại: 120 lính</small>
          </div>
          <div class="vc-ml-guard-btns">
            <button type="button" data-action="map-guard-out">+1 Ra ngoài</button>
            <button type="button" data-action="map-guard-in">-1 Thu về</button>
          </div>
        </div>

        <div class="vc-ml-actions">
          <button class="vc-ml-btn attack" type="button" data-action="attack-mode">
            <b>⚔️ TẤN CÔNG</b>
            <span data-field="modalAttackHint">Điều quân xuất chinh</span>
          </button>
          <button class="vc-ml-btn scout" type="button" data-action="scout-city">
            <b>👁️ DÒ THÁM</b>
            <span data-field="modalScoutHint">15V + 20🍖 · Soi quân địch</span>
          </button>
          <button class="vc-ml-btn gather" type="button" data-action="gather-troops">
            <b>🧲 GOM QUÂN</b>
            <span data-field="modalGatherHint">Tụ quân thành lân cận</span>
          </button>
          <button class="vc-ml-btn upgrade" type="button" data-action="upgrade">
            <b>⬆️ NÂNG CẤP</b>
            <span data-field="upgradeCost">9V + 40G</span>
          </button>
          <button class="vc-ml-btn enter" type="button" data-action="modal-enter-city">
            <b>🏰 VÀO THÀNH · FARM TÀI NGUYÊN & NÂNG CẤP</b>
            <span>Điều lính đi đốn gỗ, săn bắn, trồng trọt & nâng trại lính</span>
          </button>
        </div>
      </div>
    </div>

    <div class="vc-city-interior" data-field="cityInterior">
      <div class="vc-interior-head">
        <button class="vc-city-back" type="button" data-action="city-back">← RA BẢN ĐỒ</button>
        <div class="vc-interior-title">
          <b data-field="interiorName">THÀNH</b>
          <span data-field="interiorStats">Cấp 1 · 120/120 lính</span>
        </div>
        <div class="vc-interior-resources">
          <span>🪙 <b data-field="interiorGold">100 / 430</b></span>
          <span>🪵 <b data-field="interiorWood">100</b></span>
          <span>🍖 <b data-field="interiorFood">350</b></span>
        </div>
      </div>

      <div class="vc-estate-scene">
        <div class="vc-estate-banner">
          <span>🏞️ THẾ GIỚI NỘI THÀNH & ĐIỀN TRANG</span>
          <span data-field="estateProsperity">Trù phú: Cơ bản</span>
        </div>
        <div class="vc-estate-grid">
          <div class="vc-zone-card farm">
            <span class="vc-zone-badge" data-field="farmZoneBadge">TRỒNG TRỌT · C0</span>
            <div class="vc-zone-visual">
              <div class="vc-zone-emojis" data-field="farmZoneArt">🌱🌾🌱</div>
              <div class="vc-zone-rows" data-field="farmZoneRows">🟫🟫🟫🟫</div>
            </div>
            <div class="vc-zone-footer">
              <b>Khu Đất Trồng Trọt</b>
              <small data-field="plotFarm">Giảm 0% thời gian · +0 kho vàng</small>
            </div>
          </div>

          <div class="vc-zone-card pasture">
            <span class="vc-zone-badge" data-field="pastureZoneBadge">CHĂN NUÔI · C0</span>
            <div class="vc-zone-visual">
              <div class="vc-zone-emojis" data-field="pastureZoneArt">🌿🐑🌿</div>
              <div class="vc-zone-rows" data-field="pastureZoneRows">🪵🌿🌿🪵</div>
            </div>
            <div class="vc-zone-footer">
              <b>Trang Trại Chăn Nuôi</b>
              <small data-field="plotPasture">Cấp 1: +10% thịt & lương/lính</small>
            </div>
          </div>

          <div class="vc-zone-card barracks" data-field="barracksZoneCard">
            <span class="vc-zone-badge" data-field="barracksZoneBadge">TRẠI LÍNH · C1</span>
            <div class="vc-zone-visual">
              <div class="vc-zone-emojis" data-field="barracksZoneArt">⛺🛡️⚔️</div>
              <div class="vc-zone-rows" data-field="barracksZoneRows">🚩💂💂🚩</div>
            </div>
            <div class="vc-zone-footer">
              <b data-field="barracksSkinTitle">Dân Binh Giáo Gỗ</b>
              <small data-field="plotBarracks">Trần lính thành: 120</small>
            </div>
          </div>

          <div class="vc-zone-card expedition">
            <span class="vc-zone-badge" data-field="expeditionZoneBadge">TÌM VẬT TƯ: 0 / ${SUPPLY_TROOP_LIMIT}</span>
            <div class="vc-zone-visual">
              <div class="vc-zone-emojis">🪓🏹🧺</div>
              <div class="vc-zone-rows">🌲🦌🌾🪵</div>
            </div>
            <div class="vc-zone-footer">
              <b>Đội Quân Tìm Vật Tư</b>
              <small data-field="plotExpedition">Phí: 1V / lính xuất quân</small>
            </div>
          </div>
        </div>
      </div>

      <div class="vc-city-buildings">
        <div class="vc-building-card">
          <span class="icon" data-field="barracksIcon">🛡️</span>
          <b>TRẠI LÍNH · <span data-field="barracksLevel">Cấp 1</span></b>
          <span class="vc-building-bonus" data-field="barracksBonusBadge">Trần: 120 lính</span>
          <small data-field="barracksEffect">+35 trần lính & +0.5 lính/s</small>
          <button class="vc-building-upgrade" type="button" data-building="barracks">NÂNG TRẠI</button>
        </div>
        <div class="vc-building-card">
          <span class="icon">🌾</span>
          <b>TRỒNG TRỌT · <span data-field="farmLevel">Cấp 0</span>/${MAX_FARM_LEVEL}</b>
          <span class="vc-building-bonus" data-field="farmBonusBadge">-0% tg · +0 kho vàng</span>
          <small data-field="farmEffect">C1: -5% tg tìm đồ & +120 kho vàng</small>
          <button class="vc-building-upgrade" type="button" data-action="upgrade-farm-custom">NÂNG C1 · 45V/20G</button>
        </div>
        <div class="vc-building-card">
          <span class="icon">🐑</span>
          <b>CHĂN NUÔI · <span data-field="pastureLevel">Cấp 0</span></b>
          <span class="vc-building-bonus" data-field="pastureBonusBadge">+0% sản lượng thịt</span>
          <small data-field="pastureEffect">Nâng C1: +10% thịt & lương/lính</small>
          <button class="vc-building-upgrade" type="button" data-building="pasture">MỞ TRẠI NUÔI</button>
        </div>
      </div>

      <div class="vc-supply-panel">
        <div class="vc-supply-head">
          <b>📦 ĐIỀU LÍNH ĐI FARM VẬT TƯ (Phí: 1V / lính)</b>
          <span data-field="supplyQuotaBadge">Đang điều động: 0 / ${SUPPLY_TROOP_LIMIT} lính</span>
        </div>

        <div class="vc-supply-qty-box">
          <div class="vc-supply-qty-top">
            <span class="vc-supply-qty-label" data-field="supplyCostLabel">Phái 5 lính (Tốn 5V):</span>
            <div class="vc-supply-qty-controls">
              <button class="vc-qty-btn" type="button" data-action="supply-qty-minus">−</button>
              <span class="vc-qty-val" data-field="supplySendCount">5</span>
              <button class="vc-qty-btn" type="button" data-action="supply-qty-plus">+</button>
              <button class="vc-qty-btn max" type="button" data-action="supply-qty-max">TỐI ĐA</button>
            </div>
          </div>
          <input class="vc-supply-slider" type="range" min="1" max="${SUPPLY_TROOP_LIMIT}" step="1" value="5" data-action="supply-qty-slider" aria-label="Chọn số lượng lính điều đi tìm vật tư">
        </div>

        <div class="vc-actions">
          <button class="vc-action wood" type="button" data-action="dispatch-wood"><b>🪵 ĐỐN GỖ RỪNG</b><span data-field="woodCrewHint">+5 lính · ~14 Gỗ</span></button>
          <button class="vc-action food" type="button" data-action="dispatch-food"><b>🏹 SĂN BẮN THÚ</b><span data-field="foodCrewHint">+5 lính · ~16 Thịt</span></button>
          <button class="vc-action farm" type="button" data-action="dispatch-farm"><b>🌾 CANH TÁC RẪY</b><span data-field="farmRate">+5 lính · ~15 Nông sản</span></button>
        </div>
      </div>

      <div class="vc-guard-panel">
        <div class="vc-guard-title">
          <b>🛡️ ĐỒN CANH NGOÀI THÀNH</b>
          <small data-field="guardStatus">0 lính tuần vòng ngoài</small>
        </div>
        <div class="vc-guard-actions">
          <button type="button" data-action="guard-out">ĐIỀU 1 LÍNH RA NGOÀI</button>
          <button type="button" data-action="guard-in">THU 1 LÍNH VỀ</button>
        </div>
      </div>
      <div class="vc-interior-status" data-field="interiorStatus"></div>
    </div>

    <div class="vc-victory">
      <div class="vc-victorycard">
        <b>THỐNG NHẤT VẠN THÀNH!</b>
        <span>Các lãnh chúa đã thất thủ.</span>
        <button class="vc-victory-restart" type="button" data-action="restart-game">🔄 TẢI LẠI VÁN MỚI</button>
      </div>
    </div>

    <div class="vc-scoreboard"><div class="vc-scorecard"><div class="vc-scorehead"><span>BẢNG XẾP HẠNG VP</span><button class="vc-scoreclose" type="button" data-action="close-scoreboard">ĐÓNG</button></div><div data-field="rankings"></div></div></div>
    <div class="vc-deployment"><div class="vc-deploy-card" role="dialog" aria-modal="true" aria-labelledby="vc-deploy-title">
      <div class="vc-deploy-head"><div><div class="vc-deploy-kicker" data-field="deployKicker">LỆNH XUẤT CHINH ĐỘC LẬP</div><h2 class="vc-deploy-title" id="vc-deploy-title" data-field="deployTitle">CHỌN MỤC TIÊU</h2></div><button class="vc-deploy-close" type="button" data-action="deploy-close" aria-label="Đóng">×</button></div>
      <div class="vc-deploy-meta" data-field="deployMeta"></div>
      <div class="vc-deploy-count-row"><button class="vc-deploy-adjust" type="button" data-action="troop-minus" aria-label="Giảm quân">−</button><div><strong class="vc-deploy-count" data-field="deployCount">1</strong><span class="vc-deploy-count-label">QUÂN SẼ ĐI</span></div><button class="vc-deploy-adjust" type="button" data-action="troop-plus" aria-label="Tăng quân">+</button></div>
      <input class="vc-deploy-slider" type="range" min="1" max="1" step="1" value="1" data-action="troop-slider" aria-label="Chọn số quân điều động">
      <div class="vc-deploy-limits"><span>1 quân</span><span data-field="deployMax">1 tối đa</span></div>
      <div class="vc-deploy-strength"><span data-field="deployStrength">LỰC ĐÁNH · PHÒNG THỦ</span><button class="vc-deploy-recommended" type="button" data-action="troop-recommended">ĐỦ ĐỂ CHIẾM</button></div>
      <div class="vc-deploy-meta" data-field="deployAdvice"></div>
      <div class="vc-deploy-actions"><button class="vc-deploy-action" type="button" data-action="deploy-cancel">HỦY</button><button class="vc-deploy-action confirm" type="button" data-action="deploy-confirm">ĐIỀU QUÂN</button></div>
    </div></div>
    <div class="vc-capital-confirm"><div class="vc-capital-card" role="dialog" aria-modal="true" aria-labelledby="vc-capital-title"><div class="vc-capital-icon">🛡️</div><h2 class="vc-capital-title" id="vc-capital-title">BỎ BẢO HỘ THÀNH CHÍNH?</h2><p class="vc-capital-copy">Sau khi xác nhận, các phe địch có thể đánh chiếm thủ đô. Quyết định này không thể hoàn tác trong ván đấu.</p><div class="vc-capital-buttons"><button type="button" data-action="capital-cancel">GIỮ BẢO HỘ</button><button class="danger" type="button" data-action="capital-confirm">BỎ BẢO HỘ</button></div></div></div>
    <div class="vc-restart-confirm"><div class="vc-capital-card" role="dialog" aria-modal="true" aria-labelledby="vc-restart-title"><div class="vc-capital-icon">🔄</div><h2 class="vc-capital-title" id="vc-restart-title">TẢI LẠI VÁN MỚI?</h2><p class="vc-capital-copy">Toàn bộ tiến trình ván hiện tại sẽ được đặt lại từ đầu.</p><div class="vc-capital-buttons"><button type="button" data-action="restart-cancel">TIẾP TỤC CHƠI</button><button class="danger" type="button" data-action="restart-confirm">🔄 TẢI LẠI VÁN MỚI</button></div></div></div>
  `;
  root.appendChild(hud);
  const field = (name) => hud.querySelector(`[data-field="${name}"]`);
  return {
    root: hud,
    fields: {
      cities: field('cities'), armyStatBox: field('armyStatBox'), army: field('army'), vp: field('vp'),
      goldStatBox: field('goldStatBox'), gold: field('gold'), wood: field('wood'),
      food: field('food'), workers: field('workers'), regenInfo: field('regenInfo'),
      attackModeBanner: field('attackModeBanner'), attackModeText: field('attackModeText'),
      city: field('city'), cityStats: field('cityStats'),
      status: field('status'), upgradeCost: field('upgradeCost'),
      battleToast: field('battleToast'), battleToastIcon: field('battleToastIcon'),
      battleToastTitle: field('battleToastTitle'), battleToastDesc: field('battleToastDesc'),
      cityModal: field('cityModal'), modalOwnerBadge: field('modalOwnerBadge'), modalCityName: field('modalCityName'),
      modalLevel: field('modalLevel'), modalCapNote: field('modalCapNote'),
      modalUnitsBox: field('modalUnitsBox'), modalUnits: field('modalUnits'), modalGuardSmall: field('modalGuardSmall'),
      modalDefBox: field('modalDefBox'), modalDef: field('modalDef'), modalDefPower: field('modalDefPower'),
      modalIntelBanner: field('modalIntelBanner'), modalIntelText: field('modalIntelText'),
      modalGuardRow: field('modalGuardRow'), modalGuardDetail: field('modalGuardDetail'),
      modalAttackHint: field('modalAttackHint'), modalScoutHint: field('modalScoutHint'), modalGatherHint: field('modalGatherHint'),
      supplyQuotaBadge: field('supplyQuotaBadge'), supplyCostLabel: field('supplyCostLabel'), supplySendCount: field('supplySendCount'),
      woodCrewHint: field('woodCrewHint'), foodCrewHint: field('foodCrewHint'),
      farmRate: field('farmRate'), rankings: field('rankings'),
      cityInterior: field('cityInterior'), interiorName: field('interiorName'), interiorStats: field('interiorStats'),
      interiorGold: field('interiorGold'), interiorWood: field('interiorWood'), interiorFood: field('interiorFood'),
      interiorStatus: field('interiorStatus'), guardStatus: field('guardStatus'),
      estateProsperity: field('estateProsperity'),
      farmZoneBadge: field('farmZoneBadge'), farmZoneArt: field('farmZoneArt'), farmZoneRows: field('farmZoneRows'), plotFarm: field('plotFarm'),
      pastureZoneBadge: field('pastureZoneBadge'), pastureZoneArt: field('pastureZoneArt'), pastureZoneRows: field('pastureZoneRows'), plotPasture: field('plotPasture'),
      barracksZoneCard: field('barracksZoneCard'), barracksZoneBadge: field('barracksZoneBadge'), barracksZoneArt: field('barracksZoneArt'), barracksZoneRows: field('barracksZoneRows'),
      barracksSkinTitle: field('barracksSkinTitle'), plotBarracks: field('plotBarracks'),
      expeditionZoneBadge: field('expeditionZoneBadge'), plotExpedition: field('plotExpedition'),
      barracksIcon: field('barracksIcon'), barracksLevel: field('barracksLevel'), barracksBonusBadge: field('barracksBonusBadge'), barracksEffect: field('barracksEffect'),
      farmLevel: field('farmLevel'), farmBonusBadge: field('farmBonusBadge'), farmEffect: field('farmEffect'),
      pastureLevel: field('pastureLevel'), pastureBonusBadge: field('pastureBonusBadge'), pastureEffect: field('pastureEffect'),
      deployKicker: field('deployKicker'), deployTitle: field('deployTitle'), deployMeta: field('deployMeta'), deployCount: field('deployCount'),
      deployMax: field('deployMax'), deployStrength: field('deployStrength'), deployStrengthPanel: hud.querySelector('.vc-deploy-strength'), deployAdvice: field('deployAdvice')
    },
    buttons: {
      home: hud.querySelector('[data-action="home"]'),
      openRestart: hud.querySelector('[data-action="open-restart"]'),
      restartGame: hud.querySelector('[data-action="restart-game"]'),
      restartCancel: hud.querySelector('[data-action="restart-cancel"]'),
      restartConfirm: hud.querySelector('[data-action="restart-confirm"]'),
      zoomIn: hud.querySelector('[data-action="zoom-in"]'),
      zoomOut: hud.querySelector('[data-action="zoom-out"]'),
      cancelAttackMode: hud.querySelector('[data-action="cancel-attack-mode"]'),
      attackModeBottom: hud.querySelector('[data-action="attack-mode-bottom"]'),
      closeCityModal: hud.querySelector('[data-action="close-city-modal"]'),
      modalEnterCity: hud.querySelector('[data-action="modal-enter-city"]'),
      attackMode: hud.querySelector('[data-action="attack-mode"]'),
      scoutCity: hud.querySelector('[data-action="scout-city"]'),
      gatherTroops: hud.querySelector('[data-action="gather-troops"]'),
      gatherTroopsBottom: hud.querySelector('[data-action="gather-troops-bottom"]'),
      mapGuardOut: hud.querySelector('[data-action="map-guard-out"]'),
      mapGuardIn: hud.querySelector('[data-action="map-guard-in"]'),
      enterCity: hud.querySelector('[data-action="enter-city"]'),
      cityBack: hud.querySelector('[data-action="city-back"]'),
      guardOut: hud.querySelector('[data-action="guard-out"]'),
      guardIn: hud.querySelector('[data-action="guard-in"]'),
      buildingUpgrade: Object.fromEntries(['barracks', 'pasture'].map((type) => [type, hud.querySelector(`[data-building="${type}"]`)])),
      upgradeFarmCustom: hud.querySelector('[data-action="upgrade-farm-custom"]'),
      upgrade: hud.querySelector('[data-action="upgrade"]'),
      supplyQtyMinus: hud.querySelector('[data-action="supply-qty-minus"]'),
      supplyQtyPlus: hud.querySelector('[data-action="supply-qty-plus"]'),
      supplyQtyMax: hud.querySelector('[data-action="supply-qty-max"]'),
      supplyQtySlider: hud.querySelector('[data-action="supply-qty-slider"]'),
      wood: hud.querySelector('[data-action="dispatch-wood"]'),
      food: hud.querySelector('[data-action="dispatch-food"]'),
      farm: hud.querySelector('[data-action="dispatch-farm"]'),
      scoreboard: hud.querySelector('[data-action="scoreboard"]'),
      closeScoreboard: hud.querySelector('[data-action="close-scoreboard"]'),
      troopSlider: hud.querySelector('[data-action="troop-slider"]'),
      troopMinus: hud.querySelector('[data-action="troop-minus"]'),
      troopPlus: hud.querySelector('[data-action="troop-plus"]'),
      troopRecommended: hud.querySelector('[data-action="troop-recommended"]'),
      deployCancel: hud.querySelector('[data-action="deploy-cancel"]'),
      deployClose: hud.querySelector('[data-action="deploy-close"]'),
      deployConfirm: hud.querySelector('[data-action="deploy-confirm"]'),
      abandonCapital: hud.querySelector('[data-action="abandon-capital"]'),
      capitalCancel: hud.querySelector('[data-action="capital-cancel"]'),
      capitalConfirm: hud.querySelector('[data-action="capital-confirm"]')
    },
    victory: hud.querySelector('.vc-victory'),
    scoreboard: hud.querySelector('.vc-scoreboard'),
    deployment: hud.querySelector('.vc-deployment'),
    capitalConfirm: hud.querySelector('.vc-capital-confirm'),
    restartConfirm: hud.querySelector('.vc-restart-confirm')
  };
}

export function createMapRenderer(root, state, config, mode) {
  const THREE = window.THREE;
  if (!THREE) throw new Error('Three.js is unavailable; cannot create the 3D campaign map.');

  if (!Array.isArray(state.workerTeams)) state.workerTeams = [];
  if (!Array.isArray(state.marches)) state.marches = [];
  if (!Array.isArray(state.effects)) state.effects = [];
  if (!Array.isArray(state.resourceSites)) state.resourceSites = [];

  const style = addStyle(root);
  const soundEngine = createBattleSoundEngine();
  const unlockAudio = () => soundEngine.unlock();
  root.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  const canvasRenderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false
  });
  canvasRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  canvasRenderer.setSize(root.clientWidth || GAME_WIDTH, root.clientHeight || GAME_HEIGHT, false);
  canvasRenderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasRenderer.shadowMap.enabled = false;

  canvasRenderer.domElement.setAttribute('aria-label', 'Bản đồ chiến trường 3D');
  canvasRenderer.domElement.tabIndex = 0;
  canvasRenderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none;';
  root.appendChild(canvasRenderer.domElement);
  const canvas = canvasRenderer.domElement;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1d4b69');
  scene.fog = new THREE.FogExp2('#1d4b69', 0.0068);
  const camera = new THREE.OrthographicCamera(-8.58, 8.58, 15.25, -15.25, 0.1, 140);
  camera.position.set(0, 25, 11);
  const cameraTarget = new THREE.Vector3(0, 0, 0);
  camera.lookAt(cameraTarget);

  scene.add(new THREE.HemisphereLight('#fff8eb', '#2a4431', 1.68));
  const sun = new THREE.DirectionalLight('#ffdfb0', 2.25);
  sun.position.set(-16, 26, 16);
  scene.add(sun);

  const sharedFortMats = createFortressSharedMaterials(THREE);
  const sharedFortMatSet = new Set(Object.values(sharedFortMats));
  const particleTex = createSoftParticleTexture(THREE);
  const unitGeo = createUnitGeometryCache(THREE);

  const factionMatPool = new Map();
  function getFactionMats(factionId) {
    const key = factionId || 'neutral';
    const tint = ownerColor(key, config);
    let entry = factionMatPool.get(key);
    if (!entry) {
      entry = {
        tint,
        flag: new THREE.MeshStandardMaterial({ color: tint, side: THREE.DoubleSide, roughness: 0.6 }),
        body: new THREE.MeshStandardMaterial({ color: tint, roughness: 0.78 }),
        helmet: new THREE.MeshStandardMaterial({ color: tint, metalness: 0.35, roughness: 0.52 })
      };
      factionMatPool.set(key, entry);
    } else if (entry.tint !== tint) {
      entry.tint = tint;
      entry.flag.color.set(tint);
      entry.body.color.set(tint);
      entry.helmet.color.set(tint);
    }
    return entry;
  }

  const sharedSkinMats = {};
  for (let tier = 1; tier <= 4; tier += 1) {
    const info = getBarracksSkinInfo(tier);
    sharedSkinMats[tier] = {
      armorMat: info.armorHex ? new THREE.MeshStandardMaterial({ color: info.armorHex, metalness: 0.78, roughness: 0.24 }) : null,
      weaponMat: new THREE.MeshStandardMaterial({ color: info.weaponHex, metalness: 0.85, roughness: 0.2 }),
      shieldMat: new THREE.MeshStandardMaterial({ color: info.shieldHex, roughness: 0.45, metalness: 0.4 }),
      capeMat: info.capeHex ? new THREE.MeshStandardMaterial({ color: info.capeHex, roughness: 0.72, side: THREE.DoubleSide }) : null,
      crestMat: info.crestHex ? new THREE.MeshStandardMaterial({ color: info.crestHex, roughness: 0.48 }) : null
    };
  }

  const oceanMaterial = new THREE.MeshBasicMaterial({ color: '#1d4b69' });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(280, 280), oceanMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.34;
  scene.add(ground);

  const shallowWaterMat = new THREE.MeshBasicMaterial({ color: '#2b7a9e', transparent: true, opacity: 0.65 });
  const beachMaterial = new THREE.MeshBasicMaterial({ color: '#dfd09f' });
  const fallbackTerrain = createFallbackTerrainTexture(THREE, state.territories);
  const grassMaterial = new THREE.MeshLambertMaterial({ color: '#ffffff', map: fallbackTerrain });
  const terrainAsset = window.lib?.getAsset?.('island_terrain');
  if (terrainAsset?.url) {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      terrainAsset.url,
      (loadedTex) => {
        loadedTex.colorSpace = THREE.SRGBColorSpace;
        loadedTex.needsUpdate = true;
        grassMaterial.map = loadedTex;
        grassMaterial.needsUpdate = true;
      },
      undefined,
      (error) => window.lib?.log?.(`Terrain texture unavailable: ${error.message}`)
    );
  }
  createIslandLayer(THREE, scene, { radiusX: 65.5, radiusZ: 64.5, y: -0.24, phase: 0.3, material: shallowWaterMat });
  createIslandLayer(THREE, scene, { radiusX: 63.6, radiusZ: 62.6, y: -0.18, phase: 0.3, material: beachMaterial });
  createIslandLayer(THREE, scene, { radiusX: 62.0, radiusZ: 61.0, y: -0.12, phase: 0.3, material: grassMaterial });

  // Outer archipelago islands for a Million Lords-style coastal horizon
  const outerIslands = [
    { x: -72, z: -40, rx: 14, rz: 10, phase: 1.1 },
    { x: 73, z: -36, rx: 15, rz: 11, phase: 2.3 },
    { x: -69, z: 45, rx: 13, rz: 12, phase: 3.7 },
    { x: 71, z: 43, rx: 16, rz: 11, phase: 4.9 }
  ];
  for (const isl of outerIslands) {
    const shallow = createIslandLayer(THREE, scene, { radiusX: isl.rx + 2.2, radiusZ: isl.rz + 2.2, y: -0.25, phase: isl.phase, material: shallowWaterMat });
    shallow.position.set(isl.x, -0.25, isl.z);
    const beach = createIslandLayer(THREE, scene, { radiusX: isl.rx + 1.0, radiusZ: isl.rz + 1.0, y: -0.19, phase: isl.phase, material: beachMaterial });
    beach.position.set(isl.x, -0.19, isl.z);
    const grass = createIslandLayer(THREE, scene, { radiusX: isl.rx, radiusZ: isl.rz, y: -0.13, phase: isl.phase, material: grassMaterial });
    grass.position.set(isl.x, -0.13, isl.z);
  }
  createIslandLayer(THREE, scene, { radiusX: 41.6, radiusZ: 41.4, y: -0.24, phase: 0.3, material: shallowWaterMat });
  createIslandLayer(THREE, scene, { radiusX: 40.4, radiusZ: 40.2, y: -0.18, phase: 0.3, material: beachMaterial });
  createIslandLayer(THREE, scene, { radiusX: 39.6, radiusZ: 39.4, y: -0.12, phase: 0.3, material: grassMaterial });

  const lakeSand = new THREE.MeshBasicMaterial({ color: '#d4c38b', side: THREE.DoubleSide });
  const lakeWater = new THREE.MeshBasicMaterial({ color: '#2d7f9e' });
  createLake(THREE, scene, 0.8, -24.2, 2.2, 0.82, lakeSand, lakeWater);
  createLake(THREE, scene, -24.0, -0.1, 0.78, 1.9, lakeSand, lakeWater);
  createLake(THREE, scene, 24.0, 1.1, 0.78, 1.85, lakeSand, lakeWater);
  createLake(THREE, scene, -0.8, 24.2, 2.05, 0.78, lakeSand, lakeWater);
  createLake(THREE, scene, -1.5, -1.5, 0.48, 0.48, lakeSand, lakeWater);

  const mapScenery = createMapScenery(THREE, scene, state.territories, state.resourceSites);

  const dragArrowGroup = new THREE.Group();
  dragArrowGroup.visible = false;
  const dragLineMat = new THREE.LineBasicMaterial({ color: '#ff5252', transparent: true, opacity: 0.95 });
  const dragLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.25, 0), new THREE.Vector3(0, 0.25, 1)]);
  const dragLine = new THREE.Line(dragLineGeo, dragLineMat);
  const dragHeadGeo = new THREE.ConeGeometry(0.32, 0.72, 12);
  dragHeadGeo.rotateX(Math.PI / 2);
  const dragHeadMat = new THREE.MeshBasicMaterial({ color: '#ff5252', transparent: true, opacity: 0.95 });
  const dragHead = new THREE.Mesh(dragHeadGeo, dragHeadMat);
  const dragTargetRingGeo = new THREE.RingGeometry(0.95, 1.22, 28);
  dragTargetRingGeo.rotateX(-Math.PI / 2);
  const dragTargetRing = new THREE.Mesh(dragTargetRingGeo, dragHeadMat);
  dragTargetRing.visible = false;
  dragArrowGroup.add(dragLine, dragHead, dragTargetRing);
  scene.add(dragArrowGroup);

  function updateDragArrow(sourceCity, targetWorldPos, hoveredCity) {
    if (!sourceCity || !targetWorldPos) {
      dragArrowGroup.visible = false;
      return;
    }
    const from = worldPosition(sourceCity);
    const to = hoveredCity && hoveredCity.id !== sourceCity.id ? worldPosition(hoveredCity) : targetWorldPos;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.35) {
      dragArrowGroup.visible = false;
      return;
    }
    const isReinforce = hoveredCity && hoveredCity.owner === PLAYER_FACTION;
    const arrowColor = isReinforce ? '#2ecc71' : '#ff4757';
    dragLineMat.color.set(arrowColor);
    dragHeadMat.color.set(arrowColor);

    const posAttr = dragLineGeo.attributes.position;
    posAttr.setXYZ(0, from.x, 0.26, from.z);
    posAttr.setXYZ(1, to.x, 0.26, to.z);
    posAttr.needsUpdate = true;

    dragHead.position.set(to.x, 0.28, to.z);
    dragHead.rotation.y = Math.atan2(dx, dz);

    if (hoveredCity && hoveredCity.id !== sourceCity.id) {
      dragTargetRing.visible = true;
      dragTargetRing.position.set(to.x, 0.05, to.z);
    } else {
      dragTargetRing.visible = false;
    }
    dragArrowGroup.visible = true;
  }

  const smokePool = [];
  const smokeMat = new THREE.SpriteMaterial({
    map: particleTex,
    color: '#e8e4dc',
    transparent: true,
    opacity: 0.26,
    depthWrite: false
  });
  for (let i = 0; i < 10; i += 1) {
    const puff = new THREE.Sprite(smokeMat.clone());
    puff.visible = false;
    puff.userData = { active: false, age: 0, maxAge: 2.0, vx: 0, vy: 0, vz: 0 };
    scene.add(puff);
    smokePool.push(puff);
  }
  let smokeSpawnTimer = 0;

  function spawnSmokePuff(x, y, z, isDust = false) {
    const puff = smokePool.find((p) => !p.userData.active);
    if (!puff) return;
    puff.visible = true;
    puff.position.set(x, y, z);
    puff.material.color.set(isDust ? '#cbb894' : '#ebe7df');
    puff.material.opacity = isDust ? 0.28 : 0.22;
    const startScale = isDust ? 0.2 : 0.24;
    puff.scale.setScalar(startScale);
    puff.userData = {
      active: true,
      age: 0,
      maxAge: isDust ? 0.7 : 2.0,
      startScale,
      endScale: isDust ? 0.45 : 0.75,
      vx: (Math.random() - 0.5) * 0.1 + (isDust ? 0 : 0.08),
      vy: isDust ? 0.2 : 0.38,
      vz: (Math.random() - 0.5) * 0.1
    };
  }

  const materials = {
    trunk: new THREE.MeshStandardMaterial({ color: '#795238', roughness: 0.95 }),
    leaves: new THREE.MeshStandardMaterial({ color: '#2b6642', roughness: 0.88 }),
    leavesLight: new THREE.MeshStandardMaterial({ color: '#4f854d', roughness: 0.84 }),
    animal: new THREE.MeshStandardMaterial({ color: '#a87545', roughness: 0.9 }),
    animalLight: new THREE.MeshStandardMaterial({ color: '#d6bd8a', roughness: 0.88 }),
    animalDark: new THREE.MeshStandardMaterial({ color: '#51402f', roughness: 0.95 }),
    soldierBody: new THREE.MeshStandardMaterial({ color: '#4c796d', roughness: 0.78 }),
    skin: new THREE.MeshStandardMaterial({ color: '#e1bb8e', roughness: 0.85 }),
    helmet: new THREE.MeshStandardMaterial({ color: '#c2a76f', metalness: 0.35, roughness: 0.52 }),
    boots: new THREE.MeshStandardMaterial({ color: '#38362e', roughness: 0.92 }),
    wood: new THREE.MeshStandardMaterial({ color: '#765137', roughness: 0.9 }),
    metal: new THREE.MeshStandardMaterial({ color: '#d4dfd8', metalness: 0.72, roughness: 0.28 }),
    horse: new THREE.MeshStandardMaterial({ color: '#7a4d2e', roughness: 0.65 }),
    horseDark: new THREE.MeshStandardMaterial({ color: '#3b291e', roughness: 0.82 }),
    horseArmor: new THREE.MeshStandardMaterial({ color: '#d8dae0', metalness: 0.68, roughness: 0.28 })
  };

  function cityPositionMap() {
    return new Map(state.territories.map((city) => [city.id, worldPosition(city)]));
  }
  let territoryRegions = createTerritoryRegions(THREE, scene, state.territories, cityPositionMap(), config);
  let routeVisual = createRouteDots(THREE, scene, state.territories, cityPositionMap());
  let layoutSignature = state.territories.map((city) => `${city.id}:${city.x},${city.y}`).join('|');
  let lastRegionRefresh = 0;
  function refreshMapOverlaysForEdit() {
    if (mode !== 'edit') return;
    const signature = state.territories.map((city) => `${city.id}:${city.x},${city.y}`).join('|');
    if (signature === layoutSignature || performance.now() - lastRegionRefresh < 220) return;
    layoutSignature = signature;
    lastRegionRefresh = performance.now();
    disposeTerritoryRegions(scene, territoryRegions);
    scene.remove(routeVisual);
    routeVisual.geometry.dispose();
    routeVisual.material.dispose();
    const positions = cityPositionMap();
    territoryRegions = createTerritoryRegions(THREE, scene, state.territories, positions, config);
    routeVisual = createRouteDots(THREE, scene, state.territories, positions);
  }

  function buildCitySquads(factionId, barracksLevel, cityLevel = 1) {
    const fMats = getFactionMats(factionId);
    const squadMats = { ...materials, soldierBody: fMats.body, helmet: fMats.helmet };
    const garrison = new THREE.Group();
    for (let i = 0; i < 2; i += 1) {
      const soldier = createSoldier(THREE, squadMats, 'spear', barracksLevel, unitGeo, sharedSkinMats);
      soldier.scale.setScalar(0.84);
      garrison.add(soldier);
    }

    const guardGroup = new THREE.Group();
    for (let i = 0; i < 4; i += 1) {
      const guard = createSoldier(THREE, squadMats, 'spear', barracksLevel, unitGeo, sharedSkinMats);
      guard.scale.setScalar(0.75);
      guardGroup.add(guard);
    }

    positionCitySquadsAroundWalls(garrison, guardGroup, null, getFortressScaleForLevel(cityLevel));
    return { garrison, guardGroup };
  }

  const contactShadow = createContactShadow(THREE);
  const groundBlendMaterial = createFortressGroundBlend(THREE);
  const groundBlendGeo = new THREE.CircleGeometry(1.42, 18);
  const tileGeo = new THREE.CircleGeometry(0.90, 18);
  const pickZoneGeo = new THREE.CircleGeometry(1.02, 14);
  const pickZoneMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  const edgeRingGeo = new THREE.RingGeometry(0.78, 0.92, 20);
  const guardRingGeo = new THREE.RingGeometry(0.98, 1.10, 22);
  const guardRingMat = new THREE.MeshBasicMaterial({ color: '#b7e586', transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false });
  const selectRingGeo = new THREE.TorusGeometry(1.12, 0.06, 6, 24);

  const tileMeshes = [];
  const cityVisuals = new Map();
  for (const city of state.territories) {
    const position = worldPosition(city);
    const group = new THREE.Group();
    group.position.set(position.x, 0, position.z);
    scene.add(group);

    const groundBlend = new THREE.Mesh(groundBlendGeo, groundBlendMaterial);
    groundBlend.rotation.x = -Math.PI / 2;
    groundBlend.position.y = -0.116;
    group.add(groundBlend);

    const cityShadow = new THREE.Mesh(contactShadow.geometry, contactShadow.material);
    cityShadow.rotation.x = -Math.PI / 2;
    cityShadow.position.y = -0.112;
    cityShadow.scale.set(1.75, 1.5, 1);
    group.add(cityShadow);

    const isAlly = city.owner === PLAYER_FACTION;
    const tileTint = ownerColor(city.owner, config);
    const tile = new THREE.Mesh(
      tileGeo,
      new THREE.MeshBasicMaterial({ color: tileTint, transparent: true, opacity: isAlly ? 0.34 : 0.2, side: THREE.DoubleSide, depthWrite: false })
    );
    tile.rotation.x = -Math.PI / 2;
    tile.position.y = -0.095;
    tile.userData.territoryId = city.id;
    group.add(tile);
    tileMeshes.push(tile);

    const pickZone = new THREE.Mesh(pickZoneGeo, pickZoneMat);
    pickZone.rotation.x = -Math.PI / 2;
    pickZone.position.y = 0.005;
    pickZone.userData.territoryId = city.id;
    group.add(pickZone);
    tileMeshes.push(pickZone);

    const edgeRing = new THREE.Mesh(
      edgeRingGeo,
      new THREE.MeshBasicMaterial({ color: tileTint, transparent: true, opacity: isAlly ? 0.92 : 0.72, side: THREE.DoubleSide, depthWrite: false })
    );
    edgeRing.rotation.x = -Math.PI / 2;
    edgeRing.position.y = -0.09;
    group.add(edgeRing);

    const fMats = getFactionMats(city.owner);
    const fortress = createFortress(THREE, city.owner, config, city.level, sharedFortMats, fMats.flag);
    fortress.position.y = -0.112;
    group.add(fortress);

    const initialBarracksLvl = city.barracksLevel || 1;
    const { garrison, guardGroup } = buildCitySquads(city.owner, initialBarracksLvl, city.level);
    group.add(garrison);
    guardGroup.visible = false;
    group.add(guardGroup);

    const guardRing = new THREE.Mesh(guardRingGeo, guardRingMat);
    guardRing.rotation.x = -Math.PI / 2;
    guardRing.position.y = -0.085;
    guardRing.visible = false;
    group.add(guardRing);

    const ring = new THREE.Mesh(
      selectRingGeo,
      new THREE.MeshBasicMaterial({ color: '#f3d27d', transparent: true, opacity: 0.95 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.06;
    ring.visible = false;
    group.add(ring);

    const label = makeRoundedLabel(THREE);
    label.sprite.scale.set(1.68, 0.58, 1);
    label.sprite.position.set(0, 1.92, 0);
    label.sprite.userData.territoryId = city.id;
    tileMeshes.push(label.sprite);
    group.add(label.sprite);
    cityVisuals.set(city.id, {
      group, tile, edgeRing, fortress, fortressLevel: city.level,
      garrison, guardGroup, barracksSkinTier: getBarracksSkinInfo(initialBarracksLvl).tier,
      guardRing, ring, label, cacheKey: '', owner: city.owner
    });
  }

  const siteMaterials = {
    trunk: materials.trunk,
    leaves: materials.leaves,
    leavesLight: materials.leavesLight,
    animal: materials.animal,
    animalLight: materials.animalLight,
    animalDark: materials.animalDark
  };
  const siteVisuals = new Map();
  for (const site of state.resourceSites) {
    const position = worldPosition(site);
    const group = new THREE.Group();
    group.position.set(position.x, -0.12, position.z);
    group.userData.siteId = site.id;
    group.userData.trees = [];
    group.userData.animals = [];
    const siteShadow = new THREE.Mesh(contactShadow.geometry, contactShadow.material);
    siteShadow.rotation.x = -Math.PI / 2;
    siteShadow.position.y = 0.015;
    siteShadow.scale.set(site.type === 'wood' ? 1.15 : 0.85, site.type === 'wood' ? 0.95 : 0.7, 1);
    group.add(siteShadow);
    if (site.type === 'wood') {
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.18, 5), materials.trunk);
      stump.position.set(0, 0.09, 0);
      stump.visible = false;
      group.add(stump);
      group.userData.stump = stump;
      for (const [x, z, scale] of [[-0.28, 0.04, 0.78], [0.19, -0.08, 0.94], [0.04, 0.33, 0.64]]) {
        const tree = createTree(THREE, siteMaterials);
        tree.position.set(x, 0, z);
        tree.scale.setScalar(scale);
        tree.userData.swayPhase = x * 2 + z * 3;
        group.add(tree);
        group.userData.trees.push(tree);
      }
    } else if (site.type === 'food') {
      const animal = createDeer(THREE, siteMaterials);
      animal.userData.phase = 0;
      group.add(animal);
      group.userData.animals.push(animal);
      const secondAnimal = createDeer(THREE, siteMaterials);
      secondAnimal.scale.setScalar(0.75);
      secondAnimal.position.set(-0.48, 0, 0.38);
      secondAnimal.rotation.y = Math.PI;
      secondAnimal.userData.phase = 1.8;
      group.add(secondAnimal);
      group.userData.animals.push(secondAnimal);
    } else {
      const field = createFarmField(THREE, materials);
      field.userData.phase = (site.x + site.y) * 0.01;
      group.add(field);
      group.userData.farmCropGroup = field;
    }
    scene.add(group);
    siteVisuals.set(site.id, group);
  }

  const workerVisuals = new Map();
  const marchVisuals = new Map();
  const scoutVisuals = new Map();
  const effectVisuals = new Map();
  const seenEffects = new WeakSet();
  const seenMarches = new Set();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hud = createHud(root, mode);
  const buttons = hud.buttons;
  buttons.scoreboard.addEventListener('click', () => hud.scoreboard.classList.add('show'));
  buttons.closeScoreboard.addEventListener('click', () => hud.scoreboard.classList.remove('show'));

  let elapsed = 0;
  let hudAccum = 0;
  let panVelocityX = 0;
  let panVelocityZ = 0;
  let disposed = false;
  let lastHudKey = '';
  let modalCityId = null;
  let lastModalKey = '';
  let interiorCityId = null;
  let lastInteriorKey = '';
  let activeDeployment = null;
  let battleToastTimer = null;
  let lastWinnerState = state.winner || null;

  let desiredSupplyTroops = 5;

  const localScoutExpiry = new Map();
  let viewHeight = 22;
  const MIN_VIEW_HEIGHT = 11;
  const MAX_VIEW_HEIGHT = 54;

  let halfViewX = 12;
  let halfViewZ = 16;

  function isWithinView(wx, wz, pad = 2.8) {
    return Math.abs(wx - cameraTarget.x) <= halfViewX + pad
      && Math.abs(wz - cameraTarget.z) <= halfViewZ + pad;
  }

  function applyZoomScale(factor) {
    panVelocityX = 0;
    panVelocityZ = 0;
    viewHeight = Math.max(MIN_VIEW_HEIGHT, Math.min(MAX_VIEW_HEIGHT, viewHeight * factor));
    updateFrustum();
  }

  buttons.zoomIn?.addEventListener('click', () => applyZoomScale(0.84));
  buttons.zoomOut?.addEventListener('click', () => applyZoomScale(1.18));

  function getSelectedPlayerCity() {
    if (state.pendingSourceId) {
      const pending = state.territories.find((c) => c.id === state.pendingSourceId && c.owner === PLAYER_FACTION);
      if (pending) return pending;
    }
    const selected = state.territories.find((c) => c.id === state.selectedSource && c.owner === PLAYER_FACTION);
    if (selected) return selected;
    const fallback = state.territories.find((c) => c.owner === PLAYER_FACTION) || null;
    if (fallback) state.selectedSource = fallback.id;
    return fallback;
  }

  function showBattleToast(isVictory, titleText, detailText) {
    if (!hud.fields.battleToast) return;
    if (battleToastTimer) clearTimeout(battleToastTimer);
    hud.fields.battleToast.classList.toggle('win', isVictory);
    hud.fields.battleToast.classList.toggle('lose', !isVictory);
    setText(hud.fields.battleToastIcon, isVictory ? '⚔️🏆' : '🛡️💥');
    setText(hud.fields.battleToastTitle, titleText);
    setText(hud.fields.battleToastDesc, detailText);
    hud.fields.battleToast.classList.add('show');
    battleToastTimer = setTimeout(() => {
      hud.fields.battleToast?.classList.remove('show');
      battleToastTimer = null;
    }, 3200);
  }

  function gatherNearbyTroops(targetCityId) {
    if (mode !== 'play' || state.winner) return false;
    let targetCity = state.territories.find((c) => c.id === targetCityId && c.owner === PLAYER_FACTION);
    if (!targetCity) {
      targetCity = getSelectedPlayerCity();
    }
    if (!targetCity) return false;

    const targetCap = getCityTroopCap(targetCity);
    const targetSpace = Math.max(0, targetCap - Math.floor(targetCity.units));
    if (targetSpace <= 0) {
      state.lastAction = {
        territoryId: targetCity.id,
        message: `${targetCity.name} đã đạt trần quân số (${targetCap} lính), hãy nâng cấp thành hoặc trại lính!`
      };
      lastHudKey = '';
      lastModalKey = '';
      syncHud();
      syncCityModal();
      return false;
    }

    const nearbyAllies = state.territories.filter((c) => {
      if (c.id === targetCity.id || c.owner !== PLAYER_FACTION) return false;
      const dist = Math.hypot(c.x - targetCity.x, c.y - targetCity.y);
      return dist <= GATHER_RADIUS_MAP_UNITS && Math.floor(c.units) > MIN_GARRISON_KEEP;
    });

    if (nearbyAllies.length === 0) {
      state.lastAction = {
        territoryId: targetCity.id,
        message: `Không có thành đồng minh nào trong bán kính có trên ${MIN_GARRISON_KEEP} quân để gom về ${targetCity.name}.`
      };
      lastHudKey = '';
      lastModalKey = '';
      syncHud();
      syncCityModal();
      return false;
    }

    let totalGathered = 0;
    let contributorCount = 0;
    let remainingCapacity = targetSpace;

    for (const ally of nearbyAllies) {
      if (remainingCapacity <= 0) break;
      const available = Math.floor(ally.units - MIN_GARRISON_KEEP);
      const sendable = Math.min(available, remainingCapacity);
      if (sendable <= 0) continue;
      ally.units -= sendable;
      totalGathered += sendable;
      remainingCapacity -= sendable;
      contributorCount += 1;

      const dist = Math.hypot(targetCity.x - ally.x, targetCity.y - ally.y);
      const duration = Math.max(2.5, Math.min(7.5, dist / 65));
      state.marches.push({
        id: `reinforce_${Date.now()}_${ally.id}_${Math.floor(Math.random() * 1000)}`,
        factionId: PLAYER_FACTION,
        sourceId: ally.id,
        targetId: targetCity.id,
        troops: sendable,
        unitClass: (ally.barracksLevel || 1) >= 4 ? 'knights' : (ally.barracksLevel || 1) >= 3 ? 'cavalry' : 'infantry',
        elapsed: 0,
        duration,
        isReinforcement: true
      });
    }

    if (totalGathered > 0) {
      soundEngine.playMarchHorn();
      state.selectedSource = targetCity.id;
      state.lastAction = {
        territoryId: targetCity.id,
        message: `🧲 Đã lệnh gom ${totalGathered} quân từ ${contributorCount} thành lân cận về ${targetCity.name}!`
      };
      lastHudKey = '';
      lastModalKey = '';
      syncHud();
      syncCityModal();
      return true;
    }
    return false;
  }

  buttons.gatherTroops?.addEventListener('click', () => {
    gatherNearbyTroops(modalCityId || state.selectedSource);
  });
  buttons.gatherTroopsBottom?.addEventListener('click', () => {
    gatherNearbyTroops(state.selectedSource);
  });

  function upgradeFarmLevel1To10(cityId) {
    const city = state.territories.find((c) => c.id === cityId && c.owner === PLAYER_FACTION);
    if (!city || state.winner) return false;
    const currentLvl = Math.max(0, Math.floor(city.farmLevel || 0));
    const nextTier = getFarmTierConfig(currentLvl);
    if (!nextTier) return false;

    if (state.gold < nextTier.gold || state.wood < nextTier.wood) {
      state.lastAction = {
        territoryId: city.id,
        message: `Cần ${nextTier.gold} Vàng + ${nextTier.wood} Gỗ để nâng Đất Trồng Trọt lên Cấp ${nextTier.level}!`
      };
      lastInteriorKey = '';
      syncCityInterior();
      return false;
    }

    state.gold -= nextTier.gold;
    state.wood -= nextTier.wood;
    city.farmLevel = nextTier.level;

    state.lastAction = {
      territoryId: city.id,
      message: `🌾 Đã nâng Trồng Trọt Cấp ${nextTier.level}: Giảm ${nextTier.timeReducePct}% tg tìm vật tư, +${nextTier.yieldPct}% sản lượng & +120 kho vàng!`
    };
    lastInteriorKey = '';
    lastHudKey = '';
    syncCityInterior();
    syncHud();
    return true;
  }

  buttons.upgradeFarmCustom?.addEventListener('click', () => {
    if (interiorCityId) upgradeFarmLevel1To10(interiorCityId);
  });

  function getPlayerSupplyTroops() {
    let sum = 0;
    for (let i = 0; i < state.workerTeams.length; i += 1) {
      const team = state.workerTeams[i];
      if ((team.factionId || PLAYER_FACTION) === PLAYER_FACTION) {
        sum += (team.workers || WORKER_CREW_SIZE);
      }
    }
    return sum;
  }

  function getMaxDispatchableSupplyTroops(city) {
    if (!city || city.owner !== PLAYER_FACTION) return 0;
    const used = getPlayerSupplyTroops();
    const remainingQuota = Math.max(0, SUPPLY_TROOP_LIMIT - used);
    const availableInCity = Math.max(0, Math.floor(city.units) - 1);
    const affordableByGold = state.gold >= 1 ? Math.floor(state.gold) : 1;
    return Math.max(0, Math.min(remainingQuota, availableInCity, affordableByGold));
  }

  function clampDesiredSupplyTroops(city) {
    const maxCanSend = getMaxDispatchableSupplyTroops(city);
    if (maxCanSend <= 0) {
      desiredSupplyTroops = 1;
      return 0;
    }
    desiredSupplyTroops = Math.max(1, Math.min(maxCanSend, Math.floor(desiredSupplyTroops || 1)));
    return desiredSupplyTroops;
  }

  buttons.supplyQtyMinus?.addEventListener('click', () => {
    desiredSupplyTroops = Math.max(1, desiredSupplyTroops - 1);
    lastInteriorKey = '';
    syncCityInterior();
  });
  buttons.supplyQtyPlus?.addEventListener('click', () => {
    const city = state.territories.find((c) => c.id === interiorCityId);
    const maxCanSend = Math.max(1, getMaxDispatchableSupplyTroops(city));
    desiredSupplyTroops = Math.min(maxCanSend, desiredSupplyTroops + 1);
    lastInteriorKey = '';
    syncCityInterior();
  });
  buttons.supplyQtyMax?.addEventListener('click', () => {
    const city = state.territories.find((c) => c.id === interiorCityId);
    desiredSupplyTroops = Math.max(1, getMaxDispatchableSupplyTroops(city));
    lastInteriorKey = '';
    syncCityInterior();
  });
  buttons.supplyQtySlider?.addEventListener('input', (e) => {
    desiredSupplyTroops = Math.max(1, Math.floor(Number(e.target.value) || 1));
    lastInteriorKey = '';
    syncCityInterior();
  });

  function estimateYieldForTroops(city, resourceType, troopCount) {
    const fLvl = Math.max(0, Math.floor(city?.farmLevel || 0));
    const pLvl = Math.max(0, Math.floor(city?.pastureLevel || 0));
    if (resourceType === 'wood') {
      return Math.max(3, Math.round(troopCount * 2.8 * (1 + getFarmBonusPercent(fLvl) / 100)));
    }
    if (resourceType === 'food') {
      return Math.max(3, Math.round(troopCount * 3.2 * (1 + getPastureBonusPercent(pLvl) / 100)));
    }
    return Math.max(3, Math.round(troopCount * 3.0 * (1 + (getFarmBonusPercent(fLvl) + getPastureBonusPercent(pLvl)) / 100)));
  }

  function findMatchingResourceSites(resourceType) {
    const aliases = resourceType === 'wood'
      ? ['wood', 'forest', 'lumber']
      : resourceType === 'food'
        ? ['food', 'hunt', 'meat', 'deer']
        : ['farm', 'crop', 'grain', 'food'];
    let sites = state.resourceSites.filter((s) => aliases.includes(s.type) && (s.stock === undefined || s.stock >= 1));
    if (sites.length === 0) {
      sites = state.resourceSites.filter((s) => aliases.includes(s.type));
    }
    if (sites.length === 0 && state.resourceSites.length > 0) {
      sites = state.resourceSites;
    }
    return sites;
  }

  function dispatchCustomSupplyTeam(cityId, resourceType) {
    if (mode !== 'play' || state.winner) return false;
    const city = state.territories.find((c) => c.id === cityId && c.owner === PLAYER_FACTION);
    if (!city) return false;

    const maxCanSend = getMaxDispatchableSupplyTroops(city);
    if (maxCanSend <= 0) {
      state.lastAction = {
        territoryId: city.id,
        message: 'Cần ít nhất 2 lính trong thành và chưa vượt hạn mức 60 lính đi farm!'
      };
      lastInteriorKey = '';
      syncCityInterior();
      return false;
    }

    const troopsToSend = clampDesiredSupplyTroops(city);
    const goldCost = state.gold >= troopsToSend ? troopsToSend : 0;

    let candidateSites = findMatchingResourceSites(resourceType);
    let nearestSite = candidateSites[0];
    if (!nearestSite) {
      const virtualSite = {
        id: `virtual_site_${city.id}_${resourceType}`,
        type: resourceType,
        x: Math.min(940, Math.max(60, (city.x || 500) + 95)),
        y: Math.min(940, Math.max(60, (city.y || 500) + 75)),
        stock: 200,
        maxStock: 200
      };
      state.resourceSites.push(virtualSite);
      nearestSite = virtualSite;
    } else {
      let bestDist = Math.hypot((nearestSite.x || 0) - (city.x || 0), (nearestSite.y || 0) - (city.y || 0));
      for (const s of candidateSites) {
        const d = Math.hypot((s.x || 0) - (city.x || 0), (s.y || 0) - (city.y || 0));
        if (d < bestDist) {
          bestDist = d;
          nearestSite = s;
        }
      }
    }

    const dist = Math.hypot((nearestSite.x || 0) - (city.x || 0), (nearestSite.y || 0) - (city.y || 0));
    const reducePct = getFarmTimeReductionPercent(city.farmLevel || 0);
    const speedFactor = Math.max(0.5, 1 - reducePct / 100);
    const baseTravel = Math.max(4.5, Math.min(14.0, dist / 24));
    const adjustedTravel = Math.max(2.5, baseTravel * speedFactor);
    const expectedLoad = estimateYieldForTroops(city, resourceType, troopsToSend);

    city.units -= troopsToSend;
    state.gold = Math.max(0, state.gold - goldCost);

    state.workerTeams.push({
      id: `supply_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      factionId: PLAYER_FACTION,
      sourceId: city.id,
      siteId: nearestSite.id,
      type: resourceType,
      workers: troopsToSend,
      status: 'travelling',
      elapsed: 0,
      travelDuration: adjustedTravel,
      workElapsed: 0,
      workDuration: Math.max(2.0, 4.0 * speedFactor),
      carried: 0,
      targetLoad: expectedLoad,
      farmReduced: true,
      customBalanced: true
    });

    const typeLabel = resourceType === 'wood' ? 'Đốn Gỗ Rừng' : resourceType === 'food' ? 'Săn Bắn Thú' : 'Canh Tác Rẫy';
    const totalRoundTrip = Math.round(adjustedTravel * 2 + Math.max(2.0, 4.0 * speedFactor));
    state.lastAction = {
      territoryId: city.id,
      message: `👷 Đã phái ${troopsToSend} lính đi ${typeLabel} (${totalRoundTrip}s · thu ~${expectedLoad})!`
    };
    lastInteriorKey = '';
    lastHudKey = '';
    syncCityInterior();
    syncHud();
    return true;
  }

  buttons.wood?.addEventListener('click', () => {
    if (interiorCityId) dispatchCustomSupplyTeam(interiorCityId, 'wood');
  });
  buttons.food?.addEventListener('click', () => {
    if (interiorCityId) dispatchCustomSupplyTeam(interiorCityId, 'food');
  });
  buttons.farm?.addEventListener('click', () => {
    if (interiorCityId) dispatchCustomSupplyTeam(interiorCityId, 'farm');
  });

  let lastPlayerGoldSnapshot = state.gold;
  let initializedCapCheck = false;

  function enforceBalancedEconomyAndCaps(deltaSeconds) {
    if (mode !== 'play' || state.winner) return;

    if (!initializedCapCheck) {
      initializedCapCheck = true;
      for (const city of state.territories) {
        if (city.owner === 'neutral') continue;
        const cap = getCityTroopCap(city);
        if (city.units > cap) city.units = cap;
      }
      const initialGoldCap = getFactionTotalGoldCap(state, PLAYER_FACTION);
      if (state.gold > initialGoldCap) state.gold = initialGoldCap;
      lastPlayerGoldSnapshot = state.gold;
    }

    const playerHasFood = state.food > 0;
    for (const city of state.territories) {
      if (!city.owner || city.owner === 'neutral') continue;
      const cap = getCityTroopCap(city);
      const regen = getCityTroopRegenRate(city, city.owner === PLAYER_FACTION ? playerHasFood : true);

      if (typeof city._prevUnits === 'number') {
        const engineDelta = city.units - city._prevUnits;
        if (engineDelta > 0 && engineDelta < 15) {
          const targetUnits = Math.min(cap, city._prevUnits + regen * deltaSeconds);
          city.units = targetUnits;
        } else if (engineDelta >= 0 && engineDelta < 0.001 && city.units < cap) {
          city.units = Math.min(cap, city.units + regen * deltaSeconds);
        }
      } else if (city.units < cap) {
        city.units = Math.min(cap, city.units + regen * deltaSeconds);
      }

      if (city.units > cap) city.units = cap;
      city._prevUnits = city.units;
    }

    const playerCities = state.territories.filter((c) => c.owner === PLAYER_FACTION);
    const totalGoldCap = getFactionTotalGoldCap(state, PLAYER_FACTION);

    let passiveGoldPerSec = 0;
    for (const c of playerCities) passiveGoldPerSec += getCityGoldIncomeRate(c);

    if (state.gold > lastPlayerGoldSnapshot) {
      const rawGain = state.gold - lastPlayerGoldSnapshot;
      const cappedPassiveGain = passiveGoldPerSec * deltaSeconds;
      if (rawGain > cappedPassiveGain * 1.35) {
        state.gold = lastPlayerGoldSnapshot + cappedPassiveGain;
      }
    }

    if (state.gold > totalGoldCap) {
      state.gold = totalGoldCap;
    }
    lastPlayerGoldSnapshot = state.gold;

    for (let i = state.workerTeams.length - 1; i >= 0; i -= 1) {
      const team = state.workerTeams[i];
      if ((team.factionId || PLAYER_FACTION) !== PLAYER_FACTION) continue;

      if (team.customBalanced) {
        if (team.status === 'travelling') {
          team.elapsed += deltaSeconds;
          if (team.elapsed >= team.travelDuration) {
            team.status = 'working';
            team.workElapsed = 0;
          }
        } else if (team.status === 'working') {
          team.workElapsed = (team.workElapsed || 0) + deltaSeconds;
          const site = state.resourceSites.find((s) => s.id === team.siteId);
          if (team.workElapsed >= (team.workDuration || 4.0)) {
            const availableStock = site && typeof site.stock === 'number' ? Math.max(0, Math.floor(site.stock)) : team.targetLoad;
            const harvested = Math.max(3, Math.min(team.targetLoad || 12, availableStock > 0 ? availableStock : team.targetLoad));
            if (site && typeof site.stock === 'number' && site.stock > 0) {
              site.stock = Math.max(0, site.stock - harvested);
            }
            team.carried = harvested;
            team.status = 'returning';
            team.elapsed = 0;
          }
        } else if (team.status === 'returning') {
          team.elapsed += deltaSeconds;
          if (team.elapsed >= team.travelDuration) {
            const gain = Math.floor(team.carried || 0);
            if (team.type === 'wood') state.wood += gain;
            else state.food += gain;

            const homeCity = state.territories.find((c) => c.id === team.sourceId);
            if (homeCity && homeCity.owner === PLAYER_FACTION) {
              homeCity.units = Math.min(getCityTroopCap(homeCity), homeCity.units + team.workers);
              homeCity._prevUnits = homeCity.units;
            }
            state.workerTeams.splice(i, 1);
            lastHudKey = '';
            lastInteriorKey = '';
          }
        }
      } else {
        const sourceCity = state.territories.find((c) => c.id === team.sourceId);
        if (team.travelDuration && team.travelDuration < 5.5) {
          const ratio = 6.0 / team.travelDuration;
          team.travelDuration = 6.0;
          team.elapsed = (team.elapsed || 0) * ratio;
        }
        const reducePct = getFarmTimeReductionPercent(sourceCity?.farmLevel || 0);
        if (reducePct > 0) {
          const bonusMultiplier = (1 / (1 - reducePct / 100)) - 1;
          if (team.status === 'travelling' || team.status === 'returning') {
            team.elapsed = (team.elapsed || 0) + deltaSeconds * bonusMultiplier;
          } else if (team.status === 'working' && typeof team.workElapsed === 'number') {
            team.workElapsed += deltaSeconds * bonusMultiplier;
          }
        }
      }
    }
  }

  function isCityIntelVisible(city) {
    if (!city) return false;
    if (city.owner === PLAYER_FACTION || city.owner === 'neutral') return true;
    const nowTime = state.elapsed || elapsed;
    const localExp = localScoutExpiry.get(city.id) || 0;
    const stateExp = state.scoutedCities?.[city.id] || 0;
    return Math.max(localExp, stateExp) > nowTime;
  }

  function getScoutRemainingSeconds(city) {
    if (!city || city.owner === PLAYER_FACTION || city.owner === 'neutral') return 0;
    const nowTime = state.elapsed || elapsed;
    const exp = Math.max(localScoutExpiry.get(city.id) || 0, state.scoutedCities?.[city.id] || 0);
    return Math.max(0, Math.ceil(exp - nowTime));
  }

  function buildSingleCityAttackOrder(targetId, forcedSourceId = null) {
    const target = state.territories.find((entry) => entry.id === targetId);
    if (!target || isProtectedCapital(state, target)) return null;

    const sourceId = forcedSourceId || state.pendingSourceId || state.selectedSource;
    const attacker = state.territories.find((c) => c.id === sourceId && c.owner === PLAYER_FACTION);
    if (!attacker || attacker.id === target.id || Math.floor(attacker.units) <= 1) return null;

    const isReinforce = target.owner === PLAYER_FACTION;
    const maxTroops = Math.max(1, Math.floor(attacker.units) - 1);
    const targetDefense = isReinforce
      ? Math.max(0, getCityTroopCap(target) - Math.floor(target.units))
      : Math.max(1, Math.floor((target.units + (target.guardUnits || 0)) * (1 + getDefenseBonus(target.level))));
    const minCaptureTroops = isReinforce
      ? Math.max(1, Math.min(maxTroops, targetDefense || Math.ceil(maxTroops * 0.5)))
      : Math.max(1, Math.ceil(targetDefense / Math.max(0.5, getAttackMultiplier(attacker.level))) + 1);

    return {
      isReinforce,
      sourceId: attacker.id,
      sourceName: attacker.name,
      targetId: target.id,
      targetName: target.name,
      maxTroops,
      targetDefense,
      minCaptureTroops,
      canCaptureWithMax: maxTroops >= minCaptureTroops,
      recommendedTroops: Math.min(maxTroops, minCaptureTroops)
    };
  }

  function dispatchMarchDirect(sourceId, targetId, troopsCount, handlers = null) {
    const src = state.territories.find((c) => c.id === sourceId && c.owner === PLAYER_FACTION);
    const tgt = state.territories.find((c) => c.id === targetId);
    if (!src || !tgt || src.id === tgt.id) return false;
    if (isProtectedCapital(state, tgt)) {
      state.lastAction = { territoryId: tgt.id, message: `🛡️ ${tgt.name} đang được bảo hộ thủ đô!` };
      lastHudKey = '';
      syncHud();
      return false;
    }

    const maxSend = Math.max(0, Math.floor(src.units) - 1);
    const troops = Math.max(1, Math.min(maxSend, Math.floor(troopsCount)));
    if (maxSend < 1 || troops < 1) {
      state.lastAction = { territoryId: src.id, message: `⚠️ ${src.name} cần tối thiểu 2 quân để xuất binh!` };
      lastHudKey = '';
      syncHud();
      return false;
    }

    const isReinforce = tgt.owner === PLAYER_FACTION;
    if (isReinforce) {
      src.units -= troops;
      src._prevUnits = src.units;
      const dist = Math.hypot((tgt.x || 0) - (src.x || 0), (tgt.y || 0) - (src.y || 0));
      state.marches.push({
        id: `reinforce_${Date.now()}_${src.id}_${Math.floor(Math.random() * 1000)}`,
        factionId: PLAYER_FACTION,
        sourceId: src.id,
        targetId: tgt.id,
        troops,
        unitClass: (src.barracksLevel || 1) >= 4 ? 'knights' : (src.barracksLevel || 1) >= 3 ? 'cavalry' : 'infantry',
        elapsed: 0,
        duration: Math.max(2.0, Math.min(6.5, dist / 65)),
        isReinforcement: true
      });
      soundEngine.playMarchHorn();
      state.lastAction = {
        territoryId: tgt.id,
        message: `🛡️ ${src.name} điều ${troops} quân tiếp viện sang ${tgt.name}!`
      };
      lastHudKey = '';
      syncHud();
      return true;
    }

    const order = buildSingleCityAttackOrder(tgt.id, src.id);
    const confirmed = order && handlers?.onConfirmDeployment?.({ ...order, troops });
    if (!confirmed) {
      src.units -= troops;
      src._prevUnits = src.units;
      const dist = Math.hypot((tgt.x || 0) - (src.x || 0), (tgt.y || 0) - (src.y || 0));
      state.marches.push({
        id: `march_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        factionId: PLAYER_FACTION,
        sourceId: src.id,
        targetId: tgt.id,
        troops,
        unitClass: (src.barracksLevel || 1) >= 4 ? 'knights' : (src.barracksLevel || 1) >= 3 ? 'cavalry' : 'infantry',
        elapsed: 0,
        duration: Math.max(2.0, Math.min(6.5, dist / 65)),
        isFallbackAttack: true
      });
      soundEngine.playMarchHorn();
      state.lastAction = {
        territoryId: tgt.id,
        message: `⚔️ ${src.name} xuất ${troops} quân tiến đánh ${tgt.name}!`
      };
      lastHudKey = '';
      syncHud();
    }
    return true;
  }

  function resolveFallbackBattle(march) {
    const source = state.territories.find((c) => c.id === march.sourceId);
    const target = state.territories.find((c) => c.id === march.targetId);
    if (!target) return;

    const atkMult = getAttackMultiplier(source?.level || 1);
    const attackPower = (march.troops || 1) * atkMult;
    const defBonus = getDefenseBonus(target.level || 1);
    const totalDefUnits = (target.units || 0) + (target.guardUnits || 0);
    const defensePower = totalDefUnits * (1 + defBonus);

    if (attackPower > defensePower) {
      const survivors = Math.max(1, Math.round((attackPower - defensePower) / atkMult));
      target.owner = march.factionId || PLAYER_FACTION;
      target.units = Math.min(getCityTroopCap(target), survivors);
      target._prevUnits = target.units;
      target.guardUnits = 0;
      target.isCapital = false;
      state.selectedSource = target.id;
      state.effects.push({
        kind: 'capture',
        factionId: march.factionId || PLAYER_FACTION,
        toId: target.id,
        age: 0,
        duration: 1.2
      });
      state.lastAction = {
        territoryId: target.id,
        message: `🏆 Đã đánh chiếm thành công ${target.name} (còn ${target.units} quân)!`
      };
      const enemiesLeft = state.territories.filter((c) => c.owner !== PLAYER_FACTION && c.owner !== 'neutral').length;
      const nonPlayerLeft = state.territories.filter((c) => c.owner !== PLAYER_FACTION).length;
      if (enemiesLeft === 0 && nonPlayerLeft === 0) {
        state.winner = PLAYER_FACTION;
      }
    } else {
      const remainingDef = Math.max(1, Math.round((defensePower - attackPower) / (1 + defBonus)));
      target.units = Math.min(target.units, remainingDef);
      target._prevUnits = target.units;
      state.effects.push({
        kind: 'defend',
        factionId: march.factionId || PLAYER_FACTION,
        toId: target.id,
        age: 0,
        duration: 1.0
      });
      state.lastAction = {
        territoryId: target.id,
        message: `💥 Đợt tấn công vào ${target.name} bị đẩy lùi (địch còn ~${remainingDef} quân)!`
      };
    }
    lastHudKey = '';
    lastModalKey = '';
  }

  function openCityModal(cityId) {
    if (mode !== 'play') return false;
    const city = state.territories.find((entry) => entry.id === cityId);
    if (!city) return false;
    if (city.owner === PLAYER_FACTION) {
      state.selectedSource = city.id;
    }
    modalCityId = cityId;
    lastModalKey = '';
    hud.fields.cityModal.classList.add('show');
    syncCityModal();
    return true;
  }

  function closeCityModal() {
    modalCityId = null;
    lastModalKey = '';
    hud.fields.cityModal.classList.remove('show');
  }

  buttons.closeCityModal.addEventListener('click', closeCityModal);
  hud.fields.cityModal.addEventListener('click', (e) => {
    if (e.target === hud.fields.cityModal) closeCityModal();
  });

  function isCityBeingScouted(cityId) {
    if (!Array.isArray(state.scouts)) return false;
    return state.scouts.some((s) => (s.targetId === cityId || s.toId === cityId) && (s.factionId || PLAYER_FACTION) === PLAYER_FACTION);
  }

  function syncCityModal() {
    if (!modalCityId) return;
    const city = state.territories.find((entry) => entry.id === modalCityId);
    if (!city) {
      closeCityModal();
      return;
    }
    const owned = city.owner === PLAYER_FACTION;
    const revealed = isCityIntelVisible(city);
    const scoutSeconds = getScoutRemainingSeconds(city);
    const isScoutingNow = isCityBeingScouted(city.id);
    const activeAttacker = getSelectedPlayerCity();

    const defBonusPct = Math.round(getDefenseBonus(city.level) * 100);
    const totalUnits = Math.floor(city.units);
    const cityTroopCap = getCityTroopCap(city);
    const cityGoldCap = getCityGoldCap(city);
    const guardUnits = Math.floor(city.guardUnits || 0);
    const regenRate = getCityTroopRegenRate(city, state.food > 0).toFixed(1);
    const defPower = Math.floor((totalUnits + guardUnits) * (1 + getDefenseBonus(city.level)));
    const capital = isProtectedCapital(state, city);
    const singleOrder = !owned ? buildSingleCityAttackOrder(city.id, activeAttacker?.id) : null;
    const canAttackTarget = owned ? totalUnits > 1 : Boolean(singleOrder);

    let gatherableUnits = 0;
    let gatherableCities = 0;
    if (owned) {
      for (const ally of state.territories) {
        if (ally.id === city.id || ally.owner !== PLAYER_FACTION) continue;
        if (Math.hypot(ally.x - city.x, ally.y - city.y) <= GATHER_RADIUS_MAP_UNITS && Math.floor(ally.units) > MIN_GARRISON_KEEP) {
          gatherableUnits += Math.floor(ally.units - MIN_GARRISON_KEEP);
          gatherableCities += 1;
        }
      }
    }

    const key = [
      city.id, city.owner, city.level, cityTroopCap, cityGoldCap, regenRate,
      revealed ? totalUnits : '?',
      revealed ? guardUnits : '?',
      revealed, scoutSeconds, isScoutingNow, gatherableUnits,
      activeAttacker?.id, Math.floor(activeAttacker?.units || 0),
      Math.floor(state.gold), Math.floor(state.wood), Math.floor(state.food),
      state.capitalProtected, state.winner,
      canAttackTarget
    ].join('|');
    if (key === lastModalKey) return;
    lastModalKey = key;

    const tint = ownerColor(city.owner, config);
    hud.fields.modalOwnerBadge.style.background = tint;
    hud.fields.modalOwnerBadge.style.color = '#ffffff';
    setText(hud.fields.modalOwnerBadge, ownerLabel(city.owner));
    setText(hud.fields.modalCityName, city.name);

    setText(hud.fields.modalLevel, `Cấp ${city.level}`);
    setText(hud.fields.modalCapNote, capital ? '🛡️ Thủ đô bảo hộ' : `Kho vàng: +${cityGoldCap}`);

    hud.fields.modalUnitsBox.classList.toggle('fog', !revealed);
    hud.fields.modalDefBox.classList.toggle('fog', !revealed);

    if (revealed) {
      setText(hud.fields.modalUnits, `${totalUnits} / ${cityTroopCap}`);
      setText(hud.fields.modalGuardSmall, owned ? `+${regenRate} lính/s · +${guardUnits} gác` : `+${guardUnits} ngoài thành`);
      setText(hud.fields.modalDef, `+${defBonusPct}%`);
      setText(hud.fields.modalDefPower, `Lực thủ: ${defPower}`);
    } else {
      setText(hud.fields.modalUnits, '???');
      setText(hud.fields.modalGuardSmall, 'Chưa rõ quân số');
      setText(hud.fields.modalDef, '???');
      setText(hud.fields.modalDefPower, 'Lực thủ: ???');
    }

    hud.fields.modalIntelBanner.classList.toggle('visible', !owned);
    hud.fields.modalIntelBanner.classList.toggle('revealed', !owned && revealed);
    if (!owned) {
      if (revealed) {
        setText(hud.fields.modalIntelText, `👁️ Đã do thám thành công! Tin tình báo còn hiệu lực ${scoutSeconds}s.`);
      } else if (isScoutingNow) {
        setText(hud.fields.modalIntelText, '🐎 Trinh sát đang phi ngựa tới thành này để do thám...');
      } else {
        setText(hud.fields.modalIntelText, '🌫️ Sương mù tình báo: Cử trinh sát để soi quân số & lực thủ DEF.');
      }
    }

    hud.fields.modalGuardRow.style.display = owned ? 'flex' : 'none';
    setText(hud.fields.modalGuardDetail, `Tuần tra: ${guardUnits} lính · Trại: ${totalUnits}/${cityTroopCap} lính`);
    buttons.mapGuardOut.disabled = !owned || totalUnits <= 0 || Boolean(state.winner);
    buttons.mapGuardIn.disabled = !owned || guardUnits <= 0 || Boolean(state.winner);

    buttons.scoutCity.style.display = owned ? 'none' : 'flex';
    buttons.gatherTroops.style.display = owned ? 'flex' : 'none';
    buttons.upgrade.style.display = owned ? 'flex' : 'none';
    buttons.modalEnterCity.style.display = owned ? 'flex' : 'none';

    if (owned) {
      const canReceiveMore = totalUnits < cityTroopCap;
      buttons.gatherTroops.disabled = gatherableUnits <= 0 || !canReceiveMore || Boolean(state.winner);
      setText(
        hud.fields.modalGatherHint,
        !canReceiveMore ? 'Thành đã đầy trần quân' : gatherableUnits > 0 ? `+${Math.min(gatherableUnits, cityTroopCap - totalUnits)} quân (${gatherableCities} thành)` : 'Không có quân lân cận'
      );
    } else {
      const canAffordScout = state.gold >= 15 && state.food >= 20 && !isScoutingNow && !state.winner;
      buttons.scoutCity.disabled = !canAffordScout;
      setText(
        hud.fields.modalScoutHint,
        isScoutingNow ? 'Đang chạy tới...' : revealed ? 'Làm mới (15V + 20🍖)' : '15V + 20🍖 · Soi quân địch'
      );
    }

    const goldCost = getUpgradeCost(city.level);
    const woodCost = getUpgradeWoodCost(city.level);
    setText(hud.fields.upgradeCost, city.level >= MAX_CITY_LEVEL ? 'Đã tối đa' : `${goldCost}V + ${woodCost}G (+25 trần & +0.4/s)`);
    buttons.upgrade.disabled = !owned || Boolean(state.winner) || city.level >= MAX_CITY_LEVEL || state.gold < goldCost || state.wood < woodCost;

    if (owned) {
      buttons.attackMode.disabled = Boolean(state.winner) || totalUnits <= 1;
      setText(hud.fields.modalAttackHint, `Chỉ thành ${city.name} xuất quân`);
    } else {
      buttons.attackMode.disabled = Boolean(state.winner) || !canAttackTarget;
      setText(
        hud.fields.modalAttackHint,
        capital
          ? 'Đang được bảo hộ'
          : canAttackTarget
            ? `Đánh từ ${activeAttacker.name} (${Math.floor(activeAttacker.units)} quân)`
            : `${activeAttacker?.name || 'Thành đang chọn'} cần >1 quân`
      );
    }
  }

  function setDeploymentCount(value) {
    if (!activeDeployment) return;
    const amount = Math.max(1, Math.min(activeDeployment.maxTroops, Math.floor(Number(value) || 1)));
    buttons.troopSlider.value = String(amount);
    hud.fields.deployCount.textContent = String(amount);
    const source = state.territories.find((city) => city.id === activeDeployment.sourceId);
    const target = state.territories.find((city) => city.id === activeDeployment.targetId);
    const revealed = isCityIntelVisible(target);
    const strength = source ? Math.floor(amount * getAttackMultiplier(source.level)) : amount;
    if (revealed) {
      hud.fields.deployStrength.textContent = `LỰC ĐÁNH ${strength} · PHÒNG THỦ ${activeDeployment.targetDefense}`;
      const canCapture = strength >= activeDeployment.targetDefense;
      hud.fields.deployStrengthPanel.classList.toggle('can-capture', canCapture);
      hud.fields.deployStrengthPanel.classList.toggle('cannot-capture', !canCapture);
    } else {
      hud.fields.deployStrength.textContent = `LỰC ĐÁNH ${strength} · PHÒNG THỦ ???`;
      hud.fields.deployStrengthPanel.classList.remove('can-capture', 'cannot-capture');
    }
  }

  function openDeployment(order) {
    closeCityModal();
    activeDeployment = order;
    const target = state.territories.find((city) => city.id === order.targetId);
    const isReinforce = Boolean(order.isReinforce || target?.owner === PLAYER_FACTION);
    const revealed = isReinforce || isCityIntelVisible(target);
    if (hud.fields.deployKicker) {
      hud.fields.deployKicker.textContent = isReinforce ? 'LỆNH ĐIỀU QUÂN TIẾP VIỆN' : 'LỆNH XUẤT CHINH ĐỘC LẬP';
    }
    hud.fields.deployTitle.textContent = order.targetName;
    const source = state.territories.find((city) => city.id === activeDeployment.sourceId);
    hud.fields.deployMeta.textContent = isReinforce
      ? `Chuyển quân từ ${order.sourceName} (${Math.floor(source?.units || 0)} quân)  →  ${order.targetName} (${Math.floor(target?.units || 0)}/${getCityTroopCap(target)})`
      : revealed
        ? `Thành xuất quân: ${order.sourceName} (${Math.floor(source?.units || 0)} quân)  →  Địch thủ ${order.targetDefense}`
        : `Thành xuất quân: ${order.sourceName} (${Math.floor(source?.units || 0)} quân)  →  Địch chưa do thám (DEF ???)`;
    hud.fields.deployAdvice.textContent = isReinforce
      ? `Sức chứa còn trống tại ${order.targetName}: ${order.targetDefense} lính.`
      : !revealed
        ? 'Chưa rõ quân số địch! Có thể cử trinh sát soi trước hoặc điều lượng quân an toàn.'
        : order.canCaptureWithMax
          ? `Tối thiểu ${order.minCaptureTroops} quân để vượt phòng thủ.`
          : `Chưa đủ quân để chiếm ngay · tối đa có thể điều ${order.maxTroops} quân.`;
    buttons.troopSlider.min = '1';
    buttons.troopSlider.max = String(order.maxTroops);
    buttons.troopRecommended.textContent = isReinforce ? 'ĐỦ TRẦN THÀNH' : !revealed ? '50% QUÂN' : order.canCaptureWithMax ? 'ĐỦ ĐỂ CHIẾM' : 'GỬI TỐI ĐA';
    buttons.deployConfirm.textContent = isReinforce ? 'CHUYỂN QUÂN' : 'XUẤT QUÂN ĐÁNH';
    hud.fields.deployMax.textContent = `${order.maxTroops} tối đa`;
    hud.deployment.classList.add('show');
    const initialCount = isReinforce
      ? Math.max(1, Math.min(order.maxTroops, order.targetDefense || Math.floor(order.maxTroops * 0.5)))
      : revealed ? order.recommendedTroops : Math.max(1, Math.floor(order.maxTroops * 0.5));
    setDeploymentCount(initialCount);
  }

  function closeDeployment() {
    activeDeployment = null;
    hud.deployment.classList.remove('show');
  }

  function openCapitalConfirm() {
    hud.capitalConfirm.classList.add('show');
  }

  function closeCapitalConfirm() {
    hud.capitalConfirm.classList.remove('show');
  }

  function openRestartConfirm() {
    hud.restartConfirm.classList.add('show');
  }

  function closeRestartConfirm() {
    hud.restartConfirm.classList.remove('show');
  }

  function cityWorldPosition(city) {
    return worldPosition(city);
  }

  function focusHomeCity() {
    const home = state.territories.find((city) => city.id === STARTING_CITY_IDS.player)
      || state.territories.find((city) => city.owner === PLAYER_FACTION)
      || state.territories[0];
    if (!home) return;
    panVelocityX = 0;
    panVelocityZ = 0;
    const target = cityWorldPosition(home);
    const shiftX = target.x - cameraTarget.x;
    const shiftZ = target.z - cameraTarget.z;
    camera.position.x += shiftX;
    camera.position.z += shiftZ;
    cameraTarget.x = target.x;
    cameraTarget.z = target.z;
    camera.lookAt(cameraTarget);
  }
  buttons.home.addEventListener('click', focusHomeCity);

  function syncCityVisuals() {
    const zoomedFar = viewHeight > 25;
    const zoomedOutOverview = viewHeight > 30;
    const activeAttacker = getSelectedPlayerCity();

    for (const city of state.territories) {
      const visual = cityVisuals.get(city.id);
      if (!visual) continue;
      const position = cityWorldPosition(city);
      visual.group.position.set(position.x, 0, position.z);

      const inView = isWithinView(position.x, position.z, 2.5);
      visual.group.visible = inView;

      const isAlly = city.owner === PLAYER_FACTION;
      const cityTint = ownerColor(city.owner, config);
      updateTerritoryRegionOwner(territoryRegions, city.id, city.owner, cityTint);

      if (!inView) continue;

      const fMats = getFactionMats(city.owner);
      if (visual.owner !== city.owner) {
        visual.owner = city.owner;
        visual.tile.material.color.set(cityTint);
        visual.tile.material.opacity = isAlly ? 0.34 : 0.2;
        visual.edgeRing.material.color.set(cityTint);
        visual.edgeRing.material.opacity = isAlly ? 0.92 : 0.72;
        visual.fortress.traverse((obj) => {
          if (obj.isMesh && obj.geometry?.type === 'PlaneGeometry') {
            obj.material = fMats.flag;
          }
        });
        visual.garrison.traverse((obj) => {
          if (obj.isMesh && obj.material?.isMeshStandardMaterial && obj.material.roughness === 0.78) {
            obj.material = fMats.body;
          }
        });
      }

      const isSelected = city.id === state.selectedSource || city.id === state.selectedTarget || city.id === state.pendingSourceId;
      visual.ring.visible = isSelected;
      if (isSelected) {
        visual.ring.material.color.set(city.id === state.selectedTarget ? '#f6b95a' : city.id === state.pendingSourceId ? '#ff7675' : '#58c4ff');
      }

      const currentSkinTier = getBarracksSkinInfo(city.barracksLevel || 1).tier;
      if (visual.barracksSkinTier !== currentSkinTier) {
        visual.group.remove(visual.garrison);
        visual.group.remove(visual.guardGroup);
        disposeObjectTree(visual.garrison, sharedFortMatSet);
        disposeObjectTree(visual.guardGroup, sharedFortMatSet);
        const rebuilt = buildCitySquads(city.owner, city.barracksLevel || 1, city.level);
        visual.garrison = rebuilt.garrison;
        visual.guardGroup = rebuilt.guardGroup;
        visual.group.add(visual.garrison);
        visual.group.add(visual.guardGroup);
        visual.barracksSkinTier = currentSkinTier;
      }

      if (visual.fortressLevel !== city.level) {
        visual.group.remove(visual.fortress);
        disposeObjectTree(visual.fortress, sharedFortMatSet);
        visual.fortress = createFortress(THREE, city.owner, config, city.level, sharedFortMats, fMats.flag);
        visual.fortress.position.y = -0.112;
        visual.group.add(visual.fortress);
        visual.fortressLevel = city.level;
      }

      const fortressScale = getFortressScaleForLevel(city.level);
      const bodyScale = 0.76 * (1 + 0.24 * Math.log2(Math.max(1, city.level)));
      visual.fortress.scale.setScalar(fortressScale);
      visual.fortress.userData.body.scale.set(1, bodyScale, 1);

      positionCitySquadsAroundWalls(visual.garrison, visual.guardGroup, visual.guardRing, fortressScale);

      visual.garrison.visible = !zoomedFar;
      const revealed = isCityIntelVisible(city);
      const guardCount = Math.floor(city.guardUnits || 0);
      visual.guardGroup.visible = !zoomedFar && revealed && guardCount > 0;
      visual.guardRing.visible = revealed && guardCount > 0;
      if (visual.guardGroup.visible) {
        visual.guardGroup.children.forEach((guard, idx) => {
          guard.visible = idx < Math.min(4, guardCount);
        });
      }

      if (!zoomedFar) {
        for (const flag of visual.fortress.userData.flagCloths) {
          flag.rotation.y = Math.sin(elapsed * 3.2 + flag.userData.wavePhase) * 0.2;
        }
      }

      const distFromCenter = Math.hypot(position.x - cameraTarget.x, position.z - cameraTarget.z);
      const showLabel = !zoomedOutOverview || isSelected || isAlly || distFromCenter < 11.5;
      visual.label.sprite.visible = showLabel;

      if (showLabel) {
        const tallestDetail = city.level >= 5 ? 2.15 : city.level >= 4 ? 1.95 : city.level >= 3 ? 1.4 : city.level >= 2 ? 1.4 : 0.9;
        const labelClearance = tallestDetail * bodyScale * visual.fortress.scale.y + 0.45;
        visual.label.sprite.position.y = Math.max(1.92 + Math.max(0, bodyScale - 0.76) * 1.75, labelClearance);
        const canAttackMarker = !isAlly && getAttackAvailability(state, city, activeAttacker?.id).canAttack;
        const actionMarker = mode !== 'play' ? null
          : isProtectedCapital(state, city) ? 'capital'
            : isAlly ? 'ally'
              : (canAttackMarker ? 'attackable' : 'blocked');
        const cap = getCityTroopCap(city);
        const displayUnits = revealed ? (isAlly ? `${Math.floor(city.units)}/${cap}` : `${Math.floor(city.units)} quân`) : '??? quân';
        const guardLabel = revealed && guardCount ? ` · +${guardCount}` : '';
        const cacheKey = `${city.name}|${displayUnits}|${guardLabel}|${city.level}|${city.owner}|${cityTint}|${actionMarker || ''}`;
        if (cacheKey !== visual.cacheKey) {
          paintLabel(visual.label, city.name, `${displayUnits}${guardLabel} · C${city.level}`, cityTint, actionMarker, isAlly);
          visual.cacheKey = cacheKey;
        }
      }
    }
  }

  function createWorkerVisual(team) {
    const group = new THREE.Group();
    const shadow = new THREE.Mesh(contactShadow.geometry, contactShadow.material);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    shadow.scale.set(0.65, 0.55, 1);
    group.add(shadow);
    const toolType = team.type === 'wood' ? 'axe' : team.type === 'farm' ? 'hoe' : 'spear';
    const factionId = team.factionId || PLAYER_FACTION;
    const sourceCity = state.territories.find((c) => c.id === team.sourceId);
    const bLvl = sourceCity?.barracksLevel || 1;
    const fMats = getFactionMats(factionId);
    const workerMaterials = { ...materials, soldierBody: fMats.body, helmet: fMats.helmet };
    const model = createSoldier(THREE, workerMaterials, toolType, bLvl, unitGeo, sharedSkinMats);
    model.scale.setScalar(0.84);
    group.add(model);
    group.userData.model = model;
    group.userData.skinTier = getBarracksSkinInfo(bLvl).tier;
    group.userData.factionId = factionId;
    group.userData.labelCache = '';

    if (factionId === PLAYER_FACTION) {
      group.userData.label = makeRoundedLabel(THREE, 150, 52);
      group.userData.label.sprite.scale.set(1.0, 0.34, 1);
      group.userData.label.sprite.position.set(0, 1.25, 0);
      const workerTitle = team.type === 'wood' ? 'TIỀU PHU' : team.type === 'farm' ? 'NÔNG DÂN' : 'THỢ SĂN';
      paintLabel(group.userData.label, workerTitle, `${team.workers} lính`, ownerColor(factionId, config), null, true);
      group.add(group.userData.label.sprite);
    }
    scene.add(group);
    return group;
  }

  function animateWarriorPose(warrior, time, isMoving, isWorking = false) {
    if (!warrior) return;
    if (isMoving) {
      const stride = Math.sin(time * 9.5);
      if (warrior.userData.leftLeg) warrior.userData.leftLeg.rotation.x = stride * 0.52;
      if (warrior.userData.rightLeg) warrior.userData.rightLeg.rotation.x = -stride * 0.52;
      if (warrior.userData.leftArm) warrior.userData.leftArm.rotation.x = -stride * 0.3;
      if (warrior.userData.rightArm) warrior.userData.rightArm.rotation.x = stride * 0.25;
    } else if (isWorking) {
      const chop = Math.sin(time * 8.5) * 0.65;
      if (warrior.userData.leftLeg) warrior.userData.leftLeg.rotation.x = 0;
      if (warrior.userData.rightLeg) warrior.userData.rightLeg.rotation.x = 0;
      if (warrior.userData.rightArm) warrior.userData.rightArm.rotation.x = chop - 0.2;
    } else {
      if (warrior.userData.leftLeg) warrior.userData.leftLeg.rotation.x = 0;
      if (warrior.userData.rightLeg) warrior.userData.rightLeg.rotation.x = 0;
      if (warrior.userData.rightArm) warrior.userData.rightArm.rotation.x = 0;
    }
  }

  function animateHorsePose(horse, time) {
    if (!horse) return;
    for (const leg of horse.userData.legs || []) {
      leg.rotation.x = Math.sin(time * 13 + leg.userData.phase) * 0.58;
    }
  }

  function syncWorkerVisuals() {
    const zoomedFar = viewHeight > 25;
    const currentIds = new Set(state.workerTeams.map((team) => team.id));
    for (const [id, visual] of workerVisuals) {
      if (!currentIds.has(id)) {
        scene.remove(visual);
        if (visual.userData.label) {
          visual.userData.label.texture.dispose();
          visual.userData.label.sprite.material.dispose();
        }
        workerVisuals.delete(id);
      }
    }
    for (const team of state.workerTeams) {
      const factionId = team.factionId || PLAYER_FACTION;
      const isPlayerWorker = factionId === PLAYER_FACTION;

      if (zoomedFar && !isPlayerWorker) {
        const existing = workerVisuals.get(team.id);
        if (existing) existing.visible = false;
        continue;
      }

      const source = state.territories.find((entry) => entry.id === team.sourceId);
      const currentSkinTier = getBarracksSkinInfo(source?.barracksLevel || 1).tier;
      let visual = workerVisuals.get(team.id);
      if (visual && visual.userData.skinTier !== currentSkinTier) {
        scene.remove(visual);
        if (visual.userData.label) {
          visual.userData.label.texture.dispose();
          visual.userData.label.sprite.material.dispose();
        }
        workerVisuals.delete(team.id);
        visual = null;
      }
      if (!visual) {
        visual = createWorkerVisual(team);
        workerVisuals.set(team.id, visual);
      }
      const site = state.resourceSites.find((entry) => entry.id === team.siteId);
      const sitePosition = site ? worldPosition(site) : { x: 0, z: 0 };
      let x = sitePosition.x;
      let z = sitePosition.z;
      let facingAngle = Math.PI / 2;
      const isTravelling = (team.status === 'travelling' || team.status === 'returning') && Boolean(source);
      if (isTravelling) {
        const homePosition = worldPosition(source);
        const returnStart = team.returnFrom ? worldPosition(team.returnFrom) : sitePosition;
        const travelStart = team.travelFrom ? worldPosition(team.travelFrom) : homePosition;
        const progress = Math.max(0, Math.min(1, team.elapsed / Math.max(0.1, team.travelDuration)));
        const from = team.status === 'returning' ? returnStart : travelStart;
        const to = team.status === 'returning' ? homePosition : sitePosition;
        const safePos = computeWallSafePosition(
          from,
          to,
          progress,
          state.territories,
          team.status === 'returning' ? null : source.id,
          team.status === 'returning' ? source.id : null
        );
        x = safePos.x;
        z = safePos.z;
        facingAngle = Math.atan2(to.x - from.x, to.z - from.z);
      }

      const inView = isWithinView(x, z, 2.0);
      visual.visible = inView;
      if (!inView) continue;

      visual.position.set(x, -0.12, z);
      visual.rotation.y = isTravelling ? facingAngle : Math.PI / 2;

      if (!zoomedFar) {
        animateWarriorPose(visual.userData.model, elapsed + (Number(team.id) || 0), isTravelling, team.status === 'working');
      }

      if (visual.userData.label) {
        visual.userData.label.sprite.visible = !zoomedFar;
        if (!zoomedFar) {
          const label = visual.userData.label;
          const status = team.status === 'returning' ? `VỀ +${Math.floor(team.carried || 0)}`
            : team.status === 'travelling' ? `${team.workers} LÍNH ĐI`
              : team.status === 'waiting' ? `CHỜ · ${Math.floor(team.carried || 0)}`
                : `${team.workers}L · ĐANG THU`;
          const labelKey = `${team.type}|${status}`;
          if (labelKey !== visual.userData.labelCache) {
            const workerTitle = team.type === 'wood' ? 'TIỀU PHU' : team.type === 'farm' ? 'NÔNG DÂN' : 'THỢ SĂN';
            paintLabel(label, workerTitle, status, ownerColor(PLAYER_FACTION, config), null, true);
            visual.userData.labelCache = labelKey;
          }
        }
      }
    }
  }

  function createMarchVisual(march) {
    const group = new THREE.Group();
    const shadow = new THREE.Mesh(contactShadow.geometry, contactShadow.material);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    shadow.scale.set(0.88, 0.72, 1);
    group.add(shadow);
    const sourceCity = state.territories.find((c) => c.id === march.sourceId);
    const bLvl = sourceCity?.barracksLevel || 1;
    const fMats = getFactionMats(march.factionId);
    const marchMats = { ...materials, soldierBody: fMats.body, helmet: fMats.helmet };
    const tint = ownerColor(march.factionId, config);

    const isCavalry = march.unitClass === 'cavalry' || march.unitClass === 'knights' || bLvl >= 3;
    const warriors = [];
    let horseModel = null;
    if (isCavalry) {
      horseModel = createHorse(THREE, marchMats, march.unitClass === 'knights' || bLvl >= 4, bLvl, unitGeo, sharedSkinMats);
      horseModel.scale.setScalar(0.95);
      group.add(horseModel);
    } else {
      const squad = new THREE.Group();
      const formation = [[0, 0.14], [-0.21, -0.06], [0.21, -0.06]];
      for (const [fx, fz] of formation) {
        const soldier = createSoldier(THREE, marchMats, 'spear', bLvl, unitGeo, sharedSkinMats);
        soldier.scale.setScalar(0.76);
        soldier.position.set(fx, 0, fz);
        squad.add(soldier);
        warriors.push(soldier);
      }
      group.add(squad);
    }
    group.userData.warriors = warriors;
    group.userData.horseModel = horseModel;
    group.userData.label = makeRoundedLabel(THREE, 150, 52);
    group.userData.label.sprite.scale.set(1.0, 0.34, 1);
    group.userData.label.sprite.position.set(0, 1.15, 0);
    const unitTag = march.isReinforcement ? 'HỢP BINH' : bLvl >= 4 ? 'CẤM VỆ' : bLvl === 3 ? 'KỴ GIÁP' : bLvl === 2 ? 'GIÁP SẮT' : 'DÂN BINH';
    paintLabel(group.userData.label, `${march.troops}`, `${unitTag} · C${bLvl}`, tint, null, march.factionId === PLAYER_FACTION);
    group.add(group.userData.label.sprite);
    scene.add(group);
    return group;
  }

  function syncMarchVisuals(deltaSeconds = 1 / 60) {
    const zoomedFar = viewHeight > 25;
    const currentIds = new Set(state.marches.map((march) => march.id));
    for (const [id, visual] of marchVisuals) {
      if (!currentIds.has(id)) {
        scene.remove(visual);
        if (visual.userData.label) {
          visual.userData.label.texture.dispose();
          visual.userData.label.sprite.material.dispose();
        }
        marchVisuals.delete(id);
        seenMarches.delete(id);
      }
    }
    for (let i = state.marches.length - 1; i >= 0; i -= 1) {
      const march = state.marches[i];
      if (march.isReinforcement) {
        march.elapsed = (march.elapsed || 0) + deltaSeconds;
        if (march.elapsed >= march.duration) {
          const dest = state.territories.find((c) => c.id === march.targetId);
          if (dest && dest.owner === march.factionId) {
            const cap = getCityTroopCap(dest);
            dest.units = Math.min(cap, dest.units + march.troops);
            dest._prevUnits = dest.units;
          }
          state.marches.splice(i, 1);
          lastHudKey = '';
          lastModalKey = '';
          continue;
        }
      } else if (march.isFallbackAttack) {
        march.elapsed = (march.elapsed || 0) + deltaSeconds;
        if (march.elapsed >= march.duration) {
          resolveFallbackBattle(march);
          state.marches.splice(i, 1);
          continue;
        }
      }

      let visual = marchVisuals.get(march.id);
      if (!visual) {
        visual = createMarchVisual(march);
        marchVisuals.set(march.id, visual);
        if (!seenMarches.has(march.id)) {
          seenMarches.add(march.id);
          if (march.factionId === PLAYER_FACTION && !march.isReinforcement) {
            soundEngine.playMarchHorn();
          }
        }
      }
      const source = state.territories.find((entry) => entry.id === march.sourceId);
      const target = state.territories.find((entry) => entry.id === march.targetId);
      if (!source || !target) continue;
      const from = worldPosition(source);
      const to = worldPosition(target);
      const progress = Math.max(0, Math.min(1, march.elapsed / Math.max(0.1, march.duration)));
      const safePos = computeWallSafePosition(from, to, progress, state.territories, march.sourceId, march.targetId);
      const mx = safePos.x;
      const mz = safePos.z;

      const inView = isWithinView(mx, mz, 2.0);
      visual.visible = inView;
      if (!inView) continue;

      const wobble = zoomedFar ? 0 : Math.abs(Math.sin(elapsed * 11 + i)) * 0.045;
      visual.position.set(mx, -0.11 + wobble, mz);
      visual.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);

      if (!zoomedFar) {
        if (visual.userData.horseModel) {
          animateHorsePose(visual.userData.horseModel, elapsed + i);
        } else {
          visual.userData.warriors.forEach((w, idx) => animateWarriorPose(w, elapsed + i + idx * 0.7, true, false));
        }
        if (Math.random() < 0.08) {
          spawnSmokePuff(mx + (Math.random() - 0.5) * 0.25, 0.04, mz + (Math.random() - 0.5) * 0.25, true);
        }
      }
    }
  }

  function createScoutVisual() {
    const group = new THREE.Group();
    const shadow = new THREE.Mesh(contactShadow.geometry, contactShadow.material);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    shadow.scale.set(0.68, 0.55, 1);
    group.add(shadow);
    const horse = createHorse(THREE, materials, false, 2, unitGeo, sharedSkinMats);
    horse.scale.setScalar(0.82);
    group.add(horse);
    group.userData.horseModel = horse;
    const label = makeRoundedLabel(THREE, 150, 52);
    label.sprite.scale.set(1.0, 0.34, 1);
    label.sprite.position.set(0, 1.15, 0);
    paintLabel(label, 'TRINH SÁT', 'DÒ THÁM', '#7ce7c1', null, true);
    group.add(label.sprite);
    group.userData.label = label;
    scene.add(group);
    return group;
  }

  function syncScoutVisuals(deltaSeconds = 1 / 60) {
    const scouts = Array.isArray(state.scouts) ? state.scouts : [];
    const currentIds = new Set(scouts.map((s) => s.id));
    for (const [id, visual] of scoutVisuals) {
      if (!currentIds.has(id)) {
        scene.remove(visual);
        if (visual.userData.label) {
          visual.userData.label.texture.dispose();
          visual.userData.label.sprite.material.dispose();
        }
        scoutVisuals.delete(id);
      }
    }
    for (let i = scouts.length - 1; i >= 0; i -= 1) {
      const scout = scouts[i];
      const targetId = scout.targetId || scout.toId;
      const sourceId = scout.sourceId || scout.fromId;
      if (typeof scout.id === 'string' && scout.id.startsWith('scout_')) {
        scout.elapsed = (scout.elapsed || 0) + deltaSeconds;
        if (scout.elapsed >= scout.duration) {
          const nowTime = state.elapsed || elapsed;
          localScoutExpiry.set(targetId, nowTime + 90);
          if (!state.scoutedCities) state.scoutedCities = {};
          state.scoutedCities[targetId] = nowTime + 90;
          const targetCity = state.territories.find((c) => c.id === targetId);
          state.lastAction = {
            territoryId: targetId,
            message: `👁️ Trinh sát đã báo về từ ${targetCity?.name || 'thành địch'}: Lộ rõ quân số & DEF trong 90s!`
          };
          scouts.splice(i, 1);
          lastModalKey = '';
          lastHudKey = '';
          syncCityModal();
          syncHud();
          continue;
        }
      }

      let visual = scoutVisuals.get(scout.id);
      if (!visual) {
        visual = createScoutVisual();
        scoutVisuals.set(scout.id, visual);
      }
      const source = state.territories.find((entry) => entry.id === sourceId);
      const target = state.territories.find((entry) => entry.id === targetId);
      if (!source || !target) continue;
      const from = worldPosition(source);
      const to = worldPosition(target);
      const progress = Math.max(0, Math.min(1, scout.elapsed / Math.max(0.1, scout.duration)));
      const safePos = computeWallSafePosition(from, to, progress, state.territories, sourceId, targetId);
      const sx = safePos.x;
      const sz = safePos.z;
      visual.visible = isWithinView(sx, sz, 2.0);
      if (!visual.visible) continue;

      const wobble = Math.abs(Math.sin(elapsed * 14 + i)) * 0.06;
      visual.position.set(sx, -0.11 + wobble, sz);
      visual.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      animateHorsePose(visual.userData.horseModel, elapsed * 1.25 + i);
    }
  }

  function syncNatureAnimations() {
    const zoomedFar = viewHeight > 25;
    for (const group of siteVisuals.values()) {
      const inView = isWithinView(group.position.x, group.position.z, 2.0);
      group.visible = inView;
      if (!inView) continue;

      const site = state.resourceSites.find((entry) => entry.id === group.userData.siteId);
      const hasStock = Boolean(site && (site.stock === undefined || site.stock > 0));
      if (site?.type === 'food') {
        if (group.userData.animals[0]) group.userData.animals[0].visible = hasStock;
        if (group.userData.animals[1]) group.userData.animals[1].visible = hasStock && (site.stock === undefined || site.stock >= 24);
      }
      if (group.userData.farmCropGroup) {
        const field = group.userData.farmCropGroup;
        for (const crop of field.userData.crops || []) crop.visible = hasStock;
      }
      for (const tree of group.userData.trees || []) {
        tree.visible = hasStock;
      }
      if (group.userData.stump) group.userData.stump.visible = !hasStock;
      if (!zoomedFar) {
        for (const animal of group.userData.animals || []) {
          animal.position.y = Math.abs(Math.sin(elapsed * 2.2 + animal.userData.phase)) * 0.025;
        }
      }
    }
  }

  function syncAtmosphericEffects(deltaSeconds) {
    if (viewHeight <= 28) {
      smokeSpawnTimer += deltaSeconds;
      if (smokeSpawnTimer >= 0.55) {
        smokeSpawnTimer = 0;
        const playerCity = getSelectedPlayerCity();
        if (playerCity) {
          const p = worldPosition(playerCity);
          if (isWithinView(p.x, p.z, 0)) {
            spawnSmokePuff(p.x - 0.16, 0.9, p.z - 0.1, false);
          }
        }
      }
    }

    for (const puff of smokePool) {
      const u = puff.userData;
      if (!u.active) continue;
      u.age += deltaSeconds;
      if (u.age >= u.maxAge) {
        u.active = false;
        puff.visible = false;
        continue;
      }
      const t = u.age / u.maxAge;
      puff.position.x += u.vx * deltaSeconds;
      puff.position.y += u.vy * deltaSeconds;
      puff.position.z += u.vz * deltaSeconds;
      const s = u.startScale + (u.endScale - u.startScale) * t;
      puff.scale.setScalar(s);
      puff.material.opacity = (1 - t) * 0.24;
    }
  }

  function createImpactVisual(effect) {
    const group = new THREE.Group();
    const ringMaterial = new THREE.MeshBasicMaterial({ color: effect.kind === 'capture' ? '#ffe58b' : ownerColor(effect.factionId, config), transparent: true, opacity: 1, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 5, 20), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);
    const sparks = [];
    const sparkMaterial = new THREE.MeshBasicMaterial({ color: effect.kind === 'capture' ? '#fff0b0' : ownerColor(effect.factionId, config), transparent: true, opacity: 1, depthWrite: false });
    const sparkGeometry = new THREE.SphereGeometry(0.07, 4, 4);
    for (let i = 0; i < 6; i += 1) {
      const spark = new THREE.Mesh(sparkGeometry, sparkMaterial.clone());
      group.add(spark);
      sparks.push(spark);
    }
    scene.add(group);
    return { group, ring, sparks };
  }

  function syncImpactEffects(deltaSeconds = 1 / 60) {
    for (let i = state.effects.length - 1; i >= 0; i -= 1) {
      const eff = state.effects[i];
      if (typeof eff.age === 'number') {
        eff.age += deltaSeconds;
        if (eff.age >= (eff.duration || 1.0)) {
          state.effects.splice(i, 1);
        }
      }
    }

    const active = new Set(state.effects);
    for (const [effect, visual] of effectVisuals) {
      if (!active.has(effect)) {
        scene.remove(visual.group);
        disposeObjectTree(visual.group);
        effectVisuals.delete(effect);
      }
    }
    for (const effect of state.effects) {
      if (!seenEffects.has(effect)) {
        seenEffects.add(effect);
        const target = state.territories.find((entry) => entry.id === effect.toId);
        const targetName = target?.name || 'Thành trì';
        const isPlayerAttack = effect.factionId === PLAYER_FACTION;
        const isPlayerDefend = target?.owner === PLAYER_FACTION && !isPlayerAttack;

        if (isPlayerAttack || isPlayerDefend) {
          soundEngine.playBattleClash();
        }

        if (isPlayerAttack && mode === 'play') {
          if (effect.kind === 'capture') {
            setTimeout(() => soundEngine.playVictoryFanfare(), 240);
            showBattleToast(true, `CHIẾM THÀNH CÔNG: ${targetName}`, `Quân ta đã chiếm quyền kiểm soát ${targetName}!`);
          } else {
            setTimeout(() => soundEngine.playDefeatHorn(), 240);
            showBattleToast(false, `TẤN CÔNG THẤT BẠI: ${targetName}`, `Đợt công thành ${targetName} đã bị đẩy lùi!`);
          }
        } else if (isPlayerDefend && effect.kind === 'capture' && mode === 'play') {
          setTimeout(() => soundEngine.playDefeatHorn(), 240);
          showBattleToast(false, `THẤT THỦ: ${targetName}`, `Quân địch đã chiếm mất ${targetName}!`);
        }
      }

      let visual = effectVisuals.get(effect);
      if (!visual) {
        visual = createImpactVisual(effect);
        effectVisuals.set(effect, visual);
      }
      const target = state.territories.find((entry) => entry.id === effect.toId);
      if (!target) continue;
      const position = worldPosition(target);
      const progress = Math.max(0, Math.min(1, effect.age / Math.max(0.1, effect.duration)));
      visual.group.position.set(position.x, -0.035, position.z);
      const ringScale = 0.55 + progress * 1.65;
      visual.ring.scale.set(ringScale, ringScale, ringScale);
      visual.ring.material.opacity = 1 - progress;
      for (let i = 0; i < visual.sparks.length; i += 1) {
        const angle = (i / visual.sparks.length) * Math.PI * 2 + progress * 1.8;
        const radius = 0.22 + progress * 1.1;
        const spark = visual.sparks[i];
        spark.position.set(Math.cos(angle) * radius, Math.sin(progress * Math.PI) * 0.55 + 0.12, Math.sin(angle) * radius);
        spark.material.opacity = 1 - progress;
        spark.scale.setScalar(1 - progress * 0.55);
      }
    }

    if (state.winner && state.winner !== lastWinnerState) {
      lastWinnerState = state.winner;
      if (state.winner === PLAYER_FACTION) {
        soundEngine.playVictoryFanfare();
      } else {
        soundEngine.playDefeatHorn();
      }
    }
  }

  function setText(element, text) {
    if (element && element.textContent !== String(text)) element.textContent = String(text);
  }

  function syncHud() {
    const ownedCities = getFactionCount(state, PLAYER_FACTION);
    const army = Math.floor(getPlayerTroopCount(state));
    const troopCap = getFactionTotalTroopCap(state, PLAYER_FACTION);
    const goldCap = getFactionTotalGoldCap(state, PLAYER_FACTION);
    const activeCity = getSelectedPlayerCity();
    const source = state.territories.find((entry) => entry.id === state.selectedSource) || activeCity;
    const supplyTroops = getPlayerSupplyTroops();
    const playerVP = getFactionVP(state, PLAYER_FACTION);
    const regenRate = activeCity ? getCityTroopRegenRate(activeCity, state.food > 0).toFixed(1) : '2.0';

    const key = [
      ownedCities, army, troopCap, playerVP,
      Math.floor(state.gold), goldCap, Math.floor(state.wood), Math.floor(state.food), supplyTroops,
      regenRate, activeCity?.id,
      source?.id, source?.owner, Math.floor(source?.units || 0), source?.level,
      state.pendingSourceId, state.lastAction?.message, state.capitalProtected, state.winner
    ].join('|');
    if (key === lastHudKey) return;
    lastHudKey = key;

    setText(hud.fields.cities, `${ownedCities} / ${state.territories.length}`);
    setText(hud.fields.army, `${army} / ${troopCap}`);
    setText(hud.fields.vp, playerVP);
    setText(hud.fields.gold, `${Math.floor(state.gold)} / ${goldCap}`);
    setText(hud.fields.wood, Math.floor(state.wood));
    setText(hud.fields.food, Math.floor(state.food));
    setText(hud.fields.workers, `${supplyTroops} / ${SUPPLY_TROOP_LIMIT}`);

    hud.fields.armyStatBox?.classList.toggle('warn', army >= troopCap * 0.95);
    hud.fields.goldStatBox?.classList.toggle('warn', state.gold >= goldCap * 0.95);

    if (hud.fields.regenInfo) {
      setText(
        hud.fields.regenInfo,
        activeCity
          ? `⚔️ ${activeCity.name}: +${regenRate} lính/s${state.food <= 0 ? ' (Đói: 50%)' : ''}`
          : '⚔️ Hồi quân: +2.0 lính/s'
      );
    }

    const inAttackMode = Boolean(state.pendingSourceId) && mode === 'play' && !state.winner;
    hud.fields.attackModeBanner?.classList.toggle('show', inAttackMode);
    if (inAttackMode) {
      const attacker = state.territories.find((c) => c.id === state.pendingSourceId);
      setText(
        hud.fields.attackModeText,
        `⚔️ CHỈ THÀNH ${attacker?.name?.toUpperCase() || 'ĐANG CHỌN'} (${Math.floor(attacker?.units || 0)} quân) XUẤT CHINH: Chạm thành địch bất kỳ để đánh!`
      );
    }
    buttons.attackModeBottom?.classList.toggle('active', inAttackMode);

    if (hud.scoreboard.classList.contains('show')) {
      const ranking = [PLAYER_FACTION, ...BOT_FACTIONS]
        .filter((f) => state.territories.some((c) => c.owner === f) || f === PLAYER_FACTION)
        .map((factionId) => ({ factionId, vp: getFactionVP(state, factionId), cities: getFactionCount(state, factionId) }))
        .sort((a, b) => b.vp - a.vp);
      hud.fields.rankings.innerHTML = ranking.map((entry, index) => {
        const name = entry.factionId === PLAYER_FACTION ? 'Bạn · Thành Xanh' : `Lãnh chúa ${BOT_LABELS[entry.factionId] || entry.factionId}`;
        return `<div class="vc-score-row"><span class="vc-score-dot" style="background:${ownerColor(entry.factionId, config)}"></span><span class="vc-score-name">${index + 1}. ${name}</span><span class="vc-score-cities">${entry.cities} thành</span><span class="vc-score-vp">${entry.vp} VP</span></div>`;
      }).join('');
    }

    const hasAnyOwnedCity = ownedCities > 0;
    const isOwned = mode === 'play' && hasAnyOwnedCity && !state.winner;
    buttons.enterCity.disabled = !isOwned;
    buttons.gatherTroopsBottom.disabled = !isOwned || ownedCities <= 1;
    buttons.attackModeBottom.disabled = mode !== 'play' || !activeCity || Math.floor(activeCity.units) <= 1 || Boolean(state.winner);

    if (mode === 'edit') {
      setText(hud.fields.city, 'CHỈNH SỬA BẢN ĐỒ 3D');
      setText(hud.fields.cityStats, 'Kéo thành hoặc nền');
      setText(hud.fields.status, 'Kéo thành để sắp xếp · kéo nền để di chuyển · 2 ngón để thu phóng.');
      return;
    }

    const capitalSelected = mode === 'play' && state.capitalProtected && source?.id === STARTING_CITY_IDS.player;
    buttons.abandonCapital.classList.toggle('visible', capitalSelected);

    if (source) {
      const defPct = Math.round(getDefenseBonus(source.level) * 100);
      const sCap = getCityTroopCap(source);
      const sRegen = getCityTroopRegenRate(source, state.food > 0).toFixed(1);
      setText(hud.fields.city, `${source.name} · Cấp ${source.level}`);
      setText(hud.fields.cityStats, `${Math.floor(source.units)}/${sCap} lính (+${sRegen}/s) · DEF +${defPct}%`);
    } else {
      setText(hud.fields.city, 'CHỌN THÀNH');
      setText(hud.fields.cityStats, 'Chạm vào thành trên bản đồ');
    }
    const rawMsg = state.lastAction?.message || '';
    const cleanedMsg = rawMsg.includes('đồng minh kề bên')
      ? 'Kéo mũi tên từ thành của ta sang thành bất kỳ (Million Lords) hoặc bấm ⚔️ TẤN CÔNG!'
      : (rawMsg || 'Kéo mũi tên từ thành của ta sang thành bất kỳ (Million Lords) hoặc bấm ⚔️ TẤN CÔNG!');
    setText(hud.fields.status, cleanedMsg);
  }

  function syncCityInterior() {
    if (!interiorCityId) return;
    const city = state.territories.find((entry) => entry.id === interiorCityId);
    if (!city) return;
    const buildings = ['barracks', 'farm', 'pasture'].map((type) => getCityBuildingInfo(city, type));
    const supplyTroops = getPlayerSupplyTroops();
    const maxCanSend = getMaxDispatchableSupplyTroops(city);
    const sendCount = clampDesiredSupplyTroops(city);
    const cityTroopCap = getCityTroopCap(city);
    const totalGoldCap = getFactionTotalGoldCap(state, PLAYER_FACTION);
    const regenRate = getCityTroopRegenRate(city, state.food > 0).toFixed(1);

    const key = [
      city.id, city.owner, city.level, Math.floor(city.units), cityTroopCap, regenRate, Math.floor(city.guardUnits || 0),
      city.barracksLevel, city.farmLevel, city.pastureLevel, supplyTroops, sendCount, maxCanSend,
      Math.floor(state.gold), totalGoldCap, Math.floor(state.wood), Math.floor(state.food),
      state.winner, state.lastAction?.message
    ].join('|');
    if (key === lastInteriorKey) return;
    lastInteriorKey = key;

    const owned = city.owner === PLAYER_FACTION;
    const bLvl = buildings[0].level;
    const fLvl = Math.min(MAX_FARM_LEVEL, Math.max(0, Math.floor(city.farmLevel || 0)));
    const pLvl = buildings[2].level;

    const timeReducePct = getFarmTimeReductionPercent(fLvl);
    const nextTimeReducePct = getFarmTimeReductionPercent(fLvl + 1);
    const nextFarmTier = getFarmTierConfig(fLvl);

    const pasturePct = getPastureBonusPercent(pLvl);
    const nextPasturePct = getPastureBonusPercent(pLvl + 1);
    const skinInfo = getBarracksSkinInfo(bLvl);
    const nextSkinInfo = getBarracksSkinInfo(bLvl + 1);

    setText(hud.fields.interiorName, `NỘI THÀNH ${city.name.toUpperCase()}`);
    setText(hud.fields.interiorStats, `Cấp ${city.level} · ${Math.floor(city.units)}/${cityTroopCap} lính (+${regenRate}/s)`);
    setText(hud.fields.interiorGold, `${Math.floor(state.gold)} / ${totalGoldCap}`);
    setText(hud.fields.interiorWood, Math.floor(state.wood));
    setText(hud.fields.interiorFood, Math.floor(state.food));
    setText(hud.fields.guardStatus, `${city.guardUnits || 0} lính tuần vòng ngoài · Trang bị: ${skinInfo.name}`);
    buttons.guardOut.disabled = !owned || city.units <= 0 || Boolean(state.winner);
    buttons.guardIn.disabled = !owned || (city.guardUnits || 0) <= 0 || city.units >= cityTroopCap || Boolean(state.winner);

    const totalDev = bLvl + fLvl + pLvl;
    setText(hud.fields.estateProsperity, totalDev >= 12 ? 'Đô Hội Trù Phú' : totalDev >= 6 ? 'Điền Trang Thịnh Vượng' : 'Vùng Đất Khai Khẩn');

    setText(hud.fields.farmZoneBadge, `TRỒNG TRỌT · C${fLvl}/${MAX_FARM_LEVEL} (-${timeReducePct}% TG)`);
    setText(hud.fields.farmZoneArt, fLvl >= 6 ? '🌾🌻🚜🌾' : fLvl >= 1 ? '🌾🌾🧑‍🌾' : '🌱🟫🌱');
    setText(hud.fields.farmZoneRows, fLvl >= 4 ? '🌾🌾🌾🌾' : fLvl >= 1 ? '🌱🌾🌱🌾' : '🟫🟫🟫🟫');
    setText(
      hud.fields.plotFarm,
      fLvl >= MAX_FARM_LEVEL
        ? 'Tối đa: -50% tg · +1200 kho vàng'
        : `Giảm ${timeReducePct}% tg (C${fLvl + 1}: -${nextTimeReducePct}% & +120 kho vàng)`
    );

    setText(hud.fields.pastureZoneBadge, `CHĂN NUÔI · C${pLvl} (+${pasturePct}%)`);
    setText(hud.fields.pastureZoneArt, pLvl >= 3 ? '🐄🐎🐑🐓' : pLvl >= 1 ? '🐑🐑🌿' : '🌿🌱🌿');
    setText(hud.fields.pastureZoneRows, pLvl >= 2 ? '🪵🐑🐄🪵' : pLvl >= 1 ? '🪵🌿🐑🪵' : '🌿🌿🌿🌿');
    setText(hud.fields.plotPasture, `Hiện tại: +${pasturePct}% thịt/lính (C${pLvl + 1}: +${nextPasturePct}%)`);

    if (hud.fields.barracksZoneCard) {
      hud.fields.barracksZoneCard.classList.remove('skin-t2', 'skin-t3', 'skin-t4');
      if (skinInfo.tier >= 2) hud.fields.barracksZoneCard.classList.add(`skin-t${skinInfo.tier}`);
    }
    setText(hud.fields.barracksZoneBadge, `TRẠI LÍNH · C${bLvl} · +${regenRate}/S`);
    setText(hud.fields.barracksZoneArt, skinInfo.icon);
    setText(hud.fields.barracksZoneRows, bLvl >= 4 ? '👑💂💂👑' : bLvl === 3 ? '🐎🛡️🐎' : bLvl === 2 ? '🛡️🗡️🛡️' : '🚩💂💂🚩');
    setText(hud.fields.barracksSkinTitle, skinInfo.name);
    setText(hud.fields.plotBarracks, `Trần: ${cityTroopCap} lính · Hồi +${regenRate} lính/s`);

    const remainingSupplySlots = Math.max(0, SUPPLY_TROOP_LIMIT - supplyTroops);
    const canDispatchSupply = owned && !state.winner && maxCanSend > 0;

    setText(hud.fields.expeditionZoneBadge, `TÌM VẬT TƯ: ${supplyTroops} / ${SUPPLY_TROOP_LIMIT}`);
    setText(hud.fields.plotExpedition, remainingSupplySlots > 0 ? 'Phí xuất quân: 1V / lính' : 'Đã đạt tối đa 60 lính');
    setText(hud.fields.supplyQuotaBadge, `Đang điều động: ${supplyTroops} / ${SUPPLY_TROOP_LIMIT} lính`);

    const displayQty = maxCanSend > 0 ? sendCount : 0;
    const feeGold = state.gold >= displayQty ? displayQty : 0;
    setText(hud.fields.supplyCostLabel, `Phái ${displayQty} lính (Phí ${feeGold}V):`);
    setText(hud.fields.supplySendCount, displayQty);
    buttons.supplyQtySlider.min = '1';
    buttons.supplyQtySlider.max = String(Math.max(1, maxCanSend));
    buttons.supplyQtySlider.value = String(Math.max(1, sendCount));
    buttons.supplyQtySlider.disabled = !canDispatchSupply;
    buttons.supplyQtyMinus.disabled = !canDispatchSupply || sendCount <= 1;
    buttons.supplyQtyPlus.disabled = !canDispatchSupply || sendCount >= maxCanSend;
    buttons.supplyQtyMax.disabled = !canDispatchSupply || sendCount >= maxCanSend;

    const estWood = estimateYieldForTroops(city, 'wood', Math.max(1, sendCount));
    const estFood = estimateYieldForTroops(city, 'food', Math.max(1, sendCount));
    const estFarm = estimateYieldForTroops(city, 'farm', Math.max(1, sendCount));

    buttons.wood.disabled = !canDispatchSupply;
    buttons.food.disabled = !canDispatchSupply;
    buttons.farm.disabled = !canDispatchSupply;
    setText(hud.fields.woodCrewHint, canDispatchSupply ? `+${sendCount} lính · ~${estWood} Gỗ` : 'Cần thêm lính');
    setText(hud.fields.foodCrewHint, canDispatchSupply ? `+${sendCount} lính · ~${estFood} Thịt` : 'Cần thêm lính');
    setText(hud.fields.farmRate, canDispatchSupply ? `+${sendCount} lính · ~${estFarm} Nông sản` : 'Cần thêm lính');

    const bInfo = buildings[0];
    setText(hud.fields.barracksIcon, skinInfo.tier >= 4 ? '👑' : skinInfo.tier === 3 ? '🐎' : skinInfo.tier === 2 ? '🛡️' : '⛺');
    setText(hud.fields.barracksLevel, `Cấp ${bInfo.level}`);
    setText(hud.fields.barracksBonusBadge, `Trần: ${cityTroopCap} · +${regenRate}/s`);
    setText(hud.fields.barracksEffect, bInfo.maxed ? `Tối đa: ${skinInfo.name}` : `Nâng C${bInfo.level + 1}: +35 trần, +0.5/s & mở ${nextSkinInfo.name}`);
    buttons.buildingUpgrade.barracks.textContent = bInfo.maxed ? 'TỐI ĐA' : `NÂNG · ${bInfo.goldCost}V/${bInfo.woodCost}G`;
    buttons.buildingUpgrade.barracks.disabled = !owned || Boolean(state.winner) || bInfo.maxed || state.gold < bInfo.goldCost || state.wood < bInfo.woodCost;

    setText(hud.fields.farmLevel, `Cấp ${fLvl}`);
    setText(hud.fields.farmBonusBadge, `-${timeReducePct}% tg · +${fLvl * 120} kho vàng`);
    if (fLvl >= MAX_FARM_LEVEL || !nextFarmTier) {
      setText(hud.fields.farmEffect, 'Tối đa C10: -50% tg & +1200 kho vàng');
      buttons.upgradeFarmCustom.textContent = 'ĐÃ TỐI ĐA C10';
      buttons.upgradeFarmCustom.disabled = true;
    } else {
      setText(hud.fields.farmEffect, `Nâng C${nextFarmTier.level}: -${nextFarmTier.timeReducePct}% tg & +120 kho vàng`);
      buttons.upgradeFarmCustom.textContent = `NÂNG C${nextFarmTier.level} · ${nextFarmTier.gold}V/${nextFarmTier.wood}G`;
      buttons.upgradeFarmCustom.disabled = !owned || Boolean(state.winner) || state.gold < nextFarmTier.gold || state.wood < nextFarmTier.wood;
    }

    const pInfo = buildings[2];
    setText(hud.fields.pastureLevel, `Cấp ${pInfo.level}`);
    setText(hud.fields.pastureBonusBadge, `+${pasturePct}% sản lượng thịt`);
    setText(hud.fields.pastureEffect, pInfo.maxed ? `Tối đa (+${pasturePct}% thịt)` : `Nâng C${pInfo.level + 1}: +${nextPasturePct}% thịt & lương/lính`);
    buttons.buildingUpgrade.pasture.textContent = pInfo.maxed ? 'TỐI ĐA' : `NÂNG · ${pInfo.goldCost}V/${pInfo.woodCost}G`;
    buttons.buildingUpgrade.pasture.disabled = !owned || Boolean(state.winner) || pInfo.maxed || state.gold < pInfo.goldCost || state.wood < pInfo.woodCost;

    setText(hud.fields.interiorStatus, state.lastAction?.message || 'Chọn số lính và bấm Đốn Gỗ / Săn Bắn / Canh Tác Rẫy để điều quân đi farm.');
  }

  function openCityInterior(cityId = state.selectedSource) {
    if (mode !== 'play') return false;
    let city = state.territories.find((entry) => entry.id === cityId && entry.owner === PLAYER_FACTION);
    if (!city) {
      city = getSelectedPlayerCity();
    }
    if (!city) return false;
    closeCityModal();
    state.selectedSource = city.id;
    interiorCityId = city.id;
    lastInteriorKey = '';
    clampDesiredSupplyTroops(city);
    hud.fields.cityInterior.classList.add('show');
    syncCityInterior();
    return true;
  }

  function closeCityInterior() {
    interiorCityId = null;
    lastInteriorKey = '';
    hud.fields.cityInterior.classList.remove('show');
  }

  buttons.enterCity.addEventListener('click', () => openCityInterior(state.selectedSource));
  buttons.modalEnterCity.addEventListener('click', () => openCityInterior(modalCityId));
  buttons.cityBack.addEventListener('click', closeCityInterior);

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
  updateFrustum();
  focusHomeCity();

  function setPointer(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    pointer.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  function screenToWorld(clientX, clientY) {
    setPointer(clientX, clientY);
    raycaster.setFromCamera(pointer, camera);
    const hit = new THREE.Vector3();
    return raycaster.ray.intersectPlane(groundPlane, hit) ? hit : null;
  }

  function pickTerritory(clientX, clientY) {
    setPointer(clientX, clientY);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(tileMeshes, false);
    if (hits.length > 0 && hits[0].object?.userData?.territoryId != null) {
      return hits[0].object.userData.territoryId;
    }
    const worldHit = screenToWorld(clientX, clientY);
    if (!worldHit) return null;
    let closestId = null;
    let bestDist = 1.25;
    for (const city of state.territories) {
      const pos = worldPosition(city);
      const dist = Math.hypot(worldHit.x - pos.x, worldHit.z - pos.z);
      if (dist < bestDist) {
        bestDist = dist;
        closestId = city.id;
      }
    }
    return closestId;
  }

  function clampCameraTarget() {
    const maxOffset = Math.max(24, 66 - viewHeight * 0.42);
    const clampedX = Math.max(-maxOffset, Math.min(maxOffset, cameraTarget.x));
    const clampedZ = Math.max(-maxOffset, Math.min(maxOffset, cameraTarget.z));
    const diffX = clampedX - cameraTarget.x;
    const diffZ = clampedZ - cameraTarget.z;
    cameraTarget.x = clampedX;
    cameraTarget.z = clampedZ;
    camera.position.x += diffX;
    camera.position.z += diffZ;
  }

  function moveCameraByScreen(deltaX, deltaY) {
    const rect = canvas.getBoundingClientRect();
    const worldPerPixelX = (camera.right - camera.left) / Math.max(1, rect.width);
    const worldPerPixelZ = (camera.top - camera.bottom) / Math.max(1, rect.height);
    const moveX = -deltaX * worldPerPixelX;
    const moveZ = -deltaY * worldPerPixelZ;
    camera.position.x += moveX;
    camera.position.z += moveZ;
    cameraTarget.x += moveX;
    cameraTarget.z += moveZ;
    clampCameraTarget();
    camera.lookAt(cameraTarget);
    return { moveX, moveZ };
  }

  function flingPan(vx, vy) {
    const rect = canvas.getBoundingClientRect();
    const worldPerPixelX = (camera.right - camera.left) / Math.max(1, rect.width);
    const worldPerPixelZ = (camera.top - camera.bottom) / Math.max(1, rect.height);
    panVelocityX = -vx * worldPerPixelX * 0.45;
    panVelocityZ = -vy * worldPerPixelZ * 0.45;
  }

  function zoomAroundClient(factor, clientX, clientY) {
    const before = screenToWorld(clientX, clientY);
    viewHeight = Math.max(MIN_VIEW_HEIGHT, Math.min(MAX_VIEW_HEIGHT, viewHeight * factor));
    updateFrustum();
    const after = screenToWorld(clientX, clientY);
    if (before && after) {
      camera.position.x += before.x - after.x;
      camera.position.z += before.z - after.z;
      cameraTarget.x += before.x - after.x;
      cameraTarget.z += before.z - after.z;
      clampCameraTarget();
      camera.lookAt(cameraTarget);
    }
  }

  function bindControls(handlers) {
    const pointers = new Map();
    let gesture = null;
    let lastTap = { id: null, time: 0, x: 0, y: 0 };

    const performRestart = () => {
      closeRestartConfirm();
      hud.victory.classList.remove('show');
      state.winner = null;
      try {
        window.dispatchEvent(new CustomEvent('vc:restart'));
      } catch {
        // Ignore
      }
      const restarted = handlers?.onRestart?.()
        || handlers?.onNewGame?.()
        || handlers?.onReset?.()
        || handlers?.restart?.();
      if (!restarted) {
        setTimeout(() => {
          window.location.reload();
        }, 80);
      }
    };

    buttons.openRestart?.addEventListener('click', openRestartConfirm);
    buttons.restartCancel?.addEventListener('click', closeRestartConfirm);
    buttons.restartConfirm?.addEventListener('click', performRestart);
    buttons.restartGame?.addEventListener('click', performRestart);

    const enterAttackModeFromBottom = () => {
      if (mode !== 'play' || state.winner) return;
      if (state.pendingSourceId) {
        state.pendingSourceId = null;
        state.lastAction = { message: 'Đã thoát chế độ tấn công.' };
        lastHudKey = '';
        syncHud();
        return;
      }

      const attacker = getSelectedPlayerCity();
      if (!attacker) {
        state.lastAction = { message: 'Hãy chọn một thành của ta trước khi xuất chinh!' };
        lastHudKey = '';
        syncHud();
        return;
      }

      if (Math.floor(attacker.units) <= 1) {
        state.lastAction = {
          territoryId: attacker.id,
          message: `⚠️ ${attacker.name} chỉ có ${Math.floor(attacker.units)} quân — cần tối thiểu 2 quân để xuất chinh!`
        };
        lastHudKey = '';
        syncHud();
        return;
      }

      state.selectedSource = attacker.id;
      state.pendingSourceId = attacker.id;
      state.lastAction = {
        territoryId: attacker.id,
        message: `⚔️ Chỉ thành ${attacker.name} (${Math.floor(attacker.units)} quân) xuất chinh — Chạm thành địch bất kỳ để đánh!`
      };
      lastHudKey = '';
      syncHud();
    };

    buttons.attackModeBottom?.addEventListener('click', enterAttackModeFromBottom);
    buttons.cancelAttackMode?.addEventListener('click', () => {
      state.pendingSourceId = null;
      state.lastAction = { message: 'Đã hủy lệnh xuất chinh.' };
      lastHudKey = '';
      syncHud();
    });

    const handleCityTap = (territoryId, clientX, clientY) => {
      const now = performance.now();
      const isDoubleTap = territoryId === lastTap.id
        && now - lastTap.time < 420
        && Math.hypot(clientX - lastTap.x, clientY - lastTap.y) < 34;
      lastTap = { id: territoryId, time: now, x: clientX, y: clientY };

      const clickedCity = state.territories.find((entry) => entry.id === territoryId);
      if (isDoubleTap && mode === 'play' && clickedCity?.owner === PLAYER_FACTION) {
        state.selectedSource = territoryId;
        handlers?.onSelectTerritory?.(territoryId);
        openCityInterior(territoryId);
        return;
      }

      if (mode === 'play' && state.pendingSourceId) {
        if (clickedCity?.owner === PLAYER_FACTION) {
          state.selectedSource = territoryId;
          state.pendingSourceId = territoryId;
          handlers?.onSelectTerritory?.(territoryId);
          state.lastAction = {
            territoryId,
            message: `⚔️ Đổi thành xuất quân duy nhất sang ${clickedCity.name} (${Math.floor(clickedCity.units)} quân) — Chạm thành địch để đánh!`
          };
          lastHudKey = '';
          syncHud();
          return;
        }
        const lockedSourceId = state.pendingSourceId;
        state.pendingSourceId = null;
        const singleOrder = buildSingleCityAttackOrder(territoryId, lockedSourceId);
        if (singleOrder) {
          openDeployment(singleOrder);
          return;
        }
        const lockedCity = state.territories.find((c) => c.id === lockedSourceId);
        state.lastAction = {
          territoryId,
          message: isProtectedCapital(state, clickedCity)
            ? `🛡️ ${clickedCity?.name} đang được bảo hộ thủ đô!`
            : `⚠️ ${lockedCity?.name || 'Thành đang chọn'} không đủ quân (>1 lính) để tấn công ${clickedCity?.name}!`
        };
        lastHudKey = '';
        syncHud();
        return;
      }

      if (clickedCity?.owner === PLAYER_FACTION) {
        state.selectedSource = territoryId;
        handlers?.onSelectTerritory?.(territoryId);
        openCityModal(territoryId);
        return;
      }

      openCityModal(territoryId);
    };

    const startGesture = (clientX, clientY, pointerId) => {
      panVelocityX = 0;
      panVelocityZ = 0;
      const territoryId = pickTerritory(clientX, clientY);
      const pickedCity = territoryId ? state.territories.find((c) => c.id === territoryId) : null;
      let gestureType = 'pan';
      if (mode === 'edit' && territoryId) {
        gestureType = 'city';
      } else if (mode === 'play' && pickedCity && pickedCity.owner === PLAYER_FACTION) {
        gestureType = 'million-lords-drag';
      }
      gesture = {
        type: gestureType,
        territoryId,
        pointerId,
        startX: clientX,
        startY: clientY,
        lastX: clientX,
        lastY: clientY,
        lastTime: performance.now(),
        moved: false
      };
    };

    canvas.addEventListener('pointerdown', (event) => {
      soundEngine.unlock();
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      canvas.setPointerCapture?.(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        startGesture(event.clientX, event.clientY, event.pointerId);
      } else if (pointers.size === 2) {
        updateDragArrow(null, null, null);
        const [a, b] = [...pointers.values()];
        gesture = {
          type: 'pinch',
          distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
          centerX: (a.x + b.x) / 2,
          centerY: (a.y + b.y) / 2
        };
      }
      event.preventDefault();
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!pointers.has(event.pointerId) || !gesture) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (gesture.type === 'pinch' && pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
        const centerX = (a.x + b.x) / 2;
        const centerY = (a.y + b.y) / 2;
        moveCameraByScreen(centerX - gesture.centerX, centerY - gesture.centerY);
        zoomAroundClient(gesture.distance / distance, centerX, centerY);
        gesture.distance = distance;
        gesture.centerX = centerX;
        gesture.centerY = centerY;
        return;
      }
      if (event.pointerId !== gesture.pointerId) return;
      if (Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 8) gesture.moved = true;
      if (!gesture.moved) return;

      if (gesture.type === 'million-lords-drag' && mode === 'play') {
        const sourceCity = state.territories.find((c) => c.id === gesture.territoryId && c.owner === PLAYER_FACTION);
        const worldHit = screenToWorld(event.clientX, event.clientY);
        const hoveredId = pickTerritory(event.clientX, event.clientY);
        const hoveredCity = hoveredId ? state.territories.find((c) => c.id === hoveredId) : null;
        if (sourceCity) {
          state.selectedSource = sourceCity.id;
          updateDragArrow(sourceCity, worldHit, hoveredCity);
        }
      } else if (gesture.type === 'city' && mode === 'edit') {
        const world = screenToWorld(event.clientX, event.clientY);
        if (world) handlers?.onMoveTerritory?.(gesture.territoryId, mapPosition(world));
      } else {
        const now = performance.now();
        const dt = Math.max(0.008, (now - gesture.lastTime) / 1000);
        const { moveX, moveZ } = moveCameraByScreen(event.clientX - gesture.lastX, event.clientY - gesture.lastY);
        panVelocityX = (moveX / dt) * 0.45;
        panVelocityZ = (moveZ / dt) * 0.45;
        gesture.lastTime = now;
      }
      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
    });

    const releasePointer = (event) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.delete(event.pointerId);
      if (gesture && event.pointerId === gesture.pointerId) {
        updateDragArrow(null, null, null);
        if (gesture.moved && gesture.type === 'million-lords-drag' && event.type === 'pointerup') {
          const dropTargetId = pickTerritory(event.clientX, event.clientY);
          if (dropTargetId && dropTargetId !== gesture.territoryId) {
            state.selectedSource = gesture.territoryId;
            state.pendingSourceId = null;
            const order = buildSingleCityAttackOrder(dropTargetId, gesture.territoryId);
            if (order) {
              openDeployment(order);
            } else {
              const srcCity = state.territories.find((c) => c.id === gesture.territoryId);
              const tgtCity = state.territories.find((c) => c.id === dropTargetId);
              state.lastAction = {
                territoryId: dropTargetId,
                message: isProtectedCapital(state, tgtCity)
                  ? `🛡️ ${tgtCity?.name} đang được bảo hộ thủ đô!`
                  : `⚠️ ${srcCity?.name || 'Thành xuất quân'} cần tối thiểu 2 quân để điều binh!`
              };
              lastHudKey = '';
              syncHud();
            }
          }
        } else if (!gesture.moved && event.type === 'pointerup') {
          const clickedId = pickTerritory(event.clientX, event.clientY);
          if (clickedId) {
            handleCityTap(clickedId, event.clientX, event.clientY);
          } else if (mode === 'play' && state.pendingSourceId) {
            state.pendingSourceId = null;
            lastHudKey = '';
            syncHud();
          }
        }
      }
      if (pointers.size === 1) {
        const [id, point] = [...pointers.entries()][0];
        startGesture(point.x, point.y, id);
      } else if (pointers.size === 0) {
        gesture = null;
      }
    };
    canvas.addEventListener('pointerup', releasePointer);
    canvas.addEventListener('pointercancel', releasePointer);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      zoomAroundClient(event.deltaY > 0 ? 1.1 : 0.9, event.clientX, event.clientY);
    }, { passive: false });

    const triggerAttackFromModal = () => {
      const targetId = modalCityId;
      if (!targetId) return;
      const targetCity = state.territories.find((c) => c.id === targetId);
      if (!targetCity) return;

      if (targetCity.owner === PLAYER_FACTION) {
        state.selectedSource = targetCity.id;
        state.pendingSourceId = targetCity.id;
        closeCityModal();
        state.lastAction = {
          territoryId: targetCity.id,
          message: `⚔️ Chỉ thành ${targetCity.name} (${Math.floor(targetCity.units)} quân) xuất quân — Chạm thành địch bất kỳ để đánh!`
        };
        lastHudKey = '';
        syncHud();
      } else {
        const activeAttacker = getSelectedPlayerCity();
        const singleOrder = buildSingleCityAttackOrder(targetCity.id, activeAttacker?.id);
        if (singleOrder) {
          openDeployment(singleOrder);
        } else {
          closeCityModal();
          state.lastAction = {
            territoryId: targetCity.id,
            message: `⚠️ ${activeAttacker?.name || 'Thành đang chọn'} cần tối thiểu 2 quân để tấn công ${targetCity.name}!`
          };
          lastHudKey = '';
          syncHud();
        }
      }
    };

    buttons.attackMode.addEventListener('click', triggerAttackFromModal);

    buttons.scoutCity?.addEventListener('click', () => {
      const targetId = modalCityId;
      if (!targetId) return;
      const targetCity = state.territories.find((c) => c.id === targetId);
      if (!targetCity || targetCity.owner === PLAYER_FACTION) return;
      if (state.gold < 15 || state.food < 20) return;

      const handled = handlers?.onScoutCity?.(targetId);
      if (!handled) {
        const sourceCity = getSelectedPlayerCity();
        if (!sourceCity) return;
        state.gold -= 15;
        state.food -= 20;
        if (!Array.isArray(state.scouts)) state.scouts = [];
        const dist = Math.hypot((targetCity.x || 0) - (sourceCity.x || 0), (targetCity.y || 0) - (sourceCity.y || 0));
        state.scouts.push({
          id: `scout_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          factionId: PLAYER_FACTION,
          sourceId: sourceCity.id,
          targetId: targetCity.id,
          elapsed: 0,
          duration: Math.max(1.8, Math.min(4.5, dist / 95))
        });
        state.lastAction = {
          territoryId: targetId,
          message: `🐎 Đã phái trinh sát từ ${sourceCity.name} tới do thám ${targetCity.name}!`
        };
      }
      lastModalKey = '';
      lastHudKey = '';
      syncCityModal();
      syncHud();
    });

    buttons.mapGuardOut.addEventListener('click', () => {
      if (modalCityId) handlers?.onChangeCityGuard?.(modalCityId, 1);
      lastModalKey = '';
      syncCityModal();
    });
    buttons.mapGuardIn.addEventListener('click', () => {
      if (modalCityId) handlers?.onChangeCityGuard?.(modalCityId, -1);
      lastModalKey = '';
      syncCityModal();
    });

    buttons.guardOut.addEventListener('click', () => {
      if (interiorCityId) handlers?.onChangeCityGuard?.(interiorCityId, 1);
      lastInteriorKey = '';
      syncCityInterior();
    });
    buttons.guardIn.addEventListener('click', () => {
      if (interiorCityId) handlers?.onChangeCityGuard?.(interiorCityId, -1);
      lastInteriorKey = '';
      syncCityInterior();
    });
    for (const [type, button] of Object.entries(buttons.buildingUpgrade)) {
      button.addEventListener('click', () => {
        if (interiorCityId) handlers?.onUpgradeBuilding?.(interiorCityId, type);
        lastInteriorKey = '';
        syncCityInterior();
      });
    }
    buttons.upgrade.addEventListener('click', () => {
      if (modalCityId) state.selectedSource = modalCityId;
      handlers?.onUpgrade?.();
      lastModalKey = '';
      syncCityModal();
    });
    buttons.troopSlider.addEventListener('input', (event) => setDeploymentCount(event.target.value));
    buttons.troopMinus.addEventListener('click', () => setDeploymentCount(Number(buttons.troopSlider.value) - 1));
    buttons.troopPlus.addEventListener('click', () => setDeploymentCount(Number(buttons.troopSlider.value) + 1));
    buttons.troopRecommended.addEventListener('click', () => setDeploymentCount(activeDeployment?.recommendedTroops || 1));
    buttons.deployCancel.addEventListener('click', () => {
      closeDeployment();
      handlers?.onCancelDeployment?.();
    });
    buttons.deployClose.addEventListener('click', () => {
      closeDeployment();
      handlers?.onCancelDeployment?.();
    });
    buttons.deployConfirm.addEventListener('click', () => {
      if (!activeDeployment) return;
      const order = { ...activeDeployment, troops: Number(buttons.troopSlider.value) };
      closeDeployment();
      dispatchMarchDirect(order.sourceId, order.targetId, order.troops, handlers);
    });
    buttons.abandonCapital.addEventListener('click', openCapitalConfirm);
    buttons.capitalCancel.addEventListener('click', closeCapitalConfirm);
    buttons.capitalConfirm.addEventListener('click', () => {
      closeCapitalConfirm();
      handlers?.onAbandonCapital?.();
    });
  }

  function render(deltaSeconds = 0) {
    if (disposed) return;
    const clampedDelta = Math.min(0.1, Math.max(0, deltaSeconds));
    elapsed += clampedDelta;

    enforceBalancedEconomyAndCaps(clampedDelta);

    if (Math.abs(panVelocityX) > 0.01 || Math.abs(panVelocityZ) > 0.01) {
      camera.position.x += panVelocityX * clampedDelta;
      camera.position.z += panVelocityZ * clampedDelta;
      cameraTarget.x += panVelocityX * clampedDelta;
      cameraTarget.z += panVelocityZ * clampedDelta;
      clampCameraTarget();
      camera.lookAt(cameraTarget);
      const decay = Math.pow(0.04, clampedDelta);
      panVelocityX *= decay;
      panVelocityZ *= decay;
    }

    refreshMapOverlaysForEdit();
    syncCityVisuals();
    syncWorkerVisuals();
    syncMarchVisuals(clampedDelta);
    syncScoutVisuals(clampedDelta);
    syncNatureAnimations();
    syncAtmosphericEffects(clampedDelta);
    syncImpactEffects(clampedDelta);

    hudAccum += clampedDelta;
    if (hudAccum >= 0.12) {
      hudAccum = 0;
      syncHud();
      if (modalCityId) syncCityModal();
      if (interiorCityId) syncCityInterior();
    }

    hud.victory.classList.toggle('show', mode === 'play' && Boolean(state.winner));
    if (state.winner && state.winner !== PLAYER_FACTION) {
      hud.victory.querySelector('b').textContent = `${BOT_LABELS[state.winner] || 'ĐỊCH'} THẮNG!`;
      hud.victory.querySelector('span').textContent = 'Một lãnh chúa địch đã thống nhất Vạn Thành.';
    }
    canvasRenderer.render(scene, camera);
  }

  function dispose() {
    disposed = true;
    if (battleToastTimer) clearTimeout(battleToastTimer);
    root.removeEventListener('pointerdown', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
    disposeTerritoryRegions(scene, territoryRegions);
    disposeObjectTree(mapScenery);
    routeVisual.geometry.dispose();
    routeVisual.material.dispose();
    groundBlendGeo.dispose();
    tileGeo.dispose();
    pickZoneGeo.dispose();
    pickZoneMat.dispose();
    edgeRingGeo.dispose();
    guardRingGeo.dispose();
    guardRingMat.dispose();
    selectRingGeo.dispose();
    contactShadow.geometry.dispose();
    contactShadow.material.dispose();
    contactShadow.texture.dispose();
    groundBlendMaterial.map.dispose();
    groundBlendMaterial.dispose();
    fallbackTerrain.dispose();
    particleTex.dispose();
    for (const geo of Object.values(unitGeo)) geo.dispose();
    for (const m of Object.values(sharedFortMats)) m.dispose();
    for (const f of factionMatPool.values()) {
      f.flag.dispose();
      f.body.dispose();
      f.helmet.dispose();
    }
    for (const tierSet of Object.values(sharedSkinMats)) {
      tierSet.armorMat?.dispose();
      tierSet.weaponMat?.dispose();
      tierSet.shieldMat?.dispose();
      tierSet.capeMat?.dispose();
      tierSet.crestMat?.dispose();
    }
    for (const puff of smokePool) puff.material.dispose();
    for (const visual of cityVisuals.values()) {
      visual.label.texture.dispose();
      visual.label.sprite.material.dispose();
      disposeObjectTree(visual.group, sharedFortMatSet);
    }
    for (const visual of workerVisuals.values()) {
      if (visual.userData.label) {
        visual.userData.label.texture.dispose();
        visual.userData.label.sprite.material.dispose();
      }
      disposeObjectTree(visual, sharedFortMatSet);
    }
    for (const visual of marchVisuals.values()) {
      if (visual.userData.label) {
        visual.userData.label.texture.dispose();
        visual.userData.label.sprite.material.dispose();
      }
      disposeObjectTree(visual, sharedFortMatSet);
    }
    for (const visual of scoutVisuals.values()) {
      if (visual.userData.label) {
        visual.userData.label.texture.dispose();
        visual.userData.label.sprite.material.dispose();
      }
      disposeObjectTree(visual, sharedFortMatSet);
    }
    for (const visual of effectVisuals.values()) disposeObjectTree(visual.group, sharedFortMatSet);
    for (const site of siteVisuals.values()) disposeObjectTree(site, sharedFortMatSet);
    for (const material of Object.values(materials)) material.dispose();
    for (const material of [oceanMaterial, shallowWaterMat, beachMaterial, grassMaterial, lakeSand, lakeWater]) {
      if (material.map) material.map.dispose();
      material.dispose();
    }
    canvasRenderer.dispose();
    canvas.remove();
    hud.root.remove();
    style.remove();
  }

  return {
    canvas,
    render,
    resize: updateFrustum,
    bindControls,
    focusHome: focusHomeCity,
    focusHomeCity,
    openCityModal,
    closeCityModal,
    openDeployment,
    closeDeployment,
    setDeploymentCount,
    openCityInterior,
    closeCityInterior,
    openCapitalConfirm,
    closeCapitalConfirm,
    pickCity: pickTerritory,
    screenToMap: (clientX, clientY) => {
      const w = screenToWorld(clientX, clientY);
      return w ? mapPosition(w) : null;
    },
    panBy: moveCameraByScreen,
    flingPan,
    zoomBy: applyZoomScale,
    destroy: dispose,
    dispose,
    hud,
    buttons
  };
}
