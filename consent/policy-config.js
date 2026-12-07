/*
 * policy-config.js —— 政策版本号与基本信息的【唯一来源】（Single source of truth）
 *
 * 同意页（consent-gate.js）和政策网页（privacy/、terms/）都读这里。
 * 规则：隐私政策或使用条款任何一处文字改动，都必须改 POLICY_VERSION；
 *       版本号和已保存的 accepted.policyVersion 不同时，同意页会重新弹出。
 *
 * 状态：2026-12-06 Amy 批准上线（版本 2026-12-06.1，生效日 2026-12-06）。
 *
 * 这是一个普通脚本（不是 ES 模块），这样 index.html、政策网页、Node 测试都能直接加载。
 */
(function (root) {
  'use strict';
  var CFG = {
    // ★ 唯一触发“重新弹出同意页”的常量。格式随意，只比较是否相等。
    POLICY_VERSION: '2026-12-06.1',
    // 下面两个只做记录和展示（写进同意日志），不单独触发弹窗。
    PRIVACY_VERSION: '2026-12-06.1',
    TERMS_VERSION: '2026-12-06.1',

    DRAFT_DATE: '2026-12-05',          // 草案日期：Notion「法律合规」页最后编辑日
    EFFECTIVE_DATE: '2026-12-06',      // 生效日期（Amy 2026-12-06 批准上线）
    IS_DRAFT: false,                   // true 时政策网页和同意页显示“待审草案”提示（现已上线，false）

    PUBLISHER: 'Minicome Ltd.',
    CONTACT_EMAIL: 'amycai1973@gmail.com', // 来自 Notion 隐私政策“用户权利/申请途径”（个人 Gmail，是否改公司邮箱待 Amy 决定）
    MIN_AGE: 15,

    // 相对 index.html 的路径（政策网页里用 ../ 回到 App）
    PRIVACY_PATH: 'privacy/',
    TERMS_PATH: 'terms/',

    // 游客（没有账号）的同意日志：false = 只存本机；登录后再补传（默认）
    SYNC_GUEST_LOGS_ON_SIGNIN: true,
    // 登录账号在云端确认同意记录时，网络问题多久算超时（毫秒）。超时后按“本机已同意”放行并排队补传。
    CLOUD_CHECK_TIMEOUT_MS: 8000
  };
  root.PZ_POLICY = CFG;
  if (typeof module !== 'undefined' && module.exports) module.exports = CFG;
})(typeof window !== 'undefined' ? window : globalThis);
