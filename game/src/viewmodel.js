import * as THREE from 'three';
import { enforceTextureColorSpaces } from './graphics/rendererSetup.js';
import { createOptimizedGLTFLoader } from './graphics/assetLoader.js';
import { disposeObject3D } from './graphics/sceneOptimizer.js';

/**
 * First-Person Viewmodel, Rigged Hands & Punchy Sci-Fi Pistol Ballistics System
 * - Renders photorealistic rigged Left & Right hands (RiggedHand) + fused Sci-Fi Pistol (PX-91)
 *   in a dedicated depth-cleared overlay scene so hands & weapon NEVER clip through walls/switches.
 * - Full real-time procedural skeletal finger posing:
 *   * Relaxed Idle / Breathing / Walk Bob / Mouse Inertia Sway
 *   * Index-Finger Extended POKE animation for switches, buttons, computer, notes
 *   * Wrist-Twist GRASP animation for vault wheels & pipe valves
 *   * Dynamic Object-Touch / Two-Handed Carry tracking when holding bunker props
 *   * Heavy-Strain Two-Handed Shudder when attempting to lift heavy furniture/containers
 *   * Two-Handed Tactical Pistol Grip + Smooth Aim-Down-Sights (ADS) + Violent Recoil & Slide Blowback
 *   * Animated Magazine Drop + Fresh Mag Insert + Slide Rack Reload
 * - World-Space Combat FX (in main scene):
 *   * Multi-layered Sparks + Concrete Dust/Smoke Puffs + Glowing Impact Ember Flash
 *   * Persistent Bullet Hole / Charred Scorch Decals (48-slot ring buffer)
 *   * High-velocity Cyan-Amber Ballistic Tracer Beams
 *   * Spinning 3D Ejected Shell Casings with gravity & bounce
 *   * Real Physics Knockback Impulse when shooting liftable bunker props!
 */
export class FirstPersonRig {
  constructor(mainScene, mainCamera, renderer, audio, ui, player, materialUpgrader = null) {
    this.mainScene = mainScene;
    this.mainCamera = mainCamera;
    this.renderer = renderer;
    this.audio = audio;
    this.ui = ui;
    this.player = player;
    this.materialUpgrader = materialUpgrader;

    // Dedicated Viewmodel Scene & Camera (rendered after main scene with clearDepth -> zero wall clipping!)
    this.vmScene = new THREE.Scene();
    this.vmCamera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.01, 5.0);
    this.vmScene.add(this.vmCamera);

    // Soft, realistic matte-friendly lighting inside the viewmodel scene (zero harsh oily highlights!)
    this.vmAmbient = new THREE.AmbientLight(0xdce6e4, 0.48);
    this.vmScene.add(this.vmAmbient);
    this.vmHemi = new THREE.HemisphereLight(0xdff2ff, 0x262c32, 0.52);
    this.vmScene.add(this.vmHemi);
    this.vmKeyLight = new THREE.DirectionalLight(0xfff5ec, 0.62);
    this.vmKeyLight.position.set(0.85, 1.0, 0.9);
    this.vmScene.add(this.vmKeyLight);
    this.vmRimLight = new THREE.DirectionalLight(0xc2dcf2, 0.42);
    this.vmRimLight.position.set(-0.9, 0.65, 0.7);
    this.vmScene.add(this.vmRimLight);

    // Dedicated Muzzle Flash Light (illuminates both hands & pistol brightly on every shot!)
    this.vmMuzzleLight = new THREE.PointLight(0xffb85c, 0.0, 2.2, 2.0);
    this.vmMuzzleLight.position.set(0.12, -0.08, -0.55);
    this.vmScene.add(this.vmMuzzleLight);

    // Virtual world-space Muzzle Flash Light (routed through main.js lightPool -> zero extra PointLight shader slots!)
    this.worldMuzzleLight = {
      position: new THREE.Vector3(0, -99, 0),
      color: new THREE.Color(0xffae4a),
      intensity: 0.0,
      distance: 10.0,
      decay: 1.8,
    };

    // Camera-attached root pivots
    this.rigRoot = new THREE.Group();
    this.vmCamera.add(this.rigRoot);

    this.rightArmPivot = new THREE.Group();
    this.leftArmPivot = new THREE.Group();
    this.weaponPivot = new THREE.Group();
    this.rigRoot.add(this.rightArmPivot);
    this.rigRoot.add(this.leftArmPivot);
    this.rigRoot.add(this.weaponPivot);

    // Loaded models & bone maps
    this.rightHand = null; // { root, bones: Map<name, { bone, restQuat }> }
    this.leftHand = null;
    this.pistol = null;    // { root, slide, mag, trigger, muzzle, eject, slideBaseZ, magBaseY, magBaseZ, trigBaseZ }
    this.muzzleFlashGroup = null;
    this.muzzleFlashTimer = 0;

    // Weapon & Ammo State
    this.hasPistol = false;
    this.pistolEquipped = false;
    this.magSize = 12;
    this.ammoInMag = 12;
    this.reserveAmmo = 12;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.reloadDuration = 2.45; // Synced cleanly to RELOAD_PISTOLE_1.ogg (2.38s)
    this.reloadWasEmpty = false;
    this.fireCooldown = 0;
    this.equipBlend = 0; // 0 = hands, 1 = pistol raised
    this.adsHeld = false;
    this.adsBlend = 0;

    // Tactile Recoil Spring State (Viewmodel)
    this.recoilZ = 0;
    this.recoilPitch = 0;
    this.recoilRoll = 0;
    this.recoilVelZ = 0;
    this.recoilVelPitch = 0;
    this.slideBlowback = 0;
    this.triggerPull = 0;

    // Mouse-look & Movement Inertia Sway
    this.swayX = 0;
    this.swayY = 0;
    this.bobPhase = 0;
    this.idleTime = 0;

    // One-shot Hand Interaction Animations ('none' | 'poke' | 'turn' | 'grab' | 'strain' | 'pickup')
    this.actionAnim = {
      type: 'none',
      t: 0,
      dur: 0.42,
    };

    // Dynamic World FX (Impact Sparks, Dust Clouds, Tracers, Bullet Holes, Shell Casings)
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 95.0;
    this._initCombatFX();
    this._loadAssets();
  }

  setEnvironment(envTex) {
    if (envTex) {
      this.vmScene.environment = envTex;
      // Keep low so skin stays naturally dry & matte while gunmetal retains crisp sheen!
      this.vmScene.environmentIntensity = 0.10;
    }
  }

  onResize() {
    this.vmCamera.aspect = window.innerWidth / window.innerHeight;
    this.vmCamera.updateProjectionMatrix();
  }

  onMouseDelta(dx, dy) {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00018, -0.032, 0.032);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00018, -0.026, 0.026);
  }

  _loadAssets() {
    const loader = createOptimizedGLTFLoader(this.renderer);

    const setupHand = (gltf, side) => {
      const root = gltf.scene;
      enforceTextureColorSpaces(root, `hand_${side}`);
      root.traverse((obj) => {
        if (obj.isMesh) {
          obj.frustumCulled = false;
          obj.castShadow = false;
          obj.receiveShadow = false;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m?.map) m.map.anisotropy = 8;
            // Enforce natural dry matte skin (zero oily/plastic sheen!)
            if (m && (m.name?.includes('HandSkin') || obj.name?.includes('HandMesh') || obj.name?.includes('Cube'))) {
              m.roughness = 0.88;
              m.metalness = 0.0;
              m.roughnessMap = null;
              m.envMapIntensity = 0.06;
              if (m.normalScale) m.normalScale.set(0.32, 0.32);
              m.needsUpdate = true;
            }
          }
        }
      });

      // Bind the 6 Blender-baked glTF AnimationClips via Three.js AnimationMixer (1:1 exact match to Blender renders!)
      const mixer = new THREE.AnimationMixer(root);
      const actions = new Map();
      for (const clip of (gltf.animations || [])) {
        const act = mixer.clipAction(clip);
        act.setLoop(THREE.LoopRepeat, Infinity);
        act.enabled = true;
        actions.set(clip.name, act);
      }
      const startAct = actions.get('Pose_Idle') || actions.values().next().value;
      if (startAct) {
        startAct.play();
        mixer.update(0.016);
      }

      // Match verify_hipfire.png / verify_ads.png scale (0.8710 * 1.24 pistol scale = 1.08)
      root.scale.setScalar(1.08);
      // Phase 2: Full-map Anisotropy on hand textures (keep matte skin material untouched!)
      this.materialUpgrader?.registerRoot(root, { allowPhysical: false });
      return { root, mixer, actions, activePose: startAct ? startAct.getClip().name : '', side };
    };

    loader.load('./models/fps_hand_right.glb?v=7', (gltf) => {
      this.rightHand = setupHand(gltf, 'R');
      this.rightArmPivot.add(this.rightHand.root);
    });

    loader.load('./models/fps_hand_left.glb?v=7', (gltf) => {
      this.leftHand = setupHand(gltf, 'L');
      this.leftArmPivot.add(this.leftHand.root);
    });

    loader.load('./models/scifi_pistol.glb?v=8', (gltf) => {
      const root = gltf.scene;
      enforceTextureColorSpaces(root, 'scifi_pistol');
      root.traverse((obj) => {
        if (obj.isMesh) {
          obj.frustumCulled = false;
          obj.castShadow = false;
          obj.receiveShadow = false;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m?.map) m.map.anisotropy = 8;
          }
        }
      });

      const slide = root.getObjectByName('PISTOL_Slide');
      const barrel = root.getObjectByName('PISTOL_Barrel');
      const mag = root.getObjectByName('PISTOL_Magazine');
      const trigger = root.getObjectByName('PISTOL_Trigger');
      const muzzle = root.getObjectByName('PISTOL_Muzzle');
      const eject = root.getObjectByName('PISTOL_Eject');
      const chamberRound = root.getObjectByName('PISTOL_ChamberRound');
      const magRound = root.getObjectByName('PISTOL_MagRound');
      if (chamberRound) chamberRound.visible = false;

      // Attach crisp 3D Sci-Fi Muzzle Flash star right at PISTOL_Muzzle!
      this.muzzleFlashGroup = this._createMuzzleFlashMesh();
      if (muzzle) {
        muzzle.add(this.muzzleFlashGroup);
      } else {
        this.muzzleFlashGroup.position.set(0, 0.06, -0.20);
        root.add(this.muzzleFlashGroup);
      }
      this.muzzleFlashGroup.visible = false;

      root.scale.setScalar(1.24);
      root.visible = false;
      this.weaponPivot.add(root);
      // Phase 2 + High-FPS Polish: Physical clearcoat gunmetal & crisp 16x Anisotropy on PX-91 Pistol!
      // Skip world-space bunker dust roughness on the viewmodel pistol so its bespoke gunmetal maps stay pristine!
      this.materialUpgrader?.registerRoot(root, { allowPhysical: true, allowRoughnessVariation: false });
      const maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
      root.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
            if (m?.[slot]) {
              m[slot].anisotropy = maxAniso;
              m[slot].needsUpdate = true;
            }
          }
        }
      });

      this.pistol = {
        root,
        slide,
        barrel,
        mag,
        trigger,
        muzzle,
        eject,
        chamberRound,
        magRound,
        slideBaseZ: slide ? slide.position.z : 0,
        barrelBaseRotX: barrel ? barrel.rotation.x : 0,
        magBaseY: mag ? mag.position.y : 0,
        magBaseZ: mag ? mag.position.z : 0,
        trigBaseZ: trigger ? trigger.position.z : 0,
        chamberRoundBasePos: chamberRound ? chamberRound.position.clone() : new THREE.Vector3(),
        chamberRoundBaseRotX: chamberRound ? chamberRound.rotation.x : 0,
      };
    });
  }

  _createMuzzleFlashMesh() {
    const grp = new THREE.Group();
    // Bright incandescent hot core + electric cyan sci-fi shockwave halo!
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff2c2,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff8c2b,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const cyanMat = new THREE.MeshBasicMaterial({
      color: 0x1ee6ff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Forward flame cone
    const coneGeo = new THREE.ConeGeometry(0.036, 0.16, 6);
    coneGeo.rotateX(-Math.PI * 0.5);
    coneGeo.translate(0, 0, -0.08);
    grp.add(new THREE.Mesh(coneGeo, outerMat));

    const coreGeo = new THREE.ConeGeometry(0.018, 0.09, 6);
    coreGeo.rotateX(-Math.PI * 0.5);
    coreGeo.translate(0, 0, -0.045);
    grp.add(new THREE.Mesh(coreGeo, coreMat));

    // Crossed compensator side-blast star blades (matches hexagonal muzzle vents!)
    const bladeGeo = new THREE.PlaneGeometry(0.15, 0.028);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(bladeGeo, i === 2 ? cyanMat : outerMat);
      m.position.z = -0.025;
      m.rotation.z = (i * Math.PI) / 3;
      grp.add(m);
    }

    // Subtle cyan shockwave ring
    const ringGeo = new THREE.RingGeometry(0.022, 0.052, 12);
    const ring = new THREE.Mesh(ringGeo, cyanMat);
    ring.position.z = -0.015;
    grp.add(ring);

    return grp;
  }

  // === WEAPON INVENTORY & EQUIP API ===
  givePistol(autoEquip = true, silentEquip = false) {
    const firstTime = !this.hasPistol;
    this.hasPistol = true;
    if (firstTime) {
      this.ammoInMag = this.magSize;
      this.reserveAmmo = Math.max(this.reserveAmmo, 12);
    }
    if (autoEquip) {
      this.equipPistol(true, silentEquip);
    }
    this._syncAmmoUI();
  }

  addAmmo(amount = 12) {
    this.reserveAmmo += amount;
    this.audio.playAmmoPickup();
    this.triggerAction('grab');
    this._syncAmmoUI();
    this.ui.showToast(`+${amount} SCHUSS 10MM KINETIC MUNITION (RESERVE: ${this.reserveAmmo})`);
  }

  equipPistol(equip, silent = false) {
    if (!this.hasPistol) {
      this.pistolEquipped = false;
      this._syncAmmoUI();
      return false;
    }
    const next = equip !== undefined ? !!equip : !this.pistolEquipped;
    if (next === this.pistolEquipped) return next;
    this.pistolEquipped = next;
    this.isReloading = false;
    this.adsHeld = false;
    if (!silent) this.audio.playGunEquip();
    this._syncAmmoUI();
    return next;
  }

  triggerAction(type) {
    // Only play hand gesture when not aiming/reloading pistol (or briefly lower pistol if poking a switch!)
    this.actionAnim.type = type;
    this.actionAnim.t = 0;
    this.actionAnim.dur = type === 'turn' ? 0.52 : (type === 'strain' ? 0.34 : 0.38);
  }

  startReload() {
    if (!this.pistolEquipped || this.isReloading) return;
    if (this.ammoInMag >= this.magSize) return;
    if (this.reserveAmmo <= 0) {
      this.audio.playGunDryFire();
      this.ui.showToast('KEINE RESERVE-MUNITION! (Finde Munitionskisten im Bunker)', true);
      return;
    }
    this.isReloading = true;
    this.reloadTimer = 0;
    this.reloadWasEmpty = (this.ammoInMag <= 0);
    this.adsHeld = false;
    this.audio.playGunReload();
    this._syncAmmoUI();
  }

  getSaveData() {
    return {
      hasPistol: this.hasPistol,
      pistolEquipped: this.pistolEquipped,
      ammoInMag: this.ammoInMag,
      reserveAmmo: this.reserveAmmo,
    };
  }

  applySaveData(d) {
    this.hasPistol = !!d?.hasPistol;
    this.pistolEquipped = !!d?.pistolEquipped && this.hasPistol;
    this.ammoInMag = typeof d?.ammoInMag === 'number' ? d.ammoInMag : this.magSize;
    this.reserveAmmo = typeof d?.reserveAmmo === 'number' ? d.reserveAmmo : 12;
    this.isReloading = false;
    this.adsHeld = false;
    this.equipBlend = this.pistolEquipped ? 1 : 0;
    this._syncAmmoUI();
  }

  reset() {
    this.hasPistol = false;
    this.pistolEquipped = false;
    this.ammoInMag = this.magSize;
    this.reserveAmmo = 12;
    this.isReloading = false;
    this.adsHeld = false;
    this.equipBlend = 0;
    this._syncAmmoUI();
  }

  _syncAmmoUI() {
    this.ui.setWeaponHUD?.({
      visible: this.hasPistol,
      equipped: this.pistolEquipped,
      inMag: this.ammoInMag,
      magSize: this.magSize,
      reserve: this.reserveAmmo,
      reloading: this.isReloading,
    });
  }

  // === FIRE SCI-FI PISTOL WITH FULL PUNCH, PARTICLES, DECALS & KNOCKBACK ===
  fire(bunkerRoot, interactionManager, workerRobot = null, gravGun = null, attackDrone = null, sector4Root = null) {
    if (!this.pistolEquipped || this.isReloading || this.fireCooldown > 0) return false;
    if (this.ammoInMag <= 0) {
      this.fireCooldown = 0.24;
      this.audio.playGunDryFire();
      if (this.reserveAmmo > 0) {
        this.startReload();
      } else {
        this.ui.showToast('MAGAZIN LEER — KEINE MUNITION!', true);
      }
      return false;
    }

    this.ammoInMag--;
    this.fireCooldown = 0.21; // Heavy punchy semi-auto cadence
    this._syncAmmoUI();

    const inBigHall = (this.player.pos.y <= -6.1 && this.player.pos.z <= -3.0);
    this.audio.playGunshot(inBigHall);

    // 1. Explosive Viewmodel + Camera Recoil ("die ganze Wucht spüren"!)
    const adsMult = this.adsBlend > 0.5 ? 0.72 : 1.0;
    this.recoilVelZ += 2.65 * adsMult;
    this.recoilVelPitch += 9.8 * adsMult;
    this.recoilRoll += ((Math.random() > 0.5 ? 1 : -1) * 0.14) * adsMult;
    this.slideBlowback = 1.0;
    this.triggerPull = 1.0;
    this.player.triggerGunRecoil(this.adsBlend > 0.5);
    this.ui.pulseCrosshairShot?.();

    // 2. 3D Muzzle Flash + Dual Dynamic Flash Lights (Hands + Bunker World!)
    this.muzzleFlashTimer = 0.055;
    if (this.muzzleFlashGroup) {
      this.muzzleFlashGroup.visible = true;
      this.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
      const sc = 0.88 + Math.random() * 0.36;
      this.muzzleFlashGroup.scale.set(sc, sc, sc);
    }
    this.vmMuzzleLight.intensity = 14.0;
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.mainCamera.quaternion);
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.mainCamera.quaternion);
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.mainCamera.quaternion);
    this.worldMuzzleLight.position.copy(this.mainCamera.position).addScaledVector(camFwd, 0.55);
    this.worldMuzzleLight.intensity = 24.0;

    // 3. Eject Spinning Metallic Shell Casing from right ejection port!
    const ejectWorld = this.mainCamera.position.clone()
      .addScaledVector(camFwd, 0.36)
      .addScaledVector(camRight, this.adsBlend > 0.5 ? 0.04 : 0.17)
      .addScaledVector(camUp, this.adsBlend > 0.5 ? -0.05 : -0.10);
    this._spawnShellCasing(ejectWorld, camRight, camUp, camFwd);

    // 4. World Hitscan Raycast -> Sparks + Concrete Dust + Bullet Hole Decal + Tracer + Prop Impulse!
    const spread = (1.0 - this.adsBlend * 0.85) * 0.006;
    const ndc = new THREE.Vector2(
      (Math.random() - 0.5) * spread,
      (Math.random() - 0.5) * spread
    );
    this.raycaster.setFromCamera(ndc, this.mainCamera);

    const muzzleStartWorld = this.mainCamera.position.clone()
      .addScaledVector(camFwd, 0.45)
      .addScaledVector(camRight, this.adsBlend > 0.5 ? 0.0 : 0.14)
      .addScaledVector(camUp, this.adsBlend > 0.5 ? -0.04 : -0.09);

    let hitPoint = muzzleStartWorld.clone().addScaledVector(camFwd, 45.0);
    const robotHit = workerRobot ? workerRobot.checkBulletHit(this.raycaster) : null;
    const droneHit = attackDrone ? attackDrone.checkBulletHit(this.raycaster, 65) : null;
    const bunkerHits = bunkerRoot ? this.raycaster.intersectObject(bunkerRoot, true) : [];
    const s4Hits = sector4Root ? this.raycaster.intersectObject(sector4Root, true) : [];
    const allWorldHits = [...bunkerHits, ...s4Hits].sort((a, b) => a.distance - b.distance);
    const bunkerValid = allWorldHits.find((h) => h.object.isMesh && h.object.visible && h.distance > 0.12) || null;

    if (droneHit && (!bunkerValid || droneHit.distance <= bunkerValid.distance)) {
      hitPoint.copy(droneHit.point);
      const normal = droneHit.face
        ? droneHit.face.normal.clone().transformDirection(droneHit.object.matrixWorld).normalize()
        : camFwd.clone().negate();
      this._spawnImpactSparks(hitPoint, normal, 42, true);
      this.audio.playBulletImpact(true, droneHit.distance);
    } else if (robotHit && (!bunkerValid || robotHit.distance <= bunkerValid.distance)) {
      hitPoint.copy(robotHit.point);
      const normal = robotHit.face
        ? robotHit.face.normal.clone().transformDirection(robotHit.object.matrixWorld).normalize()
        : camFwd.clone().negate();
      this._spawnImpactSparks(hitPoint, normal, 38, true);
      this.audio.playBulletImpact(true, robotHit.distance);
      workerRobot.takeDamage(35, hitPoint, normal, gravGun);
    } else if (bunkerValid) {
      const valid = bunkerValid;
      hitPoint.copy(valid.point);
      const normal = valid.face
        ? valid.face.normal.clone().transformDirection(valid.object.matrixWorld).normalize()
        : camFwd.clone().negate();

      // Determine surface material (metal vs concrete)
      const objName = (valid.object.name || '') + ' ' + (valid.object.parent?.name || '');
      const isMetal = /Cont_|VAULT|SHAFT_Elev|DOOR|ITEM_|FURN_Military|FURN_Computer|FURN_Workbench|Radiator|Pipe|HVAC|Ladder|HALL_Ind|CHALL_Ind/i.test(objName);

      // Impact Particles (Hot Sparks + Dust Cloud + Scorch Decal + Impact Sound!)
      this._spawnImpactSparks(hitPoint, normal, isMetal ? 34 : 20, isMetal);
      this._spawnImpactDust(hitPoint, normal, isMetal ? 5 : 10);
      this._spawnBulletDecal(hitPoint, normal, isMetal);
      this.audio.playBulletImpact(isMetal, valid.distance);

      // Physics Knockback Impulse if player shoots a movable bunker prop!
      if (interactionManager) {
        const entry = interactionManager.byMesh.get(valid.object);
        if (entry && !entry.inInventory) {
          if (entry.meta.liftable) {
            const force = Math.max(1.8, 7.2 / Math.sqrt(Math.max(0.35, entry.meta.weight)));
            entry.vel.copy(camFwd).multiplyScalar(force);
            entry.vel.y += 1.4 + Math.random() * 0.9;
            entry.falling = true;
            this.audio.playDrop(entry.meta.material, entry.meta.weight);
          } else {
            // Heavy object visibly shudders when struck by high-caliber round!
            entry.budgeOrigin.copy(entry.obj.position);
            entry.budgeTimer = 0.16;
          }
        }
      }
    }

    // 5. High-velocity Sci-Fi Kinetic Tracer Streak
    this._spawnTracer(muzzleStartWorld, hitPoint);
    return true;
  }

  // === WORLD-SPACE COMBAT PARTICLE & DECAL SYSTEMS ===
  _initCombatFX() {
    // A. Hot Ballistic Impact Sparks (Additive Points Pool — 220 sparks!)
    const sCount = 220;
    const sPos = new Float32Array(sCount * 3);
    const sCol = new Float32Array(sCount * 3);
    const sVel = [];
    const sLife = new Float32Array(sCount);
    for (let i = 0; i < sCount; i++) {
      sPos[i * 3 + 1] = -999;
      sVel.push(new THREE.Vector3());
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
    const sMat = new THREE.PointsMaterial({
      size: 0.052,
      vertexColors: true,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sPoints = new THREE.Points(sGeo, sMat);
    sPoints.frustumCulled = false;
    this.mainScene.add(sPoints);
    this.impactSparks = { geo: sGeo, pos: sPos, col: sCol, vel: sVel, life: sLife, count: sCount };

    // B. Impact Concrete Dust / Smoke Puffs (Instanced/Pooled soft sprites — 42 puffs!)
    const dustCanvas = document.createElement('canvas');
    dustCanvas.width = 64;
    dustCanvas.height = 64;
    const dctx = dustCanvas.getContext('2d');
    const grad = dctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(215, 220, 226, 0.72)');
    grad.addColorStop(0.45, 'rgba(145, 152, 160, 0.34)');
    grad.addColorStop(1, 'rgba(90, 96, 102, 0.0)');
    dctx.fillStyle = grad;
    dctx.fillRect(0, 0, 64, 64);
    const dustTex = new THREE.CanvasTexture(dustCanvas);
    dustTex.colorSpace = THREE.SRGBColorSpace;

    this.dustPuffs = [];
    for (let i = 0; i < 42; i++) {
      const mat = new THREE.SpriteMaterial({
        map: dustTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      this.mainScene.add(sp);
      this.dustPuffs.push({ sprite: sp, vel: new THREE.Vector3(), life: 0, maxLife: 0.65, baseScale: 0.14 });
    }

    // C. Bullet Hole / Glowing Scorch Crater Decals (48-slot Ring Buffer!)
    const holeCanvas = document.createElement('canvas');
    holeCanvas.width = 128;
    holeCanvas.height = 128;
    const hctx = holeCanvas.getContext('2d');
    const hg = hctx.createRadialGradient(64, 64, 3, 64, 64, 58);
    hg.addColorStop(0.0, 'rgba(6, 7, 9, 0.98)');
    hg.addColorStop(0.24, 'rgba(18, 20, 22, 0.92)');
    hg.addColorStop(0.46, 'rgba(42, 44, 48, 0.52)');
    hg.addColorStop(0.75, 'rgba(60, 62, 66, 0.16)');
    hg.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    hctx.fillStyle = hg;
    hctx.fillRect(0, 0, 128, 128);
    // Radial impact cracks
    hctx.strokeStyle = 'rgba(14, 15, 18, 0.72)';
    hctx.lineWidth = 2.0;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.25;
      hctx.beginPath();
      hctx.moveTo(64 + Math.cos(a) * 10, 64 + Math.sin(a) * 10);
      hctx.lineTo(64 + Math.cos(a + 0.08) * 34, 64 + Math.sin(a + 0.08) * 34);
      hctx.stroke();
    }
    const holeTex = new THREE.CanvasTexture(holeCanvas);
    holeTex.colorSpace = THREE.SRGBColorSpace;
    const holeGeo = new THREE.PlaneGeometry(0.11, 0.11);

    // Hot ember center glow canvas (cools down over ~1.4s!)
    const emberCanvas = document.createElement('canvas');
    emberCanvas.width = 64;
    emberCanvas.height = 64;
    const ectx = emberCanvas.getContext('2d');
    const eg = ectx.createRadialGradient(32, 32, 1, 32, 32, 24);
    eg.addColorStop(0, 'rgba(255, 220, 120, 1.0)');
    eg.addColorStop(0.35, 'rgba(255, 110, 20, 0.85)');
    eg.addColorStop(1, 'rgba(255, 60, 0, 0.0)');
    ectx.fillStyle = eg;
    ectx.fillRect(0, 0, 64, 64);
    const emberTex = new THREE.CanvasTexture(emberCanvas);
    emberTex.colorSpace = THREE.SRGBColorSpace;

    this.bulletDecals = [];
    this.decalCursor = 0;
    for (let i = 0; i < 48; i++) {
      const grp = new THREE.Group();
      const holeMesh = new THREE.Mesh(
        holeGeo,
        new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
      );
      const emberMat = new THREE.MeshBasicMaterial({
        map: emberTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const emberMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.065, 0.065), emberMat);
      emberMesh.position.z = 0.002;
      grp.add(holeMesh);
      grp.add(emberMesh);
      grp.visible = false;
      this.mainScene.add(grp);
      this.bulletDecals.push({ grp, emberMat, emberLife: 0 });
    }

    // D. High-Velocity Kinetic Tracer Beams (6-slot pool)
    this.tracers = [];
    const tracerGeo = new THREE.CylinderGeometry(0.0045, 0.0025, 1.0, 5, 1, true);
    tracerGeo.rotateX(Math.PI * 0.5);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x7ef2ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(tracerGeo, mat);
      mesh.visible = false;
      this.mainScene.add(mesh);
      this.tracers.push({ mesh, mat, life: 0 });
    }

    // E. Spinning 3D Brass/Titanium Shell Casings (16-slot pool)
    this.casings = [];
    const casingGeo = new THREE.CylinderGeometry(0.0048, 0.0048, 0.022, 7);
    const casingMat = new THREE.MeshStandardMaterial({ color: 0xd4a64a, metalness: 0.92, roughness: 0.24 });
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(casingGeo, casingMat);
      mesh.visible = false;
      this.mainScene.add(mesh);
      this.casings.push({ mesh, vel: new THREE.Vector3(), rotVel: new THREE.Vector3(), life: 0 });
    }
    this.casingCursor = 0;
  }

  _spawnImpactSparks(pos, normal, count = 24, isMetal = false) {
    const { pos: sPos, col: sCol, vel: sVel, life: sLife, count: max } = this.impactSparks;
    let spawned = 0;
    for (let i = 0; i < max && spawned < count; i++) {
      if (sLife[i] <= 0) {
        sPos[i * 3] = pos.x + normal.x * 0.015;
        sPos[i * 3 + 1] = pos.y + normal.y * 0.015;
        sPos[i * 3 + 2] = pos.z + normal.z * 0.015;
        const speed = (isMetal ? 3.5 : 2.2) + Math.random() * 4.8;
        sVel[i].set(
          normal.x * speed + (Math.random() - 0.5) * 3.8,
          normal.y * speed + Math.random() * 2.4 + 0.6,
          normal.z * speed + (Math.random() - 0.5) * 3.8
        );
        // Hot orange-gold + occasional electric cyan Sci-Fi spark!
        const isCyan = Math.random() < 0.28;
        sCol[i * 3] = isCyan ? 0.35 : 1.0;
        sCol[i * 3 + 1] = isCyan ? 0.92 : (0.68 + Math.random() * 0.3);
        sCol[i * 3 + 2] = isCyan ? 1.0 : 0.22;
        sLife[i] = 0.22 + Math.random() * 0.42;
        spawned++;
      }
    }
  }

  _spawnImpactDust(pos, normal, count = 8) {
    let spawned = 0;
    for (const p of this.dustPuffs) {
      if (p.life <= 0 && spawned < count) {
        p.sprite.visible = true;
        p.sprite.position.copy(pos).addScaledVector(normal, 0.04);
        p.vel.set(
          normal.x * (0.6 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.8,
          normal.y * (0.6 + Math.random() * 0.9) + 0.35 + Math.random() * 0.4,
          normal.z * (0.6 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.8
        );
        p.maxLife = 0.45 + Math.random() * 0.45;
        p.life = p.maxLife;
        p.baseScale = 0.12 + Math.random() * 0.14;
        p.sprite.scale.setScalar(p.baseScale);
        p.sprite.material.opacity = 0.65;
        spawned++;
      }
    }
  }

  _spawnBulletDecal(pos, normal, isMetal) {
    const slot = this.bulletDecals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % this.bulletDecals.length;
    slot.grp.visible = true;
    slot.grp.position.copy(pos).addScaledVector(normal, 0.004);
    const target = pos.clone().add(normal);
    slot.grp.lookAt(target);
    slot.grp.rotateZ(Math.random() * Math.PI * 2);
    const sc = (isMetal ? 0.85 : 1.15) * (0.85 + Math.random() * 0.35);
    slot.grp.scale.setScalar(sc);
    slot.emberLife = 1.45;
    slot.emberMat.opacity = 1.0;
  }

  _spawnTracer(start, end) {
    const slot = this.tracers.find((t) => t.life <= 0) || this.tracers[0];
    const dist = start.distanceTo(end);
    if (dist < 0.25) return;
    slot.mesh.visible = true;
    slot.mesh.position.copy(start).lerp(end, 0.5);
    slot.mesh.lookAt(end);
    slot.mesh.scale.set(1, 1, Math.min(dist, 42.0));
    slot.life = 0.065;
    slot.mat.opacity = 0.92;
  }

  _spawnShellCasing(pos, right, up, fwd) {
    const slot = this.casings[this.casingCursor];
    this.casingCursor = (this.casingCursor + 1) % this.casings.length;
    slot.mesh.visible = true;
    slot.mesh.position.copy(pos);
    slot.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    slot.vel.copy(right).multiplyScalar(1.65 + Math.random() * 0.65)
      .addScaledVector(up, 0.95 + Math.random() * 0.45)
      .addScaledVector(fwd, -0.25 + (Math.random() - 0.5) * 0.35);
    slot.rotVel.set(14 + Math.random() * 14, 10 + Math.random() * 14, 18 + Math.random() * 14);
    slot.life = 2.6;
  }

  // === BLENDER-VERIFIED GLTF POSE BLENDING (1:1 identical to Blender renders!) ===
  _setHandPose(handObj, poseName, fadeSec = 0.08) {
    if (!handObj || !handObj.actions) return;
    if (handObj.activePose === poseName) return;
    const next = handObj.actions.get(poseName);
    if (!next) return;
    const prev = handObj.actions.get(handObj.activePose);
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (prev && prev !== next) {
      prev.crossFadeTo(next, fadeSec, false);
    }
    handObj.activePose = poseName;
  }

  // === MAIN PER-FRAME UPDATE ===
  update(dt, opts) {
    const {
      active = true,
      isMoving = false,
      moveSpeed = 0,
      isCrouching = false,
      onGround = true,
      heldEntry = null,
      hoveredEntry = null,
      inBigHall = false,
      ceilingOn = true,
      emergency = false,
      gravGunEquipped = false,
    } = opts;

    this.rigRoot.visible = active;
    this._updateWorldFX(dt);

    if (!active) return;

    this.idleTime += dt;
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.rightHand?.mixer) this.rightHand.mixer.update(dt);
    if (this.leftHand?.mixer) this.leftHand.mixer.update(dt);

    // Sync viewmodel lighting mood cleanly (balanced & matte, never blown out or oily)
    this.vmAmbient.intensity = emergency ? 0.20 : (inBigHall ? 0.54 : (ceilingOn ? 0.46 : 0.22));
    this.vmHemi.color.setHex(emergency ? 0xff4444 : (inBigHall ? 0xd4e8ff : 0xe4f5f2));
    this.vmKeyLight.color.setHex(emergency ? 0xff5a4a : (inBigHall ? 0xeaf4ff : 0xfff5ec));
    this.vmKeyLight.intensity = emergency ? 0.55 : (inBigHall ? 0.72 : (ceilingOn ? 0.60 : 0.28));

    // When bulky GX-91 Grav-Gun is equipped, keep bare hands & pistol cleanly out of view!
    if (gravGunEquipped) {
      this.rightArmPivot.visible = false;
      this.leftArmPivot.visible = false;
      this.weaponPivot.visible = false;
      this.equipBlend = THREE.MathUtils.lerp(this.equipBlend, 0, Math.min(1, dt * 14));
      this.adsBlend = THREE.MathUtils.lerp(this.adsBlend, 0, Math.min(1, dt * 14));
      this.player.adsBlend = this.adsBlend;
      return;
    }
    this.rightArmPivot.visible = true;
    this.leftArmPivot.visible = true;
    this.weaponPivot.visible = true;

    // Muzzle flash decay
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0 && this.muzzleFlashGroup) {
        this.muzzleFlashGroup.visible = false;
      }
    }
    this.vmMuzzleLight.intensity = Math.max(0, this.vmMuzzleLight.intensity - dt * 260);
    this.worldMuzzleLight.intensity = Math.max(0, this.worldMuzzleLight.intensity - dt * 420);

    // Smooth helper for crisp AAA reload choreography (zero floaty sine waves!)
    const smooth01 = (a, b, x) => {
      const t = THREE.MathUtils.clamp((x - a) / Math.max(0.0001, b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };

    // 5-Stage Tactical Reload Timeline (synced to RELOAD_PISTOLE_1.ogg — Glock-style tilted open-chamber rack!)
    let reloadMagOffsetY = 0;
    let reloadMagOffsetZ = 0;
    let reloadSlidePull = 0;
    let reloadCant = 0;
    let reloadInspectBoost = 0;
    let reloadPosX = 0;
    let reloadPosY = 0;
    let reloadPosZ = 0;
    let reloadPitch = 0;
    let reloadYaw = 0;
    let reloadRoll = 0;
    let reloadMagSeatBump = 0;
    let reloadSlideSlamBump = 0;
    let reloadRoundVisible = false;
    let reloadRoundFeed = 0; // 0 = rising from mag lips, 1 = seated in breech, >1 = sliding into barrel
    let reloadShowMagRound = true;
    let reloadLeftX = 0;
    let reloadLeftY = 0;
    let reloadLeftZ = 0;
    let reloadLeftRotBlend = 0; // 0 = combat grip, 1 = belt/mag, 2 = overhand slide rack
    let reloadLeftMode = 'grip';

    if (this.isReloading) {
      this.reloadTimer += dt;
      const p = Math.min(1, this.reloadTimer / this.reloadDuration);

      // Master tactical cant envelope: rises swiftly (0..0.15), holds hero inspection angle, returns (0.86..1.0)
      const cantIn = smooth01(0.0, 0.15, p);
      const cantOut = 1.0 - smooth01(0.86, 1.0, p);
      reloadCant = cantIn * cantOut;

      // Extra slight roll/yaw during the open-chamber slide rack (0.56..0.85) so the right-side ejection port faces camera!
      reloadInspectBoost = smooth01(0.56, 0.66, p) * (1.0 - smooth01(0.82, 0.90, p));

      // Stage 1 & 2: Mag Eject (0.12..0.28) -> Fresh Mag Rise & Slap Seat (0.36..0.55)
      if (p < 0.12) {
        reloadMagOffsetY = 0;
        reloadShowMagRound = !this.reloadWasEmpty;
      } else if (p < 0.32) {
        const dropK = smooth01(0.12, 0.28, p);
        const dropAccel = dropK * dropK;
        reloadMagOffsetY = -dropAccel * 0.185;
        reloadMagOffsetZ = dropAccel * 0.042;
        reloadShowMagRound = !this.reloadWasEmpty;
      } else if (p < 0.55) {
        const insK = smooth01(0.36, 0.54, p);
        reloadMagOffsetY = -(1.0 - insK) * 0.185;
        reloadMagOffsetZ = (1.0 - insK) * 0.042;
        reloadShowMagRound = true; // Fresh magazine carries visible glowing Sci-Fi 10mm round on top!
      } else {
        reloadMagOffsetY = 0;
        reloadMagOffsetZ = 0;
        reloadShowMagRound = true;
      }

      // Crisp upward kinetic bump right when fresh mag slaps home (0.53..0.60)
      if (p >= 0.52 && p <= 0.61) {
        const s = (p - 0.52) / 0.09;
        reloadMagSeatBump = Math.sin(s * Math.PI);
      }

      // Stage 3 & 4: Overhand Slide Rack & Open-Chamber Sci-Fi Projectile Reveal (0.64..0.86)
      if (this.reloadWasEmpty && p < 0.64) {
        // Started empty -> slide stays realistically locked back until hand racks & releases it!
        reloadSlidePull = 0.94;
      } else if (p >= 0.64 && p < 0.74) {
        // Left hand pulls slide cleanly all the way back!
        const startVal = this.reloadWasEmpty ? 0.94 : 0.0;
        reloadSlidePull = THREE.MathUtils.lerp(startVal, 1.0, smooth01(0.64, 0.74, p));
      } else if (p >= 0.74 && p < 0.80) {
        // Dramatic open-chamber beat (Glock screenshot moment: exposed barrel + glowing Sci-Fi cartridge!)
        reloadSlidePull = 1.0;
      } else if (p >= 0.80 && p < 0.86) {
        // SNAP!! Slide slams violently forward, chambering the Sci-Fi round!
        const slamT = (p - 0.80) / 0.06;
        reloadSlidePull = Math.max(0, 1.0 - slamT * slamT);
      } else {
        reloadSlidePull = 0;
      }

      // Crisp forward/downward recoil jolt when slide slams home (0.84..0.92)
      if (p >= 0.84 && p <= 0.92) {
        const s = (p - 0.84) / 0.08;
        reloadSlideSlamBump = Math.sin(s * Math.PI);
      }

      // Sci-Fi 10mm Kinetic Cartridge visibility & feed ramp motion inside the open ejection port!
      if (p >= 0.54 && p <= 0.855 && reloadSlidePull > 0.25) {
        reloadRoundVisible = true;
        if (p < 0.72) {
          // Cartridge smoothly rises from fresh magazine feed lips into the open breech
          reloadRoundFeed = smooth01(0.54, 0.70, p);
        } else if (p < 0.80) {
          // Seated clearly visible right inside the open chamber window!
          reloadRoundFeed = 1.0;
        } else {
          // Slides forward into the barrel as the slide slams shut!
          reloadRoundFeed = 1.0 + smooth01(0.80, 0.855, p);
        }
      }

      // Pistol hero framing offsets & rotation (verified against verify_reload_rack2.png — Glock open-chamber angle!)
      reloadPosX = -0.072 * reloadCant - 0.016 * reloadInspectBoost;
      reloadPosY = 0.034 * reloadCant + 0.008 * reloadInspectBoost + reloadMagSeatBump * 0.016 - reloadSlideSlamBump * 0.009;
      reloadPosZ = 0.048 * reloadCant + 0.010 * reloadInspectBoost - reloadSlideSlamBump * 0.016;
      reloadPitch = 0.48 * reloadCant + 0.08 * reloadInspectBoost - reloadMagSeatBump * 0.08 - reloadSlideSlamBump * 0.11;
      reloadYaw = 0.44 * reloadCant + 0.10 * reloadInspectBoost;
      reloadRoll = 0.24 * reloadCant + reloadMagSeatBump * 0.04;

      // Left Hand Choreography across all 5 stages (in pistol-local coordinates before * 1.24)
      if (p < 0.57) {
        // Stage 1 & 2: Drop off grip -> fetch fresh mag -> push fresh mag UP into grip & slap seat!
        reloadLeftMode = 'mag';
        const leaveGrip = smooth01(0.02, 0.16, p);
        const dropToBelt = smooth01(0.10, 0.34, p);
        const riseWithMag = smooth01(0.36, 0.54, p);
        reloadLeftRotBlend = leaveGrip;
        const magHeight = dropToBelt * (1.0 - riseWithMag);
        reloadLeftX = -0.026 - leaveGrip * 0.018;
        reloadLeftY = THREE.MathUtils.lerp(-0.010, -0.068, leaveGrip) - magHeight * 0.145 + reloadMagSeatBump * 0.016;
        reloadLeftZ = 0.029 - leaveGrip * 0.012 + magHeight * 0.032;
      } else if (p < 0.87) {
        // Stage 3 & 4: Reach UP onto rear serrations BEHIND ejection port -> pull slide ALL THE WAY BACK -> snap clear!
        reloadLeftMode = 'rack';
        const reachUp = smooth01(0.57, 0.65, p);
        const snapOff = smooth01(0.80, 0.86, p);
        reloadLeftRotBlend = reachUp * (1.0 - snapOff);
        // Verified exact pinch on rear slide serrations (100% unobstructed view of open chamber & glowing Sci-Fi cartridge!)
        const rackStartX = -0.044;
        const rackStartY = -0.052;
        const rackStartZ = 0.040;
        const rackSlideX = -0.044 - snapOff * 0.042;
        const rackSlideY = 0.044 - snapOff * 0.024;
        const rackSlideZ = 0.053 + reloadSlidePull * 0.052 + snapOff * 0.020;
        reloadLeftX = THREE.MathUtils.lerp(rackStartX, rackSlideX, reachUp);
        reloadLeftY = THREE.MathUtils.lerp(rackStartY, rackSlideY, reachUp);
        reloadLeftZ = THREE.MathUtils.lerp(rackStartZ, rackSlideZ, reachUp);
      } else {
        // Stage 5: Snap smoothly back to verified two-handed combat grip!
        reloadLeftMode = 'return';
        const ret = smooth01(0.87, 0.98, p);
        reloadLeftRotBlend = 1.0 - ret;
        reloadLeftX = THREE.MathUtils.lerp(-0.080, -0.021, ret);
        reloadLeftY = THREE.MathUtils.lerp(0.020, -0.010, ret);
        reloadLeftZ = THREE.MathUtils.lerp(0.064, 0.029, ret);
      }

      if (this.reloadTimer >= this.reloadDuration) {
        const needed = this.magSize - this.ammoInMag;
        const taken = Math.min(needed, this.reserveAmmo);
        this.ammoInMag += taken;
        this.reserveAmmo -= taken;
        this.isReloading = false;
        this.reloadWasEmpty = false;
        this._syncAmmoUI();
      }
    }

    // Smooth ADS & Equip transitions (auto-holster visually while holding a bunker prop!)
    const showPistolNow = this.pistolEquipped && !heldEntry;
    this.equipBlend = THREE.MathUtils.lerp(this.equipBlend, showPistolNow ? 1 : 0, Math.min(1, dt * 11));
    const targetADS = (showPistolNow && this.adsHeld && !this.isReloading && this.actionAnim.type === 'none') ? 1 : 0;
    this.adsBlend = THREE.MathUtils.lerp(this.adsBlend, targetADS, Math.min(1, dt * 14));
    this.player.adsBlend = this.adsBlend;

    // Recoil spring physics (snappy punch + firm damping!)
    const kZ = 180, dZ = 21;
    this.recoilVelZ += (-this.recoilZ * kZ - this.recoilVelZ * dZ) * dt;
    this.recoilZ += this.recoilVelZ * dt;

    const kP = 155, dP = 18;
    this.recoilVelPitch += (-this.recoilPitch * kP - this.recoilVelPitch * dP) * dt;
    this.recoilPitch += this.recoilVelPitch * dt;
    this.recoilRoll = THREE.MathUtils.lerp(this.recoilRoll, 0, Math.min(1, dt * 16));
    this.slideBlowback = Math.max(0, this.slideBlowback - dt * 12.5);
    this.triggerPull = Math.max(0, this.triggerPull - dt * 14.0);

    // Smooth sway & walk bob
    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, Math.min(1, dt * 10));
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, Math.min(1, dt * 10));
    if (isMoving && onGround) {
      this.bobPhase += dt * (isCrouching ? 6.2 : 9.4);
    }
    const bobAmp = (isMoving && onGround ? Math.min(1, moveSpeed / 3.2) : 0) * (1.0 - this.adsBlend * 0.72);
    const bobX = Math.cos(this.bobPhase) * 0.0085 * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * -0.011 * bobAmp;
    const breathY = Math.sin(this.idleTime * 1.9) * 0.0028 * (1.0 - this.adsBlend * 0.7);
    const breathX = Math.cos(this.idleTime * 0.95) * 0.0018 * (1.0 - this.adsBlend * 0.7);

    // Advance one-shot hand interaction gesture (poke switch, turn wheel, grab item, heavy strain)
    let actP = 0;
    let actType = this.actionAnim.type;
    if (actType !== 'none') {
      this.actionAnim.t += dt;
      actP = Math.min(1, this.actionAnim.t / this.actionAnim.dur);
      if (actP >= 1) {
        this.actionAnim.type = 'none';
        actType = 'none';
      }
    }
    // Smooth out-and-back bell curve for reach gestures
    const reachCurve = actType !== 'none' ? Math.sin(actP * Math.PI) : 0;

    // =========================================================================
    // CASE A: SCI-FI PISTOL EQUIPPED (Two-Handed Tactical Grip + ADS + Reload!)
    // =========================================================================
    if (this.pistol) {
      this.pistol.root.visible = this.equipBlend > 0.04;
    }

    if (this.equipBlend > 0.5 && !heldEntry) {
      // Calibrated Hipfire -> ADS Position (grounded lower-right framing, sights dead-center in ADS!)
      const hipPos = new THREE.Vector3(0.132, -0.162, -0.325);
      const adsPos = new THREE.Vector3(0.0, -0.105, -0.275);
      const wPos = hipPos.lerp(adsPos, this.adsBlend);
      const drawDip = (1 - this.equipBlend) * -0.26;
      const pokeDip = (actType === 'poke' || actType === 'turn') ? reachCurve * -0.16 : 0;

      this.weaponPivot.position.set(
        wPos.x + this.swayX * (1 - this.adsBlend * 0.65) + bobX + breathX + reloadPosX,
        wPos.y + this.swayY * (1 - this.adsBlend * 0.65) + bobY + breathY + drawDip + pokeDip + reloadPosY,
        wPos.z + this.recoilZ + reloadPosZ
      );
      this.weaponPivot.rotation.set(
        0.02 + this.recoilPitch + reloadPitch + (1 - this.equipBlend) * -0.45,
        THREE.MathUtils.lerp(-0.05, 0.0, this.adsBlend) + this.swayX * 0.9 + reloadYaw,
        this.recoilRoll + reloadRoll + this.swayX * -1.4
      );
      const wQuat = new THREE.Quaternion().setFromEuler(this.weaponPivot.rotation);

      // Animate Pistol Mechanical Sub-Parts (Slide Blowback/Lock-Open, Barrel Tilt, Sci-Fi Chamber Round, Mag!)
      if (this.pistol) {
        // Real tactical empty-mag slide lock: when last round is fired, slide stays locked open!
        const emptySlideLock = (!this.isReloading && this.ammoInMag <= 0) ? 0.92 : 0.0;
        const slideOpen = Math.max(this.slideBlowback, reloadSlidePull, emptySlideLock);

        if (this.pistol.slide) {
          this.pistol.slide.position.z = this.pistol.slideBaseZ + slideOpen * 0.050;
        }
        if (this.pistol.barrel) {
          // Subtle real Browning tilting-barrel lock-up angle when slide is open!
          this.pistol.barrel.rotation.x = this.pistol.barrelBaseRotX + slideOpen * 0.036;
        }
        if (this.pistol.mag) {
          this.pistol.mag.position.y = this.pistol.magBaseY + reloadMagOffsetY;
          this.pistol.mag.position.z = this.pistol.magBaseZ + reloadMagOffsetZ;
        }
        if (this.pistol.magRound) {
          this.pistol.magRound.visible = this.isReloading ? reloadShowMagRound : (this.ammoInMag > 0);
        }
        if (this.pistol.chamberRound) {
          // Show gleaming Sci-Fi 10mm Kinetic Cartridge whenever slide is open during reload (or mid-blowback with ammo!)
          const showOnShot = (!this.isReloading && this.ammoInMag > 0 && this.slideBlowback > 0.35);
          const showRound = reloadRoundVisible || showOnShot;
          this.pistol.chamberRound.visible = showRound;
          if (showRound) {
            const bp = this.pistol.chamberRoundBasePos;
            if (reloadRoundVisible) {
              if (reloadRoundFeed <= 1.0) {
                // Smooth rise from magazine feed lips up into open breech window!
                this.pistol.chamberRound.position.set(bp.x, bp.y - (1.0 - reloadRoundFeed) * 0.014, bp.z + (1.0 - reloadRoundFeed) * 0.004);
                this.pistol.chamberRound.rotation.x = this.pistol.chamberRoundBaseRotX + (1.0 - reloadRoundFeed) * 0.14;
              } else {
                // Feeds swiftly forward into barrel as slide slams shut!
                const f = reloadRoundFeed - 1.0;
                this.pistol.chamberRound.position.set(bp.x, bp.y - f * 0.002, bp.z - f * 0.026);
                this.pistol.chamberRound.rotation.x = this.pistol.chamberRoundBaseRotX * (1.0 - f);
              }
            } else {
              this.pistol.chamberRound.position.copy(bp);
              this.pistol.chamberRound.rotation.x = this.pistol.chamberRoundBaseRotX;
            }
          }
          // Soft electric-cyan chamber glow while the Sci-Fi round is revealed inside the open breech!
          if (reloadRoundVisible && this.muzzleFlashTimer <= 0) {
            this.vmMuzzleLight.color.setHex(0x1ee6ff);
            this.vmMuzzleLight.intensity = 1.15;
          } else if (this.muzzleFlashTimer <= 0) {
            this.vmMuzzleLight.color.setHex(0xffb85c);
          }
        }
        if (this.pistol.trigger) {
          this.pistol.trigger.position.z = this.pistol.trigBaseZ + this.triggerPull * 0.008;
        }
      }

      // Right Hand: 4-angle Blender-verified tight high-tang combat grip right onto trigger (ZERO clipping!)
      if (actType === 'poke' || actType === 'turn') {
        this._poseRightHandAction(actType, actP, reachCurve, dt);
      } else {
        const rLocalPos = new THREE.Vector3(0.015, -0.004, 0.042).multiplyScalar(1.24);
        rLocalPos.applyQuaternion(wQuat).add(this.weaponPivot.position);
        const rLocalQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.20, 0.34, -1.32, 'ZYX'));
        this.rightArmPivot.position.copy(rLocalPos);
        this.rightArmPivot.quaternion.copy(wQuat).multiply(rLocalQ);
        this._setHandPose(this.rightHand, this.triggerPull > 0.25 ? 'Pose_TriggerPull' : 'Pose_PistolGrip', 0.04);
      }

      // Left Hand: Verified combat grip normally; full 5-stage mag-swap & overhand slide-rack during reload!
      if (this.isReloading) {
        const lLocalPos = new THREE.Vector3(reloadLeftX, reloadLeftY, reloadLeftZ).multiplyScalar(1.24);
        lLocalPos.applyQuaternion(wQuat).add(this.weaponPivot.position);
        let rx = 0.24, ry = -0.44, rz = 1.32;
        if (reloadLeftMode === 'mag') {
          rx = THREE.MathUtils.lerp(0.24, -0.18, reloadLeftRotBlend);
          ry = THREE.MathUtils.lerp(-0.44, -0.22, reloadLeftRotBlend);
          rz = THREE.MathUtils.lerp(1.32, 0.92, reloadLeftRotBlend);
        } else if (reloadLeftMode === 'rack') {
          // Verified rear-serration pinch gripping cleanly behind ejection port (100% open chamber view!)
          rx = THREE.MathUtils.lerp(-0.10, 0.06, reloadLeftRotBlend);
          ry = THREE.MathUtils.lerp(-0.26, -0.28, reloadLeftRotBlend);
          rz = THREE.MathUtils.lerp(0.95, 0.92, reloadLeftRotBlend);
        } else {
          rx = THREE.MathUtils.lerp(0.10, 0.24, 1.0 - reloadLeftRotBlend);
          ry = THREE.MathUtils.lerp(-0.24, -0.44, 1.0 - reloadLeftRotBlend);
          rz = THREE.MathUtils.lerp(0.65, 1.32, 1.0 - reloadLeftRotBlend);
        }
        const lLocalQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'ZYX'));
        this.leftArmPivot.position.copy(lLocalPos);
        this.leftArmPivot.quaternion.copy(wQuat).multiply(lLocalQ);
        this._setHandPose(this.leftHand, reloadLeftMode === 'return' ? 'Pose_PistolGrip' : 'Pose_Grab', 0.06);
      } else {
        const lLocalPos = new THREE.Vector3(-0.021, -0.010, 0.029).multiplyScalar(1.24);
        lLocalPos.applyQuaternion(wQuat).add(this.weaponPivot.position);
        const lLocalQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.24, -0.44, 1.32, 'ZYX'));
        this.leftArmPivot.position.copy(lLocalPos);
        this.leftArmPivot.quaternion.copy(wQuat).multiply(lLocalQ);
        this._setHandPose(this.leftHand, 'Pose_PistolGrip', 0.08);
      }
      return;
    }

    // =========================================================================
    // CASE B: HOLDING A BUNKER OBJECT (Hands rise smoothly to touch & hold prop!)
    // =========================================================================
    if (heldEntry) {
      const localObj = heldEntry.obj.position.clone();
      this.mainCamera.worldToLocal(localObj);
      const isHeavy = (heldEntry.meta?.weight || 1.0) >= 3.0;
      const hx = THREE.MathUtils.clamp(localObj.x, -0.22, 0.22);
      const hy = THREE.MathUtils.clamp(localObj.y, -0.24, 0.10);
      const hz = THREE.MathUtils.clamp(localObj.z, -0.58, -0.34);

      this.rightArmPivot.position.lerp(
        new THREE.Vector3(hx + 0.105 + this.swayX * 0.6, hy - 0.065 + this.swayY * 0.6 + breathY, hz + 0.11),
        Math.min(1, dt * 16)
      );
      this.rightArmPivot.rotation.set(0.24 + this.swayY * 1.4, -0.16 + this.swayX * 1.2, -1.18);
      this._setHandPose(this.rightHand, 'Pose_Grab', 0.10);

      if (isHeavy) {
        this.leftArmPivot.position.lerp(
          new THREE.Vector3(hx - 0.115 + this.swayX * 0.6, hy - 0.075 + this.swayY * 0.6 + breathY, hz + 0.11),
          Math.min(1, dt * 14)
        );
        this.leftArmPivot.rotation.set(0.24, 0.18, 1.18);
        this._setHandPose(this.leftHand, 'Pose_Grab', 0.10);
      } else {
        this.leftArmPivot.position.lerp(new THREE.Vector3(-0.24, -0.62, -0.22), Math.min(1, dt * 10));
        this.leftArmPivot.rotation.set(-0.35, 0.18, 0.68);
        this._setHandPose(this.leftHand, 'Pose_Idle', 0.12);
      }
      return;
    }

    // =========================================================================
    // CASE C: UNARMED — Hands stay cleanly DOWN out of frame; rise ONLY on E press!
    // =========================================================================
    if (actType !== 'none') {
      this._poseRightHandAction(actType, actP, reachCurve, dt);
      if (actType === 'strain') {
        const jitterX = (Math.random() - 0.5) * 0.018 * reachCurve;
        const jitterY = (Math.random() - 0.5) * 0.018 * reachCurve;
        this.leftArmPivot.position.lerp(
          new THREE.Vector3(-0.12 + jitterX, THREE.MathUtils.lerp(-0.56, -0.10, reachCurve) + jitterY, -0.44 - reachCurve * 0.10),
          Math.min(1, dt * 24)
        );
        this.leftArmPivot.rotation.set(0.22, 0.14, 0.85);
        this._setHandPose(this.leftHand, 'Pose_Strain', 0.06);
        return;
      }
    } else {
      // Unarmed idle: right hand rests completely down out of view (zero hover bobbing!)
      this.rightArmPivot.position.lerp(new THREE.Vector3(0.22, -0.62, -0.22), Math.min(1, dt * 10));
      this.rightArmPivot.rotation.set(-0.38, -0.18, -0.68);
      this._setHandPose(this.rightHand, 'Pose_Idle', 0.12);
    }

    // Left hand stays cleanly lowered out of view when unarmed
    this.leftArmPivot.position.lerp(new THREE.Vector3(-0.22, -0.62, -0.22), Math.min(1, dt * 10));
    this.leftArmPivot.rotation.set(-0.38, 0.18, 0.68);
    this._setHandPose(this.leftHand, 'Pose_Idle', 0.12);
  }

  _poseRightHandAction(type, p, reach, dt) {
    if (type === 'poke') {
      // Rises smoothly from below -> extends index finger forward to press switch/button -> lowers cleanly!
      const pos = new THREE.Vector3(
        THREE.MathUtils.lerp(0.18, 0.028, reach),
        THREE.MathUtils.lerp(-0.52, -0.055, reach),
        THREE.MathUtils.lerp(-0.24, -0.52, reach)
      );
      this.rightArmPivot.position.lerp(pos, Math.min(1, dt * 26));
      this.rightArmPivot.rotation.set(
        THREE.MathUtils.lerp(-0.25, 0.06, reach),
        THREE.MathUtils.lerp(-0.18, 0.06, reach),
        THREE.MathUtils.lerp(-0.62, -0.26, reach)
      );
      this._setHandPose(this.rightHand, 'Pose_Poke', 0.06);
    } else if (type === 'turn') {
      const twist = Math.sin(p * Math.PI * 1.35) * -0.95;
      this.rightArmPivot.position.lerp(
        new THREE.Vector3(
          THREE.MathUtils.lerp(0.18, 0.03, reach),
          THREE.MathUtils.lerp(-0.52, -0.06, reach),
          THREE.MathUtils.lerp(-0.24, -0.48, reach)
        ),
        Math.min(1, dt * 24)
      );
      this.rightArmPivot.rotation.set(0.12, 0.02, -0.82 + twist);
      this._setHandPose(this.rightHand, 'Pose_Grab', 0.06);
    } else if (type === 'strain') {
      const jx = (Math.random() - 0.5) * 0.018 * reach;
      const jy = (Math.random() - 0.5) * 0.018 * reach;
      this.rightArmPivot.position.lerp(
        new THREE.Vector3(0.12 + jx, THREE.MathUtils.lerp(-0.56, -0.10, reach) + jy, -0.44 - reach * 0.10),
        Math.min(1, dt * 24)
      );
      this.rightArmPivot.rotation.set(0.22, -0.14, -0.85);
      this._setHandPose(this.rightHand, 'Pose_Strain', 0.06);
    } else {
      this.rightArmPivot.position.lerp(
        new THREE.Vector3(
          THREE.MathUtils.lerp(0.18, 0.06, reach),
          THREE.MathUtils.lerp(-0.52, -0.09, reach),
          THREE.MathUtils.lerp(-0.24, -0.48, reach)
        ),
        Math.min(1, dt * 24)
      );
      this.rightArmPivot.rotation.set(0.14, -0.05, -0.92);
      this._setHandPose(this.rightHand, 'Pose_Grab', 0.06);
    }
  }

  _updateWorldFX(dt) {
    // 1. Impact Sparks with gravity & bounce
    if (this.impactSparks) {
      const { geo, pos, vel, life, count } = this.impactSparks;
      let dirty = false;
      for (let i = 0; i < count; i++) {
        if (life[i] > 0) {
          dirty = true;
          life[i] -= dt;
          if (life[i] <= 0) {
            pos[i * 3 + 1] = -999;
          } else {
            vel[i].y -= 11.5 * dt;
            pos[i * 3] += vel[i].x * dt;
            pos[i * 3 + 1] += vel[i].y * dt;
            pos[i * 3 + 2] += vel[i].z * dt;
            // Bounce off main floor or Floor -3 hangar floor
            const floorY = pos[i * 3 + 1] < -5.5 ? -7.66 : 0.02;
            if (pos[i * 3 + 1] < floorY && vel[i].y < 0) {
              pos[i * 3 + 1] = floorY;
              vel[i].y *= -0.42;
              vel[i].x *= 0.7;
              vel[i].z *= 0.7;
            }
          }
        }
      }
      if (dirty) geo.attributes.position.needsUpdate = true;
    }

    // 2. Concrete Dust / Impact Smoke Puffs
    for (const p of this.dustPuffs) {
      if (p.life > 0) {
        p.life -= dt;
        if (p.life <= 0) {
          p.sprite.visible = false;
        } else {
          p.sprite.position.addScaledVector(p.vel, dt);
          p.vel.multiplyScalar(Math.max(0, 1 - dt * 3.8));
          const k = 1 - p.life / p.maxLife;
          p.sprite.scale.setScalar(p.baseScale * (1 + k * 2.8));
          p.sprite.material.opacity = (1 - k) * 0.58;
        }
      }
    }

    // 3. Hot Ember Cooling on Bullet Hole Decals
    for (const d of this.bulletDecals) {
      if (d.emberLife > 0) {
        d.emberLife -= dt;
        d.emberMat.opacity = Math.max(0, d.emberLife / 1.45);
      }
    }

    // 4. High-Velocity Tracers fade out
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        if (t.life <= 0) {
          t.mesh.visible = false;
        } else {
          t.mat.opacity = (t.life / 0.065) * 0.92;
        }
      }
    }

    // 5. Ejected Spinning Shell Casings
    for (const c of this.casings) {
      if (c.life > 0) {
        c.life -= dt;
        if (c.life <= 0) {
          c.mesh.visible = false;
        } else {
          c.vel.y -= 10.5 * dt;
          c.mesh.position.addScaledVector(c.vel, dt);
          c.mesh.rotation.x += c.rotVel.x * dt;
          c.mesh.rotation.y += c.rotVel.y * dt;
          c.mesh.rotation.z += c.rotVel.z * dt;
          const floorY = this.player.pos.y <= -6.1 ? -7.66 : 0.012;
          if (c.mesh.position.y < floorY) {
            c.mesh.position.y = floorY;
            c.vel.y *= -0.35;
            c.vel.x *= 0.55;
            c.vel.z *= 0.55;
            c.rotVel.multiplyScalar(0.5);
          }
        }
      }
    }
  }

  renderOverlay() {
    if (!this.rigRoot.visible) return;
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    this.renderer.render(this.vmScene, this.vmCamera);
    this.renderer.autoClear = true;
  }

  dispose() {
    disposeObject3D(this.vmScene);
    if (this.fxGroup) {
      disposeObject3D(this.fxGroup);
      this.mainScene.remove(this.fxGroup);
    }
    this.worldMuzzleLight.intensity = 0;
  }
}
