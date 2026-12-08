import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyStage, monthlyStagePace } from '../js/monthlyStage.js';

test('monthly stages use 33%, 63%, 100% with inclusive day 10/20 deadlines', () => {
  for (const day of ['01', '07', '10']) assert.deepEqual(monthlyStage(400, 80, '2026-12-' + day), { stage: 1, percent: 33, deadline: '2026-12-10', required: 132, missing: 52 });
  for (const day of ['11', '20']) assert.deepEqual(monthlyStage(400, 200, '2026-12-' + day), { stage: 2, percent: 63, deadline: '2026-12-20', required: 252, missing: 52 });
  for (const day of ['21', '31']) assert.deepEqual(monthlyStage(400, 300, '2026-12-' + day), { stage: 3, percent: 100, deadline: '2026-12-31', required: 400, missing: 100 });
});
test('whole contracts round up to meet the milestone; met targets never produce negative gaps', () => {
  assert.equal(monthlyStage(101, 0, '2026-12-07').required, 34);
  assert.equal(monthlyStage(101, 0, '2026-12-11').required, 64);
  assert.equal(monthlyStage(400, 132, '2026-12-10').missing, 0);
  assert.equal(monthlyStage(400, 500, '2026-12-31').missing, 0);
  assert.equal(monthlyStage(0, 10, '2026-12-07').missing, 0);
  assert.equal(monthlyStage(null, 10, '2026-12-07').missing, null);
});
test('month ends handle February, leap years and invalid dates', () => {
  assert.equal(monthlyStage(100, 0, '2027-02-21').deadline, '2027-02-28');
  assert.equal(monthlyStage(100, 0, '2028-02-21').deadline, '2028-02-29');
  assert.equal(monthlyStage(100, 0, '2026-04-21').deadline, '2026-04-30');
  assert.equal(monthlyStage(100, 0, ''), null);
});

test('daily requirement uses the same remaining stage gap, rounding up and handling deadline day', () => {
  const stage=monthlyStage(500,110,'2026-12-07');
  assert.equal(stage.missing,55);
  assert.deepEqual(monthlyStagePace(stage,'2026-12-07'),{remaining:3,days:3,pace:19});
  assert.deepEqual(monthlyStagePace(monthlyStage(500,110,'2026-12-10'),'2026-12-10'),{remaining:0,days:1,pace:55});
  assert.equal(monthlyStagePace(monthlyStage(500,165,'2026-12-07'),'2026-12-07').pace,0);
  assert.equal(monthlyStagePace(monthlyStage(null,110,'2026-12-07'),'2026-12-07').pace,null);
});
