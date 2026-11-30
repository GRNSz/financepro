export function updateScenarioAdjustment(adjustments, id, changes) {
  return adjustments.map((adjustment) => adjustment.id === id ? { ...adjustment, ...changes } : adjustment);
}
