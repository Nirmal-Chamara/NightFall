import test from "node:test";
import assert from "node:assert/strict";
import { repairRelay, relayFault } from "../src/game/systems/RelayPuzzle.js";
test("live circuit cannot be repaired and selectors alone cannot bypass damage", () => {
  const state = { power: 2, route: 1 };
  assert.equal(repairRelay(state), false);
  assert.match(relayFault(state), /burnt contact/);
  state.power = 0;
  assert.equal(repairRelay(state), true);
  assert.match(relayFault(state), /No transmitter/);
  state.power = 2;
  state.route = 2;
  assert.match(relayFault(state), /No distant/);
  state.route = 1;
  assert.equal(relayFault(state), null);
});
test("existing completed saves remain valid", () => {
  assert.equal(relayFault({ restored: true }), null);
});
