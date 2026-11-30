export function scenarioConversionPayload(adjustment, target, { accountId, categoryId, occurredOn, dayOfMonth }) {
  const common = {
    description: adjustment.description,
    amountCents: adjustment.amountCents,
    direction: adjustment.type,
    accountId,
    ...(categoryId ? { categoryId } : {})
  };

  if (target === 'recurring') {
    return { ...common, dayOfMonth, startsOn: occurredOn, active: true };
  }

  return { ...common, occurredOn };
}
