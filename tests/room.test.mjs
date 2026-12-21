// 수업방 로직 점검: 제안서 저장·필수 미션 설정·다른 학생/방에 영향 없음
import * as L from '../roomLogic.js';
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) pass++; else { failN++; console.log('❌', m); } };
const room = L.normalizeRoom(L.newRoom('T1', 'TEACH', 2));
const other = L.normalizeRoom(L.newRoom('T2', 'TEACH2', 2));
const j1 = L.applyAction(room, { action: 'join', seat: 0 }, { newKey: 'k1', newKeyHash: 'h1' });
const j2 = L.applyAction(room, { action: 'join', seat: 4 }, { newKey: 'k2', newKeyHash: 'h2' });
ok(j1.seat === 0 && j2.seat === 4, '입장');
// 제안서
const v = L.applyAction(room, { action: 'proposal', proposal: { problem: '막차가 이르다', solution: '막차 늦추기', evil: 'x' }, answer: { evidence: ['사진1', '<b>x</b>'], s1: '상담보다 막차가 먼저 떠나기', s2: '막차 20분 늦추기', s3: '헌법 제34조' } }, { keyHash: 'h1' });
ok(room.proposals[0]?.proposal.problem === '막차가 이르다', '제안서 저장');
ok(!('evil' in room.proposals[0].proposal), '정해진 칸만 저장');
ok(v.myProposal?.answer?.s2 === '막차 20분 늦추기', '학생 화면에 내 제안서');
ok(!room.proposals[4], '다른 학생 자리에 영향 없음');
ok(!other.proposals || Object.keys(other.proposals).length === 0, '다른 수업방에 영향 없음');
let threw = false;
try { L.applyAction(room, { action: 'proposal', proposal: {}, answer: {} }, { keyHash: 'h2' }); } catch { threw = true; }
ok(threw, '빈 제안서는 거절');
// 교사 화면
const tv = L.applyAction(room, { action: 'setReq', req: { photos: 9, laws: -2, cases: 1, proposal: false } }, { keyHash: 'TEACH' });
ok(tv.teacher && tv.proposals?.[0], '교사 화면에 제안서');
ok(room.req.photos === 3 && room.req.laws === 0 && room.req.proposal === false, '필수 미션 범위 제한');
const sv = L.roomView(room, 'h2', {});
ok(sv.req?.photos === 3, '학생에게 필수 미션 설정 전달');
threw = false;
try { L.applyAction(room, { action: 'setReq', req: {} }, { keyHash: 'h1' }); } catch { threw = true; }
ok(room.req.photos === 3, '학생은 필수 미션 설정 불가');
// 다른 모둠 마을 배정
const mk = (G, subs) => { const r = L.normalizeRoom(L.newRoom('M' + G, 'T', G)); for (const g of subs) r.plans[g] = { choices: ['late', 'hall'], reason: 'x' }; r.phase = 'council'; L.applyAction(r, { action: 'next', force: true }, { keyHash: 'T' }); return r.replayMap; };
for (const G of [2, 3, 4, 5, 6, 7, 8, 9, 10]) {
  const all = [...Array(G).keys()];
  const m = mk(G, all);
  ok(all.every(g => m[g] !== g), `${G}모둠 전원 제출: 자기 모둠 배정 없음`);
  ok(new Set(Object.values(m)).size === G, `${G}모둠 전원 제출: 모두 한 번씩 평가`);
  if (G >= 3) {
    const part = all.filter(g => g % 2 === 0 || g === 1);
    const m2 = mk(G, part);
    ok(all.every(g => m2[g] !== g), `${G}모둠 일부 제출: 자기 모둠 배정 없음`);
    ok(Object.values(m2).every(t => part.includes(t)), `${G}모둠 일부 제출: 제출한 모둠만 평가 대상`);
    const cnt = {}; for (const t of Object.values(m2)) cnt[t] = (cnt[t] || 0) + 1;
    ok(Math.max(...Object.values(cnt)) - Math.min(...part.map(g => cnt[g] || 0)) <= 2, `${G}모둠 일부 제출: 고르게 배정`);
  }
}
// 예산
threw = false;
try { L.applyAction(room, { action: 'plan', choices: ['late', 'stop', 'hall'], reason: 'x' }, { keyHash: 'h1' }); } catch { threw = true; }
ok(threw, '세 가지 이상/예산 초과 거절');
// 토의 타이머
const tv2 = L.applyAction(room, { action: 'timer', minutes: 5 }, { keyHash: 'TEACH' });
ok(tv2.timer && tv2.timer.endAt > Date.now() + 4 * 60000, '토의 타이머 설정');
L.applyAction(room, { action: 'timer', minutes: 0 }, { keyHash: 'TEACH' });
ok(room.timer === null, '토의 타이머 끄기');
// 공지·일시정지·초기화
L.applyAction(room, { action: 'announce', text: '5분 남았어요!' }, { keyHash: 'TEACH' });
ok(L.roomView(room, 'h1', {}).announce?.text === '5분 남았어요!', '전체 공지 전달');
L.applyAction(room, { action: 'pause', on: true }, { keyHash: 'TEACH' });
ok(L.roomView(room, 'h2', {}).paused === true, '일시정지 전달');
threw = false; try { L.applyAction(room, { action: 'pause', on: false }, { keyHash: 'h1' }); } catch { threw = true; }
ok(room.paused === true, '학생은 일시정지 해제 불가');
L.applyAction(room, { action: 'phaseTimes', times: { lobby: 5, first: 99, council: 'x' } }, { keyHash: 'TEACH' });
ok(room.phaseMin.lobby === 5 && room.phaseMin.first === 40 && !('council' in room.phaseMin), '단계 시간 범위 제한');
threw = false; try { L.applyAction(room, { action: 'resetRoom', confirm: 'WRONG' }, { keyHash: 'TEACH' }); } catch { threw = true; }
ok(threw && Object.keys(room.members).length === 2, '방 코드 확인 없으면 초기화 안 됨');
const before2 = JSON.stringify(other);
L.applyAction(room, { action: 'resetRoom', confirm: 'T1' }, { keyHash: 'TEACH' });
ok(Object.keys(room.members).length === 0 && Object.keys(room.proposals).length === 0 && room.phase === 'lobby', '초기화: 학생·기록 비움');
ok(room.code === 'T1' && room.keyHash === 'TEACH' && room.groups === 2 && room.phaseMin.lobby === 5, '초기화: 방 코드·교사 키·설정 유지');
ok(JSON.stringify(other) === before2, '초기화: 다른 수업방 영향 없음');
threw = false; try { L.applyAction(room, { action: 'resetRoom', confirm: 'T1' }, { keyHash: 'h1' }); } catch { threw = true; }
ok(threw, '학생은 초기화 불가');
console.log(`통과 ${pass} · 실패 ${failN}`);
process.exit(failN ? 1 : 0);
