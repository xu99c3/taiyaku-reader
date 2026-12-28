# 对照阅读（iPhone / iPad 网页版）

中日双语电子书阅读器，用网页技术做的 App（PWA）：在 Safari 里“添加到主屏幕”后，像普通 App 一样全屏打开，没有网络也能用。

- 导入 EPUB、PDF、TXT
- 双语 EPUB 可以切换：中日对照 / 左右并排 / 只看中文 / 只看日文；只看一种语言时，点一下段落临时显示另一种
- 笔记：选中文字高亮、文字笔记、手写笔记（支持 Apple Pencil），每本书都有笔记列表，点一下跳到原处

**书和笔记只保存在使用者自己的设备里，不会上传。这个仓库里只有程序，没有任何书籍内容。**

## 安装

1. 用 Safari 打开 <https://xu99c3.github.io/taiyaku-reader/>
2. 点分享按钮 →「添加到主屏幕」
3. 从主屏幕的图标打开，再点「＋ 导入」选书

删除主屏幕上的图标，书和笔记也会一起删除。

## 代码说明

| 文件 | 作用 |
|---|---|
| `index.html` `app.css` | 界面 |
| `bridge.js` | 导入电子书，用浏览器数据库 IndexedDB 保存书和笔记 |
| `sw.src.js` → `sw.js` | Service Worker：离线使用，并从数据库里取出书的内容 |
| `util.js` | 公共小工具、设置、阅读进度 |
| `epub.js` | 解析 EPUB 的书名、目录 |
| `bilingual.js` | 判断每一段是中文还是日文，并配成对 |
| `reader.js` `pdfview.js` | 阅读界面（EPUB/TXT、PDF） |
| `notes.js` `side.js` | 笔记、左边栏 |
| `app.js` | 书架、按键、启动、更新提示 |
| `tools/build.mjs` | 生成 `sw.js`（文件清单和版本号） |

不需要编译。修改后：

```sh
node tools/build.mjs            # 每次改完都要运行，否则已安装的设备不会更新
python3 -m http.server 8000     # 本机测试：http://localhost:8000/
```

推送到 `main` 分支后，GitHub Pages 会自动发布；已安装的设备下次联网打开时，书架下方会出现“有新版本”按钮。

## 使用的开源软件

- [PDF.js](https://github.com/mozilla/pdf.js)（Apache License 2.0，见 `vendor/pdfjs/LICENSE`）
- [fflate](https://github.com/101arrowz/fflate)（MIT，见 `vendor/fflate/LICENSE`）
