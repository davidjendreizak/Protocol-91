import * as THREE from 'three';

/**
 * Phase 1: Renderer, Color Management & Tone Mapping Module
 * - Enforces Three.js r170 modern color management (ColorManagement.enabled = true, SRGBColorSpace output)
 * - Configures WebGLRenderer pixelRatio (capped <= 2) & powerPreference cleanly from central GraphicsSettings
 * - Supports live A/B switching between AgX (recommended / matches Blender 5), ACESFilmic, and Neutral
 * - Audits & enforces exact sRGB vs Linear (NoColorSpace) on every texture slot of every loaded GLB/mesh
 */

export const TONE_MAPPING_MODES = {
  AgX: THREE.AgXToneMapping,
  ACESFilmic: THREE.ACESFilmicToneMapping,
  Neutral: THREE.NeutralToneMapping,
};

// Recommended exposure calibration per tone mapper so switching modes stays perceptually balanced!
export const TONE_MAPPING_DEFAULT_EXPOSURE = {
  AgX: 1.04,
  ACESFilmic: 0.92,
  Neutral: 0.98,
};

const COLOR_SLOTS = ['map', 'emissiveMap'];
const DATA_SLOTS = [
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'bumpMap',
  'displacementMap',
  'alphaMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'specularIntensityMap',
  'transmissionMap',
  'thicknessMap',
];

export function createConfiguredRenderer(canvas, settings) {
  THREE.ColorManagement.enabled = true;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
    depth: true,
  });

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !!settings.get('shadowsEnabled');
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  applyRendererSettings(renderer, settings);

  settings.subscribe((key) => {
    if (
      key === 'preset' ||
      key === 'maxPixelRatio' ||
      key === 'toneMapping' ||
      key === 'exposure' ||
      key === 'shadowsEnabled'
    ) {
      applyRendererSettings(renderer, settings);
    }
  });

  return renderer;
}

export function applyRendererSettings(renderer, settings, dprScale = 1.0) {
  const maxPR = Math.min(2.0, settings.get('maxPixelRatio') || 1.5);
  const clampedScale = Math.max(0.55, Math.min(1.0, dprScale));
  const dpr = Math.max(0.65, Math.min(window.devicePixelRatio || 1, maxPR) * clampedScale);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const tmKey = settings.get('toneMapping') || 'AgX';
  renderer.toneMapping = TONE_MAPPING_MODES[tmKey] ?? THREE.AgXToneMapping;
  renderer.toneMappingExposure = settings.get('exposure') ?? 1.04;

  const shadowsOn = !!settings.get('shadowsEnabled');
  if (renderer.shadowMap.enabled !== shadowsOn) {
    renderer.shadowMap.enabled = shadowsOn;
    renderer.shadowMap.needsUpdate = true;
  }
}

/**
 * Audits every texture on an Object3D hierarchy and enforces:
 * - Albedo / Emissive -> THREE.SRGBColorSpace
 * - Normal / Roughness / Metalness / AO / Data -> THREE.NoColorSpace (linear)
 */
export function enforceTextureColorSpaces(root, label = 'scene') {
  let fixedColor = 0;
  let fixedData = 0;
  let totalTextures = 0;
  const seen = new Set();

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      for (const slot of COLOR_SLOTS) {
        const tex = mat[slot];
        if (tex && tex.isTexture && !seen.has(tex)) {
          seen.add(tex);
          totalTextures++;
          if (tex.colorSpace !== THREE.SRGBColorSpace) {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.needsUpdate = true;
            fixedColor++;
          }
        }
      }
      for (const slot of DATA_SLOTS) {
        const tex = mat[slot];
        if (tex && tex.isTexture && !seen.has(tex)) {
          seen.add(tex);
          totalTextures++;
          if (tex.colorSpace !== THREE.NoColorSpace) {
            tex.colorSpace = THREE.NoColorSpace;
            tex.needsUpdate = true;
            fixedData++;
          }
        }
      }
    }
  });

  if (fixedColor > 0 || fixedData > 0) {
    console.info(`[Phase 1 ColorAudit:${label}] Checked ${totalTextures} textures — fixed ${fixedColor} sRGB, ${fixedData} linear.`);
  }
  return { totalTextures, fixedColor, fixedData };
}
