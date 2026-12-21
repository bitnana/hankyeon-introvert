// 한켠 내향인 소셜링 · 참가자(휴대폰) 화면
// 실명은 받지 않는다. TV(호스트)가 뽑아 준 형용사+동물 닉네임과 내가 고른 아바타로 들어간다.
// 입장 후: 위 = 지금 문항 응답창 / 가운데 = 익명 채팅 / 아래 = 원터치 리액션 6개
import { $, esc, cleanText, peerId, newPeer, keepAwake, REACTIONS, SESSIONS, TYPES, ANSWER_MAX, CHAT_MAX } from './common.js';
import { ANIMALS, avatar } from './avatars.js';
import { relayDial, relayOk } from './relay.js';

const ME_KEY = 'introvert-me-v1';
const NOTE_KEY = 'introvert-note-v1'; // 관리자가 리셋해서 첫 화면으로 돌아왔다는 안내(한 번만 보여 준다)
const params = new URLSearchParams(location.search);
// 방 코드: QR로 들어오면 주소에 들어 있고, 주소로 직접 들어오면 첫 화면에서 입력한다.
let room = (params.get('room') || '').replace(/\D/g, '').slice(0, 4);
const app = $('#app');

// ───────────────────────── 내 정보 ─────────────────────────
function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function writeJson(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* 저장이 막힌 브라우저면 넘어간다 */ }
}
function randomKey() {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function wipeSaved() {
  try { localStorage.removeItem(ME_KEY); } catch { /* 무시 */ }
}
// 저장된 기록은 "같은 방에 다시 들어올 때"(새로고침·재접속)만 쓴다.
const savedMe = readJson(ME_KEY) || {};
const resuming = !!(room && savedMe.room === room && savedMe.key);
if (!resuming) wipeSaved();
// key: 이 휴대폰을 알아보는 임의 값(이름 아님). epoch: TV가 알려 준 리셋 회차.
const me = Object.assign({ room: '', key: '', epoch: '' }, resuming ? savedMe : {});
if (!me.key) me.key = randomKey();
const saveMe = () => writeJson(ME_KEY, me);
let resetNote = false;
try {
  resetNote = sessionStorage.getItem(NOTE_KEY) === '1';
  sessionStorage.removeItem(NOTE_KEY);
} catch { /* 무시 */ }

// ───────────────────────── 상태 ─────────────────────────
let mode = room ? 'live' : 'form'; // 'form' 방 코드 입력 | 'live' 방에 연결(시도) 중
let offer = null; // TV가 뽑아 준 닉네임 { nick, av } (입장 전)
let pickedAv = ''; // 내가 고른 아바타(안 고르면 닉네임의 동물)
let joining = false;
let S = null; // TV가 보낸 최신 상태
let joinErr = '';
let stopped = '';
let hostMissing = false;
let peer = null;
let conn = null;
let gen = 0;
let retryT = null;
let openT = null;
// 예비 통로(js/relay.js): 직접 연결이 RELAY_AFTER 안에 안 열리면 공개 중계 서버를 거쳐 붙는다.
const RELAY_AFTER = 3000;
let relay = null; // 예비 통로로 붙는 중이거나 붙어 있는 연결
let relayT = null;
let relayTries = 0;
let offSince = 0; // 연결을 시도하기 시작한 때(붙으면 0)
let online = false;
let lastPing = 0;
let viewKey = null;
let viewHtml = null;
let panelKey = '';
let panelHtml = null;
let editing = false; // 이미 낸 답을 고치는 중
let chat = []; // { id, pid, nick, av, text, hid }
let lastReact = 0;

// ───────────────────────── 통신 ─────────────────────────
function send(msg) {
  if (conn && conn.open) {
    try { conn.send(msg); return true; } catch { /* 아래에서 false */ }
  }
  return false;
}
function sendOrWarn(msg) {
  const ok = online && send(msg);
  if (!ok) toast('연결 중이에요. 잠시 뒤에 다시 눌러 주세요.');
  return ok;
}

function teardown() {
  const c = conn;
  const p = peer;
  conn = null;
  peer = null;
  if (c && c === relay) relay = null;
  try { if (c) c.close(); } catch { /* 무시 */ }
  try { if (p) p.destroy(); } catch { /* 무시 */ }
}

/** 예비 통로 시도까지 모두 그만둔다(첫 화면으로 돌아가거나 멈출 때, 직접 연결로 붙었을 때). */
function dropRelay() {
  clearTimeout(relayT);
  relayT = null;
  const r = relay;
  relay = null;
  if (r && r !== conn) { try { r.close(); } catch { /* 무시 */ } }
}

/** 직접 연결이 안 열리면 예비 통로로 붙는다. 열쇠 교환이 끝나면 직접 연결 시도를 접고 이 통로로 들어간다. */
function tryRelay() {
  relayT = null;
  if (relay || online || stopped || mode !== 'live' || !relayOk()) return;
  let r;
  try { r = relayDial(room, relayTries++); } catch { return; }
  relay = r;
  r.on('open', () => {
    if (relay !== r) { try { r.close(); } catch { /* 무시 */ } return; }
    // 그 사이 직접 연결이 열렸으면(hello를 이미 보냈으면) 예비 통로는 닫는다.
    if (online || stopped || mode !== 'live' || (conn && conn.open)) return dropRelay();
    const my = ++gen;
    clearTimeout(retryT);
    retryT = null;
    clearTimeout(openT);
    teardown();
    conn = r;
    try { r.send({ t: 'hello', key: me.key, epoch: me.epoch || '' }); } catch { /* 닫혔으면 아래 close에서 다시 붙는다 */ }
    openT = setTimeout(() => { if (my === gen && !online) lost(my); }, 12000);
  });
  r.on('data', (m) => { if (conn === r) onData(m); });
  r.on('close', () => {
    if (relay === r) relay = null;
    if (conn === r) { conn = null; lost(gen); } else if (mode === 'live' && !online && !stopped && !relayT) relayT = setTimeout(tryRelay, 1500);
  });
}

function connect() {
  const my = ++gen;
  clearTimeout(retryT);
  retryT = null;
  clearTimeout(openT);
  teardown();
  online = false;
  renderNet();
  if (!offSince) offSince = Date.now();
  if (!relay && !relayT) relayT = setTimeout(tryRelay, Math.max(0, RELAY_AFTER - (Date.now() - offSince)));
  let p;
  try { p = newPeer(); } catch { return lost(my); }
  peer = p;
  openT = setTimeout(() => { if (my === gen && !online) lost(my); }, 12000);
  p.on('open', () => {
    if (my !== gen) return;
    const c = p.connect(peerId(room), { reliable: true, serialization: 'json' });
    conn = c;
    c.on('open', () => { if (my === gen && conn === c) c.send({ t: 'hello', key: me.key, epoch: me.epoch || '' }); });
    c.on('data', (m) => { if (my === gen && conn === c) onData(m); });
    c.on('close', () => lost(my));
    c.on('error', () => lost(my));
  });
  p.on('error', (err) => {
    if (my !== gen) return;
    if (err.type === 'peer-unavailable') { hostMissing = true; render(); }
    lost(my);
  });
  p.on('disconnected', () => { if (my === gen && !online) lost(my); });
}

function lost(my) {
  if (my !== gen || stopped || mode !== 'live') return;
  online = false;
  renderNet();
  render();
  if (!retryT) retryT = setTimeout(() => { retryT = null; if (mode === 'live' && !stopped) connect(); }, 2000);
}

function stop(text) {
  stopped = text;
  gen++;
  clearTimeout(retryT);
  dropRelay();
  teardown();
  render();
}

function onData(m) {
  if (!m || typeof m !== 'object') return;
  switch (m.t) {
    case 'offer':
      // 아직 입장 전: TV가 닉네임을 하나 뽑아 줬다
      online = true;
      offSince = 0;
      dropRelay(); // 직접 연결로 붙었으면 예비 통로 시도를 접는다(예비 통로로 붙었으면 그대로 둔다)
      hostMissing = false;
      lastPing = Date.now();
      clearTimeout(openT);
      offer = { nick: m.nick, av: m.av };
      joining = false;
      S = null;
      render();
      break;
    case 'joined':
      online = true;
      offSince = 0;
      dropRelay();
      hostMissing = false;
      lastPing = Date.now();
      clearTimeout(openT);
      me.room = room;
      me.epoch = m.epoch || '';
      saveMe();
      offer = null;
      joining = false;
      joinErr = '';
      resetNote = false;
      renderNet();
      break;
    case 'reject':
      joinErr = {
        full: '방이 꽉 찼어요 (최대 8명).',
        bad: '들어갈 수 없어요. 다시 시도해 주세요.',
      }[m.reason] || '들어갈 수 없어요. 다시 시도해 주세요.';
      mode = 'form';
      S = null;
      offer = null;
      gen++;
      dropRelay();
      teardown();
      render();
      break;
    case 'state':
      if (!S || S.ph !== m.ph || S.st !== m.st || (S.q && m.q && S.q.qi !== m.q.qi)) editing = false;
      S = m;
      render();
      break;
    case 'chatlog':
      chat = Array.isArray(m.list) ? m.list : [];
      renderChat(true);
      break;
    case 'chat':
      if (m.m && !chat.some((x) => x.id === m.m.id)) {
        chat.push(m.m);
        if (chat.length > 120) chat.splice(0, chat.length - 120);
        renderChat(S && m.m.pid === S.you.id);
      }
      break;
    case 'chathide': {
      const x = chat.find((c) => c.id === m.id);
      if (x) { x.hid = !!m.hid; renderChat(false); }
      break;
    }
    case 'ping':
      lastPing = Date.now();
      send({ t: 'pong' });
      break;
    case 'reset':
      // 관리자가 '참가자 전체 리셋'을 눌렀다(또는 리셋 전 기록으로 다시 붙으려 했다).
      // 저장된 기록을 지우고 처음(닉네임 뽑기)부터 다시 들어간다. 방 코드는 주소에 남아 있다.
      wipeSaved();
      try { sessionStorage.setItem(NOTE_KEY, '1'); } catch { /* 무시 */ }
      gen++;
      clearTimeout(retryT);
      dropRelay();
      teardown();
      location.reload();
      break;
    case 'replaced':
      stop('다른 화면에서 같은 자리로 접속했어요. 이 화면은 닫아도 돼요.');
      break;
    case 'kicked':
      wipeSaved();
      stop('호스트가 내보냈어요. 다시 들어오려면 QR을 다시 찍어 주세요.');
      break;
    default:
      break;
  }
}

setInterval(() => {
  if (mode === 'live' && online && Date.now() - lastPing > 10000) lost(gen);
}, 2000);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  keepAwake();
  // 화면을 껐다 켜면 연결이 죽어 있을 수 있다. 바로 다시 붙는다.
  if (mode === 'live' && !stopped && (!online || Date.now() - lastPing > 6000)) connect();
});

// ───────────────────────── 입장 전 화면 ─────────────────────────
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, 2600);
}

function renderNet() {
  const el = $('#net');
  el.hidden = mode !== 'live' || online || !!stopped || !S;
  el.textContent = '📡 다시 연결하는 중…';
}

const ADMIN_LINK = '<a class="admin-link" href="host.html">🔒 관리자 모드</a>';
const hero = (body, admin = true) => `<div class="hero">
    <div class="hero-avs" aria-hidden="true">${avatar('otter')}${avatar('cat')}${avatar('rabbit')}</div>
    <p class="hero-brand">한켠</p>
    <h1 class="hero-title">내향인 소셜링</h1>
    ${body}
  </div>${admin ? ADMIN_LINK : ''}`;

function viewForm() {
  return hero(`
    ${resetNote ? '<p class="reset-note">🔄 <b>새로 시작했어요.</b> 다시 입장해 주세요.</p>' : ''}
    <form id="roomForm" class="stack">
      <label for="roomInput">방 코드 <small>(TV에 보이는 숫자 4자리)</small></label>
      <input id="roomInput" class="code-input" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="0000" autocomplete="off" enterkeyhint="go">
      ${joinErr ? `<p class="err">${esc(joinErr)}</p>` : ''}
      <button class="btn btn-primary btn-block">들어가기</button>
    </form>
    <p class="fine">이름은 묻지 않아요. 귀여운 동물 닉네임을 뽑아 드려요.</p>`);
}

function viewConnecting() {
  return hero(`
    <div class="spinner"></div>
    <p class="sub">${hostMissing ? `방 <b>${esc(room)}</b>을 찾는 중이에요…<br>TV에 보이는 방 코드가 맞는지 확인해 주세요.` : '방에 들어가는 중…'}</p>
    ${hostMissing ? '<a class="btn btn-ghost btn-block" href="play.html">방 코드 다시 입력</a>' : ''}`);
}

function viewStopped() {
  return hero(`<p class="sub">${esc(stopped)}</p><button class="btn btn-primary btn-block" data-act="reload">다시 들어가기</button>`, false);
}

/** 닉네임 뽑기 + 아바타 고르기 */
function viewPick() {
  const av = pickedAv || offer.av;
  return `<div class="pick">
    ${resetNote ? '<p class="reset-note">🔄 <b>새로 시작했어요.</b> 다시 입장해 주세요.</p>' : ''}
    <p class="pick-label">오늘 내 이름은</p>
    <div class="pick-card">
      <div class="pick-av">${avatar(av)}</div>
      <b id="nick" class="pick-nick">${esc(offer.nick)}</b>
      <button class="btn btn-ghost btn-sm" data-act="reroll">🎲 다시 뽑기</button>
    </div>
    <p class="pick-label">캐릭터 고르기</p>
    <div class="av-grid" role="radiogroup" aria-label="아바타">${ANIMALS.map((a) => `<button class="av-btn ${a.id === av ? 'on' : ''}" data-act="av" data-v="${a.id}" role="radio" aria-checked="${a.id === av}" aria-label="${a.name}">${avatar(a.id)}</button>`).join('')}</div>
    <button class="btn btn-primary btn-block" data-act="join" ${joining ? 'disabled' : ''}>${joining ? '들어가는 중…' : '이 이름으로 입장'}</button>
    <p class="fine">실명은 쓰지 않아요. 응답도 모두 익명이에요.</p>
  </div>${ADMIN_LINK}`;
}

// ───────────────────────── 입장 후: 위쪽 응답창 ─────────────────────────
const quiet = (emoji, title, sub = '') => `<div class="quiet"><span>${emoji}</span><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
const done = (label, value, canEdit = true) => `<div class="done"><span class="done-check">✓</span><div class="done-body"><small>${label}</small><b>${esc(value)}</b></div>${canEdit ? '<button class="btn btn-ghost btn-xs" data-act="edit">바꾸기</button>' : ''}</div>`;
const lineForm = (placeholder, value, max, btn = '보내기') => `<form id="lineForm" class="line-form"><input id="lineInput" maxlength="${max}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" enterkeyhint="send"><button class="btn btn-primary">${btn}</button></form>`;

function panelView() {
  const q = S.q;
  if (!q) {
    if (S.ph === 'lobby') return ['lobby', quiet('🌙', '입장 완료!', '곧 시작해요. 호스트 화면을 봐 주세요.')];
    if (S.ph === 'bye') return ['bye', quiet('🏠', '오늘 고마웠어요', '조심히, 조용히 들어가요.')];
    return ['idle', quiet('👀', '호스트 화면을 봐 주세요')];
  }
  if (q.kind === 'photo') return ['photo', quiet('🖼', '화면의 사진을 봐 주세요', '떠오르는 단어 하나를 아래 채팅에 적어 주세요.')];
  if (q.kind === 'grp') {
    if (!q.no) return ['grp', quiet('🪑', '조를 정하는 중이에요', '호스트 화면을 봐 주세요.')];
    return ['grp', `<div class="grp-card">
      <p class="grp-me">나는 <b>${q.no}조</b>${q.brk ? ` <small>테이블 ${q.no}</small>` : ''}</p>
      <div class="grp-mates">${q.members.map((m) => `<span class="mate ${m.me ? 'me' : ''}">${avatar(m.av)}${esc(m.nick)}</span>`).join('')}</div>
      <p class="p-hint">${q.brk ? `잠깐 쉬고, 2부 <b>${esc(q.part2)}</b>에서 만나요.` : '2부에서 같은 테이블에 앉아요.'}</p>
    </div>`];
  }
  if (q.kind === 'close') {
    if (S.st !== 'collect') return ['close-r', quiet('💌', '한 줄 카드가 화면에 나오고 있어요')];
    if (q.mine && !editing) return ['close-d', done('익명으로 보냈어요', q.mine)];
    return ['close', `<p class="p-label">마무리</p><p class="p-q">${esc(q.prompt)}</p>${lineForm(q.hint, q.mine || '', ANSWER_MAX)}<p class="p-hint">익명이에요. 건너뛰어도 괜찮아요.</p>`];
  }
  // 설문 문항
  const label = `<p class="p-label">질문 ${q.qi + 1}/${q.total} · ${TYPES[q.type]}</p>`;
  const key = 'q' + q.qi;
  if (S.st === 'reveal') {
    if (q.type === 'text') return [key + 'r', `${label}<p class="p-q">${esc(q.text)}</p>${quiet('🃏', '답변 카드가 화면에 공개되고 있어요', q.mine ? `내 답: ${esc(q.mine)}` : '')}`];
    const n = q.counts.reduce((a, b) => a + b, 0);
    const max = Math.max(...q.counts, 1);
    return [key + 'r', `${label}<p class="p-q">${esc(q.text)}</p>
      <ol class="mini-bars">${q.opts.map((o, i) => `<li class="${q.mine === i ? 'mine' : ''}"><span class="mb-label">${esc(o)}${q.mine === i ? ' <em>내 답</em>' : ''}</span><span class="mb-bar"><i style="width:${(q.counts[i] / max) * 100}%"></i></span><b>${q.counts[i]}</b></li>`).join('')}</ol>
      <p class="p-hint">${n}명이 답했어요. 누가 골랐는지는 비밀!</p>`];
  }
  if (q.mine != null && !editing) return [key + 'd', `${label}<p class="p-q small">${esc(q.text)}</p>${done('익명으로 보냈어요', q.type === 'text' ? q.mine : q.opts[q.mine])}`];
  if (q.type === 'text') return [key, `${label}<p class="p-q">${esc(q.text)}</p>${lineForm('짧게 한 줄', q.mine || '', ANSWER_MAX)}<p class="p-hint">누가 썼는지는 아무도 몰라요.</p>`];
  return [key, `${label}<p class="p-q">${esc(q.text)}</p>
    <div class="opts ${q.type} ${q.type === 'choice' && q.opts.every((o) => [...o].length <= 8) ? 'two' : ''}">${q.opts.map((o, i) => `<button class="opt ${q.mine === i ? 'on' : ''}" data-act="ans" data-i="${i}">${q.type === 'balance' ? `<i>${i ? 'B' : 'A'}</i>` : ''}<span>${esc(o)}</span></button>`).join('')}</div>`];
}

function renderPanel() {
  const [key, html] = panelView();
  const el = $('#panel');
  if (html !== panelHtml) {
    const fresh = key !== panelKey;
    // 글을 쓰는 중에 다른 사람 때문에 화면이 다시 그려져도 쓰던 글이 사라지지 않게
    const typing = !fresh && $('#lineInput') ? $('#lineInput').value : null;
    panelHtml = html;
    panelKey = key;
    el.innerHTML = html;
    el.classList.toggle('fresh', fresh);
    if (typing != null && $('#lineInput')) $('#lineInput').value = typing;
    if (fresh) el.scrollTop = 0;
  }
  el.dataset.view = key;
}

// ───────────────────────── 채팅·리액션 ─────────────────────────
function renderChat(toBottom) {
  const el = $('#chat');
  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  const myId = S ? S.you.id : -1;
  el.innerHTML = chat.length ? chat.map((m) => {
    const mine = m.pid === myId;
    const body = m.hid ? '<p class="bubble hid">가려진 메시지예요</p>' : `<p class="bubble">${esc(m.text)}</p>`;
    return mine
      ? `<li class="msg mine">${body}</li>`
      : `<li class="msg">${avatar(m.av)}<div class="msg-body"><span class="msg-nick">${esc(m.nick)}</span>${body}</div></li>`;
  }).join('') : '<li class="chat-empty">여기는 익명 채팅방이에요.<br>닉네임으로만 보여요 💬</li>';
  if (toBottom || near) el.scrollTop = el.scrollHeight;
}

function renderReacts() {
  $('#reacts').innerHTML = REACTIONS.map((r, i) => `<button class="react" data-k="${i}" aria-label="${r.l}"><i>${r.e}</i><small>${r.l}</small></button>`).join('');
}

function react(btn) {
  const now = Date.now();
  if (now - lastReact < 180) return; // 연타 제한(가볍게)
  lastReact = now;
  if (!sendOrWarn({ t: 'react', k: Number(btn.dataset.k) })) return;
  btn.classList.remove('pop');
  void btn.offsetWidth;
  btn.classList.add('pop');
  const f = document.createElement('span');
  f.className = 'fly';
  f.textContent = REACTIONS[Number(btn.dataset.k)].e;
  btn.appendChild(f);
  f.addEventListener('animationend', () => f.remove());
  setTimeout(() => f.remove(), 1200);
}

// ───────────────────────── 그리기 ─────────────────────────
function render() {
  const inRoom = mode === 'live' && !!S && !stopped;
  $('#room').hidden = !inRoom;
  app.hidden = inRoom;
  document.body.dataset.view = inRoom ? 'room' : 'join';
  if (inRoom) {
    const h = avatar(S.you.av);
    if ($('#topAv')._html !== h) { $('#topAv')._html = h; $('#topAv').innerHTML = h; }
    $('#topNick').textContent = S.you.nick;
    $('#topGrp').hidden = !S.grp;
    $('#topGrp').textContent = S.grp ? `${S.grp}조` : '';
    renderPanel();
    if (viewKey !== 'room') { viewKey = 'room'; viewHtml = null; renderChat(true); }
  } else {
    let key;
    let html;
    if (stopped) [key, html] = ['stopped', viewStopped()];
    else if (mode === 'form') [key, html] = ['form', viewForm()];
    else if (offer) [key, html] = ['pick', viewPick()];
    else [key, html] = ['connecting', viewConnecting()];
    if (html !== viewHtml) {
      const fresh = key !== viewKey;
      viewHtml = html;
      app.innerHTML = html;
      app.classList.toggle('fresh', fresh);
      if (fresh) {
        viewKey = key;
        window.scrollTo(0, 0);
        if (key === 'form' && $('#roomInput')) $('#roomInput').focus();
      }
    }
    panelHtml = null;
    panelKey = '';
  }
  renderNet();
}

// ───────────────────────── 누르기·입력 ─────────────────────────
document.addEventListener('click', (e) => {
  const r = e.target.closest('.react');
  if (r) { keepAwake(); return react(r); }
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const act = b.dataset.act;
  keepAwake();
  if (act === 'reload') return location.reload();
  if (act === 'reroll') { sendOrWarn({ t: 'reroll' }); pickedAv = ''; return; }
  if (act === 'av') { pickedAv = b.dataset.v; return render(); }
  if (act === 'join') {
    if (!offer) return;
    if (sendOrWarn({ t: 'join', av: pickedAv || offer.av })) { joining = true; render(); setTimeout(() => { if (joining) { joining = false; render(); } }, 5000); }
    return;
  }
  if (!S) return;
  const q = S.q || {};
  if (act === 'edit') { editing = true; renderPanel(); const i = $('#lineInput'); if (i) i.focus(); return; }
  if (act === 'ans') {
    if (sendOrWarn({ t: 'ans', qi: q.qi, v: Number(b.dataset.i) })) editing = false;
  }
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  keepAwake();
  const id = e.target.id;
  if (id === 'roomForm') {
    const code = $('#roomInput').value.replace(/\D/g, '');
    if (code.length !== 4) { joinErr = '방 코드는 숫자 4자리예요.'; viewHtml = null; return render(); }
    // 주소에 방 코드를 넣어 다시 연다(새로고침해도 같은 방으로 들어오게)
    location.href = 'play.html?room=' + code;
    return;
  }
  if (id === 'chatForm') {
    const input = $('#chatInput');
    const text = cleanText(input.value, CHAT_MAX);
    if (!text) return;
    if (sendOrWarn({ t: 'chat', text })) input.value = '';
    return;
  }
  if (id === 'lineForm' && S && S.q) {
    const text = cleanText($('#lineInput').value, ANSWER_MAX);
    if (!text) return toast('한 줄 적어 주세요.');
    const ok = S.q.kind === 'close' ? sendOrWarn({ t: 'close', text }) : sendOrWarn({ t: 'ans', qi: S.q.qi, v: text });
    if (ok) { editing = false; $('#lineInput').blur(); }
  }
});

// 키보드가 올라오면 보이는 높이에 맞춰 화면을 줄인다(입력 칸과 리액션 바가 가려지지 않게)
function fitViewport() {
  const vv = window.visualViewport;
  document.documentElement.style.setProperty('--app-h', (vv ? vv.height : window.innerHeight) + 'px');
  if (vv && document.body.dataset.view === 'room') window.scrollTo(0, 0);
}
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', fitViewport);
  window.visualViewport.addEventListener('scroll', fitViewport);
}
window.addEventListener('resize', fitViewport);
fitViewport();

// ───────────────────────── 시작 ─────────────────────────
renderReacts();
render();
if (mode === 'live') connect();
keepAwake();
// 자동 테스트·점검용
window.__play = { get S() { return S; }, get chat() { return chat; }, get offer() { return offer; }, get online() { return online; }, get via() { return !online ? 'offline' : conn && conn.relay ? 'relay' : 'direct'; }, SESSIONS };
