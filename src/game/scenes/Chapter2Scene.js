import Phaser from "phaser";
import { pumpStatus, primePump, togglePumpOutlet, canStartPump } from "../systems/PumpPuzzle.js";
import Player from "../entities/Player.js";
import Wanderer from "../entities/Wanderer.js";
import InteractionSystem from "../systems/InteractionSystem.js";
import DialogueSystem from "../systems/DialogueSystem.js";
import ObjectiveSystem from "../systems/ObjectiveSystem.js";
import StorySystem, { STORY_FLAGS } from "../systems/StorySystem.js";
import SaveSystem from "../systems/SaveSystem.js";
import SoundSystem from "../systems/SoundSystem.js";
import Crate from "../objects/Crate.js";
import Switch from "../objects/Switch.js";
import Door from "../objects/Door.js";
import HidingSpot from "../objects/HidingSpot.js";
import InspectableProp from "../objects/InspectableProp.js";
import { AREAS, GROUND_TOP, puzzleConfig, blockoutConfig } from "../data/chapter2.js";
import { WORLD_WIDTH, WORLD_HEIGHT, VIEW_WIDTH, VIEW_HEIGHT } from "../constants.js";

export default class Chapter2Scene extends Phaser.Scene {
  constructor() {
    super("Chapter2Scene");
  }

  init(data) {
    this.launchOptions = data || {};
  }

  create() {
    this._destroyed = false;
    this.physics.world.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Camera initial setup & fade-in (industrial deep slate, not pitch black)
    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.cameras.main.setBackgroundColor("#0c131c");
    this.cameras.main.fadeIn(500);

    // Chapter 2 State Tracking
    this.chapterCompleted = false;
    this.isResetting = false;
    this.checkpoint = { x: puzzleConfig.viaductDescent.startPos.x, y: puzzleConfig.viaductDescent.startPos.y };
    this.currentZone = "Viaduct Descent";
    this.visitedAreas = {
      bay: false,
      sump: false,
      aqueduct: false,
      pump: false,
      cabin: false,
    };

    // Puzzle State
    this.chapterState = {
      noteRead: false,
      sluiceDrained: false,
      crateFloated: false,
      circuitIsolated: false,
      acousticDistracted: false,
      dieselValveOpen: false,
      pumpStarted: false,
      pumpOutletOpen: false,
      pumpPrimed: false,
      floodgateOpen: false,
      rowanMet: false,
    };

    // Subterranean visual and collision groups
    this.roomWalls = this.physics.add.staticGroup();
    this.solidPlatforms = this.physics.add.staticGroup();
    this.ladders = [];
    this.waterZones = [];
    this.waterDrips = [];
    this.chemLights = [];
    this.mistBands = [];

    // Check for existing save state for Chapter 2
    this.saveSystem = new SaveSystem();
    const existingSave = this.launchOptions?.newGame ? null : this.saveSystem.load();
    if (existingSave && existingSave.chapter === 2) {
      if (existingSave.checkpoint) {
        this.checkpoint = { x: existingSave.checkpoint.x, y: existingSave.checkpoint.y };
      }
      if (existingSave.world) {
        Object.assign(this.chapterState, existingSave.world);
        Object.assign(this.visitedAreas, existingSave.world.visitedAreas || {});
      }
    }

    // 1. Build Background Architecture for all 7 areas
    this.createAreaBands();
    this.createSubterraneanAtmosphere();
    this.createWorldGround();

    // 2. Build Specific Environmental Areas
    this.createArea1_ViaductDescent();
    this.createArea2_SluiceBasin();
    this.createArea3_GeneratorBay();
    this.createArea4_ElectrifiedSump();
    this.createArea5_EchoingAqueduct();
    this.createArea6_PumpingStation();
    this.createArea7_Sector7MarshallingYard();

    // 3. Systems Initialization
    this.soundSystem = new SoundSystem(this);
    this.soundSystem.setIndoorState(true);

    this.player = new Player(this, this.checkpoint.x, this.checkpoint.y);
    this.physics.add.collider(this.player, this.solidPlatforms);
    this.physics.add.collider(this.player, this.roomWalls);

    // Personal subtle courier rim light for unlit subterranean drainage tunnels
    if (this.textures.exists("fx_radial_glow")) {
      this.playerGlow = this.add
        .image(this.player.x, this.player.y - 10, "fx_radial_glow")
        .setDisplaySize(180, 180)
        .setTint(0x38bdf8)
        .setAlpha(0.32)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(9);
    }

    // Interactive object colliders
    if (this.bayCrate) {
      this.physics.add.collider(this.player, this.bayCrate);
    }
    if (this.floodgate && this.floodgate.barrier) {
      this.physics.add.collider(this.player, this.floodgate.barrier);
      this.interactionSystem?.register(this.floodgate);
    }
    if (this.wanderer) {
      this.physics.add.collider(this.wanderer, this.solidPlatforms);
    }

    this.interactionSystem = new InteractionSystem(this, this.player);
    this.dialogueSystem = new DialogueSystem(this, this.player);
    this.objectiveSystem = new ObjectiveSystem(this);
    this.storySystem = new StorySystem(this, this.dialogueSystem, this.objectiveSystem);

    if (existingSave?.chapter === 2) {
      this.storySystem.loadStoryState(existingSave.story);
    }

    // Make sure floodgate is registered in interaction system
    if (this.floodgate) {
      this.interactionSystem.register(this.floodgate);
    }

    // Immediate camera centering on player so there is never a black lerp gap
    this.cameras.main.centerOn(this.player.x, this.player.y);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);

    // 4. Register Interactive Objects
    this.setupInteractions();

    this.createWaterDetails();

    // 5. Completion Screen
    this.setupCompletionCard();

    // 6. Audio Unlock & Opening Sequence
    this.input.keyboard.on("keydown", () => {
      this.soundSystem?.ensureContext();
    });

    if (existingSave?.chapter === 2 && this.storySystem.hasFlag(STORY_FLAGS.C2_COMPLETE)) {
      this.showChapterCompleteScreen();
    } else if (existingSave?.chapter === 2 && existingSave.currentObjectiveId) {
      this.objectiveSystem.setObjective(existingSave.currentObjectiveId);
    } else {
      this.storySystem.startChapter2Opening();
    }

    this.events.on("wanderer:detected", () => {
      this.handleWandererDetected();
    });

    this.events.once("shutdown", () => {
      this.destroy();
    });

    // Keybindings for completion screen
    const kb = this.input.keyboard;
    this.mKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.M);
    this.oneKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE);
    this.completionEKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.E);
  }

  createAreaBands() {
    const bandThemes = [
      { name: "VIADUCT DESCENT & CULVERT ENTRANCE", color: 0x0f1722, altColor: 0x141f2d, sign: "SECTOR 07 // CULVERT INTAKE" },
      { name: "SLUICE BASIN & DRAINAGE WHEEL", color: 0x111c28, altColor: 0x162332, sign: "SLUICE GATE 02 // RETENTION BASIN" },
      { name: "SUBMERGED GENERATOR BAY & FLOATING CRATE", color: 0x0d1520, altColor: 0x131e2c, sign: "TURBINE GENERATOR BAY // DEEP SUMP" },
      { name: "ELECTRIFIED SUMP & CIRCUIT ISOLATOR", color: 0x101a24, altColor: 0x15212e, sign: "FEEDER VAULT 03 // HIGH VOLTAGE" },
      { name: "ECHOING AQUEDUCT & ACOUSTIC PATROL", color: 0x0e1721, altColor: 0x131f2b, sign: "VAULTED AQUEDUCT // SILENT ZONE" },
      { name: "PUMPING STATION 07 & FLOODGATE", color: 0x121c27, altColor: 0x172433, sign: "PUMP STATION 07 // HYDRAULIC CONTROL" },
      { name: "SECTOR 7 MARSHALLING YARD & CABIN", color: 0x0f1620, altColor: 0x151e2a, sign: "SECTOR 07 YARD // SIGNAL CABIN" },
    ];

    AREAS.forEach((area, i) => {
      const w = area.end - area.start;
      const theme = bandThemes[i] || { color: 0x0f151e, altColor: 0x151e29, sign: area.name };

      // Base background tone
      this.add
        .rectangle(area.start + w / 2, WORLD_HEIGHT / 2, w, WORLD_HEIGHT, theme.color)
        .setDepth(-6);

      // Vaulted subterranean architectural ribs and arches
      for (let ax = area.start + 60; ax < area.end; ax += 180) {
        this.add.rectangle(ax, 380, 16, 600, theme.altColor, 0.6).setDepth(-5);
        this.add.rectangle(ax, 82, 32, 16, theme.altColor, 0.75).setDepth(-5);
      }

      // Industrial header conduit tray
      this.add.rectangle(area.start + w / 2, 88, w, 6, 0x1c2838).setDepth(-5);

      // Area designation stenciled signage
      this.add
        .text(area.start + 24, 28, `CH.2 // ${i + 1}. ${theme.sign}`, {
          fontFamily: "monospace",
          fontSize: "12px",
          fontStyle: "bold",
          color: "#475e75",
          letterSpacing: 2,
        })
        .setDepth(-5);
    });
  }

  createSubterraneanAtmosphere() {
    // Overhead massive concrete ceiling girder spanning across the tunnels
    const ceiling = this.add.rectangle(WORLD_WIDTH / 2, 50, WORLD_WIDTH, 100, 0x090e14).setDepth(-3);
    this.roomWalls.add(ceiling);

    // Overhead heavy conduit runs
    [-12, 8, 26].forEach((py) => {
      this.add.rectangle(WORLD_WIDTH / 2, 100 + py, WORLD_WIDTH, 6, 0x182230).setDepth(-3);
    });

    // Subterranean weeping moisture drips falling from ceiling
    for (let i = 0; i < 40; i++) {
      const drip = this.add.line(0, 0, 0, 0, 0, 7, 0x688fa8, 0.55);
      drip.setPosition(Phaser.Math.Between(40, WORLD_WIDTH - 40), Phaser.Math.Between(100, 780));
      drip.setData("speedY", Phaser.Math.Between(3, 6));
      drip.setData("originY", 100);
      drip.setData("targetY", Phaser.Math.Between(840, 878));
      this.waterDrips.push(drip);
    }

    // Creeping cold humidity mist bands drifting along the canal floor
    this.mistBands = [];
    for (let x = 300; x < WORLD_WIDTH; x += 600) {
      const mist = this.add.rectangle(x, 866, 500, 32, 0x243547, 0.16).setDepth(-2);
      this.tweens.add({
        targets: mist,
        x: x + 40,
        alpha: 0.08,
        duration: 3500 + (x % 1200),
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
      this.mistBands.push(mist);
    }

    // Periodic distant storm thunder & faint lightning sheet flashes through storm grates
    this.lightningOverlay = this.add
      .rectangle(640, 360, 1280, 720, 0x334455, 0)
      .setScrollFactor(0)
      .setDepth(-10)
      .setBlendMode(Phaser.BlendModes.ADD);

    this.time.addEvent({
      delay: 16000,
      loop: true,
      callback: () => {
        this.tweens.add({
          targets: this.lightningOverlay,
          alpha: 0.16,
          duration: 60,
          yoyo: true,
          repeat: 1,
          onComplete: () => {
            this.time.delayedCall(400, () => {
              this.soundSystem?.playThunder();
            });
          },
        });
      },
    });

    // Subtle dark screen border vignette
    const vig = this.add.graphics().setScrollFactor(0).setDepth(200);
    vig.fillStyle(0x000000, 0.35);
    vig.fillRect(0, 0, VIEW_WIDTH, 14);
    vig.fillRect(0, VIEW_HEIGHT - 14, VIEW_WIDTH, 14);
    vig.fillRect(0, 0, 16, VIEW_HEIGHT);
    vig.fillRect(VIEW_WIDTH - 16, 0, 16, VIEW_HEIGHT);
  }

  createWorldGround() {
    // Solid base foundation
    const ground = this.add.rectangle(WORLD_WIDTH / 2, GROUND_TOP + 40, WORLD_WIDTH, 80, 0x18222d);
    this.physics.add.existing(ground, true);
    this.solidPlatforms.add(ground);

    if (this.textures.exists("tex_asphalt_tile")) {
      ground.setVisible(false);
      this.add.tileSprite(WORLD_WIDTH / 2, GROUND_TOP + 40, WORLD_WIDTH, 80, "tex_asphalt_tile").setDepth(-1);
    }

    // Concrete curb coping stone along top edge of ground
    this.add.rectangle(WORLD_WIDTH / 2, GROUND_TOP + 1, WORLD_WIDTH, 3, 0x36495d).setDepth(-1);

    // Hazard warning stripes at water drop-offs (generator pit & electric pool)
    const hazardSpots = [
      { startX: 1836, endX: 1844, label: "SUMP EDGE" },
      { startX: 2156, endX: 2164, label: "CATWALK SILL" },
      { startX: 2736, endX: 2744, label: "VOLTAGE BOUNDARY" },
      { startX: 3096, endX: 3104, label: "VOLTAGE BOUNDARY" },
    ];
    hazardSpots.forEach((h) => {
      this.add.rectangle(h.startX, GROUND_TOP, 10, 4, 0xd9a441).setDepth(0);
    });
  }

  createArea1_ViaductDescent() {
    const area = AREAS[0];
    const w = area.end - area.start;
    const cx = area.start + w / 2;

    // Weeping concrete background
    if (this.textures.exists("tex_drainage_culvert")) {
      this.add.tileSprite(cx, 500, w, 760, "tex_drainage_culvert").setAlpha(0.85).setDepth(-4);
    }

    // Vertical viaduct service ladder on far left
    const cfg = puzzleConfig.viaductDescent;
    this.createLadder(cfg.ladder.x, cfg.ladder.yTop, cfg.ladder.yBottom);

    // Massive viaduct pier pillars
    [80, 280, 520].forEach((px) => {
      this.add.rectangle(px, 500, 36, 760, 0x151e29).setStrokeStyle(1, 0x233142).setDepth(-3);
      // Pillar corbel bracket
      this.add.triangle(px + 18, 140, 0, 0, 0, 40, 24, 0, 0x151e29).setDepth(-3);
      this.add.triangle(px - 18, 140, 0, 0, 0, 40, -24, 0, 0x151e29).setDepth(-3);
    });

    // Emergency Phosphor Chemlight 01 (Vibrant green/emerald chemical light flare)
    const chemX = cfg.chemlight.x;
    const chemY = cfg.chemlight.y;
    const chemStick = this.add.rectangle(chemX, chemY, 6, 20, 0x34d399).setDepth(2);
    this.add.rectangle(chemX, chemY, 2, 16, 0xa7f3d0).setDepth(3);

    if (this.textures.exists("fx_radial_glow")) {
      const chemGlow = this.add
        .image(chemX, chemY, "fx_radial_glow")
        .setDisplaySize(260, 260)
        .setTint(0x10b981)
        .setAlpha(0.42)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(1);

      this.tweens.add({
        targets: chemGlow,
        alpha: 0.28,
        scaleX: 0.92,
        scaleY: 0.92,
        duration: 2000,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });

      // Ground water puddle reflection
      if (this.textures.exists("fx_puddle_glint")) {
        this.add
          .image(chemX, GROUND_TOP - 2, "fx_puddle_glint")
          .setDisplaySize(90, 10)
          .setTint(0x34d399)
          .setAlpha(0.38)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(1);
      }
    }

    // Ladder foot marker: Amber chemical light near service ladder descent
    if (this.textures.exists("fx_radial_glow")) {
      this.add.rectangle(130, 860, 4, 16, 0xd9a441).setDepth(2);
      this.add
        .image(130, 860, "fx_radial_glow")
        .setDisplaySize(160, 160)
        .setTint(0xd9a441)
        .setAlpha(0.26)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(1);
    }

    this.chemLights.push(chemStick);

    // Broken overhead bulb socket (dead electricity theme)
    this.createBrokenBulb(240, 480);
    this.createBrokenBulb(460, 480);

    // Heavy iron culvert bulkhead wall dividing Area 1 and Area 2
    this.createDoorway(680, 360, "CULVERT PORTAL 01", 44, 0x080d12);
  }

  createArea2_SluiceBasin() {
    const cfg = puzzleConfig.sluiceBasin;
    const area = AREAS[1];
    const w = area.end - area.start;
    const cx = area.start + w / 2;

    // Subterranean brick tiles background
    if (this.textures.exists("tex_subway_tiles")) {
      this.add.tileSprite(cx, 500, w, 760, "tex_subway_tiles").setAlpha(0.55).setDepth(-4);
    }

    // Elevated iron catwalk where sluice wheel is mounted
    const cw = cfg.catwalk;
    const catwalkPlatform = this.add.rectangle(cw.x, cw.y, cw.width, cw.height, 0x1c2530).setDepth(1);
    catwalkPlatform.setStrokeStyle(1, 0x3d4e62);
    this.physics.add.existing(catwalkPlatform, true);
    this.makeOneWayPlatform(catwalkPlatform);
    this.solidPlatforms.add(catwalkPlatform);

    // Catwalk access ladder (placed cleanly outside catwalk left edge)
    const lad = cfg.ladder;
    this.createLadder(lad.x, lad.yTop, lad.yBottom);

    // Manual Sluice Wheel visual (container pivots cleanly in place)
    const wheelContainer = this.add.container(cfg.valveWheel.x, cfg.valveWheel.y).setDepth(2);
    const wheel = this.add.circle(0, 0, 18, 0x242e39).setStrokeStyle(3, 0xd9a441);
    const spoke1 = this.add.rectangle(0, 0, 28, 3, 0xd9a441);
    const spoke2 = this.add.rectangle(0, 0, 3, 28, 0xd9a441);
    wheelContainer.add([wheel, spoke1, spoke2]);
    this.sluiceWheelGroup = [wheelContainer];

    // High water basin rectangle (initially high unless already drained in save)
    const waterW = cfg.waterEndX - cfg.waterStartX;
    const isDrained = Boolean(this.chapterState.sluiceDrained);
    const waterTopY = isDrained ? cfg.waterLowY : cfg.waterHighY;
    const waterInitialH = GROUND_TOP - waterTopY;
    this.sluiceWater = this.add
      .rectangle(cfg.waterStartX + waterW / 2, waterTopY + waterInitialH / 2, waterW, waterInitialH, 0x0e2630, 0.75)
      .setDepth(2);

    // Low ceiling pipe bulkhead at x = 1440 (blocks player when water is high)
    this.pipeBulkhead = this.add.rectangle(cfg.pipeBulkhead.x, cfg.pipeBulkhead.y, cfg.pipeBulkhead.width, cfg.pipeBulkhead.height, 0x141c24).setDepth(1);
    this.pipeBulkhead.setStrokeStyle(2, 0x2c3b4d);
    this.physics.add.existing(this.pipeBulkhead, true);
    this.roomWalls.add(this.pipeBulkhead);
    if (isDrained && this.pipeBulkhead.body) {
      this.pipeBulkhead.body.enable = false;
      this.pipeBulkhead.setAlpha(0.4);
    }

    // Submerged concrete stepping blocks (become accessible when water drains)
    this.sluiceBlocks = [];
    cfg.steppingBlocks.forEach((b) => {
      const block = this.add.rectangle(b.x, b.y, b.width, b.height, 0x222c38).setDepth(1);
      block.setStrokeStyle(1, 0x3a4b5d);
      this.physics.add.existing(block, true);
      this.solidPlatforms.add(block);
      this.sluiceBlocks.push(block);
    });

    // Dead lamps
    this.createBrokenBulb(880, 520);
    this.createBrokenBulb(1260, 520);
  }

  createArea3_GeneratorBay() {
    const cfg = puzzleConfig.generatorBay;
    const area = AREAS[2];
    const w = area.end - area.start;
    const cx = area.start + w / 2;

    // Weeping culvert & rusted grating texture
    if (this.textures.exists("tex_drainage_culvert")) {
      this.add.tileSprite(cx, 500, w, 760, "tex_drainage_culvert").setAlpha(0.6).setDepth(-4);
    }

    // Upper rail gantry platform on left (y = 728)
    const ug = cfg.upperGantry;
    const upperGantryPlat = this.add.rectangle(ug.x, ug.y, ug.width, ug.height, 0x1f2935).setDepth(1);
    upperGantryPlat.setStrokeStyle(1, 0x3d4e62);
    this.physics.add.existing(upperGantryPlat, true);
    this.makeOneWayPlatform(upperGantryPlat);
    this.solidPlatforms.add(upperGantryPlat);

    // Ladder leading to upper gantry
    this.createLadder(cfg.ladder.x, cfg.ladder.yTop, cfg.ladder.yBottom);

    // Collapsed Pit Water Basin (deep water gap x = 1840 to 2160)
    const pitW = cfg.pit.width;
    const pitCenterX = cfg.pit.x + pitW / 2;
    this.generatorPitWater = this.add
      .rectangle(pitCenterX, GROUND_TOP - 15, pitW, 30, 0x091c24, 0.85)
      .setDepth(2);

    // Watertight crate starting on upper gantry (or already floated in saved state)
    const crateFloated = Boolean(this.chapterState.crateFloated);
    const initialCratePos = crateFloated ? cfg.floatingSpot : cfg.crate;
    this.bayCrate = new Crate(this, initialCratePos.x, initialCratePos.y, cfg.crate.width, cfg.crate.height, {
      floorY: initialCratePos.y,
      minX: 1610,
      maxX: 1880,
    });
    this.bayCrate.floorY = initialCratePos.y;
    this.bayCrate.setPosition(initialCratePos.x, initialCratePos.y);

    if (crateFloated) {
      this.bayCrate.enabled = false;
      if (this.bayCrate.body) {
        this.bayCrate.body.setImmovable(true);
        this.bayCrate.body.moves = false;
      }
      this.tweens.add({
        targets: this.bayCrate,
        y: cfg.floatingSpot.y + 4,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
    } else {
      // Custom crate pushing physics for upper gantry
      this.physics.add.collider(this.bayCrate, upperGantryPlat);
    }

    // Right exit catwalk across the pit
    const eg = cfg.exitCatwalk;
    const exitCatwalkPlat = this.add.rectangle(eg.x, eg.y, eg.width, eg.height, 0x1c2530).setDepth(1);
    exitCatwalkPlat.setStrokeStyle(1, 0x3d4e62);
    this.physics.add.existing(exitCatwalkPlat, true);
    this.makeOneWayPlatform(exitCatwalkPlat);
    this.solidPlatforms.add(exitCatwalkPlat);

    // Dead lamps
    this.createBrokenBulb(1680, 510);
    this.createBrokenBulb(2080, 510);
  }

  createArea4_ElectrifiedSump() {
    const cfg = puzzleConfig.electricSump;
    const area = AREAS[3];
    const w = area.end - area.start;
    const cx = area.start + w / 2;

    if (this.textures.exists("tex_subway_tiles")) {
      this.add.tileSprite(cx, 500, w, 760, "tex_subway_tiles").setAlpha(0.5).setDepth(-4);
    }

    // Flooded sump water pool (electrified initially)
    const sw = cfg.sumpWater;
    this.electricPool = this.add.rectangle(sw.x + sw.width / 2, sw.y, sw.width, sw.height, 0x0b1f28, 0.8).setDepth(2);

    // Dangling severed high-voltage feeder cable
    const dc = cfg.danglingCable;
    this.cableLine = this.add.line(0, 0, dc.x, dc.y, dc.x, dc.y + dc.length, 0x222e3b).setLineWidth(3).setDepth(1);
    this.sparkGlow = this.add.circle(dc.x, dc.y + dc.length, 12, 0x38bdf8, 0.8).setDepth(3);
    if (this.chapterState.circuitIsolated) {
      this.sparkGlow.setVisible(false);
    }

    // Spark particle effect loop
    this.sparkTimer = this.time.addEvent({
      delay: 450,
      loop: true,
      callback: () => {
        if (this.chapterState.circuitIsolated) return;
        this.sparkGlow.setVisible(true);
        this.soundSystem?.playElectricArc();
        this.tweens.add({
          targets: this.sparkGlow,
          scaleX: 1.8,
          scaleY: 1.8,
          alpha: 0.1,
          duration: 140,
          yoyo: true,
          onComplete: () => {
            this.sparkGlow.setScale(1);
          },
        });
      },
    });

    // Overhead maintenance catwalk & ladder
    const uc = cfg.upperCatwalk;
    const upperCatwalkPlat = this.add.rectangle(uc.x, uc.y, uc.width, uc.height, 0x1c2530).setDepth(1);
    upperCatwalkPlat.setStrokeStyle(1, 0x3d4e62);
    this.physics.add.existing(upperCatwalkPlat, true);
    this.makeOneWayPlatform(upperCatwalkPlat);
    this.solidPlatforms.add(upperCatwalkPlat);

    this.createLadder(cfg.ladder.x, cfg.ladder.yTop, cfg.ladder.yBottom);

    // Circuit Isolator Switch on upper catwalk
    this.isolatorSwitch = new Switch(this, cfg.switch.x, cfg.switch.y, cfg.switch.id, {
      requiresFuse: false,
      panelLabel: "FEEDER ISOLATOR",
      actionPrompt: "Pull circuit isolator lever",
      activatedPrompt: "Feeder #4 isolated",
    });
    if (this.chapterState.circuitIsolated) {
      this.isolatorSwitch.setRestoredState(true, true);
    }

    // Dead lamps
    this.createBrokenBulb(2700, 500);
    this.createBrokenBulb(3100, 500);
  }

  createArea5_EchoingAqueduct() {
    const cfg = puzzleConfig.acousticYard;
    const area = AREAS[4];
    const w = area.end - area.start;
    const cx = area.start + w / 2;

    if (this.textures.exists("tex_subway_tiles")) {
      this.add.tileSprite(cx, 500, w, 760, "tex_subway_tiles").setAlpha(0.65).setDepth(-4);
    }

    // Overhead pipe scaffolding platforms for acoustic stealth bypass
    this.overheadPlatforms = [];
    cfg.overheadPipes.forEach((p) => {
      const plat = this.add.rectangle(p.x, p.y, p.width, p.height, 0x222d3b).setDepth(1);
      plat.setStrokeStyle(1, 0x3e5066);
      this.physics.add.existing(plat, true);
      this.makeOneWayPlatform(plat);
      this.solidPlatforms.add(plat);
      this.overheadPlatforms.push(plat);
    });

    cfg.pipeLadders.forEach((l) => {
      this.createLadder(l.x, l.yTop, l.yBottom);
    });

    // Wanderer Acoustic Patrol
    const wCfg = cfg.wanderer;
    this.wanderer = new Wanderer(this, wCfg.x, wCfg.y, wCfg.minX, wCfg.maxX);

    // Hiding alcoves
    this.coverSpots = [];
    cfg.coverSpots.forEach((spot) => {
      const cover = new HidingSpot(this, spot.x, spot.y, spot.label);
      this.coverSpots.push(cover);
    });

    // Dead lamps
    this.createBrokenBulb(3500, 480);
    this.createBrokenBulb(3850, 480);
  }

  createArea6_PumpingStation() {
    const cfg = puzzleConfig.pumpStation;
    const area = AREAS[5];
    const w = area.end - area.start;
    const cx = area.start + w / 2;

    if (this.textures.exists("tex_drainage_culvert")) {
      this.add.tileSprite(cx, 500, w, 760, "tex_drainage_culvert").setAlpha(0.6).setDepth(-4);
    }

    // Twin Diesel Backup Pump Units
    if (this.textures.exists("tex_diesel_pump")) {
      this.add.image(4520, 830, "tex_diesel_pump").setDisplaySize(120, 70).setDepth(0);
      this.add.image(4680, 830, "tex_diesel_pump").setDisplaySize(120, 70).setDepth(0);
    } else {
      const pumpBody = this.add.rectangle(4560, 830, 160, 70, 0x1b232c).setDepth(0);
      pumpBody.setStrokeStyle(2, 0x364656);
    }

    // Heavy copper overhead fuel & hydraulic lines
    this.add.rectangle(4600, 740, 260, 8, 0x8a542b).setDepth(-2);
    this.add.rectangle(4600, 760, 260, 6, 0x475b70).setDepth(-2);

    this.add.text(4350, 650, "PUMP 07 / SERVICE INSTRUCTIONS\nFuel feeds the engine. Blue pipe discharges to the gate.\nVent trapped air with the hand primer before cranking.\nChanging the discharge valve loses the prime.", {
      fontFamily: "monospace", fontSize: "13px", color: "#cad5dc",
      backgroundColor: "#101b24", padding: { x: 12, y: 10 },
    }).setDepth(3);
    this.pumpStatusText = this.add.text(4350, 725, pumpStatus(this.chapterState), {
      fontFamily: "monospace", fontSize: "13px", color: "#e7bc69",
      backgroundColor: "#101b24", padding: { x: 8, y: 6 },
    }).setDepth(3);

    // Pressure Gauge Box
    const gaugeBox = this.add.rectangle(cfg.pressureGauge.x, cfg.pressureGauge.y, 36, 44, 0x141b22).setDepth(1);
    gaugeBox.setStrokeStyle(1, 0x384a5e);
    this.gaugeNeedle = this.add
      .rectangle(cfg.pressureGauge.x, cfg.pressureGauge.y, 12, 2, 0xd94441)
      .setOrigin(0, 0.5)
      .setAngle(this.chapterState.pumpStarted ? -35 : -140)
      .setDepth(2);

    // Hydraulic Floodgate 07
    const isGateOpen = Boolean(this.chapterState.floodgateOpen || this.chapterState.pumpStarted);
    this.floodgate = new Door(this, cfg.floodgate.x, cfg.floodgate.y, {
      id: cfg.floodgate.id,
      label: cfg.floodgate.label,
      width: cfg.floodgate.width,
      height: cfg.floodgate.height,
      requiredSwitch: "pump_started",
      locked: !isGateOpen,
      interactionText: "Floodgate 07 locked (0 Bar Hydraulic Pressure)",
    });
    if (isGateOpen) {
      this.floodgate.unlock();
      this.floodgate.open();
    }

    // Single battery diode on pump station
    const diode = this.add.circle(4420, 810, 3, 0xd9a441).setDepth(1);
    this.tweens.add({
      targets: diode,
      alpha: 0.2,
      duration: 1200,
      yoyo: true,
      repeat: -1,
    });

    this.createBrokenBulb(4360, 500);
    this.createBrokenBulb(4800, 500);
  }

  createArea7_Sector7MarshallingYard() {
    const cfg = puzzleConfig.signalCabin;
    const area = AREAS[6];
    const w = area.end - area.start;
    const cx = area.start + w / 2;

    // Shattered glass skylights above letting in stormy rain
    for (let sx = area.start + 60; sx < area.end - 60; sx += 180) {
      const skylight = this.add.rectangle(sx, 120, 120, 24, 0x223040, 0.4).setDepth(-3);
      skylight.setStrokeStyle(1, 0x4a617a);
    }

    // Distant abandoned boxcar silhouette
    const boxcar = this.add.rectangle(5180, 820, 160, 80, 0x101720).setDepth(-2);
    boxcar.setStrokeStyle(1, 0x243242);

    // Signal Cabin 07 Structure on iron pilings
    const st = cfg.stairs;
    const stairsPlat = this.add.rectangle(st.x, st.y, st.width, st.height, 0x1c2532).setDepth(1);
    stairsPlat.setStrokeStyle(1, 0x3d4e62);
    this.physics.add.existing(stairsPlat, true);
    this.solidPlatforms.add(stairsPlat);

    const cp = cfg.cabinPlatform;
    const cabinPlat = this.add.rectangle(cp.x, cp.y, cp.width, cp.height, 0x1a232f).setDepth(1);
    cabinPlat.setStrokeStyle(1, 0x475b72);
    this.physics.add.existing(cabinPlat, true);
    this.solidPlatforms.add(cabinPlat);

    // Cabin building walls and roof
    const cabinWalls = this.add.rectangle(cp.x, cp.y - 70, 240, 120, 0x121a24).setDepth(-1);
    cabinWalls.setStrokeStyle(2, 0x2e3d50);

    // Illuminated cabin window (warm kerosene lantern inside)
    const cabinWindow = this.add.rectangle(cp.x - 30, cp.y - 70, 60, 40, 0xd9a441, 0.45).setDepth(0);
    cabinWindow.setStrokeStyle(2, 0x946b21);
    const lanternGlow = this.add.circle(cp.x - 30, cp.y - 70, 90, 0xd9a441, 0.12).setDepth(0);
    this.tweens.add({
      targets: lanternGlow,
      alpha: 0.08,
      duration: 1600,
      yoyo: true,
      repeat: -1,
    });

    // Rowan's silhouette in window
    this.add.rectangle(cp.x - 30, cp.y - 65, 18, 30, 0x0b1016).setDepth(1);
  }

  createWaterDetails() {
    // Layered currents and reflections make the dangerous surface readable.
    const pools = [
      { x: puzzleConfig.generatorBay.pit.x, width: puzzleConfig.generatorBay.pit.width, y: 850 },
      { x: puzzleConfig.electricSump.sumpWater.x, width: puzzleConfig.electricSump.sumpWater.width, y: 854 },
    ];
    pools.forEach((pool, index) => {
      this.add.rectangle(pool.x + pool.width / 2, pool.y + 16, pool.width, 32, 0x123e4b, 0.65).setDepth(3);
      for (let i = 0; i < 14; i++) {
        const ripple = this.add.rectangle(pool.x + 12 + i * (pool.width - 40) / 14,
          pool.y + (i % 4) * 7, 10 + (i % 3) * 7, 1, 0x79b6bf, 0.45).setDepth(4);
        this.tweens.add({ targets: ripple, x: ripple.x + 16, alpha: 0.1,
          duration: 850 + i * 80, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      }
      this.add.text(pool.x + 8, pool.y - 48, index === 0 ? "DEEP WATER / USE FLOATING CRATE" : "LIVE CABLE / ISOLATE SUPPLY", {
        fontFamily: "monospace", fontSize: "10px", color: "#e3ba71", backgroundColor: "#101b24",
        padding: { x: 6, y: 4 },
      }).setDepth(4);
    });
  }

  makeOneWayPlatform(platform) {
    if (platform?.body) {
      platform.body.checkCollision.down = false;
      platform.body.checkCollision.left = false;
      platform.body.checkCollision.right = false;
    }
  }

  createLadder(x, topY, bottomY) {
    const h = bottomY - topY;
    const cy = topY + h / 2;

    if (!this.ladders) this.ladders = [];
    this.ladders.push({ x, yTop: topY, yBottom: bottomY });

    // Twin side rails
    this.add.rectangle(x - 10, cy, 3, h, 0x3a4f66).setDepth(0);
    this.add.rectangle(x + 10, cy, 3, h, 0x3a4f66).setDepth(0);

    // Rungs every 18px with highlighted grip face
    for (let y = topY + 8; y <= bottomY - 8; y += 18) {
      const isTopBottom = (y === topY + 8 || y >= bottomY - 20);
      const rungColor = isTopBottom ? 0xd9a441 : 0x5b7594;
      this.add.rectangle(x, y, 20, 3, rungColor).setDepth(0);
    }
  }

  createBrokenBulb(x, y) {
    // Ceiling conduit fixture
    this.add.rectangle(x, y - 8, 8, 6, 0x161e27).setDepth(0);
    // Broken filament socket
    this.add.circle(x, y, 4, 0x222a33).setStrokeStyle(1, 0x334050).setDepth(0);
  }

  createDoorway(x, wallTopY, label, width = 48, portalColor = 0x080d12) {
    const doorHeight = 130;
    const doorTopY = GROUND_TOP - doorHeight;
    const bulkheadH = Math.max(20, doorTopY - wallTopY);

    const upperSolid = this.add.rectangle(x, wallTopY + bulkheadH / 2, width + 8, bulkheadH, 0x141c26);
    upperSolid.setStrokeStyle(1, 0x283647);
    this.physics.add.existing(upperSolid, true);
    this.roomWalls.add(upperSolid);

    const portal = this.add.rectangle(x, doorTopY + doorHeight / 2, width, doorHeight, portalColor).setDepth(-1);
    portal.setStrokeStyle(1, 0x223040);
  }

  setupInteractions() {
    // 1. Engineer's Flood Warning Note (Area 1)
    const cfgA1 = puzzleConfig.viaductDescent;
    this.propNote = new InspectableProp(this, cfgA1.clipboard.x, cfgA1.clipboard.y, {
      promptText: "Read drainage log",
      dialogueKey: "C2_MAINTENANCE_NOTE",
      onInteract: () => {
        if (this.chapterState.noteRead) return;
        this.chapterState.noteRead = true;
        this.storySystem.setFlag(STORY_FLAGS.C2_NOTE_READ);
        this.objectiveSystem.setObjective("C2_DRAIN_SLUICE");
        this.saveGame();
      },
      visualFn: (cont) => {
        const board = this.add.rectangle(0, 0, 18, 26, 0x332517).setStrokeStyle(1, 0x5a4128);
        const paper = this.add.rectangle(0, 2, 14, 20, 0x94a3b8);
        cont.add([board, paper]);
      },
    });
    this.interactionSystem.register(this.propNote);

    // Optional archive evidence: never gates the main drainage route.
    const recordId = "northern_maintenance_record";
    const recordPosition = cfgA1.archiveRecord;
    const recordLabel = this.add.text(recordPosition.x, recordPosition.y - 52,
      this.storySystem.hasClue(recordId) ? "ARCHIVE / RECORD SAVED" : "CONTINUITY / ARCHIVE", {
        fontFamily: "monospace", fontSize: "10px", color: "#b9cfda",
        backgroundColor: "#101b24", padding: { x: 5, y: 4 },
      }).setOrigin(0.5).setDepth(3);
    this.archiveRecord = new InspectableProp(this, recordPosition.x, recordPosition.y, {
      getPromptText: () => this.storySystem.hasClue(recordId) ? "Reread northern relay record" : "Read archived maintenance record",
      dialogueKey: "C2_NORTHERN_MAINTENANCE_RECORD",
      onInteract: () => {
        if (!this.storySystem.hasClue(recordId)) {
          this.storySystem.addClue(recordId);
          this.soundSystem?.playMiraMotif();
          recordLabel.setText("ARCHIVE / RECORD SAVED");
          this.saveGame();
        }
      },
      visualFn: cont => {
        cont.add(this.add.rectangle(0, 0, 38, 60, 0x23333e).setStrokeStyle(2, 0x526570));
        cont.add(this.add.rectangle(0, -6, 28, 30, 0x0b171e).setStrokeStyle(1, 0x73a6b1));
        cont.add(this.add.rectangle(0, -5, 18, 22, 0xd5cbb5));
        for (let line = 0; line < 4; line++) {
          cont.add(this.add.rectangle(-1, -11 + line * 5, 12, 1, 0x747268));
        }
        cont.add(this.add.circle(12, 22, 2, 0xd9a441));
      },
    });
    this.interactionSystem.register(this.archiveRecord);

    // 2. Sluice Gate Drainage Wheel (Area 2)
    const cfgA2 = puzzleConfig.sluiceBasin;
    this.propSluiceWheel = new InspectableProp(this, cfgA2.valveWheel.x, cfgA2.valveWheel.y, {
      promptText: "Turn sluice valve wheel",
      dialogueKey: "C2_SLUICE_DRAINED",
      onInteract: () => {
        if (this.chapterState.sluiceDrained) return;
        this.chapterState.sluiceDrained = true;
        this.storySystem.setFlag(STORY_FLAGS.C2_SLUICE_DRAINED);
        this.soundSystem?.playSluiceDrain();

        // Animate wheel spinning
        this.tweens.add({
          targets: this.sluiceWheelGroup,
          angle: 360,
          duration: 900,
          ease: "Cubic.easeOut",
        });

        // Drain water level down
        const newH = GROUND_TOP - cfgA2.waterLowY;
        this.tweens.add({
          targets: this.sluiceWater,
          y: cfgA2.waterLowY + newH / 2,
          displayHeight: newH,
          duration: 1200,
          ease: "Sine.easeInOut",
        });

        // Remove pipe bulkhead collision obstacle so player can pass through
        if (this.pipeBulkhead && this.pipeBulkhead.body) {
          this.pipeBulkhead.body.enable = false;
          this.pipeBulkhead.setAlpha(0.4);
        }

        this.propSluiceWheel.enabled = false;
        this.saveGame();
        this.objectiveSystem.setObjective("C2_CROSS_BAY");
      },
    });
    if (this.chapterState.sluiceDrained) {
      this.propSluiceWheel.enabled = false;
    }
    this.interactionSystem.register(this.propSluiceWheel);

    // 3. Watertight Crate on Upper Gantry (Area 3)
    this.interactionSystem.register(this.bayCrate);

    // 4. Circuit Isolator Breaker (Area 4)
    this.interactionSystem.register(this.isolatorSwitch);
    this.events.on("switch:activated", (switchId) => {
      if (switchId === "switch_isolator") {
        this.chapterState.circuitIsolated = true;
        this.storySystem.setFlag(STORY_FLAGS.C2_CIRCUIT_ISOLATED);
        this.soundSystem?.playBreakerThrow();

        // Extinguish sparks & cable glow
        if (this.sparkGlow) this.sparkGlow.setVisible(false);
        if (this.sparkTimer) this.sparkTimer.remove(false);

        this.dialogueSystem.start("C2_CIRCUIT_CUT", () => {
          this.saveGame();
          this.objectiveSystem.setObjective("C2_ACOUSTIC_EVASION");
        });
      }
    });

    // 5. Sound Distraction Valve / Wrench (Area 5)
    const cfgA5 = puzzleConfig.acousticYard;
    this.propDistraction = new InspectableProp(this, cfgA5.distractionValve.x, cfgA5.distractionValve.y, {
      promptText: "Drop heavy wrench into drain",
      dialogueKey: "C2_STEAM_DISTRACTION",
      onInteract: () => {
        if (this.chapterState.acousticDistracted) return;
        this.chapterState.acousticDistracted = true;
        this.storySystem.setFlag(STORY_FLAGS.C2_ACOUSTIC_DISTRACTED);
        this.soundSystem?.playMetalClatter();

        // Wanderer lured far to the left away from the exit
        if (this.wanderer) {
          this.wanderer.distract(3660, 4000);
        }
        this.propDistraction.enabled = false;
        this.saveGame();
      },
      visualFn: (cont) => {
        const wrench = this.add.rectangle(0, 0, 22, 6, 0x47596e).setStrokeStyle(1, 0x687d96);
        cont.add(wrench);
      },
    });
    if (this.chapterState.acousticDistracted) {
      this.propDistraction.enabled = false;
    }
    this.interactionSystem.register(this.propDistraction);

    // Cover spots
    this.coverSpots.forEach((spot) => this.interactionSystem.register(spot));

    // 6. Diesel Auxiliary Fuel Valve (Area 6)
    const cfgA6 = puzzleConfig.pumpStation;
    this.propFuelValve = new InspectableProp(this, cfgA6.fuelValve.x, cfgA6.fuelValve.y, {
      promptText: "Open diesel fuel petcock",
      dialogueKey: "C2_PUMP_VALVE_OPENED",
      onInteract: () => {
        this.chapterState.dieselValveOpen = true;
        this.pumpStatusText.setText(pumpStatus(this.chapterState));
        this.storySystem.setFlag(STORY_FLAGS.C2_DIESEL_VALVE_OPEN);
        this.soundSystem?.playLever();
        this.propFuelValve.enabled = false;
        this.saveGame();
      },
      visualFn: (cont) => {
        const valve = this.add.circle(0, 0, 10, 0xb8860b).setStrokeStyle(2, 0xd9a441);
        cont.add(valve);
      },
    });
    if (this.chapterState.dieselValveOpen) {
      this.propFuelValve.enabled = false;
    }
    this.interactionSystem.register(this.propFuelValve);

    const updatePumpFeedback = () => {
      this.pumpStatusText.setText(pumpStatus(this.chapterState));
      this.gaugeNeedle.setAngle(this.chapterState.pumpStarted ? -35 : this.chapterState.pumpPrimed ? -75 : -140);
      this.saveGame();
    };
    const outlet = new InspectableProp(this, 4800, 844, {
      getPromptText: () => this.chapterState.pumpOutletOpen ? "Close discharge valve (loses prime)" : "Open discharge valve",
      onInteract: () => {
        togglePumpOutlet(this.chapterState);
        this.soundSystem?.playLever();
        updatePumpFeedback();
      },
      visualFn: cont => {
        cont.add(this.add.circle(0, 0, 13, 0x173544).setStrokeStyle(3, 0x70c5d7));
        cont.add(this.add.rectangle(0, 0, 20, 3, 0x70c5d7));
      },
    });
    const primer = new InspectableProp(this, 4520, 790, {
      promptText: "Work hand primer",
      onInteract: () => {
        if (primePump(this.chapterState)) this.soundSystem?.playLever();
        updatePumpFeedback();
      },
      visualFn: cont => {
        cont.add(this.add.rectangle(0, 8, 8, 24, 0x657c87));
        cont.add(this.add.rectangle(0, -5, 28, 6, 0xe7bc69));
      },
    });
    this.interactionSystem.register(outlet);
    this.interactionSystem.register(primer);

    // 7. Diesel Flywheel Starter (Area 6)
    this.propFlywheel = new InspectableProp(this, cfgA6.flywheelStarter.x, cfgA6.flywheelStarter.y, {
      promptText: "Crank manual flywheel starter",
      getPromptText: () =>
        this.chapterState.dieselValveOpen
          ? "Crank manual flywheel starter"
          : "Flywheel dry (Open diesel petcock first)",
      canInteract: (player) => {
        if (this.chapterState.pumpStarted) return false;
        return Math.abs(player.x - cfgA6.flywheelStarter.x) < 56 && Math.abs(player.y - cfgA6.flywheelStarter.y) < 56;
      },
      onInteract: () => {
        if (!canStartPump(this.chapterState)) {
          updatePumpFeedback();
          return;
        }
        if (this.chapterState.pumpStarted) return;
        this.chapterState.pumpStarted = true;
        this.pumpStatusText.setText(pumpStatus(this.chapterState));
        this.storySystem.setFlag(STORY_FLAGS.C2_DIESEL_PUMP_STARTED);
        this.soundSystem?.playDieselRumble();

        // Pressure gauge climbs into green
        if (this.gaugeNeedle) {
          this.tweens.add({
            targets: this.gaugeNeedle,
            angle: -35,
            duration: 800,
            ease: "Quad.easeOut",
          });
        }

        // Lift Floodgate 07
        this.dialogueSystem.start("C2_PUMP_STARTED", () => {
          this.soundSystem?.playGateHydraulic();
          this.floodgate.unlock();
          this.floodgate.open();
          this.chapterState.floodgateOpen = true;
          this.storySystem.setFlag(STORY_FLAGS.C2_FLOODGATE_OPEN);
          this.objectiveSystem.setObjective("C2_MEET_ROWAN");
          this.saveGame();
        });

        this.propFlywheel.enabled = false;
      },
      visualFn: (cont) => {
        const flywheel = this.add.circle(0, 0, 14, 0x1f2935).setStrokeStyle(2, 0x475b70);
        cont.add(flywheel);
      },
    });
    if (this.chapterState.pumpStarted) {
      this.propFlywheel.enabled = false;
    }
    this.interactionSystem.register(this.propFlywheel);

    // 8. Rowan's Intercom Console (Area 7)
    const cfgA7 = puzzleConfig.signalCabin;
    this.propIntercom = new InspectableProp(this, cfgA7.intercom.x, cfgA7.intercom.y, {
      promptText: "Contact Rowan on cabin intercom",
      dialogueKey: "C2_ROWAN_INTERCOM",
      onInteract: () => {
        if (this.chapterState.rowanMet) return;
        this.chapterState.rowanMet = true;
        this.storySystem.setFlag(STORY_FLAGS.C2_ROWAN_CONTACTED);
        this.triggerChapter2Ending();
      },
      visualFn: (cont) => {
        const box = this.add.rectangle(0, 0, 24, 32, 0x141c24).setStrokeStyle(1, 0x3d4e62);
        const grill = this.add.rectangle(0, -4, 16, 10, 0x0a0e14);
        const led = this.add.circle(6, 8, 2, 0x22c55e);
        cont.add([box, grill, led]);
      },
    });
    this.interactionSystem.register(this.propIntercom);
  }

  setupCompletionCard() {
    this.completionContainer = this.add.container(640, 360).setScrollFactor(0).setDepth(500).setVisible(false);

    const overlay = this.add.rectangle(0, 0, 1280, 720, 0x070b10, 0.95);
    const box = this.add.rectangle(0, 0, 760, 360, 0x0f151e);
    box.setStrokeStyle(2, 0x38bdf8);

    const label = this.add
      .text(0, -125, "NIGHTFALL: THE LAST DELIVERY", {
        fontFamily: "monospace",
        fontSize: "13px",
        color: "#38bdf8",
        letterSpacing: 3,
      })
      .setOrigin(0.5);

    const title = this.add
      .text(0, -75, "CHAPTER 2 COMPLETE", {
        fontFamily: "monospace",
        fontSize: "28px",
        fontStyle: "bold",
        color: "#f8fafc",
        letterSpacing: 2,
      })
      .setOrigin(0.5);

    const subtitle = this.add
      .text(0, -35, "THE DROWNED DEPTHS", {
        fontFamily: "monospace",
        fontSize: "18px",
        color: "#7dd3fc",
        letterSpacing: 2,
      })
      .setOrigin(0.5);

    this.clueStatusText = this.add
      .text(0, 15, "★ The Genesis Relay Key Decrypted.\nThe truth of The Quarantine has been revealed.\nProceeding to Sector 8 Viaduct Bridge...", {
        fontFamily: "monospace",
        fontSize: "14px",
        color: "#94a3b8",
        align: "center",
        lineSpacing: 6,
      })
      .setOrigin(0.5);

    // Primary Interactive Button: Replay Chapter 2
    this.btnReplayC2 = this.add.rectangle(0, 85, 340, 42, 0x162c3d).setStrokeStyle(2, 0x38bdf8);
    this.btnReplayText = this.add
      .text(0, 85, "▶ REPLAY CHAPTER 2 [E]", {
        fontFamily: "monospace",
        fontSize: "13px",
        fontStyle: "bold",
        color: "#38bdf8",
        letterSpacing: 2,
      })
      .setOrigin(0.5);

    this.btnReplayC2.setInteractive({ useHandCursor: true });
    this.btnReplayC2.on("pointerover", () => {
      this.btnReplayC2.setFillStyle(0x22435d);
      this.btnReplayText.setColor("#f8fafc");
    });
    this.btnReplayC2.on("pointerout", () => {
      this.btnReplayC2.setFillStyle(0x162c3d);
      this.btnReplayText.setColor("#38bdf8");
    });
    this.btnReplayC2.on("pointerdown", () => {
      this.scene.restart({ newGame: true });
    });

    const restartPrompt = this.add
      .text(0, 140, "[M] Main Menu   |   [1] Return to Chapter 1", {
        fontFamily: "monospace",
        fontSize: "12px",
        color: "#6b8096",
      })
      .setOrigin(0.5);

    this.completionContainer.add([
      overlay,
      box,
      label,
      title,
      subtitle,
      this.clueStatusText,
      this.btnReplayC2,
      this.btnReplayText,
      restartPrompt,
    ]);
  }

  triggerChapter2Ending() {
    this.player.setInputEnabled(false);
    this.player.body.setVelocityX(0);

    this.time.delayedCall(800, () => {
      this.soundSystem?.playSignalChime();
      this.storySystem.setFlag(STORY_FLAGS.C2_COMPLETE);
      this.objectiveSystem.complete();
      this.saveGame();

      this.cameras.main.fadeOut(1000);
      this.time.delayedCall(1100, () => {
        this.showChapterCompleteScreen();
      });
    });
  }

  handleWandererDetected() {
    if (this.isResetting) return;
    this.isResetting = true;

    this.bayCrate?.release();
    this.player.setInputEnabled(false);
    this.player.body.setVelocity(0, 0);

    this.cameras.main.fadeOut(350, 8, 12, 18);

    this.time.delayedCall(400, () => {
      this.coverSpots?.forEach((spot) => {
        if (spot.occupant === this.player) {
          spot.exitCover(this.player);
        }
      });

      this.player.setPosition(this.checkpoint.x, this.checkpoint.y);
      this.player.body.setVelocity(0, 0);

      if (this.wanderer) {
        this.wanderer.resetPatrol();
      }

      this.cameras.main.fadeIn(400);

      this.time.delayedCall(400, () => {
        this.player.setInputEnabled(true);
        this.isResetting = false;
      });
    });
  }

  showChapterCompleteScreen() {
    this.chapterCompleted = true;
    this.cameras.main.resetFX();
    this.cameras.main.fadeIn(600);
    this.completionContainer.setVisible(true);
    this.completionContainer.setAlpha(0);

    this.tweens.add({
      targets: this.completionContainer,
      alpha: 1,
      duration: 600,
      ease: "Quad.easeOut",
    });

    // Dedicated keydown handler guaranteeing transition on E, Space, Enter, M, 1
    const onCompletionKey = (event) => {
      if (!this.chapterCompleted) return;
      if (
        event.code === "KeyE" ||
        event.key === "e" ||
        event.key === "E" ||
        event.code === "Space" ||
        event.code === "Enter"
      ) {
        this.input.keyboard.off("keydown", onCompletionKey);
        this.scene.restart({ newGame: true });
      } else if (event.code === "KeyM" || event.key === "m" || event.key === "M") {
        this.input.keyboard.off("keydown", onCompletionKey);
        this.scene.start("MenuScene");
      } else if (event.code === "Digit1" || event.key === "1") {
        this.input.keyboard.off("keydown", onCompletionKey);
        this.scene.start("Chapter1Scene", { newGame: true });
      }
    };
    this.input.keyboard.on("keydown", onCompletionKey);
  }

  saveGame() {
    if (this.chapterCompleted) return;

    this.saveSystem.save({
      chapter: 2,
      checkpoint: this.checkpoint,
      currentObjectiveId: this.objectiveSystem?.currentObjective?.id || null,
      story: this.storySystem ? this.storySystem.getStoryState() : { flags: [], clues: [], inventory: [] },
      world: {
        ...this.chapterState,
        visitedAreas: { ...this.visitedAreas },
      },
    });
  }

  update(time, delta) {
    if (this.isResetting || this.chapterCompleted) return;
    this.player.update(time, delta);
    this.interactionSystem.update();
    this.dialogueSystem.update();

    // Update courier shoulder rim light
    if (this.playerGlow && this.player) {
      this.playerGlow.setPosition(this.player.x, this.player.y - 10);
    }

    // Area arrival narrative & objective beats + checkpoints
    const px = this.player.x;
    const feetY = this.player.body ? this.player.body.bottom : this.player.y + 48;
    const playerOnGround = Boolean(this.player.body && (this.player.body.blocked.down || this.player.body.touching.down));
    const canTriggerArrivalDialogue = !this.player.isOnLadder && playerOnGround && !this.dialogueSystem.isOpen;

    // Checkpoints and arrival dialogue are independent: climbing into an area
    // must not permanently consume its introduction or overwrite a later objective.
    const checkpoints = [
      { boundary: 4240, x: 4280 }, { boundary: 3360, x: 3420 },
      { boundary: 2480, x: 2520 }, { boundary: 760, x: 780 },
    ];
    const reached = checkpoints.find(point => px > point.boundary);
    if (reached && reached.x > this.checkpoint.x) {
      this.checkpoint = { x: reached.x, y: GROUND_TOP - 60 };
      this.saveGame();
    }
    const arrivals = [
      { key: "bay", start: 1540, end: 2480, objective: "C2_CROSS_BAY", dialogue: "C2_GENERATOR_BAY_LOOK", solved: "crateFloated" },
      { key: "sump", start: 2480, end: 3360, objective: "C2_ISOLATE_CIRCUIT", dialogue: "C2_ELECTRIC_WARNING", solved: "circuitIsolated" },
      { key: "aqueduct", start: 3360, end: 4240, objective: "C2_ACOUSTIC_EVASION", dialogue: "C2_ACOUSTIC_WARN", solved: "acousticDistracted" },
      { key: "pump", start: 4240, end: 5040, objective: "C2_RESTORE_PUMPS", dialogue: "C2_PUMP_STATION_ARRIVED", solved: "pumpStarted" },
      { key: "cabin", start: 5040, end: WORLD_WIDTH, objective: "C2_MEET_ROWAN", dialogue: "C2_ROWAN_CABIN_ARRIVED", solved: "rowanMet" },
    ];
    const arrival = arrivals.find(area => px >= area.start && px < area.end);
    if (arrival && !this.visitedAreas[arrival.key] && canTriggerArrivalDialogue) {
      this.visitedAreas[arrival.key] = true;
      if (!this.chapterState[arrival.solved]) {
        this.objectiveSystem.setObjective(arrival.objective);
        this.dialogueSystem.start(arrival.dialogue);
      }
      this.saveGame();
    }

    // Wanderer stealth updates
    if (this.wanderer && !this.isResetting) {
      if (this.dialogueSystem.isOpen) {
        this.wanderer.body.setVelocityX(0);
      } else {
        this.wanderer.updateStealth(this.player, delta);
      }
    }

    // Sluice basin high water obstruction (Area 2)
    if (!this.chapterState.sluiceDrained && px >= 920 && px <= 1440 && feetY >= GROUND_TOP - 14) {
      this.player.setX(892);
      this.player.body.setVelocityX(0);
      if (!this.dialogueSystem.isOpen) {
        this.dialogueSystem.start("C2_SLUICE_VALVE_INSPECT");
      }
    }

    // 1. Crate falling off upper gantry into generator pit (Area 3)
    const cfgBay = puzzleConfig.generatorBay;
    if (!this.chapterState.crateFloated && this.bayCrate) {
      // If player pushes crate past gantry edge (x >= 1840)
      if (this.bayCrate.x >= 1840) {
        this.chapterState.crateFloated = true;
        this.bayCrate.release();
        this.bayCrate.enabled = false;

        // Animate crate falling and splashing into flood basin
        this.tweens.add({
          targets: this.bayCrate,
          x: cfgBay.floatingSpot.x,
          y: cfgBay.floatingSpot.y,
          duration: 480,
          ease: "Quad.easeIn",
          onComplete: () => {
            this.soundSystem?.playWaterSplash();
            this.bayCrate.floorY = cfgBay.floatingSpot.y;
            this.bayCrate.setPosition(cfgBay.floatingSpot.x, cfgBay.floatingSpot.y);
            this.bayCrate.enabled = false;
            if (this.bayCrate.body) {
              this.bayCrate.body.setImmovable(true);
              this.bayCrate.body.moves = false;
              this.bayCrate.body.setVelocity(0, 0);
            }
            this.saveGame();

            // Bobbing animation on water
            this.tweens.add({
              targets: this.bayCrate,
              y: cfgBay.floatingSpot.y + 4,
              duration: 900,
              yoyo: true,
              repeat: -1,
              ease: "Sine.easeInOut",
            });

            this.dialogueSystem.start("C2_CRATE_FLOATED");
          },
        });
      }
    }

    // Water stays dangerous after the crate floats: the crate is a foothold, not a drain.
    const inDeepWater = px > cfgBay.pit.x && px < cfgBay.pit.x + cfgBay.pit.width
      && feetY > 852;
    const sw = puzzleConfig.electricSump.sumpWater;
    const inLiveWater = !this.chapterState.circuitIsolated
      && px > sw.x && px < sw.x + sw.width && feetY > sw.y + 4;
    if (!this.isResetting && !this.chapterCompleted && (inDeepWater || inLiveWater)) {
      if (inLiveWater) this.soundSystem?.playElectricArc();
      else this.soundSystem?.playWaterSplash();
      this.cameras.main.flash(140, 45, 110, 145);
      this.handleWandererDetected();
    }

    // 3. Subterranean water drips falling animation
    for (let i = 0; i < this.waterDrips.length; i++) {
      const drip = this.waterDrips[i];
      const spd = drip.getData("speedY");
      drip.y += spd;
      if (drip.y >= drip.getData("targetY")) {
        drip.y = drip.getData("originY");
        drip.x = Phaser.Math.Between(40, WORLD_WIDTH - 40);
      }
    }

    // 4. Keyboard handling on completion screen
    if (this.chapterCompleted) {
      if (this.mKey && Phaser.Input.Keyboard.JustDown(this.mKey)) {
        this.scene.start("MenuScene");
        return;
      }
      if (this.oneKey && Phaser.Input.Keyboard.JustDown(this.oneKey)) {
        this.scene.start("Chapter1Scene", { newGame: true });
        return;
      }
      if (this.completionEKey && Phaser.Input.Keyboard.JustDown(this.completionEKey)) {
        this.scene.restart({ newGame: true });
        return;
      }
    }
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this.events.off("wanderer:detected");
    this.events.off("switch:activated");
    if (this.sparkTimer) this.sparkTimer.remove(false);
    if (this.soundSystem) this.soundSystem.destroy();
    if (this.interactionSystem) this.interactionSystem.destroy();
    if (this.dialogueSystem) this.dialogueSystem.destroy();
    if (this.objectiveSystem) this.objectiveSystem.destroy();
    if (this.storySystem) this.storySystem.destroy();
    this.tweens.killAll();
  }
}
