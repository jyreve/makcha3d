// 막차가 떠나기 전에 3D — 걸어 다니는 마을의 지형과 규칙(시간·더위·버스·감정·퀘스트)
// 브라우저와 Node(검증 스크립트) 양쪽에서 동작하는 순수 로직입니다.
import { POLICY_IDS } from './gameData.js';

// ───────── 시간 ─────────
// 실제 1초 = 게임 0.8분. 캐릭터 걷는 속도가 다르니 같은 거리도 걸리는 시간이 달라요.
export const CLOCK_RATE = 0.8; // game minutes per real second
export const END_OF_DAY = 17 * 60;

export function fmt(min) {
  const m = Math.floor(min + 1e-6);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

// ───────── 지형 ─────────
export const WORLD = { minX: -170, maxX: 170, minZ: -140, maxZ: 135 };
// 가운데 마을(예전 지도 크기) — 미니맵·구역 판단용
export const CORE = { minX: -74, maxX: 74, minZ: -50, maxZ: 48 };

// ───────── 바깥 구역(무안 테마) ─────────
export const SEA_Z = -118;                                        // 이보다 북쪽은 바다
export const MUD = { z0: -118, z1: -94 };                         // 갯벌
export const BEACH = { z0: -94, z1: -80 };                        // 모래사장
export const PIER = { x0: 37, x1: 43, z0: -137, z1: -86 };        // 바다로 난 나무 데크(걸을 수 있음)
export const POND = { cx: -128, cz: -30, rx: 27, rz: 24 };        // 연꽃 방죽
export const BOARDWALK = { x0: -160, x1: -96, z0: -32, z1: -28 }; // 방죽을 가로지르는 데크
export const PAVILION = { x: -128, z: -30, r: 6 };                // 방죽 가운데 정자
export const FIELDS = [{ x0: 100, x1: 160, z0: -44, z1: 0 }, { x0: 100, x1: 160, z0: 13, z1: 31 }]; // 황토 양파밭
export const GREENHOUSES = [106, 120, 134, 148].map(x => ({ x, z: -61, w: 8, d: 20 }));            // 비닐하우스
export const FOREST_Z = 76;                                       // 이보다 남쪽은 솔숲
export const BRIDGES = [-40, 28, 110];                            // 개울 다리(x 위치)
export function riverZ(x) { return 66 + 4 * Math.sin(x / 23); }
export const RIVER_HALF = 5;

export function onPier(x, z) { return x >= PIER.x0 && x <= PIER.x1 && z >= PIER.z0 && z <= PIER.z1; }
export function inPond(x, z) { const a = (x - POND.cx) / POND.rx, b = (z - POND.cz) / POND.rz; return a * a + b * b < 1; }
export function onBoardwalk(x, z) {
  return (x >= BOARDWALK.x0 && x <= BOARDWALK.x1 && z >= BOARDWALK.z0 && z <= BOARDWALK.z1) || Math.hypot(x - PAVILION.x, z - PAVILION.z) < PAVILION.r;
}
export function inRiver(x, z) { return Math.abs(z - riverZ(x)) < RIVER_HALF; }
export function onBridge(x, z) { return inRiver(x, z) && BRIDGES.some(bx => Math.abs(x - bx) < 3); }
export function blockedAt(x, z) {
  if (onPier(x, z)) return null;
  if (z < SEA_Z) return 'sea';
  if (inPond(x, z) && !onBoardwalk(x, z)) return 'pond';
  if (inRiver(x, z) && !onBridge(x, z)) return 'river';
  for (const g of GREENHOUSES) if (Math.abs(x - g.x) < g.w / 2 + 0.5 && Math.abs(z - g.z) < g.d / 2 + 0.5) return 'house';
  return null;
}

// 구역(처음 들어가면 '새 장소 발견')
export const ZONES = [
  { id: 'sea', name: '무안 갯벌 바닷가', icon: '🦀', test: (x, z) => z < -78, label: [40, -96] },
  { id: 'pond', name: '연꽃 방죽', icon: '🪷', test: (x, z) => x < -92 && z < 0, label: [-128, -60] },
  { id: 'field', name: '황토 양파밭', icon: '🧅', test: (x, z) => x > 92 && z < 50, label: [130, -20] },
  { id: 'river', name: '맑은 개울', icon: '🏞️', test: (x, z) => z > 56 && z < FOREST_Z, label: [-80, 60] },
  { id: 'forest', name: '솔숲 산책로', icon: '🌲', test: (x, z) => z >= FOREST_Z, label: [0, 96] },
  { id: 'west', name: '서쪽 들판길', icon: '🌾', test: (x, z) => x < -92 && z >= 0 && z <= 56, label: [-128, 22] }
];
export function zoneAt(x, z) { return ZONES.find(zn => zn.test(x, z)) || null; }
export const PLATEAU = { x0: 20, x1: 62, z0: -26, z1: 16, h: 3.5 };
export const STAIRS = { x0: 13, x1: 20, z0: -3, z1: 3 };   // 서쪽으로 내려가는 가파른 계단
export const RAMP = { x0: 51, x1: 60, z0: 16, z1: 30 };    // 남쪽으로 길게 내려가는 비탈길(햇볕길로 연결)

export function heightAt(x, z) {
  const p = PLATEAU;
  if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return p.h;
  if (x >= STAIRS.x0 && x < STAIRS.x1 && z >= STAIRS.z0 && z <= STAIRS.z1) {
    return p.h * (x - STAIRS.x0) / (STAIRS.x1 - STAIRS.x0);
  }
  if (x >= RAMP.x0 && x <= RAMP.x1 && z > RAMP.z0 && z <= RAMP.z1) {
    return p.h * (RAMP.z1 - z) / (RAMP.z1 - RAMP.z0);
  }
  return 0;
}

export function onStairs(x, z) {
  return x >= STAIRS.x0 - 0.5 && x < STAIRS.x1 + 0.5 && z >= STAIRS.z0 && z <= STAIRS.z1;
}

// 장소(구역) — 원형 영역
export const PLACES = {
  school:  { name: '학교', x: -44, z: -8, r: 0, color: '#ffbe7b' },
  counsel: { name: '상담실', x: -30, z: -20.5, r: 4.5, color: '#f8b9c8' },
  stop:    { name: '정류장', x: 0, z: 1.5, r: 6.5, color: '#82dec7' },
  newstop: { name: '새 정류장', x: 46, z: 32.5, r: 6.5, color: '#73dbc2' },
  stairs:  { name: '계단길', x: 16.5, z: 0, r: 5, color: '#e8d7b2' },
  lane:    { name: '햇볕길', x: 28, z: 30, r: 0, color: '#fce186' },
  hall:    { name: '마을회관', x: 54, z: -13.8, r: 3.8, color: '#d9b0e8' },
  shelter: { name: '무더위쉼터', x: -52, z: 19.2, r: 4.2, color: '#a3db8e' },
  home:    { name: '주택가', x: 42, z: 0, r: 0, color: '#ffc999' },
  clinicSign: { name: '읍내 보건지소 방면', x: -66, z: 12, r: 0, color: '#95cdf2' }
};

// 건물 충돌 상자 [cx, cz, w, d, height]
export const BUILDINGS = [
  { id: 'school', x: -44, z: -14, w: 20, d: 10, h: 7, color: 0xffbe7b, roof: 0xdf7b54, label: '현경중학교' },
  { id: 'counsel', x: -30, z: -26, w: 10, d: 9, h: 5, color: 0xf8b9c8, roof: 0xd96b88, label: '상담실' },
  { id: 'shelter', x: -52, z: 24, w: 12, d: 8, h: 4.5, color: 0xa3db8e, roof: 0x4d925c, label: '무더위쉼터' },
  { id: 'hall', x: 54, z: -19, w: 12, d: 9, h: 5, color: 0xd9b0e8, roof: 0x8d5ea6, label: '마을회관', onPlateau: true },
  { id: 'houseG', x: 47, z: -6, w: 7, d: 6, h: 4, color: 0xffd3b0, roof: 0xcf7955, label: '옥순 할머니 집', onPlateau: true },
  { id: 'houseJ', x: 34, z: 9, w: 7, d: 6, h: 4, color: 0xffe0a8, roof: 0x5fa38a, label: '준호네 집', onPlateau: true },
  { id: 'house3', x: 30, z: -14, w: 7, d: 6, h: 4, color: 0xffe9d6, roof: 0xb86f9a, label: '', onPlateau: true },
  { id: 'house4', x: 40, z: -20, w: 6, d: 5, h: 3.6, color: 0xfff1c9, roof: 0x7a8fd0, label: '', onPlateau: true },
  { id: 'center', x: -14, z: -30, w: 9, d: 7, h: 4.5, color: 0xe4ecff, roof: 0x4f6fb3, label: '주민센터' },
  { id: 'pharmacy', x: -16, z: 18, w: 9, d: 7, h: 4, color: 0xe6fff4, roof: 0x3fa58c, label: '약국 💊' },
  { id: 'fire119', x: 8, z: -38, w: 10, d: 8, h: 5, color: 0xffd2c2, roof: 0xd8452f, label: '119 안전센터' },
  { id: 'library', x: 26, z: -38, w: 9, d: 7, h: 4.5, color: 0xfff0c9, roof: 0x9b6b3d, label: '작은도서관' }
];

// 도로(버스가 다니는 길) — 시각용 + 버스 경로
export const ROADS = [
  { pts: [[-172, 7], [10, 7]], w: 6 },
  { pts: [[10, 7], [10, 37]], w: 6 },
  { pts: [[-172, 37], [172, 37]], w: 6 }
];
// 사람이 걷는 길(시각용)
export const WALKS = [
  { pts: [[-44, -2], [-44, 3], [-30, 3], [-30, -20]], w: 3 },          // 학교 ↔ 상담실
  { pts: [[-30, 3], [-6, 3], [0, 2]], w: 3 },                          // 학교 앞 → 정류장
  { pts: [[13, 0], [6, 1.5]], w: 3 },                                  // 계단 아래 → 정류장
  { pts: [[20, 0], [36, 0], [44, -2]], w: 3 },                         // 계단 위 → 주택가
  { pts: [[36, 0], [46, 4], [55.5, 12], [55.5, 16]], w: 3 },           // 주택가 → 비탈길 위
  { pts: [[55.5, 30], [2, 30], [1, 12]], w: 3, sunny: true },          // 햇볕길(남쪽)
  { pts: [[44, -2], [54, -10]], w: 3 },                                // 주택가 → 마을회관
  { pts: [[-30, 3], [-44, 14], [-52, 19]], w: 3 }                      // 학교 앞 → 무더위쉼터
];

// 늘 있는 나무(그늘 반지름 3)
export const BASE_TREES = [
  [-58, -10], [-56, -2], [-36, -34], [-22, -36], [-8, -40], [-60, 34], [-40, 40], [-24, 42],
  [26, -22], [60, -24], [60, 4], [24, 12], [-6, -14], [-20, -6], [66, 22], [-66, -30], [8, -30], [16, -42]
];
// '그늘·벤치' 조건을 켜면 생기는 나무와 벤치
export const SHADE_TREES = [
  [52.5, 27.5], [44, 27.5], [36, 27.5], [28, 27.5], [20, 27.5], [12, 27.5], [4, 27.5], [3.5, 20],
  [3.5, 13], [58, 20], [58, 25], [50, 12], [42, 6]
];
export const SHADE_BENCHES = [[40, 27.2], [16, 27.2], [3.8, 17], [52, 8]];

// 지붕이 있는 곳(그늘)
function roofedAt(x, z, picks) {
  const stops = [PLACES.stop];
  if (picks.includes('stop')) stops.push(PLACES.newstop);
  for (const s of stops) if (Math.hypot(x - s.x, z - (s.z - 1)) < 3.2) return true;
  return false;
}

export function isShaded(x, z, picks = []) {
  if (roofedAt(x, z, picks)) return true;
  if (z > FOREST_Z + 2) return true; // 솔숲 그늘
  if (Math.hypot(x - PAVILION.x, z - PAVILION.z) < PAVILION.r) return true; // 정자 지붕
  for (const [tx, tz] of BASE_TREES) if (Math.hypot(x - tx, z - tz) < 3.4) return true;
  if (picks.includes('shade')) {
    for (const [tx, tz] of SHADE_TREES) if (Math.hypot(x - tx, z - tz) < 4.6) return true;
  }
  return false;
}

export function insideBuilding(x, z, pad = 0.6) {
  for (const b of BUILDINGS) {
    if (Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad) return b;
  }
  return null;
}

export function activeStop(picks = []) {
  return picks.includes('stop') ? 'newstop' : 'stop';
}
export function busMinutes(picks = []) {
  return picks.includes('late') ? 16 * 60 + 40 : 16 * 60 + 20;
}

// 버스 경로 (정류장 도착 시각에 맞춰 이동)
export function busRoute(picks = []) {
  if (activeStop(picks) === 'newstop') {
    return { path: [[-80, 39.5], [46, 39.5], [90, 39.5]], stopIndex: 1 };
  }
  return { path: [[-80, 4.5], [0, 4.5], [7.5, 4.5], [7.5, 40], [90, 40]], stopIndex: 1 };
}

// 이동 가능 여부(벽·건물·지도 끝·계단 규칙)
export function canStep(fromX, fromZ, toX, toZ, roleKey) {
  if (toX < WORLD.minX || toX > WORLD.maxX || toZ < WORLD.minZ || toZ > WORLD.maxZ) return { ok: false };
  if (insideBuilding(toX, toZ)) return { ok: false };
  const blk = blockedAt(toX, toZ);
  if (blk) return { ok: false, water: blk };
  const h0 = heightAt(fromX, fromZ);
  const h1 = heightAt(toX, toZ);
  if (Math.abs(h1 - h0) > 0.9) return { ok: false, wall: true };
  if (roleKey === 'junho' && onStairs(toX, toZ) && !onStairs(fromX, fromZ)) return { ok: false, stairs: true };
  return { ok: true };
}

// ───────── 주민 설정 ─────────
export const ROLE_CFG = {
  sora:   { speed: 5.6, startMin: 15 * 60 + 50, spawn: [-44, 1], face: Math.PI, mood: 62 },
  oksun:  { speed: 2.8, startMin: 15 * 60 + 35, spawn: [46, -1.5], face: Math.PI / 2, mood: 55, heat: 20 },
  junho:  { speed: 3.2, startMin: 16 * 60 + 0, spawn: [34, 13.5], face: Math.PI, mood: 60 }
};
export const ROLE_KEYS = ['sora', 'oksun', 'junho'];
export const COUNSEL_START = 16 * 60, COUNSEL_END = 16 * 60 + 30, COUNSEL_EARLY = 16 * 60 + 12;

export const QUESTS = {
  sora: [
    { id: 'reach_counsel', text: '상담실에 가기 (16:00 상담 예약)' },
    { id: 'counsel', text: '상담 받기 (16:00~16:30)' },
    { id: 'board', text: '정류장에서 막차 타고 집에 가기' }
  ],
  oksun: [
    { id: 'find_cool', text: '더위를 피할 시원한 곳 찾기' },
    { id: 'arrive_cool', text: '무더위쉼터(또는 열린 마을회관)에서 쉬기' }
  ],
  junho: [
    { id: 'reach_stop', text: '보호자와 함께 정류장까지 가기' },
    { id: 'board', text: '버스를 타고 읍내 보건지소 가기' }
  ]
};

export const EMOTIONS = {
  happy: { emoji: '😄', label: '안심돼요' },
  calm: { emoji: '🙂', label: '괜찮아요' },
  worried: { emoji: '😟', label: '걱정돼요' },
  sad: { emoji: '😢', label: '속상해요' }
};
export function emotionOf(mood) {
  if (mood >= 75) return 'happy';
  if (mood >= 50) return 'calm';
  if (mood >= 28) return 'worried';
  return 'sad';
}

// ───────── 플레이 시뮬레이션 ─────────
export class PlaySim {
  constructor(roleIndex, picks = []) {
    this.roleIndex = roleIndex;
    this.roleKey = ROLE_KEYS[roleIndex];
    this.picks = (picks || []).filter(p => POLICY_IDS.includes(p));
    const cfg = ROLE_CFG[this.roleKey];
    this.cfg = cfg;
    this.x = cfg.spawn[0];
    this.z = cfg.spawn[1];
    this.y = heightAt(this.x, this.z);
    this.ry = cfg.face;
    this.clock = cfg.startMin;
    this.mood = cfg.mood;
    this.heat = cfg.heat ?? 0;
    this.busMin = busMinutes(this.picks);
    this.stopId = activeStop(this.picks);
    this.busState = 'coming'; // coming | atStop | gone
    this.boarded = false;
    this.counsel = 'none'; // none | waiting | done | partial
    this.done = {};
    this.barriers = [];
    this.thoughts = [];
    this.flags = {};
    this.outcome = null;
    this.distance = 0;
    this.walkTime = 0;
    this.trail = [{ min: this.clock, text: `${fmt(this.clock)} 출발` }];
    this.events = []; // UI가 꺼내 쓰는 알림 큐
    this.firstThought();
  }

  get stopPlace() { return PLACES[this.stopId]; }

  think(text, mood = 0) {
    this.thoughts.push({ min: this.clock, text });
    this.mood = Math.max(0, Math.min(100, this.mood + mood));
    this.events.push({ type: 'thought', text });
  }

  barrier(place, text, mood = -10, tag = 'move') {
    if (this.barriers.some(b => b.place === place && b.text === text)) return;
    if (place === this.stopPlace?.name && this.barriers.some(b => b.place === place && b.tag === 'time') && tag === 'time') return;
    this.barriers.push({ place, text, tag, min: this.clock });
    this.mood = Math.max(0, Math.min(100, this.mood + mood));
    this.events.push({ type: 'barrier', place, text, tag });
  }

  log(text) {
    this.trail.push({ min: this.clock, text: `${fmt(this.clock)} ${text}` });
  }

  once(flag) {
    if (this.flags[flag]) return false;
    this.flags[flag] = true;
    return true;
  }

  firstThought() {
    if (this.roleKey === 'sora') {
      this.think('16시에 상담 예약이 있어. 오늘은 끝까지 이야기하고 싶어.');
      if (this.stopId === 'newstop') this.events.push({ type: 'info', text: '정류장이 주택가 아래 새 정류장으로 옮겨졌어요.' });
    } else if (this.roleKey === 'oksun') {
      if (this.picks.includes('hall')) this.think('마을회관에 불이 켜져 있네! 오늘은 쉼터로 연다더니.', 8);
      else this.think('아이고, 오늘 35도라던데… 쉼터까지 갈 수 있으려나.');
    } else {
      if (this.picks.includes('stop')) this.think('집 아래에 계단 없는 새 정류장이 생겼대!', 8);
      else this.think('보호자랑 보건지소 가야 해. 계단은 내가 내려갈 수가 없는데…');
    }
  }

  near(place, extra = 0) {
    const p = PLACES[place];
    return Math.hypot(this.x - p.x, this.z - p.z) <= p.r + extra;
  }

  speedNow() {
    let s = this.cfg.speed;
    if (this.freeRoam) return 7;
    if (onStairs(this.x, this.z)) s *= this.roleKey === 'oksun' ? 0.4 : 0.6;
    if (this.roleKey === 'oksun' && this.heat > 75) s *= 0.8;
    return s;
  }

  // 한 프레임 진행. move = {x, z} (카메라 기준으로 이미 변환된 방향, 길이 0..1)
  step(dt, move) {
    if (this.outcome && !this.freeRoam) return;
    let moving = false;
    const len = Math.hypot(move.x, move.z);
    if (len > 0.05) {
      const sp = this.speedNow() * Math.min(1, len);
      const dx = (move.x / len) * sp * dt;
      const dz = (move.z / len) * sp * dt;
      this.ry = Math.atan2(dx, dz);
      const tryMove = (nx, nz) => {
        const r = canStep(this.x, this.z, nx, nz, this.freeRoam ? 'free' : this.roleKey);
        if (r.stairs) this.onStairsBlocked();
        return r.ok;
      };
      if (tryMove(this.x + dx, this.z + dz)) { this.x += dx; this.z += dz; moving = true; }
      else if (tryMove(this.x + dx, this.z)) { this.x += dx; moving = true; }
      else if (tryMove(this.x, this.z + dz)) { this.z += dz; moving = true; }
      if (moving) { this.distance += Math.hypot(dx, dz); this.walkTime += dt; }
    }
    this.moving = moving;
    this.y = heightAt(this.x, this.z);
    if (!this.outcome) this.advance(dt * CLOCK_RATE, moving);
  }

  // 게임 시간 흐르기 (분)
  advance(minutes, moving = false) {
    if (this.outcome) return;
    const prev = this.clock;
    this.clock += minutes;
    if (this.roleKey === 'oksun') this.updateHeat(minutes, moving);
    this.checkZones();
    this.updateBus(prev);
    // 소라: 막차도 떠나고 상담 시간도 끝났으면 판정
    if (!this.outcome && this.roleKey === 'sora' && !this.counseling && this.busState === 'gone' && !this.boarded && this.clock >= COUNSEL_END && ['none', 'waiting'].includes(this.counsel)) {
      this.counsel = this.counsel === 'waiting' ? 'missed' : this.counsel;
      this.onBusMissedFinal();
    }
    if (!this.outcome && this.clock >= END_OF_DAY) {
      this.finish(false, 'timeout', '17시가 넘도록 목적지에 닿지 못했어요.');
    }
  }

  updateHeat(minutes, moving) {
    if (this.inCool()) { this.heat = Math.max(0, this.heat - 8 * minutes); return; }
    const shaded = isShaded(this.x, this.z, this.picks);
    let rate = shaded ? -6 : (moving ? 4.2 : 2.5);
    if (onStairs(this.x, this.z) && moving) rate += 4;
    this.heat = Math.max(0, this.heat + rate * minutes);
    if (!shaded && this.heat > 50 && this.once('hot50')) {
      this.think('숨이 차고 어지럽구먼… 쉴 그늘이 하나도 없네.', -8);
      const placeName = this.z > 20 ? '햇볕길' : onStairs(this.x, this.z) ? '계단길' : '마을길';
      this.barrier(placeName, '그늘과 쉴 곳이 없어 더위에 오래 노출됨', -6, 'env');
    }
    if (shaded && this.heat > 30 && this.picks.includes('shade') && this.once('shadeRelief')) {
      this.think('그늘이 있으니 살 것 같네.', 10);
    }
    if (this.heat >= 100) {
      this.heat = 100;
      const where = this.z > 20 ? '햇볕길' : onStairs(this.x, this.z) ? '계단길' : '마을길';
      this.barrier(where, '더위로 어지러워 더 걸을 수 없었음', -20, 'env');
      this.think('어지러워서 더는 못 걷겠어…', 0);
      this.finish(false, 'overheat', `${where}에서 더위로 쓰러질 것 같아 이웃의 도움으로 집에 돌아갔어요.`);
    }
  }

  inCool() {
    if (this.near('shelter')) return true;
    if (this.picks.includes('hall') && this.near('hall')) return true;
    return false;
  }

  onStairsBlocked() {
    if (this.roleKey !== 'junho') return;
    if (this.once('stairsBlocked')) {
      this.think('계단은 내려갈 수가 없어… 멀리 돌아가야 해.', -12);
      this.barrier('계단길', '계단만 있어서 정류장까지 가는 가까운 길을 이용할 수 없음', -6, 'move');
      this.events.push({ type: 'info', text: '준호는 계단을 이용할 수 없어요. 남쪽 비탈길로 돌아가야 해요.' });
      this.log('계단길에서 막힘 → 우회');
    }
  }

  checkZones() {
    const k = this.roleKey;
    // 할머니 계단
    if (k === 'oksun' && onStairs(this.x, this.z) && this.once('oksunStairs')) {
      this.think('계단이 이렇게 높았나… 다리가 후들거려.', -6);
      this.barrier('계단길', '가파른 계단이라 천천히 오르내려야 함', -4, 'move');
    }
    // 마을회관
    if (k === 'oksun' && this.near('hall', 1.5)) {
      if (this.picks.includes('hall')) {
        this.done.find_cool = true;
        this.done.arrive_cool = true;
        this.log('열린 마을회관 쉼터 도착');
        this.think('집 가까이에 쉴 곳이 생기니 정말 좋구먼!', 25);
        this.finish(true, 'completed', '집 바로 옆 마을회관이 쉼터로 열려 금방 시원하게 쉴 수 있었어요.');
        return;
      } else if (this.once('hallClosed')) {
        this.think('회관 문이 잠겼네… 여기가 제일 가까운데.', -12);
        this.barrier('마을회관', '가장 가까운 마을회관이 닫혀 있음', -4, 'facility');
        this.log('마을회관 닫힘 확인');
      }
    }
    // 무더위쉼터(걸어서 도착)
    if (k === 'oksun' && this.near('shelter', 1)) {
      this.done.find_cool = true;
      this.done.arrive_cool = true;
      this.log('무더위쉼터 도착(걸어서)');
      this.finish(true, 'completed', '먼 길을 걸어 무더위쉼터에 도착했어요.');
      return;
    }
    // 상담실
    if (k === 'sora' && this.near('counsel', 1) && this.counsel === 'none') {
      this.done.reach_counsel = true;
      this.log('상담실 도착');
      if (this.clock >= COUNSEL_END) {
        this.counsel = 'missed';
        this.think('상담 시간이 벌써 끝났어… 오늘은 이야기를 못 하겠네.', -8);
        this.events.push({ type: 'info', text: '상담 시간(16:00~16:30)이 이미 끝났어요.' });
      } else {
        this.counsel = 'waiting';
        this.events.push({ type: 'counsel' });
      }
    }
    // 정류장 도착
    const atStop = this.near(this.stopId, 0.5);
    if (atStop && this.once('arriveStop')) {
      this.log(`${this.stopPlace.name} 도착`);
      if (k === 'junho') this.done.reach_stop = true;
      if (k === 'oksun') this.done.find_cool = true;
      if (this.busState === 'coming') this.think(`막차 ${fmt(this.busMin)}… 아직 안 떠났다!`, 6);
    }
    // 옛 정류장에 갔는데 정류장이 옮겨진 경우
    if (this.stopId === 'newstop' && this.near('stop', 0) && this.once('oldStop')) {
      this.events.push({ type: 'info', text: '여기는 옛 정류장이에요. 정류장이 주택가 아래 새 정류장으로 옮겨졌어요.' });
      if (k === 'sora') {
        this.think('정류장이 저 멀리 옮겨졌네… 학교에서는 더 멀어졌어.', -8);
        this.barrier('새 정류장', '정류장이 옮겨져 학교·상담실에서는 더 멀어짐', -2, 'move');
      }
    }
    // 준호가 햇볕길을 오래 걷는 중
    if (k === 'junho' && this.z > 24 && this.once('junhoLong')) {
      this.think('길이 너무 멀어. 버스 놓치면 어떡하지?', -8);
    }
    // 소라 상담 중 버스 걱정
  }

  updateBus(prevClock) {
    const arrive = this.busMin;
    const depart = this.busMin + 1;
    if (this.busState === 'coming' && this.clock >= arrive) {
      this.busState = 'atStop';
      this.log(this.counseling ? '상담 중 막차 도착' : `막차가 ${this.stopPlace.name}에 도착`);
      this.events.push({ type: 'busArrive' });
    }
    if (this.busState === 'atStop') {
      if (!this.counseling && this.near(this.stopId, 0.8)) { this.board(); return; }
      if (this.clock >= depart) {
        this.busState = 'gone';
        this.log('막차 출발');
        this.events.push({ type: 'busGone' });
        this.onBusMissed();
      }
    }
  }

  board() {
    if (this.boarded || this.outcome) return;
    this.boarded = true;
    this.busState = 'gone';
    this.done.board = true;
    this.log(`막차(${fmt(this.busMin)}) 탑승`);
    const k = this.roleKey;
    if (k === 'sora') {
      if (this.counsel === 'done') {
        this.think('상담도 끝까지 받고 막차도 탔어!', 25);
        this.finish(true, 'completed', `상담을 16:30까지 끝까지 받고 ${fmt(this.busMin)} 막차로 집에 갔어요.`);
      } else if (this.counsel === 'partial') {
        this.think('버스는 탔지만… 하고 싶은 말을 다 못 했어.', -6);
        this.finish(false, 'partial', '막차는 탔지만 상담을 중간에 멈추고 뛰어나와야 했어요.');
      } else {
        this.barrier('상담실', '버스 시간 때문에 상담을 받지 못함', -8, 'time');
        this.finish(false, 'partial', '버스는 탔지만 상담을 받지 못했어요.');
      }
    } else if (k === 'oksun') {
      this.done.arrive_cool = true;
      this.think('버스 안이 시원하구먼. 쉼터에 금방 가겠어.', 20);
      this.finish(true, 'completed', `${this.stopPlace.name}에서 버스를 타고 무더위쉼터에 도착했어요.`);
    } else {
      this.think('제시간에 버스를 탔어! 보건지소 접수할 수 있겠다.', 25);
      this.finish(true, 'completed', `보호자와 함께 ${fmt(this.busMin)} 버스를 타고 보건지소에 도착했어요.`);
    }
  }

  onBusMissedFinal() {
    this.log('상담 시간이 끝남');
    this.log('귀가할 교통수단을 이용하지 못함');
    this.think('상담도 못 받고 버스도 놓쳤어…', -10);
    this.finish(false, 'missed', '상담 시간 안에 상담실에 가지 못했고, 집에 갈 막차도 이용하지 못했어요.');
  }

  onBusMissed() {
    if (this.outcome || this.boarded) return;
    const k = this.roleKey;
    if (k === 'sora' && this.counseling) {
      // 상담은 계속돼요. 귀가 판정은 상담이 끝난 뒤에
      this.barrier('상담실', '상담 시간(16:30까지)과 막차 시간이 겹쳐 둘 다 누릴 수 없음', -10, 'time');
      return;
    }
    if (k === 'sora' && ['none', 'waiting'].includes(this.counsel) && this.clock < COUNSEL_END) {
      // 막차는 떠났지만 상담은 아직 받을 수 있어요
      if (this.once('busGoneBeforeCounsel')) {
        this.barrier(this.stopPlace.name, `막차(${fmt(this.busMin)})가 이미 떠남`, -10, 'time');
        this.think('막차가 벌써 떠났어… 그래도 상담은 받으러 가야지.', -6);
        this.events.push({ type: 'info', text: '막차는 떠났지만 상담(16:30까지)은 아직 받을 수 있어요.' });
      }
      return;
    }
    this.barrier(this.stopPlace.name, `막차(${fmt(this.busMin)})가 이미 떠남`, -14, 'time');
    if (k === 'sora') {
      this.log('귀가할 교통수단을 이용하지 못함');
      this.think('또 뛰었는데… 기록엔 탑승 0명이겠지.', -10);
      const why = this.counsel === 'done' ? '상담은 끝까지 받았지만, 집에 갈 막차를 이용하지 못했어요.' : '집에 갈 막차를 이용하지 못했어요.';
      this.finish(false, 'missed', why);
    } else if (k === 'junho') {
      this.log('보건지소에 갈 버스를 이용하지 못함');
      this.think('버스가 떠났어… 오늘 진료는 못 받겠다.', -10);
      this.finish(false, 'missed', '계단을 피해 멀리 돌아가는 사이 버스가 떠나 보건지소에 가지 못했어요.');
    } else {
      this.think('버스가 떠났네… 쉼터까지 걸어갈 수 있을까.', -10);
      this.events.push({ type: 'info', text: '버스를 놓쳤어요. 무더위쉼터(서쪽)까지 걸어가 볼 수도 있지만 아주 멀어요.' });
    }
  }

  // 상담 선택: 'full'(16:30까지) | 'early'(16:12에 멈춤) | 'now'(지금 바로 멈춤)
  // 상담과 버스는 따로 진행돼요. 상담 중에 막차가 떠나도 상담은 끝까지 하고, 끝난 뒤 귀가 여부를 판정해요.
  counselOptions() {
    if (this.roleKey !== 'sora' || this.counsel !== 'waiting') return [];
    const t = this.clock;
    if (t >= COUNSEL_END) return [];
    const o = ['full'];
    if (t < COUNSEL_EARLY) o.push('early');
    else o.push('now');
    return o;
  }
  counselAction(kind) {
    if (this.roleKey !== 'sora' || this.counsel !== 'waiting' || this.outcome) return;
    if (!this.counselOptions().includes(kind)) return;
    if (this.clock < COUNSEL_START) { this.log('상담 시작 기다림'); this.skipTo(COUNSEL_START); }
    if (this.outcome) return;
    this.log(this.clock > COUNSEL_START + 5 ? '상담 시작(늦게 시작)' : '상담 시작');
    this.counseling = true;
    if (kind === 'full') {
      this.think('버스 시간이 자꾸 생각나… 그래도 끝까지 이야기하자.', -4);
      this.skipTo(COUNSEL_END);
      this.counseling = false;
      this.counsel = 'done';
      this.done.counsel = true;
      this.log('상담 완료');
      this.think('오늘은 하고 싶은 말을 다 했어.', 12);
    } else {
      const stopAt = kind === 'early' ? COUNSEL_EARLY : this.clock;
      this.skipTo(stopAt);
      this.counseling = false;
      this.counsel = 'partial';
      this.log(`상담을 중간에 멈추고 출발`);
      this.barrier('상담실', `막차 시간 때문에 상담을 ${fmt(this.clock)}에 중단해야 했음`, -10, 'time');
      this.think('선생님께 죄송하다고 하고 뛰어나왔어…', -4);
    }
    // 상담이 끝났을 때 막차가 이미 떠났다면 귀가 판정
    if (!this.outcome && this.busState === 'gone' && !this.boarded) this.onBusMissed();
  }

  // 시간 건너뛰기(대기). 버스 도착 등 사건은 그대로 처리됨
  skipTo(min) {
    while (!this.outcome && this.clock < min - 1e-6) {
      const stepMin = Math.min(0.25, min - this.clock);
      this.advance(stepMin, false);
    }
  }

  // 정류장에서 버스 기다리기
  canWaitForBus() {
    return !this.outcome && this.busState === 'coming' && this.near(this.stopId, 0.5);
  }
  waitForBus() {
    if (this.canWaitForBus()) this.skipTo(this.busMin + 0.01);
  }

  // 할머니 벤치 휴식
  benchNearby() {
    if (!this.picks.includes('shade')) return null;
    for (const [bx, bz] of SHADE_BENCHES) {
      if (Math.hypot(this.x - bx, this.z - bz) < 3) return [bx, bz];
    }
    return null;
  }
  restOnBench() {
    if (this.roleKey !== 'oksun' || !this.benchNearby() || this.outcome) return;
    this.heat = Math.max(0, this.heat - 45);
    this.log('그늘 벤치에서 5분 휴식');
    this.think('그늘 벤치에서 쉬니 기운이 나네.', 12);
    this.skipTo(this.clock + 5);
  }

  giveUp() {
    if (this.outcome) return;
    this.finish(false, 'stopped', '목적지에 가지 못하고 기록을 마쳤어요.');
  }

  finish(arrived, status, headline) {
    if (this.outcome) return;
    this.log(arrived ? '목적지 도착' : '기록 종료');
    const last = this.barriers[this.barriers.length - 1];
    this.outcome = {
      arrived,
      status,
      headline,
      resource: { sora: '학교 상담실과 귀가 버스', oksun: '무더위쉼터(또는 마을회관)', junho: '보건지소와 마을버스' }[this.roleKey],
      barrierPlace: last ? last.place : '',
      reason: last ? last.text : (arrived ? '큰 장벽 없이 도착' : ''),
      barriers: [...this.barriers],
      trail: [...this.trail],
      endClock: this.clock,
      walkMinutes: Math.round(this.walkTime * CLOCK_RATE),
      distance: Math.round(this.distance),
      mood: this.mood,
      emotion: emotionOf(this.mood),
      picks: [...this.picks],
      goals: this.goalStates()
    };
    this.events.push({ type: 'end' });
  }

  // 주민이 누리고 싶었던 것(목표)별 달성 여부
  goalStates() {
    const k = this.roleKey;
    if (k === 'sora') return [
      { text: '상담을 끝까지 받기', ok: this.counsel === 'done', part: this.counsel === 'partial' },
      { text: '버스를 타고 집에 가기', ok: !!this.boarded }
    ];
    if (k === 'oksun') return [
      { text: '더위를 피할 쉼터에 도착하기', ok: !!this.done.arrive_cool },
      { text: '쓰러지지 않고 안전하게 이동하기', ok: this.heat < 100 }
    ];
    return [
      { text: '보호자와 함께 정류장까지 가기', ok: !!this.done.reach_stop || !!this.boarded },
      { text: '버스를 타고 보건지소 진료 받기', ok: !!this.boarded }
    ];
  }

  questState() {
    return QUESTS[this.roleKey].map(q => ({ ...q, done: !!this.done[q.id] }));
  }
}

// ───────── 길 안내: 실제로 걸을 수 있는 길 찾기 (A*, 2m 칸) ─────────
// 건물·물·높은 벽은 지나가지 않고, 준호는 계단을 내려가지 않아요.
// 옥순 할머니·소라는 계단을 피할 수 있으면 피해서(비용↑) 안내해요.
const PF_CELL = 2;
const _pfCache = new Map();
function pfGrid() {
  const nx = Math.floor((WORLD.maxX - WORLD.minX) / PF_CELL) + 1, nz = Math.floor((WORLD.maxZ - WORLD.minZ) / PF_CELL) + 1;
  if (_pfCache.has('g')) return _pfCache.get('g');
  const open = new Uint8Array(nx * nz), h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = WORLD.minX + i * PF_CELL, z = WORLD.minZ + j * PF_CELL, k = j * nx + i;
    open[k] = insideBuilding(x, z, 0.9) || blockedAt(x, z) ? 0 : 1;
    h[k] = heightAt(x, z);
  }
  const g = { nx, nz, open, h };
  _pfCache.set('g', g);
  return g;
}
export function findPath(x0, z0, x1, z1, roleKey = 'free', picks = []) {
  const g = pfGrid(), { nx, nz, open, h } = g;
  const ci = x => Math.max(0, Math.min(nx - 1, Math.round((x - WORLD.minX) / PF_CELL)));
  const cj = z => Math.max(0, Math.min(nz - 1, Math.round((z - WORLD.minZ) / PF_CELL)));
  const near = (i, j) => { // 가장 가까운 열린 칸
    if (open[j * nx + i]) return j * nx + i;
    for (let r = 1; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const a = i + di, b = j + dj;
      if (a >= 0 && b >= 0 && a < nx && b < nz && open[b * nx + a]) return b * nx + a;
    }
    return -1;
  };
  const s = near(ci(x0), cj(z0)), t = near(ci(x1), cj(z1));
  if (s < 0 || t < 0) return null;
  const ti = t % nx, tj = (t / nx) | 0;
  const gS = new Float32Array(nx * nz).fill(Infinity), from = new Int32Array(nx * nz).fill(-1), closed = new Uint8Array(nx * nz);
  const heap = [], push = (k, f) => { heap.push([f, k]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  gS[s] = 0; push(s, 0);
  const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  let found = false, guard = 0;
  while (heap.length && guard++ < 200000) {
    const [, k] = pop();
    if (closed[k]) continue; closed[k] = 1;
    if (k === t) { found = true; break; }
    const i = k % nx, j = (k / nx) | 0;
    const x = WORLD.minX + i * PF_CELL, z = WORLD.minZ + j * PF_CELL;
    for (const [di, dj, c] of D) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const n = b * nx + a;
      if (!open[n] || closed[n]) continue;
      if (di && dj && (!open[j * nx + a] || !open[b * nx + i])) continue; // 모서리 끼어 가기 금지
      if (Math.abs(h[n] - h[k]) > 1.6) continue; // 벽·절벽
      const xn = WORLD.minX + a * PF_CELL, zn = WORLD.minZ + b * PF_CELL;
      const st = onStairs(xn, zn);
      if (roleKey === 'junho' && st && !onStairs(x, z)) continue;
      let cost = c * PF_CELL;
      if (st) cost *= roleKey === 'oksun' ? 6 : 2;
      if (roleKey === 'oksun') cost *= isShaded(xn, zn, picks) ? 0.6 : 1.5; // 할머니: 그늘길을 더 좋아해요
      const ng = gS[k] + cost;
      if (ng < gS[n]) { gS[n] = ng; from[n] = k; push(n, ng + Math.hypot(a - ti, b - tj) * PF_CELL); }
    }
  }
  if (!found) return null;
  const pts = [];
  for (let k = t; k >= 0; k = from[k]) pts.push([WORLD.minX + (k % nx) * PF_CELL, WORLD.minZ + ((k / nx) | 0) * PF_CELL]);
  pts.reverse();
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return { pts, len };
}

// ───────── 엔딩용 가상 시뮬레이션: 주민이 실제 길로 '최선을 다해' 걸었을 때의 결과 ─────────
// 게임 판정(PlaySim)을 그대로 써서, 화면의 엔딩·한 달 후 결과가 실제 판정과 어긋나지 않게 해요.
function walkTo(s, x, z, r, maxSec = 600) {
  const path = findPath(s.x, s.z, x, z, s.roleKey, s.picks);
  if (!path) return false;
  const dt = 0.1;
  let i = 1, t = 0;
  while (!s.outcome && t < maxSec) {
    if (Math.hypot(s.x - x, s.z - z) <= r) return true;
    const [px, pz] = path.pts[Math.min(i, path.pts.length - 1)];
    let dx = px - s.x, dz = pz - s.z;
    const L = Math.hypot(dx, dz);
    if (L < 0.8 && i < path.pts.length - 1) { i++; continue; }
    if (L < 0.01) { dx = x - s.x; dz = z - s.z; }
    const l2 = Math.hypot(dx, dz) || 1;
    const bx = s.x, bz = s.z;
    s.step(dt, { x: dx / l2, z: dz / l2 });
    if (s.roleKey === 'oksun' && s.benchNearby() && s.heat > 50) s.restOnBench();
    if (Math.hypot(s.x - bx, s.z - bz) < 1e-4 && !s.counseling) { // 막혔으면 다음 점으로
      i++; if (i >= path.pts.length) return false;
    }
    t += dt;
  }
  return Math.hypot(s.x - x, s.z - z) <= r;
}
export function autoRun(roleIndex, picks = []) {
  const s = new PlaySim(roleIndex, picks);
  const k = s.roleKey;
  const goStop = () => { const sp = s.stopPlace; if (walkTo(s, sp.x, sp.z, sp.r * 0.4)) { if (s.canWaitForBus()) s.waitForBus(); s.advance(0.5); } };
  if (k === 'sora') {
    const c = PLACES.counsel;
    walkTo(s, c.x, c.z, c.r * 0.6);
    if (!s.outcome && s.counselOptions().includes('full')) s.counselAction('full');
    if (!s.outcome) goStop();
  } else if (k === 'oksun') {
    const t = picks.includes('hall') ? PLACES.hall : PLACES.shelter;
    walkTo(s, t.x, t.z, t.r * 0.6, 900);
  } else {
    goStop();
  }
  let guard = 0;
  while (!s.outcome && guard++ < 400) s.advance(0.5);
  return { role: k, goals: s.outcome ? s.outcome.goals : s.goalStates(), status: s.outcome?.status, barriers: s.barriers.map(b => ({ place: b.place, text: b.text, tag: b.tag })), boarded: !!s.boarded, trail: s.trail.map(t => t.text) };
}
