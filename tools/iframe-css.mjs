#!/usr/bin/env node
// 把 CC 皮肤样式注入到 WorkBuddy 的静态 iframe（markdown 文档预览 / miora 图片查看器 / OOPIF）
// 用法：node tools/iframe-css.mjs [cssFile]   （默认 skin/_iframe.css）
// 原理：这些 iframe 是独立 target（/json/list type=iframe），CDP 直连 Runtime.evaluate 注入 <style>。
// 局限：iframe 被关闭重建后需重跑（apply.sh 已自动调用）；主文档 CSS 无法跨源注入。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const REMOVE = process.argv.includes('--remove');
const cssFile = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(ROOT, 'skin', '_iframe.css');
const STYLE_ID = 'wbcc-frame-style';
const PORT = process.env.CDP_PORT || 9222;

const css = REMOVE ? '' : fs.readFileSync(cssFile, 'utf8');
const ts = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const frames = ts.filter((t) => t.type === 'iframe' && /127\.0\.0\.1:\d+\/static-html\//.test(t.url || '') && /(markdown|miora-viewer)/.test(t.url || ''));
if (!frames.length) { console.log('iframe-css: 没有可注入的文档 iframe（跳过）'); process.exit(0); }

let ok = 0;
for (const t of frames) {
  try {
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    let id = 0; const pend = new Map();
    const send = (m, p = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); } };
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    const expr = REMOVE ? `(() => {
      document.documentElement.removeAttribute('data-wbcc');
      document.getElementById(${JSON.stringify(STYLE_ID)})?.remove();
      return { removed: true };
    })()` : `(() => {
      const html = document.documentElement;
      if (html) html.setAttribute('data-wbcc', 'frame');
      let s = document.getElementById(${JSON.stringify(STYLE_ID)});
      if (!s) { s = document.createElement('style'); s.id = ${JSON.stringify(STYLE_ID)}; (document.head || html).appendChild(s); }
      if (s.textContent !== ${JSON.stringify(css)}) s.textContent = ${JSON.stringify(css)};
      return { injected: true, bytes: s.textContent.length, url: location.href.slice(0, 80) };
    })()`;
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 200));
    ok++;
    ws.close();
  } catch (e) {
    console.log('iframe-css: 注入失败', (t.url || '').slice(0, 70), '-', String(e).slice(0, 120));
  }
}
console.log(`✔ iframe-css 注入 ${ok}/${frames.length} 个文档 iframe（${css.length} 字节）`);
process.exit(0);
