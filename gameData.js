// Shared game data and deterministic village scenario engine for <막차가 떠나기 전에>
// Works in both browser ES modules and Node.js (server.mjs / verification scripts).

export const CORE_QUESTION = '마을에 건강자원이 있다면, 누구나 이용할 수 있다고 말할 수 있을까?';

export const NOTICE_BANNER = {
  title: '운행 중단 예정 공고',
  body: '지난달 오후 4시 20분 버스 탑승 기록 0명. 다음 주부터 운행 중단 예정.',
  quote: '“저는 매주 그 버스를 타려고 뛰었는데요.” — 소라',
  setting: '전남 무안을 모티브로 한 가상 농촌 마을 · 금요일 오후'
};

export const PHASES = [
  {
    id: 'lobby',
    time: '0~5분',
    label: '공고 확인 · 입장',
    shortTitle: '막차 폐지 공고와 탑승 기록 0명 제시',
    teacherCue: '정류장 공고(탑승 기록 0명)와 소라의 말을 함께 읽고, 왜 기록이 0명이었는지 첫 생각을 물어보세요. 학생들이 입장하면 다음 단계를 여세요.',
    studentCue: '공고문을 읽고 내 주민 카드를 확인하세요. 선생님이 시작하면 마을이 열립니다.'
  },
  {
    id: 'first',
    time: '5~13분',
    label: '주민별 첫 플레이',
    shortTitle: '주민별 첫 플레이 (기본 마을)',
    teacherCue: '각 모둠의 소라·옥순 할머니·준호가 기본 마을을 직접 걸어보며 막힌 지점과 이유를 기록하도록 안내하세요.',
    studentCue: '시간표와 길을 확인하며 내 주민의 오후를 직접 살아보고, 이동 기록을 제출하세요.'
  },
  {
    id: 'council',
    time: '13~23분',
    label: '대면 주민회의',
    shortTitle: '대면 주민회의와 개선안 제출',
    teacherCue: '교실에서 얼굴을 보고 세 주민의 경험을 나눈 뒤, 모둠 대표 1명이 조건 2가지와 근거 1문장을 제출하도록 안내하세요.',
    studentCue: '같은 모둠 친구들과 결과를 공유하고, 바꿀 조건 2가지와 근거 한 문장을 정해 제출하세요.'
  },
  {
    id: 'replay',
    time: '23~31분',
    label: '옆 모둠 재플레이',
    shortTitle: '옆 모둠 마을 재플레이 (1→2→3→4→1)',
    teacherCue: '제출한 안이 고정되었습니다. 옆 모둠이 바꾼 마을을 같은 주민으로 다시 체험하고, 달라진 점과 남은 장벽을 전하게 하세요.',
    studentCue: '옆 모둠이 바꾼 마을을 직접 걸어보고, 상대 모둠에 달라진 점 하나와 아직 남은 장벽 하나를 전하세요.'
  },
  {
    id: 'final',
    time: '31~39분',
    label: '학급 주민회의',
    shortTitle: '학급 주민회의와 시범 운영안 결정',
    teacherCue: '각 개선안의 체험 결과와 남은 장벽을 함께 비교하며 학급 시범 운영안을 결정하세요. 필요하면 모둠 최종 수정안을 제출할 수 있습니다.',
    studentCue: '상대 모둠이 보내준 피드백을 확인하고, 학급 토의를 거쳐 필요하면 최종 수정안을 제출하세요.'
  },
  {
    id: 'school',
    time: '39~45분',
    label: '학교 건강권 제안',
    shortTitle: '우리 학교 건강권 제안 카드 작성',
    teacherCue: '우리 학교의 건강자원과 접근 장벽, 확인 방법, 제안 대상을 카드로 작성하고 수업을 마무리하세요.',
    studentCue: '우리 학교에서 이용하기 어려운 건강자원과 확인 방법, 개선 제안을 짧게 적어 제출하세요.'
  }
];

export const PHASE_IDS = PHASES.map(p => p.id);

export const POLICIES = {
  late: {
    id: 'late',
    label: '막차 20분 늦추기',
    short: '막차 16:40',
    effect: '정류장 막차 시간이 16:20에서 16:40으로 20분 늦춰집니다.',
    badgeColor: '#e07a5f'
  },
  stop: {
    id: 'stop',
    label: '정류장을 계단 없는 곳으로 옮기기',
    short: '계단 없는 새 정류장',
    effect: '정류장이 계단 없는 주택가 앞 평지로 옮겨집니다.',
    badgeColor: '#3d9970'
  },
  hall: {
    id: 'hall',
    label: '마을회관을 추가 쉼터로 열기',
    short: '마을회관 쉼터 개방',
    effect: '주택가 바로 옆 마을회관이 시원한 무더위쉼터로 열립니다.',
    badgeColor: '#8e63b5'
  },
  shade: {
    id: 'shade',
    label: '햇볕길에 그늘과 벤치 마련하기',
    short: '햇볕길 그늘·벤치',
    effect: '나무가 없던 햇볕길에 시원한 그늘막·나무·벤치가 생깁니다.',
    badgeColor: '#d99b26'
  }
};

export const POLICY_IDS = Object.keys(POLICIES);

export const ROLES = [
  {
    id: 0,
    key: 'sora',
    name: '소라',
    badge: '산호색 가방 · 크림 토끼',
    species: 'bunny',
    accentColor: '#ff7468',
    furColor: '#fff4e0',
    tagBg: '#ffe6e1',
    healthResource: '학교 상담실 (마음 건강 상담)과 귀가 버스',
    goal: '상담을 16:30까지 끝까지 받고 막차로 귀가하기',
    shortGoal: '상담 끝까지 받고 귀가',
    story: '방과 후 학교 상담실에서 16:30까지 상담을 받고, 마을버스를 타고 집으로 돌아가고 싶어요.',
    startNode: 'school',
    targetNodes: ['counsel', 'stop']
  },
  {
    id: 1,
    key: 'oksun',
    name: '옥순 할머니',
    badge: '연하늘 모자 · 밤색 곰',
    species: 'bear',
    accentColor: '#5da9d6',
    furColor: '#8c5a3c',
    tagBg: '#e2f2fc',
    healthResource: '무더위쉼터 (또는 개방된 마을회관)',
    goal: '한낮의 뙤약볕을 피해 시원한 무더위쉼터에서 쉬기',
    shortGoal: '무더위쉼터에서 쉬기',
    story: '무더운 금요일 오후, 더위를 피할 쉼터로 가려 해요. 햇볕 아래 오래 걷기 힘들어요.',
    startNode: 'home',
    targetNodes: ['shelter', 'hall']
  },
  {
    id: 2,
    key: 'junho',
    name: '준호',
    badge: '초록 조끼 · 주황 여우',
    species: 'fox',
    accentColor: '#48a162',
    furColor: '#f08738',
    tagBg: '#e3f5e8',
    healthResource: '보건지소 (1차 진료 · 건강 관리)',
    goal: '보호자와 함께 계단을 피해 보건지소에 가기',
    shortGoal: '보호자와 보건지소 가기',
    story: '보호자와 함께 보건지소 진료를 받으러 가야 해요. 높은 계단길은 지나기 어려워요.',
    startNode: 'home',
    targetNodes: ['clinic']
  }
];

// Coordinates in 3D diorama world space: X (-9.5..+9.5, West..East), Z (-6.5..+6.5, North..South)
export const VILLAGE_NODES = {
  school: {
    id: 'school',
    name: '학교',
    x: -6.8,
    z: 0.3,
    color: '#ffbe7b',
    roofColor: '#df7b54',
    desc: '방과 후 소라가 출발하는 무안 중학교'
  },
  counsel: {
    id: 'counsel',
    name: '상담실',
    x: -5.3,
    z: -3.7,
    color: '#f8b9c8',
    roofColor: '#d96b88',
    desc: '방과 후 16:00~16:30 마음 건강 상담이 열리는 곳'
  },
  shelter: {
    id: 'shelter',
    name: '무더위쉼터',
    x: -6.4,
    z: 4.3,
    color: '#a3db8e',
    roofColor: '#4d925c',
    desc: '폭염 때 주민이 더위를 피해 쉴 수 있는 쉼터'
  },
  stop: {
    id: 'stop',
    name: '정류장',
    x: -0.3,
    z: 0.4,
    color: '#82dec7',
    roofColor: '#3a9b85',
    desc: '마을 중앙 정류장 (기본 막차 16:20)'
  },
  newstop: {
    id: 'newstop',
    name: '새 정류장',
    x: 3.3,
    z: 4.4,
    color: '#73dbc2',
    roofColor: '#2d8f79',
    desc: '계단 없는 주택가 앞 평지로 옮겨진 정류장'
  },
  clinic: {
    id: 'clinic',
    name: '보건지소',
    x: 1.5,
    z: -4.4,
    color: '#95cdf2',
    roofColor: '#4a85b8',
    desc: '마을 주민이 진료를 받는 공공 보건지소'
  },
  stairs: {
    id: 'stairs',
    name: '계단길',
    x: 3.5,
    z: -1.1,
    color: '#e8d7b2',
    roofColor: '#bfa476',
    desc: '주택가에서 중앙 정류장으로 가는 가파른 계단 구간'
  },
  lane: {
    id: 'lane',
    name: '햇볕길',
    x: 2.9,
    z: 2.2,
    color: '#fce186',
    roofColor: '#d9a734',
    desc: '한낮 햇볕이 그대로 내리쬐는 길'
  },
  home: {
    id: 'home',
    name: '주택가',
    x: 6.6,
    z: 2.8,
    color: '#ffc999',
    roofColor: '#cf7955',
    desc: '옥순 할머니와 준호가 사는 마을 주택가'
  },
  hall: {
    id: 'hall',
    name: '마을회관',
    x: 7.2,
    z: -1.2,
    color: '#d9b0e8',
    roofColor: '#8d5ea6',
    desc: '주택가 바로 옆 마을회관 (기본은 닫힘)'
  }
};

// Explicit 3D path polylines so walking animation and rendered roads align 100%
export const PATH_CURVES = {
  'school->counsel': [[-6.8, 0.3], [-6.2, -1.7], [-5.3, -3.7]],
  'counsel->stop': [[-5.3, -3.7], [-3.2, -1.6], [-0.3, 0.4]],
  'counsel->newstop': [[-5.3, -3.7], [-3.0, -1.2], [-0.3, 0.4], [1.4, 2.8], [3.3, 4.4]],
  'home->hall': [[6.6, 2.8], [7.0, 0.8], [7.2, -1.2]],
  'hall->home': [[7.2, -1.2], [7.0, 0.8], [6.6, 2.8]],
  'home->lane': [[6.6, 2.8], [4.8, 2.5], [2.9, 2.2]],
  'lane->stop': [[2.9, 2.2], [1.3, 1.3], [-0.3, 0.4]],
  'lane->newstop': [[2.9, 2.2], [3.1, 3.3], [3.3, 4.4]],
  'home->newstop': [[6.6, 2.8], [5.1, 3.9], [3.3, 4.4]],
  'home->stairs': [[6.6, 2.8], [5.1, 0.8], [3.5, -1.1]],
  'stairs->stop_detour': [[3.5, -1.1], [5.2, -3.1], [4.1, -4.9], [0.2, -2.5], [-0.3, 0.4]],
  'stop->shelter': [[-0.3, 0.4], [-3.2, 2.6], [-6.4, 4.3]],
  'newstop->shelter': [[3.3, 4.4], [-1.5, 4.7], [-6.4, 4.3]],
  'stop->clinic': [[-0.3, 0.4], [0.6, -2.0], [1.5, -4.4]],
  'newstop->clinic': [[3.3, 4.4], [0.5, 2.0], [-0.3, 0.4], [0.6, -2.0], [1.5, -4.4]],
  'stop->home_bus': [[-0.3, 0.4], [2.9, 2.2], [6.6, 2.8]],
  'newstop->home_bus': [[3.3, 4.4], [5.1, 3.9], [6.6, 2.8]]
};

export function getCurve(fromId, toId, variant = '') {
  const key = variant ? `${fromId}->${toId}_${variant}` : `${fromId}->${toId}`;
  if (PATH_CURVES[key]) return PATH_CURVES[key];
  const rev = `${toId}->${fromId}`;
  if (PATH_CURVES[rev]) return [...PATH_CURVES[rev]].reverse();
  const a = VILLAGE_NODES[fromId];
  const b = VILLAGE_NODES[toId];
  return [[a.x, a.z], [b.x, b.z]];
}

export function formatTime(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getBusMinutes(picks = []) {
  return picks.includes('late') ? 16 * 60 + 40 : 16 * 60 + 20;
}

export function getActiveStopId(picks = []) {
  return picks.includes('stop') ? 'newstop' : 'stop';
}

/**
 * Creates a fresh interactive play session for a resident under the given policy picks.
 * Students make real choices via 3D map clicks, buttons, or keyboard keys 1/2/3.
 */
export function createPlaySession(roleIndex, picks = []) {
  const role = ROLES[roleIndex] ?? ROLES[0];
  const cleanPicks = Array.isArray(picks) ? picks.filter(p => POLICY_IDS.includes(p)) : [];
  const busMin = getBusMinutes(cleanPicks);
  const activeStop = getActiveStopId(cleanPicks);

  if (role.id === 0) {
    // 소라
    return {
      roleIndex: 0,
      picks: cleanPicks,
      node: 'school',
      stage: 'start',
      timeMin: 15 * 60 + 50,
      busMin,
      activeStop,
      heat: 0,
      busState: 'waiting', // 'waiting' | 'boarded' | 'missed'
      trail: [{ node: 'school', timeMin: 15 * 60 + 50, label: '학교 출발' }],
      prompt: '방과 후 16:00부터 상담실 예약이 있어요. 먼저 상담실로 가 볼까요?',
      outcome: null,
      lastCurve: null,
      lastMode: 'walk'
    };
  }

  if (role.id === 1) {
    // 옥순 할머니
    return {
      roleIndex: 1,
      picks: cleanPicks,
      node: 'home',
      stage: 'start',
      timeMin: 15 * 60 + 55,
      busMin,
      activeStop,
      heat: 1, // 0..3 (3 = overheat)
      visitedHallClosed: false,
      restedInShade: false,
      busState: 'waiting',
      trail: [{ node: 'home', timeMin: 15 * 60 + 55, label: '주택가 출발' }],
      prompt: cleanPicks.includes('hall')
        ? '낮 기온 35°C의 무더운 오후예요. 가까운 마을회관에 불이 켜져 있네요! 어느 길로 가 볼까요?'
        : cleanPicks.includes('stop')
          ? '낮 기온 35°C예요. 주택가 바로 앞에 새 정류장이 생겼어요. 쉼터로 갈 길을 골라 보세요.'
          : '낮 기온 35°C의 무더운 오후예요. 쉴 수 있는 곳을 찾아 출발해 보세요.',
      outcome: null,
      lastCurve: null,
      lastMode: 'walk'
    };
  }

  // 준호
  return {
    roleIndex: 2,
    picks: cleanPicks,
    node: 'home',
    stage: 'start',
    timeMin: 16 * 60 + 0,
    busMin,
    activeStop,
    heat: 0,
    busState: 'waiting',
    trail: [{ node: 'home', timeMin: 16 * 60 + 0, label: '주택가 출발 (보호자와 동행)' }],
    prompt: cleanPicks.includes('stop')
      ? '보호자와 함께 보건지소에 가야 해요. 주택가 앞에 계단 없는 새 정류장이 있어요!'
      : '보호자와 함께 보건지소에 가야 해요. 정류장 방향(계단길)으로 먼저 이동해 보세요.',
    outcome: null,
    lastCurve: null,
    lastMode: 'walk'
  };
}

/**
 * Returns the list of currently available actions for the play session.
 * Each action has:
 * - id: action identifier
 * - targetNode: 3D node id that highlights & can be clicked on the map
 * - label: button label
 * - sublabel: short hint (time / consequence cue)
 * - badge: short label shown on 3D node tag
 * - shortcut: '1' | '2' | '3'
 */
export function getAvailableActions(session) {
  if (!session || session.outcome) return [];
  const { roleIndex, stage, picks, activeStop, busMin } = session;
  const busStr = formatTime(busMin);
  const stopName = VILLAGE_NODES[activeStop].name;

  if (roleIndex === 0) {
    // 소라
    if (stage === 'start') {
      return [
        {
          id: 'go_counsel',
          targetNode: 'counsel',
          label: '상담실로 이동',
          sublabel: '16:00 상담 시작 (종료 16:30)',
          badge: '이동 가능',
          shortcut: '1'
        }
      ];
    }
    if (stage === 'in_counsel') {
      return [
        {
          id: 'finish_counsel',
          targetNode: 'counsel',
          label: '상담을 16:30까지 끝까지 받기',
          sublabel: `16:30 종료 후 ${stopName} 이동 (막차 ${busStr})`,
          badge: '16:30까지 상담',
          shortcut: '1'
        },
        {
          id: 'leave_early',
          targetNode: activeStop,
          label: `상담을 중간에 멈추고 ${stopName}으로 뛰기`,
          sublabel: `16:12 출발 → ${busStr} 막차 탑승 시도`,
          badge: '지금 뛰어가기',
          shortcut: '2'
        }
      ];
    }
    if (stage === 'counsel_done') {
      return [
        {
          id: 'go_stop_after_counsel',
          targetNode: activeStop,
          label: `${stopName}으로 이동`,
          sublabel: `상담 종료 16:30 · 막차 ${busStr}`,
          badge: '정류장 가기',
          shortcut: '1'
        }
      ];
    }
    return [];
  }

  if (roleIndex === 1) {
    // 옥순 할머니
    if (stage === 'start') {
      const actions = [];
      if (picks.includes('stop')) {
        actions.push({
          id: 'go_newstop',
          targetNode: 'newstop',
          label: '주택가 앞 새 정류장으로 이동',
          sublabel: '짧은 평지 길 (5분) → 무더위쉼터행 버스',
          badge: '가까운 정류장',
          shortcut: String(actions.length + 1)
        });
      }
      actions.push({
        id: 'go_lane',
        targetNode: 'lane',
        label: picks.includes('shade') ? '그늘이 생긴 햇볕길로 이동' : '햇볕길로 이동 (정류장 방향)',
        sublabel: picks.includes('shade') ? '그늘·벤치 있음 · 정류장 방향' : '그늘 없음 · 낮 기온 35°C',
        badge: picks.includes('shade') ? '그늘 벤치 길' : '정류장 방향',
        shortcut: String(actions.length + 1)
      });
      if (!session.visitedHallClosed || picks.includes('hall')) {
        actions.push({
          id: 'go_hall',
          targetNode: 'hall',
          label: picks.includes('hall') ? '열린 마을회관(추가 쉼터)으로 이동' : '가까운 마을회관 확인하기',
          sublabel: picks.includes('hall') ? '집에서 3분 · 시원한 추가 쉼터 개방' : '집에서 3분 · 열려 있는지 확인',
          badge: picks.includes('hall') ? '열린 쉼터' : '확인해 보기',
          shortcut: String(actions.length + 1)
        });
      }
      return actions;
    }
    if (stage === 'hall_closed') {
      return [
        {
          id: 'back_home_from_hall',
          targetNode: 'home',
          label: '주택가로 돌아가 다른 길 찾기',
          sublabel: '마을회관이 닫혀 있어 쉼터로 가야 해요',
          badge: '되돌아가기',
          shortcut: '1'
        }
      ];
    }
    if (stage === 'at_lane_hot') {
      return [
        {
          id: 'search_shade',
          targetNode: 'lane',
          label: '햇볕길에서 쉴 그늘·벤치 찾아보기',
          sublabel: '잠시라도 쉬어야 정류장까지 갈 수 있어요',
          badge: '쉴 곳 찾기',
          shortcut: '1'
        },
        {
          id: 'push_to_stop_hot',
          targetNode: activeStop,
          label: `쉬지 않고 ${stopName}까지 걸어 보기`,
          sublabel: '그늘 없이 계속 걷기 (더위 위험)',
          badge: '계속 걷기',
          shortcut: '2'
        }
      ];
    }
    if (stage === 'at_lane_shade') {
      return [
        {
          id: 'rest_on_bench',
          targetNode: 'lane',
          label: '그늘 벤치에서 5분 쉬어가기',
          sublabel: '체력을 회복하고 정류장으로 이동해요',
          badge: '벤치 휴식',
          shortcut: '1'
        }
      ];
    }
    if (stage === 'rested_on_lane') {
      return [
        {
          id: 'go_stop_from_lane',
          targetNode: activeStop,
          label: `${stopName}으로 이동해 쉼터행 버스 타기`,
          sublabel: `체력 회복 완료 · 막차 ${busStr}`,
          badge: '버스 타기',
          shortcut: '1'
        }
      ];
    }
    if (stage === 'at_stop_for_shelter') {
      return [
        {
          id: 'ride_to_shelter',
          targetNode: 'shelter',
          label: '버스를 타고 무더위쉼터로 이동',
          sublabel: '시원한 무더위쉼터 도착',
          badge: '쉼터 도착',
          shortcut: '1'
        }
      ];
    }
    return [];
  }

  // 준호
  if (stage === 'start') {
    if (picks.includes('stop')) {
      return [
        {
          id: 'go_newstop_junho',
          targetNode: 'newstop',
          label: '계단 없는 새 정류장으로 이동',
          sublabel: '주택가 앞 평지 (7분) · 보호자와 안전하게 이동',
          badge: '계단 없는 길',
          shortcut: '1'
        }
      ];
    }
    return [
      {
        id: 'go_stairs',
        targetNode: 'stairs',
        label: '정류장 방향(계단길)으로 이동',
        sublabel: '중앙 정류장으로 이어지는 길 (5분)',
        badge: '이동 가능',
        shortcut: '1'
      }
    ];
  }
  if (stage === 'at_stairs') {
    return [
      {
        id: 'take_detour',
        targetNode: 'stop',
        label: '계단을 피해 우회길로 돌아 정류장 가기',
        sublabel: `완만한 우회길 (+22분 소요 · 막차 ${busStr})`,
        badge: '우회길로 이동',
        shortcut: '1'
      },
      {
        id: 'stop_at_stairs',
        targetNode: 'stairs',
        label: '계단 앞에서 더 이상 가지 못하고 멈추기',
        sublabel: '계단을 오르기 어려워 여기서 멈춰요',
        badge: '여기서 멈춤',
        shortcut: '2'
      }
    ];
  }
  if (stage === 'at_stop_for_clinic') {
    return [
      {
        id: 'ride_to_clinic',
        targetNode: 'clinic',
        label: '버스를 타고 보건지소로 이동',
        sublabel: '보호자와 함께 진료 받으러 가기',
        badge: '보건지소 도착',
        shortcut: '1'
      }
    ];
  }
  return [];
}

/**
 * Applies a chosen action id to a session and returns the updated session.
 */
export function applyPlayAction(session, actionId) {
  const next = structuredClone(session);
  const { roleIndex, picks, activeStop, busMin } = next;
  const busStr = formatTime(busMin);
  const stopName = VILLAGE_NODES[activeStop].name;

  // --- 소라 ---
  if (roleIndex === 0) {
    if (actionId === 'go_counsel') {
      next.lastCurve = getCurve('school', 'counsel');
      next.lastMode = 'walk';
      next.node = 'counsel';
      next.stage = 'in_counsel';
      next.timeMin = 16 * 60 + 12;
      next.trail.push({ node: 'counsel', timeMin: next.timeMin, label: '상담 진행 중 (종료 16:30)' });
      next.prompt = `지금은 16:12이에요. 상담은 16:30에 끝나고, ${stopName} 막차는 ${busStr}예요. 어떻게 할까요?`;
      return next;
    }
    if (actionId === 'finish_counsel') {
      next.lastCurve = null;
      next.lastMode = 'stay';
      next.node = 'counsel';
      next.stage = 'counsel_done';
      next.timeMin = 16 * 60 + 30;
      next.trail.push({ node: 'counsel', timeMin: next.timeMin, label: '상담 끝까지 완료 (16:30)' });
      next.prompt = `16:30에 상담을 끝까지 마쳤어요! 이제 ${stopName}으로 가서 막차(${busStr})를 확인해 보세요.`;
      return next;
    }
    if (actionId === 'leave_early') {
      const walkMin = activeStop === 'newstop' ? 7 : 5;
      next.lastCurve = getCurve('counsel', activeStop);
      next.lastMode = 'walk';
      next.node = activeStop;
      next.stage = 'done';
      next.timeMin = 16 * 60 + 12 + walkMin;
      next.busState = 'boarded';
      next.trail.push({ node: activeStop, timeMin: next.timeMin, label: `상담 중도 중단 후 ${stopName} 도착` });
      next.outcome = {
        status: 'partial',
        arrived: false,
        headline: '귀가 버스는 탔지만, 상담을 중간에 멈추고 나와야 했어요.',
        detail: picks.includes('late')
          ? `16:12에 급히 나와 ${formatTime(next.timeMin)}에 도착했어요. 그런데 막차가 16:40이라 상담을 끝까지 받고도 탈 수 있었어요!`
          : `16:20 막차를 놓치지 않으려고 상담을 18분 남기고 뛰어나왔어요. 귀가는 했지만 마음 건강 상담을 끝까지 이용하지 못했어요.`,
        resource: ROLES[0].healthResource,
        stopNode: 'counsel',
        barrierPlace: '상담실 (16:12 중도 중단)',
        defaultReason: picks.includes('late')
          ? '막차가 16:40으로 늦춰진 것을 확인하지 않고 상담을 일찍 멈췄어요.'
          : '16:20 막차를 타려고 16:30까지인 상담을 끝까지 받지 못했어요.'
      };
      next.prompt = next.outcome.headline;
      return next;
    }
    if (actionId === 'go_stop_after_counsel') {
      const walkMin = activeStop === 'newstop' ? 7 : 5;
      next.lastCurve = getCurve('counsel', activeStop);
      next.lastMode = 'walk';
      next.node = activeStop;
      next.stage = 'done';
      next.timeMin = 16 * 60 + 30 + walkMin; // 16:35 or 16:37
      const caught = next.timeMin <= busMin;
      if (caught) {
        next.busState = 'boarded';
        next.trail.push({ node: activeStop, timeMin: next.timeMin, label: `${stopName} 도착 · ${busStr} 막차 탑승` });
        next.outcome = {
          status: 'completed',
          arrived: true,
          headline: `상담을 16:30까지 끝까지 마치고, ${busStr} 막차를 타고 안전하게 귀가했어요.`,
          detail: `상담 종료 후 ${formatTime(next.timeMin)}에 ${stopName}에 도착해 ${busStr} 막차를 여유 있게 탔어요.`,
          resource: ROLES[0].healthResource,
          stopNode: activeStop,
          barrierPlace: '막힘 없이 이용 완료',
          defaultReason: `막차가 ${busStr}로 늦춰져 상담을 끝까지 마치고도 귀가할 수 있었어요.`
        };
      } else {
        next.busState = 'missed';
        next.trail.push({ node: activeStop, timeMin: next.timeMin, label: `${stopName} 도착 · ${busStr} 막차 이미 출발` });
        next.outcome = {
          status: 'blocked',
          arrived: false,
          headline: `상담은 16:30까지 마쳤지만, ${busStr} 귀가 버스를 놓쳐 집에 가지 못했어요.`,
          detail: `상담을 끝내고 ${formatTime(next.timeMin)}에 ${stopName}에 도착했을 때 ${busStr} 막차는 이미 떠난 뒤였어요. (그래서 탑승 기록은 0명으로 남았어요.)`,
          resource: ROLES[0].healthResource,
          stopNode: activeStop,
          barrierPlace: `${stopName} (${busStr} 막차 출발 후)`,
          defaultReason: `상담 종료(16:30)보다 막차(${busStr})가 빨라 상담을 마치면 귀가 버스를 탈 수 없어요.`
        };
      }
      next.prompt = next.outcome.headline;
      return next;
    }
  }

  // --- 옥순 할머니 ---
  if (roleIndex === 1) {
    if (actionId === 'go_hall') {
      next.lastCurve = getCurve('home', 'hall');
      next.lastMode = 'walk';
      next.node = 'hall';
      next.timeMin += 3;
      if (picks.includes('hall')) {
        next.stage = 'done';
        next.heat = 0;
        next.trail.push({ node: 'hall', timeMin: next.timeMin, label: '열린 마을회관(추가 쉼터) 도착' });
        next.outcome = {
          status: 'completed',
          arrived: true,
          headline: '가까운 마을회관이 추가 쉼터로 열려, 햇볕길을 지나지 않고 바로 시원하게 쉬었어요.',
          detail: '주택가에서 걸어서 3분 거리의 마을회관이 시원하게 개방되어 버스를 타지 않고도 안전하게 더위를 피했어요.',
          resource: ROLES[1].healthResource,
          stopNode: 'hall',
          barrierPlace: '막힘 없이 이용 완료 (열린 마을회관)',
          defaultReason: '집 근처 마을회관이 추가 쉼터로 열려 뜨거운 햇볕길을 걷지 않고 쉴 수 있었어요.'
        };
        next.prompt = next.outcome.headline;
      } else {
        next.stage = 'hall_closed';
        next.visitedHallClosed = true;
        next.trail.push({ node: 'hall', timeMin: next.timeMin, label: '마을회관 확인 (닫혀 있음)' });
        next.prompt = '마을회관 문이 잠겨 있어요. 평소에는 무더위쉼터로 열지 않아 들어갈 수 없어요.';
      }
      return next;
    }
    if (actionId === 'back_home_from_hall') {
      next.lastCurve = getCurve('hall', 'home');
      next.lastMode = 'walk';
      next.node = 'home';
      next.stage = 'start';
      next.timeMin += 3;
      next.trail.push({ node: 'home', timeMin: next.timeMin, label: '주택가로 되돌아옴' });
      next.prompt = '다시 주택가로 돌아왔어요. 이제 쉼터로 가는 다른 길을 선택해 보세요.';
      return next;
    }
    if (actionId === 'go_newstop') {
      next.lastCurve = getCurve('home', 'newstop');
      next.lastMode = 'walk';
      next.node = 'newstop';
      next.stage = 'at_stop_for_shelter';
      next.timeMin += 5;
      next.heat = 1;
      next.trail.push({ node: 'newstop', timeMin: next.timeMin, label: '주택가 앞 새 정류장 도착' });
      next.prompt = `주택가 바로 앞 새 정류장에 금방 도착했어요! (${formatTime(next.timeMin)}) 버스를 타고 무더위쉼터로 가세요.`;
      return next;
    }
    if (actionId === 'go_lane') {
      next.lastCurve = getCurve('home', 'lane');
      next.lastMode = 'walk';
      next.node = 'lane';
      next.timeMin += 7;
      if (picks.includes('shade')) {
        next.stage = 'at_lane_shade';
        next.heat = 2;
        next.trail.push({ node: 'lane', timeMin: next.timeMin, label: '햇볕길 도착 (그늘·벤치 발견)' });
        next.prompt = '햇볕길 한가운데에 시원한 그늘과 벤치가 마련되어 있어요! 잠시 쉬어갈까요?';
      } else {
        next.stage = 'at_lane_hot';
        next.heat = 3;
        next.trail.push({ node: 'lane', timeMin: next.timeMin, label: '햇볕길 도착 (35°C · 그늘 없음)' });
        next.prompt = '한낮 햇볕이 그대로 내리쬐어 어지러워요. 주변에 잠시 쉬어 갈 그늘이나 벤치가 있는지 살펴보세요.';
      }
      return next;
    }
    if (actionId === 'search_shade' || actionId === 'push_to_stop_hot') {
      next.lastCurve = null;
      next.lastMode = 'stay';
      next.node = 'lane';
      next.stage = 'done';
      next.timeMin += 4;
      next.heat = 3;
      next.trail.push({ node: 'lane', timeMin: next.timeMin, label: '햇볕길에서 이동 중단 (그늘·벤치 없음)' });
      next.outcome = {
        status: 'blocked',
        arrived: false,
        headline: '햇볕길에 그늘과 벤치가 없어 더위를 버티지 못하고 정류장까지 가지 못했어요.',
        detail: actionId === 'push_to_stop_hot'
          ? '그늘 없이 정류장까지 걸어 보려 했지만, 35°C 뙤약볕에 어지럼증이 심해져 더 나아가지 못했어요.'
          : '햇볕길 어디에도 앉아서 쉴 벤치나 나무 그늘이 없어 정류장까지 가기 전에 멈춰야 했어요.',
        resource: ROLES[1].healthResource,
        stopNode: 'lane',
        barrierPlace: '햇볕길 (그늘·벤치 없음)',
        defaultReason: '정류장으로 가는 햇볕길에 그늘과 벤치가 없어 무더위 속에서 이동할 수 없었어요.'
      };
      next.prompt = next.outcome.headline;
      return next;
    }
    if (actionId === 'rest_on_bench') {
      next.lastCurve = null;
      next.lastMode = 'stay';
      next.node = 'lane';
      next.stage = 'rested_on_lane';
      next.timeMin += 5;
      next.heat = 1;
      next.restedInShade = true;
      next.trail.push({ node: 'lane', timeMin: next.timeMin, label: '햇볕길 그늘 벤치에서 휴식' });
      next.prompt = `그늘 벤치에서 5분 쉬고 숨을 돌렸어요! 이제 ${stopName}으로 이동해 버스를 탈 수 있어요.`;
      return next;
    }
    if (actionId === 'go_stop_from_lane') {
      next.lastCurve = getCurve('lane', activeStop);
      next.lastMode = 'walk';
      next.node = activeStop;
      next.stage = 'at_stop_for_shelter';
      next.timeMin += 5;
      next.trail.push({ node: activeStop, timeMin: next.timeMin, label: `${stopName} 도착 (버스 탑승 가능)` });
      next.prompt = `${formatTime(next.timeMin)}에 ${stopName}에 안전하게 도착했어요! 버스를 타고 무더위쉼터로 이동하세요.`;
      return next;
    }
    if (actionId === 'ride_to_shelter') {
      next.lastCurve = getCurve(next.node, 'shelter');
      next.lastMode = 'bus';
      const fromStop = next.node;
      next.node = 'shelter';
      next.stage = 'done';
      next.timeMin += 6;
      next.heat = 0;
      next.busState = 'boarded';
      next.trail.push({ node: 'shelter', timeMin: next.timeMin, label: '무더위쉼터 도착' });
      const viaNewStop = fromStop === 'newstop' && !next.restedInShade;
      next.outcome = {
        status: 'completed',
        arrived: true,
        headline: viaNewStop
          ? '주택가 가까운 새 정류장에서 바로 버스를 타고 무더위쉼터에 도착했어요.'
          : '햇볕길의 그늘과 벤치에서 쉬어 간 덕분에 버스를 타고 무더위쉼터에 도착했어요.',
        detail: viaNewStop
          ? '긴 햇볕길을 지나지 않고 집 앞 새 정류장에서 바로 버스를 타서 시원한 무더위쉼터에 안전하게 도착했어요.'
          : '햇볕길 중간의 그늘 벤치에서 체력을 회복한 뒤 정류장에서 버스를 타고 무더위쉼터에 도착했어요.',
        resource: ROLES[1].healthResource,
        stopNode: 'shelter',
        barrierPlace: '막힘 없이 이용 완료 (무더위쉼터)',
        defaultReason: viaNewStop
          ? '정류장이 주택가 가까운 곳으로 옮겨져 긴 햇볕길을 피하고 쉼터에 갈 수 있었어요.'
          : '햇볕길에 그늘과 벤치가 생겨 쉬어가며 정류장과 쉼터까지 이동할 수 있었어요.'
      };
      next.prompt = next.outcome.headline;
      return next;
    }
  }

  // --- 준호 ---
  if (roleIndex === 2) {
    if (actionId === 'go_newstop_junho') {
      next.lastCurve = getCurve('home', 'newstop');
      next.lastMode = 'walk';
      next.node = 'newstop';
      next.stage = 'at_stop_for_clinic';
      next.timeMin += 7; // 16:07
      next.trail.push({ node: 'newstop', timeMin: next.timeMin, label: '계단 없는 새 정류장 도착' });
      next.prompt = `계단 없는 평지 길로 16:07에 새 정류장에 도착했어요! 막차(${busStr})를 타고 보건지소로 이동하세요.`;
      return next;
    }
    if (actionId === 'go_stairs') {
      next.lastCurve = getCurve('home', 'stairs');
      next.lastMode = 'walk';
      next.node = 'stairs';
      next.stage = 'at_stairs';
      next.timeMin += 5; // 16:05
      next.trail.push({ node: 'stairs', timeMin: next.timeMin, label: '계단길 도착 (직접 통과 불가)' });
      next.prompt = `정류장으로 가는 길에 높은 계단이 있어요. 보호자와 함께 오르기 어려워요. 완만한 우회길로 돌아가면 22분이 더 걸려요. (막차 ${busStr})`;
      return next;
    }
    if (actionId === 'stop_at_stairs') {
      next.lastCurve = null;
      next.lastMode = 'stay';
      next.node = 'stairs';
      next.stage = 'done';
      next.trail.push({ node: 'stairs', timeMin: next.timeMin, label: '계단길 앞에서 이동 중단' });
      next.outcome = {
        status: 'blocked',
        arrived: false,
        headline: '정류장 가는 길의 높은 계단 때문에 보호자와 함께 지나가지 못했어요.',
        detail: '계단 없는 정류장이 없어 보건지소로 가는 버스를 타러 갈 수 없었어요.',
        resource: ROLES[2].healthResource,
        stopNode: 'stairs',
        barrierPlace: '계단길 (계단 장벽)',
        defaultReason: '정류장 가는 길에 높은 계단이 있어 보호자와 함께 이동할 수 없었어요.'
      };
      next.prompt = next.outcome.headline;
      return next;
    }
    if (actionId === 'take_detour') {
      next.lastCurve = getCurve('stairs', 'stop', 'detour');
      next.lastMode = 'walk';
      next.node = 'stop';
      next.timeMin += 22; // 16:27
      const caught = next.timeMin <= busMin;
      if (caught) {
        next.stage = 'at_stop_for_clinic';
        next.trail.push({ node: 'stop', timeMin: next.timeMin, label: `우회길 통과 · 정류장 도착 (${formatTime(next.timeMin)})` });
        next.prompt = `우회길로 멀리 돌아 16:27에 도착했어요! 다행히 막차가 ${busStr}로 늦춰져 버스를 탈 수 있어요.`;
      } else {
        next.stage = 'done';
        next.busState = 'missed';
        next.trail.push({ node: 'stop', timeMin: next.timeMin, label: `우회길 통과 · 정류장 도착 (${busStr} 막차 놓침)` });
        next.outcome = {
          status: 'blocked',
          arrived: false,
          headline: `계단길을 피해 우회길로 돌아갔지만, 16:27에 도착해 ${busStr} 막차가 이미 떠난 뒤였어요.`,
          detail: '계단 없는 우회길로 22분이나 돌아 정류장에 도착했지만, 16:20 막차는 이미 출발해 보건지소에 가지 못했어요.',
          resource: ROLES[2].healthResource,
          stopNode: 'stop',
          barrierPlace: `계단길 우회 → 정류장 (${busStr} 막차 놓침)`,
          defaultReason: '정류장 앞 계단을 피해 우회길로 돌아가는 사이 16:20 막차가 떠나 보건지소에 못 갔어요.'
        };
        next.prompt = next.outcome.headline;
      }
      return next;
    }
    if (actionId === 'ride_to_clinic') {
      const fromStop = next.node;
      next.lastCurve = getCurve(fromStop, 'clinic');
      next.lastMode = 'bus';
      next.node = 'clinic';
      next.stage = 'done';
      next.timeMin += 9;
      next.busState = 'boarded';
      next.trail.push({ node: 'clinic', timeMin: next.timeMin, label: '보건지소 도착' });
      const usedNewStop = fromStop === 'newstop';
      next.outcome = {
        status: usedNewStop ? 'completed' : 'completed_with_burden',
        arrived: true,
        headline: usedNewStop
          ? '계단이 없는 새 정류장에서 보호자와 함께 버스를 타고 보건지소에 도착했어요.'
          : `계단길을 피해 우회길로 돌아갔지만, 막차가 ${busStr}로 늦춰져 버스를 타고 보건지소에 도착했어요.`,
        detail: usedNewStop
          ? '주택가 앞 평지 새 정류장에서 계단 없이 바로 버스를 타고 제시간에 보건지소 진료를 받을 수 있었어요.'
          : '늦춰진 막차 덕분에 보건지소에는 도착했지만, 계단길은 그대로여서 여전히 22분이나 우회해야 하는 부담이 남았어요.',
        resource: ROLES[2].healthResource,
        stopNode: 'clinic',
        barrierPlace: usedNewStop ? '막힘 없이 이용 완료 (보건지소)' : '도착 완료 (남은 장벽: 계단 우회길)',
        defaultReason: usedNewStop
          ? '정류장이 계단 없는 곳으로 옮겨져 보호자와 함께 편하게 버스를 탈 수 있었어요.'
          : '막차가 16:40으로 늦춰져 도착했지만, 계단길 때문에 여전히 우회길로 멀리 돌아가야 했어요.'
      };
      next.prompt = next.outcome.headline;
      return next;
    }
  }

  return next;
}

// ───────── 5-1 주민회의 예산 (게임용 가상 수치 · 실제 정책 비용 아님) ─────────
export const BUDGET = 100;
export const POLICY_COST = { late: 40, stop: 50, hall: 30, shade: 35 };
export const POLICY_HELPS = {
  late: ['소라(방과 후 상담 학생)', '늦게 끝나는 학생·주민'],
  stop: ['준호(휠체어 이용)', '무릎이 아픈 어르신·유모차'],
  hall: ['옥순 할머니', '집에 냉방이 어려운 어르신'],
  shade: ['옥순 할머니', '햇볕길을 걷는 모든 주민']
};
export const POLICY_CONSIDER = {
  late: '운전기사 근무 시간과 운영비가 늘어요. 정류장까지 가는 길의 계단 문제는 그대로예요.',
  stop: '새 정류장이 학교에서는 더 멀어질 수 있어요. 막차 시간은 그대로예요.',
  hall: '회관을 관리할 사람과 전기료가 필요해요. 회관까지 가는 길의 더위는 그대로예요.',
  shade: '나무가 자라고 그늘이 충분해지기까지 시간이 걸려요. 쉼터가 없는 문제는 남아요.'
};
export function planCost(list = []) { return list.reduce((a, p) => a + (POLICY_COST[p] || 0), 0); }
