// ===== 笔记：马克笔高亮、文字笔记、手写笔记、笔记管理 =====
//
// 笔记存在本机的数据库里（见 bridge.js），格式和安卓版、Windows 版一样。
// 一条笔记长这样：
//   { id, ch: 第几章(PDF是第几页), a: 开始的段落块序号, so: 在这块文字里的开始位置,
//     b: 结束的段落块序号, eo: 结束位置, text: 选中的原文,
//     color: 'y'黄 'g'绿 'p'粉 'b'蓝（null = 没有高亮，只是“写在这里”的笔记）,
//     note: 文字笔记, ink: 手写笔记图片(data:image/png...), pg: 'p.58' 所在页, chap: 章节名, t: 时间 }
//
// 为什么用“段落块序号 + 文字位置”来定位？
//   改字号、切换中日模式、改窗口大小，段落都不会变，所以下次打开还能准确找回原来那几个字。
'use strict';

const N = { id: null, list: [], sel: null, filter: 'all' };
const COLORS_HL = { y: '#ffe066', g: '#9be7a0', p: '#ffadc6', b: '#9fd3ff' };

function loadNotes(id) {
  N.id = id; N.filter = 'all';
  try { N.list = JSON.parse(A.loadNotes(id) || '[]'); } catch (e) { N.list = []; }
}
// 编辑副本，提交成功才替换显示中的列表。失败时保留输入框和画布。
let savingNote = false;
async function commitNote(n, remove = false) {
  if (savingNote) { toast('请稍候，笔记正在保存'); return false; }
  const id = N.id;
  const next = N.list.slice();
  const i = next.findIndex(item => item.id === n.id);
  if (remove) { if (i < 0) return false; next.splice(i, 1); }
  else next[i < 0 ? next.length : i] = n;
  savingNote = true;
  const editor = $('#ntext');
  if (editor) editor.readOnly = true;
  try {
    await A.saveNotes(id, JSON.stringify(next));
  } catch (e) {
    toast('笔记未保存：' + friendly(e), 6000);
    return false;
  } finally {
    savingNote = false;
    if (editor) editor.readOnly = false;
  }
  if (R.m?.id !== id) { if (!R.m) loadBooks(); return false; }
  N.list = next;
  refreshSide('notes');
  return true;
}
const noteCount = (id) => { try { return JSON.parse(A.loadNotes(id) || '[]').length; } catch (e) { return 0; } };

// ---------------- 文字位置 ⇄ DOM 位置 ----------------

/** (节点, 偏移) 在段落块 leaf 里是第几个字 */
function toOffset(leaf, node, off) {
  const r = leaf.ownerDocument.createRange();
  r.setStart(leaf, 0); r.setEnd(node, off);
  return r.toString().length;
}
/** 反过来：段落块 leaf 里第 n 个字 → (文字节点, 偏移) */
function toPoint(leaf, n) {
  const w = leaf.ownerDocument.createTreeWalker(leaf, NodeFilter.SHOW_TEXT);
  let t, last = null;
  while ((t = w.nextNode())) {
    if (n <= t.data.length) return [t, n];
    n -= t.data.length; last = t;
  }
  return last ? [last, last.data.length] : [leaf, 0];
}
/** 某个节点属于第几个段落块 */
function leafIndexOf(node) {
  for (let e = node.nodeType === 1 ? node : node.parentElement; e; e = e.parentElement) {
    const i = R.leafs.indexOf(e);
    if (i >= 0) return i;
  }
  return -1;
}
/** 段落块所在的原书页码（有的书里有 [p.58] 这样的页码标记） */
function pageLabelOf(leaf) {
  let label = '';
  for (const pg of R.doc.querySelectorAll('.pg')) {
    if (pg === leaf || leaf.contains(pg) || (pg.compareDocumentPosition(leaf) & Node.DOCUMENT_POSITION_FOLLOWING)) label = pg.textContent.trim();
    else break;
  }
  return label;
}

// ---------------- 把笔记画到页面上 ----------------

/** 打开一章后调用：把这一章的高亮都涂上，有笔记的地方加 📝 */
function paintNotes() {
  for (const n of N.list) if (n.ch === R.ch && R.kind !== 'pdf') paintOne(n);
}

function paintOne(n) {
  const doc = R.doc;
  const la = R.leafs[n.a], lb = R.leafs[n.b ?? n.a];
  if (!la || !lb) return;
  if (!n.color) {                       // 没高亮、只是写在这里的笔记 → 段落左上角一个 📝
    la.classList.add('__hasnote');
    return;
  }
  const [sn, so] = toPoint(la, n.so), [en, eo] = toPoint(lb, n.eo);
  const r = doc.createRange();
  try { r.setStart(sn, so); r.setEnd(en, eo); } catch (e) { return; }
  // 找出范围里的所有文字节点，一段一段包上 <mark>
  const texts = [];
  const w = doc.createTreeWalker(r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentNode, NodeFilter.SHOW_TEXT);
  let t;
  while ((t = w.nextNode())) if (r.intersectsNode(t) && t.data.length) texts.push(t);
  const marks = [];
  texts.forEach((tn) => {
    let node = tn;
    const start = tn === sn ? so : 0;
    const end = tn === en ? eo : tn.data.length;
    if (end <= start) return;
    if (end < node.data.length) node.splitText(end);
    if (start > 0) node = node.splitText(start);
    if (!node.data.trim()) return;
    const m = doc.createElement('mark');
    m.className = '__hl __c' + n.color;
    m.dataset.nid = n.id;
    node.before(m); m.appendChild(node);
    marks.push(m);
  });
  if (marks.length && (n.note || n.ink)) marks[marks.length - 1].classList.add('__wn');   // 有笔记：最后一段后面加 📝
}

/** 去掉某条笔记在页面上的痕迹（删除 / 改颜色前用） */
function unpaint(id) {
  R.doc?.querySelectorAll(`mark[data-nid="${id}"]`).forEach((m) => { m.replaceWith(...m.childNodes); });
  R.doc?.body.normalize();   // 把拆开的文字节点合回去
}
function repaintChapter() {
  if (!R.doc) return;
  R.doc.querySelectorAll('mark.__hl').forEach((m) => m.replaceWith(...m.childNodes));
  R.doc.querySelectorAll('.__hasnote').forEach((e) => e.classList.remove('__hasnote'));
  R.doc.body.normalize();
  paintNotes();
}

// ---------------- 选中文字后的工具条 ----------------

/** 监视书里的选字：按着鼠标拖的时候先不显示工具条，松开才显示（键盘 Shift+方向键选字也可以） */
function watchSelection(doc) {
  let down = false;
  doc.addEventListener('mousedown', () => { down = true; hideSelBar(); });
  doc.addEventListener('mouseup', () => { down = false; setTimeout(onSelChange, 10); });
  doc.addEventListener('selectionchange', throttle(() => { if (!down) onSelChange(); }, 250));
  if (!TOUCH) doc.addEventListener('scroll', hideSelBar);
}

/** 选中的文字变了 → 算出选了哪几段的哪几个字，在旁边显示工具条 */
function onSelChange() {
  const sel = R.doc?.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount || !sel.toString().trim()) { hideSelBar(); return; }
  const r = sel.getRangeAt(0);
  // 三连击选整段时，选区的终点会落在“下一段的开头”，甚至落在段落外面的容器上。
  // 所以不直接用起点终点，而是找出真正被选中的第一个和最后一个文字节点。
  const root = r.commonAncestorContainer;
  let first = null, last = null;
  const take = (t) => {
    const s = t === r.startContainer ? r.startOffset : 0, e = t === r.endContainer ? r.endOffset : t.data.length;
    if (e <= s || !t.data.slice(s, e).trim() || !t.parentElement.getClientRects().length) return;
    const i = leafIndexOf(t);
    if (i < 0) return;
    first ??= { i, n: toOffset(R.leafs[i], t, s) };
    last = { i, n: toOffset(R.leafs[i], t, e) };
  };
  if (root.nodeType === 3) take(root);
  else {
    const w = R.doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let t;
    while ((t = w.nextNode())) if (r.intersectsNode(t)) take(t);
  }
  if (!first) { hideSelBar(); return; }
  N.sel = { a: first.i, so: first.n, b: last.i, eo: last.n, text: sel.toString().trim().slice(0, 500) };
  // 工具条放在选中文字的下方；下面放不下就放上方
  const bar = $('#selbar'); bar.classList.remove('hidden');
  if (TOUCH) return;                          // 触摸屏：固定在屏幕下方（app.css），不和系统的“拷贝/查询”菜单重叠
  const q = r.getBoundingClientRect(), f = frame.getBoundingClientRect();
  const x = f.left + q.left + q.width / 2 - bar.offsetWidth / 2;
  let y = f.top + q.bottom + 8;
  if (y + bar.offsetHeight > f.bottom - 6) y = Math.max(f.top + 6, f.top + q.top - bar.offsetHeight - 8);
  if (y + bar.offsetHeight > f.bottom - 6) y = f.bottom - bar.offsetHeight - 6;
  bar.style.left = Math.max(f.left + 6, Math.min(f.right - bar.offsetWidth - 6, x)) + 'px';
  bar.style.top = y + 'px';
}
function hideSelBar() {
  // 触摸屏：手指按到工具条时，iOS 会先取消选字，这时不能把工具条藏掉，否则就点不到了
  if (Date.now() - barTouched < 800) return;
  $('#selbar').classList.add('hidden');
}
let barTouched = 0;
$('#selbar').addEventListener('pointerdown', () => { if (TOUCH) barTouched = Date.now(); });

/** 用选中的文字建一条笔记 */
function newFromSel(color) {
  const s = N.sel; if (!s) return null;
  const n = {
    id: 'n' + Date.now(), ch: R.ch, a: s.a, so: s.so, b: s.b, eo: s.eo, text: s.text,
    color, note: '', ink: null, pg: pageLabelOf(R.leafs[s.a]), chap: chapTitle(), t: Date.now(),
  };
  R.doc.getSelection().removeAllRanges(); barTouched = 0; hideSelBar(); N.sel = null;
  return n;
}
function chapTitle() {
  if (R.kind === 'pdf') return `第 ${R.ch + 1} 页`;
  return currentTocEntry()?.t || `第 ${R.ch + 1} 章`;
}

$('#selbar').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'word' && N.sel) {
    const {text, a} = N.sel;
    if (text.length > 60) return toast('请选中较短的词语');
    R.doc.getSelection().removeAllRanges();
    barTouched = 0; hideSelBar(); N.sel = null;
    wordCard(text, R.leafs[a]);
    return;
  }
  if (act === 'cancel' || act === 'copy') {
    if (act === 'copy') { A.copyText(N.sel?.text || ''); toast('已复制'); }
    R.doc?.getSelection().removeAllRanges(); barTouched = 0; hideSelBar(); return;
  }
  if (b.dataset.c) {                         // 马克笔
    const n = newFromSel(b.dataset.c); if (!n) return;
    if (await commitNote(n)) { if (R.doc && R.ch === n.ch) paintOne(n); toast('已高亮'); }
    return;
  }
  const n = newFromSel(S.lastColor || 'y'); if (!n) return;   // 写笔记的同时也涂上高亮
  if (act === 'text') editText(n, true);
  if (act === 'ink') openInk(n, true);
});

// ---------------- 文字笔记 ----------------

function editText(n, isNew) {
  openSheet(`<h3>${isNew ? '写笔记' : '编辑笔记'} <small>メモ</small></h3>
    ${n.text ? `<blockquote class="quote">${esc(n.text)}</blockquote>` : `<p class="note">位置：${esc(n.chap)} ${esc(n.pg || '')}</p>`}
    <textarea id="ntext" rows="6" placeholder="在这里输入笔记……">${esc(n.note || '')}</textarea>
    <div class="btnrow"><button id="nCancel">取消</button><button id="nSave" class="ok" title="Ctrl+Enter">保存</button></div>`, (sh) => {
    const ta = sh.querySelector('#ntext'); ta.focus();
    ta.onkeydown = (e) => { if (e.key === 'Enter' && e.ctrlKey) sh.querySelector('#nSave').click(); };
    sh.querySelector('#nCancel').onclick = () => { closeSheet(); };
    sh.querySelector('#nSave').onclick = async () => {
      const edited = { ...n, note: ta.value.trim() };
      if (!await commitNote(edited)) return;
      n = edited;
      if (ta.isConnected) closeSheet();
      if (n.ch === R.ch && R.kind !== 'pdf') { unpaint(n.id); paintOne(n); }
      if (R.kind === 'pdf') pdfNoteBadges();
      toast('笔记已保存');
    };
  });
}

// ---------------- 手写笔记（画板） ----------------

const INK = { n: null, isNew: false, strokes: [], cur: null, color: '#222', width: 3, eraser: false, base: null };
const cv = $('#inkcv');

function openInk(n, isNew) {
  closeSheet();
  INK.n = n; INK.isNew = isNew; INK.strokes = []; INK.base = null;
  $('#inkpad').classList.remove('hidden');
  $('#inkq').textContent = n.text ? '「' + n.text.slice(0, 60) + '」' : `${n.chap} ${n.pg || ''}`;
  const box = $('#inkbox');
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = box.clientWidth * dpr; cv.height = box.clientHeight * dpr;
  cv.style.width = box.clientWidth + 'px'; cv.style.height = box.clientHeight + 'px';
  if (n.ink) {                          // 已有的手写笔记：先把原来的图画上去，接着写
    const img = new Image();
    img.onload = () => { INK.base = img; redraw(); };
    img.src = n.ink;
  }
  redraw(); inkTools();
}

function redraw() {
  const g = cv.getContext('2d');
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, cv.width, cv.height);
  if (INK.base) g.drawImage(INK.base, 0, 0, cv.width, cv.width * INK.base.height / INK.base.width);
  for (const s of INK.strokes) drawStroke(g, s);
}
function drawStroke(g, s) {
  const k = cv.width / cv.clientWidth;
  g.globalCompositeOperation = s.eraser ? 'destination-out' : 'source-over';
  g.strokeStyle = s.color; g.lineWidth = s.width * k * (s.eraser ? 4 : 1);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const p = s.pts;
  g.beginPath(); g.moveTo(p[0][0] * k, p[0][1] * k);
  if (p.length === 1) g.lineTo(p[0][0] * k + 0.1, p[0][1] * k);
  // 用二次曲线连接各点的中点，线条更圆滑
  for (let i = 1; i < p.length - 1; i++) {
    g.quadraticCurveTo(p[i][0] * k, p[i][1] * k, (p[i][0] + p[i + 1][0]) / 2 * k, (p[i][1] + p[i + 1][1]) / 2 * k);
  }
  if (p.length > 1) g.lineTo(p[p.length - 1][0] * k, p[p.length - 1][1] * k);
  g.stroke();
}
// 鼠标 / 手写板的笔 / 触摸屏：用 pointer 事件，一套代码都支持
cv.addEventListener('pointerdown', (e) => {
  if (savingNote || e.button !== 0) return;
  // 用过 Apple Pencil 之后只认笔，手掌碰到屏幕不会画出线
  if (e.pointerType === 'pen') INK.pen = true;
  else if (INK.pen && e.pointerType === 'touch') return;
  cv.setPointerCapture(e.pointerId);
  INK.pid = e.pointerId;
  INK.cur = { color: INK.color, width: INK.width, eraser: INK.eraser, pts: [[e.offsetX, e.offsetY]] };
  INK.strokes.push(INK.cur); redraw();
});
cv.addEventListener('pointermove', (e) => {
  if (!INK.cur || e.pointerId !== INK.pid) return;
  INK.cur.pts.push([e.offsetX, e.offsetY]);
  redraw();
});
const endStroke = (e) => { if (e.pointerId === INK.pid) INK.cur = null; };
cv.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });   // 写字时页面不要跟着动
cv.addEventListener('pointerup', endStroke);
cv.addEventListener('pointercancel', endStroke);

function inkTools() {
  const pens = ['#222', '#d32f2f', '#1565c0', '#2e7d32']
    .map((c) => `<button data-pen="${c}" class="${!INK.eraser && INK.color === c ? 'on' : ''}"><i style="background:${c}"></i></button>`).join('');
  const ws = [[2, '细'], [3, '中'], [6, '粗']]
    .map(([w, l]) => `<button data-w="${w}" class="${INK.width === w ? 'on' : ''}">${l}</button>`).join('');
  $('#inktools').innerHTML = `${pens}<span class="sep"></span>${ws}<span class="sep"></span>
    <button data-x="eraser" class="${INK.eraser ? 'on' : ''}">橡皮</button><button data-x="undo">撤销</button><button data-x="clear">清空</button>`;
}
$('#inktools').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.pen) { INK.color = b.dataset.pen; INK.eraser = false; }
  if (b.dataset.w) INK.width = +b.dataset.w;
  if (b.dataset.x === 'eraser') INK.eraser = !INK.eraser;
  if (b.dataset.x === 'undo') inkUndo();
  if (b.dataset.x === 'clear') { INK.strokes = []; INK.base = null; redraw(); }
  inkTools();
});
$('#inkCancel').onclick = () => closeInk();
$('#inkSave').onclick = async () => {
  if (savingNote || !INK.n) return;
  const original = INK.n;
  const n = { ...original, ink: (INK.strokes.length || INK.base) ? cropInk() : null };
  $('#inkpad').inert = true;
  let saved;
  try { saved = await commitNote(n); } finally { $('#inkpad').inert = false; }
  if (!saved) return;
  if (INK.n === original) closeInk();
  if (n.ch === R.ch && R.kind !== 'pdf') { unpaint(n.id); paintOne(n); }
  if (R.kind === 'pdf') pdfNoteBadges();
  toast('手写笔记已保存');
};
function inkUndo() { INK.strokes.pop(); redraw(); }
function closeInk() { $('#inkpad').classList.add('hidden'); INK.n = null; }
const inkOpen = () => !$('#inkpad').classList.contains('hidden');

/** 只保存写过字的那一块（下面空白的部分剪掉，文件更小） */
function cropInk() {
  const g = cv.getContext('2d');
  const d = g.getImageData(0, 0, cv.width, cv.height).data;
  let bottom = 0;
  for (let y = cv.height - 1; y >= 0 && !bottom; y -= 4) {
    for (let x = 0; x < cv.width; x += 4) if (d[(y * cv.width + x) * 4 + 3]) { bottom = y; break; }
  }
  const h = Math.min(cv.height, bottom + 30);
  const out = document.createElement('canvas');
  out.width = cv.width; out.height = Math.max(60, h);
  out.getContext('2d').drawImage(cv, 0, 0);
  return out.toDataURL('image/png');
}

// ---------------- 点到页面上的高亮 / 📝 ----------------

/** reader.js 的点击处理会先问这里；处理了返回 true */
function noteClick(e) {
  const m = e.target.closest && e.target.closest('mark.__hl');
  if (m) { showNote(N.list.find((x) => x.id === m.dataset.nid)); return true; }
  const leaf = e.target.closest && e.target.closest('.__hasnote');
  if (leaf) {
    const r = leaf.getBoundingClientRect();
    if (e.clientX - r.left < 34 && e.clientY - r.top < 30) {   // 点在左上角的 📝 上
      const i = R.leafs.indexOf(leaf);
      const ns = N.list.filter((x) => x.ch === R.ch && x.a === i && !x.color);
      if (ns.length === 1) showNote(ns[0]); else showManager();
      return true;
    }
  }
  return false;
}

/** 一条笔记的详情：改颜色、编辑、手写、删除 */
function wordLabel(n) {
  return n.word ? `<strong>${esc(n.form)}　${esc(n.reading)}</strong>${n.word !== n.form ? '（原形 ' + esc(n.word) + '）' : ''}` : '';
}
function showNote(n) {
  if (!n) return;
  const cs = Object.keys(COLORS_HL).map((c) => `<button data-c="${c}" class="${n.color === c ? 'on' : ''}"><i style="background:${COLORS_HL[c]}"></i></button>`).join('');
  openSheet(`<h3>笔记 <small>${esc(n.chap)} ${esc(n.pg || '')}</small></h3>
    ${wordLabel(n)}
    ${n.text ? `<blockquote class="quote" style="background:${COLORS_HL[n.color] || '#f3f3f3'}55">${esc(n.text)}</blockquote>` : ''}
    ${n.note ? `<div class="ntext">${esc(n.note)}</div>` : ''}
    ${n.ink ? `<img class="nink" src="${n.ink}" alt="">` : ''}
    ${n.text ? `<div class="row"><span>马克笔颜色</span>${cs}</div>` : ''}
    <div class="btnrow"><button id="nTxt">📝 ${n.note ? '改文字' : '加文字'}</button><button id="nInk">✍ ${n.ink ? '改手写' : '加手写'}</button></div>
    <div class="btnrow"><button id="nDel" class="danger">删除</button><button id="nClose">关闭</button></div>`, (sh) => {
    sh.querySelectorAll('[data-c]').forEach((b) => b.onclick = async () => {
      const edited = { ...n, color: b.dataset.c };
      if (!await commitNote(edited)) return;
      n = edited; S.lastColor = n.color; saveS();
      if (n.ch === R.ch) { unpaint(n.id); paintOne(n); }
      showNote(n);
    });
    sh.querySelector('#nTxt').onclick = () => editText(n, false);
    sh.querySelector('#nInk').onclick = () => openInk(n, false);
    sh.querySelector('#nClose').onclick = closeSheet;
    sh.querySelector('#nDel').onclick = async () => {
      if (!await commitNote(n, true)) return;
      closeSheet();
      if (n.ch === R.ch && R.kind !== 'pdf') repaintChapter();
      if (R.kind === 'pdf') pdfNoteBadges();
      toast('已删除');
    };
  });
}

// ---------------- 笔记管理（每本书） ----------------

const kindOf = (n) => (n.word ? 'word' : n.ink ? 'ink' : n.note ? 'text' : 'hl');
const KINDS = { all: '全部', hl: '高亮', text: '文字', ink: '手写', word:'生词' };

/** 打开左边栏的“笔记”页（side.js） */
function showManager() { openSide('notes'); }

function renderManager(box) {
  // 按在书里的先后排序：章 → 段落 → 位置
  const all = [...N.list].sort((x, y) => x.ch - y.ch || x.a - y.a || (x.so || 0) - (y.so || 0));
  const list = all.filter((n) => N.filter === 'all' || kindOf(n) === N.filter);
  const tabs = Object.entries(KINDS).map(([k, v]) =>
    `<button data-f="${k}" class="${N.filter === k ? 'on' : ''}">${v} ${k === 'all' ? all.length : all.filter((n) => kindOf(n) === k).length}</button>`).join('');
  let lastChap = null;
  const items = list.map((n) => {
    const head = n.chap !== lastChap ? `<div class="nchap">${esc(n.chap)}</div>` : '';
    lastChap = n.chap;
    return `${head}<div class="nitem" data-id="${n.id}">
      <div class="nhead"><span class="npg">${esc(n.pg || '')}</span>
        <span class="nk">${{ hl: '🖍 高亮', text: '📝 文字', ink: '✍ 手写', word:'生词' }[kindOf(n)]}</span>
        <span class="nt">${new Date(n.t).toLocaleDateString('zh-CN')}</span><button class="nmore" title="修改 / 删除">⋯</button></div>
      ${wordLabel(n)}
      ${n.text ? `<div class="nq" style="border-color:${COLORS_HL[n.color] || '#ccc'}">${esc(n.text.slice(0, 120))}</div>` : ''}
      ${n.note ? `<div class="ntext">${esc(n.note)}</div>` : ''}
      ${n.ink ? `<img class="nink small" src="${n.ink}" alt="">` : ''}
    </div>`;
  }).join('');
  box.innerHTML = `
    <div class="btnrow"><button id="addT">＋ 文字笔记</button><button id="addI">＋ 手写笔记</button></div>
    <div class="tabs">${tabs}</div>
    <p class="note">${R.kind === 'pdf' ? '新笔记会记在当前这一页。' : (TOUCH ? '长按' : '用鼠标拖选') + '文字，就能高亮或写笔记；上面的按钮会记在现在读到的位置。'}单击一条笔记跳到那里，右边的 ⋯ 可以修改、删除。</p>
    <div class="nlist">${items || '<p class="note" style="text-align:center">还没有笔记</p>'}</div>
    ${all.length ? '<div class="btnrow"><button id="nExport">📋 复制全部笔记（文字）</button></div>' : ''}`;
  box.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { N.filter = b.dataset.f; renderManager(box); }; });
  box.querySelector('#addT').onclick = () => editText(newHere(), true);
  box.querySelector('#addI').onclick = () => openInk(newHere(), true);
  box.querySelector('#nExport')?.addEventListener('click', () => { A.copyText(exportText(all)); toast('已复制，可以粘贴到其他软件里'); });
  box.querySelector('.nlist').onclick = (e) => {
    const it = e.target.closest('.nitem'); if (!it) return;
    const n = N.list.find((x) => x.id === it.dataset.id);
    if (e.target.closest('.nmore')) showNote(n); else gotoNote(n);
  };
}

/** 在当前阅读位置新建一条（不带高亮的）笔记 */
function newHere() {
  if (R.kind === 'pdf') {
    const p = pdfCurrent();
    return { id: 'n' + Date.now(), ch: p, a: 0, color: null, text: '', note: '', ink: null, pg: `p.${p + 1}`, chap: `第 ${p + 1} 页`, t: Date.now() };
  }
  const a = topLeaf();
  return { id: 'n' + Date.now(), ch: R.ch, a, color: null, text: '', note: '', ink: null, pg: pageLabelOf(R.leafs[a]), chap: chapTitle(), t: Date.now() };
}

/** 跳到笔记所在的位置，并让它闪一下 */
function gotoNote(n) {
  if (!n) return;
  closeSheet();
  if (isNarrow()) openSide('');                // 小屏上笔记栏盖住正文，先收起来
  if (R.kind === 'pdf') { pdfGo(n.ch); return; }
  if (n.ch === R.ch && R.doc) { scrollToLeaf(n.a); flash(n); }
  else renderChapter(n.ch, { anchor: n.a, flash: n.id });
}
function flash(n) {
  const els = n.color ? [...R.doc.querySelectorAll(`mark[data-nid="${n.id}"]`)] : [R.leafs[n.a]];
  const vis = els.filter((e) => e && e.getClientRects().length);
  if (!vis.length && els.length) toast('这条笔记在被隐藏的语言里，切换到“中日对照”就能看到');
  vis.forEach((e) => { e.classList.remove('__flash'); void e.offsetWidth; e.classList.add('__flash'); });
}

/** 导出成纯文字 */
function exportText(all) {
  const lines = [`《${R.m.title}》笔记`, ''];
  for (const n of all) {
    lines.push(`【${n.chap}${n.pg ? ' ' + n.pg : ''}】`);
    if (n.word) lines.push(n.form + '【' + n.reading + '】' + (n.form === n.word ? '' : ' 原形：' + n.word));
    if (n.text) lines.push('「' + n.text + '」');
    if (n.note) lines.push('→ ' + n.note);
    if (n.ink) lines.push('（手写笔记，请在App里查看）');
    lines.push('');
  }
  return lines.join('\n');
}

// ---------------- PDF：页面右上角显示 📝 ----------------
function pdfNoteBadges() {
  const v = $('#pdfv');
  v.querySelectorAll('.nbadge').forEach((x) => x.remove());
  const pages = new Set(N.list.map((n) => n.ch));
  pages.forEach((p) => {
    const d = v.querySelector(`.pg[data-i="${p}"]`); if (!d) return;
    const b = document.createElement('button'); b.className = 'nbadge'; b.textContent = '📝';
    b.onclick = (e) => {
      e.stopPropagation();
      const ns = N.list.filter((n) => n.ch === p);
      if (ns.length === 1) showNote(ns[0]); else { N.filter = 'all'; showManager(); }
    };
    d.appendChild(b);
  });
}
