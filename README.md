# Vạn Thành Chiến Kỳ

A mobile-first 3D RTS across **81 widely spaced fortresses**, set on a larger photorealistic aerial island with shared forests, hunting grounds and farms between settlements. Pan the battlefield, claim cities, develop your economy, and outmaneuver **six rival AI lords**.

## How to Play
- Each city has a colored, outlined territory region. Your cities glow blue; the six AI factions each have a distinct color. Non-player city labels show crossed swords when an attack can be launched and a lock when it cannot. Your capital shows a shield and cannot be captured unless you explicitly remove its protection from the city panel. Tap the home button to fly back to it.
- Tap one of your cities to enter its town view (or use **VÀO THÀNH** after selecting it). Inspect the plots and build or upgrade its **Barracks**, **Farm**, and **Pasture**: barracks add +2 recruits/s and +4% army strength per level, each farm adds +3 food/s to farm crews, and each pasture gives +1 food/s. Use **ĐIỀU 1 LÍNH RA NGOÀI** to station a soldier in the visible outer guard ring, then **THU 1 LÍNH VỀ** to recall one; guards count toward city defense. Double-tap a friendly fortress to choose it as your departure city, then tap an enemy to open the deployment panel. **ĐỔI NGUỒN** still picks a source with one tap; a single tap on an allied fortress sends reinforcements.
- Open the **VP** badge to view the seven-faction ranking. City VP follows the supplied tier curve: **20 VP at level 1, 22 at level 2, then +10% per level**, with a small lifetime-troop bonus.
- Attacks require the target city's tier VP. A rival challenge also has a **20 VP** floor: an underdog may attack a higher-VP rival once it meets that city's tier, while an attacker leading a rival may attack downward only with VP equal to or higher than the defender.
- Rivals take slower, staggered strategic turns (about **10–15 seconds** apart) and selectively upgrade frontline cities using gold and timber. Marches now take **distance-based travel time**, with larger armies moving somewhat faster.
- Send one soldier to **Chop Trees** (+5 wood/s), **Farm** (starts at +6 food/s), or **Hunt** (+8 food/s). Each crew must collect a full **500** timber or food before returning to deposit it and rejoin the garrison. If a patch runs dry, the crew automatically travels to another matching patch; if all are empty, it waits for one to regrow instead of returning with a partial load. Every shared forest, hunting ground and farm holds **1,000** resources and regrows after **60–120 seconds**; player and AI workers compete for the same patches. Farm crews gain +2 food/s for every two levels of their source city (up to +12), plus +3 food/s per built farm level (up to six levels).
- Armies consume roughly 1 food per 100 soldiers each second. Rivals send their own harvest crews and receive only a small city-based food supply; when food runs out, recruitment stops and troops suffer attrition.
- Cities visibly grow with their level: a level-1 timber barracks becomes a stone keep at level 2, a walled castle at level 3, a high keep at level 4, and a gilded royal citadel from level 5 onward. Higher levels add height and royal details. Level-1 and level-2 walls hold **70** and **84** defenders; later defense grows about **17% per level**. Gold upgrade cost compounds from **9 gold** at level 1; levels 70→85 cost about **209 million gold** in total. Wood cost remains **40 × current level**; level 3 unlocks cavalry and level 4 unlocks knights.
- Drag the map to pan; it coasts gently after a quick swipe. Use the mouse wheel to zoom. Defeat all six rival lords to win. In Edit mode, drag fortresses to rearrange them and drag the map background to pan.

## Files
- `index.html` — portrait shell with the game module entry point.
- `game.js` — touch/mouse/keyboard controls, Play/Edit mode, settings, and haptics.
- `vendor/three.module.js` — locally bundled Three.js renderer, so gameplay does not depend on a third-party CDN being reachable.
- `game_config.json` — faction palette, starting army/resources, and editable layout.
- `asset_map.json` — realistic aerial terrain texture and fortress illustration.
- `src/core/warLogic.js` — combat, VP, economy, finite shared harvest nodes, one-soldier hauling crews, city guards, AI work crews, town buildings, and upgrades.
- `src/ui/mapRenderer.js` — realistic terrain, territory borders, animated fortresses, guard-ring soldiers, deployment modal, scoreboard, and HUD.
- `tests/warLogic.test.mjs` — combat, deployment counts, VP, AI, resources, upgrades, and progression tests.
