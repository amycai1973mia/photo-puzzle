// 同意页 + 政策页 UI 自测（Playwright）。
// 全程连本机静态服务器；Firebase 的 gstatic 模块用假实现（登录、Firestore 都在页面内存/localStorage 里），
// 任何发往外部（含线上 Firestore）的请求都会被拦截并计为失败。用法：node ui.test.mjs  （环境变量 ONLY=desktop,android,iphone 可选）
import { chromium, webkit, devices } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, extname, resolve, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../..');
const OUT = join(HERE, 'test-results'); const SHOTS = join(OUT, 'shots'); mkdirSync(SHOTS, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain' };
const PREFIX = '/photo-puzzle'; // 同时模拟 GitHub Pages 项目路径 https://amycai1973mia.github.io/photo-puzzle/ 和 puzzle.minicome.com/ 根路径
const server = createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.startsWith(PREFIX + '/') || p === PREFIX) p = p.slice(PREFIX.length) || '/';
  let f = resolve(REPO, '.' + normalize('/' + p));
  if (!f.startsWith(REPO) || f.includes('/consent/tests/') || f.includes('/.git/')) { res.writeHead(404); return res.end('nf'); }
  if (existsSync(f) && statSync(f).isDirectory()) { if (!p.endsWith('/')) { res.writeHead(301, { Location: req.url.replace(/(\?|$)/, '/$1') }); return res.end(); } f = join(f, 'index.html'); }
  if (!existsSync(f)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

// ---------- 假 Firebase（gstatic 模块）----------
const FAKE = {
  'firebase-app.js': `export const initializeApp=c=>({__fake:true,c});export const getApps=()=>[];`,
  'firebase-auth.js': `
const L=[];const K='__fake_auth';let cur=JSON.parse(localStorage.getItem(K)||'null');
const emit=()=>L.forEach(cb=>cb(cur));
export const getAuth=()=>({});
export class GoogleAuthProvider{setCustomParameters(){}}
export const onAuthStateChanged=(a,cb)=>{L.push(cb);setTimeout(()=>cb(cur),0);return()=>{}};
export const signInWithPopup=async()=>{window.__popupCalls=(window.__popupCalls||0)+1;if(window.__popupFail)throw Object.assign(new Error('closed'),{code:'auth/popup-closed-by-user'});
  cur=window.__fakeUser||{uid:'u_google_1',email:'tester@example.com',displayName:'Tester',providerData:[{providerId:'google.com'}]};localStorage.setItem(K,JSON.stringify(cur));emit();return{user:cur}};
export const signInWithRedirect=async()=>{};export const getRedirectResult=async()=>null;
export const signOut=async()=>{cur=null;localStorage.removeItem(K);emit()};`,
  'firebase-firestore.js': `
const KEY='__fake_fs';const load=()=>JSON.parse(localStorage.getItem(KEY)||'{}');const save=o=>localStorage.setItem(KEY,JSON.stringify(o));
const rt=v=>{if(v&&typeof v==='object'){if(v.__sentinel==='serverTimestamp')return{__ts:new Date().toISOString()};const o=Array.isArray(v)?[]:{};for(const k in v)o[k]=rt(v[k]);return o}return v};
export const serverTimestamp=()=>({__sentinel:'serverTimestamp'});
export const getFirestore=()=>({});
export const doc=(db,...p)=>({path:p.join('/')});
export const collection=(db,...p)=>({col:p.join('/')});
export const where=(f,op,v)=>({f,op,v});export const limit=n=>({limit:n});export const orderBy=f=>({orderBy:f});
export const query=(c,...cs)=>({col:c.col,cs});
export const getDoc=async r=>{const d=load()[r.path];return{exists:()=>!!d,data:()=>d&&JSON.parse(JSON.stringify(d)),id:r.path.split('/').pop()}};
export const setDoc=async(r,data,o)=>{const db=load();db[r.path]=o&&o.merge?{...(db[r.path]||{}),...rt(data)}:rt(data);save(db)};
export const deleteDoc=async r=>{const db=load();delete db[r.path];save(db)};
export const addDoc=async(c,data)=>{if(c.col==='consentLogs'&&window.__failConsent)throw Object.assign(new Error('offline'),{code:'unavailable'});
  window.__consentWrites=(window.__consentWrites||0)+(c.col==='consentLogs'?1:0);
  const db=load();const id='auto'+Math.random().toString(36).slice(2,10);db[c.col+'/'+id]=rt(data);save(db);return{id}};
export const getDocs=async q=>{if(q.col==='consentLogs'&&window.__failConsent)throw Object.assign(new Error('offline'),{code:'unavailable'});
  const db=load();const n=q.col.split('/').length+1;let rows=Object.entries(db).filter(([p])=>p.startsWith(q.col+'/')&&p.split('/').length===n).map(([p,d])=>({id:p.split('/').pop(),d}));
  for(const c of q.cs){if(c.op==='==')rows=rows.filter(r=>r.d[c.f]===c.v)}const lim=q.cs.find(c=>c.limit);if(lim)rows=rows.slice(0,lim.limit);
  return{empty:!rows.length,size:rows.length,docs:rows.map(r=>({id:r.id,data:()=>r.d}))}};
export const onSnapshot=()=>()=>{};export const Timestamp={fromMillis:ms=>({__ts:new Date(ms).toISOString()})};`
};

const results = []; let cur = '';
const rec = (name, pass, info = '') => { results.push({ dev: cur, name, pass: !!pass, info }); console.log((pass ? '✅' : '❌') + ` [${cur}] ${name}${info ? ' — ' + info : ''}`); };
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };

async function newCtx(browser, opts, { base = '/', seed = true, version } = {}) {
  const ctx = await browser.newContext({ ...opts, locale: 'zh-CN', serviceWorkers: 'block', permissions: [] });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const errors = [], foreign = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await ctx.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.origin === ORIGIN) {
      if (version && u.pathname.endsWith('/consent/policy-config.js')) { const r = await route.fetch(); let b = await r.text(); b = b.replace(/POLICY_VERSION: '[^']*'/, `POLICY_VERSION: '${version}'`); return route.fulfill({ response: r, body: b }); }
      return route.continue();
    }
    const m = u.href.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/[^/]+\/(firebase-[a-z]+\.js)$/);
    if (m && FAKE[m[1]]) return route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE[m[1]] });
    foreign.push(u.href); return route.abort();
  });
  await page.addInitScript(({ seed }) => {
    window.__closeCalls = 0; const oc = window.close; window.close = function () { window.__closeCalls++; };
    if (seed && !localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); localStorage.setItem('pz_lang', 'zh'); localStorage.setItem('pz_lang_chosen', '1'); localStorage.setItem('pz_tut', 'done'); }
  }, { seed });
  return { ctx, page, errors, foreign, base };
}
const url = (c, p = '') => ORIGIN + c.base + p;
const gateUp = page => page.locator('#pzc-root').isVisible();
async function agree(page) { await page.check('#pzc-age'); await page.click('#pzc-agree'); await page.waitForSelector('#pzc-root', { state: 'detached' }); }
async function toEntry(page) { await page.waitForSelector('#s-lang.on, #s-entry.on'); if (await page.locator('#s-lang.on').count()) await page.click('#langGo'); await page.waitForSelector('#s-entry.on'); }
const onHome = async page => { await page.waitForSelector('#s-home.on'); return true; };
const ls = (page, k) => page.evaluate(k => localStorage.getItem(k), k);
const fsAll = async page => page.evaluate(() => JSON.parse(localStorage.getItem('__fake_fs') || '{}'));
const consentDocs = async page => Object.entries(await fsAll(page)).filter(([p]) => p.startsWith('consentLogs/')).map(([, d]) => d);
// 现有 App 自己在启动时写的三个界面默认值（音量/语音/关卡，不含个人信息）；同意页本身不写任何 localStorage
const APP_BOOT_KEYS = ['pz_lv', 'pz_voice_reset', 'pz_voice'];
const FIELDS = ['uid', 'consentId', 'policyVersion', 'privacyVersion', 'termsVersion', 'loginMethod', 'deviceType', 'os', 'browser', 'agedOver15', 'lang', 'clientTime', 'createdAt'];
function checkDoc(d, { method, uid, deviceType }) {
  for (const k of FIELDS) assert(k in d, '缺字段 ' + k);
  for (const k of Object.keys(d)) assert(FIELDS.includes(k) || k === 'syncedLate', '多余字段 ' + k);
  assert(d.uid === uid, 'uid=' + d.uid); assert(d.loginMethod === method, 'loginMethod=' + d.loginMethod);
  assert(typeof d.consentId === 'string' && d.consentId.length >= 8, 'consentId');
  for (const k of ['policyVersion', 'privacyVersion', 'termsVersion']) assert(typeof d[k] === 'string' && d[k], k);
  assert(['mobile', 'tablet', 'desktop'].includes(d.deviceType), 'deviceType=' + d.deviceType); if (deviceType) assert(d.deviceType === deviceType, `deviceType ${d.deviceType}≠${deviceType}`);
  assert(['ios', 'android', 'windows', 'macos', 'linux', 'chromeos', 'other'].includes(d.os), 'os=' + d.os);
  assert(['chrome', 'safari', 'firefox', 'edge', 'samsung', 'webview', 'other'].includes(d.browser), 'browser=' + d.browser);
  assert(d.agedOver15 === true, 'agedOver15'); assert(['zh', 'en'].includes(d.lang), 'lang');
  assert(typeof d.clientTime === 'string' && !isNaN(Date.parse(d.clientTime)) && /^\d{4}-\d\d-\d\dT/.test(d.clientTime), 'clientTime ISO');
  assert(d.createdAt && typeof d.createdAt.__ts === 'string', 'createdAt 应为 serverTimestamp');
}

const DEVICES = [
  ['desktop', chromium, { viewport: { width: 1280, height: 860 } }, 'desktop'],
  ['android', chromium, (() => { const x = { ...devices['Pixel 7'] }; return x; })(), 'mobile'],
  ['iphone', chromium, (() => { const x = { ...devices['iPhone 13'] }; delete x.defaultBrowserType; return x; })(), 'mobile'] // 本机没有 WebKit 运行库（缺 libevent 等，无 sudo）：iPhone 用 Chromium + iPhone 13 的 UA/视口/触控模拟
].filter(d => !process.env.ONLY || process.env.ONLY.split(',').includes(d[0]));

for (const [dev, engine, opts, expectType] of DEVICES) {
  cur = dev; let browser;
  try { browser = await (engine === chromium ? chromium.launch({ channel: 'chrome', headless: true }) : engine.launch()); }
  catch (e) { rec('启动浏览器', false, e.message.split('\n')[0]); continue; }
  const T = async (name, fn) => { try { const info = await fn(); rec(name, true, info || ''); } catch (e) { rec(name, false, (e.message || String(e)).split('\n')[0]); } };
  const noErr = (name, c) => T(name + '：无控制台错误/无外部请求', async () => { const bad = c.errors.filter(e => !/Failed to load resource: net::ERR_FAILED/.test(e)); assert(!bad.length, bad.join(' | ').slice(0, 300)); assert(!c.foreign.length, '外部请求: ' + c.foreign.join(', ')); });

  // 1) 首次打开：同意页先出现，App 被挡住
  { const c = await newCtx(browser, opts, { seed: false });
    await T('首次打开显示同意页，App 被挡住', async () => {
      await c.page.goto(url(c)); await c.page.waitForSelector('#pzc-root');
      assert(await c.page.locator('#pzc-title').isVisible(), '标题'); assert(await c.page.evaluate(() => document.documentElement.classList.contains('pzc-lock')), 'pzc-lock');
      assert(!(await c.page.locator('#entryGuest').isVisible()), '游客按钮仍可见'); assert(!(await c.page.locator('#s-lang').isVisible()) , '语言页不应在同意页之前出现');
      const top = await c.page.evaluate(() => { const r = document.querySelector('#s-entry .eBtn,#entryGuest').getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!(e && e.closest('#pzc-root')); }); assert(top, '点击位置被同意页盖住');
      let clicked = true; try { await c.page.click('#entryGuest', { timeout: 1200 }); } catch (e) { clicked = false; } assert(!clicked, '游客按钮居然能点');
      assert(await c.page.evaluate(() => document.getElementById('s-entry').hasAttribute('inert')), 'App 应 inert');
      await c.page.screenshot({ path: join(SHOTS, `${dev}-1-gate.png`) });
      const t = await c.page.locator('#pzc-root').innerText(); for (const w of ['15', '隐私政策摘要', '使用条款摘要', '三条核心承诺']) assert(t.includes(w), '缺内容 ' + w);
      const links = await c.page.locator('a[data-pzc-link]').count(); assert(links === 2, '完整政策链接数=' + links);
      return '同意页内容齐全；App 不可见/不可点/inert'; });
    // 2) 勾选前不能同意
    await T('勾选 15 岁前“同意”不可点，勾选后可点，取消又禁用', async () => {
      const a = c.page.locator('#pzc-agree'); assert(await a.isDisabled(), '初始应禁用');
      await a.click({ force: true }).catch(() => {}); assert(await c.page.locator('#pzc-root').count() === 1, '禁用状态点击不应通过');
      assert(await c.page.locator('#pzc-age').getAttribute('required') !== null, 'required');
      await c.page.check('#pzc-age'); assert(await a.isEnabled(), '勾选后应启用'); await c.page.uncheck('#pzc-age'); assert(await a.isDisabled(), '取消后应禁用'); });
    // 3) 键盘 / 焦点陷阱 / Esc
    await T('键盘：Tab 焦点不会跑出同意页；Esc 不能关闭；空格勾选；回车同意可用', async () => {
      await c.page.evaluate(() => document.activeElement && document.activeElement.blur());
      for (let i = 0; i < 20; i++) { await c.page.keyboard.press('Tab'); const inside = await c.page.evaluate(() => !!document.activeElement.closest('#pzc-root')); assert(inside, `第 ${i + 1} 次 Tab 焦点跑出了同意页`); }
      for (let i = 0; i < 20; i++) { await c.page.keyboard.press('Shift+Tab'); assert(await c.page.evaluate(() => !!document.activeElement.closest('#pzc-root')), 'Shift+Tab 跑出'); }
      await c.page.keyboard.press('Escape'); assert(await gateUp(c.page), 'Esc 关掉了同意页');
      await c.page.focus('#pzc-age'); await c.page.keyboard.press('Space'); assert(await c.page.isChecked('#pzc-age'), '空格未勾选'); assert(await c.page.locator('#pzc-agree').isEnabled(), '勾选后未启用');
      await c.page.uncheck('#pzc-age');
      const a11y = await c.page.evaluate(() => { const d = document.querySelector('.pzc-card'); const l = document.querySelector('label[for=pzc-age]'); return { role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), lab: d.getAttribute('aria-labelledby'), hasLabel: !!l && l.textContent.trim().length > 0, lang: document.getElementById('pzc-root').lang }; });
      assert(a11y.role === 'dialog' && a11y.modal === 'true' && a11y.lab === 'pzc-title' && a11y.hasLabel, JSON.stringify(a11y)); return 'role=dialog aria-modal；复选框有标签'; });
    // 语言切换
    await T('同意页语言切换 中文⇄EN，且不改写 App 的 pz_lang', async () => {
      await c.page.click('.pzc-chip[data-lang=en]'); assert((await c.page.locator('#pzc-title').innerText()).includes('Welcome'), '英文标题'); assert(await c.page.locator('#pzc-agree').innerText() === 'Agree', 'Agree');
      assert(await c.page.locator('#pzc-root').getAttribute('lang') === 'en', 'lang attr');
      assert(await ls(c.page, 'pz_lang') === null, '同意页不应写 pz_lang');
      await c.page.screenshot({ path: join(SHOTS, `${dev}-1b-gate-en.png`) });
      await c.page.click('.pzc-chip[data-lang=zh]'); assert((await c.page.locator('#pzc-title').innerText()).includes('欢迎'), '中文标题'); });
    // 链接
    await T('同意页链接：隐私政策/使用条款可打开，带 lang 参数，且不丢失同意页', async () => {
      await c.page.click('.pzc-chip[data-lang=en]');
      for (const [k, h1] of [['privacy', 'Privacy Policy'], ['terms', 'Terms of Use']]) {
        const [pop] = await Promise.all([c.ctx.waitForEvent('page'), c.page.click(`a[data-pzc-link="${k}"]`)]);
        await pop.waitForLoadState(); assert(pop.url().includes(`/${k}/`) && pop.url().includes('lang=en'), pop.url());
        assert((await pop.locator('h1:visible').innerText()).includes(h1), 'h1'); await pop.close(); }
      assert(await gateUp(c.page), '同意页应仍在'); await c.page.click('.pzc-chip[data-lang=zh]'); });
    await noErr('首次打开阶段', c);
    // 4) 同意（游客）
    await T('游客：同意 → 语言页 → 入口页 → 游客 → 首页；本机同意与游客日志字段齐全', async () => {
      await agree(c.page); assert(!(await gateUp(c.page)), '关闭');
      await toEntry(c.page); await c.page.screenshot({ path: join(SHOTS, `${dev}-2-entry.png`) });
      assert(await c.page.locator('#pzc-entry-links a').count() === 2, '入口页应有两个政策链接');
      await c.page.click('#entryGuest'); await onHome(c.page);
      const a = JSON.parse(await ls(c.page, 'pzc.accepted')); const logs = JSON.parse(await ls(c.page, 'pzc.logs'));
      const pv = await c.page.evaluate(() => PZ_POLICY.POLICY_VERSION);
      assert(a.policyVersion === pv && a.ageOver15 === true && a.deviceType === expectType, JSON.stringify(a));
      assert(logs.length === 1 && logs[0].synced === false, 'logs=' + logs.length);
      const r = logs[0].rec; assert(r.loginMethod === 'guest' && r.uid === null && r.agedOver15 === true && r.policyVersion === pv, JSON.stringify(r));
      assert(r.deviceType === expectType && typeof r.clientTime === 'string' && !isNaN(Date.parse(r.clientTime)), 'device/time');
      assert((await consentDocs(c.page)).length === 0, '游客不应写 Firestore');
      assert(await c.page.evaluate(() => (window.__consentWrites || 0)) === 0, 'consent writes'); return `deviceType=${r.deviceType} os=${r.os} browser=${r.browser}`; });
    await T('游客同意后刷新：不再弹同意页，也不重复记日志', async () => {
      await c.page.reload(); await c.page.waitForSelector('#s-entry.on, #s-home.on'); assert(!(await gateUp(c.page)), '刷新后又弹了'); assert(JSON.parse(await ls(c.page, 'pzc.logs')).length === 1, '重复记日志');
      await c.page.click('#entryGuest').catch(() => {}); await onHome(c.page); assert(JSON.parse(await ls(c.page, 'pzc.logs')).length === 1, '二次进入重复记日志'); });
    await noErr('游客同意之后', c);
    // 5) 版本号变化
    await T('POLICY_VERSION 变化 → 同意页重新弹出（原因提示），旧日志保留', async () => {
      const p2 = await c.ctx.newPage(); await c.ctx.route(/consent\/policy-config\.js/, async route => { const r = await route.fetch(); const b = (await r.text()).replace(/POLICY_VERSION: '[^']*'/, "POLICY_VERSION: '2099-01-01-test'"); route.fulfill({ response: r, body: b }); });
      await p2.goto(url(c)); await p2.waitForSelector('#pzc-root'); assert(/更新/.test(await p2.locator('.pzc-reason').innerText()), '应显示改版原因');
      assert(!(await p2.locator('#entryGuest').isVisible()), 'App 被挡'); await p2.screenshot({ path: join(SHOTS, `${dev}-3-version.png`) });
      await p2.check('#pzc-age'); await p2.click('#pzc-agree'); await p2.waitForSelector('#pzc-root', { state: 'detached' });
      const a = JSON.parse(await ls(p2, 'pzc.accepted')); assert(a.policyVersion === '2099-01-01-test', '应存新版本'); await p2.click('#entryGuest').catch(() => {}); await onHome(p2);
      const logs = JSON.parse(await ls(p2, 'pzc.logs')); assert(logs.length === 2 && logs[0].rec.policyVersion !== '2099-01-01-test' && logs[1].rec.policyVersion === '2099-01-01-test', '旧版本日志应保留: ' + logs.map(l => l.rec.policyVersion)); await p2.close(); });
    await c.ctx.close(); }

  // 6) 不同意
  { const c = await newCtx(browser, opts, { seed: false });
    await T('不同意：尝试 window.close()；显示退出页；App 仍不可访问；本机不留任何数据（仅会话内拒绝标记）', async () => {
      await c.page.goto(url(c)); await c.page.waitForSelector('#pzc-decline'); await c.page.click('#pzc-decline');
      await c.page.waitForSelector('#pzc-exit-msg'); assert(await c.page.evaluate(() => window.__closeCalls) >= 1, '应尝试 window.close()');
      assert((await c.page.locator('#pzc-title').innerText()).includes('不同意'), '退出页标题'); assert(await c.page.locator('#pzc-age').count() === 0 && await c.page.locator('#pzc-agree').count() === 0, '退出页不应有同意按钮');
      assert(!(await c.page.locator('#entryGuest').isVisible()), 'App 可见'); let clicked = true; try { await c.page.click('#entryGuest', { timeout: 1000 }); } catch (e) { clicked = false; } assert(!clicked, 'App 可点');
      const lsKeys = await c.page.evaluate(() => Object.keys(localStorage)); assert(!lsKeys.some(k => /^pzc/.test(k) || (/^pz_/.test(k) && !APP_BOOT_KEYS.includes(k))), 'localStorage 有残留: ' + lsKeys);
      const ssKeys = await c.page.evaluate(() => Object.keys(sessionStorage)); assert(ssKeys.every(k => k === 'pzc.declined'), 'sessionStorage: ' + ssKeys);
      assert((await consentDocs(c.page)).length === 0, '不应写云端'); await c.page.screenshot({ path: join(SHOTS, `${dev}-4-exit.png`) }); return 'sessionStorage 仅 pzc.declined'; });
    await T('不同意后刷新仍是退出页；“重新阅读”回到同意页；之后同意可正常进入', async () => {
      await c.page.reload(); await c.page.waitForSelector('#pzc-exit-msg'); await c.page.click('#pzc-review'); await c.page.waitForSelector('#pzc-age'); assert(await c.page.locator('#pzc-agree').isDisabled(), '重新阅读后同意应重新禁用');
      await agree(c.page); await toEntry(c.page); });
    await noErr('不同意流程', c); await c.ctx.close(); }

  // 7) Google：首次（同一次打开里刚同意过）
  { const c = await newCtx(browser, opts);
    await T('Google 路径：同意页在登录前出现；登录后直接进首页并写云端日志（不再弹第二次）', async () => {
      await c.page.goto(url(c)); await c.page.waitForSelector('#pzc-root'); await agree(c.page); await toEntry(c.page);
      await c.page.click('#authGoogle'); await onHome(c.page); await c.page.waitForTimeout(300);
      const d = await consentDocs(c.page); assert(d.length === 1, 'consentLogs 条数=' + d.length); checkDoc(d[0], { method: 'google', uid: 'u_google_1', deviceType: expectType });
      assert(!(await gateUp(c.page)), '不应再弹'); assert(await c.page.evaluate(() => window.__popupCalls) === 1, 'popup'); return 'createdAt=serverTimestamp，clientTime ISO，uid 正确'; });
    await T('Google 账号已有当前版本记录：刷新后自动进首页，不弹同意页、不重复写', async () => {
      await c.page.evaluate(() => sessionStorage.clear()); await c.page.reload(); await onHome(c.page).catch(async () => { await c.page.waitForSelector('#s-home.on'); });
      assert(!(await gateUp(c.page)), '不应弹'); assert((await consentDocs(c.page)).length === 1, '重复写入'); });
    await T('改版后：Google 账号只有旧版本记录 → 同意页重新弹出 → 同意后写新版本记录', async () => {
      const p2 = await c.ctx.newPage(); await c.ctx.route(/consent\/policy-config\.js/, async route => { const r = await route.fetch(); route.fulfill({ response: r, body: (await r.text()).replace(/POLICY_VERSION: '[^']*'/, "POLICY_VERSION: '2099-02-02-test'") }); });
      await p2.goto(url(c)); await p2.waitForSelector('#pzc-root'); await p2.check('#pzc-age'); await p2.click('#pzc-agree'); await p2.waitForSelector('#s-home.on'); await p2.waitForTimeout(300);
      const d = await consentDocs(p2); assert(d.length === 2 && d.some(x => x.policyVersion === '2099-02-02-test') && d.some(x => x.policyVersion !== '2099-02-02-test'), '应有新旧各一条: ' + d.map(x => x.policyVersion)); await p2.close(); });
    await noErr('Google 首次路径', c); await c.ctx.close(); }

  // 8) Google：设备早先以游客同意过（新的标签会话，不算“刚同意”）→ 登录后账号复核 + 补传游客日志
  { const c = await newCtx(browser, opts);
    await T('游客先同意；之后用 Google 登录（账号无记录）→ 登录后仍先见同意页 → 同意后进首页；游客日志补传(syncedLate)', async () => {
      await c.page.goto(url(c)); await agree(c.page); await toEntry(c.page); await c.page.click('#entryGuest'); await onHome(c.page);
      const p2 = await c.ctx.newPage(); await p2.goto(url(c)); await p2.waitForSelector('#s-entry.on'); assert(!(await gateUp(p2)), '设备已同意，不应先弹');
      await p2.click('#authGoogle'); await p2.waitForSelector('#pzc-root'); // 故意不等待：回归“幽灵点击拦截窗口 650ms 内点复选框”
      assert(/账号/.test(await p2.locator('.pzc-reason').innerText()), '应提示账号未确认'); assert(!(await p2.locator('#s-home').isVisible()), '同意前不应进首页'); await p2.screenshot({ path: join(SHOTS, `${dev}-5-account-gate.png`) });
      await p2.check('#pzc-age'); await p2.click('#pzc-agree'); await p2.waitForSelector('#s-home.on'); await p2.waitForTimeout(500);
      const d = await consentDocs(p2); assert(d.length === 2, '条数=' + d.length);
      const g = d.find(x => x.loginMethod === 'google'), gu = d.find(x => x.loginMethod === 'guest'); assert(g && gu, '应有 google + guest 补传');
      checkDoc(g, { method: 'google', uid: 'u_google_1' }); assert(gu.syncedLate === true && gu.uid === 'u_google_1', '游客补传应带 syncedLate 和账号 uid');
      assert(gu.consentId !== g.consentId, 'consentId 应不同'); await p2.close(); });
    await c.ctx.close(); }

  // 9) 云端不可用：不把人锁在门外（本机已同意），日志排队
  { const c = await newCtx(browser, opts);
    await c.page.addInitScript(() => { window.__failConsent = true; });
    await T('云端查询失败（离线）：本机已同意 → 放行；日志留在本机队列等补传', async () => {
      await c.page.goto(url(c)); await agree(c.page); await toEntry(c.page); await c.page.click('#authGoogle'); await onHome(c.page);
      const logs = JSON.parse(await ls(c.page, 'pzc.logs')); assert(logs.some(l => l.rec.uid === 'u_google_1' && l.synced === false), '应排队: ' + JSON.stringify(logs.map(l => [l.rec.uid, l.synced]))); assert((await consentDocs(c.page)).length === 0, '不应写成功'); });
    await c.ctx.close(); }

  // 10) 分享链接 / ?guest=1 不能绕过
  { const c = await newCtx(browser, opts, { seed: false });
    await T('分享链接 ?share= 不能绕过：首次打开仍先见同意页', async () => {
      await c.page.goto(url(c, '?share=abcdefgh12345678')); await c.page.waitForSelector('#pzc-root'); assert(await c.page.evaluate(() => document.documentElement.classList.contains('pzc-lock')), 'lock');
      await c.page.waitForTimeout(500); assert(await gateUp(c.page), '同意页仍在'); const vis = await c.page.evaluate(() => [...document.querySelectorAll('body > .screen')].some(s => s.classList.contains('on') && getComputedStyle(s).visibility !== 'hidden')); assert(!vis, '分享页内容露出'); });
    await c.ctx.close(); }
  { const c = await newCtx(browser, opts, { seed: false });
    await T('?guest=1 不能绕过：首次打开仍先见同意页，同意后才进首页', async () => {
      await c.page.goto(url(c, '?guest=1')); await c.page.waitForSelector('#pzc-root'); assert(!(await c.page.locator('#s-home').isVisible()), '首页露出'); await agree(c.page); await c.page.waitForSelector('#s-home.on, #s-lang.on', { timeout: 8000 }); });
    await c.ctx.close(); }

  // 11) 政策页：两个基路径，链接 + 语言切换 + 布局 + 打印
  for (const base of ['/', PREFIX + '/']) {
    const c = await newCtx(browser, opts, { base, seed: false });
    await T(`政策页(${base})：隐私/条款页可打开；互链、返回 App 链接都能解析；语言切换；版本号来自 policy-config`, async () => {
      for (const k of ['privacy', 'terms']) {
        const r = await c.page.goto(url(c, k + '/?lang=zh')); assert(r.status() === 200, k + ' status ' + r.status());
        assert((await c.page.locator('h1 .zh').innerText()).length > 1, 'h1'); const ver = await c.page.locator('[data-pz=version]').first().innerText(); assert(ver === (await c.page.evaluate(() => PZ_POLICY.POLICY_VERSION)), '版本号不一致');
        assert((await c.page.locator('[data-pz=effective]').first().innerText()) === (await c.page.evaluate(() => PZ_POLICY.EFFECTIVE_DATE)) && (await c.page.locator('.pp-draft').count()) === 0, '生效日期应为定稿值且无草案提示');
        const other = k === 'privacy' ? 'terms' : 'privacy'; const oh = await c.page.getAttribute('#pp-other', 'href'); assert(oh.startsWith(`../${other}/`) && oh.includes('lang=zh'), 'other href ' + oh);
        const rr = await c.page.request.get(new URL(oh, c.page.url()).href); assert(rr.status() === 200, 'other link status ' + rr.status());
        const bh = await c.page.getAttribute('#pp-back', 'href'); const br = await c.page.request.get(new URL(bh, c.page.url()).href); assert(br.status() === 200 && (await br.text()).includes('Family Photo Puzzle'), 'back to app ' + br.status() + ' ' + new URL(bh, c.page.url()).href);
        assert(new URL(bh, c.page.url()).pathname === c.base, '返回 App 应回到 ' + c.base + ' 实得 ' + new URL(bh, c.page.url()).pathname);
        // 语言切换
        await c.page.click('.pp-lang button[data-lang=en]'); assert(await c.page.locator('h1 .en').isVisible() && !(await c.page.locator('h1 .zh').isVisible()), '英文可见'); assert(c.page.url().includes('lang=en'), 'URL lang');
        assert(await c.page.getAttribute('html', 'lang') === 'en', 'html lang'); assert((await c.page.getAttribute('#pp-other', 'href')).includes('lang=en'), '互链应带 en');
        assert((await c.page.locator('.pp-trans .en').innerText()).includes('Chinese version prevails'), '译文声明'); await c.page.click('.pp-lang button[data-lang=zh]'); assert(await c.page.locator('h1 .zh').isVisible(), '切回中文');
        // 不带斜杠 /privacy → 301 → /privacy/
        const rs = await c.page.request.get(url(c, k), { maxRedirects: 0 }); assert([301, 200].includes(rs.status()), '/' + k + ' status ' + rs.status());
        await c.page.screenshot({ path: join(SHOTS, `${dev}-6-${k}${base === '/' ? '' : '-sub'}.png`), fullPage: true }); }
      return base; });
    if (base === '/') {
      await T('政策页布局：手机/桌面无横向溢出；打印样式隐藏导航', async () => {
        for (const k of ['privacy', 'terms']) { for (const l of ['zh', 'en']) { await c.page.goto(url(c, `${k}/?lang=${l}`)); const o = await c.page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); assert(o.sw <= o.iw + 1, `${k}/${l} 横向溢出 ${o.sw}>${o.iw}`); } }
        await c.page.emulateMedia({ media: 'print' }); assert(!(await c.page.locator('.pp-top').isVisible()), '打印应隐藏导航'); await c.page.emulateMedia({ media: 'screen' }); });
      await T('无 JS 时政策页仍可读（两种语言都显示）', async () => { const c2 = await browser.newContext({ ...opts, javaScriptEnabled: false }); const p = await c2.newPage(); await p.route('**/*', r => new URL(r.request().url()).origin === ORIGIN ? r.continue() : r.abort()); await p.goto(url(c, 'privacy/')); assert((await p.locator('h1').innerText()).includes('隐私政策') && (await p.locator('h1').innerText()).includes('Privacy Policy'), 'noscript'); await c2.close(); });
    }
    await noErr(`政策页(${base})`, c); await c.ctx.close(); }

  // 12) 项目现有流程回归：同意后 App 照常（无错误）
  { const c = await newCtx(browser, opts);
    await T('回归：同意后游客进入首页，App 无控制台错误', async () => { await c.page.goto(url(c)); await agree(c.page); await toEntry(c.page); await c.page.click('#entryGuest'); await onHome(c.page); await c.page.screenshot({ path: join(SHOTS, `${dev}-7-home.png`) }); assert(await c.page.locator('#newBtn').isVisible(), '首页按钮'); });
    await noErr('回归', c); await c.ctx.close(); }
  await browser.close();
}
server.close();
writeFileSync(join(OUT, 'ui-results.json'), JSON.stringify(results, null, 1));
const fails = results.filter(r => !r.pass); console.log(`\nUI: ${results.length - fails.length}/${results.length} passed`); process.exit(fails.length ? 1 : 0);
