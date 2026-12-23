// Máy theo dõi Top Zalo (chương trình chỉ đọc trên máy nhân sự) → đồng bộ bắt buộc về dashboard.
// • Khách nhắn trên Top Zalo mà chưa có trên dashboard → tự đồng bộ vào chiến dịch "Top Zalo tự đồng bộ <ngày>".
// • Khách trả lời (tin cuối là của khách) → ghi phản hồi, bắt đầu đồng hồ nhắc 5/10/15 phút (trigger zm_sla_reset).
// • Nhân sự đã nhắn lại (tin cuối "Bạn: …") → tự đánh dấu đã xử lý, dừng nhắc.
// • Tài khoản có tin chưa đọc lâu (không xem được SĐT) → nhắc theo đúng các mốc của bộ quy tắc khóa.
import { REPLY_RULES, parseTzRow, sameText } from '../js/zaloMapsRules.js';

export const TZ_NAME = 'Theo dõi Top Zalo';
export const isWatch = d => String(d?.name || '').startsWith(TZ_NAME);
const dayVN = (t = Date.now()) => new Date(t + 7 * 3600e3).toISOString().slice(0, 10);
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, max);

// Mã chiến dịch tự đồng bộ: đúng định dạng bảng (tz- + tối đa 15 chữ số), cố định theo nhân sự + ngày
export const syncCampaignId = (pid, t = Date.now()) => 'tz-' + dayVN(t).replace(/-/g, '') + String(parseInt(String(pid).replace(/[^0-9a-f]/gi, '').slice(0, 8) || '0', 16) % 1e6).padStart(6, '0');
// Quyết định việc cần làm cho từng dòng (thuần, để kiểm thử)
export function planTz(items, contacts, now = Date.now()) {
  const byPhone = new Map();
  for (const c of contacts) if (!byPhone.has(c.phone)) byPhone.set(c.phone, c);   // chiến dịch mới nhất
  const out = { replies: [], handled: [], missing: [] };
  for (const it of items) {
    const c = byPhone.get(it.phone);
    if (!c) { out.missing.push(it); continue; }
    if (it.system) continue;                                                        // khách chỉ đồng ý kết bạn: không phải phản hồi, không tính giờ
    if (!it.own) {
      if (c.last_reply_at && sameText(c.reply_text, it.preview)) continue;           // đã ghi nhận tin này
      const est = now - Math.max(0, Math.min(it.mins ?? 0, 7 * 1440)) * 60000;
      const prev = c.last_reply_at ? Date.parse(c.last_reply_at) : 0;
      out.replies.push({ c, it, at: new Date(Math.max(est, prev + 1000)).toISOString() });
    } else if (c.last_reply_at && (!c.handled_at || Date.parse(c.handled_at) < Date.parse(c.last_reply_at))) {
      out.handled.push({ c, it });
    }
  }
  return out;
}

export async function topZaloSync(admin, dev, b, deps) {
  const { checked, logEvent, notifyProfile, notifyManagers, REGISTRY_DAYS, gateManual } = deps;
  const pid = dev.profile_id, now = new Date().toISOString();
  checked(await admin.from('zm_devices').update({ last_seen: now, version: str(b.v, 20) || null, status: b.ok === false ? 'Không thấy Top Zalo' : 'Đang theo dõi' }).eq('id', dev.id));
  const res = { ok: true, rules: REPLY_RULES, synced: 0, replies: 0, handled: 0, blocked: 0 };
  if (!isWatch(dev)) return { ...res, ok: false, error: 'Mã này là của GM Scanner. Lấy mã "Theo dõi Top Zalo" trên dashboard.' };

  // 1) Tài khoản có tin chưa đọc lâu → nhắc (máy theo dõi tự đếm thời gian, gửi mỗi mốc một lần)
  for (const a of (Array.isArray(b.alerts) ? b.alerts : []).slice(0, 30)) {
    const lvl = Number(a.level), acc = str(a.account, 80), n = Number(a.unread) || 0, mins = Number(a.mins) || 0;
    if (!acc || ![1, 2, 3].includes(lvl)) continue;
    const body = `Tài khoản Top Zalo "${acc}" có ${n || ''} tin khách chưa đọc ${mins} phút.`;
    if (lvl < 3) await notifyProfile(admin, pid, `${lvl === 1 ? '⏰ NHẮC LẦN 1' : '⏰⏰ NHẮC LẦN 2'} – ${body}\nMở tài khoản đó trên Top Zalo và trả lời khách.`);
    else {
      await notifyProfile(admin, pid, `🚨 Quá ${REPLY_RULES.escalate} phút – đã báo Trưởng phòng.\n${body}`);
      const p = checked(await admin.from('profiles').select('full_name,acc').eq('id', pid).maybeSingle());
      await notifyManagers(admin, pid, `🚨 TOP ZALO: TIN KHÁCH CHƯA ĐỌC QUÁ ${REPLY_RULES.escalate} PHÚT\nNhân viên: ${p?.full_name || p?.acc || ''}\n${body}`);
      await logEvent(admin, pid, 'sla', `Top Zalo "${acc}" có tin chưa đọc quá ${REPLY_RULES.escalate} phút`);
    }
  }

  // 2) Danh sách trò chuyện đọc được
  const seen = new Set(), items = [];
  for (const row of (Array.isArray(b.rows) ? b.rows : []).slice(0, 400)) {
    const it = parseTzRow(Array.isArray(row) ? row : String(row || '').split('\n'));
    if (it && !seen.has(it.phone)) { seen.add(it.phone); items.push(it); }
  }
  if (!items.length) return res;
  const camps = checked(await admin.from('outreach_campaigns').select('id').eq('owner_id', pid));
  const contacts = camps.length ? checked(await admin.from('outreach_contacts')
    .select('id,campaign_id,phone,name,status,reply_text,reply_count,first_reply_at,last_reply_at,handled_at')
    .in('campaign_id', camps.map(c => c.id)).in('phone', items.map(i => i.phone)).order('id', { ascending: false })) : [];
  const plan = planTz(items, contacts);

  // 3) Đồng bộ bắt buộc: khách trên Top Zalo chưa có trên dashboard → chiến dịch tự đồng bộ trong ngày
  if (plan.missing.length) {
    const id = syncCampaignId(pid);
    const reg = checked(await admin.rpc('zm_reserve', { p_owner: pid, p_campaign: id, p_tool: 'top_zalo', p_phones: plan.missing.map(i => i.phone), p_days: REGISTRY_DAYS, p_commit: true }));
    // Tin nhân sự tự gửi trong 24 giờ qua mà không qua hệ thống: báo ngay nếu có số chặn
    const own = plan.missing.filter(i => i.own && i.mins != null && i.mins <= 1440).map(i => i.phone);
    if (own.length && gateManual) await gateManual(admin, { pid, phones: own, tool: 'top_zalo' }, { logEvent, notifyProfile, notifyManagers });
    const okPhones = new Set(reg.filter(r => r.allowed).map(r => r.phone));
    res.blocked = plan.missing.length - okPhones.size;
    const add = plan.missing.filter(i => okPhones.has(i.phone));
    if (add.length) {
      const ex = checked(await admin.from('outreach_campaigns').select('id,phones_count').eq('id', id).maybeSingle());
      if (!ex) checked(await admin.from('outreach_campaigns').insert({ id, cc_id: null, tool: 'top_zalo', source: 'import', owner_id: pid, name: `Top Zalo tự đồng bộ ${dayVN().split('-').reverse().join('/')}`,
        segment: 'customer', is_test: false, started_at: now, phones_count: add.length, sent_success: add.length, created_by: 'Máy theo dõi Top Zalo', updated_at: now }));
      else checked(await admin.from('outreach_campaigns').update({ phones_count: (ex.phones_count || 0) + add.length, sent_success: (ex.phones_count || 0) + add.length, updated_at: now }).eq('id', id));
      const ins = checked(await admin.from('outreach_contacts').insert(add.map(i => ({ campaign_id: id, phone: i.phone, name: i.name || '', status: 'sent', updated_at: now })))
        .select('id,campaign_id,phone,name,status,reply_text,reply_count,first_reply_at,last_reply_at,handled_at'));
      res.synced = ins.length;
      await logEvent(admin, pid, 'import', `Tự đồng bộ ${ins.length} khách từ Top Zalo`);
      const again = planTz(add, ins);                     // khách mới đồng bộ mà tin cuối là của khách → phản hồi luôn
      plan.replies.push(...again.replies);
    }
  }

  // 4) Phản hồi mới → bắt đầu tính giờ (không đặt handled_at)
  for (const { c, it, at } of plan.replies) {
    checked(await admin.from('outreach_contacts').update({ reply_text: it.preview, last_reply_at: at, first_reply_at: c.first_reply_at || at,
      reply_count: (c.reply_count || 0) + 1, status: ['sent', 'replied'].includes(c.status) ? 'replied' : c.status, updated_at: now }).eq('id', c.id));
    res.replies++;
    await logEvent(admin, pid, 'reply', `Khách ${c.name || it.name || it.phone} phản hồi (Top Zalo)`);
    await notifyProfile(admin, pid, `💬 Khách trả lời trên Top Zalo\n${c.name || it.name || ''} · ${it.phone}\n"${str(it.preview, 300)}"\n\nTrả lời khách trong ${REPLY_RULES.remind1} phút. Nhắn lại trên Top Zalo là hệ thống tự ghi nhận đã xử lý.`);
  }
  // 5) Nhân sự đã nhắn lại → đã xử lý
  for (const { c, it } of plan.handled) {
    checked(await admin.from('outreach_contacts').update({ handled_at: now }).eq('id', c.id));
    res.handled++;
    await logEvent(admin, pid, 'handled', `Đã trả lời khách ${c.name || it.name || it.phone} trên Top Zalo`);
  }
  return res;
}
