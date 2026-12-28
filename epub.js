// ===== EPUB 解析 =====
// EPUB = ZIP 压缩包，导入时 bridge.js 已经把它解压好了。里面的结构：
//   META-INF/container.xml  → 告诉我们“书的说明书”（.opf 文件）在哪里
//   xxx.opf                 → 书名、作者、所有文件清单(manifest)、阅读顺序(spine)、封面
//   nav.xhtml 或 toc.ncx    → 目录
//   一章一个 .xhtml 网页、图片、CSS
'use strict';

async function fetchText(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('读取失败 ' + url);
  return r.text();
}
const parseXml = (t) => new DOMParser().parseFromString(t, 'application/xml');
const parseHtml = (t) => new DOMParser().parseFromString(t, 'text/html');
/** 按“本地名”找元素，不管前缀（dc:title 和 title 都能找到） */
const byTag = (doc, name) => [...doc.getElementsByTagNameNS('*', name)];

/** 解析 EPUB，返回补全后的 meta（书名、作者、封面、spine 阅读顺序、toc 目录） */
async function parseEpub(m) {
  const container = parseXml(await fetchText(bookUrl(m.id, 'META-INF/container.xml')));
  const opfPath = byTag(container, 'rootfile')[0].getAttribute('full-path');
  const opf = parseXml(await fetchText(bookUrl(m.id, opfPath)));

  const text = (name) => (byTag(opf, name)[0]?.textContent || '').trim();
  const title = text('title') || m.title;
  const author = text('creator');
  const lang = text('language');

  // manifest：id → 文件
  const items = {};
  for (const it of byTag(opf, 'item')) {
    items[it.getAttribute('id')] = {
      path: resolvePath(opfPath, it.getAttribute('href'))[0],
      type: it.getAttribute('media-type') || '',
      props: it.getAttribute('properties') || '',
    };
  }
  // spine：阅读顺序（只要网页类文件）
  const spineEl = byTag(opf, 'spine')[0];
  // （linear="no" 的是附属页；目录页 nav 我们有自己的目录面板，也跳过）
  const spine = byTag(opf, 'itemref')
    .filter((r) => r.getAttribute('linear') !== 'no')
    .map((r) => items[r.getAttribute('idref')])
    .filter((it) => it && /html|xml/.test(it.type) && !/ncx/.test(it.type) && !/\bnav\b/.test(it.props))
    .map((it) => it.path);
  if (!spine.length) throw new Error('这本 EPUB 里没有正文');

  // 封面
  let cover = Object.values(items).find((it) => /cover-image/.test(it.props));
  if (!cover) {
    const meta = byTag(opf, 'meta').find((x) => x.getAttribute('name') === 'cover');
    cover = meta && items[meta.getAttribute('content')];
  }

  // 目录：EPUB3 的 nav.xhtml 优先，没有再用 EPUB2 的 toc.ncx
  let toc = [];
  const nav = Object.values(items).find((it) => /\bnav\b/.test(it.props));
  if (nav) {
    try { toc = parseNav(parseHtml(await fetchText(bookUrl(m.id, nav.path))), nav.path); } catch (e) { console.log(e); }
  }
  const ncx = items[spineEl?.getAttribute('toc')] || Object.values(items).find((it) => /ncx/.test(it.type));
  if (!toc.length && ncx) {
    try { toc = parseNcx(parseXml(await fetchText(bookUrl(m.id, ncx.path))), ncx.path); } catch (e) { console.log(e); }
  }
  if (!toc.length) toc = spine.map((p, i) => ({ t: `${i + 1}. ${p.split('/').pop()}`, p, h: '', l: 1 }));

  return { ...m, title, author, lang, cover: cover && /image/.test(cover.type) ? cover.path : null, spine, toc };
}

/** EPUB3 目录：<nav epub:type="toc"><ol><li><a href=..>标题</a><ol>…子目录…</ol></li></ol></nav> */
function parseNav(doc, base) {
  const navs = [...doc.querySelectorAll('nav')];
  const nav = navs.find((n) => /toc/.test(n.getAttribute('epub:type') || n.getAttribute('role') || '')) || navs[0];
  const out = [];
  const walk = (ol, level) => {
    for (const li of ol.children) {
      if (li.tagName !== 'LI') continue;
      const a = li.querySelector(':scope > a, :scope > span');
      if (a) {
        const href = a.getAttribute('href');
        const [p, h] = href ? resolvePath(base, href) : ['', ''];
        out.push({ t: a.textContent.replace(/\s+/g, ' ').trim(), p, h, l: level });
      }
      const sub = li.querySelector(':scope > ol');
      if (sub) walk(sub, level + 1);
    }
  };
  const ol = nav && nav.querySelector('ol');
  if (ol) walk(ol, 1);
  return out.filter((x) => x.p);
}

/** EPUB2 目录：<navPoint><navLabel><text>标题</text></navLabel><content src=".."/> …子navPoint… </navPoint> */
function parseNcx(doc, base) {
  const out = [];
  const walk = (el, level) => {
    for (const np of el.children) {
      if (np.localName !== 'navPoint') continue;
      const t = (byTag(np, 'text')[0]?.textContent || '').trim();
      const src = byTag(np, 'content')[0]?.getAttribute('src');
      if (src) { const [p, h] = resolvePath(base, src); out.push({ t, p, h, l: level }); }
      walk(np, level + 1);
    }
  };
  const map = byTag(doc, 'navMap')[0];
  if (map) walk(map, 1);
  return out;
}

// ===== TXT =====
// TXT 没有章节结构。按“第X章 / 第X回 / Chapter N”这类行切成章节；找不到就每 300 段切一块。
const TXT_HEAD = /^\s*(第[0-9０-９一二三四五六七八九十百千零〇两]+[章节節回部卷巻篇話话]|chapter\s*\d+|序章|序言|前言|终章|終章|后记|後記|あとがき|まえがき|プロローグ|エピローグ)/i;

async function loadTxt(m) {
  const t = await fetchText(bookUrl(m.id, 'text.txt'));
  const lines = t.replace(/\r\n?/g, '\n').split('\n').map((s) => s.trim()).filter(Boolean);
  const chs = [];
  let cur = { t: m.title, lines: [] };
  for (const ln of lines) {
    if (ln.length < 40 && TXT_HEAD.test(ln) && cur.lines.length) { chs.push(cur); cur = { t: ln, lines: [] }; }
    else if (ln.length < 40 && TXT_HEAD.test(ln)) cur.t = ln;
    cur.lines.push(ln);
  }
  chs.push(cur);
  // 没有章节标题的长文本：每 300 段分一块
  if (chs.length === 1 && lines.length > 400) {
    chs.length = 0;
    for (let i = 0; i < lines.length; i += 300) chs.push({ t: `第 ${i / 300 + 1} 部分`, lines: lines.slice(i, i + 300) });
  }
  return chs;
}

/** 把 TXT 的一章变成网页 */
function txtHtml(ch) {
  const body = ch.lines.map((l, i) => (i === 0 && TXT_HEAD.test(l) ? `<h2>${esc(l)}</h2>` : `<p>${esc(l)}</p>`)).join('\n');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body{font-family:"Noto Sans CJK JP",sans-serif;line-height:1.8;font-size:16px} p{margin:.5em 0;text-indent:1em}
    </style></head><body>${body}</body></html>`;
}
