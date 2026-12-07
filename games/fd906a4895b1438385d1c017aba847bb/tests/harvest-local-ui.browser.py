from argparse import ArgumentParser
from mimetypes import guess_type
from pathlib import Path
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright, expect

ROOT_DEFAULT=Path(__file__).resolve().parents[1]
ORIGIN='https://harvest-ui-check.example.com'
MARKER='HARVEST-RUN-REACHABLE-V1\n'

FIXTURE_TIME = '''ms=>new Promise((ok,fail)=>{const r=indexedDB.open('harvest-93047-local-activities-v1',1);
 r.onupgradeneeded=()=>r.result.createObjectStore('progress');r.onerror=()=>fail(r.error);
 r.onsuccess=()=>{const db=r.result,t=db.transaction('progress','readwrite'),s=t.objectStore('progress'),g=s.get('local');
   g.onsuccess=()=>{const v=HarvestLocalModel.restore(g.result,HarvestLocalModel.dayOf(Date.now()));v.activeMs=ms;s.put(v,'local');};
   t.oncomplete=()=>{db.close();ok();};t.onabort=()=>{db.close();fail(t.error);};};})'''

def sell_native(page,ctx,width,height,start=None):
    if start:
        page.evaluate('''p=>{const car=CarMovement.instance;car.entity.rigidbody.teleport(new pc.Vec3(p.x,p.y,p.z),new pc.Quat(...p.rot));
            car.entity.rigidbody.linearVelocity=pc.Vec3.ZERO;car.currentSpeed=0;}''',start)
    page.wait_for_function('CarMovement.instance.allow_input && !HarvestG4.isAdActive()')
    page.wait_for_timeout(420)
    cdp=ctx.new_cdp_session(page)
    cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':round(width*.84),'y':round(height*.89)}]})
    page.wait_for_function('Trunk.instance.current>=20',timeout=18000)
    cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    cdp.detach()
    page.evaluate('''()=>{window.__localDone=null;
        addEventListener('harvest:delivery-settled',e=>{__localDone=e.detail;},{once:true});
        const tractor=CarMovement.instance.entity,barn=Barn.instance.entity.getPosition();
        // Only position/velocity are arranged. Normal harvest, native physics, cash and event are used.
        tractor.rigidbody.teleport(barn.x,tractor.getPosition().y,barn.z);tractor.rigidbody.linearVelocity=pc.Vec3.ZERO;
    }''')
    page.wait_for_function('window.__localDone?.id && Trunk.instance.current===0',timeout=16000)
    return page.evaluate('window.__localDone')

def run_one(browser,root,width,height,output,configure=True):
    ctx=browser.new_context(viewport={'width':width,'height':height},has_touch=True,device_scale_factor=1,
        is_mobile=True,service_workers='block',locale='en-US')
    probe={'good':not configure,'calls':0}
    errors=[]; bad=[]; foreign=[]
    def route(r):
        url=urlsplit(r.request.url)
        if f'{url.scheme}://{url.netloc}'!=ORIGIN:
            foreign.append(r.request.url);return r.abort('blockedbyclient')
        if url.path.endswith('/harvest-local-probe.txt'):
            probe['calls']+=1
            return r.fulfill(status=200,content_type='text/plain',body=MARKER if probe['good'] else '<html>Portal</html>')
        file=(root/unquote(url.path).lstrip('/')).resolve()
        assert file.is_relative_to(root)
        if not file.is_file():
            if url.path!='/favicon.ico':bad.append(url.path)
            return r.fulfill(status=404,body='Not found')
        mime=guess_type(file.name)[0] or 'application/octet-stream'
        if configure and url.path=='/game/index.html':
            body=file.read_text(encoding='utf8').replace('data-local-activities="1"',
                f'data-local-activities="1" data-probe-url="{ORIGIN}/game/harvest-local-probe.txt"',1)
            return r.fulfill(status=200,content_type=mime,body=body)
        return r.fulfill(status=200,content_type=mime,path=str(file))
    ctx.route('**/*',route)
    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(ORIGIN+'/game/index.html',wait_until='domcontentloaded')
    page.wait_for_function("window.CarMovement?.instance?.allow_input && !document.querySelector('#application-splash-wrapper')",timeout=30000)
    page.bring_to_front()
    entry=page.locator('.hg-task-entry')
    expect(entry).to_be_visible(timeout=8000)
    assert probe['calls']==0,'startup must not probe'
    entry.tap()
    local=lambda k:page.locator(f'[data-local-activity="{k}"]')
    expect(local('gift')).to_be_visible(timeout=3200)
    expect(local('week')).to_be_hidden()
    local('gift').tap()
    gift=page.locator('dialog.hla[data-activity=gift]')
    expect(gift).to_have_attribute('data-state','offline');expect(gift.get_by_role('button',name='Check connection')).to_be_enabled()
    if not configure:
        assert probe['calls']==0,('unconfigured HTTPS mirror must not be trusted',probe)
        assert not errors and not bad,(errors,bad)
        print(f'PASS: unconfigured mirror cannot enable local activities (no HTTPS probe sent)')
        ctx.close();return
    if probe['calls']!=1:
        diag=page.evaluate('''async()=>{const url=new URL('harvest-local-probe.txt',document.baseURI).href;
            let called=0,problem='';const net=HarvestLocalNet.create({url,fetch:async(...args)=>{called++;try{return await fetch(...args);}catch(e){problem=e.message;throw e;}}});
            const ok=await net.check();return {url,called,problem,ok,connection:(await HarvestLocalActivities.live.snapshot()).connection};}''')
        raise AssertionError((probe,errors,bad,foreign,diag))
    assert not gift.get_by_role('button',name='Claim gift').is_visible()
    before=page.evaluate('async()=> (await HarvestG4.taskProgress()).tokens')
    probe['good']=True
    gift.get_by_role('button',name='Check connection').tap()
    expect(gift).to_have_attribute('data-state','ready')
    if output:page.screenshot(path=str(output/f'{width}x{height}-online-gift-ready.png'))
    gift.get_by_role('button',name='Claim gift').tap()
    expect(gift).to_have_attribute('data-state','claimed')
    assert page.evaluate('async()=> (await HarvestG4.taskProgress()).tokens')==before+1
    gift.get_by_role('button',name='Close').tap()
    expect(gift).to_have_count(0)
    assert page.evaluate('CarMovement.instance.allow_input')
    entry.tap();local('supplies').tap()
    supplies=page.locator('dialog.hla[data-activity=supplies]');expect(supplies).to_have_attribute('data-state','progress')
    def geometry():
        return supplies.evaluate('''d=>{const o=d.getBoundingClientRect();return [[o.x,o.y,o.width,o.height],...Array.from(d.querySelectorAll('.hla-track,.hla-close,.hla-footer')).map(e=>{const b=e.getBoundingClientRect();return [b.x-o.x,b.y-o.y,b.width,b.height]})]}''')
    standard=geometry()
    expected=((334,324),(155,22)) if width==390 else ((288,312),(134,22))
    assert len(standard)==5 and tuple(standard[0][2:])==expected[0] and tuple(standard[1][2:])==expected[1] and standard[1][2:]==standard[2][2:], standard
    probe['good']=False
    page.evaluate("window.dispatchEvent(new Event('offline'))")
    expect(supplies).to_have_attribute('data-state','offline')
    assert geometry()==standard,(standard,geometry())
    if output:page.screenshot(path=str(output/f'{width}x{height}-supplies-offline.png'))
    # Seed a time boundary in the isolated browser only; entries, clicks and the wallet below are real.
    page.evaluate(FIXTURE_TIME,180000)
    probe['good']=True
    supplies.get_by_role('button',name='Check connection').tap()
    expect(supplies).to_have_attribute('data-state','ready')
    assert geometry()==standard,(standard,geometry())
    expect(supplies.locator('.hla-track').nth(0)).to_have_attribute('aria-valuenow','180')
    expect(supplies.locator('.hla-track').nth(1)).to_have_attribute('aria-valuenow','180')
    if output:page.screenshot(path=str(output/f'{width}x{height}-supplies-ready.png'))
    supplies.get_by_role('button',name='Claim +1',exact=True).tap()
    expect(supplies).to_have_attribute('data-state','progress')
    page.evaluate(FIXTURE_TIME,480000)
    page.evaluate("window.dispatchEvent(new Event('harvest:local-activities-change'))")
    expect(supplies).to_have_attribute('data-state','ready')
    supplies.get_by_role('button',name='Claim +1',exact=True).tap()
    expect(supplies).to_have_attribute('data-state','claimed')
    assert geometry()==standard
    supplies.get_by_role('button',name='Close').tap()
    expect(supplies).to_have_count(0)
    assert page.evaluate('CarMovement.instance.allow_input')
    spawn=page.evaluate('''()=>{const e=CarMovement.instance.entity,p=e.getPosition(),r=e.getRotation();
        return {x:p.x,y:p.y,z:p.z,rot:[r.x,r.y,r.z,r.w]};}''')
    first=sell_native(page,ctx,width,height)
    entry.tap()
    expect(local('week')).to_be_visible()
    local('week').tap()
    week=page.locator('dialog.hw[data-local]');expect(week).to_have_attribute('data-state','board')
    expect(week.get_by_text('System rivals')).to_be_visible()
    week.get_by_role('button',name='Join week').tap()
    expect(week.locator('[data-self]')).to_have_count(1)
    week.get_by_role('button',name='Pakistan').tap()
    expect(week.locator('[data-self]')).to_have_count(0)
    expect(week.get_by_role('button',name='Join week')).to_have_count(0)
    week.get_by_role('button',name='Nigeria').tap()
    expect(week.locator('[data-self]')).to_have_count(1)
    week.get_by_role('button',name='Close').tap();expect(week).to_have_count(0)
    second=sell_native(page,ctx,width,height,spawn)
    assert first['id']!=second['id'] and min(first['units'],second['units'])>=20,(first,second)
    page.wait_for_function('async()=> (await HarvestLocalActivities.live.snapshot()).state.points===1')
    page.evaluate("sale=>window.dispatchEvent(new CustomEvent('harvest:delivery-settled',{detail:sale}))",second)
    entry.tap();local('week').tap();expect(week.locator('[data-self]')).to_have_count(1)
    assert page.evaluate('async()=> (await HarvestLocalActivities.live.snapshot()).state.points')==1
    if output:page.screenshot(path=str(output/f'{width}x{height}-local-week-scored.png'))
    probe['good']=False
    page.evaluate("window.dispatchEvent(new Event('offline'))")
    expect(week).to_have_attribute('data-state','offline')
    expect(week.get_by_text('Deliveries pending sync')).to_have_count(0)
    probe['good']=True
    week.get_by_role('button',name='Check connection').tap();expect(week.locator('[data-self]')).to_have_count(1)
    week.get_by_role('button',name='Close').tap();expect(week).to_have_count(0)
    if width==320:
        page.evaluate("HarvestG4.setStandaloneLocale('ar')")
        entry.tap();local('supplies').tap()
        expect(supplies).to_have_attribute('dir','rtl');expect(supplies).to_have_attribute('data-state','claimed')
        actual=geometry()
        assert tuple(actual[0][2:])==expected[0] and tuple(actual[1][2:])==expected[1],actual
        if output:page.screenshot(path=str(output/f'{width}x{height}-supplies-rtl-claimed.png'))
        supplies.locator('.hla-close').tap();expect(supplies).to_have_count(0)
    page.reload(wait_until='domcontentloaded');expect(entry).to_be_visible(timeout=20000)
    assert page.evaluate('async()=> (await HarvestG4.taskProgress()).tokens')==before+3
    assert page.evaluate('async()=> (await HarvestLocalActivities.live.snapshot()).state.points')==1
    assert not errors and not bad,(errors,bad)
    print(f'PASS {width}x{height}: gift and both fixture-timed rewards persisted; two native cash deliveries (position setup), one scored and duplicate refused; fixed geometry {standard}; HTTPS route controlled, {probe["calls"]} probes, {len(foreign)} foreign attempts')
    ctx.close()

def main():
    a=ArgumentParser();a.add_argument('--source',type=Path,default=ROOT_DEFAULT);a.add_argument('--evidence',type=Path);a.add_argument('--one',action='store_true');a.add_argument('--mirror-only',action='store_true');opts=a.parse_args()
    if opts.evidence:opts.evidence.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as p:
        b=p.chromium.launch(channel='msedge',headless=True,args=['--enable-unsafe-swiftshader'])
        try:
            run_one(b,opts.source.resolve(),390,844,None,configure=False)
            if not opts.mirror_only:
                for wh in [(390,844)] if opts.one else [(390,844),(320,568)]:run_one(b,opts.source.resolve(),*wh,opts.evidence)
        finally:b.close()

if __name__=='__main__':main()
