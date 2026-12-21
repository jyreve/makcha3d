// 막차가 떠나기 전에 3D — 수업 방 규칙 (교실 서버 server.mjs와 같은 규칙을 브라우저에서 실행)
// Firebase 온라인 모드에서 사용해요. 방 데이터는 순수 객체(JSON)로만 다뤄요.
import { PHASE_IDS, POLICY_IDS, BUDGET, planCost } from './gameData.js';
import { QUESTIONS, LAWS, OWNERS, TAG_IDS, RESOURCES, CASE_IDS, ZONE_QUESTS } from './content.js';
const ZQ_IDS = ZONE_QUESTS.map(q => q.id);
const LAW_IDS = LAWS.map(l => l.id);
const RES_IDS = RESOURCES.map(r => r.id);
const fail = (message, extra = {}) => { const e = new Error(message); Object.assign(e, extra); throw e; };
const HALL_PHASES = ['lobby', 'council', 'final'];
// 방 바깥 데이터(접속 시각·위치·사진)와 이번 요청 정보
let AUX = { seen: {}, pos: {}, photos: {} };

function sanitizeText(v, max = 240) { return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max); }
const groupOf = seat => Math.floor(seat / 3);

function validatePlan(data) {
  const c = data.choices;
  if (!Array.isArray(c) || c.length !== 2 || new Set(c).size !== 2 || c.some(x => !POLICY_IDS.includes(x))) {
    fail('서로 다른 조건 두 가지를 골라 주세요.');
  }
  if (planCost(c) > BUDGET) fail(`예산(${BUDGET}코인)을 넘었어요. 다른 조합을 골라 주세요.`);
  const reason = sanitizeText(data.reason, 240);
  if (!reason) fail('누구의 어떤 장벽을 줄이려는지 한 문장으로 적어 주세요.');
  return { choices: [...c], reason };
}

function tally(votesBySeat, seats) {
  const t = Object.fromEntries(POLICY_IDS.map(p => [p, 0]));
  for (const [s, list] of Object.entries(votesBySeat)) {
    if (seats && !seats.includes(Number(s))) continue;
    for (const p of list || []) if (p in t) t[p]++;
  }
  return t;
}
function topTwo(t, fallbackTally) {
  const order = POLICY_IDS.slice().sort((a, b) => (t[b] - t[a]) || ((fallbackTally?.[b] || 0) - (fallbackTally?.[a] || 0)) || (POLICY_IDS.indexOf(a) - POLICY_IDS.indexOf(b)));
  return order.slice(0, 2);
}
function groupSeats(room, g) { return [g * 3, g * 3 + 1, g * 3 + 2]; }

function deriveVotePlans(room) {
  const classT = tally(room.votes);
  for (let g = 0; g < room.groups; g++) {
    if (room.plans[g]) continue;
    const t = tally(room.votes, groupSeats(room, g));
    const total = Object.values(t).reduce((a, b) => a + b, 0);
    if (!total) continue;
    room.plans[g] = {
      choices: topTwo(t, classT),
      laws: room.groupLaws[g] || [], owners: room.groupOwners[g] || [],
      reason: room.groupReason[g] || '모둠 회의장 투표로 정했어요.',
      byVote: true,
      tally: t,
      updatedAt: Date.now()
    };
  }
}

function computeReplayMap(room) {
  // 다른 모둠의 마을을 체험: 자기 모둠은 배정하지 않고, 개선안을 낸 모둠이 고르게(가능하면 한 번씩) 평가받게 해요
  const G = room.groups;
  const sub = [...Array(G).keys()].filter(g => !!room.plans[g]);
  const map = {};
  for (let g = 0; g < G; g++) {
    if (sub.length < 2) { map[g] = sub.length === 1 && sub[0] !== g ? sub[0] : (g + 1) % G; continue; }
    if (sub.length === G) { map[g] = (g + 1) % G; continue; }
    const k = g % sub.length;
    let t = sub[(k + 1) % sub.length];
    if (t === g) t = sub[(k + 2) % sub.length];
    map[g] = t;
  }
  return map;
}

function seatsSummary(room) {
  const now = Date.now();
  const seats = Array.from({ length: room.groups * 3 }, (_, seat) => ({
    seat, group: groupOf(seat), role: seat % 3, joined: false, online: false,
    reclaimOpen: !!room.reclaimOpen[seat], firstDone: !!room.results.first[seat],
    replayDone: !!room.results.replay[seat], cardDone: !!room.cards[seat],
    voted: !!room.votes[seat]?.length, classVoted: !!room.classVotes[seat]?.length
  }));
  for (const m of Object.values(room.members)) {
    const s = seats[m.seat];
    if (s) { s.joined = true; s.online = now - (AUX.seen[m.seat] || 0) < 12000; }
  }
  return seats;
}

function positions(room, exceptSeat, onlyGroup = null) {
  const now = Date.now();
  const out = [];
  for (const m of Object.values(room.members)) {
    const p = AUX.pos[m.seat];
    if (m.seat === exceptSeat || !p) continue;
    if (onlyGroup != null && groupOf(m.seat) !== onlyGroup) continue;
    if (now - (AUX.seen[m.seat] || 0) > 15000) continue;
    out.push({ seat: m.seat, x: p.x, z: p.z, ry: p.ry, mv: p.mv, scene: p.scene, emote: now - (p.emoteAt || 0) < 4000 ? p.emote : null });
  }
  return out;
}

function feedbackFor(room, targetGroup) {
  const list = [];
  for (const [s, res] of Object.entries(room.results.replay)) {
    const seat = Number(s);
    if ((res.targetGroup ?? room.replayMap[groupOf(seat)]) === targetGroup) {
      list.push({ seat, testerGroup: groupOf(seat), role: seat % 3, arrived: res.arrived, status: res.status,
        headline: res.headline, changedOne: res.changedOne || '', remainingBarrier: res.remainingBarrier || '', bestPolicy: res.bestPolicy || '', morePolicy: res.morePolicy || '' });
    }
  }
  return list.sort((a, b) => a.role - b.role);
}

function view(room, member, teacher) {
  const qs = QUESTIONS[room.phase] || [];
  const photoSig = Object.entries(AUX.photos).map(([s, l]) => `${s}:${l.length}:${l.length ? l[l.length - 1].at : 0}`).join('|');
  const slogans = ['final', 'school'].includes(room.phase) || teacher
    ? Object.entries(room.slogans).map(([s, t]) => ({ group: groupOf(+s), role: +s % 3, text: t })) : [];
  const base = { code: room.code, phase: room.phase, groups: room.groups, count: Object.keys(room.members).length,
    pilotDecision: room.pilotDecision || null, classTally: tally(room.classVotes),
    question: qs.length ? qs[(room.qIdx[room.phase] || 0) % qs.length] : '', qNum: (room.qIdx[room.phase] || 0) % Math.max(1, qs.length) + 1, qTotal: qs.length,
    photoSig, slogans, req: room.req || null, timer: room.timer || null, now: Date.now(),
    announce: room.announce || null, paused: !!room.paused, phaseMin: room.phaseMin || null };
  if (teacher) {
    const groupTallies = {};
    for (let g = 0; g < room.groups; g++) groupTallies[g] = tally(room.votes, groupSeats(room, g));
    return { ...base, teacher: true, seats: seatsSummary(room), plans: room.plans, frozen: room.frozen,
      finalPlans: room.finalPlans, replayMap: room.replayMap, results: room.results, cards: room.cards,
      groupTallies, groupReason: room.groupReason, others: positions(room, -1),
      progress: room.progress, steps: room.steps, proposals: room.proposals, groupLaws: room.groupLaws, groupOwners: room.groupOwners,
      photoCounts: Object.fromEntries(Object.entries(AUX.photos).map(([k, l]) => [k, l.map(p => ({ spot: p.spot, tag: p.tag, ok: p.ok }))])),
      feedback: Object.fromEntries([...Array(room.groups).keys()].map(g => [g, feedbackFor(room, g)])) };
  }
  const group = groupOf(member.seat);
  const role = member.seat % 3;
  const target = room.replayMap[group] ?? ((group + 1) % room.groups);
  const replayPlan = ['replay', 'final', 'school'].includes(room.phase)
    ? (room.frozen[target] || { choices: [], reason: '상대 모둠 미제출(기본 마을)', missing: true }) : undefined;
  const groupFirst = {};
  for (const s of groupSeats(room, group)) if (room.results.first[s]) groupFirst[s % 3] = room.results.first[s];
  const allPlans = {};
  for (let g = 0; g < room.groups; g++) if (room.frozen[g]) allPlans[g] = room.frozen[g];
  return {
    ...base, seat: member.seat, group, role,
    myVotes: room.votes[member.seat] || [], myClassVotes: room.classVotes[member.seat] || [],
    groupTally: tally(room.votes, groupSeats(room, group)), groupReason: room.groupReason[group] || '',
    ownPlan: room.plans[group] || null, frozenOwnPlan: room.frozen[group] || null, finalOwnPlan: room.finalPlans[group] || null,
    replayTargetGroup: target, replayPlan, groupFirstResults: groupFirst, allPlans,
    myFirstResult: room.results.first[member.seat] || null, myReplayResult: room.results.replay[member.seat] || null,
    receivedFeedback: ['final', 'school'].includes(room.phase) ? feedbackFor(room, group) : [],
    card: room.cards[member.seat] || null, myProposal: room.proposals[member.seat] || null,
    groupLaws: room.groupLaws[group] || [], groupOwners: room.groupOwners[group] || [],
    myProgress: room.progress[member.seat] || null, myPhotoCount: (AUX.photos[member.seat] || []).length,
    stepsDone: !!room.steps[member.seat]?.done, mySlogan: room.slogans[member.seat] || '',
    others: HALL_PHASES.includes(room.phase) ? positions(room, member.seat) : positions(room, member.seat, group)
  };
}


// Firebase는 빈 객체·배열을 저장하지 않으니 읽을 때 기본값을 채워요
export function normalizeRoom(r) {
  const o = v => (v && typeof v === 'object') ? v : {};
  r.members = o(r.members); r.reclaimOpen = o(r.reclaimOpen); r.plans = o(r.plans); r.frozen = o(r.frozen);
  r.finalPlans = o(r.finalPlans); r.replayMap = o(r.replayMap); r.results = o(r.results);
  r.results.first = o(r.results.first); r.results.replay = o(r.results.replay);
  r.cards = o(r.cards); r.votes = o(r.votes); r.classVotes = o(r.classVotes); r.groupReason = o(r.groupReason);
  r.progress = o(r.progress); r.slogans = o(r.slogans); r.steps = o(r.steps); r.qIdx = o(r.qIdx);
  r.groupLaws = o(r.groupLaws); r.groupOwners = o(r.groupOwners); r.proposals = o(r.proposals); r.req = r.req || null; r.timer = r.timer || null; r.announce = r.announce || null; r.paused = !!r.paused;
  r.pilotDecision = r.pilotDecision || null;
  // 배열이 객체로 돌아오는 경우 정리
  for (const k of ['votes', 'classVotes', 'groupLaws', 'groupOwners']) for (const s of Object.keys(r[k])) r[k][s] = Object.values(r[k][s] || {});
  for (const st of [r.plans, r.frozen, r.finalPlans]) for (const g of Object.keys(st)) { const p = st[g]; p.choices = Object.values(p.choices || {}); p.laws = Object.values(p.laws || {}); p.owners = Object.values(p.owners || {}); }
  return r;
}
export function newRoom(code, keyHash, groups) {
  return { code, keyHash, groups: Math.max(2, Math.min(10, Number(groups) || 4)), createdAt: Date.now(), phase: 'lobby' };
}
// 한 번의 요청 처리: 방(room)을 고치고 화면용 결과를 돌려줘요
export function applyAction(room, data, aux) {
  AUX = { seen: {}, pos: {}, photos: {}, ...aux };
  normalizeRoom(room);
  const maxSeats = room.groups * 3;
  const groupOf = seat => Math.floor(seat / 3);
  const code = room.code;

  if (data.action === 'seatmap') {
    return { groups: room.groups, phase: room.phase, taken: Object.values(room.members).map(m => m.seat), reclaim: Object.keys(room.reclaimOpen).filter(k => room.reclaimOpen[k]).map(Number) };
  }

  if (data.action === 'join') {
    const req = Number.isInteger(data.reclaimSeat) ? data.reclaimSeat : null;
    if (req !== null && room.reclaimOpen[req]) {
      for (const [k, m] of Object.entries(room.members)) if (m.seat === req) delete room.members[k];
      const key = AUX.newKey;
      room.members[AUX.newKeyHash] = { seat: req };
      delete room.reclaimOpen[req];
      return { code, key, seat: req, group: groupOf(req), role: req % 3 };
    }
    const used = new Set(Object.values(room.members).map(m => m.seat));
    if (used.size >= maxSeats) fail(`${maxSeats}명이 모두 입장했어요. 끊긴 학생이라면 선생님께 재입장 허용을 요청하세요.`);
    if (!['lobby', 'first', 'council'].includes(room.phase)) fail('이미 후반 단계가 진행 중이에요. 선생님께 재입장 허용을 요청하세요.');
    let seat = 0;
    if (Number.isInteger(data.seat)) {
      if (data.seat < 0 || data.seat >= maxSeats) fail('없는 자리예요.');
      if (used.has(data.seat)) fail('이미 다른 친구가 고른 자리예요. 다른 자리를 골라 주세요.');
      seat = data.seat;
    } else {
      while (used.has(seat) && seat < maxSeats) seat++;
    }
    const key = AUX.newKey;
    room.members[AUX.newKeyHash] = { seat };
    return { code, key, seat, group: groupOf(seat), role: seat % 3 };
  }

  if (data.action === 'reclaimable') {
    return { openSeats: Object.keys(room.reclaimOpen).filter(s => room.reclaimOpen[s]).map(Number) };
  }

  const teacher = AUX.keyHash === room.keyHash;
  const member = room.members[AUX.keyHash];
  if (!teacher && !member) fail('입장 정보가 만료되었거나 방이 초기화되었어요.');
  const group = member ? groupOf(member.seat) : null;

  if (data.action === 'photos') {
    const out = [];
    for (const [k, l] of Object.entries(AUX.photos)) for (const p of l) out.push({ seat: +k, group: groupOf(+k), role: +k % 3, spot: p.spot, tag: p.tag, ok: p.ok, what: p.what, data: p.data });
    return { photos: out };
  }
  // ── 교사 ──
  if (teacher) {
    if (data.action === 'next') {
      const idx = PHASE_IDS.indexOf(room.phase);
      const force = data.force === true;
      if (room.phase === 'lobby' && Object.keys(room.members).length === 0 && !force) {
        fail('아직 입장한 학생이 없어요. 미리보기라면 강제 진행을 눌러 주세요.', { canForce: true });
      }
      if (room.phase === 'council') {
        deriveVotePlans(room);
        const missing = [...Array(room.groups).keys()].filter(g => !room.plans[g]);
        const active = new Set(Object.values(room.members).map(m => groupOf(m.seat)));
        const missingActive = missing.filter(g => active.has(g));
        if (!force && missingActive.length) {
          fail(`${missingActive.map(g => `${g + 1}모둠`).join(', ')} 투표가 아직 없어요. 투표하거나 교사 대리 입력 후 진행하세요. (강제 진행 가능)`, { canForce: true, missingGroups: missingActive });
        }
        room.frozen = {};
        for (let g = 0; g < room.groups; g++) if (room.plans[g]) room.frozen[g] = structuredClone(room.plans[g]);
        room.replayMap = computeReplayMap(room);
      }
      room.phase = PHASE_IDS[Math.min(idx + 1, PHASE_IDS.length - 1)];
    }
    if (data.action === 'announce') { // 전체 공지
      const t = sanitizeText(data.text, 120);
      room.announce = t ? { text: t, id: Date.now() } : null;
    }
    if (data.action === 'pause') room.paused = !!data.on; // 게임 일시정지·재개
    if (data.action === 'phaseTimes') {
      const t = data.times || {};
      room.phaseMin = Object.fromEntries(PHASE_IDS.filter(id => Number(t[id]) > 0).map(id => [id, Math.max(1, Math.min(40, Math.round(Number(t[id]))))]));
    }
    if (data.action === 'resetRoom') { // 다음 학급용: 이 수업방 기록만 비워요(방 코드·교사 키·모둠 수·시간 설정은 유지)
      if (data.confirm !== room.code) fail('확인을 위해 방 코드를 정확히 입력해 주세요.');
      const keep = { code: room.code, keyHash: room.keyHash, groups: room.groups, createdAt: room.createdAt, phaseMin: room.phaseMin || null, req: room.req || null };
      for (const k of Object.keys(room)) delete room[k];
      Object.assign(room, keep, { phase: 'lobby', resetAt: Date.now() });
      normalizeRoom(room);
    }
    if (data.action === 'timer') { // 교사: 토의 시간 (0이면 끄기)
      const min = Math.max(0, Math.min(30, Number(data.minutes) || 0));
      room.timer = min ? { endAt: Date.now() + min * 60000, minutes: min, label: sanitizeText(data.label, 40) || '모둠 토의' } : null;
    }
    if (data.action === 'setReq') { // 교사: 필수 미션 수량 정하기
      const n = (v, lo, hi, d) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? Math.round(+v) : d));
      const q = data.req || {};
      room.req = { photos: n(q.photos, 0, 3, 2), laws: n(q.laws, 0, 6, 1), cases: n(q.cases, 0, 3, 1), proposal: q.proposal !== false };
    }
    if (data.action === 'prev') {
      const idx = PHASE_IDS.indexOf(room.phase);
      room.phase = PHASE_IDS[Math.max(0, idx - 1)];
    }
    if (data.action === 'moveSeat') {
      const from = Number(data.from), to = Number(data.to);
      if (!Number.isInteger(from) || !Number.isInteger(to) || to < 0 || to >= maxSeats || from === to) fail('옮길 자리를 확인해 주세요.');
      const mover = Object.values(room.members).find(m => m.seat === from);
      if (!mover) fail('그 자리에 학생이 없어요.');
      const other = Object.values(room.members).find(m => m.seat === to);
      const stores = [room.results.first, room.results.replay, room.cards, room.votes, room.classVotes, room.progress, room.slogans, room.steps];
      AUX.swapSeats = [from, to];
      for (const st of stores) { const a = st[from], b = st[to]; delete st[from]; delete st[to]; if (a !== undefined) st[to] = a; if (b !== undefined) st[from] = b; }
      mover.seat = to;
      if (other) other.seat = from;
      delete room.reclaimOpen[from]; delete room.reclaimOpen[to];
    }
    if (data.action === 'toggleReclaim') {
      const s = Number(data.seat);
      if (Number.isInteger(s) && s >= 0 && s < maxSeats) room.reclaimOpen[s] = !room.reclaimOpen[s];
    }
    if (data.action === 'proxyPlan') {
      const g = Number(data.group);
      if (!Number.isInteger(g) || g < 0 || g >= room.groups) fail('모둠 번호를 확인해 주세요.');
      const { choices, reason } = validatePlan(data);
      const entry = { choices, reason, byTeacher: true, updatedAt: Date.now() };
      if (room.phase === 'final') room.finalPlans[g] = entry; else room.plans[g] = entry;
    }
    if (data.action === 'pilot') {
      const choices = Array.isArray(data.choices) ? data.choices.filter(c => POLICY_IDS.includes(c)).slice(0, 2) : [];
      room.pilotDecision = { choices, note: sanitizeText(data.note, 240), updatedAt: Date.now() };
    }
    if (data.action === 'question') {
      const qs = QUESTIONS[room.phase] || [];
      if (qs.length) room.qIdx[room.phase] = (((room.qIdx[room.phase] || 0) + (Number(data.delta) || 1)) % qs.length + qs.length) % qs.length;
    }
    if (data.action === 'pilotFromVotes') {
      const t = tally(room.classVotes);
      const total = Object.values(t).reduce((a, b) => a + b, 0);
      if (!total) fail('아직 학급 투표가 없어요.');
      room.pilotDecision = { choices: topTwo(t), note: '학급 회의장 투표 결과', tally: t, updatedAt: Date.now() };
    }
  }

  // ── 학생 ──
  if (member) {
    if (data.action === 'vote') {
      const list = Array.isArray(data.choices) ? [...new Set(data.choices.filter(c => POLICY_IDS.includes(c)))].slice(0, 2) : [];
      if (room.phase === 'council') room.votes[member.seat] = list;
      else if (room.phase === 'final') room.classVotes[member.seat] = list;
      else fail('회의장이 열린 단계에서만 투표할 수 있어요.');
    }
    if (data.action === 'reason') {
      if (room.phase !== 'council') fail('주민회의 단계에서만 근거를 적을 수 있어요.');
      const t = sanitizeText(data.text, 200);
      if (!t) fail('근거를 한 문장으로 적어 주세요.');
      room.groupReason[group] = t;
    }
    if (data.action === 'plan') {
      if (!['council', 'final'].includes(room.phase)) fail('주민회의 단계에서만 개선안을 제출할 수 있어요.');
      const { choices, reason } = validatePlan(data);
      const entry = { choices, reason, byRole: member.seat % 3, updatedAt: Date.now() };
      if (room.phase === 'council') room.plans[group] = entry; else room.finalPlans[group] = entry;
    }
    if (data.action === 'result') {
      const round = data.round;
      if (!['first', 'replay'].includes(round) || round !== room.phase) fail('현재 플레이 단계에서만 이동 기록을 제출할 수 있어요.');
      const headline = sanitizeText(data.headline, 240);
      if (!headline) fail('이동 결과가 비어 있어요.');
      const rec = {
        arrived: data.arrived === true, status: sanitizeText(data.status, 32), headline,
        resource: sanitizeText(data.resource, 120), barrierPlace: sanitizeText(data.barrierPlace, 120),
        reason: sanitizeText(data.reason, 240), note: sanitizeText(data.note, 240),
        barriers: (Array.isArray(data.barriers) ? data.barriers : []).slice(0, 8).map(b => ({ place: sanitizeText(b.place, 40), text: sanitizeText(b.text, 120) })),
        emotion: sanitizeText(data.emotion, 12), endClock: sanitizeText(data.endClock, 8),
        submittedAt: Date.now()
      };
      if (round === 'replay') {
        const changedOne = sanitizeText(data.changedOne, 180);
        const remainingBarrier = sanitizeText(data.remainingBarrier, 180);
        if (!changedOne || !remainingBarrier) fail('‘달라진 점 하나’와 ‘아직 남은 장벽 하나’를 모두 적어 주세요.');
        rec.changedOne = changedOne;
        rec.remainingBarrier = remainingBarrier;
        rec.bestPolicy = POLICY_IDS.includes(data.bestPolicy) ? data.bestPolicy : '';
        rec.morePolicy = sanitizeText(data.morePolicy, 180);
        rec.targetGroup = room.replayMap[group] ?? ((group + 1) % room.groups);
        const slogan = sanitizeText(data.slogan, 80);
        if (slogan) { rec.slogan = slogan; room.slogans[member.seat] = slogan; }
      }
      room.results[round][member.seat] = rec;
    }
    if (data.action === 'progress') {
      const nb = data.nb || {};
      const pick = (obj, ids) => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => ids.includes(k)).map(([k, v]) => [k, !!v]));
      room.progress[member.seat] = {
        laws: pick(nb.laws, LAW_IDS), res: pick(nb.res, RES_IDS), cases: pick(nb.cases, CASE_IDS),
        tags: pick(nb.tags, ['stairs', 'road', 'nosign', 'timetable', 'hall', 'lane', 'farstop']),
        talks: Math.min(50, Number(nb.talks) || 0), story: sanitizeText(nb.story, 40), zq: pick(nb.zq, ZQ_IDS), at: Date.now()
      };
    }
    if (data.action === 'extra') {
      if (room.phase !== 'council') fail('④ 계획 세우기 단계에서 고를 수 있어요.');
      if (Array.isArray(data.laws)) room.groupLaws[group] = [...new Set(data.laws.filter(l => LAW_IDS.includes(l)))].slice(0, 2);
      if (Array.isArray(data.owners)) room.groupOwners[group] = [...new Set(data.owners.filter(o => OWNERS.includes(o)))].slice(0, 2);
    }
    if (data.action === 'proposal') {
      // 주민회의 근거 답변 + 건강권 제안서 (실제 기관으로 보내지 않고 이 수업방에만 저장)
      const t = (v, n) => sanitizeText(v, n);
      const pr = data.proposal || {}, an = data.answer || {};
      const entry = {
        answer: { evidence: (Array.isArray(an.evidence) ? an.evidence : []).slice(0, 6).map(e => t(e, 80)).filter(Boolean), s1: t(an.s1, 160), s2: t(an.s2, 160), s3: t(an.s3, 160) },
        proposal: Object.fromEntries(['problem', 'who', 'cause', 'evidence', 'law', 'solution', 'actor', 'change'].map(k => [k, t(pr[k], 240)])),
        role: member.seat % 3, at: Date.now()
      };
      if (!entry.answer.s1 && !entry.proposal.solution) fail('근거 답변이나 해결 방법을 한 가지 이상 적어 주세요.');
      room.proposals[member.seat] = entry;
    }
    if (data.action === 'steps') {
      room.steps[member.seat] = { done: true, mistakes: Math.min(99, Number(data.mistakes) || 0), at: Date.now() };
    }
    if (data.action === 'card') {
      if (room.phase !== 'school') fail('우리 학교 건강권 제안 단계에서 제출할 수 있어요.');
      const resource = sanitizeText(data.resource, 160);
      const verify = sanitizeText(data.verify, 200);
      const proposal = sanitizeText(data.proposal, 220);
      const define = sanitizeText(data.define, 200);
      if (!define || !resource || !verify || !proposal) fail('네 가지 질문을 모두 짧게 적어 주세요.');
      room.cards[member.seat] = { define, resource, verify, proposal, submittedAt: Date.now() };
    }
  }

  return view(room, member, teacher);
}
export function roomView(room, keyHash, aux) {
  AUX = { seen: {}, pos: {}, photos: {}, ...aux };
  normalizeRoom(room);
  const teacher = keyHash === room.keyHash;
  const member = room.members[keyHash];
  if (!teacher && !member) fail('입장 정보가 만료되었거나 방이 초기화되었어요.');
  return view(room, member, teacher);
}
export function seatOf(room, keyHash) { return room.members?.[keyHash]?.seat ?? null; }
export { sanitizeText, TAG_IDS };
