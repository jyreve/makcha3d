// 6단계 엔딩 · 한 달 후 · 학습 결과 리포트
// 엔딩은 rules.autoRun(실제 판정 규칙으로 주민이 걸어 본 결과)에서 만들어서, 화면 결과가 게임 판정과 항상 같아요.
import * as R from './rules.js';
import { POLICIES, ROLES, NOTICE_BANNER } from './gameData.js';
import { LAWS, TAGS, RESOURCES, CASES, CASE_IDS } from './content.js';
import { printProposal } from './proposal.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NAMES = ['소라', '옥순 할머니', '준호'];
const GOAL_TXT = [
  ['상담을 끝까지 받았어요', '상담을 끝까지 받지 못했어요', '버스를 타고 집에 갔어요', '집에 갈 버스를 타지 못했어요'],
  ['시원한 쉼터에 도착했어요', '쉼터까지 가지 못했어요', '더위에 쓰러지지 않았어요', '더위로 몸이 위험해졌어요'],
  ['정류장까지 갈 수 있었어요', '정류장까지 가는 길이 막혔어요', '버스로 보건지소에 갔어요', '보건지소에 갈 버스를 타지 못했어요']
];
const ENDINGS = {
  A: { title: '시간이 달라진 마을', img: 'b', desc: '막차 시간이 늦춰져 소라는 상담을 끝까지 받고도 집에 갈 수 있게 되었어요. 하지만 다른 주민들의 어려움은 아직 남아 있어요.' },
  B: { title: '누구나 걸을 수 있는 마을', img: 'month_bad', desc: '준호가 계단 없이 정류장까지 갈 수 있게 되었어요. 하지만 폭염과 시간 장벽은 여전히 남아 있어요.' },
  C: { title: '더위를 피할 수 있는 마을', img: 'c', desc: '옥순 할머니가 더위를 피할 수 있게 되었어요. 하지만 버스와 길의 문제는 여전히 남아 있어요.' },
  D: { title: '함께 고민하는 마을', img: 'd', desc: '여러 주민의 어려움이 나아졌어요. 그래도 아직 남은 어려움이 있고, 더 많은 관심과 정책이 필요해요.' },
  E: { title: '아직 바뀌지 않은 마을', img: 'c', desc: '이번 선택으로는 주민들의 어려움이 크게 달라지지 않았어요. 어떤 장벽이 가장 컸는지 다시 살펴볼까요?' }
};

const cache = new Map();
export function computeEnding(picks = []) {
  const key = [...picks].sort().join('+');
  if (cache.has(key)) return cache.get(key);
  const before = [0, 1, 2].map(i => R.autoRun(i, []));
  const after = [0, 1, 2].map(i => R.autoRun(i, picks));
  const okAll = r => r.goals.every(g => g.ok);
  const improved = after.map((a, i) => a.goals.filter(g => g.ok).length > before[i].goals.filter(g => g.ok).length);
  const solved = after.map(okAll);
  let k;
  if (!picks.length || !improved.some(Boolean)) k = 'E';
  else if (solved.filter(Boolean).length >= 2) k = 'D';
  else if (solved[0] && picks.includes('late')) k = 'A';
  else if (solved[2] && picks.includes('stop')) k = 'B';
  else if (improved[1]) k = 'C';
  else k = solved[0] ? 'A' : solved[2] ? 'B' : 'D';
  if (k === 'D' && solved.every(Boolean)) ENDINGS.D.img = 'a'; else ENDINGS.D.img = 'd';
  const rows = after.map((a, i) => ({ role: i, name: NAMES[i], before: before[i].goals, after: a.goals, improved: improved[i], solved: solved[i] }));
  const solvedTxt = [], leftTxt = [];
  rows.forEach(r => r.after.forEach((g, j) => {
    const t = GOAL_TXT[r.role][j * 2 + (g.ok ? 0 : 1)];
    (g.ok ? solvedTxt : leftTxt).push(`${r.name}: ${t}`);
  }));
  const soraBoth = solved[0], junhoBus = after[2].goals[1].ok;
  const busSolved = soraBoth || junhoBus;
  // 한 달 후 (가상 시뮬레이션 수치)
  const riders = busSolved ? (soraBoth ? 18 : 0) + (junhoBus ? 9 : 0) + (picks.includes('late') ? 12 : 0) + (picks.includes('stop') ? 8 : 0) : 0;
  const stats = [
    ['🚌 마을버스 이용(월간 탑승, 가상)', '0건', `${riders}건`, riders > 0],
    ['💬 상담 후 귀가', '불가능', soraBoth ? '가능' : '불가능', soraBoth],
    ['🏥 보건지소 가기', '어려움', junhoBus ? '개선' : '어려움', junhoBus],
    ['🧊 폭염 속 쉼터 이용', '어려움', after[1].goals[0].ok ? '가능' : after[1].goals[1].ok ? '길은 덜 위험(쉼터는 멀어요)' : '어려움', after[1].goals[0].ok]
  ];
  const out = { key: k, ...ENDINGS[k], rows, solvedTxt, leftTxt, busSolved, stats, picks: [...picks] };
  cache.set(key, out);
  return out;
}

// ───────── 엔딩 화면 (모달 위 전체 화면) ─────────
export function playEnding({ picks, A, sfx, warmMusic, onReport, onClose, nb, saveNb }) {
  const E = computeEnding(picks);
  const img = k => k.includes('/') ? A.url(`${k}.png`) : A.url(`endings/${k}.png`);
  // 그림도 실제 결과와 맞춰요 (예: 준호가 버스를 못 탔으면 경사로 탑승 그림을 쓰지 않음)
  const allOk = E.rows.every(r => r.solved), junhoOk = E.rows[2].solved, oksunOk = E.rows[1].solved;
  const monthImg = E.busSolved ? (junhoOk ? 'month' : 'scenes/stop') : (oksunOk ? 'c' : 'month_bad');
  const linesImg = allOk ? 'a' : E.busSolved ? 'scenes/stop' : 'c';
  const root = document.createElement('div');
  root.id = 'ending';
  document.body.appendChild(root);
  const close = () => { warmMusic(false); root.remove(); onClose && onClose(); };
  const bg = k => img(k) ? `style="background-image:url('${img(k)}')"` : '';
  const polTxt = picks.length ? picks.map(p => POLICIES[p].short).join(' + ') : '바꾼 조건 없음';

  const step1 = () => {
    sfx('chime');
    root.innerHTML = `<div class="end-bg" ${bg(E.img)}></div><div class="end-card">
      <div class="end-kicker">🏁 엔딩 · ${esc(polTxt)}</div>
      <h1>${esc(E.title)}</h1><p class="end-desc">${esc(E.desc)}</p>
      <div class="end-rows">${E.rows.map(r => `<div class="er"><b>${esc(r.name)}</b>${r.after.map((g, j) => `<span class="${g.ok ? 'ok' : 'no'}">${g.ok ? '✅' : '❌'} ${esc(GOAL_TXT[r.role][j * 2 + (g.ok ? 0 : 1)])}${g.ok && !r.before[j].ok ? ' <em>NEW</em>' : ''}</span>`).join('')}</div>`).join('')}</div>
      <div class="end-two"><div><h3>✅ 해결된 문제</h3><ul>${E.solvedTxt.map(t => `<li>${esc(t)}</li>`).join('') || '<li>아직 없어요</li>'}</ul></div>
      <div><h3>🚧 남은 문제</h3><ul>${E.leftTxt.map(t => `<li>${esc(t)}</li>`).join('') || '<li>이번에는 보이지 않았어요 — 그래도 놓친 사람은 없을까요?</li>'}</ul></div></div>
      <p class="end-note">※ 어느 엔딩도 ‘정답’은 아니에요. 주민이 이 마을 조건에서 최선을 다해 걸었을 때의 결과(가상 시뮬레이션)예요.</p>
      <label class="f">💡 남은 문제를 위해 내가 더 해 보고 싶은 방법</label><input class="field" id="endIdea" maxlength="160" value="${esc(nb?.endingIdea || '')}" placeholder="예: 정류장에 그늘막과 물을 함께 두기">
      <p class="row-sm"><button class="btn primary" id="e1n">⏳ 한 달 후 보기</button><button class="btn ghost" id="eX">닫기</button></p></div>`;
    const saveIdea = () => { if (nb) { nb.endingIdea = root.querySelector('#endIdea').value.trim(); saveNb && saveNb(); } };
    root.querySelector('#e1n').onclick = () => { saveIdea(); step2(); };
    root.querySelector('#eX').onclick = () => { saveIdea(); close(); };
  };
  const step2 = () => {
    root.innerHTML = `<div class="end-dark"><p class="fade">⏳ 한 달 후…</p></div>`;
    setTimeout(step3, 1800);
  };
  const step3 = () => {
    const [a, b] = NOTICE_BANNER.body.split('. ');
    root.innerHTML = `<div class="end-bg" ${bg(monthImg)}></div><div class="end-card month">
      <div class="end-kicker">⏳ 한 달 후 · 그 정류장</div>
      <div class="notice-stack"><div class="paper old ${E.busSolved ? 'void' : ''}"><h3>📢 운행 중단 예정 공고</h3><p>${esc(a)}.</p><p>${esc(b)}</p></div>
      ${E.busSolved ? '<div class="paper new"><h3>📢 운행 중단 계획 철회</h3><p>주민 의견을 반영하여</p><p>마을버스 운행을 계속합니다.</p></div>' : ''}</div>
      <table class="mstats"><tr><th></th><th>개선 전</th><th>개선 후</th></tr>${E.stats.map(([t, x, y, good]) => `<tr><td>${t}</td><td>${esc(x)}</td><td class="${good ? 'good' : ''}">${esc(y)}</td></tr>`).join('')}</table>
      <p class="end-note">※ 위 숫자는 수업을 위한 <b>가상 시뮬레이션 결과</b>예요. 실제 통계가 아니에요.</p>
      <p class="row-sm"><button class="btn primary" id="e3n">계속 ▶</button></p></div>`;
    sfx(E.busSolved ? 'joy' : 'sad');
    root.querySelector('#e3n').onclick = step4;
  };
  const step4 = () => {
    const lines = E.busSolved
      ? ['마을에는 버스가 있었습니다.', '하지만 모두가 탈 수 있는 버스는 아니었습니다.', '여러분이 바꾼 것은 버스 시간이었습니다.', '그리고 누군가의 건강한 삶이었습니다.']
      : ['마을에는 버스가 있었습니다.', '하지만 모두가 탈 수 있는 버스는 아니었습니다.', '이번 선택만으로는 버스를 지키기 어려웠습니다.', '이 이야기는 아직 끝나지 않았습니다. 무엇을 더 바꿀 수 있을까요?'];
    if (E.busSolved && !picks.includes('late')) lines[2] = `여러분이 바꾼 것은 ${polTxt}였습니다.`;
    root.innerHTML = `<div class="end-bg dim" ${bg(linesImg)}></div><div class="end-lines">${lines.map((l, i) => `<p style="animation-delay:${0.4 + i * 2.2}s">“${esc(l)}”</p>`).join('')}</div>
      <button class="btn ghost end-skip" id="e4s">건너뛰기 ⏭</button>`;
    warmMusic(E.busSolved);
    const t = setTimeout(step5, 0.4e3 + lines.length * 2200 + 1500);
    root.querySelector('#e4s').onclick = () => { clearTimeout(t); step5(); };
  };
  const step5 = () => {
    root.innerHTML = `<div class="end-bg dim" ${bg('d')}></div><div class="end-final"><p>“우리 학교와 우리 지역에도<br>이용할 수 없는 건강자원이 있지는 않을까요?”</p>
      <p class="row-sm"><button class="btn gold" id="e5r">📄 학습 결과 리포트</button><button class="btn primary" id="e5x">마치기</button></p></div>`;
    root.querySelector('#e5r').onclick = () => { close(); onReport && onReport(E); };
    root.querySelector('#e5x').onclick = close;
  };
  step1();
}

// ───────── 6-3 학습 결과 리포트 (순위·점수 없음) ─────────
export function reportHTML({ roleIdx, outcome, nb, picks, reason, ending }) {
  const L = (arr, empty = '없음') => arr.length ? `<ul>${arr.map(x => `<li>${x}</li>`).join('')}</ul>` : `<p class="muted">${empty}</p>`;
  const goals = (outcome?.goals || []).map(g => `${g.ok ? '✅' : g.part ? '🔸' : '❌'} ${esc(g.text)}`);
  const barriers = (outcome?.barriers || []).map(b => `${TAGS[b.tag]?.emoji || '🚧'} <b>${esc(b.place)}</b> ${esc(b.text)}`);
  const photos = (nb.photos || []).map(p => `📸 ${esc(p.what)} — ${esc(TAGS[p.tag]?.label || '')} ${p.ok ? '' : '(장벽 종류 다시 생각해 보기)'}`);
  const res = RESOURCES.filter(r => r.id in (nb.res || {})).map(r => `${r.kind === 'human' ? '🧑‍⚕️' : '🏥'} ${esc(r.name)}`);
  const laws = LAWS.filter(l => l.id in (nb.laws || {})).map(l => `📜 ${esc(l.src)} <small>(${esc(l.type)})</small>`);
  const cases = CASE_IDS.filter(id => id in (nb.cases || {})).map(id => `${nb.cases[id] ? '✅' : '🔁'} ${esc(CASES[id].title)}`);
  const pr = nb.proposal?.proposal || {};
  const cmp = ending ? ending.rows.map(r => `<b>${esc(r.name)}</b>: ${r.before.map(g => g.ok ? '✅' : '❌').join('')} → ${r.after.map(g => g.ok ? '✅' : '❌').join('')}${r.improved ? ' (나아짐)' : ''}`) : [];
  const talked = Object.keys(nb.talked || {}).length;
  const process = [
    ['🔍 문제 발견', barriers.length || photos.length ? `장벽 ${barriers.length}가지를 겪고, 증거 사진 ${photos.length}장으로 기록했어요.` : '아직 장벽 기록이 없어요. 마을을 다시 걸어 보며 찾아봐요.'],
    ['📜 근거 활용', laws.length ? `${laws.length}개의 건강권 근거를 찾았어요${nb.proposal?.answer?.s3 ? ` · 회의 근거: “${esc(nb.proposal.answer.s3)}”` : ''}.` : '건강권 근거를 아직 찾지 못했어요.'],
    ['🛠️ 해결 과정', picks.length ? `${esc(picks.map(p => POLICIES[p].short).join(' + '))}을(를) 골라 마을을 바꿔 보았어요.` : '아직 마을 조건을 바꿔 보지 않았어요.'],
    ['🤝 협력', `마을 사람 ${talked}명과 이야기를 나누었어요${reason ? ` · 모둠 결정 이유: “${esc(reason)}”` : ''}.`],
    ['💡 개선 방안 제시', pr.solution ? `“${esc(pr.solution)}”을(를) ${esc(pr.actor || '관련 기관')}에 제안했어요.` : nb.endingIdea ? `“${esc(nb.endingIdea)}”를 더 해 보고 싶어요.` : '제안서를 써 보면 내 생각이 더 분명해져요.']
  ];
  return `<div class="prop-doc report">
    <h1>📄 건강권 탐정단 학습 결과 리포트</h1>
    <p class="meta">${new Date().toLocaleDateString('ko-KR')} · 점수나 순위가 아니라, 내가 탐구한 과정을 돌아보는 기록이에요.</p>
    <h2>🧭 나의 탐구 과정</h2><table>${process.map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join('')}</table>
    <h2>👤 체험한 주민: ${esc(ROLES[roleIdx]?.name || '')}</h2>${L(goals, '아직 주민 이야기를 끝내지 않았어요')}
    <h2>🚧 발견한 건강권 장벽</h2>${L(barriers)}
    <h2>📸 수집한 증거</h2>${L(photos)}
    <h2>📒 발견한 건강자원</h2>${L(res)}
    <h2>📜 수집한 건강권 근거</h2>${L(laws)}
    <h2>⚖️ 해결한 침해 사례</h2>${L(cases)}
    <h2>🏘️ 선택한 정책과 이유</h2><p>${picks.length ? esc(picks.map(p => POLICIES[p].label).join(', ')) : '선택한 정책 없음'}</p>${reason ? `<p>이유: “${esc(reason)}”</p>` : ''}
    <h2>🔄 마을 개선 전후 비교 <small>(가상 시뮬레이션)</small></h2>${L(cmp, '정책을 고르면 비교가 나타나요')}
    <h2>🚧 여전히 남아 있는 문제</h2>${L((ending?.leftTxt || []).map(esc), ending ? '보이는 문제는 없었어요 — 놓친 사람은 없을까요?' : '엔딩을 보면 정리돼요')}
    <h2>📝 건강권 옹호 제안서</h2>${nb.proposal?.saved ? `<table>${[['문제', pr.problem], ['어려운 사람', pr.who], ['해결 방법', pr.solution], ['실행 기관', pr.actor], ['기대 변화', pr.change]].map(([a, b]) => `<tr><th>${a}</th><td>${esc(b) || '-'}</td></tr>`).join('')}</table>` : '<p class="muted">아직 제안서를 쓰지 않았어요.</p>'}
  </div>`;
}
export function openReport(ctx) {
  const html = reportHTML(ctx);
  ctx.openModal(`${html}<p class="row-sm"><button class="btn primary" id="rpP">🖨️ 인쇄·PDF로 저장</button><button class="btn ghost" id="rpX">닫기</button></p>`, m => {
    m.querySelector('#rpX').onclick = ctx.closeModal;
    m.querySelector('#rpP').onclick = () => printProposal(html);
  });
}
