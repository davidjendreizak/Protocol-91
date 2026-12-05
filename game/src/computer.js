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
  drawSciFiButton,
} from './graphics/scifiTheme.js';
import { t, onLangChange } from './i18n.js';

/**
 * Live 3D CRT Computer OS ("IBTE BUNKER-OS v3.4")
 * Renders at 1024x820 onto a live CanvasTexture mapped directly onto the 3D COMPUTER_SCREEN mesh!
 * Supports direct mouse hover, clicking tiles/buttons/tabs, scrolling, and live keyboard input
 * with mechanical Tek-2 typing sounds.
 * Apps: Mail, Datenbank, Dateien, System (controls REAL 3D bunker lighting, ventilation & radio!).
 */
export class BunkerComputerOS {
  constructor(audio, bunkerControls, onExit = null) {
    this.audio = audio;
    this.bunkerControls = bunkerControls; // { toggleCeilingLights, toggleWallLights, toggleWorkbenchLight, toggleEmergency, toggleVentilation, toggleRadio, getState }
    this.onExit = onExit;

    this.width = 1280;
    this.height = 720;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.ctx = this.canvas.getContext('2d');
    // All drawn text follows the selected language (German source strings are the keys)
    {
      const origFillText = this.ctx.fillText.bind(this.ctx);
      this.ctx.fillText = (text, x, y, maxWidth) => origFillText(t(String(text)), x, y, maxWidth);
    }
    onLangChange(() => { this.needsRedraw = true; });

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = true; // Standard Three.js PlaneGeometry UVs (v=1 top, v=0 bottom)!
    this.texture.anisotropy = 8;

    this.active = false;
    this.cursor = { x: 640, y: 360, inside: false };
    this.hitboxes = [];
    this.currentApp = 'desktop'; // 'desktop' | 'mail' | 'datenbank' | 'dateien' | 'system'

    // Mail state
    this.selectedMailId = 0;
    this.composingMail = false;
    this.composeDraft = '';
    this.mails = [
      {
        id: 0,
        from: 'Dr. Emily Hartwell <e.hartwell@veltrax-deepfield.com>',
        to: 'Team Counterweight',
        date: '03.11.2026 // 16:48',
        subject: 'Testprotokoll Counterweight – Lauf 14 erfolgreich',
        unread: true,
        body: [
          'Hallo zusammen,',
          '',
          'Lauf 14 war ein Durchbruch. Der GE-3 hat einen 800-kg-Stahlblock über neun Sekunden stabil auf 1,2 m angehoben, ohne Feldkollaps. Reichweite bei sauberer Sichtlinie: 40 m.',
          '',
          'Zwei Dinge bitte ich ernst zu nehmen. Das Kernmodul wird nach jedem Test getrennt vom Emitter eingelagert (Tresor 4, zwei Schlüssel). Und niemand testet nachts allein. Das Feld verhält sich bei Restladung unberechenbar.',
          '',
          'Danke für die gute Arbeit.',
          'Emily',
        ],
      },
      {
        id: 1,
        from: 'Dr. Daniel Reeves <d.reeves@veltrax-deepfield.com>',
        to: 'Dr. Emily Hartwell',
        date: '04.11.2026 // 08:15',
        subject: 'AW: Testprotokoll – Kühlung macht mir Sorgen',
        unread: true,
        body: [
          'Emily, die Ergebnisse sind großartig, aber die Kühlung hält im Dauerbetrieb nicht. Wir fahren am Limit, und wenn Orsolon wirklich Feldtests will, brauchen wir ein neues Kühlmodul. Ich habe das bei Whitmore schon zweimal angemerkt, Antwort: „Budget gedeckelt.“',
          '',
          'Ehrlich gesagt gefällt mir nicht, wohin das Projekt gerade läuft. Aus Forschung wird Lieferfrist.',
          '',
          'Daniel',
        ],
      },
      {
        id: 2,
        from: 'Marcus Doyle (Werkschutz) <m.doyle@veltrax-deepfield.com>',
        to: 'Dr. Emily Hartwell',
        date: '14.11.2026 // 07:02',
        subject: 'Inventurdifferenz Tresor 4',
        unread: true,
        body: [
          'Dr. Hartwell,',
          '',
          'bei der Frühinventur fehlt Transportkoffer B (GE-3 Emitter). Das Kernmodul liegt noch im Fach. Im Zugangsprotokoll steht der letzte Öffnungsvorgang 02:37 Uhr, Badge-ID nicht lesbar. Die Kamera auf Flur 3 hatte laut Log Wartungsfenster.',
          '',
          'Ich muss das melden. Bitte um Rücksprache bis 10 Uhr.',
          '',
          'M. Doyle',
        ],
      },
      {
        id: 3,
        from: 'Dr. Emily Hartwell <e.hartwell@veltrax-deepfield.com>',
        to: 'Marcus Doyle',
        date: '14.11.2026 // 07:40',
        subject: 'AW: Inventurdifferenz Tresor 4',
        unread: false,
        body: [
          'Marcus, bitte noch nichts nach oben geben. Wenn Whitmore davon erfährt, wird das Labor zugemacht und das ganze Team aufgelöst. Geben Sie mir bis morgen Abend, dann klären wir es intern.',
          '',
          'Die Kamera lief nicht zufällig im Wartungsfenster. Das fällt mir gerade erst auf.',
          '',
          'E.H.',
        ],
      },
      {
        id: 4,
        from: 'Dr. Daniel Reeves <d.reeves@veltrax-deepfield.com>',
        to: 'Dr. Emily Hartwell',
        date: '15.11.2026 // 22:19',
        subject: 'Wir müssen reden (nicht über Firmenmail)',
        unread: true,
        body: [
          'Emily, ich schreibe das hier trotzdem, weil mir die Nerven blank liegen. Ich habe in der Nacht auf den 14. jemanden aus dem Wartungsteam Ost am Tresorgang gesehen, mit einem Badge, das nicht seins war. Ich habe nichts gesagt, weil ich dachte, Northwall hätte das über Whitmore arrangiert.',
          '',
          'Wenn Northwall den Emitter hat, aber nicht das Kernmodul, ist das Ding ein teurer Briefbeschwerer. Das wissen die auch. Sie werden also zurückkommen.',
          '',
          'Daniel',
        ],
      },
      {
        id: 5,
        from: 'Alan Whitmore (Geschäftsleitung) <a.whitmore@veltrax-inc.com>',
        to: 'Dr. Emily Hartwell, Marcus Doyle',
        date: '17.11.2026 // 09:30',
        subject: 'STATUS GE-3 – Frist 72 Stunden',
        unread: true,
        body: [
          'Ich habe über die Kostenstelle von Orsolon erfahren, dass ein Prototyp außer Haus ist. Es wundert mich, dass ich das nicht von Ihnen höre.',
          '',
          'Sie haben 72 Stunden, das Gerät zurückzubringen. Danach wird die Angelegenheit an HKAS und den Sektor-Kommando-Sicherheitsdienst übergeben. Kein Wort mehr nach außen.',
          '',
          'A. Whitmore',
        ],
      },
      {
        id: 6,
        from: 'Dr. Daniel Reeves <d.reeves@veltrax-deepfield.com>',
        to: 'Dr. Emily Hartwell',
        date: '19.11.2026 // 03:51',
        subject: 'Ich habe es in Sicherheit gebracht',
        unread: true,
        body: [
          'Emily, ich habe den Emitter. Ich habe den Koffer gesichert, bevor Northwall ihn holen konnte, und ihn über meinen Kontakt im Wartungsteam nach Bunker 09 bringen lassen. Dort sucht niemand, und die Panzertür lässt sich nur von innen entriegeln.',
          '',
          'Die Zugangsdaten stehen auf einer gelben Haftnotiz. Der Plan dazu liegt verschlüsselt in den Dateien. Lass Whitmore glauben, ich sei abgehauen.',
          '',
          'Wenn die Lage so schlimm wird, wie die Messwerte aussehen, brauchen wir das Ding vielleicht noch. Gegen etwas anderes als Menschen.',
          '',
          'Daniel',
        ],
      },
    ];

    // Datenbank state
    this.dbSearch = '';
    this.dbSelectedIdx = 0;
    this.dbRecords = [
      { id: 'DB-001', cat: 'STRUKTUR', title: 'Bunker 09 — Bauplan & Panzerung', status: 'INTAKT', details: 'Betreiber: Veltrax Dynamics Inc. (Deepfield Research Lab). Stahlbeton-Schale 1,40 m Stärke. Drucktür Ostseite Typ V-12 mit 6-fach Radialverriegelung. Luftdichtheitsprüfung: 99,4%.' },
      { id: 'DB-002', cat: 'FINANZIERUNG', title: 'Projekt Counterweight // HKAS & Orsolon', status: 'VERTRAULICH', details: 'Finanzierung über Hallworth-Kane Aerospace Systems (HKAS) im Auftrag der Orsolon Defense Group. Konkurrent Northwall Kinetics Corp. als Sicherheitsrisiko Stufe ROT eingestuft.' },
      { id: 'DB-003', cat: 'VORRÄTE', title: 'Bestandsliste Küche & Lager', status: 'AUSREICHEND', details: 'Tomatensuppe (2x), Schweinefleisch & Bohnen (1x), Erbsen (1x), MRE-Notration (1x), Orangensaft (1x), Wasserflaschen (3x), Medical Kits (2x).' },
      { id: 'DB-004', cat: 'TECHNIK', title: 'HKAS Funk- & Code-Einheit', status: 'BEREIT', details: 'Militär-Transceiver Modell NF-34 (Hallworth-Kane Aerospace Systems) auf Ost-Konsole. Kurzwellenempfang aktivierbar über Funkgerät [E] oder System-Steuerung.' },
      { id: 'DB-005', cat: 'PERSONAL', title: 'Akte: Deepfield Research Lab', status: 'AKTIV', details: 'Projektleitung: Dr. Emily Hartwell (Veltrax Dynamics Inc.). Chefingenieur: Dr. Daniel Reeves. Werkschutz: Marcus Doyle. Geschäftsleitung: Alan Whitmore.' },
      { id: 'DB-006', cat: 'SICHERHEIT', title: 'Zugangscode-Hinweis', status: 'VERSCHLÜSSELT', details: '4-stelliger PIN für verschlüsselte Dateien wurde aus Sicherheitsgründen offline auf einem gelben Haftzettel im Hauptraum hinterlegt.' },
    ];

    // Dateien state
    this.selectedFileIdx = 0;
    this.pinInput = '';
    this.secretUnlocked = false;
    this.pinError = '';
    this.files = [
      {
        name: 'BUNKER_KARTE.txt',
        size: '4.2 KB',
        locked: false,
        content: [
          '=== GRUNDRISS BUNKER 09 // VELTRAX DYNAMICS INC. ===',
          '',
          '  +---[KÜCHE]---[SPIND]---[HKAS]---[VELTRAX PC]---+',
          '  |                                        [FUNK] |',
          '  | [ESSTISCH]                                    |',
          '  | [KÜHLSCHRANK]                     [PANZERTÜR] |',
          '  |                                               |',
          '  |                                        [BETT] |',
          '  | [REGAL L]        [WERKBANK]        [REGAL R]  |',
          '  +-----------------------------------------------+',
          '',
          'Alle kleinen Objekte können mit [E] gehoben & gedreht werden.',
        ],
      },
      {
        name: 'WARTUNGSLOG_26.log',
        size: '2.8 KB',
        locked: false,
        content: [
          '[04:12] HVAC-Hauptleitung Druck: 1014 hPa (OK)',
          '[06:30] Deckenleuchte #1 & #2 Spannung: 230V (OK)',
          '[09:15] Veltrax Deepfield: Wartungsdroide im Zwischengang gedockt',
          '[14:00] Werkbank-Schraubstock geölt & kalibriert',
          '[18:45] Ersatz-Energiezelle in Nordwest-Ecke deponiert',
          '[21:00] Alle Sensoren im grünen Bereich.',
        ],
      },
      {
        name: 'GEHEIM_42.enc',
        size: '12.6 KB',
        locked: true,
        content: [
          '>>> ENTSCHLÜSSELT: PROJEKT COUNTERWEIGHT // FREIGABE ALPHA <<<',
          '',
          'SICHERUNGSLAGER GE-3 EMITTER:',
          '  Standort: Bunker 09 // Deepfield Sub-Level -3',
          '  Auftraggeber: Orsolon Defense Group / HKAS',
          '  Warnung: Northwall Kinetics Corp. sucht das Kernmodul.',
          '',
          'NOTIZ VON DR. DANIEL REEVES:',
          '  "Wenn du das hier liest, funktioniert das Veltrax-Terminal',
          '   noch einwandfrei. Halte die Stellung, aktiviere den',
          '   Wartungsdroiden im Gang und sichere den GE-3 Emitter."',
        ],
      },
    ];

    this.needsRedraw = true;
    this.time = 0;
    this.redraw();
    // Redraw cleanly once web fonts (Chakra Petch / JetBrains Mono) finish loading!
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        this.needsRedraw = true;
        this.redraw();
      });
    }
  }

  setActive(isActive) {
    this.active = isActive;
    this.needsRedraw = true;
  }

  updateCursorUV(u, v) {
    // Standard Three.js PlaneGeometry UVs (flipY=true): u=0..1 left->right, v=1..0 top->bottom
    const x = Math.max(0, Math.min(this.width, u * this.width));
    const y = Math.max(0, Math.min(this.height, (1 - v) * this.height));
    const changed = Math.abs(x - this.cursor.x) > 0.5 || Math.abs(y - this.cursor.y) > 0.5 || !this.cursor.inside;
    this.cursor.x = x;
    this.cursor.y = y;
    this.cursor.inside = true;
    if (changed) this.needsRedraw = true;
  }

  clearCursor() {
    if (this.cursor.inside) {
      this.cursor.inside = false;
      this.needsRedraw = true;
    }
  }

  handleClick() {
    if (!this.active || !this.cursor.inside) return false;
    const { x, y } = this.cursor;
    for (let i = this.hitboxes.length - 1; i >= 0; i--) {
      const hb = this.hitboxes[i];
      if (x >= hb.x && x <= hb.x + hb.w && y >= hb.y && y <= hb.y + hb.h) {
        this.audio.playComputerClick();
        hb.onClick();
        this.needsRedraw = true;
        return true;
      }
    }
    return false;
  }

  handleKeyDown(e) {
    if (!this.active) return false;
    if (e.key === 'Escape') return false; // Let main.js exit computer

    // Play authentic Tek-2 mechanical typing sound!
    this.audio.playKeyClack();

    // Live typing in Mail reply
    if (this.currentApp === 'mail' && this.composingMail) {
      if (e.key === 'Backspace') {
        this.composeDraft = this.composeDraft.slice(0, -1);
      } else if (e.key === 'Enter') {
        this._sendReply();
      } else if (e.key.length === 1 && this.composeDraft.length < 72) {
        this.composeDraft += e.key;
      }
      this.needsRedraw = true;
      return true;
    }

    // Live search in Datenbank
    if (this.currentApp === 'datenbank') {
      if (e.key === 'Backspace') {
        this.dbSearch = this.dbSearch.slice(0, -1);
        this.dbSelectedIdx = 0;
      } else if (e.key.length === 1 && this.dbSearch.length < 28) {
        this.dbSearch += e.key;
        this.dbSelectedIdx = 0;
      }
      this.needsRedraw = true;
      return true;
    }

    // PIN entry in Dateien for GEHEIM_42.enc
    if (this.currentApp === 'dateien' && this.files[this.selectedFileIdx]?.locked && !this.secretUnlocked) {
      if (e.key === 'Backspace') {
        this.pinInput = this.pinInput.slice(0, -1);
        this.pinError = '';
      } else if (e.key === 'Enter') {
        this._checkPin();
      } else if (/^[0-9]$/.test(e.key) && this.pinInput.length < 4) {
        this.pinInput += e.key;
        this.pinError = '';
        if (this.pinInput.length === 4) this._checkPin();
      }
      this.needsRedraw = true;
      return true;
    }

    return true;
  }

  _sendReply() {
    if (!this.composeDraft.trim()) return;
    const mail = this.mails[this.selectedMailId];
    mail.body.push('', `> ANTWORT GESENDET: "${this.composeDraft.trim()}"`);
    this.composeDraft = '';
    this.composingMail = false;
    this.audio.playComputerAlert(true);
  }

  _checkPin() {
    if (this.pinInput === '4291') {
      this.secretUnlocked = true;
      this.pinError = '';
      this.audio.playComputerAlert(true);
    } else {
      this.pinError = 'FALSCHER CODE! Tipp: Gelbe Haftnotiz an der Wand im Hauptraum.';
      this.pinInput = '';
      this.audio.playComputerAlert(false);
    }
  }

  tick(dt) {
    this.time += dt;
    // Blink cursor / live clock update roughly every 0.4s or immediately when dirty
    if (this.needsRedraw || Math.floor((this.time - dt) * 2) !== Math.floor(this.time * 2)) {
      this.redraw();
      this.needsRedraw = false;
    }
  }

  _regHit(x, y, w, h, onClick) {
    this.hitboxes.push({ x, y, w, h, onClick });
  }

  _isHover(x, y, w, h) {
    return this.active && this.cursor.inside &&
      this.cursor.x >= x && this.cursor.x <= x + w &&
      this.cursor.y >= y && this.cursor.y <= y + h;
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  redraw() {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const P = SCIFI_PALETTE;
    this.hitboxes = [];

    const pageIndexMap = { desktop: '01/05', mail: '02/05', datenbank: '03/05', dateien: '04/05', system: '05/05' };
    const pageTag = pageIndexMap[this.currentApp] || '01/05';
    const st = this.bunkerControls.getState();

    // 1. Unified Swiss Neo-Industrial Sci-Fi Frame (White/Graphite/Industrial Yellow!)
    drawSciFiOSFrame(ctx, W, H, {
      sectorTag: 'S01 // START',
      indexTag: '[ 01-05 ]',
      accentColor: st.emergency ? P.err : P.yellow,
      errorTint: st.emergency,
    });

    // 2. Top Navigation Bar
    // Home / OS Brand chamfered badge
    const homeHover = this._isHover(44, 42, 238, 42);
    const homeActive = this.currentApp === 'desktop';
    pathChamferRect(ctx, 44, 42, 238, 42, 10, { tl: false, tr: true, br: false, bl: true });
    ctx.fillStyle = homeHover || homeActive ? P.yellow : P.ink;
    ctx.fill();
    ctx.fillStyle = homeHover || homeActive ? P.ink : '#f4f7fa';
    ctx.font = `700 18px ${SCIFI_FONT.display}`;
    ctx.fillText('//  PROTOCOL 91 OS', 62, 69);
    this._regHit(44, 42, 238, 42, () => { this.currentApp = 'desktop'; this.composingMail = false; });

    // Top Quick-Switch Module Tabs
    const navApps = [
      { id: 'mail', num: '01', label: 'MAIL' },
      { id: 'datenbank', num: '02', label: 'DATENBANK' },
      { id: 'dateien', num: '03', label: 'DATEIEN' },
      { id: 'system', num: '04', label: 'SYSTEM' },
    ];
    let nx = 304;
    for (const nav of navApps) {
      const nw = 152;
      const isCur = this.currentApp === nav.id;
      const isHov = this._isHover(nx, 46, nw, 36);
      pathChamferRect(ctx, nx, 46, nw, 36, 8, { tl: false, tr: true, br: false, bl: false });
      ctx.fillStyle = isCur ? P.yellow : (isHov ? P.ink : P.panelBg);
      ctx.fill();
      ctx.strokeStyle = isCur || isHov ? P.ink : P.hairline;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = isCur ? P.ink : (isHov ? P.yellow : P.muted);
      ctx.font = `700 11px ${SCIFI_FONT.mono}`;
      ctx.fillText(nav.num, nx + 12, 69);

      ctx.fillStyle = isCur ? P.ink : (isHov ? '#f4f7fa' : P.ink);
      ctx.font = `700 14px ${SCIFI_FONT.display}`;
      ctx.fillText(nav.label, nx + 36, 69);

      this._regHit(nx, 46, nw, 36, () => { this.currentApp = nav.id; this.composingMail = false; });
      nx += nw + 12;
    }

    // Live Digital Clock Badge top-right
    const now = new Date();
    const clk = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    pathChamferRect(ctx, W - 208, 46, 158, 36, 8, { tl: true, tr: false, br: true, bl: false });
    ctx.fillStyle = P.ink;
    ctx.fill();
    ctx.fillStyle = P.yellow;
    ctx.fillRect(W - 208, 46, 6, 36);
    ctx.fillStyle = '#f4f7fa';
    ctx.font = `700 16px ${SCIFI_FONT.mono}`;
    ctx.textAlign = 'center';
    ctx.fillText(clk, W - 126, 70);
    ctx.textAlign = 'left';

    // Horizontal hairline separator under header
    ctx.strokeStyle = P.hairline;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(44, 96); ctx.lineTo(W - 44, 96); ctx.stroke();

    // 3. Render Current Screen
    if (this.currentApp === 'desktop') this._drawDesktop(ctx, W, H, pageTag);
    else if (this.currentApp === 'mail') this._drawMail(ctx, W, H);
    else if (this.currentApp === 'datenbank') this._drawDatenbank(ctx, W, H);
    else if (this.currentApp === 'dateien') this._drawDateien(ctx, W, H);
    else if (this.currentApp === 'system') this._drawSystem(ctx, W, H);

    // 4. Clean Swiss Bottom Status Bar
    ctx.strokeStyle = P.hairline;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(44, H - 72); ctx.lineTo(W - 44, H - 72); ctx.stroke();

    // Left dark sector chip
    pathChamferRect(ctx, 44, H - 62, 134, 28, 7, { tl: false, tr: false, br: true, bl: false });
    ctx.fillStyle = P.ink;
    ctx.fill();
    ctx.fillStyle = P.yellow;
    ctx.fillRect(44, H - 62, 5, 28);
    ctx.fillStyle = '#f4f7fa';
    ctx.font = `700 12px ${SCIFI_FONT.mono}`;
    ctx.fillText('SECTOR / S01', 58, H - 44);

    ctx.fillStyle = P.inkSoft;
    ctx.font = `600 13px ${SCIFI_FONT.mono}`;
    ctx.fillText(
      `STROM: ${st.emergency ? 'NOTSTROM' : 'NORMAL 230V'}  ·  LÜFTUNG: ${st.ventilation ? 'AKTIV' : 'AUS'}  ·  FUNK: ${st.radio ? '142.85 MHZ' : 'STANDBY'}`,
      196,
      H - 44
    );

    // Page counter `\\ 01/05`
    ctx.fillStyle = P.muted;
    ctx.font = `700 14px ${SCIFI_FONT.display}`;
    ctx.textAlign = 'right';
    ctx.fillText(`\\  ${pageTag}`, W - 224, H - 43);
    ctx.textAlign = 'left';

    // Clean chamfered "← WEGGEHEN" exit button bottom-right
    const exW = 160, exH = 30, exX = W - exW - 44, exY = H - 63;
    const exHover = this._isHover(exX, exY, exW, exH);
    pathChamferRect(ctx, exX, exY, exW, exH, 8, { tl: true, tr: false, br: true, bl: false });
    ctx.fillStyle = exHover ? P.yellow : P.ink;
    ctx.fill();
    ctx.fillStyle = exHover ? P.ink : '#f4f7fa';
    ctx.font = `700 13px ${SCIFI_FONT.mono}`;
    ctx.textAlign = 'center';
    ctx.fillText('← WEGGEHEN', exX + exW * 0.5, exY + 20);
    ctx.textAlign = 'left';
    this.hitboxes.push({
      x: exX,
      y: exY,
      w: exW,
      h: exH,
      onClick: () => {
        if (this.onExit) this.onExit();
      },
    });

    // 5. Crisp High-Contrast Swiss Sci-Fi Pointer Cursor
    if (this.active && this.cursor.inside) {
      const cx = this.cursor.x;
      const cy = this.cursor.y;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 24);
      ctx.lineTo(6, 18);
      ctx.lineTo(12, 27);
      ctx.lineTo(16, 24);
      ctx.lineTo(10, 15);
      ctx.lineTo(18, 15);
      ctx.closePath();
      ctx.fillStyle = P.ink;
      ctx.fill();
      ctx.strokeStyle = P.yellow;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }

    this.texture.needsUpdate = true;
  }

  _drawDesktop(ctx, W, H, pageTag) {
    const P = SCIFI_PALETTE;

    // Left Section Header (`// S01 ↘` — Image 1 signature!)
    drawDotMatrix(ctx, 52, 114, 2, 2, 6, 1.8, P.ink);
    ctx.fillStyle = P.ink;
    ctx.font = `700 34px ${SCIFI_FONT.display}`;
    ctx.fillText('//  S01  ↘', 78, 144);

    // Small yellow status chip beside S01
    pathChamferRect(ctx, 272, 118, 132, 26, 6, { tl: false, tr: true, br: false, bl: true });
    ctx.fillStyle = P.yellow;
    ctx.fill();
    ctx.fillStyle = P.ink;
    ctx.font = `700 12px ${SCIFI_FONT.mono}`;
    ctx.textAlign = 'center';
    ctx.fillText('ONLINE // OK', 272 + 66, 136);
    ctx.textAlign = 'left';

    ctx.fillStyle = P.muted;
    ctx.font = `500 14px ${SCIFI_FONT.mono}`;
    ctx.fillText('ANLAGEN-MODULE  ·  WÄHLE EIN SYSTEM', 78, 168);

    const unreadCount = this.mails.filter((m) => m.unread).length;
    const buttons = [
      { id: 'mail', idx: '001', label: 'MAIL', sub: unreadCount > 0 ? `${unreadCount} UNGELESENE NACHRICHTEN` : 'POSTEINGANG AKTUELL' },
      { id: 'datenbank', idx: '002', label: 'DATENBANK', sub: `${this.dbRecords.length} ANLAGEN-DATENSÄTZE` },
      { id: 'dateien', idx: '003', label: 'DATEIEN', sub: this.secretUnlocked ? 'AKTEN ENTSCHLÜSSELT' : 'KARTEN, LOGS & PIN-AKTE' },
      { id: 'system', idx: '004', label: 'SYSTEM', sub: 'LICHT, NOTSTROM, LÜFTUNG & FUNK' },
    ];

    // Registration crosshairs framing the Image-1 vertical button stack
    const bx = 78;
    const bw = 468;
    const bh = 86;
    const gap = 24;
    let by = 198;

    drawCrosshair(ctx, bx - 22, by - 12, 5, P.inkSoft);
    drawCrosshair(ctx, bx + bw + 56, by - 12, 5, P.inkSoft);

    buttons.forEach((btn) => {
      const hover = this._isHover(bx, by, bw, bh);
      drawSciFiButton(ctx, bx, by, bw, bh, {
        label: btn.label,
        indexTag: btn.idx,
        subLabel: btn.sub,
        hover,
        showHatch: true,
      });
      drawCrosshair(ctx, bx - 22, by + bh + 12, 4.5, P.muted);
      drawCrosshair(ctx, bx + bw + 56, by + bh + 12, 4.5, P.muted);
      this._regHit(bx, by, bw, bh, () => {
        this.currentApp = btn.id;
      });
      by += bh + gap;
    });

    // Right-Side Clean Swiss Telemetry Panel (References 2, 5 & 6!)
    const px = 636, py = 114, pw = W - 686, ph = H - 204;
    pathChamferRect(ctx, px, py, pw, ph, 14, { tl: false, tr: true, br: false, bl: true });
    ctx.fillStyle = P.panelBg;
    ctx.fill();
    ctx.strokeStyle = P.hairline;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawCornerBrackets(ctx, px + 12, py + 12, pw - 24, ph - 24, 12, P.ink, 2);

    // Top diagonal technical hatch strip + yellow header pill inside Telemetry card
    drawDiagHatch(ctx, px + 24, py + 22, pw - 48, 16, 'rgba(20, 25, 32, 0.14)', 10, 4);
    pathChamferRect(ctx, px + 24, py + 48, 224, 28, 6, { tl: false, tr: true, br: false, bl: false });
    ctx.fillStyle = P.ink;
    ctx.fill();
    ctx.fillStyle = P.yellow;
    ctx.fillRect(px + 24, py + 48, 6, 28);
    ctx.fillStyle = '#f4f7fa';
    ctx.font = `700 13px ${SCIFI_FONT.mono}`;
    ctx.fillText('ANLAGEN-TELEMETRIE', px + 40, py + 67);

    // Oversized Swiss numeral + clean circular integrity gauge (Reference 2 & 6!)
    const gcx = px + 138;
    const gcy = py + 178;
    ctx.strokeStyle = P.panelInset;
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.arc(gcx, gcy, 68, 0, Math.PI * 2); ctx.stroke();

    ctx.strokeStyle = P.ink;
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.arc(gcx, gcy, 68, -Math.PI * 0.5, Math.PI * 0.92); ctx.stroke();

    ctx.strokeStyle = P.yellow;
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(gcx, gcy, 52, -Math.PI * 0.5, Math.PI * 0.92); ctx.stroke();

    ctx.fillStyle = P.ink;
    ctx.font = `700 32px ${SCIFI_FONT.display}`;
    ctx.textAlign = 'center';
    ctx.fillText('+94%', gcx, gcy + 10);
    ctx.textAlign = 'left';

    // Big Swiss status readout beside ring gauge
    const rx = px + 246;
    ctx.fillStyle = P.muted;
    ctx.font = `700 12px ${SCIFI_FONT.mono}`;
    ctx.fillText('SYSTEM-INTEGRITÄT', rx, py + 132);
    ctx.fillStyle = P.ink;
    ctx.font = `700 44px ${SCIFI_FONT.display}`;
    ctx.fillText('S-01', rx, py + 180);
    pathChamferRect(ctx, rx, py + 194, 150, 26, 6, { tl: false, tr: true, br: false, bl: false });
    ctx.fillStyle = P.yellow;
    ctx.fill();
    ctx.fillStyle = P.ink;
    ctx.font = `700 12px ${SCIFI_FONT.mono}`;
    ctx.fillText('STATUS // NOMINAL', rx + 12, py + 212);

    // Clean Swiss-grid telemetry rows
    const st = this.bunkerControls.getState();
    const rows = [
      ['01 // SEKTOR', 'SEKTOR 01 // START'],
      ['02 // ENERGIE', st.emergency ? 'NOTSTROM-ALARM' : 'STABIL 230V'],
      ['03 // LUFTFILTER', st.ventilation ? 'HEPA 84% AKTIV' : 'PAUSIERT'],
      ['04 // STRAHLUNG', '0.08 µSv/h [SAFE]'],
      ['05 // FUNK-BUS', st.radio ? '142.85 MHz ONLINE' : 'STANDBY'],
    ];
    let ry = py + 286;
    for (const [k, v] of rows) {
      ctx.fillStyle = P.muted;
      ctx.font = `600 13px ${SCIFI_FONT.mono}`;
      ctx.fillText(k, px + 28, ry);
      ctx.fillStyle = (k.includes('ENERGIE') && st.emergency) ? P.err : P.ink;
      ctx.font = `700 13px ${SCIFI_FONT.mono}`;
      ctx.textAlign = 'right';
      ctx.fillText(v, px + pw - 28, ry);
      ctx.textAlign = 'left';
      ctx.strokeStyle = 'rgba(20, 25, 32, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px + 28, ry + 11); ctx.lineTo(px + pw - 28, ry + 11); ctx.stroke();
      ry += 35;
    }

    // Industrial Barcode footer inside telemetry panel (Reference 5 & 6!)
    drawBarcode(ctx, px + 28, py + ph - 58, 196, 30, 9101, P.ink);
    ctx.fillStyle = P.muted;
    ctx.font = `600 11px ${SCIFI_FONT.mono}`;
    ctx.textAlign = 'right';
    ctx.fillText(`PROTO-91 // ${pageTag}`, px + pw - 28, py + ph - 36);
    ctx.textAlign = 'left';
  }

  _drawMail(ctx, W, H) {
    const P = SCIFI_PALETTE;
    const listX = 46, listY = 110, listW = 376, listH = H - 196;
    pathChamferRect(ctx, listX, listY, listW, listH, 12, { tl: false, tr: false, br: false, bl: true });
    ctx.fillStyle = P.panelBg;
    ctx.fill();
    ctx.strokeStyle = P.hairline;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = P.ink;
    ctx.fillRect(listX, listY, listW, 34);
    ctx.fillStyle = P.yellow;
    ctx.fillRect(listX, listY, 8, 34);
    ctx.fillStyle = '#f4f7fa';
    ctx.font = `700 14px ${SCIFI_FONT.display}`;
    ctx.fillText(`01 // POSTEINGANG (${this.mails.length})`, listX + 20, listY + 22);

    // Compact 7-row inbox layout so all 7 Veltrax / Counterweight mails fit cleanly with zero overflow!
    const rowH = 62;
    const rowGap = 6;
    let iy = listY + 42;
    this.mails.forEach((m, idx) => {
      const sel = idx === this.selectedMailId;
      const hov = this._isHover(listX + 10, iy, listW - 20, rowH);
      pathChamferRect(ctx, listX + 10, iy, listW - 20, rowH, 7, { tl: false, tr: true, br: false, bl: false });
      ctx.fillStyle = sel ? P.ink : (hov ? P.yellowPale : P.sheetBg);
      ctx.fill();
      ctx.strokeStyle = sel ? P.ink : P.hairline;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      if (sel || m.unread) {
        ctx.fillStyle = P.yellow;
        ctx.fillRect(listX + 10, iy, 6, rowH);
      }

      const senderShort = m.from.split('<')[0].trim();
      const senderClip = senderShort.length > 24 ? senderShort.slice(0, 23) + '…' : senderShort;
      ctx.fillStyle = sel ? '#f4f7fa' : P.ink;
      ctx.font = `700 13px ${SCIFI_FONT.display}`;
      ctx.fillText(senderClip, listX + 24, iy + 21);

      ctx.fillStyle = sel ? P.yellow : P.muted;
      ctx.font = `600 10px ${SCIFI_FONT.mono}`;
      ctx.textAlign = 'right';
      ctx.fillText(m.date.split('//')[0].trim(), listX + listW - 22, iy + 20);
      ctx.textAlign = 'left';

      ctx.fillStyle = sel ? '#d8e2ec' : P.inkSoft;
      ctx.font = `500 12px ${SCIFI_FONT.ui}`;
      const subj = m.subject.length > 38 ? m.subject.slice(0, 37) + '…' : m.subject;
      ctx.fillText(subj, listX + 24, iy + 45);

      this._regHit(listX + 10, iy, listW - 20, rowH, () => {
        this.selectedMailId = idx;
        m.unread = false;
        this.composingMail = false;
      });
      iy += rowH + rowGap;
    });

    const rx = 440, ry = 110, rw = W - 486, rh = H - 196;
    pathChamferRect(ctx, rx, ry, rw, rh, 14, { tl: false, tr: true, br: false, bl: false });
    ctx.fillStyle = P.panelBg;
    ctx.fill();
    ctx.strokeStyle = P.hairline;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawCornerBrackets(ctx, rx + 12, ry + 12, rw - 24, rh - 24, 10, P.inkSoft, 1.5);

    const mail = this.mails[this.selectedMailId] || this.mails[0];
    mail.unread = false;
    ctx.fillStyle = P.ink;
    ctx.font = `700 20px ${SCIFI_FONT.display}`;
    ctx.fillText(mail.subject, rx + 26, ry + 42);
    ctx.fillStyle = P.inkSoft;
    ctx.font = `600 12px ${SCIFI_FONT.mono}`;
    ctx.fillText(`VON:   ${mail.from}`, rx + 26, ry + 66);
    if (mail.to) {
      ctx.fillText(`AN:    ${mail.to}`, rx + 26, ry + 84);
    }
    ctx.fillStyle = P.muted;
    ctx.fillText(`DATUM: ${mail.date}`, rx + 26, ry + (mail.to ? 102 : 86));

    const divY = ry + (mail.to ? 114 : 100);
    ctx.strokeStyle = P.hairline;
    ctx.beginPath(); ctx.moveTo(rx + 26, divY); ctx.lineTo(rx + rw - 26, divY); ctx.stroke();

    // Auto-wrapped paragraph renderer so every email fits cleanly above the Reply button!
    ctx.fillStyle = P.ink;
    ctx.font = `500 14px ${SCIFI_FONT.ui}`;
    const maxBodyW = rw - 56;
    const lineH = 21;
    let by = divY + 24;
    const maxY = ry + rh - 76;
    for (const para of mail.body) {
      if (!para) {
        by += 11;
        continue;
      }
      const words = t(para).split(' ');
      let line = '';
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxBodyW && line) {
          if (by <= maxY) ctx.fillText(line, rx + 26, by);
          line = word;
          by += lineH;
        } else {
          line = test;
        }
      }
      if (line && by <= maxY) {
        ctx.fillText(line, rx + 26, by);
      }
      by += lineH;
    }

    const btnY = ry + rh - 60;
    if (!this.composingMail) {
      const hov = this._isHover(rx + 26, btnY, 224, 40);
      pathChamferRect(ctx, rx + 26, btnY, 224, 40, 8, { tl: false, tr: true, br: false, bl: true });
      ctx.fillStyle = hov ? P.yellow : P.ink;
      ctx.fill();
      ctx.fillStyle = hov ? P.ink : '#f4f7fa';
      ctx.font = `700 14px ${SCIFI_FONT.display}`;
      ctx.textAlign = 'center';
      ctx.fillText('ANTWORT TIPPEN  ▶', rx + 138, btnY + 25);
      ctx.textAlign = 'left';
      this._regHit(rx + 26, btnY, 224, 40, () => { this.composingMail = true; });
    } else {
      pathChamferRect(ctx, rx + 26, btnY - 4, rw - 174, 44, 8, { tl: false, tr: false, br: false, bl: true });
      ctx.fillStyle = P.sheetBg;
      ctx.fill();
      ctx.strokeStyle = P.ink;
      ctx.lineWidth = 2;
      ctx.stroke();
      const blink = Math.floor(this.time * 2) % 2 === 0 ? '_' : '';
      ctx.fillStyle = P.ink;
      ctx.font = `600 14px ${SCIFI_FONT.mono}`;
      ctx.fillText('> ' + this.composeDraft + blink, rx + 40, btnY + 23);

      const sHov = this._isHover(rx + rw - 134, btnY - 4, 106, 44);
      pathChamferRect(ctx, rx + rw - 134, btnY - 4, 106, 44, 8, { tl: false, tr: true, br: false, bl: false });
      ctx.fillStyle = sHov ? P.yellow : P.ink;
      ctx.fill();
      ctx.fillStyle = sHov ? P.ink : '#f4f7fa';
      ctx.font = `700 14px ${SCIFI_FONT.display}`;
      ctx.textAlign = 'center';
      ctx.fillText('SENDEN', rx + rw - 81, btnY + 23);
      ctx.textAlign = 'left';
      this._regHit(rx + rw - 134, btnY - 4, 106, 44, () => this._sendReply());
    }
  }

  _drawDatenbank(ctx, W, H) {
    const P = SCIFI_PALETTE;
    const sx = 46, sy = 110, sw = W - 92;
    pathChamferRect(ctx, sx, sy, sw, 46, 8, { tl: false, tr: true, br: false, bl: true });
    ctx.fillStyle = P.panelBg;
    ctx.fill();
    ctx.strokeStyle = P.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = P.yellow;
    ctx.fillRect(sx, sy, 8, 46);
    const blink = Math.floor(this.time * 2) % 2 === 0 ? '|' : '';
    ctx.fillStyle = P.ink;
    ctx.font = `700 15px ${SCIFI_FONT.mono}`;
    ctx.fillText(`SUCHE // TASTATUR TIPPEN:  ${this.dbSearch}${blink}`, sx + 22, sy + 29);

    const q = this.dbSearch.trim().toLowerCase();
    const filtered = this.dbRecords.filter(
      (r) => !q || r.title.toLowerCase().includes(q) || r.cat.toLowerCase().includes(q) || r.details.toLowerCase().includes(q)
    );

    const lx = 46, ly = 170, lw = 548;
    let ry = ly;
    filtered.forEach((rec, idx) => {
      const sel = idx === this.dbSelectedIdx;
      const hov = this._isHover(lx, ry, lw, 68);
      pathChamferRect(ctx, lx, ry, lw, 68, 8, { tl: false, tr: true, br: false, bl: false });
      ctx.fillStyle = sel ? P.ink : (hov ? P.yellowPale : P.panelBg);
      ctx.fill();
      ctx.strokeStyle = sel ? P.ink : P.hairline;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (sel) {
        ctx.fillStyle = P.yellow;
        ctx.fillRect(lx, ry, 7, 68);
      }

      ctx.fillStyle = sel ? P.yellow : P.muted;
      ctx.font = `700 12px ${SCIFI_FONT.mono}`;
      ctx.fillText(`${rec.id} // ${rec.cat}`, lx + 18, ry + 24);

      ctx.fillStyle = sel ? '#f4f7fa' : P.ink;
      ctx.font = `700 16px ${SCIFI_FONT.display}`;
      ctx.fillText(rec.title, lx + 18, ry + 49);

      this._regHit(lx, ry, lw, 68, () => { this.dbSelectedIdx = idx; });
      ry += 78;
    });

    const dx = 614, dy = 170, dw = W - 660, dh = H - 256;
    pathChamferRect(ctx, dx, dy, dw, dh, 14, { tl: false, tr: true, br: false, bl: true });
    ctx.fillStyle = P.panelBg;
    ctx.fill();
    ctx.strokeStyle = P.hairline;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawCornerBrackets(ctx, dx + 12, dy + 12, dw - 24, dh - 24, 10, P.ink, 1.8);

    const rec = filtered[this.dbSelectedIdx] || filtered[0];
    if (rec) {
      ctx.fillStyle = P.muted;
      ctx.font = `700 13px ${SCIFI_FONT.mono}`;
      ctx.fillText(`DATENSATZ // ${rec.id}`, dx + 28, dy + 40);
      ctx.fillStyle = P.ink;
      ctx.font = `700 25px ${SCIFI_FONT.display}`;
      this._wrapText(ctx, rec.title, dx + 28, dy + 78, dw - 56, 32);

      pathChamferRect(ctx, dx + 28, dy + 142, 220, 30, 6, { tl: false, tr: true, br: false, bl: false });
      ctx.fillStyle = P.yellow;
      ctx.fill();
      ctx.fillStyle = P.ink;
      ctx.font = `700 13px ${SCIFI_FONT.mono}`;
      ctx.fillText(`STATUS: ${rec.status}`, dx + 40, dy + 162);

      ctx.fillStyle = P.inkSoft;
      ctx.font = `500 17px ${SCIFI_FONT.ui}`;
      this._wrapText(ctx, rec.details, dx + 28, dy + 214, dw - 56, 28);

      drawBarcode(ctx, dx + 28, dy + dh - 56, 180, 26, 4200 + this.dbSelectedIdx * 37, P.ink);
    } else {
      ctx.fillStyle = P.muted;
      ctx.font = `600 16px ${SCIFI_FONT.mono}`;
      ctx.fillText('KEINE PASSENDEN EINTRÄGE GEFUNDEN.', dx + 28, dy + 60);
    }
  }

  _drawDateien(ctx, W, H) {
    const P = SCIFI_PALETTE;
    const fx = 46, fy = 110, fw = 344, fh = H - 196;
    pathChamferRect(ctx, fx, fy, fw, fh, 12, { tl: false, tr: false, br: false, bl: true });
    ctx.fillStyle = P.panelBg;
    ctx.fill();
    ctx.strokeStyle = P.hairline;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = P.ink;
    ctx.fillRect(fx, fy, fw, 38);
    ctx.fillStyle = P.yellow;
    ctx.fillRect(fx, fy, 8, 38);
    ctx.fillStyle = '#f4f7fa';
    ctx.font = `700 14px ${SCIFI_FONT.mono}`;
    ctx.fillText('/SEKTOR_01/AKTEN', fx + 20, fy + 24);

    let y = fy + 54;
    this.files.forEach((f, idx) => {
      const sel = idx === this.selectedFileIdx;
      const hov = this._isHover(fx + 14, y, fw - 28, 72);
      pathChamferRect(ctx, fx + 14, y, fw - 28, 72, 8, { tl: false, tr: true, br: false, bl: false });
      ctx.fillStyle = sel ? P.ink : (hov ? P.yellowPale : P.sheetBg);
      ctx.fill();
      ctx.strokeStyle = sel ? P.ink : P.hairline;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (sel) {
        ctx.fillStyle = P.yellow;
        ctx.fillRect(fx + 14, y, 6, 72);
      }

      const tag = f.locked && !this.secretUnlocked ? '[LOCK]' : '[FILE]';
      ctx.fillStyle = sel ? P.yellow : P.muted;
      ctx.font = `700 11px ${SCIFI_FONT.mono}`;
      ctx.fillText(`${tag}  ${f.size}`, fx + 28, y + 26);

      ctx.fillStyle = sel ? '#f4f7fa' : P.ink;
      ctx.font = `700 15px ${SCIFI_FONT.mono}`;
      ctx.fillText(f.name, fx + 28, y + 52);

      this._regHit(fx + 14, y, fw - 28, 72, () => { this.selectedFileIdx = idx; });
      y += 84;
    });

    const px = 408, py = 110, pw = W - 454, ph = H - 196;
    pathChamferRect(ctx, px, py, pw, ph, 14, { tl: false, tr: true, br: false, bl: false });
    ctx.fillStyle = P.panelBg;
    ctx.fill();
    ctx.strokeStyle = P.hairline;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawCornerBrackets(ctx, px + 12, py + 12, pw - 24, ph - 24, 10, P.ink, 1.8);

    const file = this.files[this.selectedFileIdx];
    ctx.fillStyle = P.ink;
    ctx.font = `700 20px ${SCIFI_FONT.display}`;
    ctx.fillText(`//  ${file.name}`, px + 28, py + 44);
    ctx.strokeStyle = P.hairline;
    ctx.beginPath(); ctx.moveTo(px + 28, py + 58); ctx.lineTo(px + pw - 28, py + 58); ctx.stroke();

    if (file.locked && !this.secretUnlocked) {
      pathChamferRect(ctx, px + 28, py + 74, 286, 32, 6, { tl: false, tr: true, br: false, bl: false });
      ctx.fillStyle = P.yellow;
      ctx.fill();
      ctx.fillStyle = P.ink;
      ctx.font = `700 15px ${SCIFI_FONT.display}`;
      ctx.fillText('VERSCHLÜSSELTE AKTE // PIN', px + 42, py + 96);

      ctx.fillStyle = P.inkSoft;
      ctx.font = `500 14px ${SCIFI_FONT.mono}`;
      ctx.fillText('4-STELLIGEN PIN ÜBER TASTATUR ODER TASTENFELD EINGEBEN:', px + 28, py + 130);

      for (let i = 0; i < 4; i++) {
        const bx = px + 28 + i * 76;
        pathChamferRect(ctx, bx, py + 148, 62, 62, 8, { tl: false, tr: true, br: false, bl: true });
        ctx.fillStyle = this.pinInput[i] ? P.yellow : P.sheetBg;
        ctx.fill();
        ctx.strokeStyle = P.ink;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = P.ink;
        ctx.font = `700 30px ${SCIFI_FONT.mono}`;
        ctx.textAlign = 'center';
        ctx.fillText(this.pinInput[i] || '•', bx + 31, py + 190);
        ctx.textAlign = 'left';
      }

      const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'];
      digits.forEach((d, idx) => {
        const kx = px + 28 + (idx % 3) * 88;
        const ky = py + 230 + Math.floor(idx / 3) * 56;
        const hov = this._isHover(kx, ky, 76, 46);
        pathChamferRect(ctx, kx, ky, 76, 46, 7, { tl: false, tr: true, br: false, bl: false });
        ctx.fillStyle = hov ? P.yellow : (d === 'OK' ? P.ink : P.inkSoft);
        ctx.fill();
        ctx.fillStyle = hov ? P.ink : (d === 'OK' ? P.yellow : '#f4f7fa');
        ctx.font = `700 18px ${SCIFI_FONT.mono}`;
        ctx.textAlign = 'center';
        ctx.fillText(d, kx + 38, ky + 29);
        ctx.textAlign = 'left';
        this._regHit(kx, ky, 76, 46, () => {
          if (d === 'C') { this.pinInput = ''; this.pinError = ''; }
          else if (d === 'OK') this._checkPin();
          else if (this.pinInput.length < 4) {
            this.pinInput += d;
            if (this.pinInput.length === 4) this._checkPin();
          }
        });
      });

      if (this.pinError) {
        ctx.fillStyle = P.err;
        ctx.font = `700 14px ${SCIFI_FONT.mono}`;
        ctx.fillText(this.pinError, px + 28, py + 478);
      }
    } else {
      ctx.fillStyle = P.ink;
      ctx.font = `500 15px ${SCIFI_FONT.mono}`;
      let ly = py + 88;
      for (const line of file.content) {
        ctx.fillText(line, px + 28, ly);
        ly += 26;
      }
    }
  }

  _drawSystem(ctx, W, H) {
    const P = SCIFI_PALETTE;
    const st = this.bunkerControls.getState();

    ctx.fillStyle = P.ink;
    ctx.font = `700 26px ${SCIFI_FONT.display}`;
    ctx.fillText('//  ANLAGEN-SYSTEMSTEUERUNG', 50, 134);
    ctx.fillStyle = P.muted;
    ctx.font = `500 13px ${SCIFI_FONT.mono}`;
    ctx.fillText('LIVE-SCHALTUNG DER BUNKER-INFRASTRUKTUR (LICHT, NOTSTROM, HVAC, FUNK)', 50, 156);

    const controls = [
      { key: 'ceiling', idx: '01', title: 'DECKENLEUCHTEN', desc: 'Haupt-Beleuchtung im Startbereich', active: st.ceiling, action: () => this.bunkerControls.toggleCeilingLights() },
      { key: 'wall', idx: '02', title: 'WAND-BUNKERLAMPEN', desc: 'Arbeits- & Orientierungsbeleuchtung', active: st.wall, action: () => this.bunkerControls.toggleWallLights() },
      { key: 'workbench', idx: '03', title: 'WERKBANK-LICHT', desc: 'Lichtleiste über der Werkbank', active: st.workbench, action: () => this.bunkerControls.toggleWorkbenchLight() },
      { key: 'emergency', idx: '04', title: 'NOTSTROM-ALARM', desc: 'Schaltet den Sektor auf Notbeleuchtung', active: st.emergency, danger: true, action: () => this.bunkerControls.toggleEmergency() },
      { key: 'ventilation', idx: '05', title: 'HVAC-LÜFTUNG', desc: 'Luftfilter & Abluft-Ventilator', active: st.ventilation, action: () => this.bunkerControls.toggleVentilation() },
      { key: 'radio', idx: '06', title: 'MILITÄRFUNK NF-34', desc: 'Kurzwellen-Empfänger auf Ost-Konsole', active: st.radio, action: () => this.bunkerControls.toggleRadio() },
    ];

    controls.forEach((ctrl, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 50 + col * 598;
      const y = 176 + row * 154;
      const w = 576;
      const h = 134;
      const hov = this._isHover(x, y, w, h);

      pathChamferRect(ctx, x, y, w, h, 12, { tl: false, tr: true, br: false, bl: true });
      ctx.fillStyle = hov ? P.yellowPale : P.panelBg;
      ctx.fill();
      ctx.strokeStyle = ctrl.active ? (ctrl.danger ? P.err : P.ink) : P.hairline;
      ctx.lineWidth = ctrl.active ? 2 : 1.4;
      ctx.stroke();

      // Left vertical status stripe
      ctx.fillStyle = ctrl.active ? (ctrl.danger ? P.err : P.yellow) : P.hairline;
      ctx.fillRect(x, y, 8, h);

      ctx.fillStyle = P.muted;
      ctx.font = `700 11px ${SCIFI_FONT.mono}`;
      ctx.fillText(`SYS // ${ctrl.idx}`, x + 22, y + 26);

      ctx.fillStyle = P.ink;
      ctx.font = `700 20px ${SCIFI_FONT.display}`;
      ctx.fillText(ctrl.title, x + 22, y + 54);

      ctx.fillStyle = P.inkSoft;
      ctx.font = `400 13px ${SCIFI_FONT.ui}`;
      ctx.fillText(ctrl.desc, x + 22, y + 78);

      // High-contrast status switch badge
      const px = x + 22, py = y + 92;
      pathChamferRect(ctx, px, py, 136, 28, 6, { tl: false, tr: true, br: false, bl: false });
      ctx.fillStyle = ctrl.active ? (ctrl.danger ? P.err : P.yellow) : P.ink;
      ctx.fill();
      ctx.fillStyle = ctrl.active ? (ctrl.danger ? '#ffffff' : P.ink) : '#b6c2cf';
      ctx.font = `700 12px ${SCIFI_FONT.mono}`;
      ctx.textAlign = 'center';
      ctx.fillText(ctrl.active ? '● AKTIV' : '○ AUS', px + 68, py + 19);
      ctx.textAlign = 'left';

      // Subtle hatch right side
      drawDiagHatch(ctx, x + w - 42, y + 18, 22, h - 36, ctrl.active ? P.ink : 'rgba(20, 25, 32, 0.14)', 10, 4);

      this._regHit(x, y, w, h, () => {
        this.audio.playSwitch();
        ctrl.action();
      });
    });
  }

  _wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = t(text).split(' ');
    let line = '';
    let cy = y;
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, cy);
        line = w;
        cy += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, cy);
  }
}
