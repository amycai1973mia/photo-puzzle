// 保真检查：政策网页的中文正文必须与 Notion「法律合规」页第三节(隐私政策)、第四节(使用条款)逐条一致；
// 英文是译文，做结构核对；同意页摘要做关键事实核对；版本/日期静态值与 policy-config.js 一致。
// Notion 副本不放进仓库（仓库是公开的）。路径：环境变量 NOTION_COPY，默认 /workspace/photo-puzzle-consent/source/notion-legal-compliance.md
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url)); const REPO = resolve(HERE, '../..');
const NOTION = process.env.NOTION_COPY || '/workspace/photo-puzzle-consent/source/notion-legal-compliance.md';
if (!existsSync(NOTION)) { console.log('SKIP: 找不到 Notion 副本 ' + NOTION); process.exit(0); }
const results = []; const t = (n, fn) => { try { const i = fn(); results.push([n, true, i || '']); console.log('✅', n, i || ''); } catch (e) { results.push([n, false, e.message]); console.log('❌', n, '—', e.message); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}\n   期望: ${JSON.stringify(b)}\n   实际: ${JSON.stringify(a)}`); };

const norm = s => s.replace(/<\/?b>/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const notion = readFileSync(NOTION, 'utf8');
function section(startRe) { const i = notion.search(startRe); if (i < 0) throw new Error('Notion 副本里找不到 ' + startRe); const rest = notion.slice(i).replace(/^\n/, ''); const m = rest.slice(2).search(/\n## /); const body = m < 0 ? rest : rest.slice(0, m + 2); const lines = body.split('\n'); return { title: norm(lines[0].replace(/^##\s*/, '')), lines: lines.slice(1) }; }
const priv = section(/\n## 三、隐私政策/), terms = section(/\n## 四、使用条款/);
const parts = sec => { const heads = [], items = []; let cur = null; const struct = []; for (const l of sec.lines) { const h = l.match(/^###\s+(.*)/); if (h) { cur = norm(h[1]); struct.push({ h: cur, items: [] }); continue; } const b = l.match(/^-\s+(.*)/); if (b) { if (!struct.length) struct.push({ h: null, items: [] }); struct[struct.length - 1].items.push(norm(b[1])); } } return struct; };
const notionPriv = parts(priv), notionTerms = parts(terms);

const read = p => readFileSync(join(REPO, p), 'utf8');
const lang = (html, l) => [...html.matchAll(new RegExp(`<(span|p) class="${l}" lang="${l === 'zh' ? 'zh-CN' : 'en'}">([\\s\\S]*?)</\\1>`, 'g'))].map(m => m[2]);
function pageStruct(html, l) {
  const main = html.slice(html.indexOf('<h1>'), html.indexOf('<nav class="pp-other"'));
  const h1 = norm(lang(main.slice(0, main.indexOf('</h1>')), l)[0]);
  const secs = [...main.matchAll(/<section class="pp-sec">([\s\S]*?)<\/section>/g)].map(m => m[1]);
  return { h1, secs: secs.map(s => { const h = s.match(/<h2>([\s\S]*?)<\/h2>/); return { h: h ? norm(lang(h[1], l)[0]) : null, items: [...s.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(m => norm(lang(m[1], l)[0])) }; }) };
}
const P = { privacy: read('privacy/index.html'), terms: read('terms/index.html') };

t('Notion 副本解析：隐私政策 5 小节 / 19 条，使用条款 7 条', () => { eq(notionPriv.map(s => s.items.length), [5, 4, 3, 4, 3], '隐私条数'); eq(notionTerms.map(s => s.items.length), [7], '条款条数'); return notionPriv.map(s => s.h).join(' / '); });
t('隐私政策页中文：标题和每个小节标题一致', () => { const p = pageStruct(P.privacy, 'zh'); eq(p.h1, priv.title.replace(/^三、/, ''), '页面标题'); eq(p.secs.map(s => s.h), notionPriv.map(s => s.h), '小节标题'); });
t('隐私政策页中文：全部条目逐字一致（顺序、数量）', () => { const p = pageStruct(P.privacy, 'zh'); eq(p.secs.map(s => s.items), notionPriv.map(s => s.items), '条目'); return p.secs.reduce((n, s) => n + s.items.length, 0) + ' 条逐字一致'; });
t('使用条款页中文：标题和 7 条全部逐字一致', () => { const p = pageStruct(P.terms, 'zh'); eq(p.h1, terms.title.replace(/^四、/, ''), '页面标题'); eq(p.secs.map(s => s.items), notionTerms.map(s => s.items), '条目'); return '7 条逐字一致'; });
t('草案提示与 Notion 状态行一致', () => { const m = notion.match(/状态：[^\n]+/)[0]; for (const k of ['privacy', 'terms']) eq(norm(lang(P[k].match(/<p class="pp-draft"[\s\S]*?<\/p>/)[0], 'zh')[0]), norm(m), k); });
t('英文译文：结构与中文一致（小节数、条数、<b> 强调位置、邮箱、数字）', () => {
  for (const k of ['privacy', 'terms']) { const z = pageStruct(P[k], 'zh'), e = pageStruct(P[k], 'en'); eq(e.secs.map(s => s.items.length), z.secs.map(s => s.items.length), k + ' 条数'); eq(e.secs.map(s => !!s.h), z.secs.map(s => !!s.h), k + ' 小节标题数');
    const lis = h => [...h.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(m => m[1]);
    const zl = lis(P[k]).map(x => lang(x, 'zh')[0]), el = lis(P[k]).map(x => lang(x, 'en')[0]);
    eq(el.map(x => /<b>/.test(x)), zl.map(x => /<b>/.test(x)), k + ' <b> 位置');
    eq(el.map(x => (x.match(/[\w.+-]+@[\w.-]+\.\w+/g) || []).join()), zl.map(x => (x.match(/[\w.+-]+@[\w.-]+\.\w+/g) || []).join()), k + ' 邮箱');
    eq(el.map(x => (x.match(/\b(30|12)\b/g) || []).join()), zl.map(x => (x.match(/\b(30|12)\b/g) || []).join()), k + ' 数字 30/12'); }
  const tr = norm(lang(P.terms.match(/<p class="pp-trans"[\s\S]*?<\/p>/)[0], 'en')[0]); if (!/Chinese version prevails/.test(tr)) throw new Error('缺译文优先声明'); return '英文条数/强调/邮箱/数字与中文一致'; });
t('英文译文关键事实：Canada / BC / HTTPS/TLS / bcrypt / 12 months / 30 days / Supabase / Firestore', () => { const all = lang(P.privacy, 'en').concat(lang(P.terms, 'en')).join(' '); for (const w of ['Canada', 'British Columbia', 'HTTPS/TLS', 'bcrypt', '12 months', '30 days', 'Supabase', 'Firestore', 'as is']) if (!all.includes(w)) throw new Error('英文缺 ' + w); });
t('页面没有 Notion 以外的法律内容：隐私页/条款页条目数与 Notion 相等；页面无额外 <li>/<h2>', () => { eq((P.privacy.match(/<li>/g) || []).length, 19, '隐私 li'); eq((P.terms.match(/<li>/g) || []).length, 7, '条款 li'); eq((P.privacy.match(/<h2>/g) || []).length, 5, '隐私 h2'); eq((P.terms.match(/<h2>/g) || []).length, 0, '条款 h2'); });
t('版本号 / 草案日期 / 发行商：页面静态默认值 = policy-config.js', () => { const C = require('../policy-config.js'); for (const k of ['privacy', 'terms']) { const g = key => P[k].match(new RegExp(`data-pz="${key}"[^>]*>([^<]*)<`))[1]; eq(g('version'), C.POLICY_VERSION, k + ' version'); eq(g('draft'), C.DRAFT_DATE, k + ' draft'); eq(g('publisher'), C.PUBLISHER, k + ' publisher'); } if (C.EFFECTIVE_DATE !== null) throw new Error('EFFECTIVE_DATE 应为 null(待确认)'); if (!/待确认/.test(P.privacy) || !/待确认/.test(P.terms)) throw new Error('生效日期未标待确认'); });
t('同意页摘要关键事实：每个事实都能在 Notion 对应章节找到原文，且同意页有出现', () => {
  const TX = require('../consent-texts.js').zh; const gate = [...TX.privacy, ...TX.terms, ...TX.promises, TX.ageNote].join(' ');
  const src = norm(notion);
  const facts = ['邮箱', '昵称', '密码', '头像照片', '年龄段', '拼图进度', '语言偏好', '崩溃日志', '加拿大', '30 天', 'amycai1973@gmail.com', 'HTTPS/TLS', '12 个月', '卑诗省', 'BC 省法院', '非商业', '批量抓取', '15 岁', '监护人'];
  for (const f of facts) { if (!src.includes(f)) throw new Error('Notion 里没有 ' + f); if (!gate.includes(f)) throw new Error('同意页摘要缺 ' + f); }
  const tr = TX.promises.join(' '); for (const f of ['不出售、不出租', '精确地理位置', '通讯录', '其他 App 列表']) { if (!src.includes(f)) throw new Error('Notion 里没有 ' + f); if (!tr.includes(f)) throw new Error('三条承诺缺 ' + f); } return facts.length + 4 + ' 个事实核对通过'; });
t('同意页英文与中文条数一致', () => { const T = require('../consent-texts.js'); for (const k of ['promises', 'privacy', 'terms']) eq(T.en[k].length, T.zh[k].length, k); eq(Object.keys(T.en).sort(), Object.keys(T.zh).sort(), 'keys'); });
t('页面链接齐全：隐私/条款互链、返回 App、同意页链接路径', () => { for (const [k, o] of [['privacy', 'terms'], ['terms', 'privacy']]) { if (!P[k].includes(`id="pp-other" href="../${o}/"`)) throw new Error(k + ' 缺互链'); if (!P[k].includes('id="pp-back" href="../"')) throw new Error(k + ' 缺返回 App'); if (!P[k].includes('../consent/policy-config.js') || !P[k].includes('../consent/policy-pages.css')) throw new Error(k + ' 缺资源'); } const C = require('../policy-config.js'); for (const p of [C.PRIVACY_PATH, C.TERMS_PATH]) if (!existsSync(join(REPO, p, 'index.html'))) throw new Error('同意页链接目标不存在 ' + p); });

mkdirSync(join(HERE, 'test-results'), { recursive: true }); writeFileSync(join(HERE, 'test-results/fidelity-results.json'), JSON.stringify(results, null, 1));
const f = results.filter(r => !r[1]); console.log(`\nFidelity: ${results.length - f.length}/${results.length} passed`); process.exit(f.length ? 1 : 0);
