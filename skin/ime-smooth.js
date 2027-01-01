/**
 * CC · 输入法打字丝滑模块（学习 ZCode：让文字与原生光标按帧连续更新，无组合边界卡顿）
 *
 * 实测结论（CDP Trace + CPU Profiler 复现真实 IME 组合）：
 * - 打字顿感集中在组合边界 compositionstart / compositionend，而非 compositionupdate（后者仅 ~1ms）。
 *   边界处 Slate/React 会读 selection.isCollapsed / toSlateRange 触发强制同步 Layout + UpdateLayoutTree，
 *   在 3000+ layout 对象页面上单次 Layout 高达 70~130ms、UpdateLayoutTree 偶发 120~510ms，导致文字成块蹦出、
 *   原生光标「丨」跳变；同时 render-diag / imeDiag 在每次 composition 事件里序列化并走 IPC 写调试日志。
 *
 * 本模块落地（不碰 Slate 内部状态、不发合成 composition 事件，绝对安全）：
 * 1) 用官方开关 window.__RENDER_DIAG_ENABLED = false 关掉 render-diag / imeDiag / convert-diag 调试日志；
 * 2) 拼音组合期间皮肤自身的副作用（侧栏扫描、归档、hide.js 补挂、轮询）通过 defer(fn) 去重挂起，
 *    compositionend 后 rAF 合并执行一次；
 * 3) 不再在每个音节边界往 <html> 写/删 data-wbcc-ime 属性，避免触发根级样式失效；过渡冻结与
 *    layout/style containment 由 main.css 常驻实现。
 */
try { window.__wbccImeSmooth?.destroy?.(); } catch (e) { /* ignore */ }

window.__wbccImeSmooth = (() => {
  const IME_ATTR = 'data-wbcc-ime';
  try { window.__RENDER_DIAG_ENABLED = false; } catch (e) { /* ignore */ }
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
    if (safetyTimer) clearTimeout(safetyTimer);
    // 极端情况下 compositionend 丢失，30s 自动复位防状态卡死
    safetyTimer = setTimeout(() => {
      safetyTimer = null;
      composing = false;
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
