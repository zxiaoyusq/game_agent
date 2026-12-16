"""Serve only the packaged web root on loopback, with a fresh port when the default is taken."""
from pathlib import Path
import http.server,webbrowser,functools
web=Path(__file__).resolve().parents[1]/'dist'/'web'
handler=functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(web))
try: server=http.server.ThreadingHTTPServer(('127.0.0.1',17841),handler)
except OSError: server=http.server.ThreadingHTTPServer(('127.0.0.1',0),handler)
url=f'http://127.0.0.1:{server.server_port}/'
print(f'{url}  Stop with Ctrl+C')
webbrowser.open(url)
try: server.serve_forever()
except KeyboardInterrupt: pass
finally: server.server_close()
