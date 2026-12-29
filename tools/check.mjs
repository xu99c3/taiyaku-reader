// node tools/check.mjs — 不依赖外部包。模拟存储和语音设备，在真实脚本上测试。
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const ui = new Map();
const get = id => {
  if (!ui.has(id)) ui.set(id,{classList:{add(){}, remove(){}, toggle(){}},addEventListener(){},value:''});
  return ui.get(id);
};
const local = new Map();
const voices = [{localService:false,lang:'ja-JP'}, {localService:true,lang:'en-US'}];
const utterances = [];
const ctx = vm.createContext({
  assert, URL, Blob, crypto, TextEncoder, TextDecoder, console, navigator:{},
  window:{speechSynthesis:{getVoices:()=>voices,speak:u=>utterances.push(u),cancel(){}},addEventListener(){}},
  document:{querySelector:get,querySelectorAll:()=>[],addEventListener(){}},
  location:{href:'http://localhost/'},innerWidth:390, matchMedia:()=>({matches:false}),
  localStorage:{getItem:k=>local.get(k), setItem:(k,v)=>local.set(k,v)},
  IDBKeyRange:{bound:([id])=>id},setTimeout(){},clearTimeout(){},
  SpeechSynthesisUtterance:class {constructor(text){this.text=text;}}
});
const run = code => vm.runInContext(code,ctx);
const html = fs.readFileSync('index.html','utf8');
const sw = fs.readFileSync('sw.js','utf8');
for (const [,file] of html.matchAll(/<script src="([^"]+)"/g)) {
  assert(sw.includes(JSON.stringify(file)), 'missing offline script '+file);
  if (file.startsWith('vendor/')) continue;
  const source = fs.readFileSync(file,'utf8');
  run(file === 'app.js' ? source.split('\n(async () => {')[0] : source);
}
for (const selector of ui.keys()) if (selector.startsWith('#')) assert(html.includes('id="'+selector.slice(1)+'"'),selector);
run(`
  assert.equal([...findWords('読みました')][0].entry.lemma,'読む');
  assert.equal([...findWords('給排水設備')].map(m=>m.entry.reading).join(' '),'きゅうはいすい せつび');
  assert.equal(sentences('「行こう！」次です。').map(x=>x.text).join('|'),'「行こう！」|次です。');
  assert.equal(japaneseVoice(),undefined);
  beginReading('日本');
`);
assert.equal(utterances.length,0);
voices.push({localService:true,lang:'ja-JP'});
run("beginReading('日本'); beginReading('中国')");
utterances[0].onend();
assert.equal(run('player.active'),utterances[1]);
assert.equal(utterances[1].voice,voices[2]);
run('stopReading()');
console.log('OK 词形、断句、本地语音选择、过期回调、离线脚本');

await run(`(async () => {
  const m = {type:'txt',id:'b1',title:'日本語',added:1};
  mem.meta.set(m.id,m);
  R.m=m; loadNotes(m.id);
  const note = {id:'n1',ch:0,a:2,color:null,chap:'第一章',note:'读',text:'本を読む。',ink:'data:image/png;base64,YQ==',word:'読む',form:'読む',reading:'よむ'};
  const realSave = A.saveNotes;
  A.saveNotes = async () => {throw new Error('quota')};
  assert.equal(await commitNote(note),false);
  assert.equal(N.list.length,0);
  A.saveNotes=realSave;
  const original = withDb;
  let finish;
  const request = result => {
    const req = {result};
    Promise.resolve().then(()=>req.onsuccess());
    return req;
  };
  const tx = {objectStore: () => ({get:()=>request(undefined),put(){}})};
  dbp=Promise.resolve({transaction:()=>tx});
  const aborted=commitNote(note);
  while (!tx.onabort) await Promise.resolve();
  tx.onabort();
  assert.equal(await aborted,false);
  assert.equal(A.loadNotes('b1'),'[]');
  assert.equal(N.list.length,0);
  withDb = async (stores,mode,fn) => {await fn(tx); await new Promise(resolve=>{finish=resolve});};
  const pending = commitNote(note);
  while (!finish) await Promise.resolve();
  assert.equal(N.list.length,0);
  assert.equal(A.loadNotes('b1'),'[]');
  finish(); assert.equal(await pending,true);
  assert.equal(noteCount('b1'),1);
  withDb = async (stores,mode,fn)=>fn(tx);
  assert.equal(await commitNote(note,true),false);
  assert.equal(N.list.length,1);
  console.log('OK 保存失败、事务等待、并发冲突');
  R.m=null;
  setProg('b1',{ch:0,a:2,pct:35});
  const inserts=[];
  const bytes=new TextEncoder().encode('本を読む。').buffer;
  withDb = async (stores,mode,fn)=>fn({objectStore:name=>({
    getAll:()=>request(name==='files'?[bytes]:[m]),
    getAllKeys:()=>request([['b1','x/text.txt']]),
    get:id=>request(A.loadNotes(id)),
    add:(v,k)=>inserts.push([name,v,k])
  })});
  const file=await exportShelf();
  await assert.rejects(restoreShelf(file.slice(0,-1)));
  const bad=new Uint8Array(await file.arrayBuffer());
  bad[bad.length-1]^=1;
  await assert.rejects(restoreShelf(new Blob([bad])));
  bad[44]^=1;
  await assert.rejects(restoreShelf(new Blob([bad])));
  assert.equal(inserts.length,0);
  const workingDb=withDb;
  withDb=async()=>{throw Error('quota')};
  await assert.rejects(restoreShelf(file));
  assert.equal(mem.meta.size,1);
  withDb=workingDb;
  assert.equal(await restoreShelf(file),1);
  assert.equal(inserts.length,3);
  const id=inserts[0][2];
  assert.notEqual(id,'b1');
  assert.equal(A.loadNotes(id),A.loadNotes('b1'));
  assert.equal(getProg(id).pct,35);
  assert.equal(new TextDecoder().decode(inserts[2][1]),'本を読む。');
  assert.equal(books.length,2);
  $('#searchBooks').value='missing';renderLibrary();
  assert.equal($('#books').innerHTML,'');
  withDb=original;
  console.log('OK 备份往返、正文校验、损坏拒绝、副本、笔记、生词、进度、书架筛选');
})()`);
