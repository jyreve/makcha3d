// 막차가 떠나기 전에 3D — 화면·조작·교실 연결
import {
  THREE, Stage, tickWorld, updateOcclusion, buildVillage, buildHall, drawHallScreen, makeAvatar, animateAvatar, makeEmoteSprite,
  makeBeacon, buildBus, busPose, HALL, tablePos, GROUP_COLORS, makeScroll, makeNPCAvatar, makeMarker, buildCar, makeLabel, CAM
} from './scene3d.js';
import * as A from './assets.js';
import { buildCharacter, buildNPC } from './characters.js';
import { PHASES, POLICIES, POLICY_IDS, ROLES, NOTICE_BANNER, BUDGET, POLICY_COST, POLICY_HELPS, POLICY_CONSIDER, planCost } from './gameData.js';
import * as R from './rules.js';
import { groundMap } from './world.js';
import { paintedScene } from './scenes.js';
import * as NET from './net.js';
import { openProposal, proposalHTML, printProposal } from './proposal.js';
import { sfx, cicada, muted, setMuted, warmMusic } from './sound.js';
import { playEnding, computeEnding, openReport } from './ending.js';
import {
  GAME_TITLE, TAGS, TAG_IDS, LAWS, RESOURCES, VILLAGERS, CASES, CASE_IDS, ROAD_ZONE, photoSpots, PHOTO_GOAL, RES_GOAL,
  OWNERS, STEPS6, PHASE_INFO, RIGHTS, ZONE_QUESTS, ZQ_SENTENCE, FREE_TASKS
} from './content.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROLE_EMOJI = ['👧', '👵', '👦'];
const ROLE_BG = ['#ffe6e1', '#e2f2fc', '#e3f5e8'];
const PHASE_LABEL = Object.fromEntries(PHASES.map(p => [p.id, PHASE_INFO[p.id]?.label || p.label]));
const STORE_KEY = 'makcha3d-session';

const stage = new Stage($('view'));
const S = {
  serverOk: false, assets: new Set(), lan: [], port: 3030,
  mode: 'idle', net: null, view: null, phase: null,
  practice: { role: 0, picks: [] },
  sim: null, ctx: null, world: null, me: null, bus: null, beacon: null, busRoute: null, leaveT: -1,
  hall: null, cam: { yaw: 0.35, dist: 30, height: 20, x: 0, y: 0, z: 0, zoom: 1 },
  input: { jx: 0, jy: 0, keys: new Set() }, pendingEmote: null, lastSync: 0, syncing: false,
  modalOpen: false, bubbleUntil: 0, hudT: 0, spectate: false, teacherTimer: null, ended: false,
  nb: null, npcs: [], scrolls: [], marks: [], spots: [], car: null, carT: 0, snsAt: 0, near: null, scrollCool: {}, roadArmed: true,
  photoCache: [], photoSig: '', sweat: null
};

// ───────── 서버·그림 확인 ─────────
async function api(payload) {
  let data = {};
  try {
    if (NET.ONLINE) data = await NET.fbApi(payload);
    else {
      const res = await fetch('api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      try { data = await res.json(); } catch { /* ignore */ }
      if (!res.ok) { const e = new Error(data.error || '요청 실패'); Object.assign(e, data); throw e; }
    }
  } catch (e) {
    // 8단계: 네트워크가 잠깐 끊겨도 진행 기록(탐정 노트)은 이 기기에 남아 있어요
    if (!e.error && /fetch|network|Failed|offline/i.test(String(e.message))) { netBad(); e.message = '연결이 잠깐 끊겼어요. 자동으로 다시 연결할게요. (진행 기록은 이 기기에 저장돼 있어요)'; }
    throw e;
  }
  netOk();
  if (data && data.phase && S.net && !S.net.teacher) onClassMeta(data);
  return data;
}
// ───────── 7단계: 공지·일시정지 받기 ─────────
function onClassMeta(v) {
  if (v.announce && v.announce.id !== S.lastAnnId) {
    const first = S.lastAnnId === undefined && Date.now() - v.announce.id > 120000; // 오래된 공지는 다시 띄우지 않음
    S.lastAnnId = v.announce.id;
    if (!first) { banner('📢 선생님 공지', v.announce.text); toast('📢 ' + v.announce.text, 'good'); sfx('ping'); }
  }
  if (S.lastAnnId === undefined) S.lastAnnId = null;
  const ov = document.getElementById('pauseOv');
  if (ov) ov.classList.toggle('hidden', !v.paused);
  S.classPaused = !!v.paused;
}
let netWasBad = false;
function netBad() { if (!S.net) return; if (!netWasBad) { netWasBad = true; const b = document.getElementById('netBar'); if (b) b.classList.remove('hidden'); } }
function netOk() { if (netWasBad) { netWasBad = false; const b = document.getElementById('netBar'); if (b) b.classList.add('hidden'); toast('✅ 다시 연결됐어요', 'good'); } }
const EXPECTED_ASSETS = ['sky.png', 'title.png', ...R.ROLE_KEYS.flatMap(k => ['happy', 'calm', 'worried', 'sad'].map(e => `portraits/${k}_${e}.png`))];
function probe(name) {
  return new Promise(res => { const i = new Image(); i.onload = () => res(true); i.onerror = () => res(false); i.src = 'assets/' + name; });
}
// ───────── 8단계: 그래픽 품질 ─────────
function autoQuality() {
  const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 8;
  const touch = matchMedia('(pointer: coarse)').matches;
  if (mem <= 4 || cores <= 4) return 'low';
  if (touch || cores <= 8) return 'medium';
  return 'high';
}
function qualitySetting() { return localStorage.getItem('makcha_q') || 'auto'; }
function applyQuality() { const q = qualitySetting(); stage.setQuality(q === 'auto' ? (S.autoQ || autoQuality()) : q); }
// 느리면(자동일 때만) 한 단계 낮춰요
const FPS = { t: 0, n: 0, checked: false };
function watchFps(dt) {
  if (FPS.checked || qualitySetting() !== 'auto' || S.mode !== 'village') return;
  FPS.t += dt; FPS.n++;
  if (FPS.t > 8) {
    FPS.checked = true;
    const fps = FPS.n / FPS.t;
    const cur = stage.quality;
    if (fps < 24 && cur !== 'low') { S.autoQ = cur === 'high' ? 'medium' : 'low'; applyQuality(); toast(`화면이 부드럽게 움직이도록 그래픽을 '${S.autoQ === 'low' ? '낮음' : '보통'}'으로 바꿨어요 (☰ 메뉴에서 바꿀 수 있어요)`); }
  }
}
// ───────── 8단계: 불러오기 진행률·다시 시도 ─────────
function loadStep(pct, text) { const b = document.getElementById('loadBar'); if (!b) return; b.classList.remove('hidden'); b.querySelector('i').style.width = pct + '%'; b.querySelector('span').textContent = `${text} ${pct}%`; }
function loadDone() { const b = document.getElementById('loadBar'); if (b) b.classList.add('hidden'); }
async function boot() {
  applyQuality();
  try { await bootInner(); loadDone(); }
  catch (e) {
    console.error(e);
    const b = document.getElementById('loadBar');
    if (b) { b.classList.remove('hidden'); b.classList.add('err'); b.querySelector('span').textContent = '불러오기에 실패했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'; b.querySelector('button').classList.remove('hidden'); }
  }
}
async function bootInner() {
  loadStep(5, '서버 확인 중');
  try {
    const info = await api({ action: 'info' });
    S.serverOk = true; S.lan = info.lan || []; S.port = info.port; S.online = !!info.online;
    if (info.assets) A.markAvailable(info.assets); else await A.probeAll();
  } catch {
    S.serverOk = false;
    await A.probeAll();
  }
  loadStep(30, '그림 찾는 중');
  for (const a of A.ALL_ASSETS) if (A.has(a)) S.assets.add(a);
  loadStep(45, '캐릭터 불러오는 중');
  await A.loadAllSheets();
  loadStep(70, '아이콘 불러오는 중');
  await A.loadStepIcons();
  loadStep(85, '표정 그림 불러오는 중');
  await A.loadPortraits();
  loadStep(100, '준비 완료');
  if (S.assets.has('title.png')) {
    $('titleArt').innerHTML = `<img src="${A.url('title.png')}" alt="막차가 떠나기 전에">`;
    document.documentElement.style.setProperty('--hero-img', `url("${A.url('title.png')}")`);
  }
    document.documentElement.style.setProperty('--hero-img', `url("${A.url('title.png')}")`);
  if (S.assets.has('sky.png')) stage.setSkyImage(A.url('sky.png'));
  if (A.has('ui/law_paper.png')) document.documentElement.style.setProperty('--law-paper', `url("${A.url('ui/law_paper.png')}")`);
  $('vn').addEventListener('click', vnAdvance);
  $('netBlock').classList.toggle('hidden', !S.serverOk);
  $('noServer').classList.toggle('hidden', S.serverOk);
  renderPracticeSetup();
  // 새로고침 복귀
  const saved = loadSession();
  if (saved && S.serverOk) {
    try {
      S.net = saved;
      const v = await api({ action: 'sync', code: saved.code, key: saved.key });
      if (saved.teacher) openTeacher(v); else { hideScreens(); applyView(v); }
      toast('이전 입장 정보로 다시 연결했어요.', 'good');
      return;
    } catch { S.net = null; clearSession(); }
  }
  showScreen('home');
  startHomeBackdrop();
}

function portrait(roleIdx, emotion = 'calm', cls = '') {
  const f = `portraits/${R.ROLE_KEYS[roleIdx]}_${emotion}.png`;
  const pu = A.portraitURL(R.ROLE_KEYS[roleIdx], emotion);
  if (pu) return `<img class="${cls}" src="${pu}" alt="">`;
  const st = standArt('role', roleIdx, emotion);
  if (st.src) return `<img class="${cls} shot-face" src="${st.src}" alt="">`;
  return `<span class="em">${ROLE_EMOJI[roleIdx]}</span>`;
}

// ───────── 화면 전환 ─────────
function showScreen(id) {
  for (const s of ['home', 'practice']) $(s).classList.toggle('hidden', s !== id);
}
function hideScreens() { showScreen(null); }
function saveSession(n) { try { localStorage.setItem(STORE_KEY, JSON.stringify(n)); } catch { } }
function loadSession() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch { return null; } }
function clearSession() { try { localStorage.removeItem(STORE_KEY); } catch { } }

function toast(text, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.textContent = text;
  $('toasts').appendChild(t);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
  setTimeout(() => t.remove(), kind === 'barrier' ? 5200 : 3800);
}
function openModal(html, onBind) {
  $('modalCard').innerHTML = html;
  $('modal').classList.remove('hidden');
  S.modalOpen = true;
  onBind && onBind($('modalCard'));
}
function closeModal() { $('modalCard').classList.remove('wide'); $('modal').classList.add('hidden'); S.modalOpen = false; }

// 첫 화면 배경: 마을을 천천히 도는 카메라
function startHomeBackdrop() {
  clearWorld();
  const g = new THREE.Group();
  g.add(buildVillage([]));
  stage.setContent(g);
  S.mode = 'backdrop';
}

// ───────── 혼자 연습 설정 ─────────
function renderPracticeSetup() {
  const TAGS = ['🎒 중학생 · 상담 후 귀가', '👵 어르신 · 무더위 쉼터로', '♿ 휠체어 · 보건지소 진료'];
  const COLS = ['#ff7468', '#a77bd8', '#3da88f'];
  $('roleCards').innerHTML = ROLES.map((r, i) => `
    <div class="role-card ${S.practice.role === i ? 'on' : ''}" data-role="${i}" style="--rc:${COLS[i]}">
      <div class="rc-art">${portrait(i, S.practice.role === i ? 'happy' : 'calm', 'pimg')}</div>
      <div class="rc-body"><span class="rc-tag">${TAGS[i]}</span><b>${esc(r.name)}</b><small>${esc(r.story)}</small></div>
      <span class="rc-check">✓ 선택</span>
    </div>`).join('');
  $('policyToggles').innerHTML = POLICY_IDS.map(id => {
    const p = POLICIES[id];
    const ic = { late: '🕓', stop: '🚏', hall: '🏛️', shade: '🌳' }[id] || '🛠️';
    const on = S.practice.picks.includes(id);
    return `<button class="pol ${on ? 'on' : ''}" style="--c:${p.badgeColor}" data-pol="${id}"><span class="pic">${ic}</span><span class="ptx">${esc(p.label)} <em class="cost">💰${POLICY_COST[id]}</em><small>${esc(p.effect)}</small></span><span class="sw ${on ? 'on' : ''}"></span></button>`;
  }).join('') + (() => { const u = planCost(S.practice.picks); return `<div class="pbud">💰 예산 ${BUDGET}코인 중 <b>${u}</b> 사용 · 남은 예산 <b class="${u > BUDGET ? 'neg' : ''}">${BUDGET - u}</b>${u > BUDGET ? ' — ⚠️ 주민회의에서는 예산을 넘을 수 없어요 (연습이라 체험은 가능)' : ''} <small>게임용 가상 수치</small></div>`; })();
}
$('roleCards').addEventListener('click', e => {
  const c = e.target.closest('[data-role]');
  if (!c) return;
  S.practice.role = Number(c.dataset.role);
  renderPracticeSetup();
});
$('policyToggles').addEventListener('click', e => {
  const b = e.target.closest('[data-pol]');
  if (!b) return;
  const id = b.dataset.pol;
  const p = S.practice.picks;
  S.practice.picks = p.includes(id) ? p.filter(x => x !== id) : [...p, id];
  renderPracticeSetup();
});
$('practiceBtn').onclick = () => showScreen('practice');
$('practiceGo').onclick = () => { hideScreens(); openingThen(() => startVillage(S.practice.role, S.practice.picks, { kind: 'practice' })); };
$('cineSkip').onclick = () => endOpening();
$('openingBtn').onclick = () => playOpening(null);
$('practiceHall').onclick = () => { hideScreens(); startHall('practice'); };
document.querySelectorAll('[data-home]').forEach(b => b.onclick = () => showScreen('home'));

// ───────── 입장 ─────────
$('joinBtn').onclick = async () => {
  const code = $('codeInput').value.trim().toUpperCase();
  if (code.length !== 6) { toast('방 코드 6자리를 입력하세요.'); return; }
  try {
    const m = await api({ action: 'seatmap', code });
    openSeatPicker(code, m);
  } catch (e) { toast(e.message, 'barrier'); }
};
function openSeatPicker(code, m) {
  const taken = new Set(m.taken);
  let rows = '';
  for (let g = 0; g < m.groups; g++) {
    rows += `<div class="seatrow"><b style="color:${GROUP_COLORS[g % GROUP_COLORS.length]}">${g + 1}모둠</b>${[0, 1, 2].map(r => {
      const seat = g * 3 + r, t = taken.has(seat);
      return `<button class="seatbtn" data-seat="${seat}" ${t ? 'disabled' : ''}>${ROLE_EMOJI[r]} ${esc(ROLES[r].name)}${t ? '<small>자리 있음</small>' : ''}</button>`;
    }).join('')}</div>`;
  }
  openModal(`<h2>내 자리 고르기</h2><p class="hint">선생님이 정해 준 <b>모둠</b>과 <b>주민 역할</b>을 눌러요.</p>
    <div class="seatgrid">${rows}</div>
    <p class="row-sm"><button class="btn ghost" id="anySeat">아무 빈자리나</button> <button class="btn ghost" id="cx">취소</button></p>`, mm => {
    mm.querySelector('#cx').onclick = closeModal;
    mm.querySelectorAll('[data-seat]').forEach(b => b.onclick = () => doJoin(code, Number(b.dataset.seat)));
    mm.querySelector('#anySeat').onclick = () => doJoin(code, null);
  });
}
async function doJoin(code, seat) {
  try {
    const r = await api({ action: 'join', code, ...(seat != null ? { seat } : {}) });
    S.net = { code, key: r.key, seat: r.seat, group: r.group, role: r.role };
    saveSession(S.net);
    const v = await api({ action: 'sync', code, key: r.key });
    hideScreens();
    applyView(v);
    openModal(`<h2>${r.group + 1}모둠 · ${esc(ROLES[r.role].name)} 역할</h2>
      <div class="result-head"><div class="em">${portrait(r.role, 'calm')}</div><div>${esc(ROLES[r.role].story)}</div></div>
      <p><b>목표:</b> ${esc(ROLES[r.role].goal)}</p>
      <p class="hint">왼쪽 동그라미(조이스틱)나 방향키로 움직여요. 빈 화면을 끌면 시점이 돌아가요.</p>
      <button class="btn primary" id="okBtn">알겠어요!</button>`, m => m.querySelector('#okBtn').onclick = closeModal);
  } catch (e) {
    toast(e.message, 'barrier');
    try { openSeatPicker(code, await api({ action: 'seatmap', code })); } catch { }
  }
}
$('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('joinBtn').click(); });
$('teacherBtn').onclick = async () => {
  try {
    const r = await api({ action: 'create', groups: Number($('groupSel').value) });
    S.net = { code: r.code, key: r.key, teacher: true };
    saveSession(S.net);
    const v = await api({ action: 'sync', code: r.code, key: r.key });
    openTeacher(v);
  } catch (e) { toast(e.message, 'barrier'); }
};

// ───────── 교실 동기화 (학생) ─────────
function applyView(v) {
  if (S.net && !S.net.teacher && v.seat != null && v.seat !== S.net.seat) {
    const oldKey = nbKey();
    let oldNb = null;
    try { oldNb = localStorage.getItem(oldKey); } catch { }
    S.net = { ...S.net, seat: v.seat, group: v.group, role: v.role };
    saveSession(S.net);
    try { if (oldNb) localStorage.setItem(nbKey(), oldNb); } catch { }
    toast(`선생님이 자리를 ${v.group + 1}모둠 ${ROLES[v.role].name}(으)로 옮겼어요.`, 'good');
    S.phase = null;
  }
  S.view = v;
  if (v.phase !== S.phase) { S.phase = v.phase; enterPhase(v.phase, v); }
  const r = ROLES[v.role];
  $('phaseBar').textContent = `${v.group + 1}모둠 · ${r.name} · ${PHASE_LABEL[v.phase] || ''}`;
  if (S.mode === 'hall') updateHallFromView(v);
  if (S.mode === 'village') updateMatesFromView(v);
}

// 마을에서 같은 모둠 친구를 반투명하게 보여 주기
function ghostify(obj) {
  obj.traverse(o => {
    if (o.isMesh && o.material) {
      o.material = o.material.clone();
      o.material.transparent = true;
      o.material.opacity = 0.42;
      o.material.depthWrite = false;
      o.castShadow = false;
    }
  });
}
function updateMatesFromView(v) {
  if (!S.world || !S.mates) return;
  const seen = new Set();
  for (const o of (v.others || []).filter(o => o.scene === 'village')) {
    seen.add(o.seat);
    let av = S.mates.get(o.seat);
    if (!av) {
      const role = o.seat % 3;
      av = makeAvatar(role, `👥 모둠 친구 · ${ROLES[role].name}`, v.group, 2.1);
      ghostify(av.children[0]);
      av.position.set(o.x, R.heightAt(o.x, o.z), o.z);
      S.world.add(av);
      S.mates.set(o.seat, av);
    }
    av.userData.target = { x: o.x, z: o.z, ry: o.ry, mv: o.mv };
  }
  for (const [seat, av] of S.mates) if (!seen.has(seat)) { S.world.remove(av); S.mates.delete(seat); }
}
function updateMates(dt) {
  if (!S.mates) return;
  const k = Math.min(1, dt * 6);
  for (const av of S.mates.values()) {
    const t = av.userData.target;
    if (!t) continue;
    av.position.x += (t.x - av.position.x) * k;
    av.position.z += (t.z - av.position.z) * k;
    av.position.y = R.heightAt(av.position.x, av.position.z);
    let dr = t.ry - av.rotation.y;
    while (dr > Math.PI) dr -= Math.PI * 2;
    while (dr < -Math.PI) dr += Math.PI * 2;
    av.rotation.y += dr * k;
    animateAvatar(av, t.mv, dt);
  }
}
function enterPhase(phase, v) {
  closeModal();
  if (phase === 'lobby') startHall('lobby');
  else if (phase === 'first') {
    if (v.myFirstResult) { startVillage(v.role, [], { kind: 'retry' }); toast('첫 플레이 기록은 이미 제출했어요. 연습으로 더 걸어 볼 수 있어요.'); }
    else openingThen(() => startVillage(v.role, [], { kind: 'first' }), !S.openForClass && (S.openForClass = true));
  } else if (phase === 'council') startHall('council');
  else if (phase === 'replay') {
    const plan = v.replayPlan || { choices: [] };
    if (v.myReplayResult) { startVillage(v.role, plan.choices, { kind: 'retry' }); toast('재플레이 기록은 이미 제출했어요.'); }
    else {
      startVillage(v.role, plan.choices, { kind: 'replay', target: v.replayTargetGroup, plan });
      const names = plan.choices.map(c => POLICIES[c]?.label).filter(Boolean);
      openModal(`<h2>${v.replayTargetGroup + 1}모둠이 바꾼 마을</h2>
        <p>${names.length ? names.map(n => `✅ ${esc(n)}`).join('<br>') : '상대 모둠이 제출하지 않아 기본 마을이에요.'}</p>
        ${plan.reason ? `<p class="hint">근거: ${esc(plan.reason)}</p>` : ''}
        <p>같은 주민(<b>${esc(ROLES[v.role].name)}</b>)으로 다시 걸어 보고, 무엇이 달라졌는지 확인해요.</p>
        <button class="btn primary" id="okBtn">출발!</button>`, m => m.querySelector('#okBtn').onclick = closeModal);
    }
  } else if (phase === 'final') startHall('final');
  else if (phase === 'school') { startHall('school'); if (!v.card) setTimeout(openCardForm, 400); }
}
async function syncTick(now) {
  if (!S.net || S.net.teacher || S.syncing) return;
  const interval = S.mode === 'hall' ? 250 : 450;
  if (now - S.lastSync < interval) return;
  S.syncing = true; S.lastSync = now;
  const payload = { action: 'sync', code: S.net.code, key: S.net.key };
  if (S.mode === 'hall' && S.me) {
    payload.pos = { x: +S.me.position.x.toFixed(2), z: +S.me.position.z.toFixed(2), ry: +S.me.rotation.y.toFixed(2), mv: !!S.hall?.moving, scene: 'hall', emote: S.pendingEmote };
    S.pendingEmote = null;
  } else if (S.mode === 'village' && S.sim) {
    payload.pos = { x: +S.sim.x.toFixed(2), z: +S.sim.z.toFixed(2), ry: +S.sim.ry.toFixed(2), mv: !!S.sim.moving, scene: 'village' };
  } else payload.pos = { x: 0, z: 0, ry: 0, scene: S.mode };
  try { applyView(await api(payload)); }
  catch (e) {
    if (/만료|찾을 수 없어요/.test(e.message)) { clearSession(); S.net = null; toast('방이 닫혔거나 초기화되었어요. 처음 화면으로 돌아가요.', 'barrier'); goHome(); }
  } finally { S.syncing = false; }
}
function goHome() {
  clearWorld(); closeModal(); $('hud').classList.add('hidden'); $('teacher').classList.add('hidden');
  S.phase = null; S.view = null; showScreen('home'); startHomeBackdrop();
}

// ───────── 장면 정리 ─────────
function clearWorld() {
  stage.setContent(null);
  S.sim = null; S.me = null; S.bus = null; S.beacon = null; S.hall = null; S.world = null; S.leaveT = -1; S.ended = false;
  S.mode = 'idle'; // 마을을 떠나면 마을 단축키(M·N·G)가 동작하지 않게
  S.npcs = []; S.scrolls = []; S.marks = []; S.spots = []; S.car = null; S.snsAt = 0; S.near = null; S.nearSpot = null; S.nearKey = ''; S.mates = null;
  S.zqs = []; S.runId = (S.runId || 0) + 1; S.lastSceneClose = 0;
  S.emoState = null; S.emoOverride = null; S.emoSprite = null;
  S.seenItems = null; S.visited = null; S._spotPos = null; S._px = null; S.face = null;
  S.guide = null; $('guideBox').classList.add('hidden'); $('guideArrow').classList.add('hidden');
  S.tutOn = false; S.tutPending = false; $('tutorial').classList.add('hidden'); clearTimeout(S.tutTimer);
  if (S.cine) { S.cine = null; cicada(false); $('cine').classList.add('hidden'); }
  S.camShot = null; S.shake = null; $('shotSkip').classList.add('hidden'); stage.camera.fov = 50; stage.camera.updateProjectionMatrix();
  S.tour = null; S.cmp = null; $('tourSkip').classList.add('hidden'); $('cmpBtn').classList.add('hidden'); $('cmpBtn').classList.remove('on'); $('cmpBtn').innerHTML = '🔄 바뀌기 전과 비교';
  $('bubble').classList.add('hidden');
  $('heatFx').classList.add('hidden');
  if (!$('vn').classList.contains('hidden')) closeScene();
}
function showHud(kind) {
  $('hud').classList.remove('hidden');
  $('charCard').classList.toggle('hidden', kind === 'spectate');
  $('clockBox').classList.toggle('hidden', kind !== 'village');
  $('questBox').classList.toggle('hidden', kind !== 'village');
  $('mmWrap').classList.toggle('hidden', kind !== 'village');
  $('zoomBar').classList.toggle('hidden', kind === 'spectate');
  $('mapBtn').classList.toggle('hidden', kind !== 'village');
  $('hallSheet').classList.toggle('hidden', kind !== 'hall');
  $('joy').classList.toggle('hidden', kind === 'spectate' || !useJoystick());
  setQuestOpen(false);
}

// ───────── 마을 플레이 ─────────
function startVillage(roleIdx, picks, ctx) {
  clearWorld();
  S.mode = 'village';
  S.ctx = { ...ctx, picks: [...(picks || [])], roleIdx };
  S.sim = new R.PlaySim(roleIdx, picks);
  const world = new THREE.Group();
  world.add(buildVillage(S.sim.picks));
  S.me = makeAvatar(roleIdx, null, null, 2.1);
  world.add(S.me);
  S.bus = buildBus(); S.bus.visible = false; world.add(S.bus);
  S.busRoute = R.busRoute(S.sim.picks);
  S.beacon = makeBeacon(); world.add(S.beacon);
  S.nb = loadNb();
  S.nb.story = '';
  S.mates = new Map();
  spawnMissions(world, S.sim.picks);
  stage.setContent(world);
  S.world = world;
  world.userData.haze = world.children[0].userData.haze;
  S.snsAt = !('sns' in S.nb.cases) && ['first', 'practice', 'retry'].includes(ctx.kind) ? performance.now() + 70000 : 0;
  $('heatFx').classList.remove('hidden');
  S.cam.yaw = roleIdx === 0 ? 0.5 : -0.4;
  S.cam.dist = 30; S.cam.height = 20; setZoom(1, true);
  S.zonesSeen = new Set(); S.zoneT = 0;
  S.tutPending = ctx.kind !== 'replay'; S.tutAt = performance.now() + 1500;
  setZoom(1, true);
  camSnap(S.sim.x, S.sim.z);
  showHud('village');
  const r = ROLES[roleIdx];
  $('ccName').textContent = r.name;
  $('portrait').style.setProperty('--pc', r.accentColor);
  $('portrait').style.background = ROLE_BG[roleIdx];
  $('goalText').textContent = '🎯 ' + r.goal;
  $('heatWrap').classList.toggle('hidden', roleIdx !== 1);
  const tag = ctx.kind === 'first' ? '첫 플레이 · 기본 마을' : ctx.kind === 'replay' ? `${ctx.target + 1}모둠이 바꾼 마을` : ctx.kind === 'pilot' ? '학급 결정안 마을' : '연습';
  const pol = S.sim.picks.map(p => POLICIES[p].short).join(' · ');
  if (!S.net || S.net.teacher) $('phaseBar').textContent = `${r.name} · ${tag}${pol ? ' · ' + pol : ''}`;
  else if (pol) toast(`이 마을의 바뀐 조건: ${pol}`);
  S.lastCounts = nbCounts();
  renderQuest(true);
  renderActions();
  const afterTour = () => { if (['first', 'practice', 'pilot'].includes(ctx.kind)) setTimeout(() => villageIntro(roleIdx, ctx), 300); };
  if (S.sim.picks.length) startPolicyTour(afterTour); else afterTour();
  $('cmpBtn').classList.toggle('hidden', !S.sim.picks.length);
}
// ───────── 4-2 감정 변화: 표정·머리 위 이모지·짧은 혼잣말 (플레이를 멈추지 않아요) ─────────
function shakeCam(amp = 0.35, dur = 0.3) { if (!reduceMotion()) S.shake = { amp, dur, t: dur }; }
function feel(id, emo, emoji, text, sound) {
  const E = S.emoState || (S.emoState = { once: {} });
  if (E.once[id]) return;
  E.once[id] = true;
  S.emoOverride = { emo, until: performance.now() + 5000 };
  if (S.emoSprite) removeObj(S.emoSprite);
  const sp = makeEmoteSprite(emoji);
  sp.position.y = 5.4; S.me.add(sp);
  S.emoSprite = sp; S.emoSpriteT = 2.6;
  if (text) showBubble(text);
  if (sound) sfx(sound);
  renderHud();
}
function updateEmotion(dt) {
  const sim = S.sim, E = S.emoState || (S.emoState = { once: {} });
  if (S.emoSprite) { S.emoSpriteT -= dt; S.emoSprite.position.y = 5.4 + Math.sin(performance.now() / 180) * 0.15; if (S.emoSpriteT <= 0) { removeObj(S.emoSprite); S.emoSprite = null; } }
  if (S.modalOpen || !$('vn').classList.contains('hidden') || sim.freeRoam) return;
  E.t = (E.t || 0) + dt;
  const k = sim.roleKey, late = sim.picks.includes('late');
  if (E.t > 1.2) {
    if (k === 'sora') feel('start', 'happy', '😊', '상담 받으면 마음이 좀 가벼워지겠지?');
    if (k === 'oksun') feel('start', 'calm', '☺️', '천천히, 쉬엄쉬엄 가 보자.');
    if (k === 'junho') feel('start', 'happy', '🙂', '오늘은 꼭 진료 받으러 가자!');
  }
  if (k === 'sora') {
    const sp = sim.stopPlace;
    if (sim.counsel === 'none' && Math.hypot(sim.x - sp.x, sim.z - sp.z) < 12 && !late) feel('timetable', 'worried', '😟', `막차가 ${R.fmt(sim.busMin)}…? 상담은 16:30에 끝나는데.`, 'worry');
    if (sim.counseling) feel('counsel', 'worried', '🤔', '버스 시간이 자꾸 신경 쓰여…');
    if (sim.busState === 'gone' && !sim.boarded) feel('missed', 'sad', '😢', '버스가… 벌써 갔어.', 'sad');
    if (sim.boarded && sim.counsel === 'done') feel('both', 'happy', '😮‍💨', '휴, 상담도 받고 버스도 탔다!', 'joy');
  }
  if (k === 'oksun') {
    if (sim.heat > 55) feel('hot1', 'worried', '😓', '숨이 차네… 땡볕이 너무 뜨거워.', 'worry');
    if (sim.heat > 80) feel('hot2', 'sad', '🥵', '어지러워… 어디서 좀 쉬어야 할 텐데.', 'sad');
    if (sim.heat > 30 && R.isShaded(sim.x, sim.z, sim.picks)) feel('shade', 'calm', '😌', '그늘이다. 살 것 같네.', 'chime');
    if (sim.done.arrive_cool) feel('cool', 'happy', '😊', '아이고 시원하다. 이제 좀 살겠다.', 'joy');
  }
  if (k === 'junho') {
    const blocked = sim.flags.stairsBlocked || sim.barriers.some(b => /계단/.test(b.place + b.text));
    if (blocked) { if (!S.emoState?.once?.stairs) shakeCam(0.3, 0.3); feel('stairs', 'worried', '😳', '계단이네… 휠체어로는 못 내려가.', 'thud'); E.detour = (E.detour || 0) + (sim.moving ? dt : 0); }
    if (blocked && E.detour > 20 && !sim.done.reach_stop) feel('detour', 'worried', '😟', '다른 길이 있을까…?');
    if (sim.done.reach_stop) feel('reach', 'happy', '😄', '여기는 갈 수 있어! 정류장 도착!', 'joy');
  }
}

// ───────── 4-3 정책 적용 순간 연출 (정책마다 약 3초) ─────────
const TOUR_TXT = {
  late: ['🕓 막차가 16:40으로 늦춰졌어요', '정류장 시간표가 바뀌고, 버스를 기다리는 사람이 생겼어요'],
  stop: ['🚏 계단 없는 새 정류장이 생겼어요', '버스가 주택가 아래 평지에 서요 · 지도와 길 안내도 바뀌어요'],
  hall: ['🏛️ 마을회관이 무더위쉼터로 열렸어요', '문이 열리고 시원한 실내에서 어르신들이 쉬어요'],
  shade: ['🌳 햇볕길에 그늘과 벤치가 생겼어요', '그늘 속에서는 더위 부담이 줄어요']
};
function startPolicyTour(done) {
  const spots = S.world?.children[0]?.userData.policySpots || {};
  const list = S.sim.picks.filter(p => spots[p]);
  if (!list.length) { done(); return; }
  S.tour = { list, i: -1, t: 0, done, ring: makeBeacon('#7ee08a') };
  S.world.add(S.tour.ring);
  $('tourSkip').classList.remove('hidden');
  nextTourStop();
}
function nextTourStop() {
  const T = S.tour;
  T.i++; T.t = 0; T.t0 = performance.now();
  if (T.i >= T.list.length) { endTour(); return; }
  const id = T.list[T.i], [x, z] = S.world.children[0].userData.policySpots[id];
  T.x = x; T.z = z;
  T.ring.position.set(x, R.heightAt(x, z), z); T.ring.scale.setScalar(0.2);
  const [a, b] = TOUR_TXT[id];
  banner(a, b, 'good');
  sfx('chime');
}
function endTour() {
  const T = S.tour; if (!T) return;
  removeObj(T.ring); S.tour = null;
  $('tourSkip').classList.add('hidden');
  T.done && T.done();
}
function updateTour(dt) {
  const T = S.tour;
  T.t = (performance.now() - T.t0) / 1000;
  const k = Math.min(1, T.t / 0.6);
  T.ring.scale.setScalar(0.2 + k * 1.6); T.ring.rotation.y += dt * 2;
  followCam({ x: T.x, y: R.heightAt(T.x, T.z), z: T.z }, dt, 26, 16);
  if (T.t > 3) nextTourStop();
}
// 변화 전·후 비교: 같은 판정을 쓰는 마을을 잠시 '바뀌기 전'으로 보여 줘요(시간 멈춤)
function toggleCompare() {
  if (!S.sim || !S.sim.picks.length || S.mode !== 'village' || S.tour) return;
  const w = S.world, cur = w.children[0];
  if (!S.cmp) {
    const before = buildVillage([]);
    before.userData.haze = cur.userData.haze;
    S.cmp = { after: cur, before };
    w.remove(cur); w.add(before); w.children.unshift(w.children.pop());
    $('cmpBtn').innerHTML = '🔄 <b>지금: 바뀌기 전</b> · 눌러서 바뀐 뒤';
    $('cmpBtn').classList.add('on');
    banner('👀 바뀌기 전 마을', '비교하는 동안 시간은 멈춰 있어요');
  } else {
    w.remove(S.cmp.before); w.children.unshift(S.cmp.after);
    S.cmp.before.traverse(o => { o.geometry?.dispose?.(); });
    S.cmp = null;
    $('cmpBtn').innerHTML = '🔄 바뀌기 전과 비교';
    $('cmpBtn').classList.remove('on');
    banner('✨ 바뀐 뒤 마을', S.sim.picks.map(p => POLICIES[p].short).join(' · '));
  }
}
// ───────── 4-1 오프닝 시네마틱 (약 25초 · 건너뛰기/다시 보기) ─────────
function playOpening(done) {
  clearWorld(); closeModal();
  hideScreens(); $('hud').classList.add('hidden');
  S.mode = 'cine';
  const world = new THREE.Group();
  world.add(buildVillage([]));
  const bus = buildBus(); world.add(bus);
  const sora = makeAvatar(0, null, null, 2.1); world.add(sora);
  stage.setContent(world); S.world = world;
  world.userData.haze = world.children[0].userData.haze;
  S.cine = { t: 0, t0: performance.now(), bus, sora, done, shown: {} };
  S.cam.yaw = 0.6; S.cam.dist = 110; S.cam.height = 70; S.cam.x = 0; S.cam.z = 0; S.cam.y = 0;
  const C = $('cine'); C.className = ''; ['cineNotice', 'cineQuote', 'cineDark', 'cineTitle'].forEach(id => $(id).classList.add('hidden'));
  $('cineCap').textContent = '';
  cicada(true);
}
function endOpening() {
  const c = S.cine; if (!c) return;
  S.cine = null; cicada(false);
  try { localStorage.setItem('makcha_open_seen', '1'); } catch {}
  $('cine').classList.add('hidden');
  if (c.done) c.done(); else goHome();
}
function cap(text) { const el = $('cineCap'); if (el.textContent !== text) { el.textContent = text; el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); } }
function updateCine(dt) {
  const c = S.cine; if (!c) return;
  c.t = (performance.now() - c.t0) / 1000; const t = c.t; // 느린 컴퓨터에서도 실제 시간 기준
  const once = (k, fn) => { if (!c.shown[k]) { c.shown[k] = true; fn(); } };
  const lerp = (a, b, k) => a + (b - a) * Math.max(0, Math.min(1, k));
  const stop = R.PLACES.stop;
  // 버스: 서쪽에서 와서 12.5초에 정류장, 14.6초에 출발해 동쪽으로
  let bx; if (t < 12.5) bx = lerp(-70, 0, (t - 9) / 3.5); else if (t < 14.6) bx = 0; else bx = (t - 14.6) * 9;
  c.bus.visible = t > 9 && bx < 7.5 + 40;
  if (bx <= 7.5) { c.bus.position.set(bx, 0, 4.5); c.bus.rotation.y = 0; }
  else { c.bus.position.set(7.5, 0, 4.5 + (bx - 7.5)); c.bus.rotation.y = -Math.PI / 2; }
  // 소라: 11초부터 학교 쪽에서 정류장으로 뛰어와 15.6초에 멈춰 섬
  const sx = lerp(-34, -6, (t - 11) / 4.6);
  c.sora.visible = t > 10.5;
  c.sora.position.set(sx, R.heightAt(sx, 1.2), 1.2); c.sora.rotation.y = Math.PI / 2;
  animateAvatar(c.sora, t > 11 && t < 15.6, dt);
  // 카메라
  if (t < 3.5) { S.cam.yaw += dt * 0.12; followCam({ x: 0, y: 0, z: 0 }, dt, lerp(120, 90, t / 3.5), lerp(70, 55, t / 3.5)); }
  else if (t < 11) followCam({ x: stop.x - 2, y: 0, z: stop.z }, dt * 0.6, 26, 9);
  else if (t < 17) { S.cam.yaw += (0.15 - S.cam.yaw) * Math.min(1, dt * 2); followCam({ x: lerp(-24, -3, (t - 11) / 5), y: 0, z: 2 }, dt, 30, 11); }
  else followCam({ x: 4, y: 0, z: 12 }, dt * 0.5, 34, 12);
  // 화면 글자
  if (t < 3.5) cap('☀️ 폭염경보 35°C · 금요일 오후, 무안의 한 시골 마을');
  else if (t < 7) cap('아무도 없는 마을버스 정류장');
  else if (t < 11) { cap(''); once('notice', () => { const [a, b] = NOTICE_BANNER.body.split('. '); $('cn1').textContent = a + '.'; $('cn2').textContent = b; $('cineNotice').classList.remove('hidden'); sfx('thud'); }); }
  else if (t < 17) { once('nhide', () => $('cineNotice').classList.add('hidden')); cap(t < 14.6 ? '' : '앗, 버스가…!'); if (t > 14.6) once('bus', () => sfx('bus')); }
  else if (t < 19.5) { cap(''); once('quote', () => { const q = $('cineQuote'); q.querySelector('.qimg').innerHTML = portrait(0, 'sad'); q.querySelector('p').textContent = NOTICE_BANNER.quote.replace(/ — 소라$/, ''); q.classList.remove('hidden'); sfx('sad'); }); }
  else if (t < 20.3) { once('dark', () => { $('cineQuote').classList.add('hidden'); $('cineDark').querySelector('p').innerHTML = ''; $('cineDark').classList.remove('hidden'); cicada(false); }); }
  else if (t < 22.8) once('q2', () => {
    const mont = ['2', '3', '4'].map(k => A.url(`opening/${k}.png`)).filter(Boolean);
    $('cineDark').querySelector('p').innerHTML = (mont.length ? `<span class="mont">${mont.map(u => `<img src="${u}" alt="">`).join('')}</span>` : '') + '정말 이 마을에는<br>버스가 필요한 사람이 없었던 걸까요?';
  });
  else if (t < 25.5) once('title', () => { $('cineDark').classList.add('hidden'); const u = A.url('opening/5.png'); $('cineTitle').style.backgroundImage = u ? `radial-gradient(circle, rgba(255,214,120,.25), rgba(0,0,0,.6)), url('${u}')` : ''; $('cineTitle').classList.remove('hidden'); $('cine').classList.add('rewind'); sfx('rewind'); });
  else endOpening();
  tickWorld(dt);
}
function openingThen(go, force) {
  let seen = false; try { seen = localStorage.getItem('makcha_open_seen') === '1'; } catch {}
  if (seen && !force) go(); else playOpening(go);
}

function villageIntro(roleIdx, ctx) {
  if (!S.sim || S.modalOpen) { setTimeout(() => banner('🔍 퀘스트 시작!', ROLES[roleIdx].goal), 300); return; }
  const r = ROLES[roleIdx];
  // 대사와 배경 맞추기: 정류장 공고 이야기는 정류장 배경, 주민 이야기는 출발 장소 배경
  const bg = roleIdx === 0 ? 'stop' : 'home';
  const late = S.sim.picks.includes('late');
  const lines = [
    { who: 'narr', text: late ? '🔥 폭염경보 35°C의 금요일 오후. 정류장 공고가 바뀌었어요: 막차 16:20 → 16:40.' : '🔥 폭염경보 35°C의 금요일 오후. 정류장 앞에는 "지난달 오후 4시 20분 버스 탑승 기록 0명. 다음 주부터 운행 중단 예정." 공고가 붙었어요.' },
    { who: 'left', text: r.story },
    { who: 'narr', text: `🎯 목표: ${r.goal}` },
    { who: 'narr', text: '🔍 탐정 미션: 📸 장벽 증거 사진 · 📜 법전 페이지 · 📒 건강자원 도감 · ⚖️ 침해 사례 사건을 모아요!' }
  ];
  if (ctx.kind === 'pilot') lines.splice(0, 1, { who: 'narr', text: '📌 학급이 결정한 개선안이 적용된 마을이에요. 무엇이 달라졌는지 살펴봐요.' });
  playScene({ bg, left: meArt('calm'), lines, onDone: () => banner('🔍 퀘스트 시작!', r.goal) });
}

function camBasis() {
  const y = S.cam.yaw;
  return { fx: -Math.sin(y), fz: -Math.cos(y), rx: Math.cos(y), rz: -Math.sin(y) };
}
function moveVector() {
  let jx = S.input.jx, jy = S.input.jy;
  const k = S.input.keys;
  if (k.has('ArrowUp') || k.has('KeyW')) jy -= 1;
  if (k.has('ArrowDown') || k.has('KeyS')) jy += 1;
  if (k.has('ArrowLeft') || k.has('KeyA')) jx -= 1;
  if (k.has('ArrowRight') || k.has('KeyD')) jx += 1;
  const l = Math.hypot(jx, jy);
  if (l > 1) { jx /= l; jy /= l; }
  const b = camBasis();
  return { x: b.fx * -jy + b.rx * jx, z: b.fz * -jy + b.rz * jx };
}

function updateVillage(dt) {
  const sim = S.sim;
  if (S.tutPending && performance.now() > S.tutAt && performance.now() - (S.lastSceneClose || 0) > 700 && $('vn').classList.contains('hidden') && !S.modalOpen) showTutorial();
  if (S.tour) { updateTour(dt); tickWorld(dt); S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.3; renderHud(); } drawMinimap(); return; }
  const paused = S.modalOpen || S.leaveT >= 0 || S.tutOn || !!S.cmp || !!S.camShot || (S.classPaused && S.net && !S.net.teacher);
  if (!paused && (!sim.outcome || sim.freeRoam)) sim.step(dt, moveVector());
  // 이벤트
  for (const e of sim.events.splice(0)) handleSimEvent(e);
  updateMissions(dt);
  updateMates(dt);
  updateEmotion(dt);
  tickWorld(dt);
  S.zoneT -= dt;
  if (S.zoneT <= 0) {
    S.zoneT = 0.4;
    const zn = R.zoneAt(sim.x, sim.z);
    if (zn && !S.zonesSeen.has(zn.id)) {
      S.zonesSeen.add(zn.id);
      banner(`${zn.icon} 새 장소 발견!`, zn.name);
    }
  }
  // 캐릭터 (미니맵 방향용 이동 방향 기억)
  if (S._px != null) { const dx = sim.x - S._px, dz = sim.z - S._pz, l = Math.hypot(dx, dz); if (l > 0.02) S.face = { x: dx / l, z: dz / l }; }
  S._px = sim.x; S._pz = sim.z;
  S.me.position.set(sim.x, sim.y, sim.z);
  S.me.rotation.y = sim.ry;
  updateOcclusion(stage.camera, S.world, S.me.position, dt);
  animateAvatar(S.me, sim.moving && !paused, dt);
  // 버스
  let pose;
  if (sim.freeRoam) {
    pose = { visible: false };
  } else if (S.leaveT >= 0) {
    S.leaveT += dt;
    pose = busPose(S.busRoute, sim.busMin, sim.busMin + 1 + S.leaveT * 1.6, false);
    S.me.visible = false;
    if (S.leaveT > 3.2 && !S.ended) { S.ended = true; showResult(); }
  } else pose = busPose(S.busRoute, sim.busMin, sim.clock, sim.boarded);
  S.bus.visible = !!pose.visible;
  if (pose.visible) { S.bus.position.set(pose.x, 0, pose.z); S.bus.rotation.y = pose.ry; }
  // 목표 표시
  updateGuide(dt);
  const tgt = guideTargetNow();
  S.beacon.visible = !!tgt && (!sim.outcome || sim.freeRoam);
  if (tgt) {
    S.beacon.position.set(tgt.x, R.heightAt(tgt.x, tgt.z), tgt.z);
    S.beacon.userData.arrow.position.y = 7 + Math.sin(performance.now() / 300) * 0.6;
    S.beacon.rotation.y += dt;
  }
  // 카메라
  const follow = S.leaveT >= 0 && pose.visible ? { x: pose.x, y: 0, z: pose.z } : { x: sim.x, y: sim.y, z: sim.z };
  villageCam(dt, follow, sim.moving && !paused);
  // HUD
  S.hudT -= dt;
  if (S.hudT <= 0) { S.hudT = 0.2; renderHud(); }
  placeBubble();
  drawMinimap();
}

const PLACE_ICON = { counsel: '💬', stop: '🚏', newstop: '🚏', hall: '🏛️', shelter: '🧊', school: '🏫', stairs: '🪜', lane: '☀️', home: '🏠', clinicSign: '🏥' };
function placeLabel(t) {
  if (!t) return null;
  const key = Object.keys(R.PLACES).find(k => R.PLACES[k] === t);
  if (key) return { icon: PLACE_ICON[key] || '📍', name: t.name };
  return { icon: t.icon || '📍', name: t.name || '목적지' };
}
// ───────── 길 안내 ─────────
function guideTargetNow() {
  if (S.guide?.custom) return S.guide.custom;
  return questTarget();
}
function startGuide(custom) {
  if (!S.sim) return;
  S.guide = { custom: custom || null, path: null, t: 0, key: '' };
  updateGuide(0, true);
  $('guideBox').classList.remove('hidden');
}
function stopGuide(msg) {
  S.guide = null;
  $('guideBox').classList.add('hidden');
  $('guideArrow').classList.add('hidden');
  if (S.world?.userData.guideDots) S.world.userData.guideDots.visible = false;
  if (msg) toast(msg, 'good');
}
function guideRoleKey() { const sim = S.sim; return sim.freeRoam || sim.outcome ? 'free' : sim.roleKey; }
function updateGuide(dt, force) {
  const g = S.guide, sim = S.sim;
  if (!g || !sim) return;
  const tgt = guideTargetNow();
  if (!tgt) { stopGuide(); return; }
  const r = (tgt.r || 0) + 2.5;
  const dist = Math.hypot(tgt.x - sim.x, tgt.z - sim.z);
  if (dist < r) { const lb = placeLabel(tgt); stopGuide(`${lb.icon} ${lb.name}에 도착했어요! 길 안내를 마쳤어요.`); return; }
  g.t -= dt;
  const key = `${Math.round(tgt.x)},${Math.round(tgt.z)}`;
  let off = 0;
  if (g.path) { let m = 1e9; for (const [x, z] of g.path.pts) { const d = Math.hypot(x - sim.x, z - sim.z); if (d < m) m = d; } off = m; }
  if (force || key !== g.key || (g.t <= 0 && off > 5) || g.t < -4) {
    g.key = key; g.t = 1.2;
    g.path = R.findPath(sim.x, sim.z, tgt.x, tgt.z, guideRoleKey(), sim.picks);
    drawGuideDots();
  }
  // 정보 상자
  const lb = placeLabel(tgt);
  const len = g.path ? g.path.len : dist;
  const sp = sim.speedNow();
  const mins = len / sp * R.CLOCK_RATE;
  const real = len / sp;
  let html = `<b>${lb.icon} ${esc(lb.name)}까지 ${Math.round(len)}m</b>`;
  if (!g.path) html = `<b>${lb.icon} ${esc(lb.name)}</b> · 갈 수 있는 길을 못 찾았어요. 주변을 직접 살펴보세요`;
  else if (sim.freeRoam || sim.outcome) html += `<span>🚶 약 ${Math.max(1, Math.round(real))}초</span>`;
  else html += `<span>🚶 예상 ${Math.max(1, Math.round(mins))}분</span><span>⏰ 도착 예상 ${R.fmt(sim.clock + mins)}</span>`;
  const gi = $('guideInfo');
  if (gi.innerHTML !== html) gi.innerHTML = html;
  // 화면 밖 목적지 화살표
  const a = $('guideArrow');
  _v.set(tgt.x, R.heightAt(tgt.x, tgt.z) + 2, tgt.z).project(stage.camera);
  const behind = _v.z > 1;
  let sx = _v.x, sy = _v.y;
  if (behind) { sx = -sx; sy = -sy; }
  const inside = !behind && Math.abs(sx) < 0.85 && Math.abs(sy) < 0.8;
  if (inside) a.classList.add('hidden');
  else {
    const ang = Math.atan2(-sy, sx);
    const k = 1 / Math.max(Math.abs(sx) / 0.86, Math.abs(sy) / 0.78, 1e-3);
    const ex = (sx * k * 0.5 + 0.5) * window.innerWidth, ey = (-sy * k * 0.5 + 0.5) * window.innerHeight;
    a.style.left = ex + 'px'; a.style.top = ey + 'px';
    a.querySelector('i').style.transform = `rotate(${ang}rad)`;
    a.querySelector('span').textContent = `${lb.icon} ${Math.round(len)}m`;
    a.classList.remove('hidden');
  }
  const dots = S.world?.userData.guideDots;
  if (dots) dots.material.opacity = 0.55 + Math.sin(performance.now() / 260) * 0.2;
}
const GUIDE_MAX = 90;
function drawGuideDots() {
  const w = S.world;
  if (!w) return;
  let dots = w.userData.guideDots;
  if (!dots) {
    const geo = new THREE.CircleGeometry(0.6, 14); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffa000, transparent: true, opacity: 0.8, depthWrite: false });
    dots = new THREE.InstancedMesh(geo, mat, GUIDE_MAX);
    dots.renderOrder = 3; dots.frustumCulled = false;
    w.add(dots); w.userData.guideDots = dots;
  }
  const g = S.guide, pts = g?.path?.pts;
  if (!pts || pts.length < 2) { dots.visible = false; return; }
  // 2m 간격 점선 (발자국 느낌), 가까운 곳부터 최대 90개
  const m = new THREE.Matrix4();
  let n = 0, carry = 1;
  for (let i = 1; i < pts.length && n < GUIDE_MAX; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const L = Math.hypot(bx - ax, bz - az);
    for (let d = carry; d < L && n < GUIDE_MAX; d += 2.2) {
      const x = ax + (bx - ax) * d / L, z = az + (bz - az) * d / L;
      m.makeTranslation(x, R.heightAt(x, z) + 0.09, z);
      dots.setMatrixAt(n++, m);
      carry = d + 2.2 - L;
    }
    if (L < carry) carry -= L;
  }
  dots.count = n; dots.instanceMatrix.needsUpdate = true; dots.visible = true;
}

function questTarget() {
  const sim = S.sim;
  const P = R.PLACES;
  if (sim.freeRoam || sim.outcome) return nearestMission();
  if (sim.roleKey === 'sora') {
    if (sim.counsel === 'none' || sim.counsel === 'waiting') return P.counsel;
    return sim.stopPlace;
  }
  if (sim.roleKey === 'oksun') {
    if (sim.picks.includes('hall')) return P.hall;
    if (sim.busState === 'gone' && !sim.boarded) return P.shelter;
    return sim.stopPlace;
  }
  return sim.stopPlace;
}

function handleSimEvent(e) {
  if (e.type === 'thought') showBubble(e.text);
  else if (e.type === 'barrier') { toast(`🚧 어려움 발견 · ${e.place}: ${e.text}`, 'barrier'); renderQuest(); }
  else if (e.type === 'info') toast(e.text);
  else if (e.type === 'counsel') openCounsel();
  else if (e.type === 'busArrive') {
    toast('🚌 막차가 정류장에 도착했어요! 1분 뒤 떠나요.', 'good'); sfx('bus');
    const st = S.sim.stopPlace;
    if (!S.modalOpen && Math.hypot(S.sim.x - st.x, S.sim.z - st.z) > 30) startCamShot(st.x, st.z, '🚌 막차가 정류장에 왔어요!');
  }
  else if (e.type === 'busGone') toast('🚌 막차가 떠났어요…', 'barrier');
  else if (e.type === 'end') {
    renderQuest();
    if (S.sim.boarded) { S.leaveT = 0; toast('🚌 버스에 탔어요!', 'good'); sfx('joy'); }
    else {
      // 막차를 놓치거나 기록이 끝나도 계속 걸으며 미션을 할 수 있게
      S.sim.freeRoam = true;
      const rid = S.runId;
      setTimeout(() => { if (!S.ended && S.runId === rid) { S.ended = true; showResult(); } }, 1600);
    }
  }
  renderActions();
}

function showBubble(text) {
  const b = $('bubble');
  b.textContent = text;
  b.classList.remove('hidden');
  S.bubbleUntil = performance.now() + 4800;
}
const _v = new THREE.Vector3();
function placeBubble() {
  const b = $('bubble');
  if (b.classList.contains('hidden') || !S.me) return;
  if (performance.now() > S.bubbleUntil || !S.me.visible) { b.classList.add('hidden'); return; }
  _v.set(S.me.position.x, S.me.position.y + 4.6, S.me.position.z).project(stage.camera);
  b.style.left = `${(_v.x * 0.5 + 0.5) * window.innerWidth}px`;
  b.style.top = `${(-_v.y * 0.5 + 0.5) * window.innerHeight}px`;
}

function renderHud() {
  const sim = S.sim;
  if (!sim) return;
  $('clock').textContent = sim.freeRoam ? '🔍 탐사' : R.fmt(sim.clock);
  const left = sim.busMin - sim.clock;
  const bi = $('busInfo');
  if (sim.freeRoam) { bi.textContent = '자유 탐사 · 탐정 미션을 모아요'; bi.className = ''; }
  else if (sim.boarded) { bi.textContent = '🚌 버스 탑승!'; bi.className = ''; }
  else if (sim.busState === 'gone') { bi.textContent = `막차 ${R.fmt(sim.busMin)} · 떠났어요`; bi.className = 'urgent'; }
  else if (sim.busState === 'atStop') { bi.textContent = `🚌 막차가 ${sim.stopPlace.name}에 있어요!`; bi.className = 'urgent'; }
  else { bi.textContent = `막차 ${R.fmt(sim.busMin)} (${sim.stopPlace.name}) · ${Math.max(0, Math.ceil(left))}분 남음`; bi.className = left < 6 ? 'urgent' : ''; }
  const emo = S.emoOverride && performance.now() < S.emoOverride.until ? S.emoOverride.emo : R.emotionOf(sim.mood);
  const em = R.EMOTIONS[emo];
  $('ccEmotion').textContent = `${em.emoji} ${em.label}`;
  $('moodBar').style.width = `${sim.mood}%`;
  const key = `${sim.roleIndex}_${emo}`;
  if ($('portrait').dataset.key !== key) { $('portrait').dataset.key = key; $('portrait').innerHTML = portrait(sim.roleIndex, emo); }
  if (sim.roleIndex === 1) $('heatBar').style.width = `${sim.heat}%`;
  if (S.lastActionsKey !== actionsKey()) renderActions();
}

function renderQuest(reset) {
  const sim = S.sim;
  if (!sim) return;
  if (sim.freeRoam || sim.outcome) {
    // 주민 이야기 결과는 기록으로, 화면에는 새 탐정 임무
    const ft = FREE_TASKS[sim.roleKey];
    $('goalText').textContent = '🔍 새로운 탐정 임무';
    const goals = (sim.outcome?.goals || []).map(g => `<li class="res ${g.ok ? 'ok' : g.part ? 'part' : 'no'}">${g.ok ? '✅' : g.part ? '🔸' : '❌'} ${esc(g.text)}</li>`).join('');
    $('questList').innerHTML = `<li class="plain sub">📜 주민 이야기 결과</li>${goals}<li class="plain sub ft">${esc(ft.title)}</li>`
      + ft.tasks.map(t => `<li class="${t.check(S.nb) ? 'done' : ''}">${esc(t.text)}</li>`).join('');
  } else {
    $('goalText').textContent = '🎯 ' + ROLES[sim.roleIndex].goal;
    $('questList').innerHTML = sim.questState().map(q => `<li class="${q.done ? 'done' : ''}">${esc(q.text)}</li>`).join('');
  }
  // 지금 할 일 1개
  let cur = null;
  if (sim.freeRoam || sim.outcome) {
    const t = FREE_TASKS[sim.roleKey].tasks.find(t => !t.check(S.nb));
    cur = t ? t.text : '새 탐정 임무를 모두 해냈어요! 주민회의를 준비해요';
  } else {
    const q = sim.questState().find(q => !q.done);
    cur = q ? q.text : '기록을 마무리해요';
  }
  const cm = $('curMission');
  const ch = `<span class="cm-t">👉 ${esc(cur)}</span><span class="cm-g">🧭 ${S.guide ? '길 안내 중' : '길 안내'}</span>`;
  if (cm.innerHTML !== ch) cm.innerHTML = ch;
  cm.classList.toggle('on', !!S.guide);
  const c = nbCounts();
  const MS = missionState(c);
  $('questProg').innerHTML = `⭐ 필수 <b>${MS.reqDone}</b>/${MS.req.length} · 🎁 ${MS.optDone}/${MS.opt.length}`;
  const row = (ok, txt) => `<li class="${ok ? 'done' : ''}">${txt}</li>`;
  const M = missionState(c);
  $('missionList').innerHTML = `<li class="plain sub">⭐ 필수 미션 <b>${M.reqDone}</b>/${M.req.length}</li>` + M.req.map(m => row(m.ok, m.html)).join('')
    + (M.reqDone === M.req.length ? '<li class="plain good">✅ 필수 미션 완료! 주민회의 준비 끝</li>' : '')
    + `<li class="plain sub">🎁 도전 미션(선택) <b>${M.optDone}</b>/${M.opt.length}</li>` + M.opt.map(m => row(m.ok, m.html)).join('') + zqQuestRows();
  if (M.reqDone === M.req.length && !S.reqBanner) { S.reqBanner = true; banner('⭐ 필수 미션 완료!', '이제 주민회의에 참여할 수 있어요. 도전 미션도 해 볼까요?'); }
    + row(c.res >= RES_GOAL, `📒 건강자원 도감 <b>${c.res}</b>/${RES_GOAL}`) + row(c.cases >= 3, `⚖️ 침해 사례 사건 <b>${c.cases}</b>/3`) + row(c.zq >= ZONE_QUESTS.length, `🔑 건강권 낱말 카드 <b>${c.zq}</b>/${ZONE_QUESTS.length}`) + zqQuestRows() + `<li class="plain">🤝 마을 사람과 대화 <b>${c.talks}</b></li>`;
  $('barrierCount').textContent = sim.barriers.length;
  $('barrierList').innerHTML = sim.barriers.slice(-3).map(b => `<li>${TAGS[b.tag]?.emoji || ''} <b>${esc(b.place)}</b> ${esc(b.text)}</li>`).join('');
}

function actionsKey() {
  const sim = S.sim;
  if (S.mode !== 'village' || !sim) return S.mode;
  return [sim.outcome ? 1 : 0, sim.freeRoam ? 1 : 0, sim.counsel, sim.near('counsel', 1), sim.canWaitForBus(), !!sim.benchNearby(), S.modalOpen, S.nearKey].join('|');
}
function renderActions() {
  const box = $('actions');
  S.lastActionsKey = actionsKey();
  if (S.mode === 'hall') return renderHallActions();
  if (S.mode !== 'village' || !S.sim) { box.innerHTML = ''; return; }
  const sim = S.sim;
  const b = [];
  const nr = S.near;
  if (nr?.type === 'npc') b.push(`<button class="btn primary big" data-act="talk">💬 ${esc(nr.n.def.name)}와 대화</button>`);
  if (nr?.type === 'zq') { const st = zqSt(nr.zq.q.id); const nm = esc(nr.zq.q.giver.name); b.push(`<button class="btn ${st === 'done' || st === 'active' ? 'primary' : 'gold'} big" data-act="zq">${st === null ? `❗ ${nm}의 부탁 듣기` : st === 'ready' ? `❓ ${nm}에게 알려 주기` : `💬 ${nm}와 대화`}</button>`); }
  if (nr?.type === 'res') b.push(`<button class="btn primary big" data-act="res">📒 ${esc(nr.m.def.name)} 도감에 기록</button>`);
  b.push(`<button class="btn ${S.nearSpot ? 'primary big' : 'ghost'}" data-act="photo">📸 증거 사진</button>`);
  if (!sim.outcome) {
    if (sim.roleKey === 'sora' && sim.counsel === 'waiting' && sim.near('counsel', 1.5)) b.push(`<button class="btn primary big" data-act="counsel">💬 상담 받기</button>`);
    if (sim.canWaitForBus()) b.push(`<button class="btn mint big" data-act="wait">⏳ 버스 기다리기</button>`);
    if (sim.roleKey === 'oksun' && sim.benchNearby()) b.push(`<button class="btn mint big" data-act="bench">🪑 그늘 벤치에서 쉬기 (5분)</button>`);
    b.push(`<button class="btn ghost" data-act="giveup">기록 마치기</button>`);
  }
  box.innerHTML = b.join('');
}
$('actions').addEventListener('click', e => {
  const a = e.target.closest('[data-act]')?.dataset.act;
  if (!a) return;
  const sim = S.sim;
  if (a === 'counsel') openCounsel();
  else if (a === 'wait') { sim.waitForBus(); toast('정류장 그늘에서 버스를 기다렸어요.'); }
  else if (a === 'bench') sim.restOnBench();
  else if (a === 'talk' && S.near?.n) openTalk(S.near.n);
  else if (a === 'res' && S.near?.m) openResource(S.near.m);
  else if (a === 'zq' && S.near?.zq) openZoneQuest(S.near.zq);
  else if (a === 'photo') takePhoto();
  else if (a === 'giveup') {
    openModal(`<h2>여기서 기록을 마칠까요?</h2><p>목적지에 닿지 못한 채로 기록이 끝나요.</p>
      <button class="btn primary" id="yes">네, 마칠게요</button> <button class="btn ghost" id="no">계속 걷기</button>`, m => {
      m.querySelector('#yes').onclick = () => { closeModal(); sim.giveUp(); };
      m.querySelector('#no').onclick = closeModal;
    });
  } else if (a.startsWith('vote:')) toggleVote(a.slice(5));
  else if (a.startsWith('emote:')) sendEmote(a.slice(6));
  renderActions();
});

function openCounsel() {
  const sim = S.sim;
  if (!sim || sim.counsel !== 'waiting') return;
  const walk = sim.stopId === 'newstop' ? '새 정류장까지 걸어서 약 13분' : '정류장까지 걸어서 약 5~6분';
  const right = { ...standArt('npc', 'counselor'), name: '상담 선생님' };
  playScene({
    bg: 'counsel', left: meArt('worried'), right,
    lines: [
      { who: 'right', text: '소라 왔구나. 오늘 상담은 16:00부터 16:30까지야.' },
      { who: 'left', text: sim.busState === 'gone' ? `막차(${R.fmt(sim.busMin)})는 벌써 떠났어요…` : `그런데 막차가 ${R.fmt(sim.busMin)}이에요. ${walk}…` },
      { who: 'narr', text: `지금 시각 ${R.fmt(sim.clock)}. 어떻게 할까요?` }
    ],
    choices: [
      ...sim.counselOptions().map(k => ({
        html: {
          full: '끝까지 상담 받기 <small>16:30에 끝나요. 하고 싶은 말을 다 할 수 있어요.</small>',
          early: '16:12에 멈추고 정류장으로 뛰기 <small>막차는 탈 수 있을지도 몰라요. 상담은 중간에 끝나요.</small>',
          now: `지금(${R.fmt(sim.clock)}) 바로 멈추고 정류장으로 뛰기 <small>상담은 여기서 끝나요.</small>`
        }[k],
        on: () => { closeScene(); sim.counselAction(k); renderQuest(); renderActions(); }
      })),
      { html: '잠깐 밖에 나가기', on: () => closeScene() }
    ]
  });
}

// ───────── 대화 장면 (비주얼노벨식) ─────────
const SCENE_STYLE = {
  pharmacy: ['#d9f5ec', '#8fd3c0', '💊'], counsel: ['#fde3ec', '#e9a6bd', '💬'], healthroom: ['#e6f3ff', '#9cc7ef', '🩹'],
  center: ['#e4ecff', '#9db1e8', '🏢'], fire: ['#ffe2d6', '#f29a7a', '🚒'], road: ['#ffe9c4', '#e6b26a', '🚗'],
  home: ['#fff0d6', '#e9c48a', '🏡'], hall: ['#efe2f7', '#c3a1da', '🏛️'], stop: ['#dff6ef', '#8fd0bd', '🚏'],
  shelter: ['#e2f6df', '#9fd38f', '❄️'], library: ['#fff2d6', '#e3c27a', '📚'], park: ['#e6f7d6', '#a9d77f', '🌳'],
  clinic: ['#e3f1ff', '#95c2ee', '🏥'], sns: ['#2a2f3d', '#4b5266', '📱'], treat: ['#e3f1ff', '#95c2ee', '💉']
};
const NPC_SCENE = { pharm: 'pharmacy', counselor: 'counsel', schoolnurse: 'healthroom', social: 'center', fire: 'fire', police: 'road', visitnurse: 'home', chief: 'hall', driver: 'stop', grandpa: 'pharmacy' };
const THING_SCENE = { r_pharmacy: 'pharmacy', r_counsel: 'counsel', r_shelter: 'shelter', r_center: 'center', r_119: 'fire', r_library: 'library', r_park: 'park', r_clinic: 'clinic' };

// 3D 모델을 찍어서 만든 대체 초상화
let snapR = null;
const snapCache = new Map();
function modelShot(key, build) {
  if (snapCache.has(key)) return snapCache.get(key);
  try {
    if (!snapR) {
      const c = document.createElement('canvas'); c.width = 360; c.height = 480;
      snapR = { r: new THREE.WebGLRenderer({ canvas: c, alpha: true, antialias: true, preserveDrawingBuffer: true }), c };
      snapR.r.outputColorSpace = THREE.SRGBColorSpace;
    }
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xffffff, 0xb59a6a, 2.2));
    const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(2, 3, 4); sc.add(dl);
    const m = build();
    sc.add(m);
    const box = new THREE.Box3().setFromObject(m);
    const h = box.max.y - box.min.y, cy = (box.max.y + box.min.y) / 2;
    const cam = new THREE.PerspectiveCamera(30, 360 / 480, 0.1, 100);
    cam.position.set(0, cy + h * 0.05, h * 2.2);
    cam.lookAt(0, cy, 0);
    snapR.r.setClearColor(0x000000, 0);
    snapR.r.render(sc, cam);
    const url = snapR.c.toDataURL('image/png');
    snapCache.set(key, url);
    return url;
  } catch { return ''; }
}
function standArt(kind, key, emo = 'calm') {
  if (kind === 'role') {
    const p = A.portraitURL(R.ROLE_KEYS[key], emo) || A.portraitURL(R.ROLE_KEYS[key], 'calm');
    if (p) return { src: p, bust: true };
    const sh = A.sheet(R.ROLE_KEYS[key]);
    if (sh) return { src: sh.url.front };
    return { src: modelShot('role' + key, () => { const g = buildCharacter(key); g.userData.baseRing.visible = false; return g; }) };
  }
  if (kind === 'zq') { const zs = A.sheet(key.id); return zs ? { src: zs.url.front } : { src: modelShot('zq' + key.id, () => buildNPC(key)) }; }
  const sh = A.sheet(key);
  if (sh) return { src: sh.url.front };
  const def = [...RESOURCES, ...VILLAGERS].find(r => r.id === key);
  return { src: def ? modelShot('npc' + key, () => buildNPC(def)) : '' };
}
function sceneBg(id) {
  const u = A.url(`scenes/${id}.png`) || paintedScene(id);
  const st = SCENE_STYLE[id] || ['#fff3dc', '#ffd8a8', '🏘️'];
  return { u, st };
}

const VN = { lines: [], i: 0, typing: null, onDone: null, choices: null };
function playScene({ bg, caseArt, left, right, lines, choices, onDone }) {
  const el = $('vn');
  const b = sceneBg(bg);
  el.querySelector('.vn-bg').style.backgroundImage = b.u ? `url("${b.u}")` : `linear-gradient(180deg, ${b.st[0]}, ${b.st[1]})`;
  el.querySelector('.vn-mark').textContent = b.u ? '' : b.st[2];
  const ca = el.querySelector('.vn-case');
  const caseU = caseArt ? A.url(`cases/${caseArt}.png`) : null;
  ca.classList.toggle('hidden', !caseU);
  if (caseU) ca.src = caseU;
  const L = el.querySelector('.vn-left'), Rt = el.querySelector('.vn-right');
  L.classList.toggle('hidden', !left?.src); Rt.classList.toggle('hidden', !right?.src);
  if (left?.src) { L.src = left.src; L.classList.toggle('bust', !!left.bust); }
  if (right?.src) { Rt.src = right.src; Rt.classList.toggle('bust', !!right.bust); }
  VN.left = left; VN.right = right;
  VN.lines = lines || []; VN.i = 0; VN.onDone = onDone; VN.choices = choices || null;
  el.classList.remove('hidden');
  S.modalOpen = true;
  showLine();
}
function showLine() {
  const el = $('vn');
  const ch = el.querySelector('.vn-choices');
  ch.innerHTML = '';
  const ln = VN.lines[VN.i];
  if (!ln) { showChoices(); return; }
  const who = ln.who || 'narr';
  const name = who === 'left' ? VN.left?.name : who === 'right' ? VN.right?.name : '';
  el.querySelector('.vn-name').textContent = name || '';
  el.querySelector('.vn-name').classList.toggle('hidden', !name);
  el.querySelector('.vn-left').classList.toggle('dim', who === 'right');
  el.querySelector('.vn-right').classList.toggle('dim', who === 'left');
  el.querySelector('.vn-box').classList.toggle('narr', who === 'narr');
  const tx = el.querySelector('.vn-text');
  const full = ln.text;
  clearInterval(VN.typing);
  let n = 0;
  tx.innerHTML = '';
  el.querySelector('.vn-next').classList.add('hidden');
  VN.full = full;
  VN.typing = setInterval(() => {
    n += 2;
    tx.textContent = full.slice(0, n);
    if (n >= full.length) { clearInterval(VN.typing); VN.typing = null; afterTyped(); }
  }, 28);
}
function afterTyped() {
  const el = $('vn');
  const last = VN.i >= VN.lines.length - 1;
  if (last && VN.choices) showChoices();
  else el.querySelector('.vn-next').classList.remove('hidden');
}
function showChoices() {
  const el = $('vn');
  const ch = el.querySelector('.vn-choices');
  if (!VN.choices) { closeScene(); VN.onDone && VN.onDone(); return; }
  ch.innerHTML = VN.choices.map((c, i) => `<button class="vn-choice" data-i="${i}">${c.html || esc(c.t)}</button>`).join('');
  ch.querySelectorAll('[data-i]').forEach(b => b.onclick = e => { e.stopPropagation(); if (!VN.choices) return; const c = VN.choices[+b.dataset.i]; VN.choices = null; ch.querySelectorAll('button').forEach(x => x.disabled = true); c.on && c.on(); });
}
function vnAdvance() {
  if (VN.typing) { clearInterval(VN.typing); VN.typing = null; $('vn').querySelector('.vn-text').textContent = VN.full; afterTyped(); return; }
  if ($('vn').querySelector('.vn-choices').children.length) return;
  VN.i++;
  if (VN.i >= VN.lines.length) { if (VN.choices) showChoices(); else { closeScene(); VN.onDone && VN.onDone(); } return; }
  showLine();
}
function closeScene() {
  clearInterval(VN.typing); VN.typing = null;
  S.lastSceneClose = performance.now();
  $('vn').classList.add('hidden');
  S.modalOpen = !$('modal').classList.contains('hidden');
}
// 이어서 다른 장면으로 (같은 배경 유지)
function sceneFollow(opts) { playScene(opts); }
function meArt(emo) {
  const roleIdx = S.sim ? S.sim.roleIndex : (S.view?.role ?? S.practice.role);
  const e = emo || (S.sim ? R.emotionOf(S.sim.mood) : 'calm');
  return { ...standArt('role', roleIdx, e), name: ROLES[roleIdx].name };
}

// 배너(퀘스트 시작·미션 완료)
function banner(title, sub = '', kind = '') {
  const b = $('banner');
  b.className = 'banner ' + kind;
  b.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`;
  b.classList.remove('hidden');
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  clearTimeout(b._t);
  b._t = setTimeout(() => b.classList.add('hidden'), 3200);
}
const BADGES = {
  photos: ['🏅 증거 수집가', '장벽 증거 사진을 모두 모았어요'], laws: ['🏅 법전 완성', '건강권 관련 법규 6개를 모두 모았어요'],
  res: ['🏅 건강자원 박사', '건강자원 도감을 채웠어요'], cases: ['🏅 권리 지킴이', '침해 사례 사건을 모두 해결했어요']
};
function checkBadges(before) {
  const c = nbCounts();
  const goals = { photos: PHOTO_GOAL, laws: 6, res: RES_GOAL, cases: 3 };
  for (const k of Object.keys(goals)) if (before[k] < goals[k] && c[k] >= goals[k]) { banner(BADGES[k][0], BADGES[k][1], 'gold'); break; }
}
// ───────── 탐정 미션 (복습) ─────────
const THING_INFO = {
  r_pharmacy: '약을 짓고, 약을 안전하게 먹는 방법을 안내받는 곳',
  r_counsel: '마음이 힘들 때 상담을 받을 수 있는 곳',
  r_shelter: '폭염 때 누구나 들어와 더위를 피할 수 있는 냉방 쉼터',
  r_center: '복지 서비스를 상담하고 신청하는 곳',
  r_119: '화재·응급 상황에 출동하는 곳',
  r_library: '책과 인터넷으로 건강 정보를 찾을 수 있는 곳',
  r_park: '운동하며 몸과 마음의 건강을 지키는 곳',
  r_clinic: '주민이 진료와 예방접종을 받는 공공 보건기관 (읍내, 버스로 15분)'
};
function nbKey() { const n = S.net; return `makcha3d-nb-${n && !n.teacher ? n.code + '-' + n.seat : 'practice'}`; }
function loadNb() {
  try { const v = JSON.parse(localStorage.getItem(nbKey()) || 'null'); if (v && v.laws) { v.zq ||= {}; return v; } } catch { }
  return { laws: {}, res: {}, cases: {}, tags: {}, photos: [], talked: {}, story: '', zq: {} };
}
let nbSaveT = null;
function saveNb() {
  try { localStorage.setItem(nbKey(), JSON.stringify(S.nb)); } catch { }
  if (S.lastCounts) checkBadges(S.lastCounts);
  S.lastCounts = nbCounts();
  renderQuest();
  if (S.net && !S.net.teacher) {
    clearTimeout(nbSaveT);
    nbSaveT = setTimeout(() => {
      const nb = S.nb;
      api({ action: 'progress', code: S.net.code, key: S.net.key, nb: { laws: nb.laws, res: nb.res, cases: nb.cases, tags: nb.tags, talks: Object.keys(nb.talked).length, story: nb.story, zq: Object.fromEntries(Object.entries(nb.zq || {}).filter(([, v]) => v.st === 'done').map(([k, v]) => [k, !!v.ok])) } }).catch(() => { });
    }, 700);
  }
}
// ───────── 3-1 필수·선택 미션 (교사가 수량을 바꿀 수 있어요) ─────────
function reqCfg() { return { photos: 2, laws: 1, cases: 1, proposal: true, ...(S.view?.req || {}) }; }
function missionState(c = nbCounts()) {
  const q = reqCfg(), nb = S.nb || {};
  const storyDone = !!(S.sim?.outcome || nb.story);
  const req = [
    { ok: storyDone, html: '📖 주민 이야기 끝까지 해 보기' },
    q.photos > 0 && { ok: c.photos >= q.photos, html: `📸 장벽 증거 사진 <b>${Math.min(c.photos, q.photos)}</b>/${q.photos}` },
    q.laws > 0 && { ok: c.laws >= q.laws, html: `📜 관련 건강권 근거 <b>${Math.min(c.laws, q.laws)}</b>/${q.laws}` },
    q.cases > 0 && { ok: c.cases >= q.cases, html: `⚖️ 건강권 침해 사례 사건 <b>${Math.min(c.cases, q.cases)}</b>/${q.cases}` },
    q.proposal && { ok: !!nb.proposal?.saved, html: `📝 마을 개선 방안 제안 <button class="mini-btn" data-act-prop="1">${nb.proposal?.saved ? '고치기' : '쓰기'}</button>` }
  ].filter(Boolean);
  const npcN = S.npcs?.length || RESOURCES.filter(r => r.npc).length;
  const opt = [
    { ok: c.laws >= LAWS.length, html: `📜 법전 페이지 모두 <b>${c.laws}</b>/${LAWS.length}` },
    { ok: c.res >= RES_GOAL, html: `📒 건강자원 도감 <b>${Math.min(c.res, RES_GOAL)}</b>/${RES_GOAL}` },
    { ok: c.zq >= ZONE_QUESTS.length, html: `🔑 건강권 낱말 카드 <b>${c.zq}</b>/${ZONE_QUESTS.length}` },
    { ok: c.cases >= CASE_IDS.length, html: `⚖️ 침해 사건 모두 <b>${c.cases}</b>/${CASE_IDS.length}` },
    { ok: c.talks >= npcN, html: `🤝 모든 주민과 대화 <b>${Math.min(c.talks, npcN)}</b>/${npcN}` },
    { ok: (S.zonesSeen?.size || 0) >= R.ZONES.length, html: `🗺️ 숨겨진 장소 발견 <b>${S.zonesSeen?.size || 0}</b>/${R.ZONES.length}` }
  ];
  return { req, opt, reqDone: req.filter(m => m.ok).length, optDone: opt.filter(m => m.ok).length };
}
function nbCounts() {
  const nb = S.nb || { laws: {}, res: {}, cases: {}, tags: {}, talked: {} };
  const ok = o => Object.values(o).filter(Boolean).length;
  return { photos: Object.keys(nb.tags).length, laws: Object.keys(nb.laws).length, lawsOk: ok(nb.laws), res: Object.keys(nb.res).length, resOk: ok(nb.res), cases: Object.keys(nb.cases).length, casesOk: ok(nb.cases), talks: Object.keys(nb.talked).length, zq: Object.values(nb.zq || {}).filter(v => v.st === 'done').length };
}
function placeY(x, z) { return R.heightAt(x, z); }
function spawnMissions(world, picks) {
  S.npcs = []; S.scrolls = []; S.marks = []; S.spots = []; S.scrollCool = {}; S.nearKey = '';
  for (const r of RESOURCES.filter(r => r.npc)) {
    const av = makeNPCAvatar(r, `💬 ${r.name}`);
    av.position.set(r.x, placeY(r.x, r.z), r.z); world.add(av);
    S.npcs.push({ def: r, av, kind: 'res' });
  }
  for (const v of VILLAGERS) {
    const av = makeNPCAvatar(v, `💬 ${v.name}`);
    av.position.set(v.x, placeY(v.x, v.z), v.z); world.add(av);
    S.npcs.push({ def: v, av, kind: 'villager' });
  }
  for (const law of LAWS) if (!(law.id in S.nb.laws)) {
    const o = makeScroll(); o.position.set(law.x, placeY(law.x, law.z) + 2, law.z); world.add(o);
    S.scrolls.push({ law, o });
  }
  for (const r of RESOURCES.filter(r => !r.npc)) if (!(r.id in S.nb.res)) {
    const m = makeMarker(`📒 ${r.name}`, '#3d9970'); m.position.set(r.x, placeY(r.x, r.z), r.z); world.add(m);
    S.marks.push({ def: r, m });
  }
  for (const sp of photoSpots(picks)) if (!(sp.id in S.nb.tags)) {
    const m = makeMarker('🔍 장벽 증거?', '#ff9d00'); m.position.set(sp.x, placeY(sp.x, sp.z), sp.z); world.add(m);
    S.spots.push({ def: sp, m });
  }
  spawnZoneQuests(world);
  S.car = buildCar(); S.car.visible = false; S.car.userData.x = -80; world.add(S.car); S.carT = 3;
  S.sweat = makeLabel('💦', { size: 60, scale: 0.02, bg: 'none', depthTest: false, renderOrder: 12 });
  S.sweat.visible = false; world.add(S.sweat);
}
function removeObj(o) { if (o && o.parent) o.parent.remove(o); }

function updateMissions(dt) {
  const sim = S.sim, px = sim.x, pz = sim.z;
  const t = performance.now() / 1000;
  for (const sc of S.scrolls) { sc.o.userData.spin.rotation.x += dt * 1.5; sc.o.position.y = placeY(sc.law.x, sc.law.z) + 2 + Math.sin(t * 2 + sc.law.x) * 0.3; }
  for (const m of [...S.marks, ...S.spots]) m.m.userData.ring.material.opacity = 0.35 + 0.3 * Math.sin(t * 3);
  for (const n of S.npcs) {
    animateAvatar(n.av, false, dt);
    if (Math.hypot(n.def.x - px, n.def.z - pz) < 9) n.av.rotation.y = Math.atan2(px - n.def.x, pz - n.def.z);
  }
  if (S.car) {
    S.carT -= dt;
    if (S.carT <= 0 && !S.car.visible) { S.car.visible = true; S.car.userData.x = -78; }
    if (S.car.visible) {
      S.car.userData.x += dt * 22;
      S.car.position.set(S.car.userData.x, 0, 4.4);
      if (S.car.userData.x > 12) { S.car.visible = false; S.carT = 7 + Math.random() * 6; }
    }
  }
  if (S.world?.userData?.haze) S.world.userData.haze.offset.y = (t * 0.35) % 1;
  // 더위 화면 효과·땀
  const shaded = R.isShaded(px, pz, sim.picks) || sim.inCool?.();
  const heatLv = sim.roleKey === 'oksun' && !sim.freeRoam ? sim.heat / 100 : 0;
  $('heatFx').style.opacity = String(Math.min(0.95, (shaded ? 0.12 : 0.38) + heatLv * 0.55));
  if (S.sweat) {
    S.sweat.visible = !shaded && (sim.moving || heatLv > 0.5) && S.me.visible;
    S.sweat.position.set(px + 0.9, sim.y + 4.2 + Math.sin(t * 6) * 0.15, pz);
  }
  updateZoneQuests(dt, t);
  if (S.modalOpen || S.leaveT >= 0) return;
  if (checkZoneQuestTasks(px, pz)) return;
  // 법전 페이지 줍기
  for (const sc of S.scrolls) {
    if (Math.hypot(sc.law.x - px, sc.law.z - pz) < 2.8 && !((S.scrollCool[sc.law.id] || 0) > t)) { S.scrollCool[sc.law.id] = t + 6; openLawQuiz(sc); return; }
  }
  // 사건: 통학로
  const Z = ROAD_ZONE;
  const inRoad = px > Z.x0 && px < Z.x1 && pz > Z.z0 && pz < Z.z1;
  if (inRoad && S.roadArmed && !('road' in S.nb.cases)) {
    S.roadArmed = false;
    S.car.visible = true; S.car.userData.x = px - 26;
    toast('🚗 차가 바로 옆으로 쌩 지나가요!', 'barrier');
    const rid = S.runId;
    setTimeout(() => { if (S.runId !== rid) return; if (!S.modalOpen) openCase('road'); else S.roadArmed = true; }, 1100);
  }
  if (!inRoad) S.roadArmed = true;
  // 사건: SNS
  if (S.snsAt && performance.now() > S.snsAt && !('sns' in S.nb.cases) && !S.nb.later?.sns && canInterrupt()) { S.snsAt = 0; phonePing(); return; }
  // 가까운 대상
  let near = null, best = 99;
  for (const n of S.npcs) { const d = Math.hypot(n.def.x - px, n.def.z - pz); if (d < 4.5 && d < best) { best = d; near = { type: 'npc', n }; } }
  for (const m of S.marks) { const d = Math.hypot(m.def.x - px, m.def.z - pz); if (d < 4.8 && d < best) { best = d; near = { type: 'res', m }; } }
  for (const zq of S.zqs || []) { const g = zq.q.giver; const d = Math.hypot(g.x - px, g.z - pz); if (d < 4.8 && d < best) { best = d; near = { type: 'zq', zq }; } }
  let spot = null, sbest = 6.5;
  for (const sp of S.spots) { const d = Math.hypot(sp.def.x - px, sp.def.z - pz); if (d < sbest) { sbest = d; spot = sp; } }
  const key = (near ? near.type + (near.n?.def.id || near.m?.def.id || near.zq?.q.id + zqSt(near.zq.q.id)) : '') + '|' + (spot ? spot.def.id : '');
  S.near = near; S.nearSpot = spot;
  if (key !== S.nearKey) {
    S.nearKey = key;
    renderActions();
    if (spot) toast('🔍 장벽 증거가 보여요! 📸 버튼으로 찍어 두세요.');
  }
}


// ───────── 구역 퀘스트 (건강권 낱말 카드) ─────────
function zqSt(id) { return S.nb?.zq?.[id]?.st || null; }
function spawnZoneQuests(world) {
  S.zqs = [];
  S.nb.zq ||= {};
  for (const q of ZONE_QUESTS) {
    const g = q.giver;
    const av = makeNPCAvatar(g, `${q.icon} ${g.name}`);
    av.position.set(g.x, placeY(g.x, g.z), g.z); world.add(av);
    const marks = {};
    for (const [k, txt, bg, bd] of [['new', '❗', '#ffcf3f', '#e09a00'], ['ready', '❓', '#c27be8', '#7d3fb0'], ['done', '✅', 'rgba(255,255,255,.9)', '#48a162']]) {
      const m = makeLabel(txt, { size: 64, scale: 0.019, bg, border: bd, depthTest: false, renderOrder: 11 });
      m.position.y = 6.4; m.visible = false; av.add(m); marks[k] = m;
    }
    const items = (q.task.items || []).map((it, i) => {
      const m = makeMarker(`${it.emoji} ${it.name}`, '#b46ee0');
      m.position.set(it.x, placeY(it.x, it.z), it.z); m.visible = false; world.add(m);
      return { it, i, m };
    });
    let goal = null;
    if (q.task.type === 'visit') {
      goal = makeMarker(`${q.icon} 여기로!`, '#b46ee0');
      goal.position.set(q.task.x, placeY(q.task.x, q.task.z) + (R.onBoardwalk(q.task.x, q.task.z) ? 0.6 : 0), q.task.z); goal.visible = false; world.add(goal);
    }
    S.zqs.push({ q, av, marks, items, goal });
  }
  refreshZq();
}
function refreshZq() {
  for (const zq of S.zqs || []) {
    const s = S.nb.zq[zq.q.id] || {};
    const st = s.st || null;
    zq.marks.new.visible = st === null;
    zq.marks.ready.visible = st === 'ready';
    zq.marks.done.visible = st === 'done';
    for (const it of zq.items) it.m.visible = st === 'active' && !(s.got || []).includes(it.i);
    if (zq.goal) zq.goal.visible = st === 'active';
  }
}
function updateZoneQuests(dt, t) {
  for (const zq of S.zqs || []) {
    animateAvatar(zq.av, false, dt);
    const g = zq.q.giver;
    if (Math.hypot(g.x - S.sim.x, g.z - S.sim.z) < 10) zq.av.rotation.y = Math.atan2(S.sim.x - g.x, S.sim.z - g.z);
    for (const k of ['new', 'ready']) if (zq.marks[k].visible) zq.marks[k].position.y = 6.4 + Math.sin(t * 3) * 0.3;
    for (const it of zq.items) if (it.m.visible) it.m.userData.ring.material.opacity = 0.35 + 0.3 * Math.sin(t * 3 + it.i);
    if (zq.goal?.visible) zq.goal.userData.ring.material.opacity = 0.35 + 0.3 * Math.sin(t * 3);
  }
}
// 할 일 진행(물건 줍기·장소 찾아가기). 장면이 열리면 true
function checkZoneQuestTasks(px, pz) {
  for (const zq of S.zqs || []) {
    const q = zq.q, s = S.nb.zq[q.id];
    if (!s || s.st !== 'active') continue;
    if (q.task.type === 'collect') {
      for (const it of zq.items) {
        if (!it.m.visible || Math.hypot(it.it.x - px, it.it.z - pz) > 3) continue;
        s.got = [...(s.got || []), it.i];
        it.m.visible = false;
        const n = s.got.length, all = q.task.items.length;
        if (n >= all) {
          s.st = 'ready'; saveNb(); refreshZq();
          banner(`${q.icon} 다 찾았어요!`, `${q.giver.name}에게 돌아가 알려 주세요 ❓`);
        } else { saveNb(); toast(`${it.it.emoji} ${it.it.name} 찾음! (${n}/${all})`, 'good'); }
      }
    } else if (Math.hypot(q.task.x - px, q.task.z - pz) < q.task.r) {
      s.st = 'ready'; saveNb(); refreshZq();
      playScene({ bg: q.zone, left: meArt('happy'), lines: [{ who: 'narr', text: q.task.arrive }, { who: 'narr', text: `❓ ${q.giver.name}에게 돌아가 알려 주세요.` }] });
      return true;
    }
  }
  return false;
}
function zqTargets() {
  const out = [];
  for (const zq of S.zqs || []) {
    const st = zqSt(zq.q.id);
    if (st === 'done') continue;
    if (st === 'active') {
      for (const it of zq.items) if (it.m.visible) out.push({ x: it.it.x, z: it.it.z });
      if (zq.goal) out.push({ x: zq.q.task.x, z: zq.q.task.z });
    } else out.push({ x: zq.q.giver.x, z: zq.q.giver.z });
  }
  return out;
}
function zqQuestRows() {
  if (!S.nb?.zq) return '';
  return (S.zqs || []).filter(zq => ['active', 'ready'].includes(zqSt(zq.q.id))).map(zq => {
    const s = S.nb.zq[zq.q.id], q = zq.q;
    const prog = s.st === 'ready' ? `❓ ${esc(q.giver.name)}에게 알리기` : q.task.items ? `${esc(q.task.text)} <b>${(s.got || []).length}</b>/${q.task.items.length}` : esc(q.task.text);
    return `<li class="plain zq">${q.icon} ${prog}</li>`;
  }).join('');
}
function zqArt(q) { return { ...standArt('zq', q.giver), name: q.giver.name }; }
function openZoneQuest(zq) {
  const q = zq.q, st = zqSt(q.id);
  const right = zqArt(q);
  const bg = q.zone;
  if (st === null) {
    playScene({
      bg, left: meArt(), right,
      lines: [{ who: 'narr', text: `${q.icon} ${q.title}` }, ...q.intro.map(t => ({ who: 'right', text: t })), { who: 'narr', text: `📜 퀘스트: ${q.task.text}` }],
      choices: [
        { html: '좋아요, 도와 드릴게요! <small>퀘스트를 받아요</small>', on: () => { S.nb.zq[q.id] = { st: 'active', got: [] }; S.nb.talked[q.id] = 1; saveNb(); refreshZq(); closeScene(); banner(`${q.icon} 새 퀘스트!`, q.task.text); renderActions(); } },
        { html: '조금 이따 올게요', on: () => closeScene() }
      ]
    });
  } else if (st === 'active') {
    const s = S.nb.zq[q.id];
    playScene({ bg, left: meArt(), right, lines: [{ who: 'right', text: `부탁해! ${q.task.text}${q.task.items ? ` (${(s.got || []).length}/${q.task.items.length})` : ''}` }, { who: 'narr', text: '🟣 보라색 표시를 찾아가 보세요. 지도(🗺️)에도 보여요.' }] });
  } else if (st === 'ready') {
    playScene({
      bg, left: meArt('happy'), right,
      lines: [...q.report.map(t => ({ who: 'right', text: t })), { who: 'narr', text: `🔑 건강권 퀴즈 · ${q.quiz.q}` }],
      choices: [...q.quiz.opts].sort(() => Math.random() - 0.5).map(o => ({ t: o.t, on: () => finishZoneQuest(zq, o, bg, right) }))
    });
  } else {
    playScene({ bg, left: meArt(), right, lines: [{ who: 'right', text: `고마워! 덕분에 알게 됐어. “${q.key}” — 건강권은 그렇게 지켜져야 해.` }] });
  }
}
function finishZoneQuest(zq, o, bg, right) {
  const q = zq.q;
  S.nb.zq[q.id] = { st: 'done', ok: o.ok, got: S.nb.zq[q.id]?.got || [] };
  const zn = R.ZONES.find(z => z.id === q.zone);
  S.sim?.barrier(zn ? zn.name : q.giver.name, q.barrier.text, 0, q.barrier.tag);
  saveNb(); refreshZq(); renderActions();
  const lines = [{ who: 'narr', text: (o.ok ? '✅ 정답! ' : '🤔 다시 생각해 봐요. ') + o.fb }];
  if (!o.ok) lines.push({ who: 'narr', text: `👉 알맞은 답: ${q.quiz.opts.find(x => x.ok).t}` });
  lines.push({ who: 'narr', text: `🛡️ 관련 권리: ${q.right}` });
  lines.push({ who: 'narr', text: `🔑 건강권 낱말 카드 “${q.key}”를 얻었어요! · 🏅 ${q.badge} (${nbCounts().zq}/${ZONE_QUESTS.length})` });
  playScene({
    bg, left: { ...meArt(o.ok ? 'happy' : 'worried') }, right, lines,
    onDone: () => { if (nbCounts().zq >= ZONE_QUESTS.length && !S.nb.zqFinal) setTimeout(openZqFinal, 300); }
  });
}
function zqSentenceHtml(nb) {
  const have = new Set(ZONE_QUESTS.filter(q => nb.zq?.[q.id]?.st === 'done').map(q => q.key));
  return esc(ZQ_SENTENCE).replace(/\{([^}]+)\}/g, (_, k) => have.has(k) ? `<span class="keycard">${k}</span>` : '<span class="keycard empty">？？？</span>');
}
function zqNotebook(nb) {
  return `<div class="lawcard"><b>🔑 건강권이란?</b><p class="zqsent">${zqSentenceHtml(nb)}</p><small>마을 바깥 구역의 ❗ 주민을 도우면 낱말 카드를 얻어요.</small></div>`
    + ZONE_QUESTS.map(q => {
      const s = nb.zq?.[q.id];
      const zn = R.ZONES.find(z => z.id === q.zone);
      if (s?.st === 'done') return `<div class="lawcard"><b>${q.icon} ${esc(q.title)}</b> ${s.ok ? '✅' : '❌'} <span class="keycard sm">${esc(q.key)}</span><p>🏅 ${esc(q.badge)} · ${esc(q.barrier.text)}<br><small>관련 권리: ${esc(q.right)}</small></p></div>`;
      return `<div class="lawcard locked"><b>${q.icon} ${s ? esc(q.title) : '???'}</b><p>${s ? `진행 중: ${esc(q.task.text)}` : `${zn ? esc(zn.icon + ' ' + zn.name) : ''}에서 ❗ 주민을 찾아보세요.`}</p></div>`;
    }).join('');
}
function openZqFinal() {
  S.nb.zqFinal = true; saveNb();
  openModal(`<h2>🏅 건강권 낱말 카드를 모두 모았어요!</h2>
    <p class="zqsent big">${zqSentenceHtml(S.nb)}</p>
    <div class="chips">${ZONE_QUESTS.map(q => `<span class="chip on" style="--c:#9b59d0">${esc(q.badge)}</span>`).join('')}</div>
    <p class="hint">이 문장을 마무리 시간 ‘건강권이란 ___’에 내 말로 바꿔 써 보세요.</p>
    <button class="btn primary" id="ok">계속 탐사하기</button>`, m => m.querySelector('#ok').onclick = closeModal);
}

// 법전 카드: ① 명칭·성격 ② 원문 ③ 쉬운 해설 ④ 우리 마을 ⑤ 회의에서 쓰는 근거
function lawCardFull(l, mark, badge = '') {
  const txt = mark ? esc(l.text).replace(esc(l.blank), `<mark>${esc(l.blank)}</mark>`) : esc(l.text);
  return `<div class="lawcard full"><span class="scope ${l.scope === '세계' ? 'w' : ''}">${esc(l.scope)}</span><span class="ltype">${esc(l.type || '')}</span><b>${esc(l.src)}</b> ${badge}
    <p class="ltext">“${txt}”</p>${l.note ? `<p class="lnote">※ ${esc(l.note)}</p>` : ''}
    <details><summary>쉽게 풀어 보기 · 우리 마을과 연결</summary>
      <p><b>📘 어떤 문서?</b> ${esc(l.kind || '')}</p>
      <p><b>🗣️ 쉬운 해설</b> ${esc(l.easy || '')}</p>
      <p><b>🏘️ 우리 마을 사례</b> ${esc(l.local || '')}</p>
      <p><b>🙋 주민회의 근거 문장</b> “${esc(l.use || '')}”</p>
    </details></div>`;
}
function blankText(law) {
  return esc(law.text).replace(esc(law.blank), '<span class="blank">______</span>');
}
function openLawQuiz(sc) {
  const law = sc.law;
  const opts = [...law.opts].sort(() => Math.random() - 0.5);
  openModal(`<h2>📜 법전 페이지를 찾았어요!</h2>
    <div class="lawcard"><span class="scope ${law.scope === '세계' ? 'w' : ''}">${esc(law.scope)}</span><b>${esc(law.src)}</b><p>${blankText(law)}</p></div>
    <p><b>빈칸에 알맞은 말은?</b></p>
    ${opts.map(o => `<button class="choice" data-o="${esc(o)}">${esc(o)}</button>`).join('')}
    <button class="btn ghost" id="later">나중에 풀기</button>`, m => {
    m.querySelector('#later').onclick = closeModal;
    m.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
      const ok = b.dataset.o === law.blank;
      S.nb.laws[law.id] = ok;
      removeObj(sc.o); S.scrolls = S.scrolls.filter(x => x !== sc);
      saveNb();
      openModal(`<h2>${ok ? '✅ 정답!' : '❌ 아쉬워요'}</h2>
        ${lawCardFull(law, true)}
        <p class="hint">📓 탐정 노트의 ‘법전’에 저장했어요. (${nbCounts().laws}/6)</p>
        <button class="btn primary" id="ok">계속 탐사하기</button>`, mm => mm.querySelector('#ok').onclick = closeModal);
    });
  });
}

function openTalk(n) {
  const d = n.def;
  S.nb.talked[d.id] = 1;
  saveNb();
  const isRes = n.kind === 'res';
  const asked = isRes && (d.id in S.nb.res);
  const right = { ...standArt('npc', d.id), name: d.name };
  const left = meArt();
  const lines = [{ who: 'left', text: '안녕하세요!' }, ...d.talk.map(t => ({ who: 'right', text: t }))];
  let choices = null;
  if (isRes && !asked) {
    lines.push({ who: 'narr', text: `📒 ${d.name}은(는) 어떤 건강 자원일까요?` });
    choices = [
      { html: '🧑‍⚕️ 인적 건강 자원 <small>도움을 주는 사람</small>', on: () => answerRes(d, 'human', NPC_SCENE[d.id], left, right) },
      { html: '🏥 물적 건강 자원 <small>시설·기관·물건</small>', on: () => answerRes(d, 'thing', NPC_SCENE[d.id], left, right) }
    ];
  } else if (d.caseId && !(d.caseId in S.nb.cases)) {
    choices = [{ html: '할아버지께 답해 드리기 ▶', on: () => openCase(d.caseId) }];
  }
  playScene({ bg: NPC_SCENE[d.id] || 'home', left, right, lines, choices });
}
function openResource(mk) {
  const d = mk.def;
  const left = meArt();
  playScene({
    bg: THING_SCENE[d.id] || 'home', left,
    lines: [{ who: 'narr', text: `📒 ${d.name} — ${THING_INFO[d.id] || ''}` }, { who: 'narr', text: `${d.name}은(는) 어떤 건강 자원일까요?` }],
    choices: [
      { html: '🧑‍⚕️ 인적 건강 자원 <small>도움을 주는 사람</small>', on: () => { answerRes(d, 'human', THING_SCENE[d.id], left); removeObj(mk.m); S.marks = S.marks.filter(x => x !== mk); } },
      { html: '🏥 물적 건강 자원 <small>시설·기관·물건</small>', on: () => { answerRes(d, 'thing', THING_SCENE[d.id], left); removeObj(mk.m); S.marks = S.marks.filter(x => x !== mk); } }
    ]
  });
}
function answerRes(d, k, bg, left, right) {
  const ok = k === d.kind;
  if (!(d.id in S.nb.res)) S.nb.res[d.id] = ok;
  saveNb();
  const kind = d.kind === 'human' ? '인적 건강 자원(사람)' : '물적 건강 자원(시설·기관)';
  playScene({
    bg, left: { ...meArt(ok ? 'happy' : 'worried'), name: left?.name }, right,
    lines: [
      { who: 'narr', text: ok ? `✅ 정답! 도감에 기록했어요. ${d.name}은(는) ${kind}이에요.` : `❌ 아쉬워요. ${d.name}은(는) ${kind}이에요.` },
      { who: 'narr', text: `건강권을 지키려면 내 주변의 인적·물적 건강 자원을 알아 두고 적극적으로 활용해야 해요. (도감 ${nbCounts().res}/${RES_GOAL})` }
    ]
  });
}
// 돌발 사건이 끼어들어도 되는 때인지 (메인 퀘스트·대화 중에는 미뤄요)
function canInterrupt() {
  const sim = S.sim;
  if (!sim || S.modalOpen || S.leaveT >= 0 || S.ended) return false;
  if (performance.now() - (S.lastSceneClose || 0) < 4000) return false;
  if (sim.counseling) return false;
  if (sim.roleKey === 'sora' && sim.counsel === 'waiting' && sim.near('counsel', 8)) return false;
  if (!sim.freeRoam && !sim.outcome) {
    const t = questTarget();
    if (t && Math.hypot(t.x - sim.x, t.z - sim.z) < 10) return false;
    if (sim.busState === 'atStop') return false;
  }
  return true;
}
// 📱 띠링! — 바로 사건을 열지 않고 확인할지 물어봐요
function phonePing() {
  const sim = S.sim;
  sfx('ping');
  const who = sim.roleKey === 'sora' ? (sim.counsel === 'waiting' ? '상담을 기다리던 소라' : '소라') : ROLES[sim.roleIndex].name;
  const from = sim.roleKey === 'oksun' ? '손주가' : '친구가';
  playScene({
    bg: 'sns', left: meArt('calm'),
    lines: [
      { who: 'narr', text: '📱 띠링!' },
      { who: 'narr', text: `${who}의 휴대전화에 ${from} 보내온 메시지가 도착했어요.` },
      { who: 'narr', text: '수상한 광고가 들어 있는 것 같아요. 지금 확인해 볼까요?' }
    ],
    choices: [
      { html: '📱 지금 확인하기', on: () => openCase('sns') },
      { html: '⏰ 나중에 확인하기 <small>탐정 노트 › 사건에서 다시 볼 수 있어요</small>', on: () => { S.nb.later = { ...(S.nb.later || {}), sns: 1 }; saveNb(); closeScene(); toast('📓 탐정 노트 › 사건에서 언제든 다시 확인할 수 있어요'); renderQuest(); } }
    ]
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-opencase]');
  if (!b) return;
  closeModal(); openCase(b.dataset.opencase);
});
function openCase(id) {
  const c = CASES[id];
  if (!c || id in S.nb.cases) { closeScene(); return; }
  if (S.nb.later?.[id]) { delete S.nb.later[id]; saveNb(); }
  const bg = id === 'road' ? 'road' : id === 'sns' ? 'sns' : 'treat';
  const left = meArt('worried');
  const right = id === 'treat' ? { ...standArt('npc', 'grandpa'), name: '이웃 할아버지' } : null;
  playScene({
    bg, caseArt: id, left, right,
    lines: [{ who: 'narr', text: `⚖️ 건강권 침해 사례 · ${c.title}` }, { who: id === 'treat' ? 'right' : 'narr', text: c.scene }, { who: 'left', text: c.q }],
    choices: c.opts.map(o => ({
      t: o.t, on: () => {
        S.nb.cases[id] = o.ok;
        saveNb();
        const lines = [{ who: 'narr', text: (o.ok ? '✅ 좋은 대처예요! ' : '🤔 다시 생각해 봐요. ') + o.fb }];
        if (!o.ok) lines.push({ who: 'narr', text: `👉 더 좋은 대처: ${c.opts.find(x => x.ok).t}` });
        lines.push({ who: 'narr', text: `🛡️ 관련 권리: ${c.right}` });
        if (id === 'road') lines.push({ who: 'left', text: '이 통학로도 장벽 증거야. 📸 사진으로 남겨 두자!' });
        playScene({ bg, caseArt: id, left: { ...meArt(o.ok ? 'happy' : 'sad'), name: left.name }, right, lines });
      }
    }))
  });
}

function capturePhoto() {
  stage.render();
  const src = stage.renderer.domElement;
  const c = document.createElement('canvas'); c.width = 320; c.height = 200;
  const ctx = c.getContext('2d');
  const sw = src.width, sh = src.height, ratio = 320 / 200;
  let cw = sw, ch = sw / ratio;
  if (ch > sh) { ch = sh; cw = sh * ratio; }
  ctx.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, 320, 200);
  return c.toDataURL('image/jpeg', 0.62);
}
function takePhoto() {
  const sp = S.nearSpot;
  if (!sp) { toast('🔍 표시가 있는 장벽 가까이에서 찍어요.'); return; }
  const data = capturePhoto();
  const fl = $('flash'); fl.classList.remove('hidden'); fl.style.animation = 'none'; void fl.offsetWidth; fl.style.animation = '';
  setTimeout(() => fl.classList.add('hidden'), 400);
  const d = sp.def;
  openModal(`<h2>📸 장벽 증거 사진</h2><img class="shot" src="${data}" alt="">
    <p>찍은 것: <b>${esc(d.what)}</b></p><p class="q"><b>이건 어떤 장벽일까요?</b></p>
    <div class="tags">${TAG_IDS.map(t => `<button class="choice tagbtn" data-t="${t}">${TAGS[t].emoji} ${esc(TAGS[t].label)}<small>${esc(TAGS[t].hint)}</small></button>`).join('')}</div>`, m => {
    m.querySelectorAll('[data-t]').forEach(b => b.onclick = async () => {
      const tag = b.dataset.t;
      const ok = d.tags.includes(tag);
      S.nb.tags[d.id] = ok;
      S.nb.photos = S.nb.photos.filter(p => p.spot !== d.id).concat([{ spot: d.id, tag, ok, what: d.what, data }]).slice(-6);
      removeObj(sp.m); S.spots = S.spots.filter(x => x !== sp); S.nearSpot = null; S.nearKey = '';
      saveNb();
      if (S.net && !S.net.teacher) api({ action: 'photo', code: S.net.code, key: S.net.key, data, tag, spot: d.id, ok, what: d.what }).catch(e => toast(e.message));
      openModal(`<h2>${ok ? '✅ 증거 확보!' : '🤔 이 장벽은…'}</h2>
        <p>${ok ? `${TAGS[tag].emoji} <b>${TAGS[tag].label}</b> — ${esc(d.what)}` : `이 장벽은 <b>${d.tags.map(t => TAGS[t].emoji + ' ' + TAGS[t].label).join(', ')}</b>에 더 가까워요.`}</p>
        <p class="hint">대회의장에서 모둠 친구들과 이 사진을 함께 봐요. (증거 ${nbCounts().photos}/${PHOTO_GOAL})</p>
        <button class="btn primary" id="ok">계속 탐사하기</button>`, mm => mm.querySelector('#ok').onclick = closeModal);
    });
  });
}

function openNotebook(tab = 'law') {
  const nb = S.nb || loadNb();
  const c = nbCounts();
  const tabs = [['law', `📜 법전 ${c.laws}/6`], ['res', `📒 건강자원 ${c.res}`], ['photo', `📸 증거 ${c.photos}`], ['case', `⚖️ 사건 ${c.cases}/3`], ['zone', `🔑 낱말 ${c.zq}/${ZONE_QUESTS.length}`]];
  let body = '';
  if (tab === 'law') {
    body = LAWS.map(l => l.id in nb.laws
      ? lawCardFull(l, false, nb.laws[l.id] ? '✅' : '❌')
      : `<div class="lawcard locked"><b>${esc(l.src)}</b><p>아직 찾지 못한 페이지예요. 마을의 📜를 찾아보세요.</p></div>`).join('');
  } else if (tab === 'res') {
    const row = kind => RESOURCES.filter(r => r.kind === kind).map(r => `<span class="chip ${r.id in nb.res ? 'on' : ''}" style="--c:${kind === 'human' ? '#4fa3e0' : '#3d9970'}">${r.id in nb.res ? (nb.res[r.id] ? '✅ ' : '❌ ') : '❔ '}${esc(r.name)}</span>`).join('');
    body = `<h3>🧑‍⚕️ 인적 건강 자원</h3><div class="chips">${row('human')}</div><h3>🏥 물적 건강 자원</h3><div class="chips">${row('thing')}</div>
      <p class="hint">❔는 아직 만나지 못한 자원이에요. 마을 사람(💬)과 대화하고, 📒 표시를 찾아보세요.</p>`;
  } else if (tab === 'photo') {
    body = nb.photos.length ? `<div class="shots">${nb.photos.map(p => `<figure><img src="${p.data}" alt=""><figcaption>${TAGS[p.tag].emoji} ${esc(TAGS[p.tag].label)} ${p.ok ? '✅' : '❌'}<br>${esc(p.what)}</figcaption></figure>`).join('')}</div>` : '<p class="hint">아직 찍은 사진이 없어요. 🔍 표시가 있는 장벽 앞에서 📸 버튼을 눌러요.</p>';
  } else if (tab === 'zone') {
    body = zqNotebook(nb);
  } else {
    body = CASE_IDS.map(id => `<div class="lawcard ${id in nb.cases ? '' : 'locked'}"><b>${esc(CASES[id].title)}</b> ${id in nb.cases ? (nb.cases[id] ? '✅' : '❌') : ''}
      <p>${id in nb.cases ? `좋은 대처: ${esc(CASES[id].opts.find(o => o.ok).t)}<br><small>관련 권리: ${esc(CASES[id].right)}</small>` : nb.later?.[id] ? '📱 아직 확인하지 않은 메시지가 있어요.' : '아직 만나지 못한 사건이에요.'}</p>
      ${!(id in nb.cases) && nb.later?.[id] && S.sim ? `<button class="btn soft" data-opencase="${id}">📱 지금 확인하기</button>` : ''}</div>`).join('');
  }
  openModal(`<h2>📓 탐정 노트</h2><div class="nbtabs">${tabs.map(([k, l]) => `<button class="chip ${k === tab ? 'on' : ''}" style="--c:#ff7468" data-tab="${k}">${l}</button>`).join('')}</div>
    <div class="nbbody">${body}</div><p class="row-sm"><button class="btn gold" id="nbProp">📝 건강권 제안서${nb.proposal?.saved ? ' (저장됨)' : ''}</button><button class="btn soft" id="nbRep">📄 학습 리포트</button><button class="btn primary" id="ok">닫기</button></p>`, m => {
    m.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => openNotebook(b.dataset.tab));
    m.querySelector('#nbProp').onclick = () => startProposal();
    m.querySelector('#nbRep').onclick = () => startReport();
    m.querySelector('#ok').onclick = closeModal;
  });
}

function continueExplore() {
  const sim = S.sim;
  if (!sim) return;
  closeModal();
  sim.freeRoam = true;
  if (S.leaveT >= 0 || !S.me.visible) {
    const st = sim.stopPlace;
    sim.x = st.x + 3; sim.z = st.z + 3; sim.y = R.heightAt(sim.x, sim.z);
  }
  S.leaveT = -1;
  S.me.visible = true;
  S.bus.visible = false;
  toast('🔍 자유 탐사! 남은 탐정 미션을 모아 보세요.', 'good');
  renderQuest(); renderActions();
}

function nearestMission() {
  const sim = S.sim;
  // 아직 발견하지 않은 증거·법전·자원 위치는 알려 주지 않아요(사람·주민 부탁만 안내)
  const cands = [
    ...S.npcs.filter(n => !S.nb.talked[n.def.id]).map(n => ({ x: n.def.x, z: n.def.z })),
    ...zqTargets()
  ];
  let best = null, bd = 1e9;
  for (const c of cands) { const d = Math.hypot(c.x - sim.x, c.z - sim.z); if (d < bd) { bd = d; best = c; } }
  return best;
}

// 회의장 증거 사진 판
async function refreshPhotos(sig) {
  if (!S.net || sig === S.photoSig) return;
  S.photoSig = sig;
  try {
    const r = await api({ action: 'photos', code: S.net.code, key: S.net.key });
    S.photoCache = r.photos || [];
    drawBoards();
    if (S.net.teacher && !S.spectate && S.view) renderTeacher(S.view, true);
  } catch { }
}
function drawBoards() {
  const h = S.hall;
  if (!h?.built?.boards) return;
  h.built.boards.forEach((b, k) => {
    const list = S.photoCache.filter(p => p.group === k).slice(-6);
    const ctx = b.canvas.getContext('2d');
    ctx.fillStyle = '#fbf3e4'; ctx.fillRect(0, 0, 512, 320);
    ctx.fillStyle = GROUP_COLORS[k % GROUP_COLORS.length];
    ctx.fillRect(0, 0, 512, 44);
    ctx.fillStyle = '#fff'; ctx.font = '800 26px "Malgun Gothic","Apple SD Gothic Neo",sans-serif';
    ctx.fillText(`${k + 1}모둠 장벽 증거 사진 (${list.length})`, 14, 31);
    if (!list.length) { ctx.fillStyle = '#9a8f80'; ctx.font = '600 22px sans-serif'; ctx.fillText('아직 사진이 없어요', 150, 180); }
    b.tex.needsUpdate = true;
    list.forEach((p, i) => {
      const img = new Image();
      img.onload = () => {
        const x = 8 + (i % 3) * 168, y = 52 + Math.floor(i / 3) * 132;
        ctx.drawImage(img, x, y, 160, 100);
        ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x, y + 100, 160, 26);
        ctx.fillStyle = '#fff'; ctx.font = '700 15px "Malgun Gothic",sans-serif';
        ctx.fillText(`${TAGS[p.tag]?.emoji || ''} ${TAGS[p.tag]?.label || ''}`, x + 6, y + 119);
        b.tex.needsUpdate = true;
      };
      img.src = p.data;
    });
  });
}

// 6단계 기둥
function stepTouch(p) {
  const h = S.hall;
  if (p.done || h.stepNext >= 6) return;
  if (p.step === h.stepNext) {
    p.done = true;
    p.cap.material = p.cap.material.clone();
    p.cap.material.color.set(0x48c774); p.cap.material.emissive.set(0x2f9e6e); p.cap.material.emissiveIntensity = 0.6;
    const num = makeLabel(`${p.step + 1}`, { size: 64, scale: 0.02, bg: '#48c774', fg: '#fff', depthTest: false });
    num.position.y = 6; p.group.add(num);
    h.stepNext++;
    toast(`✅ ${p.step + 1}단계 · ${STEPS6[p.step].name}`, 'good');
    renderHallSheet(true);
    if (h.stepNext === 6) finishSteps();
  } else {
    h.stepMistakes = (h.stepMistakes || 0) + 1;
    toast(h.stepNext === 0 ? '🤔 아직 아니에요! 첫 단계는 무엇일까요?' : `🤔 아직 아니에요! '${STEPS6[h.stepNext - 1].name}' 다음은?`);
  }
}
function finishSteps() {
  const h = S.hall;
  if (S.net && !S.net.teacher) api({ action: 'steps', code: S.net.code, key: S.net.key, mistakes: h.stepMistakes || 0 }).catch(() => { });
  openModal(`<h2>🏆 적극적인 건강권 찾기 6단계 완성!</h2>
    <ol class="steps">${STEPS6.map((s, i) => `<li>${A.stepIcon(i) ? `<img class="step-ico" src="${A.stepIcon(i)}" alt="">` : ''}<b>${esc(s.name)}</b> — ${esc(s.d)}</li>`).join('')}</ol>
    <p class="hint">오늘 게임에서 ①~⑤단계를 직접 해 봤어요. ⑥단계는 우리 학교 제안 카드로 이어가요!</p>
    <button class="btn primary" id="ok">닫기</button>`, m => m.querySelector('#ok').onclick = closeModal);
}
function lightAllPillars() {
  const h = S.hall;
  if (!h?.built?.pillars) return;
  for (const p of h.built.pillars) { p.done = false; }
  h.stepNext = 0;
  const sorted = [...h.built.pillars].sort((a, b) => a.step - b.step);
  for (const p of sorted) { h.stepNext = p.step; stepTouchSilent(p); }
  h.stepNext = 6;
}
function stepTouchSilent(p) {
  p.done = true;
  p.cap.material = p.cap.material.clone();
  p.cap.material.color.set(0x48c774); p.cap.material.emissive.set(0x2f9e6e); p.cap.material.emissiveIntensity = 0.6;
  const num = makeLabel(`${p.step + 1}`, { size: 64, scale: 0.02, bg: '#48c774', fg: '#fff', depthTest: false });
  num.position.y = 6; p.group.add(num);
}

// ───────── 결과 ─────────
function outcomeTag(o) {
  const st = resultState(o);
  return `<b class="tag-${st.cls}">${st.icon} ${st.label}</b>`;
}
// 결과 상태: 이긴/진 게 아니라 '어떤 권리를 누렸고, 무엇이 어려웠는지'
function resultState(o, picks) {
  const goals = o.goals || [];
  const okN = goals.filter(g => g.ok).length;
  if (goals.length && okN === goals.length) return picks && picks.length ? { cls: 'ok', icon: '💡', label: '새로운 해결 방법 발견', key: 'solved' } : { cls: 'ok', icon: '🎉', label: '모든 목표 달성', key: 'all' };
  if (okN > 0 || goals.some(g => g.part)) return { cls: 'mid', icon: '🔸', label: '일부 목표 달성', key: 'part' };
  return { cls: 'find', icon: '🔍', label: '건강권 장벽 발견!', key: 'barrier' };
}
const GOAL_DONE = {
  '상담을 끝까지 받기': ['상담을 끝까지 받았어요.', '상담을 끝까지 받지 못했어요.', '상담을 중간까지만 받았어요.'],
  '버스를 타고 집에 가기': ['버스를 타고 집에 갔어요.', '집으로 돌아갈 버스를 이용하지 못했어요.'],
  '더위를 피할 쉼터에 도착하기': ['시원한 쉼터에 도착했어요.', '더위를 피할 곳에 가지 못했어요.'],
  '쓰러지지 않고 안전하게 이동하기': ['쓰러지지 않고 안전하게 움직였어요.', '더위 때문에 몸이 위험해졌어요.'],
  '보호자와 함께 정류장까지 가기': ['보호자와 함께 정류장까지 갔어요.', '정류장까지 가는 길을 찾지 못했어요.'],
  '버스를 타고 보건지소 진료 받기': ['버스를 타고 보건지소 진료를 받으러 갔어요.', '보건지소에 갈 버스를 이용하지 못했어요.']
};
function voiceLine(roleKey, goals) {
  const ok = goals.map(g => g.ok);
  if (roleKey === 'sora') {
    if (ok[0] && ok[1]) return '상담도 끝까지 받고 버스도 탔어! 둘 다 할 수 있는 마을이면 좋겠어.';
    if (ok[0]) return '오늘은 선생님께 하고 싶은 이야기를 다 했어. 그런데 이제 집에는 어떻게 가지?';
    if (ok[1]) return '버스는 탔지만… 상담에서 하고 싶은 말을 다 못 했어. 다음엔 둘 다 할 수 있을까?';
    return '상담도, 버스도 놓쳤어. 내가 뭘 잘못한 걸까? 아니면 시간표가 문제일까?';
  }
  if (roleKey === 'oksun') {
    if (ok[0] && ok[1]) return '아이고, 시원하다. 이렇게 쉴 곳이 가까이 있으면 여름이 덜 무섭지.';
    if (ok[1]) return '쓰러지진 않았지만, 땡볕을 피할 데가 없으니 너무 힘들구먼.';
    return '숨이 차고 어지러워… 회관 문만 열려 있었어도 좋았을 텐데.';
  }
  if (ok[0] && ok[1]) return '드디어 진료를 받으러 가요! 길이 막히지 않으니까 이렇게 쉬워요.';
  if (ok[0]) return '정류장까지는 왔는데, 버스를 탈 수가 없었어요. 진료는 언제 받죠?';
  return '계단 앞에서 돌아서야 했어요. 저도 혼자 갈 수 있는 길이 있으면 좋겠어요.';
}
const THINK_Q = {
  sora: '소라가 상담과 귀가를 모두 누리려면 무엇이 달라져야 할까요?',
  oksun: '옥순 할머니가 폭염 속에서도 안전하게 쉬려면 마을에 무엇이 필요할까요?',
  junho: '준호가 보건지소에 스스로 갈 수 있으려면 길과 버스가 어떻게 바뀌어야 할까요?'
};
function causeNote(o, roleKey) {
  // 개인이 시간을 쓴 경우와 사회·환경 장벽을 나누어 보여 줘요
  const late = o.trail.some(t => /늦게 시작/.test(t.text));
  const own = late ? `<li>🙋 <b>나의 선택</b> · 상담실에 늦게 도착해서 상담 시간이 줄었어요. 다른 길로 갔다면 달라졌을까요?</li>` : '';
  const env = o.barriers.length ? `<li>🏘️ <b>마을의 환경·제도</b> · ${o.barriers.map(b => `${esc(b.place)}에서 ${esc(b.text)}`).slice(0, 3).join(' / ')}<br><small>이건 ${esc(ROLES[R.ROLE_KEYS.indexOf(roleKey)].name)}가 노력하지 않아서가 아니라, 마을의 시간표·길·시설 때문에 생긴 어려움이에요.</small></li>` : '';
  if (!own && !env) return '';
  return `<h3>🧭 어려움은 어디서 왔을까요?</h3><ul class="cause">${own}${env}</ul>`;
}
function resultBody(o, roleIdx, picks) {
  const em = R.EMOTIONS[o.emotion];
  const roleKey = ['sora', 'oksun', 'junho'][roleIdx];
  const goals = o.goals || [];
  const st = resultState(o, picks);
  const tags = [...new Set(o.barriers.map(b => b.tag).filter(Boolean))];
  return `<div class="result-head"><div class="em">${portrait(roleIdx, o.emotion)}</div>
      <div><b class="tag-${st.cls} big">${st.icon} ${st.label}</b><br><b>${esc(o.headline)}</b><br><span class="hint">끝난 시각 ${R.fmt(o.endClock)} · 걸은 시간 약 ${o.walkMinutes}분 · 마음 ${em.emoji} ${em.label}</span></div></div>
    <ul class="goal-res">${goals.map(g => { const t = GOAL_DONE[g.text] || [g.text, g.text]; return `<li class="${g.ok ? 'ok' : g.part ? 'part' : 'no'}">${g.ok ? '✅' : g.part ? '🔸' : '❌'} ${esc(g.ok ? t[0] : g.part && t[2] ? t[2] : t[1])}</li>`; }).join('')}</ul>
    <div class="voice">💬 <b>${esc(ROLES[roleIdx].name)}의 이야기</b><p>“${esc(voiceLine(roleKey, goals))}”</p></div>
    <div class="think">🤔 <b>생각해 보기</b><p>${esc(THINK_Q[roleKey])}</p></div>
    <h3>🚧 발견한 장벽</h3>
    ${tags.length ? `<div class="tagrow">${tags.map(t => `<span class="btag">${TAGS[t]?.emoji || ''} ${esc(TAGS[t]?.label || t)}<small>${esc(TAGS[t]?.hint || '')}</small></span>`).join('')}</div>` : '<p class="hint">이번에는 큰 장벽을 만나지 않았어요.</p>'}
    ${causeNote(o, roleKey)}
    <details id="trailBox"><summary>🗺️ 이동 기록 보기</summary><ul class="timeline">${o.trail.map(t => `<li>${esc(t.text)}</li>`).join('')}</ul></details>`;
}
function showResult() {
  const o = S.sim.outcome;
  S.lastOutcome = o;
  const ctx = S.ctx;
  const roleIdx = ctx.roleIdx;
  let html = `<h2>${esc(ROLES[roleIdx].name)}의 오후</h2>${resultBody(o, roleIdx, ctx.picks)}`;
  if (ctx.kind === 'first') {
    html += `<label class="f">가장 힘들었던 순간 한마디 (선택)</label><input class="field" id="note" maxlength="120" placeholder="예: 계단 앞에서 돌아가야 해서 속상했어요">
      <p><button class="btn primary" id="submit">기록 제출하고 탐사 계속하기 🔍</button></p>`;
  } else if (ctx.kind === 'replay') {
    const changes = ctx.picks.map(p => POLICIES[p].effect);
    const remain = o.barriers.map(b => `${b.place}: ${b.text}`);
    html += `<label class="f">✅ 달라진 점 하나</label><div class="chips" id="chA">${changes.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
      <input class="field" id="changed" maxlength="160" placeholder="이 마을에서 무엇이 달라졌나요?">
      <label class="f">🚧 여전히 해결되지 않은 문제</label><div class="chips" id="chB">${[...remain, '내 주민에게는 남은 장벽이 없었어요'].map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
      <input class="field" id="remain" maxlength="160" placeholder="여전히 어려운 점은 무엇인가요?">
      <label class="f">🏆 가장 효과적이었던 정책</label><div class="chips" id="chBest">${ctx.picks.map(p => `<span class="chip" data-best="${p}" style="--c:${POLICIES[p].badgeColor}">${esc(POLICIES[p].short)}</span>`).join('')}</div>
      <label class="f">➕ 추가로 제안하고 싶은 정책 (선택)</label><input class="field" id="more" maxlength="160" placeholder="예: 정류장에 그늘막도 함께 설치하기">
      <label class="f">📣 ⑤ 대중에게 알리기 — 캠페인 한 줄 문구</label>
      <input class="field" id="slogan" maxlength="70" placeholder="예: 막차 20분이 누군가의 진료를 지켜요!">
      <p><button class="btn primary" id="submit">${ctx.target + 1}모둠에 피드백 보내기</button></p>`;
  } else {
    const inClass = S.net && !S.net.teacher;
    html += `<p class="row-sm res-btns"><button class="btn mint" id="explore">🔍 추가 증거 수집하기</button><button class="btn soft" id="seeTrail">🗺️ 이동 기록 확인하기</button>
      ${inClass ? '<button class="btn gold" id="backClass">🏘️ 마을 개선하기 (수업으로)</button>' : '<button class="btn gold" id="change">🏘️ 마을 개선하기</button>'}
      <button class="btn primary" id="again">🔁 다시 체험하기</button>
      ${['practice', 'pilot'].includes(ctx.kind) ? `<button class="btn soft" id="endingBtn">🎬 ${ctx.picks.length ? '이 조건의 엔딩 보기' : '엔딩 보기'}</button>` : ''}<button class="btn ghost" id="reportBtn">📄 학습 리포트</button></p>`;
  }
  openModal(html, m => {
    m.querySelectorAll('#chA .chip').forEach(c => c.onclick = () => { m.querySelector('#changed').value = c.textContent; });
    m.querySelectorAll('#chB .chip').forEach(c => c.onclick = () => { m.querySelector('#remain').value = c.textContent; });
    m.querySelectorAll('[data-best]').forEach(c => c.onclick = () => { m.querySelectorAll('[data-best]').forEach(x => x.classList.toggle('on', x === c)); m.dataset.best = c.dataset.best; });
    const sub = m.querySelector('#submit');
    if (sub) sub.onclick = async () => {
      const payload = { action: 'result', code: S.net.code, key: S.net.key, round: ctx.kind, arrived: o.arrived, status: o.status,
        headline: o.headline, resource: o.resource, barrierPlace: o.barrierPlace, reason: o.reason, barriers: o.barriers,
        emotion: o.emotion, endClock: R.fmt(o.endClock), note: m.querySelector('#note')?.value || '' };
      if (ctx.kind === 'replay') { payload.changedOne = m.querySelector('#changed').value; payload.remainingBarrier = m.querySelector('#remain').value; payload.slogan = m.querySelector('#slogan').value; payload.bestPolicy = m.dataset.best || ''; payload.morePolicy = m.querySelector('#more').value; }
      S.nb.story = o.status; saveNb();
      try {
        sub.disabled = true;
        const v = await api(payload);
        S.view = v;
        if (ctx.kind === 'first') { continueExplore(); toast('제출 완료! 남은 탐정 미션을 모아 보세요 🔍', 'good'); return; }
        openModal(`<h2>제출 완료! 🎉</h2><p>피드백과 캠페인 문구를 보냈어요. 선생님이 다음 단계를 열 때까지 마을을 더 둘러봐도 돼요.</p>
          <button class="btn mint" id="explore">🔍 계속 탐사하기</button> <button class="btn soft" id="endB">🎬 이 마을의 엔딩 보기</button> <button class="btn ghost" id="close">닫기</button>`, mm => {
          mm.querySelector('#endB').onclick = () => { closeModal(); startEnding(ctx.picks); };
          mm.querySelector('#explore').onclick = continueExplore;
          mm.querySelector('#close').onclick = continueExplore;
        });
      } catch (e) { sub.disabled = false; toast(e.message, 'barrier'); }
    };
    const eb = m.querySelector('#endingBtn');
    if (eb) eb.onclick = () => { closeModal(); startEnding(ctx.picks); };
    const rpb = m.querySelector('#reportBtn');
    if (rpb) rpb.onclick = () => startReport(ctx.picks);
    const stb = m.querySelector('#seeTrail');
    if (stb) stb.onclick = () => { const d = m.querySelector('#trailBox'); d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    const again = m.querySelector('#again');
    if (again) again.onclick = () => { closeModal(); startVillage(roleIdx, ctx.picks, { ...ctx }); };
    const ex = m.querySelector('#explore');
    if (ex) ex.onclick = continueExplore;
    const ch = m.querySelector('#change');
    if (ch) ch.onclick = () => { closeModal(); clearWorld(); $('hud').classList.add('hidden'); showScreen('practice'); };
    const cl = m.querySelector('#close');
    if (cl) cl.onclick = continueExplore;
    const bc = m.querySelector('#backClass');
    if (bc) bc.onclick = () => { closeModal(); backToClass(); };
  });
}
function backToClass() {
  if (!S.view) return;
  const p = S.phase;
  if (['lobby', 'council', 'final', 'school'].includes(p)) startHall(p);
  else { S.phase = null; applyView(S.view); }
}

// ───────── 대회의장 ─────────
function startHall(kind) {
  clearWorld();
  S.mode = 'hall';
  const groups = S.view?.groups || 4;
  const title = kind === 'final' ? '학급 주민회의 · 시범 운영안 정하기' : kind === 'council' ? '마을 주민 대회의장 · 모둠 투표' : '마을 주민 대회의장';
  const built = buildHall(groups, title);
  const world = new THREE.Group();
  world.add(built.group);
  S.hall = { kind, built, avatars: new Map(), myVotes: [], moving: false, nearBooth: null, sig: '', screenSig: '', stepNext: 0, stepMistakes: 0 };
  const showPillars = kind === 'final' || kind === 'practice' || (kind === 'spectate' && S.view?.phase === 'final');
  for (const p of built.pillars) p.group.visible = showPillars;
  if (!showPillars) built.pillars = [];
  drawBoards();
  if (kind !== 'spectate') {
    const roleIdx = S.net && !S.net.teacher ? S.view.role : S.practice.role;
    const group = S.net && !S.net.teacher ? S.view.group : null;
    S.me = makeAvatar(roleIdx, group != null ? `나 · ${group + 1}모둠 ${ROLES[roleIdx].name}` : `나 · ${ROLES[roleIdx].name}`, group, 2.1);
    const tp = group != null ? tablePos(group, groups) : { x: 0, z: 18 };
    S.me.position.set(tp.x * 0.62, 0, tp.z * 0.62);
    S.me.rotation.y = Math.atan2(-tp.x, -tp.z);
    world.add(S.me);
    S.cam.yaw = Math.atan2(tp.x, tp.z);
  } else {
    S.cam.yaw = 0;
  }
  S.cam.dist = 17; S.cam.height = 12;
  stage.setContent(world);
  S.world = world;
  if (S.view && S.net && !S.net.teacher) {
    S.hall.myVotes = [...(kind === 'final' ? S.view.myClassVotes : S.view.myVotes || [])];
  }
  showHud(kind === 'spectate' ? 'spectate' : 'hall');
  if (kind !== 'spectate') {
    const roleIdx = S.net && !S.net.teacher ? S.view.role : S.practice.role;
    $('ccName').textContent = ROLES[roleIdx].name;
    $('ccEmotion').textContent = kind === 'lobby' ? '회의장에서 기다리는 중' : '회의 중';
    $('portrait').innerHTML = portrait(roleIdx, 'calm');
    $('portrait').style.background = ROLE_BG[roleIdx];
    $('heatWrap').classList.add('hidden');
    if (!S.net) $('phaseBar').textContent = '혼자 연습 · 대회의장';
  }
  if (kind === 'final' && S.view?.stepsDone) lightAllPillars();
  renderHallSheet(true);
  renderActions();
  updateBooths();
}

function hallVotingOn() {
  const k = S.hall?.kind;
  return k === 'council' || k === 'final' || k === 'practice';
}
function updateHall(dt) {
  const h = S.hall;
  if (S.me) {
    const mv = S.modalOpen ? { x: 0, z: 0 } : moveVector();
    const len = Math.hypot(mv.x, mv.z);
    h.moving = len > 0.05;
    if (h.moving) {
      const sp = 7.5 * Math.min(1, len);
      let nx = S.me.position.x + mv.x / len * sp * dt;
      let nz = S.me.position.z + mv.z / len * sp * dt;
      const r = Math.hypot(nx, nz);
      if (r > HALL.r - 1.5) { nx *= (HALL.r - 1.5) / r; nz *= (HALL.r - 1.5) / r; }
      for (const t of h.built.tables) {
        const d = Math.hypot(nx - t.x, nz - t.z);
        if (d < 2.8) { nx = t.x + (nx - t.x) / d * 2.8; nz = t.z + (nz - t.z) / d * 2.8; }
      }
      for (const t of h.built.pillars) {
        const d = Math.hypot(nx - t.x, nz - t.z);
        if (d < 1.3) { nx = t.x + (nx - t.x) / d * 1.3; nz = t.z + (nz - t.z) / d * 1.3; }
      }
      S.me.position.x = nx; S.me.position.z = nz;
      S.me.rotation.y = Math.atan2(mv.x, mv.z);
    }
    S.me.position.y = Math.hypot(S.me.position.x, S.me.position.z) < 5.3 ? 0.7 : 0;
    animateAvatar(S.me, h.moving, dt);
    // 부스 근처
    let near = null;
    for (const b of h.built.booths) if (Math.hypot(S.me.position.x - b.x, S.me.position.z - b.z) < 3.4) near = b.id;
    if (near !== h.nearBooth) { h.nearBooth = near; renderActions(); if (near && hallVotingOn()) toast(`🗳️ ${POLICIES[near].label} 부스예요.`); }
    if ((h.kind === 'final' || h.kind === 'practice') && !S.modalOpen) {
      for (const p of h.built.pillars) {
        const inside = Math.hypot(S.me.position.x - p.x, S.me.position.z - p.z) < 2.4;
        if (inside && !p.inside) stepTouch(p);
        p.inside = inside;
      }
    }
    followCam({ x: S.me.position.x, y: 0, z: S.me.position.z }, dt);
  } else {
    // 관전: 천천히 돈다
    S.cam.yaw += dt * 0.08;
    followCam({ x: 0, y: 0, z: 6 }, dt, 30, 32);
  }
  // 다른 사람
  for (const av of h.avatars.values()) {
    const t = av.userData.target;
    if (!t) continue;
    const k = Math.min(1, dt * 8);
    av.position.x += (t.x - av.position.x) * k;
    av.position.z += (t.z - av.position.z) * k;
    av.position.y = Math.hypot(av.position.x, av.position.z) < 5.3 ? 0.7 : 0;
    let dr = t.ry - av.rotation.y;
    while (dr > Math.PI) dr -= Math.PI * 2;
    while (dr < -Math.PI) dr += Math.PI * 2;
    av.rotation.y += dr * k;
    animateAvatar(av, t.mv, dt);
  }
  // 내 말풍선 이모지
  if (S.me?.userData.emoteUntil && performance.now() > S.me.userData.emoteUntil) {
    S.me.remove(S.me.userData.emote); S.me.userData.emote = null; S.me.userData.emoteUntil = 0;
  }
}

function updateHallFromView(v) {
  const h = S.hall;
  if (!h) return;
  const seen = new Set();
  const others = (v.others || []).filter(o => o.scene === 'hall');
  for (const o of others) {
    seen.add(o.seat);
    let av = h.avatars.get(o.seat);
    if (!av) {
      const g = Math.floor(o.seat / 3), role = o.seat % 3;
      av = makeAvatar(role, `${g + 1}모둠 ${ROLES[role].name}`, g, 2.1);
      av.position.set(o.x, 0, o.z);
      av.rotation.y = o.ry;
      S.world.add(av);
      h.avatars.set(o.seat, av);
    }
    av.userData.target = { x: o.x, z: o.z, ry: o.ry, mv: o.mv };
    const curEmote = av.userData.emoteText || null;
    if (o.emote !== curEmote) {
      if (av.userData.emote) { av.remove(av.userData.emote); av.userData.emote = null; }
      if (o.emote) { const sp = makeEmoteSprite(o.emote); sp.position.y = 5.4; av.add(sp); av.userData.emote = sp; }
      av.userData.emoteText = o.emote;
    }
  }
  for (const [seat, av] of h.avatars) if (!seen.has(seat)) { S.world.remove(av); h.avatars.delete(seat); }
  if (!S.net?.teacher) {
    // 서버 투표값 반영(다른 기기에서 고친 경우 대비, 보내는 중이 아닐 때만)
    if (!h.pendingVote) h.myVotes = [...(h.kind === 'final' ? v.myClassVotes : v.myVotes) || []];
  }
  if (['council', 'final', 'school'].includes(v.phase) || v.teacher) refreshPhotos(v.photoSig);
  if (h.kind === 'final' && v.stepsDone && h.stepNext < 6) lightAllPillars();
  updateBooths();
  renderHallSheet();
}

function currentTally() {
  const h = S.hall, v = S.view;
  if (!h) return null;
  if (h.kind === 'practice') return Object.fromEntries(POLICY_IDS.map(p => [p, h.myVotes.includes(p) ? 1 : 0]));
  if (!v) return null;
  if (v.teacher) {
    if (v.phase === 'final') return v.classTally;
    const t = Object.fromEntries(POLICY_IDS.map(p => [p, 0]));
    for (const gt of Object.values(v.groupTallies || {})) for (const p of POLICY_IDS) t[p] += gt[p] || 0;
    return t;
  }
  if (h.kind === 'council') return v.groupTally;
  if (h.kind === 'final') return v.classTally;
  return null;
}
function updateBooths() {
  const h = S.hall;
  if (!h) return;
  const t = currentTally();
  const sig = JSON.stringify([t, S.view?.question]);
  if (sig === h.screenSig) return;
  h.screenSig = sig;
  for (const b of h.built.booths) {
    const val = t ? t[b.id] || 0 : 0;
    b.bar.scale.y = Math.max(0.05, val * 1.2);
    b.bar.position.y = b.bar.scale.y / 2;
    b.cnt.position.y = b.bar.scale.y + 1.2;
    if (b.value !== val) {
      b.group.remove(b.cnt);
      b.cnt.userData.dispose?.();
      const lbl = makeEmoteSprite(`${val}표`);
      lbl.position.set(2.6, b.bar.scale.y + 1.2, -2.6);
      b.group.add(lbl);
      b.cnt = lbl;
      b.value = val;
    }
  }
  const v = S.view;
  const title = h.kind === 'council' ? `${(v?.group ?? 0) + 1}모둠 투표 현황 (조건 2가지 고르기)`
    : h.kind === 'final' || v?.phase === 'final' ? '학급 시범 운영안 투표 현황'
      : h.kind === 'practice' ? '내가 고른 조건' : v?.teacher ? '모든 모둠 투표 합계' : '마을 주민 대회의장';
  const rows = POLICY_IDS.map(id => ({ label: POLICIES[id].label, value: t ? t[id] || 0 : 0, color: POLICIES[id].badgeColor }));
  drawHallScreen(h.built.screen, title, rows, h.kind === 'lobby' ? '선생님이 시작하면 마을로 이동해요' : '부스 위에 서서 투표 버튼을 눌러요', h.kind === 'practice' ? '' : (S.view?.question || ''));
}

function renderHallSheet(force) {
  const h = S.hall;
  if (!h || h.kind === 'spectate') return;
  const sheet = $('hallSheet');
  if (!force && sheet.contains(document.activeElement)) return; // 입력 중이면 다시 그리지 않음
  const v = S.view || {};
  const sig = JSON.stringify([v.ownPlan, v.timer, h.kind, h.myVotes, v.groupReason, v.groupTally, v.classTally, v.pilotDecision, v.groupFirstResults && Object.keys(v.groupFirstResults), v.receivedFeedback?.length, v.allPlans && Object.keys(v.allPlans), v.card ? 1 : 0, v.groupLaws, v.groupOwners, v.question, h.stepNext, v.slogans?.length, v.stepsDone]);
  if (!force && sig === h.sig) return;
  h.sig = sig;
  const voteChips = POLICY_IDS.map(id => `<span class="chip ${h.myVotes.includes(id) ? 'on' : ''}" style="--c:${POLICIES[id].badgeColor}" data-vote="${id}">${esc(POLICIES[id].short)}</span>`).join('');
  let html = (v.question && h.kind !== 'practice' ? `<div class="qline">💬 ${esc(v.question)}</div>` : '') + `<div id="ctimerBox">${timerHtml(v)}</div>`;
  if (h.kind === 'lobby') {
    const r = ROLES[v.role ?? 0];
    html += `<b>🏛️ 대회의장에서 기다리는 중</b><div class="mini">내 역할: ${esc(r.name)} — ${esc(r.story)}<br>모둠 친구를 찾아 인사해 보세요! 선생님이 시작하면 마을로 이동해요.</div>`;
  } else if (h.kind === 'council') {
    const gf = v.groupFirstResults || {};
    const firsts = [0, 1, 2].map(r => gf[r] ? `<li>${ROLE_EMOJI[r]} <b>${esc(ROLES[r].name)}</b>: ${esc(gf[r].headline)}${gf[r].barrierPlace ? ` <span class="mini">(${esc(gf[r].barrierPlace)})</span>` : ''}</li>` : `<li class="mini">${ROLE_EMOJI[r]} ${esc(ROLES[r].name)}: 아직 기록 없음</li>`).join('');
    const top = topTwoLocal(v.groupTally);
    const gl = v.groupLaws || [], go = v.groupOwners || [];
    html += `<b>🗳️ ④ 계획 세우기 · ${(v.group ?? 0) + 1}모둠 회의</b>
      <ul class="mini" style="padding-left:16px;margin:4px 0">${firsts}</ul>
      <div class="mini">부스에 걸어가서 투표하거나 아래에서 골라요 (내 표 ${h.myVotes.length}/2)</div>
      <div class="chips">${voteChips}</div>
      <div class="mini">지금 우리 모둠 투표 1·2위: <b>${top.map(p => esc(POLICIES[p].short)).join(' + ') || '아직 없음'}</b></div>
      ${budgetPanel(top)}
      <div class="sheet-row"><button class="btn gold" id="planBtn">✅ 모둠 결정 확정하기</button>${v.ownPlan ? `<span class="mini">제출됨: ${v.ownPlan.choices.map(c => esc(POLICIES[c].short)).join(' + ')}</span>` : ''}</div>
      <div class="sheet-row"><input id="reasonIn" maxlength="200" placeholder="근거 한 문장: 누구의 어떤 장벽을 줄이나요?" value="${esc(v.groupReason || '')}"><button class="btn mint" id="reasonBtn">저장</button></div>
      <div class="mini" style="margin-top:6px">📜 근거 법 조항 (2개까지, 모둠 공동)</div>
      <div class="chips">${LAWS.map(l => `<span class="chip ${gl.includes(l.id) ? 'on' : ''}" style="--c:#7b6fd0" data-law="${l.id}">${esc(l.src)}</span>`).join('')}</div>
      <div class="mini">🏛️ 누가 해결해야 할까? (2개까지)</div>
      <div class="chips">${OWNERS.map(o => `<span class="chip ${go.includes(o) ? 'on' : ''}" style="--c:#2bb3b1" data-own="${esc(o)}">${esc(o)}</span>`).join('')}</div>
      <div class="mini">🖼️ 모둠 탁자 뒤 판에 우리 모둠 증거 사진이 걸려 있어요.</div>`;
  } else if (h.kind === 'final') {
    const plans = v.allPlans || {};
    const fb = v.receivedFeedback || [];
    const sl = v.slogans || [];
    html += `<b>🏛️ 학급 주민회의 · 시범 운영안 투표</b>
      <div class="mini">🏛️ 6단계 기둥 찾기 <b>${Math.min(6, h.stepNext)}/6</b> ${h.stepNext >= 6 ? '✅ 완성!' : '— 가운데 기둥들을 ‘적극적인 건강권 찾기’ 순서대로 찾아가요'}</div>
      <div class="mini">모든 모둠의 개선안과 체험 결과를 보고, 학급이 먼저 해 볼 조건 2가지에 투표해요 (내 표 ${h.myVotes.length}/2)</div>
      <div class="chips">${voteChips}</div>
      <details><summary>모둠별 개선안</summary><ul class="mini" style="padding-left:16px">${Object.entries(plans).map(([g, p]) => `<li><b>${+g + 1}모둠</b>: ${p.choices.map(c => esc(POLICIES[c].short)).join(' + ')} — ${esc(p.reason)}</li>`).join('') || '<li>없음</li>'}</ul></details>
      <details><summary>📣 친구들의 캠페인 문구 (${sl.length})</summary><ul class="mini" style="padding-left:16px">${sl.map(x => `<li>${x.group + 1}모둠: “${esc(x.text)}”</li>`).join('') || '<li>아직 없음</li>'}</ul></details>
      <details><summary>우리 모둠 마을을 체험한 친구들의 피드백 (${fb.length})</summary><ul class="mini" style="padding-left:16px">${fb.map(f => `<li>${ROLE_EMOJI[f.role]} ${f.testerGroup + 1}모둠 ${esc(ROLES[f.role].name)}: ✅ ${esc(f.changedOne)} / 🚧 ${esc(f.remainingBarrier)}</li>`).join('') || '<li>아직 없음</li>'}</ul></details>
      ${v.pilotDecision?.choices?.length ? `<div style="margin-top:6px">📌 학급 결정: <b>${v.pilotDecision.choices.map(c => esc(POLICIES[c].short)).join(' + ')}</b> <button class="btn primary" id="pilotWalk">결정안 마을 걸어 보기</button> <button class="btn gold" id="pilotEnd">🎬 우리 학급 엔딩</button></div>` : '<div class="mini">선생님이 결정안을 정하면 그 마을을 직접 걸어 볼 수 있어요.</div>'}`;
  } else if (h.kind === 'school') {
    html += `<b>🏫 ⑥ 행동하기 · 정리와 제안</b><div class="mini">“건강권이란 ___”을 내 말로 정리하고, 우리 학교에서 이용하기 어려운 건강자원과 개선 제안을 카드로 적어요.</div>
      <button class="btn primary" id="cardBtn">${v.card ? '제안 카드 다시 쓰기' : '제안 카드 쓰기'}</button>`;
  } else if (h.kind === 'practice') {
    html += `<b>🏛️ 혼자 연습 · 대회의장</b><div class="mini">부스 위에 서서 투표해 보세요. 가운데 6단계 기둥을 순서대로 찾아가 보세요 (${Math.min(6, h.stepNext)}/6).</div>
      <div class="chips">${voteChips}</div>
      <button class="btn primary" id="practiceWalk" ${h.myVotes.length ? '' : 'disabled'}>고른 조건으로 마을 걸어 보기</button>`;
  }
  sheet.innerHTML = html;
  sheet.querySelectorAll('[data-vote]').forEach(c => c.onclick = () => toggleVote(c.dataset.vote));
  const sendExtra = async (laws, owners) => {
    try { const nv = await api({ action: 'extra', code: S.net.code, key: S.net.key, laws, owners }); S.view = nv; renderHallSheet(true); }
    catch (e) { toast(e.message, 'barrier'); }
  };
  sheet.querySelectorAll('[data-law]').forEach(c => c.onclick = () => {
    let l = [...(v.groupLaws || [])]; const id = c.dataset.law;
    l = l.includes(id) ? l.filter(x => x !== id) : [...l, id].slice(-2);
    sendExtra(l, undefined);
  });
  sheet.querySelectorAll('[data-own]').forEach(c => c.onclick = () => {
    let l = [...(v.groupOwners || [])]; const id = c.dataset.own;
    l = l.includes(id) ? l.filter(x => x !== id) : [...l, id].slice(-2);
    sendExtra(undefined, l);
  });
  const rb = sheet.querySelector('#reasonBtn');
  if (rb) rb.onclick = async () => {
    try { S.view = await api({ action: 'reason', code: S.net.code, key: S.net.key, text: sheet.querySelector('#reasonIn').value }); toast('근거를 저장했어요.', 'good'); renderHallSheet(true); }
    catch (e) { toast(e.message, 'barrier'); }
  };
  const plb = sheet.querySelector('#planBtn');
  if (plb) plb.onclick = openPlanConfirm;
  const pe = sheet.querySelector('#pilotEnd');
  if (pe) pe.onclick = () => startEnding(v.pilotDecision.choices);
  const pw = sheet.querySelector('#pilotWalk');
  if (pw) pw.onclick = () => startVillage(v.role, v.pilotDecision.choices, { kind: 'pilot' });
  const cb = sheet.querySelector('#cardBtn');
  if (cb) cb.onclick = openCardForm;
  const pr = sheet.querySelector('#practiceWalk');
  if (pr) pr.onclick = () => startVillage(S.practice.role, h.myVotes, { kind: 'practice' });
}
// ───────── 5-1 예산 패널 (게임용 가상 수치) ─────────
function budgetPanel(list) {
  const used = planCost(list), left = BUDGET - used;
  const helped = [...new Set(list.flatMap(p => POLICY_HELPS[p]))];
  const notChosen = POLICY_IDS.filter(p => !list.includes(p));
  const missed = [...new Set(notChosen.flatMap(p => POLICY_HELPS[p]))].filter(x => !helped.includes(x));
  return `<div class="budget">
    <div class="bud-top"><b>💰 모둠 예산</b> <span class="coin">${BUDGET}코인</span> <small>(게임용 가상 수치 · 실제 정책 비용이 아니에요)</small></div>
    <div class="bud-bar"><i style="width:${Math.min(100, used / BUDGET * 100)}%"></i></div>
    <div class="bud-nums">쓴 예산 <b>${used}</b> · 남은 예산 <b class="${left < 0 ? 'neg' : ''}">${left}</b>코인 ${left < 0 ? '⚠️ 예산 초과!' : ''}</div>
    <div class="bud-cost">${POLICY_IDS.map(p => `<span class="${list.includes(p) ? 'on' : ''}">${esc(POLICIES[p].short)} <b>${POLICY_COST[p]}</b></span>`).join('')}</div>
    ${list.length ? `<div class="bud-who">🙋 도움을 받을 주민: <b>${helped.map(esc).join(', ')}</b></div>
    ${missed.length ? `<div class="bud-who miss">🤔 이번 선택으로 도움을 받기 어려운 주민: <b>${missed.map(esc).join(', ')}</b></div>` : ''}
    <details><summary>⚖️ 추가로 생각해 볼 문제</summary><ul>${list.map(p => `<li><b>${esc(POLICIES[p].short)}</b> — ${esc(POLICY_CONSIDER[p])}</li>`).join('')}</ul></details>` : '<div class="mini">정책을 고르면 도움 받을 주민과 남은 예산이 보여요. 네 가지를 모두 하려면 155코인이 필요해요.</div>'}
  </div>`;
}
function openPlanConfirm() {
  const v = S.view || {}, h = S.hall;
  const list = topTwoLocal(v.groupTally);
  const own = v.ownPlan;
  openModal(`<h2>✅ 모둠 결정 확정하기</h2>
    <p class="hint">모둠 대표가 친구들과 이야기를 나눈 뒤 눌러요. 선생님이 고정하기 전까지는 다시 바꿀 수 있어요.</p>
    <div class="chips" id="pcChips">${POLICY_IDS.map(id => `<span class="chip ${list.includes(id) ? 'on' : ''}" style="--c:${POLICIES[id].badgeColor}" data-pc="${id}">${esc(POLICIES[id].short)} · ${POLICY_COST[id]}코인</span>`).join('')}</div>
    <div id="pcBud">${budgetPanel(list)}</div>
    <label class="f">📝 이 조합을 고른 이유 (누구의 어떤 장벽을 줄이나요?)</label>
    <input class="field" id="pcReason" maxlength="200" value="${esc(own?.reason || v.groupReason || '')}" placeholder="예: 가장 큰 어려움을 겪은 준호와 옥순 할머니를 먼저 돕기 위해">
    <p class="row-sm"><button class="btn primary" id="pcGo">이대로 확정</button><button class="btn ghost" id="pcX">취소</button></p>`, m => {
    let sel = [...list];
    const upd = () => { m.querySelectorAll('[data-pc]').forEach(c => c.classList.toggle('on', sel.includes(c.dataset.pc))); m.querySelector('#pcBud').innerHTML = budgetPanel(sel); };
    m.querySelectorAll('[data-pc]').forEach(c => c.onclick = () => {
      const id = c.dataset.pc;
      if (sel.includes(id)) sel = sel.filter(x => x !== id);
      else if (sel.length >= 2) { toast('정책은 두 가지까지 고를 수 있어요'); return; }
      else if (planCost([...sel, id]) > BUDGET) { toast(`예산(${BUDGET}코인)을 넘어요`, 'barrier'); return; }
      else sel.push(id);
      upd();
    });
    m.querySelector('#pcX').onclick = closeModal;
    m.querySelector('#pcGo').onclick = () => {
      const reason = m.querySelector('#pcReason').value.trim();
      if (sel.length !== 2) { toast('서로 다른 정책 두 가지를 골라 주세요', 'barrier'); return; }
      if (!reason) { toast('고른 이유를 한 문장으로 적어 주세요', 'barrier'); return; }
      openModal(`<h2>정말 확정할까요?</h2><p><b>${sel.map(p => esc(POLICIES[p].short)).join(' + ')}</b> · ${planCost(sel)}코인 (남은 예산 ${BUDGET - planCost(sel)}코인)</p><p>“${esc(reason)}”</p>
        <p class="row-sm"><button class="btn primary" id="ok2">네, 확정해요</button><button class="btn ghost" id="no2">다시 고를래요</button></p>`, mm => {
        mm.querySelector('#no2').onclick = openPlanConfirm;
        mm.querySelector('#ok2').onclick = async () => {
          try { S.view = await api({ action: 'plan', code: S.net.code, key: S.net.key, choices: sel, reason }); closeModal(); toast('✅ 모둠 결정을 제출했어요! 선생님 화면에 보여요', 'good'); renderHallSheet(true); }
          catch (e) { toast(e.message, 'barrier'); }
        };
      });
    };
  });
}
setInterval(() => {
  const v = S.view; if (!v?.timer) return;
  const box = document.getElementById('ctimerBox'); if (box) box.innerHTML = timerHtml(v);
  const tb = document.getElementById('tTimer'); if (tb) tb.innerHTML = timerHtml(v);
}, 1000);
function timerHtml(v) {
  const t = v?.timer; if (!t) return '';
  const left = Math.max(0, Math.round((t.endAt - (Date.now() - (S.clockSkew || 0))) / 1000));
  return `<div class="ctimer ${left < 30 ? 'urgent' : ''}">⏱️ ${esc(t.label)} <b>${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</b>${left === 0 ? ' · 시간 끝!' : ''}</div>`;
}
function topTwoLocal(t) {
  if (!t) return [];
  return POLICY_IDS.filter(p => t[p] > 0).sort((a, b) => (t[b] - t[a]) || (POLICY_IDS.indexOf(a) - POLICY_IDS.indexOf(b))).slice(0, 2);
}

async function toggleVote(id) {
  const h = S.hall;
  if (!h || !hallVotingOn()) { toast('지금은 투표 시간이 아니에요.'); return; }
  let list = [...h.myVotes];
  if (list.includes(id)) list = list.filter(x => x !== id);
  else { list.push(id); if (list.length > 2) { const out = list.shift(); toast(`표는 2개까지! '${POLICIES[out].short}' 표를 옮겼어요.`); } }
  h.myVotes = list;
  renderHallSheet(true); renderActions();
  if (h.kind === 'practice') { updateBooths(); return; }
  h.pendingVote = true;
  try { const v = await api({ action: 'vote', code: S.net.code, key: S.net.key, choices: list }); S.view = v; h.pendingVote = false; updateHallFromView(v); }
  catch (e) { h.pendingVote = false; toast(e.message, 'barrier'); }
  sendEmote('✋');
}
function sendEmote(e) {
  S.pendingEmote = e;
  if (!S.me) return;
  if (S.me.userData.emote) S.me.remove(S.me.userData.emote);
  const sp = makeEmoteSprite(e);
  sp.position.y = 5.4;
  S.me.add(sp);
  S.me.userData.emote = sp;
  S.me.userData.emoteUntil = performance.now() + 3000;
}
function renderHallActions() {
  const box = $('actions');
  const h = S.hall;
  if (!h || h.kind === 'spectate') { box.innerHTML = ''; return; }
  const b = [];
  if (h.nearBooth && hallVotingOn()) {
    const on = h.myVotes.includes(h.nearBooth);
    b.push(`<button class="btn ${on ? 'ghost' : 'primary'} big" data-act="vote:${h.nearBooth}">${on ? '↩️ 투표 취소' : '🗳️ 여기에 투표'}<br><small>${esc(POLICIES[h.nearBooth].short)}</small></button>`);
  }
  b.push(`<div class="emotes">${['👍', '💡', '❓', '😄', '😢'].map(e => `<button data-act="emote:${e}">${e}</button>`).join('')}</div>`);
  box.innerHTML = b.join('');
}

function openCardForm() {
  const c = S.view?.card || {};
  openModal(`<h2>🏫 ⑥ 행동하기 · 정리와 제안 카드</h2>
    <p class="hint">이름이나 개인 상담 경험은 적지 않아요.</p>
    <label class="f">✍️ 건강권이란 ___ 이다. (내 말로 정리)</label><input class="field" id="c0" maxlength="200" value="${esc(c.define || '')}" placeholder="예: 누구나 차별 없이 건강하게 살 수 있는 권리">
    <label class="f">1. 우리 학교에서 이용하기 어려운 건강자원은?</label><input class="field" id="c1" maxlength="160" value="${esc(c.resource || '')}" placeholder="예: 보건실, 상담실, 급식 물, 그늘 쉼터…">
    <label class="f">2. 그 어려움을 어떻게 확인할 수 있을까?</label><input class="field" id="c2" maxlength="200" value="${esc(c.verify || '')}" placeholder="예: 쉬는 시간 이용 인원 세기, 설문">
    <label class="f">3. 누구에게 어떤 개선을 제안할까?</label><input class="field" id="c3" maxlength="220" value="${esc(c.proposal || '')}" placeholder="예: 학생회에 점심시간 상담실 개방 제안">
    <p><button class="btn primary" id="cs">제출</button> <button class="btn ghost" id="cx">닫기</button></p>`, m => {
    m.querySelector('#cx').onclick = closeModal;
    m.querySelector('#cs').onclick = async () => {
      try {
        S.view = await api({ action: 'card', code: S.net.code, key: S.net.key, define: m.querySelector('#c0').value, resource: m.querySelector('#c1').value, verify: m.querySelector('#c2').value, proposal: m.querySelector('#c3').value });
        closeModal(); toast('제안 카드를 제출했어요. 고마워요!', 'good'); renderHallSheet(true);
      } catch (e) { toast(e.message, 'barrier'); }
    };
  });
}

// ───────── 카메라·미니맵 ─────────
function followCam(t, dt, dist = S.cam.dist, height = S.cam.height, speed = 5) {
  const k = 1 - Math.exp(-speed * dt); // 기기 속도와 상관없이 같은 느낌
  S.cam.x += (t.x - S.cam.x) * k; S.cam.y += (t.y - S.cam.y) * k; S.cam.z += (t.z - S.cam.z) * k;
  if (S.cam.zoomT != null) S.cam.zoom += (S.cam.zoomT - S.cam.zoom) * (1 - Math.exp(-(performance.now() < (S.camIntroUntil || 0) ? 2.4 : 10) * dt));
  const cam = stage.camera;
  const zm = (S.cam.zoom || 1) * (S.cam.cueZoom || 1);
  let px = S.cam.x + Math.sin(S.cam.yaw) * dist * zm, pz = S.cam.z + Math.cos(S.cam.yaw) * dist * zm;
  let py = S.cam.y + height * zm;
  const ground = R.heightAt(px, pz) + 3; // 언덕 속으로 들어가지 않게
  if (py < ground) py = ground;
  let sx = 0, sy = 0;
  if (S.shake && S.shake.t > 0 && !reduceMotion()) { S.shake.t -= dt; const a = S.shake.amp * Math.max(0, S.shake.t / S.shake.dur); sx = (Math.random() - 0.5) * a; sy = (Math.random() - 0.5) * a; }
  cam.position.set(px + sx, py + sy, pz);
  cam.lookAt(S.cam.x, S.cam.y + 2, S.cam.z);
  stage.followShadow(S.cam.x, S.cam.z);
}
// ───────── 카메라 연출 (classroom-game-maker 기준) ─────────
// 각 움직임은 CAMCFG 값을 0으로 하면 꺼져요. '카메라 움직임 줄이기'를 켜면 가운데 칸 고정만 남아요.
const CAMCFG = {
  window: 1.4,      // 가운데 칸 고정: 이 반지름 안의 작은 움직임에는 카메라가 따라가지 않음
  follow: 6,        // 따라가는 빠르기
  lookAhead: 3.0,   // 가는 쪽 넓게: 가는 방향으로 이만큼 앞을 더 보여 줌
  lookAheadT: 0.35, // 앞쪽 보기가 자리 잡는 시간(초)
  cue: 0.3,         // 중요한 쪽으로 끌리기: 가까운 주민·단서 쪽으로 끌리는 정도(0~1)
  cueR: 8,          // 끌리기 시작하는 거리
  cueZoom: 0.9,     // 끌릴 때 살짝 다가가기
  fovMove: 3,       // 달릴 때 화면을 조금 넓게(도)
  shot: 2.2         // 비추고 돌아오기 시간(초)
};
function reduceMotion() { return localStorage.getItem('makcha_motion') === 'reduce'; }
function camSnap(x, z) { // 다시 시작할 때 카메라를 캐릭터 위치로 바로
  S.cam.x = x; S.cam.z = z; S.cam.y = R.heightAt(x, z);
  S.camF = { x, z }; S.camLA = { x: 0, z: 0 }; S.cam.cueZoom = 1; S.camShot = null;
  S.cam.yawT = S.cam.yaw;
  if (!reduceMotion()) { S.cam.zoom = 2.3; S.camIntroUntil = performance.now() + 1800; } // 시작할 때 위에서 내려오기
}
function startCamShot(x, z, label) {
  if (reduceMotion() || S.camShot) return false;
  S.camShot = { x, z, t0: performance.now(), label };
  $('shotSkip').classList.remove('hidden');
  if (label) banner(label, '화면을 누르면 바로 돌아와요');
  return true;
}
function endCamShot() { S.camShot = null; $('shotSkip').classList.add('hidden'); }
function villageCam(dt, follow, moving) {
  const red = reduceMotion();
  if (S.cam.yawT != null) S.cam.yaw += angDiffM(S.cam.yawT, S.cam.yaw) * (1 - Math.exp(-12 * dt));
  // 비추고 돌아오기: 2초쯤 다른 곳을 보여 주고 돌아와요 (그동안 시간은 멈춤)
  if (S.camShot) {
    const t = (performance.now() - S.camShot.t0) / 1000;
    if (t > CAMCFG.shot + 0.8) endCamShot();
    else if (t < CAMCFG.shot) { followCam({ x: S.camShot.x, y: R.heightAt(S.camShot.x, S.camShot.z), z: S.camShot.z }, dt, S.cam.dist, S.cam.height, 3.2); return; }
  }
  // 1) 가운데 칸 고정
  const F = S.camF || (S.camF = { x: follow.x, z: follow.z });
  const dx = follow.x - F.x, dz = follow.z - F.z, d = Math.hypot(dx, dz);
  const W = CAMCFG.window;
  if (d > W) { F.x += dx * (1 - W / d); F.z += dz * (1 - W / d); }
  if (d > 25) { F.x = follow.x; F.z = follow.z; } // 순간이동이면 바로
  // 2) 가는 쪽 넓게
  const LA = S.camLA || (S.camLA = { x: 0, z: 0 });
  const face = S.face || { x: 0, z: 0 };
  const want = !red && moving ? CAMCFG.lookAhead : 0;
  const kL = 1 - Math.exp(-dt / Math.max(0.05, CAMCFG.lookAheadT));
  LA.x += (face.x * want - LA.x) * kL; LA.z += (face.z * want - LA.z) * kL;
  // 3) 중요한 쪽으로 끌리기
  let cx = 0, cz = 0, cz0 = 1;
  if (!red && CAMCFG.cue > 0) {
    const c = camCue(follow);
    if (c) { const w = CAMCFG.cue * (1 - c.d / CAMCFG.cueR); cx = (c.x - follow.x) * w; cz = (c.z - follow.z) * w; cz0 = 1 - (1 - CAMCFG.cueZoom) * (1 - c.d / CAMCFG.cueR); }
  }
  S.camCue = S.camCue || { x: 0, z: 0 };
  const kc = 1 - Math.exp(-3 * dt);
  S.camCue.x += (cx - S.camCue.x) * kc; S.camCue.z += (cz - S.camCue.z) * kc;
  S.cam.cueZoom = (S.cam.cueZoom || 1) + (cz0 - (S.cam.cueZoom || 1)) * kc;
  // 4) 달릴 때 화면 조금 넓게
  const fov = 50 + (!red && moving ? CAMCFG.fovMove : 0);
  if (Math.abs(stage.camera.fov - fov) > 0.01) { stage.camera.fov += (fov - stage.camera.fov) * (1 - Math.exp(-4 * dt)); stage.camera.updateProjectionMatrix(); }
  followCam({ x: F.x + LA.x + S.camCue.x, y: follow.y, z: F.z + LA.z + S.camCue.z }, dt, S.cam.dist, S.cam.height, CAMCFG.follow);
}
function angDiffM(a, b) { return Math.atan2(Math.sin(a - b), Math.cos(a - b)); }
function camCue(p) {
  let best = null;
  const consider = (x, z) => { const d = Math.hypot(x - p.x, z - p.z); if (d < CAMCFG.cueR && d > 1.2 && (!best || d < best.d)) best = { x, z, d }; };
  for (const n of S.npcs || []) if (!S.nb?.talked?.[n.def.id]) consider(n.def.x, n.def.z);
  for (const q of S.zqs || []) if (q.def) consider(q.def.x, q.def.z);
  for (const sp of S.spots || []) consider(sp.def.x, sp.def.z);
  for (const sc of S.scrolls || []) consider(sc.law.x, sc.law.z);
  return best;
}
// 줌: 1 = 기본, 작을수록 가까이, 클수록 멀리
const ZOOM_MIN = 0.4, ZOOM_MAX = 3.4;
function setZoom(z, instant) {
  S.cam.zoomT = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
  if (instant || S.cam.zoom == null) S.cam.zoom = S.cam.zoomT;
  const zb = document.getElementById('zoomLevel');
  if (zb) zb.style.height = `${Math.round((S.cam.zoomT - ZOOM_MIN) / (ZOOM_MAX - ZOOM_MIN) * 100)}%`;
}
const mm = $('minimap').getContext('2d');
// 지도 그리기 공통: 바닥 그림 + 길·건물·표시
const BLD_ICON = { school: '🏫', counsel: '💬', shelter: '🧊', hall: '🏛️', houseG: '🏠', houseJ: '🏠', center: '🏢', pharmacy: '💊', fire119: '🚒', library: '📚' };
function paintMap(ctx, W, H, view, opt = {}) {
  const sim = S.sim;
  const sx = W / (view.maxX - view.minX), sz = H / (view.maxZ - view.minZ);
  const px = x => (x - view.minX) * sx, pz = z => (z - view.minZ) * sz;
  ctx.clearRect(0, 0, W, H);
  const gm = groundMap();
  const WD = R.WORLD;
  if (gm) {
    const k = gm.width / (WD.maxX - WD.minX);
    ctx.drawImage(gm, (view.minX - WD.minX) * k, (view.minZ - WD.minZ) * k, (view.maxX - view.minX) * k, (view.maxZ - view.minZ) * k, 0, 0, W, H);
  } else { ctx.fillStyle = '#cfeec0'; ctx.fillRect(0, 0, W, H); }
  const lw = Math.max(1, sx * 0.9);
  const P = R.PLATEAU;
  ctx.fillStyle = 'rgba(183,220,156,.9)'; ctx.fillRect(px(P.x0), pz(P.z0), (P.x1 - P.x0) * sx, (P.z1 - P.z0) * sz);
  ctx.lineCap = 'round';
  for (const r of R.ROADS) { ctx.strokeStyle = '#7d848b'; ctx.lineWidth = r.w * sx; ctx.beginPath(); r.pts.forEach(([x, z], i) => i ? ctx.lineTo(px(x), pz(z)) : ctx.moveTo(px(x), pz(z))); ctx.stroke(); }
  for (const r of R.WALKS) { ctx.strokeStyle = r.sunny ? '#f2c94c' : '#f1e2bd'; ctx.lineWidth = Math.max(2, r.w * sx); ctx.beginPath(); r.pts.forEach(([x, z], i) => i ? ctx.lineTo(px(x), pz(z)) : ctx.moveTo(px(x), pz(z))); ctx.stroke(); }
  ctx.fillStyle = '#c89b63';
  ctx.fillRect(px(R.PIER.x0), pz(R.PIER.z0), (R.PIER.x1 - R.PIER.x0) * sx, (R.PIER.z1 - R.PIER.z0) * sz);
  ctx.fillRect(px(R.BOARDWALK.x0), pz(R.BOARDWALK.z0), (R.BOARDWALK.x1 - R.BOARDWALK.x0) * sx, (R.BOARDWALK.z1 - R.BOARDWALK.z0) * sz);
  for (const bx of R.BRIDGES) ctx.fillRect(px(bx - 3), pz(R.riverZ(bx) - 8), 6 * sx, 16 * sz);
  ctx.fillStyle = '#e0c89a'; ctx.fillRect(px(R.STAIRS.x0), pz(R.STAIRS.z0), (R.STAIRS.x1 - R.STAIRS.x0) * sx, (R.STAIRS.z1 - R.STAIRS.z0) * sz);
  for (const b of R.BUILDINGS) {
    ctx.fillStyle = '#' + b.roof.toString(16).padStart(6, '0');
    ctx.fillRect(px(b.x - b.w / 2), pz(b.z - b.d / 2), b.w * sx, b.d * sz);
  }
  for (const gh of R.GREENHOUSES) { ctx.fillStyle = '#eef6fa'; ctx.fillRect(px(gh.x - gh.w / 2), pz(gh.z - gh.d / 2), gh.w * sx, gh.d * sz); }
  const st = sim.stopPlace;
  const dr = opt.big ? 1.6 : 1;
  const visited = S.visited || (S.visited = new Set());
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const b of R.BUILDINGS) {
    if (Math.hypot(b.x - sim.x, b.z - sim.z) < Math.max(b.w, b.d) / 2 + 7) visited.add(b.id);
    const ic = BLD_ICON[b.id];
    if (!ic) continue;
    ctx.globalAlpha = visited.has(b.id) ? 1 : 0.55;
    ctx.font = `${Math.round((opt.big ? 20 : 12) * (visited.has(b.id) ? 1 : 0.85))}px sans-serif`;
    ctx.fillText(ic, px(b.x), pz(b.z));
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#2aa6d6'; ctx.beginPath(); ctx.arc(px(st.x), pz(st.z), 4 * dr, 0, 7); ctx.fill();
  const dot = (x, z, c, r = 2.6) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(px(x), pz(z), r * dr, 0, 7); ctx.fill(); };
  for (const n of S.npcs) if (!S.nb.talked[n.def.id]) dot(n.def.x, n.def.z, '#4fa3e0', 2.2);
  // 아직 발견하지 않은 물건은 가까이 가 본 뒤에만 지도에 나타나요(정답 위치 미리 공개 안 함)
  const seen = S.seenItems || (S.seenItems = new Set());
  const SEE = 22;
  const vis = (id, x, z) => { if (seen.has(id)) return true; if (Math.hypot(x - sim.x, z - sim.z) < SEE) { seen.add(id); return true; } return false; };
  for (const m of S.marks) if (vis('m' + m.def.id, m.def.x, m.def.z)) dot(m.def.x, m.def.z, '#3d9970');
  for (const sp of S.spots) if (vis('s' + sp.def.id, sp.def.x, sp.def.z)) dot(sp.def.x, sp.def.z, '#ff7a00', 3);
  // 찍은 증거 위치 기록
  const spotPos = S._spotPos || (S._spotPos = Object.fromEntries(photoSpots(sim.picks).map(p => [p.id, p])));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `${Math.round(11 * dr)}px sans-serif`;
  for (const id in S.nb.tags) { const p = spotPos[id]; if (p) ctx.fillText('📸', px(p.x), pz(p.z)); }
  for (const zq of S.zqs || []) { const st = zqSt(zq.q.id); if (st !== 'done') dot(zq.q.giver.x, zq.q.giver.z, '#9b59d0', st === 'ready' ? 4 : 3.2); if (st === 'active') { for (const it of zq.items) if (it.m.visible) dot(it.it.x, it.it.z, '#c27be8', 2.4); if (zq.goal) dot(zq.q.task.x, zq.q.task.z, '#c27be8', 3); } }
  for (const sc of S.scrolls) { if (!vis('l' + sc.law.id, sc.law.x, sc.law.z)) continue; ctx.fillStyle = '#d9a734'; ctx.fillRect(px(sc.law.x) - 3 * dr, pz(sc.law.z) - 3 * dr, 6 * dr, 6 * dr); }
  if (opt.big) {
    ctx.font = '800 15px "Pretendard","Malgun Gothic",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tag = (t, x, z) => { const w = ctx.measureText(t).width + 14; ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.roundRect(px(x) - w / 2, pz(z) - 12, w, 24, 12); ctx.fill(); ctx.fillStyle = '#2b2f36'; ctx.fillText(t, px(x), pz(z)); };
    for (const zn of R.ZONES) tag(`${S.zonesSeen?.has(zn.id) ? '' : '❓ '}${zn.icon} ${zn.name}`, zn.label[0], zn.label[1]);
    for (const b of R.BUILDINGS) if (b.label) { ctx.font = '700 11px "Pretendard","Malgun Gothic",sans-serif'; ctx.fillStyle = '#2b2f36'; ctx.fillText(b.label.replace(/ 💊/, ''), px(b.x), pz(b.z + b.d / 2 + 3)); }
  }
  const t = guideTargetNow();
  if (t) { ctx.strokeStyle = '#ff9d00'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(px(t.x), pz(t.z), (7 + Math.sin(performance.now() / 250) * 1.5) * dr, 0, 7); ctx.stroke(); }
  if (S.bus?.visible) { ctx.fillStyle = '#2f9e6e'; ctx.fillRect(px(S.bus.position.x) - 4 * dr, pz(S.bus.position.z) - 3 * dr, 8 * dr, 6 * dr); }
  ctx.fillStyle = ROLES[sim.roleIndex].accentColor; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(px(sim.x), pz(sim.z), 5.5 * dr, 0, 7); ctx.fill(); ctx.stroke();
  // 바라보는 방향 삼각형
  const f = S.face || { x: 0, z: -1 };
  const hx = px(sim.x), hz = pz(sim.z), L = 13 * dr, wv = 5 * dr;
  ctx.fillStyle = ROLES[sim.roleIndex].accentColor; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(hx + f.x * L, hz + f.z * L); ctx.lineTo(hx + f.x * 5 * dr - f.z * wv, hz + f.z * 5 * dr + f.x * wv); ctx.lineTo(hx + f.x * 5 * dr + f.z * wv, hz + f.z * 5 * dr - f.x * wv); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = ROLES[sim.roleIndex].accentColor; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(hx, hz, 5.5 * dr, 0, 7); ctx.fill(); ctx.stroke();
  // 길 안내 선
  if (S.guide?.path) { ctx.strokeStyle = 'rgba(255,157,0,.85)'; ctx.setLineDash([4 * dr, 4 * dr]); ctx.lineWidth = 2.5 * dr; ctx.beginPath(); S.guide.path.pts.forEach(([x, z], i) => i ? ctx.lineTo(px(x), pz(z)) : ctx.moveTo(px(x), pz(z))); ctx.stroke(); ctx.setLineDash([]); }
}
function drawMinimap() {
  const c = $('minimap');
  if (!c.offsetParent || !S.sim) return;
  // 플레이어 가운데, 줌에 따라 보이는 범위가 달라져요
  const span = 90 + 50 * Math.min(2, S.cam.zoom), aspect = c.height / c.width;
  const WD = R.WORLD, sim = S.sim;
  let cx = Math.max(WD.minX + span / 2, Math.min(WD.maxX - span / 2, sim.x));
  let cz = Math.max(WD.minZ + span * aspect / 2, Math.min(WD.maxZ - span * aspect / 2, sim.z));
  paintMap(mm, c.width, c.height, { minX: cx - span / 2, maxX: cx + span / 2, minZ: cz - span * aspect / 2, maxZ: cz + span * aspect / 2 });
}
function openBigMap() {
  if (!S.sim || S.modalOpen) return;
  const WD = R.WORLD;
  const W = 900, H = Math.round(W * (WD.maxZ - WD.minZ) / (WD.maxX - WD.minX));
  $('modalCard').classList.add('wide');
  openModal(`<h2>🗺️ 마을 전체 지도</h2>
    <canvas id="bigMap" width="${W}" height="${H}" style="display:block;margin:0 auto;max-width:100%;max-height:54vh;border-radius:14px"></canvas>
    <div class="map-legend"><span>▲ 나와 보는 방향</span><span>🔶 지금 목표</span><span>🔵 만날 사람</span><span>🟣 주민 부탁</span><span>📸 찍은 증거</span><span>🟠 가까이서 본 증거 지점</span><span>🟨 가까이서 본 법전</span><span>🟢 건강자원</span><span>🚏 파란 점: 정류장</span><span>흐린 아이콘·❓: 아직 안 가 본 곳</span></div>
    <p class="hint">👆 지도에서 가고 싶은 곳을 누르면 그곳까지 길을 안내해요.</p>
    <button class="btn primary" id="bmX">닫기</button>`, m => {
    const cv = m.querySelector('#bigMap');
    const ctx = cv.getContext('2d');
    let alive = true;
    const loop = () => { if (!alive || !S.sim || $('modal').classList.contains('hidden')) return; paintMap(ctx, W, H, WD, { big: true }); requestAnimationFrame(loop); };
    loop();
    m.querySelector('#bmX').onclick = () => { alive = false; closeModal(); };
    cv.onclick = ev => {
      const r = cv.getBoundingClientRect();
      const x = WD.minX + (ev.clientX - r.left) / r.width * (WD.maxX - WD.minX);
      const z = WD.minZ + (ev.clientY - r.top) / r.height * (WD.maxZ - WD.minZ);
      let name = '지도에서 고른 곳', icon = '📍', best = 14;
      for (const b of R.BUILDINGS) { const d = Math.hypot(b.x - x, b.z - z); if (b.label && d < best) { best = d; name = b.label.replace(/ 💊/, ''); icon = BLD_ICON[b.id] || '🏠'; } }
      for (const zn of R.ZONES) if (Math.hypot(zn.label[0] - x, zn.label[1] - z) < 12 && best >= 14) { name = zn.name; icon = zn.icon; }
      alive = false; closeModal();
      startGuide({ x, z, r: 2, name, icon });
      renderQuest();
    };
    cv.style.cursor = 'crosshair';
  });
}

// ───────── 입력 ─────────
const joy = $('joy'), knob = $('joyKnob');
let joyId = null, joyC = null;
joy.addEventListener('pointerdown', e => {
  joyId = e.pointerId; joy.setPointerCapture(e.pointerId);
  const r = joy.getBoundingClientRect(); joyC = { x: r.left + r.width / 2, y: r.top + r.height / 2, rad: r.width * 0.36 };
  joyMove(e);
});
joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) joyMove(e); });
const joyEnd = e => { if (e.pointerId !== joyId) return; joyId = null; S.input.jx = 0; S.input.jy = 0; knob.style.transform = ''; };
joy.addEventListener('pointerup', joyEnd);
joy.addEventListener('pointercancel', joyEnd);
function joyMove(e) {
  let dx = e.clientX - joyC.x, dy = e.clientY - joyC.y;
  const l = Math.hypot(dx, dy);
  if (l > joyC.rad) { dx *= joyC.rad / l; dy *= joyC.rad / l; }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  S.input.jx = dx / joyC.rad; S.input.jy = dy / joyC.rad;
}
// 화면 끌어서 시점 돌리기
const view = $('view');
let drag = null;
const touches = new Map(); // 두 손가락 핀치 줌
let pinch = null;
view.addEventListener('pointerdown', e => {
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  view.setPointerCapture(e.pointerId);
  if (touches.size === 2) {
    const [a, b] = [...touches.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: S.cam.zoomT ?? S.cam.zoom };
    drag = null;
  } else if (touches.size === 1) drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
view.addEventListener('pointerdown', () => { if (S.camShot) endCamShot(); });
view.addEventListener('pointermove', e => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && touches.size >= 2) {
    const [a, b] = [...touches.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d > 10) setZoom(pinch.z * pinch.d / d);
    return;
  }
  if (!drag || drag.id !== e.pointerId) return;
  if (S.mode === 'village' && S.cam.yawT != null) S.cam.yawT -= (e.clientX - drag.x) * 0.007; else S.cam.yaw -= (e.clientX - drag.x) * 0.007;
  S.cam.height = Math.max(6, Math.min(40, S.cam.height + (e.clientY - drag.y) * 0.06));
  drag.x = e.clientX; drag.y = e.clientY;
});
const ptrEnd = e => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; if (drag?.id === e.pointerId) drag = null; };
view.addEventListener('pointerup', ptrEnd);
view.addEventListener('pointercancel', ptrEnd);
$('zoomIn').onclick = () => setZoom((S.cam.zoomT ?? S.cam.zoom) / 1.35);
$('zoomOut').onclick = () => setZoom((S.cam.zoomT ?? S.cam.zoom) * 1.35);
$('mapBtn').onclick = () => openBigMap();
$('minimap').onclick = () => openBigMap();
view.addEventListener('wheel', e => { setZoom((S.cam.zoomT ?? S.cam.zoom) * Math.exp(e.deltaY * 0.0012)); }, { passive: true });
window.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea, select')) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  S.input.keys.add(e.code);
  if (S.tutOn && ['Space', 'Enter', 'Escape', 'KeyE'].includes(e.code)) { hideTutorial(); return; }
  if (S.camShot && ['Space', 'Enter', 'Escape', 'KeyE'].includes(e.code)) { endCamShot(); return; }
  if ((e.code === 'Space' || e.code === 'Enter') && !$('vn').classList.contains('hidden')) { vnAdvance(); return; }
  if ((e.code === 'Space' || e.code === 'KeyE' || e.code === 'Enter') && !S.modalOpen) {
    const btn = $('actions').querySelector('.big');
    if (btn) btn.click();
  }
  if (e.code === 'Equal' || e.code === 'NumpadAdd') setZoom((S.cam.zoomT ?? S.cam.zoom) / 1.2);
  if (e.code === 'Minus' || e.code === 'NumpadSubtract') setZoom((S.cam.zoomT ?? S.cam.zoom) * 1.2);
  if (e.code === 'KeyM' && S.mode === 'village' && S.sim) { if (S.modalOpen && $('bigMap')) closeModal(); else openBigMap(); }
  if (e.code === 'KeyN' && S.mode === 'village' && S.sim && !S.modalOpen && $('vn').classList.contains('hidden')) openNotebook();
  if (e.code === 'KeyG' && S.mode === 'village' && S.sim && !S.modalOpen) { if (S.guide) stopGuide(); else startGuide(); renderQuest(); }
  if (e.code === 'Escape' && S.modalOpen) { // 꼭 골라야 하는 창은 그대로, 닫기 버튼이 있는 창만 닫아요
    const btn = [...$('modalCard').querySelectorAll('button')].find(b => /^(닫기|나중에|돌아가기|취소)/.test(b.textContent.trim()));
    if (btn) btn.click();
  }
  if (e.code === 'KeyQ') { if (S.cam.yawT != null && S.mode === 'village') S.cam.yawT += 0.4; else S.cam.yaw += 0.25; }
  if (e.code === 'KeyR') { if (S.cam.yawT != null && S.mode === 'village') S.cam.yawT -= 0.4; else S.cam.yaw -= 0.25; }
});
window.addEventListener('keyup', e => S.input.keys.delete(e.code));
window.addEventListener('blur', () => S.input.keys.clear());
window.addEventListener('resize', () => stage.resize());
// ───────── 10초 조작 튜토리얼 ─────────
function showTutorial(force) {
  S.tutPending = false;
  if (!force && localStorage.getItem('makcha_tut') === 'never') return;
  const joyOn = useJoystick();
  const items = joyOn ? [
    ['🕹️', '왼쪽 아래 동그라미를 끌어 걷기'], ['👆', '오른쪽 아래 큰 버튼으로 대화·조사'], ['🤏', '두 손가락으로 벌리면 확대, 오므리면 축소'],
    ['🔄', '빈 화면을 끌면 시점 돌리기'], ['🗺️', '왼쪽 지도 버튼: 전체 지도'], ['🧭', '"지금 할 일"을 누르면 길 안내']
  ] : [
    ['⌨️', '<b>W A S D</b> 또는 <b>방향키</b>로 걷기'], ['🅴', '<b>E</b> / <b>Space</b>: 대화·조사·대화 넘기기'], ['🗺️', '<b>M</b>: 전체 지도 · <b>N</b>: 탐정 노트'],
    ['🖱️', '<b>마우스 휠</b>: 확대·축소 · 끌기: 시점 돌리기'], ['🧭', '<b>G</b> 또는 "지금 할 일" 누르기: 길 안내'], ['⎋', '<b>ESC</b>: 창 닫기']
  ];
  $('tutBody').innerHTML = items.map(([i, t]) => `<div class="tut-item"><span>${i}</span><p>${t}</p></div>`).join('');
  $('tutorial').classList.remove('hidden');
  S.tutOn = true;
  const bar = $('tutBar'); bar.style.transition = 'none'; bar.style.width = '100%';
  requestAnimationFrame(() => { bar.style.transition = 'width 10s linear'; bar.style.width = '0%'; });
  clearTimeout(S.tutTimer);
  S.tutTimer = setTimeout(hideTutorial, 10000);
}
function hideTutorial() {
  clearTimeout(S.tutTimer);
  if ($('tutNever').checked) localStorage.setItem('makcha_tut', 'never');
  $('tutorial').classList.add('hidden');
  S.tutOn = false;
}
$('tutSkip').onclick = hideTutorial;
$('tourSkip').onclick = () => { if (S.tour) { S.tour.i = S.tour.list.length; endTour(); } };
$('cmpBtn').onclick = toggleCompare;
$('shotSkip').onclick = endCamShot;

function startEnding(picks) {
  S.modalOpen = true;
  playEnding({ picks, A, sfx, warmMusic, nb: S.nb || (S.nb = loadNb()), saveNb, onReport: E => startReport(picks, E), onClose: () => { S.modalOpen = !$('modal').classList.contains('hidden'); } });
}
function startReport(picks, ending) {
  if (!S.nb) S.nb = loadNb();
  const pk = picks || S.ctx?.picks || S.view?.ownPlan?.choices || [];
  openReport({ roleIdx: S.ctx?.roleIdx ?? S.view?.role ?? 0, outcome: S.lastOutcome || S.sim?.outcome, nb: S.nb, picks: pk,
    reason: S.view?.ownPlan?.reason || S.view?.groupReason || '', ending: ending || (pk.length ? computeEnding(pk) : null), openModal, closeModal });
  $('modalCard').classList.add('wide');
}
function startProposal() {
  if (!S.nb) S.nb = loadNb();
  const roleKey = S.sim?.roleKey || ['sora', 'oksun', 'junho'][S.ctx?.roleIdx ?? S.view?.role ?? 0];
  openProposal({ S, openModal, closeModal, toast, api, saveNb, roleKey, lastOutcome: S.sim?.outcome || S.lastOutcome || null, onSaved: () => { if (S.sim) renderQuest(); } });
}
$('questBox').addEventListener('click', e => { if (e.target.closest('[data-act-prop]')) { e.stopPropagation(); startProposal(); } });

function setQuestOpen(open) {
  $('questBox').classList.toggle('open', open);
  $('questToggle').setAttribute('aria-expanded', open);
  $('questCaret').textContent = open ? '▴ 접기' : '▾ 펼치기';
}
$('questToggle').onclick = () => setQuestOpen(!$('questBox').classList.contains('open'));
$('curMission').onclick = () => { if (S.guide) stopGuide(); else startGuide(); renderQuest(); };
$('guideOff').onclick = () => { stopGuide(); renderQuest(); };
// 미니맵 크기: 보통 → 크게 → 접기
const MM_SIZES = ['m', 'l', 'off'];
function applyMm() { const v = localStorage.getItem('makcha_mm') || 'm'; $('mmWrap').dataset.size = v; }
$('mmSize').onclick = () => { const v = localStorage.getItem('makcha_mm') || 'm'; localStorage.setItem('makcha_mm', MM_SIZES[(MM_SIZES.indexOf(v) + 1) % 3]); applyMm(); };
applyMm();
// 조작 방식: 자동(터치 화면이면 조이스틱) · 키보드 · 터치
function ctrlMode() { return localStorage.getItem('makcha_ctrl') || 'auto'; }
function isTouchDevice() { return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches; }
function useJoystick() { const m = ctrlMode(); return m === 'touch' || (m === 'auto' && isTouchDevice()); }
$('nbBtn').onclick = () => openNotebook();
$('menuBtn').onclick = () => {
  const inClass = S.net && !S.net.teacher;
  openModal(`<h2>메뉴</h2>
    <p class="hint">조작: 조이스틱 또는 방향키(WASD)로 이동 · 빈 화면을 끌면 시점 회전 · E/Space 큰 버튼 · M 지도 · N 노트 · G 길 안내 · ESC 닫기</p>
    <div class="ctrl-pick"><b>🎮 조작 방식</b>${[['auto', '자동'], ['keys', '키보드·마우스'], ['touch', '터치(조이스틱)']].map(([k, t]) => `<button class="chip ${ctrlMode() === k ? 'on' : ''}" data-ctrl="${k}">${t}</button>`).join('')}</div>
    <div class="ctrl-pick"><b>🖥️ 그래픽 품질</b>${[['auto', '자동'], ['low', '낮음'], ['medium', '보통'], ['high', '높음']].map(([k, t]) => `<button class="chip ${qualitySetting() === k ? 'on' : ''}" data-q="${k}">${t}</button>`).join('')}<small class="mini">느린 컴퓨터·태블릿은 ‘낮음’</small></div>
    ${S.mode === 'village' ? '<button class="choice" id="mTut">🎮 조작 방법 다시 보기</button>' : ''}
    <button class="choice" id="mMotion">${reduceMotion() ? '🎥 카메라 움직임 원래대로' : '🎥 카메라 움직임 줄이기 (어지러울 때)'}</button>
    <button class="choice" id="mOpen">🎬 오프닝 다시 보기</button>
    <button class="choice" id="mMute">${muted() ? '🔇 효과음 켜기' : '🔊 효과음 끄기'}</button>
    ${inClass ? `<p>방 코드 <b>${esc(S.net.code)}</b> · ${S.view.group + 1}모둠 ${esc(ROLES[S.view.role].name)}</p>` : ''}
    ${S.mode === 'village' && S.ctx?.kind !== 'first' && S.ctx?.kind !== 'replay' ? '<button class="choice" id="mRe">처음부터 다시 걷기</button>' : ''}
    ${inClass && S.mode === 'village' && ['pilot', 'retry'].includes(S.ctx?.kind) ? '<button class="choice" id="mBack">수업 화면으로 돌아가기</button>' : ''}
    ${S.net?.teacher ? '<button class="choice" id="mT">교사 대시보드로</button>' : ''}
    <button class="choice" id="mHome">${inClass ? '수업 나가기 (다시 들어오면 같은 자리로 복귀)' : '처음 화면으로'}</button>
    <button class="btn ghost" id="mX">닫기</button>`, m => {
    m.querySelector('#mX').onclick = closeModal;
    m.querySelectorAll('[data-ctrl]').forEach(b => b.onclick = () => {
      localStorage.setItem('makcha_ctrl', b.dataset.ctrl);
      m.querySelectorAll('[data-ctrl]').forEach(x => x.classList.toggle('on', x === b));
      if (S.mode === 'village') $('joy').classList.toggle('hidden', !useJoystick());
    });
    m.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { localStorage.setItem('makcha_q', b.dataset.q); applyQuality(); m.querySelectorAll('[data-q]').forEach(x => x.classList.toggle('on', x === b)); toast('그래픽 품질을 바꿨어요'); });
    m.querySelector('#mMotion').onclick = () => { localStorage.setItem('makcha_motion', reduceMotion() ? 'normal' : 'reduce'); closeModal(); toast(reduceMotion() ? '🎥 카메라 움직임을 줄였어요 (앞쪽 보기·끌리기·비추기·흔들림 끔)' : '🎥 카메라 움직임을 원래대로 돌렸어요'); };
    m.querySelector('#mMute').onclick = () => { setMuted(!muted()); closeModal(); toast(muted() ? '🔇 효과음을 껐어요' : '🔊 효과음을 켰어요'); };
    m.querySelector('#mOpen').onclick = () => { closeModal(); playOpening(null); };
    const tu = m.querySelector('#mTut');
    if (tu) tu.onclick = () => { closeModal(); showTutorial(true); };
    const re = m.querySelector('#mRe');
    if (re) re.onclick = () => { closeModal(); startVillage(S.ctx.roleIdx, S.ctx.picks, S.ctx); };
    const mb = m.querySelector('#mBack');
    if (mb) mb.onclick = () => { closeModal(); backToClass(); };
    const tt = m.querySelector('#mT');
    if (tt) tt.onclick = () => { closeModal(); backToDashboard(); };
    m.querySelector('#mHome').onclick = () => { closeModal(); if (!S.net?.teacher) { S.net = null; } goHome(); };
  });
};

// ───────── 교사 대시보드 ─────────
const T_CUE = {
  lobby: '방 코드를 칠판에 띄우세요. 학생들은 3D 대회의장에 모여 모둠 친구를 찾습니다. 공고문(탑승 기록 0명)과 소라의 말을 함께 읽고 시작하세요.',
  first: '학생마다 자기 주민으로 기본 마을을 직접 걸어요(조이스틱). 퀘스트·감정·어려움이 기록되고, 끝나면 이동 기록을 제출합니다. 약 8분.',
  council: '모두 3D 대회의장에 모입니다. 모둠별로 첫 플레이 결과를 보고, 부스로 걸어가 바꿀 조건 2가지에 투표하고 근거 한 문장을 저장해요. 다음 단계를 열면 투표 결과가 모둠 개선안으로 고정돼요.',
  replay: '옆 모둠이 바꾼 마을을 같은 주민으로 다시 걸어요. 끝나면 ‘달라진 점 하나’와 ‘아직 남은 장벽 하나’를 그 모둠에 보냅니다.',
  final: '학급 전체가 대회의장에 모여 피드백을 확인하고 시범 운영안 2가지에 투표해요. [투표 결과로 결정]을 누르면 학생들이 결정안 마을을 직접 걸어 볼 수 있어요.',
  school: '우리 학교에서 이용하기 어려운 건강자원·확인 방법·개선 제안을 카드로 작성합니다. CSV로 내보낼 수 있어요.'
};
function openTeacher(v) {
  clearWorld();
  hideScreens();
  $('hud').classList.add('hidden');
  $('teacher').classList.remove('hidden');
  $('tCode').textContent = v.code;
  $('tUrls').innerHTML = S.online
    ? `학생 접속 주소: <b>${esc(location.origin + location.pathname)}</b> (어느 와이파이·데이터에서도 접속 가능)`
    : S.lan.length
    ? `학생 태블릿 주소: ${S.lan.map(ip => `<b>http://${ip}:${S.port}</b>`).join(' 또는 ')}`
    : `학생 주소: <b>${location.origin}</b>`;
  renderTeacher(v);
  clearInterval(S.teacherTimer);
  S.teacherTimer = setInterval(teacherPoll, 1000);
}
async function teacherPoll() {
  if (!S.net?.teacher) return;
  try {
    const v = await api({ action: 'sync', code: S.net.code, key: S.net.key });
    S.view = v;
    if (S.spectate) { updateHallFromView(v); } else { renderTeacher(v); refreshPhotos(v.photoSig); }
  } catch (e) { $('tMsg').textContent = e.message; }
}
function renderTeacher(v) {
  S.view = v;
  if (document.activeElement && $('teacher').contains(document.activeElement) && document.activeElement.matches('input,select,textarea')) return;
  const idx = PHASES.findIndex(p => p.id === v.phase);
  $('tPhases').innerHTML = PHASES.map((p, i) => `<span class="tp ${i === idx ? 'on' : i < idx ? 'past' : ''}">${v.phaseMin?.[p.id] ? v.phaseMin[p.id] + '분' : PHASE_INFO[p.id].time} ${esc(PHASE_INFO[p.id].label)}</span>`).join('');
  $('tCue').innerHTML = `<b>${esc(PHASE_INFO[v.phase].label)}</b> — ${esc(PHASE_INFO[v.phase].teacher)}`
    + (v.question ? `<div class="tq">💬 회의장 화면 질문 (${v.qNum}/${v.qTotal}): <b>${esc(v.question)}</b> <button class="btn ghost" data-q="-1">◀</button> <button class="btn soft" data-q="1">다음 질문 ▶</button></div>` : '');
  $('tCue').querySelectorAll('[data-q]').forEach(b => b.onclick = () => teacherAct({ action: 'question', delta: Number(b.dataset.q) }));
  const G = v.groups;
  const seats = v.seats || [];
  let html = `<div class="t-sec"><h3>입장·진행 현황 (${v.count}/${G * 3}명)</h3><div class="t-grid">`;
  for (let g = 0; g < G; g++) {
    html += `<div class="t-card"><h4 style="color:${GROUP_COLORS[g % GROUP_COLORS.length]}">${g + 1}모둠</h4>`;
    for (let r = 0; r < 3; r++) {
      const s = seats[g * 3 + r];
      const pg = v.progress?.[s.seat], fr = v.results?.first?.[s.seat], rq = { photos: 2, laws: 1, cases: 1, proposal: true, ...(v.req || {}) };
      const reqList = [!!(pg?.story || fr), rq.photos ? Object.keys(pg?.tags || {}).length >= rq.photos : null, rq.laws ? Object.keys(pg?.laws || {}).length >= rq.laws : null, rq.cases ? Object.keys(pg?.cases || {}).length >= rq.cases : null, rq.proposal ? !!v.proposals?.[s.seat] : null].filter(x => x !== null);
      const flags = [`⭐${reqList.filter(Boolean).length}/${reqList.length}`, fr && `🚧${(fr.barriers || []).length}`, s.firstDone && '첫판✓', s.voted && '투표✓', s.replayDone && '재플레이✓', s.classVoted && '학급투표✓', v.proposals?.[s.seat] && '📝', s.cardDone && '카드✓'].filter(Boolean).join(' ');
      html += `<div class="seat"><span><i class="dot ${s.online ? 'on' : ''}"></i>${ROLE_EMOJI[r]} ${esc(ROLES[r].name)}</span><span class="mini">${s.joined ? flags || '입장' : '빈자리'}
        ${s.joined && !s.online ? `<button class="btn ghost" style="padding:2px 6px;font-size:11px" data-reclaim="${s.seat}">${s.reclaimOpen ? '재입장 허용됨' : '재입장'}</button>` : ''}
        ${s.joined ? `<select class="mv" data-move="${s.seat}"><option value="">옮기기</option>${seats.filter(o => o.seat !== s.seat).map(o => `<option value="${o.seat}">→ ${o.group + 1}모둠 ${esc(ROLES[o.role].name)}${o.joined ? ' (서로 바꾸기)' : ''}</option>`).join('')}</select>` : ''}</span></div>`;
    }
    html += '</div>';
  }
  html += '</div></div>';
  // 복습 정답률
  const prog = Object.entries(v.progress || {});
  if (prog.length) {
    const rate = (getter, id) => { let a = 0, c = 0; for (const [, p] of prog) { const o = getter(p); if (o && id in o) { a++; if (o[id]) c++; } } return { a, c }; };
    const bar = (label, r) => { const pct = r.a ? Math.round(r.c / r.a * 100) : 0; return `<div class="mini">${esc(label)} — ${r.a ? `${pct}% (${r.c}/${r.a})` : '아직 없음'}</div><div class="bar" style="--c:${pct < 60 && r.a ? '#e05a4a' : '#48a162'};width:${r.a ? Math.max(4, pct) : 0}%"></div>`; };
    const tagSpots = ['stairs', 'road', 'nosign', 'timetable', 'hall', 'lane', 'farstop'];
    const spotName = { stairs: '계단길', road: '인도 없는 통학로', nosign: '빈 안내판', timetable: '막차 시간표', hall: '닫힌 마을회관', lane: '그늘 없는 햇볕길', farstop: '옮겨진 정류장' };
    const resAll = (() => { let a = 0, c = 0; for (const [, p] of prog) for (const v2 of Object.values(p.res || {})) { a++; if (v2) c++; } return { a, c }; })();
    html += `<div class="t-sec"><h3>📊 복습 정답률 (빨간 막대 = 60% 미만, 다시 짚어 주세요)</h3><div class="t-grid">
      <div class="t-card"><h4>📜 법전 빈칸 퀴즈</h4>${LAWS.map(l => bar(l.src, rate(p => p.laws, l.id))).join('')}</div>
      <div class="t-card"><h4>⚖️ 침해 사례 대처</h4>${CASE_IDS.map(id => bar(CASES[id].title, rate(p => p.cases, id))).join('')}
        <h4 style="margin-top:10px">📒 건강자원 인적/물적 분류</h4>${bar('전체', resAll)}</div>
      <div class="t-card"><h4>📸 장벽 종류 고르기</h4>${tagSpots.map(id => bar(spotName[id], rate(p => p.tags, id))).join('')}</div>
      <div class="t-card"><h4>🔑 구역 퀘스트 (건강권 퀴즈)</h4>${ZONE_QUESTS.map(q => bar(`${q.icon} ${q.giver.name}`, rate(p => p.zq, q.id))).join('')}</div>
    </div>
    <details style="margin-top:8px"><summary>학생별 탐정 노트</summary><table class="cards"><tr><th>자리</th><th>📸</th><th>📜 정답</th><th>📒 정답</th><th>⚖️ 정답</th><th>🔑 낱말</th><th>🤝</th></tr>
    ${prog.sort((a, b) => a[0] - b[0]).map(([st, p]) => { const ok = o => Object.values(o || {}).filter(Boolean).length; const n = o => Object.keys(o || {}).length;
      return `<tr><td>${Math.floor(st / 3) + 1}모둠 ${ROLE_EMOJI[st % 3]} ${esc(ROLES[st % 3].name)}</td><td>${n(p.tags)}</td><td>${ok(p.laws)}/${n(p.laws)}</td><td>${ok(p.res)}/${n(p.res)}</td><td>${ok(p.cases)}/${n(p.cases)}</td><td>${ok(p.zq)}/${n(p.zq)}</td><td>${p.talks}</td></tr>`; }).join('')}</table></details></div>`;
  }
  // 증거 사진
  if (S.photoCache.length && v.phase !== 'lobby') {
    html += `<div class="t-sec"><h3>📸 모둠별 장벽 증거 사진</h3><div class="t-grid">${[...Array(G).keys()].map(g => `<div class="t-card"><h4>${g + 1}모둠</h4><div class="shots sm">${S.photoCache.filter(p => p.group === g).map(p => `<figure><img src="${p.data}" alt=""><figcaption>${TAGS[p.tag]?.emoji || ''} ${esc(TAGS[p.tag]?.label || '')} ${p.ok ? '✅' : '❌'}</figcaption></figure>`).join('') || '<span class="mini">없음</span>'}</div></div>`).join('')}</div></div>`;
  }
  // 모둠 투표·개선안
  if (['council', 'replay', 'final', 'school'].includes(v.phase)) {
    html += `<div class="t-sec"><h3>모둠 개선안 ${v.phase === 'council' ? '(투표 진행 중)' : '(고정됨)'}</h3><div class="t-grid">`;
    for (let g = 0; g < G; g++) {
      const t = v.groupTallies?.[g] || {};
      const plan = v.phase === 'council' ? v.plans[g] : v.frozen[g];
      const max = Math.max(1, ...POLICY_IDS.map(p => t[p] || 0));
      html += `<div class="t-card"><h4>${g + 1}모둠 ${plan ? '→ ' + plan.choices.map(c => esc(POLICIES[c].short)).join(' + ') : ''}</h4>
        ${POLICY_IDS.map(p => `<div class="mini">${esc(POLICIES[p].short)} ${t[p] || 0}표</div><div class="bar" style="--c:${POLICIES[p].badgeColor};width:${(t[p] || 0) / max * 100}%"></div>`).join('')}
        <div class="mini">근거: ${esc(plan?.reason || v.groupReason?.[g] || '—')}</div>
        ${plan ? (() => { const E = computeEnding(plan.choices); return `<div class="mini">💰 사용 예산 <b>${planCost(plan.choices)}</b>/${BUDGET}코인 · 🏁 예상 엔딩: <b>${esc(E.title)}</b></div>
          <div class="mini">🔄 전→후: ${E.rows.map(r => `${ROLE_EMOJI[r.role]} ${r.before.map(x => x.ok ? '✅' : '❌').join('')}→${r.after.map(x => x.ok ? '✅' : '❌').join('')}`).join(' · ')}</div>`; })() : ''}
        <div class="mini">📜 법: ${esc(((plan?.laws?.length ? plan.laws : v.groupLaws?.[g]) || []).map(id => LAWS.find(l => l.id === id)?.src).join(', ') || '—')}</div>
        <div class="mini">🏛️ 책임: ${esc(((plan?.owners?.length ? plan.owners : v.groupOwners?.[g]) || []).join(', ') || '—')}</div>
        ${v.phase === 'council' ? `<details><summary class="mini">교사 대리 입력</summary>
          <select data-pg="${g}" data-i="0">${POLICY_IDS.map(p => `<option value="${p}">${esc(POLICIES[p].short)}</option>`).join('')}</select>
          <select data-pg="${g}" data-i="1">${POLICY_IDS.map((p, i) => `<option value="${p}" ${i === 1 ? 'selected' : ''}>${esc(POLICIES[p].short)}</option>`).join('')}</select>
          <input class="field" data-pr="${g}" placeholder="근거 한 문장"><button class="btn ghost" data-proxy="${g}">저장</button></details>` : ''}
        ${['final', 'school'].includes(v.phase) ? `<div class="mini" style="margin-top:6px"><b>받은 피드백</b>${(v.feedback?.[g] || []).map(f => `<div>${ROLE_EMOJI[f.role]} ${f.testerGroup + 1}모둠 체험 · ✅ ${esc(f.changedOne)} / 🚧 ${esc(f.remainingBarrier)}${f.bestPolicy ? ` / 🏆 ${esc(POLICIES[f.bestPolicy]?.short || '')}` : ''}${f.morePolicy ? ` / ➕ ${esc(f.morePolicy)}` : ''}</div>`).join('') || ' 없음'}</div>` : ''}
      </div>`;
    }
    html += '</div></div>';
  }
  const props = Object.entries(v.proposals || {});
  if (props.length) {
    const F = [['problem', '문제'], ['who', '어려운 사람'], ['cause', '요인'], ['evidence', '증거'], ['law', '근거'], ['solution', '해결 방법'], ['actor', '실행 기관'], ['change', '기대 변화']];
    html += `<div class="t-sec"><h3>📝 모둠별 건강권 제안서 비교 (${props.length})</h3><div class="t-grid">${[...Array(G).keys()].map(g => {
      const mine = props.filter(([s]) => Math.floor(+s / 3) === g);
      return `<div class="t-card"><h4>${g + 1}모둠</h4>${mine.map(([s, p]) => `<div class="prop-mini"><b>${ROLE_EMOJI[p.role]} ${esc(ROLES[p.role].name)} 역할</b>
        ${p.answer?.s1 ? `<p>🙋 “…${esc(p.answer.s1)} 때문 → <b>${esc(p.answer.s2)}</b> 제안 · 근거: ${esc(p.answer.s3)}”</p>` : ''}
        ${p.answer?.evidence?.length ? `<p class="mini">제출 증거: ${p.answer.evidence.map(esc).join(' · ')}</p>` : ''}
        <details><summary>제안서 전체</summary>${F.map(([k, t]) => p.proposal?.[k] ? `<div class="mini"><b>${t}</b> ${esc(p.proposal[k])}</div>` : '').join('')}</details>
        <button class="btn ghost sm" data-print-prop="${s}">🖨️ 인쇄</button></div>`).join('') || '<span class="mini">아직 없음</span>'}</div>`;
    }).join('')}</div></div>`;
  }
  if ((v.slogans || []).length) {
    html += `<div class="t-sec"><h3>📣 캠페인 문구 (${v.slogans.length})</h3><div class="t-card">${v.slogans.map(x => `<div>${x.group + 1}모둠 ${ROLE_EMOJI[x.role]}: “${esc(x.text)}”</div>`).join('')}</div></div>`;
  }
  if (['final', 'school'].includes(v.phase)) {
    const sd = Object.values(v.steps || {});
    html += `<div class="t-sec"><h3>🏛️ 6단계 기둥 찾기</h3><p>완성 ${sd.length}명 · 평균 실수 ${sd.length ? (sd.reduce((a, b) => a + b.mistakes, 0) / sd.length).toFixed(1) : '-'}회</p></div>`;
  }
  if (v.phase === 'replay') {
    html += `<div class="t-sec"><h3>재플레이 배정</h3><p>${Object.entries(v.replayMap || {}).map(([g, t]) => `${+g + 1}모둠 → ${+t + 1}모둠 마을`).join(' · ')}</p></div>`;
  }
  if (['final', 'school'].includes(v.phase)) {
    const t = v.classTally || {};
    const max = Math.max(1, ...POLICY_IDS.map(p => t[p] || 0));
    html += `<div class="t-sec"><h3>학급 시범 운영안 투표</h3><div class="t-card">
      ${POLICY_IDS.map(p => `<div>${esc(POLICIES[p].label)} <b>${t[p] || 0}표</b></div><div class="bar" style="--c:${POLICIES[p].badgeColor};width:${(t[p] || 0) / max * 100}%"></div>`).join('')}
      <p>현재 결정: <b>${v.pilotDecision?.choices?.length ? v.pilotDecision.choices.map(c => esc(POLICIES[c].label)).join(' + ') : '없음'}</b></p>
      <button class="btn primary" id="tPilot">투표 결과로 결정하기</button></div></div>`;
  }
  // 결과 표
  const firstRows = Object.entries(v.results?.first || {});
  if (firstRows.length) {
    html += `<div class="t-sec"><h3>첫 플레이 기록 (${firstRows.length})</h3><table class="cards"><tr><th>자리</th><th>결과</th><th>막힌 곳 · 이유</th><th>한마디</th></tr>
      ${firstRows.map(([s, r]) => `<tr><td>${Math.floor(s / 3) + 1}모둠 ${ROLE_EMOJI[s % 3]}</td><td>${r.arrived ? '✅' : '❌'} ${esc(r.headline)}</td><td>${esc(r.barrierPlace)} ${esc(r.reason)}</td><td>${esc(r.note)}</td></tr>`).join('')}</table></div>`;
  }
  const cards = Object.entries(v.cards || {});
  if (cards.length) {
    html += `<div class="t-sec"><h3>⑥ 정리·제안 카드 (${cards.length})</h3><table class="cards"><tr><th>건강권이란</th><th>어려운 건강자원</th><th>확인 방법</th><th>개선 제안</th></tr>
      ${cards.map(([, c]) => `<tr><td>${esc(c.define || '')}</td><td>${esc(c.resource)}</td><td>${esc(c.verify)}</td><td>${esc(c.proposal)}</td></tr>`).join('')}</table></div>`;
  }
  const rq = { photos: 2, laws: 1, cases: 1, proposal: true, ...(v.req || {}) };
  const num = (id, val, max) => `<select id="${id}">${[...Array(max + 1).keys()].map(n => `<option ${n === val ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  const steps9 = ['주민 이야기 체험', '모둠 내 증거 공유', '대면 주민회의', '정책 우선순위 토의', '모둠 대표 정책 선택', '선택 이유 작성', '교사 화면 결과 확인', '바뀐 마을 다시 체험', '결과 비교·생각 나누기'];
  const tmr = `<div class="t-sec"><h3>⏱️ 토의 시간 <small>(학생 회의장 화면에 함께 보여요)</small></h3><div class="t-card req-set">
    ${[2, 3, 5, 7, 10].map(n => `<button class="btn soft sm" data-timer="${n}">${n}분</button>`).join('')}<button class="btn ghost sm" data-timer="0">끄기</button>
    <span id="tTimer">${timerHtml(v) || '<span class="mini">타이머 꺼짐</span>'}</span></div>
    ${v.phase === 'council' ? `<div class="t-card steps9">${steps9.map((t, i) => `<span>${i + 1}. ${t}</span>`).join('')}</div>` : ''}</div>`;
  const pm = { ...Object.fromEntries(PHASES.map(p => [p.id, parseInt(PHASE_INFO[p.id].time)])), ...(v.phaseMin || {}) };
  const ops = `<div class="t-sec"><h3>🎛️ 수업 운영</h3><div class="t-card req-set">
    <input class="field" id="annIn" maxlength="120" placeholder="전체 공지 (예: 3분 남았어요! 증거를 모둠에 공유해요)" style="flex:1;min-width:240px"><button class="btn soft" id="annGo">📢 공지 보내기</button>
    <button class="btn ${v.paused ? 'primary' : 'ghost'}" id="pauseGo">${v.paused ? '▶️ 다시 시작' : '⏸️ 모두 일시정지'}</button>
    <button class="btn ghost" id="resetGo">🧹 다음 학급용 기록 초기화</button></div>
    <div class="t-card req-set"><b>⏱️ 단계별 시간(분)</b>${PHASES.map(p => `<label>${esc(PHASE_INFO[p.id].label.split(' ')[0])} <input type="number" min="1" max="40" class="ptm" data-ph="${p.id}" value="${pm[p.id]}"></label>`).join('')}
    <span class="mini">합계 ${PHASES.reduce((a, p) => a + (+pm[p.id] || 0), 0)}분</span><button class="btn soft sm" id="ptGo">저장</button><button class="btn soft sm" id="ptTimer">지금 단계 시간으로 타이머</button></div></div>`;
  html = ops + tmr + `<div class="t-sec"><h3>⭐ 필수 미션 정하기 <small>(45분 수업에 맞게 조절 · 나머지는 도전 미션)</small></h3><div class="t-card req-set">
    <label>📸 증거 사진 ${num('rqP', rq.photos, 3)}장</label><label>📜 건강권 근거 ${num('rqL', rq.laws, 6)}개</label><label>⚖️ 침해 사건 ${num('rqC', rq.cases, 3)}개</label>
    <label><input type="checkbox" id="rqProp" ${rq.proposal ? 'checked' : ''}> 📝 개선 제안서</label><button class="btn soft" id="rqGo">적용</button>
    <span class="mini">기본값: 사진 2 · 근거 1 · 사건 1 · 제안서 (주민 이야기는 항상 필수)</span></div></div>` + html;
  $('tBody').innerHTML = html;
  $('annGo').onclick = () => { const t = $('annIn').value.trim(); if (!t) return; teacherAct({ action: 'announce', text: t }); $('annIn').value = ''; toast('공지를 보냈어요', 'good'); };
  $('pauseGo').onclick = () => teacherAct({ action: 'pause', on: !v.paused });
  $('ptGo').onclick = () => teacherAct({ action: 'phaseTimes', times: Object.fromEntries([...$('tBody').querySelectorAll('.ptm')].map(i => [i.dataset.ph, +i.value])) });
  $('ptTimer').onclick = () => teacherAct({ action: 'timer', minutes: pm[v.phase] || 5, label: PHASE_INFO[v.phase].label });
  $('resetGo').onclick = () => openModal(`<h2>🧹 다음 학급용 기록 초기화</h2>
    <p>방 <b>${esc(v.code)}</b>의 <b>학생 입장, 이동 기록, 사진, 투표, 개선안, 제안서</b>가 모두 지워져요. <b>되돌릴 수 없어요.</b></p>
    <p class="hint">다른 수업방의 기록은 그대로예요. 방 코드·모둠 수·시간 설정은 남아요. 필요하면 먼저 [CSV 내보내기]로 저장하세요.</p>
    <label class="f">확인을 위해 방 코드 <b>${esc(v.code)}</b>를 입력하세요</label><input class="field" id="rsIn" maxlength="10" autocomplete="off">
    <p class="row-sm"><button class="btn primary" id="rsGo">초기화하기</button><button class="btn ghost" id="rsX">취소</button></p>`, m => {
    m.querySelector('#rsX').onclick = closeModal;
    m.querySelector('#rsGo').onclick = async () => { const c = m.querySelector('#rsIn').value.trim().toUpperCase(); if (c !== v.code) { toast('방 코드가 달라요', 'barrier'); return; } closeModal(); await teacherAct({ action: 'resetRoom', confirm: c }); toast('이 수업방을 초기화했어요. 다음 학급이 같은 코드로 들어올 수 있어요.', 'good'); };
  });
  $('tBody').querySelectorAll('[data-timer]').forEach(b => b.onclick = () => teacherAct({ action: 'timer', minutes: Number(b.dataset.timer), label: v.phase === 'council' ? '모둠 토의' : '활동 시간' }));
  $('rqGo').onclick = () => teacherAct({ action: 'setReq', req: { photos: +$('rqP').value, laws: +$('rqL').value, cases: +$('rqC').value, proposal: $('rqProp').checked } });
  $('tBody').querySelectorAll('[data-print-prop]').forEach(b => b.onclick = () => {
    const seat = b.dataset.printProp, p = v.proposals[seat];
    printProposal(proposalHTML(p.proposal || {}, p.answer, ['sora', 'oksun', 'junho'][p.role], { who: `${Math.floor(seat / 3) + 1}모둠 ${ROLES[p.role].name} 역할` }));
  });
  $('tBody').querySelectorAll('[data-reclaim]').forEach(b => b.onclick = () => teacherAct({ action: 'toggleReclaim', seat: Number(b.dataset.reclaim) }));
  $('tBody').querySelectorAll('[data-move]').forEach(sel => sel.onchange = () => {
    if (sel.value === '') return;
    const from = Number(sel.dataset.move), to = Number(sel.value);
    sel.blur();
    teacherAct({ action: 'moveSeat', from, to });
  });
  $('tBody').querySelectorAll('[data-proxy]').forEach(b => b.onclick = () => {
    const g = Number(b.dataset.proxy);
    const ch = [...$('tBody').querySelectorAll(`[data-pg="${g}"]`)].map(s => s.value);
    teacherAct({ action: 'proxyPlan', group: g, choices: ch, reason: $('tBody').querySelector(`[data-pr="${g}"]`).value });
  });
  const tp = $('tPilot');
  if (tp) tp.onclick = () => teacherAct({ action: 'pilotFromVotes' });
}
async function teacherAct(payload) {
  try { $('tMsg').textContent = ''; renderTeacher(await api({ ...payload, code: S.net.code, key: S.net.key })); }
  catch (e) {
    $('tMsg').innerHTML = esc(e.message) + (e.canForce ? ' <button class="btn ghost" id="tForce">그래도 진행</button>' : '');
    const f = $('tForce');
    if (f) f.onclick = () => teacherAct({ action: payload.action, force: true });
  }
}
$('tNext').onclick = () => teacherAct({ action: 'next' });
$('tPrev').onclick = () => teacherAct({ action: 'prev' });
$('tSpectate').onclick = () => {
  S.spectate = true;
  $('teacher').classList.add('hidden');
  $('tBack').classList.remove('hidden');
  startHall('spectate');
  $('phaseBar').textContent = `교사 화면 · 대회의장 · ${PHASE_LABEL[S.view.phase]}`;
  updateHallFromView(S.view);
};
function backToDashboard() {
  S.spectate = false;
  clearWorld();
  $('hud').classList.add('hidden');
  $('tBack').classList.add('hidden');
  $('teacher').classList.remove('hidden');
  S.mode = 'idle';
  if (S.view) renderTeacher(S.view);
}
$('tBack').onclick = backToDashboard;
$('tCsv').onclick = () => {
  const v = S.view;
  if (!v) return;
  const rows = [['구분', '모둠', '주민', '도착', '결과', '막힌 곳', '이유', '한마디', '달라진 점', '남은 장벽', '조건/카드1', '카드2', '카드3']];
  for (const [round, list] of Object.entries(v.results || {})) {
    for (const [s, r] of Object.entries(list)) rows.push([round === 'first' ? '첫 플레이' : '재플레이', Math.floor(s / 3) + 1, ROLES[s % 3].name, r.arrived ? 'O' : 'X', r.headline, r.barrierPlace, r.reason, r.note || '', r.changedOne || '', r.remainingBarrier || '', '', '', '']);
  }
  for (const [g, p] of Object.entries(v.frozen || {})) rows.push(['모둠 개선안', +g + 1, '', '', p.reason, '', '', '', '', '', p.choices.map(c => POLICIES[c].label).join(' + '), '', '']);
  for (const [s, c] of Object.entries(v.cards || {})) rows.push(['정리·제안 카드', Math.floor(s / 3) + 1, ROLES[s % 3].name, '', `건강권이란: ${c.define || ''}`, '', '', '', '', '', c.resource, c.verify, c.proposal]);
  for (const x of v.slogans || []) rows.push(['캠페인 문구', x.group + 1, ROLES[x.role].name, '', x.text, '', '', '', '', '', '', '', '']);
  for (const [s, p] of Object.entries(v.progress || {})) {
    const ok = o => Object.values(o || {}).filter(Boolean).length, n = o => Object.keys(o || {}).length;
    rows.push(['탐정 노트', Math.floor(s / 3) + 1, ROLES[s % 3].name, '', `사진 ${n(p.tags)} · 법전 ${ok(p.laws)}/${n(p.laws)} · 도감 ${ok(p.res)}/${n(p.res)} · 사건 ${ok(p.cases)}/${n(p.cases)} · 낱말 ${ok(p.zq)}/${n(p.zq)}`, '', '', '', '', '', '', '', '']);
  }
  const csv = '\ufeff' + rows.map(r => r.map(x => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `막차게임_${v.code}.csv`;
  a.click();
};

// ───────── 주 반복 ─────────
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  watchFps(dt);
  try {
    if (S.mode === 'village' && S.sim) updateVillage(dt);
    else if (S.mode === 'hall' && S.hall) updateHall(dt);
    else if (S.mode === 'cine') updateCine(dt);
    else if (S.mode === 'backdrop') { S.cam.yaw += dt * 0.05; followCam({ x: 0, y: 0, z: 0 }, dt, 95, 60); }
  } catch (err) { console.error(err); }
  CAM.yaw = S.cam.yaw;
  syncTick(now);
  stage.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
boot();
window.__makcha = S; // 점검용
S.dbg = { renderQuest };
