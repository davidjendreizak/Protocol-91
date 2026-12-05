import * as THREE from 'three';
import { t, onLangChange } from './i18n.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  SCIFI_PALETTE,
  SCIFI_FONT,
  pathChamferRect,
  drawDiagHatch,
  drawCornerBrackets,
  drawBarcode,
  drawSciFiOSFrame,
  drawSectorPlaque,
  create3DWallSign,
} from './graphics/scifiTheme.js';

/**
 * SECTOR -4 (v2 Visual & Gameplay Overhaul):
 * - Unobstructed Container Hall doorway (ZERO floor Z-fighting!)
 * - High-detail Sci-Fi Maintenance Tunnel (chamfered structural ribs, side railings,
 *   modular lit grated floor, overhead conduits & dramatic Red atmospheric lighting!)
 * - Corridor-style Modular Sci-Fi Complex (proper world-scale UVs, ribs, ceiling vents,
 *   lit floor grates, glowing cyan/orange accents — spaceship-corridor-kit inspired!)
 * - Dark Green Bio-Sci-Fi Prototype Lab (LAB_1_2 / LAB_1_3 inspired: dark emerald lighting,
 *   6 Glass Containment Cylinders with green liquid & floating unknown specimens,
 *   1 breached cylinder with shattered glass & green puddle, orange wall rings, lab furniture!)
 * - Full-length raycasted Laser Barriers (redirected beams ALWAYS reach the walls!)
 *   and Prism-Cube Laser Puzzle + Blue/Orange Energy Barriers!
 */

export const S4_FLOOR_Y = -7.68;

function makeCanvasTex(w, h, drawFn, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  return tex;
}

/** Scales box UVs cleanly to world meters so wall/floor panels NEVER stretch! */
function applyWorldBoxUV(geo, w, h, d, tileSize = 2.0) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (ny > 0.5) {
      uv.setXY(i, (x + w * 0.5) / tileSize, (z + d * 0.5) / tileSize);
    } else if (nx > 0.5) {
      uv.setXY(i, (z + d * 0.5) / tileSize, (y + h * 0.5) / tileSize);
    } else {
      uv.setXY(i, (x + w * 0.5) / tileSize, (y + h * 0.5) / tileSize);
    }
  }
  uv.needsUpdate = true;
}

function createMaterials() {
  // 1. Clean Raw Brushed Industrial Steel Texture (NO fake 2D painted rectangles — real 3D geometry provides all panels & seams!)
  const scifiWallTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#20262e';
    ctx.fillRect(0, 0, w, h);
    // Subtle anisotropic brushed metal grain + soft industrial micro-variation only
    for (let i = 0; i < 4500; i++) {
      const v = 26 + Math.floor(Math.random() * 20);
      ctx.fillStyle = `rgba(${v},${v + 3},${v + 6},0.22)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 14 + Math.random() * 48, 1);
    }
  });

  // Clean Matte Light-Slate Sci-Fi Armor Plate Material (matches the upper Bunker's crisp SCIFI_Panels look!)
  const armorPlateTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#6c7782';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const v = 96 + Math.floor(Math.random() * 28);
      ctx.fillStyle = `rgba(${v},${v + 4},${v + 8},0.16)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 12 + Math.random() * 44, 1 + Math.random() * 2);
    }
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = 'rgba(20,26,32,0.06)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 4 + Math.random() * 14, 4 + Math.random() * 14);
    }
  });

  const scifiWallBump = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3500; i++) {
      const v = 112 + Math.floor(Math.random() * 32);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 10 + Math.random() * 36, 1);
    }
  });

  // 2. Modular Sci-Fi Corridor Floor Tile (Spaceship Kit — Image 7 & 13!)
  const scifiFloorTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#1d2228';
    ctx.fillRect(0, 0, w, h);
    for (let gy = 0; gy < 2; gy++) {
      for (let gx = 0; gx < 2; gx++) {
        const ox = gx * 256;
        const oy = gy * 256;
        ctx.fillStyle = '#333b44';
        ctx.fillRect(ox + 6, oy + 6, 244, 244);
        ctx.strokeStyle = '#47525e';
        ctx.lineWidth = 3;
        ctx.strokeRect(ox + 16, oy + 16, 224, 224);
        // Subtle anti-slip micro dots
        ctx.fillStyle = 'rgba(255,255,255,0.04)';
        for (let dy = 28; dy < 230; dy += 20) {
          for (let dx = 28; dx < 230; dx += 20) {
            ctx.fillRect(ox + dx, oy + dy, 4, 4);
          }
        }
        // Corner fasteners
        ctx.fillStyle = '#606d7a';
        ctx.fillRect(ox + 12, oy + 12, 6, 6);
        ctx.fillRect(ox + 238, oy + 12, 6, 6);
        ctx.fillRect(ox + 12, oy + 238, 6, 6);
        ctx.fillRect(ox + 238, oy + 238, 6, 6);
      }
    }
  });

  // 3. Sci-Fi Grated Metal Floor Runner (Image 7 & 13)
  const grateTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#12161c';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#4f5d6b';
    ctx.lineWidth = 3;
    for (let i = 0; i < w; i += 12) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
    }
  });

  // 4. Clinical Bio-Lab Wall Panel (LAB_1_2 & LAB_1_3 — grimy off-white with dark baseboard & power rail!)
  const bioLabWallTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#a8b2a9';
    ctx.fillRect(0, 0, w, h);
    // Subtle grimy stains
    for (let i = 0; i < 1600; i++) {
      const a = 0.02 + Math.random() * 0.04;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(30,45,35,${a})` : `rgba(220,230,220,${a})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 4 + Math.random() * 14, 4 + Math.random() * 14);
    }
    // Vertical panel seam
    ctx.strokeStyle = '#6c766d';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(w * 0.5, 0); ctx.lineTo(w * 0.5, h); ctx.stroke();
    // Upper crown trim
    ctx.fillStyle = '#8b968d';
    ctx.fillRect(0, 0, w, 26);
    // Mid-wall horizontal power conduit rail (just like LAB_1_2!)
    ctx.fillStyle = '#7e8a80';
    ctx.fillRect(0, h * 0.58, w, 22);
    ctx.strokeStyle = '#4e5850';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, h * 0.58, w, 22);
    // Dark charcoal baseboard trim at bottom
    ctx.fillStyle = '#242926';
    ctx.fillRect(0, h * 0.90, w, h * 0.10);
  });

  // 5. Clinical Bio-Lab Tiled Floor (Image 10 — dirty clinical square tiles!)
  const bioLabFloorTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#8e968e';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const s = 134 + Math.floor(Math.random() * 12);
        ctx.fillStyle = `rgb(${s},${s + 4},${s - 2})`;
        ctx.fillRect(x * 128 + 2, y * 128 + 2, 124, 124);
      }
    }
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = 'rgba(20,32,22,0.05)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 10, 3 + Math.random() * 10);
    }
    ctx.strokeStyle = '#3d443e';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
  });

  // 6. Bio-Lab Acoustic Grid Ceiling (LAB_1_2 / LAB_1_3!)
  const bioLabCeilTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#6a746c';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2c332d';
    ctx.lineWidth = 5;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
  });

  // 7. Yellow/Black Hazard Stripes
  const hazardTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d9a41e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#181a1c';
    for (let i = -h; i < w + h; i += 48) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i + 24, 0);
      ctx.lineTo(i + 24 - h, h); ctx.lineTo(i - h, h);
      ctx.closePath(); ctx.fill();
    }
  });

  // 8. Blue Sci-Fi Cargo Cube Texture (MNF 4471-C / LOAD 220 KG)
  const cargoCubeTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#5c85a6';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#8fa0ad';
    ctx.lineWidth = 34;
    ctx.strokeRect(17, 17, w - 34, h - 34);
    ctx.fillStyle = '#263847';
    ctx.font = 'bold 42px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MNF 4471-C', w / 2, h * 0.48);
    ctx.font = 'bold 34px monospace';
    ctx.fillText('LOAD 220 KG', w / 2, h * 0.58);
    ctx.fillStyle = '#9cf5ff';
    ctx.fillRect(w * 0.24, h * 0.78, w * 0.16, 12);
    ctx.fillRect(w * 0.60, h * 0.78, w * 0.16, 12);
  });

  // 9. Prism / Mirror Cube Texture
  const prismCubeTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#dce6ef';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2d3a45';
    ctx.lineWidth = 38;
    ctx.strokeRect(19, 19, w - 38, h - 38);
    ctx.fillStyle = '#0e2836';
    ctx.beginPath(); ctx.arc(w / 2, h / 2, 115, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2ee8ff'; ctx.lineWidth = 10; ctx.stroke();
    ctx.fillStyle = '#5cf2ff';
    ctx.beginPath(); ctx.arc(w / 2, h / 2, 48, 0, Math.PI * 2); ctx.fill();
  });

  // 10. Deflector Box Texture
  const deflectorTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#39444e';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d49a2a';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, w - 18, h - 18);
    ctx.fillStyle = '#99b0c2';
    ctx.fillRect(46, 46, w - 92, h - 92);
    ctx.strokeStyle = '#ff4422';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(64, 128); ctx.lineTo(192, 128);
    ctx.moveTo(128, 64); ctx.lineTo(128, 192);
    ctx.stroke();
  });

  // 11. Heavy Brushed Weathered Gunmetal Steel for Heroic Sector -4 Armored Blast Door
  const blastSteelTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#2a2e33';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3800; i++) {
      const bright = Math.random() > 0.52;
      const v = bright ? (62 + Math.floor(Math.random() * 28)) : (24 + Math.floor(Math.random() * 18));
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.18)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 8 + Math.random() * 26, 2 + Math.random() * 4);
    }
    ctx.strokeStyle = 'rgba(130,142,154,0.14)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 40); ctx.stroke();
    }
  });

  return {
    scifiWall: new THREE.MeshStandardMaterial({ map: scifiWallTex, bumpMap: scifiWallBump, bumpScale: 0.018, roughness: 0.52, metalness: 0.48 }),
    armorPlate: new THREE.MeshStandardMaterial({ map: armorPlateTex, bumpMap: scifiWallBump, bumpScale: 0.015, roughness: 0.38, metalness: 0.52 }),
    trimAmber: new THREE.MeshStandardMaterial({ color: 0xc27b2a, roughness: 0.36, metalness: 0.42 }),
    scifiFloor: new THREE.MeshStandardMaterial({ map: scifiFloorTex, bumpMap: scifiFloorTex, bumpScale: 0.025, roughness: 0.36, metalness: 0.42 }),
    grateFloor: new THREE.MeshStandardMaterial({ map: grateTex, roughness: 0.42, metalness: 0.78 }),
    bioLabWall: new THREE.MeshStandardMaterial({ map: bioLabWallTex, roughness: 0.55, metalness: 0.14 }),
    bioLabFloor: new THREE.MeshStandardMaterial({ map: bioLabFloorTex, roughness: 0.34, metalness: 0.16 }),
    bioLabCeil: new THREE.MeshStandardMaterial({ map: bioLabCeilTex, roughness: 0.65, metalness: 0.15 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x222931, roughness: 0.35, metalness: 0.80 }),
    chromeRail: new THREE.MeshStandardMaterial({ color: 0x9aa8b6, roughness: 0.22, metalness: 0.88 }),
    pillarDark: new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.40, metalness: 0.68 }),
    yellowPipe: new THREE.MeshStandardMaterial({ color: 0xd49b1a, roughness: 0.38, metalness: 0.45 }),
    hazard: new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.55, metalness: 0.2 }),
    doorLeaf: new THREE.MeshStandardMaterial({ color: 0x35404d, roughness: 0.34, metalness: 0.78 }),
    doorDefective: new THREE.MeshStandardMaterial({ color: 0x453232, roughness: 0.48, metalness: 0.70 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xaad8e6,
      transparent: true,
      opacity: 0.20,
      roughness: 0.08,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    bioGlass: new THREE.MeshPhysicalMaterial({
      color: 0x66ff99,
      transparent: true,
      opacity: 0.26,
      roughness: 0.08,
      metalness: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    bioLiquid: new THREE.MeshStandardMaterial({
      color: 0x18c456,
      emissive: 0x14d455,
      emissiveIntensity: 1.65,
      transparent: true,
      opacity: 0.44,
      roughness: 0.12,
      depthWrite: false,
    }),
    bioPuddle: new THREE.MeshStandardMaterial({
      color: 0x106828,
      emissive: 0x0ea83d,
      emissiveIntensity: 0.85,
      roughness: 0.08,
      metalness: 0.15,
      transparent: true,
      opacity: 0.88,
    }),
    specimenSil: new THREE.MeshStandardMaterial({
      color: 0x162b1c,
      roughness: 0.55,
      metalness: 0.1,
    }),
    ledWhite: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdff4ff, emissiveIntensity: 4.2, roughness: 0.15 }),
    ledCyan: new THREE.MeshStandardMaterial({ color: 0x4ef0ff, emissive: 0x22d8ff, emissiveIntensity: 4.8, roughness: 0.15 }),
    ledOrange: new THREE.MeshStandardMaterial({ color: 0xffaa33, emissive: 0xff7711, emissiveIntensity: 5.5, roughness: 0.15 }),
    ledRed: new THREE.MeshStandardMaterial({ color: 0xff2a1c, emissive: 0xff160e, emissiveIntensity: 5.2, roughness: 0.15 }),
    ledGreen: new THREE.MeshStandardMaterial({ color: 0x33ff77, emissive: 0x1ee85a, emissiveIntensity: 4.5, roughness: 0.15 }),
    energyTube: new THREE.MeshStandardMaterial({
      color: 0x6ef6ff,
      emissive: 0x28e2ff,
      emissiveIntensity: 3.4,
      transparent: true,
      opacity: 0.85,
      roughness: 0.12,
    }),
    cargoCube: new THREE.MeshStandardMaterial({ map: cargoCubeTex, roughness: 0.36, metalness: 0.35 }),
    prismCube: new THREE.MeshStandardMaterial({ map: prismCubeTex, roughness: 0.24, metalness: 0.55 }),
    deflectorBox: new THREE.MeshStandardMaterial({ map: deflectorTex, roughness: 0.32, metalness: 0.72 }),
    blastSteel: new THREE.MeshStandardMaterial({ map: blastSteelTex, roughness: 0.42, metalness: 0.78 }),
    blastObsidian: new THREE.MeshStandardMaterial({ color: 0x111316, roughness: 0.52, metalness: 0.55 }),
    warmPodLight: new THREE.MeshStandardMaterial({ color: 0xfff8e6, emissive: 0xfff2cc, emissiveIntensity: 5.2, roughness: 0.15 }),
    blueBarrier: new THREE.MeshBasicMaterial({
      color: 0x22aaff,
      transparent: true,
      opacity: 0.30,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    orangeBarrier: new THREE.MeshBasicMaterial({
      color: 0xff6a14,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    finalBarrier: new THREE.MeshBasicMaterial({
      color: 0x22ff77,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  };
}

// Canvas texture whose drawn text follows the selected language (redrawn on language change)
function makeLocalizedCanvasTex(w, h, drawFn) {
  const tex = makeCanvasTex(w, h, (ctx, cw, ch) => {
    const orig = ctx.fillText.bind(ctx);
    ctx.fillText = (text, x, y, mw) => orig(t(String(text)), x, y, mw);
    drawFn(ctx, cw, ch);
  });
  onLangChange(() => {
    const ctx = tex.image.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    drawFn(ctx, w, h);
    tex.needsUpdate = true;
  });
  return tex;
}

function makeTerminalStandbyTex(title, unlocked = false) {
  return makeLocalizedCanvasTex(512, 320, (ctx, w, h) => {
    const P = SCIFI_PALETTE;
    drawSciFiOSFrame(ctx, w, h, {
      sectorTag: 'S04 // BYPASS',
      indexTag: '[ SEC-04 ]',
      accentColor: unlocked ? P.ok : P.yellow,
      successTint: unlocked,
    });

    // Header badge
    pathChamferRect(ctx, 22, 24, w - 44, 30, 7, { tl: false, tr: true, br: false, bl: true });
    ctx.fillStyle = P.ink;
    ctx.fill();
    ctx.fillStyle = unlocked ? P.ok : P.yellow;
    ctx.fillRect(22, 24, 6, 30);
    ctx.fillStyle = '#f4f7fa';
    ctx.font = `700 13px ${SCIFI_FONT.display}`;
    ctx.textAlign = 'left';
    ctx.fillText(`//  P91 TERMINAL  ·  ${title}`, 36, 44);

    if (unlocked) {
      pathChamferRect(ctx, 42, 86, w - 84, 152, 10, { tl: false, tr: true, br: false, bl: true });
      ctx.fillStyle = P.panelBg;
      ctx.fill();
      ctx.strokeStyle = P.ok;
      ctx.lineWidth = 2;
      ctx.stroke();
      drawCornerBrackets(ctx, 52, 96, w - 104, 132, 10, P.ok, 1.8);

      pathChamferRect(ctx, w / 2 - 140, 118, 280, 44, 8, { tl: false, tr: true, br: false, bl: true });
      ctx.fillStyle = P.ink;
      ctx.fill();
      ctx.fillStyle = P.ok;
      ctx.fillRect(w / 2 - 140, 118, 7, 44);
      ctx.fillStyle = '#f4f7fa';
      ctx.font = `700 22px ${SCIFI_FONT.display}`;
      ctx.textAlign = 'center';
      ctx.fillText('ZUGRIFF GEWÄHRT', w / 2 + 3, 148);
      ctx.fillStyle = P.inkSoft;
      ctx.font = `700 12px ${SCIFI_FONT.mono}`;
      ctx.fillText('SCHLEUSE ENTSICHERT // ONLINE', w / 2, 192);
      drawBarcode(ctx, w / 2 - 64, 204, 128, 18, 4091, P.ink);
      ctx.textAlign = 'left';
    } else {
      for (let i = 0; i < 3; i++) {
        const y = 74 + i * 46;
        pathChamferRect(ctx, 24, y, 58, 24, 5, { tl: false, tr: true, br: false, bl: false });
        ctx.fillStyle = i === 0 ? P.yellow : P.ink;
        ctx.fill();
        ctx.fillStyle = i === 0 ? P.ink : '#cbd5e1';
        ctx.font = `700 11px ${SCIFI_FONT.mono}`;
        ctx.textAlign = 'center';
        ctx.fillText(`CH-0${i + 1}`, 53, y + 16);
        ctx.textAlign = 'left';

        ctx.fillStyle = P.ink;
        ctx.fillRect(92, y, w - 122, 24);
        ctx.fillStyle = P.yellow;
        ctx.fillRect(175 + i * 36, y, 68, 24);
        drawDiagHatch(ctx, 175 + i * 36, y, 68, 24, 'rgba(20, 25, 32, 0.20)', 7, 2);
        ctx.fillStyle = '#f4f7fa';
        ctx.fillRect(138 + i * 52, y - 2, 7, 28);
      }
      pathChamferRect(ctx, 76, 224, w - 152, 36, 8, { tl: false, tr: true, br: false, bl: true });
      ctx.fillStyle = P.ink;
      ctx.fill();
      ctx.fillStyle = P.yellow;
      ctx.fillRect(76, 224, 7, 36);
      ctx.fillStyle = '#f4f7fa';
      ctx.font = `700 14px ${SCIFI_FONT.display}`;
      ctx.textAlign = 'center';
      ctx.fillText('[E]  HACK-TERMINAL STARTEN  ▶', w / 2 + 4, 247);
      ctx.textAlign = 'left';
    }
  });
}

function makeReactorConsoleDeskTex() {
  return makeCanvasTex(512, 256, (ctx, w, h) => {
    const P = SCIFI_PALETTE;
    drawSciFiOSFrame(ctx, w, h, {
      sectorTag: 'S04C // REAKTOR',
      indexTag: '[ PWR-04 ]',
      accentColor: P.yellow,
    });
    // Clean geometric reactor ring gauge in graphite & Industrial Yellow!
    ctx.strokeStyle = P.panelInset;
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(118, 134, 52, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = P.ink;
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(118, 134, 52, -Math.PI * 0.5, Math.PI * 0.95); ctx.stroke();
    ctx.strokeStyle = P.yellow;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(118, 134, 38, -Math.PI * 0.5, Math.PI * 0.95); ctx.stroke();
    ctx.fillStyle = P.ink;
    ctx.font = `700 22px ${SCIFI_FONT.display}`;
    ctx.textAlign = 'center';
    ctx.fillText('94%', 118, 142);
    ctx.textAlign = 'left';

    pathChamferRect(ctx, 204, 48, 266, 30, 6, { tl: false, tr: true, br: false, bl: false });
    ctx.fillStyle = P.ink;
    ctx.fill();
    ctx.fillStyle = P.yellow;
    ctx.fillRect(204, 48, 6, 30);
    ctx.fillStyle = '#f4f7fa';
    ctx.font = `700 14px ${SCIFI_FONT.mono}`;
    ctx.fillText('PLASMA OUTPUT // 94.2%', 218, 68);

    ctx.fillStyle = P.ink;
    ctx.font = `700 13px ${SCIFI_FONT.mono}`;
    ctx.fillText('FLUX STABILITY:  NOMINAL', 204, 114);
    ctx.fillText('CONTAINMENT:     LOCKED', 204, 144);
    ctx.fillStyle = P.muted;
    ctx.fillText('BUS VOLTAGE:     480V DC', 204, 174);
    drawBarcode(ctx, 204, 192, 160, 24, 4494, P.ink);
  });
}

function makeReactorConsoleTopTex() {
  return makeCanvasTex(512, 128, (ctx, w, h) => {
    const P = SCIFI_PALETTE;
    ctx.fillStyle = P.sheetBg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = P.ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = P.ink;
    ctx.fillRect(4, 4, w - 8, 28);
    ctx.fillStyle = P.yellow;
    ctx.fillRect(4, 4, 10, 28);
    ctx.fillStyle = '#f4f7fa';
    ctx.font = `700 13px ${SCIFI_FONT.mono}`;
    ctx.fillText('COOLANT FLOW // CORE TEMP 3420K', 22, 23);
    const vals = [0.82, 0.91, 0.74, 0.88];
    for (let i = 0; i < 4; i++) {
      const y = 42 + i * 20;
      ctx.fillStyle = P.ink;
      ctx.font = `700 12px ${SCIFI_FONT.mono}`;
      ctx.fillText(`SYS 0${i + 1}`, 18, y + 12);
      ctx.fillStyle = P.panelInset;
      ctx.fillRect(88, y + 2, 396, 12);
      ctx.fillStyle = i === 1 ? P.yellow : P.ink;
      ctx.fillRect(88, y + 2, 396 * vals[i], 12);
    }
  });
}

function makeSignMesh(text, subtext, w = 2.6, h = 0.65, accent = '#f2be16') {
  const upper = (text || '').toUpperCase();
  // Smart Swiss Sci-Fi plaque metadata derived from each sign's sector/chamber name!
  let code = 'S-04';
  let badge = '04';
  let gate = 'SEC 04';
  let status = 'ACTIVE';
  let statusColor = null;

  if (upper.includes('SEKTOR 2') || upper.includes('SECTOR 2')) {
    code = '002'; badge = '02'; gate = 'GATE S2'; status = 'LOCKED'; statusColor = SCIFI_PALETTE.err;
  } else if (upper.includes('4B')) {
    code = '04B'; badge = '4B'; gate = 'GATE 4B'; status = 'CAUTION';
  } else if (upper.includes('4C')) {
    code = '04C'; badge = '4C'; gate = 'GATE 4C'; status = 'ALERT'; statusColor = SCIFI_PALETTE.err;
  } else if (upper.includes('TEST CHAMBER 2')) {
    code = 'T-02'; badge = '02'; gate = 'LAB 02'; status = 'TEST 02';
  } else if (upper.includes('TEST CHAMBER 3')) {
    code = 'T-03'; badge = '03'; gate = 'LAB 03'; status = 'TEST 03';
  } else if (upper.includes('TEST CHAMBER 4')) {
    code = 'T-04'; badge = '04'; gate = 'LAB 04'; status = 'FINALE';
  } else if (upper.includes('BIO LAB') || upper.includes('PROTOTYPE')) {
    code = '04E'; badge = '4E'; gate = 'ARCHIV'; status = 'BIO-LAB';
  } else if (upper.includes('BLUE FORCE') || upper.includes('PERSONNEL ONLY')) {
    code = 'F-BL'; badge = 'B1'; gate = 'FIELD'; status = 'BLUE'; statusColor = '#0284c7';
  } else if (upper.includes('ORANGE FORCE')) {
    code = 'F-OR'; badge = 'O1'; gate = 'FIELD'; status = 'HAZARD'; statusColor = SCIFI_PALETTE.err;
  } else if (upper.includes('LASER')) {
    code = 'L-RX'; badge = 'RX'; gate = 'OPTIC'; status = 'PRISM';
  } else if (upper.includes('SECTOR 4') || upper.includes('SEKTOR 4')) {
    code = '004'; badge = '04'; gate = 'GATE Z4'; status = 'SECTOR 4';
  } else {
    code = '091'; badge = '91'; gate = 'PROTO-91'; status = 'INFO';
  }

  const tex = makeCanvasTex(1024, 256, (ctx, cw, ch) => {
    drawSectorPlaque(ctx, cw, ch, {
      code,
      title: upper,
      subtext: (subtext || '').toUpperCase(),
      gate,
      badge,
      status,
      accentColor: SCIFI_PALETTE.yellow,
      statusColor,
    });
  });
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: new THREE.Color(0xd8dfe6),
    emissiveMap: tex,
    emissiveIntensity: 0.36,
    roughness: 0.34,
    metalness: 0.14,
  });
  return create3DWallSign(w, h, mat);
}

export class Sector4Manager {
  constructor(scene, audio, player, ui, virtualLights) {
    this.scene = scene;
    this.audio = audio;
    this.player = player;
    this.ui = ui;
    this.virtualLights = virtualLights;

    this.root = new THREE.Group();
    this.root.name = 'SECTOR4_ROOT';
    this.scene.add(this.root);

    this.mats = createMaterials();
    this.time = 0;

    this.wallColliders = [];
    this.platforms = [];
    this.doors = [];
    this.pressurePlates = [];
    this.staircase = { extended: 0, targetExtended: 0, steps: [] };
    this.laserBarriers = [];
    this.energyBarriers = [];
    this.cubeLifts = [];         // Hydraulic cube elevator platforms in Lab Test Chambers!
    this.prismPuzzles = [];      // Multi-chamber optical prism laser puzzles!
    this.floatingSpecimens = []; // Animated floating silhouettes in bio-tanks!
    this.medpodBubbles = [];     // Live rising glowing oxygen bubbles inside MedPod tanks!
    this.reactorCores = [];      // Animated spinning plasma orbital rings in Zone C!
    this.ceilingFans = [];       // Animated small 3D recessed ceiling exhaust fans!

    this.prismPuzzle = {
      id: 'PrismPuzzle_Lab1',
      emitterPos: new THREE.Vector3(107.0, S4_FLOOR_Y + 1.05, -48.9),
      emitterDir: new THREE.Vector3(0, 0, 1),
      receiverPos: new THREE.Vector3(95.0, S4_FLOOR_Y + 1.05, -48.9),
      receiverRadius: 0.85,
      receiverLedMat: null,
      solved: false,
      charge: 0,
      beamMeshes: [],
      impactMesh: null,
      onSolved: null,
    };
    this.prismPuzzles.push(this.prismPuzzle);

    this.cargoCubes = [];
    this.deflectorBoxes = [];
    this.prismCubes = [];
    this.touchTerminals = [];
    this.lootItems = [];

    this.onPlayerKilled = null;
    this.onOpenHackTerminal = null;

    this._buildAll();
    this._optimizeStaticGeometry();
  }

  _addBox(w, h, d, x, y, z, mat, tileSize = 2.0, castShadow = false, receiveShadow = true) {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (tileSize > 0) applyWorldBoxUV(geo, w, h, d, tileSize);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    this.root.add(mesh);
    return mesh;
  }

  _addWall(minX, maxX, minZ, maxZ, h = 4.2, mat = null, yBase = S4_FLOOR_Y, blockLaser = true, tileSize = 2.2) {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const mesh = this._addBox(w, h, d, cx, yBase + h * 0.5, cz, mat || this.mats.scifiWall, tileSize, false, true);
    this.wallColliders.push({ minX, maxX, minZ, maxZ, minY: yBase, maxY: yBase + h, blockLaser });
    return mesh;
  }

  _addVLight(x, y, z, hex, intensity, distance, decay = 1.55) {
    if (!this.virtualLights) return;
    this.virtualLights.push({
      pos: new THREE.Vector3(x, y, z),
      color: new THREE.Color(hex),
      baseIntensity: intensity,
      distance,
      decay,
      group: 'always',
      dynIntensity: intensity,
    });
  }

  _addCeilingVent(x, y, z) {
    // True 3D Recessed Small Circular Ceiling Exhaust Fan (mounted cleanly proud below ceiling coffer panels!)
    const grp = new THREE.Group();
    grp.position.set(x, y - 0.065, z);
    this.root.add(grp);

    // Outer beveled dark-steel housing ring + dark recessed fan well
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.055, 8, 22), this.mats.darkSteel);
    outerRing.rotation.x = Math.PI * 0.5;
    grp.add(outerRing);
    const well = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 20), this.mats.blastObsidian);
    well.position.y = 0.025;
    grp.add(well);

    // Spinning 5-blade metallic exhaust fan rotor
    const rotor = new THREE.Group();
    rotor.position.y = -0.01;
    for (let b = 0; b < 5; b++) {
      const ang = (b / 5) * Math.PI * 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.014, 0.095), this.mats.chromeRail);
      blade.position.set(Math.cos(ang) * 0.19, 0, Math.sin(ang) * 0.19);
      blade.rotation.y = -ang;
      blade.rotation.x = 0.28;
      rotor.add(blade);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 12), this.mats.darkSteel);
    rotor.add(hub);
    grp.add(rotor);
    this.ceilingFans.push(rotor);

    // Protective concentric grille ring + 3 radial struts underneath the blades
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 6, 18), this.mats.darkSteel);
    innerRing.rotation.x = Math.PI * 0.5;
    innerRing.position.y = -0.04;
    grp.add(innerRing);
    for (let s = 0; s < 3; s++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.018, 0.024), this.mats.darkSteel);
      bar.rotation.y = (s / 3) * Math.PI;
      bar.position.y = -0.04;
      grp.add(bar);
    }
  }

  _buildAll() {
    this._buildContainerHallConnector();
    this._buildContainerHallChapter2Door();
    this._buildMaintenanceTunnel();
    this._buildSector4ShellAndPartitions();
    this._buildZoneA();
    this._buildZoneB();
    this._buildZoneC_DroneArena();
    this._buildZoneC2_Connector();
    this._buildZoneD_BioPrototypeChamber();
    this._buildLabExpansionWing();
    this._buildZoneE_BioObservationLab();
    this._buildLoot();
    this._buildInstanced3DWallKit();
    this._buildLabArchitecturalKit();
  }

  /**
   * 1:1 SCI-FI CORRIDOR 3D ARCHITECTURAL KIT (Zones A, B, C, C2 & Tunnel):
   * Matches the Grey-Blue 3D Corridor Reference Image:
   * - Real protruding 3D Slate Grey-Blue Wall Tiles (2 columns x 2 rows per bay with deep dark seam grooves & corner bolts!)
   * - Crisp brushed-silver horizontal waist belt rail separating lower & upper 3D tile rows
   * - Bright cool-white LED cove strip along the TOP of every wall bay
   * - Cool-blue/cyan floor guide light strip along the BOTTOM baseboard of every wall bay
   * - Matte slate-blue 3D coffered ceilings & matte 3D dark-slate corridor floor tiles!
   */
  _buildInstanced3DWallKit() {
    const y0 = S4_FLOOR_Y;
    const tileMats = [];     // 3D Grey-Blue Wall Tiles (0x5d7082)
    const pilasterMats = []; // Dark Steel structural frames & seam reveals
    const railMats = [];     // Brushed silver-grey waist belt rail (Image 3!)
    const boltMats = [];     // Subtle metallic corner bolts
    const topLedMats = [];   // Bright white upper wall cove LED strips (Image 3!)
    const botLedMats = [];   // Cool blue/cyan lower floor guide LED strips (Image 3!)

    const dummy = new THREE.Object3D();
    const pushInst = (arr, x, y, z, sx, sy, sz) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      arr.push(dummy.matrix.clone());
    };

    // Helper: dress a wall run with 1:1 Image-3 3D Grey-Blue Tiles, Silver Waist Rail, Top White LED & Bottom Blue LED!
    const dressRun = ({ x0, x1, z0, z1, nx, nz, height, hasLowerLouvers = true }) => {
      const alongX = Math.abs(nz) > 0.5;
      const span = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
      if (span < 1.5) return;
      const bays = Math.max(1, Math.round(span / 2.5));
      const bayW = span / bays;
      const pDepth = 0.08; // Real physical 8cm 3D tile protrusion!

      const midX = (x0 + x1) * 0.5;
      const midZ = (z0 + z1) * 0.5;
      const topLedY = Math.min(height - 0.22, 4.18);

      // Continuous horizontal brushed-silver waist belt rail (Y=1.15) + dark top header & bottom baseboard kick
      if (alongX) {
        pushInst(railMats, midX, y0 + 1.15, midZ + nz * (pDepth + 0.022), span - 0.06, 0.085, 0.042);
        pushInst(pilasterMats, midX, y0 + height - 0.11, midZ + nz * 0.06, span, 0.22, 0.12);
        pushInst(pilasterMats, midX, y0 + 0.06, midZ + nz * 0.055, span, 0.12, 0.11);
      } else {
        pushInst(railMats, midX + nx * (pDepth + 0.022), y0 + 1.15, midZ, 0.042, 0.085, span - 0.06);
        pushInst(pilasterMats, midX + nx * 0.06, y0 + height - 0.11, midZ, 0.12, 0.22, span);
        pushInst(pilasterMats, midX + nx * 0.055, y0 + 0.06, midZ, 0.11, 0.12, span);
      }

      for (let i = 0; i < bays; i++) {
        const edgeT = i / bays;
        const ex = alongX ? THREE.MathUtils.lerp(x0, x1, edgeT) : x0;
        const ez = alongX ? z0 : THREE.MathUtils.lerp(z0, z1, edgeT);
        // 1. Vertical dark structural pilaster dividing every bay
        if (alongX) {
          pushInst(pilasterMats, ex, y0 + height * 0.5, ez + nz * 0.06, 0.14, height, 0.12);
        } else {
          pushInst(pilasterMats, ex + nx * 0.06, y0 + height * 0.5, ez, 0.12, height, 0.14);
        }

        const bayCenterT = (i + 0.5) / bays;
        const bcx = alongX ? THREE.MathUtils.lerp(x0, x1, bayCenterT) : x0;
        const bcz = alongX ? z0 : THREE.MathUtils.lerp(z0, z1, bayCenterT);
        const ledSpan = Math.max(0.6, bayW - 0.28);

        // 2. Bright WHITE upper cove light strip + Cool BLUE floor guide light strip per bay (exact Image 3!)
        if (hasLowerLouvers) {
          if (alongX) {
            pushInst(topLedMats, bcx, y0 + topLedY, bcz + nz * (pDepth + 0.015), ledSpan, 0.055, 0.035);
            pushInst(botLedMats, bcx, y0 + 0.13, bcz + nz * (pDepth + 0.012), ledSpan, 0.038, 0.028);
          } else {
            pushInst(topLedMats, bcx + nx * (pDepth + 0.015), y0 + topLedY, bcz, 0.035, 0.055, ledSpan);
            pushInst(botLedMats, bcx + nx * (pDepth + 0.012), y0 + 0.13, bcz, 0.028, 0.038, ledSpan);
          }
        }

        // 3. Split each bay into 2 real protruding 3D Grey-Blue Wall Tiles (left + right columns, crisp 5cm dark seam!)
        const subCols = 2;
        const colW = (bayW - 0.18) / subCols;
        const tileW = colW - 0.055; // Crisp 5.5cm dark recessed vertical seam between adjacent 3D tiles!
        const upH = Math.min(2.65, topLedY - 1.32);
        const upY = y0 + 1.24 + upH * 0.5;
        const lowH = 0.88;
        const lowY = y0 + 0.20 + lowH * 0.5;

        for (let sc = 0; sc < subCols; sc++) {
          const subT = (i + (sc + 0.5) / subCols) / bays;
          const sx = alongX ? THREE.MathUtils.lerp(x0, x1, subT) : x0;
          const sz = alongX ? z0 : THREE.MathUtils.lerp(z0, z1, subT);

          // Upper 3D Grey-Blue Tile + 4 corner rivets
          if (upH > 0.45) {
            if (alongX) {
              pushInst(tileMats, sx, upY, sz + nz * (pDepth * 0.5), tileW, upH, pDepth);
              for (const ox of [-tileW * 0.42, tileW * 0.42]) {
                for (const oy of [-upH * 0.44, upH * 0.44]) {
                  pushInst(boltMats, sx + ox, upY + oy, sz + nz * (pDepth + 0.008), 0.032, 0.032, 0.016);
                }
              }
            } else {
              pushInst(tileMats, sx + nx * (pDepth * 0.5), upY, sz, pDepth, upH, tileW);
              for (const oz of [-tileW * 0.42, tileW * 0.42]) {
                for (const oy of [-upH * 0.44, upH * 0.44]) {
                  pushInst(boltMats, sx + nx * (pDepth + 0.008), upY + oy, sz + oz, 0.016, 0.032, 0.032);
                }
              }
            }
          }

          // Lower 3D Grey-Blue Tile (below waist rail, above blue floor guide LED!)
          if (hasLowerLouvers) {
            if (alongX) {
              pushInst(tileMats, sx, lowY, sz + nz * (pDepth * 0.5), tileW, lowH, pDepth);
              for (const ox of [-tileW * 0.42, tileW * 0.42]) {
                pushInst(boltMats, sx + ox, lowY + lowH * 0.36, sz + nz * (pDepth + 0.008), 0.032, 0.032, 0.016);
              }
            } else {
              pushInst(tileMats, sx + nx * (pDepth * 0.5), lowY, sz, pDepth, lowH, tileW);
              for (const oz of [-tileW * 0.42, tileW * 0.42]) {
                pushInst(boltMats, sx + nx * (pDepth + 0.008), lowY + lowH * 0.36, sz + oz, 0.016, 0.032, 0.032);
              }
            }
          }

          // Upper Clerestory 3D Grey-Blue Tile for tall halls (Zone A / Zone C)
          if (height > 4.7) {
            const clH = height - (topLedY + 0.34);
            if (clH > 0.4) {
              const clY = y0 + topLedY + 0.14 + clH * 0.5;
              if (alongX) pushInst(tileMats, sx, clY, sz + nz * (pDepth * 0.5), tileW, clH, pDepth);
              else pushInst(tileMats, sx + nx * (pDepth * 0.5), clY, sz, pDepth, clH, tileW);
            }
          }
        }
      }
    };

    // === MAINTENANCE TUNNEL SIDE WALLS (real 3D armor panels behind the pipes!) ===
    dressRun({ x0: 32.0, x1: 70.6, z0: -60.30, z1: -60.30, nx: 0, nz: 1, height: 3.6, hasLowerLouvers: false });
    dressRun({ x0: 32.0, x1: 70.6, z0: -55.20, z1: -55.20, nx: 0, nz: -1, height: 3.6, hasLowerLouvers: false });

    // === ZONE A WALLS ===
    dressRun({ x0: 71.4, x1: 71.4, z0: -65.7, z1: -59.7, nx: 1, nz: 0, height: 5.4 });
    dressRun({ x0: 71.4, x1: 71.4, z0: -55.8, z1: -49.8, nx: 1, nz: 0, height: 5.4 });
    dressRun({ x0: 71.6, x1: 91.1, z0: -65.75, z1: -65.75, nx: 0, nz: 1, height: 5.4 });
    dressRun({ x0: 71.6, x1: 79.8, z0: -49.75, z1: -49.75, nx: 0, nz: -1, height: 5.4 });
    dressRun({ x0: 83.0, x1: 91.1, z0: -49.75, z1: -49.75, nx: 0, nz: -1, height: 5.4 });
    dressRun({ x0: 91.15, x1: 91.15, z0: -65.7, z1: -59.4, nx: -1, nz: 0, height: 5.4 });
    dressRun({ x0: 91.15, x1: 91.15, z0: -56.1, z1: -49.8, nx: -1, nz: 0, height: 5.4 });

    // === ZONE B WALLS ===
    dressRun({ x0: 91.65, x1: 91.65, z0: -65.7, z1: -59.4, nx: 1, nz: 0, height: 4.5 });
    dressRun({ x0: 91.65, x1: 91.65, z0: -56.1, z1: -49.8, nx: 1, nz: 0, height: 4.5 });
    dressRun({ x0: 91.8, x1: 111.1, z0: -49.75, z1: -49.75, nx: 0, nz: -1, height: 4.5 });
    dressRun({ x0: 111.15, x1: 111.15, z0: -65.7, z1: -59.4, nx: -1, nz: 0, height: 4.5 });
    dressRun({ x0: 111.15, x1: 111.15, z0: -56.1, z1: -49.8, nx: -1, nz: 0, height: 4.5 });
    // Zone B Laser Gate #1 & #2 partition walls (both West & East faces!)
    for (const [wx, wnx] of [[95.5, -1], [97.5, 1], [103.5, -1], [105.5, 1]]) {
      dressRun({ x0: wx, x1: wx, z0: -65.7, z1: -61.55, nx: wnx, nz: 0, height: 4.5 });
      dressRun({ x0: wx, x1: wx, z0: -53.95, z1: -49.8, nx: wnx, nz: 0, height: 4.5 });
    }

    // === ZONE C (REACTOR / DRONE ARENA) & C2 WALLS ===
    dressRun({ x0: 91.4, x1: 91.4, z0: -87.8, z1: -66.3, nx: 1, nz: 0, height: 7.6 });
    dressRun({ x0: 127.4, x1: 127.4, z0: -87.8, z1: -66.3, nx: -1, nz: 0, height: 7.6 });
    dressRun({ x0: 91.6, x1: 127.2, z0: -88.0, z1: -88.0, nx: 0, nz: 1, height: 7.6 });
    // South wall of Zone C (around Observation Window & Archway — BOTH North & South faces!)
    dressRun({ x0: 91.6, x1: 97.4, z0: -66.25, z1: -66.25, nx: 0, nz: -1, height: 7.6 });
    dressRun({ x0: 105.6, x1: 115.3, z0: -66.25, z1: -66.25, nx: 0, nz: -1, height: 7.6 });
    dressRun({ x0: 123.5, x1: 127.2, z0: -66.25, z1: -66.25, nx: 0, nz: -1, height: 7.6 });
    dressRun({ x0: 91.6, x1: 97.4, z0: -65.75, z1: -65.75, nx: 0, nz: 1, height: 4.5 });
    dressRun({ x0: 105.6, x1: 111.1, z0: -65.75, z1: -65.75, nx: 0, nz: 1, height: 4.5 });
    dressRun({ x0: 111.7, x1: 115.3, z0: -65.75, z1: -65.75, nx: 0, nz: 1, height: 4.5 });
    dressRun({ x0: 123.5, x1: 127.2, z0: -65.75, z1: -65.75, nx: 0, nz: 1, height: 4.5 });
    dressRun({ x0: 127.4, x1: 127.4, z0: -65.7, z1: -49.8, nx: -1, nz: 0, height: 4.5 });
    dressRun({ x0: 111.65, x1: 111.65, z0: -65.7, z1: -59.4, nx: 1, nz: 0, height: 4.5 });
    dressRun({ x0: 111.65, x1: 111.65, z0: -56.1, z1: -49.8, nx: 1, nz: 0, height: 4.5 });
    // Zone C2 Laser #3 partition walls (North & South faces on both sides!)
    dressRun({ x0: 111.7, x1: 115.35, z0: -53.4, z1: -53.4, nx: 0, nz: -1, height: 4.5 });
    dressRun({ x0: 111.7, x1: 115.35, z0: -52.6, z1: -52.6, nx: 0, nz: 1, height: 4.5 });
    dressRun({ x0: 123.45, x1: 127.3, z0: -53.4, z1: -53.4, nx: 0, nz: -1, height: 4.5 });
    dressRun({ x0: 123.45, x1: 127.3, z0: -52.6, z1: -52.6, nx: 0, nz: 1, height: 4.5 });
    // Zone C2 South Lab-entrance wall (around Lab Door X=119.4 ± 1.5)
    dressRun({ x0: 111.7, x1: 117.85, z0: -49.75, z1: -49.75, nx: 0, nz: -1, height: 4.5 });
    dressRun({ x0: 120.95, x1: 127.3, z0: -49.75, z1: -49.75, nx: 0, nz: -1, height: 4.5 });

    // Build batched InstancedMeshes for 1:1 Image-3 Grey-Blue 3D Corridor Panels & LEDs!
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const buildBatch = (mats, material, receiveShadow = true) => {
      if (!mats.length) return;
      const im = new THREE.InstancedMesh(unitBox, material, mats.length);
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = receiveShadow;
      this.root.add(im);
    };

    const greyBlueTileMat = new THREE.MeshStandardMaterial({ color: 0x5d7082, roughness: 0.58, metalness: 0.26 });
    const silverBeltMat = new THREE.MeshStandardMaterial({ color: 0xc2ccd6, roughness: 0.36, metalness: 0.62 });
    const brightWhiteLedMat = new THREE.MeshStandardMaterial({ color: 0xf6fbff, emissive: 0xdff2ff, emissiveIntensity: 3.4, roughness: 0.2 });
    const blueGuideLedMat = new THREE.MeshStandardMaterial({ color: 0x8ceeff, emissive: 0x38d2ff, emissiveIntensity: 3.6, roughness: 0.2 });

    buildBatch(tileMats, greyBlueTileMat);
    buildBatch(pilasterMats, this.mats.darkSteel);
    buildBatch(railMats, silverBeltMat);
    buildBatch(boltMats, this.mats.darkSteel);
    buildBatch(topLedMats, brightWhiteLedMat, false);
    buildBatch(botLedMats, blueGuideLedMat, false);

    // === 3D COFFERED SLATE-BLUE ARCHITECTURAL CEILINGS ACROSS SECTOR 4 ZONES ===
    const beamMats = [];
    const cofferPanelMats = [];
    const matteCeilMat = new THREE.MeshStandardMaterial({ color: 0x3c4b5a, roughness: 0.68, metalness: 0.24 });

    const addCofferedCeiling = (x0, x1, z0, z1, ceilY, stepX = 3.6, stepZ = 3.6) => {
      const w = x1 - x0;
      const d = z1 - z0;
      const cx = (x0 + x1) * 0.5;
      const cz = (z0 + z1) * 0.5;
      // Transverse X beams
      for (let bx = x0 + stepX * 0.5; bx < x1; bx += stepX) {
        pushInst(beamMats, bx, ceilY - 0.14, cz, 0.22, 0.24, d);
      }
      // Longitudinal Z beams
      for (let bz = z0 + stepZ * 0.5; bz < z1; bz += stepZ) {
        pushInst(beamMats, cx, ceilY - 0.14, bz, w, 0.24, 0.22);
      }
      // Recessed matte 3D grey-blue ceiling coffer panels inside each grid cell
      for (let px = x0 + stepX; px < x1 - 0.5; px += stepX) {
        for (let pz = z0 + stepZ; pz < z1 - 0.5; pz += stepZ) {
          pushInst(cofferPanelMats, px, ceilY - 0.04, pz, stepX - 0.36, 0.08, stepZ - 0.36);
        }
      }
    };

    addCofferedCeiling(71.5, 91.2, -65.8, -49.7, y0 + 5.4, 3.8, 3.8);  // Zone A
    addCofferedCeiling(91.6, 111.2, -65.8, -49.7, y0 + 4.5, 3.6, 3.6); // Zone B
    addCofferedCeiling(111.6, 127.2, -65.8, -49.7, y0 + 4.5, 3.6, 3.6);// Zone C2
    // #14: Reactor Hall ceiling unified into 4 large square coffers (2 x 2) instead of a patchwork of small panels
    {
      const hx0 = 91.5, hx1 = 127.2, hz0 = -87.8, hz1 = -66.2, hy = y0 + 7.6;
      const hcx = (hx0 + hx1) * 0.5, hcz = (hz0 + hz1) * 0.5;
      const hw = hx1 - hx0, hd = hz1 - hz0;
      // Dividers (center cross) + perimeter frame beams
      pushInst(beamMats, hcx, hy - 0.14, hcz, 0.30, 0.26, hd);
      pushInst(beamMats, hcx, hy - 0.14, hcz, hw, 0.26, 0.30);
      for (const bx of [hx0 + 0.15, hx1 - 0.15]) pushInst(beamMats, bx, hy - 0.14, hcz, 0.30, 0.26, hd);
      for (const bz of [hz0 + 0.15, hz1 - 0.15]) pushInst(beamMats, hcx, hy - 0.14, bz, hw, 0.26, 0.30);
      const cellW = hw * 0.5 - 0.30 - 0.15;
      const cellD = hd * 0.5 - 0.30 - 0.15;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          pushInst(cofferPanelMats, hcx + sx * (hw * 0.25), hy - 0.04, hcz + sz * (hd * 0.25), cellW, 0.08, cellD);
        }
      }
    }

    buildBatch(beamMats, this.mats.darkSteel, false);
    buildBatch(cofferPanelMats, matteCeilMat, false);

    // === 3D MATTE DARK-SLATE CORRIDOR FLOOR TILES (Zone A, B, C2 — exact Image 3 floor!) ===
    const corrFloorMats = [];
    const corrTileMat = new THREE.MeshStandardMaterial({ color: 0x434f5c, roughness: 0.68, metalness: 0.22 });
    const fStep = 1.50;
    const fSize = 1.44;
    for (let fx = 72.15; fx <= 126.7; fx += fStep) {
      for (let fz = -65.25; fz <= -50.25; fz += fStep) {
        pushInst(corrFloorMats, fx, y0 + 0.005, fz, fSize, 0.014, fSize);
      }
    }
    buildBatch(corrFloorMats, corrTileMat);
  }

  /**
   * CLINICAL BIO-LAB 3D ARCHITECTURAL KIT (Zones D & E: X=71.4..127.4, Z=-49.5..-28.0)
   * Matches the 3 Lab reference images using ultra-fast InstancedMesh batching:
   * 1. Pale matte clinical 3D modular wall panels with dark baseboard kick-strip,
   *    waist-level cable raceway + power sockets, and upper crown reveal.
   * 2. Light warm-grey 3D floor tiles (1.16m on 1.20m grid) with crisp 4cm recessed dark grout seams.
   * 3. Detailed suspended acoustic T-bar ceiling grid with matte tiles, 3D stepped square
   *    HVAC air diffuser vents, and recessed square LED light panels.
   */
  _buildLabArchitecturalKit() {
    const y0 = S4_FLOOR_Y;
    const H_LAB = 4.5;
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const dummy = new THREE.Object3D();
    const pushInst = (arr, x, y, z, sx, sy, sz) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      arr.push(dummy.matrix.clone());
    };
    const buildBatch = (mats, material, receiveShadow = true) => {
      if (!mats.length) return;
      const im = new THREE.InstancedMesh(unitBox, material, mats.length);
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = receiveShadow;
      this.root.add(im);
    };

    // Clinical matte materials (matching Reference Images 1, 2 & 3!)
    const labPanelMat = new THREE.MeshStandardMaterial({ color: 0xcfd3cd, roughness: 0.78, metalness: 0.05 });
    const labRacewayMat = new THREE.MeshStandardMaterial({ color: 0xbec3bc, roughness: 0.68, metalness: 0.12 });
    const labBaseboardMat = new THREE.MeshStandardMaterial({ color: 0x262b30, roughness: 0.65, metalness: 0.22 });
    const labTileMat = new THREE.MeshStandardMaterial({ color: 0xc2c6bf, roughness: 0.72, metalness: 0.07 });
    const labCeilTileMat = new THREE.MeshStandardMaterial({ color: 0xb8bdb6, roughness: 0.84, metalness: 0.04 });
    const labLedPanelMat = new THREE.MeshStandardMaterial({ color: 0xeafff2, emissive: 0xc8ffe0, emissiveIntensity: 2.2, roughness: 0.25 });

    // -----------------------------------------------------------------------
    // 1. CLINICAL 3D MODULAR WALLS (Reference Image 2!)
    // -----------------------------------------------------------------------
    const wallPanels = [];
    const wallBaseboards = [];
    const wallRaceways = [];
    const wallDetails = [];

    const dressLabWall = ({ x0, x1, z0, z1, nx, nz, height = H_LAB }) => {
      const alongX = Math.abs(nz) > 0.5;
      const span = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
      if (span < 1.2) return;
      const bays = Math.max(1, Math.round(span / 2.4));
      const bayW = span / bays;
      const pDepth = 0.06;
      const midX = (x0 + x1) * 0.5;
      const midZ = (z0 + z1) * 0.5;

      // Continuous dark charcoal baseboard kick-strip (Y = 0.08..0.24) + crown reveal groove (Y = H - 0.22)
      if (alongX) {
        pushInst(wallBaseboards, midX, y0 + 0.14, midZ + nz * (pDepth + 0.012), span, 0.16, 0.028);
        pushInst(wallBaseboards, midX, y0 + height - 0.22, midZ + nz * (pDepth + 0.008), span, 0.055, 0.022);
        // Waist-level horizontal cable raceway rail (Y = 1.12)
        pushInst(wallRaceways, midX, y0 + 1.12, midZ + nz * (pDepth + 0.022), span - 0.06, 0.11, 0.042);
      } else {
        pushInst(wallBaseboards, midX + nx * (pDepth + 0.012), y0 + 0.14, midZ, 0.028, 0.16, span);
        pushInst(wallBaseboards, midX + nx * (pDepth + 0.008), y0 + height - 0.22, midZ, 0.022, 0.055, span);
        pushInst(wallRaceways, midX + nx * (pDepth + 0.022), y0 + 1.12, midZ, 0.042, 0.11, span - 0.06);
      }

      for (let i = 0; i < bays; i++) {
        const t = (i + 0.5) / bays;
        const bx = alongX ? THREE.MathUtils.lerp(x0, x1, t) : x0;
        const bz = alongX ? z0 : THREE.MathUtils.lerp(z0, z1, t);
        const pw = bayW - 0.045; // Crisp 4.5cm dark recessed vertical seam between clinical panels!

        // Main pale matte clinical wall panel
        if (alongX) {
          pushInst(wallPanels, bx, y0 + height * 0.5, bz + nz * (pDepth * 0.5), pw, height - 0.06, pDepth);
          // Power outlet box mounted on the waist raceway
          pushInst(wallDetails, bx + pw * 0.18, y0 + 1.12, bz + nz * (pDepth + 0.048), 0.14, 0.075, 0.016);
          pushInst(wallDetails, bx - pw * 0.18, y0 + 1.12, bz + nz * (pDepth + 0.048), 0.14, 0.075, 0.016);
        } else {
          pushInst(wallPanels, bx + nx * (pDepth * 0.5), y0 + height * 0.5, bz, pDepth, height - 0.06, pw);
          pushInst(wallDetails, bx + nx * (pDepth + 0.048), y0 + 1.12, bz + pw * 0.18, 0.016, 0.075, 0.14);
          pushInst(wallDetails, bx + nx * (pDepth + 0.048), y0 + 1.12, bz - pw * 0.18, 0.016, 0.075, 0.14);
        }
      }
    };

    // Outer Lab Perimeter Walls (Zone D + Zone E)
    dressLabWall({ x0: 71.4, x1: 71.4, z0: -49.2, z1: -28.1, nx: 1, nz: 0 });  // Zone E West Wall
    dressLabWall({ x0: 127.4, x1: 127.4, z0: -49.2, z1: -28.1, nx: -1, nz: 0 }); // Zone D East Wall
    // Zone E & D South Walls (Z=-28.0, split cleanly around Door_Lab_4_to_E X=81.4 & Door_Lab_1_to_2 X=96.5!)
    dressLabWall({ x0: 71.5, x1: 79.8, z0: -28.0, z1: -28.0, nx: 0, nz: -1 });
    dressLabWall({ x0: 83.0, x1: 91.1, z0: -28.0, z1: -28.0, nx: 0, nz: -1 });
    dressLabWall({ x0: 91.7, x1: 94.9, z0: -28.0, z1: -28.0, nx: 0, nz: -1 });
    dressLabWall({ x0: 98.1, x1: 109.1, z0: -28.0, z1: -28.0, nx: 0, nz: -1 });
    dressLabWall({ x0: 109.7, x1: 127.3, z0: -28.0, z1: -28.0, nx: 0, nz: -1 });
    // North Walls of Lab (Z = -49.25 facing +Z into Lab, around doors!)
    dressLabWall({ x0: 71.5, x1: 79.8, z0: -49.25, z1: -49.25, nx: 0, nz: 1 });
    dressLabWall({ x0: 83.0, x1: 91.1, z0: -49.25, z1: -49.25, nx: 0, nz: 1 });
    dressLabWall({ x0: 91.7, x1: 109.1, z0: -49.25, z1: -49.25, nx: 0, nz: 1 });
    dressLabWall({ x0: 109.7, x1: 117.8, z0: -49.25, z1: -49.25, nx: 0, nz: 1 });
    dressLabWall({ x0: 121.0, x1: 127.3, z0: -49.25, z1: -49.25, nx: 0, nz: 1 });
    // Solid segments of internal Zone D/E (X=91.4) and Test Bay 1/2 (X=109.4) partitions
    for (const [px, nx] of [[91.15, -1], [91.65, 1]]) {
      dressLabWall({ x0: px, x1: px, z0: -49.2, z1: -46.55, nx, nz: 0 });
      dressLabWall({ x0: px, x1: px, z0: -30.45, z1: -28.1, nx, nz: 0 });
    }
    for (const [px, nx] of [[109.2, -1], [109.6, 1]]) {
      dressLabWall({ x0: px, x1: px, z0: -49.2, z1: -45.55, nx, nz: 0 });
      dressLabWall({ x0: px, x1: px, z0: -32.45, z1: -28.1, nx, nz: 0 });
    }

    // === SOUTH CLINICAL TEST WING WALLS (TESTKAMMERN 2, 3 & 4: Z=-27.6..+12.0) ===
    // Testkammer 2 (H=5.8m)
    dressLabWall({ x0: 91.7, x1: 94.9, z0: -27.6, z1: -27.6, nx: 0, nz: 1, height: 5.8 });
    dressLabWall({ x0: 98.1, x1: 127.3, z0: -27.6, z1: -27.6, nx: 0, nz: 1, height: 5.8 });
    dressLabWall({ x0: 127.4, x1: 127.4, z0: -27.5, z1: -8.3, nx: -1, nz: 0, height: 5.8 });
    dressLabWall({ x0: 91.65, x1: 91.65, z0: -27.5, z1: -8.3, nx: 1, nz: 0, height: 5.8 });
    dressLabWall({ x0: 91.7, x1: 107.8, z0: -8.25, z1: -8.25, nx: 0, nz: -1, height: 5.8 });
    dressLabWall({ x0: 111.0, x1: 127.3, z0: -8.25, z1: -8.25, nx: 0, nz: -1, height: 5.8 });
    // Testkammer 3 (H=4.5m)
    dressLabWall({ x0: 91.7, x1: 107.8, z0: -7.75, z1: -7.75, nx: 0, nz: 1, height: 4.5 });
    dressLabWall({ x0: 111.0, x1: 127.3, z0: -7.75, z1: -7.75, nx: 0, nz: 1, height: 4.5 });
    dressLabWall({ x0: 127.4, x1: 127.4, z0: -7.7, z1: 11.9, nx: -1, nz: 0, height: 4.5 });
    dressLabWall({ x0: 91.7, x1: 127.3, z0: 12.0, z1: 12.0, nx: 0, nz: -1, height: 4.5 });
    dressLabWall({ x0: 91.65, x1: 91.65, z0: -7.7, z1: 0.4, nx: 1, nz: 0, height: 4.5 });
    dressLabWall({ x0: 91.65, x1: 91.65, z0: 3.6, z1: 11.9, nx: 1, nz: 0, height: 4.5 });
    // Testkammer 4 (H=5.8m)
    dressLabWall({ x0: 71.4, x1: 71.4, z0: -27.5, z1: 11.9, nx: 1, nz: 0, height: 5.8 });
    dressLabWall({ x0: 71.5, x1: 79.8, z0: -27.6, z1: -27.6, nx: 0, nz: 1, height: 5.8 });
    dressLabWall({ x0: 83.0, x1: 91.1, z0: -27.6, z1: -27.6, nx: 0, nz: 1, height: 5.8 });
    dressLabWall({ x0: 71.5, x1: 91.1, z0: 12.0, z1: 12.0, nx: 0, nz: -1, height: 5.8 });
    dressLabWall({ x0: 91.15, x1: 91.15, z0: -27.5, z1: 0.4, nx: -1, nz: 0, height: 5.8 });
    dressLabWall({ x0: 91.15, x1: 91.15, z0: 3.6, z1: 11.9, nx: -1, nz: 0, height: 5.8 });

    buildBatch(wallPanels, labPanelMat);
    buildBatch(wallBaseboards, labBaseboardMat);
    buildBatch(wallRaceways, labRacewayMat);
    buildBatch(wallDetails, labBaseboardMat);

    // -----------------------------------------------------------------------
    // 2. LIGHT CLINICAL 3D FLOOR TILES WITH CRISP DARK GROUT SEAMS (Image 1!)
    //    Covers BOTH Zone D/E (-49.4..-28.1) AND South Test Wing (-27.6..+11.9)!
    // -----------------------------------------------------------------------
    this._addBox(55.8, 0.012, 61.4, 99.4, y0 + 0.004, -18.7, labBaseboardMat, 0);
    const tileMats = [];
    const tileStep = 1.20;
    const tileW = 1.16; // Crisp 4cm recessed dark 3D grout seams!
    for (let fx = 72.0; fx <= 126.8; fx += tileStep) {
      for (let fz = -48.85; fz <= 11.45; fz += tileStep) {
        pushInst(tileMats, fx, y0 + 0.011, fz, tileW, 0.016, tileW);
      }
    }
    buildBatch(tileMats, labTileMat);

    // -----------------------------------------------------------------------
    // 3. DETAILED SUSPENDED ACOUSTIC LAB CEILING GRID (Reference Image 3!)
    //    Covers Zone D/E (4.5m), Chamber 3 (4.5m), and Chambers 2 & 4 (5.8m)!
    // -----------------------------------------------------------------------
    const gridBars = [];
    const ceilTiles = [];
    const ceilVentsDark = [];
    const ceilVentsLight = [];
    const ceilLeds = [];

    const addLabCeilingGrid = (cx0, cx1, cz0, cz1, ceilY) => {
      const cStep = 1.50;
      const cSpanX = cx1 - cx0;
      const cSpanZ = cz1 - cz0;
      for (let gx = cx0; gx <= cx1 + 0.01; gx += cStep) {
        pushInst(gridBars, gx, ceilY - 0.055, (cz0 + cz1) * 0.5, 0.055, 0.075, cSpanZ);
      }
      for (let gz = cz0; gz <= cz1 + 0.01; gz += cStep) {
        pushInst(gridBars, (cx0 + cx1) * 0.5, ceilY - 0.055, gz, cSpanX, 0.075, 0.055);
      }
      let ix = 0;
      for (let px = cx0 + cStep * 0.5; px < cx1 - 0.3; px += cStep, ix++) {
        let iz = 0;
        for (let pz = cz0 + cStep * 0.5; pz < cz1 - 0.3; pz += cStep, iz++) {
          const isVent = (ix % 4 === 1 && iz % 4 === 1) || (ix % 4 === 3 && iz % 4 === 3);
          const isLed = !isVent && ((ix % 3 === 0 && iz % 3 === 1) || (ix % 4 === 2 && iz % 3 === 2));
          if (isVent) {
            pushInst(ceilTiles, px, ceilY - 0.025, pz, cStep - 0.08, 0.04, cStep - 0.08);
            pushInst(ceilVentsDark, px, ceilY - 0.062, pz, 0.92, 0.045, 0.92);
            pushInst(ceilVentsLight, px, ceilY - 0.078, pz, 0.70, 0.035, 0.70);
            pushInst(ceilVentsDark, px, ceilY - 0.092, pz, 0.46, 0.032, 0.46);
            pushInst(ceilVentsLight, px, ceilY - 0.104, pz, 0.22, 0.026, 0.22);
          } else if (isLed) {
            pushInst(ceilVentsDark, px, ceilY - 0.04, pz, cStep - 0.09, 0.05, cStep - 0.09);
            pushInst(ceilLeds, px, ceilY - 0.058, pz, cStep - 0.24, 0.025, cStep - 0.24);
          } else {
            pushInst(ceilTiles, px, ceilY - 0.025, pz, cStep - 0.08, 0.04, cStep - 0.08);
          }
        }
      }
    };

    addLabCeilingGrid(71.5, 127.3, -49.2, -28.1, y0 + H_LAB); // Zone D & Zone E (4.5m)
    addLabCeilingGrid(91.6, 127.3, -27.5, -8.3, y0 + 5.8);    // Testkammer 2 (5.8m)
    addLabCeilingGrid(91.6, 127.3, -7.7, 11.9, y0 + H_LAB);   // Testkammer 3 (4.5m)
    addLabCeilingGrid(71.5, 91.1, -27.5, 11.9, y0 + 5.8);     // Testkammer 4 (5.8m)

    buildBatch(gridBars, labBaseboardMat, false);
    buildBatch(ceilTiles, labCeilTileMat, false);
    buildBatch(ceilVentsDark, labBaseboardMat, false);
    buildBatch(ceilVentsLight, labRacewayMat, false);
    buildBatch(ceilLeds, labLedPanelMat, false);
  }

  // =========================================================================
  // 0. HEROIC ARMORED SECTOR -4 BLAST DOOR (Unified with SEKTOR 2 Blast Door Design!)
  // =========================================================================
  _buildContainerHallConnector() {
    const y0 = S4_FLOOR_Y;
    const dx = 31.26; // Flush with Container Hall East wall opening, zero wall blocking!
    const cz = -57.75;
    const width = 2.86;
    const height = 2.84;
    const leafW = width * 0.5;

    const frameGrp = new THREE.Group();
    frameGrp.position.set(dx, y0, cz);
    this.root.add(frameGrp);

    const addPart = (parent, w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      parent.add(m);
      return m;
    };

    const ledMat = new THREE.MeshStandardMaterial({ color: 0x22ff66, emissive: 0x18ee55, emissiveIntensity: 4.0 });

    // 1. Heavy Armored Rectangular Outer Frame & Top Lintel (exact SEKTOR 2 Blast Door silhouette!)
    addPart(frameGrp, 0.46, height + 0.24, 0.36, 0, height * 0.5, -leafW - 0.16, this.mats.blastSteel);
    addPart(frameGrp, 0.46, height + 0.24, 0.36, 0, height * 0.5, leafW + 0.16, this.mats.blastSteel);
    addPart(frameGrp, 0.50, 0.38, width + 0.68, 0, height + 0.12, 0, this.mats.blastSteel);

    // Sleek Top Horizontal LED Bar & Twin Vertical Side LED Strips on BOTH faces (-X Hall & +X Tunnel!)
    for (const faceX of [-1, 1]) {
      addPart(frameGrp, 0.08, 0.09, 1.35, faceX * 0.26, height + 0.12, 0, ledMat);
      for (const s of [-1, 1]) {
        addPart(frameGrp, 0.08, 1.85, 0.07, faceX * 0.23, 1.48, s * (leafW + 0.16), ledMat);
      }
    }

    // Clean raised threshold strip spanning the Container Hall / Tunnel floor seam (X=31.14..31.92)
    this._addBox(0.78, 0.022, 2.94, 31.53, y0 + 0.011, cz, this.mats.hazard, 1.0);
    // Clean dark-steel doorway reveal lining (X=31.42..31.96) sealing the carved wall opening cleanly into the tunnel
    this._addBox(0.56, 2.94, 0.14, 31.68, y0 + 1.47, cz - 1.54, this.mats.darkSteel, 0);
    this._addBox(0.56, 2.94, 0.14, 31.68, y0 + 1.47, cz + 1.54, this.mats.darkSteel, 0);
    this._addBox(0.56, 0.16, 3.22, 31.68, y0 + 2.92, cz, this.mats.darkSteel, 0);
    // Transverse tunnel entry bulkheads at X=31.96 sealing the wider tunnel walls cleanly behind the Container Hall wall
    this._addBox(0.18, 3.65, 1.28, 31.96, y0 + 1.825, cz - 2.12, this.mats.darkSteel, 0);
    this._addBox(0.18, 3.65, 1.28, 31.96, y0 + 1.825, cz + 2.12, this.mats.darkSteel, 0);
    this._addBox(0.18, 0.78, 3.16, 31.96, y0 + 3.26, cz, this.mats.darkSteel, 0);

    // Overhead Sector 4 Swiss Sci-Fi Signage mounted cleanly right above the top lintel LED bar (exact SEKTOR 2 placement!)
    const sign = makeSignMesh('SECTOR 4', 'MAINTENANCE TUNNEL // BIO-PROTOTYPE LAB', 2.04, 0.40, '#f2be16');
    // #4: slightly smaller + lower so the plaque no longer pokes into the hall ceiling
    sign.position.set(dx - 0.28, y0 + height + 0.40, cz);
    sign.rotation.y = -Math.PI * 0.5;
    this.root.add(sign);
    this._addVLight(29.8, y0 + 2.4, cz, 0xdce8f4, 6.5, 10.0);

    // 2. Twin Heavy Armored Split-Sliding Blast Leaves (exact SEKTOR 2 obsidian pockets, diagonal X-ribs & circular locking hub!)
    const doorGrp = new THREE.Group();
    doorGrp.name = 'S4_DOOR_S4_EntryDoor';
    doorGrp.position.set(dx, y0, cz);
    this.root.add(doorGrp);

    const buildBlastLeaf = (side) => {
      const leaf = new THREE.Group();
      leaf.position.set(0, height * 0.5, side * leafW * 0.5);
      addPart(leaf, 0.22, height, leafW - 0.02, 0, 0, 0, this.mats.blastSteel);
      for (const faceX of [-1, 1]) {
        addPart(leaf, 0.05, 0.96, leafW * 0.78, faceX * 0.12, 0.68, 0, this.mats.blastObsidian);
        addPart(leaf, 0.05, 0.96, leafW * 0.78, faceX * 0.12, -0.68, 0, this.mats.blastObsidian);
        addPart(leaf, 0.07, 0.25, leafW * 0.90, faceX * 0.13, 0, 0, this.mats.darkSteel);
        addPart(leaf, 0.06, 0.14, leafW * 0.88, faceX * 0.14, 0.64, 0, this.mats.blastSteel, side * 0.42);
        addPart(leaf, 0.06, 0.14, leafW * 0.88, faceX * 0.14, -0.64, 0, this.mats.blastSteel, -side * 0.42);
      }
      // Central Armored Circular Locking Hub mounted cleanly on left leaf seam (visible from both sides!)
      if (side < 0) {
        for (const faceX of [-1, 1]) {
          const hubOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.42, 0.10, 24), this.mats.darkSteel);
          hubOuter.rotation.z = Math.PI * 0.5;
          hubOuter.position.set(faceX * 0.15, 0, leafW * 0.5);
          leaf.add(hubOuter);
          const hubInner = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.25, 0.14, 20), this.mats.blastSteel);
          hubInner.rotation.z = Math.PI * 0.5;
          hubInner.position.set(faceX * 0.17, 0, leafW * 0.5);
          leaf.add(hubInner);
        }
      }
      return leaf;
    };

    const leafL = buildBlastLeaf(-1);
    const leafR = buildBlastLeaf(1);
    doorGrp.add(leafL, leafR);

    this.doors.push({
      id: 'S4_EntryDoor',
      group: doorGrp,
      x: dx,
      z: cz,
      axis: 'z',
      width,
      height,
      leafW,
      leafL,
      leafR,
      ledMat,
      locked: false,
      defective: false,
      lockReason: '',
      label: 'Panzerschleuse Sector 4',
      open: false,
      openProgress: 0,
    });
  }

  /**
   * Permanently sealed heavy armored blast door closing the far-end Container Hall
   * exit doorway (X=18.40, Z=-63.62, replacing the old white portal glow — reserved for Chapter 2!).
   */
  _buildContainerHallChapter2Door() {
    const y0 = S4_FLOOR_Y;
    const cx = 18.40;
    const dz = -63.62;
    const width = 3.05;
    const height = 3.22;
    const leafW = width * 0.5;

    const grp = new THREE.Group();
    grp.name = 'S4_DOOR_CHALL_Chapter2Door';
    grp.position.set(cx, y0, dz);
    this.root.add(grp);

    const addP = (parent, w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      parent.add(m);
      return m;
    };

    // Solid dark-steel backing bulkhead sealing any gap behind the door
    addP(grp, width + 0.80, height + 0.50, 0.30, 0, height * 0.5, -0.26, this.mats.blastObsidian);

    // Heavy armored outer door frame & top lintel
    addP(grp, 0.36, height + 0.25, 0.44, -leafW - 0.14, height * 0.5, 0.04, this.mats.blastSteel);
    addP(grp, 0.36, height + 0.25, 0.44, leafW + 0.14, height * 0.5, 0.04, this.mats.blastSteel);
    addP(grp, width + 0.64, 0.38, 0.48, 0, height + 0.12, 0.06, this.mats.blastSteel);

    // Locked red status LED bar & side indicator strips
    const ledMat = new THREE.MeshStandardMaterial({ color: 0xff2218, emissive: 0xff1810, emissiveIntensity: 4.0 });
    addP(grp, 1.35, 0.09, 0.08, 0, height + 0.12, 0.30, ledMat);
    for (const s of [-1, 1]) {
      addP(grp, 0.07, 1.85, 0.08, s * (leafW + 0.14), 1.55, 0.26, ledMat);
    }

    // Two heavy armored sealed blast door leaves with diagonal ribs & central locking wheel
    const buildLeaf = (side) => {
      const leaf = new THREE.Group();
      leaf.position.set(side * leafW * 0.5, height * 0.5, 0);
      addP(leaf, leafW - 0.02, height, 0.22, 0, 0, 0, this.mats.blastSteel);
      addP(leaf, leafW * 0.78, 1.05, 0.05, 0, 0.72, 0.12, this.mats.blastObsidian);
      addP(leaf, leafW * 0.78, 1.05, 0.05, 0, -0.72, 0.12, this.mats.blastObsidian);
      addP(leaf, leafW * 0.90, 0.26, 0.07, 0, 0, 0.13, this.mats.darkSteel);
      addP(leaf, leafW * 0.88, 0.14, 0.06, 0, 0.68, 0.14, this.mats.blastSteel, 0, 0, side * 0.42);
      addP(leaf, leafW * 0.88, 0.14, 0.06, 0, -0.68, 0.14, this.mats.blastSteel, 0, 0, -side * 0.42);
      return leaf;
    };
    const leafL = buildLeaf(-1);
    const leafR = buildLeaf(1);
    grp.add(leafL, leafR);

    // Central armored locking hub on seam
    const hubOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.12, 24), this.mats.darkSteel);
    hubOuter.rotation.x = Math.PI * 0.5;
    hubOuter.position.set(0, height * 0.5, 0.16);
    const hubInner = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.16, 20), this.mats.blastSteel);
    hubInner.rotation.x = Math.PI * 0.5;
    hubInner.position.set(0, height * 0.5, 0.18);
    grp.add(hubOuter, hubInner);

    // Overhead Sector 2 Signage (permanently locked — Chapter 2!)
    const sign2 = makeSignMesh('SECTOR 2', 'ACCESS LOCKED // CHAPTER 2', 2.7, 0.52, '#ff3b30');
    sign2.position.set(cx, y0 + height + 0.56, dz + 0.28);
    this.root.add(sign2);

    // Register as permanently locked door so pressing [E] gives authentic locked feedback!
    this.doors.push({
      id: 'CHALL_Chapter2Door',
      group: grp,
      x: cx,
      z: dz,
      axis: 'x',
      width,
      height,
      leafW,
      leafL,
      leafR,
      ledMat,
      locked: true,
      defective: false,
      lockReason: 'SEKTOR 2 — SCHWER VERRIEGELT (KAPITEL 2)',
      label: 'Panzertor Sektor 2 (Verriegelt)',
      open: false,
      openProgress: 0,
    });
  }

  // =========================================================================
  // 1. MODERN SCI-FI MAINTENANCE TUNNEL (40m, X=31.4..71.4, Z=-60.5..-55.0)
  //    Inspired by wireframe corridor + spaceship corridor kit + moody Red lighting!
  // =========================================================================
  _buildMaintenanceTunnel() {
    const y0 = S4_FLOOR_Y;
    const xStart = 31.62; // Starts right at the end of the blast door hazard threshold (ZERO floor Z-fighting!)
    const xSideStart = 31.92; // Side walls, bumpers & pipes start cleanly behind Container Hall wall (ZERO side clipping!)
    const xEnd = 71.4;
    const len = xEnd - xStart;
    const midX = (xStart + xEnd) * 0.5;
    const sideLen = (xEnd - 0.42) - xSideStart;
    const sideMidX = (xSideStart + (xEnd - 0.42)) * 0.5;
    const cz = -57.75;
    const h = 3.65;

    // 1. Modular Sci-Fi Tiled Floor + Center Recessed Lit Metal Grate Runner (Cool Facility Cyan/Blue matching Zone A!)
    this._addBox(len, 0.16, 5.5, midX, y0 - 0.08, cz, this.mats.scifiFloor, 1.8);
    // Grate & cyan LED strips start at X=31.64 (2cm clear of hazard threshold -> ZERO Z-fighting or LED bleed!)
    const grateLen = xEnd - 31.64;
    const grateMidX = (31.64 + xEnd) * 0.5;
    this._addBox(grateLen, 0.018, 1.55, grateMidX, y0 + 0.01, cz, this.mats.grateFloor, 1.2);
    this._addBox(grateLen, 0.024, 0.06, grateMidX, y0 + 0.014, cz - 0.80, this.mats.ledCyan, 0);
    this._addBox(grateLen, 0.024, 0.06, grateMidX, y0 + 0.014, cz + 0.80, this.mats.ledCyan, 0);

    // 2. Dark Paneled Sci-Fi Side Walls & Ceiling (end cleanly at xEnd - 0.42 = 70.98 -> ZERO Z-fighting with Zone A!)
    this._addWall(xSideStart, xEnd - 0.42, cz - 2.85, cz - 2.55, h, this.mats.scifiWall, y0, true, 2.2);
    this._addWall(xSideStart, xEnd - 0.42, cz + 2.55, cz + 2.85, h, this.mats.scifiWall, y0, true, 2.2);
    this._addBox(sideLen, 0.24, 5.7, sideMidX, y0 + h + 0.12, cz, this.mats.darkSteel, 2.4);

    // 3. Lower Sloped Armor Bumpers + Tubular Chrome Side Railings (start at xSideStart = 31.92 -> ZERO bleed outside!)
    for (const side of [-1, 1]) {
      const bz = cz + side * 2.26;
      const bumper = this._addBox(sideLen - 0.1, 0.78, 0.58, sideMidX, y0 + 0.34, bz, this.mats.darkSteel, 2.0);
      bumper.rotation.x = side * -0.35;
      const railGeo = new THREE.CylinderGeometry(0.026, 0.026, sideLen - 0.2, 8);
      railGeo.rotateZ(Math.PI * 0.5);
      const rTop = new THREE.Mesh(railGeo, this.mats.chromeRail);
      rTop.position.set(sideMidX, y0 + 1.02, cz + side * 1.92);
      this.root.add(rTop);
      const rMid = new THREE.Mesh(railGeo, this.mats.chromeRail);
      rMid.position.set(sideMidX, y0 + 0.68, cz + side * 1.92);
      this.root.add(rMid);

      // 3D Wall-Mounted Industrial Pipe Runs along BOTH side walls (plastisch wie oben!)
      const wallPipeGeo = new THREE.CylinderGeometry(0.072, 0.072, sideLen - 0.2, 10);
      wallPipeGeo.rotateZ(Math.PI * 0.5);
      const wp1 = new THREE.Mesh(wallPipeGeo, this.mats.yellowPipe);
      wp1.position.set(sideMidX, y0 + 1.55, cz + side * 2.38);
      this.root.add(wp1);
      const wp2 = new THREE.Mesh(wallPipeGeo, this.mats.chromeRail);
      wp2.position.set(sideMidX, y0 + 1.34, cz + side * 2.38);
      this.root.add(wp2);

      this.wallColliders.push({
        minX: xSideStart,
        maxX: xEnd - 0.42,
        minZ: side < 0 ? cz - 2.75 : cz + 1.85,
        maxZ: side < 0 ? cz - 1.85 : cz + 2.75,
        minY: y0,
        maxY: y0 + h,
        blockLaser: true,
      });
    }

    // 4. Overhead Conduit Pipes routed ONLY along outer side soffits (NEVER clips ceiling lights or SECTOR 4 sign!)
    const pipeGeo = new THREE.CylinderGeometry(0.068, 0.068, sideLen - 0.2, 8);
    pipeGeo.rotateZ(Math.PI * 0.5);
    for (const [py, pz, isYel] of [
      [y0 + h - 0.22, cz - 1.72, true],
      [y0 + h - 0.38, cz - 1.84, false],
      [y0 + h - 0.22, cz + 1.72, true],
      [y0 + h - 0.38, cz + 1.84, false],
    ]) {
      const p = new THREE.Mesh(pipeGeo, isYel ? this.mats.yellowPipe : this.mats.chromeRail);
      p.position.set(sideMidX, py, pz);
      this.root.add(p);
    }

    // 5. Structural Chamfered Sci-Fi Arch Ribs + True 3D Sculpted Wall Relief Modules + Continuous RED Lighting every 4.0m!
    let idx = 0;
    for (let tx = xStart + 2.5; tx < xEnd - 1.8; tx += 4.0) {
      idx++;
      for (const side of [-1, 1]) {
        this._addBox(0.32, h, 0.28, tx, y0 + h * 0.5, cz + side * 2.42, this.mats.darkSteel, 0);
        const haunch = this._addBox(0.32, 0.85, 0.28, tx, y0 + h - 0.40, cz + side * 2.10, this.mats.darkSteel, 0);
        haunch.rotation.x = side * 0.72;
        this._addBox(0.05, 1.04, 0.05, tx, y0 + 0.52, cz + side * 1.92, this.mats.chromeRail, 0);
        // Realistic dark-steel bolted pipe flange clamps (NO glowing orange rings!)
        this._addBox(0.16, 0.48, 0.18, tx, y0 + 1.44, cz + side * 2.38, this.mats.darkSteel, 0);

        if (tx + 2.0 < xEnd - 2.2) {
          // 3D beveled cool-blue wall light housing + recessed cyan tube
          this._addBox(1.52, 0.20, 0.14, tx + 2.0, y0 + 2.78, cz + side * 2.48, this.mats.darkSteel, 0);
          this._addBox(1.36, 0.08, 0.06, tx + 2.0, y0 + 2.78, cz + side * 2.42, this.mats.ledCyan, 0);

          // True 3D Sculpted Industrial Wall Relief Module (beveled armor frame + louvered vent slats + vertical conduits!)
          const wx = tx + 2.0;
          const wz = cz + side * 2.50;
          // Recessed dark structural surround frame
          this._addBox(2.45, 0.96, 0.10, wx, y0 + 2.12, wz, this.mats.darkSteel, 0);
          // 3D louvered ventilation slats on left half
          for (let s = 0; s < 5; s++) {
            this._addBox(0.95, 0.05, 0.14, wx - 0.52, y0 + 1.82 + s * 0.14, wz - side * 0.03, this.mats.blastSteel, 0);
          }
          // 3D armored equipment panel + twin vertical steel conduits on right half
          this._addBox(0.88, 0.72, 0.14, wx + 0.56, y0 + 2.12, wz - side * 0.03, this.mats.blastSteel, 0);
          this._addBox(0.06, 0.64, 0.18, wx + 0.26, y0 + 2.12, wz - side * 0.05, this.mats.chromeRail, 0);
          this._addBox(0.06, 0.64, 0.18, wx + 0.86, y0 + 2.12, wz - side * 0.05, this.mats.chromeRail, 0);
          // Subtle cyan status indicator dot on the equipment panel
          this._addBox(0.18, 0.04, 0.04, wx + 0.56, y0 + 2.34, wz - side * 0.10, this.mats.ledCyan, 0);
          // Bolted non-emissive steel pipe coupling collar at mid-span
          this._addBox(0.12, 0.22, 0.16, wx, y0 + 1.55, cz + side * 2.38, this.mats.darkSteel, 0);
          this._addBox(0.12, 0.20, 0.16, wx, y0 + 1.34, cz + side * 2.38, this.mats.darkSteel, 0);
        }
      }
      // Overhead structural truss beam
      this._addBox(0.34, 0.24, 4.9, tx, y0 + h - 0.12, cz, this.mats.darkSteel, 0);
      if (tx + 2.0 < xEnd - 2.2) {
        this._addBox(1.68, 0.10, 0.54, tx + 2.0, y0 + h - 0.06, cz, this.mats.darkSteel, 0);
        this._addBox(1.52, 0.05, 0.36, tx + 2.0, y0 + h - 0.09, cz, this.mats.ledCyan, 0);
        if (idx % 2 === 0) this._addCeilingVent(tx + 2.0, y0 + h - 0.03, cz + 0.92);
        if (idx % 2 === 1) {
          this._addVLight(tx + 2.0, y0 + 3.05, cz, 0x8ce4ff, 9.5, 13.0, 1.55);
        }
      }
    }

    // Tunnel Exit Bulkhead into Sector 4 (Sign cleanly below ceiling -> ZERO ceiling clipping!)
    this._addBox(0.6, 3.65, 0.6, xEnd, y0 + 1.825, cz - 2.1, this.mats.darkSteel, 0);
    this._addBox(0.6, 3.65, 0.6, xEnd, y0 + 1.825, cz + 2.1, this.mats.darkSteel, 0);
    this._addBox(0.6, 0.65, 4.8, xEnd, y0 + 3.32, cz, this.mats.darkSteel, 0);
    const s4Sign = makeSignMesh('SECTOR 4', 'SECURITY COMPLEX & BIO LAB', 2.9, 0.54, '#ff3322');
    s4Sign.position.set(xEnd - 0.32, y0 + 3.16, cz);
    s4Sign.rotation.y = -Math.PI * 0.5;
    this.root.add(s4Sign);

    // Clean Beveled Steel Floor Threshold Bar at X=71.40 spanning FULL wall-to-wall archway width!
    this._addBox(0.46, 0.036, 4.20, xEnd, y0 + 0.018, cz, this.mats.darkSteel, 0);
    this._addBox(0.18, 0.042, 4.00, xEnd, y0 + 0.021, cz, this.mats.chromeRail, 0);
  }

  // =========================================================================
  // 2. MODULAR CORRIDOR-STYLE SHELL & PARTITIONS (X=71.4..127.4, Z=-88..-28)
  // =========================================================================
  _buildSector4ShellAndPartitions() {
    const y0 = S4_FLOOR_Y;
    const H_CORR = 4.5;  // Tight, detailed sci-fi corridor height (Zones B, C2, D, E)!
    const H_A = 5.4;     // Zone A (enough headroom above the 2.6m Control Balcony!)
    const H_C = 7.6;     // Zone C Central Reactor / Attack Drone Arena!

    // Floors:
    // - Zones A, B, C, C2 (Z=-88..-49.5): Modular Sci-Fi Tiled Floor!
    this._addBox(56.0, 0.20, 38.5, 99.4, y0 - 0.10, -68.75, this.mats.scifiFloor, 2.0);
    // - Zones D & E Bio-Prototype Lab (Z=-49.5..-28.0): Dirty Clinical Tiled Lab Floor!
    this._addBox(56.0, 0.20, 21.5, 99.4, y0 - 0.10, -38.75, this.mats.bioLabFloor, 2.0);

    // Ceilings per zone (Zone D/E lab ceiling strictly inside Z=-49.25..-28.0 so it NEVER clips above Zone A door!)
    this._addBox(20.4, 0.30, 16.5, 81.4, y0 + H_A + 0.15, -57.75, this.mats.darkSteel, 2.5); // Zone A
    this._addBox(36.4, 0.30, 16.5, 109.4, y0 + H_CORR + 0.15, -57.75, this.mats.darkSteel, 2.5); // Zone B & C2
    this._addBox(36.4, 0.30, 22.0, 109.4, y0 + H_C + 0.15, -77.0, this.mats.pillarDark, 3.0); // Zone C Arena
    this._addBox(56.0, 0.30, 21.1, 99.4, y0 + H_CORR + 0.15, -38.65, this.mats.bioLabCeil, 2.4); // Zones D & E Bio-Lab!

    // Outer Perimeter Walls
    // West wall X=71.4 (leaving tunnel entrance Z=-59.6..-55.9, height 3.6m)
    this._addWall(71.0, 71.4, -66.2, -59.6, H_A, this.mats.scifiWall);
    this._addWall(71.0, 71.4, -55.9, -49.5, H_A, this.mats.scifiWall);
    this._addWall(71.0, 71.4, -59.6, -55.9, H_A - 3.6, this.mats.scifiWall, y0 + 3.6);
    this._addWall(71.0, 71.4, -49.5, -28.0, H_CORR, this.mats.bioLabWall);

    // West wall of Zone C (X=91.4, Z=-88..-66)
    this._addWall(91.0, 91.4, -88.2, -66.0, H_C, this.mats.scifiWall);

    // East outer wall (X=127.4)
    this._addWall(127.4, 127.8, -88.2, -66.0, H_C, this.mats.scifiWall);
    this._addWall(127.4, 127.8, -66.0, -49.5, H_CORR, this.mats.scifiWall);
    this._addWall(127.4, 127.8, -49.5, -28.0, H_CORR, this.mats.bioLabWall);

    // North outer wall of Zone C (Z=-88.0) & Partition Row 3 <-> South Lab Test Wing (Z=-28.0)
    this._addWall(91.0, 127.8, -88.4, -88.0, H_C, this.mats.scifiWall);
    // Z = -28.0 wall with 2 clean 3.0m doorways:
    //  - X = 79.9..82.9 (Door_Lab_4_to_E: Testkammer 4 -> Zone E Archive)
    //  - X = 95.0..98.0 (Door_Lab_1_to_2: Testkammer 1 -> Testkammer 2)
    this._addWall(71.0, 79.9, -28.0, -27.6, H_CORR, this.mats.bioLabWall);
    this._addWall(79.9, 82.9, -28.0, -27.6, H_CORR - 3.05, this.mats.bioLabWall, y0 + 3.05);
    this._addWall(82.9, 95.0, -28.0, -27.6, H_CORR, this.mats.bioLabWall);
    this._addWall(95.0, 98.0, -28.0, -27.6, H_CORR - 3.05, this.mats.bioLabWall, y0 + 3.05);
    this._addWall(98.0, 127.8, -28.0, -27.6, H_CORR, this.mats.bioLabWall);

    // === INTERNAL PARTITIONS ===
    // North wall of Zone A (Z=-66.0)
    this._addWall(71.4, 91.4, -66.25, -65.75, H_A, this.mats.scifiWall);

    // Partition A <-> B (X=91.4, doorway Z=-59.25..-56.25)
    this._addWall(91.15, 91.65, -66.0, -59.25, H_A, this.mats.scifiWall);
    this._addWall(91.15, 91.65, -56.25, -49.5, H_A, this.mats.scifiWall);
    this._addWall(91.15, 91.65, -59.25, -56.25, H_A - 3.1, this.mats.scifiWall, y0 + 3.1);

    // Partition B <-> C (Z=-66.0) with Armored 3D Observation Window Frame, Beveled Sill & Mullions (ZERO clipping!)
    this._addWall(91.4, 97.5, -66.25, -65.75, H_C, this.mats.scifiWall);
    this._addWall(105.5, 111.4, -66.25, -65.75, H_C, this.mats.scifiWall);
    this._addWall(97.5, 105.5, -66.25, -65.75, 1.05, this.mats.scifiWall);
    this._addWall(97.5, 105.5, -66.25, -65.75, H_C - 3.55, this.mats.scifiWall, y0 + 3.55);
    // 3D Armored Window Sill Ledge + Chrome Lip + Header + Side Jambs + 2 Vertical Mullions
    this._addBox(8.2, 0.12, 0.72, 101.5, y0 + 1.09, -66.0, this.mats.darkSteel, 0);
    this._addBox(8.1, 0.04, 0.78, 101.5, y0 + 1.15, -66.0, this.mats.chromeRail, 0);
    this._addBox(8.2, 0.16, 0.68, 101.5, y0 + 3.52, -66.0, this.mats.darkSteel, 0);
    for (const mx of [97.58, 100.15, 102.85, 105.42]) {
      this._addBox(0.18, 2.38, 0.62, mx, y0 + 2.33, -66.0, this.mats.darkSteel, 0);
      this._addBox(0.06, 2.34, 0.66, mx, y0 + 2.33, -66.0, this.mats.chromeRail, 0);
    }
    this._addBox(7.85, 2.30, 0.06, 101.5, y0 + 2.33, -66.0, this.mats.glass, 0);
    this.wallColliders.push({ minX: 97.5, maxX: 105.5, minZ: -66.25, maxZ: -65.75, minY: y0, maxY: y0 + H_C, blockLaser: false });

    // Partition B <-> C2 (X=111.4, doorway Z=-59.25..-56.25)
    this._addWall(111.15, 111.65, -66.0, -59.25, H_CORR, this.mats.scifiWall);
    this._addWall(111.15, 111.65, -56.25, -49.5, H_CORR, this.mats.scifiWall);
    this._addWall(111.15, 111.65, -59.25, -56.25, H_CORR - 3.1, this.mats.scifiWall, y0 + 3.1);

    // Partition C2 <-> C (Z=-66.0, wide archway X=115.4..123.4)
    this._addWall(111.4, 115.4, -66.25, -65.75, H_C, this.mats.scifiWall);
    this._addWall(123.4, 127.4, -66.25, -65.75, H_C, this.mats.scifiWall);
    this._addWall(115.4, 123.4, -66.25, -65.75, H_C - 4.0, this.mats.scifiWall, y0 + 4.0);

    // Partition Row 2 <-> Bio-Lab Row 3 (Z=-49.5)
    this._addWall(71.4, 79.9, -49.75, -49.25, H_A, this.mats.scifiWall);
    this._addWall(82.9, 91.4, -49.75, -49.25, H_A, this.mats.scifiWall);
    this._addWall(79.9, 82.9, -49.75, -49.25, H_A - 3.1, this.mats.scifiWall, y0 + 3.1);
    this._addWall(91.4, 111.4, -49.75, -49.25, H_CORR, this.mats.bioLabWall);
    this._addWall(111.4, 117.9, -49.75, -49.25, H_CORR, this.mats.bioLabWall);
    this._addWall(120.9, 127.4, -49.75, -49.25, H_CORR, this.mats.bioLabWall);
    this._addWall(117.9, 120.9, -49.75, -49.25, H_CORR - 3.1, this.mats.bioLabWall, y0 + 3.1);

    // Partition Zone D (Bio-Test Chamber) <-> Zone E (Bio-Observation Lab) at X=91.4 with Chrome-Framed Glass!
    this._addWall(91.15, 91.65, -49.5, -46.5, H_CORR, this.mats.bioLabWall);
    this._addWall(91.15, 91.65, -46.5, -40.5, 0.95, this.mats.bioLabWall);
    this._addWall(91.15, 91.65, -46.5, -40.5, H_CORR - 3.4, this.mats.bioLabWall, y0 + 3.4);
    this._addBox(0.08, 2.45, 6.0, 91.4, y0 + 2.18, -43.5, this.mats.glass, 0);
    this.wallColliders.push({ minX: 91.15, maxX: 91.65, minZ: -46.5, maxZ: -40.5, minY: y0, maxY: y0 + H_CORR, blockLaser: false });
    this._addWall(91.15, 91.65, -40.5, -37.5, H_CORR - 3.1, this.mats.bioLabWall, y0 + 3.1);
    this._addWall(91.15, 91.65, -37.5, -30.5, 0.95, this.mats.bioLabWall);
    this._addWall(91.15, 91.65, -37.5, -30.5, H_CORR - 3.4, this.mats.bioLabWall, y0 + 3.4);
    this._addBox(0.08, 2.45, 7.0, 91.4, y0 + 2.18, -34.0, this.mats.glass, 0);
    this.wallColliders.push({ minX: 91.15, maxX: 91.65, minZ: -37.5, maxZ: -30.5, minY: y0, maxY: y0 + H_CORR, blockLaser: false });
    this._addWall(91.15, 91.65, -30.5, -28.0, H_CORR, this.mats.bioLabWall);
  }

  // =========================================================================
  // ZONE A: Corridor-Framed Hub, Pressure Plates #1 & #2, Extendable Stairs
  // =========================================================================
  _buildZoneA() {
    const y0 = S4_FLOOR_Y;
    const H_A = 5.4;

    // Flush seamless grated corridor walkway matching exact tunnel grate width (1.55m, starting flush at X=71.40!)
    this._addBox(20.0, 0.018, 1.55, 81.4, y0 + 0.01, -57.75, this.mats.grateFloor, 1.2);
    this._addBox(20.0, 0.024, 0.06, 81.4, y0 + 0.014, -58.55, this.mats.ledCyan, 0);
    this._addBox(20.0, 0.024, 0.06, 81.4, y0 + 0.014, -56.95, this.mats.ledCyan, 0);

    // 3D Industrial Wall Pipe Manifolds & Equipment Cabinets in Zone A (plastisch wie oben!)
    const zAPipeGeo = new THREE.CylinderGeometry(0.08, 0.08, 18.8, 10);
    zAPipeGeo.rotateZ(Math.PI * 0.5);
    for (const [py, isYel] of [[y0 + 3.45, true], [y0 + 3.20, false], [y0 + 2.95, true]]) {
      const mp = new THREE.Mesh(zAPipeGeo, isYel ? this.mats.yellowPipe : this.mats.chromeRail);
      mp.position.set(81.4, py, -65.58);
      this.root.add(mp);
    }
    for (const bx of [73.5, 78.5, 83.5, 88.5]) {
      this._addBox(0.24, 5.2, 0.24, bx, y0 + 2.6, -65.62, this.mats.darkSteel, 0);
      this._addBox(0.95, 1.35, 0.24, bx + 1.4, y0 + 1.45, -65.62, this.mats.darkSteel, 0);
      this._addBox(0.75, 0.14, 0.06, bx + 1.4, y0 + 1.95, -65.48, this.mats.ledCyan, 0);
    }

    // Internal modular corridor ribs & ceiling light strips
    for (const rx of [75.5, 81.5, 87.5]) {
      this._addBox(0.32, 0.28, 15.8, rx, y0 + H_A - 0.14, -57.75, this.mats.darkSteel, 0);
      this._addBox(2.2, 0.06, 0.55, rx, y0 + H_A - 0.04, -57.75, this.mats.ledWhite, 0);
      this._addCeilingVent(rx, y0 + H_A - 0.03, -62.0);
    }

    // Subdividing corridor baffle wall in NW bay (creates tighter corridor flow around Cargo Cube #1!)
    this._addWall(80.6, 81.2, -65.8, -60.4, H_A, this.mats.scifiWall);
    this._addBox(0.10, 3.6, 0.08, 80.9, y0 + 2.2, -60.35, this.mats.ledOrange, 0);

    // 2 Sculpted 3D Architectural Pillars with Wide Plinth, Tapered Shaft, Flared Capital & RECESSED 3D Light Groove!
    for (const [px, pz] of [[77.0, -60.2], [85.8, -60.2]]) {
      this.wallColliders.push({ minX: px - 0.64, maxX: px + 0.64, minZ: pz - 0.64, maxZ: pz + 0.64, minY: y0, maxY: y0 + H_A, blockLaser: true });
      // Wide heavy beveled base plinth (bottom)
      this._addBox(1.32, 0.55, 1.32, px, y0 + 0.275, pz, this.mats.darkSteel, 0);
      this._addBox(1.16, 0.28, 1.16, px, y0 + 0.69, pz, this.mats.blastSteel, 0);
      // Tapered central structural core shaft
      this._addBox(0.92, 3.65, 0.92, px, y0 + 2.65, pz, this.mats.pillarDark, 0);
      // Flared heavy armored capital collar (top)
      this._addBox(1.16, 0.30, 1.16, px, y0 + 4.62, pz, this.mats.blastSteel, 0);
      this._addBox(1.34, 0.62, 1.34, px, y0 + 5.08, pz, this.mats.darkSteel, 0);
      // Recessed 3D vertical light channel on front (+Z) and back (-Z): flanking steel cheeks + embedded warm glow + cross retainers!
      for (const s of [-1, 1]) {
        const fz = pz + s * 0.50;
        this._addBox(0.28, 3.55, 0.14, px - 0.28, y0 + 2.65, fz, this.mats.armorPlate, 0);
        this._addBox(0.28, 3.55, 0.14, px + 0.28, y0 + 2.65, fz, this.mats.armorPlate, 0);
        // Embedded warm orange light recessed INSIDE the groove between the two cheek plates!
        this._addBox(0.14, 3.35, 0.05, px, y0 + 2.65, pz + s * 0.48, this.mats.ledOrange, 0);
        // 4 Horizontal steel retainer bands spanning across the recessed light channel
        for (const ry of [1.45, 2.25, 3.05, 3.85]) {
          this._addBox(0.32, 0.08, 0.16, px, y0 + ry, fz, this.mats.chromeRail, 0);
        }
      }
    }

    const doorAB = this._createSlidingDoor({
      id: 'Door_A_to_B',
      x: 91.4,
      z: -57.75,
      axis: 'z',
      width: 2.8,
      height: 2.95,
      locked: true,
      lockReason: 'BEIDE DRUCKPLATTEN BENÖTIGEN EINEN FRACHTWÜRFEL (≥ 180 KG)',
      label: 'Sicherheitsschleuse Sektor B',
    });

    // Both Pressure Plates in Zone A must be weighted simultaneously to unlock & open Door AB toward Reactor Hall!
    let plate1Active = false;
    let plate2Active = false;
    const syncZoneADoor = () => {
      const bothPressed = plate1Active && plate2Active;
      const wasOpen = doorAB.open;
      doorAB.locked = !bothPressed;
      doorAB.open = bothPressed;
      if (bothPressed && !wasOpen) {
        this.audio?.playSlideDoor?.();
        this.ui?.showToast('BEIDE DRUCKPLATTEN AKTIV — SCHLEUSE RICHTUNG REAKTORRAUM GEÖFFNET!');
      } else if (!bothPressed && wasOpen) {
        this.audio?.playSlideDoor?.();
        this.ui?.showToast('DRUCKPLATTE ENTLASTET — SCHLEUSE SCHLIESST!');
      } else if (plate1Active || plate2Active) {
        this.audio?.playComputerClick?.();
        this.ui?.showToast('DRUCKPLATTE 1/2 AKTIV — ZWEITEN WÜRFEL AUF DIE ANDERE PLATTE STELLEN!');
      }
    };

    this._createPressurePlate({
      id: 'Plate_1',
      x: 86.5,
      z: -55.0,
      minWeight: 180,
      targetX: 91.0,
      targetZ: -57.75,
      label: 'Druckplatte #1 (≥180 kg)',
      onChange: (pressed) => {
        plate1Active = pressed;
        syncZoneADoor();
      },
    });

    this._createPressurePlate({
      id: 'Plate_2',
      x: 75.5,
      z: -54.2,
      minWeight: 180,
      targetX: 91.0,
      targetZ: -57.75,
      label: 'Druckplatte #2 (≥180 kg)',
      onChange: (pressed) => {
        plate2Active = pressed;
        syncZoneADoor();
      },
    });

    this._createCargoCube('S4_CargoCube_1', 75.5, y0, -63.5);
    this._createCargoCube('S4_CargoCube_2', 88.0, y0, -63.5);

    const signB = makeSignMesh('SECTOR 4B', 'LASER SECURITY CORRIDOR', 2.6, 0.62, '#ff6622');
    signB.position.set(91.1, y0 + 3.45, -57.75);
    signB.rotation.y = -Math.PI * 0.5;
    this.root.add(signB);

    this._addVLight(77.5, y0 + 4.4, -57.75, 0xd8f0ff, 12.0, 16.0);
    this._addVLight(86.5, y0 + 4.4, -57.75, 0xffd296, 11.0, 16.0);
  }

  // =========================================================================
  // ZONE B: Tight Modular Laser Security Corridor + Touch-Terminal #1
  // =========================================================================
  _buildZoneB() {
    const y0 = S4_FLOOR_Y;
    const H_CORR = 4.5;

    // Central grated corridor floor + cyan edge lights (spaceship-corridor-kit!)
    this._addBox(19.0, 0.02, 2.4, 101.4, y0 + 0.01, -57.75, this.mats.grateFloor, 1.2);
    this._addBox(19.0, 0.03, 0.06, 101.4, y0 + 0.015, -58.98, this.mats.ledCyan, 0);
    this._addBox(19.0, 0.03, 0.06, 101.4, y0 + 0.015, -56.52, this.mats.ledCyan, 0);

    // Corridor ceiling ribs, small spinning ceiling fans & bright white overhead light panels (exact Image 3!)
    for (const rx of [94.0, 99.5, 105.0, 109.5]) {
      this._addBox(0.30, 0.26, 16.2, rx, y0 + H_CORR - 0.13, -57.75, this.mats.darkSteel, 0);
      this._addBox(1.9, 0.08, 0.56, rx + 1.4, y0 + H_CORR - 0.05, -57.75, this.mats.darkSteel, 0);
      this._addBox(1.74, 0.05, 0.42, rx + 1.4, y0 + H_CORR - 0.07, -57.75, this.mats.ledWhite, 0);
      this._addCeilingVent(rx + 2.9, y0 + H_CORR - 0.04, -57.75);
    }

    // Tighter corridor partition walls framing the two Laser Security Gates
    this._addWall(95.5, 97.5, -66.0, -61.5, H_CORR, this.mats.scifiWall);
    this._addWall(95.5, 97.5, -54.0, -49.5, H_CORR, this.mats.scifiWall);
    this._addWall(103.5, 105.5, -66.0, -61.5, H_CORR, this.mats.scifiWall);
    this._addWall(103.5, 105.5, -54.0, -49.5, H_CORR, this.mats.scifiWall);

    this._createLaserBarrier({
      id: 'LaserBarrier_1',
      origin: new THREE.Vector3(96.5, y0, -54.05),
      dir: new THREE.Vector3(0, 0, -1),
      maxLen: 7.4,
      heights: [0.42, 0.98, 1.54],
      deflectDir: new THREE.Vector3(-1, 0, 0),
    });

    this._createLaserBarrier({
      id: 'LaserBarrier_2',
      origin: new THREE.Vector3(104.5, y0, -61.45),
      dir: new THREE.Vector3(0, 0, 1),
      maxLen: 7.4,
      heights: [0.42, 0.98, 1.54],
      deflectDir: new THREE.Vector3(1, 0, 0),
    });

    this._createDeflectorBox('S4_DeflectorBox_1', 93.2, y0, -63.2);
    this._createDeflectorBox('S4_DeflectorBox_2', 93.2, y0, -52.2);

    const doorBC = this._createSlidingDoor({
      id: 'Door_B_to_C2',
      x: 111.4,
      z: -57.75,
      axis: 'z',
      width: 2.8,
      height: 2.95,
      locked: true,
      defective: true,
      lockReason: 'TÜR DEFEKT — TOUCH-TERMINAL DANEBEN HACKEN!',
      label: 'Defekte Schleuse (Sektor C)',
    });

    this._createTouchTerminal({
      id: 'S4_HackTerm_1',
      doorId: doorBC.id,
      x: 111.08,
      y: y0 + 1.48,
      z: -55.3,
      rotY: -Math.PI * 0.5,
      difficulty: 1,
      title: 'SCHLEUSE C-01 // SICHERHEITSKNOTEN',
    });

    const signC = makeSignMesh('SECTOR 4C', 'REACTOR HALL // WARNING: ATTACK DRONE', 2.8, 0.62, '#ff3322');
    signC.position.set(111.08, y0 + 3.45, -57.75);
    signC.rotation.y = -Math.PI * 0.5;
    this.root.add(signC);

    this._addVLight(96.5, y0 + 3.8, -57.75, 0xff3b28, 9.0, 14.0);
    this._addVLight(106.5, y0 + 3.8, -57.75, 0xd4ecff, 10.0, 15.0);
  }

  // =========================================================================
  // GROUNDED HIGH-DETAIL REACTOR ENERGY CORE (Images 1-5 Inspiration!)
  // =========================================================================
  _createDetailedEnergyCore(tx, tz, pipeDirX = -1) {
    const y0 = S4_FLOOR_Y;
    const grp = new THREE.Group();
    grp.position.set(tx, y0, tz);
    this.root.add(grp);

    const coreGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x8ef6ff,
      emissiveIntensity: 6.5,
      roughness: 0.08,
    });
    const orbitRingMat = new THREE.MeshStandardMaterial({
      color: 0xe6ffff,
      emissive: 0x4ef0ff,
      emissiveIntensity: 5.2,
      roughness: 0.1,
    });
    const sphereFieldMat = new THREE.MeshPhysicalMaterial({
      color: 0x66e8ff,
      transparent: true,
      opacity: 0.16,
      roughness: 0.08,
      metalness: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const bluePipeMat = new THREE.MeshStandardMaterial({
      color: 0x2f6da3,
      roughness: 0.36,
      metalness: 0.48,
    });

    // 1. Heavy Grounded Stepped Cylindrical Base Plinth (solidly anchored on floor!)
    const baseBot = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.35, 0.72, 28), this.mats.darkSteel);
    baseBot.position.y = 0.36;
    grp.add(baseBot);
    const baseTop = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 2.02, 0.22, 28), this.mats.blastSteel);
    baseTop.position.y = 0.82;
    grp.add(baseTop);
    // Lower central plasma emitter pedestal
    const botPylon = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.75, 16), this.mats.chromeRail);
    botPylon.position.y = 1.25;
    grp.add(botPylon);
    const botRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 8, 20), this.mats.ledCyan);
    botRing.rotation.x = Math.PI * 0.5;
    botRing.position.y = 1.62;
    grp.add(botRing);

    // 2. Heavy Matching Upper Containment Dome + Ceiling Exhaust Collar (reaches up cleanly to ceiling!)
    const capDome = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.98, 0.78, 28), this.mats.darkSteel);
    capDome.position.y = 5.45;
    grp.add(capDome);
    const capRim = new THREE.Mesh(new THREE.CylinderGeometry(1.98, 1.98, 0.24, 28), this.mats.blastSteel);
    capRim.position.y = 4.98;
    grp.add(capRim);
    const topPylon = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.72, 16), this.mats.chromeRail);
    topPylon.position.y = 4.55;
    grp.add(topPylon);
    // Exhaust stack connecting solidly up into the 7.6m Reactor Hall ceiling!
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 1.85, 20), this.mats.chromeRail);
    stack.position.y = 6.72;
    grp.add(stack);
    for (const ry of [6.05, 6.42]) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.04, 8, 24), this.mats.ledWhite);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.y = ry;
      grp.add(collar);
    }

    // 3. Six Massive Radial Containment Columns with 4 Brushed-Steel Clamping Collars & Inner Cyan LEDs!
    const colRadius = 1.78;
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI * 2) / 6;
      const cx = Math.cos(ang) * colRadius;
      const cz = Math.sin(ang) * colRadius;

      const colGrp = new THREE.Group();
      colGrp.position.set(cx, 0, cz);
      colGrp.rotation.y = -ang;
      grp.add(colGrp);

      // Main vertical armored column
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.36, 5.25, 0.36), this.mats.pillarDark);
      shaft.position.y = 3.15;
      colGrp.add(shaft);

      // 4 Heavy Horizontal Brushed-Steel Magnetic Clamping Collars per column (exact reference detail!)
      for (const cy of [1.45, 2.55, 3.65, 4.75]) {
        const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.46), this.mats.chromeRail);
        clamp.position.y = cy;
        colGrp.add(clamp);
        // Inner cyan energy strip facing the plasma core
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.24), this.mats.ledCyan);
        led.position.set(-0.24, cy, 0);
        colGrp.add(led);
      }
    }

    // 4. Metallic Equatorial Gimbal Ring connecting all 6 columns around the plasma sphere
    const eqRing = new THREE.Mesh(new THREE.TorusGeometry(1.76, 0.075, 12, 36), this.mats.chromeRail);
    eqRing.rotation.x = Math.PI * 0.5;
    eqRing.position.y = 3.10;
    grp.add(eqRing);

    // 5. Glowing White-Cyan Plasma Core Sphere + Outer Translucent Field + 3 Animated Orbiting Rings!
    const coreSphere = new THREE.Mesh(new THREE.SphereGeometry(0.76, 24, 18), coreGlowMat);
    coreSphere.position.y = 3.10;
    grp.add(coreSphere);

    const outerField = new THREE.Mesh(new THREE.SphereGeometry(1.38, 24, 18), sphereFieldMat);
    outerField.position.y = 3.10;
    grp.add(outerField);

    const ringSpecs = [
      { r: 1.06, rx: 0.48, rz: 0.32, spdX: 0.9, spdY: 1.4 },
      { r: 1.18, rx: -0.62, rz: 0.78, spdX: -1.1, spdY: 0.8 },
      { r: 1.28, rx: 1.15, rz: -0.45, spdX: 0.65, spdY: -1.25 },
    ];
    const orbitRings = [];
    for (const rs of ringSpecs) {
      const rMesh = new THREE.Mesh(new THREE.TorusGeometry(rs.r, 0.032, 10, 42), orbitRingMat);
      rMesh.position.y = 3.10;
      rMesh.rotation.set(rs.rx, 0, rs.rz);
      grp.add(rMesh);
      orbitRings.push({ mesh: rMesh, spdX: rs.spdX, spdY: rs.spdY });
    }

    // 6. Heavy Blue Coolant Feed Pipes with Yellow Valve Housings & Handwheels (Images 2, 3, 4!)
    for (const pzOff of [-0.55, 0.55]) {
      const pipeLen = 3.2;
      const pipeGeo = new THREE.CylinderGeometry(0.24, 0.24, pipeLen, 14);
      pipeGeo.rotateZ(Math.PI * 0.5);
      const pMesh = new THREE.Mesh(pipeGeo, bluePipeMat);
      pMesh.position.set(pipeDirX * (1.8 + pipeLen * 0.5), 0.34, pzOff);
      grp.add(pMesh);

      // Steel pipe mounting collars
      for (const px of [2.3, 3.8, 4.7]) {
        const col = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.03, 8, 16), this.mats.darkSteel);
        col.rotation.y = Math.PI * 0.5;
        col.position.set(pipeDirX * px, 0.34, pzOff);
        grp.add(col);
      }

      // Yellow square valve housing + top steel handwheel!
      const vBox = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.64, 0.54), this.mats.yellowPipe);
      vBox.position.set(pipeDirX * 3.1, 0.38, pzOff);
      grp.add(vBox);
      const vStem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 8), this.mats.darkSteel);
      vStem.position.set(pipeDirX * 3.1, 0.80, pzOff);
      grp.add(vStem);
      const vWheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.028, 8, 16), this.mats.darkSteel);
      vWheel.rotation.x = Math.PI * 0.5;
      vWheel.position.set(pipeDirX * 3.1, 0.92, pzOff);
      grp.add(vWheel);
    }

    // 7. Two Hazard-Striped Safety Beacon Posts with Glowing Red Cylinder Lamps!
    for (const sz of [-2.85, 2.85]) {
      const postGrp = new THREE.Group();
      postGrp.position.set(-pipeDirX * 2.45, 0, sz);
      grp.add(postGrp);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.42), this.mats.darkSteel);
      foot.position.y = 0.06;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 1.55, 10), this.mats.hazard);
      pole.position.y = 0.86;
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 12), this.mats.ledRed);
      lamp.position.y = 1.72;
      const lampCap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 12), this.mats.darkSteel);
      lampCap.position.y = 1.85;
      postGrp.add(foot, pole, lamp, lampCap);
    }

    // 8. Detailed Angled Reactor Telemetry Control Console facing OUTWARD toward the player (zero trim clipping!)
    const consGrp = new THREE.Group();
    consGrp.position.set(-pipeDirX * 3.9, 0, 0);
    consGrp.rotation.y = pipeDirX < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    grp.add(consGrp);
    const cBase = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.94, 0.62), this.mats.darkSteel);
    cBase.position.y = 0.47;
    // Offset amber corner trims cleanly proud of cBase (no coplanar Z-fighting!)
    const cTrimL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.06), this.mats.trimAmber);
    cTrimL.position.set(-0.585, 0.47, 0.315);
    const cTrimR = cTrimL.clone();
    cTrimR.position.x = 0.585;
    const cDesk = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.12, 0.74), this.mats.blastSteel);
    cDesk.position.set(0, 1.00, 0.05);
    cDesk.rotation.x = 0.42;
    // Recessed 3D Screen Housing Bezel around the angled desk display!
    const deskBezelGrp = new THREE.Group();
    deskBezelGrp.position.set(0, 1.07, 0.075);
    deskBezelGrp.rotation.x = 0.42;
    const deskTex = makeReactorConsoleDeskTex();
    const deskScreenMat = new THREE.MeshStandardMaterial({ map: deskTex, emissiveMap: deskTex, emissive: 0xffffff, emissiveIntensity: 0.95, roughness: 0.18 });
    const cScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.50), deskScreenMat);
    cScreen.rotation.x = -Math.PI * 0.5;
    deskBezelGrp.add(cScreen);
    // 4 raised 3D bezel lip walls framing the recessed desk screen
    const bTop = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.045, 0.055), this.mats.darkSteel);
    bTop.position.set(0, 0.018, -0.27);
    const bBot = bTop.clone(); bBot.position.z = 0.27;
    const bL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, 0.59), this.mats.darkSteel);
    bL.position.set(-0.535, 0.018, 0);
    const bR = bL.clone(); bR.position.x = 0.535;
    deskBezelGrp.add(bTop, bBot, bL, bR);

    // Recessed 3D Monitor Housing around the upper coolant display!
    const cTopBar = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.38, 0.09), this.mats.darkSteel);
    cTopBar.position.set(0, 1.40, -0.25);
    const topTex = makeReactorConsoleTopTex();
    const topScreenMat = new THREE.MeshStandardMaterial({ map: topTex, emissiveMap: topTex, emissive: 0xffffff, emissiveIntensity: 0.95, roughness: 0.18 });
    const cTopScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.24), topScreenMat);
    cTopScreen.position.set(0, 1.40, -0.202);
    // 4 raised 3D bezel lip walls framing the recessed upper display
    const uTop = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.05, 0.05), this.mats.blastSteel);
    uTop.position.set(0, 1.54, -0.19);
    const uBot = uTop.clone(); uBot.position.y = 1.26;
    const uL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.33, 0.05), this.mats.blastSteel);
    uL.position.set(-0.56, 1.40, -0.19);
    const uR = uL.clone(); uR.position.x = 0.56;
    consGrp.add(uTop, uBot, uL, uR);

    // 3D Tactile Control Levers & Indicator Buttons along bottom lip of console
    for (let k = 0; k < 5; k++) {
      const btn = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.06), k === 0 ? this.mats.ledRed : this.mats.trimAmber);
      btn.position.set(-0.36 + k * 0.18, 0.91, 0.36);
      consGrp.add(btn);
    }
    consGrp.add(cBase, cTrimL, cTrimR, cDesk, deskBezelGrp, cTopBar, cTopScreen);

    // 9. Floor Lit Power Conduit Trench leading away from the core
    const trench = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.03, 0.34), this.mats.darkSteel);
    trench.position.set(-pipeDirX * 2.1, 0.015, 0);
    grp.add(trench);
    const trenchLed = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.036, 0.14), this.mats.ledCyan);
    trenchLed.position.set(-pipeDirX * 2.1, 0.018, 0);
    grp.add(trenchLed);

    // Solid base collider so player & drone never walk/clip through the grounded reactor plinth!
    this.wallColliders.push({
      minX: tx - 2.15,
      maxX: tx + 2.15,
      minZ: tz - 2.15,
      maxZ: tz + 2.15,
      minY: y0,
      maxY: y0 + 7.6,
      blockLaser: true,
    });

    this.reactorCores.push({ coreSphere, orbitRings, phase: tx * 0.3 + tz * 0.2 });
    this._addVLight(tx, y0 + 3.2, tz, 0x4ef0ff, 18.0, 22.0, 1.45);
  }

  // =========================================================================
  // ZONE C: Grand Reactor Hall & Attack Drone Arena
  // =========================================================================
  _buildZoneC_DroneArena() {
    const y0 = S4_FLOOR_Y;
    const H_C = 7.6;

    // Recessed 3D Coffered Skylight Bays positioned cleanly BETWEEN the 4 pillars (NEVER colliding with pillar tops!)
    for (const sx of [95.0, 104.5, 113.5, 123.0]) {
      for (const sz of [-70.0, -77.25, -84.5]) {
        this._addBox(2.9, 0.18, 3.6, sx, y0 + H_C - 0.09, sz, this.mats.darkSteel, 0);
        this._addBox(2.3, 0.06, 3.0, sx, y0 + H_C - 0.06, sz, this.mats.ledCyan, 0);
      }
    }

    for (const [px, pz] of [[100.0, -73.0], [118.0, -73.0], [100.0, -81.5], [118.0, -81.5]]) {
      this.wallColliders.push({ minX: px - 1.05, maxX: px + 1.05, minZ: pz - 1.05, maxZ: pz + 1.05, minY: y0, maxY: y0 + H_C, blockLaser: true });
      // Thick Sculpted 3D Architectural Pillars (matching Zone A style, scaled for 7.6m Reactor Hall!)
      // Wide beveled base plinth
      this._addBox(2.12, 0.65, 2.12, px, y0 + 0.325, pz, this.mats.darkSteel, 0);
      this._addBox(1.88, 0.32, 1.88, px, y0 + 0.81, pz, this.mats.blastSteel, 0);
      // Tapered central structural shaft
      this._addBox(1.56, 5.45, 1.56, px, y0 + 3.68, pz, this.mats.pillarDark, 0);
      // Flared top capital collar
      this._addBox(1.88, 0.36, 1.88, px, y0 + 6.58, pz, this.mats.blastSteel, 0);
      this._addBox(2.14, 0.84, 2.14, px, y0 + 7.18, pz, this.mats.darkSteel, 0);
      // Recessed 3D vertical orange light grooves on ALL 4 sides (flanking steel cheeks + embedded light + chrome bands!)
      for (const s of [-1, 1]) {
        // +Z / -Z faces
        const fz = pz + s * 0.82;
        this._addBox(0.46, 5.30, 0.16, px - 0.44, y0 + 3.68, fz, this.mats.armorPlate, 0);
        this._addBox(0.46, 5.30, 0.16, px + 0.44, y0 + 3.68, fz, this.mats.armorPlate, 0);
        this._addBox(0.18, 5.05, 0.05, px, y0 + 3.68, pz + s * 0.79, this.mats.ledOrange, 0);
        // +X / -X faces
        const fx = px + s * 0.82;
        this._addBox(0.16, 5.30, 0.46, fx, y0 + 3.68, pz - 0.44, this.mats.armorPlate, 0);
        this._addBox(0.16, 5.30, 0.46, fx, y0 + 3.68, pz + 0.44, this.mats.armorPlate, 0);
        this._addBox(0.05, 5.05, 0.18, px + s * 0.79, y0 + 3.68, pz, this.mats.ledOrange, 0);
        // 5 Horizontal brushed-chrome retainer bands spanning across each recessed light groove
        for (const ry of [1.65, 2.65, 3.65, 4.65, 5.65]) {
          this._addBox(0.48, 0.09, 0.18, px, y0 + ry, fz, this.mats.chromeRail, 0);
          this._addBox(0.18, 0.09, 0.48, fx, y0 + ry, pz, this.mats.chromeRail, 0);
        }
      }
    }

    // Dark recessed sub-floor + Clean 3D Matte Light-Slate Floor Tiles with Crisp Narrow 3D Grout Seams (Start-Room Style!)
    this._addBox(36.0, 0.02, 22.0, 109.4, y0 + 0.005, -77.0, this.mats.blastObsidian, 0);
    const tileDummy = new THREE.Object3D();
    const tileMats = [];
    const boltMats = [];
    const step = 1.50;
    const plateSize = 1.44; // Crisp 6cm recessed dark 3D grout seams between every tile!
    for (let fx = 92.15; fx <= 126.7; fx += step) {
      for (let fz = -87.25; fz <= -66.7; fz += step) {
        tileDummy.position.set(fx, y0 + 0.016, fz);
        tileDummy.scale.set(plateSize, 0.024, plateSize);
        tileDummy.updateMatrix();
        tileMats.push(tileDummy.matrix.clone());
        // 4 subtle recessed metallic corner bolts per tile (exact Start-Room floor detail!)
        for (const bx of [-0.62, 0.62]) {
          for (const bz of [-0.62, 0.62]) {
            tileDummy.position.set(fx + bx, y0 + 0.029, fz + bz);
            tileDummy.scale.set(0.045, 0.006, 0.045);
            tileDummy.updateMatrix();
            boltMats.push(tileDummy.matrix.clone());
          }
        }
      }
    }
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const floorPlatesIM = new THREE.InstancedMesh(unitBox, this.mats.armorPlate, tileMats.length);
    for (let i = 0; i < tileMats.length; i++) floorPlatesIM.setMatrixAt(i, tileMats[i]);
    floorPlatesIM.instanceMatrix.needsUpdate = true;
    floorPlatesIM.receiveShadow = true;
    this.root.add(floorPlatesIM);

    const floorBoltsIM = new THREE.InstancedMesh(unitBox, this.mats.darkSteel, boltMats.length);
    for (let i = 0; i < boltMats.length; i++) floorBoltsIM.setMatrixAt(i, boltMats[i]);
    floorBoltsIM.instanceMatrix.needsUpdate = true;
    this.root.add(floorBoltsIM);

    // TWO Grounded, High-Detail Animated Reactor Energy Cores (replacing the old floating cylinders!)
    this._createDetailedEnergyCore(109.0, -73.0, -1);
    this._createDetailedEnergyCore(109.0, -81.5, 1);

    const coverBoxes = [
      [104.2, -77.2, 2.2, 1.48, 1.1],
      [113.8, -77.2, 2.2, 1.48, 1.1],
      [109.0, -68.4, 2.6, 1.45, 1.0],
      [95.5, -77.5, 1.6, 1.52, 2.4],
      [123.0, -77.5, 1.6, 1.52, 2.4],
    ];
    for (const [bx, bz, bw, bh, bd] of coverBoxes) {
      this._addWall(bx - bw * 0.5, bx + bw * 0.5, bz - bd * 0.5, bz + bd * 0.5, bh, this.mats.darkSteel);
      this._addBox(bw + 0.04, 0.08, bd + 0.04, bx, y0 + bh, bz, this.mats.hazard, 1.0);
    }

    this._createCargoCube('S4_CargoCube_3', 124.2, y0, -84.5);

    this._addVLight(100.0, y0 + 4.0, -77.0, 0xffaa44, 10.0, 18.0);
    this._addVLight(118.0, y0 + 4.0, -77.0, 0xffaa44, 10.0, 18.0);
  }

  // =========================================================================
  // ZONE C2: East Security Corridor (Laser #3 + Defective Door #2 + Hack Terminal #2)
  // =========================================================================
  _buildZoneC2_Connector() {
    const y0 = S4_FLOOR_Y;
    const H_CORR = 4.5;

    // Bright cool-white overhead corridor lighting + cyan floor guide runner (exact Image 3!)
    this._addBox(2.6, 0.02, 15.5, 119.4, y0 + 0.014, -57.75, this.mats.grateFloor, 1.2);
    this._addBox(0.06, 0.03, 15.5, 118.05, y0 + 0.018, -57.75, this.mats.ledCyan, 0);
    this._addBox(0.06, 0.03, 15.5, 120.75, y0 + 0.018, -57.75, this.mats.ledCyan, 0);

    // Zone C2 ceiling light panels & spinning exhaust fans alternating cleanly inside coffer bay centers (X=118.8, ZERO beam clipping!)
    for (const bz of [-62.2, -55.0]) {
      this._addBox(0.56, 0.08, 1.55, 118.8, y0 + H_CORR - 0.08, bz, this.mats.darkSteel, 0);
      this._addBox(0.42, 0.04, 1.38, 118.8, y0 + H_CORR - 0.11, bz, this.mats.ledWhite, 0);
    }
    for (const fz of [-58.6, -51.4]) {
      this._addCeilingVent(118.8, y0 + H_CORR - 0.04, fz);
    }

    this._addWall(111.65, 115.4, -53.4, -52.6, H_CORR, this.mats.scifiWall);
    this._addWall(123.4, 127.4, -53.4, -52.6, H_CORR, this.mats.scifiWall);
    // 3D Steel End-Cap Pilasters framing the Laser #3 partition wall ends
    this._addBox(0.16, H_CORR, 0.96, 115.40, y0 + H_CORR * 0.5, -53.0, this.mats.darkSteel, 0);
    this._addBox(0.16, H_CORR, 0.96, 123.40, y0 + H_CORR * 0.5, -53.0, this.mats.darkSteel, 0);
    this._createLaserBarrier({
      id: 'LaserBarrier_3',
      origin: new THREE.Vector3(115.48, y0, -53.0),
      dir: new THREE.Vector3(1, 0, 0),
      maxLen: 7.84,
      heights: [0.42, 0.98, 1.54],
      deflectDir: new THREE.Vector3(0, 0, -1),
    });

    this._createDeflectorBox('S4_DeflectorBox_3', 125.0, y0, -58.5);

    const doorCD = this._createSlidingDoor({
      id: 'Door_C2_to_D',
      x: 119.4,
      z: -49.5,
      axis: 'x',
      width: 2.8,
      height: 2.95,
      locked: true,
      defective: true,
      lockReason: 'BIO-LABOR SCHLEUSE DEFEKT — TERMINAL DANEBEN HACKEN!',
      label: 'Defekte Schleuse (E. Prototypen-Labor)',
    });

    this._createTouchTerminal({
      id: 'S4_HackTerm_2',
      doorId: doorCD.id,
      x: 116.8,
      y: y0 + 1.48,
      z: -49.90,
      rotY: Math.PI,
      difficulty: 2,
      title: 'BIO-PROTOTYPEN-LABOR // FREIGABE',
    });

    const signD = makeSignMesh('E. PROTOTYPE LAB', 'BIO CONTAINMENT & GX-91 / PX-91 ORIGIN', 3.4, 0.66, '#22ff66');
    signD.position.set(119.4, y0 + 3.45, -49.90);
    signD.rotation.y = Math.PI;
    this.root.add(signD);

    this._addVLight(119.4, y0 + 3.8, -57.75, 0xe4f3ff, 11.5, 16.5);
  }

  // =========================================================================
  // 1:1 SCI-FI MEDPOD BIO-CONTAINMENT CHAMBER (Exact 4-View Reference!)
  // =========================================================================
  _createBioContainmentCylinder(x, z, breached = false, rotY = 0) {
    const y0 = S4_FLOOR_Y;
    const grp = new THREE.Group();
    grp.position.set(x, y0, z);
    grp.rotation.y = rotY;
    this.root.add(grp);

    // Shared high-craft MedPod materials (exact pale mint-white clinical composite + deep teal fluid!)
    if (!this._medpodMats) {
      this._medpodMats = {
        shell: new THREE.MeshStandardMaterial({ color: 0xd8e5e0, roughness: 0.36, metalness: 0.08 }),
        shellTrim: new THREE.MeshStandardMaterial({ color: 0xc8d8d2, roughness: 0.42, metalness: 0.14 }),
        plinth: new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.62, metalness: 0.35 }),
        ventDark: new THREE.MeshStandardMaterial({ color: 0x1e242a, roughness: 0.72, metalness: 0.30 }),
        metalCap: new THREE.MeshStandardMaterial({ color: 0x6f7b84, roughness: 0.35, metalness: 0.78 }),
        tealFluid: new THREE.MeshStandardMaterial({
          color: 0x10768f,
          emissive: 0x0b5d75,
          emissiveIntensity: 0.85,
          roughness: 0.16,
          metalness: 0.06,
          transparent: true,
          opacity: 0.86,
        }),
        glassFront: new THREE.MeshPhysicalMaterial({
          color: 0xb8eef8,
          roughness: 0.08,
          metalness: 0.04,
          transparent: true,
          opacity: 0.28,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
        }),
        lampGlow: new THREE.MeshStandardMaterial({ color: 0xf4ffff, emissive: 0xd2f8ff, emissiveIntensity: 4.5 }),
        bubbleGlow: new THREE.MeshStandardMaterial({ color: 0xeeffff, emissive: 0xaef4ff, emissiveIntensity: 2.2, transparent: true, opacity: 0.88 }),
        cyanStrip: new THREE.MeshStandardMaterial({ color: 0x8ef4ff, emissive: 0x48e0ff, emissiveIntensity: 3.4 }),
        keypadLcd: new THREE.MeshStandardMaterial({ color: 0x72d8c8, emissive: 0x3ebaa6, emissiveIntensity: 1.6 }),
        tealPuddle: new THREE.MeshStandardMaterial({
          color: 0x14829c,
          emissive: 0x0a4a5c,
          emissiveIntensity: 0.65,
          roughness: 0.12,
          transparent: true,
          opacity: 0.78,
        }),
      };
    }
    const mm = this._medpodMats;

    const addP = (w, h, d, lx, ly, lz, mat, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(lx, ly, lz);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      grp.add(m);
      return m;
    };

    const W = 1.44;
    const D = 1.18;

    // -----------------------------------------------------------------------
    // 1. LOWER TECHNICAL BASE UNIT (Y = 0 .. 0.96)
    // -----------------------------------------------------------------------
    // Dark charcoal floor plinth
    addP(W - 0.06, 0.12, D - 0.06, 0, 0.06, 0, mm.plinth);
    // Pale mint-white base housing
    addP(W, 0.82, D, 0, 0.53, 0, mm.shell);
    // Recessed dark digital keypad (left front) + mint LCD + 3x3 button matrix + micro LEDs
    const fz = D * 0.5;
    addP(0.28, 0.26, 0.04, -0.32, 0.52, fz + 0.005, mm.ventDark);
    addP(0.22, 0.055, 0.02, -0.32, 0.60, fz + 0.022, mm.keypadLcd);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        addP(0.048, 0.036, 0.02, -0.38 + c * 0.06, 0.52 - r * 0.048, fz + 0.024, mm.shell);
      }
    }
    // Front horizontal dark louver vent grille (right front, 6 slots — exact Image 1 & 2!)
    for (let s = 0; s < 6; s++) {
      addP(0.32, 0.018, 0.02, 0.24, 0.61 - s * 0.042, fz + 0.008, mm.ventDark);
    }
    // Wrap-around tubular mint-white front bumper rail (exact Image 1, 2, 3!)
    const railPts = [
      new THREE.Vector3(-W * 0.5 + 0.02, 0.20, fz - 0.16),
      new THREE.Vector3(-W * 0.5 - 0.14, 0.20, fz - 0.08),
      new THREE.Vector3(-W * 0.5 - 0.14, 0.20, fz + 0.14),
      new THREE.Vector3(W * 0.5 + 0.14, 0.20, fz + 0.14),
      new THREE.Vector3(W * 0.5 + 0.14, 0.20, fz - 0.08),
      new THREE.Vector3(W * 0.5 - 0.02, 0.20, fz - 0.16),
    ];
    const bumperRail = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts, false, 'catmullrom', 0.15), 28, 0.042, 10, false),
      mm.shell
    );
    grp.add(bumperRail);

    // Angled right-side exhaust/intake ramp module with 5 dark slots (exact Image 1, 2, 4!)
    const rampGrp = new THREE.Group();
    rampGrp.position.set(W * 0.5 + 0.24, 0.26, -0.06);
    grp.add(rampGrp);
    const rampBody = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.72), mm.shell);
    rampBody.rotation.z = -0.68;
    rampGrp.add(rampBody);
    const rampFoot = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.16, 0.72), mm.shell);
    rampFoot.position.set(0.06, -0.18, 0);
    rampGrp.add(rampFoot);
    for (let s = 0; s < 5; s++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.045), mm.ventDark);
      slot.position.set(0.06, 0.18, -0.22 + s * 0.11);
      slot.rotation.z = -0.68;
      rampGrp.add(slot);
    }
    // Two circular service ports on right side of base unit (exact Image 2 & 4!)
    for (const [py, pz] of [[0.62, 0.26], [0.74, 0.06]]) {
      const port = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 14), mm.shellTrim);
      port.rotation.z = Math.PI * 0.5;
      port.position.set(W * 0.5 + 0.015, py, pz);
      grp.add(port);
    }

    // -----------------------------------------------------------------------
    // 2. MIDDLE BIO-CONTAINMENT CHAMBER (Y = 0.96 .. 2.90)
    // -----------------------------------------------------------------------
    const midH = 1.92;
    const midY = 0.96 + midH * 0.5;
    // Hollow recessed chamber walls (back, left, right, top, bottom) so tank sits INSIDE!
    addP(W, midH, 0.24, 0, midY, -D * 0.5 + 0.12, mm.shell);
    addP(0.24, midH, D, -W * 0.5 + 0.12, midY, 0, mm.shell);
    addP(0.40, midH, D, W * 0.5 - 0.20, midY, 0, mm.shell); // Wider right door-lock pillar (exact Image 1!)
    addP(W, 0.14, D, 0, 0.96 + 0.07, 0, mm.shell);
    addP(W, 0.14, D, 0, 0.96 + midH - 0.07, 0, mm.shell);

    // Sculpted rounded front viewing window bezel frame (offset slightly left like reference!)
    const winX = -0.10;
    const winW = 0.84;
    const winH = 1.66;
    addP(winW + 0.14, 0.08, 0.10, winX, midY + winH * 0.5 + 0.02, fz + 0.03, mm.shell);
    addP(winW + 0.14, 0.08, 0.10, winX, midY - winH * 0.5 - 0.02, fz + 0.03, mm.shell);
    addP(0.08, winH + 0.10, 0.10, winX - winW * 0.5 - 0.02, midY, fz + 0.03, mm.shell);
    addP(0.08, winH + 0.10, 0.10, winX + winW * 0.5 + 0.02, midY, fz + 0.03, mm.shell);

    // Horizontal mint-white grab bar across front glass window (exact Image 1 & 3!)
    addP(winW + 0.08, 0.095, 0.11, winX, midY + 0.16, fz + 0.06, mm.shell);

    // Vertical tubular door handle on right door pillar + thin glowing cyan status strip!
    const handlePts = [
      new THREE.Vector3(0.46, midY - 0.42, fz + 0.01),
      new THREE.Vector3(0.46, midY - 0.42, fz + 0.14),
      new THREE.Vector3(0.46, midY + 0.52, fz + 0.14),
      new THREE.Vector3(0.46, midY + 0.52, fz + 0.01),
    ];
    const doorHandle = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(handlePts, false, 'catmullrom', 0.12), 20, 0.036, 10, false),
      mm.shellTrim
    );
    grp.add(doorHandle);
    addP(0.028, 0.68, 0.024, 0.64, midY - 0.04, fz + 0.018, mm.cyanStrip);

    // Right-side external vertical liquid-level sight gauge (exact Image 2 & 4!)
    const gaugeX = W * 0.5 + 0.035;
    addP(0.08, 0.08, 0.22, gaugeX, midY + 0.42, 0.04, mm.ventDark);
    addP(0.08, 0.08, 0.22, gaugeX, midY - 0.34, 0.04, mm.ventDark);
    addP(0.06, 0.68, 0.16, gaugeX, midY + 0.04, 0.04, mm.glassFront);
    if (!breached) {
      addP(0.048, 0.40, 0.13, gaugeX, midY - 0.08, 0.04, mm.tealFluid);
    }

    // -----------------------------------------------------------------------
    // 3. UPPER SLOPED HEAD CAP (Y = 2.90 .. 3.44)
    // -----------------------------------------------------------------------
    addP(W, 0.28, D, 0, 3.04, 0, mm.shell);
    addP(W - 0.04, 0.24, D * 0.62, 0, 3.30, -D * 0.18, mm.shell);
    const slopeHood = addP(W - 0.06, 0.22, D * 0.48, 0, 3.24, D * 0.22, mm.shell, 0.52, 0, 0);
    void slopeHood;
    // Recessed status display on sloped front-right fascia + 2 circular roof pressure caps
    addP(0.32, 0.04, 0.12, 0.38, 3.32, 0.32, mm.ventDark, 0.52, 0, 0);
    for (const vx of [-0.22, 0.18]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.06, 16), mm.metalCap);
      cap.position.set(vx, 3.45, -0.18);
      grp.add(cap);
    }
    // Upper-left curved tubular grab handle (exact Image 1 & 3!)
    const topHandlePts = [
      new THREE.Vector3(-W * 0.5 + 0.02, 3.16, 0.24),
      new THREE.Vector3(-W * 0.5 - 0.16, 3.16, 0.18),
      new THREE.Vector3(-W * 0.5 - 0.16, 3.16, -0.22),
      new THREE.Vector3(-W * 0.5 + 0.02, 3.16, -0.28),
    ];
    const topHandle = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topHandlePts, false, 'catmullrom', 0.15), 18, 0.034, 10, false),
      mm.shell
    );
    grp.add(topHandle);

    // -----------------------------------------------------------------------
    // 4. INTERIOR TANK: INTACT BUBBLING TEAL MEDPOD vs BREACHED SHATTERED POD
    // -----------------------------------------------------------------------
    if (breached) {
      // Shattered front window glass shards + dark interior + teal fluid spill puddle in front!
      for (let i = 0; i < 6; i++) {
        addP(0.14 + (i % 2) * 0.08, 0.35 + (i % 3) * 0.18, 0.02, winX - 0.30 + i * 0.12, 1.25 + (i % 2) * 0.16, fz - 0.02, mm.glassFront, 0, 0, (i - 2.5) * 0.18);
      }
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(1.45, 20), mm.tealPuddle);
      puddle.rotation.x = -Math.PI * 0.5;
      puddle.position.set(0, 0.023, fz + 0.95);
      grp.add(puddle);
    } else {
      // Two bright glowing circular back-lamps inside the teal chamber (exact Image 1 & 3!)
      for (const ly of [midY + 0.54, midY - 0.12]) {
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), mm.lampGlow);
        lamp.position.set(winX, ly, -0.26);
        grp.add(lamp);
      }
      // Deep glowing teal-blue containment fluid block + crystal glass front pane
      addP(winW - 0.02, winH - 0.04, D - 0.36, winX, midY, -0.02, mm.tealFluid);
      addP(winW, winH, 0.03, winX, midY, fz + 0.01, mm.glassFront);

      // 18 Live Rising Animated Glowing Oxygen Bubbles inside the fluid tank (exact Image 1 & 3!)
      const bGeo = new THREE.SphereGeometry(1, 8, 6);
      for (let b = 0; b < 18; b++) {
        const rad = 0.018 + (b % 5) * 0.011;
        const bm = new THREE.Mesh(bGeo, mm.bubbleGlow);
        bm.scale.setScalar(rad);
        const bx = winX + Math.sin(b * 2.3 + x) * 0.28;
        const bz = 0.06 + Math.cos(b * 1.9 + z) * 0.28;
        const by = 1.15 + ((b * 0.27) % 1.55);
        bm.position.set(bx, by, bz);
        grp.add(bm);
        this.medpodBubbles.push({
          mesh: bm,
          minY: 1.14,
          maxY: 2.70,
          speed: 0.24 + (b % 4) * 0.09,
          baseX: bx,
          phase: b * 1.1 + x,
        });
      }

      // Cool cyan-teal point light radiating softly from the MedPod window into the Lab!
      const lx = x + Math.sin(rotY) * 0.9;
      const lz = z + Math.cos(rotY) * 0.9;
      this._addVLight(lx, y0 + 2.0, lz, 0x38d8f0, 9.5, 11.5, 1.6);
    }

    // Solid rectangular cabinet footprint collider
    this.wallColliders.push({
      minX: x - 0.95,
      maxX: x + 0.95,
      minZ: z - 0.85,
      maxZ: z + 0.85,
      minY: y0,
      maxY: y0 + 3.5,
      blockLaser: true,
    });
  }

  _addOrangeWallRing(x, y, z, rotY = 0) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 8, 18), this.mats.ledOrange);
    ring.position.set(x, y, z);
    ring.rotation.y = rotY;
    this.root.add(ring);
  }

  // =========================================================================
  // CLINICAL LAB PROPS & GLASS PARTITION HELPERS (Reference Images 2 & 3!)
  // =========================================================================

  /**
   * Brushed-aluminum floor-to-ceiling glass partition wall with frosted mid-height
   * privacy band and an integrated ajar clinical lab doorway (Reference Image 2!).
   */
  _createLabGlassPartitionWithDoor({ x0, x1, z, doorX, doorWidth = 2.5, openAngle = 1.05 }) {
    const y0 = S4_FLOOR_Y;
    const H = 4.5;
    const doorH = 2.45;
    const dMin = doorX - doorWidth * 0.5;
    const dMax = doorX + doorWidth * 0.5;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x9aa2a8, roughness: 0.34, metalness: 0.72 });
    const frostedMat = new THREE.MeshStandardMaterial({ color: 0xdbe8e2, roughness: 0.45, metalness: 0.05, transparent: true, opacity: 0.52 });
    const doorWallMat = new THREE.MeshStandardMaterial({ color: 0xcfd3cd, roughness: 0.78, metalness: 0.05 });
    const darkKickMat = new THREE.MeshStandardMaterial({ color: 0x262b30, roughness: 0.65, metalness: 0.22 });
    const transomLedMat = new THREE.MeshStandardMaterial({ color: 0xf4fff8, emissive: 0xd8ffea, emissiveIntensity: 3.2, roughness: 0.2 });

    // Helper: build a glazed brushed-aluminum bay between gx0 and gx1
    const buildGlassSpan = (gx0, gx1) => {
      const span = gx1 - gx0;
      if (span < 0.4) return;
      const gcx = (gx0 + gx1) * 0.5;
      // Top & bottom brushed-aluminum rails
      this._addBox(span, 0.11, 0.12, gcx, y0 + 0.055, z, frameMat, 0);
      this._addBox(span, 0.12, 0.12, gcx, y0 + H - 0.06, z, frameMat, 0);
      // Translucent glass sheet + frosted horizontal safety stripe at waist/chest height (Image 2!)
      this._addBox(span - 0.08, H - 0.20, 0.035, gcx, y0 + H * 0.5, z, this.mats.glass, 0);
      this._addBox(span - 0.08, 0.24, 0.042, gcx, y0 + 1.24, z, frostedMat, 0);
      // Vertical brushed-aluminum mullions every ~1.8m
      const panels = Math.max(1, Math.round(span / 1.8));
      for (let i = 0; i <= panels; i++) {
        const mx = THREE.MathUtils.lerp(gx0, gx1, i / panels);
        this._addBox(0.085, H, 0.12, mx, y0 + H * 0.5, z, frameMat, 0);
      }
      // Solid player collider, laser passes through glass cleanly!
      this.wallColliders.push({ minX: gx0, maxX: gx1, minZ: z - 0.12, maxZ: z + 0.12, minY: y0, maxY: y0 + H, blockLaser: false });
    };

    // Flanking clinical wall-module surround around the door (0.65m pilasters + upper header, Image 2!)
    const pilW = 0.65;
    buildGlassSpan(x0, dMin - pilW);
    buildGlassSpan(dMax + pilW, x1);

    // Left & right clinical door wall pilasters + dark baseboard kick-strip
    for (const [px, side] of [[dMin - pilW * 0.5, -1], [dMax + pilW * 0.5, 1]]) {
      this._addBox(pilW, H, 0.22, px, y0 + H * 0.5, z, doorWallMat, 0);
      this._addBox(pilW + 0.01, 0.16, 0.24, px, y0 + 0.14, z, darkKickMat, 0);
      this._addBox(pilW + 0.01, 0.05, 0.24, px, y0 + H - 0.22, z, darkKickMat, 0);
      this.wallColliders.push({ minX: px - pilW * 0.5, maxX: px + pilW * 0.5, minZ: z - 0.14, maxZ: z + 0.14, minY: y0, maxY: y0 + H, blockLaser: true });
      // Wall keypad/switch beside the door (Image 2!)
      if (side < 0) {
        this._addBox(0.11, 0.17, 0.03, px + 0.08, y0 + 1.28, z - 0.125, frameMat, 0);
        this._addBox(0.04, 0.04, 0.036, px + 0.08, y0 + 1.30, z - 0.13, transomLedMat, 0);
      }
    }
    // Clinical wall header above the doorway + glowing white exit transom light (Image 2!)
    this._addBox(doorWidth, H - doorH, 0.22, doorX, y0 + doorH + (H - doorH) * 0.5, z, doorWallMat, 0);
    this._addBox(doorWidth, 0.05, 0.24, doorX, y0 + H - 0.22, z, darkKickMat, 0);
    this._addBox(0.56, 0.18, 0.05, doorX, y0 + doorH + 0.34, z - 0.12, frameMat, 0);
    this._addBox(0.46, 0.11, 0.056, doorX, y0 + doorH + 0.34, z - 0.125, transomLedMat, 0);
    this._addBox(0.56, 0.18, 0.05, doorX, y0 + doorH + 0.34, z + 0.12, frameMat, 0);
    this._addBox(0.46, 0.11, 0.056, doorX, y0 + doorH + 0.34, z + 0.125, transomLedMat, 0);

    // Brushed-chrome doorframe jambs & lintel
    this._addBox(0.08, doorH, 0.26, dMin + 0.04, y0 + doorH * 0.5, z, frameMat, 0);
    this._addBox(0.08, doorH, 0.26, dMax - 0.04, y0 + doorH * 0.5, z, frameMat, 0);
    this._addBox(doorWidth, 0.08, 0.26, doorX, y0 + doorH - 0.04, z, frameMat, 0);

    // Ajar Clinical Lab Door Leaf swung open cleanly into the bay (pass-through!)
    const leafW = Math.min(1.18, doorWidth * 0.52);
    const doorPivot = new THREE.Group();
    doorPivot.position.set(dMax - 0.08, y0, z);
    doorPivot.rotation.y = openAngle;
    this.root.add(doorPivot);

    const addLeafPart = (w, h, d, lx, ly, lz, m) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(lx, ly, lz);
      doorPivot.add(mesh);
    };
    addLeafPart(leafW, doorH - 0.06, 0.065, -leafW * 0.5, (doorH - 0.06) * 0.5 + 0.02, 0, doorWallMat);
    // Chrome bottom kickplate & vertical glass vision window & lever handle
    addLeafPart(leafW - 0.04, 0.26, 0.072, -leafW * 0.5, 0.16, 0, frameMat);
    addLeafPart(0.24, 0.88, 0.072, -leafW * 0.72, 1.54, 0, frameMat);
    addLeafPart(0.18, 0.80, 0.078, -leafW * 0.72, 1.54, 0, frostedMat);
    addLeafPart(0.16, 0.035, 0.14, -leafW + 0.14, 1.05, 0, frameMat);
  }

  /**
   * 3-Bay Sci-Fi Bio-Lab Locker Bank (exact LOCKER reference: deep crimson-rust metal,
   * gold/brass bezel trim, glowing amber bar + cyan 3x3 keypad, white handle LED,
   * lower emerald-green vent band, and left/right doors swung ajar revealing interior!)
   */
  _createSciFiLockerBank(x, z, rotY = 0) {
    const y0 = S4_FLOOR_Y;
    const grp = new THREE.Group();
    grp.position.set(x, y0, z);
    grp.rotation.y = rotY;
    this.root.add(grp);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x6b2826, roughness: 0.46, metalness: 0.44 });
    const innerMat = new THREE.MeshStandardMaterial({ color: 0x1e1918, roughness: 0.80, metalness: 0.20 });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x8ea49a, roughness: 0.65, metalness: 0.18 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xa08b32, roughness: 0.35, metalness: 0.72 });
    const greenBandMat = new THREE.MeshStandardMaterial({ color: 0x104c2c, roughness: 0.55, metalness: 0.25 });
    const amberLedMat = new THREE.MeshStandardMaterial({ color: 0xffd244, emissive: 0xffaa18, emissiveIntensity: 3.4 });
    const cyanPadMat = new THREE.MeshStandardMaterial({ color: 0x66f4ff, emissive: 0x22e4ff, emissiveIntensity: 3.6 });
    const handleLedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeefaff, emissiveIntensity: 4.0 });

    const unitW = 0.68;
    const h = 2.18;
    const d = 0.56;
    const openAngles = [0.58, 0.0, -0.36]; // Left ajar, Middle closed, Right slightly ajar (exact reference!)

    for (let i = 0; i < 3; i++) {
      const ux = (i - 1) * (unitW + 0.02);
      const unit = new THREE.Group();
      unit.position.set(ux, 0, 0);
      grp.add(unit);

      const addU = (w, hh, dd, lx, ly, lz, m) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, hh, dd), m);
        mesh.position.set(lx, ly, lz);
        unit.add(mesh);
      };

      // Hollow locker carcass (back, left, right, top, bottom, interior shelf + pale bottom liner)
      addU(unitW, h, 0.05, 0, h * 0.5, -d * 0.5 + 0.025, bodyMat);
      addU(0.05, h, d, -unitW * 0.5 + 0.025, h * 0.5, 0, bodyMat);
      addU(0.05, h, d, unitW * 0.5 - 0.025, h * 0.5, 0, bodyMat);
      addU(unitW, 0.06, d, 0, h - 0.03, 0, bodyMat);
      addU(unitW, 0.14, d, 0, 0.07, 0, baseMat);
      addU(unitW - 0.10, 0.03, d - 0.08, 0, 1.38, -0.02, innerMat);
      addU(unitW - 0.10, 0.03, d - 0.08, 0, 0.72, -0.02, innerMat);

      // Gold/brass perimeter front bezel rim
      const fz = d * 0.5;
      addU(unitW + 0.01, 0.03, 0.03, 0, h - 0.015, fz, brassMat);
      addU(unitW + 0.01, 0.03, 0.03, 0, 0.02, fz, brassMat);
      addU(0.03, h, 0.03, -unitW * 0.5 + 0.015, h * 0.5, fz, brassMat);
      addU(0.03, h, 0.03, unitW * 0.5 - 0.015, h * 0.5, fz, brassMat);

      // Hinged front door leaf (pivoted on right edge for left/middle, left edge for right!)
      const hingeSide = i === 2 ? -1 : 1;
      const doorPivot = new THREE.Group();
      doorPivot.position.set(hingeSide * (unitW * 0.5 - 0.035), 0, fz);
      doorPivot.rotation.y = openAngles[i];
      unit.add(doorPivot);

      const dw = unitW - 0.07;
      const dxOff = -hingeSide * (dw * 0.5);
      const addD = (w, hh, dd, lx, ly, lz, m) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, hh, dd), m);
        mesh.position.set(dxOff + lx, ly, lz);
        doorPivot.add(mesh);
      };

      // Main crimson door slab + top vent slits
      addD(dw, h - 0.08, 0.04, 0, h * 0.5, 0.02, bodyMat);
      addD(dw * 0.72, 0.024, 0.02, 0, h - 0.19, 0.042, innerMat);
      addD(dw * 0.72, 0.024, 0.02, 0, h - 0.25, 0.042, innerMat);

      // Recessed upper lock console: brass frame + amber 4-bar display + cyan 3x3 keypad!
      addD(0.36, 0.14, 0.025, 0, h - 0.44, 0.042, brassMat);
      addD(0.32, 0.10, 0.022, 0, h - 0.44, 0.046, innerMat);
      addD(0.18, 0.08, 0.018, -0.05, h - 0.44, 0.052, amberLedMat);
      addD(0.09, 0.08, 0.018, 0.10, h - 0.44, 0.052, cyanPadMat);

      // Mid-height brass latch housing + glowing crisp white horizontal handle LED!
      addD(0.30, 0.10, 0.032, -0.06, 1.12, 0.045, brassMat);
      addD(0.15, 0.032, 0.025, 0.01, 1.12, 0.058, handleLedMat);
      addD(0.05, 0.05, 0.04, -0.14, 1.12, 0.055, bodyMat);

      // Lower dark emerald-green perforated ventilation band (exact reference!)
      addD(dw - 0.02, 0.24, 0.02, 0, 0.34, 0.042, greenBandMat);
      addD(dw * 0.55, 0.025, 0.024, 0, 0.52, 0.044, innerMat);
    }

    const totalW = unitW * 3 + 0.08;
    const isRot = Math.abs(Math.sin(rotY)) > 0.5;
    const hw = (isRot ? d : totalW) * 0.5 + 0.06;
    const hd = (isRot ? totalW : d) * 0.5 + 0.06;
    this.wallColliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, minY: y0, maxY: y0 + h, blockLaser: true });
  }

  /**
   * Mobile Stainless-Steel Lab Instrument Trolley / Cart with glowing bio-sample racks & scanner!
   */
  _createLabInstrumentCart(x, z, rotY = 0) {
    const y0 = S4_FLOOR_Y;
    const grp = new THREE.Group();
    grp.position.set(x, y0, z);
    grp.rotation.y = rotY;
    this.root.add(grp);

    const trayMat = new THREE.MeshStandardMaterial({ color: 0xc2c8c5, roughness: 0.42, metalness: 0.58 });
    const w = 1.05, d = 0.62;
    for (const [lx, lz] of [[-w * 0.44, -d * 0.42], [w * 0.44, -d * 0.42], [-w * 0.44, d * 0.42], [w * 0.44, d * 0.42]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.86, 0.035), this.mats.chromeRail);
      leg.position.set(lx, 0.46, lz);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), this.mats.darkSteel);
      wheel.rotation.z = Math.PI * 0.5;
      wheel.position.set(lx, 0.04, lz);
      grp.add(leg, wheel);
    }
    for (const ty of [0.28, 0.84]) {
      const tray = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), trayMat);
      tray.position.y = ty;
      grp.add(tray);
    }
    // Glowing green sample vials & diagnostic tablet on top tray
    {
      const rackBase = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.025, 0.12), this._labVesselMats().bezel);
      rackBase.position.set(-0.14, 0.87, -0.08);
      grp.add(rackBase);
      for (let v = 0; v < 8; v++) {
        const tube = this._makeLabVessel('tube', v % 3 === 0 ? 'liquidC' : 'liquidB', 1.0);
        tube.position.set(-0.36 + v * 0.0625, 0.88, -0.08);
        grp.add(tube);
      }
      const bk = this._makeLabVessel('beaker', 'liquidA', 1.0);
      bk.position.set(-0.40, 0.30, 0.05);
      grp.add(bk);
    }
    // raised tray lips
    for (const ty of [0.28, 0.84]) {
      for (const sz of [-1, 1]) {
        const lipM = new THREE.Mesh(new THREE.BoxGeometry(w, 0.035, 0.015), trayMat);
        lipM.position.set(0, ty + 0.03, sz * (d * 0.5 - 0.007));
        grp.add(lipM);
      }
    }
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.22), this.mats.darkSteel);
    pad.position.set(0.24, 0.875, 0.04);
    pad.rotation.y = -0.25;
    const padScr = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.028, 0.16), this.mats.ledCyan);
    padScr.position.set(0.24, 0.878, 0.04);
    padScr.rotation.y = -0.25;
    grp.add(pad, padScr);

    this.wallColliders.push({ minX: x - 0.55, maxX: x + 0.55, minZ: z - 0.45, maxZ: z + 0.45, minY: y0, maxY: y0 + 0.95, blockLaser: false });
  }


  // ---------------------------------------------------------------------------
  // #16: Detailed lab props (vessels, desk, shelf) — replaces the low-poly cylinders/boxes
  // ---------------------------------------------------------------------------
  _labVesselMats() {
    if (!this._labVM) {
      this._labVM = {
        glass: new THREE.MeshPhysicalMaterial({ color: 0xd6efe6, roughness: 0.06, metalness: 0.0, transparent: true, opacity: 0.32, depthWrite: false, clearcoat: 1.0, clearcoatRoughness: 0.05 }),
        label: new THREE.MeshStandardMaterial({ color: 0xe9ece4, roughness: 0.7, metalness: 0.0 }),
        labelStripe: new THREE.MeshStandardMaterial({ color: 0x28323a, roughness: 0.6, metalness: 0.2 }),
        liquidA: new THREE.MeshStandardMaterial({ color: 0x8ea472, emissive: 0x2d3d1c, emissiveIntensity: 0.55, roughness: 0.3 }),
        liquidB: new THREE.MeshStandardMaterial({ color: 0x45a866, emissive: 0x1a7a38, emissiveIntensity: 1.1, roughness: 0.25 }),
        liquidC: new THREE.MeshStandardMaterial({ color: 0x7fd6ff, emissive: 0x1b5f88, emissiveIntensity: 0.9, roughness: 0.25 }),
        cap: new THREE.MeshStandardMaterial({ color: 0x20262c, roughness: 0.5, metalness: 0.5 }),
        keyMat: new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.55, metalness: 0.2 }),
        bezel: new THREE.MeshStandardMaterial({ color: 0x1b2025, roughness: 0.45, metalness: 0.45 }),
      };
    }
    return this._labVM;
  }

  /** kind: 'jar' | 'flask' | 'beaker' | 'tube'; returns a Group with its origin at the base */
  _makeLabVessel(kind = 'jar', liquid = 'liquidA', scale = 1) {
    const V = this._labVesselMats();
    const g = new THREE.Group();
    const add = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; g.add(m); return m; };
    const liquidMat = V[liquid] || V.liquidA;
    if (kind === 'jar') {
      const r = 0.085, h = 0.30;
      add(new THREE.CylinderGeometry(r + 0.012, r + 0.016, 0.02, 20), this.mats.darkSteel, 0.01);       // foot ring
      add(new THREE.CylinderGeometry(r, r * 1.03, h, 22), V.glass, 0.02 + h * 0.5);                      // glass body
      add(new THREE.CylinderGeometry(r * 0.86, r * 0.88, h * 0.68, 20), liquidMat, 0.04 + h * 0.34);     // liquid
      add(new THREE.CylinderGeometry(r * 0.55, r * 0.8, 0.035, 20), V.glass, 0.02 + h + 0.015);          // shoulder
      add(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.05, 20), V.cap, 0.02 + h + 0.055);            // lid
      add(new THREE.TorusGeometry(r * 0.62, 0.008, 6, 20), this.mats.chromeRail, 0.02 + h + 0.03).rotation.x = Math.PI * 0.5;
      add(new THREE.CylinderGeometry(r + 0.003, r * 1.03 + 0.003, 0.10, 22), V.label, 0.02 + h * 0.42);  // label band
      add(new THREE.CylinderGeometry(r + 0.0045, r * 1.03 + 0.0045, 0.018, 22), V.labelStripe, 0.02 + h * 0.42 + 0.025);
    } else if (kind === 'flask') {
      add(new THREE.CylinderGeometry(0.03, 0.095, 0.17, 22), V.glass, 0.085);
      add(new THREE.CylinderGeometry(0.0, 0.088, 0.075, 22), liquidMat, 0.04).scale.set(1, 1, 1);
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.09, 14), V.glass, 0.215);
      add(new THREE.TorusGeometry(0.032, 0.007, 6, 14), V.glass, 0.262).rotation.x = Math.PI * 0.5;
      add(new THREE.CylinderGeometry(0.026, 0.02, 0.04, 12), V.cap, 0.275);
    } else if (kind === 'beaker') {
      add(new THREE.CylinderGeometry(0.06, 0.055, 0.15, 20, 1, true), V.glass, 0.075);
      add(new THREE.CylinderGeometry(0.055, 0.055, 0.008, 20), V.glass, 0.004);
      add(new THREE.CylinderGeometry(0.052, 0.052, 0.09, 18), liquidMat, 0.05);
      add(new THREE.TorusGeometry(0.06, 0.006, 6, 20), V.glass, 0.15).rotation.x = Math.PI * 0.5;
      for (let i = 0; i < 3; i++) add(new THREE.TorusGeometry(0.0605, 0.0016, 4, 20), V.labelStripe, 0.04 + i * 0.035).rotation.x = Math.PI * 0.5;
    } else { // tube
      add(new THREE.CylinderGeometry(0.016, 0.016, 0.13, 10), V.glass, 0.075);
      add(new THREE.SphereGeometry(0.016, 10, 6, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), V.glass, 0.01);
      add(new THREE.CylinderGeometry(0.0135, 0.0135, 0.075, 10), liquidMat, 0.05);
      add(new THREE.CylinderGeometry(0.019, 0.019, 0.022, 10), V.cap, 0.151);
    }
    g.scale.setScalar(scale);
    return g;
  }

  /** Merged keyboard geometry: base + 4 rows of keys */
  _makeLabKeyboard() {
    const V = this._labVesselMats();
    const grp = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.018, 0.15), V.bezel);
    grp.add(base);
    const parts = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 13; c++) {
        const k = new THREE.BoxGeometry(0.023, 0.009, 0.026);
        k.translate(-0.17 + c * 0.0285, 0.0135, -0.052 + r * 0.032);
        parts.push(k);
      }
    }
    const keys = new THREE.Mesh(mergeGeometries(parts), V.keyMat);
    grp.add(keys);
    return grp;
  }

  _makeLabMonitor() {
    const V = this._labVesselMats();
    const g = new THREE.Group();
    const scr = new THREE.MeshStandardMaterial({ color: 0x183024, emissive: 0x1ee078, emissiveIntensity: 1.4, roughness: 0.2 });
    const mk = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
    mk(new THREE.CylinderGeometry(0.11, 0.13, 0.02, 20), V.bezel, 0, 0.01, 0);        // round base
    mk(new THREE.BoxGeometry(0.045, 0.22, 0.03), V.bezel, 0, 0.12, -0.02);            // neck
    const head = new THREE.Group();
    head.position.set(0, 0.30, -0.03);
    head.rotation.x = -0.1;
    g.add(head);
    const hm = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); head.add(m); };
    hm(new THREE.BoxGeometry(0.60, 0.38, 0.05), V.bezel, 0, 0, 0);                    // housing
    hm(new THREE.BoxGeometry(0.54, 0.32, 0.012), scr, 0, 0, 0.028);                   // screen
    // faint UI lines on the screen
    for (let i = 0; i < 5; i++) hm(new THREE.BoxGeometry(0.34 - i * 0.04, 0.008, 0.004), this.mats.ledGreen, -0.07 - i * 0.02, 0.10 - i * 0.045, 0.036);
    hm(new THREE.BoxGeometry(0.14, 0.14, 0.02), V.bezel, 0, 0.03, -0.045);            // rear hump
    hm(new THREE.BoxGeometry(0.02, 0.012, 0.01), this.mats.ledGreen, 0.26, -0.18, 0.032); // power LED
    return g;
  }

  /**
   * Clinical Lab Workbench / Desk with dark countertop, white cabinet doors,
   * lab monitor, keyboard & specimen jars (Reference Image 3!).
   */
  _createLabDesk(x, z, rotY = 0, len = 2.6) {
    const y0 = S4_FLOOR_Y;
    const grp = new THREE.Group();
    grp.position.set(x, y0, z);
    grp.rotation.y = rotY;
    this.root.add(grp);

    const cabMat = new THREE.MeshStandardMaterial({ color: 0xcad0c9, roughness: 0.72, metalness: 0.08 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0xd8ddd6, roughness: 0.6, metalness: 0.1 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0x262b30, roughness: 0.55, metalness: 0.28 });

    const addP = (w, h, d, lx, ly, lz, m, rx = 0, ry = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(lx, ly, lz);
      mesh.rotation.set(rx, ry, 0);
      grp.add(mesh);
      return mesh;
    };

    // Carcass, recessed toe-kick, countertop with rounded front lip + raised back splash
    addP(len - 0.06, 0.74, 0.72, 0, 0.45, -0.01, cabMat);
    addP(len - 0.14, 0.08, 0.62, 0, 0.04, 0.0, topMat);
    addP(len + 0.04, 0.05, 0.84, 0, 0.855, 0.02, topMat);
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len + 0.04, 12), topMat);
    lip.rotation.z = Math.PI * 0.5;
    lip.position.set(0, 0.855, 0.44);
    grp.add(lip);
    addP(len + 0.04, 0.12, 0.03, 0, 0.94, -0.38, topMat); // back splash
    addP(len + 0.06, 0.012, 0.86, 0, 0.885, 0.02, this.mats.chromeRail).scale.set(1, 0.4, 1); // chrome edge inlay

    // Recessed panel doors with chrome pull bars, drawers on every second module
    const doors = Math.max(2, Math.round(len / 0.65));
    const dw = len / doors;
    for (let i = 0; i < doors; i++) {
      const cx = -len * 0.5 + (i + 0.5) * dw;
      addP(dw - 0.045, 0.66, 0.025, cx, 0.40, 0.36, doorMat);                     // door slab
      addP(dw - 0.14, 0.54, 0.012, cx, 0.40, 0.378, cabMat);                      // inset panel
      addP(0.018, 0.70, 0.03, -len * 0.5 + i * dw, 0.43, 0.355, topMat);         // seam
      if (i % 2 === 0) {
        addP(dw - 0.045, 0.13, 0.026, cx, 0.74, 0.36, doorMat);                  // drawer front
        addP(dw * 0.5, 0.018, 0.03, cx, 0.74, 0.395, this.mats.chromeRail);       // drawer pull
        addP(0.014, 0.022, 0.03, cx - dw * 0.25, 0.74, 0.385, this.mats.chromeRail);
        addP(0.014, 0.022, 0.03, cx + dw * 0.25, 0.74, 0.385, this.mats.chromeRail);
      } else {
        addP(0.02, 0.22, 0.03, cx + dw * 0.32, 0.50, 0.395, this.mats.chromeRail); // vertical handle
      }
    }

    // Detailed monitor on a swivel base + modelled keyboard
    const mon = this._makeLabMonitor();
    mon.position.set(-len * 0.24, 0.88, -0.13);
    mon.rotation.y = 0.15;
    grp.add(mon);
    const kb = this._makeLabKeyboard();
    kb.position.set(-len * 0.22, 0.89, 0.15);
    kb.rotation.y = 0.08;
    grp.add(kb);

    // Specimen vessels on the right side of the desk
    const kinds = [['jar', 'liquidB'], ['flask', 'liquidC'], ['beaker', 'liquidA'], ['tube', 'liquidB']];
    for (let k = 0; k < 4; k++) {
      const v = this._makeLabVessel(kinds[k][0], kinds[k][1], 1.0);
      v.position.set(len * 0.18 + k * 0.17, 0.88, -0.10 + (k % 2) * 0.16);
      grp.add(v);
    }
    // Small tube rack
    addP(0.20, 0.02, 0.06, len * 0.42, 0.89, 0.18, topMat);
    for (let t = 0; t < 4; t++) {
      const tube = this._makeLabVessel('tube', t % 2 ? 'liquidC' : 'liquidB', 1.0);
      tube.position.set(len * 0.42 - 0.07 + t * 0.047, 0.90, 0.18);
      grp.add(tube);
    }

    // World-aligned bounding collider
    const isRot = Math.abs(Math.sin(rotY)) > 0.5;
    const hw = (isRot ? 0.84 : len) * 0.5;
    const hd = (isRot ? len : 0.84) * 0.5;
    this.wallColliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, minY: y0, maxY: y0 + 0.92, blockLaser: false });
  }

  /**
   * Clinical Specimen Storage Shelf Rack with rows of jars (Reference Image 3 background!).
   */
  _createLabShelfRack(x, z, rotY = 0) {
    const y0 = S4_FLOOR_Y;
    const grp = new THREE.Group();
    grp.position.set(x, y0, z);
    grp.rotation.y = rotY;
    this.root.add(grp);

    const rackMat = new THREE.MeshStandardMaterial({ color: 0x3a4046, roughness: 0.6, metalness: 0.5 });
    const shelfMat = new THREE.MeshStandardMaterial({ color: 0x4c555d, roughness: 0.5, metalness: 0.55 });
    const V = this._labVesselMats();
    const box = (w, h, d, lx, ly, lz, m) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(lx, ly, lz);
      grp.add(mesh);
      return mesh;
    };

    const w = 2.2, d = 0.55, h = 2.15;
    // Posts with floor foot plates & caps, plus diagonal back bracing
    for (const sx of [-w * 0.48, w * 0.48]) {
      for (const sz of [-d * 0.46, d * 0.46]) {
        box(0.05, h, 0.05, sx, h * 0.5, sz, rackMat);
        box(0.12, 0.012, 0.12, sx, 0.006, sz, this.mats.darkSteel);
        box(0.065, 0.02, 0.065, sx, h + 0.01, sz, this.mats.darkSteel);
      }
    }
    const diag = box(0.02, 2.5, 0.012, 0, h * 0.5, -d * 0.48, rackMat);
    diag.rotation.z = Math.atan2(w * 0.96, h - 0.3);
    const diag2 = box(0.02, 2.5, 0.012, 0, h * 0.5, -d * 0.48, rackMat);
    diag2.rotation.z = -Math.atan2(w * 0.96, h - 0.3);

    const kinds = ['jar', 'flask', 'beaker', 'jar', 'tube', 'jar'];
    const liquids = ['liquidA', 'liquidB', 'liquidC'];
    let n = 0;
    for (const sy of [0.22, 0.80, 1.38, 1.96]) {
      // Shelf plate with raised front lip, rear lip & label rail
      box(w, 0.035, d, 0, sy, 0, shelfMat);
      box(w, 0.045, 0.02, 0, sy + 0.035, d * 0.5 - 0.01, rackMat);
      box(w, 0.07, 0.015, 0, sy + 0.05, -d * 0.5 + 0.008, rackMat);
      box(w - 0.2, 0.028, 0.006, 0, sy - 0.003, d * 0.5 + 0.004, V.label);
      for (let t = 0; t < 5; t++) box(0.14, 0.02, 0.007, -0.8 + t * 0.4, sy - 0.003, d * 0.5 + 0.008, V.labelStripe);
      if (sy < 1.9) {
        for (let j = 0; j < 6; j++) {
          const jx = -w * 0.40 + j * 0.34 + ((j % 2) * 0.03);
          const kind = kinds[(j + Math.round(sy * 5)) % kinds.length];
          const v = this._makeLabVessel(kind, liquids[n++ % 3], 1.0);
          v.position.set(jx, sy + 0.0175, (j % 2) * 0.05 - 0.02);
          v.rotation.y = j * 1.3;
          grp.add(v);
        }
      }
    }
    const isRot = Math.abs(Math.sin(rotY)) > 0.5;
    const hw = (isRot ? d : w) * 0.5;
    const hd = (isRot ? w : d) * 0.5;
    this.wallColliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, minY: y0, maxY: y0 + h, blockLaser: true });
  }

  /**
   * Snaking 3D Floor Cable Bundle + White Power Strip Block (Reference Image 3 foreground!).
   */
  _createFloorCableCluster(cx, cz, seed = 1) {
    const y0 = S4_FLOOR_Y;
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.75, metalness: 0.15 });
    const stripMat = new THREE.MeshStandardMaterial({ color: 0xd4d7d2, roughness: 0.65, metalness: 0.1 });

    for (let c = 0; c < 5; c++) {
      const pts = [];
      const a0 = seed * 1.3 + c * 1.1;
      for (let k = 0; k < 6; k++) {
        const t = k / 5;
        const px = cx + (t - 0.5) * 3.2 + Math.sin(a0 + t * 5.2 + c) * 0.55;
        const pz = cz + Math.cos(a0 * 0.8 + t * 4.4 + c * 1.4) * 0.85;
        pts.push(new THREE.Vector3(px, y0 + 0.025 + (c % 2) * 0.008, pz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.015, 6, false), cableMat);
      this.root.add(tube);
    }

    // White power strip block with tiny red switch LED (exact Image 3 detail!)
    const strip = this._addBox(0.36, 0.036, 0.09, cx + 0.35, y0 + 0.034, cz + 0.28, stripMat, 0);
    strip.rotation.y = seed * 0.7 + 0.4;
    const led = this._addBox(0.035, 0.04, 0.035, cx + 0.35, y0 + 0.036, cz + 0.28, this.mats.ledRed, 0);
    led.rotation.y = strip.rotation.y;
  }

  /**
   * Scattered Clinical Lab Documents, Research Papers & Colored Dossiers (Reference Image 3!).
   */
  _createScatteredDocuments(cx, cz, count = 14, spread = 2.0, seed = 1) {
    const y0 = S4_FLOOR_Y;
    if (!this._labDocMats) {
      const makeDocMat = (bg, lineCol) => {
        const tex = makeCanvasTex(128, 160, (ctx, w, h) => {
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = lineCol;
          ctx.fillRect(14, 16, 68, 8);
          for (let y = 36; y < 142; y += 14) {
            ctx.fillRect(14, y, 80 + ((y * 13) % 24), 4);
          }
        });
        return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0.02 });
      };
      this._labDocMats = [
        makeDocMat('#e4e6e1', '#88908a'),
        makeDocMat('#d8d5c8', '#7d7a6e'),
        makeDocMat('#b8443a', '#6e221c'), // Red classified folder (Image 3!)
        makeDocMat('#5e7d8f', '#2e4452'), // Blue lab dossier
      ];
    }
    for (let i = 0; i < count; i++) {
      const ang = (i * 2.39996 + seed * 3.1);
      const dist = ((i + 0.5) / count) * spread;
      const px = cx + Math.cos(ang) * dist;
      const pz = cz + Math.sin(ang) * dist;
      const mat = this._labDocMats[i % this._labDocMats.length];
      const w = i % 4 === 2 ? 0.30 : 0.24;
      const d = i % 4 === 2 ? 0.38 : 0.32;
      const sheet = this._addBox(w, 0.005, d, px, y0 + 0.023 + i * 0.0004, pz, mat, 0);
      sheet.rotation.y = (i * 1.17 + seed) % (Math.PI * 2);
    }
  }

  // =========================================================================
  // ZONE D: E. PROTOTYPEN-LABOR (Dark Green Bio-Lab + Barriers + Laser Puzzle!)
  // =========================================================================
  _buildZoneD_BioPrototypeChamber() {
    const y0 = S4_FLOOR_Y;
    const H_CORR = 4.5;

    // 3 High-Detail MedPod Bio-Containment Units along the South wall of Zone D (facing North into the room!)
    this._createBioContainmentCylinder(122.5, -29.8, false, Math.PI);
    this._createBioContainmentCylinder(116.5, -29.8, true, Math.PI);  // Breached middle MedPod!
    this._createBioContainmentCylinder(101.5, -29.8, false, Math.PI);

    // Grated lab drainage channel (sits cleanly above the 3D clinical floor tiles!)
    this._addBox(34.0, 0.016, 1.8, 109.4, y0 + 0.016, -39.0, this.mats.grateFloor, 1.2);

    // Brushed-Aluminum Glass Partition Walls with Ajar Clinical Lab Doors framing both Bio-Cylinder Bays!
    // (Positioned at Z = -35.8, well clear of the Z = -39.0 Prism Laser Path!)
    this._createLabGlassPartitionWithDoor({ x0: 109.7, x1: 127.3, z: -35.8, doorX: 119.4, doorWidth: 2.6, openAngle: 1.05 });
    this._createLabGlassPartitionWithDoor({ x0: 91.7, x1: 109.1, z: -35.8, doorX: 101.5, doorWidth: 2.6, openAngle: 1.05 });

    // Dividing Partition between Test Bay 1 (East) & Test Bay 2 (West) at X=109.4
    this._addWall(109.2, 109.6, -49.5, -45.5, H_CORR, this.mats.bioLabWall);
    this._addWall(109.2, 109.6, -41.5, -36.5, 0.95, this.mats.bioLabWall);
    this._addWall(109.2, 109.6, -41.5, -36.5, H_CORR - 3.4, this.mats.bioLabWall, y0 + 3.4);
    this._addBox(0.08, 2.45, 5.0, 109.4, y0 + 2.18, -39.0, this.mats.glass, 0);
    // Solid pilaster at Z=-36.5..-35.5 so the Z=-35.8 Glass Partition terminates cleanly & Orange Field NEVER protrudes!
    this._addWall(109.2, 109.6, -36.5, -35.5, H_CORR, this.mats.bioLabWall);
    // Brushed-aluminum mullions + frosted safety stripe on X=109.4 & X=91.4 observation glass!
    const frostMat = new THREE.MeshStandardMaterial({ color: 0xdbe8e2, roughness: 0.45, transparent: true, opacity: 0.50 });
    this._addBox(0.09, 0.22, 4.96, 109.4, y0 + 1.55, -39.0, frostMat, 0);
    for (const mz of [-41.44, -39.0, -36.56]) this._addBox(0.16, 2.48, 0.08, 109.4, y0 + 2.18, mz, this.mats.chromeRail, 0);
    this._addBox(0.16, 0.08, 5.04, 109.4, y0 + 0.96, -39.0, this.mats.chromeRail, 0);
    this._addBox(0.16, 0.08, 5.04, 109.4, y0 + 3.40, -39.0, this.mats.chromeRail, 0);
    // Upgrade X=91.4 glass windows with brushed-chrome frames & frosted stripes too
    for (const [wz, wlen] of [[-43.5, 6.0], [-34.0, 7.0]]) {
      this._addBox(0.09, 0.22, wlen - 0.06, 91.4, y0 + 1.55, wz, frostMat, 0);
      this._addBox(0.16, 0.08, wlen, 91.4, y0 + 0.96, wz, this.mats.chromeRail, 0);
      this._addBox(0.16, 0.08, wlen, 91.4, y0 + 3.40, wz, this.mats.chromeRail, 0);
      for (const s of [-0.5, 0, 0.5]) {
        this._addBox(0.16, 2.48, 0.08, 91.4, y0 + 2.18, wz + s * (wlen - 0.1), this.mats.chromeRail, 0);
      }
    }
    this.wallColliders.push({ minX: 109.2, maxX: 109.6, minZ: -41.5, maxZ: -36.5, minY: y0, maxY: y0 + H_CORR, blockLaser: false });
    this._addWall(109.2, 109.6, -32.5, -28.0, H_CORR, this.mats.bioLabWall);
    this._addWall(109.2, 109.6, -45.5, -41.5, H_CORR - 3.2, this.mats.bioLabWall, y0 + 3.2);
    this._addWall(109.2, 109.6, -35.5, -32.5, H_CORR - 3.2, this.mats.bioLabWall, y0 + 3.2);

    // Clinical Lab Desks, Sci-Fi Locker Banks, Mobile Instrument Carts, Shelving, Cables & Documents!
    this._createLabDesk(126.85, -43.5, -Math.PI * 0.5, 2.8);
    this._createLabDesk(124.2, -48.65, 0, 2.4);
    this._createSciFiLockerBank(114.2, -48.88, 0);              // 3-Bay Sci-Fi Lockers at Lab Entry (NW)!
    this._createSciFiLockerBank(126.95, -39.2, -Math.PI * 0.5); // 3-Bay Sci-Fi Lockers along East Wall!
    this._createLabDesk(115.6, -42.4, Math.PI * 0.5, 2.4);      // Central Lab Analysis Island!
    this._createLabInstrumentCart(122.4, -42.0, 0.35);          // Mobile Bio-Sample Trolley!
    this._createLabInstrumentCart(112.4, -46.2, -0.25);         // Secondary Equipment Cart near Blue Field!
    this._createLabShelfRack(112.2, -28.34, 0);
    this._createLabShelfRack(105.6, -28.34, 0);
    this._createFloorCableCluster(116.2, -33.2, 1);
    this._createFloorCableCluster(124.2, -43.2, 2);
    this._createFloorCableCluster(118.4, -43.0, 11);
    this._createFloorCableCluster(104.0, -33.2, 3);
    this._createScatteredDocuments(118.2, -33.6, 12, 1.8, 1);
    this._createScatteredDocuments(124.0, -42.5, 10, 1.6, 2);
    this._createScatteredDocuments(118.5, -45.6, 12, 1.8, 11);
    this._createScatteredDocuments(99.5, -33.4, 8, 1.5, 3);

    // BLUE ENERGY BARRIER (Player ONLY — blocks cubes!)
    this._createEnergyBarrier({ id: 'Barrier_Blue_1', type: 'blue', x: 109.4, z: -43.5, axis: 'z', width: 4.0, height: 3.2 });
    const signBlue = makeSignMesh('BLUE FORCE FIELD', 'PERSONNEL ONLY // OBJECTS BLOCKED', 2.8, 0.52, '#22aaff');
    signBlue.position.set(109.7, y0 + 3.55, -43.5);
    signBlue.rotation.y = Math.PI * 0.5;
    this.root.add(signBlue);

    // ORANGE ENERGY BARRIER (Objects ONLY — cleanly inside the Z=-35.5..-32.5 bay, ZERO glass protrusion!)
    this._createEnergyBarrier({ id: 'Barrier_Orange_1', type: 'orange', x: 109.4, z: -34.0, axis: 'z', width: 3.0, height: 3.2 });
    const signOrange = makeSignMesh('ORANGE FORCE FIELD', 'OBJECTS ONLY // LETHAL DANGER!', 2.8, 0.52, '#ff6a14');
    signOrange.position.set(109.7, y0 + 3.55, -34.0);
    signOrange.rotation.y = Math.PI * 0.5;
    this.root.add(signOrange);

    // FINAL VAULT FORCEFIELD (X=91.4, Z=-39.0)
    this._createEnergyBarrier({ id: 'Barrier_Final_Lab', type: 'final', x: 91.4, z: -39.0, axis: 'z', width: 3.0, height: 3.1 });

    // === LASER & MIRROR/PRISM CUBE PUZZLE ===
    const emPos = this.prismPuzzle.emitterPos;
    // #7: modelled emitter & receiver (Zone Lab 1: both face +Z)
    this._buildLaserEmitterModel(emPos, this.prismPuzzle.emitterDir);
    const recPos = this.prismPuzzle.receiverPos;
    const recLedMat = new THREE.MeshStandardMaterial({ color: 0xff4422, emissive: 0xff2211, emissiveIntensity: 4.5 });
    this.prismPuzzle.receiverLedMat = recLedMat;
    this._buildLaserReceiverModel(recPos, new THREE.Vector3(0, 0, 1), recLedMat);

    const signRec = makeSignMesh('LASER RECEIVER', 'REDIRECT BEAM VIA PRISM CUBE', 2.6, 0.50, '#22ff88');
    signRec.position.set(recPos.x, y0 + 2.25, -49.18);
    this.root.add(signRec);

    const beamMat = new THREE.MeshStandardMaterial({
      color: 0xccffff,
      emissive: 0x22ffbb,
      emissiveIntensity: 7.5,
      roughness: 0.1,
    });
    const beamHaloMat = new THREE.MeshBasicMaterial({
      color: 0x18e0aa,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
    });
    for (let i = 0; i < 4; i++) {
      const grp = new THREE.Group();
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1, 10, 1, true), beamMat);
      const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 1, 10, 1, true), beamHaloMat);
      grp.add(core, halo);
      grp.visible = false;
      this.root.add(grp);
      this.prismPuzzle.beamMeshes.push(grp);
    }
    const imp = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x66ffdd })
    );
    imp.visible = false;
    this.root.add(imp);
    this.prismPuzzle.impactMesh = imp;

    this._createPrismCube('S4_PrismCube_1', 117.5, y0, -33.2, -Math.PI * 0.5);
    this._createPrismCube('S4_PrismCube_2', 98.5, y0, -33.2, Math.PI);

    // Moody dark-green research chamber ambient lights
    this._addVLight(118.0, y0 + 3.6, -42.0, 0x36dd77, 9.5, 18.0);
    this._addVLight(100.0, y0 + 3.6, -42.0, 0x36dd77, 9.5, 18.0);
  }

  // =========================================================================
  // SOUTH CLINICAL TEST WING: TESTKAMMERN 2, 3 & 4 (X=71.4..127.4, Z=-27.6..+12.0)
  // Escalating Portal/Talos-style Forcefield + Hydraulic Lift + Pressure Plate + Prism Puzzles!
  // =========================================================================
  _buildLabExpansionWing() {
    const y0 = S4_FLOOR_Y;
    const H_TALL = 5.8; // Chambers 2 & 4 (Two-story with 2.85m Upper Clinical Galleries!)
    const H_STD = 4.5;  // Chamber 3 (Multi-bay Cross-Barrier Prism Relay!)
    const Y_UP = y0 + 2.85;

    // Helper: clinical staircase (smooth steps registered in this.platforms!)
    const buildClinicalStairs = ({ x0, x1, z0, z1, steps = 11, dir = '+x' }) => {
      const stepMat = new THREE.MeshStandardMaterial({ color: 0xc2c6bf, roughness: 0.72, metalness: 0.1 });
      for (let i = 0; i < steps; i++) {
        const f0 = i / steps;
        const f1 = (i + 1) / steps;
        const h = (i + 1) * (2.85 / steps);
        let minX, maxX, minZ, maxZ;
        if (dir === '+x') {
          minX = THREE.MathUtils.lerp(x0, x1, f0);
          maxX = THREE.MathUtils.lerp(x0, x1, f1);
          minZ = z0; maxZ = z1;
        } else {
          minX = x0; maxX = x1;
          minZ = THREE.MathUtils.lerp(z0, z1, f0);
          maxZ = THREE.MathUtils.lerp(z0, z1, f1);
        }
        const cx = (minX + maxX) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        this._addBox(maxX - minX, h, maxZ - minZ, cx, y0 + h * 0.5, cz, stepMat, 0);
        this._addBox(maxX - minX + 0.02, 0.035, maxZ - minZ + 0.02, cx, y0 + h - 0.01, cz, this.mats.darkSteel, 0);
        this.platforms.push({ minX: minX - 0.05, maxX: maxX + 0.05, minZ: minZ - 0.05, maxZ: maxZ + 0.05, topY: y0 + h });
      }
    };

    // Helper: brushed-aluminum glass safety railing on upper gallery edge
    const buildGlassRailing = (x0, x1, z0, z1, baseY) => {
      const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
      const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
      const cx = (x0 + x1) * 0.5;
      const cz = (z0 + z1) * 0.5;
      if (alongX) {
        this._addBox(len, 0.06, 0.08, cx, baseY + 1.05, cz, this.mats.chromeRail, 0);
        this._addBox(len, 0.96, 0.035, cx, baseY + 0.52, cz, this.mats.glass, 0);
        this.wallColliders.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: cz - 0.10, maxZ: cz + 0.10, minY: baseY, maxY: baseY + 1.15, blockLaser: false });
      } else {
        this._addBox(0.08, 0.06, len, cx, baseY + 1.05, cz, this.mats.chromeRail, 0);
        this._addBox(0.035, 0.96, len, cx, baseY + 0.52, cz, this.mats.glass, 0);
        this.wallColliders.push({ minX: cx - 0.10, maxX: cx + 0.10, minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), minY: baseY, maxY: baseY + 1.15, blockLaser: false });
      }
    };

    // -----------------------------------------------------------------------
    // OUTER SHELL & INTER-CHAMBER PARTITIONS (Z = -27.6 .. +12.0)
    // -----------------------------------------------------------------------
    // Floors & Ceilings
    this._addBox(56.0, 0.20, 40.0, 99.4, y0 - 0.10, -7.8, this.mats.bioLabFloor, 2.0);
    this._addBox(36.2, 0.30, 19.8, 109.4, y0 + H_TALL + 0.15, -17.8, this.mats.bioLabCeil, 2.4); // Chamber 2 (5.8m)
    this._addBox(36.2, 0.30, 20.2, 109.4, y0 + H_STD + 0.15, 2.0, this.mats.bioLabCeil, 2.4);     // Chamber 3 (4.5m)
    this._addBox(20.4, 0.30, 40.0, 81.4, y0 + H_TALL + 0.15, -7.8, this.mats.bioLabCeil, 2.4);    // Chamber 4 (5.8m)

    // Outer perimeter walls (West X=71.4, East X=127.4, South Z=+12.0)
    this._addWall(71.0, 71.4, -27.6, 12.2, H_TALL, this.mats.bioLabWall);
    this._addWall(127.4, 127.8, -27.6, -8.0, H_TALL, this.mats.bioLabWall);
    this._addWall(127.4, 127.8, -8.0, 12.2, H_STD, this.mats.bioLabWall);
    this._addWall(71.0, 91.4, 12.0, 12.4, H_TALL, this.mats.bioLabWall);
    this._addWall(91.4, 127.8, 12.0, 12.4, H_STD, this.mats.bioLabWall);

    // Partition Chamber 2 <-> Chamber 3 (Z = -8.0, doorway X = 107.9..110.9)
    this._addWall(91.4, 107.9, -8.25, -7.75, H_TALL, this.mats.bioLabWall);
    this._addWall(107.9, 110.9, -8.25, -7.75, H_TALL - 3.05, this.mats.bioLabWall, y0 + 3.05);
    this._addWall(110.9, 127.4, -8.25, -7.75, H_TALL, this.mats.bioLabWall);

    // Partition Chamber 2/3 <-> Chamber 4 (X = 91.4, doorway Z = +0.5..+3.5)
    this._addWall(91.15, 91.65, -27.6, 0.5, H_TALL, this.mats.bioLabWall);
    this._addWall(91.15, 91.65, 0.5, 3.5, H_TALL - 3.05, this.mats.bioLabWall, y0 + 3.05);
    this._addWall(91.15, 91.65, 3.5, 12.0, H_TALL, this.mats.bioLabWall);

    // -----------------------------------------------------------------------
    // TESTKAMMER 2 (X=91.4..127.4, Z=-27.6..-8.0, H=5.8m)
    // Mechanic: Hydraulic Cube Lift + Blue/Orange Alcove + Upper Gallery Plate!
    // -----------------------------------------------------------------------
    const door12 = this._createSlidingDoor({
      id: 'Door_Lab_1_to_2', x: 96.5, z: -27.8, axis: 'x', width: 2.8, height: 2.95,
      locked: true, lockReason: 'TESTKAMMER 1 LASER-EMPFÄNGER AKTIVIEREN!',
      label: 'Testkammer 2 // Hydraulik-Lift',
    });
    const signT2 = makeSignMesh('TEST CHAMBER 2', 'HYDRAULIC LIFT // ELEVATED PRESSURE PLATE', 3.2, 0.60, '#22ff88');
    signT2.position.set(96.5, y0 + 3.45, -28.08);
    signT2.rotation.y = Math.PI;
    this.root.add(signT2);

    const door23 = this._createSlidingDoor({
      id: 'Door_Lab_2_to_3', x: 109.4, z: -8.0, axis: 'x', width: 2.8, height: 2.95,
      locked: true, lockReason: 'OBERE GALERIE-DRUCKPLATTE BELASTEN!',
      label: 'Testkammer 3 // Schleusen-Labyrinth',
    });
    const signT3 = makeSignMesh('TEST CHAMBER 3', 'FORCE FIELD RELAY // PRISM MAZE', 3.2, 0.60, '#22ff88');
    signT3.position.set(109.4, y0 + 3.45, -8.32);
    signT3.rotation.y = Math.PI;
    this.root.add(signT3);

    // Elevated East Clinical Gallery (X=114.4..127.4, Z=-27.6..-8.0, topY = y0 + 2.85)
    const galMat = new THREE.MeshStandardMaterial({ color: 0xc2c6bf, roughness: 0.72, metalness: 0.08 });
    this._addBox(13.0, 0.28, 19.6, 120.9, Y_UP - 0.14, -17.8, galMat, 2.0);
    this._addBox(0.24, 0.34, 19.6, 114.4, Y_UP - 0.14, -17.8, this.mats.darkSteel, 0);
    // Support columns underneath gallery
    for (const gz of [-25.5, -18.0, -10.5]) {
      this._addWall(114.4, 115.0, gz - 0.3, gz + 0.3, 2.72, this.mats.darkSteel);
    }
    this.platforms.push({ minX: 114.3, maxX: 127.4, minZ: -27.6, maxZ: -8.0, topY: Y_UP });
    buildClinicalStairs({ x0: 110.2, x1: 114.4, z0: -26.0, z1: -23.0, steps: 11, dir: '+x' });
    // Glass safety railings along gallery edge (leaving openings for Stairs Z=-26..-23 & Lift Z=-14.3..-11.7!)
    buildGlassRailing(114.4, 114.4, -27.5, -26.0, Y_UP);
    buildGlassRailing(114.4, 114.4, -23.0, -14.3, Y_UP);
    buildGlassRailing(114.4, 114.4, -11.7, -8.2, Y_UP);

    // BLUE BARRIER at top of stairs (Player ONLY -> CANNOT carry cube up stairs!)
    this._createEnergyBarrier({ id: 'Lab2_Blue_Stairs', type: 'blue', x: 114.4, z: -24.5, axis: 'z', width: 3.0, height: 2.85, yBase: Y_UP });
    const signL2B = makeSignMesh('PERSONNEL ONLY', 'RIDE CUBE UP VIA HYDRAULIC LIFT!', 2.8, 0.48, '#22aaff');
    signL2B.position.set(114.2, Y_UP + 2.55, -24.5);
    signL2B.rotation.y = -Math.PI * 0.5;
    this.root.add(signL2B);

    // SW Glass Alcove (X=91.4..100.5, Z=-18.5..-8.2) with Blue & Orange Forcefields!
    this._addWall(91.5, 100.5, -18.7, -18.3, 4.4, this.mats.bioLabWall);
    this._addWall(100.3, 100.7, -18.5, -17.6, 4.4, this.mats.bioLabWall);
    this._addWall(100.3, 100.7, -14.8, -12.4, 4.4, this.mats.bioLabWall);
    this._addWall(100.3, 100.7, -9.6, -8.2, 4.4, this.mats.bioLabWall);
    this._addWall(100.3, 100.7, -17.6, -14.8, 1.2, this.mats.bioLabWall, y0 + 3.2);
    this._addWall(100.3, 100.7, -12.4, -9.6, 1.2, this.mats.bioLabWall, y0 + 3.2);
    this._createEnergyBarrier({ id: 'Lab2_Blue_Alcove', type: 'blue', x: 100.5, z: -16.2, axis: 'z', width: 2.8, height: 3.2 });
    this._createEnergyBarrier({ id: 'Lab2_Orange_Alcove', type: 'orange', x: 100.5, z: -11.0, axis: 'z', width: 2.8, height: 3.2 });

    // Hydraulic Cube Lift at (113.0, -13.0) + Ground Plate (104.5, -13.0) + Upper Gallery Plate (122.0, -18.0)!
    const lift2 = this._createHydraulicCubeLift({ id: 'Lab2_Lift', x: 113.0, z: -13.0, size: 2.4, baseY: y0, travelY: 2.85 });
    this._createPressurePlate({
      id: 'Lab2_Plate_Lift', x: 104.5, z: -13.0, minWeight: 180, targetX: 113.0, targetZ: -13.0,
      label: 'Hydraulik-Lift Auslöser (≥180 kg)',
      onChange: (pressed) => {
        lift2.targetRaised = pressed;
        this.audio?.playSlideDoor?.();
        this.ui?.showToast(pressed ? 'HYDRAULIK-LIFT FÄHRT ZUR OBEREN GALERIE!' : 'HYDRAULIK-LIFT SENKT SICH');
      },
    });
    this._createPressurePlate({
      id: 'Lab2_Plate_Upper', x: 122.0, z: -18.0, minWeight: 180, targetX: 114.5, targetZ: -18.0, yBase: Y_UP,
      label: 'Galerie-Freigabe Testkammer 3 (≥180 kg)',
      onChange: (pressed) => {
        door23.locked = !pressed;
        door23.open = pressed;
        this.audio?.playClosedDoorOpened?.();
        this.ui?.showToast(pressed ? 'TESTKAMMER 2 GELÖST — SCHLEUSE ZU TESTKAMMER 3 GEÖFFNET!' : 'GALERIE-DRUCKPLATTE ENTLASTET');
      },
    });

    this._createCargoCube('Lab2_Cube_1', 105.5, y0, -21.5);
    this._createCargoCube('Lab2_Cube_2', 95.5, y0, -13.5);

    // Clinical Lab Props in Chamber 2 (flush against walls & clear of doorway!)
    this._createLabDesk(126.85, -24.0, -Math.PI * 0.5, 2.6);
    this._createLabShelfRack(103.5, -27.26, 0);
    this._createSciFiLockerBank(107.6, -27.24, 0);
    this._createFloorCableCluster(108.5, -16.2, 6);
    this._createScatteredDocuments(104.5, -24.5, 12, 1.8, 6);
    this._createScatteredDocuments(119.5, -12.0, 10, 1.6, 7);
    this._addVLight(103.0, y0 + 4.4, -18.0, 0x36dd77, 11.0, 20.0);
    this._addVLight(120.0, Y_UP + 2.2, -18.0, 0xd8fff0, 10.0, 18.0);

    // -----------------------------------------------------------------------
    // TESTKAMMER 3 (X=91.4..127.4, Z=-8.0..+12.0, H=4.5m)
    // Mechanic: Cross-Barrier Transfer + Vault Plate + 2-Bounce Prism Laser!
    // -----------------------------------------------------------------------
    const door34 = this._createSlidingDoor({
      id: 'Door_Lab_3_to_4', x: 91.4, z: 2.0, axis: 'z', width: 2.8, height: 2.95,
      locked: true, lockReason: 'TESTKAMMER 3 LASER-EMPFÄNGER AKTIVIEREN!',
      label: 'Testkammer 4 // Finale',
    });
    const signT4 = makeSignMesh('TEST CHAMBER 4', 'FINALE // TWO-STORY PRISM LAB', 3.2, 0.60, '#22ff88');
    signT4.position.set(91.72, y0 + 3.45, 2.0);
    signT4.rotation.y = Math.PI * 0.5;
    this.root.add(signT4);

    // East Transfer Bay Glass Partition at X = 115.4 (Blue at Z=-3.5, Orange at Z=+5.5!)
    this._addWall(115.2, 115.6, -7.8, -5.1, H_STD, this.mats.bioLabWall);
    this._addWall(115.2, 115.6, -1.9, 3.9, 0.95, this.mats.bioLabWall);
    this._addWall(115.2, 115.6, -1.9, 3.9, H_STD - 3.4, this.mats.bioLabWall, y0 + 3.4);
    this._addBox(0.08, 2.45, 5.8, 115.4, y0 + 2.18, 1.0, this.mats.glass, 0);
    this.wallColliders.push({ minX: 115.2, maxX: 115.6, minZ: -1.9, maxZ: 3.9, minY: y0, maxY: y0 + H_STD, blockLaser: false });
    this._addWall(115.2, 115.6, 7.1, 12.0, H_STD, this.mats.bioLabWall);
    this._addWall(115.2, 115.6, -5.1, -1.9, H_STD - 3.2, this.mats.bioLabWall, y0 + 3.2);
    this._addWall(115.2, 115.6, 3.9, 7.1, H_STD - 3.2, this.mats.bioLabWall, y0 + 3.2);
    this._createEnergyBarrier({ id: 'Lab3_Blue_East', type: 'blue', x: 115.4, z: -3.5, axis: 'z', width: 3.2, height: 3.2 });
    this._createEnergyBarrier({ id: 'Lab3_Orange_East', type: 'orange', x: 115.4, z: 5.5, axis: 'z', width: 3.2, height: 3.2 });

    // NW Glass Prism Vault (X=91.6..100.5, Z=-7.8..-1.2) gated by Door_Lab3_Vault!
    this._addWall(91.6, 100.5, -1.4, -1.0, 0.95, this.mats.bioLabWall);
    this._addWall(91.6, 100.5, -1.4, -1.0, H_STD - 3.4, this.mats.bioLabWall, y0 + 3.4);
    this._addBox(8.9, 2.45, 0.08, 96.05, y0 + 2.18, -1.2, this.mats.glass, 0);
    this.wallColliders.push({ minX: 91.6, maxX: 100.5, minZ: -1.4, maxZ: -1.0, minY: y0, maxY: y0 + H_STD, blockLaser: false });
    this._addWall(100.3, 100.7, -7.8, -5.8, H_STD, this.mats.bioLabWall);
    this._addWall(100.3, 100.7, -3.2, -1.0, H_STD, this.mats.bioLabWall);
    this._addWall(100.3, 100.7, -5.8, -3.2, H_STD - 3.0, this.mats.bioLabWall, y0 + 3.0);

    const doorL3Vault = this._createSlidingDoor({
      id: 'Door_Lab3_Vault', x: 100.5, z: -4.5, axis: 'z', width: 2.6, height: 2.95,
      locked: true, lockReason: 'DRUCKPLATTE BELASTEN UM PRISMA-TRESOR ZU ÖFFNEN!',
      label: 'Prisma-Tresor (Testkammer 3)',
    });
    this._createPressurePlate({
      id: 'Lab3_Plate_Vault', x: 109.5, z: 1.5, minWeight: 180, targetX: 100.5, targetZ: -4.5,
      label: 'Tresor-Druckplatte (≥180 kg)',
      onChange: (pressed) => {
        doorL3Vault.locked = !pressed;
        doorL3Vault.open = pressed;
        this.audio?.playSlideDoor?.();
        this.ui?.showToast(pressed ? 'PRISMA-TRESOR GEÖFFNET!' : 'PRISMA-TRESOR SCHLIESST');
      },
    });

    // Chamber 3 Prism Laser: Emitter (92.1, +5.5) -> Pad 1 (104.5, +5.5) -> Pad 2 (104.5, +9.8) -> Receiver (92.1, +9.8)!
    for (const [mx, mz] of [[104.5, 5.5], [104.5, 9.8]]) {
      // #5: floor markings under mirror positions removed
    }
    this._createPrismLaserPuzzle({
      id: 'PrismPuzzle_Lab3',
      emitterPos: new THREE.Vector3(92.1, y0 + 1.05, 5.5),
      emitterDir: new THREE.Vector3(1, 0, 0),
      receiverPos: new THREE.Vector3(92.1, y0 + 1.05, 9.8),
      signTitle: 'RECEIVER // CHAMBER 3',
      signPos: new THREE.Vector3(91.78, y0 + 2.25, 9.8),
      signRotY: Math.PI * 0.5,
      onSolved: () => {
        door34.locked = false;
        door34.open = true;
        this.audio?.playClosedDoorOpened?.();
        this.ui?.showToast('TESTKAMMER 3 GELÖST — SCHLEUSE ZUR FINALEN TESTKAMMER 4 GEÖFFNET!');
      },
    });

    this._createCargoCube('Lab3_Cargo_1', 122.0, y0, -3.5);
    this._createPrismCube('Lab3_Prism_2', 122.0, y0, 5.5, Math.PI);
    this._createPrismCube('Lab3_Prism_1', 95.8, y0, -4.5, 0);

    // Clinical Lab Props in Chamber 3
    this._createBioContainmentCylinder(123.5, 10.6, false, Math.PI);
    this._createLabDesk(126.6, 2.0, -Math.PI * 0.5, 2.6);
    this._createLabShelfRack(112.5, 11.3, Math.PI);
    this._createFloorCableCluster(105.0, -2.5, 8);
    this._createScatteredDocuments(119.5, 1.0, 12, 1.8, 8);
    this._addVLight(105.0, y0 + 3.6, 2.0, 0x36dd77, 10.0, 19.0);
    this._addVLight(121.0, y0 + 3.6, 2.0, 0x36dd77, 9.5, 16.0);

    // -----------------------------------------------------------------------
    // TESTKAMMER 4 (X=71.4..91.4, Z=-27.6..+12.0, H=5.8m) — MASTER FINALE!
    // Mechanic: Dual-Barrier + Vault Plate + Hydraulic Prism Lift + Elevated Laser!
    // -----------------------------------------------------------------------
    const door4E = this._createSlidingDoor({
      id: 'Door_Lab_4_to_E', x: 81.4, z: -27.8, axis: 'x', width: 2.8, height: 2.95,
      locked: true, lockReason: 'OBEREN LASER-EMPFÄNGER IN TESTKAMMER 4 AKTIVIEREN!',
      label: 'Bio-Labor Archiv (GX-91 & PX-91)',
    });
    const sign4E = makeSignMesh('BIO LAB ARCHIVE', 'PROTOTYPES GX-91 & PX-91 // ORIGIN', 3.4, 0.62, '#22ff88');
    sign4E.position.set(81.4, y0 + 3.45, -27.45);
    this.root.add(sign4E);

    // Upper South Observation Deck (X=71.4..91.4, Z=+4.2..+12.0, topY = y0 + 2.85)
    this._addBox(20.0, 0.28, 7.8, 81.4, Y_UP - 0.14, 8.1, galMat, 2.0);
    this._addBox(20.0, 0.34, 0.24, 81.4, Y_UP - 0.14, 4.2, this.mats.darkSteel, 0);
    for (const gx of [75.0, 85.5]) {
      this._addWall(gx - 0.3, gx + 0.3, 4.2, 4.8, 2.72, this.mats.darkSteel);
    }
    this.platforms.push({ minX: 71.4, maxX: 91.4, minZ: 4.1, maxZ: 12.0, topY: Y_UP });
    // #2: stairs moved to the west side so they no longer block the T-04 entrance (Door_Lab_3_to_4 at X=91.4, Z=0.6..3.4)
    buildClinicalStairs({ x0: 72.4, x1: 75.2, z0: -0.2, z1: 4.2, steps: 11, dir: '+z' });
    // Glass safety railings along deck edge (leaving openings for Lift X=80.1..82.7 & Stairs X=88.2..91.0!)
    buildGlassRailing(71.4, 72.4, 4.2, 4.2, Y_UP);
    buildGlassRailing(75.2, 80.1, 4.2, 4.2, Y_UP);
    buildGlassRailing(82.7, 91.4, 4.2, 4.2, Y_UP);

    // BLUE BARRIER at top of stairs (Player ONLY -> Prism Cube MUST ride the Hydraulic Lift!)
    this._createEnergyBarrier({ id: 'Lab4_Blue_Stairs', type: 'blue', x: 73.8, z: 4.2, axis: 'x', width: 2.8, height: 2.85, yBase: Y_UP });

    // Mid-Chamber Glass Dual-Barrier Wall at Z = -10.5 (Blue at X=76.5, Orange at X=86.0!)
    this._addWall(71.4, 74.8, -10.7, -10.3, H_TALL, this.mats.bioLabWall);
    this._addWall(78.2, 84.3, -10.7, -10.3, 0.95, this.mats.bioLabWall);
    this._addWall(78.2, 84.3, -10.7, -10.3, H_TALL - 3.4, this.mats.bioLabWall, y0 + 3.4);
    this._addBox(6.1, 2.45, 0.08, 81.25, y0 + 2.18, -10.5, this.mats.glass, 0);
    this.wallColliders.push({ minX: 78.2, maxX: 84.3, minZ: -10.7, maxZ: -10.3, minY: y0, maxY: y0 + H_TALL, blockLaser: false });
    this._addWall(87.7, 91.2, -10.7, -10.3, H_TALL, this.mats.bioLabWall);
    this._addWall(74.8, 78.2, -10.7, -10.3, H_TALL - 3.2, this.mats.bioLabWall, y0 + 3.2);
    this._addWall(84.3, 87.7, -10.7, -10.3, H_TALL - 3.2, this.mats.bioLabWall, y0 + 3.2);
    this._createEnergyBarrier({ id: 'Lab4_Blue_Mid', type: 'blue', x: 76.5, z: -10.5, axis: 'x', width: 3.4, height: 3.2 });
    this._createEnergyBarrier({ id: 'Lab4_Orange_Mid', type: 'orange', x: 86.0, z: -10.5, axis: 'x', width: 3.4, height: 3.2 });

    // North Bay Glass Prism Vault (X=84.2..91.1, Z=-25.5..-18.5) gated by Door_Lab4_Vault!
    this._addWall(84.2, 91.1, -25.7, -25.3, 4.4, this.mats.bioLabWall);
    this._addWall(84.2, 91.1, -18.7, -18.3, 0.95, this.mats.bioLabWall);
    this._addWall(84.2, 91.1, -18.7, -18.3, 1.0, this.mats.bioLabWall, y0 + 3.4);
    this._addBox(6.9, 2.45, 0.08, 87.65, y0 + 2.18, -18.5, this.mats.glass, 0);
    this.wallColliders.push({ minX: 84.2, maxX: 91.1, minZ: -18.7, maxZ: -18.3, minY: y0, maxY: y0 + 4.4, blockLaser: false });
    this._addWall(84.0, 84.4, -25.5, -23.3, 4.4, this.mats.bioLabWall);
    this._addWall(84.0, 84.4, -20.7, -18.5, 4.4, this.mats.bioLabWall);
    this._addWall(84.0, 84.4, -23.3, -20.7, 1.4, this.mats.bioLabWall, y0 + 3.0);

    const doorL4Vault = this._createSlidingDoor({
      id: 'Door_Lab4_Vault', x: 84.2, z: -22.0, axis: 'z', width: 2.6, height: 2.95,
      locked: true, lockReason: 'NORD-DRUCKPLATTE BELASTEN!',
      label: 'Prisma-Tresor (Testkammer 4)',
    });
    this._createPressurePlate({
      id: 'Lab4_Plate_Vault', x: 76.5, z: -22.0, minWeight: 180, targetX: 84.2, targetZ: -22.0,
      label: 'Tresor-Druckplatte (≥180 kg)',
      onChange: (pressed) => {
        doorL4Vault.locked = !pressed;
        doorL4Vault.open = pressed;
        this.audio?.playSlideDoor?.();
        this.ui?.showToast(pressed ? 'PRISMA-TRESOR KAMMER 4 GEÖFFNET!' : 'PRISMA-TRESOR SCHLIESST');
      },
    });

    // Hydraulic Cube Lift at (81.4, +2.8) triggered by South Floor Plate (76.5, -4.5)!
    const lift4 = this._createHydraulicCubeLift({ id: 'Lab4_Lift', x: 81.4, z: 2.8, size: 2.4, baseY: y0, travelY: 2.85 });
    this._createPressurePlate({
      id: 'Lab4_Plate_Lift', x: 76.5, z: -4.5, minWeight: 180, targetX: 81.4, targetZ: 2.8,
      label: 'Hydraulik-Lift Auslöser (≥180 kg)',
      onChange: (pressed) => {
        lift4.targetRaised = pressed;
        this.audio?.playSlideDoor?.();
        this.ui?.showToast(pressed ? 'PRISMA-LIFT FÄHRT ZUR OBEREN PLATTFORM!' : 'PRISMA-LIFT SENKT SICH');
      },
    });

    // Elevated Optical Prism Laser on Upper Deck (Y = Y_UP + 1.05):
    // Emitter (90.8, +8.2) shooting -X -> Target Pad (81.4, +8.2) -> Receiver (81.4, +11.4)!
    // #5: floor marking under mirror position removed
    this._createPrismLaserPuzzle({
      id: 'PrismPuzzle_Lab4',
      emitterPos: new THREE.Vector3(90.8, Y_UP + 1.05, 8.2),
      emitterDir: new THREE.Vector3(-1, 0, 0),
      receiverPos: new THREE.Vector3(81.4, Y_UP + 1.05, 11.4),
      signTitle: 'FINAL RECEIVER',
      signSub: 'UNLOCK GX-91 & PX-91 ARCHIVE',
      signPos: new THREE.Vector3(81.4, Y_UP + 2.25, 11.72),
      signRotY: Math.PI,
      onSolved: () => {
        door4E.locked = false;
        door4E.open = true;
        const finalB = this.energyBarriers.find((b) => b.id === 'Barrier_Final_Lab');
        if (finalB) finalB.active = false;
        this.audio?.playClosedDoorOpened?.();
        this.ui?.showToast('ALLE TESTKAMMERN GELÖST — BIO-LABOR ARCHIV (GX-91 & PX-91) GEÖFFNET!');
      },
    });

    this._createCargoCube('Lab4_Cube_1', 76.5, y0, -16.5);
    this._createCargoCube('Lab4_Cube_2', 86.0, y0, -14.5);
    this._createPrismCube('Lab4_Prism_1', 87.8, y0, -22.0, Math.PI);

    // Clinical Lab Props in Chamber 4
    // #1: moved out from under the upper South Observation Deck (Z=4.2..12.0) so its top no longer pokes through the upper deck floor
    this._createBioContainmentCylinder(89.6, -6.5, false, -Math.PI * 0.5);
    this._createLabDesk(72.2, -16.0, Math.PI * 0.5, 2.6);
    this._createLabDesk(72.2, -2.0, Math.PI * 0.5, 2.6);
    this._createLabShelfRack(74.8, -26.8, 0);
    this._createFloorCableCluster(81.0, -3.8, 9);
    this._createScatteredDocuments(78.5, -15.5, 14, 1.9, 9);
    this._createScatteredDocuments(84.0, -5.0, 10, 1.7, 10);
    this._addVLight(81.4, y0 + 4.4, -18.0, 0x36dd77, 11.0, 20.0);
    this._addVLight(81.4, y0 + 4.4, -2.5, 0x36dd77, 11.0, 20.0);
    this._addVLight(81.4, Y_UP + 2.2, 8.2, 0xd8fff0, 10.5, 18.0);
  }

  // =========================================================================
  // ZONE E: Dark Green Bio-Observation Lab & GX-91 / PX-91 Origin Archive (LAB_1_3!)
  // =========================================================================
  _buildZoneE_BioObservationLab() {
    const y0 = S4_FLOOR_Y;

    // 3 High-Detail MedPod Bio-Containment Units along West wall (facing East into Zone E!)
    this._createBioContainmentCylinder(73.6, -45.5, false, Math.PI * 0.5);
    this._createBioContainmentCylinder(73.6, -39.0, true, Math.PI * 0.5);  // Shattered center MedPod!
    this._createBioContainmentCylinder(73.6, -32.5, false, Math.PI * 0.5);

    // Clinical Rolling Examination Gurney (4 chrome legs, steel frame, mattress & pillow — Image 3!)
    const gurneyX = 80.2, gurneyZ = -39.0;
    const matWhite = new THREE.MeshStandardMaterial({ color: 0xdadcd7, roughness: 0.85, metalness: 0.02 });
    this._addBox(2.05, 0.06, 0.95, gurneyX, y0 + 0.84, gurneyZ, this.mats.chromeRail, 0);
    this._addBox(1.94, 0.11, 0.88, gurneyX, y0 + 0.92, gurneyZ, matWhite, 0);
    this._addBox(0.38, 0.10, 0.68, gurneyX - 0.72, y0 + 1.01, gurneyZ, matWhite, 0);
    for (const [lx, lz] of [[-0.86, -0.38], [0.86, -0.38], [-0.86, 0.38], [0.86, 0.38]]) {
      this._addBox(0.055, 0.78, 0.055, gurneyX + lx, y0 + 0.43, gurneyZ + lz, this.mats.chromeRail, 0);
      this._addBox(0.08, 0.08, 0.08, gurneyX + lx, y0 + 0.05, gurneyZ + lz, this.mats.darkSteel, 0);
    }
    this.wallColliders.push({ minX: gurneyX - 1.05, maxX: gurneyX + 1.05, minZ: gurneyZ - 0.52, maxZ: gurneyZ + 0.52, minY: y0, maxY: y0 + 1.05, blockLaser: false });

    // Rich Clinical Lab Desks (clear of Door_Lab_4_to_E at X=81.4!), Specimen Shelving, Cables & Documents
    this._createLabDesk(90.3, -43.5, -Math.PI * 0.5, 3.2);
    this._createLabDesk(90.3, -34.0, -Math.PI * 0.5, 3.2);
    this._createLabDesk(87.2, -28.50, Math.PI, 2.8);
    this._createLabShelfRack(76.2, -48.90, 0);
    this._createLabShelfRack(75.2, -28.34, 0);
    this._createFloorCableCluster(78.2, -36.6, 4);
    this._createFloorCableCluster(86.2, -41.5, 5);
    this._createScatteredDocuments(79.4, -41.6, 14, 1.9, 4);
    this._createScatteredDocuments(86.5, -35.8, 10, 1.7, 5);

    // GX-91 & PX-91 Prototype Origin Pedestals
    for (const [px, pz, title, sub] of [
      [84.2, -33.2, 'PROTOTYPE GX-91', 'GRAVITY EMITTER // ORIGIN'],
      [84.2, -44.8, 'PROTOTYPE PX-91', 'KINETIC PISTOL // ORIGIN'],
    ]) {
      this._addWall(px - 1.0, px + 1.0, pz - 1.0, pz + 1.0, 1.05, this.mats.darkSteel);
      this._addBox(1.85, 1.45, 1.85, px, y0 + 1.80, pz, this.mats.bioGlass, 0);
      this._addBox(2.05, 0.10, 2.05, px, y0 + 2.58, pz, this.mats.darkSteel, 0);
      this._addBox(1.65, 0.04, 1.65, px, y0 + 1.08, pz, this.mats.ledGreen, 0);
      const s = makeSignMesh(title, sub, 2.1, 0.48, '#22ff88');
      s.position.set(px + 1.02, y0 + 0.62, pz);
      s.rotation.y = Math.PI * 0.5;
      this.root.add(s);
    }

    // Shortcut Door back to Zone A
    this._createSlidingDoor({
      id: 'Door_E_to_A',
      x: 81.4,
      z: -49.5,
      axis: 'x',
      width: 2.8,
      height: 2.95,
      locked: false,
      label: 'Abkürzung nach Sektor 4A',
    });

    this._addVLight(82.0, y0 + 3.6, -39.0, 0x22dd66, 11.0, 18.0);
  }

  // =========================================================================
  // INTERACTIVE OBJECT FACTORIES (Sculpted 3D Armored Sliding Doors!)
  // =========================================================================
  _createSlidingDoor({ id, x, z, axis, width, height, locked = false, defective = false, lockReason = '', label = 'Schleuse' }) {
    const y0 = S4_FLOOR_Y;
    const grp = new THREE.Group();
    grp.name = `S4_DOOR_${id}`;
    grp.position.set(x, y0, z);
    this.root.add(grp);

    const leafW = width * 0.5;
    const ledMat = new THREE.MeshStandardMaterial({
      color: locked ? 0xff2218 : 0x22ff66,
      emissive: locked ? 0xff1810 : 0x18ee55,
      emissiveIntensity: 4.0,
    });

    // Unified Heroic SEKTOR-2 Style Armored Sliding Blast Door Leaf (obsidian pockets, diagonal X-ribs & circular locking hub!)
    const build3DLeaf = (side) => {
      const leaf = new THREE.Group();
      const addP = (w, h, d, lx, ly, lz, m, tilt = 0) => {
        const mesh = new THREE.Mesh(
          axis === 'z' ? new THREE.BoxGeometry(d, h, w) : new THREE.BoxGeometry(w, h, d),
          m
        );
        if (axis === 'z') {
          mesh.position.set(lz, ly, lx);
          if (tilt) mesh.rotation.x = tilt;
        } else {
          mesh.position.set(lx, ly, lz);
          if (tilt) mesh.rotation.z = tilt;
        }
        leaf.add(mesh);
      };

      // Core heavy armored blast door slab
      addP(leafW - 0.02, height, 0.20, 0, 0, 0, this.mats.blastSteel);

      // Sculpted SEKTOR-2 obsidian pockets, center locking bar & diagonal X-ribs on BOTH faces!
      const pocketH = Math.min(1.02, height * 0.32);
      const pocketY = height * 0.225;
      for (const fz of [-1, 1]) {
        addP(leafW * 0.78, pocketH, 0.045, 0, pocketY, fz * 0.11, this.mats.blastObsidian);
        addP(leafW * 0.78, pocketH, 0.045, 0, -pocketY, fz * 0.11, this.mats.blastObsidian);
        addP(leafW * 0.90, Math.min(0.24, height * 0.085), 0.065, 0, 0, fz * 0.12, this.mats.darkSteel);
        addP(leafW * 0.86, 0.13, 0.055, 0, pocketY * 0.94, fz * 0.13, this.mats.blastSteel, side * 0.42);
        addP(leafW * 0.86, 0.13, 0.055, 0, -pocketY * 0.94, fz * 0.13, this.mats.blastSteel, -side * 0.42);
      }

      // Iconic Central Circular Armored Locking Hub on Left Leaf Seam (visible cleanly on BOTH faces!)
      if (side < 0) {
        const hubR = Math.min(0.38, width * 0.135);
        // #12: hub sits fully ON the leaf (was centered on the leaf edge => floated half outside when open)
        const hubX = leafW * 0.5 - hubR - 0.04;
        for (const fz of [-1, 1]) {
          const hubOuter = new THREE.Mesh(new THREE.CylinderGeometry(hubR, hubR + 0.02, 0.09, 24), this.mats.darkSteel);
          const hubInner = new THREE.Mesh(new THREE.CylinderGeometry(hubR * 0.58, hubR * 0.62, 0.13, 20), this.mats.blastSteel);
          if (axis === 'z') {
            hubOuter.rotation.z = Math.PI * 0.5;
            hubInner.rotation.z = Math.PI * 0.5;
            hubOuter.position.set(fz * 0.14, 0, hubX);
            hubInner.position.set(fz * 0.16, 0, hubX);
          } else {
            hubOuter.rotation.x = Math.PI * 0.5;
            hubInner.rotation.x = Math.PI * 0.5;
            hubOuter.position.set(hubX, 0, fz * 0.14);
            hubInner.position.set(hubX, 0, fz * 0.16);
          }
          leaf.add(hubOuter, hubInner);
        }
      }

      if (axis === 'z') leaf.position.set(0, height * 0.5, side * leafW * 0.5);
      else leaf.position.set(side * leafW * 0.5, height * 0.5, 0);
      return leaf;
    };

    const leafL = build3DLeaf(-1);
    const leafR = build3DLeaf(1);
    grp.add(leafL, leafR);

    // Heavy Armored SEKTOR-2 Rectangular Surround Frame + Top & Side Status LED Strips (both sides!)
    const addFrame = (w, h, d, fx, fy, fz, m) => {
      const mesh = new THREE.Mesh(axis === 'z' ? new THREE.BoxGeometry(d, h, w) : new THREE.BoxGeometry(w, h, d), m);
      if (axis === 'z') mesh.position.set(fz, fy, fx);
      else mesh.position.set(fx, fy, fz);
      grp.add(mesh);
    };
    const jambW = 0.30;
    const frameD = 0.42;
    addFrame(jambW, height + 0.22, frameD, -leafW - jambW * 0.42, height * 0.5, 0, this.mats.blastSteel);
    addFrame(jambW, height + 0.22, frameD, leafW + jambW * 0.42, height * 0.5, 0, this.mats.blastSteel);
    addFrame(width + jambW * 1.9, 0.34, frameD + 0.04, 0, height + 0.11, 0, this.mats.blastSteel);

    // #3: LED strips pushed clear of the frame faces + polygon offset => no more z-fighting flicker
    ledMat.polygonOffset = true;
    ledMat.polygonOffsetFactor = -4;
    ledMat.polygonOffsetUnits = -4;
    // Crisp horizontal top LED bar & twin vertical side LED strips on BOTH faces!
    const topLedW = Math.min(1.32, width * 0.46);
    const sideLedH = Math.min(1.80, height * 0.60);
    for (const fz of [-1, 1]) {
      addFrame(topLedW, 0.085, 0.06, 0, height + 0.11, fz * (frameD * 0.5 + 0.06), ledMat);
      for (const s of [-1, 1]) {
        addFrame(0.065, sideLedH, 0.06, s * (leafW + jambW * 0.42), height * 0.48, fz * (frameD * 0.5 + 0.045), ledMat);
      }
    }

    const door = {
      id, group: grp, x, z, axis, width, height, leafW, leafL, leafR,
      ledMat, locked, defective, lockReason, label, open: false, openProgress: 0,
    };
    this.doors.push(door);
    return door;
  }

  _createPressurePlate({ id, x, z, minWeight, targetX, targetZ, label, onChange, yBase = S4_FLOOR_Y }) {
    const y0 = yBase;
    const grp = new THREE.Group();
    grp.position.set(x, y0, z);
    this.root.add(grp);

    // 1:1 Circular Sci-Fi Pressure Plate Materials (exact Reference Images 1 & 2!)
    const baseGunmetal = new THREE.MeshStandardMaterial({ color: 0x262f3b, roughness: 0.42, metalness: 0.62 });
    const clampMetal = new THREE.MeshStandardMaterial({ color: 0x3a4452, roughness: 0.36, metalness: 0.68 });
    const grooveDark = new THREE.MeshStandardMaterial({ color: 0x12171e, roughness: 0.72, metalness: 0.45 });
    const ledMat = new THREE.MeshStandardMaterial({ color: 0x7ce2ff, emissive: 0x48c8ff, emissiveIntensity: 3.8, roughness: 0.2 });

    // Stepped circular beveled outer housing
    const lowerSkirt = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.26, 0.055, 48), baseGunmetal);
    lowerSkirt.position.y = 0.0275;
    const midGroove = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.16, 0.022, 48), grooveDark);
    midGroove.position.y = 0.062;
    const upperRing = new THREE.Mesh(new THREE.CylinderGeometry(1.10, 1.18, 0.055, 48), baseGunmetal);
    upperRing.position.y = 0.095;
    const innerRim = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.95, 0.024, 48), clampMetal);
    innerRim.position.y = 0.125;
    const innerWell = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.026, 48), grooveDark);
    innerWell.position.y = 0.126;
    grp.add(lowerSkirt, midGroove, upperRing, innerRim, innerWell);

    // 4 Raised Heavy Beveled Corner Clamps at 45°, 135°, 225°, 315° (exact Image 1 & 2!)
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI * 0.5) + Math.PI * 0.25;
      const clampGrp = new THREE.Group();
      clampGrp.rotation.y = ang;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.145, 0.34), clampMetal);
      body.position.set(0, 0.078, 1.07);
      const bevelCap = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.055, 0.28), baseGunmetal);
      bevelCap.position.set(0, 0.148, 1.04);
      bevelCap.rotation.x = 0.24;
      clampGrp.add(body, bevelCap);
      grp.add(clampGrp);
    }

    // 4 Curved Glowing Rim Arc Light Bars nestled cleanly between the 4 clamps!
    for (let i = 0; i < 4; i++) {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(1.055, 0.044, 10, 24, Math.PI * 0.36), ledMat);
      arc.rotation.x = Math.PI * 0.5;
      arc.rotation.z = i * Math.PI * 0.5 + Math.PI * 0.07;
      arc.scale.z = 0.48; // Sleek low-profile flush light bar
      arc.position.y = 0.122;
      grp.add(arc);
    }

    // High-res procedural hexagonal/diamond glowing dot-matrix texture for the circular inner pad (Image 1 & 2!)
    if (!this._plateDotTex) {
      this._plateDotTex = makeCanvasTex(512, 512, (ctx, w, h) => {
        const cx = w * 0.5, cy = h * 0.5;
        ctx.fillStyle = '#25303e';
        ctx.fillRect(0, 0, w, h);
        // Subtle radial gradient
        const rg = ctx.createRadialGradient(cx, cy, 20, cx, cy, 246);
        rg.addColorStop(0, '#313f52');
        rg.addColorStop(1, '#1d2633');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.arc(cx, cy, 248, 0, Math.PI * 2); ctx.fill();
        // Thin outer glowing perimeter hairline ring
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(cx, cy, 244, 0, Math.PI * 2); ctx.stroke();
        // Dense hexagonal/diamond grid of tiny glowing LED dots inside the circle
        ctx.fillStyle = '#ffffff';
        const spacing = 22;
        for (let row = -11; row <= 11; row++) {
          for (let col = -11; col <= 11; col++) {
            const dx = col * spacing + (row % 2 === 0 ? 0 : spacing * 0.5);
            const dy = row * (spacing * 0.866);
            if (Math.hypot(dx, dy) <= 226) {
              ctx.save();
              ctx.translate(cx + dx, cy + dy);
              ctx.rotate(Math.PI * 0.25);
              ctx.fillRect(-4, -4, 8, 8);
              ctx.restore();
            }
          }
        }
      });
    }

    const padTopMat = new THREE.MeshStandardMaterial({
      color: 0x354354,
      emissiveMap: this._plateDotTex,
      emissive: 0x6ed8ff,
      emissiveIntensity: 2.4,
      roughness: 0.35,
      metalness: 0.55,
    });
    const padSideMat = baseGunmetal;
    const plateMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.81, 0.82, 0.042, 44),
      [padSideMat, padTopMat, padSideMat]
    );
    plateMesh.position.set(x, y0 + 0.135, z);
    plateMesh.receiveShadow = true;
    this.root.add(plateMesh);

    // Register Pressure Plate as a solid raised floor platform so Cargo Cubes rest FLUSH ON TOP (zero sinking!)
    this.platforms.push({
      minX: x - 0.98,
      maxX: x + 0.98,
      minZ: z - 0.98,
      maxZ: z + 0.98,
      topY: y0 + 0.155,
    });

    const dx = targetX - x;
    const dz = targetZ - z;
    const len = Math.hypot(dx, dz);
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x48c8ff, emissive: 0x38b8ff, emissiveIntensity: 3.0 });
    const cable = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.025, len), cableMat);
    cable.position.set((x + targetX) * 0.5, y0 + 0.024, (z + targetZ) * 0.5);
    cable.rotation.y = Math.atan2(dx, dz);
    // #8: floor cable lines from plates to their targets removed (cable mesh intentionally not added)

    this.pressurePlates.push({
      id, x, z, yBase: y0, radius: 1.15, minWeight, pressed: false,
      plateMesh, baseY: y0 + 0.135, ledMat, padTopMat, cableMat, label, onChange,
    });
  }

  /**
   * Hydraulic Cube Lift Platform: smoothly lifts a Cargo/Prism Cube (and player!)
   * up to an elevated clinical upper gallery when triggered by a Pressure Plate!
   */
  _createHydraulicCubeLift({ id, x, z, size = 2.35, baseY = S4_FLOOR_Y, travelY = 2.85 }) {
    const grp = new THREE.Group();
    grp.position.set(x, baseY, z);
    this.root.add(grp);

    // Recessed floor guide frame + 4 corner vertical steel guide rails
    const pitFrame = new THREE.Mesh(new THREE.BoxGeometry(size + 0.28, 0.06, size + 0.28), this.mats.darkSteel);
    pitFrame.position.y = 0.03;
    grp.add(pitFrame);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, travelY + 0.3, 0.08), this.mats.chromeRail);
        rail.position.set(sx * (size * 0.5 + 0.08), (travelY + 0.3) * 0.5, sz * (size * 0.5 + 0.08));
        grp.add(rail);
      }
    }

    // Telescoping central hydraulic cylinder piston
    const pistonGeo = new THREE.CylinderGeometry(0.26, 0.30, 1.0, 14);
    const pistonMesh = new THREE.Mesh(pistonGeo, this.mats.chromeRail);
    pistonMesh.position.y = 0.05;
    pistonMesh.scale.y = 0.08;
    grp.add(pistonMesh);

    // Moving lift deck group
    const deckGrp = new THREE.Group();
    deckGrp.position.y = 0.08;
    grp.add(deckGrp);

    const deckPlate = new THREE.Mesh(new THREE.BoxGeometry(size, 0.14, size), this.mats.blastSteel);
    const hazardRim = new THREE.Mesh(new THREE.BoxGeometry(size + 0.06, 0.06, size + 0.06), this.mats.hazard);
    hazardRim.position.y = -0.02;
    const ledMat = new THREE.MeshStandardMaterial({ color: 0xffaa22, emissive: 0xff8811, emissiveIntensity: 3.8 });
    const ledBorder = new THREE.Mesh(new THREE.BoxGeometry(size - 0.14, 0.024, size - 0.14), ledMat);
    ledBorder.position.y = 0.072;
    const deckTop = new THREE.Mesh(new THREE.BoxGeometry(size - 0.34, 0.028, size - 0.34), this.mats.armorPlate);
    deckTop.position.y = 0.075;
    deckGrp.add(deckPlate, hazardRim, ledBorder, deckTop);

    const platformRef = {
      minX: x - size * 0.52,
      maxX: x + size * 0.52,
      minZ: z - size * 0.52,
      maxZ: z + size * 0.52,
      topY: baseY + 0.16,
    };
    this.platforms.push(platformRef);

    const lift = {
      id, x, z, size, baseY, travelY,
      curOffset: 0, targetRaised: false,
      deckGrp, pistonMesh, ledMat, platformRef,
    };
    this.cubeLifts.push(lift);
    return lift;
  }


  // ---------------------------------------------------------------------------
  // #7: Modelled wall-mounted laser Emitter / Receiver (replaces the plain black boxes)
  // Local frame: origin = beam axis point, +Z = direction the unit faces (beam out / incoming beam), wall plane at z = -0.5
  // ---------------------------------------------------------------------------
  _laserPart(grp, geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    grp.add(m);
    return m;
  }

  _zCyl(rTop, rBot, len, seg = 16) {
    const g = new THREE.CylinderGeometry(rTop, rBot, len, seg);
    g.rotateX(Math.PI * 0.5);
    return g;
  }

  _buildLaserEmitterModel(pos, dir) {
    const grp = new THREE.Group();
    grp.position.copy(pos);
    grp.rotation.y = Math.atan2(dir.x, dir.z);
    const M = this.mats;
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const P = (g, m, x, y, z) => this._laserPart(grp, g, m, x, y, z);

    // Wall flange with 4 bolts
    P(box(0.92, 0.92, 0.06), M.darkSteel, 0, 0, -0.47);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      P(this._zCyl(0.04, 0.04, 0.05, 8), M.chromeRail, sx * 0.38, sy * 0.38, -0.425);
    }
    // Stepped base housing
    P(box(0.76, 0.76, 0.16), M.blastSteel, 0, 0, -0.36);
    P(box(0.62, 0.62, 0.08), M.darkSteel, 0, 0, -0.24);
    // Octagonal barrel + chrome collars
    const barrel = P(this._zCyl(0.31, 0.34, 0.30, 8), M.darkSteel, 0, 0, -0.12);
    barrel.rotation.z = Math.PI / 8;
    P(this._zCyl(0.36, 0.36, 0.05, 8), M.chromeRail, 0, 0, -0.22).rotation.z = Math.PI / 8;
    P(this._zCyl(0.33, 0.33, 0.04, 8), M.chromeRail, 0, 0, -0.03).rotation.z = Math.PI / 8;
    // Cooling fins on all four sides
    for (let i = 0; i < 4; i++) {
      const fz = -0.34 + i * 0.07;
      P(box(0.52, 0.025, 0.035), M.chromeRail, 0, 0.395, fz);
      P(box(0.52, 0.025, 0.035), M.chromeRail, 0, -0.395, fz);
      P(box(0.025, 0.52, 0.035), M.chromeRail, 0.395, 0, fz);
      P(box(0.025, 0.52, 0.035), M.chromeRail, -0.395, 0, fz);
    }
    // Front bezel ring + recessed lens barrel
    const bez = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.04, 8, 24), M.chromeRail);
    bez.position.set(0, 0, 0.03);
    grp.add(bez);
    P(this._zCyl(0.19, 0.19, 0.12, 20), M.darkSteel, 0, 0, 0.0);
    P(this._zCyl(0.15, 0.15, 0.06, 20), M.chromeRail, 0, 0, 0.05);
    // Glowing emitter core + faint glass cap
    P(this._zCyl(0.10, 0.10, 0.05, 16), M.ledCyan, 0, 0, 0.09);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: 0xbff6ff, emissive: 0x22d8ff, emissiveIntensity: 1.2, transparent: true, opacity: 0.55 }));
    cap.rotation.x = Math.PI * 0.5;
    cap.position.set(0, 0, 0.1);
    grp.add(cap);
    // Status LED slats on the housing
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
      P(box(0.012, 0.16, 0.03), M.ledCyan, sx * 0.382, 0, -0.42 + i * 0.05).scale.set(1, 1, 1);
    }
    this.root.add(grp);
    return grp;
  }

  _buildLaserReceiverModel(pos, face, ledMat) {
    const grp = new THREE.Group();
    grp.position.copy(pos);
    grp.rotation.y = Math.atan2(face.x, face.z);
    const M = this.mats;
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const P = (g, m, x, y, z) => this._laserPart(grp, g, m, x, y, z);

    // Wall flange + bolts
    P(box(1.0, 1.0, 0.06), M.darkSteel, 0, 0, -0.47);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      P(this._zCyl(0.04, 0.04, 0.05, 8), M.chromeRail, sx * 0.43, sy * 0.43, -0.425);
    }
    // Housing with raised corner brackets
    P(box(0.88, 0.88, 0.18), M.blastSteel, 0, 0, -0.35);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      P(box(0.20, 0.20, 0.10), M.darkSteel, sx * 0.38, sy * 0.38, -0.21);
    }
    // Deep stepped dish: outer collar -> bezel -> recess -> sensor
    P(this._zCyl(0.43, 0.43, 0.10, 28), M.darkSteel, 0, 0, -0.21);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 8, 32), M.chromeRail);
    bezel.position.set(0, 0, -0.15);
    grp.add(bezel);
    P(this._zCyl(0.34, 0.30, 0.10, 28), M.darkSteel, 0, 0, -0.20);
    // Glowing receiver ring sits inside the recess (keeps the material used by the puzzle logic!)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.05, 10, 28), ledMat);
    ring.position.set(0, 0, -0.14);
    grp.add(ring);
    // Central sensor lens + crosshair brackets
    P(this._zCyl(0.13, 0.15, 0.06, 18), M.chromeRail, 0, 0, -0.16);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.10, 14, 10), new THREE.MeshStandardMaterial({ color: 0x120808, emissive: 0x330a06, roughness: 0.15, metalness: 0.4 }));
    lens.position.set(0, 0, -0.13);
    grp.add(lens);
    for (const a of [0, Math.PI * 0.5]) {
      const br = P(box(0.60, 0.02, 0.02), M.darkSteel, 0, 0, -0.145);
      br.rotation.z = a;
    }
    // Side LED slats
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
      P(box(0.012, 0.18, 0.03), ledMat, sx * 0.442, 0, -0.42 + i * 0.05);
    }
    this.root.add(grp);
    return grp;
  }

  /**
   * Reusable Optical Prism Laser Puzzle (Emitter + Receiver + 4-bounce Beams + onSolved callback).
   */
  _createPrismLaserPuzzle({ id, emitterPos, emitterDir, receiverPos, signTitle, signSub, signPos, signRotY = 0, onSolved }) {
    const dir = emitterDir.clone().normalize();
    // #7: modelled emitter & receiver
    this._buildLaserEmitterModel(emitterPos, dir);
    const recLedMat = new THREE.MeshStandardMaterial({ color: 0xff4422, emissive: 0xff2211, emissiveIntensity: 4.5 });
    let recFace;
    if (Math.abs(receiverPos.x - 92.0) < 1.5 || Math.abs(receiverPos.x - 126.8) < 1.5 || (Math.abs(dir.x) > 0.5 && Math.abs(receiverPos.x - emitterPos.x) < 2.0)) {
      recFace = new THREE.Vector3(receiverPos.x < 109 ? 1 : -1, 0, 0);
    } else {
      recFace = new THREE.Vector3(0, 0, receiverPos.z > 0 ? -1 : 1);
    }
    this._buildLaserReceiverModel(receiverPos, recFace, recLedMat);

    if (signTitle && signPos) {
      const signRec = makeSignMesh(signTitle, signSub || 'REDIRECT BEAM VIA PRISM CUBE', 2.6, 0.50, '#22ff88');
      signRec.position.copy(signPos);
      signRec.rotation.y = signRotY;
      this.root.add(signRec);
    }

    const beamMat = new THREE.MeshStandardMaterial({
      color: 0xccffff, emissive: 0x22ffbb, emissiveIntensity: 7.5, roughness: 0.1,
    });
    const beamHaloMat = new THREE.MeshBasicMaterial({
      color: 0x18e0aa, transparent: true, opacity: 0.30, depthWrite: false,
    });
    const beamMeshes = [];
    for (let i = 0; i < 4; i++) {
      const grp = new THREE.Group();
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1, 10, 1, true), beamMat);
      const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 1, 10, 1, true), beamHaloMat);
      grp.add(core, halo);
      grp.visible = false;
      this.root.add(grp);
      beamMeshes.push(grp);
    }
    const impactMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x66ffdd })
    );
    impactMesh.visible = false;
    this.root.add(impactMesh);

    const pp = {
      id,
      emitterPos: emitterPos.clone(),
      emitterDir: dir,
      receiverPos: receiverPos.clone(),
      receiverRadius: 0.90,
      receiverLedMat: recLedMat,
      solved: false,
      charge: 0,
      beamMeshes,
      impactMesh,
      onSolved,
    };
    this.prismPuzzles.push(pp);
    return pp;
  }

  _createCargoCube(name, x, y0, z) {
    const size = 1.15;
    const grp = new THREE.Group();
    grp.name = name;
    grp.position.set(x, y0 + size * 0.5, z);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), this.mats.cargoCube);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    grp.add(mesh);
    this.root.add(grp);
    this.cargoCubes.push({ obj: grp, name, weight: 220, halfSize: size * 0.5 });
    return grp;
  }

  /**
   * Shared Sculpted Satin-Silver Metallic Mirror / Optical Prism Cube geometry
   * (used for BOTH the first Laser Mirrors in Zone B/C AND the Lab Optical Prism Cubes!).
   */
  _populateMetallicPrismMesh(grp, { showDirectionalOutput = false } = {}) {
    if (!this._prismFaceGeo) {
      const h = 0.395;
      const ch = 0.105;
      const shape = new THREE.Shape();
      shape.moveTo(-h + ch, -h);
      shape.lineTo(h - ch, -h);
      shape.lineTo(h, -h + ch);
      shape.lineTo(h, h - ch);
      shape.lineTo(h - ch, h);
      shape.lineTo(-h + ch, h);
      shape.lineTo(-h, h - ch);
      shape.lineTo(-h, -h + ch);
      shape.closePath();

      const hole = new THREE.Path();
      hole.absarc(0, 0, 0.315, 0, Math.PI * 2, true);
      shape.holes.push(hole);

      this._prismFaceGeo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.048,
        bevelEnabled: true,
        bevelThickness: 0.028,
        bevelSize: 0.026,
        bevelSegments: 4,
        curveSegments: 32,
      });
      this._prismFaceGeo.center();

      this._prismMetalMat = new THREE.MeshStandardMaterial({
        color: 0xc2ccd6,
        roughness: 0.24,
        metalness: 0.88,
      });
      this._prismSeamMat = new THREE.MeshStandardMaterial({
        color: 0x262d36,
        roughness: 0.55,
        metalness: 0.72,
      });
      this._prismGlassOuterMat = new THREE.MeshPhysicalMaterial({
        color: 0xb6dcff,
        emissive: 0x2864aa,
        emissiveIntensity: 0.34,
        roughness: 0.06,
        metalness: 0.06,
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
        ior: 1.45,
        reflectivity: 0.92,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.35,
      });
      this._prismGlassCoreMat = new THREE.MeshStandardMaterial({
        color: 0xdcf4ff,
        emissive: 0x38b6ff,
        emissiveIntensity: 0.55,
        roughness: 0.12,
        metalness: 0.1,
        transparent: true,
        opacity: 0.38,
      });
    }

    const offset = 0.405;
    const faceTransforms = [
      { pos: [0, 0, offset], rot: [0, 0, 0] },
      { pos: [0, 0, -offset], rot: [0, Math.PI, 0] },
      { pos: [offset, 0, 0], rot: [0, Math.PI * 0.5, 0] },
      { pos: [-offset, 0, 0], rot: [0, -Math.PI * 0.5, 0] },
      { pos: [0, offset, 0], rot: [-Math.PI * 0.5, 0, 0] },
      { pos: [0, -offset, 0], rot: [Math.PI * 0.5, 0, 0] },
    ];
    for (const ft of faceTransforms) {
      const fMesh = new THREE.Mesh(this._prismFaceGeo, this._prismMetalMat);
      fMesh.position.set(...ft.pos);
      fMesh.rotation.set(...ft.rot);
      fMesh.castShadow = true;
      fMesh.receiveShadow = true;
      grp.add(fMesh);
    }

    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const strutZ = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 8), this._prismSeamMat);
        strutZ.rotation.x = Math.PI * 0.5;
        strutZ.position.set(sx * 0.36, sy * 0.36, 0);
        grp.add(strutZ);
      }
    }

    const outerOrb = new THREE.Mesh(new THREE.SphereGeometry(0.355, 32, 24), this._prismGlassOuterMat);
    const innerOrb = new THREE.Mesh(new THREE.SphereGeometry(0.245, 24, 18), this._prismGlassCoreMat);
    grp.add(outerOrb, innerOrb);

    if (showDirectionalOutput) {
      const exitRing = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.016, 10, 32), this.mats.ledCyan);
      exitRing.position.set(0, 0, offset + 0.032);
      grp.add(exitRing);

      const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.17, 4), this.mats.ledCyan);
      arrowHead.rotation.x = Math.PI * 0.5;
      arrowHead.position.set(0, offset + 0.048, 0.30);
      grp.add(arrowHead);
    }
  }

  _createDeflectorBox(name, x, y0, z) {
    const size = 0.92;
    const grp = new THREE.Group();
    grp.name = name;
    grp.position.set(x, y0 + size * 0.5, z);
    this._populateMetallicPrismMesh(grp, { showDirectionalOutput: false });
    this.root.add(grp);
    this.deflectorBoxes.push({ obj: grp, name, weight: 45, halfSize: size * 0.5 });
    return grp;
  }

  _createPrismCube(name, x, y0, z, initYaw = 0) {
    const size = 0.92;
    const grp = new THREE.Group();
    grp.name = name;
    grp.position.set(x, y0 + size * 0.5, z);
    grp.rotation.y = initYaw;
    this._populateMetallicPrismMesh(grp, { showDirectionalOutput: true });
    this.root.add(grp);
    this.prismCubes.push({ obj: grp, name, weight: 65, halfSize: size * 0.5 });
    return grp;
  }

  _createLaserBarrier({ id, origin, dir, maxLen, heights, deflectDir }) {
    const beams = [];
    const redCoreMat = new THREE.MeshStandardMaterial({
      color: 0xffaaaa,
      emissive: 0xff1e14,
      emissiveIntensity: 8.5,
      roughness: 0.1,
    });
    const redHaloMat = new THREE.MeshBasicMaterial({
      color: 0xff1100,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });

    for (const h of heights) {
      this._addBox(0.22, 0.16, 0.22, origin.x, origin.y + h, origin.z, this.mats.darkSteel, 0);
      this._addBox(0.10, 0.08, 0.10, origin.x + dir.x * 0.12, origin.y + h, origin.z + dir.z * 0.12, this.mats.ledRed, 0);

      const mainGrp = new THREE.Group();
      mainGrp.add(
        new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1, 8, 1, true), redCoreMat),
        new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 1, 8, 1, true), redHaloMat)
      );
      // Position immediately at real laser barrier coords (NEVER leave at (0,0,0) under Main Room hatch!)
      const initStart = new THREE.Vector3(origin.x, origin.y + h, origin.z);
      const initEnd = initStart.clone().addScaledVector(dir.clone().normalize(), maxLen);
      this._positionCylinder(mainGrp, initStart, initEnd);
      this.root.add(mainGrp);

      const defGrp = new THREE.Group();
      defGrp.add(
        new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1, 8, 1, true), redCoreMat),
        new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 1, 8, 1, true), redHaloMat)
      );
      defGrp.visible = false;
      this.root.add(defGrp);

      beams.push({ h, mainGrp, defGrp });
    }

    this.laserBarriers.push({
      id,
      origin: origin.clone(),
      dir: dir.clone().normalize(),
      maxLen,
      deflectDir: deflectDir.clone().normalize(),
      beams,
    });
  }

  _createEnergyBarrier({ id, type, x, z, axis, width, height, yBase = S4_FLOOR_Y }) {
    const y0 = yBase;
    const mat = type === 'blue' ? this.mats.blueBarrier : (type === 'orange' ? this.mats.orangeBarrier : this.mats.finalBarrier);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat.clone());
    mesh.position.set(x, y0 + height * 0.5, z);
    if (axis === 'z') mesh.rotation.y = Math.PI * 0.5;
    this.root.add(mesh);

    const ledMat = type === 'blue' ? this.mats.ledCyan : (type === 'orange' ? this.mats.ledOrange : this.mats.ledGreen);
    for (const s of [-1, 1]) {
      const px = axis === 'z' ? x : x + s * (width * 0.5);
      const pz = axis === 'z' ? z + s * (width * 0.5) : z;
      this._addBox(0.18, height, 0.18, px, y0 + height * 0.5, pz, this.mats.darkSteel, 0);
      this._addBox(0.22, height - 0.2, 0.06, px, y0 + height * 0.5, pz, ledMat, 0);
    }

    this.energyBarriers.push({ id, type, x, z, yBase: y0, axis, width, height, active: true, mesh });
  }

  _createTouchTerminal({ id, doorId, x, y, z, rotY, difficulty = 1, title = 'TERMINAL' }) {
    const grp = new THREE.Group();
    grp.name = `S4_TERMINAL_${id}`;
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;
    this.root.add(grp);

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.58, 0.07), this.mats.chromeRail);
    grp.add(bezel);

    // Pre-rendered Swiss Sci-Fi Terminal OS screen (calibrated below bloom threshold for sharp white UI!)
    const standbyTex = makeTerminalStandbyTex(title, false);
    const screenMat = new THREE.MeshStandardMaterial({
      map: standbyTex,
      emissiveMap: standbyTex,
      color: 0xd6dde4,
      emissive: 0xd6dde4,
      emissiveIntensity: 0.72,
      roughness: 0.16,
      metalness: 0.08,
    });
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.48), screenMat);
    screenMesh.name = `S4_TERM_SCREEN_${id}`;
    screenMesh.position.set(0, 0, 0.038);
    grp.add(screenMesh);

    const normal = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).normalize();
    const worldPos = new THREE.Vector3(x, y, z).addScaledVector(normal, 0.04);

    this.touchTerminals.push({ id, doorId, group: grp, screenMesh, worldPos, normal, difficulty, title, hacked: false });
  }

  _buildLoot() {
    const y0 = S4_FLOOR_Y;
    const addLoot = (name, x, y, z, color, type) => {
      const grp = new THREE.Group();
      grp.name = name;
      grp.position.set(x, y, z);
      grp.add(
        new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.20, 0.26), new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.45 })),
        new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.27), type === 'medkit' ? this.mats.ledRed : this.mats.ledCyan)
      );
      if (type === 'medkit') {
        // First-aid cross on the lid + carry handle + latches so the pickup isn't a plain box
        const crossMat = new THREE.MeshStandardMaterial({ color: 0xd8262a, emissive: 0x500808, roughness: 0.4 });
        const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.012, 0.045), crossMat);
        const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.012, 0.16), crossMat);
        c1.position.y = c2.position.y = 0.106;
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.03), this.mats.darkSteel);
        handle.position.set(0, 0.12, -0.08);
        grp.add(c1, c2, handle);
        for (const sx of [-0.12, 0.12]) {
          const latch = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.015), this.mats.chromeRail);
          latch.position.set(sx, 0.02, 0.135);
          grp.add(latch);
        }
      }
      this.root.add(grp);
      this.lootItems.push({ obj: grp, name, type });
    };

    addLoot('ITEM_AmmoPack_S4_Balcony', 86.5, y0 + 0.12, -51.2, 0x2a4532, 'ammo');
    addLoot('ITEM_Medkit_S4_Balcony', 88.2, y0 + 0.12, -51.2, 0xdce4ea, 'medkit');
    addLoot('ITEM_AmmoPack_S4_Arena1', 105.0, y0 + 0.12, -74.8, 0x2a4532, 'ammo');
    addLoot('ITEM_AmmoPack_S4_Arena2', 113.5, y0 + 0.12, -74.8, 0x2a4532, 'ammo');
    addLoot('ITEM_Medkit_S4_Arena', 95.5, y0 + 0.12, -84.0, 0xdce4ea, 'medkit');
    addLoot('ITEM_Medkit_S4_Lab', 90.15, y0 + 0.99, -43.45, 0xdce4ea, 'medkit');
    addLoot('ITEM_AmmoPack_S4_Lab', 90.15, y0 + 0.99, -33.95, 0x2a4532, 'ammo');
  }

  // =========================================================================
  // REGISTER INTERACTABLES
  // =========================================================================
  registerInteractables(interaction) {
    const reg = (obj, meta) => {
      const entry = {
        obj, meta, inInventory: false, falling: false,
        vel: new THREE.Vector3(), budgeOrigin: obj.position.clone(), budgeTimer: 0,
      };
      interaction.interactables.push(entry);
      obj.traverse((ch) => { if (ch.isMesh) interaction.byMesh.set(ch, entry); });
      return entry;
    };

    for (const c of this.cargoCubes) {
      c.entry = reg(c.obj, { label: 'Sci-Fi Frachtkiste (220 kg)', weight: c.weight, material: 'metal', liftable: false, gravLiftable: true, isS4PuzzleBox: true, halfSize: c.halfSize });
    }
    this._loadSciFiCrateModel(interaction);
    for (const d of this.deflectorBoxes) {
      d.entry = reg(d.obj, { label: 'Laser-Umlenkbox (45 kg)', weight: d.weight, material: 'metal', liftable: false, gravLiftable: true, isS4PuzzleBox: true, isDeflectorBox: true, halfSize: d.halfSize });
    }
    for (const p of this.prismCubes) {
      p.entry = reg(p.obj, { label: 'Optischer Prisma-Würfel (65 kg) — [R] Drehen', weight: p.weight, material: 'metal', liftable: false, gravLiftable: true, isS4PuzzleBox: true, isPrismCube: true, halfSize: p.halfSize });
    }
    for (const door of this.doors) {
      reg(door.group, { label: door.label, weight: 500, material: 'metal', liftable: false, interactiveAction: door.defective ? 'Defekte Tür prüfen' : 'Schleuse öffnen / schließen', deviceType: 's4_door', s4DoorId: door.id });
    }
    for (const term of this.touchTerminals) {
      reg(term.group, { label: `Touch-Terminal (${term.title})`, weight: 15, material: 'metal', liftable: false, interactiveAction: 'Touch-Terminal hacken', deviceType: 's4_hack_terminal', s4TerminalId: term.id });
    }
    for (const l of this.lootItems) {
      if (l.type === 'ammo') {
        reg(l.obj, { label: '10mm Kinetic Munition (+12)', weight: 0.45, material: 'metal', liftable: false, interactiveAction: 'Munition aufnehmen (+12 Schuss)', deviceType: 'pickup_ammo' });
      } else {
        reg(l.obj, { label: 'BER Medical Kit', weight: 1.85, category: 'food', catLabel: 'Medizin', icon: 'MD-01', heal: 45, material: 'paper', liftable: true, storable: true, description: 'Erste-Hilfe-Tasche aus Sector -4 (+45 HP).' });
      }
    }
  }

  /**
   * Loads the exported Blender model (/models/scifi_crate.glb from "Simple Sci-Fi Crates.blend")
   * and swaps it into every Pressure-Plate Cargo Cube with sanitized PBR materials & interaction binding!
   */
  _loadSciFiCrateModel(interaction) {
    const loader = new GLTFLoader();
    loader.load(
      './models/scifi_crate.glb',
      (gltf) => {
        const template = gltf.scene;
        // Recompute vertex normals & sanitize Blender 5.3 materials so UnrealBloomPass never hits NaN!
        const shellMat = new THREE.MeshStandardMaterial({ color: 0x3a4654, roughness: 0.42, metalness: 0.65 });
        const trimMat = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.50, metalness: 0.58 });
        const glowMat = new THREE.MeshStandardMaterial({ color: 0x62e2ff, emissive: 0x2ec8ff, emissiveIntensity: 3.4, roughness: 0.20, metalness: 0.1 });

        template.traverse((ch) => {
          if (!ch.isMesh) return;
          if (ch.geometry) {
            ch.geometry.computeVertexNormals();
          }
          const mName = (ch.material?.name || ch.name || '').toLowerCase();
          if (mName.includes('emission') || mName.includes('007') || mName.includes('006')) {
            ch.material = glowMat;
          } else if (mName.includes('panel')) {
            ch.material = trimMat;
          } else {
            ch.material = shellMat;
          }
          ch.castShadow = true;
          ch.receiveShadow = true;
        });

        // Guarantee exact (0,0,0) local centering & 1.15m scale so GravGun pivot matches visual center 100%!
        template.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(template);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const sc = 1.15 / maxDim;
        const centeredTemplate = new THREE.Group();
        template.position.set(-center.x * sc, -center.y * sc, -center.z * sc);
        template.scale.setScalar(sc);
        centeredTemplate.add(template);

        for (const c of this.cargoCubes) {
          // Remove placeholder box children
          while (c.obj.children.length > 0) {
            c.obj.remove(c.obj.children[0]);
          }
          const clone = centeredTemplate.clone(true);
          c.obj.add(clone);
          if (interaction && c.entry) {
            clone.traverse((ch) => {
              if (ch.isMesh) interaction.byMesh.set(ch, c.entry);
            });
          }
        }
      },
      undefined,
      (err) => console.warn('Could not load scifi_crate.glb:', err)
    );
  }

  interactDoor(doorId) {
    const d = this.doors.find((x) => x.id === doorId);
    if (!d) return;
    if (d.locked) {
      this.audio?.playDoorLockedSequence?.();
      this.ui?.showToast(d.lockReason || 'TÜR VERRIEGELT', true);
      return;
    }
    d.open = !d.open;
    this.audio?.playSlideDoor?.();
  }

  unlockDoorByHack(doorId, terminalId) {
    const d = this.doors.find((x) => x.id === doorId);
    const t = this.touchTerminals.find((x) => x.id === terminalId);
    if (t) {
      t.hacked = true;
      const okTex = makeTerminalStandbyTex(t.title, true);
      if (t.screenMesh?.material) {
        t.screenMesh.material.map = okTex;
        t.screenMesh.material.emissiveMap = okTex;
        t.screenMesh.material.needsUpdate = true;
      }
    }
    if (d) {
      d.locked = false;
      d.defective = false;
      d.open = true;
      this.audio?.playClosedDoorOpened?.();
      this.ui?.showToast(t('HACK ERFOLGREICH — {label} GEÖFFNET!', { label: t(d.label).toUpperCase() }));
    }
  }

  getTerminal(id) {
    return this.touchTerminals.find((t) => t.id === id) || null;
  }

  // =========================================================================
  // COLLISION & FLOOR SUPPORT QUERIES
  // =========================================================================
  isInSector4Bounds(x, z) {
    if (x >= 26.0 && x <= 31.6 && z >= -59.25 && z <= -56.25) return true;
    if (x >= 31.2 && x <= 71.6 && z >= -59.6 && z <= -55.9) return true;
    if (x >= 71.4 && x <= 127.4 && z >= -88.0 && z <= 12.2) return true;
    return false;
  }

  getFloorHeight(x, z, curY) {
    let best = S4_FLOOR_Y;
    for (const p of this.platforms) {
      if (p.activeFn && !p.activeFn()) continue;
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) {
        if (curY >= p.topY - 0.55) best = Math.max(best, p.topY);
      }
    }
    return best;
  }

  resolveHorizontal(x, z, bottomY, height, radius, isPlayer = true) {
    let rx = x;
    let rz = z;
    const topY = bottomY + height;

    const pushBox = (minX, maxX, minZ, maxZ) => {
      const cx = Math.max(minX, Math.min(maxX, rx));
      const cz = Math.max(minZ, Math.min(maxZ, rz));
      const dx = rx - cx;
      const dz = rz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) return false;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        rx += (dx / d) * (radius - d);
        rz += (dz / d) * (radius - d);
      } else {
        const pL = Math.abs(rx - minX);
        const pR = Math.abs(maxX - rx);
        const pB = Math.abs(rz - minZ);
        const pF = Math.abs(maxZ - rz);
        const m = Math.min(pL, pR, pB, pF);
        if (m === pL) rx = minX - radius;
        else if (m === pR) rx = maxX + radius;
        else if (m === pB) rz = minZ - radius;
        else rz = maxZ + radius;
      }
      return true;
    };

    for (const w of this.wallColliders) {
      if (bottomY >= w.maxY - 0.1 || topY <= w.minY + 0.05) continue;
      pushBox(w.minX, w.maxX, w.minZ, w.maxZ);
    }
    for (const d of this.doors) {
      if (d.openProgress > 0.72) continue;
      const hw = d.width * 0.5;
      if (d.axis === 'z') pushBox(d.x - 0.22, d.x + 0.22, d.z - hw, d.z + hw);
      else pushBox(d.x - hw, d.x + hw, d.z - 0.22, d.z + 0.22);
    }

    let hitBlueBarrier = false;
    for (const b of this.energyBarriers) {
      if (!b.active) continue;
      if (bottomY >= b.yBase + b.height - 0.08 || topY <= b.yBase + 0.05) continue;
      const shouldBlock = (b.type === 'final') || (b.type === 'blue' && !isPlayer);
      if (!shouldBlock) continue;
      const hw = b.width * 0.5;
      const hit = b.axis === 'z'
        ? pushBox(b.x - 0.20, b.x + 0.20, b.z - hw, b.z + hw)
        : pushBox(b.x - hw, b.x + hw, b.z - 0.20, b.z + 0.20);
      if (hit && b.type === 'blue') hitBlueBarrier = true;
    }

    return { x: rx, z: rz, hitBlueBarrier };
  }

  hasLineOfSight(pA, pB) {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const dist = dir.length();
    if (dist < 0.01) return true;
    dir.divideScalar(dist);
    const steps = Math.ceil(dist / 0.45);
    const pt = new THREE.Vector3();
    for (let i = 1; i < steps; i++) {
      pt.copy(pA).addScaledVector(dir, (i / steps) * dist);
      for (const w of this.wallColliders) {
        // Solid walls AND glass windows block enemy sightlines & laser projectiles!
        if (pt.x >= w.minX && pt.x <= w.maxX && pt.z >= w.minZ && pt.z <= w.maxZ && pt.y >= w.minY && pt.y <= w.maxY) {
          return false;
        }
      }
      for (const d of this.doors) {
        if (d.openProgress > 0.6) continue;
        const hw = d.width * 0.5;
        if (d.axis === 'z') {
          if (Math.abs(pt.x - d.x) < 0.25 && Math.abs(pt.z - d.z) < hw && pt.y < S4_FLOOR_Y + d.height) return false;
        } else {
          if (Math.abs(pt.z - d.z) < 0.25 && Math.abs(pt.x - d.x) < hw && pt.y < S4_FLOOR_Y + d.height) return false;
        }
      }
    }
    return true;
  }

  /** Raycasts a horizontal laser from (ox, oy, oz) in (dx, dz) all the way to the nearest solid wall! */
  _castLaserToWall(ox, oy, oz, dx, dz, maxDist = 60.0) {
    let bestT = maxDist;
    for (const w of this.wallColliders) {
      if (!w.blockLaser) continue;
      if (oy < w.minY || oy > w.maxY) continue;
      const t = this._rayAABB2D(ox, oz, dx, dz, w.minX, w.maxX, w.minZ, w.maxZ);
      if (t !== null && t > 0.12 && t < bestT) bestT = t;
    }
    for (const d of this.doors) {
      if (d.openProgress > 0.65) continue;
      if (oy > S4_FLOOR_Y + d.height) continue;
      const hw = d.width * 0.5;
      const t = d.axis === 'z'
        ? this._rayAABB2D(ox, oz, dx, dz, d.x - 0.15, d.x + 0.15, d.z - hw, d.z + hw)
        : this._rayAABB2D(ox, oz, dx, dz, d.x - hw, d.x + hw, d.z - 0.15, d.z + 0.15);
      if (t !== null && t > 0.12 && t < bestT) bestT = t;
    }
    return bestT;
  }

  // =========================================================================
  // STATIC MESH BATCHING + SPATIAL ZONE OCCLUSION CULLING (ZERO QUALITY LOSS!)
  // Collapses ~4,000 static Sector 4 meshes into ~45 merged zone batches and
  // culls unseen Sector 4 zones completely while standing in Container Hall!
  // =========================================================================
  _classifyZone(cx, cz) {
    if (cx <= 32.1) return 'HALL_DOORS';
    if (cx <= 71.6) return 'TUNNEL';
    if (cz < -49.2) return cx <= 111.5 ? 'ZONE_AB' : 'ZONE_C';
    if (cz < -27.7) return 'LAB_DE';
    return 'LAB_SOUTH';
  }

  _optimizeStaticGeometry() {
    this.root.updateMatrixWorld(true);
    this._entryDoorRef = this.doors.find((d) => d.id === 'S4_EntryDoor') || null;

    this.zoneGroups = {
      HALL_DOORS: new THREE.Group(),
      TUNNEL: new THREE.Group(),
      ZONE_AB: new THREE.Group(),
      ZONE_C: new THREE.Group(),
      LAB_DE: new THREE.Group(),
      LAB_SOUTH: new THREE.Group(),
    };
    this.zoneDynamicObjs = {
      HALL_DOORS: [],
      TUNNEL: [],
      ZONE_AB: [],
      ZONE_C: [],
      LAB_DE: [],
      LAB_SOUTH: [],
    };
    for (const [k, g] of Object.entries(this.zoneGroups)) {
      g.name = `S4_BATCH_ZONE_${k}`;
      this.root.add(g);
    }

    // 1. Collect EVERY dynamic / interactive / animated object subtree so we NEVER merge them!
    const excluded = new Set();
    const markSubtree = (obj) => {
      if (!obj) return;
      obj.traverse((ch) => excluded.add(ch));
    };

    for (const d of this.doors) markSubtree(d.group);
    for (const t of this.touchTerminals) markSubtree(t.group);
    for (const c of this.cargoCubes) markSubtree(c.obj);
    for (const d of this.deflectorBoxes) markSubtree(d.obj);
    for (const p of this.prismCubes) markSubtree(p.obj);
    for (const l of this.lootItems) markSubtree(l.obj);
    for (const lift of this.cubeLifts) {
      markSubtree(lift.deckGrp);
      markSubtree(lift.pistonMesh);
    }
    for (const pp of this.pressurePlates) {
      markSubtree(pp.plateMesh);
    }
    for (const lb of this.laserBarriers) {
      if (lb.beams) {
        lb.beams.forEach((b) => {
          markSubtree(b.mainGrp);
          markSubtree(b.defGrp);
        });
      }
      if (lb.impactMeshes) lb.impactMeshes.forEach((m) => markSubtree(m));
    }
    for (const eb of this.energyBarriers) markSubtree(eb.mesh);
    for (const pz of this.prismPuzzles) {
      if (pz.beamMeshes) pz.beamMeshes.forEach((m) => markSubtree(m));
      markSubtree(pz.impactMesh);
    }
    for (const s of this.floatingSpecimens) markSubtree(s.obj);
    for (const b of this.medpodBubbles) markSubtree(b.mesh);
    for (const rc of this.reactorCores) {
      markSubtree(rc.coreSphere);
      for (const o of rc.orbitRings) markSubtree(o.mesh);
    }
    for (const fan of this.ceilingFans) markSubtree(fan);
    for (const st of this.staircase.steps) {
      markSubtree(st.mesh);
      markSubtree(st.trim);
    }

    // Also exclude any mesh whose material is dynamically mutated (pressure plate LEDs/cables, lift LEDs, prism receiver LEDs)
    const dynMats = new Set();
    for (const pp of this.pressurePlates) {
      if (pp.ledMat) dynMats.add(pp.ledMat);
      if (pp.padTopMat) dynMats.add(pp.padTopMat);
      if (pp.cableMat) dynMats.add(pp.cableMat);
    }
    for (const lift of this.cubeLifts) {
      if (lift.ledMat) dynMats.add(lift.ledMat);
    }
    for (const pz of this.prismPuzzles) {
      if (pz.receiverLedMat) dynMats.add(pz.receiverLedMat);
    }

    // 2. Bucket all eligible static meshes by (Zone, Material, ShadowFlags)
    const buckets = new Map();
    const box = new THREE.Box3();
    const center = new THREE.Vector3();
    const instancedToAssign = [];
    const dynMatMeshesToAssign = [];

    this.root.traverse((obj) => {
      if (!obj.isMesh) return;
      if (obj.isInstancedMesh) {
        instancedToAssign.push(obj);
        return;
      }
      if (excluded.has(obj)) return;
      if (!obj.geometry || !obj.geometry.attributes?.position) return;
      const mat = obj.material;
      if (!mat) return;
      if (Array.isArray(mat) || dynMats.has(mat)) {
        dynMatMeshesToAssign.push(obj);
        return;
      }

      box.setFromObject(obj);
      if (box.isEmpty()) return;
      box.getCenter(center);
      const zone = this._classifyZone(center.x, center.z);
      const key = `${zone}|${mat.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
      let list = buckets.get(key);
      if (!list) {
        list = { zone, mat, castShadow: obj.castShadow, receiveShadow: obj.receiveShadow, meshes: [] };
        buckets.set(key, list);
      }
      list.meshes.push(obj);
    });

    // 3. Merge every multi-mesh static bucket into ONE crisp BufferGeometry per (Zone, Material)!
    const candidateDisposeGeos = new Set();
    for (const bucket of buckets.values()) {
      const { zone, mat, castShadow, receiveShadow, meshes } = bucket;
      if (meshes.length === 1) {
        this.zoneDynamicObjs[zone].push(meshes[0]);
        continue;
      }
      const geos = [];
      for (const m of meshes) {
        let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrixWorld);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) {
          const count = g.attributes.position.count;
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }
        // Keep strictly (position, normal, uv) so all geometries in the bucket share identical attributes!
        for (const attrName of Object.keys(g.attributes)) {
          if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
            g.deleteAttribute(attrName);
          }
        }
        geos.push(g);
      }
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) {
        for (const m of meshes) this.zoneDynamicObjs[zone].push(m);
        continue;
      }
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const batchMesh = new THREE.Mesh(merged, mat);
      batchMesh.name = `S4_Batch_${zone}`;
      batchMesh.castShadow = castShadow;
      batchMesh.receiveShadow = receiveShadow;
      batchMesh.matrixAutoUpdate = false;
      batchMesh.updateMatrix();
      this.zoneGroups[zone].add(batchMesh);

      for (const m of meshes) {
        if (m.geometry) candidateDisposeGeos.add(m.geometry);
        m.parent?.remove(m);
      }
    }

    // Safely dispose only geometries no longer referenced by any remaining mesh in Sector 4
    const stillUsedGeos = new Set();
    this.root.traverse((obj) => {
      if (obj.isMesh && obj.geometry) stillUsedGeos.add(obj.geometry);
    });
    for (const g of candidateDisposeGeos) {
      if (!stillUsedGeos.has(g)) g.dispose();
    }

    // 4. Register InstancedMeshes using their TRUE instance-transformed world AABBs!
    const tmpMat = new THREE.Matrix4();
    const tmpPos = new THREE.Vector3();
    for (const im of instancedToAssign) {
      if (typeof im.computeBoundingBox === 'function') im.computeBoundingBox();
      if (typeof im.computeBoundingSphere === 'function') im.computeBoundingSphere();
      box.makeEmpty();
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, tmpMat);
        tmpPos.setFromMatrixPosition(tmpMat).applyMatrix4(im.matrixWorld);
        box.expandByPoint(tmpPos);
      }
      if (box.isEmpty()) continue;
      box.getCenter(center);
      // If an InstancedMesh spans both LAB_DE and LAB_SOUTH, track it under the lab-combined list
      if (box.min.z < -28.5 && box.max.z > -26.5 && center.x > 71.6) {
        if (!this._labSpanInstanced) this._labSpanInstanced = [];
        this._labSpanInstanced.push(im);
      } else {
        const zKey = this._classifyZone(center.x, center.z);
        this.zoneDynamicObjs[zKey].push(im);
      }
    }

    // Also zone-cull ALL non-batched static LED/cable/multi-mat meshes & heavy animated/interactive groups!
    const registerDynamicObj = (obj) => {
      if (!obj) return;
      box.setFromObject(obj);
      if (box.isEmpty()) return;
      box.getCenter(center);
      const zKey = this._classifyZone(center.x, center.z);
      this.zoneDynamicObjs[zKey].push(obj);
    };
    for (const m of dynMatMeshesToAssign) registerDynamicObj(m);
    for (const d of this.doors) registerDynamicObj(d.group);
    for (const t of this.touchTerminals) registerDynamicObj(t.group);
    for (const lift of this.cubeLifts) {
      registerDynamicObj(lift.deckGrp);
      registerDynamicObj(lift.pistonMesh);
    }
    for (const pp of this.pressurePlates) registerDynamicObj(pp.plateMesh);
    for (const st of this.staircase.steps) {
      registerDynamicObj(st.mesh);
      registerDynamicObj(st.trim);
    }
    for (const fan of this.ceilingFans) registerDynamicObj(fan);
    for (const rc of this.reactorCores) {
      registerDynamicObj(rc.coreSphere);
      for (const o of rc.orbitRings) registerDynamicObj(o.mesh);
    }
    for (const s of this.floatingSpecimens) registerDynamicObj(s.obj);
    for (const b of this.medpodBubbles) registerDynamicObj(b.mesh);

    // Movable GravGun props (cubes, deflectors, metallic lab prism cubes) tracked by live position!
    this._movableProps = [
      ...this.cargoCubes.map((c) => c.obj),
      ...this.deflectorBoxes.map((d) => d.obj),
      ...this.prismCubes.map((p) => p.obj),
    ].filter(Boolean);

    // Tag lootItems & energyBarriers with their zone so culling respects collected/deactivated state!
    for (const l of this.lootItems) {
      if (l.obj) l._zone = this._classifyZone(l.obj.position.x, l.obj.position.z);
    }
    for (const eb of this.energyBarriers) {
      if (eb.mesh) {
        box.setFromObject(eb.mesh);
        box.getCenter(center);
        eb._zone = this._classifyZone(center.x, center.z);
      }
    }
  }

  _updateZoneOcclusion(playerPos, gravGun = null) {
    if (!this.zoneGroups || !playerPos) return;
    const px = playerPos.x;
    const pz = playerPos.z;
    const entryOpen = (this._entryDoorRef?.openProgress || 0) > 0.01;

    const vis = {
      HALL_DOORS: false,
      TUNNEL: false,
      ZONE_AB: false,
      ZONE_C: false,
      LAB_DE: false,
      LAB_SOUTH: false,
    };

    if (px < 31.0) {
      // Standing in Container Hall: show ONLY the Hall blast doors (+ Tunnel ONLY when S4_EntryDoor is open!)
      vis.HALL_DOORS = true;
      vis.TUNNEL = entryOpen;
    } else if (px <= 72.0) {
      // Inside 40m Maintenance Tunnel
      vis.HALL_DOORS = px < 52.0;
      vis.TUNNEL = true;
      vis.ZONE_AB = px > 46.0;
    } else {
      // Inside Main Sector 4 Complex (Zones A, B, C, Lab D/E, South Test Wing)
      vis.TUNNEL = px < 84.0 && pz < -46.0;
      vis.ZONE_AB = pz < -40.0 || (px < 94.0 && pz < -25.0);
      vis.ZONE_C = px > 88.0 && pz < -24.0;
      vis.LAB_DE = pz > -64.0;
      vis.LAB_SOUTH = pz > -44.0;
    }

    const prevVis = this._zoneVis;
    for (const [k, isVis] of Object.entries(vis)) {
      if (!prevVis || prevVis[k] !== isVis) {
        this.zoneGroups[k].visible = isVis;
        const dynList = this.zoneDynamicObjs[k];
        for (let i = 0; i < dynList.length; i++) {
          dynList[i].visible = isVis;
        }
      }
    }
    if (this._labSpanInstanced) {
      const showLab = vis.LAB_DE || vis.LAB_SOUTH;
      const prevShowLab = prevVis ? (prevVis.LAB_DE || prevVis.LAB_SOUTH) : null;
      if (prevShowLab !== showLab) {
        for (let i = 0; i < this._labSpanInstanced.length; i++) {
          this._labSpanInstanced[i].visible = showLab;
        }
      }
    }
    // Live zone visibility for movable GravGun cubes & prism cubes (always keep currently held cube visible!)
    if (this._movableProps) {
      const heldObj = gravGun?.heldEntry?.obj || null;
      for (let i = 0; i < this._movableProps.length; i++) {
        const obj = this._movableProps[i];
        const show = obj === heldObj || !!vis[this._classifyZone(obj.position.x, obj.position.z)];
        if (obj.visible !== show) obj.visible = show;
      }
    }
    for (let i = 0; i < this.lootItems.length; i++) {
      const l = this.lootItems[i];
      if (!l.obj || !l._zone) continue;
      const show = !l.collected && !!vis[l._zone];
      if (l.obj.visible !== show) l.obj.visible = show;
    }
    for (let i = 0; i < this.energyBarriers.length; i++) {
      const eb = this.energyBarriers[i];
      if (!eb.mesh || !eb._zone) continue;
      const show = eb.active && !!vis[eb._zone];
      if (eb.mesh.visible !== show) eb.mesh.visible = show;
    }
    const anyInteriorVis = vis.ZONE_AB || vis.ZONE_C || vis.LAB_DE || vis.LAB_SOUTH;
    if (!anyInteriorVis && (!prevVis || prevVis.ZONE_AB || prevVis.ZONE_C || prevVis.LAB_DE || prevVis.LAB_SOUTH)) {
      for (const lb of this.laserBarriers) {
        if (lb.beams) {
          lb.beams.forEach((b) => {
            if (b.mainGrp) b.mainGrp.visible = false;
            if (b.defGrp) b.defGrp.visible = false;
          });
        }
        if (lb.impactMeshes) lb.impactMeshes.forEach((m) => { if (m) m.visible = false; });
      }
      for (const pz of this.prismPuzzles) {
        if (pz.beamMeshes) pz.beamMeshes.forEach((m) => { if (m) m.visible = false; });
        if (pz.impactMesh) pz.impactMesh.visible = false;
      }
    }
    this._zoneVis = vis;
  }

  // =========================================================================
  // PER-FRAME SIMULATION
  // =========================================================================
  update(dt, playerPos, gravGun) {
    this.time += dt;
    // Hide entire Sector -4 root when player is upstairs (zero draw calls & zero bleed through start hatch!)
    this.root.visible = (playerPos.y <= -3.5);
    if (!this.root.visible) return;

    this._updateZoneOcclusion(playerPos, gravGun);

    const inS4 = playerPos.x > 25.0 && playerPos.y <= -1.0;
    if (!inS4) return;

    // Gentle eerie floating bob for unknown bio-lab specimens (only when Lab is visible!)
    if (this._zoneVis?.LAB_DE || this._zoneVis?.LAB_SOUTH) {
      for (const s of this.floatingSpecimens) {
        s.obj.position.y = s.baseY + Math.sin(this.time * 1.15 + s.phase) * 0.11;
        s.obj.rotation.y = Math.sin(this.time * 0.45 + s.phase) * 0.18;
      }
      for (const b of this.medpodBubbles) {
        b.mesh.position.y += dt * b.speed;
        if (b.mesh.position.y > b.maxY) b.mesh.position.y = b.minY;
        b.mesh.position.x = b.baseX + Math.sin(this.time * 2.2 + b.phase) * 0.025;
      }
    }

    // Live animated spinning plasma orbital rings & energy pulse on Zone C Reactor Cores!
    if (this._zoneVis?.ZONE_C) {
      for (const rc of this.reactorCores) {
        const pulse = 1.0 + Math.sin(this.time * 3.4 + rc.phase) * 0.045;
        rc.coreSphere.scale.setScalar(pulse);
        for (const o of rc.orbitRings) {
          o.mesh.rotation.x += dt * o.spdX;
          o.mesh.rotation.y += dt * o.spdY;
        }
      }
    }

    // Live spinning small 3D ceiling exhaust fans across Sector 4 corridors!
    if (this._zoneVis?.ZONE_AB || this._zoneVis?.ZONE_C) {
      for (const fan of this.ceilingFans) {
        fan.rotation.y += dt * 3.2;
      }
    }

    this._updateDoors(dt);
    this._updateStaircase(dt);
    this._updateCubeLifts(dt, playerPos, gravGun);
    this._updatePressurePlates(dt, playerPos, gravGun);
    this._updateLaserBarriers(dt, playerPos);
    this._updateEnergyBarriers(dt, playerPos);
    this._updatePrismPuzzle(dt, gravGun);
  }

  _updateCubeLifts(dt, playerPos, gravGun) {
    const allObjects = [...this.cargoCubes, ...this.deflectorBoxes, ...this.prismCubes];
    const heldObj = gravGun?.heldEntry?.obj || null;
    let anyMoving = false;
    let minDist = 999;

    for (const lift of this.cubeLifts) {
      const targetOff = lift.targetRaised ? lift.travelY : 0;
      const prevOff = lift.curOffset;
      const speed = 1.65; // Smooth hydraulic elevator velocity (m/s)
      if (lift.curOffset < targetOff) {
        lift.curOffset = Math.min(targetOff, lift.curOffset + dt * speed);
      } else if (lift.curOffset > targetOff) {
        lift.curOffset = Math.max(targetOff, lift.curOffset - dt * speed);
      }
      const deltaY = lift.curOffset - prevOff;
      const prevTopY = lift.baseY + prevOff + 0.16;
      const newTopY = lift.baseY + lift.curOffset + 0.16;

      lift.deckGrp.position.y = 0.08 + lift.curOffset;
      const pistonH = Math.max(0.08, lift.curOffset + 0.08);
      lift.pistonMesh.scale.y = pistonH;
      lift.pistonMesh.position.y = pistonH * 0.5;
      lift.platformRef.topY = newTopY;

      const hex = lift.targetRaised ? 0x22ffaa : 0xff8811;
      lift.ledMat.color.setHex(hex);
      lift.ledMat.emissive.setHex(hex);

      // Carry any unheld puzzle cubes resting on the lift platform smoothly up & down!
      if (Math.abs(deltaY) > 1e-5) {
        anyMoving = true;
        if (playerPos) {
          const d = Math.hypot(playerPos.x - lift.x, playerPos.z - lift.z);
          if (d < minDist) minDist = d;
        }
        const half = lift.size * 0.54;
        for (const c of allObjects) {
          if (c.obj === heldObj) continue;
          const p = c.obj.position;
          const bottomY = p.y - c.halfSize;
          if (Math.abs(p.x - lift.x) <= half && Math.abs(p.z - lift.z) <= half && Math.abs(bottomY - prevTopY) <= 0.34) {
            p.y = newTopY + c.halfSize;
          }
        }
        // Carry player smoothly if standing on the lift
        if (Math.abs(playerPos.x - lift.x) <= half && Math.abs(playerPos.z - lift.z) <= half && Math.abs(playerPos.y - prevTopY) <= 0.38) {
          playerPos.y = newTopY;
        }
      }
    }
    this.audio?.setLiftMoving?.(anyMoving, minDist);
  }

  _updateDoors(dt) {
    for (const d of this.doors) {
      const target = d.open ? 1 : 0;
      d.openProgress = THREE.MathUtils.lerp(d.openProgress, target, Math.min(1, dt * 4.5));
      const slide = d.openProgress * (d.leafW * 0.92);
      if (d.axis === 'z') {
        d.leafL.position.z = -d.leafW * 0.5 - slide;
        d.leafR.position.z = d.leafW * 0.5 + slide;
      } else {
        d.leafL.position.x = -d.leafW * 0.5 - slide;
        d.leafR.position.x = d.leafW * 0.5 + slide;
      }
      if (d.defective && d.locked) {
        const fl = Math.sin(this.time * 18) > 0.2 ? 4.8 : 0.4;
        d.ledMat.color.setHex(0xff2218);
        d.ledMat.emissive.setHex(0xff1810);
        d.ledMat.emissiveIntensity = fl;
      } else if (d.locked) {
        d.ledMat.color.setHex(0xff9918);
        d.ledMat.emissive.setHex(0xff7700);
        d.ledMat.emissiveIntensity = 3.5;
      } else {
        d.ledMat.color.setHex(0x22ff66);
        d.ledMat.emissive.setHex(0x18ee55);
        d.ledMat.emissiveIntensity = 4.2;
      }
    }
  }

  _updateStaircase(dt) {
    this.staircase.extended = THREE.MathUtils.lerp(this.staircase.extended, this.staircase.targetExtended, Math.min(1, dt * 2.8));
    const e = this.staircase.extended;
    for (let i = 0; i < this.staircase.steps.length; i++) {
      const s = this.staircase.steps[i];
      const localE = THREE.MathUtils.clamp(e * 1.4 - i * 0.04, 0, 1);
      const z = THREE.MathUtils.lerp(s.hiddenZ, s.baseZ, localE);
      s.mesh.position.z = z;
      s.trim.position.z = z;
    }
  }

  _updatePressurePlates(dt, playerPos, gravGun = null) {
    const allObjects = [...this.cargoCubes, ...this.deflectorBoxes, ...this.prismCubes];
    const heldObj = gravGun?.heldEntry?.obj || null;
    for (const plate of this.pressurePlates) {
      let totalWeight = 0;
      for (const obj of allObjects) {
        // NEVER count an object currently held/hovering in mid-air by the GravGun!
        if (obj.obj === heldObj) continue;
        const p = obj.obj.position;
        const bottomY = p.y - obj.halfSize;
        // Must actually be resting on top of the pressure plate (works on both ground floor & upper galleries!)
        if (Math.hypot(p.x - plate.x, p.z - plate.z) <= plate.radius && Math.abs(bottomY - plate.yBase) <= 0.28) {
          totalWeight += obj.weight;
        }
      }
      if (Math.hypot(playerPos.x - plate.x, playerPos.z - plate.z) <= plate.radius && Math.abs(playerPos.y - plate.yBase) <= 0.30) {
        totalWeight += 78;
      }

      const nowPressed = totalWeight >= plate.minWeight;
      if (nowPressed !== plate.pressed) {
        plate.pressed = nowPressed;
        plate.onChange?.(nowPressed);
      }

      const targetY = plate.pressed ? (plate.baseY - 0.032) : plate.baseY;
      plate.plateMesh.position.y = THREE.MathUtils.lerp(plate.plateMesh.position.y, targetY, Math.min(1, dt * 10));
      const hex = plate.pressed ? 0x22ff77 : 0x58d4ff;
      plate.ledMat.color.setHex(hex);
      plate.ledMat.emissive.setHex(hex);
      if (plate.padTopMat) plate.padTopMat.emissive.setHex(hex);
      plate.cableMat.color.setHex(hex);
      plate.cableMat.emissive.setHex(hex);
    }
  }

  _positionCylinder(grp, start, end) {
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    if (len < 0.01) {
      grp.visible = false;
      return;
    }
    grp.visible = true;
    grp.position.copy(start).addScaledVector(dir, 0.5);
    grp.scale.set(1, len, 1);
    grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }

  _updateLaserBarriers(dt, playerPos) {
    void dt;
    const pCenter = new THREE.Vector3(playerPos.x, playerPos.y + 0.9, playerPos.z);

    for (const lb of this.laserBarriers) {
      let closestHitT = lb.maxLen;
      let hitBox = null;
      for (const box of this.deflectorBoxes) {
        const bp = box.obj.position;
        const relX = bp.x - lb.origin.x;
        const relZ = bp.z - lb.origin.z;
        const t = relX * lb.dir.x + relZ * lb.dir.z;
        if (t > 0.2 && t < closestHitT) {
          const perp = Math.abs(relX * (-lb.dir.z) + relZ * lb.dir.x);
          if (perp <= box.halfSize + 0.16 && bp.y <= S4_FLOOR_Y + 2.0) {
            closestHitT = Math.max(0.2, t - box.halfSize);
            hitBox = box;
          }
        }
      }

      for (const b of lb.beams) {
        const start = new THREE.Vector3(lb.origin.x, lb.origin.y + b.h, lb.origin.z);
        const end = start.clone().addScaledVector(lb.dir, closestHitT);
        this._positionCylinder(b.mainGrp, start, end);

        if (hitBox) {
          // Raycast redirected laser beam ALL THE WAY to the nearest wall (never stops halfway!)
          const defDist = this._castLaserToWall(end.x, end.y, end.z, lb.deflectDir.x, lb.deflectDir.z, 40.0);
          const defEnd = end.clone().addScaledVector(lb.deflectDir, defDist);
          this._positionCylinder(b.defGrp, end, defEnd);
        } else {
          b.defGrp.visible = false;
        }

        const relX = pCenter.x - start.x;
        const relZ = pCenter.z - start.z;
        const t = relX * lb.dir.x + relZ * lb.dir.z;
        if (t >= 0 && t <= closestHitT) {
          const perp = Math.abs(relX * (-lb.dir.z) + relZ * lb.dir.x);
          const dy = Math.abs(pCenter.y - start.y);
          if (perp < 0.34 && dy < 0.82) {
            this.onPlayerKilled?.('LASERSCHRANKE — TÖDLICHER TREFFER!');
            return;
          }
        }
      }
    }
  }

  _updateEnergyBarriers(dt, playerPos) {
    for (const b of this.energyBarriers) {
      b.mesh.visible = b.active;
      if (!b.active) continue;
      const baseOp = b.type === 'orange' ? 0.34 : 0.28;
      b.mesh.material.opacity = baseOp + Math.sin(this.time * 5.2 + b.x) * 0.05;

      if (b.type === 'orange') {
        const hw = b.width * 0.5;
        const hit = b.axis === 'z'
          ? (Math.abs(playerPos.x - b.x) < 0.38 && Math.abs(playerPos.z - b.z) < hw)
          : (Math.abs(playerPos.z - b.z) < 0.38 && Math.abs(playerPos.x - b.x) < hw);
        if (hit && playerPos.y + 1.6 > b.yBase && playerPos.y < b.yBase + b.height) {
          this.onPlayerKilled?.('ORANGES KRAFTFELD — LEBENSGEFAHR! (NUR OBJEKTE PASSIERBAR)');
          return;
        }
      }
    }
  }

  _updatePrismPuzzle(dt, gravGun) {
    void gravGun;
    for (const pp of this.prismPuzzles) {
      let curOrigin = pp.emitterPos.clone();
      let curDir = pp.emitterDir.clone().normalize();
      let hitReceiver = false;

      for (const bm of pp.beamMeshes) bm.visible = false;
      if (pp.impactMesh) pp.impactMesh.visible = false;

      const usedCubes = new Set();

      for (let bounce = 0; bounce < 4; bounce++) {
        // Raycast all the way to the nearest solid wall (up to 60m -> NEVER stops halfway!)
        let bestT = this._castLaserToWall(curOrigin.x, curOrigin.y, curOrigin.z, curDir.x, curDir.z, 60.0);
        let hitType = 'wall';
        let hitCube = null;

        // Check Prism Cubes at matching vertical level
        for (const cube of this.prismCubes) {
          if (usedCubes.has(cube)) continue;
          const cp = cube.obj.position;
          if (Math.abs(cp.y - curOrigin.y) > 0.95) continue;
          const hs = cube.halfSize + 0.14;
          const t = this._rayAABB2D(curOrigin.x, curOrigin.z, curDir.x, curDir.z, cp.x - hs, cp.x + hs, cp.z - hs, cp.z + hs);
          if (t !== null && t > 0.12 && t < bestT) {
            bestT = t;
            hitType = 'prism';
            hitCube = cube;
          }
        }

        // Check Laser Receiver at matching vertical level
        const rPos = pp.receiverPos;
        if (Math.abs(rPos.y - curOrigin.y) <= 1.25) {
          const tRec = this._rayAABB2D(
            curOrigin.x, curOrigin.z, curDir.x, curDir.z,
            rPos.x - pp.receiverRadius, rPos.x + pp.receiverRadius,
            rPos.z - pp.receiverRadius, rPos.z + pp.receiverRadius
          );
          if (tRec !== null && tRec > 0.12 && tRec < bestT) {
            bestT = tRec;
            hitType = 'receiver';
          }
        }

        const hitPt = curOrigin.clone().addScaledVector(curDir, bestT);
        if (hitType === 'prism' && hitCube) {
          hitPt.set(hitCube.obj.position.x, curOrigin.y, hitCube.obj.position.z);
        }

        this._positionCylinder(pp.beamMeshes[bounce], curOrigin, hitPt);

        if (hitType === 'prism' && hitCube) {
          usedCubes.add(hitCube);
          const nextDir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), hitCube.obj.rotation.y).normalize();
          curOrigin = hitPt.clone();
          curDir = nextDir;
        } else if (hitType === 'receiver') {
          hitReceiver = true;
          if (pp.impactMesh) {
            pp.impactMesh.position.copy(hitPt);
            pp.impactMesh.visible = true;
          }
          break;
        } else {
          if (pp.impactMesh) {
            pp.impactMesh.position.copy(hitPt);
            pp.impactMesh.visible = true;
          }
          break;
        }
      }

      if (hitReceiver) {
        pp.charge = Math.min(1, pp.charge + dt * 1.6);
        if (pp.charge >= 1 && !pp.solved) {
          pp.solved = true;
          if (pp.onSolved) {
            pp.onSolved();
          } else {
            const d12 = this.doors.find((d) => d.id === 'Door_Lab_1_to_2');
            if (d12) { d12.locked = false; d12.open = true; }
            this.audio?.playClosedDoorOpened?.();
            this.ui?.showToast('TESTKAMMER 1 GELÖST — SCHLEUSE ZU TESTKAMMER 2 GEÖFFNET!');
          }
        }
      } else if (!pp.solved) {
        pp.charge = Math.max(0, pp.charge - dt * 1.2);
      }

      if (pp.receiverLedMat) {
        const hex = (pp.solved || hitReceiver) ? 0x22ff77 : 0xff3322;
        pp.receiverLedMat.color.setHex(hex);
        pp.receiverLedMat.emissive.setHex(hex);
      }
    }
  }

  _rayAABB2D(ox, oz, dx, dz, minX, maxX, minZ, maxZ) {
    let tmin = -1e9;
    let tmax = 1e9;
    if (Math.abs(dx) > 1e-6) {
      const tx1 = (minX - ox) / dx;
      const tx2 = (maxX - ox) / dx;
      tmin = Math.max(tmin, Math.min(tx1, tx2));
      tmax = Math.min(tmax, Math.max(tx1, tx2));
    } else if (ox < minX || ox > maxX) {
      return null;
    }
    if (Math.abs(dz) > 1e-6) {
      const tz1 = (minZ - oz) / dz;
      const tz2 = (maxZ - oz) / dz;
      tmin = Math.max(tmin, Math.min(tz1, tz2));
      tmax = Math.min(tmax, Math.max(tz1, tz2));
    } else if (oz < minZ || oz > maxZ) {
      return null;
    }
    if (tmax < Math.max(0, tmin)) return null;
    return tmin >= 0 ? tmin : tmax;
  }

  getSaveData() {
    return {
      doors: this.doors.map((d) => ({ id: d.id, locked: d.locked, open: d.open, defective: d.defective })),
      hackedTerminals: this.touchTerminals.filter((t) => t.hacked).map((t) => t.id),
      prismSolved: this.prismPuzzle.solved,
      solvedPrisms: this.prismPuzzles.filter((p) => p.solved).map((p) => p.id),
      cubes: [...this.cargoCubes, ...this.deflectorBoxes, ...this.prismCubes].map((c) => ({
        name: c.name, x: c.obj.position.x, y: c.obj.position.y, z: c.obj.position.z, ry: c.obj.rotation.y,
      })),
    };
  }

  applySaveData(data) {
    if (!data) return;
    if (Array.isArray(data.doors)) {
      for (const sd of data.doors) {
        const d = this.doors.find((x) => x.id === sd.id);
        if (d) {
          d.locked = !!sd.locked;
          d.open = !!sd.open;
          d.defective = !!sd.defective;
          d.openProgress = d.open ? 1 : 0;
        }
      }
    }
    if (Array.isArray(data.hackedTerminals)) {
      for (const id of data.hackedTerminals) {
        const t = this.touchTerminals.find((x) => x.id === id);
        if (t) t.hacked = true;
      }
    }
    if (Array.isArray(data.solvedPrisms)) {
      for (const pid of data.solvedPrisms) {
        const pp = this.prismPuzzles.find((x) => x.id === pid);
        if (pp) { pp.solved = true; pp.charge = 1; }
      }
      if (data.solvedPrisms.includes('PrismPuzzle_Lab4')) {
        const fb = this.energyBarriers.find((b) => b.id === 'Barrier_Final_Lab');
        if (fb) fb.active = false;
      }
    } else if (data.prismSolved) {
      this.prismPuzzle.solved = true;
      this.prismPuzzle.charge = 1;
    }
    if (Array.isArray(data.cubes)) {
      const all = [...this.cargoCubes, ...this.deflectorBoxes, ...this.prismCubes];
      for (const sc of data.cubes) {
        const c = all.find((x) => x.name === sc.name);
        if (c) {
          c.obj.position.set(sc.x, sc.y, sc.z);
          c.obj.rotation.y = sc.ry || 0;
        }
      }
    }
  }
}
