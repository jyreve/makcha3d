// 막차가 떠나기 전에 3D — 교실 서버 (선생님 PC에서 실행, 인터넷 없이 같은 와이파이로 접속)
// 수업 기록 규칙은 roomLogic.js 하나로 Firebase 버전과 똑같이 처리해요.
import http from 'node:http';
import os from 'node:os';
import { readFile, readdir } from 'node:fs/promises';
import { randomBytes, createHash } from 'node:crypto';
import { extname } from 'node:path';
import { applyAction, roomView, newRoom, normalizeRoom, sanitizeText, TAG_IDS } from './roomLogic.js';

const rooms = new Map(); // code → { core, seen, pos, photos }
const rand = n => randomBytes(n).toString('hex');
const sha = s => createHash('sha256').update(String(s)).digest('hex');
const fail = (message, extra = {}) => { const e = new Error(message); Object.assign(e, extra); throw e; };
const clone = o => JSON.parse(JSON.stringify(o));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml'
};
const CODE_FILES = ['world.js', 'scenes.js', 'net.js', 'roomLogic.js', 'firebase-config.js', 'index.html', 'style.css', 'main.js', 'scene3d.js', 'rules.js',
  'characters.js', 'gameData.js', 'content.js', 'assets.js', 'proposal.js', 'sound.js', 'ending.js', 'vendor/three.module.min.js'];

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}
async function listAssets() {
  const found = [];
  async function walk(dir, prefix) {
    let entries = [];
    try { entries = await readdir(new URL(dir, import.meta.url), { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isDirectory()) await walk(`${dir}${e.name}/`, `${prefix}${e.name}/`);
      else if (/\.(png|jpe?g|webp)$/i.test(e.name)) found.push(prefix + e.name);
    }
  }
  await walk('./assets/', '');
  return found;
}
const auxOf = s => ({ seen: s.seen, pos: s.pos, photos: Object.fromEntries(Object.entries(s.photos).map(([k, l]) => [k, l.map(p => ({ spot: p.spot, tag: p.tag, ok: p.ok, at: p.at }))])) });

// 실패하면 방 기록을 바꾸지 않아요(복사본에서 처리 후 성공하면 바꿔 끼움)
function mutate(s, data, extraAux) {
  const r = normalizeRoom(clone(s.core));
  const out = applyAction(r, data, { ...auxOf(s), ...extraAux });
  s.core = r;
  return out;
}

async function handleApi(req) {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 200000) fail('입력 내용이 너무 길어요.'); }
  let data;
  try { data = JSON.parse(raw || '{}'); } catch { fail('잘못된 요청 형식이에요.'); }
  const act = data.action;
  if (act === 'info') return { lan: lanAddresses(), port: PORT, assets: await listAssets() };

  if (act === 'create') {
    let code;
    do { code = rand(3).toUpperCase(); } while (rooms.has(code));
    const key = rand(16);
    rooms.set(code, { core: newRoom(code, sha(key), data.groups), seen: {}, pos: {}, photos: {} });
    return { code, key, teacher: true, groups: rooms.get(code).core.groups };
  }

  const code = String(data.code || '').trim().toUpperCase();
  const s = rooms.get(code);
  if (!s) fail('방 코드를 찾을 수 없어요. 코드를 다시 확인해 주세요.');
  const keyHash = data.key ? sha(data.key) : null;

  if (['seatmap', 'reclaimable'].includes(act)) return applyAction(normalizeRoom(clone(s.core)), data, auxOf(s));
  if (act === 'join') {
    const key = rand(16);
    const r = mutate(s, data, { newKey: key, newKeyHash: sha(key) });
    s.seen[r.seat] = Date.now();
    return r;
  }
  const core = normalizeRoom(clone(s.core));
  const teacher = keyHash === core.keyHash;
  const seat = core.members[keyHash]?.seat;
  if (!teacher && seat == null) fail('입장 정보가 만료되었거나 방이 초기화되었어요.');

  if (act === 'sync') {
    if (seat != null) {
      s.seen[seat] = Date.now();
      const p = data.pos;
      if (p) {
        const num = (v, lim) => Math.max(-lim, Math.min(lim, Number(v) || 0));
        const emote = p.emote && ['👍', '❓', '💡', '😢', '😄', '✋'].includes(p.emote) ? p.emote : null;
        const prev = s.pos[seat];
        s.pos[seat] = { x: num(p.x, 200), z: num(p.z, 200), ry: num(p.ry, 10), mv: !!p.mv, scene: sanitizeText(p.scene, 12),
          emote: emote || prev?.emote || null, emoteAt: emote ? Date.now() : (prev?.emoteAt || 0) };
      }
    }
    return roomView(core, keyHash, auxOf(s));
  }
  if (act === 'photo') {
    if (seat == null) fail('학생만 사진을 올릴 수 있어요.');
    const d = String(data.data || '');
    if (!d.startsWith('data:image/jpeg;base64,') || d.length > 90000) fail('사진을 저장할 수 없어요.');
    const spot = sanitizeText(data.spot, 20);
    const entry = { spot, tag: TAG_IDS.includes(data.tag) ? data.tag : 'move', ok: !!data.ok, what: sanitizeText(data.what, 60), data: d, at: Date.now() };
    const list = s.photos[seat] || (s.photos[seat] = []);
    const idx = list.findIndex(x => x.spot === spot);
    if (idx >= 0) list[idx] = entry; else list.push(entry);
    while (list.length > 4) list.shift();
    return roomView(core, keyHash, auxOf(s));
  }
  if (act === 'photos') {
    const out = [];
    for (const [k, l] of Object.entries(s.photos)) for (const p of l) out.push({ seat: +k, group: Math.floor(+k / 3), role: +k % 3, spot: p.spot, tag: p.tag, ok: p.ok, what: p.what, data: p.data });
    return { photos: out };
  }
  const v = mutate(s, data, { keyHash });
  if (act === 'moveSeat') {
    const from = Number(data.from), to = Number(data.to);
    for (const sub of ['photos', 'pos', 'seen']) { const a = s[sub][from], b = s[sub][to]; if (b === undefined) delete s[sub][from]; else s[sub][from] = b; if (a === undefined) delete s[sub][to]; else s[sub][to] = a; }
  }
  if (act === 'resetRoom') { s.pos = {}; s.photos = {}; } // 이 수업방만 (다른 방은 그대로)
  return v;
}

const PORT = Number(process.env.PORT || 3030);
const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  try {
    if (req.method === 'POST' && urlPath === '/api') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(await handleApi(req)));
      return;
    }
    if (req.method === 'GET') {
      if (urlPath === '/') urlPath = '/index.html';
      const rel = urlPath.slice(1);
      const okCode = CODE_FILES.includes(rel);
      const okAsset = /^assets\/[A-Za-z0-9_\-/]+\.(png|jpe?g|webp)$/i.test(rel) && !rel.includes('..');
      if (okCode || okAsset) {
        const content = await readFile(new URL('./' + rel, import.meta.url));
        res.setHeader('Content-Type', TYPES[extname(rel).toLowerCase()] || 'application/octet-stream');
        if (okAsset) res.setHeader('Cache-Control', 'max-age=300');
        res.end(content);
        return;
      }
      if (urlPath === '/favicon.ico') { res.statusCode = 204; res.end(); return; }
    }
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Not found');
  } catch (error) {
    const notFound = error && error.code === 'ENOENT';
    res.statusCode = notFound ? 404 : 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: notFound ? '파일이 없어요.' : error.message, canForce: !!error.canForce, missingGroups: error.missingGroups }));
  }
});
server.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('  막차가 떠나기 전에 3D 서버가 켜졌어요!');
  console.log(`  선생님 컴퓨터:  http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`  학생 태블릿:    http://${ip}:${PORT}`);
  console.log('  (이 창을 닫으면 게임이 꺼져요)');
  console.log('');
});
