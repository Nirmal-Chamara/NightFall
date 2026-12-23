export function repairRelay(state) {
  if (state.restored) return true;
  if (state.power !== 0) return false;
  state.relayRepaired = true;
  return true;
}
export function relayFault(state) {
  if (state.restored) return null;
  if (!state.relayRepaired) return "A burnt contact breaks the circuit. Isolate the supply before repairing the junction.";
  if (state.power !== 2) return "No transmitter supply. The workshop branch only powers tools.";
  if (state.route !== 1) return "No distant response. Route the signal to the roof aerial.";
  return null;
}
