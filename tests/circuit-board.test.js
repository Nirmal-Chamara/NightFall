import test from "node:test";
import assert from "node:assert/strict";
import { INITIAL_BOARD, circuitSolved, traceCircuit } from "../src/game/systems/CircuitBoard.js";
test("patchboard starts disconnected and has a reachable solution", () => {
  assert.equal(circuitSolved(INITIAL_BOARD), false);
  let solution;
  for(let n=0;n<4**9;n++) {
    const rotations=Array.from({length:9},(_,i)=>(n >> (i*2))&3);
    if(circuitSolved(rotations)) { solution=rotations; break; }
  }
  assert.ok(solution, "board must be solvable through rotations");
  assert.ok(traceCircuit(solution).has(8));
  assert.equal(circuitSolved(JSON.parse(JSON.stringify(solution))),true);
  solution[0]=(solution[0]+2)%4;
  assert.equal(circuitSolved(solution),false);
});
