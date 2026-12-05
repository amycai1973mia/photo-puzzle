// consentLogs Firestore 规则测试 —— 只连本机模拟器（project demo-consent-test），不碰线上。
// 运行：bash run-rules.sh（会用 firebase emulators:exec 起模拟器，规则文件 = firebase/firestore.rules.consent-draft）
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { collection, doc, addDoc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, query, where, limit, serverTimestamp, Timestamp } from 'firebase/firestore';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));

// 复用客户端真实的“组装日志”代码，保证 App 实际写出的字段能通过规则
globalThis.PZ_POLICY = require('../policy-config.js');
const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const core = require('../consent-core.js');
core.saveAcceptance('zh');
const mk = (uid, method = 'google', extra = {}) => ({ ...core.buildRecord({ uid, loginMethod: method }), ...extra });

const rules = readFileSync(join(HERE, '../../firebase/firestore.rules.consent-draft'), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'demo-consent-test', firestore: { rules, host: process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1', port: +(process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8080) } });
const alice = env.authenticatedContext('alice', { email: 'alice@example.com' }).firestore();
const bob = env.authenticatedContext('bob', { email: 'bob@example.com' }).firestore();
const admin = env.authenticatedContext('adminUid', { email: 'amycai1973@gmail.com', email_verified: true }).firestore();
const anon = env.unauthenticatedContext().firestore();
const col = d => collection(d, 'consentLogs');
const results = []; const t = async (name, fn) => { try { await fn(); results.push([name, true]); console.log('PASS', name); } catch (e) { results.push([name, false, e.message]); console.log('FAIL', name, e.message.split('\n')[0]); } };
const ok = (d, data) => assertSucceeds(addDoc(col(d), { ...data, createdAt: serverTimestamp() }));
const OMIT = Symbol('omit');
const bad = (d, data, ts = serverTimestamp()) => assertFails(addDoc(col(d), ts === OMIT ? { ...data } : { ...data, createdAt: ts }));
const rec = mk('alice');

await t('本人创建合法记录（google）→ 允许', () => ok(alice, rec));
await t('本人创建合法记录（email/apple/microsoft 方式）→ 允许', async () => { for (const m of ['email', 'apple', 'microsoft']) await ok(alice, mk('alice', m)); });
await t('本人补传游客记录（loginMethod=guest, syncedLate=true）→ 允许', () => ok(alice, mk('alice', 'guest', { syncedLate: true })));
await t('客户端真实组装的记录字段 = 规则白名单（无多余/缺失）', async () => { const r = mk('alice'); assertKeys(Object.keys(r).concat('createdAt'), ['uid','consentId','policyVersion','privacyVersion','termsVersion','loginMethod','deviceType','os','browser','agedOver15','lang','clientTime','createdAt']); });
function assertKeys(a, b) { const x = [...a].sort().join(), y = [...b].sort().join(); if (x !== y) throw new Error(`keys ${x} ≠ ${y}`); }
await t('别人的 uid：bob 不能以 alice 的 uid 写入 → 拒绝', () => bad(bob, rec));
await t('bob 写自己的 uid → 允许（对照）', () => ok(bob, mk('bob')));
await t('未登录写入 → 拒绝', () => bad(anon, rec));
await t('未登录读取 → 拒绝', () => assertFails(getDocs(query(col(anon), where('uid', '==', 'alice')))));
await t('多余字段 email → 拒绝', () => bad(alice, { ...rec, email: 'a@b.c' }));
await t('多余字段 userAgent（指纹类）→ 拒绝', () => bad(alice, { ...rec, userAgent: 'Mozilla/5.0' }));
for (const k of ['uid', 'consentId', 'policyVersion', 'privacyVersion', 'termsVersion', 'loginMethod', 'deviceType', 'os', 'browser', 'agedOver15', 'lang', 'clientTime']) {
  await t(`缺字段 ${k} → 拒绝`, () => { const r = { ...rec }; delete r[k]; return bad(alice, r); });
}
await t('缺 createdAt → 拒绝', () => bad(alice, rec, OMIT));
await t('createdAt 用客户端时间（不是服务器时间）→ 拒绝', () => bad(alice, rec, Timestamp.fromMillis(Date.now() - 86400000)));
await t('createdAt 是数字 → 拒绝', () => bad(alice, rec, Date.now()));
await t('agedOver15=false → 拒绝', () => bad(alice, { ...rec, agedOver15: false }));
await t('agedOver15="true"（字符串）→ 拒绝', () => bad(alice, { ...rec, agedOver15: 'true' }));
await t('loginMethod 不在枚举（facebook）→ 拒绝', () => bad(alice, { ...rec, loginMethod: 'facebook' }));
await t('deviceType 不在枚举（phone）→ 拒绝', () => bad(alice, { ...rec, deviceType: 'phone' }));
await t('os 含版本号（Android 14）→ 拒绝', () => bad(alice, { ...rec, os: 'Android 14' }));
await t('browser 不在枚举 → 拒绝', () => bad(alice, { ...rec, browser: 'Chrome 120.0.1' }));
await t('lang=fr（未支持）→ 拒绝', () => bad(alice, { ...rec, lang: 'fr' }));
await t('policyVersion 是数字 → 拒绝', () => bad(alice, { ...rec, policyVersion: 3 }));
await t('policyVersion 空字符串 → 拒绝', () => bad(alice, { ...rec, policyVersion: '' }));
await t('policyVersion 超长(65 字符) → 拒绝', () => bad(alice, { ...rec, policyVersion: 'x'.repeat(65) }));
await t('clientTime 超长(41 字符) → 拒绝', () => bad(alice, { ...rec, clientTime: 'x'.repeat(41) }));
await t('syncedLate=false → 拒绝', () => bad(alice, { ...rec, syncedLate: false }));
await t('uid 是数字 → 拒绝', () => bad(alice, { ...rec, uid: 1 }));
// update / delete：先用“绕过规则”种一条，再测各方身份
let seedId; await env.withSecurityRulesDisabled(async c => { const r = await addDoc(collection(c.firestore(), 'consentLogs'), { ...rec, createdAt: new Date() }); seedId = r.id; });
const ref = d => doc(d, 'consentLogs', seedId);
await t('本人 update → 拒绝（追加只写）', () => assertFails(updateDoc(ref(alice), { lang: 'en' })));
await t('本人 setDoc 覆盖 → 拒绝', () => assertFails(setDoc(ref(alice), { ...rec, createdAt: serverTimestamp() })));
await t('本人 delete → 拒绝', () => assertFails(deleteDoc(ref(alice))));
await t('别人 update/delete → 拒绝', async () => { await assertFails(updateDoc(ref(bob), { lang: 'en' })); await assertFails(deleteDoc(ref(bob))); });
await t('管理员 update/delete → 拒绝（日志不可篡改）', async () => { await assertFails(updateDoc(ref(admin), { lang: 'en' })); await assertFails(deleteDoc(ref(admin))); });
await t('本人读取自己的文档 → 允许', () => assertSucceeds(getDoc(ref(alice))));
await t('别人读取 alice 的文档 → 拒绝', () => assertFails(getDoc(ref(bob))));
await t('管理员读取别人的日志 → 拒绝（本规则未给管理员读权限）', () => assertFails(getDoc(ref(admin))));
await t('App 实际查询：uid==me && policyVersion==V limit 1 → 允许且命中', async () => { const s = await assertSucceeds(getDocs(query(col(alice), where('uid', '==', 'alice'), where('policyVersion', '==', rec.policyVersion), limit(1)))); if (s.empty) throw new Error('应命中'); });
await t('bob 查询 alice 的记录（uid==alice）→ 拒绝', () => assertFails(getDocs(query(col(bob), where('uid', '==', 'alice')))));
await t('整表无过滤列出 → 拒绝', () => assertFails(getDocs(col(alice))));
await t('不影响原有集合：users/{自己} 读写仍允许；别人的仍拒绝', async () => { await assertSucceeds(setDoc(doc(alice, 'users/alice'), { uid: 'alice' })); await assertFails(getDoc(doc(bob, 'users/alice'))); });
await t('未知集合仍默认拒绝', () => assertFails(setDoc(doc(alice, 'consentLogsX/1'), { a: 1 })));

await env.cleanup();
const f = results.filter(r => !r[1]); mkdirSync(join(HERE, 'test-results'), { recursive: true });
writeFileSync(join(HERE, 'test-results/rules-results.json'), JSON.stringify(results, null, 1));
console.log(`\nRules: ${results.length - f.length}/${results.length} passed`); process.exit(f.length ? 1 : 0);
