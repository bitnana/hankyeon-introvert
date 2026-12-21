// 예비 통로 + TV 새로고침 확인: TV 1대 + 직접 연결 휴대폰 1대(크롬) + 직접 연결이 막힌 휴대폰 1대(WebKit, iPhone)
//   로컬: node relay-reload.mjs / 배포 주소: BASE_URL=https://bitnana.github.io/hankyeon-introvert node relay-reload.mjs
//   WebKit 설치: npx playwright-core install webkit
// 두 휴대폰이 입장·설문·채팅·리액션을 한 뒤 TV 화면을 새로고침해도 기록이 남고, 둘 다 저절로 다시 붙는지 본다.
// 캡처는 tests/out/relay/ 에 남는다(SHOTS=0 이면 찍지 않음).
import { webkit, devices } from 'playwright-core';
import { setup, sleep, openHost, join, until, G } from './lib.mjs';

const T = await setup({ port: 8813, shots: 'tests/out/relay', base: process.env.BASE_URL });
const { check, step, shot, BASE } = T;
const SURVEY_URL = 'https://naver.me/5ho2oHcm';
// 휴대폰의 직접 연결(WebRTC)을 막는다: 중계 후보만 쓰게 하는데 PeerJS 기본 중계(TURN) 서버가 없어 직접 연결이 열리지 않는다.
const NO_P2P = () => {
  const O = window.RTCPeerConnection;
  window.RTCPeerConnection = function (cfg) { return new O({ ...(cfg || {}), iceTransportPolicy: 'relay' }); };
  window.RTCPeerConnection.prototype = O.prototype;
};
const via = (page) => page.evaluate(() => window.__play.via);
const panel = (page, view) => page.waitForSelector(`#panel[data-view="${view}"]`, { timeout: 20000 });
const say = async (page, text) => { await page.fill('#chatInput', text); await page.click('#chatForm button'); };
const tvChat = (tv) => tv.textContent('#chatList');
const snap = (tv) => G(tv, () => {
  const g = window.__intro.G;
  return { code: g.code, step: g.step, players: g.players.map((p) => ({ id: p.id, key: p.key, nick: p.nick, av: p.av })), answers: g.survey ? g.survey.answers : null, chat: g.chat.map((m) => m.pid + ':' + m.text) };
});

const wk = await webkit.launch({ headless: !process.env.HEADED });
try {
  step(`${BASE} · TV 1 + 크롬폰 1 + 사과폰 1(WebKit iPhone, 직접 연결 막힘)`);
  const { page: tv } = await T.newHost();
  const code = await openHost(tv, BASE);
  await sleep(1500);
  const { page: a } = await T.newPhone('크롬폰');
  const bctx = await wk.newContext({ ...devices['iPhone 14'], locale: 'ko-KR' });
  await bctx.addInitScript(NO_P2P);
  const b = await bctx.newPage();
  const errors = [];
  b.on('pageerror', (e) => errors.push(e.message));

  const nickA = await join(a, BASE, code);
  const t0 = Date.now();
  await b.goto(`${BASE}/play.html?room=${code}`);
  await b.waitForSelector('#nick', { timeout: 40000 });
  const offerMs = Date.now() - t0;
  check('사과폰: 닉네임 뽑기 화면까지 옴(무한 로딩 아님)', true, `${(offerMs / 1000).toFixed(1)}초`);
  await shot(b, '1-iphone-pick');
  await b.click('.av-btn[data-v="cat"]');
  const nickB = await b.textContent('#nick');
  await b.click('[data-act="join"]');
  await b.waitForSelector('#room:not([hidden])', { timeout: 30000 });
  check('크롬폰은 직접 연결', (await via(a)) === 'direct', await via(a));
  check('사과폰은 예비 통로', (await via(b)) === 'relay', await via(b));
  check('TV 로비에 두 닉네임(캐릭터 닉네임)', await until(async () => { const t = await tv.textContent('#lobbyPeople'); return t.includes(nickA) && t.includes(nickB); }), `${nickA} / ${nickB}`);
  check('사과폰이 고른 캐릭터(고양이)가 TV에 반영', await G(tv, (n) => window.__intro.G.players.find((p) => p.nick === n).av === 'cat', nickB));
  await shot(tv, '2-tv-lobby');

  step('채팅·리액션');
  await say(a, '크롬폰에서 보내요');
  await say(b, '사과폰에서 보내요');
  check('TV 채팅에 두 줄', await until(async () => { const t = await tvChat(tv); return t.includes('크롬폰에서 보내요') && t.includes('사과폰에서 보내요'); }));
  check('사과폰에 크롬폰 채팅이 보임', await until(async () => (await b.textContent('#chat')).includes('크롬폰에서 보내요')));
  check('크롬폰에 사과폰 채팅이 보임', await until(async () => (await a.textContent('#chat')).includes('사과폰에서 보내요')));
  await a.click('.react[data-k="0"]');
  await b.click('.react[data-k="3"]');
  check('리액션이 TV에 집계(크롬폰 격공 1, 사과폰 박수 1)', await until(() => G(tv, () => JSON.stringify(window.__intro.G.reacts) === '[1,0,0,1,0,0]')), JSON.stringify(await G(tv, () => window.__intro.G.reacts)));

  step('설문(회차 A: 시작하면 바로 질문 1)');
  await tv.click('[data-act="next"]');
  const c = await G(tv, () => window.__intro.cur());
  check('시작 ▶ → 바로 질문 1(컨디션 숫자 단계 없음)', c.ph === 'survey' && c.qi === 0 && c.st === 'collect' && !(await tv.evaluate(() => document.body.innerText)).includes('컨디션'));
  for (const [page, i] of [[a, 0], [b, 1]]) {
    await panel(page, 'q0');
    if (await page.$('#lineInput')) { await page.fill('#lineInput', i ? '사과 답' : '크롬 답'); await page.click('#lineForm button'); } else await page.click(`#panel .opt[data-i="${i}"]`);
    await panel(page, 'q0d');
  }
  check('TV가 두 사람의 답을 받음', await until(() => G(tv, () => Object.keys(window.__intro.G.survey.answers[0]).length === 2)));
  check('TV에는 누가 골랐는지 안 보임(익명)', !(await tv.evaluate(() => document.querySelector('#dynView').innerText)).includes(nickB));
  await shot(tv, '3-tv-q1');
  await shot(b, '3-iphone-q1-done');
  await shot(a, '3-chrome-q1-done');

  step('설문 QR 단추');
  check('TV 오른쪽 위 "📝 설문 QR" 단추', await tv.isVisible('#surveyBtn') && (await tv.textContent('#surveyBtn')).trim() === '📝 설문 QR');
  await tv.click('#surveyBtn');
  check('창이 열리고 QR 그림·주소가 보임', await until(() => tv.evaluate((url) => { const i = document.querySelector('.sq-img'); return !document.querySelector('#surveyQr').hidden && i.complete && i.naturalWidth > 0 && document.querySelector('.sq-url').textContent === url; }, SURVEY_URL)));
  await shot(tv, '4-tv-survey-qr');
  await tv.keyboard.press('Escape');
  check('Esc로 닫히고 진행 단계는 그대로', !(await tv.isVisible('#surveyQr')) && (await G(tv, () => window.__intro.cur())).qi === 0);

  step('TV 화면 새로고침');
  const before = await snap(tv);
  await tv.reload();
  await tv.waitForFunction(() => window.__intro && window.__intro.G.players.length === 2 && window.__intro.G.players.every((p) => p.connected), null, { timeout: 60000 });
  const after = await snap(tv);
  check('방 코드·단계 그대로', after.code === code && after.step === before.step);
  check('참가자 기록(닉네임·캐릭터·답·채팅) 그대로', JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after.players.map((p) => p.nick)) + ' 답 ' + JSON.stringify(after.answers[0]));
  await sleep(1500);
  check('크롬폰 다시 붙음(직접 연결)', (await via(a)) === 'direct', await via(a));
  check('사과폰 다시 붙음(예비 통로)', (await via(b)) === 'relay', await via(b));
  check('두 휴대폰 모두 같은 닉네임으로 이어짐', (await a.textContent('#topNick')) === nickA && (await b.textContent('#topNick')) === nickB);
  check('두 휴대폰 모두 끊김 안내 없음', await a.evaluate(() => document.querySelector('#net').hidden) && await b.evaluate(() => document.querySelector('#net').hidden));
  await say(b, '새로고침 뒤 사과폰');
  await say(a, '새로고침 뒤 크롬폰');
  check('새로고침 뒤에도 채팅이 TV에 도착', await until(async () => { const t = await tvChat(tv); return t.includes('새로고침 뒤 사과폰') && t.includes('새로고침 뒤 크롬폰'); }));
  await b.click('.react[data-k="2"]');
  check('새로고침 뒤에도 사과폰 리액션이 TV에 도착', await until(() => G(tv, () => window.__intro.G.reacts[2] >= 1)));
  await tv.click('[data-act="next"]'); // 결과 공개
  check('결과 공개가 사과폰에 도착', await panel(b, 'q0r').then(() => true, () => false));
  await shot(tv, '5-tv-after-reload');
  await shot(b, '5-iphone-after-reload');

  step('사과폰 화면 닫기');
  await b.close();
  check('사과폰이 닫히면 TV에서 접속 끊김으로 바뀜(기록은 남음)', await until(() => G(tv, (n) => { const p = window.__intro.G.players.find((x) => x.nick === n); return !!p && !p.connected; }, nickB), 25000));
  check('사과폰 화면 오류 없음', errors.length === 0, errors.join(' | '));
} catch (e) {
  await wk.close();
  await T.finish(e);
}
await wk.close();
await T.finish();
