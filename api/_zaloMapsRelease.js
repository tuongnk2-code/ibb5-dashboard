// Trưởng phòng duyệt bản GM Scanner cho cả phòng (23/12/2026). Lưu ở growth_settings, khóa gm_release = { version, at, by }.
const VER = /^\d{1,3}(\.\d{1,4}){1,3}$/;
export function cmpVer(a, b) {
  const x = String(a || '').split('.').map(Number), y = String(b || '').split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; }
  return 0;
}
const ACTIVE_DAYS = 7;      // máy bỏ không quá 7 ngày không tính vào tiến độ
export async function gmRelease(admin, dev, b, { checked, logEvent, notifyProfile, names }) {
  const p = checked(await admin.from('profiles').select('role').eq('id', dev.profile_id).maybeSingle());
  const boss = p?.role === 'manager';
  let cur = checked(await admin.from('growth_settings').select('value').eq('key', 'gm_release').maybeSingle())?.value || null, fresh = false;
  if (b.version !== undefined) {
    if (!boss) return { status: 403, error: 'Chỉ Trưởng phòng được duyệt nâng cấp cho cả phòng.' };
    const v = String(b.version);
    if (!VER.test(v) || v !== dev.version) return { status: 400, error: 'Chưa duyệt được: máy Trưởng phòng phải đang chạy đúng bản này.' };   // bản chưa chạy ổn thì không phát cho phòng
    if (!cur || cmpVer(v, cur.version) > 0) {
      cur = { version: v, at: new Date().toISOString(), by: dev.profile_id }; fresh = true;
      checked(await admin.from('growth_settings').upsert({ key: 'gm_release', value: cur }, { onConflict: 'key' }));
      await logEvent(admin, dev.profile_id, 'update', 'Duyệt nâng cấp GM Scanner ' + v + ' cho cả phòng');
    }
  }
  const out = { status: 200, release: cur?.version || '' };
  if (!boss || !cur) return out;
  const since = Date.now() - ACTIVE_DAYS * 86400e3;
  const devs = checked(await admin.from('zm_devices').select('id,profile_id,name,version,last_seen').is('revoked_at', null))
    .filter(d => !/^Theo dõi Top Zalo/.test(d.name || '') && Date.parse(d.last_seen) > since);
  const late = devs.filter(d => cmpVer(d.version, cur.version) < 0), who = late.length ? await names(admin, late.map(d => d.profile_id)) : {};
  Object.assign(out, { total: devs.length, done: devs.length - late.length, behind: late.map(d => ({ name: who[d.profile_id] || d.name, version: d.version || '' })) });
  if (fresh) await notifyProfile(admin, dev.profile_id, `🚀 Đã duyệt GM Scanner ${cur.version} cho cả phòng.\nMáy anh/chị đã chạy ổn bản này. ${out.done}/${out.total} máy đã lên.` + (late.length ? '\nĐang chờ: ' + out.behind.map(x => `${x.name} (${x.version || '?'})`).join(', ') + '\nMáy tự lên khi rảnh; máy đang tắt sẽ lên khi mở lại.' : '')).catch(() => false);
  return out;
}
