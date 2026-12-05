import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyPace } from '../js/dailyPace.js';

test('daily pace uses all remaining calendar days, including Sundays, without a buffer', () => {
  assert.deepEqual(dailyPace(180, '2026-11-06'), { remaining: 24, days: 24, pace: 8 });
  assert.deepEqual(dailyPace(100, '2028-02-10'), { remaining: 19, days: 19, pace: 5 });
  assert.equal(dailyPace(25, '2026-11-27').pace, 8);
  assert.equal(dailyPace(25, '2026-11-28').pace, 13);
  assert.equal(dailyPace(25, '2026-11-30').pace, null);
  assert.equal(dailyPace(null, '2026-11-06').pace, null);
  assert.equal(dailyPace(0, '2026-11-06').pace, 0);
});

test('daily completion uses the displayed integer pace and preserves overachievement', () => {
  const pace = dailyPace(424, '2026-12-05').pace; // 424 / 26 = 16.307…
  assert.equal(pace, 16);
  assert.equal(16 / pace * 100, 100);
  assert.equal(20 / pace * 100, 125);
  assert.equal(8 / pace * 100, 50);
  assert.equal(dailyPace(1, '2026-12-05').pace, 1);
});
