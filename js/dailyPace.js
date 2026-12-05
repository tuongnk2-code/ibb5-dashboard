export function dailyPace(gap, asOf) {
  const [year, month, day] = asOf.split('-').map(Number);
  const remaining = new Date(year, month, 0).getDate() - day;
  const days = Math.max(0, remaining);
  // Contract counts and completion must use the same whole-contract benchmark.
  const pace = gap === null || !days ? null : gap > 0 ? Math.max(1, Math.round(gap / days)) : 0;
  return { remaining, days, pace };
}
