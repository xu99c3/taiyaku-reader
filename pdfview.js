// ===== PDF 阅读 =====
// PDF 不是网页，没法分出中文/日文段落，所以只能“看图”。
// 安卓版用系统自带的 PdfRenderer；网页里用 Mozilla 的 pdf.js（vendor/pdfjs，Firefox 也用它）。
// 每一页画在一个 <canvas> 上，滚到附近才画，离远了就擦掉（几百页的 PDF 也不占很多内存）。
'use strict';

let pdfObs = null;
let pdfTask = null;      // 正在打开的 PDF（关书时要销毁）
let pdfDoc = null;

const PDFJS = BASE + 'vendor/pdfjs/';
/** 用 pdf.js 打开一本书的 PDF，返回“加载任务”，它的 .promise 是文档 */
async function loadPdf(id) {
  const lib = await import(PDFJS + 'pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
  return lib.getDocument({
    url: `${BASE}books/${id}/book.pdf`,
    cMapUrl: PDFJS + 'cmaps/', cMapPacked: true,            // 没有内嵌字体的日文/中文 PDF 需要
    standardFontDataUrl: PDFJS + 'standard_fonts/',
    wasmUrl: PDFJS + 'wasm/', iccUrl: PDFJS + 'iccs/',
  });
}

/** 导入时：读出页数和每页的宽高（先按比例占好位置，滚动时才不会跳） */
async function parsePdf(m) {
  const task = await loadPdf(m.id);
  try {
    const doc = await task.promise;
    const sizes = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const v = (await doc.getPage(i)).getViewport({ scale: 1 });
      sizes.push([Math.round(v.width * 10) / 10, Math.round(v.height * 10) / 10]);
    }
    return { ...m, pages: sizes.length, sizes };
  } catch (e) {
    throw new Error(e.name === 'PasswordException' ? '这个 PDF 有密码，打不开' : 'PDF 文件损坏或不支持');
  } finally { task.destroy(); }
}

async function openPdf(m) {
  R.m = m; R.kind = 'pdf'; R.doc = null; R.ch = 0;
  loadNotes(m.id);
  R.zoom = +(localStorage.getItem('pdfzoom') || 100);
  frame.classList.add('hidden');
  $('#reader').classList.add('pdf');     // PDF 不能切换语言
  const v = $('#pdfv'); v.classList.remove('hidden');
  v.innerHTML = m.sizes.map((s, i) => `<div class="pg" data-i="${i}"><span>${i + 1}</span></div>`).join('');
  v.focus();
  const p = getProg(m.id);
  pdfLayout(p ? p.ch : 0);
  v.onscroll = throttle(pdfSave, 300);
  v.onclick = () => { if (isNarrow()) toggleBars(); };

  const task = pdfTask = await loadPdf(m.id);
  const doc = await task.promise;
  if (pdfTask !== task) return;               // 还没打开完就关掉了
  pdfDoc = doc;
  pdfWatch();
}

function closePdf() {
  pdfObs?.disconnect(); pdfObs = null;
  pdfTask?.destroy(); pdfTask = null; pdfDoc = null;
  $('#pdfv').innerHTML = ''; $('#pdfv').onscroll = null;
}

/** 监视每一页：进入可视范围（上下多留 1200px）就画，离开就擦掉 */
function pdfWatch() {
  pdfObs?.disconnect();
  if (!pdfDoc) return;
  pdfObs = new IntersectionObserver((ents) => {
    for (const e of ents) if (e.isIntersecting) drawPage(e.target); else clearPage(e.target);
  }, { root: $('#pdfv'), rootMargin: '1200px 0px' });
  $('#pdfv').querySelectorAll('.pg').forEach((d) => pdfObs.observe(d));
}

async function drawPage(d) {
  if (d.job) return;
  const job = d.job = {};                     // job 用来判断“画到一半是不是已经不需要了”
  try {
    const page = await pdfDoc.getPage(+d.dataset.i + 1);
    if (d.job !== job) return;
    // iPhone 对画布的总大小有限制 → 一页最多约 800 万像素
    const ratio = Math.min(3, window.devicePixelRatio || 1, Math.sqrt(8e6 / (d.clientWidth * d.clientHeight)));
    const vp = page.getViewport({ scale: d.clientWidth * ratio / page.getViewport({ scale: 1 }).width });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    job.task = page.render({ canvas: c, viewport: vp });
    await job.task.promise;
    if (d.job === job) d.prepend(c);
  } catch (e) {
    if (d.job === job) { d.job = null; console.log('PDF 第', d.dataset.i, '页：', e.message); }
  }
}
function clearPage(d) {
  d.job?.task?.cancel(); d.job = null;
  const c = d.querySelector('canvas');
  if (c) { c.width = c.height = 0; c.remove(); }   // 宽高设成 0，iPhone 才会马上释放内存
}

/** 按缩放比例排版每一页（100% = 正好放进窗口宽度，最宽 1000）。keep：排完以后回到第几页 */
function pdfLayout(keep = pdfCurrent()) {
  const v = $('#pdfv');
  const W = Math.min(1000, v.clientWidth - (isNarrow() ? 8 : 40)) * R.zoom / 100;
  v.querySelectorAll('.pg').forEach((d) => {
    const [pw, ph] = R.m.sizes[+d.dataset.i];
    clearPage(d);                             // 大小变了，按新清晰度重新画
    d.style.width = W + 'px'; d.style.height = (W * ph / pw) + 'px';
  });
  v.classList.toggle('dark', S.theme === 'dark');   // 夜间模式：页面反色（见 app.css）
  applyTheme();
  pdfNoteBadges();
  pdfGo(keep);
  pdfWatch();
}

function pdfCurrent() {
  const v = $('#pdfv');
  for (const d of v.querySelectorAll('.pg')) if (d.offsetTop + d.offsetHeight > v.scrollTop + 60) return +d.dataset.i;
  return Math.max(0, (R.m?.pages || 1) - 1);
}
function pdfGo(i) {
  const d = $('#pdfv').querySelector(`.pg[data-i="${i}"]`);
  if (d) $('#pdfv').scrollTop = d.offsetTop - 10;
  updatePdfInfo(i);
}
function pdfSave() {
  if (R.kind !== 'pdf' || !R.m) return;
  const i = pdfCurrent();
  setProg(R.m.id, { ch: i, pct: Math.round(((i + 1) / R.m.pages) * 1000) / 10 });
  updatePdfInfo(i);
}
function updatePdfInfo(i) {
  $('#rTitle').textContent = R.m.title;
  $('#rInfo').innerHTML = `第 ${i + 1} / ${R.m.pages} 页　<small>${Math.round(((i + 1) / R.m.pages) * 100)}%</small>`;
}
function pdfPageBy(n) {
  const v = $('#pdfv'); v.scrollBy({ top: (v.clientHeight - 60) * n, behavior: 'smooth' });
}

/** 左边栏的“目录”页：PDF 自带的书签（如果有）+ 输入页码跳转 */
async function renderPdfToc(box) {
  box.innerHTML = `<div class="jump"><input id="pgIn" type="number" min="1" max="${R.m.pages}" placeholder="页码 1 ~ ${R.m.pages}"><button id="pgGo">跳转</button></div>
    <p class="note">PDF 是“图片式”的版面，不能切换中文/日文。想切换语言，请导入同一本书的 EPUB 版。</p><div class="toc"></div>`;
  const go = () => { const n = +$('#pgIn').value; if (n >= 1 && n <= R.m.pages) { sideJumped(); pdfGo(Math.floor(n) - 1); } };
  $('#pgGo').onclick = go;
  $('#pgIn').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  const doc = pdfDoc;
  if (!doc) return;
  const list = [];
  const walk = (items, l) => { for (const it of items || []) { list.push({ t: it.title, dest: it.dest, l }); walk(it.items, l + 1); } };
  try { walk(await doc.getOutline(), 1); } catch { return; }
  const toc = box.querySelector('.toc');
  if (!toc || pdfDoc !== doc) return;
  toc.innerHTML = list.map((t, k) => `<a href="#" data-k="${k}" class="l${Math.min(t.l, 4)}">${esc(t.t)}</a>`).join('');
  toc.onclick = async (e) => {
    const a = e.target.closest('a'); if (!a) return;
    e.preventDefault();
    try {
      let dest = list[+a.dataset.k].dest;
      if (typeof dest === 'string') dest = await doc.getDestination(dest);
      const p = typeof dest[0] === 'number' ? dest[0] : await doc.getPageIndex(dest[0]);
      sideJumped(); pdfGo(p);
    } catch { toast('这个书签没有指向页面'); }
  };
}
