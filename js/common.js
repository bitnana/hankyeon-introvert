// TV(호스트)와 휴대폰(참가자)이 함께 쓰는 도구 모음

export const CONFIG = Object.assign(
  { prefix: 'hankyeon-introvert-', maxPlayers: 8, peer: null, adminPassword: '' },
  window.INTRO_CONFIG || {},
);

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** 사용자가 입력한 글자를 화면에 넣기 전에 반드시 거친다. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export function cleanText(s, max) {
  return [...String(s ?? '').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
}

/** 글자 길이에 따라 크기 단계를 고른다. steps: [[최대 글자 수, 클래스], …] */
export function sizeClass(text, steps) {
  const n = [...String(text)].length;
  for (const [max, cls] of steps) if (n <= max) return cls;
  return steps[steps.length - 1][1];
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ───────────────────────── 모임 내용 ─────────────────────────
/** 하단 고정 바의 원터치 리액션 6개 */
export const REACTIONS = [
  { e: '🤭', l: '격공' },
  { e: '🔋', l: '배터리방전' },
  { e: '😂', l: '빵터짐' },
  { e: '👏', l: '박수' },
  { e: '👀', l: '흥미진진' },
  { e: '🏠', l: '집에가고싶다' },
];

/**
 * 회차: 1부 화면은 같고 오프닝·2부·마무리만 다르다. cats 는 '랜덤 추천'이 먼저 보는 카테고리.
 * 회차 A는 2부 빙고를 휴대폰으로 하고(js/bingo.js), 마무리는 입력 없이 인사 화면만 띄운다.
 * 회차 B는 마무리에서 익명 한 줄(closing)을 받는다.
 */
export const SESSIONS = {
  A: { name: '공감 빙고편', part2: '비밀의 공통점 빙고', cats: ['A', 'B', 'D'] },
  B: { name: '조용한 게임편', part2: '조용한 그림·협동 게임', closing: '오늘 게임 명장면·키워드 한 줄', closingHint: '예) 아무 말 없이 다 통했던 그 카드', cats: ['B', 'C'] },
};

export const CATS = {
  A: '내향인 일상·배터리 공감',
  B: '소소한 취향·밸런스',
  C: '상상력·감성 한 줄',
  D: '모임·관계·가벼운 호기심',
};
export const TYPES = { choice: '객관식', balance: '밸런스', text: '주관식' };
const TYPE_BY_LABEL = { 객관식: 'choice', 밸런스: 'balance', 주관식: 'text' };

export const Q_TEXT_MAX = 60; // 질문
export const OPT_MAX = 24; // 보기 하나
export const ANSWER_MAX = 40; // 주관식 답·(회차 B) 마무리 한 줄
export const CHAT_MAX = 60; // 채팅 한 줄
export const DB_MAX = 300; // 문항 DB 최대 개수
export const BALANCE_DEFAULT_TEXT = '둘 중 하나만 고른다면?';

/** 문항 하나를 검사해서 쓸 수 있는 모양으로 돌려준다. 문제가 있으면 { err } */
export function checkQuestion(q) {
  const cat = String(q.cat || '').toUpperCase();
  const type = q.type;
  if (!CATS[cat]) return { err: '카테고리는 A·B·C·D 중 하나예요' };
  if (!TYPES[type]) return { err: '유형을 알 수 없어요' };
  let text = String(q.text ?? '').replace(/\s+/g, ' ').trim();
  const opts = (Array.isArray(q.opts) ? q.opts : []).map((o) => String(o ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!text && type === 'balance') text = BALANCE_DEFAULT_TEXT;
  if (!text) return { err: '질문이 비어 있어요' };
  if ([...text].length > Q_TEXT_MAX) return { err: `질문은 ${Q_TEXT_MAX}자까지예요` };
  if (opts.some((o) => [...o].length > OPT_MAX)) return { err: `보기는 하나에 ${OPT_MAX}자까지예요` };
  if (new Set(opts).size !== opts.length) return { err: '같은 보기가 두 번 있어요' };
  if (type === 'choice' && (opts.length < 2 || opts.length > 5)) return { err: '객관식 보기는 2~5개예요' };
  if (type === 'balance' && opts.length !== 2) return { err: '밸런스는 보기가 딱 2개예요 (A vs B)' };
  return { q: { cat, type, text, opts: type === 'text' ? [] : opts } };
}

/**
 * 붙여넣은 여러 줄을 문항으로 읽는다. 한 줄에 하나:
 *   질문 | 보기1 / 보기2 / 보기3      → 객관식
 *   질문 | A vs B   (또는 그냥 A vs B) → 밸런스
 *   질문                               → 주관식
 * 줄 앞에 [A] 또는 A. 처럼 카테고리를, "객관식 |" 처럼 유형을 적어도 된다. 없으면 defCat / 모양으로 정한다.
 * items: [{ cat, type, text, opts }], bad: [{ line, text, why }]
 */
export function parseQuestionsText(text, defCat = 'A') {
  const items = [];
  const bad = [];
  const seen = new Set();
  String(text || '').split('\n').forEach((raw, i) => {
    let line = raw.replace(/\s+/g, ' ').trim();
    if (!line || line.startsWith('#')) return;
    let cat = defCat;
    const m = line.match(/^\[([A-Da-d])\]\s*[.:|]?\s*(.+)$/) || line.match(/^([A-Da-d])\s*[.):|]\s+(.+)$/);
    if (m) { cat = m[1].toUpperCase(); line = m[2].trim(); }
    let parts = line.split('|').map((x) => x.trim()).filter(Boolean);
    let type = null;
    const ti = parts.slice(0, 2).findIndex((x) => TYPE_BY_LABEL[x]);
    if (ti >= 0) { type = TYPE_BY_LABEL[parts[ti]]; parts = parts.filter((_, k) => k !== ti); }
    const vs = /\s+vs\.?\s+/i;
    let q;
    if (parts.length === 1) {
      if (vs.test(parts[0]) && type !== 'text') q = { type: 'balance', text: '', opts: parts[0].split(vs) };
      else q = { type: type || 'text', text: parts[0], opts: [] };
    } else if (parts.length === 2) {
      if (vs.test(parts[1])) q = { type: 'balance', text: parts[0], opts: parts[1].split(vs) };
      else q = { type: 'choice', text: parts[0], opts: parts[1].split('/') };
    } else {
      return bad.push({ line: i + 1, text: line, why: '"|" 는 질문과 보기 사이에 한 번만 써요' });
    }
    if (type && type !== q.type) return bad.push({ line: i + 1, text: line, why: `${TYPES[type]}인데 보기 모양이 달라요` });
    const r = checkQuestion({ ...q, cat });
    if (r.err) return bad.push({ line: i + 1, text: line, why: r.err });
    const key = r.q.type + '|' + r.q.text + '|' + r.q.opts.join('/');
    if (seen.has(key)) return;
    seen.add(key);
    items.push(r.q);
  });
  return { items, bad };
}

// ───────────────────────── 연결 ─────────────────────────
export const peerId = (code) => CONFIG.prefix + code;

/** PeerJS 연결 객체를 만든다. id를 주면 그 이름으로(호스트), 안 주면 임의 이름으로(참가자). */
export function newPeer(id) {
  const opts = Object.assign({ debug: 1 }, CONFIG.peer || {});
  return id ? new window.Peer(id, opts) : new window.Peer(opts);
}

let wakeLock = null;
/** 화면이 꺼지지 않게 한다(지원하는 브라우저에서만). */
export async function keepAwake() {
  try {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    if (wakeLock && !wakeLock.released) return;
    wakeLock = await navigator.wakeLock.request('screen');
  } catch {
    /* 지원하지 않거나 거절된 경우 그냥 넘어간다 */
  }
}

/** 조용히 내리는 눈(배경 장식). */
export function letItSnow(count) {
  if (document.getElementById('snow')) return;
  const box = document.createElement('div');
  box.id = 'snow';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < count; i++) {
    const f = document.createElement('i');
    const size = 0.5 + Math.random() * 0.8;
    const dur = 16 + Math.random() * 16;
    f.style.cssText = `left:${(Math.random() * 100).toFixed(1)}%;--s:${size.toFixed(2)};--drift:${(Math.random() * 6 - 3).toFixed(1)}vw;animation-duration:${dur.toFixed(1)}s;animation-delay:-${(Math.random() * dur).toFixed(1)}s;opacity:${(0.35 + Math.random() * 0.4).toFixed(2)}`;
    box.appendChild(f);
  }
  document.body.prepend(box);
}
