// 막차 게임 시간·판정 자동 점검 (node tests/sim.test.mjs)
import * as R from '../rules.js';
import { POLICY_IDS } from '../gameData.js';
let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const P = R.PLACES;
function sim(role, picks = []) { return new R.PlaySim(role, picks); }
function at(s, place) { const p = P[place]; s.x = p.x; s.z = p.z; s.y = R.heightAt(p.x, p.z); }
function waitUntil(s, min) { while (!s.outcome && s.clock < min) s.advance(0.25); }
const trail = s => s.trail.map(t => t.text).join(' / ');

// 1) 소라: 16:01 도착 → 끝까지 상담 (기본 정책)
{ const s = sim(0); waitUntil(s, 16 * 60 + 1); at(s, 'counsel'); s.advance(0.1);
  ok(s.counsel === 'waiting', '상담 대기 상태'); ok(s.counselOptions().join() === 'full,early', '16:01엔 끝까지/16:12 멈춤 선택지');
  s.counselAction('full');
  ok(s.counsel === 'done', '상담 완료'); ok(Math.abs(s.clock - (16 * 60 + 30)) < 0.3, `16:30까지 진행 (${R.fmt(s.clock)})`);
  ok(s.outcome && s.outcome.status === 'missed', '상담 후 귀가 실패 판정');
  const t = trail(s); console.log('  기록:', t);
  for (const w of ['상담 시작', '상담 중 막차 도착', '막차 출발', '상담 완료', '귀가할 교통수단을 이용하지 못함']) ok(t.includes(w), `기록에 "${w}"`);
  ok(t.indexOf('막차 출발') < t.indexOf('상담 완료'), '시간 순서(막차 출발 → 상담 완료)');
  ok(s.outcome.goals[0].ok && !s.outcome.goals[1].ok, '목표: 상담 ✅ 버스 ❌');
  ok((t.match(/막차 출발/g) || []).length === 1, '막차 출발 기록 1번만');
}
// 2) 16:00 이전 도착 → 16:00 시작 기다림
{ const s = sim(0); waitUntil(s, 15 * 60 + 55); at(s, 'counsel'); s.advance(0.1); s.counselAction('full');
  ok(trail(s).includes('상담 시작 기다림'), '16:00 이전 도착 시 시작 대기'); }
// 3) 16:12 이후 도착 → 16:12 선택지 없음, '지금 멈추기'
{ const s = sim(0); waitUntil(s, 16 * 60 + 14); at(s, 'counsel'); s.advance(0.1);
  ok(!s.counselOptions().includes('early') && s.counselOptions().includes('now'), '16:12 지난 뒤엔 16:12 선택지 숨김');
  s.counselAction('early'); ok(s.counsel === 'waiting', '지난 선택지는 실행 안 됨');
  s.counselAction('now'); ok(s.counsel === 'partial' && s.clock < 16 * 60 + 15, '지금 바로 멈춤'); }
// 4) 16:20 이후 도착
{ const s = sim(0); waitUntil(s, 16 * 60 + 22); at(s, 'counsel'); s.advance(0.1);
  ok(s.counsel === 'waiting', '16:22 도착도 상담 가능'); s.counselAction('full'); ok(s.counsel === 'done' && s.outcome?.status === 'missed', '16:22 도착 → 상담 완료, 귀가 실패'); }
// 5) 16:30 이후 도착
{ const s = sim(0); waitUntil(s, 16 * 60 + 31);
  ok(s.outcome?.status === 'missed' && s.counselOptions().length === 0, '16:30이 지나면 상담 선택지 없음 + 판정'); console.log('  기록(못 감):', trail(s));
  const s2 = sim(0); s2.counsel = 'none'; s2.clock = 16 * 60 + 31; s2.busState = 'coming'; s2.busMin = 17 * 60; at(s2, 'counsel'); s2.advance(0.1);
  ok(s2.counsel === 'missed', '16:30 이후 상담실 도착 → 상담 불가'); }
// 6) 16:12에 멈추고 바로 정류장 → 막차 탑승
{ const s = sim(0); waitUntil(s, 16 * 60 + 2); at(s, 'counsel'); s.advance(0.1); s.counselAction('early');
  ok(s.counsel === 'partial' && Math.abs(s.clock - (16 * 60 + 12)) < 0.3, '16:12에 멈춤'); at(s, s.stopId); waitUntil(s, 16 * 60 + 21);
  ok(s.boarded && s.outcome.status === 'partial', '막차는 탔지만 일부 달성'); }
// 7) 막차 20분 연장: 끝까지 상담 후 탑승 가능
{ const s = sim(0, ['late']); waitUntil(s, 16 * 60 + 1); at(s, 'counsel'); s.advance(0.1); s.counselAction('full');
  ok(!s.outcome, '연장 정책: 16:30에 아직 판정 안 끝남'); at(s, s.stopId); waitUntil(s, 16 * 60 + 41);
  ok(s.boarded && s.outcome.status === 'completed', '연장 정책: 상담+버스 모두 달성'); ok(s.outcome.goals.every(g => g.ok), '목표 모두 ✅'); }
// 8) 막차 도착과 플레이어 도착이 같은 순간
{ const s = sim(2); waitUntil(s, 16 * 60 + 19.9); at(s, s.stopId); s.advance(0.2); ok(s.boarded, '버스 도착 순간 도착 → 탑승'); }
// 9) 시간이 거꾸로 가지 않음 / 상담 중복 실행 안 됨
{ const s = sim(0); waitUntil(s, 16 * 60 + 5); at(s, 'counsel'); s.advance(0.1); const c0 = s.clock; s.counselAction('full'); const c1 = s.clock; s.counselAction('full');
  ok(c1 >= c0 && s.clock === c1, '시간 역행·중복 없음'); }
// 10) 16개 정책 조합 × 3주민: 오류 없이 판정되고 버스 시각·정류장 일치
const combos = [];
for (let m = 0; m < 16; m++) combos.push(POLICY_IDS.filter((_, i) => m & (1 << i)));
for (const picks of combos) for (const role of [0, 1, 2]) {
  const s = sim(role, picks);
  ok(s.busMin === (picks.includes('late') ? 1000 : 980), `버스 시각 ${picks}`);
  ok(s.stopId === (picks.includes('stop') ? 'newstop' : 'stop'), `정류장 ${picks}`);
  waitUntil(s, R.END_OF_DAY ?? 17 * 60 + 1); waitUntil(s, 18 * 60);
  ok(!!s.outcome || s.freeRoam, `${role} ${picks} 판정 종료`);
  // 옥순: 회관 정책이면 회관 도착 즉시 완료
  if (role === 1 && picks.includes('hall')) { const t = sim(1, picks); at(t, 'hall'); t.advance(0.1); ok(t.outcome?.status === 'completed', '회관 쉼터 정책 → 도착 완료'); }
  if (role === 1 && !picks.includes('hall')) { const t = sim(1, picks); at(t, 'hall'); t.advance(0.1); ok(!t.outcome && t.barriers.some(b => b.place === '마을회관'), '회관 닫힘 → 장벽'); }
}
// 11) 준호: 계단 막힘 장벽 1번만
{ const s = sim(2); for (let i = 0; i < 5; i++) s.onStairsBlocked(); ok(s.barriers.filter(b => b.place === '계단길').length === 1, '계단 장벽 1번만'); }
console.log(`\n통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
