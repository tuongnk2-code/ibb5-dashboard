// AI Zalo Maps – Văn phòng ảo 3D thật (Three.js, chạy trên máy người xem: không gọi AI, không tốn token/phí).
// Kéo chuột để xoay tự do · lăn chuột / chụm 2 ngón để phóng to–thu nhỏ · chuột phải để kéo ngang.
// Trạng thái bàn, trung tâm và đường liên kết lấy từ dữ liệu thật (linksOf, deskState) – giống bản SVG.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { HUBS, GATE, gateView, gateLinks, manualRuns, flowState, linksOf, ASSIGN_COLOR, TEAM_COLOR, uSeats, workLight, workOf } from './zaloMapsOffice3d.js';
import { CHANNELS } from './growthModel.js';
import { SLOTS_DAILY } from './growthProvinces.js';
import { avoid, overlaps, blink } from './zaloMapsLabelAvoid.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATE_COL = { scan: 0x34d399, idle: 0x5fb4ff, warn: 0xff6b6b, off: 0x56637a, none: 0x3a4558 };
const ROBOT_COL = { scan: [0x7ee2a8, 0x2fb57a], idle: [0x8ec5ff, 0x3d86e0], warn: [0xffb4a2, 0xe25b5b], off: [0x8a97ab, 0x5d6a7f], none: [0x6f7b8f, 0x4e596b] };
const hex = c => new THREE.Color(c);

export function webglOk() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; }
}

// Tên ngắn: bỏ tiền tố "DNG." → "Hoantb6", "Bachnd7"
export const shortAcc = a => {
  const s = String(a || '').trim().replace(/^dng\./i, '');
  return /^[A-Za-z0-9._-]+$/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s;
};

// Bố cục chữ U theo 3 bầy (uSeats): cánh trái = Bầy 1, đáy phía sau = Bầy 2, cánh phải = Bầy 3; Trưởng phòng + Dashboard ở miệng chữ U.
// Ngoài cùng trái = nguồn dữ liệu (Google Maps, Nạp data) · phải = công cụ gửi (Chốt Care, Top Zalo)
function layout(desks, pipe) {
  const boss = desks.filter(d => d.role === 'manager'), U = uSeats(desks.filter(d => d.role !== 'manager'));
  const SIDE = 7, hx = U.armX + 5.4, zmin = U.zBack - 2.8, zmax = pipe ? 11.5 : 5;
  const items = U.seats.map(s => ({ ...s, big: false })), zones = U.zones;
  const dash = [2.4, 0.9], zAt = a => U.front + (U.zBack - U.front) * a;
  boss.forEach((d, i) => items.push({ d, x: -4.4 - i * 2.8, z: 0.2, rot: 0.35, big: true }));
  const HP = { maps: [-hx, zAt(0.82)], import: [-hx, zAt(0.3)], chotcare: [hx, zAt(0.82)], topzalo: [hx, zAt(0.3)], reply: dash, gate: [0, zAt(0.52)] };
  const W = 2 * (hx + SIDE / 2), D = zmax - zmin, cz = (zmin + zmax) / 2;
  for (const it of items) it.z -= cz;
  for (const z of zones) z.z -= cz;
  for (const key in HP) HP[key] = [HP[key][0], HP[key][1] - cz];
  // dây chuyền kênh tự động: dải phía trước phòng
  const PZ = 8.2 - cz, step = Math.min(7.4, (W - 8) / 5);
  const PS = { src: [-2 * step, PZ], scan: [-step, PZ], assign: [0.1 * step, PZ], radar: [1.1 * step, PZ], partners: [2.1 * step, PZ] };
  return { W, D, SIDE, items, zones, HP, PS, PZ, cz };
}


export function createOfficeGL(host, { onDesk, onGate } = {}) {
  host.classList.add('zm-gl');
  host.innerHTML = `<div class="zm-gl-view"></div>
    <div class="zm-gl-tools" role="toolbar" aria-label="Điều khiển góc nhìn">
      <button type="button" data-gl="left" title="Xoay trái 45°">⟲</button><button type="button" data-gl="right" title="Xoay phải 45°">⟳</button>
      <button type="button" data-gl="in" title="Phóng to">＋</button><button type="button" data-gl="out" title="Thu nhỏ">－</button>
      <button type="button" data-gl="top" title="Nhìn từ trên xuống">⬒</button><button type="button" data-gl="home" title="Góc nhìn mặc định">⌂</button>
      <button type="button" data-gl="spin" class="on" title="Đang tự xoay – bấm để dừng">↻ Tự xoay</button></div>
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
  controls.autoRotate = true;          // mặc định tự xoay; bấm nút "Tự xoay" để dừng

  scene.add(new THREE.HemisphereLight(0xbcd7ff, 0x0b1424, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-18, 32, 22); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 120 });
  scene.add(sun);

  let bosses = [], tags = [], tagTick = 0;   // robot Trưởng phòng (vùng không được đè) · mọi nhãn chữ đang hiện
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
    if (L.PS) {
      const z = new THREE.Mesh(new THREE.PlaneGeometry(W - 2, 5.4), glow(0xa78bfa, { opacity: 0.06 })); z.rotation.x = -Math.PI / 2; z.position.set(0, 0.02, L.PZ); room.add(z);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(W - 2, 5.4)), new THREE.LineBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.45 })); e.rotation.x = -Math.PI / 2; e.position.set(0, 0.03, L.PZ); room.add(e);
      room.add(label('DÂY CHUYỀN KÊNH TỰ ĐỘNG', 'zm-gl-zone p', new THREE.Vector3(-W / 2 + 6, 0.1, L.PZ - 2.2)));
    }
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
    // cây xanh 2 góc
    for (const [x, z] of [[W / 2 - 1, -D / 2 + 1], [-W / 2 + 1, D / 2 - 1]]) {
      room.add(boxMesh(0.6, 0.5, 0.6, mat(0x8b5e3c), x, 0.25, z));
      for (const [dx, dy, dz, r] of [[0, 0.95, 0, 0.45], [-0.2, 1.25, 0.1, 0.3], [0.2, 1.2, -0.1, 0.28]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat(0x2f9e66, { roughness: 0.8 })); s.position.set(x + dx, dy, z + dz); s.castShadow = true; room.add(s); }
    }
  }

  // Robot AI theo mẫu: thân trắng bóng, viền xanh, mặt kính đen mắt sáng, tai nghe có mic, ngực có đèn trạng thái
  // lit: đèn việc (workLight) – máy tắt nhưng đang có việc/data thì robot vẫn sáng, chỉ không vẫy tay
  // boss = robot Trưởng phòng: viền vàng kim, vương miện, áo choàng, huy hiệu ngôi sao (to nhất phòng)
  function robot(state, scale, lit, boss) {
    const idleOff = state === 'off' || state === 'none', off = idleOff && !lit;
    const g = new THREE.Group(), sc = idleOff && lit ? hex(lit.color).getHex() : STATE_COL[state] || STATE_COL.idle;
    const white = mat(off ? 0xb9c3d1 : 0xf5f8ff, { roughness: 0.3, metalness: 0.05 });
    const blue = boss ? mat(off ? 0x9c8a55 : 0xf5b301, { roughness: 0.22, metalness: 0.85, emissive: hex(0xffb020), emissiveIntensity: off ? 0.05 : 0.28 })
      : mat(off ? 0x5d7598 : 0x2f7df6, { roughness: 0.3, metalness: 0.25, emissive: hex(0x2f7df6), emissiveIntensity: off ? 0 : 0.18 });
    const dark = new THREE.MeshPhysicalMaterial({ color: 0x0a1220, roughness: 0.12, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 });
    const eyeM = glow(off ? 0x5a6678 : 0x67e8ff);
    const add = (geo, m, x, y, z, parent = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
    // chân + bàn chân
    for (const sx of [-0.14, 0.14]) {
      add(new THREE.CapsuleGeometry(0.085, 0.2, 4, 10), white, sx, 0.22, 0);
      add(new THREE.SphereGeometry(0.11, 14, 10), blue, sx, 0.06, 0.04).scale.set(1, 0.55, 1.35);
    }
    // thân
    add(new THREE.CapsuleGeometry(0.3, 0.34, 6, 18), white, 0, 0.78, 0).scale.set(1, 1, 0.85);
    add(new THREE.TorusGeometry(0.29, 0.035, 8, 36), blue, 0, 0.6, 0).rotation.x = Math.PI / 2;
    const chestRing = add(new THREE.TorusGeometry(0.085, 0.022, 8, 28), glow(sc), 0, 0.88, 0.255);
    const chest = add(new THREE.SphereGeometry(0.045, 12, 10), glow(sc), 0, 0.88, 0.255);
    // tay: khớp vai để vẫy
    const arms = [-1, 1].map(side => {
      const arm = new THREE.Group(); arm.position.set(side * 0.35, 1.0, 0); g.add(arm);
      add(new THREE.SphereGeometry(0.095, 14, 10), blue, 0, 0, 0, arm);
      add(new THREE.CapsuleGeometry(0.07, 0.26, 4, 10), white, 0, -0.2, 0, arm);
      add(new THREE.SphereGeometry(0.085, 14, 10), white, 0, -0.4, 0, arm);
      arm.rotation.z = side * 0.18;
      return arm;
    });
    // đầu
    const head = new THREE.Group(); head.position.y = 1.42; g.add(head);
    add(new THREE.SphereGeometry(0.36, 32, 24), white, 0, 0, 0, head).scale.set(1.12, 1, 1);
    add(new THREE.SphereGeometry(0.31, 32, 24), dark, 0, -0.01, 0.17, head).scale.set(1.0, 0.74, 0.72);
    const eyes = [-0.1, 0.1].map(sx => add(new THREE.CapsuleGeometry(0.032, 0.05, 4, 8), eyeM, sx, 0.035, 0.405, head));
    const smile = add(new THREE.TorusGeometry(0.065, 0.014, 6, 20, Math.PI), eyeM, 0, -0.065, 0.395, head); smile.rotation.z = Math.PI;
    // tai nghe + mic
    for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 22), blue, sx * 0.41, 0, 0, head).rotation.z = Math.PI / 2;
    add(new THREE.TorusGeometry(0.41, 0.028, 8, 36, Math.PI), blue, 0, 0, 0, head);
    const mic = add(new THREE.CapsuleGeometry(0.012, 0.26, 4, 6), blue, -0.33, -0.13, 0.17, head); mic.rotation.set(0, -0.7, 1.25);
    add(new THREE.SphereGeometry(0.03, 10, 8), glow(0x67e8ff), -0.2, -0.17, 0.36, head);
    if (boss) {
      const gold = blue, gem = glow(0xff4d6d), gemB = glow(0x67e8ff);
      // vương miện: đai vàng + 5 chóp, mỗi chóp gắn ngọc
      const crown = new THREE.Group(); crown.position.y = 0.3; head.add(crown);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.1, 32, 1, true), gold); band.material.side = THREE.DoubleSide; crown.add(band);
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2 + Math.PI / 2, x = Math.cos(a) * 0.25, z = Math.sin(a) * 0.25;
        add(new THREE.ConeGeometry(0.05, 0.16, 12), gold, x, 0.12, z, crown);
        add(new THREE.SphereGeometry(0.03, 12, 10), i === 0 ? gem : gemB, x, 0.21, z, crown);
      }
      add(new THREE.SphereGeometry(0.045, 14, 10), gem, 0, 0.02, 0.27, crown);
      // cầu vai vàng
      for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.14, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), gold, sx * 0.35, 1.04, 0).scale.set(1.1, 0.7, 1);
      // áo choàng xanh navy viền vàng sau lưng
      const capeGeo = new THREE.CylinderGeometry(0.34, 0.56, 1.05, 32, 1, true, Math.PI * 0.62, Math.PI * 0.76);
      const cape = new THREE.Mesh(capeGeo, mat(off ? 0x45506a : 0x1e3a8a, { roughness: 0.6, side: THREE.DoubleSide, emissive: hex(0x1e3a8a), emissiveIntensity: off ? 0 : 0.15 }));
      cape.position.y = 0.55; cape.castShadow = true; g.add(cape);
      const hem = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.02, 6, 48, Math.PI * 0.76), gold); hem.rotation.set(Math.PI / 2, 0, Math.PI * 0.12); hem.position.y = 0.03; g.add(hem);
      // huy hiệu ngôi sao trên ngực (thay vòng ngực)
      const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.045 : 0.1, a = i / 10 * Math.PI * 2 + Math.PI / 2; i ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      add(new THREE.ExtrudeGeometry(star, { depth: 0.025, bevelEnabled: false }), gold, 0, 0.72, 0.245);
    }
    // vòng sàn theo trạng thái
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 48), glow(sc, { opacity: off ? 0.25 : 0.85, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.55, 48), glow(sc, { opacity: off ? 0.06 : 0.16 }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.015; g.add(disc);
    if (lit) {   // cột đèn rọi từ trên xuống + vầng sáng dưới chân
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.72, 2.5, 32, 1, true), glow(sc, { opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); beam.position.y = 1.27; g.add(beam);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), glow(sc, { opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending })); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.025; g.add(pool);
    }
    g.scale.setScalar(scale);
    g.userData = { lit: !!lit, state, head, eyes: boss ? eyes : null, arm: arms[1], chest, chestRing, ph: Math.random() * 6 };
    if (!idleOff) arms[1].rotation.z = 2.5;   // máy đang trực tuyến: giơ tay vẫy
    return g;
  }

  // Mỗi nhân sự = 1 robot AI mang tên acc (không còn bàn làm việc)
  function desk(it, state) {
    const g = new THREE.Group(), k = it.big ? 2.5 : 1.4, sc = STATE_COL[state] || STATE_COL.idle, lift = it.big ? 0.32 : 0;
    g.position.set(it.x, 0, it.z);
    if (it.big) {   // bệ vàng 2 tầng cho Trưởng phòng
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.6, 0.18, 64), mat(0x1a2536, { metalness: 0.6, roughness: 0.3 })); p1.position.y = 0.09; p1.receiveShadow = p1.castShadow = true; g.add(p1);
      const p2 = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.3, 0.14, 64), mat(0xf5b301, { metalness: 0.85, roughness: 0.25, emissive: hex(0xffb020), emissiveIntensity: 0.25 })); p2.position.y = 0.25; p2.receiveShadow = true; g.add(p2);
      const gl2 = new THREE.PointLight(0xffd166, 2.2, 6); gl2.position.set(0, 3.2, 1.2); g.add(gl2);
    }
    if (it.big) g.userData.boss = it.d.id;
    const bot = robot(state, k, it.lit, it.big); if (it.big) g.userData.bot = bot; bot.rotation.y = it.rot || 0; if (lift) { bot.position.y = lift; bot.userData.y = lift; } g.add(bot); anim.push(bot);
    if (state === 'scan' || state === 'warn') { const pl = new THREE.PointLight(sc, 1.4, 3.5); pl.position.set(0, 1.2, 0.6); g.add(pl); }
    if (it.big) { const r = new THREE.Mesh(new THREE.RingGeometry(1.7, 1.86, 64), glow(0xffd166, { opacity: 0.85, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.y = 0.03; g.add(r); }
    if (it.d.late) { const r = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.38, 64), glow(0xff6b6b, { opacity: 0.8, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.y = 0.04; r.userData.pulse = true; g.add(r); anim.push(r); }
    const dot = '#' + sc.toString(16).padStart(6, '0');
    const nosync = it.d.sync && !it.d.sync.ok ? `<em class="late" title="${(it.d.sync.miss || []).join(' · ')}">⚠ chưa đồng bộ</em>` : '';
    const badge = nosync ? nosync : it.d.late ? `<em class="late">🚨 ${it.d.late} quá 15p</em>` : it.d.waiting ? `<em>⏳ ${it.d.waiting} chờ</em>` : it.task ? `<em class="task${it.task.late ? ' late' : ''}">📋 ${it.task.task} việc ${it.task.by} giao</em>` : it.data ? `<em class="data">📥 ${it.data} data</em>` : '';
    const lb = label(`${badge}<span><i style="background:${dot}"></i>${esc(shortAcc(it.d.acc || it.d.name))}</span>`, 'zm-gl-tag' + (it.big ? ' boss' : '') + (it.lit ? ' lit' : state === 'off' || state === 'none' ? ' dim' : ''), new THREE.Vector3(0, 1.95 * k + 0.15 + lift + (it.big ? 0.35 : 0), 0));
    lb.element.dataset.zmDesk = it.d.id; lb.element.title = [it.d.acc, it.d.name, ...(it.lit?.why || [])].filter(Boolean).join(' · ');
    if (it.lit) lb.element.style.setProperty('--lit', it.lit.color);
    g.add(lb);
    g.traverse(o => { o.userData.deskId = it.d.id; });
    bot.userData.deskId = it.d.id;
    return g;
  }


  // on: trạng thái thật (cùng nguồn với nhãn BẬT/TẮT trên thanh công cụ); tắt → xám mờ, đứng yên
  function hubMesh(keyName, x, z, on, extra) {
    const dead = !on && keyName !== 'reply', h = dead ? { ...HUBS[keyName], color: '#56637a' } : HUBS[keyName], c = hex(h.color), g = new THREE.Group();
    g.position.set(x, 0, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.4, 0.4, 48), mat(0x1a2536, { metalness: 0.5, roughness: 0.35 }));
    base.position.y = 0.2; base.castShadow = true; base.receiveShadow = true; g.add(base);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.04, 48), mat(0x223149, { emissive: c, emissiveIntensity: on ? 0.35 : 0.1 }));
    top.position.y = 0.42; g.add(top);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.04, 8, 64), glow(h.color, { opacity: on ? 1 : 0.5 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.48; ring.userData.spin = on ? 1.6 : dead ? 0 : 0.4; g.add(ring); anim.push(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.025, 8, 48), glow(h.color, { opacity: on ? 0.9 : 0.4 }));
    ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.5; ring2.userData.spin = on ? -2.4 : dead ? 0 : -0.6; g.add(ring2); anim.push(ring2);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 2.4, 32, 1, true), glow(h.color, { opacity: on ? 0.18 : 0.06, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    beam.position.y = 1.65; g.add(beam);
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), mat(h.color, { emissive: c, emissiveIntensity: on ? 1.2 : 0.4, metalness: 0.4, roughness: 0.2, flatShading: true }));
    core.position.y = 2.2; core.userData.float = true; g.add(core); anim.push(core);
    if (on) { const pl = new THREE.PointLight(c, 3, 8); pl.position.y = 1.8; g.add(pl); }
    g.add(label(`<b style="--c:${h.color}">${h.icon}</b>`, 'zm-gl-icon' + (dead ? ' dim' : on ? ' lit' : ''), new THREE.Vector3(0, 3.1, 0)));
    g.add(label(`<b>${esc(h.name)}</b><small style="color:${h.color}">${esc(extra)}</small>`, 'zm-gl-hub' + (on ? ' on' : dead ? ' dim' : ''), new THREE.Vector3(0, -0.05, 1.9)));
    return g;
  }

  // FTQ AI: robot đứng trên bệ giữa phòng, màu theo kết quả lượt soát gần nhất (xanh = đạt, đỏ = trả về)
  function gateMesh(x, z, v, lit) {
    const g = new THREE.Group(), c = hex(v.color); g.position.set(x, 0, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.65, 0.4, 6), mat(0x1a2536, { metalness: 0.5, roughness: 0.35 })); base.position.y = 0.2; base.castShadow = true; base.receiveShadow = true; g.add(base);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.04, 6), mat(0x223149, { emissive: c, emissiveIntensity: v.live ? 0.6 : 0.25 })); top.position.y = 0.42; g.add(top);
    const bot = robot(v.live && v.last?.result !== 'pass' ? 'warn' : 'scan', 1.7, { color: v.color }); bot.position.y = 0.44; bot.userData.y = 0.44; g.add(bot); anim.push(bot);
    // vòng quét chạy quanh bot
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.045, 8, 48, Math.PI * 1.5), glow(v.color)); ring.rotation.x = Math.PI / 2; ring.position.y = 1.5; ring.userData.spin = v.live ? 3 : 1; g.add(ring); anim.push(ring);
    const pl = new THREE.PointLight(c, v.live ? 4 : 2, 9); pl.position.y = 2.4; g.add(pl);
    g.add(label(`<b style="--c:${v.color}">${GATE.icon}</b>`, 'zm-gl-icon' + (lit ? ' lit' : ''), new THREE.Vector3(0, 4.3, 0)));
    const lb = label(`<b>${esc(GATE.name)}</b><small style="color:${v.color}">${esc(v.extra)}</small>`, 'zm-gl-hub on gate', new THREE.Vector3(0, -0.05, 2.1)); lb.element.dataset.zmGate = '1'; g.add(lb);
    g.traverse(o => { o.userData.gate = true; });
    return g;
  }

  // trạm của dây chuyền kênh: bệ nhỏ + biểu tượng nổi; tắt → xám, không quay
  // Nguyên tắc (anh Tường): trạm nào đang hoạt động thì sáng đèn. on = kênh đang bật · lit = đang chạy lúc này
  function stationMesh(icon, name, extra, color, on, busy, x, z, lit = false) {
    const g = new THREE.Group(), c = on ? color : '#56637a', lamp = on && lit; g.position.set(x, 0, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.32, 40), mat(0x1a2536, { metalness: 0.5, roughness: 0.35 })); base.position.y = 0.16; base.castShadow = true; g.add(base);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.04, 40), mat(0x223149, { emissive: hex(c), emissiveIntensity: lamp ? 0.6 : 0.05 })); top.position.y = 0.34; g.add(top);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.035, 8, 48), glow(c, { opacity: lamp ? 1 : 0.35 })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.4; ring.userData.spin = lamp ? (busy ? 3 : 1.2) : 0; g.add(ring); if (lamp) anim.push(ring);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), mat(c, { emissive: hex(c), emissiveIntensity: lamp ? 1.1 : 0.15, flatShading: true })); core.position.y = 2.2; core.userData.float = lamp; g.add(core); if (lamp) anim.push(core);
    if (lamp) { const pl = new THREE.PointLight(hex(c), 2.2, 6); pl.position.y = 1.4; g.add(pl); }
    g.add(label(`<b style="--c:${c}">${icon}</b>`, 'zm-gl-icon' + (lamp ? ' lit' : on ? '' : ' dim'), new THREE.Vector3(0, 2.6, 0)));
    g.add(label(`<b>${esc(name)}</b><small style="color:${c}">${esc(extra)}</small>`, 'zm-gl-hub' + (on ? ' on' : ' dim'), new THREE.Vector3(0, -0.05, 1.5)));
    return g;
  }
  // Đường của kênh tự động chỉ hiện khi FTQ AI đang làm việc với chặng đó; lượt soát chưa đạt thì đường đỏ và không đi tiếp
  function pipeline(L, ch, gate) {
    const off = new Set(ch.off || []), on = k => !off.has(k), b = ch.biz || {}, today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    const st = ch.daily?.date === today ? ch.daily.slots || {} : {};
    const running = Object.values(st).find(x => !x.looked);
    const slotTxt = SLOTS_DAILY.map(s => s.key + 'h ' + (st[s.key]?.looked ? '✓' : st[s.key] ? '…' : '–')).join(' · ');
    const C = Object.fromEntries(CHANNELS.map(c => [c.key, c]));
    const P = L.PS, bizOn = on('business'), col = C.business.color;
    const S = [
      ['src', '🌐', 'Cổng nguồn 34 tỉnh', `+${b.crawled || 0} DN hôm nay · ${slotTxt}`, !!running?.queue?.length],
      ['scan', '🗺️', 'Quét Google Maps', ch.tpOnline ? `GM Scanner TP · ${b.looked || 0} đã tra` : 'máy TP đang tắt – chạy bù khi mở', !!running && !running.queue?.length],
      ['assign', '👥', 'Phân nhân sự', `${b.assigned || 0} việc đã giao hôm nay`, false],
    ];
    const lit = { src: !!flowState(gate, ch, 'auto'), scan: !!flowState(gate, ch, 'lookup'), assign: !!flowState(gate, ch, 'assign') || !!ch.assignedTo?.length };
    for (const [k, icon, name, extra, busy] of S) dyn.add(stationMesh(icon, name, bizOn ? extra : 'đang tắt', col, bizOn, busy, P[k][0], P[k][1], lit[k]));
    dyn.add(stationMesh(C.radar.icon, C.radar.name, on('radar') ? `${ch.radar?.today || 0} tin mới hôm nay` : 'đang tắt', C.radar.color, on('radar'), false, P.radar[0], P.radar[1], !!flowState(gate, ch, 'radar')));
    dyn.add(stationMesh(C.partners.icon, C.partners.name, on('partners') ? `${ch.partners?.active || 0} link · ${ch.partners?.leads || 0} khách hôm nay` : 'đang tắt', C.partners.color, on('partners'), false, P.partners[0], P.partners[1], !!flowState(gate, ch, 'lead')));
    const top = k => new THREE.Vector3(P[k][0], 1.9, P[k][1]), dash = new THREE.Vector3(L.HP.reply[0], 2.2, L.HP.reply[1]);
    const bot = gate && new THREE.Vector3(L.HP.gate[0], 2.2, L.HP.gate[1]), drawn = new Set();
    const go = (id, a, b, color, bad, lift) => { if (!drawn.has(id)) { drawn.add(id); dyn.add(linkMesh(a, b, color, bad, lift)); } };
    const via = (from, a, to, b, color, stage) => {
      const s = bot && flowState(gate, ch, stage); if (!s) return;
      go(from + 'gate', a, bot, color, s === 'bad'); if (s !== 'bad') go('gate' + to, bot, b, '#22c55e', false, 1.6);
    };
    if (bizOn) { via('src', top('src'), 'scan', top('scan'), col, 'auto'); via('scan', top('scan'), 'dash', dash, col, 'lookup'); via('dash', dash, 'assign', top('assign'), col, 'assign'); }   // cổng nguồn → tra Maps → Dashboard → phân việc, chặng nào cũng qua bot
    if (on('radar')) via('radar', top('radar'), 'assign', top('assign'), C.radar.color, 'radar');
    if (on('partners')) via('partners', top('partners'), 'dash', dash, C.partners.color, 'lead');   // khách đối tác → Saver Dashboard
    // Phân nhân sự → robot nhân sự được giao hôm nay
    if (bizOn || on('radar')) for (const a of ch.assignedTo || []) { const it = L.items.find(x => x.d.id === a.id); if (it) dyn.add(linkMesh(top('assign'), new THREE.Vector3(it.x, it.big ? 1.6 : 1.25, it.z), col)); }
  }

  // đường cong phát sáng + các hạt chạy theo hướng dữ liệu đi
  function linkMesh(a, b, color, late, lift = 0) {
    const g = new THREE.Group(), c = late ? 0xff6b6b : hex(color).getHex();
    const mid = new THREE.Vector3((a.x + b.x) / 2, 3 + lift + a.distanceTo(b) * 0.12, (a.z + b.z) / 2);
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

  function update(desks, stateOf, ch = null, gate = null) {
    const L = layout(desks, !!ch);
    const shape = `${L.W}x${L.D}`;
    if (shape !== key) { buildRoom(L); key = shape; }
    lay = L;
    disposeGroup(dyn); dyn = new THREE.Group(); scene.add(dyn); anim = []; movers = [];
    // thảm màu từng bầy (không ghi chữ cho gọn)
    for (const z of L.zones) {
      const c = TEAM_COLOR[z.team], geo = new THREE.PlaneGeometry(z.w, z.depth);
      const p = new THREE.Mesh(geo, glow(c, { opacity: 0.1 })); p.rotation.x = -Math.PI / 2; p.position.set(z.x, 0.012, z.z); dyn.add(p);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.6 })); e.rotation.x = -Math.PI / 2; e.position.set(z.x, 0.014, z.z); dyn.add(e);
    }
    const count = {}, links = [];
    for (const it of L.items) for (const l of linksOf(it.d)) { count[l.hub] = (count[l.hub] || 0) + (l.hub === 'reply' ? l.n : 1); links.push({ ...l, it }); }
    for (const k of Object.keys(HUBS)) {
      const n = count[k] || 0, st = ch?.states?.[k];
      const extra = k === 'reply' ? (n ? `${n} ${HUBS[k].sub}` : 'không có khách chờ') + (ch && !(ch.off || []).includes('business') ? ` · 📞 ${ch.biz?.phones || 0} DN có SĐT` : '') : st ? st.note : n ? `${n} người ${HUBS[k].sub}` : 'chưa có ai';
      dyn.add(hubMesh(k, L.HP[k][0], L.HP[k][1], st ? st.on : n > 0, extra));
    }
    const work = workOf(desks, ch);
    for (const it of L.items) { const w = work.get(it.d.id); it.task = w?.task ? w : null; it.data = w?.data || 0; it.lit = workLight(it.d, work.get(it.d.id)); dyn.add(desk(it, stateOf(it.d).cls)); }
    const hubTop = k => new THREE.Vector3(L.HP[k][0], 2.2, L.HP[k][1]);
    if (gate) {
      dyn.add(gateMesh(L.HP.gate[0], L.HP.gate[1], gateView(gate), gateView(gate).live || ['auto', 'lookup', 'assign', 'radar', 'lead'].some(s => flowState(gate, ch, s)) || links.some(l => ['maps', 'chotcare', 'topzalo'].includes(l.hub))));
      for (const l of gateLinks(gate)) dyn.add(linkMesh(hubTop(l.from), hubTop(l.to), l.color, l.late));
      for (const m of manualRuns(gate)) {                       // nhân sự chạy tay → công cụ gửi
        const s = L.items.find(x => x.d.id === m.id);
        if (s && !links.some(l => l.it === s && l.hub === m.hub)) dyn.add(linkMesh(new THREE.Vector3(s.x, s.big ? 1.6 : 1.25, s.z), hubTop(m.hub), HUBS[m.hub].color));
      }
    }
    for (const l of links) {
      const dk = new THREE.Vector3(l.it.x, l.it.big ? 1.6 : 1.25, l.it.z);
      if (l.hub === 'assign') { const s = L.items.find(x => x.d.id === l.to); if (s) dyn.add(linkMesh(dk, new THREE.Vector3(s.x, s.big ? 1.6 : 1.25, s.z), ASSIGN_COLOR, l.late)); }   // TP / TB giao việc → nhân sự
      else if (l.hub === 'reply') dyn.add(linkMesh(hubTop(l.from), hubTop('reply'), HUBS.reply.color, l.late));        // công cụ gửi → Dashboard
      else if (l.hub === 'maps' && gate) { dyn.add(linkMesh(hubTop('maps'), hubTop('gate'), HUBS.maps.color)); dyn.add(linkMesh(hubTop('gate'), dk, '#22c55e')); }   // data quét qua FTQ AI rồi mới về nhân sự
      else if (l.hub === 'maps' || l.hub === 'import') dyn.add(linkMesh(hubTop(l.hub), dk, HUBS[l.hub].color));    // nguồn dữ liệu → bàn
      else if (l.via && gate) { dyn.add(linkMesh(dk, hubTop('gate'), GATE.color)); dyn.add(linkMesh(hubTop('gate'), hubTop(l.hub), '#22c55e')); }   // chiến dịch đã qua FTQ AI
      else if (gate) { dyn.add(linkMesh(dk, hubTop(l.hub), HUBS[l.hub].color)); if (!gateLinks(gate).some(x => x.from === l.hub && x.to === 'gate')) { dyn.add(linkMesh(hubTop(l.hub), hubTop('gate'), GATE.color)); dyn.add(linkMesh(hubTop('gate'), hubTop('reply'), '#22c55e')); } }   // chạy tay: gửi trước, bot soát sau
      else dyn.add(linkMesh(dk, hubTop(l.hub), HUBS[l.hub].color));                                              // bàn → công cụ gửi
    }
    if (ch) pipeline(L, ch, gate);
    // robot Trưởng phòng nằm thêm ở lớp 1: vẽ lại sau cùng nên đường nối, hạt chạy, robot khác không che được
    dyn.updateMatrixWorld(true); bosses = []; tags = []; tagTick = 0;
    dyn.children.forEach(g => {
      if (!g.userData.boss) return;
      const box = new THREE.Box3();
      g.traverse(o => {
        if (!o.isMesh || o.material.blending === THREE.AdditiveBlending || /Ring|Circle/.test(o.geometry.type)) return;
        box.expandByObject(o);
      });
      g.userData.bot.traverse(o => { if (o.isMesh && o.material.blending !== THREE.AdditiveBlending && !/Ring|Circle/.test(o.geometry.type)) o.layers.enable(1); });
      box.expandByScalar(0.12);       // chừa chỗ cho tay vẫy
      bosses.push({ id: g.userData.boss, box });
    });
    scene.traverse(o => {
      if (o.isLight) o.layers.enable(1);
      if (o.isCSS2DObject) { const el = o.element.firstElementChild; tags.push({ o, el, boss: el.classList.contains('boss') ? o.element.dataset.zmDesk : '', bottom: el.classList.contains('zm-gl-tag'), limit: el.classList.contains('zm-gl-hub') ? Infinity : 40, side: '' }); }
    });
    if (firstFit) { home(); firstFit = false; }
  }

  // ---- góc nhìn ----
  function home() {
    if (!lay) return;
    // lùi camera đủ để thấy cả phòng theo tỉ lệ khung
    const fitW = lay.W / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(0.6, camera.aspect);
    const fitD = lay.D / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const r = Math.max(fitW * 1.15, fitD * 1.14) * 0.98, dir = new THREE.Vector3(-0.12, 0.62, 0.78).normalize();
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
      else if (a === 'spin') { controls.autoRotate = !controls.autoRotate; b.classList.toggle('on', controls.autoRotate); b.title = controls.autoRotate ? 'Đang tự xoay – bấm để dừng' : 'Bấm để tự xoay'; }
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
    if (document.elementsFromPoint(e.clientX, e.clientY).some(el => el.closest?.('[data-zm-gate]'))) { onGate?.(); return; }
    const r = labels.domElement.getBoundingClientRect();
    ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(dyn.children, true).find(h => h.object.userData.deskId || h.object.userData.gate);
    if (hit?.object.userData.gate) onGate?.(); else if (hit && onDesk) onDesk(hit.object.userData.deskId);
  });

  // Dời hoặc ẩn nhãn chạm vào robot Trưởng phòng; nhãn tên Trưởng phòng luôn nằm trên đỉnh vương miện
  const v3 = new THREE.Vector3();
  function clearBoss(scale) {
    if (!bosses.length) return;
    const W = view.clientWidth, H = view.clientHeight, P = 5;
    const measure = tagTick++ % 30 === 0;      // đo lại cỡ chữ 2 lần/giây là đủ, đỡ nặng máy
    const zone = bosses.map(b => {
      const r = { id: b.id, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for (let i = 0; i < 8; i++) {
        v3.set(i & 1 ? b.box.max.x : b.box.min.x, i & 2 ? b.box.max.y : b.box.min.y, i & 4 ? b.box.max.z : b.box.min.z).project(camera);
        const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * H;
        r.x0 = Math.min(r.x0, x - P); r.x1 = Math.max(r.x1, x + P); r.y0 = Math.min(r.y0, y - P); r.y1 = Math.max(r.y1, y + P);
      }
      return r;
    });
    const at = t => {
      if (measure || !t.w) { t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; }
      t.o.getWorldPosition(v3).project(camera);
      const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * H, w = t.w * scale / 2, h = t.h * scale, y1 = t.bottom ? y + t.h / 2 : y + h / 2;
      return { x0: x - w, x1: x + w, y0: y1 - h, y1 };
    };
    const put = (t, dx, dy, hide) => {
      const key = hide ? 'x' : Math.round(dx * 2) / 2 + 'px ' + Math.round(dy * 2) / 2 + 'px';
      if (t.key === key) return;
      t.key = key; t.el.style.visibility = hide ? 'hidden' : ''; if (!hide) t.el.style.translate = dx || dy ? key : '';
    };
    for (const t of tags) if (t.boss) {
      const z = zone.find(r => r.id === t.boss), b = at(t); if (!z) continue;
      const dy = z.y0 - b.y1; put(t, 0, dy, false);
      z.tag = { x0: b.x0 - 3, x1: b.x1 + 3, y0: b.y0 + dy - 3, y1: z.y0 };
    }
    clearBoss.zone = zone;
    const keep = zone.flatMap(z => (z.tag ? [z, z.tag] : [z]));
    const shift = (b, m) => ({ x0: b.x0 + m.dx, x1: b.x1 + m.dx, y0: b.y0 + m.dy, y1: b.y1 + m.dy });
    // dời nhãn ra khỏi các vùng cấm; trả về null nếu thử 4 lần vẫn còn chạm
    const settle = (t, b, zones) => {
      let dx = 0, dy = 0, side = t.side;
      for (let n = 0; n < 5; n++) {
        const m = zones.map(r => avoid(b, r, side, t.limit)).find(Boolean);
        if (!m) return { dx, dy, side };
        if (m.hide || n === 4) return null;
        side = m.side; dx += m.dx; dy += m.dy; b = shift(b, m);
      }
    };
    const rest = tags.filter(t => !t.boss && t.o.element.style.display !== 'none').map(t => ({ t, b: at(t) }));
    const hit = ({ b }) => keep.some(r => overlaps(b, r));
    const hubs = rest.filter(x => x.t.limit === Infinity && !hit(x)).map(x => x.b);     // trạm đứng yên: nhãn bị dời không được chồng lên
    for (const x of rest) {
      if (!hit(x)) { x.t.side = ''; put(x.t, 0, 0, false); continue; }
      const p = (x.t.limit === Infinity && settle(x.t, x.b, [...keep, ...hubs])) || settle(x.t, x.b, keep);
      if (p) { x.t.side = p.side; put(x.t, p.dx, p.dy, false); if (x.t.limit === Infinity) hubs.push(shift(x.b, p)); } else put(x.t, 0, 0, true);
    }
  }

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
        else if (o.userData.float) { o.position.y = (o.userData.y0 ??= o.position.y) + Math.sin(t * 2) * 0.12; o.rotation.y += dt; }
        else if (o.userData.pulse) o.material.opacity = 0.35 + Math.abs(Math.sin(t * 4)) * 0.6;
        else if (o.userData.state) {
          const s = o.userData.state, u = o.userData, ph = u.ph;
          if (u.eyes) { const b = blink(t); for (const e of u.eyes) e.scale.y = b; }   // mắt Trưởng phòng nháy mỗi 3 giây
          if (s === 'off' || s === 'none') { if (u.lit) u.head.rotation.y = Math.sin(t * 0.8 + ph) * 0.18; continue; }
          // vẫy tay liên tục; đang quét thì vẫy nhanh, nhún và ngó quanh
          const fast = s === 'scan';
          u.arm.rotation.z = 2.5 + Math.sin(t * (fast ? 7 : 3.2) + ph) * (fast ? 0.4 : 0.3);
          u.head.rotation.y = Math.sin(t * (fast ? 2.2 : 0.8) + ph) * (fast ? 0.35 : 0.18);
          o.position.y = (u.y || 0) + (fast ? Math.abs(Math.sin(t * 6 + ph)) * 0.05 : Math.sin(t * 1.6 + ph) * 0.015);
          if (s === 'warn') u.chest.visible = u.chestRing.visible = Math.sin(t * 8) > -0.3;
        }
      }
      for (const p of movers) { p.userData.t = (p.userData.t + dt * p.userData.speed) % 1; p.position.copy(p.userData.curve.getPoint(p.userData.t)); }
    }
    controls.update();
    // chữ nhãn co giãn theo khoảng cách: nhìn xa thì nhỏ lại, đỡ chồng chéo
    const dist = camera.position.distanceTo(controls.target), s = THREE.MathUtils.clamp(34 / dist, 0.55, 1.25);
    if (Math.abs(s - (loop.s || 0)) > 0.01) { labels.domElement.style.setProperty('--zs', s.toFixed(2)); loop.s = s; }
    renderer.autoClear = true; renderer.shadowMap.autoUpdate = true; camera.layers.set(0);
    renderer.render(scene, camera);
    if (bosses.length) {
      renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; camera.layers.set(1);
      renderer.clearDepth(); renderer.render(scene, camera); camera.layers.set(0);
    }
    labels.render(scene, camera); clearBoss(loop.s || s);
    raf = requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !raf) loop(); });
  loop();

  return {
    update(desks, stateOf, ch, gate) { update(desks, stateOf, ch, gate); if (!raf) loop(); },
    bossZone: () => clearBoss.zone || [],
    wake() { resize(); if (!raf) loop(); },
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); disposeGroup(dyn); disposeGroup(room); renderer.dispose(); controls.dispose(); host.innerHTML = ''; },
  };
}
