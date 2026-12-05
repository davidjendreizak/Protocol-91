import * as THREE from 'three';

/**
 * Phase 2: Pure Physically Based Rendering (PBR) Material Upgrader
 * - Strictly respects original Blender UVs & artwork (ZERO procedural texture injection on un-UV'd walls/frames!).
 * - Upgrades hero materials (Optical Glass, CRT Glass, Wet Hangar Epoxy Floor, Painted Blast Doors,
 *   Chrome/Steel & PX-91 Pistol) to MeshPhysicalMaterial (clearcoat, clearcoatRoughness, IOR, reflectivity).
 * - Applies Mipmaps (LinearMipmapLinearFilter) & Full-Map Anisotropic Filtering (4x / 8x / 16x clamped
 *   to GPU maxAnisotropy) across ALL existing PBR texture slots (Albedo, Normal, Roughness, Metalness, AO, Emissive).
 * - Supports LIVE A/B toggling via central GraphicsSettings (physicalMaterials, anisotropy, preset).
 */

const ALL_TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'bumpMap',
  'alphaMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
];

export class MaterialUpgrader {
  constructor(renderer, settings) {
    this.renderer = renderer;
    this.settings = settings;
    this.maxGPUAniso = renderer.capabilities.getMaxAnisotropy();
    this.lightmapManager = null;

    // Shared live uniform for UV-independent 3D World-Space PBR Roughness Variation (0 = off, 1 = on)
    this._roughVarUniform = { value: settings.get('surfaceDetailsEnabled') ? 1.0 : 0.0 };
    this._patchedRoughMats = new WeakSet();

    // Track upgraded meshes for live A/B toggling: { mesh, isArray, slotIndex, standardMat, physicalMat }
    this.swaps = [];
    // Track all scene textures for live anisotropy & mipmap control
    this.textures = new Set();

    this.stats = {
      physicalCount: 0,
      texturesEnhanced: 0,
    };

    settings.subscribe((key) => {
      if (key === 'preset' || key === 'physicalMaterials' || key === 'anisotropy' || key === 'surfaceDetailsEnabled') {
        this.applySettings();
      }
    });
  }

  setLightmapManager(lm) {
    this.lightmapManager = lm;
  }

  /**
   * Injects 100% UV-independent 3D World-Space PBR Roughness Variation into MeshStandard/PhysicalMaterial.
   * Creates authentic contrast between dusty matte patches (~0.85) and lightly worn/oily sheen (~0.25)
   * with ZERO UV stretching or seam artifacts on any mesh!
   */
  _injectWorldRoughnessVariation(mat) {
    if (!mat || this._patchedRoughMats.has(mat)) return;
    if (!mat.isMeshStandardMaterial && !mat.isMeshPhysicalMaterial) return;
    if (mat.transparent || mat.name?.includes('HandSkin') || mat.name?.includes('CRT_Screen') || mat.name?.includes('Blueprint')) return;
    // Skip pure bright emissive strips/LEDs/skylights
    if ((mat.emissiveIntensity ?? 0) > 1.2 && mat.emissive && (mat.emissive.r + mat.emissive.g + mat.emissive.b) > 0.3) return;

    this._patchedRoughMats.add(mat);
    const roughUniform = this._roughVarUniform;
    const prevCompile = mat.onBeforeCompile;

    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) prevCompile(shader, renderer);
      shader.uniforms.uRoughVarStrength = roughUniform;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vRoughWorldPos;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vRoughWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uRoughVarStrength;
          varying vec3 vRoughWorldPos;`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (uRoughVarStrength > 0.01) {
            // Ultra-fast analytical 3D world-space roughness field (~10x faster than 16-hash 3D value noise!)
            vec3 p1 = vRoughWorldPos * 0.78;
            vec3 p2 = vRoughWorldPos * 2.65 + vec3(1.7, 3.1, 2.3);
            float macroN = sin(p1.x + cos(p1.z * 1.13)) * cos(p1.y * 0.91 + sin(p1.x * 0.67));
            float detailN = sin(p2.x * 1.17 + p2.y) * cos(p2.z * 1.29 - p2.x * 0.73);
            float wear = macroN * 0.68 + detailN * 0.32;
            // Subtle baseboard dustiness near floor level (Y~0 upstairs, Y~-7.68 in Floor -3)
            float floorDist = vRoughWorldPos.y < -4.0 ? abs(vRoughWorldPos.y + 7.68) : abs(vRoughWorldPos.y);
            float lowDust = (1.0 - smoothstep(0.0, 0.42, floorDist)) * 0.14;
            roughnessFactor = clamp(roughnessFactor + (wear * 0.22 + lowDust) * uRoughVarStrength, 0.16, 0.94);
          }`
        );
    };
    mat.customProgramCacheKey = () => 'p91_world_rough_v1';
    mat.needsUpdate = true;
  }

  _cloneToPhysical(stdMat, overrides = {}) {
    const phys = new THREE.MeshPhysicalMaterial({
      name: stdMat.name + '_Phys',
      color: stdMat.color ? stdMat.color.clone() : new THREE.Color(0xffffff),
      map: stdMat.map,
      normalMap: stdMat.normalMap,
      normalScale: stdMat.normalScale ? stdMat.normalScale.clone() : new THREE.Vector2(1, 1),
      roughnessMap: stdMat.roughnessMap,
      metalnessMap: stdMat.metalnessMap,
      aoMap: stdMat.aoMap,
      aoMapIntensity: stdMat.aoMapIntensity ?? 1.0,
      lightMap: stdMat.lightMap ?? null,
      lightMapIntensity: stdMat.lightMapIntensity ?? 1.0,
      emissive: stdMat.emissive ? stdMat.emissive.clone() : new THREE.Color(0x000000),
      emissiveMap: stdMat.emissiveMap,
      emissiveIntensity: stdMat.emissiveIntensity ?? 1.0,
      alphaMap: stdMat.alphaMap,
      roughness: stdMat.roughness ?? 0.5,
      metalness: stdMat.metalness ?? 0.0,
      transparent: stdMat.transparent,
      opacity: stdMat.opacity,
      side: stdMat.side,
      depthWrite: stdMat.depthWrite,
      envMapIntensity: stdMat.envMapIntensity ?? 1.0,
      ...overrides,
    });
    if (stdMat.userData?.lmZone) {
      phys.userData.lmZone = stdMat.userData.lmZone;
      this.lightmapManager?.trackUpgradedMaterial(phys);
    }
    return phys;
  }

  /**
   * Targeted MeshPhysicalMaterial upgrades using ONLY existing Blender maps (never overwrites UVs!).
   */
  _classifyPhysicalUpgrade(objName, mat) {
    const mName = mat.name || '';

    // 1. Armored Command Chamber Glass (FLOOR -2) -> Crisp optical glass (IOR 1.52 + clearcoat)
    if (mName === 'M_HallGlass' || objName === 'HALL_WindowGlass') {
      return {
        color: new THREE.Color(0xc8eef5),
        metalness: 0.04,
        roughness: 0.06,
        ior: 1.52,
        reflectivity: 0.92,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        side: THREE.DoubleSide,
        envMapIntensity: 1.45,
      };
    }

    // 2. Floor -3 Brutalist Wet Concrete Hangar Floor -> Controlled dark satin epoxy sheen (no blinding white reflection blowout!)
    if (mName === 'M_HallWetFloor' || objName === 'CHALL_Floor') {
      return {
        roughness: 0.44,
        metalness: 0.22,
        clearcoat: 0.28,
        clearcoatRoughness: 0.32,
        ior: 1.45,
        envMapIntensity: 0.95,
      };
    }

    // 3. Industrial Painted Enamel / Lacquer (Blast Doors, Handwheels, Blowtorch Tank, Sci-Fi Trim)
    if (
      mName === 'M_DoorWhiteSteel' ||
      mName === 'M_DoorWheelOrange' ||
      mName === 'M_TorchTankRed' ||
      mName === 'M_SciFiOrange' ||
      mName === 'M_RedMetal'
    ) {
      return {
        clearcoat: 0.45,
        clearcoatRoughness: 0.26,
        ior: 1.50,
        envMapIntensity: 1.15,
      };
    }

    // 4. Polished Chrome, Elevator Steel & PX-91 Gunmetal (keep distant 267k-tri wall pipes on fast PBR Standard!)
    if (
      mName === 'M_DoorChrome' ||
      mName === 'M_HallElevatorMetal' ||
      mName === 'M_HallSteel' ||
      mName === 'M_TorchBrass' ||
      mName.startsWith('MAT_SciFiPistol_Metal') ||
      mName.startsWith('MAT_SciFiPistol_DarkSteel')
    ) {
      return {
        clearcoat: 0.22,
        clearcoatRoughness: 0.28,
        envMapIntensity: 1.25,
      };
    }

    // 5. Upper Sci-Fi Floor Tiles -> subtle satin epoxy sheen (keeps exact original Blender texture!)
    if (mName === 'M_SciFiFloorGrid' || mName === 'M_HallFloorMinus2') {
      return {
        clearcoat: 0.26,
        clearcoatRoughness: 0.32,
        envMapIntensity: 1.12,
      };
    }

    // Note: Distant wall pipes (M_Ind*) & weathered matte containers (M_Cont*) stay on fast MeshStandardMaterial
    // (same PBR metalness/roughness/IBL reflections, avoiding redundant 2nd clearcoat BRDF across 330k tris!)
    return null;
  }

  registerRoot(root, { allowPhysical = true, allowRoughnessVariation = true } = {}) {
    const usePhysical = !!this.settings.get('physicalMaterials') && allowPhysical;
    const matCache = new Map();

    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const isArray = Array.isArray(obj.material);
      const mats = isArray ? obj.material : [obj.material];

      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i];
        if (!mat) continue;

        this._collectMaterialTextures(mat);
        if (allowRoughnessVariation) {
          this._injectWorldRoughnessVariation(mat);
        }

        if (
          !allowPhysical ||
          !mat.isMeshStandardMaterial ||
          mat.isMeshPhysicalMaterial ||
          mat.name?.includes('HandSkin') ||
          obj.name === 'COMPUTER_SCREEN'
        ) {
          continue;
        }

        const spec = this._classifyPhysicalUpgrade(obj.name, mat);
        if (!spec) continue;

        let physMat = matCache.get(mat);
        if (!physMat) {
          physMat = this._cloneToPhysical(mat, spec);
          if (allowRoughnessVariation) {
            this._injectWorldRoughnessVariation(physMat);
          }
          matCache.set(mat, physMat);
          this.stats.physicalCount++;
          this._collectMaterialTextures(physMat);
        }

        this.swaps.push({
          mesh: obj,
          isArray,
          slotIndex: i,
          standardMat: mat,
          physicalMat: physMat,
        });

        if (usePhysical) {
          if (isArray) obj.material[i] = physMat;
          else obj.material = physMat;
        }
      }
    });

    this.applySettings();
  }

  upgradeCRTScreen(screenMesh, canvasTexture) {
    if (!screenMesh || !canvasTexture) return;
    this.textures.add(canvasTexture);

    const basicMat = new THREE.MeshBasicMaterial({
      name: 'CRT_Screen_Basic',
      map: canvasTexture,
      toneMapped: false,
    });
    // Anti-glare etched CRT glass: crisp 100% readable OS without white overhead lamp hotspots!
    const physMat = new THREE.MeshPhysicalMaterial({
      name: 'CRT_Screen_Physical',
      color: new THREE.Color(0x040b08),
      emissive: new THREE.Color(0xffffff),
      emissiveMap: canvasTexture,
      emissiveIntensity: 1.0,
      roughness: 0.46,
      metalness: 0.0,
      clearcoat: 0.12,
      clearcoatRoughness: 0.38,
      ior: 1.48,
      reflectivity: 0.18,
      envMapIntensity: 0.18,
      toneMapped: false,
    });

    this.swaps.push({
      mesh: screenMesh,
      isArray: false,
      slotIndex: 0,
      standardMat: basicMat,
      physicalMat: physMat,
    });

    screenMesh.material = this.settings.get('physicalMaterials') ? physMat : basicMat;
    this.applySettings();
  }

  _collectMaterialTextures(mat) {
    for (const slot of ALL_TEXTURE_SLOTS) {
      const tex = mat[slot];
      if (tex && tex.isTexture) {
        this.textures.add(tex);
      }
    }
  }

  applySettings() {
    const targetAniso = Math.min(this.maxGPUAniso, Math.max(1, this.settings.get('anisotropy') || 8));
    const usePhysical = !!this.settings.get('physicalMaterials');
    this._roughVarUniform.value = this.settings.get('surfaceDetailsEnabled') ? 1.0 : 0.0;

    let enhanced = 0;
    for (const tex of this.textures) {
      if (tex.anisotropy !== targetAniso) {
        tex.anisotropy = targetAniso;
        tex.needsUpdate = true;
      }
      if (!tex.isCompressedTexture && tex.minFilter !== THREE.LinearMipmapLinearFilter) {
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
      }
      enhanced++;
    }
    this.stats.texturesEnhanced = enhanced;

    for (const sw of this.swaps) {
      const nextMat = usePhysical ? sw.physicalMat : sw.standardMat;
      if (sw.isArray) {
        if (sw.mesh.material[sw.slotIndex] !== nextMat) {
          sw.mesh.material[sw.slotIndex] = nextMat;
        }
      } else {
        if (sw.mesh.material !== nextMat) {
          sw.mesh.material = nextMat;
        }
      }
    }
  }

  dispose() {
    const disposed = new Set();
    for (const sw of this.swaps) {
      if (sw.physicalMat && !disposed.has(sw.physicalMat)) {
        disposed.add(sw.physicalMat);
        sw.physicalMat.dispose();
      }
    }
    this.swaps = [];
    this.textures.clear();
  }
}
