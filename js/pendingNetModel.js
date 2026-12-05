import { normalNetSales } from './dailyPerformanceModel.js';
import { validDay } from './dailyReportModel.js';

// Historical rows stay in storage; only the latest NET file establishes current backlog.
export function pendingNetContracts(rows, notes = {}, asOf, meta = globalThis.window?.IBB5_IMPORT_META || {}) {
  if (!validDay(asOf)) return [];
  const ids = meta.files?.Internet?.ids;
  const latest = Array.isArray(ids) ? new Set(ids.map(id => String(id).trim().toUpperCase())) : null;
  return normalNetSales(rows).filter(row => (!latest || latest.has(String(row.id).trim().toUpperCase()))
    && validDay(row.created) && row.created <= asOf && !row.date
    && !notes[row.id]?.cancellationApproved);
}
