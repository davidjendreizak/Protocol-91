import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { S4_FLOOR_Y } from './sector4.js';

const HOVER_Y = S4_FLOOR_Y + 2.35;

// Patrol circuit weaving around Zone C pillars & glowing cyan energy cylinders
const PATROL_WAYPOINTS = [
  new THREE.Vector3(109.0, HOVER_Y, -69.0),
  new THREE.Vector3(122.5, HOVER_Y, -70.5),
  new THREE.Vector3(122.5, HOVER_Y, -84.5),
  new THREE.Vector3(109.0, HOVER_Y, -85.5),
  new THREE.Vector3(95.5, HOVER_Y, -84.5),
  new THREE.Vector3(95.5, HOVER_Y, -70.5),
];

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Sector -4 Combat Attack Drone (from ATTACK_DRONE.blend -> /models/attack_drone.glb)
 * - First hostile enemy in BunkerGame!
 * - Patrols Zone C (Reactor Hall), acquires player on direct line-of-sight, and fires
 *   glowing Laser Impulse Projectiles!
 * - Destructible with the PX-91 Sci-Fi Pistol (or GravGun cube impacts).
 */
// Squad-wide state shared by all drones in the Reactor Hall (alert toast once, kill counter)
export const DRONE_SQUAD = { alive: 0, alerted: false };

export class AttackDroneNPC {
  constructor(scene, audio, player, ui, sector4, opts = {}) {
    DRONE_SQUAD.alive += 1;
    this.startIdx = opts.startIdx ?? 0;
    this.patrolSpeed = opts.patrolSpeed ?? 3.4;
    this.hoverOffset = opts.hoverOffset ?? 0;
    this.phase = opts.phase ?? 0;
    this.scene = scene;
    this.audio = audio;
    this.player = player;
    this.ui = ui;
    this.sector4 = sector4;

    this.group = new THREE.Group();
    this.group.name = 'NPC_AttackDrone';
    this.group.position.copy(PATROL_WAYPOINTS[this.startIdx % PATROL_WAYPOINTS.length]);
    this.group.visible = false; // Occlusion-culled until player enters Sector 4!
    this.scene.add(this.group);

    this.modelRoot = null;
    this.loaded = false;
    this.alive = true;
    this.maxHp = 160;
    this.hp = this.maxHp;

    this.state = 'patrol'; // 'patrol' | 'combat' | 'dead'
    this.wpIdx = (this.startIdx + 1) % PATROL_WAYPOINTS.length;
    this.yaw = 0;
    this.time = this.phase;
    this.fireCooldown = 0.9;
    this.losLostTimer = 0;
    this.hitFlashTimer = 0;

    // Virtual crimson scanner light (routed through main.js lightPool -> zero extra PointLight shader slots!)
    this.visorLight = {
      position: new THREE.Vector3(),
      color: new THREE.Color(0xff2218),
      intensity: 0.0,
      distance: 11.0,
      decay: 1.6,
    };

    // Laser Impulse Projectiles pool (pure MeshBasicMaterial -> 100% NaN-free in HDR Bloom!)
    this.projectiles = [];
    this.projGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.88, 8);
    this.projGeo.rotateX(Math.PI * 0.5);
    this.projMat = new THREE.MeshBasicMaterial({
      color: 0xff3b1a,
    });
    this.projHaloGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.94, 8);
    this.projHaloGeo.rotateX(Math.PI * 0.5);
    this.projHaloMat = new THREE.MeshBasicMaterial({
      color: 0xff7733,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });

    // Explosion particle pool
    this._initExplosionFX();
    this.onPlayerHit = null; // (damage) => void
  }

  _initExplosionFX() {
    // Use tiny 3D Mesh shards instead of THREE.Points to completely avoid macOS WebGL/Metal gl_PointSize black-box bug!
    const count = 36;
    const shardGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    this.shards = [];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xff7722 : 0xffdd55,
      });
      const mesh = new THREE.Mesh(shardGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shards.push({ mesh, vel: new THREE.Vector3(), life: 0 });
    }
  }

  _spawnExplosion(origin, count = 24, speedScale = 1.0) {
    let n = 0;
    for (let i = 0; i < this.shards.length && n < count; i++) {
      const s = this.shards[i];
      if (s.life <= 0) {
        s.mesh.position.set(
          origin.x + (Math.random() - 0.5) * 0.35,
          origin.y + (Math.random() - 0.5) * 0.35,
          origin.z + (Math.random() - 0.5) * 0.35
        );
        s.mesh.scale.setScalar(0.6 + Math.random() * 0.9);
        s.mesh.visible = true;
        s.vel.set(
          (Math.random() - 0.5) * 8.0 * speedScale,
          (Math.random() * 5.0 + 0.8) * speedScale,
          (Math.random() - 0.5) * 8.0 * speedScale
        );
        s.life = 0.35 + Math.random() * 0.55;
        n++;
      }
    }
  }

  /** Clone the already loaded drone model (avoids loading/parsing the GLB several times). */
  cloneModelFrom(other) {
    if (!other?.modelRoot) return false;
    const root = other.modelRoot.clone(true);
    this.modelRoot = root;
    this.group.add(root);
    this.loaded = true;
    return true;
  }

  async load() {
    const loader = new GLTFLoader();
    return new Promise((resolve) => {
      loader.load(
        './models/attack_drone.glb',
        (gltf) => {
          const root = gltf.scene;
          // Sanitize all imported Blender 5.3 meshes & materials to guarantee ZERO NaN normals/bloom black-box corruption!
          const bodyMat = new THREE.MeshStandardMaterial({ color: 0x262d36, metalness: 0.72, roughness: 0.34, side: THREE.DoubleSide });
          const gunMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, metalness: 0.82, roughness: 0.28, side: THREE.DoubleSide });
          const visorMat = new THREE.MeshStandardMaterial({
            color: 0x1a0606,
            emissive: 0xff2214,
            emissiveIntensity: 3.8,
            metalness: 0.2,
            roughness: 0.22,
            side: THREE.DoubleSide,
          });
          root.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
              if (obj.geometry) {
                obj.geometry.computeVertexNormals();
              }
              const origName = (Array.isArray(obj.material) ? obj.material[0]?.name : obj.material?.name || '').toLowerCase();
              const objN = (obj.name || '').toLowerCase();
              if (origName.includes('screen') || origName.includes('face') || objN.includes('screen')) {
                obj.material = visorMat;
              } else if (origName.includes('gun') || objN.includes('piston')) {
                obj.material = gunMat;
              } else {
                obj.material = bodyMat;
              }
            }
          });
          this.modelRoot = root;
          this.group.add(root);
          this.loaded = true;
          resolve(true);
        },
        undefined,
        (err) => {
          console.warn('AttackDrone GLB load failed, using fallback mesh:', err);
          const fallback = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.6, 1),
            new THREE.MeshStandardMaterial({ color: 0x222830, metalness: 0.8, roughness: 0.25, emissive: 0x330808 })
          );
          this.modelRoot = fallback;
          this.group.add(fallback);
          this.loaded = true;
          resolve(false);
        }
      );
    });
  }

  /** Called by viewmodel.js pistol fire raycaster! */
  checkBulletHit(raycaster, maxDist = 80) {
    if (!this.alive || !this.loaded) return null;
    const hits = raycaster.intersectObject(this.group, true);
    if (hits.length > 0 && hits[0].distance <= maxDist) {
      this.takeDamage(34, hits[0].point);
      return hits[0];
    }
    return null;
  }

  takeDamage(amount, hitPos = null) {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashTimer = 0.14;
    this.state = 'combat';
    this.losLostTimer = 0;

    const pt = hitPos || this.group.position;
    this._spawnExplosion(pt, 18, 0.55);
    this.audio?.playElectricSpark?.(this.group.position.distanceTo(this.player.pos));

    if (this.hp <= 0) {
      this.alive = false;
      this.state = 'dead';
      this.group.visible = false;
      this._spawnExplosion(this.group.position, 75, 1.3);
      this.audio?.playRobotElectricExplosion?.(this.group.position.distanceTo(this.player.pos));
      DRONE_SQUAD.alive = Math.max(0, DRONE_SQUAD.alive - 1);
      if (DRONE_SQUAD.alive === 0) {
        this.ui?.showToast('KAMPFDROHNE ZERSTÖRT — SEKTOR 4C GESICHERT!');
      } else {
        this.ui?.showToast(`KAMPFDROHNE ZERSTÖRT — NOCH ${DRONE_SQUAD.alive} VERBLEIBEND`);
      }
    }
  }

  resetForRespawn() {
    // Clear active enemy projectiles so player never gets hit right after respawn
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles = [];
    if (this.alive) {
      this.state = 'patrol';
      this.losLostTimer = 0;
      this.fireCooldown = 1.0;
    }
  }

  _fireLaserProjectile(targetPos) {
    const start = this.group.position.clone();
    start.y -= 0.15;
    const dir = new THREE.Vector3().subVectors(targetPos, start);
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize();
    // Slight natural spread so moving/strafing lets player dodge!
    dir.x += (Math.random() - 0.5) * 0.045;
    dir.y += (Math.random() - 0.5) * 0.035;
    dir.z += (Math.random() - 0.5) * 0.045;
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
    dir.normalize();

    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(this.projGeo, this.projMat));
    grp.add(new THREE.Mesh(this.projHaloGeo, this.projHaloMat));
    grp.position.copy(start);
    grp.lookAt(start.clone().add(dir));
    this.scene.add(grp);

    this.projectiles.push({
      mesh: grp,
      pos: start,
      vel: dir.multiplyScalar(23.5),
      life: 2.2,
    });

    // Sci-fi laser shot audio
    this.audio?.playGravGun?.('push');
  }

  update(dt, paused) {
    this.time += dt;
    this._updateExplosionFX(dt);
    if (paused) return;

    // Update projectiles even if drone just died
    this._updateProjectiles(dt);

    if (!this.alive || !this.loaded) {
      if (this.group.visible) this.group.visible = false;
      this.visorLight.intensity = 0;
      return;
    }

    // Occlusion-cull the 85k-tri Sector 4C Attack Drone & skip AI whenever player is outside Sector 4!
    const pPos = this.player.pos;
    const inSector4Range = (pPos.x >= 70.0 && pPos.y <= -4.0);
    if (this.group.visible !== inSector4Range) {
      this.group.visible = inSector4Range;
    }
    if (!inSector4Range) {
      this.visorLight.intensity = 0;
      return;
    }

    // Respect player's ACTUAL stance height (crouching behind 1.45m cover crates hides you 100%!)
    const targetH = this.player.crouching ? 0.78 : 1.38;
    const pEye = new THREE.Vector3(pPos.x, pPos.y + targetH, pPos.z);
    const dronePos = this.group.position;
    const distToPlayer = dronePos.distanceTo(pEye);

    // Strictly restrict engagement to Zone C (Reactor Hall) or Zone C2 (East Connector) — NEVER attack through Zone B glass!
    const inDroneZone = (pPos.z < -65.2 && pPos.x > 91.2) || (pPos.x > 111.5 && pPos.z < -49.8 && pPos.z > -66.5);
    const canSee = inDroneZone && distToPlayer <= 26.0 && this.sector4.hasLineOfSight(dronePos, pEye);

    if (canSee) {
      if (this.state !== 'combat') {
        this.state = 'combat';
        if (!DRONE_SQUAD.alerted) {
          DRONE_SQUAD.alerted = true;
          this.ui?.showToast('WARNUNG: KAMPFDROHNE ERFASST ZIEL! DECKUNG SUCHEN & PX-91 NUTZEN!', true);
        }
        this.audio?.playComputerAlert?.(false);
      }
      this.losLostTimer = 0;
    } else if (this.state === 'combat') {
      this.losLostTimer += dt;
      if (this.losLostTimer > 3.8) {
        this.state = 'patrol';
      }
    }

    if (this.state === 'patrol') {
      const wp = PATROL_WAYPOINTS[this.wpIdx];
      const toWp = new THREE.Vector3().subVectors(wp, dronePos);
      toWp.y = 0;
      const d = toWp.length();
      if (d < 0.8) {
        this.wpIdx = (this.wpIdx + 1) % PATROL_WAYPOINTS.length;
      } else {
        toWp.normalize();
        const speed = this.patrolSpeed;
        dronePos.x += toWp.x * speed * dt;
        dronePos.z += toWp.z * speed * dt;
        const desiredYaw = Math.atan2(toWp.x, toWp.z);
        this.yaw = lerpAngle(this.yaw, desiredYaw, Math.min(1, dt * 4.5));
      }
      this.visorLight.intensity = 2.6 + Math.sin(this.time * 4.0) * 0.6;
    } else if (this.state === 'combat') {
      // Face player & gently orbit/strafe while maintaining ~8-14m distance inside Zone C!
      const toP = new THREE.Vector3().subVectors(pEye, dronePos);
      const desiredYaw = Math.atan2(toP.x, toP.z);
      this.yaw = lerpAngle(this.yaw, desiredYaw, Math.min(1, dt * 7.5));

      const strafeDir = Math.sin(this.time * 0.9) > 0 ? 1 : -1;
      const rightX = Math.cos(this.yaw) * strafeDir;
      const rightZ = -Math.sin(this.yaw) * strafeDir;
      const nextX = THREE.MathUtils.clamp(dronePos.x + rightX * 1.9 * dt, 94.0, 124.5);
      const nextZ = THREE.MathUtils.clamp(dronePos.z + rightZ * 1.9 * dt, -85.5, -68.5);
      const res = this.sector4.resolveHorizontal(nextX, nextZ, dronePos.y - 0.6, 1.2, 0.75, false);
      dronePos.x = res.x;
      dronePos.z = res.z;

      this.visorLight.intensity = 5.5 + Math.sin(this.time * 16.0) * 1.5;

      // Fire laser impulse projectiles when clear line-of-sight!
      this.fireCooldown -= dt;
      if (canSee && this.fireCooldown <= 0) {
        this._fireLaserProjectile(pEye);
        this.fireCooldown = 1.05 + Math.random() * 0.45;
      }
    }

    // Hover bob + hit flash + sync virtual visor light world pos
    dronePos.y = HOVER_Y + this.hoverOffset + Math.sin(this.time * 2.6) * 0.16;
    this.group.rotation.y = this.yaw;
    this.visorLight.position.set(
      dronePos.x + Math.sin(this.yaw) * 0.55,
      dronePos.y - 0.05,
      dronePos.z + Math.cos(this.yaw) * 0.55
    );
    this.group.rotation.z = Math.sin(this.time * 1.8) * 0.04;

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      this.visorLight.color.setHex(0xffffff);
    } else {
      this.visorLight.color.setHex(0xff2218);
    }
  }

  _updateProjectiles(dt) {
    const bodyH = this.player.crouching ? 0.58 : 1.02;
    const hitRad = this.player.crouching ? 0.44 : 0.56;
    const pCenter = new THREE.Vector3(this.player.pos.x, this.player.pos.y + bodyH, this.player.pos.z);

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const prev = p.pos.clone();
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);

      let remove = p.life <= 0;

      // Check wall/cover hit FIRST so a bolt blocked by a cover crate NEVER hurts a crouching player behind it!
      if (!remove && !this.sector4.hasLineOfSight(prev, p.pos)) {
        remove = true;
        this._spawnExplosion(p.pos, 6, 0.35);
      }

      // Check player hit (never spawn particles right inside camera lens!)
      if (!remove && p.pos.distanceTo(pCenter) < hitRad && this.sector4.hasLineOfSight(p.pos, pCenter)) {
        remove = true;
        this.onPlayerHit?.(18);
      }

      if (remove) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  _updateExplosionFX(dt) {
    for (const s of this.shards) {
      if (s.life > 0) {
        s.life -= dt;
        if (s.life <= 0) {
          s.mesh.visible = false;
        } else {
          s.vel.y -= 10.5 * dt;
          s.mesh.position.addScaledVector(s.vel, dt);
          s.mesh.rotation.x += dt * 7.0;
          s.mesh.rotation.y += dt * 5.0;
          s.mesh.scale.setScalar(Math.max(0.05, s.life * 1.4));
        }
      }
    }
  }
}
