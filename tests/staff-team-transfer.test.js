import test from 'node:test';
import assert from 'node:assert/strict';
import { STAFF_ROSTER } from '../js/staffRoster.js';
import { canSeeReport, teamOf } from '../js/dailyReportModel.js';
import { dailyCommitmentStaff } from '../js/dailyCommitmentModel.js';
import { filterStaffTeam } from '../js/analyticsDetails.js';

test('TienNA2 belongs to team 2 for reports, lead permissions and team 2 commitment sharing', () => {
  const tien = { id: 'tien', acc: 'DNG.Tienna2', role: 'staff' };
  assert.equal(teamOf(tien), 2);
  assert.equal(canSeeReport({ id: 'lead2', acc: 'DNG.Hoantt', role: 'lead' }, tien), true);
  assert.equal(canSeeReport({ id: 'lead3', acc: 'DNG.HoaNTB6', role: 'lead' }, tien), false);
  assert.equal(canSeeReport(tien, tien), true);
  const team = dailyCommitmentStaff(tien);
  assert.equal(team.length, 4);
  assert.ok(team.every(person => person.team === 2));
  assert.ok(team.some(person => person.acc === 'DNG.Nhannt137'));
});

test('regrouping preserves all contracts and room headcount', () => {
  const rows = STAFF_ROSTER.map((person, index) => ({ id: String(index), staff: person.acc }));
  const groups = [1, 2, 3].map(team => filterStaffTeam(rows, String(team)));
  assert.deepEqual(groups.map(rows => rows.length), [6, 4, 7]);
  assert.equal(groups.flat().length, 17);
  assert.equal(new Set(groups.flat().map(row => row.id)).size, 17);
  assert.ok(groups[1].some(row => row.staff === 'DNG.Tienna2'));
  assert.ok(!groups[2].some(row => row.staff === 'DNG.Tienna2'));
});
