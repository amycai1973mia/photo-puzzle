/*
 * consent-texts.js —— 同意页文案（中文 / English）
 *
 * 全部来自 Notion「法律合规」页（第一节同意机制、第二节年龄、第三节隐私政策、第四节使用条款）的摘要，
 * 没有添加 Notion 里没有的法律内容。语言规则和 App 一致：zh / en；法语(fr)用户暂按英文显示
 * （Notion 没有法语文本，见 README 的“待 Amy 确认”）。
 *
 * ⚠ promises（三条核心承诺）：Notion 第一节要求页面包含“三条核心承诺”，但没有写出具体三条。
 *    下面三条是从 Notion 第三节已有的原话里挑出来的，标记 待确认，需要 Amy 确认或替换。
 */
(function (root) {
  'use strict';
  var T = {
    zh: {
      langName: '中文',
      title: '欢迎使用家庭拼图',
      intro: '第一次使用前，请先阅读并确认下面的内容。',
      draft: '本页内容为待审草案，尚未经法律专业审查。',
      reasonVersion: '我们更新了隐私政策和使用条款，请重新阅读并确认。',
      reasonAccount: '当前账号还没有确认过最新版本的隐私政策和使用条款，请先确认。',
      ageTitle: '年龄确认',
      ageLabel: '我确认我已年满 15 岁',
      ageNote: '15 岁以下儿童不得独立使用本 App；家长/监护人须为 15 岁以下儿童创建并管理账户。虚假声明由用户自行承担责任。',
      promisesTitle: '三条核心承诺（待确认）',
      promises: [
        '不出售、不出租您的数据给第三方。',
        '不收集精确地理位置、通讯录、其他 App 列表。',
        '您可随时查看数据、申请删除账户及全部数据（30 天内处理），并可随时撤回同意。'
      ],
      privacyTitle: '隐私政策摘要',
      privacy: [
        '收集：账户信息（邮箱、昵称、密码加密存储）、家庭成员档案（姓名/昵称、头像照片、年龄段）、使用数据（拼图进度、游戏记录、语言偏好）、设备信息（设备型号、操作系统版本、崩溃日志）。',
        '用途：提供核心功能、改进产品体验、满足法律合规要求。',
        '存储：云端数据库放在加拿大区域，加拿大境内优先。',
        '您的权利：随时查看数据、申请删除、撤回同意；申请途径为 App 内设置页，或邮箱 amycai1973@gmail.com。',
        '安全：传输加密（HTTPS/TLS），访问权限最小化。'
      ],
      termsTitle: '使用条款摘要',
      terms: [
        '本 App 仅供个人、非商业用途。',
        '您上传的照片版权归您所有，授权 App 仅用于提供服务。',
        '禁止上传违法、侵权、色情内容；禁止逆向工程、破解、批量抓取。',
        '服务按“现状”提供，不做可用性保证；责任上限不超过您过去 12 个月支付的费用。',
        '适用法律：加拿大卑诗省法律，争议提交 BC 省法院管辖。'
      ],
      fullPrivacy: '阅读完整隐私政策',
      fullTerms: '阅读完整使用条款',
      newTab: '（新标签页打开）',
      logNote: '点“同意”后，我们会记录一条同意日志：时间、政策版本号、登录方式（游客/账号）、设备类型（手机/平板/电脑）。用于证明您已同意。',
      agree: '同意',
      decline: '不同意',
      agreeHint: '请先勾选“我已年满 15 岁”，才能点“同意”。',
      checking: '正在确认账号的同意记录…',
      exitTitle: '您已选择不同意',
      exitBody: '不同意隐私政策和使用条款，就无法使用家庭拼图。请关闭本页面或标签页。我们没有保存您的任何信息。',
      exitReview: '重新阅读并考虑'
    },
    en: {
      langName: 'EN',
      title: 'Welcome to Family Photo Puzzle',
      intro: 'Before you start, please read and confirm the following.',
      draft: 'This content is a draft pending legal review. It has not yet been reviewed by a legal professional.',
      reasonVersion: 'We have updated our Privacy Policy and Terms of Use. Please review and confirm again.',
      reasonAccount: 'This account has not yet confirmed the latest Privacy Policy and Terms of Use. Please confirm first.',
      ageTitle: 'Age confirmation',
      ageLabel: 'I confirm that I am 15 years of age or older',
      ageNote: 'Children under 15 may not use this App on their own; a parent/guardian must create and manage the account for a child under 15. A false declaration is the user\u2019s own responsibility.',
      promisesTitle: 'Three core promises (to be confirmed)',
      promises: [
        'We do not sell or rent your data to third parties.',
        'We do not collect precise geolocation, contacts, or the list of other apps.',
        'You can view your data at any time, request deletion of your account and all data (processed within 30 days), and withdraw consent at any time.'
      ],
      privacyTitle: 'Privacy Policy summary',
      privacy: [
        'Collected: account information (email, nickname, password stored encrypted), family member profiles (name/nickname, avatar photo, age range), usage data (puzzle progress, game records, language preference), device information (device model, OS version, crash logs).',
        'Purposes: provide core features, improve the product experience, meet legal compliance requirements.',
        'Storage: cloud database in a Canadian region; storage within Canada is preferred.',
        'Your rights: view your data, request deletion, and withdraw consent at any time; apply via the App\u2019s Settings page or by email at amycai1973@gmail.com.',
        'Security: encryption in transit (HTTPS/TLS); access rights are minimized.'
      ],
      termsTitle: 'Terms of Use summary',
      terms: [
        'This App is for personal, non-commercial use only.',
        'You keep the copyright in the photos you upload and authorize the App to use them only to provide the service.',
        'Uploading illegal, infringing, or pornographic content is prohibited; so are reverse engineering, cracking, and bulk scraping.',
        'The service is provided \u201cas is\u201d with no availability guarantee; liability is capped at the fees you paid in the past 12 months.',
        'Governing law: the laws of British Columbia, Canada; disputes are submitted to the jurisdiction of the courts of BC.'
      ],
      fullPrivacy: 'Read the full Privacy Policy',
      fullTerms: 'Read the full Terms of Use',
      newTab: '(opens in a new tab)',
      logNote: 'When you tap \u201cAgree\u201d, we record a consent log: time, policy version, sign-in method (guest/account), and device type (phone/tablet/computer). It is used to prove that you agreed.',
      agree: 'Agree',
      decline: 'Disagree',
      agreeHint: 'Please tick \u201cI am 15 or older\u201d before you can tap \u201cAgree\u201d.',
      checking: 'Checking this account\u2019s consent record\u2026',
      exitTitle: 'You chose not to agree',
      exitBody: 'Without agreeing to the Privacy Policy and Terms of Use you cannot use Family Photo Puzzle. Please close this page or tab. We have not saved any of your information.',
      exitReview: 'Read again and reconsider'
    }
  };
  root.PZ_CONSENT_TEXTS = T;
  if (typeof module !== 'undefined' && module.exports) module.exports = T;
})(typeof window !== 'undefined' ? window : globalThis);
