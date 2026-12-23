import test from "node:test";
import assert from "node:assert/strict";
import { chapter3Gates, chapter3Objective } from "../src/game/systems/Chapter3Progress.js";
test("rooms unlock in story order and the exit requires the relay", () => {
 const s = {};
 assert.deepEqual(chapter3Gates(s), [false,false,false]);
 s.niaMet=true; assert.deepEqual(chapter3Gates(s),[true,false,false]);
 s.evelynMet=true; assert.deepEqual(chapter3Gates(s),[true,true,false]);
 s.relayRepaired=true; assert.deepEqual(chapter3Gates(s),[true,true,false]);
 s.restored=true; assert.deepEqual(chapter3Gates(s),[true,true,true]);
});
test("objectives explain the next actionable puzzle step", () => {
 const s={niaMet:true,evelynMet:true,power:1};
 assert.match(chapter3Objective(s),/OFF/);
 s.power=0; assert.match(chapter3Objective(s),/Rotate tiles/);
 s.relayRepaired=true; assert.match(chapter3Objective(s),/TRANSMITTER/);
 s.power=2; assert.match(chapter3Objective(s),/ROOF AERIAL/);
 s.route=1; assert.match(chapter3Objective(s),/send the test/);
});
