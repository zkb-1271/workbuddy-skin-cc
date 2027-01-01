/**
 * CC · 输入法打字丝滑模块（学习自 zai-org/ZCode 的 TextContentPlugin IME 发布策略）
 *
 * ZCode 源码做法：拼音 composition 期间候选文字只留在编辑器内部，不向外层 React 草稿 owner
 * 发布 onChange，发送按钮只订阅布尔「有无文字」；等 compositionend 之后下一帧才一次性发布。
 *
 * 皮肤侧落地：拼音组合期间（compositionstart → compositionend），皮肤自身的副作用
 * （侧栏状态/归档扫描、hide.js 标记补挂、2~3s 轮询布局读取）一律通过 defer(fn) 暂缓并去重，
 * 在 compositionend 之后合并执行一次；同时给 <html> 打 data-wbcc-ime="1" 配合 CSS 冻结输入框过渡。
 */
try { window.__wbccImeSmooth?.destroy?.(); } catch (e) { /* ignore */ }

window.__wbccImeSmooth = (() => {
  const IME_ATTR = 'data-wbcc-ime';
  let composing = false;
  let composingTarget = null;
  let flushRaf = 0;
  let flushTimer = null;
  let safetyTimer = null;
  let destroyed = false;
  const pending = new Set();
  const statsObj = { compositions: 0, deferredCalls: 0, flushes: 0, flushCallbacks: 0 };

  const skinOn = () => document.documentElement.hasAttribute('data-wbcc');

  const runFlush = () => {
    if (flushRaf) { cancelAnimationFrame(flushRaf); flushRaf = 0; }
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (composing || destroyed) return;
    if (!pending.size) return;
    const list = Array.from(pending);
    pending.clear();
    statsObj.flushes += 1;
    for (const fn of list) {
      try { fn(); statsObj.flushCallbacks += 1; } catch (e) { /* ignore */ }
    }
  };

  const scheduleFlush = () => {
    if (flushRaf) cancelAnimationFrame(flushRaf);
    if (flushTimer) clearTimeout(flushTimer);
    flushRaf = requestAnimationFrame(runFlush);
    // 后台窗口 rAF 会被浏览器暂停，短定时器兜底确保组合结束后工作一定收尾
    flushTimer = setTimeout(runFlush, 90);
  };

  const finish = () => {
    if (!composing) return;
    composing = false;
    composingTarget = null;
    if (safetyTimer) { clearTimeout(safetyTimer); safetyTimer = null; }
    document.documentElement.removeAttribute(IME_ATTR);
    // Chrome 在 compositionend 前已处理 input；Safari 可能在随后处理，下一帧 + 定时器兜底对齐 ZCode 做法
    scheduleFlush();
  };

  const begin = (e) => {
    if (destroyed || !e.target) return;
    const el = e.target;
    if (!(el.isContentEditable || /^(INPUT|TEXTAREA)$/.test(el.tagName))) return;
    composing = true;
    composingTarget = el;
    statsObj.compositions += 1;
    if (skinOn()) document.documentElement.setAttribute(IME_ATTR, '1');
    if (safetyTimer) clearTimeout(safetyTimer);
    // 极端情况下 compositionend 丢失，30s 自动复位防状态卡死
    safetyTimer = setTimeout(() => {
      safetyTimer = null;
      composing = false;
      document.documentElement.removeAttribute(IME_ATTR);
      scheduleFlush();
    }, 30000);
  };

  const onWinBlur = () => {
    if (!composing) return;
    setTimeout(() => {
      if (composing && document.activeElement !== composingTarget) finish();
    }, 250);
  };

  document.addEventListener('compositionstart', begin, true);
  document.addEventListener('compositionend', finish, true);
  window.addEventListener('blur', onWinBlur);

  return {
    isComposing: () => composing && skinOn(),
    /* 返回 true 表示已接管（组合期间收入队列去重，调用方本次不要再执行）；非组合态返回 false */
    defer: (fn) => {
      if (!composing || !skinOn() || destroyed) return false;
      statsObj.deferredCalls += 1;
      if (typeof fn === 'function') pending.add(fn);
      return true;
    },
    flushNow: runFlush,
    stats: () => ({ ...statsObj, composing, pendingCount: pending.size, attr: document.documentElement.getAttribute(IME_ATTR) }),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      document.removeEventListener('compositionstart', begin, true);
      document.removeEventListener('compositionend', finish, true);
      window.removeEventListener('blur', onWinBlur);
      if (flushRaf) cancelAnimationFrame(flushRaf);
      if (flushTimer) clearTimeout(flushTimer);
      if (safetyTimer) clearTimeout(safetyTimer);
      pending.clear();
      composing = false;
      document.documentElement.removeAttribute(IME_ATTR);
    },
  };
})();
