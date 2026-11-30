import assert from 'node:assert/strict';
import test from 'node:test';
import { copyInsightPreferences, visibleInsights } from '../src/lib/insight-preferences.js';

test('hides disabled and currently paused insight types without changing the source insights', () => {
  const insights = [{ kind: 'budget' }, { kind: 'forecast' }, { kind: 'due' }];
  const preferences = copyInsightPreferences({
    budget: { enabled: false }, forecast: { pausedUntil: '2026-08-20' }
  });

  assert.deepEqual(visibleInsights(insights, preferences, '2026-08-12'), [{ kind: 'due' }]);
  assert.deepEqual(visibleInsights(insights, preferences, '2026-08-21'), [{ kind: 'forecast' }, { kind: 'due' }]);
  assert.deepEqual(insights, [{ kind: 'budget' }, { kind: 'forecast' }, { kind: 'due' }]);
});
