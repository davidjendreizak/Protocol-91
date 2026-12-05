import * as THREE from 'three';

/**
 * Cycles Baked Lightmap Manager (`uv1` / TEXCOORD_1)
 * - Loads denoised Blender Cycles GI lightmap atlases (`lm_main`, `lm_corr`, `lm_hall2`, `lm_hall3`)
 *   encoded as sRGB JPGs on UV channel 1 (`tex.channel = 1`, `flipY = false`).
 * - Clones shared materials per `(zoneKey, mat.uuid)` BEFORE SceneOptimizer so meshes in different
 *   zones get their exact GI atlas while still batching cleanly into minimal Draw Calls.
 * - Dynamically scales `lightMapIntensity` with `ceilingOn` & `emergency` so turning off lights
 *   or activating Red Alert at the terminal remains 100% responsive!
 * - Fully live A/B toggleable via `GraphicsSettings.get('lightmapsEnabled')`.
 */

function classifyLightmapZone(name) {
  if (!name) return null;
  if (
    name.startsWith('ITEM_') ||
    name.startsWith('INTERACT_') ||
    name.startsWith('VAULT1_') ||
    name.startsWith('VAULT2_') ||
    name.startsWith('SHAFT_ElevDoor') ||
    name === 'COMPUTER_SCREEN' ||
    name === 'HALL_WindowGlass' ||
    name.startsWith('LightSwitch') ||
    name.includes('Glow') ||
    name.includes('Skylights') ||
    name.includes('FloorLEDs') ||
    name.includes('LED_') ||
    name.includes('CornerLEDs') ||
    name.includes('ChamberLights') ||
    name.includes('StatusLED') ||
    name.includes('WindowMesh')
  ) {
    return null;
  }
  if (name.startsWith('CHALL_') || name.startsWith('STORY_HALL3_')) return 'hall3';
  if (name.startsWith('HALL_') || name.startsWith('STORY_HALL2_')) return 'hall2';
  if (
    name.startsWith('CORR_') ||
    name.startsWith('SCIFI_Frame_CN') ||
    name.startsWith('SCIFI_Frame_CS') ||
    name.startsWith('SCIFI_Panels_CN') ||
    name.startsWith('SCIFI_Panels_CS') ||
    name.startsWith('SCIFI_Corr') ||
    name.startsWith('STORY_CORR_')
  ) {
    return 'corr';
  }
  if (
    name.startsWith('ROOM_') ||
    name.startsWith('FURN_') ||
    name.startsWith('SCIFI_') ||
    name.startsWith('STORY_MAIN_') ||
    name === 'MOD_ComputerWallMount'
  ) {
    return 'main';
  }
  return null;
}

function getRootName(obj, bunkerRoot) {
  let cur = obj;
  while (cur && cur.parent && cur.parent !== bunkerRoot) {
    cur = cur.parent;
  }
  return cur?.name || obj.name || '';
}

export class LightmapManager {
  constructor(renderer, settings) {
    this.renderer = renderer;
    this.settings = settings;
    this.loader = new THREE.TextureLoader();
    this.atlases = {}; // zoneKey -> THREE.Texture
    this.zoneMaterials = { main: [], corr: [], hall2: [], hall3: [] };
    this._currentIntensity = { main: 0.42, corr: 0.42, hall2: 0.44, hall3: 0.52 };
    this._baseIntensity = { main: 0.42, corr: 0.42, hall2: 0.44, hall3: 0.52 };
    this._loadedCount = 0;

    this._preloadAtlases();

    this._unsub = settings.subscribe((key) => {
      if (key === 'preset' || key === 'lightmapsEnabled') {
        this._syncEnabledImmediate();
      }
    });
  }

  _preloadAtlases() {
    const aniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    for (const zk of ['main', 'corr', 'hall2', 'hall3']) {
      const tex = this.loader.load(
        `./lightmaps/lm_${zk}.jpg`,
        () => {
          this._loadedCount++;
          tex.needsUpdate = true;
        },
        undefined,
        () => {
          // Silently skip if atlas file hasn't been generated yet
        }
      );
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      tex.channel = 1; // Samples glTF TEXCOORD_1 (Three.js geometry.attributes.uv1 = UVMap_Lightmap)
      tex.anisotropy = aniso;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      this.atlases[zk] = tex;
    }
  }

  /**
   * Binds Cycles GI lightmaps to all static zone meshes that carry `geometry.attributes.uv1`.
   * Must run BEFORE SceneOptimizer & MaterialUpgrader so batched & upgraded materials inherit `lightMap`!
   */
  applyToBunker(bunkerRoot) {
    if (!bunkerRoot) return 0;
    const enabled = !!this.settings.get('lightmapsEnabled');
    const clonedCache = new Map(); // `${zk}::${origMat.uuid}` -> clonedMat
    let applied = 0;

    bunkerRoot.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry || !obj.geometry.attributes.uv1) return;
      const rootName = getRootName(obj, bunkerRoot);
      const zk = classifyLightmapZone(obj.name) || classifyLightmapZone(rootName);
      if (!zk || !this.atlases[zk]) return;

      const atlas = this.atlases[zk];
      const applyMat = (mat) => {
        if (!mat || mat.isShaderMaterial || mat.isMeshBasicMaterial || mat.transparent) return mat;
        const cacheKey = `${zk}::${mat.uuid}`;
        let target = clonedCache.get(cacheKey);
        if (!target) {
          target = mat.clone();
          target.lightMap = atlas;
          target.lightMapIntensity = enabled ? this._baseIntensity[zk] : 0.0;
          target.userData.lmZone = zk;
          target.needsUpdate = true;
          clonedCache.set(cacheKey, target);
          this.zoneMaterials[zk].push(target);
        }
        return target;
      };

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map(applyMat);
      } else {
        obj.material = applyMat(obj.material);
      }
      applied++;
    });

    console.info(`[Cycles LightmapManager] Bound uv1 GI lightmaps onto ${applied} meshes (${clonedCache.size} zone materials).`);
    return applied;
  }

  /** Called by MaterialUpgrader when it clones/swaps a material to MeshPhysicalMaterial so we keep tracking it */
  trackUpgradedMaterial(mat) {
    const zk = mat?.userData?.lmZone;
    if (zk && this.zoneMaterials[zk] && !this.zoneMaterials[zk].includes(mat)) {
      this.zoneMaterials[zk].push(mat);
    }
  }

  _syncEnabledImmediate() {
    const enabled = !!this.settings.get('lightmapsEnabled');
    for (const zk of Object.keys(this.zoneMaterials)) {
      const val = enabled ? this._currentIntensity[zk] : 0.0;
      for (const m of this.zoneMaterials[zk]) {
        m.lightMapIntensity = val;
      }
    }
  }

  /** Smooth per-frame response to ceiling light switches & emergency red alarm */
  update(dt, { ceilingOn = true, emergency = false } = {}) {
    const enabled = !!this.settings.get('lightmapsEnabled');
    const k = 1 - Math.exp(-4.0 * dt);

    for (const zk of Object.keys(this.zoneMaterials)) {
      const base = this._baseIntensity[zk];
      let target = 0.0;
      if (enabled) {
        if (emergency) {
          target = base * 0.20;
        } else if (zk === 'main' || zk === 'corr') {
          target = ceilingOn ? base : base * 0.22;
        } else {
          target = base;
        }
      }
      const cur = this._currentIntensity[zk];
      if (Math.abs(cur - target) < 0.002) continue;
      const next = THREE.MathUtils.lerp(cur, target, k);
      this._currentIntensity[zk] = next;
      const list = this.zoneMaterials[zk];
      for (let i = 0; i < list.length; i++) {
        list[i].lightMapIntensity = next;
      }
    }
  }

  dispose() {
    this._unsub?.();
    for (const tex of Object.values(this.atlases)) {
      tex?.dispose();
    }
  }
}
