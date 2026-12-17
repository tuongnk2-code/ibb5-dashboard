// AI Zalo Maps – Văn phòng ảo 3D thật (Three.js, chạy trên máy người xem: không gọi AI, không tốn token/phí).
// Kéo chuột để xoay tự do · lăn chuột / chụm 2 ngón để phóng to–thu nhỏ · chuột phải để kéo ngang.
// Trạng thái bàn, trung tâm và đường liên kết lấy từ dữ liệu thật (linksOf, deskState) – giống bản SVG.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { HUBS, linksOf } from './zaloMapsOffice3d.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATE_COL = { scan: 0x34d399, idle: 0x5fb4ff, warn: 0xff6b6b, off: 0x56637a, none: 0x3a4558 };
const ROBOT_COL = { scan: [0x7ee2a8, 0x2fb57a], idle: [0x8ec5ff, 0x3d86e0], warn: [0xffb4a2, 0xe25b5b], off: [0x8a97ab, 0x5d6a7f], none: [0x6f7b8f, 0x4e596b] };
const hex = c => new THREE.Color(c);

export function webglOk() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; }
}

// Bố cục giống bản SVG: trái = nguồn dữ liệu, phải = công cụ gửi, phía trước = Trưởng phòng + Dashboard
function layout(desks) {
  const boss = desks.filter(d => d.role === 'manager'), staff = desks.filter(d => d.role !== 'manager');
  const cols = Math.min(6, Math.max(3, Math.ceil(Math.sqrt(staff.length * 1.6)))), rows = Math.ceil(staff.length / cols) || 1;
  const gx = 3.6, gz = 3.4, SIDE = 6.5, x0 = SIDE + 0.8, z0 = 2.4;
  const W = x0 + cols * gx + SIDE - 0.4, D = z0 + rows * gz + 5.4;
  const items = staff.map((d, i) => ({ d, x: x0 + (i % cols) * gx, z: z0 + Math.floor(i / cols) * gz, big: false }));
  boss.forEach((d, i) => items.push({ d, x: x0 + cols * gx * 0.2 + i * 3.6, z: D - 4.2, big: true }));
  const midZ = a => z0 + rows * gz * a;
  const HP = { maps: [SIDE / 2, midZ(0.22)], import: [SIDE / 2, midZ(0.8)], chotcare: [W - SIDE / 2, midZ(0.22)], topzalo: [W - SIDE / 2, midZ(0.8)], reply: [x0 + cols * gx * 0.7, D - 2.6] };
  // dời gốc toạ độ về tâm phòng
  const cx = W / 2, cz = D / 2;
  for (const it of items) { it.x -= cx; it.z -= cz; }
  for (const k in HP) HP[k] = [HP[k][0] - cx, HP[k][1] - cz];
  return { W, D, SIDE, items, HP };
}

export function createOfficeGL(host, { onDesk } = {}) {
  host.classList.add('zm-gl');
  host.innerHTML = `<div class="zm-gl-view"></div>
    <div class="zm-gl-tools" role="toolbar" aria-label="Điều khiển góc nhìn">
      <button type="button" data-gl="left" title="Xoay trái 45°">⟲</button><button type="button" data-gl="right" title="Xoay phải 45°">⟳</button>
      <button type="button" data-gl="in" title="Phóng to">＋</button><button type="button" data-gl="out" title="Thu nhỏ">－</button>
      <button type="button" data-gl="top" title="Nhìn từ trên xuống">⬒</button><button type="button" data-gl="home" title="Góc nhìn mặc định">⌂</button>
      <button type="button" data-gl="spin" title="Tự xoay chậm">↻ Tự xoay</button></div>
    <div class="zm-gl-hint">Kéo chuột để xoay · lăn chuột để phóng to/thu nhỏ · chuột phải để kéo</div>`;
  const view = host.querySelector('.zm-gl-view');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  view.appendChild(renderer.domElement);
  const labels = new CSS2DRenderer();
  labels.domElement.className = 'zm-gl-labels';
  view.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0b1424, 70, 150);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
  const controls = new OrbitControls(camera, labels.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = 10; controls.maxDistance = 95;
  controls.minPolarAngle = 0.15; controls.maxPolarAngle = 1.38;   // không chui xuống dưới sàn
  controls.autoRotateSpeed = 0.6;

  scene.add(new THREE.HemisphereLight(0xbcd7ff, 0x0b1424, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-18, 32, 22); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 120 });
  scene.add(sun);

  let room = null, dyn = null, lay = null, anim = [], movers = [], firstFit = true, key = '';
  const disposeGroup = g => { if (!g) return; g.traverse(o => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m?.dispose?.()); if (o.isCSS2DObject) o.element.remove(); }); scene.remove(g); };
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: hex(c), roughness: 0.6, metalness: 0.1, ...o });
  const glow = (c, o = {}) => new THREE.MeshBasicMaterial({ color: hex(c), transparent: true, ...o });
  // CSS2DRenderer tự đặt transform cho phần tử ngoài → nội dung nằm trong 1 lớp con để co giãn theo khoảng cách
  const label = (html, cls, pos) => { const el = document.createElement('div'), inner = document.createElement('div'); inner.className = cls; inner.innerHTML = html; el.appendChild(inner); const o = new CSS2DObject(el); o.position.copy(pos); return o; };
  const boxMesh = (w, h, d, m, x, y, z, shadow = true) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = shadow; b.receiveShadow = true; return b; };

  // ---- phòng: sàn, lưới, tường kính thấp viền neon, 2 vùng chức năng, bảng KPI nổi ----
  function buildRoom(L) {
    disposeGroup(room); room = new THREE.Group(); scene.add(room);
    const { W, D, SIDE } = L;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(0x18243a, { roughness: 0.85 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; room.add(floor);
    const grid = new THREE.GridHelper(Math.max(W, D), Math.round(Math.max(W, D)), 0x2b3d5a, 0x1f2d45);
    grid.position.y = 0.01; grid.material.transparent = true; grid.material.opacity = 0.45; room.add(grid);
    // 2 vùng
    for (const [x, c] of [[-W / 2 + SIDE / 2, 0x34d399], [W / 2 - SIDE / 2, 0xfb923c]]) {
      const z = new THREE.Mesh(new THREE.PlaneGeometry(SIDE - 1, D - 2.4), glow(c, { opacity: 0.06 }));
      z.rotation.x = -Math.PI / 2; z.position.set(x, 0.02, 0); room.add(z);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(SIDE - 1, D - 2.4)), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.45 }));
      e.rotation.x = -Math.PI / 2; e.position.set(x, 0.03, 0); room.add(e);
    }
    room.add(label('NGUỒN DỮ LIỆU', 'zm-gl-zone g', new THREE.Vector3(-W / 2 + SIDE / 2, 0.1, -D / 2 + 1.4)));
    room.add(label('CÔNG CỤ GỬI TIN', 'zm-gl-zone o', new THREE.Vector3(W / 2 - SIDE / 2, 0.1, -D / 2 + 1.4)));
    // tường kính thấp + viền neon 4 phía (nhìn từ hướng nào cũng không bị che)
    const wallH = 1.1, glass = new THREE.MeshPhysicalMaterial({ color: 0x8ec5ff, transparent: true, opacity: 0.08, roughness: 0.1, metalness: 0, side: THREE.DoubleSide });
    for (const [w, x, z, ry] of [[W, 0, -D / 2, 0], [W, 0, D / 2, 0], [D, -W / 2, 0, Math.PI / 2], [D, W / 2, 0, Math.PI / 2]]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH), glass); p.position.set(x, wallH / 2, z); p.rotation.y = ry; room.add(p);
      const neon = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, 0.06), glow(0x22d3ee, { opacity: 0.9 })); neon.position.set(x, wallH, z); neon.rotation.y = ry; room.add(neon);
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.05), glow(0x22d3ee, { opacity: 0.5 })); base.position.set(x, 0.03, z); base.rotation.y = ry; room.add(base);
    }
    // tường hậu cao (chỉ phía sau) gắn tên phòng
    const back = new THREE.Mesh(new THREE.BoxGeometry(W * 0.55, 3.2, 0.2), mat(0x1c2a40, { roughness: 0.9 }));
    back.position.set(0, 1.6, -D / 2 - 0.15); back.receiveShadow = true; room.add(back);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(W * 0.55, 0.06, 0.08), glow(0x8ec5ff, { opacity: 0.9 })); strip.position.set(0, 3.2, -D / 2 - 0.02); room.add(strip);
    room.add(label('AI ZALO MAPS · IBB5', 'zm-gl-title', new THREE.Vector3(0, 3.55, -D / 2)));
    // cây xanh 2 góc
    for (const [x, z] of [[W / 2 - 1, -D / 2 + 1], [-W / 2 + 1, D / 2 - 1]]) {
      room.add(boxMesh(0.6, 0.5, 0.6, mat(0x8b5e3c), x, 0.25, z));
      for (const [dx, dy, dz, r] of [[0, 0.95, 0, 0.45], [-0.2, 1.25, 0.1, 0.3], [0.2, 1.2, -0.1, 0.28]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat(0x2f9e66, { roughness: 0.8 })); s.position.set(x + dx, dy, z + dz); s.castShadow = true; room.add(s); }
    }
  }

  function robot(state, big) {
    const g = new THREE.Group(), k = big ? 1.2 : 1, [c1, c2] = ROBOT_COL[state] || ROBOT_COL.idle;
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22 * k, 0.32 * k, 6, 14), mat(c2, { metalness: 0.3, roughness: 0.4 }));
    body.position.y = 0.5 * k; body.castShadow = true; g.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.62 * k, 0.46 * k, 0.48 * k), mat(c1, { metalness: 0.25, roughness: 0.35 }));
    head.position.y = 1.08 * k; head.castShadow = true; g.add(head);
    const off = state === 'off' || state === 'none';
    for (const sx of [-0.13, 0.13]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.1 * k, off ? 0.025 * k : 0.13 * k, 0.02), glow(off ? 0x9aa6b8 : 0xf2fbff));
      eye.position.set(sx * k, 1.1 * k, 0.25 * k); g.add(eye);
    }
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22 * k), mat(c1)); ant.position.y = 1.42 * k; g.add(ant);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06 * k, 12, 10), glow(state === 'warn' ? 0xff6b6b : off ? 0xffd166 : 0x34d399));
    bulb.position.y = 1.56 * k; g.add(bulb);
    g.userData = { state, head, bulb };
    return g;
  }

  function desk(it, state) {
    const g = new THREE.Group(), w = it.big ? 2.6 : 2.1, d = it.big ? 1.3 : 1.1, h = 0.74;
    g.position.set(it.x, 0, it.z);
    const wood = mat(0xc98b5a, { roughness: 0.7 }), leg = mat(0x6b4a33);
    g.add(boxMesh(w, 0.08, d, wood, 0, h, 0));
    for (const [lx, lz] of [[-w / 2 + 0.08, -d / 2 + 0.08], [w / 2 - 0.08, -d / 2 + 0.08], [-w / 2 + 0.08, d / 2 - 0.08], [w / 2 - 0.08, d / 2 - 0.08]]) g.add(boxMesh(0.06, h, 0.06, leg, lx, h / 2, lz));
    // màn hình quay về phía robot (phía sau bàn), mặt sáng theo trạng thái
    const sc = STATE_COL[state] || STATE_COL.idle;
    g.add(boxMesh(0.08, 0.22, 0.08, mat(0x2b3445), -0.55, h + 0.15, -0.2));
    g.add(boxMesh(0.8, 0.48, 0.05, mat(0x1b2230), -0.55, h + 0.48, -0.2));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.4), glow(sc, { opacity: state === 'off' || state === 'none' ? 0.35 : 0.95, side: THREE.DoubleSide }));
    screen.position.set(-0.55, h + 0.48, -0.23); screen.rotation.y = Math.PI; g.add(screen);
    g.add(boxMesh(0.7, 0.03, 0.25, mat(0xd6dde8), -0.2, h + 0.06, 0.25, false));
    if (it.d.today?.campaigns) g.add(boxMesh(0.45, 0.06 + Math.min(0.25, it.d.today.campaigns * 0.04), 0.35, mat(0xfdf6e3), w / 2 - 0.4, h + 0.1, 0.1));
    // ghế + robot ngồi phía sau bàn, nhìn về màn hình
    g.add(boxMesh(0.6, 0.08, 0.6, mat(0x2a3650), 0.25, 0.45, -0.95));
    const bot = robot(state, it.big); bot.position.set(0.25, 0.1, -0.95); bot.scale.setScalar(1.25); g.add(bot);
    if (state === 'scan' || state === 'warn') { const pl = new THREE.PointLight(sc, 1.2, 4); pl.position.set(-0.55, h + 0.7, -0.5); g.add(pl); }
    // vòng sàn: Trưởng phòng (xanh) / quá 15 phút (đỏ nhấp nháy)
    if (it.big) { const r = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.05, 64), glow(0x34d399, { opacity: 0.7, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.y = 0.03; g.add(r); }
    if (it.d.late) { const r = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.75, 64), glow(0xff6b6b, { opacity: 0.8, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.y = 0.04; r.userData.pulse = true; g.add(r); anim.push(r); }
    // nhãn tên (bấm để xem chi tiết)
    const dot = '#' + (STATE_COL[state] || STATE_COL.idle).toString(16).padStart(6, '0');
    const badge = it.d.late ? `<em class="late">🚨 ${it.d.late} quá 15p</em>` : it.d.waiting ? `<em>⏳ ${it.d.waiting} chờ</em>` : '';
    const lb = label(`${badge}<span><i style="background:${dot}"></i>${esc(it.d.acc || it.d.name)}</span>`, 'zm-gl-tag' + (state === 'off' || state === 'none' ? ' dim' : ''), new THREE.Vector3(0.25, it.big ? 2.9 : 2.6, -0.95));
    lb.element.dataset.zmDesk = it.d.id; lb.element.title = it.d.name || '';
    g.add(lb);
    g.traverse(o => { o.userData.deskId = it.d.id; });
    anim.push(bot);
    return g;
  }

  function hubMesh(keyName, x, z, n, extra) {
    const h = HUBS[keyName], c = hex(h.color), on = n > 0, g = new THREE.Group();
    g.position.set(x, 0, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.4, 0.4, 48), mat(0x1a2536, { metalness: 0.5, roughness: 0.35 }));
    base.position.y = 0.2; base.castShadow = true; base.receiveShadow = true; g.add(base);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.04, 48), mat(0x223149, { emissive: c, emissiveIntensity: on ? 0.35 : 0.1 }));
    top.position.y = 0.42; g.add(top);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.04, 8, 64), glow(h.color, { opacity: on ? 1 : 0.5 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.48; ring.userData.spin = on ? 1.6 : 0.4; g.add(ring); anim.push(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.025, 8, 48), glow(h.color, { opacity: on ? 0.9 : 0.4 }));
    ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.5; ring2.userData.spin = on ? -2.4 : -0.6; g.add(ring2); anim.push(ring2);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 2.4, 32, 1, true), glow(h.color, { opacity: on ? 0.18 : 0.06, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    beam.position.y = 1.65; g.add(beam);
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), mat(h.color, { emissive: c, emissiveIntensity: on ? 1.2 : 0.4, metalness: 0.4, roughness: 0.2, flatShading: true }));
    core.position.y = 2.2; core.userData.float = true; g.add(core); anim.push(core);
    if (on) { const pl = new THREE.PointLight(c, 3, 8); pl.position.y = 1.8; g.add(pl); }
    g.add(label(`<b>${h.icon}</b>`, 'zm-gl-icon', new THREE.Vector3(0, 3.05, 0)));
    g.add(label(`<b>${esc(h.name)}</b><small style="color:${h.color}">${esc(extra)}</small>`, 'zm-gl-hub' + (on ? ' on' : ''), new THREE.Vector3(0, -0.05, 1.9)));
    return g;
  }

  // đường cong phát sáng + các hạt chạy theo hướng dữ liệu đi
  function linkMesh(a, b, color, late) {
    const g = new THREE.Group(), c = late ? 0xff6b6b : hex(color).getHex();
    const mid = new THREE.Vector3((a.x + b.x) / 2, 3 + a.distanceTo(b) * 0.12, (a.z + b.z) / 2);
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.035, 6, false), glow(c, { opacity: 0.85 })));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.12, 8, false), glow(c, { opacity: 0.15, depthWrite: false, blending: THREE.AdditiveBlending })));
    const n = late ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), glow(0xffffff));
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), glow(c, { opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
      p.add(halo); p.userData = { curve, t: i / n, speed: late ? 0.55 : 0.32 }; g.add(p); movers.push(p);
    }
    return g;
  }

  function update(desks, stateOf, kpi = []) {
    const L = layout(desks);
    const shape = `${L.W}x${L.D}`;
    if (shape !== key) { buildRoom(L); key = shape; }
    lay = L;
    disposeGroup(dyn); dyn = new THREE.Group(); scene.add(dyn); anim = []; movers = [];
    // bảng KPI nổi phía sau
    dyn.add(label(kpi.slice(0, 5).map(([v, l]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join(''), 'zm-gl-kpi', new THREE.Vector3(0, 6.6, -L.D / 2 - 0.2)));
    const count = {}, links = [];
    for (const it of L.items) for (const l of linksOf(it.d)) { count[l.hub] = (count[l.hub] || 0) + (l.hub === 'reply' ? l.n : 1); links.push({ ...l, it }); }
    for (const k of Object.keys(HUBS)) {
      const n = count[k] || 0;
      const extra = k === 'reply' ? (n ? `${n} ${HUBS[k].sub}` : 'không có khách chờ') : n ? `${n} người ${HUBS[k].sub}` : 'chưa có ai';
      dyn.add(hubMesh(k, L.HP[k][0], L.HP[k][1], n, extra));
    }
    for (const it of L.items) dyn.add(desk(it, stateOf(it.d).cls));
    const hubTop = k => new THREE.Vector3(L.HP[k][0], 2.2, L.HP[k][1]);
    for (const l of links) {
      const dk = new THREE.Vector3(l.it.x, 1.9, l.it.z - 0.6);
      if (l.hub === 'reply') dyn.add(linkMesh(hubTop(l.from), hubTop('reply'), HUBS.reply.color, l.late));        // công cụ gửi → Dashboard
      else if (l.hub === 'maps' || l.hub === 'import') dyn.add(linkMesh(hubTop(l.hub), dk, HUBS[l.hub].color));    // nguồn dữ liệu → bàn
      else dyn.add(linkMesh(dk, hubTop(l.hub), HUBS[l.hub].color));                                              // bàn → công cụ gửi
    }
    if (firstFit) { home(); firstFit = false; }
  }

  // ---- góc nhìn ----
  function home() {
    if (!lay) return;
    // lùi camera đủ để thấy cả phòng theo tỉ lệ khung
    const fitW = lay.W / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(0.6, camera.aspect);
    const fitD = lay.D / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const r = Math.max(fitW * 1.15, fitD) * 1.32, dir = new THREE.Vector3(-0.45, 0.68, 0.58).normalize();
    camera.position.copy(dir.multiplyScalar(r)); controls.target.set(0, 0, 0.5); controls.target.set(0, 0, 0.5); controls.update();
  }
  function rotate(deg) {
    const off = camera.position.clone().sub(controls.target);
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), deg * Math.PI / 180);
    camera.position.copy(controls.target).add(off); controls.update();
  }
  function zoom(f) {
    const off = camera.position.clone().sub(controls.target);
    const len = THREE.MathUtils.clamp(off.length() * f, controls.minDistance, controls.maxDistance);
    camera.position.copy(controls.target).add(off.setLength(len)); controls.update();
  }
  function topView() { const r = Math.max(lay?.W || 30, lay?.D || 30) * 1.15; camera.position.set(0.01, r, 0.4); controls.target.set(0, 0, 0); controls.update(); }
  host.addEventListener('click', e => {
    const b = e.target.closest('[data-gl]');
    if (b) {
      const a = b.dataset.gl;
      if (a === 'left') rotate(45); else if (a === 'right') rotate(-45); else if (a === 'in') zoom(0.8); else if (a === 'out') zoom(1.25);
      else if (a === 'top') topView(); else if (a === 'home') home();
      else if (a === 'spin') { controls.autoRotate = !controls.autoRotate; b.classList.toggle('on', controls.autoRotate); }
      return;
    }
    const t = e.target.closest('[data-zm-desk]');
    if (t && onDesk) onDesk(t.dataset.zmDesk);
  });
  // bấm thẳng vào bàn/robot (không kéo) để xem chi tiết
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let downAt = null;
  labels.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
  labels.domElement.addEventListener('pointerup', e => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5 || !dyn) return;
    // nhãn tên nằm trên cùng: xoay giữ chuột nên sự kiện click không tới nhãn → tự dò phần tử dưới con trỏ
    const tag = document.elementsFromPoint(e.clientX, e.clientY).map(el => el.closest?.('[data-zm-desk]')).find(Boolean);
    if (tag) { onDesk?.(tag.dataset.zmDesk); return; }
    const r = labels.domElement.getBoundingClientRect();
    ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(dyn.children, true).find(h => h.object.userData.deskId);
    if (hit && onDesk) onDesk(hit.object.userData.deskId);
  });

  // ---- kích thước & vòng vẽ (chỉ chạy khi đang nhìn thấy) ----
  function resize() {
    const w = view.clientWidth || 800, h = view.clientHeight || 560;
    renderer.setSize(w, h, false); labels.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(view); resize();
  const clock = new THREE.Clock();
  let raf = 0, visible = true;
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible && !raf) loop(); }, { threshold: 0.01 });
  io.observe(view);
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function loop() {
    raf = 0;
    if (!visible || document.hidden || !host.isConnected) return;
    const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
    if (!still) {
      for (const o of anim) {
        if (o.userData.spin) o.rotation.z += o.userData.spin * dt;
        else if (o.userData.float) { o.position.y = 2.2 + Math.sin(t * 2) * 0.12; o.rotation.y += dt; }
        else if (o.userData.pulse) o.material.opacity = 0.35 + Math.abs(Math.sin(t * 4)) * 0.6;
        else if (o.userData.state) {
          const s = o.userData.state;
          if (s === 'scan') { o.position.y = 0.1 + Math.abs(Math.sin(t * 8)) * 0.06; o.userData.head.rotation.y = Math.sin(t * 3) * 0.25; }
          else if (s === 'idle') o.userData.head.rotation.y = Math.sin(t * 0.8) * 0.15;
          if (s === 'scan' || s === 'warn') o.userData.bulb.visible = Math.sin(t * 8) > -0.3;
        }
      }
      for (const p of movers) { p.userData.t = (p.userData.t + dt * p.userData.speed) % 1; p.position.copy(p.userData.curve.getPoint(p.userData.t)); }
    }
    controls.update();
    // chữ nhãn co giãn theo khoảng cách: nhìn xa thì nhỏ lại, đỡ chồng chéo
    const dist = camera.position.distanceTo(controls.target), s = THREE.MathUtils.clamp(34 / dist, 0.55, 1.25);
    if (Math.abs(s - (loop.s || 0)) > 0.01) { labels.domElement.style.setProperty('--zs', s.toFixed(2)); loop.s = s; }
    renderer.render(scene, camera); labels.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !raf) loop(); });
  loop();

  return {
    update(desks, stateOf, kpi) { update(desks, stateOf, kpi); if (!raf) loop(); },
    wake() { resize(); if (!raf) loop(); },
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); disposeGroup(dyn); disposeGroup(room); renderer.dispose(); controls.dispose(); host.innerHTML = ''; },
  };
}
