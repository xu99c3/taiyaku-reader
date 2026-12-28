// 在识别语言、生成段落索引后才装饰日文。读音由 CSS 生成，避免改变笔记的字符位置。
'use strict';
function decorateJapanese(doc) {
  const w = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let t;
  while ((t = w.nextNode())) {
    const el = t.parentElement;
    if (el.closest('ruby,rt,rp,script,style,button,textarea,svg,math,pre,code,.__zh')) continue;
    if (el.closest('.__ja')) nodes.push(t);
  }
  for (const node of nodes) {
    let pos = 0;
    const frag = doc.createDocumentFragment();
    for (const {index, entry} of findWords(node.data)) {
      const {form, reading} = entry;
      frag.append(node.data.slice(pos,index));
      const span = doc.createElement('span');
      span.dataset.term = form;
      const ends = form.match(/[ぁ-ん]+$/)?.[0] || '';
      const ruby = doc.createElement('ruby');
      ruby.className = '__autoRuby';
      ruby.textContent = form.slice(0,form.length-ends.length);
      const rt = doc.createElement('rt');
      rt.dataset.kana = reading.slice(0,reading.length-ends.length);
      ruby.append(rt);
      span.append(ruby, ends);
      frag.append(span);
      pos = index + form.length;
    }
    if (pos) { frag.append(node.data.slice(pos)); node.replaceWith(frag); }
  }
  doc.body.classList.toggle('__kana', !!S.furigana);
  doc.body.classList.toggle('__lookup', !!S.lookup);
}

function studyMenu() {
  if (!R.doc) return;
  openSheet(`<h3>日语学习 <small>日本語</small></h3>
    <label class="row">自动注音<input id="kana" type="checkbox" ${S.furigana?'checked':''}></label>
    <p class="note">按离线基础词表标注，保留原书注音。多音词请结合上下文判断。</p>
    <div id="studyActions"></div>
    <div class="btnrow"><button class="ok" id="studyDone">完成</button></div>`);
  $('#kana').onchange = e => {
    const i = topLeaf();
    S.furigana = e.target.checked;
    R.doc.body.classList.toggle('__kana', S.furigana);
    saveS(); scrollToLeaf(i);
  };
  $('#studyDone').onclick = closeSheet;
}
$('#btnStudy').onclick = studyMenu;
