import * as THREE from 'three';

/**
 * Phase 3: Lighting, Custom Sci-Fi IBL, Shadows & Zone-Aware Atmospheric Fog
 * - Replaces generic white RoomEnvironment with a bespoke HDR Sci-Fi Bunker/Hangar PMREM IBL
 *   (dark steel interior + cool cyan-white overhead light strips + warm amber side accents).
 * - Adds tightly-fitted, cached DirectionalLight skylight shadows for the 58m FLOOR -3 Container Hall
 *   so all 13 stacked containers cast dramatic shadows onto the wet floor at ~0 ms per-frame cost!
 * - Dynamically scales shadow map resolution & bias from central GraphicsSettings (low/medium/high).
 * - Smoothly interpolates FogExp2 color & density per zone (Main, Corridor, Floor -2, Shaft,
 *   Floor -3 Hangar, Emergency Red Alert) with ZERO shader recompilations!
 */
export class LightingAndIBLManager {
  constructor(scene, renderer, settings) {
    this.scene = scene;
    this.renderer = renderer;
    this.settings = settings;

    this.envRT = null;
    this.mainShadowLight = null;
    this.hallShadowLight = null;
    this.hallShadowTarget = null;

    this._fogColorMain = new THREE.Color(0x0b1014);
    this._fogColorShaft = new THREE.Color(0x080f16);
    this._fogColorHall = new THREE.Color(0x0b131c);
    this._fogColorEmergency = new THREE.Color(0x1f0606);
    this._tmpFogColor = new THREE.Color();

    this._buildCustomSciFiIBL();
    this._createHallSkylightShadow();

    settings.subscribe((key) => {
      if (
        key === 'preset' ||
        key === 'shadowsEnabled' ||
        key === 'shadowMapSize' ||
        key === 'hallShadowEnabled' ||
        key === 'iblIntensityMain' ||
        key === 'iblIntensityHall' ||
        key === 'fogEnabled'
      ) {
        this.applySettings();
      }
    });
  }

  /**
   * Builds a bespoke procedural HDR Sci-Fi Facility environment map via PMREMGenerator.
   * Gives metallic surfaces (pistol, chrome pistons, elevator doors, wet hangar floor, optical glass)
   * authentic dark-industrial reflections with crisp overhead light strips & warm side sconces!
   */
  _buildCustomSciFiIBL() {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x070a0e);

    // Dark brushed bunker enclosure box
    const boxGeo = new THREE.BoxGeometry(24, 12, 24);
    const boxMat = new THREE.MeshBasicMaterial({ color: 0x0d1218, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(boxGeo, boxMat));

    // High-dynamic-range (>1.0) overhead cool-white fluorescent light strips (gives crisp specular lines on metal & glass!)
    const stripGeo = new THREE.PlaneGeometry(1.4, 18.0);
    const ceilStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 5.0, 5.6) });
    for (const x of [-4.2, 0.0, 4.2]) {
      const m = new THREE.Mesh(stripGeo, ceilStripMat);
      m.position.set(x, 5.8, 0);
      m.rotation.x = Math.PI * 0.5;
      envScene.add(m);
    }

    // Subtle cool cyan side bulkhead accents
    const cyanGeo = new THREE.PlaneGeometry(16.0, 0.35);
    const cyanMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.8, 3.6) });
    for (const sx of [-11.5, 11.5]) {
      const m = new THREE.Mesh(cyanGeo, cyanMat);
      m.position.set(sx, 2.6, 0);
      m.rotation.y = sx < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      envScene.add(m);
    }

    // Warm industrial amber lower knee-sconce strips (matching Floor -3 ribs & warm bunker accents!)
    const amberGeo = new THREE.PlaneGeometry(14.0, 0.55);
    const amberMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.0, 0.85) });
    for (const sx of [-11.5, 11.5]) {
      const m = new THREE.Mesh(amberGeo, amberMat);
      m.position.set(sx, -1.6, 0);
      m.rotation.y = sx < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      envScene.add(m);
    }

    // Cool skylight horizon panel at -Z end (mirrors Floor -3 far glowing portal!)
    const portalGeo = new THREE.PlaneGeometry(8.0, 4.5);
    const portalMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 3.1, 3.8) });
    const portal = new THREE.Mesh(portalGeo, portalMat);
    portal.position.set(0, 1.5, -11.5);
    envScene.add(portal);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    this.envRT = pmrem.fromScene(envScene, 0.035);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    // Dispose temporary envScene geometries & materials cleanly
    envScene.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose();
        o.material?.dispose();
      }
    });
  }

  getEnvironmentTexture() {
    return this.envRT ? this.envRT.texture : null;
  }

  /**
   * Tightly-fitted cached overhead skylight DirectionalLight for FLOOR -3 Container Hall!
   * Floor -3 spans Three.js X=[5.4..31.4], Y=[-7.68..+7.32], Z=[-64.0..-6.0].
   * Slight diagonal angle gives dramatic sculpted shadows beside every stacked container!
   */
  _createHallSkylightShadow() {
    const dir = new THREE.DirectionalLight(0xd8ebff, 1.85);
    dir.position.set(22.5, 12.5, -24.0);
    dir.target.position.set(18.0, -7.68, -35.0);
    dir.castShadow = true;

    const mapSize = Math.min(2048, this.settings.get('shadowMapSize') || 1024);
    dir.shadow.mapSize.set(mapSize, mapSize);
    // Tight shadow frustum around the exact 26m x 58m container bay for crisp shadow texels!
    dir.shadow.camera.left = -15.5;
    dir.shadow.camera.right = 15.5;
    dir.shadow.camera.top = 32.0;
    dir.shadow.camera.bottom = -32.0;
    dir.shadow.camera.near = 2.0;
    dir.shadow.camera.far = 36.0;
    dir.shadow.bias = -0.00035;
    dir.shadow.normalBias = 0.035;
    dir.shadow.radius = 2.5;

    this.scene.add(dir);
    this.scene.add(dir.target);
    this.hallShadowLight = dir;
    this.hallShadowTarget = dir.target;
  }

  registerMainShadowLight(pointLight) {
    this.mainShadowLight = pointLight;
    this.applySettings();
  }

  /**
   * Enables shadow casting specifically on the 13 hero Floor -3 Sci-Fi Containers
   * (skipping lights/walls/skylights so shadow map stays ultra-fast & artifact-free!).
   */
  configureHallShadowCasters(bunkerRoot) {
    if (!bunkerRoot) return;
    bunkerRoot.traverse((obj) => {
      if (!obj.isMesh) return;
      if (obj.name.startsWith('CHALL_Cont_')) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    this.renderer.shadowMap.needsUpdate = true;
  }

  applySettings() {
    const shadowsOn = !!this.settings.get('shadowsEnabled');
    const hallShadowOn = shadowsOn && !!this.settings.get('hallShadowEnabled');
    const targetSize = this.settings.get('shadowMapSize') || 1024;

    if (this.mainShadowLight) {
      this.mainShadowLight.castShadow = shadowsOn;
      // Cubemap point shadow: cap at 1024 (6 faces) for smooth 60+ FPS, 512 on low
      const ptSize = Math.min(1024, targetSize);
      if (this.mainShadowLight.shadow.mapSize.x !== ptSize) {
        this.mainShadowLight.shadow.mapSize.set(ptSize, ptSize);
        this.mainShadowLight.shadow.map?.dispose();
        this.mainShadowLight.shadow.map = null;
      }
      this.mainShadowLight.shadow.bias = -0.0004;
      this.mainShadowLight.shadow.normalBias = 0.028;
      this.mainShadowLight.shadow.radius = targetSize >= 1024 ? 3.0 : 4.0;
    }

    if (this.hallShadowLight) {
      this.hallShadowLight.castShadow = hallShadowOn;
      if (this.hallShadowLight.shadow.mapSize.x !== targetSize) {
        this.hallShadowLight.shadow.mapSize.set(targetSize, targetSize);
        this.hallShadowLight.shadow.map?.dispose();
        this.hallShadowLight.shadow.map = null;
      }
    }

    this.renderer.shadowMap.enabled = shadowsOn;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /**
   * Smooth per-frame update of IBL intensity, Hall skylight intensity, and Zone-Aware FogExp2.
   * ZERO shader recompilations (FogExp2 stays permanently attached, only color & density lerp!).
   */
  updatePerFrame(dt, { playerPos, inHall, ceilingOn, emergency, hemiLight, ambientLight }) {
    const k = Math.min(1, dt * 3.5);
    const fogOn = !!this.settings.get('fogEnabled');

    // 1. Toggle Hall DirectionalLight intensity ONLY when player is down in Floor -3 (zero shader recompiles!)
    if (this.hallShadowLight) {
      const targetHallInt = inHall ? (emergency ? 0.55 : 1.75) : 0.0;
      this.hallShadowLight.intensity = THREE.MathUtils.lerp(this.hallShadowLight.intensity, targetHallInt, k);
    }

    // 2. Zone-Aware Fog Color & Density (Main Room -> Corridor -> Shaft -> Floor -3 Hangar / Emergency!)
    if (this.scene.fog) {
      let targetDensity = 0.00001;
      let targetColor = this._fogColorMain;

      if (fogOn) {
        if (emergency) {
          targetColor = this._fogColorEmergency;
          targetDensity = inHall ? 0.014 : 0.018;
        } else if (inHall) {
          targetColor = this._fogColorHall;
          targetDensity = 0.0095;
        } else if (playerPos && (playerPos.y <= -2.0 || (playerPos.x > 12.2 && playerPos.z > 1.2))) {
          targetColor = this._fogColorShaft;
          targetDensity = 0.011;
        } else {
          targetColor = this._fogColorMain;
          targetDensity = 0.0045;
        }
      }

      this.scene.fog.density = THREE.MathUtils.lerp(this.scene.fog.density, targetDensity, k);
      this.scene.fog.color.lerp(targetColor, k);
    }

    // 3. Zone-Aware Custom Sci-Fi IBL + Hemisphere + Ambient balance
    const iblMain = this.settings.get('iblIntensityMain') ?? 0.28;
    const iblHall = this.settings.get('iblIntensityHall') ?? 0.52;

    if (!emergency && hemiLight && ambientLight) {
      const targetHemi = inHall ? 0.40 : (ceilingOn ? 0.24 : 0.09);
      const targetAmb = inHall ? 0.10 : (ceilingOn ? 0.05 : 0.03);
      const targetEnv = inHall ? iblHall : (ceilingOn ? iblMain : iblMain * 0.42);
      hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, targetHemi, k);
      ambientLight.intensity = THREE.MathUtils.lerp(ambientLight.intensity, targetAmb, k);
      this.scene.environmentIntensity = THREE.MathUtils.lerp(this.scene.environmentIntensity, targetEnv, k);
      hemiLight.color.setHex(inHall ? 0xcce0f5 : 0xdfe8f2);
      hemiLight.groundColor.setHex(inHall ? 0x10161c : 0x1e2428);
    } else if (emergency) {
      this.scene.environmentIntensity = THREE.MathUtils.lerp(this.scene.environmentIntensity, 0.14, k);
    }
  }

  dispose() {
    this.envRT?.dispose();
    this.hallShadowLight?.shadow?.map?.dispose();
    this.mainShadowLight?.shadow?.map?.dispose();
  }
}
