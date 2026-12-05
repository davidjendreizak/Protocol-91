import * as THREE from 'three';

/**
 * Shared Swiss Neo-Industrial Sci-Fi Graphic Design System for Protocol '91
 * Unified across Main Computer OS, Sector 4 Hack Terminals, Console Screens,
 * and every Sector/Airlock/Facility Sign in the bunker.
 *
 * Palette: Crisp cool off-white (#e8edf2), deep matte graphite (#141920),
 * technical slate hairlines (#8f9ba8), and signature Industrial Yellow (#f2be16 — NO orange!).
 */
export const SCIFI_PALETTE = {
  outerBg: '#161b22',
  outerHatch: '#202730',
  sheetBg: '#e9eef3',
  sheetBgAlt: '#dde4ec',
  panelBg: '#f6f8fb',
  panelInset: '#d8e0e9',
  ink: '#141920',
  inkSoft: '#2d3642',
  muted: '#697585',
  hairline: '#b4bfcc',
  yellow: '#f2be16',
  yellowBright: '#ffd224',
  yellowPale: '#fbf1c7',
  ok: '#149a4e',
  okSoft: '#d8f4e4',
  err: '#d92626',
  errSoft: '#fce0e0',
  cyan: '#0d94b8',
};

export const SCIFI_FONT = {
  display: '"Chakra Petch", "Rajdhani", "Inter", sans-serif',
  mono: '"JetBrains Mono", "Courier New", monospace',
  ui: '"Inter", "Chakra Petch", sans-serif',
};

/**
 * Draws a sharp 45°-chamfered rectangle path.
 * `corners` bitmask or object: { tl, tr, br, bl } (defaults to all true).
 */
export function pathChamferRect(ctx, x, y, w, h, cut = 12, corners = {}) {
  const tl = corners.tl === undefined ? cut : (corners.tl ? cut : 0);
  const tr = corners.tr === undefined ? cut : (corners.tr ? cut : 0);
  const br = corners.br === undefined ? cut : (corners.br ? cut : 0);
  const bl = corners.bl === undefined ? cut : (corners.bl ? cut : 0);
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  if (tr) ctx.lineTo(x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  if (br) ctx.lineTo(x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  if (bl) ctx.lineTo(x, y + h - bl);
  ctx.lineTo(x, y + tl);
  ctx.closePath();
}

/**
 * Draws crisp 45° diagonal technical hatch stripes inside a rectangular clip area.
 */
export function drawDiagHatch(ctx, x, y, w, h, color = SCIFI_PALETTE.ink, step = 12, barW = 4) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = color;
  const span = w + h + step * 2;
  for (let i = -h - step; i < span; i += step) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + h);
    ctx.lineTo(x + i + barW, y + h);
    ctx.lineTo(x + i + h + barW, y);
    ctx.lineTo(x + i + h, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws crisp L-shaped registration corner brackets around a rectangle.
 */
export function drawCornerBrackets(ctx, x, y, w, h, len = 12, color = SCIFI_PALETTE.ink, lw = 2) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  // TL
  ctx.moveTo(x, y + len); ctx.lineTo(x, y); ctx.lineTo(x + len, y);
  // TR
  ctx.moveTo(x + w - len, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + len);
  // BR
  ctx.moveTo(x + w, y + h - len); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - len, y + h);
  // BL
  ctx.moveTo(x + len, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - len);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a precision "+" technical crosshair mark.
 */
export function drawCrosshair(ctx, cx, cy, size = 5, color = SCIFI_PALETTE.ink, lw = 1.4) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.moveTo(cx - size, cy); ctx.lineTo(cx + size, cy);
  ctx.moveTo(cx, cy - size); ctx.lineTo(cx, cy + size);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a 2x2 or NxM micro-dot matrix mark.
 */
export function drawDotMatrix(ctx, x, y, cols = 2, rows = 2, gap = 6, r = 1.6, color = SCIFI_PALETTE.ink) {
  ctx.save();
  ctx.fillStyle = color;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillRect(x + col * gap, y + row * gap, r * 2, r * 2);
    }
  }
  ctx.restore();
}

/**
 * Draws a deterministic crisp industrial barcode.
 */
export function drawBarcode(ctx, x, y, w, h, seed = 9104, color = SCIFI_PALETTE.ink) {
  ctx.save();
  ctx.fillStyle = color;
  let s = seed >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  let cx = x;
  let i = 0;
  while (cx < x + w - 2) {
    const bw = i === 0 || cx > x + w - 10 ? 3 : (rnd() < 0.35 ? 4 : (rnd() < 0.65 ? 2 : 1.5));
    const gap = rnd() < 0.45 ? 2 : 3.5;
    if (cx + bw <= x + w) {
      ctx.fillRect(cx, y, bw, h);
    }
    cx += bw + gap;
    i++;
  }
  ctx.restore();
}

/**
 * Draws the signature Swiss Sci-Fi OS outer chassis & chamfered cool-white sheet
 * (dark diagonal-hatched outer bezel, angled white sheet, corner brackets, yellow side accents,
 * and technical routing hairlines — unified across Main OS & Sector 4 Terminals!).
 */
export function drawSciFiOSFrame(ctx, W, H, {
  sectorTag = 'S01',
  indexTag = '[ 01-04 ]',
  accentColor = SCIFI_PALETTE.yellow,
  errorTint = false,
  successTint = false,
} = {}) {
  // 1. Dark graphite outer frame with subtle diagonal technical hatch
  ctx.fillStyle = SCIFI_PALETTE.outerBg;
  ctx.fillRect(0, 0, W, H);
  drawDiagHatch(ctx, 0, 0, W, H, SCIFI_PALETTE.outerHatch, 14, 5);

  // 2. Main chamfered cool-white architectural sheet
  const m = Math.max(14, Math.round(W * 0.016));
  const sx = m;
  const sy = m;
  const sw = W - m * 2;
  const sh = H - m * 2;
  const cut = Math.max(16, Math.round(W * 0.022));

  const grad = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
  if (errorTint) {
    grad.addColorStop(0, '#f7e4e4');
    grad.addColorStop(1, '#edd2d2');
  } else if (successTint) {
    grad.addColorStop(0, '#e3f4ea');
    grad.addColorStop(1, '#d3ebd9');
  } else {
    grad.addColorStop(0, '#f3f6f9');
    grad.addColorStop(0.55, '#e9eef3');
    grad.addColorStop(1, '#dce3ec');
  }

  pathChamferRect(ctx, sx, sy, sw, sh, cut, { tl: false, tr: false, br: true, bl: true });
  ctx.fillStyle = grad;
  ctx.fill();

  // Subtle architectural hairline grid inside sheet
  ctx.save();
  pathChamferRect(ctx, sx, sy, sw, sh, cut, { tl: false, tr: false, br: true, bl: true });
  ctx.clip();
  ctx.strokeStyle = 'rgba(20, 25, 32, 0.042)';
  ctx.lineWidth = 1;
  const gStep = W > 900 ? 56 : 40;
  for (let gx = sx; gx < sx + sw; gx += gStep) {
    ctx.beginPath(); ctx.moveTo(gx, sy); ctx.lineTo(gx, sy + sh); ctx.stroke();
  }
  for (let gy = sy; gy < sy + sh; gy += gStep) {
    ctx.beginPath(); ctx.moveTo(sx, gy); ctx.lineTo(sx + sw, gy); ctx.stroke();
  }

  // Subtle top-left angled tech routing hairline (Image 1 signature detail!)
  ctx.strokeStyle = 'rgba(20, 25, 32, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sx, sy + 72);
  ctx.lineTo(sx + 135, sy + 72);
  ctx.lineTo(sx + 158, sy + 49);
  ctx.lineTo(sx + sw - 180, sy + 49);
  ctx.stroke();

  // Signature Industrial Yellow side accent tabs on left & right edges (Image 4 motif in YELLOW!)
  ctx.fillStyle = accentColor;
  // Left yellow chamfer tab
  ctx.beginPath();
  ctx.moveTo(sx, sy + sh * 0.34);
  ctx.lineTo(sx + 10, sy + sh * 0.34 + 10);
  ctx.lineTo(sx + 10, sy + sh * 0.54 - 10);
  ctx.lineTo(sx, sy + sh * 0.54);
  ctx.closePath();
  ctx.fill();
  // Right yellow chamfer tab
  ctx.beginPath();
  ctx.moveTo(sx + sw, sy + sh * 0.24);
  ctx.lineTo(sx + sw - 10, sy + sh * 0.24 + 10);
  ctx.lineTo(sx + sw - 10, sy + sh * 0.44 - 10);
  ctx.lineTo(sx + sw, sy + sh * 0.44);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // Crisp inner corner L-brackets
  drawCornerBrackets(ctx, sx + 14, sy + 14, sw - 28, sh - 28, 12, SCIFI_PALETTE.inkSoft, 2.2);

  // Small crisp dark & yellow index marks along outer bottom rail
  ctx.fillStyle = accentColor;
  ctx.fillRect(sx + 68, H - m + 3, 28, 6);
  ctx.fillStyle = '#e9eef3';
  ctx.fillRect(sx + 108, H - m + 3, 14, 6);

  // Top center registration code `[ 01-04 ]` & sector micro-badge
  ctx.fillStyle = SCIFI_PALETTE.ink;
  ctx.font = `700 ${W > 900 ? 12 : 10}px ${SCIFI_FONT.mono}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${indexTag}  //  ${sectorTag}`, W * 0.5, sy + 20);
  ctx.textAlign = 'left';

  return { sx, sy, sw, sh, m };
}

/**
 * Draws an Image-1 style high-contrast chamfered dark button (flips to Industrial Yellow on hover/active!).
 */
export function drawSciFiButton(ctx, x, y, w, h, {
  label = 'BUTTON',
  indexTag = '',
  subLabel = '',
  active = false,
  hover = false,
  danger = false,
  showHatch = false,
} = {}) {
  const cut = Math.min(11, h * 0.26);
  const bg = danger && active
    ? SCIFI_PALETTE.err
    : (active || hover ? SCIFI_PALETTE.yellow : SCIFI_PALETTE.ink);
  const fg = danger && active
    ? '#ffffff'
    : (active || hover ? SCIFI_PALETTE.ink : '#f3f6fa');

  // Optional tiny index label above right edge (`001`, `002`...)
  if (indexTag) {
    ctx.fillStyle = SCIFI_PALETTE.muted;
    ctx.font = `700 10px ${SCIFI_FONT.mono}`;
    ctx.textAlign = 'right';
    ctx.fillText(indexTag, x + w - 4, y - 5);
    ctx.textAlign = 'left';
  }

  pathChamferRect(ctx, x, y, w, h, cut, { tl: false, tr: true, br: true, bl: false });
  ctx.fillStyle = bg;
  ctx.fill();

  if (hover && !active) {
    ctx.strokeStyle = SCIFI_PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Left vertical accent pip inside dark buttons
  if (!active && !hover) {
    ctx.fillStyle = danger ? SCIFI_PALETTE.err : SCIFI_PALETTE.yellow;
    ctx.fillRect(x, y, 5, h);
  }

  // Main label
  ctx.fillStyle = fg;
  ctx.font = `700 ${Math.round(Math.min(22, h * 0.44))}px ${SCIFI_FONT.display}`;
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 18, y + (subLabel ? h * 0.48 : h * 0.64));

  if (subLabel) {
    ctx.fillStyle = (active || hover) ? 'rgba(20, 25, 32, 0.78)' : 'rgba(225, 234, 244, 0.72)';
    ctx.font = `500 12px ${SCIFI_FONT.mono}`;
    ctx.fillText(subLabel, x + 18, y + h * 0.80);
  }

  // Right-pointing arrow triangle `▶`
  const ax = x + w - 18;
  const ay = y + h * 0.5;
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(ax - 6, ay - 6);
  ctx.lineTo(ax + 4, ay);
  ctx.lineTo(ax - 6, ay + 6);
  ctx.closePath();
  ctx.fill();

  // Optional bottom technical underline accent
  ctx.fillStyle = SCIFI_PALETTE.ink;
  ctx.fillRect(x, y + h + 4, w * 0.34, 2.5);
  ctx.fillStyle = SCIFI_PALETTE.hairline;
  ctx.fillRect(x + w * 0.34 + 6, y + h + 4, w * 0.66 - 6, 1.5);

  // Optional diagonal hatch badge to the right of button (Image 1 motif!)
  if (showHatch) {
    drawDiagHatch(ctx, x + w + 14, y + 3, 28, h - 6, active || hover ? SCIFI_PALETTE.ink : '#9ba6b4', 10, 4);
  }
}

/**
 * Draws the unified Swiss Sci-Fi Sector / Airlock / Facility Plaque onto a Canvas2D context
 * (Exact visual fusion of References 3, 5 & 6 — White/Light-Grey plate, Matte Charcoal blocks,
 * oversized stencil code, diagonal hatch stripes, barcode, and Industrial Yellow `#f2be16` accent!).
 */
export function drawSectorPlaque(ctx, W, H, {
  code = '001',
  title = 'AIRLOCK',
  subtext = 'SECTOR // PROTOCOL 91',
  gate = 'GATE Z1',
  badge = '01',
  status = 'ACTIVE',
  accentColor = SCIFI_PALETTE.yellow,
  statusColor = null,
} = {}) {
  // 1. Crisp off-white/light-grey architectural sign plate
  ctx.fillStyle = '#e6ebf0';
  ctx.fillRect(0, 0, W, H);

  // Subtle brushed horizontal micro-grain & corner frame
  ctx.strokeStyle = 'rgba(20, 25, 32, 0.14)';
  ctx.lineWidth = Math.max(2, Math.round(H * 0.014));
  ctx.strokeRect(4, 4, W - 8, H - 8);

  // Top signature Industrial Yellow stripe bar across upper right edge
  const barH = Math.max(8, Math.round(H * 0.065));
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, W, barH);
  // Dark corner notch on left of top bar
  ctx.fillStyle = SCIFI_PALETTE.ink;
  ctx.fillRect(0, 0, Math.round(W * 0.20), barH);

  // 2. Signature solid 45° left corner triangle (Reference 3!)
  const padX = Math.round(W * 0.032);
  const triW = Math.round(H * 0.66);
  const triTop = Math.round(H * 0.16);
  const triBot = Math.round(H * 0.72);
  ctx.fillStyle = SCIFI_PALETTE.ink;
  ctx.beginPath();
  ctx.moveTo(padX, triBot);
  ctx.lineTo(padX + triW, triTop);
  ctx.lineTo(padX + triW, triBot);
  ctx.closePath();
  ctx.fill();

  // Yellow chamfer highlight inside bottom-left triangle edge
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.moveTo(padX, triBot);
  ctx.lineTo(padX + Math.round(triW * 0.32), triBot);
  ctx.lineTo(padX + Math.round(triW * 0.32), triBot - Math.round((triBot - triTop) * 0.32));
  ctx.closePath();
  ctx.fill();

  // 3. Oversized bold stencil code (`004`, `S01`, `F-2`, `T-02`) right beside triangle (Reference 3!)
  const mainX = padX + triW + Math.round(W * 0.024);
  const codeY = Math.round(H * 0.36);
  ctx.fillStyle = SCIFI_PALETTE.ink;
  ctx.font = `700 ${Math.round(H * 0.25)}px ${SCIFI_FONT.display}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(code, mainX, codeY);

  // Micro dot matrix & registration crosshair top-right
  drawDotMatrix(ctx, W - padX - 24, Math.round(H * 0.16), 3, 2, 7, 2.2, SCIFI_PALETTE.ink);
  drawCrosshair(ctx, W - padX - 58, Math.round(H * 0.24), Math.round(H * 0.035), SCIFI_PALETTE.muted, 1.5);

  // Top-right industrial yellow status tag pill (`LOCKED`, `OPEN`, `ACTIVE`, `CAUTION`)
  const pillW = Math.round(W * 0.21);
  const pillH = Math.round(H * 0.14);
  const pillX = W - padX - pillW - 40;
  const pillY = Math.round(H * 0.16);
  pathChamferRect(ctx, pillX, pillY, pillW, pillH, Math.round(pillH * 0.28), { tl: false, tr: true, br: false, bl: true });
  ctx.fillStyle = statusColor || accentColor;
  ctx.fill();
  ctx.fillStyle = (statusColor && statusColor !== SCIFI_PALETTE.yellow && statusColor !== SCIFI_PALETTE.yellowBright)
    ? '#ffffff'
    : SCIFI_PALETTE.ink;
  ctx.font = `700 ${Math.round(H * 0.088)}px ${SCIFI_FONT.mono}`;
  ctx.textAlign = 'center';
  ctx.fillText(status, pillX + pillW * 0.5, pillY + pillH * 0.72);
  ctx.textAlign = 'left';

  // 4. High-contrast dark charcoal title bar (`AIRLOCK`, `SECTOR 4`, `TESTKAMMER 2`) + diagonal stripes (Reference 3!)
  const blockY = Math.round(H * 0.42);
  const blockH = Math.round(H * 0.30);
  const blockW = W - mainX - padX;
  const rightSegW = Math.round(blockW * 0.28);
  const leftSegW = blockW - rightSegW - 6;

  // Left dark title block
  pathChamferRect(ctx, mainX, blockY, leftSegW, blockH, Math.round(blockH * 0.22), { tl: false, tr: false, br: false, bl: true });
  ctx.fillStyle = SCIFI_PALETTE.ink;
  ctx.fill();

  // Auto-scale title font cleanly so long titles NEVER clip!
  let titleSize = Math.round(blockH * 0.62);
  ctx.font = `700 ${titleSize}px ${SCIFI_FONT.display}`;
  const maxTitleW = leftSegW - 28;
  while (ctx.measureText(title).width > maxTitleW && titleSize > 14) {
    titleSize -= 2;
    ctx.font = `700 ${titleSize}px ${SCIFI_FONT.display}`;
  }
  ctx.fillStyle = '#f4f7fa';
  ctx.fillText(title, mainX + 14, blockY + blockH * 0.72);

  // Right dark badge + diagonal stripes block (Reference 3: `03 /////`)
  const rx = mainX + leftSegW + 6;
  pathChamferRect(ctx, rx, blockY, rightSegW, blockH, Math.round(blockH * 0.28), { tl: false, tr: false, br: true, bl: false });
  ctx.fillStyle = SCIFI_PALETTE.ink;
  ctx.fill();

  ctx.fillStyle = accentColor;
  ctx.font = `700 ${Math.round(blockH * 0.58)}px ${SCIFI_FONT.display}`;
  ctx.fillText(badge, rx + 10, blockY + blockH * 0.70);

  const hatchX = rx + Math.round(rightSegW * 0.44);
  const hatchW = rightSegW - Math.round(rightSegW * 0.44) - 10;
  if (hatchW > 14) {
    drawDiagHatch(ctx, hatchX, blockY + Math.round(blockH * 0.28), hatchW, Math.round(blockH * 0.44), '#e9eef3', 10, 4);
  }

  // 5. Lower Swiss metadata bar: dark gate chip + crisp subtext + industrial barcode (References 3, 5 & 6!)
  const footY = Math.round(H * 0.78);
  const footH = Math.round(H * 0.14);
  const gateW = Math.round(W * 0.19);
  pathChamferRect(ctx, padX, footY, gateW, footH, Math.round(footH * 0.35), { tl: false, tr: false, br: true, bl: false });
  ctx.fillStyle = SCIFI_PALETTE.ink;
  ctx.fill();
  ctx.fillStyle = accentColor;
  ctx.fillRect(padX, footY, 6, footH);
  ctx.fillStyle = '#f4f7fa';
  ctx.font = `700 ${Math.round(H * 0.085)}px ${SCIFI_FONT.mono}`;
  ctx.fillText(gate, padX + 12, footY + footH * 0.74);

  // Subtext cleanly scaled
  const subX = padX + gateW + Math.round(W * 0.022);
  const barCodeW = Math.round(W * 0.18);
  const maxSubW = W - subX - barCodeW - padX * 1.6;
  let subSize = Math.round(H * 0.092);
  ctx.font = `600 ${subSize}px ${SCIFI_FONT.mono}`;
  while (ctx.measureText(subtext).width > maxSubW && subSize > 10) {
    subSize -= 1;
    ctx.font = `600 ${subSize}px ${SCIFI_FONT.mono}`;
  }
  ctx.fillStyle = SCIFI_PALETTE.inkSoft;
  ctx.fillText(subtext, subX, footY + footH * 0.74);

  // Crisp barcode bottom-right
  let seed = 91;
  for (let i = 0; i < title.length; i++) seed = (seed * 31 + title.charCodeAt(i)) >>> 0;
  drawBarcode(ctx, W - padX - barCodeW, footY, barCodeW, footH, seed, SCIFI_PALETTE.ink);

  // Bottom registration hairline
  ctx.strokeStyle = SCIFI_PALETTE.ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, H - 7);
  ctx.lineTo(padX + W * 0.44, H - 7);
  ctx.stroke();
}

/**
 * Helper to create a sharp sRGB CanvasTexture for a Sector Plaque.
 */
export function createSectorPlaqueTexture(w, h, opts) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  drawSectorPlaque(ctx, w, h, opts);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

let _sharedSignMats = null;
function getSharedSignFrameMats() {
  if (!_sharedSignMats) {
    _sharedSignMats = {
      backing: new THREE.MeshStandardMaterial({ color: 0x151a21, roughness: 0.56, metalness: 0.62 }),
      bezel: new THREE.MeshStandardMaterial({ color: 0x262e38, roughness: 0.42, metalness: 0.72 }),
      bolt: new THREE.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.28, metalness: 0.88 }),
      clamp: new THREE.MeshStandardMaterial({ color: 0x181e26, roughness: 0.50, metalness: 0.68 }),
    };
  }
  return _sharedSignMats;
}

/**
 * Wraps any sign face material inside a real 3D machined architectural metal wall-sign housing:
 * - Strictly non-overlapping recessed bezel frame (graphic plate recessed 1.8cm inside!)
 * - Slightly overhanging top visor hood bar
 * - 4 machined hex corner bolts + side wall-mount clamps
 * Local Z=0 sits flush against the wall; sign faces +Z.
 */
export function create3DWallSign(w, h, faceMat, { castShadow = false } = {}) {
  const grp = new THREE.Group();
  const mats = getSharedSignFrameMats();
  const rim = Math.max(0.018, Math.min(0.042, h * 0.075));
  const depth = Math.max(0.030, Math.min(0.048, h * 0.085));
  const backD = depth * 0.44;

  const addBox = (bw, bh, bd, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    grp.add(m);
    return m;
  };

  // 1. Solid dark backing plate flush against wall (z = 0 .. backD)
  addBox(w, h, backD, 0, 0, backD * 0.5, mats.backing);

  // 2. Recessed printed graphic plate cleanly proud of backing (no Z-fighting!)
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), faceMat);
  face.position.set(0, 0, backD + 0.0025);
  face.receiveShadow = true;
  grp.add(face);

  // 3. Strictly non-overlapping 3D outer metal bezel framing the recessed sign face
  // Top visor hood bar (slightly deeper so it catches subtle overhead highlights!)
  addBox(w + rim * 2, rim, depth + 0.006, 0, h * 0.5 + rim * 0.5, (depth + 0.006) * 0.5, mats.bezel);
  // Bottom bezel bar
  addBox(w + rim * 2, rim, depth, 0, -h * 0.5 - rim * 0.5, depth * 0.5, mats.bezel);
  // Left & Right bezel bars (fit strictly between top & bottom bars -> ZERO overlap!)
  addBox(rim, h, depth, -w * 0.5 - rim * 0.5, 0, depth * 0.5, mats.bezel);
  addBox(rim, h, depth, w * 0.5 + rim * 0.5, 0, depth * 0.5, mats.bezel);

  // 4. Side industrial mounting bracket ears anchoring the frame into the wall
  const earH = Math.min(h * 0.42, 0.14);
  const earW = rim * 0.65;
  addBox(earW, earH, depth * 0.58, -w * 0.5 - rim - earW * 0.5, 0, depth * 0.29, mats.clamp);
  addBox(earW, earH, depth * 0.58, w * 0.5 + rim + earW * 0.5, 0, depth * 0.29, mats.clamp);

  // 5. 4 Machined hex corner mounting bolts proud of bezel corners
  const boltR = rim * 0.28;
  const boltGeo = new THREE.CylinderGeometry(boltR, boltR, 0.008, 6);
  boltGeo.rotateX(Math.PI * 0.5);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const bolt = new THREE.Mesh(boltGeo, mats.bolt);
      bolt.position.set(
        sx * (w * 0.5 + rim * 0.5),
        sy * (h * 0.5 + rim * 0.5),
        (sy > 0 ? depth + 0.006 : depth) + 0.003
      );
      grp.add(bolt);
    }
  }

  return grp;
}
