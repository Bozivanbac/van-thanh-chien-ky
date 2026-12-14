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

  .vc-city-modal{position:absolute;inset:0;z-index:7;display:none;align-items:flex-end;justify-content:center;padding:10px 10px calc(10px + env(safe-area-inset-bottom,0px));background:rgba(5,12,18,.52);backdrop-filter:blur(2px);pointer-events:auto}
  @media(min-height:740px){.vc-city-modal{align-items:center}}
  .vc-city-modal.show{display:flex}
  .vc-ml-card{width:100%;max-width:450px;max-height:86vh;overflow-y:auto;padding:14px;border-radius:20px;background:linear-gradient(155deg,#1d313e,#12222c);border:1.5px solid rgba(226,199,133,.72);box-shadow:0 22px 60px rgba(0,0,0,.65);color:#f5f0e1;animation:vcPopIn .16s ease-out}
  @keyframes vcPopIn{from{transform:scale(.95) translateY(8px);opacity:.6}to{transform:scale(1) translateY(0);opacity:1}}
  .vc-ml-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.1)}
  .vc-ml-badge{display:inline-block;padding:2px 8px;border-radius:7px;font-size:10.5px;font-weight:900;letter-spacing:.5px;text-transform:uppercase;margin-bottom:3px}
  .vc-ml-title{margin:0;font-size:19px;font-weight:950;color:#fae5b4;line-height:1.15}
  .vc-ml-close{width:36px;height:36px;border-radius:10px;border:1px solid #6c8891;background:#283e49;color:#fff;font-size:20px;cursor:pointer;touch-action:manipulation;flex-shrink:0}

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
  .vc-ml-guard-btns button{min-height:34px;padding:0 9px;border-radius:9px;border:1px solid #8cc6f2;background:#295273;color:#fff;font-size:11px;font-weight:850;cursor:pointer;touch-action:manipulation}
  .vc-ml-guard-btns button:disabled{opacity:.4}

  .vc-ml-actions{display:grid;grid-template-columns:repeat(2,1fr);gap:7px}
  .vc-ml-btn{min-height:48px;padding:6px;border-radius:12px;border:1px solid rgba(255,255,255,.2);font:inherit;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;cursor:pointer;touch-action:manipulation;box-shadow:0 3px 0 rgba(5,12,18,.38);text-align:center}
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
  canvas
