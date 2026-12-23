import test from 'node:test';
import assert from 'node:assert/strict';
import { avoid, overlaps, blink } from '../js/zaloMapsLabelAvoid.js';

const R = { x0: 100, y0: 100, x1: 200, y1: 300 }, move = (b, m) => ({ x0: b.x0 + m.dx, x1: b.x1 + m.dx, y0: b.y0 + m.dy, y1: b.y1 + m.dy });
test('Nhãn chạm robot Trưởng phòng luôn được dời hẳn ra ngoài theo đường ngắn nhất', () => {
  assert.equal(avoid({ x0: 0, y0: 0, x1: 100, y1: 50 }, R), null);
  for (let x = 0; x < 260; x += 7) for (let y = 60; y < 320; y += 7) {
    const b = { x0: x, y0: y, x1: x + 80, y1: y + 30 }, m = avoid(b, R);
    if (m) assert.equal(overlaps(move(b, m), R), false);
  }
  assert.equal(avoid({ x0: 190, y0: 200, x1: 300, y1: 230 }, R).side, 'right');
});
test('Nhãn giữ phía đang đứng khi hai phía gần bằng nhau; phải dời quá xa thì ẩn', () => {
  const b = { x0: 105, y0: 190, x1: 190, y1: 210 };
  assert.equal(avoid(b, R).side, 'left');
  assert.equal(avoid(b, R, 'right').side, 'right');
  assert.equal(avoid(b, R, '', 40).hide, true);
});
test('Mắt nháy đúng một lần mỗi 3 giây', () => {
  let n = 0, shut = false;
  for (let t = 0; t < 30; t += 1 / 60) { const c = blink(t) < 0.5; if (c && !shut) n++; shut = c; }
  assert.equal(n, 10); assert.equal(blink(1), 1); assert.ok(blink(2.88) < 0.1);
});
