/**
 * Central Graphics Settings & Quality Presets for Protocol '91
 * Single source of truth for Phases 0–7 (low / medium / high + individual A/B toggles).
 * Gameplay & controls remain 100% decoupled from rendering features.
 */

export const GRAPHICS_PRESETS = {
  low: {
    preset: 'low',
    // Phase 1: Renderer & Color
    maxPixelRatio: 1.0,
    toneMapping: 'AgX', // 'AgX' | 'ACESFilmic' | 'Neutral'
    exposure: 1.04,
    // Phase 2: PBR & Textures
    anisotropy: 4,
    physicalMaterials: false,
    // Phase 3: Lighting & Shadows
    shadowsEnabled: true,
    shadowMapSize: 512,
    hallShadowEnabled: false,
    iblIntensityMain: 0.22,
    iblIntensityHall: 0.45,
    fogEnabled: true,
    // Phase 4: Post-Processing
    postProcessing: false,
    aoEnabled: false,
    bloomEnabled: false,
    bloomStrength: 0.14,
    bloomThreshold: 1.40,
    bloomRadius: 0.25,
    colorGradingEnabled: false,
    vignetteStrength: 0.20,
    filmGrainStrength: 0.0,
    aaMode: 'native', // 'native' | 'msaa-rt' | 'smaa'
    // Phase 5: Atmosphere & Effects
    dustMotesEnabled: false,
    godraysEnabled: false,
    godrayIntensity: 0.0,
    rimHighlightEnabled: false,
    // Phase 6: Adaptive Performance & Culling
    occlusionCulling: true,
    adaptiveQuality: true,
    targetFps: 60,
    // Phase 7: Art Direction & Camera Polish
    cameraMotion: false,
    lightmapsEnabled: true,
    surfaceDetailsEnabled: false,
  },
  medium: {
    preset: 'medium',
    maxPixelRatio: 1.5,
    toneMapping: 'AgX',
    exposure: 1.00,
    anisotropy: 8,
    physicalMaterials: true,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    hallShadowEnabled: true,
    iblIntensityMain: 0.26,
    iblIntensityHall: 0.44,
    fogEnabled: true,
    postProcessing: true,
    aoEnabled: false,
    bloomEnabled: true,
    bloomStrength: 0.16,
    bloomThreshold: 1.38,
    bloomRadius: 0.28,
    colorGradingEnabled: true,
    vignetteStrength: 0.22,
    filmGrainStrength: 0.015,
    aaMode: 'smaa',
    dustMotesEnabled: true,
    godraysEnabled: true,
    godrayIntensity: 0.85,
    rimHighlightEnabled: true,
    occlusionCulling: true,
    adaptiveQuality: true,
    targetFps: 60,
    cameraMotion: true,
    lightmapsEnabled: true,
    surfaceDetailsEnabled: true,
  },
  high: {
    preset: 'high',
    maxPixelRatio: 2.0,
    toneMapping: 'AgX',
    exposure: 1.00,
    anisotropy: 16,
    physicalMaterials: true,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    hallShadowEnabled: true,
    iblIntensityMain: 0.28,
    iblIntensityHall: 0.48,
    fogEnabled: true,
    postProcessing: true,
    aoEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.18,
    bloomThreshold: 1.35,
    bloomRadius: 0.30,
    colorGradingEnabled: true,
    vignetteStrength: 0.24,
    filmGrainStrength: 0.018,
    aaMode: 'smaa',
    dustMotesEnabled: true,
    godraysEnabled: true,
    godrayIntensity: 1.0,
    rimHighlightEnabled: true,
    occlusionCulling: true,
    adaptiveQuality: false,
    targetFps: 60,
    cameraMotion: true,
    lightmapsEnabled: true,
    surfaceDetailsEnabled: true,
  },
};

export class GraphicsSettings {
  constructor(initialPreset = 'medium') {
    const base = GRAPHICS_PRESETS[initialPreset] || GRAPHICS_PRESETS.medium;
    this.values = {
      ...base,
      debugOverlay: false, // Disabled by default; toggleable in Settings
    };
    this._listeners = new Set();
  }

  get(key) {
    return this.values[key];
  }

  getAll() {
    return { ...this.values };
  }

  set(key, val) {
    if (this.values[key] === val) return;
    this.values[key] = val;
    this._notify(key, val);
  }

  applyPreset(presetName) {
    const preset = GRAPHICS_PRESETS[presetName];
    if (!preset) return;
    const keepDebug = this.values.debugOverlay;
    this.values = { ...preset, debugOverlay: keepDebug };
    this._notify('preset', presetName);
  }

  toggle(key) {
    this.set(key, !this.values[key]);
    return this.values[key];
  }

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _notify(changedKey, value) {
    for (const fn of this._listeners) {
      try {
        fn(changedKey, value, this.values);
      } catch (err) {
        console.error('[GraphicsSettings listener error]', err);
      }
    }
  }
}
