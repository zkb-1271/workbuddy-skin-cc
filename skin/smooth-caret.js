/**
 * CC · 平滑滑行光标（skin/smooth-caret.js）
 *
 * 参考 GitHub 开源项目：
 * - dooovid/smooth-caret（Chrome 扩展，闭合 Shadow 浮层 + rAF 物理插值 + 滚动空间解耦）
 * - devmdeniz/SmoothCaret（BetterDiscord 插件，专门给 Slate [data-slate-editor] 做 macOS 式平滑光标）
 * - microsoft/vscode（cursorSmoothCaretAnimation，80ms 平滑过渡，大幅跳转暂停动画）
 * - 9ghtX/smooth-caret（遵循「原生输入行为是唯一事实来源，只画视觉跟随层」原则）
 *
 * 核心原则：绝不改 Selection / DOM 文本 / Slate 状态。原生选区仍是唯一事实来源；
 * 只用 Selection + Range.getClientRects() 读出原生光标位置，画一根随动滑行的浮层光标，
 * 浮层显示时才临时把原生 caret-color 置透明（藏/显严格同步，绝无双光标也绝不丢光标）。
 * 插值用「临界阻尼弹簧精确解」在 rAF 中推进：连续敲键中途改目标不丢速度、无 CSS transition 重启顿挫。
 * 空闲即停 rAF（不常驻 60fps 轮询），所有 DOM 几何读取都放在 rAF 里，事件回调零同步布局。
 */
try { window.__wbccSmoothCaret?.destroy?.(); } catch (e) { /* ignore */ }

window.__wbccSmoothCaret = (() => {
  const SC_ATTR = 'data-wbcc-sc';
  const OVERLAY_ID = 'wbcc-smooth-caret';
  let destroyed = false;
  let rafId = 0;
  let lastTs = 0;
  let snapNext = true;
  let blinkTimer = null;
  let shown = false;
  let activeEditor = null;
  let color = '#ad4929';
  let durationMs = 85; // 约 80ms 达到 95%，与 VS Code / Discord SmoothCaret 同档；可按手感调

  let pos = null; // { x, y, h }
  let vel = { x: 0, y: 0, h: 0 };
  let tgt = null;

  // 浮层（放 body，脱离输入框 overflow 裁剪）
  const bar = document.createElement('div');
  bar.id = OVERLAY_ID;
  bar.setAttribute('aria-hidden', 'true');
  bar.style.cssText = [
    'position:fixed', 'left:0', 'top:0', 'width:2px', 'height:20px', 'margin:0', 'padding:0',
    'border:0', 'border-radius:1px', 'background:' + color, 'opacity:0', 'visibility:hidden',
    'pointer-events:none', 'z-index:1000', 'box-shadow:none', 'transition:none',
    'will-change:transform', 'transform:translate3d(-20px,-20px,0)'
  ].join(';');
  document.body.appendChild(bar);

  // 轻量 CSS：浮层可见时藏原生光标（仅作用当前编辑器 4 个子节点），静止后柔和闪烁
  const styleEl = document.createElement('style');
  styleEl.id = 'wbcc-smooth-caret-style';
  styleEl.textContent = `
    :root[data-wbcc] [data-slate-editor][data-wbcc-sc="1"],
    :root[data-wbcc] [data-slate-editor][data-wbcc-sc="1"] * {
      caret-color: transparent !important;
    }
    #${OVERLAY_ID}[data-blink="1"] {
      animation: wbccSmoothCaretBlink 1.24s infinite;
    }
    @keyframes wbccSmoothCaretBlink {
      0% { opacity: 1; animation-timing-function: cubic-bezier(0.37, 0, 0.63, 1); }
      50% { opacity: 0.15; animation-timing-function: cubic-bezier(0.37, 0, 0.63, 1); }
      100% { opacity: 1; }
    }
  `;
  document.head.appendChild(styleEl);

  const skinOn = () => document.documentElement.hasAttribute('data-wbcc') &&
    document.documentElement.getAttribute('data-wbskin') !== 'dsh';

  const isVisibleEl = (el) => {
    if (!el || !el.isConnected) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
  };

  const findActiveEditor = () => {
    const ae = document.activeElement;
    if (!ae) return null;
    const ed = (ae.getAttribute && ae.getAttribute('data-slate-editor') === 'true' && ae.getAttribute('contenteditable') === 'true')
      ? ae
      : ae.closest?.('[data-slate-editor][contenteditable="true"]');
    if (!ed || !(ed === document.activeElement || ed.contains(document.activeElement))) return null;
    return isVisibleEl(ed) ? ed : null;
  };

  const firstNonEmptyRect = (ranges, minH) => {
    if (!ranges) return null;
    for (let i = 0; i < ranges.length; i++) {
      const q = ranges[i];
      if (q && q.height >= (minH || 2) && (q.width > 0 || q.left !== 0)) return q;
    }
    return null;
  };

  function measureCaretRect(ed) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.focusNode) return null;
    // 拼音组合期间部分 IME 会把选区扩成「选中当前拼音串」：此时选区 focus 端就是拼音末尾，
    // 照常跟随焦点端，让光标随拼音增长和候选字替换连续滑行；普通鼠标拖选非折叠态才交还原生光标。
    const composing = !!window.__wbccImeSmooth?.isComposing?.();
    if (!sel.isCollapsed && !composing) return null;
    const fn = sel.focusNode, off = sel.focusOffset;
    if (fn !== ed && !ed.contains(fn)) return null;

    // 1) 直接读折叠 Range 的 rect
    try {
      const r = document.createRange();
      r.setStart(fn, off);
      r.collapse(true);
      const rr = firstNonEmptyRect(r.getClientRects(), 2);
      if (rr) return { x: rr.left, y: rr.top, h: rr.height };
    } catch (e) { /* ignore */ }

    // 2) 相邻字符探测（处理 <br>、行尾空格、换行边界处 Range rect 为空）
    if (fn.nodeType === Node.TEXT_NODE) {
      const text = fn.textContent || '';
      // 前一个字符右缘
      if (off > 0) {
        const prevLen = text.charCodeAt(off - 1) >= 0xDC00 && text.charCodeAt(off - 1) <= 0xDFFF && off >= 2 ? 2 : 1;
        try {
          const p = document.createRange();
          p.setStart(fn, off - prevLen); p.setEnd(fn, off);
          const r = firstNonEmptyRect(p.getClientRects(), 2);
          if (r) return { x: r.right, y: r.top, h: r.height };
        } catch (e) { /* ignore */ }
      }
      // 后一个字符左缘
      if (off < text.length) {
        const nextLen = text.charCodeAt(off) >= 0xD800 && text.charCodeAt(off) <= 0xDBFF && off + 1 < text.length ? 2 : 1;
        try {
          const p = document.createRange();
          p.setStart(fn, off); p.setEnd(fn, off + nextLen);
          const r = firstNonEmptyRect(p.getClientRects(), 2);
          if (r) return { x: r.left, y: r.top, h: r.height };
        } catch (e) { /* ignore */ }
      }
    }

    // 3) 元素节点（如空 <p> 或紧邻行内 chip）：看相邻子节点 rect 或块容器左缘
    const block = (fn.nodeType === 1 && fn.closest?.('[data-slate-node="element"]')) ||
      (fn.nodeType === 1 ? fn : fn.parentElement?.closest?.('[data-slate-node="element"]')) || ed;
    const kids = fn.nodeType === 1 ? fn.childNodes : null;
    if (kids) {
      const before = kids[off - 1], after = kids[off];
      const rectOf = (n) => {
        if (!n) return null;
        if (n.nodeType === 1 && !(n.getAttribute && n.getAttribute('data-slate-leaf') === 'true')) {
          const b = n.getBoundingClientRect();
          if (b.height > 2) return b;
        }
        return null;
      };
      const bAfter = rectOf(after), bBefore = rectOf(before);
      if (bAfter) return { x: bAfter.left, y: bAfter.top, h: bAfter.height };
      if (bBefore) return { x: bBefore.right, y: bBefore.top, h: bBefore.height };
    }
    try {
      const bb = block.getBoundingClientRect();
      const cs = getComputedStyle(block);
      const lh = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 15.5) * 1.65;
      const pl = parseFloat(cs.paddingLeft) || 0;
      return { x: bb.left + pl, y: bb.top, h: lh };
    } catch (e) { return null; }
  }

  const normalizeTarget = (raw) => {
    if (!raw || !(raw.h > 0)) return null;
    const fs = activeEditor ? (parseFloat(getComputedStyle(activeEditor).fontSize) || 15.5) : 15.5;
    const h = Math.max(fs * 1.1, Math.min(raw.h, fs * 1.5));
    const y = raw.y + (raw.h - h) / 2;
    return { x: Math.round(raw.x * 2) / 2, y: Math.round(y * 10) / 10, h: Math.round(h * 10) / 10 };
  };

  function setShown(v) {
    if (shown === v) {
      if (v) bar.style.opacity = '1';
      return;
    }
    shown = v;
    bar.style.visibility = v ? 'visible' : 'hidden';
    if (v) bar.style.opacity = '1';
    if (!v) {
      bar.style.opacity = '0';
      bar.removeAttribute('data-blink');
      if (blinkTimer) { clearTimeout(blinkTimer); blinkTimer = null; }
      document.querySelectorAll('[' + SC_ATTR + ']').forEach(el => el.removeAttribute(SC_ATTR));
      if (activeEditor) { try { activeEditor.removeAttribute(SC_ATTR); } catch (e) {} }
    } else if (activeEditor) {
      try { bar.style.background = color; } catch (e) {}
    }
  }

  function applyPos() {
    bar.style.transform = `translate3d(${pos.x - 1}px, ${pos.y}px, 0)`;
    bar.style.height = `${pos.h}px`;
    if (activeEditor && activeEditor.getAttribute(SC_ATTR) !== '1') {
      document.querySelectorAll('[' + SC_ATTR + ']').forEach(el => { if (el !== activeEditor) el.removeAttribute(SC_ATTR); });
      activeEditor.setAttribute(SC_ATTR, '1');
    }
    setShown(true);
  }

  // 临界阻尼弹簧精确解（与 dooovid/smooth-caret 同模型）：retarget 时保留速度，连续敲键不顿挫
  function springStep(dtSec) {
    const dur = Math.max(0.02, durationMs / 1000);
    const w = 4.74 / dur;
    for (const k of ['x', 'y', 'h']) {
      const x0 = pos[k] - tgt[k];
      const v0 = vel[k];
      const e = Math.exp(-w * dtSec);
      const x1 = (x0 + (v0 + w * x0) * dtSec) * e;
      const v1 = (v0 - w * (v0 + w * x0) * dtSec) * e;
      pos[k] = tgt[k] + x1;
      vel[k] = v1;
    }
  }

  const settled = () => (
    Math.abs(pos.x - tgt.x) < 0.05 && Math.abs(pos.y - tgt.y) < 0.05 && Math.abs(pos.h - tgt.h) < 0.05 &&
    Math.abs(vel.x) < 3 && Math.abs(vel.y) < 3 && Math.abs(vel.h) < 3
  );

  function tick(now) {
    rafId = 0;
    if (destroyed) return;
    const dt = lastTs ? Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000)) : 0.016;
    lastTs = now;

    const ed = findActiveEditor();
    if (!skinOn() || !ed) {
      activeEditor = ed || activeEditor;
      pos = null; vel = { x: 0, y: 0, h: 0 };
      setShown(false);
      activeEditor = ed;
      return;
    }
    if (ed !== activeEditor) {
      if (activeEditor) { try { activeEditor.removeAttribute(SC_ATTR); } catch (e) {} }
      activeEditor = ed;
      try { color = getComputedStyle(ed).caretColor || color; } catch (e) {}
      pos = null; // 换编辑器首帧直接落位
    }
    if (document.hidden) {
      pos = null;
      setShown(false);
      return; // 窗口不可见时 rAF 会停，恢复可见后由事件触发重排
    }

    const next = normalizeTarget(measureCaretRect(ed));
    if (!next) {
      pos = null;
      setShown(false);
      return;
    }
    tgt = next;

    if (!pos || snapNext) {
      pos = { ...tgt };
      vel = { x: 0, y: 0, h: 0 };
      snapNext = false;
      restartBlinkTimer();
    } else {
      const dx = tgt.x - pos.x, dy = tgt.y - pos.y;
      // 大幅跳跃（点远位置、Ctrl+End、跨多行跳转）直接落位，不让光标横穿屏幕飞行
      if (Math.hypot(dx, dy) > 180 || Math.abs(dy) > 60) {
        pos = { ...tgt };
        vel = { x: 0, y: 0, h: 0 };
        restartBlinkTimer();
      } else if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05 || Math.abs(tgt.h - pos.h) > 0.05) {
        if (bar.getAttribute('data-blink')) bar.removeAttribute('data-blink');
        if (blinkTimer) { clearTimeout(blinkTimer); blinkTimer = null; }
        springStep(dt);
      }
    }

    applyPos();
    if (!settled() && durationMs > 0) {
      rafId = requestAnimationFrame(tick);
    } else {
      if (pos && tgt) pos = { ...tgt };
      applyPos();
      restartBlinkTimer();
    }
  }

  function restartBlinkTimer() {
    if (blinkTimer) clearTimeout(blinkTimer);
    blinkTimer = setTimeout(() => {
      blinkTimer = null;
      if (shown && !rafId && !destroyed) bar.setAttribute('data-blink', '1');
    }, 650);
  }

  function schedule(snap = false) {
    if (destroyed) return;
    if (snap) snapNext = true;
    if (blinkTimer) { clearTimeout(blinkTimer); blinkTimer = null; }
    if (bar.getAttribute('data-blink')) bar.removeAttribute('data-blink');
    if (!rafId) { lastTs = 0; rafId = requestAnimationFrame(tick); }
  }

  const onScroll = () => schedule(true); // 滚动时跟文字刚性移动，不滑行
  const onBlur = () => {
    setTimeout(() => { if (!destroyed) schedule(true); }, 0);
  };

  const htmlObserver = new MutationObserver(() => schedule(true));
  htmlObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-wbcc', 'data-wbskin'] });

  document.addEventListener('selectionchange', onSelChange, true);
  document.addEventListener('input', onInput, true);
  document.addEventListener('compositionstart', onComp, true);
  document.addEventListener('compositionupdate', onComp, true);
  document.addEventListener('compositionend', onComp, true);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKey, true);
  document.addEventListener('focusin', onFocus, true);
  document.addEventListener('focusout', onBlur, true);
  document.addEventListener('pointerup', onKey, true);
  document.addEventListener('visibilitychange', onVis, true);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onScroll, true);
  window.addEventListener('blur', onBlur);

  function onSelChange() { schedule(false); }
  function onInput() { schedule(false); }
  function onComp() { schedule(false); }
  function onKey(e) { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.type !== 'keydown') schedule(false); }
  function onFocus(e) { schedule(!!activeEditor && e.target !== activeEditor); }
  function onVis() { if (!document.hidden) schedule(true); }

  return {
    isActive: () => shown && skinOn() && !destroyed,
    getPos: () => (pos ? { ...pos } : null),
    getTarget: () => (tgt ? { ...tgt } : null),
    setDuration: (ms) => { durationMs = Math.max(0, Math.min(300, Number(ms) || 0)); if (durationMs === 0) schedule(true); return durationMs; },
    getDuration: () => durationMs,
    refresh: () => schedule(true),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (blinkTimer) clearTimeout(blinkTimer);
      htmlObserver.disconnect();
      document.removeEventListener('selectionchange', onSelChange, true);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('compositionstart', onComp, true);
      document.removeEventListener('compositionupdate', onComp, true);
      document.removeEventListener('compositionend', onComp, true);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('keyup', onKey, true);
      document.removeEventListener('focusin', onFocus, true);
      document.removeEventListener('focusout', onBlur, true);
      document.removeEventListener('pointerup', onKey, true);
      document.removeEventListener('visibilitychange', onVis, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll, true);
      window.removeEventListener('blur', onBlur);
      document.querySelectorAll('[' + SC_ATTR + ']').forEach(el => el.removeAttribute(SC_ATTR));
      bar.remove();
      styleEl.remove();
    }
  };
})();
