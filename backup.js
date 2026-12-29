// 格式：4 字节清单长度（大端）、清单 SHA-256、UTF-8 JSON 清单、依序拼接的原始文件。
// 不把正文转为 base64。恢复前先校验，然后以新 ID 在同一事务内写入。
'use strict';
const digest = async bytes => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
const fingerprint = async bytes => [...await digest(bytes)].join('.');
const bookRange = id => IDBKeyRange.bound([id], [id, []]);

async function exportShelf() {
  const records = [], parts = [];
  const snapshot = await withDb(['meta', 'notes'], 'readonly', async tx => {
    const meta = await wrap(tx.objectStore('meta').getAll());
    return Promise.all(meta.map(async m => ({
      meta: m, progress: getProg(m.id), notes: JSON.parse(await wrap(tx.objectStore('notes').get(m.id)) || '[]'), files: []
    })));
  });
  if (!snapshot.length) throw new Error('书架上还没有书');
  for (const item of snapshot) {
    const range = bookRange(item.meta.id);
    const [keys, values] = await withDb(['files'], 'readonly', tx => {
      const files = tx.objectStore('files');
      return Promise.all([wrap(files.getAllKeys(range)), wrap(files.getAll(range))]);
    });
    if (!keys.length) throw new Error('书籍内容缺失：' + item.meta.title);
    for (const [i, data] of values.entries()) {
      item.files.push([keys[i][1], data.byteLength, await fingerprint(data)]);
      parts.push(new Blob([data]));
    }
    records.push(item);
  }
  const json = new TextEncoder().encode(JSON.stringify({ format: 'taiyaku/1', records }));
  const header = new DataView(new ArrayBuffer(4));
  header.setUint32(0, json.length);
  return new Blob([header, await digest(json), json, ...parts], { type: 'application/octet-stream' });
}

function checkBackup(ok) {
  if (!ok) throw new Error('备份不完整或格式不支持');
}
function validateBook({ meta: m, notes, progress, files }) {
  const str = x => typeof x === 'string';
  const num = x => Number.isSafeInteger(x) && x >= 0;
  checkBackup(['pdf','txt','epub'].includes(m.type) && str(m.title) && (!m.cover || str(m.cover)) && (!m.author || str(m.author)));
  checkBackup(Array.isArray(files) && files.length && Array.isArray(notes));
  const paths = new Set(files.map(f => f[0]));
  checkBackup(paths.size === files.length);
  if (m.type === 'txt') checkBackup(paths.has('x/text.txt'));
  if (m.type === 'epub') {
    checkBackup(Array.isArray(m.spine) && m.spine.length && m.spine.every(p => str(p) && paths.has('x/' + p)));
    checkBackup(Array.isArray(m.toc) && m.toc.every(t => str(t.t) && str(t.p) && num(t.l)));
  }
  if (m.type === 'pdf') checkBackup(paths.has('book.pdf') && Array.isArray(m.sizes) && m.pages > 0 &&
    m.sizes.length === m.pages && m.sizes.every(([w,h]) => Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0));
  if (progress) checkBackup(num(progress.ch) && (m.type === 'pdf' || num(progress.a)) &&
    Number.isFinite(progress.pct) && progress.pct >= 0 && progress.pct <= 100);
  for (const n of notes) {
    if (n.word) checkBackup(str(n.word) && str(n.form) && str(n.reading));
    checkBackup(str(n.id) && /^n\d+$/.test(n.id) && num(n.ch) && num(n.a) &&
      str(n.text) && str(n.note) && str(n.chap) && (!n.pg || str(n.pg)) &&
      (n.color === null || (Object.hasOwn(COLORS_HL,n.color) && str(n.color) && num(n.so) && num(n.eo) && num(n.b))) &&
      (!n.ink || (str(n.ink) && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(n.ink))));
  }
}

async function restoreShelf(file) {
  checkBackup(file.size >= 36);
  const head = await file.slice(0,36).arrayBuffer();
  const length = new DataView(head).getUint32(0);
  let pos = length + 36;
  checkBackup(pos <= file.size);
  const json = await file.slice(36,pos).arrayBuffer();
  const hash = await digest(json);
  checkBackup(new Uint8Array(head,4).every((v,i) => v === hash[i]));
  const { format, records } = JSON.parse(new TextDecoder().decode(json));
  checkBackup(format === 'taiyaku/1' && Array.isArray(records) && records.length);
  for (const item of records) {
    validateBook(item);
    item.meta.id = 'b' + crypto.randomUUID();
    item.meta.restoredProgress = item.progress || null;
    item.meta.added = Date.now();
    item.data = [];
    for (const [path, size, sum] of item.files) {
      checkBackup(typeof path === 'string' && Number.isSafeInteger(size) && size >= 0 && pos + size <= file.size);
      const bytes = await file.slice(pos, pos + size).arrayBuffer();
      checkBackup(await fingerprint(bytes) === sum);
      item.data.push([path, bytes]);
      pos += size;
    }
  }
  checkBackup(pos === file.size);
  await withDb(['meta','notes','files'], 'readwrite', tx => {
    for (const {meta, notes, data} of records) {
      tx.objectStore('meta').add(meta, meta.id);
      tx.objectStore('notes').add(JSON.stringify(notes), meta.id);
      for (const [path, bytes] of data) tx.objectStore('files').add(bytes, [meta.id, path]);
    }
  });
  for (const {meta, notes} of records) {
    mem.meta.set(meta.id, meta);
    mem.notes.set(meta.id, JSON.stringify(notes));
  }
  loadBooks();
  return records.length;
}

let backingUp = false;
async function backupAction(file) {
  if (backingUp) return;
  if (savingNote) return toast('请稍候，笔记正在保存');
  backingUp = true;
  closeSheet();
  $('#btnBackup').disabled = true;
  toast(file ? '正在校验并恢复…' : '正在生成备份…', 600000);
  try {
    if (file) {
      const count = await restoreShelf(file);
      toast('已恢复 ' + count + ' 本书，原书未改动');
    } else {
      const url = URL.createObjectURL(await exportShelf());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Taiyaku-' + new Date().toISOString().slice(0,10) + '.taiyaku';
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 120000);
      toast('备份已生成，请确认文件已保存');
    }
  } catch (err) { toast('操作失败：' + friendly(err), 6500); }
  finally { backingUp = false; $('#btnBackup').disabled = false; }
}
$('#btnBackup').onclick = () => {
  openSheet(`<h3>书架备份</h3><p class="note">包含书籍、高亮、文字和手写笔记、书签、生词和阅读进度。文件未加密，请妥善保管。只恢复可信的备份。</p>
    <div class="btnrow"><button id="restore">恢复为副本</button><button id="backup" class="ok">导出全部</button></div>`);
  $('#backup').onclick = () => backupAction();
  $('#restore').onclick = () => $('#backupFile').click();
};
$('#backupFile').onchange = e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) backupAction(file);
};
