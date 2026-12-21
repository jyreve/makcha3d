// 대화 장면 배경 — Codex 그림(assets/scenes)이 없을 때 쓰는, 코드로 그린 일러스트
const W = 1280, H = 800;
const cache = new Map();
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ───── 붓 ─────
const P = {
  rect(g, x, y, w, h, c, r = 0) { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); },
  circ(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); },
  ell(g, x, y, rx, ry, c) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); },
  poly(g, pts, c) { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); },
  grad(g, y0, y1, a, b) { const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, a); gr.addColorStop(1, b); return gr; }
};
function sky(g, hot = true, horizon = 520) {
  g.fillStyle = P.grad(g, 0, horizon, hot ? '#7cc6f0' : '#8fd0f5', hot ? '#ffe6b8' : '#e6f6ff');
  g.fillRect(0, 0, W, horizon);
  // 해
  const sx = 1080, sy = 120;
  const sg = g.createRadialGradient(sx, sy, 20, sx, sy, hot ? 230 : 150);
  sg.addColorStop(0, 'rgba(255,255,240,1)'); sg.addColorStop(0.3, 'rgba(255,236,170,.8)'); sg.addColorStop(1, 'rgba(255,220,150,0)');
  g.fillStyle = sg; g.fillRect(0, 0, W, horizon);
  P.circ(g, sx, sy, 52, '#fffbe6');
  // 구름
  for (const [x, y, s] of [[200, 120, 1], [520, 80, 0.7], [760, 170, 0.85]]) {
    for (const [dx, dy, r] of [[0, 0, 46], [50, 8, 38], [-48, 10, 34], [20, -26, 34]]) P.circ(g, x + dx * s, y + dy * s, r * s, 'rgba(255,255,255,.92)');
  }
}
function hills(g, y, c1, c2) {
  g.fillStyle = c1; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(250, y - 120, 450, y - 40, 640, y - 70); g.bezierCurveTo(850, y - 110, 1050, y - 20, W, y - 80); g.lineTo(W, H); g.lineTo(0, H); g.fill();
  g.fillStyle = c2; g.beginPath(); g.moveTo(0, y + 40); g.bezierCurveTo(300, y - 20, 700, y + 60, W, y + 10); g.lineTo(W, H); g.lineTo(0, H); g.fill();
}
function tree(g, x, y, s = 1, c = '#6fb85a', pine = false) {
  P.rect(g, x - 9 * s, y - 70 * s, 18 * s, 72 * s, '#8b5e3c', 4);
  if (pine) {
    for (let i = 0; i < 3; i++) P.poly(g, [[x - (70 - i * 16) * s, y - (50 + i * 50) * s], [x + (70 - i * 16) * s, y - (50 + i * 50) * s], [x, y - (150 + i * 50) * s]], i % 2 ? '#4f9e62' : '#3f8f57');
  } else {
    for (const [dx, dy, r] of [[0, -120, 62], [-46, -90, 46], [48, -92, 48], [10, -160, 44]]) P.circ(g, x + dx * s, y + dy * s, r * s, c);
    P.circ(g, x - 18 * s, y - 140 * s, 18 * s, 'rgba(255,255,255,.18)');
  }
}
function house(g, x, y, w, h, wall, roof, opt = {}) {
  P.rect(g, x, y - h, w, h, wall, 6);
  P.poly(g, [[x - 24, y - h + 4], [x + w / 2, y - h - h * 0.6], [x + w + 24, y - h + 4]], roof);
  if (opt.giwa) { g.strokeStyle = 'rgba(0,0,0,.15)'; g.lineWidth = 3; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(x - 24 + i * (w + 48) / 8, y - h + 4); g.lineTo(x + w / 2, y - h - h * 0.6); g.stroke(); } }
  const ww = Math.min(70, w * 0.22);
  P.rect(g, x + w * 0.14, y - h * 0.72, ww, ww * 0.8, '#bfe6f7', 4);
  P.rect(g, x + w * 0.86 - ww, y - h * 0.72, ww, ww * 0.8, '#bfe6f7', 4);
  P.rect(g, x + w / 2 - 26, y - h * 0.55, 52, h * 0.55, opt.door || '#8b5e3c', 4);
}
function heat(g, y0) {
  for (let i = 0; i < 14; i++) {
    g.strokeStyle = 'rgba(255,200,140,.28)'; g.lineWidth = 6; g.beginPath();
    const y = y0 + i * 18, ph = i * 0.7;
    for (let x = 0; x <= W; x += 20) { const yy = y + Math.sin(x / 60 + ph) * 6; x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
    g.stroke();
  }
}
// 실내 공통: 벽·바닥·창문
function room(g, wall, floor, win = true) {
  g.fillStyle = P.grad(g, 0, 560, wall, shade(wall, -12)); g.fillRect(0, 0, W, 560);
  g.fillStyle = P.grad(g, 560, H, floor, shade(floor, -25)); g.fillRect(0, 560, W, H - 560);
  g.strokeStyle = 'rgba(0,0,0,.08)'; g.lineWidth = 3;
  for (let i = -10; i < 20; i++) { g.beginPath(); g.moveTo(W / 2 + i * 40, 560); g.lineTo(W / 2 + i * 140, H); g.stroke(); }
  P.rect(g, 0, 548, W, 16, shade(wall, -30));
  if (win) {
    P.rect(g, 860, 110, 300, 250, '#ffffff', 10);
    const wg = g.createLinearGradient(0, 124, 0, 346); wg.addColorStop(0, '#8fd0f5'); wg.addColorStop(1, '#fff0c8');
    g.fillStyle = wg; g.fillRect(874, 124, 272, 222);
    P.circ(g, 1080, 170, 26, '#fffbe6');
    tree(g, 940, 360, 0.6);
    P.rect(g, 1006, 124, 8, 222, '#ffffff'); P.rect(g, 874, 232, 272, 8, '#ffffff');
    P.rect(g, 845, 100, 40, 290, shade(wall, 25), 8); P.rect(g, 1135, 100, 40, 290, shade(wall, 25), 8);
  }
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, v + amt)));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}
function shelf(g, x, y, w, h, wood, items) {
  P.rect(g, x, y, w, h, wood, 6);
  const rows = 3, r = rng(x + y);
  for (let i = 0; i < rows; i++) {
    const yy = y + 20 + i * (h - 30) / rows;
    P.rect(g, x + 10, yy + (h - 30) / rows - 14, w - 20, 10, shade(wood, -30));
    let cx = x + 18;
    while (cx < x + w - 40) {
      const bw = 18 + r() * 26, bh = 36 + r() * 40;
      P.rect(g, cx, yy + (h - 30) / rows - 14 - bh, bw, bh, items[Math.floor(r() * items.length)], 4);
      cx += bw + 4;
    }
  }
}
function plant(g, x, y, s = 1) {
  P.rect(g, x - 34 * s, y - 60 * s, 68 * s, 60 * s, '#c9845a', 10);
  for (const [dx, dy, r] of [[0, -110, 46], [-36, -90, 34], [36, -92, 36]]) P.circ(g, x + dx * s, y + dy * s, r * s, '#5fae55');
}
function chair(g, x, y, c) { P.rect(g, x, y - 110, 70, 80, c, 12); P.rect(g, x - 6, y - 40, 82, 22, shade(c, -20), 8); P.rect(g, x + 4, y - 20, 8, 20, '#666'); P.rect(g, x + 58, y - 20, 8, 20, '#666'); }

const PAINT = {
  pharmacy(g) {
    room(g, '#dff5ec', '#e8d6b8');
    shelf(g, 70, 120, 640, 420, '#f6efe2', ['#ff8a80', '#ffd54f', '#81c784', '#64b5f6', '#ffffff', '#ce93d8']);
    P.rect(g, 560, 30, 120, 90, '#2fb36a', 16); P.rect(g, 605, 42, 30, 66, '#ffffff', 4); P.rect(g, 587, 60, 66, 30, '#ffffff', 4);
    P.rect(g, 0, 470, W, 120, '#f2f2f2', 0); P.rect(g, 0, 470, W, 18, '#3fa58c');
  },
  counsel(g) {
    room(g, '#fde7ef', '#e9d2b6');
    P.circ(g, 640, 130, 62, '#ffffff'); g.strokeStyle = '#d96b88'; g.lineWidth = 8; g.beginPath(); g.arc(640, 130, 62, 0, 7); g.stroke();
    g.lineWidth = 7; g.strokeStyle = '#444'; g.beginPath(); g.moveTo(640, 130); g.lineTo(640, 88); g.moveTo(640, 130); g.lineTo(676, 152); g.stroke();
    P.rect(g, 120, 380, 560, 150, '#f4a7bd', 40); P.rect(g, 140, 320, 520, 110, '#f7bfd0', 36); P.rect(g, 100, 400, 70, 140, '#e98aa8', 30); P.rect(g, 630, 400, 70, 140, '#e98aa8', 30);
    plant(g, 770, 560, 1.1);
  },
  healthroom(g) {
    room(g, '#e8f4ff', '#dfe7ee');
    P.rect(g, 80, 360, 460, 70, '#ffffff', 16); P.rect(g, 80, 420, 460, 30, '#9cc7ef', 6); P.rect(g, 90, 330, 120, 50, '#ffffff', 20);
    P.rect(g, 60, 40, 520, 18, '#c9d6e2'); for (let i = 0; i < 9; i++) P.rect(g, 70 + i * 56, 58, 48, 280, i % 2 ? '#f3fbff' : '#e3f2fb', 6);
    P.rect(g, 640, 150, 170, 300, '#ffffff', 10); P.rect(g, 700, 190, 50, 16, '#ff5a5a'); P.rect(g, 717, 173, 16, 50, '#ff5a5a');
    P.circ(g, 1000, 470, 70, '#cfe6f7'); P.rect(g, 990, 470, 20, 90, '#9aa3a8');
  },
  center(g) {
    room(g, '#e6ecff', '#e6dccb', false);
    P.rect(g, 0, 330, W, 230, '#c7d3f0'); P.rect(g, 0, 320, W, 20, '#4f6fb3');
    for (let i = 0; i < 4; i++) { P.rect(g, 80 + i * 300, 160, 240, 170, '#ffffff', 10); P.rect(g, 95 + i * 300, 175, 210, 140, '#dff1ff', 6); P.circ(g, 200 + i * 300, 130, 28, '#4f6fb3'); }
    for (let i = 0; i < 5; i++) chair(g, 120 + i * 220, 700, '#7f9ad8');
  },
  library(g) {
    room(g, '#fff4dc', '#d9b98c', false);
    for (let i = 0; i < 3; i++) shelf(g, 60 + i * 400, 60, 360, 480, '#a8784a', ['#e2483d', '#4fa3e0', '#ffcf3f', '#48a162', '#8e63b5', '#ff9a3c']);
    P.rect(g, 300, 600, 680, 40, '#b98552', 10);
  },
  shelter(g) {
    room(g, '#e3f7f6', '#cfe3e6');
    P.rect(g, 140, 80, 460, 130, '#ffffff', 20); P.rect(g, 170, 175, 400, 10, '#cfd8dc');
    for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgba(120,200,255,.5)'; g.lineWidth = 5; g.beginPath(); g.moveTo(190 + i * 70, 200); g.quadraticCurveTo(170 + i * 70, 280, 200 + i * 70, 340); g.stroke(); }
    for (let i = 0; i < 4; i++) chair(g, 120 + i * 180, 640, '#7fc8b8');
    g.fillStyle = 'rgba(140,210,255,.18)'; g.fillRect(0, 0, W, H);
  },
  clinic(g) {
    room(g, '#e8f3ff', '#e2e6ea');
    P.rect(g, 80, 400, 560, 40, '#b98552', 8); P.rect(g, 100, 440, 20, 150, '#8b5e3c'); P.rect(g, 600, 440, 20, 150, '#8b5e3c');
    P.rect(g, 140, 320, 170, 80, '#4a5a6a', 8); P.rect(g, 150, 330, 150, 60, '#bfe6f7', 4);
    g.strokeStyle = '#333'; g.lineWidth = 6; g.beginPath(); g.arc(460, 380, 34, 0, Math.PI); g.stroke(); P.circ(g, 494, 380, 12, '#9aa3a8');
    P.rect(g, 680, 420, 160, 26, '#cfd8dc', 6); P.rect(g, 700, 400, 40, 22, '#ffffff', 4);
  },
  fire(g) {
    sky(g); hills(g, 520, '#9cc99a', '#b6d98c');
    P.rect(g, 200, 220, 760, 360, '#ffd2c2', 8); P.poly(g, [[180, 226], [580, 120], [980, 226]], '#d8452f');
    for (let i = 0; i < 3; i++) { P.rect(g, 250 + i * 240, 320, 200, 260, '#e2483d', 6); for (let k = 0; k < 5; k++) P.rect(g, 250 + i * 240, 340 + k * 50, 200, 6, '#b83a31'); }
    P.rect(g, 0, 580, W, 220, '#8f969c');
    P.rect(g, 700, 520, 420, 140, '#e2483d', 16); P.rect(g, 980, 470, 140, 110, '#e2483d', 14); P.rect(g, 1000, 490, 100, 50, '#bfe6f7', 6);
    P.circ(g, 780, 670, 40, '#333'); P.circ(g, 1040, 670, 40, '#333'); P.rect(g, 720, 540, 240, 14, '#fff');
  },
  road(g) {
    sky(g); hills(g, 500, '#9cc99a', '#c6d98a');
    P.poly(g, [[420, 500], [860, 500], [1280, 800], [0, 800]], '#7d848b');
    for (let i = 0; i < 6; i++) { const t = i / 6; P.poly(g, [[640 - 6 - t * 10, 500 + t * 300], [640 + 6 + t * 10, 500 + t * 300], [640 + 8 + t * 14, 530 + t * 300], [640 - 8 - t * 14, 530 + t * 300]], '#fff3b0'); }
    house(g, 60, 480, 260, 160, '#ffe9d6', '#cf7955'); house(g, 960, 480, 240, 150, '#fff1c9', '#5fa38a');
    P.rect(g, 860, 560, 260, 110, '#e05a4a', 26); P.rect(g, 900, 510, 180, 70, '#e05a4a', 24); P.rect(g, 920, 522, 140, 44, '#bfe6f7', 8);
    P.circ(g, 910, 672, 30, '#333'); P.circ(g, 1070, 672, 30, '#333');
    heat(g, 460);
  },
  home(g) {
    sky(g); hills(g, 470, '#a9cf9c', '#d8c79a');
    house(g, 80, 520, 280, 180, '#ffd3b0', '#cf7955'); house(g, 460, 500, 260, 170, '#ffe0a8', '#5fa38a'); house(g, 860, 520, 300, 190, '#ffe9d6', '#b86f9a');
    P.poly(g, [[520, 800], [760, 800], [700, 520], [580, 520]], '#f7dc8a');
    heat(g, 430);
  },
  hall(g) {
    sky(g); hills(g, 480, '#a9cf9c', '#d8c79a');
    house(g, 300, 600, 680, 320, '#d9b0e8', '#4b5563', { giwa: true, door: '#8a3b3b' });
    P.rect(g, 610, 470, 60, 50, '#c9a227', 10); P.rect(g, 620, 445, 40, 40, 'rgba(0,0,0,0)'); g.strokeStyle = '#c9a227'; g.lineWidth = 10; g.beginPath(); g.arc(640, 472, 20, Math.PI, 0); g.stroke();
    P.rect(g, 0, 600, W, 200, '#e9d6ac'); heat(g, 520);
  },
  stop(g) {
    sky(g); hills(g, 500, '#a9cf9c', '#c6d98a');
    P.rect(g, 0, 580, W, 220, '#8f969c'); P.rect(g, 0, 560, W, 30, '#e9d6ac');
    P.rect(g, 300, 260, 620, 40, '#3a9b85', 10); P.rect(g, 330, 300, 16, 270, '#5c6b66'); P.rect(g, 874, 300, 16, 270, '#5c6b66');
    P.rect(g, 360, 310, 500, 200, 'rgba(220,245,255,.55)', 6); P.rect(g, 420, 470, 380, 26, '#c98b52', 8); P.rect(g, 440, 496, 12, 60, '#666'); P.rect(g, 770, 496, 12, 60, '#666');
    P.rect(g, 1010, 230, 14, 340, '#5c6b66'); P.circ(g, 1017, 220, 50, '#2aa6d6'); P.rect(g, 960, 290, 120, 150, '#ffffff', 8);
    for (let i = 0; i < 4; i++) P.rect(g, 975, 310 + i * 30, 90, 10, '#e3e8ea');
    heat(g, 520);
  },
  park(g) {
    sky(g); hills(g, 470, '#9cc99a', '#b6d98c');
    tree(g, 140, 560, 1.2); tree(g, 1120, 540, 1.1, '#5fae55'); tree(g, 900, 520, 0.8, '#9bd46a');
    P.rect(g, 420, 360, 20, 220, '#3aa0d8'); P.rect(g, 640, 360, 20, 220, '#3aa0d8'); P.rect(g, 420, 360, 240, 18, '#3aa0d8');
    g.strokeStyle = '#f2a33a'; g.lineWidth = 12; g.beginPath(); g.arc(780, 470, 60, 0, 7); g.stroke();
    P.rect(g, 0, 620, W, 180, '#c6d98a');
  },
  sns(g) {
    g.fillStyle = '#2a2f3d'; g.fillRect(0, 0, W, H);
    P.rect(g, 440, 40, 400, 720, '#111', 48); P.rect(g, 460, 90, 360, 620, '#f4f4f8', 18);
    P.rect(g, 480, 120, 320, 60, '#ff4d6d', 12); P.rect(g, 520, 220, 240, 240, '#ffe0e9', 20);
    P.rect(g, 600, 260, 80, 150, '#ffffff', 14); P.rect(g, 590, 240, 100, 40, '#ff4d6d', 10);
    P.poly(g, [[640, 500], [700, 600], [580, 600]], '#ffcf3f'); P.rect(g, 634, 530, 12, 40, '#333'); P.circ(g, 640, 584, 7, '#333');
    P.rect(g, 480, 630, 320, 50, '#3a86ff', 12);
  },
  treat(g) { PAINT.clinic(g); },
  // ── 구역 ──
  sea(g) {
    sky(g, true, 400);
    g.fillStyle = P.grad(g, 380, 470, '#3d8fb5', '#6fbfdc'); g.fillRect(0, 380, W, 90);
    P.rect(g, 0, 466, W, 8, 'rgba(255,255,255,.7)');
    g.fillStyle = P.grad(g, 470, 640, '#6f6457', '#9a8a73'); g.fillRect(0, 470, W, 170);
    const r = rng(5); for (let i = 0; i < 140; i++) P.ell(g, r() * W, 480 + r() * 150, 4 + r() * 18, 2 + r() * 4, i % 3 ? 'rgba(60,52,44,.45)' : 'rgba(170,210,225,.5)');
    for (let i = 0; i < 12; i++) { const x = r() * W, y = 520 + r() * 110; P.ell(g, x, y, 12, 8, '#d9533f'); P.circ(g, x - 5, y - 8, 3, '#222'); P.circ(g, x + 5, y - 8, 3, '#222'); }
    g.fillStyle = '#f2e2b0'; g.fillRect(0, 640, W, 160);
    P.rect(g, 900, 300, 50, 170, '#ffffff', 6); for (let i = 0; i < 3; i++) P.rect(g, 900, 310 + i * 56, 50, 26, '#e2483d'); P.poly(g, [[890, 304], [925, 262], [960, 304]], '#e2483d');
    P.rect(g, 600, 470, 50, 330, '#c89b63');
  },
  field(g) {
    sky(g); hills(g, 420, '#a9cf9c', '#c6d98a');
    g.fillStyle = '#b5683a'; g.fillRect(0, 470, W, 330);
    for (let i = 0; i < 10; i++) { const y = 480 + i * 34; P.rect(g, 0, y, W, 12, '#9a5530'); for (let x = 20 + (i % 2) * 30; x < W; x += 60) { P.ell(g, x, y + 2, 10, 7, '#f3e4c8'); P.poly(g, [[x - 4, y], [x, y - 26 - i], [x + 4, y]], '#4f9e48'); } }
    for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(240,250,255,.85)'; g.beginPath(); g.ellipse(180 + i * 330, 470, 140, 110, 0, Math.PI, 0); g.fill(); g.strokeStyle = '#b8c2c8'; g.lineWidth = 4; for (let k = -2; k <= 2; k++) { g.beginPath(); g.ellipse(180 + i * 330 + k * 50, 470, 6, 110 - Math.abs(k) * 12, 0, Math.PI, 0); g.stroke(); } }
    for (const x of [1100, 1180]) P.ell(g, x, 450, 46, 40, '#f8f8f4');
  },
  pond(g) {
    sky(g, false); hills(g, 430, '#8fc28f', '#a9cf9c');
    g.fillStyle = P.grad(g, 440, H, '#5fb4c4', '#3f98ad'); g.fillRect(0, 440, W, 360);
    const r = rng(9);
    for (let i = 0; i < 46; i++) { const x = r() * W, y = 460 + r() * 330, s = 0.6 + (y - 440) / 300; P.ell(g, x, y, 34 * s, 14 * s, '#5fae55'); if (i % 3 === 0) { P.ell(g, x, y - 18 * s, 14 * s, 18 * s, '#ff9cc0'); P.ell(g, x, y - 16 * s, 8 * s, 12 * s, '#ffd1e1'); } }
    P.poly(g, [[740, 300], [980, 300], [1080, 360], [640, 360]], '#4b5563'); for (const x of [690, 760, 960, 1030]) P.rect(g, x, 360, 14, 110, '#9c3b2e'); P.rect(g, 650, 460, 440, 20, '#c89b63');
    P.rect(g, 0, 470, 700, 20, '#c89b63');
  },
  river(g) {
    sky(g, false); hills(g, 440, '#8fc28f', '#b6d98c');
    g.fillStyle = '#cdbb8c'; g.beginPath(); g.moveTo(0, 520); g.bezierCurveTo(400, 480, 800, 600, W, 540); g.lineTo(W, 720); g.bezierCurveTo(800, 780, 400, 660, 0, 700); g.fill();
    g.fillStyle = '#5bb4cf'; g.beginPath(); g.moveTo(0, 545); g.bezierCurveTo(400, 505, 800, 625, W, 565); g.lineTo(W, 695); g.bezierCurveTo(800, 755, 400, 635, 0, 675); g.fill();
    for (let i = 0; i < 10; i++) P.rect(g, 80 + i * 120, 600 + Math.sin(i) * 40, 40, 5, 'rgba(255,255,255,.6)', 3);
    for (let i = 0; i < 12; i++) { const t = i / 11, x = 700 + t * 300, y = 640 - Math.sin(t * Math.PI) * 70 - t * 50; P.rect(g, x - 14, y - 10, 30, 24, i % 2 ? '#c89b63' : '#b98552', 3); if (i % 2 === 0) P.rect(g, x - 3, y - 50, 8, 42, '#9c6a3c'); }
    g.strokeStyle = '#9c6a3c'; g.lineWidth = 8; g.beginPath(); for (let i = 0; i <= 20; i++) { const t = i / 20, x = 700 + t * 300, y = 600 - Math.sin(t * Math.PI) * 70 - t * 50; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
    tree(g, 160, 520, 0.9); tree(g, 1160, 500, 0.8, '#9bd46a');
  },
  forest(g) {
    g.fillStyle = P.grad(g, 0, H, '#cfe8d0', '#8fbf86'); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 9; i++) tree(g, 60 + i * 150, 560 + (i % 2) * 40, 1.2 + (i % 3) * 0.2, '#5fae55', i % 3 !== 1);
    P.poly(g, [[560, 800], [760, 800], [700, 520], [610, 520]], '#d8c08e');
    for (let i = 0; i < 40; i++) P.circ(g, (i * 97) % W, 80 + (i * 53) % 400, 3, 'rgba(255,255,220,.7)');
    for (const x of [900, 940]) P.rect(g, x, 300, 12, 260, '#8b5e3c'); P.rect(g, 880, 290, 90, 14, '#c89b63');
  },
  west(g) {
    sky(g); hills(g, 470, '#a9cf9c', '#d8d38a');
    const r = rng(11); for (let i = 0; i < 80; i++) P.circ(g, r() * W, 520 + r() * 260, 5 + r() * 6, ['#ffd34d', '#ff8fb1', '#ffffff'][i % 3]);
    house(g, 860, 520, 260, 160, '#f6ecd6', '#55606e', { giwa: true });
    P.poly(g, [[380, 800], [620, 800], [560, 500], [500, 500]], '#e3cf9c');
    P.rect(g, 200, 380, 10, 160, '#8b5e3c'); P.rect(g, 140, 360, 130, 70, '#ffffff', 8); P.rect(g, 150, 375, 110, 10, '#4a85b8'); P.rect(g, 150, 395, 80, 8, '#cfd8dc');
  }
};
export const PAINTED = Object.keys(PAINT);
export function paintedScene(id) {
  if (!PAINT[id]) return null;
  if (cache.has(id)) return cache.get(id);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  try { PAINT[id](g); } catch (e) { console.warn(e); return null; }
  // 부드러운 비네트
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.18)');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  const url = c.toDataURL('image/jpeg', 0.86);
  cache.set(id, url);
  return url;
}
