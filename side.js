// ===== 左边栏：目录 / 笔记 =====
// 大屏（iPad 横屏、电脑）上固定在左边；小屏（iPhone）上盖在正文上面，选完自动收起来
'use strict';

let sideTab = '';        // '' = 关着，'toc' = 目录，'notes' = 笔记
let sideCh = -1;         // 目录里现在标着第几章

/** 打开左边栏的某一页；tab 为空 = 关闭 */
function openSide(tab) {
  const at = R.kind !== 'pdf' && R.doc ? topLeaf() : null;   // 边栏开关会改变正文宽度，先记住读到哪一段
  const pg = R.kind === 'pdf' ? pdfCurrent() : 0;
  const changed = !!sideTab !== !!tab;
  sideTab = tab; S.side = tab; saveS();
  $('#side').classList.toggle('hidden', !tab);
  document.querySelectorAll('.sidetabs button').forEach((b) => b.classList.toggle('on', !!tab && b.dataset.tab === tab));
  hideSelBar();
  if (tab === 'toc') renderToc(); else if (tab === 'notes') renderManager($('#sidebody'));
  if (!changed) return;
  if (at !== null) scrollToLeaf(at);
  if (R.kind === 'pdf') pdfLayout(pg);
}
/** 从边栏跳转以后：小屏上把边栏收起来 */
function sideJumped() { if (isNarrow()) openSide(''); }
const toggleSide = (tab) => openSide(sideTab === tab ? '' : tab);

/** 内容变了，如果正开着这一页就重画 */
function refreshSide(tab) {
  if (sideTab !== tab || !R.m) return;
  const box = $('#sidebody'), y = box.scrollTop;
  if (tab === 'notes') renderManager(box); else renderToc();
  box.scrollTop = y;
}

function renderToc() {
  const box = $('#sidebody');
  sideCh = R.ch;
  if (R.kind === 'pdf') { renderPdfToc(box); return; }
  const cur = currentTocEntry();
  box.innerHTML = '<div class="toc">' + R.m.toc.map((t, k) =>
    `<a href="#" data-k="${k}" class="l${Math.min(t.l, 4)} ${t === cur ? 'cur' : ''}">${esc(t.t)}</a>`).join('') + '</div>';
  box.querySelector('.cur')?.scrollIntoView({ block: 'center' });
  box.onclick = null;
  box.querySelector('.toc').onclick = (e) => {
    const a = e.target.closest('a'); if (!a) return;
    e.preventDefault();
    const t = R.m.toc[+a.dataset.k];
    const i = R.m.spine.indexOf(t.p);
    if (i < 0) return toast('找不到这一节');
    sideJumped();
    if (i === R.ch && R.doc) {
      if (t.h) R.doc.getElementById(t.h)?.scrollIntoView(); else R.doc.scrollingElement.scrollTop = 0;
    } else renderChapter(i, { hash: t.h });
  };
}

/** 换章时，目录里的高亮跟着走 */
function sideChapterChanged() {
  if (sideTab === 'toc' && sideCh !== R.ch) renderToc();
}

document.querySelectorAll('.sidetabs button').forEach((b) => { b.onclick = () => openSide(b.dataset.tab); });
