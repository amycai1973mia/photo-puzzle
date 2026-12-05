/*
 * policy-pages.js —— 政策网页的语言切换 + 版本信息（读 policy-config.js）
 * 初始语言：?lang=zh|en → 同源 localStorage 的 App 语言（pz_lang，fr 当 en）→ 浏览器语言。
 * 切换语言只改 URL 的 ?lang= 和 <html data-lang>，不写任何存储。
 */
(function () {
  'use strict';
  var d = document, h = d.documentElement, P = window.PZ_POLICY || {};
  function initial() {
    var q = new URLSearchParams(location.search).get('lang');
    if (q === 'zh' || q === 'en') return q;
    try { var v = localStorage.getItem('pz_lang'); if (v === 'zh') return 'zh'; if (v === 'en' || v === 'fr') return 'en'; } catch (e) {}
    var n = String((navigator.languages && navigator.languages[0]) || navigator.language || '').toLowerCase();
    return /^(en|fr)/.test(n) ? 'en' : 'zh';
  }
  function apply(l, push) {
    h.setAttribute('data-lang', l); h.setAttribute('lang', l === 'en' ? 'en' : 'zh-CN');
    d.querySelectorAll('.pp-lang button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.lang === l ? 'true' : 'false'); });
    ['pp-other', 'pp-back'].forEach(function (id) { var a = d.getElementById(id); if (!a) return; var u = a.getAttribute('data-base') || a.getAttribute('href'); a.setAttribute('data-base', u); a.setAttribute('href', id === 'pp-back' ? u : u + '?lang=' + l); });
    try { var u = new URL(location.href); u.searchParams.set('lang', l); history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (e) {}
    var t = d.querySelector('h1'); d.title = 'Family Photo Puzzle — ' + (t ? (t.querySelector('.' + l) || t).textContent : '');
  }
  function fill() {
    var set = function (k, v) { d.querySelectorAll('[data-pz="' + k + '"]').forEach(function (e) { e.textContent = v; }); };
    if (P.POLICY_VERSION) set('version', P.POLICY_VERSION);
    if (P.DRAFT_DATE) set('draft', P.DRAFT_DATE);
    if (P.PUBLISHER) set('publisher', P.PUBLISHER);
    if (P.EFFECTIVE_DATE) { d.querySelectorAll('[data-pz="effective"]').forEach(function (e) { e.textContent = P.EFFECTIVE_DATE; e.classList.remove('pp-tbc'); }); }
    if (P.IS_DRAFT === false) d.querySelectorAll('[data-pp-draft]').forEach(function (e) { e.hidden = true; });
  }
  d.querySelectorAll('.pp-lang button').forEach(function (b) { b.addEventListener('click', function () { apply(b.dataset.lang, true); }); });
  fill(); apply(initial());
})();
