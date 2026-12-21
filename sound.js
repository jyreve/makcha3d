// 효과음: 파일 없이 Web Audio로 만들어요(추가 다운로드·유료 리소스 없음). 🔇 설정은 기기에 저장.
let ctx = null, master = null, amb = null;
export function muted() { return localStorage.getItem('makcha_mute') === '1'; }
export function setMuted(m) { localStorage.setItem('makcha_mute', m ? '1' : '0'); if (master) master.gain.value = m ? 0 : 0.6; }
function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C(); master = ctx.createGain(); master.gain.value = muted() ? 0 : 0.6; master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(f, t0, dur, type = 'sine', vol = 0.2, f2) {
  const c = ac(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, c.currentTime + t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, c.currentTime + t0 + dur);
  g.gain.setValueAtTime(0, c.currentTime + t0);
  g.gain.linearRampToValueAtTime(vol, c.currentTime + t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t0 + dur);
  o.connect(g); g.connect(master); o.start(c.currentTime + t0); o.stop(c.currentTime + t0 + dur + 0.05);
}
function noise(t0, dur, vol, freq, q = 1) {
  const c = ac(); if (!c) return;
  const n = c.sampleRate * dur, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.setValueAtTime(0, c.currentTime + t0); g.gain.linearRampToValueAtTime(vol, c.currentTime + t0 + 0.2); g.gain.linearRampToValueAtTime(0, c.currentTime + t0 + dur);
  src.connect(f); f.connect(g); g.connect(master); src.start(c.currentTime + t0);
}
export function sfx(name) {
  try {
    if (name === 'chime') { tone(880, 0, 0.35, 'sine', 0.18); tone(1320, 0.12, 0.45, 'sine', 0.14); }
    else if (name === 'ping') { tone(1046, 0, 0.18, 'triangle', 0.2); tone(1568, 0.1, 0.25, 'triangle', 0.16); }
    else if (name === 'sad') { tone(392, 0, 0.5, 'sine', 0.14, 330); }
    else if (name === 'joy') { [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.3, 'triangle', 0.14)); }
    else if (name === 'worry') { tone(300, 0, 0.25, 'sine', 0.1, 260); }
    else if (name === 'bus') { noise(0, 2.4, 0.12, 120, 0.7); tone(70, 0, 2.2, 'sawtooth', 0.03, 55); }
    else if (name === 'rewind') { tone(200, 0, 0.9, 'sawtooth', 0.06, 1600); }
    else if (name === 'thud') { tone(110, 0, 0.4, 'sine', 0.25, 50); }
  } catch { /* 소리가 안 나도 게임은 계속 */ }
}
// 매미 소리(오프닝·한낮) — 짧게 반복
export function cicada(on) {
  const c = on ? ac() : ctx; if (!c) return;
  if (!on) { if (amb) { clearInterval(amb); amb = null; } return; }
  if (amb) return;
  const burst = () => { for (let i = 0; i < 3; i++) noise(i * 0.35, 0.3, 0.05, 4200 + Math.random() * 600, 8); };
  burst(); amb = setInterval(burst, 1200);
}
// 따뜻한 배경음(엔딩) — 부드러운 화음 반복
let mus = null;
export function warmMusic(on) {
  if (!on) { if (mus) { clearInterval(mus); mus = null; } return; }
  const c = ac(); if (!c || mus) return;
  const prog = [[262, 330, 392], [220, 277, 330], [175, 220, 262], [196, 247, 294]];
  let i = 0;
  const play = () => { const ch = prog[i++ % prog.length]; ch.forEach((f, k) => tone(f, k * 0.18, 1.8, 'sine', 0.06)); tone(ch[2] * 2, 0.6, 0.9, 'triangle', 0.035); };
  play(); mus = setInterval(play, 2000);
}
