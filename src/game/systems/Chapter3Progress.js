export function chapter3Gates(state) {
  return [Boolean(state.niaMet), Boolean(state.niaMet && state.evelynMet), Boolean(state.niaMet && state.evelynMet && state.restored)];
}
export function chapter3Objective(state) {
  if (!state.niaMet) return "Speak to Nia to open the courtyard gate.";
  if (!state.evelynMet) return "Speak to Evelyn to unlock the workshop.";
  if (state.restored) return "The railway gate is open. Follow the road east.";
  if (!state.relayRepaired) return state.power !== 0 ? "At POWER DISTRIBUTION, press E until SUPPLY reads OFF." : "Open RELAY JUNCTION with E. Rotate tiles to connect IN to OUT.";
  if (state.power !== 2) return "Set POWER DISTRIBUTION to TRANSMITTER.";
  if (state.route !== 1) return "Set AERIAL SELECTOR to ROOF AERIAL.";
  return "Use DISTRICT RELAY to send the test and open the railway gate.";
}
