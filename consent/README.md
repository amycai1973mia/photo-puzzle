# 同意页（Consent Gate）+ 隐私政策 / 使用条款网页

> **状态：2026-12-06 Amy 批准上线（「上线吧」）。** 政策版本 `2026-12-06.1`，生效日 2026-12-06。`consentLogs` Firestore 规则已部署到 `amycai-photo-puzzle-1`（只在原线上规则上新增 consentLogs 一段，其余规则一字未改）。
> 文字来自 Notion「APP 项目 / 家庭拼图 / Family Photo Puzzle / 法律合规」页第三、四节。**尚未经律师审定**，政策页保持 `noindex`。
> 发行商：Minicome Ltd.
>
> 上线时对 Notion 原文的有意修改（只去内部措辞或与 App 现状不符处，没有新增承诺）：
> ① 「云端数据库：Supabase 或 Firestore…最终选型待定」→「云端数据库：Firestore（加拿大区域）」；
> ② 删除「照片头像：是否上传云端待定」（App 没有头像功能）；
> ③ 「密码 bcrypt 哈希」→「密码经哈希处理」（App 只用 Google 登录，没有自建密码）；
> ④ 去掉草案提示、草案日期，生效日期填 2026-12-06，去掉同意页“三条核心承诺（待确认）”的“待确认”。
> 下面第 6、7 节是历史记录：其中仍未决的事项以 Amy 的决定为准。

## 1. 文件结构

```
index.html                         ← 已改 3 处（见第 3 节）
sw.js                              ← 预缓存列表加了 consent/*，缓存版本 pz-v1.26-consent-1
consent/
  policy-config.js                 ★ POLICY_VERSION 唯一来源；同意页和政策网页都读它
  consent-texts.js                 同意页文案（zh / en）
  consent-core.js                  逻辑：设备分类、本机存储、日志组装、云端读写、补传队列（无界面）
  consent-gate.js                  界面 + 入口守卫 PZConsent.guard()
  consent-gate.css                 同意页样式（移动优先）
  policy-pages.css / policy-pages.js   政策网页的样式、中英切换、读版本号
  README.md                        本文件
  tests/                           自测脚本（ui / rules / fidelity）
privacy/index.html                 隐私政策（中英双语）→ puzzle.minicome.com/privacy
terms/index.html                   使用条款（中英双语）→ puzzle.minicome.com/terms
firebase/firestore.rules   ★ 草案规则 = 现有 firestore.rules + consentLogs 一段（未部署，原 firestore.rules 没动）
```

`privacy/index.html`、`terms/index.html` 这种“目录 + index.html”的写法，让 GitHub Pages 的 `/privacy`（自动跳 `/privacy/`）和 `/privacy/` 都能用；页面里全是相对链接（`../`、`../consent/...`），所以放在 `https://amycai1973mia.github.io/photo-puzzle/privacy/` 和将来的 `https://puzzle.minicome.com/privacy/` 都正常。

## 2. 它是怎么工作的

```
打开 App ─▶ consent-gate.js 先加载
            ├─ 本机没有“当前版本”的同意？ ─▶ 立刻盖住整个 App（同意页，没有关闭按钮，Esc 无效，App 被 inert + visibility:hidden）
            │      ├─ 勾 “我已年满 15 岁” 才能点【同意】 ─▶ 保存 accepted ─▶ 继续 App（语言页 → 入口页）
            │      └─ 【不同意】 ─▶ window.close() → 关不掉就显示退出页（无法进入 App）
            └─ 已同意 ─▶ 直接进 App
入口页（游客 / Google）─▶ App 调 enterHome() ─▶ PZConsent.guard(enterHome)
            ├─ 游客：写一条本机日志（uid=null, loginMethod=guest）→ 放行
            └─ 已登录：查 Firestore consentLogs（uid==我 && policyVersion==当前）
                  ├─ 有记录 → 放行（顺便补传排队的日志）
                  ├─ 没有，但这次打开刚在同意页同意过 → 直接给这个账号写一条记录 → 放行（不弹第二次）
                  ├─ 没有，设备以前同意过（比如以前游客同意的）→ 再弹同意页（原因：账号未确认）→ 同意后写记录
                  └─ 云端查不到（离线/超时 8 秒）→ 本机已同意当前版本，放行；日志留本机队列，下次登录补传
```

所有入口（游客按钮、Google 登录弹窗、Google 重定向登录、`?guest=1`、`?share=` 分享链接、刷新后恢复、已登录用户重开）最后都走 `enterHome()`，所以只需要守这一道门；另外启动时的覆盖层保证同意之前连入口页都看不到。

### 日志字段（Firestore `consentLogs/{自动ID}`，只追加）

| 字段 | 类型 | 说明 |
|---|---|---|
| `uid` | string | 登录账号的 uid（规则要求 == 登录者）。游客本机日志里是 null，补传时填账号 uid |
| `consentId` | string | 本次同意的随机 ID（localStorage 生成，一次同意一个；不是设备指纹） |
| `policyVersion` | string | `PZ_POLICY.POLICY_VERSION` |
| `privacyVersion` / `termsVersion` | string | 分开记录，方便以后分别改版 |
| `loginMethod` | string | `guest` / `google` / `microsoft` / `apple` / `email`（现在 App 只有 guest 和 google） |
| `deviceType` | string | `mobile` / `tablet` / `desktop` |
| `os` / `browser` | string | 粗分类：ios/android/windows/macos/linux/chromeos/other；chrome/safari/firefox/edge/samsung/webview/other。**不记型号、版本、屏幕、语言列表、IP** |
| `agedOver15` | bool | 恒为 true（没勾选就不能同意） |
| `lang` | string | 同意时看到的语言 `zh` / `en` |
| `clientTime` | string | 客户端 ISO 时间 |
| `createdAt` | timestamp | `serverTimestamp()`；规则要求等于服务器时间 |
| `syncedLate` | bool(可选) | 游客日志登录后补传时为 true |

本机同样存一份：`localStorage['pzc.accepted']`（最近一次同意）和 `localStorage['pzc.logs']`（只追加，最多 50 条，每条带 `synced`）。

## 3. 接入步骤（consent-gate 分支已经做好；合并前请审阅 `git diff main -- index.html sw.js`）

1. `index.html` `<head>` 末尾加样式：`<link rel="stylesheet" href="consent/consent-gate.css">`。
2. `<body>` **最前面**（所有 App 脚本之前）按顺序加载四个脚本：
   ```html
   <script src="consent/policy-config.js"></script>
   <script src="consent/consent-texts.js"></script>
   <script src="consent/consent-core.js"></script>
   <script src="consent/consent-gate.js"></script>
   ```
3. `enterHome()` 的第一行加守卫：
   ```js
   function enterHome(){ if(window.PZConsent&&!PZConsent.guard(enterHome))return; /* 其余不变 */ ... }
   ```
   `guard()` 返回 `true` 就继续；返回 `false` 表示正在弹同意页/确认账号，通过后会自动再调用 `enterHome()`。
4. 入口页（`#s-entry`）加一行 `<p class="pzcLinks" id="pzc-entry-links"></p>`，脚本自动填「隐私政策 · 使用条款」两个链接（跟随 App 语言）。
5. `sw.js`：把 `consent/*` 五个文件加进预缓存列表 `F`，并提升缓存版本号。
6. 原生壳（Capacitor / Cordova）需要“退出 App”时：`PZConsent.config.onDecline = () => App.exitApp()`（脚本已自动尝试 `Capacitor.Plugins.App.exitApp()` 和 `navigator.app.exitApp()`）。
7. **Firestore 规则**（需要 Amy 同意后才部署）：把 `firebase/firestore.rules` 里 `consentLogs` 那一段合并进线上规则。不需要建索引（两个相等条件的查询不需要复合索引）。
8. 以后改政策文字：改 `privacy/`、`terms/` 的内容 → **同时改 `consent/policy-config.js` 的 `POLICY_VERSION`**（版本号一变，所有人下次打开会重新看到同意页）。律师定稿后：把 `EFFECTIVE_DATE` 填上、`IS_DRAFT` 改 `false`、删掉两个政策页 `<head>` 里的 `<meta name="robots" content="noindex">`。

## 4. 设计决定（请 Amy 过目）

- **“不同意直接退出”怎么在网页里做**：浏览器不允许脚本关闭用户自己打开的标签页。所以：① 先调用 `window.close()`（只对脚本自己打开的窗口有效）；② 关不掉就显示**退出页**：整页只有“您已选择不同意…请关闭本页面”和“重新阅读并考虑”按钮，没有任何进入 App 的方式，背后的 App 一直是隐藏+不可聚焦；③ 不写任何本机数据，只在 `sessionStorage` 留一个 `pzc.declined` 标记（刷新后继续显示退出页，关掉标签页就消失）；④ **不会**删除用户已有的拼图/照片（比如老用户拒绝了新版政策，数据仍在本机，要删请走设置页）；⑤ 不向云端写拒绝记录（没有 uid，规则也不允许）。原生 App 壳里会真正退出。
- **游客怎么记日志**：现有 App **没有用匿名登录**（游客就是没有 uid 的本机模式，`OWNER='guest'`）。如果为了记日志启用匿名登录，要改 Firebase 控制台设置，而且 `onAuthChange` 会把匿名用户当成“已登录”，会连带改坏现有游客逻辑。所以选择：**游客日志只存本机（`pzc.logs`）；之后用 Google 登录时，把以前的游客日志补传到云端**（`syncedLate=true`，`SYNC_GUEST_LOGS_ON_SIGNIN` 可关）。代价：从不登录的游客，云端没有他们的同意记录，证据只在他们自己的设备上。如果 Amy/律师要求“游客也必须有云端记录”，再单独评估匿名登录（方案 B）。
- **同意页放在登录之前**：同意之前不会触发 Google 登录弹窗（先同意、后收集账号信息）。登录之后再对账号复核。“刚同意过”的判断只看本次标签页（`sessionStorage`），家人换账号登录同一设备时会再确认一次。
- **云端查不到时放行**：本机已经同意了当前版本，就不因为网络问题把人挡在门外；日志排队补传。
- **分享链接（?share=）也要先同意**：朋友打开分享链接也先看到同意页（App 现在 `?share=` 会跳过语言页和入口页，这里没有例外）。分享模式不写云端日志（没有账号）。
- **语言**：和 App 一致 zh / en；App 还有法语(fr)，同意页和政策页没有法语文本（Notion 没有），fr 用户暂按英文显示。同意页里切换语言**不写** `pz_lang`（否则会跳过 App 自己的“选语言”页）。
- **点击处理**：现有 App 有一个全局“幽灵点击”拦截器（任何点按之后 650ms 内的 click 都被吞掉）。同意页自己在 window 捕获阶段接管 `#pzc-root` 内的点击，避免“点了没反应”。
- **a11y**：`role=dialog aria-modal`，焦点陷阱（Tab/Shift+Tab 不跑出页面），Esc 不能关，复选框有可见标签，按钮至少 44–52px，链接标明“新标签页打开”，隐藏的 App 用 `inert` + `aria-hidden`。
- **已知小限制**：现有 App 在启动时（同意之前）会往 localStorage 写 3 个界面默认值 `pz_lv`、`pz_voice_reset`、`pz_voice`（音量/语音/关卡，不含个人信息）。如要彻底“同意前零写入”，需要把 App 启动整体推迟到同意之后（改动较大，没做）。

## 5. 自测（本机，不碰线上）

```bash
cd consent/tests
# node_modules 在 /workspace/photo-puzzle-consent/tests/node_modules（符号链接）；新环境: npm i playwright@1.65 @firebase/rules-unit-testing firebase firebase-tools
node ui.test.mjs            # Playwright：桌面 + 安卓(Pixel 7) + iPhone 13 模拟，假 Firebase（gstatic 被替换），外部请求一律拦截
node fidelity.test.mjs      # 政策网页文字 vs Notion 副本逐条比对（Notion 副本路径见脚本顶部，不放进仓库）
bash run-rules.sh           # Firestore 模拟器规则测试（需要 Java 21；本机用 /workspace/photo-puzzle-consent/tools/jdk-21*-jre）
```

## 6. 待 Amy / 律师确认的问题（我没有自己补法律内容）

**Notion 文本本身的缺口**
1. **“三条核心承诺”没有具体内容**：Notion 第一节要求同意页包含“三条核心承诺”，但没写是哪三条。我从第三节原话挑了三条（不出售不出租；不收集精确位置/通讯录/其他 App 列表；可随时查看、删除、撤回），同意页标题已标“（待确认）”。请确认或替换（`consent-texts.js` 的 `promises`）。
2. **没有版本号、没有生效日期**：版本号暂用占位 `2026-12-05-draft.1`（草案日期 = Notion 页最后编辑日），生效日期显示“待确认”。
3. **“公司”是谁**：使用条款第 6 条写“公司不对…”，没写公司名。页面页眉/页脚写了 Minicome Ltd.（来自 Amy 的指示，不在 Notion 第三、四节）。是否要在条款正文里明确“公司 = Minicome Ltd.”及注册地址？
4. **联系方式**：隐私政策里的申请邮箱是 amycai1973@gmail.com（个人 Gmail，Notion 原文）。是否改用公司邮箱（App 反馈用的是 minicomoffice@gmail.com）？PIPEDA 一般要求指定隐私负责人，需要吗？
5. **公开页面里的“内部措辞”**：「最终选型待定」「照片头像：是否上传云端待定（规格页有讨论）」是内部决策用语，直接公开不合适。上线前需要定稿。
6. **与 App 现状不一致**（隐私政策写的 ≠ App 实际做的，需要对齐）：
   - 政策写“密码（加密存储）/密码 bcrypt 哈希”，但 App 目前只用 Google 登录，没有自己的密码。
   - 政策没提：**“送朋友玩这张”会把一张压缩后的照片上传到 Firestore（`shares`，7 天后删除）**；反馈墙会公开显示昵称和评语；拼图日历/最好成绩同步到云端。
   - 同意日志本身（uid、设备类别、版本号）没有列入“收集的数据”。
   - 日志是**只追加、不可修改删除**的，与“申请删除账户及全部数据（30 天内）”可能冲突：是否要明确“同意日志作为合规证据保留 X 年”？
7. **年龄限制（第二节）不在第三、四节**：15 岁限制、监护人条款、COPPA/PIPEDA 儿童条款都没有出现在政策网页里（按要求只依第三、四节）。是否要放进隐私政策/使用条款？“15 岁（BC 省及加拿大法律要求）”这一法律依据请律师核实。
8. **订阅与退款披露（第七节）没放进使用条款**：开始收费前需要加（价格、自动续费、退款、涨价通知）。
9. **常见但 Notion 没写的项目（请律师判断是否需要，我没有添加）**：第三方服务商/跨境传输（Google Firebase 的 Auth 数据可能不在加拿大）、数据保留期限、数据泄露通知、投诉途径（加拿大隐私专员办公室 / BC OIPC）、政策变更通知方式、本机存储/Cookie 说明、条款的终止/修改/可分割条款。
10. **法语**：App 有法语界面。政策页和同意页是否也需要法语版（尤其面向魁北克用户时）？
11. **中文为准**：英文是我的译文，页面声明“如有出入以中文版为准”——这是任务里的要求，Notion 原文没有这一条，请确认。
12. **日志字段比 Notion 第一节多**：Notion 写“时间戳、政策版本号、设备类型”；任务要求加了登录方式。我另外加了 `uid`、`consentId`、`os`/`browser`（粗分类）、`lang`、`agedOver15`。请确认符合“数据最小化”；不想要的话在 `consent-core.js buildRecord` 和规则白名单里同时删。
13. **改版触发范围**：版本号一变就重弹（包括只改错别字）。要不要区分“重大改版 / 小修订”？

## 7. 上线前还剩什么

- [ ] Amy 审阅本分支（同意页文案、政策页、README 的第 6 节问题）
- [ ] 律师审定 → 填 `EFFECTIVE_DATE`、定稿 `POLICY_VERSION`、`IS_DRAFT=false`、去掉 noindex
- [ ] 回答第 6 节问题，修改政策文字（改文字就必须改 `POLICY_VERSION`）
- [ ] puzzle.minicome.com 的 DNS（现在没有；Cloudflare 连接器需要重新登录）和 GitHub Pages 自定义域名 / CNAME。通过 `github.io/photo-puzzle/privacy/` 已经可以用
- [ ] 把 `consentLogs` 规则合并进线上 `firestore.rules` 并部署（`firebase deploy --only firestore:rules`，需要 Amy 同意）。**规则没部署之前，登录用户的云端日志写不进去**（App 会把日志留在本机队列，不影响使用）
- [ ] 合并 `consent-gate` 分支到 `main` 并推送（需要 Amy 同意）
- [ ] 上线后在真手机（iPhone Safari / 安卓 Chrome）上过一遍；本次 iPhone 只做了 Chromium 的 iPhone 13 模拟（本机没有 WebKit 运行库）
- [ ] Notion 第八节“自我测试清单”里同意流程 6 项，对应本目录自测，可以打勾（数据删除流程、儿童数据测试尚未做）
