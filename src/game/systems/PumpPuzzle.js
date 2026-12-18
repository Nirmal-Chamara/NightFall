// Pure puzzle rules shared by controls and regression tests.
export function pumpStatus(state) {
  if (state.pumpStarted) return "RUNNING / hydraulic pressure stable";
  if (!state.dieselValveOpen) return "NO FUEL / open the amber fuel valve";
  if (!state.pumpOutletOpen) return "OUTLET CLOSED / open the blue discharge valve";
  if (!state.pumpPrimed) return "AIR IN LINE / use the hand primer";
  return "READY / engage the flywheel";
}

export function primePump(state) {
  if (state.pumpStarted || !state.dieselValveOpen || !state.pumpOutletOpen) return false;
  state.pumpPrimed = true;
  return true;
}

export function togglePumpOutlet(state) {
  if (state.pumpStarted) return;
  state.pumpOutletOpen = !state.pumpOutletOpen;
  state.pumpPrimed = false;
}

export function canStartPump(state) {
  return !state.pumpStarted && Boolean(state.dieselValveOpen && state.pumpOutletOpen && state.pumpPrimed);
}
