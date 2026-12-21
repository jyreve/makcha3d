// 엔딩이 실제 판정(autoRun)과 일치하는지, 조합마다 결과가 다른지 점검
import { computeEnding } from '../ending.js';
import * as R from '../rules.js';
const P = ['late', 'stop', 'hall', 'shade'];
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ❌', m); } };
const seen = new Set();
for (let m = 0; m < 16; m++) {
  const picks = P.filter((_, i) => m & (1 << i));
  const E = computeEnding(picks);
  const raw = [0, 1, 2].map(i => R.autoRun(i, picks));
  E.rows.forEach((r, i) => ok(JSON.stringify(r.after.map(g => g.ok)) === JSON.stringify(raw[i].goals.map(g => g.ok)), `${picks.join('+') || '기본'} ${r.name} 판정 일치`));
  ok(E.busSolved === (raw[0].goals.every(g => g.ok) || raw[2].goals[1].ok), `${picks.join('+') || '기본'} 버스 해결 여부 일치`);
  if (!E.busSolved) ok(E.stats[0][2] === '0건', '버스 미해결이면 탑승 0건');
  if (!picks.length) ok(E.key === 'E', '정책 없으면 바뀌지 않은 마을');
  ok(E.solvedTxt.length + E.leftTxt.length === 6, '해결/남은 문제 6개 목표 모두 표시');
  seen.add(E.key + ':' + E.rows.map(r => r.after.map(g => +g.ok).join('')).join('|'));
  console.log(`  ${(picks.join('+') || '기본').padEnd(22)} ${E.key} ${E.title} · 버스 ${E.busSolved ? '해결' : '미해결'}`);
}
ok(seen.size >= 6, `조합마다 결과가 다양함(${seen.size}가지)`);
console.log(`통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
