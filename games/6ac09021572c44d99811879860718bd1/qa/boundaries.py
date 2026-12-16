"""Check native modules in a browser fixture without playing. Isolated from natural play."""
import tempfile,functools,threading,json,hashlib,zipfile,http.server
from play import sync_playwright,Handler,root,bundle
with tempfile.TemporaryDirectory() as d,sync_playwright() as p:
 with zipfile.ZipFile(bundle) as z:z.extractall(d)
 h=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Handler,directory=d))
 threading.Thread(target=h.serve_forever,daemon=True).start()
 b=p.chromium.launch()
 q=b.new_page()
 q.goto('http://127.0.0.1:%d/game/assets/index-CHIjM83-.css'%h.server_port)
 data=q.evaluate("""async()=>{
  localStorage.setItem('tnt-graphics',JSON.stringify({shadowMapSize:2048,debrisShadows:false}));
  const s=await import('./state-DNjc946v.js'), m=await import('./mobile.js');
  const date=Date.UTC(2026,11,15);
  return {graphics:s.graphicsSettings.value, thresholds:[0,.499,.5,.799,.8,.949,.95,1].map(m.progress),
   unavailable:m.result(true,2,.6,date), timed:m.result(true,2,.6,0), retry:m.result(false,1,.42,date),final:m.result(true,-1,1,date)};
 }""")
 b.close(); h.shutdown()
 print(data)
 assert data['graphics']['shadowMapSize']==2048 and not data['graphics']['debrisShadows']
 assert all(s.endswith(v) for s,v in zip(data['thresholds'],['50%','50%','80%','80%','95%','95%','3 STARS','3 STARS']))
 assert '0 / 2' in data['unavailable'] and data['timed']=='SOON' and data['final']=='COMPLETE'
 (root/'qa/boundaries.json').write_text(json.dumps(dict(package=hashlib.sha256(bundle.read_bytes()).hexdigest(),fixture=data),indent=2),'utf8')
