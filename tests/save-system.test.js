import test from "node:test";
import assert from "node:assert/strict";
import SaveSystem from "../src/game/systems/SaveSystem.js";

const storage = new Map();
globalThis.window = { localStorage: {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
}};

test("chapter two puzzles and earlier clues survive a save round trip", () => {
  const saves = new SaveSystem("chapter-two");
  const story = { flags: ["C1_COMPLETE", "C2_START"], clues: ["mira_drawing"], inventory: ["package_relay_key"] };
  assert.equal(saves.save({ chapter: 2, checkpoint: { x: 2520, y: 820 }, currentObjectiveId: "C2_ISOLATE_CIRCUIT", story, world: { sluiceDrained: true, crateFloated: true, circuitIsolated: false, dieselValveOpen: true } }), true);
  const restored = saves.load();
  assert.deepEqual(restored.story, story);
  assert.equal(restored.world.sluiceDrained, true);
  assert.equal(restored.world.crateFloated, true);
  assert.equal(restored.world.circuitIsolated, false);
  assert.equal(restored.world.dieselValveOpen, true);
  assert.equal(restored.currentObjectiveId, "C2_ISOLATE_CIRCUIT");
  assert.deepEqual(restored.checkpoint, { x: 2520, y: 820 });
});

test("chapter one doors survive repeated saves", () => {
  const saves = new SaveSystem("doors");
  saves.save({ world: { gateOpen: true, alleyDoorOpen: true, trackGateOpen: true } });
  saves.save(saves.load());
  for (const key of ["gateOpen", "alleyDoorOpen", "trackGateOpen"]) assert.equal(saves.load().world[key], true);
});

test("version one saves retain clues and upgrade without changing chapter", () => {
  storage.set("legacy", JSON.stringify({ version: 1, chapter: 2, story: { clues: ["mira_drawing"] }, world: { pumpStarted: true } }));
  const saved = new SaveSystem("legacy").load();
  assert.equal(saved.version, 2);
  assert.equal(saved.chapter, 2);
  assert.deepEqual(saved.story.clues, ["mira_drawing"]);
  assert.equal(saved.world.pumpStarted, true);
});


test("optional northern record persists alongside Mira's drawing without changing the objective", async () => {
  const { default: StorySystem } = await import("../src/game/systems/StorySystem.js");
  const scene = { events: { on() {}, emit() {} } };
  const story = new StorySystem(scene, {}, {});
  story.addClue("mira_drawing");
  story.addClue("northern_maintenance_record");
  story.addClue("northern_maintenance_record");
  const saves = new SaveSystem("archive");
  saves.save({ chapter: 2, currentObjectiveId: "C2_DRAIN_SLUICE", story: story.getStoryState() });
  const restored = new StorySystem(scene, {}, {});
  restored.loadStoryState(saves.load().story);
  assert.equal(restored.hasClue("mira_drawing"), true);
  assert.equal(restored.hasClue("northern_maintenance_record"), true);
  assert.equal(restored.getStoryState().clues.length, 2);
  assert.equal(saves.load().currentObjectiveId, "C2_DRAIN_SLUICE");
});


test("chapter three relay state preserves the cross-chapter clue chain", () => {
  const saves = new SaveSystem("chapter-three");
  saves.save({ chapter: 3, checkpoint: { x: 2300, y: 580 }, story: {
    flags: ["C2_COMPLETE", "C3_RELAY_RESTORED"],
    clues: ["mira_drawing", "northern_maintenance_record", "evelyn_unusual_transmission"], inventory: ["package_relay_key"],
  }, world: { route: 1, power: 2, restored: true, niaMet: true, evelynMet: true } });
  const result = saves.load();
  assert.equal(result.chapter, 3);
  assert.equal(result.world.route, 1);
  assert.equal(result.world.power, 2);
  assert.equal(result.world.restored, true);
  assert.equal(result.story.clues.length, 3);
});
