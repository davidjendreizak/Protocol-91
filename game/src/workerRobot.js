import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const FLOOR_Y = 0.0;

// Droid Containment Dock Box right underneath the Corridor South-wall Energy Battery Pack
const DOCK_POS = { x: 8.15, y: FLOOR_Y, z: 1.04, yaw: Math.PI };
const DOCK_EXIT_POS = { x: 8.15, z: -0.26 };
const DOOR2_WELD_POS = { x: 10.95, z: -0.26 };
const DOOR2_WELD_POINT = new THREE.Vector3(11.82, 1.08, -0.26);
const DOOR2_BACKUP_POS = { x: 9.20, z: -0.48 };

// Upstairs patrol & maintenance waypoints across Corridor, Start Room (when Door 1 open) & Hall 2 (when Door 2 open)
const WAYPOINTS = [
  // Corridor (always reachable once released from dock)
  { x: 5.05, z: -0.35, work: true, lookX: 5.05, lookZ: -1.85, zone: 'corr' },
  { x: 6.45, z: -0.95, work: false, zone: 'corr' },
  { x: 7.45, z: -0.30, work: false, zone: 'corr' },
  { x: 8.15, z: -0.78, work: true, lookX: 8.15, lookZ: 1.36, zone: 'corr' },
  { x: 9.45, z: -1.05, work: true, lookX: 9.45, lookZ: -1.85, zone: 'corr' },
  { x: 10.70, z: -0.42, work: false, zone: 'corr' },
  // Start Room (visited when Vault Door 1 is open)
  { x: 2.00, z: -0.25, work: false, zone: 'main' },
  { x: 1.65, z: -2.85, work: true, lookX: 2.25, lookZ: -4.48, zone: 'main' },
  { x: -1.50, z: -2.85, work: false, zone: 'main' },
  { x: -1.45, z: 2.45, work: true, lookX: -1.45, lookZ: 4.50, zone: 'main' },
  { x: 1.55, z: 2.55, work: false, zone: 'main' },
  // Hall 2 entrance (visited when Vault Door 2 is open — stays well clear of elevator shaft at Z > 1.3)
  { x: 13.85, z: -0.28, work: false, zone: 'hall2' },
  { x: 15.20, z: -1.25, work: true, lookX: 16.90, lookZ: -2.50, zone: 'hall2' },
];

// Upstairs Droid Containment Box AABB (kept in sync with player.js)
const DOCK_BOX_COLLIDER = { minX: 7.42, maxX: 8.88, minZ: 0.30, maxZ: 1.46 };

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Passive, cute Maintenance Worker Robot NPC (`WORKER_ROBOT.blend` -> `/models/worker_robot.glb`)
 * relocated upstairs into the Sector 1 Corridor Droid Containment Dock Box:
 * - Starts powered-down inside the closed containment box under the Corridor Energy Battery Pack.
 * - When the player inserts the missing Energy Battery Cell, the shutter rolls open, the droid
 *   boots up, rolls out to the locked Vault Door 2, welds the lock open with sparks & torch FX,
 *   backs off as the blast door slowly swings open, and then patrols upstairs reacting to the player!
 * - Remains GravGun-liftable & throwable and Pistol-destructible (respawns from its dock box after 10-15s).
 */
export class WorkerRobotNPC {
  constructor(scene, audio, player, ui, containerPhysics) {
    this.scene = scene;
    this.audio = audio;
    this.player = player;
    this.ui = ui;
    this.containerPhysics = containerPhysics;

    this.group = new THREE.Group();
    this.group.name = 'NPC_WorkerRobot';
    this.group.position.set(DOCK_POS.x, DOCK_POS.y, DOCK_POS.z);
    this.group.rotation.y = DOCK_POS.yaw;
    this.group.visible = false; // Completely hidden behind sealed shutter until battery inserted!
    this.scene.add(this.group);

    this.modelRoot = null;
    this.joints = {};
    this.restRot = {};
    this.blueLightMats = [];
    this.loaded = false;
    this.entry = null; // Registered InteractionManager entry for HUD + GravGun!

    // Gameplay & AI state
    this.alive = true;
    this.maxHp = 90;
    this.hp = this.maxHp;
    this.radius = 0.46;
    // States: 'docked' | 'waking' | 'exiting_dock' | 'going_to_door' | 'welding_door' | 'backing_up'
    //         | 'patrol' | 'work' | 'greet' | 'grabbed' | 'airborne' | 'recover' | 'emerging' | 'dead'
    this.state = 'docked';
    this.stateTimer = 0;
    this.animTime = 0;
    this.wheelAngle = 0;
    this.currentYaw = DOCK_POS.yaw;
    this.targetWaypoint = WAYPOINTS[0];
    this.greetCooldown = 2.0;
    this.chirpCooldown = 3.0;
    this.hitFlashTimer = 0;
    this.respawnTimer = 0;
    this.emergeTarget = null;
    this.stuckTimer = 0;
    this.lastCheckPos = new THREE.Vector3(DOCK_POS.x, DOCK_POS.y, DOCK_POS.z);

    // Door-2 welding mission state
    this.onDoor2Welded = null;
    this.door2WeldedDone = false;
    this._wokeBootFx = false;
    this._torchPlaying = false;
    this._weldSparkAccum = 0;

    // Smooth neck look-at offsets
    this.neckYawCur = 0;
    this.neckPitchCur = 0.34; // Bowed sleep pose while docked
    this.neckRollCur = 0;

    // Virtual cyan headlight / eye glow (routed through main.js lightPool -> zero extra PointLight shader slots!)
    this.eyeLight = {
      position: new THREE.Vector3(DOCK_POS.x, FLOOR_Y + 0.96, DOCK_POS.z),
      color: new THREE.Color(0x4ce2ff),
      intensity: 0.0,
      distance: 4.5,
      decay: 1.7,
    };

    // Electric Explosion & Welding Spark FX Pools
    this._initElectricExplosionFX();

    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
  }

  async load(interactionManager) {
    const loader = new GLTFLoader();
    return new Promise((resolve) => {
      loader.load(
        './models/worker_robot.glb',
        (gltf) => {
          const root = gltf.scene;
          this.modelRoot = root;
          this.blueLightMats = [];

          // Configure crisp shadows, PBR response & collect named joints
          root.traverse((obj) => {
            const cleanName = (obj.name || '').trim();
            if (cleanName) {
              this._captureJoint(cleanName, obj);
            }
            if (obj.isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (!m) continue;
                m.side = THREE.DoubleSide;
                if (m.name === 'BLUE LIGHT') {
                  m.emissive = new THREE.Color(0x4ce8ff);
                  m.emissiveIntensity = this.state === 'docked' ? 0.05 : 3.2;
                  this.blueLightMats.push(m);
                } else {
                  m.envMapIntensity = 1.25;
                }
              }
            }
          });

          this.group.add(root);
          this.loaded = true;

          // Register with InteractionManager so HUD shows label AND GravGun can lift & throw him!
          if (interactionManager) {
            this.entry = this._registerInteractable(interactionManager);
          }

          resolve(true);
        },
        undefined,
        (err) => {
          console.warn('WorkerRobot GLB failed to load:', err);
          resolve(false);
        }
      );
    });
  }

  _setEyeEmissive(intensity) {
    for (const m of this.blueLightMats) {
      m.emissiveIntensity = intensity;
    }
  }

  _stopWeldAudio() {
    if (this._torchPlaying) {
      this._torchPlaying = false;
      this.audio?.stopTorchSound?.();
    }
  }

  _captureJoint(name, obj) {
    const map = {
      'Body': 'body',
      'Neck Round': 'neckYaw',
      'Neck joint': 'neckPitch',
      'Hand left 1': 'handL1',
      'Hand left 2': 'handL2',
      'Hand left 3': 'handL3',
      'Hand Right 1': 'handR1',
      'Hand right 2': 'handR2',
      'Hand right 3': 'handR3',
      'Claw left 1': 'clawL1',
      'Claw left 2': 'clawL2',
      'Claw Right 1': 'clawR1',
      'Claw Right 2': 'clawR2',
      'Leg left': 'legL',
      'Leg Right': 'legR',
      'Wheels left': 'wheelsL',
      'Wheels Right': 'wheelsR',
      'Antenna': 'antenna1',
      'Antenna 2': 'antenna2',
    };
    const normalized = name.replace(/_/g, ' ').trim();
    const key = map[name] || map[normalized];
    if (key && !this.joints[key]) {
      this.joints[key] = obj;
      this.restRot[key] = obj.rotation.clone();
    }
  }

  _registerInteractable(interaction) {
    const entry = {
      obj: this.group,
      meta: {
        label: 'Wartungsdroide MK-II',
        weight: 42.0,
        material: 'metal',
        liftable: false,     // Cannot be picked up into pocket with [E]
        gravLiftable: true,  // CAN be lifted, held & thrown with the Gravity Gun!
        isWorkerRobot: true,
        desc: 'Ein fleißiger kleiner Bunker-Wartungsdroide mit integriertem Schweißmodul.',
      },
      inInventory: false,
      falling: false,
      vel: new THREE.Vector3(),
      budgeOrigin: this.group.position.clone(),
      budgeTimer: 0,
      robotController: this,
    };
    interaction.interactables.push(entry);
    this.group.traverse((ch) => {
      if (ch.isMesh) {
        interaction.byMesh.set(ch, entry);
      }
    });
    return entry;
  }

  // ===========================================================================
  // MISSION LIFECYCLE: DOCKED -> RELEASE -> WELD DOOR 2 -> UPSTAIRS PATROL
  // ===========================================================================
  releaseFromDock(onDoor2WeldedCallback) {
    this._stopWeldAudio();
    this.onDoor2Welded = onDoor2WeldedCallback || null;
    this.door2WeldedDone = false;
    this.alive = true;
    this.hp = this.maxHp;
    this.group.visible = true; // Instantly visible inside bay as the shutter begins rolling open!
    this.group.position.set(DOCK_POS.x, DOCK_POS.y, DOCK_POS.z);
    this.group.rotation.set(0, DOCK_POS.yaw, 0);
    this.currentYaw = DOCK_POS.yaw;
    this.state = 'waking';
    this.stateTimer = 1.05;
    this._wokeBootFx = false;
  }

  resetToDock() {
    this._stopWeldAudio();
    this.onDoor2Welded = null;
    this.door2WeldedDone = false;
    this._wokeBootFx = false;
    this.alive = true;
    this.hp = this.maxHp;
    this.group.visible = false; // Sealed inside closed containment shutter
    this.group.position.set(DOCK_POS.x, DOCK_POS.y, DOCK_POS.z);
    this.group.rotation.set(0, DOCK_POS.yaw, 0);
    this.currentYaw = DOCK_POS.yaw;
    this.state = 'docked';
    this.stateTimer = 0;
    this.neckYawCur = 0;
    this.neckPitchCur = 0.34;
    this.neckRollCur = 0;
    this.eyeLight.intensity = 0;
    this._setEyeEmissive(0.05);
    this.expLight.intensity = 0;
    this.expLightLife = 0;
  }

  setReleasedPatrolState() {
    this._stopWeldAudio();
    this.onDoor2Welded = null;
    this.door2WeldedDone = true;
    this.alive = true;
    this.hp = this.maxHp;
    this.group.visible = true;
    this.group.position.set(7.6, FLOOR_Y, -0.55);
    this.group.rotation.set(0, Math.PI * 0.5, 0);
    this.currentYaw = Math.PI * 0.5;
    this.state = 'patrol';
    this.stateTimer = 0;
    this.eyeLight.intensity = 1.35;
    this._setEyeEmissive(3.2);
    this._pickNextWaypoint();
  }

  canBeGrabbed() {
    if (!this.alive || !this.loaded || !this.group.visible) return false;
    // Do not interrupt containment release or Door 2 welding sequence
    if (
      this.state === 'docked' ||
      this.state === 'waking' ||
      this.state === 'exiting_dock' ||
      this.state === 'going_to_door' ||
      this.state === 'welding_door' ||
      this.state === 'backing_up'
    ) {
      return false;
    }
    return true;
  }

  // ===========================================================================
  // GRAVITY GUN HOOKS (Liftable & Throwable — NEVER breaks from throwing!)
  // ===========================================================================
  onGravGrab() {
    if (!this.alive) return;
    this._stopWeldAudio();
    this.state = 'grabbed';
    this.stateTimer = 0;
    const dist = this.player ? this.group.position.distanceTo(this.player.pos) : 3.0;
    this.audio?.playRobotChirp('grabbed', dist);
  }

  onGravRelease(launched = false) {
    if (!this.alive) return;
    this.state = 'airborne';
    this.stateTimer = 0;
    if (launched) {
      const dist = this.player ? this.group.position.distanceTo(this.player.pos) : 3.0;
      this.audio?.playRobotChirp('grabbed', dist);
    }
  }

  onGravLanded() {
    if (!this.alive) return;
    this.group.position.y = FLOOR_Y;
    this._resolveRobotObstacles();
    this.state = 'recover';
    this.stateTimer = 1.15;
    const dist = this.player ? this.group.position.distanceTo(this.player.pos) : 4.0;
    this.audio?.playRobotChirp('relieved', dist);
  }

  // ===========================================================================
  // WEAPON HIT DETECTION & MASSIVE ELECTRIC PARTICLE EXPLOSION
  // ===========================================================================
  checkBulletHit(raycaster) {
    if (!this.alive || !this.loaded || !this.group.visible || this.state === 'docked') return null;
    const hits = raycaster.intersectObject(this.group, true);
    const valid = hits.find((h) => h.object.isMesh && h.object.visible && h.distance > 0.15);
    return valid || null;
  }

  takeDamage(amount, hitPoint, hitNormal, gravGun = null) {
    if (!this.alive || this.state === 'docked') return false;
    this.hitFlashTimer = 0.22;

    const dist = this.player ? this.group.position.distanceTo(this.player.pos) : 5.0;
    this._spawnElectricSparks(hitPoint, 28, 5.2);

    // Protect scripted Door 2 welding mission from accidental soft-lock
    if (!this.door2WeldedDone) {
      this.audio?.playRobotChirp('hit', dist);
      return false;
    }

    this.hp -= amount;
    if (this.hp <= 0) {
      this._explode(gravGun);
      return true;
    }

    // Startled reaction on non-lethal shot
    this.audio?.playRobotChirp('hit', dist);
    if (this.state !== 'grabbed' && this.state !== 'airborne') {
      this.state = 'greet';
      this.stateTimer = 1.4;
      this.greetCooldown = 4.0;
    }
    return false;
  }

  _explode(gravGun = null) {
    this._stopWeldAudio();
    const center = this.group.position.clone().add(new THREE.Vector3(0, 0.62, 0));
    const dist = this.player ? center.distanceTo(this.player.pos) : 6.0;

    if (gravGun && gravGun.heldEntry === this.entry) {
      gravGun.heldEntry = null;
      gravGun._syncHUD?.();
    }
    if (gravGun && this.entry) {
      const idx = gravGun.dynamicBodies.findIndex((b) => b.entry === this.entry);
      if (idx !== -1) gravGun.dynamicBodies.splice(idx, 1);
    }

    this.alive = false;
    this.state = 'dead';
    this.group.visible = false;
    this.eyeLight.intensity = 0;

    // Respawn in 10–15 seconds emerging from the open Corridor Droid Dock!
    this.respawnTimer = 10.0 + Math.random() * 5.0;

    this._triggerElectricExplosion(center);
    this.audio?.playRobotElectricExplosion(dist);

    if (dist < 16.0 && this.player) {
      const shake = Math.max(0.015, (1.0 - dist / 16.0) * 0.065);
      this.player.triggerStrainShake(shake, 0.36);
    }
  }

  _respawnFromDock() {
    this.hp = this.maxHp;
    this.alive = true;
    this.group.visible = true;
    this.group.position.set(DOCK_POS.x, FLOOR_Y, DOCK_POS.z);
    this.group.rotation.set(0, DOCK_POS.yaw, 0);
    this.currentYaw = DOCK_POS.yaw;
    this.eyeLight.intensity = 1.35;
    this._setEyeEmissive(3.2);

    this.emergeTarget = { x: DOCK_EXIT_POS.x, z: DOCK_EXIT_POS.z, work: false };
    this.state = 'emerging';
    this.stateTimer = 0;
    this.greetCooldown = 2.0;

    this._spawnElectricSparks(this.group.position.clone().add(new THREE.Vector3(0, 0.7, 0)), 14, 2.2);
    const dist = this.player ? this.group.position.distanceTo(this.player.pos) : 12.0;
    if (dist < 22.0) {
      this.audio?.playRobotChirp('relieved', dist);
    }
  }

  // ===========================================================================
  // ELECTRIC PARTICLE EXPLOSION & WELDING FX SYSTEM
  // ===========================================================================
  _initElectricExplosionFX() {
    this.fxGroup = new THREE.Group();
    this.fxGroup.name = 'FX_RobotElectricExplosion';
    this.scene.add(this.fxGroup);

    // 1. Virtual Blinding Electric / Welding Flash Light (routed through main.js lightPool!)
    this.expLight = {
      position: new THREE.Vector3(0, -999, 0),
      color: new THREE.Color(0x5ae8ff),
      intensity: 0.0,
      distance: 18.0,
      decay: 1.5,
    };
    this.expLightLife = 0;

    // 2. High-Velocity Glowing Electric & Welding Sparks Pool (200 additive particles!)
    const sCount = 200;
    const sPos = new Float32Array(sCount * 3);
    const sCol = new Float32Array(sCount * 3);
    const sVel = [];
    const sLife = new Float32Array(sCount);
    const sMaxLife = new Float32Array(sCount);
    for (let i = 0; i < sCount; i++) {
      sPos[i * 3 + 1] = -999;
      sVel.push(new THREE.Vector3());
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
    const sMat = new THREE.PointsMaterial({
      size: 0.12,
      vertexColors: true,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sPoints = new THREE.Points(sGeo, sMat);
    sPoints.frustumCulled = false;
    this.fxGroup.add(sPoints);
    this.sparkPool = { count: sCount, pos: sPos, col: sCol, vel: sVel, life: sLife, maxLife: sMaxLife, geo: sGeo, idx: 0 };

    // 3. Expanding EMP Electric Shockwave Ring
    const ringGeo = new THREE.TorusGeometry(0.6, 0.045, 8, 32);
    ringGeo.rotateX(Math.PI * 0.5);
    this.shockRingMat = new THREE.MeshBasicMaterial({
      color: 0x62f0ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shockRing = new THREE.Mesh(ringGeo, this.shockRingMat);
    this.shockRing.visible = false;
    this.fxGroup.add(this.shockRing);
    this.shockRingLife = 0;

    // 4. Jagged 3D Electric Plasma Arc Bolts
    this.arcBolts = [];
    for (let i = 0; i < 14; i++) {
      const segs = 7;
      const arr = new Float32Array(segs * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const mat = new THREE.LineBasicMaterial({
        color: i % 3 === 0 ? 0xffffff : 0x3ce6ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.fxGroup.add(line);
      this.arcBolts.push({ line, geo, mat, segs, origin: new THREE.Vector3(), dir: new THREE.Vector3(), len: 2.2, life: 0, maxLife: 0.45 });
    }

    // 5. Flying Metallic Debris Chunks
    const debGeo = new THREE.BoxGeometry(0.11, 0.06, 0.14);
    this.debris = [];
    for (let i = 0; i < 22; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 4 === 0 ? 0xd85518 : (i % 3 === 0 ? 0x687382 : 0x1c2026),
        emissive: i % 5 === 0 ? 0x2ecbff : 0xff7722,
        emissiveIntensity: i % 5 === 0 ? 1.8 : 0.8,
        metalness: 0.78,
        roughness: 0.35,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(debGeo, mat);
      mesh.visible = false;
      mesh.scale.set(0.6 + Math.random() * 0.9, 0.5 + Math.random() * 0.8, 0.6 + Math.random() * 1.1);
      this.fxGroup.add(mesh);
      this.debris.push({
        mesh,
        mat,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
        maxLife: 2.6,
      });
    }
  }

  _spawnElectricSparks(origin, count = 24, speed = 4.5, includeAmber = true, biasBackX = false) {
    const sp = this.sparkPool;
    for (let i = 0; i < count; i++) {
      const idx = sp.idx;
      sp.idx = (sp.idx + 1) % sp.count;
      const i3 = idx * 3;
      sp.pos[i3]     = origin.x + (Math.random() - 0.5) * 0.14;
      sp.pos[i3 + 1] = origin.y + (Math.random() - 0.5) * 0.14;
      sp.pos[i3 + 2] = origin.z + (Math.random() - 0.5) * 0.14;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = speed * (0.35 + Math.random() * 0.95);
      let vx = Math.sin(phi) * Math.cos(theta) * spd;
      let vy = Math.abs(Math.cos(phi)) * spd * 0.75 + 0.8 + Math.random() * 1.8;
      let vz = Math.sin(phi) * Math.sin(theta) * spd;
      if (biasBackX) {
        // Welding sparks spray backward off the blast door into the corridor (-X)!
        vx = -Math.abs(vx) - 1.2 - Math.random() * 2.0;
      }
      sp.vel[idx].set(vx, vy, vz);
      const life = 0.28 + Math.random() * 0.75;
      sp.life[idx] = life;
      sp.maxLife[idx] = life;

      const r = Math.random();
      if (biasBackX) {
        // Hot orange/gold welding sparks with electric cyan/white plasma core!
        if (r < 0.52) {
          sp.col[i3] = 1.0; sp.col[i3 + 1] = 0.68; sp.col[i3 + 2] = 0.18;
        } else if (r < 0.80) {
          sp.col[i3] = 1.0; sp.col[i3 + 1] = 0.95; sp.col[i3 + 2] = 0.82;
        } else {
          sp.col[i3] = 0.30; sp.col[i3 + 1] = 0.92; sp.col[i3 + 2] = 1.0;
        }
      } else if (r < 0.52) {
        sp.col[i3] = 0.25; sp.col[i3 + 1] = 0.92; sp.col[i3 + 2] = 1.0;
      } else if (r < 0.82) {
        sp.col[i3] = 0.92; sp.col[i3 + 1] = 0.98; sp.col[i3 + 2] = 1.0;
      } else if (includeAmber) {
        sp.col[i3] = 1.0;  sp.col[i3 + 1] = 0.72; sp.col[i3 + 2] = 0.22;
      } else {
        sp.col[i3] = 0.45; sp.col[i3 + 1] = 0.88; sp.col[i3 + 2] = 1.0;
      }
    }
    sp.geo.attributes.position.needsUpdate = true;
    sp.geo.attributes.color.needsUpdate = true;
  }

  _triggerElectricExplosion(center) {
    this._spawnElectricSparks(center, 165, 8.8, true);

    this.expLight.color.setHex(0x5ae8ff);
    this.expLight.position.copy(center).add(new THREE.Vector3(0, 0.3, 0));
    this.expLight.intensity = 48.0;
    this.expLightLife = 0.72;

    this.shockRing.position.set(center.x, FLOOR_Y + 0.35, center.z);
    this.shockRing.scale.setScalar(0.35);
    this.shockRing.visible = true;
    this.shockRingMat.opacity = 0.95;
    this.shockRingLife = 0.55;

    for (const bolt of this.arcBolts) {
      bolt.origin.copy(center);
      const th = Math.random() * Math.PI * 2;
      const el = (Math.random() - 0.15) * 1.1;
      bolt.dir.set(Math.cos(th) * Math.cos(el), Math.sin(el) + 0.18, Math.sin(th) * Math.cos(el)).normalize();
      bolt.len = 1.6 + Math.random() * 2.4;
      bolt.maxLife = 0.32 + Math.random() * 0.45;
      bolt.life = bolt.maxLife;
      bolt.line.visible = true;
      this._rebuildArcBolt(bolt);
    }

    for (const d of this.debris) {
      d.mesh.position.copy(center).add(new THREE.Vector3(
        (Math.random() - 0.5) * 0.45,
        (Math.random() - 0.3) * 0.45,
        (Math.random() - 0.5) * 0.45
      ));
      const th = Math.random() * Math.PI * 2;
      const spd = 2.8 + Math.random() * 6.2;
      d.vel.set(Math.cos(th) * spd, 2.5 + Math.random() * 5.2, Math.sin(th) * spd);
      d.rotVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      d.maxLife = 2.0 + Math.random() * 1.4;
      d.life = d.maxLife;
      d.mat.opacity = 1.0;
      d.mesh.visible = true;
    }
  }

  _rebuildArcBolt(bolt) {
    const arr = bolt.geo.attributes.position.array;
    for (let s = 0; s < bolt.segs; s++) {
      const f = s / (bolt.segs - 1);
      const jitter = s === 0 ? 0 : (0.28 * (1.0 - f * 0.35));
      arr[s * 3]     = bolt.origin.x + bolt.dir.x * bolt.len * f + (Math.random() - 0.5) * jitter;
      arr[s * 3 + 1] = Math.max(FLOOR_Y + 0.05, bolt.origin.y + bolt.dir.y * bolt.len * f + (Math.random() - 0.5) * jitter);
      arr[s * 3 + 2] = bolt.origin.z + bolt.dir.z * bolt.len * f + (Math.random() - 0.5) * jitter;
    }
    bolt.geo.attributes.position.needsUpdate = true;
  }

  _updateFX(dt) {
    // 1. Electric / Welding Flash Light
    if (this.state !== 'welding_door' && this.expLightLife > 0) {
      this.expLightLife = Math.max(0, this.expLightLife - dt);
      const t = this.expLightLife / 0.72;
      const flicker = 0.65 + Math.random() * 0.55;
      this.expLight.intensity = 48.0 * t * t * flicker;
      if (this.expLightLife <= 0) {
        this.expLight.intensity = 0;
        this.expLight.position.set(0, -999, 0);
      }
    }

    // 2. EMP Shockwave Ring
    if (this.shockRingLife > 0) {
      this.shockRingLife = Math.max(0, this.shockRingLife - dt);
      const p = 1.0 - this.shockRingLife / 0.55;
      this.shockRing.scale.setScalar(0.35 + p * 7.2);
      this.shockRingMat.opacity = (1.0 - p) * (1.0 - p) * 0.92;
      if (this.shockRingLife <= 0) this.shockRing.visible = false;
    }

    // 3. Crackling 3D Lightning Bolts
    for (const bolt of this.arcBolts) {
      if (bolt.life > 0) {
        bolt.life = Math.max(0, bolt.life - dt);
        const t = bolt.life / bolt.maxLife;
        bolt.mat.opacity = t * (0.5 + Math.random() * 0.5);
        if (Math.random() < 0.55) this._rebuildArcBolt(bolt);
        if (bolt.life <= 0) bolt.line.visible = false;
      }
    }

    // 4. Electric & Welding Sparks
    const sp = this.sparkPool;
    let sparksDirty = false;
    for (let i = 0; i < sp.count; i++) {
      if (sp.life[i] > 0) {
        sp.life[i] -= dt;
        const i3 = i * 3;
        if (sp.life[i] <= 0) {
          sp.pos[i3 + 1] = -999;
        } else {
          sp.vel[i].y -= 9.8 * dt;
          sp.pos[i3]     += sp.vel[i].x * dt;
          sp.pos[i3 + 1] += sp.vel[i].y * dt;
          sp.pos[i3 + 2] += sp.vel[i].z * dt;
          if (sp.pos[i3 + 1] < FLOOR_Y + 0.04) {
            sp.pos[i3 + 1] = FLOOR_Y + 0.04;
            sp.vel[i].y = Math.abs(sp.vel[i].y) * 0.42;
            sp.vel[i].x *= 0.72;
            sp.vel[i].z *= 0.72;
          }
        }
        sparksDirty = true;
      }
    }
    if (sparksDirty) sp.geo.attributes.position.needsUpdate = true;

    // 5. Metallic Debris Chunks
    for (const d of this.debris) {
      if (d.life > 0) {
        d.life = Math.max(0, d.life - dt);
        d.vel.y -= 13.5 * dt;
        d.mesh.position.addScaledVector(d.vel, dt);
        d.mesh.rotation.x += d.rotVel.x * dt;
        d.mesh.rotation.y += d.rotVel.y * dt;
        d.mesh.rotation.z += d.rotVel.z * dt;
        if (d.mesh.position.y < FLOOR_Y + 0.05) {
          d.mesh.position.y = FLOOR_Y + 0.05;
          d.vel.y = Math.abs(d.vel.y) * 0.34;
          d.vel.x *= 0.72;
          d.vel.z *= 0.72;
          d.rotVel.multiplyScalar(0.75);
        }
        if (d.life < 0.75) {
          d.mat.opacity = d.life / 0.75;
        }
        if (d.life <= 0) d.mesh.visible = false;
      }
    }
  }

  // ===========================================================================
  // UPSTAIRS MULTI-ROOM NAVIGATION & OBSTACLE AVOIDANCE
  // ===========================================================================
  _getZone(x) {
    if (x < 4.0) return 'main';
    if (x > 12.1) return 'hall2';
    return 'corr';
  }

  _pickNextWaypoint() {
    const cur = this.targetWaypoint;
    const door1Open = !!this.player?.vaultDoorOpen;
    const door2Open = !!this.player?.vaultDoor2Open;
    const allowed = WAYPOINTS.filter((w) => {
      if (w === cur) return false;
      if (w.zone === 'main' && !door1Open) return false;
      if (w.zone === 'hall2' && !door2Open) return false;
      return true;
    });
    if (allowed.length === 0) {
      this.targetWaypoint = WAYPOINTS[0];
    } else {
      // Favor corridor waypoints slightly (~65%) so droid stays prominently active in the central area
      const corrPool = allowed.filter((w) => w.zone === 'corr');
      const pool = (corrPool.length > 0 && Math.random() < 0.58) ? corrPool : allowed;
      this.targetWaypoint = pool[Math.floor(Math.random() * pool.length)];
    }
    this.stuckTimer = 0;
    this.lastCheckPos.copy(this.group.position);
  }

  _computeSteerTarget(wp) {
    const curZone = this._getZone(this.group.position.x);
    const dstZone = wp.zone || this._getZone(wp.x);
    if (curZone !== dstZone) {
      // Guide cleanly through the narrow circular blast doorway centers (Z = -0.25)!
      if ((curZone === 'main' && dstZone !== 'main') || (curZone !== 'main' && dstZone === 'main')) {
        const doorX = curZone === 'main' ? 4.45 : 3.45;
        if (Math.abs(this.group.position.z - (-0.25)) > 0.35) {
          return { x: curZone === 'main' ? 3.20 : 4.75, z: -0.25 };
        }
        return { x: doorX, z: -0.25 };
      }
      if ((curZone === 'corr' && dstZone === 'hall2') || (curZone === 'hall2' && dstZone === 'corr')) {
        const doorX = curZone === 'corr' ? 12.65 : 11.45;
        if (Math.abs(this.group.position.z - (-0.25)) > 0.35) {
          return { x: curZone === 'corr' ? 11.20 : 13.05, z: -0.25 };
        }
        return { x: doorX, z: -0.25 };
      }
    }
    return wp;
  }

  _resolveRobotObstacles(skipDockBox = false) {
    const p = this.group.position;
    const r = this.radius;
    const door1Open = !!this.player?.vaultDoorOpen;
    const door2Open = !!this.player?.vaultDoor2Open;
    const inDoorBandZ = p.z > -0.82 && p.z < 0.32;

    const minX = door1Open ? (-3.85 + r) : (4.15 + r);
    const maxX = door2Open ? (16.10 - r) : (11.95 - r);
    p.x = THREE.MathUtils.clamp(p.x, minX, maxX);

    // Enforce closed door boundaries
    if (!door1Open && p.x < 4.15 + r) p.x = 4.15 + r;
    if (!door2Open && p.x > 11.95 - r) p.x = 11.95 - r;

    // Room-specific Z bounds
    if (p.x < 3.92) {
      p.z = THREE.MathUtils.clamp(p.z, -4.55 + r, 4.55 - r);
    } else if (p.x <= 12.18) {
      p.z = THREE.MathUtils.clamp(p.z, -1.78 + r, skipDockBox ? 1.15 : (1.28 - r));
      // Keep doorway transitions centered inside circular blast doorframe
      if ((p.x < 4.35 || p.x > 11.80) && !inDoorBandZ) {
        p.z = THREE.MathUtils.clamp(p.z, -0.78, 0.28);
      }
    } else {
      // Hall 2 (stay safely clear of open elevator shaft at Z > 1.45!)
      p.z = THREE.MathUtils.clamp(p.z, -2.42 + r, 1.35 - r);
    }

    // Push out of Start Room furniture + Corridor Droid Dock Box
    const boxes = this.player?.colliders ? [...this.player.colliders] : [DOCK_BOX_COLLIDER];
    for (const box of boxes) {
      if (skipDockBox && box.minX > 7.0 && box.maxX < 9.2 && box.minZ > 0.3) continue;
      if (p.x + r > box.minX && p.x - r < box.maxX && p.z + r > box.minZ && p.z - r < box.maxZ) {
        const pushLeft = Math.abs((p.x + r) - box.minX);
        const pushRight = Math.abs(box.maxX - (p.x - r));
        const pushBack = Math.abs((p.z + r) - box.minZ);
        const pushFwd = Math.abs(box.maxZ - (p.z - r));
        const m = Math.min(pushLeft, pushRight, pushBack, pushFwd);
        if (m === pushLeft) p.x = box.minX - r;
        else if (m === pushRight) p.x = box.maxX + r;
        else if (m === pushBack) p.z = box.minZ - r;
        else p.z = box.maxZ + r;
      }
    }
  }

  // ===========================================================================
  // MAIN PER-FRAME UPDATE (AI + NAVIGATION + WELDING + EXPRESSIVE KINEMATICS)
  // ===========================================================================
  update(dt, { playerPos, paused = false } = {}) {
    this._updateFX(dt);
    if (!this.loaded || paused) return;

    this.animTime += dt;
    this.greetCooldown = Math.max(0, this.greetCooldown - dt);
    this.chirpCooldown = Math.max(0, this.chirpCooldown - dt);
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);

    // Occlusion-cull the 114k-tri upstairs Worker Robot & FX while player is deep underground in Floor -3 / Sector 4!
    const playerDeepUnderground = !!(playerPos && playerPos.y <= -4.2);
    const shouldBeVisible = this.alive && this.state !== 'docked' && !playerDeepUnderground;
    if (this.group.visible !== shouldBeVisible) {
      this.group.visible = shouldBeVisible;
    }
    if (this.fxGroup && this.fxGroup.visible !== !playerDeepUnderground) {
      this.fxGroup.visible = !playerDeepUnderground;
    }

    // 1. Dead -> count down 10–15s respawn timer and emerge from the open Droid Dock!
    if (!this.alive) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this._respawnFromDock();
      }
      return;
    }

    // Skip expensive AI/kinematics when hidden underground (unless still finishing Door 2 weld sequence)
    if (playerDeepUnderground && this.state !== 'waking' && this.state !== 'exiting_dock' && this.state !== 'going_to_door' && this.state !== 'welding_door') {
      this.eyeLight.intensity = 0;
      return;
    }
    this.eyeLight.position.set(
      this.group.position.x + Math.sin(this.currentYaw) * 0.42,
      this.group.position.y + 0.96,
      this.group.position.z + Math.cos(this.currentYaw) * 0.42
    );

    // React whenever the player is upstairs (Start Room / Corridor / Hall 2)!
    const playerUpstairs = !!(playerPos && playerPos.y > -2.5);
    const distToPlayer = playerUpstairs
      ? Math.hypot(playerPos.x - this.group.position.x, playerPos.z - this.group.position.z)
      : 999;

    // 2. State Machine
    let moveSpeed = 0;

    if (this.state === 'docked') {
      // Powered down inside closed containment box under Corridor Battery Pack
      this.group.position.set(DOCK_POS.x, FLOOR_Y, DOCK_POS.z);
      this.group.rotation.set(0, DOCK_POS.yaw, 0);
      this.currentYaw = DOCK_POS.yaw;
      this.eyeLight.intensity = 0;
      this._animateJoints(dt, 0, playerPos, false, 999);
      return;
    } else if (this.state === 'waking') {
      // Waiting briefly while containment shutter rolls open, then booting up!
      this.group.position.set(DOCK_POS.x, FLOOR_Y, DOCK_POS.z);
      this.stateTimer -= dt;
      if (!this._wokeBootFx && this.stateTimer <= 0.55) {
        this._wokeBootFx = true;
        this._setEyeEmissive(3.2);
        this.eyeLight.intensity = 1.6;
        this._spawnElectricSparks(this.group.position.clone().add(new THREE.Vector3(0, 0.78, -0.22)), 14, 2.0);
        this.audio?.playRobotChirp('happy', Math.min(6, distToPlayer));
      }
      if (this.stateTimer <= 0) {
        this.state = 'exiting_dock';
        this.stateTimer = 0;
      }
    } else if (this.state === 'exiting_dock') {
      // Roll straight forward out of the containment dock box into corridor center (Z = -0.26)
      this.group.position.y = FLOOR_Y;
      const dx = DOCK_EXIT_POS.x - this.group.position.x;
      const dz = DOCK_EXIT_POS.z - this.group.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.14) {
        this.group.position.x = DOCK_EXIT_POS.x;
        this.group.position.z = DOCK_EXIT_POS.z;
        this.state = 'going_to_door';
        this.stateTimer = 0;
        this.audio?.playRobotChirp('work', Math.min(6, distToPlayer));
      } else {
        const wantYaw = Math.atan2(dx, dz);
        this.currentYaw = lerpAngle(this.currentYaw, wantYaw, Math.min(1, dt * 6.0));
        this.group.rotation.y = this.currentYaw;
        moveSpeed = 1.35;
        this.group.position.x += (dx / d) * moveSpeed * dt;
        this.group.position.z += (dz / d) * moveSpeed * dt;
      }
    } else if (this.state === 'going_to_door') {
      // Drive directly down the corridor to locked Vault Door 2!
      this.group.position.y = FLOOR_Y;
      const dx = DOOR2_WELD_POS.x - this.group.position.x;
      const dz = DOOR2_WELD_POS.z - this.group.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.18) {
        // Align cleanly facing +X toward the Vault 2 lock wheel
        const wantYaw = Math.PI * 0.5;
        this.currentYaw = lerpAngle(this.currentYaw, wantYaw, Math.min(1, dt * 7.5));
        this.group.rotation.y = this.currentYaw;
        if (Math.abs(Math.atan2(Math.sin(wantYaw - this.currentYaw), Math.cos(wantYaw - this.currentYaw))) < 0.14) {
          this.state = 'welding_door';
          this.stateTimer = 3.6;
          this._weldSparkAccum = 0;
          if (!this._torchPlaying) {
            this._torchPlaying = true;
            this.audio?.startTorchSound?.();
          }
          this.ui?.showToast('WARTUNGSDROIDE SCHWEISST SCHLEUSE SEKTOR 13 FREI...');
        }
      } else {
        const wantYaw = Math.atan2(dx, dz);
        this.currentYaw = lerpAngle(this.currentYaw, wantYaw, Math.min(1, dt * 5.2));
        this.group.rotation.y = this.currentYaw;
        moveSpeed = 1.65;
        this.group.position.x += Math.sin(this.currentYaw) * moveSpeed * dt;
        this.group.position.z += Math.cos(this.currentYaw) * moveSpeed * dt;
        this._resolveRobotObstacles();
      }
    } else if (this.state === 'welding_door') {
      // Actively weld the Vault Door 2 lock mechanism with sparks & bright arc light!
      this.group.position.y = FLOOR_Y;
      this.currentYaw = lerpAngle(this.currentYaw, Math.PI * 0.5, Math.min(1, dt * 8.0));
      this.group.rotation.y = this.currentYaw;
      this.stateTimer -= dt;

      // Intense welding spark shower + flickering arc light right on the Vault 2 lock!
      this._weldSparkAccum += dt;
      if (this._weldSparkAccum >= 0.045) {
        this._weldSparkAccum = 0;
        const weldSpot = DOOR2_WELD_POINT.clone();
        weldSpot.y += Math.sin(this.animTime * 9.0) * 0.08;
        weldSpot.z += Math.cos(this.animTime * 7.0) * 0.09;
        this._spawnElectricSparks(weldSpot, 7, 3.6, true, true);
      }
      this.expLight.position.set(11.55, 1.12, -0.26);
      this.expLight.color.setHex(Math.random() < 0.65 ? 0xffaa38 : 0x62f0ff);
      this.expLight.intensity = 10.0 + Math.random() * 14.0;

      if (this.chirpCooldown <= 0) {
        this.audio?.playRobotChirp('work', Math.min(6, distToPlayer));
        this.chirpCooldown = 1.6;
      }

      if (this.stateTimer <= 0) {
        this._stopWeldAudio();
        this.expLight.intensity = 0;
        this.expLight.position.set(0, -999, 0);
        this.door2WeldedDone = true;
        // Celebratory finishing spark burst + happy chirp!
        this._spawnElectricSparks(DOOR2_WELD_POINT, 26, 4.4, true, true);
        this.audio?.playRobotChirp('relieved', Math.min(6, distToPlayer));

        // Trigger slow Vault Door 2 opening right now!
        const cb = this.onDoor2Welded;
        this.onDoor2Welded = null;
        cb?.();

        this.state = 'backing_up';
        this.stateTimer = 2.6;
      }
    } else if (this.state === 'backing_up') {
      // Politely roll back out of the swinging blast door's path, then start upstairs patrol!
      this.group.position.y = FLOOR_Y;
      this.stateTimer -= dt;
      const dx = DOOR2_BACKUP_POS.x - this.group.position.x;
      const dz = DOOR2_BACKUP_POS.z - this.group.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.25 || this.stateTimer <= 0) {
        this._pickNextWaypoint();
        this.state = 'patrol';
      } else {
        const wantYaw = Math.atan2(dx, dz);
        this.currentYaw = lerpAngle(this.currentYaw, wantYaw, Math.min(1, dt * 5.0));
        this.group.rotation.y = this.currentYaw;
        moveSpeed = 1.45;
        this.group.position.x += Math.sin(this.currentYaw) * moveSpeed * dt;
        this.group.position.z += Math.cos(this.currentYaw) * moveSpeed * dt;
        this._resolveRobotObstacles();
      }
    } else if (this.state === 'grabbed') {
      if (playerPos) {
        const wantYaw = Math.atan2(playerPos.x - this.group.position.x, playerPos.z - this.group.position.z);
        this.currentYaw = lerpAngle(this.currentYaw, wantYaw, Math.min(1, dt * 4.5));
        this.group.rotation.y = this.currentYaw;
      }
      this.stateTimer += dt;
      if (this.chirpCooldown <= 0) {
        this.audio?.playRobotChirp('grabbed', Math.min(4, distToPlayer));
        this.chirpCooldown = 2.4 + Math.random() * 1.4;
      }
    } else if (this.state === 'airborne') {
      this.stateTimer += dt;
      if (this.group.position.y <= FLOOR_Y + 0.04 && this.stateTimer > 0.45) {
        this.onGravLanded();
      }
    } else if (this.state === 'recover') {
      this.group.position.y = FLOOR_Y;
      this.group.rotation.x = THREE.MathUtils.lerp(this.group.rotation.x, 0, Math.min(1, dt * 7.5));
      this.group.rotation.z = THREE.MathUtils.lerp(this.group.rotation.z, 0, Math.min(1, dt * 7.5));
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.group.rotation.x = 0;
        this.group.rotation.z = 0;
        this._pickNextWaypoint();
        this.state = 'patrol';
      }
    } else if (this.state === 'emerging') {
      // Roll out smoothly from the open Corridor Droid Dock back into patrol!
      this.group.position.y = FLOOR_Y;
      const tgt = this.emergeTarget || DOCK_EXIT_POS;
      const dx = tgt.x - this.group.position.x;
      const dz = tgt.z - this.group.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.25) {
        this._pickNextWaypoint();
        this.state = 'patrol';
      } else {
        const wantYaw = Math.atan2(dx, dz);
        this.currentYaw = lerpAngle(this.currentYaw, wantYaw, Math.min(1, dt * 5.0));
        this.group.rotation.y = this.currentYaw;
        moveSpeed = 1.35;
        this.group.position.x += Math.sin(this.currentYaw) * moveSpeed * dt;
        this.group.position.z += Math.cos(this.currentYaw) * moveSpeed * dt;
        this._resolveRobotObstacles(true);
      }
    } else if (this.state === 'greet') {
      // Cute reaction to player upstairs: face player, wave right claw, happy chirp!
      this.group.position.y = FLOOR_Y;
      if (playerUpstairs) {
        const wantYaw = Math.atan2(playerPos.x - this.group.position.x, playerPos.z - this.group.position.z);
        this.currentYaw = lerpAngle(this.currentYaw, wantYaw, Math.min(1, dt * 4.2));
        this.group.rotation.y = this.currentYaw;
      }
      this.stateTimer -= dt;
      if (this.stateTimer <= 0 || distToPlayer > 7.5) {
        this.state = Math.random() < 0.40 ? 'work' : 'patrol';
        this.stateTimer = 3.0 + Math.random() * 2.4;
        if (this.state === 'patrol') this._pickNextWaypoint();
      }
    } else if (this.state === 'work') {
      // Cute maintenance/inspection routine upstairs!
      this.group.position.y = FLOOR_Y;
      if (this.targetWaypoint?.lookX !== undefined) {
        const wantYaw = Math.atan2(
          this.targetWaypoint.lookX - this.group.position.x,
          this.targetWaypoint.lookZ - this.group.position.z
        );
        this.currentYaw = lerpAngle(this.currentYaw, wantYaw, Math.min(1, dt * 3.0));
        this.group.rotation.y = this.currentYaw;
      }
      this.stateTimer -= dt;

      if (Math.random() < dt * 1.4) {
        const sparkPos = this.group.position.clone().add(
          new THREE.Vector3(Math.sin(this.currentYaw) * 0.62, 0.46, Math.cos(this.currentYaw) * 0.62)
        );
        this._spawnElectricSparks(sparkPos, 5, 1.5, true);
      }
      if (this.chirpCooldown <= 0 && distToPlayer < 16.0) {
        this.audio?.playRobotChirp('work', distToPlayer);
        this.chirpCooldown = 4.5 + Math.random() * 4.0;
      }

      if (playerUpstairs && distToPlayer < 4.2 && this.greetCooldown <= 0) {
        this.state = 'greet';
        this.stateTimer = 2.6 + Math.random() * 1.2;
        this.greetCooldown = 10.0 + Math.random() * 6.0;
        this.audio?.playRobotChirp('happy', distToPlayer);
      } else if (this.stateTimer <= 0) {
        this._pickNextWaypoint();
        this.state = 'patrol';
      }
    } else {
      // 'patrol': Roll peacefully back and forth upstairs across Corridor / Start Room / Hall 2!
      this.group.position.y = FLOOR_Y;
      const wp = this.targetWaypoint || WAYPOINTS[0];
      // If a vault door closed while heading to another zone, immediately pick a reachable waypoint
      if ((wp.zone === 'main' && !this.player?.vaultDoorOpen) || (wp.zone === 'hall2' && !this.player?.vaultDoor2Open)) {
        this._pickNextWaypoint();
      }
      const steer = this._computeSteerTarget(this.targetWaypoint || WAYPOINTS[0]);
      const dxFinal = (this.targetWaypoint || WAYPOINTS[0]).x - this.group.position.x;
      const dzFinal = (this.targetWaypoint || WAYPOINTS[0]).z - this.group.position.z;
      const dFinal = Math.hypot(dxFinal, dzFinal);

      if (playerUpstairs && distToPlayer < 4.2 && this.greetCooldown <= 0) {
        this.state = 'greet';
        this.stateTimer = 2.5 + Math.random() * 1.2;
        this.greetCooldown = 9.5 + Math.random() * 6.0;
        this.audio?.playRobotChirp('happy', distToPlayer);
      } else if (dFinal < 0.55) {
        if (this.targetWaypoint?.work) {
          this.state = 'work';
          this.stateTimer = 3.5 + Math.random() * 2.8;
        } else {
          this._pickNextWaypoint();
        }
      } else {
        const dx = steer.x - this.group.position.x;
        const dz = steer.z - this.group.position.z;
        const wantYaw = Math.atan2(dx, dz);
        this.currentYaw = lerpAngle(this.currentYaw, wantYaw, Math.min(1, dt * 4.2));
        this.group.rotation.y = this.currentYaw;
        // Polite slow-down when passing right next to the player
        const playerClearance = distToPlayer < 1.85 ? 0.25 : 1.0;
        moveSpeed = 1.28 * playerClearance;
        this.group.position.x += Math.sin(this.currentYaw) * moveSpeed * dt;
        this.group.position.z += Math.cos(this.currentYaw) * moveSpeed * dt;
        this._resolveRobotObstacles();

        // Anti-stuck check
        this.stuckTimer += dt;
        if (this.stuckTimer > 2.2) {
          if (this.group.position.distanceTo(this.lastCheckPos) < 0.30) {
            this._pickNextWaypoint();
          } else {
            this.lastCheckPos.copy(this.group.position);
          }
          this.stuckTimer = 0;
        }
      }
    }

    // 3. Expressive Procedural Joint Kinematics on the real Blender Rig!
    this._animateJoints(dt, moveSpeed, playerPos, playerUpstairs, distToPlayer);
  }

  _animateJoints(dt, moveSpeed, playerPos, playerUpstairs, distToPlayer) {
    const t = this.animTime;
    const j = this.joints;
    const r = this.restRot;
    const k = Math.min(1, dt * 8.0);

    // Subtle eye light pulse (off while docked, bright warm flash when welding or hit!)
    if (this.state === 'docked') {
      this.eyeLight.intensity = 0;
    } else if (this.hitFlashTimer > 0) {
      this.eyeLight.color.setHex(0xff5533);
      this.eyeLight.intensity = 4.2;
    } else if (this.state === 'welding_door') {
      this.eyeLight.color.setHex(0x88f8ff);
      this.eyeLight.intensity = 2.2 + Math.random() * 0.8;
    } else if (this.state === 'greet') {
      this.eyeLight.color.setHex(0x66f8ff);
      this.eyeLight.intensity = 1.85 + Math.sin(t * 7.0) * 0.35;
    } else if (this.state === 'waking' && !this._wokeBootFx) {
      this.eyeLight.intensity = 0;
    } else {
      this.eyeLight.color.setHex(0x4ce2ff);
      this.eyeLight.intensity = 1.25 + Math.sin(t * 2.4) * 0.18;
    }

    // A. Compute cute head/neck look target!
    let targetNeckYaw = Math.sin(t * 0.85) * 0.28;
    let targetNeckPitch = Math.sin(t * 1.35) * 0.08;
    let targetNeckRoll = Math.sin(t * 0.62) * 0.06;

    if (this.state === 'docked') {
      targetNeckYaw = 0;
      targetNeckPitch = 0.36;
      targetNeckRoll = 0;
    } else if (this.state === 'waking') {
      targetNeckYaw = this._wokeBootFx ? Math.sin(t * 6.0) * 0.22 : 0;
      targetNeckPitch = this._wokeBootFx ? -0.10 : 0.32;
      targetNeckRoll = this._wokeBootFx ? 0.12 : 0;
    } else if (this.state === 'welding_door') {
      // Intently focused on the Vault 2 lock wheel while welding!
      targetNeckYaw = Math.sin(t * 6.5) * 0.14;
      targetNeckPitch = -0.12 + Math.sin(t * 8.0) * 0.06;
      targetNeckRoll = Math.cos(t * 4.5) * 0.08;
    } else if (this.state === 'going_to_door' || this.state === 'exiting_dock') {
      targetNeckYaw = Math.sin(t * 2.0) * 0.12;
      targetNeckPitch = -0.05;
      targetNeckRoll = 0;
    } else if (this.state === 'grabbed' || this.state === 'airborne') {
      targetNeckYaw = Math.sin(t * 9.5) * 0.42;
      targetNeckPitch = -0.18 + Math.cos(t * 7.0) * 0.16;
      targetNeckRoll = Math.sin(t * 8.2) * 0.22;
    } else if (this.state === 'recover') {
      targetNeckYaw = Math.sin(t * 18.0) * 0.36;
      targetNeckPitch = -0.08;
      targetNeckRoll = Math.cos(t * 14.0) * 0.14;
    } else if (playerUpstairs && distToPlayer < 8.0) {
      // Curious live eye-tracking toward the player upstairs!
      const dx = playerPos.x - this.group.position.x;
      const dz = playerPos.z - this.group.position.z;
      const worldYawToPlayer = Math.atan2(dx, dz);
      let relYaw = ((worldYawToPlayer - this.currentYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (relYaw < -Math.PI) relYaw += Math.PI * 2;
      targetNeckYaw = THREE.MathUtils.clamp(relYaw, -0.85, 0.85);
      const dy = (playerPos.y + 1.55) - (this.group.position.y + 0.96);
      targetNeckPitch = THREE.MathUtils.clamp(-Math.atan2(dy, Math.max(1.2, distToPlayer)) * 0.65, -0.34, 0.22);
      targetNeckRoll = this.state === 'greet' ? (0.16 * Math.sin(t * 2.4)) : 0.08;
    } else if (this.state === 'work') {
      targetNeckYaw = Math.sin(t * 1.8) * 0.18;
      targetNeckPitch = 0.22 + Math.sin(t * 3.6) * 0.07;
      targetNeckRoll = Math.sin(t * 1.1) * 0.09;
    }

    this.neckYawCur = THREE.MathUtils.lerp(this.neckYawCur, targetNeckYaw, Math.min(1, dt * 6.5));
    this.neckPitchCur = THREE.MathUtils.lerp(this.neckPitchCur, targetNeckPitch, Math.min(1, dt * 6.5));
    this.neckRollCur = THREE.MathUtils.lerp(this.neckRollCur, targetNeckRoll, Math.min(1, dt * 6.5));

    if (j.neckYaw && r.neckYaw) {
      j.neckYaw.rotation.y = r.neckYaw.y + this.neckYawCur;
    }
    if (j.neckPitch && r.neckPitch) {
      j.neckPitch.rotation.x = r.neckPitch.x + this.neckPitchCur;
      j.neckPitch.rotation.z = r.neckPitch.z + this.neckRollCur;
    }

    // B. Body breathing / rolling lean / welding forward brace!
    if (j.body && r.body) {
      const lean = this.state === 'welding_door' ? 0.14 : (moveSpeed > 0.1 ? 0.08 : 0.0);
      const bob = this.state === 'docked'
        ? 0
        : Math.sin(t * (moveSpeed > 0.1 ? 6.5 : 2.6)) * (moveSpeed > 0.1 ? 0.03 : 0.02);
      const airWiggle = (this.state === 'grabbed' || this.state === 'airborne')
        ? Math.sin(t * 11.0) * 0.12
        : (this.state === 'welding_door' ? Math.sin(t * 28.0) * 0.02 : 0);
      j.body.rotation.x = THREE.MathUtils.lerp(j.body.rotation.x, r.body.x + lean + bob, k);
      j.body.rotation.z = THREE.MathUtils.lerp(j.body.rotation.z, r.body.z + airWiggle, k);
    }

    // C. Articulated Arms & Claws!
    let l1 = 0, r1 = 0, l3 = 0, r3 = 0, clawL = 0, clawR = 0;
    if (this.state === 'docked') {
      // Arms folded cleanly back & downward inside the containment box so claws never poke out!
      l1 = 0.65;
      r1 = 0.65;
      l3 = 0.55;
      r3 = 0.55;
      clawL = 0.0;
      clawR = 0.0;
    } else if (this.state === 'waking') {
      // Unfold smoothly as shutter rolls open
      l1 = this._wokeBootFx ? 0.12 : 0.65;
      r1 = this._wokeBootFx ? 0.12 : 0.65;
      l3 = this._wokeBootFx ? 0.08 : 0.55;
      r3 = this._wokeBootFx ? 0.08 : 0.55;
      clawL = 0.04;
      clawR = 0.04;
    } else if (this.state === 'welding_door') {
      // Both arms raised firmly toward Vault 2 lock wheel, buzzing with welding arc precision!
      l1 = -0.82 + Math.sin(t * 9.0) * 0.09;
      r1 = -0.88 + Math.cos(t * 11.0) * 0.09;
      l3 = -0.22 + Math.sin(t * 14.0) * 0.14;
      r3 = -0.26 + Math.cos(t * 16.0) * 0.14;
      clawL = 0.18 + Math.abs(Math.sin(t * 18.0)) * 0.25;
      clawR = 0.20 + Math.abs(Math.cos(t * 20.0)) * 0.28;
    } else if (this.state === 'grabbed' || this.state === 'airborne') {
      l1 = -0.55 + Math.sin(t * 14.0) * 0.35;
      r1 = -0.55 + Math.cos(t * 14.0) * 0.35;
      l3 = Math.sin(t * 16.0) * 0.35;
      r3 = Math.cos(t * 16.0) * 0.35;
      clawL = 0.25 + Math.abs(Math.sin(t * 12.0)) * 0.35;
      clawR = 0.25 + Math.abs(Math.cos(t * 12.0)) * 0.35;
    } else if (this.state === 'greet') {
      r1 = -0.78 + Math.sin(t * 7.5) * 0.22;
      r3 = -0.35 + Math.sin(t * 9.5) * 0.28;
      l1 = 0.08 + Math.sin(t * 2.2) * 0.06;
      clawR = 0.22 + Math.abs(Math.sin(t * 6.5)) * 0.32;
      clawL = 0.05;
    } else if (this.state === 'work') {
      l1 = -0.22 + Math.sin(t * 3.4) * 0.14;
      r1 = -0.22 + Math.cos(t * 3.8) * 0.14;
      l3 = Math.sin(t * 5.2) * 0.22;
      r3 = Math.cos(t * 4.8) * 0.22;
      clawL = Math.abs(Math.sin(t * 5.0)) * 0.34;
      clawR = Math.abs(Math.cos(t * 6.2)) * 0.34;
    } else {
      l1 = Math.sin(t * 2.4) * 0.09;
      r1 = -Math.sin(t * 2.4) * 0.09;
      clawL = 0.06 + Math.sin(t * 1.9) * 0.05;
      clawR = 0.06 + Math.cos(t * 1.9) * 0.05;
    }

    if (j.handL1 && r.handL1) j.handL1.rotation.x = THREE.MathUtils.lerp(j.handL1.rotation.x, r.handL1.x + l1, k);
    if (j.handR1 && r.handR1) j.handR1.rotation.x = THREE.MathUtils.lerp(j.handR1.rotation.x, r.handR1.x + r1, k);
    if (j.handL3 && r.handL3) j.handL3.rotation.x = THREE.MathUtils.lerp(j.handL3.rotation.x, r.handL3.x + l3, k);
    if (j.handR3 && r.handR3) j.handR3.rotation.x = THREE.MathUtils.lerp(j.handR3.rotation.x, r.handR3.x + r3, k);

    if (j.clawL1 && r.clawL1) j.clawL1.rotation.x = THREE.MathUtils.lerp(j.clawL1.rotation.x, r.clawL1.x + clawL, k);
    if (j.clawL2 && r.clawL2) j.clawL2.rotation.x = THREE.MathUtils.lerp(j.clawL2.rotation.x, r.clawL2.x - clawL, k);
    if (j.clawR1 && r.clawR1) j.clawR1.rotation.x = THREE.MathUtils.lerp(j.clawR1.rotation.x, r.clawR1.x + clawR, k);
    if (j.clawR2 && r.clawR2) j.clawR2.rotation.x = THREE.MathUtils.lerp(j.clawR2.rotation.x, r.clawR2.x - clawR, k);

    // D. Cute dangling leg kick in mid-air
    if (j.legL && r.legL && j.legR && r.legR) {
      if (this.state === 'grabbed' || this.state === 'airborne') {
        j.legL.rotation.x = THREE.MathUtils.lerp(j.legL.rotation.x, r.legL.x + Math.sin(t * 15.0) * 0.28, k);
        j.legR.rotation.x = THREE.MathUtils.lerp(j.legR.rotation.x, r.legR.x - Math.sin(t * 15.0) * 0.28, k);
      } else {
        j.legL.rotation.x = THREE.MathUtils.lerp(j.legL.rotation.x, r.legL.x, k);
        j.legR.rotation.x = THREE.MathUtils.lerp(j.legR.rotation.x, r.legR.x, k);
      }
    }
  }
}
