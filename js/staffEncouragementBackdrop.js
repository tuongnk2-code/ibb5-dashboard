// Nền động phong cách AI cho màn hình chào: dải sáng cực quang trôi chậm, mạng nơ-ron gồm các hạt sáng
// nối với nhau và xung tín hiệu chạy dọc các đường nối. Vẽ hoàn toàn bằng canvas, không gọi dịch vụ ngoài.
export function animateBackdrop(canvas, accent = '#88c8ff') {
  const c = canvas.getContext('2d');
  if (!c) return () => {};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame = 0, stopped = false, width = 0, height = 0, nodes = [], pulses = [];
  const started = performance.now();
  const rand = (a, b) => a + Math.random() * (b - a);
  function layout() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    width = canvas.clientWidth; height = canvas.clientHeight;
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.max(24, Math.min(70, Math.round(width * height / 26000)));
    nodes = Array.from({ length: count }, () => ({ x: rand(0, width), y: rand(0, height), vx: rand(-.18, .18), vy: rand(-.14, .14), r: rand(1.2, 2.6), p: rand(0, Math.PI * 2) }));
    pulses = [];
  }
  const link = Math.max(120, Math.min(190, Math.hypot(innerWidth, innerHeight) / 9));
  function aurora(t) {
    const bands = [[accent, .18, 0], ['#7c5cff', .14, 2.1], ['#22d3ee', .12, 4.2]];
    for (const [color, alpha, phase] of bands) {
      const x = width * (.5 + .38 * Math.sin(t * .07 + phase)), y = height * (.35 + .25 * Math.cos(t * .05 + phase));
      const g = c.createRadialGradient(x, y, 0, x, y, Math.max(width, height) * .55);
      g.addColorStop(0, color); g.addColorStop(1, 'transparent');
      c.globalAlpha = alpha; c.fillStyle = g; c.fillRect(0, 0, width, height);
    }
    c.globalAlpha = 1;
  }
  function draw(now) {
    if (stopped) return;
    if (canvas.clientWidth !== width || canvas.clientHeight !== height) layout();
    const t = reduced ? 3 : (now - started) / 1000;
    c.clearRect(0, 0, width, height);
    aurora(t);
    // mạng nơ-ron: hạt trôi chậm, nối các hạt gần nhau
    for (const n of nodes) {
      if (!reduced) { n.x += n.vx; n.y += n.vy; if (n.x < -20) n.x = width + 20; if (n.x > width + 20) n.x = -20; if (n.y < -20) n.y = height + 20; if (n.y > height + 20) n.y = -20; }
    }
    c.lineWidth = 1;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > link) continue;
      c.strokeStyle = accent; c.globalAlpha = (1 - d / link) * .28;
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      if (!reduced && pulses.length < 14 && Math.random() < .0009) pulses.push({ a, b, s: 0 });
    }
    // xung tín hiệu chạy dọc đường nối
    pulses = pulses.filter(p => (p.s += .012) < 1);
    for (const p of pulses) {
      const x = p.a.x + (p.b.x - p.a.x) * p.s, y = p.a.y + (p.b.y - p.a.y) * p.s;
      const g = c.createRadialGradient(x, y, 0, x, y, 9);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, 'transparent');
      c.globalAlpha = .9; c.fillStyle = g; c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.fill();
    }
    for (const n of nodes) {
      c.globalAlpha = .55 + .45 * Math.sin(t * 1.6 + n.p);
      c.fillStyle = accent; c.beginPath(); c.arc(n.x, n.y, n.r, 0, Math.PI * 2); c.fill();
    }
    // vệt quét sáng chéo, mỗi ~9 giây một lần
    const sweep = ((t % 9) / 9) * (width + height) * 1.4 - height;
    const s = c.createLinearGradient(sweep, 0, sweep + 260, height * .6);
    s.addColorStop(0, 'transparent'); s.addColorStop(.5, '#ffffff14'); s.addColorStop(1, 'transparent');
    c.globalAlpha = 1; c.fillStyle = s; c.fillRect(0, 0, width, height);
    if (!reduced) frame = requestAnimationFrame(draw);
  }
  layout(); draw(started);
  return () => { stopped = true; cancelAnimationFrame(frame); };
}
