import * as THREE from 'three';

/**
 * Full Bunker Interaction & Weight-Based Physics System:
 * - Every single prop/furniture/device in the bunker has a realistic weight (kg), German name, material & description.
 * - Light & Medium objects (<= 16 kg): press E to pick up into mid-air with smooth spring physics!
 *   Hold RMB or R + move mouse to rotate freely in 3D; Mouse Wheel adjusts distance; E drops gently; LMB tosses; F stows into Inventory!
 * - Heavy / Large objects (> 16 kg): pressing E tries to lift them -> micro-budge wobble, camera strain shake, heavy groan sound & "ZU SCHWER!" feedback!
 * - Interactive Devices: Main Computer (E zooms camera to live CRT), Light Switch, Vault Wheel, Pipe Valve, Military Radio, Hotplate, Mini-Fridge!
 */

const MAX_LIFT_WEIGHT = 16.5;

export function classifyBunkerObject(rootName) {
  const n = rootName;

  // Interactive special devices
  if (n === 'DEVICE_MainComputer' || n === 'COMPUTER_SCREEN') {
    return {
      label: 'Veltrax Bunker-Terminal',
      weight: 22.0,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Computer benutzen',
      deviceType: 'computer',
    };
  }
  if (n.startsWith('INTERACT_LightSwitch') || n.startsWith('LightSwitch_')) {
    return {
      label: 'Haupt-Lichtschalter',
      weight: 0.4,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Deckenlicht umschalten',
      deviceType: 'light_switch',
    };
  }
  if (n.startsWith('VAULT1_') && !n.includes('Frame') && !n.includes('StatusLED')) {
    return {
      label: 'Schleuse Sektor 12 (Panzertür)',
      weight: 480.0,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Schleuse öffnen',
      deviceType: 'vault_door_1',
    };
  }
  if (n.startsWith('VAULT2_') && !n.includes('Frame')) {
    return {
      label: 'Schleuse Sektor 13 (Verriegelt)',
      weight: 480.0,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Handrad prüfen',
      deviceType: 'vault_door_2_locked',
    };
  }
  if (n.startsWith('INTERACT_VaultWheel') || n === 'DEVICE_VaultDoor' || n.startsWith('VaultBar_')) {
    return {
      label: 'Bunker-Panzertür & Handrad',
      weight: 480.0,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Handrad drehen',
      deviceType: 'vault_wheel',
    };
  }
  if (n.startsWith('INTERACT_PipeValve') || n.startsWith('PipeValve_')) {
    return {
      label: 'Hauptrohr-Ventil',
      weight: 18.0,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Ventil drehen',
      deviceType: 'pipe_valve',
    };
  }
  if (n === 'DEVICE_MilitaryRadio') {
    return {
      label: 'Militärfunkgerät NF-34',
      weight: 24.5,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Funkgerät umschalten',
      deviceType: 'radio',
    };
  }
  if (n === 'DEVICE_Hotplate') {
    return {
      label: 'Doppel-Kochplatte',
      weight: 6.2,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Kochplatte schalten',
      deviceType: 'hotplate',
    };
  }
  if (n === 'INTERACT_CabinHatch') {
    return {
      label: 'Fahrstuhl-Notausstiegsluke (Verschweißt)',
      weight: 45.0,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Mit Schneidbrenner aufschneiden',
      deviceType: 'cabin_hatch',
    };
  }
  if (n === 'INTERACT_EntryLadder' || n === 'SCIFI_EntryCeilingHatch') {
    return {
      label: 'Einstiegsschacht (Versiegelt)',
      weight: 120.0,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Leiter prüfen',
      deviceType: 'entry_ladder_sealed',
    };
  }
  if (n === 'INTERACT_ShaftLadder') {
    return {
      label: 'Schachtleiter (Aufzugschacht)',
      weight: 85.0,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Festhalten (W/S Klettern, E Loslassen)',
      deviceType: 'shaft_ladder',
    };
  }
  if (n === 'SCIFI_AccessHatch') {
    return {
      label: 'Access Hatch (Bodenluke)',
      weight: 95.0,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Luke prüfen',
      deviceType: 'access_hatch',
    };
  }
  if (n === 'INTERACT_CorrBatteryPack') {
    return {
      label: 'Energie-Batteriepack (1 Zelle fehlt)',
      weight: 65.0,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Fehlende Batterie einsetzen',
      deviceType: 'corr_battery_pack',
    };
  }
  if (n === 'INTERACT_CodeNote') {
    return {
      label: 'Gelbe Haftnotiz',
      weight: 0.01,
      liftable: false,
      storable: false,
      material: 'paper',
      interactiveAction: 'Notiz lesen',
      deviceType: 'code_note',
    };
  }
  if (n === 'DEVICE_MiniFridge') {
    return {
      label: 'Retro-Minikühlschrank',
      weight: 42.0,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Notiz lesen / Prüfen',
      deviceType: 'fridge',
    };
  }
  if (n === 'ITEM_GravGun') {
    return {
      label: 'GX-91 Gravitationswaffe',
      weight: 4.8,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'GX-91 Gravitationswaffe aufnehmen & ausrüsten',
      deviceType: 'pickup_gravgun',
    };
  }
  if (n === 'ITEM_SciFiPistol') {
    return {
      label: 'PX-91 Sci-Fi Pistole',
      weight: 1.35,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'PX-91 Pistole aufnehmen & ausrüsten',
      deviceType: 'pickup_pistol',
    };
  }
  if (n.startsWith('ITEM_AmmoPack_')) {
    return {
      label: '10mm Kinetic Munition (+12)',
      weight: 0.45,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Munition aufnehmen (+12 Schuss)',
      deviceType: 'pickup_ammo',
    };
  }
  if (n === 'DEVICE_Tek2Terminal') {
    return {
      label: 'HKAS Code-Terminal',
      weight: 38.0,
      liftable: false,
      storable: false,
      material: 'metal',
      interactiveAction: 'Code-Walze prüfen',
      deviceType: 'tek2',
    };
  }

  // Pickupable ITEMS (with weights, categories, tactical FUI codes, healing & descriptions!)
  const items = [
    [/^ITEM_EnergyBattery/, { label: 'Energie-Batteriezelle', weight: 2.10, category: 'tech', catLabel: 'Energie', icon: 'BT-03', material: 'metal', storable: true, description: 'Geladene Hochleistungs-Energiezelle. Passt in den freien Schacht des roten Batteriepacks im Verbindungsgang.' }],
    [/^ITEM_Blowtorch/, { label: 'Schneidbrenner (Autogen)', weight: 3.20, category: 'tool', catLabel: 'Werkzeug', icon: 'TH-01', material: 'metal', storable: true, description: 'Industrieller Schneidbrenner mit voller Gasflasche. Kann verschweißte Metallluken (z. B. das Fahrstuhldach) aufschneiden.' }],
    [/^ITEM_Can_Tomato/, { label: 'Tomatensuppe (Dose)', weight: 0.45, category: 'food', catLabel: 'Vorrat', icon: 'FD-01', heal: 20, material: 'metal', description: 'Klassische Bunker-Konserve ("TOMATTO SOUPP"). Nahrhaft und lange haltbar.' }],
    [/^ITEM_Can_Beans/, { label: 'Schweinefleisch & Bohnen', weight: 0.48, category: 'food', catLabel: 'Vorrat', icon: 'FD-02', heal: 22, material: 'metal', description: 'Deftige Bohnen-Konserve mit hohem Brennwert.' }],
    [/^ITEM_Can_Peas/, { label: 'Grüne Erbsen (Dose)', weight: 0.42, category: 'food', catLabel: 'Vorrat', icon: 'FD-03', heal: 16, material: 'metal', description: 'Konservierte Erbsen aus dem Bunker-Lager.' }],
    [/^ITEM_Can_Soda/, { label: 'Soditude Mint-Soda', weight: 0.35, category: 'food', catLabel: 'Getränk', icon: 'DR-01', heal: 12, material: 'metal', description: 'Erfrischende Dose "SODITUDE Mint Edition".' }],
    [/^ITEM_OrangeJuice/, { label: 'Orangensaft (Karton)', weight: 0.55, category: 'food', catLabel: 'Getränk', icon: 'DR-02', heal: 18, material: 'paper', description: 'Vitaminreicher Orangensaft — 500 ml.' }],
    [/^ITEM_WaterBottle/, { label: 'Wasserflasche (Blau)', weight: 1.05, category: 'food', catLabel: 'Getränk', icon: 'DR-03', heal: 15, material: 'plastic', description: 'Gefiltertes Trinkwasser für den Notfall.' }],
    [/^ITEM_MRE/, { label: 'MRE Notration', weight: 0.65, category: 'food', catLabel: 'Vorrat', icon: 'MR-01', heal: 30, material: 'paper', description: 'Militärische "Meal Ready to Eat" Feldration.' }],
    [/^ITEM_EnergyBar/, { label: 'Energy Bar (Nuss-Schoko)', weight: 0.15, category: 'food', catLabel: 'Vorrat', icon: 'FD-04', heal: 14, material: 'paper', description: 'Kompakter Energieriegel für schnelle Ausdauer.' }],
    [/^ITEM_Medkit/, { label: 'BER Medical Kit', weight: 1.85, category: 'food', catLabel: 'Medizin', icon: 'MD-01', heal: 45, material: 'paper', description: 'Wilderness Edition Erste-Hilfe-Tasche. Stellt +45 HP wieder her.' }],
    [/^ITEM_Plate/, { label: 'Emaille-Teller', weight: 0.30, category: 'tool', catLabel: 'Haushalt', icon: 'EQ-01', material: 'plastic', description: 'Leichter Campingteller vom Esstisch.' }],
    [/^ITEM_CookingPot/, { label: 'Kochtopf', weight: 1.40, category: 'tool', catLabel: 'Haushalt', icon: 'EQ-02', material: 'metal', description: 'Robuster Stieltopf für die elektrische Kochplatte.' }],
    [/^ITEM_Hammer/, { label: 'Klauenhammer', weight: 0.95, category: 'tool', catLabel: 'Werkzeug', icon: 'TL-01', material: 'wood', description: 'Schwerer Werkbank-Hammer mit Gummigriff.' }],
    [/^ITEM_Screwdriver/, { label: 'Schraubendreher', weight: 0.25, category: 'tool', catLabel: 'Werkzeug', icon: 'TL-02', material: 'plastic', description: 'Roter Schlitz-Schraubendreher von der Werkbank.' }],
    [/^ITEM_Wrench/, { label: 'Maulschlüssel', weight: 0.60, category: 'tool', catLabel: 'Werkzeug', icon: 'TL-03', material: 'metal', description: 'Stahl-Maulschlüssel für Rohrleitungen und Maschinen.' }],
    [/^ITEM_TapeBlue/, { label: 'Blaues Klebeband', weight: 0.22, category: 'tool', catLabel: 'Werkzeug', icon: 'TL-04', material: 'paper', description: 'Starkes Maler- & Reparaturband.' }],
    [/^ITEM_Flashlight/, { label: 'Taschenlampe', weight: 0.45, category: 'tool', catLabel: 'Werkzeug', icon: 'LT-01', material: 'metal', description: 'Robuste Bunker-Taschenlampe aus Metall.' }],
    [/^ITEM_PencilCup/, { label: 'Veltrax Stiftebecher', weight: 0.32, category: 'tool', catLabel: 'Büro', icon: 'EQ-03', material: 'plastic', description: 'Veltrax-Bürobecher mit Stiften und Lineal.' }],
    [/^ITEM_PCB/, { label: 'Platine (Mainboard)', weight: 0.55, category: 'tech', catLabel: 'Elektronik', icon: 'EL-01', material: 'plastic', description: 'Grüne Ersatz-Hauptplatine mit CPU-Lüfter und Speicherbänken.' }],
    [/^ITEM_Floppy/, { label: '3,5"-Diskette (Rot)', weight: 0.05, category: 'tech', catLabel: 'Datenträger', icon: 'DS-01', material: 'plastic', description: 'Rote System-Diskette für das Veltrax-Terminal.' }],
    [/^ITEM_HardDrive/, { label: 'Festplatte (Backup)', weight: 0.62, category: 'tech', catLabel: 'Elektronik', icon: 'DS-02', material: 'metal', description: 'Interne Sicherungsfestplatte aus Sektor 09.' }],
    [/^ITEM_Keyboard/, { label: 'Veltrax Tastatur', weight: 1.35, category: 'tech', catLabel: 'Elektronik', icon: 'IO-01', material: 'plastic', description: 'Mechanische Terminal-Tastatur von Veltrax Dynamics.' }],
    [/^ITEM_Mouse/, { label: 'Retro-Maus', weight: 0.18, category: 'tech', catLabel: 'Elektronik', icon: 'IO-02', material: 'plastic', description: 'Kugelmaus mit rotem Scrollrad.' }],
    [/^ITEM_RadioMic/, { label: 'Funk-Tischmikrofon', weight: 0.85, category: 'tech', catLabel: 'Elektronik', icon: 'CM-01', material: 'metal', description: 'Metall-Standmikrofon für das Militärfunkgerät.' }],
    [/^ITEM_Binder/, { label: 'Aktenordner', weight: 1.25, category: 'tech', catLabel: 'Dokumente', icon: 'DC-01', material: 'paper', description: 'Schwarzer Bunker-Aktenordner mit farbigen Registern.' }],
    [/^ITEM_PaperStack/, { label: 'Verschnürter Papierstapel', weight: 2.40, category: 'tech', catLabel: 'Dokumente', icon: 'DC-02', material: 'paper', description: 'Bündel aus Bauplänen und Wartungsprotokollen.' }],
    [/^ITEM_PaintBucket/, { label: 'Farbeimer (Rot)', weight: 5.80, category: 'tool', catLabel: 'Material', icon: 'MT-01', material: 'plastic', description: 'Halbvoller roter Farbeimer — spürbar schwer!' }],
    [/^ITEM_CarBattery/, { label: '12V Autobatterie', weight: 14.20, category: 'tech', catLabel: 'Energie', icon: 'PW-12', material: 'metal', description: 'Schwere 12V-Notstrombatterie (14,2 kg). Gerade noch tragbar!' }],
    [/^ITEM_WoodChair/, { label: 'Holzstuhl', weight: 6.50, category: 'tool', catLabel: 'Möbel', icon: 'FN-01', material: 'wood', storable: false, description: 'Abgenutzter Bunker-Holzstuhl. Kann getragen und gedreht werden!' }],
  ];

  for (const [rx, info] of items) {
    if (rx.test(n)) {
      return {
        storable: info.storable !== undefined ? info.storable : info.weight <= 6.5,
        liftable: info.weight <= MAX_LIFT_WEIGHT,
        ...info,
      };
    }
  }

  // Heavy / Non-liftable Furniture & Equipment (Player CAN try pressing E -> heavy strain!)
  const heavy = [
    [/^FURN_KitchenCounter/, { label: 'Küchenzeile & Spüle', weight: 145.0, material: 'wood' }],
    [/^FURN_MilitaryLocker/, { label: 'Militär-Metallspind', weight: 88.0, material: 'metal' }],
    [/^FURN_ComputerDesk/, { label: 'Stahl-Computertisch', weight: 76.0, material: 'metal' }],
    [/^FURN_CotBed/, { label: 'Bunker-Feldbett', weight: 64.0, material: 'metal' }],
    [/^FURN_Workbench/, { label: 'Schwere Werkbank & Schraubstock', weight: 185.0, material: 'metal' }],
    [/^FURN_StorageRack/, { label: 'Schwerlast-Lagerregal', weight: 95.0, material: 'metal' }],
    [/^FURN_DiningTable/, { label: 'Massiver Holztisch', weight: 46.0, material: 'wood' }],
    [/^FURN_WallShelf/, { label: 'Wandregal (verschraubt)', weight: 32.0, material: 'wood' }],
    [/^CHALL_HalfCont_/, { label: 'Halber Frachtcontainer (Grav-kompatibel)', weight: 380.0, material: 'metal', gravLiftable: true }],
    [/^CHALL_Cont_/, { label: 'Schwerer Sci-Fi Frachtcontainer', weight: 2850.0, material: 'metal', gravPushable: true }],
    [/^DEVICE_Monitor/, { label: 'CRT-Überwachungsmonitor', weight: 19.5, material: 'metal' }],
    [/^Radiator_/, { label: 'Gusseisen-Heizkörper', weight: 112.0, material: 'metal' }],
  ];
  for (const [rx, info] of heavy) {
    if (rx.test(n)) {
      return {
        ...info,
        liftable: false,
        storable: false,
      };
    }
  }

  return null;
}

export class InteractionManager {
  constructor(scene, camera, player, audio, ui, bunkerControls, onEnterComputer) {
    this.scene = scene;
    this.camera = camera;
    this.player = player;
    this.audio = audio;
    this.ui = ui;
    this.bunkerControls = bunkerControls;
    this.onEnterComputer = onEnterComputer;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 3.65;

    this.interactables = []; // Array of { obj, meta, uid, basePos, vel, falling, budgeTimer, budgeOrigin }
    this.byMesh = new Map();
    this.hovered = null;

    // Held object state
    this.held = null;
    this.holdDist = 1.18;
    this.rotatingHeld = false;
    this.rmbDown = false;
    this.rKeyDown = false;

    // Animated rotating wheels (Vault & Pipe valve)
    this.spinningWheels = [];

    // Animated Blast Door 1 & 2 state (wheel spin -> piston retract -> smooth swing open!)
    this.vaultDoor1 = {
      isOpen: false,
      phase: 'idle', // 'idle' | 'opening_wheel' | 'opening_swing' | 'closing_swing' | 'closing_wheel'
      t: 0,
      pivot: null,
      wheel: null,
      pistons: null,
      pistonsBaseZ: 0,
    };
    this.vaultDoor2Unlocked = false;
    this.vaultDoor2 = {
      isOpen: false,
      phase: 'idle',
      t: 0,
      pivot: null,
      wheel: null,
      pistons: null,
      pistonsBaseZ: 0,
    };

    // Spectacular Blowtorch Cutting Sequence for Elevator Cabin Roof Hatch!
    this.cabinHatch = {
      state: 'welded', // 'welded' | 'cutting' | 'falling' | 'open'
      t: 0,
      obj: null,
      velY: 0,
      rotSpeed: new THREE.Vector3(2.8, 1.4, -3.2),
    };
    this.onTorchCutSpark = null; // callback(worldPos) wired from main.js!
    this.onHandAction = null;    // callback('poke'|'turn'|'grab'|'strain') wired to FirstPersonRig!
    this.onPickupPistol = null;  // callback() wired to FirstPersonRig!
    this.onPickupGravGun = null; // callback() wired to GravityGunController!
    this.onPickupAmmo = null;    // callback(amount) wired to FirstPersonRig!
    this.onActivateCorridorBattery = null; // callback() wired to main.js!
    this.corridorBatteryInserted = false;
    this.collectedPickups = new Set();
  }

  hasBlowtorch() {
    if (this.held && this.held.obj?.name === 'ITEM_Blowtorch') return true;
    return this.ui.inventory.some((it) => it.entry?.obj?.name === 'ITEM_Blowtorch');
  }

  hasEnergyBattery() {
    if (this.held && this.held.obj?.name === 'ITEM_EnergyBattery') return true;
    return this.ui.inventory.some((it) => it.entry?.obj?.name === 'ITEM_EnergyBattery');
  }

  _consumeEnergyBattery() {
    let targetEntry = null;
    if (this.held && this.held.obj?.name === 'ITEM_EnergyBattery') {
      targetEntry = this.held;
      this.held = null;
      this.ui.setHeldObject(null);
    } else {
      const idx = this.ui.inventory.findIndex((it) => it.entry?.obj?.name === 'ITEM_EnergyBattery');
      if (idx !== -1) {
        targetEntry = this.ui.inventory[idx].entry;
        this.ui.inventory.splice(idx, 1);
        if (this.ui.selectedInvUid === targetEntry?.uid) {
          this.ui.selectedInvUid = this.ui.inventory[0]?.uid ?? null;
        }
        this.ui.renderInventory?.();
      }
    }
    if (targetEntry) {
      targetEntry.inInventory = true;
      targetEntry.falling = false;
      targetEntry.obj.visible = false;
      this.collectedPickups.add('ITEM_EnergyBattery');
    }
  }

  getSaveData() {
    return {
      vaultDoor1Open: !!this.vaultDoor1.isOpen,
      vaultDoor2Unlocked: !!this.vaultDoor2Unlocked,
      corridorBatteryInserted: !!this.corridorBatteryInserted,
      cabinHatchOpen: this.cabinHatch.state === 'open',
      inventoryNames: this.ui.inventory.map((it) => it.entry?.obj?.name).filter(Boolean),
      collectedPickups: Array.from(this.collectedPickups),
    };
  }

  resetAllState() {
    // Clear held & inventory and restore every item to its original Blender spawn position
    this.held = null;
    this.hovered = null;
    this.collectedPickups.clear();
    this.ui.setHeldObject(null);
    this.ui.inventory = [];
    this.ui.selectedInvUid = null;

    for (const entry of this.interactables) {
      entry.inInventory = false;
      entry.falling = false;
      entry.vel.set(0, 0, 0);
      entry.obj.visible = true;
      if (entry.origPos) entry.obj.position.copy(entry.origPos);
      if (entry.origQuat) entry.obj.quaternion.copy(entry.origQuat);
    }

    // Reset Vault Door 1
    this.vaultDoor1.isOpen = false;
    this.vaultDoor1.phase = 'idle';
    this.vaultDoor1.t = 0;
    const p1 = this.scene.getObjectByName('VAULT1_Pivot');
    if (p1) p1.rotation.y = 0;
    this.player.setVaultDoorOpen(false);

    // Reset Vault Door 2
    this.vaultDoor2Unlocked = false;
    this.vaultDoor2.isOpen = false;
    this.vaultDoor2.phase = 'idle';
    this.vaultDoor2.t = 0;
    const p2 = this.scene.getObjectByName('VAULT2_Pivot');
    if (p2) p2.rotation.y = 0;
    this.player.setVaultDoor2Open(false);
    const ledObj = this.scene.getObjectByName('VAULT2_StatusLED');
    if (ledObj) {
      ledObj.traverse((child) => {
        if (!child.isMesh) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m?.name?.includes('LED_Red') || (m?.emissive && m.emissive.g > 0.5)) {
            m.color?.setHex(0xff1e14);
            m.emissive?.setHex(0xff1e14);
          }
        }
      });
    }

    // Reset Cabin Roof Hatch & Corridor Battery Pack
    this.corridorBatteryInserted = false;
    this.cabinHatch.state = 'welded';
    this.cabinHatch.t = 0;
    this.cabinHatch.velY = 0;
    this.player.setCabinHatchOpen(false);
  }

  applySaveData(data) {
    this.resetAllState();
    if (!data) return;

    // Restore Vault Door 1
    if (data.vaultDoor1Open) {
      const p1 = this.scene.getObjectByName('VAULT1_Pivot');
      if (p1) p1.rotation.y = 1.72;
      this.vaultDoor1.pivot = p1;
      this.vaultDoor1.isOpen = true;
      this.player.setVaultDoorOpen(true);
    }

    if (data.corridorBatteryInserted || data.vaultDoor2Unlocked) {
      this.corridorBatteryInserted = true;
    }

    // Restore Vault Door 2
    if (data.vaultDoor2Unlocked) {
      this.vaultDoor2Unlocked = true;
      const p2 = this.scene.getObjectByName('VAULT2_Pivot');
      if (p2) p2.rotation.y = 1.54;
      this.vaultDoor2.pivot = p2;
      this.vaultDoor2.isOpen = true;
      this.player.setVaultDoor2Open(true);
      const ledObj = this.scene.getObjectByName('VAULT2_StatusLED');
      if (ledObj) {
        ledObj.traverse((child) => {
          if (!child.isMesh) return;
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const m of mats) {
            if (m?.name?.includes('LED_Red') || (m?.emissive && m.emissive.r > 0.5)) {
              m.color?.setHex(0x1aff55);
              m.emissive?.setHex(0x1aff55);
            }
          }
        });
      }
    }

    // Restore Cabin Hatch
    if (data.cabinHatchOpen) {
      const hatch = this.scene.getObjectByName('INTERACT_CabinHatch');
      if (hatch) {
        hatch.position.y = -7.65;
        hatch.rotation.set(0.06, 0.42, -0.04);
      }
      this.cabinHatch.obj = hatch;
      this.cabinHatch.state = 'open';
      this.player.setCabinHatchOpen(true);
    }

    // Restore Inventory items cleanly
    if (Array.isArray(data.inventoryNames)) {
      for (const name of data.inventoryNames) {
        const entry = this.interactables.find((e) => e.obj?.name === name && !e.inInventory);
        if (entry) {
          entry.inInventory = true;
          entry.obj.visible = false;
          this.ui.inventory.push({
            uid: entry.uid,
            entry,
            ...entry.meta,
          });
        }
      }
      if (this.ui.inventory.length > 0) {
        this.ui.selectedInvUid = this.ui.inventory[0].uid;
      }
    }

    // Restore collected pistol / ammo boxes cleanly
    if (Array.isArray(data.collectedPickups)) {
      for (const name of data.collectedPickups) {
        this.collectedPickups.add(name);
        const entry = this.interactables.find((e) => e.obj?.name === name);
        if (entry) {
          entry.inInventory = true;
          entry.obj.visible = false;
        }
      }
    }
  }

  unlockAndOpenVaultDoor2(immediate = false) {
    this.vaultDoor2Unlocked = true;
    const vd2 = this.vaultDoor2;
    if (!vd2.pivot) {
      vd2.pivot = this.scene.getObjectByName('VAULT2_Pivot');
      vd2.wheel = this.scene.getObjectByName('VAULT2_Wheel');
      vd2.pistons = this.scene.getObjectByName('VAULT2_Pistons');
      if (vd2.pistons) vd2.pistonsBaseZ = vd2.pistons.position.z;
    }
    // Turn Door 2 Status LED from red to glowing green!
    const ledObj = this.scene.getObjectByName('VAULT2_StatusLED');
    if (ledObj) {
      ledObj.traverse((child) => {
        if (!child.isMesh) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m?.name?.includes('LED_Red') || (m?.emissive && m.emissive.r > 0.5)) {
            m.color?.setHex(0x1aff55);
            m.emissive?.setHex(0x1aff55);
          }
        }
      });
    }
    if (!vd2.isOpen && vd2.phase === 'idle') {
      vd2.phase = immediate ? 'opening_wheel' : 'unlock_delay';
      vd2.t = 0;
    }
  }

  registerScene(root) {
    let uidCounter = 1;
    const registeredRoots = new Set();

    // Traverse direct object nodes exported from Blender
    root.traverse((obj) => {
      if (!obj.name || obj === root) return;
      // Skip if this mesh or any ancestor was already registered (prevents multi-material glTF primitives from splitting!)
      if (this.byMesh.has(obj) || registeredRoots.has(obj)) return;
      let parent = obj.parent;
      while (parent && parent !== root) {
        if (registeredRoots.has(parent) || this.byMesh.has(parent)) return;
        parent = parent.parent;
      }

      const meta = classifyBunkerObject(obj.name);
      if (!meta) return;

      const entry = {
        uid: uidCounter++,
        obj,
        meta,
        vel: new THREE.Vector3(),
        falling: false,
        halfHeight: 0.08,
        budgeTimer: 0,
        budgeOrigin: obj.position.clone(),
        origPos: obj.position.clone(),
        origQuat: obj.quaternion.clone(),
        inInventory: false,
      };

      // Compute accurate bounding box half-height for natural floor/table resting
      const box = new THREE.Box3().setFromObject(obj);
      const size = new THREE.Vector3();
      box.getSize(size);
      entry.halfHeight = Math.max(0.02, size.y * 0.5);

      registeredRoots.add(obj);
      this.interactables.push(entry);
      obj.traverse((child) => {
        if (child.isMesh) {
          this.byMesh.set(child, entry);
        }
      });
    });
  }

  isRotatingHeld() {
    return !!this.held && (this.rmbDown || this.rKeyDown);
  }

  onRotateMouseMove(dx, dy) {
    if (!this.held) return;
    // Rotate smoothly around camera-relative Up and Right axes!
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(camUp, dx * 0.009);
    const qPitch = new THREE.Quaternion().setFromAxisAngle(camRight, dy * 0.009);
    this.held.obj.quaternion.premultiply(qYaw);
    this.held.obj.quaternion.premultiply(qPitch);
  }

  onWheel(deltaY) {
    if (!this.held) return;
    this.holdDist = Math.max(0.55, Math.min(2.15, this.holdDist - Math.sign(deltaY) * 0.12));
  }

  pressInteract() {
    // 0. If currently holding onto the shaft ladder -> release it immediately!
    if (this.player.mode === 'on_ladder') {
      this.player.toggleShaftLadder();
      return;
    }
    // 1. If already holding an object -> allow direct Battery insertion into Corridor Pack, else gently drop!
    if (this.held) {
      if (this.held.obj?.name === 'ITEM_EnergyBattery' && !this.corridorBatteryInserted) {
        this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
        const packEntry = this.interactables.find((e) => e.obj?.name === 'INTERACT_CorrBatteryPack');
        if (packEntry && this.raycaster.intersectObject(packEntry.obj, true).length > 0) {
          this._handleDevice(packEntry);
          return;
        }
      }
      this._dropHeld(0.6);
      return;
    }

    if (!this.hovered) return;
    const entry = this.hovered;
    const { meta } = entry;

    // 2. Special Interactive Devices
    if (meta.deviceType) {
      this._handleDevice(entry);
      return;
    }

    // 3. Liftable Object -> Pick up into air!
    if (meta.liftable) {
      this.held = entry;
      this.held.falling = false;
      this.held.vel.set(0, 0, 0);
      this.holdDist = Math.max(0.75, Math.min(1.45, 0.85 + entry.halfHeight * 1.4));
      this.audio.playPickup(meta.material);
      this.onHandAction?.('grab');
      this.ui.setHeldObject(meta);
      this.ui.hidePrompt();
      return;
    }

    // 4. Too Heavy Object -> Try to lift -> micro-budge + strain sound + shake!
    this.audio.playHeavyStrain();
    this.onHandAction?.('strain');
    this.player.triggerStrainShake(0.028, 0.28);
    if (!entry.obj.name.startsWith('CHALL_Cont_BATCH_')) {
      entry.budgeOrigin.copy(entry.obj.position);
      entry.budgeTimer = 0.28;
    }
    this.ui.showToast(`${meta.label} (${meta.weight.toFixed(0)} kg) — Zu schwer zum Hochheben!`, true);
  }

  pressThrow() {
    if (!this.held) return;
    const power = Math.max(1.8, 5.4 - this.held.meta.weight * 0.24);
    this._dropHeld(power);
  }

  pressStow() {
    const target = this.held || this.hovered;
    if (!target || !target.meta.storable) return;

    const added = this.ui.addInventoryItem({
      uid: target.uid,
      entry: target,
      ...target.meta,
    });
    if (!added) return;

    this.audio.playPickup(target.meta.material);
    this.onHandAction?.('grab');
    target.inInventory = true;
    target.falling = false;
    target.obj.visible = false;
    if (this.held === target) {
      this.held = null;
      this.ui.setHeldObject(null);
    }
    this.hovered = null;
    this.ui.hidePrompt();
  }

  dropFromInventory(invItem) {
    const entry = invItem.entry;
    if (!entry) return;
    entry.inInventory = false;
    entry.obj.visible = true;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    entry.obj.position.copy(this.camera.position).addScaledVector(fwd, 1.05);
    const floorY = this._getSupportHeight(entry.obj.position.x, entry.obj.position.z, this.camera.position.y);
    entry.obj.position.y = Math.max(floorY + entry.halfHeight + 0.05, entry.obj.position.y - 0.15);
    entry.vel.copy(fwd).multiplyScalar(0.8);
    entry.falling = true;
    this.audio.playDrop(entry.meta.material, entry.meta.weight);
  }

  _dropHeld(throwSpeed) {
    const entry = this.held;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    entry.vel.copy(fwd).multiplyScalar(throwSpeed);
    entry.vel.y += 0.35;
    entry.falling = true;
    this.audio.playPickup(entry.meta.material);
    this.held = null;
    this.ui.setHeldObject(null);
  }

  _handleDevice(entry) {
    const type = entry.meta.deviceType;
    if (type === 'pickup_gravgun') {
      entry.inInventory = true;
      entry.obj.visible = false;
      this.collectedPickups.add(entry.obj.name);
      this.hovered = null;
      this.ui.hidePrompt();
      this.onHandAction?.('grab');
      this.onPickupGravGun?.();
      this.ui.showToast('GX-91 GRAVITATIONSWAFFE — [LMB] HEBEN/ABLEGEN · [RMB] SCHUBSEN/WERFEN · [2] WAFFE');
      return;
    }
    if (type === 'pickup_pistol') {
      entry.inInventory = true;
      entry.obj.visible = false;
      this.collectedPickups.add(entry.obj.name);
      this.hovered = null;
      this.ui.hidePrompt();
      this.onHandAction?.('grab');
      this.onPickupPistol?.();
      this.ui.showToast('PX-91 SCI-FI PISTOLE AUSGERÜSTET — [LMB] FEUERN · [RMB] ZIELEN · [R] LADEN · [1] HÄNDE');
      return;
    }
    if (type === 'pickup_ammo') {
      entry.inInventory = true;
      entry.obj.visible = false;
      this.collectedPickups.add(entry.obj.name);
      this.hovered = null;
      this.ui.hidePrompt();
      this.onPickupAmmo?.(12);
      return;
    }
    if (type === 'computer') {
      this.onHandAction?.('poke');
      this.audio.playComputerEnter();
      this.onEnterComputer();
    } else if (type === 's4_door') {
      this.onHandAction?.('poke');
      this.onS4Door?.(entry.meta.s4DoorId);
    } else if (type === 's4_hack_terminal') {
      this.onHandAction?.('poke');
      this.audio.playComputerEnter();
      this.onS4HackTerminal?.(entry.meta.s4TerminalId);
    } else if (type === 'light_switch') {
      this.onHandAction?.('poke');
      this.audio.playSwitch();
      const isOn = this.bunkerControls.toggleCeilingLights();
      this.ui.showToast(`Deckenleuchten: ${isOn ? 'EINGESCHALTET' : 'AUSGESCHALTET'}`);
    } else if (type === 'radio') {
      this.onHandAction?.('poke');
      this.audio.playSwitch();
      const on = this.bunkerControls.toggleRadio();
      this.ui.showToast(on ? 'Militärfunkgerät NF-34: EMPFANG AKTIV (142.85 MHz)' : 'Militärfunkgerät: STANDBY');
    } else if (type === 'vault_door_1') {
      const vd = this.vaultDoor1;
      if (!vd.pivot) {
        vd.pivot = this.scene.getObjectByName('VAULT1_Pivot');
        vd.wheel = this.scene.getObjectByName('VAULT1_Wheel');
        vd.pistons = this.scene.getObjectByName('VAULT1_Pistons');
        if (vd.pistons) vd.pistonsBaseZ = vd.pistons.position.z;
      }
      // Once opened, Vault Door 1 stays permanently open and cannot be closed again!
      if (vd.isOpen || vd.phase !== 'idle') return;
      this.onHandAction?.('turn');
      this.audio.playDoorSequence();
      vd.phase = 'opening_wheel';
      vd.t = 0;
      this.ui.showToast('Schleuse Sektor 12 wird entriegelt und geöffnet...');
    } else if (type === 'corr_battery_pack') {
      this.onHandAction?.('poke');
      if (this.corridorBatteryInserted) {
        this.audio.playSwitch();
        this.ui.showToast('Energie-Batteriepack voll geladen — Wartungsdroide aktiv.');
        return;
      }
      if (!this.hasEnergyBattery()) {
        this.audio.playHatchLocked();
        this.player.triggerStrainShake(0.014, 0.20);
        this.ui.showToast('ENERGIEZELLE FEHLT — Suche eine Ersatz-Batterie in einer Ecke des Startbereichs!', true);
        return;
      }
      this._consumeEnergyBattery();
      this.corridorBatteryInserted = true;
      this.onActivateCorridorBattery?.();
    } else if (type === 'vault_door_2_locked') {
      this.onHandAction?.('turn');
      if (!this.vaultDoor2Unlocked) {
        this.audio.playDoorLockedSequence();
        this.player.triggerStrainShake(0.022, 0.30);
        const w2 = this.scene.getObjectByName('VAULT2_Wheel');
        if (w2) this.spinningWheels.push({ obj: w2, axis: 'x', remaining: 0.22 });
        this.ui.showToast('SCHLEUSE SEKTOR 13 — BLOCKIERT! (Batteriepack im Gang aktivieren, um den Wartungsdroiden freizulassen)', true);
      } else {
        // Once welded open by the droid, Door 2 stays permanently open and cannot be closed again!
        if (this.vaultDoor2.phase !== 'idle') {
          this.ui.showToast('Schleuse Sektor 13 öffnet sich langsam...');
        } else {
          this.ui.showToast('Schleuse Sektor 13 (Floor -2) — Dauerhaft entriegelt & geöffnet.');
        }
      }
    } else if (type === 'vault_wheel') {
      this.onHandAction?.('turn');
      this.audio.playVaultCreak();
      this.player.triggerStrainShake(0.02, 0.35);
      // Spin the wheel mesh cleanly!
      const wheel = this.scene.getObjectByName('INTERACT_VaultWheel');
      if (wheel) this.spinningWheels.push({ obj: wheel, axis: 'x', remaining: Math.PI * 0.6 });
      this.ui.showToast('Panzertür (480 kg): Hydraulisch verriegelt — Protokoll Nullpunkt aktiv!', true);
    } else if (type === 'pipe_valve') {
      this.onHandAction?.('turn');
      this.audio.playVaultCreak();
      const valve = this.scene.getObjectByName('INTERACT_PipeValve');
      if (valve) this.spinningWheels.push({ obj: valve, axis: 'x', remaining: Math.PI });
      const ventOn = this.bunkerControls.toggleVentilation();
      this.ui.showToast(`Lüftungs-Ventil gedreht: HVAC ${ventOn ? 'AKTIV' : 'GEDROSSELT'}`);
    } else if (type === 'hotplate') {
      this.onHandAction?.('poke');
      this.audio.playSwitch();
      this.ui.showToast('Kochplatte geschaltet — Kontrollleuchte aktiv.');
    } else if (type === 'cabin_hatch') {
      const ch = this.cabinHatch;
      if (!ch.obj) ch.obj = this.scene.getObjectByName('INTERACT_CabinHatch');
      if (ch.state === 'open') {
        this.ui.showToast('Die Notausstiegsluke liegt bereits auf dem Fahrstuhlboden.');
        return;
      }
      if (ch.state !== 'welded') return;
      if (!this.hasBlowtorch()) {
        this.audio.playHatchLocked();
        this.player.triggerStrainShake(0.015, 0.22);
        this.ui.showToast('Fest verschweißt! Ich brauche einen Schneidbrenner (liegt in Floor -2).', true);
        return;
      }
      ch.state = 'cutting';
      ch.t = 0;
      this.audio.startTorchSound();
      this.ui.showToast('SCHNEIDBRENNER AKTIV // TRENNE NOTAUSSTIEGSLUKE...');
    } else if (type === 'entry_ladder_sealed') {
      this.audio.playHatchLocked();
      this.player.triggerStrainShake(0.014, 0.20);
      this.ui.showToast('Daher komme ich.. dahin kann ich nicht mehr zurück', true);
    } else if (type === 'shaft_ladder') {
      const goingDown = this.player.pos.y > -2.5;
      this.player.climbShaftLadder(goingDown);
      this.ui.showToast(goingDown ? 'Steige Leiter hinab aufs Fahrstuhldach...' : 'Steige Leiter wieder hinauf nach Floor -2...');
    } else if (type === 'access_hatch') {
      this.audio.playHatchLocked();
      this.player.triggerStrainShake(0.016, 0.24);
      this.ui.showToast('Hmm.. verschlossen', true);
    } else if (type === 'code_note') {
      this.onHandAction?.('poke');
      this.audio.playPickup('paper');
      this.ui.showToast('Gelbe Notiz an der Wand: "DON\'T FORGET! — PIN: 4291 (Terminal — Verschlüsselte Datei)"');
    } else if (type === 'fridge') {
      this.onHandAction?.('poke');
      this.audio.playSwitch();
      this.ui.showToast('Gelbe Notiz am Kühlschrank: "Don\'t Forget! 4291" — (42 kg, zu schwer zum Heben)');
    } else if (type === 'tek2') {
      this.onHandAction?.('poke');
      this.audio.playKeyClack();
      this.ui.showToast('HKAS Code-Einheit: Standby. Veltrax-Hauptterminal rechts daneben benutzen.');
    }
  }

  update(dt, canInteract) {
    // 1. Update spinning vault/pipe wheels
    for (let i = this.spinningWheels.length - 1; i >= 0; i--) {
      const sw = this.spinningWheels[i];
      const step = Math.min(sw.remaining, dt * 3.2);
      sw.obj.rotation[sw.axis] += step;
      sw.remaining -= step;
      if (sw.remaining <= 0.001) this.spinningWheels.splice(i, 1);
    }

    // 1b. Update smooth circular blast door 1 & 2 animations (Door 2 has 3.5s delay + very slow cinematic opening!)
    for (const [vd, setOpenFn, isSlowDoor2] of [
      [this.vaultDoor1, (open) => this.player.setVaultDoorOpen(open), false],
      [this.vaultDoor2, (open) => this.player.setVaultDoor2Open(open), true],
    ]) {
      if (vd.phase !== 'idle' && vd.pivot) {
        const openAngle = isSlowDoor2 ? 1.54 : 1.72; // Door 2 opens ~88 deg cleanly into its wall pocket recess!
        if (vd.phase === 'unlock_delay') {
          // 8.0-second suspense delay before Door 2 begins unlocking
          vd.t += dt;
          if (vd.t >= 8.0) {
            vd.phase = 'opening_wheel';
            vd.t = 0;
          }
        } else if (vd.phase === 'opening_wheel') {
          const wheelSpeed = 0.52; // Both Vault Door 1 & 2: ~1.9s wheel & piston retract
          vd.t = Math.min(1, vd.t + dt * wheelSpeed);
          const ease = 1 - Math.pow(1 - vd.t, 2);
          if (vd.wheel) vd.wheel.rotation.x = ease * Math.PI * 2.2;
          if (vd.pistons) vd.pistons.position.z = vd.pistonsBaseZ + ease * 0.24;
          if (vd.t >= 1) {
            vd.phase = 'opening_swing';
            vd.t = 0;
          }
        } else if (vd.phase === 'opening_swing') {
          const swingSpeed = 0.20; // Both Vault Door 1 & 2: ~5.0s smooth swing
          vd.t = Math.min(1, vd.t + dt * swingSpeed);
          const ease = vd.t < 0.5 ? 2 * vd.t * vd.t : 1 - Math.pow(-2 * vd.t + 2, 2) / 2;
          vd.pivot.rotation.y = ease * openAngle;
          if (vd.t >= 0.45 && !vd.isOpen) {
            vd.isOpen = true;
            setOpenFn(true);
          }
          if (vd.t >= 1) {
            vd.phase = 'idle';
          }
        } else if (vd.phase === 'closing_swing') {
          vd.t = Math.min(1, vd.t + dt * 0.30);
          const ease = vd.t < 0.5 ? 2 * vd.t * vd.t : 1 - Math.pow(-2 * vd.t + 2, 2) / 2;
          vd.pivot.rotation.y = (1 - ease) * openAngle;
          if (vd.t >= 1) {
            vd.phase = 'closing_wheel';
            vd.t = 0;
          }
        } else if (vd.phase === 'closing_wheel') {
          vd.t = Math.min(1, vd.t + dt * 0.85);
          const ease = 1 - Math.pow(1 - vd.t, 2);
          if (vd.wheel) vd.wheel.rotation.x = (1 - ease) * Math.PI * 2.2;
          if (vd.pistons) vd.pistons.position.z = vd.pistonsBaseZ + (1 - ease) * 0.24;
          if (vd.t >= 1) {
            vd.isOpen = false;
            vd.phase = 'idle';
          }
        }
      }
    }

    // 1c. Update Blowtorch Hatch Cutting & Spectacular Drop + Crash!
    const ch = this.cabinHatch;
    if (ch.state === 'cutting') {
      ch.t += dt;
      const cutDur = 3.4;
      const p = Math.min(1, ch.t / cutDur);
      // Trace the cutting torch smoothly around all 4 perimeter edges of the rectangular hatch lid!
      // Hatch bounds in Three.js: X in [17.68..18.42], Z in [3.42..4.02], Y = -5.14
      const x0 = 17.68, x1 = 18.42, z0 = 3.42, z1 = 4.02;
      let sx = x0, sz = z0;
      const seg = p * 4;
      if (seg < 1) { sx = x0 + (x1 - x0) * seg; sz = z0; }
      else if (seg < 2) { sx = x1; sz = z0 + (z1 - z0) * (seg - 1); }
      else if (seg < 3) { sx = x1 - (x1 - x0) * (seg - 2); sz = z1; }
      else { sx = x0; sz = z1 - (z1 - z0) * (seg - 3); }

      this.onTorchCutSpark?.(new THREE.Vector3(sx, -5.12, sz), 14);
      this.player.triggerStrainShake(0.008, 0.08);

      if (ch.t >= cutDur) {
        this.audio.stopTorchSound();
        ch.state = 'falling';
        ch.velY = -0.6;
      }
    } else if (ch.state === 'falling' && ch.obj) {
      ch.velY -= 12.5 * dt;
      ch.obj.position.y += ch.velY * dt;
      ch.obj.rotation.x += ch.rotSpeed.x * dt;
      ch.obj.rotation.y += ch.rotSpeed.y * dt;
      ch.obj.rotation.z += ch.rotSpeed.z * dt;
      // Slams onto the Elevator Cabin Interior Floor at Y = -7.65!
      if (ch.obj.position.y <= -7.65) {
        ch.obj.position.y = -7.65;
        ch.obj.rotation.set(0.06, 0.42, -0.04);
        ch.state = 'open';
        this.audio.playMetalCrash();
        this.player.triggerStrainShake(0.045, 0.45);
        this.onTorchCutSpark?.(new THREE.Vector3(18.05, -7.60, 3.72), 45);
        this.player.setCabinHatchOpen(true);
        this.ui.showToast('LUKE DURCHTRENNT // ZUGANG ZUR FAHRSTUHLKABINE FREI');
      }
    }

    // 2. Update heavy-object budge wobble
    for (const entry of this.interactables) {
      if (entry.budgeTimer > 0) {
        entry.budgeTimer -= dt;
        if (entry.budgeTimer <= 0) {
          entry.obj.position.copy(entry.budgeOrigin);
        } else {
          const amp = 0.012 * (entry.budgeTimer / 0.28);
          entry.obj.position.set(
            entry.budgeOrigin.x + (Math.random() - 0.5) * amp,
            entry.budgeOrigin.y + Math.abs(Math.sin(entry.budgeTimer * 40)) * amp * 0.5,
            entry.budgeOrigin.z + (Math.random() - 0.5) * amp
          );
        }
      }
    }

    // 3. Smooth spring-follow for currently HELD object
    if (this.held) {
      const targetPos = new THREE.Vector3(0, -0.06, -this.holdDist)
        .applyQuaternion(this.camera.quaternion)
        .add(this.camera.position);

      // Keep held item inside playable bunker boundaries (including Floor -3 Container Hall!)
      const inLower = this.camera.position.y <= -4.5;
      const floorY = this._getSupportHeight(targetPos.x, targetPos.z, this.camera.position.y);
      targetPos.x = Math.max(inLower ? 5.8 : -3.82, Math.min(inLower ? 30.8 : 24.45, targetPos.x));
      targetPos.z = Math.max(inLower ? -63.4 : -4.62, Math.min(5.72, targetPos.z));
      targetPos.y = Math.max(floorY + this.held.halfHeight + 0.04, Math.min(10.5, targetPos.y));

      // Heavier objects lag slightly more for tactile weight feel!
      const responsiveness = Math.max(5.5, 16.0 - this.held.meta.weight * 0.65);
      this.held.obj.position.lerp(targetPos, Math.min(1, dt * responsiveness));
    }

    // 4. Simple gravity + bounce physics for dropped/tossed objects
    for (const entry of this.interactables) {
      if (!entry.falling || entry.inInventory) continue;
      entry.vel.y -= 13.5 * dt;
      entry.obj.position.addScaledVector(entry.vel, dt);

      // Bunker & Floor -3 Hangar outer walls bounce
      const inLower = entry.obj.position.y <= -5.4;
      const minX = inLower ? 5.8 : -3.82;
      const maxX = inLower ? 30.8 : 24.45;
      const minZ = inLower ? -63.4 : -4.62;
      if (entry.obj.position.x < minX || entry.obj.position.x > maxX) {
        entry.obj.position.x = Math.max(minX, Math.min(maxX, entry.obj.position.x));
        entry.vel.x *= -0.35;
      }
      if (entry.obj.position.z < minZ || entry.obj.position.z > 5.72) {
        entry.obj.position.z = Math.max(minZ, Math.min(5.72, entry.obj.position.z));
        entry.vel.z *= -0.35;
      }

      // Surface height (check tables/desks/workbench, shaft/cabin floor, or main floor y=0)
      const restY = this._getSupportHeight(entry.obj.position.x, entry.obj.position.z, entry.obj.position.y) + entry.halfHeight;
      if (entry.obj.position.y <= restY) {
        entry.obj.position.y = restY;
        if (Math.abs(entry.vel.y) > 1.0) {
          this.audio.playDrop(entry.meta.material, entry.meta.weight);
        }
        entry.vel.multiplyScalar(0.35);
        entry.vel.y = 0;
        if (entry.vel.lengthSq() < 0.04) {
          entry.falling = false;
          entry.vel.set(0, 0, 0);
        }
      }
    }

    // 5. Center-Screen Raycast for Hover Prompt
    if (!canInteract) {
      this.hovered = null;
      this.ui.hidePrompt();
      this.ui.setCrosshairState('normal');
      return;
    }

    if (this.held) {
      // Special UX: while carrying ITEM_EnergyBattery and looking at the Corridor Battery Pack, show insert prompt!
      if (this.held.obj?.name === 'ITEM_EnergyBattery' && !this.corridorBatteryInserted) {
        this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
        const packEntry = this.interactables.find((e) => e.obj?.name === 'INTERACT_CorrBatteryPack');
        if (packEntry && this.raycaster.intersectObject(packEntry.obj, true).length > 0) {
          this.hovered = packEntry;
          this.ui.showPrompt(packEntry.meta);
          this.ui.setCrosshairState('active');
          return;
        }
      }
      this.hovered = null;
      this.ui.hidePrompt();
      this.ui.setCrosshairState('active');
      return;
    }

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const meshes = Array.from(this.byMesh.keys()).filter((m) => m.visible && (!this.byMesh.get(m).inInventory));
    const hits = this.raycaster.intersectObjects(meshes, false);

    if (hits.length > 0) {
      const entry = this.byMesh.get(hits[0].object);
      if (entry) {
        // Hide prompt for both vault doors once they are opening or permanently open!
        const dtType = entry.meta?.deviceType;
        const vault1Done = dtType === 'vault_door_1' && (this.vaultDoor1.isOpen || this.vaultDoor1.phase !== 'idle');
        const vault2Done = dtType === 'vault_door_2_locked' && this.vaultDoor2Unlocked;
        // #13: shaft ladder is not usable from the bottom (elevator cabin roof) anymore
        const ladderUnreachable = dtType === 'shaft_ladder' && this.player.mode !== 'on_ladder' && this.player.pos.y < -2.5;
        if (!vault1Done && !vault2Done && !ladderUnreachable) {
          this.hovered = entry;
          this.ui.showPrompt(entry.meta);
          this.ui.setCrosshairState(entry.meta.liftable || entry.meta.interactiveAction ? 'active' : 'heavy');
          return;
        }
      }
    }

    this.hovered = null;
    this.ui.hidePrompt();
    this.ui.setCrosshairState('normal');
  }

  _getSupportHeight(x, z, curY) {
    // Floor -3 Entry Tunnel & Monumental Container Hall floor (Y = -7.68)
    if (curY <= -5.5 && z <= 3.5) {
      return -7.68;
    }
    // Elevator shaft & cabin floors (Three.js X in [16.4..20.4], Z in [2.15..5.85])
    if (x >= 16.4 && x <= 20.4 && z >= 2.15 && z <= 5.85) {
      if (curY < -5.25) return -7.68; // Inside elevator cabin floor
      return -5.20; // Elevator cabin roof
    }
    // Support surfaces matching Blender tabletops (Three.js Z = -Blender Y)
    const surfaces = [
      { minX: -0.46, maxX: 0.46, minZ: -2.02, maxZ: -0.69, y: 0.53 }, // Center Table 2 (Pistol & Ammo!)
      { minX: -0.46, maxX: 0.46, minZ: 0.88, maxZ: 2.21, y: 0.53 },   // Center Table 1
      { minX: -4.0, maxX: -1.72, minZ: -4.8, maxZ: -3.96, y: 0.88 },  // Kitchen counter
      { minX: -0.32, maxX: 4.0, minZ: -4.8, maxZ: -3.82, y: 0.78 },   // Computer desk N
      { minX: 3.00, maxX: 4.0, minZ: -4.0, maxZ: -1.98, y: 0.78 },    // Computer desk E
      { minX: -0.98, maxX: 0.98, minZ: 3.82, maxZ: 4.8, y: 0.83 },    // Workbench
      { minX: -4.0, maxX: -2.92, minZ: -1.72, maxZ: -0.38, y: 0.76 }, // Dining table
      { minX: 2.75, maxX: 4.0, minZ: 1.00, maxZ: 3.12, y: 0.56 },     // Cot bed
    ];
    for (const s of surfaces) {
      if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ && curY >= s.y - 0.12) {
        return s.y;
      }
    }
    return 0.0;
  }
}
