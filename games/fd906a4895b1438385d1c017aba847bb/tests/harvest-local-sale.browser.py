from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass

def main():
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT))) as server, sync_playwright() as p:
        Thread(target=server.serve_forever,daemon=True).start()
        try:
            origin=f'http://127.0.0.1:{server.server_port}'
            browser=p.chromium.launch(channel='msedge',headless=True,args=['--enable-unsafe-swiftshader'])
            page=browser.new_page(viewport={'width':1280,'height':800})
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            page.goto(origin+'/game/index.html',wait_until='domcontentloaded')
            page.wait_for_function("window.CarMovement?.instance?.allow_input && !document.querySelector('#application-splash-wrapper')",timeout=30000)
            page.bring_to_front();page.wait_for_timeout(750);page.locator('#application-canvas').focus();page.keyboard.down('ArrowUp')
            page.wait_for_function("Trunk.instance.current >= 20",timeout=15000)
            page.keyboard.up('ArrowUp')
            before=page.evaluate('''()=>{window.observedSales=[];
                addEventListener('harvest:delivery-settled',e=>observedSales.push(e.detail));
                const car=CarMovement.instance.entity,barn=Barn.instance.entity.getPosition();
                const cash=GameManager.instance.money;
                // Position fixture only: physics and currency settlement below are original code.
                car.rigidbody.teleport(barn.x,car.getPosition().y,barn.z);car.rigidbody.linearVelocity=pc.Vec3.ZERO;
                return {cash};}''')
            page.wait_for_function('observedSales.length===1 && Trunk.instance.current===0',timeout=30000)
            page.wait_for_timeout(350)
            result=page.evaluate('()=>({settlements:observedSales,cash:GameManager.instance.money,cargo:Trunk.instance.current})')
            assert result['cash']>before['cash'] and result['cargo'] == 0, (before,result)
            assert len(result['settlements'])==1 and result['settlements'][0]['units']>=20,result
            assert result['settlements'][0].get('id'),('native settlement must include its stable local receipt ID',result)
            print('PASS actual keyboard harvest, native barn collision (position fixture), cash/cargo unchanged, one positive local receipt',result)
            browser.close()
        finally: server.shutdown()

if __name__=='__main__': main()
