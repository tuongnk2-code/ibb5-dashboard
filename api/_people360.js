// Hồ sơ 360° từng nhân sự cho AI đọc trước khi nhận định.
// Gom toàn bộ dữ liệu nghiệp vụ trên dashboard, chỉ trong quyền xem của người nhận.
// Không đưa tên/SĐT/địa chỉ khách hàng, không đưa dữ liệu lương.
import { assistantReport } from '../js/dashboardAssistantModel.js';
import { isTerminatedNetContract } from '../js/cancellationArchive.js';
import { dailyLateSummary, latePaymentBalance } from '../js/dailyLateModel.js';
import { materialTotals } from '../js/materialModel.js';
import { STAFF_ROSTER } from '../js/staffRoster.js';
import { readLatePayments } from './_dailyLatePayments.js';

const norm = s => String(s || '').trim().toLowerCase();
const check = result => { if (result.error) throw result.error; return result.data; };
const clip = (s, n = 160) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const rate = (a, b) => b > 0 ? Math.round(a / b * 100) : null;

export const PEOPLE360_SOURCES = {
  contracts: 'Hợp đồng (bán mới, Online, tồn, hẹn, hủy, cam kết tháng)',
  dailyReports: 'Báo cáo ngày (PTTB, KHTN, chốt, nguồn, khó khăn, đề nghị hỗ trợ, việc trọng tâm)',
  lateFees: 'Báo cáo trễ và nộp phạt',
  dailyCommitments: 'Cam kết ngày (bán/Online) so với thực tế',
  marketReports: 'Triển khai thị trường (buổi, demo, PTTB)',
  tasks: 'Việc được giao (đã xem, hoàn thành, quá hạn)',
  care: 'Chăm sóc khách hàng (chiến dịch, phản hồi)',
  prospects: 'KHTN được giao (giai đoạn, lịch theo dõi)',
  materials: 'Vật phẩm (ứng, hoàn ứng còn tồn)',
};

// people: [{acc, team}] trong quyền xem. start..asOf: kỳ tháng tới ngày chốt.
export async function buildPeople360(admin, { data, notes = {}, commitments = {}, people, start, asOf, now = new Date() }) {
  const sources = { read: [], missing: [] };
  const byAcc = new Map(people.map(p => [norm(p.acc), { acc: p.acc, team: p.team ?? null }]));
  const get = acc => byAcc.get(norm(acc));
  const step = async (key, fn) => { try { await fn(); sources.read.push(PEOPLE360_SOURCES[key]); } catch { sources.missing.push(PEOPLE360_SOURCES[key]); } };
  const visible = row => byAcc.has(norm(row.staff));

  // 1. Hợp đồng
  let onlineRows = [];
  await step('contracts', async () => {
    const report = assistantReport(data, { scope: { period: 'month', anchor: asOf, team: '', staff: '' }, notes, commitments, canView: visible, today: asOf, now: now.getTime() });
    onlineRows = report.groups.online;
    for (const s of report.staff) {
      const p = get(s.acc); if (!p) continue;
      const pendingIds = report.groups.pending.filter(r => norm(r.staff) === norm(s.acc)).map(r => r.id);
      p.contracts = { soldMonth: s.sold, onlineMonth: s.online, camera: s.camera, vvip: s.vvip, pending: s.pending, pendingOver7Days: s.aged,
        overdueAppointment: s.overdue, missingAppointment: s.missing, staleOver3Days: s.stale,
        expectedCancel: pendingIds.filter(id => notes[id]?.result === 'Dự Kiến Hủy').length,
        monthlyTarget: s.target, monthlyOnline: s.monthlyOnline, targetGap: s.target > 0 ? Math.max(0, s.target - s.monthlyOnline) : null };
    }
    const created = new Map(), cancelled = new Map();
    for (const row of data) if (row.type === 'Internet' && visible(row) && row.created >= start && row.created <= asOf) {
      const k = norm(row.staff); created.set(k, (created.get(k) || 0) + 1);
      if (isTerminatedNetContract(row)) cancelled.set(k, (cancelled.get(k) || 0) + 1);
    }
    for (const [k, p] of byAcc) if (p.contracts) Object.assign(p.contracts, { createdMonth: created.get(k) || 0, cancelledMonth: cancelled.get(k) || 0, cancelRate: rate(cancelled.get(k) || 0, created.get(k) || 0) });
  });

  let profiles = [];
  try { const rows = check(await admin.from('profiles').select('id,acc,role,created_at')); profiles = Array.isArray(rows) ? rows : []; } catch { profiles = []; }
  const profileOf = new Map(profiles.filter(p => get(p.acc)).map(p => [p.id, p]));
  const ids = [...profileOf.keys()];

  // 2. Báo cáo ngày + 3. trễ hạn/nộp phạt
  let reports = [];
  await step('dailyReports', async () => {
    if (!ids.length) throw new Error('Chưa đọc được danh sách tài khoản.');
    reports = check(await admin.from('daily_reports').select('user_id,report_date,status,submitted_at,data').in('user_id', ids).gte('report_date', start).lte('report_date', asOf).order('report_date'));
    for (const [id, prof] of profileOf) {
      const mine = reports.filter(r => r.user_id === id && r.status === 'submitted'), p = get(prof.acc);
      const sum = k => mine.reduce((n, r) => n + (Number(r.data?.[k]) || 0), 0);
      const src = new Map(); let leads = 0, closed = 0;
      for (const r of mine) for (const s of r.data?.sources || []) { leads += s.leads || 0; closed += s.closed || 0; const e = src.get(s.name) || { leads: 0, closed: 0 }; e.leads += s.leads || 0; e.closed += s.closed || 0; src.set(s.name, e); }
      const recent = key => mine.filter(r => clip(r.data?.[key])).slice(-3).map(r => r.report_date.slice(5) + ': ' + clip(r.data[key]));
      const last = mine.at(-1)?.data;
      p.dailyReports = { submitted: mine.length, exempt: reports.filter(r => r.user_id === id && r.status === 'exempt').length,
        pttbActual: sum('actual'), pttbCommitted: sum('commitment'), pttbRate: rate(sum('actual'), sum('commitment')),
        leads, closed, closeRate: rate(closed, leads), sources: [...src].sort((a, b) => b[1].leads - a[1].leads).slice(0, 5).map(([name, v]) => ({ name: clip(name, 40), ...v })),
        recentDifficulties: recent('difficulty'), recentSupportRequests: recent('support'), recentFocus: recent('focus'),
        lastTomorrowCommitment: last ? { pttb: last.tomorrowPttb, online: last.tomorrowOnline } : null };
    }
  });
  await step('lateFees', async () => {
    if (!ids.length) throw new Error('Chưa đọc được danh sách tài khoản.');
    const month = asOf.slice(0, 7), lateStart = month === '2026-11' ? '2026-11-09' : start;
    const subjects = [...profileOf.values()].filter(p => !['manager', 'ctv'].includes(p.role));
    // Cùng mốc bắt đầu theo dõi với trang Báo cáo ngày: ngày báo cáo đầu tiên của toàn phòng.
    const tracked = profiles.filter(p => !['manager', 'ctv'].includes(p.role)).map(p => p.id);
    const first = check(await admin.from('daily_reports').select('report_date').in('user_id', tracked).order('report_date').limit(1));
    const summary = dailyLateSummary({ profiles: subjects, reports: reports.filter(r => r.report_date >= lateStart), trackingStart: first?.[0]?.report_date || null }, { start: lateStart, end: asOf, now });
    const payments = await readLatePayments(admin, month, subjects.map(p => p.id));
    for (const row of summary.rows) {
      const p = get(row.profile.acc); if (!p) continue;
      const bal = latePaymentBalance(row.details, payments.find(x => x.data?.userId === row.profile.id));
      p.lateReports = { violations: row.count, late: row.details.filter(d => d.state === 'late').length, notSent: row.details.filter(d => d.state === 'overdue').length, paid: bal.paid, remaining: bal.remaining };
    }
  });

  // 4. Cam kết ngày so với thực tế Online
  await step('dailyCommitments', async () => {
    const rows = check(await admin.from('daily_commitments').select('target_date,acc,sold,online').gte('target_date', start).lte('target_date', asOf));
    for (const r of rows) {
      const p = get(r.acc); if (!p) continue;
      const actual = onlineRows.filter(x => norm(x.staff) === norm(r.acc) && x.date === r.target_date).length;
      const c = p.dailyCommitments ||= { days: 0, onlineCommitted: 0, onlineActualOnThoseDays: 0, daysMet: 0, soldCommitted: 0 };
      c.days++; c.onlineCommitted += r.online; c.soldCommitted += r.sold; c.onlineActualOnThoseDays += actual; if (actual >= r.online) c.daysMet++;
    }
  });

  // 5. Triển khai thị trường
  await step('marketReports', async () => {
    if (!ids.length) throw new Error('Chưa đọc được danh sách tài khoản.');
    const rows = check(await admin.from('market_reports').select('user_id,status,data').in('user_id', ids).gte('report_date', start).lte('report_date', asOf));
    for (const r of rows) if (r.status === 'submitted') {
      const p = get(profileOf.get(r.user_id)?.acc); if (!p) continue;
      const m = p.market ||= { reports: 0, sessions: 0, demos: 0, pttb: 0 };
      m.reports++; m.sessions += r.data?.sessions || 0; m.demos += r.data?.demos || 0; m.pttb += r.data?.pttb || 0;
    }
  });

  // 6. Việc được giao
  await step('tasks', async () => {
    if (!ids.length) throw new Error('Chưa đọc được danh sách tài khoản.');
    const rows = check(await admin.from('staff_task_assignees').select('assignee_id,seen_at,done_at,staff_tasks(due_date,cancelled_at,created_at)').in('assignee_id', ids));
    for (const r of rows) {
      const t = r.staff_tasks; if (!t || t.cancelled_at) continue;
      const p = get(profileOf.get(r.assignee_id)?.acc); if (!p) continue;
      const k = p.tasks ||= { open: 0, done: 0, unseen: 0, overdueOpen: 0 };
      if (r.done_at) { if (r.done_at.slice(0, 10) >= start) k.done++; continue; }
      k.open++; if (!r.seen_at) k.unseen++; if (t.due_date && t.due_date < asOf) k.overdueOpen++;
    }
  });

  // 7. Chăm sóc khách hàng
  await step('care', async () => {
    if (!ids.length) throw new Error('Chưa đọc được danh sách tài khoản.');
    const campaigns = check(await admin.from('care_campaigns').select('id,owner_id,status,contract_ids').in('owner_id', ids));
    const results = campaigns.length ? check(await admin.from('care_results').select('campaign_id,status').in('campaign_id', campaigns.map(c => c.id))) : [];
    for (const c of campaigns) {
      const p = get(profileOf.get(c.owner_id)?.acc); if (!p) continue;
      const k = p.care ||= { activeCampaigns: 0, contacts: 0, results: {} };
      if (c.status === 'active') k.activeCampaigns++; k.contacts += (c.contract_ids || []).length;
      for (const r of results) if (r.campaign_id === c.id) k.results[r.status] = (k.results[r.status] || 0) + 1;
    }
  });

  // 8. KHTN được giao (chỉ đếm theo giai đoạn, không đưa thông tin khách)
  await step('prospects', async () => {
    if (!ids.length) throw new Error('Chưa đọc được danh sách tài khoản.');
    const rows = check(await admin.from('prospects').select('assignee_id,stage,next_followup_at').in('assignee_id', ids));
    for (const r of rows) {
      const p = get(profileOf.get(r.assignee_id)?.acc); if (!p) continue;
      const k = p.prospects ||= { total: 0, stages: {}, followupOverdue: 0 };
      k.total++; k.stages[r.stage] = (k.stages[r.stage] || 0) + 1;
      if (r.next_followup_at && r.next_followup_at.slice(0, 10) < asOf && !['won', 'lost'].includes(r.stage)) k.followupOverdue++;
    }
  });

  // 9. Vật phẩm
  await step('materials', async () => {
    if (!ids.length) throw new Error('Chưa đọc được danh sách tài khoản.');
    const rows = check(await admin.from('inventory_records').select('owner_id,data').in('owner_id', ids));
    for (const r of rows) {
      const p = get(profileOf.get(r.owner_id)?.acc); if (!p) continue;
      const t = materialTotals(r.data || {}), k = p.materials ||= { issued: 0, settled: 0, outstanding: 0 };
      k.issued += t.issued; k.settled += t.approved; k.outstanding += Math.max(0, t.remaining);
    }
  });

  return { period: { start, asOf }, sources, people: [...byAcc.values()] };
}

export const rosterInView = canView => STAFF_ROSTER.filter(p => canView({ staff: p.acc })).map(p => ({ acc: p.acc, team: p.team }));
