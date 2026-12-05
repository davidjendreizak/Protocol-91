import * as THREE from 'three';
import { createOptimizedGLTFLoader } from './graphics/assetLoader.js';
import { enforceTextureColorSpaces } from './graphics/rendererSetup.js';
import { disposeObject3D } from './graphics/sceneOptimizer.js';

/**
 * GX-91 Gravity Gun ("Portal"-Style Sci-Fi Grav-Emitter)
 * - Bulky forearm/chassis viewmodel (restyled from PORTALGUN.blend) with animated 3-prong emitter,
 *   glowing cyan energy core, and 3D volumetric plasma tether beam.
 * - Weight-based puzzle physics:
 *   * Half-Containers (CHALL_HalfCont_*, 380 kg) & liftable props (ITEM_*):
 *       LMB = Lift / Release (smooth magnetic spring + scroll wheel distance)
 *       RMB while holding = Launch / Throw
 *       Floor impact plays CONTAINER_FALL.ogg + weighted camera thud!
 *   * Heavy Containers (CHALL_Cont_*, 2,850 kg) & heavy props (>= 60 kg):
 *       LMB = Too heavy to lift (grav-overload feedback + hint)
 *       RMB = Kinetic Gravity Shove (physically slides standalone ground containers across floor!)
 *   * Non-grav surfaces (walls, doors, computer, ladders): rejected cleanly.
 */
export class GravityGunController {
  constructor(mainScene, mainCamera, renderer, audio, ui, player, viewmodel, materialUpgrader = null, containerPhysics = null) {
    this.mainScene = mainScene;
    this.mainCamera = mainCamera;
    this.renderer = renderer;
    this.audio = audio;
    this.ui = ui;
    this.player = player;
    this.viewmodel = viewmodel;
    this.materialUpgrader = materialUpgrader;
    this.containerPhysics = containerPhysics;
    this.sector4 = null;
    this.attackDrone = null;
    this.heldYawOffset = 0;
    this._blueBarrierToastCd = 0;

    this.hasGravGun = false;
    this.equipped = false;
    this.equipBlend = 0;

    // Viewmodel rig attached inside viewmodel.vmCamera
    this.gravPivot = new THREE.Group();
    this.gravPivot.name = 'VM_GravGunPivot';
    this.gravPivot.visible = false;
    this.viewmodel.rigRoot.add(this.gravPivot);

    this.modelRoot = null;
    this.prongs = []; // { obj, basePos, baseRot, sx, sz, isUpper }
    this.slideRails = []; // { obj, basePos }
    this.capacitors = []; // { obj, basePos, baseRot, idx }
    this.nozzleRing = null; // { obj, basePos }
    this.coreMesh = null;
    this.energyMats = [];
    this.cyanMats = [];
    this.muzzleNode = null;

    // Signature Protocol '91 cyan-blue glow light on the MK-II gun chassis
    this.vmCoreLight = new THREE.PointLight(0x18dcff, 0.0, 2.2, 1.8);
    this.vmCoreLight.position.set(0.24, -0.14, -0.44);
    this.viewmodel.vmScene.add(this.vmCoreLight);

    // Recoil, mechanical pulse & animation state
    this.time = 0;
    this.recoilZ = 0;
    this.recoilPitch = 0;
    this.prongOpen = 0;
    this.holdEnergy = 0;
    this.grabSnap = 0;
    this.pushFlash = 0;
    this.rejectFlash = 0;
    this.swayX = 0;
    this.swayY = 0;

    // Active gravity-held & sliding/falling physics bodies
    this.heldEntry = null;
    this.holdDist = 2.8;
    this.dynamicBodies = []; // { entry, vel: Vector3, isHalfCont: boolean, isHeavyPush: boolean, halfH: number, grounded: boolean }
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 7.8;

    // Reusable temp vectors (0 per-frame GC!)
    this._vFwd = new THREE.Vector3();
    this._vRight = new THREE.Vector3();
    this._vUp = new THREE.Vector3();
    this._vStart = new THREE.Vector3();
    this._vEnd = new THREE.Vector3();
    this._vTarget = new THREE.Vector3();
    this._vDiff = new THREE.Vector3();
    this._vMid = new THREE.Vector3();
    this._vCtrl = new THREE.Vector3();
    this._vLagMid = new THREE.Vector3();
    this._hasLagMid = false;
    this._vOrthoA = new THREE.Vector3();
    this._vOrthoB = new THREE.Vector3();
    this._upAxis = new THREE.Vector3(0, 1, 0);
    this._box = new THREE.Box3();

    this._initParticleFX();
    this._loadModel();
  }

  _createGlowSpriteTexture() {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.24, 'rgba(170, 244, 255, 0.92)');
    grad.addColorStop(0.54, 'rgba(20, 198, 255, 0.40)');
    grad.addColorStop(1.0, 'rgba(0, 75, 160, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  _initParticleFX() {
    this.fxGroup = new THREE.Group();
    this.fxGroup.name = 'FX_GravGunParticles';
    this.mainScene.add(this.fxGroup);

    this._particleTex = this._createGlowSpriteTexture();

    // 1. Viewmodel Muzzle Plasma Vortex (sits directly between the 4 glowing prongs!)
    this.vmVortexCount = 88;
    const vmPos = new Float32Array(this.vmVortexCount * 3);
    const vmCol = new Float32Array(this.vmVortexCount * 3);
    this.vmVortexData = [];
    for (let i = 0; i < this.vmVortexCount; i++) {
      const isDeepBlue = i % 3 === 0;
      const isWhite = i % 7 === 0;
      this.vmVortexData.push({
        phase: Math.random() * Math.PI * 2,
        speed: 3.5 + Math.random() * 6.0,
        radius: 0.015 + Math.random() * 0.068,
        zSpeed: 0.35 + Math.random() * 0.95,
        t: Math.random(),
        r: isWhite ? 0.92 : (isDeepBlue ? 0.08 : 0.16),
        g: isWhite ? 0.98 : (isDeepBlue ? 0.62 : 0.90),
        b: 1.0,
      });
    }
    const vmGeo = new THREE.BufferGeometry();
    vmGeo.setAttribute('position', new THREE.BufferAttribute(vmPos, 3));
    vmGeo.setAttribute('color', new THREE.BufferAttribute(vmCol, 3));
    this.vmVortexMat = new THREE.PointsMaterial({
      size: 0.042,
      map: this._particleTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.vmVortexPoints = new THREE.Points(vmGeo, this.vmVortexMat);
    this.vmVortexPoints.frustumCulled = false;
    this.vmVortexPoints.position.set(0.0, 0.0, -0.40);
    this.gravPivot.add(this.vmVortexPoints);

    // 2. World-Space Flowing Gravity Particle Stream + Object Orbit Field (310 particles, NO stiff line!)
    this.streamCount = 220;
    this.orbitCount = 90;
    const totalWorld = this.streamCount + this.orbitCount;
    const wPos = new Float32Array(totalWorld * 3);
    const wCol = new Float32Array(totalWorld * 3);
    this.streamData = [];
    for (let i = 0; i < this.streamCount; i++) {
      const isDeepBlue = i % 3 === 0;
      const isHot = i % 8 === 0;
      this.streamData.push({
        t: Math.random(),
        speed: 0.85 + Math.random() * 1.15,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() < 0.5 ? 1 : -1) * (2.5 + Math.random() * 4.5),
        radScale: 0.045 + Math.random() * 0.14,
        r: isHot ? 0.94 : (isDeepBlue ? 0.08 : 0.18),
        g: isHot ? 0.99 : (isDeepBlue ? 0.62 : 0.92),
        b: 1.0,
      });
    }
    this.orbitData = [];
    for (let i = 0; i < this.orbitCount; i++) {
      const isDeepBlue = i % 2 === 0;
      this.orbitData.push({
        theta: Math.random() * Math.PI * 2,
        phi: (Math.random() - 0.5) * Math.PI * 0.85,
        speed: (Math.random() < 0.5 ? 1 : -1) * (1.8 + Math.random() * 3.0),
        radMult: 0.72 + Math.random() * 0.55,
        r: isDeepBlue ? 0.10 : 0.24,
        g: isDeepBlue ? 0.68 : 0.92,
        b: 1.0,
      });
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
    wGeo.setAttribute('color', new THREE.BufferAttribute(wCol, 3));
    this.worldParticlesMat = new THREE.PointsMaterial({
      size: 0.14,
      map: this._particleTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.worldParticles = new THREE.Points(wGeo, this.worldParticlesMat);
    this.worldParticles.visible = false;
    this.worldParticles.frustumCulled = false;
    this.fxGroup.add(this.worldParticles);

    // 3. Kinetic Push / Launch Particle Burst (95 fast-moving plasma sparks!)
    this.burstCount = 95;
    const bPos = new Float32Array(this.burstCount * 3);
    const bCol = new Float32Array(this.burstCount * 3);
    this.burstData = [];
    for (let i = 0; i < this.burstCount; i++) {
      this.burstData.push({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.35,
        r: i % 2 === 0 ? 0.12 : 0.78,
        g: i % 2 === 0 ? 0.86 : 0.96,
        b: 1.0,
      });
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    bGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
    this.burstMat = new THREE.PointsMaterial({
      size: 0.16,
      map: this._particleTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.burstPoints = new THREE.Points(bGeo, this.burstMat);
    this.burstPoints.visible = false;
    this.burstPoints.frustumCulled = false;
    this.fxGroup.add(this.burstPoints);
    this.burstActive = false;

    // Virtual world-space cyan-blue glow light at held object (routed through main.js lightPool!)
    this.worldBeamLight = {
      position: new THREE.Vector3(0, -99, 0),
      color: new THREE.Color(0x18dcff),
      intensity: 0.0,
      distance: 8.5,
      decay: 1.8,
    };
  }

  _spawnPushBurst() {
    this.mainCamera.getWorldDirection(this._vFwd);
    this._vRight.set(1, 0, 0).applyQuaternion(this.mainCamera.quaternion);
    this._vUp.set(0, 1, 0).applyQuaternion(this.mainCamera.quaternion);
    this._vStart
      .copy(this.mainCamera.position)
      .addScaledVector(this._vFwd, 0.72)
      .addScaledVector(this._vRight, 0.24)
      .addScaledVector(this._vUp, -0.17);

    for (let i = 0; i < this.burstCount; i++) {
      const p = this.burstData[i];
      p.pos.copy(this._vStart);
      const spreadX = (Math.random() - 0.5) * 4.2;
      const spreadY = (Math.random() - 0.5) * 4.2;
      const fwdSpd = 6.5 + Math.random() * 9.5;
      p.vel
        .copy(this._vFwd)
        .multiplyScalar(fwdSpd)
        .addScaledVector(this._vRight, spreadX)
        .addScaledVector(this._vUp, spreadY);
      p.maxLife = 0.24 + Math.random() * 0.24;
      p.life = p.maxLife;
    }
    this.burstActive = true;
    this.burstPoints.visible = true;
  }

  _loadModel() {
    const loader = createOptimizedGLTFLoader(this.renderer);
    loader.load('./models/grav_gun.glb?v=4', (gltf) => {
      const root = gltf.scene;
      enforceTextureColorSpaces(root, 'grav_gun');
      const maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());

      root.traverse((obj) => {
        if (obj.name.startsWith('GRAV_Prong_')) {
          const isLeft = obj.name.endsWith('L');
          const isUpper = obj.name.includes('_U');
          this.prongs.push({
            obj,
            basePos: obj.position.clone(),
            baseRot: obj.rotation.clone(),
            sx: isLeft ? -1 : 1,
            sz: isUpper ? 1 : -1,
            isUpper,
          });
        } else if (obj.name.startsWith('GRAV_SlideRails_')) {
          this.slideRails.push({
            obj,
            basePos: obj.position.clone(),
          });
        } else if (obj.name.startsWith('GRAV_Capacitor_')) {
          this.capacitors.push({
            obj,
            basePos: obj.position.clone(),
            baseRot: obj.rotation.clone(),
            idx: this.capacitors.length,
          });
        } else if (obj.name === 'GRAV_Nozzle_Ring') {
          this.nozzleRing = {
            obj,
            basePos: obj.position.clone(),
          };
        } else if (obj.name === 'GRAV_Core') {
          this.coreMesh = obj;
        } else if (obj.name === 'GRAV_Muzzle') {
          this.muzzleNode = obj;
        }

        if (obj.isMesh) {
          obj.frustumCulled = false;
          obj.castShadow = false;
          obj.receiveShadow = false;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            if (m.name?.includes('Glass') || m.name?.includes('Shroud') || obj.name.includes('glass')) {
              m.transparent = true;
              m.opacity = m.name?.includes('Shroud') ? 0.28 : 0.24;
              m.roughness = 0.08;
              m.depthWrite = false;
              m.side = THREE.DoubleSide;
            }
            if (m.name?.includes('CyanEnergy') && !this.energyMats.includes(m)) {
              this.energyMats.push(m);
            }
            if (m.name?.includes('CyanCore') && !this.cyanMats.includes(m)) {
              this.cyanMats.push(m);
            }
            for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
              if (m[slot]) {
                m[slot].anisotropy = maxAniso;
                m[slot].needsUpdate = true;
              }
            }
          }
        }
      });

      this.materialUpgrader?.registerRoot(root, { allowPhysical: true, allowRoughnessVariation: false });
      // Larger, heavier, imposing MK-II viewmodel scale!
      root.scale.setScalar(1.06);
      this.gravPivot.add(root);
      this.modelRoot = root;

      // Sync muzzle particle vortex position directly to GRAV_Muzzle empty!
      if (this.muzzleNode) {
        this.vmVortexPoints.position.copy(this.muzzleNode.position).multiplyScalar(1.06);
      }
    });
  }

  giveGravGun(autoEquip = true, silentEquip = false) {
    this.hasGravGun = true;
    if (autoEquip) {
      this.setEquipped(true, silentEquip);
    } else {
      this._syncHUD();
    }
  }

  setEquipped(state, silent = false) {
    if (!this.hasGravGun) return false;
    const next = !!state;
    if (this.equipped === next) return this.equipped;
    this.equipped = next;
    if (next) {
      // Holster pistol cleanly if it was equipped!
      if (this.viewmodel.pistolEquipped) {
        this.viewmodel.pistolEquipped = false;
        this.viewmodel.adsHeld = false;
        this.viewmodel.isReloading = false;
      }
      if (!silent) this.audio.playGunEquip();
    } else {
      this.releaseHeld(false);
    }
    this._syncHUD();
    return this.equipped;
  }

  toggleEquip() {
    if (!this.hasGravGun) return false;
    return this.setEquipped(!this.equipped);
  }

  onMouseDelta(dx, dy) {
    if (!this.equipped) return;
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00016, -0.028, 0.028);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00016, -0.022, 0.022);
  }

  onWheel(deltaY) {
    if (!this.equipped || !this.heldEntry) return false;
    const isHalf = this._isHalfContainer(this.heldEntry);
    const minD = isHalf ? 2.15 : 1.35;
    const maxD = isHalf ? 4.8 : 3.6;
    this.holdDist = THREE.MathUtils.clamp(this.holdDist - Math.sign(deltaY) * 0.22, minD, maxD);
    return true;
  }

  _isHalfContainer(entry) {
    if (entry?.meta?.isWorkerRobot) return false;
    return !!(entry?.obj?.name?.startsWith('CHALL_HalfCont_') || entry?.meta?.gravLiftable);
  }

  _isHeavyPushable(entry) {
    if (entry?.meta?.isWorkerRobot) return false;
    const n = entry?.obj?.name || '';
    return n.startsWith('CHALL_Cont_') || !!entry?.meta?.gravPushable || (entry?.meta?.weight >= 60 && !entry?.meta?.deviceType);
  }

  _isGravLiftable(entry) {
    if (!entry || entry.inInventory || !entry.obj?.visible) return false;
    if (entry.meta?.isWorkerRobot) {
      return entry.robotController ? entry.robotController.canBeGrabbed() : true;
    }
    if (this._isHalfContainer(entry)) return true;
    // Also allow lifting movable bunker props (ITEM_* with liftable: true)
    if (entry.meta?.liftable && !entry.meta?.deviceType) return true;
    return false;
  }

  _raycastGravTarget(interaction) {
    if (!interaction || !interaction.interactables.length) return null;
    this.raycaster.setFromCamera({ x: 0, y: 0 }, this.mainCamera);
    const targets = [];
    for (const e of interaction.interactables) {
      if (!e.inInventory && e.obj && e.obj.visible) {
        targets.push(e.obj);
      }
    }
    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length === 0) return null;

    // Walk up from hit mesh to find owning interactable entry
    let cur = hits[0].object;
    while (cur) {
      const found = interaction.byMesh.get(cur) || interaction.interactables.find((e) => e.obj === cur);
      if (found) return { entry: found, hit: hits[0] };
      cur = cur.parent;
    }
    return null;
  }

  _ensureDynamicBody(entry, isHalfCont, isHeavyPush) {
    let body = this.dynamicBodies.find((b) => b.entry === entry);
    if (!body) {
      const box = new THREE.Box3().setFromObject(entry.obj);
      const halfH = Math.max(0.08, (box.max.y - box.min.y) * 0.5);
      // Record vertical offset between obj.position.y and box.min.y so it rests accurately on the floor!
      const bottomOffset = entry.obj.position.y - box.min.y;
      body = {
        entry,
        vel: new THREE.Vector3(),
        isHalfCont,
        isHeavyPush,
        halfH,
        bottomOffset: Math.max(0.02, bottomOffset),
        grounded: true,
        hadAirTime: false,
      };
      this.dynamicBodies.push(body);
    }
    return body;
  }

  /** LMB: Lift compatible object (Half-Container or liftable prop) OR release currently held object */
  pressPrimary(interaction) {
    if (!this.equipped) return;

    // 1. Already holding -> gently release (drops with gravity!)
    if (this.heldEntry) {
      this.releaseHeld(false);
      return;
    }

    // 2. Raycast for grav-compatible target
    const res = this._raycastGravTarget(interaction);
    if (!res) {
      this.audio.playGravGun('reject');
      this.rejectFlash = 0.22;
      return;
    }

    const { entry, hit } = res;

    // 3. Liftable Half-Container or Movable Prop!
    if (this._isGravLiftable(entry)) {
      this.heldEntry = entry;
      const isHalf = this._isHalfContainer(entry);
      this.holdDist = isHalf
        ? THREE.MathUtils.clamp(hit.distance, 2.35, 3.6)
        : THREE.MathUtils.clamp(hit.distance, 1.45, 2.5);
      const body = this._ensureDynamicBody(entry, isHalf, false);
      body.vel.set(0, 0, 0);
      body.grounded = false;
      body.hadAirTime = true;
      // Stop interaction.js from fighting over gravity on this entry
      entry.falling = false;
      entry.vel?.set(0, 0, 0);

      this.recoilZ = 0.042;
      this.recoilPitch = 0.05;
      this.grabSnap = 1.0;
      this._hasLagMid = false;
      this.audio.playGravGun('grab');
      entry.robotController?.onGravGrab();
      this._syncHUD();
      return;
    }

    // 4. Heavy Container / Heavy Object -> TOO HEAVY for LMB lift, hint RMB push!
    if (this._isHeavyPushable(entry)) {
      this.audio.playGravGun('reject');
      this.rejectFlash = 0.35;
      this.recoilZ = 0.02;
      this.player.triggerStrainShake(0.015, 0.18);
      this.ui.showToast(`${entry.meta.label} (${Math.round(entry.meta.weight)} kg) — Zu schwer zum Heben! [RMB] zum Schubsen`, true);
      return;
    }

    // 5. Non-grav object (doors, walls, computer, etc.)
    this.audio.playGravGun('reject');
    this.rejectFlash = 0.22;
  }

  /** RMB: Launch held object OR kinetic shove heavy containers! */
  pressSecondary(interaction) {
    if (!this.equipped) return;

    // 1. Holding an object -> Kinetic Launch forward!
    if (this.heldEntry) {
      this.releaseHeld(true);
      return;
    }

    // 2. Raycast for pushable target (Heavy Containers, Half-Containers, or Props!)
    const res = this._raycastGravTarget(interaction);
    if (!res) {
      this.audio.playGravGun('reject');
      this.rejectFlash = 0.20;
      return;
    }

    const { entry } = res;
    const isHalf = this._isHalfContainer(entry);
    const isHeavy = this._isHeavyPushable(entry);
    const isProp = this._isGravLiftable(entry) && !isHalf;

    if (!isHalf && !isHeavy && !isProp) {
      this.audio.playGravGun('reject');
      this.rejectFlash = 0.22;
      return;
    }

    this.mainCamera.getWorldDirection(this._vFwd);
    this.recoilZ = 0.085;
    this.recoilPitch = 0.10;
    this.grabSnap = 1.35;
    this.pushFlash = 0.28;
    this.audio.playGravGun('push');
    this.player.triggerStrainShake(0.024, 0.18);

    // Emit kinetic plasma particle burst right from the muzzle!
    this._spawnPushBurst();

    const objName = entry.obj?.name || '';
    const isBatchedStatic = objName.startsWith('CHALL_Cont_BATCH_');

    if (isHeavy && !isHalf) {
      if (!isBatchedStatic && objName.startsWith('CHALL_Cont_')) {
        // Physically slide standalone 2,850 kg ground container across the wet Floor -3 floor!
        const body = this._ensureDynamicBody(entry, false, true);
        const horiz = new THREE.Vector3(this._vFwd.x, 0, this._vFwd.z);
        if (horiz.lengthSq() > 0.001) horiz.normalize();
        body.vel.addScaledVector(horiz, 4.4);
        body.grounded = true;
        this.audio.playContainerFall(0.65);
        this.ui.showToast('SCHWERER CONTAINER VERSCHOBEN (KINETISCHER IMPULS)');
      } else {
        // Fixed/stacked heavy container or bolted heavy furniture: heavy metallic shudder!
        this.audio.playContainerFall(0.45);
        this.ui.showToast('KINETISCHER IMPULS — MASSIVES OBJEKT VERANKERT');
      }
      return;
    }

    // Half-container or prop / robot kinetic shove!
    const body = this._ensureDynamicBody(entry, isHalf, false);
    const speed = isHalf ? 6.8 : 9.5;
    body.vel.copy(this._vFwd).multiplyScalar(speed);
    body.vel.y = Math.max(1.4, this._vFwd.y * speed + (isHalf ? 1.8 : 2.6));
    body.grounded = false;
    body.hadAirTime = true;
    entry.falling = false;
    entry.robotController?.onGravRelease(true);
  }

  releaseHeld(launch = false) {
    if (!this.heldEntry) return;
    const entry = this.heldEntry;
    const isHalf = this._isHalfContainer(entry);
    const body = this._ensureDynamicBody(entry, isHalf, false);

    if (launch) {
      this.mainCamera.getWorldDirection(this._vFwd);
      const speed = isHalf ? 7.8 : 11.0;
      body.vel.copy(this._vFwd).multiplyScalar(speed);
      body.vel.y += isHalf ? 1.6 : 2.2;
      this.recoilZ = 0.082;
      this.recoilPitch = 0.095;
      this.grabSnap = 1.3;
      this.pushFlash = 0.28;
      this.audio.playGravGun('push');
      this.player.triggerStrainShake(0.022, 0.16);
      this._spawnPushBurst();
    } else {
      // Gentle drop straight down
      body.vel.multiplyScalar(0.25);
      this.audio.playGravGun('release');
    }
    body.grounded = false;
    body.hadAirTime = true;
    this.heldEntry = null;
    entry.robotController?.onGravRelease(launch);
    this._syncHUD();
  }

  _getFloorYForObject(pos) {
    if (pos.y <= -4.5) return -7.68; // Floor -3 Container Hall
    return 0.0; // Upper Bunker / Corridor / Floor -2
  }

  rotateHeldPrism() {
    if (!this.equipped || !this.heldEntry) return false;
    this.heldYawOffset = (this.heldYawOffset + Math.PI * 0.25) % (Math.PI * 2);
    this.audio?.playComputerClick?.();
    return true;
  }

  _clampPositionToBunker(pos, isHalfCont, isHeavyPush) {
    const pad = isHeavyPush ? 1.65 : (isHalfCont ? 0.65 : 0.28);
    if (pos.y <= -1.0 && pos.x > 26.0) {
      // Sector 4 bounds (Tunnel + Main Complex + South Clinical Lab Test Wing Z=-88..+12!)
      pos.x = THREE.MathUtils.clamp(pos.x, 26.1, 127.0 - pad);
      pos.z = THREE.MathUtils.clamp(pos.z, -87.6 + pad, 11.8 - pad);
      pos.y = THREE.MathUtils.clamp(pos.y, -7.68, -0.8);
      return;
    }
    if (pos.y <= -4.5) {
      // Floor -3 Hangar walkable bounds (X: 10.65..26.15, Z: -63.0..-6.0)
      pos.x = THREE.MathUtils.clamp(pos.x, 10.65 + pad, 26.15 - pad);
      pos.z = THREE.MathUtils.clamp(pos.z, -63.0 + pad, -6.0 - pad);
      pos.y = THREE.MathUtils.clamp(pos.y, -7.68, 6.2);
    } else {
      // Upper bunker bounds (keep inside room/corridor/hall2)
      pos.x = THREE.MathUtils.clamp(pos.x, -3.9 + pad, 24.3 - pad);
      if (pos.x < 4.0) {
        pos.z = THREE.MathUtils.clamp(pos.z, -4.7 + pad, 4.7 - pad);
      } else if (pos.x < 12.2) {
        pos.z = THREE.MathUtils.clamp(pos.z, -1.75 + pad, 1.25 - pad);
      } else {
        pos.z = THREE.MathUtils.clamp(pos.z, -2.45 + pad, 1.98 - pad);
      }
      pos.y = THREE.MathUtils.clamp(pos.y, 0.0, 2.85);
    }
  }

  _syncHUD() {
    if (!this.equipped) {
      // Hand HUD back to pistol viewmodel cleanly
      this.viewmodel._syncAmmoUI();
      return;
    }
    const status = this.heldEntry
      ? `HÄLT (${Math.round(this.heldEntry.meta?.weight || 0)} KG)`
      : 'GRAV-BEREIT';
    this.ui.setGravGunHUD?.({
      visible: this.hasGravGun,
      equipped: this.equipped,
      status,
      holding: !!this.heldEntry,
      weightKg: this.heldEntry ? Math.round(this.heldEntry.meta?.weight || 0) : null,
    });
  }

  update(dt, { active = true, isMoving = false, moveSpeed = 0 } = {}) {
    this.time += dt;

    // 1. Equip blend & visibility
    const targetEquip = (this.equipped && active) ? 1.0 : 0.0;
    this.equipBlend = THREE.MathUtils.lerp(this.equipBlend, targetEquip, 1 - Math.exp(-10.0 * dt));
    this.gravPivot.visible = this.equipBlend > 0.02;

    if (!active && this.heldEntry) {
      this.releaseHeld(false);
    }

    // 2. Animate bulky GX-91 MK-II Grav-Gun viewmodel (positioned boldly on lower-right foreground!)
    this.recoilZ = THREE.MathUtils.lerp(this.recoilZ, 0, 1 - Math.exp(-13.0 * dt));
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, 1 - Math.exp(-11.0 * dt));
    this.grabSnap = THREE.MathUtils.lerp(this.grabSnap, 0, 1 - Math.exp(-9.5 * dt));
    this.holdEnergy = THREE.MathUtils.lerp(this.holdEnergy, this.heldEntry ? 1.0 : 0.0, 1 - Math.exp(-8.5 * dt));
    this.pushFlash = Math.max(0, this.pushFlash - dt);
    this.rejectFlash = Math.max(0, this.rejectFlash - dt);
    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, 1 - Math.exp(-9.0 * dt));
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, 1 - Math.exp(-9.0 * dt));

    if (this.gravPivot.visible) {
      const bob = isMoving ? Math.sin(this.time * (moveSpeed > 3.5 ? 11.0 : 8.5)) * 0.008 : 0;
      const bobX = isMoving ? Math.cos(this.time * (moveSpeed > 3.5 ? 5.5 : 4.25)) * 0.006 : 0;
      const idleBreath = Math.sin(this.time * 1.8) * 0.003;
      const holdVib = this.heldEntry ? (Math.sin(this.time * 42.0) * 0.0024) : 0;
      const raiseDrop = (1.0 - this.equipBlend) * -0.28;

      this.gravPivot.position.set(
        0.27 + this.swayX + bobX + holdVib,
        -0.23 + this.swayY + bob + idleBreath + raiseDrop,
        -0.46 + this.recoilZ
      );
      this.gravPivot.rotation.set(
        0.045 + this.recoilPitch - (1.0 - this.equipBlend) * 0.35,
        0.14 + this.swayX * 1.4,
        -0.025 - this.swayX * 0.8 + holdVib * 2.0
      );

      // Rhythmic electromagnetic pulse waves when lifting/holding objects!
      const pulsePhase = this.time * 7.8;
      const snapWaveA = Math.pow(0.5 + 0.5 * Math.sin(pulsePhase), 3.0);
      const snapWaveB = Math.pow(0.5 + 0.5 * Math.sin(pulsePhase + Math.PI), 3.0);
      const fastPiston = Math.pow(0.5 + 0.5 * Math.sin(pulsePhase * 2.0), 2.0);
      const activePulse = this.holdEnergy;
      const kickPulse = Math.min(1.4, this.grabSnap + (this.pushFlash > 0 ? 0.95 : 0));

      // A. Animate 4 split dual-blade emitter prongs: flare open + snap forward/back in alternating pulses!
      const targetProng = this.pushFlash > 0 ? 0.22 : (this.heldEntry ? 0.13 : 0.0);
      this.prongOpen = THREE.MathUtils.lerp(this.prongOpen, targetProng, 1 - Math.exp(-13.0 * dt));
      for (const p of this.prongs) {
        const wave = p.isUpper ? snapWaveA : snapWaveB;
        const slideFwd = (wave * 0.034 * activePulse) + (kickPulse * 0.026);
        const flareOut = this.prongOpen + (wave * 0.045 * activePulse);
        // Three.js -Z is barrel forward!
        p.obj.position.set(
          p.basePos.x + p.sx * flareOut * 0.08,
          p.basePos.y + p.sz * flareOut * 0.06,
          p.basePos.z - slideFwd
        );
        p.obj.rotation.set(
          p.baseRot.x + p.sz * flareOut * 0.65,
          p.baseRot.y - p.sx * flareOut * 0.85,
          p.baseRot.z
        );
      }

      // B. Reciprocating Side Heat-Sink Rails (strong hydraulic pulse forward & back along barrel!)
      const railStroke = (snapWaveA * 0.036 * activePulse) - (kickPulse * 0.024);
      for (const r of this.slideRails) {
        r.obj.position.set(
          r.basePos.x,
          r.basePos.y,
          r.basePos.z - railStroke
        );
      }

      // C. Crimson Octagonal Central Emitter Nozzle (rapid electromagnetic piston pump!)
      if (this.nozzleRing) {
        const nozStroke = (fastPiston * 0.028 * activePulse) + (kickPulse * 0.024);
        this.nozzleRing.obj.position.set(
          this.nozzleRing.basePos.x,
          this.nozzleRing.basePos.y,
          this.nozzleRing.basePos.z - nozStroke
        );
      }

      // D. Twin Top Crimson Capacitor Dials (counter-oscillate & pump vertically on each pulse!)
      for (const c of this.capacitors) {
        const dir = c.idx % 2 === 0 ? 1 : -1;
        const capPump = (c.idx % 2 === 0 ? snapWaveA : snapWaveB) * 0.008 * activePulse;
        c.obj.position.set(
          c.basePos.x,
          c.basePos.y + capPump,
          c.basePos.z
        );
        c.obj.rotation.y = c.baseRot.y + dir * (this.time * (0.4 + activePulse * 4.5));
      }

      // E. Spinning & pulsing inner energy core + dynamic violet/cyan material glow!
      if (this.coreMesh) {
        this.coreMesh.rotation.z = this.time * (1.2 + activePulse * 7.5);
        const coreScale = 1.0 + (snapWaveA * 0.14 * activePulse) + (kickPulse * 0.16);
        this.coreMesh.scale.setScalar(coreScale);
      }

      const vIntensity = this.rejectFlash > 0
        ? 6.5
        : (this.pushFlash > 0 ? 9.5 : (2.8 + activePulse * (3.2 + snapWaveA * 2.8)));
      const cIntensity = this.rejectFlash > 0
        ? 7.0
        : (this.pushFlash > 0 ? 11.0 : (3.6 + activePulse * (3.4 + fastPiston * 2.6)));
      for (const m of this.energyMats) {
        if (m.emissive) {
          m.emissive.setHex(this.rejectFlash > 0 ? 0xff6622 : 0x0ad9ff);
          m.emissiveIntensity = vIntensity;
        }
      }
      for (const m of this.cyanMats) {
        if (m.emissive) {
          m.emissive.setHex(this.rejectFlash > 0 ? 0xff8833 : 0x22ecff);
          m.emissiveIntensity = cIntensity;
        }
      }

      this.vmCoreLight.intensity = this.equipBlend * (this.pushFlash > 0 ? 2.8 : (0.75 + activePulse * (1.25 + snapWaveA * 0.85)));
      this.vmCoreLight.color.setHex(this.rejectFlash > 0 ? 0xff7722 : (snapWaveA > 0.65 && activePulse > 0.3 ? 0x80f6ff : 0x18dcff));

      // F. Update Viewmodel Muzzle Plasma Vortex Particles (sits directly between the 4 prongs!)
      const vmPosAttr = this.vmVortexPoints.geometry.getAttribute('position');
      const vmColAttr = this.vmVortexPoints.geometry.getAttribute('color');
      const vmPosArr = vmPosAttr.array;
      const vmColArr = vmColAttr.array;
      const vortexPower = Math.max(0.24, activePulse, this.pushFlash > 0 ? 1.4 : 0);
      this.vmVortexMat.size = 0.026 + activePulse * 0.024 + (this.pushFlash > 0 ? 0.025 : 0);
      this.vmVortexMat.opacity = this.equipBlend * (0.45 + activePulse * 0.55);

      for (let i = 0; i < this.vmVortexCount; i++) {
        const p = this.vmVortexData[i];
        p.t += dt * p.zSpeed * (0.45 + vortexPower * 1.9);
        if (p.t > 1.0) p.t -= 1.0;

        const ang = p.phase + this.time * p.speed * (0.4 + vortexPower * 1.5);
        // Funnel tapers tightly between the 4 claws then fans forward on hold/pulse!
        const rad = p.radius * (0.45 + vortexPower * 0.75) * (1.0 - p.t * 0.45 + snapWaveA * 0.25 * activePulse);
        const zOff = -p.t * (0.08 + activePulse * 0.28 + kickPulse * 0.14);

        const idx3 = i * 3;
        vmPosArr[idx3] = Math.cos(ang) * rad;
        vmPosArr[idx3 + 1] = Math.sin(ang) * rad;
        vmPosArr[idx3 + 2] = zOff;

        const fade = Math.sin(p.t * Math.PI) * (0.38 + vortexPower * 0.62);
        if (this.rejectFlash > 0) {
          vmColArr[idx3] = 1.0 * fade;
          vmColArr[idx3 + 1] = 0.42 * fade;
          vmColArr[idx3 + 2] = 0.12 * fade;
        } else {
          vmColArr[idx3] = p.r * fade;
          vmColArr[idx3 + 1] = p.g * fade;
          vmColArr[idx3 + 2] = p.b * fade;
        }
      }
      vmPosAttr.needsUpdate = true;
      vmColAttr.needsUpdate = true;
    } else {
      this.vmCoreLight.intensity = 0;
    }

    // 3. Update Held Object Magnetic Tether & 3D Cyan Energy Beam
    if (this.heldEntry && this.equipped) {
      const entry = this.heldEntry;
      const isHalf = this._isHalfContainer(entry);
      const body = this._ensureDynamicBody(entry, isHalf, false);

      this.mainCamera.getWorldDirection(this._vFwd);
      this._vRight.set(1, 0, 0).applyQuaternion(this.mainCamera.quaternion);
      this._vUp.set(0, 1, 0).applyQuaternion(this.mainCamera.quaternion);

      // Desired hover point in front of camera
      this._vTarget.copy(this.mainCamera.position).addScaledVector(this._vFwd, this.holdDist);
      if (entry.meta?.isWorkerRobot) {
        // Robot origin is at wheels (bottom), so shift down 0.52m to hold his torso/face centered in view!
        this._vTarget.y -= 0.52;
      }
      const curBottom = this._vTarget.y - body.bottomOffset;
      const floorY = (this.sector4 && this._vTarget.x > 26.0 && this._vTarget.y <= -1.0)
        ? this.sector4.getFloorHeight(this._vTarget.x, this._vTarget.z, curBottom)
        : ((this.containerPhysics && this._vTarget.x <= 26.8 && this._vTarget.y <= -4.0 && this._vTarget.z <= -5.85)
          ? this.containerPhysics.getSupportHeight(this._vTarget.x, this._vTarget.z, curBottom, isHalf ? 0.65 : 0.25, entry.obj)
          : this._getFloorYForObject(this._vTarget));
      const minHoverY = floorY + body.bottomOffset + (isHalf ? 0.10 : 0.10);
      if (this._vTarget.y < minHoverY) this._vTarget.y = minHoverY;
      this._clampPositionToBunker(this._vTarget, isHalf, false);
      if (entry.meta?.isWorkerRobot) {
        // Keep the Worker Robot strictly on the upper bunker floor (Start Room / Corridor / Hall 2)!
        const minX = this.player?.vaultDoorOpen ? -3.4 : 4.45;
        const maxX = this.player?.vaultDoor2Open ? 16.0 : 11.45;
        this._vTarget.x = THREE.MathUtils.clamp(this._vTarget.x, minX, maxX);
        if (this._vTarget.x < 4.0) {
          this._vTarget.z = THREE.MathUtils.clamp(this._vTarget.z, -4.15, 4.15);
        } else if (this._vTarget.x < 12.2) {
          this._vTarget.z = THREE.MathUtils.clamp(this._vTarget.z, -1.35, 0.40);
        } else {
          this._vTarget.z = THREE.MathUtils.clamp(this._vTarget.z, -2.0, 1.35);
        }
        this._vTarget.y = Math.max(0.05, Math.min(2.15, this._vTarget.y));
      }

      // Auto-align Half-Container parallel to Open Big Container walls when entering/inside it!
      let targetYaw = this.player.yaw;
      let alignedInOpenCont = false;
      if (isHalf && this.containerPhysics && this._vTarget.x <= 26.8 && this._vTarget.y <= -4.0 && this._vTarget.z <= -5.85) {
        const ocRot = this.containerPhysics.getOpenContainerAlignment(this._vTarget.x, this._vTarget.z);
        if (ocRot !== null) {
          targetYaw = ocRot;
          alignedInOpenCont = true;
        }
      }

      // Resolve target cleanly against Big Container walls & other Half-Containers (Container Hall ONLY!)
      const carryRadius = isHalf ? (alignedInOpenCont ? 0.78 : 0.84) : 0.28;
      if (this.containerPhysics && this._vTarget.x <= 26.8 && this._vTarget.y <= -4.0 && this._vTarget.z <= -5.85) {
        const res = this.containerPhysics.resolveHorizontal(
          this._vTarget.x,
          this._vTarget.z,
          this._vTarget.y - body.bottomOffset,
          body.halfH * 2.0,
          carryRadius,
          entry.obj
        );
        this._vTarget.x = res.x;
        this._vTarget.z = res.z;
      }

      // Silky-smooth magnetic spring tracking (no overshoot / jitter!)
      const trackSpeed = isHalf ? 9.5 : 13.5;
      const alpha = 1 - Math.exp(-trackSpeed * dt);
      const prevPos = this._vEnd.copy(entry.obj.position);
      entry.obj.position.lerp(this._vTarget, alpha);

      // Enforce clean wall clearance AFTER lerp too so object never clips through walls while sliding!
      if (this.containerPhysics && entry.obj.position.y <= -4.0 && entry.obj.position.z <= -5.85 && entry.obj.position.x <= 26.8) {
        const res2 = this.containerPhysics.resolveHorizontal(
          entry.obj.position.x,
          entry.obj.position.z,
          entry.obj.position.y - body.bottomOffset,
          body.halfH * 2.0,
          carryRadius,
          entry.obj
        );
        entry.obj.position.x = res2.x;
        entry.obj.position.z = res2.z;
      }

      // Sector 4 Walls & Blue Energy Barrier (works on ground floor AND upper galleries!)
      if (this._blueBarrierToastCd > 0) this._blueBarrierToastCd -= dt;
      if (this.sector4 && entry.obj.position.x > 25.5 && entry.obj.position.y <= -1.0) {
        const objRad = entry.meta?.halfSize || (isHalf ? 0.65 : 0.35);
        const resS4 = this.sector4.resolveHorizontal(
          entry.obj.position.x,
          entry.obj.position.z,
          entry.obj.position.y - body.bottomOffset,
          body.halfH * 2.0,
          objRad,
          false
        );
        entry.obj.position.x = resS4.x;
        entry.obj.position.z = resS4.z;
        if (resS4.hitBlueBarrier && this._blueBarrierToastCd <= 0) {
          this._blueBarrierToastCd = 1.6;
          this.audio.playGravGun('reject');
          this.ui.showToast('BLAUES KRAFTFELD — OBJEKTE BLOCKIERT! (Nutze das orange Feld zum Werfen)', true);
        }
      }

      // Smooth damped release velocity (low-pass filtered so micro-jitter never launches on release!)
      if (dt > 0.001) {
        const instVx = THREE.MathUtils.clamp((entry.obj.position.x - prevPos.x) / dt, -5.0, 5.0);
        const instVy = THREE.MathUtils.clamp((entry.obj.position.y - prevPos.y) / dt, -5.0, 5.0);
        const instVz = THREE.MathUtils.clamp((entry.obj.position.z - prevPos.z) / dt, -5.0, 5.0);
        body.vel.x = THREE.MathUtils.lerp(body.vel.x, instVx, 0.35);
        body.vel.y = THREE.MathUtils.lerp(body.vel.y, instVy, 0.35);
        body.vel.z = THREE.MathUtils.lerp(body.vel.z, instVz, 0.35);
      }

      // Smoothly orient half-container / Prism Cube (snap to 45 deg increments + [R] offset for Prism Cubes!)
      if (isHalf) {
        const rawTarget = entry.meta?.isPrismCube
          ? (Math.round((targetYaw + this.heldYawOffset) / (Math.PI * 0.25)) * (Math.PI * 0.25))
          : (targetYaw + this.heldYawOffset);
        const curYaw = entry.obj.rotation.y;
        const diff = Math.atan2(Math.sin(rawTarget - curYaw), Math.cos(rawTarget - curYaw));
        entry.obj.rotation.y = curYaw + diff * (1 - Math.exp(-(alignedInOpenCont || entry.meta?.isPrismCube ? 12.0 : 5.0) * dt));
      }

      // Update 3D Flowing Energy Particle Stream & Object Containment Orbit Field (NO stiff blue line!)
      this._vStart
        .copy(this.mainCamera.position)
        .addScaledVector(this._vFwd, 0.72)
        .addScaledVector(this._vRight, 0.24)
        .addScaledVector(this._vUp, -0.17);

      this._box.setFromObject(entry.obj);
      this._box.getCenter(this._vEnd);
      const objRadius = Math.max(0.28, this._box.getSize(this._vDiff).length() * 0.34);

      // Dynamic lagged quadratic Bezier control point so the particle ribbon curves organically as you turn!
      this._vMid.addVectors(this._vStart, this._vEnd).multiplyScalar(0.5);
      if (!this._hasLagMid) {
        this._vLagMid.copy(this._vMid);
        this._hasLagMid = true;
      } else {
        this._vLagMid.lerp(this._vMid, 1 - Math.exp(-9.5 * dt));
      }
      this._vCtrl.copy(this._vLagMid);

      // Build orthonormal basis perpendicular to beam direction for helical particle swirl
      this._vDiff.subVectors(this._vEnd, this._vStart).normalize();
      if (Math.abs(this._vDiff.y) < 0.92) {
        this._vOrthoA.crossVectors(this._vDiff, this._upAxis).normalize();
      } else {
        this._vOrthoA.set(1, 0, 0).cross(this._vDiff).normalize();
      }
      this._vOrthoB.crossVectors(this._vDiff, this._vOrthoA).normalize();

      const wPosAttr = this.worldParticles.geometry.getAttribute('position');
      const wColAttr = this.worldParticles.geometry.getAttribute('color');
      const wPosArr = wPosAttr.array;
      const wColArr = wColAttr.array;
      const pulseBoost = 0.8 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(this.time * 7.8), 2.0);

      // 1) Flowing helical particle stream along curved Bezier path (muzzle -> held object)
      for (let i = 0; i < this.streamCount; i++) {
        const p = this.streamData[i];
        p.t += dt * p.speed * (0.85 + pulseBoost * 0.45);
        if (p.t > 1.0) p.t -= 1.0;

        const t = p.t;
        const omt = 1.0 - t;
        // Quadratic Bezier point B(t) = (1-t)^2 * P0 + 2(1-t)t * P1 + t^2 * P2
        const bx = omt * omt * this._vStart.x + 2 * omt * t * this._vCtrl.x + t * t * this._vEnd.x;
        const by = omt * omt * this._vStart.y + 2 * omt * t * this._vCtrl.y + t * t * this._vEnd.y;
        const bz = omt * omt * this._vStart.z + 2 * omt * t * this._vCtrl.z + t * t * this._vEnd.z;

        const ang = p.angle + this.time * p.spin + t * 5.2;
        // Stream starts focused at muzzle, blooms gracefully toward held object!
        const spread = p.radScale * (0.35 + t * 1.65) * (0.85 + Math.sin(t * Math.PI) * 0.55) * pulseBoost;
        const ca = Math.cos(ang) * spread;
        const sa = Math.sin(ang) * spread;

        const idx3 = i * 3;
        wPosArr[idx3] = bx + this._vOrthoA.x * ca + this._vOrthoB.x * sa;
        wPosArr[idx3 + 1] = by + this._vOrthoA.y * ca + this._vOrthoB.y * sa;
        wPosArr[idx3 + 2] = bz + this._vOrthoA.z * ca + this._vOrthoB.z * sa;

        const alpha = Math.sin(t * Math.PI) * 0.95;
        wColArr[idx3] = p.r * alpha;
        wColArr[idx3 + 1] = p.g * alpha;
        wColArr[idx3 + 2] = p.b * alpha;
      }

      // 2) Swirling 3D orbital containment field particles around the held object
      for (let i = 0; i < this.orbitCount; i++) {
        const o = this.orbitData[i];
        o.theta += dt * o.speed;
        const r = objRadius * o.radMult * (0.92 + Math.sin(this.time * 6.0 + i) * 0.08);
        const cp = Math.cos(o.phi + Math.sin(this.time * 2.2 + i) * 0.25);
        const sp = Math.sin(o.phi + Math.sin(this.time * 2.2 + i) * 0.25);

        const idx3 = (this.streamCount + i) * 3;
        wPosArr[idx3] = this._vEnd.x + Math.cos(o.theta) * cp * r;
        wPosArr[idx3 + 1] = this._vEnd.y + sp * r;
        wPosArr[idx3 + 2] = this._vEnd.z + Math.sin(o.theta) * cp * r;

        const shimmer = 0.55 + 0.45 * Math.sin(this.time * 10.0 + i * 1.7);
        wColArr[idx3] = o.r * shimmer;
        wColArr[idx3 + 1] = o.g * shimmer;
        wColArr[idx3 + 2] = o.b * shimmer;
      }

      wPosAttr.needsUpdate = true;
      wColAttr.needsUpdate = true;
      this.worldParticles.visible = true;
      this.worldParticlesMat.size = (isHalf ? 0.16 : 0.115) * (0.92 + pulseBoost * 0.14);

      this.worldBeamLight.position.copy(this._vEnd);
      this.worldBeamLight.intensity = 3.4 * pulseBoost;
      this.worldBeamLight.color.setHex(pulseBoost > 1.08 ? 0x70f4ff : 0x18dcff);
    } else {
      this.worldParticles.visible = false;
      this._hasLagMid = false;
      this.worldBeamLight.intensity = 0;
    }

    // 4. Animate RMB kinetic plasma burst particles
    if (this.burstActive) {
      const bPosAttr = this.burstPoints.geometry.getAttribute('position');
      const bColAttr = this.burstPoints.geometry.getAttribute('color');
      const bPosArr = bPosAttr.array;
      const bColArr = bColAttr.array;
      const drag = Math.exp(-4.8 * dt);
      let anyAlive = false;

      for (let i = 0; i < this.burstCount; i++) {
        const p = this.burstData[i];
        const idx3 = i * 3;
        if (p.life > 0) {
          p.life -= dt;
          p.pos.addScaledVector(p.vel, dt);
          p.vel.multiplyScalar(drag);
          const frac = Math.max(0, p.life / p.maxLife);
          bPosArr[idx3] = p.pos.x;
          bPosArr[idx3 + 1] = p.pos.y;
          bPosArr[idx3 + 2] = p.pos.z;
          bColArr[idx3] = p.r * frac;
          bColArr[idx3 + 1] = p.g * frac;
          bColArr[idx3 + 2] = p.b * frac;
          if (p.life > 0) anyAlive = true;
        } else {
          bColArr[idx3] = 0;
          bColArr[idx3 + 1] = 0;
          bColArr[idx3 + 2] = 0;
        }
      }
      bPosAttr.needsUpdate = true;
      bColAttr.needsUpdate = true;
      if (!anyAlive) {
        this.burstActive = false;
        this.burstPoints.visible = false;
      }
    }

    // 5. Simulate Released Half-Containers, Props & Shoved Heavy Containers!
    for (let i = this.dynamicBodies.length - 1; i >= 0; i--) {
      const b = this.dynamicBodies[i];
      if (b.entry === this.heldEntry) continue;
      const obj = b.entry.obj;
      if (!obj || !obj.visible || b.entry.inInventory) {
        this.dynamicBodies.splice(i, 1);
        continue;
      }

      if (b.isHeavyPush) {
        // Massive 2,850 kg container slides across wet concrete with heavy friction
        obj.position.x += b.vel.x * dt;
        obj.position.z += b.vel.z * dt;
        this._clampPositionToBunker(obj.position, false, true);
        // #15: heavy containers stay anchored - they may only budge a little around their
        // original spot and can never slide out of their mounting / into walkways.
        if (!obj.userData._anchorPos) obj.userData._anchorPos = obj.position.clone().addScaledVector(b.vel, -dt);
        const ax = obj.userData._anchorPos.x;
        const az = obj.userData._anchorPos.z;
        const maxTravel = 0.55;
        const ddx = obj.position.x - ax;
        const ddz = obj.position.z - az;
        const dist = Math.hypot(ddx, ddz);
        if (dist > maxTravel) {
          obj.position.x = ax + (ddx / dist) * maxTravel;
          obj.position.z = az + (ddz / dist) * maxTravel;
          b.vel.x *= 0.2;
          b.vel.z *= 0.2;
        }
        const fric = Math.exp(-5.8 * dt);
        b.vel.x *= fric;
        b.vel.z *= fric;
        if (b.vel.lengthSq() < 0.002) {
          b.vel.set(0, 0, 0);
          this.dynamicBodies.splice(i, 1);
        }
        continue;
      }

      // Gravity for Half-Containers & Props
      const gravity = b.isHalfCont ? 14.8 : 12.2;
      b.vel.y -= gravity * dt;
      obj.position.addScaledVector(b.vel, dt);

      this._clampPositionToBunker(obj.position, b.isHalfCont, false);
      if (b.entry.meta?.isWorkerRobot) {
        // Keep the Worker Robot strictly on the upper bunker floor even when thrown!
        const minX = this.player?.vaultDoorOpen ? -3.4 : 4.45;
        const maxX = this.player?.vaultDoor2Open ? 16.0 : 11.45;
        obj.position.x = THREE.MathUtils.clamp(obj.position.x, minX, maxX);
        if (obj.position.x < 4.0) {
          obj.position.z = THREE.MathUtils.clamp(obj.position.z, -4.15, 4.15);
        } else if (obj.position.x < 12.2) {
          obj.position.z = THREE.MathUtils.clamp(obj.position.z, -1.35, 0.40);
        } else {
          obj.position.z = THREE.MathUtils.clamp(obj.position.z, -2.0, 1.35);
        }
        obj.position.y = Math.max(0.0, Math.min(2.35, obj.position.y));
      }

      // Resolve horizontal collisions against Big Containers & other Half-Containers (zero wall-bounce jitter!)
      if (this.containerPhysics && obj.position.y <= -4.0 && obj.position.z <= -5.85 && obj.position.x <= 26.8) {
        const prevX = obj.position.x;
        const prevZ = obj.position.z;
        const alignedRot = b.isHalfCont ? this.containerPhysics.getOpenContainerAlignment(obj.position.x, obj.position.z) : null;
        if (alignedRot !== null) {
          const curYaw = obj.rotation.y;
          const diff = Math.atan2(Math.sin(alignedRot - curYaw), Math.cos(alignedRot - curYaw));
          obj.rotation.y = curYaw + diff * (1 - Math.exp(-10.0 * dt));
        }
        const colRad = b.isHalfCont ? (alignedRot !== null ? 0.78 : 0.84) : 0.28;
        const res = this.containerPhysics.resolveHorizontal(
          obj.position.x,
          obj.position.z,
          obj.position.y - b.bottomOffset,
          b.halfH * 2.0,
          colRad,
          obj
        );
        obj.position.x = res.x;
        obj.position.z = res.z;
        if (Math.abs(res.x - prevX) > 0.002) b.vel.x = b.grounded ? 0 : (b.vel.x * -0.12);
        if (Math.abs(res.z - prevZ) > 0.002) b.vel.z = b.grounded ? 0 : (b.vel.z * -0.12);
      }

      // Sector 4 Walls, Blue Energy Barrier (blocks thrown cubes!) & Attack Drone Kinetic Impact!
      if (this.sector4 && obj.position.x > 25.5 && obj.position.y <= -1.0) {
        const objRad = b.entry.meta?.halfSize || (b.isHalfCont ? 0.65 : 0.28);
        const prevX = obj.position.x;
        const prevZ = obj.position.z;
        const resS4 = this.sector4.resolveHorizontal(
          obj.position.x,
          obj.position.z,
          obj.position.y - b.bottomOffset,
          b.halfH * 2.0,
          objRad,
          false
        );
        obj.position.x = resS4.x;
        obj.position.z = resS4.z;
        if (Math.abs(resS4.x - prevX) > 0.005) b.vel.x *= -0.35;
        if (Math.abs(resS4.z - prevZ) > 0.005) b.vel.z *= -0.35;
        if (resS4.hitBlueBarrier && this._blueBarrierToastCd <= 0) {
          this._blueBarrierToastCd = 1.6;
          this.audio.playGravGun('reject');
          this.ui.showToast('BLAUES KRAFTFELD — OBJEKT ABGEPRALLT!', true);
        }
        if (b.vel.length() > 3.5) {
          for (const dr of (this.attackDrones || (this.attackDrone ? [this.attackDrone] : []))) {
            if (dr.alive && obj.position.distanceTo(dr.group.position) < 1.35) {
              dr.takeDamage(90, obj.position);
              b.vel.multiplyScalar(-0.3);
              break;
            }
          }
        }
      }

      const floorY = (this.sector4 && obj.position.x > 26.0 && obj.position.y <= -1.0)
        ? this.sector4.getFloorHeight(obj.position.x, obj.position.z, obj.position.y - b.bottomOffset)
        : ((this.containerPhysics && obj.position.x <= 26.8 && obj.position.y <= -4.0 && obj.position.z <= -5.85)
          ? this.containerPhysics.getSupportHeight(obj.position.x, obj.position.z, obj.position.y - b.bottomOffset, b.isHalfCont ? 0.65 : 0.25, obj)
          : this._getFloorYForObject(obj.position));
      const restY = floorY + b.bottomOffset;

      if (obj.position.y <= restY) {
        const impactSpeed = Math.abs(b.vel.y);
        obj.position.y = restY;

        if (!b.grounded && b.hadAirTime && impactSpeed > 1.1) {
          const intensity = THREE.MathUtils.clamp(impactSpeed / 7.0, 0.35, 1.0);
          if (b.isHalfCont) {
            this.audio.playContainerFall(intensity);
            this.player.triggerStrainShake(0.022 * intensity, 0.22);
          } else {
            this.audio.playDrop(b.entry.meta?.material || 'metal', intensity);
          }
        }

        // Clean firm settle for 380kg half-containers (zero twitching/bouncing!)
        if (impactSpeed > 2.4 && !b.isHalfCont) {
          b.vel.y = impactSpeed * 0.22;
          b.vel.x *= 0.55;
          b.vel.z *= 0.55;
        } else {
          b.vel.y = 0;
          b.vel.x *= Math.exp(-12.5 * dt);
          b.vel.z *= Math.exp(-12.5 * dt);
          b.grounded = true;
          b.hadAirTime = false;
        }

        if (b.grounded && Math.hypot(b.vel.x, b.vel.z) < 0.08) {
          b.vel.set(0, 0, 0);
          b.entry.robotController?.onGravLanded();
          this.dynamicBodies.splice(i, 1);
        }
      }
    }
  }

  getSaveData() {
    return {
      hasGravGun: this.hasGravGun,
      equipped: this.equipped,
    };
  }

  applySaveData(d) {
    this.hasGravGun = !!d?.hasGravGun;
    this.equipped = !!d?.equipped && this.hasGravGun;
    this.equipBlend = this.equipped ? 1 : 0;
    this.heldEntry = null;
    this.dynamicBodies = [];
    this._syncHUD();
  }

  reset() {
    this.hasGravGun = false;
    this.equipped = false;
    this.equipBlend = 0;
    this.holdEnergy = 0;
    this.grabSnap = 0;
    this._hasLagMid = false;
    this.heldEntry = null;
    this.dynamicBodies = [];
    this.gravPivot.visible = false;
    this.worldParticles.visible = false;
    this.burstPoints.visible = false;
    this.burstActive = false;
    this.worldBeamLight.intensity = 0;
  }

  dispose() {
    disposeObject3D(this.gravPivot);
    disposeObject3D(this.fxGroup);
    this._particleTex?.dispose();
    this.mainScene.remove(this.fxGroup);
    this.worldBeamLight.intensity = 0;
    this.viewmodel.vmScene.remove(this.vmCoreLight);
  }
}
