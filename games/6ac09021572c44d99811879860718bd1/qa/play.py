"""Play the actual release ZIP over loopback. Physical taps only, native state read for assertions."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import time,sys,json,zipfile,hashlib,functools,threading,http.server,tempfile
root=Path(__file__).resolve().parents[1]
bundle=root/'dist/TNT-Sandbox-R1-portrait.zip'
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
 def end_headers(self):
  self.send_header("Cache-Control","no-store")
  super().end_headers()
def run(mode):
 out=root/'qa'/mode
 out.mkdir(exist_ok=True)
 log=dict(package=hashlib.sha256(bundle.read_bytes()).hexdigest(),mode=mode,events=[],external=[],errors=[])
 def record(name,**kwargs):
  log['events'].append(dict(event=name,elapsed=round(time.monotonic()-start,3),**kwargs))
  (out/'result.json').write_text(json.dumps(log,indent=2,ensure_ascii=False),'utf8')
  print(name,flush=True)
 with tempfile.TemporaryDirectory() as d,sync_playwright() as p:
  with zipfile.ZipFile(bundle) as z:z.extractall(d)
  h=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Handler,directory=d))
  threading.Thread(target=h.serve_forever,daemon=True).start()
  origin="http://127.0.0.1:%d/"%h.server_port
  browser=p.chromium.launch(args=['--enable-unsafe-swiftshader'])
  q=browser.new_page(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True,locale="en-US")
  q.on('pageerror',lambda e: log['errors'].append(str(e)))
  q.on('response',lambda r: log['errors'].append(str(r.status)+' '+r.url) if r.status>=400 else None)
  q.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin) else (log['external'].append(r.request.url),r.abort())[1])
  wait=q.wait_for_timeout
  def tap(x,y):
   q.touchscreen.tap(x,y)
   wait(650)
  def until(cond,timeout=140000):frame.wait_for_function(cond,timeout=timeout,polling=300)
  def shot(name,delay=450):
   wait(delay)
   q.screenshot(path=out/(name+'.jpg'),quality=91,timeout=30000)
   state=frame.evaluate("""()=>JSON.parse(JSON.stringify(Object.fromEntries(['gameMode','campaignPhase','campaignScore','campaignMissionIdx','campaignLoadout','selectedSlot','paused','settingsOpen','adBreak','adNotice','graphicsSettings','campaignRecords'].map(k=>[k,S[k].value]))))""")
   record(name,view=frame.evaluate('[innerWidth,innerHeight]'),state=state)
   return state
  def load():
   nonlocal frame
   frame=q.frames[-1]
   frame.evaluate("async()=>{window.S=await import('./assets/state-DNjc946v.js')}")
   until("window.__game && !S.worldLoading.value")
   wait(3100)
  def deploy():
   tap(195,656)
   until("S.campaignPhase.value==='active' && !S.worldLoading.value")
   wait(950)
  start=time.monotonic()
  frame=None
  try:
   if mode=="mock":
    q.add_init_script("""if(window===top){window.TNT_AHA_REWARDED=true;window.calls=0;window.h5sdk={adBreak(o){calls++;o.beforeReward(()=>{});const id=calls;setTimeout(()=>{o.adBreakDone({breakStatus:id===1?'dismissed':'viewed'});o.adBreakDone({breakStatus:'viewed'})},350)}}}""")
   q.goto(origin)
   load()
   shot("home")
   if mode=="sizes":
    for w,hgt in [(320,568),(412,915),(844,390),(390,844)]:
     q.set_viewport_size(dict(width=w,height=hgt))
     shot('home-'+str(w),1100)
     assert frame.evaluate("innerWidth<innerHeight")
    tap(191,790)
    assert shot('settings',900)['settingsOpen']
    q.reload()
    load()
    tap(271,676)
    shot("maps",2300)
    tap(102,169)
    until("S.gameMode.value==='sandbox'&&!S.worldLoading.value")
    shot("sandbox",1100)
   else:
    tap(110,676)
    shot("levels",2200)
    deploy()
    st=shot('first')
    assert st['selectedSlot']==1 and st['campaignLoadout'][1]['amount']==3
    if mode=="mock":
     tap(255,793)
     assert q.evaluate('calls')==0
     tap(255,793)
     until("!S.adBreak.value")
     assert shot('dismissed')['campaignLoadout'][2]['sealed'] and q.evaluate('calls')==1
     tap(255,793)
     tap(255,793)
     until("!S.adBreak.value")
     st=shot('viewed')
     assert not st['campaignLoadout'][2]['sealed'] and st['selectedSlot']==2 and st['campaignLoadout'][2]['amount']==1
     tap(255,793)
     assert q.evaluate('calls')==2
     tap(130,555)
     assert shot("used")['campaignLoadout'][2]['amount']==0
    elif mode in ('retry','retry2'):
     session=q.context.new_cdp_session(q)
     def pan():
      for x in range(350,29,-32):
       session.send('Input.dispatchTouchEvent',dict(type='touchStart' if x==350 else 'touchMove',touchPoints=[dict(x=x,y=415)]))
      session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
      wait(550)
     pan();pan()
     shot('turned')
     for _ in range(3): tap(193,596)
     assert shot('empty')['campaignLoadout'][1]['amount']==0
     tap(132,795);tap(221,607);tap(200,608);tap(236,608)
     until("S.campaignPhase.value!=='active'",175000)
     assert shot('failed',1000)['campaignPhase']=='failed'
     tap(235,515)
     until("S.campaignPhase.value==='active'&&!S.worldLoading.value",30000)
     st=shot('retry',950)
     assert st['campaignLoadout'][1]['amount']==3 and st['selectedSlot']==1
     tap(129,555)
     assert shot('retry-action')['campaignLoadout'][1]['amount']==2
    elif mode=='free':
     tap(129,555)
     assert shot('placed')['campaignLoadout'][1]['amount']==2
     tap(132,795);tap(129,555)
     until("S.campaignScore.value>0")
     st=shot('progress',1700)
     if st['campaignScore']<.5:
      tap(194,791);tap(264,549);tap(132,795);tap(264,549)
     until("S.campaignPhase.value!=='active'")
     assert shot('won',950)['campaignPhase']=='won'
     tap(280,508)
     until("S.campaignMissionIdx.value===1&&S.campaignPhase.value==='active'&&!S.worldLoading.value")
     shot("second",1200)
     tap(195,795)
     assert shot('select')['selectedSlot']==1
     tap(191,489)
     assert shot('action')['campaignLoadout'][1]['amount']==2
     tap(351,44)
     assert shot('pause')['paused']
     tap(195,378)
     assert not shot('resume')['paused']
     tap(257,794)
     assert not shot('offline-bonus')['campaignLoadout'][2]['sealed']
     q.reload();load()
     tap(110,676)
     assert shot('returning',2400)['campaignRecords']['missions']['training']['completed']
     deploy()
     assert shot('restored')['campaignMissionIdx']==1
   assert not log["external"] and not log["errors"]
   record("PASS")
  except Exception as e:
   record("FAIL",error=str(e))
   q.screenshot(path=out/'failure.jpg')
   raise
  finally:
   browser.close()
   h.shutdown()
if __name__=="__main__":
 for name in sys.argv[1:] or ['free','mock','sizes','retry']:run(name)



