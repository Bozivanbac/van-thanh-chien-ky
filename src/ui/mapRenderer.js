import {
  MAX_CITY_LEVEL,
  PLAYER_FACTION,
  BOT_FACTIONS,
  BOT_LABELS,
  STARTING_CITY_IDS,
  getFactionCount,
  getAttackAvailability,
  isProtectedCapital,
  getAttackMultiplier,
  getPlayerTroopCount,
  getFactionVP,
  getDefenseBonus,
  getUpgradeCost,
  getUpgradeWoodCost,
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
const GATHER_RADIUS_MAP_UNITS = 420;
const MIN_GARRISON_KEEP = 15;

/* ============================================================================
- CƠ CHẾ CÂN BẰNG KINH TẾ & GIỚI HẠN TRẦN QUÂN SỐ / VÀNG MỖI THÀNH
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

function getCityGoldIncomeRate(city) {
  const lvl = Math.max(1, Math.floor(city?.level || 1));
  return 1.2 + lvl * 0.45;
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
  player: '#1e90ff',
  bot_ember: '#f05442',
  bot_iris: '#b574f2',
  bot_azure: '#2cc9d6',
  bot_jade: '#52c459',
  bot_ash: '#e68a2e',
  bot_sand: '#e8cf4f',
  neutral: '#c6aa70'
};

/* ============================================================================
- CÂN ĐỐI NÂNG CẤP TRỒNG TRỌT CẤP 1 -> CẤP 10 (GIẢM TỐI ĐA 50% THỜI GIAN)
- ========================================================================== */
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
  const lvl = Math.max(0, Math.min(MAX_FARM_LEVEL, Math.floor(level || 0)));
  return Math.min(50, lvl * 5);
}

function getFarmBonusPercent(level) {
  return Math.max(0, Math.floor(level || 0)) * 10;
}

function getPastureBonusPercent(level) {
  return Math.max(0, Math.floor(level || 0)) * 10;
}

/* ============================================================================
- EPIC BATTLE & FANFARE SOUND ENGINE (WEB AUDIO API SYNTHESIZER)
- ========================================================================== */
function createBattleSoundEngine() {
  let ctx = null;
  let noiseBuffer = null;

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!noiseBuffer && ctx) {
      const length = Math.floor(ctx.sampleRate * 1.2);
      noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
    }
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

  function playSteelClash(time, intensity = 1) {
    const audio = ensureContext();
    if (!audio || !noiseBuffer) return;

    const freqs = [1480, 2340, 3560];
    freqs.forEach((f, idx) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      const detune = (Math.random() - 0.5) * 90;
      osc.frequency.setValueAtTime(f + detune, time);
      osc.frequency.exponentialRampToValueAtTime((f + detune) * 0.88, time + 0.26);

      const peak = (0.11 / (idx + 1)) * intensity;
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(peak, time + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.26);

      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(time);
      osc.stop(time + 0.28);
    });

    const src = audio.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2800, time);
    filter.Q.setValueAtTime(3.2, time);

    const nGain = audio.createGain();
    nGain.gain.setValueAtTime(0.24 * intensity, time);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(audio.destination);
    src.start(time);
    src.stop(time + 0.18);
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
    filter.frequency.linearRampToValueAtTime(520, time + duration);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.09);
    gain.gain.setValueAtTime(vol * 0.9, time + duration - 0.18);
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

  function playBattleClash() {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;
    playWarDrum(now, 88, 0.42, 0.45);
    playWarDrum(now + 0.14, 76, 0.45, 0.48);
    playSteelClash(now + 0.03, 1.15);
    playSteelClash(now + 0.17, 0.95);
    playSteelClash(now + 0.31, 1.1);
    playWarHorn(now + 0.05, 98, 0.55, 0.16);
  }

  function playMarchHorn() {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;
    playWarDrum(now, 92, 0.3, 0.35);
    playWarDrum(now + 0.16, 110, 0.32, 0.38);
    playWarHorn(now + 0.04, 130.81, 0.62, 0.2);
  }

  function playScoutGallop() {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;
    for (let i = 0; i < 4; i += 1) {
      playWarDrum(now + i * 0.09, 155 + (i % 2) * 25, 0.11, 0.22);
    }
  }

  function playVictoryFanfare() {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;
    const notes = [
      { freq: 261.63, t: 0, dur: 0.22, vol: 0.22 },
      { freq: 329.63, t: 0.16, dur: 0.22, vol: 0.23 },
      { freq: 392.00, t: 0.32, dur: 0.24, vol: 0.25 },
      { freq: 523.25, t: 0.50, dur: 0.85, vol: 0.30 }
    ];
    playWarDrum(now, 95, 0.4, 0.42);
    playWarDrum(now + 0.50, 85, 0.65, 0.52);

    for (const n of notes) {
      const osc = audio.createOscillator();
      const sub = audio.createOscillator();
      const filter = audio.createBiquadFilter();
      const gain = audio.createGain();

      osc.type = 'sawtooth';
      sub.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, now + n.t);
      sub.frequency.setValueAtTime(n.freq * 0.5, now + n.t);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1450, now + n.t);

      gain.gain.setValueAtTime(0.001, now + n.t);
      gain.gain.linearRampToValueAtTime(n.vol, now + n.t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.dur);

      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain);
      gain.connect(audio.destination);

      osc.start(now + n.t);
      sub.start(now + n.t);
      osc.stop(now + n.t + n.dur + 0.04);
      sub.stop(now + n.t + n.dur + 0.04);
    }
  }

  function playDefeatHorn() {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;
    playWarDrum(now, 74, 0.55, 0.45);
    playWarDrum(now + 0.42, 62, 0.75, 0.48);
    playWarHorn(now, 155.56, 0.42, 0.21);
    playWarHorn(now + 0.38, 130.81, 0.82, 0.24);
  }

  return {
    unlock: ensureContext,
    playBattleClash,
    playMarchHorn,
    playScoutGallop,
    playVictoryFanfare,
    playDefeatHorn
  };
}

function getBarracksSkinInfo(level) {
  const lvl = Math.max(1, Math.floor(level || 1));
  if (lvl >= 4) {
    return {
      tier: 4,
      name: 'Cấm Vệ Hoàng Kim',
      gear: 'Giáp vàng ròng · Mào lông đỏ · Thương thần',
      icon: '👑⚔️🛡️',
      armorHex: '#e6b84c',
      trimHex: '#fff0a6',
      weaponHex: '#ffe999',
      shieldHex: '#b91c1c',
      capeHex: '#991b1b',
      crestHex: '#ff4d2e',
      crest: true
    };
  }
  if (lvl === 3) {
    return {
      tier: 3,
      name: 'Kỵ Binh Thiết Giáp',
      gear: 'Giáp thép xanh · Mào chiến · Kích dài',
      icon: '🐎🛡️⚔️',
      armorHex: '#63b3ed',
      trimHex: '#dbeafe',
      weaponHex: '#e2e8f0',
      shieldHex: '#1e3a8a',
      capeHex: '#1d4ed8',
      crestHex: '#38bdf8',
      crest: true
    };
  }
  if (lvl === 2) {
    return {
      tier: 2,
      name: 'Bộ Binh Giáp Sắt',
      gear: 'Giáp sắt bạc · Mũ chiến · Giáo thép',
      icon: '🛡️🗡️',
      armorHex: '#cbd5e1',
      trimHex: '#f8fafc',
      weaponHex: '#f1f5f9',
      shieldHex: '#475569',
      capeHex: null,
      crestHex: null,
      crest: false
    };
  }
  return {
    tier: 1,
    name: 'Dân Binh Giáo Gỗ',
    gear: 'Áo vải · Giáo tre đầu đồng',
    icon: '⛺🛡️',
    armorHex: null,
    trimHex: '#a3895d',
    weaponHex: '#c5d1c9',
    shieldHex: '#7c5836',
    capeHex: null,
    crestHex: null,
    crest: false
  };
}

const HUD_CSS = `
  .vc-hud{position:absolute;inset:0;z-index:5;color:#f3f5e9;pointer-events:none;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
  .vc-top{position:absolute;top:calc(8px + env(safe-area-inset-top,0px));left:10px;right:10px;max-width:660px;margin:0 auto}
  .vc-headrow{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:5px;min-height:36px}
  .vc-title{flex:1;margin:0;text-align:left;padding-left:4px;font-size:clamp(14px,2.8vw,22px);line-height:1.1;letter-spacing:.6px;font-weight:900;color:#f4e3b2;text-shadow:0 2px 6px #0d151d;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vc-head-controls{display:flex;align-items:center;gap:5px;flex-shrink:0}
  .vc-mini-ctrl{height:34px;min-width:34px;padding:0 10px;border:1px solid #9bc8f4;border-radius:10px;background:#245f91;color:#f1f7ff;font:900 12px system-ui,sans-serif;letter-spacing:.2px;pointer-events:auto;cursor:pointer;touch-action:manipulation;display:inline-flex;align-items:center;justify-content:center;gap:4px}
  .vc-mini-ctrl.zoom{padding:0;width:34px;font-size:17px;border-color:rgba(213,190,132,.55);background:#1b2e3b}
  .vc-mini-ctrl:active{transform:translateY(1px);filter:brightness(1.15)}

  .vc-card{background:rgba(19,32,43,.95);border:1px solid rgba(213,190,132,.4)}
  .vc-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:4px}
  .vc-stat{min-height:40px;border:0;border-radius:9px;background:rgba(255,255,255,.06);display:flex;flex-direction:column;justify-content:center;align-items:center;color:inherit;font:inherit;padding:2px}
  .vc-score-button{pointer-events:auto;cursor:pointer;touch-action:manipulation}.vc-score-button:active{filter:brightness(1.25)}
  .vc-stat b{font-size:clamp(12px,2.2vw,16.5px);line-height:1.05;color:#fff5dc;white-space:nowrap}
  .vc-stat span{font-size:8.5px;letter-spacing:.4px;color:#aebdbe;text-transform:uppercase;font-weight:750;margin-top:2px;white-space:nowrap}
  .vc-stat.warn b{color:#ff9e94}
  .vc-resources{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:4px;padding:3px}
  .vc-resource{display:flex;align-items:center;justify-content:center;gap:5px;border-radius:8px;background:rgba(255,255,255,.06);min-height:26px;font-size:12px;font-weight:850;color:#fff3d3}
  .vc-resource em{font-style:normal;font-size:13px}
  .vc-map-legend{display:flex;justify-content:space-between;align-items:center;gap:6px;margin:3px 4px 0;color:#e2e9db;font-size:10px;font-weight:750}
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
    .vc-mini-ctrl{height:30px;min-width:30px;padding:0 8px;font-size:11px;border-radius:9px}
    .vc-mini-ctrl.zoom{width:30px;font-size:16px}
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
  return {
    x: gridX + 0.14 * gridZ + 0.38 * Math.sin(gridZ * 0.55 + gridX * 0.2) + 0.18 * Math.sin(gridX * 0.9),
    z: gridZ - 0.1 * gridX + 0.42 * Math.sin(gridX * 0.48 + gridZ * 0.22) + 0.15 * Math.cos(gridZ * 0.65)
  };
}

function worldPosition(point) {
  const gridX = (point.x - MAP_CENTER_X) / WORLD_SCALE;
  const gridZ = (point.y - MAP_CENTER_Y) / WORLD_SCALE;
  return warpCoordinates(gridX, gridZ);
}

function mapPosition(world) {
  let gridX = world.x;
  let gridZ = world.z;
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

function createSoftParticleTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 24;
  canvas.height = 24;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(12, 12, 1, 12, 12, 11);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.5, 'rgba(255, 248, 224, 0.55)');
  grad.addColorStop(1, 'rgba(255, 248, 224, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 24, 24);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRoundedLabel(THREE, width = 192, height = 64) {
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
  const x = canvasW - 19;
  const y = canvasH - 19;
  const attackable = markerType === 'attackable';
  const capital = markerType === 'capital';
  const ally = markerType === 'ally';
  context.save();
  context.beginPath();
  context.arc(x, y, 12, 0, Math.PI * 2);
  context.fillStyle = ally ? '#1e90ff' : attackable ? '#278b6b' : capital ? '#39729a' : '#874552';
  context.fill();
  context.strokeStyle = 'rgba(255,255,255,.9)';
  context.lineWidth = 1.8;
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
    context.lineWidth = 2.2;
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
  context.fillStyle = isAlly ? 'rgba(13, 39, 68, 0.95)' : 'rgba(17, 29, 38, 0.92)';
  context.beginPath();
  context.roundRect(2, 3, canvas.width - 4, canvas.height - 6, 13);
  context.fill();
  context.strokeStyle = tint;
  context.lineWidth = isAlly ? 4 : 3;
  context.stroke();
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = isAlly ? '#bfe3ff' : '#f4e7c5';
  context.font = 'bold 20px system-ui, sans-serif';
  context.fillText(title, canvas.width / 2, 22, canvas.width - 14);
  context.fillStyle = isAlly ? '#ffffff' : '#d6e4dc';
  context.font = 'bold 16px system-ui, sans-serif';
  const detailX = markerType ? (canvas.width - 24) / 2 : canvas.width / 2;
  const detailMaxW = markerType ? canvas.width - 42 : canvas.width - 14;
  context.fillText(detail, detailX, 45, detailMaxW);
  drawActionMarker(context, markerType, canvas.width, canvas.height);
  label.texture.needsUpdate = true;
}

function createContactShadow(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(24, 24, 2, 24, 24, 23);
  gradient.addColorStop(0, 'rgba(14,22,12,0.68)');
  gradient.addColorStop(0.55, 'rgba(24,36,18,0.34)');
  gradient.addColorStop(1, 'rgba(24,36,18,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 48, 48);
  const texture = new THREE.CanvasTexture(canvas);
  const geometry = new THREE.CircleGeometry(1, 14);
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide });
  return { geometry, material, texture };
}

function createFortressGroundBlend(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(24, 24, 5, 24, 24, 23);
  grad.addColorStop(0, 'rgba(134, 114, 78, 0.92)');
  grad.addColorStop(0.5, 'rgba(98, 114, 66, 0.75)');
  grad.addColorStop(0.8, 'rgba(78, 106, 56, 0.35)');
  grad.addColorStop(1, 'rgba(78, 106, 56, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 48, 48);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
}

function createFallbackTerrainTexture(THREE, territories) {
  const size = 512;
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
    0.55 * noise2D(x, y)
    + 0.30 * noise2D(x * 2.1, y * 2.1)
    + 0.15 * noise2D(x * 4.3, y * 4.3)
  );

  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x / size) * 9.5;
      const ny = (y / size) * 9.5;
      const elevation = fbm(nx, ny);
      const patch = noise2D(nx * 3.4 + 11.2, ny * 3.4 - 4.7);
      const t = Math.max(0, Math.min(1, elevation * 0.72 + patch * 0.28));

      let r; let g; let b;
      if (t < 0.36) {
        const k = t / 0.36;
        r = 72 + (104 - 72) * k;
        g = 108 + (138 - 108) * k;
        b = 48 + (58 - 48) * k;
      } else if (t < 0.72) {
        const k = (t - 0.36) / 0.36;
        r = 104 + (146 - 104) * k;
        g = 138 + (162 - 138) * k;
        b = 58 + (76 - 58) * k;
      } else {
        const k = (t - 0.72) / 0.28;
        r = 146 + (168 - 146) * k;
        g = 162 + (172 - 162) * k;
        b = 76 + (102 - 76) * k;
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

  const cityPoints = new Map();
  for (const city of territories) {
    cityPoints.set(city.id, toTex(worldPosition(city)));
  }

  for (const pt of cityPoints.values()) {
    const rocky = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, 10);
    rocky.addColorStop(0, 'rgba(136, 134, 114, 0.85)');
    rocky.addColorStop(0.55, 'rgba(148, 144, 112, 0.55)');
    rocky.addColorStop(1, 'rgba(148, 144, 112, 0)');
    ctx.fillStyle = rocky;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const city of territories) {
    const from = cityPoints.get(city.id);
    if (!from) continue;
    for (const neighborId of city.neighbors) {
      if (neighborId <= city.id) continue;
      const to = cityPoints.get(neighborId);
      if (!to) continue;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dist = Math.hypot(dx, dy) || 1;
      const bend = (((city.id * 17 + neighborId * 31) % 2 === 0) ? 1 : -1) * Math.min(8, dist * 0.18);
      const ctrlX = (from.x + to.x) * 0.5 + (-dy / dist) * bend;
      const ctrlY = (from.y + to.y) * 0.5 + (dx / dist) * bend;

      ctx.strokeStyle = 'rgba(122, 112, 72, 0.48)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, to.x, to.y);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(206, 194, 138, 0.78)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, to.x, to.y);
      ctx.stroke();
    }
  }

  const isNearCity = (px, py, minDist = 10) => {
    for (const pt of cityPoints.values()) {
      if (Math.hypot(px - pt.x, py - pt.y) < minDist) return true;
    }
    return false;
  };

  for (let i = 0; i < 1100; i += 1) {
    const px = hash(i * 1.13, 3.7) * size;
    const py = hash(7.9, i * 1.71) * size;
    if (isNearCity(px, py, 10)) continue;

    const forestDensity = fbm((px / size) * 11 + 4.2, (py / size) * 11 - 2.8);
    if (forestDensity < 0.46) continue;

    const treeR = 1.4 + hash(i, 9.1) * 2.0;
    ctx.fillStyle = forestDensity > 0.62 ? '#294d25' : '#386330';
    ctx.beginPath();
    ctx.arc(px, py, treeR, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createIslandLayer(THREE, scene, options) {
  const { radiusX, radiusZ, y, phase = 0, material, centerX = 0, centerZ = 0 } = options;
  const shape = new THREE.Shape();
  const steps = 64;
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const ripple = 1 + 0.035 * Math.sin(angle * 3 + phase) + 0.025 * Math.cos(angle * 7 - phase) + 0.012 * Math.sin(angle * 11 + phase * 2);
    const x = centerX + Math.cos(angle) * radiusX * ripple;
    const z = centerZ + Math.sin(angle) * radiusZ * ripple;
    const px = x;
    const py = -z;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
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
  scene.add(island);
  return island;
}

function createLake(THREE, scene, centerX, centerZ, radiusX, radiusZ, sandMaterial, waterMaterial) {
  const shore = new THREE.Mesh(new THREE.CircleGeometry(1, 20), sandMaterial);
  shore.rotation.x = -Math.PI / 2;
  shore.position.set(centerX, -0.065, centerZ);
  shore.scale.set(radiusX + 0.16, radiusZ + 0.16, 1);
  scene.add(shore);
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 20), waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.set(centerX, -0.04, centerZ);
  water.scale.set(radiusX, radiusZ, 1);
  scene.add(water);
}

function createRouteDots(THREE, scene, territories, positions) {
  const dots = [];
  for (const city of territories) {
    const from = positions.get(city.id);
    for (const neighborId of city.neighbors) {
      const other = territories.find((entry) => entry.id === neighborId);
      if (!other || other.id <= city.id) continue;
      const to = positions.get(other.id);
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
          0.075,
          from.z + dz * t + perpendicularZ * curve
        ));
      }
    }
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(dots);
  const material = new THREE.PointsMaterial({ color: '#806b4c', size: 0.075, sizeAttenuation: true, transparent: true, opacity: 0.42, depthWrite: false });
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
  if (owner === PLAYER_FACTION) return 0.24;
  if (owner === 'neutral') return 0.02;
  return 0.14;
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
    let polygon = islandPolygon.map((point) => ({ ...point }));
    for (const otherCity of territories) {
      if (otherCity.id === city.id) continue;
      polygon = clipRegionToBisector(polygon, center, positions.get(otherCity.id));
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
    fill.position.y = city.owner === PLAYER_FACTION ? -0.068 : -0.075;
    fill.renderOrder = city.owner === PLAYER_FACTION ? 2 : 1;
    fill.visible = city.owner !== 'neutral';
    scene.add(fill);

    const colorStartIndex = borderColors.length;
    tempColor.set(tint);
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      borderPositions.push(a.x, -0.022, a.z, b.x, -0.022, b.z);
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
      opacity: 0.78,
      depthWrite: false
    })
  );
  borderMesh.renderOrder = 4;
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
  region.fill.position.y = owner === PLAYER_FACTION ? -0.068 : -0.075;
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
  return {
    stone: new THREE.MeshStandardMaterial({ color: '#c4bfa6', roughness: 0.88, metalness: 0.05 }),
    shadowStone: new THREE.MeshStandardMaterial({ color: '#7a7564', roughness: 0.96 }),
    earthMound: new THREE.MeshStandardMaterial({ color: '#6b7b4c', roughness: 0.98 }),
    wood: new THREE.MeshStandardMaterial({ color: '#987047', roughness: 0.86 }),
    darkWood: new THREE.MeshStandardMaterial({ color: '#5b422f', roughness: 0.9 }),
    roofBasic: new THREE.MeshStandardMaterial({ color: '#765844', roughness: 0.72, metalness: 0.06 }),
    roofRoyal: new THREE.MeshStandardMaterial({ color: '#c89a4c', roughness: 0.72, metalness: 0.35 }),
    gold: new THREE.MeshStandardMaterial({ color: '#f0c465', roughness: 0.32, metalness: 0.72 }),
    torchMaterial: new THREE.MeshStandardMaterial({ color: '#ffcb57', emissive: '#ff6d24', emissiveIntensity: 1.9, roughness: 0.3 })
  };
}

function createFortress(THREE, owner, config, level = 1, sharedFortMats, factionFlagMaterial) {
  const group = new THREE.Group();
  const { stone, shadowStone, earthMound, wood, darkWood, gold, torchMaterial } = sharedFortMats;
  const roof = level >= 5 ? sharedFortMats.roofRoyal : sharedFortMats.roofBasic;
  const flag = factionFlagMaterial;
  const body = new THREE.Group();
  const flagCloths = [];
  const torches = [];
  group.add(body);

  const addMesh = (parent, geometry, material, x, y, z, rotationY = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotationY;
    parent.add(mesh);
    return mesh;
  };
  const addBanner = (parent, x, y, z, width = 0.26, height = 0.16) => {
    addMesh(parent, new THREE.CylinderGeometry(0.014, 0.021, height * 2.1, 5), shadowStone, x, y, z);
    const cloth = addMesh(parent, new THREE.PlaneGeometry(width, height), flag, x + width * 0.34, y + height * 0.63, z);
    cloth.userData.wavePhase = x * 3 + z * 2;
    flagCloths.push(cloth);
  };
  const addTower = (parent, x, z, height, capMaterial = roof, flagged = false) => {
    const tower = addMesh(parent, new THREE.CylinderGeometry(0.135, 0.17, height, 6), stone, x, 0.18 + height / 2, z);
    tower.rotation.y = Math.PI / 8;
    const capHeight = Math.max(0.22, height * 0.42);
    addMesh(parent, new THREE.ConeGeometry(0.205, capHeight, 6), capMaterial, x, 0.18 + height + capHeight / 2 - 0.02, z);
    if (flagged) addBanner(parent, x + 0.13, 0.18 + height + capHeight + 0.12, z, 0.24, 0.14);
  };

  const foundation = new THREE.Group();
  body.add(foundation);
  addMesh(foundation, new THREE.CylinderGeometry(0.76, 0.96, 0.08, 10), earthMound, 0, 0.03, 0);
  addMesh(foundation, new THREE.CylinderGeometry(0.62, 0.78, 0.09, 8), shadowStone, 0, 0.065, 0);
  mergeStaticMeshes(THREE, foundation, new Set());

  const barracks = new THREE.Group();
  body.add(barracks);
  if (level >= 2) {
    barracks.position.set(-0.31, 0, 0.25);
    barracks.scale.setScalar(0.68);
  }
  addMesh(barracks, new THREE.BoxGeometry(0.76, 0.13, 0.66), shadowStone, 0, 0.12, 0);
  addMesh(barracks, new THREE.BoxGeometry(0.55, 0.4, 0.48), wood, 0, 0.38, 0);
  addMesh(barracks, new THREE.ConeGeometry(0.48, 0.32, 4), darkWood, 0, 0.74, 0, Math.PI / 4);
  addMesh(barracks, new THREE.BoxGeometry(0.12, 0.19, 0.035), darkWood, 0, 0.25, 0.254);
  addBanner(barracks, 0.35, 0.74, -0.12, 0.24, 0.15);
  const barracksTorch = addMesh(barracks, new THREE.SphereGeometry(0.055, 5, 4), torchMaterial, 0.32, 0.36, 0.29);
  torches.push(barracksTorch);
  mergeStaticMeshes(THREE, barracks, new Set([...flagCloths, ...torches]));

  if (level >= 2) {
    const keep = new THREE.Group();
    body.add(keep);
    addMesh(keep, new THREE.BoxGeometry(0.64, 0.18, 0.68), shadowStone, 0.16, 0.18, -0.12);
    addMesh(keep, new THREE.BoxGeometry(0.48, 0.82, 0.48), stone, 0.16, 0.66, -0.12);
    addMesh(keep, new THREE.ConeGeometry(0.39, 0.34, 4), roof, 0.16, 1.24, -0.12, Math.PI / 4);
    addBanner(keep, 0.43, 1.16, -0.24, 0.25, 0.16);
    mergeStaticMeshes(THREE, keep, new Set(flagCloths));
  }

  if (level >= 3) {
    const walls = new THREE.Group();
    body.add(walls);
    const wallPieces = [
      [new THREE.BoxGeometry(1.05, 0.28, 0.13), 0, 0.37, -0.58],
      [new THREE.BoxGeometry(0.8, 0.28, 0.13), -0.13, 0.37, 0.58],
      [new THREE.BoxGeometry(0.13, 0.28, 1.03), -0.58, 0.37, 0],
      [new THREE.BoxGeometry(0.13, 0.28, 1.03), 0.58, 0.37, 0]
    ];
    for (const [geometry, x, y, z] of wallPieces) addMesh(walls, geometry, stone, x, y, z);
    for (const x of [-0.58, 0.58]) {
      for (const z of [-0.58, 0.58]) {
        addTower(walls, x, z, 0.65, roof, x === 0.58 && z === -0.58);
      }
    }
    mergeStaticMeshes(THREE, walls, new Set(flagCloths));
  }

  if (level >= 4) {
    const highKeep = new THREE.Group();
    body.add(highKeep);
    addMesh(highKeep, new THREE.BoxGeometry(0.54, 0.16, 0.56), shadowStone, 0, 0.3, -0.08);
    addMesh(highKeep, new THREE.BoxGeometry(0.4, 1.08, 0.4), stone, 0, 0.86, -0.08);
    addMesh(highKeep, new THREE.ConeGeometry(0.37, 0.38, 4), roof, 0, 1.59, -0.08, Math.PI / 4);
    addBanner(highKeep, 0.24, 1.65, -0.08, 0.28, 0.17);
    mergeStaticMeshes(THREE, highKeep, new Set(flagCloths));
  }

  if (level >= 5) {
    const royalAccents = new THREE.Group();
    body.add(royalAccents);
    for (const [x, z] of [[-0.58, -0.58], [0.58, 0.58]]) addTower(royalAccents, x, z, 0.91, roof, true);
    addMesh(royalAccents, new THREE.ConeGeometry(0.1, 0.28, 5), gold, 0, 1.92, -0.08);
    addMesh(royalAccents, new THREE.SphereGeometry(0.07, 5, 4), gold, 0, 2.08, -0.08);
    mergeStaticMeshes(THREE, royalAccents, new Set(flagCloths));
  }

  group.userData.body = body;
  group.userData.flagCloths = flagCloths;
  group.userData.torches = torches;
  return group;
}

function disposeObjectTree(root, sharedMaterialsSet = null) {
  const geometries = new Set();
  const materials = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    const assigned = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
    for (const material of assigned) {
      if (!sharedMaterialsSet || !sharedMaterialsSet.has(material)) {
        materials.add(material);
      }
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

function createTree(THREE, materials) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 0.58, 5), materials.trunk);
  trunk.position.y = 0.31;
  tree.add(trunk);
  const lower = new THREE.Mesh(new THREE.ConeGeometry(0.43, 0.75, 5), materials.leaves);
  lower.position.y = 0.77;
  tree.add(lower);
  const upper = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.64, 5), materials.leavesLight);
  upper.position.y = 1.18;
  tree.add(upper);
  return tree;
}

function createDeer(THREE, materials) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.27, 6, 5), materials.animal);
  body.scale.set(1.35, 0.72, 0.74);
  body.position.y = 0.48;
  group.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 0.38, 5), materials.animal);
  neck.position.set(0.25, 0.66, 0);
  neck.rotation.z = -0.38;
  group.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 5, 4), materials.animalLight);
  head.position.set(0.39, 0.82, 0);
  group.add(head);
  return group;
}

function createFarmField(THREE, materials) {
  const field = new THREE.Group();
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.7, 10), new THREE.MeshStandardMaterial({ color: '#765b3d', roughness: 1 }));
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
  field.userData.crops = [stem, leaf];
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
  soldier.userData.leftArm = leftArmGroup;
  soldier.userData.rightArm = rightArmGroup;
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
  horse.userData.tail = tail;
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
          <button class="vc-mini-ctrl zoom" type="button" data-action="zoom-out" aria-label="Thu nhỏ bản đồ">−</button>
          <button class="vc-mini-ctrl zoom" type="button" data-action="zoom-in" aria-label="Phóng to bản đồ">+</button>
          <button class="vc-mini-ctrl" type="button" data-action="home" aria-label="Trở về thành chính">⌂<span class="vc-home-label"> THÀNH CHÍNH</span></button>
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
        <span class="vc-upkeep-pill" data-field="upkeepInfo">Nuôi quân: Miễn phí (≤100)</span>
        <div class="vc-legend-dots"><span><b class="ally">▲</b> Ta</span><span><b class="ready">⚔</b> Đánh</span><span><b class="blocked">🔒</b> Khóa</span><span><b class="capital">🛡</b> Thủ đô</span></div>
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
          <div class="vc-status" data-field="status">Ấn vào thành để xem thông tin, gom quân hoặc tấn công.</div>
        </div>
        <div class="vc-bottom-btns">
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
            <small data-field="modalGuardSmall">+0 ngoài thành</small>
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
            <b>🏰 VÀO THẾ GIỚI NỘI THÀNH</b>
            <span>Nâng trần lính & kho vàng · Trồng trọt (C1-10) · Tìm vật tư</span>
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
              <small data-field="plotExpedition">Phí: 2V + 1🍖 / lính xuất quân</small>
            </div>
          </div>
        </div>
      </div>

      <div class="vc-city-buildings">
        <div class="vc-building-card">
          <span class="icon" data-field="barracksIcon">🛡️</span>
          <b>TRẠI LÍNH · <span data-field="barracksLevel">Cấp 1</span></b>
          <span class="vc-building-bonus" data-field="barracksBonusBadge">Trần: 120 lính</span>
          <small data-field="barracksEffect">+35 trần lính & đổi giáp binh chủng</small>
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
          <b>📦 ĐIỀU LÍNH ĐI TÌM VẬT TƯ (Phí: 2V + 1🍖/lính)</b>
          <span data-field="supplyQuotaBadge">Đang điều động: 0 / ${SUPPLY_TROOP_LIMIT} lính</span>
        </div>

        <div class="vc-supply-qty-box">
          <div class="vc-supply-qty-top">
            <span class="vc-supply-qty-label" data-field="supplyCostLabel">Phái 5 lính (Tốn 10V + 5🍖):</span>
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

    <div class="vc-victory"><div class="vc-victorycard"><b>THỐNG NHẤT VẠN THÀNH!</b><span>Các lãnh chúa đã thất thủ.</span></div></div>
    <div class="vc-scoreboard"><div class="vc-scorecard"><div class="vc-scorehead"><span>BẢNG XẾP HẠNG VP</span><button class="vc-scoreclose" type="button" data-action="close-scoreboard">ĐÓNG</button></div><div data-field="rankings"></div></div></div>
    <div class="vc-deployment"><div class="vc-deploy-card" role="dialog" aria-modal="true" aria-labelledby="vc-deploy-title">
      <div class="vc-deploy-head"><div><div class="vc-deploy-kicker">LỆNH XUẤT CHINH</div><h2 class="vc-deploy-title" id="vc-deploy-title" data-field="deployTitle">CHỌN MỤC TIÊU</h2></div><button class="vc-deploy-close" type="button" data-action="deploy-close" aria-label="Đóng">×</button></div>
      <div class="vc-deploy-meta" data-field="deployMeta"></div>
      <div class="vc-deploy-count-row"><button class="vc-deploy-adjust" type="button" data-action="troop-minus" aria-label="Giảm quân">−</button><div><strong class="vc-deploy-count" data-field="deployCount">1</strong><span class="vc-deploy-count-label">QUÂN SẼ ĐI</span></div><button class="vc-deploy-adjust" type="button" data-action="troop-plus" aria-label="Tăng quân">+</button></div>
      <input class="vc-deploy-slider" type="range" min="1" max="1" step="1" value="1" data-action="troop-slider" aria-label="Chọn số quân điều động">
      <div class="vc-deploy-limits"><span>1 quân</span><span data-field="deployMax">1 tối đa</span></div>
      <div class="vc-deploy-strength"><span data-field="deployStrength">LỰC ĐÁNH · PHÒNG THỦ</span><button class="vc-deploy-recommended" type="button" data-action="troop-recommended">ĐỦ ĐỂ CHIẾM</button></div>
      <div class="vc-deploy-meta" data-field="deployAdvice"></div>
      <div class="vc-deploy-actions"><button class="vc-deploy-action" type="button" data-action="deploy-cancel">HỦY</button><button class="vc-deploy-action confirm" type="button" data-action="deploy-confirm">ĐIỀU QUÂN</button></div>
    </div></div>
    <div class="vc-capital-confirm"><div class="vc-capital-card" role="dialog" aria-modal="true" aria-labelledby="vc-capital-title"><div class="vc-capital-icon">🛡️</div><h2 class="vc-capital-title" id="vc-capital-title">BỎ BẢO HỘ THÀNH CHÍNH?</h2><p class="vc-capital-copy">Sau khi xác nhận, các phe địch có thể đánh chiếm thủ đô. Quyết định này không thể hoàn tác trong ván đấu.</p><div class="vc-capital-buttons"><button type="button" data-action="capital-cancel">GIỮ BẢO HỘ</button><button class="danger" type="button" data-action="capital-confirm">BỎ BẢO HỘ</button></div></div></div>
  `;
  root.appendChild(hud);
  const field = (name) => hud.querySelector(`[data-field="${name}"]`);
  return {
    root: hud,
    fields: {
      cities: field('cities'), armyStatBox: field('armyStatBox'), army: field('army'), vp: field('vp'),
      goldStatBox: field('goldStatBox'), gold: field('gold'), wood: field('wood'),
      food: field('food'), workers: field('workers'), upkeepInfo: field('upkeepInfo'),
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
      deployTitle: field('deployTitle'), deployMeta: field('deployMeta'), deployCount: field('deployCount'),
      deployMax: field('deployMax'), deployStrength: field('deployStrength'), deployStrengthPanel: hud.querySelector('.vc-deploy-strength'), deployAdvice: field('deployAdvice')
    },
    buttons: {
      home: hud.querySelector('[data-action="home"]'),
      zoomIn: hud.querySelector('[data-action="zoom-in"]'),
      zoomOut: hud.querySelector('[data-action="zoom-out"]'),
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
    capitalConfirm: hud.querySelector('.vc-capital-confirm')
  };
}

export function createMapRenderer(root, state, config, mode) {
  const THREE = window.THREE;
  if (!THREE) throw new Error('Three.js is unavailable; cannot create the 3D campaign map.');

  const style = addStyle(root);
  const soundEngine = createBattleSoundEngine();
  const unlockAudio = () => soundEngine.unlock();
  root.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  const canvasRenderer = new THREE.WebGLRenderer({
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false
  });
  canvasRenderer.setPixelRatio(1);
  canvasRenderer.setSize(root.clientWidth || GAME_WIDTH, root.clientHeight || GAME_HEIGHT, false);
  canvasRenderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasRenderer.shadowMap.enabled = false;

  canvasRenderer.domElement.setAttribute('aria-label', 'Bản đồ chiến trường 3D');
  canvasRenderer.domElement.tabIndex = 0;
  canvasRenderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none;';
  root.appendChild(canvasRenderer.domElement);
  const canvas = canvasRenderer.domElement;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#245675');
  const camera = new THREE.OrthographicCamera(-8.58, 8.58, 15.25, -15.25, 0.1, 130);
  camera.position.set(0, 25, 11);
  const cameraTarget = new THREE.Vector3(0, 0, 0);
  camera.lookAt(cameraTarget);

  scene.add(new THREE.HemisphereLight('#fff6e5', '#2d4536', 1.65));
  const sun = new THREE.DirectionalLight('#ffe4b8', 2.1);
  sun.position.set(-14, 24, 15);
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
        flag: new THREE.MeshStandardMaterial({ color: tint, side: THREE.DoubleSide, roughness: 0.65 }),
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

  const oceanMaterial = new THREE.MeshBasicMaterial({ color: '#215475' });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(210, 210), oceanMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.32;
  scene.add(ground);

  const beachMaterial = new THREE.MeshBasicMaterial({ color: '#e6d093' });
  const fallbackTerrain = createFallbackTerrainTexture(THREE, state.territories);
  const grassMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', map: fallbackTerrain });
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
  createIslandLayer(THREE, scene, { radiusX: 40.4, radiusZ: 40.2, y: -0.19, phase: 0.3, material: beachMaterial });
  createIslandLayer(THREE, scene, { radiusX: 40.1, radiusZ: 39.9, y: -0.13, phase: 0.3, material: grassMaterial });

  const lakeSand = new THREE.MeshBasicMaterial({ color: '#d6c487', side: THREE.DoubleSide });
  const lakeWater = new THREE.MeshBasicMaterial({ color: '#3388ab' });
  createLake(THREE, scene, 0.8, -24.2, 2.2, 0.82, lakeSand, lakeWater);
  createLake(THREE, scene, -24.0, -0.1, 0.78, 1.9, lakeSand, lakeWater);
  createLake(THREE, scene, 24.0, 1.1, 0.78, 1.85, lakeSand, lakeWater);
  createLake(THREE, scene, -0.8, 24.2, 2.05, 0.78, lakeSand, lakeWater);
  createLake(THREE, scene, -1.5, -1.5, 0.48, 0.48, lakeSand, lakeWater);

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

  function buildCitySquads(factionId, barracksLevel) {
    const fMats = getFactionMats(factionId);
    const squadMats = { ...materials, soldierBody: fMats.body, helmet: fMats.helmet };
    const garrison = new THREE.Group();
    for (const [x, z] of [[-0.36, 0.54], [0.36, 0.54]]) {
      const soldier = createSoldier(THREE, squadMats, 'spear', barracksLevel, unitGeo, sharedSkinMats);
      soldier.scale.setScalar(0.84);
      soldier.position.set(x, -0.125, z);
      garrison.add(soldier);
    }

    const guardGroup = new THREE.Group();
    for (const [x, z] of [[-0.72, -0.52], [0.72, 0.52], [-0.72, 0.52], [0.72, -0.52]]) {
      const guard = createSoldier(THREE, squadMats, 'spear', barracksLevel, unitGeo, sharedSkinMats);
      guard.scale.setScalar(0.75);
      guard.position.set(x, -0.125, z);
      guard.rotation.y = Math.atan2(x, z);
      guardGroup.add(guard);
    }
    return { garrison, guardGroup };
  }

  const contactShadow = createContactShadow(THREE);
  const groundBlendMaterial = createFortressGroundBlend(THREE);
  const groundBlendGeo = new THREE.CircleGeometry(1.38, 16);
  const tileGeo = new THREE.CircleGeometry(0.88, 16);
  const pickZoneGeo = new THREE.CircleGeometry(0.98, 12);
  const pickZoneMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  const edgeRingGeo = new THREE.RingGeometry(0.76, 0.90, 18);
  const guardRingGeo = new THREE.RingGeometry(0.92, 1.04, 20);
  const guardRingMat = new THREE.MeshBasicMaterial({ color: '#b7e586', transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false });
  const selectRingGeo = new THREE.TorusGeometry(1.04, 0.055, 5, 22);

  const tileMeshes = [];
  const cityVisuals = new Map();
  for (const city of state.territories) {
    const position = worldPosition(city);
    const group = new THREE.Group();
    group.position.set(position.x, 0, position.z);
    scene.add(group);

    const groundBlend = new THREE.Mesh(groundBlendGeo, groundBlendMaterial);
    groundBlend.rotation.x = -Math.PI / 2;
    groundBlend.position.y = -0.118;
    group.add(groundBlend);

    const cityShadow = new THREE.Mesh(contactShadow.geometry, contactShadow.material);
    cityShadow.rotation.x = -Math.PI / 2;
    cityShadow.position.y = -0.112;
    cityShadow.scale.set(1.72, 1.48, 1);
    group.add(cityShadow);

    const isAlly = city.owner === PLAYER_FACTION;
    const tileTint = ownerColor(city.owner, config);
    const tile = new THREE.Mesh(
      tileGeo,
      new THREE.MeshBasicMaterial({ color: tileTint, transparent: true, opacity: isAlly ? 0.36 : 0.22, side: THREE.DoubleSide, depthWrite: false })
    );
    tile.rotation.x = -Math.PI / 2;
    tile.position.y = -0.055;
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
    edgeRing.position.y = -0.048;
    group.add(edgeRing);

    const fMats = getFactionMats(city.owner);
    const fortress = createFortress(THREE, city.owner, config, city.level, sharedFortMats, fMats.flag);
    fortress.position.y = -0.112;
    group.add(fortress);

    const initialBarracksLvl = city.barracksLevel || 1;
    const { garrison, guardGroup } = buildCitySquads(city.owner, initialBarracksLvl);
    group.add(garrison);
    guardGroup.visible = false;
    group.add(guardGroup);

    const guardRing = new THREE.Mesh(guardRingGeo, guardRingMat);
    guardRing.rotation.x = -Math.PI / 2;
    guardRing.position.y = -0.035;
    guardRing.visible = false;
    group.add(guardRing);

    const ring = new THREE.Mesh(
      selectRingGeo,
      new THREE.MeshBasicMaterial({ color: '#f3d27d', transparent: true, opacity: 0.92 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.005;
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
  let lastProcessedScoutMsg = '';

  let viewHeight = 22;
  const MIN_VIEW_HEIGHT = 11;
  const MAX_VIEW_HEIGHT = 44;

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
      targetCity = state.territories.find((c) => c.id === state.selectedSource && c.owner === PLAYER_FACTION)
        || state.territories.find((c) => c.owner === PLAYER_FACTION);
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

    if (!Array.isArray(state.marches)) state.marches = [];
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
    const availableInCity = Math.max(0, Math.floor(city.units) - 5);
    const affordableByGold = Math.floor(state.gold / 2);
    const affordableByFood = Math.floor(state.food / 1);
    return Math.max(0, Math.min(remainingQuota, availableInCity, affordableByGold, affordableByFood));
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
      return Math.max(2, Math.round(troopCount * 2.8 * (1 + getFarmBonusPercent(fLvl) / 100)));
    }
    if (resourceType === 'food') {
      return Math.max(2, Math.round(troopCount * 3.2 * (1 + getPastureBonusPercent(pLvl) / 100)));
    }
    return Math.max(2, Math.round(troopCount * 3.0 * (1 + (getFarmBonusPercent(fLvl) + getPastureBonusPercent(pLvl)) / 100)));
  }

  function dispatchCustomSupplyTeam(cityId, resourceType) {
    if (mode !== 'play' || state.winner) return false;
    const city = state.territories.find((c) => c.id === cityId && c.owner === PLAYER_FACTION);
    if (!city) return false;

    const maxCanSend = getMaxDispatchableSupplyTroops(city);
    if (maxCanSend <= 0) {
      state.lastAction = {
        territoryId: city.id,
        message: 'Không đủ quân dự bị (>5), hạn mức 60 lính, hoặc thiếu phí xuất quân (2V + 1🍖/lính).'
      };
      lastInteriorKey = '';
      syncCityInterior();
      return false;
    }

    const troopsToSend = clampDesiredSupplyTroops(city);
    const goldCost = troopsToSend * 2;
    const foodCost = troopsToSend * 1;
    if (state.gold < goldCost || state.food < foodCost) return false;

    const matchingSites = state.resourceSites.filter((s) => s.type === resourceType && (s.stock || 0) >= 5);
    const candidateSites = matchingSites.length > 0
      ? matchingSites
      : state.resourceSites.filter((s) => s.type === resourceType);

    if (candidateSites.length === 0) {
      state.lastAction = {
        territoryId: city.id,
        message: 'Không tìm thấy điểm khai thác phù hợp trên bản đồ!'
      };
      lastInteriorKey = '';
      syncCityInterior();
      return false;
    }

    let nearestSite = candidateSites[0];
    let bestDist = Math.hypot(nearestSite.x - city.x, nearestSite.y - city.y);
    for (const s of candidateSites) {
      const d = Math.hypot(s.x - city.x, s.y - city.y);
      if (d < bestDist) {
        bestDist = d;
        nearestSite = s;
      }
    }

    const reducePct = getFarmTimeReductionPercent(city.farmLevel || 0);
    const speedFactor = Math.max(0.5, 1 - reducePct / 100);
    const baseTravel = Math.max(6.0, Math.min(16.0, bestDist / 20));
    const adjustedTravel = Math.max(3.0, baseTravel * speedFactor);
    const expectedLoad = estimateYieldForTroops(city, resourceType, troopsToSend);

    city.units -= troopsToSend;
    state.gold -= goldCost;
    state.food -= foodCost;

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
      workDuration: Math.max(2.5, 5.0 * speedFactor),
      carried: 0,
      targetLoad: expectedLoad,
      farmReduced: true,
      customBalanced: true
    });

    const typeLabel = resourceType === 'wood' ? 'Đốn Gỗ Rừng' : resourceType === 'food' ? 'Săn Bắn Thú' : 'Canh Tác Rẫy';
    const totalRoundTrip = Math.round(adjustedTravel * 2 + Math.max(2.5, 5.0 * speedFactor));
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

    const playerHasFood = state.food > 5;
    for (const city of state.territories) {
      if (city.owner === 'neutral') continue;
      const cap = getCityTroopCap(city);
      if (city.units > cap) {
        city.units = cap;
      } else if (city.units < cap) {
        const regen = getCityTroopRegenRate(city, city.owner === PLAYER_FACTION ? playerHasFood : true);
        if (typeof city._prevUnits === 'number' && city.units > city._prevUnits) {
          const engineGain = city.units - city._prevUnits;
          const desiredGain = regen * deltaSeconds;
          if (engineGain > desiredGain) {
            city.units = Math.min(cap, city._prevUnits + desiredGain);
          }
        }
      }
      city._prevUnits = city.units;
    }

    const playerCities = state.territories.filter((c) => c.owner === PLAYER_FACTION);
    const totalGoldCap = getFactionTotalGoldCap(state, PLAYER_FACTION);
    const totalPlayerTroops = getPlayerTroopCount(state);
    const upkeep = getArmyUpkeepCost(totalPlayerTroops);

    let passiveGoldPerSec = 0;
    for (const c of playerCities) passiveGoldPerSec += getCityGoldIncomeRate(c);

    if (state.gold > lastPlayerGoldSnapshot) {
      const rawGain = state.gold - lastPlayerGoldSnapshot;
      const cappedPassiveGain = passiveGoldPerSec * deltaSeconds;
      if (rawGain > cappedPassiveGain * 1.35) {
        state.gold = lastPlayerGoldSnapshot + cappedPassiveGain;
      }
    }

    if (upkeep.goldPerSec > 0) {
      state.gold = Math.max(0, state.gold - upkeep.goldPerSec * deltaSeconds);
    }
    if (upkeep.foodPerSec > 0) {
      state.food = Math.max(0, state.food - upkeep.foodPerSec * deltaSeconds);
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
          if (team.workElapsed >= (team.workDuration || 5.0)) {
            const availableStock = site ? Math.max(0, Math.floor(site.stock || 0)) : team.targetLoad;
            const harvested = Math.max(2, Math.min(team.targetLoad || 12, availableStock > 0 ? availableStock : team.targetLoad));
            if (site && site.stock > 0) {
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
        const maxCarry = estimateYieldForTroops(sourceCity, team.type, team.workers || WORKER_CREW_SIZE);
        if ((team.carried || 0) > maxCarry) {
          team.carried = maxCarry;
        }
      }
    }

    for (const site of state.resourceSites) {
      const maxStock = site.maxStock || 150;
      if (typeof site.stock === 'number' && site.stock < maxStock) {
        site.stock = Math.min(maxStock, site.stock + 1.2 * deltaSeconds);
      }
    }
  }

  function syncExternalScoutReports() {
    const msg = state.lastAction?.message || '';
    if (msg && msg !== lastProcessedScoutMsg && (msg.includes('Trinh sát đã') || msg.includes('do thám xong') || msg.includes('Lộ rõ quân số'))) {
      lastProcessedScoutMsg = msg;
      let targetId = state.lastAction?.territoryId;
      if (!targetId) {
        const matchedCity = state.territories.find((c) => msg.includes(c.name));
        if (matchedCity) targetId = matchedCity.id;
      }
      if (targetId) {
        const nowTime = state.elapsed || elapsed;
        localScoutExpiry.set(targetId, nowTime + 90);
        if (!state.scoutedCities) state.scoutedCities = {};
        state.scoutedCities[targetId] = Math.max(state.scoutedCities[targetId] || 0, nowTime + 90);
        lastModalKey = '';
      }
    }
  }

  function getCityIntelExpiry(city) {
    if (!city) return 0;
    const nowTime = state.elapsed || elapsed;
    const candidates = [
      localScoutExpiry.get(city.id),
      state.scoutedCities?.[city.id],
      state.intel?.[city.id],
      state.scouted?.[city.id],
      state.revealedCities?.[city.id],
      city.scoutedUntil,
      city.intelUntil,
      city.revealedUntil
    ];
    let bestExpiry = 0;
    for (const val of candidates) {
      if (typeof val === 'number' && val > bestExpiry) {
        bestExpiry = val;
      } else if (val === true) {
        bestExpiry = Math.max(bestExpiry, nowTime + 90);
      } else if (val && typeof val === 'object') {
        const sub = val.expiresAt || val.until || val.expiry || 0;
        if (typeof sub === 'number' && sub > bestExpiry) bestExpiry = sub;
      }
    }
    if (city.scouted === true || city.isScouted === true || city.revealed === true) {
      bestExpiry = Math.max(bestExpiry, nowTime + 90);
    }
    return bestExpiry;
  }

  function isCityIntelVisible(city) {
    if (!city) return false;
    if (mode !== 'play' || city.owner === PLAYER_FACTION) return true;
    syncExternalScoutReports();
    const nowTime = state.elapsed || elapsed;
    return getCityIntelExpiry(city) > nowTime;
  }

  function getScoutRemainingSeconds(city) {
    if (!city || city.owner === PLAYER_FACTION) return 0;
    const nowTime = state.elapsed || elapsed;
    const expiry = getCityIntelExpiry(city);
    return Math.max(0, Math.ceil(expiry - nowTime));
  }

  function buildFallbackAttackOrder(targetId) {
    const target = state.territories.find((entry) => entry.id === targetId);
    if (!target || target.owner === PLAYER_FACTION || isProtectedCapital(state, target)) return null;

    const candidateAttackers = state.territories
      .filter((c) => c.owner === PLAYER_FACTION && Array.isArray(c.neighbors) && c.neighbors.includes(targetId) && Math.floor(c.units) > 1)
      .sort((a, b) => {
        if (a.id === state.selectedSource) return -1;
        if (b.id === state.selectedSource) return 1;
        return b.units - a.units;
      });

    const attacker = candidateAttackers[0];
    if (!attacker) return null;

    const maxTroops = Math.max(1, Math.floor(attacker.units) - 1);
    const targetDefense = Math.max(1, Math.floor((target.units + (target.guardUnits || 0)) * (1 + getDefenseBonus(target.level))));
    const minCaptureTroops = Math.max(1, Math.ceil(targetDefense / Math.max(0.5, getAttackMultiplier(attacker.level))) + 1);

    return {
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

  function openCityModal(cityId) {
    if (mode !== 'play') return false;
    const city = state.territories.find((entry) => entry.id === cityId);
    if (!city) return false;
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

  function dispatchScoutToCity(targetId) {
    if (mode !== 'play' || state.winner) return false;
    const target = state.territories.find((c) => c.id === targetId);
    if (!target || target.owner === PLAYER_FACTION) return false;

    if (isCityBeingScouted(target.id)) return false;

    if (state.gold < 15 || state.food < 20) {
      state.lastAction = {
        territoryId: target.id,
        message: 'Không đủ 15 Vàng + 20 Thịt để cử trinh sát!'
      };
      lastHudKey = '';
      syncHud();
      return false;
    }

    const ownedCities = state.territories.filter((c) => c.owner === PLAYER_FACTION);
    if (ownedCities.length === 0) return false;

    let origin = ownedCities.find((c) => c.id === state.selectedSource) || ownedCities[0];
    let bestDist = Math.hypot(target.x - origin.x, target.y - origin.y);
    for (const c of ownedCities) {
      const d = Math.hypot(target.x - c.x, target.y - c.y);
      if (d < bestDist) {
        bestDist = d;
        origin = c;
      }
    }

    state.gold -= 15;
    state.food -= 20;
    if (!Array.isArray(state.scouts)) state.scouts = [];
    if (!state.scoutedCities) state.scoutedCities = {};

    const travelTime = Math.max(1.8, Math.min(4.2, bestDist / 110));
    const scoutId = `scout_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    state.scouts.push({
      id: scoutId,
      factionId: PLAYER_FACTION,
      sourceId: origin.id,
      targetId: target.id,
      elapsed: 0,
      duration: travelTime
    });

    soundEngine.playScoutGallop();
    state.lastAction = {
      territoryId: target.id,
      message: `🐎 Trinh sát từ ${origin.name} đang phi ngựa tới do thám ${target.name}!`
    };
    lastModalKey = '';
    lastHudKey = '';
    syncCityModal();
    syncHud();
    return true;
  }

  buttons.scoutCity.addEventListener('click', () => {
    setTimeout(() => {
      if (modalCityId && !isCityBeingScouted(modalCityId) && !isCityIntelVisible(state.territories.find((c) => c.id === modalCityId))) {
        dispatchScoutToCity(modalCityId);
      } else {
        lastModalKey = '';
        syncCityModal();
      }
    }, 0);
  });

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

    const defBonusPct = Math.round(getDefenseBonus(city.level) * 100);
    const totalUnits = Math.floor(city.units);
    const cityTroopCap = getCityTroopCap(city);
    const cityGoldCap = getCityGoldCap(city);
    const guardUnits = Math.floor(city.guardUnits || 0);
    const defPower = Math.floor((totalUnits + guardUnits) * (1 + getDefenseBonus(city.level)));
    const capital = isProtectedCapital(state, city);
    const engineAttackInfo = !owned ? getAttackAvailability(state, city) : { canAttack: totalUnits > 1 };
    const fallbackOrder = !owned ? buildFallbackAttackOrder(city.id) : null;
    const canAttackTarget = owned ? totalUnits > 1 : Boolean(engineAttackInfo.canAttack || fallbackOrder);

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
      city.id, city.owner, city.level, cityTroopCap, cityGoldCap,
      revealed ? totalUnits : '?',
      revealed ? guardUnits : '?',
      revealed, scoutSeconds, isScoutingNow, gatherableUnits,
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
      setText(hud.fields.modalGuardSmall, `+${guardUnits} ngoài thành`);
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
    setText(hud.fields.upgradeCost, city.level >= MAX_CITY_LEVEL ? 'Đã tối đa' : `${goldCost}V + ${woodCost}G (+25 trần lính)`);
    buttons.upgrade.disabled = !owned || Boolean(state.winner) || city.level >= MAX_CITY_LEVEL || state.gold < goldCost || state.wood < woodCost;

    if (owned) {
      buttons.attackMode.disabled = Boolean(state.winner) || totalUnits <= 1;
      setText(hud.fields.modalAttackHint, 'Chọn thành địch lân cận để đánh');
    } else {
      buttons.attackMode.disabled = Boolean(state.winner) || !canAttackTarget;
      setText(hud.fields.modalAttackHint, capital ? 'Đang được bảo hộ' : canAttackTarget ? 'Xuất quân tấn công thành này' : 'Chưa nối đường / thiếu quân');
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
    const revealed = isCityIntelVisible(target);
    hud.fields.deployTitle.textContent = order.targetName;
    const source = state.territories.find((city) => city.id === activeDeployment.sourceId);
    hud.fields.deployMeta.textContent = revealed
      ? `${order.sourceName} · ${Math.floor(source?.units || 0)} quân sẵn sàng  →  thành địch phòng thủ ${order.targetDefense}`
      : `${order.sourceName} · ${Math.floor(source?.units || 0)} quân sẵn sàng  →  thành địch chưa do thám (DEF ???)`;
    hud.fields.deployAdvice.textContent = !revealed
      ? 'Chưa rõ quân số địch! Có thể cử trinh sát soi trước hoặc điều lượng quân an toàn.'
      : order.canCaptureWithMax
        ? `Tối thiểu ${order.minCaptureTroops} quân để vượt phòng thủ.`
        : `Chưa đủ quân để chiếm ngay · tối đa có thể điều ${order.maxTroops} quân.`;
    buttons.troopSlider.min = '1';
    buttons.troopSlider.max = String(order.maxTroops);
    buttons.troopRecommended.textContent = !revealed ? '50% QUÂN' : order.canCaptureWithMax ? 'ĐỦ ĐỂ CHIẾM' : 'GỬI TỐI ĐA';
    hud.fields.deployMax.textContent = `${order.maxTroops} tối đa`;
    hud.deployment.classList.add('show');
    const initialCount = revealed ? order.recommendedTroops : Math.max(1, Math.floor(order.maxTroops * 0.5));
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

  function cityWorldPosition(city) {
    return worldPosition(city);
  }

  function focusHomeCity() {
    const home = state.territories.find((city) => city.id === STARTING_CITY_IDS.player);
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

    for (const city of state.territories) {
      const visual = cityVisuals.get(city.id);
      if (!visual) continue;
      const position = cityWorldPosition(city);
      visual.group.position.set(position.x, 0, position.z);

      const inView = isWithinView(position.x, position.z, 2.5);
      visual.group.visible = inView;

      const isAlly = city.owner === PLAYER_FACTION;
      const cityTint = ownerColor(city.owner, config);
      updateTerritoryRegionOwner(territoryRegions, city.id, city.owner, cityTint, THREE);

      if (!inView) continue;

      const fMats = getFactionMats(city.owner);
      if (visual.owner !== city.owner) {
        visual.owner = city.owner;
        visual.tile.material.color.set(cityTint);
        visual.tile.material.opacity = isAlly ? 0.36 : 0.22;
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
        visual.ring.material.color.set(city.id === state.selectedTarget ? '#f6b95a' : city.id === state.pendingSourceId ? '#f2cf72' : '#58c4ff');
      }

      const currentSkinTier = getBarracksSkinInfo(city.barracksLevel || 1).tier;
      if (visual.barracksSkinTier !== currentSkinTier) {
        visual.group.remove(visual.garrison);
        visual.group.remove(visual.guardGroup);
        disposeObjectTree(visual.garrison, sharedFortMatSet);
        disposeObjectTree(visual.guardGroup, sharedFortMatSet);
        const rebuilt = buildCitySquads(city.owner, city.barracksLevel || 1);
        visual.garrison = rebuilt.garrison;
        visual.guardGroup = rebuilt.guardGroup;
        visual.group.add(visual.garrison);
        visual.group.add(visual.guardGroup);
        visual.barracksSkinTier = currentSkinTier;
      }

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

      if (visual.fortressLevel !== city.level) {
        visual.group.remove(visual.fortress);
        disposeObjectTree(visual.fortress, sharedFortMatSet);
        visual.fortress = createFortress(THREE, city.owner, config, city.level, sharedFortMats, fMats.flag);
        visual.fortress.position.y = -0.112;
        visual.group.add(visual.fortress);
        visual.fortressLevel = city.level;
      }
      const bodyScale = 0.76 * (1 + 0.24 * Math.log2(Math.max(1, city.level)));
      visual.fortress.scale.setScalar(Math.min(1.22, 0.92 + Math.max(0, city.level - 1) * 0.018));
      visual.fortress.userData.body.scale.set(1, bodyScale, 1);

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
        const canAttackMarker = !isAlly && (getAttackAvailability(state, city).canAttack || Boolean(buildFallbackAttackOrder(city.id)));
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
        x = from.x + (to.x - from.x) * progress;
        z = from.z + (to.z - from.z) * progress;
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
          }
          state.marches.splice(i, 1);
          lastHudKey = '';
          lastModalKey = '';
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
      const progress = Math.max(0, Math.min(1, march.elapsed / march.duration));
      const mx = from.x + (to.x - from.x) * progress;
      const mz = from.z + (to.z - from.z) * progress;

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
      const sx = from.x + (to.x - from.x) * progress;
      const sz = from.z + (to.z - from.z) * progress;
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
      const hasStock = Boolean(site && site.stock > 0);
      if (site?.type === 'food') {
        if (group.userData.animals[0]) group.userData.animals[0].visible = hasStock;
        if (group.userData.animals[1]) group.userData.animals[1].visible = hasStock && site.stock >= 24;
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
        const playerCity = state.territories.find((c) => c.owner === PLAYER_FACTION);
        if (playerCity) {
          const p = worldPosition(playerCity);
          if (isWithinView(p.x, p.z, 0)) {
            spawnSmokePuff(p.x - 0.16, 0.85, p.z - 0.1, false);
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

  function syncImpactEffects() {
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
      const progress = Math.max(0, Math.min(1, effect.age / effect.duration));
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
    const upkeep = getArmyUpkeepCost(army);
    const source = state.territories.find((entry) => entry.id === state.selectedSource);
    const supplyTroops = getPlayerSupplyTroops();
    const playerVP = getFactionVP(state, PLAYER_FACTION);
    const key = [
      ownedCities, army, troopCap, playerVP,
      Math.floor(state.gold), goldCap, Math.floor(state.wood), Math.floor(state.food), supplyTroops,
      upkeep.goldPerSec, upkeep.foodPerSec,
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

    if (hud.fields.upkeepInfo) {
      if (upkeep.goldPerSec > 0) {
        hud.fields.upkeepInfo.classList.add('drain');
        setText(hud.fields.upkeepInfo, `Phí nuôi quân: -${upkeep.goldPerSec}V & -${upkeep.foodPerSec}🍖/s`);
      } else {
        hud.fields.upkeepInfo.classList.remove('drain');
        setText(hud.fields.upkeepInfo, 'Nuôi quân: Miễn phí (≤100)');
      }
    }

    if (hud.scoreboard.classList.contains('show')) {
      const ranking = [PLAYER_FACTION, ...BOT_FACTIONS]
        .map((factionId) => ({ factionId, vp: getFactionVP(state, factionId), cities: getFactionCount(state, factionId) }))
        .sort((a, b) => b.vp - a.vp);
      hud.fields.rankings.innerHTML = ranking.map((entry, index) => {
        const name = entry.factionId === PLAYER_FACTION ? 'Bạn · Thành Xanh' : `Lãnh chúa ${BOT_LABELS[entry.factionId]}`;
        return `<div class="vc-score-row"><span class="vc-score-dot" style="background:${ownerColor(entry.factionId, config)}"></span><span class="vc-score-name">${index + 1}. ${name}</span><span class="vc-score-cities">${entry.cities} thành</span><span class="vc-score-vp">${entry.vp} VP</span></div>`;
      }).join('');
    }

    const hasAnyOwnedCity = ownedCities > 0;
    const isOwned = mode === 'play' && (source?.owner === PLAYER_FACTION || hasAnyOwnedCity) && !state.winner;
    buttons.enterCity.disabled = !isOwned;
    buttons.gatherTroopsBottom.disabled = !isOwned || ownedCities <= 1;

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
      setText(hud.fields.city, `${source.name} · Cấp ${source.level}`);
      setText(hud.fields.cityStats, `${Math.floor(source.units)}/${sCap} lính · DEF +${defPct}%`);
    } else {
      setText(hud.fields.city, 'CHỌN THÀNH');
      setText(hud.fields.cityStats, 'Chạm vào thành trên bản đồ');
    }
    setText(hud.fields.status, state.lastAction?.message || 'Chạm vào thành trên bản đồ để xem thông tin, gom quân hoặc tấn công.');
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

    const key = [
      city.id, city.owner, city.level, Math.floor(city.units), cityTroopCap, Math.floor(city.guardUnits || 0),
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
    setText(hud.fields.interiorStats, `Cấp ${city.level} · ${Math.floor(city.units)}/${cityTroopCap} lính · ${skinInfo.name}`);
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
    setText(hud.fields.barracksZoneBadge, `TRẠI LÍNH · C${bLvl} · TRẦN ${cityTroopCap}`);
    setText(hud.fields.barracksZoneArt, skinInfo.icon);
    setText(hud.fields.barracksZoneRows, bLvl >= 4 ? '👑💂💂👑' : bLvl === 3 ? '🐎🛡️🐎' : bLvl === 2 ? '🛡️🗡️🛡️' : '🚩💂💂🚩');
    setText(hud.fields.barracksSkinTitle, skinInfo.name);
    setText(hud.fields.plotBarracks, `Trần quân thành: ${cityTroopCap} lính`);

    const remainingSupplySlots = Math.max(0, SUPPLY_TROOP_LIMIT - supplyTroops);
    const canDispatchSupply = owned && !state.winner && maxCanSend > 0;

    setText(hud.fields.expeditionZoneBadge, `TÌM VẬT TƯ: ${supplyTroops} / ${SUPPLY_TROOP_LIMIT}`);
    setText(hud.fields.plotExpedition, remainingSupplySlots > 0 ? 'Phí xuất quân: 2V + 1🍖 / lính' : 'Đã đạt tối đa 60 lính');
    setText(hud.fields.supplyQuotaBadge, `Đang điều động: ${supplyTroops} / ${SUPPLY_TROOP_LIMIT} lính`);

    const displayQty = maxCanSend > 0 ? sendCount : 0;
    setText(hud.fields.supplyCostLabel, `Phái ${displayQty} lính (Phí ${displayQty * 2}V + ${displayQty}🍖):`);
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
    setText(hud.fields.woodCrewHint, canDispatchSupply ? `+${sendCount} lính · ~${estWood} Gỗ` : 'Không đủ điều kiện');
    setText(hud.fields.foodCrewHint, canDispatchSupply ? `+${sendCount} lính · ~${estFood} Thịt` : 'Không đủ điều kiện');
    setText(hud.fields.farmRate, canDispatchSupply ? `+${sendCount} lính · ~${estFarm} Nông sản` : 'Không đủ điều kiện');

    const bInfo = buildings[0];
    setText(hud.fields.barracksIcon, skinInfo.tier >= 4 ? '👑' : skinInfo.tier === 3 ? '🐎' : skinInfo.tier === 2 ? '🛡️' : '⛺');
    setText(hud.fields.barracksLevel, `Cấp ${bInfo.level}`);
    setText(hud.fields.barracksBonusBadge, `Trần: ${cityTroopCap} lính`);
    setText(hud.fields.barracksEffect, bInfo.maxed ? `Tối đa: ${skinInfo.name}` : `Nâng C${bInfo.level + 1}: +35 trần & mở ${nextSkinInfo.name}`);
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

    setText(hud.fields.interiorStatus, state.lastAction?.message || 'Nâng Trại Lính tăng trần quân & đổi giáp binh chủng; nâng Trồng Trọt C1-C10 giảm 5%-50% thời gian tìm đồ.');
  }

  function openCityInterior(cityId = state.selectedSource) {
    if (mode !== 'play') return false;
    let city = state.territories.find((entry) => entry.id === cityId && entry.owner === PLAYER_FACTION);
    if (!city) {
      city = state.territories.find((entry) => entry.owner === PLAYER_FACTION);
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
    const maxOffset = Math.max(16, 42 - viewHeight * 0.45);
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

    const handleCityTap = (territoryId, clientX, clientY) => {
      const now = performance.now();
      const isDoubleTap = territoryId === lastTap.id
        && now - lastTap.time < 420
        && Math.hypot(clientX - lastTap.x, clientY - lastTap.y) < 34;
      lastTap = { id: territoryId, time: now, x: clientX, y: clientY };

      const clickedCity = state.territories.find((entry) => entry.id === territoryId);
      if (isDoubleTap && mode === 'play' && clickedCity?.owner === PLAYER_FACTION) {
        handlers.onSelectTerritory(territoryId);
        openCityInterior(territoryId);
        return;
      }

      if (mode === 'play' && state.pendingSourceId) {
        if (territoryId === state.pendingSourceId) {
          handlers.onSelectTerritory(territoryId);
          openCityModal(territoryId);
          return;
        }
        const order = handlers.onSelectTerritory(territoryId);
        if (order && typeof order === 'object') {
          openDeployment(order);
          return;
        }
        const fallback = buildFallbackAttackOrder(territoryId);
        if (fallback) {
          openDeployment(fallback);
          return;
        }
        openCityModal(territoryId);
        return;
      }

      const result = handlers.onSelectTerritory(territoryId);
      if (result && typeof result === 'object') {
        openDeployment(result);
        return;
      }

      openCityModal(territoryId);
    };

    const startGesture = (clientX, clientY, pointerId) => {
      panVelocityX = 0;
      panVelocityZ = 0;
      const territoryId = mode === 'edit' ? pickTerritory(clientX, clientY) : null;
      gesture = {
        type: territoryId ? 'city' : 'pan',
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
      if (Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 6) gesture.moved = true;
      if (!gesture.moved) return;

      if (gesture.type === 'city' && mode === 'edit') {
        const world = screenToWorld(event.clientX, event.clientY);
        if (world) handlers.onMoveTerritory(gesture.territoryId, mapPosition(world));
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
      if (gesture && !gesture.moved && event.pointerId === gesture.pointerId && event.type === 'pointerup') {
        const clickedId = pickTerritory(event.clientX, event.clientY);
        if (clickedId) {
          handleCityTap(clickedId, event.clientX, event.clientY);
        } else if (mode === 'play' && state.pendingSourceId) {
          handlers.onSelectTerritory(state.pendingSourceId);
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
        const result = handlers.onAttackMode();
        closeCityModal();
        if (result && typeof result === 'object') {
          openDeployment(result);
        }
      } else {
        const fallbackOrder = buildFallbackAttackOrder(targetCity.id);
        if (fallbackOrder) {
          state.selectedSource = fallbackOrder.sourceId;
          const result = handlers.onSelectTerritory(targetCity.id);
          if (result && typeof result === 'object') {
            openDeployment(result);
          } else {
            openDeployment(fallbackOrder);
          }
        } else {
          const result = handlers.onSelectTerritory(targetCity.id);
          if (result && typeof result === 'object') {
            openDeployment(result);
          } else {
            closeCityModal();
          }
        }
      }
    };

    buttons.attackMode.addEventListener('click', triggerAttackFromModal);

    buttons.mapGuardOut.addEventListener('click', () => {
      if (modalCityId) handlers.onChangeCityGuard(modalCityId, 1);
      lastModalKey = '';
      syncCityModal();
    });
    buttons.mapGuardIn.addEventListener('click', () => {
      if (modalCityId) handlers.onChangeCityGuard(modalCityId, -1);
      lastModalKey = '';
      syncCityModal();
    });

    buttons.guardOut.addEventListener('click', () => {
      if (interiorCityId) handlers.onChangeCityGuard(interiorCityId, 1);
      lastInteriorKey = '';
      syncCityInterior();
    });
    buttons.guardIn.addEventListener('click', () => {
      if (interiorCityId) handlers.onChangeCityGuard(interiorCityId, -1);
      lastInteriorKey = '';
      syncCityInterior();
    });
    for (const [type, button] of Object.entries(buttons.buildingUpgrade)) {
      button.addEventListener('click', () => {
        if (interiorCityId) handlers.onUpgradeBuilding(interiorCityId, type);
        lastInteriorKey = '';
        syncCityInterior();
      });
    }
    buttons.upgrade.addEventListener('click', () => {
      if (modalCityId) state.selectedSource = modalCityId;
      handlers.onUpgrade();
      lastModalKey = '';
      syncCityModal();
    });
    buttons.troopSlider.addEventListener('input', (event) => setDeploymentCount(event.target.value));
    buttons.troopMinus.addEventListener('click', () => setDeploymentCount(Number(buttons.troopSlider.value) - 1));
    buttons.troopPlus.addEventListener('click', () => setDeploymentCount(Number(buttons.troopSlider.value) + 1));
    buttons.troopRecommended.addEventListener('click', () => setDeploymentCount(activeDeployment?.recommendedTroops || 1));
    buttons.deployCancel.addEventListener('click', () => {
      closeDeployment();
      handlers.onCancelDeployment();
    });
    buttons.deployClose.addEventListener('click', () => {
      closeDeployment();
      handlers.onCancelDeployment();
    });
    buttons.deployConfirm.addEventListener('click', () => {
      if (!activeDeployment) return;
      const order = { ...activeDeployment, troops: Number(buttons.troopSlider.value) };
      closeDeployment();
      const confirmed = handlers.onConfirmDeployment(order);
      if (!confirmed) {
        const src = state.territories.find((c) => c.id === order.sourceId);
        const tgt = state.territories.find((c) => c.id === order.targetId);
        if (src && tgt && src.owner === PLAYER_FACTION && src.units > order.troops) {
          src.units -= order.troops;
          if (!Array.isArray(state.marches)) state.marches = [];
          const dist = Math.hypot(tgt.x - src.x, tgt.y - src.y);
          state.marches.push({
            id: `march_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
            factionId: PLAYER_FACTION,
            sourceId: src.id,
            targetId: tgt.id,
            troops: order.troops,
            unitClass: (src.barracksLevel || 1) >= 4 ? 'knights' : (src.barracksLevel || 1) >= 3 ? 'cavalry' : 'infantry',
            elapsed: 0,
            duration: Math.max(2.2, Math.min(6.0, dist / 65))
          });
          soundEngine.playMarchHorn();
          state.lastAction = {
            territoryId: tgt.id,
            message: `⚔️ Xuất ${order.troops} quân từ ${src.name} tiến đánh ${tgt.name}!`
          };
          lastHudKey = '';
          syncHud();
        }
      }
    });
    buttons.abandonCapital.addEventListener('click', openCapitalConfirm);
    buttons.capitalCancel.addEventListener('click', closeCapitalConfirm);
    buttons.capitalConfirm.addEventListener('click', () => {
      closeCapitalConfirm();
      handlers.onAbandonCapital();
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
    syncImpactEffects();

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
    for (const material of [oceanMaterial, beachMaterial, grassMaterial, lakeSand, lakeWater]) {
      if (material.map) material.map.dispose();
      material.dispose();
    }
    canvasRenderer.dispose();
    canvas.remove();
    hud.root.remove();
    style.remove();
  }
const safeButtons = new Proxy(buttons, {
    get(target, prop) {
      if (prop in target && target[prop] !== undefined) return target[prop];
      const dummy = document.createElement('button');
      target[prop] = dummy;
      return dummy;
    }
  });

  return {
    render,
    resize: updateFrustum,
    bindControls,
    focusHomeCity,
    dispose,
    hud,
    buttons: safeButtons
  };
}
