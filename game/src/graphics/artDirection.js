import * as THREE from 'three';

/**
 * Phase 7: Art Direction Director & Subtle First-Person Camera Polish
 *
 * 1. Unified Color-Grading & Contrast Palettes across all Bunker zones:
 *    - Smoothly interpolates FilmicGradePass (shadowTint, highlightTint, contrast, saturation)
 *      using frame-rate-independent exponential damping so zone transitions feel seamless & filmic.
 *    - Synchronizes 2D HUD Emergency Alert theme (`body.emergency-mode`) with 3D red alarm lighting.
 * 2. Tasteful First-Person Camera Dynamics (toggleable via `cameraMotion` setting):
 *    - Subtle strafe roll tilt (±0.009 rad, halved in ADS)
 *    - Gentle sprint FOV breathing (+3.2°, suppressed in ADS)
 *    - Weighted spring-damped landing dip & micro pitch nod when touching down
 *    - Ultra-subtle idle breathing micro-motion (zero tripod stiffness, zero motion sickness)
 */

const ZONE_PALETTES = {
  MAIN: {
    shadow: new THREE.Vector3(0.96, 0.99, 1.03),
    highlight: new THREE.Vector3(1.01, 1.00, 0.98),
    contrast: 1.045,
    saturation: 1.035,
  },
  CORR: {
    shadow: new THREE.Vector3(0.94, 0.98, 1.04),
    highlight: new THREE.Vector3(1.02, 1.00, 0.96),
    contrast: 1.06,
    saturation: 1.04,
  },
  HALL2: {
    shadow: new THREE.Vector3(0.93, 0.98, 1.05),
    highlight: new THREE.Vector3(1.02, 1.00, 0.96),
    contrast: 1.065,
    saturation: 1.05,
  },
  SHAFT: {
    shadow: new THREE.Vector3(0.91, 0.97, 1.06),
    highlight: new THREE.Vector3(1.01, 1.00, 0.96),
    contrast: 1.08,
    saturation: 1.05,
  },
  HALL3: {
    shadow: new THREE.Vector3(0.92, 0.98, 1.06),
    highlight: new THREE.Vector3(1.03, 1.00, 0.95),
    contrast: 1.065,
    saturation: 1.06,
  },
  EMERGENCY: {
    shadow: new THREE.Vector3(1.07, 0.91, 0.91),
    highlight: new THREE.Vector3(1.06, 0.94, 0.91),
    contrast: 1.09,
    saturation: 1.08,
  },
};

export class ArtDirectionDirector {
  constructor(settings) {
    this.settings = settings;

    // Smoothed grading state
    this._curShadow = ZONE_PALETTES.MAIN.shadow.clone();
    this._curHighlight = ZONE_PALETTES.MAIN.highlight.clone();
    this._curContrast = ZONE_PALETTES.MAIN.contrast;
    this._curSaturation = ZONE_PALETTES.MAIN.saturation;

    // Subtle camera polish state
    this._time = 0;
    this._strafeRoll = 0;
    this._sprintFov = 0;
    this._landDip = 0;
    this._landDipVel = 0;
    this._landPitch = 0;
    this._prevOnGround = true;
    this._prevVelY = 0;
    this._wasEmergency = false;

    // Reusable output object (0 per-frame allocations)
    this.cameraOffsets = {
      posY: 0,
      pitch: 0,
      roll: 0,
      fovDelta: 0,
    };
  }

  /**
   * Computes smoothly interpolated filmic color-grading values for the active bunker zone
   * and syncs HUD emergency theme state.
   */
  updateArtStyle(dt, { zoneKey = 'MAIN', emergency = false, postFX = null }) {
    const k = 1 - Math.exp(-3.2 * dt);
    const target = emergency
      ? ZONE_PALETTES.EMERGENCY
      : (ZONE_PALETTES[zoneKey] || ZONE_PALETTES.MAIN);

    this._curShadow.lerp(target.shadow, k);
    this._curHighlight.lerp(target.highlight, k);
    this._curContrast = THREE.MathUtils.lerp(this._curContrast, target.contrast, k);
    this._curSaturation = THREE.MathUtils.lerp(this._curSaturation, target.saturation, k);

    if (postFX) {
      postFX.setGradeValues(
        this._curShadow,
        this._curHighlight,
        this._curContrast,
        this._curSaturation
      );
    }

    if (this._wasEmergency !== !!emergency) {
      this._wasEmergency = !!emergency;
      document.body.classList.toggle('emergency-mode', !!emergency);
    }
  }

  /**
   * Computes tasteful, restrained camera micro-dynamics (strafe roll, landing dip,
   * sprint FOV, micro breathing). Completely zeroed when `cameraMotion` is OFF or paused.
   */
  updateCameraPolish(dt, {
    active = false,
    strafeInput = 0, // -1 (left) .. +1 (right)
    isSprinting = false,
    onGround = true,
    velY = 0,
    adsBlend = 0,
    crouching = false,
  }) {
    const enabled = active && !!this.settings.get('cameraMotion');
    const out = this.cameraOffsets;

    if (!enabled) {
      const resetK = 1 - Math.exp(-10.0 * dt);
      this._strafeRoll = THREE.MathUtils.lerp(this._strafeRoll, 0, resetK);
      this._sprintFov = THREE.MathUtils.lerp(this._sprintFov, 0, resetK);
      this._landDip = THREE.MathUtils.lerp(this._landDip, 0, resetK);
      this._landPitch = THREE.MathUtils.lerp(this._landPitch, 0, resetK);
      out.posY = this._landDip;
      out.pitch = this._landPitch;
      out.roll = this._strafeRoll;
      out.fovDelta = this._sprintFov;
      this._prevOnGround = onGround;
      this._prevVelY = velY;
      return out;
    }

    this._time += dt;
    const adsDamp = 1.0 - adsBlend * 0.72;

    // 1. Detect landing impact -> weighted spring-damped crouch-dip + subtle head nod
    if (!this._prevOnGround && onGround && this._prevVelY < -2.2) {
      const impact = THREE.MathUtils.clamp(Math.abs(this._prevVelY) / 7.5, 0.25, 1.0);
      this._landDipVel -= 0.48 * impact;
      this._landPitch -= 0.014 * impact * adsDamp;
    }
    this._prevOnGround = onGround;
    this._prevVelY = velY;

    // Spring-damper for landing dip
    const dipStiff = 110;
    const dipDamp = 16;
    this._landDipVel += (-this._landDip * dipStiff - this._landDipVel * dipDamp) * dt;
    this._landDip = THREE.MathUtils.clamp(this._landDip + this._landDipVel * dt, -0.09, 0.03);
    this._landPitch = THREE.MathUtils.lerp(this._landPitch, 0, 1 - Math.exp(-11.0 * dt));

    // 2. Subtle strafe roll tilt (A/D leans gently by ~0.55° max)
    const targetRoll = -strafeInput * 0.0095 * adsDamp * (crouching ? 0.65 : 1.0);
    this._strafeRoll = THREE.MathUtils.lerp(this._strafeRoll, targetRoll, 1 - Math.exp(-8.5 * dt));

    // 3. Gentle sprint FOV expansion (+3.2° when sprinting, smoothly back to 0)
    const targetSprintFov = (isSprinting && adsBlend < 0.15 && !crouching) ? 3.2 : 0.0;
    this._sprintFov = THREE.MathUtils.lerp(this._sprintFov, targetSprintFov, 1 - Math.exp(-6.5 * dt));

    // 4. Ultra-subtle idle breathing (barely conscious, brings FPS perspective alive)
    const breathY = Math.sin(this._time * 1.65) * 0.0038 * adsDamp;
    const breathPitch = Math.cos(this._time * 1.65 - 0.4) * 0.0011 * adsDamp;

    out.posY = this._landDip + breathY;
    out.pitch = this._landPitch + breathPitch;
    out.roll = this._strafeRoll;
    out.fovDelta = this._sprintFov;
    return out;
  }

  dispose() {
    document.body.classList.remove('emergency-mode');
  }
}
