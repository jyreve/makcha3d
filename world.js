// 막차가 떠나기 전에 3D — 넓은 바깥 풍경 (무안 테마: 갯벌 바닷가 · 연꽃 방죽 · 황토 양파밭 · 개울 · 솔숲)
// 많은 물체는 InstancedMesh로 한 번에 그려서 태블릿에서도 가볍게 돌아가요.
import * as THREE from './vendor/three.module.min.js';
import * as R from './rules.js';

// ───────── 도우미 ─────────
function rng(seed) { // 항상 같은 배치가 나오도록 고정된 난수
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const mats = new Map();
export function flat(color, o = {}) { // 각진 로우폴리 재질
  const k = color + JSON.stringify(o);
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: o.roughness ?? 0.85, metalness: 0, transparent: !!o.opacity, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide, emissive: o.emissive ?? 0, emissiveIntensity: o.ei ?? 0 }));
  return mats.get(k);
}
function shadow(o, cast = true) { o.traverse(c => { if (c.isMesh) { c.castShadow = cast; c.receiveShadow = true; } }); return o; }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
// list: [{x,y,z,s,sy,ry,rx}] → InstancedMesh
function inst(geo, mat, list, cast = false) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  list.forEach((t, i) => {
    _e.set(t.rx || 0, t.ry || 0, t.rz || 0); _q.setFromEuler(_e);
    _s.set(t.s * (t.sx || 1), t.s * (t.sy || 1), t.s * (t.sz || 1));
    _p.set(t.x, t.y || 0, t.z);
    _m.compose(_p, _q, _s); m.setMatrixAt(i, _m);
  });
  m.count = list.length;
  m.castShadow = cast; m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
}
function label(makeLabel, text, x, y, z, o = {}) {
  const l = makeLabel(text, { size: 52, scale: 0.05, bg: 'rgba(255,255,255,0.92)', border: o.border || '#ffffff', ...o });
  l.position.set(x, y, z); return l;
}

// 사람이 다니는 곳·건물 근처에는 나무를 심지 않아요
function busy(x, z, pad = 4) {
  for (const b of R.BUILDINGS) if (Math.abs(x - b.x) < b.w / 2 + pad + 2 && Math.abs(z - b.z) < b.d / 2 + pad + 2) return true;
  for (const r of [...R.ROADS, ...R.WALKS]) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
      const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
      if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < r.w / 2 + pad) return true;
    }
  }
  for (const p of Object.values(R.PLACES)) if (Math.hypot(x - p.x, z - p.z) < Math.max(5, p.r + 3)) return true;
  if (x > R.PLATEAU.x0 - 3 && x < R.PLATEAU.x1 + 3 && z > R.PLATEAU.z0 - 3 && z < R.PLATEAU.z1 + 3) return true;
  if (Math.abs(x - R.STAIRS.x0) < 10 && Math.abs(z) < 8) return true;
  return false;
}
function wet(x, z, pad = 2) {
  if (z < R.SEA_Z + pad) return true;
  if (z < R.BEACH.z1 && z > R.MUD.z0 - 1) return true;
  const a = (x - R.POND.cx) / (R.POND.rx + pad), b = (z - R.POND.cz) / (R.POND.rz + pad);
  if (a * a + b * b < 1) return true;
  if (Math.abs(z - R.riverZ(x)) < R.RIVER_HALF + pad) return true;
  return false;
}
function inField(x, z, pad = 2) {
  for (const f of R.FIELDS) if (x > f.x0 - pad && x < f.x1 + pad && z > f.z0 - pad && z < f.z1 + pad) return true;
  for (const g of R.GREENHOUSES) if (Math.abs(x - g.x) < g.w / 2 + pad && Math.abs(z - g.z) < g.d / 2 + pad) return true;
  return false;
}
// 솔숲 산책로(구불구불한 길)
export const TRAIL = [[-150, 120], [-110, 104], [-70, 112], [-40, 92], [-40, 80], [-10, 96], [28, 86], [28, 80], [60, 104], [110, 92], [110, 80], [150, 112]];
function nearTrail(x, z, pad = 4) {
  for (let i = 0; i < TRAIL.length - 1; i++) {
    const [ax, az] = TRAIL[i], [bx, bz] = TRAIL[i + 1];
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
    if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < pad) return true;
  }
  return false;
}

// ───────── 바닥 그림(지도 겸용) ─────────
const PX = 6; // 1m = 6px
let groundCanvas = null;
export function groundMap() { return groundCanvas; }
function paintGround() {
  const W = R.WORLD, w = Math.round((W.maxX - W.minX) * PX), h = Math.round((W.maxZ - W.minZ) * PX);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const X = x => (x - W.minX) * PX, Z = z => (z - W.minZ) * PX;
  const r = rng(7);
  // 풀밭(얼룩덜룩)
  g.fillStyle = '#a8d26b'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    const x = r() * w, y = r() * h, rad = 8 + r() * 46;
    g.fillStyle = ['rgba(150,200,90,.35)', 'rgba(190,225,120,.35)', 'rgba(130,185,85,.3)', 'rgba(215,225,130,.25)'][i % 4];
    g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
  }
  // 가운데 마을은 폭염으로 살짝 마른 빛
  const core = g.createRadialGradient(X(0), Z(0), 30 * PX, X(0), Z(0), 95 * PX);
  core.addColorStop(0, 'rgba(226,214,130,.55)'); core.addColorStop(1, 'rgba(226,214,130,0)');
  g.fillStyle = core; g.fillRect(0, 0, w, h);
  // 바다 쪽: 모래 → 갯벌 → 바다
  g.fillStyle = '#f2e2b0'; g.fillRect(0, 0, w, Z(R.BEACH.z1 + 2));
  const mud = g.createLinearGradient(0, Z(R.MUD.z0), 0, Z(R.MUD.z1));
  mud.addColorStop(0, '#6f6457'); mud.addColorStop(1, '#9a8a73');
  g.fillStyle = mud; g.fillRect(0, Z(R.MUD.z0), w, Z(R.MUD.z1) - Z(R.MUD.z0) + 1);
  for (let i = 0; i < 900; i++) { // 갯벌 물웅덩이·구멍
    const x = r() * w, y = Z(R.MUD.z0) + r() * (Z(R.MUD.z1) - Z(R.MUD.z0));
    g.fillStyle = i % 3 ? 'rgba(60,52,44,.5)' : 'rgba(170,200,210,.35)';
    g.beginPath(); g.ellipse(x, y, i % 3 ? 2 : 10 + r() * 20, i % 3 ? 2 : 3 + r() * 5, 0, 0, 7); g.fill();
  }
  g.fillStyle = '#3d8fb5'; g.fillRect(0, 0, w, Z(R.SEA_Z));
  // 방죽(물가 진흙 테두리)
  g.fillStyle = '#c9b98a';
  g.beginPath(); g.ellipse(X(R.POND.cx), Z(R.POND.cz), (R.POND.rx + 3) * PX, (R.POND.rz + 3) * PX, 0, 0, 7); g.fill();
  g.fillStyle = '#4d9fb0';
  g.beginPath(); g.ellipse(X(R.POND.cx), Z(R.POND.cz), R.POND.rx * PX, R.POND.rz * PX, 0, 0, 7); g.fill();
  // 개울
  g.lineCap = 'round';
  for (const [wid, col] of [[(R.RIVER_HALF + 2.5) * 2, '#cdbb8c'], [R.RIVER_HALF * 2, '#5bb4cf']]) {
    g.strokeStyle = col; g.lineWidth = wid * PX; g.beginPath();
    for (let x = W.minX - 4; x <= W.maxX + 4; x += 3) { const z = R.riverZ(x); x === W.minX - 4 ? g.moveTo(X(x), Z(z)) : g.lineTo(X(x), Z(z)); }
    g.stroke();
  }
  // 솔숲(짙은 녹색 바닥) + 흙길
  const fz = g.createLinearGradient(0, Z(R.FOREST_Z - 4), 0, Z(R.FOREST_Z + 10));
  fz.addColorStop(0, 'rgba(90,150,80,0)'); fz.addColorStop(1, 'rgba(90,150,80,.55)');
  g.fillStyle = fz; g.fillRect(0, Z(R.FOREST_Z - 4), w, h);
  g.strokeStyle = '#d8c08e'; g.lineWidth = 4 * PX; g.lineJoin = 'round'; g.beginPath();
  TRAIL.forEach(([x, z], i) => i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))); g.stroke();
  // 황토밭(고랑 줄무늬)
  for (const f of R.FIELDS) {
    g.fillStyle = '#b5683a'; g.fillRect(X(f.x0), Z(f.z0), (f.x1 - f.x0) * PX, (f.z1 - f.z0) * PX);
    g.fillStyle = '#9a5530';
    for (let z = f.z0 + 1; z < f.z1; z += 2.5) g.fillRect(X(f.x0), Z(z), (f.x1 - f.x0) * PX, 0.9 * PX);
  }
  for (const gh of R.GREENHOUSES) { g.fillStyle = '#c9a77a'; g.fillRect(X(gh.x - gh.w / 2 - 1), Z(gh.z - gh.d / 2 - 1), (gh.w + 2) * PX, (gh.d + 2) * PX); }
  // 들판길(서쪽) 꽃밭
  for (let i = 0; i < 260; i++) {
    const x = -165 + r() * 70, z = 2 + r() * 50;
    g.fillStyle = ['rgba(255,214,90,.55)', 'rgba(255,170,190,.5)', 'rgba(255,255,255,.5)'][i % 3];
    g.beginPath(); g.arc(X(x), Z(z), 4 + r() * 10, 0, 7); g.fill();
  }
  // 바닷가로 가는 흙길
  g.strokeStyle = '#e3cf9c'; g.lineWidth = 4 * PX; g.beginPath(); g.moveTo(X(40), Z(-46)); g.lineTo(X(40), Z(-84)); g.stroke();
  g.beginPath(); g.moveTo(X(-60), Z(7)); g.lineTo(X(-100), Z(-28)); g.stroke();
  g.beginPath(); g.moveTo(X(-160), Z(-30)); g.lineTo(X(-166), Z(7)); g.stroke();
  g.beginPath(); g.moveTo(X(66), Z(-10)); g.lineTo(X(100), Z(-10)); g.stroke();
  g.beginPath(); g.moveTo(X(66), Z(7)); g.lineTo(X(166), Z(7)); g.stroke();
  g.beginPath(); g.moveTo(X(130), Z(31)); g.lineTo(X(130), Z(37)); g.stroke();
  groundCanvas = c;
  return c;
}

// ───────── 물 (물결이 흘러요) ─────────
let waterTex = null;
function waterTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
  const r = rng(3);
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = `rgba(255,255,255,${0.25 + r() * 0.4})`; g.lineWidth = 1.5 + r() * 2;
    const x = r() * 256, y = r() * 256, L = 14 + r() * 30;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + L / 2, y - 4, x + L, y); g.stroke();
  }
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = '#d8f0f8'; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function waterMat(color, rep) {
  const t = waterTex.clone(); t.needsUpdate = true; t.repeat.set(rep[0], rep[1]);
  const m = new THREE.MeshStandardMaterial({ color, map: t, roughness: 0.25, metalness: 0.05, transparent: true, opacity: 0.88 });
  anim.push(dt => { t.offset.x += dt * 0.012; t.offset.y += dt * 0.006; });
  return m;
}

// ───────── 움직이는 것들 ─────────
let anim = [];
export function tickWorld(dt) { for (const f of anim) f(dt); }

// ───────── 소품 ─────────
const GEO = {
  trunk: new THREE.CylinderGeometry(0.28, 0.42, 2.4, 6).translate(0, 1.2, 0),
  ball: new THREE.IcosahedronGeometry(1, 0),
  cone: new THREE.ConeGeometry(1, 1, 7),
  bush: new THREE.DodecahedronGeometry(1, 0),
  rock: new THREE.DodecahedronGeometry(1, 0),
  tuft: new THREE.ConeGeometry(0.18, 0.9, 4).translate(0, 0.45, 0),
  petal: new THREE.IcosahedronGeometry(0.32, 0),
  stem: new THREE.CylinderGeometry(0.04, 0.04, 0.7, 4).translate(0, 0.35, 0)
};
// 나무 심기 목록 → 종류별 InstancedMesh
function forestMeshes(list) {
  const g = new THREE.Group();
  const trunks = [], round = [[], [], []], pines = [[], []], bushes = [];
  for (const t of list) {
    if (t.kind === 'bush') { bushes.push({ x: t.x, y: 0.7 * t.s, z: t.z, s: 1.3 * t.s, sy: 0.8, ry: t.ry }); continue; }
    trunks.push({ x: t.x, z: t.z, s: t.s, ry: t.ry });
    if (t.kind === 'pine') {
      const k = t.c % 2;
      pines[k].push({ x: t.x, y: 2.6 * t.s, z: t.z, s: 2.6 * t.s, sy: 1.6, ry: t.ry });
      pines[k].push({ x: t.x, y: 4.3 * t.s, z: t.z, s: 2.0 * t.s, sy: 1.5, ry: t.ry + 0.5 });
      pines[k].push({ x: t.x, y: 5.8 * t.s, z: t.z, s: 1.3 * t.s, sy: 1.5, ry: t.ry + 1 });
    } else {
      const k = t.c % 3;
      round[k].push({ x: t.x, y: 3.5 * t.s, z: t.z, s: 2.2 * t.s, sy: 0.95, ry: t.ry });
      round[k].push({ x: t.x + 1.1 * t.s, y: 4.3 * t.s, z: t.z + 0.4 * t.s, s: 1.5 * t.s, ry: t.ry + 1 });
      round[k].push({ x: t.x - 0.9 * t.s, y: 3.1 * t.s, z: t.z - 0.5 * t.s, s: 1.4 * t.s, ry: t.ry + 2 });
    }
  }
  g.add(inst(GEO.trunk, flat(0x8b5e3c), trunks, true));
  [0x7cc35e, 0x9bd46a, 0x5fae55].forEach((c, i) => g.add(inst(GEO.ball, flat(c), round[i], true)));
  [0x3f8f57, 0x4f9e62].forEach((c, i) => g.add(inst(GEO.cone, flat(c), pines[i], true)));
  g.add(inst(GEO.bush, flat(0x6fb85a), bushes, true));
  // 감나무·사과나무 열매
  const fruit = [];
  list.forEach((t, i) => { if (t.kind === 'round' && i % 4 === 0) for (let k = 0; k < 7; k++) { const a = k * 0.9 + i; fruit.push({ x: t.x + Math.cos(a) * 1.9 * t.s, y: (3.2 + (k % 3) * 0.6) * t.s, z: t.z + Math.sin(a) * 1.9 * t.s, s: 0.26 * t.s }); } });
  g.add(inst(new THREE.IcosahedronGeometry(1, 0), flat(0xff8a2a, { emissive: 0xff6a00, ei: 0.15 }), fruit));
  return g;
}

function lamp(x, z, y = 0) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 3.6, 6), flat(0x3d4a45));
  post.position.y = 1.8; g.add(post);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.7, 0.6), flat(0xfff3c4, { emissive: 0xffe08a, ei: 0.6 }));
  head.position.y = 3.8; g.add(head);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.4, 4), flat(0x3d4a45));
  cap.position.y = 4.35; cap.rotation.y = Math.PI / 4; g.add(cap);
  g.position.set(x, y, z);
  return shadow(g);
}
function fenceLine(x0, z0, x1, z1, color = 0xc9a26b) {
  const g = new THREE.Group();
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 2.5));
  const posts = [];
  for (let i = 0; i <= n; i++) posts.push({ x: x0 + (x1 - x0) * i / n, y: 0.55, z: z0 + (z1 - z0) * i / n, s: 1 });
  g.add(inst(new THREE.BoxGeometry(0.22, 1.1, 0.22), flat(color), posts, true));
  for (const yy of [0.45, 0.9]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, L), flat(color));
    rail.position.set((x0 + x1) / 2, yy, (z0 + z1) / 2); rail.rotation.y = Math.atan2(x1 - x0, z1 - z0); g.add(rail);
  }
  return shadow(g);
}
// 한옥 느낌 정자
function pavilion(x, z, s = 1) {
  const g = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.2, 0.6, 8), flat(0xc89b63));
  deck.position.y = 0.3; g.add(deck);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + Math.PI / 8;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 4, 6), flat(0x9c3b2e));
    p.position.set(Math.cos(a) * 4.6, 2.6, Math.sin(a) * 4.6); g.add(p);
  }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.1, 0.5, 8), flat(0x2f7a6a));
  beam.position.y = 4.7; g.add(beam);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(7.4, 3, 8), flat(0x4b5563));
  roof.position.y = 6.4; roof.rotation.y = Math.PI / 8; g.add(roof);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 4), flat(0x4b5563));
  top.position.y = 8; g.add(top);
  g.position.set(x, 0, z); g.scale.setScalar(s);
  return shadow(g);
}
function boat(x, z, ry, color) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3, 1.2, 8), flat(color));
  hull.position.y = 0.4; g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.5, 3, 4), flat(color));
  bow.rotation.x = Math.PI / 2; bow.rotation.y = Math.PI / 4; bow.position.set(0, 0.4, 5.4); bow.scale.set(1, 1, 0.55); g.add(bow);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 2.4), flat(0xffffff));
  cab.position.set(0, 1.6, -1); g.add(cab);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4, 5), flat(0x666666));
  mast.position.set(0, 3, 1.5); g.add(mast);
  g.position.set(x, 0.1, z); g.rotation.y = ry;
  const t0 = x;
  anim.push(dt => { g.userData.t = (g.userData.t || t0) + dt; g.position.y = 0.1 + Math.sin(g.userData.t * 1.3) * 0.15; g.rotation.z = Math.sin(g.userData.t) * 0.04; });
  return shadow(g);
}
function lighthouse(x, z) {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(1.5 - i * 0.12, 1.62 - i * 0.12, 2.4, 10), flat(i % 2 ? 0xffffff : 0xe2483d));
    seg.position.y = 1.2 + i * 2.4; g.add(seg);
  }
  const lampRoom = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.4, 10), flat(0xfff6c8, { emissive: 0xfff0a0, ei: 0.8 }));
  lampRoom.position.y = 12.7; g.add(lampRoom);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.6, 10), flat(0xe2483d));
  cap.position.y = 14.2; g.add(cap);
  g.position.set(x, 0, z);
  return shadow(g);
}
function greenhouse(gh) {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(gh.w / 2, gh.w / 2, gh.d, 14, 1, true, -Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: 0xf4fbff, transparent: true, opacity: 0.72, roughness: 0.3, side: THREE.DoubleSide }));
  shell.rotation.x = Math.PI / 2; shell.rotation.y = Math.PI / 2;
  shell.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  g.add(shell);
  const ribs = [];
  for (let i = 0; i <= 5; i++) ribs.push({ x: 0, y: 0, z: -gh.d / 2 + gh.d * i / 5, s: 1 });
  g.add(inst(new THREE.TorusGeometry(gh.w / 2, 0.08, 4, 14, Math.PI), flat(0xb8c2c8), ribs));
  const inside = [];
  for (let i = 0; i < 18; i++) inside.push({ x: (i % 2 ? 1.4 : -1.4), y: 0.5, z: -gh.d / 2 + 1.5 + Math.floor(i / 2) * 2, s: 0.55 });
  g.add(inst(GEO.bush, flat(0x58a84a), inside));
  g.position.set(gh.x, 0, gh.z);
  return shadow(g);
}
function farmhouse(x, z, ry = 0) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(10, 4, 7), flat(0xf6ecd6));
  body.position.y = 2; g.add(body);
  for (const sx of [-4.6, 4.6]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4, 7.2), flat(0x8b5e3c)); p.position.set(sx, 2, 0); g.add(p); }
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 6.2, 3, 4, 1), flat(0x55606e));
  roof.rotation.y = Math.PI / 4; roof.scale.set(1.6, 1, 1.15); roof.position.y = 5.4; g.add(roof);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.6, 0.2), flat(0x8b5e3c));
  door.position.set(0, 1.3, 3.55); g.add(door);
  g.position.set(x, 0, z); g.rotation.y = ry;
  return shadow(g);
}
function scarecrow(x, z) {
  const g = new THREE.Group();
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.2, 5), flat(0x8b5e3c)); p.position.y = 1.6; g.add(p);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 5), flat(0x8b5e3c)); arm.rotation.z = Math.PI / 2; arm.position.y = 2.4; g.add(arm);
  const shirt = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 0.5), flat(0x4f86c6)); shirt.position.y = 2.1; g.add(shirt);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 7, 5), flat(0xf1d6a0)); head.position.y = 3.1; g.add(head);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.6, 8), flat(0xe8c56a)); hat.position.y = 3.6; g.add(hat);
  g.position.set(x, 0, z);
  return shadow(g);
}
function bridge(bx) {
  const g = new THREE.Group();
  const z = R.riverZ(bx), L = R.RIVER_HALF * 2 + 6;
  const n = 9, planks = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), zz = z - L / 2 + L * t, yy = 0.3 + Math.sin(t * Math.PI) * 1.1;
    planks.push({ x: bx, y: yy, z: zz, s: 1, rx: Math.cos(t * Math.PI) * -0.18 });
  }
  g.add(inst(new THREE.BoxGeometry(6, 0.35, L / n + 0.15), flat(0xb98552), planks, true));
  for (const sx of [-3, 3]) {
    const posts = planks.filter((_, i) => i % 2 === 0).map(p => ({ x: bx + sx, y: p.y + 0.6, z: p.z, s: 1 }));
    g.add(inst(new THREE.BoxGeometry(0.25, 1.2, 0.25), flat(0x9c6a3c), posts, true));
    for (let i = 0; i < posts.length - 1; i++) {
      const a = posts[i], b = posts[i + 1];
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, Math.hypot(b.z - a.z, b.y - a.y)), flat(0x9c6a3c));
      rail.position.set(bx + sx, (a.y + b.y) / 2 + 0.55, (a.z + b.z) / 2); rail.rotation.x = -Math.atan2(b.y - a.y, b.z - a.z); g.add(rail);
    }
  }
  return g;
}
function deck(x0, z0, x1, z1, y = 0.35) {
  const g = new THREE.Group();
  const w = x1 - x0, d = z1 - z0;
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), flat(0xc89b63));
  top.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); g.add(top);
  const posts = [];
  const along = w > d;
  const L = along ? w : d, n = Math.round(L / 4);
  for (let i = 0; i <= n; i++) for (const side of [0, 1]) {
    const px = along ? x0 + w * i / n : (side ? x1 : x0), pz = along ? (side ? z1 : z0) : z0 + d * i / n;
    posts.push({ x: px, y: y - 0.6, z: pz, s: 1 });
  }
  g.add(inst(new THREE.CylinderGeometry(0.18, 0.18, 1.6, 5), flat(0x8b5e3c), posts));
  const rails = posts.map(p => ({ ...p, y: y + 0.7 }));
  g.add(inst(new THREE.BoxGeometry(0.2, 0.9, 0.2), flat(0x9c6a3c), rails));
  return shadow(g);
}
function cloud(x, y, z, s) {
  const g = new THREE.Group();
  const m = flat(0xffffff, { roughness: 1 });
  for (const [dx, dy, dz, r] of [[0, 0, 0, 4], [4, -0.6, 0.5, 3], [-4, -0.8, 0, 3.2], [1.5, 1.8, 0, 2.8], [-1.8, 1.2, 1, 2.4]]) {
    const b = new THREE.Mesh(GEO.ball, m); b.scale.set(r, r * 0.75, r); b.position.set(dx, dy, dz); g.add(b);
  }
  g.position.set(x, y, z); g.scale.setScalar(s);
  anim.push(dt => { g.position.x += dt * 1.2; if (g.position.x > 330) g.position.x = -330; });
  return g;
}

// ───────── 전체 풍경 만들기 ─────────
export function buildWorld(makeLabel) {
  anim = [];
  if (!waterTex) waterTex = waterTexture();
  const g = new THREE.Group();
  const W = R.WORLD;
  const r = rng(42);

  // 바닥(그림 한 장)
  const gc = paintGround();
  const gt = new THREE.CanvasTexture(gc);
  gt.colorSpace = THREE.SRGBColorSpace; gt.anisotropy = 8;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(W.maxX - W.minX, W.maxZ - W.minZ), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set((W.minX + W.maxX) / 2, 0, (W.minZ + W.maxZ) / 2);
  ground.receiveShadow = true;
  g.add(ground);
  // 지도 밖 바닥(멀리까지 이어지는 풀밭)
  const outer = new THREE.Mesh(new THREE.RingGeometry(150, 900, 48), flat(0x9fcb66, { roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.3; outer.receiveShadow = true;
  // 지도 사각형 바깥만 보이도록 사각 구멍 대신: 지도 바닥이 위에 덮음
  g.add(outer);

  // ── 바다 · 갯벌 ──
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1800, 700), waterMat(0x47a7d6, [60, 24]));
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0.18, R.SEA_Z - 350); g.add(sea);
  const shore = new THREE.Mesh(new THREE.PlaneGeometry(1800, 3), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
  shore.rotation.x = -Math.PI / 2; shore.position.set(0, 0.2, R.SEA_Z + 0.5); g.add(shore);
  anim.push(dt => { shore.userData.t = (shore.userData.t || 0) + dt; shore.position.z = R.SEA_Z + 0.5 + Math.sin(shore.userData.t * 0.8) * 1.2; shore.material.opacity = 0.35 + 0.25 * Math.sin(shore.userData.t * 0.8 + 1); });
  g.add(deck(R.PIER.x0, R.PIER.z0, R.PIER.x1, R.PIER.z1, 0.55));
  g.add(lighthouse(40, -139));
  g.add(boat(15, -132, 0.4, 0x4f86c6));
  g.add(boat(70, -128, -0.7, 0xe2483d));
  g.add(boat(-40, -150, 1.2, 0x2f9e6e));
  // 칠게(빨간 작은 게)
  const crabs = [];
  for (let i = 0; i < 160; i++) crabs.push({ x: W.minX + r() * (W.maxX - W.minX), y: 0.15, z: R.MUD.z0 + 1 + r() * (R.MUD.z1 - R.MUD.z0 - 2), s: 0.35, sy: 0.4, ry: r() * 6 });
  const crabMesh = inst(new THREE.SphereGeometry(1, 6, 4), flat(0xd9533f), crabs);
  g.add(crabMesh);
  // 모래사장 파라솔
  for (const [x, z, c] of [[-20, -88, 0xff7468], [-8, -86, 0xffcf3f], [72, -88, 0x4fa3e0], [90, -86, 0xff7468]]) {
    const pg = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.6, 5), flat(0xffffff)); pole.position.y = 1.8; pg.add(pole);
    const top = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.1, 8), flat(c)); top.position.y = 3.6; pg.add(top);
    pg.position.set(x, 0, z); g.add(shadow(pg));
  }
  // 방풍림(해송) 사이 길
  const trees = [];
  for (let i = 0; i < 70; i++) {
    const x = W.minX + 4 + r() * (W.maxX - W.minX - 8), z = -50 - r() * 27;
    if (Math.abs(x - 40) < 5 || busy(x, z, 2) || inPondArea(x, z) || inField(x, z)) continue;
    trees.push({ kind: 'pine', x, z, s: 0.9 + r() * 0.5, ry: r() * 6, c: i });
  }

  // ── 연꽃 방죽 ──
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 48), waterMat(0x58aebc, [8, 8]));
  pond.rotation.x = -Math.PI / 2; pond.scale.set(R.POND.rx, R.POND.rz, 1); pond.position.set(R.POND.cx, 0.16, R.POND.cz); g.add(pond);
  const pads = [], blooms = [], buds = [];
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.93;
    const x = R.POND.cx + Math.cos(a) * d * R.POND.rx, z = R.POND.cz + Math.sin(a) * d * R.POND.rz;
    if (R.onBoardwalk(x, z) || Math.abs(z - R.POND.cz) < 3.2) continue;
    pads.push({ x, y: 0.24, z, s: 0.8 + r() * 0.9, sy: 0.08, ry: r() * 6 });
    if (i % 4 === 0) blooms.push({ x: x + 0.3, y: 0.9, z, s: 0.55 + r() * 0.2, sy: 0.8, ry: r() * 6 });
    else if (i % 7 === 0) buds.push({ x: x - 0.3, y: 0.9, z, s: 0.35, sy: 1.4 });
  }
  g.add(inst(new THREE.CylinderGeometry(1, 1, 1, 9), flat(0x5fae55), pads));
  g.add(inst(new THREE.IcosahedronGeometry(1, 0), flat(0xff9cc0, { emissive: 0xff7aa8, ei: 0.12 }), blooms, true));
  g.add(inst(new THREE.ConeGeometry(1, 1, 6), flat(0xf7b6cf), buds));
  g.add(deck(R.BOARDWALK.x0, R.BOARDWALK.z0, R.BOARDWALK.x1, R.BOARDWALK.z1));
  g.add(pavilion(R.PAVILION.x, R.PAVILION.z));
  const reeds = [];
  for (let i = 0; i < 220; i++) {
    const a = r() * Math.PI * 2;
    const x = R.POND.cx + Math.cos(a) * (R.POND.rx + 1 + r() * 2.5), z = R.POND.cz + Math.sin(a) * (R.POND.rz + 1 + r() * 2.5);
    if (Math.abs(z - R.POND.cz) < 4) continue;
    reeds.push({ x, z, s: 1 + r() * 0.8, sy: 1.8, ry: r() * 6, rx: (r() - 0.5) * 0.3 });
  }
  g.add(inst(GEO.tuft, flat(0x9bbf5a), reeds));
  for (let i = 0; i < 40; i++) {
    const a = r() * Math.PI * 2;
    const x = R.POND.cx + Math.cos(a) * (R.POND.rx + 8 + r() * 10), z = R.POND.cz + Math.sin(a) * (R.POND.rz + 8 + r() * 10);
    if (busy(x, z, 2) || x < W.minX + 3 || Math.abs(z - R.POND.cz) < 4 || z < -76) continue;
    trees.push({ kind: i % 3 ? 'round' : 'bush', x, z, s: 0.8 + r() * 0.5, ry: r() * 6, c: i });
  }

  // ── 황토 양파밭 · 비닐하우스 ──
  const onions = [], onionTops = [];
  for (const f of R.FIELDS) {
    for (let z = f.z0 + 2.2; z < f.z1; z += 2.5) for (let x = f.x0 + 1.2; x < f.x1 - 1; x += 1.6) {
      if (Math.abs(z - 7) < 4) continue; // 도로
      onions.push({ x: x + (r() - 0.5) * 0.3, y: 0.18, z, s: 0.36, sy: 0.7 });
      onionTops.push({ x: x + (r() - 0.5) * 0.3, z, s: 1, sy: 0.9 + r() * 0.5, ry: r() * 6, rx: (r() - 0.5) * 0.4 });
    }
  }
  g.add(inst(new THREE.SphereGeometry(1, 6, 4), flat(0xf3e4c8), onions));
  g.add(inst(GEO.tuft, flat(0x4f9e48), onionTops));
  for (const gh of R.GREENHOUSES) g.add(greenhouse(gh));
  g.add(farmhouse(160, -20, -Math.PI / 2));
  g.add(scarecrow(128, -22));
  g.add(scarecrow(142, 22));
  // 하얀 곤포 사일리지(마시멜로)
  const bales = [];
  for (const [x, z] of [[103, 44], [107, 45], [105, 49], [150, 44], [154, 48], [158, 44]]) bales.push({ x, y: 1.1, z, s: 1.1, sy: 1, rz: Math.PI / 2, ry: r() });
  g.add(inst(new THREE.CylinderGeometry(1, 1, 1.8, 10), flat(0xf8f8f4), bales, true));
  // 밭 울타리
  g.add(fenceLine(97, -46, 97, 3)); g.add(fenceLine(97, 11, 97, 33));

  // ── 개울 ──
  const pts = [];
  for (let x = W.minX - 30; x <= W.maxX + 30; x += 4) pts.push(x);
  const geo = new THREE.BufferGeometry();
  const pos = [], uv = [], idx = [];
  pts.forEach((x, i) => {
    const z = R.riverZ(x);
    pos.push(x, 0.15, z - R.RIVER_HALF - 0.4, x, 0.15, z + R.RIVER_HALF + 0.4);
    uv.push(x / 12, 0, x / 12, 1);
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const river = new THREE.Mesh(geo, waterMat(0x4fb3d6, [1, 1]));
  river.receiveShadow = true; g.add(river);
  for (const bx of R.BRIDGES) g.add(bridge(bx));
  const stones = [];
  for (let i = 0; i < 120; i++) {
    const x = W.minX + r() * (W.maxX - W.minX), side = r() < 0.5 ? -1 : 1;
    if (R.BRIDGES.some(b => Math.abs(x - b) < 5)) continue;
    stones.push({ x, y: 0.2, z: R.riverZ(x) + side * (R.RIVER_HALF + 0.8 + r() * 2), s: 0.4 + r() * 0.8, sy: 0.6, ry: r() * 6 });
  }
  g.add(inst(GEO.rock, flat(0xb7b2a6), stones, true));
  const riverReeds = [];
  for (let i = 0; i < 260; i++) {
    const x = W.minX + r() * (W.maxX - W.minX), side = r() < 0.5 ? -1 : 1;
    if (R.BRIDGES.some(b => Math.abs(x - b) < 5)) continue;
    riverReeds.push({ x, z: R.riverZ(x) + side * (R.RIVER_HALF + 0.5 + r() * 3), s: 1 + r(), sy: 1.6, ry: r() * 6, rx: (r() - 0.5) * 0.3 });
  }
  g.add(inst(GEO.tuft, flat(0x86b85a), riverReeds));

  // ── 솔숲 산책로 ──
  for (let i = 0; i < 240; i++) {
    const x = W.minX + 2 + r() * (W.maxX - W.minX - 4), z = R.FOREST_Z + 2 + r() * (W.maxZ - R.FOREST_Z);
    if (nearTrail(x, z, 4.5)) continue;
    if (Math.hypot(x - 60, z - 112) < 10 || Math.hypot(x + 70, z - 120) < 9) continue;
    trees.push({ kind: r() < 0.62 ? 'pine' : (r() < 0.8 ? 'round' : 'bush'), x, z, s: 0.85 + r() * 0.6, ry: r() * 6, c: i });
  }
  for (let i = 2; i < TRAIL.length; i += 3) { const [x, z] = TRAIL[i]; g.add(lamp(x + 3, z + 2)); }
  // 전망대
  const tower = new THREE.Group();
  for (const [sx, sz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 9, 6), flat(0x8b5e3c)); leg.position.set(sx, 4.5, sz); tower.add(leg); }
  const plat = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 6), flat(0xc89b63)); plat.position.y = 9; tower.add(plat);
  const troof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.4, 4), flat(0x2f7a6a)); troof.position.y = 12.6; troof.rotation.y = Math.PI / 4; tower.add(troof);
  for (const [sx, sz] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.6, 5), flat(0x8b5e3c)); p.position.set(sx, 10.4, sz); tower.add(p); }
  tower.position.set(60, 0, 112); g.add(shadow(tower));
  // 모닥불 쉼터
  const camp = new THREE.Group();
  const fire = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.6, 6), flat(0xff9a3c, { emissive: 0xff7a1a, ei: 0.9 }));
  fire.position.y = 0.8; camp.add(fire);
  anim.push(dt => { fire.userData.t = (fire.userData.t || 0) + dt; fire.scale.y = 1 + Math.sin(fire.userData.t * 9) * 0.15; });
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const rk = new THREE.Mesh(GEO.rock, flat(0x8f8a80)); rk.scale.setScalar(0.45); rk.position.set(Math.cos(a) * 1.2, 0.2, Math.sin(a) * 1.2); camp.add(rk); }
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4; const log = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 2.6, 7), flat(0x9c6a3c)); log.rotation.z = Math.PI / 2; log.rotation.y = a; log.position.set(Math.cos(a) * 4, 0.4, Math.sin(a) * 4); camp.add(log); }
  camp.position.set(-70, 0, 120); g.add(shadow(camp));

  // ── 서쪽 들판길 ──
  for (let i = 0; i < 14; i++) {
    const x = -168 + r() * 72, z = 12 + r() * 40;
    if (Math.abs(z - 37) < 6 || Math.abs(z - 7) < 6 || wet(x, z)) continue;
    trees.push({ kind: r() < 0.5 ? 'bush' : 'round', x, z, s: 0.7 + r() * 0.5, ry: r() * 6, c: i });
  }
  g.add(pavilion(-150, 24, 0.7));

  // ── 마을 둘레 나무 · 덤불 ──
  for (let i = 0; i < 120; i++) {
    const x = R.CORE.minX - 18 + r() * (R.CORE.maxX - R.CORE.minX + 36), z = R.CORE.minZ - 2 + r() * (R.CORE.maxZ - R.CORE.minZ + 10);
    if (busy(x, z, 3) || wet(x, z) || inField(x, z, 4) || inPondArea(x, z)) continue;
    const inCore = x > R.CORE.minX && x < R.CORE.maxX && z > R.CORE.minZ && z < R.CORE.maxZ;
    if (inCore && r() < 0.8) continue; // 마을 안은 덜 빽빽하게(폭염: 그늘이 부족해요)
    trees.push({ kind: r() < 0.3 ? 'bush' : (r() < 0.75 ? 'round' : 'pine'), x, z, s: 0.75 + r() * 0.5, ry: r() * 6, c: i });
  }
  // 지도 가장자리 숲 띠
  for (let i = 0; i < 150; i++) {
    const side = i % 4;
    let x, z;
    if (side === 0) { x = W.minX - 2 - r() * 22; z = -76 + r() * (W.maxZ + 76); }
    else if (side === 1) { x = W.maxX + 2 + r() * 22; z = -76 + r() * (W.maxZ + 76); }
    else { x = W.minX + r() * (W.maxX - W.minX); z = W.maxZ + 2 + r() * 22; }
    trees.push({ kind: r() < 0.6 ? 'pine' : 'round', x, z, s: 1 + r() * 0.7, ry: r() * 6, c: i });
  }
  g.add(forestMeshes(trees));

  // 풀포기·꽃·바위 흩뿌리기
  const tufts = [], rocks = [], fl = [[], [], [], []], stems = [];
  for (let i = 0; i < 3200; i++) {
    const x = W.minX + r() * (W.maxX - W.minX), z = -78 + r() * (W.maxZ + 78);
    if (wet(x, z, 1) || inField(x, z) || R.inPond(x, z)) continue;
    if (i % 3 !== 0 && busy(x, z, 0.5)) continue;
    if (R.insideBuilding(x, z, 1.5)) continue;
    if (i % 9 === 0) { if (!busy(x, z, 1)) rocks.push({ x, y: 0.2, z, s: 0.4 + r() * 0.9, sy: 0.6, ry: r() * 6 }); continue; }
    if (i % 3 === 0) {
      if (busy(x, z, 0.8)) continue;
      const k = Math.floor(r() * 4);
      stems.push({ x, z, s: 1 }); fl[k].push({ x, y: 0.75, z, s: 0.8 + r() * 0.5, sy: 0.7 });
      continue;
    }
    tufts.push({ x, z, s: 0.8 + r() * 0.8, sy: 0.9, ry: r() * 6, rx: (r() - 0.5) * 0.4 });
  }
  g.add(inst(GEO.tuft, flat(0x7fbf55), tufts));
  g.add(inst(GEO.rock, flat(0xbdb7aa), rocks, true));
  g.add(inst(GEO.stem, flat(0x5a9a40), stems));
  [0xffffff, 0xffd34d, 0xff8fb1, 0xb59cf0].forEach((c, i) => g.add(inst(GEO.petal, flat(c), fl[i])));

  // 가로등(큰 길 따라)
  for (let x = -160; x <= 160; x += 32) {
    if (x > -78 && x < 78) continue;
    g.add(lamp(x, 3.4)); g.add(lamp(x + 16, 40.6));
  }

  // 먼 산
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    if (Math.sin(a) < -0.35) continue; // 바다 쪽(북쪽)은 탁 트이게
    const h = 40 + (i % 5) * 14, rad = 60 + (i % 3) * 22;
    const m = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 7), flat(i % 2 ? 0x86b98a : 0x9cc99a, { roughness: 1 }));
    m.position.set(Math.cos(a) * 360, h / 2 - 4, Math.sin(a) * 300); g.add(m);
    const snow = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.3, h * 0.3, 7), flat(0xc7e0c4, { roughness: 1 }));
    snow.position.set(Math.cos(a) * 360, h * 0.85 - 4, Math.sin(a) * 300); g.add(snow);
  }
  // 섬(바다 위)
  for (const [x, z, s] of [[-120, -230, 1], [90, -260, 1.4], [200, -200, 0.8]]) {
    const isl = new THREE.Mesh(new THREE.ConeGeometry(30 * s, 22 * s, 8), flat(0x7aae78));
    isl.position.set(x, 8 * s, z); g.add(isl);
  }
  // 구름
  for (let i = 0; i < 14; i++) g.add(cloud(-320 + r() * 640, 70 + r() * 30, -260 + r() * 520, 1.4 + r() * 1.6));

  g.add(villageProps(r));

  // 구역 이름 간판
  for (const zn of R.ZONES) {
    const [x, z] = zn.label;
    g.add(label(makeLabel, `${zn.icon} ${zn.name}`, x, 13, z, { border: '#ffcf3f' }));
  }
  g.add(label(makeLabel, '🏘️ 현경 마을', 0, 26, -44, { border: '#ff7468' }));
  return g;
}
function inPondArea(x, z) { return R.inPond(x, z) || (Math.abs(x - R.POND.cx) < R.POND.rx + 6 && Math.abs(z - R.POND.cz) < R.POND.rz + 6); }

// ───────── 나무 대신 마을 살림살이 ─────────
function villageProps(r) {
  const g = new THREE.Group();
  // 1) 논(서쪽 들판): 물 고인 초록 논과 벼
  const paddyM = new THREE.MeshStandardMaterial({ color: 0x8fc7a0, roughness: 0.25, metalness: 0.1 });
  const rice = [];
  for (let px = -166; px < -100; px += 15) for (let pz = 12; pz < 54; pz += 13) {
    if (Math.abs(pz + 5.5 - 37) < 9) continue;
    if (Math.hypot(px + 6.5 + 150, pz + 5.5 - 24) < 12) continue;
    const p = new THREE.Mesh(new THREE.BoxGeometry(13, 0.2, 11), paddyM); p.position.set(px + 6.5, 0.05, pz + 5.5); p.receiveShadow = true; g.add(p);
    const dyke = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.35, 11.6), flat(0xb89a6a)); dyke.position.set(px + 6.5, 0.0, pz + 5.5); g.add(dyke);
    for (let i = 0; i < 9; i++) for (let k = 0; k < 7; k++) rice.push({ x: px + 1.2 + i * 1.35, z: pz + 1 + k * 1.5, s: 0.9, sy: 1.1, ry: r() * 6 });
  }
  g.add(inst(GEO.tuft, flat(0x7fbf4a), rice));
  // 2) 해바라기 밭
  const sunS = [], sunH = [], sunC = [];
  for (let i = 0; i < 70; i++) { const x = -96 + (i % 14) * 1.6, z = 44 + Math.floor(i / 14) * 1.8; sunS.push({ x, y: 1.1, z, s: 1, sy: 1 }); sunH.push({ x, y: 2.3, z: z + 0.2, s: 0.55, sy: 0.25, rx: Math.PI / 2 }); sunC.push({ x, y: 2.3, z: z + 0.32, s: 0.25, sy: 0.2, rx: Math.PI / 2 }); }
  g.add(inst(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 5), flat(0x5a9a40), sunS));
  g.add(inst(new THREE.CylinderGeometry(1, 1, 1, 12), flat(0xffd23f), sunH));
  g.add(inst(new THREE.CylinderGeometry(1, 1, 1, 10), flat(0x6b4a2a), sunC));
  // 3) 어린이 놀이터 (도로 남쪽)
  const play = new THREE.Group();
  const sand = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 0.15, 24), flat(0xf3dfa8)); sand.position.y = 0.07; play.add(sand);
  const slideT = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.3, 2.4), flat(0xff7468)); slideT.position.set(-3, 3, 0); play.add(slideT);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3, 6), flat(0x4fa3e0)); leg.position.set(-3 + sx * 1.1, 1.5, sz * 1.1); play.add(leg); }
  const slide = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.2, 5), flat(0xffd23f)); slide.position.set(-3, 1.6, 3.4); slide.rotation.x = 0.6; play.add(slide);
  const roofP = new THREE.Mesh(new THREE.ConeGeometry(2, 1.4, 4), flat(0x48a162)); roofP.position.set(-3, 4.6, 0); roofP.rotation.y = Math.PI / 4; play.add(roofP);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 6, 6), flat(0x4fa3e0)); bar.rotation.z = Math.PI / 2; bar.position.set(4, 3.2, 0); play.add(bar);
  for (const sx of [1, 7]) for (const sz of [-1.2, 1.2]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.4, 6), flat(0x4fa3e0)); l.position.set(sx, 1.6, sz); l.rotation.x = sz > 0 ? -0.3 : 0.3; play.add(l); }
  for (const sx of [2.6, 5.4]) { const seat = new THREE.Mesh(new THREE.BoxGeometry(1, 0.15, 0.5), flat(0xff7468)); seat.position.set(sx, 0.9, 0); play.add(seat); for (const d of [-0.4, 0.4]) { const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 4), flat(0x9aa3a8)); ch.position.set(sx + d, 2.05, 0); play.add(ch); } }
  const seesaw = new THREE.Mesh(new THREE.BoxGeometry(5, 0.2, 0.5), flat(0x3da88f)); seesaw.position.set(0, 0.7, -5); seesaw.rotation.z = 0.2; play.add(seesaw);
  const piv = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.7, 4), flat(0x666666)); piv.position.set(0, 0.35, -5); play.add(piv);
  play.position.set(-20, 0, 48); g.add(shadow(play));
  // 4) 전봇대와 전깃줄 (도로 따라)
  const poleXs = []; for (let x = -160; x <= 160; x += 22) poleXs.push(x);
  let prev = null;
  for (const x of poleXs) {
    const z = 41.5;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 8, 6), flat(0x9b9890)); p.position.set(x, 4, z); g.add(p);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 2.4), flat(0x6b6860)); arm.position.set(x, 7.4, z); g.add(arm);
    if (prev != null) for (const dz of [-1, 0, 1]) {
      const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector3(prev + (x - prev) * t, 7.5 - Math.sin(t * Math.PI) * 0.9, z + dz)); }
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x3a3a3a })));
    }
    prev = x;
  }
  // 5) 주차된 차·자전거·오토바이
  const car = (x, z, ry, c) => { const cg = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 4.2), flat(c)); b.position.y = 0.75; cg.add(b); const t = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.8, 2.2), flat(0xd9eef7)); t.position.set(0, 1.55, -0.2); cg.add(t); for (const [wx, wz] of [[-1, -1.3], [1, -1.3], [-1, 1.3], [1, 1.3]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10), flat(0x2b2b2b)); w.rotation.z = Math.PI / 2; w.position.set(wx * 1.05, 0.42, wz); cg.add(w); } cg.position.set(x, 0, z); cg.rotation.y = ry; return shadow(cg); };
  g.add(car(-70, 43, Math.PI / 2, 0x4fa3e0)); g.add(car(92, 43, Math.PI / 2, 0xffffff)); g.add(car(120, 3, Math.PI / 2, 0xe2483d)); g.add(car(-110, 43, Math.PI / 2, 0xffcf3f));
  // 1톤 트럭(양파 실은)
  const truck = new THREE.Group(); const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2, 2), flat(0x4f86c6)); cab.position.set(0, 1.3, 2); truck.add(cab);
  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.8, 4), flat(0xdde3e8)); bed.position.set(0, 0.9, -1.2); truck.add(bed);
  for (let i = 0; i < 8; i++) { const sack = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 5), flat(0xd95f3a)); sack.position.set(-0.6 + (i % 2) * 1.2, 1.5, -2.6 + Math.floor(i / 2) * 0.8); truck.add(sack); }
  for (const [wx, wz] of [[-1.2, 2], [1.2, 2], [-1.2, -2], [1.2, -2]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 10), flat(0x2b2b2b)); w.rotation.z = Math.PI / 2; w.position.set(wx, 0.45, wz); truck.add(w); }
  truck.position.set(146, 0, 3); truck.rotation.y = -Math.PI / 2; g.add(shadow(truck));
  // 6) 장독대 (농가 옆)
  const pots = [];
  for (let i = 0; i < 9; i++) pots.push({ x: 152 + (i % 3) * 1.4, y: 0.65, z: -34 + Math.floor(i / 3) * 1.4, s: 0.55 + (i % 2) * 0.15, sy: 1.2 });
  const potBase = new THREE.Mesh(new THREE.BoxGeometry(5, 0.4, 5), flat(0xb5a68c)); potBase.position.set(153.4, 0.2, -32.6); g.add(potBase);
  g.add(inst(new THREE.SphereGeometry(1, 10, 8), flat(0x6b3a22, { roughness: 0.4 }), pots, true));
  // 7) 동물: 닭·오리·고양이·강아지·나비
  const chickens = [];
  for (let i = 0; i < 10; i++) chickens.push({ x: 140 + r() * 14, y: 0.45, z: -26 + r() * 10, s: 0.45, ry: r() * 6 });
  g.add(inst(new THREE.SphereGeometry(1, 8, 6), flat(0xffffff), chickens, true));
  g.add(inst(new THREE.ConeGeometry(0.35, 0.5, 5), flat(0xe2483d), chickens.map(c => ({ x: c.x, y: 0.95, z: c.z, s: 0.5 }))));
  const ducks = new THREE.Group();
  for (let i = 0; i < 6; i++) { const d = new THREE.Group(); const b = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), flat(0xfff6d8)); b.scale.set(1, 0.7, 1.4); d.add(b); const h = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), flat(0x3a8f5a)); h.position.set(0, 0.5, 0.6); d.add(h); const bk = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 5), flat(0xffa23a)); bk.rotation.x = Math.PI / 2; bk.position.set(0, 0.45, 1); d.add(bk); d.userData.a = i * 1.1; ducks.add(d); }
  ducks.position.set(R.POND.cx, 0.35, R.POND.cz - 12); g.add(ducks);
  anim.push(dt => ducks.children.forEach((d, i) => { d.userData.a += dt * 0.15; const a = d.userData.a; d.position.set(Math.cos(a) * (6 + i), Math.sin(a * 3) * 0.05, Math.sin(a) * (4 + i * 0.5)); d.rotation.y = -a; }));
  const pet = (x, z, c, ry, big) => { const p = new THREE.Group(); const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.35 * big, 0.6 * big, 4, 8), flat(c)); b.rotation.x = Math.PI / 2; b.position.y = 0.5 * big; p.add(b); const h = new THREE.Mesh(new THREE.SphereGeometry(0.38 * big, 8, 6), flat(c)); h.position.set(0, 0.85 * big, 0.55 * big); p.add(h); for (const ex of [-1, 1]) { const e = new THREE.Mesh(new THREE.ConeGeometry(0.13 * big, 0.3 * big, 4), flat(c)); e.position.set(ex * 0.2 * big, 1.2 * big, 0.55 * big); p.add(e); } const tl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7 * big, 4), flat(c)); tl.position.set(0, 0.8 * big, -0.6 * big); tl.rotation.x = -0.6; p.add(tl); p.position.set(x, R.heightAt(x, z), z); p.rotation.y = ry; return shadow(p); };
  g.add(pet(42, 2, 0xffa24a, 0.6, 1)); g.add(pet(-24, 12, 0x4a4a4a, -1, 1)); g.add(pet(-60, 30, 0xf4e6c8, 2, 1.5)); g.add(pet(156, -18, 0xc98a4a, -0.5, 1.6));
  const flies = [];
  for (let i = 0; i < 24; i++) { const b = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.4), new THREE.MeshBasicMaterial({ color: [0xffd23f, 0xffffff, 0xff9cc0, 0x9ad0ff][i % 4], side: THREE.DoubleSide })); const cx = -120 + r() * 240, cz = -40 + r() * 140; b.userData = { cx, cz, ph: r() * 6 }; flies.push(b); g.add(b); }
  anim.push(dt => { for (const b of flies) { b.userData.ph += dt; const p = b.userData.ph; b.position.set(b.userData.cx + Math.sin(p * 0.7) * 3, 1.6 + Math.sin(p * 3) * 0.4, b.userData.cz + Math.cos(p * 0.5) * 3); b.rotation.y = p * 2; b.scale.x = 0.6 + Math.abs(Math.sin(p * 12)) * 0.6; } });
  // 8) 꽃밭 화단 · 벤치 · 피크닉 테이블 · 텃밭
  const bedM = flat(0xc89b63);
  const flowerBed = (x, z, w, d) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d), bedM); b.position.set(x, 0.22, z); g.add(b); const soil = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 0.1, d - 0.3), flat(0x6b4a2a)); soil.position.set(x, 0.47, z); g.add(soil); const fl = [[], [], [], []]; for (let i = 0; i < w * d * 1.2; i++) fl[i % 4].push({ x: x - w / 2 + 0.4 + r() * (w - 0.8), y: 0.75, z: z - d / 2 + 0.4 + r() * (d - 0.8), s: 0.9 }); [0xff7a9a, 0xffd34d, 0xffffff, 0xb59cf0].forEach((c, i) => g.add(inst(GEO.petal, flat(c), fl[i]))); };
  flowerBed(-44, -3.5, 10, 2); flowerBed(-16, 12.5, 7, 1.6); flowerBed(-14, -25, 7, 1.6); flowerBed(-52, 18.6, 8, 1.6); flowerBed(8, -32.5, 6, 1.6); flowerBed(26, -33, 6, 1.6);
  const bench = (x, z, ry) => { const b = new THREE.Group(); const s = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 0.8), flat(0xb98552)); s.position.y = 0.75; b.add(s); const bk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 0.14), flat(0xb98552)); bk.position.set(0, 1.2, -0.35); b.add(bk); for (const sx of [-1.1, 1.1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.75, 0.7), flat(0x4a4a4a)); l.position.set(sx, 0.37, 0); b.add(l); } b.position.set(x, 0, z); b.rotation.y = ry; return shadow(b); };
  for (const [x, z, ry] of [[-26, 46, 0], [-14, 46, 0], [34, 60, Math.PI], [-46, 60, Math.PI], [80, -84, 0], [0, -84, 0], [-110, -2, Math.PI], [64, 100, 0]]) g.add(bench(x, z, ry));
  const picnic = (x, z) => { const p = new THREE.Group(); const t = new THREE.Mesh(new THREE.BoxGeometry(3, 0.15, 1.6), flat(0xc89b63)); t.position.y = 1.1; p.add(t); for (const sz of [-1.3, 1.3]) { const s = new THREE.Mesh(new THREE.BoxGeometry(3, 0.12, 0.5), flat(0xc89b63)); s.position.set(0, 0.65, sz); p.add(s); } const um = new THREE.Mesh(new THREE.ConeGeometry(2.4, 0.9, 8), flat(0xff7468)); um.position.y = 3.2; p.add(um); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 5), flat(0xffffff)); pole.position.y = 1.7; p.add(pole); p.position.set(x, 0, z); return shadow(p); };
  g.add(picnic(-88, 120)); g.add(picnic(-60, 108)); g.add(picnic(20, 102));
  // 텃밭 (집들 뒤)
  const veg = [[], []];
  for (let i = 0; i < 60; i++) veg[i % 2].push({ x: 22 + (i % 10) * 1.1, y: R.PLATEAU.h + 0.3, z: -24 + Math.floor(i / 10) * 1.2, s: 0.4 + (i % 3) * 0.08, sy: 0.7 });
  g.add(inst(GEO.bush, flat(0x6fbf4a), veg[0])); g.add(inst(GEO.bush, flat(0x9ad04a), veg[1]));
  // 9) 버스 노선 안내 입간판·우체통
  const sign = (x, z, c, ry) => { const s = new THREE.Group(); const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 5), flat(0x666666)); p.position.y = 1.3; s.add(p); const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1, 0.1), flat(c)); b.position.y = 2.4; s.add(b); s.position.set(x, 0, z); s.rotation.y = ry; return shadow(s); };
  g.add(sign(-96, 3, 0x2f6fae, 0)); g.add(sign(96, 3, 0x2f9e6e, 0)); g.add(sign(40, -48, 0x2f9e6e, 0)); g.add(sign(-40, 56, 0x2f6fae, 0));
  const post = new THREE.Group(); const pb = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.3, 0.6), flat(0xe2483d)); pb.position.y = 0.65; post.add(pb); const pt = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.8, 10, 1, false, 0, Math.PI), flat(0xe2483d)); pt.rotation.z = Math.PI / 2; pt.rotation.y = Math.PI / 2; pt.position.y = 1.3; post.add(pt); post.position.set(-22, 0, 13); g.add(shadow(post));
  return g;
}
