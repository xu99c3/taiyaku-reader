// 仅使用浏览器明确标为本地的日语语音。换章、换模式或关书时让旧回调失效。
'use strict';
const speech = window.speechSynthesis;
const player = { queue:[], pos:0, serial:0, paused:false, voice:null, current:null, active:null };
function japaneseVoice() {
  return speech?.getVoices().find(v => v.localService && /^ja(-|_|$)/i.test(v.lang));
}
speech?.getVoices();

function sentences(text) {
  return [...text.matchAll(/[^。！？!?\n]+[。！？!?]*[」』）”]*/gu)]
    .filter(m => RE_CJK1.test(m[0]))
    .map(m => ({text:m[0].trim(), start:m.index, end:m.index+m[0].length}));
}
function readingQueue(doc, leaves) {
  const queue = [];
  for (const el of leaves) {
    if (!el.getClientRects().length) continue;
    const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const runs = [];
    let text = '', n;
    while ((n = walker.nextNode())) {
      const p = n.parentElement;
      if (!p.closest('.__ja') || p.closest('rt,rp,.__zh,style,script,button')) continue;
      if (!p.getClientRects().length) continue;     // “只看中文”时，标题里的日文是隐藏的，不要读
      runs.push({ node:n, start:text.length, end:text.length + n.length });
      text += n.data;
    }
    for (const s of sentences(text)) {
      const first = runs.find(r => r.end > s.start);
      const last = runs.find(r => r.end >= s.end);
      const range = doc.createRange();
      range.setStart(first.node, s.start-first.start);
      range.setEnd(last.node, s.end-last.start);
      queue.push({el, range, text:s.text});
    }
  }
  return queue;
}
function cancelUtterance() {
  player.serial++;
  if (player.active) speech.cancel();
  player.active = null;
}
function clearSentence() {
  player.current?.classList.remove('__speaking');
  player.current = null;
  R.doc?.defaultView?.CSS?.highlights?.delete('reading');
}
function stopReading() {
  cancelUtterance();
  clearSentence();
  player.queue = [];
  player.voice = null;
  $('#player').classList.add('hidden');
}
function say(text, finish) {
  cancelUtterance();
  const serial = player.serial;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP';
  u.voice = player.voice;
  u.rate = S.speechRate || 1;
  u.onend = () => {
    if (serial !== player.serial) return;
    player.active = null;
    finish();
  };
  u.onerror = () => {
    if (serial !== player.serial) return;
    stopReading(); toast('无法朗读，请检查设备上的日语语音');
  };
  player.active = u;
  speech.speak(u);
}
function playSentence(pos) {
  const item = player.queue[pos];
  if (!item) { stopReading(); toast('本章朗读结束'); return; }
  player.pos = pos;
  player.paused = false;
  clearSentence();
  player.current = item.el;
  const win = R.doc.defaultView;
  if (win.CSS?.highlights && win.Highlight) win.CSS.highlights.set('reading', new win.Highlight(item.range));
  else item.el.classList.add('__speaking');
  const rect = item.range.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > win.innerHeight-110) R.doc.scrollingElement.scrollTop += rect.top-42;
  $('#spoken').textContent = item.text;
  $('#pauseSpeech').textContent = '暂停';
  $('#prevSpeech').disabled = pos === 0;
  $('#player').classList.remove('hidden');
  say(item.text, () => playSentence(pos + ($('#repeatSpeech').checked ? 0 : 1)));
}
function beginReading(single) {
  const voice = japaneseVoice();
  if (!voice) return toast('未找到本地日语语音，请在系统中下载后重试',5500);
  stopReading();
  player.voice = voice;
  if (single) { say(single, stopReading); return; }
  player.queue = readingQueue(R.doc, R.leafs);
  if (!player.queue.length) return toast('没有可见的日文，请检查语言模式');
  const pos = player.queue.findIndex(s => s.range.getBoundingClientRect().bottom > 12);
  closeSheet();
  playSentence(pos < 0 ? 0 : pos);
}
$('#prevSpeech').onclick = () => playSentence(Math.max(0,player.pos-1));
$('#nextSpeech').onclick = () => playSentence(player.pos+1);
$('#endSpeech').onclick = stopReading;
$('#pauseSpeech').onclick = () => {
  if (player.paused) return playSentence(player.pos);
  cancelUtterance();
  player.paused = true;
  $('#pauseSpeech').textContent = '重读';
};
function speechOptions() {
  $('#studyActions').insertAdjacentHTML('beforeend',`
    <div class="row"><label for="speed">日语语速</label><select id="speed">
      ${[0.6,0.8,1,1.2,1.5].map(r=>`<option value="${r}">${r} ×</option>`).join('')}
    </select></div>
    <div class="btnrow"><button class="ok" id="readAloud">从当前句朗读到章末</button></div>
    <p class="note">使用系统本地日语语音。暂停后从本句开头重读。</p>`);
  $('#speed').value = S.speechRate || 1;
  $('#speed').onchange = e => { S.speechRate = Number(e.target.value); saveS(); };
  $('#readAloud').onclick = () => beginReading();
}
