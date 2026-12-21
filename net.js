// 막차가 떠나기 전에 3D — 온라인 수업 연결 (Firebase Realtime Database)
// firebase-config.js에 설정값이 있으면 교실 서버 대신 Firebase로 방·투표·사진을 이어 줘요.
// 방 구조: rooms/{코드}/core(수업 기록) · seen/{자리}(접속 시각) · pos/{자리}(위치) · photoMeta/{자리} · photos/{자리}(사진)
import { FIREBASE_CONFIG } from './firebase-config.js';
import { applyAction, roomView, newRoom, normalizeRoom, sanitizeText, TAG_IDS } from './roomLogic.js';

export const ONLINE = !!(FIREBASE_CONFIG && FIREBASE_CONFIG.databaseURL);
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
let F = null, db = null, offset = 0;

async function init() {
  if (db) return;
  if (window.__FAKE_FB) { F = window.__FAKE_FB; db = F.getDatabase(); return; } // 점검용
  const appMod = await import(SDK + 'firebase-app.js');
  F = await import(SDK + 'firebase-database.js');
  db = F.getDatabase(appMod.initializeApp(FIREBASE_CONFIG));
  F.onValue(F.ref(db, '.info/serverTimeOffset'), s => { offset = s.val() || 0; });
}
const now = () => Date.now() + offset; // 기기마다 다른 시계를 서버 시각에 맞춰요
const fail = (m, extra = {}) => { const e = new Error(m); Object.assign(e, extra); throw e; };
const clone = v => JSON.parse(JSON.stringify(v ?? null));
function rand(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map(b => b.toString(16).padStart(2, '0')).join(''); }
async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s)));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
const P = (code, sub = '') => F.ref(db, `rooms/${code}${sub ? '/' + sub : ''}`);

// ── 방 구독(한 번 연결하면 바뀐 부분만 받아요) ──
const subs = new Map();
function watch(code) {
  if (subs.has(code)) return subs.get(code).ready;
  const s = { core: undefined, seen: {}, pos: {}, meta: {}, offs: [] };
  s.ready = new Promise(res => {
    s.offs.push(F.onValue(P(code, 'core'), snap => { s.core = snap.val(); res(); }));
  });
  s.offs.push(F.onValue(P(code, 'seen'), snap => { s.seen = snap.val() || {}; }));
  s.offs.push(F.onValue(P(code, 'pos'), snap => { s.pos = snap.val() || {}; }));
  s.offs.push(F.onValue(P(code, 'photoMeta'), snap => { s.meta = snap.val() || {}; }));
  subs.set(code, s);
  return s.ready;
}
function auxOf(s) {
  // 서버 시각 → 내 기기 시각으로 바꿔서 넘겨요
  const seen = {}, pos = {}, photos = {};
  for (const [k, t] of Object.entries(s.seen || {})) seen[k] = t - offset;
  for (const [k, p] of Object.entries(s.pos || {})) pos[k] = { ...p, emoteAt: (p.emoteAt || 0) - offset };
  for (const [k, l] of Object.entries(s.meta || {})) photos[k] = Object.values(l || {});
  return { seen, pos, photos };
}
async function room(code) {
  code = String(code || '').trim().toUpperCase();
  await watch(code);
  const s = subs.get(code);
  if (!s.core) fail('방 코드를 찾을 수 없어요. 코드를 다시 확인해 주세요.');
  return { code, s };
}

// 방 기록을 고치는 요청: 트랜잭션으로 동시에 눌러도 꼬이지 않게
async function mutate(code, s, data, extraAux) {
  let out = null, err = null;
  const res = await F.runTransaction(P(code, 'core'), cur => {
    out = null; err = null;
    const base = cur || clone(s.core);
    if (!base) { err = new Error('방 코드를 찾을 수 없어요. 코드를 다시 확인해 주세요.'); return; }
    const r = normalizeRoom(clone(base));
    try { out = applyAction(r, data, { ...auxOf(s), ...extraAux }); return r; }
    catch (e) { err = e; return; }
  });
  if (err) throw err;
  if (!res.committed) fail('잠시 후 다시 시도해 주세요.');
  s.core = res.snapshot.val();
  return out;
}

let lastPos = {}, lastSeenAt = 0;
export async function fbApi(data) {
  await init();
  const act = data.action;
  if (act === 'info') return { lan: [], port: null, assets: null, online: true };

  if (act === 'create') {
    for (let i = 0; i < 6; i++) {
      const code = rand(3).toUpperCase(), key = rand(16);
      const kh = await sha(key);
      const r = await F.runTransaction(F.ref(db, `rooms/${code}/core`), cur => (cur ? undefined : newRoom(code, kh, data.groups)));
      if (r.committed) { await watch(code); return { code, key, teacher: true, groups: r.snapshot.val().groups }; }
    }
    fail('방을 만들지 못했어요. 다시 눌러 주세요.');
  }

  const { code, s } = await room(data.code);
  const keyHash = data.key ? await sha(data.key) : null;

  if (['seatmap', 'reclaimable'].includes(act)) return applyAction(normalizeRoom(clone(s.core)), data, auxOf(s));

  if (act === 'join') {
    const key = rand(16);
    const r = await mutate(code, s, data, { newKey: key, newKeyHash: await sha(key) });
    F.set(P(code, `seen/${r.seat}`), now());
    return r;
  }

  const core = normalizeRoom(clone(s.core));
  const teacher = keyHash === core.keyHash;
  const seat = core.members[keyHash]?.seat;
  if (!teacher && seat == null) fail('입장 정보가 만료되었거나 방이 초기화되었어요.');

  if (act === 'sync') {
    if (seat != null) {
      const t = now();
      if (t - lastSeenAt > 3000) { lastSeenAt = t; F.set(P(code, `seen/${seat}`), t); }
      const p = data.pos;
      if (p) {
        const num = (v, lim) => Math.max(-lim, Math.min(lim, Number(v) || 0));
        const np = { x: num(p.x, 200), z: num(p.z, 200), ry: num(p.ry, 10), mv: !!p.mv, scene: sanitizeText(p.scene, 12) };
        const prev = lastPos[code];
        const emote = p.emote && ['👍', '❓', '💡', '😢', '😄', '✋'].includes(p.emote) ? p.emote : null;
        const changed = !prev || emote || Math.abs(prev.x - np.x) > 0.05 || Math.abs(prev.z - np.z) > 0.05 || Math.abs(prev.ry - np.ry) > 0.05 || prev.mv !== np.mv || prev.scene !== np.scene;
        if (changed || t - (prev?.t || 0) > 4000) {
          const keep = prev && !emote ? { emote: prev.emote || null, emoteAt: prev.emoteAt || 0 } : { emote, emoteAt: emote ? t : 0 };
          lastPos[code] = { ...np, ...keep, t };
          F.set(P(code, `pos/${seat}`), { ...np, ...keep });
        }
      }
    }
    return roomView(core, keyHash, auxOf(s));
  }

  if (act === 'photo') {
    if (seat == null) fail('학생만 사진을 올릴 수 있어요.');
    const d = String(data.data || '');
    if (!d.startsWith('data:image/jpeg;base64,') || d.length > 90000) fail('사진을 저장할 수 없어요.');
    const spot = sanitizeText(data.spot, 20);
    const entry = { spot, tag: TAG_IDS.includes(data.tag) ? data.tag : 'move', ok: !!data.ok, what: sanitizeText(data.what, 60), data: d, at: now() };
    let list = Object.values((await F.get(P(code, `photos/${seat}`))).val() || {});
    const idx = list.findIndex(p => p.spot === spot);
    if (idx >= 0) list[idx] = entry; else list.push(entry);
    while (list.length > 4) list.shift();
    await F.set(P(code, `photos/${seat}`), list);
    await F.set(P(code, `photoMeta/${seat}`), list.map(p => ({ spot: p.spot, tag: p.tag, ok: p.ok, at: p.at })));
    return roomView(core, keyHash, auxOf(s));
  }

  if (act === 'photos') {
    const all = (await F.get(P(code, 'photos'))).val() || {};
    const out = [];
    for (const [k, l] of Object.entries(all)) for (const p of Object.values(l || {})) out.push({ seat: +k, group: Math.floor(+k / 3), role: +k % 3, spot: p.spot, tag: p.tag, ok: p.ok, what: p.what, data: p.data });
    return { photos: out };
  }

  const v = await mutate(code, s, data, { keyHash });
  if (act === 'resetRoom') { // 이 수업방의 사진·위치·접속 기록만 지워요(다른 방은 그대로)
    for (const sub of ['photos', 'photoMeta', 'pos', 'seen']) await F.set(P(code, sub), null);
  }
  if (act === 'moveSeat') {
    // 사진·위치도 함께 옮겨요
    const from = Number(data.from), to = Number(data.to);
    for (const sub of ['photos', 'photoMeta', 'pos', 'seen']) {
      const [a, b] = await Promise.all([F.get(P(code, `${sub}/${from}`)), F.get(P(code, `${sub}/${to}`))]);
      await F.update(P(code, sub), { [from]: b.val() ?? null, [to]: a.val() ?? null });
    }
  }
  return v;
}
