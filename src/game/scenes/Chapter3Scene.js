import Phaser from "phaser";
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
  create() {
    this.saveSystem = new SaveSystem();
    const saved = this.saveSystem.load();
    this.state = { niaMet: false, evelynMet: false, route: 0, power: 0, restored: false,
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
    const ground = this.add.rectangle(1600, 680, 3200, 80, 0x28313a);
    this.physics.add.existing(ground, true);
    this.player = new Player(this, saved?.chapter === 3 ? saved.checkpoint.x : 160, 580);
    this.physics.add.collider(this.player, ground);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.soundSystem = new SoundSystem(this);
    this.dialogueSystem = new DialogueSystem(this, this.player);
    this.objectiveSystem = new ObjectiveSystem(this);
    this.storySystem = new StorySystem(this, this.dialogueSystem, this.objectiveSystem);
    this.storySystem.loadStoryState(saved?.story);
    this.interactionSystem = new InteractionSystem(this, this.player);
    this.add.text(100, 110, "CHAPTER 3 / THE FORGOTTEN DISTRICT", { fontFamily: "monospace", fontSize: "24px", color: "#e2c18a" });
    this.prop(450, "NIA / SETTLEMENT", "Speak to Nia", () => this.talk("NIA", [
      "People keep saying the railway is going to work again.",
      "Our radio has been silent for weeks. Evelyn keeps the recordings in the next warehouse.",
    ], () => { this.state.niaMet = true; this.refresh(); }));
    this.prop(1050, "EVELYN / RADIO ROOM", "Speak to Evelyn", () => this.talk("EVELYN", [
      "An old recording cannot answer a question it was never asked.",
      "That mark on your package belongs to a Continuity Relay Key. Keep it sealed until you reach the station.",
      "Our relay needs the roof aerial and the transmitter supply. The workshop circuit only powers the tools.",
    ], () => { this.state.evelynMet = true; this.refresh(); }));
    this.prop(1250, "TAPE ARCHIVE", "Listen to unusual recording", () => this.talk("ARCHIVED TRANSMISSION", [
      "...secondary receiver confirmed...", "Three notes repeat. The receipt stamp is after the Silence, but the source is incomplete.",
    ], () => { this.storySystem.addClue("evelyn_unusual_transmission"); this.refresh(); }));
    this.status = this.add.text(1750, 420, "", { fontFamily: "monospace", fontSize: "16px", color: "#e2c18a", lineSpacing: 8 });
    this.prop(1800, "POWER DISTRIBUTION", "Change supply circuit", () => {
      if (!this.state.restored) this.state.power = (this.state.power + 1) % 3;
      this.refresh();
    });
    this.prop(2050, "AERIAL SELECTOR", "Change signal route", () => {
      if (!this.state.restored) this.state.route = (this.state.route + 1) % 3;
      this.refresh();
    });
    this.prop(2300, "DISTRICT RELAY", "Send test transmission", () => {
      if (this.state.power !== 2 || this.state.route !== 1) {
        this.talk("RELAY", [this.state.power !== 2 ? "No transmitter supply. Check the distribution panel." : "No distant response. The selected route does not reach the roof aerial."]);
        return;
      }
      this.state.restored = true;
      this.storySystem.setFlag("C3_RELAY_RESTORED");
      this.refresh();
      this.talk("NIA", ["That's the first answer we've had in weeks.", "Take our channel to the station. Other shelters might know where our families went."]);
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
      this.interactionSystem.destroy(); this.dialogueSystem.destroy();
      this.objectiveSystem.destroy(); this.storySystem.destroy(); this.soundSystem.destroy();
    });
  }
  prop(x, label, promptText, onInteract) {
    this.add.text(x, 500, label, { fontFamily: "monospace", fontSize: "12px", color: "#a8becb" }).setOrigin(0.5);
    const object = new InspectableProp(this, x, 600, {
      promptText, onInteract, visualFn: cont => {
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
    this.status.setText(`SUPPLY: ${["OFF", "WORKSHOP", "TRANSMITTER"][this.state.power]}\nROUTE: ${["LOCAL LOOP", "ROOF AERIAL", "ARCHIVE"][this.state.route]}\n${this.state.restored ? "REMOTE RESPONSE CONFIRMED" : "AWAITING TEST"}`);
    this.lamps.forEach(lamp => lamp.setAlpha(this.state.restored ? 1 : 0.15));
    this.objectiveSystem.setObjective({ id: "C3_SETTLEMENT", text: !this.state.niaMet ? "Speak to Nia in the settlement." : !this.state.evelynMet ? "Find Evelyn in the radio room." : !this.state.restored ? "Route transmitter power to the roof aerial and send a test." : "Follow the road to the railway yard." });
    this.saveGame();
  }
  saveGame() {
    this.saveSystem.save({ chapter: 3, checkpoint: { x: this.player.x, y: 580 }, story: this.storySystem.getStoryState(), world: this.state, currentObjectiveId: "C3_SETTLEMENT" });
  }
  update(time, delta) {
    this.player.update(time, delta); this.interactionSystem.update(); this.dialogueSystem.update();
  }
}
