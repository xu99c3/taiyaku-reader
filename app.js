// ===== 书架 + 总控 =====
'use strict';

let books = [];
const COLORS = ['#2E5E4E', '#1F6FB2', '#8E3B46', '#6A4C93', '#B26A00', '#37474F'];

function loadBooks() {
  books = JSON.parse(A.listBooks());
  // 最近读过的排前面
  const last = (b) => +(localStorage.getItem('last:' + b.id) || b.added || 0);
  books.sort((a, b) => last(b) - last(a));
  renderLibrary();
}

$('#searchBooks').oninput = renderLibrary;
$('#sortBooks').onchange = renderLibrary;

function renderLibrary() {
  $('#shelfTools').classList.toggle('hidden', !books.length);
  const query = $('#searchBooks').value.trim().toLowerCase();
  const sort = $('#sortBooks').value;
  const found = books.filter(b => [b.title, b.author].some(s => s?.toLowerCase().includes(query)));
  if (sort === 'title') found.sort((a,b) => a.title.localeCompare(b.title, 'ja'));
  if (sort === 'added') found.sort((a,b) => b.added - a.added);
  const last = books.find(b => localStorage.getItem('last:' + b.id));
  const resume = $('#resume');
  resume.classList.toggle('hidden', !last || !!query);
  if (last) {
    resume.innerHTML = `<small>继续阅读　${getProg(last.id)?.pct || 0}%</small><strong>${esc(last.title)}</strong>`;
    resume.onclick = () => openBook(last.id);
  }
  $('#matches').textContent = found.length ? `共 ${found.length} 本` : '没有匹配的书籍';
  $('#empty').classList.toggle('hidden', books.length > 0);
  $('#books').innerHTML = found.map(b => {
    const i = [...b.title].reduce((v,c) => v + c.codePointAt(0), 0);
    const pct = getProg(b.id)?.pct || 0;
    const nc = noteCount(b.id);
    const cover = b.cover
      ? `<div class="cover"><img src="${bookUrl(b.id, b.cover)}" alt=""></div>`
      : `<div class="cover" style="background:${COLORS[i % COLORS.length]}">${esc(b.title)}</div>`;
    return `<div class="book" data-id="${b.id}">
      ${cover}
      <div class="binfo"><div class="btitle">${esc(b.title)}</div>
        <div class="author">${esc(b.author || '')}</div>
        <div class="bmeta"><span class="badge">${b.type.toUpperCase()}</span>${b.bi ? '<span class="badge bi">中日</span>' : ''}<span>${pct}%</span>${nc ? `<span>📝${nc}</span>` : ''}</div>
        <div class="prog"><i style="width:${pct}%"></i></div></div>
      <button class="bmore" aria-label="书籍选项" data-more="${b.id}">⋯</button>
    </div>`;
  }).join('');
}

$('#books').addEventListener('click', (e) => {
  const more = e.target.closest('[data-more]');
  if (more) { bookMenu(more.dataset.more); return; }
  const card = e.target.closest('.book');
  if (card) openBook(card.dataset.id);
});

/** 书的“⋯”菜单：信息 + 删除 */
function bookMenu(id) {
  const b = books.find((x) => x.id === id);
  openSheet(`<h3>${esc(b.title)}</h3>
    <p class="note">${esc(b.author || '')}<br>文件：${esc(b.file || '')}<br>格式：${b.type.toUpperCase()}${b.spine ? `，${b.spine.length} 个章节文件` : ''}${b.pages ? `，${b.pages} 页` : ''}${b.bi ? '<br>✅ 已识别为中日双语书' : ''}</p>
    <div class="btnrow"><button id="mCancel">取消</button><button id="mDel" class="danger">从书架删除</button></div>`, (sh) => {
    sh.querySelector('#mCancel').onclick = closeSheet;
    sh.querySelector('#mDel').onclick = async () => {
      try { await A.deleteBook(id); }
      catch (e) { return toast('删除失败：' + friendly(e), 5000); }
      localStorage.removeItem('prog:' + id); localStorage.removeItem('last:' + id);
      closeSheet(); loadBooks(); toast('已删除');
    };
  });
}

// ---------------- 导入（bridge.js 导入完会发消息过来） ----------------
$('#btnImport').onclick = () => A.importBook();
A.on('import-start', () => { $('#importing').classList.remove('hidden'); toast('正在导入……', 60000); });
const importErrors = [];
A.on('import-error', (file, msg) => importErrors.push(`${file}：${msg}`));
A.on('import-done', async (metas) => {
  const ok = [];
  for (let m of metas) {
    try {
      if (m.type === 'epub') m = await parseEpub(m);        // 书名、目录（epub.js）
      if (m.type === 'pdf') m = await parsePdf(m);          // 页数、每页大小（pdfview.js）
      await A.saveMeta(m.id, JSON.stringify(m)); ok.push(m);
    } catch (e) {
      try { await A.deleteBook(m.id); }
      catch (err) { importErrors.push('清理失败：' + friendly(err)); }
      importErrors.push(`${m.file}：${e.message}`);
    }
  }
  $('#importing').classList.add('hidden');
  toast(ok.length === 1 ? '已导入：' + ok[0].title : `已导入 ${ok.length} 本`);
  if (!R.m) loadBooks();
  if (ok.length === 1) { loadBooks(); await openBook(ok[0].id); }   // 只导入一本时直接打开
  if (importErrors.length) {
    openSheet(`<h3>有 ${importErrors.length} 个文件没有导入</h3>
      <p class="note">${importErrors.map(esc).join('<br>')}</p><div class="btnrow"><button id="eOk">知道了</button></div>`,
      (sh) => { sh.querySelector('#eOk').onclick = closeSheet; });
    importErrors.length = 0;
  }
});

// ---------------- 打开 / 关闭书 ----------------
async function openBook(id) {
  if (savingNote) return toast('请等笔记保存后再切换书籍');
  if (R.m) closeReader();                      // 正读着另一本 → 先关掉（会保存进度）
  const m = books.find((b) => b.id === id);
  if (!m) return;
  localStorage.setItem('last:' + id, Date.now());
  localStorage.setItem('open', id);             // iPhone 常在后台关掉 App，下次启动直接回到这本书
  $('#library').classList.add('hidden');
  $('#reader').classList.remove('hidden');
  A.keepScreenOn(S.keepOn);
  applyTheme();
  try {
    if (m.type === 'pdf') await openPdf(m); else await openFlow(m);
    openSide(isNarrow() ? '' : S.side);                          // 上次开着目录/笔记栏的话，照样打开
  } catch (e) { toast('打开失败：' + e.message, 4000); closeReader(); }
}

function closeReader() {
  if (savingNote) return toast('笔记正在保存');
  stopReading();
  if (!R.m) return;
  closeSheet();
  if (R.kind === 'pdf') { pdfSave(); closePdf(); } else saveProgress();
  $('#reader').classList.add('hidden');
  $('#library').classList.remove('hidden');
  frame.removeAttribute('src'); frame.removeAttribute('srcdoc');
  hideSelBar();
  sideTab = ''; $('#side').classList.add('hidden');
  R.m = null; R.doc = null;
  localStorage.removeItem('open');
  $('#reader').classList.remove('full');
  A.keepScreenOn(false);
  loadBooks();
}

// ---------------- 阅读器按钮 ----------------
$('#bookmark').onclick = async () => {
  if (!R.m || (R.kind !== 'pdf' && !R.doc)) return;
  const n = newHere();
  if (N.list.some(x => x.bookmark && x.ch === n.ch && x.a === n.a)) return toast('这里已有书签');
  n.bookmark = true;
  n.note = '书签 · ' + (R.kind === 'pdf' ? n.pg : R.leafs[n.a]?.textContent.trim().slice(0,48) || n.chap);
  if (await commitNote(n)) {
    if (R.kind === 'pdf') pdfNoteBadges(); else if (R.doc && n.ch === R.ch) paintOne(n);
    toast('书签已添加，可在笔记里查看');
  }
};
$('#btnBack').onclick = closeReader;
$('#btnToc').onclick = () => toggleSide('toc');
$('#btnNotes').onclick = () => { N.filter = 'all'; toggleSide('notes'); };
document.querySelectorAll('#langbtns button').forEach((b) => { b.onclick = () => setMode(b.dataset.m); });
$('#btnLang').onclick = showLangMenu;
$('#btnSet').onclick = showSettings;
$('#btnPrev').onclick = () => stepChapter(-1);
$('#btnNext').onclick = () => stepChapter(1);
$('#mask').onclick = () => { if (!$('#ntext')) closeSheet(); };   // 写笔记时点到外面不关，免得白写

// ---------------- 键盘、滚轮 ----------------

/** 给一个文档（外面的界面，或者 iframe 里的书）装上快捷键 */
function bindKeys(doc) {
  doc.addEventListener('keydown', onKey);
  // Ctrl + 滚轮：放大缩小
  doc.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    if (R.m && !sheetOpen() && !inkOpen()) wheelZoom(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
}
const wheelZoom = throttle((d) => zoomBy(d), 120);

function onKey(e) {
  const k = e.key, ctrl = e.ctrlKey || e.metaKey;
  const stop = () => e.preventDefault();
  if (inkOpen()) {                             // 正在手写
    if (ctrl && k.toLowerCase() === 'z') { stop(); inkUndo(); }
    if (k === 'Escape' && !INK.strokes.length) closeInk();   // 已经写了字就不让 Esc 关掉，免得白写
    return;
  }
  if (k === 'Escape') {
    stop();
    // 正在写的文字笔记有内容改动时，不让 Esc 直接丢掉
    const ta = $('#ntext');
    if (sheetOpen()) { if (ta && ta.value !== ta.defaultValue) toast('笔记还没保存（保存：Ctrl+Enter）'); else closeSheet(); }
    else if (R.m) closeReader();
    return;
  }
  if (sheetOpen() || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;   // 正在打字：不抢按键
  if (ctrl && k.toLowerCase() === 'o') { stop(); A.importBook(); return; }
  if (!R.m) return;
  if (ctrl) {
    if (k === '+' || k === '=' || k === ';') { stop(); zoomBy(1); }        // 日文键盘的“＋”在 ; 键上
    else if (k === '-') { stop(); zoomBy(-1); }
    else if (k === '0') { stop(); zoomBy(0); }
    else if (k === 'ArrowLeft') { stop(); stepChapter(-1); }
    else if (k === 'ArrowRight') { stop(); stepChapter(1); }
    return;
  }
  if (e.altKey) return;
  if (k === ' ' || k === 'PageDown' || k === 'PageUp') { stop(); pageBy(k === 'PageUp' || (k === ' ' && e.shiftKey) ? -1 : 1); }
  else if ((k === 'ArrowDown' || k === 'ArrowUp') && e.target.ownerDocument === document) { stop(); scroller().scrollBy({ top: k === 'ArrowDown' ? 80 : -80 }); }
  else if (k === 't' || k === 'T') toggleSide('toc');
  else if (k === 'n' || k === 'N') toggleSide('notes');
  else if ('1234'.includes(k)) setMode(['both', 'side', 'zh', 'ja'][+k - 1]);
}
const scroller = () => (R.kind === 'pdf' ? $('#pdfv') : R.doc?.scrollingElement || document.body);

/** 上一章 / 下一章（PDF 是上一页 / 下一页） */
function stepChapter(d) {
  if (R.kind === 'pdf') pdfGo(Math.max(0, Math.min(R.m.pages - 1, pdfCurrent() + d)));
  else renderChapter(R.ch + d);
}

// ---------------- 把电子书拖进窗口导入 ----------------
function bindDrop(doc) {
  const hasFile = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  doc.addEventListener('dragover', (e) => { if (hasFile(e)) { e.preventDefault(); $('#dropmask').classList.remove('hidden'); } });
  doc.addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('#dropmask').classList.add('hidden'); });
  doc.addEventListener('drop', (e) => {
    e.preventDefault(); $('#dropmask').classList.add('hidden');
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length) A.importDropped(files);
  });
}

// ---------------- 小屏的语言菜单（大屏上四个按钮直接摆在顶部） ----------------
function showLangMenu() {
  openSheet('<h3>显示语言 <small>表示言語</small></h3>' + Object.entries(MODES).map(([k, v]) =>
    `<button class="opt ${S.mode === k ? 'on' : ''}" data-m="${k}"><span class="ic">${v.ic}</span><span><b>${v.name}</b><small>${v.sub}</small></span></button>`).join(''),
  (sh) => sh.querySelectorAll('.opt').forEach((b) => { b.onclick = () => { closeSheet(); setMode(b.dataset.m); }; }));
}

// ---------------- 选文件 ----------------
$('#filepick').onchange = (e) => {
  const files = [...e.target.files];
  e.target.value = '';                          // 清空，下次选同一个文件也有反应
  if (files.length) A.importDropped(files);
};

// ---------------- 安装提示、离线、更新 ----------------
const STANDALONE = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// 在 Safari 网页里和从主屏幕打开，数据是分开存的 → 要先提醒“加到主屏幕再导入书”
$('#install').classList.toggle('hidden', !IOS || STANDALONE);

/** 注册 Service Worker（sw.js），并等它真正接管这个网页：书的内容要靠它显示 */
async function startWorker() {
  if (!('serviceWorker' in navigator)) throw new Error('这个浏览器不支持离线功能（无痕浏览也不行），请用 Safari 正常打开');
  const sw = navigator.serviceWorker;
  const reg = await sw.register('sw.js', { updateViaCache: 'none' });
  // 有新版本下载好了 → 书架底部显示“更新”按钮，由用户决定什么时候换
  const offer = () => {
    if (!reg.waiting || !sw.controller) return;
    $('#update').classList.remove('hidden');
    $('#update').onclick = () => {
      sw.addEventListener('controllerchange', () => location.reload(), { once: true });
      reg.waiting.postMessage('update');
    };
  };
  offer();
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(); });
  });
  if (!sw.controller) {
    $('#importing').textContent = '⏳ 第一次打开，正在把程序存到手机里……';
    $('#importing').classList.remove('hidden');
    await new Promise((ok, ng) => {
      sw.addEventListener('controllerchange', ok, { once: true });
      if (sw.controller) ok();
      reg.installing?.addEventListener('statechange', (e) => { if (e.target.state === 'redundant') ng(new Error('下载没有完成，请检查网络后重新打开')); });
      // 已经装好但没有接管（例如强制刷新过）→ 重新打开一次就好
      if (reg.active && !reg.installing) setTimeout(() => { if (!sw.controller) location.reload(); }, 3000);
    });
    $('#importing').classList.add('hidden');
    $('#importing').textContent = '⏳ 正在导入……';
    toast('准备好了，以后没有网络也能用');
  }
}

// ---------------- 启动 ----------------
const saveNow = () => { if (R.m) { if (R.kind === 'pdf') pdfSave(); else saveProgress(); } };
// 切到别的 App、锁屏、关掉时保存进度（iPhone 上没有可靠的“关闭”事件，切走时就要存）
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
window.addEventListener('pagehide', saveNow);
// 横竖屏切换、改窗口大小
let lastW = innerWidth;
window.addEventListener('resize', throttle(() => {
  if (innerWidth === lastW) return;             // 只是高度变了（弹出键盘等）不用重排
  lastW = innerWidth;
  hideSelBar();
  if (!R.m) return;
  if (R.kind === 'pdf') pdfLayout(getProg(R.m.id)?.ch);
  else if (R.doc) { const p = getProg(R.m.id); applyMode(false); if (p) scrollToLeaf(p.a); }
}, 300));

(async () => {
  $('#ver').textContent = '对照阅读 网页版 v' + A.version();
  bindKeys(document); bindDrop(document);
  try {
    await A.init();
    loadBooks();
    await startWorker();
  } catch (e) {
    $('#importing').textContent = '⚠ ' + (e.message || e); $('#importing').classList.remove('hidden');
    return;
  }
  $('#btnImport').disabled = false;
  $('#btnBackup').disabled = false;
  const last = localStorage.getItem('open');
  if (last && books.some((b) => b.id === last)) openBook(last);
})();
