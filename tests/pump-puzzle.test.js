import test from "node:test";
import assert from "node:assert/strict";
import { canStartPump, primePump, togglePumpOutlet, pumpStatus } from "../src/game/systems/PumpPuzzle.js";
import SaveSystem from "../src/game/systems/SaveSystem.js";

test("fuel alone cannot start the pump; discharge and prime are required", () => {
  const state = { dieselValveOpen: true };
  assert.equal(canStartPump(state), false);
  assert.equal(primePump(state), false);
  togglePumpOutlet(state);
  assert.equal(canStartPump(state), false);
  assert.equal(primePump(state), true);
  assert.equal(canStartPump(state), true);
});

test("closing the discharge loses prime and the puzzle remains recoverable", () => {
  const state = { dieselValveOpen: true, pumpOutletOpen: true, pumpPrimed: true };
  togglePumpOutlet(state);
  assert.equal(canStartPump(state), false);
  togglePumpOutlet(state);
  assert.equal(canStartPump(state), false);
  primePump(state);
  assert.equal(canStartPump(state), true);
});

test("completed legacy pumps stay running without the new fields", () => {
  const state = { pumpStarted: true };
  togglePumpOutlet(state);
  assert.equal(primePump(state), false);
  assert.equal(canStartPump(state), false);
  assert.match(pumpStatus(state), /RUNNING/);
});

test("partially configured pump survives save and reload", () => {
  let raw;
  globalThis.window = { localStorage: { setItem: (_, value) => raw = value, getItem: () => raw } };
  const saves = new SaveSystem();
  saves.save({ chapter: 2, world: { dieselValveOpen: true, pumpOutletOpen: true, pumpPrimed: false } });
  const state = saves.load().world;
  assert.equal(canStartPump(state), false);
  assert.equal(primePump(state), true);
  assert.equal(canStartPump(state), true);
});
