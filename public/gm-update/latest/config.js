// Cấu hình chung của extension.
// API_URL: địa chỉ Web app của Google Apps Script (máy chủ bản quyền), dạng
//   https://script.google.com/macros/s/XXXXXXXX/exec
// Điền sẵn ở đây trước khi đóng gói gửi khách, để khách không phải tự nhập.
export const API_URL = 'https://script.google.com/macros/s/AKfycbz0koY99eC3WwC4fgXYMFuSeLuAjhfpBWuIdSpKkmYEKf9qRODk6pbfXhF7bxED6tkDSQ/exec';

export const APP_NAME = 'GM Scanner';
export const APP_SUB = 'QUÉT GOOGLE MAPS';

// AI Zalo Maps (dashboard IBB5): máy GM Scanner hỏi lệnh qua Supabase bằng khóa công khai (anon) + mã kết nối riêng của từng người.
export const DASHBOARD_URL = 'https://ibb5-dashboard.vercel.app';
export const SUPABASE_URL = 'https://qqmhcjoqubimhmggbtme.supabase.co';
export const SUPABASE_ANON = "sb_publishable_TpzkK7K1TMrvcjXO45OSgw_ye9HEP52";
