// 2부 '비밀의 공통점 빙고'(회차 A)에서 TV와 휴대폰이 함께 쓰는 것
// 규칙: 3~4명이 한 조. 조원 모두가 "나도 그래!"라고 동의하는 사실만 3×3 칸에 적는다.
// 칸은 기록러 한 명이 적고, 말로 물어본 뒤 '모두 동의 ✅'로 확정한다. 힌트 카드는 조원 누구나 뽑는다.

export const CELL_MAX = 24; // 빙고 칸 하나(기본 힌트 카드가 그대로 들어가는 길이)
export const HINT_MAX = 40; // 힌트 카드 한 장
export const HINTS_MAX = 300; // 힌트 카드 최대 장수

/** 기본 힌트 카드 50장. 관리자 화면 "준비 → 빙고 힌트 카드"에서 추가·수정·삭제·붙여넣기 할 수 있다. */
export const HINTS = [
  '전화보다 문자가 편하다',
  '약속이 취소되면 살짝 좋다',
  '사람 만나고 오면 혼자 충전 시간이 필요하다',
  '단톡방은 주로 읽기만 한다',
  '모르는 번호 전화는 안 받는다',
  '식당에서 직원 부르기가 어렵다',
  '엘리베이터에 아는 사람 있으면 다음 거 탄다',
  '알람을 여러 개 맞춘다',
  '엘리베이터 닫힘 버튼을 꼭 누른다',
  '자기 전에 휴대폰을 한 시간 넘게 본다',
  '이어폰 없이는 밖에 못 나간다',
  '집에 오면 바로 편한 옷으로 갈아입는다',
  '아침은 안 먹는 편이다',
  '매운 음식을 잘 먹는다',
  '메뉴 고르는 데 오래 걸린다',
  '단골 메뉴만 시킨다',
  '민트초코를 좋아한다',
  '혼밥이 편하다',
  '하루 종일 집 밖에 안 나간 날이 있다',
  '드라마를 한 번에 몰아 본다',
  '같은 영화·드라마를 여러 번 본다',
  '쉬는 날 계획이 없어야 좋다',
  '사진첩에 사진이 1만 장 넘는다',
  '배터리가 20% 아래면 불안하다',
  '안 읽은 알림 숫자가 신경 쓰인다',
  '휴대폰 무음 모드가 기본이다',
  '올해 새로 시작한 게 있다',
  '올해 혼자 여행이나 혼밥에 도전했다',
  '올해 운동을 시작했다가 쉬었다',
  '새해 계획을 세우는 편이다',
  '고양이파다',
  '강아지파다',
  '여름보다 겨울이 좋다',
  '비 오는 날을 좋아한다',
  '노래방 가면 발라드를 부른다',
  '플레이리스트를 직접 만든다',
  '책을 사 놓고 안 읽은 게 있다',
  '장바구니에 담아 두고 안 산 게 있다',
  '택배 오는 날이 제일 설렌다',
  '계획형이다',
  '즉흥형이다',
  '미리 가서 기다리는 편이다',
  '길을 잘 잃는다',
  '혼잣말을 자주 한다',
  '거절을 잘 못한다',
  '칭찬받으면 어색하다',
  '낯가림이 있지만 친해지면 말이 많다',
  '생일을 조용히 보내고 싶다',
  '사진 찍히는 게 어색하다',
  '잠들기 전 오늘 한 말을 곱씹는다',
];

/** 빙고 줄 8개: 가로 3 · 세로 3 · 대각선 2 (칸 번호 0~8) */
export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

/** 확정된 칸으로 완성된 줄의 번호들(LINES 의 몇 번째인지) */
export const doneLines = (cells) => LINES.map((l, k) => (l.every((i) => cells[i] && cells[i].ok) ? k : -1)).filter((k) => k >= 0);

/** 판 하나의 진행 상황 */
export function boardStats(cells) {
  const list = Array.isArray(cells) ? cells : [];
  const lines = doneLines(list);
  return {
    written: list.filter(Boolean).length,
    ok: list.filter((c) => c && c.ok).length,
    stars: list.filter((c) => c && c.own).length,
    lines,
    inLine: new Set(lines.flatMap((k) => LINES[k])),
  };
}

const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const len = (s) => [...s].length;

/** 힌트 카드 한 장을 검사한다. 문제가 있으면 { err } */
export function checkHint(text) {
  const t = tidy(text);
  if (!t) return { err: '카드 내용이 비어 있어요' };
  if (len(t) > HINT_MAX) return { err: `카드는 한 장에 ${HINT_MAX}자까지예요` };
  return { t };
}

/**
 * 붙여넣은 글을 힌트 카드로 읽는다. 한 줄에 한 장(" / " 로 이어 쓴 것도 나눈다).
 * 줄 앞의 번호·글머리(1. 2) - • ·)는 떼고, # 으로 시작하는 줄과 같은 카드는 건너뛴다.
 * items: [카드…], bad: [{ line, text, why }]
 */
export function parseHints(text) {
  const items = [];
  const bad = [];
  const seen = new Set();
  String(text || '').split('\n').forEach((raw, i) => {
    if (raw.trim().startsWith('#')) return;
    for (const part of raw.split(/\s+\/\s+/)) {
      const t = tidy(part).replace(/^(?:[-•·*▪▫◦]|\(?\d{1,3}[.)])\s*/, '').trim();
      if (!t) continue;
      const r = checkHint(t);
      if (r.err) { bad.push({ line: i + 1, text: t, why: r.err }); continue; }
      if (seen.has(r.t)) continue;
      seen.add(r.t);
      items.push(r.t);
    }
  });
  return { items, bad };
}
