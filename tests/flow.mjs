// 기능 점검: TV 1대 + 휴대폰 8대를 실제 PeerJS로 연결해 처음부터 끝까지 진행해 본다.
// 입장 8명(닉네임 중복 없음) → (회차 A는 오프닝 없이) 설문 응답·공개 → 채팅·리액션 → 조 편성·이동 → 휴식 → 2부 빙고 → 마무리 인사(입력 없음)
//   → 관리자 편집(문항·사진·빙고 힌트 카드) → 리셋 → 회차 B(사진 오프닝, 마무리 한 줄)
// 2부 빙고의 자세한 확인(기록러 이어받기·TV 새로고침·WebKit iPhone)은 bingo.mjs 에 있다.
// 로컬: node flow.mjs / 배포 주소: BASE_URL=https://bitnana.github.io/hankyeon-introvert SHOTS=0 node flow.mjs
import zlib from 'node:zlib';
import { setup, sleep, openHost, join, until, G, ADMIN_PASSWORD, bingoCell, bingoWrite, bingoAgree } from './lib.mjs';

const T = await setup({ port: 8811, shots: 'docs/shots', base: process.env.BASE_URL });
const { check, step, shot, BASE } = T;

const next = (tv) => tv.click('[data-act="next"]');
const cur = (tv) => G(tv, () => window.__intro.cur());
const panel = (page, view) => page.waitForSelector(`#panel[data-view="${view}"]`, { timeout: 15000 });
const pick = async (page, qi, i) => { await panel(page, 'q' + qi); await page.click(`#panel .opt[data-i="${i}"]`); await panel(page, `q${qi}d`); };
const line = async (page, view, text) => { await panel(page, view); await page.fill('#lineInput', text); await page.click('#lineForm button'); };
const mainText = (tv) => tv.evaluate(() => document.querySelector('#dynView').innerText);

/** 테스트용 사진(단색 PNG)을 만든다. */
function png(w, h, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0).map((_, i) => [r, g, b][i % 3])]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

try {
  // ───────────────────────── 관리자 입구 ─────────────────────────
  step('관리자 모드 (비밀번호)');
  {
    const { ctx, page } = await T.newHost({ locked: true });
    await page.goto(`${BASE}/host.html?new=1`);
    await page.waitForSelector('#gate:not([hidden])');
    check('비밀번호 창이 먼저 뜬다', await page.isVisible('#gateInput'));
    check('통과 전에는 진행 화면이 열리지 않는다', await page.evaluate(() => !window.__intro));
    await shot(page, '00-tv-admin-gate');
    await page.fill('#gateInput', '0000');
    await page.click('#gateForm button');
    check('틀린 비밀번호는 거절', await page.isVisible('#gateErr'));
    await page.fill('#gateInput', ADMIN_PASSWORD);
    await page.click('#gateForm button');
    check(`비밀번호 ${ADMIN_PASSWORD} 로 들어간다`, await until(() => page.evaluate(() => !!window.__intro && document.querySelector('#gate').hidden)));
    await ctx.close();
  }

  // ───────────────────────── 로비·입장 ─────────────────────────
  step('TV 로비 · 휴대폰 8대 입장');
  const { page: tv } = await T.newHost();
  const code = await openHost(tv, BASE);
  check('방 코드 4자리와 QR', /^\d{4}$/.test(code) && await tv.isVisible('#qr svg'));
  check('QR 주소에 방 코드가 들어 있다', (await tv.textContent('#joinUrl')).includes(`play.html?room=${code}`));
  check('로비: 위쪽 띠 오른쪽 끝에 설문 QR 단추', await tv.isVisible('#surveyBtn') && await tv.evaluate(() => { const r = document.querySelector('#surveyBtn').getBoundingClientRect(); return r.right > innerWidth * 0.95 && r.right <= innerWidth && r.top >= 0 && r.bottom <= document.querySelector('#topbar').getBoundingClientRect().bottom; }));
  await shot(tv, '01-tv-lobby-empty');

  const phones = [];
  for (let i = 0; i < 8; i++) phones.push((await T.newPhone('P' + (i + 1), i === 7 ? { width: 360, height: 640 } : undefined)).page);

  // 첫 화면: 주소로 직접 들어오면 방 코드 입력 + 맨 아래 관리자 모드
  await phones[0].goto(`${BASE}/play.html`);
  await phones[0].waitForSelector('#roomInput');
  check('첫 화면 하단에 관리자 모드 링크', await phones[0].isVisible('.admin-link[href="host.html"]'));
  check('첫 화면에 실명 입력 칸이 없다', await phones[0].evaluate(() => document.querySelectorAll('#app input').length === 1 && !!document.querySelector('#app #roomInput') && document.querySelector('#room').hidden));
  await shot(phones[0], '01-phone-first');
  await phones[0].fill('#roomInput', code);
  await phones[0].click('#roomForm button');
  await phones[0].waitForSelector('#nick', { timeout: 30000 });
  check('방 코드를 넣으면 닉네임 뽑기 화면', await phones[0].isVisible('.av-grid'));
  check('아바타가 여러 개(12개)', (await phones[0].$$('.av-btn svg')).length === 12);
  const firstNick = await phones[0].textContent('#nick');
  await phones[0].click('[data-act="reroll"]');
  check('다시 뽑기를 누르면 닉네임이 바뀐다', await until(async () => (await phones[0].textContent('#nick')) !== firstNick));
  await phones[0].click('.av-btn[data-v="penguin"]');
  await shot(phones[0], '01-phone-pick');

  const nicks = [];
  nicks.push(await join(phones[0], BASE, code, { av: 'penguin' }));
  for (let i = 1; i < 8; i++) nicks.push(await join(phones[i], BASE, code, { reroll: i % 3 === 0 ? 1 : 0 }));
  console.log('    닉네임:', nicks.join(' / '));
  check('8명 입장', await until(() => G(tv, () => window.__intro.G.players.filter((p) => p.connected).length === 8)));
  check('닉네임이 모두 다르다', new Set(nicks).size === 8, nicks.join(', '));
  check('닉네임은 형용사 + 동물', nicks.every((n) => /^.+ (수달|고양이|곰|토끼|여우|펭귄|햄스터|부엉이|강아지|판다|고슴도치|개구리)$/.test(n)));
  check('TV의 닉네임과 휴대폰의 닉네임이 같다', JSON.stringify(await G(tv, () => window.__intro.G.players.map((p) => p.nick))) === JSON.stringify(nicks));
  check('고른 아바타로 들어간다', await G(tv, () => window.__intro.G.players[0].av === 'penguin'));
  check('TV 로비에 8명이 보인다', (await tv.$$('#lobbyPeople .person:not(.empty)')).length === 8);
  check('휴대폰: 문항이 없을 때는 조용한 안내', (await phones[1].textContent('#panel')).includes('호스트 화면을 봐 주세요'));
  check('휴대폰: 리액션 버튼 6개', (await phones[1].$$('#reacts .react')).length === 6);
  const reactText = await phones[1].textContent('#reacts');
  check('리액션 6종(격공·배터리방전·빵터짐·박수·흥미진진·집에가고싶다)', ['🤭', '🔋', '😂', '👏', '👀', '🏠', '격공', '배터리방전', '빵터짐', '박수', '흥미진진', '집에가고싶다'].every((x) => reactText.includes(x)));
  await shot(tv, '02-tv-lobby-8');
  await shot(phones[1], '02-phone-lobby');

  {
    const { ctx, page } = await T.newPhone('P9');
    await page.goto(`${BASE}/play.html?room=${code}`);
    check('9번째는 "방이 꽉 찼어요"', await until(async () => (await page.textContent('#app')).includes('꽉 찼어요'), 15000));
    await ctx.close();
  }

  // ───────────────────────── 채팅·리액션 ─────────────────────────
  step('익명 채팅 · 리액션');
  await phones[1].fill('#chatInput', '안녕하세요, 조용히 왔어요');
  await phones[1].click('#chatForm button');
  check('TV 채팅에 닉네임과 함께 보인다', await until(async () => { const t = await tv.textContent('#chatList'); return t.includes('안녕하세요, 조용히 왔어요') && t.includes(nicks[1]); }));
  check('다른 휴대폰에도 보인다', await until(async () => { const t = await phones[4].textContent('#chat'); return t.includes('안녕하세요, 조용히 왔어요') && t.includes(nicks[1]); }));
  // 예비 통로(js/relay.js)로 붙은 휴대폰은 조금 늦게 받을 수 있어 기다렸다가 본다
  check('내 휴대폰에는 내 말풍선(오른쪽)', await until(async () => (await phones[1].$$('#chat .msg.mine')).length === 1), '연결 통로: ' + (await Promise.all(phones.map((p) => p.evaluate(() => window.__play.via)))).join(' '));
  await phones[2].fill('#chatInput', '이 줄은 가려질 거예요');
  await phones[2].press('#chatInput', 'Enter');
  await until(async () => (await tv.textContent('#chatList')).includes('가려질'));
  await sleep(600);
  await phones[3].fill('#chatInput', '<b>태그</b>는 글자로만');
  await phones[3].click('#chatForm button');
  check('입력한 태그는 글자 그대로 보인다', await until(async () => (await tv.textContent('#chatList')).includes('<b>태그</b>는 글자로만')) && !(await tv.$('#chatList p b')));
  const hideId = await G(tv, () => window.__intro.G.chat.find((m) => m.text.includes('가려질')).id);
  await tv.hover(`.chat-msg[data-id="${hideId}"]`);
  await tv.click(`.chat-msg[data-id="${hideId}"] .chat-hide`);
  check('호스트가 숨기면 TV에서 가려진다', await until(async () => !(await tv.textContent('#chatList')).includes('이 줄은 가려질 거예요')));
  check('휴대폰에서도 가려진다', await until(async () => { const t = await phones[5].textContent('#chat'); return !t.includes('이 줄은 가려질 거예요') && t.includes('가려진 메시지예요'); }));
  await shot(tv, '03-tv-chat-hidden');

  const floats0 = await G(tv, () => window.__intro.floats);
  await phones[1].click('.react[data-k="0"]');
  await phones[2].click('.react[data-k="2"]');
  await phones[3].click('.react[data-k="5"]');
  check('리액션이 TV에 도착한다(3개)', await until(() => G(tv, (f) => window.__intro.floats - f === 3, floats0)));
  check('TV에 이모지가 떠오른다', await until(() => tv.evaluate(() => document.querySelectorAll('#floatLayer .float').length >= 1), 3000));
  check('리액션 수가 집계된다', JSON.stringify(await G(tv, () => window.__intro.G.reacts)) === '[1,0,1,0,0,1]');
  // 연타: 아주 빠르게 40번 → 다 받지는 않는다
  await phones[4].evaluate(() => { const b = document.querySelector('.react[data-k="3"]'); for (let i = 0; i < 40; i++) b.click(); });
  await sleep(800);
  const clap = await G(tv, () => window.__intro.G.reacts[3]);
  check('연타는 가볍게 제한된다', clap >= 1 && clap <= 12, `박수 ${clap}번 반영`);
  for (let i = 0; i < 4; i++) { await phones[5].click('.react[data-k="4"]'); await sleep(260); }
  check('보통 빠르기로 누르면 모두 반영된다(4번)', await until(() => G(tv, () => window.__intro.G.reacts[4] === 4)));
  await sleep(400);
  for (let i = 0; i < 6; i++) { await phones[i].click(`.react[data-k="${i}"]`); }
  await sleep(350);
  await shot(tv, '03-tv-reactions');
  await shot(phones[1], '03-phone-chat');

  // ───────────────────────── 회차 A: 오프닝 화면 없이 바로 설문 ─────────────────────────
  step('회차 A: 오프닝(컨디션 숫자) 없이 바로 설문');
  check('기본 회차는 A', await G(tv, () => window.__intro.G.session === 'A'));
  check('회차 A 진행 단계에 오프닝이 없다', !(await G(tv, () => window.__intro.steps().some((s) => s.ph === 'opening'))) && !(await tv.$('#steps [data-v="opening"]')));
  await next(tv);
  const first = await cur(tv);
  check('시작을 누르면 바로 질문 1로 간다', first.ph === 'survey' && first.qi === 0 && first.st === 'collect');
  await panel(phones[0], 'q0');
  check('휴대폰에 숫자(1~10) 입력 칸이 없다', (await phones[0].$$('.num, .cond-pad, [data-act="cond"]')).length === 0);
  check('TV·휴대폰 어디에도 "컨디션"이 없다', !(await tv.evaluate(() => document.body.innerText)).includes('컨디션') && !(await phones[0].evaluate(() => document.body.innerText)).includes('컨디션'));
  check('TV에 컨디션 목록·평균 배터리가 없다', (await tv.$$('.cond, .cond-grid, .avg, .batt')).length === 0 && !(await mainText(tv)).includes('평균 배터리'));
  check('화면에 시간(분·타이머) 표시가 없다', !/\d+\s*분|\d{1,2}:\d{2}/.test(await tv.evaluate(() => document.body.innerText)));

  // ───────────────────────── 1부 설문 5문항 ─────────────────────────
  step('1부 설문: 응답 받기 → 결과 공개');
  const qs = await G(tv, () => window.__intro.G.survey.qs);
  check('5문항 = 객관식·밸런스 3 + 주관식 2', qs.length === 5 && qs.filter((q) => q.type !== 'text').length === 3 && qs.filter((q) => q.type === 'text').length === 2, qs.map((q) => q.type).join(','));
  const texts = ['양말부터 벗기', '손 씻고 바로 눕기', '고양이한테 인사', '보일러 켜기', '아무 말 없이 소파로', '물 한 잔', '잠옷으로 갈아입기', '충전기 찾기'];
  let closedSeen = 0;
  let textSeen = 0;
  for (let qi = 0; qi < 5; qi++) {
    const q = qs[qi];
    const c0 = await cur(tv);
    check(`질문 ${qi + 1}: 응답 받는 단계`, c0.ph === 'survey' && c0.qi === qi && c0.st === 'collect');
    check(`질문 ${qi + 1}: TV에 문항이 보인다`, (await mainText(tv)).includes(q.text));
    if (q.type === 'text') {
      textSeen++;
      await line(phones[0], 'q' + qi, texts[0]);
      await line(phones[1], 'q' + qi, texts[1]);
      check('주관식: 2/8명 응답', await until(async () => (await mainText(tv)).includes('2/8명 응답')));
      if (textSeen === 1) { await shot(tv, '06-tv-text-collect'); await shot(phones[2], '06-phone-text'); await shot(phones[0], '06-phone-text-sent'); }
      for (let i = 2; i < 7; i++) await line(phones[i], 'q' + qi, texts[i]); // 한 명은 답하지 않는다
      check('주관식: 7/8명 응답', await until(async () => (await mainText(tv)).includes('7/8명 응답')));
      const collecting = await tv.textContent('#dynView');
      check('응답 받는 동안 답 내용은 TV에 없다', !texts.some((t) => collecting.includes(t)));
      // 고치기
      await phones[0].click('[data-act="edit"]');
      await phones[0].fill('#lineInput', '양말부터 벗어 던지기');
      await phones[0].click('#lineForm button');
      await until(() => G(tv, (i) => Object.values(window.__intro.G.survey.answers[i]).includes('양말부터 벗어 던지기'), qi));
      await next(tv);
      check('주관식 공개: 카드 7장이 모두 뒤집혀 있다', await until(async () => (await tv.$$('.card.back')).length === 7 && (await tv.$$('.card.open')).length === 0));
      check('다음 버튼이 "다음 카드"', (await tv.textContent('#nextLabel')).includes('다음 카드'));
      await next(tv);
      check('한 장씩 넘기며 공개(1장)', await until(async () => (await tv.$$('.card.open')).length === 1));
      await tv.keyboard.press('Space');
      check('스페이스바로도 한 장 더(2장)', await until(async () => (await tv.$$('.card.open')).length === 2));
      if (textSeen === 1) await shot(tv, '06-tv-text-cards-partial');
      await tv.click('[data-act="cards-all"]');
      check('모두 펼치기(7장)', await until(async () => (await tv.$$('.card.open')).length === 7));
      const shown = await tv.$$eval('.card.open p', (els) => els.map((e) => e.textContent).sort());
      check('카드 내용 = 받은 답(고친 답 포함)', JSON.stringify(shown) === JSON.stringify(['양말부터 벗어 던지기', ...texts.slice(1, 7)].sort()));
      const cardsText = await mainText(tv);
      check('카드에 닉네임이 없다(익명)', !nicks.some((n) => cardsText.includes(n)));
      if (textSeen === 1) { await shot(tv, '06-tv-text-cards'); await shot(phones[0], '06-phone-text-reveal'); }
    } else {
      closedSeen++;
      // 앞 4명은 첫 번째 보기, 뒤 4명은 두 번째 보기 → 조 편성에서 4명씩 갈려야 한다
      if (closedSeen === 1) { await panel(phones[7], 'q' + qi); await shot(phones[7], '05-phone-choice-small'); await shot(phones[0], '05-phone-choice'); }
      if (q.type === 'balance') { await panel(phones[0], 'q' + qi); await shot(phones[0], '07-phone-balance'); await shot(tv, '07-tv-balance-collect'); }
      for (let i = 0; i < 5; i++) await pick(phones[i], qi, i < 4 ? 0 : 1);
      check(`${q.type === 'balance' ? '밸런스' : '객관식'}: 5/8명 응답`, await until(async () => (await mainText(tv)).includes('5/8명 응답')));
      if (closedSeen === 1) { await shot(tv, '05-tv-choice-collect'); await shot(phones[0], '05-phone-choice-sent'); }
      for (let i = 5; i < 8; i++) await pick(phones[i], qi, 1);
      check('8/8명 응답', await until(async () => (await mainText(tv)).includes('8/8명 응답')));
      if (closedSeen === 1) {
        // 답 바꾸기
        await phones[7].click('[data-act="edit"]');
        await phones[7].click('#panel .opt[data-i="0"]');
        await until(() => G(tv, (i) => window.__intro.G.survey.answers[i][window.__intro.G.players[7].id] === 0, qi));
        await phones[7].click('[data-act="edit"]');
        await phones[7].click('#panel .opt[data-i="1"]');
        check('답을 바꿀 수 있다', await until(() => G(tv, (i) => window.__intro.G.survey.answers[i][window.__intro.G.players[7].id] === 1, qi)));
      }
      check('응답 받는 동안 결과 수는 보이지 않는다', !(await tv.$('.bars, .bal.res')));
      await next(tv);
      if (q.type === 'choice') {
        check('객관식 공개: 막대 그래프', await until(async () => (await tv.$$('.bars li')).length === q.opts.length));
        const ns = await tv.$$eval('.bar-n', (els) => els.map((e) => e.textContent));
        check('막대 수치 = 응답 수(4명·4명)', ns[0] === '4명' && ns[1] === '4명' && ns.slice(2).every((x) => x === '0명'), ns.join(','));
        if (closedSeen === 1) { await shot(tv, '05-tv-choice-reveal'); await shot(phones[0], '05-phone-choice-reveal'); }
      } else {
        check('밸런스 공개: A·B 결과', await until(async () => (await tv.$$('.bal.res .bal-card')).length === 2));
        const ns = await tv.$$eval('.bal-n', (els) => els.map((e) => e.textContent));
        check('밸런스 수치 = 4명·4명', ns.join(',') === '4명,4명', ns.join(','));
        await shot(tv, '07-tv-balance-reveal');
      }
      const revealText = await mainText(tv);
      check('결과 화면에 닉네임이 없다(익명)', !nicks.some((n) => revealText.includes(n)));
      check('휴대폰에도 결과와 내 답 표시', await until(async () => (await phones[0].$$('#panel .mini-bars li.mine')).length === 1));
      check('공개 뒤 휴대폰에는 고르는 버튼이 없다', (await phones[0].$$('#panel .opt')).length === 0);
    }
    await next(tv);
  }
  check('5문항을 마치면 조 편성 단계', (await cur(tv)).ph === 'groups');

  // ───────────────────────── 조 편성 ─────────────────────────
  step('조 편성 · 이동');
  const groups = await G(tv, () => window.__intro.G.groups.map((g) => g.map((id) => window.__intro.G.players.findIndex((p) => p.id === id)).sort()));
  check('8명 = 4명 × 2조', groups.length === 2 && groups.every((g) => g.length === 4), JSON.stringify(groups));
  check('답이 비슷한 사람끼리 묶인다', JSON.stringify(groups.map((g) => g.join('')).sort()) === JSON.stringify(['0123', '4567']), JSON.stringify(groups));
  const groupsText = await tv.textContent('.groups');
  check('TV에 조별 닉네임·아바타', (await tv.$$('.grp')).length === 2 && (await tv.$$('.grp .who svg')).length === 8 && nicks.every((n) => groupsText.includes(n)));
  const g0 = await G(tv, () => window.__intro.G.groups.findIndex((g) => g.includes(window.__intro.G.players[0].id)));
  check('휴대폰에 "나는 ○조"', await until(async () => (await phones[0].textContent('#panel')).replace(/\s+/g, ' ').includes(`나는 ${g0 + 1}조`)));
  check('휴대폰에 같은 조 사람들', (await phones[0].$$('#panel .mate')).length === 4 && (await phones[0].textContent('#topGrp')) === `${g0 + 1}조`);
  await shot(tv, '08-tv-groups');
  await shot(phones[0], '08-phone-group');
  const p0 = await G(tv, () => window.__intro.G.players[0].id);
  await tv.click(`.mv[data-id="${p0}"]`);
  check('관리자가 다른 조로 옮긴다(3명·5명)', await until(() => G(tv, (a) => { const g = window.__intro.G.groups; return g[a].length === 3 && g[1 - a].length === 5; }, g0)));
  check('옮긴 사람의 휴대폰이 바뀐다', await until(async () => (await phones[0].textContent('#panel')).replace(/\s+/g, ' ').includes(`나는 ${2 - g0}조`)));
  await shot(tv, '08-tv-groups-moved');
  await tv.click(`.mv[data-id="${p0}"]`);
  check('다시 옮기면 원래대로(4명·4명)', await until(() => G(tv, () => window.__intro.G.groups.every((g) => g.length === 4))));
  // 인원별 조 크기(5·6·7명)
  const sizes = await G(tv, () => {
    const I = window.__intro; const keep = I.G.players; const out = {};
    for (const n of [3, 4, 5, 6, 7, 8]) { I.G.players = keep.slice(0, n); out[n] = I.makeGroups().map((g) => g.length).sort((a, b) => b - a).join('+'); }
    I.G.players = keep; return out;
  });
  check('인원별 조 크기: 3·4명=한 조, 5=3+2, 6=3+3, 7=4+3, 8=4+4', JSON.stringify(sizes) === JSON.stringify({ 3: '3', 4: '4', 5: '3+2', 6: '3+3', 7: '4+3', 8: '4+4' }), JSON.stringify(sizes));

  // ───────────────────────── 휴식·2부 안내 ─────────────────────────
  step('휴식 · 2부 안내');
  await next(tv);
  check('휴식 단계', (await cur(tv)).ph === 'break');
  const breakText = await mainText(tv);
  check('회차 A의 2부 제목: 비밀의 공통점 빙고', breakText.includes('비밀의 공통점 빙고'));
  check('조별 테이블 안내', breakText.includes('테이블 1') && breakText.includes('테이블 2') && nicks.every((n) => breakText.includes(n)));
  check('휴대폰에도 테이블·2부 안내', await until(async () => { const t = await phones[3].textContent('#panel'); return t.includes('테이블') && t.includes('비밀의 공통점 빙고'); }));
  await phones[6].fill('#chatInput', '쉬는 시간에도 채팅 돼요');
  await phones[6].click('#chatForm button');
  check('휴식 중에도 채팅이 열려 있다', await until(async () => (await tv.textContent('#chatList')).includes('쉬는 시간에도 채팅 돼요')));
  const f1 = await G(tv, () => window.__intro.floats);
  await phones[6].click('.react[data-k="1"]');
  check('휴식 중에도 리액션이 된다', await until(() => G(tv, (f) => window.__intro.floats > f, f1)));
  await shot(tv, '09-tv-break');
  await shot(phones[3], '09-phone-break');

  // ───────────────────────── 참가자 설문 QR ─────────────────────────
  step('설문 QR 단추 · 창 (진행 중에 열고 닫기)');
  {
    const SURVEY_URL = 'https://naver.me/xAfS9KxP';
    const sqOpen = () => tv.isVisible('#surveyQr');
    const snap = () => G(tv, () => { const g = window.__intro.G; return JSON.stringify([g.code, g.step, g.session, g.players.filter((p) => p.connected).length, g.groups]); });
    const before = await snap();
    check('진행 중에도 설문 QR 단추가 맨 오른쪽 위에 보인다', await tv.isVisible('#surveyBtn') && await tv.evaluate(() => { const r = document.querySelector('#surveyBtn').getBoundingClientRect(); const last = [...document.querySelectorAll('#topbar > *')].every((el) => el.getBoundingClientRect().right <= r.right + 1); return last && r.right <= innerWidth && r.top >= 0 && r.bottom <= document.querySelector('#topbar').getBoundingClientRect().bottom; }));
    check('휴대폰 화면에는 설문 QR 단추·창이 없다', (await phones[0].$$('#surveyBtn, #surveyQr, [data-act="sq-open"]')).length === 0);
    check('처음에는 창이 닫혀 있다', !(await sqOpen()));
    await tv.click('#surveyBtn');
    check('단추를 누르면 창이 뜬다', await sqOpen());
    const box = await tv.textContent('.sq-box');
    check('제목 "1분 설문 📝" · 부제 · 링크', (await tv.textContent('#sqTitle')) === '1분 설문 📝' && (await tv.textContent('#sqSub')) === '오늘 어떻게 오셨는지 알려 주세요' && (await tv.textContent('.sq-url')) === SURVEY_URL, box.trim().replace(/\s+/g, ' '));
    check('QR 그림이 저장소 안의 파일로 뜬다(외부 서비스 호출 없음)', await until(() => tv.evaluate((base) => { const i = document.querySelector('.sq-img'); return i.complete && i.naturalWidth === 1230 && i.naturalHeight === 1230 && i.src === new URL('img/survey-qr.png', base + '/').href; }, BASE)));
    await sleep(300); // 등장 애니메이션(살짝 커지는 효과)이 끝난 뒤 크기를 잰다
    const geo = await tv.evaluate(() => { const i = document.querySelector('.sq-img').getBoundingClientRect(); const u = document.querySelector('.sq-url').getBoundingClientRect(); return { w: Math.round(i.width), h: Math.round(i.height), below: u.top >= i.bottom, small: parseFloat(getComputedStyle(document.querySelector('.sq-url')).fontSize) < parseFloat(getComputedStyle(document.querySelector('#sqSub')).fontSize) }; });
    check('QR이 크게(화면 높이의 절반 이상) 보이고, 그 아래 작은 글씨로 링크', geo.w === geo.h && geo.h >= 540 && geo.below && geo.small, `${geo.w}×${geo.h}px`);
    // 그림 속 QR을 실제로 읽어 본다(브라우저가 읽기 기능을 줄 때만)
    const decoded = await tv.evaluate(async () => { if (!('BarcodeDetector' in window)) return null; try { const r = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(document.querySelector('.sq-img')); return r.length ? r[0].rawValue : ''; } catch { return null; } });
    if (decoded === null) console.log('    (이 브라우저는 QR 읽기를 지원하지 않아 내용 확인은 건너뜀)');
    else check('QR을 읽으면 설문 주소가 나온다', decoded === SURVEY_URL, decoded);
    await shot(tv, '15-tv-survey-qr');

    // 열려 있는 동안에도 진행 상태·연결은 그대로
    const stepBefore = await G(tv, () => window.__intro.G.step);
    await tv.keyboard.press('Space');
    await tv.keyboard.press('ArrowRight');
    await tv.keyboard.press('ArrowLeft');
    await sleep(300);
    check('창이 열려 있을 때 스페이스바·화살표로 단계가 넘어가지 않는다', (await G(tv, () => window.__intro.G.step)) === stepBefore && await sqOpen());
    await phones[5].fill('#chatInput', '설문 창이 떠 있어도 채팅 돼요');
    await phones[5].click('#chatForm button');
    check('창이 열려 있어도 휴대폰 채팅이 TV에 도착한다(연결 유지)', await until(() => G(tv, () => window.__intro.G.chat.some((m) => m.text === '설문 창이 떠 있어도 채팅 돼요'))));
    check('휴대폰 화면은 그대로(설문 창과 무관)', (await phones[3].textContent('#panel')).includes('테이블'));

    // 닫기 세 가지: X 단추, 창 바깥, Esc
    await tv.click('#sqClose');
    check('X 단추로 닫힌다', !(await sqOpen()));
    await tv.click('#surveyBtn');
    await tv.click('.sq-img');
    check('창 안쪽을 눌러서는 닫히지 않는다', await sqOpen());
    await tv.mouse.click(30, 400);
    check('창 바깥(어두운 곳)을 누르면 닫힌다', !(await sqOpen()));
    await tv.click('#surveyBtn');
    check('다시 열 수 있다', await sqOpen());
    await tv.keyboard.press('Escape');
    check('Esc 키로 닫힌다', !(await sqOpen()));
    check('열고 닫은 뒤에도 방 코드·단계·조·접속 8명이 그대로', (await snap()) === before && (await cur(tv)).ph === 'break', await snap());
  }

  // ───────────────────────── 새로고침·재접속 ─────────────────────────
  step('새로고침해도 이어진다');
  await phones[2].reload();
  check('휴대폰 새로고침: 같은 닉네임으로 바로 복귀', await until(async () => (await phones[2].isVisible('#room')) && (await phones[2].textContent('#topNick')) === nicks[2], 20000));
  check('복귀 후 채팅 기록이 보인다', await until(async () => (await phones[2].textContent('#chat')).includes('쉬는 시간에도 채팅 돼요')));
  await tv.reload();
  await tv.waitForFunction(() => window.__intro);
  check('TV 새로고침: 같은 방·같은 단계', (await G(tv, () => window.__intro.G.code)) === code && (await cur(tv)).ph === 'break');
  check('TV 새로고침 뒤 8명이 다시 붙는다', await until(() => G(tv, () => window.__intro.G.players.filter((p) => p.connected).length === 8), 40000));
  check('설문 응답이 남아 있다', await G(tv, () => window.__intro.G.survey.answers.every((a) => Object.keys(a).length >= 7)));

  // ───────────────────────── 2부 빙고(회차 A) ─────────────────────────
  step('2부 빙고: 기록러 → 카드 뽑기 → 칸 입력 → 모두 동의 ✅ → 빙고판 공개');
  check('회차 A 단계 표시: 빙고·마무리가 있고 한 줄 받는 단계는 없다', !!(await tv.$('#steps [data-v="bingo"]')) && !!(await tv.$('#steps [data-v="bye"]')) && !(await tv.$('#steps [data-v="closing"]')));
  const gOf = (i) => G(tv, (k) => { const I = window.__intro; return I.G.groups.findIndex((g) => g.includes(I.G.players[k].id)); }, i);
  const ga = await gOf(0);
  check('쉬는 시간에 휴대폰에서 "내가 기록할게요"', await until(() => phones[0].isVisible('[data-act="bg-claim"]')));
  await phones[0].click('[data-act="bg-claim"]');
  check('누른 사람이 그 조의 기록러', await until(() => G(tv, (g) => { const I = window.__intro; return I.recOf(g) === I.G.players[0].id; }, ga)) && await until(async () => (await tv.$$('.rec-tag')).length === 1));
  await next(tv);
  check('빙고 단계', (await cur(tv)).ph === 'bingo' && (await cur(tv)).st === 'play');
  for (const p of phones) await panel(p, 'bingo');
  check('8대 모두 3×3 빙고판', (await Promise.all(phones.map((p) => p.$$('.bcell')))).every((c) => c.length === 9));
  await phones[1].click('[data-act="bg-draw"]');
  const hintText = (p) => p.evaluate(() => { const el = document.querySelector('.bg-hint-card:not(.none) b'); return el ? el.textContent : ''; });
  check('조원이 뽑은 힌트 카드가 같은 조 4명에게 같이 보인다', await until(async () => { const hs = await Promise.all([0, 1, 2, 3].map((i) => hintText(phones[i]))); return !!hs[0] && hs.every((h) => h === hs[0]); }), await hintText(phones[0]));
  check('다른 조에는 보이지 않는다', (await hintText(phones[4])) === '');
  check('뽑힌 카드는 기본 힌트 카드 50장 중 하나', await G(tv, (h) => window.__intro.hints().length === 50 && window.__intro.hints().includes(h), await hintText(phones[0])));
  await phones[2].click('.bcell[data-i="0"]');
  await sleep(250);
  check('기록러가 아니면 칸 입력 창이 뜨지 않는다', await phones[2].evaluate(() => document.querySelector('#sheet').hidden));
  const bingoTexts = ['약속이 취소되면 살짝 좋다', '모임 끝나면 혼자 걷는다', '단톡방은 읽기만 한다'];
  bingoTexts[0] = await bingoWrite(phones[0], 0, '', { useHint: true });
  await shot(phones[0], '10-phone-bingo-agree');
  check('적은 칸은 "확정 전"', await until(async () => { const c = await bingoCell(phones[3], 0); return !!c && c.wr && !c.ok && c.t === bingoTexts[0]; }));
  await bingoAgree(phones[0]);
  await bingoWrite(phones[0], 1, bingoTexts[1], { own: true });
  await bingoAgree(phones[0]);
  await bingoWrite(phones[0], 2, bingoTexts[2]);
  await bingoAgree(phones[0]);
  check('기록러가 "모두 동의 ✅"로 세 칸 확정 → 조원 화면에 빙고 1줄·⭐', await until(async () => { const cs = await Promise.all([0, 1, 2].map((i) => bingoCell(phones[3], i))); return cs.every((c) => c && c.ok && c.ln) && cs[1].star && (await phones[3].textContent('#panel')).includes('빙고 1줄'); }));
  const playText = await mainText(tv);
  check('TV 진행 화면: 조별 확정 칸 수·빙고 줄 수만(칸 내용은 안 보임)', await until(() => tv.evaluate((g) => [...document.querySelectorAll(`.bg-card[data-g="${g}"] .bg-stats b`)].map((b) => b.textContent).join(',') === '3,1,1', ga)) && !bingoTexts.some((t) => playText.includes(t)));
  await shot(tv, '10-tv-bingo-progress');
  await shot(phones[0], '10-phone-bingo-recorder');
  await shot(phones[3], '10-phone-bingo-member');
  await shot(phones[7], '10-phone-bingo-small');
  await next(tv);
  check('빙고판 공개: 첫 조 판이 크게', (await cur(tv)).st === 'reveal' && (await tv.$$('.bgr-cell')).length === 9 && (await tv.textContent('.bgr-title')).includes('1조'));
  await tv.click(`.bgr-tabs [data-g="${ga}"]`);
  check('공개 화면에 적은 내용 3칸', await until(async () => { const t = await tv.$$eval('.bgr-cell span:not(.bgr-none)', (els) => els.map((e) => e.textContent)); return JSON.stringify(t) === JSON.stringify(bingoTexts); }));
  await tv.click('.bgr-cell[data-i="1"]');
  check('칸을 누르면 하이라이트', await until(() => tv.evaluate(() => document.querySelector('.bgr-cell[data-i="1"]').classList.contains('hl'))));
  await shot(tv, '10-tv-bingo-reveal');
  await tv.click('.bgr-tabs [data-g="0"]');

  // ───────────────────────── 마무리(회차 A): 입력 없이 인사만 ─────────────────────────
  step('마무리: 한 줄 입력 없이 인사 화면만');
  await next(tv);
  check('공개는 조마다 넘어간다(2조 판)', (await cur(tv)).st === 'reveal' && (await tv.textContent('.bgr-title')).includes('2조'));
  await next(tv);
  check('마무리 인사 화면: 정각에 깔끔하게 해산', (await cur(tv)).ph === 'bye' && (await mainText(tv)).includes('고마워요') && (await mainText(tv)).includes('정각에 깔끔하게 해산'));
  check('"오늘 가장 공감된 순간 한 줄"은 어디에도 없다', !(await tv.evaluate(() => document.body.innerText)).includes('공감된 순간') && !(await phones[0].evaluate(() => document.body.innerText)).includes('공감된 순간'));
  check('휴대폰 마무리: 인사만, 입력 칸 없음', await until(async () => (await phones[0].textContent('#panel')).includes('오늘 고마웠어요')) && (await phones[0].$$('#lineInput')).length === 0);
  await shot(tv, '11-tv-bye');
  await shot(phones[0], '11-phone-bye');
  await tv.keyboard.press('ArrowLeft');
  check('← 키로 이전 단계(빙고판 공개)', (await cur(tv)).ph === 'bingo' && (await cur(tv)).st === 'reveal');
  await tv.click('#steps [data-v="groups"]');
  check('위쪽 단계 표시를 눌러 조 편성으로', (await cur(tv)).ph === 'groups' && await G(tv, () => window.__intro.G.groups.every((g) => g.length === 4)));

  // ───────────────────────── 관리자: 문항 DB·회차별 5문항 ─────────────────────────
  step('관리자 편집 (문항 DB · 5문항 고르기)');
  await tv.click('[data-act="lobby"]');
  check('로비로 돌아간다', (await cur(tv)).ph === 'lobby');
  await tv.click('[data-act="ed-open"]');
  await tv.waitForSelector('#editor:not([hidden])');
  check('기본 문항 40개, 카테고리마다 10개', await G(tv, () => { const d = window.__intro.db(); return d.length === 40 && ['A', 'B', 'C', 'D'].every((c) => d.filter((q) => q.cat === c).length === 10); }));
  check('카테고리 4개 탭', (await tv.$$('#edBody .ed-bar .seg button')).length === 4);
  await shot(tv, '12-tv-editor-db');
  // 추가
  await tv.click('[data-act="ed-add"]');
  await tv.fill('#edForm [name=text]', '겨울에 더 좋은 건?');
  await tv.selectOption('#edForm [name=type]', 'balance');
  await tv.fill('#edForm [name=text]', '겨울에 더 좋은 건?');
  await tv.fill('#edForm [name=a]', '전기장판');
  await tv.click('#edForm button.btn-primary');
  check('보기가 모자라면 저장되지 않고 이유를 알려 준다', await tv.isVisible('#edForm .ed-err'));
  await tv.fill('#edForm [name=b]', '온수매트');
  await shot(tv, '12-tv-editor-add');
  await tv.click('#edForm button.btn-primary');
  check('문항 추가(41개)', await until(() => G(tv, () => window.__intro.db().length === 41 && window.__intro.db().some((q) => q.text === '겨울에 더 좋은 건?' && q.type === 'balance' && q.opts.join('|') === '전기장판|온수매트'))));
  // 수정
  const addId = await G(tv, () => window.__intro.db().find((q) => q.text === '겨울에 더 좋은 건?').id);
  await tv.click(`[data-act="ed-edit"][data-id="${addId}"]`);
  await tv.fill('#edForm [name=text]', '겨울 잠자리는?');
  await tv.click('#edForm button.btn-primary');
  check('문항 수정', await until(() => G(tv, (id) => window.__intro.db().find((q) => q.id === id).text === '겨울 잠자리는?', addId)));
  // 삭제
  await tv.click('[data-act="ed-del"][data-id="a07"]');
  check('문항 삭제(40개)', await until(() => G(tv, () => window.__intro.db().length === 40 && !window.__intro.db().some((q) => q.id === 'a07'))));
  // 붙여넣기
  await tv.click('[data-act="ed-paste"]');
  await tv.selectOption('#pasteCat', 'D');
  await tv.fill('#pasteText', ['[C] 지금 창밖 풍경을 한 단어로?', '혼밥 메뉴 원픽은? | 국밥 / 김밥 / 라면 / 샐러드', '[B] 귤은? | 차갑게 vs 미지근하게', '객관식 | 보기가 하나뿐인 줄 | 하나', '', '# 이 줄은 메모'].join('\n'));
  check('붙여넣기: 읽은 개수와 틀린 줄을 바로 알려 준다', await until(async () => { const t = await tv.textContent('#pasteStatus'); return t.includes('3개') && t.includes('4번째 줄'); }));
  await shot(tv, '12-tv-editor-paste');
  await tv.click('[data-act="ed-paste-add"]');
  check('붙여넣기로 여러 개 추가(43개)', await until(() => G(tv, () => {
    const d = window.__intro.db();
    const a = d.find((q) => q.text === '지금 창밖 풍경을 한 단어로?'); const b = d.find((q) => q.text === '혼밥 메뉴 원픽은?'); const c = d.find((q) => q.text === '귤은?');
    return d.length === 43 && a && a.cat === 'C' && a.type === 'text' && b && b.cat === 'D' && b.type === 'choice' && b.opts.length === 4 && c && c.cat === 'B' && c.type === 'balance';
  })));
  // 회차별 5문항
  await tv.click('[data-act="ed-tab"][data-v="A"]');
  check('회차 A 기본 5문항이 준비돼 있다', await G(tv, () => window.__intro.setOk('A') && window.__intro.setIds('A').length === 5));
  await shot(tv, '13-tv-editor-set');
  const firstA = await G(tv, () => window.__intro.setIds('A')[0]);
  await tv.click(`.set-list [data-act="set-toggle"][data-id="${firstA}"]`);
  check('하나 빼면 "5문항을 맞춰 주세요"', await until(async () => (await tv.textContent('.set-status')).includes('맞춰 주세요')) && !(await G(tv, () => window.__intro.setOk('A'))));
  await tv.click('[data-act="set-pool"][data-v="D"]');
  await tv.click('.pool [data-act="set-toggle"][data-id="d01"]');
  check('직접 골라 담는다(다시 5문항)', await until(() => G(tv, () => window.__intro.setOk('A') && window.__intro.setIds('A').includes('d01'))));
  check('유형별 개수가 차면 더 못 담는다', await tv.isDisabled('.pool [data-act="set-toggle"][data-id="d02"]'));
  const before = await G(tv, () => window.__intro.setIds('A'));
  await tv.click('.set-list li:nth-child(5) [data-act="set-move"][data-d="-1"]');
  check('순서를 바꿀 수 있다', await until(() => G(tv, (b) => { const a = window.__intro.setIds('A'); return a[3] === b[4] && a[4] === b[3]; }, before)));
  // 랜덤 추천: 여러 번 눌러도 늘 3+2, A회차는 A·B·D 위주
  let randOk = true; let catsA = new Set();
  for (let i = 0; i < 6; i++) {
    await tv.click('[data-act="set-random"]');
    const r = await G(tv, () => window.__intro.setIds('A').map((id) => window.__intro.db().find((q) => q.id === id)));
    if (r.length !== 5 || r.filter((q) => q.type !== 'text').length !== 3) randOk = false;
    r.forEach((q) => catsA.add(q.cat));
  }
  check('랜덤 추천: 객관식·밸런스 3 + 주관식 2', randOk);
  check('랜덤 추천(회차 A): A·B·D 카테고리에서', [...catsA].every((c) => 'ABD'.includes(c)), [...catsA].sort().join(''));
  await tv.click('[data-act="ed-tab"][data-v="B"]');
  let catsB = new Set();
  for (let i = 0; i < 6; i++) {
    await tv.click('[data-act="set-random"]');
    (await G(tv, () => window.__intro.setIds('B').map((id) => window.__intro.db().find((q) => q.id === id).cat))).forEach((c) => catsB.add(c));
  }
  check('랜덤 추천(회차 B): B·C 카테고리에서', [...catsB].every((c) => 'BC'.includes(c)) && (await G(tv, () => window.__intro.setOk('B'))), [...catsB].sort().join(''));
  // 사진(회차 B 오프닝)
  await tv.setInputFiles('#photoFile', { name: 'winter.png', mimeType: 'image/png', buffer: png(1200, 800, [111, 142, 163]) });
  check('사진을 올리면 이 브라우저에 저장된다', await until(() => tv.evaluate(() => (localStorage.getItem('introvert-photo-v1') || '').startsWith('data:image/jpeg') && !!document.querySelector('.photo-ed img'))));
  await shot(tv, '13-tv-editor-set-b-photo');
  // 빙고 힌트 카드(회차 A 2부)
  const hintN = () => G(tv, () => window.__intro.hints().length);
  await tv.click('[data-act="ed-tab"][data-v="hints"]');
  check('빙고 힌트 카드 탭: 기본 50장', (await hintN()) === 50 && (await tv.$$('.hint-list li')).length === 50);
  await shot(tv, '13-tv-editor-hints');
  await tv.click('[data-act="hint-add"]');
  await tv.click('#hintForm button.btn-primary');
  check('빈 카드는 저장되지 않는다', await tv.isVisible('#hintForm .ed-err'));
  await tv.fill('#hintForm [name=text]', '귤은 한 번에 다섯 개 먹는다');
  await tv.click('#hintForm button.btn-primary');
  check('카드 추가(51장)', await until(async () => (await hintN()) === 51 && await G(tv, () => window.__intro.hints()[50] === '귤은 한 번에 다섯 개 먹는다')));
  await tv.click('[data-act="hint-edit"][data-i="50"]');
  await tv.fill('#hintForm [name=text]', '귤은 앉은자리에서 다섯 개 먹는다');
  await tv.click('#hintForm button.btn-primary');
  check('카드 수정', await until(() => G(tv, () => window.__intro.hints()[50] === '귤은 앉은자리에서 다섯 개 먹는다')));
  await tv.click('[data-act="hint-del"][data-i="0"]');
  check('카드 삭제(50장)', await until(async () => (await hintN()) === 50 && await G(tv, () => !window.__intro.hints().includes('전화보다 문자가 편하다'))));
  await tv.click('[data-act="hint-paste"]');
  await tv.fill('#hintPasteText', ['1. 이불 밖은 위험하다', '2) 카톡 답장을 미루다 잊는다', '- 집에서 혼자 노래한다 / 엘리베이터 거울을 본다', '# 메모 줄', '혼밥이 편하다', '너무 긴 카드 '.repeat(8)].join('\n'));
  check('붙여넣기: 번호·글머리를 떼고 " / "도 나눠 5장으로 읽고, 긴 줄은 알려 준다', await until(async () => { const t = await tv.textContent('#hintPasteStatus'); return t.includes('5장') && t.includes('6번째 줄'); }), (await tv.textContent('#hintPasteStatus')).trim().replace(/\s+/g, ' '));
  await shot(tv, '13-tv-editor-hints-paste');
  await tv.click('[data-act="hint-paste-add"]');
  check('붙여넣기 추가: 이미 있는 카드는 건너뛰고 4장 추가(54장)', await until(async () => (await hintN()) === 54 && await G(tv, () => { const h = window.__intro.hints(); return h.includes('이불 밖은 위험하다') && h.includes('엘리베이터 거울을 본다') && h.filter((t) => t === '혼밥이 편하다').length === 1; })));
  await tv.click('[data-act="hint-paste"]');
  await tv.fill('#hintPasteText', '카드 하나\n카드 둘\n카드 셋');
  await tv.click('[data-act="hint-paste-replace"]');
  check('붙여넣기로 전체 교체(3장) + 로비 표시', await until(async () => (await hintN()) === 3) && await until(async () => (await tv.textContent('#setStatus')).includes('빙고 카드 3장')));
  await tv.reload();
  await tv.waitForFunction(() => window.__intro);
  check('고친 힌트 카드도 새로고침 뒤 그대로', (await hintN()) === 3);
  await tv.click('[data-act="ed-open"]');
  await tv.click('[data-act="ed-tab"][data-v="hints"]');
  await tv.click('[data-act="hint-default"]');
  check('기본 카드로 되돌리기(50장)', await until(async () => (await hintN()) === 50 && await G(tv, () => window.__intro.hints()[0] === '전화보다 문자가 편하다')));
  await tv.click('[data-act="ed-close"]');
  // 저장 확인: 새로고침해도 남는다
  const setsBefore = await G(tv, () => JSON.stringify([window.__intro.setIds('A'), window.__intro.setIds('B'), window.__intro.db().length]));
  await tv.reload();
  await tv.waitForFunction(() => window.__intro);
  check('편집 내용이 localStorage에 남는다(새로고침 뒤 그대로)', (await G(tv, () => JSON.stringify([window.__intro.setIds('A'), window.__intro.setIds('B'), window.__intro.db().length]))) === setsBefore && await G(tv, () => !!window.__intro.photo));
  await until(() => G(tv, () => window.__intro.G.players.filter((p) => p.connected).length === 8), 40000);

  // ───────────────────────── 참가자 전체 리셋 ─────────────────────────
  step('참가자 전체 리셋');
  await tv.click('[data-act="reset"]');
  await tv.waitForSelector('#confirm:not([hidden])');
  await shot(tv, '14-tv-reset-confirm');
  await tv.click('[data-act="cf-no"]');
  check('취소하면 그대로', await G(tv, () => window.__intro.G.players.length === 8));
  await tv.click('[data-act="reset"]');
  await tv.click('[data-act="cf-yes"]');
  check('리셋: 참가자·응답·채팅·조가 비워진다', await until(() => G(tv, () => { const g = window.__intro.G; return g.players.length === 0 && g.chat.length === 0 && !g.survey && !g.groups && !g.bingo && g.step === 0; })));
  check('방 코드는 그대로', (await G(tv, () => window.__intro.G.code)) === code);
  check('고친 문항·사진은 그대로', (await G(tv, () => JSON.stringify([window.__intro.setIds('A'), window.__intro.setIds('B'), window.__intro.db().length]))) === setsBefore && await G(tv, () => !!window.__intro.photo));
  check('모든 휴대폰이 닉네임 뽑기 화면으로 돌아간다', await until(async () => { for (const p of phones) if (!(await p.isVisible('#nick'))) return false; return true; }, 30000));
  check('"새로 시작했어요" 안내', (await phones[0].textContent('#app')).includes('새로 시작했어요'));
  await shot(phones[0], '14-phone-after-reset');
  await shot(tv, '14-tv-after-reset');

  // ───────────────────────── 회차 B: 사진 오프닝 ─────────────────────────
  step('리셋 후 새로 입장 · 회차 B');
  const nicks2 = [];
  for (let i = 0; i < 8; i++) { await phones[i].click('[data-act="join"]'); await phones[i].waitForSelector('#room:not([hidden])', { timeout: 30000 }); nicks2.push(await phones[i].textContent('#topNick')); }
  check('리셋 후 8명이 새로 입장, 닉네임 중복 없음', new Set(nicks2).size === 8 && await until(() => G(tv, () => window.__intro.G.players.filter((p) => p.connected).length === 8)), nicks2.join(', '));
  await tv.click('[data-act="session"][data-v="B"]');
  check('로비에서 회차 B를 고른다', await G(tv, () => window.__intro.G.session === 'B') && (await tv.textContent('#sessBadge')).includes('조용한 게임편'));
  check('회차 B 진행 단계에는 오프닝이 있다', await until(() => tv.$('#steps [data-v="opening"]').then(Boolean)));
  await shot(tv, '15-tv-lobby-b');
  await next(tv);
  check('회차 B는 시작을 누르면 오프닝(사진)으로 간다', (await cur(tv)).ph === 'opening');
  check('오프닝 B: 올린 사진이 TV에 뜬다', await until(() => tv.evaluate(() => { const i = document.querySelector('.photo-box img'); return !!i && i.naturalWidth > 0; })));
  check('휴대폰: 채팅에 단어를 적으라는 안내', await until(async () => (await phones[0].textContent('#panel')).includes('단어 하나')));
  const words = ['눈', '귤', '고요', '코코아'];
  for (let i = 0; i < 4; i++) { await phones[i].fill('#chatInput', words[i]); await phones[i].click('#chatForm button'); }
  check('채팅으로 보낸 단어가 TV에 모인다', await until(async () => { const t = await tv.$$eval('.word', (els) => els.map((e) => e.textContent)); return words.every((w) => t.includes(w)); }));
  await shot(tv, '15-tv-opening-b');
  await shot(phones[0], '15-phone-opening-b');
  await next(tv);
  const qsB = await G(tv, () => window.__intro.G.survey.qs);
  check('회차 B의 5문항으로 설문이 열린다', qsB.length === 5 && qsB.filter((q) => q.type === 'text').length === 2 && (await cur(tv)).ph === 'survey');
  await tv.click('#steps [data-v="break"]');
  check('회차 B의 2부 제목: 조용한 그림·협동 게임', (await mainText(tv)).includes('조용한 그림·협동 게임'));
  await shot(tv, '16-tv-break-b');
  check('회차 B에는 빙고 단계가 없다(그대로)', !(await tv.$('#steps [data-v="bingo"]')) && await G(tv, () => window.__intro.steps().every((s) => s.ph !== 'bingo')));
  check('회차 B 휴대폰에는 기록러 단추가 없다', (await phones[0].$$('[data-act="bg-claim"]')).length === 0);
  await tv.click('#steps [data-v="closing"]');
  check('회차 B의 마무리 문구: 오늘 게임 명장면·키워드 한 줄', (await mainText(tv)).includes('오늘 게임 명장면·키워드 한 줄'));
  // 회차 B의 마무리 한 줄(이번에 바꾸지 않은 부분): 받기 → 카드 공개 → 끝인사
  await panel(phones[0], 'close');
  await shot(phones[0], '17-phone-closing-b');
  const closes = ['아무 말 없이 통한 카드', '집에가고싶다 버튼이 제일 웃겼어요', '말 안 해도 편했던 순간', '그림 실력은 비밀', '구석 자리 동지를 만남'];
  for (let i = 0; i < 5; i++) await line(phones[i], 'close', closes[i]);
  check('회차 B 마무리: 5/8명 작성', await until(async () => (await mainText(tv)).includes('5/8명 작성')));
  await shot(tv, '17-tv-closing-collect-b');
  await next(tv);
  await tv.click('[data-act="cards-all"]');
  check('회차 B 마무리 카드 5장', await until(async () => (await tv.$$('.card.open')).length === 5));
  const closeShown = await tv.$$eval('.card.open p', (els) => els.map((e) => e.textContent).sort());
  check('회차 B 마무리 카드 내용이 맞다', JSON.stringify(closeShown) === JSON.stringify([...closes].sort()));
  await shot(tv, '17-tv-closing-cards-b');
  await next(tv);
  check('회차 B 끝인사 화면(그대로)', (await cur(tv)).ph === 'bye' && (await mainText(tv)).includes('고마워요') && !(await mainText(tv)).includes('정각에'));

  // 기본 문항으로 되돌리기(다음 테스트·실제 진행에 영향이 없게 이 브라우저 것만)
  await tv.click('[data-act="lobby"]');
  await tv.click('[data-act="ed-open"]');
  await tv.click('[data-act="ed-tab"][data-v="db"]');
  await tv.click('[data-act="ed-default"]');
  check('기본 문항으로 되돌리기(40개)', await until(() => G(tv, () => window.__intro.db().length === 40 && window.__intro.setOk('A') && window.__intro.setOk('B'))));
  await tv.click('[data-act="ed-paste"]');
  await tv.fill('#pasteText', ['[A] 알람은? | 한 번에 vs 다섯 번째에', '[A] 주말 기상 시간은? | 8시 전 / 10시쯤 / 정오 / 해 질 때', '[B] 민트초코는? | 좋아 vs 치약', '[C] 오늘 기분을 색으로?', '[D] 요즘 빠진 것 하나는?'].join('\n'));
  await tv.click('[data-act="ed-paste-replace"]');
  check('붙여넣기로 문항 전체 교체(5개) + 회차 문항 자동 준비', await until(() => G(tv, () => window.__intro.db().length === 5 && window.__intro.setOk('A') && window.__intro.setOk('B'))));
  await tv.click('[data-act="ed-default"]');
  await until(() => G(tv, () => window.__intro.db().length === 40));
  await tv.click('[data-act="ed-close"]');
} catch (e) {
  await T.finish(e);
}
await T.finish();
