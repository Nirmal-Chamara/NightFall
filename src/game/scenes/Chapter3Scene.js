import Phaser from "phaser";
import { chapter3Gates, chapter3Objective } from "../systems/Chapter3Progress.js";
import CircuitBoard from "../systems/CircuitBoard.js";
import { relayFault } from "../systems/RelayPuzzle.js";
import Player from "../entities/Player.js";
import InspectableProp from "../objects/InspectableProp.js";
import InteractionSystem from "../systems/InteractionSystem.js";
import DialogueSystem from "../systems/DialogueSystem.js";
import ObjectiveSystem from "../systems/ObjectiveSystem.js";
import StorySystem from "../systems/StorySystem.js";
import SaveSystem from "../systems/SaveSystem.js";
import SoundSystem from "../systems/SoundSystem.js";

export default class Chapter3Scene extends Phaser.Scene {
  constructor() { super("Chapter3Scene"); }
  preload() { this.load.image("settlement_characters", "assets/images/settlement_characters.png"); }
  create() {
    this.puzzleOpen = false;
    this.circuitBoard = new CircuitBoard(this);
    const atlas = this.textures.get("settlement_characters");
    const source = atlas.getSourceImage();
    if (!atlas.has("nia")) {
      atlas.add("nia", 0, 0, 0, source.width / 2, source.height);
      atlas.add("evelyn", 0, source.width / 2, 0, source.width / 2, source.height);
    }
    this.saveSystem = new SaveSystem();
    const saved = this.saveSystem.load();
    this.state = { niaMet: false, evelynMet: false, route: 0, power: 1, restored: false, relayRepaired: false,
      ...(saved?.chapter === 3 ? saved.world : {}) };
    this.physics.world.setBounds(0, 0, 3200, 720);
    this.cameras.main.setBounds(0, 0, 3200, 720).setBackgroundColor("#101b26");
    this.lamps = [];
    for (let x = 0; x < 3200; x += 240) {
      this.add.rectangle(x + 110, 400, 210, 450, 0x172734).setStrokeStyle(2, 0x304450);
      for (let y = 240; y < 560; y += 75) {
        this.add.rectangle(x + 65, y, 32, 42, 0x0b141d);
        this.add.rectangle(x + 145, y, 32, 42, 0x0b141d);
      }
      this.add.rectangle(x + 110, 618, 210, 6, 0x64717a);
      const lamp = this.add.circle(x + 110, 570, 5, 0xedc782).setAlpha(this.state.restored ? 1 : 0.15);
      this.lamps.push(lamp);
    }
    this.buildSettlementDetails();
    const ground = this.add.rectangle(1600, 680, 3200, 80, 0x28313a);
    this.physics.add.existing(ground, true);
    this.player = new Player(this, saved?.chapter === 3 ? saved.checkpoint.x : 160, 580);
    this.physics.add.collider(this.player, ground);
    this.createProgressGates();
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.soundSystem = new SoundSystem(this);
    this.dialogueSystem = new DialogueSystem(this, this.player);
    this.objectiveSystem = new ObjectiveSystem(this);
    this.storySystem = new StorySystem(this, this.dialogueSystem, this.objectiveSystem);
    this.storySystem.loadStoryState(saved?.story);
    this.interactionSystem = new InteractionSystem(this, this.player);
    this.add.text(100, 110, "CHAPTER 3 / THE FORGOTTEN DISTRICT", { fontFamily: "monospace", fontSize: "24px", color: "#e2c18a" });
    this.prop(450, "NIA / SETTLEMENT", "Speak to Nia", () => this.talk("NIA", [
      "I write their names here so nobody becomes just a missing number. My brother left for the western shelter. We have heard nothing since.",
      "Our radio has been silent for weeks. Evelyn keeps the recordings in the next warehouse.",
    ], () => { this.state.niaMet = true; this.refresh(); }));
    this.prop(1050, "EVELYN / RADIO ROOM", "Speak to Evelyn", () => this.talk("EVELYN", [
      "An old recording cannot answer a question it was never asked.",
      "That mark on your package belongs to a Continuity Relay Key. Keep it sealed until you reach the station.",
      "There is a burnt contact in the relay junction. Cut the supply before replacing it. Then use transmitter power and the roof aerial. The workshop branch only powers tools.",
    ], () => { this.state.evelynMet = true; this.refresh(); }));
    this.prop(1250, "TAPE ARCHIVE", "Listen to unusual recording", () => this.talk("ARCHIVED TRANSMISSION", [
      "...secondary receiver confirmed...", "Three notes repeat. The receipt stamp is after the Silence, but the source is incomplete.",
    ], () => { this.storySystem.addClue("evelyn_unusual_transmission"); this.refresh(); }));
    this.status = this.add.text(1750, 420, "", { fontFamily: "monospace", fontSize: "16px", color: "#e2c18a", lineSpacing: 8 });
    this.prop(1800, "POWER DISTRIBUTION", "Change supply circuit", () => {
      if (!this.state.restored) this.state.power = (this.state.power + 1) % 3;
      this.refresh();
    });
    this.prop(1940, "RELAY JUNCTION", "Open circuit patchboard", () => {
      if (this.state.restored || this.state.relayRepaired) {
        this.talk("COURIER", ["The circuit is intact. The aerial and supply controls are next."]); return;
      }
      if (this.state.power !== 0) {
        this.talk("COURIER", ["The patchboard is live. I need to isolate the supply first."]); return;
      }
      this.circuitBoard.open();
    });
    this.prop(2050, "AERIAL SELECTOR", "Change signal route", () => {
      if (!this.state.restored) this.state.route = (this.state.route + 1) % 3;
      this.refresh();
    });
    this.prop(2300, "DISTRICT RELAY", "Send test transmission", () => {
      if (this.state.restored) {
        this.talk("RELAY", ["Settlement channel stable. A distant shelter acknowledges the signal."]);
        return;
      }
      const fault = relayFault(this.state);
      if (fault) {
        this.talk("RELAY", [fault]);
        return;
      }
      this.state.restored = true;
      this.storySystem.setFlag("C3_RELAY_RESTORED");
      this.refresh();
      this.talk("NIA", ["They answered our question. That is someone listening now, not a voice trapped on tape.", "Take our channel to the station. Other shelters might know where our families went."]);
    });
    this.prop(2920, "RAILWAY ROAD", "Leave for the railway yard", () => {
      if (!this.state.restored || !this.state.niaMet || !this.state.evelynMet) {
        this.talk("COURIER", ["I should speak with Nia and Evelyn, and get their relay working before I leave."]);
        return;
      }
      this.storySystem.setFlag("C3_COMPLETE");
      this.saveGame();
      this.talk("COURIER", ["The settlement has a voice again. Now for the railway yard.", "CHAPTER 3 COMPLETE. Chapter 4 is not yet available."], () => this.scene.start("MenuScene"));
    });
    this.refresh();
    this.events.once("shutdown", () => {
      this.circuitBoard.close();
      this.interactionSystem.destroy(); this.dialogueSystem.destroy();
      this.objectiveSystem.destroy(); this.storySystem.destroy(); this.soundSystem.destroy();
    });
  }
  createProgressGates() {
    const unlocked = chapter3Gates(this.state);
    const specs = [
      { x: 800, label: "COURTYARD GATE / SPEAK TO NIA" },
      { x: 1510, label: "WORKSHOP / SPEAK TO EVELYN" },
      { x: 2580, label: "RAILWAY GATE / RESTORE RELAY" },
    ];
    this.progressGates = specs.map((spec, index) => {
      // Full-height collision prevents jumping around a locked room boundary.
      const barrier = this.add.rectangle(spec.x, 320, 32, 640, 0x25333e).setDepth(4);
      this.physics.add.existing(barrier, true);
      this.physics.add.collider(this.player, barrier);
      const label = this.add.text(spec.x, 300, spec.label, {
        fontFamily: "monospace", fontSize: "12px", color: "#e4bf80",
        backgroundColor: "#101b24", padding: { x: 6, y: 6 },
      }).setOrigin(0.5).setDepth(5);
      barrier.body.enable = !unlocked[index];
      barrier.setVisible(!unlocked[index]); label.setVisible(!unlocked[index]);
      return { barrier, label, x: spec.x };
    });
    const firstLocked = this.progressGates.find((gate, index) => !unlocked[index]);
    if (firstLocked && this.player.x >= firstLocked.x - 32) {
      this.player.setPosition(firstLocked.x - 70, 580);
    }
  }
  buildSettlementDetails() {
    const sections = [
      { x: 500, width: 700, name: "SHELTER COURTYARD", tint: 0x294047 },
      { x: 1150, width: 500, name: "EVELYN'S RADIO ROOM", tint: 0x363642 },
      { x: 2020, width: 850, name: "RELAY WORKSHOP", tint: 0x263c47 },
    ];
    sections.forEach(zone => {
      this.add.rectangle(zone.x, 490, zone.width, 300, zone.tint).setDepth(0);
      if (this.textures.exists("tex_brick_tile")) {
        this.add.tileSprite(zone.x, 490, zone.width, 300, "tex_brick_tile").setAlpha(0.22);
      }
      this.add.rectangle(zone.x, 340, zone.width + 30, 16, 0x111c26);
      this.add.text(zone.x - zone.width / 2 + 22, 370, zone.name, {
        fontFamily: "monospace", fontSize: "17px", color: "#b7bca9",
      });
      for (let x = zone.x - zone.width / 2 + 45; x < zone.x + zone.width / 2; x += 125) {
        this.add.line(0, 0, x, 340, x + 60, 350, 0x5b6265).setOrigin(0);
        const bulb = this.add.circle(x + 30, 350, 3, 0xf1d49a).setAlpha(this.state.restored ? 1 : 0.2);
        this.lamps.push(bulb);
      }
    });
    if (this.textures.exists("prop_desk")) this.add.image(1180, 616, "prop_desk").setDisplaySize(100, 48);
    if (this.textures.exists("prop_shelf")) this.add.image(920, 580, "prop_shelf").setDisplaySize(80, 120);
    this.add.rectangle(650, 540, 110, 95, 0x504536).setStrokeStyle(3, 0x77664c);
    for (let i = 0; i < 6; i++) {
      this.add.rectangle(620 + (i % 3) * 30, 515 + Math.floor(i / 3) * 40, 22, 30, 0xc6bda8);
    }
    this.add.text(600, 475, "MISSING / MESSAGES", { fontFamily: "monospace", fontSize: "10px", color: "#c7bc9d" });
    for (let x = 100; x < 3200; x += 280) {
      if (this.textures.exists("fx_puddle_glint")) this.add.image(x, 642, "fx_puddle_glint").setDisplaySize(140, 8).setAlpha(0.3);
    }
    this.add.text(2650, 475, "RAILWAY YARD  >", { fontFamily: "monospace", fontSize: "22px", color: "#b9a780" });
  }
  prop(x, label, promptText, onInteract) {
    this.add.text(x, 500, label, { fontFamily: "monospace", fontSize: "12px", color: "#a8becb" }).setOrigin(0.5);
    const object = new InspectableProp(this, x, 600, {
      promptText, onInteract, visualFn: cont => {
        if (label.startsWith("NIA") || label.startsWith("EVELYN")) {
          const nia = label.startsWith("NIA");
          const character = this.add.image(0, 40, "settlement_characters", nia ? "nia" : "evelyn").setOrigin(0.5, 1).setDisplaySize(nia ? 69 : 76, nia ? 69 : 76);
          cont.add(character);
          this.tweens.add({ targets: character, scaleY: character.scaleY * 1.018,
            angle: nia ? 0.7 : -0.5, duration: nia ? 1900 : 2600,
            yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
          return;
        }
        if (this.textures.exists("prop_terminal")) {
          cont.add(this.add.image(0, 0, "prop_terminal").setDisplaySize(46, 62));
          return;
        }
        cont.add(this.add.rectangle(0, 0, 40, 60, 0x354854).setStrokeStyle(2, 0x6c8590));
        cont.add(this.add.rectangle(0, -10, 26, 15, 0x16272e));
        cont.add(this.add.circle(10, 18, 3, 0xd9a441));
      },
    });
    this.interactionSystem.register(object);
  }
  talk(speaker, lines, done) {
    this.dialogueSystem.start(lines.map(text => ({ type: "speech", speaker, text })), done);
  }
  refresh() {
    this.status.setText(`SUPPLY: ${["OFF", "WORKSHOP", "TRANSMITTER"][this.state.power]}\nROUTE: ${["LOCAL LOOP", "ROOF AERIAL", "ARCHIVE"][this.state.route]}\n${this.state.restored ? "REMOTE RESPONSE CONFIRMED" : this.state.relayRepaired ? "CONTACT REPAIRED / AWAITING TEST" : "FAULT / BURNT CONTACT"}`);
    this.lamps.forEach(lamp => lamp.setAlpha(this.state.restored ? 1 : 0.15));
    this.objectiveSystem.setObjective({ id: "C3_SETTLEMENT", text: chapter3Objective(this.state) });
    const unlocked = chapter3Gates(this.state);
    this.progressGates.forEach((gate, index) => {
      gate.barrier.body.enable = !unlocked[index];
      gate.barrier.setVisible(!unlocked[index]);
      gate.label.setVisible(!unlocked[index]);
    });
    this.saveGame();
  }
  saveGame() {
    this.saveSystem.save({ chapter: 3, checkpoint: { x: this.player.x, y: 580 }, story: this.storySystem.getStoryState(), world: this.state, currentObjectiveId: "C3_SETTLEMENT" });
  }
  update(time, delta) {
    if (this.puzzleOpen) return;
    this.player.update(time, delta); this.interactionSystem.update(); this.dialogueSystem.update();
  }
}
