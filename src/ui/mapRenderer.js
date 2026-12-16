import {
  MAX_CITY_LEVEL,
  PLAYER_FACTION,
  BOT_FACTIONS,
  BOT_LABELS,
  STARTING_CITY_IDS,
  getTerritory,
  getFactionCount,
  getAttackAvailability,
  isProtectedCapital,
  getAttackMultiplier,
  getPlayerTroopCount,
  getFactionVP,
  getDefenseBonus,
  getUpgradeCost,
  getUpgradeWoodCost,
  upgradeCity,
  upgradeCityBuilding,
  assignCityGuard,
  getUnitClass,
  getMarchDuration,
  WORKER_CREW_SIZE,
  getCityBuildingInfo
} from '../core/warLogic.js';

const MAP_CENTER_X = 0;
const MAP_CENTER_Y = 0;
const WORLD_SCALE = 50;
const GAME_WIDTH = 720;
const GAME_HEIGHT = 1280;
const SUPPLY_TROOP_LIMIT = 60;
const MAX_FARM_LEVEL = 10;
const GATHER_RADIUS_MAP_UNITS = 720;
const MIN_GARRISON_KEEP = 15;

/* ============================================================================
- CÂN BẰNG KINH TẾ & GIỚI HẠN QUÂN SỐ / VÀNG MỖI THÀNH
- ========================================================================== */
function getCityTroopCap(city) {
  if (!city) return 120;
  const lvl = Math.max(1, Math.floor(city.level || 1));
  const bLvl = Math.max(1, Math.floor(city.barracksLevel || 1));
  return 60 + lvl * 25 + bLvl * 35;
}

function getCityGoldCap(city) {
  if (!city) return 400;
  const lvl = Math.max(1, Math.floor(city.level || 1));
  const fLvl = Math.max(0, Math.floor(city.farmLevel || 0));
  return 250 + lvl * 180 + fLvl * 120;
}

function getFactionTotalTroopCap(state, factionId) {
  let cap = 0;
  for (const c of state.territories) {
    if (c.owner === factionId) cap += getCityTroopCap(c);
  }
  return Math.max(120, cap);
}

function getFactionTotalGoldCap(state, factionId) {
  let cap = 0;
  for (const c of state.territories) {
    if (c.owner === factionId) cap += getCityGoldCap(c);
  }
  return Math.max(400, cap);
}

function getCityTroopRegenRate(city, hasFood = true) {
  const bLvl = Math.max(1, Math.floor(city?.barracksLevel || 1));
  const baseRate = 0.6 + bLvl * 0.35;
  return hasFood ? baseRate : baseRate * 0.4;
}

function getArmyUpkeepCost(totalTroops) {
  const excessTroops = Math.max(0, Math.floor(totalTroops) - 100);
  if (excessTroops <= 0) return { goldPerSec: 0, foodPerSec: 0 };
  const brackets = excessTroops / 25;
  return {
    goldPerSec: Math.round(brackets * 1.0 * 10) / 10,
    foodPerSec: Math.round(brackets * 1.5 * 10) / 10
  };
}

const FACTION_TINT = {
  player: '#2596ff',
  bot_ember: '#f05442',
  bot_iris: '#b574f2',
  bot_azure: '#2cc9d6',
  bot_jade: '#52c459',
  bot_ash: '#e68a2e',
  bot_sand: '#e8cf4f',
  neutral: '#c6aa70'
};

const FARM_UPGRADE_TIERS = [
  { level: 1, gold: 45, wood: 20, timeReducePct: 5, yieldPct: 10 },
  { level: 2, gold: 85, wood: 40, timeReducePct: 10, yieldPct: 20 },
  { level: 3, gold: 140, wood: 65, timeReducePct: 15, yieldPct: 30 },
  { level: 4, gold: 215, wood: 100, timeReducePct: 20, yieldPct: 40 },
  { level: 5, gold: 310, wood: 145, timeReducePct: 25, yieldPct: 50 },
  { level: 6, gold: 440, wood: 205, timeReducePct: 30, yieldPct: 60 },
  { level: 7, gold: 610, wood: 285, timeReducePct: 35, yieldPct: 70 },
  { level: 8, gold: 830, wood: 390, timeReducePct: 40, yieldPct: 80 },
  { level: 9, gold: 1120, wood: 520, timeReducePct: 45, yieldPct: 90 },
  { level: 10, gold: 1500, wood: 700, timeReducePct: 50, yieldPct: 100 }
];

function getFarmTierConfig(currentLevel) {
  const lvl = Math.max(0, Math.min(MAX_FARM_LEVEL, Math.floor(currentLevel || 0)));
  if (lvl >= MAX_FARM_LEVEL) return null;
  return FARM_UPGRADE_TIERS[lvl];
}

function getFarmTimeReductionPercent(level) {
  return Math.min(50, Math.max(0, Math.min(MAX_FARM_LEVEL, Math.floor(level || 0))) * 5);
}

function getFarmBonusPercent(level) {
  return Math.max(0, Math.floor(level || 0)) * 10;
}

function getPastureBonusPercent(level) {
  return Math.max(0, Math.floor(level || 0)) * 10;
}

/* ============================================================================
- ÂM THANH CHIẾN TRẬN WEB AUDIO API
- ========================================================================== */
function createBattleSoundEngine() {
  let ctx = null;

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function playWarDrum(time, pitch = 95, duration = 0.36, gainVal = 0.42) {
    const audio = ensureContext();
    if (!audio) return;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch * 1.45, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(32, pitch * 0.48), time + duration);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(gainVal, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  function playWarHorn(time, baseFreq = 110, duration = 0.72, vol = 0.22) {
    const audio = ensureContext();
    if (!audio) return;
    const osc1 = audio.createOscillator();
    const osc2 = audio.createOscillator();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(baseFreq * 0.94, time);
    osc1.frequency.linearRampToValueAtTime(baseFreq, time + 0.12);
    osc2.frequency.setValueAtTime(baseFreq * 1.498, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, time);
    filter.frequency.linearRampToValueAtTime(980, time + 0.22);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.03);
    osc2.stop(time + duration + 0.03);
  }

  return {
    unlock: ensureContext,
    playBattleClash() {
      const audio = ensureContext();
      if (!audio) return;
      const now = audio.currentTime;
      playWarDrum(now, 88, 0.42, 0.45);
      playWarDrum(now + 0.14, 76, 0.45, 0.48);
      playWarHorn(now + 0.05, 98, 0.55, 0.16);
    },
    playMarchHorn() {
      const audio = ensureContext();
      if (!audio) return;
      const now = audio.currentTime;
      playWarDrum(now, 92, 0.3, 0.35);
      playWarHorn(now + 0.04, 130.81, 0.62, 0.2);
    },
    playScoutGallop() {
      const audio = ensureContext();
      if (!audio) return;
      const now = audio.currentTime;
      for (let i = 0; i < 4; i += 1) playWarDrum(now + i * 0.09, 155 + (i % 2) * 25, 0.11, 0.22);
    },
    playVictoryFanfare() {
      const audio = ensureContext();
      if (!audio) return;
      const now = audio.currentTime;
      playWarDrum(now, 95, 0.4, 0.42);
      playWarHorn(now + 0.15, 196, 0.75, 0.24);
    },
    playDefeatHorn() {
      const audio = ensureContext();
      if (!audio) return;
      const now = audio.currentTime;
      playWarDrum(now, 74, 0.55, 0.45);
      playWarHorn(now, 155.56, 0.42, 0.21);
    }
  };
}

function getBarracksSkinInfo(level) {
  const lvl = Math.max(1, Math.floor(level || 1));
  if (lvl >= 4) return { tier: 4, name: 'Cấm Vệ Hoàng Kim', gear: 'Giáp vàng ròng · Mào lông đỏ · Thương thần', icon: '👑⚔️🛡️' };
  if (lvl === 3) return { tier: 3, name: 'Kỵ Binh Thiết Giáp', gear: 'Giáp thép xanh · Mào chiến · Kích dài', icon: '🐎🛡️⚔️' };
  if (lvl === 2) return { tier: 2, name: 'Bộ Binh Giáp Sắt', gear: 'Giáp sắt bạc · Mũ chiến · Giáo thép', icon: '🛡️🗡️' };
  return { tier: 1, name: 'Dân Binh Giáo Gỗ', gear: 'Áo vải · Giáo tre đầu đồng', icon: '⛺🛡️' };
}

const HUD_CSS = `
  .vc-hud{position:absolute;inset:0;z-index:5;color:#f3f5e9;pointer-events:none;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;user-select:none}
  .vc-top{position:absolute;top:calc(8px + env(safe-area-inset-top,0px));left:10px;right:10px;max-width:680px;margin:0 auto;pointer-events:none}
  .vc-headrow{display:flex;align-items:center;justify-content:space-between;gap:5px;margin-bottom:5px;min-height:36px}
  .vc-title{flex:1;margin:0;text-align:left;padding-left:4px;font-size:clamp(13px,2.6vw,21px);line-height:1.1;letter-spacing:.5px;font-weight:900;color:#f4e3b2;text-shadow:0 2px 6px #0d151d;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vc-head-controls{display:flex;align-items:center;gap:4px;flex-shrink:0}
  .vc-mini-ctrl{height:34px;min-width:34px;padding:0 9px;border:1px solid #9bc8f4;border-radius:10px;background:rgba(28,74,114,.92);color:#f1f7ff;font:900 11.5px system-ui,sans-serif;letter-spacing:.2px;pointer-events:auto;cursor:pointer;touch-action:manipulation;display:inline-flex;align-items:center;justify-content:center;gap:4px;box-shadow:0 3px 10px rgba(0,0,0,.35)}
  .vc-mini-ctrl.night{border-color:#f6cf78;background:rgba(36,34,68,.94);color:#ffe9a8}
  .vc-mini-ctrl:active{transform:translateY(1px);filter:brightness(1.15)}

  .vc-card{background:rgba(15,27,37,.92);backdrop-filter:blur(6px);border:1px solid rgba(213,190,132,.42);box-shadow:0 6px 20px rgba(0,0,0,.38)}
  .vc-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:4px}
  .vc-stat{min-height:40px;border:0;border-radius:9px;background:rgba(255,255,255,.06);display:flex;flex-direction:column;justify-content:center;align-items:center;color:inherit;font:inherit;padding:2px}
  .vc-score-button{pointer-events:auto;cursor:pointer;touch-action:manipulation}.vc-score-button:active{filter:brightness(1.25)}
  .vc-stat b{font-size:clamp(12px,2.2vw,16.5px);line-height:1.05;color:#fff5dc;white-space:nowrap}
  .vc-stat span{font-size:8.5px;letter-spacing:.4px;color:#aebdbe;text-transform:uppercase;font-weight:750;margin-top:2px;white-space:nowrap}
  .vc-stat.warn b{color:#ff9e94}
  .vc-resources{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:4px;padding:3px}
  .vc-resource{display:flex;align-items:center;justify-content:center;gap:5px;border-radius:8px;background:rgba(255,255,255,.06);min-height:26px;font-size:12px;font-weight:850;color:#fff3d3}
  .vc-resource em{font-style:normal;font-size:13px}
  .vc-map-legend{display:flex;justify-content:space-between;align-items:center;gap:6px;margin:3px 4px 0;color:#e2e9db;font-size:10px;font-weight:750;text-shadow:0 1px 3px #000}
  .vc-upkeep-pill{color:#a8dfc6;font-weight:800}
  .vc-upkeep-pill.drain{color:#ffb4ab}
  .vc-legend-dots{display:flex;gap:7px}
  .vc-legend-dots span{display:inline-flex;align-items:center;gap:3px}.vc-legend-dots b{display:inline-flex;width:13px;height:13px;align-items:center;justify-content:center;border-radius:50%;font-size:8.5px;color:#fff}
  .vc-legend-dots .ally{background:#1e90ff}.vc-legend-dots .ready{background:#278b6b}.vc-legend-dots .blocked{background:#874552}.vc-legend-dots .capital{background:#39729a}.vc-edit .vc-map-legend{display:none}

  .vc-battle-toast{display:none;margin-top:6px;padding:8px 12px;border-radius:12px;pointer-events:none;align-items:center;gap:9px;box-shadow:0 4px 16px rgba(0,0,0,.45)}
  .vc-battle-toast.show{display:flex}
  .vc-battle-toast.win{background:rgba(20,58,46,.96);border:1.5px solid #7ce7b6}
  .vc-battle-toast.lose{background:rgba(66,24,28,.96);border:1.5px solid #f28b82}
  .vc-bt-icon{font-size:22px;line-height:1;flex-shrink:0}
  .vc-bt-body{flex:1;min-width:0}
  .vc-bt-title{font-size:12.5px;font-weight:950;letter-spacing:.3px}
  .vc-battle-toast.win .vc-bt-title{color:#9bf5cb}
  .vc-battle-toast.lose .vc-bt-title{color:#ffb4ab}
  .vc-bt-desc{font-size:11px;color:#e4ece9;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

  @media(max-width:768px),(max-height:540px){
    .vc-top{top:calc(6px + env(safe-area-inset-top,0px));left:8px;right:8px}
    .vc-headrow{min-height:30px;margin-bottom:4px}
    .vc-mini-ctrl{height:30px;min-width:30px;padding:0 7px;font-size:10.5px;border-radius:9px}
    .vc-mini-ctrl .vc-home-label{display:none}
    .vc-stat{min-height:34px}
    .vc-stat b{font-size:12px}
    .vc-stat span{font-size:8px}
    .vc-resource{min-height:22px;font-size:11px}
    .vc-map-legend{font-size:9px;gap:4px;margin-top:2px}
    .vc-bottom{left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom,0px));padding:8px 10px;border-radius:14px}
    .vc-cityname{font-size:14px}
    .vc-citystats{font-size:11px}
    .vc-status{font-size:10.5px}
    .vc-enter-main-btn{min-height:42px;padding:0 10px;font-size:11.5px;border-radius:11px}
  }

  .vc-bottom{position:absolute;left:12px;right:12px;bottom:calc(10px + env(safe-area-inset-bottom,0px));max-width:560px;margin:0 auto;padding:9px 12px;pointer-events:auto;border-radius:16px}
  .vc-bottom-row{display:flex;align-items:center;justify-content:space-between;gap:6px}
  .vc-bottom-info{flex:1;min-width:0}
  .vc-bottom-btns{display:flex;align-items:center;gap:6px;flex-shrink:0}
  .vc-cityname{font-size:clamp(14px,2.6vw,18px);font-weight:900;color:#f6dfac;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vc-citystats{font-size:11.5px;color:#c2d4d2;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vc-status{font-size:11px;color:#9eb5b3;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vc-enter-main-btn{min-height:46px;padding:0 12px;border:1.5px solid #b6de8e;border-radius:12px;background:#446633;color:#f7ffeb;font:900 12px system-ui,sans-serif;letter-spacing:.3px;display:flex;align-items:center;justify-content:center;gap:4px;cursor:pointer;pointer-events:auto;touch-action:manipulation;flex-shrink:0}
  .vc-enter-main-btn.gather{border-color:#7ec8ff;background:#1e568a;color:#eef8ff}
  .vc-enter-main-btn:active{transform:translateY(1px);filter:brightness(1.15)}
  .vc-enter-main-btn:disabled{opacity:.42;filter:saturate(.4);cursor:default}

  .vc-editnote{display:none;min-height:60px;align-items:center;justify-content:center;text-align:center;color:#e1e9dc;font-weight:800;font-size:13px;line-height:1.4;padding:4px}
  .vc-edit .vc-bottom-row,.vc-edit .vc-capital-action{display:none}.vc-edit .vc-editnote{display:flex}

  .vc-city-modal{position:absolute;inset:0;z-index:7;display:none;align-items:flex-end;justify-content:center;padding:10px 10px calc(10px + env(safe-area-inset-bottom,0px));background:rgba(5,12,18,.62);pointer-events:auto}
  @media(min-height:740px){.vc-city-modal{align-items:center}}
  .vc-city-modal.show{display:flex}
  .vc-ml-card{width:100%;max-width:450px;max-height:86vh;overflow-y:auto;padding:14px;border-radius:20px;background:#162834;border:1.5px solid rgba(226,199,133,.72);color:#f5f0e1;pointer-events:auto}
  .vc-ml-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.1)}
  .vc-ml-badge{display:inline-block;padding:2px 8px;border-radius:7px;font-size:10.5px;font-weight:900;letter-spacing:.5px;text-transform:uppercase;margin-bottom:3px}
  .vc-ml-title{margin:0;font-size:19px;font-weight:950;color:#fae5b4;line-height:1.15}
  .vc-ml-close{width:36px;height:36px;border-radius:10px;border:1px solid #6c8891;background:#283e49;color:#fff;font-size:20px;cursor:pointer;pointer-events:auto;touch-action:manipulation;flex-shrink:0}

  .vc-ml-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:10px 0}
  .vc-ml-stat-box{padding:8px 5px;border-radius:12px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);text-align:center}
  .vc-ml-stat-box span{display:block;font-size:9.5px;font-weight:800;letter-spacing:.4px;color:#a9c0be;text-transform:uppercase}
  .vc-ml-stat-box b{display:block;font-size:15.5px;font-weight:950;color:#fff4d4;margin-top:2px}
  .vc-ml-stat-box small{display:block;font-size:10px;color:#8ad9b8;margin-top:1px;font-weight:700}
  .vc-ml-stat-box.fog b{color:#a7b8c2;letter-spacing:1px}
  .vc-ml-stat-box.fog small{color:#94a7b2}

  .vc-ml-intel-banner{display:none;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;margin-bottom:9px;border-radius:11px;background:rgba(24,44,62,.85);border:1px dashed rgba(154,199,235,.45);font-size:11.5px;color:#cfe3f5}
  .vc-ml-intel-banner.visible{display:flex}
  .vc-ml-intel-banner.revealed{border-style:solid;border-color:rgba(116,227,178,.55);background:rgba(23,62,53,.78);color:#bdf5dc}

  .vc-ml-guard-box{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;margin-bottom:9px;border-radius:12px;background:rgba(36,68,92,.55);border:1px solid rgba(140,198,242,.35)}
  .vc-ml-guard-box b{display:block;font-size:12px;color:#e3f3ff}
  .vc-ml-guard-box small{display:block;font-size:10.5px;color:#b2cfe4;margin-top:1px}
  .vc-ml-guard-btns{display:flex;gap:5px;flex-shrink:0}
  .vc-ml-guard-btns button{min-height:34px;padding:0 9px;border-radius:9px;border:1px solid #8cc6f2;background:#295273;color:#fff;font-size:11px;font-weight:850;cursor:pointer;pointer-events:auto;touch-action:manipulation}
  .vc-ml-guard-btns button:disabled{opacity:.4}

  .vc-ml-actions{display:grid;grid-template-columns:repeat(2,1fr);gap:7px}
  .vc-ml-btn{min-height:48px;padding:6px;border-radius:12px;border:1px solid rgba(255,255,255,.2);font:inherit;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;cursor:pointer;pointer-events:auto;touch-action:manipulation;text-align:center}
  .vc-ml-btn b{font-size:12.5px;font-weight:900}
  .vc-ml-btn span{font-size:10px;opacity:.92}
  .vc-ml-btn.attack{background:#9b392e;border-color:#f59e90}
  .vc-ml-btn.scout{background:#235c86;border-color:#8ecaf7}
  .vc-ml-btn.gather{background:#1b5e96;border-color:#7cc5ff}
  .vc-ml-btn.upgrade{background:#28705f;border-color:#83e0be}
  .vc-ml-btn.enter{grid-column:1/-1;background:#486a35;border-color:#b6de8e}
  .vc-ml-btn:active{transform:translateY(1px);filter:brightness(1.12)}
  .vc-ml-btn:disabled{opacity:.42;filter:saturate(.5);cursor:default}

  .vc-city-interior{position:absolute;inset:0;z-index:9;display:none;flex-direction:column;gap:10px;overflow:auto;padding:calc(12px + env(safe-area-inset-top,0px)) 12px calc(20px + env(safe-area-inset-bottom,0px));background:#1b302b;pointer-events:auto;color:#f5eedc}
  .vc-city-interior.show{display:flex}
  .vc-interior-head{display:grid;grid-template-columns:104px 1fr;gap:8px;align-items:center;max-width:880px;width:100%;margin:0 auto}
  .vc-city-back{min-height:42px;border:1px solid #b9d49a;border-radius:12px;background:#365846;color:#f7ffeb;font-size:12px;font-weight:900;pointer-events:auto;cursor:pointer;touch-action:manipulation}
  .vc-interior-title{text-align:center}.vc-interior-title b{display:block;font-size:clamp(17px,3.2vw,24px);color:#f6dfac}.vc-interior-title span{font-size:11.5px;color:#d0ddc6}
  .vc-interior-resources{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  .vc-interior-resources span{display:flex;justify-content:center;gap:5px;padding:6px;border-radius:10px;background:rgba(8,20,18,.5);font-size:13.5px;font-weight:900}

  .vc-estate-scene{position:relative;max-width:880px;width:100%;margin:0 auto;border:2px solid rgba(224,204,148,.65);border-radius:18px;overflow:hidden;background:#4e7a3e}
  .vc-estate-banner{display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:rgba(15,28,21,.84);border-bottom:1px solid rgba(224,204,148,.35);font-size:11.5px;font-weight:850;color:#f3e4bc}
  .vc-estate-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:10px}
  @media(min-width:680px){.vc-estate-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}

  .vc-zone-card{position:relative;display:flex;flex-direction:column;justify-content:space-between;min-height:146px;padding:8px;border-radius:14px;border:1.5px solid rgba(245,235,198,.48);overflow:hidden}
  .vc-zone-card.farm{background:#7e8f3c}
  .vc-zone-card.pasture{background:#477d3b}
  .vc-zone-card.barracks{background:#5a462f}
  .vc-zone-card.barracks.skin-t2{background:#3b495c;border-color:#cbd5e1}
  .vc-zone-card.barracks.skin-t3{background:#1e4499;border-color:#93c5fd}
  .vc-zone-card.barracks.skin-t4{background:#9c4a0d;border-color:#fde047}
  .vc-zone-card.expedition{background:#2d5150}

  .vc-zone-badge{align-self:flex-start;padding:2px 7px;border-radius:7px;background:rgba(14,24,18,.78);color:#ffe8ad;font-size:10px;font-weight:850;letter-spacing:.2px}
  .vc-zone-visual{display:flex;flex-direction:column;align-items:center;justify-content:center;margin:4px 0;text-align:center}
  .vc-zone-emojis{font-size:23px;line-height:1.2;letter-spacing:2px}
  .vc-zone-rows{font-size:11.5px;letter-spacing:1px;opacity:.92;margin-top:2px}
  .vc-zone-footer{background:rgba(12,22,16,.75);border-radius:9px;padding:5px 6px;text-align:center}
  .vc-zone-footer b{display:block;font-size:11.5px;color:#fff4d2}
  .vc-zone-footer small{display:block;font-size:10px;color:#cfe0c8;margin-top:1px}

  .vc-city-buildings{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;max-width:880px;width:100%;margin:0 auto}
  .vc-building-card{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0;padding:8px 6px;border:1px solid rgba(225,211,165,.35);border-radius:13px;background:rgba(13,26,28,.82);text-align:center}
  .vc-building-card .icon{font-size:20px}.vc-building-card b{font-size:11.5px;line-height:1.15}.vc-building-card small{min-height:26px;color:#c7d3c4;font-size:10px;line-height:1.2}
  .vc-building-bonus{display:inline-block;padding:2px 6px;border-radius:6px;background:rgba(131,224,190,.18);border:1px solid rgba(131,224,190,.45);color:#98f5ce;font-size:10px;font-weight:850}
  .vc-building-upgrade{width:100%;min-height:42px;border:1px solid #b6d68f;border-radius:10px;background:#446b39;color:#f5ffe9;font-size:10.5px;font-weight:900;line-height:1.2;pointer-events:auto;cursor:pointer;touch-action:manipulation}
  .vc-building-upgrade:disabled{opacity:.45;filter:saturate(.55)}

  .vc-supply-panel{padding:10px 12px;border:1px solid rgba(225,211,165,.38);border-radius:14px;background:rgba(13,26,28,.84);max-width:880px;width:100%;margin:0 auto}
  .vc-supply-head{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px}
  .vc-supply-head b{font-size:12.5px;color:#f4e2b6}
  .vc-supply-head span{font-size:10.5px;font-weight:800;color:#98e3c1;background:rgba(39,139,107,.25);padding:2px 8px;border-radius:7px;border:1px solid rgba(131,224,190,.35)}

  .vc-supply-qty-box{display:flex;flex-direction:column;gap:6px;padding:8px 10px;margin-bottom:8px;border-radius:11px;background:rgba(255,255,255,.05);border:1px solid rgba(225,211,165,.24)}
  .vc-supply-qty-top{display:flex;align-items:center;justify-content:space-between;gap:6px}
  .vc-supply-qty-label{font-size:11px;font-weight:850;color:#e9dfc4}
  .vc-supply-qty-controls{display:flex;align-items:center;gap:5px}
  .vc-qty-btn{min-width:34px;height:32px;padding:0 8px;border-radius:8px;border:1px solid #8bb8c4;background:#284654;color:#fff;font:900 13px system-ui,sans-serif;cursor:pointer;pointer-events:auto;touch-action:manipulation}
  .vc-qty-btn.max{font-size:10.5px;background:#2f6353;border-color:#84deb9}
  .vc-qty-btn:disabled{opacity:.4}
  .vc-qty-val{min-width:46px;text-align:center;font-size:15px;font-weight:950;color:#ffe69e;font-variant-numeric:tabular-nums}
  .vc-supply-slider{width:100%;height:24px;margin:0;accent-color:#68d8ae;cursor:pointer;pointer-events:auto}

  .vc-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
  .vc-action{min-height:48px;border:1px solid rgba(255,255,255,.18);border-radius:11px;color:#f5f3e8;background:#2b404d;font:inherit;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2px;cursor:pointer;pointer-events:auto;touch-action:manipulation;padding:5px}
  .vc-action b{font-size:11.5px;line-height:1.1}
  .vc-action span{font-size:10px;line-height:1.15;color:#d6e2de;text-align:center}
  .vc-action.wood{background:#7b5f34;border-color:#c9ad72}
  .vc-action.food{background:#4f6840;border-color:#a4c17f}
  .vc-action.farm{background:#5f7d4a;border-color:#b0cd83}
  .vc-action:active{transform:translateY(1px);filter:brightness(1.15)}
  .vc-action:disabled{opacity:.44;filter:saturate(.55);cursor:default}

  .vc-guard-panel{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;border:1px solid rgba(225,211,165,.35);border-radius:14px;background:rgba(13,26,28,.82);max-width:880px;width:100%;margin:0 auto}
  .vc-guard-title{flex:1;min-width:160px;display:flex;flex-direction:column;gap:2px}.vc-guard-title b{font-size:13px;color:#f2dfb3}.vc-guard-title small{font-size:11px;color:#c7d3c4}
  .vc-guard-actions{display:flex;gap:6px}.vc-guard-actions button{padding:6px 10px;min-height:40px;border:1px solid #b6d68f;border-radius:10px;background:#446b39;color:#f5ffe9;font-size:11px;font-weight:900;line-height:1.2;pointer-events:auto;cursor:pointer;touch-action:manipulation}.vc-guard-actions button:disabled{opacity:.45}
  .vc-interior-status{min-height:18px;max-width:880px;width:100%;margin:0 auto;color:#e6e3d5;font-size:12px;line-height:1.35;text-align:center}

  .vc-victory{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(8,17,22,.72);pointer-events:auto}
  .vc-victory.show{display:flex}
  .vc-victorycard{width:84%;max-width:460px;padding:24px 18px;text-align:center;border-radius:22px;background:#1e343d;border:1px solid #d8be7b}
  .vc-victorycard b{display:block;font-size:24px;color:#f3dfa7;margin-bottom:6px}
  .vc-victorycard span{font-size:15px;color:#d3e0d5}
  .vc-scoreboard{position:absolute;inset:0;z-index:8;display:none;align-items:center;justify-content:center;background:rgba(6,14,20,.78);pointer-events:auto}
  .vc-scoreboard.show{display:flex}
  .vc-scorecard{width:88%;max-width:500px;max-height:78%;overflow:auto;padding:16px;border-radius:20px;background:#1c333e;border:1px solid rgba(217,195,137,.75)}
  .vc-scorehead{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;color:#f1dfaf;font-size:18px;font-weight:900}
  .vc-scoreclose{min-width:76px;min-height:38px;border-radius:10px;border:1px solid #78939a;background:#344d58;color:white;font-size:13px;font-weight:800;pointer-events:auto;touch-action:manipulation}
  .vc-score-row{display:grid;grid-template-columns:12px 1fr auto auto;align-items:center;gap:8px;padding:9px 5px;border-bottom:1px solid rgba(255,255,255,.09);font-size:13px}
  .vc-score-dot{width:11px;height:11px;border-radius:50%}.vc-score-name{font-weight:800}.vc-score-cities{color:#b7c7c6;font-size:11.5px}.vc-score-vp{font-weight:900;color:#ffe39e}
  .vc-deployment{position:absolute;inset:0;z-index:8;display:none;align-items:center;justify-content:center;padding:12px;background:rgba(5,12,18,.82);pointer-events:auto}
  .vc-deployment.show{display:flex}
  .vc-deploy-card{width:94%;max-width:480px;padding:16px;border:1px solid rgba(222,196,132,.78);border-radius:20px;background:#1b313b}
  .vc-deploy-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px}
  .vc-deploy-kicker{font-size:10.5px;letter-spacing:1.2px;font-weight:900;color:#80dbbd}
  .vc-deploy-title{margin:2px 0 0;font-size:20px;line-height:1.1;color:#f5e5bc;font-weight:900}
  .vc-deploy-close{width:40px;height:40px;border:1px solid #78939a;border-radius:11px;background:#314a55;color:#fff;font-size:22px;pointer-events:auto;touch-action:manipulation}
  .vc-deploy-meta{padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.06);color:#cad8d5;font-size:12px;line-height:1.3}
  .vc-deploy-count-row{display:grid;grid-template-columns:52px 1fr 52px;align-items:center;gap:8px;margin:10px 0 6px;text-align:center}
  .vc-deploy-adjust{width:52px;height:52px;border:1px solid #71929a;border-radius:12px;background:#304b57;color:#fff;font-size:24px;font-weight:800;pointer-events:auto;touch-action:manipulation}
  .vc-deploy-count{display:block;color:#fff0c9;font-size:32px;line-height:1;font-weight:950;font-variant-numeric:tabular-nums}
  .vc-deploy-count-label{display:block;margin-top:3px;color:#aebfbe;font-size:10px;letter-spacing:.8px;font-weight:850}
  .vc-deploy-slider{display:block;width:100%;height:30px;margin:2px 0 0;accent-color:#60d6ac;pointer-events:auto;touch-action:pan-x;cursor:pointer}
  .vc-deploy-limits{display:flex;justify-content:space-between;color:#aebfbe;font-size:11px;font-weight:750;margin-top:-2px}
  .vc-deploy-strength{display:flex;justify-content:space-between;align-items:center;gap:6px;margin:10px 0;padding:8px 10px;border-radius:10px;background:rgba(0,0,0,.22);color:#d7e2dc;font-size:12px;font-weight:800}
  .vc-deploy-strength.can-capture{color:#9bf0cb}.vc-deploy-strength.cannot-capture{color:#f0c18e}
  .vc-deploy-recommended{min-height:36px;padding:5px 9px;border:1px solid rgba(255,255,255,.16);border-radius:8px;background:#405c62;color:#f4e8c7;font-size:10.5px;font-weight:900;pointer-events:auto;touch-action:manipulation}
  .vc-deploy-actions{display:grid;grid-template-columns:1fr 1.35fr;gap:8px;margin-top:10px}
  .vc-deploy-action{min-height:48px;border-radius:12px;border:1px solid #718e95;background:#314a55;color:#fff;font-size:14px;font-weight:900;pointer-events:auto;touch-action:manipulation}
  .vc-deploy-action.confirm{border-color:#83e4bd;background:#277060;color:#f3fff9}
  .vc-capital-action{display:none;width:100%;min-height:34px;margin:0 0 6px;border:1px solid #e59d68;border-radius:10px;background:#683530;color:#fff0df;font:900 11px system-ui,sans-serif;letter-spacing:.3px;pointer-events:auto;touch-action:manipulation}
  .vc-capital-action.visible{display:block}
  .vc-capital-confirm{position:absolute;inset:0;z-index:10;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(7,10,14,.84);pointer-events:auto}
  .vc-capital-confirm.show{display:flex}
  .vc-capital-card{width:90%;max-width:460px;padding:20px 16px;border:1px solid #e49b6d;border-radius:18px;background:#2c2831;text-align:center}
  .vc-capital-icon{font-size:34px}.vc-capital-title{margin:6px 0 8px;color:#ffe0c5;font-size:19px;font-weight:950}
  .vc-capital-copy{margin:0 0 14px;color:#d4d8d6;font-size:13px;line-height:1.45}
  .vc-capital-buttons{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .vc-capital-buttons button{min-height:48px;border-radius:11px;border:1px solid #79898e;background:#354850;color:#fff;font-size:13px;font-weight:900;pointer-events:auto;touch-action:manipulation}
  .vc-capital-buttons .danger{border-color:#f2b18a;background:#8b4238;color:#fff6ec}
`;

function warpCoordinates(gridX, gridZ) {
  const gx = Number.isFinite(gridX) ? gridX : 0;
  const gz = Number.isFinite(gridZ) ? gridZ : 0;
  return {
    x: gx + 0.14 * gz + 0.38 * Math.sin(gz * 0.55 + gx * 0.2) + 0.18 * Math.sin(gx * 0.9),
    z: gz - 0.1 * gx + 0.42 * Math.sin(gx * 0.48 + gz * 0.22) + 0.15 * Math.cos(gz * 0.65)
  };
}

function worldPosition(point) {
  const px = Number.isFinite(point?.x) ? point.x : 0;
  const py = Number.isFinite(point?.y) ? point.y : 0;
  const gridX = (px - MAP_CENTER_X) / WORLD_SCALE;
  const gridZ = (py - MAP_CENTER_Y) / WORLD_SCALE;
  return warpCoordinates(gridX, gridZ);
}

function mapPosition(world) {
  let gridX = Number.isFinite(world?.x) ? world.x : 0;
  let gridZ = Number.isFinite(world?.z) ? world.z : 0;
  for (let i = 0; i < 8; i += 1) {
    const estimate = warpCoordinates(gridX, gridZ);
    gridX += world.x - estimate.x;
    gridZ += world.z - estimate.z;
  }
  return {
    x: gridX * WORLD_SCALE + MAP_CENTER_X,
    y: gridZ * WORLD_SCALE + MAP_CENTER_Y
  };
}

function ownerColor(owner, config) {
  if (owner === PLAYER_FACTION) return config.playerColor || FACTION_TINT.player;
  if (owner === 'bot_ember') return config.botEmberColor || FACTION_TINT.bot_ember;
  if (owner === 'bot_iris') return config.botIrisColor || FACTION_TINT.bot_iris;
  if (owner === 'bot_azure') return config.botAzureColor || FACTION_TINT.bot_azure;
  if (owner === 'bot_jade') return config.botJadeColor || FACTION_TINT.bot_jade;
  if (owner === 'bot_ash') return config.botAshColor || FACTION_TINT.bot_ash;
  if (owner === 'bot_sand') return config.botSandColor || FACTION_TINT.bot_sand;
  return config.neutralColor || FACTION_TINT.neutral;
}

function ownerLabel(owner) {
  if (owner === PLAYER_FACTION) return 'Thành của bạn';
  if (owner === 'neutral') return 'Thành trung lập';
  return `Lãnh chúa ${BOT_LABELS[owner] || 'Địch'}`;
}

function makeRoundedLabel(THREE, width = 220, height = 72) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 20;
  return { canvas, context, texture, sprite };
}

function drawActionMarker(context, markerType, canvasW, canvasH) {
  if (!markerType) return;
  const x = canvasW - 20;
  const y = canvasH - 20;
  const attackable = markerType === 'attackable';
  const capital = markerType === 'capital';
  const ally = markerType === 'ally';
  context.save();
  context.beginPath();
  context.arc(x, y, 13, 0, Math.PI * 2);
  context.fillStyle = ally ? '#1e90ff' : attackable ? '#278b6b' : capital ? '#39729a' : '#874552';
  context.fill();
  context.strokeStyle = 'rgba(255,255,255,.92)';
  context.lineWidth = 2;
  context.stroke();
  context.lineCap = 'round';

  if (ally) {
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.moveTo(x, y - 6);
    context.lineTo(x + 6, y + 4);
    context.lineTo(x - 6, y + 4);
    context.closePath();
    context.fill();
  } else if (attackable) {
    context.strokeStyle = '#ffffff';
    context.lineWidth = 2.3;
    context.beginPath();
    context.moveTo(x - 5, y - 6);
    context.lineTo(x + 5, y + 5);
    context.moveTo(x + 5, y - 6);
    context.lineTo(x - 5, y + 5);
    context.stroke();
  } else if (capital) {
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.moveTo(x, y - 7);
    context.lineTo(x + 6, y - 4);
    context.lineTo(x + 4, y + 2);
    context.lineTo(x, y + 7);
    context.lineTo(x - 4, y + 2);
    context.lineTo(x - 6, y - 4);
    context.closePath();
    context.fill();
  } else {
    context.strokeStyle = '#ffffff';
    context.lineWidth = 2.2;
    context.beginPath();
    context.arc(x, y - 2, 4.5, Math.PI, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#ffffff';
    context.fillRect(x - 5, y - 2, 10, 8);
  }
  context.restore();
}

function paintLabel(label, title, detail, tint, markerType = null, isAlly = false) {
  const { canvas, context } = label;
  context.clearRect(0, 0, canvas.width, canvas.height);
  const grad = context.createLinearGradient(0, 0, 0, canvas.height);
  if (isAlly) {
    grad.addColorStop(0, 'rgba(18, 56, 98, 0.96)');
    grad.addColorStop(1, 'rgba(10, 29, 52, 0.96)');
  } else {
    grad.addColorStop(0, 'rgba(26, 40, 52, 0.95)');
    grad.addColorStop(1, 'rgba(13, 22, 30, 0.95)');
  }
  context.fillStyle = grad;
  context.beginPath();
  context.roundRect(3, 3, canvas.width - 6, canvas.height - 6, 14);
  context.fill();
  context.strokeStyle = tint;
  context.lineWidth = isAlly ? 4 : 3;
  context.stroke();

  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = isAlly ? '#d2ecff' : '#faeac4';
  context.font = 'bold 21px system-ui, sans-serif';
  context.fillText(title, canvas.width / 2, 23, canvas.width - 16);
  context.fillStyle = isAlly ? '#ffffff' : '#d6e4dc';
  context.font = 'bold 16.5px system-ui, sans-serif';
  const detailX = markerType ? (canvas.width - 26) / 2 : canvas.width / 2;
  const detailMaxW = markerType ? canvas.width - 46 : canvas.width - 16;
  context.fillText(detail, detailX, 48, detailMaxW);
  drawActionMarker(context, markerType, canvas.width, canvas.height);
  label.texture.needsUpdate = true;
}

/* ============================================================================
- HỆ THỐNG HẠT (PARTICLE SYSTEM): BỤI CHÂN HÀNH QUÂN, KHÓI & LỬA CÔNG THÀNH
- ========================================================================== */
function createSoftParticleTexture(THREE) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.65)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBattleParticleSystem(THREE, scene) {
  const MAX_SMOKE_DUST = 900;
  const MAX_FIRE_SPARKS = 550;
  const spriteTex = createSoftParticleTexture(THREE);

  function createPool(maxCount, blending, baseSize) {
    const positions = new Float32Array(maxCount * 3);
    const colors = new Float32Array(maxCount * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: baseSize,
      map: spriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending,
      sizeAttenuation: true
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = blending === THREE.AdditiveBlending ? 14 : 12;
    scene.add(points);

    const particles = Array.from({ length: maxCount }, () => ({
      active: false,
      x: 0, y: -50, z: 0,
      vx: 0, vy: 0, vz: 0,
      age: 0, life: 1,
      r0: 1, g0: 1, b0: 1,
      r1: 0, g1: 0, b1: 0
    }));
    let cursor = 0;

    return {
      spawn(opts) {
        const p = particles[cursor];
        cursor = (cursor + 1) % maxCount;
        p.active = true;
        p.x = opts.x;
        p.y = opts.y;
        p.z = opts.z;
        p.vx = opts.vx || 0;
        p.vy = opts.vy || 0;
        p.vz = opts.vz || 0;
        p.age = 0;
        p.life = opts.life || 1;
        p.r0 = opts.r0; p.g0 = opts.g0; p.b0 = opts.b0;
        p.r1 = opts.r1 ?? opts.r0 * 0.3;
        p.g1 = opts.g1 ?? opts.g0 * 0.3;
        p.b1 = opts.b1 ?? opts.b0 * 0.3;
      },
      step(dt) {
        for (let i = 0; i < maxCount; i += 1) {
          const p = particles[i];
          const idx = i * 3;
          if (!p.active) {
            positions[idx] = 0;
            positions[idx + 1] = -80;
            positions[idx + 2] = 0;
            continue;
          }
          p.age += dt;
          if (p.age >= p.life) {
            p.active = false;
            positions[idx + 1] = -80;
            continue;
          }
          const t = p.age / p.life;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          p.vx *= 0.96;
          p.vz *= 0.96;

          positions[idx] = p.x;
          positions[idx + 1] = p.y;
          positions[idx + 2] = p.z;

          const fade = 1 - t;
          colors[idx] = (p.r0 + (p.r1 - p.r0) * t) * fade;
          colors[idx + 1] = (p.g0 + (p.g1 - p.g0) * t) * fade;
          colors[idx + 2] = (p.b0 + (p.b1 - p.b0) * t) * fade;
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
      },
      dispose() {
        scene.remove(points);
        geo.dispose();
        mat.dispose();
      }
    };
  }

  const dustSmokePool = createPool(MAX_SMOKE_DUST, THREE.NormalBlending, 0.34);
  const fireSparkPool = createPool(MAX_FIRE_SPARKS, THREE.AdditiveBlending, 0.28);

  return {
    // Bụi đất tung lên dưới chân đoàn quân / nông dân đang hành quân
    emitMarchDust(x, z, intensity = 1) {
      const count = intensity > 1.3 ? 2 : 1;
      for (let i = 0; i < count; i += 1) {
        dustSmokePool.spawn({
          x: x + (Math.random() - 0.5) * 0.26,
          y: -0.07 + Math.random() * 0.05,
          z: z + (Math.random() - 0.5) * 0.26,
          vx: (Math.random() - 0.5) * 0.28,
          vy: 0.22 + Math.random() * 0.22,
          vz: (Math.random() - 0.5) * 0.28,
          life: 0.65 + Math.random() * 0.45,
          r0: 0.78, g0: 0.69, b0: 0.52,
          r1: 0.45, g1: 0.42, b1: 0.36
        });
      }
    },

    // Khói lửa công thành & chiến trận bùng cháy
    emitSiegeFireAndSmoke(x, z, heavy = false) {
      const fireCount = heavy ? 6 : 2;
      const smokeCount = heavy ? 4 : 1;

      for (let i = 0; i < fireCount; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.random() * 0.52;
        fireSparkPool.spawn({
          x: x + Math.cos(angle) * radius,
          y: 0.06 + Math.random() * 0.25,
          z: z + Math.sin(angle) * radius,
          vx: (Math.random() - 0.5) * (heavy ? 1.4 : 0.6),
          vy: (heavy ? 1.2 : 0.75) + Math.random() * 0.9,
          vz: (Math.random() - 0.5) * (heavy ? 1.4 : 0.6),
          life: 0.45 + Math.random() * 0.4,
          r0: 1.0, g0: 0.72, b0: 0.22,
          r1: 0.95, g1: 0.18, b1: 0.04
        });
      }

      for (let i = 0; i < smokeCount; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.random() * 0.45;
        dustSmokePool.spawn({
          x: x + Math.cos(angle) * radius,
          y: 0.22 + Math.random() * 0.2,
          z: z + Math.sin(angle) * radius,
          vx: (Math.random() - 0.5) * 0.35 + 0.12,
          vy: 0.65 + Math.random() * 0.55,
          vz: (Math.random() - 0.5) * 0.35,
          life: 1.1 + Math.random() * 0.8,
          r0: 0.32, g0: 0.28, b0: 0.26,
          r1: 0.12, g1: 0.12, b1: 0.13
        });
      }
    },

    update(dt) {
      dustSmokePool.step(dt);
      fireSparkPool.step(dt);
    },

    dispose() {
      dustSmokePool.dispose();
      fireSparkPool.dispose();
      spriteTex.dispose();
    }
  };
}

/* ============================================================================
- TEXTURE ĐỊA HÌNH CHI TIẾT CAO (CỎ CHI TIẾT, ĐÁ NÚI, SÔNG NGÒI, ĐƯỜNG ĐẤT)
- ========================================================================== */
function createDetailedTerrainTexture(THREE, territories) {
  const size = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const hash = (x, y) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };
  const noise2D = (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    return hash(ix, iy) * (1 - ux) * (1 - uy)
      + hash(ix + 1, iy) * ux * (1 - uy)
      + hash(ix, iy + 1) * (1 - ux) * uy
      + hash(ix + 1, iy + 1) * ux * uy;
  };
  const fbm = (x, y) => (
    0.52 * noise2D(x, y)
    + 0.28 * noise2D(x * 2.15, y * 2.15)
    + 0.13 * noise2D(x * 4.4, y * 4.4)
    + 0.07 * noise2D(x * 9.1, y * 9.1)
  );

  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x / size) * 14.0;
      const ny = (y / size) * 14.0;
      const elevation = fbm(nx, ny);
      const micro = noise2D(nx * 14.0, ny * 14.0);
      const heatherMask = fbm(nx * 2.6 - 6.3, ny * 2.6 + 8.1);
      const t = Math.max(0, Math.min(1, elevation * 0.78 + micro * 0.22));

      let r; let g; let b;
      if (t < 0.34) {
        const k = t / 0.34;
        r = 52 + (78 - 52) * k;
        g = 88 + (118 - 88) * k;
        b = 38 + (46 - 38) * k;
      } else if (t < 0.72) {
        const k = (t - 0.34) / 0.38;
        r = 78 + (116 - 78) * k;
        g = 118 + (144 - 118) * k;
        b = 46 + (58 - 46) * k;
      } else {
        const k = (t - 0.72) / 0.28;
        r = 116 + (146 - 116) * k;
        g = 144 + (154 - 144) * k;
        b = 58 + (82 - 58) * k;
      }

      if (heatherMask > 0.60) {
        const hStrength = Math.min(0.62, (heatherMask - 0.60) * 2.5);
        r = r * (1 - hStrength) + 124 * hStrength;
        g = g * (1 - hStrength) + 98 * hStrength;
        b = b * (1 - hStrength) + 148 * hStrength;
      }

      const idx = (y * size + x) * 4;
      img.data[idx] = r;
      img.data[idx + 1] = g;
      img.data[idx + 2] = b;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const toTex = (world) => ({
    x: ((world.x / (40.1 * 2)) + 0.5) * size,
    y: ((world.z / (39.9 * 2)) + 0.5) * size
  });

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const drawRiver = (pts) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * size, pts[0][1] * size);
    for (let i = 1; i < pts.length - 1; i += 1) {
      const xc = (pts[i][0] + pts[i + 1][0]) * 0.5 * size;
      const yc = (pts[i][1] + pts[i + 1][1]) * 0.5 * size;
      ctx.quadraticCurveTo(pts[i][0] * size, pts[i][1] * size, xc, yc);
    }
    ctx.strokeStyle = 'rgba(194, 174, 122, 0.72)';
    ctx.lineWidth = 28;
    ctx.stroke();

    ctx.strokeStyle = '#256782';
    ctx.lineWidth = 17;
    ctx.stroke();

    ctx.strokeStyle = '#3a86a3';
    ctx.lineWidth = 7;
    ctx.stroke();
  };
  drawRiver([[0.12, 0.24], [0.26, 0.32], [0.34, 0.42], [0.32, 0.58], [0.24, 0.74]]);
  drawRiver([[0.86, 0.28], [0.74, 0.38], [0.68, 0.52], [0.72, 0.68], [0.80, 0.80]]);
  ctx.restore();

  const cityPoints = new Map();
  for (const city of territories) {
    cityPoints.set(city.id, toTex(worldPosition(city)));
  }

  for (const pt of cityPoints.values()) {
    const rocky = ctx.createRadialGradient(pt.x, pt.y, 4, pt.x, pt.y, 44);
    rocky.addColorStop(0, 'rgba(136, 124, 96, 0.94)');
    rocky.addColorStop(0.55, 'rgba(126, 122, 88, 0.58)');
    rocky.addColorStop(1, 'rgba(110, 124, 74, 0)');
    ctx.fillStyle = rocky;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 44, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const city of territories) {
    const from = cityPoints.get(city.id);
    if (!from || !Array.isArray(city.neighbors)) continue;
    for (const neighborId of city.neighbors) {
      if (neighborId <= city.id) continue;
      const to = cityPoints.get(neighborId);
      if (!to) continue;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dist = Math.hypot(dx, dy) || 1;
      const cA = city.id.charCodeAt(5) || 1;
      const cB = neighborId.charCodeAt(5) || 2;
      const bend = (((cA * 17 + cB * 31) % 2 === 0) ? 1 : -1) * Math.min(30, dist * 0.16);
      const ctrlX = (from.x + to.x) * 0.5 + (-dy / dist) * bend;
      const ctrlY = (from.y + to.y) * 0.5 + (dx / dist) * bend;

      ctx.strokeStyle = 'rgba(92, 82, 54, 0.58)';
      ctx.lineWidth = 10.5;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, to.x, to.y);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(196, 180, 130, 0.85)';
      ctx.lineWidth = 5.2;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, to.x, to.y);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function createFortressGroundBlend(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
  grad.addColorStop(0, 'rgba(136, 124, 98, 0.96)');
  grad.addColorStop(0.42, 'rgba(116, 110, 82, 0.86)');
  grad.addColorStop(0.72, 'rgba(84, 108, 56, 0.48)');
  grad.addColorStop(1, 'rgba(74, 102, 48, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  for (let i = 0; i < 64; i += 1) {
    const angle = (i * 2.3999) % (Math.PI * 2);
    const dist = 14 + (i % 16) * 2.4;
    const sx = 64 + Math.cos(angle) * dist;
    const sy = 64 + Math.sin(angle) * dist;
    const r = 1.4 + (i % 3) * 0.8;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(86, 82, 66, 0.62)' : 'rgba(162, 152, 128, 0.5)';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
}

function createIslandLayer(THREE, scene, options) {
  const { radiusX, radiusZ, y, phase = 0, material, centerX = 0, centerZ = 0, receiveShadow = false } = options;
  const shape = new THREE.Shape();
  const steps = 80;
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const ripple = 1 + 0.035 * Math.sin(angle * 3 + phase) + 0.025 * Math.cos(angle * 7 - phase) + 0.012 * Math.sin(angle * 11 + phase * 2);
    const x = centerX + Math.cos(angle) * radiusX * ripple;
    const z = centerZ + Math.sin(angle) * radiusZ * ripple;
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  }
  shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape, 1);
  const vertices = geometry.attributes.position;
  const uvs = geometry.attributes.uv;
  for (let index = 0; index < vertices.count; index += 1) {
    const x = vertices.getX(index);
    const yOnShape = vertices.getY(index);
    uvs.setXY(index, (x - centerX) / (radiusX * 2) + 0.5, (yOnShape + centerZ) / (radiusZ * 2) + 0.5);
  }
  uvs.needsUpdate = true;
  const island = new THREE.Mesh(geometry, material);
  island.rotation.x = -Math.PI / 2;
  island.position.y = y;
  island.receiveShadow = receiveShadow;
  scene.add(island);
  return island;
}

function createLake(THREE, scene, centerX, centerZ, radiusX, radiusZ, sandMaterial, waterMaterial) {
  const shore = new THREE.Mesh(new THREE.CircleGeometry(1, 24), sandMaterial);
  shore.rotation.x = -Math.PI / 2;
  shore.position.set(centerX, -0.065, centerZ);
  shore.scale.set(radiusX + 0.18, radiusZ + 0.18, 1);
  scene.add(shore);
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 24), waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.set(centerX, -0.04, centerZ);
  water.scale.set(radiusX, radiusZ, 1);
  scene.add(water);
}

function createRouteDots(THREE, scene, territories, positions) {
  const dots = [];
  for (const city of territories) {
    const from = positions.get(city.id);
    if (!from || !Array.isArray(city.neighbors)) continue;
    for (const neighborId of city.neighbors) {
      const other = territories.find((entry) => entry.id === neighborId);
      if (!other || other.id <= city.id) continue;
      const to = positions.get(other.id);
      if (!to) continue;
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const distance = Math.hypot(dx, dz);
      const count = Math.max(4, Math.floor(distance / 0.35));
      for (let index = 1; index < count; index += 1) {
        const t = index / count;
        const curve = Math.sin(t * Math.PI) * 0.075;
        const perpendicularX = distance ? -dz / distance : 0;
        const perpendicularZ = distance ? dx / distance : 0;
        dots.push(new THREE.Vector3(
          from.x + dx * t + perpendicularX * curve,
          -0.08,
          from.z + dz * t + perpendicularZ * curve
        ));
      }
    }
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(dots);
  const material = new THREE.PointsMaterial({ color: '#b89f6d', size: 0.065, sizeAttenuation: true, transparent: true, opacity: 0.42, depthWrite: false });
  const routes = new THREE.Points(geometry, material);
  routes.renderOrder = 2;
  scene.add(routes);
  return routes;
}

function mergeStaticMeshes(THREE, group, keepMeshes) {
  group.updateMatrixWorld(true);
  const batches = new Map();
  for (const child of [...group.children]) {
    if (!child.isMesh || keepMeshes.has(child) || Array.isArray(child.material)) continue;
    const material = child.material;
    let batch = batches.get(material);
    if (!batch) {
      batch = { positions: [], normals: [], uvs: [] };
      batches.set(material, batch);
    }
    child.updateMatrix();
    const transformed = child.geometry.clone();
    transformed.applyMatrix4(child.matrix);
    const expanded = transformed.index ? transformed.toNonIndexed() : transformed;
    batch.positions.push(...expanded.attributes.position.array);
    batch.normals.push(...expanded.attributes.normal.array);
    if (expanded.attributes.uv) {
      batch.uvs.push(...expanded.attributes.uv.array);
    } else {
      const vCount = expanded.attributes.position.count;
      for (let k = 0; k < vCount * 2; k += 1) batch.uvs.push(0);
    }
    if (expanded !== transformed) transformed.dispose();
    expanded.dispose();
    group.remove(child);
    child.geometry.dispose();
  }
  for (const [material, batch] of batches) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(batch.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uvs, 2));
    geometry.computeBoundingSphere();
    const mergedMesh = new THREE.Mesh(geometry, material);
    mergedMesh.castShadow = true;
    mergedMesh.receiveShadow = true;
    group.add(mergedMesh);
  }
}

function clipRegionToBisector(polygon, center, other) {
  const nx = other.x - center.x;
  const nz = other.z - center.z;
  const limit = (other.x * other.x + other.z * other.z - center.x * center.x - center.z * center.z) * 0.5;
  const signed = (point) => nx * point.x + nz * point.z - limit;
  const output = [];
  for (let i = 0; i < polygon.length; i += 1) {
    const current = polygon[i];
    const previous = polygon[(i + polygon.length - 1) % polygon.length];
    const currentValue = signed(current);
    const previousValue = signed(previous);
    const currentInside = currentValue <= 0;
    const previousInside = previousValue <= 0;
    if (currentInside !== previousInside) {
      const t = previousValue / (previousValue - currentValue);
      output.push({ x: previous.x + (current.x - previous.x) * t, z: previous.z + (current.z - previous.z) * t });
    }
    if (currentInside) output.push(current);
  }
  return output;
}

function getTerritoryFillOpacity(owner) {
  if (owner === PLAYER_FACTION) return 0.16;
  if (owner === 'neutral') return 0.01;
  return 0.11;
}

function createTerritoryRegions(THREE, scene, territories, positions, config) {
  const islandPolygon = [];
  for (let i = 0; i < 64; i += 1) {
    const angle = (i / 64) * Math.PI * 2;
    const ripple = 1 + 0.035 * Math.sin(angle * 3 + 0.3) + 0.025 * Math.cos(angle * 7 - 0.3) + 0.012 * Math.sin(angle * 11 + 0.6);
    islandPolygon.push({ x: Math.cos(angle) * 40.1 * ripple, z: Math.sin(angle) * 39.9 * ripple });
  }

  const regions = new Map();
  const borderPositions = [];
  const borderColors = [];
  const tempColor = new THREE.Color();

  for (const city of territories) {
    const center = positions.get(city.id);
    if (!center) continue;
    let polygon = islandPolygon.map((point) => ({ ...point }));
    for (const otherCity of territories) {
      if (otherCity.id === city.id) continue;
      const otherPos = positions.get(otherCity.id);
      if (!otherPos) continue;
      polygon = clipRegionToBisector(polygon, center, otherPos);
      if (polygon.length < 3) break;
    }
    if (polygon.length < 3) continue;

    const tint = ownerColor(city.owner, config);
    const shape = new THREE.Shape();
    shape.moveTo(polygon[0].x, -polygon[0].z);
    for (let i = 1; i < polygon.length; i += 1) shape.lineTo(polygon[i].x, -polygon[i].z);
    shape.closePath();

    const fill = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshBasicMaterial({
        color: tint,
        transparent: true,
        opacity: getTerritoryFillOpacity(city.owner),
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = city.owner === PLAYER_FACTION ? -0.105 : -0.11;
    fill.renderOrder = city.owner === PLAYER_FACTION ? 2 : 1;
    fill.visible = city.owner !== 'neutral';
    scene.add(fill);

    const colorStartIndex = borderColors.length;
    tempColor.set(tint);
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      borderPositions.push(a.x, -0.095, a.z, b.x, -0.095, b.z);
      borderColors.push(tempColor.r, tempColor.g, tempColor.b, tempColor.r, tempColor.g, tempColor.b);
    }
    const colorEndIndex = borderColors.length;

    regions.set(city.id, {
      fill,
      owner: city.owner,
      tint,
      colorStartIndex,
      colorEndIndex
    });
  }

  const borderGeo = new THREE.BufferGeometry();
  borderGeo.setAttribute('position', new THREE.Float32BufferAttribute(borderPositions, 3));
  const colorAttr = new THREE.Float32BufferAttribute(borderColors, 3);
  borderGeo.setAttribute('color', colorAttr);

  const borderMesh = new THREE.LineSegments(
    borderGeo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      depthWrite: false
    })
  );
  borderMesh.renderOrder = 3;
  scene.add(borderMesh);

  return { regions, borderMesh, colorAttr };
}

function updateTerritoryRegionOwner(regionBundle, cityId, owner, tint, THREE) {
  const region = regionBundle.regions.get(cityId);
  if (!region) return;
  if (region.owner === owner && region.tint === tint) return;
  region.owner = owner;
  region.tint = tint;
  region.fill.visible = owner !== 'neutral';
  region.fill.material.color.set(tint);
  region.fill.material.opacity = getTerritoryFillOpacity(owner);
  region.fill.position.y = owner === PLAYER_FACTION ? -0.105 : -0.11;
  region.fill.renderOrder = owner === PLAYER_FACTION ? 2 : 1;

  const c = new THREE.Color(tint);
  const arr = regionBundle.colorAttr.array;
  for (let i = region.colorStartIndex; i < region.colorEndIndex; i += 3) {
    arr[i] = c.r;
    arr[i + 1] = c.g;
    arr[i + 2] = c.b;
  }
  regionBundle.colorAttr.needsUpdate = true;
}

function disposeTerritoryRegions(scene, regionBundle) {
  for (const region of regionBundle.regions.values()) {
    scene.remove(region.fill);
    region.fill.geometry.dispose();
    region.fill.material.dispose();
  }
  scene.remove(regionBundle.borderMesh);
  regionBundle.borderMesh.geometry.dispose();
  regionBundle.borderMesh.material.dispose();
}

function createFortressSharedMaterials(THREE) {
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 64;
  glowCanvas.height = 64;
  const gCtx = glowCanvas.getContext('2d');
  const grad = gCtx.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255, 238, 170, 1)');
  grad.addColorStop(0.35, 'rgba(255, 136, 36, 0.72)');
  grad.addColorStop(0.75, 'rgba(255, 72, 16, 0.22)');
  grad.addColorStop(1, 'rgba(255, 50, 0, 0)');
  gCtx.fillStyle = grad;
  gCtx.fillRect(0, 0, 64, 64);
  const torchGlowTex = new THREE.CanvasTexture(glowCanvas);
  torchGlowTex.colorSpace = THREE.SRGBColorSpace;

  return {
    stone: new THREE.MeshStandardMaterial({ color: '#c4bca6', roughness: 0.85, metalness: 0.08 }),
    shadowStone: new THREE.MeshStandardMaterial({ color: '#6b6556', roughness: 0.94 }),
    earthMound: new THREE.MeshStandardMaterial({ color: '#5c6e42', roughness: 0.98 }),
    wood: new THREE.MeshStandardMaterial({ color: '#8f643c', roughness: 0.86 }),
    darkWood: new THREE.MeshStandardMaterial({ color: '#4d3625', roughness: 0.9 }),
    roofBasic: new THREE.MeshStandardMaterial({ color: '#7a4b36', roughness: 0.72, metalness: 0.1 }),
    roofRoyal: new THREE.MeshStandardMaterial({ color: '#d49d42', roughness: 0.45, metalness: 0.48 }),
    gold: new THREE.MeshStandardMaterial({ color: '#f7c95c', roughness: 0.28, metalness: 0.8 }),
    wheatGold: new THREE.MeshStandardMaterial({ color: '#dfb848', roughness: 0.84 }),
    torchMaterial: new THREE.MeshStandardMaterial({
      color: '#ffe885',
      emissive: '#ff6a14',
      emissiveIntensity: 2.6,
      roughness: 0.2
    }),
    torchGlowSpriteMat: new THREE.SpriteMaterial({
      map: torchGlowTex,
      color: '#ffb44c',
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  };
}

function createFortress(THREE, owner, config, level = 1, sharedFortMats, factionFlagMaterial) {
  const group = new THREE.Group();
  const { stone, shadowStone, earthMound, wood, darkWood, gold, wheatGold, torchMaterial, torchGlowSpriteMat } = sharedFortMats;
  const roof = level >= 4 ? sharedFortMats.roofRoyal : sharedFortMats.roofBasic;
  const flag = factionFlagMaterial;
  const body = new THREE.Group();
  const flagCloths = [];
  const torches = [];
  const torchHalos = [];
  group.add(body);

  const addMesh = (parent, geometry, material, x, y, z, rotationY = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotationY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const addTorch = (parent, x, y, z, scale = 1) => {
    const flame = addMesh(parent, new THREE.SphereGeometry(0.058 * scale, 6, 5), torchMaterial, x, y, z);
    flame.castShadow = false;
    const halo = new THREE.Sprite(torchGlowSpriteMat);
    halo.position.set(x, y + 0.03, z);
    halo.scale.setScalar(0.58 * scale);
    halo.renderOrder = 15;
    parent.add(halo);
    torches.push(flame);
    torchHalos.push(halo);
  };
  const addBanner = (parent, x, y, z, width = 0.30, height = 0.18) => {
    addMesh(parent, new THREE.CylinderGeometry(0.015, 0.022, height * 2.3, 6), shadowStone, x, y, z);
    const cloth = addMesh(parent, new THREE.PlaneGeometry(width, height), flag, x + width * 0.38, y + height * 0.68, z);
    cloth.userData.wavePhase = x * 3 + z * 2;
    flagCloths.push(cloth);
  };
  const addTower = (parent, x, z, height, capMaterial = roof, flagged = false) => {
    const tower = addMesh(parent, new THREE.CylinderGeometry(0.145, 0.185, height, 8), stone, x, 0.04 + height / 2, z);
    tower.rotation.y = Math.PI / 8;
    const capHeight = Math.max(0.26, height * 0.46);
    addMesh(parent, new THREE.ConeGeometry(0.22, capHeight, 8), capMaterial, x, 0.04 + height + capHeight / 2 - 0.02, z);
    if (flagged) addBanner(parent, x + 0.14, 0.04 + height + capHeight + 0.12, z, 0.28, 0.16);
  };

  const foundation = new THREE.Group();
  body.add(foundation);
  addMesh(foundation, new THREE.CylinderGeometry(0.62, 0.88, 0.06, 12), earthMound, 0, 0.015, 0);
  addMesh(foundation, new THREE.BoxGeometry(0.82, 0.09, 0.74), shadowStone, 0, 0.035, 0, 0.08);
  mergeStaticMeshes(THREE, foundation, new Set());

  const barracks = new THREE.Group();
  body.add(barracks);
  if (level >= 2) {
    barracks.position.set(-0.32, -0.05, 0.26);
    barracks.scale.setScalar(0.70);
  } else {
    barracks.position.set(0, -0.05, 0);
  }
  addMesh(barracks, new THREE.BoxGeometry(0.76, 0.11, 0.66), shadowStone, 0, 0.08, 0);
  addMesh(barracks, new THREE.BoxGeometry(0.56, 0.44, 0.50), wood, 0, 0.35, 0);
  addMesh(barracks, new THREE.ConeGeometry(0.51, 0.36, 4), darkWood, 0, 0.73, 0, Math.PI / 4);
  addMesh(barracks, new THREE.BoxGeometry(0.14, 0.22, 0.04), darkWood, 0, 0.22, 0.26);
  addBanner(barracks, 0.36, 0.74, -0.12, 0.28, 0.17);
  addTorch(barracks, 0.33, 0.34, 0.30, 1.05);
  addTorch(barracks, -0.33, 0.34, 0.30, 1.05);
  mergeStaticMeshes(THREE, barracks, new Set([...flagCloths, ...torches, ...torchHalos]));

  const villageOutskirts = new THREE.Group();
  body.add(villageOutskirts);
  addMesh(villageOutskirts, new THREE.BoxGeometry(0.25, 0.17, 0.21), wood, -0.66, 0.08, -0.28, 0.25);
  addMesh(villageOutskirts, new THREE.ConeGeometry(0.21, 0.15, 4), darkWood, -0.66, 0.23, -0.28, Math.PI / 4 + 0.25);
  addMesh(villageOutskirts, new THREE.BoxGeometry(0.34, 0.035, 0.24), wheatGold, -0.64, 0.018, 0.02, 0.15);
  if (level >= 2) {
    addMesh(villageOutskirts, new THREE.BoxGeometry(0.24, 0.16, 0.20), wood, 0.68, 0.08, 0.26, -0.3);
    addMesh(villageOutskirts, new THREE.ConeGeometry(0.20, 0.14, 4), darkWood, 0.68, 0.22, 0.26, Math.PI / 4 - 0.3);
    addMesh(villageOutskirts, new THREE.BoxGeometry(0.36, 0.035, 0.25), wheatGold, 0.66, 0.018, -0.04, -0.2);
  }
  mergeStaticMeshes(THREE, villageOutskirts, new Set());

  if (level >= 2) {
    const keep = new THREE.Group();
    body.add(keep);
    addMesh(keep, new THREE.BoxGeometry(0.66, 0.15, 0.70), shadowStone, 0.16, 0.09, -0.12);
    addMesh(keep, new THREE.BoxGeometry(0.50, 0.88, 0.50), stone, 0.16, 0.58, -0.12);
    addMesh(keep, new THREE.ConeGeometry(0.42, 0.38, 4), roof, 0.16, 1.19, -0.12, Math.PI / 4);
    addBanner(keep, 0.44, 1.12, -0.24, 0.29, 0.18);
    addTorch(keep, 0.44, 0.66, 0.15, 1.1);
    mergeStaticMeshes(THREE, keep, new Set([...flagCloths, ...torches, ...torchHalos]));
  }

  if (level >= 3) {
    const walls = new THREE.Group();
    body.add(walls);
    const wallPieces = [
      [new THREE.BoxGeometry(1.12, 0.30, 0.14), 0, 0.23, -0.60],
      [new THREE.BoxGeometry(0.84, 0.30, 0.14), -0.14, 0.23, 0.60],
      [new THREE.BoxGeometry(0.14, 0.30, 1.08), -0.60, 0.23, 0],
      [new THREE.BoxGeometry(0.14, 0.30, 1.08), 0.60, 0.23, 0]
    ];
    for (const [geometry, x, y, z] of wallPieces) addMesh(walls, geometry, stone, x, y, z);
    for (const x of [-0.60, 0.60]) {
      for (const z of [-0.60, 0.60]) {
        addTower(walls, x, z, 0.72, roof, x === 0.60 && z === -0.60);
        addTorch(walls, x * 1.08, 0.48, z * 1.08, 1.15);
      }
    }
    mergeStaticMeshes(THREE, walls, new Set([...flagCloths, ...torches, ...torchHalos]));
  }

  if (level >= 4) {
    const highKeep = new THREE.Group();
    body.add(highKeep);
    addMesh(highKeep, new THREE.BoxGeometry(0.56, 0.15, 0.58), shadowStone, 0, 0.18, -0.08);
    addMesh(highKeep, new THREE.BoxGeometry(0.42, 1.15, 0.42), stone, 0, 0.78, -0.08);
    addMesh(highKeep, new THREE.ConeGeometry(0.40, 0.42, 4), roof, 0, 1.55, -0.08, Math.PI / 4);
    addBanner(highKeep, 0.25, 1.60, -0.08, 0.31, 0.19);
    mergeStaticMeshes(THREE, highKeep, new Set(flagCloths));
  }

  if (level >= 5) {
    const royalAccents = new THREE.Group();
    body.add(royalAccents);
    for (const [x, z] of [[-0.60, -0.60], [0.60, 0.60]]) addTower(royalAccents, x, z, 0.98, roof, true);
    addMesh(royalAccents, new THREE.ConeGeometry(0.11, 0.30, 6), gold, 0, 1.88, -0.08);
    addMesh(royalAccents, new THREE.SphereGeometry(0.075, 6, 5), gold, 0, 2.05, -0.08);
    mergeStaticMeshes(THREE, royalAccents, new Set(flagCloths));
  }

  group.userData.body = body;
  group.userData.flagCloths = flagCloths;
  group.userData.torches = torches;
  group.userData.torchHalos = torchHalos;
  return group;
}

/* ============================================================================
- CẢNH QUAN 3D SỐNG ĐỘNG: RỪNG CÂY ĐA TẦNG, NÚI ĐÁ & MÂY TRÔI
- ========================================================================== */
function createLivingWorldProps(THREE, scene, territories) {
  const cityWorldPts = territories.map((c) => worldPosition(c));
  const isNearCity = (x, z, minDist = 1.7) => {
    for (let i = 0; i < cityWorldPts.length; i += 1) {
      if (Math.hypot(x - cityWorldPts[i].x, z - cityWorldPts[i].z) < minDist) return true;
    }
    return false;
  };

  let seed = 0x2F49A13;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const treeTransforms = [];
  const rockTransforms = [];
  const heatherTransforms = [];

  for (let i = 0; i < 820; i += 1) {
    const angle = rand() * Math.PI * 2;
    const radius = Math.sqrt(rand()) * 37.5;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearCity(x, z, 1.65)) continue;

    const kindRoll = rand();
    if (kindRoll < 0.62) {
      treeTransforms.push({
        x,
        z,
        scale: 0.48 + rand() * 0.56,
        rotY: rand() * Math.PI * 2,
        phase: rand() * Math.PI * 2
      });
    } else if (kindRoll < 0.85) {
      heatherTransforms.push({
        x,
        z,
        scale: 0.55 + rand() * 0.7,
        rotY: rand() * Math.PI * 2
      });
    } else {
      rockTransforms.push({
        x,
        z,
        scaleX: 0.5 + rand() * 0.85,
        scaleY: 0.35 + rand() * 0.65,
        scaleZ: 0.5 + rand() * 0.85,
        rotY: rand() * Math.PI * 2
      });
    }
  }

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b472e', roughness: 0.94 });
  const canopyBotMat = new THREE.MeshStandardMaterial({ color: '#275931', roughness: 0.85 });
  const canopyTopMat = new THREE.MeshStandardMaterial({ color: '#3f7d43', roughness: 0.82 });
  const heatherMat = new THREE.MeshStandardMaterial({ color: '#8f72ad', roughness: 0.9 });
  const rockMat = new THREE.MeshStandardMaterial({ color: '#827e70', roughness: 0.95 });

  const trunkGeo = new THREE.CylinderGeometry(0.05, 0.085, 0.45, 6);
  const canopyBotGeo = new THREE.ConeGeometry(0.38, 0.62, 7);
  const canopyTopGeo = new THREE.ConeGeometry(0.28, 0.52, 7);
  const heatherGeo = new THREE.DodecahedronGeometry(0.19, 0);
  const rockGeo = new THREE.DodecahedronGeometry(0.28, 1);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treeTransforms.length));
  const canopyBotInst = new THREE.InstancedMesh(canopyBotGeo, canopyBotMat, Math.max(1, treeTransforms.length));
  const canopyTopInst = new THREE.InstancedMesh(canopyTopGeo, canopyTopMat, Math.max(1, treeTransforms.length));
  const heatherInst = new THREE.InstancedMesh(heatherGeo, heatherMat, Math.max(1, heatherTransforms.length));
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, Math.max(1, rockTransforms.length));

  trunkInst.castShadow = true;
  canopyBotInst.castShadow = true;
  canopyTopInst.castShadow = true;
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  treeTransforms.forEach((t, idx) => {
    dummy.position.set(t.x, -0.12 + 0.22 * t.scale, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, -0.12 + 0.48 * t.scale, t.z);
    dummy.updateMatrix();
    canopyBotInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, -0.12 + 0.78 * t.scale, t.z);
    dummy.updateMatrix();
    canopyTopInst.setMatrixAt(idx, dummy.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyBotInst.instanceMatrix.needsUpdate = true;
  canopyTopInst.instanceMatrix.needsUpdate = true;

  heatherTransforms.forEach((h, idx) => {
    dummy.position.set(h.x, -0.11, h.z);
    dummy.rotation.set(0, h.rotY, 0);
    dummy.scale.set(h.scale * 1.45, h.scale * 0.46, h.scale * 1.45);
    dummy.updateMatrix();
    heatherInst.setMatrixAt(idx, dummy.matrix);
  });
  heatherInst.instanceMatrix.needsUpdate = true;

  rockTransforms.forEach((r, idx) => {
    dummy.position.set(r.x, -0.10, r.z);
    dummy.rotation.set(0.15, r.rotY, -0.1);
    dummy.scale.set(r.scaleX, r.scaleY, r.scaleZ);
    dummy.updateMatrix();
    rockInst.setMatrixAt(idx, dummy.matrix);
  });
  rockInst.instanceMatrix.needsUpdate = true;

  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.24, depthWrite: false });
  const cloudGeo = new THREE.DodecahedronGeometry(1.4, 1);
  const clouds = [];
  for (let i = 0; i < 16; i += 1) {
    const c = new THREE.Group();
    const p1 = new THREE.Mesh(cloudGeo, cloudMat);
    const p2 = new THREE.Mesh(cloudGeo, cloudMat);
    p2.position.set(1.2, -0.1, 0.3);
    p2.scale.setScalar(0.75);
    const p3 = new THREE.Mesh(cloudGeo, cloudMat);
    p3.position.set(-1.1, -0.15, -0.2);
    p3.scale.setScalar(0.7);
    c.add(p1, p2, p3);
    c.scale.set(1.8 + rand() * 1.4, 0.35, 1.2 + rand() * 0.9);
    const cx = (rand() - 0.5) * 76;
    const cz = (rand() - 0.5) * 76;
    c.position.set(cx, 7.5 + rand() * 3.5, cz);
    cloudGroup.add(c);
    clouds.push({ mesh: c, speed: 0.35 + rand() * 0.35 });
  }

  scene.add(trunkInst, canopyBotInst, canopyTopInst, heatherInst, rockInst, cloudGroup);

  return {
    cloudMat,
    updateWind(time, dt = 0.016) {
      for (let i = 0; i < treeTransforms.length; i += 1) {
        const t = treeTransforms[i];
        const sway = Math.sin(time * 1.9 + t.phase) * 0.055;
        dummy.position.set(t.x + sway * 0.28, -0.12 + 0.48 * t.scale, t.z);
        dummy.rotation.set(sway * 0.4, t.rotY, sway * 0.8);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        canopyBotInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x + sway * 0.52, -0.12 + 0.78 * t.scale, t.z);
        dummy.rotation.set(sway * 0.55, t.rotY, sway * 1.15);
        dummy.updateMatrix();
        canopyTopInst.setMatrixAt(i, dummy.matrix);
      }
      canopyBotInst.instanceMatrix.needsUpdate = true;
      canopyTopInst.instanceMatrix.needsUpdate = true;

      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt;
        if (cl.mesh.position.x > 42) cl.mesh.position.x = -42;
      }
    },
    dispose() {
      scene.remove(trunkInst, canopyBotInst, canopyTopInst, heatherInst, rockInst, cloudGroup);
      trunkGeo.dispose();
      canopyBotGeo.dispose();
      canopyTopGeo.dispose();
      heatherGeo.dispose();
      rockGeo.dispose();
      cloudGeo.dispose();
      trunkMat.dispose();
      canopyBotMat.dispose();
      canopyTopMat.dispose();
      heatherMat.dispose();
      rockMat.dispose();
      cloudMat.dispose();
    }
  };
}

function disposeObjectTree(root, sharedMaterialsSet = null) {
  const geometries = new Set();
  const materials = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    const assigned = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
    for (const material of assigned) {
      if (!sharedMaterialsSet || !sharedMaterialsSet.has(material)) materials.add(material);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

function createTree(THREE, materials) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 0.58, 6), materials.trunk);
  trunk.position.y = 0.31;
  trunk.castShadow = true;
  tree.add(trunk);
  const lower = new THREE.Mesh(new THREE.ConeGeometry(0.43, 0.75, 6), materials.leaves);
  lower.position.y = 0.77;
  lower.castShadow = true;
  tree.add(lower);
  const upper = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.64, 6), materials.leavesLight);
  upper.position.y = 1.18;
  upper.castShadow = true;
  tree.add(upper);
  return tree;
}

function createDeer(THREE, materials) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.27, 7, 6), materials.animal);
  body.scale.set(1.35, 0.72, 0.74);
  body.position.y = 0.48;
  body.castShadow = true;
  group.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 0.38, 6), materials.animal);
  neck.position.set(0.25, 0.66, 0);
  neck.rotation.z = -0.38;
  group.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), materials.animalLight);
  head.position.set(0.39, 0.82, 0);
  group.add(head);
  return group;
}

function createFarmField(THREE, materials) {
  const field = new THREE.Group();
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.7, 12), new THREE.MeshStandardMaterial({ color: '#765b3d', roughness: 1 }));
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.012;
  soil.scale.set(0.95, 0.62, 1);
  field.add(soil);
  const stem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.022, 0.04, 0.42, 4), materials.wood, 8);
  const leaf = new THREE.InstancedMesh(new THREE.ConeGeometry(0.11, 0.22, 4), materials.leavesLight, 8);
  const dummy = new THREE.Object3D();
  let index = 0;
  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      const x = (column - 1.5) * 0.25;
      const z = (row - 0.5) * 0.27;
      dummy.position.set(x, 0.23, z);
      dummy.rotation.set(0, 0, ((row + column) % 2 ? 1 : -1) * 0.08);
      dummy.updateMatrix();
      stem.setMatrixAt(index, dummy.matrix);
      dummy.position.y = 0.39;
      dummy.updateMatrix();
      leaf.setMatrixAt(index, dummy.matrix);
      index += 1;
    }
  }
  stem.instanceMatrix.needsUpdate = true;
  leaf.instanceMatrix.needsUpdate = true;
  field.add(stem, leaf);
  return field;
}

function createUnitGeometryCache(THREE) {
  return {
    boot: new THREE.BoxGeometry(0.068, 0.14, 0.105),
    greave: new THREE.CylinderGeometry(0.036, 0.032, 0.15, 5),
    hip: new THREE.CylinderGeometry(0.095, 0.105, 0.11, 6),
    torso: new THREE.CylinderGeometry(0.118, 0.092, 0.24, 6),
    cuirass: new THREE.CylinderGeometry(0.126, 0.098, 0.21, 6),
    arm: new THREE.CylinderGeometry(0.032, 0.028, 0.21, 5),
    head: new THREE.SphereGeometry(0.076, 6, 5),
    helmetDome: new THREE.SphereGeometry(0.086, 6, 5, 0, Math.PI * 2, 0, Math.PI * 0.58),
    crest: new THREE.BoxGeometry(0.024, 0.085, 0.13),
    cape: new THREE.PlaneGeometry(0.24, 0.34, 1, 1),
    shieldDisk: new THREE.CylinderGeometry(0.155, 0.155, 0.022, 8),
    spearShaft: new THREE.CylinderGeometry(0.012, 0.015, 0.72, 4),
    spearTip: new THREE.ConeGeometry(0.032, 0.14, 4),
    axeShaft: new THREE.CylinderGeometry(0.015, 0.02, 0.48, 4),
    axeHead: new THREE.BoxGeometry(0.16, 0.09, 0.026),
    hoeShaft: new THREE.CylinderGeometry(0.015, 0.02, 0.5, 4),
    hoeBlade: new THREE.BoxGeometry(0.17, 0.045, 0.032),
    horseBarrel: new THREE.CylinderGeometry(0.21, 0.22, 0.56, 6),
    horseChest: new THREE.SphereGeometry(0.225, 6, 5),
    horseRump: new THREE.SphereGeometry(0.22, 6, 5),
    horseNeck: new THREE.CylinderGeometry(0.105, 0.175, 0.42, 6),
    horseHead: new THREE.BoxGeometry(0.14, 0.15, 0.24),
    horseTail: new THREE.ConeGeometry(0.048, 0.38, 4),
    horseLeg: new THREE.CylinderGeometry(0.045, 0.03, 0.38, 5)
  };
}

function createSoldier(THREE, materials, toolType = 'spear', barracksLevel = 1, unitGeo = null, sharedSkinMats = null) {
  const g = unitGeo || createUnitGeometryCache(THREE);
  const skin = getBarracksSkinInfo(barracksLevel);
  const soldier = new THREE.Group();

  const skinSet = sharedSkinMats?.[skin.tier];
  const armorMat = skinSet?.armorMat || null;
  const weaponMat = skinSet?.weaponMat || materials.metal;
  const shieldMat = skinSet?.shieldMat || materials.wood;
  const capeMat = skinSet?.capeMat || null;
  const crestMat = skinSet?.crestMat || null;

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.052, 0.18, 0);
  const lGreave = new THREE.Mesh(g.greave, armorMat || materials.boots);
  lGreave.position.y = -0.04;
  const lBoot = new THREE.Mesh(g.boot, materials.boots);
  lBoot.position.set(0, -0.12, 0.018);
  leftLeg.add(lGreave, lBoot);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.052, 0.18, 0);
  const rGreave = new THREE.Mesh(g.greave, armorMat || materials.boots);
  rGreave.position.y = -0.04;
  const rBoot = new THREE.Mesh(g.boot, materials.boots);
  rBoot.position.set(0, -0.12, 0.018);
  rightLeg.add(rGreave, rBoot);
  soldier.add(leftLeg, rightLeg);

  const upperBody = new THREE.Group();
  upperBody.position.y = 0.21;
  soldier.add(upperBody);

  const hip = new THREE.Mesh(g.hip, materials.soldierBody);
  hip.position.y = 0.03;
  upperBody.add(hip);

  const torso = new THREE.Mesh(g.torso, materials.soldierBody);
  torso.position.y = 0.19;
  torso.scale.set(1.06, 1, 0.82);
  upperBody.add(torso);

  if (armorMat) {
    const cuirass = new THREE.Mesh(g.cuirass, armorMat);
    cuirass.position.y = 0.195;
    cuirass.scale.set(1.08, 1, 0.85);
    upperBody.add(cuirass);
  }

  let cape = null;
  if (capeMat) {
    cape = new THREE.Mesh(g.cape, capeMat);
    cape.position.set(0, 0.14, -0.105);
    cape.rotation.x = 0.22;
    upperBody.add(cape);
  }

  const headGroup = new THREE.Group();
  headGroup.position.y = 0.39;
  upperBody.add(headGroup);

  const head = new THREE.Mesh(g.head, materials.skin);
  headGroup.add(head);

  const helmet = new THREE.Mesh(g.helmetDome, armorMat || materials.helmet);
  helmet.position.y = 0.015;
  headGroup.add(helmet);

  if (crestMat) {
    const crest = new THREE.Mesh(g.crest, crestMat);
    crest.position.set(0, 0.105, -0.01);
    headGroup.add(crest);
  }

  const rightArmGroup = new THREE.Group();
  rightArmGroup.position.set(0.145, 0.285, 0);
  upperBody.add(rightArmGroup);

  const rArm = new THREE.Mesh(g.arm, materials.soldierBody);
  rArm.position.set(0.015, -0.09, 0.03);
  rArm.rotation.x = -0.45;
  rightArmGroup.add(rArm);

  const tool = new THREE.Group();
  tool.position.set(0.02, -0.17, 0.09);
  if (toolType === 'axe') {
    const handle = new THREE.Mesh(g.axeShaft, materials.wood);
    handle.position.y = 0.08;
    handle.rotation.x = 0.35;
    tool.add(handle);
    const blade = new THREE.Mesh(g.axeHead, weaponMat);
    blade.position.set(0, 0.24, 0.12);
    blade.rotation.x = 0.35;
    tool.add(blade);
  } else if (toolType === 'hoe') {
    const handle = new THREE.Mesh(g.hoeShaft, materials.wood);
    handle.position.y = 0.08;
    handle.rotation.x = 0.35;
    tool.add(handle);
    const blade = new THREE.Mesh(g.hoeBlade, weaponMat);
    blade.position.set(0, 0.27, 0.15);
    blade.rotation.x = 0.95;
    tool.add(blade);
  } else {
    const spear = new THREE.Mesh(g.spearShaft, materials.wood);
    spear.position.y = 0.14;
    spear.rotation.x = 0.22;
    tool.add(spear);
    const point = new THREE.Mesh(g.spearTip, weaponMat);
    point.position.set(0, 0.53, 0.088);
    point.rotation.x = 0.22;
    tool.add(point);
  }
  rightArmGroup.add(tool);

  const leftArmGroup = new THREE.Group();
  leftArmGroup.position.set(-0.145, 0.285, 0);
  upperBody.add(leftArmGroup);

  const lArm = new THREE.Mesh(g.arm, materials.soldierBody);
  lArm.position.set(-0.015, -0.085, 0.04);
  lArm.rotation.x = -0.65;
  leftArmGroup.add(lArm);

  if (toolType === 'spear') {
    const disk = new THREE.Mesh(g.shieldDisk, shieldMat);
    disk.position.set(-0.04, -0.12, 0.11);
    disk.rotation.set(Math.PI / 2 - 0.15, -0.32, 0);
    const shieldScale = skin.tier >= 3 ? 1.15 : skin.tier === 2 ? 1.02 : 0.85;
    disk.scale.set(shieldScale, 1, shieldScale);
    leftArmGroup.add(disk);
  }

  soldier.userData.tool = rightArmGroup;
  soldier.userData.leftLeg = leftLeg;
  soldier.userData.rightLeg = rightLeg;
  soldier.userData.cape = cape;
  return soldier;
}

function createHorse(THREE, materials, armored = false, barracksLevel = 3, unitGeo = null, sharedSkinMats = null) {
  const g = unitGeo || createUnitGeometryCache(THREE);
  const horse = new THREE.Group();
  const coatMat = armored ? materials.horseArmor : materials.horse;

  const barrel = new THREE.Mesh(g.horseBarrel, coatMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.48, 0);
  horse.add(barrel);

  const chest = new THREE.Mesh(g.horseChest, coatMat);
  chest.position.set(0, 0.5, 0.25);
  horse.add(chest);

  const rump = new THREE.Mesh(g.horseRump, coatMat);
  rump.position.set(0, 0.51, -0.24);
  horse.add(rump);

  const neck = new THREE.Mesh(g.horseNeck, coatMat);
  neck.position.set(0, 0.74, 0.4);
  neck.rotation.x = 0.46;
  horse.add(neck);

  const head = new THREE.Mesh(g.horseHead, coatMat);
  head.position.set(0, 0.9, 0.54);
  head.rotation.x = 0.42;
  horse.add(head);

  const tail = new THREE.Mesh(g.horseTail, materials.horseDark);
  tail.position.set(0, 0.42, -0.46);
  tail.rotation.x = -0.38;
  horse.add(tail);

  const legs = [];
  const legConfigs = [
    [-0.11, 0.38, 0.28, 0],
    [0.11, 0.38, 0.28, Math.PI],
    [-0.11, 0.38, -0.26, Math.PI * 0.85],
    [0.11, 0.38, -0.26, Math.PI * 1.85]
  ];
  for (const [lx, ly, lz, phase] of legConfigs) {
    const legPivot = new THREE.Group();
    legPivot.position.set(lx, ly, lz);
    const legMesh = new THREE.Mesh(g.horseLeg, coatMat);
    legMesh.position.y = -0.18;
    legPivot.add(legMesh);
    legPivot.userData.phase = phase;
    horse.add(legPivot);
    legs.push(legPivot);
  }

  const rider = createSoldier(THREE, materials, 'spear', barracksLevel, g, sharedSkinMats);
  rider.scale.setScalar(0.76);
  rider.position.set(0, 0.64, 0.02);
  horse.add(rider);

  horse.userData.legs = legs;
  horse.userData.rider = rider;
  return horse;
}

function addStyle(root) {
  const style = document.createElement('style');
  style.textContent = HUD_CSS;
  root.appendChild(style);
  return style;
}

function createHud(root, mode) {
  const hud = document.createElement('div');
  hud.className = `vc-hud${mode === 'edit' ? ' vc-edit' : ''}`;
  hud.innerHTML = `
    <div class="vc-top">
      <div class="vc-headrow">
        <h1 class="vc-title">VẠN THÀNH CHIẾN KỲ</h1>
        <div class="vc-head-controls">
          <button type="button" class="vc-mini-ctrl" data-act="day-night" title="Đổi ánh sáng Ngày / Đêm">🌗 Tự động</button>
          <button type="button" class="vc-mini-ctrl" data-act="home" title="Về thành chính">🏠 <span class="vc-home-label">Về thành</span></button>
          <button type="button" class="vc-mini-ctrl" data-act="save" title="Lưu trận">💾 Lưu</button>
          <button type="button" class="vc-mini-ctrl" data-act="load" title="Tải trận">📂 Tải</button>
          ${mode === 'edit' ? '<button type="button" class="vc-mini-ctrl" data-act="save-layout">✅ Lưu map</button>' : ''}
        </div>
      </div>

      <div class="vc-card" style="border-radius:14px;padding:3px">
        <div class="vc-stats">
          <div class="vc-stat"><b data-stat="cities">1/81</b><span>Lãnh thổ</span></div>
          <div class="vc-stat"><b data-stat="troops">250</b><span>Tổng quân</span></div>
          <div class="vc-stat" data-stat-box="supply"><b data-stat="supply">0/60</b><span>Tìm vật tư</span></div>
          <button type="button" class="vc-stat vc-score-button" data-act="scoreboard"><b data-stat="vp">20 VP</b><span>Bảng xếp hạng ▾</span></button>
        </div>
        <div class="vc-resources">
          <div class="vc-resource"><em>🪙</em><span data-res="gold">100</span></div>
          <div class="vc-resource"><em>🪵</em><span data-res="wood">100</span></div>
          <div class="vc-resource"><em>🌾</em><span data-res="food">500</span></div>
        </div>
      </div>

      <div class="vc-map-legend">
        <span class="vc-upkeep-pill" data-upkeep>Bảo trì: 0 vàng/g · 0 lương/g</span>
        <div class="vc-legend-dots">
          <span><b class="ally">▲</b>Ta</span>
          <span><b class="ready">⚔</b>Đánh</span>
          <span><b class="blocked">🔒</b>Khóa</span>
          <span><b class="capital">🛡</b>Thủ đô</span>
        </div>
      </div>

      <div class="vc-battle-toast" data-toast>
        <div class="vc-bt-icon" data-toast-icon>⚔️</div>
        <div class="vc-bt-body">
          <div class="vc-bt-title" data-toast-title>Chiến báo</div>
          <div class="vc-bt-desc" data-toast-desc></div>
        </div>
      </div>
    </div>

    <div class="vc-bottom vc-card">
      <button type="button" class="vc-capital-action" data-act="abandon-capital">⚠️ Bỏ bảo hộ thành chính (Cho phép địch tấn công thủ đô)</button>
      <div class="vc-bottom-row">
        <div class="vc-bottom-info">
          <div class="vc-cityname" data-sel-name>Vạn An · Cấp 1</div>
          <div class="vc-citystats" data-sel-stats>Quân: 250 · Thủ: 70</div>
          <div class="vc-status" data-status>Kéo bản đồ để di chuyển · Lăn chuột/chụm ngón để thu phóng · Chạm thành để điều binh.</div>
        </div>
        <div class="vc-bottom-btns">
          <button type="button" class="vc-enter-main-btn gather" data-act="gather-main" title="Gom quân từ các thành đồng minh về thành đang chọn">📣 GOM QUÂN</button>
          <button type="button" class="vc-enter-main-btn" data-act="enter-main">🏰 VÀO THÀNH</button>
        </div>
      </div>
      <div class="vc-editnote">Chế độ chỉnh sửa bản đồ: Kéo thả các thành trì để bố trí lại vị trí, sau đó bấm "Lưu map".</div>
    </div>

    <div class="vc-city-modal" data-city-modal>
      <div class="vc-ml-card">
        <div class="vc-ml-head">
          <div>
            <span class="vc-ml-badge" data-ml-badge>Thành của bạn</span>
            <h2 class="vc-ml-title" data-ml-title>Vạn An · Cấp 1</h2>
          </div>
          <button type="button" class="vc-ml-close" data-act="close-modal">×</button>
        </div>
        <div class="vc-ml-stats">
          <div class="vc-ml-stat-box" data-ml-box="troops"><span>Quân đồn trú</span><b data-ml-troops>250</b><small data-ml-troops-sub>+5/giây</small></div>
          <div class="vc-ml-stat-box" data-ml-box="def"><span>Phòng thủ</span><b data-ml-def>70</b><small data-ml-def-sub>+0% tường thành</small></div>
          <div class="vc-ml-stat-box" data-ml-box="vp"><span>Yêu cầu đánh</span><b data-ml-vp>20 VP</b><small data-ml-vp-sub>Đủ điều kiện</small></div>
        </div>
        <div class="vc-ml-intel-banner" data-ml-intel>
          <span data-ml-intel-text>Sương mù chiến tranh đang che phủ quân số thành này.</span>
        </div>
        <div class="vc-ml-guard-box" data-ml-guard-box style="display:none">
          <div>
            <b data-ml-guard-title>Đồn tuần canh ngoài thành: 0 lính</b>
            <small>Tăng phòng thủ tiền tiêu quanh thành trì</small>
          </div>
          <div class="vc-ml-guard-btns">
            <button type="button" data-act="guard-add">+10</button>
            <button type="button" data-act="guard-sub">-10</button>
          </div>
        </div>
        <div class="vc-ml-actions" data-ml-actions></div>
      </div>
    </div>

    <div class="vc-city-interior" data-interior>
      <div class="vc-interior-head">
        <button type="button" class="vc-city-back" data-act="exit-interior">← Bản đồ</button>
        <div class="vc-interior-title">
          <b data-in-title>Nội thành Vạn An</b>
          <span data-in-sub>Cấp 1 · Quân đồn trú: 250</span>
        </div>
        <div class="vc-interior-resources">
          <span>🪙 <b data-in-gold>100</b></span>
          <span>🪵 <b data-in-wood>100</b></span>
          <span>🌾 <b data-in-food>500</b></span>
        </div>
      </div>

      <div class="vc-estate-scene">
        <div class="vc-estate-banner">
          <span data-in-banner-left>Lãnh địa & Hậu cần</span>
          <span data-in-banner-right>Cấp thành 1</span>
        </div>
        <div class="vc-estate-grid" data-in-zones></div>
      </div>

      <div class="vc-city-buildings" data-in-buildings></div>

      <div class="vc-supply-panel">
        <div class="vc-supply-head">
          <b>Điều phái đội tìm vật tư (Tối đa 60 lính toàn quốc)</b>
          <span data-in-supply-quota>Đang đi: 0/60 lính</span>
        </div>
        <div class="vc-supply-qty-box">
          <div class="vc-supply-qty-top">
            <span class="vc-supply-qty-label">Số lính xuất phát đợt này:</span>
            <div class="vc-supply-qty-controls">
              <button type="button" class="vc-qty-btn" data-act="supply-dec">-</button>
              <span class="vc-qty-val" data-in-supply-val>5</span>
              <button type="button" class="vc-qty-btn" data-act="supply-inc">+</button>
              <button type="button" class="vc-qty-btn max" data-act="supply-max">Tối đa</button>
            </div>
          </div>
          <input type="range" class="vc-supply-slider" data-in-supply-slider min="1" max="60" value="5" />
        </div>
        <div class="vc-actions">
          <button type="button" class="vc-action wood" data-act="gather-wood"><b>🪓 Đốn gỗ rừng</b><span>Thu hoạch gỗ xây thành</span></button>
          <button type="button" class="vc-action food" data-act="gather-food"><b>🏹 Săn thú rừng</b><span>Thu thịt nuôi đại quân</span></button>
          <button type="button" class="vc-action farm" data-act="gather-farm"><b>🌾 Canh tác ruộng</b><span data-in-farm-rate>Thu lương thực ổn định</span></button>
        </div>
      </div>

      <div class="vc-guard-panel">
        <div class="vc-guard-title">
          <b data-in-guard-title>Đội tuần canh thành ngoại: 0 lính</b>
          <small>Lính tuần canh tự động nghênh chiến khi địch áp sát tường thành.</small>
        </div>
        <div class="vc-guard-actions">
          <button type="button" class="vc-guard-btn" data-act="in-guard-add">+10 Tuần canh</button>
          <button type="button" class="vc-guard-btn" data-act="in-guard-sub">-10 Thu về</button>
        </div>
      </div>

      <div class="vc-interior-status" data-in-status></div>
    </div>

    <div class="vc-deployment" data-deploy>
      <div class="vc-deploy-card">
        <div class="vc-deploy-head">
          <div>
            <div class="vc-deploy-kicker">XUẤT CHINH CÔNG THÀNH</div>
            <h3 class="vc-deploy-title" data-dp-title>Từ Vạn An → Cổ Trấn</h3>
          </div>
          <button type="button" class="vc-deploy-close" data-act="close-deploy">×</button>
        </div>
        <div class="vc-deploy-meta" data-dp-meta>Binh chủng: Bộ binh · Phòng thủ địch: 70</div>
        <div class="vc-deploy-count-row">
          <button type="button" class="vc-deploy-adjust" data-act="dp-dec">-</button>
          <div>
            <span class="vc-deploy-count" data-dp-count>50</span>
            <span class="vc-deploy-count-label">QUÂN XUẤT TRẬN</span>
          </div>
          <button type="button" class="vc-deploy-adjust" data-act="dp-inc">+</button>
        </div>
        <input type="range" class="vc-deploy-slider" data-dp-slider min="1" max="100" value="50" />
        <div class="vc-deploy-limits">
          <span>Tối thiểu: 1</span>
          <span data-dp-max-label>Tối đa: 100</span>
        </div>
        <div class="vc-deploy-strength" data-dp-strength-row>
          <span data-dp-strength-text>Sức công: 50 / Thủ: 70</span>
          <button type="button" class="vc-deploy-recommended" data-act="dp-rec">Mức đủ chiếm</button>
        </div>
        <div class="vc-deploy-actions">
          <button type="button" class="vc-deploy-action" data-act="close-deploy">Hủy lệnh</button>
          <button type="button" class="vc-deploy-action confirm" data-act="dp-confirm">⚔️ XUẤT QUÂN</button>
        </div>
      </div>
    </div>

    <div class="vc-scoreboard" data-scoreboard>
      <div class="vc-scorecard">
        <div class="vc-scorehead">
          <span>🏆 BẢNG XẾP HẠNG THẾ LỰC</span>
          <button type="button" class="vc-scoreclose" data-act="close-score">Đóng</button>
        </div>
        <div data-score-list></div>
      </div>
    </div>

    <div class="vc-capital-confirm" data-cap-confirm>
      <div class="vc-capital-card">
        <div class="vc-capital-icon">🛡️⚠️</div>
        <div class="vc-capital-title">Gỡ bỏ bảo hộ thành chính?</div>
        <p class="vc-capital-copy">Sau khi gỡ bảo hộ, các lãnh chúa địch có thể tấn công và chiếm đóng Vạn An. Bạn chắc chắn muốn mở khóa chứ?</p>
        <div class="vc-capital-buttons">
          <button type="button" data-act="cap-cancel">Giữ bảo hộ</button>
          <button type="button" class="danger" data-act="cap-confirm">Xác nhận gỡ</button>
        </div>
      </div>
    </div>

    <div class="vc-victory" data-victory>
      <div class="vc-victorycard">
        <b data-vic-title>🎉 ĐẠI THẮNG THỐNG NHẤT!</b>
        <span data-vic-sub>Cả sáu lãnh chúa đã quy hàng dưới lá cờ của bạn.</span>
      </div>
    </div>
  `;
  root.appendChild(hud);
  return hud;
}

export function createMapRenderer(arg1, arg2, arg3, arg4) {
  const args = [arg1, arg2, arg3, arg4];
  const isDom = (v) => v && typeof v === 'object' && (v.nodeType === 1 || typeof v.appendChild === 'function');
  const isThree = (v) => v && typeof v === 'object' && (typeof v.WebGLRenderer === 'function' || typeof v.Scene === 'function' || typeof v.Color === 'function');
  const isState = (v) => v && typeof v === 'object' && (Array.isArray(v.territories) || Array.isArray(v.cities));

  const opts = args.find((v) => v && typeof v === 'object' && !isDom(v) && !isThree(v) && !isState(v)) || {};
  const root = args.find(isDom)
    || opts.root || opts.container || opts.mount || opts.parent || opts.el || opts.element || opts.host
    || document.getElementById('app') || document.body;
  const THREE = args.find(isThree) || opts.THREE || opts.three || window.THREE;
  let state = args.find(isState) || opts.state || opts.gameState || opts.world;
  const config = opts.config || (arg4 && !isDom(arg4) && !isThree(arg4) && !isState(arg4) ? arg4 : {}) || {};
  const mode = opts.mode || 'play';
  const onSaveLayout = typeof opts.onSaveLayout === 'function' ? opts.onSaveLayout : null;
  const onAction = typeof opts.onAction === 'function' ? opts.onAction : null;

  if (!root || !THREE || !state) {
    throw new Error('createMapRenderer requires { root, THREE, state }.');
  }

  function normalizeStateArrays(targetState) {
    if (!Array.isArray(targetState.territories) && Array.isArray(targetState.cities)) {
      targetState.territories = targetState.cities;
    }
    if (!Array.isArray(targetState.territories)) targetState.territories = [];
    if (!Array.isArray(targetState.resourceSites)) targetState.resourceSites = [];
    if (!Array.isArray(targetState.marches)) targetState.marches = [];
    if (!Array.isArray(targetState.workerTeams)) targetState.workerTeams = [];
  }
  normalizeStateArrays(state);

  const styleEl = addStyle(root);
  const hud = createHud(root, mode);
  const soundEngine = createBattleSoundEngine();

  const initialW = Math.max(1, root.clientWidth || GAME_WIDTH);
  const initialH = Math.max(1, root.clientHeight || GAME_HEIGHT);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(initialW, initialH);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab';
  root.insertBefore(renderer.domElement, hud);

  const scene = new THREE.Scene();
  const daySkyColor = new THREE.Color('#133447');
  const nightSkyColor = new THREE.Color('#070e1c');
  const dayFogColor = new THREE.Color('#194257');
  const nightFogColor = new THREE.Color('#091326');
  scene.background = daySkyColor.clone();
  scene.fog = new THREE.FogExp2('#194257', 0.0046);

  const camera = new THREE.PerspectiveCamera(42, initialW / initialH, 0.5, 240);

  // Hệ thống ánh sáng điện ảnh + Đuốc ban đêm
  const hemiLight = new THREE.HemisphereLight('#fff8e6', '#284a36', 0.95);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff0cf', 2.05);
  sunLight.position.set(28, 46, 26);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 130;
  const d = 44;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight('#8cd0ff', 0.55);
  rimLight.position.set(-28, 22, -30);
  scene.add(rimLight);

  // Đèn điểm đuốc động chiếu sáng vùng trung tâm camera & chiến trường ban đêm
  const torchPointLights = Array.from({ length: 4 }, () => {
    const pl = new THREE.PointLight('#ff8428', 0, 8.5, 1.8);
    pl.position.set(0, -50, 0);
    scene.add(pl);
    return pl;
  });

  /* ============================================================================
- ĐỊA HÌNH ĐẢO LỤC ĐỊA & MẶT BIỂN GỢN SÓNG
- ========================================================================== */
  const seaMat = new THREE.MeshStandardMaterial({ color: '#14384c', roughness: 0.35, metalness: 0.25 });
  const shallowMat = new THREE.MeshStandardMaterial({ color: '#246078', roughness: 0.4, metalness: 0.15 });
  const sandMat = new THREE.MeshStandardMaterial({ color: '#cbb682', roughness: 0.92 });
  const terrainTex = createDetailedTerrainTexture(THREE, state.territories);
  const landMat = new THREE.MeshStandardMaterial({ map: terrainTex, roughness: 0.88, metalness: 0.04 });

  createIslandLayer(THREE, scene, { radiusX: 48.0, radiusZ: 47.6, y: -0.22, phase: 0.1, material: seaMat });
  const shallowLayer = createIslandLayer(THREE, scene, { radiusX: 43.4, radiusZ: 43.0, y: -0.18, phase: 0.2, material: shallowMat });
  createIslandLayer(THREE, scene, { radiusX: 41.4, radiusZ: 41.1, y: -0.15, phase: 0.26, material: sandMat, receiveShadow: true });
  createIslandLayer(THREE, scene, { radiusX: 40.1, radiusZ: 39.9, y: -0.12, phase: 0.3, material: landMat, receiveShadow: true });

  const lakeWaterMat = new THREE.MeshStandardMaterial({ color: '#266d8a', roughness: 0.25, metalness: 0.3 });
  createLake(THREE, scene, -13.5, -9.2, 2.3, 1.6, sandMat, lakeWaterMat);
  createLake(THREE, scene, 15.8, 11.4, 2.6, 1.8, sandMat, lakeWaterMat);
  createLake(THREE, scene, -9.4, 17.2, 1.9, 1.4, sandMat, lakeWaterMat);

  const cityPositions = new Map();
  for (const city of state.territories) {
    cityPositions.set(city.id, worldPosition(city));
  }

  let routeDots = createRouteDots(THREE, scene, state.territories, cityPositions);
  let regionBundle = createTerritoryRegions(THREE, scene, state.territories, cityPositions, config);
  const livingProps = createLivingWorldProps(THREE, scene, state.territories);
  const particleSystem = createBattleParticleSystem(THREE, scene);

  const sharedFortMats = createFortressSharedMaterials(THREE);
  const groundBlendMat = createFortressGroundBlend(THREE);
  const groundBlendGeo = new THREE.CircleGeometry(1.24, 24);
  const unitGeo = createUnitGeometryCache(THREE);

  const unitMats = {
    trunk: new THREE.MeshStandardMaterial({ color: '#6b472e', roughness: 0.94 }),
    leaves: new THREE.MeshStandardMaterial({ color: '#2f6637', roughness: 0.86 }),
    leavesLight: new THREE.MeshStandardMaterial({ color: '#4c8c42', roughness: 0.84 }),
    animal: new THREE.MeshStandardMaterial({ color: '#9c7148', roughness: 0.88 }),
    animalLight: new THREE.MeshStandardMaterial({ color: '#c4986c', roughness: 0.86 }),
    wood: new THREE.MeshStandardMaterial({ color: '#8c6239', roughness: 0.88 }),
    metal: new THREE.MeshStandardMaterial({ color: '#cfd8dc', roughness: 0.35, metalness: 0.75 }),
    boots: new THREE.MeshStandardMaterial({ color: '#3b2b20', roughness: 0.92 }),
    skin: new THREE.MeshStandardMaterial({ color: '#e6b894', roughness: 0.78 }),
    helmet: new THREE.MeshStandardMaterial({ color: '#78848c', roughness: 0.45, metalness: 0.6 }),
    soldierBody: new THREE.MeshStandardMaterial({ color: '#295b8a', roughness: 0.8 }),
    horse: new THREE.MeshStandardMaterial({ color: '#7a4b2c', roughness: 0.82 }),
    horseArmor: new THREE.MeshStandardMaterial({ color: '#5b6c80', roughness: 0.42, metalness: 0.65 }),
    horseDark: new THREE.MeshStandardMaterial({ color: '#2b1b12', roughness: 0.9 })
  };

  const sharedSkinMats = {
    2: {
      armorMat: new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.35, metalness: 0.72 }),
      weaponMat: new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.28, metalness: 0.82 }),
      shieldMat: new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5, metalness: 0.5 })
    },
    3: {
      armorMat: new THREE.MeshStandardMaterial({ color: '#63b3ed', roughness: 0.3, metalness: 0.78 }),
      weaponMat: new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.25, metalness: 0.85 }),
      shieldMat: new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.45, metalness: 0.55 }),
      capeMat: new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.85, side: THREE.DoubleSide }),
      crestMat: new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.6 })
    },
    4: {
      armorMat: new THREE.MeshStandardMaterial({ color: '#e6b84c', roughness: 0.25, metalness: 0.88 }),
      weaponMat: new THREE.MeshStandardMaterial({ color: '#ffe999', roughness: 0.2, metalness: 0.9 }),
      shieldMat: new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.4, metalness: 0.6 }),
      capeMat: new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.85, side: THREE.DoubleSide }),
      crestMat: new THREE.MeshStandardMaterial({ color: '#ff4d2e', roughness: 0.55 })
    }
  };

  const factionFlagMaterials = new Map();
  function getFlagMaterial(owner) {
    const tint = ownerColor(owner, config);
    const key = `${owner}_${tint}`;
    if (!factionFlagMaterials.has(key)) {
      factionFlagMaterials.set(key, new THREE.MeshStandardMaterial({ color: tint, roughness: 0.6, side: THREE.DoubleSide }));
    }
    return factionFlagMaterials.get(key);
  }

  /* ============================================================================
- CÁC BÃI TÀI NGUYÊN 3D
- ========================================================================== */
  const siteVisuals = new Map();
  function buildResourceSites() {
    for (const vis of siteVisuals.values()) {
      scene.remove(vis.group);
      disposeObjectTree(vis.group, new Set(Object.values(unitMats)));
    }
    siteVisuals.clear();

    for (const site of (state.resourceSites || [])) {
      const pos = worldPosition(site);
      const group = new THREE.Group();
      group.position.set(pos.x, -0.11, pos.z);

      if (site.type === 'wood') {
        const offsets = [[-0.26, -0.18, 0.88], [0.24, -0.14, 0.82], [0.02, 0.24, 0.95]];
        for (const [ox, oz, sc] of offsets) {
          const t = createTree(THREE, unitMats);
          t.position.set(ox, 0, oz);
          t.scale.setScalar(sc);
          group.add(t);
        }
      } else if (site.type === 'food') {
        const d1 = createDeer(THREE, unitMats);
        d1.position.set(-0.18, 0, -0.1);
        d1.scale.setScalar(0.82);
        const d2 = createDeer(THREE, unitMats);
        d2.position.set(0.22, 0, 0.14);
        d2.rotation.y = 2.1;
        d2.scale.setScalar(0.75);
        group.add(d1, d2);
      } else {
        const field = createFarmField(THREE, unitMats);
        field.scale.setScalar(0.88);
        group.add(field);
      }

      scene.add(group);
      siteVisuals.set(site.id, { group, site });
    }
  }
  buildResourceSites();

  /* ============================================================================
- 81 THÀNH TRÌ + VÒNG SÁNG CHỌN + LÍNH TUẦN TRA
- ========================================================================== */
  const cityVisuals = new Map();
  const selectIndicatorMat = new THREE.MeshBasicMaterial({
    color: '#ffe89e',
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const selectIndicatorGeo = new THREE.RingGeometry(0.90, 1.04, 32);

  function buildCityVisuals() {
    for (const vis of cityVisuals.values()) {
      scene.remove(vis.root);
      disposeObjectTree(vis.fortress, new Set(Object.values(sharedFortMats)));
      vis.label.texture.dispose();
      vis.label.sprite.material.dispose();
    }
    cityVisuals.clear();

    for (const city of state.territories) {
      const pos = worldPosition(city);
      cityPositions.set(city.id, pos);

      const rootGroup = new THREE.Group();
      rootGroup.position.set(pos.x, -0.11, pos.z);

      const courtyard = new THREE.Mesh(groundBlendGeo, groundBlendMat);
      courtyard.rotation.x = -Math.PI / 2;
      courtyard.position.y = 0.008;
      rootGroup.add(courtyard);

      const selectRing = new THREE.Mesh(selectIndicatorGeo, selectIndicatorMat);
      selectRing.rotation.x = -Math.PI / 2;
      selectRing.position.y = 0.022;
      selectRing.visible = false;
      rootGroup.add(selectRing);

      const visualTier = Math.min(5, Math.max(1, Math.ceil((city.level || 1) / 2)));
      const fortress = createFortress(THREE, city.owner, config, visualTier, sharedFortMats, getFlagMaterial(city.owner));
      rootGroup.add(fortress);

      const patrolGroup = new THREE.Group();
      const guard1 = createSoldier(THREE, unitMats, 'spear', city.barracksLevel || 1, unitGeo, sharedSkinMats);
      guard1.scale.setScalar(0.58);
      guard1.position.set(0.72, 0, 0.44);
      const guard2 = createSoldier(THREE, unitMats, 'spear', city.barracksLevel || 1, unitGeo, sharedSkinMats);
      guard2.scale.setScalar(0.58);
      guard2.position.set(-0.72, 0, -0.40);
      patrolGroup.add(guard1, guard2);
      rootGroup.add(patrolGroup);

      const label = makeRoundedLabel(THREE, 220, 72);
      label.sprite.position.set(0, 1.72, 0);
      label.sprite.scale.set(2.05, 0.67, 1);
      rootGroup.add(label.sprite);

      scene.add(rootGroup);
      cityVisuals.set(city.id, {
        root: rootGroup,
        selectRing,
        fortress,
        patrolGroup,
        guards: [guard1, guard2],
        label,
        owner: city.owner,
        visualTier,
        phase: Math.random() * Math.PI * 2
      });
    }
  }
  buildCityVisuals();

  /* ============================================================================
- TRẠNG THÁI CHƠI, DO THÁM, GOM QUÂN & HIỆU ỨNG CHIẾN TRẬN
- ========================================================================== */
  const scoutedTimers = new Map();
  const siegeBurnTimers = new Map();
  let dayNightMode = 'auto'; // 'auto' | 'day' | 'night'
  let modalCityId = null;
  let interiorCityId = null;
  let pendingAttack = null;
  let supplyQty = 5;
  let toastTimer = 0;
  let lastActionRef = null;
  let lastBotActionRef = null;
  let winnerAnnounced = false;

  function triggerSiegeBurn(cityId, durationSec = 5.5) {
    if (!cityId) return;
    siegeBurnTimers.set(cityId, performance.now() + durationSec * 1000);
  }

  function isCityScouted(city) {
    if (!city) return false;
    if (city.owner === PLAYER_FACTION) return true;
    if ((scoutedTimers.get(city.id) || 0) > performance.now()) return true;
    for (const c of state.territories) {
      if (c.owner === PLAYER_FACTION && Array.isArray(c.neighbors) && c.neighbors.includes(city.id)) return true;
    }
    return false;
  }

  function showToast(title, desc, type = 'win', icon = '⚔️') {
    const toast = hud.querySelector('[data-toast]');
    hud.querySelector('[data-toast-title]').textContent = title;
    hud.querySelector('[data-toast-desc]').textContent = desc;
    hud.querySelector('[data-toast-icon]').textContent = icon;
    toast.className = `vc-battle-toast show ${type}`;
    toastTimer = 4.2;
  }

  function setBottomStatus(text) {
    hud.querySelector('[data-status]').textContent = text;
  }

  function gatherTroopsToCity(targetCityId) {
    if (state.winner) return;
    const target = getTerritory(state, targetCityId || state.selectedSource);
    if (!target || target.owner !== PLAYER_FACTION) {
      setBottomStatus('Hãy chọn một thành của phe ta để gom quân về.');
      return;
    }

    let donors = state.territories.filter((c) => (
      c.owner === PLAYER_FACTION
      && c.id !== target.id
      && Math.floor(c.units) > MIN_GARRISON_KEEP
      && Math.hypot(c.x - target.x, c.y - target.y) <= GATHER_RADIUS_MAP_UNITS
    ));
    if (donors.length === 0) {
      donors = state.territories.filter((c) => c.owner === PLAYER_FACTION && c.id !== target.id && Math.floor(c.units) > MIN_GARRISON_KEEP);
    }
    if (donors.length === 0) {
      const msg = `Các thành đồng minh đều đang giữ mức tối thiểu (${MIN_GARRISON_KEEP} lính).`;
      setBottomStatus(msg);
      showToast('Không thể gom thêm', msg, 'lose', '🛡️');
      return;
    }

    let totalGathered = 0;
    let citiesCount = 0;
    for (const donor of donors) {
      const surplus = Math.floor(donor.units - MIN_GARRISON_KEEP);
      if (surplus < 1) continue;
      const sendCount = surplus >= 10 ? Math.max(5, Math.floor(surplus * 0.65)) : surplus;
      if (sendCount < 1) continue;

      donor.units -= sendCount;
      donor._prevUnits = donor.units;
      const dist = Math.hypot(target.x - donor.x, target.y - donor.y);
      state.marches.push({
        id: state.nextMarchId++,
        sourceId: donor.id,
        targetId: target.id,
        factionId: PLAYER_FACTION,
        troops: sendCount,
        strength: Math.floor(sendCount * getAttackMultiplier(donor.level, donor.barracksLevel)),
        unitClass: getUnitClass(donor.level),
        elapsed: 0,
        duration: getMarchDuration(sendCount, dist),
        isReinforcement: true,
        selectionAtLaunch: state.selectedSource
      });
      totalGathered += sendCount;
      citiesCount += 1;
    }

    if (totalGathered <= 0) return;
    soundEngine.unlock();
    soundEngine.playMarchHorn();
    const msg = `Đang gom +${totalGathered} quân từ ${citiesCount} thành về ${target.name}!`;
    state.lastAction = { type: 'gathering-army', toId: target.id, message: msg };
    setBottomStatus(msg);
    showToast('Lệnh Gom Quân!', msg, 'win', '📣');
    if (modalCityId === target.id) openCityModal(target.id);
    syncHud();
  }

  function enforceBalancedEconomyAndCaps(dt) {
    const troopCap = getFactionTotalTroopCap(state, PLAYER_FACTION);
    const goldCap = getFactionTotalGoldCap(state, PLAYER_FACTION);
    if (state.gold > goldCap) state.gold = goldCap;

    const totalPlayerTroops = getPlayerTroopCount(state);
    const upkeep = getArmyUpkeepCost(totalPlayerTroops);
    if (upkeep.goldPerSec > 0) state.gold = Math.max(0, state.gold - upkeep.goldPerSec * dt);
    if (upkeep.foodPerSec > 0) state.food = Math.max(0, state.food - upkeep.foodPerSec * dt);

    for (const city of state.territories) {
      if (typeof city._prevUnits !== 'number') {
        city._prevUnits = city.units;
        continue;
      }
      const delta = city.units - city._prevUnits;
      if (delta > 0) {
        const credited = Math.min(delta, city._reinforceCredit || 0);
        if (credited > 0) city._reinforceCredit = Math.max(0, (city._reinforceCredit || 0) - credited);
        const naturalGain = delta - credited;
        if (naturalGain > 0 && city.owner === PLAYER_FACTION) {
          const cityCap = getCityTroopCap(city);
          const preNaturalUnits = city._prevUnits + credited;
          if (preNaturalUnits >= cityCap || totalPlayerTroops >= troopCap) {
            city.units = preNaturalUnits;
          } else {
            city.units = preNaturalUnits + Math.min(naturalGain, cityCap - preNaturalUnits);
          }
        }
      }
      city._prevUnits = city.units;
    }
  }

  /* ============================================================================
- HIỂN THỊ QUÂN HÀNH QUÂN, NÔNG DÂN & PHÁT HẠT BỤI / LỬA CÔNG THÀNH
- ========================================================================== */
  const marchVisuals = new Map();
  const workerVisuals = new Map();

  function syncMovingUnits(time, dt) {
    const activeMarchIds = new Set();
    const underSiegeCities = new Set();

    for (const march of (state.marches || [])) {
      activeMarchIds.add(march.id);
      let vis = marchVisuals.get(march.id);
      const fromPos = cityPositions.get(march.sourceId) || { x: 0, z: 0 };
      const toPos = cityPositions.get(march.targetId) || { x: 0, z: 0 };
      if (!vis) {
        const group = new THREE.Group();
        const isCav = march.unitClass === 'cavalry' || march.unitClass === 'knights';
        const bLvl = march.unitClass === 'knights' ? 4 : march.unitClass === 'cavalry' ? 3 : 2;
        const unitMesh = isCav
          ? createHorse(THREE, unitMats, march.unitClass === 'knights', bLvl, unitGeo, sharedSkinMats)
          : createSoldier(THREE, unitMats, 'spear', bLvl, unitGeo, sharedSkinMats);
        unitMesh.scale.setScalar(isCav ? 0.65 : 0.75);
        group.add(unitMesh);

        const badge = makeRoundedLabel(THREE, 134, 46);
        badge.sprite.position.set(0, 1.2, 0);
        badge.sprite.scale.set(1.2, 0.42, 1);
        const tint = march.isReinforcement ? '#38bdf8' : ownerColor(march.factionId, config);
        paintLabel(badge, march.isReinforcement ? 'Viện binh' : 'Hành quân', `${march.troops} quân`, tint);
        group.add(badge.sprite);

        scene.add(group);
        vis = { group, unitMesh, badge, isCav, dustAcc: Math.random() * 0.08 };
        marchVisuals.set(march.id, vis);
      }

      const t = Math.max(0, Math.min(1, march.elapsed / Math.max(0.05, march.duration)));
      const curX = fromPos.x + (toPos.x - fromPos.x) * t;
      const curZ = fromPos.z + (toPos.z - fromPos.z) * t;
      vis.group.position.set(curX, -0.10, curZ);
      vis.unitMesh.rotation.y = Math.atan2(toPos.x - fromPos.x, toPos.z - fromPos.z);

      // Phát hạt bụi đất dưới chân đoàn quân đang hành quân
      vis.dustAcc += dt;
      const dustInterval = vis.isCav ? 0.045 : 0.085;
      if (vis.dustAcc >= dustInterval) {
        vis.dustAcc = 0;
        particleSystem.emitMarchDust(curX, curZ, vis.isCav ? 1.5 : 1.0);
      }

      // Khi đạo quân tấn công áp sát thành địch (>78% quãng đường), thành bốc khói lửa công thành
      if (!march.isReinforcement && t >= 0.78) {
        underSiegeCities.add(march.targetId);
      }

      if (vis.isCav && vis.unitMesh.userData.legs) {
        for (const leg of vis.unitMesh.userData.legs) leg.rotation.x = Math.sin(time * 14 + leg.userData.phase) * 0.55;
      } else if (vis.unitMesh.userData.leftLeg) {
        const swing = Math.sin(time * 13) * 0.5;
        vis.unitMesh.userData.leftLeg.rotation.x = swing;
        vis.unitMesh.userData.rightLeg.rotation.x = -swing;
      }
    }

    // Phát khói lửa tại các thành đang bị công hãm hoặc vừa giao tranh ác liệt
    const now = performance.now();
    for (const city of state.territories) {
      const burnUntil = siegeBurnTimers.get(city.id) || 0;
      const isBurning = underSiegeCities.has(city.id) || burnUntil > now;
      if (isBurning) {
        const cPos = cityPositions.get(city.id);
        if (cPos && Math.random() < Math.min(1, dt * 18)) {
          particleSystem.emitSiegeFireAndSmoke(cPos.x, cPos.z, burnUntil > now);
        }
      }
    }

    for (const [id, vis] of marchVisuals) {
      if (!activeMarchIds.has(id)) {
        scene.remove(vis.group);
        vis.badge.texture.dispose();
        vis.badge.sprite.material.dispose();
        marchVisuals.delete(id);
      }
    }

    const activeWorkerIds = new Set();
    for (const team of (state.workerTeams || [])) {
      activeWorkerIds.add(team.id);
      let vis = workerVisuals.get(team.id);
      if (!vis) {
        const tool = team.type === 'wood' ? 'axe' : team.type === 'farm' ? 'hoe' : 'spear';
        const mesh = createSoldier(THREE, unitMats, tool, 1, unitGeo, sharedSkinMats);
        mesh.scale.setScalar(0.64);
        scene.add(mesh);
        vis = { mesh, dustAcc: Math.random() * 0.12 };
        workerVisuals.set(team.id, vis);
      }
      const home = getTerritory(state, team.sourceId);
      const site = (state.resourceSites || []).find((s) => s.id === team.siteId);
      const homePos = home ? worldPosition(home) : { x: 0, z: 0 };
      const sitePos = site ? worldPosition(site) : homePos;

      let wx = sitePos.x;
      let wz = sitePos.z;
      let moving = false;
      if (team.status === 'travelling') {
        moving = true;
        const p = Math.max(0, Math.min(1, team.elapsed / Math.max(0.05, team.travelDuration)));
        wx = homePos.x + (sitePos.x - homePos.x) * p;
        wz = homePos.z + (sitePos.z - homePos.z) * p;
        vis.mesh.rotation.y = Math.atan2(sitePos.x - homePos.x, sitePos.z - homePos.z);
      } else if (team.status === 'returning') {
        moving = true;
        const p = Math.max(0, Math.min(1, team.elapsed / Math.max(0.05, team.travelDuration)));
        wx = sitePos.x + (homePos.x - sitePos.x) * p;
        wz = sitePos.z + (homePos.z - sitePos.z) * p;
        vis.mesh.rotation.y = Math.atan2(homePos.x - sitePos.x, homePos.z - sitePos.z);
      } else if (vis.mesh.userData.tool) {
        vis.mesh.userData.tool.rotation.x = Math.sin(time * 9) * 0.45;
      }

      if (moving) {
        vis.dustAcc += dt;
        if (vis.dustAcc >= 0.15) {
          vis.dustAcc = 0;
          particleSystem.emitMarchDust(wx, wz, 0.7);
        }
      }
      vis.mesh.position.set(wx, -0.10, wz);
    }

    for (const [id, vis] of workerVisuals) {
      if (!activeWorkerIds.has(id)) {
        scene.remove(vis.mesh);
        workerVisuals.delete(id);
      }
    }
  }

  function syncCities(time, nightFactor = 0) {
    // Điều chỉnh độ sáng đuốc & quầng sáng theo mức độ ban đêm
    sharedFortMats.torchMaterial.emissiveIntensity = 2.0 + nightFactor * 3.8 + Math.sin(time * 12) * 0.45;
    sharedFortMats.torchGlowSpriteMat.opacity = 0.22 + nightFactor * 0.68;

    for (const city of state.territories) {
      const vis = cityVisuals.get(city.id);
      if (!vis) continue;
      const pos = worldPosition(city);
      cityPositions.set(city.id, pos);
      vis.root.position.set(pos.x, -0.11, pos.z);

      const newTier = Math.min(5, Math.max(1, Math.ceil((city.level || 1) / 2)));
      if (vis.owner !== city.owner || vis.visualTier !== newTier) {
        vis.root.remove(vis.fortress);
        disposeObjectTree(vis.fortress, new Set(Object.values(sharedFortMats)));
        vis.fortress = createFortress(THREE, city.owner, config, newTier, sharedFortMats, getFlagMaterial(city.owner));
        vis.root.add(vis.fortress);
        vis.owner = city.owner;
        vis.visualTier = newTier;
        updateTerritoryRegionOwner(regionBundle, city.id, city.owner, ownerColor(city.owner, config), THREE);
      }

      const isSelected = state.selectedSource === city.id || modalCityId === city.id;
      vis.selectRing.visible = isSelected;
      if (isSelected) vis.selectRing.material.opacity = 0.6 + Math.sin(time * 4.5) * 0.25;

      const cloths = vis.fortress.userData.flagCloths || [];
      for (const cloth of cloths) cloth.rotation.y = Math.sin(time * 4.2 + (cloth.userData.wavePhase || 0)) * 0.26;

      // Hiệu ứng lửa đuốc lập lòe
      const halos = vis.fortress.userData.torchHalos || [];
      for (let i = 0; i < halos.length; i += 1) {
        const flicker = (0.52 + nightFactor * 0.34) * (1 + Math.sin(time * 15 + vis.phase + i * 1.9) * 0.14);
        halos[i].scale.setScalar(flicker);
      }

      vis.patrolGroup.rotation.y = time * 0.38 + vis.phase;
      for (const g of vis.guards) {
        if (g.userData.leftLeg) {
          const s = Math.sin(time * 6 + vis.phase) * 0.35;
          g.userData.leftLeg.rotation.x = s;
          g.userData.rightLeg.rotation.x = -s;
        }
      }

      const isAlly = city.owner === PLAYER_FACTION;
      const scouted = isCityScouted(city);
      const avail = !isAlly ? getAttackAvailability(state, city) : null;
      let markerType = null;
      if (isAlly) markerType = 'ally';
      else if (isProtectedCapital(state, city)) markerType = 'capital';
      else if (avail?.canAttack) markerType = 'attackable';

      const detail = isAlly
        ? `C${city.level} · ⚔${Math.floor(city.units)}`
        : scouted
          ? `C${city.level} · ⚔${Math.floor(city.units)}`
          : `C${city.level} · ❓ Sương mù`;

      paintLabel(vis.label, city.name, detail, ownerColor(city.owner, config), markerType, isAlly);
    }
  }

  /* ============================================================================
- CẬP NHẬT ÁNH SÁNG CHU KỲ NGÀY / ĐÊM & ĐÈN ĐUỐC
- ========================================================================== */
  const dayHemiSky = new THREE.Color('#fff8e6');
  const nightHemiSky = new THREE.Color('#284678');
  const dayHemiGround = new THREE.Color('#284a36');
  const nightHemiGround = new THREE.Color('#0c1424');
  const daySunColor = new THREE.Color('#fff0cf');
  const moonSunColor = new THREE.Color('#5a86d6');

  function updateDayNightLighting(time) {
    let nightFactor = 0;
    if (dayNightMode === 'night') {
      nightFactor = 1;
    } else if (dayNightMode === 'day') {
      nightFactor = 0;
    } else {
      // Chu kỳ tự động 120 giây (60s ngày rực rỡ, chuyển hoàng hôn, 60s đêm trăng đuốc sáng)
      const wave = Math.sin((time / 120) * Math.PI * 2 - Math.PI * 0.35);
      nightFactor = Math.max(0, Math.min(1, (wave + 0.15) * 1.45));
    }

    scene.background.copy(daySkyColor).lerp(nightSkyColor, nightFactor);
    scene.fog.color.copy(dayFogColor).lerp(nightFogColor, nightFactor);

    hemiLight.color.copy(dayHemiSky).lerp(nightHemiSky, nightFactor);
    hemiLight.groundColor.copy(dayHemiGround).lerp(nightHemiGround, nightFactor);
    hemiLight.intensity = 0.95 - nightFactor * 0.42;

    sunLight.color.copy(daySunColor).lerp(moonSunColor, nightFactor);
    sunLight.intensity = 2.05 - nightFactor * 1.42;

    rimLight.intensity = 0.55 + nightFactor * 0.25;
    livingProps.cloudMat.opacity = 0.24 - nightFactor * 0.15;

    // Đặt 4 nguồn sáng điểm đuốc vào 4 thành trì gần tầm nhìn camera nhất khi trời tối
    const torchIntensity = nightFactor * (2.6 + Math.sin(time * 14) * 0.35);
    if (torchIntensity > 0.08) {
      const nearestCities = state.territories
        .map((c) => {
          const p = cityPositions.get(c.id) || { x: 0, z: 0 };
          return { p, d: Math.hypot(p.x - panX, p.z - panZ) };
        })
        .sort((a, b) => a.d - b.d)
        .slice(0, torchPointLights.length);

      for (let i = 0; i < torchPointLights.length; i += 1) {
        const pl = torchPointLights[i];
        const entry = nearestCities[i];
        if (entry) {
          pl.position.set(entry.p.x, 1.35, entry.p.z);
          pl.intensity = torchIntensity;
        } else {
          pl.intensity = 0;
        }
      }
    } else {
      for (const pl of torchPointLights) pl.intensity = 0;
    }

    return nightFactor;
  }

  /* ============================================================================
- MODAL CHI TIẾT THÀNH, NỘI THÀNH & XUẤT QUÂN
- ========================================================================== */
  function openCityModal(cityId) {
    const city = getTerritory(state, cityId);
    if (!city) return;
    modalCityId = city.id;
    if (city.owner === PLAYER_FACTION) {
      state.selectedSource = city.id;
      state.sourceSelectionExplicit = true;
    }

    const modal = hud.querySelector('[data-city-modal]');
    const isAlly = city.owner === PLAYER_FACTION;
    const scouted = isCityScouted(city);
    const tint = ownerColor(city.owner, config);

    const badge = hud.querySelector('[data-ml-badge]');
    badge.textContent = ownerLabel(city.owner);
    badge.style.background = tint;
    badge.style.color = '#ffffff';

    hud.querySelector('[data-ml-title]').textContent = `${city.name} · Cấp ${city.level}`;

    const troopsBox = hud.querySelector('[data-ml-box="troops"]');
    const defBox = hud.querySelector('[data-ml-box="def"]');

    if (isAlly || scouted) {
      troopsBox.classList.remove('fog');
      defBox.classList.remove('fog');
      hud.querySelector('[data-ml-troops]').textContent = `${Math.floor(city.units)}`;
      hud.querySelector('[data-ml-troops-sub]').textContent = isAlly
        ? `Trần: ${getCityTroopCap(city)} · +${getCityTroopRegenRate(city, state.food > 0).toFixed(1)}/g`
        : `Tuần canh: ${city.guardUnits || 0}`;
      const defVal = Math.max(
        Math.floor((city.units + (city.guardUnits || 0)) * getAttackMultiplier(city.level, city.barracksLevel)),
        70
      );
      hud.querySelector('[data-ml-def]').textContent = `${defVal}`;
      hud.querySelector('[data-ml-def-sub]').textContent = `+${Math.round(getDefenseBonus(city.level) * 100)}% tường thành`;
    } else {
      troopsBox.classList.add('fog');
      defBox.classList.add('fog');
      hud.querySelector('[data-ml-troops]').textContent = '???';
      hud.querySelector('[data-ml-troops-sub]').textContent = 'Cần do thám';
      hud.querySelector('[data-ml-def]').textContent = '???';
      hud.querySelector('[data-ml-def-sub]').textContent = 'Cần do thám';
    }

    const avail = !isAlly ? getAttackAvailability(state, city) : null;
    if (isAlly) {
      hud.querySelector('[data-ml-vp]').textContent = `Cấp ${city.level}`;
      hud.querySelector('[data-ml-vp-sub]').textContent = `Ruộng C${city.farmLevel || 0}`;
    } else {
      const reqVP = avail?.requiredVP ?? 20;
      const curVP = getFactionVP(state, PLAYER_FACTION);
      hud.querySelector('[data-ml-vp]').textContent = `${reqVP} VP`;
      hud.querySelector('[data-ml-vp-sub]').textContent = curVP >= reqVP ? `Đủ (${curVP} VP)` : `Thiếu (${curVP}/${reqVP})`;
    }

    const intelBanner = hud.querySelector('[data-ml-intel]');
    const intelText = hud.querySelector('[data-ml-intel-text]');
    if (!isAlly) {
      intelBanner.classList.add('visible');
      if (scouted) {
        intelBanner.classList.add('revealed');
        intelText.textContent = '👁️ Trinh sát đã báo về đầy đủ quân số và phòng tuyến của thành này.';
      } else {
        intelBanner.classList.remove('revealed');
        intelText.textContent = '🌫️ Sương mù chiến tranh che phủ. Cử thám mã (25 vàng) để soi quân số.';
      }
    } else {
      intelBanner.classList.remove('visible');
    }

    const guardBox = hud.querySelector('[data-ml-guard-box]');
    if (isAlly) {
      guardBox.style.display = 'flex';
      hud.querySelector('[data-ml-guard-title]').textContent = `Đồn tuần canh ngoài thành: ${city.guardUnits || 0} lính`;
      hud.querySelector('[data-act="guard-add"]').disabled = city.units < 10;
      hud.querySelector('[data-act="guard-sub"]').disabled = (city.guardUnits || 0) < 10;
    } else {
      guardBox.style.display = 'none';
    }

    const actionsEl = hud.querySelector('[data-ml-actions]');
    if (isAlly) {
      const gCost = getUpgradeCost(city.level);
      const wCost = getUpgradeWoodCost(city.level);
      const canUp = city.level < MAX_CITY_LEVEL && state.gold >= gCost && state.wood >= wCost;
      actionsEl.innerHTML = `
        <button type="button" class="vc-ml-btn upgrade" data-act="ml-upgrade" ${canUp ? '' : 'disabled'}>
          <b>⬆️ Nâng cấp thành</b>
          <span>${gCost} 🪙 · ${wCost} 🪵</span>
        </button>
        <button type="button" class="vc-ml-btn gather" data-act="ml-gather">
          <b>📣 Gom quân về đây</b>
          <span>Triệu tập quân đồng minh</span>
        </button>
        <button type="button" class="vc-ml-btn enter" data-act="ml-enter">
          <b>🏰 VÀO NỘI THÀNH & HẬU CẦN</b>
          <span>Xây trại lính, nâng ruộng C1–10 & cử đội tìm vật tư</span>
        </button>
      `;
    } else {
      const canAtk = Boolean(avail?.canAttack);
      const atkReason = avail?.reason === 'insufficient-vp'
        ? `Cần ${avail.requiredVP} VP`
        : avail?.reason === 'no-source'
          ? 'Cần thành kề bên đủ quân'
          : 'Mở bảng điều binh';
      const canScout = !scouted && state.gold >= 25;
      actionsEl.innerHTML = `
        <button type="button" class="vc-ml-btn attack" data-act="ml-attack" ${canAtk ? '' : 'disabled'}>
          <b>⚔️ TẤN CÔNG</b>
          <span>${atkReason}</span>
        </button>
        <button type="button" class="vc-ml-btn scout" data-act="ml-scout" ${canScout ? '' : 'disabled'}>
          <b>👁️ DO THÁM</b>
          <span>${scouted ? 'Đã rõ thông tin' : '25 🪙 · Soi quân địch'}</span>
        </button>
      `;
    }

    modal.classList.add('show');
    syncHud();
  }

  function closeCityModal() {
    modalCityId = null;
    hud.querySelector('[data-city-modal]').classList.remove('show');
  }

  function openDeploymentModal(info) {
    pendingAttack = info;
    const dp = hud.querySelector('[data-deploy]');
    hud.querySelector('[data-dp-title]').textContent = `${info.sourceName} → ${info.targetName}`;
    const unitLabel = info.unitClass === 'knights' ? 'Cấm vệ kỵ sĩ' : info.unitClass === 'cavalry' ? 'Kỵ binh' : 'Bộ binh';
    hud.querySelector('[data-dp-meta]').textContent = `Binh chủng: ${unitLabel} · Phòng thủ địch: ${info.targetDefense}`;
    const slider = hud.querySelector('[data-dp-slider]');
    slider.min = 1;
    slider.max = info.maxTroops;
    slider.value = info.recommendedTroops;
    hud.querySelector('[data-dp-max-label]').textContent = `Tối đa: ${info.maxTroops}`;
    updateDeploymentPreview(info.recommendedTroops);
    dp.classList.add('show');
  }

  function updateDeploymentPreview(count) {
    if (!pendingAttack) return;
    const troops = Math.max(1, Math.min(pendingAttack.maxTroops, Math.floor(Number(count) || 1)));
    pendingAttack.selectedTroops = troops;
    const source = getTerritory(state, pendingAttack.sourceId);
    const mult = source ? getAttackMultiplier(source.level, source.barracksLevel) : 1;
    const strength = Math.floor(troops * mult);
    hud.querySelector('[data-dp-count]').textContent = `${troops}`;
    hud.querySelector('[data-dp-slider]').value = troops;
    const row = hud.querySelector('[data-dp-strength-row]');
    const canCap = strength >= pendingAttack.targetDefense;
    row.className = `vc-deploy-strength ${canCap ? 'can-capture' : 'cannot-capture'}`;
    hud.querySelector('[data-dp-strength-text]').textContent = `Sức công: ${strength} / Thủ: ${pendingAttack.targetDefense} ${canCap ? '(Đủ sức chiếm!)' : '(Tiêu hao địch)'}`;
  }

  function closeDeploymentModal() {
    pendingAttack = null;
    hud.querySelector('[data-deploy]').classList.remove('show');
  }

  function openCityInterior(cityId) {
    const city = getTerritory(state, cityId);
    if (!city || city.owner !== PLAYER_FACTION) return;
    interiorCityId = city.id;
    closeCityModal();
    renderCityInterior();
    hud.querySelector('[data-interior]').classList.add('show');
  }

  function closeCityInterior() {
    interiorCityId = null;
    hud.querySelector('[data-interior]').classList.remove('show');
  }

  function renderCityInterior() {
    const city = getTerritory(state, interiorCityId);
    if (!city || city.owner !== PLAYER_FACTION) {
      closeCityInterior();
      return;
    }

    hud.querySelector('[data-in-title]').textContent = `Nội thành ${city.name}`;
    hud.querySelector('[data-in-sub]').textContent = `Cấp ${city.level} · Quân đồn trú: ${Math.floor(city.units)}/${getCityTroopCap(city)}`;
    hud.querySelector('[data-in-gold]').textContent = `${Math.floor(state.gold)}`;
    hud.querySelector('[data-in-wood]').textContent = `${Math.floor(state.wood)}`;
    hud.querySelector('[data-in-food]').textContent = `${Math.floor(state.food)}`;
    hud.querySelector('[data-in-banner-right]').textContent = `Phòng thủ +${Math.round(getDefenseBonus(city.level) * 100)}%`;

    const skin = getBarracksSkinInfo(city.barracksLevel || 1);
    const farmLvl = Math.max(0, city.farmLevel || 0);
    const pastureLvl = Math.max(0, city.pastureLevel || 0);
    const activeTeams = (state.workerTeams || []).filter((t) => (t.factionId || PLAYER_FACTION) === PLAYER_FACTION);
    const supplyOut = activeTeams.reduce((s, t) => s + t.workers, 0);

    hud.querySelector('[data-in-zones]').innerHTML = `
      <div class="vc-zone-card farm">
        <span class="vc-zone-badge">Ruộng C${farmLvl}/${MAX_FARM_LEVEL}</span>
        <div class="vc-zone-visual">
          <div class="vc-zone-emojis">🌾🌻🌾</div>
          <div class="vc-zone-rows">-${getFarmTimeReductionPercent(farmLvl)}% thời gian</div>
        </div>
        <div class="vc-zone-footer">
          <b>Sản lượng +${getFarmBonusPercent(farmLvl)}%</b>
          <small>Nâng cấp tới Cấp 10</small>
        </div>
      </div>
      <div class="vc-zone-card pasture">
        <span class="vc-zone-badge">Chăn nuôi C${pastureLvl}/5</span>
        <div class="vc-zone-visual">
          <div class="vc-zone-emojis">🐄🐑🐎</div>
          <div class="vc-zone-rows">+${pastureLvl} lương/giây</div>
        </div>
        <div class="vc-zone-footer">
          <b>Thưởng +${getPastureBonusPercent(pastureLvl)}%</b>
          <small>Tự động cung lương</small>
        </div>
      </div>
      <div class="vc-zone-card barracks skin-t${skin.tier}">
        <span class="vc-zone-badge">Trại lính C${city.barracksLevel || 1}</span>
        <div class="vc-zone-visual">
          <div class="vc-zone-emojis">${skin.icon}</div>
          <div class="vc-zone-rows">${skin.name}</div>
        </div>
        <div class="vc-zone-footer">
          <b>${skin.gear}</b>
          <small>Sức công x${getAttackMultiplier(city.level, city.barracksLevel).toFixed(2)}</small>
        </div>
      </div>
      <div class="vc-zone-card expedition">
        <span class="vc-zone-badge">Hậu cần ngoài thành</span>
        <div class="vc-zone-visual">
          <div class="vc-zone-emojis">🪓🏹🚜</div>
          <div class="vc-zone-rows">${activeTeams.length} đội đang đi</div>
        </div>
        <div class="vc-zone-footer">
          <b>${supplyOut}/${SUPPLY_TROOP_LIMIT} lính</b>
          <small>Khai thác gỗ & lương</small>
        </div>
      </div>
    `;

    const barracksInfo = getCityBuildingInfo(city, 'barracks');
    const pastureInfo = getCityBuildingInfo(city, 'pasture');
    const nextFarmTier = getFarmTierConfig(farmLvl);

    const canUpBarracks = barracksInfo.goldCost !== null && state.gold >= barracksInfo.goldCost && state.wood >= barracksInfo.woodCost;
    const canUpFarm = nextFarmTier && state.gold >= nextFarmTier.gold && state.wood >= nextFarmTier.wood;
    const canUpPasture = pastureInfo.goldCost !== null && state.gold >= pastureInfo.goldCost && state.wood >= pastureInfo.woodCost;

    hud.querySelector('[data-in-buildings]').innerHTML = `
      <div class="vc-building-card">
        <div class="icon">⚔️</div>
        <b>Trại lính C${barracksInfo.level}</b>
        <small>${barracksInfo.effect}</small>
        <span class="vc-building-bonus">${skin.name}</span>
        <button type="button" class="vc-building-upgrade" data-act="in-up-barracks" ${canUpBarracks ? '' : 'disabled'}>
          ${barracksInfo.goldCost === null ? 'Đã tối đa' : `Nâng C${barracksInfo.level + 1}<br>${barracksInfo.goldCost}🪙 ${barracksInfo.woodCost}🪵`}
        </button>
      </div>
      <div class="vc-building-card">
        <div class="icon">🌾</div>
        <b>Trồng trọt C${farmLvl}/${MAX_FARM_LEVEL}</b>
        <small>Giảm ${getFarmTimeReductionPercent(farmLvl)}% tgian · +${getFarmBonusPercent(farmLvl)}% sản lượng</small>
        <span class="vc-building-bonus">${nextFarmTier ? `C${nextFarmTier.level}: -${nextFarmTier.timeReducePct}% tgian` : 'Đỉnh cao C10 (-50%)'}</span>
        <button type="button" class="vc-building-upgrade" data-act="in-up-farm" ${canUpFarm ? '' : 'disabled'}>
          ${!nextFarmTier ? 'Tối đa C10' : `Nâng C${nextFarmTier.level}<br>${nextFarmTier.gold}🪙 ${nextFarmTier.wood}🪵`}
        </button>
      </div>
      <div class="vc-building-card">
        <div class="icon">🐄</div>
        <b>Chăn nuôi C${pastureInfo.level}</b>
        <small>${pastureInfo.effect}</small>
        <span class="vc-building-bonus">Tự cấp lương thực</span>
        <button type="button" class="vc-building-upgrade" data-act="in-up-pasture" ${canUpPasture ? '' : 'disabled'}>
          ${pastureInfo.goldCost === null ? 'Đã tối đa' : `Nâng C${pastureInfo.level + 1}<br>${pastureInfo.goldCost}🪙 ${pastureInfo.woodCost}🪵`}
        </button>
      </div>
    `;

    const remainingQuota = Math.max(0, SUPPLY_TROOP_LIMIT - supplyOut);
    const maxSendable = Math.max(1, Math.min(remainingQuota, Math.floor(city.units - 1)));
    supplyQty = Math.max(1, Math.min(maxSendable, supplyQty));

    hud.querySelector('[data-in-supply-quota]').textContent = `Đang đi: ${supplyOut}/${SUPPLY_TROOP_LIMIT} lính`;
    hud.querySelector('[data-in-supply-val]').textContent = `${supplyQty}`;
    const slider = hud.querySelector('[data-in-supply-slider]');
    slider.min = 1;
    slider.max = maxSendable;
    slider.value = supplyQty;
    slider.disabled = remainingQuota <= 0 || city.units < 2;

    const canDispatch = remainingQuota > 0 && city.units >= supplyQty + 1;
    hud.querySelector('[data-act="gather-wood"]').disabled = !canDispatch;
    hud.querySelector('[data-act="gather-food"]').disabled = !canDispatch;
    hud.querySelector('[data-act="gather-farm"]').disabled = !canDispatch;
    hud.querySelector('[data-act="supply-dec"]').disabled = supplyQty <= 1;
    hud.querySelector('[data-act="supply-inc"]').disabled = supplyQty >= maxSendable;
    hud.querySelector('[data-act="supply-max"]').disabled = remainingQuota <= 0 || city.units < 2;

    hud.querySelector('[data-in-guard-title]').textContent = `Đội tuần canh thành ngoại: ${city.guardUnits || 0} lính`;
    hud.querySelector('[data-act="in-guard-add"]').disabled = city.units < 10;
    hud.querySelector('[data-act="in-guard-sub"]').disabled = (city.guardUnits || 0) < 10;
  }

  function dispatchBalancedWorkers(type) {
    const city = getTerritory(state, interiorCityId);
    if (!city || city.owner !== PLAYER_FACTION) return;
    const activeTeams = (state.workerTeams || []).filter((t) => (t.factionId || PLAYER_FACTION) === PLAYER_FACTION);
    const supplyOut = activeTeams.reduce((s, t) => s + t.workers, 0);
    const remainingQuota = Math.max(0, SUPPLY_TROOP_LIMIT - supplyOut);
    const count = Math.min(supplyQty, remainingQuota, Math.floor(city.units - 1));
    if (count < 1) {
      hud.querySelector('[data-in-status]').textContent = 'Không đủ quân hoặc đã chạm trần 60 lính tìm vật tư.';
      return;
    }

    let nearestSite = null;
    let bestDist = Infinity;
    for (const site of (state.resourceSites || [])) {
      if (site.type !== type || site.stock < 1) continue;
      const d = Math.hypot(site.x - city.x, site.y - city.y);
      if (d < bestDist) {
        bestDist = d;
        nearestSite = site;
      }
    }
    if (!nearestSite) {
      hud.querySelector('[data-in-status]').textContent = 'Hiện không còn bãi tài nguyên loại này còn trữ lượng.';
      return;
    }

    city.units -= count;
    city._prevUnits = city.units;

    const farmReduce = type === 'farm' ? (1 - getFarmTimeReductionPercent(city.farmLevel || 0) / 100) : 1;
    const baseTravel = getMarchDuration(WORKER_CREW_SIZE, bestDist);
    const travelDuration = Math.max(1.2, baseTravel * farmReduce);

    state.workerTeams.push({
      id: state.nextWorkerTeamId++,
      factionId: PLAYER_FACTION,
      type,
      workers: count,
      carried: 0,
      carryCapacity: 500 * count,
      sourceId: city.id,
      siteId: nearestSite.id,
      status: 'travelling',
      elapsed: 0,
      travelDuration,
      workTimer: 0,
      customBalanced: true
    });

    const label = type === 'wood' ? 'đốn gỗ' : type === 'farm' ? 'canh tác ruộng' : 'săn bắn';
    const msg = `Đã cử ${count} lính từ ${city.name} đi ${label} (${supplyOut + count}/${SUPPLY_TROOP_LIMIT}).`;
    hud.querySelector('[data-in-status]').textContent = msg;
    setBottomStatus(msg);
    renderCityInterior();
    syncHud();
  }

  function processCustomWorkerTeams(dt) {
    for (const team of (state.workerTeams || [])) {
      if (!team.customBalanced) continue;
      const city = getTerritory(state, team.sourceId);
      const site = (state.resourceSites || []).find((s) => s.id === team.siteId);
      const farmLvl = city ? (city.farmLevel || 0) : 0;
      const farmReduce = team.type === 'farm' ? (1 - getFarmTimeReductionPercent(farmLvl) / 100) : 1;
      const yieldMult = team.type === 'farm' ? (1 + getFarmBonusPercent(farmLvl) / 100) : 1;

      if (team.status === 'travelling') {
        team.elapsed += dt;
        if (team.elapsed >= team.travelDuration) {
          team.status = 'working';
          team.elapsed = 0;
          team.workTimer = 0;
        }
      } else if (team.status === 'working') {
        if (!site || site.stock <= 0) {
          team.status = 'returning';
          team.elapsed = 0;
          continue;
        }
        team.workTimer += dt;
        const cycle = Math.max(0.45, 1.0 * farmReduce);
        while (team.workTimer >= cycle && site.stock > 0 && team.carried < team.carryCapacity) {
          team.workTimer -= cycle;
          const ratePerWorker = team.type === 'wood' ? 5 : team.type === 'farm' ? 6 * yieldMult : 8;
          const harvested = Math.min(Math.round(ratePerWorker * team.workers), site.stock, team.carryCapacity - team.carried);
          site.stock = Math.max(0, site.stock - harvested);
          team.carried += harvested;
          if (site.stock <= 0) {
            site.depleted = true;
            site.respawnTimer = 0;
          }
          if (team.carried >= team.carryCapacity || site.stock <= 0) {
            team.status = 'returning';
            team.elapsed = 0;
            break;
          }
        }
      } else if (team.status === 'returning') {
        team.elapsed += dt;
        if (team.elapsed >= team.travelDuration) {
          if (team.type === 'wood') state.wood += team.carried;
          else state.food += team.carried;
          if (city && city.owner === PLAYER_FACTION) {
            city.units += team.workers;
            city._reinforceCredit = (city._reinforceCredit || 0) + team.workers;
          }
          team.status = 'returned';
        }
      }
    }
    state.workerTeams = (state.workerTeams || []).filter((t) => t.status !== 'returned');
  }

  function renderScoreboard() {
    const factions = [PLAYER_FACTION, ...BOT_FACTIONS].map((fId) => ({
      id: fId,
      name: fId === PLAYER_FACTION ? 'Quân Ta (Bạn)' : `Lãnh chúa ${BOT_LABELS[fId]}`,
      cities: getFactionCount(state, fId),
      vp: getFactionVP(state, fId),
      color: ownerColor(fId, config)
    })).sort((a, b) => b.vp - a.vp);

    hud.querySelector('[data-score-list]').innerHTML = factions.map((f) => `
      <div class="vc-score-row">
        <span class="vc-score-dot" style="background:${f.color}"></span>
        <span class="vc-score-name">${f.name}</span>
        <span class="vc-score-cities">${f.cities} thành</span>
        <span class="vc-score-vp">${f.vp} VP</span>
      </div>
    `).join('');
  }

  function syncHud() {
    const owned = getFactionCount(state, PLAYER_FACTION);
    const totalTroops = getPlayerTroopCount(state);
    const supplyOut = (state.workerTeams || []).reduce((s, t) => s + ((t.factionId || PLAYER_FACTION) === PLAYER_FACTION ? t.workers : 0), 0);
    const vp = getFactionVP(state, PLAYER_FACTION);

    hud.querySelector('[data-stat="cities"]').textContent = `${owned}/${state.territories.length}`;
    hud.querySelector('[data-stat="troops"]').textContent = `${Math.floor(totalTroops)}`;
    hud.querySelector('[data-stat="supply"]').textContent = `${supplyOut}/${SUPPLY_TROOP_LIMIT}`;
    hud.querySelector('[data-stat-box="supply"]').classList.toggle('warn', supplyOut >= SUPPLY_TROOP_LIMIT);
    hud.querySelector('[data-stat="vp"]').textContent = `${vp} VP`;

    hud.querySelector('[data-res="gold"]').textContent = `${Math.floor(state.gold)}`;
    hud.querySelector('[data-res="wood"]').textContent = `${Math.floor(state.wood)}`;
    hud.querySelector('[data-res="food"]').textContent = `${Math.floor(state.food)}`;

    const upkeep = getArmyUpkeepCost(totalTroops);
    const upkeepEl = hud.querySelector('[data-upkeep]');
    upkeepEl.textContent = `Bảo trì: ${upkeep.goldPerSec}🪙/g · ${upkeep.foodPerSec}🌾/g`;
    upkeepEl.classList.toggle('drain', upkeep.goldPerSec > 0);

    const sel = getTerritory(state, state.selectedSource) || state.territories.find((c) => c.owner === PLAYER_FACTION);
    const capBtn = hud.querySelector('[data-act="abandon-capital"]');
    capBtn.classList.toggle('visible', Boolean(state.capitalProtected && sel?.id === STARTING_CITY_IDS.player));

    const gatherMainBtn = hud.querySelector('[data-act="gather-main"]');
    const enterMainBtn = hud.querySelector('[data-act="enter-main"]');
    if (sel && sel.owner === PLAYER_FACTION) {
      hud.querySelector('[data-sel-name]').textContent = `${sel.name} · Cấp ${sel.level}`;
      hud.querySelector('[data-sel-stats]').textContent = `Quân: ${Math.floor(sel.units)}/${getCityTroopCap(sel)} · Tuần canh: ${sel.guardUnits || 0} · Ruộng C${sel.farmLevel || 0}`;
      gatherMainBtn.disabled = false;
      enterMainBtn.disabled = false;
    } else {
      hud.querySelector('[data-sel-name]').textContent = 'Chưa chọn thành';
      hud.querySelector('[data-sel-stats]').textContent = 'Chạm vào thành của bạn để điều khiển';
      gatherMainBtn.disabled = true;
      enterMainBtn.disabled = true;
    }

    if (state.lastAction && state.lastAction !== lastActionRef) {
      lastActionRef = state.lastAction;
      setBottomStatus(state.lastAction.message);
      if (state.lastAction.type === 'capture') {
        soundEngine.playVictoryFanfare();
        triggerSiegeBurn(state.lastAction.targetId, 6.5);
        showToast('Chiếm thành thành công!', state.lastAction.message, 'win', '🚩');
      } else if (state.lastAction.type === 'clash') {
        soundEngine.playBattleClash();
        triggerSiegeBurn(state.lastAction.targetId, 5.5);
        showToast('Giao tranh ác liệt!', state.lastAction.message, 'lose', '⚔️');
      } else if (state.lastAction.type === 'reinforced') {
        showToast('Hội quân hoàn tất!', state.lastAction.message, 'win', '🛡️');
      }
    }

    if (state.lastBotAction && state.lastBotAction !== lastBotActionRef) {
      lastBotActionRef = state.lastBotAction;
      if (state.lastBotAction.targetId) triggerSiegeBurn(state.lastBotAction.targetId, 5.0);
      if (state.lastBotAction.type === 'capture' && getTerritory(state, state.lastBotAction.targetId)?.owner !== PLAYER_FACTION) {
        soundEngine.playDefeatHorn();
        showToast('Cảnh báo biên giới!', state.lastBotAction.message, 'lose', '🔥');
      }
    }

    if (state.winner && !winnerAnnounced) {
      winnerAnnounced = true;
      soundEngine.playVictoryFanfare();
      hud.querySelector('[data-victory]').classList.add('show');
    }

    if (interiorCityId) renderCityInterior();
  }

  function focusOnCity(city) {
    if (!city) return;
    const p = worldPosition(city);
    panX = p.x;
    panZ = p.z;
    targetPanX = p.x;
    targetPanZ = p.z;
  }

  function setState(nextState) {
    state = nextState;
    normalizeStateArrays(state);
    closeCityModal();
    closeCityInterior();
    closeDeploymentModal();
    scoutedTimers.clear();
    siegeBurnTimers.clear();
    lastActionRef = null;
    lastBotActionRef = null;
    winnerAnnounced = false;
    hud.querySelector('[data-victory]').classList.remove('show');
    for (const c of state.territories) c._prevUnits = c.units;
    buildResourceSites();
    buildCityVisuals();
    disposeTerritoryRegions(scene, regionBundle);
    regionBundle = createTerritoryRegions(THREE, scene, state.territories, cityPositions, config);
    const homeCity = getTerritory(state, state.selectedSource) || state.territories.find((c) => c.owner === PLAYER_FACTION);
    focusOnCity(homeCity);
    syncHud();
  }

  function saveGameToStorage() {
    try {
      window.localStorage.setItem('vtck_save_v1', JSON.stringify(state));
      showToast('Đã lưu tiến trình!', 'Bản đồ, quân số và tài nguyên đã được lưu an toàn.', 'win', '💾');
      setBottomStatus('💾 Đã lưu trận đấu vào bộ nhớ trình duyệt.');
    } catch {
      showToast('Lỗi lưu trận', 'Không thể ghi dữ liệu vào trình duyệt.', 'lose', '⚠️');
    }
  }

  function loadGameFromStorage() {
    try {
      const raw = window.localStorage.getItem('vtck_save_v1');
      if (!raw) {
        showToast('Chưa có bản lưu', 'Bạn chưa lưu trận đấu nào trước đó.', 'lose', '📂');
        return;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.territories)) return;
      Object.assign(state, parsed);
      setState(state);
      showToast('Đã tải trận đấu!', 'Khôi phục toàn bộ thành trì và đại quân thành công.', 'win', '📂');
      setBottomStatus('📂 Đã tải lại trận đấu đã lưu.');
    } catch {
      showToast('Lỗi tải trận', 'Dữ liệu lưu không hợp lệ.', 'lose', '⚠️');
    }
  }

  /* ============================================================================
- SỰ KIỆN NÚT BẤM HUD
- ========================================================================== */
  hud.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-act]');
    if (!btn) return;
    soundEngine.unlock();
    const act = btn.getAttribute('data-act');

    if (act === 'day-night') {
      if (dayNightMode === 'auto') {
        dayNightMode = 'night';
        btn.textContent = '🌙 Đêm';
        btn.classList.add('night');
      } else if (dayNightMode === 'night') {
        dayNightMode = 'day';
        btn.textContent = '☀️ Ngày';
        btn.classList.remove('night');
      } else {
        dayNightMode = 'auto';
        btn.textContent = '🌗 Tự động';
        btn.classList.remove('night');
      }
    } else if (act === 'home') {
      const cap = getTerritory(state, state.selectedSource) || state.territories.find((c) => c.owner === PLAYER_FACTION);
      if (cap) {
        const p = worldPosition(cap);
        targetPanX = p.x;
        targetPanZ = p.z;
        targetZoom = 15;
      }
    } else if (act === 'save') {
      saveGameToStorage();
    } else if (act === 'load') {
      loadGameFromStorage();
    } else if (act === 'save-layout') {
      if (onSaveLayout) {
        const layout = Object.fromEntries(state.territories.map((c) => [c.id, { x: c.x, y: c.y }]));
        onSaveLayout(layout);
      }
      showToast('Đã lưu bố cục bản đồ!', 'Vị trí các thành trì đã được cập nhật.', 'win', '✅');
    } else if (act === 'scoreboard') {
      renderScoreboard();
      hud.querySelector('[data-scoreboard]').classList.add('show');
    } else if (act === 'close-score') {
      hud.querySelector('[data-scoreboard]').classList.remove('show');
    } else if (act === 'gather-main') {
      gatherTroopsToCity(state.selectedSource);
    } else if (act === 'enter-main') {
      if (state.selectedSource) openCityInterior(state.selectedSource);
    } else if (act === 'close-modal') {
      closeCityModal();
    } else if (act === 'ml-gather') {
      if (modalCityId) gatherTroopsToCity(modalCityId);
    } else if (act === 'ml-enter') {
      if (modalCityId) openCityInterior(modalCityId);
    } else if (act === 'ml-upgrade') {
      if (!modalCityId) return;
      const res = upgradeCity(state, modalCityId);
      setBottomStatus(res.message);
      openCityModal(modalCityId);
    } else if (act === 'ml-scout') {
      const city = getTerritory(state, modalCityId);
      if (!city || state.gold < 25) return;
      state.gold -= 25;
      scoutedTimers.set(city.id, performance.now() + 90000);
      soundEngine.playScoutGallop();
      const msg = `👁️ Thám mã đã do thám ${city.name}: ${Math.floor(city.units)} quân đồn trú!`;
      setBottomStatus(msg);
      showToast('Do thám hoàn tất!', msg, 'win', '👁️');
      openCityModal(city.id);
    } else if (act === 'ml-attack') {
      if (!modalCityId) return;
      const target = getTerritory(state, modalCityId);
      const avail = getAttackAvailability(state, target);
      if (!avail.canAttack) {
        setBottomStatus('Chưa đủ điều kiện tấn công thành này.');
        return;
      }
      const source = getTerritory(state, avail.sourceId);
      const defense = Math.max(Math.floor((target.units + (target.guardUnits || 0)) * getAttackMultiplier(target.level, target.barracksLevel)), 70);
      const maxTroops = Math.max(1, Math.floor(source.units - 1));
      const minCaptureTroops = Math.ceil(defense / getAttackMultiplier(source.level, source.barracksLevel));
      closeCityModal();
      openDeploymentModal({
        sourceId: source.id,
        targetId: target.id,
        sourceName: source.name,
        targetName: target.name,
        maxTroops,
        minCaptureTroops,
        recommendedTroops: Math.min(maxTroops, minCaptureTroops),
        targetDefense: defense,
        unitClass: source.level >= 4 ? 'knights' : source.level >= 3 ? 'cavalry' : 'infantry'
      });
    } else if (act === 'guard-add' || act === 'in-guard-add') {
      const id = act === 'guard-add' ? modalCityId : interiorCityId;
      const res = assignCityGuard(state, id, 10);
      setBottomStatus(res.message);
      if (act === 'guard-add') openCityModal(id);
      else renderCityInterior();
    } else if (act === 'guard-sub' || act === 'in-guard-sub') {
      const id = act === 'guard-sub' ? modalCityId : interiorCityId;
      const res = assignCityGuard(state, id, -10);
      setBottomStatus(res.message);
      if (act === 'guard-sub') openCityModal(id);
      else renderCityInterior();
    } else if (act === 'exit-interior') {
      closeCityInterior();
    } else if (act === 'in-up-barracks') {
      const res = upgradeCityBuilding(state, interiorCityId, 'barracks');
      hud.querySelector('[data-in-status]').textContent = res.message;
      renderCityInterior();
    } else if (act === 'in-up-pasture') {
      const res = upgradeCityBuilding(state, interiorCityId, 'pasture');
      hud.querySelector('[data-in-status]').textContent = res.message;
      renderCityInterior();
    } else if (act === 'in-up-farm') {
      const city = getTerritory(state, interiorCityId);
      const nextTier = getFarmTierConfig(city?.farmLevel || 0);
      if (!city || !nextTier) return;
      if (state.gold < nextTier.gold || state.wood < nextTier.wood) {
        hud.querySelector('[data-in-status]').textContent = `Cần ${nextTier.gold} vàng và ${nextTier.wood} gỗ.`;
        return;
      }
      state.gold -= nextTier.gold;
      state.wood -= nextTier.wood;
      city.farmLevel = nextTier.level;
      hud.querySelector('[data-in-status]').textContent = `🌾 Trồng trọt ${city.name} đạt Cấp ${nextTier.level} (-${nextTier.timeReducePct}% thời gian, +${nextTier.yieldPct}% sản lượng)!`;
      renderCityInterior();
    } else if (act === 'supply-dec') {
      supplyQty = Math.max(1, supplyQty - 1);
      renderCityInterior();
    } else if (act === 'supply-inc') {
      supplyQty = Math.min(SUPPLY_TROOP_LIMIT, supplyQty + 1);
      renderCityInterior();
    } else if (act === 'supply-max') {
      supplyQty = SUPPLY_TROOP_LIMIT;
      renderCityInterior();
    } else if (act === 'gather-wood') {
      dispatchBalancedWorkers('wood');
    } else if (act === 'gather-food') {
      dispatchBalancedWorkers('food');
    } else if (act === 'gather-farm') {
      dispatchBalancedWorkers('farm');
    } else if (act === 'close-deploy') {
      closeDeploymentModal();
    } else if (act === 'dp-dec') {
      if (pendingAttack) updateDeploymentPreview((pendingAttack.selectedTroops || 1) - 5);
    } else if (act === 'dp-inc') {
      if (pendingAttack) updateDeploymentPreview((pendingAttack.selectedTroops || 1) + 5);
    } else if (act === 'dp-rec') {
      if (pendingAttack) updateDeploymentPreview(pendingAttack.recommendedTroops);
    } else if (act === 'dp-confirm') {
      if (!pendingAttack) return;
      const { sourceId, targetId, selectedTroops } = pendingAttack;
      closeDeploymentModal();
      const source = getTerritory(state, sourceId);
      const target = getTerritory(state, targetId);
      if (source && target && source.owner === PLAYER_FACTION && source.units > selectedTroops) {
        const sent = Math.min(selectedTroops, Math.floor(source.units - 1));
        source.units -= sent;
        source._prevUnits = source.units;
        const dist = Math.hypot(target.x - source.x, target.y - source.y);
        const march = {
          id: state.nextMarchId++,
          sourceId: source.id,
          targetId: target.id,
          factionId: PLAYER_FACTION,
          troops: sent,
          strength: Math.floor(sent * getAttackMultiplier(source.level, source.barracksLevel)),
          unitClass: getUnitClass(source.level),
          elapsed: 0,
          duration: getMarchDuration(sent, dist),
          selectionAtLaunch: source.id
        };
        state.marches.push(march);
        soundEngine.playMarchHorn();
        const msg = `⚔️ ${sent} quân từ ${source.name} đang tiến đánh ${target.name}!`;
        state.lastAction = { type: 'marching', marchId: march.id, message: msg };
        setBottomStatus(msg);
        if (onAction) onAction({ type: 'attack', sourceId, targetId, troops: sent });
      }
    } else if (act === 'abandon-capital') {
      hud.querySelector('[data-cap-confirm]').classList.add('show');
    } else if (act === 'cap-cancel') {
      hud.querySelector('[data-cap-confirm]').classList.remove('show');
    } else if (act === 'cap-confirm') {
      state.capitalProtected = false;
      hud.querySelector('[data-cap-confirm]').classList.remove('show');
      setBottomStatus('⚠️ Đã gỡ bảo hộ thành chính Vạn An!');
      syncHud();
    }
  });

  hud.addEventListener('input', (event) => {
    if (event.target.matches('[data-dp-slider]')) {
      updateDeploymentPreview(event.target.value);
    } else if (event.target.matches('[data-in-supply-slider]')) {
      supplyQty = Math.max(1, Math.min(SUPPLY_TROOP_LIMIT, Math.floor(Number(event.target.value) || 1)));
      hud.querySelector('[data-in-supply-val]').textContent = `${supplyQty}`;
    }
  });

  /* ============================================================================
- ĐIỀU KHIỂN CAMERA MƯỢT (CHUỘT, BÀN PHÍM WASD/MŨI TÊN & CẢM ỨNG 2 NGÓN)
- ========================================================================== */
  const startHomeCity = getTerritory(state, state.selectedSource) || state.territories.find((c) => c.owner === PLAYER_FACTION);
  const startHomePos = startHomeCity ? worldPosition(startHomeCity) : { x: 0, z: 0 };

  let panX = startHomePos.x;
  let panZ = startHomePos.z;
  let targetPanX = startHomePos.x;
  let targetPanZ = startHomePos.z;
  let zoom = 16;
  let targetZoom = 16;

  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.11);

  let isDragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let draggingCityId = null;
  let pinchStartDist = 0;
  let pinchStartZoom = 16;
  const pressedKeys = new Set();

  function screenToWorldGround(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return new THREE.Vector3(panX, -0.11, panZ);
    pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    const hit = new THREE.Vector3();
    raycaster.ray.intersectPlane(groundPlane, hit);
    return hit;
  }

  function pickCityAt(clientX, clientY) {
    const worldPt = screenToWorldGround(clientX, clientY);
    let nearest = null;
    let bestDist = 1.45;
    for (const city of state.territories) {
      const pos = cityPositions.get(city.id);
      if (!pos) continue;
      const d = Math.hypot(worldPt.x - pos.x, worldPt.z - pos.z);
      if (d < bestDist) {
        bestDist = d;
        nearest = city;
      }
    }
    return nearest;
  }

  const onWheel = (e) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.12 : 0.89;
    targetZoom = Math.max(7.5, Math.min(46, targetZoom * factor));
  };

  const onPointerDown = (e) => {
    soundEngine.unlock();
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    isDragging = true;
    dragMoved = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    renderer.domElement.style.cursor = 'grabbing';
    if (mode === 'edit') {
      const hitCity = pickCityAt(e.clientX, e.clientY);
      draggingCityId = hitCity ? hitCity.id : null;
    }
  };

  const onPointerMove = (e) => {
    if (!isDragging) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;

    if (Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) > 7) {
      dragMoved = true;
    }

    if (mode === 'edit' && draggingCityId && dragMoved) {
      const worldPt = screenToWorldGround(e.clientX, e.clientY);
      const city = getTerritory(state, draggingCityId);
      if (city) {
        const mapped = mapPosition({ x: worldPt.x, z: worldPt.z });
        city.x = Math.max(-1800, Math.min(1800, Math.round(mapped.x)));
        city.y = Math.max(-1800, Math.min(1800, Math.round(mapped.y)));
      }
      return;
    }

    const panSpeed = zoom * 0.0021;
    targetPanX = Math.max(-36, Math.min(36, targetPanX - dx * panSpeed));
    targetPanZ = Math.max(-36, Math.min(36, targetPanZ - dy * panSpeed));
  };

  const onPointerUp = (e) => {
    if (!isDragging) return;
    isDragging = false;
    renderer.domElement.style.cursor = 'grab';
    if (mode === 'edit' && draggingCityId && dragMoved) {
      draggingCityId = null;
      disposeTerritoryRegions(scene, regionBundle);
      regionBundle = createTerritoryRegions(THREE, scene, state.territories, cityPositions, config);
      scene.remove(routeDots);
      routeDots.geometry.dispose();
      routeDots = createRouteDots(THREE, scene, state.territories, cityPositions);
      return;
    }
    draggingCityId = null;
    if (!dragMoved) {
      const clickedCity = pickCityAt(e.clientX, e.clientY);
      if (clickedCity) openCityModal(clickedCity.id);
    }
  };

  const onTouchStart = (e) => {
    if (e.touches.length === 2) {
      isDragging = false;
      pinchStartDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      ) || 1;
      pinchStartZoom = targetZoom;
    }
  };

  const onTouchMove = (e) => {
    if (e.touches.length === 2 && pinchStartDist > 0) {
      e.preventDefault();
      const currentDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      ) || 1;
      const ratio = pinchStartDist / currentDist;
      targetZoom = Math.max(7.5, Math.min(46, pinchStartZoom * ratio));
    }
  };

  const onTouchEnd = () => {
    pinchStartDist = 0;
  };

  const onKeyDown = (e) => pressedKeys.add(e.code);
  const onKeyUp = (e) => pressedKeys.delete(e.code);

  const canvasEl = renderer.domElement;
  canvasEl.addEventListener('wheel', onWheel, { passive: false });
  canvasEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  canvasEl.addEventListener('touchstart', onTouchStart, { passive: true });
  canvasEl.addEventListener('touchmove', onTouchMove, { passive: false });
  canvasEl.addEventListener('touchend', onTouchEnd);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  function resize() {
    const w = Math.max(1, root.clientWidth || GAME_WIDTH);
    const h = Math.max(1, root.clientHeight || GAME_HEIGHT);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (resizeObserver && root instanceof Element) resizeObserver.observe(root);

  /* ============================================================================
- VÒNG LẶP RENDER TỰ ĐỘNG 60FPS + ĐỒNG BỘ EXTERNAL UPDATE
- ========================================================================== */
  let elapsedClock = 0;
  let lastExternalUpdateTime = 0;
  let rafId = 0;
  let destroyed = false;

  function renderFrame(safeDt) {
    elapsedClock += safeDt;

    const keySpeed = zoom * 0.95 * safeDt;
    if (pressedKeys.has('ArrowUp') || pressedKeys.has('KeyW')) targetPanZ = Math.max(-36, targetPanZ - keySpeed);
    if (pressedKeys.has('ArrowDown') || pressedKeys.has('KeyS')) targetPanZ = Math.min(36, targetPanZ + keySpeed);
    if (pressedKeys.has('ArrowLeft') || pressedKeys.has('KeyA')) targetPanX = Math.max(-36, targetPanX - keySpeed);
    if (pressedKeys.has('ArrowRight') || pressedKeys.has('KeyD')) targetPanX = Math.min(36, targetPanX + keySpeed);

    shallowLayer.position.y = -0.18 + Math.sin(elapsedClock * 1.4) * 0.012;

    if (toastTimer > 0) {
      toastTimer -= safeDt;
      if (toastTimer <= 0) hud.querySelector('[data-toast]').classList.remove('show');
    }

    const lerp = Math.min(1, safeDt * 14);
    panX += (targetPanX - panX) * lerp;
    panZ += (targetPanZ - panZ) * lerp;
    zoom += (targetZoom - zoom) * lerp;

    const closeFactor = Math.max(0, Math.min(1, (22 - zoom) / 14.5));
    const camY = zoom * (0.95 - closeFactor * 0.18);
    const camZOffset = zoom * (0.62 + closeFactor * 0.34);
    camera.position.set(panX, camY, panZ + camZOffset);
    camera.lookAt(panX, -0.1, panZ);

    const nightFactor = updateDayNightLighting(elapsedClock);
    livingProps.updateWind(elapsedClock, safeDt);
    syncCities(elapsedClock, nightFactor);
    syncMovingUnits(elapsedClock, safeDt);
    particleSystem.update(safeDt);
    syncHud();

    renderer.render(scene, camera);
  }

  function update(argA = 0.016, argB = undefined) {
    lastExternalUpdateTime = performance.now();
    let dt = 0.016;
    if (argA && typeof argA === 'object' && (Array.isArray(argA.territories) || Array.isArray(argA.cities))) {
      if (argA !== state) setState(argA);
      dt = argB !== undefined ? argB : 0.016;
    } else {
      dt = argA;
    }
    const safeDt = Math.min(0.11, Math.max(0, Number(dt) || 0.016));
    processCustomWorkerTeams(safeDt);
    enforceBalancedEconomyAndCaps(safeDt);
    renderFrame(safeDt);
  }

  let prevRafTime = performance.now();
  function internalLoop(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(internalLoop);
    const dt = Math.min(0.08, Math.max(0.001, (now - prevRafTime) / 1000));
    prevRafTime = now;
    if (now - lastExternalUpdateTime > 60) {
      renderFrame(dt);
    }
  }
  rafId = requestAnimationFrame(internalLoop);

  function destroy() {
    destroyed = true;
    if (rafId) cancelAnimationFrame(rafId);
    canvasEl.removeEventListener('wheel', onWheel);
    canvasEl.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    canvasEl.removeEventListener('touchstart', onTouchStart);
    canvasEl.removeEventListener('touchmove', onTouchMove);
    canvasEl.removeEventListener('touchend', onTouchEnd);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', resize);
    if (resizeObserver) resizeObserver.disconnect();

    particleSystem.dispose();
    livingProps.dispose();
    disposeTerritoryRegions(scene, regionBundle);
    terrainTex.dispose();
    renderer.dispose();
    if (canvasEl.parentNode) canvasEl.parentNode.removeChild(canvasEl);
    if (hud.parentNode) hud.parentNode.removeChild(hud);
    if (styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
  }

  syncHud();
  renderFrame(0.016);

  return {
    update,
    render: update,
    sync: update,
    tick: update,
    step: update,
    draw: update,
    resize,
    destroy,
    dispose: destroy,
    unmount: destroy,
    getState: () => state,
    setState,
    reset: setState,
    selectCity: openCityModal
  };
}

export const mountMapRenderer = createMapRenderer;
export const createWorldRenderer = createMapRenderer;
export const mountWorldMap = createMapRenderer;
export default createMapRenderer;
