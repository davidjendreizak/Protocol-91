import * as THREE from 'three';

/**
 * Unified Floor -3 Container Collision & Stacking Solver (shared by PlayerController & GravityGunController)
 *
 * Handles:
 * 1. The 3 Open Walkable Big Containers (CHALL_Cont_L1_Open, R2_Open, L4_Open):
 *    - Exact oriented 3-wall shell (Left, Right, Back walls) + Open Front Doorway (-localZ),
 *      allowing BOTH the player AND 1.48m Half-Containers to enter cleanly without phasing through walls!
 * 2. All Closed Ground Big Containers (static L3/L5/R4 + LIVE dynamic positions of pushable L2/R1/R3).
 * 3. All 4 LIVE Dynamic Half-Containers (CHALL_HalfCont_01..04):
 *    - Solid horizontal collision for both player & other Half-Containers
 *    - Full vertical support so the player can JUMP & STAND ON TOP of Half-Containers,
 *      AND Half-Containers can stack ON TOP of each other or rest inside Open Big Containers!
 */

const HALL_FLOOR_Y = -7.68;
const OPEN_CONT_FLOOR_Y = -7.52; // 0.16m interior modular floor slab
const CONT_HW = 1.28;            // Big container half-width (2.55m / 2)
const CONT_HL = 3.10;            // Big container half-length (6.20m / 2)
const CONT_WALL_T = 0.19;        // Solid shell wall thickness
const HALF_CONT_HW = 0.74;       // Half-container half-width/depth (1.48m / 2)
const HALF_CONT_H = 1.32;        // Half-container full height

// Exact Three.js world centers & Y-rotations matching build_container_hall.py (Three.js Z = -Blender Y)
const OPEN_CONTAINERS = [
  { name: 'CHALL_Cont_L1_Open', cx: 13.2, cz: -16.5, rotY: THREE.MathUtils.degToRad(-12) },
  { name: 'CHALL_Cont_R2_Open', cx: 23.6, cz: -29.0, rotY: THREE.MathUtils.degToRad(165) },
  { name: 'CHALL_Cont_L4_Open', cx: 13.2, cz: -44.0, rotY: THREE.MathUtils.degToRad(-18) },
];

const STATIC_CLOSED_CONTAINERS = [
  { name: 'CHALL_Cont_L3_Base', cx: 12.8, cz: -34.5, rotY: THREE.MathUtils.degToRad(-6) },
  { name: 'CHALL_Cont_L5_Base', cx: 12.6, cz: -53.5, rotY: THREE.MathUtils.degToRad(0) },
  { name: 'CHALL_Cont_R4_Base', cx: 23.8, cz: -51.0, rotY: THREE.MathUtils.degToRad(-8) },
];

// Initial world centers for the 3 pushable ground containers (updated live from their mesh world positions!)
const PUSHABLE_CLOSED_DEFAULTS = [
  { name: 'CHALL_Cont_L2_Base', cx: 12.6, cz: -25.5, rotY: THREE.MathUtils.degToRad(0) },
  { name: 'CHALL_Cont_R1_Base', cx: 24.0, cz: -17.5, rotY: THREE.MathUtils.degToRad(5) },
  { name: 'CHALL_Cont_R3_Base', cx: 24.0, cz: -39.5, rotY: THREE.MathUtils.degToRad(0) },
];

function worldToLocal2D(wx, wz, cx, cz, rotY) {
  const dx = wx - cx;
  const dz = wz - cz;
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    lx: dx * c - dz * s,
    lz: dx * s + dz * c,
  };
}

function localToWorld2D(lx, lz, cx, cz, rotY) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    wx: cx + lx * c + lz * s,
    wz: cz - lx * s + lz * c,
  };
}

/** Resolves a 2D circle (lx, lz, radius) against an axis-aligned local box [minX..maxX, minZ..maxZ]. */
function pushCircleOutOfBox2D(lx, lz, r, minX, maxX, minZ, maxZ) {
  const closestX = Math.max(minX, Math.min(maxX, lx));
  const closestZ = Math.max(minZ, Math.min(maxZ, lz));
  const dx = lx - closestX;
  const dz = lz - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= r * r) return null; // No collision

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const pen = r - dist;
    return { lx: lx + (dx / dist) * pen, lz: lz + (dz / dist) * pen };
  }

  // Center is inside box -> push out along shortest axis
  const penL = Math.abs(lx - minX);
  const penR = Math.abs(maxX - lx);
  const penB = Math.abs(lz - minZ);
  const penF = Math.abs(maxZ - lz);
  const m = Math.min(penL, penR, penB, penF);
  if (m === penL) return { lx: minX - r, lz };
  if (m === penR) return { lx: maxX + r, lz };
  if (m === penB) return { lx, lz: minZ - r };
  return { lx, lz: maxZ + r };
}

export class ContainerPhysics {
  constructor() {
    this.halfContainers = []; // { obj, name }
    this.pushableClosed = PUSHABLE_CLOSED_DEFAULTS.map((d) => ({
      ...d,
      obj: null,
      origPos: new THREE.Vector3(),
      hasOrig: false,
    }));
    this._tmpBox = new THREE.Box3();
    this._tmpCenter = new THREE.Vector3();
  }

  _isSameOrDescendant(obj, ignoreObj) {
    if (!ignoreObj || !obj) return false;
    if (obj === ignoreObj) return true;
    let p = obj.parent;
    while (p) {
      if (p === ignoreObj) return true;
      p = p.parent;
    }
    p = ignoreObj.parent;
    while (p) {
      if (p === obj) return true;
      p = p.parent;
    }
    return false;
  }

  registerBunker(bunkerRoot) {
    this.halfContainers = [];
    if (!bunkerRoot) return;

    bunkerRoot.traverse((obj) => {
      if (!obj.isMesh && !obj.isGroup) return;
      if (obj.name.startsWith('CHALL_HalfCont_')) {
        // CRITICAL: Multi-material glTF meshes export as a parent Group (CHALL_HalfCont_01)
        // with child Meshes (CHALL_HalfCont_01_1..4). Register ONLY the top-level container
        // root so a container NEVER collides with its own child meshes!
        let hasHalfContAncestor = false;
        let p = obj.parent;
        while (p) {
          if (p.name && p.name.startsWith('CHALL_HalfCont_')) {
            hasHalfContAncestor = true;
            break;
          }
          p = p.parent;
        }
        if (!hasHalfContAncestor && !this.halfContainers.some((h) => h.obj === obj)) {
          this.halfContainers.push({ obj, name: obj.name });
        }
      }
      const pEntry = this.pushableClosed.find((p) => p.name === obj.name);
      if (pEntry) {
        pEntry.obj = obj;
        pEntry.origPos.copy(obj.position);
        pEntry.hasOrig = true;
      }
    });
  }

  _getPushableWorldCenter(p) {
    if (p.obj && p.hasOrig) {
      // Delta from original Blender export position (works even if mesh origin is at 0,0,0!)
      return {
        cx: p.cx + (p.obj.position.x - p.origPos.x),
        cz: p.cz + (p.obj.position.z - p.origPos.z),
        rotY: p.rotY,
      };
    }
    return { cx: p.cx, cz: p.cz, rotY: p.rotY };
  }

  _getHalfContBox(hc) {
    this._tmpBox.setFromObject(hc.obj);
    this._tmpBox.getCenter(this._tmpCenter);
    return {
      cx: this._tmpCenter.x,
      cz: this._tmpCenter.z,
      minY: this._tmpBox.min.y,
      maxY: this._tmpBox.max.y,
      hw: HALF_CONT_HW,
    };
  }

  /**
   * If (x, z) is inside or right at the entrance of one of the 3 Open Big Containers,
   * returns that container's orientation `rotY` so carried Half-Containers auto-align parallel
   * to the container walls (eliminating diagonal corner clipping!).
   */
  getOpenContainerAlignment(x, z) {
    for (const oc of OPEN_CONTAINERS) {
      const { lx, lz } = worldToLocal2D(x, z, oc.cx, oc.cz, oc.rotY);
      if (Math.abs(lx) <= CONT_HW + 0.6 && lz >= -CONT_HL - 1.2 && lz <= CONT_HL + 0.2) {
        return oc.rotY;
      }
    }
    return null;
  }

  /**
   * Computes the exact supporting floor height at (x, z) for a body whose bottom is at `curBottomY`.
   * Supports:
   * - Main Floor -3 floor (-7.68)
   * - Open Big Container interior floor (-7.52)
   * - Standing/stacking ON TOP of any Half-Container (excluding `ignoreObj`)!
   */
  getSupportHeight(x, z, curBottomY, radius = 0.34, ignoreObj = null) {
    let floorY = HALL_FLOOR_Y;

    // 1. Inside one of the 3 Open Big Containers -> slightly raised interior modular floor (-7.52)
    for (const oc of OPEN_CONTAINERS) {
      const { lx, lz } = worldToLocal2D(x, z, oc.cx, oc.cz, oc.rotY);
      if (Math.abs(lx) <= CONT_HW - 0.14 && lz >= -CONT_HL - 0.15 && lz <= CONT_HL - 0.14) {
        floorY = Math.max(floorY, OPEN_CONT_FLOOR_Y);
      }
    }

    // 2. Standing or stacking ON TOP of any Half-Container!
    for (const hc of this.halfContainers) {
      if (!hc.obj || !hc.obj.visible || this._isSameOrDescendant(hc.obj, ignoreObj)) continue;
      const b = this._getHalfContBox(hc);
      const pad = b.hw + radius * 0.45;
      if (Math.abs(x - b.cx) <= pad && Math.abs(z - b.cz) <= pad) {
        // Tight threshold prevents side-by-side containers from snapping onto each other
        if (curBottomY >= b.maxY - 0.28) {
          floorY = Math.max(floorY, b.maxY);
        }
      }
    }

    return floorY;
  }

  /**
   * Resolves horizontal (X, Z) collision for a circle (player OR half-container) against:
   * - All 3 Open Big Containers' 3 solid walls (leaving the front doorway -localZ completely open!)
   * - All Closed Ground Big Containers (static + live shoved positions)
   * - All Dynamic Half-Containers (if body is below their top surface!)
   * Returns adjusted { x, z }.
   */
  resolveHorizontal(x, z, bottomY, height, radius, ignoreObj = null) {
    let rx = x;
    let rz = z;
    const topY = bottomY + height;

    // 1. Open Big Containers: 3 solid walls (Left, Right, Back), open doorway at -CONT_HL!
    if (bottomY < -4.95) {
      for (const oc of OPEN_CONTAINERS) {
        let { lx, lz } = worldToLocal2D(rx, rz, oc.cx, oc.cz, oc.rotY);
        // Quick broadphase reject
        if (Math.abs(lx) > CONT_HW + radius + 0.35 || Math.abs(lz) > CONT_HL + radius + 0.35) continue;

        let changed = false;
        // Left solid wall (outer -CONT_HW .. inner -CONT_HW + CONT_WALL_T)
        let hit = pushCircleOutOfBox2D(lx, lz, radius, -CONT_HW, -CONT_HW + CONT_WALL_T, -CONT_HL, CONT_HL);
        if (hit) { lx = hit.lx; lz = hit.lz; changed = true; }
        // Right solid wall
        hit = pushCircleOutOfBox2D(lx, lz, radius, CONT_HW - CONT_WALL_T, CONT_HW, -CONT_HL, CONT_HL);
        if (hit) { lx = hit.lx; lz = hit.lz; changed = true; }
        // Back solid wall (+CONT_HL in Three.js)
        hit = pushCircleOutOfBox2D(lx, lz, radius, -CONT_HW, CONT_HW, CONT_HL - CONT_WALL_T, CONT_HL);
        if (hit) { lx = hit.lx; lz = hit.lz; changed = true; }

        // If inside the interior corridor of the open container, enforce clean inner wall clamp so
        // left & right walls NEVER fight each other!
        const inInteriorZ = lz > -CONT_HL + 0.15 && lz < CONT_HL - CONT_WALL_T;
        const inInteriorX = Math.abs(lx) < CONT_HW - CONT_WALL_T;
        if (inInteriorZ && inInteriorX) {
          const maxInnerX = Math.max(0.05, (CONT_HW - CONT_WALL_T) - radius);
          const maxInnerZ = (CONT_HL - CONT_WALL_T) - radius;
          if (lx < -maxInnerX) { lx = -maxInnerX; changed = true; }
          if (lx > maxInnerX) { lx = maxInnerX; changed = true; }
          if (lz > maxInnerZ) { lz = maxInnerZ; changed = true; }
        }

        if (changed) {
          const w = localToWorld2D(lx, lz, oc.cx, oc.cz, oc.rotY);
          rx = w.wx;
          rz = w.wz;
        }
      }

      // 2. Closed Ground Big Containers (static + live pushable!)
      const allClosed = [
        ...STATIC_CLOSED_CONTAINERS,
        ...this.pushableClosed.map((p) => this._getPushableWorldCenter(p)),
      ];
      for (const cc of allClosed) {
        const { lx, lz } = worldToLocal2D(rx, rz, cc.cx, cc.cz, cc.rotY);
        if (Math.abs(lx) > CONT_HW + radius + 0.3 || Math.abs(lz) > CONT_HL + radius + 0.3) continue;
        const hit = pushCircleOutOfBox2D(lx, lz, radius, -CONT_HW, CONT_HW, -CONT_HL, CONT_HL);
        if (hit) {
          const w = localToWorld2D(hit.lx, hit.lz, cc.cx, cc.cz, cc.rotY);
          rx = w.wx;
          rz = w.wz;
        }
      }
    }

    // 3. Dynamic Half-Containers (solid sides when vertically overlapping!)
    for (const hc of this.halfContainers) {
      if (!hc.obj || !hc.obj.visible || this._isSameOrDescendant(hc.obj, ignoreObj)) continue;
      const b = this._getHalfContBox(hc);
      // Skip horizontal pushout if body is cleanly above the top surface (standing/stacking on top!)
      if (bottomY >= b.maxY - 0.14 || topY <= b.minY + 0.08) continue;

      const hit = pushCircleOutOfBox2D(
        rx,
        rz,
        radius,
        b.cx - b.hw,
        b.cx + b.hw,
        b.cz - b.hw,
        b.cz + b.hw
      );
      if (hit) {
        rx = hit.lx;
        rz = hit.lz;
      }
    }

    return { x: rx, z: rz };
  }
}
