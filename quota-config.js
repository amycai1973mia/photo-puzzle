// V1.19-prod / V1.22：保存上限（服务器可配置）。纯逻辑，无 DOM / 无网络。
// 默认值在读不到 Firestore config/limits 或离线时使用；硬上限 200/300 仅当 subscriptionEnforced 或 registeredBlock 为 true 时才拦截注册用户。
(function (root) {
  const DEFAULT_LIMITS = Object.freeze({
    guestLimit: 3,
    freeLimit: 10,
    baseLimit: 200,
    highLimit: 300,
    overHighLimit: null,
    guestBlock: true,
    registeredBlock: false,
    subscriptionEnforced: false,
    currency: 'CAD',
    basePriceMonthly: 0.99,
    highPriceMonthly: null,
    overHighPriceMonthly: 3.99
  });
  const CACHE_KEY = 'pz_limits_cfg';

  const num = (v, fb) => {
    if (v == null || v === '') return fb;
    const n = typeof v === 'number' ? v : parseFloat(v);
    return Number.isFinite(n) ? n : fb;
  };
  const intOr = (v, fb, min, max) => {
    const n = num(v, fb);
    if (n == null || !Number.isFinite(n)) return fb;
    const i = Math.round(n);
    if (min != null && i < min) return min;
    if (max != null && i > max) return max;
    return i;
  };
  const bool = (v, fb) => (typeof v === 'boolean' ? v : v == null || v === '' ? fb : v === true || v === 'true' || v === 1 || v === '1');
  const priceOrNull = v => {
    if (v == null || v === '' || v === 'TBD' || v === 'tbd') return null;
    const n = num(v, NaN);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  function normalizeLimits(raw) {
    const d = DEFAULT_LIMITS, s = raw && typeof raw === 'object' ? raw : {};
    return {
      guestLimit: intOr(s.guestLimit, d.guestLimit, 1, 50),
      freeLimit: intOr(s.freeLimit, d.freeLimit, 1, 500),
      baseLimit: intOr(s.baseLimit, d.baseLimit, 1, 2000),
      highLimit: intOr(s.highLimit, d.highLimit, 1, 5000),
      overHighLimit: s.overHighLimit == null || s.overHighLimit === '' ? null : intOr(s.overHighLimit, null, 1, 20000),
      guestBlock: bool(s.guestBlock, d.guestBlock),
      registeredBlock: bool(s.registeredBlock, d.registeredBlock),
      subscriptionEnforced: bool(s.subscriptionEnforced, d.subscriptionEnforced),
      currency: typeof s.currency === 'string' && s.currency.trim() ? s.currency.trim().toUpperCase().slice(0, 8) : d.currency,
      basePriceMonthly: priceOrNull(s.basePriceMonthly != null ? s.basePriceMonthly : d.basePriceMonthly),
      highPriceMonthly: priceOrNull(s.highPriceMonthly != null ? s.highPriceMonthly : d.highPriceMonthly),
      overHighPriceMonthly: priceOrNull(s.overHighPriceMonthly != null ? s.overHighPriceMonthly : d.overHighPriceMonthly),
      source: s.source || 'defaults',
      updatedAt: num(s.updatedAt, 0) || 0
    };
  }

  function readCachedLimits() {
    try {
      if (typeof localStorage === 'undefined') return null;
      const t = localStorage.getItem(CACHE_KEY);
      if (!t) return null;
      const o = JSON.parse(t);
      if (!o || typeof o !== 'object') return null;
      const c = normalizeLimits(o);
      c.source = 'cache';
      return c;
    } catch (e) { return null; }
  }
  function writeCachedLimits(cfg) {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ...cfg, cachedAt: Date.now() }));
    } catch (e) {}
  }
  function clearCachedLimits() {
    try { if (typeof localStorage !== 'undefined') localStorage.removeItem(CACHE_KEY); } catch (e) {}
    current = null;
  }

  let current = null;
  function activeLimits() {
    if (typeof root !== 'undefined' && root.__limitsOverride) return normalizeLimits(Object.assign({ source: 'override' }, root.__limitsOverride));
    if (current) return current;
    const cached = readCachedLimits();
    if (cached) { current = cached; return current; }
    return normalizeLimits({ source: 'defaults' });
  }
  function applyLimits(raw, opts) {
    const o = opts || {};
    const persist = o.persist !== false;
    current = normalizeLimits(raw);
    if (!current.source) current.source = o.source || 'local';
    if (persist) writeCachedLimits(current);
    try {
      root.pzLimits = current;
      if (typeof root.dispatchEvent === 'function') root.dispatchEvent(new Event('pz-limits'));
    } catch (e) {}
    return current;
  }

  // plan: 'guest' | 'free' | 'base' | 'high' | 'over'
  function capForPlan(plan, cfg) {
    const c = cfg || activeLimits();
    if (plan === 'guest') return c.guestLimit;
    if (plan === 'high') return c.highLimit;
    if (plan === 'over') return c.overHighLimit == null ? Infinity : c.overHighLimit;
    if (plan === 'base' || plan === 'paid' || plan === 'family') return c.baseLimit;
    return c.freeLimit;
  }
  function enforceRegistered(cfg) {
    const c = cfg || activeLimits();
    return !!(c.registeredBlock || c.subscriptionEnforced);
  }
  function quotaAction({ count, signedIn, plan, config } = {}) {
    const cfg = normalizeLimits(config || activeLimits());
    const n = Math.max(0, count | 0);
    if (!signedIn || plan === 'guest') {
      const limit = cfg.guestLimit;
      const blocked = !!cfg.guestBlock && n >= limit;
      return { kind: blocked ? 'block-guest' : 'ok', count: n, limit, cap: limit, blocked, warn: false, plan: 'guest', cfg };
    }
    const p = plan === 'paid' || plan === 'family' ? 'base' : (plan || 'free');
    const cap = capForPlan(p, cfg);
    if (enforceRegistered(cfg) && Number.isFinite(cap) && n >= cap) {
      return { kind: 'block-registered', count: n, limit: cap, cap, blocked: true, warn: false, plan: p, cfg };
    }
    if (p === 'free' && n >= cfg.freeLimit) {
      return { kind: 'warn-free', count: n, limit: cfg.freeLimit, cap, blocked: false, warn: true, plan: p, cfg };
    }
    return { kind: 'ok', count: n, limit: p === 'free' ? cfg.freeLimit : cap, cap, blocked: false, warn: false, plan: p, cfg };
  }

  function formatPrice(amount, currency, lang) {
    if (amount == null || !Number.isFinite(Number(amount))) return '';
    const n = Number(amount);
    const cur = (currency || 'CAD').toUpperCase();
    const s = n % 1 === 0 ? String(n) : n.toFixed(2);
    if (lang === 'en') return cur + ' $' + s + '/month';
    if (lang === 'fr') return s + ' $ ' + cur + ' / mois';
    if (cur === 'CAD') return s + ' 加币/月';
    return s + ' ' + cur + '/月';
  }

  const api = {
    DEFAULT_LIMITS, CACHE_KEY, normalizeLimits, readCachedLimits, writeCachedLimits,
    clearCachedLimits, activeLimits, applyLimits, capForPlan, enforceRegistered,
    quotaAction, formatPrice
  };
  root.QuotaConfig = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
