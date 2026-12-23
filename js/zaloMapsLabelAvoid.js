// Văn phòng 3D: không chữ/nhãn nào được đè lên robot Trưởng phòng ở mọi góc xoay (anh Tường chốt 23/12/2026).
// box = nhãn, r = vùng robot, đều là {x0,y0,x1,y1} theo điểm ảnh màn hình.
export const overlaps = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const HOLD = 24;     // chỉ đổi phía khi phía mới gần hơn rõ rệt, tránh nhãn nhảy qua nhảy lại

// Trả về null nếu không chạm; {side, dx, dy} là quãng dời ngắn nhất để ra hẳn ngoài; {hide:true} nếu phải dời xa hơn limit.
export function avoid(box, r, prev = '', limit = Infinity) {
  if (!overlaps(box, r)) return null;
  const go = { left: [r.x0 - box.x1, 0], right: [r.x1 - box.x0, 0], down: [0, r.y1 - box.y0], up: [0, r.y0 - box.y1] };
  const cost = k => Math.abs(go[k][0] + go[k][1]);
  let side = Object.keys(go).reduce((a, b) => (cost(b) < cost(a) ? b : a));
  if (go[prev] && cost(prev) <= cost(side) + HOLD) side = prev;
  return cost(side) > limit ? { side, hide: true, dx: 0, dy: 0 } : { side, dx: go[side][0], dy: go[side][1] };
}

// Độ mở mắt theo thời gian (giây): mở 1, cứ 3 giây khép rồi mở lại trong 0,24 giây
const EVERY = 3, SHUT = 0.24;
export const blink = t => { const p = t % EVERY - (EVERY - SHUT); return p <= 0 ? 1 : Math.max(0.08, Math.abs(1 - 2 * p / SHUT)); };
