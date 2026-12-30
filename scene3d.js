// 막차가 떠나기 전에 3D — 장면 만들기 (마을 · 대회의장 · 캐릭터 · 버스 · 글자 간판)
import * as THREE from './vendor/three.module.min.js';
import { buildCharacter, buildNPC, makeMat, addShadow } from './characters.js';
import { STEPS6 } from './content.js';
import { sheet as getSheet, tiledTexture, url as assetUrl } from './assets.js';

export const CAM = { yaw: 0 };
const ROLE_SHEET_KEYS = ['sora', 'oksun', 'junho'];
import { POLICIES, POLICY_IDS, ROLES } from './gameData.js';
import * as R from './rules.js';
import { buildWorld, tickWorld, flat } from './world.js';
export { tickWorld };

export { THREE };

export const GROUP_COLORS = ['#ff7468', '#4fa3e0', '#48a162', '#e0a426', '#8e63b5', '#e05fa0', '#2bb3b1', '#8a6d4f', '#5d6bd8', '#c0563a'];

// ───────── 글자 간판 (캔버스 → 스프라이트) ─────────
export function makeLabel(text, o = {}) {
  const lines = String(text).split('\n');
  const size = o.size || 44;
  const pad = o.pad ?? 16;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = `${o.weight || 800} ${size}px "Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif`;
  ctx.font = font;
  const w = Math.ceil(Math.max(...lines.map(l => ctx.measureText(l).width)) + pad * 2);
  const lh = size * 1.22;
  const h = Math.ceil(lh * lines.length + pad * 1.4);
  c.width = w; c.height = h;
  ctx.font = font;
  const r = Math.min(22, h / 2);
  ctx.fillStyle = o.bg ?? 'rgba(255,255,255,0.93)';
  if (o.bg !== 'none') {
    ctx.beginPath();
    ctx.roundRect(2, 2, w - 4, h - 4, r);
    ctx.fill();
    if (o.border) { ctx.lineWidth = 5; ctx.strokeStyle = o.border; ctx.stroke(); }
  }
  ctx.fillStyle = o.fg || '#2b2f36';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, w / 2, pad * 0.7 + lh * (i + 0.5)));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: o.depthTest ?? true, transparent: true });
  const s = new THREE.Sprite(mat);
  const scale = o.scale || 0.022;
  s.scale.set(w * scale, h * scale, 1);
  s.renderOrder = o.renderOrder || 5;
  s.userData.dispose = () => { tex.dispose(); mat.dispose(); };
  return s;
}

// 판자형 간판(평면, 양면)
function makeBoard(text, o = {}) {
  const spr = makeLabel(text, o);
  const mat = new THREE.MeshBasicMaterial({ map: spr.material.map, transparent: true, side: THREE.DoubleSide });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(spr.scale.x, spr.scale.y), mat);
  return m;
}

// ───────── 무대(렌더러·카메라·빛) ─────────
export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1400);
    this.hemi = new THREE.HemisphereLight(0xeaf6ff, 0x9bb873, 1.35);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0cc, 2.6);
    this.sun.position.set(-40, 70, 30);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -75; sc.right = 75; sc.top = 75; sc.bottom = -75; sc.near = 10; sc.far = 260;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.content = null;
    this.setSkyColor('#6fc0ee', '#fff1cf');
    this.resize();
  }
  setSkyColor(top, bottom) {
    const c = document.createElement('canvas');
    c.width = 4; c.height = 256;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, top); grd.addColorStop(1, bottom);
    g.fillStyle = grd; g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = t;
    this.scene.fog = new THREE.Fog(bottom, 200, 620);
  }
  setSkyImage(url) {
    new THREE.TextureLoader().load(url, t => {
      t.mapping = THREE.EquirectangularReflectionMapping;
      t.colorSpace = THREE.SRGBColorSpace;
      this.scene.background = t;
    });
  }
  setContent(group) {
    if (this.content) {
      this.scene.remove(this.content);
      // 다시 시작할 때 메모리가 쌓이지 않도록 도형·재질·글자 그림을 정리해요(공유 그림은 필요하면 다시 올라가요)
      const mats = new Set();
      this.content.traverse(o => {
        if (o.userData?.dispose) o.userData.dispose();
        if (o.geometry) o.geometry.dispose();
        const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => mats.add(x));
      });
      for (const m of mats) { if (m.map && m.map.isCanvasTexture) m.map.dispose(); m.dispose(); }
    }
    this.content = group;
    if (group) this.scene.add(group);
  }
  // 8단계: 그래픽 품질 (low·medium·high)
  setQuality(q) {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    const pr = q === 'low' ? 1 : q === 'medium' ? Math.min(dpr, 1.25) : Math.min(dpr, 1.75);
    this.renderer.setPixelRatio(pr);
    const sh = q !== 'low';
    const changed = this.renderer.shadowMap.enabled !== sh;
    this.renderer.shadowMap.enabled = sh;
    this.sun.castShadow = sh;
    this.renderer.shadowMap.type = q === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    const ms = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== ms) { this.sun.shadow.mapSize.set(ms, ms); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
    this.camera.far = q === 'low' ? 520 : 1400; this.camera.updateProjectionMatrix();
    if (this.scene.fog) { this.scene.fog.near = q === 'low' ? 140 : 200; this.scene.fog.far = q === 'low' ? 420 : 620; }
    if (changed) this.scene.traverse(o => { const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => { x.needsUpdate = true; }); });
    this.resize();
  }
  // 그림자가 플레이어를 따라다니게 (넓은 지도에서도 선명하게)
  followShadow(x, z) {
    this.sun.position.set(x - 40, 70, z + 30);
    this.sun.target.position.set(x, 0, z);
  }
  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }
  render() { this.renderer.render(this.scene, this.camera); }
}

// ───────── 소품 ─────────
function tree(x, z, y = 0, s = 1, leaf = 0x76bc6b) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * s, 0.48 * s, 2.6 * s, 6), flat(0x8b5e3c));
  trunk.position.y = 1.3 * s;
  g.add(trunk);
  const lm = flat(leaf);
  for (const [dx, dy, dz, r] of [[0, 3.6, 0, 2.2], [1.1, 4.4, 0.4, 1.5], [-0.9, 3.2, -0.5, 1.4]]) {
    const l = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 0), lm);
    l.position.set(dx * s, dy * s, dz * s); l.rotation.y = dx;
    g.add(l);
  }
  g.position.set(x, y, z);
  return addShadow(g);
}
function bench(x, z, y = 0, rotY = 0) {
  const g = new THREE.Group();
  const wood = makeMat(0xc98b52);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 0.8), wood);
  seat.position.y = 0.7; g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 0.14), wood);
  back.position.set(0, 1.15, -0.36); g.add(back);
  for (const lx of [-1.1, 1.1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.7, 0.7), makeMat(0x6f6f6f));
    leg.position.set(lx, 0.35, 0); g.add(leg);
  }
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  return addShadow(g);
}
function strip(points, width, color, y, lift = 0.06, texName = null) {
  const g = new THREE.Group();
  const mat = makeMat(color, { roughness: 0.95 });
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    let mm = mat;
    if (texName) {
      const t = tiledTexture(texName, Math.max(1, width / 4), Math.max(1, (len + width) / 4));
      if (t) mm = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, color: 0xffffff });
    }
    const m = new THREE.Mesh(new THREE.BoxGeometry(width, 0.12, len + width), mm);
    m.position.set((ax + bx) / 2, (y ?? (R.heightAt((ax + bx) / 2, (az + bz) / 2))) + lift, (az + bz) / 2);
    m.rotation.y = Math.atan2(bx - ax, bz - az);
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}
// 건물별 앞면 방향(+1: 남쪽 +z, -1: 북쪽 -z)과 특징
const FRONT = { shelter: -1, pharmacy: -1 };
function gableRoof(w, d, h, color, over = 0.6) {
  const sh = new THREE.Shape();
  sh.moveTo(-w / 2 - over, 0); sh.lineTo(0, h); sh.lineTo(w / 2 + over, 0); sh.lineTo(-w / 2 - over, 0);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: d + over * 2, bevelEnabled: false });
  geo.translate(0, 0, -(d + over * 2) / 2);
  const m = new THREE.Mesh(geo, flat(color));
  const g = new THREE.Group(); g.add(m);
  // 처마 아래 두께
  const eave = new THREE.Mesh(new THREE.BoxGeometry(w + over * 2 + 0.1, 0.25, d + over * 2 + 0.1), flat(0xfaf3e6));
  eave.position.y = -0.1; g.add(eave);
  return g;
}
function windowAt(g, x, y, z, ry, w = 1.4, h = 1.3, frame = 0xffffff) {
  const win = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), flat(0x9fd8f0, { roughness: 0.2, emissive: 0x6ab8de, ei: 0.15 }));
  win.add(glass);
  const fm = flat(frame);
  for (const [fw, fh, fx, fy] of [[w + 0.22, 0.14, 0, h / 2], [w + 0.22, 0.14, 0, -h / 2], [0.12, h, -w / 2, 0], [0.12, h, w / 2, 0], [0.07, h, 0, 0], [w, 0.07, 0, 0]]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.14), fm); f.position.set(fx, fy, 0.04); win.add(f);
  }
  const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.1, 0.35), fm);
  sill.position.set(0, -h / 2 - 0.1, 0.12); win.add(sill);
  win.position.set(x, y, z); win.rotation.y = ry;
  g.add(win);
  return win;
}
function flowerBox(g, x, y, z, ry, w = 1.6) {
  const bx = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, 0.32, 0.4), flat(0xb5784a)); bx.add(box);
  const cols = [0xff7a9a, 0xffd34d, 0xffffff, 0xb59cf0];
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), flat(cols[i % 4]));
    f.position.set(-w / 2 + 0.2 + i * (w - 0.4) / 4, 0.25, 0); bx.add(f);
    const l = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), flat(0x6fb85a));
    l.position.set(-w / 2 + 0.3 + i * (w - 0.4) / 4, 0.2, 0.08); bx.add(l);
  }
  bx.position.set(x, y, z); bx.rotation.y = ry; g.add(bx);
}
function awning(g, x, y, z, ry, w, c1, c2) {
  const aw = new THREE.Group();
  const n = Math.max(4, Math.round(w / 0.7));
  for (let i = 0; i < n; i++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(w / n, 0.08, 1.4), flat(i % 2 ? c1 : c2));
    st.position.set(-w / 2 + (i + 0.5) * w / n, 0, 0.7); aw.add(st);
  }
  aw.rotation.x = 0.35;
  const wrap = new THREE.Group(); wrap.add(aw); wrap.position.set(x, y, z); wrap.rotation.y = ry; g.add(wrap);
}
function building(b) {
  const g = new THREE.Group();
  const baseY = b.onPlateau ? R.PLATEAU.h : 0;
  const f = FRONT[b.id] ?? 1;           // 앞면 방향
  const ry = f > 0 ? 0 : Math.PI;       // 앞면 장식 회전
  const fz = f * (b.d / 2);             // 앞면 z
  const isHouse = b.id.startsWith('house');
  const big = b.id === 'school';
  const facUrl = assetUrl(`facades/${b.id}.png`); // Codex 정면 그림이 있으면 앞면을 그림으로
  const useF = !!facUrl;
  // 기단
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.5, 0.45, b.d + 0.5), flat(0xd9d2c3));
  plinth.position.y = 0.22; g.add(plinth);
  // 벽
  const body = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), flat(b.color));
  body.position.y = b.h / 2 + 0.3;
  g.add(body);
  // 벽 위 띠·모서리 기둥
  const trim = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.2, 0.3, b.d + 0.2), flat(0xffffff));
  trim.position.y = b.h + 0.2; g.add(trim);
  for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.35, b.h, 0.35), flat(0xfaf6ee));
    c.position.set(cx * b.w / 2, b.h / 2 + 0.3, cz * b.d / 2); g.add(c);
  }
  // 지붕
  const roofH = Math.min(b.w, b.d) * (isHouse ? 0.42 : 0.3);
  if (b.w >= b.d) {
    const r = gableRoof(b.d, b.w, roofH, b.roof); r.rotation.y = Math.PI / 2; r.position.y = b.h + 0.35; g.add(r);
  } else {
    const r = gableRoof(b.w, b.d, roofH, b.roof); r.position.y = b.h + 0.35; g.add(r);
  }
  // 창문(앞·뒤·옆)
  const floors = big ? 2 : 1;
  const nx = Math.max(1, Math.floor(b.w / 3.6));
  for (let fl = 0; fl < floors; fl++) {
    const wy = 0.3 + (floors === 1 ? b.h * 0.58 : b.h * (0.32 + fl * 0.4));
    for (let i = 0; i < nx; i++) {
      const wx = -b.w / 2 + (i + 0.5) * (b.w / nx);
      if (fl === 0 && Math.abs(wx) < 1.8 && nx > 1) continue; // 문 자리
      if (!useF) windowAt(g, wx, wy, fz + f * 0.05, ry);
      windowAt(g, wx, wy, -fz - f * 0.05, ry + Math.PI);
      if (fl === 0 && isHouse && !useF) flowerBox(g, wx, wy - 0.95, fz + f * 0.2, ry);
    }
    const nz = Math.max(1, Math.floor(b.d / 4.2));
    for (let i = 0; i < nz; i++) {
      const wz = -b.d / 2 + (i + 0.5) * (b.d / nz);
      windowAt(g, b.w / 2 + 0.05, wy, wz, Math.PI / 2, 1.1);
      windowAt(g, -b.w / 2 - 0.05, wy, wz, -Math.PI / 2, 1.1);
    }
  }
  // 현관: 문틀·계단·작은 지붕
  const dw = big ? 3 : 1.8;
  const ent = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.5, 3.1, 0.2), flat(0xffffff)); frame.position.set(0, 1.85, 0.02); ent.add(frame);
  const step = new THREE.Mesh(new THREE.BoxGeometry(dw + 1.4, 0.3, 1.2), flat(0xcfc6b4)); step.position.set(0, 0.15, 0.7); ent.add(step);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(dw + 1.6, 0.18, 1.5), flat(b.roof)); canopy.position.set(0, 3.55, 0.7); canopy.rotation.x = 0.12; ent.add(canopy);
  for (const sx of [-1, 1]) { const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.55, 8), flat(0xc9845a)); pl.position.set(sx * (dw / 2 + 0.9), 0.55, 0.8); ent.add(pl); const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), flat(0x5fae55)); bush.position.set(sx * (dw / 2 + 0.9), 1.05, 0.8); ent.add(bush); }
  ent.position.set(0, 0, fz); ent.rotation.y = ry; if (!useF) g.add(ent);
  // 건물별 특징
  const front = (o, x, y, dz = 0.2) => { o.position.set(x, y, fz + f * dz); o.rotation.y = ry; if (!useF) g.add(o); return o; };
  if (b.id === 'school') {
    const clock = new THREE.Group();
    const face = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.2, 24), flat(0xffffff)); face.rotation.x = Math.PI / 2; clock.add(face);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.1, 6, 24), flat(0x2f6fae)); clock.add(rim);
    const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.05), flat(0x333333)); h1.position.set(0, 0.25, 0.12); clock.add(h1);
    const h2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.05), flat(0x333333)); h2.position.set(0.2, -0.05, 0.12); h2.rotation.z = -2.1; clock.add(h2);
    front(clock, 0, b.h + 1.6, 0.5);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 9, 6), flat(0xcccccc)); pole.position.set(b.w / 2 + 3, 4.5, fz + f * 3); g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.3), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide })); flag.position.set(b.w / 2 + 4, 8.3, fz + f * 3); g.add(flag);
  }
  if ((b.id === 'pharmacy' || b.id === 'shelter') && !useF) {
    awning(g, 0, 3.4, fz + f * 0.1, ry, b.w - 1, b.id === 'pharmacy' ? 0x3fa58c : 0x4d925c, 0xffffff);
  }
  if (b.id === 'pharmacy') {
    const cross = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 0.2), flat(0xffffff)); cross.add(bg);
    for (const [w, h] of [[1.1, 0.35], [0.35, 1.1]]) { const c = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.25), flat(0x2fb36a, { emissive: 0x2fb36a, ei: 0.3 })); cross.add(c); }
    cross.position.set(b.w / 2 + 0.25, b.h - 0.5, fz - f * 1.5); cross.rotation.y = Math.PI / 2; g.add(cross);
  }
  if (b.id === 'shelter') {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 0.7), flat(0xeeeeee)); ac.position.set(b.w / 2 + 0.4, 1.0, 0); g.add(ac);
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 16), flat(0x9aa3a8)); fan.rotation.z = Math.PI / 2; fan.position.set(b.w / 2 + 0.76, 1.0, 0); g.add(fan);
  }
  if (b.id === 'fire119') {
    for (const sx of [-2.4, 2.4]) {
      const gd = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.2, 0.15), flat(0xe2483d)); gd.position.set(sx, 1.9, 0); const gg = new THREE.Group(); gg.add(gd);
      for (let i = 0; i < 4; i++) { const ln = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.06, 0.18), flat(0xb83a31)); ln.position.set(sx, 0.7 + i * 0.75, 0.02); gg.add(ln); }
      front(gg, 0, 0, 0.05);
    }
    const siren = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), flat(0xff4040, { emissive: 0xff2020, ei: 0.7 })); siren.position.set(0, b.h + roofH + 0.6, 0); g.add(siren);
  }
  if (b.id === 'center') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 7, 6), flat(0xcccccc)); pole.position.set(-b.w / 2 - 1.5, 3.5, fz + f * 2); g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1), new THREE.MeshStandardMaterial({ color: 0x4f6fb3, side: THREE.DoubleSide })); flag.position.set(-b.w / 2 - 0.7, 6.3, fz + f * 2); g.add(flag);
  }
  if (b.id === 'library') {
    const books = new THREE.Group();
    [0xe2483d, 0x4fa3e0, 0xffcf3f, 0x48a162].forEach((c, i) => { const bk = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1 + (i % 2) * 0.25, 0.3), flat(c)); bk.position.set(-0.6 + i * 0.4, 0, 0); books.add(bk); });
    front(books, b.w / 2 - 1.6, b.h - 0.2, 0.25);
  }
  if (b.id === 'counsel') {
    const heart = new THREE.Group();
    for (const sx of [-0.25, 0.25]) { const c = new THREE.Mesh(new THREE.SphereGeometry(0.33, 12, 10), flat(0xff6f91)); c.position.set(sx, 0.15, 0); heart.add(c); }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.7, 4), flat(0xff6f91)); tip.rotation.z = Math.PI; tip.position.y = -0.25; heart.add(tip);
    front(heart, b.w / 2 - 1.5, b.h - 0.4, 0.3);
  }
  if (b.id === 'hall') {
    const ban = new THREE.Mesh(new THREE.BoxGeometry(5, 0.9, 0.1), flat(0xfff4d6)); front(ban, 0, b.h - 0.3, 0.12);
  }
  if (isHouse) {
    const ch = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.8, 0.8), flat(0xb5784a)); ch.position.set(b.w / 4, b.h + roofH * 0.75, -b.d / 5); g.add(ch);
  }
  if (useF) facadeCard(g, facUrl, b, f, fz, roofH);
  g.position.set(b.x, baseY, b.z);
  if (b.label) {
    const lab = makeLabel(b.label, { size: 46, scale: 0.022, border: '#00000018' });
    lab.position.set(0, b.h + roofH + 2.6, 0);
    g.add(lab);
  }
  return addShadow(g);
}
// 정면 그림 카드: 건물 앞면에 붙여요(지붕 끝까지 덮는 크기)
const _texLoader = new THREE.TextureLoader();
const _facTex = new Map();
function facadeCard(g, src, b, f, fz, roofH) {
  const card = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ transparent: true, alphaTest: 0.35, color: 0xffffff, emissive: 0x3a3a3a }));
  card.userData.noShadowCast = true;
  card.visible = false;
  const fit = (aspect) => {
    let h = b.h + 0.35 + roofH + 0.25;
    let w = h / aspect;
    const lo = b.w * 0.92, hi = b.w + 2.4;
    if (w < lo) { w = lo; h = w * aspect; } else if (w > hi) { w = hi; h = w * aspect; }
    card.scale.set(w, h, 1);
    card.position.set(0, h / 2 + 0.05, fz + f * 0.08);
    card.rotation.y = f > 0 ? 0 : Math.PI;
    card.visible = true;
  };
  let tex = _facTex.get(src);
  if (!tex) {
    tex = _texLoader.load(src, t => { t.userData.ready = true; for (const fn of t.userData.wait || []) fn(); t.userData.wait = []; });
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.userData.wait = [];
    _facTex.set(src, tex);
  }
  card.material.map = tex; card.material.emissiveMap = tex;
  const go = () => fit(tex.image.height / tex.image.width);
  if (tex.userData.ready) go(); else tex.userData.wait.push(go);
  g.add(card);
}
function door(x, z, y, w = 2.2, color = 0x7a5236, faceZ = 1) {
  const d = new THREE.Mesh(new THREE.BoxGeometry(w, 3, 0.25), makeMat(color));
  d.position.set(x, y + 1.5, z + 0.1 * faceZ);
  return d;
}
function busStop(p, { title, sub, highlight }) {
  const g = new THREE.Group();
  const roofMat = makeMat(highlight ? 0x2d8f79 : 0x3a9b85);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.3, 3), roofMat);
  roof.position.set(0, 3.2, -1); g.add(roof);
  for (const px of [-3, 3]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.2, 8), makeMat(0x5c6b66));
    post.position.set(px, 1.6, -2.2); g.add(post);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.2, 0.15), makeMat(0xdff7ff, { transparent: true, opacity: 0.55, roughness: 0.2 }));
  back.position.set(0, 1.6, -2.4); g.add(back);
  g.add(bench(0, -1.8, 0, 0));
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4, 8), makeMat(0x5c6b66));
  pole.position.set(3.8, 2, 0.6); g.add(pole);
  const sign = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.12, 20), makeMat(0x2aa6d6));
  sign.rotation.x = Math.PI / 2; sign.position.set(3.8, 4, 0.6); g.add(sign);
  const lab = makeLabel(`${title}\n${sub}`, { size: 40, scale: 0.03, bg: 'rgba(255,255,255,0.95)', border: '#2aa6d6' });
  lab.position.set(0, 6, 0); g.add(lab);
  g.position.set(p.x, R.heightAt(p.x, p.z), p.z);
  return addShadow(g);
}
export function buildBus() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(9, 3.4, 3.4), makeMat(0x52c4aa));
  body.position.y = 2.2; g.add(body);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(9.05, 0.6, 3.45), makeMat(0xfff1a6));
  stripe.position.y = 1.6; g.add(stripe);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.2, 3.5), makeMat(0xdff7ff, { roughness: 0.2 }));
  glass.position.set(0, 2.9, 0); g.add(glass);
  const front = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.4, 2.8), makeMat(0xdff7ff, { roughness: 0.2 }));
  front.position.set(4.52, 2.8, 0); g.add(front);
  for (const [wx, wz] of [[-2.8, 1.6], [2.8, 1.6], [-2.8, -1.6], [2.8, -1.6]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.5, 14), makeMat(0x364440));
    w.rotation.x = Math.PI / 2; w.position.set(wx, 0.75, wz); g.add(w);
  }
  const lab = makeLabel('🚌 마을버스', { size: 40, scale: 0.03 });
  lab.position.set(0, 5.4, 0); g.add(lab);
  return addShadow(g);
}

// 버스 위치 계산 (게임 시각 기준). 반환 {x,z,ry,visible}
export function busPose(route, busMin, clock, boarded) {
  const SPEED = 14; // 게임 1분에 14m
  const pts = route.path;
  const seg = [];
  let total = 0, stopDist = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    if (i < route.stopIndex) stopDist += l;
    seg.push(l); total += l;
  }
  let d;
  if (clock < busMin) d = stopDist - (busMin - clock) * SPEED;
  else if (clock <= busMin + 1 && !boarded) d = stopDist;
  else d = stopDist + (clock - (boarded ? clock : busMin + 1)) * SPEED;
  if (d < 0 || d > total) return { visible: false };
  let acc = 0;
  for (let i = 0; i < seg.length; i++) {
    if (d <= acc + seg[i]) {
      const t = (d - acc) / seg[i];
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      return { visible: true, x: ax + (bx - ax) * t, z: az + (bz - az) * t, ry: Math.atan2(bx - ax, bz - az) - Math.PI / 2 };
    }
    acc += seg[i];
  }
  return { visible: false };
}

// ───────── 마을 ─────────
export function buildVillage(picks = []) {
  const g = new THREE.Group();
  const has = id => picks.includes(id);

  g.add(buildWorld(makeLabel));

  // 언덕(주택가 고지대)
  const P = R.PLATEAU;
  const plat = new THREE.Mesh(new THREE.BoxGeometry(P.x1 - P.x0, P.h, P.z1 - P.z0), makeMat(0xc9b28a));
  plat.position.set((P.x0 + P.x1) / 2, P.h / 2 - 0.02, (P.z0 + P.z1) / 2);
  g.add(plat);
  const platTop = new THREE.Mesh(new THREE.BoxGeometry(P.x1 - P.x0, 0.08, P.z1 - P.z0), makeMat(0xcbd889, { roughness: 1 }));
  platTop.position.set((P.x0 + P.x1) / 2, P.h + 0.01, (P.z0 + P.z1) / 2);
  g.add(platTop);
  addShadow(plat);
  platTop.receiveShadow = true;

  // 계단
  const S = R.STAIRS;
  const steps = 9;
  for (let i = 0; i < steps; i++) {
    const x0 = S.x0 + (S.x1 - S.x0) * (i / steps);
    const sw = (S.x1 - S.x0) / steps;
    const h = P.h * ((i + 1) / steps);
    const st = new THREE.Mesh(new THREE.BoxGeometry(sw, h, S.z1 - S.z0), makeMat(i % 2 ? 0xe8d7b2 : 0xdcc69c));
    st.position.set(x0 + sw / 2, h / 2, (S.z0 + S.z1) / 2);
    g.add(addShadow(st));
  }
  for (const zz of [S.z0 - 0.2, S.z1 + 0.2]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(S.x1 - S.x0 + 0.6, 0.12, 0.12), makeMat(0x8b8f96));
    rail.position.set((S.x0 + S.x1) / 2, P.h / 2 + 1.1, zz);
    rail.rotation.z = Math.atan2(P.h, S.x1 - S.x0);
    g.add(rail);
  }
  const stairLab = makeLabel('계단길 (계단 18칸)', { size: 38, scale: 0.02, bg: 'rgba(255,248,230,0.95)' });
  stairLab.position.set(16.5, P.h + 4, -5.5); g.add(stairLab);

  // 비탈길
  const RP = R.RAMP;
  const rampLen = Math.hypot(RP.z1 - RP.z0, P.h);
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(RP.x1 - RP.x0, 0.4, rampLen), makeMat(0xd8c7a0));
  ramp.position.set((RP.x0 + RP.x1) / 2, P.h / 2 - 0.2, (RP.z0 + RP.z1) / 2);
  ramp.rotation.x = Math.atan2(P.h, RP.z1 - RP.z0);
  ramp.receiveShadow = true;
  g.add(ramp);

  // 도로·보행로
  for (const r of R.ROADS) g.add(strip(r.pts, r.w, 0x6b7177, 0, 0.02, 'tex/asphalt.png'));
  for (const r of R.ROADS) g.add(strip(r.pts, 0.3, 0xfff3b0, 0, 0.06));
  for (const wk of R.WALKS) g.add(strip(wk.pts, wk.w, wk.sunny ? 0xf7dc8a : 0xf3e2bb, undefined, 0.13, wk.sunny ? null : 'tex/paving.png'));
  const laneLab = makeLabel(has('shade') ? '햇볕길 🌳 그늘·벤치 생김' : '햇볕길 ☀️ 그늘 없음', { size: 40, scale: 0.022, bg: has('shade') ? 'rgba(225,250,225,0.95)' : 'rgba(255,240,200,0.95)' });
  laneLab.position.set(30, 4.5, 30); g.add(laneLab);

  // 건물
  g.userData.occluders = [];
  const occ = (obj, x0, y0, z0, x1, y1, z1) => { obj.userData.occBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)); g.userData.occluders.push(obj); };
  for (const b of R.BUILDINGS) {
    const bo = building(b); g.add(bo);
    const by = b.onPlateau ? R.PLATEAU.h : 0, top = by + b.h + Math.min(b.w, b.d) * 0.42 + 1.2;
    occ(bo, b.x - b.w / 2 - 1, by, b.z - b.d / 2 - 1, b.x + b.w / 2 + 1, top, b.z + b.d / 2 + 1);
  }
  // 문
  g.add(door(-44, -9, 0, 3));
  g.add(door(-30, -21.5, 0, 2.4, 0xd96b88));
  g.add(door(-52, 19.95, 0, 2.6, 0x4d925c, -1));
  const hallOpen = has('hall');
  const hallDoor = door(54, -14.5, P.h, 3, hallOpen ? 0x55b66a : 0x8a3b3b);
  if (hallOpen) { hallDoor.position.x += 2.4; }
  g.add(hallDoor);
  const hallSign = makeLabel(hallOpen ? '❄️ 무더위쉼터 운영 중\n누구나 들어오세요' : '🔒 문 닫힘\n(평일 오후 미개방)', { size: 36, scale: 0.021, bg: hallOpen ? 'rgba(220,255,230,0.96)' : 'rgba(255,225,225,0.96)', border: hallOpen ? '#55b66a' : '#c0392b' });
  hallSign.position.set(54, P.h + 6.2, -13.6); g.add(hallSign);
  const counselSign = makeLabel('상담 16:00~16:30', { size: 34, scale: 0.02, bg: 'rgba(255,235,242,0.96)' });
  counselSign.position.set(-30, 7, -20.8); g.add(counselSign);
  const shelterSign = makeLabel('❄️ 무더위쉼터 (냉방 · 누구나)', { size: 34, scale: 0.02, bg: 'rgba(225,250,225,0.96)' });
  shelterSign.position.set(-52, 7.5, 19.5); g.add(shelterSign);
  const clinicSign = makeLabel('← 읍내 보건지소 (버스로 15분)\n보행로 없음', { size: 34, scale: 0.021, bg: 'rgba(220,240,255,0.96)', border: '#4a85b8' });
  clinicSign.position.set(-64, 5, 12); g.add(clinicSign);

  // 정류장
  const busStr = R.fmt(R.busMinutes(picks));
  if (has('stop')) {
    g.add(busStop(R.PLACES.newstop, { title: '🚏 새 정류장', sub: `막차 ${busStr}`, highlight: true }));
    const old = makeLabel('⚠️ 정류장이 옮겨졌어요\n주택가 아래 새 정류장으로', { size: 34, scale: 0.021, bg: 'rgba(255,240,210,0.96)', border: '#e0a426' });
    old.position.set(0, 4.5, 1); g.add(old);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3, 8), makeMat(0x8b8f96));
    pole.position.set(0, 1.5, 1); g.add(pole);
  } else {
    g.add(busStop(R.PLACES.stop, { title: '🚏 마을 정류장', sub: `막차 ${busStr}` }));
  }
  // ── 정책에 따라 달라지는 주민 모습 (판정과 같은 picks 사용) ──
  const vill = (x, z, ry, o) => {
    const p = buildNPC({ id: 'v', name: o.name || '주민', cloth: o.cloth ?? 0x9ec5e8, acc: o.acc ?? 0x5a6a7a, elder: !!o.elder });
    p.scale.setScalar(2.0); p.position.set(x, R.heightAt(x, z) + (o.sit ? -0.55 : 0), z); p.rotation.y = ry;
    p.userData.vill = true;
    g.add(addShadow(p)); return p;
  };
  const spots = {};
  const stopP = has('stop') ? R.PLACES.newstop : R.PLACES.stop;
  if (has('late')) {
    // 늦춘 막차를 기다리는 주민·학생 (시간표가 맞으니 이용하는 사람이 생겨요)
    vill(stopP.x - 2.5, stopP.z + 1.8, Math.PI, { name: '하교생', cloth: 0x3b4f8a, acc: 0x2b3555 });
    vill(stopP.x + 2.2, stopP.z + 2.0, Math.PI, { name: '할아버지', cloth: 0x9a9a9a, acc: 0x555555, elder: true });
    const tt = makeLabel('🕓 막차 시간표가 바뀌었어요\n16:20에서 16:40으로', { size: 32, scale: 0.019, bg: 'rgba(255,246,220,0.97)', border: '#e07a5f' });
    tt.position.set(stopP.x + 4.5, R.heightAt(stopP.x, stopP.z) + 3.4, stopP.z + 1.2); g.add(tt);
    spots.late = [stopP.x, stopP.z];
  }
  if (has('stop')) spots.stop = [R.PLACES.newstop.x, R.PLACES.newstop.z];
  if (has('hall')) {
    // 시원한 실내 빛 + 쉬러 온 어르신들
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 3.6), new THREE.MeshBasicMaterial({ color: 0x9fe3ff, transparent: true, opacity: 0.55, depthWrite: false }));
    glow.position.set(54, P.h + 2.1, -14.4); g.add(glow);
    vill(51.5, -11.5, 0.3, { name: '어르신', cloth: 0xc9a6e0, acc: 0x6b5a7a, elder: true });
    vill(57, -11.8, -0.4, { name: '어르신', cloth: 0xe8b4a0, acc: 0x5a4a3a, elder: true });
    const ac = makeLabel('❄️ 시원해요 · 물 드세요', { size: 30, scale: 0.017, bg: 'rgba(225,248,255,0.97)', border: '#4aa3d8' });
    ac.position.set(54, P.h + 4.2, -11.6); g.add(ac);
    spots.hall = [54, -12];
  }
  if (has('shade')) {
    // 벤치에서 쉬어 가는 주민
    const [bx, bz] = R.SHADE_BENCHES[0];
    vill(bx - 0.6, bz + 0.2, Math.PI, { name: '주민', cloth: 0xf2c46b, acc: 0x6a5a3a, elder: true, sit: true });
    const [cx, cz] = R.SHADE_BENCHES[1];
    vill(cx + 0.4, cz + 0.2, Math.PI, { name: '주민', cloth: 0x8fd18a, acc: 0x4a6a4a, sit: true });
    spots.shade = [28, 30];
  }
  g.userData.policySpots = spots;
  // 공고문
  const notice = has('late')
    ? makeLabel('📢 막차 시간 변경 안내\n16:20에서 16:40으로 (운행 계속)', { size: 32, scale: 0.02, bg: 'rgba(240,255,240,0.96)', border: '#2e8a55' })
    : makeLabel('📢 운행 중단 예정 공고\n16:20 버스 탑승 기록 0명', { size: 32, scale: 0.02, bg: 'rgba(255,255,255,0.96)', border: '#c0392b' });
  notice.position.set(-5, 3.6, 0.5); g.add(notice);

  // 나무
  for (const [x, z] of R.BASE_TREES) { const y = R.heightAt(x, z); const t = tree(x, z, y, 1); g.add(t); occ(t, x - 2.6, y + 1.5, z - 2.6, x + 2.6, y + 6.5, z + 2.6); }
  if (has('shade')) {
    for (const [x, z] of R.SHADE_TREES) {
      const t = tree(x, z, R.heightAt(x, z), 1.25, 0x5faa5a);
      g.add(t);
      const shade = new THREE.Mesh(new THREE.CircleGeometry(4.4, 24), new THREE.MeshBasicMaterial({ color: 0x2f5e2f, transparent: true, opacity: 0.18, depthWrite: false }));
      shade.rotation.x = -Math.PI / 2;
      shade.position.set(x, R.heightAt(x, z) + 0.15, z);
      g.add(shade);
    }
    for (const [x, z] of R.SHADE_BENCHES) g.add(bench(x, z, R.heightAt(x, z), 0));
  }
  // ── 폭염 연출 ──
  const dryMat = new THREE.MeshBasicMaterial({ color: 0xd9c48a, transparent: true, opacity: 0.55, depthWrite: false });
  for (const [x, z, r] of [[-20, 26, 7], [36, 40, 6], [-56, -20, 6], [-4, -34, 5], [62, 34, 6], [-40, 40, 5], [16, 20, 5], [30, -44, 5]]) {
    const d = new THREE.Mesh(new THREE.CircleGeometry(r, 20), dryMat);
    d.rotation.x = -Math.PI / 2; d.position.set(x, 0.03, z); g.add(d);
  }
  const heatSign = (x, z, y = 0) => {
    const sg = new THREE.Group();
    const s = makeLabel('🔥 폭염경보 35°C\n야외활동 자제 · 물 자주 마시기', { size: 34, scale: 0.021, bg: 'rgba(40,20,20,0.92)', fg: '#ffb04a', border: '#ff5a36' });
    s.position.set(x, y + 5.2, z); sg.add(s);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4, 8), makeMat(0x777777));
    pole.position.set(x, y + 2, z); sg.add(pole);
    g.add(sg); occ(sg, x - 3, y + 0.5, z - 1.5, x + 3, y + 6.8, z + 1.5);
  };
  heatSign(-8, -1); heatSign(-36, 4); heatSign(48, 26);
  // 빈 안내판(쉼터 위치 안내 없음)
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 0.12), makeMat(0xf4f1ea));
  board.position.set(41, R.PLATEAU.h + 2.2, 4.5); g.add(addShadow(board));
  const bpole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2, 6), makeMat(0x8b6b4a));
  bpole.position.set(41, R.PLATEAU.h + 1, 4.5); g.add(bpole);
  const blab = makeLabel('마을 안내판 (비어 있음)', { size: 30, scale: 0.016 });
  blab.position.set(41, R.PLATEAU.h + 3.6, 4.5); g.add(blab);
  // 체육공원 운동기구
  const park = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(3, 0.15, 0.15), makeMat(0x3aa0d8));
  bar.position.set(0, 2.2, 0); park.add(bar);
  for (const sx of [-1.5, 1.5]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.2, 8), makeMat(0x3aa0d8)); post.position.set(sx, 1.1, 0); park.add(post); }
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.08, 8, 20), makeMat(0xf2a33a));
  wheel.position.set(3, 1.2, 1); park.add(wheel);
  const wpost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 8), makeMat(0x888888));
  wpost.position.set(3, 0.6, 0.9); park.add(wpost);
  park.position.set(-14, 0, -12); g.add(addShadow(park));
  const plab = makeLabel('체육공원', { size: 38, scale: 0.02 }); plab.position.set(-12, 4.4, -12); g.add(plab);
  // 아지랑이(뜨거운 공기) 판
  const hc = document.createElement('canvas'); hc.width = 64; hc.height = 128;
  const hx = hc.getContext('2d');
  for (let i = 0; i < 128; i += 8) { hx.fillStyle = `rgba(255,${200 + (i % 3) * 15},150,${0.10 + 0.08 * Math.sin(i / 9)})`; hx.fillRect(0, i, 64, 4); }
  const htex = new THREE.CanvasTexture(hc); htex.wrapS = htex.wrapT = THREE.RepeatWrapping; htex.repeat.set(3, 1);
  const hmat = new THREE.MeshBasicMaterial({ map: htex, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const hazes = [];
  const hazeAt = (x, z, w, rotY) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.6), hmat); m.position.set(x, 1.4, z); m.rotation.y = rotY; g.add(m); hazes.push(m); };
  if (!has('shade')) { hazeAt(40, 30.5, 22, 0); hazeAt(16, 30.5, 22, 0); hazeAt(2, 18, 14, Math.PI / 2); }
  hazeAt(-30, 7, 30, 0); hazeAt(-60, 37, 26, 0); hazeAt(20, 37, 30, 0); hazeAt(7.5, 22, 20, Math.PI / 2);
  g.userData.haze = htex;
  // 큰 해
  const sc = document.createElement('canvas'); sc.width = sc.height = 256;
  const sx2 = sc.getContext('2d');
  const grd = sx2.createRadialGradient(128, 128, 10, 128, 128, 128);
  grd.addColorStop(0, 'rgba(255,255,235,1)'); grd.addColorStop(0.25, 'rgba(255,236,170,0.9)'); grd.addColorStop(1, 'rgba(255,200,120,0)');
  sx2.fillStyle = grd; sx2.fillRect(0, 0, 256, 256);
  const sunTex = new THREE.CanvasTexture(sc);
  const sunSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true, depthWrite: false, fog: false }));
  sunSpr.scale.set(140, 140, 1); sunSpr.position.set(-330, 260, 240); g.add(sunSpr);

  // 옥수수밭·장식
  const cornMat = makeMat(0xd7c45a);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 8; j++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 2.2, 6), cornMat);
    c.position.set(-62 + j * 2.2, 1.1, -42 + i * 2.2); g.add(c);
  }
  return g;
}

// ───────── 대회의장 ─────────
export const HALL = { r: 30 };
export function boothPos(i) {
  const a = Math.PI / 4 + i * Math.PI / 2;
  return { x: Math.cos(a) * 15, z: Math.sin(a) * 15 };
}
export function tablePos(g, groups) {
  const a = -Math.PI / 2 + (g + 0.5) * (Math.PI * 2 / groups);
  return { x: Math.cos(a) * 24, z: Math.sin(a) * 24 };
}
export function buildHall(groups = 4, title = '마을 주민 대회의장') {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(HALL.r + 2, 64), makeMat(0xe9c99a, { roughness: 0.8 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const rug = new THREE.Mesh(new THREE.RingGeometry(8, 20, 64), makeMat(0xb94a48, { roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.y = 0.03; rug.receiveShadow = true; g.add(rug);
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), makeMat(0x9fd98a, { roughness: 1 }));
  outside.rotation.x = -Math.PI / 2; outside.position.y = -0.05; g.add(outside);
  // 벽 기둥
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 5, 10), makeMat(0xfff4e2));
    col.position.set(Math.cos(a) * (HALL.r + 1), 2.5, Math.sin(a) * (HALL.r + 1));
    g.add(addShadow(col));
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(HALL.r + 1, 0.45, 8, 64), makeMat(0xd96b4f));
  ring.rotation.x = Math.PI / 2; ring.position.y = 5.1; g.add(ring);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(HALL.r + 1.2, HALL.r + 1.2, 2.2, 64, 1, true), makeMat(0xf6dcc0, { roughness: 0.9 }));
  wall.material.side = THREE.DoubleSide; wall.position.y = 1.1; g.add(wall);
  // 가운데 무대
  const stage = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.4, 0.7, 40), makeMat(0xffe8a8));
  stage.position.y = 0.35; g.add(addShadow(stage));
  const banner = makeLabel(title, { size: 60, scale: 0.021, bg: 'rgba(255,248,232,0.97)', border: '#d96b4f' });
  banner.position.set(0, 12, -HALL.r + 2); g.add(banner);

  // 큰 화면 (투표 현황)
  const sc = document.createElement('canvas');
  sc.width = 1024; sc.height = 512;
  const screenTex = new THREE.CanvasTexture(sc);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(20, 10), new THREE.MeshBasicMaterial({ map: screenTex }));
  screen.position.set(0, 6.5, -HALL.r + 0.6);
  g.add(screen);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(21, 11, 0.4), makeMat(0x3b3f46));
  frame.position.set(0, 6.5, -HALL.r + 0.3); g.add(frame);

  // 투표 부스
  const booths = POLICY_IDS.map((id, i) => {
    const p = boothPos(i);
    const pol = POLICIES[id];
    const bg = new THREE.Group();
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.25, 36), makeMat(pol.badgeColor, { emissive: pol.badgeColor, emissiveIntensity: 0.15 }));
    pad.position.y = 0.13; bg.add(pad);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.2, 0.4), makeMat(0x6b5a48));
    post.position.set(0, 1.6, -3.4); bg.add(post);
    const board = makeLabel(`${pol.label}`, { size: 40, scale: 0.016, bg: 'rgba(255,255,255,0.97)', border: pol.badgeColor });
    board.position.set(0, 4.4, -3.4); bg.add(board);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1, 1.4), makeMat(pol.badgeColor, { emissive: pol.badgeColor, emissiveIntensity: 0.3 }));
    bar.position.set(2.6, 0.5, -2.6); bar.scale.y = 0.05; bg.add(bar);
    const cnt = makeLabel('0표', { size: 44, scale: 0.016 });
    cnt.position.set(2.6, 1.8, -2.6); bg.add(cnt);
    bg.position.set(p.x, 0, p.z);
    bg.lookAt(0, 0, 0); // +z가 무대 쪽 → 간판(뒤쪽)이 가운데를 바라봄
    g.add(addShadow(bg));
    return { id, x: p.x, z: p.z, group: bg, bar, cnt, pad, value: -1 };
  });

  // 모둠 탁자
  const tables = [];
  for (let k = 0; k < groups; k++) {
    const p = tablePos(k, groups);
    const tg = new THREE.Group();
    const top = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.25, 24), makeMat(0xc98b52));
    top.position.y = 1.4; tg.add(top);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, 1.4, 10), makeMat(0x7a5236));
    leg.position.y = 0.7; tg.add(leg);
    const flag = makeLabel(`${k + 1}모둠`, { size: 48, scale: 0.015, bg: GROUP_COLORS[k % GROUP_COLORS.length], fg: '#fff' });
    flag.position.y = 3.2; tg.add(flag);
    tg.position.set(p.x, 0, p.z);
    g.add(addShadow(tg));
    tables.push({ x: p.x, z: p.z });
  }
  // 모둠별 증거 사진 판 (탁자 뒤, 가운데를 바라봄)
  const boards = [];
  for (let k = 0; k < groups; k++) {
    const a = -Math.PI / 2 + (k + 0.5) * (Math.PI * 2 / groups);
    const bc = document.createElement('canvas'); bc.width = 512; bc.height = 320;
    const bt = new THREE.CanvasTexture(bc); bt.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 4), new THREE.MeshBasicMaterial({ map: bt }));
    m.position.set(Math.cos(a) * 28.2, 3.2, Math.sin(a) * 28.2);
    m.lookAt(0, 3.2, 0);
    g.add(m);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.4, 0.2), makeMat(0x8a5a3b));
    fr.position.copy(m.position).multiplyScalar(1.006); fr.position.y = 3.2; fr.lookAt(0, 3.2, 0); g.add(fr);
    boards.push({ canvas: bc, tex: bt, sig: '' });
  }
  // 적극적인 건강권 찾기 6단계 기둥 (순서를 섞어 배치)
  const order = [3, 0, 5, 1, 4, 2];
  const pillars = order.map((si, k) => {
    const a = Math.PI / 6 + k * Math.PI / 3;
    const x = Math.cos(a) * 10.5, z = Math.sin(a) * 10.5;
    const pg = new THREE.Group();
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 3.2, 14), makeMat(0xfff4e2));
    col.position.y = 1.6; pg.add(col);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.3, 14), makeMat(0x9aa7b8, { emissive: 0x000000 }));
    cap.position.y = 3.35; pg.add(cap);
    const lab = makeLabel(STEPS6[si].name, { size: 34, scale: 0.016, bg: 'rgba(255,255,255,0.95)', border: '#7b6fd0' });
    lab.position.y = 4.4; pg.add(lab);
    pg.position.set(x, 0, z);
    g.add(addShadow(pg));
    return { step: si, x, z, cap, group: pg, done: false };
  });
  return { group: g, booths, tables, boards, pillars, screen: { canvas: sc, tex: screenTex } };
}

export function drawHallScreen(screen, title, rows, foot = '', question = '') {
  const c = screen.canvas;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1f2a33'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#ffe8a8';
  ctx.font = '800 46px "Malgun Gothic","Apple SD Gothic Neo",sans-serif';
  ctx.fillText(title, 36, 64);
  let top = 100;
  if (question) {
    ctx.fillStyle = '#2b3d4d'; ctx.fillRect(24, 84, c.width - 48, 92);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 32px "Malgun Gothic","Apple SD Gothic Neo",sans-serif';
    const words = ('💬 ' + question).split(' ');
    let line = '', ly = 122;
    for (const w of words) {
      if (ctx.measureText(line + w).width > c.width - 90 && line) { ctx.fillText(line, 40, ly); line = ''; ly += 40; }
      line += w + ' ';
    }
    ctx.fillText(line, 40, ly);
    top = 190;
  }
  const max = Math.max(1, ...rows.map(r => r.value));
  const gap = question ? 62 : 82;
  rows.forEach((r, i) => {
    const y = top + i * gap;
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 32px "Malgun Gothic","Apple SD Gothic Neo",sans-serif';
    ctx.fillText(r.label, 36, y + 40);
    const bw = 470 * (r.value / max);
    ctx.fillStyle = r.color;
    ctx.fillRect(470, y + 10, Math.max(6, bw), 44);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${r.value}표`, 480 + Math.max(6, bw) + 8, y + 42);
  });
  if (foot) {
    ctx.fillStyle = '#b9d7ff';
    ctx.font = '600 28px "Malgun Gothic","Apple SD Gothic Neo",sans-serif';
    ctx.fillText(foot, 36, c.height - 26);
  }
  screen.tex.needsUpdate = true;
}

// ───────── 아바타 ─────────
// 2.5D 일러스트 캐릭터 (4방향 시트가 있으면)
function makeBillboard(sh, height = 3.4, ringColor = '#ff7468') {
  const g = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.06; g.add(shadow);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.25, 32), makeMat(ringColor, { emissive: ringColor, emissiveIntensity: 0.5 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  const mat = new THREE.SpriteMaterial({ map: sh.tex.front, transparent: true, alphaTest: 0.08 });
  const walkU = addWalkShader(mat, sh.leg?.front ?? 0.16);
  const spr = new THREE.Sprite(mat);
  spr.center.set(0.5, 0.02);
  spr.scale.set(height * sh.aspect.front, height, 1);
  g.add(spr);
  g.userData.bb = { spr, sh, height, dir: 'front', walkU, shadow };
  g.userData.baseRing = ring;
  g.userData.actor = spr;
  return g;
}
// ───────── 걷기 셰이더: 한 장짜리 그림에서 다리만 움직여요 ─────────
// 앞·뒤 모습: 왼다리·오른다리를 번갈아 들어 올림 / 옆모습: 두 다리를 가위처럼 앞뒤로 벌림
function addWalkShader(mat, leg) {
  const u = { uPh: { value: 0 }, uAmp: { value: 0 }, uLeg: { value: leg }, uMode: { value: 0 }, uLift: { value: 0.11 }, uSwing: { value: 0.07 } };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform float uPh, uAmp, uLeg, uMode, uLift, uSwing;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec2 wuv = vMapUv;
  vec4 sampledDiffuseColor;
  if (uAmp > 0.001 && wuv.y < uLeg) {
    float k = clamp((uLeg - wuv.y) / uLeg, 0.0, 1.0);
    if (uMode < 0.5) {
      float s = sin(uPh);
      float lift = mix(max(0.0, -s), max(0.0, s), step(wuv.x, 0.5)) * uAmp * uLift;
      vec2 u2 = vec2(wuv.x, wuv.y - lift * k);
      sampledDiffuseColor = u2.y < 0.0 ? vec4(0.0) : texture2D(map, u2);
    } else {
      float sw = sin(uPh) * uAmp * uSwing * k;
      vec2 ua = vec2(wuv.x + sw, wuv.y), ub = vec2(wuv.x - sw, wuv.y);
      vec4 ca = (ua.x < 0.0 || ua.x > 1.0) ? vec4(0.0) : texture2D(map, ua);
      vec4 cb = (ub.x < 0.0 || ub.x > 1.0) ? vec4(0.0) : texture2D(map, ub);
      sampledDiffuseColor = ca.a >= cb.a ? ca : cb;
    }
  } else sampledDiffuseColor = texture2D(map, wuv);
  diffuseColor *= sampledDiffuseColor;
#endif`);
  };
  mat.customProgramCacheKey = () => 'walk-v1';
  return u;
}
export function makeAvatar(roleIndex, tag, groupIdx, scale = 2.1) {
  const root = new THREE.Group();
  const sh = getSheet(ROLE_SHEET_KEYS[roleIndex]);
  const ringCol = groupIdx != null ? GROUP_COLORS[groupIdx % GROUP_COLORS.length] : ROLES[roleIndex].accentColor;
  const ch = sh ? makeBillboard(sh, roleIndex === 2 ? 3.2 : 3.4, ringCol) : buildCharacter(roleIndex);
  if (!sh) ch.scale.setScalar(scale);
  root.add(ch);
  if (sh) root.userData.bb = ch.userData.bb;
  if (groupIdx != null && !sh) {
    const ring = ch.userData.baseRing;
    if (ring) ring.material = makeMat(GROUP_COLORS[groupIdx % GROUP_COLORS.length], { emissive: GROUP_COLORS[groupIdx % GROUP_COLORS.length], emissiveIntensity: 0.5 });
  }
  if (tag) {
    const lab = makeLabel(tag, { size: 38, scale: 0.016, bg: groupIdx != null ? GROUP_COLORS[groupIdx % GROUP_COLORS.length] : 'rgba(255,255,255,0.95)', fg: groupIdx != null ? '#fff' : '#333', depthTest: false, renderOrder: 9 });
    lab.position.y = sh ? 4.2 : 3.9;
    root.add(lab);
    root.userData.tag = lab;
  }
  root.userData.actor = ch.userData.actor;
  root.userData.limbs = ch.userData.limbs;
  root.userData.phase = Math.random() * 6;
  root.userData.gait = roleIndex === 1 ? 'elder' : roleIndex === 2 ? 'wheel' : 'kid';
  return root;
}

const DIRS = ['front', 'right', 'back', 'left'];
// 걸음걸이: 보폭(한 걸음에 가는 거리), 몸 흔들림, 통통 튀는 높이
const GAITS = {
  kid:   { stride: 1.9, tilt: 0.07, bob: 0.16, lift: 0.11, swing: 0.075, squash: 0.04 },
  elder: { stride: 0.85, tilt: 0.10, bob: 0.05, lift: 0.06, swing: 0.045, squash: 0.02 },
  wheel: { stride: 2.4, tilt: 0.02, bob: 0.025, lift: 0, swing: 0, squash: 0.01 },
  adult: { stride: 1.6, tilt: 0.05, bob: 0.10, lift: 0.09, swing: 0.06, squash: 0.03 }
};
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export function animateAvatar(av, moving, dt) {
  const actor = av.userData.actor;
  if (!actor) return;
  const U = av.userData;
  const G = GAITS[U.gait || 'kid'];
  dt = Math.min(dt, 0.1);
  // 1) 이동 거리로 걸음 박자를 정해요 (발이 미끄러지지 않게)
  const wp = av.getWorldPosition(_wp);
  let dist = 0;
  if (U.lastX != null) dist = Math.hypot(wp.x - U.lastX, wp.z - U.lastZ);
  if (dist > 3) dist = 0; // 순간이동은 무시
  U.lastX = wp.x; U.lastZ = wp.z;
  const walking = moving && dist > 0.0005;
  // 2) 걷기 정도를 부드럽게 올리고 내려요 (멈출 때 뚝 끊기지 않게)
  U.amp = (U.amp || 0) + ((walking ? 1 : 0) - (U.amp || 0)) * (1 - Math.exp(-(walking ? 12 : 8) * dt));
  if (walking) U.phase += dist / G.stride * Math.PI;
  else U.phase += dt * 1.6 * (1 - U.amp); // 가만히 있을 때는 숨쉬기 박자
  const ph = U.phase, amp = U.amp;
  // 3) 몸 방향은 부드럽게 돌려요
  const target = av.rotation.y;
  if (U.yawVis == null) U.yawVis = target;
  U.yawVis += angDiff(target, U.yawVis) * (1 - Math.exp(-14 * dt));
  const bb = U.bb;
  if (bb) {
    // 카메라 기준 방향 그림 고르기 (경계에서 깜빡이지 않게 여유를 둠)
    let a = (U.yawVis + (av.parent?.rotation?.y || 0)) - CAM.yaw;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    const curIdx = DIRS.indexOf(bb.dir);
    const off = Math.abs(angDiff(a, curIdx * Math.PI / 2));
    if (off > Math.PI / 4 + 0.18) {
      const idx = Math.round(a / (Math.PI / 2));
      const dir = DIRS[((idx % 4) + 4) % 4];
      if (dir !== bb.dir) {
        bb.dir = dir;
        bb.spr.material.map = bb.sh.tex[dir];
        bb.spr.material.needsUpdate = true;
        bb.turn = 1; // 돌아설 때 살짝 좁아졌다 펴지기
      }
    }
    bb.turn = Math.max(0, (bb.turn || 0) - dt * 7);
    const side = bb.dir === 'left' || bb.dir === 'right';
    const w = bb.walkU;
    if (w) {
      w.uPh.value = ph; w.uAmp.value = amp;
      w.uMode.value = side ? 1 : 0;
      w.uLeg.value = bb.sh.leg ? (side ? bb.sh.leg.side : bb.sh.leg[bb.dir] ?? bb.sh.leg.front) : 0.16;
      w.uLift.value = G.lift; w.uSwing.value = G.swing;
    }
    const step = Math.abs(Math.sin(ph));
    const bob = amp * step * G.bob + (1 - amp) * Math.sin(ph) * 0.015;
    const contact = amp * (1 - step); // 발이 땅에 닿는 순간
    const squash = 1 - contact * G.squash + (1 - amp) * Math.sin(ph) * 0.006;
    const asp = bb.sh.aspect[bb.dir];
    const turnW = 1 - Math.sin(bb.turn * Math.PI) * 0.18;
    bb.spr.position.y = bob;
    bb.spr.scale.set(bb.height * asp * turnW / squash, bb.height * squash, 1);
    // 걸음마다 좌우로 살짝 흔들리기(옆모습은 앞으로 기울기)
    const lean = side ? (bb.dir === 'right' ? -1 : 1) * amp * 0.06 : 0;
    bb.spr.material.rotation = Math.sin(ph) * G.tilt * amp + lean;
    if (bb.shadow) { const sc = 1 - bob * 0.9; bb.shadow.scale.set(sc, sc, sc); }
    return;
  }
  // 그림이 없을 때(3D 기본 캐릭터)
  av.rotation.y = U.yawVis;
  actor.position.y = amp * Math.abs(Math.sin(ph)) * 0.05;
  const L = U.limbs;
  if (L && L.legL) {
    const sw = Math.sin(ph) * 0.6 * amp;
    L.legL.rotation.x = sw; L.legR.rotation.x = -sw;
    if (L.armL && !L.armL.userData.fixed) { L.armL.rotation.x = -sw * 0.8; L.armR.rotation.x = sw * 0.8; }
  }
  actor.rotation.z = Math.sin(ph) * 0.04 * amp;
}
const _wp = new THREE.Vector3();

export function makeEmoteSprite(emoji) {
  return makeLabel(emoji, { size: 64, scale: 0.022, bg: 'rgba(255,255,255,0.95)', depthTest: false, renderOrder: 10 });
}

export function makeBeacon(color = '#ffcf3f') {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.9, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.2; g.add(ring);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.8, 4), new THREE.MeshBasicMaterial({ color }));
  arrow.rotation.x = Math.PI; arrow.position.y = 7; g.add(arrow);
  g.userData.arrow = arrow;
  g.userData.ring = ring;
  return g;
}

export { ROLES };


// ───────── 탐정 미션 소품 ─────────
export function makeScroll() {
  const g = new THREE.Group();
  const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.6, 12), makeMat(0xfff1c9, { emissive: 0xffd36b, emissiveIntensity: 0.35 }));
  paper.rotation.z = Math.PI / 2; g.add(paper);
  for (const sx of [-0.85, 0.85]) {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 12), makeMat(0x8a5a3b));
    k.rotation.z = Math.PI / 2; k.position.x = sx; g.add(k);
  }
  const lab = makeLabel('📜 법전 페이지', { size: 34, scale: 0.016, bg: 'rgba(255,248,220,0.95)', border: '#d9a734' });
  lab.position.y = 1.6; g.add(lab);
  const glow = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.7, 30), new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = -1.85; g.add(glow);
  g.userData.spin = paper;
  return g;
}
export function makeNPCAvatar(n, label) {
  const root = new THREE.Group();
  const sh = getSheet(n.id);
  if (sh) {
    const bbg = makeBillboard(sh, n.elder ? 3.1 : 3.4, '#4fa3e0');
    root.add(bbg);
    root.userData.bb = bbg.userData.bb;
    root.userData.actor = bbg.userData.actor;
    root.userData.phase = Math.random() * 6;
    const lab0 = makeLabel(label, { size: 34, scale: 0.016, bg: 'rgba(255,255,255,0.95)', border: '#4fa3e0' });
    lab0.position.y = 4.3; root.add(lab0);
    return root;
  }
  const p = buildNPC(n);
  p.scale.setScalar(2.1);
  root.add(p);
  const lab = makeLabel(label, { size: 34, scale: 0.016, bg: 'rgba(255,255,255,0.95)', border: '#4fa3e0' });
  lab.position.y = 4.1; root.add(lab);
  root.userData.limbs = p.userData.limbs;
  root.userData.actor = p;
  root.userData.phase = Math.random() * 6;
  return root;
}
export function makeMarker(text, color = '#4fa3e0') {
  const g = new THREE.Group();
  const lab = makeLabel(text, { size: 34, scale: 0.016, bg: 'rgba(255,255,255,0.95)', border: color });
  lab.position.y = 3.2; g.add(lab);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.8, 30), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.2; g.add(ring);
  g.userData.ring = ring;
  return g;
}
export function buildCar(color = 0xe05a4a) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.1, 2), makeMat(color, { metalness: 0.2, roughness: 0.4 }));
  body.position.y = 0.9; g.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 1.8), makeMat(0xdff7ff, { roughness: 0.2 }));
  cabin.position.set(-0.2, 1.8, 0); g.add(cabin);
  for (const [x, z] of [[-1.3, 1], [1.3, 1], [-1.3, -1], [1.3, -1]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 12), makeMat(0x2b2b2b));
    w.rotation.x = Math.PI / 2; w.position.set(x, 0.45, z); g.add(w);
  }
  return addShadow(g);
}

// ───────── 캐릭터 가림 방지: 카메라와 캐릭터 사이 물체를 반투명하게 ─────────
// 재질을 공유하는 다른 물체까지 투명해지지 않도록, 가리는 물체만 재질을 복제해서 써요.
const _ray = new THREE.Ray(), _hit = new THREE.Vector3(), _tgt = new THREE.Vector3(), _inner = new THREE.Box3();
function setFade(obj, f) {
  obj.traverse(m => {
    if (!m.material || m.userData.noFade) return;
    if (f >= 0.999) {
      if (m.userData.origMat) { m.material.dispose(); m.material = m.userData.origMat; delete m.userData.origMat; }
      return;
    }
    if (!m.userData.origMat) {
      m.userData.origMat = m.material;
      m.material = m.material.clone();
      m.material.transparent = true;
      m.material.depthWrite = false;
    }
    m.material.opacity = (m.userData.origMat.opacity ?? 1) * f;
  });
}
export function updateOcclusion(camera, world, target, dt) {
  const list = world?.children?.[0]?.userData?.occluders;
  if (!list) return;
  _tgt.set(target.x, target.y + 1.6, target.z);
  _ray.origin.copy(camera.position);
  _ray.direction.copy(_tgt).sub(camera.position);
  const dist = _ray.direction.length();
  _ray.direction.normalize();
  for (const o of list) {
    const box = o.userData.occBox;
    const camIn = box.containsPoint(camera.position); // 카메라가 건물·나무 안에 들어간 경우도 투명하게
    const hit = !camIn && _ray.intersectBox(box, _hit);
    // 캐릭터가 벽에 바짝 붙어도 가려지면 투명하게 (여유 1m를 뺀 실제 크기로 판단)
    _inner.copy(box).expandByScalar(-1.05);
    const blocking = (camIn || (!!hit && camera.position.distanceTo(_hit) < dist - 0.6)) && !_inner.containsPoint(_tgt);
    const goal = blocking ? 0.25 : 1;
    const cur = o.userData.fade ?? 1;
    if (Math.abs(cur - goal) < 0.01) continue;
    const next = cur + (goal - cur) * Math.min(1, dt * 8);
    o.userData.fade = Math.abs(next - goal) < 0.02 ? goal : next;
    setFade(o, o.userData.fade);
  }
}
