// 화면 크기 점검: 8명이 들어온 상태에서 TV(1920×1080, 1366×768, 1280×720)와 휴대폰(390×844, 360×640)을
// 단계마다 돌려 보며, 닉네임·문항·답이 가장 길 때도 글자나 버튼이 칸 밖으로 나가거나 잘리거나 겹치지 않는지 본다.
// 로컬: node layout.mjs / 배포 주소: BASE_URL=https://bitnana.github.io/hankyeon-introvert SHOTS=0 node layout.mjs
import { setup, sleep, openHost, join, until, G } from './lib.mjs';

const T = await setup({ port: 8812, shots: 'docs/shots', base: process.env.BASE_URL });
const { check, step, shot, BASE } = T;
const TV_SIZES = [[1920, 1080], [1366, 768], [1280, 720]];
const SMALL = { width: 360, height: 640 };

// 가장 긴 경우들: 닉네임 10자, 질문 60자, 보기 24자 × 5개, 주관식 답 40자, 채팅 60자
const LONG_NICKS = ['담요 두른 고슴도치', '코코아 든 고슴도치', '충전 중인 고슴도치', '낮잠 자는 고슴도치', '구석자리 고슴도치', '살금살금 고슴도치', '소곤소곤 고슴도치', '집이 좋은 고슴도치'];
const fill = (base, n) => { let s = base; while ([...s].length < n) s += ' ' + base; return [...s].slice(0, n).join('').trim(); };
const Q60 = fill('오랜만에 잡힌 약속이 당일 아침에 갑자기 취소됐다는 연락을 받았을 때 솔직한 내 속마음은 어느 쪽에 가까운가요', 59) + '?';
const OPT24 = ['아쉽지만 속으로는 조금 다행이라고 생각한다', '이미 이불 속이라 답장도 천천히 보낸다아', '이럴 줄 알고 아직 씻지도 않고 누워 있었다', '다음 약속은 한 달 뒤로 조용히 미루고 싶다', '취소 소식에 배터리가 십 퍼센트쯤 충전된다'].map((o) => fill(o, 24));
const A40 = ['현관문 닫자마자 양말 벗고 소파에 누워서 삼십 분 동안 아무 말도 안 하고 천장만 본다', '손 씻고 잠옷으로 갈아입은 다음에 고양이한테 오늘 있었던 일을 전부 조용히 보고한다'].map((o) => fill(o, 40));
const CELL24 = ['엘리베이터에 아는 사람 있으면 다음 거 탄다', '사람 만나고 오면 혼자 충전 시간이 필요하다', '약속이취소되면속으로는조금다행이라고생각한다아', '집에 오면 바로 편한 옷으로 갈아입는다', '혼밥이 편하다', '자기 전에 휴대폰을 한 시간 넘게 본다', '올해 혼자 여행이나 혼밥에 도전했다', '장바구니에 담아 두고 안 산 게 있다', '낯가림이 있지만 친해지면 말이 많다'];
const HINT40 = fill('모임이 끝나고 집에 돌아오는 길에는 이어폰을 꽂고 아무 말 없이 걷는 시간이 꼭 필요하다', 40);
const CHAT60 = fill('여기 다들 조용한데 채팅은 왜 이렇게 빠른 거죠 저만 타자가 느린 건가요 그래도 이런 분위기 너무 좋아요 다음에도 꼭 올게요', 60);
const CONTENT = {
  qs: [
    { id: 'L1', cat: 'A', type: 'choice', text: Q60, opts: OPT24 },
    { id: 'L2', cat: 'B', type: 'balance', text: Q60, opts: [fill('주말 내내 아무도 안 만나고 집에만 있기', 24), fill('하루는 나가 놀고 하루는 집에서 쉬기', 24)] },
    { id: 'L3', cat: 'C', type: 'text', text: Q60, opts: [] },
    { id: 'L4', cat: 'D', type: 'choice', text: '짧은 질문?', opts: ['네', '아니요', '글쎄요'] },
    { id: 'L5', cat: 'C', type: 'text', text: '한 단어로?', opts: [] },
  ],
  sets: { A: ['L1', 'L2', 'L3', 'L4', 'L5'], B: ['L2', 'L1', 'L5', 'L4', 'L3'] },
};

/** TV 화면: 칸 밖으로 나간 것, 잘린 글자, 겹친 것을 찾는다. */
function tvProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const W = innerWidth;
    const H = innerHeight;
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('[hidden]'); };
    const name = (el) => (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : el.id ? '#' + el.id : el.tagName.toLowerCase()) + (el.textContent ? `"${el.textContent.trim().slice(0, 12)}"` : '');
    const root = document.documentElement;
    if (root.scrollWidth > W + 1 || root.scrollHeight > H + 1) out.push(`화면 스크롤 ${root.scrollWidth}x${root.scrollHeight}`);
    const within = (el, box, why, axis = 'xy') => {
      const r = el.getBoundingClientRect();
      const x = r.left < box.left - 1.5 || r.right > box.right + 1.5;
      const y = r.top < box.top - 1.5 || r.bottom > box.bottom + 1.5;
      if ((axis.includes('x') && x) || (axis.includes('y') && y)) out.push(`${why}: ${name(el)}`);
    };
    // 1) 화면 안에 있어야 하는 것
    const screen = { left: 0, top: 0, right: W, bottom: H };
    for (const el of document.querySelectorAll('#topbar > *, #controls > *, #side, #side > *:not(#floatLayer), .cf-box, .ed-box, .gate-box, .sq-box, #tvToast')) if (vis(el)) within(el, screen, '화면 밖');
    // 설문 QR 단추: 어느 단계에서도 위쪽 띠의 맨 오른쪽에 보여야 한다
    const sq = document.querySelector('#surveyBtn');
    if (!sq || !vis(sq)) out.push('설문 QR 단추가 안 보인다');
    else if ([...document.querySelectorAll('#topbar > *')].some((el) => el.getBoundingClientRect().right > sq.getBoundingClientRect().right + 1)) out.push('설문 QR 단추가 맨 오른쪽이 아니다');
    // 2) 본문 칸(#main) 안에 있어야 하는 것
    const view = document.querySelector('#lobbyView:not([hidden]), #dynView:not([hidden])');
    const main = document.querySelector('#main').getBoundingClientRect();
    if (view) for (const el of view.querySelectorAll('.view > *, .q-head > *, .opts li, .bal-card, .vs, .bars li > *, .split, .card, .grp, .count-row > *, .view-btns > *, .text-wait > *, .lobby-left, .lobby-right > *, .person, .photo-box, .photo-side > *, .word, .bye-avs, .btn, .bgr-head > *, .bgr-mem li, .bgr-board li, .bg-tip')) if (vis(el)) within(el, main, '본문 칸 밖');
    // 3) 부모 칸 안에 있어야 하는 것
    const pairs = [
      ['.opts li > *', '.opts li'], ['.bal-card > *', '.bal-card'], ['.card > *', '.card'], ['.grp > *', '.grp'], ['.grp li > *', '.grp'], ['.who > *', '.grp li'],
      ['.person > *:not(.kick)', '.person'], ['.lobby-left > *', '.lobby-left'], ['.bars li > *', '.bars'], ['.bar-label > *', '.bar-label'],
      ['.photo-box > *', '.photo-box'], ['.text-wait > *', '.text-wait'], ['.rc', '.react-bar'], ['.rc > *', '.rc'],
      ['.ed-head > *', '.ed-head'], ['.ed-body > *', '.ed-box'], ['.set-cols > *', '.ed-box'], ['.cf-box > *', '.cf-box'], ['.sq-box > *', '.sq-box'],
      ['#steps li', '#steps'], ['.lobby-sess > *', '.lobby-right'], ['.lobby-admin > *', '.lobby-right'],
      ['.bg-row > *', '.bg-card'], ['.bg-mem li', '.bg-card'], ['.bg-who > *', '.bg-who'], ['.bg-stats li > *', '.bg-card'], ['.bgr-cell:not(.hl) > *', '.bgr-cell'], ['.bgr-head > *', '.bgr-head'], ['.bgr-mem li', '.bgr-mem'],
    ];
    for (const [c, p] of pairs) for (const el of document.querySelectorAll(c)) {
      const box = el.closest(p);
      if (!box || !vis(el) || !vis(box)) continue;
      within(el, box.getBoundingClientRect(), `${p} 밖`);
    }
    // 채팅·준비 창 목록은 세로로만 넘겨 본다(가로로 나가면 안 된다)
    for (const [c, p] of [['.chat-msg', '#chatList'], ['.chat-body p', '#chatList'], ['.ed-list li', '.ed-list'], ['.ed-list li > *', '.ed-list'], ['.set-list li > *', '.set-picked']]) for (const el of document.querySelectorAll(c)) {
      const box = el.closest(p);
      if (box && vis(el) && vis(box)) within(el, box.getBoundingClientRect(), `${p} 가로 밖`, 'x');
    }
    // 4) 잘리면 안 되는 글자(칸보다 내용이 크면 잘린 것)
    for (const el of document.querySelectorAll('.card, .bar-label, .person, .who, .q-title, .opts li, .bal-card, .btn, #steps button, .chat-body p, .word, .grp li, .mv, .set-chip, .code, .bgr-cell:not(.hl), .bg-who, .bgr-title, .bgr-stats, .rec-tag')) {
      if (!vis(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'inline') continue;
      if (el.scrollWidth > el.clientWidth + 2 && !el.classList.contains('word')) out.push(`잘린 글자(가로): ${name(el)}`);
      if (cs.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 2) out.push(`잘린 글자(세로): ${name(el)}`);
    }
    // 5) 겹치면 안 되는 것
    const hit = (a, b) => { const x = a.getBoundingClientRect(); const y = b.getBoundingClientRect(); return x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; };
    const groups = ['.view > *', '.q-head > *', '#controls > *', '#topbar > *', '.bars li > *', '.grp li > *', '.grp > *', '.person > *:not(.kick)', '.count-row > *', '.view-btns > *', '.lobby-right > *', '.lobby-left > *', '.card', '.opts li', '.bal > *', '.photo-side > *', '#side > *:not(#floatLayer)', '.chat-msg', '.ed-head > *', '.ed-bar > *', '.set-list li > *', '.ed-list li > *', '.sq-box > *', '.bg-row > *', '.bg-mem li', '.bg-stats li', '.bgr-head > *', '.bgr-mem li', '.bgr-board li'];
    for (const sel of groups) {
      const els = [...document.querySelectorAll(sel)].filter(vis);
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
        const x = els[i]; const y = els[j];
        if (x.parentElement !== y.parentElement && !sel.startsWith('.card') && !sel.startsWith('.chat-msg')) continue;
        if (hit(x, y)) out.push(`겹침: ${name(x)} × ${name(y)}`);
      }
    }
    return [...new Set(out)];
  });
}

/** 휴대폰 화면: 가로로 넘치거나, 채팅·리액션 바가 가려지거나, 글자가 잘린 것을 찾는다. */
function phoneProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const W = innerWidth;
    const H = innerHeight;
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[hidden]'); };
    const name = (el) => (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : el.id ? '#' + el.id : el.tagName.toLowerCase()) + `"${(el.textContent || '').trim().slice(0, 10)}"`;
    if (document.documentElement.scrollWidth > W + 1) out.push(`가로 스크롤 ${document.documentElement.scrollWidth}>${W}`);
    const room = document.querySelector('#room');
    if (room && !room.hidden) {
      if (document.documentElement.scrollHeight > H + 1) out.push(`세로 스크롤 ${document.documentElement.scrollHeight}>${H}`);
      for (const el of document.querySelectorAll('#top, #panel, #chat, #chatForm, #reacts, .react')) {
        const r = el.getBoundingClientRect();
        if (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1) out.push(`화면 밖: ${name(el)}`);
      }
      const chat = document.querySelector('#chat').getBoundingClientRect();
      if (chat.height < 70) out.push(`채팅 칸이 너무 낮다(${Math.round(chat.height)}px)`);
      const panel = document.querySelector('#panel');
      const pr = panel.getBoundingClientRect();
      for (const el of panel.querySelectorAll('*')) {
        if (!vis(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.left < pr.left - 1 || r.right > pr.right + 1) out.push(`응답창 가로 밖: ${name(el)}`);
      }
      for (const el of document.querySelectorAll('.react small, #topNick, .opt, .btn, .mate, #topGrp, .bcell, .bg-rec, .bg-hint-card b, .bg-score, .sh-text')) {
        if (vis(el) && el.scrollWidth > el.clientWidth + 1) out.push(`잘린 글자: ${name(el)}`);
      }
      // 2부 빙고: 칸 글자가 칸 밖으로 나가면 안 되고, 9칸이 응답창 안에서 모두 보여야 한다(스크롤 없이)
      for (const el of document.querySelectorAll('.bcell')) {
        if (!vis(el)) continue;
        const r = el.getBoundingClientRect();
        for (const c of el.querySelectorAll('.bc-t, .bc-s')) { const x = c.getBoundingClientRect(); if (x.top < r.top - 1 || x.bottom > r.bottom + 1 || x.left < r.left - 1 || x.right > r.right + 1) out.push(`칸 밖 글자: ${name(c)}`); }
        if (r.top < pr.top - 1 || r.bottom > pr.bottom + 1) out.push(`빙고 칸이 응답창에서 가려짐: ${name(el)}`);
      }
      const sheet = document.querySelector('#sheet');
      if (sheet && !sheet.hidden) for (const el of sheet.querySelectorAll('.sh-box, .sh-box *')) {
        if (!vis(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1) out.push(`입력 창이 화면 밖: ${name(el)}`);
      }
      for (const el of document.querySelectorAll('#chat .msg, #chat .bubble')) {
        const r = el.getBoundingClientRect();
        if (r.left < -1 || r.right > W + 1) out.push(`채팅 가로 밖: ${name(el)}`);
      }
      // 리액션 버튼은 손가락으로 누를 만큼 커야 한다
      for (const el of document.querySelectorAll('.react')) { const r = el.getBoundingClientRect(); if (r.width < 44 || r.height < 44) out.push(`리액션 버튼이 작다 ${Math.round(r.width)}x${Math.round(r.height)}`); }
    } else {
      for (const el of document.querySelectorAll('#app *')) {
        if (!vis(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.left < -1 || r.right > W + 1) out.push(`가로 밖: ${name(el)}`);
      }
    }
    return [...new Set(out)];
  });
}

try {
  step('준비: TV 1대 + 휴대폰 8대, 가장 긴 닉네임·문항');
  const host = await T.newHost();
  await host.ctx.addInitScript((c) => { try { if (!localStorage.getItem('introvert-content-v1')) localStorage.setItem('introvert-content-v1', JSON.stringify(c)); } catch { /* 무시 */ } }, CONTENT);
  const tv = host.page;
  const code = await openHost(tv, BASE);
  const phones = [];
  for (let i = 0; i < 8; i++) phones.push((await T.newPhone('P' + (i + 1), i >= 6 ? SMALL : undefined)).page);

  let shotNo = 0;
  /** 지금 화면을 TV 3가지 크기와 휴대폰 2가지 크기(큰 것 1대, 작은 것 1대)에서 본다. */
  async function inspect(label, { phoneIdx = [0, 7], shots = false } = {}) {
    shotNo++;
    const bad = [];
    for (const [w, h] of TV_SIZES) {
      await tv.setViewportSize({ width: w, height: h });
      await sleep(250);
      const p = await tvProblems(tv);
      if (p.length) bad.push(`TV ${w}x${h}: ${p.join(' | ')}`);
      if (shots && w !== 1920) await shot(tv, `size-${String(shotNo).padStart(2, '0')}-tv-${w}-${label}`);
    }
    await tv.setViewportSize({ width: 1920, height: 1080 });
    for (const i of phoneIdx) {
      const p = await phoneProblems(phones[i]);
      if (p.length) bad.push(`휴대폰${i >= 6 ? '(360×640)' : '(390×844)'}: ${p.join(' | ')}`);
      if (shots && i >= 6) await shot(phones[i], `size-${String(shotNo).padStart(2, '0')}-phone-360-${label}`);
    }
    check(`${label}: TV 3가지·휴대폰 2가지 크기에서 깨지지 않는다`, !bad.length, bad.join('\n      '));
  }

  // 입장 전 화면(닉네임 뽑기)
  await phones[7].goto(`${BASE}/play.html?room=${code}`);
  await phones[7].waitForSelector('#nick', { timeout: 30000 });
  await phones[0].goto(`${BASE}/play.html`);
  await phones[0].waitForSelector('#roomInput');
  await inspect('입장-전', { shots: true });
  for (let i = 0; i < 8; i++) await join(phones[i], BASE, code);
  await until(() => G(tv, () => window.__intro.G.players.filter((p) => p.connected).length === 8));
  // 닉네임을 가장 긴 것으로 바꿔 놓는다(실제로는 TV가 뽑지만, 길이만 최악으로)
  await G(tv, (names) => { const I = window.__intro; I.G.players.forEach((p, i) => { p.nick = names[i]; p.av = 'hedgehog'; }); I.sync(); }, LONG_NICKS);
  await until(async () => (await phones[7].textContent('#topNick')) === LONG_NICKS[7]);
  for (let i = 0; i < 6; i++) { await phones[i].fill('#chatInput', i % 2 ? CHAT60 : '짧은 한 줄'); await phones[i].click('#chatForm button'); await sleep(120); }
  await until(() => G(tv, () => window.__intro.G.chat.length === 6));
  check('준비 완료(8명, 긴 닉네임, 긴 채팅)', await G(tv, () => window.__intro.G.players.length === 8 && window.__intro.setOk('A') && window.__intro.setOk('B')));

  step('로비 · 준비 창');
  await inspect('로비', { shots: true });
  await tv.click('[data-act="ed-open"]');
  await inspect('준비-문항DB', { phoneIdx: [] });
  await tv.click('[data-act="ed-add"]');
  await inspect('준비-문항추가', { phoneIdx: [] });
  await tv.click('[data-act="ed-paste"]');
  await inspect('준비-붙여넣기', { phoneIdx: [] });
  await tv.click('[data-act="ed-tab"][data-v="A"]');
  await inspect('준비-5문항', { phoneIdx: [], shots: true });
  await tv.click('[data-act="ed-close"]');
  await tv.click('[data-act="reset"]');
  await inspect('리셋-확인창', { phoneIdx: [] });
  await tv.click('[data-act="cf-no"]');
  await tv.click('#surveyBtn');
  await inspect('설문QR-창-로비', { phoneIdx: [] });
  await tv.keyboard.press('Escape');

  step('설문 5문항(가장 긴 문항·보기·답)');
  for (let qi = 0; qi < 5; qi++) {
    await tv.click('[data-act="next"]');
    const q = CONTENT.qs[qi];
    await phones[0].waitForSelector(`#panel[data-view="q${qi}"]`);
    await phones[7].waitForSelector(`#panel[data-view="q${qi}"]`);
    await inspect(`질문${qi + 1}-${q.type}-응답`, { shots: qi < 3 });
    for (let i = 0; i < 8; i++) {
      if (q.type === 'text') { await phones[i].fill('#lineInput', qi === 2 ? A40[i % 2] : '귤'); await phones[i].click('#lineForm button'); } else await phones[i].click(`#panel .opt[data-i="${i % q.opts.length}"]`);
    }
    await until(() => G(tv, (k) => Object.keys(window.__intro.G.survey.answers[k]).length === 8, qi));
    await inspect(`질문${qi + 1}-${q.type}-응답완료`);
    if (qi === 0) {
      // 진행 중에 설문 QR 창을 띄웠을 때(가장 긴 단계 표시 "설문 1/5"와 함께)
      await tv.click('#surveyBtn');
      await inspect('설문QR-창', { phoneIdx: [], shots: true });
      await tv.click('#sqClose');
      check('설문 QR 창을 닫으면 질문 1 화면 그대로', await G(tv, () => window.__intro.cur().ph === 'survey' && window.__intro.cur().qi === 0 && document.querySelector('#surveyQr').hidden));
    }
    await tv.click('[data-act="next"]');
    if (q.type === 'text') {
      await inspect(`질문${qi + 1}-카드-뒷면`);
      await tv.click('[data-act="cards-all"]');
      await until(async () => (await tv.$$('.card.open')).length === 8);
    }
    await sleep(800);
    await inspect(`질문${qi + 1}-${q.type}-공개`, { shots: qi < 3 });
  }

  step('조 편성 · 휴식');
  await tv.click('[data-act="next"]');
  await phones[7].waitForSelector('#panel[data-view="grp"]');
  await inspect('조편성-4+4', { shots: true });
  const mover = await G(tv, () => window.__intro.G.groups[0][0]);
  await tv.click(`.mv[data-id="${mover}"]`);
  await until(() => G(tv, () => window.__intro.G.groups[1].length === 5));
  await inspect('조편성-3+5');
  await tv.click('[data-act="next"]');
  await sleep(400);
  await inspect('휴식-2부안내', { shots: true });
  // 쉬는 시간: 기록러 단추(회차 A)
  await phones[0].waitForSelector('[data-act="bg-claim"]');
  await inspect('휴식-기록러-정하기');
  const recs = await G(tv, () => { const I = window.__intro; return I.G.groups.map((g) => g[g.length - 1]); });
  const recIdx = await G(tv, (ids) => ids.map((id) => window.__intro.G.players.findIndex((p) => p.id === id)), recs);
  for (const i of recIdx) await phones[i].click('[data-act="bg-claim"]');
  await until(async () => (await tv.$$('.rec-tag')).length === 2);
  await inspect('휴식-기록러-정함');

  step('2부 빙고(가장 긴 칸·카드·닉네임, 3명 + 5명)');
  await tv.click('[data-act="next"]');
  for (const p of phones) await p.waitForSelector('#panel[data-view="bingo"]');
  await inspect('빙고-빈판', { phoneIdx: [0, 7, recIdx[0]] });
  // 판을 가장 긴 글로 가득 채운다(확정·확정 전·⭐ 섞어서, 빙고 줄도 나오게)
  await G(tv, ([cells, hint]) => {
    const I = window.__intro;
    I.G.bingo.boards.forEach((b, g) => {
      if (!b) return;
      b.cells = cells.map((t, i) => ({ t, own: i % 2 === 0, ok: g === 0 ? i !== 5 : i < 4 }));
      b.hint = hint; b.hintN = 12; b.hintBy = I.G.groups[g][0];
    });
    I.sync();
  }, [CELL24, HINT40]);
  await until(async () => (await phones[7].$$('.bcell.ok')).length >= 4 && (await phones[0].$$('.bcell.ok')).length >= 4);
  await inspect('빙고-가득', { shots: true, phoneIdx: [0, 7, recIdx[0], recIdx[1]] });
  // 기록러의 입력 창(빈 칸 입력 / 적힌 칸 확정)
  const recPhone = phones[recIdx[0]];
  await recPhone.click('.bcell[data-i="5"]');
  await recPhone.waitForSelector('[data-act="bg-ok"]');
  await inspect('빙고-확정-창', { phoneIdx: [recIdx[0]] });
  await recPhone.click('[data-act="bg-edit"]');
  await recPhone.waitForSelector('#cellInput');
  await inspect('빙고-입력-창', { phoneIdx: [recIdx[0]] });
  await recPhone.click('[data-act="bg-close"]');
  // 기록러가 끊긴 조(이어받기 단추), 한 조에 7명이 몰린 경우
  await G(tv, () => { const I = window.__intro; const big = I.G.groups.findIndex((g) => g.length === 5); const small = 1 - big; I.G.groups[big].push(...I.G.groups[small].splice(0, 2)); I.sync(); });
  await until(() => G(tv, () => window.__intro.G.groups.some((g) => g.length === 7)));
  await sleep(300);
  await inspect('빙고-1명+7명', { shots: true });
  await G(tv, () => { const I = window.__intro; const big = I.G.groups.findIndex((g) => g.length === 7); I.G.groups[1 - big].push(...I.G.groups[big].splice(5, 2)); I.sync(); });
  await until(() => G(tv, () => window.__intro.G.groups.every((g) => g.length === 3 || g.length === 5)));
  await tv.click('[data-act="next"]');
  await phones[0].waitForSelector('#panel[data-view="bingo-r"]');
  await sleep(400);
  await inspect('빙고판-공개-1조', { shots: true });
  await tv.click('.bgr-cell[data-i="2"]');
  await sleep(400);
  await inspect('빙고판-공개-하이라이트', { shots: true, phoneIdx: [] });
  await tv.click('.bgr-cell[data-i="2"]');
  await tv.click('[data-act="next"]');
  await sleep(400);
  await inspect('빙고판-공개-2조');
  await tv.click('[data-act="next"]');
  await phones[0].waitForSelector('#panel[data-view="bye"]');
  await sleep(400);
  await inspect('마무리-인사', { shots: true });
  check('마무리에는 입력 칸이 없다(회차 A)', (await phones[0].$$('#lineInput')).length === 0 && (await tv.evaluate(() => document.querySelector('#dynView').innerText)).includes('정각에 깔끔하게 해산'));

  step('준비 창: 빙고 힌트 카드');
  await tv.click('[data-act="lobby"]');
  await tv.click('[data-act="ed-open"]');
  await tv.click('[data-act="ed-tab"][data-v="hints"]');
  await inspect('준비-빙고카드', { phoneIdx: [], shots: true });
  await tv.click('[data-act="hint-add"]');
  await tv.fill('#hintForm [name=text]', HINT40);
  await tv.click('#hintForm button.btn-primary');
  await tv.click('[data-act="hint-paste"]');
  await inspect('준비-빙고카드-붙여넣기', { phoneIdx: [] });
  await tv.click('[data-act="ed-close"]');

  step('회차 B 마무리 한 줄(그대로)');
  await tv.click('[data-act="session"][data-v="B"]');
  await tv.click('[data-act="next"]');
  await tv.click('#steps [data-v="closing"]');
  await phones[0].waitForSelector('#panel[data-view="close"]');
  await inspect('마무리B-받는중');
  for (let i = 0; i < 8; i++) { await phones[i].fill('#lineInput', A40[i % 2]); await phones[i].click('#lineForm button'); }
  await until(() => G(tv, () => Object.keys(window.__intro.G.closing.answers).length === 8));
  await inspect('마무리B-작성완료');
  await tv.click('[data-act="next"]');
  await tv.click('[data-act="cards-all"]');
  await until(async () => (await tv.$$('.card.open')).length === 8);
  await sleep(600);
  await inspect('마무리B-카드', { shots: true });
  await tv.click('[data-act="next"]');
  await sleep(400);
  await inspect('끝인사B');

  step('회차 B 오프닝(사진)');
  await tv.click('[data-act="lobby"]');
  await tv.click('[data-act="session"][data-v="B"]');
  await tv.click('[data-act="next"]');
  await phones[0].waitForSelector('#panel[data-view="photo"]');
  await inspect('오프닝B-사진없음');
  // 세로로 긴 사진(휴대폰 사진)도 칸 안에 들어가야 한다
  const tall = await tv.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 1300; const x = c.getContext('2d'); x.fillStyle = '#7f9a7a'; x.fillRect(0, 0, 600, 1300); x.fillStyle = '#fffdf8'; x.fillRect(60, 60, 480, 1180); return c.toDataURL('image/png').split(',')[1]; });
  await tv.setInputFiles('#photoFile', { name: 'tall.png', mimeType: 'image/png', buffer: Buffer.from(tall, 'base64') });
  await until(() => tv.evaluate(() => { const i = document.querySelector('.photo-box img'); return !!i && i.naturalWidth > 0; }));
  for (let i = 0; i < 8; i++) { await phones[i].fill('#chatInput', i % 3 ? '눈사람' : '코코아 한 잔 들고 창밖 보는 겨울 오후'); await phones[i].click('#chatForm button'); await sleep(100); }
  await until(async () => (await tv.$$('.word:not(.ghost)')).length === 8);
  await inspect('오프닝B-세로사진', { shots: true });
  const wide = await tv.evaluate(() => { const c = document.createElement('canvas'); c.width = 2400; c.height = 700; const x = c.getContext('2d'); x.fillStyle = '#6f8ea3'; x.fillRect(0, 0, 2400, 700); return c.toDataURL('image/png').split(',')[1]; });
  await tv.evaluate(() => localStorage.removeItem('introvert-photo-v1'));
  await tv.setInputFiles('#photoFile', { name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(wide, 'base64') });
  await until(() => tv.evaluate(() => { const i = document.querySelector('.photo-box img'); return !!i && i.naturalWidth > i.naturalHeight; }));
  await inspect('오프닝B-가로사진');
  const imgIn = await tv.evaluate(() => { const i = document.querySelector('.photo-box img').getBoundingClientRect(); const b = document.querySelector('.photo-box').getBoundingClientRect(); return i.left >= b.left - 1 && i.right <= b.right + 1 && i.top >= b.top - 1 && i.bottom <= b.bottom + 1; });
  check('사진이 칸 안에 들어간다', imgIn);

  // 이 브라우저에 넣어 둔 테스트용 문항·사진을 지운다
  await tv.evaluate(() => { localStorage.removeItem('introvert-content-v1'); localStorage.removeItem('introvert-photo-v1'); });
} catch (e) {
  await T.finish(e);
}
await T.finish();
