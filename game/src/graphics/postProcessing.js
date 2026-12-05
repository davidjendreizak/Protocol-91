import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Custom Viewmodel Overlay Pass:
 * Renders First-Person Rigged Hands + PX-91 Sci-Fi Pistol directly into the Composer's HDR buffer
 * AFTER GTAO (so AO doesn't darken fingers) and BEFORE UnrealBloomPass + Color Grading + OutputPass
 * (so cyan pistol vents, glowing tritium sights & 3D muzzle flash get authentic HDR Bloom!).
 */
class ViewmodelOverlayPass extends Pass {
  constructor(vmScene, vmCamera, onMainPassEnd = null) {
    super();
    this.vmScene = vmScene;
    this.vmCamera = vmCamera;
    this.onMainPassEnd = onMainPassEnd;
    this.needsSwap = false;
    this.showViewmodel = true;
  }

  render(renderer, writeBuffer, readBuffer) {
    if (this.onMainPassEnd) this.onMainPassEnd();
    if (!this.showViewmodel || !this.vmScene || !this.vmCamera) return;

    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.clearDepth();
    renderer.render(this.vmScene, this.vmCamera);
    renderer.autoClear = prevAutoClear;
  }
}

/**
 * Custom Single-Pass Filmic Sci-Fi Color Grading + Vignette + Subtle Film Grain + Optional Micro-CA
 * Runs in linear HDR space right before OutputPass (Tone Mapping + sRGB).
 */
const FilmicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0.0 },
    uContrast: { value: 1.05 },
    uSaturation: { value: 1.04 },
    uShadowTint: { value: new THREE.Vector3(0.95, 0.99, 1.04) },   // Cool steel-teal deep shadows
    uHighlightTint: { value: new THREE.Vector3(1.02, 1.00, 0.97) }, // Crisp warm-neutral highlights
    uVignette: { value: 0.24 },
    uGrain: { value: 0.018 },
    uChromatic: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uContrast;
    uniform float uSaturation;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uChromatic;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist2 = dot(centered, centered);

      // Optional subtle radial chromatic aberration (disabled by default; kept tiny if enabled)
      vec3 col;
      if (uChromatic > 0.00001) {
        vec2 offset = centered * dist2 * uChromatic;
        float r = texture2D(tDiffuse, vUv + offset).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, vUv - offset).b;
        col = vec3(r, g, b);
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }
      // Guard against NaN / Inf propagation from any shader or bloom pass
      if (isnan(col.r) || isnan(col.g) || isnan(col.b) || isinf(col.r) || isinf(col.g) || isinf(col.b)) {
        col = vec3(0.0);
      }

      // Linear-space shadow / highlight split-toning (subtle cinematic Sci-Fi bunker mood)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float hiWeight = smoothstep(0.08, 0.75, luma);
      vec3 gradeTint = mix(uShadowTint, uHighlightTint, hiWeight);
      col *= gradeTint;

      // Gentle contrast pivot around mid-grey (0.18 linear)
      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);

      // Subtle saturation boost
      float luma2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma2), col, uSaturation);

      // Soft cinematic radial vignette
      if (uVignette > 0.001) {
        float vig = 1.0 - smoothstep(0.22, 0.85, dist2 * 1.85) * uVignette;
        col *= vig;
      }

      // Ultra-subtle animated film grain (eliminates dark gradient banding in fog!)
      if (uGrain > 0.0005) {
        float n = hash12(gl_FragCoord.xy + fract(uTime) * 431.7) - 0.5;
        col += col * (n * uGrain * 2.2) + (n * uGrain * 0.06);
        col = max(vec3(0.0), col);
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

/**
 * Phase 4: Modular Post-Processing Pipeline
 * Pass Order:
 *   RenderPass (HDR HalfFloat, 4x MSAA)
 *   -> GTAOPass (Ambient Occlusion on world geometry, optional/High)
 *   -> ViewmodelOverlayPass (Hands & Pistol into HDR buffer)
 *   -> UnrealBloomPass (Selective HDR Bloom for Emissives > threshold)
 *   -> FilmicGradePass (Color Grading + Vignette + Subtle Film Grain)
 *   -> OutputPass (AgX / ACES / Neutral Tone Mapping + sRGB)
 *   -> SMAAPass (only if aaMode === 'smaa')
 */
export class PostProcessingPipeline {
  constructor(renderer, mainScene, mainCamera, viewmodel, settings, onMainPassEnd = null) {
    this.renderer = renderer;
    this.mainScene = mainScene;
    this.mainCamera = mainCamera;
    this.viewmodel = viewmodel;
    this.settings = settings;
    this.onMainPassEnd = onMainPassEnd;

    this.composer = null;
    this.renderTarget = null;
    this.renderPass = null;
    this.gtaoPass = null;
    this.vmPass = null;
    this.bloomPass = null;
    this.gradePass = null;
    this.outputPass = null;
    this.smaaPass = null;

    this.time = 0;
    this._adaptiveSuppressAO = false;
    this.cssVignette = document.getElementById('vignette');

    this._initComposer();
    this.applySettings();

    settings.subscribe((key) => {
      if (
        key === 'preset' ||
        key === 'postProcessing' ||
        key === 'aoEnabled' ||
        key === 'bloomEnabled' ||
        key === 'bloomStrength' ||
        key === 'bloomThreshold' ||
        key === 'bloomRadius' ||
        key === 'colorGradingEnabled' ||
        key === 'vignetteStrength' ||
        key === 'filmGrainStrength' ||
        key === 'aaMode' ||
        key === 'maxPixelRatio'
      ) {
        this.applySettings();
      }
    });
  }

  _initComposer() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = this.renderer.getPixelRatio();
    const isWebGL2 = this.renderer.capabilities.isWebGL2;

    // HalfFloatType preserves HDR values > 1.0 for clean selective Bloom;
    // WebGL2 hardware MSAA (samples: 4) solves the EffectComposer antialiasing loss cleanly!
    const samples = isWebGL2 && this.settings.get('aaMode') === 'msaa-rt' ? 4 : 0;
    this.renderTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(w * dpr)),
      Math.max(1, Math.floor(h * dpr)),
      {
        type: THREE.HalfFloatType,
        samples,
      }
    );

    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);

    // 1. Main 3D Bunker Scene Pass
    this.renderPass = new RenderPass(this.mainScene, this.mainCamera);
    this.composer.addPass(this.renderPass);

    // 2. Ground-Truth Ambient Occlusion at fast 0.33x res with bilateral Poisson denoise
    //    AND in-place multiply (needsSwap = false -> eliminates redundant full-res copy pass!)
    const aoW = Math.max(256, Math.floor(w * 0.33));
    const aoH = Math.max(256, Math.floor(h * 0.33));
    this.gtaoPass = new GTAOPass(this.mainScene, this.mainCamera, aoW, aoH);
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.needsSwap = false;
    this.gtaoPass.blendIntensity = 0.62;
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.46,
      distanceExponent: 1.5,
      thickness: 0.85,
      scale: 1.0,
      samples: 5,
      distanceFallOff: 0.9,
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      radiusExponent: 2,
      rings: 2,
      samples: 4,
    });
    // Skip transparent atmospheric cones, steam, dust & glass during GTAO's normal pre-pass!
    const origOverrideVis = this.gtaoPass.overrideVisibility.bind(this.gtaoPass);
    this.gtaoPass.overrideVisibility = () => {
      origOverrideVis();
      this.mainScene.traverse((obj) => {
        if (!obj.visible) return;
        if (
          obj.name === 'GFX_Phase5_Atmosphere' ||
          obj.name.startsWith('ATMO_') ||
          obj.name === 'HALL_WindowGlass' ||
          (obj.isMesh && obj.material && !Array.isArray(obj.material) && obj.material.transparent)
        ) {
          obj.visible = false;
        }
      });
    };
    // In-place multiply onto readBuffer (saves a full 2560x1323 HalfFloat copy pass every frame!)
    this.gtaoPass.render = function (renderer, writeBuffer, readBuffer) {
      if (this._renderGBuffer) {
        this.overrideVisibility();
        this.renderOverride(renderer, this.normalMaterial, this.normalRenderTarget, 0x7777ff, 1.0);
        this.restoreVisibility();
      }
      this.gtaoMaterial.uniforms.cameraNear.value = this.camera.near;
      this.gtaoMaterial.uniforms.cameraFar.value = this.camera.far;
      this.gtaoMaterial.uniforms.cameraProjectionMatrix.value.copy(this.camera.projectionMatrix);
      this.gtaoMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse);
      this.gtaoMaterial.uniforms.cameraWorldMatrix.value.copy(this.camera.matrixWorld);
      this.renderPass(renderer, this.gtaoMaterial, this.gtaoRenderTarget, 0xffffff, 1.0);

      this.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse);
      this.renderPass(renderer, this.pdMaterial, this.pdRenderTarget, 0xffffff, 1.0);

      this.blendMaterial.uniforms.intensity.value = this.blendIntensity;
      this.blendMaterial.uniforms.tDiffuse.value = this.pdRenderTarget.texture;
      this.renderPass(renderer, this.blendMaterial, this.renderToScreen ? null : readBuffer);
    };
    this.composer.addPass(this.gtaoPass);

    // 3. Viewmodel Overlay Pass (Hands + PX-91 Pistol into HDR buffer BEFORE Bloom!)
    this.vmPass = new ViewmodelOverlayPass(
      this.viewmodel.vmScene,
      this.viewmodel.vmCamera,
      this.onMainPassEnd
    );
    this.composer.addPass(this.vmPass);

    // 4. Crisp Selective HDR Bloom (threshold >= 1.35 -> ONLY true emissives glow, ZERO milky light-fog!)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      this.settings.get('bloomStrength') ?? 0.16,
      this.settings.get('bloomRadius') ?? 0.28,
      this.settings.get('bloomThreshold') ?? 1.38
    );
    this.composer.addPass(this.bloomPass);

    // 5. Filmic Sci-Fi Color Grading + Vignette + Subtle Film Grain
    this.gradePass = new ShaderPass(FilmicGradeShader);
    this.composer.addPass(this.gradePass);

    // 6. OutputPass (applies Phase 1 AgX / ACESFilmic / Neutral Tone Mapping + sRGB)
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // 7. Optional SMAA Post Anti-Aliasing (enabled only when aaMode === 'smaa')
    this.smaaPass = new SMAAPass(Math.floor(w * dpr), Math.floor(h * dpr));
    this.composer.addPass(this.smaaPass);
  }

  applySettings() {
    if (!this.composer) return;

    const postOn = !!this.settings.get('postProcessing');
    const aoOn = postOn && !!this.settings.get('aoEnabled') && !this._adaptiveSuppressAO;
    const bloomOn = postOn && !!this.settings.get('bloomEnabled');
    const gradeOn = postOn && !!this.settings.get('colorGradingEnabled');
    const aaMode = this.settings.get('aaMode') || 'msaa-rt';

    // Update MSAA sample count cleanly on BOTH composer ping-pong targets!
    const desiredSamples = (this.renderer.capabilities.isWebGL2 && aaMode === 'msaa-rt') ? 4 : 0;
    if (this.composer.renderTarget1 && this.composer.renderTarget1.samples !== desiredSamples) {
      this.composer.renderTarget1.samples = desiredSamples;
      this.composer.renderTarget1.dispose();
    }
    if (this.composer.renderTarget2 && this.composer.renderTarget2.samples !== desiredSamples) {
      this.composer.renderTarget2.samples = desiredSamples;
      this.composer.renderTarget2.dispose();
    }

    this.gtaoPass.enabled = aoOn;
    this.bloomPass.enabled = bloomOn;
    this.bloomPass.strength = this.settings.get('bloomStrength') ?? 0.34;
    this.bloomPass.threshold = this.settings.get('bloomThreshold') ?? 0.84;
    this.bloomPass.radius = this.settings.get('bloomRadius') ?? 0.50;

    this.gradePass.enabled = gradeOn;
    this.gradePass.uniforms.uVignette.value = this.settings.get('vignetteStrength') ?? 0.26;
    this.gradePass.uniforms.uGrain.value = this.settings.get('filmGrainStrength') ?? 0.018;

    this.smaaPass.enabled = postOn && aaMode === 'smaa';

    // Avoid double-vignette when shader vignette is active
    if (this.cssVignette) {
      this.cssVignette.style.opacity = gradeOn ? '0' : '1';
    }

    this.onResize();
  }

  setAdaptiveSuppressAO(suppress) {
    const next = !!suppress;
    if (this._adaptiveSuppressAO === next) return;
    this._adaptiveSuppressAO = next;
    if (this.gtaoPass) {
      this.gtaoPass.enabled = !!this.settings.get('postProcessing') && !!this.settings.get('aoEnabled') && !next;
    }
  }

  /** Phase 7: Accepts smoothly interpolated zone color-grading values from ArtDirectionDirector */
  setGradeValues(shadowTint, highlightTint, contrast, saturation) {
    if (!this.gradePass) return;
    const u = this.gradePass.uniforms;
    u.uShadowTint.value.copy(shadowTint);
    u.uHighlightTint.value.copy(highlightTint);
    u.uContrast.value = contrast;
    u.uSaturation.value = saturation;
    this._externalGradingActive = true;
  }

  onResize() {
    if (!this.composer) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    if (this.gtaoPass) {
      this.gtaoPass.setSize(Math.max(256, Math.floor(w * 0.33)), Math.max(256, Math.floor(h * 0.33)));
    }
    if (this.bloomPass) {
      // Half-res Bloom cuts 12 internal HalfFloat blur passes by 75–94% pixels with ZERO visible quality loss!
      const bW = Math.max(256, Math.floor(w * 0.5));
      const bH = Math.max(256, Math.floor(h * 0.5));
      this.bloomPass.setSize(bW, bH);
    }
  }

  /**
   * Renders the full frame (either through EffectComposer OR direct native path on Low / Post OFF).
   */
  render(dt, { showViewmodel = true, emergency = false, inHall = false } = {}) {
    this.time += dt;

    if (!this.settings.get('postProcessing') || !this.composer) {
      // Zero-overhead direct fallback path (Low preset or Post-Processing toggled OFF for A/B!)
      this.renderer.render(this.mainScene, this.mainCamera);
      if (this.onMainPassEnd) this.onMainPassEnd();
      if (showViewmodel) {
        this.viewmodel.renderOverlay();
      }
      return;
    }

    // Update animated grain time; zone grading is smoothly driven by ArtDirectionDirector (Phase 7)
    if (this.gradePass.enabled) {
      this.gradePass.uniforms.uTime.value = this.time;
      if (!this._externalGradingActive) {
        if (emergency) {
          this.gradePass.uniforms.uShadowTint.value.set(1.06, 0.92, 0.92);
          this.gradePass.uniforms.uHighlightTint.value.set(1.06, 0.94, 0.92);
        } else if (inHall) {
          this.gradePass.uniforms.uShadowTint.value.set(0.93, 0.98, 1.06);
          this.gradePass.uniforms.uHighlightTint.value.set(1.02, 1.00, 0.96);
        } else {
          this.gradePass.uniforms.uShadowTint.value.set(0.96, 0.99, 1.03);
          this.gradePass.uniforms.uHighlightTint.value.set(1.01, 1.00, 0.98);
        }
      }
    }

    this.vmPass.showViewmodel = !!showViewmodel;
    this.composer.render(dt);
  }

  dispose() {
    this.gtaoPass?.dispose?.();
    this.bloomPass?.dispose?.();
    this.smaaPass?.dispose?.();
    this.outputPass?.dispose?.();
    this.renderTarget?.dispose?.();
    this.composer?.dispose?.();
  }
}
