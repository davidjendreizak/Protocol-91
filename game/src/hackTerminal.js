import * as THREE from 'three';
import {
  SCIFI_PALETTE,
  SCIFI_FONT,
  pathChamferRect,
  drawDiagHatch,
  drawCornerBrackets,
  drawCrosshair,
  drawDotMatrix,
  drawBarcode,
  drawSciFiOSFrame,
} from './graphics/scifiTheme.js';
import { t, onLangChange } from './i18n.js';

/**
 * Interactive Flat Wall-Mounted Touch-Terminal Hacker Minigame (Sector -4)
 * - Visually unified with the Main Computer OS in clean Swiss Neo-Industrial Sci-Fi style
 *   (Off-White / Matte Graphite / Industrial Yellow #f2be16 — zero orange!).
 * - Minigame: Frequency Signal-Lock Breach! Lock 3 (or 4) oscillating signal bars into their
 *   Industrial Yellow alignment zones via Left-Click or Spacebar to bypass defective doors!
 */
export class HackTerminalOS {
  constructor(audio, onUnlockDoor, onExit) {
    this.audio = audio;
    this.onUnlockDoor = onUnlockDoor;
    this.onExit = onExit;

    this.canvas = document.createElement('canvas');
    this.canvas.width = 768;
    this.canvas.height = 480;
    this.ctx = this.canvas.getContext('2d');
    {
      const origFillText = this.ctx.fillText.bind(this.ctx);
      this.ctx.fillText = (text, x, y, maxWidth) => origFillText(t(String(text)), x, y, maxWidth);
    }
    onLangChange(() => { this.needsRedraw = true; });

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;

    this.active = false;
    this.terminal = null;
    this.cursor = null; // { x, y } in canvas pixels
    this.time = 0;

    // Hacking minigame state
    this.bars = [];
    this.activeRow = 0;
    this.mistakes = 0;
    this.maxMistakes = 3;
    this.status = 'ready'; // 'ready' | 'playing' | 'error' | 'resetting' | 'success'
    this.feedbackTimer = 0;
    this.successTimer = 0;
    this.logs = [];
  }

  openForTerminal(term) {
    this.terminal = term;
    this.active = true;
    this.cursor = null;
    this.feedbackTimer = 0;
    this.successTimer = 0;

    // Bind live canvas texture calibrated cleanly below bloom threshold for razor-sharp readability!
    if (term.screenMesh?.material) {
      term.screenMesh.material.map = this.texture;
      term.screenMesh.material.emissiveMap = this.texture;
      term.screenMesh.material.emissive.setHex(0xd6dde4);
      term.screenMesh.material.emissiveIntensity = 0.72;
      term.screenMesh.material.color.setHex(0xd6dde4);
      term.screenMesh.material.needsUpdate = true;
    }

    if (term.hacked) {
      this.status = 'success';
      this.bars = [];
      this.logs = ['> STATUS: SICHERHEITSKNOTEN BEREITS ÜBERBRÜCKT', '> SCHLEUSE: ENTSICHERT'];
    } else {
      this._initPuzzle(term.difficulty || 1);
    }
    this._render();
  }

  _initPuzzle(difficulty) {
    const count = difficulty >= 2 ? 4 : 3;
    this.bars = [];
    for (let i = 0; i < count; i++) {
      const zoneW = difficulty >= 2 ? 0.16 - i * 0.012 : 0.20 - i * 0.015;
      const zoneX = 0.22 + Math.random() * (0.56 - zoneW);
      this.bars.push({
        pos: Math.random(),
        dir: Math.random() > 0.5 ? 1 : -1,
        speed: (difficulty >= 2 ? 0.85 : 0.68) + i * 0.22,
        zoneStart: zoneX,
        zoneEnd: zoneX + zoneW,
        locked: false,
      });
    }
    this.activeRow = 0;
    this.mistakes = 0;
    this.status = 'playing';
    this.logs = [
      `> VERBINDUNG HERGESTELLT: ${this.terminal?.title || 'NODE'}`,
      '> DEFEKTE TÜR-STEUERUNG ERKANNT — FREQUENZ-BYPASS ERFORDERLICH',
      '> [KLICK] ODER [LEERTASTE] IM GELBEN ZIELBEREICH (MAX. 3 FEHLER!)',
    ];
  }

  close() {
    this.active = false;
    this.cursor = null;
  }

  updateCursorUV(u, v) {
    this.cursor = {
      x: u * this.canvas.width,
      y: (1 - v) * this.canvas.height,
    };
  }

  clearCursor() {
    this.cursor = null;
  }

  handleClick() {
    if (!this.active) return;
    if (this.status === 'success') {
      this.onExit?.();
      return;
    }
    this._attemptLock();
  }

  handleKeyDown(e) {
    if (!this.active) return false;
    if (e.code === 'Space' || e.code === 'Enter') {
      if (this.status === 'success') {
        this.onExit?.();
      } else {
        this._attemptLock();
      }
      return true;
    }
    return false;
  }

  _attemptLock() {
    if (this.status !== 'playing') return;
    const bar = this.bars[this.activeRow];
    if (!bar) return;

    if (bar.pos >= bar.zoneStart - 0.018 && bar.pos <= bar.zoneEnd + 0.018) {
      bar.locked = true;
      this.audio?.playComputerClick();
      this.logs.push(`> KANAL 0${this.activeRow + 1} SYNCHRONISIERT [OK]`);
      this.activeRow++;
      if (this.activeRow >= this.bars.length) {
        this.status = 'success';
        this.successTimer = 1.15;
        this.logs.push('> ZUGRIFF GEWÄHRT — TÜR-RELAI ÜBERBRÜCKT!');
        this.onUnlockDoor?.(this.terminal.doorId, this.terminal.id);
      }
    } else {
      this.mistakes++;
      this.audio?.playComputerAlert?.(false);
      if (this.mistakes >= this.maxMistakes) {
        this.status = 'resetting';
        this.feedbackTimer = 1.05;
        this.logs.push('> 3 FEHLVERSUCHE! SICHERHEITS-RESET — NEUSTART VON VORNE!');
      } else {
        this.status = 'error';
        this.feedbackTimer = 0.42;
        this.logs.push(`> FEHLER (${this.mistakes}/${this.maxMistakes}) — FREQUENZ VERFEHLT!`);
      }
    }
    if (this.logs.length > 5) this.logs.shift();
  }

  tick(dt) {
    if (!this.active) return;
    this.time += dt;

    if (this.status === 'resetting') {
      this.feedbackTimer -= dt;
      if (this.feedbackTimer <= 0) {
        this._initPuzzle(this.terminal?.difficulty || 1);
      }
    } else if (this.status === 'error') {
      this.feedbackTimer -= dt;
      if (this.feedbackTimer <= 0) {
        this.status = 'playing';
      }
    } else if (this.status === 'playing') {
      const bar = this.bars[this.activeRow];
      if (bar && !bar.locked) {
        bar.pos += bar.dir * bar.speed * dt;
        if (bar.pos >= 1) {
          bar.pos = 1;
          bar.dir = -1;
        } else if (bar.pos <= 0) {
          bar.pos = 0;
          bar.dir = 1;
        }
      }
    } else if (this.status === 'success' && this.successTimer > 0) {
      this.successTimer -= dt;
      if (this.successTimer <= 0) {
        this.onExit?.();
      }
    }

    this._render();
  }

  _render() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const P = SCIFI_PALETTE;

    const isErr = this.status === 'error' || this.status === 'resetting';
    const isOk = this.status === 'success';
    const accent = isErr ? P.err : (isOk ? P.ok : P.yellow);

    // 1. Unified Swiss Sci-Fi OS Frame (exact match with Start-Room Computer OS!)
    drawSciFiOSFrame(ctx, w, h, {
      sectorTag: 'S04 // BYPASS',
      indexTag: '[ SEC-04 ]',
      accentColor: accent,
      errorTint: isErr,
      successTint: isOk,
    });

    // 2. Top Header Bar
    pathChamferRect(ctx, 32, 34, 386, 36, 9, { tl: false, tr: true, br: false, bl: true });
    ctx.fillStyle = P.ink;
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(32, 34, 7, 36);
    ctx.fillStyle = '#f4f7fa';
    ctx.font = `700 16px ${SCIFI_FONT.display}`;
    ctx.textAlign = 'left';
    ctx.fillText(`//  P91 TERMINAL  ·  ${this.terminal?.title || 'BYPASS'}`, 48, 58);

    // Right Mistakes & ESC status pill
    pathChamferRect(ctx, w - 246, 36, 214, 32, 7, { tl: true, tr: false, br: true, bl: false });
    ctx.fillStyle = this.mistakes >= 2 ? P.err : P.panelBg;
    ctx.fill();
    ctx.strokeStyle = this.mistakes >= 2 ? P.err : P.ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = this.mistakes >= 2 ? '#ffffff' : P.ink;
    ctx.font = `700 13px ${SCIFI_FONT.mono}`;
    ctx.textAlign = 'center';
    ctx.fillText(`FEHLER: ${this.mistakes}/${this.maxMistakes}  |  [ESC]`, w - 139, 57);
    ctx.textAlign = 'left';

    ctx.strokeStyle = P.hairline;
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(32, 80); ctx.lineTo(w - 32, 80); ctx.stroke();

    // 3. Center Panel: Success Banner OR Oscillating Signal-Lock Bars
    if (isOk) {
      const cx = 56, cy = 104, cw = w - 112, ch = 236;
      pathChamferRect(ctx, cx, cy, cw, ch, 14, { tl: false, tr: true, br: false, bl: true });
      ctx.fillStyle = P.panelBg;
      ctx.fill();
      ctx.strokeStyle = P.ok;
      ctx.lineWidth = 2;
      ctx.stroke();
      drawCornerBrackets(ctx, cx + 12, cy + 12, cw - 24, ch - 24, 12, P.ok, 2);
      drawDiagHatch(ctx, cx + 22, cy + 20, cw - 44, 14, 'rgba(20, 154, 78, 0.22)', 10, 4);

      pathChamferRect(ctx, w / 2 - 190, cy + 56, 380, 62, 10, { tl: false, tr: true, br: false, bl: true });
      ctx.fillStyle = P.ink;
      ctx.fill();
      ctx.fillStyle = P.ok;
      ctx.fillRect(w / 2 - 190, cy + 56, 9, 62);
      ctx.fillStyle = '#f4f7fa';
      ctx.font = `700 32px ${SCIFI_FONT.display}`;
      ctx.textAlign = 'center';
      ctx.fillText('ZUGRIFF GEWÄHRT', w / 2 + 4, cy + 98);

      ctx.fillStyle = P.inkSoft;
      ctx.font = `700 15px ${SCIFI_FONT.mono}`;
      ctx.fillText('TÜR-VERRIEGELUNG ÜBERBRÜCKT // SCHLEUSE ÖFFNET', w / 2, cy + 154);

      drawBarcode(ctx, w / 2 - 90, cy + 178, 180, 26, 4091, P.ink);
      ctx.textAlign = 'left';
    } else {
      const startY = 98;
      const rowH = this.bars.length === 4 ? 52 : 64;
      const barX = 122;
      const barW = w - 192;

      drawCrosshair(ctx, 42, startY - 6, 4, P.muted);
      drawCrosshair(ctx, w - 42, startY - 6, 4, P.muted);

      for (let i = 0; i < this.bars.length; i++) {
        const b = this.bars[i];
        const y = startY + i * rowH;
        const isCurrent = i === this.activeRow;

        // Channel label pill
        pathChamferRect(ctx, 36, y + 4, 74, 30, 6, { tl: false, tr: true, br: false, bl: false });
        ctx.fillStyle = b.locked ? P.ok : (isCurrent ? P.yellow : P.ink);
        ctx.fill();
        ctx.fillStyle = b.locked ? '#ffffff' : (isCurrent ? P.ink : '#cbd5e1');
        ctx.font = `700 14px ${SCIFI_FONT.mono}`;
        ctx.textAlign = 'center';
        ctx.fillText(`CH-0${i + 1}`, 73, y + 24);
        ctx.textAlign = 'left';

        // Track background (crisp matte graphite)
        ctx.fillStyle = P.ink;
        ctx.fillRect(barX, y + 4, barW, 30);
        ctx.strokeStyle = isCurrent ? P.ink : P.hairline;
        ctx.lineWidth = isCurrent ? 2 : 1.2;
        ctx.strokeRect(barX, y + 4, barW, 30);

        // Target alignment zone (bright Industrial Yellow or locked Emerald!)
        const zx = barX + b.zoneStart * barW;
        const zw = (b.zoneEnd - b.zoneStart) * barW;
        ctx.fillStyle = b.locked ? P.ok : P.yellow;
        ctx.fillRect(zx, y + 4, zw, 30);
        drawDiagHatch(ctx, zx, y + 4, zw, 30, 'rgba(20, 25, 32, 0.18)', 8, 2.5);
        ctx.strokeStyle = b.locked ? '#d8f4e4' : '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(zx, y + 4, zw, 30);

        // Moving signal cursor needle (sharp white/dark indicator)
        const nx = barX + b.pos * barW;
        const inZone = b.pos >= b.zoneStart && b.pos <= b.zoneEnd;
        ctx.fillStyle = b.locked ? '#ffffff' : (inZone ? '#141920' : '#f4f7fa');
        ctx.fillRect(nx - 5, y, 10, 38);
        ctx.strokeStyle = b.locked ? P.ok : (inZone ? P.yellowBright : P.err);
        ctx.lineWidth = 2;
        ctx.strokeRect(nx - 5, y, 10, 38);

        // Right diagonal status hatch block (Image 1 motif!)
        drawDiagHatch(ctx, barX + barW + 10, y + 6, 22, 26, b.locked ? P.ok : (isCurrent ? P.ink : '#9ba6b4'), 8, 3);
      }

      // Chamfered High-Contrast Action Button
      const btnW = 390, btnH = 40, btnX = w / 2 - btnW / 2, btnY = 312;
      pathChamferRect(ctx, btnX, btnY, btnW, btnH, 9, { tl: false, tr: true, br: false, bl: true });
      ctx.fillStyle = isErr ? P.err : P.ink;
      ctx.fill();
      ctx.fillStyle = isErr ? '#ffffff' : P.yellow;
      ctx.fillRect(btnX, btnY, 8, btnH);
      ctx.fillStyle = '#f4f7fa';
      ctx.font = `700 16px ${SCIFI_FONT.display}`;
      ctx.textAlign = 'center';
      ctx.fillText('[KLICK / LEERTASTE]  SIGNAL SPERREN  ▶', w / 2 + 4, btnY + 26);
      ctx.textAlign = 'left';
    }

    // 4. Bottom Swiss Technical Log Box
    pathChamferRect(ctx, 32, 366, w - 64, 78, 9, { tl: false, tr: false, br: true, bl: true });
    ctx.fillStyle = P.panelBg;
    ctx.fill();
    ctx.strokeStyle = P.hairline;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = P.ink;
    ctx.fillRect(32, 366, 6, 78);

    ctx.font = `600 12px ${SCIFI_FONT.mono}`;
    ctx.textAlign = 'left';
    const recent = this.logs.slice(-3);
    for (let i = 0; i < recent.length; i++) {
      const line = recent[i];
      ctx.fillStyle = line.includes('FEHLER') || line.includes('RESET')
        ? P.err
        : (line.includes('[OK]') || line.includes('GEWÄHRT') ? P.ok : P.inkSoft);
      ctx.fillText(line, 48, 388 + i * 21);
    }

    drawDotMatrix(ctx, w - 58, 376, 2, 2, 6, 1.5, P.muted);

    // 5. Crisp Swiss Reticle Cursor
    if (this.cursor) {
      ctx.strokeStyle = P.ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(this.cursor.x, this.cursor.y, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = P.yellow;
      ctx.beginPath();
      ctx.arc(this.cursor.x, this.cursor.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    this.texture.needsUpdate = true;
  }
}
