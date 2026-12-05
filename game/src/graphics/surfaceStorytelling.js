import * as THREE from 'three';
import { SCIFI_PALETTE, createSectorPlaqueTexture, create3DWallSign } from './scifiTheme.js';

/**
 * Surface Storytelling & PBR Decals Manager
 * Adds high-craft, UV-stretch-free visual storytelling details across the bunker:
 * - Matte baseboard grime & damp staining strips along walls and corners
 * - Floor boot scuffs & realistic glossy oil/condensation patches (roughness contrast: 0.16 wet vs 0.88 dry!)
 * - Crisp stenciled industrial warning signage ("SECTOR 09 // AIRLOCK 12", "CAUTION // HIGH VOLTAGE",
 *   "SUB-LEVEL -3 // CARGO BAY")
 * - Fully zone-culled & live A/B toggleable via `GraphicsSettings.get('surfaceDetailsEnabled')`.
 */

function makeBaseboardGrimeTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 128);

  // Soft vertical grime gradient strongest at floor seam (y=128 -> y=0)
  const grad = ctx.createLinearGradient(0, 128, 0, 0);
  grad.addColorStop(0.0, 'rgba(10, 13, 16, 0.72)');
  grad.addColorStop(0.28, 'rgba(14, 18, 20, 0.42)');
  grad.addColorStop(0.65, 'rgba(18, 22, 24, 0.14)');
  grad.addColorStop(1.0, 'rgba(18, 22, 24, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  // Subtle vertical damp drip streaks & dust mottling
  let seed = 9101;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 65; i++) {
    const x = rnd() * 512;
    const w = 6 + rnd() * 28;
    const h = 24 + rnd() * 82;
    const a = 0.06 + rnd() * 0.14;
    const g = ctx.createRadialGradient(x, 128, 2, x, 128 - h * 0.4, h);
    g.addColorStop(0, `rgba(8, 10, 11, ${a})`);
    g.addColorStop(1, 'rgba(8, 10, 11, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - w, 128 - h, w * 2, h);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeOilAndScuffTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  let seed = 4291;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Organic dark oil / moisture stain blobs (no artificial straight lines!)
  for (let i = 0; i < 16; i++) {
    const x = 68 + rnd() * 120;
    const y = 68 + rnd() * 120;
    const r = 20 + rnd() * 52;
    const g = ctx.createRadialGradient(x, y, r * 0.12, x, y, r);
    g.addColorStop(0, 'rgba(8, 11, 14, 0.56)');
    g.addColorStop(0.58, 'rgba(12, 16, 20, 0.28)');
    g.addColorStop(1, 'rgba(12, 16, 20, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWarningStencilTexture(opts) {
  return createSectorPlaqueTexture(1024, 320, {
    accentColor: SCIFI_PALETTE.yellow,
    ...opts,
  });
}

export class SurfaceStorytellingManager {
  constructor(scene, renderer, settings) {
    this.scene = scene;
    this.renderer = renderer;
    this.settings = settings;

    this.root = new THREE.Group();
    this.root.name = 'GFX_SurfaceStorytelling';
    this.scene.add(this.root);

    this.zoneGroups = {
      MAIN: new THREE.Group(),
      CORR: new THREE.Group(),
      HALL2: new THREE.Group(),
      HALL3: new THREE.Group(),
    };
    for (const [k, g] of Object.entries(this.zoneGroups)) {
      g.name = `STORY_Decals_${k}`;
      this.root.add(g);
    }

    this._textures = [];
    this._materials = [];
    this._geometries = [];

    this._buildDecals();
    this.applySettings();

    this._unsub = settings.subscribe((key) => {
      if (key === 'preset' || key === 'surfaceDetailsEnabled') {
        this.applySettings();
      }
    });
  }

  _makeDecalMat(tex, { roughness = 0.88, metalness = 0.05, opacity = 0.92 } = {}) {
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this._textures.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      opacity,
      roughness,
      metalness,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this._materials.push(mat);
    return mat;
  }

  _addPlane(zoneKey, mat, pos, rot, size) {
    const geo = new THREE.PlaneGeometry(size[0], size[1]);
    this._geometries.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.receiveShadow = true;
    m.castShadow = false;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    this.zoneGroups[zoneKey].add(m);
    return m;
  }

  _addSign(zoneKey, mat, pos, rot, size) {
    const signGrp = create3DWallSign(size[0], size[1], mat);
    signGrp.position.set(pos[0], pos[1], pos[2]);
    signGrp.rotation.set(rot[0], rot[1], rot[2]);
    this.zoneGroups[zoneKey].add(signGrp);
    return signGrp;
  }

  _buildDecals() {
    const grimeTex = makeBaseboardGrimeTexture();
    const oilTex = makeOilAndScuffTexture();

    // Matte dusty baseboard grime (roughness 0.90) vs glossy oil/moisture patches (roughness 0.16!)
    const grimeMat = this._makeDecalMat(grimeTex, { roughness: 0.90, metalness: 0.0, opacity: 0.72 });
    const oilMat = this._makeDecalMat(oilTex, { roughness: 0.16, metalness: 0.12, opacity: 0.78 });
    const scuffMat = this._makeDecalMat(oilTex, { roughness: 0.86, metalness: 0.0, opacity: 0.45 });

    // Unified Swiss Neo-Industrial Sci-Fi 3D Wall Sign Plaques (White / Graphite / Industrial Yellow!)
    const makeSignFaceMat = (opts) => {
      const tex = makeWarningStencilTexture(opts);
      tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      this._textures.push(tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.36,
        metalness: 0.14,
      });
      this._materials.push(mat);
      return mat;
    };
    const signAirlock = makeSignFaceMat({
      code: '001',
      title: 'AIRLOCK 12',
      subtext: 'SECTOR / S01 // PRESSURIZED BULKHEAD',
      gate: 'GATE Z1',
      badge: '12',
      status: 'ACTIVE',
    });
    const signAirlock2 = makeSignFaceMat({
      code: '002',
      title: 'AIRLOCK 13',
      subtext: 'SECTOR / S02 // ELEVATOR HALL FLOOR -2',
      gate: 'GATE Z2',
      badge: '13',
      status: 'SEC-13',
    });
    const signVoltage = makeSignFaceMat({
      code: 'F-2',
      title: 'HIGH VOLTAGE',
      subtext: 'SECTOR / F-2 // ELEVATOR DRIVE FAULT',
      gate: 'FLOOR -2',
      badge: 'HV',
      status: 'CAUTION',
      statusColor: SCIFI_PALETTE.err,
    });
    const signCargo = makeSignFaceMat({
      code: '003',
      title: 'CARGO BAY',
      subtext: 'SECTOR / S03 // HEAVY FREIGHT HANGAR',
      gate: 'LEVEL -3',
      badge: '03',
      status: 'HANGAR',
    });
    const signConduit = makeSignFaceMat({
      code: 'B09',
      title: 'CONDUIT B-09',
      subtext: 'SECTOR / S01 // MAIN POWER FEED',
      gate: 'PWR-01',
      badge: '09',
      status: '230V OK',
    });

    // ─── 1. MAIN ROOM (Three.js X[-4..4], Y[0..3.15], Z[-4.8..4.8]) ─────────
    // Baseboard grime strips hugging North, South, West walls
    this._addPlane('MAIN', grimeMat, [0.0, 0.16, -4.74], [0, 0, 0], [7.6, 0.32]);
    this._addPlane('MAIN', grimeMat, [0.0, 0.16,  4.74], [0, Math.PI, 0], [7.6, 0.32]);
    this._addPlane('MAIN', grimeMat, [-3.94, 0.16, 0.0], [0, Math.PI * 0.5, 0], [9.2, 0.32]);
    // Glossy oil/moisture stain near Vault Door 1 hydraulic pistons + matte floor scuffs
    this._addPlane('MAIN', oilMat, [3.35, 0.004, -0.25], [-Math.PI * 0.5, 0, 0.4], [1.25, 1.05]);
    this._addPlane('MAIN', scuffMat, [0.65, 0.004, -1.85], [-Math.PI * 0.5, 0, -0.7], [1.6, 1.3]);
    this._addPlane('MAIN', scuffMat, [1.95, 0.004, -3.55], [-Math.PI * 0.5, 0, 0.3], [1.1, 0.9]);
    // 3D Framed Recessed Wall Signs (cleanly bolted onto bulkhead walls!)
    this._addSign('MAIN', signAirlock, [3.96, 2.66, -0.25], [0, -Math.PI * 0.5, 0], [0.96, 0.30]);
    this._addSign('MAIN', signConduit, [-3.96, 1.72, -3.45], [0, Math.PI * 0.5, 0], [0.76, 0.24]);

    // ─── 2. CORRIDOR (Three.js X[4..12.2], Z[-1.82..1.32]) ───────────────────
    this._addPlane('CORR', grimeMat, [8.1, 0.15, -1.78], [0, 0, 0], [7.6, 0.30]);
    this._addPlane('CORR', grimeMat, [8.1, 0.15,  1.28], [0, Math.PI, 0], [7.6, 0.30]);
    this._addPlane('CORR', scuffMat, [7.8, 0.004, -0.25], [-Math.PI * 0.5, 0, 0.1], [2.4, 1.2]);
    this._addPlane('CORR', oilMat, [11.4, 0.004, -0.55], [-Math.PI * 0.5, 0, 1.1], [1.1, 0.9]);
    // Crisp 3D Airlock 13 wall sign bolted cleanly above Vault Door 2!
    this._addSign('CORR', signAirlock2, [11.96, 2.58, -0.25], [0, -Math.PI * 0.5, 0], [0.96, 0.30]);

    // ─── 3. FLOOR -2 ELEVATOR HALLWAY (Three.js X[12.2..24.6], Z[-2.55..2.15]) ──
    this._addPlane('HALL2', grimeMat, [18.4, 0.16, -2.50], [0, 0, 0], [11.8, 0.32]);
    // Glossy oil & scorch stain right under the malfunctioning sparking middle elevator door!
    this._addPlane('HALL2', oilMat, [18.4, 0.004, 1.55], [-Math.PI * 0.5, 0, 0.2], [1.65, 1.25]);
    this._addPlane('HALL2', scuffMat, [15.4, 0.004, 0.25], [-Math.PI * 0.5, 0, -0.4], [1.8, 1.3]);
    // Crisp 3D high-voltage maintenance wall sign bolted against HALL_WallsMain (Z=2.14)
    this._addSign('HALL2', signVoltage, [16.48, 1.76, 2.14], [0, Math.PI, 0], [0.84, 0.27]);

    // ─── 4. FLOOR -3 CONTAINER HALL (Three.js X[5.4..31.4], Y=-7.68, Z[-64..-6]) ──
    // Crisp 3D Cargo Bay Sector 03 wall sign above the Container Hall Entry Portal
    this._addSign('HALL3', signCargo, [18.4, -3.55, -5.94], [0, Math.PI, 0], [2.6, 0.78]);
    // Glossy oil & condensation puddles on the wet hangar epoxy floor (strong specular contrast!)
    this._addPlane('HALL3', oilMat, [16.8, -7.674, -14.5], [-Math.PI * 0.5, 0, 0.5], [3.2, 2.6]);
    this._addPlane('HALL3', oilMat, [20.4, -7.674, -27.5], [-Math.PI * 0.5, 0, -0.8], [3.6, 2.8]);
    this._addPlane('HALL3', oilMat, [16.2, -7.674, -41.0], [-Math.PI * 0.5, 0, 1.2], [3.4, 2.5]);
    this._addPlane('HALL3', scuffMat, [18.4, -7.674, -9.5], [-Math.PI * 0.5, 0, 0.0], [3.0, 2.2]);
    this._addPlane('HALL3', scuffMat, [18.4, -7.674, -34.0], [-Math.PI * 0.5, 0, 0.3], [3.2, 2.6]);
  }

  applySettings() {
    const enabled = !!this.settings.get('surfaceDetailsEnabled');
    this.root.visible = enabled;
  }

  updateZoneVisibility(playerPos, { titleScreen = false } = {}) {
    if (!this.settings.get('surfaceDetailsEnabled')) return;
    if (titleScreen) {
      this.zoneGroups.MAIN.visible = false;
      this.zoneGroups.CORR.visible = false;
      this.zoneGroups.HALL2.visible = true;
      this.zoneGroups.HALL3.visible = false;
      return;
    }
    if (!playerPos) return;
    const inHall = playerPos.y <= -4.5;
    this.zoneGroups.MAIN.visible = !inHall && playerPos.x < 14.0;
    this.zoneGroups.CORR.visible = !inHall;
    this.zoneGroups.HALL2.visible = !inHall && playerPos.x > 4.0;
    this.zoneGroups.HALL3.visible = inHall;
  }

  dispose() {
    this._unsub?.();
    this._geometries.forEach((g) => g.dispose());
    this._materials.forEach((m) => m.dispose());
    this._textures.forEach((t) => t.dispose());
    this.scene.remove(this.root);
  }
}
