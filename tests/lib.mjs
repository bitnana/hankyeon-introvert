// 자동 테스트 공통 도구: 작은 웹 서버, 브라우저 띄우기, 결과 기록
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** config.js 에 적힌 관리자 비밀번호(테스트가 값을 따로 외워 두지 않게 파일에서 읽는다) */
export const ADMIN_PASSWORD = (fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8').match(/adminPassword:\s*'([^']*)'/) || [])[1] ?? '';
/** 관리자 비밀번호를 이미 통과한 상태로 만든다(브라우저 컨텍스트에 한 번 걸어 둔다). */
export const unlockAdmin = (ctx) => ctx.addInitScript((pw) => { try { sessionStorage.setItem('introvert-admin-v1', pw); } catch { /* 무시 */ } }, ADMIN_PASSWORD);

/**
 * 테스트 한 벌(서버 + 브라우저 + 결과표)을 준비한다.
 * shots: 스크린샷을 둘 폴더(저장소 기준). base 를 주면 작은 서버를 띄우지 않고 그 주소(예: 배포된 사이트)를 연다.
 */
export async function setup({ port, shots, base }) {
  const BASE = base ? base.replace(/\/$/, '') : `http://localhost:${port}`;
  const DOCS = path.join(ROOT, shots);
  const results = [];
  const problems = [];
  let failed = 0;

  let server = null;
  if (!base) {
    server = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, BASE).pathname);
      const file = path.join(ROOT, p === '/' ? 'index.html' : p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    });
    await new Promise((r) => server.listen(port, r));
  }

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: !process.env.HEADED,
    args: ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
  fs.mkdirSync(DOCS, { recursive: true });

  function check(name, ok, detail = '') {
    results.push({ name, ok: !!ok, detail });
    if (!ok) failed++;
    console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
  }
  const step = (t) => console.log(`\n■ ${t}`);

  function watch(page, label) {
    page.on('pageerror', (e) => problems.push(`[${label}] pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const t = m.text();
      if (/PeerJS|peer-unavailable|Failed to load resource|ERR_/i.test(t)) return; // 재접속 시도 중 나오는 예상된 로그
      problems.push(`[${label}] console.error: ${t}`);
    });
    page.on('dialog', (d) => d.accept()); // confirm 창은 모두 "확인"
  }

  // 등장 애니메이션이 끝난 뒤 찍는다. SHOTS=0 이면 찍지 않는다(배포 주소 확인 때 저장소의 그림을 덮어쓰지 않게).
  const shot = async (page, name) => {
    if (process.env.SHOTS === '0') return;
    await sleep(500);
    await page.screenshot({ path: path.join(DOCS, name + '.png') });
  };

  async function newPhone(label, size = { width: 390, height: 844 }) {
    const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR' });
    const page = await ctx.newPage();
    watch(page, label);
    return { ctx, page };
  }

  /** TV 창. locked: true 면 관리자 비밀번호를 통과하지 않은 새 브라우저처럼 연다. */
  async function newHost({ locked = false, size = { width: 1920, height: 1080 } } = {}) {
    const ctx = await browser.newContext({ viewport: size, locale: 'ko-KR' });
    if (!locked) await unlockAdmin(ctx);
    const page = await ctx.newPage();
    watch(page, 'TV');
    return { ctx, page };
  }

  /** 끝: 결과를 찍고 종료 코드를 정한다. err가 있으면 중간에 멈춘 것 */
  async function finish(err) {
    if (err) { failed++; console.error('\n테스트 중단:', err); }
    const bad = results.filter((r) => !r.ok).length;
    console.log('\n──────── 결과 ────────');
    console.log(`통과 ${results.length - bad} / 실패 ${bad}${err ? ' (+중단 1)' : ''}`);
    if (problems.length) {
      console.log(`브라우저 콘솔 오류 ${problems.length}건:`);
      for (const p of [...new Set(problems)]) console.log('  - ' + p);
    } else console.log('브라우저 콘솔 오류 없음');
    await browser.close();
    if (server) server.close();
    process.exit(failed || problems.length ? 1 : 0);
  }

  return { BASE, browser, check, step, shot, newPhone, newHost, finish };
}

/** TV 화면의 진행 상태(G)에서 값을 읽는다. */
export const G = (tv, fn, arg) => tv.evaluate(fn, arg);

/** TV를 열고 방 코드를 돌려준다. */
export async function openHost(tv, BASE, fresh = true) {
  await tv.goto(`${BASE}/host.html${fresh ? '?new=1' : ''}`);
  await tv.waitForFunction(() => window.__intro && /^\d{4}$/.test(document.querySelector('#code').textContent), null, { timeout: 30000 });
  return tv.evaluate(() => window.__intro.G.code);
}

/** 휴대폰을 방에 넣는다(QR 주소 → 닉네임 뽑기 화면 → 아바타 고르고 입장). 닉네임을 돌려준다. */
export async function join(page, BASE, code, { av = '', reroll = 0 } = {}) {
  await page.goto(`${BASE}/play.html?room=${code}`);
  await page.waitForSelector('#nick', { timeout: 30000 });
  for (let i = 0; i < reroll; i++) {
    const before = await page.textContent('#nick');
    await page.click('[data-act="reroll"]');
    await page.waitForFunction((b) => document.querySelector('#nick') && document.querySelector('#nick').textContent !== b, before, { timeout: 10000 });
  }
  if (av) await page.click(`.av-btn[data-v="${av}"]`);
  const nick = await page.textContent('#nick');
  await page.click('[data-act="join"]');
  await page.waitForSelector('#room:not([hidden])', { timeout: 30000 });
  return nick;
}

/** 조건이 될 때까지 기다린다(안 되면 false). */
export async function until(fn, ms = 10000, gap = 150) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if (await fn()) return true; } catch { /* 다시 */ }
    await sleep(gap);
  }
  return false;
}

// ── 2부 빙고(회차 A) ──
/** 휴대폰 빙고판 i번 칸의 모습 */
export const bingoCell = (page, i) => page.evaluate((k) => {
  const el = document.querySelector(`.bcell[data-i="${k}"]`);
  if (!el) return null;
  const t = el.querySelector('.bc-t');
  return { t: t ? t.textContent : '', ok: el.classList.contains('ok'), wr: el.classList.contains('wr'), ln: el.classList.contains('ln'), star: !!el.querySelector('.bc-star') };
}, i);

/** 기록러가 i번 칸에 적는다. useHint: 뽑은 카드 내용을 그대로 넣는다. own: ⭐ 힌트 없이 직접 찾았어요. 적힌 글을 돌려준다. */
export async function bingoWrite(page, i, text, { own = false, useHint = false } = {}) {
  await page.click(`.bcell[data-i="${i}"]`);
  await page.waitForSelector('#cellInput', { timeout: 10000 });
  if (useHint) await page.click('[data-act="bg-usehint"]'); else await page.fill('#cellInput', text);
  if (own) await page.check('#cellOwn');
  const typed = await page.inputValue('#cellInput');
  await page.click('#cellForm .btn-primary');
  await page.waitForSelector('[data-act="bg-ok"]', { timeout: 10000 });
  return typed;
}

/** 기록러가 열려 있는 칸을 '모두 동의 ✅'로 확정한다. */
export async function bingoAgree(page) {
  await page.click('[data-act="bg-ok"]');
  await page.waitForFunction(() => document.querySelector('#sheet').hidden, null, { timeout: 10000 });
}
