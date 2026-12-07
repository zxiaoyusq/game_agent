"""No activity/precondition fixture: real keyboard driving and real wall-clock first tier.
Only the HTTPS network surface is controlled; no actual internet traffic is sent.
"""
from argparse import ArgumentParser
from mimetypes import guess_type
from pathlib import Path
from time import monotonic
from urllib.parse import unquote, urlsplit
from playwright.sync_api import sync_playwright, expect

DEFAULT=Path(__file__).resolve().parents[1]
ORIGIN='https://harvest-time-check.example.com'

def main():
    parser=ArgumentParser();parser.add_argument('--source',type=Path,default=DEFAULT); parser.add_argument('--evidence',type=Path); options=parser.parse_args()
    source=options.source.resolve()
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True,args=['--enable-unsafe-swiftshader'])
        ctx=browser.new_context(viewport={'width':1280,'height':800},service_workers='block')
        checks=[]; errors=[]; foreign=[]; missing=[]
        def route(r):
            url=urlsplit(r.request.url)
            if f'{url.scheme}://{url.netloc}'!=ORIGIN:foreign.append(r.request.url);return r.abort()
            file=(source/unquote(url.path).lstrip('/')).resolve();assert file.is_relative_to(source)
            if not file.is_file():
                if url.path!='/favicon.ico':missing.append(url.path)
                return r.fulfill(status=404,body='not found')
            if file.name=='harvest-local-probe.txt':checks.append(monotonic())
            mime=guess_type(file.name)[0] or 'application/octet-stream'
            if url.path=='/game/index.html':
                text=file.read_text(encoding='utf8').replace('data-local-activities="1"',
                    f'data-local-activities="1" data-probe-url="{ORIGIN}/game/harvest-local-probe.txt"',1)
                return r.fulfill(body=text,content_type=mime)
            return r.fulfill(path=str(file), content_type=mime)
        ctx.route('**/*',route)
        page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(ORIGIN+'/game/index.html',wait_until='domcontentloaded')
        page.wait_for_function("window.CarMovement?.instance?.allow_input && !document.querySelector('#application-splash-wrapper')",timeout=30000)
        page.bring_to_front()
        entry=page.locator('.hg-task-entry');entry.click();page.locator('[data-local-activity=supplies]').click()
        view=page.locator('dialog.hla[data-activity=supplies]');expect(view).to_have_attribute('data-state','progress')
        expect(view.locator('.hla-track').first).to_have_attribute('aria-valuenow','0')
        assert len(checks)==1
        view.get_by_role('button',name='Close').click();expect(view).to_have_count(0)
        page.locator('#application-canvas').focus();page.wait_for_timeout(250)
        state='''async()=>{const a=await HarvestLocalActivities.live.snapshot();
           return {elapsed:a.state.activeMs,connection:a.connection,focus:document.hasFocus(),
               blocked:!CarMovement.instance.allow_input,farmTokens:(await HarvestG4.taskProgress()).tokens};}'''
        base=page.evaluate(state)
        assert base['elapsed']==0 and base['focus'] and not base['blocked'],base
        x0=page.evaluate('CarMovement.instance.entity.getPosition().x'); start=monotonic(); next_sample=5
        key='ArrowUp'; movements=0; minimum=x0;maximum=x0;page.keyboard.down(key)
        try:
            while monotonic()-start < 250:
                page.wait_for_timeout(380)
                x=page.evaluate('CarMovement.instance.entity.getPosition().x'); minimum=min(minimum,x);maximum=max(maximum,x)
                direction='ArrowDown' if x>=x0+17 else 'ArrowUp' if x<=x0-3 else key
                if key!=direction:
                    page.keyboard.up(key);key=direction;page.keyboard.down(key);movements+=1
                elapsed=monotonic()-start
                if elapsed>=next_sample:
                    v=page.evaluate(state);print(f'wall={elapsed:.1f}s {v} position={x:.2f} edges={movements}',flush=True)
                    if v['elapsed']>=180000:break
                    next_sample+=7
            else:raise AssertionError(('could not reach actual first tier',page.evaluate(state),minimum,maximum,movements,errors,missing))
        finally:page.keyboard.up(key)
        qualified=page.evaluate(state)
        assert qualified['elapsed']>=180000 and monotonic()-start>=180 and maximum-minimum>=15 and movements>=8,qualified
        entry.click();page.locator('[data-local-activity=supplies]').click()
        expect(view).to_have_attribute('data-state','ready')
        before_claim=page.evaluate(state)
        page.wait_for_timeout(1400)
        assert page.evaluate(state)['elapsed']==before_claim['elapsed'],'dialog should pause playtime'
        if options.evidence:
            options.evidence.mkdir(exist_ok=True,parents=True)
            page.screenshot(path=str(options.evidence/'1280x800-supplies-first-tier-actual-play.png'))
        view.get_by_role('button',name='Claim +1',exact=True).click();expect(view).to_have_attribute('data-state','progress')
        result=page.evaluate(state)
        assert result['farmTokens']==base['farmTokens']+1, (base,result)
        assert not errors and not missing,(errors,missing)
        print(f'PASS human-control route; wall={monotonic()-start:.1f}s counted={result["elapsed"]/1000:.3f}s probes={len(checks)} native wallet +1, dialog idle no gain, no activity fixture; network route controlled, foreign attempted={len(foreign)}')
        browser.close()

if __name__=='__main__':main()
