import { validDay } from './dailyReportModel.js';

export function monthlyStage(target, online, asOf) {
  if (!validDay(asOf)) return null;
  const [year, month, day] = asOf.split('-').map(Number);
  const stage = day <= 10 ? 1 : day <= 20 ? 2 : 3;
  const percent = [33, 63, 100][stage - 1];
  const deadlineDay = stage === 1 ? 10 : stage === 2 ? 20 : new Date(Date.UTC(year, month, 0)).getUTCDate();
  const deadline = asOf.slice(0, 7) + '-' + String(deadlineDay).padStart(2, '0');
  const required = Number.isInteger(target) && target >= 0 ? Math.ceil(target * percent / 100) : null;
  return { stage, percent, deadline, required, missing: required === null ? null : Math.max(0, required - online) };
}

export function monthlyStagePace(stage, asOf) {
  if (!stage || !validDay(asOf)) return null;
  const remaining = Math.max(0, Math.round((Date.parse(stage.deadline + 'T00:00:00Z') - Date.parse(asOf + 'T00:00:00Z')) / 86400000));
  // Today's recorded Online is already deducted from the remaining stage gap.
  // On the deadline, the entire remaining gap must be completed today.
  const days = Math.max(1, remaining);
  return { remaining, days, pace: stage.missing === null ? null : Math.ceil(stage.missing / days) };
}
