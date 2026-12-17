// ... existing code ...
  createUnitGeometryCache,
  createFallbackTerrainTexture,
  createEarthGlobe,
  createIslandLayer,
  createLake,
// ... existing code ...
      <div class="vc-headrow">
        <h1 class="vc-title">VẠN THÀNH CHIẾN KỲ</h1>
        <div class="vc-head-controls">
          <button class="vc-mini-ctrl" type="button" data-action="home" aria-label="Trở về thành chính">⌂<span class="vc-home-label"> THÀNH CHÍNH</span></button>
          <button class="vc-mini-ctrl restart" type="button" data-action="open-restart" aria-label="Tải lại ván mới">🔄 VÁN MỚI</button>
        </div>
      </div>
// ... existing code ...
        <div class="vc-bottom-btns">
          <button class="vc-enter-main-btn" type="button" data-action="enter-city">
            <span>🏰</span><span>VÀO THÀNH</span>
          </button>
        </div>
      </div>
// ... existing code ...
  const oceanMaterial = new THREE.MeshBasicMaterial({ color: '#1d4b69' });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), oceanMaterial);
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

  // Full-coverage continuous landmass plane so zero cities ever float in the sea
  const landmassGeo = new THREE.PlaneGeometry(240, 240);
  landmassGeo.rotateX(-Math.PI / 2);
  const landmassMesh = new THREE.Mesh(landmassGeo, grassMaterial);
  landmassMesh.position.y = -0.12;
  scene.add(landmassMesh);

  // 3D Earth Globe declared BEFORE terrain texture loader to avoid TDZ errors
  const globeGroup = createEarthGlobe(THREE, fallbackTerrain);
  globeGroup.position.set(0, -14, 0);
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

  const lakeSand = new THREE.MeshBasicMaterial({ color: '#d4c38b', side: THREE.DoubleSide });
// ... existing code ...
  const localScoutExpiry = new Map();
  let viewHeight = 22;
  const MIN_VIEW_HEIGHT = 11;
  const MAX_VIEW_HEIGHT = 64;

  let halfViewX = 12;
// ... existing code ...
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
// ... existing code ...
  function clampCameraTarget() {
    const maxOffset = Math.max(24, 92 - viewHeight * 0.42);
    const clampedX = Math.max(-maxOffset, Math.min(maxOffset, cameraTarget.x));
    const clampedZ = Math.max(-maxOffset, Math.min(maxOffset, cameraTarget.z));
// ... existing code ...
    const isOwned = mode === 'play' && hasAnyOwnedCity && !state.winner;
    if (buttons.enterCity) buttons.enterCity.disabled = !isOwned;
    if (buttons.gatherTroopsBottom) buttons.gatherTroopsBottom.disabled = !isOwned || ownedCities <= 1;
    if (buttons.attackModeBottom) buttons.attackModeBottom.disabled = mode !== 'play' || !activeCity || Math.floor(activeCity.units) <= 1 || Boolean(state.winner);
// ... existing code ...
    refreshMapOverlaysForEdit();

    // Smoothly transition into the 3D Earth Globe when zoomed far out
    const globeStart = 38;
    const globeFull = 58;
    const globeFactor = Math.max(0, Math.min(1, (viewHeight - globeStart) / (globeFull - globeStart)));
    if (globeFactor > 0.01) {
      globeGroup.visible = true;
      globeGroup.position.set(cameraTarget.x, -4, cameraTarget.z);
      globeGroup.rotation.y += (typeof clampedDelta === 'number' ? clampedDelta : 0.016) * 0.12;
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
    syncWorkerVisuals();
// ... existing code ...
    for (const material of [oceanMaterial, shallowWaterMat, beachMaterial, grassMaterial, lakeSand, lakeWater]) {
      if (material.map) material.map.dispose();
      material.dispose();
    }
    landmassGeo.dispose();
    disposeObjectTree(globeGroup);
    canvasRenderer.dispose();
// ... existing code ...
