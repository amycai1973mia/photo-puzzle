/*
 * consent-core.js —— 同意逻辑核心（没有界面）：设备信息、本机存储、日志记录、云端读写
 *
 * 普通脚本，导出 window.PZConsentCore；Node 里 require() 也能用（规则测试要复用 buildRecord）。
 * 依赖：policy-config.js（window.PZ_POLICY）。
 *
 * 本机存储键（localStorage）：
 *   pzc.accepted  当前设备最近一次同意：{consentId, policyVersion, privacyVersion, termsVersion, acceptedAt, ageOver15, deviceType, os, browser, lang}
 *   pzc.logs      本机同意日志数组（只追加，最多保留 50 条）；每条带 synced 标记
 * sessionStorage：
 *   pzc.fresh     刚在本次标签页里同意过的 consentId（登录后可直接记账号，不用再弹一次）
 *   pzc.declined  “不同意”标记（仅此标签页，用来在刷新后继续显示退出页）
 *   pzc.lang      同意页里手动切的语言（不写 pz_lang，免得跳过 App 自己的“选语言”页）
 */
(function (root) {
  'use strict';
  var P = function () { return root.PZ_POLICY || {}; };
  var K = { accepted: 'pzc.accepted', logs: 'pzc.logs', fresh: 'pzc.fresh', declined: 'pzc.declined', lang: 'pzc.lang' };
  var COLLECTION = 'consentLogs';
  var LOG_MAX = 50;

  // ---------- 存储（localStorage 不可用时退回内存，此时每次打开都会弹同意页）----------
  var mem = { l: {}, s: {} };
  function store(kind) {
    var name = kind === 's' ? 'sessionStorage' : 'localStorage';
    try { var st = root[name]; var t = '__pzc'; st.setItem(t, '1'); st.removeItem(t); return st; }
    catch (e) { return { getItem: function (k) { return mem[kind][k] == null ? null : mem[kind][k]; }, setItem: function (k, v) { mem[kind][k] = String(v); }, removeItem: function (k) { delete mem[kind][k]; } }; }
  }
  function getJSON(st, k, fb) { try { var v = st.getItem(k); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function setJSON(st, k, v) { try { st.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  // ---------- 设备信息：只取粗分类，不取型号/版本/屏幕/语言列表，避免指纹 ----------
  function detectDevice(nav) {
    nav = nav || (root.navigator || {});
    var ua = nav.userAgent || '', plat = nav.platform || '', tp = nav.maxTouchPoints || 0;
    var iphone = /iPhone|iPod/.test(ua);
    var ipad = /iPad/.test(ua) || (plat === 'MacIntel' && tp > 1);
    var android = /Android/.test(ua);
    var tablet = ipad || (android && !/Mobile/.test(ua)) || /Tablet/i.test(ua);
    var mobile = !tablet && (iphone || android || /Mobile/i.test(ua));
    var deviceType = tablet ? 'tablet' : mobile ? 'mobile' : 'desktop';
    var os = (iphone || ipad) ? 'ios' : android ? 'android' : /CrOS/.test(ua) ? 'chromeos' : /Windows/.test(ua) ? 'windows'
      : /Macintosh|Mac OS X/.test(ua) ? 'macos' : /Linux|X11/.test(ua) ? 'linux' : 'other';
    var webview = /; wv\)|FBAN|FBAV|Instagram|MicroMessenger|Line\//.test(ua) || ((iphone || ipad) && !/Safari\//.test(ua));
    var browser = webview ? 'webview' : /Edg(e|A|iOS)?\//.test(ua) ? 'edge' : /SamsungBrowser/.test(ua) ? 'samsung'
      : /Firefox|FxiOS/.test(ua) ? 'firefox' : /Chrome|CriOS/.test(ua) ? 'chrome' : /Safari\//.test(ua) ? 'safari' : 'other';
    return { deviceType: deviceType, os: os, browser: browser };
  }

  // ---------- 语言：和 App 一致（zh / en / fr）；同意页只有 zh / en，fr 暂用 en ----------
  function resolveLang() {
    var s = store('s'), l = store('l'), v = null;
    try { v = s.getItem(K.lang) || l.getItem('pz_lang'); } catch (e) {}
    if (v === 'zh' || v === 'en') return v;
    if (v === 'fr') return 'en';
    var nav = root.navigator || {}, n = String((nav.languages && nav.languages[0]) || nav.language || '').toLowerCase();
    return /^(en|fr)/.test(n) ? 'en' : 'zh';
  }

  // ---------- 版本与同意状态 ----------
  function policyVersion() { return String(P().POLICY_VERSION || ''); }
  function getAccepted() { var a = getJSON(store('l'), K.accepted, null); return a && typeof a === 'object' ? a : null; }
  function isAccepted() { var a = getAccepted(); return !!(a && a.ageOver15 === true && a.policyVersion === policyVersion() && policyVersion() !== ''); }
  function uuid() {
    try { var c = root.crypto; if (c && c.randomUUID) return c.randomUUID(); var b = c.getRandomValues(new Uint8Array(16)); return Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
    catch (e) { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  }
  function saveAcceptance(lang) {
    var d = detectDevice(), c = P();
    var a = { consentId: uuid(), policyVersion: policyVersion(), privacyVersion: String(c.PRIVACY_VERSION || policyVersion()), termsVersion: String(c.TERMS_VERSION || policyVersion()),
      acceptedAt: new Date().toISOString(), ageOver15: true, deviceType: d.deviceType, os: d.os, browser: d.browser, lang: lang === 'en' ? 'en' : 'zh' };
    setJSON(store('l'), K.accepted, a);
    try { store('s').setItem(K.fresh, a.consentId); store('s').removeItem(K.declined); } catch (e) {}
    return a;
  }
  function isFresh() { var a = getAccepted(); try { return !!(a && store('s').getItem(K.fresh) === a.consentId); } catch (e) { return false; } }

  // ---------- 日志记录：字段 = Firestore 规则的白名单（firestore.rules.consent-draft）----------
  var METHODS = ['guest', 'google', 'microsoft', 'apple', 'email'];
  function loginMethodOfUser(user) {
    if (!user) return 'guest';
    var pd = (user.providerData && user.providerData[0] && user.providerData[0].providerId) || user.providerId || '';
    return pd === 'google.com' ? 'google' : pd === 'microsoft.com' ? 'microsoft' : pd === 'apple.com' ? 'apple' : pd === 'password' ? 'email' : 'google';
  }
  // 云端文档（不含 createdAt，写入时由 serverTimestamp() 补）。uid 本机游客记录为 null，上传时再填。
  function buildRecord(opts) {
    var a = opts.accepted || getAccepted() || {};
    var rec = {
      uid: opts.uid || null,
      consentId: a.consentId,
      policyVersion: a.policyVersion,
      privacyVersion: a.privacyVersion,
      termsVersion: a.termsVersion,
      loginMethod: METHODS.indexOf(opts.loginMethod) >= 0 ? opts.loginMethod : 'guest',
      deviceType: a.deviceType, os: a.os, browser: a.browser,
      agedOver15: true,
      lang: a.lang,
      clientTime: a.acceptedAt
    };
    if (opts.syncedLate) rec.syncedLate = true;
    return rec;
  }
  function getLogs() { var l = getJSON(store('l'), K.logs, []); return Array.isArray(l) ? l : []; }
  function appendLocalLog(rec) {
    var l = getLogs();
    l.push({ rec: rec, synced: false, localTime: new Date().toISOString() });
    if (l.length > LOG_MAX) l = l.slice(l.length - LOG_MAX);
    setJSON(store('l'), K.logs, l);
    return l.length - 1;
  }
  function markSynced(match) { var l = getLogs(); l.forEach(function (e) { if (match(e)) e.synced = true; }); setJSON(store('l'), K.logs, l); }
  function hasLocalLog(consentId, method) { return getLogs().some(function (e) { return e.rec && e.rec.consentId === consentId && e.rec.loginMethod === method; }); }

  // ---------- 云端（Firestore）：默认用 App 现有的 firebase/firebase-app.js；测试可用 setBackend 替换 ----------
  var customBackend = null;
  var scriptBase = (function () { try { return document.currentScript && document.currentScript.src ? document.currentScript.src : (root.location && root.location.href); } catch (e) { return ''; } })();
  function setBackend(b) { customBackend = b; }
  function withTimeout(p, ms) { return new Promise(function (ok, no) { var t = setTimeout(function () { no(new Error('timeout')); }, ms); p.then(function (v) { clearTimeout(t); ok(v); }, function (e) { clearTimeout(t); no(e); }); }); }
  var fsBackendP = null;
  function firestoreBackend() {
    if (!fsBackendP) fsBackendP = (async function () {
      var mod = await import(new URL('../firebase/firebase-app.js', scriptBase).href);
      if (!mod.isFirebaseConfigured()) throw new Error('firebase-not-configured');
      var db = await mod.getDb(), f = await mod.getFs();
      return {
        async hasRecord(uid, version) {
          var q = f.query(f.collection(db, COLLECTION), f.where('uid', '==', uid), f.where('policyVersion', '==', version), f.limit(1));
          return !(await f.getDocs(q)).empty;
        },
        async add(rec) { var r = await f.addDoc(f.collection(db, COLLECTION), Object.assign({}, rec, { createdAt: f.serverTimestamp() })); return r.id; }
      };
    })().catch(function (e) { fsBackendP = null; throw e; });
    return fsBackendP;
  }
  function backend() { return customBackend ? Promise.resolve(customBackend) : firestoreBackend(); }

  // 账号是否已有“当前版本”的云端同意记录
  function accountHasConsent(uid) {
    return withTimeout(backend().then(function (b) { return b.hasRecord(uid, policyVersion()); }), P().CLOUD_CHECK_TIMEOUT_MS || 8000);
  }
  // 写一条账号同意日志：先落本机，再传云端；云端失败就留在本机队列（synced=false），下次登录补传
  async function recordForAccount(user, method) {
    var a = getAccepted(); if (!a || !user) return { ok: false };
    var rec = buildRecord({ accepted: a, uid: user.uid, loginMethod: method || loginMethodOfUser(user) });
    appendLocalLog(rec);
    try { var b = await withTimeout(backend(), P().CLOUD_CHECK_TIMEOUT_MS || 8000); var id = await withTimeout(b.add(rec), P().CLOUD_CHECK_TIMEOUT_MS || 8000);
      markSynced(function (e) { return !!e.rec && e.rec.consentId === rec.consentId && e.rec.loginMethod === rec.loginMethod && e.rec.uid === rec.uid; });
      return { ok: true, id: id, rec: rec };
    } catch (e) { return { ok: false, queued: true, error: String(e && e.message || e), rec: rec }; }
  }
  // 游客同意：只存本机（uid=null）。同一次同意只记一条。
  function recordForGuest() {
    var a = getAccepted(); if (!a) return null;
    if (hasLocalLog(a.consentId, 'guest')) return null;
    var rec = buildRecord({ accepted: a, uid: null, loginMethod: 'guest' });
    appendLocalLog(rec); return rec;
  }
  // 登录后补传：①本机队列里以前没传成功的账号记录（同 uid） ②以前游客同意的记录（SYNC_GUEST_LOGS_ON_SIGNIN，syncedLate=true，最多 20 条）
  async function flushPending(user) {
    if (!user) return 0; var n = 0, a = getAccepted(), cur = a && a.consentId;
    var logs = getLogs(), b;
    try { b = await withTimeout(backend(), P().CLOUD_CHECK_TIMEOUT_MS || 8000); } catch (e) { return 0; }
    for (var i = 0; i < logs.length && n < 20; i++) {
      var e = logs[i]; if (e.synced || !e.rec) continue;
      var r = e.rec, send = null;
      if (r.uid === user.uid) send = r;
      else if (r.uid == null && r.loginMethod === 'guest' && r.consentId !== cur && P().SYNC_GUEST_LOGS_ON_SIGNIN !== false) send = Object.assign({}, r, { uid: user.uid, syncedLate: true });
      if (!send) continue;
      try { await withTimeout(b.add(send), P().CLOUD_CHECK_TIMEOUT_MS || 8000); e.synced = true; n++; } catch (err) { break; }
    }
    setJSON(store('l'), K.logs, logs);
    return n;
  }

  var core = {
    K: K, COLLECTION: COLLECTION, METHODS: METHODS,
    detectDevice: detectDevice, resolveLang: resolveLang,
    policyVersion: policyVersion, getAccepted: getAccepted, isAccepted: isAccepted, saveAcceptance: saveAcceptance, isFresh: isFresh,
    loginMethodOfUser: loginMethodOfUser, buildRecord: buildRecord,
    getLogs: getLogs, recordForGuest: recordForGuest, recordForAccount: recordForAccount, accountHasConsent: accountHasConsent, flushPending: flushPending,
    setBackend: setBackend, store: store
  };
  root.PZConsentCore = core;
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
})(typeof window !== 'undefined' ? window : globalThis);
