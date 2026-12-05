import * as THREE from 'three';

/**
 * First-Person Player Controller for BUNKER 09:
 * - WASD movement with smooth concrete footsteps & subtle headbob
 * - Spacebar Jump with gravity & landing impact sound
 * - C / Control Crouch with smooth height transition & crouch sound
 * - Room & furniture collision AABBs so you never walk through walls/desks/bed/vault
 * - Smooth 3D camera glide into & out of the IBTE CRT Computer monitor!
 */
export class PlayerController {
  constructor(camera, audio, ui, containerPhysics = null) {
    this.camera = camera;
    this.audio = audio;
    this.ui = ui;
    this.containerPhysics = containerPhysics;
    this.sector4 = null;
    this.ignoreContainerObj = null; // Currently Grav-Gun-held object (prevents player<->object pushback oscillation!)

    // Position is feet position on floor (Y-up in Three.js!)
    this.pos = new THREE.Vector3(-0.3, 0, 0.4);
    this.vel = new THREE.Vector3();
    this.yaw = 0.18;   // Facing slightly toward Computer & Vault Door on spawn
    this.pitch = -0.05;

    this.standEyeHeight = 1.62;
    this.crouchEyeHeight = 1.02;
    this.eyeHeight = this.standEyeHeight;
    this.radius = 0.34;
    this.mouseSens = 0.0021;

    this.keys = new Set();
    this.crouching = false;
    this.onGround = true;
    this.bobTime = 0;
    this.stepDist = 0;
    this.shakeTimer = 0;
    this.shakeStrength = 0;
    this.baseFov = 68;
    this.adsBlend = 0;
    this.fovPunch = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.recoilRoll = 0;
    this.recoilPitchVel = 0;
    this.recoilYawVel = 0;

    // Computer zoom & Ladder climb state
    this.mode = 'fps'; // 'fps' | 'to_computer' | 'computer' | 'from_computer' | 'climbing_ladder'
    this.lerpT = 0;
    this.savedPos = new THREE.Vector3();
    this.savedQuat = new THREE.Quaternion();
    this.compCamPos = new THREE.Vector3();
    this.compCamQuat = new THREE.Quaternion();
    this.ladderAnim = {
      startPos: new THREE.Vector3(),
      endPos: new THREE.Vector3(),
      t: 0,
      stepAccum: 0,
    };

    // Static AABB colliders in Three.js Y-up coords:
    // Note: Blender (X, Y, Z) -> glTF/Three.js (X, Z, -Y)!
    // So Blender Y=+4.8 (North wall) => Three.js Z=-4.8!
    // Blender Y=-4.8 (South wall) => Three.js Z=+4.8!
    // Blender X=-4..+4 => Three.js X=-4..+4!
    this.roomMin = { x: -3.96, z: -4.76 };
    this.roomMax = { x: 3.96, z: 4.76 };
    this.vaultDoorOpen = false;
    this.vaultDoor2Open = false;
    this.cabinHatchOpen = false;
    this.corridorMaxX = 12.16;
    this.corridorMinZ = -1.82;
    this.corridorMaxZ = 1.32;
    this.hallMaxX = 24.42;
    this.hallMinZ = -2.55;
    this.hallMaxZ = 2.05;
    this.doorMinZ = -1.04;
    this.doorMaxZ = 0.54;
    this.colliders = [
      // West Sofa 1 + Side Table + Sofa 2 (Blender X -3.56..-2.72, Y -3.58..+1.23 -> Three Z -1.23..+3.58)
      { minX: -3.65, maxX: -2.68, minZ: -1.25, maxZ: 3.60 },
      // East Sofa 1 + Side Table (Blender X 2.72..3.56, Y -3.68..-0.98 -> Three Z +0.98..+3.68)
      { minX: 2.68, maxX: 3.65, minZ: 0.98, maxZ: 3.70 },
      // East Sofa 2 (Blender X 2.72..3.56, Y +1.82..+3.88 -> Three Z -3.88..-1.82)
      { minX: 2.68, maxX: 3.65, minZ: -3.90, maxZ: -1.80 },
      // Center Table / Ottoman 1 (Blender X -0.44..+0.44, Y -2.18..-0.92 -> Three Z +0.92..+2.18)
      { minX: -0.46, maxX: 0.46, minZ: 0.90, maxZ: 2.20 },
      // Center Table / Ottoman 2 (Blender X -0.44..+0.44, Y +0.72..+1.98 -> Three Z -1.98..-0.72)
      { minX: -0.46, maxX: 0.46, minZ: -2.00, maxZ: -0.70 },
      // Wall-mounted Computer console (Blender X 1.85..2.65, Y 4.10..4.80 -> Three Z -4.80..-4.10)
      { minX: 1.85, maxX: 2.65, minZ: -4.80, maxZ: -4.10 },
      // Corridor Droid Containment Dock Box under South-wall Energy Battery Pack
      { minX: 7.48, maxX: 8.82, minZ: 0.34, maxZ: 1.42 },
    ];
  }

  onKeyDown(code) {
    this.keys.add(code);
    if (this.mode === 'on_ladder') {
      if (code === 'Space') {
        // Jump / drop off ladder freely
        this.mode = 'fps';
        this.vel.set(0.6, 1.8, 0);
        this.onGround = false;
        this.ui?.showToast('LEITER LOSGELASSEN');
      }
      return;
    }
    if (this.mode !== 'fps') return;

    if (code === 'Space' && this.onGround) {
      this.vel.y = 4.95;
      this.onGround = false;
      this.audio.playJump();
      this.ui.setStance(this.crouching, true);
    }
    if (code === 'KeyC') {
      this.crouching = !this.crouching;
      this.audio.playCrouch(this.crouching);
    } else if ((code === 'ControlLeft' || code === 'ControlRight') && !this.crouching) {
      this.crouching = true;
      this.audio.playCrouch(true);
    }
  }

  onKeyUp(code) {
    this.keys.delete(code);
    if (code === 'ControlLeft' || code === 'ControlRight') {
      if (this.crouching) {
        this.crouching = false;
        this.audio.playCrouch(false);
      }
    }
  }

  onMouseMove(dx, dy) {
    if (this.mode !== 'fps' && this.mode !== 'on_ladder') return;
    const sens = this.mouseSens;
    this.yaw -= dx * sens;
    this.pitch = Math.max(-Math.PI * 0.47, Math.min(Math.PI * 0.47, this.pitch - dy * sens));
  }

  triggerStrainShake(strength = 0.025, duration = 0.25) {
    this.shakeStrength = strength;
    this.shakeTimer = duration;
  }

  triggerGunRecoil(isADS = false) {
    const mult = isADS ? 0.68 : 1.0;
    // Instant forceful upward camera punch + subtle horizontal & roll kick!
    this.recoilPitchVel += (0.72 + Math.random() * 0.18) * mult;
    this.recoilYawVel += ((Math.random() - 0.5) * 0.34) * mult;
    this.recoilRoll += ((Math.random() > 0.5 ? 1 : -1) * 0.022) * mult;
    // Permanent slight muzzle climb (can be compensated smoothly by mouse)
    this.pitch = Math.min(Math.PI * 0.46, this.pitch + 0.016 * mult);
    // Crisp camera shake + FOV punch!
    this.shakeStrength = Math.max(this.shakeStrength, 0.024 * mult);
    this.shakeTimer = Math.max(this.shakeTimer, 0.14);
    this.fovPunch = Math.min(4.0, this.fovPunch + 2.4 * mult);
  }

  enterComputer(screenWorldPos, screenNormal, dist = 0.54) {
    this.savedPos.copy(this.camera.position);
    this.savedQuat.copy(this.camera.quaternion);

    // Position camera cleanly in front of the 3D monitor so the full screen fills ~78% of viewport!
    this.compCamPos.copy(screenWorldPos).addScaledVector(screenNormal, dist);

    // Use Matrix4.lookAt (camera convention: -Z looks at target!)
    const lookMat = new THREE.Matrix4().lookAt(this.compCamPos, screenWorldPos, new THREE.Vector3(0, 1, 0));
    this.compCamQuat.setFromRotationMatrix(lookMat);

    this.mode = 'to_computer';
    this.lerpT = 0;
    this.keys.clear();
  }

  exitComputer() {
    if (this.mode !== 'computer' && this.mode !== 'to_computer') return;
    // Natural "step away from computer" motion: pull smoothly back ~0.48m away from the wall monitor + gentle footstep!
    const backDir = new THREE.Vector3(0, 0, 1).applyQuaternion(this.compCamQuat);
    backDir.y = 0;
    if (backDir.lengthSq() > 0.001) backDir.normalize();
    const stepX = this._resolveAxis(this.savedPos.x + backDir.x * 0.48, this.savedPos.z, 'x');
    const stepZ = this._resolveAxis(stepX, this.savedPos.z + backDir.z * 0.48, 'z');
    this.pos.x = stepX;
    this.pos.z = stepZ;
    this.savedPos.set(stepX, this.pos.y + this.eyeHeight, stepZ);
    this.audio.playFootstep(false);

    this.mode = 'from_computer';
    this.lerpT = 0;
  }

  toggleShaftLadder() {
    if (this.mode === 'on_ladder') {
      this.mode = 'fps';
      this.vel.set(0, 0, 0);
      this.ui?.showToast('LEITER LOSGELASSEN');
      return;
    }
    if (this.mode !== 'fps') return;
    if (this.pos.y < -2.5) return; // #13: ladder not reachable from below
    // Latch cleanly onto the shaft ladder at current vertical height (clamped to shaft ladder span [-5.20, 0.0])
    this.pos.x = 16.92;
    this.pos.z = 3.25;
    this.pos.y = THREE.MathUtils.clamp(this.pos.y, -5.20, -0.05);
    this.vel.set(0, 0, 0);
    this.onGround = false;
    this.crouching = false;
    this.ladderAnim.stepAccum = 0;
    this.mode = 'on_ladder';
    this.audio.playFootstep(false);
    this.ui?.showToast('AN LEITER FESTGEHALTEN — [W/S] KLETTERN · [E / LEERTASTE] LOSLASSEN');
  }

  climbShaftLadder() {
    this.toggleShaftLadder();
  }

  getStrafeInput() {
    const right = (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ? 1 : 0;
    const left = (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ? 1 : 0;
    return right - left;
  }

  isSprinting() {
    if (this.crouching || !this.onGround || !this.keys.has('ShiftLeft')) return false;
    return Math.hypot(this.vel.x, this.vel.z) > 2.8;
  }

  update(dt, paused, cameraOffsets = null) {
    if (this.mode === 'on_ladder') {
      if (paused) return;
      const climbUp = this.keys.has('KeyW') || this.keys.has('ArrowUp');
      const climbDown = this.keys.has('KeyS') || this.keys.has('ArrowDown');
      const climbDir = (climbUp ? 1 : 0) - (climbDown ? 1 : 0);
      if (climbDir !== 0) {
        this.pos.y += climbDir * 2.35 * dt;
        this.ladderAnim.stepAccum += dt;
        if (this.ladderAnim.stepAccum >= 0.32) {
          this.ladderAnim.stepAccum = 0;
          this.audio.playFootstep(false);
        }
        // Step cleanly onto upper ledge when reaching top
        if (this.pos.y >= 0.0 && climbDir > 0) {
          this.pos.set(17.55, 0.0, 2.42);
          this.vel.set(0, 0, 0);
          this.onGround = true;
          this.mode = 'fps';
          return;
        }
        // Step cleanly onto elevator cabin roof when reaching bottom
        if (this.pos.y <= -5.20 && climbDir < 0) {
          this.pos.set(17.55, -5.20, 3.65);
          this.vel.set(0, 0, 0);
          this.onGround = true;
          this.mode = 'fps';
          return;
        }
      }
      this.pos.y = THREE.MathUtils.clamp(this.pos.y, -5.20, 0.0);
      const swayX = climbDir !== 0 ? Math.sin(this.pos.y * 8.0) * 0.025 : 0;
      this.camera.position.set(this.pos.x + swayX, this.pos.y + this.eyeHeight, this.pos.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch;
      this.camera.rotation.z = 0;
      return;
    }
    if (this.mode === 'to_computer') {
      this.lerpT = Math.min(1, this.lerpT + dt * 2.4);
      const ease = 1 - Math.pow(1 - this.lerpT, 3);
      this.camera.position.lerpVectors(this.savedPos, this.compCamPos, ease);
      this.camera.quaternion.slerpQuaternions(this.savedQuat, this.compCamQuat, ease);
      if (this.lerpT >= 1) this.mode = 'computer';
      return;
    }

    if (this.mode === 'computer') {
      this.camera.position.copy(this.compCamPos);
      this.camera.quaternion.copy(this.compCamQuat);
      return;
    }

    if (this.mode === 'from_computer') {
      this.lerpT = Math.min(1, this.lerpT + dt * 1.9);
      const ease = 1 - Math.pow(1 - this.lerpT, 3);
      this.camera.position.lerpVectors(this.compCamPos, this.savedPos, ease);
      // Natural gentle headbob arc while stepping back from the monitor
      this.camera.position.y += Math.sin(this.lerpT * Math.PI) * 0.045;
      this.camera.quaternion.slerpQuaternions(this.compCamQuat, this.savedQuat, ease);
      if (this.lerpT >= 1) this.mode = 'fps';
      return;
    }

    if (paused) return;

    // 1. Horizontal Movement
    const speed = this.crouching ? 1.85 : (this.keys.has('ShiftLeft') ? 4.35 : 3.2);
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const move = new THREE.Vector3();
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) move.add(forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) move.sub(forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) move.add(right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) move.sub(right);

    const isMoving = move.lengthSq() > 0.001;
    if (isMoving) {
      move.normalize().multiplyScalar(speed);
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, move.x, Math.min(1, dt * 14));
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, move.z, Math.min(1, dt * 14));
    } else {
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, 0, Math.min(1, dt * 14));
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, 0, Math.min(1, dt * 14));
    }

    // 2. Gravity & Jump
    const prevVelY = this.vel.y;
    this.vel.y -= 13.8 * dt;

    const nextX = this.pos.x + this.vel.x * dt;
    const nextZ = this.pos.z + this.vel.z * dt;
    this.pos.y += this.vel.y * dt;

    // Ground & Ceiling clamp (supports multi-level Elevator Shaft Stairs & Cabin Roof down to Y = -5.20!)
    const floorY = this._getFloorHeight(this.pos.x, this.pos.z, this.pos.y);
    if (this.pos.y <= floorY) {
      if (!this.onGround && prevVelY < -1.8) {
        this.audio.playLand(Math.abs(prevVelY) / 6.0);
      }
      this.pos.y = floorY;
      this.vel.y = 0;
      this.onGround = true;
    } else if (this.onGround && this.pos.y - floorY <= 0.42 && this.vel.y <= 0) {
      // Smoothly glue to stairs while walking downstairs!
      this.pos.y = floorY;
      this.vel.y = 0;
    }
    const inContainerHall = (this.pos.y <= -6.1 && this.pos.z <= -5.8);
    const inSector4 = (this.pos.x > 26.0 && this.pos.y <= -4.0);
    const maxY = inSector4
      ? (1.15 - this.eyeHeight)
      : (inContainerHall
        ? (7.0 - this.eyeHeight)
        : ((this.pos.z > 2.05 && this.pos.x > 16.0) ? (11.0 - this.eyeHeight) : (3.15 - this.eyeHeight)));
    if (this.pos.y > maxY) {
      this.pos.y = maxY;
      if (this.vel.y > 0) this.vel.y = 0;
    }

    // Resolve X and Z independently for smooth wall/furniture sliding
    this.pos.x = this._resolveAxis(nextX, this.pos.z, 'x');
    this.pos.z = this._resolveAxis(this.pos.x, nextZ, 'z');

    // Dynamic Floor -3 Container Collisions (Open container walls, closed/shoved big containers & Half-Containers!)
    if (this.containerPhysics && (this.pos.y <= -4.2 || this.pos.z <= -5.85) && this.pos.x <= 26.8) {
      const res = this.containerPhysics.resolveHorizontal(
        this.pos.x,
        this.pos.z,
        this.pos.y,
        this.eyeHeight + 0.15,
        this.radius,
        this.ignoreContainerObj
      );
      this.pos.x = res.x;
      this.pos.z = res.z;
    }

    // Sector -4 Walls, Doors & Energy Barrier Collisions
    if (this.sector4 && this.pos.x > 25.5 && this.pos.y <= -4.0) {
      const resS4 = this.sector4.resolveHorizontal(
        this.pos.x,
        this.pos.z,
        this.pos.y,
        this.eyeHeight + 0.15,
        this.radius,
        true
      );
      this.pos.x = resS4.x;
      this.pos.z = resS4.z;
    }

    // 3. Smooth Crouch Height
    const targetEye = this.crouching ? this.crouchEyeHeight : this.standEyeHeight;
    this.eyeHeight = THREE.MathUtils.lerp(this.eyeHeight, targetEye, Math.min(1, dt * 11));
    this.ui.setStance(this.crouching, !this.onGround);

    // 4. Footsteps & subtle headbob
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    let bobOffset = 0;
    if (this.onGround && horizSpeed > 0.35) {
      this.bobTime += dt * (this.crouching ? 6.5 : 9.6);
      bobOffset = Math.sin(this.bobTime) * (this.crouching ? 0.018 : 0.032);
      this.stepDist += horizSpeed * dt;
      const stepStride = this.crouching ? 1.15 : 1.52;
      if (this.stepDist >= stepStride) {
        this.stepDist = 0;
        this.audio.playFootstep(this.crouching);
      }
    } else {
      this.stepDist = 0.8;
    }

    // 5. Heavy Lift Strain & Gun Recoil Camera Shake + Spring Recoil + ADS/Punch FOV!
    let sx = 0, sy = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
      const k = Math.max(0, this.shakeTimer / 0.25) * this.shakeStrength;
      sx = (Math.random() - 0.5) * k;
      sy = (Math.random() - 0.5) * k;
    }

    // Spring-damper gun recoil recovery
    const stiffness = 135;
    const damping = 18;
    this.recoilPitchVel += (-this.recoilPitch * stiffness - this.recoilPitchVel * damping) * dt;
    this.recoilPitch += this.recoilPitchVel * dt;
    this.recoilYawVel += (-this.recoilYaw * stiffness - this.recoilYawVel * damping) * dt;
    this.recoilYaw += this.recoilYawVel * dt;
    this.recoilRoll = THREE.MathUtils.lerp(this.recoilRoll, 0, Math.min(1, dt * 16));
    this.fovPunch = THREE.MathUtils.lerp(this.fovPunch, 0, Math.min(1, dt * 18));

    const polishY = cameraOffsets ? cameraOffsets.posY : 0;
    const polishPitch = cameraOffsets ? cameraOffsets.pitch : 0;
    const polishRoll = cameraOffsets ? cameraOffsets.roll : 0;
    const polishFov = cameraOffsets ? cameraOffsets.fovDelta : 0;

    const targetFov = this.baseFov - this.adsBlend * 11.0 + this.fovPunch + polishFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 16));
      this.camera.updateProjectionMatrix();
    }

    // 6. Apply to Camera
    this.camera.position.set(
      this.pos.x + sx,
      this.pos.y + this.eyeHeight + bobOffset + sy + polishY,
      this.pos.z
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw + this.recoilYaw;
    this.camera.rotation.x = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, this.pitch + this.recoilPitch + polishPitch));
    this.camera.rotation.z = this.recoilRoll + polishRoll;
  }

  setVaultDoorOpen(isOpen) {
    this.vaultDoorOpen = !!isOpen;
  }

  setVaultDoor2Open(isOpen) {
    this.vaultDoor2Open = !!isOpen;
  }

  setCabinHatchOpen(isOpen) {
    this.cabinHatchOpen = !!isOpen;
  }

  _getFloorHeight(x, z, curY) {
    // Sector -4 Floor & Extendable Stairs / Balcony
    if (this.sector4 && x > 26.0 && curY <= -3.0) {
      return this.sector4.getFloorHeight(x, z, curY);
    }
    // Lower Level (Elevator Cabin Interior, Entry Tunnel & Brutalist Container Hall): Y <= -4.4 when inside Hall!
    if (curY <= -6.1 || (z <= -5.85 && curY <= -3.5)) {
      if (this.containerPhysics && z <= -5.85) {
        return this.containerPhysics.getSupportHeight(x, z, curY, this.radius, this.ignoreContainerObj);
      }
      return -7.68;
    }
    // Elevator Shaft (Upper Entry Ledge z<=2.75, free drop onto Cabin Roof at y=-5.20, or through open Hatch to -7.68!):
    if (z > 2.15 && x >= 16.3 && x <= 20.5) {
      if (this.cabinHatchOpen && x >= 17.66 && x <= 18.44 && z >= 3.40 && z <= 4.04 && curY <= -4.5) {
        return -7.68; // Drop cleanly through the open cut roof hatch into the elevator cabin!
      }
      if (z <= 2.78 && curY >= -0.35) return 0.0; // Upper shaft entry ledge
      return -5.20; // Free jump down onto Elevator Cabin Roof!
    }
    return 0.0;
  }

  _isWalkableInLowerLevel(x, z) {
    // 0. Sector -4 Maintenance Tunnel & Main Research Complex!
    if (this.sector4 && this.sector4.isInSector4Bounds(x, z)) return true;
    // 1. Inside Elevator Cabin (X=17.52..19.28, Z=3.45..4.96)
    if (x >= 17.52 && x <= 19.28 && z >= 3.45 && z <= 4.96) return true;
    // 2. Open Elevator Doorway & Steel Threshold Bridge (X=17.78..19.02, Z=2.05..3.52)
    if (x >= 17.78 && x <= 19.02 && z >= 2.05 && z <= 3.52) return true;
    // 3. Brutalist Entry Portal Tunnel (X=16.52..20.28, Z=-6.15..2.15)
    if (x >= 16.52 && x <= 20.28 && z >= -6.15 && z <= 2.15) return true;
    // 4. Monumental Brutalist Container Hall Floor (X=10.65..26.15, Z=-63.20..-5.85)
    if (x >= 10.65 && x <= 26.15 && z >= -63.20 && z <= -5.85) {
      return true;
    }
    return false;
  }

  _isWalkableInShaft(x, z, y) {
    // Lower level: Elevator Cabin Interior -> Open Doors -> Entry Tunnel -> Massive Container Hall!
    if (y <= -6.1) {
      return this._isWalkableInLowerLevel(x, z);
    }
    // Full shaft interior is open so player can freely jump down from upper ledge onto cabin roof!
    if (z >= 2.05 && z <= 5.20 && x >= 16.55 && x <= 19.55) return true;
    return false;
  }

  _resolveAxis(x, z, axis) {
    const r = this.radius;
    // Allow walking smoothly through Door 1 (X=4.0) -> Corridor -> Door 2 (X=12.2) -> FLOOR -2 Hall -> Middle Elevator Shaft (X=17.6..19.2, Z>2.05)!
    const inDoorBandZ = (z - r >= this.doorMinZ) && (z + r <= this.doorMaxZ);
    const inElevDoorX = (x >= 17.78 && x <= 19.02);

    // Zone 6: SECTOR -4 (checked FIRST so climbing stairs/balconies up to Y=-4.5 NEVER teleports to upstairs Floor -2!)
    if (this.sector4 && this.pos.x > 26.0 && this.pos.y <= -0.8) {
      const tryX = axis === 'x' ? x : this.pos.x;
      const tryZ = axis === 'z' ? z : this.pos.z;
      if (this._isWalkableInLowerLevel(tryX, tryZ)) {
        return axis === 'x' ? tryX : tryZ;
      }
      return axis === 'x' ? this.pos.x : this.pos.z;
    }

    // Zone 5: Lower Subterranean Level (Elevator Cabin Interior, Entry Tunnel & Massive Container Hall at Y <= -6.1!)
    if (this.pos.y <= -6.1) {
      const tryX = axis === 'x' ? x : this.pos.x;
      const tryZ = axis === 'z' ? z : this.pos.z;
      if (this._isWalkableInLowerLevel(tryX, tryZ)) {
        return axis === 'x' ? tryX : tryZ;
      }
      return axis === 'x' ? this.pos.x : this.pos.z;
    }

    // Zone 4: Inside Elevator Shaft (Three.js Z > 2.05, X in [16.3..20.5])
    if (this.pos.z > 2.08 && this.pos.x > 16.2) {
      // Allow walking back out into FLOOR -2 Hallway through the elevator doorway when on upper landing
      if (z <= 2.08 && this.pos.y > -0.5 && inElevDoorX) {
        return axis === 'x' ? x : z;
      }
      const tryX = axis === 'x' ? x : this.pos.x;
      const tryZ = axis === 'z' ? z : this.pos.z;
      if (this._isWalkableInShaft(tryX, tryZ, this.pos.y)) {
        return axis === 'x' ? tryX : tryZ;
      }
      return axis === 'x' ? this.pos.x : this.pos.z;
    }

    let minX = this.roomMin.x + r;
    let maxX = this.roomMax.x - r;
    let minZ = this.roomMin.z + r;
    let maxZ = this.roomMax.z - r;

    if (this.pos.x > this.corridorMaxX + 0.15) {
      // Zone 3: Inside Elevator Hallway (FLOOR -2)
      minX = (this.vaultDoor2Open && inDoorBandZ) ? (this.roomMin.x + r) : (this.corridorMaxX + 0.16 + r);
      maxX = this.hallMaxX - r;
      minZ = this.hallMinZ + r;
      maxZ = inElevDoorX ? 2.75 : (this.hallMaxZ - r);
    } else if (this.pos.x > this.roomMax.x + 0.15) {
      // Zone 2: Inside Corridor (between Door 1 & Door 2)
      minX = (this.vaultDoorOpen && inDoorBandZ) ? (this.roomMin.x + r) : (this.roomMax.x + 0.18 + r);
      maxX = (this.vaultDoor2Open && inDoorBandZ) ? (this.hallMaxX - r) : (this.corridorMaxX - 0.18 - r);
      minZ = this.corridorMinZ + r;
      maxZ = this.corridorMaxZ - r;
      if (x > this.corridorMaxX - r && this.vaultDoor2Open) {
        minZ = this.doorMinZ + r;
        maxZ = this.doorMaxZ - r;
      }
    } else {
      // Zone 1: Main Room
      if (this.vaultDoorOpen && inDoorBandZ) {
        maxX = this.corridorMaxX - r;
      }
      if (x > this.roomMax.x - r && this.vaultDoorOpen) {
        minZ = this.doorMinZ + r;
        maxZ = this.doorMaxZ - r;
      }
    }

    let cx = Math.max(minX, Math.min(maxX, x));
    let cz = Math.max(minZ, Math.min(maxZ, z));

    for (const box of this.colliders) {
      if (cx + r > box.minX && cx - r < box.maxX && cz + r > box.minZ && cz - r < box.maxZ) {
        if (axis === 'x') {
          if (this.pos.x <= box.minX) cx = box.minX - r;
          else if (this.pos.x >= box.maxX) cx = box.maxX + r;
          else cx = this.pos.x;
        } else {
          if (this.pos.z <= box.minZ) cz = box.minZ - r;
          else if (this.pos.z >= box.maxZ) cz = box.maxZ + r;
          else cz = this.pos.z;
        }
      }
    }
    return axis === 'x' ? cx : cz;
  }
}
