// 自动生成，请改 sw.src.js
// ===== Service Worker：让网页变成“断网也能用的 App” =====
// 它住在浏览器后台，网页发出的每个请求都先经过这里（相当于安卓版的 LocalServer.kt）：
//   books/<书ID>/...   → 从手机数据库 IndexedDB 里取出书的内容
//   其它               → 程序自己的文件，第一次打开时全部存到手机里，之后不需要网络
// 注意：不要直接改 sw.js，它是 tools/build.mjs 用 sw.src.js 生成的（填上文件清单和版本号）。
'use strict';

const FILES = [
  "./",
  "app.css",
  "app.js",
  "backup.js",
  "bilingual.js",
  "bridge.js",
  "epub.js",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-256.png",
  "index.html",
  "lexicon.js",
  "manifest.webmanifest",
  "notes.js",
  "pdfview.js",
  "reader.js",
  "side.js",
  "speech.js",
  "study.js",
  "util.js",
  "vendor/fflate/index.js",
  "vendor/pdfjs/cmaps/78-EUC-H.bcmap",
  "vendor/pdfjs/cmaps/78-EUC-V.bcmap",
  "vendor/pdfjs/cmaps/78-H.bcmap",
  "vendor/pdfjs/cmaps/78-RKSJ-H.bcmap",
  "vendor/pdfjs/cmaps/78-RKSJ-V.bcmap",
  "vendor/pdfjs/cmaps/78-V.bcmap",
  "vendor/pdfjs/cmaps/78ms-RKSJ-H.bcmap",
  "vendor/pdfjs/cmaps/78ms-RKSJ-V.bcmap",
  "vendor/pdfjs/cmaps/83pv-RKSJ-H.bcmap",
  "vendor/pdfjs/cmaps/90ms-RKSJ-H.bcmap",
  "vendor/pdfjs/cmaps/90ms-RKSJ-V.bcmap",
  "vendor/pdfjs/cmaps/90msp-RKSJ-H.bcmap",
  "vendor/pdfjs/cmaps/90msp-RKSJ-V.bcmap",
  "vendor/pdfjs/cmaps/90pv-RKSJ-H.bcmap",
  "vendor/pdfjs/cmaps/90pv-RKSJ-V.bcmap",
  "vendor/pdfjs/cmaps/Add-H.bcmap",
  "vendor/pdfjs/cmaps/Add-RKSJ-H.bcmap",
  "vendor/pdfjs/cmaps/Add-RKSJ-V.bcmap",
  "vendor/pdfjs/cmaps/Add-V.bcmap",
  "vendor/pdfjs/cmaps/Adobe-CNS1-0.bcmap",
  "vendor/pdfjs/cmaps/Adobe-CNS1-1.bcmap",
  "vendor/pdfjs/cmaps/Adobe-CNS1-2.bcmap",
  "vendor/pdfjs/cmaps/Adobe-CNS1-3.bcmap",
  "vendor/pdfjs/cmaps/Adobe-CNS1-4.bcmap",
  "vendor/pdfjs/cmaps/Adobe-CNS1-5.bcmap",
  "vendor/pdfjs/cmaps/Adobe-CNS1-6.bcmap",
  "vendor/pdfjs/cmaps/Adobe-CNS1-UCS2.bcmap",
  "vendor/pdfjs/cmaps/Adobe-GB1-0.bcmap",
  "vendor/pdfjs/cmaps/Adobe-GB1-1.bcmap",
  "vendor/pdfjs/cmaps/Adobe-GB1-2.bcmap",
  "vendor/pdfjs/cmaps/Adobe-GB1-3.bcmap",
  "vendor/pdfjs/cmaps/Adobe-GB1-4.bcmap",
  "vendor/pdfjs/cmaps/Adobe-GB1-5.bcmap",
  "vendor/pdfjs/cmaps/Adobe-GB1-UCS2.bcmap",
  "vendor/pdfjs/cmaps/Adobe-Japan1-0.bcmap",
  "vendor/pdfjs/cmaps/Adobe-Japan1-1.bcmap",
  "vendor/pdfjs/cmaps/Adobe-Japan1-2.bcmap",
  "vendor/pdfjs/cmaps/Adobe-Japan1-3.bcmap",
  "vendor/pdfjs/cmaps/Adobe-Japan1-4.bcmap",
  "vendor/pdfjs/cmaps/Adobe-Japan1-5.bcmap",
  "vendor/pdfjs/cmaps/Adobe-Japan1-6.bcmap",
  "vendor/pdfjs/cmaps/Adobe-Japan1-UCS2.bcmap",
  "vendor/pdfjs/cmaps/Adobe-Korea1-0.bcmap",
  "vendor/pdfjs/cmaps/Adobe-Korea1-1.bcmap",
  "vendor/pdfjs/cmaps/Adobe-Korea1-2.bcmap",
  "vendor/pdfjs/cmaps/Adobe-Korea1-UCS2.bcmap",
  "vendor/pdfjs/cmaps/B5-H.bcmap",
  "vendor/pdfjs/cmaps/B5-V.bcmap",
  "vendor/pdfjs/cmaps/B5pc-H.bcmap",
  "vendor/pdfjs/cmaps/B5pc-V.bcmap",
  "vendor/pdfjs/cmaps/CNS-EUC-H.bcmap",
  "vendor/pdfjs/cmaps/CNS-EUC-V.bcmap",
  "vendor/pdfjs/cmaps/CNS1-H.bcmap",
  "vendor/pdfjs/cmaps/CNS1-V.bcmap",
  "vendor/pdfjs/cmaps/CNS2-H.bcmap",
  "vendor/pdfjs/cmaps/CNS2-V.bcmap",
  "vendor/pdfjs/cmaps/ETHK-B5-H.bcmap",
  "vendor/pdfjs/cmaps/ETHK-B5-V.bcmap",
  "vendor/pdfjs/cmaps/ETen-B5-H.bcmap",
  "vendor/pdfjs/cmaps/ETen-B5-V.bcmap",
  "vendor/pdfjs/cmaps/ETenms-B5-H.bcmap",
  "vendor/pdfjs/cmaps/ETenms-B5-V.bcmap",
  "vendor/pdfjs/cmaps/EUC-H.bcmap",
  "vendor/pdfjs/cmaps/EUC-V.bcmap",
  "vendor/pdfjs/cmaps/Ext-H.bcmap",
  "vendor/pdfjs/cmaps/Ext-RKSJ-H.bcmap",
  "vendor/pdfjs/cmaps/Ext-RKSJ-V.bcmap",
  "vendor/pdfjs/cmaps/Ext-V.bcmap",
  "vendor/pdfjs/cmaps/GB-EUC-H.bcmap",
  "vendor/pdfjs/cmaps/GB-EUC-V.bcmap",
  "vendor/pdfjs/cmaps/GB-H.bcmap",
  "vendor/pdfjs/cmaps/GB-V.bcmap",
  "vendor/pdfjs/cmaps/GBK-EUC-H.bcmap",
  "vendor/pdfjs/cmaps/GBK-EUC-V.bcmap",
  "vendor/pdfjs/cmaps/GBK2K-H.bcmap",
  "vendor/pdfjs/cmaps/GBK2K-V.bcmap",
  "vendor/pdfjs/cmaps/GBKp-EUC-H.bcmap",
  "vendor/pdfjs/cmaps/GBKp-EUC-V.bcmap",
  "vendor/pdfjs/cmaps/GBT-EUC-H.bcmap",
  "vendor/pdfjs/cmaps/GBT-EUC-V.bcmap",
  "vendor/pdfjs/cmaps/GBT-H.bcmap",
  "vendor/pdfjs/cmaps/GBT-V.bcmap",
  "vendor/pdfjs/cmaps/GBTpc-EUC-H.bcmap",
  "vendor/pdfjs/cmaps/GBTpc-EUC-V.bcmap",
  "vendor/pdfjs/cmaps/GBpc-EUC-H.bcmap",
  "vendor/pdfjs/cmaps/GBpc-EUC-V.bcmap",
  "vendor/pdfjs/cmaps/H.bcmap",
  "vendor/pdfjs/cmaps/HKdla-B5-H.bcmap",
  "vendor/pdfjs/cmaps/HKdla-B5-V.bcmap",
  "vendor/pdfjs/cmaps/HKdlb-B5-H.bcmap",
  "vendor/pdfjs/cmaps/HKdlb-B5-V.bcmap",
  "vendor/pdfjs/cmaps/HKgccs-B5-H.bcmap",
  "vendor/pdfjs/cmaps/HKgccs-B5-V.bcmap",
  "vendor/pdfjs/cmaps/HKm314-B5-H.bcmap",
  "vendor/pdfjs/cmaps/HKm314-B5-V.bcmap",
  "vendor/pdfjs/cmaps/HKm471-B5-H.bcmap",
  "vendor/pdfjs/cmaps/HKm471-B5-V.bcmap",
  "vendor/pdfjs/cmaps/HKscs-B5-H.bcmap",
  "vendor/pdfjs/cmaps/HKscs-B5-V.bcmap",
  "vendor/pdfjs/cmaps/Hankaku.bcmap",
  "vendor/pdfjs/cmaps/Hiragana.bcmap",
  "vendor/pdfjs/cmaps/KSC-EUC-H.bcmap",
  "vendor/pdfjs/cmaps/KSC-EUC-V.bcmap",
  "vendor/pdfjs/cmaps/KSC-H.bcmap",
  "vendor/pdfjs/cmaps/KSC-Johab-H.bcmap",
  "vendor/pdfjs/cmaps/KSC-Johab-V.bcmap",
  "vendor/pdfjs/cmaps/KSC-V.bcmap",
  "vendor/pdfjs/cmaps/KSCms-UHC-H.bcmap",
  "vendor/pdfjs/cmaps/KSCms-UHC-HW-H.bcmap",
  "vendor/pdfjs/cmaps/KSCms-UHC-HW-V.bcmap",
  "vendor/pdfjs/cmaps/KSCms-UHC-V.bcmap",
  "vendor/pdfjs/cmaps/KSCpc-EUC-H.bcmap",
  "vendor/pdfjs/cmaps/KSCpc-EUC-V.bcmap",
  "vendor/pdfjs/cmaps/Katakana.bcmap",
  "vendor/pdfjs/cmaps/NWP-H.bcmap",
  "vendor/pdfjs/cmaps/NWP-V.bcmap",
  "vendor/pdfjs/cmaps/RKSJ-H.bcmap",
  "vendor/pdfjs/cmaps/RKSJ-V.bcmap",
  "vendor/pdfjs/cmaps/Roman.bcmap",
  "vendor/pdfjs/cmaps/UniCNS-UCS2-H.bcmap",
  "vendor/pdfjs/cmaps/UniCNS-UCS2-V.bcmap",
  "vendor/pdfjs/cmaps/UniCNS-UTF16-H.bcmap",
  "vendor/pdfjs/cmaps/UniCNS-UTF16-V.bcmap",
  "vendor/pdfjs/cmaps/UniCNS-UTF32-H.bcmap",
  "vendor/pdfjs/cmaps/UniCNS-UTF32-V.bcmap",
  "vendor/pdfjs/cmaps/UniCNS-UTF8-H.bcmap",
  "vendor/pdfjs/cmaps/UniCNS-UTF8-V.bcmap",
  "vendor/pdfjs/cmaps/UniGB-UCS2-H.bcmap",
  "vendor/pdfjs/cmaps/UniGB-UCS2-V.bcmap",
  "vendor/pdfjs/cmaps/UniGB-UTF16-H.bcmap",
  "vendor/pdfjs/cmaps/UniGB-UTF16-V.bcmap",
  "vendor/pdfjs/cmaps/UniGB-UTF32-H.bcmap",
  "vendor/pdfjs/cmaps/UniGB-UTF32-V.bcmap",
  "vendor/pdfjs/cmaps/UniGB-UTF8-H.bcmap",
  "vendor/pdfjs/cmaps/UniGB-UTF8-V.bcmap",
  "vendor/pdfjs/cmaps/UniJIS-UCS2-H.bcmap",
  "vendor/pdfjs/cmaps/UniJIS-UCS2-HW-H.bcmap",
  "vendor/pdfjs/cmaps/UniJIS-UCS2-HW-V.bcmap",
  "vendor/pdfjs/cmaps/UniJIS-UCS2-V.bcmap",
  "vendor/pdfjs/cmaps/UniJIS-UTF16-H.bcmap",
  "vendor/pdfjs/cmaps/UniJIS-UTF16-V.bcmap",
  "vendor/pdfjs/cmaps/UniJIS-UTF32-H.bcmap",
  "vendor/pdfjs/cmaps/UniJIS-UTF32-V.bcmap",
  "vendor/pdfjs/cmaps/UniJIS-UTF8-H.bcmap",
  "vendor/pdfjs/cmaps/UniJIS-UTF8-V.bcmap",
  "vendor/pdfjs/cmaps/UniJIS2004-UTF16-H.bcmap",
  "vendor/pdfjs/cmaps/UniJIS2004-UTF16-V.bcmap",
  "vendor/pdfjs/cmaps/UniJIS2004-UTF32-H.bcmap",
  "vendor/pdfjs/cmaps/UniJIS2004-UTF32-V.bcmap",
  "vendor/pdfjs/cmaps/UniJIS2004-UTF8-H.bcmap",
  "vendor/pdfjs/cmaps/UniJIS2004-UTF8-V.bcmap",
  "vendor/pdfjs/cmaps/UniJISPro-UCS2-HW-V.bcmap",
  "vendor/pdfjs/cmaps/UniJISPro-UCS2-V.bcmap",
  "vendor/pdfjs/cmaps/UniJISPro-UTF8-V.bcmap",
  "vendor/pdfjs/cmaps/UniJISX0213-UTF32-H.bcmap",
  "vendor/pdfjs/cmaps/UniJISX0213-UTF32-V.bcmap",
  "vendor/pdfjs/cmaps/UniJISX02132004-UTF32-H.bcmap",
  "vendor/pdfjs/cmaps/UniJISX02132004-UTF32-V.bcmap",
  "vendor/pdfjs/cmaps/UniKS-UCS2-H.bcmap",
  "vendor/pdfjs/cmaps/UniKS-UCS2-V.bcmap",
  "vendor/pdfjs/cmaps/UniKS-UTF16-H.bcmap",
  "vendor/pdfjs/cmaps/UniKS-UTF16-V.bcmap",
  "vendor/pdfjs/cmaps/UniKS-UTF32-H.bcmap",
  "vendor/pdfjs/cmaps/UniKS-UTF32-V.bcmap",
  "vendor/pdfjs/cmaps/UniKS-UTF8-H.bcmap",
  "vendor/pdfjs/cmaps/UniKS-UTF8-V.bcmap",
  "vendor/pdfjs/cmaps/V.bcmap",
  "vendor/pdfjs/cmaps/WP-Symbol.bcmap",
  "vendor/pdfjs/iccs/CGATS001Compat-v2-micro.icc",
  "vendor/pdfjs/pdf.min.mjs",
  "vendor/pdfjs/pdf.worker.min.mjs",
  "vendor/pdfjs/standard_fonts/FoxitDingbats.pfb",
  "vendor/pdfjs/standard_fonts/FoxitFixed.pfb",
  "vendor/pdfjs/standard_fonts/FoxitFixedBold.pfb",
  "vendor/pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb",
  "vendor/pdfjs/standard_fonts/FoxitFixedItalic.pfb",
  "vendor/pdfjs/standard_fonts/FoxitSerif.pfb",
  "vendor/pdfjs/standard_fonts/FoxitSerifBold.pfb",
  "vendor/pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb",
  "vendor/pdfjs/standard_fonts/FoxitSerifItalic.pfb",
  "vendor/pdfjs/standard_fonts/FoxitSymbol.pfb",
  "vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf",
  "vendor/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf",
  "vendor/pdfjs/standard_fonts/LiberationSans-Italic.ttf",
  "vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf",
  "vendor/pdfjs/wasm/jbig2.wasm",
  "vendor/pdfjs/wasm/jbig2_nowasm_fallback.js",
  "vendor/pdfjs/wasm/openjpeg.wasm",
  "vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js",
  "vendor/pdfjs/wasm/qcms_bg.wasm",
  "vendor/pdfjs/wasm/quickjs-eval.js",
  "vendor/pdfjs/wasm/quickjs-eval.wasm",
];
const CACHE = 'app-' + '2dc812e73764';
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
