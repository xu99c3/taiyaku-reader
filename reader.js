// ===== 阅读器（EPUB / TXT） =====
// 一次显示一章：章节网页放进 <iframe id="frame">，加载完后：
//   注入样式 → 中日识别（bilingual.js）→ 按设置切换模式 → 跳到上次读到的位置。
'use strict';

const R = { m: null, ch: 0, doc: null, leafs: [], txt: null, kind: '' };
const frame = $('#frame');
const MODES = {
  both: { ic: '📖', name: '中日对照', sub: '日文原文下面跟着中文（和原书一样）', tag: '中日' },
  side: { ic: '◫', name: '左右并排', sub: '左边日文、右边中文（横屏更好看）', tag: '左右' },
  zh: { ic: '中', name: '只看中文', sub: '隐藏日文。点一段可临时看日文原文', tag: '中' },
  ja: { ic: 'あ', name: '只看日文', sub: '隐藏中文。点一段可临时看中文翻译', tag: '日' },
};

/** 打开 EPUB 或 TXT */
async function openFlow(m) {
  R.m = m; R.kind = m.type;
  loadNotes(m.id);
  if (m.type === 'txt') {
    R.txt = await loadTxt(m);
    m.spine = R.txt.map((c, i) => 'txt:' + i);
    m.toc = R.txt.map((c, i) => ({ t: c.t, p: 'txt:' + i, h: '', l: 1 }));
  }
  frame.classList.remove('hidden'); $('#pdfv').classList.add('hidden');
  $('#reader').classList.remove('pdf');
  const p = getProg(m.id);
  renderChapter(p ? Math.min(p.ch, m.spine.length - 1) : 0, p ? { anchor: p.a } : {});
}

/**
 * 显示第 i 章。opt：{hash: 跳到的锚点, anchor: 第几个段落块, end: 跳到章末}
 */
function renderChapter(i, opt = {}) {
  const m = R.m;
  if (i < 0 || i >= m.spine.length) return;
  stopReading();
  R.ch = i; R.opt = opt; R.doc = null;
  hideSelBar();
  // 记下正在等哪个网页：别的网页（比如关书时的空白页）加载完成，不当作这一章
  R.want = R.kind === 'txt' ? 'about:srcdoc' : bookUrl(m.id, m.spine[i]) + (opt.asHtml ? '?as=html' : '');
  if (R.kind === 'txt') {
    frame.removeAttribute('src');
    frame.srcdoc = txtHtml(R.txt[i]);
  } else {
    frame.removeAttribute('srcdoc');
    frame.src = R.want;
  }
  updateInfo();
}

frame.addEventListener('load', () => {
  if (!R.m || $('#reader').classList.contains('hidden')) return;
  if (R.kind === 'pdf') return;
  const doc = frame.contentDocument;
  if (doc && new URL(doc.URL).href !== new URL(R.want).href) return;
  if (!doc || !doc.body) {
    // XHTML 写得不规范、严格解析失败时，浏览器显示的是错误页 → 改用宽松的 HTML 方式再读一次
    if (!R.opt.asHtml && R.kind !== 'txt') return renderChapter(R.ch, { ...R.opt, asHtml: true });
    return;
  }
  if (doc.querySelector('parsererror') && !R.opt.asHtml && R.kind !== 'txt') return renderChapter(R.ch, { ...R.opt, asHtml: true });
  setupDoc(doc);
});

/** 章节网页加载好之后的处理 */
function setupDoc(doc) {
  R.doc = doc;
  // 1) 注入我们的样式
  const st = doc.createElement('style'); st.id = '__rd'; st.textContent = readerCss();
  (doc.head || doc.documentElement).appendChild(st);
  // 2) 中日识别
  const r = prepareBilingual(doc);
  R.leafs = r.leafs;
  if (S.furigana || S.lookup) decorateJapanese(doc);
  paintNotes();                                   // 把这章的高亮、笔记标记画上去（notes.js）
  if (r.bilingual && !R.m.bi) { R.m.bi = true; A.saveMeta(R.m.id, JSON.stringify(R.m)).catch(e => toast(friendly(e))); }
  // 3) 章末加“上一章 / 下一章”按钮
  // （XHTML 文档不能用 innerHTML 写不规范的标签，所以一个个 createElement）
  const nav = doc.createElement('div'); nav.className = '__nav';
  const mk = (go, label, dis) => {
    const b = doc.createElement('button'); b.dataset.go = go; b.textContent = label; b.disabled = dis; nav.appendChild(b);
  };
  mk(-1, '◀ 上一章', R.ch === 0);
  mk(1, R.ch < R.m.spine.length - 1 ? '下一章 ▶' : '— 全书完 —', R.ch >= R.m.spine.length - 1);
  doc.body.appendChild(nav);
  applyMode();
  // 4) 跳到该去的位置
  const se = doc.scrollingElement;
  const opt = R.opt;
  if (opt.hash) { const t = doc.getElementById(opt.hash); if (t) t.scrollIntoView(); }
  else if (opt.anchor != null && R.leafs[opt.anchor]) scrollToLeaf(opt.anchor);
  else if (opt.end) se.scrollTop = se.scrollHeight;
  else se.scrollTop = 0;
  if (opt.flash) { const n = N.list.find((x) => x.id === opt.flash); if (n) setTimeout(() => flash(n), 200); }
  // 5) 事件
  doc.addEventListener('scroll', throttle(saveProgress, 500));
  doc.addEventListener('click', onDocClick);
  watchSelection(doc);                             // 拖选文字 → 显示高亮工具条（notes.js）
  bindKeys(doc); bindDrop(doc);                    // 键盘、滚轮、拖放（app.js）：鼠标在书里时，事件只发给 iframe
  if (!TOUCH) frame.contentWindow.focus();         // 让空格、方向键直接能用
  saveProgress();
}

/** 现在屏幕最上面是第几个段落块（用来记住位置；比记“滚了多少像素”可靠，改字号、切模式都不会错位） */
function topLeaf() {
  for (let i = 0; i < R.leafs.length; i++) {
    const el = R.leafs[i];
    if (!el.getClientRects().length) continue;            // 被隐藏的块跳过
    if (el.getBoundingClientRect().bottom > 14) return i;
  }
  return 0;
}
function scrollToLeaf(i) {
  // 这块被隐藏了（比如只看中文时的日文段）→ 往后找第一个看得见的
  for (let j = i; j < R.leafs.length; j++) {
    const el = R.leafs[j];
    if (el.getClientRects().length) { R.doc.scrollingElement.scrollTop += el.getBoundingClientRect().top - 12; return; }
  }
}

function saveProgress() {
  if (!R.doc) return;
  const se = R.doc.scrollingElement;
  const frac = se.scrollHeight > se.clientHeight ? se.scrollTop / (se.scrollHeight - se.clientHeight) : 1;
  const pct = Math.round(((R.ch + Math.min(1, frac)) / R.m.spine.length) * 1000) / 10;
  setProg(R.m.id, { ch: R.ch, a: topLeaf(), pct });
  updateInfo(pct);
}

/** 底栏：当前章节名 + 百分比 */
function updateInfo(pct) {
  const m = R.m;
  const cur = R.kind === 'pdf' ? null : currentTocEntry();
  const p = pct ?? getProg(m.id)?.pct ?? 0;
  $('#rInfo').innerHTML = `${esc(cur ? cur.t : `第 ${R.ch + 1} 章`)}<br><small>${p}%</small>`;
  $('#rTitle').textContent = m.title;
  $('#btnLang').textContent = MODES[S.mode].tag;
  document.querySelectorAll('#langbtns button').forEach((b) => b.classList.toggle('on', b.dataset.m === S.mode));
  sideChapterChanged();
}
function currentTocEntry() {
  const p = R.m.spine[R.ch];
  let best = null;
  for (const t of R.m.toc) { if (t.p === p) { best = t; break; } }
  if (!best) {      // 这个文件不在目录里：用它前面最近的目录项
    for (const t of R.m.toc) { const k = R.m.spine.indexOf(t.p); if (k >= 0 && k <= R.ch) best = t; }
  }
  return best;
}

/** 点击章节网页里的东西 */
function onDocClick(e) {
  const t = e.target;
  // 刚用鼠标拖选了文字：松开时也会产生一次 click，不能当成“点一下”
  const sel = R.doc.getSelection();
  if (sel && !sel.isCollapsed) return;
  const btn = t.closest && t.closest('.__nav button');
  if (btn) { const d = +btn.dataset.go; d < 0 ? renderChapter(R.ch - 1, { end: false }) : renderChapter(R.ch + 1); return; }
  if (noteClick(e)) return;                         // 点到高亮 / 📝 → 打开笔记
  const a = t.closest && t.closest('a[href]');
  if (a) { e.preventDefault(); followLink(a); return; }
  if (studyClick(t)) return;
  // 只看一种语言时，点一下某段 → 临时显示它的翻译 / 原文
  if ((S.mode === 'zh' || S.mode === 'ja') && S.peek) {
    const box = t.closest('.__pair, .__mix');
    if (box) {
      const hidden = S.mode === 'zh' ? '.__ja' : '.__zh';
      const els = box.matches(hidden) ? [box] : [...box.querySelectorAll(hidden)];
      if (els.length) { const on = !els[0].classList.contains('__show'); els.forEach((x) => x.classList.toggle('__show', on)); }
      if (els.length) return;
    }
  }
  if (isNarrow()) toggleBars();                    // 小屏：点正文 → 隐藏/显示上下工具栏
}

/** 小屏上隐藏工具栏，正文多出一点地方 */
function toggleBars(on) {
  const r = $('#reader'), h = $('#topbar').offsetHeight || 46;
  const full = r.classList.toggle('full', on === undefined ? undefined : !on);
  const se = scroller();
  if (se.scrollTop > h) se.scrollTop += full ? -h : h;   // 正文的字留在原来的位置，不要跳
}

/** 书里的链接：同一章就滚过去，别的章就换章，外部网址用浏览器打开 */
function followLink(a) {
  const href = a.getAttribute('href');
  if (href.startsWith('#')) { const t = R.doc.getElementById(decodeURIComponent(href.slice(1))); if (t) t.scrollIntoView(); return; }
  const u = new URL(href, R.doc.baseURI);
  if (u.origin !== ORIGIN) { A.openUrl(u.href); return; }
  const prefix = new URL(BASE).pathname + `books/${R.m.id}/x/`;
  const path = decodeURIComponent(u.pathname).replace(prefix, '');
  const i = R.m.spine.indexOf(path);
  const hash = decodeURIComponent(u.hash.slice(1));
  if (i === R.ch && hash) { const t = R.doc.getElementById(hash); if (t) t.scrollIntoView(); }
  else if (i >= 0) renderChapter(i, { hash });
}

/** 切换模式 / 字号 / 主题后，刷新当前章节的显示（保持在原来的段落） */
function applyMode(keep) {
  const doc = R.doc; if (!doc) return;
  const anchor = keep ? topLeaf() : null;
  doc.body.classList.remove('m-both', 'm-side', 'm-zh', 'm-ja');
  doc.body.classList.add('m-' + S.mode);
  doc.querySelectorAll('.__show').forEach((x) => x.classList.remove('__show'));
  const st = doc.getElementById('__rd'); if (st) st.textContent = readerCss();
  if (anchor != null) scrollToLeaf(anchor);
  updateInfo();
  applyTheme();
}

function applyTheme() {
  const bg = { light: '#ffffff', sepia: '#f4ecd8', dark: '#1e1e1e' }[S.theme];
  frame.style.background = S.theme === 'dark' ? '#fff' : bg;
  frame.style.filter = S.theme === 'dark' ? 'invert(.92) hue-rotate(180deg)' : '';
  $('#pdfv').style.background = S.theme === 'dark' ? '#111' : '#777';
  $('#reader').classList.toggle('dark', S.theme === 'dark');
}

/** 空格 / PageDown 翻页：一次滚动一屏（留一点重叠，不会漏读） */
function pageBy(n) {
  if (R.kind === 'pdf') return pdfPageBy(n);
  if (!R.doc) return;
  const se = R.doc.scrollingElement;
  const step = (se.clientHeight - 60) * n;
  if (n > 0 && se.scrollTop + se.clientHeight >= se.scrollHeight - 4) return renderChapter(R.ch + 1);
  if (n < 0 && se.scrollTop <= 0) return renderChapter(R.ch - 1, { end: true });
  se.scrollBy({ top: step, behavior: 'smooth' });
}

// ---------------- 语言模式、设置 ----------------

function setMode(k) {
  if (R.kind === 'pdf' || !R.doc) return;
  stopReading();
  S.mode = k; saveS(); applyMode(true);
  const bi = R.doc.querySelector('.__zh') && R.doc.querySelector('.__ja');
  toast(bi ? MODES[k].name : '这一章没有识别出“中文＋日文”，切换可能看不出变化');
}

/** 改字号（PDF 是改页面大小）。d = +1 放大 / -1 缩小 / 0 恢复 */
function zoomBy(d) {
  if (R.kind === 'pdf') {
    R.zoom = d ? Math.max(30, Math.min(300, R.zoom + d * 10)) : 100;
    localStorage.setItem('pdfzoom', R.zoom); pdfLayout(); toast(`页面大小 ${R.zoom}%`, 900);
  } else {
    S.font = d ? Math.max(70, Math.min(220, S.font + d * 10)) : 100;
    saveS(); applyMode(true); toast(`字号 ${S.font}%`, 900);
  }
}

/** 字号、行距、版面宽度、背景、常亮 */
function showSettings() {
  const isPdf = R.kind === 'pdf';
  const seg = (key, list, attr) => list.map(([k, n]) => `<button data-${attr}="${k}" class="${S[key] === k ? 'on' : ''}">${n}</button>`).join('');
  openSheet(`<h3>阅读设置 <small>表示設定</small></h3>
    <div class="row"><span>${isPdf ? '页面大小' : '字号'}：${isPdf ? R.zoom : S.font}%</span><button id="fm">A−</button><button id="f0">100%</button><button id="fp">A＋</button></div>
    ${isPdf ? '' : `<div class="row"><span>行距</span>${seg('line', [[1.5, '紧'], [1.8, '中'], [2.1, '松']], 'ln')}</div>
    <div class="row"><span>版面宽度</span>${seg('width', [[680, '窄'], [860, '中'], [1100, '宽'], [4000, '铺满']], 'wd')}</div>`}
    <div class="row"><span>背景</span>${seg('theme', [['light', '白'], ['sepia', '米黄'], ['dark', '夜间']], 'th')}</div>
    ${isPdf ? '' : `<div class="row"><span>只看一种语言时，点段落临时显示另一种</span><button id="pk" class="${S.peek ? 'on' : ''}">${S.peek ? '开' : '关'}</button></div>`}
    <div class="row"><span>阅读时屏幕常亮</span><button id="ko" class="${S.keepOn ? 'on' : ''}">${S.keepOn ? '开' : '关'}</button></div>
    <div class="pc"><h3>快捷键</h3>
    <div class="keys"><b>空格 / PageDown</b><i>往下翻一屏</i><b>Shift+空格 / PageUp</b><i>往上翻一屏</i>
      <b>Ctrl+← / Ctrl+→</b><i>上一章 / 下一章</i><b>1 2 3 4</b><i>对照 / 并排 / 中文 / 日文</i>
      <b>Ctrl + 滚轮，Ctrl + ＋ －</b><i>放大缩小</i><b>T / N</b><i>目录 / 笔记</i>
      <b>Esc</b><i>关闭窗口、回到书架</i></div></div>
    <div class="btnrow"><button id="sClose">关闭</button></div>`, (sh) => {
    const on = (sel, fn) => sh.querySelectorAll(sel).forEach((b) => { b.onclick = () => { fn(b.dataset); saveS(); showSettings(); }; });
    const redo = () => { applyMode(true); if (isPdf) pdfLayout(); };
    on('#fm', () => zoomBy(-1)); on('#fp', () => zoomBy(1)); on('#f0', () => zoomBy(0));
    on('[data-ln]', (d) => { S.line = +d.ln; redo(); });
    on('[data-wd]', (d) => { S.width = +d.wd; redo(); });
    on('[data-th]', (d) => { S.theme = d.th; redo(); });
    on('#pk', () => { S.peek = !S.peek; });
    on('#ko', () => { S.keepOn = !S.keepOn; A.keepScreenOn(S.keepOn); });
    sh.querySelector('#sClose').onclick = closeSheet;
  });
}
