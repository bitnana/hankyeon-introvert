// 한켠 내향인 소셜링 · TV(호스트) 화면
// 이 화면이 방(4자리 코드)을 열고, 휴대폰이 PeerJS로 붙는다. 진행 상태는 모두 여기(G)에 있다.
// 응답은 익명: TV에는 누가 무엇을 골랐는지 절대 보이지 않는다.
import {
  CONFIG, $, $$, esc, cleanText, sizeClass, shuffle, peerId, newPeer, keepAwake, letItSnow,
  REACTIONS, SESSIONS, CATS, TYPES, ANSWER_MAX, CHAT_MAX, DB_MAX, Q_TEXT_MAX, OPT_MAX, checkQuestion, parseQuestionsText,
} from './common.js';
import { ANIMALS, ADJS, avatar, isAnimal } from './avatars.js';
import { relayListen, relayOk } from './relay.js';
import { HINTS, HINTS_MAX, HINT_MAX, CELL_MAX, boardStats, checkHint, parseHints } from './bingo.js';

const DEF = window.INTRO_QUESTIONS || { questions: [], sets: { A: [], B: [] } };
const SAVE_KEY = 'introvert-host-v1';
const CONTENT_KEY = 'introvert-content-v1'; // 관리자가 고친 문항 DB·회차별 5문항·빙고 힌트 카드(리셋·새 방에도 남는다)
const PHOTO_KEY = 'introvert-photo-v1'; // 회차 B 오프닝 사진(이 브라우저에만)
const SAVE_MAX_AGE = 8 * 60 * 60 * 1000;
const CHAT_KEEP = 200;
const CHAT_SHOW = 60;
const REC_GRACE = 10000; // 기록러가 끊긴 지 이만큼 지나야 다른 조원이 이어받을 수 있다(잠깐 끊긴 것은 기다린다)

let G = null;
const conns = new Map(); // 참가자 id → PeerJS 연결
const pending = new Set(); // 아직 입장 전(닉네임·아바타 고르는 중)인 연결
const offers = new Map(); // 휴대폰 key → { nick, av } 지금 보여 주고 있는 닉네임
const rate = new Map(); // 참가자 id → { chatAt, rx: [시각…] } 연타 제한
let peer = null;
let netOk = false;
let dynKey = '';
let floatCount = 0;

const makeCode = () => String(1000 + Math.floor(Math.random() * 9000));
/** 리셋 회차 표시. 방을 새로 만들거나 '참가자 전체 리셋'을 할 때마다 새 값이 된다. */
const newEpoch = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function freshState(code) {
  return {
    v: 1, code, nextId: 1,
    epoch: newEpoch(), // 휴대폰에 저장된 값과 다르면 그 휴대폰은 옛 기록을 지우고 처음부터 입장한다
    step: 0, // steps() 의 몇 번째인지
    session: 'A', // 회차 A(공감 빙고편) / B(조용한 게임편)
    started: false,
    players: [], // { id, key, nick, av, connected, lastSeen }
    survey: null, // { sig, qs, answers: [{id: 값}], order: [[id…]], shown: [n] }
    groups: null, // [[id…], [id…]]
    closing: { answers: {}, order: [], shown: 0 }, // 회차 B 마무리 한 줄
    bingo: null, // 회차 A 2부 빙고: { boards: [{ rec, cells: [null | { t, own, ok }], hint, hintBy, hintN, seen }], show: { g, hl } }
    chat: [], // { id, pid, nick, av, text, hid, ph }
    chatSeq: 1,
    reacts: REACTIONS.map(() => 0), // 지금 단계에서 받은 리액션 수
  };
}

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (!s || s.v !== 1 || Date.now() - s.savedAt > SAVE_MAX_AGE) return null;
    return s;
  } catch {
    return null;
  }
}
function save() {
  try {
    G.savedAt = Date.now();
    localStorage.setItem(SAVE_KEY, JSON.stringify(G));
  } catch { /* 저장 공간이 없으면 넘어간다 */ }
}

const P = (id) => G.players.find((p) => p.id === id);
const connected = () => G.players.filter((p) => p.connected);

// ───────────────────────── 문항 DB·회차별 5문항(관리자가 고칠 수 있다) ─────────────────────────
function loadCustom() {
  try {
    const v = JSON.parse(localStorage.getItem(CONTENT_KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
let custom = loadCustom();
let savedT = null;
function saveCustom() {
  try { localStorage.setItem(CONTENT_KEY, JSON.stringify(custom)); } catch { tvToast('저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.'); return; }
  const el = $('#edSaved');
  el.textContent = '저장됨 ✓';
  el.classList.add('on');
  clearTimeout(savedT);
  savedT = setTimeout(() => { el.textContent = '이 브라우저에 자동 저장돼요'; el.classList.remove('on'); }, 1600);
}
const validDb = (a) => Array.isArray(a) && a.every((q) => q && typeof q.id === 'string' && !checkQuestion(q).err);
/** 문항 DB: 관리자가 고친 것이 있으면 그것, 없으면 기본 40문항 */
const db = () => (validDb(custom.qs) ? custom.qs : DEF.questions);
const Q = (id) => db().find((q) => q.id === id);
const closed = (q) => q.type !== 'text'; // 객관식·밸런스(조 편성에 쓰는 문항)
/** 회차 s 에 고른 문항 id(순서대로). 지워진 문항은 빠진다. */
function setIds(s) {
  const ids = custom.sets && Array.isArray(custom.sets[s]) ? custom.sets[s] : (DEF.sets[s] || []);
  return [...new Set(ids)].filter((id) => Q(id));
}
const setQs = (s) => setIds(s).map(Q);
function setCount(s) {
  const qs = setQs(s);
  return { closed: qs.filter(closed).length, text: qs.filter((q) => !closed(q)).length };
}
const setOk = (s) => { const c = setCount(s); return c.closed === 3 && c.text === 2; };

/** 랜덤 추천: 객관식·밸런스 3 + 주관식 2. 회차의 추천 카테고리(A회차=A·B·D, B회차=B·C)에서 먼저 고른다. */
function recommend(s) {
  const prefer = SESSIONS[s].cats;
  const take = (n, isClosed) => {
    const out = [];
    const cands = shuffle(db().filter((q) => closed(q) === isClosed));
    const pref = cands.filter((q) => prefer.includes(q.cat));
    for (const q of pref) if (out.length < n && !out.some((x) => x.cat === q.cat)) out.push(q); // 카테고리가 겹치지 않게 먼저
    for (const q of pref) if (out.length < n && !out.includes(q)) out.push(q);
    for (const q of cands) if (out.length < n && !out.includes(q)) out.push(q);
    return out;
  };
  const c = take(3, true);
  const t = take(2, false);
  return [c[0], c[1], t[0], c[2], t[1]].filter(Boolean).map((q) => q.id);
}

/** 문항을 고치기 전에 기본 문항을 내 것으로 복사해 둔다. */
function ownDb() {
  const sets = { A: setIds('A'), B: setIds('B') };
  if (!validDb(custom.qs)) custom.qs = DEF.questions.map((q) => ({ ...q, opts: [...q.opts] }));
  custom.sets = sets;
  return custom.qs;
}
const newId = () => 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// 2부 빙고 힌트 카드: 관리자가 고친 것이 있으면 그것, 없으면 기본 50장
const validHints = (a) => Array.isArray(a) && a.length > 0 && a.every((t) => typeof t === 'string' && !checkHint(t).err);
const hints = () => (validHints(custom.hints) ? custom.hints : HINTS);
/** 카드를 고치기 전에 기본 카드를 내 것으로 복사해 둔다. */
function ownHints() {
  if (!validHints(custom.hints)) custom.hints = [...HINTS];
  return custom.hints;
}

let photo = '';
try { photo = localStorage.getItem(PHOTO_KEY) || ''; } catch { /* 무시 */ }

// ───────────────────────── 진행 단계 ─────────────────────────
// 로비 → (회차 B만) 오프닝 → 설문(문항마다 응답 받기 → 결과 공개) → 조 편성 → 휴식·2부 안내
//   → 회차 A: 2부 빙고(진행 → 빙고판 공개) → 마무리 인사(입력 없음)
//   → 회차 B: 마무리 한 줄(받기 → 카드 공개) → 끝인사
// 회차 A는 오프닝 화면이 없다(인사만 하고 바로 설문). 회차 B는 사진을 보고 채팅에 단어 하나.
const hasOpening = () => G.session === 'B';
const hasBingo = () => G.session === 'A';
function steps() {
  const n = G.survey ? G.survey.qs.length : 5;
  const a = [{ ph: 'lobby' }];
  if (hasOpening()) a.push({ ph: 'opening' });
  for (let i = 0; i < n; i++) a.push({ ph: 'survey', qi: i, st: 'collect' }, { ph: 'survey', qi: i, st: 'reveal' });
  a.push({ ph: 'groups' }, { ph: 'break' });
  if (hasBingo()) a.push({ ph: 'bingo', st: 'play' }, { ph: 'bingo', st: 'reveal' });
  else a.push({ ph: 'closing', st: 'collect' }, { ph: 'closing', st: 'reveal' });
  a.push({ ph: 'bye' });
  return a;
}
const cur = () => { const a = steps(); return a[Math.max(0, Math.min(G.step, a.length - 1))]; };

/** 로비에서 고른 회차의 5문항을 이번 모임용으로 굳힌다. 문항이 바뀌었으면 응답도 새로 받는다. */
function prepare() {
  const s = G.session;
  if (!setOk(s)) {
    tvToast(`회차 ${s} 문항이 아직 5개가 아니에요. "준비"에서 객관식·밸런스 3 + 주관식 2를 골라 주세요.`);
    return false;
  }
  const qs = setQs(s).map((q) => ({ id: q.id, cat: q.cat, type: q.type, text: q.text, opts: [...q.opts] }));
  const sig = JSON.stringify([s, qs]);
  if (!G.survey || G.survey.sig !== sig) {
    G.survey = { sig, qs, answers: qs.map(() => ({})), order: qs.map(() => null), shown: qs.map(() => 0) };
    G.groups = null;
    G.closing = { answers: {}, order: [], shown: 0 };
    G.bingo = null;
  }
  G.started = true;
  return true;
}

const answered = (qi) => G.players.filter((p) => G.survey.answers[qi][p.id] != null);
const closers = () => G.players.filter((p) => G.closing.answers[p.id]);
/** 주관식 카드(공개 순서대로). 누가 썼는지는 담지 않는다. */
const cards = (qi) => (G.survey.order[qi] || []).map((id) => G.survey.answers[qi][id]).filter((t) => t != null);
const closeCards = () => G.closing.order.map((id) => G.closing.answers[id]).filter(Boolean);

function go(i, back = false) {
  const a = steps();
  const from = G.step;
  G.step = Math.max(0, Math.min(i, a.length - 1));
  const s = a[G.step];
  if (s.ph === 'survey' && s.st === 'reveal' && (!back || !G.survey.order[s.qi])) {
    // 카드 순서를 섞어 누가 먼저 냈는지 알 수 없게 한다
    G.survey.order[s.qi] = shuffle(answered(s.qi).map((p) => p.id));
    G.survey.shown[s.qi] = 0;
  }
  if (s.ph === 'closing' && s.st === 'reveal' && (!back || !G.closing.order.length)) {
    G.closing.order = shuffle(closers().map((p) => p.id));
    G.closing.shown = 0;
  }
  if (['groups', 'break', 'bingo'].includes(s.ph)) ensureGroups();
  if (s.ph === 'bingo' && s.st === 'reveal' && !back) {
    // 빙고판 공개는 첫 조부터
    const B = bingo();
    B.show = { g: revealGroups()[0] ?? 0, hl: -1 };
  }
  if (G.step !== from) G.reacts = REACTIONS.map(() => 0);
  sync();
}

function start() {
  if (!prepare()) return;
  closeEditor(true);
  go(1);
}

function hostNext() {
  const s = cur();
  if (s.ph === 'lobby') return start();
  if (s.ph === 'survey' && s.st === 'reveal' && G.survey.qs[s.qi].type === 'text' && G.survey.shown[s.qi] < cards(s.qi).length) {
    G.survey.shown[s.qi]++;
    return sync();
  }
  if (s.ph === 'closing' && s.st === 'reveal' && G.closing.shown < closeCards().length) {
    G.closing.shown++;
    return sync();
  }
  if (s.ph === 'bingo' && s.st === 'reveal' && showGroup(1)) return;
  if (G.step < steps().length - 1) go(G.step + 1);
}
function hostPrev() {
  const s = cur();
  if (s.ph === 'bingo' && s.st === 'reveal' && showGroup(-1)) return;
  if (G.step > 0) go(G.step - 1, true);
}

/** 위쪽 단계 표시를 눌러 그 단계의 처음으로 바로 간다. */
function jump(ph) {
  if (cur().ph === 'lobby' && !prepare()) return;
  const i = steps().findIndex((s) => s.ph === ph);
  if (i > 0) { closeEditor(true); go(i); }
}

function showAllCards() {
  const s = cur();
  if (s.ph === 'survey' && s.st === 'reveal') G.survey.shown[s.qi] = cards(s.qi).length;
  else if (s.ph === 'closing' && s.st === 'reveal') G.closing.shown = closeCards().length;
  sync();
}

// ───────────────────────── 조 편성 ─────────────────────────
/** 객관식·밸런스에서 같은 답을 고른 문항 수 */
function similarity(a, b) {
  if (!G.survey) return 0;
  let n = 0;
  G.survey.qs.forEach((q, i) => {
    if (!closed(q)) return;
    const x = G.survey.answers[i][a];
    if (x != null && x === G.survey.answers[i][b]) n++;
  });
  return n;
}
const within = (g) => { let n = 0; for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) n += similarity(g[i], g[j]); return n; };

/**
 * 답이 비슷한 사람끼리 3~4명씩 묶는다. 4명까지는 한 조, 5~8명은 두 조(8명=4+4, 7명=4+3, 6명=3+3, 5명=3+2).
 * 두 조로 나누는 모든 경우를 보고, 조 안에서 답이 같은 쌍이 가장 많은 편성을 고른다(같은 점수면 아무거나).
 * two: 4명 이하여도 두 조로 나눈다(진행자가 '2조로 나누기'를 눌렀을 때. 4명=2+2, 3명=2+1).
 */
function makeGroups(two = false) {
  const ids = shuffle(G.players.map((p) => p.id));
  const n = ids.length;
  if (!n) return [];
  const k = two && n >= 2 ? Math.max(2, Math.ceil(n / 4)) : Math.ceil(n / 4);
  if (k === 1) return [ids];
  if (k > 2) return Array.from({ length: k }, (_, g) => ids.filter((_, i) => i % k === g)); // 정원(8명)을 넘겼을 때만: 고르게 나눈다
  const size = Math.ceil(n / 2);
  let best = null;
  let bestScore = -1;
  const walk = (start, chosen) => {
    if (chosen.length === size) {
      const rest = ids.filter((id) => !chosen.includes(id));
      const score = within(chosen) + within(rest);
      if (score > bestScore) { bestScore = score; best = [[...chosen], rest]; }
      return;
    }
    for (let i = start; i < n; i++) walk(i + 1, [...chosen, ids[i]]);
  };
  walk(0, []);
  return best;
}

/** 조가 없으면 만들고, 있으면 그사이 들어오거나 나간 사람만 맞춘다(관리자가 옮겨 둔 것은 그대로). */
function ensureGroups() {
  if (!G.groups || !G.groups.length) { G.groups = makeGroups(); return; }
  const alive = new Set(G.players.map((p) => p.id));
  G.groups = G.groups.map((g) => g.filter((id) => alive.has(id)));
  for (const p of G.players) {
    if (G.groups.some((g) => g.includes(p.id))) continue;
    G.groups.reduce((a, b) => (b.length < a.length ? b : a)).push(p.id);
  }
}
const groupOf = (id) => (G.groups ? G.groups.findIndex((g) => g.includes(id)) : -1);

/** 관리자가 한 사람을 다음 조로 옮긴다. */
function moveMember(id) {
  const gi = groupOf(id);
  if (gi < 0 || G.groups.length < 2) return;
  G.groups[gi] = G.groups[gi].filter((x) => x !== id);
  G.groups[(gi + 1) % G.groups.length].push(id);
  sync();
}

// ───────────────────────── 2부 빙고(회차 A) ─────────────────────────
// 조마다 3×3 판 하나. 칸은 기록러 한 명만 적고, 조원에게 말로 물어본 뒤 '모두 동의 ✅'로 확정한다.
// 힌트 카드는 조원 누구나 뽑고, 뽑은 카드는 그 조 모두의 휴대폰에 같이 보인다.
function bingo() {
  if (!G.bingo) G.bingo = { boards: [], show: { g: 0, hl: -1 } };
  return G.bingo;
}
/** gi조의 판(없으면 만든다). 판은 조 번호에 붙어 있어서 사람을 옮겨도 내용이 남는다. */
function board(gi) {
  const B = bingo();
  while (B.boards.length <= gi) B.boards.push(null);
  if (!B.boards[gi]) B.boards[gi] = { rec: 0, cells: Array(9).fill(null), hint: '', hintBy: 0, hintN: 0, seen: [] };
  return B.boards[gi];
}
const boardOf = (gi) => (G.bingo && G.bingo.boards[gi]) || null;
const cellsOf = (gi) => { const b = boardOf(gi); return b ? b.cells : Array(9).fill(null); };
/** gi조의 기록러 id(없거나 다른 조로 옮겨 갔으면 0) */
function recOf(gi) {
  const b = boardOf(gi);
  return b && b.rec && G.groups && G.groups[gi] && G.groups[gi].includes(b.rec) && P(b.rec) ? b.rec : 0;
}
/** 기록러가 끊긴 지 오래됐는가(다른 조원이 이어받을 수 있다) */
function recGone(gi) {
  const r = P(recOf(gi));
  return !!r && !r.connected && Date.now() - (r.lastSeen || 0) > REC_GRACE;
}
const goneNow = () => (hasBingo() && G.groups ? G.groups.map((_, gi) => (recGone(gi) ? 1 : 0)).join('') : '');
let goneKey = '';
/** 빙고판 공개에서 보여 줄 조(사람이 있거나 적어 둔 칸이 있는 조) */
function revealGroups() {
  return (G.groups || []).map((_, gi) => gi).filter((gi) => G.groups[gi].some(P) || cellsOf(gi).some(Boolean));
}
/** 빙고판 공개에서 지금 보여 주는 조(그사이 조가 바뀌어 없어졌으면 첫 조) */
function shownGroup() {
  const list = revealGroups();
  const B = bingo();
  if (list.length && !list.includes(B.show.g)) B.show = { g: list[0], hl: -1 };
  return B.show.g;
}
/** 빙고판 공개에서 다음(+1)·이전(-1) 조로 넘긴다. 더 넘길 조가 없으면 false */
function showGroup(d) {
  const list = revealGroups();
  const B = bingo();
  const at = list.indexOf(shownGroup());
  const to = at + d;
  if (at < 0 || to < 0 || to >= list.length) return false;
  B.show = { g: list[to], hl: -1 };
  sync();
  return true;
}
const anyWritten = () => !!G.bingo && G.bingo.boards.some((b) => b && b.cells.some(Boolean));

function drawHint(b, p) {
  const deck = hints();
  let pool = deck.filter((t) => !b.seen.includes(t));
  if (!pool.length) { b.seen = []; pool = deck.filter((t) => t !== b.hint); } // 다 뽑았으면 처음부터 다시
  if (!pool.length) pool = deck;
  b.hint = pool[Math.floor(Math.random() * pool.length)];
  b.seen.push(b.hint);
  b.hintBy = p.id;
  b.hintN++;
}

function onBingo(p, m) {
  if (!hasBingo() || !G.groups) return;
  const s = cur();
  const gi = groupOf(p.id);
  if (gi < 0 || !['groups', 'break', 'bingo'].includes(s.ph)) return;
  const b = board(gi);
  const rec = recOf(gi);
  if (m.a === 'rec') {
    // '내가 기록할게요': 기록러가 없거나 끊겼을 때만. 기록러 본인은 그만둘 수 있다.
    if (m.on) { if (!rec || rec === p.id || recGone(gi)) b.rec = p.id; } else if (rec === p.id) b.rec = 0;
    return sync();
  }
  if (s.ph !== 'bingo' || s.st !== 'play') return;
  if (m.a === 'draw') {
    const r = rateOf(p);
    const now = Date.now();
    if (now - (r.drawAt || 0) < 600) return; // 두 번 눌려 카드가 건너뛰지 않게
    r.drawAt = now;
    drawHint(b, p);
    return sync();
  }
  if (rec !== p.id) return send(p, stateFor(p)); // 칸은 기록러만
  const i = Number(m.i);
  if (!Number.isInteger(i) || i < 0 || i > 8) return;
  const c = b.cells[i];
  if (m.a === 'set') {
    const t = cleanText(m.text, CELL_MAX);
    if (!t) return;
    if (c && c.t === t) c.own = !!m.own;
    else b.cells[i] = { t, own: !!m.own, ok: false }; // 내용이 바뀌면 다시 동의를 받아야 한다
  } else if (m.a === 'own' && c) c.own = !!m.on;
  else if (m.a === 'ok' && c) c.ok = !!m.on;
  else if (m.a === 'clear') b.cells[i] = null;
  else return;
  sync();
}

/** 진행자가 TV에서 기록러를 정한다(이미 기록러인 사람을 누르면 비운다). */
function hostSetRec(gi, id) {
  if (!G.groups || !G.groups[gi] || !G.groups[gi].includes(id)) return;
  const b = board(gi);
  b.rec = recOf(gi) === id ? 0 : id;
  sync();
}

/** 휴대폰에 보내는 기록러 정보: 누구인지, 나인지, 내가 맡을 수 있는지 */
function recFor(p, gi) {
  const r = P(recOf(gi));
  if (!r) return { nick: '', me: false, can: true };
  return { nick: r.nick, me: r.id === p.id, can: r.id !== p.id && recGone(gi) };
}

// ───────────────────────── 통신 ─────────────────────────
// 휴대폰마다 마지막으로 보낸 화면 상태의 번호. 3초마다 보내는 ping에 실어서, 휴대폰이 상태를 놓쳤으면(예비 통로는
// 공개 중계 서버라 메시지가 드물게 빠진다) 다시 달라고 할 수 있게 한다.
const stateNo = new Map();
let stateSeq = Date.now();
function send(p, msg) {
  const c = conns.get(p.id);
  if (c && c.open) {
    if (msg.t === 'state') { msg.sv = ++stateSeq; stateNo.set(p.id, msg.sv); }
    try { c.send(msg); } catch { /* 끊긴 연결은 heartbeat가 정리한다 */ }
  }
}
const broadcast = (msg) => { for (const p of G.players) if (p.connected) send(p, msg); };

// 예비 통로(js/relay.js): 직접 연결이 안 되는 휴대폰이 공개 중계 서버를 거쳐 들어온다. 방 코드가 바뀌면 다시 연다.
let relayHost = null;
let relayCode = '';
function openRelay() {
  if (relayCode === G.code && relayHost) return;
  try {
    if (relayHost) relayHost.close();
    relayHost = null;
    relayCode = G.code;
    if (relayOk()) relayHost = relayListen(G.code, onConnection);
  } catch (e) {
    console.warn('[relay]', e);
  }
}

function openPeer(attempt = 0) {
  openRelay();
  peer = newPeer(peerId(G.code));
  const mine = peer;
  peer.on('open', () => { netOk = true; renderNet(); });
  peer.on('connection', onConnection);
  peer.on('disconnected', () => {
    if (mine !== peer) return;
    netOk = false;
    renderNet();
  });
  peer.on('error', (err) => {
    if (mine !== peer) return;
    if (err.type === 'unavailable-id') {
      peer.destroy();
      const untouched = cur().ph === 'lobby' && !G.players.length && !G.started;
      if (untouched && attempt >= 1) {
        G.code = makeCode(); // 다른 사람이 쓰는 번호면 새 번호로
        renderLobbyStatic();
        save();
        openPeer(0);
      } else if (attempt < 6) {
        setTimeout(() => openPeer(attempt + 1), 1500); // 새로고침 직후엔 예전 연결이 정리될 때까지 잠깐 걸린다
      } else {
        showBlocker('이 방이 다른 탭이나 창에서 이미 열려 있어요.', '그 창을 닫고 새로고침하거나, 새 방을 만들어 주세요.');
      }
    } else {
      console.warn('[peer]', err.type, err.message);
    }
  });
}

setInterval(() => {
  // 시그널링 서버와 끊기면 다시 붙는다(이미 연결된 참가자는 영향 없음).
  if (peer && peer.disconnected && !peer.destroyed) {
    try { peer.reconnect(); } catch { /* 다음 주기에 다시 */ }
  }
  const now = Date.now();
  for (const p of G.players) {
    if (!p.connected) continue;
    if (now - (p.lastSeen || 0) > 12000) dropConn(conns.get(p.id));
    else send(p, { t: 'ping', sv: stateNo.get(p.id) || 0 });
  }
  for (const c of pending) { try { if (c.open) c.send({ t: 'ping' }); } catch { /* 무시 */ } }
  if (goneNow() !== goneKey) sync(); // 기록러가 끊긴 지 오래되면 조원 휴대폰에 '이어받기'가 뜬다
}, 3000);

function onConnection(conn) {
  conn.on('data', (m) => {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') return onHello(conn, m);
    if (m.t === 'reroll') return onReroll(conn);
    if (m.t === 'join') return onJoin(conn, m);
    const p = P(conn._pid);
    if (!p || conns.get(p.id) !== conn) return;
    p.lastSeen = Date.now();
    switch (m.t) {
      case 'ans': onAns(p, m); break;
      case 'close': onClose(p, m); break;
      case 'bg': onBingo(p, m); break;
      case 'chat': onChat(p, m); break;
      case 'react': onReact(p, m); break;
      case 'pong': if (m.need) send(p, stateFor(p)); break; // 화면 상태를 놓친 휴대폰에 다시 보낸다
      default: break;
    }
  });
  conn.on('close', () => dropConn(conn));
  conn.on('error', () => dropConn(conn));
}

function dropConn(conn) {
  if (!conn || conn._dead) return;
  conn._dead = true;
  pending.delete(conn);
  try { conn.close(); } catch { /* 이미 닫힘 */ }
  const p = P(conn._pid);
  if (!p || conns.get(p.id) !== conn) return;
  conns.delete(p.id);
  p.connected = false;
  // 시작하기 전 로비에서 나간 사람은 자리를 비운다(닉네임도 다시 쓸 수 있다).
  if (cur().ph === 'lobby' && !G.started) removePlayer(p);
  sync();
}

function removePlayer(p) {
  const c = conns.get(p.id);
  conns.delete(p.id);
  rate.delete(p.id);
  if (c) { c._dead = true; try { c.close(); } catch { /* 무시 */ } }
  G.players = G.players.filter((x) => x !== p);
  delete G.closing.answers[p.id];
  if (G.survey) G.survey.answers.forEach((a) => { delete a[p.id]; });
  if (G.groups) G.groups = G.groups.map((g) => g.filter((id) => id !== p.id));
}

function reject(conn, reason) {
  try { conn.send({ t: 'reject', reason }); } catch { /* 무시 */ }
  conn._dead = true;
  pending.delete(conn);
  setTimeout(() => { try { conn.close(); } catch { /* 무시 */ } }, 600);
}

/** 휴대폰에게 "저장된 기록을 지우고 첫 화면으로" 를 알리고 연결을 닫는다. */
function sendReset(conn) {
  try { conn.send({ t: 'reset' }); } catch { /* 무시 */ }
  conn._dead = true;
  pending.delete(conn);
  setTimeout(() => { try { conn.close(); } catch { /* 무시 */ } }, 1000);
}

/**
 * 참가자 전체 리셋: 참가자·응답·채팅·조 편성을 모두 비우고 로비로 돌아간다.
 * 방 코드(QR), 회차 선택, 관리자가 고친 문항·사진은 그대로 둔다.
 * 연결된 휴대폰은 바로 첫 화면으로 돌아가고, 꺼져 있던 휴대폰은 다시 붙을 때 회차(epoch)가 달라서 처음부터 입장한다.
 */
function resetAll() {
  for (const c of [...conns.values(), ...pending]) sendReset(c);
  conns.clear();
  pending.clear();
  offers.clear();
  rate.clear();
  G = Object.assign(freshState(G.code), { session: G.session, nextId: G.nextId });
  $('#editor').hidden = true;
  $('#floatLayer').innerHTML = '';
  sync();
}

function openConfirm() {
  const n = G.players.length;
  $('#cfSub').innerHTML = `${n ? `지금 참가자 <b>${n}명</b>의 닉네임과 응답이 사라져요. ` : ''}방 코드 <b>${esc(G.code)}</b>와 QR, 고쳐 둔 문항·사진은 그대로예요.`;
  $('#confirm').hidden = false;
  $('#cfNo').focus(); // 엔터·스페이스바를 잘못 눌러도 취소가 되게
}
const closeConfirm = () => { $('#confirm').hidden = true; };

// 참가자 설문 QR 창: 보여 주기만 한다. 진행 단계·응답·연결은 건드리지 않는다.
// 닫기 단추에 초점을 두지 않는다: 참가자가 QR을 찍는 동안 스페이스바·리모컨을 잘못 눌러도 창이 닫히지 않게(닫기는 X·바깥·Esc).
const openSurveyQr = () => { $('#surveyQr').hidden = false; };
const closeSurveyQr = () => { $('#surveyQr').hidden = true; };

// ── 입장: 닉네임은 TV가 뽑아 준다(같은 방에서 겹치지 않게) ──
const animalOfNick = (nick) => (ANIMALS.find((a) => nick.endsWith(' ' + a.name)) || ANIMALS[0]).id;
/** 지금 쓰이고 있는 닉네임: 입장한 사람 + 고르는 중인 사람(exceptKey 본인은 뺀다) */
function takenNicks(exceptKey) {
  const live = new Set([...pending].map((c) => c._key));
  for (const k of [...offers.keys()]) if (!live.has(k)) offers.delete(k); // 떠난 휴대폰이 잡아 둔 닉네임은 푼다
  const set = new Set(G.players.map((p) => p.nick));
  for (const [k, o] of offers) if (k !== exceptKey) set.add(o.nick);
  return set;
}
/** 형용사+동물 닉네임을 하나 뽑는다. 되도록 형용사도 동물도 다른 사람과 겹치지 않게. */
function genNick(key, avoid = '') {
  const taken = takenNicks(key);
  if (avoid) taken.add(avoid);
  const adjs = shuffle(ADJS);
  const anis = shuffle(ANIMALS);
  const usedAdj = (a) => [...taken].some((n) => n.startsWith(a + ' '));
  const usedAni = (a) => [...taken].some((n) => n.endsWith(' ' + a.name));
  const freeAdj = adjs.filter((a) => !usedAdj(a));
  const freeAni = anis.filter((a) => !usedAni(a));
  if (freeAdj.length && freeAni.length) return `${freeAdj[0]} ${freeAni[0].name}`;
  for (const a of adjs) for (const b of anis) if (!taken.has(`${a} ${b.name}`)) return `${a} ${b.name}`;
  return `${adjs[0]} ${anis[0].name} ${G.nextId}`; // 240개를 다 썼을 때만
}
const hasRoom = () => G.players.length < CONFIG.maxPlayers || G.players.some((p) => !p.connected);

function sendOffer(conn, nick) {
  const o = { nick, av: animalOfNick(nick) };
  offers.set(conn._key, o);
  try { conn.send({ t: 'offer', nick: o.nick, av: o.av, epoch: G.epoch }); } catch { /* 무시 */ }
}

function onHello(conn, m) {
  const key = String(m.key || '').slice(0, 64);
  if (key.length < 8) return reject(conn, 'bad');
  // 리셋 전(또는 예전 방)의 기록으로 다시 붙으려는 휴대폰은 받지 않는다. 저장값을 지우고 처음부터 들어오게 한다.
  if (m.epoch && m.epoch !== G.epoch) return sendReset(conn);
  conn._key = key;
  const p = G.players.find((x) => x.key === key);
  if (p) return attach(conn, p); // 새로고침·재접속: 닉네임과 응답이 그대로 이어진다
  if (!hasRoom()) return reject(conn, 'full');
  pending.add(conn);
  const old = offers.get(key);
  sendOffer(conn, old && !takenNicks(key).has(old.nick) ? old.nick : genNick(key));
}

function onReroll(conn) {
  if (!pending.has(conn)) return;
  const old = offers.get(conn._key);
  sendOffer(conn, genNick(conn._key, old ? old.nick : ''));
}

function onJoin(conn, m) {
  if (!pending.has(conn)) return;
  const key = conn._key;
  const o = offers.get(key);
  if (!o) return reject(conn, 'bad');
  if (takenNicks(key).has(o.nick)) return sendOffer(conn, genNick(key)); // 그사이 누가 같은 이름으로 들어왔으면 새로 뽑아 준다
  if (G.players.length >= CONFIG.maxPlayers) {
    // 자리가 찼어도 끊긴 지 가장 오래된 자리는 내준다(같은 사람이 다른 브라우저로 다시 들어오는 경우)
    const gone = G.players.filter((x) => !x.connected).sort((a, b) => (a.lastSeen || 0) - (b.lastSeen || 0))[0];
    if (!gone) return reject(conn, 'full');
    removePlayer(gone);
  }
  const p = { id: G.nextId++, key, nick: o.nick, av: isAnimal(m.av) ? m.av : o.av, connected: false, lastSeen: 0 };
  G.players.push(p);
  offers.delete(key);
  attach(conn, p);
}

function attach(conn, p) {
  pending.delete(conn);
  const old = conns.get(p.id);
  if (old && old !== conn) {
    try { old.send({ t: 'replaced' }); } catch { /* 무시 */ }
    old._dead = true;
    setTimeout(() => { try { old.close(); } catch { /* 무시 */ } }, 300);
  }
  conns.set(p.id, conn);
  conn._pid = p.id;
  p.connected = true;
  p.lastSeen = Date.now();
  send(p, { t: 'joined', id: p.id, nick: p.nick, av: p.av, epoch: G.epoch });
  send(p, { t: 'chatlog', list: G.chat.slice(-CHAT_SHOW).map(pubChat) });
  if (G.groups) ensureGroups();
  sync();
}

// ── 응답 ──
function onAns(p, m) {
  const s = cur();
  if (s.ph !== 'survey' || s.st !== 'collect' || m.qi !== s.qi) return;
  const q = G.survey.qs[s.qi];
  let v;
  if (q.type === 'text') {
    v = cleanText(m.v, ANSWER_MAX);
    if (!v) return;
  } else {
    v = Number(m.v);
    if (!Number.isInteger(v) || v < 0 || v >= q.opts.length) return;
  }
  G.survey.answers[s.qi][p.id] = v;
  sync();
}

function onClose(p, m) {
  const s = cur();
  if (s.ph !== 'closing' || s.st !== 'collect') return;
  const v = cleanText(m.text, ANSWER_MAX);
  if (!v) return;
  G.closing.answers[p.id] = v;
  sync();
}

// ── 채팅·리액션 ──
const pubChat = (m) => ({ id: m.id, pid: m.pid, nick: m.nick, av: m.av, text: m.text, hid: !!m.hid });
const rateOf = (p) => { if (!rate.has(p.id)) rate.set(p.id, { chatAt: 0, rx: [] }); return rate.get(p.id); };

function onChat(p, m) {
  const text = cleanText(m.text, CHAT_MAX);
  if (!text) return;
  const r = rateOf(p);
  const now = Date.now();
  if (now - r.chatAt < 500) return; // 도배 방지(가볍게)
  r.chatAt = now;
  const s = cur();
  const msg = { id: G.chatSeq++, pid: p.id, nick: p.nick, av: p.av, text, hid: false, ph: s.ph === 'opening' ? 'photo' : '' };
  G.chat.push(msg);
  if (G.chat.length > CHAT_KEEP) G.chat.splice(0, G.chat.length - CHAT_KEEP);
  broadcast({ t: 'chat', m: pubChat(msg) });
  save();
  renderChat();
  if (msg.ph) render();
}

/** 호스트가 부적절한 채팅 한 줄을 가린다(다시 누르면 되돌린다). TV와 모든 휴대폰에서 함께 가려진다. */
function toggleHide(id) {
  const msg = G.chat.find((m) => m.id === id);
  if (!msg) return;
  msg.hid = !msg.hid;
  broadcast({ t: 'chathide', id: msg.id, hid: msg.hid });
  save();
  renderChat();
  render();
}

function onReact(p, m) {
  const k = Number(m.k);
  if (!Number.isInteger(k) || k < 0 || k >= REACTIONS.length) return;
  const r = rateOf(p);
  const now = Date.now();
  r.rx = r.rx.filter((t) => now - t < 3000);
  if (r.rx.length >= 12 || (r.rx.length && now - r.rx[r.rx.length - 1] < 120)) return; // 연타 제한(3초에 12번까지)
  r.rx.push(now);
  G.reacts[k]++;
  floatEmoji(k);
  renderReacts();
}

/** 리액션 이모지가 채팅 칸 아래에서 위로 떠오른다. */
function floatEmoji(k) {
  floatCount++;
  const layer = $('#floatLayer');
  if (layer.childElementCount > 60) return;
  const el = document.createElement('span');
  el.className = 'float';
  el.textContent = REACTIONS[k].e;
  el.style.cssText = `left:${(6 + Math.random() * 76).toFixed(1)}%;--sway:${(Math.random() * 5 - 2.5).toFixed(1)}rem;--sz:${(2.3 + Math.random() * 1.5).toFixed(2)}rem;animation-duration:${(2.6 + Math.random() * 1.4).toFixed(2)}s`;
  layer.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
  setTimeout(() => el.remove(), 5000);
}

// ───────────────────────── 휴대폰에 보내는 상태 ─────────────────────────
function stateFor(p) {
  const s = cur();
  const sess = SESSIONS[G.session];
  const gi = groupOf(p.id);
  const base = { t: 'state', ph: s.ph, st: s.st || '', sess: G.session, you: { id: p.id, nick: p.nick, av: p.av }, grp: gi >= 0 && ['groups', 'break', 'bingo', 'closing', 'bye'].includes(s.ph) ? gi + 1 : 0, q: null };
  const mates = () => (gi >= 0 ? G.groups[gi].map(P).filter(Boolean).map((x) => ({ nick: x.nick, av: x.av, me: x.id === p.id, rec: hasBingo() && recOf(gi) === x.id })) : []);
  if (s.ph === 'opening') {
    base.q = { kind: 'photo' };
  } else if (s.ph === 'survey') {
    const q = G.survey.qs[s.qi];
    const a = G.survey.answers[s.qi];
    base.q = { kind: 'q', qi: s.qi, total: G.survey.qs.length, type: q.type, text: q.text, opts: q.opts, mine: a[p.id] ?? null };
    if (s.st === 'reveal' && q.type !== 'text') base.q.counts = q.opts.map((_, i) => G.players.filter((x) => a[x.id] === i).length);
  } else if (s.ph === 'groups' || s.ph === 'break') {
    base.q = { kind: 'grp', no: gi + 1, brk: s.ph === 'break', part2: sess.part2, members: mates() };
    if (hasBingo() && gi >= 0) base.q.rec = recFor(p, gi); // 조가 만들어지면 기록러를 정할 수 있다
  } else if (s.ph === 'bingo') {
    const b = gi >= 0 ? board(gi) : null;
    const by = b && P(b.hintBy);
    base.q = {
      kind: 'bingo', no: gi + 1, part2: sess.part2, members: mates(),
      rec: gi >= 0 ? recFor(p, gi) : { nick: '', me: false, can: false },
      hint: b && b.hint ? { t: b.hint, n: b.hintN, by: by ? by.nick : '' } : null,
      cells: b ? b.cells.map((c) => (c ? { t: c.t, own: !!c.own, ok: !!c.ok } : null)) : Array(9).fill(null),
    };
  } else if (s.ph === 'closing') {
    base.q = { kind: 'close', prompt: sess.closing, hint: sess.closingHint, mine: G.closing.answers[p.id] ?? null };
  }
  return base;
}

function sync() {
  goneKey = goneNow();
  save();
  render();
  for (const p of G.players) if (p.connected) send(p, stateFor(p));
}

// ───────────────────────── TV 그리기 ─────────────────────────
function qrSvg(text) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 2},${r + 2}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 4} ${n + 4}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="참가 QR"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#3e2f25"/></svg>`;
}

function joinUrl() {
  const u = new URL('play.html', location.href);
  u.search = '?room=' + G.code;
  u.hash = '';
  return u.href;
}

function renderLobbyStatic() {
  const url = joinUrl();
  $('#qr').innerHTML = qrSvg(url);
  $('#code').textContent = G.code;
  $('#chipCode').textContent = G.code;
  $('#joinUrl').textContent = url.replace(/^https?:\/\//, '');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  $('#localWarn').hidden = !local;
  if (local) $('#localWarn').textContent = '⚠️ 지금 주소(localhost)는 이 컴퓨터에서만 열려요. 휴대폰으로 들어오려면 GitHub Pages 주소로 이 페이지를 여세요.';
}

const who = (p, cls = '') => `<span class="who ${cls} ${p.connected ? '' : 'off'}">${avatar(p.av)}<b>${esc(p.nick)}</b></span>`;

function qHead(label, title, sub = '') {
  return `<div class="q-head"><span class="q-label">${label}</span>
    <h2 class="q-title ${sizeClass(title, [[14, 'xl'], [24, 'lg'], [40, 'md'], [99, 'sm']])}">${esc(title)}</h2>
    ${sub ? `<p class="q-sub">${sub}</p>` : ''}</div>`;
}

/** '5/8명 응답' — 누가 했는지는 보여 주지 않고 수만 */
function countRow(n, word = '응답') {
  const total = G.players.length;
  const dots = Array.from({ length: Math.max(total, n) }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
  return `<div class="count-row"><span class="dots">${dots}</span><b class="count-n">${n}/${total}명 ${word}</b></div>`;
}

function renderLobby() {
  const slots = Array.from({ length: CONFIG.maxPlayers }, (_, i) => G.players[i]);
  const html = slots.map((p) => (p
    ? `<li class="person ${p.connected ? '' : 'off'}">${avatar(p.av)}<b>${esc(p.nick)}</b><button class="kick" data-act="kick" data-id="${p.id}" title="내보내기" aria-label="${esc(p.nick)} 내보내기">✕</button></li>`
    : '<li class="person empty"><span class="seat"></span><b>빈자리</b></li>')).join('');
  const el = $('#lobbyPeople');
  if (el._html !== html) { el._html = html; el.innerHTML = html; }
  $$('#sessSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === G.session));
  const ok = setOk(G.session);
  const chip = $('#setStatus');
  chip.className = 'set-chip ' + (ok ? 'ok' : 'bad');
  chip.textContent = (ok ? '문항 5개 준비 ✓' : '⚠️ 문항 5개를 골라 주세요') + (G.session === 'B' ? (photo ? ' · 사진 ✓' : ' · 사진 없음') : ` · 빙고 카드 ${hints().length}장`);
}

function viewOpening() {
  // 사람마다 가장 최근에 보낸 단어 하나씩(최대 8개)
  const last = new Map();
  for (const m of G.chat) if (m.ph === 'photo' && !m.hid) { last.delete(m.pid); last.set(m.pid, m); }
  const words = [...last.values()].slice(-CONFIG.maxPlayers);
  return `<div class="view v-photo">
    <div class="photo-box ${photo ? '' : 'none'}">${photo
    ? `<img src="${photo}" alt="오프닝 사진">`
    : '<p>아직 사진이 없어요</p><button class="btn btn-line" data-act="photo-pick">🖼 사진 고르기</button><small>이 TV 브라우저에만 저장돼요</small>'}</div>
    <div class="photo-side">
      <span class="q-label">오프닝</span>
      <h2 class="q-title md">사진을 보고 떠오르는 단어 하나</h2>
      <p class="q-sub">채팅에 단어 하나만 톡. 정답은 없어요.</p>
      <div class="words">${words.map((m) => `<span class="word">${esc(m.text)}</span>`).join('') || '<span class="word ghost">첫 단어를 기다리는 중…</span>'}</div>
    </div>
  </div>`;
}

const optNo = ['①', '②', '③', '④', '⑤'];
const optSize = (t) => sizeClass(t, [[8, 'lg'], [14, 'md'], [99, 'sm']]);
const cardSize = (t) => sizeClass(t, [[10, 'lg'], [22, 'md'], [99, 'sm']]);

function cardsHtml(list, shown) {
  if (!list.length) return '<div class="text-wait"><span>🍃</span><b>받은 답이 없어요</b><small>괜찮아요, 다음으로 넘어가요.</small></div>';
  return `<ol class="cards n${list.length}">${list.map((t, i) => (i < shown
    ? `<li class="card open ${i === shown - 1 ? 'new' : ''}"><p class="${cardSize(t)}">${esc(t)}</p></li>`
    : '<li class="card back"><span>?</span></li>')).join('')}</ol>
    <div class="view-btns"><span class="cards-n">${shown}/${list.length}장 공개</span>
      ${shown < list.length ? '<button class="btn btn-line btn-sm" data-act="cards-all">모두 펼치기</button>' : ''}</div>`;
}

function viewSurvey(s) {
  const q = G.survey.qs[s.qi];
  const a = G.survey.answers[s.qi];
  const n = answered(s.qi).length;
  const head = qHead(`질문 ${s.qi + 1} / ${G.survey.qs.length} · ${TYPES[q.type]}`, q.text);
  if (s.st === 'collect') {
    let body;
    if (q.type === 'choice') body = `<ol class="opts n${q.opts.length}">${q.opts.map((o, i) => `<li><i>${optNo[i]}</i><span class="${optSize(o)}">${esc(o)}</span></li>`).join('')}</ol>`;
    else if (q.type === 'balance') body = `<div class="bal"><div class="bal-card a"><i>A</i><span class="${optSize(q.opts[0])}">${esc(q.opts[0])}</span></div><span class="vs">vs</span><div class="bal-card b"><i>B</i><span class="${optSize(q.opts[1])}">${esc(q.opts[1])}</span></div></div>`;
    else body = '<div class="text-wait"><span>✏️</span><b>휴대폰에 한 줄로 적어 주세요</b><small>누가 썼는지는 아무도 몰라요</small></div>';
    return `<div class="view v-q collect">${head}${body}${countRow(n)}</div>`;
  }
  if (q.type === 'text') return `<div class="view v-q reveal">${head}${cardsHtml(cards(s.qi), G.survey.shown[s.qi])}</div>`;
  const counts = q.opts.map((_, i) => G.players.filter((p) => a[p.id] === i).length);
  const max = Math.max(...counts);
  const pct = (c) => (n ? Math.round((c / n) * 100) : 0);
  let body;
  if (q.type === 'choice') {
    body = `<ol class="bars n${q.opts.length}">${q.opts.map((o, i) => `<li class="${counts[i] === max && max > 0 ? 'top' : ''}">
        <span class="bar-label"><i>${optNo[i]}</i>${esc(o)}</span>
        <span class="bar"><i style="width:${max ? (counts[i] / max) * 100 : 0}%"></i></span>
        <b class="bar-n">${counts[i]}명</b></li>`).join('')}</ol>`;
  } else {
    const pa = n ? pct(counts[0]) : 50;
    body = `<div class="bal res">${[0, 1].map((i) => `<div class="bal-card ${i ? 'b' : 'a'} ${counts[i] > counts[1 - i] ? 'top' : ''}"><i>${i ? 'B' : 'A'}</i>
        <span class="${optSize(q.opts[i])}">${esc(q.opts[i])}</span><b class="bal-n">${counts[i]}명</b><em>${pct(counts[i])}%</em></div>`).join('<span class="vs">vs</span>')}</div>
      <div class="split" aria-hidden="true"><i style="width:${pa}%"></i></div>`;
  }
  return `<div class="view v-q reveal">${head}${body}<div class="count-row"><b class="count-n">${n}명이 답했어요</b></div></div>`;
}

function groupCards(move) {
  const gs = (G.groups || []).map((g, gi) => ({ gi, list: g.map(P).filter(Boolean) })).filter((g) => g.list.length);
  if (!gs.length) return '<div class="text-wait"><span>🪑</span><b>아직 참가자가 없어요</b></div>';
  const many = G.groups.length > 1;
  return `<div class="groups k${gs.length}">${gs.map(({ gi, list }) => `<section class="grp g${gi % 4} ${list.length >= 7 ? 'm7' : list.length >= 5 ? 'm5' : ''}">
      <h3>${move ? `${gi + 1}조` : `테이블 ${gi + 1}<small>${gi + 1}조</small>`}<span class="grp-n">${list.length}명</span></h3>
      <ul>${list.map((p) => `<li>${who(p)}${move && many ? `<button class="mv" data-act="move" data-id="${p.id}" title="다른 조로 옮기기">${((gi + 1) % G.groups.length) + 1}조로 ⇄</button>` : ''}${!move && hasBingo() && recOf(gi) === p.id ? '<span class="rec-tag">✏️ 기록러</span>' : ''}</li>`).join('')}</ul>
    </section>`).join('')}</div>`;
}

function viewGroups() {
  // 4명 이하는 한 조로 묶이지만, 진행자가 원하면 두 조로 나눌 수 있다
  const n = G.players.length;
  const one = (G.groups || []).filter((g) => g.some(P)).length <= 1;
  return `<div class="view v-groups">
    ${qHead('조 편성', '2부는 이렇게 모여 앉아요', '설문 답이 비슷한 사람끼리 묶었어요. 휴대폰에도 내 조가 보여요.')}
    ${groupCards(true)}
    <div class="view-btns"><button class="btn btn-line btn-sm" data-act="regroup">🔀 다시 편성</button>${one && n >= 2 && n <= 4 ? '<button class="btn btn-line btn-sm" data-act="grp-split">✂️ 2조로 나누기</button>' : ''}</div>
  </div>`;
}

function viewBreak() {
  return `<div class="view v-break">
    <div class="q-head"><span class="q-label">잠깐 쉬어 가요 ☕</span>
      <h2 class="break-title"><small>2부</small>${esc(SESSIONS[G.session].part2)}</h2>
      <p class="q-sub">${hasBingo() ? '내 조 테이블로 옮겨 앉고, 조마다 한 명이 휴대폰에서 <b>내가 기록할게요</b>를 눌러 주세요.' : '닉네임 명찰은 그대로, 내 조 테이블로 천천히 옮겨 앉아요.'}</p></div>
    ${groupCards(false)}
  </div>`;
}

// ── 2부 빙고: 진행 중에는 조별 진행 상황만(칸에 적은 내용은 보여 주지 않는다) ──
const statLine = (st) => `확정 <b>${st.ok}</b>칸 · 빙고 <b>${st.lines.length}</b>줄 · ⭐ <b>${st.stars}</b>`;

function viewBingoPlay() {
  const gs = (G.groups || []).map((g, gi) => ({ gi, list: g.map(P).filter(Boolean) })).filter((g) => g.list.length);
  const head = `<div class="q-head"><span class="q-label">2부 · ${esc(SESSIONS[G.session].part2)}</span>
      <h2 class="q-title md">조원 모두 “나도 그래!” 하는 사실만 9칸에</h2>
      <p class="q-sub">기록러가 휴대폰 빙고판에 적고 <b>모두 동의 ✅</b> · 나이·사는 곳·직업은 빼고 · 힌트 없이 찾으면 ⭐</p></div>`;
  if (!gs.length) return `<div class="view v-bingo">${head}<div class="text-wait"><span>🪑</span><b>아직 참가자가 없어요</b></div></div>`;
  return `<div class="view v-bingo">${head}
    <div class="groups bgp k${gs.length}">${gs.map(({ gi, list }) => {
    const cells = cellsOf(gi);
    const st = boardStats(cells);
    const rec = P(recOf(gi));
    return `<section class="grp g${gi % 4} bg-card ${list.length >= 7 ? 'm7' : list.length >= 5 ? 'm5' : ''}" data-g="${gi}">
      <h3>${gi + 1}조<span class="grp-n">${list.length}명</span></h3>
      <div class="bg-row">
        <div class="bg-mini" aria-hidden="true">${cells.map((c, i) => `<i class="${c ? (c.ok ? 'ok' : 'wr') : ''} ${st.inLine.has(i) ? 'ln' : ''}"></i>`).join('')}</div>
        <ul class="bg-stats">
          <li><b>${st.ok}</b><small>/ 9칸 확정</small></li>
          <li class="${st.lines.length ? 'on' : ''}"><b>${st.lines.length}</b><small>줄 빙고${st.lines.length ? ' 🎉' : ''}</small></li>
          <li><b>${st.stars}</b><small>⭐ 직접 찾음</small></li>
        </ul>
      </div>
      <p class="bg-recline ${rec ? (rec.connected ? '' : 'off') : 'none'}">${rec ? `✏️ 기록러 <b>${esc(rec.nick)}</b>${rec.connected ? '' : ' <small>연결 끊김</small>'}` : '⚠️ 기록러가 아직 없어요'}</p>
      <ul class="bg-mem">${list.map((p) => `<li><button class="bg-who ${p.connected ? '' : 'off'} ${rec && rec.id === p.id ? 'rec' : ''}" data-act="bg-rec" data-g="${gi}" data-id="${p.id}" title="기록러로 정하기">${avatar(p.av)}<b>${esc(p.nick)}</b></button></li>`).join('')}</ul>
    </section>`;
  }).join('')}</div>
    <p class="bg-tip">닉네임을 누르면 그 사람이 기록러가 돼요 ✏️ · 칸에 적은 내용은 “빙고판 공개” 때 보여요</p>
  </div>`;
}

// ── 2부 빙고: 빙고판 공개(한 조씩 크게, 칸을 눌러 하이라이트) ──
const bingoSize = (t) => sizeClass(t, [[8, 'lg'], [15, 'md'], [99, 'sm']]);

function viewBingoReveal() {
  const B = bingo();
  const list = revealGroups();
  if (!list.length) return '<div class="view v-bingo"><div class="text-wait"><span>🧩</span><b>보여 줄 빙고판이 없어요</b></div></div>';
  const gi = shownGroup();
  const cells = cellsOf(gi);
  const st = boardStats(cells);
  const mem = (G.groups[gi] || []).map(P).filter(Boolean);
  const rec = recOf(gi);
  return `<div class="view v-bingo reveal">
    <div class="bgr-head">
      <span class="q-label">빙고판 공개</span>
      <span class="seg bgr-tabs">${list.map((g) => `<button data-act="bg-show" data-g="${g}" class="${g === gi ? 'on' : ''}">${g + 1}조</button>`).join('')}</span>
      <h2 class="bgr-title">${gi + 1}조의 공통점</h2>
      <span class="bgr-stats">${statLine(st)}</span>
    </div>
    <ul class="bgr-mem">${mem.map((p) => `<li class="${p.connected ? '' : 'off'}">${avatar(p.av)}<b>${esc(p.nick)}</b>${rec === p.id ? '<i>✏️</i>' : ''}</li>`).join('')}</ul>
    <ol class="bgr-board ${B.show.hl >= 0 ? 'has-hl' : ''}">${cells.map((c, i) => `<li><button class="bgr-cell ${c ? (c.ok ? 'ok' : 'wr') : 'empty'} ${st.inLine.has(i) ? 'ln' : ''} ${B.show.hl === i ? 'hl' : ''}" data-act="bg-hl" data-i="${i}" ${c ? '' : 'disabled'}>${c
    ? `<span class="${bingoSize(c.t)}">${esc(c.t)}</span>${c.own || !c.ok ? `<em>${[c.own ? '<i class="bgr-star">⭐ 직접 찾음</i>' : '', c.ok ? '' : '확정 전'].filter(Boolean).join(' · ')}</em>` : ''}`
    : '<span class="bgr-none">·</span>'}</button></li>`).join('')}</ol>
    <p class="bg-tip">칸을 누르면 하이라이트돼요(다시 누르면 풀림)${st.lines.length ? ` · 색 테두리 = 빙고 ${st.lines.length}줄` : ''}</p>
  </div>`;
}

function viewClosing(s) {
  const sess = SESSIONS[G.session];
  if (s.st === 'collect') {
    return `<div class="view v-q collect">${qHead('마무리', sess.closing, '휴대폰에 익명으로 한 줄. 건너뛰어도 괜찮아요.')}
      <div class="text-wait"><span>💌</span><b>오늘의 여운을 한 줄로</b><small>누가 썼는지는 아무도 몰라요</small></div>${countRow(closers().length, '작성')}</div>`;
  }
  return `<div class="view v-q reveal">${qHead('마무리', sess.closing)}${cardsHtml(closeCards(), G.closing.shown)}</div>`;
}

function viewBye() {
  // 회차 A의 마무리: 입력 없이 짧은 인사만
  return `<div class="view v-bye">
    ${hasBingo() ? '<span class="q-label">마무리</span>' : ''}
    <div class="bye-avs">${G.players.map((p) => avatar(p.av)).join('') || avatar('otter') + avatar('cat') + avatar('rabbit')}</div>
    <h2>오늘 와 줘서 고마워요</h2>
    <p>${hasBingo() ? '정각에 깔끔하게 해산! 조심히, 조용히 들어가요 🏠' : '조심히, 조용히 들어가요 🏠'}</p>
  </div>`;
}

function renderDyn() {
  const s = cur();
  let html = '';
  let key = s.ph + (s.st || '') + (s.qi ?? '');
  if (s.ph === 'opening') html = viewOpening();
  else if (s.ph === 'survey') html = viewSurvey(s);
  else if (s.ph === 'groups') html = viewGroups();
  else if (s.ph === 'break') html = viewBreak();
  else if (s.ph === 'bingo') { html = s.st === 'reveal' ? viewBingoReveal() : viewBingoPlay(); if (s.st === 'reveal') key += shownGroup(); }
  else if (s.ph === 'closing') html = viewClosing(s);
  else if (s.ph === 'bye') html = viewBye();
  const el = $('#dynView');
  // 같은 화면에서 숫자만 바뀔 때는 등장 움직임을 다시 틀지 않는다
  const still = key === dynKey;
  dynKey = key;
  el.classList.toggle('still', still);
  if (el._html !== html) { el._html = html; el.innerHTML = html; }
}

function renderSteps() {
  const s = cur();
  const sv = G.survey ? G.survey.qs.length : 5;
  const items = [
    ...(hasOpening() ? [['opening', '오프닝']] : []),
    ['survey', s.ph === 'survey' ? `설문 ${s.qi + 1}/${sv}` : '설문'],
    ['groups', '조 편성'],
    ['break', '쉬는 시간·2부'],
    ...(hasBingo() ? [['bingo', s.ph === 'bingo' && s.st === 'reveal' ? '빙고판 공개' : '빙고'], ['bye', '마무리']] : [['closing', '마무리']]),
  ];
  const order = ['lobby', 'opening', 'survey', 'groups', 'break', 'bingo', 'closing', 'bye'];
  const at = order.indexOf(s.ph);
  const html = items.map(([ph, label]) => `<li><button data-act="jump" data-v="${ph}" class="${ph === s.ph || (ph === 'closing' && s.ph === 'bye') ? 'on' : order.indexOf(ph) < at ? 'done' : ''}">${label}</button></li>`).join('');
  const el = $('#steps');
  if (el._html !== html) { el._html = html; el.innerHTML = html; }
}

function renderChat() {
  const list = G.chat.slice(-CHAT_SHOW);
  const html = list.length ? list.map((m) => `<li class="chat-msg ${m.hid ? 'hid' : ''}" data-id="${m.id}">${avatar(m.av)}
      <div class="chat-body"><span class="chat-nick">${esc(m.nick)}</span><p>${m.hid ? '가려진 메시지예요' : esc(m.text)}</p></div>
      <button class="chat-hide" data-act="chat-hide" data-id="${m.id}">${m.hid ? '되돌리기' : '숨기기'}</button></li>`).join('')
    : '<li class="chat-empty">아직 조용해요.<br>휴대폰에서 한 줄 남겨 보세요 💬</li>';
  const el = $('#chatList');
  if (el._html !== html) { el._html = html; el.innerHTML = html; el.scrollTop = el.scrollHeight; }
}

function renderReacts() {
  const html = REACTIONS.map((r, i) => `<span class="rc ${G.reacts[i] ? 'on' : ''}" title="${r.l}"><i>${r.e}</i><b>${G.reacts[i]}</b></span>`).join('');
  const el = $('#reactBar');
  if (el._html !== html) { el._html = html; el.innerHTML = html; }
}

function renderNet() {
  const el = $('#netBadge');
  el.hidden = netOk;
  el.textContent = '📡 연결 서버에 다시 접속하는 중… (이미 들어온 사람은 계속 할 수 있어요)';
}

function showBlocker(title, body) {
  const el = $('#blocker');
  el.hidden = false;
  el.innerHTML = `<div class="blocker-box"><h2>${esc(title)}</h2><p>${esc(body)}</p><button class="btn btn-primary" data-act="newroom-now">새 방 만들기</button></div>`;
}

function tvToast(text) {
  const el = $('#tvToast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(tvToast.t);
  tvToast.t = setTimeout(() => { el.hidden = true; }, 3600);
}

function nextLabel() {
  const s = cur();
  if (s.ph === 'lobby') return '시작 ▶';
  if (s.ph === 'opening') return '설문 시작 ▶';
  if (s.ph === 'survey' && s.st === 'collect') return '결과 공개 ▶';
  if (s.ph === 'survey') {
    if (G.survey.qs[s.qi].type === 'text' && G.survey.shown[s.qi] < cards(s.qi).length) return '다음 카드 ▶';
    return s.qi === G.survey.qs.length - 1 ? '조 편성 ▶' : '다음 질문 ▶';
  }
  if (s.ph === 'groups') return '2부 안내 ▶';
  if (s.ph === 'break') return hasBingo() ? '빙고 시작 ▶' : '마무리 ▶';
  if (s.ph === 'bingo' && s.st === 'play') return '빙고판 공개 ▶';
  if (s.ph === 'bingo') {
    const list = revealGroups();
    const nextG = list.length ? list[list.indexOf(shownGroup()) + 1] : null;
    return nextG != null ? `${nextG + 1}조 빙고판 ▶` : '마무리 ▶';
  }
  if (s.ph === 'closing' && s.st === 'collect') return '카드 공개 ▶';
  if (s.ph === 'closing') return G.closing.shown < closeCards().length ? '다음 카드 ▶' : '끝인사 ▶';
  return '끝 🌙';
}

function render() {
  const s = cur();
  document.body.dataset.phase = s.ph;
  document.body.dataset.session = G.session;
  $('#lobbyView').hidden = s.ph !== 'lobby';
  $('#dynView').hidden = s.ph === 'lobby';
  if (s.ph === 'lobby') { renderLobby(); dynKey = ''; } else renderDyn();
  renderSteps();
  renderChat();
  renderReacts();
  $('#sessBadge').textContent = `회차 ${G.session} · ${SESSIONS[G.session].name}`;
  $('#playerCount').textContent = `${connected().length}/${CONFIG.maxPlayers}명`;
  $('#nextLabel').textContent = nextLabel();
  $('.btn-next').disabled = s.ph === 'bye';
  $('#prevBtn').hidden = s.ph === 'lobby';
  $('#lobbyBtn').hidden = s.ph === 'lobby';
  $('#ctrlHint').textContent = s.ph === 'lobby' ? '모두 입장하면 시작을 눌러 주세요' : '스페이스바 = 다음 · ← = 이전';
}

// ───────────────────────── 회차 B 오프닝 사진 ─────────────────────────
async function setPhotoFromFile(file) {
  if (!file || !/^image\//.test(file.type)) return tvToast('사진 파일을 골라 주세요.');
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    let saved = '';
    // 브라우저 저장 공간에 들어가도록 줄여서 저장한다(안 들어가면 더 작게)
    for (const [max, quality] of [[1600, 0.85], [1280, 0.8], [960, 0.72]]) {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/jpeg', quality);
      try { localStorage.setItem(PHOTO_KEY, data); saved = data; break; } catch { /* 더 작게 다시 */ }
    }
    URL.revokeObjectURL(url);
    if (!saved) return tvToast('사진이 너무 커서 저장하지 못했어요. 더 작은 사진으로 해 주세요.');
    photo = saved;
    tvToast('사진을 저장했어요. 이 TV 브라우저에만 남아요.');
    render();
    renderEditor();
  } catch {
    tvToast('사진을 읽지 못했어요. 다른 파일로 해 주세요.');
  }
}

function clearPhoto() {
  photo = '';
  try { localStorage.removeItem(PHOTO_KEY); } catch { /* 무시 */ }
  render();
  renderEditor();
}

// ───────────────────────── 준비: 문항 DB·회차별 5문항 ─────────────────────────
const ed = { tab: 'db', cat: 'A', pool: 'all', form: null, paste: null, hform: null, hpaste: null };

function openEditor() {
  if (cur().ph !== 'lobby') return;
  ed.form = null;
  ed.paste = null;
  ed.hform = null;
  ed.hpaste = null;
  $('#editor').hidden = false;
  renderEditor();
}
function closeEditor(quiet) {
  if ($('#editor').hidden) return;
  $('#editor').hidden = true;
  if (!quiet) render();
}

const badge = (q) => `<span class="tb t-${q.type}">${TYPES[q.type]}</span>`;
const optsLine = (q) => (q.type === 'text' ? '' : `<small class="q-opts">${q.opts.map(esc).join(q.type === 'balance' ? ' <i>vs</i> ' : ' <i>/</i> ')}</small>`);
const catOptions = (sel) => Object.keys(CATS).map((c) => `<option value="${c}" ${c === sel ? 'selected' : ''}>${c} · ${CATS[c]}</option>`).join('');

function formHtml() {
  const f = ed.form;
  return `<form id="edForm" class="ed-form">
    <h4>${f.id ? '문항 수정' : '문항 추가'}</h4>
    <div class="ef-row">
      <label>카테고리<select name="cat">${catOptions(f.cat)}</select></label>
      <label>유형<select name="type">${Object.keys(TYPES).map((t) => `<option value="${t}" ${t === f.type ? 'selected' : ''}>${TYPES[t]}</option>`).join('')}</select></label>
    </div>
    <label class="ef-wide">질문 <small>${Q_TEXT_MAX}자까지</small><input name="text" maxlength="${Q_TEXT_MAX}" value="${esc(f.text)}" autocomplete="off"></label>
    ${f.type === 'choice' ? `<label class="ef-wide">보기 <small>/ 로 나눠 2~5개 (하나에 ${OPT_MAX}자까지)</small><input name="opts" value="${esc(f.opts.join(' / '))}" placeholder="아쉽다 / 솔직히 좋다 / 이미 이불 속이다" autocomplete="off"></label>` : ''}
    ${f.type === 'balance' ? `<div class="ef-row"><label>A<input name="a" maxlength="${OPT_MAX}" value="${esc(f.opts[0] || '')}" autocomplete="off"></label><span class="ef-vs">vs</span><label>B<input name="b" maxlength="${OPT_MAX}" value="${esc(f.opts[1] || '')}" autocomplete="off"></label></div>` : ''}
    ${f.err ? `<p class="ed-err">${esc(f.err)}</p>` : ''}
    <div class="ef-btns"><button type="button" class="btn btn-ghost btn-sm" data-act="ed-form-cancel">취소</button><button class="btn btn-primary btn-sm">저장</button></div>
  </form>`;
}

function readForm() {
  const el = $('#edForm');
  if (!el || !ed.form) return;
  const v = (n) => (el.elements[n] ? el.elements[n].value : '');
  const type = v('type');
  let opts = ed.form.opts;
  if (ed.form.type === 'choice') opts = v('opts').split('/').map((x) => x.trim()).filter(Boolean);
  else if (ed.form.type === 'balance') opts = [v('a').trim(), v('b').trim()];
  Object.assign(ed.form, { cat: v('cat'), type, text: v('text'), opts });
}

function saveForm() {
  readForm();
  const f = ed.form;
  const r = checkQuestion({ cat: f.cat, type: f.type, text: f.text, opts: f.type === 'text' ? [] : f.opts });
  if (r.err) { f.err = r.err; return renderEditor(); }
  const list = ownDb();
  if (f.id) Object.assign(list.find((q) => q.id === f.id) || {}, r.q);
  else {
    if (list.length >= DB_MAX) { f.err = `문항은 ${DB_MAX}개까지예요`; return renderEditor(); }
    list.push({ id: newId(), ...r.q });
  }
  ed.cat = r.q.cat;
  ed.form = null;
  saveCustom();
  renderEditor();
}

function pasteHtml() {
  return `<div class="ed-paste">
    <h4>붙여넣기로 여러 개 추가</h4>
    <p class="ed-help">한 줄에 문항 하나예요. <code>질문 | 보기1 / 보기2 / 보기3</code> 은 객관식, <code>질문 | A vs B</code> 는 밸런스, <code>질문</code>만 쓰면 주관식.<br>
      줄 앞에 <code>[A]</code>~<code>[D]</code> 를 붙이면 그 카테고리로 들어가고, 없으면 여기서 고른 카테고리로 들어가요 →
      <select id="pasteCat">${catOptions(ed.paste.cat)}</select></p>
    <textarea id="pasteText" spellcheck="false" autocomplete="off" placeholder="[A] 약속이 취소되면? | 아쉽다 / 솔직히 좋다 / 이미 이불 속&#10;[B] 붕어빵은? | 팥 vs 슈크림&#10;[C] 오늘의 나를 날씨로 말하면?">${esc(ed.paste.text)}</textarea>
    <div id="pasteStatus" class="ed-status"></div>
    <div class="ef-btns"><button class="btn btn-ghost btn-sm" data-act="ed-paste-cancel">닫기</button>
      <button class="btn btn-line btn-sm" data-act="ed-paste-replace">기존 문항 모두 지우고 교체</button>
      <button class="btn btn-primary btn-sm" data-act="ed-paste-add">추가하기</button></div>
  </div>`;
}

function pasteParsed() {
  return parseQuestionsText(ed.paste.text, ed.paste.cat);
}
function pasteStatus() {
  const el = $('#pasteStatus');
  if (!el) return;
  const { items, bad } = pasteParsed();
  const n = (t) => items.filter((q) => q.type === t).length;
  el.innerHTML = `<span class="${items.length ? 'ok' : ''}"><b>${items.length}개</b> 읽었어요${items.length ? ` (객관식 ${n('choice')} · 밸런스 ${n('balance')} · 주관식 ${n('text')})` : ''}</span>`
    + (bad.length ? `<ul class="ed-bad">${bad.slice(0, 4).map((b) => `<li><b>${b.line}번째 줄</b> ${esc(b.why)} <span>${esc(b.text.slice(0, 30))}</span></li>`).join('')}${bad.length > 4 ? `<li>… 그 밖에 ${bad.length - 4}줄</li>` : ''}</ul>` : '');
}

function pasteApply(replace) {
  const { items, bad } = pasteParsed();
  if (!items.length) return tvToast('읽을 수 있는 문항이 없어요. 형식을 확인해 주세요.');
  if (replace) {
    if (!confirm(`지금 문항 ${db().length}개를 모두 지우고 붙여넣은 ${items.length}개로 바꿀까요?`)) return;
    custom.qs = items.slice(0, DB_MAX).map((q) => ({ id: newId(), ...q }));
    custom.sets = { A: recommend('A'), B: recommend('B') };
    tvToast(`문항 ${custom.qs.length}개로 바꿨어요. 회차별 5문항은 랜덤으로 다시 골랐으니 확인해 주세요.`);
  } else {
    const list = ownDb();
    const room = DB_MAX - list.length;
    const add = items.slice(0, Math.max(0, room));
    list.push(...add.map((q) => ({ id: newId(), ...q })));
    tvToast(`${add.length}개 추가했어요.${bad.length ? ` 읽지 못한 줄 ${bad.length}개는 빠졌어요.` : ''}${add.length < items.length ? ` (최대 ${DB_MAX}개라 ${items.length - add.length}개는 못 넣었어요)` : ''}`);
  }
  ed.paste = null;
  saveCustom();
  renderEditor();
}

function edDb() {
  const list = db();
  const rows = list.filter((q) => q.cat === ed.cat);
  const inSet = (id) => ['A', 'B'].filter((s) => setIds(s).includes(id)).map((s) => `<span class="in-set">회차 ${s}</span>`).join('');
  return `<div class="ed-bar">
      <span class="seg">${Object.keys(CATS).map((c) => `<button data-act="ed-cat" data-v="${c}" class="${c === ed.cat ? 'on' : ''}">${c} <small>${list.filter((q) => q.cat === c).length}</small></button>`).join('')}</span>
      <span class="ed-catname">${CATS[ed.cat]}</span><span class="ed-gap"></span>
      <button class="btn btn-line btn-sm" data-act="ed-add">＋ 문항 추가</button>
      <button class="btn btn-line btn-sm" data-act="ed-paste">📋 붙여넣기로 여러 개</button>
      <button class="btn btn-ghost btn-sm" data-act="ed-default">기본 문항으로</button>
    </div>
    ${ed.form ? formHtml() : ''}${ed.paste ? pasteHtml() : ''}
    <ol class="ed-list">${rows.map((q) => `<li data-id="${q.id}">${badge(q)}<div class="ed-q"><b>${esc(q.text)}</b>${optsLine(q)}</div>${inSet(q.id)}
      <button class="btn btn-ghost btn-xs" data-act="ed-edit" data-id="${q.id}">수정</button><button class="btn btn-ghost btn-xs del" data-act="ed-del" data-id="${q.id}">삭제</button></li>`).join('')
    || '<li class="ed-empty">이 카테고리에는 아직 문항이 없어요.</li>'}</ol>
    <p class="ed-foot">전체 <b>${list.length}개</b> · 고친 내용은 지금 이 브라우저에만 저장돼요. 당일 쓸 노트북에서 편집해 주세요.</p>`;
}

function photoHtml() {
  return `<div class="photo-ed"><h4>오프닝 사진 <small>회차 B · 이 브라우저에만 저장</small></h4>
    ${photo ? `<img src="${photo}" alt="오프닝 사진 미리 보기">` : '<p class="ed-help">아직 사진이 없어요. 오프닝에서 TV에 크게 띄울 사진 1장을 골라 주세요.</p>'}
    <div class="ef-btns left"><button class="btn btn-line btn-sm" data-act="photo-pick">🖼 사진 고르기</button>${photo ? '<button class="btn btn-ghost btn-sm" data-act="photo-clear">지우기</button>' : ''}</div></div>`;
}

function edSet(s) {
  const ids = setIds(s);
  const c = setCount(s);
  const ok = setOk(s);
  const pool = db().filter((q) => ed.pool === 'all' || q.cat === ed.pool);
  return `<div class="set-cols">
    <div class="set-picked">
      <h4>회차 ${s} · ${SESSIONS[s].name} <small>순서대로 5문항</small></h4>
      <ol class="set-list">${ids.map((id, i) => { const q = Q(id); return `<li data-id="${id}"><span class="set-no">${i + 1}</span>${badge(q)}<div class="ed-q"><b>${esc(q.text)}</b>${optsLine(q)}</div>
        <button class="btn btn-ghost btn-xs" data-act="set-move" data-i="${i}" data-d="-1" ${i ? '' : 'disabled'} aria-label="위로">▲</button><button class="btn btn-ghost btn-xs" data-act="set-move" data-i="${i}" data-d="1" ${i < ids.length - 1 ? '' : 'disabled'} aria-label="아래로">▼</button>
        <button class="btn btn-ghost btn-xs del" data-act="set-toggle" data-id="${id}">빼기</button></li>`; }).join('') || '<li class="ed-empty">아직 고른 문항이 없어요. 오른쪽에서 담거나 랜덤 추천을 눌러 주세요.</li>'}</ol>
      <p class="set-status ${ok ? 'ok' : 'bad'}">객관식·밸런스 <b>${c.closed}/3</b> · 주관식 <b>${c.text}/2</b> ${ok ? '— 준비 완료 ✓' : '— 5문항을 맞춰 주세요'}</p>
      <div class="ef-btns left"><button class="btn btn-line btn-sm" data-act="set-random">🎲 랜덤 추천</button><small>${SESSIONS[s].cats.join('·')} 카테고리 위주로 골라요</small></div>
      ${s === 'B' ? photoHtml() : ''}
    </div>
    <div class="set-pool">
      <div class="ed-bar"><span class="seg">${['all', ...Object.keys(CATS)].map((k) => `<button data-act="set-pool" data-v="${k}" class="${k === ed.pool ? 'on' : ''}">${k === 'all' ? '전체' : k}</button>`).join('')}</span>
        <span class="ed-catname">${ed.pool === 'all' ? '문항 DB에서 담기' : CATS[ed.pool]}</span></div>
      <ol class="ed-list pool">${pool.map((q) => {
    const inSet = ids.includes(q.id);
    const full = !inSet && (closed(q) ? c.closed >= 3 : c.text >= 2);
    return `<li class="${inSet ? 'in' : ''}" data-id="${q.id}"><span class="cat-b">${q.cat}</span>${badge(q)}<div class="ed-q"><b>${esc(q.text)}</b>${optsLine(q)}</div>
          <button class="btn btn-xs ${inSet ? 'btn-primary' : 'btn-line'}" data-act="set-toggle" data-id="${q.id}" ${full ? 'disabled' : ''}>${inSet ? '✓ 담김' : '＋ 담기'}</button></li>`;
  }).join('') || '<li class="ed-empty">문항이 없어요.</li>'}</ol>
    </div>
  </div>`;
}

// ── 빙고 힌트 카드(회차 A 2부) ──
function hintPasteStatus() {
  const el = $('#hintPasteStatus');
  if (!el || !ed.hpaste) return;
  const { items, bad } = parseHints(ed.hpaste.text);
  el.innerHTML = `<span class="${items.length ? 'ok' : ''}"><b>${items.length}장</b> 읽었어요</span>`
    + (bad.length ? `<ul class="ed-bad">${bad.slice(0, 4).map((b) => `<li><b>${b.line}번째 줄</b> ${esc(b.why)} <span>${esc(b.text.slice(0, 30))}</span></li>`).join('')}${bad.length > 4 ? `<li>… 그 밖에 ${bad.length - 4}줄</li>` : ''}</ul>` : '');
}

function hintPasteApply(replace) {
  const { items, bad } = parseHints(ed.hpaste.text);
  if (!items.length) return tvToast('읽을 수 있는 카드가 없어요. 한 줄에 한 장씩 적어 주세요.');
  const skipped = bad.length ? ` 읽지 못한 줄 ${bad.length}개는 빠졌어요.` : '';
  if (replace) {
    if (!confirm(`지금 힌트 카드 ${hints().length}장을 모두 지우고 붙여넣은 ${Math.min(items.length, HINTS_MAX)}장으로 바꿀까요?`)) return;
    custom.hints = items.slice(0, HINTS_MAX);
    tvToast(`힌트 카드 ${custom.hints.length}장으로 바꿨어요.${skipped}`);
  } else {
    const list = ownHints();
    const fresh = items.filter((t) => !list.includes(t));
    const add = fresh.slice(0, Math.max(0, HINTS_MAX - list.length));
    list.push(...add);
    tvToast(`${add.length}장 추가했어요.${items.length - fresh.length ? ` 이미 있는 카드 ${items.length - fresh.length}장은 건너뛰었어요.` : ''}${skipped}${add.length < fresh.length ? ` (최대 ${HINTS_MAX}장이라 ${fresh.length - add.length}장은 못 넣었어요)` : ''}`);
  }
  ed.hpaste = null;
  saveCustom();
  renderEditor();
  render();
}

function hintFormSave() {
  const f = ed.hform;
  const el = $('#hintForm');
  if (!f || !el) return;
  f.text = el.elements.text.value;
  const r = checkHint(f.text);
  const list = hints();
  if (!r.err && list.some((t, i) => t === r.t && i !== f.i)) r.err = '같은 카드가 이미 있어요';
  if (!r.err && f.i < 0 && list.length >= HINTS_MAX) r.err = `카드는 ${HINTS_MAX}장까지예요`;
  if (r.err) { f.err = r.err; return renderEditor(); }
  const own = ownHints();
  if (f.i >= 0) own[f.i] = r.t; else own.push(r.t);
  ed.hform = null;
  saveCustom();
  renderEditor();
  render();
}

function edHints() {
  const list = hints();
  const f = ed.hform;
  return `<div class="ed-bar">
      <span class="ed-catname">회차 A 2부 빙고에서 조원이 <b>카드 뽑기</b>를 누르면 이 중 한 장이 나와요.</span><span class="ed-gap"></span>
      <button class="btn btn-line btn-sm" data-act="hint-add">＋ 카드 추가</button>
      <button class="btn btn-line btn-sm" data-act="hint-paste">📋 붙여넣기로 여러 장</button>
      <button class="btn btn-ghost btn-sm" data-act="hint-default">기본 카드로</button>
    </div>
    ${f ? `<form id="hintForm" class="ed-form">
      <h4>${f.i >= 0 ? '카드 수정' : '카드 추가'}</h4>
      <label class="ef-wide">카드 내용 <small>${HINT_MAX}자까지 · “~한다 / ~이다”처럼 “나도 그래!”라고 답할 수 있는 한 줄</small><input name="text" maxlength="${HINT_MAX}" value="${esc(f.text)}" placeholder="전화보다 문자가 편하다" autocomplete="off"></label>
      ${f.err ? `<p class="ed-err">${esc(f.err)}</p>` : ''}
      <div class="ef-btns"><button type="button" class="btn btn-ghost btn-sm" data-act="hint-form-cancel">취소</button><button class="btn btn-primary btn-sm">저장</button></div>
    </form>` : ''}
    ${ed.hpaste ? `<div class="ed-paste">
      <h4>붙여넣기로 여러 장 추가</h4>
      <p class="ed-help">한 줄에 카드 한 장이에요. 줄 앞의 번호(<code>1.</code> <code>2)</code>)나 <code>-</code> 는 떼고 읽고, <code> / </code>로 이어 쓴 것도 나눠 읽어요. 같은 카드는 한 번만 들어가요.</p>
      <textarea id="hintPasteText" spellcheck="false" autocomplete="off" placeholder="전화보다 문자가 편하다&#10;약속이 취소되면 살짝 좋다&#10;단톡방은 주로 읽기만 한다">${esc(ed.hpaste.text)}</textarea>
      <div id="hintPasteStatus" class="ed-status"></div>
      <div class="ef-btns"><button class="btn btn-ghost btn-sm" data-act="hint-paste-cancel">닫기</button>
        <button class="btn btn-line btn-sm" data-act="hint-paste-replace">기존 카드 모두 지우고 교체</button>
        <button class="btn btn-primary btn-sm" data-act="hint-paste-add">추가하기</button></div>
    </div>` : ''}
    <ol class="ed-list hint-list">${list.map((t, i) => `<li data-i="${i}"><span class="hint-no">${i + 1}</span><div class="ed-q"><b>${esc(t)}</b></div>
      <button class="btn btn-ghost btn-xs" data-act="hint-edit" data-i="${i}">수정</button><button class="btn btn-ghost btn-xs del" data-act="hint-del" data-i="${i}">삭제</button></li>`).join('')}</ol>
    <p class="ed-foot">전체 <b>${list.length}장</b>${validHints(custom.hints) ? '' : ' (기본 카드)'} · 고친 내용은 지금 이 브라우저에만 저장돼요. 당일 쓸 노트북에서 편집해 주세요.</p>`;
}

function setSave(s, ids) {
  custom.sets = { A: setIds('A'), B: setIds('B') };
  custom.sets[s] = ids;
  saveCustom();
  renderEditor();
}

function renderEditor() {
  if ($('#editor').hidden) return;
  $$('#edTabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === ed.tab));
  const body = $('#edBody');
  const tops = $$('.ed-list, .set-list', body).map((el) => el.scrollTop);
  body.innerHTML = ed.tab === 'db' ? edDb() : ed.tab === 'hints' ? edHints() : edSet(ed.tab);
  body.dataset.tab = ed.tab;
  $$('.ed-list, .set-list', body).forEach((el, i) => { el.scrollTop = tops[i] || 0; }); // 목록을 내려 보던 자리 그대로
  pasteStatus();
  hintPasteStatus();
}

// ───────────────────────── 버튼·키보드 ─────────────────────────
function newRoom() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* 무시 */ }
  location.href = location.pathname + '?new=1';
}

document.addEventListener('click', (e) => {
  if (e.target.id === 'surveyQr') return closeSurveyQr(); // 창 바깥(어두운 곳)을 누르면 닫는다
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  if (!b.closest('#editor')) b.blur(); // 버튼에 초점이 남아 스페이스바가 엉뚱한 버튼을 누르지 않게
  const act = b.dataset.act;
  const id = Number(b.dataset.id);
  switch (act) {
    case 'next': hostNext(); break;
    case 'prev': hostPrev(); break;
    case 'lobby': go(0, true); break;
    case 'jump': jump(b.dataset.v); break;
    case 'session':
      if (cur().ph === 'lobby' && SESSIONS[b.dataset.v]) { G.session = b.dataset.v; sync(); }
      break;
    case 'cards-all': showAllCards(); break;
    case 'regroup':
      if (anyWritten() && !confirm('빙고판에 적어 둔 내용은 조 번호(1조·2조)에 그대로 남아요. 사람만 다시 편성할까요?')) break;
      G.groups = makeGroups();
      sync();
      break;
    case 'grp-split':
      if (anyWritten() && !confirm('빙고판에 적어 둔 내용은 조 번호(1조·2조)에 그대로 남아요. 두 조로 나눌까요?')) break;
      G.groups = makeGroups(true);
      sync();
      break;
    case 'move': moveMember(id); break;
    case 'bg-rec': hostSetRec(Number(b.dataset.g), id); break;
    case 'bg-show': { const B = bingo(); const g = Number(b.dataset.g); if (revealGroups().includes(g)) { B.show = { g, hl: -1 }; sync(); } break; }
    case 'bg-hl': { const B = bingo(); const i = Number(b.dataset.i); B.show.hl = B.show.hl === i ? -1 : i; sync(); break; }
    case 'chat-hide': toggleHide(id); break;
    case 'photo-pick': $('#photoFile').click(); break;
    case 'photo-clear': if (confirm('오프닝 사진을 지울까요?')) clearPhoto(); break;
    case 'reset': openConfirm(); break;
    case 'cf-no': closeConfirm(); break;
    case 'cf-yes': closeConfirm(); resetAll(); break;
    case 'sq-open': openSurveyQr(); break;
    case 'sq-close': closeSurveyQr(); break;
    case 'kick': {
      const p = P(id);
      if (p && confirm(`${p.nick} 님을 내보낼까요?`)) {
        send(p, { t: 'kicked' });
        setTimeout(() => { removePlayer(p); sync(); }, 150);
      }
      break;
    }
    case 'fullscreen':
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
      break;
    case 'newroom':
      if (confirm('새 방을 만들까요? 지금 방의 참가자·응답·채팅이 모두 지워져요.')) newRoom();
      break;
    case 'newroom-now': newRoom(); break;
    // ── 준비 창 ──
    case 'ed-open': openEditor(); break;
    case 'ed-close': closeEditor(); break;
    case 'ed-tab': ed.tab = b.dataset.v; ed.form = null; ed.paste = null; ed.hform = null; ed.hpaste = null; renderEditor(); break;
    // ── 준비 창: 빙고 힌트 카드 ──
    case 'hint-add': ed.hpaste = null; ed.hform = { i: -1, text: '', err: '' }; renderEditor(); $('#hintForm [name=text]').focus(); break;
    case 'hint-edit': {
      const i = Number(b.dataset.i);
      const t = hints()[i];
      if (t != null) { ed.hpaste = null; ed.hform = { i, text: t, err: '' }; renderEditor(); $('#hintForm [name=text]').focus(); }
      break;
    }
    case 'hint-del': {
      const i = Number(b.dataset.i);
      const t = hints()[i];
      if (t == null || !confirm(`이 카드를 지울까요?\n\n${t}`)) break;
      if (hints().length <= 1) { tvToast('카드는 한 장 이상 있어야 해요.'); break; }
      ownHints().splice(i, 1);
      ed.hform = null;
      saveCustom();
      renderEditor();
      render();
      break;
    }
    case 'hint-form-cancel': ed.hform = null; renderEditor(); break;
    case 'hint-paste': ed.hform = null; ed.hpaste = { text: '' }; renderEditor(); $('#hintPasteText').focus(); break;
    case 'hint-paste-cancel': ed.hpaste = null; renderEditor(); break;
    case 'hint-paste-add': hintPasteApply(false); break;
    case 'hint-paste-replace': hintPasteApply(true); break;
    case 'hint-default':
      if (confirm(`빙고 힌트 카드를 처음 상태(기본 ${HINTS.length}장)로 되돌릴까요? 고친 내용은 사라져요.`)) {
        delete custom.hints;
        ed.hform = null;
        ed.hpaste = null;
        saveCustom();
        renderEditor();
        render();
      }
      break;
    case 'ed-cat': ed.cat = b.dataset.v; renderEditor(); break;
    case 'ed-add': ed.paste = null; ed.form = { id: '', cat: ed.cat, type: 'choice', text: '', opts: [], err: '' }; renderEditor(); $('#edForm [name=text]').focus(); break;
    case 'ed-edit': {
      const q = Q(b.dataset.id);
      if (q) { ed.paste = null; ed.form = { id: q.id, cat: q.cat, type: q.type, text: q.text, opts: [...q.opts], err: '' }; renderEditor(); $('#edForm [name=text]').focus(); }
      break;
    }
    case 'ed-del': {
      const q = Q(b.dataset.id);
      if (q && confirm(`이 문항을 지울까요?\n\n${q.text}`)) {
        ownDb();
        custom.qs = custom.qs.filter((x) => x.id !== q.id);
        custom.sets = { A: custom.sets.A.filter((x) => x !== q.id), B: custom.sets.B.filter((x) => x !== q.id) };
        if (ed.form && ed.form.id === q.id) ed.form = null;
        saveCustom();
        renderEditor();
      }
      break;
    }
    case 'ed-form-cancel': ed.form = null; renderEditor(); break;
    case 'ed-paste': ed.form = null; ed.paste = { text: '', cat: ed.cat }; renderEditor(); $('#pasteText').focus(); break;
    case 'ed-paste-cancel': ed.paste = null; renderEditor(); break;
    case 'ed-paste-add': pasteApply(false); break;
    case 'ed-paste-replace': pasteApply(true); break;
    case 'ed-default':
      if (confirm('문항 DB와 회차별 5문항을 처음 상태(기본 40문항)로 되돌릴까요? 고친 내용은 사라져요.')) {
        delete custom.qs;
        delete custom.sets;
        ed.form = null;
        ed.paste = null;
        saveCustom();
        renderEditor();
      }
      break;
    case 'set-pool': ed.pool = b.dataset.v; renderEditor(); break;
    case 'set-random': setSave(ed.tab, recommend(ed.tab)); break;
    case 'set-toggle': {
      const ids = setIds(ed.tab);
      const qid = b.dataset.id;
      setSave(ed.tab, ids.includes(qid) ? ids.filter((x) => x !== qid) : [...ids, qid]);
      break;
    }
    case 'set-move': {
      const ids = setIds(ed.tab);
      const i = Number(b.dataset.i);
      const j = i + Number(b.dataset.d);
      if (j >= 0 && j < ids.length) { [ids[i], ids[j]] = [ids[j], ids[i]]; setSave(ed.tab, ids); }
      break;
    }
    default: break;
  }
});

document.addEventListener('submit', (e) => {
  if (e.target.id === 'hintForm') { e.preventDefault(); return hintFormSave(); }
  if (e.target.id !== 'edForm') return;
  e.preventDefault();
  saveForm();
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'photoFile') { const f = e.target.files[0]; e.target.value = ''; if (f) setPhotoFromFile(f); return; }
  if (e.target.id === 'pasteCat' && ed.paste) { ed.paste.cat = e.target.value; pasteStatus(); return; }
  if (e.target.closest('#edForm') && e.target.name === 'type') {
    readForm(); // 유형을 바꾸면 보기 칸 모양이 달라진다
    ed.form.type = e.target.value;
    ed.form.err = '';
    renderEditor();
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'pasteText' && ed.paste) { ed.paste.text = e.target.value; pasteStatus(); }
  if (e.target.id === 'hintPasteText' && ed.hpaste) { ed.hpaste.text = e.target.value; hintPasteStatus(); }
});

document.addEventListener('keydown', (e) => {
  if (document.body.classList.contains('locked')) return;
  if (!$('#surveyQr').hidden) {
    // 열려 있는 동안 스페이스바·화살표로 단계가 넘어가지 않게
    if (e.key === 'Escape') closeSurveyQr();
    else if (e.key === ' ' && !e.target.closest('button')) e.preventDefault();
    return;
  }
  if (!$('#confirm').hidden) { if (e.key === 'Escape') closeConfirm(); return; }
  if (!$('#editor').hidden) { if (e.key === 'Escape' && !e.target.closest('input, textarea, select')) closeEditor(); return; }
  if (e.target.closest('input, textarea, select')) return;
  if (cur().ph === 'lobby') return; // 로비에서는 시작 버튼을 직접 눌러야 한다
  if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'PageDown') {
    e.preventDefault();
    hostNext();
  } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
    e.preventDefault();
    hostPrev();
  }
});

// ───────────────────────── 시작 ─────────────────────────
function init() {
  const params = new URLSearchParams(location.search);
  const saved = params.has('new') ? null : loadSaved();
  if (params.has('new')) history.replaceState(null, '', location.pathname);
  if (saved) {
    G = Object.assign(freshState(saved.code), saved);
    if ('cond' in G) {
      // 예전 저장분(회차 A에 컨디션 오프닝 단계가 있던 때): 값은 버리고, 단계 번호를 한 칸 당겨 같은 화면으로 돌아오게 한다
      delete G.cond;
      if (G.session === 'A' && G.step > 0) G.step--;
    }
    const now = Date.now();
    G.players.forEach((p) => { p.connected = false; p.lastSeen = now; }); // 새로고침 직후에는 모두 '잠깐 끊긴' 상태로 본다(곧 다시 붙는다)
    if (!G.survey) { G.step = 0; G.started = false; }
    if (G.step === 0 && !G.started) G.players = [];
    if (G.step >= steps().length) G.step = steps().length - 1;
    if (['groups', 'break', 'bingo'].includes(cur().ph)) ensureGroups();
  } else {
    G = freshState(makeCode());
  }
  letItSnow(14);
  renderLobbyStatic();
  save();
  render();
  openPeer();
  keepAwake();
  // 자동 테스트·점검용
  window.__intro = {
    get G() { return G; }, get custom() { return custom; }, get photo() { return photo; }, get floats() { return floatCount; },
    db, setIds, setOk, recommend, makeGroups, similarity, steps, cur, sync, resetAll, hostNext, go, hints, recOf, conns,
  };
}

init();
