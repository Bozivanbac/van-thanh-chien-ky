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
  getFarmWorkerOutput,
  getCityBuildingInfo
} from '../core/warLogic.js';

const MAP_CENTER_X = 0;
const MAP_CENTER_Y = 0;
const WORLD_SCALE = 50;
const GAME_WIDTH = 720;
const GAME_HEIGHT = 1280;
const SUPPLY_TROOP_LIMIT = 100;

const FACTION_TINT = {
  player: '#489cff',
  bot_ember: '#e56852',
  bot_iris: '#ae7bea',
  bot_azure: '#49c1cc',
  bot_jade: '#6ec46f',
  bot_ash: '#d48b3f',
  bot_sand: '#e2cf69',
  neutral: '#c6aa70'
};

/* ============================================================================
 * EPIC BATTLE & FANFARE SOUND ENGINE (WEB AUDIO API SYNTHESIZER)
 * ========================================================================== */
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
      const length = ctx.sampleRate * 1.5;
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

    // Metallic ring partials
    const freqs = [1480, 2340, 3560, 4890];
    freqs.forEach((f, idx) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      const detune = (Math.random() - 0.5) * 90;
      osc.frequency.setValueAtTime(f + detune, time);
      osc.frequency.exponentialRampToValueAtTime((f + detune) * 0.88, time + 0.28);

      const peak = (0.11 / (idx + 1)) * intensity;
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(peak, time + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.28);

      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(time);
      osc.stop(time + 0.3);
    });

    // Blade scrape noise burst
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
    osc2.frequency.setValueAtTime(baseFreq * 1.498, time); // Fifth harmony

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
    // Heavy war drums + triple steel clash + battle roar rumble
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
    playWarHorn(now + 0.04, 130.81, 0.62, 0.2); // C3 horn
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
    // Triumphant brass fanfare: C4 - E4 - G4 - C5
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
    // Somber descending horn: Eb3 -> D3 -> C3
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

function getFarmBonusPercent(level) {
  return Math.max(0, Math.floor(level || 0)) * 10;
}

function getPastureBonusPercent(level) {
  return Math.max(0, Math.floor(level || 0)) * 10;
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
  .vc-title{flex:1;margin:0;text-align:left;padding-left:4px;font-size:clamp(14px,2.8vw,22px);line-height:1.1;letter-spacing:.6px;font-weight:900;color:#f4e3b2;text-shadow:0 2px 10px #111a24;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vc-head-controls{display:flex;align-items:center;gap:5px;flex-shrink:0}
  .vc-mini-ctrl{height:34px;min-width:34px;padding:0 10px;border:1px solid #9bc8f4;border-radius:10px;background:linear-gradient(145deg,#367bb3,#225d8e);color:#f1f7ff;font:900 12px system-ui,sans-serif;letter-spacing:.2px;pointer-events:auto;cursor:pointer;touch-action:manipulation;box-shadow:0 3px 0 rgba(9,20,29,.35);display:inline-flex;align-items:center;justify-content:center;gap:4px}
  .vc-mini-ctrl.zoom{padding:0;width:34px;font-size:17px;border-color:rgba(213,190,132,.55);background:linear-gradient(145deg,#253b4a,#182934)}
  .vc-mini-ctrl:active{transform:translateY(2px);filter:brightness(1.15)}

  .vc-card{background:linear-gradient(135deg,rgba(21,34,46,.93),rgba(27,43,55,.91));border:1px solid rgba(213,190,132,.34);border-radius:14px;box-shadow:0 8px 20px rgba(5,14,22,.3);backdrop-filter:blur(6px)}
  .vc-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:4px}
  .vc-stat{min-height:38px;border:0;border-radius:9px;background:rgba(255,255,255,.05);display:flex;flex-direction:column;justify-content:center;align-items:center;color:inherit;font:inherit;padding:2px}
  .vc-score-button{pointer-events:auto;cursor:pointer;touch-action:manipulation}.vc-score-button:active{filter:brightness(1.25)}
  .vc-stat b{font-size:clamp(14px,2.5vw,19px);line-height:1.05;color:#fff5dc}
  .vc-stat span{font-size:9px;letter-spacing:.5px;color:#aebdbe;text-transform:uppercase;font-weight:750;margin-top:1px}
  .vc-resources{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:4px;padding:3px}
  .vc-resource{display:flex;align-items:center;justify-content:center;gap:5px;border-radius:8px;background:rgba(255,255,255,.05);min-height:26px;font-size:12.5px;font-weight:850;color:#fff3d3}
  .vc-resource em{font-style:normal;font-size:13px}
  .vc-map-legend{display:flex;justify-content:flex-end;gap:8px;margin:3px 4px 0;color:#e2e9db;font-size:10px;font-weight:750;text-shadow:0 1px 4px #101820}
  .vc-map-legend span{display:inline-flex;align-items:center;gap:3px}.vc-map-legend b{display:inline-flex;width:13px;height:13px;align-items:center;justify-content:center;border-radius:50%;font-size:8.5px;color:#fff}
  .vc-map-legend .ready{background:#278b6b}.vc-map-legend .blocked{background:#874552}.vc-map-legend .capital{background:#39729a}.vc-edit .vc-map-legend{display:none}

  @media(max-width:768px),(max-height:540px){
    .vc-top{top:calc(6px + env(safe-area-inset-top,0px));left:8px;right:8px}
    .vc-headrow{min-height:30px;margin-bottom:4px}
    .vc-mini-ctrl{height:30px;min-width:30px;padding:0 8px;font-size:11px;border-radius:9px}
    .vc-mini-ctrl.zoom{width:30px;font-size:16px}
    .vc-mini-ctrl .vc-home-label{display:none}
    .vc-stat{min-height:32px}
    .vc-stat b{font-size:13.5px}
    .vc-stat span{font-size:8.5px}
    .vc-resource{min-height:22px;font-size:11.5px}
    .vc-map-legend{font-size:9.5px;gap:6px;margin-top:2px}
    .vc-bottom{left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom,0px));padding:8px 10px;border-radius:14px}
    .vc-cityname{font-size:14px}
    .vc-citystats{font-size:11px}
    .vc-status{font-size:10.5px}
    .vc-enter-main-btn{min-height:42px;padding:0 11px;font-size:12px;border-radius:11px}
  }

  .vc-bottom{position:absolute;left:12px;right:12px;bottom:calc(10px + env(safe-area-inset-bottom,0px));max-width:520px;margin:0 auto;padding:9px 12px;pointer-events:auto}
  .vc-bottom-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .vc-bottom-info{flex:1;min-width:0}
  .vc-cityname{font-size:clamp(14px,2.6vw,18px);font-weight:900;color:#f6dfac;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vc-citystats{font-size:11.5px;color:#c2d4d2;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vc-status{font-size:11px;color:#9eb5b3;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .vc-enter-main-btn{min-height:46px;padding:0 13px;border:1.5px solid #b6de8e;border-radius:12px;background:linear-gradient(150deg,#5d8244,#3c5c2d);color:#f7ffeb;font:900 12.5px system-ui,sans-serif;letter-spacing:.3px;display:flex;align-items:center;justify-content:center;gap:5px;cursor:pointer;pointer-events:auto;touch-action:manipulation;box-shadow:0 3px 0 rgba(10,22,12,.45);flex-shrink:0}
  .vc-enter-main-btn:active{transform:translateY(2px);filter:brightness(1.15)}
  .vc-enter-main-btn:disabled{opacity:.42;filter:saturate(.4);cursor:default}

  .vc-editnote{display:none;min-height:60px;align-items:center;justify-content:center;text-align:center;color:#e1e9dc;font-weight:800;font-size:13px;line-height:1.4;padding:4px}
  .vc-edit .vc-bottom-row,.vc-edit .vc-capital-action{display:none}.vc-edit .vc-editnote{display:flex}

  /* BATTLE OUTCOME BANNER MODAL */
  .vc-battle-result{position:absolute;inset:0;z-index:11;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(4,10,16,.58);backdrop-filter:blur(3px);pointer-events:auto}
  .vc-battle-result.show{display:flex}
  .vc-br-card{width:92%;max-width:410px;padding:20px 16px;border-radius:20px;text-align:center;box-shadow:0 24px 64px rgba(0,0,0,.72);animation:vcPopIn .18s ease-out}
  .vc-br-card.win{background:linear-gradient(155deg,#1d463a,#112822);border:2px solid #7ce7b6}
  .vc-br-card.lose{background:linear-gradient(155deg,#4a2024,#261114);border:2px solid #f28b82}
  .vc-br-icon{font-size:40px;line-height:1;margin-bottom:6px}
  .vc-br-title{margin:0;font-size:22px;font-weight:950;letter-spacing:.5px}
  .vc-br-card.win .vc-br-title{color:#9bf5cb}
  .vc-br-card.lose .vc-br-title{color:#ffb4ab}
  .vc-br-city{margin:6px 0 4px;font-size:17px;font-weight:900;color:#fff3d1}
  .vc-br-desc{margin:0 0 14px;font-size:12.5px;color:#d6e2de;line-height:1.4}
  .vc-br-btn{min-width:140px;min-height:42px;padding:0 18px;border-radius:11px;border:1px solid rgba(255,255,255,.32);background:rgba(255,255,255,.14);color:#fff;font:900 13px system-ui,sans-serif;cursor:pointer;pointer-events:auto;touch-action:manipulation}
  .vc-br-btn:active{transform:translateY(2px);filter:brightness(1.15)}

  .vc-city-modal{position:absolute;inset:0;z-index:7;display:none;align-items:flex-end;justify-content:center;padding:10px 10px calc(10px + env(safe-area-inset-bottom,0px));background:rgba(5,12,18,.52);backdrop-filter:blur(2px);pointer-events:auto}
  @media(min-height:740px){.vc-city-modal{align-items:center}}
  .vc-city-modal.show{display:flex}
  .vc-ml-card{width:100%;max-width:450px;max-height:86vh;overflow-y:auto;padding:14px;border-radius:20px;background:linear-gradient(155deg,#1d313e,#12222c);border:1.5px solid rgba(226,199,133,.72);box-shadow:0 22px 60px rgba(0,0,0,.65);color:#f5f0e1;pointer-events:auto;animation:vcPopIn .16s ease-out}
  @keyframes vcPopIn{from{transform:scale(.95) translateY(8px);opacity:.6}to{transform:scale(1) translateY(0);opacity:1}}
  .vc-ml-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.1)}
  .vc-ml-badge{display:inline-block;padding:2px 8px;border-radius:7px;font-size:10.5px;font-weight:900;letter-spacing:.5px;text-transform:uppercase;margin-bottom:3px}
  .vc-ml-title{margin:0;font-size:19px;font-weight:950;color:#fae5b4;line-height:1.15}
  .vc-ml-close{width:36px;height:36px;border-radius:10px;border:1px solid #6c8891;background:#283e49;color:#fff;font-size:20px;cursor:pointer;pointer-events:auto;touch-action:manipulation;flex-shrink:0}

  .vc-ml-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:10px 0}
  .vc-ml-stat-box{padding:8px 5px;border-radius:12px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);text-align:center}
  .vc-ml-stat-box span{display:block;font-size:9.5px;font-weight:800;letter-spacing:.4px;color:#a9c0be;text-transform:uppercase}
  .vc-ml-stat-box b{display:block;font-size:17px;font-weight:950;color:#fff4d4;margin-top:2px}
  .vc-ml-stat-box small{display:block;font-size:10px;color:#8ad9b8;margin-top:1px;font-weight:700}
  .vc-ml-stat-box.fog b{color:#a7b8c2;letter-spacing:1px}
  .vc-ml-stat-box.fog small{color:#94a7b2}

  .vc-ml-intel-banner{display:none;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;margin-bottom:9px;border-radius:11px;background:rgba(24,44,62,.75);border:1px dashed rgba(154,199,235,.45);font-size:11.5px;color:#cfe3f5}
  .vc-ml-intel-banner.visible{display:flex}
  .vc-ml-intel-banner.revealed{border-style:solid;border-color:rgba(116,227,178,.55);background:rgba(23,62,53,.65);color:#bdf5dc}

  .vc-ml-guard-box{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;margin-bottom:9px;border-radius:12px;background:rgba(36,68,92,.45);border:1px solid rgba(140,198,242,.35)}
  .vc-ml-guard-box b{display:block;font-size:12px;color:#e3f3ff}
  .vc-ml-guard-box small{display:block;font-size:10.5px;color:#b2cfe4;margin-top:1px}
  .vc-ml-guard-btns{display:flex;gap:5px;flex-shrink:0}
  .vc-ml-guard-btns button{min-height:34px;padding:0 9px;border-radius:9px;border:1px solid #8cc6f2;background:#295273;color:#fff;font-size:11px;font-weight:850;cursor:pointer;pointer-events:auto;touch-action:manipulation}
  .vc-ml-guard-btns button:disabled{opacity:.4}

  .vc-ml-actions{display:grid;grid-template-columns:repeat(2,1fr);gap:7px}
  .vc-ml-btn{min-height:48px;padding:6px;border-radius:12px;border:1px solid rgba(255,255,255,.2);font:inherit;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;cursor:pointer;pointer-events:auto;touch-action:manipulation;box-shadow:0 3px 0 rgba(5,12,18,.38);text-align:center}
  .vc-ml-btn b{font-size:12.5px;font-weight:900}
  .vc-ml-btn span{font-size:10px;opacity:.92}
  .vc-ml-btn.attack{background:linear-gradient(150deg,#b84a3e,#852e25);border-color:#f59e90}
  .vc-ml-btn.scout{background:linear-gradient(150deg,#2c6e9e,#1c4b70);border-color:#8ecaf7}
  .vc-ml-btn.upgrade{background:linear-gradient(150deg,#348572,#206154);border-color:#83e0be}
  .vc-ml-btn.enter{grid-column:1/-1;background:linear-gradient(150deg,#5d8244,#3c5c2d);border-color:#b6de8e}
  .vc-ml-btn:active{transform:translateY(2px);filter:brightness(1.12)}
  .vc-ml-btn:disabled{opacity:.42;filter:saturate(.5);cursor:default}

  .vc-city-interior{position:absolute;inset:0;z-index:9;display:none;flex-direction:column;gap:10px;overflow:auto;padding:calc(12px + env(safe-area-inset-top,0px)) 12px calc(20px + env(safe-area-inset-bottom,0px));background:radial-gradient(ellipse at 50% 0%,#527a48,#243d34 48%,#142327 100%);pointer-events:auto;color:#f5eedc}
  .vc-city-interior.show{display:flex}
  .vc-interior-head{display:grid;grid-template-columns:104px 1fr;gap:8px;align-items:center;max-width:880px;width:100%;margin:0 auto}
  .vc-city-back{min-height:42px;border:1px solid #b9d49a;border-radius:12px;background:#365846;color:#f7ffeb;font-size:12px;font-weight:900;pointer-events:auto;cursor:pointer;touch-action:manipulation}
  .vc-interior-title{text-align:center}.vc-interior-title b{display:block;font-size:clamp(17px,3.2vw,24px);color:#f6dfac}.vc-interior-title span{font-size:11.5px;color:#d0ddc6}
  .vc-interior-resources{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  .vc-interior-resources span{display:flex;justify-content:center;gap:5px;padding:6px;border-radius:10px;background:rgba(8,20,18,.45);font-size:14px;font-weight:900}

  .vc-estate-scene{position:relative;max-width:880px;width:100%;margin:0 auto;border:2px solid rgba(224,204,148,.65);border-radius:18px;overflow:hidden;background:linear-gradient(180deg,#8bb896 0%,#77a662 28%,#5c8a47 68%,#467038 100%);box-shadow:0 12px 28px rgba(5,14,12,.45)}
  .vc-estate-banner{display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:rgba(15,28,21,.76);border-bottom:1px solid rgba(224,204,148,.35);font-size:11.5px;font-weight:850;color:#f3e4bc}
  .vc-estate-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:10px}
  @media(min-width:680px){.vc-estate-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}

  .vc-zone-card{position:relative;display:flex;flex-direction:column;justify-content:space-between;min-height:146px;padding:8px;border-radius:14px;border:1.5px solid rgba(245,235,198,.48);overflow:hidden;box-shadow:inset 0 -16px 24px rgba(12,24,14,.42),0 4px 10px rgba(8,18,10,.28)}
  .vc-zone-card.farm{background:linear-gradient(160deg,#c9a849 0%,#8ea242 52%,#547435 100%)}
  .vc-zone-card.pasture{background:linear-gradient(160deg,#6ca853 0%,#4e8a41 58%,#356631 100%)}
  .vc-zone-card.barracks{background:linear-gradient(160deg,#8f7048 0%,#5f4a31 55%,#3e3627 100%)}
  .vc-zone-card.barracks.skin-t2{background:linear-gradient(160deg,#64748b 0%,#475569 55%,#1e293b 100%);border-color:#cbd5e1}
  .vc-zone-card.barracks.skin-t3{background:linear-gradient(160deg,#2563eb 0%,#1d4ed8 55%,#1e3a8a 100%);border-color:#93c5fd}
  .vc-zone-card.barracks.skin-t4{background:linear-gradient(160deg,#d97706 0%,#b45309 55%,#78350f 100%);border-color:#fde047}
  .vc-zone-card.expedition{background:linear-gradient(160deg,#4c7a74 0%,#335857 58%,#223c3f 100%)}

  .vc-zone-badge{align-self:flex-start;padding:2px 7px;border-radius:7px;background:rgba(14,24,18,.72);color:#ffe8ad;font-size:10px;font-weight:850;letter-spacing:.2px}
  .vc-zone-visual{display:flex;flex-direction:column;align-items:center;justify-content:center;margin:4px 0;text-align:center}
  .vc-zone-emojis{font-size:23px;line-height:1.2;letter-spacing:2px;filter:drop-shadow(0 3px 4px rgba(0,0,0,.35))}
  .vc-zone-rows{font-size:11.5px;letter-spacing:1px;opacity:.92;margin-top:2px}
  .vc-zone-footer{background:rgba(12,22,16,.68);border-radius:9px;padding:5px 6px;text-align:center}
  .vc-zone-footer b{display:block;font-size:11.5px;color:#fff4d2}
  .vc-zone-footer small{display:block;font-size:10px;color:#cfe0c8;margin-top:1px}

  .vc-city-buildings{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;max-width:880px;width:100%;margin:0 auto}
  .vc-building-card{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0;padding:8px 6px;border:1px solid rgba(225,211,165,.35);border-radius:13px;background:rgba(13,26,28,.7);text-align:center}
  .vc-building-card .icon{font-size:20px}.vc-building-card b{font-size:11.5px;line-height:1.15}.vc-building-card small{min-height:24px;color:#c7d3c4;font-size:10px;line-height:1.2}
  .vc-building-bonus{display:inline-block;padding:2px 6px;border-radius:6px;background:rgba(131,224,190,.18);border:1px solid rgba(131,224,190,.45);color:#98f5ce;font-size:10px;font-weight:850}
  .vc-building-upgrade{width:100%;min-height:42px;border:1px solid #b6d68f;border-radius:10px;background:linear-gradient(145deg,#547c43,#3b5c34);color:#f5ffe9;font-size:10.5px;font-weight:900;line-height:1.2;pointer-events:auto;cursor:pointer;touch-action:manipulation}
  .vc-building-upgrade:disabled{opacity:.45;filter:saturate(.55)}

  .vc-supply-panel{padding:10px 12px;border:1px solid rgba(225,211,165,.38);border-radius:14px;background:rgba(13,26,28,.72);max-width:880px;width:100%;margin:0 auto}
  .vc-supply-head{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px}
  .vc-supply-head b{font-size:12.5px;color:#f4e2b6}
  .vc-supply-head span{font-size:10.5px;font-weight:800;color:#98e3c1;background:rgba(39,139,107,.25);padding:2px 8px;border-radius:7px;border:1px solid rgba(131,224,190,.35)}
  .vc-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
  .vc-action{min-height:48px;border:1px solid rgba(255,255,255,.18);border-radius:11px;color:#f5f3e8;background:linear-gradient(150deg,#334956,#263a47);font:inherit;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2px;cursor:pointer;pointer-events:auto;touch-action:manipulation;box-shadow:0 3px 0 rgba(5,13,19,.3);padding:5px}
  .vc-action b{font-size:11.5px;line-height:1.1}
  .vc-action span{font-size:10px;line-height:1.15;color:#d6e2de;text-align:center}
  .vc-action.wood{background:linear-gradient(150deg,#92713d,#6b542f);border-color:#c9ad72}
  .vc-action.food{background:linear-gradient(150deg,#637b49,#425b3b);border-color:#a4c17f}
  .vc-action.farm{background:linear-gradient(150deg,#77975b,#526d42);border-color:#b0cd83}
  .vc-action:active{transform:translateY(2px);filter:brightness(1.15)}
  .vc-action:disabled{opacity:.44;filter:saturate(.55);cursor:default}

  .vc-guard-panel{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;border:1px solid rgba(225,211,165,.35);border-radius:14px;background:rgba(13,26,28,.7);max-width:880px;width:100%;margin:0 auto}
  .vc-guard-title{flex:1;min-width:160px;display:flex;flex-direction:column;gap:2px}.vc-guard-title b{font-size:13px;color:#f2dfb3}.vc-guard-title small{font-size:11px;color:#c7d3c4}
  .vc-guard-actions{display:flex;gap:6px}.vc-guard-actions button{padding:6px 10px;min-height:40px;border:1px solid #b6d68f;border-radius:10px;background:linear-gradient(145deg,#547c43,#3b5c34);color:#f5ffe9;font-size:11px;font-weight:900;line-height:1.2;pointer-events:auto;cursor:pointer;touch-action:manipulation}.vc-guard-actions button:disabled{opacity:.45}
  .vc-interior-status{min-height:18px;max-width:880px;width:100%;margin:0 auto;color:#e6e3d5;font-size:12px;line-height:1.35;text-align:center}

  .vc-victory{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(8,17,22,.62);pointer-events:auto}
  .vc-victory.show{display:flex}
  .vc-victorycard{width:84%;max-width:460px;padding:24px 18px;text-align:center;border-radius:22px;background:linear-gradient(145deg,#273e47,#182c35);border:1px solid #d8be7b;box-shadow:0 18px 60px #081216}
  .vc-victorycard b{display:block;font-size:24px;color:#f3dfa7;margin-bottom:6px}
  .vc-victorycard span{font-size:15px;color:#d3e0d5}
  .vc-scoreboard{position:absolute;inset:0;z-index:8;display:none;align-items:center;justify-content:center;background:rgba(6,14,20,.72);pointer-events:auto}
  .vc-scoreboard.show{display:flex}
  .vc-scorecard{width:88%;max-width:500px;max-height:78%;overflow:auto;padding:16px;border-radius:20px;background:linear-gradient(145deg,#263f4a,#162c37);border:1px solid rgba(217,195,137,.75);box-shadow:0 20px 60px rgba(0,0,0,.5)}
  .vc-scorehead{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;color:#f1dfaf;font-size:18px;font-weight:900}
  .vc-scoreclose{min-width:76px;min-height:38px;border-radius:10px;border:1px solid #78939a;background:#344d58;color:white;font-size:13px;font-weight:800;pointer-events:auto;touch-action:manipulation}
  .vc-score-row{display:grid;grid-template-columns:12px 1fr auto auto;align-items:center;gap:8px;padding:9px 5px;border-bottom:1px solid rgba(255,255,255,.09);font-size:13px}
  .vc-score-dot{width:11px;height:11px;border-radius:50%}.vc-score-name{font-weight:800}.vc-score-cities{color:#b7c7c6;font-size:11.5px}.vc-score-vp{font-weight:900;color:#ffe39e}
  .vc-deployment{position:absolute;inset:0;z-index:8;display:none;align-items:center;justify-content:center;padding:12px;background:rgba(5,12,18,.76);backdrop-filter:blur(5px);pointer-events:auto}
  .vc-deployment.show{display:flex}
  .vc-deploy-card{width:94%;max-width:480px;padding:16px;border:1px solid rgba(222,196,132,.78);border-radius:20px;background:linear-gradient(150deg,#263f49,#142832);box-shadow:0 20px 70px rgba(0,0,0,.6)}
  .vc-deploy-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px}
  .vc-deploy-kicker{font-size:10.5px;letter-spacing:1.2px;font-weight:900;color:#80dbbd}
  .vc-deploy-title{margin:2px 0 0;font-size:20px;line-height:1.1;color:#f5e5bc;font-weight:900}
  .vc-deploy-close{width:40px;height:40px;border:1px solid #78939a;border-radius:11px;background:#314a55;color:#fff;font-size:22px;pointer-events:auto;touch-action:manipulation}
  .vc-deploy-meta{padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.05);color:#cad8d5;font-size:12px;line-height:1.3}
  .vc-deploy-count-row{display:grid;grid-template-columns:52px 1fr 52px;align-items:center;gap:8px;margin:10px 0 6px;text-align:center}
  .vc-deploy-adjust{width:52px;height:52px;border:1px solid #71929a;border-radius:12px;background:#304b57;color:#fff;font-size:24px;font-weight:800;pointer-events:auto;touch-action:manipulation}
  .vc-deploy-count{display:block;color:#fff0c9;font-size:32px;line-height:1;font-weight:950;font-variant-numeric:tabular-nums}
  .vc-deploy-count-label{display:block;margin-top:3px;color:#aebfbe;font-size:10px;letter-spacing:.8px;font-weight:850}
  .vc-deploy-slider{display:block;width:100%;height:30px;margin:2px 0 0;accent-color:#60d6ac;pointer-events:auto;touch-action:pan-x;cursor:pointer}
  .vc-deploy-limits{display:flex;justify-content:space-between;color:#aebfbe;font-size:11px;font-weight:750;margin-top:-2px}
  .vc-deploy-strength{display:flex;justify-content:space-between;align-items:center;gap:6px;margin:10px 0;padding:8px 10px;border-radius:10px;background:rgba(0,0,0,.18);color:#d7e2dc;font-size:12px;font-weight:800}
  .vc-deploy-strength.can-capture{color:#9bf0cb}.vc-deploy-strength.cannot-capture{color:#f0c18e}
  .vc-deploy-recommended{min-height:36px;padding:5px 9px;border:1px solid rgba(255,255,255,.16);border-radius:8px;background:#405c62;color:#f4e8c7;font-size:10.5px;font-weight:900;pointer-events:auto;touch-action:manipulation}
  .vc-deploy-actions{display:grid;grid-template-columns:1fr 1.35fr;gap:8px;margin-top:10px}
  .vc-deploy-action{min-height:48px;border-radius:12px;border:1px solid #718e95;background:#314a55;color:#fff;font-size:14px;font-weight:900;pointer-events:auto;touch-action:manipulation}
  .vc-deploy-action.confirm{border-color:#83e4bd;background:linear-gradient(145deg,#328773,#206455);color:#f3fff9}
  .vc-capital-action{display:none;width:100%;min-height:34px;margin:0 0 6px;border:1px solid #e59d68;border-radius:10px;background:linear-gradient(145deg,#783e37,#5f302d);color:#fff0df;font:900 11px system-ui,sans-serif;letter-spacing:.3px;pointer-events:auto;touch-action:manipulation}
  .vc-capital-action.visible{display:block}
  .vc-capital-confirm{position:absolute;inset:0;z-index:10;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(7,10,14,.82);backdrop-filter:blur(5px);pointer-events:auto}
  .vc-capital-confirm.show{display:flex}
  .vc-capital-card{width:90%;max-width:460px;padding:20px 16px;border:1px solid #e49b6d;border-radius:18px;background:linear-gradient(150deg,#432d31,#202d36);box-shadow:0 20px 70px rgba(0,0,0,.7);text-align:center}
  .vc-capital-icon{font-size:34px}.vc-capital-title{margin:6px 0 8px;color:#ffe0c5;font-size:19px;font-weight:950}
  .vc-capital-copy{margin:0 0 14px;color:#d4d8d6;font-size:13px;line-height:1.45}
  .vc-capital-buttons{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .vc-capital-buttons button{min-height:48px;border-radius:11px;border:1px solid #79898e;background:#354850;color:#fff;font-size:13px;font-weight:900;pointer-events:auto;touch-action:manipulation}
  .vc-capital-buttons .danger{border-color:#f2b18a;background:linear-gradient(145deg,#a05245,#7a352f);color:#fff6ec}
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

function createProceduralSurfaceMaps(THREE) {
  const makeCanvas = (size, drawFn) => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    drawFn(ctx, size);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  };

  const stoneBump = makeCanvas(256, (ctx, s) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, s, s);
    const rows = 8;
    const rowH = s / rows;
    for (let r = 0; r < rows; r += 1) {
      const cols = 4;
      const colW = s / cols;
      const offset = (r % 2) * (colW * 0.5);
      for (let c = -1; c <= cols; c += 1) {
        const bx = c * colW + offset;
        const by = r * rowH;
        const shade = 115 + Math.floor(Math.sin(r * 13.7 + c * 29.3) * 35 + 35);
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);
      }
    }
  });
  stoneBump.repeat.set(2, 2);

  const woodBump = makeCanvas(256, (ctx, s) => {
    ctx.fillStyle = '#7e7e7e';
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 2) {
      const wave = Math.sin(x * 0.14) * 22 + Math.cos(x * 0.37) * 14;
      const v = Math.max(40, Math.min(220, Math.floor(128 + wave)));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, 0, 2, s);
    }
  });

  const armorBump = makeCanvas(128, (ctx, s) => {
    ctx.fillStyle = '#7d7d7d';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#b4b4b4';
    for (let y = 0; y < s; y += 16) {
      ctx.fillRect(0, y + 2, s, 6);
      ctx.fillStyle = '#585858';
      ctx.fillRect(0, y + 9, s, 2);
      ctx.fillStyle = '#b4b4b4';
    }
    ctx.fillStyle = '#e0e0e0';
    for (let y = 5; y < s; y += 16) {
      for (let x = 8; x < s; x += 16) {
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  return { stoneBump, woodBump, armorBump };
}

function createSoftParticleTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.42, 'rgba(255, 248, 224, 0.62)');
  grad.addColorStop(1, 'rgba(255, 248, 224, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRoundedLabel(THREE, width = 256, height = 88) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 20;
  return { canvas, context, texture, sprite };
}

function drawActionMarker(context, markerType) {
  if (!markerType) return;
  const x = 230;
  const y = 62;
  const attackable = markerType === 'attackable';
  const capital = markerType === 'capital';
  context.save();
  context.beginPath();
  context.arc(x, y, 17, 0, Math.PI * 2);
  context.fillStyle = attackable ? '#278b6b' : capital ? '#39729a' : '#874552';
  context.fill();
  context.strokeStyle = 'rgba(255,255,255,.8)';
  context.lineWidth = 2;
  context.stroke();
  context.lineCap = 'round';

  if (attackable) {
    context.strokeStyle = '#ffffff';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(x - 8, y - 9);
    context.lineTo(x + 8, y + 7);
    context.moveTo(x + 8, y - 9);
    context.lineTo(x - 8, y + 7);
    context.moveTo(x - 3, y - 1);
    context.lineTo(x - 8, y + 3);
    context.moveTo(x + 3, y - 1);
    context.lineTo(x + 8, y + 3);
    context.moveTo(x + 5, y + 4);
    context.lineTo(x + 8, y + 8);
    context.moveTo(x - 5, y + 4);
    context.lineTo(x - 8, y + 8);
    context.stroke();
  } else if (capital) {
    context.fillStyle = '#ffffff';
    context.strokeStyle = '#ffffff';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x, y - 11);
    context.lineTo(x + 9, y - 7);
    context.lineTo(x + 7, y + 3);
    context.lineTo(x, y + 10);
    context.lineTo(x - 7, y + 3);
    context.lineTo(x - 9, y - 7);
    context.closePath();
    context.fill();
    context.stroke();
    context.strokeStyle = '#39729a';
    context.lineWidth = 2.4;
    context.beginPath();
    context.moveTo(x - 4, y - 1);
    context.lineTo(x - 1, y + 2);
    context.lineTo(x + 5, y - 4);
    context.stroke();
  } else {
    context.strokeStyle = '#ffffff';
    context.lineWidth = 3;
    context.beginPath();
    context.arc(x, y - 2, 6.5, Math.PI, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.roundRect(x - 8, y - 2, 16, 13, 3);
    context.fill();
    context.fillStyle = '#874552';
    context.beginPath();
    context.arc(x, y + 3, 1.7, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function paintLabel(label, title, detail, tint, markerType = null) {
  const { canvas, context } = label;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = 'rgba(17,29,38,0.9)';
  context.beginPath();
  context.roundRect(4, 5, canvas.width - 8, canvas.height - 10, 18);
  context.fill();
  context.strokeStyle = tint;
  context.lineWidth = 4;
  context.stroke();
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#f4e7c5';
  context.font = 'bold 26px system-ui, sans-serif';
  context.fillText(title, canvas.width / 2, 31, canvas.width - 22);
  context.fillStyle = '#d6e4dc';
  context.font = 'bold 22px system-ui, sans-serif';
  context.fillText(detail, markerType ? 112 : canvas.width / 2, 62, markerType ? 190 : canvas.width - 22);
  drawActionMarker(context, markerType);
  label.texture.needsUpdate = true;
}

function createContactShadow(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 6, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(18,26,16,0.58)');
  gradient.addColorStop(0.5, 'rgba(30,44,24,0.3)');
  gradient.addColorStop(1, 'rgba(30,44,24,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  const geometry = new THREE.CircleGeometry(1, 24);
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide });
  return { geometry, material, texture };
}

function createFortressGroundBlend(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
  grad.addColorStop(0, 'rgba(134, 114, 78, 0.92)');
  grad.addColorStop(0.48, 'rgba(98, 114, 66, 0.76)');
  grad.addColorStop(0.78, 'rgba(78, 106, 56, 0.36)');
  grad.addColorStop(1, 'rgba(78, 106, 56, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = 'rgba(158, 134, 92, 0.65)';
  ctx.beginPath();
  ctx.ellipse(64, 92, 13, 24, 0, 0, Math.PI * 2);
  ctx.fill();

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
    + 0.26 * noise2D(x * 2.1, y * 2.1)
    + 0.14 * noise2D(x * 4.3, y * 4.3)
    + 0.08 * noise2D(x * 8.7, y * 8.7)
  );

  const baseSize = 512;
  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = baseSize;
  baseCanvas.height = baseSize;
  const baseCtx = baseCanvas.getContext('2d');
  const img = baseCtx.createImageData(baseSize, baseSize);

  for (let y = 0; y < baseSize; y += 1) {
    for (let x = 0; x < baseSize; x += 1) {
      const nx = (x / baseSize) * 9.5;
      const ny = (y / baseSize) * 9.5;
      const elevation = fbm(nx, ny);
      const patch = noise2D(nx * 3.4 + 11.2, ny * 3.4 - 4.7);
      const t = Math.max(0, Math.min(1, elevation * 0.72 + patch * 0.28));

      let r; let g; let b;
      if (t < 0.36) {
        const k = t / 0.36;
        r = 68 + (98 - 68) * k;
        g = 100 + (130 - 100) * k;
        b = 44 + (54 - 44) * k;
      } else if (t < 0.72) {
        const k = (t - 0.36) / 0.36;
        r = 98 + (142 - 98) * k;
        g = 130 + (158 - 130) * k;
        b = 54 + (72 - 54) * k;
      } else {
        const k = (t - 0.72) / 0.28;
        r = 142 + (166 - 142) * k;
        g = 158 + (168 - 158) * k;
        b = 72 + (98 - 72) * k;
      }
      const idx = (y * baseSize + x) * 4;
      img.data[idx] = r;
      img.data[idx + 1] = g;
      img.data[idx + 2] = b;
      img.data[idx + 3] = 255;
    }
  }
  baseCtx.putImageData(img, 0, 0);
  ctx.drawImage(baseCanvas, 0, 0, size, size);

  const toTex = (world) => ({
    x: ((world.x / (40.1 * 2)) + 0.5) * size,
    y: ((world.z / (39.9 * 2)) + 0.5) * size
  });

  const cityPoints = new Map();
  for (const city of territories) {
    cityPoints.set(city.id, toTex(worldPosition(city)));
  }

  for (const pt of cityPoints.values()) {
    const rocky = ctx.createRadialGradient(pt.x, pt.y, 4, pt.x, pt.y, 34);
    rocky.addColorStop(0, 'rgba(136, 134, 114, 0.85)');
    rocky.addColorStop(0.55, 'rgba(148, 144, 112, 0.55)');
    rocky.addColorStop(1, 'rgba(148, 144, 112, 0)');
    ctx.fillStyle = rocky;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 34, 0, Math.PI * 2);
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
      const bend = (((city.id * 17 + neighborId * 31) % 2 === 0) ? 1 : -1) * Math.min(26, dist * 0.18);
      const ctrlX = (from.x + to.x) * 0.5 + (-dy / dist) * bend;
      const ctrlY = (from.y + to.y) * 0.5 + (dx / dist) * bend;

      ctx.strokeStyle = 'rgba(122, 112, 72, 0.48)';
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, to.x, to.y);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(206, 194, 138, 0.78)';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, to.x, to.y);
      ctx.stroke();
    }
  }

  const isNearCity = (px, py, minDist = 36) => {
    for (const pt of cityPoints.values()) {
      if (Math.hypot(px - pt.x, py - pt.y) < minDist) return true;
    }
    return false;
  };

  for (let i = 0; i < 4200; i += 1) {
    const px = hash(i * 1.13, 3.7) * size;
    const py = hash(7.9, i * 1.71) * size;
    if (isNearCity(px, py, 34)) continue;

    const forestDensity = fbm((px / size) * 11 + 4.2, (py / size) * 11 - 2.8);
    if (forestDensity < 0.46) continue;

    const treeR = 4.5 + hash(i, 9.1) * 6.5;
    ctx.fillStyle = 'rgba(20, 36, 18, 0.42)';
    ctx.beginPath();
    ctx.arc(px + treeR * 0.38, py + treeR * 0.42, treeR * 1.05, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = forestDensity > 0.62 ? '#294d25' : '#386330';
    ctx.beginPath();
    ctx.arc(px, py, treeR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(104, 146, 72, 0.55)';
    ctx.beginPath();
    ctx.arc(px - treeR * 0.25, py - treeR * 0.25, treeR * 0.52, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createIslandLayer(THREE, scene, options) {
  const { radiusX, radiusZ, y, phase = 0, material, centerX = 0, centerZ = 0, receiveShadow = false } = options;
  const shape = new THREE.Shape();
  const steps = 84;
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
  island.receiveShadow = receiveShadow;
  scene.add(island);
  return island;
}

function createLake(THREE, scene, centerX, centerZ, radiusX, radiusZ, sandMaterial, waterMaterial) {
  const shore = new THREE.Mesh(new THREE.CircleGeometry(1, 40), sandMaterial);
  shore.rotation.x = -Math.PI / 2;
  shore.position.set(centerX, -0.065, centerZ);
  shore.scale.set(radiusX + 0.16, radiusZ + 0.16, 1);
  shore.receiveShadow = true;
  scene.add(shore);
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 40), waterMaterial);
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
      const count = Math.max(5, Math.floor(distance / 0.23));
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

function createTerritoryRegions(THREE, scene, territories, positions, config) {
  const islandPolygon = [];
  for (let i = 0; i < 80; i += 1) {
    const angle = (i / 80) * Math.PI * 2;
    const ripple = 1 + 0.035 * Math.sin(angle * 3 + 0.3) + 0.025 * Math.cos(angle * 7 - 0.3) + 0.012 * Math.sin(angle * 11 + 0.6);
    islandPolygon.push({ x: Math.cos(angle) * 40.1 * ripple, z: Math.sin(angle) * 39.9 * ripple });
  }
  const regions = new Map();
  for (const city of territories) {
    const center = positions.get(city.id);
    let polygon = islandPolygon.map((point) => ({ ...point }));
    for (const otherCity of territories) {
      if (otherCity.id === city.id) continue;
      polygon = clipRegionToBisector(polygon, center, positions.get(otherCity.id));
      if (polygon.length < 3) break;
    }
    if (polygon.length < 3) continue;
    const shape = new THREE.Shape();
    shape.moveTo(polygon[0].x, -polygon[0].z);
    for (let i = 1; i < polygon.length; i += 1) shape.lineTo(polygon[i].x, -polygon[i].z);
    shape.closePath();
    const fill = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshBasicMaterial({ color: ownerColor(city.owner, config), transparent: true, opacity: city.owner === 'neutral' ? 0.025 : 0.075, side: THREE.DoubleSide, depthWrite: false })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = -0.075;
    fill.renderOrder = 1;
    scene.add(fill);
    const lineGeometry = new THREE.BufferGeometry().setFromPoints(polygon.map((point) => new THREE.Vector3(point.x, -0.022, point.z)));
    const line = new THREE.LineLoop(lineGeometry, new THREE.LineDashedMaterial({
      color: ownerColor(city.owner, config), dashSize: 0.24, gapSize: 0.14,
      transparent: true, opacity: city.owner === 'neutral' ? 0.22 : 0.7, depthWrite: false
    }));
    line.computeLineDistances();
    line.renderOrder = 4;
    scene.add(line);
    regions.set(city.id, { fill, line, owner: city.owner, tint: ownerColor(city.owner, config) });
  }
  return regions;
}

function disposeTerritoryRegions(scene, regions) {
  for (const region of regions.values()) {
    scene.remove(region.fill);
    scene.remove(region.line);
    region.fill.geometry.dispose();
    region.fill.material.dispose();
    region.line.geometry.dispose();
    region.line.material.dispose();
  }
}

function createFortress(THREE, owner, config, level = 1, surfaceMaps = null) {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({
    color: '#c4bfa6',
    roughness: 0.88,
    metalness: 0.05,
    bumpMap: surfaceMaps?.stoneBump || null,
    bumpScale: 0.024
  });
  const shadowStone = new THREE.MeshStandardMaterial({
    color: '#7a7564',
    roughness: 0.96,
    bumpMap: surfaceMaps?.stoneBump || null,
    bumpScale: 0.028
  });
  const earthMound = new THREE.MeshStandardMaterial({ color: '#6b7b4c', roughness: 0.98 });
  const wood = new THREE.MeshStandardMaterial({
    color: '#987047',
    roughness: 0.86,
    bumpMap: surfaceMaps?.woodBump || null,
    bumpScale: 0.018
  });
  const darkWood = new THREE.MeshStandardMaterial({
    color: '#5b422f',
    roughness: 0.9,
    bumpMap: surfaceMaps?.woodBump || null,
    bumpScale: 0.018
  });
  const roof = new THREE.MeshStandardMaterial({ color: level >= 5 ? '#c89a4c' : '#765844', roughness: 0.72, metalness: level >= 5 ? 0.35 : 0.06 });
  const gold = new THREE.MeshStandardMaterial({ color: '#f0c465', roughness: 0.32, metalness: 0.72 });
  const flag = new THREE.MeshStandardMaterial({ color: ownerColor(owner, config), side: THREE.DoubleSide, roughness: 0.65 });
  const torchMaterial = new THREE.MeshStandardMaterial({ color: '#ffcb57', emissive: '#ff6d24', emissiveIntensity: 2.1, roughness: 0.3 });
  const body = new THREE.Group();
  const flagCloths = [];
  const torches = [];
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
  const addBanner = (parent, x, y, z, width = 0.26, height = 0.16) => {
    addMesh(parent, new THREE.CylinderGeometry(0.014, 0.021, height * 2.1, 5), shadowStone, x, y, z);
    const cloth = addMesh(parent, new THREE.PlaneGeometry(width, height), flag, x + width * 0.34, y + height * 0.63, z);
    cloth.userData.wavePhase = x * 3 + z * 2;
    flagCloths.push(cloth);
  };
  const addTower = (parent, x, z, height, capMaterial = roof, flagged = false) => {
    const tower = addMesh(parent, new THREE.CylinderGeometry(0.135, 0.17, height, 7), stone, x, 0.18 + height / 2, z);
    tower.rotation.y = Math.PI / 8;
    const capHeight = Math.max(0.22, height * 0.42);
    addMesh(parent, new THREE.ConeGeometry(0.205, capHeight, 7), capMaterial, x, 0.18 + height + capHeight / 2 - 0.02, z);
    if (flagged) addBanner(parent, x + 0.13, 0.18 + height + capHeight + 0.12, z, 0.24, 0.14);
  };

  const foundation = new THREE.Group();
  body.add(foundation);
  addMesh(foundation, new THREE.CylinderGeometry(0.76, 0.96, 0.08, 16), earthMound, 0, 0.03, 0);
  addMesh(foundation, new THREE.CylinderGeometry(0.62, 0.78, 0.09, 14), shadowStone, 0, 0.065, 0);
  const rockAngles = [0.2, 0.95, 1.7, 2.5, 3.3, 4.1, 4.9, 5.6];
  for (let i = 0; i < rockAngles.length; i += 1) {
    const ang = rockAngles[i];
    const r = 0.72 + (i % 2) * 0.08;
    addMesh(foundation, new THREE.DodecahedronGeometry(0.065 + (i % 3) * 0.015, 0), shadowStone, Math.cos(ang) * r, 0.04, Math.sin(ang) * r, ang);
  }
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
  for (const x of [-0.16, 0.16]) {
    addMesh(barracks, new THREE.BoxGeometry(0.075, 0.09, 0.025), shadowStone, x, 0.47, 0.25);
  }
  addMesh(barracks, new THREE.BoxGeometry(0.1, 0.24, 0.1), shadowStone, -0.17, 0.89, -0.12);
  for (const x of [-0.48, -0.25, 0.25, 0.48]) {
    addMesh(barracks, new THREE.ConeGeometry(0.055, 0.25, 5), wood, x, 0.19, 0.43);
  }
  addBanner(barracks, 0.35, 0.74, -0.12, 0.24, 0.15);
  const torchGeometry = new THREE.SphereGeometry(0.055, 7, 6);
  const barracksTorch = addMesh(barracks, torchGeometry, torchMaterial, 0.32, 0.36, 0.29);
  torches.push(barracksTorch);
  mergeStaticMeshes(THREE, barracks, new Set([...flagCloths, ...torches]));

  if (level >= 2) {
    const keep = new THREE.Group();
    body.add(keep);
    addMesh(keep, new THREE.BoxGeometry(0.64, 0.18, 0.68), shadowStone, 0.16, 0.18, -0.12);
    addMesh(keep, new THREE.BoxGeometry(0.48, 0.82, 0.48), stone, 0.16, 0.66, -0.12);
    addMesh(keep, new THREE.ConeGeometry(0.39, 0.34, 4), roof, 0.16, 1.24, -0.12, Math.PI / 4);
    addMesh(keep, new THREE.BoxGeometry(0.1, 0.15, 0.025), shadowStone, 0.16, 0.7, 0.128);
    addMesh(keep, new THREE.BoxGeometry(0.19, 0.29, 0.04), darkWood, 0.16, 0.34, 0.135);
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
    addMesh(walls, new THREE.BoxGeometry(0.32, 0.4, 0.15), darkWood, 0, 0.34, 0.63);
    addMesh(walls, new THREE.BoxGeometry(0.52, 0.12, 0.2), stone, 0, 0.61, 0.62);
    for (const [x, z] of [[-0.33, -0.58], [0.33, -0.58], [-0.33, 0.58], [0.33, 0.58]]) {
      addMesh(walls, new THREE.BoxGeometry(0.12, 0.11, 0.12), stone, x, 0.57, z);
    }
    mergeStaticMeshes(THREE, walls, new Set(flagCloths));
  }

  if (level >= 4) {
    const highKeep = new THREE.Group();
    body.add(highKeep);
    addMesh(highKeep, new THREE.BoxGeometry(0.54, 0.16, 0.56), shadowStone, 0, 0.3, -0.08);
    addMesh(highKeep, new THREE.BoxGeometry(0.4, 1.08, 0.4), stone, 0, 0.86, -0.08);
    addMesh(highKeep, new THREE.ConeGeometry(0.37, 0.38, 4), roof, 0, 1.59, -0.08, Math.PI / 4);
    for (const y of [0.64, 1.0, 1.31]) {
      addMesh(highKeep, new THREE.BoxGeometry(0.09, 0.14, 0.025), shadowStone, 0, y, 0.132);
    }
    addMesh(highKeep, new THREE.BoxGeometry(0.09, 0.13, 0.025), shadowStone, -0.11, 0.45, 0.132);
    addMesh(highKeep, new THREE.BoxGeometry(0.09, 0.13, 0.025), shadowStone, 0.11, 0.45, 0.132);
    addBanner(highKeep, 0.24, 1.65, -0.08, 0.28, 0.17);
    mergeStaticMeshes(THREE, highKeep, new Set(flagCloths));
  }

  if (level >= 5) {
    const royalAccents = new THREE.Group();
    body.add(royalAccents);
    for (const [x, z] of [[-0.58, -0.58], [0.58, 0.58]]) addTower(royalAccents, x, z, 0.91, roof, true);
    addMesh(royalAccents, new THREE.ConeGeometry(0.1, 0.28, 6), gold, 0, 1.92, -0.08);
    addMesh(royalAccents, new THREE.SphereGeometry(0.07, 8, 6), gold, 0, 2.08, -0.08);
    if (level >= 10) {
      addMesh(royalAccents, new THREE.TorusGeometry(0.24, 0.035, 6, 12), gold, 0, 1.64, -0.08);
      addBanner(royalAccents, -0.35, 1.35, 0.33, 0.24, 0.16);
    }
    mergeStaticMeshes(THREE, royalAccents, new Set(flagCloths));
  }

  group.userData.body = body;
  group.userData.flagMaterial = flag;
  group.userData.flagCloths = flagCloths;
  group.userData.torchMaterial = torchMaterial;
  group.userData.torches = torches;
  return group;
}

function disposeObjectTree(root) {
  const geometries = new Set();
  const materials = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    const assigned = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
    for (const material of assigned) materials.add(material);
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
  const lower = new THREE.Mesh(new THREE.ConeGeometry(0.43, 0.75, 7), materials.leaves);
  lower.position.y = 0.77;
  lower.castShadow = true;
  lower.receiveShadow = true;
  tree.add(lower);
  const upper = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.64, 7), materials.leavesLight);
  upper.position.y = 1.18;
  upper.castShadow = true;
  tree.add(upper);
  tree.userData.lowerCanopy = lower;
  tree.userData.upperCanopy = upper;
  return tree;
}

function createDeer(THREE, materials) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), materials.animal);
  body.scale.set(1.35, 0.72, 0.74);
  body.position.y = 0.48;
  body.castShadow = true;
  group.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 0.38, 7), materials.animal);
  neck.position.set(0.25, 0.66, 0);
  neck.rotation.z = -0.38;
  neck.castShadow = true;
  group.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 7), materials.animalLight);
  head.position.set(0.39, 0.82, 0);
  head.castShadow = true;
  group.add(head);
  for (const x of [-0.15, 0.16]) {
    for (const z of [-0.13, 0.13]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.36, 5), materials.animalDark);
      leg.position.set(x, 0.2, z);
      leg.castShadow = true;
      group.add(leg);
    }
  }
  for (const z of [-0.06, 0.06]) {
    const antler = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.25, 4), materials.animalLight);
    antler.position.set(0.38, 1.0, z);
    antler.rotation.z = -0.3;
    group.add(antler);
  }
  return group;
}

function createFarmField(THREE, materials) {
  const field = new THREE.Group();
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.7, 20), new THREE.MeshStandardMaterial({ color: '#765b3d', roughness: 1 }));
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.012;
  soil.scale.set(0.95, 0.62, 1);
  soil.receiveShadow = true;
  field.add(soil);
  const stem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.022, 0.04, 0.42, 5), materials.wood, 12);
  const leaf = new THREE.InstancedMesh(new THREE.ConeGeometry(0.11, 0.22, 4), materials.leavesLight, 12);
  stem.castShadow = true;
  leaf.castShadow = true;
  const dummy = new THREE.Object3D();
  let index = 0;
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      const x = (column - 1.5) * 0.25;
      const z = (row - 1) * 0.27;
      dummy.position.set(x, 0.23, z);
      dummy.rotation.set(0, 0, ((row + column) % 2 ? 1 : -1) * 0.08);
      dummy.scale.set(1, 0.8 + ((row + column) % 3) * 0.1, 1);
      dummy.updateMatrix();
      stem.setMatrixAt(index, dummy.matrix);
      dummy.position.y = 0.39;
      dummy.scale.setScalar(0.7 + ((row + column) % 3) * 0.12);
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

/* ============================================================================
 * HIGH-DETAIL 3D WARRIOR, SHIELD, CAPE & WARHORSE BUILDERS (WITH SHARED GEOMETRY)
 * ========================================================================== */
function createUnitGeometryCache(THREE) {
  return {
    boot: new THREE.BoxGeometry(0.068, 0.14, 0.105),
    greave: new THREE.CylinderGeometry(0.036, 0.032, 0.15, 8),
    hip: new THREE.CylinderGeometry(0.095, 0.105, 0.11, 10),
    belt: new THREE.CylinderGeometry(0.102, 0.106, 0.038, 10),
    buckle: new THREE.BoxGeometry(0.042, 0.038, 0.025),
    torso: new THREE.CylinderGeometry(0.118, 0.092, 0.24, 10),
    cuirass: new THREE.CylinderGeometry(0.126, 0.098, 0.21, 10),
    chestPlate: new THREE.SphereGeometry(0.11, 10, 8, 0, Math.PI, 0.2, Math.PI * 0.6),
    pauldron: new THREE.SphereGeometry(0.065, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    arm: new THREE.CylinderGeometry(0.032, 0.028, 0.21, 8),
    gauntlet: new THREE.CylinderGeometry(0.036, 0.034, 0.09, 8),
    neck: new THREE.CylinderGeometry(0.038, 0.046, 0.06, 8),
    head: new THREE.SphereGeometry(0.076, 12, 10),
    nose: new THREE.ConeGeometry(0.015, 0.032, 5),
    helmetDome: new THREE.SphereGeometry(0.086, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    helmetRim: new THREE.CylinderGeometry(0.092, 0.096, 0.024, 12),
    nasalGuard: new THREE.BoxGeometry(0.016, 0.065, 0.018),
    crest: new THREE.BoxGeometry(0.024, 0.085, 0.13),
    cape: new THREE.PlaneGeometry(0.24, 0.34, 2, 3),
    shieldDisk: new THREE.CylinderGeometry(0.155, 0.155, 0.022, 16),
    shieldRim: new THREE.TorusGeometry(0.155, 0.014, 6, 18),
    shieldBoss: new THREE.SphereGeometry(0.042, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    spearShaft: new THREE.CylinderGeometry(0.012, 0.015, 0.72, 6),
    spearTip: new THREE.ConeGeometry(0.032, 0.14, 6),
    spearCollar: new THREE.CylinderGeometry(0.02, 0.02, 0.028, 6),
    axeShaft: new THREE.CylinderGeometry(0.015, 0.02, 0.48, 6),
    axeHead: new THREE.BoxGeometry(0.16, 0.09, 0.026),
    hoeShaft: new THREE.CylinderGeometry(0.015, 0.02, 0.5, 6),
    hoeBlade: new THREE.BoxGeometry(0.17, 0.045, 0.032),

    // Warhorse geometries
    horseBarrel: new THREE.CylinderGeometry(0.21, 0.22, 0.56, 14),
    horseChest: new THREE.SphereGeometry(0.225, 12, 10),
    horseRump: new THREE.SphereGeometry(0.22, 12, 10),
    horseNeck: new THREE.CylinderGeometry(0.105, 0.175, 0.42, 12),
    horseHead: new THREE.BoxGeometry(0.14, 0.15, 0.24),
    horseSnout: new THREE.BoxGeometry(0.105, 0.105, 0.15),
    horseEar: new THREE.ConeGeometry(0.026, 0.075, 5),
    horseMane: new THREE.BoxGeometry(0.04, 0.36, 0.09),
    horseTail: new THREE.ConeGeometry(0.048, 0.38, 7),
    horseUpperLeg: new THREE.CylinderGeometry(0.052, 0.038, 0.24, 8),
    horseLowerLeg: new THREE.CylinderGeometry(0.034, 0.028, 0.22, 8),
    horseHoof: new THREE.CylinderGeometry(0.034, 0.04, 0.05, 8),
    horseSaddle: new THREE.BoxGeometry(0.25, 0.09, 0.28),
    horseBardingChest: new THREE.SphereGeometry(0.238, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    horseChamfron: new THREE.BoxGeometry(0.15, 0.12, 0.25)
  };
}

function createSoldier(THREE, materials, toolType = 'spear', barracksLevel = 1, unitGeo = null) {
  const g = unitGeo || createUnitGeometryCache(THREE);
  const skin = getBarracksSkinInfo(barracksLevel);
  const soldier = new THREE.Group();

  const armorMat = skin.armorHex
    ? new THREE.MeshStandardMaterial({
      color: skin.armorHex,
      metalness: 0.78,
      roughness: 0.24,
      bumpMap: materials.armorBump || null,
      bumpScale: 0.015
    })
    : null;
  const trimMat = new THREE.MeshStandardMaterial({
    color: skin.trimHex,
    metalness: skin.tier >= 2 ? 0.82 : 0.35,
    roughness: 0.26
  });
  const weaponMat = skin.tier >= 2
    ? new THREE.MeshStandardMaterial({ color: skin.weaponHex, metalness: 0.86, roughness: 0.18 })
    : materials.metal;

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.052, 0.18, 0);
  const lGreave = new THREE.Mesh(g.greave, armorMat || materials.boots);
  lGreave.position.y = -0.04;
  lGreave.castShadow = true;
  const lBoot = new THREE.Mesh(g.boot, materials.boots);
  lBoot.position.set(0, -0.12, 0.018);
  lBoot.castShadow = true;
  leftLeg.add(lGreave, lBoot);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.052, 0.18, 0);
  const rGreave = new THREE.Mesh(g.greave, armorMat || materials.boots);
  rGreave.position.y = -0.04;
  rGreave.castShadow = true;
  const rBoot = new THREE.Mesh(g.boot, materials.boots);
  rBoot.position.set(0, -0.12, 0.018);
  rBoot.castShadow = true;
  rightLeg.add(rGreave, rBoot);
  soldier.add(leftLeg, rightLeg);

  const upperBody = new THREE.Group();
  upperBody.position.y = 0.21;
  soldier.add(upperBody);

  const hip = new THREE.Mesh(g.hip, materials.soldierBody);
  hip.position.y = 0.03;
  hip.castShadow = true;
  upperBody.add(hip);

  const belt = new THREE.Mesh(g.belt, materials.boots);
  belt.position.y = 0.075;
  upperBody.add(belt);

  const buckle = new THREE.Mesh(g.buckle, trimMat);
  buckle.position.set(0, 0.075, 0.102);
  upperBody.add(buckle);

  const torso = new THREE.Mesh(g.torso, materials.soldierBody);
  torso.position.y = 0.19;
  torso.scale.set(1.06, 1, 0.82);
  torso.castShadow = true;
  upperBody.add(torso);

  if (armorMat) {
    const cuirass = new THREE.Mesh(g.cuirass, armorMat);
    cuirass.position.y = 0.195;
    cuirass.scale.set(1.08, 1, 0.85);
    cuirass.castShadow = true;
    upperBody.add(cuirass);

    const chestPlate = new THREE.Mesh(g.chestPlate, armorMat);
    chestPlate.position.set(0, 0.21, 0.02);
    chestPlate.scale.set(1.05, 0.95, 0.85);
    upperBody.add(chestPlate);
  }

  let cape = null;
  if (skin.capeHex) {
    const capeMat = new THREE.MeshStandardMaterial({
      color: skin.capeHex,
      roughness: 0.72,
      side: THREE.DoubleSide
    });
    cape = new THREE.Mesh(g.cape, capeMat);
    cape.position.set(0, 0.14, -0.105);
    cape.rotation.x = 0.22;
    cape.castShadow = true;
    upperBody.add(cape);
  }

  const neck = new THREE.Mesh(g.neck, materials.skin);
  neck.position.y = 0.325;
  upperBody.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 0.39;
  upperBody.add(headGroup);

  const head = new THREE.Mesh(g.head, materials.skin);
  head.castShadow = true;
  headGroup.add(head);

  const nose = new THREE.Mesh(g.nose, materials.skin);
  nose.position.set(0, -0.005, 0.075);
  nose.rotation.x = Math.PI / 2;
  headGroup.add(nose);

  const helmetMat = armorMat || materials.helmet;
  const helmet = new THREE.Mesh(g.helmetDome, helmetMat);
  helmet.position.y = 0.015;
  helmet.castShadow = true;
  headGroup.add(helmet);

  const rim = new THREE.Mesh(g.helmetRim, trimMat);
  rim.position.y = 0.012;
  headGroup.add(rim);

  if (skin.tier >= 2) {
    const nasal = new THREE.Mesh(g.nasalGuard, trimMat);
    nasal.position.set(0, -0.018, 0.088);
    headGroup.add(nasal);
  }

  if (skin.crest && skin.crestHex) {
    const crestMat = new THREE.MeshStandardMaterial({ color: skin.crestHex, roughness: 0.48 });
    const crest = new THREE.Mesh(g.crest, crestMat);
    crest.position.set(0, 0.105, -0.01);
    crest.castShadow = true;
    headGroup.add(crest);
  }

  const rightArmGroup = new THREE.Group();
  rightArmGroup.position.set(0.145, 0.285, 0);
  upperBody.add(rightArmGroup);

  if (armorMat) {
    const rPauldron = new THREE.Mesh(g.pauldron, armorMat);
    rPauldron.position.set(0.01, 0.01, 0);
    rPauldron.rotation.z = -0.35;
    rPauldron.castShadow = true;
    rightArmGroup.add(rPauldron);
  }

  const rArm = new THREE.Mesh(g.arm, materials.soldierBody);
  rArm.position.set(0.015, -0.09, 0.03);
  rArm.rotation.x = -0.45;
  rArm.castShadow = true;
  rightArmGroup.add(rArm);

  if (armorMat) {
    const rGauntlet = new THREE.Mesh(g.gauntlet, armorMat);
    rGauntlet.position.set(0.018, -0.15, 0.06);
    rGauntlet.rotation.x = -0.45;
    rightArmGroup.add(rGauntlet);
  }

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
    spear.castShadow = true;
    tool.add(spear);
    const collar = new THREE.Mesh(g.spearCollar, trimMat);
    collar.position.set(0, 0.44, 0.068);
    collar.rotation.x = 0.22;
    tool.add(collar);
    const point = new THREE.Mesh(g.spearTip, weaponMat);
    point.position.set(0, 0.53, 0.088);
    point.rotation.x = 0.22;
    point.castShadow = true;
    tool.add(point);
  }
  rightArmGroup.add(tool);

  const leftArmGroup = new THREE.Group();
  leftArmGroup.position.set(-0.145, 0.285, 0);
  upperBody.add(leftArmGroup);

  if (armorMat) {
    const lPauldron = new THREE.Mesh(g.pauldron, armorMat);
    lPauldron.position.set(-0.01, 0.01, 0);
    lPauldron.rotation.z = 0.35;
    lPauldron.castShadow = true;
    leftArmGroup.add(lPauldron);
  }

  const lArm = new THREE.Mesh(g.arm, materials.soldierBody);
  lArm.position.set(-0.015, -0.085, 0.04);
  lArm.rotation.x = -0.65;
  lArm.castShadow = true;
  leftArmGroup.add(lArm);

  if (toolType === 'spear') {
    const shieldGroup = new THREE.Group();
    shieldGroup.position.set(-0.04, -0.12, 0.11);
    shieldGroup.rotation.set(-0.15, -0.32, 0);
    const shieldScale = skin.tier >= 3 ? 1.15 : skin.tier === 2 ? 1.02 : 0.85;
    shieldGroup.scale.set(shieldScale, shieldScale * (skin.tier >= 3 ? 1.24 : 1), 1);

    const shieldMat = new THREE.MeshStandardMaterial({
      color: skin.shieldHex,
      roughness: skin.tier >= 2 ? 0.38 : 0.82,
      metalness: skin.tier >= 2 ? 0.55 : 0.08
    });
    const disk = new THREE.Mesh(g.shieldDisk, shieldMat);
    disk.rotation.x = Math.PI / 2;
    disk.castShadow = true;
    shieldGroup.add(disk);

    const sRim = new THREE.Mesh(g.shieldRim, trimMat);
    shieldGroup.add(sRim);

    const boss = new THREE.Mesh(g.shieldBoss, trimMat);
    boss.rotation.x = Math.PI / 2;
    boss.position.z = 0.008;
    shieldGroup.add(boss);

    leftArmGroup.add(shieldGroup);
  }

  soldier.userData.tool = rightArmGroup;
  soldier.userData.leftLeg = leftLeg;
  soldier.userData.rightLeg = rightLeg;
  soldier.userData.leftArm = leftArmGroup;
  soldier.userData.rightArm = rightArmGroup;
  soldier.userData.cape = cape;
  return soldier;
}

function createGarrisonSoldier(THREE, bodyMaterial, helmetMaterial, weaponMaterial, barracksLevel = 1, unitGeo = null) {
  const customMaterials = {
    soldierBody: bodyMaterial,
    skin: new THREE.MeshStandardMaterial({ color: '#e1bb8e', roughness: 0.85 }),
    helmet: helmetMaterial,
    boots: new THREE.MeshStandardMaterial({ color: '#38362e', roughness: 0.92 }),
    wood: new THREE.MeshStandardMaterial({ color: '#765137', roughness: 0.88 }),
    metal: weaponMaterial
  };
  return createSoldier(THREE, customMaterials, 'spear', barracksLevel, unitGeo);
}

function createHorse(THREE, materials, armored = false, barracksLevel = 3, unitGeo = null) {
  const g = unitGeo || createUnitGeometryCache(THREE);
  const horse = new THREE.Group();
  const coatMat = armored ? materials.horseArmor : materials.horse;
  const trimMat = new THREE.MeshStandardMaterial({
    color: barracksLevel >= 4 ? '#f3c85c' : '#cbd5e1',
    metalness: 0.82,
    roughness: 0.22
  });

  const barrel = new THREE.Mesh(g.horseBarrel, coatMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.48, 0);
  barrel.scale.set(0.92, 1, 1.04);
  barrel.castShadow = true;
  horse.add(barrel);

  const chest = new THREE.Mesh(g.horseChest, coatMat);
  chest.position.set(0, 0.5, 0.25);
  chest.scale.set(0.9, 1.04, 0.95);
  chest.castShadow = true;
  horse.add(chest);

  const rump = new THREE.Mesh(g.horseRump, coatMat);
  rump.position.set(0, 0.51, -0.24);
  rump.scale.set(0.92, 1.04, 0.98);
  rump.castShadow = true;
  horse.add(rump);

  if (armored) {
    const barding = new THREE.Mesh(g.horseBardingChest, materials.horseArmor);
    barding.position.set(0, 0.5, 0.265);
    barding.rotation.x = Math.PI * 0.45;
    barding.scale.set(0.94, 1.02, 1.05);
    barding.castShadow = true;
    horse.add(barding);
  }

  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.62, 0.34);
  horse.add(neckGroup);

  const neck = new THREE.Mesh(g.horseNeck, coatMat);
  neck.position.set(0, 0.14, 0.08);
  neck.rotation.x = 0.46;
  neck.castShadow = true;
  neckGroup.add(neck);

  const mane = new THREE.Mesh(g.horseMane, materials.horseDark);
  mane.position.set(0, 0.17, -0.02);
  mane.rotation.x = 0.46;
  neckGroup.add(mane);

  const head = new THREE.Mesh(g.horseHead, coatMat);
  head.position.set(0, 0.31, 0.22);
  head.rotation.x = 0.42;
  head.castShadow = true;
  neckGroup.add(head);

  const snout = new THREE.Mesh(g.horseSnout, materials.horseDark);
  snout.position.set(0, 0.25, 0.34);
  snout.rotation.x = 0.42;
  neckGroup.add(snout);

  if (armored) {
    const chamfron = new THREE.Mesh(g.horseChamfron, trimMat);
    chamfron.position.set(0, 0.33, 0.23);
    chamfron.rotation.x = 0.42;
    neckGroup.add(chamfron);
  }

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(g.horseEar, coatMat);
    ear.position.set(side * 0.048, 0.41, 0.16);
    ear.rotation.x = -0.15;
    neckGroup.add(ear);
  }

  const tail = new THREE.Mesh(g.horseTail, materials.horseDark);
  tail.position.set(0, 0.42, -0.46);
  tail.rotation.x = -0.38;
  tail.castShadow = true;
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
    const upper = new THREE.Mesh(g.horseUpperLeg, coatMat);
    upper.position.y = -0.1;
    upper.castShadow = true;
    const lower = new THREE.Mesh(g.horseLowerLeg, materials.horseDark);
    lower.position.y = -0.27;
    lower.castShadow = true;
    const hoof = new THREE.Mesh(g.horseHoof, materials.boots);
    hoof.position.y = -0.37;
    legPivot.add(upper, lower, hoof);
    legPivot.userData.phase = phase;
    horse.add(legPivot);
    legs.push(legPivot);
  }

  const saddle = new THREE.Mesh(g.horseSaddle, materials.horseDark);
  saddle.position.set(0, 0.67, 0.01);
  saddle.castShadow = true;
  horse.add(saddle);

  const rider = createSoldier(THREE, materials, 'spear', barracksLevel, g);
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
        <div class="vc-stat"><b data-field="army">250</b><span>QUÂN TA</span></div>
        <button class="vc-stat vc-score-button" data-action="scoreboard" aria-label="Mở bảng xếp hạng VP"><b data-field="vp">20</b><span>VP · BXH</span></button>
        <div class="vc-stat"><b data-field="gold">100</b><span>VÀNG</span></div>
      </div>
      <div class="vc-card vc-resources">
        <div class="vc-resource"><em>🪵</em><b data-field="wood">100</b></div>
        <div class="vc-resource"><em>🍖</em><b data-field="food">500</b></div>
        <div class="vc-resource"><em>👷</em><b data-field="workers">0 / ${SUPPLY_TROOP_LIMIT}</b></div>
      </div>
      <div class="vc-map-legend"><span><b class="ready">⚔</b> Đánh được</span><span><b class="blocked">🔒</b> Chưa thể</span><span><b class="capital">🛡</b> Thủ đô</span></div>
    </div>

    <div class="vc-card vc-bottom">
      <button class="vc-capital-action" type="button" data-action="abandon-capital">🛡 BỎ BẢO HỘ THÀNH CHÍNH</button>
      <div class="vc-bottom-row">
        <div class="vc-bottom-info">
          <div class="vc-cityname" data-field="city">CHỌN THÀNH</div>
          <div class="vc-citystats" data-field="cityStats">Chạm vào thành trên bản đồ</div>
          <div class="vc-status" data-field="status">Ấn vào thành để xem thông tin, dò thám hoặc tấn công.</div>
        </div>
        <button class="vc-enter-main-btn" type="button" data-action="enter-city">
          <span>🏰</span><span>VÀO THÀNH</span>
        </button>
      </div>
      <div class="vc-editnote">KÉO THÀNH để sắp xếp bản đồ<br>KÉO nền để di chuyển · 2 ngón để thu phóng</div>
    </div>

    <div class="vc-battle-result" data-field="battleResultModal">
      <div class="vc-br-card win" data-field="battleResultCard" role="alertdialog" aria-modal="true">
        <div class="vc-br-icon" data-field="battleResultIcon">⚔️🏆</div>
        <h2 class="vc-br-title" data-field="battleResultTitle">CHIẾM THÀNH CÔNG!</h2>
        <div class="vc-br-city" data-field="battleResultCity">Thành Địch</div>
        <p class="vc-br-desc" data-field="battleResultDesc">Quân ta đã phá vỡ phòng tuyến và chiếm quyền kiểm soát thành trì này!</p>
        <button class="vc-br-btn" type="button" data-action="close-battle-result">TIẾP TỤC</button>
      </div>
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
            <small data-field="modalCapNote">Thành trì</small>
          </div>
          <div class="vc-ml-stat-box" data-field="modalUnitsBox">
            <span>SỐ LÍNH</span>
            <b data-field="modalUnits">250</b>
            <small data-field="modalGuardSmall">+0 ngoài thành</small>
          </div>
          <div class="vc-ml-stat-box" data-field="modalDefBox">
            <span>CHỈ SỐ DEF</span>
            <b data-field="modalDef">+10%</b>
            <small data-field="modalDefPower">Lực thủ: 275</small>
          </div>
        </div>

        <div class="vc-ml-intel-banner" data-field="modalIntelBanner">
          <span data-field="modalIntelText">🌫️ Sương mù tình báo: Cử trinh sát để biết quân số & lực thủ.</span>
        </div>

        <div class="vc-ml-guard-box" data-field="modalGuardRow">
          <div>
            <b>🛡️ Điều lính ra ngoài thành</b>
            <small data-field="modalGuardDetail">Đang tuần tra: 0 lính · Trong trại: 250 lính</small>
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
          <button class="vc-ml-btn upgrade" type="button" data-action="upgrade">
            <b>⬆️ NÂNG CẤP</b>
            <span data-field="upgradeCost">9V + 40G</span>
          </button>
          <button class="vc-ml-btn enter" type="button" data-action="modal-enter-city">
            <b>🏰 VÀO THẾ GIỚI NỘI THÀNH</b>
            <span>Trồng trọt · Chăn nuôi · Trại lính (Skin) · Tìm vật tư</span>
          </button>
        </div>
      </div>
    </div>

    <div class="vc-city-interior" data-field="cityInterior">
      <div class="vc-interior-head">
        <button class="vc-city-back" type="button" data-action="city-back">← RA BẢN ĐỒ</button>
        <div class="vc-interior-title">
          <b data-field="interiorName">THÀNH</b>
          <span data-field="interiorStats">Cấp 1 · 250 lính</span>
        </div>
        <div class="vc-interior-resources">
          <span>🪙 <b data-field="interiorGold">100</b></span>
          <span>🪵 <b data-field="interiorWood">100</b></span>
          <span>🍖 <b data-field="interiorFood">500</b></span>
        </div>
      </div>

      <div class="vc-estate-scene">
        <div class="vc-estate-banner">
          <span>🏞️ THẾ GIỚI NỘI THÀNH & ĐIỀN TRANG</span>
          <span data-field="estateProsperity">Trù phú: Cơ bản</span>
        </div>
        <div class="vc-estate-grid">
          <div class="vc-zone-card farm">
            <span class="vc-zone-badge" data-field="farmZoneBadge">ĐẤT TRỒNG TRỌT · C0</span>
            <div class="vc-zone-visual">
              <div class="vc-zone-emojis" data-field="farmZoneArt">🌱🌾🌱</div>
              <div class="vc-zone-rows" data-field="farmZoneRows">🟫🟫🟫🟫</div>
            </div>
            <div class="vc-zone-footer">
              <b>Khu Đất Trồng Trọt</b>
              <small data-field="plotFarm">Cấp 1: +10% vật phẩm/lính</small>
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
              <small data-field="plotBarracks">Áo vải · Giáo tre đầu đồng</small>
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
              <small data-field="plotExpedition">Giới hạn tối đa ${SUPPLY_TROOP_LIMIT} lính</small>
            </div>
          </div>
        </div>
      </div>

      <div class="vc-city-buildings">
        <div class="vc-building-card">
          <span class="icon" data-field="barracksIcon">🛡️</span>
          <b>TRẠI LÍNH · <span data-field="barracksLevel">Cấp 1</span></b>
          <span class="vc-building-bonus" data-field="barracksBonusBadge">Skin: Dân Binh</span>
          <small data-field="barracksEffect">5 lính/giây · Nâng để đổi skin quân</small>
          <button class="vc-building-upgrade" type="button" data-building="barracks">NÂNG TRẠI</button>
        </div>
        <div class="vc-building-card">
          <span class="icon">🌾</span>
          <b>ĐẤT TRỒNG TRỌT · <span data-field="farmLevel">Cấp 0</span></b>
          <span class="vc-building-bonus" data-field="farmBonusBadge">+0% vật phẩm/lính</span>
          <small data-field="farmEffect">Nâng C1: +10% vật phẩm/lính</small>
          <button class="vc-building-upgrade" type="button" data-building="farm">KHAI KHẨN ĐẤT</button>
        </div>
        <div class="vc-building-card">
          <span class="icon">🐑</span>
          <b>CHĂN NUÔI · <span data-field="pastureLevel">Cấp 0</span></b>
          <span class="vc-building-bonus" data-field="pastureBonusBadge">+0% lương thực/lính</span>
          <small data-field="pastureEffect">Nâng C1: +10% lương thực/lính</small>
          <button class="vc-building-upgrade" type="button" data-building="pasture">MỞ TRẠI NUÔI</button>
        </div>
      </div>

      <div class="vc-supply-panel">
        <div class="vc-supply-head">
          <b>📦 ĐIỀU LÍNH ĐI TÌM VẬT TƯ</b>
          <span data-field="supplyQuotaBadge">Đang điều động: 0 / ${SUPPLY_TROOP_LIMIT} lính</span>
        </div>
        <div class="vc-actions">
          <button class="vc-action wood" type="button" data-action="wood"><b>🪵 ĐỐN GỖ RỪNG</b><span data-field="woodCrewHint">Cử lính lấy gỗ (Tối đa 100)</span></button>
          <button class="vc-action food" type="button" data-action="food"><b>🏹 SĂN BẮN THÚ</b><span data-field="foodCrewHint">+0% hiệu suất săn</span></button>
          <button class="vc-action farm" type="button" data-action="farm"><b>🌾 CANH TÁC RẪY</b><span data-field="farmRate">+0% hiệu suất trồng</span></button>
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
      cities: field('cities'), army: field('army'), vp: field('vp'), gold: field('gold'), wood: field('wood'),
      food: field('food'), workers: field('workers'), city: field('city'), cityStats: field('cityStats'),
      status: field('status'), upgradeCost: field('upgradeCost'),
      battleResultModal: field('battleResultModal'), battleResultCard: field('battleResultCard'),
      battleResultIcon: field('battleResultIcon'), battleResultTitle: field('battleResultTitle'),
      battleResultCity: field('battleResultCity'), battleResultDesc: field('battleResultDesc'),
      cityModal: field('cityModal'), modalOwnerBadge: field('modalOwnerBadge'), modalCityName: field('modalCityName'),
      modalLevel: field('modalLevel'), modalCapNote: field('modalCapNote'),
      modalUnitsBox: field('modalUnitsBox'), modalUnits: field('modalUnits'), modalGuardSmall: field('modalGuardSmall'),
      modalDefBox: field('modalDefBox'), modalDef: field('modalDef'), modalDefPower: field('modalDefPower'),
      modalIntelBanner: field('modalIntelBanner'), modalIntelText: field('modalIntelText'),
      modalGuardRow: field('modalGuardRow'), modalGuardDetail: field('modalGuardDetail'),
      modalAttackHint: field('modalAttackHint'), modalScoutHint: field('modalScoutHint'),
      supplyQuotaBadge: field('supplyQuotaBadge'), woodCrewHint: field('woodCrewHint'), foodCrewHint: field('foodCrewHint'),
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
      closeBattleResult: hud.querySelector('[data-action="close-battle-result"]'),
      closeCityModal: hud.querySelector('[data-action="close-city-modal"]'),
      modalEnterCity: hud.querySelector('[data-action="modal-enter-city"]'),
      attackMode: hud.querySelector('[data-action="attack-mode"]'),
      scoutCity: hud.querySelector('[data-action="scout-city"]'),
      mapGuardOut: hud.querySelector('[data-action="map-guard-out"]'),
      mapGuardIn: hud.querySelector('[data-action="map-guard-in"]'),
      enterCity: hud.querySelector('[data-action="enter-city"]'),
      cityBack: hud.querySelector('[data-action="city-back"]'),
      guardOut: hud.querySelector('[data-action="guard-out"]'),
      guardIn: hud.querySelector('[data-action="guard-in"]'),
      buildingUpgrade: Object.fromEntries(['barracks', 'farm', 'pasture'].map((type) => [type, hud.querySelector(`[data-building="${type}"]`)])),
      upgrade: hud.querySelector('[data-action="upgrade"]'),
      wood: hud.querySelector('[data-action="wood"]'),
      food: hud.querySelector('[data-action="food"]'),
      farm: hud.querySelector('[data-action="farm"]'),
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

  const canvasRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  canvasRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  canvasRenderer.setSize(root.clientWidth || GAME_WIDTH, root.clientHeight || GAME_HEIGHT, false);
  canvasRenderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  canvasRenderer.toneMappingExposure = 1.08;
  canvasRenderer.shadowMap.enabled = true;
  canvasRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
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

  /* Cinematic Golden Hour Lighting & Dynamic Follow Shadow */
  scene.add(new THREE.HemisphereLight('#fff6e5', '#2d4536', 1.45));
  const sun = new THREE.DirectionalLight('#ffe4b8', 2.45);
  sun.position.set(-14, 24, 15);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 2048;
  sun.shadow.mapSize.height = 2048;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 75;
  const shadowExtent = 24;
  sun.shadow.camera.left = -shadowExtent;
  sun.shadow.camera.right = shadowExtent;
  sun.shadow.camera.top = shadowExtent;
  sun.shadow.camera.bottom = -shadowExtent;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  scene.add(sun.target);

  const rimLight = new THREE.DirectionalLight('#93d5f5', 0.78);
  rimLight.position.set(16, 11, -14);
  scene.add(rimLight);

  const surfaceMaps = createProceduralSurfaceMaps(THREE);
  const particleTex = createSoftParticleTexture(THREE);
  const unitGeo = createUnitGeometryCache(THREE);

  const oceanMaterial = new THREE.MeshStandardMaterial({
    color: '#215475',
    roughness: 0.42,
    metalness: 0.18
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(210, 210), oceanMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.32;
  scene.add(ground);

  const beachMaterial = new THREE.MeshStandardMaterial({
    color: '#e6d093',
    roughness: 0.92
  });
  const fallbackTerrain = createFallbackTerrainTexture(THREE, state.territories);
  fallbackTerrain.anisotropy = Math.min(8, canvasRenderer.capabilities.getMaxAnisotropy());
  const grassMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: fallbackTerrain,
    roughness: 0.94,
    metalness: 0.02
  });
  const terrainAsset = window.lib?.getAsset?.('island_terrain');
  if (terrainAsset?.url) {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    const terrainTexture = loader.load(terrainAsset.url, undefined, undefined, (error) => window.lib?.log?.(`Terrain texture unavailable: ${error.message}`));
    terrainTexture.colorSpace = THREE.SRGBColorSpace;
    terrainTexture.anisotropy = Math.min(8, canvasRenderer.capabilities.getMaxAnisotropy());
    grassMaterial.map = terrainTexture;
    grassMaterial.needsUpdate = true;
  }
  createIslandLayer(THREE, scene, { radiusX: 40.4, radiusZ: 40.2, y: -0.19, phase: 0.3, material: beachMaterial, receiveShadow: true });
  createIslandLayer(THREE, scene, { radiusX: 40.1, radiusZ: 39.9, y: -0.13, phase: 0.3, material: grassMaterial, receiveShadow: true });

  const lakeSand = new THREE.MeshStandardMaterial({ color: '#d6c487', roughness: 0.95, side: THREE.DoubleSide });
  const lakeWater = new THREE.MeshStandardMaterial({ color: '#3388ab', roughness: 0.24, metalness: 0.32 });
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
    opacity: 0.28,
    depthWrite: false
  });
  for (let i = 0; i < 32; i += 1) {
    const puff = new THREE.Sprite(smokeMat.clone());
    puff.visible = false;
    puff.userData = { active: false, age: 0, maxAge: 2.4, vx: 0, vy: 0, vz: 0 };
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
    puff.material.opacity = isDust ? 0.32 : 0.26;
    const startScale = isDust ? 0.2 : 0.24;
    puff.scale.setScalar(startScale);
    puff.userData = {
      active: true,
      age: 0,
      maxAge: isDust ? 0.85 : 2.5,
      startScale,
      endScale: isDust ? 0.52 : 0.85,
      vx: (Math.random() - 0.5) * 0.12 + (isDust ? 0 : 0.1),
      vy: isDust ? 0.22 : 0.44,
      vz: (Math.random() - 0.5) * 0.12
    };
  }

  const materials = {
    trunk: new THREE.MeshStandardMaterial({ color: '#795238', roughness: 0.95, bumpMap: surfaceMaps.woodBump, bumpScale: 0.02 }),
    leaves: new THREE.MeshStandardMaterial({ color: '#2b6642', roughness: 0.88 }),
    leavesLight: new THREE.MeshStandardMaterial({ color: '#4f854d', roughness: 0.84 }),
    animal: new THREE.MeshStandardMaterial({ color: '#a87545', roughness: 0.9 }),
    animalLight: new THREE.MeshStandardMaterial({ color: '#d6bd8a', roughness: 0.88 }),
    animalDark: new THREE.MeshStandardMaterial({ color: '#51402f', roughness: 0.95 }),
    soldierBody: new THREE.MeshStandardMaterial({ color: '#4c796d', roughness: 0.78 }),
    skin: new THREE.MeshStandardMaterial({ color: '#e1bb8e', roughness: 0.85 }),
    helmet: new THREE.MeshStandardMaterial({ color: '#c2a76f', metalness: 0.35, roughness: 0.52 }),
    boots: new THREE.MeshStandardMaterial({ color: '#38362e', roughness: 0.92 }),
    wood: new THREE.MeshStandardMaterial({ color: '#765137', roughness: 0.9, bumpMap: surfaceMaps.woodBump, bumpScale: 0.015 }),
    metal: new THREE.MeshStandardMaterial({ color: '#d4dfd8', metalness: 0.72, roughness: 0.28 }),
    horse: new THREE.MeshStandardMaterial({ color: '#7a4d2e', roughness: 0.65 }),
    horseDark: new THREE.MeshStandardMaterial({ color: '#3b291e', roughness: 0.82 }),
    horseArmor: new THREE.MeshStandardMaterial({ color: '#d8dae0', metalness: 0.68, roughness: 0.28, bumpMap: surfaceMaps.armorBump, bumpScale: 0.014 }),
    armorBump: surfaceMaps.armorBump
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
    if (signature === layoutSignature || performance.now() - lastRegionRefresh < 180) return;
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

  function buildCitySquads(squadMaterials, barracksLevel) {
    const garrison = new THREE.Group();
    for (const [x, z] of [[-0.36, 0.54], [0.36, 0.54]]) {
      const soldier = createGarrisonSoldier(THREE, squadMaterials.soldierBody, squadMaterials.helmet, materials.metal, barracksLevel, unitGeo);
      soldier.scale.setScalar(0.84);
      soldier.position.set(x, -0.125, z);
      garrison.add(soldier);
    }

    const guardGroup = new THREE.Group();
    for (const [x, z] of [[-0.72, -0.52], [0.72, 0.52], [-0.72, 0.52], [0.72, -0.52]]) {
      const guard = createGarrisonSoldier(THREE, squadMaterials.soldierBody, squadMaterials.helmet, materials.metal, barracksLevel, unitGeo);
      guard.scale.setScalar(0.75);
      guard.position.set(x, -0.125, z);
      guard.rotation.y = Math.atan2(x, z);
      guardGroup.add(guard);
    }
    return { garrison, guardGroup };
  }

  const contactShadow = createContactShadow(THREE);
  const groundBlendMaterial = createFortressGroundBlend(THREE);
  const tileMeshes = [];
  const cityVisuals = new Map();
  for (const city of state.territories) {
    const position = worldPosition(city);
    const group = new THREE.Group();
    group.position.set(position.x, 0, position.z);
    scene.add(group);

    const groundBlend = new THREE.Mesh(new THREE.CircleGeometry(1.38, 28), groundBlendMaterial);
    groundBlend.rotation.x = -Math.PI / 2;
    groundBlend.position.y = -0.118;
    group.add(groundBlend);

    const cityShadow = new THREE.Mesh(contactShadow.geometry, contactShadow.material);
    cityShadow.rotation.x = -Math.PI / 2;
    cityShadow.position.y = -0.112;
    cityShadow.scale.set(1.72, 1.48, 1);
    group.add(cityShadow);

    const tileTint = ownerColor(city.owner, config);
    const tile = new THREE.Mesh(
      new THREE.CircleGeometry(0.84, 28),
      new THREE.MeshBasicMaterial({ color: tileTint, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })
    );
    tile.rotation.x = -Math.PI / 2;
    tile.position.y = -0.055;
    tile.userData.territoryId = city.id;
    group.add(tile);
    tileMeshes.push(tile);

    const pickZone = new THREE.Mesh(
      new THREE.CircleGeometry(0.98, 20),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, colorWrite: false, depthWrite: false, side: THREE.DoubleSide })
    );
    pickZone.rotation.x = -Math.PI / 2;
    pickZone.position.y = 0.005;
    pickZone.userData.territoryId = city.id;
    group.add(pickZone);
    tileMeshes.push(pickZone);

    const edgeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.78, 0.85, 28),
      new THREE.MeshBasicMaterial({ color: tileTint, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false })
    );
    edgeRing.rotation.x = -Math.PI / 2;
    edgeRing.position.y = -0.048;
    group.add(edgeRing);

    const fortress = createFortress(THREE, city.owner, config, city.level, surfaceMaps);
    fortress.position.y = -0.112;
    group.add(fortress);

    const initialBarracksLvl = city.barracksLevel || 1;
    const squadMaterials = { ...materials, soldierBody: materials.soldierBody.clone(), helmet: materials.helmet.clone() };
    squadMaterials.soldierBody.color.set(ownerColor(city.owner, config));
    squadMaterials.helmet.color.set(ownerColor(city.owner, config));
    const { garrison, guardGroup } = buildCitySquads(squadMaterials, initialBarracksLvl);
    group.add(garrison);
    guardGroup.visible = false;
    group.add(guardGroup);

    const guardRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.04, 36),
      new THREE.MeshBasicMaterial({ color: '#b7e586', transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false })
    );
    guardRing.rotation.x = -Math.PI / 2;
    guardRing.position.y = -0.035;
    guardRing.visible = false;
    group.add(guardRing);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.02, 0.048, 8, 40),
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
      guardRing, squadMaterials, ring, label, cacheKey: '', owner: city.owner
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
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.18, 7), materials.trunk);
      stump.position.set(0, 0.09, 0);
      stump.visible = false;
      stump.castShadow = true;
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
  let panVelocityX = 0;
  let panVelocityZ = 0;
  let disposed = false;
  let lastHudKey = '';
  let modalCityId = null;
  let lastModalKey = '';
  let interiorCityId = null;
  let lastInteriorKey = '';
  let activeDeployment = null;
  let battleResultTimer = null;
  let lastWinnerState = state.winner || null;

  let viewHeight = 22;
  const MIN_VIEW_HEIGHT = 11;
  const MAX_VIEW_HEIGHT = 44;

  function applyZoomScale(factor) {
    panVelocityX = 0;
    panVelocityZ = 0;
    viewHeight = Math.max(MIN_VIEW_HEIGHT, Math.min(MAX_VIEW_HEIGHT, viewHeight * factor));
    updateFrustum();
  }

  buttons.zoomIn?.addEventListener('click', () => applyZoomScale(0.84));
  buttons.zoomOut?.addEventListener('click', () => applyZoomScale(1.18));

  /* ==========================================================================
   * BATTLE OUTCOME MODAL (CAPTURE SUCCESS / DEFEAT + CITY NAME)
   * ======================================================================== */
  function hideBattleResultModal() {
    if (battleResultTimer) {
      clearTimeout(battleResultTimer);
      battleResultTimer = null;
    }
    hud.fields.battleResultModal?.classList.remove('show');
  }

  function showBattleResultModal(isVictory, cityName, detailText) {
    if (!hud.fields.battleResultModal) return;
    if (battleResultTimer) clearTimeout(battleResultTimer);
    hud.fields.battleResultCard.classList.toggle('win', isVictory);
    hud.fields.battleResultCard.classList.toggle('lose', !isVictory);
    setText(hud.fields.battleResultIcon, isVictory ? '⚔️🏆' : '🛡️💥');
    setText(hud.fields.battleResultTitle, isVictory ? 'CHIẾM THÀNH CÔNG!' : 'TẤN CÔNG THẤT BẠI!');
    setText(hud.fields.battleResultCity, cityName);
    setText(hud.fields.battleResultDesc, detailText);
    hud.fields.battleResultModal.classList.add('show');
    battleResultTimer = setTimeout(hideBattleResultModal, 3200);
  }

  buttons.closeBattleResult?.addEventListener('click', hideBattleResultModal);
  hud.fields.battleResultModal?.addEventListener('click', (e) => {
    if (e.target === hud.fields.battleResultModal) hideBattleResultModal();
  });

  function isCityIntelVisible(city) {
    if (!city) return false;
    if (mode !== 'play' || city.owner === PLAYER_FACTION) return true;
    const expiry = state.scoutedCities?.[city.id] || 0;
    return expiry > state.elapsed;
  }

  function getScoutRemainingSeconds(city) {
    if (!city || city.owner === PLAYER_FACTION) return 0;
    const expiry = state.scoutedCities?.[city.id] || 0;
    return Math.max(0, Math.ceil(expiry - state.elapsed));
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

  /* ==========================================================================
   * DIRECT SCOUTING HANDLER (DÒ THÁM FIX)
   * ======================================================================== */
  function dispatchScoutToCity(targetId) {
    if (mode !== 'play' || state.winner) return false;
    const target = state.territories.find((c) => c.id === targetId);
    if (!target || target.owner === PLAYER_FACTION) return false;

    const alreadyScouting = Array.isArray(state.scouts) && state.scouts.some((s) => s.targetId === target.id);
    if (alreadyScouting) return false;

    if (state.gold < 15 || state.food < 20) {
      state.lastAction = {
        territoryId: target.id,
        message: 'Không đủ 15 Vàng + 20 Thịt để cử trinh sát!'
      };
      lastHudKey = '';
      syncHud();
      return false;
    }

    // Find nearest player-owned city as scout origin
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

    const travelTime = Math.max(1.2, Math.min(3.2, bestDist / 160));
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
    if (modalCityId) dispatchScoutToCity(modalCityId);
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
    const isScoutingNow = Array.isArray(state.scouts) && state.scouts.some((s) => s.targetId === city.id);

    const defBonusPct = Math.round(getDefenseBonus(city.level) * 100);
    const totalUnits = Math.floor(city.units);
    const guardUnits = Math.floor(city.guardUnits || 0);
    const defPower = Math.floor((totalUnits + guardUnits) * (1 + getDefenseBonus(city.level)));
    const capital = isProtectedCapital(state, city);
    const attackInfo = !owned ? getAttackAvailability(state, city) : { canAttack: totalUnits > 1 };

    const key = [
      city.id, city.owner, city.level,
      revealed ? totalUnits : '?',
      revealed ? guardUnits : '?',
      revealed, scoutSeconds, isScoutingNow,
      Math.floor(state.gold), Math.floor(state.wood), Math.floor(state.food),
      state.capitalProtected, state.winner,
      attackInfo.canAttack
    ].join('|');
    if (key === lastModalKey) return;
    lastModalKey = key;

    const tint = ownerColor(city.owner, config);
    hud.fields.modalOwnerBadge.style.background = tint;
    hud.fields.modalOwnerBadge.style.color = '#101b22';
    setText(hud.fields.modalOwnerBadge, ownerLabel(city.owner));
    setText(hud.fields.modalCityName, city.name);

    setText(hud.fields.modalLevel, `Cấp ${city.level}`);
    setText(hud.fields.modalCapNote, capital ? '🛡️ Thủ đô bảo hộ' : `Tối đa Cấp ${MAX_CITY_LEVEL}`);

    hud.fields.modalUnitsBox.classList.toggle('fog', !revealed);
    hud.fields.modalDefBox.classList.toggle('fog', !revealed);

    if (revealed) {
      setText(hud.fields.modalUnits, totalUnits);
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
    setText(hud.fields.modalGuardDetail, `Đang tuần tra: ${guardUnits} lính · Trong trại: ${totalUnits} lính`);
    buttons.mapGuardOut.disabled = !owned || totalUnits <= 0 || Boolean(state.winner);
    buttons.mapGuardIn.disabled = !owned || guardUnits <= 0 || Boolean(state.winner);

    buttons.scoutCity.style.display = owned ? 'none' : 'flex';
    buttons.upgrade.style.display = owned ? 'flex' : 'none';
    buttons.modalEnterCity.style.display = owned ? 'flex' : 'none';

    if (!owned) {
      const canAffordScout = state.gold >= 15 && state.food >= 20 && !isScoutingNow && !state.winner;
      buttons.scoutCity.disabled = !canAffordScout;
      setText(
        hud.fields.modalScoutHint,
        isScoutingNow ? 'Đang chạy tới...' : revealed ? 'Làm mới (15V + 20🍖)' : '15V + 20🍖 · Soi quân địch'
      );
    }

    const goldCost = getUpgradeCost(city.level);
    const woodCost = getUpgradeWoodCost(city.level);
    setText(hud.fields.upgradeCost, city.level >= MAX_CITY_LEVEL ? 'Đã tối đa' : `${goldCost}V + ${woodCost}G`);
    buttons.upgrade.disabled = !owned || Boolean(state.winner) || city.level >= MAX_CITY_LEVEL || state.gold < goldCost || state.wood < woodCost;

    if (owned) {
      buttons.attackMode.disabled = Boolean(state.winner) || totalUnits <= 1;
      setText(hud.fields.modalAttackHint, 'Đóng bảng & chọn thành đánh');
    } else {
      buttons.attackMode.disabled = Boolean(state.winner) || !attackInfo.canAttack;
      setText(hud.fields.modalAttackHint, capital ? 'Đang được bảo hộ' : attackInfo.canAttack ? 'Xuất quân tấn công thành này' : 'Chưa thể tấn công');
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

  function updateSunShadowFocus() {
    sun.position.set(cameraTarget.x - 14, 24, cameraTarget.z + 15);
    sun.target.position.set(cameraTarget.x, 0, cameraTarget.z);
    sun.target.updateMatrixWorld();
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
    updateSunShadowFocus();
  }
  buttons.home.addEventListener('click', focusHomeCity);

  function syncCityVisuals() {
    for (const city of state.territories) {
      const visual = cityVisuals.get(city.id);
      if (!visual) continue;
      const position = cityWorldPosition(city);
      visual.group.position.set(position.x, 0, position.z);
      const cityTint = ownerColor(city.owner, config);
      visual.tile.material.color.set(cityTint);
      visual.edgeRing.material.color.set(cityTint);
      const region = territoryRegions.get(city.id);
      if (region && (region.owner !== city.owner || region.tint !== cityTint)) {
        region.owner = city.owner;
        region.tint = cityTint;
        region.fill.material.color.set(cityTint);
        region.fill.material.opacity = city.owner === 'neutral' ? 0.025 : city.owner === PLAYER_FACTION ? 0.1 : 0.07;
        region.line.material.color.set(cityTint);
      }
      if (region) {
        region.line.material.opacity = city.id === state.selectedSource || city.id === state.selectedTarget || city.id === state.pendingSourceId
          ? 0.95 : city.owner === 'neutral' ? 0.22 : 0.68;
      }
      visual.ring.visible = city.id === state.selectedSource || city.id === state.selectedTarget || city.id === state.pendingSourceId;
      visual.ring.material.color.set(city.id === state.selectedTarget ? '#f6b95a' : city.id === state.pendingSourceId ? '#f2cf72' : '#7ce7c1');

      const currentSkinTier = getBarracksSkinInfo(city.barracksLevel || 1).tier;
      if (visual.barracksSkinTier !== currentSkinTier) {
        visual.group.remove(visual.garrison);
        visual.group.remove(visual.guardGroup);
        disposeObjectTree(visual.garrison);
        disposeObjectTree(visual.guardGroup);
        const rebuilt = buildCitySquads(visual.squadMaterials, city.barracksLevel || 1);
        visual.garrison = rebuilt.garrison;
        visual.guardGroup = rebuilt.guardGroup;
        visual.group.add(visual.garrison);
        visual.group.add(visual.guardGroup);
        visual.barracksSkinTier = currentSkinTier;
      }

      const revealed = isCityIntelVisible(city);
      const guardCount = Math.floor(city.guardUnits || 0);
      visual.guardGroup.visible = revealed && guardCount > 0;
      visual.guardRing.visible = revealed && guardCount > 0;
      if (revealed && guardCount > 0) {
        visual.guardGroup.children.forEach((guard, idx) => {
          guard.visible = idx < Math.min(4, guardCount);
          guard.position.y = -0.125 + Math.abs(Math.sin(elapsed * 2.4 + idx)) * 0.012;
        });
      }

      if (visual.fortressLevel !== city.level) {
        visual.group.remove(visual.fortress);
        disposeObjectTree(visual.fortress);
        visual.fortress = createFortress(THREE, city.owner, config, city.level, surfaceMaps);
        visual.fortress.position.y = -0.112;
        visual.group.add(visual.fortress);
        visual.fortressLevel = city.level;
      }
      const bodyScale = 0.76 * (1 + 0.24 * Math.log2(Math.max(1, city.level)));
      visual.fortress.scale.setScalar(Math.min(1.22, 0.92 + Math.max(0, city.level - 1) * 0.018));
      visual.fortress.userData.body.scale.set(1, bodyScale, 1);
      const tallestDetail = city.level >= 5 ? 2.15 : city.level >= 4 ? 1.95 : city.level >= 3 ? 1.4 : city.level >= 2 ? 1.4 : 0.9;
      const labelClearance = tallestDetail * bodyScale * visual.fortress.scale.y + 0.45;
      visual.label.sprite.position.y = Math.max(1.92 + Math.max(0, bodyScale - 0.76) * 1.75, labelClearance);
      const torchFlicker = 1.35 + Math.sin(elapsed * 8 + city.x * 0.1) * 0.38;
      visual.fortress.userData.torchMaterial.emissiveIntensity = torchFlicker;
      for (const torch of visual.fortress.userData.torches) {
        const glowScale = 0.9 + Math.sin(elapsed * 7 + city.y * 0.1) * 0.1;
        torch.scale.setScalar(glowScale);
      }
      for (const flag of visual.fortress.userData.flagCloths) {
        flag.rotation.y = Math.sin(elapsed * 3.2 + flag.userData.wavePhase) * 0.2;
        flag.rotation.z = Math.sin(elapsed * 2.4 + flag.userData.wavePhase) * 0.06;
      }
      const selectedPulse = 1 + Math.sin(elapsed * 3.5 + 0.2) * 0.045;
      visual.ring.scale.setScalar(selectedPulse);
      visual.ring.material.opacity = 0.72 + Math.sin(elapsed * 3.5) * 0.18;
      const factionTint = ownerColor(city.owner, config);
      if (visual.owner !== city.owner || visual.factionTint !== factionTint) {
        visual.owner = city.owner;
        visual.factionTint = factionTint;
        visual.fortress.userData.flagMaterial.color.set(factionTint);
        visual.squadMaterials.soldierBody.color.set(factionTint);
        visual.squadMaterials.helmet.color.set(factionTint);
      }
      const actionMarker = mode !== 'play' ? null
        : isProtectedCapital(state, city) ? 'capital'
          : city.owner !== PLAYER_FACTION ? (getAttackAvailability(state, city).canAttack ? 'attackable' : 'blocked')
            : null;
      const displayUnits = revealed ? `${Math.floor(city.units)} quân` : '??? quân';
      const guardLabel = revealed && guardCount ? ` · ${guardCount} gác` : '';
      const cacheKey = `${city.name}|${displayUnits}|${guardLabel}|${city.level}|${city.owner}|${factionTint}|${actionMarker || ''}`;
      if (cacheKey !== visual.cacheKey) {
        paintLabel(visual.label, city.name, `${displayUnits}${guardLabel} · C${city.level}`, ownerColor(city.owner, config), actionMarker);
        visual.cacheKey = cacheKey;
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
    const workerMaterials = { ...materials, soldierBody: materials.soldierBody.clone(), helmet: materials.helmet.clone() };
    workerMaterials.soldierBody.color.set(ownerColor(factionId, config));
    workerMaterials.helmet.color.set(ownerColor(factionId, config));
    const model = createSoldier(THREE, workerMaterials, toolType, bLvl, unitGeo);
    model.scale.setScalar(0.84);
    group.add(model);
    group.userData.model = model;
    group.userData.tools = [model.userData.tool];
    group.userData.type = team.type;
    group.userData.skinTier = getBarracksSkinInfo(bLvl).tier;
    group.userData.workerMaterials = workerMaterials;
    group.userData.factionId = factionId;
    group.userData.labelCache = '';
    group.userData.label = makeRoundedLabel(THREE, 180, 64);
    group.userData.label.sprite.scale.set(1.1, 0.4, 1);
    group.userData.label.sprite.position.set(0, 1.25, 0);
    const workerTitle = team.type === 'wood' ? 'TIỀU PHU' : team.type === 'farm' ? 'NÔNG DÂN' : 'THỢ SĂN';
    const workerTint = ownerColor(factionId, config);
    paintLabel(group.userData.label, workerTitle, `${team.workers} lính`, workerTint);
    group.add(group.userData.label.sprite);
    scene.add(group);
    return group;
  }

  function animateWarriorPose(warrior, time, isMoving, isWorking = false) {
    if (!warrior) return;
    if (isMoving) {
      const stride = Math.sin(time * 12);
      if (warrior.userData.leftLeg) warrior.userData.leftLeg.rotation.x = stride * 0.55;
      if (warrior.userData.rightLeg) warrior.userData.rightLeg.rotation.x = -stride * 0.55;
      if (warrior.userData.leftArm) warrior.userData.leftArm.rotation.x = -stride * 0.32;
      if (warrior.userData.rightArm) warrior.userData.rightArm.rotation.x = stride * 0.28;
      if (warrior.userData.cape) warrior.userData.cape.rotation.x = 0.36 + Math.abs(stride) * 0.18;
    } else if (isWorking) {
      const chop = Math.sin(time * 9) * 0.65;
      if (warrior.userData.leftLeg) warrior.userData.leftLeg.rotation.x = 0;
      if (warrior.userData.rightLeg) warrior.userData.rightLeg.rotation.x = 0;
      if (warrior.userData.rightArm) warrior.userData.rightArm.rotation.x = chop - 0.2;
      if (warrior.userData.leftArm) warrior.userData.leftArm.rotation.x = chop * 0.4;
    } else {
      if (warrior.userData.leftLeg) warrior.userData.leftLeg.rotation.x = 0;
      if (warrior.userData.rightLeg) warrior.userData.rightLeg.rotation.x = 0;
      if (warrior.userData.rightArm) warrior.userData.rightArm.rotation.x = 0;
      if (warrior.userData.leftArm) warrior.userData.leftArm.rotation.x = 0;
    }
  }

  function animateHorsePose(horse, time) {
    if (!horse) return;
    for (const leg of horse.userData.legs || []) {
      leg.rotation.x = Math.sin(time * 13 + leg.userData.phase) * 0.58;
    }
    if (horse.userData.tail) {
      horse.userData.tail.rotation.x = -0.45 + Math.sin(time * 11) * 0.16;
    }
    if (horse.userData.rider?.userData?.cape) {
      horse.userData.rider.userData.cape.rotation.x = 0.48 + Math.sin(time * 12) * 0.15;
    }
  }

  function syncWorkerVisuals() {
    const currentIds = new Set(state.workerTeams.map((team) => team.id));
    for (const [id, visual] of workerVisuals) {
      if (!currentIds.has(id)) {
        scene.remove(visual);
        visual.userData.workerMaterials?.soldierBody?.dispose();
        visual.userData.workerMaterials?.helmet?.dispose();
        workerVisuals.delete(id);
      }
    }
    for (const team of state.workerTeams) {
      const source = state.territories.find((entry) => entry.id === team.sourceId);
      const currentSkinTier = getBarracksSkinInfo(source?.barracksLevel || 1).tier;
      let visual = workerVisuals.get(team.id);
      if (visual && visual.userData.skinTier !== currentSkinTier) {
        scene.remove(visual);
        visual.userData.workerMaterials?.soldierBody?.dispose();
        visual.userData.workerMaterials?.helmet?.dispose();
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
        const progress = Math.max(0, Math.min(1, team.elapsed / team.travelDuration));
        const from = team.status === 'returning' ? returnStart : travelStart;
        const to = team.status === 'returning' ? homePosition : sitePosition;
        x = from.x + (to.x - from.x) * progress;
        z = from.z + (to.z - from.z) * progress;
        facingAngle = Math.atan2(to.x - from.x, to.z - from.z);
      }
      visual.position.set(x, -0.12 + Math.abs(Math.sin(elapsed * 5 + team.id)) * 0.025, z);
      visual.rotation.y = isTravelling ? facingAngle : (team.type === 'wood' ? Math.sin(elapsed * 2 + team.id) * 0.16 : Math.PI / 2);
      animateWarriorPose(visual.userData.model, elapsed + team.id, isTravelling, team.status === 'working');
      const label = visual.userData.label;
      const status = team.status === 'returning' ? `ĐANG VỀ ${Math.floor(team.carried || 0)}/${team.carryCapacity || 500}`
        : team.status === 'travelling' ? (team.travelFrom ? `TÌM BÃI · ${Math.floor(team.carried || 0)}/${team.carryCapacity || 500}` : 'ĐANG ĐI')
          : team.status === 'waiting' ? `CHỜ · ${Math.floor(team.carried || 0)}/${team.carryCapacity || 500}`
            : `THU ${Math.floor(team.carried || 0)}/${team.carryCapacity || 500}`;
      const labelKey = `${team.type}|${team.factionId || PLAYER_FACTION}|${status}`;
      if (labelKey !== visual.userData.labelCache) {
        const workerTitle = team.type === 'wood' ? 'TIỀU PHU' : team.type === 'farm' ? 'NÔNG DÂN' : 'THỢ SĂN';
        const workerTint = ownerColor(team.factionId || PLAYER_FACTION, config);
        paintLabel(label, workerTitle, status, workerTint);
        visual.userData.labelCache = labelKey;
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
    const marchMats = {
      ...materials,
      soldierBody: materials.soldierBody.clone(),
      helmet: materials.helmet.clone()
    };
    const tint = ownerColor(march.factionId, config);
    marchMats.soldierBody.color.set(tint);
    marchMats.helmet.color.set(tint);

    const isCavalry = march.unitClass === 'cavalry' || march.unitClass === 'knights' || bLvl >= 3;
    const warriors = [];
    let horseModel = null;
    if (isCavalry) {
      horseModel = createHorse(THREE, marchMats, march.unitClass === 'knights' || bLvl >= 4, bLvl, unitGeo);
      horseModel.scale.setScalar(0.95);
      group.add(horseModel);
    } else {
      const squad = new THREE.Group();
      const formation = [[0, 0.14], [-0.21, -0.06], [0.21, -0.06]];
      for (const [fx, fz] of formation) {
        const soldier = createSoldier(THREE, marchMats, 'spear', bLvl, unitGeo);
        soldier.scale.setScalar(0.76);
        soldier.position.set(fx, 0, fz);
        squad.add(soldier);
        warriors.push(soldier);
      }
      group.add(squad);
    }
    group.userData.warriors = warriors;
    group.userData.horseModel = horseModel;
    group.userData.marchMats = marchMats;
    group.userData.label = makeRoundedLabel(THREE, 180, 64);
    group.userData.label.sprite.scale.set(1.05, 0.38, 1);
    group.userData.label.sprite.position.set(0, 1.15, 0);
    const unitTag = bLvl >= 4 ? 'CẤM VỆ' : bLvl === 3 ? 'KỴ GIÁP' : bLvl === 2 ? 'GIÁP SẮT' : 'DÂN BINH';
    paintLabel(group.userData.label, `${march.troops}`, `${unitTag} · C${bLvl}`, tint);
    group.add(group.userData.label.sprite);
    scene.add(group);
    return group;
  }

  function syncMarchVisuals() {
    const currentIds = new Set(state.marches.map((march) => march.id));
    for (const [id, visual] of marchVisuals) {
      if (!currentIds.has(id)) {
        scene.remove(visual);
        visual.userData.marchMats?.soldierBody?.dispose();
        visual.userData.marchMats?.helmet?.dispose();
        marchVisuals.delete(id);
        seenMarches.delete(id);
      }
    }
    for (const march of state.marches) {
      let visual = marchVisuals.get(march.id);
      if (!visual) {
        visual = createMarchVisual(march);
        marchVisuals.set(march.id, visual);
        if (!seenMarches.has(march.id)) {
          seenMarches.add(march.id);
          if (march.factionId === PLAYER_FACTION) {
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
      const wobble = Math.abs(Math.sin(elapsed * 11 + march.id)) * 0.045;
      const mx = from.x + (to.x - from.x) * progress;
      const mz = from.z + (to.z - from.z) * progress;
      visual.position.set(mx, -0.11 + wobble, mz);
      visual.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);

      if (visual.userData.horseModel) {
        animateHorsePose(visual.userData.horseModel, elapsed + march.id);
      } else {
        visual.userData.warriors.forEach((w, idx) => animateWarriorPose(w, elapsed + march.id + idx * 0.7, true, false));
      }

      if (Math.random() < 0.2) {
        spawnSmokePuff(mx + (Math.random() - 0.5) * 0.25, 0.04, mz + (Math.random() - 0.5) * 0.25, true);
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
    const horse = createHorse(THREE, materials, false, 2, unitGeo);
    horse.scale.setScalar(0.82);
    group.add(horse);
    group.userData.horseModel = horse;
    const label = makeRoundedLabel(THREE, 180, 64);
    label.sprite.scale.set(1.05, 0.36, 1);
    label.sprite.position.set(0, 1.15, 0);
    paintLabel(label, 'TRINH SÁT', 'DÒ THÁM', '#7ce7c1');
    group.add(label.sprite);
    scene.add(group);
    return group;
  }

  function syncScoutVisuals(deltaSeconds = 1 / 60) {
    const scouts = Array.isArray(state.scouts) ? state.scouts : [];
    const currentIds = new Set(scouts.map((s) => s.id));
    for (const [id, visual] of scoutVisuals) {
      if (!currentIds.has(id)) {
        scene.remove(visual);
        scoutVisuals.delete(id);
      }
    }
    for (let i = scouts.length - 1; i >= 0; i -= 1) {
      const scout = scouts[i];
      // Advance self-dispatched scouts smoothly if core loop didn't increment them
      if (typeof scout.id === 'string' && scout.id.startsWith('scout_')) {
        scout.elapsed = (scout.elapsed || 0) + deltaSeconds;
        if (scout.elapsed >= scout.duration) {
          if (!state.scoutedCities) state.scoutedCities = {};
          state.scoutedCities[scout.targetId] = (state.elapsed || 0) + 60;
          const targetCity = state.territories.find((c) => c.id === scout.targetId);
          state.lastAction = {
            territoryId: scout.targetId,
            message: `👁️ Trinh sát đã do thám xong ${targetCity?.name || 'thành địch'}! Tình báo hiệu lực 60s.`
          };
          scouts.splice(i, 1);
          lastModalKey = '';
          lastHudKey = '';
          continue;
        }
      }

      let visual = scoutVisuals.get(scout.id);
      if (!visual) {
        visual = createScoutVisual();
        scoutVisuals.set(scout.id, visual);
      }
      const source = state.territories.find((entry) => entry.id === scout.sourceId);
      const target = state.territories.find((entry) => entry.id === scout.targetId);
      if (!source || !target) continue;
      const from = worldPosition(source);
      const to = worldPosition(target);
      const progress = Math.max(0, Math.min(1, scout.elapsed / Math.max(0.1, scout.duration)));
      const wobble = Math.abs(Math.sin(elapsed * 14 + i)) * 0.06;
      const sx = from.x + (to.x - from.x) * progress;
      const sz = from.z + (to.z - from.z) * progress;
      visual.position.set(sx, -0.11 + wobble, sz);
      visual.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      animateHorsePose(visual.userData.horseModel, elapsed * 1.25 + i);

      if (Math.random() < 0.25) {
        spawnSmokePuff(sx, 0.03, sz, true);
      }
    }
  }

  function syncNatureAnimations() {
    for (const group of siteVisuals.values()) {
      const site = state.resourceSites.find((entry) => entry.id === group.userData.siteId);
      const hasStock = Boolean(site && site.stock > 0);
      if (site?.type === 'food') {
        if (group.userData.animals[0]) group.userData.animals[0].visible = hasStock;
        if (group.userData.animals[1]) group.userData.animals[1].visible = hasStock && site.stock >= 24;
      }
      if (group.userData.farmCropGroup) {
        const field = group.userData.farmCropGroup;
        field.rotation.z = Math.sin(elapsed * 1.2 + field.userData.phase) * 0.018;
        for (const crop of field.userData.crops || []) crop.visible = hasStock;
      }
      for (const tree of group.userData.trees || []) {
        tree.visible = hasStock;
        const sway = Math.sin(elapsed * 1.35 + tree.userData.swayPhase) * 0.055;
        tree.rotation.z = sway;
        tree.userData.lowerCanopy.rotation.x = Math.sin(elapsed * 1.1 + tree.userData.swayPhase) * 0.025;
        tree.userData.upperCanopy.rotation.z = -sway * 0.55;
      }
      if (group.userData.stump) group.userData.stump.visible = !hasStock;
      for (const animal of group.userData.animals || []) {
        animal.position.y = Math.abs(Math.sin(elapsed * 2.2 + animal.userData.phase)) * 0.025;
        animal.rotation.z = Math.sin(elapsed * 1.4 + animal.userData.phase) * 0.025;
      }
    }
  }

  function syncAtmosphericEffects(deltaSeconds) {
    smokeSpawnTimer += deltaSeconds;
    if (smokeSpawnTimer >= 0.3) {
      smokeSpawnTimer = 0;
      const nearbyCities = state.territories.filter((c) => {
        const p = worldPosition(c);
        return Math.hypot(p.x - cameraTarget.x, p.z - cameraTarget.z) < 22;
      });
      if (nearbyCities.length > 0) {
        const pick = nearbyCities[Math.floor(Math.random() * nearbyCities.length)];
        const p = worldPosition(pick);
        spawnSmokePuff(p.x - 0.16, 0.85, p.z - 0.1, false);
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
      puff.material.opacity = (1 - t) * 0.28;
    }
  }

  function createImpactVisual(effect) {
    const group = new THREE.Group();
    const ringMaterial = new THREE.MeshBasicMaterial({ color: effect.kind === 'capture' ? '#ffe58b' : ownerColor(effect.factionId, config), transparent: true, opacity: 1, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 5, 36), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);
    const sparks = [];
    const sparkMaterial = new THREE.MeshBasicMaterial({ color: effect.kind === 'capture' ? '#fff0b0' : ownerColor(effect.factionId, config), transparent: true, opacity: 1, depthWrite: false });
    const sparkGeometry = new THREE.SphereGeometry(0.07, 6, 5);
    for (let i = 0; i < 8; i += 1) {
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

        // Play intense battle clash audio
        if (isPlayerAttack || isPlayerDefend) {
          soundEngine.playBattleClash();
        }

        if (isPlayerAttack && mode === 'play') {
          if (effect.kind === 'capture') {
            setTimeout(() => soundEngine.playVictoryFanfare(), 240);
            showBattleResultModal(
              true,
              `Đã chiếm: ${targetName}`,
              `Quân ta đã đánh bại lực lượng phòng thủ và giành quyền kiểm soát ${targetName}!`
            );
          } else {
            setTimeout(() => soundEngine.playDefeatHorn(), 240);
            showBattleResultModal(
              false,
              `Thất bại tại: ${targetName}`,
              `Đợt tấn công vào ${targetName} đã bị đẩy lùi. Hãy chiêu mộ thêm quân hoặc do thám kỹ trước khi đánh!`
            );
          }
        } else if (isPlayerDefend && effect.kind === 'capture' && mode === 'play') {
          setTimeout(() => soundEngine.playDefeatHorn(), 240);
          showBattleResultModal(
            false,
            `Thất thủ: ${targetName}`,
            `Quân địch đã phá vỡ phòng tuyến và chiếm mất ${targetName}!`
          );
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

  function getPlayerSupplyTroops() {
    return state.workerTeams
      .filter((team) => (team.factionId || PLAYER_FACTION) === PLAYER_FACTION)
      .reduce((sum, team) => sum + (team.workers || WORKER_CREW_SIZE), 0);
  }

  function syncHud() {
    const ownedCities = getFactionCount(state, PLAYER_FACTION);
    const army = getPlayerTroopCount(state);
    const source = state.territories.find((entry) => entry.id === state.selectedSource);
    const supplyTroops = getPlayerSupplyTroops();
    const playerVP = getFactionVP(state, PLAYER_FACTION);
    const allFactionVP = [PLAYER_FACTION, ...BOT_FACTIONS].map((factionId) => getFactionVP(state, factionId));
    const key = [
      ownedCities, Math.floor(army), playerVP, ...allFactionVP,
      Math.floor(state.gold), Math.floor(state.wood), Math.floor(state.food), supplyTroops,
      source?.id, source?.owner, Math.floor(source?.units || 0), Math.floor(source?.guardUnits || 0), source?.level,
      state.pendingSourceId, state.lastAction?.message, state.capitalProtected, state.winner
    ].join('|');
    if (key === lastHudKey) return;
    lastHudKey = key;

    setText(hud.fields.cities, `${ownedCities} / ${state.territories.length}`);
    setText(hud.fields.army, Math.floor(army));
    setText(hud.fields.vp, playerVP);
    setText(hud.fields.gold, Math.floor(state.gold));
    setText(hud.fields.wood, Math.floor(state.wood));
    setText(hud.fields.food, Math.floor(state.food));
    setText(hud.fields.workers, `${supplyTroops} / ${SUPPLY_TROOP_LIMIT}`);

    const ranking = [PLAYER_FACTION, ...BOT_FACTIONS]
      .map((factionId) => ({ factionId, vp: getFactionVP(state, factionId), cities: getFactionCount(state, factionId) }))
      .sort((a, b) => b.vp - a.vp);
    hud.fields.rankings.innerHTML = ranking.map((entry, index) => {
      const name = entry.factionId === PLAYER_FACTION ? 'Bạn · Thành Xanh' : `Lãnh chúa ${BOT_LABELS[entry.factionId]}`;
      return `<div class="vc-score-row"><span class="vc-score-dot" style="background:${ownerColor(entry.factionId, config)}"></span><span class="vc-score-name">${index + 1}. ${name}</span><span class="vc-score-cities">${entry.cities} thành</span><span class="vc-score-vp">${entry.vp} VP</span></div>`;
    }).join('');

    const hasAnyOwnedCity = ownedCities > 0;
    const isOwned = mode === 'play' && (source?.owner === PLAYER_FACTION || hasAnyOwnedCity) && !state.winner;
    buttons.enterCity.disabled = !isOwned;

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
      setText(hud.fields.city, `${source.name} · Cấp ${source.level}`);
      setText(hud.fields.cityStats, `${Math.floor(source.units)} lính · DEF +${defPct}%`);
    } else {
      setText(hud.fields.city, 'CHỌN THÀNH');
      setText(hud.fields.cityStats, 'Chạm vào thành trên bản đồ');
    }
    setText(hud.fields.status, state.lastAction?.message || 'Chạm vào thành trên bản đồ để xem thông tin, dò thám hoặc tấn công.');
  }

  function syncCityInterior() {
    if (!interiorCityId) return;
    const city = state.territories.find((entry) => entry.id === interiorCityId);
    if (!city) return;
    const buildings = ['barracks', 'farm', 'pasture'].map((type) => getCityBuildingInfo(city, type));
    const supplyTroops = getPlayerSupplyTroops();
    const key = [
      city.id, city.owner, city.level, Math.floor(city.units), Math.floor(city.guardUnits || 0),
      city.barracksLevel, city.farmLevel, city.pastureLevel, supplyTroops,
      Math.floor(state.gold), Math.floor(state.wood), Math.floor(state.food),
      state.winner, state.lastAction?.message
    ].join('|');
    if (key === lastInteriorKey) return;
    lastInteriorKey = key;

    const owned = city.owner === PLAYER_FACTION;
    const bLvl = buildings[0].level;
    const fLvl = buildings[1].level;
    const pLvl = buildings[2].level;

    const farmPct = getFarmBonusPercent(fLvl);
    const nextFarmPct = getFarmBonusPercent(fLvl + 1);
    const pasturePct = getPastureBonusPercent(pLvl);
    const nextPasturePct = getPastureBonusPercent(pLvl + 1);
    const skinInfo = getBarracksSkinInfo(bLvl);
    const nextSkinInfo = getBarracksSkinInfo(bLvl + 1);

    setText(hud.fields.interiorName, `NỘI THÀNH ${city.name.toUpperCase()}`);
    setText(hud.fields.interiorStats, `Thành Cấp ${city.level} · ${Math.floor(city.units)} lính đồn trú · ${skinInfo.name}`);
    setText(hud.fields.interiorGold, Math.floor(state.gold));
    setText(hud.fields.interiorWood, Math.floor(state.wood));
    setText(hud.fields.interiorFood, Math.floor(state.food));
    setText(hud.fields.guardStatus, `${city.guardUnits || 0} lính tuần vòng ngoài · Trang bị: ${skinInfo.name}`);
    buttons.guardOut.disabled = !owned || city.units <= 0 || Boolean(state.winner);
    buttons.guardIn.disabled = !owned || (city.guardUnits || 0) <= 0 || Boolean(state.winner);

    const totalDev = bLvl + fLvl + pLvl;
    setText(hud.fields.estateProsperity, totalDev >= 8 ? 'Đô Hội Trù Phú' : totalDev >= 4 ? 'Điền Trang Thịnh Vượng' : 'Vùng Đất Khai Khẩn');

    setText(hud.fields.farmZoneBadge, `TRỒNG TRỌT · C${fLvl} (+${farmPct}%)`);
    setText(hud.fields.farmZoneArt, fLvl >= 3 ? '🌾🌻🚜🌾' : fLvl >= 1 ? '🌾🌾🧑‍🌾' : '🌱🟫🌱');
    setText(hud.fields.farmZoneRows, fLvl >= 2 ? '🌾🌾🌾🌾' : fLvl >= 1 ? '🌱🌾🌱🌾' : '🟫🟫🟫🟫');
    setText(hud.fields.plotFarm, `Hiện tại: +${farmPct}% vật phẩm/lính (C${fLvl + 1}: +${nextFarmPct}%)`);

    setText(hud.fields.pastureZoneBadge, `CHĂN NUÔI · C${pLvl} (+${pasturePct}%)`);
    setText(hud.fields.pastureZoneArt, pLvl >= 3 ? '🐄🐎🐑🐓' : pLvl >= 1 ? '🐑🐑🌿' : '🌿🌱🌿');
    setText(hud.fields.pastureZoneRows, pLvl >= 2 ? '🪵🐑🐄🪵' : pLvl >= 1 ? '🪵🌿🐑🪵' : '🌿🌿🌿🌿');
    setText(hud.fields.plotPasture, `Hiện tại: +${pasturePct}% lương thực/lính (C${pLvl + 1}: +${nextPasturePct}%)`);

    if (hud.fields.barracksZoneCard) {
      hud.fields.barracksZoneCard.classList.remove('skin-t2', 'skin-t3', 'skin-t4');
      if (skinInfo.tier >= 2) hud.fields.barracksZoneCard.classList.add(`skin-t${skinInfo.tier}`);
    }
    setText(hud.fields.barracksZoneBadge, `TRẠI LÍNH · C${bLvl} · SKIN T${skinInfo.tier}`);
    setText(hud.fields.barracksZoneArt, skinInfo.icon);
    setText(hud.fields.barracksZoneRows, bLvl >= 4 ? '👑💂💂👑' : bLvl === 3 ? '🐎🛡️🐎' : bLvl === 2 ? '🛡️🗡️🛡️' : '🚩💂💂🚩');
    setText(hud.fields.barracksSkinTitle, skinInfo.name);
    setText(hud.fields.plotBarracks, skinInfo.gear);

    const remainingSupplySlots = Math.max(0, SUPPLY_TROOP_LIMIT - supplyTroops);
    const crewStep = Math.max(1, Math.min(WORKER_CREW_SIZE, remainingSupplySlots));
    const canDispatchSupply = owned && !state.winner && remainingSupplySlots >= WORKER_CREW_SIZE && city.units >= WORKER_CREW_SIZE;

    setText(hud.fields.expeditionZoneBadge, `TÌM VẬT TƯ: ${supplyTroops} / ${SUPPLY_TROOP_LIMIT}`);
    setText(hud.fields.plotExpedition, remainingSupplySlots > 0 ? `Còn nhận thêm ${remainingSupplySlots} lính` : 'Đã đạt tối đa 100 lính');
    setText(hud.fields.supplyQuotaBadge, `Đang điều động: ${supplyTroops} / ${SUPPLY_TROOP_LIMIT} lính`);
    setText(hud.fields.woodCrewHint, `+${crewStep} lính · Lấy gỗ rừng`);
    setText(hud.fields.foodCrewHint, `+${crewStep} lính · +${pasturePct}% thịt săn`);
    const baseFarmRate = getFarmWorkerOutput(city.level || 1, fLvl);
    const boostedFarmRate = Math.round(baseFarmRate * (1 + farmPct / 100) * 10) / 10;
    setText(hud.fields.farmRate, `+${crewStep} lính · +${farmPct}% (${boostedFarmRate}/s)`);

    buttons.wood.disabled = !canDispatchSupply;
    buttons.food.disabled = !canDispatchSupply;
    buttons.farm.disabled = !canDispatchSupply;

    setText(hud.fields.barracksIcon, skinInfo.icon.slice(0, 2));
    setText(hud.fields.barracksLevel, `Cấp ${bLvl}`);
    setText(hud.fields.barracksBonusBadge, `Skin: ${skinInfo.name}`);
    setText(
      hud.fields.barracksEffect,
      buildings[0].goldCost === null
        ? `${buildings[0].effect} · Đã mở khóa Skin tối đa`
        : `${buildings[0].effect} · C${bLvl + 1} mở Skin ${nextSkinInfo.name}`
    );
    const bBtn = buttons.buildingUpgrade.barracks;
    if (buildings[0].goldCost === null) setText(bBtn, 'ĐÃ TỐI ĐA');
    else setText(bBtn, `NÂNG TRẠI · ${buildings[0].goldCost}V/${buildings[0].woodCost}G`);
    bBtn.disabled = !owned || Boolean(state.winner) || buildings[0].goldCost === null || state.gold < buildings[0].goldCost || state.wood < buildings[0].woodCost;

    setText(hud.fields.farmLevel, `Cấp ${fLvl}`);
    setText(hud.fields.farmBonusBadge, `+${farmPct}% vật phẩm/lính`);
    setText(
      hud.fields.farmEffect,
      buildings[1].goldCost === null
        ? `Tối đa +${farmPct}% sản lượng mỗi lính`
        : `Lính C${fLvl}: +${farmPct}% → Nâng C${fLvl + 1}: +${nextFarmPct}% vật phẩm`
    );
    const fBtn = buttons.buildingUpgrade.farm;
    if (buildings[1].goldCost === null) setText(fBtn, 'ĐÃ TỐI ĐA');
    else setText(fBtn, `NÂNG RUỘNG · ${buildings[1].goldCost}V/${buildings[1].woodCost}G`);
    fBtn.disabled = !owned || Boolean(state.winner) || buildings[1].goldCost === null || state.gold < buildings[1].goldCost || state.wood < buildings[1].woodCost;

    setText(hud.fields.pastureLevel, `Cấp ${pLvl}`);
    setText(hud.fields.pastureBonusBadge, `+${pasturePct}% lương thực/lính`);
    setText(
      hud.fields.pastureEffect,
      buildings[2].goldCost === null
        ? `Tối đa +${pasturePct}% thịt & lương mỗi lính`
        : `Lính C${pLvl}: +${pasturePct}% → Nâng C${pLvl + 1}: +${nextPasturePct}% lương thực`
    );
    const pBtn = buttons.buildingUpgrade.pasture;
    if (buildings[2].goldCost === null) setText(pBtn, 'ĐÃ TỐI ĐA');
    else setText(pBtn, `NÂNG NUÔI · ${buildings[2].goldCost}V/${buildings[2].woodCost}G`);
    pBtn.disabled = !owned || Boolean(state.winner) || buildings[2].goldCost === null || state.gold < buildings[2].goldCost || state.wood < buildings[2].woodCost;

    const actionMessage = state.lastAction?.territoryId === city.id ? state.lastAction.message : '';
    setText(
      hud.fields.interiorStatus,
      !owned
        ? 'Thành này đã đổi chủ.'
        : actionMessage || `Ruộng lúa (+${farmPct}%) & Chăn nuôi (+${pasturePct}%) tăng trực tiếp vật phẩm mỗi lính kiếm được; Trại lính C${bLvl} trang bị ${skinInfo.name}.`
    );
  }

  function openCityInterior(cityId) {
    if (mode !== 'play') return false;
    let targetId = cityId || modalCityId || state.selectedSource;
    let city = state.territories.find((entry) => entry.id === targetId && entry.owner === PLAYER_FACTION);
    if (!city) {
      city = state.territories.find((entry) => entry.id === STARTING_CITY_IDS.player && entry.owner === PLAYER_FACTION)
        || state.territories.find((entry) => entry.owner === PLAYER_FACTION);
    }
    if (!city) return false;
    closeCityModal();
    state.selectedSource = city.id;
    interiorCityId = city.id;
    lastInteriorKey = '';
    hud.fields.cityInterior.classList.add('show');
    syncCityInterior();
    return true;
  }

  function closeCityInterior() {
    interiorCityId = null;
    lastInteriorKey = '';
    hud.fields.cityInterior.classList.remove('show');
  }

  /* ==========================================================================
   * FIX OUTER "VÀO THÀNH" BUTTON & MODAL "VÀO THẾ GIỚI NỘI THÀNH" BUTTON
   * ======================================================================== */
  buttons.enterCity.addEventListener('click', (e) => {
    e.stopPropagation();
    openCityInterior(state.selectedSource);
  });
  buttons.modalEnterCity.addEventListener('click', (e) => {
    e.stopPropagation();
    openCityInterior(modalCityId || state.selectedSource);
  });
  buttons.cityBack.addEventListener('click', (e) => {
    e.stopPropagation();
    closeCityInterior();
  });

  function updateFrustum() {
    const width = Math.max(1, root.clientWidth || GAME_WIDTH);
    const height = Math.max(1, root.clientHeight || GAME_HEIGHT);
    const aspect = width / height;
    camera.left = -viewHeight * aspect / 2;
    camera.right = viewHeight * aspect / 2;
    camera.top = viewHeight / 2;
    camera.bottom = -viewHeight / 2;
    camera.updateProjectionMatrix();
    canvasRenderer.setSize(width, height, false);
  }

  function resize() {
    if (disposed) return;
    updateFrustum();
  }

  function pickCity(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(tileMeshes, false).find((entry) => entry.object.userData.territoryId);
    return hit ? hit.object.userData.territoryId : null;
  }

  function screenToMap(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const point = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(groundPlane, point)) return null;
    return mapPosition({ x: point.x, z: point.z });
  }

  function panBy(deltaX, deltaY) {
    const rect = canvas.getBoundingClientRect();
    const unitsPerPixel = camera.top * 2 / Math.max(1, rect.height);
    const sensitivity = 1.12;
    const nextX = -deltaX * unitsPerPixel * sensitivity;
    const nextZ = deltaY * unitsPerPixel * sensitivity;
    panVelocityX = 0;
    panVelocityZ = 0;
    camera.position.x += nextX;
    camera.position.z += nextZ;
    cameraTarget.x += nextX;
    cameraTarget.z += nextZ;
    camera.lookAt(cameraTarget);
    updateSunShadowFocus();
  }

  function flingPan(velocityX, velocityY) {
    const rect = canvas.getBoundingClientRect();
    const unitsPerPixel = camera.top * 2 / Math.max(1, rect.height) * 1.12;
    panVelocityX = Math.max(-24, Math.min(24, -velocityX * unitsPerPixel));
    panVelocityZ = Math.max(-24, Math.min(24, velocityY * unitsPerPixel));
  }

  function advancePanMomentum(deltaSeconds) {
    const speed = Math.hypot(panVelocityX, panVelocityZ);
    if (speed < 0.035) {
      panVelocityX = 0;
      panVelocityZ = 0;
      return;
    }
    const nextX = panVelocityX * deltaSeconds;
    const nextZ = panVelocityZ * deltaSeconds;
    camera.position.x += nextX;
    camera.position.z += nextZ;
    cameraTarget.x += nextX;
    cameraTarget.z += nextZ;
    const damping = Math.exp(-4.2 * deltaSeconds);
    panVelocityX *= damping;
    panVelocityZ *= damping;
    camera.lookAt(cameraTarget);
    updateSunShadowFocus();
  }

  function handleWheel(event) {
    event.preventDefault();
    applyZoomScale(event.deltaY > 0 ? 1.08 : 0.925);
  }
  canvas.addEventListener('wheel', handleWheel, { passive: false });

  function render(deltaSeconds = 1 / 60) {
    if (disposed) return;
    const frameDelta = Math.max(0, Math.min(0.11, Number(deltaSeconds) || 0));
    elapsed += frameDelta;
    advancePanMomentum(frameDelta);
    refreshMapOverlaysForEdit();
    syncCityVisuals();
    syncNatureAnimations();
    syncWorkerVisuals();
    syncMarchVisuals();
    syncScoutVisuals(frameDelta);
    syncImpactEffects();
    syncAtmosphericEffects(frameDelta);
    syncHud();
    syncCityModal();
    syncCityInterior();
    hud.victory.classList.toggle('show', Boolean(state.winner));
    canvasRenderer.render(scene, camera);
  }

  function destroy() {
    disposed = true;
    hideBattleResultModal();
    root.removeEventListener('pointerdown', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
    canvas.removeEventListener('wheel', handleWheel);
    scene.traverse((object) => {
      object.geometry?.dispose?.();
      const materialsToDispose = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
      for (const material of materialsToDispose) {
        material.map?.dispose?.();
        material.dispose?.();
      }
    });
    hud.root?.remove?.();
    canvas?.remove?.();
    style?.remove?.();
    canvasRenderer.dispose();
  }

  updateFrustum();
  updateSunShadowFocus();
  return {
    canvas,
    buttons,
    render,
    resize,
    pickCity,
    screenToMap,
    panBy,
    flingPan,
    zoomBy: applyZoomScale,
    openDeployment,
    setDeploymentCount,
    closeDeployment,
    openCapitalConfirm,
    closeCapitalConfirm,
    openCityModal,
    closeCityModal,
    openCityInterior,
    closeCityInterior,
    focusHome: focusHomeCity,
    destroy
  };
}
