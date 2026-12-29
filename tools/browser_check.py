"""Run in a clean browser context with Playwright and its Chromium or WebKit installed."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import io
import os
import threading
import zipfile

from playwright.sync_api import sync_playwright


def sample_epub():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        z.writestr('META-INF/container.xml', '<container><rootfile full-path="book.opf"/></container>')
        z.writestr('book.opf', '<package><title>建築入門</title><creator>佐藤</creator>'
                   '<manifest><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/></manifest>'
                   '<spine><itemref idref="c"/></spine></package>')
        z.writestr('c.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>test</title></head>'
                   '<body><p lang="ja">私は日本の建築に興味があります。今日は晴れです。</p>'
                   '<p lang="zh">我对日本建筑感兴趣。</p>'
                   '<p lang="ja"><ruby>東京<rt>とうきょう</rt></ruby>の駅です。</p></body></html>')
    return buf.getvalue()


def check(page, url):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url)
    ev = page.evaluate
    page.wait_for_selector('#btnImport:enabled')

    def load(name, data):
        page.set_input_files('#filepick', dict(name=name, mimeType='application/octet-stream', buffer=data))
        page.wait_for_function('R.doc && R.leafs.length > 0')

    load('日本.txt', ('私は日本の建築に興味があります。今日は晴れです。\n我对日本建筑感兴趣。\n' * 60).encode())
    ev('editText(newHere(),true)')
    page.fill('#ntext', '测试')
    ev("window.orig=A.saveNotes; A.saveNotes=async()=>{throw Error('quota')}")
    page.click('#nSave')
    assert ev("N.list.length===0 && $('#ntext').value==='测试' && sheetOpen()")
    ev('A.saveNotes=window.orig')
    page.click('#nSave')
    page.wait_for_function('N.list.length===1 && !sheetOpen()')
    ev('scrollToLeaf(32); saveProgress()')
    page.click('#btnBack')
    load('test.epub', sample_epub())
    assert ev('R.m.title') == '建築入門'
    before = ev('R.doc.body.textContent')
    page.click('#btnStudy')
    page.check('#kana')
    page.check('#lookup')
    page.click('#studyDone')
    assert before == ev('R.doc.body.textContent')
    assert ev("R.doc.querySelector('.__zh ruby')===null && R.doc.querySelector('ruby:not(.__autoRuby) rt').textContent==='とうきょう'")
    assert ev("readingQueue(R.doc,R.leafs).map(s=>s.text)") == ['私は日本の建築に興味があります。', '今日は晴れです。', '東京の駅です。']
    page.frame_locator('#frame').locator('[data-term="建築"]').click()
    assert page.input_value('#wordReading') == 'けんちく'
    page.click('#wordAdd')
    page.wait_for_function("N.list.some(n=>n.word==='建築')")
    page.click('#btnBack')
    ev("""async()=>{
      const blob=await exportShelf();
      let failed=false;
      try {await restoreShelf(blob.slice(0,-1))} catch {failed=true}
      if(!failed || books.length!==2) throw Error('truncated backup accepted');
      await restoreShelf(blob);
    }""")
    page.reload()
    page.wait_for_selector('#btnImport:enabled')
    assert ev("books.length===4 && books.every(m=>noteCount(m.id)===1)")
    assert ev("books.filter(m=>m.type==='txt' && getProg(m.id).a>0).length===2")
    page.fill('#searchBooks', '佐藤')
    assert page.locator('.book').count() == 2
    assert not errors, errors


if __name__ == '__main__':
    root = Path(__file__).resolve().parent.parent
    handler = partial(SimpleHTTPRequestHandler, directory=str(root))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            browser = getattr(pw, os.getenv('BROWSER', 'chromium')).launch()
            check(browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True),
                  f'http://127.0.0.1:{server.server_port}/')
            browser.close()
            print('OK browser')
        finally:
            server.shutdown()
