// ===== 手机里的“小仓库”：书和笔记的保存 =====
// 安卓版、电脑版靠 Kotlin / Node.js 读写文件；网页不能直接读写硬盘，
// 所以这里用浏览器自带的数据库 IndexedDB，把书和笔记存在本机（不会上传到任何地方）。
//
// 做法：启动时把“书的信息”和“笔记”全部读进内存（mem），界面随时能直接取；
//       改动提交成功后再更新内存。书的正文、图片很大，只放在数据库里，
//       由 sw.js 在需要时取出来显示。
'use strict';

const DB_NAME = 'taiyaku-reader';              // sw.js 里也要用同样的名字和版本
const DB_VER = 1;

const wrap = (req) => new Promise((ok, ng) => { req.onsuccess = () => ok(req.result); req.onerror = () => ng(req.error); });
const done = (tx) => new Promise((ok, ng) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => ng(tx.error || new Error('写入失败')); });

let dbp = null;
function openDb() {
  return (dbp ??= new Promise((ok, ng) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('meta');            // 书的ID → 书的信息（书名、目录……）
      db.createObjectStore('notes');           // 书的ID → 笔记（JSON 文字）
      db.createObjectStore('files');           // [书的ID, 路径] → 文件内容
    };
    r.onsuccess = () => {
      // iOS 有时会在后台断开数据库 → 下次用的时候重新打开
      r.result.onclose = () => { dbp = null; };
      ok(r.result);
    };
    r.onerror = () => { dbp = null; ng(r.error); };
  }));
}
/** 开一次“事务”：fn 里的读写要么全部成功，要么全部不算 */
async function withDb(stores, mode, fn) {
  for (let i = 0; ; i++) {
    const db = await openDb();
    let tx;
    try { tx = db.transaction(stores, mode); } catch (e) { dbp = null; if (i) throw e; continue; }   // 连接断了 → 重连一次
    const fin = done(tx);
    fin.catch(() => {});
    let out;
    try { out = await fn(tx); }
    catch (err) {
      try { tx.abort(); } catch { /* 事务已经结束 */ }
      throw err;
    }
    await fin;
    return out;
  }
}

const mem = { meta: new Map(), notes: new Map() };
const handlers = {};
const emit = (name, ...a) => handlers[name]?.(...a);
/** 后台写数据库；失败要告诉用户，不能悄悄丢掉笔记 */
const write = (stores, fn) => withDb(stores, 'readwrite', fn).catch((e) => toast('⚠ 没有保存成功：' + friendly(e), 6000));
const friendly = (e) => (/quota/i.test(e?.name + e?.message) ? '手机空间不够了' : e?.message || String(e));

// 方法名和安卓版的 MainActivity.JsBridge 一样，所以界面代码可以共用
window.Android = {
  async init() {
    await withDb(['meta', 'notes'], 'readonly', async (tx) => {
      for (const s of ['meta', 'notes']) {
        const st = tx.objectStore(s);
        const [keys, vals] = await Promise.all([wrap(st.getAllKeys()), wrap(st.getAll())]);
        keys.forEach((k, i) => mem[s].set(k, vals[i]));
      }
    });
  },
  on(name, fn) { handlers[name] = fn; },
  importBook() { $('#filepick').click(); },
  importDropped: (files) => importFiles(files),
  listBooks: () => JSON.stringify([...mem.meta.values()]),
  saveMeta(id, json) {
    const m = JSON.parse(json); mem.meta.set(id, m);
    write(['meta'], (tx) => { tx.objectStore('meta').put(m, id); });
  },
  deleteBook(id) {
    mem.meta.delete(id); mem.notes.delete(id);
    write(['meta', 'notes', 'files'], (tx) => {
      tx.objectStore('meta').delete(id); tx.objectStore('notes').delete(id);
      tx.objectStore('files').delete(IDBKeyRange.bound([id], [id, []]));   // 这本书的所有文件
    });
  },
  loadNotes: (id) => mem.notes.get(id) || '[]',
  async saveNotes(id, json) {
    const previous = mem.notes.get(id);
    await withDb(['notes'], 'readwrite', async (tx) => {
      const st = tx.objectStore('notes');
      if (await wrap(st.get(id)) !== previous) throw new Error('笔记已在其他窗口修改，请重新打开应用');
      st.put(json, id);
    });
    mem.notes.set(id, json);
  },
  copyText(t) {
    navigator.clipboard?.writeText(t).catch(() => toast('复制失败，请长按文字手动复制'));
  },
  openUrl(u) { if (/^https?:/i.test(u)) window.open(u, '_blank', 'noopener'); },
  keepScreenOn(on) { wantAwake = on; awake(); },
  fullscreen() {},
  version: () => APP_VERSION,
};

// ---------------- 屏幕常亮 ----------------
let wantAwake = false, lock = null;
async function awake() {
  try {
    if (wantAwake && !lock && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
      if (!wantAwake) lock?.release();
    } else if (!wantAwake && lock) { lock.release(); lock = null; }
  } catch { /* 旧系统不支持，或者正在省电模式 */ }
}
document.addEventListener('visibilitychange', awake);   // 切出去再回来时系统会取消常亮，重新申请

// ---------------- 导入 ----------------
let lastId = 0;
async function importFiles(files) {
  emit('import-start', files.length);
  // 请浏览器把数据标成“重要”，空间紧张时不要自动清掉
  navigator.storage?.persist?.().catch(() => {});
  const ok = [];
  for (const f of files) {
    try { ok.push(await importOne(f)); } catch (e) { emit('import-error', f.name, friendly(e)); }
  }
  emit('import-done', ok);
}

async function importOne(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const type = detectType(buf, file.name);
  let files;
  if (type === 'epub') files = unzipEpub(buf);
  else if (type === 'pdf') files = { 'book.pdf': buf };
  else files = { 'x/text.txt': new TextEncoder().encode(decodeText(buf)) };
  lastId = Math.max(Date.now(), lastId + 1);
  const id = 'b' + lastId;
  const meta = { id, type, title: file.name.replace(/\.[^.]+$/, ''), file: file.name, added: Date.now() };
  // 正文先写进数据库；书的信息等目录解析成功后由 saveMeta 写（中途失败的话 deleteBook 会清掉）
  await withDb(['files'], 'readwrite', (tx) => {
    const st = tx.objectStore('files');
    // slice()：只存这个文件自己的那一段内存，不要把整个压缩包的缓冲区都存进去
    for (const [p, d] of Object.entries(files)) st.put(d.byteLength === d.buffer.byteLength ? d.buffer : d.slice().buffer, [id, p]);
  });
  return meta;
}

/** 看文件开头判断格式：ZIP(PK) → EPUB，%PDF → PDF，其它当文本 */
function detectType(b, name) {
  if (b[0] === 0x50 && b[1] === 0x4b) return 'epub';
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'pdf';
  if (/\.epub$/i.test(name)) throw new Error('文件损坏，或者不是真正的 EPUB');
  if (/\.pdf$/i.test(name)) throw new Error('文件损坏，或者不是真正的 PDF');
  if (!/\.(txt|text|md)$/i.test(name)) throw new Error('不支持这种格式，请选 EPUB、PDF 或 TXT');
  return 'txt';
}

/** EPUB 其实就是一个 ZIP 压缩包，用 fflate（vendor/fflate）解压 */
function unzipEpub(buf) {
  let z;
  try { z = fflate.unzipSync(buf); } catch { throw new Error('EPUB 解压失败，文件可能不完整'); }
  if (!z['META-INF/container.xml']) throw new Error('这不是 EPUB 文件（找不到 META-INF/container.xml）');
  const out = {};
  for (const [p, d] of Object.entries(z)) if (!p.endsWith('/')) out['x/' + p] = d;
  return out;
}

/** TXT 的编码判断：中文常见 GB18030(GBK)，日文常见 Shift_JIS，现在的多是 UTF-8 */
function decodeText(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { /* 不是 UTF-8 */ }
  // 用 Shift_JIS 解出来平假名很多 → 日文；否则当中文 GB18030
  const sj = new TextDecoder('shift_jis').decode(b);
  const kana = (sj.match(/[\u3041-\u3096]/g) || []).length;
  return kana > sj.length / 20 ? sj : new TextDecoder('gb18030').decode(b);
}
