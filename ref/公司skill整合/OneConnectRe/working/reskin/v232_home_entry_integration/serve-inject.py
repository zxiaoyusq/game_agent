#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
serve-inject.py — V232 真实候选整合验证用**只读注入服务器**

用途：把「真实游戏候选目录」按原样静态服务，但**在响应内存中**给 HTML 追加
      <script src="/__v232__/online-home-entry.js"></script>
      以及（可选，仅 ?__fake=1 或 /__fake__ 路径时）明确标记的 FAKE 控制器脚本。
      磁盘上的候选文件**不被修改**；FAKE 控制器只用于主代理接口未就绪时的 UI 观察。

用法：
  python serve-inject.py --root <候选game目录> --port 8099 [--with-fake]
  → 浏览器访问 http://127.0.0.1:8099/<任一html>            （真实候选 + 注入模块）
  → 访问 .../index.html?__fake=1                            （额外注入 FAKE 控制器，页面会显示醒目提示）

说明：仅监听 127.0.0.1；不写任何文件；Ctrl+C 结束。
"""
import argparse
import http.server
import os
import socketserver
import sys
from pathlib import Path

INTEG_DIR = Path(__file__).resolve().parent

FAKE_JS = """
/* ===== V232 FAKE controllers (fixture only; NOT the real game) ===== */
(function(){
  var banner = document.createElement('div');
  banner.textContent = 'FAKE controllers - NOT the real game (V232 verification)';
  banner.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;background:#b30000cc;color:#fff;'
    + 'font:700 11px/1.35 system-ui,sans-serif;text-align:center;padding:2px';   /* bottom: keep home visible for review */
  document.addEventListener('DOMContentLoaded', function(){ document.body.appendChild(banner); });
  window.__V232_FAKE__ = true;
  if (!window.oneConnectProgress) {
    window.oneConnectProgress = { get: function () { return parseInt((location.search.match(/level=(\\d+)/) || [0, '8'])[1], 10); } };
  }
  var mk = function (name) {
    return { __fake: true,
      available: function () { return (new RegExp(name)).test(location.search) || location.search.indexOf('avail=none') < 0; },
      open: function () { try { console.log('[V232 fake] open ' + name); window.__V232_OPENED__ = (window.__V232_OPENED__ || []).concat(name); } catch (e) {} },
      close: function () {} };
  };
  if (!window.oneConnectDailyChallenge) { window.oneConnectDailyChallenge = mk('challenge'); }
  if (!window.oneConnectWeeklyRace) { window.oneConnectWeeklyRace = mk('weekly'); }
})();
"""

INJECT_FMT = (
    '\n<!-- V232 verification injection (served in-memory only; candidate untouched) -->\n'
    '<script src="/__v232__/online-home-entry.js"></script>\n'
    '<script>try{window.oneConnectHomeFeatureEntries&&window.oneConnectHomeFeatureEntries.install();}catch(e){console.warn("V232 install failed",e);}</script>\n'
)


class Handler(http.server.SimpleHTTPRequestHandler):
    with_fake = False

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(self.root_dir), **kw)

    def log_message(self, fmt, *args):        # 静默（避免刷屏）
        pass

    def _send(self, body: bytes, ctype: str):
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split('?')[0]
        query = self.path.split('?')[1] if '?' in self.path else ''
        # 我的模块与 FAKE 控制器（从集成目录提供，不落候选盘）
        if path.startswith('/__v232__/'):
            name = os.path.basename(path)
            if name == 'online-home-entry.js':
                return self._send((INTEG_DIR / 'online-home-entry.js').read_bytes(), 'application/javascript; charset=utf-8')
            if name == 'fake-controllers.js':
                return self._send(FAKE_JS.encode('utf-8'), 'application/javascript; charset=utf-8')
            return self.send_error(404)
        # 候选文件
        fs = (self.root_dir / path.lstrip('/')).resolve()
        try:
            fs.relative_to(self.root_dir.resolve())
        except ValueError:
            return self.send_error(403)
        if fs.is_dir():
            fs = fs / 'index.html'
        if not fs.is_file():
            return self.send_error(404)
        data = fs.read_bytes()
        ctype = self.guess_type(str(fs))
        if fs.suffix.lower() in ('.html', '.htm'):
            text = data.decode('utf-8', 'replace')
            inject = INJECT_FMT
            if self.with_fake and ('__fake=1' in query or 'fake' in query):
                inject += '<script src="/__v232__/fake-controllers.js"></script>\n'
            if '</body>' in text:
                text = text.replace('</body>', inject + '</body>', 1)
            else:
                text += inject
            data = text.encode('utf-8')
            ctype = 'text/html; charset=utf-8'
        return self._send(data, ctype)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', required=True)
    ap.add_argument('--port', type=int, default=8099)
    ap.add_argument('--with-fake', action='store_true')
    a = ap.parse_args()
    root = Path(a.root).resolve()
    if not root.is_dir():
        print('root 不存在:', root, file=sys.stderr)
        return 2
    Handler.root_dir = root
    Handler.with_fake = bool(a.with_fake)
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(('127.0.0.1', a.port), Handler) as httpd:
        print(f'serving {root} at http://127.0.0.1:{a.port}/  (inject=online-home-entry.js, fake={Handler.with_fake})')
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
