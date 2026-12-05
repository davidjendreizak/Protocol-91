import * as THREE from 'three';
import { Timer } from 'three/examples/jsm/misc/Timer.js';
import { SoundEngine } from './audio.js';
import { UIManager } from './ui.js';
import { PlayerController } from './player.js';
import { InteractionManager } from './interaction.js';
import { BunkerComputerOS } from './computer.js';
import { FirstPersonRig } from './viewmodel.js';
import { GravityGunController } from './gravgun.js';
import { WorkerRobotNPC } from './workerRobot.js';
import { ContainerPhysics } from './containerPhysics.js';
import { Sector4Manager } from './sector4.js';
import { HackTerminalOS } from './hackTerminal.js';
import { AttackDroneNPC } from './attackDrone.js';
import { GraphicsSettings } from './graphics/graphicsSettings.js';
import { GraphicsDebugOverlay } from './graphics/debugOverlay.js';
import {
  createConfiguredRenderer,
  applyRendererSettings,
  enforceTextureColorSpaces,
  TONE_MAPPING_DEFAULT_EXPOSURE,
} from './graphics/rendererSetup.js';
import { MaterialUpgrader } from './graphics/materialUpgrader.js';
import { LightingAndIBLManager } from './graphics/lightingAndIBL.js';
import { PostProcessingPipeline } from './graphics/postProcessing.js';
import { AtmosphereEffectsManager } from './graphics/atmosphereEffects.js';
import { createOptimizedGLTFLoader, disposeAssetLoaders } from './graphics/assetLoader.js';
import {
  SceneOptimizer,
  AdaptiveQualityManager,
  disposeObject3D,
} from './graphics/sceneOptimizer.js';
import { ArtDirectionDirector } from './graphics/artDirection.js';
import { LightmapManager } from './graphics/lightmapManager.js';
import { SurfaceStorytellingManager } from './graphics/surfaceStorytelling.js';
import { createSectorPlaqueTexture, create3DWallSign, SCIFI_PALETTE } from './graphics/scifiTheme.js';

/**
 * BUNKER 09 — Main Game Bootstrap
 * Loads the exact Blender-built stylized bunker (`bunker.glb`), matches its rich warm-industrial
 * lighting & shadows, binds the live interactive 3D CRT Computer OS onto COMPUTER_SCREEN,
 * and wires First-Person controls, audio, weight-based object physics, and fullscreen UI.
 */
class BunkerGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.graphicsSettings = new GraphicsSettings('medium');
    this.renderer = createConfiguredRenderer(this.canvas, this.graphicsSettings);
    this.materialUpgrader = new MaterialUpgrader(this.renderer, this.graphicsSettings);
    this.debugOverlay = new GraphicsDebugOverlay(this.renderer, this.graphicsSettings);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090908);

    // Phase 3: Bespoke HDR Sci-Fi Bunker/Hangar IBL + Hangar Skylight Shadows + Zone-Aware Fog
    this.lightingIBL = new LightingAndIBLManager(this.scene, this.renderer, this.graphicsSettings);
    // Phase 5: Volumetric Skylight/Shaft Godrays, GPU Dust Motes, Vent Steam & Tactical Rim-Light Shader
    this.atmosphere = new AtmosphereEffectsManager(this.scene, this.renderer, this.graphicsSettings);
    // Cycles GI Lightmaps (uv1) + Surface Storytelling Decals
    this.lightmapManager = new LightmapManager(this.renderer, this.graphicsSettings);
    this.materialUpgrader.setLightmapManager(this.lightmapManager);
    this.surfaceStory = new SurfaceStorytellingManager(this.scene, this.renderer, this.graphicsSettings);

    // Phase 7: Tightened Near/Far planes (0.08 / 115) -> +60% 24-bit depth-buffer precision, zero Z-fighting!
    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.12, 115);
    // Phase 6: Modern Three.js Timer (Page Visibility API aware -> zero tab-switch delta spikes!)
    this.timer = new Timer();
    this.sceneOptimizer = new SceneOptimizer(this.graphicsSettings);
    // Phase 7: Cohesive Art Direction, Smooth Zone Grading & Tasteful Camera Polish
    this.artDirection = new ArtDirectionDirector(this.graphicsSettings);
    this._rafId = 0;
    this._disposed = false;

    this.audio = new SoundEngine();
    this.state = {
      loaded: false,
      titleScreen: true,
      chapterIntro: false,
      menuOpen: false,
      inventoryOpen: false,
      radialOpen: false,
      notesOpen: false,
      computerMode: false,
      pointerLocked: false,
    };

    // Real 3D Bunker System States (controlled live from Computer -> System OR Wall Switches!)
    this.sysState = {
      ceiling: true,
      wall: true,
      workbench: true,
      emergency: false,
      ventilation: true,
      radio: false,
    };

    this.lights = {
      ceiling: [],
      wall: [],
      workbench: null,
      emergency: [],
      ambient: null,
      hemi: null,
    };

    this.glowMeshes = {
      ceiling: [],
      wall: [],
    };

    // Malfunctioning Middle Elevator Door & Spark Particle System
    this.brokenDoorL = null;
    this.brokenDoorR = null;
    this.brokenDoorBaseLX = 17.995;
    this.brokenDoorBaseRX = 18.805;
    this.sparkSystem = null;
    this.sparkLight = null;
    this.sparkTimer = 0.6;
    this.brokenDoorTime = 0;
    this.shaftStingerPlayed = false;

    // AAA Fixed-Count Dynamic Light Pool (ZERO shader recompilations, max 8 GPU point lights at all times!)
    this.virtualLights = []; // { pos: Vector3, color: Color, baseIntensity, distance, decay, group: 'ceiling'|'wall'|'always'|'door2'|'spark' }
    this.lightPool = [];     // Fixed array of 8 real THREE.PointLights (always visible=true!)
    this.lockedDoor2Virt = null;
    this.sparkVirt = null;
    this._tmpVec = new THREE.Vector3();
    this._sparkOrigin = new THREE.Vector3(18.4, 2.2, 2.12);
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._saveTimer = 0;
    this.SAVE_KEY = 'bunker09_save_v1';

    this.screenMesh = null;
    this.screenRaycaster = new THREE.Raycaster();
    this.mouseNDC = new THREE.Vector2();

    this.bunkerControls = {
      toggleCeilingLights: () => {
        this.sysState.ceiling = !this.sysState.ceiling;
        this._applyLightingState();
        return this.sysState.ceiling;
      },
      toggleWallLights: () => {
        this.sysState.wall = !this.sysState.wall;
        this._applyLightingState();
        return this.sysState.wall;
      },
      toggleWorkbenchLight: () => {
        this.sysState.workbench = !this.sysState.workbench;
        this._applyLightingState();
        return this.sysState.workbench;
      },
      toggleEmergency: () => {
        this.sysState.emergency = !this.sysState.emergency;
        this._applyLightingState();
        this.audio.setAlarm(this.sysState.emergency);
        return this.sysState.emergency;
      },
      toggleVentilation: () => {
        this.sysState.ventilation = !this.sysState.ventilation;
        this.audio.setVentilation(this.sysState.ventilation);
        return this.sysState.ventilation;
      },
      toggleRadio: () => {
        this.sysState.radio = !this.sysState.radio;
        this.audio.setRadio(this.sysState.radio);
        return this.sysState.radio;
      },
      unlockVaultDoor2: (fromDroid = false) => {
        this.audio.playDoor2Only();
        this.interaction.unlockAndOpenVaultDoor2(fromDroid);
        if (this.lockedDoor2Virt) {
          this.lockedDoor2Virt.color.setHex(0x22ff66);
        }
        this.ui.showToast(
          fromDroid
            ? 'SCHLEUSE SEKTOR 13 FREIGESCHWEISST — TÜR ÖFFNET SICH LANGSAM!'
            : 'SCHLEUSE SEKTOR 13 (FLOOR -2) GEÖFFNET!'
        );
      },
      getState: () => ({ ...this.sysState }),
    };

    this.ui = new UIManager(this.audio, {
      onPlay: () => {
        if (this.state.titleScreen) {
          this.ui.showMenu(false);
        } else {
          this.startOrResume();
        }
      },
      onStartFromTitle: () => this.startFromTitle(),
      onContinueFromTitle: () => this.continueFromTitle(),
      onReturnToTitle: () => this.returnToTitleMenu(),
      onCloseInventory: () => this.toggleInventory(false),
      onCloseNotes: () => this.toggleNotes(false),
      onCloseRadial: () => this.toggleRadialMenu(false),
      onRadialSelect: (action) => this._handleRadialAction(action),
      onUseItem: () => this.saveGame(),
      onDropItem: (item) => {
        this.interaction.dropFromInventory(item);
        this.saveGame();
      },
      onExitComputer: () => this.exitComputerMode(),
      onSettingChange: (key, val) => this._applySetting(key, val),
    });
    this.ui.setTitleMode(true);
    this.ui.setHasSave(this.hasSave());
    this.ui.syncGraphicsUI(this.graphicsSettings.getAll());

    this.containerPhysics = new ContainerPhysics();
    this.player = new PlayerController(this.camera, this.audio, this.ui, this.containerPhysics);
    this.computer = new BunkerComputerOS(this.audio, this.bunkerControls, () => this.exitComputerMode());
    this.viewmodel = new FirstPersonRig(this.scene, this.camera, this.renderer, this.audio, this.ui, this.player, this.materialUpgrader);
    this.viewmodel.setEnvironment(this.scene.environment);
    this.gravGun = new GravityGunController(
      this.scene,
      this.camera,
      this.renderer,
      this.audio,
      this.ui,
      this.player,
      this.viewmodel,
      this.materialUpgrader,
      this.containerPhysics
    );
    this.workerRobot = new WorkerRobotNPC(
      this.scene,
      this.audio,
      this.player,
      this.ui,
      this.containerPhysics
    );
    this.postFX = new PostProcessingPipeline(
      this.renderer,
      this.scene,
      this.camera,
      this.viewmodel,
      this.graphicsSettings,
      () => this.debugOverlay.markMainPassDone()
    );
    // Phase 6: Adaptive Quality Governor (auto-scales DPR / optional FX if FPS dips below target)
    this.adaptiveQuality = new AdaptiveQualityManager(this.graphicsSettings, (ov) => {
      applyRendererSettings(this.renderer, this.graphicsSettings, ov.dprScale);
      this.postFX?.setAdaptiveSuppressAO(ov.suppressAO);
      this.postFX?.onResize();
      this.atmosphere?.setAdaptiveSuppressGodrays(ov.suppressGodrays);
      this.atmosphere?.onResize();
    });
    this.bunkerRoot = null;

    this.interaction = new InteractionManager(
      this.scene,
      this.camera,
      this.player,
      this.audio,
      this.ui,
      this.bunkerControls,
      () => this.enterComputerMode()
    );
    this.interaction.onTorchCutSpark = (pos, count) => this._spawnSparkBurstAt(pos, count);
    this.interaction.onHandAction = (type) => this.viewmodel.triggerAction(type);
    this.interaction.onPickupPistol = () => {
      this.gravGun.setEquipped(false);
      this.viewmodel.givePistol(true, true);
      this.audio.playWeaponPickup();
      this.renderer.shadowMap.needsUpdate = true;
      this.saveGame();
    };
    this.interaction.onPickupGravGun = () => {
      this.gravGun.giveGravGun(true, true);
      this.audio.playWeaponPickup();
      this.renderer.shadowMap.needsUpdate = true;
      this.saveGame();
    };
    this.interaction.onPickupAmmo = (amount) => {
      this.viewmodel.addAmmo(amount);
      this.renderer.shadowMap.needsUpdate = true;
      this.saveGame();
    };
    this.interaction.onS4Door = (doorId) => {
      this.sector4?.interactDoor(doorId);
      this.saveGame();
    };
    this.interaction.onS4HackTerminal = (termId) => {
      this.enterHackTerminalMode(termId);
    };
    this.interaction.onActivateCorridorBattery = () => {
      this._activateCorridorBatteryPuzzle();
    };
    this.corridorPuzzle = null;

    this.activeHackTerminal = null;
    this.respawning = false;
    this.reachedCheckpoints = new Set();
    this.activeCheckpoint = {
      id: 'start',
      label: 'SECTOR 1 — START',
      pos: { x: -0.3, y: 0, z: 0.4 },
      yaw: 0.18,
    };
    this.checkpointZones = [
      { id: 'cp_hall3', label: 'SECTOR 3 — CONTAINERHALLE', check: (p) => p.y <= -6.8 && p.z <= -8.0 && p.x <= 26.0, pos: { x: 18.4, y: -7.68, z: -9.0 }, yaw: 0 },
      { id: 'cp_s4_entry', label: 'SECTOR 4 — EINGANGSHALLE', check: (p) => p.x >= 72.5 && p.x <= 91.0 && p.z >= -65.5 && p.z <= -50.0, pos: { x: 73.2, y: -7.68, z: -57.75 }, yaw: -Math.PI * 0.5 },
      { id: 'cp_s4_laser', label: 'SECTOR 4B — LASER-KORRIDOR', check: (p) => p.x >= 92.2 && p.x <= 110.5 && p.z >= -65.5 && p.z <= -50.0, pos: { x: 92.6, y: -7.68, z: -57.75 }, yaw: -Math.PI * 0.5 },
      { id: 'cp_s4_arena', label: 'SECTOR 4C — REAKTORHALLE', check: (p) => p.x >= 112.2 && p.z <= -54.0, pos: { x: 112.8, y: -7.68, z: -57.75 }, yaw: 0 },
      { id: 'cp_s4_lab', label: 'LABOR — TESTKAMMER 1', check: (p) => p.x >= 92.0 && p.z >= -48.8 && p.z <= -28.5, pos: { x: 119.4, y: -7.68, z: -48.0 }, yaw: Math.PI },
      { id: 'cp_s4_lab2', label: 'LABOR — TESTKAMMER 2 (LIFT)', check: (p) => p.x >= 92.0 && p.z >= -27.2 && p.z <= -8.5, pos: { x: 96.5, y: -7.68, z: -26.2 }, yaw: Math.PI },
      { id: 'cp_s4_lab3', label: 'LABOR — TESTKAMMER 3 (LABYRINTH)', check: (p) => p.x >= 92.0 && p.z >= -7.4 && p.z <= 11.8, pos: { x: 109.4, y: -7.68, z: -6.4 }, yaw: Math.PI },
      { id: 'cp_s4_lab4', label: 'LABOR — TESTKAMMER 4 (FINALE)', check: (p) => p.x >= 71.8 && p.x <= 91.0 && p.z >= -27.2 && p.z <= 11.8, pos: { x: 89.6, y: -7.68, z: 2.0 }, yaw: Math.PI * 0.5 },
    ];

    this._setupLighting();

    // === SECTOR -4: Maintenance Tunnel, Multi-Room Complex, Hack Terminals & Combat Drone ===
    this.sector4 = new Sector4Manager(this.scene, this.audio, this.player, this.ui, this.virtualLights);
    this.hackTerminal = new HackTerminalOS(
      this.audio,
      (doorId, termId) => {
        this.sector4.unlockDoorByHack(doorId, termId);
        this.saveGame();
      },
      () => this.exitComputerMode()
    );
    // Reactor Hall squad: 3 attack drones on staggered patrol routes
    this.attackDrone = new AttackDroneNPC(this.scene, this.audio, this.player, this.ui, this.sector4, { startIdx: 0, patrolSpeed: 3.4 });
    this.attackDrones = [
      this.attackDrone,
      new AttackDroneNPC(this.scene, this.audio, this.player, this.ui, this.sector4, { startIdx: 2, patrolSpeed: 3.1, hoverOffset: 0.35, phase: 1.7 }),
      new AttackDroneNPC(this.scene, this.audio, this.player, this.ui, this.sector4, { startIdx: 4, patrolSpeed: 3.7, hoverOffset: -0.2, phase: 3.4 }),
    ];
    // Bullet hits go to the nearest drone along the shot
    this.droneSquad = {
      checkBulletHit: (raycaster, maxDist = 80) => {
        const o = raycaster.ray.origin;
        const sorted = this.attackDrones
          .filter((d) => d.alive && d.loaded)
          .sort((a, b) => a.group.position.distanceToSquared(o) - b.group.position.distanceToSquared(o));
        for (const d of sorted) {
          const hit = d.checkBulletHit(raycaster, maxDist);
          if (hit) return hit;
        }
        return null;
      },
    };

    this.player.sector4 = this.sector4;
    this.gravGun.sector4 = this.sector4;
    this.gravGun.attackDrone = this.attackDrone;
    this.gravGun.attackDrones = this.attackDrones;

    this.sector4.onPlayerKilled = (reason) => this.killAndRespawnPlayer(reason);
    const onDroneHit = (dmg) => {
      if (this.respawning) return;
      this.ui.damage(dmg);
      this.audio.playDamage?.();
      this.player.triggerStrainShake(0.035, 0.25);
      this.audio.playElectricSpark?.(1.0);
      if (this.ui.health <= 0) {
        this.killAndRespawnPlayer('VON KAMPFDROHNE ELIMINIERT!');
      } else {
        this.ui.showToast(`LASERTREFFER! -${dmg} HP`, true);
      }
    };
    for (const d of this.attackDrones) d.onPlayerHit = onDroneHit;

    this._bindEvents();
    this._runIntroSplash();
    this._loadBunkerGLB();
    this._animate();
  }

  _runIntroSplash() {
    const splash = document.getElementById('intro-splash');
    const stage = document.getElementById('intro-logo-stage');
    const unlockPrompt = document.getElementById('intro-unlock-prompt');
    const skipHint = document.getElementById('intro-skip-hint');
    if (!splash || !stage) {
      this.audio.startMenuMusic();
      return;
    }

    let started = false;
    let finished = false;
    let canSkip = false;

    const finishSplash = () => {
      if (finished) return;
      finished = true;
      stage.classList.add('out');
      splash.classList.add('fade-out');
      // Menu theme is already playing seamlessly from the DAVJZK logo fade-in!
      this.audio.startMenuMusic();
      setTimeout(() => splash.classList.add('hidden'), 1200);
    };

    const beginLogoSequence = () => {
      if (started) return;
      started = true;
      unlockPrompt?.classList.add('hidden');
      skipHint?.classList.remove('hidden');

      // Ensure MENU_THEME_CC0.mp3 plays right as the DAVJZK logo appears and stays active in the menu!
      this.audio.startMenuMusic();

      // Cinematic timeline: DAVJZK fade in (0.35s) -> hold -> fade out (4.8s) -> reveal 3D menu (5.6s)
      setTimeout(() => stage.classList.add('visible'), 350);
      setTimeout(() => { canSkip = true; }, 900);
      setTimeout(() => { if (!finished) stage.classList.add('out'); }, 4800);
      setTimeout(() => finishSplash(), 5600);
    };

    // Try immediate autoplay; if Chrome blocks audio before first gesture, wait for 1 click/key so MENU_THEME_CC0.mp3 plays WITH the logo!
    this.audio.startMenuMusic().then((allowed) => {
      if (allowed) {
        beginLogoSequence();
      } else {
        unlockPrompt?.classList.remove('hidden');
        const onUnlock = () => {
          window.removeEventListener('pointerdown', onUnlock);
          window.removeEventListener('keydown', onUnlock);
          beginLogoSequence();
        };
        window.addEventListener('pointerdown', onUnlock);
        window.addEventListener('keydown', onUnlock);
      }
    });

    // Click or Space/Enter skips splash smoothly once the logo has started
    splash.addEventListener('click', () => {
      if (canSkip) finishSplash();
    });
    const onSkipKey = (e) => {
      if (canSkip && !finished && (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape')) {
        finishSplash();
        window.removeEventListener('keydown', onSkipKey);
      }
    };
    window.addEventListener('keydown', onSkipKey);
  }

  _setupLighting() {
    // Crisp Industrial Sci-Fi Bunker Ambient + Hemisphere
    this.lights.ambient = new THREE.AmbientLight(0xd8ece8, 0.16);
    this.scene.add(this.lights.ambient);

    this.lights.hemi = new THREE.HemisphereLight(0xdff5f2, 0x202628, 0.38);
    this.scene.add(this.lights.hemi);

    // 1. Main Room Shadow-Casting Key Light (1 crisp overhead shadow caster, cached & scaled via GraphicsSettings!)
    const mainShadowLight = new THREE.PointLight(0xe4faf6, 8.5, 14.0, 1.55);
    mainShadowLight.position.set(0.0, 2.98, 0.0);
    mainShadowLight.castShadow = true;
    this.scene.add(mainShadowLight);
    this.lights.ceiling.push(mainShadowLight);
    this.lightingIBL.registerMainShadowLight(mainShadowLight);

    // 2. Fixed 5-Slot Dynamic PointLight Pool (always visible=true -> ZERO shader recompiles & -30% PBR fragment ALU vs 8 slots!)
    for (let i = 0; i < 5; i++) {
      const pl = new THREE.PointLight(0xffffff, 0.0, 12.0, 1.65);
      pl.position.set(0, -50, 0);
      this.scene.add(pl);
      this.lightPool.push(pl);
    }

    // 3. Lightweight Virtual Light Definitions across ALL zones (Main, Corridor, FLOOR -2, Elevator Shaft)
    const addV = (x, y, z, hex, intensity, distance, decay, group) => {
      const v = {
        pos: new THREE.Vector3(x, y, z),
        color: new THREE.Color(hex),
        baseIntensity: intensity,
        distance,
        decay,
        group,
        dynIntensity: intensity,
      };
      this.virtualLights.push(v);
      return v;
    };

    // Main Room lights
    addV(-1.75, 2.96, -2.6, 0xe4faf6, 6.2, 11.5, 1.65, 'ceiling');
    addV( 1.75, 2.96, -2.6, 0xe4faf6, 6.2, 11.5, 1.65, 'ceiling');
    addV(-1.75, 2.96,  2.6, 0xe4faf6, 6.2, 11.5, 1.65, 'ceiling');
    addV( 1.75, 2.96,  2.6, 0xe4faf6, 6.2, 11.5, 1.65, 'ceiling');
    addV( 2.22, 1.15, -3.50, 0xebf0f6, 0.85, 3.0, 1.8, 'always'); // Soft clean neutral-white sci-fi terminal desk spill

    // Corridor lights (X = 4..12.2)
    addV(6.1, 2.82, -0.25, 0xe4faf6, 6.4, 9.5, 1.65, 'ceiling');
    addV(9.8, 2.82, -0.25, 0xe4faf6, 6.4, 9.5, 1.65, 'ceiling');
    this.lockedDoor2Virt = addV(11.95, 1.30, -1.62, 0xff2218, 2.2, 3.0, 1.8, 'always');
    this.batteryPackVirt = addV(8.15, 1.56, 0.96, 0xff2218, 2.8, 4.4, 1.7, 'always');
    this.pickupBatteryVirt = addV(-3.35, 0.36, -4.15, 0x22eeff, 1.9, 3.4, 1.8, 'always');

    // Elevator Hallway FLOOR -2 lights (X = 12.2..24.6)
    for (const hx of [14.8, 18.4, 22.0]) {
      addV(hx, 2.92, -0.25, 0xe0faf6, 6.8, 10.5, 1.65, 'always');
      addV(hx - 1.22, 1.24, 1.95, 0xff1e14, 1.8, 2.8, 1.8, 'always'); // Red elevator buttons
    }
    addV(16.94, 1.54, -3.55, 0x48dcff, 7.2, 7.5, 1.55, 'always'); // Giant Turbine Fan recessed shaft teal backlight
    addV(19.50, 2.15, -1.65, 0xffd699, 5.8, 9.0, 1.60, 'always'); // Warm industrial wash across Giant Fan & 3 Vertical Manifolds

    // Elevator Shaft lights (X = 16.4..20.4, Z = 2.15..5.85)
    for (const sy of [-5.0, -2.2, 0.8, 4.0, 7.2]) {
      addV(16.95, sy, 4.75, 0xdcf4ff, 6.5, 10.5, 1.65, 'always');
    }
    addV(18.4, -3.5, 4.25, 0xffe6cc, 5.8, 8.5, 1.6, 'always'); // Cabin roof highlight
    addV(18.4, -5.65, 4.45, 0xe8f6ff, 5.2, 6.0, 1.6, 'always'); // Elevator Cabin Interior ceiling light!

    // === FLOOR -3: Entry Portal Tunnel & Monumental Brutalist Container Hall Lights ===
    addV(18.4, -4.45,  0.5, 0xd4eaf8, 5.5, 10.0, 1.6, 'always'); // Entry tunnel front
    addV(18.4, -4.45, -4.2, 0xe0f0ff, 6.5, 11.0, 1.6, 'always'); // Entry tunnel portal
    // Overhead crisp cool daylight skylight pools down the 58m central cathedral spine
    for (const hz of [-12, -22, -32, -42, -52, -61]) {
      addV(18.4, 3.8, hz, 0xdcebff, 28.0, 26.0, 1.35, 'always');
    }
    // #11: Align warm sconce fill lights with actual rib bays and keep them clear of the dark pillar faces
    // (previously X=11.1/25.7 at hz=-61 sat right against the pillar left of the Sector 4 door, creating a floating bright hotspot)
    for (const hz of [-15.5, -28.5, -41.5, -54.5]) {
      addV(12.8, -4.4, hz, 0xffd296, 6.2, 12.5, 1.65, 'always');
      addV(24.0, -4.4, hz, 0xffd296, 6.2, 12.5, 1.65, 'always');
    }
    // Warm amber interior lights inside the 3 OPEN WALKABLE Sci-Fi Containers!
    addV(13.2, -6.1, -16.5, 0xffae42, 7.2, 7.5, 1.6, 'always');
    addV(23.6, -6.1, -29.0, 0xffae42, 7.2, 7.5, 1.6, 'always');
    addV(13.2, -6.1, -44.0, 0xffae42, 7.2, 7.5, 1.6, 'always');

    // Permanent FogExp2 attached from frame 0 (density=0.0001 upstairs -> lerped to 0.009 in Floor -3) => ZERO shader recompilation lag!
    this.scene.fog = new THREE.FogExp2(0x0d1218, 0.0001);

    // Malfunctioning elevator spark flash (virtual light, zero extra shader cost!)
    this.sparkVirt = addV(18.4, 2.32, 2.08, 0xffaa33, 0.0, 6.0, 1.8, 'spark');
    this.sparkVirt.dynIntensity = 0.0;

    // 1 Virtual Emergency Red Alarm Light (routed through lightPool -> zero extra PointLight shader slots!)
    const em = {
      position: new THREE.Vector3(0, 2.65, 0),
      color: new THREE.Color(0xff2a2a),
      intensity: 0.0,
      distance: 18.0,
      decay: 1.35,
    };
    this.lights.emergency.push(em);

    this._initSparkParticles();
  }

  _applyLightingState() {
    const em = this.sysState.emergency;
    if (this.lights.ambient) {
      this.lights.ambient.intensity = em ? 0.04 : (this.sysState.ceiling ? 0.05 : 0.03);
    }
    this.lights.hemi.intensity = em ? 0.12 : (this.sysState.ceiling ? 0.22 : 0.09);
    this.lights.hemi.color.setHex(em ? 0xff5a5a : 0xdfe6f2);
    this.scene.environmentIntensity = em ? 0.08 : (this.sysState.ceiling ? 0.14 : 0.07);

    this.lights.ceiling.forEach((l) => {
      l.intensity = !em && this.sysState.ceiling ? 5.4 : 0.0;
    });
    this.lights.wall.forEach((l) => {
      l.intensity = !em && this.sysState.wall ? 4.2 : (em ? 0.5 : 0.0);
    });
    if (this.lights.workbench) {
      this.lights.workbench.intensity = 0.0;
    }
    this.lights.emergency.forEach((l) => {
      l.intensity = em ? 14.0 : 0.0;
    });

    this.glowMeshes.ceiling.forEach((m) => {
      if (m.material?.emissiveIntensity !== undefined) {
        m.material.emissiveIntensity = !em && this.sysState.ceiling ? 3.5 : 0.08;
      }
    });
    this.glowMeshes.wall.forEach((m) => {
      if (m.material?.emissiveIntensity !== undefined) {
        m.material.emissiveIntensity = !em && this.sysState.wall ? 3.0 : 0.1;
      }
    });
    this.renderer.shadowMap.needsUpdate = true;
  }

  _loadBunkerGLB() {
    const loader = createOptimizedGLTFLoader(this.renderer);
    loader.load(
      './models/bunker.glb?v=9',
      (gltf) => {
        const root = gltf.scene;
        this.bunkerRoot = root;
        enforceTextureColorSpaces(root, 'bunker');
        this.scene.add(root);

        root.traverse((obj) => {
          if (!obj.isMesh) return;
          // Crucial: Exclude lamp housings/glows/rods/cages & room shell from casting shadows (prevents black shadow stripes!)
          const noShadow =
            obj.name.startsWith('ROOM_') ||
            obj.name.startsWith('CORR_') ||
            obj.name.startsWith('HALL_') ||
            obj.name.startsWith('CHALL_') ||
            obj.name.startsWith('SCIFI_') ||
            obj.name.startsWith('LIGHT_') ||
            obj.name.startsWith('MOD_Ceiling') ||
            obj.name.startsWith('MOD_SconceGlow') ||
            obj.name.startsWith('MOD_FloorGrate') ||
            obj.name.startsWith('MOD_End') ||
            obj.name.startsWith('MOD_Level12') ||
            obj.name.startsWith('MOD_Security') ||
            obj.name.includes('WindowMesh') ||
            obj.name.includes('StatusLED') ||
            obj.name.startsWith('HVAC_') ||
            obj.name.startsWith('BigPipe_');
          obj.castShadow = !noShadow;
          obj.receiveShadow = !obj.name.startsWith('LIGHT_') && !obj.name.includes('LED') && !obj.name.includes('Glow') && !obj.name.startsWith('HALL_CoveLight') && !obj.name.startsWith('HALL_ChamberLights') && !obj.name.startsWith('CHALL_Skylights') && !obj.name.startsWith('CHALL_FarPortalGlow');

          // Ensure stylized textures stay crisp with anisotropic filtering & double-sided alpha hex grilles / glass
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (mat?.map) {
              mat.map.anisotropy = 8;
            }
            if ((obj.name.includes('WindowMesh') || obj.name === 'HALL_WindowGlass') && mat) {
              mat.transparent = true;
              mat.side = THREE.DoubleSide;
              mat.depthWrite = false;
            }
            // Fast opaque glossy PBR floor (no extra Reflector pass -> silky 75+ FPS!)
            if (obj.name === 'CHALL_Floor' && mat) {
              mat.transparent = false;
              mat.opacity = 1.0;
              mat.roughness = 0.34;
              mat.metalness = 0.28;
            }
          }

          // Collect lamp glow meshes for live toggling
          if (obj.name.includes('CeilLightGlow') || obj.name.startsWith('LIGHT_CeilGlow') || obj.name.startsWith('MOD_CeilingLightStrips') || obj.name.startsWith('CORR_CeilingLightStrips')) this.glowMeshes.ceiling.push(obj);
          if (obj.name.startsWith('SCIFI_LED_') || obj.name.startsWith('SCIFI_CornerLEDs') || obj.name.startsWith('LIGHT_BulkGlow') || obj.name.startsWith('MOD_SconceGlow')) this.glowMeshes.wall.push(obj);

          if (obj.name === 'SHAFT_ElevDoor_L') {
            this.brokenDoorL = obj;
            this.brokenDoorBaseLX = obj.position.x;
            // Tuck door leaf onto the inner shaft track behind the hallway wall (Z = 2.15) so it slides cleanly into the wall pocket without clipping!
            obj.position.z = 2.205;
          }
          if (obj.name === 'SHAFT_ElevDoor_R') {
            this.brokenDoorR = obj;
            this.brokenDoorBaseRX = obj.position.x;
            obj.position.z = 2.205;
          }

          // Hide legacy 90s retro CRT computer, screen, keyboard, mouse & white Container Hall far portal glow!
          if (
            obj.name === 'DEVICE_MainComputer' ||
            obj.name === 'COMPUTER_SCREEN' ||
            obj.name === 'ITEM_Keyboard' ||
            obj.name === 'ITEM_Mouse' ||
            obj.name === 'CHALL_FarPortalGlow'
          ) {
            obj.visible = false;
            obj.position.y = -999; // Keep completely out of raycast & shadow path
          }
        });

        // Build HUGE Futuristic White Sci-Fi Terminal + Integrated Keyboard (exact reference style!)
        this._buildSciFiMainTerminal(root);

        // Upgrade FLOOR -2 Elevator Hall wall sign (HALL_FloorSign) to a real 3D recessed Swiss Sci-Fi Wall Sign!
        const floorSign = root.getObjectByName('HALL_FloorSign');
        if (floorSign && floorSign.isMesh) {
          const fsTex = createSectorPlaqueTexture(1024, 512, {
            code: 'F-2',
            title: 'FLOOR -2',
            subtext: 'SECTOR / S02 // ELEVATOR TRANSIT HALL',
            gate: 'DECK -02',
            badge: '02',
            status: 'TRANSIT',
            accentColor: SCIFI_PALETTE.yellow,
          });
          const fsMat = new THREE.MeshStandardMaterial({
            map: fsTex,
            emissive: new THREE.Color(0xd6dde4),
            emissiveMap: fsTex,
            emissiveIntensity: 0.30,
            roughness: 0.36,
            metalness: 0.12,
          });
          // Replace the flat Blender plane cleanly with our 3D machined recessed sign housing!
          floorSign.updateWorldMatrix(true, false);
          const bb = new THREE.Box3().setFromObject(floorSign);
          const sz = bb.getSize(new THREE.Vector3());
          const ctr = bb.getCenter(new THREE.Vector3());
          const sign3D = create3DWallSign(Math.max(1.2, sz.x), Math.max(0.6, sz.y), fsMat);
          sign3D.position.set(ctr.x, ctr.y, ctr.z);
          root.add(sign3D);
          floorSign.visible = false;
        }

        // Capture Giant Ventilation Turbine Rotor (FLOOR -2 North wall) for smooth live spinning!
        this.giantFanRotor = root.getObjectByName('HALL_Ind_GiantFan_Rotor') || null;

        // Phase 3: Enable Floor -3 Container shadow casting onto wet hangar floor BEFORE static batching
        this.lightingIBL.configureHallShadowCasters(root);
        // Cycles GI Lightmaps: Bind denoised uv1 lightmap atlases BEFORE static batching & MaterialUpgrader!
        this.lightmapManager.applyToBunker(root);
        // Phase 6: Zone-aware static architectural mesh batching + Zone Occlusion Culling registration
        // (Keep ceiling glows excluded; allow SCIFI_LED_* wall strips to batch per zone, then re-register!)
        const nonLedWallGlows = this.glowMeshes.wall.filter((m) => !m.name.startsWith('SCIFI_LED_'));
        this.sceneOptimizer.optimizeBunker(root, {
          excludeMeshes: [...this.glowMeshes.ceiling, ...nonLedWallGlows],
        });
        // Re-sync wall glow meshes so batched SCIFI_LED_BATCH_* strips still toggle cleanly with wall lights!
        this.glowMeshes.wall = [];
        root.traverse((obj) => {
          if (obj.isMesh && (obj.name.startsWith('SCIFI_LED_') || obj.name.startsWith('SCIFI_CornerLEDs') || obj.name.startsWith('LIGHT_BulkGlow') || obj.name.startsWith('MOD_SconceGlow'))) {
            this.glowMeshes.wall.push(obj);
          }
        });
        // Build Interactive Corridor Energy Battery Wall Pack, Droid Containment Dock Box & Start-Room Missing Battery!
        this._buildCorridorDroidPuzzle(root);
        // Phase 2: Upgrade hero PBR materials (MeshPhysicalMaterial + Clearcoat + Full-Map Anisotropy)
        this.materialUpgrader.registerRoot(root, { allowPhysical: true });

        this.interaction.registerScene(root);
        this.sector4.registerInteractables(this.interaction);
        this.containerPhysics.registerBunker(root);
        // Load & spawn our cute passive Worker Robot NPC in the Floor -3 Container Hall!
        this.workerRobot.load(this.interaction);
        // Load & spawn the hostile Combat Attack Drone in Sector -4C!
        this.attackDrone.load().then(() => {
          for (const d of this.attackDrones.slice(1)) d.cloneModelFrom(this.attackDrone);
        });
        // Pre-compile ALL WebGL shaders ONCE during load screen so walking into new rooms has ZERO stutter!
        this._updateLightPool();
        this.renderer.shadowMap.needsUpdate = true;
        this.renderer.compile(this.scene, this.camera);
        this.state.loaded = true;
        this.ui.setLoaded(true);
      },
      (xhr) => {
        if (xhr.total > 0) {
          const pct = Math.round((xhr.loaded / xhr.total) * 100);
          this.ui.setLoaded(false, `Lade 3D-Bunkerszene aus Blender... ${pct}%`);
        }
      },
      (err) => {
        console.error('Failed to load bunker.glb:', err);
        this.ui.setLoaded(false, 'Fehler beim Laden von bunker.glb!');
      }
    );
  }

  /**
   * Builds the HUGE Futuristic White Sci-Fi Main Terminal + Integrated Keyboard
   * on the start-room desk (replacing the legacy 90s beige CRT).
   * Matches the 4 reference images: chamfered white octagonal giant widescreen bezel,
   * rear side bracket handles, white pedestal tower with crimson lower stripe,
   * yellow power button, perforated side cooling grilles, and sleek backlit keyboard!
   */
  _buildSciFiMainTerminal(root) {
    const grp = new THREE.Group();
    grp.name = 'DEVICE_MainComputer';
    // Black wall-mount shelf (MOD_ComputerWallMount) top surface is at Y = 1.08, X = [1.90..2.60], Z = [-4.72..-4.15]!
    grp.position.set(2.25, 1.08, -4.48);
    root.add(grp);

    const whiteShell = new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.30, metalness: 0.14 });
    const whiteTrim = new THREE.MeshStandardMaterial({ color: 0xd8dfe6, roughness: 0.38, metalness: 0.22 });
    const seamDark = new THREE.MeshStandardMaterial({ color: 0x3b434d, roughness: 0.65, metalness: 0.35 });
    const redAccent = new THREE.MeshStandardMaterial({ color: 0xc81c1c, roughness: 0.34, metalness: 0.18 });
    const yellowBtn = new THREE.MeshStandardMaterial({ color: 0xffd21f, emissive: 0xffaa00, emissiveIntensity: 1.6, roughness: 0.25 });
    const darkGlass = new THREE.MeshStandardMaterial({ color: 0x041226, roughness: 0.14, metalness: 0.25 });
    const cyanGlow = new THREE.MeshStandardMaterial({ color: 0x48d8ff, emissive: 0x1caeff, emissiveIntensity: 3.0, roughness: 0.2 });
    const holoGlass = new THREE.MeshBasicMaterial({
      color: 0x38b6ff,
      transparent: true,
      opacity: 0.04,
      depthWrite: false,
    });
    const keyDark = new THREE.MeshStandardMaterial({ color: 0x1c2430, roughness: 0.45, metalness: 0.30 });

    const addPart = (parent, w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // -----------------------------------------------------------------------
    // 1. SLEEK WHITE SCI-FI PEDESTAL / CPU TOWER BASE (Flush on Y=1.08 shelf!)
    // -----------------------------------------------------------------------
    const pedW = 0.48, pedH = 0.34, pedD = 0.26;
    // Main white pedestal body + stepped upper neck collar (sits on rear half of shelf!)
    addPart(grp, pedW, pedH, pedD, 0, pedH * 0.5, -0.05, whiteShell);
    addPart(grp, pedW + 0.06, 0.09, pedD + 0.04, 0, pedH + 0.045, -0.04, whiteTrim);
    // Front chamfered panel plate & subtle recessed seams
    addPart(grp, pedW - 0.06, 0.18, 0.016, 0, 0.19, -0.05 + pedD * 0.5 + 0.008, whiteShell);
    addPart(grp, pedW - 0.04, 0.008, 0.012, 0, 0.285, -0.05 + pedD * 0.5 + 0.01, seamDark);
    // Bold crimson-red angular lower stripe
    addPart(grp, pedW + 0.008, 0.032, pedD + 0.008, 0, 0.085, -0.05, redAccent);
    addPart(grp, 0.20, 0.038, 0.022, 0, 0.075, -0.05 + pedD * 0.5 + 0.006, redAccent);
    // Yellow circular power button + twin dark micro-ports on upper right front
    const pwrBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.016, 16), yellowBtn);
    pwrBtn.rotation.x = Math.PI * 0.5;
    pwrBtn.position.set(0.145, 0.305, -0.05 + pedD * 0.5 + 0.008);
    grp.add(pwrBtn);
    addPart(grp, 0.024, 0.048, 0.012, 0.19, 0.305, -0.05 + pedD * 0.5 + 0.006, whiteTrim);
    addPart(grp, 0.009, 0.009, 0.016, 0.19, 0.317, -0.05 + pedD * 0.5 + 0.008, seamDark);
    addPart(grp, 0.009, 0.009, 0.016, 0.19, 0.293, -0.05 + pedD * 0.5 + 0.008, seamDark);

    // Perforated dark side cooling vent grilles on BOTH left & right sides
    for (const s of [-1, 1]) {
      addPart(grp, 0.016, 0.24, 0.085, s * (pedW * 0.5 + 0.003), 0.20, -0.01, seamDark);
      for (let v = 0; v < 5; v++) {
        addPart(grp, 0.022, 0.011, 0.070, s * (pedW * 0.5 + 0.006), 0.12 + v * 0.038, -0.01, whiteTrim);
      }
    }

    // -----------------------------------------------------------------------
    // 2. HUGE CHAMFERED WHITE WIDESCREEN SCI-FI DISPLAY (1.50m x 0.88m!)
    // -----------------------------------------------------------------------
    const monGrp = new THREE.Group();
    monGrp.position.set(0, 0.78, 0.02);
    monGrp.rotation.x = -0.10; // Slight ergonomic futuristic tilt
    grp.add(monGrp);

    const scrW = 1.36;
    const scrH = 0.76;
    const frmT = 0.065;
    const frmD = 0.085;

    // Rear white display chassis & dark inner recess backing
    addPart(monGrp, scrW + frmT * 1.4, scrH + frmT * 1.2, 0.045, 0, 0, -0.032, whiteShell);
    addPart(monGrp, scrW + 0.04, scrH + 0.04, 0.022, 0, 0, -0.006, darkGlass);

    // Sculpted white chamfered octagonal perimeter bezel (top, bottom, left, right + 4 diagonal corner guards!)
    addPart(monGrp, scrW - 0.06, frmT, frmD, 0, scrH * 0.5 + frmT * 0.42, 0.012, whiteShell);
    addPart(monGrp, scrW - 0.06, frmT, frmD, 0, -scrH * 0.5 - frmT * 0.42, 0.012, whiteShell);
    addPart(monGrp, frmT, scrH - 0.06, frmD, -scrW * 0.5 - frmT * 0.42, 0, 0.012, whiteShell);
    addPart(monGrp, frmT, scrH - 0.06, frmD, scrW * 0.5 + frmT * 0.42, 0, 0.012, whiteShell);

    // 4 Angled octagonal chamfer armor corners (signature silhouette of the reference images!)
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const cx = sx * (scrW * 0.5 + 0.005);
        const cy = sy * (scrH * 0.5 + 0.005);
        addPart(monGrp, 0.16, 0.075, frmD + 0.008, cx, cy, 0.016, whiteTrim, 0, 0, -sx * sy * Math.PI * 0.25);
      }
    }

    // Twin sculpted white rear side mounting bracket handles on left & right (Images 2, 3 & 4!)
    for (const s of [-1, 1]) {
      for (const hy of [-0.14, 0.08]) {
        addPart(monGrp, 0.11, 0.026, 0.032, s * (scrW * 0.5 + frmT + 0.045), hy, -0.045, whiteTrim, 0, s * -0.18, 0);
        addPart(monGrp, 0.026, 0.026, 0.095, s * (scrW * 0.5 + frmT + 0.088), hy, -0.085, whiteShell);
      }
    }

    // LIVE INTERACTIVE HUGE WIDESCREEN COMPUTER_SCREEN MESH (Calibrated slightly below bloom threshold -> razor-sharp clean Swiss white OS!)
    const screenMat = new THREE.MeshBasicMaterial({
      map: this.computer.texture,
      color: 0xd6dde4,
      toneMapped: false,
    });
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(scrW, scrH), screenMat);
    screenMesh.name = 'COMPUTER_SCREEN';
    screenMesh.position.set(0, 0, 0.012);
    monGrp.add(screenMesh);
    this.screenMesh = screenMesh;

    // Subtle crisp glass sheen hovering 1.6cm proud of display
    const holoPlane = new THREE.Mesh(new THREE.PlaneGeometry(scrW + 0.02, scrH + 0.02), holoGlass);
    holoPlane.position.set(0, 0, 0.028);
    holoPlane.raycast = () => {}; // Never intercept mouse clicks meant for COMPUTER_SCREEN!
    monGrp.add(holoPlane);

    // -----------------------------------------------------------------------
    // 3. INTEGRATED FUTURISTIC WHITE SCI-FI KEYBOARD, TOUCHPAD & MOUSE
    //    Resting FLUSH on top of the black wall-mount shelf (Y = 1.08, Z = -4.27)!
    // -----------------------------------------------------------------------
    const kbGrp = new THREE.Group();
    kbGrp.position.set(-0.045, 0.016, 0.21);
    kbGrp.rotation.x = 0.05; // Sleek low-profile ergonomic angle flush on shelf
    grp.add(kbGrp);

    // White chamfered aluminum-white keyboard deck + cyan underglow accent rail
    addPart(kbGrp, 0.58, 0.022, 0.21, 0, 0, 0, whiteShell);
    addPart(kbGrp, 0.56, 0.008, 0.19, 0, -0.011, 0.008, cyanGlow);
    // Recessed dark-slate keywell
    addPart(kbGrp, 0.40, 0.008, 0.155, -0.068, 0.011, -0.005, seamDark);
    // Low-profile backlit keycap rows
    for (let r = 0; r < 5; r++) {
      const kz = -0.056 + r * 0.028;
      const cols = r === 4 ? 7 : 12;
      for (let c = 0; c < cols; c++) {
        const kw = (r === 4 && c === 3) ? 0.125 : 0.026;
        const kx = (r === 4)
          ? (-0.24 + (c < 3 ? c * 0.032 : (c === 3 ? 0.145 : 0.23 + (c - 4) * 0.032)))
          : (-0.248 + c * 0.0325);
        addPart(kbGrp, kw, 0.008, 0.021, kx, 0.016, kz, keyDark);
      }
    }
    // Integrated glossy dark-blue glass touchpad with thin cyan rim on right side of keyboard!
    addPart(kbGrp, 0.125, 0.008, 0.145, 0.205, 0.012, -0.004, darkGlass);
    addPart(kbGrp, 0.128, 0.004, 0.006, 0.205, 0.015, -0.075, cyanGlow);
    addPart(kbGrp, 0.128, 0.004, 0.006, 0.205, 0.015, 0.068, cyanGlow);

    // Sleek sculpted futuristic white wireless mouse beside keyboard (flush on right edge of shelf!)
    const mouseGrp = new THREE.Group();
    mouseGrp.position.set(0.28, 0.014, 0.22);
    grp.add(mouseGrp);
    addPart(mouseGrp, 0.068, 0.024, 0.115, 0, 0, 0, whiteShell);
    addPart(mouseGrp, 0.010, 0.008, 0.032, 0, 0.013, -0.022, cyanGlow);

    // Subtle clean neutral-white screen spill illuminating the keyboard & desk!
    this._addVLight?.(2.22, 1.55, -3.75, 0xedf2f7, 2.4, 4.2);
  }

  /**
   * Builds the Corridor Energy Battery Wall Pack (South wall, 1 cell missing -> glowing RED),
   * the armored Droid Containment Dock Box directly underneath with motorized roll-up shutter,
   * and the pickupable Missing Energy Battery Cell in the Start Room Northwest corner!
   */
  _buildCorridorDroidPuzzle(root) {
    const armorLight = new THREE.MeshStandardMaterial({ color: 0xbfc7cf, roughness: 0.42, metalness: 0.35 });
    const steelMid = new THREE.MeshStandardMaterial({ color: 0x5c6670, roughness: 0.44, metalness: 0.65 });
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x1e232a, roughness: 0.52, metalness: 0.55 });
    const steelBright = new THREE.MeshStandardMaterial({ color: 0xadb8c4, roughness: 0.26, metalness: 0.82 });
    const hazardYellow = new THREE.MeshStandardMaterial({ color: 0xe6ad14, roughness: 0.38, metalness: 0.22 });
    const copperPin = new THREE.MeshStandardMaterial({ color: 0xc87832, roughness: 0.32, metalness: 0.85 });

    // Dynamic emissive materials toggled between RED (missing battery) and CYAN/GREEN (powered!)
    const packLedMat = new THREE.MeshStandardMaterial({
      color: 0xff2a1c,
      emissive: 0xff1e14,
      emissiveIntensity: 3.4,
      roughness: 0.2,
    });
    const missingRingMat = new THREE.MeshStandardMaterial({
      color: 0xff2218,
      emissive: 0xff1a10,
      emissiveIntensity: 3.6,
      roughness: 0.2,
    });
    const dockStatusMat = new THREE.MeshStandardMaterial({
      color: 0xff2218,
      emissive: 0xff1e14,
      emissiveIntensity: 3.2,
      roughness: 0.2,
    });
    const pickupCyanMat = new THREE.MeshStandardMaterial({
      color: 0x4ef0ff,
      emissive: 0x14d8ff,
      emissiveIntensity: 3.4,
      roughness: 0.18,
    });

    const addBox = (parent, w, h, d, x, y, z, mat, castShadow = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // Helper to build a single cylindrical energy battery cell (used in wall pack & pickup!)
    const buildCellVisual = (parent, x, y, z, ledMat, includeHandle = false) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      parent.add(g);

      // Brushed titanium main cylinder
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.34, 18), steelBright);
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      g.add(cyl);

      // Dark armored endcaps + industrial yellow collar rings
      for (const sy of [-1, 1]) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.042, 8), steelDark);
        cap.position.y = sy * 0.175;
        cap.castShadow = true;
        g.add(cap);

        const yRing = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.016, 16), hazardYellow);
        yRing.position.y = sy * 0.145;
        g.add(yRing);
      }

      // 4 recessed vertical glowing energy bars around circumference
      for (let i = 0; i < 4; i++) {
        const a = i * (Math.PI * 0.5);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.245, 0.018), ledMat);
        bar.position.set(Math.sin(a) * 0.052, 0, Math.cos(a) * 0.052);
        bar.rotation.y = a;
        g.add(bar);
      }

      if (includeHandle) {
        // Sleek top metal carry handle for the floor pickup cell
        addBox(g, 0.088, 0.014, 0.016, 0, 0.228, 0, steelMid);
        addBox(g, 0.014, 0.036, 0.016, -0.038, 0.212, 0, steelMid);
        addBox(g, 0.014, 0.036, 0.016, 0.038, 0.212, 0, steelMid);
      }
      return g;
    };

    // =========================================================================
    // 1. CORRIDOR WALL ENERGY BATTERY PACK (South wall, X=8.15, Y=1.58, Z=1.36)
    // =========================================================================
    const packGrp = new THREE.Group();
    packGrp.name = 'INTERACT_CorrBatteryPack';
    packGrp.position.set(8.15, 1.58, 1.36);
    packGrp.rotation.y = Math.PI; // Faces -Z into the corridor!
    root.add(packGrp);

    // Armored outer perimeter bezel & dark recessed cavity (strictly non-overlapping -> zero Z-fighting!)
    addBox(packGrp, 0.80, 0.58, 0.04, 0, 0, 0.02, armorLight);
    addBox(packGrp, 0.66, 0.44, 0.025, 0, 0, 0.0525, steelDark, false);
    // Raised top, bottom, left, right armor frame lips (sitting cleanly in front of backing plate: Z = 0.04..0.13)
    addBox(packGrp, 0.80, 0.06, 0.09, 0, 0.26, 0.085, armorLight);
    addBox(packGrp, 0.80, 0.06, 0.09, 0, -0.26, 0.085, armorLight);
    addBox(packGrp, 0.065, 0.46, 0.09, -0.3675, 0, 0.085, armorLight);
    addBox(packGrp, 0.065, 0.46, 0.09, 0.3675, 0, 0.085, armorLight);
    // Industrial yellow caution accent strip along bottom bezel
    addBox(packGrp, 0.64, 0.024, 0.014, 0, -0.26, 0.137, hazardYellow, false);
    // Top LED status bar (RED -> GREEN/CYAN!)
    addBox(packGrp, 0.58, 0.018, 0.014, 0, 0.26, 0.137, packLedMat, false);

    // 3 Battery Socket Clamps (slots at X = -0.21, 0.0, +0.21)
    for (const sx of [-0.21, 0.0, 0.21]) {
      addBox(packGrp, 0.15, 0.045, 0.13, sx, 0.20, 0.115, steelMid);
      addBox(packGrp, 0.15, 0.045, 0.13, sx, -0.20, 0.115, steelMid);
    }

    // Slots 0 & 1: Already installed battery cells (glow RED while 3rd is missing!)
    buildCellVisual(packGrp, -0.21, 0, 0.125, packLedMat, false);
    buildCellVisual(packGrp, 0.0, 0, 0.125, packLedMat, false);

    // Slot 2 (+0.21): EMPTY SOCKET with exposed copper contacts & blinking red indicator
    const emptyIndicators = new THREE.Group();
    packGrp.add(emptyIndicators);
    for (const sy of [-0.165, 0.165]) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.032, 10), copperPin);
      pin.position.set(0.21, sy, 0.125);
      emptyIndicators.add(pin);
    }
    const emptyLedRing = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.009, 8, 20), missingRingMat);
    emptyLedRing.position.set(0.21, 0.0, 0.085);
    emptyIndicators.add(emptyLedRing);

    // Hidden 3rd battery cell that snaps visibly into Slot 2 once inserted!
    const insertedCell = buildCellVisual(packGrp, 0.21, 0, 0.125, packLedMat, false);
    insertedCell.visible = false;

    // =========================================================================
    // 2. DROID CONTAINMENT DOCK BOX DIRECTLY UNDERNEATH (X=8.15, Y=0, Z=0.88)
    //    Strictly non-overlapping modular panels (ZERO Z-fighting!) & 1.00m deep
    //    so the docked robot + folded claws stay 100% enclosed behind the shutter!
    // =========================================================================
    const dockGrp = new THREE.Group();
    dockGrp.name = 'CORR_DroidDock';
    dockGrp.position.set(8.15, 0.0, 0.88);
    dockGrp.rotation.y = Math.PI; // Local +Z faces -Z into the corridor!
    root.add(dockGrp);

    const dW = 1.28, dH = 1.24, dD = 1.00;
    const roofH = 0.12;
    const wallH = dH - roofH; // 1.12m (walls stop cleanly right underneath the roof hood!)
    const pillarD = 0.10;
    const sideWallD = dD - pillarD; // 0.90m (side walls stop cleanly right behind the front pillars!)

    // Inner floor base plate (fits strictly inside walls, slightly above corridor floor to prevent Z-fighting!)
    addBox(dockGrp, dW - 0.18, 0.026, dD - 0.08, 0, 0.015, -0.02, steelDark, false);
    // Rear armor wall (fits strictly between left & right side walls, below roof!)
    addBox(dockGrp, dW - 0.16, wallH, 0.06, 0, wallH * 0.5, -dD * 0.5 + 0.03, steelDark);
    // Left & Right armored side walls (Z = -dD/2 .. +dD/2 - pillarD, Y = 0..wallH — zero overlap with pillars or roof!)
    addBox(dockGrp, 0.08, wallH, sideWallD, -dW * 0.5 + 0.04, wallH * 0.5, -pillarD * 0.5, armorLight);
    addBox(dockGrp, 0.08, wallH, sideWallD, dW * 0.5 - 0.04, wallH * 0.5, -pillarD * 0.5, armorLight);
    // Front reinforced pillars (Z = +dD/2 - pillarD .. +dD/2, Y = 0..wallH — clean flush seam with side walls!)
    addBox(dockGrp, 0.10, wallH, pillarD, -dW * 0.5 + 0.05, wallH * 0.5, dD * 0.5 - pillarD * 0.5, steelMid);
    addBox(dockGrp, 0.10, wallH, pillarD, dW * 0.5 - 0.05, wallH * 0.5, dD * 0.5 - pillarD * 0.5, steelMid);
    // Industrial yellow safety accent bars cleanly proud of front pillar face (zero coplanarity!)
    addBox(dockGrp, 0.034, 0.78, 0.016, -dW * 0.5 + 0.05, 0.54, dD * 0.5 + 0.008, hazardYellow, false);
    addBox(dockGrp, 0.034, 0.78, 0.016, dW * 0.5 - 0.05, 0.54, dD * 0.5 + 0.008, hazardYellow, false);
    // Top roof hood (Y = wallH .. dH, overhangs slightly on X & front Z for a crisp industrial cap!)
    addBox(dockGrp, dW + 0.04, roofH, dD + 0.03, 0, wallH + roofH * 0.5, 0.015, armorLight);
    // Front status bezel housing mounted cleanly in front of the roof hood (no overlap!)
    addBox(dockGrp, dW - 0.18, 0.075, 0.055, 0, wallH + roofH * 0.5, dD * 0.5 + 0.0575, steelDark);
    // Front hood status LED strip cleanly proud of bezel (RED while locked -> CYAN/GREEN when powered!)
    addBox(dockGrp, 0.86, 0.022, 0.014, 0, wallH + roofH * 0.5, dD * 0.5 + 0.092, dockStatusMat, false);

    // Twin heavy ribbed power conduit cables connecting Battery Pack (Y=1.29) -> Droid Dock Roof (Y=1.24)!
    for (const cx of [-0.22, 0.22]) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.14, 12), steelDark);
      cable.position.set(cx, dH + 0.05, -0.38);
      dockGrp.add(cable);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.024, 12), hazardYellow);
      collar.position.set(cx, dH + 0.012, -0.38);
      dockGrp.add(collar);
    }

    // Motorized Armored Roll-Up Shutter Door (anchored at top Y=1.12 so scale.y retracts cleanly into hood!)
    const shutterPivot = new THREE.Group();
    shutterPivot.position.set(0, wallH, dD * 0.5 - 0.05);
    dockGrp.add(shutterPivot);

    const shH = 1.09;
    const shW = dW - 0.21;
    // Main shutter backing plate
    addBox(shutterPivot, shW, shH, 0.026, 0, -shH * 0.5, 0, steelDark);
    // 6 horizontal ribbed armored slats cleanly proud of backing plate (zero overlap!)
    for (let i = 0; i < 6; i++) {
      const sy = -0.09 - i * 0.175;
      addBox(shutterPivot, shW - 0.02, 0.135, 0.020, 0, sy, 0.023, steelMid);
    }
    // Bold industrial yellow bottom hazard bar cleanly below slat 6 & central lock LED cleanly proud of slats!
    addBox(shutterPivot, shW - 0.02, 0.056, 0.022, 0, -1.062, 0.029, hazardYellow, false);
    addBox(shutterPivot, 0.28, 0.026, 0.014, 0, -0.44, 0.042, dockStatusMat, false);

    // =========================================================================
    // 3. MISSING ENERGY BATTERY PICKUP IN START ROOM NORTHWEST CORNER!
    // =========================================================================
    const batteryItem = new THREE.Group();
    batteryItem.name = 'ITEM_EnergyBattery';
    // Northwest corner of Start Room (open floor near entry ladder, clear of sofas & tables!)
    batteryItem.position.set(-3.35, 0.21, -4.15);
    root.add(batteryItem);
    buildCellVisual(batteryItem, 0, 0, 0, pickupCyanMat, true);

    this.corridorPuzzle = {
      powered: false,
      shutterOpen: 0, // 0 = closed, 1 = fully rolled up
      shutterPivot,
      insertedCell,
      emptyIndicators,
      packLedMat,
      missingRingMat,
      dockStatusMat,
      batteryItem,
      packGrp,
      time: 0,
    };
    // Register post-build Corridor puzzle groups for Zone Occlusion Culling (hides ~65 meshes downstairs!)
    this.sceneOptimizer.registerZoneGroup('CORR', packGrp);
    this.sceneOptimizer.registerZoneGroup('CORR', dockGrp);
  }

  _activateCorridorBatteryPuzzle(instant = false) {
    const pz = this.corridorPuzzle;
    if (!pz || pz.powered) return;
    pz.powered = true;
    pz.insertedCell.visible = true;
    pz.emptyIndicators.visible = false;

    // Flip Battery Pack & Droid Dock visuals from WARNING RED -> ELECTRIC CYAN / GREEN!
    pz.packLedMat.color.setHex(0x4ef0ff);
    pz.packLedMat.emissive.setHex(0x16dcff);
    pz.packLedMat.emissiveIntensity = 3.2;

    pz.dockStatusMat.color.setHex(0x28ff78);
    pz.dockStatusMat.emissive.setHex(0x18e864);
    pz.dockStatusMat.emissiveIntensity = 3.0;

    if (this.batteryPackVirt) {
      this.batteryPackVirt.color.setHex(0x22eeff);
      this.batteryPackVirt.baseIntensity = 2.8;
    }
    if (this.pickupBatteryVirt) {
      this.pickupBatteryVirt.baseIntensity = 0.0;
    }

    // Update hover label on battery pack
    const packEntry = this.interaction.interactables.find((e) => e.obj?.name === 'INTERACT_CorrBatteryPack');
    if (packEntry) {
      packEntry.meta.label = 'Energie-Batteriepack (Aktiv)';
      packEntry.meta.interactiveAction = 'Status prüfen';
    }

    if (instant) {
      pz.shutterOpen = 1.0;
      pz.shutterPivot.scale.y = 0.05;
      pz.shutterPivot.visible = false;
      this.workerRobot?.setReleasedPatrolState();
      return;
    }

    this.audio.playComputerAlert(true);
    this.audio.playDoor2Only();
    this.ui.showToast('ENERGIEZELLE EINGESETZT — WARTUNGSDROIDE WIRD FREIGELASSEN!');
    this.renderer.shadowMap.needsUpdate = true;

    // Release the Worker Robot from the containment dock to drive over and weld Door 2 open!
    this.workerRobot?.releaseFromDock(() => {
      this.bunkerControls.unlockVaultDoor2(true);
      this.saveGame();
    });
    this.saveGame();
  }

  _resetCorridorDroidPuzzle() {
    const pz = this.corridorPuzzle;
    if (!pz) return;
    pz.powered = false;
    pz.shutterOpen = 0;
    pz.shutterPivot.scale.y = 1.0;
    pz.shutterPivot.visible = true;
    pz.insertedCell.visible = false;
    pz.emptyIndicators.visible = true;

    pz.packLedMat.color.setHex(0xff2a1c);
    pz.packLedMat.emissive.setHex(0xff1e14);
    pz.packLedMat.emissiveIntensity = 3.4;

    pz.dockStatusMat.color.setHex(0xff2218);
    pz.dockStatusMat.emissive.setHex(0xff1e14);
    pz.dockStatusMat.emissiveIntensity = 3.2;

    if (this.batteryPackVirt) {
      this.batteryPackVirt.color.setHex(0xff2218);
      this.batteryPackVirt.baseIntensity = 2.8;
    }
    if (this.pickupBatteryVirt) {
      this.pickupBatteryVirt.pos.set(-3.35, 0.36, -4.15);
      this.pickupBatteryVirt.baseIntensity = 1.9;
    }

    const packEntry = this.interaction.interactables.find((e) => e.obj?.name === 'INTERACT_CorrBatteryPack');
    if (packEntry) {
      packEntry.meta.label = 'Energie-Batteriepack (1 Zelle fehlt)';
      packEntry.meta.interactiveAction = 'Fehlende Batterie einsetzen';
    }
    this.workerRobot?.resetToDock();
  }

  _updateCorridorDroidPuzzle(dt) {
    const pz = this.corridorPuzzle;
    if (!pz) return;
    pz.time += dt;

    if (!pz.powered) {
      // Urgent pulsing RED warning glow while the 3rd battery is missing!
      const pulse = 0.55 + 0.45 * Math.sin(pz.time * 4.8);
      const blink = Math.sin(pz.time * 7.5) > -0.15 ? 1.0 : 0.15;
      pz.packLedMat.emissiveIntensity = 2.0 + pulse * 2.2;
      pz.missingRingMat.emissiveIntensity = 0.5 + blink * 3.8;
      pz.dockStatusMat.emissiveIntensity = 1.8 + pulse * 1.8;
      if (this.batteryPackVirt) {
        this.batteryPackVirt.baseIntensity = 1.9 + pulse * 1.6;
      }
      // Track pickup battery light to its live position (or turn off once stowed!)
      if (this.pickupBatteryVirt && pz.batteryItem) {
        if (pz.batteryItem.visible) {
          this.pickupBatteryVirt.pos.set(
            pz.batteryItem.position.x,
            pz.batteryItem.position.y + 0.16,
            pz.batteryItem.position.z
          );
          this.pickupBatteryVirt.baseIntensity = 1.5 + 0.4 * Math.sin(pz.time * 3.2);
        } else {
          this.pickupBatteryVirt.baseIntensity = 0.0;
        }
      }
    } else if (pz.shutterOpen < 1.0) {
      // Smoothly roll up the armored shutter door into its top drum!
      pz.shutterOpen = Math.min(1.0, pz.shutterOpen + dt * 0.92);
      const ease = pz.shutterOpen < 0.5
        ? 2 * pz.shutterOpen * pz.shutterOpen
        : 1 - Math.pow(-2 * pz.shutterOpen + 2, 2) / 2;
      pz.shutterPivot.scale.y = Math.max(0.04, 1.0 - ease * 0.96);
      if (pz.shutterOpen >= 0.99) {
        pz.shutterPivot.visible = false;
      }
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  _safeRequestPointerLock() {
    try {
      const res = this.canvas.requestPointerLock?.();
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
    } catch {
      // Ignore pointer lock errors in restricted webviews
    }
  }

  hasSave() {
    try {
      return !!localStorage.getItem(this.SAVE_KEY);
    } catch {
      return false;
    }
  }

  saveGame() {
    if (!this.state.loaded || this.state.titleScreen) return;
    try {
      const payload = {
        v: 1,
        ts: Date.now(),
        pos: { x: this.player.pos.x, y: this.player.pos.y, z: this.player.pos.z },
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        crouching: !!this.player.crouching,
        health: this.ui.health,
        sysState: { ...this.sysState },
        shaftStingerPlayed: !!this.shaftStingerPlayed,
        corridorBatteryInserted: !!this.corridorPuzzle?.powered,
        world: this.interaction.getSaveData(),
        weapon: this.viewmodel.getSaveData(),
        gravGun: this.gravGun.getSaveData(),
        sector4: this.sector4.getSaveData(),
        checkpoint: this.activeCheckpoint,
        reachedCheckpoints: Array.from(this.reachedCheckpoints),
      };
      localStorage.setItem(this.SAVE_KEY, JSON.stringify(payload));
      this.ui.setHasSave(true);
    } catch {
      // Ignore storage quota / private-mode errors
    }
  }

  clearSave() {
    try {
      localStorage.removeItem(this.SAVE_KEY);
    } catch {}
    this.ui.setHasSave(false);
  }

  _resetGameForNewPlay() {
    this.clearSave();
    this.player.pos.set(-0.3, 0, 0.4);
    this.player.vel.set(0, 0, 0);
    this.player.yaw = 0.18;
    this.player.pitch = -0.05;
    this.player.crouching = false;
    this.player.mode = 'fps';
    this.ui.setHealth(85);
    this.shaftStingerPlayed = false;
    this.sysState = {
      ceiling: true,
      wall: true,
      workbench: true,
      emergency: false,
      ventilation: true,
      radio: false,
    };
    this._applyLightingState();
    this.audio.setAlarm(false);
    this.audio.setRadio(false);
    this.audio.setLiftMoving(false);
    this.audio.stopEndChapterMusic();
    this.interaction.resetAllState();
    this._resetCorridorDroidPuzzle();
    this.viewmodel.reset();
    this.gravGun.reset();
    if (this.lockedDoor2Virt) {
      this.lockedDoor2Virt.color.setHex(0xff2218);
    }
  }

  _loadSavedGame() {
    try {
      const raw = localStorage.getItem(this.SAVE_KEY);
      if (!raw) return false;
      const save = JSON.parse(raw);
      if (!save || !save.pos) return false;

      this.player.pos.set(save.pos.x, save.pos.y, save.pos.z);
      this.player.vel.set(0, 0, 0);
      this.player.yaw = typeof save.yaw === 'number' ? save.yaw : 0.18;
      this.player.pitch = typeof save.pitch === 'number' ? save.pitch : -0.05;
      this.player.crouching = !!save.crouching;
      this.player.mode = 'fps';

      if (typeof save.health === 'number') this.ui.setHealth(save.health);
      this.shaftStingerPlayed = !!save.shaftStingerPlayed;

      if (save.sysState) {
        this.sysState = { ...this.sysState, ...save.sysState };
        this._applyLightingState();
        this.audio.setAlarm(this.sysState.emergency);
        this.audio.setRadio(this.sysState.radio);
      }

      this.interaction.applySaveData(save.world);
      if (save.corridorBatteryInserted || save.world?.vaultDoor2Unlocked) {
        this._activateCorridorBatteryPuzzle(true);
      } else {
        this._resetCorridorDroidPuzzle();
      }
      this.viewmodel.applySaveData(save.weapon);
      this.gravGun.applySaveData(save.gravGun);
      this.sector4.applySaveData(save.sector4);
      if (save.checkpoint?.pos) this.activeCheckpoint = save.checkpoint;
      if (Array.isArray(save.reachedCheckpoints)) this.reachedCheckpoints = new Set(save.reachedCheckpoints);
      if (this.lockedDoor2Virt) {
        this.lockedDoor2Virt.color.setHex(save.world?.vaultDoor2Unlocked ? 0x22ff66 : 0xff2218);
      }
      return true;
    } catch {
      return false;
    }
  }

  continueFromTitle() {
    if (!this.state.loaded || !this.state.titleScreen || this._startingChapter) return;
    this._startingChapter = true;
    this.audio.fadeOutMenuMusic();
    this.audio.init();
    this.ui.setFade(true);

    setTimeout(() => {
      this._loadSavedGame();
      this.state.titleScreen = false;
      this.state.menuOpen = false;
      this.state.inventoryOpen = false;
      this.state.radialOpen = false;
      this.state.notesOpen = false;
      this.ui.setTitleMode(false);
      this.ui.showMenu(false, true);
      this.ui.showInventory(false);
      this.ui.showRadial(false);
      this.ui.showNotes(false);
      this.player.update(0.016, false);
      this._updateLightPool();
      this.renderer.shadowMap.needsUpdate = true;
      this._safeRequestPointerLock();
      this._startingChapter = false;
      setTimeout(() => this.ui.setFade(false), 120);
    }, 480);
  }

  returnToTitleMenu() {
    if (this.state.titleScreen) return;
    this.saveGame();
    document.exitPointerLock?.();
    this.state.menuOpen = false;
    this.state.inventoryOpen = false;
    this.state.radialOpen = false;
    this.state.notesOpen = false;
    this.state.computerMode = false;
    this.ui.showMenu(false, true);
    this.ui.showInventory(false);
    this.ui.showRadial(false);
    this.ui.showNotes(false);
    this.ui.setComputerMode(false);

    this.ui.setFade(true);
    setTimeout(() => {
      this.state.titleScreen = true;
      this._startingChapter = false;
      this.ui.setTitleMode(true);
      this.ui.setHasSave(this.hasSave());
      this.audio.startMenuMusic();
      setTimeout(() => this.ui.setFade(false), 140);
    }, 420);
  }

  startFromTitle() {
    if (!this.state.loaded || !this.state.titleScreen || this._startingChapter) return;
    this._startingChapter = true;
    this.state.chapterIntro = true;
    this._resetGameForNewPlay();

    // Fade out Menu Theme and launch INTRO_1.mp3 for the dramatic "KAPITEL 1" title card!
    this.audio.playChapterIntroMusic();
    this.audio.init();

    const card = document.getElementById('chapter-card');
    const stage = document.getElementById('chapter-stage');

    if (!card || !stage) {
      this.ui.setFade(true);
      setTimeout(() => {
        this.state.titleScreen = false;
        this.state.menuOpen = false;
        this.ui.setTitleMode(false);
        this.ui.showMenu(false, true);
        this.ui.showInventory(false);
        this.player.update(0.016, false);
        this._updateLightPool();
        this.renderer.shadowMap.needsUpdate = true;
        this._safeRequestPointerLock();
        setTimeout(() => this.ui.setFade(false), 120);
      }, 520);
      return;
    }

    card.classList.remove('hidden', 'fade-out');
    stage.classList.remove('visible', 'out');
    // Force reflow so the black fade-in transition always triggers cleanly
    void card.offsetWidth;
    card.classList.add('active');

    let enteredGame = false;
    let canSkip = false;

    const enterBunker = () => {
      if (enteredGame) return;
      enteredGame = true;
      this.state.chapterIntro = false;
      this._startingChapter = false;
      this.saveGame();
      stage.classList.add('out');
      card.classList.add('fade-out');
      this._safeRequestPointerLock();
      setTimeout(() => {
        card.classList.add('hidden');
        card.classList.remove('active', 'fade-out');
      }, 1300);
      // Let INTRO_1.mp3 bleed atmospherically into the first moments in the bunker, then fade gently
      setTimeout(() => {
        this.audio.fadeOutChapterIntroMusic(4500);
      }, 2400);
    };

    // Once the screen is pitch black, switch the 3D scene to the bunker & fade in "KAPITEL 1"
    setTimeout(() => {
      this.state.titleScreen = false;
      this.state.menuOpen = false;
      this.ui.setTitleMode(false);
      this.ui.showMenu(false, true);
      this.ui.showInventory(false);
      this.player.update(0.016, false);
      this._updateLightPool();
      this.renderer.shadowMap.needsUpdate = true;
      stage.classList.add('visible');
    }, 700);

    setTimeout(() => { canSkip = true; }, 1600);
    setTimeout(() => { if (!enteredGame) stage.classList.add('out'); }, 4700);
    setTimeout(() => enterBunker(), 5450);

    const onSkip = (e) => {
      if (!canSkip || enteredGame) return;
      if (e.type === 'keydown' && e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'Escape') return;
      window.removeEventListener('keydown', onSkip);
      card.removeEventListener('click', onSkip);
      enterBunker();
    };
    card.addEventListener('click', onSkip);
    window.addEventListener('keydown', onSkip);
  }

  startOrResume() {
    if (!this.state.loaded) return;
    this.audio.init();
    this.state.menuOpen = false;
    this.state.inventoryOpen = false;
    this.state.radialOpen = false;
    this.state.notesOpen = false;
    this.ui.showMenu(false, true);
    this.ui.showInventory(false);
    this.ui.showRadial(false);
    this.ui.showNotes(false);
    this._safeRequestPointerLock();
  }

  toggleInventory(forceState) {
    if (!this.state.loaded || this.state.menuOpen || this.state.computerMode) return;
    const next = forceState !== undefined ? forceState : !this.state.inventoryOpen;
    this.state.inventoryOpen = next;
    if (next) {
      this.state.radialOpen = false;
      this.state.notesOpen = false;
      this.ui.showRadial(false);
      this.ui.showNotes(false);
    }
    this.audio.playInventoryToggle(next);
    this.ui.showInventory(next);

    if (next) {
      document.exitPointerLock?.();
    } else {
      this._safeRequestPointerLock();
    }
  }

  toggleRadialMenu(forceState) {
    if (!this.state.loaded || this.state.titleScreen || this.state.chapterIntro || this.state.menuOpen || this.state.computerMode) return;
    const next = forceState !== undefined ? forceState : !this.state.radialOpen;
    this.state.radialOpen = next;
    if (next) {
      this.state.inventoryOpen = false;
      this.state.notesOpen = false;
      this.ui.showInventory(false);
      this.ui.showNotes(false);
    }
    this.audio.playInventoryToggle(next);
    this.ui.showRadial(next);

    if (next) {
      document.exitPointerLock?.();
    } else {
      this._safeRequestPointerLock();
    }
  }

  toggleNotes(forceState) {
    if (!this.state.loaded || this.state.menuOpen || this.state.computerMode) return;
    const next = forceState !== undefined ? forceState : !this.state.notesOpen;
    this.state.notesOpen = next;
    if (next) {
      this.state.radialOpen = false;
      this.state.inventoryOpen = false;
      this.ui.showRadial(false);
      this.ui.showInventory(false);
    }
    this.audio.playInventoryToggle(next);
    this.ui.showNotes(next);

    if (next) {
      document.exitPointerLock?.();
    } else {
      this._safeRequestPointerLock();
    }
  }

  _handleRadialAction(action) {
    this.state.radialOpen = false;
    this.ui.showRadial(false);
    if (action === 'inventory') {
      this.toggleInventory(true);
    } else if (action === 'notes') {
      this.toggleNotes(true);
    } else if (action === 'settings') {
      this.state.menuOpen = true;
      this.ui.switchMenuTab('settings');
      this.ui.showMenu(true, true);
      document.exitPointerLock?.();
    } else if (action === 'objectives') {
      this.ui.showToast('AKTUELLES ZIEL: ZUGANG ZUM FAHRSTUHLSCHACHT & KABINE FINDEN');
      this._safeRequestPointerLock();
    } else if (action === 'map') {
      this.ui.showToast('SEKTOR-KARTE: SEKTOR 09 / FLOOR -2 (ARCHIV GESPERRT)');
      this._safeRequestPointerLock();
    } else if (action === 'radio') {
      const on = this.bunkerControls.toggleRadio();
      this.ui.showToast(on ? 'FUNKGERÄT AKTIV — FREQUENZ 142.85 MHZ' : 'FUNKGERÄT STANDBY');
      this._safeRequestPointerLock();
    }
  }

  enterComputerMode() {
    if (!this.screenMesh) return;
    this.activeHackTerminal = null;
    this.state.computerMode = true;
    this.computer.setActive(true);
    this.ui.setComputerMode(true);
    document.exitPointerLock?.();

    // Compute exact visual center of huge sci-fi COMPUTER_SCREEN glass + outward normal (+Z in Three.js)
    const worldPos = new THREE.Vector3();
    new THREE.Box3().setFromObject(this.screenMesh).getCenter(worldPos);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(
      this.screenMesh.getWorldQuaternion(new THREE.Quaternion())
    ).normalize();
    this.player.enterComputer(worldPos, normal, 1.06);
  }

  enterHackTerminalMode(termId) {
    const term = this.sector4?.getTerminal(termId);
    if (!term) return;
    this.activeHackTerminal = term;
    this.state.computerMode = true;
    this.hackTerminal.openForTerminal(term);
    this.ui.setComputerMode(true);
    document.exitPointerLock?.();
    this.player.enterComputer(term.worldPos, term.normal);
  }

  exitComputerMode() {
    if (!this.state.computerMode) return;
    this.state.computerMode = false;
    if (this.activeHackTerminal) {
      this.hackTerminal.close();
      this.activeHackTerminal = null;
    } else {
      this.computer.setActive(false);
      this.computer.clearCursor();
    }
    this.ui.setComputerMode(false);
    this.audio.playComputerClick();
    this.player.exitComputer();
    this._safeRequestPointerLock();
  }

  _checkCheckpoints() {
    const p = this.player.pos;
    for (const cp of this.checkpointZones) {
      if (this.reachedCheckpoints.has(cp.id)) continue;
      if (cp.check(p)) {
        this.reachedCheckpoints.add(cp.id);
        this.activeCheckpoint = { id: cp.id, label: cp.label, pos: { ...cp.pos }, yaw: cp.yaw };
        this.audio.playComputerAlert?.(true);
        this.ui.showCheckpoint(cp.label);
        this.saveGame();
      }
    }
  }

  _checkChapter1Outro() {
    if (this.chapter1Ended || !this.sector4) return;
    const finalPuzzle = this.sector4.prismPuzzles?.find((pp) => pp.id === 'PrismPuzzle_Lab4');
    if (!finalPuzzle?.solved) return;
    const p = this.player.pos;
    // Player exits Zone E through Door_E_to_A (X=81.4, Z=-49.5) back into Zone A (Pressure Plate Platforms)!
    if (p.x >= 72.0 && p.x <= 91.0 && p.z <= -50.2 && p.z >= -65.5 && p.y <= -4.0) {
      this.chapter1Ended = true;
      this.state.menuOpen = true;
      document.exitPointerLock?.();
      this.audio.setLiftMoving(false);
      this.audio.startEndChapterMusic();
      this.ui.showChapterOutro(true, () => {
        this.audio.stopEndChapterMusic();
        this.chapter1Ended = false;
        // Proper return to the title screen (same state reset as returnToTitleMenu), otherwise
        // the player is stuck in a bare pause menu with only the fan camera and no title UI (#18)
        this.saveGame();
        document.exitPointerLock?.();
        this.state.menuOpen = false;
        this.state.inventoryOpen = false;
        this.state.radialOpen = false;
        this.state.notesOpen = false;
        this.state.computerMode = false;
        this.ui.showInventory(false);
        this.ui.showRadial(false);
        this.ui.showNotes(false);
        this.ui.setComputerMode(false);
        this.state.titleScreen = true;
        this._startingChapter = false;
        this.ui.showMenu(false, true);
        this.ui.setTitleMode(true);
        this.ui.setHasSave(this.hasSave());
        this.audio.startMenuMusic();
      });
    }
  }

  killAndRespawnPlayer(reason = 'KRITISCHER SCHADEN') {
    if (this.respawning) return;
    this.respawning = true;
    this.gravGun.releaseHeld(false);
    this.interaction.held = null;
    this.audio.playElectricSpark?.(0.5);
    this.player.triggerStrainShake(0.06, 0.35);
    this.ui.setHealth(0);
    const cp = this.activeCheckpoint || { label: 'START', pos: { x: -0.3, y: 0, z: 0.4 }, yaw: 0.18 };
    this.ui.showToast(`${reason} — RESPAWN AM CHECKPOINT (${cp.label})`, true);
    this.ui.setFade(true);

    setTimeout(() => {
      this.player.pos.set(cp.pos.x, cp.pos.y, cp.pos.z);
      this.player.vel.set(0, 0, 0);
      this.player.yaw = cp.yaw;
      this.player.pitch = -0.05;
      this.player.crouching = false;
      this.player.onGround = true;
      this.player.mode = 'fps';
      this.ui.setHealth(100);
      for (const d of this.attackDrones || []) d.resetForRespawn();
      this.saveGame();
      setTimeout(() => {
        this.ui.setFade(false);
        this.respawning = false;
      }, 220);
    }, 650);
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      applyRendererSettings(this.renderer, this.graphicsSettings, this.adaptiveQuality?.getDprScale() ?? 1.0);
      this.viewmodel.onResize();
      this.postFX?.onResize();
      this.atmosphere?.onResize();
    });

    window.addEventListener('beforeunload', () => this.saveGame());
    window.addEventListener('pagehide', () => this.dispose());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.saveGame();
    });

    document.addEventListener('pointerlockchange', () => {
      this.state.pointerLocked = document.pointerLockElement === this.canvas;
      // If user pressed ESC while playing FPS (not opening radial/inventory/notes/computer), save & show pause menu
      if (
        !this.state.pointerLocked &&
        !this.state.inventoryOpen &&
        !this.state.radialOpen &&
        !this.state.notesOpen &&
        !this.state.computerMode &&
        !this.state.titleScreen &&
        !this.state.chapterIntro &&
        this.state.loaded
      ) {
        this.saveGame();
        this.state.menuOpen = true;
        this.ui.showMenu(true, true);
      }
    });

    // Keyboard controls
    window.addEventListener('keydown', (e) => {
      if (e.repeat && (e.code === 'KeyE' || e.code === 'KeyI' || e.code === 'KeyF' || e.code === 'Tab')) return;

      // Computer Mode keyboard routing (live typing + ESC to stand up!)
      if (this.state.computerMode) {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.exitComputerMode();
          return;
        }
        if (this.activeHackTerminal) {
          if (this.hackTerminal.handleKeyDown(e)) e.preventDefault();
          return;
        }
        if (this.computer.handleKeyDown(e)) {
          e.preventDefault();
        }
        return;
      }

      // Radial Ring-Menu Toggle ('TAB')
      if (e.code === 'Tab' && !this.state.titleScreen && !this.state.chapterIntro && !this.state.menuOpen) {
        e.preventDefault();
        this.toggleRadialMenu();
        return;
      }

      // Inventory Toggle ('I')
      if (e.code === 'KeyI' && !this.state.titleScreen && !this.state.chapterIntro && !this.state.menuOpen) {
        e.preventDefault();
        this.toggleInventory();
        return;
      }

      // ESC closes open overlays (radial / inventory / notes)
      if (e.code === 'Escape') {
        if (this.state.radialOpen) {
          e.preventDefault();
          this.toggleRadialMenu(false);
          return;
        }
        if (this.state.inventoryOpen) {
          e.preventDefault();
          this.toggleInventory(false);
          return;
        }
        if (this.state.notesOpen) {
          e.preventDefault();
          this.toggleNotes(false);
          return;
        }
        if (this.state.menuOpen && !this.state.titleScreen) {
          e.preventDefault();
          this.startOrResume();
          return;
        }
        if (!this.state.titleScreen && !this.state.chapterIntro && !this.state.menuOpen && this.state.loaded) {
          e.preventDefault();
          this.saveGame();
          this.state.menuOpen = true;
          this.ui.showMenu(true, true);
          document.exitPointerLock?.();
          return;
        }
      }

      if (this.state.titleScreen || this.state.chapterIntro || this.state.menuOpen || this.state.inventoryOpen || this.state.radialOpen || this.state.notesOpen) return;

      if (e.code === 'KeyE') {
        this.interaction.pressInteract();
        return;
      }
      if (e.code === 'KeyF') {
        this.interaction.pressStow();
        return;
      }
      if (e.code === 'Digit1') {
        if (this.viewmodel.hasPistol && !this.interaction.held) {
          this.gravGun.setEquipped(false);
          const eq = this.viewmodel.equipPistol();
          this.ui.showToast(eq ? 'PX-91 PISTOLE GEZOGEN' : 'WAFFE VERSTAUT — FREIE HÄNDE');
        }
        return;
      }
      if (e.code === 'Digit2') {
        if (this.gravGun.hasGravGun && !this.interaction.held) {
          const eq = this.gravGun.toggleEquip();
          this.ui.showToast(eq ? 'GX-91 GRAVITATIONSWAFFE AKTIV' : 'GRAVITATIONSWAFFE VERSTAUT');
        }
        return;
      }
      if (e.code === 'KeyQ') {
        if (!this.interaction.held) {
          if (this.gravGun.equipped) {
            this.gravGun.setEquipped(false);
            this.ui.showToast('GRAVITATIONSWAFFE VERSTAUT — FREIE HÄNDE');
          } else if (this.viewmodel.pistolEquipped) {
            this.viewmodel.equipPistol(false);
            this.ui.showToast('WAFFE VERSTAUT — FREIE HÄNDE');
          } else if (this.viewmodel.hasPistol) {
            this.viewmodel.equipPistol(true);
            this.ui.showToast('PX-91 PISTOLE GEZOGEN');
          } else if (this.gravGun.hasGravGun) {
            this.gravGun.setEquipped(true);
            this.ui.showToast('GX-91 GRAVITATIONSWAFFE AKTIV');
          }
        }
        return;
      }
      if (e.code === 'KeyR') {
        if (this.interaction.held) {
          this.interaction.rKeyDown = true;
        } else if (this.gravGun.equipped && this.gravGun.heldEntry) {
          this.gravGun.rotateHeldPrism();
        } else if (this.viewmodel.pistolEquipped) {
          this.viewmodel.startReload();
        }
        return;
      }

      this.player.onKeyDown(e.code);
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyR') this.interaction.rKeyDown = false;
      this.player.onKeyUp(e.code);
    });

    // Mouse Move: either Computer/Touch-Terminal Screen UV Raycast OR Object Rotation OR FPS Look!
    window.addEventListener('mousemove', (e) => {
      const activeScreen = this.activeHackTerminal ? this.activeHackTerminal.screenMesh : this.screenMesh;
      if (this.state.computerMode && activeScreen) {
        const rect = this.canvas.getBoundingClientRect();
        this.mouseNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouseNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this.screenRaycaster.setFromCamera(this.mouseNDC, this.camera);
        const hits = this.screenRaycaster.intersectObject(activeScreen, false);
        if (hits.length > 0 && hits[0].uv) {
          if (this.activeHackTerminal) {
            this.hackTerminal.updateCursorUV(hits[0].uv.x, hits[0].uv.y);
          } else {
            this.computer.updateCursorUV(hits[0].uv.x, hits[0].uv.y);
          }
          this.canvas.style.cursor = 'none';
        } else {
          if (this.activeHackTerminal) this.hackTerminal.clearCursor();
          else this.computer.clearCursor();
          this.canvas.style.cursor = 'default';
        }
        return;
      }

      this.canvas.style.cursor = 'default';
      if (!this.state.pointerLocked || this.state.menuOpen || this.state.inventoryOpen || this.state.radialOpen || this.state.notesOpen) return;

      if (this.interaction.isRotatingHeld()) {
        this.interaction.onRotateMouseMove(e.movementX, e.movementY);
      } else {
        this.player.onMouseMove(e.movementX, e.movementY);
        this.viewmodel.onMouseDelta(e.movementX, e.movementY);
        this.gravGun.onMouseDelta(e.movementX, e.movementY);
      }
    });

    // Mouse Buttons: Computer Click, Hold RMB to Rotate Held Item or Aim Pistol, LMB to Toss or Fire!
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.state.computerMode) {
        if (e.button === 0) {
          if (this.activeHackTerminal) this.hackTerminal.handleClick();
          else this.computer.handleClick();
        }
        return;
      }
      if (this.state.titleScreen || this.state.chapterIntro || this.state.menuOpen || this.state.inventoryOpen || this.state.radialOpen || this.state.notesOpen) return;
      if (!this.state.pointerLocked) {
        this._safeRequestPointerLock();
        return;
      }
      if (e.button === 2) {
        if (this.interaction.held) {
          this.interaction.rmbDown = true;
        } else if (this.gravGun.equipped) {
          this.gravGun.pressSecondary(this.interaction);
        } else if (this.viewmodel.pistolEquipped) {
          this.viewmodel.adsHeld = true;
        }
      } else if (e.button === 0) {
        if (this.interaction.held) {
          this.interaction.pressThrow();
        } else if (this.gravGun.equipped) {
          this.gravGun.pressPrimary(this.interaction);
        } else if (this.viewmodel.pistolEquipped) {
          this.viewmodel.fire(this.bunkerRoot, this.interaction, this.workerRobot, this.gravGun, this.droneSquad, this.sector4?.root);
        }
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) {
        this.interaction.rmbDown = false;
        this.viewmodel.adsHeld = false;
      }
    });

    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => {
      if (!this.state.menuOpen && !this.state.inventoryOpen && !this.state.computerMode) {
        if (!this.gravGun.onWheel(e.deltaY)) {
          this.interaction.onWheel(e.deltaY);
        }
      }
    });
  }

  _initSparkParticles() {
    const count = 90;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const velocities = [];
    const life = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = 18.4;
      positions[i * 3 + 1] = -99; // hidden until spawned
      positions[i * 3 + 2] = 2.13;
      colors[i * 3] = 1.0;
      colors[i * 3 + 1] = 0.72;
      colors[i * 3 + 2] = 0.22;
      velocities.push(new THREE.Vector3());
      life[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.055,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.scene.add(points);
    this.sparkSystem = { points, geo, positions, colors, velocities, life, count };
  }

  _spawnSparkBurstAt(worldPos, n = 16) {
    if (!this.sparkSystem) return;
    const { positions, velocities, life, count } = this.sparkSystem;
    let spawned = 0;
    for (let i = 0; i < count && spawned < n; i++) {
      if (life[i] <= 0) {
        positions[i * 3] = worldPos.x + (Math.random() - 0.5) * 0.08;
        positions[i * 3 + 1] = worldPos.y + (Math.random() - 0.5) * 0.06;
        positions[i * 3 + 2] = worldPos.z + (Math.random() - 0.5) * 0.08;
        velocities[i].set(
          (Math.random() - 0.5) * 3.4,
          1.2 + Math.random() * 2.6,
          (Math.random() - 0.5) * 3.4
        );
        life[i] = 0.30 + Math.random() * 0.45;
        spawned++;
      }
    }
    if (this.sparkVirt) {
      this.sparkVirt.pos.copy(worldPos);
      this.sparkVirt.dynIntensity = 12.0 + Math.random() * 6.0;
    }
  }

  _spawnSparkBurst(n = 26) {
    if (!this.sparkSystem) return;
    const { positions, velocities, life, count } = this.sparkSystem;
    let spawned = 0;
    for (let i = 0; i < count && spawned < n; i++) {
      if (life[i] <= 0) {
        positions[i * 3] = 18.4 + (Math.random() - 0.5) * 0.55;
        positions[i * 3 + 1] = 2.28 + (Math.random() - 0.5) * 0.14;
        positions[i * 3 + 2] = 2.12 + (Math.random() - 0.5) * 0.10;
        velocities[i].set(
          (Math.random() - 0.5) * 2.8,
          -0.4 - Math.random() * 1.8,
          (Math.random() - 0.5) * 2.4
        );
        life[i] = 0.35 + Math.random() * 0.55;
        spawned++;
      }
    }
    if (this.sparkVirt && this.interaction.cabinHatch.state !== 'cutting') {
      this.sparkVirt.pos.set(18.4, 2.32, 2.08);
      this.sparkVirt.dynIntensity = 9.0 + Math.random() * 6.0;
    }
    const dist = this.camera.position.distanceTo(this._sparkOrigin);
    this.audio.playElectricSpark(dist);
  }

  _updateBrokenElevatorAndSparks(dt) {
    this.brokenDoorTime += dt;
    // Malfunctioning elevator door: left leaf jammed open ~0.48m, right leaf stutters 1/4 open -> slams back -> sparks!
    const cycle = this.brokenDoorTime % 2.8;
    let openFrac = 0.0;
    let jitter = 0.0;
    if (cycle < 0.7) {
      openFrac = cycle / 0.7; // tries to slide open ~1/4
    } else if (cycle < 1.15) {
      openFrac = 1.0;
      jitter = Math.sin(this.brokenDoorTime * 68) * 0.022; // jammed metallic stutter!
    } else if (cycle < 1.55) {
      openFrac = 1.0 - (cycle - 1.15) / 0.4; // snaps back!
    } else {
      openFrac = 0.0;
    }

    if (this.brokenDoorL) {
      // Left door jammed half-open in its wall pocket (-0.48m) + subtle twitch, keeping doorway passable!
      this.brokenDoorL.position.x = this.brokenDoorBaseLX - 0.48 - openFrac * 0.12 + jitter;
    }
    if (this.brokenDoorR) {
      // Right door stutters cleanly inside its pocket (+0.26m..+0.48m) and snaps back!
      this.brokenDoorR.position.x = this.brokenDoorBaseRX + 0.26 + openFrac * 0.22 - jitter;
    }

    // Periodic spark bursts synced to the door malfunction
    this.sparkTimer -= dt;
    if (this.sparkTimer <= 0) {
      this._spawnSparkBurst(22 + Math.floor(Math.random() * 14));
      this.sparkTimer = 1.1 + Math.random() * 1.4;
    }

    if (this.sparkVirt && this.sparkVirt.dynIntensity > 0.01) {
      this.sparkVirt.dynIntensity = Math.max(0, this.sparkVirt.dynIntensity - dt * 38.0);
    }

    if (this.sparkSystem) {
      const { geo, positions, colors, velocities, life, count } = this.sparkSystem;
      for (let i = 0; i < count; i++) {
        if (life[i] > 0) {
          life[i] -= dt;
          if (life[i] <= 0) {
            positions[i * 3 + 1] = -99;
          } else {
            velocities[i].y -= 9.2 * dt; // gravity
            positions[i * 3] += velocities[i].x * dt;
            positions[i * 3 + 1] += velocities[i].y * dt;
            positions[i * 3 + 2] += velocities[i].z * dt;
            // Bounce off hallway floor at y = 0.02
            if (positions[i * 3 + 1] < 0.02 && positions[i * 3 + 2] < 2.25) {
              positions[i * 3 + 1] = 0.02;
              velocities[i].y *= -0.42;
              velocities[i].x *= 0.72;
              velocities[i].z *= 0.72;
            }
            // Fade hot white-yellow -> deep orange
            const k = Math.min(1, life[i] * 2.0);
            colors[i * 3] = 1.0;
            colors[i * 3 + 1] = 0.35 + k * 0.55;
            colors[i * 3 + 2] = k * 0.35;
          }
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    }
  }

  _applySetting(key, val) {
    if (key === 'quality') {
      this.graphicsSettings.applyPreset(val);
      this.ui.syncGraphicsUI?.(this.graphicsSettings.getAll());
      this.renderer.shadowMap.needsUpdate = true;
    } else if (key === 'shadows') {
      this.graphicsSettings.set('shadowsEnabled', !!val);
    } else if (key === 'toneMapping') {
      this.graphicsSettings.set('toneMapping', val);
      const recExp = TONE_MAPPING_DEFAULT_EXPOSURE[val];
      if (recExp !== undefined) {
        this.graphicsSettings.set('exposure', recExp);
        this.ui.syncExposureUI?.(recExp);
      }
    } else if (key === 'exposure') {
      this.graphicsSettings.set('exposure', Number(val));
    } else if (key === 'physicalMaterials') {
      this.graphicsSettings.set('physicalMaterials', !!val);
    } else if (key === 'fog') {
      this.graphicsSettings.set('fogEnabled', !!val);
    } else if (key === 'postProcessing') {
      this.graphicsSettings.set('postProcessing', !!val);
    } else if (key === 'bloom') {
      this.graphicsSettings.set('bloomEnabled', !!val);
    } else if (key === 'ao') {
      this.graphicsSettings.set('aoEnabled', !!val);
    } else if (key === 'godrays') {
      this.graphicsSettings.set('godraysEnabled', !!val);
    } else if (key === 'dustMotes') {
      this.graphicsSettings.set('dustMotesEnabled', !!val);
    } else if (key === 'rimHighlight') {
      this.graphicsSettings.set('rimHighlightEnabled', !!val);
    } else if (key === 'occlusionCulling') {
      this.graphicsSettings.set('occlusionCulling', !!val);
    } else if (key === 'adaptiveQuality') {
      this.graphicsSettings.set('adaptiveQuality', !!val);
    } else if (key === 'cameraMotion') {
      this.graphicsSettings.set('cameraMotion', !!val);
    } else if (key === 'lightmaps') {
      this.graphicsSettings.set('lightmapsEnabled', !!val);
    } else if (key === 'surfaceDetails') {
      this.graphicsSettings.set('surfaceDetailsEnabled', !!val);
    } else if (key === 'debugOverlay') {
      this.graphicsSettings.set('debugOverlay', !!val);
    } else if (key === 'fov') {
      this.player.baseFov = val;
      this.camera.fov = val;
      this.camera.updateProjectionMatrix();
    } else if (key === 'sensitivity') {
      this.player.mouseSens = 0.0021 * val;
    } else if (key === 'volume') {
      this.audio.setMasterVolume(val);
    }
  }

  _updateLightPool() {
    // Assign the 8 closest active virtual lights to our fixed 8-slot PointLight pool.
    // Because light.visible NEVER changes, WebGL NEVER recompiles shaders -> ZERO room-entry stutter!
    const camPos = this.camera.position;
    const em = this.sysState.emergency;
    const ceilOn = this.sysState.ceiling;

    // Score each virtual light by squared distance (active lights only)
    const scored = [];
    for (let i = 0; i < this.virtualLights.length; i++) {
      const vl = this.virtualLights[i];
      let inten = vl.baseIntensity;
      if (vl.group === 'ceiling') inten = (!em && ceilOn) ? vl.baseIntensity : 0;
      else if (vl.group === 'spark') inten = vl.dynIntensity;
      if (inten <= 0.01) continue;

      const d2 = camPos.distanceToSquared(vl.pos);
      // Smooth distance fade so swaps at the horizon are completely invisible
      const maxR = vl.distance + 8.0;
      if (d2 > maxR * maxR) continue;
      scored.push({ vl, inten, d2 });
    }

    // Include dynamic FX virtual lights (muzzle flash, GravGun, robot weld/eye, drone visor, emergency)
    // with priority so we need ONLY 6 real THREE.PointLights in the entire WebGL shader (50% less lighting ALU!)
    const dynFxLights = [
      this.viewmodel?.worldMuzzleLight,
      this.gravGun?.worldBeamLight,
      this.workerRobot?.expLight,
      this.workerRobot?.eyeLight,
      ...this.attackDrones.map((d) => d.visorLight),
      ...(this.lights.emergency || []),
    ];
    for (let i = 0; i < dynFxLights.length; i++) {
      const fx = dynFxLights[i];
      if (!fx || fx.intensity <= 0.05) continue;
      const d2 = camPos.distanceToSquared(fx.position);
      const maxR = (fx.distance || 12) + 8.0;
      if (d2 > maxR * maxR) continue;
      scored.push({
        vl: { pos: fx.position, color: fx.color, distance: fx.distance || 12, decay: fx.decay || 1.6 },
        inten: fx.intensity,
        d2: d2 - 10000, // Priority over static ambient lights when firing/welding/glowing!
      });
    }

    scored.sort((a, b) => a.d2 - b.d2);

    for (let i = 0; i < this.lightPool.length; i++) {
      const pl = this.lightPool[i];
      if (i < scored.length) {
        const { vl, inten } = scored[i];
        pl.position.copy(vl.pos);
        pl.color.copy(vl.color);
        pl.intensity = inten;
        pl.distance = vl.distance;
        pl.decay = vl.decay;
      } else {
        pl.intensity = 0.0;
      }
    }
  }

  _animate(timestamp) {
    if (this._disposed) return;
    this._rafId = requestAnimationFrame((ts) => this._animate(ts));
    this.timer.update(timestamp);
    const dt = Math.min(0.05, Math.max(0.0001, this.timer.getDelta()));

    // Live FPS Counter (updated every 0.25s for clean readability)
    this._fpsFrames++;
    this._fpsAccum += dt;
    if (this._fpsAccum >= 0.25) {
      const fps = this._fpsFrames / this._fpsAccum;
      const ms = (this._fpsAccum / this._fpsFrames) * 1000;
      this.ui.updateFPS(fps, ms);
      this._fpsFrames = 0;
      this._fpsAccum = 0;
    }

    const paused = this.state.titleScreen || this.state.menuOpen || this.state.inventoryOpen || this.state.radialOpen || this.state.notesOpen;

    // Periodic auto-save every 5 seconds during active gameplay
    if (!paused && this.state.loaded && !this.state.chapterIntro) {
      this._saveTimer += dt;
      if (this._saveTimer >= 5.0) {
        this._saveTimer = 0;
        this.saveGame();
      }
    }

    if (this.state.titleScreen) {
      // Live 3D Intro Camera: cinematic slow handheld drift looking at the Giant Spinning Turbine Fan in FLOOR -2!
      const t = performance.now() * 0.00055;
      this.camera.position.set(
        17.85 + Math.sin(t) * 0.16,
        1.58 + Math.cos(t * 1.3) * 0.04,
        0.85 + Math.sin(t * 0.7) * 0.08
      );
      this.camera.lookAt(16.94, 1.54, -3.55);
    } else {
      // Phase 7: Restrained FPS camera dynamics (strafe roll, sprint FOV, landing dip, micro-breathing)
      const camOffsets = this.artDirection.updateCameraPolish(dt, {
        active: !paused && !this.state.computerMode && this.player.mode === 'fps',
        strafeInput: this.player.getStrafeInput(),
        isSprinting: this.player.isSprinting(),
        onGround: this.player.onGround,
        velY: this.player.vel.y,
        adsBlend: this.player.adsBlend,
        crouching: this.player.crouching,
      });
      // Prevent player<->held-container collision feedback loop while carrying with Grav-Gun!
      this.player.ignoreContainerObj = this.gravGun.heldEntry?.obj || null;
      this.player.update(dt, paused, camOffsets);
    }
    this._updateLightPool();
    this.audio.updateComputerProximity(this.camera.position);
    this.audio.updateContainerAmbience(this.player.pos, this.state.titleScreen);
    this.audio.updateVentilatorProximity(this.player.pos, this.state.titleScreen, this.sysState.emergency);
    this.interaction.update(dt, !paused && !this.state.computerMode && this.player.mode === 'fps');
    this.computer.tick(dt);
    this.hackTerminal.tick(dt);
    if (!paused && !this.state.titleScreen) {
      this.sector4.update(dt, this.player.pos, this.gravGun);
      this._checkCheckpoints();
      this._checkChapter1Outro();
    }
    for (const d of this.attackDrones) d.update(dt, paused || this.state.titleScreen);
    this._updateBrokenElevatorAndSparks(dt);
    this._updateCorridorDroidPuzzle(dt);
    // Spin the Giant Industrial Ventilation Turbine opposite the FLOOR -2 elevators!
    if (this.giantFanRotor) {
      const fanSpeed = this.sysState.emergency ? 0.42 : 1.15;
      this.giantFanRotor.rotation.z += dt * fanSpeed;
    }

    // Phase 3: Zone-aware custom Sci-Fi IBL, Floor -3 skylight shadows & atmospheric FogExp2!
    const inHall = (this.player.pos.y <= -6.1 && this.player.pos.z <= -3.0);
    this.workerRobot.update(dt, {
      playerPos: this.player.pos,
      inHall,
      paused: paused || this.state.titleScreen,
    });
    this.lightingIBL.updatePerFrame(dt, {
      playerPos: this.player.pos,
      inHall,
      ceilingOn: this.sysState.ceiling,
      emergency: this.sysState.emergency,
      hemiLight: this.lights.hemi,
      ambientLight: this.lights.ambient,
    });
    this.lightmapManager.update(dt, {
      ceilingOn: this.sysState.ceiling,
      emergency: this.sysState.emergency,
    });
    this.surfaceStory.updateZoneVisibility(this.player.pos, {
      titleScreen: this.state.titleScreen,
    });

    // Phase 5: Volumetric Light Shafts, GPU Dust Motes, Steam Wisps & Tactical Fresnel Rim-Light!
    this.atmosphere.update(dt, {
      playerPos: this.player.pos,
      inHall,
      ceilingOn: this.sysState.ceiling,
      emergency: this.sysState.emergency,
      hoveredEntry: (!paused && !this.state.computerMode && this.player.mode === 'fps') ? this.interaction.hovered : null,
      titleScreen: this.state.titleScreen,
    });

    // Re-render shadow maps ONLY when dynamic geometry is actually moving (never spam during static emergency!)
    if (
      this.interaction.vaultDoor1.phase !== 'idle' ||
      this.interaction.vaultDoor2.phase !== 'idle' ||
      this.interaction.held ||
      this.gravGun.heldEntry ||
      this.gravGun.dynamicBodies.length > 0
    ) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    // One-shot suspense stinger when player approaches/enters the elevator shaft and looks down into it!
    if (!this.shaftStingerPlayed && !paused) {
      const p = this.player.pos;
      if (p.x >= 16.4 && p.x <= 20.4 && p.z >= 1.35 && p.y > -2.0) {
        const fwd = this._tmpVec.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
        if (fwd.y < -0.32 && (p.z > 2.10 || fwd.z > 0.25)) {
          this.shaftStingerPlayed = true;
          this.audio.playSawSomething();
        }
      }
    }

    // Subtle emergency red pulse when Notstrom-Modus is active
    if (this.sysState.emergency) {
      const pulse = 9.0 + Math.sin(performance.now() * 0.0045) * 6.0;
      this.lights.emergency.forEach((l) => (l.intensity = pulse));
    }

    // Update Rigged First-Person Hands, Sci-Fi Pistol & World Combat FX!
    const showHands = !this.state.titleScreen && !this.state.chapterIntro && !this.state.computerMode && this.player.mode === 'fps';
    const horizSpeed = Math.hypot(this.player.vel.x, this.player.vel.z);
    this.viewmodel.update(dt, {
      active: showHands && !paused,
      isMoving: horizSpeed > 0.35,
      moveSpeed: horizSpeed,
      isCrouching: this.player.crouching,
      onGround: this.player.onGround,
      heldEntry: this.interaction.held,
      hoveredEntry: this.interaction.hovered,
      inBigHall: inHall,
      ceilingOn: this.sysState.ceiling,
      emergency: this.sysState.emergency,
      gravGunEquipped: this.gravGun.equipped,
    });
    this.gravGun.update(dt, {
      active: showHands && !paused,
      isMoving: horizSpeed > 0.35,
      moveSpeed: horizSpeed,
    });
    this.ui.setCrosshairADS(this.viewmodel.adsBlend > 0.45);

    // Phase 6: Zone Occlusion Culling & Adaptive Quality Governor
    const zoneVisChanged = this.sceneOptimizer.updateZoneOcclusion(this.player.pos, {
      titleScreen: this.state.titleScreen,
      vaultDoor2Open: this.player.vaultDoor2Open,
    });
    if (zoneVisChanged) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.adaptiveQuality.update(dt, paused || !this.state.loaded || this.state.chapterIntro);

    const p = this.player.pos;
    const inS4 = (p.x > 26.5 && p.y <= -4.0);
    const zoneKey = this.state.titleScreen
      ? 'HALL2'
      : (inHall ? 'HALL3' : (p.y <= -2.5 ? 'SHAFT' : (p.x > 12.2 ? 'HALL2' : (p.x > 4.0 ? 'CORR' : 'MAIN'))));
    const zoneLabel = inS4
      ? 'SECTOR 4 COMPLEX'
      : (inHall
        ? 'SECTOR 3 HANGAR'
        : (p.y <= -2.5 ? 'ELEVATOR SHAFT' : (p.x > 12.2 ? 'SECTOR 1 ELEVATOR HALL' : (p.x > 4.0 ? 'SECTOR 1 CORRIDOR' : 'SECTOR 1 START'))));

    // Phase 7: Unified Art-Style Zone Grading + Emergency HUD theme sync
    this.artDirection.updateArtStyle(dt, {
      zoneKey,
      emergency: this.sysState.emergency,
      postFX: this.postFX,
    });

    this.debugOverlay.beginFrame();
    this.postFX.render(dt, {
      showViewmodel: showHands,
      emergency: this.sysState.emergency,
      inHall,
    });
    const saved = this.sceneOptimizer.stats.drawCallsSaved;
    const occlTag = this.graphicsSettings.get('occlusionCulling') ? 'OCCL' : 'NO-OCCL';
    const adaptTag = this.adaptiveQuality.getStatusLabel();
    this.debugOverlay.endFrame(dt, zoneLabel, `-${saved}DC · ${occlTag} · ${adaptTag}`);
  }

  /**
   * Phase 6: Complete WebGL memory cleanup (geometries, materials, textures, render targets, decoders).
   */
  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this.timer?.dispose();
    this.artDirection?.dispose();
    this.lightmapManager?.dispose();
    this.surfaceStory?.dispose();
    this.adaptiveQuality?.dispose();
    this.atmosphere?.dispose();
    this.postFX?.dispose();
    this.lightingIBL?.dispose();
    this.viewmodel?.dispose();
    this.gravGun?.dispose();
    this.computer?.texture?.dispose();
    if (this.sparkSystem) {
      this.sparkSystem.geo?.dispose();
      this.sparkSystem.points?.material?.dispose();
    }
    disposeObject3D(this.scene);
    disposeAssetLoaders();
    this.renderer?.dispose();
  }
}

function isMobileDevice() {
  const ua = navigator.userAgent || '';
  const mobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const coarseTouch = window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth < 1024;
  return mobileUA || coarseTouch;
}

if (isMobileDevice()) {
  document.getElementById('mobile-block')?.classList.remove('hidden');
  document.getElementById('intro-splash')?.classList.add('hidden');
  document.getElementById('title-overlay')?.classList.add('hidden');
} else {
  window.__bunkerGame = new BunkerGame();
  // DEV-only debug teleport: open  http://localhost:5173/#tp=x,y,z,yaw,pitch  (stripped from production builds)
  if (import.meta.env.DEV) {
    let lastTp = '';
    setInterval(() => {
      const m = location.hash.match(/tp=([^&]+)/);
      if (!m || m[1] === lastTp) return;
      lastTp = m[1];
      const [x, y, z, yaw = 0, pitch = 0] = m[1].split(',').map(Number);
      const g = window.__bunkerGame;
      g.player.pos.set(x, y, z);
      g.player.vel.set(0, 0, 0);
      g.player.yaw = yaw;
      g.player.pitch = pitch;
    }, 400);
  }
}
