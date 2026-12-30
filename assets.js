// 그림 자산 불러오기 — Codex가 만든 그림이 assets/ 에 있으면 쓰고, 없으면 대체 그림을 씁니다.
import * as THREE from './vendor/three.module.min.js';

export const MAIN_KEYS = ['sora', 'oksun', 'junho'];
export const NPC_KEYS = ['pharm', 'counselor', 'schoolnurse', 'social', 'fire', 'police', 'visitnurse', 'chief', 'driver', 'grandpa'];
// 바깥 구역 퀘스트 주민
export const ZQ_KEYS = ['zq_sea', 'zq_field', 'zq_pond', 'zq_river', 'zq_forest', 'zq_west'];
export const EMOS = ['calm', 'happy', 'worried', 'sad'];
export const SCENE_KEYS = ['pharmacy', 'counsel', 'healthroom', 'center', 'fire', 'road', 'home', 'hall', 'stop', 'shelter', 'library', 'park', 'clinic', 'sea', 'field', 'pond', 'river', 'forest', 'west'];
export const CASE_KEYS = ['road', 'sns', 'treat'];
export const FACADE_KEYS = ['school', 'counsel', 'shelter', 'hall', 'houseG', 'houseJ', 'house3', 'house4', 'center', 'pharmacy', 'fire119', 'library'];
export const ENDING_KEYS = ['a', 'b', 'c', 'd', 'month', 'month_bad'];
export const OPENING_KEYS = ['1', '2', '3', '4', '5'];

export const ALL_ASSETS = [
  ...MAIN_KEYS.map(k => `chars/${k}_sheet.png`),
  ...MAIN_KEYS.flatMap(k => EMOS.map(e => `portraits/${k}_${e}.png`)),
  ...NPC_KEYS.map(k => `chars/${k}_sheet.png`),
  ...ZQ_KEYS.map(k => `chars/${k}_sheet.png`),
  'sky.png', 'title.png', 'tex/grass.png', 'tex/asphalt.png', 'tex/paving.png',
  ...SCENE_KEYS.map(k => `scenes/${k}.png`),
  ...CASE_KEYS.map(k => `cases/${k}.png`),
  'ui/law_paper.png', 'ui/steps.png',
  ...FACADE_KEYS.map(k => `facades/${k}.png`),
  ...ENDING_KEYS.map(k => `endings/${k}.png`),
  ...OPENING_KEYS.map(k => `opening/${k}.png`)
];

// 이름(…png) → 실제 경로. 가벼운 .webp가 있으면 그것을, 없으면 .png를 써요.
const have = new Map();
export function markAvailable(list) {
  const L = list || [];
  for (const n of L) if (n.endsWith('.png') && !have.has(n)) have.set(n, 'assets/' + n);
  for (const n of L) if (n.endsWith('.webp')) have.set(n.replace(/\.webp$/, '.png'), 'assets/' + n); // 가벼운 그림 우선
}
export function has(name) { return have.has(name); }
export function url(name) { return have.get(name) || null; }
const P = name => have.get(name) || 'assets/' + name;

function tryLoad(src) { return new Promise(res => { const i = new Image(); i.onload = () => res(true); i.onerror = () => res(false); i.src = src; }); }
export async function probeAll() {
  await Promise.all(ALL_ASSETS.map(async n => {
    const webp = 'assets/' + n.replace(/\.png$/, '.webp');
    if (await tryLoad(webp)) { have.set(n, webp); return; }
    if (await tryLoad('assets/' + n)) have.set(n, 'assets/' + n);
  }));
}

function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

// 투명 배경이 아니면(모서리가 불투명) 마젠타(#FF00FF)·흰색 계열 배경을 지웁니다.
function keyOut(img) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  const p = d.data;
  const at = (x, y) => (y * c.width + x) * 4;
  const corners = [at(2, 2), at(c.width - 3, 2), at(2, c.height - 3), at(c.width - 3, c.height - 3)];
  if (corners.every(i => p[i + 3] < 30)) return c; // 이미 투명
  const bg = [p[corners[0]], p[corners[0] + 1], p[corners[0] + 2]];
  const magenta = bg[0] > 180 && bg[1] < 90 && bg[2] > 180;
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i], g = p[i + 1], b = p[i + 2];
    let dist;
    if (magenta) {
      // 마젠타는 '초록이 적고 빨강·파랑이 많은' 정도로 판단
      const m = Math.min(r, b) - g;
      dist = 255 - m;
    } else dist = Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]);
    if (dist < 70) p[i + 3] = 0;
    else if (dist < 140) {
      p[i + 3] = Math.round(p[i + 3] * (dist - 70) / 70);
      if (magenta) { const avg = (r + b) / 2; p[i] = Math.min(r, g + 40, avg); p[i + 2] = Math.min(b, g + 40, avg); }
    }
  }
  ctx.putImageData(d, 0, 0);
  return c;
}

function trim(src, sx, sy, sw, sh) {
  const c = document.createElement('canvas');
  c.width = sw; c.height = sh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
  const p = ctx.getImageData(0, 0, sw, sh).data;
  let x0 = sw, y0 = sh, x1 = -1, y1 = -1;
  for (let y = 0; y < sh; y += 2) for (let x = 0; x < sw; x += 2) {
    if (p[(y * sw + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return c;
  const pad = 4;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(sw - 1, x1 + pad); y1 = Math.min(sh - 1, y1 + pad);
  const o = document.createElement('canvas');
  o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
  o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o;
}

// 캐릭터 시트: 2×2 칸 (왼쪽 위 앞모습, 오른쪽 위 오른쪽 보기, 왼쪽 아래 뒷모습, 오른쪽 아래 왼쪽 보기)
const sheets = new Map();
// 그림 아래쪽에서 '가운데에 틈이 있는 줄'(두 다리 사이)이 이어지는 높이를 찾아요. 못 찾으면 기본값.
export function legBand(cv) {
  try {
    const w = cv.width, h = cv.height;
    const d = cv.getContext('2d').getImageData(0, 0, w, h).data;
    const a = (x, y) => d[(y * w + x) * 4 + 3] > 60;
    const gapRow = y => {
      let left = -1, right = -1;
      for (let x = 0; x < w; x++) if (a(x, y)) { left = x; break; }
      for (let x = w - 1; x >= 0; x--) if (a(x, y)) { right = x; break; }
      if (left < 0 || right - left < w * 0.12) return false;
      const c0 = Math.floor(left + (right - left) * 0.35), c1 = Math.ceil(left + (right - left) * 0.65);
      let run = 0;
      for (let x = c0; x <= c1; x++) { if (!a(x, y)) { run++; if (run >= Math.max(2, w * 0.012)) return true; } else run = 0; }
      return false;
    };
    let top = -1, miss = 0, started = false;
    for (let y = h - 1; y > h * 0.55; y--) {
      if (gapRow(y)) { started = true; top = y; miss = 0; }
      else if (started) { if (++miss > Math.max(3, h * 0.015)) break; }
      else if (y < h * 0.9) break;
    }
    if (top < 0) return 0.16;
    return Math.max(0.08, Math.min(0.34, (h - top) / h));
  } catch { return 0.16; }
}
export async function loadSheet(key) {
  const name = `chars/${key}_sheet.png`;
  if (!has(name)) return null;
  if (sheets.has(key)) return sheets.get(key);
  try {
    const img = await loadImage(P(name));
    const k = keyOut(img);
    const w = k.width / 2, h = k.height / 2;
    const cells = { front: trim(k, 0, 0, w, h), right: trim(k, w, 0, w, h), back: trim(k, 0, h, w, h), left: trim(k, w, h, w, h) };
    const out = { cells, tex: {}, url: {} };
    for (const [dir, cv] of Object.entries(cells)) {
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      out.tex[dir] = t;
      out.aspect = out.aspect || {};
      out.aspect[dir] = cv.width / cv.height;
    }
    out.url.front = cells.front.toDataURL('image/png');
    // 걷기용: 다리가 시작되는 높이(그림 아래에서부터 비율)를 자동으로 찾아요
    out.leg = { front: legBand(cells.front), back: legBand(cells.back) };
    out.leg.side = out.leg.front;
    sheets.set(key, out);
    return out;
  } catch { return null; }
}
export function sheet(key) { return sheets.get(key) || null; }
export async function loadAllSheets() {
  await Promise.all([...MAIN_KEYS, ...NPC_KEYS, ...ZQ_KEYS].map(loadSheet));
}

// 6단계 아이콘 (3×2 격자)
let stepIcons = null;
export async function loadStepIcons() {
  if (!has('ui/steps.png')) return null;
  try {
    const img = await loadImage(P('ui/steps.png'));
    const k = keyOut(img);
    const w = k.width / 3, h = k.height / 2;
    stepIcons = [];
    for (let i = 0; i < 6; i++) stepIcons.push(trim(k, (i % 3) * w, Math.floor(i / 3) * h, w, h).toDataURL('image/png'));
    return stepIcons;
  } catch { return null; }
}
export function stepIcon(i) { return stepIcons ? stepIcons[i] : null; }

// 바닥 질감
export function tiledTexture(name, rx, ry) {
  if (!has(name)) return null;
  const t = new THREE.TextureLoader().load(P(name));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// 감정 초상화: 배경을 지운 그림으로 미리 만들어 둠
const portraits = new Map();
export async function loadPortraits() {
  await Promise.all(MAIN_KEYS.flatMap(k => EMOS.map(async e => {
    const name = `portraits/${k}_${e}.png`;
    if (!has(name)) return;
    try {
      const img = await loadImage(P(name));
      const c = keyOut(img);
      portraits.set(`${k}_${e}`, c.toDataURL('image/png'));
    } catch { }
  })));
}
export function portraitURL(key, emo) { return portraits.get(`${key}_${emo}`) || null; }
