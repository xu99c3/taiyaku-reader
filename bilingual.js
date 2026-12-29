// ===== 中日双语识别（本 App 的核心） =====
//
// 打开一章后，把正文切成一个个“段落块”（p、li、h1~h6、td……），判断每块是中文还是日文，
// 打上 class：__zh（中文）、__ja（日文），没有汉字/假名的（数字、英文、图片、页码）不打标记，任何模式下都显示。
// 之后切换模式只要给 <body> 换一个 class，CSS 负责隐藏：
//   m-both 对照（上下，原书排法）  m-side 左右并排  m-zh 只看中文  m-ja 只看日文
//
// 怎么判断语言？
//   ① 书里有标记（lang="zh"、class="zh"）就按标记：标了 zh 的是中文，其余有汉字的是日文。
//      带这种标记的 EPUB 识别最准。
//   ② 没有标记的书：看文字本身。有平假名/片假名 → 日文；
//      没有假名、但有简体字特有的字（这、们、说、气、设……）→ 中文；
//      反过来有日本新字体特有的字（気、図、変、関……）→ 日文；都判断不了就当“通用”，一直显示。
'use strict';

const RE_KANA = /[\u3040-\u309f\u30a0-\u30ff\u31f0-\u31ff\uff66-\uff9f]/g;
const RE_HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;
const RE_CJK1 = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
// 简体中文特有（日文里基本不用）的常见字
const ZH_ONLY = new Set('这们说时会过个对发后么还没让从热质应关单设计备气调统电动机实现题问产东车长门开间样种将经该进压风给无与级线结构围处两规则项类准们吗吧呢啊着给认识谁让们请视听读语写习书买卖钱乡园厂广历岁华药际剂层届择节辆运输达边远连选适费贵员责财货资质较转轮软轻办务协单卫县历厅灯烧爱热总废双变图'.split(''));
// 日本新字体特有（简体中文里不用）的常见字
const JA_ONLY = new Set('気図変関転駅働込様価栄従円広応覚拡縦隣歩騒戦売読検査険験測鉄鋼継続経済圧縁弁団録'.split(''));
// 注意：“图 变 区 点” 这样两边写法相同或接近的字会互相抵消，影响不大。

/** 只看文字，猜一段话是 'zh' / 'ja' / null（判断不了） */
function guessLang(text) {
  const kana = (text.match(RE_KANA) || []).length;
  const han = (text.match(RE_HAN) || []).length;
  if (kana + han < 2) return null;
  if (kana >= 2 && kana / (kana + han) > 0.08) return 'ja';
  let zh = 0, ja = 0;
  for (const c of text) { if (ZH_ONLY.has(c)) zh++; else if (JA_ONLY.has(c)) ja++; }
  if (zh > ja) return 'zh';
  if (ja > zh) return 'ja';
  return null;
}

const BLOCK = new Set(['ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'FIELDSET',
  'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV',
  'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TBODY', 'THEAD', 'TFOOT', 'TR', 'TD', 'TH', 'UL', 'CAPTION', 'SUMMARY']);
const isBlock = (el) => BLOCK.has(el.tagName.toUpperCase());   // XHTML 里标签名是小写，统一转大写比较
const hasBlockChild = (el) => [...el.children].some(isBlock);

/** 元素自己或祖先上的语言标记：'zh' / 'ja' / 'x'（其他语言，如英文）/ null（没标） */
function markOf(el, root) {
  for (let e = el; e && e !== root; e = e.parentElement) {
    const l = (e.getAttribute('lang') || e.getAttribute('xml:lang') || '').toLowerCase();
    if (l) return l.startsWith('zh') ? 'zh' : l.startsWith('ja') ? 'ja' : 'x';
    if (e.classList.contains('zh')) return 'zh';
    if (e.classList.contains('ja')) return 'ja';
  }
  return null;
}

/**
 * 处理一章（doc 是 iframe 里的文档）。返回 { leafs: 所有段落块, bilingual: 这章是不是双语 }。
 */
function prepareBilingual(doc) {
  const body = doc.body;
  // 书里是否有“整段”的语言标记（<html lang="ja"> 这种整本书的不算，要正文里面的段落/容器）
  // 有的话就完全相信标记：没标的段落都是日文。没有的话，就靠文字本身去猜。
  const strong = [...body.querySelectorAll('[lang], [*|lang]')].some((e) => isBlock(e) && /^(zh|ja)/i.test(e.getAttribute('lang') || e.getAttribute('xml:lang') || ''));
  const leafs = [];

  // 1) 找出所有“段落块”（自己是块、里面没有别的块）
  const walk = (el) => {
    for (const c of [...el.children]) {
      if (!isBlock(c)) continue;
      if (hasBlockChild(c)) walk(c); else leafs.push(c);
    }
  };
  walk(body);

  // 2) 判断每块的语言
  for (const el of leafs) {
    const text = el.textContent;
    if (!RE_CJK1.test(text)) continue;                    // 没有汉字假名：通用
    const mk = markOf(el, body);
    if (mk) { if (mk !== 'x') tag(el, mk); continue; }
    // 块里有一部分标了中文（例如标题“空気調和 <span class="zh">空气调节</span>”）→ 拆开：中文部分 __zh，其余 __ja
    const inner = [...el.querySelectorAll('[lang], .zh, .ja')].filter((e) => markOf(e, el) === 'zh');
    if (inner.length) { splitMixed(doc, el); continue; }
    const g = strong ? 'ja' : guessLang(text);
    if (g) tag(el, g);
  }

  // 3) 容器里全是同一种语言（例如 <blockquote> 里全是中文段）→ 容器本身也标上，隐藏时连框一起藏
  markContainers(body, true);

  // 4) 把“日文段 + 紧跟着的中文段”配成一对，用于左右并排、点一下看翻译
  pairUp(body);

  const bilingual = !!body.querySelector('.__zh') && !!body.querySelector('.__ja');
  return { leafs, bilingual };
}

function tag(el, lang) { el.classList.add('__' + lang); }

/** 自下而上：子元素全是同一种语言（且没有通用内容）的容器，也标上这种语言。返回 'zh'/'ja'/null */
function markContainers(el, isRoot) {
  if (!hasBlockChild(el)) {
    return el.classList.contains('__zh') ? 'zh' : el.classList.contains('__ja') ? 'ja' : null;
  }
  let lang;
  let uniform = true;
  for (const c of [...el.children]) {
    const l = markContainers(c, false);
    if (!l) uniform = false;
    else if (lang === undefined) lang = l;
    else if (lang !== l) uniform = false;
  }
  // 容器里直接写着的文字（不在子元素里）也算通用内容
  for (const n of el.childNodes) if (n.nodeType === 3 && n.data.trim()) uniform = false;
  if (uniform && lang && !isRoot) { tag(el, lang); return lang; }
  return null;
}

/** 同一块里中日混在一起：把每个直接子节点分别标上 */
function splitMixed(doc, el) {
  el.classList.add('__mix');
  for (const n of [...el.childNodes]) {
    if (n.nodeType === 1) {                                // 元素
      const mk = markOf(n, el);
      if (mk === 'zh') n.classList.add('__zh');
      else if (RE_CJK1.test(n.textContent)) n.classList.add('__ja');
    } else if (n.nodeType === 3 && RE_CJK1.test(n.data)) { // 文字
      // 开头的编号“(1) ”“１　”保留不藏，只把后面的日文包起来
      const m = n.data.match(/^([^\u3040-\u30ff\u3400-\u9fff]*)([\s\S]*)$/);
      const span = doc.createElement('span');
      span.className = '__ja';
      span.textContent = m[2];
      n.data = m[1];
      n.after(span);
    }
  }
}

/** 一个元素（可能是容器）整体是什么语言：'zh' / 'ja' / 'mix' / null */
function langOf(el) {
  const zh = el.classList.contains('__zh') || !!el.querySelector('.__zh');
  const ja = el.classList.contains('__ja') || !!el.querySelector('.__ja');
  return zh && ja ? 'mix' : zh ? 'zh' : ja ? 'ja' : null;
}

/**
 * 配对：在同一个父元素下，找“一串日文 + 一串中文”（或反过来）这样相邻的兄弟，
 * 包进 <div class="__pair"><div class="__L">日文</div><div class="__R">中文</div></div>。
 * 平时 __pair 用 display:contents（等于不存在，不影响排版），左右并排模式才变成两栏。
 */
function pairUp(parent) {
  const kids = [...parent.children];
  let first = null, A = [], B = [];          // A：第一种语言那一串（可夹着图片公式），B：另一种语言那一串
  const flush = () => {
    if (first && B.length) {
      const pair = parent.ownerDocument.createElement('div');
      pair.className = '__pair';
      const L = parent.ownerDocument.createElement('div'); L.className = '__L';
      const R = parent.ownerDocument.createElement('div'); R.className = '__R';
      A[0].before(pair);
      const ja = first === 'ja' ? A : B, zh = first === 'ja' ? B : A;
      ja.forEach((e) => L.appendChild(e)); zh.forEach((e) => R.appendChild(e));
      pair.append(L, R);
    }
    first = null; A = []; B = [];
  };
  for (const c of kids) {
    if (c.classList.contains('__pair')) { flush(); continue; }
    const lg = langOf(c);
    if (lg === 'mix') {
      flush();
      if (!c.classList.contains('__mix')) pairUp(c);   // 容器里中日都有 → 到里面去配对
    } else if (lg === null) {
      if (first && !B.length) A.push(c); else flush();   // 通用内容（图、公式）：夹在原文里就跟着原文
    } else if (!first) {
      first = lg; A.push(c);
    } else if (lg === first) {
      if (B.length) { flush(); first = lg; }
      A.push(c);
    } else {
      B.push(c);
    }
  }
  flush();
}

/** 给 iframe 注入的样式（模式切换、字号、主题都靠它） */
function readerCss() {
  const theme = {
    light: '',
    sepia: 'html,body{background:#f4ecd8 !important}',
    // 夜间：整个 iframe 反色（见 reader.js 的 applyTheme），图片再反回来。
    // 不在书的 <html> 上反色：一章可能有几万像素高，iPhone 会内存不够
    dark: 'html{background:#fff !important} img,video{filter:invert(1) hue-rotate(180deg)}',
  }[S.theme] || '';
  const pad = isNarrow() ? '18px 16px 70px 22px' : '24px 28px 80px 34px';
  return `
${TOUCH ? 'body,body *{cursor:pointer;-webkit-tap-highlight-color:transparent}' : ''}
html{font-size:${S.font}% !important;-webkit-text-size-adjust:100%}
body{padding:${pad} !important;box-sizing:border-box;max-width:${S.mode === 'side' ? Math.round(S.width * 1.5) : S.width}px !important;margin:0 auto !important;overflow-wrap:break-word;line-height:${S.line} !important}
img,svg,video{max-width:100% !important;height:auto}
table{max-width:100%;display:block;overflow-x:auto}
.__pair,.__L,.__R{display:contents}
body.m-side .__pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(12px,3vw,34px);align-items:start;margin:.3em 0;border-bottom:1px dashed #ccc;padding-bottom:.3em}
body.m-side .__L,body.m-side .__R{display:block;min-width:0}
body.m-side .__R{border-inline-start:1px solid #8a999655;padding-inline-start:1em}
body.m-both .__pair .__R>p{border-inline-start:2px solid #79a49b;padding-inline-start:.8em}
body.m-side .__R blockquote{margin-top:0}
body.m-zh .__ja:not(.__show),body.m-ja .__zh:not(.__show){display:none !important}
body.m-zh .__mix .__zh{font-size:1em !important;display:inline !important;margin-left:.15em !important}
.__show{outline:1.5px dashed #f0a000;outline-offset:2px}
body.__lookup [data-term],body.__lookup ruby{cursor:pointer;text-decoration:underline dotted #659b89;text-underline-offset:.24em}
body:not(.__kana) .__autoRuby{display:inline}
body:not(.__kana) .__autoRuby>rt{display:none!important}
.__kana .__autoRuby>rt{font-size:.52em;color:#38675d;text-align:center}
.__autoRuby>rt::before{content:attr(data-kana)}
::highlight(reading){background-color:#ffdc85;color:#292419}
.__speaking{outline:2px solid #c29839;outline-offset:3px}
mark.__hl{cursor:pointer;color:inherit;border-radius:2px;padding:0 1px}
mark.__cy{background:rgba(255,214,0,.55)} mark.__cg{background:rgba(80,210,100,.45)}
mark.__cp{background:rgba(255,120,170,.45)} mark.__cb{background:rgba(80,170,255,.4)}
mark.__wn::after{content:"📝";font-size:.8em;margin-left:1px}
.__hasnote{position:relative}
.__hasnote::before{content:"📝";position:absolute;left:-15px;top:-2px;font-size:13px}
@keyframes __fl{0%,100%{box-shadow:none}30%,70%{box-shadow:0 0 0 4px rgba(255,140,0,.7)}}
.__flash{animation:__fl 1.6s 2}
.__nav{display:flex;gap:12px;margin:36px 0 12px}
.__nav button{flex:1;padding:12px 6px;border-radius:10px;border:1px solid #bbb;background:#f5f5f5;font-size:15px;color:#333}
.__end{text-align:center;color:#999;font-size:13px;margin-top:30px}
${theme}`;
}
