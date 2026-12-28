// 生成 sw.js：把“要存到手机里的文件清单”和“版本号”填进 sw.src.js。
// 改了任何文件后都要运行一次：node tools/build.mjs ，否则已经安装的手机不会更新。
import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';

const root = path.resolve(import.meta.dirname, '..');
const SKIP = /^(\.|tools\/|sw\.|README|LICENSE)/;
const files = fs.readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile())
  .map((d) => path.relative(root, path.join(d.parentPath, d.name)).split(path.sep).join('/'))
  .filter((f) => !SKIP.test(f) && !/(^|\/)LICENSE/.test(f)).sort();

const src = fs.readFileSync(path.join(root, 'sw.src.js'), 'utf8');
// 版本号 = 所有文件内容的“指纹”，内容变了它就会变
const h = createHash('sha256').update(src);
for (const f of files) h.update(f).update(fs.readFileSync(path.join(root, f)));
const version = h.digest('hex').slice(0, 12);

const list = ['./', ...files].map((f) => `\n  ${JSON.stringify(f)},`).join('');
fs.writeFileSync(path.join(root, 'sw.js'), '// 自动生成，请改 sw.src.js\n' +
  src.replace('/*FILES*/', () => list + '\n').replace('/*VERSION*/', version));
console.log('sw.js 已生成：', files.length, '个文件，版本', version);
