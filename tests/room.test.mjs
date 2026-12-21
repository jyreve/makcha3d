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
console.log(`통과 ${pass} · 실패 ${failN}`);
process.exit(failN ? 1 : 0);
