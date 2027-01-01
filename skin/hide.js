/**
 * WorkBuddy · CC 皮肤 · 精简界面（把 dsh 用户逐张截图要求删掉的东西全部学过来）
 *
 * 做法同 dsh hide.js：只给目标元素打 data-wbcc-hide 属性，由 CSS 统一 display:none；
 * React 重渲染换节点后由 MutationObserver（120ms 防抖）+ 2s 兜底轮询自动补标记。
 * 不删 DOM、不重建节点，避免 observer 死循环；切原生摘掉 data-wbcc 即全部恢复。
 *
 * 隐藏清单（对照 dsh 最近记录）：
 *   主窗口 · 侧栏顶部「筛选」漏斗、内容区右上「分享」
 *   主窗口 · 整块底部用户区 .conversation-list-footer（设置入口改用积分条里的「设置」+ ⌘⇧,）
 *   主窗口 · 输入区免责声明「内容由 AI 生成，请核实重要信息」
 *   主窗口 · 回复末尾的「下一步建议」气泡（按形状识别，模型生成的文案没法按文本命中）
 *   主窗口 · 页脚「AI 生成内容辅决策…」「仅显示最近 N 条（共 M 条）」等小字
 *   主窗口 · 侧栏六个入口按 localStorage['wbcc.sidebar.tabs'] 开关（默认沿用 dsh 取舍）
 *   （首页推荐任务/推荐列表、功能引导气泡、悬停预览卡、引用来源上方小字由 main.css 直接隐藏）
 */
try { window.__wbccHide?.destroy?.(); } catch (e) { console.warn('[wbcc] teardown failed', e); }

window.__wbccHide = (() => {
  const ATTR = 'data-wbcc-hide';
  const root = document.documentElement;

  /* 六个入口开关：默认 = dsh 的取舍（只留 新建任务 / 定时任务 / 发现） */
  const LS_TABS = 'wbcc.sidebar.tabs';
  const TAB_DEFS = [
    { key: 'new', match: '新建任务', def: 1, lock: true },
    { key: 'assistant', match: '助理', def: 0 },
    { key: 'experts', match: '专家', def: 0 },
    { key: 'cron', match: '定时任务', def: 1 },
    { key: 'library', match: '资料库', def: 0 },
    { key: 'discover', match: '发现', def: 1 },
    { key: 'more', match: '更多', def: 0 },
  ];
  const defaultTabs = () => Object.fromEntries(TAB_DEFS.map((d) => [d.key, d.def]));
  const readTabs = () => {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(LS_TABS) || 'null'); } catch (e) { raw = null; }
    return { ...defaultTabs(), ...(raw && typeof raw === 'object' ? raw : {}) };
  };

  const SEL_HIDE = [
    '.conversation-list-topbar button[aria-label="筛选"]',
    '.workbuddy-topbar button[aria-label="分享"]',
    '.conversation-list-footer',
    '.conversation-input-area__disclaimer',
  ];

  const mark = (el) => {
    if (el && el.getAttribute(ATTR) !== '1') el.setAttribute(ATTR, '1');
  };
  const unmark = (el) => {
    if (el && el.getAttribute(ATTR) === '1') el.removeAttribute(ATTR);
  };

  const apply = () => {
    if (!root.hasAttribute('data-wbcc')) return;

    /* 侧栏入口开关（成对 add/remove，开关关掉后能回来） */
    const tabs = readTabs();
    for (const el of document.querySelectorAll('.conversation-list-tab-button')) {
      const t = (el.innerText || '').trim();
      const def = TAB_DEFS.find((d) => t.startsWith(d.match));
      if (!def) continue;
      if (def.lock || tabs[def.key]) unmark(el);
      else mark(el);
    }

    /* 回复末尾「下一步建议」气泡：按形状认（2~5 个子项，全是带 svg 箭头的可点块，
       文字 1~90 字，圆角 ≥16；整组文字 ≤400 且不含代码块/表格/图片/产物卡片） */
    const list = document.querySelector('.cr-message-list');
    const lastMsg = list && list.lastElementChild;
    if (lastMsg) {
      for (const box of lastMsg.querySelectorAll('div')) {
        if (box.children.length < 2 || box.children.length > 5) continue;
        const kids = [...box.children];
        const ok = kids.every((k) => {
          const txt = (k.textContent || '').trim();
          if (txt.length < 1 || txt.length > 90) return false;
          if (!k.querySelector('svg')) return false;
          if (!k.matches('button, a, [role="button"]') && getComputedStyle(k).cursor !== 'pointer') return false;
          return parseFloat(getComputedStyle(k).borderRadius) >= 16;
        });
        if (!ok) continue;
        if ((box.textContent || '').trim().length > 400) continue;
        if (box.querySelector('pre, table, img, [class*="artifact"]')) continue;
        mark(box);
      }
    }

    /* 按选择器 */
    for (const sel of SEL_HIDE) {
      for (const el of document.querySelectorAll(sel)) mark(el);
    }

    /* 本地 Markdown 文件卡（AGENTS.md 等）：打标换暖纸文档图标（换掉冷青 M 图标） */
    for (const card of document.querySelectorAll('.artifact-slot-panel__card')) {
      const title = (card.querySelector('.artifact-slot-panel__card-title')?.textContent || '').trim();
      if (/\.md$/i.test(title)) {
        if (!card.hasAttribute('data-wbcc-md-card')) card.setAttribute('data-wbcc-md-card', '1');
      } else if (card.hasAttribute('data-wbcc-md-card')) {
        card.removeAttribute('data-wbcc-md-card');
      }
    }

    /* 页脚「AI 生成内容辅决策…」「仅显示最近 N 条（共 M 条）」及其分隔符 */
    for (const foot of document.querySelectorAll('[class*="finished-footer"], [class*="_feedback_"]')) {
      let hit = false;
      for (const el of foot.children) {
        const t = (el.textContent || '').trim();
        if (!t || t.length > 120) continue;
        if (/AI\s*生成内容|人工复核|辅决策/.test(t)
          || /^仅显示最近\s*\d+\s*条[（(]共\s*\d+\s*条[)）]$/.test(t)) {
          mark(el);
          hit = true;
        }
      }
      if (hit) {
        for (const el of foot.children) {
          if (!el.hasAttribute(ATTR) && (el.textContent || '').trim() === '|') mark(el);
        }
      }
    }

    /* 「最近」「分组」题注小插图：最近=灯泡幼苗（--wbcc-art-bulb），分组=手捧星球（--wbcc-art-planet）。
       插入真实 DOM <span> 并用 CSS 变量背景（自动随浅/深主题换 -l/-d PNG，保留原画笔触）；
       不用 ::before 伪元素背景图（动态换肤偶发不重绘）。幂等插入，MutationObserver 不会死循环。 */
    const secIconDefs = [
      ['.conversation-section-label.conversation-section-label-tasks', 'wbcc-sec-icon--recent'],
      ['.conversation-section-label.conversation-section-label-groups', 'wbcc-sec-icon--groups'],
    ];
    for (const [sel, mod] of secIconDefs) {
      for (const lbl of document.querySelectorAll(sel)) {
        lbl.querySelectorAll(':scope > .wbcc-groups-icon').forEach((el) => el.remove());
        let ic = lbl.querySelector(':scope > .wbcc-sec-icon');
        if (!ic) {
          ic = document.createElement('span');
          ic.setAttribute('aria-hidden', 'true');
          lbl.insertBefore(ic, lbl.firstChild);
        } else if (lbl.firstElementChild !== ic) {
          lbl.insertBefore(ic, lbl.firstChild);
        }
        const cls = 'wbcc-sec-icon ' + mod;
        if (ic.className !== cls) ic.className = cls;
      }
    }

    /* 首页 H1 宽度贴合输入框（用户：「纯英文」「至少和对话框一样宽，整体那么大」）：
       固定英文句 What should we build in Claude Code?，按输入框实际像素宽计算字号写 --wbcc-home-h1-fs。 */
    const homeH1 = document.querySelector('.wb-home-route .wb-home-header__title');
    if (homeH1) {
      const hr = homeH1.getBoundingClientRect();
      const composer = document.querySelector('.wb-home-route .wb-home-composer .cr-input-container')
        || document.querySelector('.wb-home-route .wb-home-composer');
      const cw = composer ? composer.getBoundingClientRect().width : 0;
      const targetW = (cw >= 200 && cw < 1800) ? cw : (hr.width >= 200 ? hr.width : 0);
      if (targetW > 0) {
        try {
          const cctx = homeMeasureCtx || (homeMeasureCtx = document.createElement('canvas').getContext('2d'));
          const fam = getComputedStyle(homeH1).fontFamily || '"Anthropic Serif", Georgia, serif';
          cctx.font = '500 48px ' + fam;
          const text = 'What should we build in Claude Code?';
          const rawW = cctx.measureText(text).width - 0.015 * 48 * (text.length - 1);
          if (rawW > 50) {
            const fs = Math.round(Math.min(60, Math.max(32, (targetW * 1.01) / rawW * 48)) * 10) / 10;
            const cur = parseFloat(homeH1.style.getPropertyValue('--wbcc-home-h1-fs')) || 0;
            if (Math.abs(cur - fs) > 0.2) homeH1.style.setProperty('--wbcc-home-h1-fs', fs + 'px');
          }
        } catch (e) { /* ignore */ }
      }
    }

  };

  let homeMeasureCtx = null;
  let timer = null;
  const schedule = () => {
    if (window.__wbccImeSmooth?.defer(apply)) return;
    if (timer) return;
    timer = setTimeout(() => { timer = null; apply(); }, 120);
  };

  apply();

  /* 输入框（.cr-input-container）内部的字符/DOM 变化不触发全页 hide 扫描；不监听 characterData
     （IME composition 逐字母改写 characterData 极密），组合期间 defer 到 compositionend 后合并执行 */
  const inComposer = (n) => {
    const el = n && n.nodeType === 1 ? n : (n && n.parentElement);
    return !!(el && el.closest && el.closest('.cr-input-container, .cr-input-box'));
  };
  const obs = new MutationObserver((records) => {
    if (records && records.length && records.every((r) => inComposer(r.target))) return;
    schedule();
  });
  obs.observe(document.body, { childList: true, subtree: true });
  const interval = setInterval(() => { if (!window.__wbccImeSmooth?.isComposing()) apply(); }, 2000);

  /* 排队面板：发出一条消息后 native 不重置滚动，第一条会被裁成一条缝（用户截图实锤）。
     监听子项数量变化，一旦减少就把 content 滚回顶部。 */
  let prevQueueCount = -1;
  const syncQueueFade = () => {
    const c = document.querySelector('.conversation-message-queue-content');
    if (!c) return;
    const q = c.closest('.conversation-message-queue') || c.parentElement;
    if (!q) return;
    const more = c.scrollHeight > c.clientHeight + 4;
    if (more) q.setAttribute('data-wbcc-q-scroll', '1');
    else q.removeAttribute('data-wbcc-q-scroll');
  };
  const queueInterval = setInterval(() => {
    const c = document.querySelector('.conversation-message-queue-content');
    if (!c) { prevQueueCount = -1; return; }
    const n = c.childElementCount;
    if (prevQueueCount > 0 && n < prevQueueCount && c.scrollTop > 0) c.scrollTop = 0;
    prevQueueCount = n;
    syncQueueFade();
  }, 300);

  /* 设置页改完侧栏入口开关（同窗口 localStorage 不触发 storage，settings.js 会直接调 apply） */
  const onStorage = (e) => { if (e.key === null || e.key === LS_TABS) schedule(); };
  window.addEventListener('storage', onStorage);

  return {
    apply,
    tabs: readTabs,
    count: () => document.querySelectorAll(`[${ATTR}]`).length,
    destroy() {
      obs.disconnect();
      clearInterval(interval);
      clearInterval(queueInterval);
      clearTimeout(timer);
      window.removeEventListener('storage', onStorage);
      document.querySelectorAll(`[${ATTR}]`).forEach((el) => el.removeAttribute(ATTR));
      document.querySelectorAll('[data-wbcc-md-card]').forEach((el) => el.removeAttribute('data-wbcc-md-card'));
      document.querySelectorAll('[data-wbcc-q-scroll]').forEach((el) => el.removeAttribute('data-wbcc-q-scroll'));
      document.querySelectorAll('.wbcc-sec-icon, .wbcc-groups-icon').forEach((el) => el.remove());
      document.querySelectorAll('.wb-home-route .wb-home-header__title').forEach((el) => el.style.removeProperty('--wbcc-home-h1-fs'));
    },
  };
})();
