/**
 * Procedural Web Audio API Sound Engine for BUNKER 09.
 * Synthesizes footsteps, jump, landing, crouch, material-specific object pickup/drop,
 * heavy strain groans, mechanical keyboard clacks, switches, radio static, vault wheel creak,
 * CRT degauss/beeps, eating/medkit healing, and subtle underground bunker room ambience.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.ambientNodes = null;
    this.ventGain = null;
    this.radioGain = null;
    this.radioOn = false;
    this.ventOn = true;
    this.stepToggle = false;
    this.doorBuffers = {
      d1: null, d2: null, d3: null, locked1: null, locked2: null, alarm: null, atmosphere: null,
      typing: null, compBeep: null, compHum: null, closedDoorOpened: null, hatchLocked: null,
      sawSomething: null, gun1: null, gunReload: null, containerAmbience: null, ventilator: null,
      gravGunGrab: null, gravGunRelease: null, containerFall: null, jump1: null, jump2: null, walk1: null,
      liftMoving: null, menuClick: null, radioSignal: null,
    };
    this.activeDoorSources = [];
    this.alarmSource = null;
    this.alarmOn = false;
    this.atmosphereSource = null;
    this.atmosphereGain = null;
    this.containerAmbSource = null;
    this.containerAmbGain = null;
    this.ventilatorSource = null;
    this.ventilatorGain = null;
    this.compHumSource = null;
    this.compHumGain = null;
    this.compBeepTimer = null;
    this.compProximity = 0.2; // 0..1 based on player distance to wall-mounted computer
    this.radioSignalSource = null;
    this.radioSignalGain = null;
    this.liftSource = null;
    this.liftGain = null;
    this.liftMovingActive = false;

    // Streaming Music Tracks for Intro Splash, Main Menu & Chapter Outro (instant start + smooth crossfade!)
    this.musicMaster = 0.72;
    this.introAudio = new Audio('./sounds/INTRO.mp3?v=2');
    this.introAudio.preload = 'auto';
    this.introAudio.volume = 0;

    this.menuAudio = new Audio('./sounds/MENU_THEME_CC0.mp3?v=2');
    this.menuAudio.preload = 'auto';
    this.menuAudio.loop = true;
    this.menuAudio.volume = 0;

    this.endChapterAudio = new Audio('./sounds/END_CHAPTER.mp3?v=4');
    this.endChapterAudio.preload = 'auto';
    this.endChapterAudio.loop = true;
    this.endChapterAudio.volume = 0;

    this.menuClickHtmlAudio = new Audio('./sounds/MENU_CLICK.mp3?v=2');
    this.menuClickHtmlAudio.preload = 'auto';

    this._musicState = 'none'; // 'none' | 'intro' | 'menu' | 'outro' | 'stopped'
  }

  _fadeHtmlAudio(el, targetVol, durationMs, stopWhenZero = false) {
    if (!el) return;
    const startVol = el.volume;
    const t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / Math.max(1, durationMs));
      const v = startVol + (targetVol - startVol) * k;
      el.volume = Math.max(0, Math.min(1, v));
      if (k < 1) {
        requestAnimationFrame(step);
      } else if (stopWhenZero && targetVol <= 0.001) {
        el.pause();
        el.currentTime = 0;
      }
    };
    requestAnimationFrame(step);
  }

  startMenuMusic() {
    this._musicState = 'menu';
    if (!this.menuAudio.paused) {
      this._fadeHtmlAudio(this.menuAudio, 0.50 * this.musicMaster, 900);
      return Promise.resolve(true);
    }
    this.menuAudio.currentTime = 0;
    this.menuAudio.volume = 0;
    const p = this.menuAudio.play();
    if (p && typeof p.then === 'function') {
      return p.then(() => {
        if (this._musicState === 'menu') {
          this._fadeHtmlAudio(this.menuAudio, 0.50 * this.musicMaster, 1100);
        }
        return true;
      }).catch(() => false);
    }
    return Promise.resolve(true);
  }

  startIntroMusic() {
    this._musicState = 'intro';
    this.introAudio.currentTime = 0;
    this.introAudio.volume = 0;
    const p = this.introAudio.play();
    if (p && typeof p.then === 'function') {
      return p.then(() => {
        if (this._musicState === 'intro') {
          this._fadeHtmlAudio(this.introAudio, 0.62 * this.musicMaster, 900);
        }
        return true;
      }).catch(() => false);
    }
    return Promise.resolve(true);
  }

  playChapterIntroMusic() {
    this._musicState = 'intro';
    this._fadeHtmlAudio(this.menuAudio, 0, 800, true);
    this.introAudio.currentTime = 0;
    this.introAudio.volume = 0;
    const p = this.introAudio.play();
    if (p && typeof p.then === 'function') {
      return p.then(() => {
        if (this._musicState === 'intro') {
          this._fadeHtmlAudio(this.introAudio, 0.64 * this.musicMaster, 700);
        }
        return true;
      }).catch(() => false);
    }
    return Promise.resolve(true);
  }

  fadeOutChapterIntroMusic(durationMs = 4500) {
    if (this._musicState === 'intro') {
      this._musicState = 'stopped';
    }
    this._fadeHtmlAudio(this.introAudio, 0, durationMs, true);
  }

  crossfadeToMenuMusic() {
    this._musicState = 'menu';
    this._fadeHtmlAudio(this.introAudio, 0, 2200, true);
    if (!this.menuAudio.paused) return;
    this.menuAudio.volume = 0;
    const p = this.menuAudio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (this._musicState === 'menu') {
          this._fadeHtmlAudio(this.menuAudio, 0.50 * this.musicMaster, 2400);
        }
      }).catch(() => {});
    }
  }

  unlockMenuAudioIfBlocked() {
    if (this._musicState === 'intro' && this.introAudio.paused) {
      this.startIntroMusic();
    } else if (this._musicState === 'menu' && this.menuAudio.paused) {
      this.crossfadeToMenuMusic();
    }
  }

  fadeOutMenuMusic() {
    this._musicState = 'stopped';
    this._fadeHtmlAudio(this.introAudio, 0, 900, true);
    this._fadeHtmlAudio(this.menuAudio, 0, 1400, true);
    this.stopEndChapterMusic();
  }

  startEndChapterMusic() {
    this._musicState = 'outro';
    this._fadeHtmlAudio(this.introAudio, 0, 400, true);
    this._fadeHtmlAudio(this.menuAudio, 0, 400, true);
    this.endChapterAudio.currentTime = 0;
    this.endChapterAudio.volume = 0;
    const p = this.endChapterAudio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (this._musicState === 'outro') {
          this._fadeHtmlAudio(this.endChapterAudio, 0.58 * this.musicMaster, 900);
        }
      }).catch(() => {});
    }
  }

  stopEndChapterMusic() {
    if (this._musicState === 'outro') {
      this._musicState = 'stopped';
    }
    try {
      this.endChapterAudio.pause();
      this.endChapterAudio.currentTime = 0;
      this.endChapterAudio.volume = 0;
    } catch {}
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.72;
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 2 seconds of white noise
    const sr = this.ctx.sampleRate;
    const len = sr * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this._loadDoorSounds();
    this._startAmbience();
  }

  async _loadDoorSounds() {
    const loadBuf = async (url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        return await this.ctx.decodeAudioData(arr);
      } catch {
        return null;
      }
    };
    const [b1, b2, b3, l1, l2, al, atm, typ, cbp, chum, cdo, hl, saw, g1, gRel, eqItem, elevFall, contAmb, ventLoop, ggGrab, ggRel, cFall, j1, j2, w1, liftBuf, mClick, radSig] = await Promise.all([
      loadBuf('./sounds/DOOR_1.mp3?v=2'),
      loadBuf('./sounds/DOOR_2.mp3?v=2'),
      loadBuf('./sounds/DOOR_3.mp3?v=4'),
      loadBuf('./sounds/DOOR_LOCKED_1.mp3?v=2'),
      loadBuf('./sounds/DOOR_LOCKED_2.mp3'),
      loadBuf('./sounds/ALARM.mp3'),
      loadBuf('./sounds/ATMOSPHERE_LOOP.mp3?v=4'),
      loadBuf('./sounds/KEYBOARD_TYPING.mp3?v=4'),
      loadBuf('./sounds/RANDOM_COMPUTER_BEEPING.mp3?v=2'),
      loadBuf('./sounds/COMPUTER_1.mp3'),
      loadBuf('./sounds/CLOSED_DOOR_OPENED.mp3'),
      loadBuf('./sounds/HATCHED_LOCKED.mp3?v=4'),
      loadBuf('./sounds/SAW_SOMETHING_2_SLOW.mp3?v=4'),
      loadBuf('./sounds/GUN_SHOOT_NEU.mp3?v=4'),
      loadBuf('./sounds/RELOAD_PISTOLE_1.mp3'),
      loadBuf('./sounds/EQUIP_ITEM.mp3?v=3'),
      loadBuf('./sounds/ELEVATOR_METALFALL.mp3?v=2'),
      loadBuf('./sounds/CONTAINER_AMBIENCE.mp3?v=4'),
      loadBuf('./sounds/VENTILATOR_1.mp3?v=4'),
      loadBuf('./sounds/GRAVGUN_GRAB.mp3?v=4'),
      loadBuf('./sounds/GRAVGUN_RELEASE.mp3?v=4'),
      loadBuf('./sounds/CONTAINER_FALL.mp3?v=4'),
      loadBuf('./sounds/JUMP_1.mp3?v=4'),
      loadBuf('./sounds/JUMP_2.mp3?v=4'),
      loadBuf('./sounds/WALK_1.mp3?v=4'),
      loadBuf('./sounds/LIFT_MOVING.mp3?v=2'),
      loadBuf('./sounds/MENU_CLICK.mp3?v=2'),
      loadBuf('./sounds/RADIO_SIGNAL.mp3?v=4'),
    ]);
    this.doorBuffers.d1 = b1;
    this.doorBuffers.d2 = b2;
    this.doorBuffers.d3 = b3;
    this.doorBuffers.locked1 = l1;
    this.doorBuffers.locked2 = l2;
    this.doorBuffers.alarm = al;
    this.doorBuffers.atmosphere = atm;
    this.doorBuffers.typing = typ;
    this.doorBuffers.compBeep = cbp;
    this.doorBuffers.compHum = chum;
    this.doorBuffers.closedDoorOpened = cdo;
    this.doorBuffers.hatchLocked = hl;
    this.doorBuffers.sawSomething = saw;
    this.doorBuffers.gun1 = g1;
    this.doorBuffers.gunReload = gRel;
    this.doorBuffers.equipItem = eqItem;
    this.doorBuffers.elevatorMetalFall = elevFall;
    this.doorBuffers.containerAmbience = contAmb;
    this.doorBuffers.ventilator = ventLoop;
    this.doorBuffers.gravGunGrab = ggGrab;
    this.doorBuffers.gravGunRelease = ggRel;
    this.doorBuffers.containerFall = cFall;
    this.doorBuffers.jump1 = j1;
    this.doorBuffers.jump2 = j2;
    this.doorBuffers.walk1 = w1;
    this.doorBuffers.liftMoving = liftBuf;
    this.doorBuffers.menuClick = mClick;
    this.doorBuffers.radioSignal = radSig;
    if (this.radioOn && radSig) {
      this._startRadioSignalLoop();
    }
    if (atm) {
      this._startAtmosphereLoop();
    }
    if (contAmb) {
      this._startContainerAmbienceLoop();
    }
    if (ventLoop) {
      this._startVentilatorLoop();
    }
    if (chum) {
      this._startComputerLoop();
    }
    if (cbp) {
      this._scheduleComputerBeep();
    }
    if (this.alarmOn && al) {
      this._startAlarmLoop();
    }
  }

  _startComputerLoop() {
    if (!this.ctx || !this.doorBuffers.compHum || this.compHumSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.doorBuffers.compHum;
    src.loop = true;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.035, t + 1.0);
    src.connect(g);
    g.connect(this.masterGain);
    src.start(t);
    this.compHumSource = src;
    this.compHumGain = g;
  }

  updateComputerProximity(playerPos) {
    if (!this.ctx || !playerPos) return;
    // Wall-mounted computer world position in Three.js: (2.25, 1.48, -4.44)
    const dx = playerPos.x - 2.25;
    const dy = (playerPos.y || 1.5) - 1.48;
    const dz = playerPos.z - (-4.44);
    const dist = Math.hypot(dx, dy, dz);

    // Smooth inverse-distance falloff: 1.0 at <=1.0m, drops steeply with distance
    const prox = Math.max(0, Math.min(1, 1 - (dist - 1.0) / 6.5));
    const curved = prox * prox; // Natural acoustic falloff
    this.compProximity = curved;

    if (this.compHumGain) {
      // Completely silent outside the first room, gently audible right at the computer (0.075)
      const targetVol = curved > 0.01 ? (curved * 0.075) : 0.0001;
      this.compHumGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.14);
    }
  }

  /**
   * Builds a mathematically click-free seamless loop AudioBuffer by trimming MP3 encoder
   * padding (45ms) and equal-power crossfading the tail into the head!
   */
  _makeSeamlessLoopBuffer(buf, fadeSec = 0.45) {
    if (!this.ctx || !buf) return buf;
    const sr = buf.sampleRate;
    const trim = Math.min(Math.floor(sr * 0.045), Math.floor(buf.length * 0.05));
    const usable = buf.length - trim * 2;
    const fade = Math.min(Math.floor(sr * fadeSec), Math.floor(usable * 0.35));
    const outLen = usable - fade;
    if (outLen <= sr * 0.25 || fade < 32) return buf;

    const out = this.ctx.createBuffer(buf.numberOfChannels, outLen, sr);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const src = buf.getChannelData(ch);
      const dst = out.getChannelData(ch);
      // Copy main body starting at trim
      for (let i = 0; i < outLen; i++) {
        dst[i] = src[trim + i];
      }
      // Equal-power crossfade the tail [trim + outLen .. trim + outLen + fade] into the head [0 .. fade]
      for (let i = 0; i < fade; i++) {
        const k = i / fade;
        const gainHead = Math.sin(k * Math.PI * 0.5);
        const gainTail = Math.cos(k * Math.PI * 0.5);
        dst[i] = dst[i] * gainHead + src[trim + outLen + i] * gainTail;
      }
    }
    return out;
  }

  /**
   * Builds a 100% phase-locked, click-free loop for periodic industrial hums (e.g. CONTAINER_AMBIENCE.mp3,
   * whose natural cycle is 1.000s): strips MP3 edge padding, locks loop length to the exact sample-accurate
   * waveform period (~2.0s), and applies a linear phase-aligned crossfade (zero click, zero rhythm jump, zero +3dB bump!).
   */
  _makePhaseLockedLoopBuffer(buf, targetPeriodSec = 2.0, fadeSec = 0.18) {
    if (!this.ctx || !buf) return buf;
    const sr = buf.sampleRate;
    const trim = Math.floor(sr * 0.22); // Safely strip all MP3 encoder/decoder edge frames
    const fade = Math.floor(sr * fadeSec);
    const nomLag = Math.round(sr * targetPeriodSec);
    const searchR = Math.min(Math.floor(sr * 0.04), 2000); // ±40ms search window
    if (buf.length < trim * 2 + nomLag + fade + searchR) {
      return this._makeSeamlessLoopBuffer(buf, 0.35);
    }

    // Find exact sample-accurate lag near targetPeriodSec via minimum L2 waveform difference
    const ch0 = buf.getChannelData(0);
    const cmpLen = Math.floor(sr * 0.35);
    let bestLag = nomLag;
    let bestErr = Infinity;
    for (let lag = nomLag - searchR; lag <= nomLag + searchR; lag += 4) {
      let err = 0;
      for (let i = 0; i < cmpLen; i += 4) {
        const d = ch0[trim + i] - ch0[trim + lag + i];
        err += d * d;
      }
      if (err < bestErr) {
        bestErr = err;
        bestLag = lag;
      }
    }
    // Single-sample refinement around bestLag
    const coarse = bestLag;
    for (let lag = coarse - 4; lag <= coarse + 4; lag++) {
      let err = 0;
      for (let i = 0; i < cmpLen; i += 2) {
        const d = ch0[trim + i] - ch0[trim + lag + i];
        err += d * d;
      }
      if (err < bestErr) {
        bestErr = err;
        bestLag = lag;
      }
    }

    const outLen = bestLag;
    const out = this.ctx.createBuffer(buf.numberOfChannels, outLen, sr);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const src = buf.getChannelData(ch);
      const dst = out.getChannelData(ch);
      for (let i = 0; i < outLen; i++) {
        dst[i] = src[trim + i];
      }
      // Smooth Hann linear crossfade for correlated periodic signal (constant unity gain, zero seam!)
      for (let i = 0; i < fade; i++) {
        const wHead = 0.5 * (1.0 - Math.cos((i / fade) * Math.PI));
        dst[i] = src[trim + i] * wHead + src[trim + outLen + i] * (1.0 - wHead);
      }
    }
    return out;
  }

  _startContainerAmbienceLoop() {
    if (!this.ctx || !this.doorBuffers.containerAmbience || this.containerAmbSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._makePhaseLockedLoopBuffer(this.doorBuffers.containerAmbience, 2.0, 0.22);
    src.loop = true;
    // Gentle lowpass softens any subtle high-frequency MP3 hiss while keeping deep industrial machinery presence
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3400;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(this.ctx.currentTime);
    this.containerAmbSource = src;
    this.containerAmbGain = g;
  }

  /**
   * Smoothly fades CONTAINER_AMBIENCE.mp3 IN strictly inside the Floor -3 Container Hall
   * (X in [5.0..31.4], Z <= -4.5, Y <= -6.1) and completely OUT in Sector 4 (X > 31.4) & upstairs!
   */
  updateContainerAmbience(playerPos, titleScreen = false) {
    if (!this.ctx || !this.containerAmbGain || !playerPos) return;
    let prox = 0.0;
    if (!titleScreen && playerPos.y <= -6.1 && playerPos.x >= 5.0 && playerPos.x <= 34.5 && playerPos.z <= 2.0) {
      if (playerPos.x <= 31.4) {
        // Strictly inside Container Hall & Entry Tunnel
        prox = playerPos.z <= -5.5 ? 1.0 : Math.max(0, (2.0 - playerPos.z) / 7.5) * 0.55;
      } else {
        // Smooth short 3m fade-out right after stepping into the Sector 4 tunnel (X = 31.4..34.5)
        prox = Math.max(0, 1.0 - (playerPos.x - 31.4) / 3.1);
      }
    }
    const targetVol = prox > 0.01 ? (prox * 0.42) : 0.0001;
    this.containerAmbGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.45);
  }

  _startVentilatorLoop() {
    if (!this.ctx || !this.doorBuffers.ventilator || this.ventilatorSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.doorBuffers.ventilator;
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(this.ctx.currentTime);
    this.ventilatorSource = src;
    this.ventilatorFilter = lp;
    this.ventilatorGain = g;
  }

  /**
   * Spatial proximity loop for the Giant Industrial Ventilation Turbine in FLOOR -2 (ElevatorHall)
   * positioned in Three.js world space at (16.94, 1.54, -2.65).
   * Loud & rich in ElevatorHall, muffled through Vault Door 2, silent downstairs in Floor -3!
   */
  updateVentilatorProximity(playerPos, titleScreen = false, emergency = false) {
    if (!this.ctx || !this.ventilatorGain || !playerPos) return;
    let targetVol = 0.0001;
    let targetCutoff = 1200;
    if (!titleScreen && playerPos.y > -3.5) {
      const dx = playerPos.x - 16.94;
      const dy = (playerPos.y || 1.5) - 1.54;
      const dz = playerPos.z - (-2.65);
      const dist = Math.hypot(dx, dy, dz);
      // Strongest right inside ElevatorHall (X >= 12.2, Z <= 2.3), softly muffled in Corridor
      const inElevHall = playerPos.x >= 12.0 && playerPos.y >= -1.2;
      const maxRange = inElevHall ? 14.0 : 10.5;
      const raw = Math.max(0, Math.min(1, 1 - (dist - 1.2) / maxRange));
      const curved = raw * raw;
      const roomScale = inElevHall ? 1.0 : 0.28;
      targetVol = curved > 0.008 ? Math.max(0.0001, curved * roomScale * 0.48) : 0.0001;
      targetCutoff = inElevHall ? (2200 + curved * 4500) : 780;
    }
    const now = this.ctx.currentTime;
    this.ventilatorGain.gain.setTargetAtTime(targetVol, now, 0.22);
    if (this.ventilatorFilter) {
      this.ventilatorFilter.frequency.setTargetAtTime(targetCutoff, now, 0.25);
    }
    if (this.ventilatorSource) {
      this.ventilatorSource.playbackRate.setTargetAtTime(emergency ? 0.72 : 1.0, now, 0.35);
    }
  }

  /** Cute melodic synth chirps for the passive Worker Robot NPC! */
  playRobotChirp(mood = 'happy', dist = 4.0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const atten = Math.max(0.06, Math.min(1.0, 1.0 - (dist - 1.5) / 18.0));
    const vol = 0.095 * atten;
    const now = this.ctx.currentTime;

    const playTone = (f0, f1, startOff, dur, type = 'sine', gainMult = 1.0) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, now + startOff);
      osc.frequency.exponentialRampToValueAtTime(Math.max(80, f1), now + startOff + dur);
      g.gain.setValueAtTime(0.0001, now + startOff);
      g.gain.linearRampToValueAtTime(vol * gainMult, now + startOff + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, now + startOff + dur);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + startOff);
      osc.stop(now + startOff + dur + 0.02);
    };

    if (mood === 'happy') {
      // Friendly rising WALL-E / R2 greeting warble!
      playTone(620, 940, 0.0, 0.09, 'sine', 1.0);
      playTone(880, 1340, 0.095, 0.12, 'triangle', 0.9);
      playTone(1180, 1480, 0.22, 0.10, 'sine', 0.75);
    } else if (mood === 'work') {
      // Cute busy little scanning double-boop
      playTone(540, 680, 0.0, 0.065, 'triangle', 0.7);
      playTone(760, 640, 0.08, 0.075, 'sine', 0.6);
    } else if (mood === 'grabbed') {
      // Adorable surprised squeak when picked up by GravGun!
      playTone(760, 1520, 0.0, 0.08, 'triangle', 1.05);
      playTone(1440, 960, 0.085, 0.09, 'sine', 0.9);
      playTone(980, 1620, 0.18, 0.11, 'triangle', 0.85);
    } else if (mood === 'hit') {
      // Startled electric zap-yelp when shot!
      playTone(920, 280, 0.0, 0.12, 'sawtooth', 0.75);
      playTone(520, 190, 0.06, 0.11, 'square', 0.55);
    } else if (mood === 'relieved') {
      // Happy little shake-off chime after landing safely!
      playTone(480, 720, 0.0, 0.08, 'sine', 0.8);
      playTone(720, 980, 0.09, 0.11, 'sine', 0.85);
    }
  }

  /** Massive high-voltage electric explosion SFX when Worker Robot is destroyed! */
  playRobotElectricExplosion(dist = 6.0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0.22, Math.min(1.0, 1.0 - (dist - 2.0) / 34.0));

    // 1. Deep punchy sub-bass shockwave boom
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(145, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.65 * atten, now + 0.012);
    subG.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
    sub.connect(subG);
    subG.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.72);

    // 2. Blast noise burst + electric arc crackle filter sweep
    if (this.noiseBuffer) {
      const n1 = this.ctx.createBufferSource();
      n1.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, now);
      bp.frequency.exponentialRampToValueAtTime(320, now + 0.85);
      bp.Q.value = 0.85;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.58 * atten, now + 0.01);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);
      n1.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      n1.start(now);
      n1.stop(now + 0.95);
    }

    // 3. High-voltage electric plasma crackle arcs (staggered zaps!)
    for (let i = 0; i < 7; i++) {
      const off = i * 0.055 + Math.random() * 0.03;
      const zap = this.ctx.createOscillator();
      const zbp = this.ctx.createBiquadFilter();
      const zg = this.ctx.createGain();
      zap.type = 'sawtooth';
      const fStart = 1200 + Math.random() * 2400;
      zap.frequency.setValueAtTime(fStart, now + off);
      zap.frequency.exponentialRampToValueAtTime(160 + Math.random() * 240, now + off + 0.14);
      zbp.type = 'highpass';
      zbp.frequency.value = 600;
      zg.gain.setValueAtTime(0.0001, now + off);
      zg.gain.linearRampToValueAtTime((0.20 - i * 0.018) * atten, now + off + 0.008);
      zg.gain.exponentialRampToValueAtTime(0.0001, now + off + 0.16);
      zap.connect(zbp);
      zbp.connect(zg);
      zg.connect(this.masterGain);
      zap.start(now + off);
      zap.stop(now + off + 0.18);
    }
  }

  _scheduleComputerBeep() {
    if (this.compBeepTimer) clearTimeout(this.compBeepTimer);
    const delayMs = 4000 + Math.random() * 1000; // Every 4–5 seconds
    this.compBeepTimer = setTimeout(() => {
      this._playRandomComputerBeep();
      this._scheduleComputerBeep();
    }, delayMs);
  }

  _playRandomComputerBeep() {
    if (!this.ctx || !this.doorBuffers.compBeep || this.ctx.state !== 'running') return;
    // Only audible inside the first room near the computer — completely silent in corridor/Floor -2/shaft!
    if (this.compProximity <= 0.015) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.doorBuffers.compBeep;
    const rate = 0.97 + Math.random() * 0.06;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    const vol = this.compProximity * 0.26;
    const t = this.ctx.currentTime;
    const dur = src.buffer.duration / rate;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.setValueAtTime(vol, t + Math.max(0.02, dur - 0.06));
    g.gain.linearRampToValueAtTime(0.0001, t + Math.max(0.03, dur - 0.005));
    src.connect(g);
    g.connect(this.masterGain);
    src.start(t);
  }

  _startAtmosphereLoop() {
    if (!this.ctx || !this.doorBuffers.atmosphere || this.atmosphereSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._makeSeamlessLoopBuffer(this.doorBuffers.atmosphere, 1.2);
    src.loop = true;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24, t + 1.2);
    src.connect(g);
    g.connect(this.masterGain);
    src.start(t);
    this.atmosphereSource = src;
    this.atmosphereGain = g;
  }

  _startAlarmLoop() {
    if (!this.ctx || !this.doorBuffers.alarm) return;
    if (this.alarmSource) {
      try { this.alarmSource.stop(); } catch {}
      this.alarmSource = null;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.doorBuffers.alarm;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0.65;
    src.connect(g);
    g.connect(this.masterGain);
    src.start();
    this.alarmSource = src;
  }

  setAlarm(on) {
    this.alarmOn = !!on;
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.alarmOn) {
      this._startAlarmLoop();
    } else if (this.alarmSource) {
      try { this.alarmSource.stop(); } catch {}
      this.alarmSource = null;
    }
  }

  _startAmbience() {
    const ctx = this.ctx;
    // Deep underground concrete HVAC drone
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 135;

    const humOsc = ctx.createOscillator();
    humOsc.type = 'sine';
    humOsc.frequency.value = 50.0; // European 50Hz mains hum
    const humGain = ctx.createGain();
    humGain.gain.value = 0.014;

    this.ventGain = ctx.createGain();
    this.ventGain.gain.value = 0.018;

    src.connect(lpf);
    lpf.connect(this.ventGain);
    this.ventGain.connect(this.masterGain);

    humOsc.connect(humGain);
    humGain.connect(this.masterGain);

    src.start();
    humOsc.start();

    // Radio static bed (starts silent, enabled when radio is switched on)
    const rSrc = ctx.createBufferSource();
    rSrc.buffer = this.noiseBuffer;
    rSrc.loop = true;
    const rBand = ctx.createBiquadFilter();
    rBand.type = 'bandpass';
    rBand.frequency.value = 1450;
    rBand.Q.value = 3.2;
    this.radioGain = ctx.createGain();
    this.radioGain.gain.value = 0.0;
    rSrc.connect(rBand);
    rBand.connect(this.radioGain);
    this.radioGain.connect(this.masterGain);
    rSrc.start();
  }

  setMasterVolume(vol) {
    const clamped = Math.max(0, Math.min(1, vol));
    this.musicMaster = clamped;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.05);
    }
    if (this._musicState === 'menu' && !this.menuAudio.paused) {
      this.menuAudio.volume = Math.max(0, Math.min(1, 0.50 * clamped));
    } else if (this._musicState === 'intro' && !this.introAudio.paused) {
      this.introAudio.volume = Math.max(0, Math.min(1, 0.58 * clamped));
    } else if (this._musicState === 'outro' && !this.endChapterAudio.paused) {
      this.endChapterAudio.volume = Math.max(0, Math.min(1, 0.58 * clamped));
    }
  }

  setVentilation(on) {
    this.ventOn = on;
    if (!this.ctx || !this.ventGain) return;
    this.ventGain.gain.setTargetAtTime(on ? 0.065 : 0.008, this.ctx.currentTime, 0.25);
  }

  _startRadioSignalLoop() {
    if (!this.ctx || !this.doorBuffers.radioSignal || this.radioSignalSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._makeSeamlessLoopBuffer(this.doorBuffers.radioSignal, 0.35);
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    g.gain.linearRampToValueAtTime(0.38, this.ctx.currentTime + 0.18);
    src.connect(g);
    g.connect(this.masterGain);
    src.start();
    this.radioSignalSource = src;
    this.radioSignalGain = g;
  }

  _stopRadioSignalLoop() {
    if (!this.radioSignalSource) return;
    const src = this.radioSignalSource;
    const g = this.radioSignalGain;
    this.radioSignalSource = null;
    this.radioSignalGain = null;
    if (this.ctx && g) {
      const t = this.ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0.0001, t + 0.14);
      setTimeout(() => { try { src.stop(); } catch {} }, 170);
    } else {
      try { src.stop(); } catch {}
    }
  }

  setRadio(on) {
    this.radioOn = !!on;
    if (this.ctx && this.radioGain) {
      // Keep legacy synthesized radio static muted — replaced by RADIO_SIGNAL.mp3!
      this.radioGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.08);
    }
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.radioOn) {
      this._startRadioSignalLoop();
    } else {
      this._stopRadioSignalLoop();
    }
  }

  setLiftMoving(moving, dist = 6.0) {
    if (!this.ctx) return;
    if (moving && this.doorBuffers.liftMoving) {
      const atten = Math.max(0.08, Math.min(1.0, 1.0 - (dist - 3.0) / 22.0));
      const targetVol = 0.52 * atten;
      if (!this.liftSource) {
        const src = this.ctx.createBufferSource();
        src.buffer = this._makeSeamlessLoopBuffer(this.doorBuffers.liftMoving, 0.25);
        src.loop = true;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, this.ctx.currentTime);
        g.gain.linearRampToValueAtTime(targetVol, this.ctx.currentTime + 0.14);
        src.connect(g);
        g.connect(this.masterGain);
        src.start();
        this.liftSource = src;
        this.liftGain = g;
      } else if (this.liftGain) {
        this.liftGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.10);
      }
      this.liftMovingActive = true;
    } else if (this.liftSource) {
      const src = this.liftSource;
      const g = this.liftGain;
      this.liftSource = null;
      this.liftGain = null;
      this.liftMovingActive = false;
      if (g) {
        const t = this.ctx.currentTime;
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.linearRampToValueAtTime(0.0001, t + 0.16);
        setTimeout(() => { try { src.stop(); } catch {} }, 190);
      } else {
        try { src.stop(); } catch {}
      }
    }
  }

  _beep(freq, dur, vol = 0.08, delay = 0, type = 'square') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playFootstep(crouching = false) {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t = this.ctx.currentTime;
    this.stepToggle = !this.stepToggle;
    const isLeft = this.stepToggle;

    if (this.doorBuffers.walk1) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.doorBuffers.walk1;

      // 1. Subtle natural pitch spread (too wide sounds artificial/pitch-shifted!)
      const baseRate = isLeft ? 0.965 : 1.025;
      const jitter = (Math.random() - 0.5) * 0.045;
      src.playbackRate.value = Math.max(0.82, (crouching ? baseRate * 0.93 : baseRate) + jitter);

      // 2. Scoop out the hollow "woody" 450–800 Hz box resonance -> solid concrete/steel boot sound!
      const deWood = this.ctx.createBiquadFilter();
      deWood.type = 'peaking';
      deWood.frequency.value = isLeft ? 540 : 660;
      deWood.Q.value = 1.1;
      deWood.gain.value = -5.5;

      // Gentle low-shelf boot weight (no resonant peak!)
      const lowShelf = this.ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      lowShelf.frequency.value = 135;
      lowShelf.gain.value = isLeft ? 2.5 : 1.2;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = crouching
        ? (isLeft ? 1500 : 1800)
        : (isLeft ? (2900 + Math.random() * 400) : (3500 + Math.random() * 500));

      // 3. Natural Left/Right loudness & micro-variation
      const baseVol = crouching ? 0.16 : 0.35;
      const footWeight = isLeft ? 1.02 : 0.93;
      const volJitter = 0.93 + Math.random() * 0.14;
      const g = this.ctx.createGain();
      g.gain.value = baseVol * footWeight * volJitter;

      // 4. Subtle stereo pan + micro start-offset
      let outNode = g;
      if (typeof this.ctx.createStereoPanner === 'function') {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = isLeft ? -0.12 : 0.12;
        g.connect(panner);
        outNode = panner;
      }
      src.connect(deWood);
      deWood.connect(lowShelf);
      lowShelf.connect(lp);
      lp.connect(g);
      outNode.connect(this.masterGain);
      src.start(t, Math.random() * 0.008);
      return;
    }

    const vol = crouching ? 0.08 : 0.19;
    // Low concrete boot thud (fallback while WALK_1.ogg decodes)
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    const baseF = this.stepToggle ? 78 : 88;
    osc.frequency.setValueAtTime(baseF + Math.random() * 8, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.085);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.1);

    // Concrete grit scrape
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = crouching ? 650 : 1100 + Math.random() * 260;
    f.Q.value = 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.45, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    n.connect(f);
    f.connect(ng);
    ng.connect(this.masterGain);
    n.start(t, Math.random() * 1.5, 0.09);
  }

  playJump() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t = this.ctx.currentTime;
    if (this.doorBuffers.jump1) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.doorBuffers.jump1;
      src.playbackRate.value = 0.96 + Math.random() * 0.08;
      const g = this.ctx.createGain();
      g.gain.value = 0.72;
      src.connect(g);
      g.connect(this.masterGain);
      src.start(t);
      return;
    }
    // Procedural fallback while JUMP_1.ogg decodes
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, t);
    osc.frequency.exponentialRampToValueAtTime(165, t + 0.08);
    og.gain.setValueAtTime(0.14, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  playLand(intensity = 1.0) {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t = this.ctx.currentTime;
    const v = Math.min(1.0, Math.max(0.32, intensity));
    if (this.doorBuffers.jump2) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.doorBuffers.jump2;
      src.playbackRate.value = 0.95 + Math.random() * 0.09;
      const g = this.ctx.createGain();
      g.gain.value = 0.78 * v;
      src.connect(g);
      g.connect(this.masterGain);
      src.start(t);
      return;
    }
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.14);
    g.gain.setValueAtTime(0.32 * v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  // === GX-91 GRAVITY GUN & HEAVY CONTAINER IMPACT AUDIO ===
  playGravGun(mode = 'grab') {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t = this.ctx.currentTime;

    if (mode === 'reject') {
      this._beep(185, 0.09, 0.12, 0, 'sawtooth');
      this._beep(125, 0.12, 0.10, 0.06, 'triangle');
      return;
    }

    const buf = mode === 'grab' ? this.doorBuffers.gravGunGrab : this.doorBuffers.gravGunRelease;
    if (buf) {
      if (this._activeGravSrc) {
        try { this._activeGravSrc.stop(); } catch {}
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = mode === 'push'
        ? (0.86 + Math.random() * 0.04)
        : (0.98 + Math.random() * 0.04);
      const g = this.ctx.createGain();
      g.gain.value = mode === 'push' ? 1.05 : (mode === 'release' ? 0.85 : 0.92);
      src.connect(g);
      g.connect(this.masterGain);
      src.start(t);
      this._activeGravSrc = src;
    }

    if (mode === 'push') {
      // Heavy kinetic gravity pulse sub-thump!
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(110, t);
      sub.frequency.exponentialRampToValueAtTime(30, t + 0.22);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.45, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      sub.connect(sg);
      sg.connect(this.masterGain);
      sub.start(t);
      sub.stop(t + 0.27);
    }
  }

  playContainerFall(intensity = 1.0) {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t = this.ctx.currentTime;
    const v = Math.min(1.0, Math.max(0.35, intensity));

    if (this.doorBuffers.containerFall) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.doorBuffers.containerFall;
      src.playbackRate.value = 0.93 + Math.random() * 0.10;
      const g = this.ctx.createGain();
      g.gain.value = 1.05 * v;
      src.connect(g);
      g.connect(this.masterGain);
      src.start(t);
    }
    // Layered concrete floor impact bass thud
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(74, t);
    sub.frequency.exponentialRampToValueAtTime(24, t + 0.26);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.38 * v, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(t);
    sub.stop(t + 0.30);
  }

  playCrouch(down = true) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(down ? 580 : 420, t);
    f.frequency.linearRampToValueAtTime(down ? 360 : 620, t + 0.12);
    f.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(t, Math.random(), 0.14);
  }

  playPickup(material = 'metal') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (material === 'metal') {
      this._beep(540 + Math.random() * 140, 0.06, 0.08, 0, 'triangle');
      this._beep(1180 + Math.random() * 200, 0.045, 0.05, 0.015, 'sine');
    } else if (material === 'wood') {
      this._beep(220 + Math.random() * 40, 0.07, 0.14, 0, 'triangle');
      this._beep(140, 0.06, 0.1, 0.02, 'sine');
    } else if (material === 'plastic') {
      this._beep(420 + Math.random() * 90, 0.045, 0.09, 0, 'sine');
      this._beep(780, 0.03, 0.05, 0.018, 'triangle');
    } else {
      // paper / cloth
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 1600;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.10, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      n.connect(f);
      f.connect(g);
      g.connect(this.masterGain);
      n.start(t, Math.random(), 0.11);
    }
  }

  playDrop(material = 'metal', weight = 1.0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const factor = Math.min(1.4, 0.55 + weight * 0.08);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = material === 'metal' ? 'triangle' : 'sine';
    const f0 = material === 'metal' ? 280 : material === 'wood' ? 165 : 220;
    osc.frequency.setValueAtTime(f0 / Math.sqrt(Math.max(0.4, weight * 0.5)), t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.12 * factor);
    g.gain.setValueAtTime(0.18 * Math.min(1.2, factor), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14 * factor);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.18 * factor);
    if (material === 'metal') {
      this._beep(860 + Math.random() * 240, 0.08, 0.05, 0.01, 'sine');
    }
  }

  playHeavyStrain() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Heavy metallic/floor groan + strain thud
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(64, t);
    osc.frequency.linearRampToValueAtTime(48, t + 0.24);
    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 190;
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(lpf);
    lpf.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.30);

    // Scrape noise
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 280;
    f.Q.value = 3.0;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.14, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    n.connect(f);
    f.connect(ng);
    ng.connect(this.masterGain);
    n.start(t, Math.random(), 0.24);
  }

  playKeyClack() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    // Use exact keystroke transients in KEYBOARD_TYPING.mp3 (at 0.025s and 0.105s — zero silent tail!)
    if (this.doorBuffers.typing) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.doorBuffers.typing;
      src.playbackRate.value = 0.94 + Math.random() * 0.14;
      const g = this.ctx.createGain();
      g.gain.value = 0.82 + Math.random() * 0.16;
      src.connect(g);
      g.connect(this.masterGain);
      const onset = Math.random() < 0.65 ? 0.024 : 0.104;
      src.start(this.ctx.currentTime, onset, 0.075);
      return;
    }

    const t = this.ctx.currentTime;
    // Fallback crisp retro Tek-2 mechanical switch clack
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 2400 + Math.random() * 900;
    f.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(t, Math.random() * 1.4, 0.032);

    this._beep(180 + Math.random() * 45, 0.022, 0.09, 0, 'triangle');
  }

  playSwitch() {
    if (!this.ctx) return;
    // Heavy industrial toggle clack (double transient)
    this._beep(920, 0.022, 0.12, 0, 'square');
    this._beep(320, 0.045, 0.16, 0.025, 'triangle');
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(t, Math.random(), 0.045);
  }

  startTorchSound() {
    if (!this.ctx || this.torchNodes) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t = this.ctx.currentTime;

    // 1. Pressurized gas-flame hiss/roar (bandpass white noise)
    const hiss = this.ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    hiss.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    bp.Q.value = 0.85;
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.001, t);
    hg.gain.linearRampToValueAtTime(0.28, t + 0.15);
    hiss.connect(bp);
    bp.connect(hg);
    hg.connect(this.masterGain);
    hiss.start(t);

    // 2. High-frequency sizzling metal-cutting crackle
    const sizzle = this.ctx.createBufferSource();
    sizzle.buffer = this.noiseBuffer;
    sizzle.loop = true;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 4200;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, t);
    sg.gain.linearRampToValueAtTime(0.22, t + 0.2);
    sizzle.connect(hp);
    hp.connect(sg);
    sg.connect(this.masterGain);
    sizzle.start(t);

    this.torchNodes = { hiss, sizzle, hg, sg };
  }

  stopTorchSound() {
    if (!this.torchNodes || !this.ctx) return;
    const { hiss, sizzle, hg, sg } = this.torchNodes;
    const t = this.ctx.currentTime;
    hg.gain.setTargetAtTime(0.0001, t, 0.06);
    sg.gain.setTargetAtTime(0.0001, t, 0.06);
    setTimeout(() => {
      try { hiss.stop(); sizzle.stop(); } catch {}
    }, 220);
    this.torchNodes = null;
  }

  playMetalCrash() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t = this.ctx.currentTime;

    // Play real ELEVATOR_METALFALL.mp3 when the cut elevator hatch slams onto the cabin floor!
    if (this.doorBuffers.elevatorMetalFall) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.doorBuffers.elevatorMetalFall;
      const g = this.ctx.createGain();
      g.gain.value = 1.0;
      src.connect(g);
      g.connect(this.masterGain);
      src.start(t);
      return;
    }

    // Procedural fallback if ELEVATOR_METALFALL.mp3 is still decoding
    // Deep steel impact boom
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.45);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.65, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.58);

    // Metallic clanging harmonics (in-shaft ring!)
    for (const freq of [340, 512, 785, 1140]) {
      const m = this.ctx.createOscillator();
      m.type = 'sawtooth';
      m.frequency.setValueAtTime(freq, t);
      const mg = this.ctx.createGain();
      mg.gain.setValueAtTime(0.12, t);
      mg.gain.exponentialRampToValueAtTime(0.0005, t + 0.65);
      m.connect(mg);
      mg.connect(this.masterGain);
      m.start(t);
      m.stop(t + 0.68);
    }

    // Loud impact crash burst
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 950;
    bp.Q.value = 0.7;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.55, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    n.start(t, 0, 0.52);
  }

  playElectricSpark(distance = 3.0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (distance > 11.0) return;
    const atten = Math.max(0, 1 - distance / 11.0);
    const vol = atten * atten * 0.28;
    if (vol < 0.01) return;

    const t = this.ctx.currentTime;
    // 2-3 sharp high-voltage crackle bursts
    for (let k = 0; k < 3; k++) {
      const dt = k * (0.035 + Math.random() * 0.03);
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 2600 + Math.random() * 2400;
      hp.Q.value = 1.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol * (0.6 + Math.random() * 0.5), t + dt);
      g.gain.exponentialRampToValueAtTime(0.0005, t + dt + 0.055);
      n.connect(hp);
      hp.connect(g);
      g.connect(this.masterGain);
      n.start(t + dt, Math.random() * 1.4, 0.065);
    }
  }

  playSawSomething() {
    if (!this.ctx || !this.doorBuffers.sawSomething) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const src = this.ctx.createBufferSource();
    src.buffer = this.doorBuffers.sawSomething;
    const g = this.ctx.createGain();
    g.gain.value = 0.85;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(this.ctx.currentTime + 0.02);
  }

  playHatchLocked() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (!this.doorBuffers.hatchLocked) {
      this.playHeavyStrain();
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.doorBuffers.hatchLocked;
    const g = this.ctx.createGain();
    g.gain.value = 0.90;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(this.ctx.currentTime + 0.01);
  }

  playClosedDoorOpened() {
    if (!this.ctx || !this.doorBuffers.closedDoorOpened) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const src = this.ctx.createBufferSource();
    src.buffer = this.doorBuffers.closedDoorOpened;
    const g = this.ctx.createGain();
    g.gain.value = 0.85;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(this.ctx.currentTime + 0.02);
  }

  playSlideDoor() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (!this.doorBuffers.d3) {
      this.playDoorSequence();
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.doorBuffers.d3;
    const g = this.ctx.createGain();
    g.gain.value = 0.88;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(this.ctx.currentTime + 0.01);
  }

  /** Plays ONLY DOOR_2.mp3 (used for Droid Containment Dock shutter & Robot-welded Vault Door 2!). */
  playDoor2Only() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    for (const src of this.activeDoorSources) {
      try { src.stop(); } catch {}
    }
    this.activeDoorSources = [];

    const { d2 } = this.doorBuffers;
    if (!d2) {
      this.playVaultCreak();
      return;
    }
    const s2 = this.ctx.createBufferSource();
    s2.buffer = d2;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.92;
    s2.connect(g2);
    g2.connect(this.masterGain);
    s2.start(this.ctx.currentTime + 0.01);
    this.activeDoorSources.push(s2);
  }

  playDoorSequence() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    // Stop any previous door sequence so rapid toggles never overlap
    for (const src of this.activeDoorSources) {
      try { src.stop(); } catch {}
    }
    this.activeDoorSources = [];

    const { d1, d2 } = this.doorBuffers;
    if (!d1 && !d2) {
      // Fallback if audio files are still loading
      this.playVaultCreak();
      return;
    }

    const t0 = this.ctx.currentTime + 0.01;
    let nextT = t0;

    if (d1) {
      const s1 = this.ctx.createBufferSource();
      s1.buffer = d1;
      const g1 = this.ctx.createGain();
      g1.gain.value = 0.95;
      s1.connect(g1);
      g1.connect(this.masterGain);
      s1.start(t0);
      this.activeDoorSources.push(s1);
      nextT = t0 + d1.duration;
    }

    if (d2) {
      const s2 = this.ctx.createBufferSource();
      s2.buffer = d2;
      const g2 = this.ctx.createGain();
      g2.gain.value = 0.95;
      s2.connect(g2);
      g2.connect(this.masterGain);
      s2.start(nextT);
      this.activeDoorSources.push(s2);
    }
  }

  playDoorLockedSequence() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    for (const src of this.activeDoorSources) {
      try { src.stop(); } catch {}
    }
    this.activeDoorSources = [];

    const { locked1, locked2 } = this.doorBuffers;
    if (!locked1 && !locked2) {
      this.playHeavyStrain();
      return;
    }

    const t0 = this.ctx.currentTime + 0.01;
    let nextT = t0;

    if (locked1) {
      const dur1 = Math.min(2.1, locked1.duration);
      const s1 = this.ctx.createBufferSource();
      s1.buffer = locked1;
      const g1 = this.ctx.createGain();
      g1.gain.setValueAtTime(0.95, t0);
      if (dur1 > 0.2) {
        g1.gain.setValueAtTime(0.95, t0 + dur1 - 0.15);
        g1.gain.linearRampToValueAtTime(0.001, t0 + dur1);
      }
      s1.connect(g1);
      g1.connect(this.masterGain);
      s1.start(t0, 0, dur1);
      this.activeDoorSources.push(s1);
      nextT = t0 + dur1;
    }

    if (locked2) {
      const s2 = this.ctx.createBufferSource();
      s2.buffer = locked2;
      const g2 = this.ctx.createGain();
      g2.gain.value = 0.95;
      s2.connect(g2);
      g2.connect(this.masterGain);
      s2.start(nextT);
      this.activeDoorSources.push(s2);
    }
  }

  playVaultCreak() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.linearRampToValueAtTime(192, t + 0.18);
    osc.frequency.linearRampToValueAtTime(118, t + 0.42);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 460;
    bp.Q.value = 6.0;
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.48);
  }

  playComputerEnter() {
    if (!this.ctx) return;
    this._beep(440, 0.05, 0.06, 0, 'sine');
    this._beep(660, 0.07, 0.06, 0.06, 'sine');
    this._beep(880, 0.09, 0.05, 0.13, 'sine');
  }

  playMenuClick() {
    if (this.ctx && this.doorBuffers.menuClick) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const src = this.ctx.createBufferSource();
      src.buffer = this.doorBuffers.menuClick;
      const g = this.ctx.createGain();
      g.gain.value = 0.58;
      src.connect(g);
      g.connect(this.masterGain);
      src.start();
      return;
    }
    // Works even on the Title Screen before WebAudio AudioContext is initialized!
    if (this.menuClickHtmlAudio) {
      try {
        const clone = this.menuClickHtmlAudio.cloneNode();
        clone.volume = Math.max(0, Math.min(1, 0.55 * this.musicMaster));
        clone.play().catch(() => {});
        return;
      } catch {}
    }
    if (this.ctx) {
      this._beep(1250, 0.025, 0.07, 0, 'square');
    }
  }

  playComputerClick() {
    this.playMenuClick();
  }

  playComputerAlert(ok = true) {
    if (!this.ctx) return;
    if (ok) {
      this._beep(620, 0.06, 0.07, 0, 'triangle');
      this._beep(930, 0.10, 0.07, 0.07, 'triangle');
    } else {
      this._beep(220, 0.10, 0.09, 0, 'sawtooth');
      this._beep(175, 0.15, 0.09, 0.11, 'sawtooth');
    }
  }

  playInventoryToggle(open = true) {
    if (!this.ctx) return;
    this._beep(open ? 320 : 480, 0.05, 0.07, 0, 'sine');
    this._beep(open ? 520 : 280, 0.07, 0.07, 0.045, 'sine');
  }

  playHeal() {
    if (!this.ctx) return;
    this._beep(523, 0.08, 0.08, 0, 'triangle');
    this._beep(659, 0.08, 0.08, 0.08, 'triangle');
    this._beep(784, 0.14, 0.09, 0.16, 'triangle');
  }

  playDamage() {
    if (!this.ctx) return;
    this._beep(140, 0.14, 0.18, 0, 'sawtooth');
    this._beep(90, 0.18, 0.16, 0.06, 'triangle');
  }

  // === SCI-FI PISTOL & BALLISTIC AUDIO (powered by GUN_1.ogg + layered physical punch!) ===
  playGunshot(inLargeHall = false) {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t = this.ctx.currentTime;

    // 1. Primary GUN_1.ogg gunshot sample with slight organic pitch variation
    if (this.doorBuffers.gun1) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.doorBuffers.gun1;
      src.playbackRate.value = 0.96 + Math.random() * 0.08;
      const g = this.ctx.createGain();
      g.gain.value = 1.05;
      src.connect(g);
      g.connect(this.masterGain);
      src.start(t);

      // Subtle concrete room/hall slapback echo so the shot feels MASSIVE inside the bunker/hangar!
      const echo = this.ctx.createBufferSource();
      echo.buffer = this.doorBuffers.gun1;
      echo.playbackRate.value = src.playbackRate.value * 0.96;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = inLargeHall ? 1450 : 950;
      const eg = this.ctx.createGain();
      eg.gain.setValueAtTime(inLargeHall ? 0.34 : 0.18, t + (inLargeHall ? 0.09 : 0.045));
      eg.gain.exponentialRampToValueAtTime(0.001, t + (inLargeHall ? 0.65 : 0.28));
      echo.connect(lp);
      lp.connect(eg);
      eg.connect(this.masterGain);
      echo.start(t + (inLargeHall ? 0.085 : 0.042));
    } else {
      // Procedural fallback if GUN_1.ogg still decoding
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 0.55;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.75, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      n.start(t, 0, 0.25);
    }

    // 2. Layered Sub-Bass Chest Punch (makes every shot feel genuinely heavy & punchy!)
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, t);
    sub.frequency.exponentialRampToValueAtTime(34, t + 0.14);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.42, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(t);
    sub.stop(t + 0.19);

    // 3. Crisp Slide Blowback Mechanical Snap + Brass Shell Clink
    this._beep(2650 + Math.random() * 350, 0.025, 0.06, 0.018, 'triangle');
    setTimeout(() => {
      if (!this.ctx) return;
      this._beep(4200 + Math.random() * 700, 0.035, 0.025, 0, 'sine');
      this._beep(5600 + Math.random() * 600, 0.022, 0.018, 0.075, 'sine');
    }, 340 + Math.random() * 140);
  }

  playGunDryFire() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this._beep(1850, 0.018, 0.12, 0, 'square');
    this._beep(680, 0.024, 0.10, 0.014, 'triangle');
  }

  playGunReload() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.doorBuffers.gunReload) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.doorBuffers.gunReload;
      src.playbackRate.value = 0.98 + Math.random() * 0.04;
      const g = this.ctx.createGain();
      g.gain.value = 0.92;
      src.connect(g);
      g.connect(this.masterGain);
      src.start(this.ctx.currentTime);
      return;
    }
    // Procedural fallback if RELOAD_PISTOLE_1.ogg is still decoding
    this._beep(1150, 0.025, 0.10, 0.02, 'square');
    this._beep(420, 0.06, 0.09, 0.07, 'triangle');
    this._beep(280, 0.07, 0.16, 0.62, 'triangle');
    this._beep(960, 0.035, 0.12, 0.66, 'square');
    this._beep(1480, 0.04, 0.10, 0.96, 'sawtooth');
    this._beep(2100, 0.03, 0.13, 1.07, 'square');
    this._beep(520, 0.045, 0.14, 1.09, 'triangle');
  }

  playGunEquip() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this._beep(760, 0.03, 0.08, 0.03, 'triangle');
    this._beep(1420, 0.025, 0.09, 0.11, 'square');
  }

  playWeaponPickup() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.doorBuffers.equipItem) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.doorBuffers.equipItem;
      const g = this.ctx.createGain();
      g.gain.value = 0.92;
      src.connect(g);
      g.connect(this.masterGain);
      src.start(this.ctx.currentTime);
      return;
    }
    this.playGunEquip();
  }

  playAmmoPickup() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this._beep(820, 0.04, 0.10, 0, 'triangle');
    this._beep(1240, 0.05, 0.09, 0.05, 'triangle');
    this._beep(1680, 0.06, 0.07, 0.11, 'sine');
  }

  playBulletImpact(isMetal = false, distance = 5.0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const atten = Math.max(0.15, Math.min(1.0, 1.0 - distance / 55.0));

    // Concrete crack / metal slap
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = isMetal ? (2800 + Math.random() * 900) : (1200 + Math.random() * 600);
    f.Q.value = isMetal ? 3.5 : 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32 * atten, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (isMetal ? 0.11 : 0.085));
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(t, Math.random(), 0.12);

    if (isMetal) {
      // Crisp metallic ping / subtle ricochet whine
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const f0 = 1900 + Math.random() * 1400;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.62, t + 0.14);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.14 * atten, t);
      og.gain.exponentialRampToValueAtTime(0.0005, t + 0.16);
      osc.connect(og);
      og.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.17);
    } else {
      // Concrete thud
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.075);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.20 * atten, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      osc.connect(og);
      og.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.09);
    }
  }
}
