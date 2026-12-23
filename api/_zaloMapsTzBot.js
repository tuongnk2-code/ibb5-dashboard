// Trợ lý Top Zalo (22/12/2026): chương trình trên máy nhân sự (cùng mã với máy "Theo dõi Top Zalo") nhận lệnh tz_ qua RPC zm_tz_poll.
// • tz_fill: GM Scanner gửi lên sau /xacnhan (Top Zalo) → trợ lý điền danh sách số, nội dung kịch bản, ảnh vào Top Zalo (KHÔNG bấm chạy).
// • tz_run  (/chaytz): bấm "Chạy gửi"  · tz_stop (/dungtz): bấm "Dừng gửi".
import { TZ_NAME } from './_zaloMapsTopZalo.js';

export const TZ_BOT_ONLINE_MS = 90_000;           // trợ lý hỏi lệnh ~10 giây/lần
export const TZ_MAX_PHONES = 4000, TZ_MAX_CONTENT = 4000;
const PHONE = /^0[35789]\d{8}$/;
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, max);
const ago = t => { const s = Math.round((Date.now() - Date.parse(t)) / 1000); return s < 90 ? `${s} giây trước` : s < 5400 ? `${Math.round(s / 60)} phút trước` : `${Math.round(s / 3600)} giờ trước`; };

export const botOnline = d => !!(d && d.bot_seen && Date.now() - Date.parse(d.bot_seen) < TZ_BOT_ONLINE_MS);

export async function tzBotOf(admin, checked, pid) {
  const rows = checked(await admin.from('zm_devices').select('id,bot_seen,bot_version,bot_status').eq('profile_id', pid).is('revoked_at', null)
    .like('name', TZ_NAME + '%').not('bot_seen', 'is', null).order('bot_seen', { ascending: false }).limit(1));
  return rows[0] || null;
}

export function tzBotLine(bot) {
  if (!bot) return '⚪ Trợ lý Top Zalo: chưa cài (tự điền danh sách + nội dung vào Top Zalo).';
  const st = bot.bot_status || {};
  const tz = st.found === false ? 'không thấy cửa sổ Top Zalo' : st.running ? `Top Zalo đang chạy gửi${st.sent ? ` (${st.sent})` : ''}` : 'Top Zalo đang rảnh';
  return `${botOnline(bot) ? '🟢' : '🔴'} Trợ lý Top Zalo ${botOnline(bot) ? 'đang kết nối' : 'mất kết nối'} (lần cuối ${ago(bot.bot_seen)})${bot.bot_version ? ' · bản ' + bot.bot_version : ''}${botOnline(bot) ? ' · ' + tz : ''}`;
}

// Kiểm tra dữ liệu GM Scanner gửi lên (thuần, để kiểm thử)
export function tzFillArgs(b) {
  const phones = [...new Set((Array.isArray(b?.phones) ? b.phones : []).map(p => String(p || '').replace(/\D/g, '').replace(/^84/, '0')).filter(p => PHONE.test(p)))].slice(0, TZ_MAX_PHONES);
  if (!phones.length) return { error: 'Không có số điện thoại hợp lệ.' };
  const content = String(b?.content ?? '').replace(/\r/g, '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, TZ_MAX_CONTENT);
  const images = (Array.isArray(b?.images) ? b.images : []).filter(i => /^https:\/\/[a-z0-9.-]+\.supabase\.co\/storage\/v1\/object\/sign\//.test(String(i?.url || '')))
    .slice(0, 2).map(i => ({ name: str(i.name, 80).replace(/[\\/:*?"<>|]/g, '_') || 'anh.jpg', url: String(i.url).slice(0, 2000) }));
  return { args: { campaignId: str(b?.campaignId, 40), name: str(b?.name, 120), label: str(b?.label, 40), scriptCode: Number(b?.scriptCode) || null, phones, content, images } };
}

// POST ?mode=device {op:'tzjob'} từ GM Scanner (Top Zalo) sau /xacnhan
export async function tzJob(admin, dev, b, { checked, chatOf, gate }) {
  const bot = await tzBotOf(admin, checked, dev.profile_id);
  if (!botOnline(bot)) return { ok: true, queued: false, reason: bot ? 'Trợ lý Top Zalo đang tắt' : 'Chưa cài Trợ lý Top Zalo' };
  const { args, error } = tzFillArgs(b);
  if (error) return { ok: false, error };
  if (gate) {                    // FTQ AI: soát lại lần nữa ngay trước khi điền vào Top Zalo
    const list = await gate(args.phones.length);
    if (list.error) return { ok: true, queued: false, reason: 'FTQ AI: ' + list.error };
    args.phones = args.phones.filter(p => !list.phones.has(p));
    if (!args.phones.length) return { ok: false, error: 'Mọi số đều nằm trong danh sách chặn.' };
  }
  checked(await admin.from('zm_commands').insert({ profile_id: dev.profile_id, chat_id: await chatOf(admin, dev.profile_id), type: 'tz_fill', args }));
  return { ok: true, queued: true };
}

// /dientz: điền lại danh sách gần nhất mà trợ lý CHƯA điền được (số đã giữ chỗ trong sổ liên hệ nên /gui lại sẽ bị loại).
// Danh sách trong lệnh chỉ được giữ 30 phút (zm_cleanup), link ảnh sống 60 phút.
export const REFILL_MS = 30 * 60_000;
async function tzRefill(admin, pid, chatId, { checked, gate }) {
  const last = checked(await admin.from('zm_commands').select('id,status,result,args,created_at').eq('profile_id', pid).eq('type', 'tz_fill').order('id', { ascending: false }).limit(1))[0];
  if (!last) return 'Chưa có danh sách nào để điền lại. Gõ /gui … rồi /xacnhan trước.';
  if (last.status === 'queued' || last.status === 'claimed') return '⏳ Trợ lý Top Zalo đang xử lý danh sách này, đợi báo kết quả.';
  if (last.result?.ok) return 'Danh sách gần nhất đã điền xong rồi. Kiểm tra trên Top Zalo rồi gõ /chaytz.';
  const args = last.args || {};
  if (!args.phones?.length || Date.now() - Date.parse(last.created_at) > REFILL_MS) return 'Danh sách đã quá 30 phút nên không điền lại tự động được. Dùng file Excel bot đã gửi để nạp vào Top Zalo.';
  if (gate) {
    const list = await gate(args.phones.length);
    if (list.error) return `🛡 FTQ AI: CHƯA ĐẠT – ${list.error}.`;
    args.phones = args.phones.filter(p => !list.phones.has(p));
    if (!args.phones.length) return '🛡 FTQ AI: mọi số đều nằm trong danh sách chặn, không điền.';
  }
  checked(await admin.from('zm_commands').insert({ profile_id: pid, chat_id: chatId, type: 'tz_fill', args }));
  return `⏳ Đang điền lại ${args.phones.length} số vào Top Zalo (chưa gửi)…`;
}

// /chaytz, /dungtz, /dientz trên Telegram
export async function tzBotCommand(admin, pid, chatId, cmd, { checked, gate }) {
  const bot = await tzBotOf(admin, checked, pid);
  if (!botOnline(bot)) return tzBotLine(bot) + '\nKiểm tra máy có Top Zalo: đã bật, đã cài "Theo dõi + Trợ lý Top Zalo".';
  if (cmd === '/dientz') return tzRefill(admin, pid, chatId, { checked, gate });
  const type = cmd === '/chaytz' ? 'tz_run' : 'tz_stop';
  if (type === 'tz_run' && gate) {   // danh sách trợ lý vừa điền có số mới bị đưa vào trang tính chặn không?
    const last = checked(await admin.from('zm_commands').select('args').eq('profile_id', pid).eq('type', 'tz_fill').order('id', { ascending: false }).limit(1))[0];
    const phones = last?.args?.phones || [], list = await gate(phones.length);
    if (list.error) return `🛡 FTQ AI: CHƯA ĐẠT – ${list.error}.`;
    const hit = phones.filter(p => list.phones.has(p));
    if (hit.length) return `🛡 FTQ AI: CHƯA ĐẠT – ${hit.length} số trong Top Zalo vừa được đưa vào danh sách chặn: ${hit.slice(0, 20).join(', ')}.\nXóa các số này trên Top Zalo rồi gõ lại /chaytz.`;
  }
  checked(await admin.from('zm_commands').insert({ profile_id: pid, chat_id: chatId, type, args: {} }));
  return type === 'tz_run' ? '⏳ Đã gửi lệnh "Chạy gửi" tới Trợ lý Top Zalo…' : '⏳ Đã gửi lệnh "Dừng gửi" tới Trợ lý Top Zalo…';
}
