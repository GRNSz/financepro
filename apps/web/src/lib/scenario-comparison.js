export function scenarioForecastComparison(activeForecast, savedForecast) {
  const activeByMonth = new Map(activeForecast.map((month) => [month.month, month]));
  return savedForecast.map((month) => {
    const active = activeByMonth.get(month.month);
    return {
      month: month.month,
      activeClosingBalanceCents: active?.closingBalanceCents || 0,
      savedClosingBalanceCents: month.closingBalanceCents,
      closingBalanceDeltaCents: month.closingBalanceCents - (active?.closingBalanceCents || 0)
    };
  });
}
