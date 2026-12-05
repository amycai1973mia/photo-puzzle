/*
 * consent-gate.js —— 首次打开 / 政策改版 / 账号未确认 时的“同意页”（界面 + 入口守卫）
 *
 * 接入只需两处（详见 consent/README.md）：
 *   1) index.html <body> 最前面按顺序加载 policy-config.js、consent-texts.js、consent-core.js、consent-gate.js；
 *      <head> 里加 consent-gate.css。脚本一加载，如果当前设备没有“当前版本”的同意，就立刻盖住整个 App。
 *   2) index.html 的 enterHome() 第一行加：  if (window.PZConsent && !PZConsent.guard(enterHome)) return;
 *      所有入口（游客、Google 登录、?guest=1、分享链接、刷新恢复）最终都经过 enterHome()，所以只需要守这一个门。
 *
 * 行为：
 *   - 同意页没有关闭按钮、Esc 不能关、背后的 App 被隐藏且不可聚焦；“同意”要先勾年龄确认才能点。
 *   - 不同意：尝试 window.close()（只有脚本自己打开的窗口才能关）；关不掉就显示“退出页”，不提供进入 App 的方式。
 *     不写任何 localStorage，只在 sessionStorage 留一个“已拒绝”标记（刷新后仍显示退出页）。原生壳可设置 PZConsent.config.onDecline。
 *   - 同意：本机保存 accepted；游客入口再写一条本机游客日志；登录账号写一条日志到本机并上传 Firestore consentLogs。
 */
(function (root) {
  'use strict';
  var doc = root.document, C = root.PZConsentCore, POL = root.PZ_POLICY || {}, TXT = root.PZ_CONSENT_TEXTS || {};
  if (!doc || !C) return;

  var cfg = { onDecline: null, onAccept: null };         // 供 App / 原生壳挂钩
  var state = { open: false, reason: null, thens: [], lang: 'zh', verifying: {}, verified: {}, rootEl: null, lastFocus: null };
  var $ = function (t, a, kids) { var e = doc.createElement(t); if (a) for (var k in a) { if (k === 'text') e.textContent = a[k]; else if (k === 'class') e.className = a[k]; else e.setAttribute(k, a[k]); } (kids || []).forEach(function (c) { e.appendChild(c); }); return e; };
  var tx = function () { return TXT[state.lang] || TXT.zh; };

  var mo = null;
  function lockOne(el, on) {
    if (el === state.rootEl || el.nodeType !== 1) return;
    if (on) { if (!el.hasAttribute('data-pzc-inert')) { el.setAttribute('data-pzc-inert', el.hasAttribute('inert') ? 'had' : ''); } el.setAttribute('inert', ''); el.setAttribute('aria-hidden', 'true'); }
    else if (el.hasAttribute('data-pzc-inert')) { if (el.getAttribute('data-pzc-inert') !== 'had') el.removeAttribute('inert'); el.removeAttribute('data-pzc-inert'); el.removeAttribute('aria-hidden'); }
  }
  function lock(on) {
    var h = doc.documentElement; h.classList.toggle('pzc-lock', !!on);
    // App 的后续 DOM（脚本跑在 body 最前面，页面其余部分还没解析完；或 App 动态追加的节点）也要 inert
    if (on && !mo && root.MutationObserver && doc.body) { mo = new MutationObserver(function (ms) { ms.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, function (n) { lockOne(n, true); }); }); }); mo.observe(doc.body, { childList: true }); }
    if (!on && mo) { mo.disconnect(); mo = null; }
    Array.prototype.forEach.call(doc.body ? doc.body.children : [], function (el) { lockOne(el, on); });
  }
  function relLink(path) { return path + (path.indexOf('?') < 0 ? '?' : '&') + 'lang=' + state.lang; }

  // ---------- 渲染 ----------
  function render() {
    var t = tx(), reasonTxt = state.reason === 'account' ? t.reasonAccount : state.reason === 'version' ? t.reasonVersion : '';
    var rootEl = state.rootEl;
    rootEl.setAttribute('lang', state.lang === 'en' ? 'en' : 'zh-CN');
    rootEl.textContent = '';
    if (isDeclined()) { renderExit(rootEl, t); return; }

    var langBar = $('div', { class: 'pzc-lang', role: 'group', 'aria-label': 'Language / 语言' }, ['zh', 'en'].map(function (l) {
      var b = $('button', { type: 'button', class: 'pzc-chip', 'data-lang': l, 'aria-pressed': state.lang === l ? 'true' : 'false', text: TXT[l].langName });
      return b;
    }));
    var head = $('div', { class: 'pzc-head' }, [
      $('div', { class: 'pzc-brand' }, [$('img', { src: 'icon.svg', alt: '', width: '40', height: '40' }), $('span', { text: 'Family Photo Puzzle' })]), langBar]);

    var list = function (arr) { return $('ul', { class: 'pzc-list' }, arr.map(function (s) { return $('li', { text: s }); })); };
    var linkA = function (href, label) { return $('a', { href: relLink(href), target: '_blank', rel: 'noopener', class: 'pzc-link', 'data-pzc-link': href.replace(/\/$/, '') }, [doc.createTextNode(label), $('span', { class: 'pzc-sr', text: ' ' + t.newTab })]); };
    var body = $('div', { class: 'pzc-body', tabindex: '0', role: 'region', 'aria-labelledby': 'pzc-title' }, [
      $('h1', { id: 'pzc-title', tabindex: '-1', text: t.title }),
      $('p', { class: 'pzc-intro', text: t.intro }),
      reasonTxt ? $('p', { class: 'pzc-reason', role: 'status', text: reasonTxt }) : doc.createComment(''),
      POL.IS_DRAFT ? $('p', { class: 'pzc-draft', text: t.draft }) : doc.createComment(''),
      $('section', { class: 'pzc-sec' }, [$('h2', { text: t.promisesTitle }), list(t.promises)]),
      $('section', { class: 'pzc-sec' }, [$('h2', { text: t.privacyTitle }), list(t.privacy), $('p', {}, [linkA(POL.PRIVACY_PATH || 'privacy/', t.fullPrivacy)])]),
      $('section', { class: 'pzc-sec' }, [$('h2', { text: t.termsTitle }), list(t.terms), $('p', {}, [linkA(POL.TERMS_PATH || 'terms/', t.fullTerms)])]),
      $('p', { class: 'pzc-lognote', text: t.logNote }),
      $('div', { class: 'pzc-ver', text: (POL.POLICY_VERSION ? 'v ' + POL.POLICY_VERSION : '') + (POL.PUBLISHER ? ' · ' + POL.PUBLISHER : '') })
    ]);

    var age = $('input', { type: 'checkbox', id: 'pzc-age', 'aria-describedby': 'pzc-agenote pzc-hint', required: 'required' });
    var agree = $('button', { type: 'button', class: 'pzc-btn pzc-agree', id: 'pzc-agree', text: t.agree, disabled: 'disabled', 'aria-describedby': 'pzc-hint' });
    var decline = $('button', { type: 'button', class: 'pzc-btn pzc-decline', id: 'pzc-decline', text: t.decline });
    var hint = $('p', { id: 'pzc-hint', class: 'pzc-hint', role: 'status', text: t.agreeHint });
    age.addEventListener('change', function () { var on = age.checked; if (on) agree.removeAttribute('disabled'); else agree.setAttribute('disabled', 'disabled'); hint.style.visibility = on ? 'hidden' : 'visible'; });
    var foot = $('div', { class: 'pzc-foot' }, [
      $('label', { class: 'pzc-age', for: 'pzc-age' }, [age, $('span', { text: t.ageLabel })]),
      $('p', { id: 'pzc-agenote', class: 'pzc-agenote', text: t.ageNote }),
      hint,
      $('div', { class: 'pzc-actions' }, [decline, agree])
    ]);
    var card = $('div', { class: 'pzc-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pzc-title' }, [head, body, foot]);
    rootEl.appendChild(card);
  }
  function renderExit(rootEl, t) {
    var review = $('button', { type: 'button', class: 'pzc-btn pzc-agree', id: 'pzc-review', text: t.exitReview });
    rootEl.appendChild($('div', { class: 'pzc-card pzc-exit', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pzc-title' }, [
      $('div', { class: 'pzc-head' }, [$('div', { class: 'pzc-brand' }, [$('img', { src: 'icon.svg', alt: '', width: '40', height: '40' }), $('span', { text: 'Family Photo Puzzle' })])]),
      $('div', { class: 'pzc-body pzc-exitbody' }, [$('h1', { id: 'pzc-title', tabindex: '-1', text: t.exitTitle }), $('p', { id: 'pzc-exit-msg', text: t.exitBody })]),
      $('div', { class: 'pzc-foot' }, [$('div', { class: 'pzc-actions' }, [review])])
    ]));
    var h = rootEl.querySelector('#pzc-title'); if (h) setTimeout(function () { h.focus(); }, 0);
  }
  function isDeclined() { try { return C.store('s').getItem(C.K.declined) === '1'; } catch (e) { return false; } }

  // ---------- 焦点陷阱 ----------
  function focusables() {
    return Array.prototype.filter.call(state.rootEl.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])'), function (e) { return e.offsetParent !== null || e === doc.activeElement; });
  }
  function onKey(ev) {
    if (!state.open) return;
    if (ev.key === 'Escape') { ev.preventDefault(); return; }           // 不能用 Esc 绕过同意页
    if (ev.key !== 'Tab') return;
    var f = focusables(); if (!f.length) { ev.preventDefault(); return; }
    var first = f[0], last = f[f.length - 1], a = doc.activeElement, inside = state.rootEl.contains(a);
    if (ev.shiftKey && (a === first || !inside)) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && (a === last || !inside)) { ev.preventDefault(); first.focus(); }
  }
  function onFocusIn(ev) { if (state.open && !state.rootEl.contains(ev.target)) { var h = state.rootEl.querySelector('#pzc-title') || state.rootEl; h.focus(); } }

  // ---------- 点击（事件委托）----------
  // 现有 App 在 window 上有一个捕获阶段的“幽灵点击”拦截器：任何 App 点按之后 650ms 内的 click 都会被 preventDefault+stopPropagation。
  // 同意页的按钮/复选框如果恰好在这个窗口内被点，就会“点不动”。所以同意页自己在 window 捕获阶段（脚本比 App 先加载，监听器更早执行）
  // 接管 #pzc-root 内的 click，并 stopImmediatePropagation，App 的拦截器就看不到这些点击。
  root.addEventListener('click', function (ev) {
    var r = state.rootEl; if (!state.open || !r || !r.contains(ev.target)) return;
    ev.stopImmediatePropagation();
    var b = ev.target.closest && ev.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-lang')) { try { C.store('s').setItem(C.K.lang, b.getAttribute('data-lang')); } catch (e) {} state.lang = b.getAttribute('data-lang'); render(); var h = r.querySelector('#pzc-title'); if (h) h.focus(); }
    else if (b.id === 'pzc-agree') { var cb = r.querySelector('#pzc-age'); if (cb && cb.checked && !b.disabled) onAgree(); }
    else if (b.id === 'pzc-decline') onDecline();
    else if (b.id === 'pzc-review') { try { C.store('s').removeItem(C.K.declined); } catch (e) {} render(); var h2 = r.querySelector('#pzc-title'); if (h2) h2.focus(); }
  }, true);

  // ---------- 动作 ----------
  function onAgree() {
    var a = C.saveAcceptance(state.lang);
    var thens = state.thens.slice(), reason = state.reason, p = Promise.resolve();
    close();
    if (typeof cfg.onAccept === 'function') { try { cfg.onAccept(a); } catch (e) {} }
    if (reason === 'account') {                                            // 账号复核：同意后立刻记到这个账号
      var u = root.pzCloud && root.pzCloud.user;
      if (u) p = C.recordForAccount(u).then(function () { state.verified[u.uid] = C.policyVersion(); C.flushPending(u); });
    }
    p.then(function () { thens.forEach(function (fn) { try { fn(); } catch (e) { console.warn('consent then', e); } }); });
  }
  function onDecline() {
    try { C.store('s').setItem(C.K.declined, '1'); } catch (e) {}
    if (typeof cfg.onDecline === 'function') { try { cfg.onDecline(); } catch (e) {} }
    try { var cap = root.Capacitor && root.Capacitor.Plugins && root.Capacitor.Plugins.App; if (cap && cap.exitApp) cap.exitApp(); } catch (e) {}
    try { if (root.navigator && root.navigator.app && root.navigator.app.exitApp) root.navigator.app.exitApp(); } catch (e) {}
    try { root.close(); } catch (e) {}                                      // 浏览器通常不允许关用户自己打开的标签页
    render();                                                               // 关不掉就显示退出页
  }

  // ---------- 打开 / 关闭 ----------
  function ensureRoot() {
    if (state.rootEl && doc.body.contains(state.rootEl)) return;
    state.rootEl = $('div', { id: 'pzc-root', class: 'pzc-root' });
    doc.body.appendChild(state.rootEl);
  }
  function show(opts) {
    opts = opts || {};
    if (opts.then) state.thens.push(opts.then);
    if (state.open) return;
    if (!doc.body) { doc.addEventListener('DOMContentLoaded', function () { show(opts); }, { once: true }); return; }
    state.reason = opts.reason || 'first'; state.lang = C.resolveLang(); state.open = true;
    try { state.lastFocus = doc.activeElement; } catch (e) {}
    ensureRoot(); lock(true); render();
    doc.addEventListener('keydown', onKey, true); doc.addEventListener('focusin', onFocusIn, true);
    var h = state.rootEl.querySelector('#pzc-title'); if (h) setTimeout(function () { h.focus(); }, 0);
  }
  function close() {
    state.open = false; state.thens = []; state.reason = null;
    doc.removeEventListener('keydown', onKey, true); doc.removeEventListener('focusin', onFocusIn, true);
    if (state.rootEl && state.rootEl.parentNode) state.rootEl.parentNode.removeChild(state.rootEl);
    state.rootEl = null; lock(false);
    try { if (state.lastFocus && state.lastFocus.focus) state.lastFocus.focus(); } catch (e) {}
  }

  // ---------- 入口守卫：enterHome() 第一行调用 ----------
  // 返回 true = 可以进首页（同步放行）；返回 false = 暂时不能进，已在后台确认/弹同意页，通过后会自动再调用 next()。
  function guard(next) {
    if (!C.isAccepted()) { show({ reason: C.getAccepted() ? 'version' : 'first', then: next }); return false; }
    var user = root.pzCloud && root.pzCloud.user;
    if (!user) { C.recordForGuest(); return true; }                           // 游客：本机日志
    var v = C.policyVersion();
    if (state.verified[user.uid] === v) return true;
    if (state.verifying[user.uid]) { state.verifying[user.uid].push(next); return false; }
    state.verifying[user.uid] = [next];
    verifyAccount(user).then(function (res) {
      var nexts = state.verifying[user.uid] || []; delete state.verifying[user.uid];
      if (res === 'ok') { state.verified[user.uid] = v; nexts.forEach(function (fn) { try { fn(); } catch (e) {} }); }
      else { nexts.forEach(function (fn) { state.thens.push(fn); }); show({ reason: 'account' }); }
    });
    return false;
  }
  async function verifyAccount(user) {
    var has;
    try { has = await C.accountHasConsent(user.uid); }
    catch (e) {                                                              // 查不了云端（离线/超时）：本机已同意当前版本 → 放行，日志排队补传
      console.warn('[consent] cloud check failed, using device consent', e && e.message);
      C.recordForAccount(user); return 'ok';
    }
    if (has) { C.flushPending(user); return 'ok'; }
    if (C.isFresh()) { await C.recordForAccount(user); C.flushPending(user); return 'ok'; }   // 刚在本次打开时同意过：直接记到账号，不再弹第二次
    return 'ask';
  }

  // ---------- 入口页的两个小链接（隐私政策 / 使用条款），App 其他地方也可以放 ----------
  function paintLinks() {
    var box = doc.getElementById('pzc-entry-links'); if (!box) return;
    var l = C.resolveLang(); box.textContent = '';
    box.appendChild($('a', { href: (POL.PRIVACY_PATH || 'privacy/') + '?lang=' + l, target: '_blank', rel: 'noopener', text: l === 'en' ? 'Privacy Policy' : '隐私政策' }));
    box.appendChild(doc.createTextNode(' · '));
    box.appendChild($('a', { href: (POL.TERMS_PATH || 'terms/') + '?lang=' + l, target: '_blank', rel: 'noopener', text: l === 'en' ? 'Terms of Use' : '使用条款' }));
  }
  root.addEventListener('pz-lang', function () { setTimeout(paintLinks, 0); });
  doc.addEventListener('DOMContentLoaded', paintLinks);

  var api = { guard: guard, show: show, config: cfg, paintLinks: paintLinks, needsGate: function () { return !C.isAccepted(); }, version: C.policyVersion };
  root.PZConsent = api;

  // ---------- 启动：设备没有当前版本的同意 → 立刻盖住 App（在 App 脚本执行之前）----------
  if (!C.isAccepted()) {
    doc.documentElement.classList.add('pzc-lock');                           // 先用 CSS 隐藏，防止闪出 App
    show({ reason: C.getAccepted() ? 'version' : 'first' });
  }
})(typeof window !== 'undefined' ? window : globalThis);
