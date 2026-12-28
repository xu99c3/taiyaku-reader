// ===== 通用小工具 =====
// 界面代码和安卓版、Windows 版基本是同一套
'use strict';

const $ = (s, root = document) => root.querySelector(s);
const APP_VERSION = '1.1';
const ORIGIN = location.origin;
const BASE = new URL('./', location.href).href;  // 程序所在的网址，例如 https://xxx.github.io/taiyaku-reader/

const A = window.Android;                        // 见 bridge.js
/** 手指操作的设备（手机、平板），和用鼠标的电脑有些地方要区别对待 */
const TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
const isNarrow = () => innerWidth < 760;

/** 把路径的每一段编码成网址可用的形式（日文、空格等） */
const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
/** 书里某个文件的网址 */
const bookUrl = (id, p) => `${BASE}books/${id}/x/${encPath(p)}`;

/** 把相对路径 href（相对于文件 base）变成从书根目录算起的路径，例如 ("EPUB/nav.xhtml", "text/ch1.xhtml#a") → ["EPUB/text/ch1.xhtml", "a"] */
function resolvePath(base, href) {
  const u = new URL(href, 'http://x/' + encPath(base));
  return [decodeURIComponent(u.pathname.slice(1)), decodeURIComponent(u.hash.slice(1))];
}

/** HTML 转义（书名等文字放进页面前要转义，防止里面的 < > 被当成标签） */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ----- 设置（保存在 localStorage，下次打开还在） -----
const DEF = { mode: 'both', font: 100, theme: 'light', peek: true, keepOn: false, line: 1.8, width: 860, side: '' };
const S = Object.assign({}, DEF, JSON.parse(localStorage.getItem('settings') || '{}'));
const saveS = () => localStorage.setItem('settings', JSON.stringify(S));

// ----- 每本书的阅读进度 -----
const getProg = (id) => JSON.parse(localStorage.getItem('prog:' + id) || 'null') ?? mem.meta.get(id)?.restoredProgress ?? null;
const setProg = (id, p) => localStorage.setItem('prog:' + id, JSON.stringify(p));

// ----- 提示条 -----
let toastTimer;
function toast(msg, ms = 2200) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

// ----- 弹出的对话框 -----
function openSheet(html, onReady) {
  $('#sheet').innerHTML = html;
  $('#sheet').classList.remove('hidden'); $('#mask').classList.remove('hidden');
  $('#sheet').scrollTop = 0;
  if (onReady) onReady($('#sheet'));
  $('#sheet').classList.toggle('typing', TOUCH && !!$('#sheet textarea'));   // 要打字时放到屏幕上方，不被键盘挡住
}
function closeSheet() { $('#sheet').classList.add('hidden'); $('#mask').classList.add('hidden'); }
const sheetOpen = () => !$('#sheet').classList.contains('hidden');

/** 节流：函数在 ms 毫秒内最多执行一次（滚动时保存进度用，免得太频繁） */
function throttle(fn, ms) {
  let t = 0, timer;
  return (...a) => {
    const now = Date.now();
    clearTimeout(timer);
    if (now - t > ms) { t = now; fn(...a); } else timer = setTimeout(() => { t = Date.now(); fn(...a); }, ms);
  };
}
