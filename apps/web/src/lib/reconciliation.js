export function reconciliationStatus(statementBalanceCents, calculatedBalanceCents) {
  const differenceCents = statementBalanceCents - calculatedBalanceCents;
  return { differenceCents, tone: differenceCents === 0 ? 'matched' : 'divergent' };
}

export function reconciliationHistory(reconciliations, targetType, targetId) {
  return reconciliations
    .filter((item) => item.targetType === targetType && item.targetId === targetId)
    .sort((first, second) => second.referenceDate.localeCompare(first.referenceDate) || (second.revision || 0) - (first.revision || 0));
}
