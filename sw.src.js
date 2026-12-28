// ===== Service Worker：让网页变成“断网也能用的 App” =====
// 它住在浏览器后台，网页发出的每个请求都先经过这里（相当于安卓版的 LocalServer.kt）：
//   books/<书ID>/...   → 从手机数据库 IndexedDB 里取出书的内容
//   其它               → 程序自己的文件，第一次打开时全部存到手机里，之后不需要网络
// 注意：不要直接改 sw.js，它是 tools/build.mjs 用 sw.src.js 生成的（填上文件清单和版本号）。
'use strict';

const FILES = [/*FILES*/];
const CACHE = 'app-' + '/*VERSION*/';
const BASE = new URL('./', self.location).pathname;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('app-') && k !== CACHE) await caches.delete(k);   // 删掉旧版本
    await self.clients.claim();
  })());
});
// 用户点了“更新” → 新版本马上接手
self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(BASE)) return;
  const rel = u.pathname.slice(BASE.length);
  if (rel.startsWith('books/')) e.respondWith(book(decodeURIComponent(rel), u.searchParams.get('as') === 'html'));
  else e.respondWith(caches.open(CACHE).then((c) => c.match(rel === '' ? './' : e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});

// ---------------- 书的内容 ----------------
let dbp = null;
function openDb() {
  return (dbp ??= new Promise((ok, ng) => {
    const r = indexedDB.open('taiyaku-reader', 1);
    r.onupgradeneeded = () => r.transaction.abort();   // 数据库应该由 bridge.js 建好，这里不建
    r.onsuccess = () => {
      r.result.onclose = () => { dbp = null; };
      r.result.onversionchange = () => { r.result.close(); dbp = null; };
      ok(r.result);
    };
    r.onerror = () => { dbp = null; ng(r.error); };
  }));
}
async function readFile(key) {
  for (let i = 0; ; i++) {
    try {
      const db = await openDb();
      return await new Promise((ok, ng) => {
        const q = db.transaction('files').objectStore('files').get(key);
        q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error);
      });
    } catch (e) { dbp = null; if (i) throw e; }           // 连接断了 → 重连一次
  }
}

const MIME = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8',
  xhtml: 'application/xhtml+xml', xht: 'application/xhtml+xml', xml: 'application/xhtml+xml',
  opf: 'application/xml', ncx: 'application/xml', css: 'text/css', txt: 'text/plain; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', mp3: 'audio/mpeg', mp4: 'video/mp4', pdf: 'application/pdf',
};

async function book(rel, asHtml) {
  try {
    const [, id, path] = rel.match(/^books\/([^/]+)\/(.+)$/) || [];
    const data = id && await readFile([id, path]);
    if (!data) return new Response('Not Found', { status: 404 });
    // as=html：有的 EPUB 网页写得不规范，严格的 XHTML 解析会报错，网页会要求改用宽松的 HTML 方式再发一次
    const type = asHtml ? MIME.html : MIME[path.split('.').pop().toLowerCase()] || 'application/octet-stream';
    return new Response(data, { headers: {
      'content-type': type,
      // 安全：书里带的 JavaScript 一律不运行，也不许连外网（只能显示书自己的图片、样式、字体）
      'content-security-policy': "default-src 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; media-src 'self' data:; form-action 'none'; base-uri 'none'",
    } });
  } catch (err) { return new Response(String(err), { status: 500 }); }
}
