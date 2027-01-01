/**
 * WorkBuddy · CC 皮肤 · 自建设置页（完整版，对照 dsh settings2 的 19 栏结构重做）
 *
 * 入口：① 侧栏积分条里的「设置」；② ⌘⇧, / Ctrl+Shift+,（侧栏收起也能开）
 * 19 栏导航：通用 / 外观 / 对话流 / 快捷键 / 个人主页 / 套餐与积分 / 数据管理 /
 *            模型 / 智能体 / 助理 / 个性化 / 记忆与进化 / 设备连接 / 应用管理 /
 *            安全中心 / 数据导入 / 功能 / 关于 / 获取帮助
 * 真实现的页：通用（WorkBuddy 本地开关）、外观、对话流、个人主页（wb.account.profile）、
 *            套餐与积分（含今日明细）、数据管理、模型（只读）、快捷键、关于；
 * 其余原生页：写清「里面有什么」+ 一键打开原生设置，不放假控件（dsh 的规矩）。
 *
 * 注意：样式全部写在 skin/main.css 的 :root[data-wbcc] 作用域里。切到原生 / dsh 前必须先 close()，
 * 否则摘掉 data-wbcc 后弹窗变裸 DOM（dsh 踩过的死锁）。
 */
try { window.__wbccSettings?.destroy?.(); } catch (e) { console.warn('[wbcc] teardown failed', e); }

window.__wbccSettings = (() => {
  const ID = 'wbcc-settings';
  const root = document.documentElement;
  let open = false;
  let tab = 'general';
  let profile = null;
  let profileTried = false;

  /* ---------- 小工具 ---------- */
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const curMode = () => { try { return localStorage.getItem('wbcc.skin.mode') || 'cc'; } catch (e) { return 'cc'; } };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const uid = () => {
    try {
      const k = Object.keys(localStorage).find((x) => x.indexOf('workbuddy.appearance.state::personal::') === 0);
      if (k) return k.split('::').pop();
    } catch (e) {}
    return profile && profile.uid ? profile.uid : '';
  };

  const loadProfile = () => {
    if (profileTried) return;
    profileTried = true;
    try {
      /* window.wb.account 是 Proxy：profile 可能是函数也可能是对象/Thenable，三种都兜 */
      let p = window.wb && window.wb.account && window.wb.account.profile;
      if (typeof p === 'function') p = p();
      const take = (v) => { profile = v && v.data ? v.data : (v || null); if (open && profile) render(); };
      if (p && typeof p.then === 'function') p.then(take).catch(() => {});
      else take(p);
    } catch (e) {}
  };

  const applySerif = () => {
    const on = lsGet('wbcc.body.serif', '1') !== '0';
    if (on) root.removeAttribute('data-wbcc-serif');
    else root.setAttribute('data-wbcc-serif', 'off');
  };

  /* 正文字号 / 行间距：外观页滑杆实时调，localStorage 持久化（键 wbcc.body.fs / wbcc.body.lh） */
  const TYPO_DEFAULT_FS = 16, TYPO_DEFAULT_LH = 1.7;
  const readFs = () => {
    const v = parseFloat(lsGet('wbcc.body.fs', String(TYPO_DEFAULT_FS)));
    return isNaN(v) ? TYPO_DEFAULT_FS : Math.min(20, Math.max(13.5, Math.round(v * 2) / 2));
  };
  const readLh = () => {
    const v = parseFloat(lsGet('wbcc.body.lh', String(TYPO_DEFAULT_LH)));
    return isNaN(v) ? TYPO_DEFAULT_LH : Math.min(2, Math.max(1.4, Math.round(v * 20) / 20));
  };
  const applyTypography = (fs, lh) => {
    const nextFs = fs !== undefined ? fs : readFs();
    const nextLh = lh !== undefined ? lh : readLh();
    if (fs !== undefined) lsSet('wbcc.body.fs', String(nextFs));
    if (lh !== undefined) lsSet('wbcc.body.lh', String(nextLh));
    root.style.setProperty('--wbcc-body-fs', nextFs + 'px');
    root.style.setProperty('--wbcc-body-lh', String(nextLh));
  };

  const creditsData = () => {
    let d = window.__wbccCreditsData;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { d = null; } }
    if (!d) { try { d = JSON.parse(localStorage.getItem('wbcc.credits.cache') || 'null'); } catch (e) { d = null; } }
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { d = null; } }
    return d || {};
  };
  const fmt = (v) => (v === null || v === undefined || isNaN(v)) ? '—' : String(Math.round(v * 10) / 10);

  /* 通用页：WorkBuddy 本地开关（真读写 localStorage，键名见 03 文档 §5） */
  const BOOL_KEYS = [
    ['WORKBUDDY_CLIENT_NOTIFICATION_ENABLED', '桌面通知', '任务完成时发系统通知', 'true'],
    ['WORKBUDDY_PREVENT_SYSTEM_SLEEP_WHILE_RUNNING', '运行时防休眠', '有任务在跑时阻止系统睡眠', 'true'],
    ['skills_auto_update_enabled', '技能自动更新', '已安装的技能有新版本时自动更新', 'true'],
    ['suites_auto_update_initialized', '套件自动更新', '官方套件自动更新（原生存 1/0）', '1'],
    ['skill-recommend-enabled', '技能推荐', '根据对话推荐技能', 'true'],
    ['CODEBUDDY_SANDBOX_SAFETY_ENABLED', '沙箱安全开关', '命令在沙箱中执行', 'true'],
  ];
  const readBoolKey = (k, def) => { const v = lsGet(k, def); return v === 'true' || v === '1' || v === 'on'; };
  const writeBoolKey = (k) => {
    const isOneZero = k === 'suites_auto_update_initialized';
    lsSet(k, isOneZero ? (readBoolKey(k, '1') ? '0' : '1') : (readBoolKey(k, 'true') ? 'false' : 'true'));
  };
  const sleepKeyOn = () => lsGet('CODEBUDDY_PREVENT_SLEEP', 'off') === 'on';
  const soundOn = () => lsGet('WORKBUDDY_TIP_SOUND_STYLE', 'default') !== 'none';

  /* 侧栏入口开关（配合 hide.js TAB_DEFS） */
  const TAB_LABELS = [['assistant', '助理'], ['experts', '专家·技能·连接器'], ['cron', '定时任务'], ['library', '资料库'], ['discover', '发现'], ['more', '更多']];
  const TAB_DEFAULT = { assistant: 0, experts: 0, cron: 1, library: 0, discover: 1, more: 0 };
  const readTabPrefs = () => { try { return JSON.parse(localStorage.getItem('wbcc.sidebar.tabs') || '{}') || {}; } catch (e) { return {}; } };
  const tabOn = (k, cur) => (k in cur ? !!cur[k] : !!TAB_DEFAULT[k]);

  /* ---------- 页面模板 ---------- */
  const ART = ''; // 用户明确「这里没必要出现五个漂亮图案」（2027-01-01）：设置页顶部不再放五枚插图（首页插图保留）

  const pageGeneral = () => `
    ${ART}
    <h3 class="wbcc-set__h">通用</h3>
    <div class="wbcc-set__row">
      <div><div class="wbcc-set__label">提示音</div><div class="wbcc-set__hint">任务完成时是否播放提示音</div></div>
      <div class="wbcc-seg">
        <button type="button" data-act="sound-on" class="${soundOn() ? 'is-on' : ''}">默认</button>
        <button type="button" data-act="sound-off" class="${soundOn() ? '' : 'is-on'}">关闭</button>
      </div>
    </div>
    <div class="wbcc-set__row">
      <div><div class="wbcc-set__label">锁屏运行</div><div class="wbcc-set__hint">锁屏时继续运行任务</div></div>
      <button type="button" class="wbcc-switch ${sleepKeyOn() ? 'is-on' : ''}" role="switch" aria-checked="${sleepKeyOn()}" aria-label="锁屏运行" data-act="sleep-toggle"><i></i></button>
    </div>
    ${BOOL_KEYS.map(([k, label, hint]) => {
      const on = readBoolKey(k, k === 'suites_auto_update_initialized' ? '1' : 'true');
      return `<div class="wbcc-set__row"><div><div class="wbcc-set__label">${label}</div><div class="wbcc-set__hint">${hint}</div></div>` +
        `<button type="button" class="wbcc-switch ${on ? 'is-on' : ''}" role="switch" aria-checked="${on}" aria-label="${label}" data-act="bool-${k}"><i></i></button></div>`;
    }).join('')}
    <p class="wbcc-set__foot">字号、语言、网络代理等其余项请到 <button type="button" class="wbcc-link" data-act="native">原生设置</button>。</p>`;

  const pageProfile = () => {
    const p = profile || {};
    return `
    ${ART}
    <h3 class="wbcc-set__h">个人主页</h3>
    <div class="wbcc-profile">
      ${p.avatarUrl ? `<img class="wbcc-profile__avatar" src="${esc(p.avatarUrl)}" alt="" referrerpolicy="no-referrer">` : '<span class="wbcc-profile__avatar wbcc-profile__avatar--ph"></span>'}
      <div>
        <div class="wbcc-profile__name">${esc(p.nickname || '（未读取到昵称）')}</div>
        <div class="wbcc-profile__meta">${esc(p.type === 'personal' ? '个人账号' : (p.type || '账号'))}${p.uin ? ' · UIN ' + esc(p.uin) : ''}</div>
      </div>
    </div>
    <div class="wbcc-set__row"><div class="wbcc-set__label">UID</div><div class="wbcc-set__hint" style="margin:0;font-family:var(--wbcc-font-mono);font-size:11.5px;">${esc(p.uid || uid() || '—')}</div></div>
    <div class="wbcc-set__row"><div class="wbcc-set__label">登录方式</div><div class="wbcc-set__hint" style="margin:0;">${esc(p.idp || p.oneidAccountId || '微信 / 本机授权')}</div></div>
    <div class="wbcc-set__row"><div><div class="wbcc-set__label">头像 / 绑定手机 / 退出登录</div><div class="wbcc-set__hint">原生个人主页管理这些。</div></div><button type="button" class="wbcc-btn" data-act="native">打开原生设置 ⌘,</button></div>`;
  };

  const pageCredits = () => {
    const d = creditsData();
    const rows = Array.isArray(d.rows) ? d.rows : [];
    const rowsHTML = rows.length
      ? rows.map((r) => `<div class="wbcc-detail__row"><span class="wbcc-detail__time">${esc(String(r.t || '').slice(11, 19) || String(r.t || ''))}</span><span class="wbcc-detail__name">${esc(r.m || r.c || '—')}</span><span class="wbcc-detail__num">${fmt(r.cr)}</span></div>`).join('')
      : '<div class="wbcc-detail__empty">今天还没有消耗记录</div>';
    return `
    ${ART}
    <h3 class="wbcc-set__h">套餐与积分</h3>
    <div class="wbcc-cards">
      <div class="wbcc-card"><div class="wbcc-card__label">总积分</div><div class="wbcc-card__num">${fmt(d.total)}</div></div>
      <div class="wbcc-card"><div class="wbcc-card__label">今日消耗</div><div class="wbcc-card__num">${fmt(d.today)}</div></div>
    </div>
    <div class="wbcc-set__row">
      <div><div class="wbcc-set__label">刷新数据</div><div class="wbcc-set__hint">${d.ts ? '上次更新：' + new Date(d.ts).toLocaleString('zh-CN', { hour12: false }) : '还没有数据'}</div></div>
      <button type="button" class="wbcc-btn wbcc-btn--primary" data-act="credits-refresh">立即刷新</button>
    </div>
    <div class="wbcc-set__row" style="display:block;">
      <div class="wbcc-set__label" style="margin-bottom:6px;">今日明细</div>
      <div class="wbcc-detail">${rowsHTML}</div>
    </div>
    <p class="wbcc-set__foot">今日消耗按当天 00:00–23:59 的计费明细逐笔累加；套餐订阅、充值、账单走 <button type="button" class="wbcc-link" data-act="native">原生设置</button>。</p>`;
  };

  const tabsRows = () => {
    const cur = readTabPrefs();
    return `<div class="wbcc-set__row"><div><div class="wbcc-set__label">侧栏入口</div>` +
      `<div class="wbcc-set__hint">默认按 dsh 的取舍只留「新建任务 / 定时任务 / 发现」；「新建任务」始终显示。</div></div></div>` +
      TAB_LABELS.map(([k, label]) => {
        const on = tabOn(k, cur);
        return `<div class="wbcc-set__row"><div class="wbcc-set__label">${label}</div>` +
          `<button type="button" class="wbcc-switch ${on ? 'is-on' : ''}" role="switch" aria-checked="${on}" aria-label="${label}" data-act="tab-${k}"><i></i></button></div>`;
      }).join('');
  };

  const pageAppearance = () => {
    const serif = lsGet('wbcc.body.serif', '1') !== '0';
    const creditsOn = lsGet('wbcc.credits.visible', '1') !== '0';
    const w = window.__wbccResize?.width || parseInt(lsGet('wbcc.content.width', '800'), 10) || 800;
    return `
      ${ART}
      <h3 class="wbcc-set__h">外观</h3>
      <div class="wbcc-set__row">
        <div><div class="wbcc-set__label">皮肤</div><div class="wbcc-set__hint">dsh 设置 → 外观 → 界面风格也可直接切换。</div></div>
        <div class="wbcc-seg"><button type="button" data-act="mode-cc" ${curMode() === 'cc' ? 'class="is-on"' : ''}>CC 皮肤</button><button type="button" data-act="mode-dsh" ${curMode() === 'dsh' ? 'class="is-on"' : ''}>dsh</button><button type="button" data-act="mode-native" ${curMode() !== 'cc' && curMode() !== 'dsh' ? 'class="is-on"' : ''}>原生</button></div>
      </div>
      <div class="wbcc-set__row">
        <div><div class="wbcc-set__label">回复正文用衬线</div><div class="wbcc-set__hint">关掉后正文与输入框改用无衬线，大标题仍为衬线。</div></div>
        <button type="button" class="wbcc-switch ${serif ? 'is-on' : ''}" role="switch" aria-checked="${serif}" aria-label="回复正文用衬线" data-act="serif"><i></i></button>
      </div>
      <div class="wbcc-set__row">
        <div><div class="wbcc-set__label">正文字号</div><div class="wbcc-set__hint">回复正文、用户气泡与输入框的字号（13.5–20px，默认 16px），拖动即时生效。</div></div>
        <div class="wbcc-typo-ctl">
          <input type="range" class="wbcc-range" min="13.5" max="20" step="0.5" value="${readFs()}" data-typo="fs" aria-label="正文字号">
          <span class="wbcc-range-val" data-typo-val="fs">${readFs()}px</span>
        </div>
      </div>
      <div class="wbcc-set__row">
        <div><div class="wbcc-set__label">行间距</div><div class="wbcc-set__hint">正文的行高倍数（1.40–2.00，默认 1.70）。点右侧「默认」字号与行距一起恢复。</div></div>
        <div class="wbcc-typo-ctl">
          <input type="range" class="wbcc-range" min="1.4" max="2" step="0.05" value="${readLh()}" data-typo="lh" aria-label="行间距">
          <span class="wbcc-range-val" data-typo-val="lh">${readLh().toFixed(2)}</span>
          <button type="button" class="wbcc-btn" data-act="typo-reset">默认</button>
        </div>
      </div>
      <div class="wbcc-set__row">
        <div><div class="wbcc-set__label">侧栏积分条</div><div class="wbcc-set__hint">侧栏底部常驻「总积分 / 今日消耗」，点数字可静默刷新。</div></div>
        <button type="button" class="wbcc-switch ${creditsOn ? 'is-on' : ''}" role="switch" aria-checked="${creditsOn}" aria-label="侧栏积分条" data-act="credits-toggle"><i></i></button>
      </div>
      <div class="wbcc-set__row">
        <div><div class="wbcc-set__label">正文宽度</div><div class="wbcc-set__hint">拖正文右缘的细手柄调宽，双击手柄复位。当前 ${w}px（520–1400）。</div></div>
        <button type="button" class="wbcc-btn" data-act="width-reset">恢复默认 800</button>
      </div>
      <div class="wbcc-set__row">
        <div><div class="wbcc-set__label">浅色 / 深色</div><div class="wbcc-set__hint">跟随 WorkBuddy 原生外观设置（浅色 → Daylight，深色 → Midnight）。</div></div>
        <button type="button" class="wbcc-btn" data-act="native">打开原生设置 ⌘,</button>
      </div>
      ${tabsRows()}`;
  };

  const pageConversation = () => {
    const k = 'workbuddy.fileChanges.showDetails:' + (uid() || '');
    const on = lsGet(k, 'true') === 'true';
    return `
      ${ART}
      <h3 class="wbcc-set__h">对话流</h3>
      <div class="wbcc-set__row">
        <div><div class="wbcc-set__label">文件变更显示详情</div><div class="wbcc-set__hint">对话流里的文件改动默认展开细节</div></div>
        <button type="button" class="wbcc-switch ${on ? 'is-on' : ''}" role="switch" aria-checked="${on}" aria-label="文件变更显示详情" data-act="filechanges"><i></i></button>
      </div>
      <div class="wbcc-set__row">
        <div><div class="wbcc-set__label">回复正文用衬线</div><div class="wbcc-set__hint">在「外观」页里切换。</div></div>
        <button type="button" class="wbcc-btn" data-act="goto-appearance">去外观页</button>
      </div>
      <div class="wbcc-set__row">
        <div><div class="wbcc-set__label">正文宽度</div><div class="wbcc-set__hint">在「外观」页复位，或对话页拖右缘手柄。</div></div>
        <button type="button" class="wbcc-btn" data-act="goto-appearance">去外观页</button>
      </div>`;
  };

  const pageKeys = () => `
      <h3 class="wbcc-set__h">快捷键</h3>
      <div class="wbcc-set__row"><div class="wbcc-set__label">打开 / 关闭本设置页</div><div><span class="wbcc-kbd">⌘</span><span class="wbcc-kbd">⇧</span><span class="wbcc-kbd">,</span></div></div>
      <div class="wbcc-set__row"><div class="wbcc-set__label">打开 WorkBuddy 原生设置</div><div><span class="wbcc-kbd">⌘</span><span class="wbcc-kbd">,</span></div></div>
      <div class="wbcc-set__row"><div class="wbcc-set__label">收起 / 展开侧边栏</div><div><span class="wbcc-kbd">⌘</span><span class="wbcc-kbd">B</span></div></div>
      <div class="wbcc-set__row"><div class="wbcc-set__label">正文宽度：拖动 / 复位</div><div><span class="wbcc-kbd">拖手柄</span><span class="wbcc-kbd">双击复位</span></div></div>
      <div class="wbcc-set__row"><div class="wbcc-set__label">刷新积分数字</div><div><span class="wbcc-kbd">点侧栏积分</span></div></div>
      <div class="wbcc-set__row"><div class="wbcc-set__label">会话行右键菜单</div><div><span class="wbcc-kbd">右键会话</span></div></div>`;

  const pageModel = () => {
    const u = uid();
    const nt = (() => { try { return JSON.parse(lsGet('cb-newtask:model:' + u, '{}')) || {}; } catch (e) { return {}; } })();
    const effort = (() => { try { return JSON.parse(lsGet('cb-effort:by-model:' + u, '{}')) || {}; } catch (e) { return {}; } })();
    const think = (() => { try { return JSON.parse(lsGet('cb-thinking-pref:by-model:' + u, '{}')) || {}; } catch (e) { return {}; } })();
    const model = nt.id || '—';
    return `
      ${ART}
      <h3 class="wbcc-set__h">模型</h3>
      <div class="wbcc-set__row"><div class="wbcc-set__label">新建任务默认模型</div><div class="wbcc-set__hint" style="margin:0;font-family:var(--wbcc-font-mono);">${esc(model)}</div></div>
      <div class="wbcc-set__row"><div class="wbcc-set__label">思考强度</div><div class="wbcc-set__hint" style="margin:0;">${esc(nt.reasoningEffort || effort[model] || '—')}</div></div>
      <div class="wbcc-set__row"><div class="wbcc-set__label">深度思考</div><div class="wbcc-set__hint" style="margin:0;">${nt.isThinking || think[model] ? '开启' : '关闭'}</div></div>
      <div class="wbcc-set__row"><div><div class="wbcc-set__label">模型列表 / 思考设置 / 费用说明</div><div class="wbcc-set__hint">在原生设置里管理；对话输入框右下角可临时切换模型。</div></div><button type="button" class="wbcc-btn" data-act="native">打开原生设置 ⌘,</button></div>`;
  };

  const pageData = () => {
    let keys = 0, bytes = 0, ccKeys = 0, ccBytes = 0;
    try {
      const ks = Object.keys(localStorage);
      keys = ks.length;
      for (const k of ks) {
        const v = localStorage.getItem(k) || '';
        bytes += (k.length + v.length) * 2;
        if (k.indexOf('wbcc.') === 0) { ccKeys++; ccBytes += (k.length + v.length) * 2; }
      }
    } catch (e) {}
    const kb = (n) => (n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB');
    return `
      ${ART}
      <h3 class="wbcc-set__h">数据管理</h3>
      <div class="wbcc-cards">
        <div class="wbcc-card"><div class="wbcc-card__label">本地键总数</div><div class="wbcc-card__num">${keys}</div><div class="wbcc-set__hint">共 ${kb(bytes)}</div></div>
        <div class="wbcc-card"><div class="wbcc-card__label">CC 皮肤键</div><div class="wbcc-card__num">${ccKeys}</div><div class="wbcc-set__hint">共 ${kb(ccBytes)}</div></div>
      </div>
      <div class="wbcc-set__row"><div><div class="wbcc-set__label">清空 CC 积分缓存</div><div class="wbcc-set__hint">只删「wbcc.credits.cache」，下次读接口重新拉；不影响 WorkBuddy 数据。</div></div><button type="button" class="wbcc-btn" data-act="clear-credits-cache">清空缓存</button></div>
      <div class="wbcc-set__row"><div><div class="wbcc-set__label">导入 / 导出 / 清理会话数据</div><div class="wbcc-set__hint">这些在原生设置里。</div></div><button type="button" class="wbcc-btn" data-act="native">打开原生设置 ⌘,</button></div>`;
  };

  const pageAbout = () => `
      ${ART}
      <h3 class="wbcc-set__h">关于</h3>
      <div class="wbcc-set__row"><div class="wbcc-set__label">视觉参照</div><div class="wbcc-set__hint" style="margin:0;">Paper &amp; Ink / Claude Warm（linyushuo0818/paper-and-ink-workspace, MIT）</div></div>
      <div class="wbcc-set__row"><div class="wbcc-set__label">混搭</div><div class="wbcc-set__hint" style="margin:0;">客户端暖纸底 + Claude Code 终端工具行（● / ✻ / ⎿）</div></div>
      <div class="wbcc-set__row">
        <div class="wbcc-set__label">浅色色板</div>
        <div class="wbcc-swatches">
          <span class="wbcc-swatch" style="background:#F7F1E5" title="画布 #F7F1E5"></span>
          <span class="wbcc-swatch" style="background:#EFE6D6" title="侧栏 #EFE6D6"></span>
          <span class="wbcc-swatch" style="background:#FFFDF8" title="卡片 #FFFDF8"></span>
          <span class="wbcc-swatch" style="background:#3E2A1E" title="主墨 #3E2A1E"></span>
          <span class="wbcc-swatch" style="background:#AD4929" title="陶红 #AD4929"></span>
          <span class="wbcc-swatch" style="background:#D97757" title="珊瑚 #D97757"></span>
        </div>
      </div>
      <div class="wbcc-set__row">
        <div class="wbcc-set__label">深色色板</div>
        <div class="wbcc-swatches">
          <span class="wbcc-swatch" style="background:#2A1E16" title="画布 #2A1E16"></span>
          <span class="wbcc-swatch" style="background:#21170F" title="侧栏 #21170F"></span>
          <span class="wbcc-swatch" style="background:#37291F" title="卡片 #37291F"></span>
          <span class="wbcc-swatch" style="background:#F7F1E5" title="文字 #F7F1E5"></span>
          <span class="wbcc-swatch" style="background:#C6B49B" title="次墨 #C6B49B"></span>
          <span class="wbcc-swatch" style="background:#E9C883" title="暖金 #E9C883"></span>
        </div>
      </div>
      <p class="wbcc-set__foot">非官方项目 · 仅本机内存注入 · 还原：./tools/restore.sh；交接文档：.internal/AGENTS.md</p>`;

  /* 原生页说明：不放假控件，讲清里面有什么 + 直达按钮 */
  const NATIVE_INFO = {
    agents: ['智能体', '创建与管理自定义智能体、工作角色与工具权限。'],
    assistant: ['助理', '助理（Claw）入口与相关偏好设置。'],
    personalize: ['个性化', '界面语言、字体大小、回复风格等个性化选项。'],
    memory: ['记忆与进化', '长期记忆的查看、编辑与开关（IDENTITY / MEMORY / USER 等）。'],
    devices: ['设备连接', '手机端配对、远程设备与同步状态。'],
    apps: ['应用管理', '已安装应用、连接器与插件市场的管理。'],
    security: ['安全中心', '沙箱、权限、账号安全与登录设备管理。'],
    import: ['数据导入', '从其它工具或备份导入会话与数据。'],
    features: ['功能', 'WorkBuddy 全部功能开关的完整列表。'],
    help: ['获取帮助', '使用文档、反馈问题、更新日志与版本信息。'],
  };
  const pageNativeInfo = (k) => {
    const [name] = NATIVE_INFO[k] || ['设置'];
    return `
      ${ART}
      <h3 class="wbcc-set__h">${name}</h3>
      <div class="wbcc-set__row">
        <div><div class="wbcc-set__label">在 WorkBuddy 原生设置中打开「${name}」</div><div class="wbcc-set__hint">原生设置窗口以系统原生样式打开（不打皮肤），改完关掉即可。</div></div>
        <button type="button" class="wbcc-btn wbcc-btn--primary" data-act="native">打开原生设置 ⌘,</button>
      </div>`;
  };

  /* ---------- 19 栏导航（对照 dsh settings2 的清单） ---------- */
  const NAV = [
    ['基础', [['general', '通用'], ['appearance', '外观'], ['conversation', '对话流'], ['keys', '快捷键']]],
    ['账号', [['profile', '个人主页'], ['credits', '套餐与积分'], ['data', '数据管理']]],
    ['扩展', [['model', '模型'], ['agents', '智能体'], ['assistant', '助理'], ['personalize', '个性化'], ['memory', '记忆与进化'], ['devices', '设备连接'], ['apps', '应用管理']]],
    ['其他', [['security', '安全中心'], ['import', '数据导入'], ['features', '功能'], ['about', '关于'], ['help', '获取帮助']]],
  ];
  const ALL_TABS = NAV.reduce((a, g) => a.concat(g[1].map((x) => x[0])), []);

  const PAGES = { general: pageGeneral, appearance: pageAppearance, conversation: pageConversation, keys: pageKeys, profile: pageProfile, credits: pageCredits, data: pageData, model: pageModel, about: pageAbout };
  const bodyHTML = () => {
    try {
      if (PAGES[tab]) return PAGES[tab]();
      if (NATIVE_INFO[tab]) return pageNativeInfo(tab);
      return pageGeneral();
    } catch (e) {
      console.warn('[wbcc] settings render', e);
      return '<p class="wbcc-set__sub">这一页渲染出错，已记录在 console。</p>';
    }
  };

  /* ---------- 渲染 ---------- */
  const render = () => {
    let el = document.getElementById(ID);
    if (!el) {
      el = document.createElement('div');
      el.id = ID;
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', 'CC 皮肤设置');
      document.body.appendChild(el);
    }
    /* 重建 DOM 前记下两栏滚动位置，重建后恢复（否则点一个开关就滚回顶部） */
    const prevNav = el.querySelector('.wbcc-set__tabs');
    const prevMain = el.querySelector('.wbcc-set__main');
    const navScroll = prevNav ? prevNav.scrollTop : 0;
    const mainScroll = prevMain ? prevMain.scrollTop : 0;
    el.innerHTML = `
      <div class="wbcc-set__panel">
        <aside class="wbcc-set__nav">
          <span class="wbcc-set__kicker">PAPER &amp; INK</span>
          <h2 class="wbcc-set__title">设置</h2>
          <nav class="wbcc-set__tabs">
            ${NAV.map(([cap, items]) => `<div class="wbcc-set__cap">${cap}</div>` + items.map(([k, label]) => `<button type="button" class="wbcc-set__tab ${k === tab ? 'is-active' : ''}" data-tab="${k}">${label}</button>`).join('')).join('')}
          </nav>
          <div class="wbcc-set__nav-foot">
            <button type="button" class="wbcc-set__native" data-act="native">打开原生设置 ⌘,</button>
          </div>
        </aside>
        <section class="wbcc-set__main">
          <button type="button" class="wbcc-set__close" aria-label="关闭" data-act="close">×</button>
          ${bodyHTML()}
        </section>
      </div>`;
    const navEl = el.querySelector('.wbcc-set__tabs');
    const mainEl = el.querySelector('.wbcc-set__main');
    if (navEl) navEl.scrollTop = navScroll;
    if (mainEl) mainEl.scrollTop = mainScroll;
    el.onclick = onClick; /* 事件代理：整个弹层只绑一次（覆盖赋值幂等） */
  };

  const onInput = (e) => {
    const t = e.target;
    if (!t || !t.getAttribute) return;
    const kind = t.getAttribute('data-typo');
    if (kind === 'fs') {
      const fs = Math.min(20, Math.max(13.5, parseFloat(t.value) || TYPO_DEFAULT_FS));
      applyTypography(fs, undefined);
      const lbl = document.querySelector('#wbcc-settings [data-typo-val="fs"]');
      if (lbl) lbl.textContent = fs + 'px';
    } else if (kind === 'lh') {
      const lh = Math.min(2, Math.max(1.4, parseFloat(t.value) || TYPO_DEFAULT_LH));
      applyTypography(undefined, lh);
      const lbl = document.querySelector('#wbcc-settings [data-typo-val="lh"]');
      if (lbl) lbl.textContent = lh.toFixed(2);
    }
  };

  const onKey = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === ',' || e.code === 'Comma')) { e.preventDefault(); toggle(); return; }
    if (e.key === 'Escape' && open) { e.preventDefault(); close(); }
  };

  const onClick = (e) => {
    const el = e.target.closest('[data-act], [data-tab]');
    if (!el) { if (e.target && e.target.id === ID) close(); return; }
    const t = el.getAttribute('data-tab');
    if (t) { tab = t; render(); return; }
    const act = el.getAttribute('data-act');
    if (act === 'close') { close(); return; }
    if (act === 'native') { close(); try { window.__wbHostMenuCommand?.('menu.openSettings'); } catch (err) {} return; }
    if (act === 'goto-appearance') { tab = 'appearance'; render(); return; }
    if (act === 'mode-dsh') { switchSkin('dsh'); return; }
    if (act === 'mode-native') { switchSkin('native'); return; }
    if (act === 'mode-cc') { lsSet('wbcc.skin.mode', 'cc'); try { window.__wbccMode?.setMode?.('cc'); } catch (err) {} render(); return; }
    if (act === 'serif') { lsSet('wbcc.body.serif', lsGet('wbcc.body.serif', '1') !== '0' ? '0' : '1'); applySerif(); render(); return; }
    if (act === 'typo-reset') { applyTypography(TYPO_DEFAULT_FS, TYPO_DEFAULT_LH); render(); return; }
    if (act === 'credits-toggle') { lsSet('wbcc.credits.visible', lsGet('wbcc.credits.visible', '1') !== '0' ? '0' : '1'); try { window.__wbccCredits?.render?.(); } catch (err) {} render(); return; }
    if (act === 'width-reset') { try { window.__wbccResize?.reset?.(); } catch (err) {} render(); return; }
    if (act === 'credits-refresh') { try { window.__wbccCredits?.refresh?.(); } catch (err) {} setTimeout(render, 900); return; }
    if (act === 'sound-on') { lsSet('WORKBUDDY_TIP_SOUND_STYLE', 'default'); render(); return; }
    if (act === 'sound-off') { lsSet('WORKBUDDY_TIP_SOUND_STYLE', 'none'); render(); return; }
    if (act === 'sleep-toggle') { lsSet('CODEBUDDY_PREVENT_SLEEP', sleepKeyOn() ? 'off' : 'on'); render(); return; }
    if (act === 'filechanges') { const k = 'workbuddy.fileChanges.showDetails:' + (uid() || ''); lsSet(k, lsGet(k, 'true') === 'true' ? 'false' : 'true'); render(); return; }
    if (act === 'clear-credits-cache') { try { localStorage.removeItem('wbcc.credits.cache'); window.__wbccCreditsData = null; } catch (err) {} try { window.__wbccCredits?.refresh?.(); } catch (err) {} render(); return; }
    if (act && act.indexOf('bool-') === 0) { writeBoolKey(act.slice(5)); render(); return; }
    if (act && act.indexOf('tab-') === 0) {
      const k = act.slice(4);
      const cur = readTabPrefs();
      cur[k] = !tabOn(k, cur);
      lsSet('wbcc.sidebar.tabs', JSON.stringify(cur));
      try { window.__wbccHide?.apply?.(); } catch (err) {}
      render(); return;
    }
  };

  const openFn = () => {
    if (!root.hasAttribute('data-wbcc')) return;
    open = true;
    loadProfile();
    if (!ALL_TABS.includes(tab)) tab = 'general';
    render();
    document.addEventListener('keydown', onKey, true);
  };
  const close = () => {
    open = false;
    document.removeEventListener('keydown', onKey, true);
    document.getElementById(ID)?.remove();
  };
  const toggle = () => (open ? close() : openFn());

  /* ---------- 三向皮肤切换：直接读目标项目最新文件注入，不依赖守护进程 ----------
     dsh 目录不写死在代码里：apply.sh 注入时会按本机实际路径写 localStorage['wbcc.dsh.dir']（file:// URI，带结尾斜杠）；
     也可手动执行 localStorage.setItem('wbcc.dsh.dir', 'file:///path/to/workbuddy-skin-dsh/') 指定。 */
  const getDshDir = () => {
    try { return (localStorage.getItem('wbcc.dsh.dir') || '').trim(); } catch (e) { return ''; }
  };
  const fetchText = async (base, rel, optional) => {
    const r = await fetch(base + rel, { cache: 'no-store' });
    if (!r.ok) {
      if (optional) return '';
      throw new Error(rel + ' HTTP ' + r.status);
    }
    return r.text();
  };
  const runJsInPage = (code, label) => {
    new Function(code + '\n//# sourceURL=' + label)();
  };
  const cleanCcForLeave = () => {
    close();
    for (const k of Object.keys(window)) {
      if (k.startsWith('__wbcc') && window[k] && typeof window[k].destroy === 'function') {
        try { window[k].destroy(); } catch (e) {}
        try { window[k] = null; } catch (e) {}
      }
    }
    ['wb-cc-skin', 'wbcc-credits', 'wbcc-resize-handle', 'wbcc-settings'].forEach(id => document.getElementById(id)?.remove());
    document.querySelectorAll('[data-wbcc-hide]').forEach(el => el.removeAttribute('data-wbcc-hide'));
    document.documentElement.removeAttribute('data-wbcc');
    document.documentElement.removeAttribute('data-wbcc-serif');
    document.documentElement.style.removeProperty('--wbcc-body-fs');
    document.documentElement.style.removeProperty('--wbcc-body-lh');
    document.removeEventListener('input', onInput, true);
    document.body?.classList.remove('wbcc-resizing');
  };
  let switchingSkin = false;
  const switchSkin = async (target) => {
    if (switchingSkin) return;
    switchingSkin = true;
    try {
      if (target === 'native') {
        cleanCcForLeave();
        lsSet('wbcc.skin.mode', 'native');
        lsSet('wbds.skin.mode', 'native');
        document.documentElement.removeAttribute('data-wbskin');
        return;
      }
      // target === 'dsh'：先读齐 dsh 文件再清理 CC，避免读不到文件时掉进裸原生
      const DSH_DIR = getDshDir();
      if (!DSH_DIR || !/^file:\/\//.test(DSH_DIR)) {
        window.alert('还没记录 dsh 皮肤目录。\n\n请先在本机 CC 项目目录运行一次 ./tools/apply.sh cc（会自动写入路径），或在控制台执行：\nlocalStorage.setItem("wbcc.dsh.dir", "file:///你的路径/workbuddy-skin-dsh/")');
        return;
      }
      const baseUrl = DSH_DIR.endsWith('/') ? DSH_DIR : DSH_DIR + '/';
      const css = await fetchText(baseUrl, 'skin/main.css');
      const names = ['mode-sync.js', 'launch.js', 'ime-smooth.js', 'smooth-caret.js', 'hide.js', 'resize.js', 'archive.js', 'status.js', 'avatar.js', 'credits.js', 'settings2.js'];
      const codes = await Promise.all(names.map(n => fetchText(baseUrl, 'skin/' + n)));
      const avLocal = await fetchText(baseUrl, 'skin/avatar.local.js', true);

      cleanCcForLeave();
      lsSet('wbcc.skin.mode', 'native');
      lsSet('wbds.skin.mode', 'dsh');
      let st = document.getElementById('wb-dsh-skin');
      if (!st) { st = document.createElement('style'); st.id = 'wb-dsh-skin'; document.head.appendChild(st); }
      st.textContent = css;
      const avatarIdx = names.indexOf('avatar.js');
      codes.forEach((c, i) => {
        runJsInPage(c, 'dsh/' + names[i]);
        if (i === avatarIdx && avLocal) runJsInPage(avLocal, 'dsh/avatar.local.js');
      });
    } catch (err) {
      console.warn('[wbcc] switchSkin failed', err);
      if (!document.documentElement.hasAttribute('data-wbskin')) {
        lsSet('wbcc.skin.mode', 'cc');
        document.documentElement.setAttribute('data-wbcc', '');
        try { window.__wbccMode?.sync?.(); } catch (e) {}
      }
    } finally {
      switchingSkin = false;
    }
  };

  applySerif();
  applyTypography();
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('input', onInput, true);

  return {
    open: openFn,
    close,
    toggle,
    get isOpen() { return open; },
    destroy() {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('input', onInput, true);
      document.getElementById(ID)?.remove();
      root.removeAttribute('data-wbcc-serif');
      root.style.removeProperty('--wbcc-body-fs');
      root.style.removeProperty('--wbcc-body-lh');
      open = false;
    },
  };
})();
