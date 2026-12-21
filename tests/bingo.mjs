// 2부 '비밀의 공통점 빙고'(회차 A) 확인: TV 1대 + 휴대폰 4대(또는 PHONES=8), 크롬과 직접 연결을 막은 WebKit iPhone을 섞는다.
//   로컬: node bingo.mjs / 배포 주소: BASE_URL=https://bitnana.github.io/hankyeon-introvert node bingo.mjs
//   8명 배치: PHONES=8 node bingo.mjs      WebKit 설치: npx playwright-core install webkit
// 흐름: 설문 → 조 편성(4명이면 '2조로 나누기') → 기록러 정하기('내가 기록할게요') → 카드 뽑기(조원 모두에게 같은 카드)
//   → 기록러가 칸 입력 → '모두 동의 ✅' 확정 → ⭐ → 빙고 줄 → TV 새로고침 뒤 유지 → 기록러가 끊기면 이어받기 → TV에서 기록러 바꾸기
//   → TV 빙고판 공개(조별·하이라이트) → 마무리(한 줄 입력 없음)
// 캡처는 tests/out/bingo-(local|live)[-8]/ 에 남는다(SHOTS=0 이면 찍지 않음).
import { webkit, devices } from 'playwright-core';
import { setup, sleep, openHost, join, until, G, bingoCell, bingoWrite, bingoAgree } from './lib.mjs';

const N = Math.max(4, Math.min(8, Number(process.env.PHONES) || 4));
const live = !!process.env.BASE_URL;
const T = await setup({ port: 8814, shots: `tests/out/bingo-${live ? 'live' : 'local'}${N === 4 ? '' : '-' + N}`, base: process.env.BASE_URL });
const { check, step, shot, BASE } = T;
// 휴대폰의 직접 연결(WebRTC)을 막는다: 중계 후보만 쓰게 하는데 PeerJS 기본 중계(TURN) 서버가 없어 직접 연결이 열리지 않는다.
const NO_P2P = () => {
  const O = window.RTCPeerConnection;
  window.RTCPeerConnection = function (cfg) { return new O({ ...(cfg || {}), iceTransportPolicy: 'relay' }); };
  window.RTCPeerConnection.prototype = O.prototype;
};
const via = (page) => page.evaluate(() => window.__play.via);
/** 휴대폰 응답창이 그 화면이 될 때까지 기다린다. 안 되면 그 휴대폰의 연결 상태를 같이 알려 준다. */
const panel = async (page, view, ms = 25000) => {
  try {
    await page.waitForSelector(`#panel[data-view="${view}"]`, { timeout: ms });
  } catch (e) {
    const st = await page.evaluate(() => ({ nick: document.querySelector('#topNick').textContent, view: document.querySelector('#panel').dataset.view, via: window.__play.via, ph: window.__play.S && window.__play.S.ph, st: window.__play.S && window.__play.S.st, qi: window.__play.S && window.__play.S.q && window.__play.S.q.qi, sv: window.__play.S && window.__play.S.sv, net: !document.querySelector('#net').hidden })).catch(() => null);
    throw new Error(`휴대폰 화면 "${view}" 대기 실패 ${JSON.stringify(st)}`);
  }
};
const ptext = async (page) => (await page.textContent('#panel')).replace(/\s+/g, ' ');
const mainText = (tv) => tv.evaluate(() => document.querySelector('#dynView').innerText);
const cur = (tv) => G(tv, () => window.__intro.cur());
const next = (tv) => tv.click('[data-act="next"]');
const cell = bingoCell;
const hintOf = (page) => page.evaluate(() => { const el = document.querySelector('.bg-hint-card:not(.none) b'); return el ? el.textContent : ''; });
const toastOf = (page) => page.evaluate(() => { const el = document.querySelector('#toast'); return el.hidden ? '' : el.textContent; });
const sheetOpen = (page) => page.evaluate(() => !document.querySelector('#sheet').hidden);

const write = bingoWrite;
const agree = bingoAgree;

const wk = await webkit.launch({ headless: !process.env.HEADED });
try {
  const half = N / 2;
  const WK = new Set([1, Math.floor(half) + 1]); // 조마다 WebKit iPhone 한 대씩
  step(`${BASE} · TV 1 + 휴대폰 ${N}대(크롬 ${N - WK.size} + 직접 연결 막은 WebKit iPhone ${WK.size})`);
  const { page: tv } = await T.newHost();
  const code = await openHost(tv, BASE);
  await sleep(1500);
  const ph = []; // { page, ctx, wk, nick }
  const errors = [];
  for (let i = 0; i < N; i++) {
    if (WK.has(i)) {
      const ctx = await wk.newContext({ ...devices['iPhone 14'], locale: 'ko-KR' });
      await ctx.addInitScript(NO_P2P);
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(`[사과폰${i + 1}] ${e.message}`));
      ph.push({ page, ctx, wk: true });
    } else {
      const { ctx, page } = await T.newPhone('크롬폰' + (i + 1), N === 8 && i === N - 1 ? { width: 360, height: 640 } : undefined);
      ph.push({ page, ctx, wk: false });
    }
  }
  for (const p of ph) p.nick = await join(p.page, BASE, code);
  check(`${N}명 입장`, await until(() => G(tv, (n) => window.__intro.G.players.filter((p) => p.connected).length === n, N), 40000), ph.map((p) => p.nick).join(', '));
  const vias = await Promise.all(ph.map((p) => via(p.page)));
  check('크롬폰은 직접 연결, 사과폰(WebKit)은 예비 통로', ph.every((p, i) => vias[i] === (p.wk ? 'relay' : 'direct')), vias.join(' / '));
  check('회차 A · 로비에 빙고 카드 50장 표시', (await tv.textContent('#setStatus')).includes('빙고 카드 50장'), await tv.textContent('#setStatus'));
  await shot(tv, '01-tv-lobby');

  // ───────────────────────── 1부 설문(그대로) ─────────────────────────
  step('1부 설문 5문항(앞 절반은 ①, 뒤 절반은 ②로 답해 조가 갈리게)');
  await next(tv);
  check('시작 ▶ → 바로 질문 1(컨디션 숫자 없음)', (await cur(tv)).ph === 'survey' && !(await tv.evaluate(() => document.body.innerText)).includes('컨디션'));
  for (let qi = 0; qi < 5; qi++) {
    for (let i = 0; i < N; i++) {
      const page = ph[i].page;
      await panel(page, 'q' + qi);
      if (await page.$('#lineInput')) { await page.fill('#lineInput', `한 줄 ${i + 1}`); await page.click('#lineForm button'); } else await page.click(`#panel .opt[data-i="${i < half ? 0 : 1}"]`);
    }
    await until(() => G(tv, ([k, n]) => Object.keys(window.__intro.G.survey.answers[k]).length === n, [qi, N]), 20000);
    await next(tv);
    if (await tv.$('[data-act="cards-all"]')) await tv.click('[data-act="cards-all"]');
    await next(tv);
  }
  check('설문 5문항 응답을 모두 받고 조 편성 단계로', (await cur(tv)).ph === 'groups' && await G(tv, (n) => window.__intro.G.survey.answers.every((a) => Object.keys(a).length === n), N));
  await ph[0].page.fill('#chatInput', '채팅은 그대로 돼요');
  await ph[0].page.click('#chatForm button');
  await ph[1].page.click('.react[data-k="0"]');
  check('익명 채팅·리액션 그대로', await until(async () => (await tv.textContent('#chatList')).includes('채팅은 그대로 돼요') && await G(tv, () => window.__intro.G.reacts[0] >= 1)));

  // ───────────────────────── 조 편성 ─────────────────────────
  step('조 편성');
  if (N <= 4) {
    check('4명 이하는 한 조 + "2조로 나누기" 단추', await G(tv, () => window.__intro.G.groups.length === 1) && await tv.isVisible('[data-act="grp-split"]'));
    await shot(tv, '02-tv-groups-one');
    await tv.click('[data-act="grp-split"]');
  }
  const idx = (nick) => ph.findIndex((p) => p.nick === nick);
  const groups = await G(tv, () => window.__intro.G.groups.map((g) => g.map((id) => window.__intro.G.players.find((p) => p.id === id).nick)));
  const asIdx = groups.map((g) => g.map(idx).sort((a, b) => a - b).join(''));
  const want = [ph.slice(0, half).map((_, i) => i).join(''), ph.slice(half).map((_, i) => i + half).join('')];
  check(`답이 비슷한 사람끼리 2조(${half}명 × 2)`, groups.length === 2 && JSON.stringify([...asIdx].sort()) === JSON.stringify(want), JSON.stringify(groups));
  const gA = groups.findIndex((g) => g.includes(ph[0].nick));
  const gB = 1 - gA;
  const A = ph.slice(0, half);
  const B = ph.slice(half);
  const recA = A[0]; // 크롬
  const memA = A[1]; // 사과폰(예비 통로)
  const recB = B[1]; // 사과폰(예비 통로)
  const memB = B[0]; // 크롬
  check('휴대폰에 내 조와 "내가 기록할게요" 단추', await until(async () => (await ptext(recA.page)).includes(`나는 ${gA + 1}조`) && await recA.page.isVisible('[data-act="bg-claim"]')) && await memB.page.isVisible('[data-act="bg-claim"]'));
  await shot(tv, '02-tv-groups');
  await shot(memA.page, '02-iphone-group-claim');
  const mover = await G(tv, (n) => window.__intro.G.players.find((p) => p.nick === n).id, A[half - 1].nick);
  await tv.click(`.mv[data-id="${mover}"]`);
  check('진행자가 한 사람을 다른 조로 옮긴다', await until(() => G(tv, ([g, n]) => window.__intro.G.groups[g].length === n, [gB, half + 1])) && await until(async () => (await ptext(A[half - 1].page)).includes(`나는 ${gB + 1}조`)));
  await tv.click(`.mv[data-id="${mover}"]`);
  check('다시 옮기면 원래 조로', await until(() => G(tv, ([g, n]) => window.__intro.G.groups[g].length === n, [gA, half])));

  // ───────────────────────── 기록러 정하기 ─────────────────────────
  step('기록러 정하기: 조원 한 명이 "내가 기록할게요"');
  await recA.page.click('[data-act="bg-claim"]');
  check(`${gA + 1}조: 누른 사람이 기록러가 된다`, await until(() => G(tv, ([g, n]) => { const I = window.__intro; const r = I.G.players.find((p) => p.id === I.recOf(g)); return !!r && r.nick === n; }, [gA, recA.nick])));
  check('기록러 휴대폰: "내가 기록러예요"', await until(async () => (await ptext(recA.page)).includes('내가 기록러예요')));
  check('같은 조 조원 휴대폰: 기록러 닉네임이 보이고 단추는 사라진다', await until(async () => (await ptext(memA.page)).includes(`기록러 ${recA.nick}`) && !(await memA.page.isVisible('[data-act="bg-claim"]'))));
  check('다른 조에는 아직 기록러가 없다', await memB.page.isVisible('[data-act="bg-claim"]') && await G(tv, (g) => window.__intro.recOf(g) === 0, gB));
  await shot(recA.page, '03-chrome-recorder');
  await shot(memA.page, '03-iphone-member');
  await next(tv);
  check('쉬는 시간·2부 안내: 제목과 기록러 표시', (await cur(tv)).ph === 'break' && (await mainText(tv)).includes('비밀의 공통점 빙고') && (await tv.$$('.rec-tag')).length === 1 && (await mainText(tv)).includes('내가 기록할게요'));
  await shot(tv, '03-tv-break');

  // ───────────────────────── 빙고 시작 ─────────────────────────
  step('빙고 시작: 조별 공유 빙고판');
  check('다음 단추가 "빙고 시작 ▶"', (await tv.textContent('#nextLabel')) === '빙고 시작 ▶');
  await next(tv);
  check('TV: 빙고 단계(진행 상황 화면)', (await cur(tv)).ph === 'bingo' && (await cur(tv)).st === 'play' && (await tv.$$('.bg-card')).length === 2);
  for (const p of ph) await panel(p.page, 'bingo');
  check('모든 휴대폰에 3×3 빙고판', (await Promise.all(ph.map((p) => p.page.$$('.bcell')))).every((c) => c.length === 9));
  check('기록러가 없는 조: 칸을 눌러도 입력 창이 안 뜨고 안내만', await (async () => { await recB.page.click('.bcell[data-i="4"]'); await sleep(300); return !(await sheetOpen(recB.page)) && (await toastOf(recB.page)).includes('내가 기록할게요'); })());
  await shot(recB.page, '04-iphone-no-recorder');
  await recB.page.click('[data-act="bg-claim"]');
  check(`${gB + 1}조: 빙고 화면에서도 기록러를 정할 수 있다(사과폰)`, await until(async () => (await ptext(recB.page)).includes('내가 기록러예요') && (await ptext(memB.page)).includes(`기록러 ${recB.nick}`)));

  step('힌트 카드: 누구나 뽑고, 조원 모두에게 같은 카드');
  check('처음에는 카드가 없다', (await hintOf(recA.page)) === '' && (await hintOf(memA.page)) === '');
  await memA.page.click('[data-act="bg-draw"]'); // 기록러가 아닌 조원(사과폰)이 뽑는다
  check('조원이 뽑은 카드가 같은 조 모두의 화면에 뜬다', await until(async () => { const hs = await Promise.all(A.map((p) => hintOf(p.page))); return !!hs[0] && hs.every((h) => h === hs[0]); }), await hintOf(recA.page));
  check('다른 조 화면에는 안 뜬다', (await hintOf(memB.page)) === '' && (await hintOf(recB.page)) === '');
  const h1 = await hintOf(recA.page);
  await sleep(800);
  await recA.page.click('[data-act="bg-draw"]'); // 기록러도 뽑을 수 있다
  check('다시 뽑으면 새 카드(겹치지 않음)가 모두에게', await until(async () => { const hs = await Promise.all(A.map((p) => hintOf(p.page))); return hs[0] !== h1 && hs.every((h) => h === hs[0]); }), `${h1} → ${await hintOf(recA.page)}`);
  await memB.page.click('[data-act="bg-draw"]');
  check(`${gB + 1}조도 따로 카드를 뽑는다`, await until(async () => { const a = await hintOf(memB.page); return !!a && a === await hintOf(recB.page); }), await hintOf(recB.page));
  await shot(memA.page, '05-iphone-hint-card');
  await shot(recA.page, '05-chrome-hint-card');

  step('칸 입력은 기록러만 → "모두 동의 ✅"로 확정');
  await memA.page.click('.bcell[data-i="0"]');
  await sleep(300);
  check('조원이 칸을 누르면 입력 창 없이 "기록러가 적어요" 안내', !(await sheetOpen(memA.page)) && (await toastOf(memA.page)).includes('기록러'), await toastOf(memA.page));
  check('조원 화면에는 입력·확정 단추가 없다(판·카드 보기와 카드 뽑기만)', (await memA.page.$$('#cellInput, [data-act="bg-ok"]')).length === 0 && !(await memA.page.$$eval('#room button', (els) => els.some((b) => b.textContent.includes('나도 그래')))) && await memA.page.isVisible('[data-act="bg-draw"]'));
  const t0 = await write(recA.page, 0, '', { useHint: true });
  check('기록러: 뽑은 카드 내용을 칸에 그대로 넣을 수 있다', t0 === await hintOf(recA.page), t0);
  await shot(recA.page, '06-chrome-cell-written');
  check('적은 칸이 조원 화면에 "확정 전"으로 보인다', await until(async () => { const c = await cell(memA.page, 0); return !!c && c.t === t0 && c.wr && !c.ok; }));
  check('확정 전에는 TV 확정 칸 수 0', (await G(tv, (g) => window.__intro.G.bingo.boards[g].cells.filter((c) => c && c.ok).length, gA)) === 0);
  await agree(recA.page);
  check('기록러가 "모두 동의 ✅"를 누르면 조원 화면도 확정(색 채움)', await until(async () => { const c = await cell(memA.page, 0); return !!c && c.ok; }));
  await write(recA.page, 1, '집에 오면 일단 눕는다', { own: true });
  await shot(recA.page, '06-chrome-cell-agree-star');
  await agree(recA.page);
  check('⭐ 힌트 없이 직접 찾은 공통점 표시', await until(async () => { const c = await cell(memA.page, 1); return !!c && c.ok && c.star && c.t === '집에 오면 일단 눕는다'; }) && !(await cell(memA.page, 0)).star);
  check('아직 빙고 줄 없음', !(await ptext(memA.page)).includes('빙고 1줄'));
  await write(recA.page, 2, '말보다 이모티콘');
  await agree(recA.page);
  check('가로 한 줄이 확정되면 빙고 표시(조원 모두)', await until(async () => { const ok = async (p) => (await ptext(p.page)).includes('빙고 1줄') && (await Promise.all([0, 1, 2].map((i) => cell(p.page, i)))).every((c) => c.ln); for (const p of A) if (!(await ok(p))) return false; return true; }));
  await write(recA.page, 4, '고치기 전 문장');
  await recA.page.click('[data-act="bg-close"]');
  await recA.page.click('.bcell[data-i="4"]');
  await recA.page.click('[data-act="bg-edit"]');
  await recA.page.fill('#cellInput', '혼자 있는 시간이 꼭 필요하다');
  await recA.page.click('#cellForm .btn-primary');
  await recA.page.waitForSelector('[data-act="bg-ok"]');
  await recA.page.click('[data-act="bg-close"]');
  check('고치기: 내용이 바뀌고 확정 전으로 남는다', await until(async () => { const c = await cell(memA.page, 4); return !!c && c.t === '혼자 있는 시간이 꼭 필요하다' && !c.ok; }));
  await shot(memA.page, '07-iphone-board-bingo');
  await shot(recA.page, '07-chrome-board-bingo');
  // 다른 조(기록러 = 사과폰, 예비 통로)
  await write(recB.page, 0, '민트초코는 치약이다', { own: true });
  await agree(recB.page);
  await write(recB.page, 8, '길을 잘 잃는다');
  await recB.page.click('[data-act="bg-close"]');
  check(`${gB + 1}조(기록러 = 사과폰, 예비 통로)도 적고 확정`, await until(async () => { const a = await cell(memB.page, 0); const b = await cell(memB.page, 8); return !!a && a.ok && a.star && !!b && b.wr && !b.ok; }));
  check('조끼리 판이 섞이지 않는다', (await cell(memB.page, 1)).t === '' && (await cell(memA.page, 8)).t === '');
  await shot(recB.page, '07-iphone-recorder-board');

  step('화면 상태를 한 번 놓쳐도(중계 서버에서 빠져도) 몇 초 안에 다시 받는다');
  const memAid = await G(tv, (n) => window.__intro.G.players.find((p) => p.nick === n).id, memA.nick);
  await G(tv, (id) => {
    const c = window.__intro.conns.get(id);
    const real = c.send;
    window.__dropped = 0;
    c.send = (m) => { if (m && m.t === 'state' && !window.__dropped) { window.__dropped = 1; return undefined; } return real.call(c, m); };
  }, memAid);
  await write(recA.page, 5, '놓친 상태 다시 받기');
  await recA.page.click('[data-act="bg-close"]');
  check('TV가 그 휴대폰(사과폰)에 보낸 상태 1건을 일부러 버렸다', await G(tv, () => window.__dropped === 1) && (await cell(memA.page, 5)).t === '');
  check('놓친 휴대폰이 다음 확인(3초 주기) 때 다시 받아 따라온다', await until(async () => (await cell(memA.page, 5)).t === '놓친 상태 다시 받기', 12000));
  await recA.page.click('.bcell[data-i="5"]');
  await recA.page.click('[data-act="bg-clear"]');
  check('칸 지우기도 조원 화면에 반영', await until(async () => (await cell(memA.page, 5)).t === '' && (await cell(recA.page, 5)).t === ''));
  if (await sheetOpen(recA.page)) await recA.page.click('[data-act="bg-close"]');

  step('TV: 진행 중에는 조별 진행 상황만');
  const playText = await mainText(tv);
  check('TV에 칸 내용은 보이지 않는다', ![t0, '집에 오면 일단 눕는다', '말보다 이모티콘', '민트초코는 치약이다'].some((t) => playText.includes(t)));
  const stat = (g) => tv.evaluate((k) => [...document.querySelectorAll(`.bg-card[data-g="${k}"] .bg-stats b`)].map((b) => b.textContent).join(','), g);
  check(`${gA + 1}조: 확정 3칸 · 빙고 1줄 · ⭐ 1`, await until(async () => (await stat(gA)) === '3,1,1'), await stat(gA));
  check(`${gB + 1}조: 확정 1칸 · 빙고 0줄 · ⭐ 1`, await until(async () => (await stat(gB)) === '1,0,1'), await stat(gB));
  check('TV에 조별 기록러 표시', (await tv.textContent(`.bg-card[data-g="${gA}"] .bg-recline`)).includes(recA.nick) && (await tv.textContent(`.bg-card[data-g="${gB}"] .bg-recline`)).includes(recB.nick));
  await shot(tv, '08-tv-bingo-progress');

  // ───────────────────────── TV 새로고침 ─────────────────────────
  step('TV 새로고침: 조 편성·빙고판·기록러 유지, 휴대폰 자동 재접속');
  const snap = () => G(tv, () => { const g = window.__intro.G; return JSON.stringify([g.code, g.step, g.session, g.groups, g.bingo, g.players.map((p) => [p.id, p.nick, p.av])]); });
  const before = await snap();
  await tv.reload();
  await tv.waitForFunction((n) => window.__intro && window.__intro.G.players.filter((p) => p.connected).length === n, N, { timeout: 60000 });
  check('방 코드·단계·조 편성·빙고판·기록러 그대로', (await snap()) === before && (await cur(tv)).ph === 'bingo');
  await sleep(1500);
  const vias2 = await Promise.all(ph.map((p) => via(p.page)));
  check('휴대폰이 모두 저절로 다시 붙는다(크롬 = 직접, 사과폰 = 예비 통로)', ph.every((p, i) => vias2[i] === (p.wk ? 'relay' : 'direct')), vias2.join(' / '));
  check('새로고침 뒤 휴대폰 판·기록러 표시 그대로(이어받기 단추가 뜨지 않음)', (await cell(memA.page, 1)).t === '집에 오면 일단 눕는다' && (await ptext(recA.page)).includes('내가 기록러예요') && !(await memA.page.isVisible('[data-act="bg-claim"]')) && !(await memB.page.isVisible('[data-act="bg-claim"]')));
  await write(recA.page, 3, '새로고침 뒤에도 적힌다');
  await agree(recA.page);
  check('새로고침 뒤에도 입력·확정이 된다', await until(async () => { const c = await cell(memA.page, 3); return !!c && c.ok; }) && await until(async () => (await stat(gA)) === '4,1,1'));
  await shot(tv, '09-tv-after-reload');
  await shot(memA.page, '09-iphone-after-reload');

  // ───────────────────────── 기록러 끊김 → 이어받기 ─────────────────────────
  step('기록러가 끊기면 다른 조원이 이어받는다');
  await recA.page.close();
  check('기록러가 끊기면 조원 화면에 "이어서 내가 기록할게요"', await until(async () => (await ptext(memA.page)).includes('연결 끊김') && await memA.page.isVisible('[data-act="bg-claim"]'), 60000, 500));
  await shot(memA.page, '10-iphone-recorder-gone');
  await shot(tv, '10-tv-recorder-gone');
  await memA.page.click('[data-act="bg-claim"]');
  check('누른 조원이 새 기록러가 된다', await until(async () => (await ptext(memA.page)).includes('내가 기록러예요')) && await G(tv, ([g, n]) => { const I = window.__intro; return I.G.players.find((p) => p.id === I.recOf(g)).nick === n; }, [gA, memA.nick]));
  await memA.page.click('.bcell[data-i="4"]');
  await agree(memA.page);
  check('이어받은 기록러(사과폰)가 앞사람이 적어 둔 칸을 확정', await until(async () => (await stat(gA)) === '5,1,1'), await stat(gA));
  await write(memA.page, 8, '약속이 취소되면 살짝 좋다');
  await agree(memA.page);
  check('대각선까지 빙고 2줄', await until(async () => (await ptext(memA.page)).includes('빙고 2줄')) && await until(async () => (await stat(gA)) === '6,2,1'), await stat(gA));
  recA.page = await recA.ctx.newPage();
  await recA.page.goto(`${BASE}/play.html?room=${code}`);
  await panel(recA.page, 'bingo', 40000);
  check('끊겼던 사람이 돌아오면 같은 닉네임·같은 판, 기록러는 이어받은 사람', (await recA.page.textContent('#topNick')) === recA.nick && await until(async () => (await ptext(recA.page)).includes(`기록러 ${memA.nick}`) && (await cell(recA.page, 8)).ok));
  await shot(recA.page, '10-chrome-back-as-member');

  step('진행자가 TV에서 기록러를 바꾼다');
  const memBid = await G(tv, (n) => window.__intro.G.players.find((p) => p.nick === n).id, memB.nick);
  await tv.click(`.bg-who[data-id="${memBid}"]`);
  check('TV에서 닉네임을 누르면 그 사람이 기록러', await until(async () => (await ptext(memB.page)).includes('내가 기록러예요') && (await ptext(recB.page)).includes(`기록러 ${memB.nick}`)));
  await memB.page.click('.bcell[data-i="8"]');
  await agree(memB.page);
  check('바뀐 기록러가 확정', await until(async () => (await stat(gB)) === '2,0,1'), await stat(gB));
  await shot(tv, '11-tv-recorder-changed');

  // ───────────────────────── 빙고판 공개 ─────────────────────────
  step('TV 빙고판 공개: 한 조씩 크게, 칸 하이라이트');
  check('다음 단추가 "빙고판 공개 ▶"', (await tv.textContent('#nextLabel')) === '빙고판 공개 ▶');
  await next(tv);
  const first = Math.min(gA, gB);
  const textsOf = (g) => (g === gA ? [t0, '집에 오면 일단 눕는다', '말보다 이모티콘', '새로고침 뒤에도 적힌다', '혼자 있는 시간이 꼭 필요하다', '약속이 취소되면 살짝 좋다'] : ['민트초코는 치약이다', '길을 잘 잃는다']);
  const shown = () => tv.$$eval('.bgr-cell span:not(.bgr-none)', (els) => els.map((e) => e.textContent));
  check(`첫 조(${first + 1}조) 빙고판이 크게 뜬다`, (await cur(tv)).st === 'reveal' && (await tv.textContent('.bgr-title')).includes(`${first + 1}조`) && JSON.stringify((await shown()).sort()) === JSON.stringify([...textsOf(first)].sort()), (await shown()).join(' | '));
  const big = await tv.evaluate(() => { const b = document.querySelector('.bgr-board').getBoundingClientRect(); const m = document.querySelector('#main').getBoundingClientRect(); return [b.width / m.width, b.height / m.height]; });
  check('빙고판이 본문 칸을 크게 차지한다', big[0] > 0.9 && big[1] > 0.6, big.map((x) => x.toFixed(2)).join(' × '));
  check('휴대폰: "호스트가 빙고판을 읽어 주고 있어요"(입력 없음)', await until(async () => (await ptext(memA.page)).includes('읽어 주고 있어요')) && (await memA.page.$$('[data-act="bg-draw"], [data-act="bg-claim"], #cellInput')).length === 0);
  await shot(tv, `12-tv-reveal-${first + 1}jo`);
  await shot(memA.page, '12-iphone-reveal');
  const hlCell = first === gA ? 1 : 0;
  await tv.click(`.bgr-cell[data-i="${hlCell}"]`);
  check('칸을 누르면 하이라이트', await until(() => tv.evaluate((i) => document.querySelector(`.bgr-cell[data-i="${i}"]`).classList.contains('hl') && document.querySelector('.bgr-board').classList.contains('has-hl') && document.querySelectorAll('.bgr-cell.hl').length === 1, hlCell)));
  await shot(tv, `12-tv-reveal-${first + 1}jo-highlight`);
  await tv.reload();
  await tv.waitForFunction(() => window.__intro && document.querySelector('.bgr-cell.hl'), null, { timeout: 60000 });
  check('공개 중 TV를 새로고침해도 같은 조·같은 하이라이트', (await tv.textContent('.bgr-title')).includes(`${first + 1}조`) && await tv.evaluate((i) => document.querySelector(`.bgr-cell[data-i="${i}"]`).classList.contains('hl'), hlCell));
  await until(() => G(tv, (n) => window.__intro.G.players.filter((p) => p.connected).length === n, N), 60000);
  await tv.click(`.bgr-cell[data-i="${hlCell}"]`);
  check('다시 누르면 하이라이트가 풀린다', await until(() => tv.evaluate(() => document.querySelectorAll('.bgr-cell.hl').length === 0)));
  check(`다음 단추가 "${2 - first}조 빙고판 ▶"`, (await tv.textContent('#nextLabel')) === `${2 - first}조 빙고판 ▶`);
  await next(tv);
  check(`다음 조(${2 - first}조) 빙고판`, (await cur(tv)).st === 'reveal' && (await tv.textContent('.bgr-title')).includes(`${2 - first}조`) && JSON.stringify((await shown()).sort()) === JSON.stringify([...textsOf(1 - first)].sort()), (await shown()).join(' | '));
  check('빙고 줄·⭐가 공개 화면에 표시', (first === gA ? true : (await tv.$$('.bgr-cell.ln')).length === 5) && (await tv.$$('.bgr-star')).length === 1);
  await shot(tv, `13-tv-reveal-${2 - first}jo`);
  await tv.click(`.bgr-tabs [data-g="${gA}"]`);
  check(`조 단추로 ${gA + 1}조 판을 다시 띄운다(빙고 2줄 = 5칸 테두리)`, await until(async () => (await tv.textContent('.bgr-title')).includes(`${gA + 1}조`) && (await tv.$$('.bgr-cell.ln')).length === 5));
  await shot(tv, `13-tv-reveal-${gA + 1}jo-lines`);
  await tv.click(`.bgr-tabs [data-g="${1 - first}"]`);

  // ───────────────────────── 마무리 ─────────────────────────
  step('마무리: 한 줄 입력 없이 인사 화면만');
  check('다음 단추가 "마무리 ▶"', (await tv.textContent('#nextLabel')) === '마무리 ▶');
  await next(tv);
  const bye = await mainText(tv);
  check('TV 마무리: "정각에 깔끔하게 해산" 인사', (await cur(tv)).ph === 'bye' && bye.includes('고마워요') && bye.includes('정각에 깔끔하게 해산'));
  check('회차 A에는 "한 줄" 받는 단계가 없다', await G(tv, () => window.__intro.steps().every((s) => s.ph !== 'closing')) && !bye.includes('공감된 순간') && !(await tv.$('#steps [data-v="closing"]')) && (await tv.textContent('#steps button.on')) === '마무리');
  let noInput = true;
  for (const p of ph) { await panel(p.page, 'bye'); if ((await p.page.$$('#lineInput, #lineForm')).length || !(await ptext(p.page)).includes('정각에 깔끔하게 해산')) noInput = false; }
  check('휴대폰 마무리: 인사만, 입력 칸 없음', noInput);
  check('다음 단추는 "끝 🌙"(더 넘어가지 않음)', (await tv.textContent('#nextLabel')) === '끝 🌙' && await tv.isDisabled('.btn-next'));
  await shot(tv, '14-tv-closing');
  await shot(memA.page, '14-iphone-closing');
  await shot(memB.page, '14-chrome-closing');
  await tv.keyboard.press('ArrowLeft');
  check('← 이전: 빙고판 공개로 돌아간다(내용 그대로)', (await cur(tv)).ph === 'bingo' && (await cur(tv)).st === 'reveal' && (await shown()).length > 0);
  check('설문 QR 단추·주소 그대로', await tv.isVisible('#surveyBtn') && (await tv.textContent('.sq-url')) === 'https://naver.me/xAfS9KxP');
  check('사과폰 화면 오류 없음', errors.length === 0, errors.join(' | '));
} catch (e) {
  await wk.close();
  await T.finish(e);
}
await wk.close();
await T.finish();
