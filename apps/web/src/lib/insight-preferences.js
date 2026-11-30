export const INSIGHT_KINDS = Object.freeze(['budget', 'forecast', 'due']);

export const DEFAULT_INSIGHT_PREFERENCES = Object.freeze({
  budget: Object.freeze({ enabled: true, pausedUntil: null }),
  forecast: Object.freeze({ enabled: true, pausedUntil: null }),
  due: Object.freeze({ enabled: true, pausedUntil: null })
});

export function copyInsightPreferences(preferences = DEFAULT_INSIGHT_PREFERENCES) {
  return Object.fromEntries(INSIGHT_KINDS.map((kind) => [kind, {
    ...DEFAULT_INSIGHT_PREFERENCES[kind], ...(preferences?.[kind] || {})
  }]));
}

export function visibleInsights(insights, preferences, referenceDate) {
  const settings = copyInsightPreferences(preferences);
  return insights.filter((insight) => {
    const setting = settings[insight.kind];
    return setting.enabled && (!setting.pausedUntil || setting.pausedUntil < referenceDate);
  });
}
