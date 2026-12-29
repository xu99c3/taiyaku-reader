// 在识别语言、生成段落索引后才装饰日文。读音由 CSS 生成，避免改变笔记的字符位置。
'use strict';
const decorated = new WeakSet();
function decorateJapanese(doc) {
  if (decorated.has(doc)) return;
  decorated.add(doc);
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
  stopReading();
  openSheet(`<h3>日语学习 <small>日本語</small></h3>
    <label class="row">自动注音<input id="kana" type="checkbox" ${S.furigana?'checked':''}></label>
    <p class="note">按离线基础词表标注，保留原书注音。多音词请结合上下文判断。</p>
    <div id="studyActions"></div>
    <div class="btnrow"><button class="ok" id="studyDone">完成</button></div>`);
  studyWords();
  speechOptions();
  $('#kana').onchange = e => {
    const i = topLeaf();
    S.furigana = e.target.checked;
    if (S.furigana) decorateJapanese(R.doc);
    R.doc.body.classList.toggle('__kana', S.furigana);
    saveS(); scrollToLeaf(i);
  };
  $('#studyDone').onclick = closeSheet;
}
$('#btnStudy').onclick = studyMenu;

// 词条与原句按书保存，复用笔记的定位、持久化和备份。
function wordCard(form, leaf, suppliedReading = '') {
  const entry = lexicon.get(form);
  const lemma = entry?.lemma || form;
  const saved = N.list.find(n => n.word === lemma);
  const a = R.leafs.indexOf(leaf);
  if (a === -1) return;
  const context = plainJapanese(leaf).match(/[^。！？!?]+[。！？!?]*/gu)?.find(s => s.includes(form)) || leaf.textContent;
  const reading = suppliedReading || entry?.reading || saved?.reading || '';
  openSheet(`<h3>${esc(form)} <small>${entry && lemma !== form ? '原形 · ' + esc(lemma) : '日语词条'}</small></h3>
    <blockquote class="quote">${esc(context.slice(0,300))}</blockquote>
    <label class="wordInput">读音<input id="wordReading" value="${esc(reading)}" placeholder="填写假名" maxlength="120"></label>
    <label class="wordInput">释义<input id="wordMeaning" value="${esc(saved?.note || entry?.meaning || '')}" placeholder="词库未收录，可手动填写" maxlength="500"></label>
    <div class="btnrow"><button id="speakWord">发音</button><button id="wordClose">关闭</button><button class="ok" id="wordAdd">${saved?'查看已收藏':'加入生词本'}</button></div>`);
  $('#speakWord').onclick = () => beginReading($('#wordReading').value.trim() || form);
  $('#wordClose').onclick = closeSheet;
  if (saved) {
    $('#wordReading').readOnly = true;
    $('#wordMeaning').readOnly = true;
  }
  $('#wordAdd').onclick = async () => {
    if (saved) return showNote(saved);
    const note = $('#wordMeaning').value.trim();
    if (!note) return toast('请先填写释义');
    const n = { ...newHere(), a, pg:pageLabelOf(leaf), word:lemma, form, reading:$('#wordReading').value.trim(),
      note, text:context.slice(0,300) };
    if (await commitNote(n)) {
      closeSheet();
      if (R.doc && n.ch === R.ch) paintOne(n);
      toast('已加入本书生词本');
    }
  };
}
function plainJapanese(el) {
  const copy = el.cloneNode(true);
  copy.querySelectorAll('rt,rp,.__zh,script,style').forEach(e => e.remove());
  return copy.textContent.trim();
}
function studyClick(target) {
  if (!S.lookup) return false;
  const term = target.closest('[data-term],ruby');
  if (!term || term.closest('.__zh')) return false;
  const leaf = R.leafs[leafIndexOf(term)];
  if (!leaf) return false;
  const wrapper = term.closest('[data-term]');
  const word = wrapper?.dataset.term || plainJapanese(term);
  if (!word) return false;
  wordCard(word, leaf, term.querySelector('rt')?.textContent.trim());
  return true;
}
function studyWords() {
  const box = $('#studyActions');
  box.innerHTML = `<label class="row">点词查义<input id="lookup" type="checkbox" ${S.lookup?'checked':''}></label>
    <p class="note">开启后点下划线词语查义。未收录的词可选中后点“查词”。</p>
    <div class="btnrow"><button id="wordList">本书生词本 · ${N.list.filter(n=>n.word).length}</button></div>`;
  $('#lookup').onchange = e => {
    S.lookup = e.target.checked;
    if (S.lookup) decorateJapanese(R.doc);
    R.doc.body.classList.toggle('__lookup', S.lookup);
    saveS();
  };
  $('#wordList').onclick = () => { closeSheet(); N.filter = 'word'; showManager(); };
}
