// 3-3 주민회의 근거 제출 + 3-4 '우리 마을을 바꾸는 건강권 제안서'
// AI API 없이 학생이 직접 고르고 쓰며, 실제 기관으로 보내지 않아요(이 수업방·이 기기에만 저장).
import { LAWS, TAGS, RESOURCES } from './content.js';
import { POLICIES, POLICY_IDS, ROLES } from './gameData.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CHIEF_Q = {
  sora: { q: '지난달에 막차를 이용한 학생이 한 명도 없는데, 왜 버스 시간을 바꿔야 합니까?', s1: '버스를 이용한 학생이 없었던 이유는' },
  oksun: { q: '회관은 전기료가 많이 나와서 닫아 두었어요. 그렇게까지 열어야 합니까?', s1: '어르신들이 더위를 피하지 못한 이유는' },
  junho: { q: '정류장까지 가는 길은 이미 있는데, 무엇이 더 필요하다는 겁니까?', s1: '준호가 보건지소에 가지 못한 이유는' }
};
const ACTORS = ['군청(교통·복지 담당)', '버스 회사', '보건소·보건지소', '주민센터', '마을회·이장님', '학교'];

// 학생이 지금까지 모은 증거 목록
export function evidenceList(nb, lastOutcome, roleKey) {
  const ev = [];
  for (const p of nb.photos || []) ev.push({ id: 'p:' + p.spot, kind: '📸 사진', text: p.what });
  const talked = Object.keys(nb.talked || {});
  for (const id of talked) { const r = RESOURCES.find(x => x.id === id); if (r) ev.push({ id: 't:' + id, kind: '🗣️ 증언', text: `${r.name}의 이야기` }); }
  const ri = ['sora', 'oksun', 'junho'].indexOf(roleKey);
  if (ri >= 0 && (lastOutcome || nb.story)) ev.push({ id: 'me:' + roleKey, kind: '🗣️ 증언', text: `${ROLES[ri].name}의 이동 기록` });
  for (const b of (lastOutcome?.barriers || [])) ev.push({ id: 'b:' + b.place + b.text, kind: '🚧 장벽', text: `${b.place}: ${b.text}` });
  for (const id of Object.keys(nb.laws || {})) { const l = LAWS.find(x => x.id === id); if (l) ev.push({ id: 'l:' + id, kind: '📜 근거', text: l.src }); }
  const seen = new Set();
  return ev.filter(e => !seen.has(e.id) && seen.add(e.id)).slice(0, 24);
}

export function proposalHTML(pr, ans, roleKey, meta = {}) {
  const row = (t, v) => `<tr><th>${t}</th><td>${esc(v) || '<span style="color:#aaa">(비어 있음)</span>'}</td></tr>`;
  const cq = CHIEF_Q[roleKey] || CHIEF_Q.sora;
  return `<div class="prop-doc">
  <h1>📝 우리 마을을 바꾸는 건강권 제안서</h1>
  <p class="meta">${esc(meta.who || '')} · ${new Date().toLocaleDateString('ko-KR')} · 수업용 기록(실제 기관에 보내지 않았어요)</p>
  <table>${row('우리가 발견한 건강권 문제', pr.problem)}${row('어려움을 겪는 사람', pr.who)}${row('문제를 만든 환경적·사회적 요인', pr.cause)}
  ${row('우리가 모은 증거', pr.evidence)}${row('관련 건강권 근거', pr.law)}${row('우리가 제안하는 해결 방법', pr.solution)}
  ${row('실행할 수 있는 기관·대상', pr.actor)}${row('기대되는 변화', pr.change)}</table>
  ${ans && (ans.s1 || ans.s2 || ans.s3) ? `<h2>🙋 주민회의 답변</h2><p class="q">이장님: “${esc(cq.q)}”</p>
  <p>“${esc(cq.s1)} <u>${esc(ans.s1)}</u> 때문입니다. 따라서 우리 모둠은 <u>${esc(ans.s2)}</u>을(를) 제안합니다. 그 근거는 <u>${esc(ans.s3)}</u>입니다.”</p>
  ${ans.evidence?.length ? `<p class="ev">제출한 증거: ${ans.evidence.map(esc).join(' · ')}</p>` : ''}` : ''}
</div>`;
}
const PRINT_CSS = `body{font-family:"Pretendard","Malgun Gothic",sans-serif;margin:28px;color:#222}h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin-top:22px}
.meta{color:#666;font-size:13px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #ccc;padding:10px;text-align:left;vertical-align:top;font-size:15px}
th{width:30%;background:#fff6e5}.q{background:#f3f6fb;padding:8px 12px;border-radius:8px}.ev{font-size:13px;color:#555}u{text-decoration:none;border-bottom:2px solid #ffb020}`;
export function printProposal(html) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const d = f.contentDocument;
  d.open(); d.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>건강권 제안서</title><style>${PRINT_CSS}</style></head><body>${html}</body></html>`); d.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); }, 300);
}

// 화면: 1단계 이장님 질문에 근거로 답하기 → 2단계 제안서
export function openProposal(ctx) {
  const { S, openModal, closeModal, toast, api, saveNb, roleKey, lastOutcome, onSaved } = ctx;
  const nb = S.nb;
  const saved = nb.proposal || {};
  const ans = { evidence: [], s1: '', s2: '', s3: '', ...(saved.answer || {}) };
  const pr = { problem: '', who: '', cause: '', evidence: '', law: '', solution: '', actor: '', change: '', ...(saved.proposal || {}) };
  const cq = CHIEF_Q[roleKey] || CHIEF_Q.sora;
  const ri = Math.max(0, ['sora', 'oksun', 'junho'].indexOf(roleKey));
  const evs = evidenceList(nb, lastOutcome, roleKey);
  const barrierTexts = (lastOutcome?.barriers || []).map(b => b.text);
  const tagsSeen = [...new Set((lastOutcome?.barriers || []).map(b => b.tag).filter(Boolean))].map(t => TAGS[t]?.label).filter(Boolean);
  const lawsHave = LAWS.filter(l => l.id in (nb.laws || {}));
  const chips = (list, field) => `<div class="chips sm">${list.map(t => `<button class="chip" type="button" data-fill="${field}" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;

  const step1 = () => openModal(`<h2>🏛️ 주민회의 · 이장님의 질문</h2>
    <div class="chief-q"><span>🧓</span><p>“${esc(cq.q)}”</p></div>
    <h3>① 제출할 증거 고르기 <small>(1~4개)</small></h3>
    ${evs.length ? `<div class="ev-grid">${evs.map(e => `<label class="ev ${ans.evidence.includes(e.text) ? 'on' : ''}"><input type="checkbox" value="${esc(e.text)}" ${ans.evidence.includes(e.text) ? 'checked' : ''}><b>${e.kind}</b>${esc(e.text)}</label>`).join('')}</div>`
      : '<p class="hint">아직 모은 증거가 없어요. 마을에서 📸 사진, 💬 증언, 📜 법전을 모아 오면 여기에 나타나요. (지금도 문장은 쓸 수 있어요)</p>'}
    <h3>② 문장 완성하기</h3>
    <div class="sent"><p>“${esc(cq.s1)}</p><input class="field" id="s1" maxlength="150" value="${esc(ans.s1)}" placeholder="예: 막차가 상담보다 먼저 떠나기"><p>때문입니다.</p>${chips(barrierTexts.slice(0, 4), 's1')}</div>
    <div class="sent"><p>따라서 우리 모둠은</p><input class="field" id="s2" maxlength="150" value="${esc(ans.s2)}" placeholder="예: 막차를 20분 늦추는 것"><p>을(를) 제안합니다.</p>${chips(POLICY_IDS.map(p => POLICIES[p].label), 's2')}</div>
    <div class="sent"><p>그 근거는</p><input class="field" id="s3" maxlength="150" value="${esc(ans.s3)}" placeholder="예: 상담실 운영시간 사진과 보건의료기본법 제10조"><p>입니다.”</p>${chips(lawsHave.map(l => l.src), 's3')}</div>
    <p class="hint">💡 증거와 주장이 이어지게 써 보세요. 고른 증거를 ‘그 근거는’ 칸에 적으면 더 설득력 있어요.</p>
    <p class="row-sm"><button class="btn primary" id="next">다음: 제안서 쓰기 ▶</button><button class="btn ghost" id="x">나중에 하기</button></p>`, m => {
    m.querySelectorAll('.ev input').forEach(cb => cb.onchange = () => {
      const on = [...m.querySelectorAll('.ev input:checked')].map(x => x.value);
      if (on.length > 4) { cb.checked = false; toast('증거는 4개까지 고를 수 있어요'); return; }
      cb.closest('.ev').classList.toggle('on', cb.checked);
    });
    m.querySelectorAll('[data-fill]').forEach(b => b.onclick = () => { m.querySelector('#' + b.dataset.fill).value = b.dataset.v; });
    const grab = () => { ans.evidence = [...m.querySelectorAll('.ev input:checked')].map(x => x.value); for (const k of ['s1', 's2', 's3']) ans[k] = m.querySelector('#' + k).value.trim(); };
    m.querySelector('#next').onclick = () => { grab(); if (!pr.solution && ans.s2) pr.solution = ans.s2; if (!pr.evidence && ans.evidence.length) pr.evidence = ans.evidence.join(', '); if (!pr.law && ans.s3) pr.law = ans.s3; step2(); };
    m.querySelector('#x').onclick = () => { grab(); nb.proposal = { ...saved, answer: ans, proposal: pr }; saveNb(); closeModal(); };
  });

  const F = [
    ['problem', '우리가 발견한 건강권 문제', '예: 상담과 막차 시간이 맞지 않아 둘 중 하나를 포기해야 해요', barrierTexts],
    ['who', '어려움을 겪는 사람', '예: 방과 후 상담을 받는 학생', [ROLES[ri].name, '농촌에 사는 어르신', '휠체어를 쓰는 학생과 보호자']],
    ['cause', '문제를 만든 환경적·사회적 요인', '예: 버스 배차가 적고 막차 시간이 이르다', tagsSeen.length ? tagsSeen : Object.values(TAGS).map(t => t.label)],
    ['evidence', '우리가 모은 증거', '예: 상담실 운영시간 사진, 소라의 이동 기록', evs.map(e => e.text).slice(0, 6)],
    ['law', '관련 건강권 근거', '예: 보건의료기본법 제10조', lawsHave.map(l => l.src)],
    ['solution', '우리가 제안하는 해결 방법', '예: 막차를 16:40으로 늦추기', POLICY_IDS.map(p => POLICIES[p].label)],
    ['actor', '해결 방법을 실행할 수 있는 기관·대상', '예: 군청, 버스 회사', ACTORS],
    ['change', '기대되는 변화', '예: 학생이 상담을 끝까지 받고도 집에 갈 수 있어요', []]
  ];
  const step2 = () => openModal(`<h2>📝 우리 마을을 바꾸는 건강권 제안서</h2>
    <p class="hint">버튼을 눌러 채우거나 직접 써요. 이 제안서는 수업 안에서만 쓰고, 실제 기관으로 보내지 않아요.</p>
    ${F.map(([k, t, ph, sug]) => `<label class="f">${t}</label><textarea class="field" id="f_${k}" maxlength="230" rows="2" placeholder="${esc(ph)}">${esc(pr[k])}</textarea>${sug.length ? chips(sug.slice(0, 6), 'f_' + k) : ''}`).join('')}
    <p class="row-sm"><button class="btn primary" id="save">💾 저장하기</button><button class="btn soft" id="print">🖨️ 인쇄·PDF로 저장</button><button class="btn ghost" id="back">◀ 이장님 질문으로</button><button class="btn ghost" id="x">닫기</button></p>`, m => {
    m.querySelectorAll('[data-fill]').forEach(b => b.onclick = () => {
      const el = m.querySelector('#' + b.dataset.fill);
      const v = b.dataset.v;
      el.value = !el.value ? v : el.value.includes(v) ? el.value : el.value + ', ' + v;
    });
    const grab = () => { for (const [k] of F) pr[k] = m.querySelector('#f_' + k).value.trim(); };
    m.querySelector('#back').onclick = () => { grab(); step1(); };
    m.querySelector('#x').onclick = () => { grab(); nb.proposal = { ...saved, answer: ans, proposal: pr }; saveNb(); closeModal(); };
    m.querySelector('#print').onclick = () => { grab(); printProposal(proposalHTML(pr, ans, roleKey, { who: S.net?.code ? `${(S.view?.group ?? 0) + 1}모둠 ${ROLES[ri].name} 역할` : ROLES[ri].name + ' 역할' })); };
    m.querySelector('#save').onclick = async () => {
      grab();
      if (!ans.s1 && !pr.solution) { toast('해결 방법이나 이장님 질문의 답을 한 가지 이상 써 주세요', 'barrier'); return; }
      nb.proposal = { saved: true, answer: ans, proposal: pr, at: Date.now() };
      saveNb();
      if (S.net && !S.net.teacher) {
        try { S.view = await api({ action: 'proposal', code: S.net.code, key: S.net.key, proposal: pr, answer: ans }); toast('✅ 선생님 화면에 제안서를 공유했어요', 'good'); }
        catch (e) { toast('이 기기에는 저장했어요. 공유는 실패: ' + e.message, 'barrier'); }
      } else toast('✅ 제안서를 저장했어요', 'good');
      closeModal();
      onSaved && onSaved();
    };
  });
  step1();
}
