from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def do_GET(self):
        if self.path != '/wallet-fixture':
            return super().do_GET()
        body = b'<!doctype html><meta charset=utf-8><script src="/game/harvest-g4.js"></script>'
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

CASE = '''async () => {
    const api = window.HarvestG4;
    if (!api?.creditLocalReward || !api?.localRewardReceipt) throw Error('missing local reward wallet API');
    const {taskStorageName:dbName, taskStore:storeName} = api.config;
    const dayOf = (d = new Date()) => Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;
    const day=dayOf();
    const week=day-((day+3)%7);
    const root='harvest-local-v1/';
    const gift={id:root+'gift/'+day,amount:1};
    const tier={id:root+'supplies/'+day+'/3',amount:1};
    const old=await new Promise((ok,fail)=>{const r=indexedDB.open(dbName,1);r.onupgradeneeded=()=>r.result.createObjectStore(storeName);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
    const tx=old.transaction(storeName,'readwrite');
    tx.objectStore(storeName).put({day,harvested:500,sales:3,tokens:7,claimedDay:null},'progress');
    await new Promise(ok=>{tx.oncomplete=ok});old.close();
    const frame=document.createElement('iframe');
    const loaded=new Promise(ok=>{frame.onload=ok});frame.src='/wallet-fixture';document.body.append(frame);await loaded;
    const second=frame.contentWindow.HarvestG4;
    const before=await api.taskProgress();
    const simultaneous=await Promise.all([api.creditLocalReward(gift),second.creditLocalReward(gift)]);
    const found=await second.localRewardReceipt(gift.id);
    const malformed=await api.creditLocalReward({id:root+'gift/'+day,amount:1000});
    const expired=await api.creditLocalReward({id:root+'week/'+(week-14)+'/NG',amount:3});
    const gated=await api.creditLocalReward(tier,()=>false);
    const oldPut=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(value,key){if(key==='progress')throw Error('simulated unavailable storage');return oldPut.apply(this,arguments);};
    let aborted;
    try{await api.creditLocalReward(tier);aborted=false;}catch{aborted=true;}finally{IDBObjectStore.prototype.put=oldPut;}
    const rejected=await second.localRewardReceipt(tier.id);
    const afterAbort=await api.taskProgress();
    const retry=await api.creditLocalReward(tier);
    const mainClaim=await api.claimTask();
    const after=await second.taskProgress();
    const hasBoth=await Promise.all([api.localRewardReceipt(gift.id),api.localRewardReceipt(tier.id)]);
    return {gift, tier, before, after, found, aborted, rejected, afterAbort, simultaneous, malformed, expired, gated, retry, mainClaim, hasBoth};
}'''

def main():
    handler = partial(Handler, directory=str(ROOT))
    server = ThreadingHTTPServer(('127.0.0.1',0), handler)
    with server, sync_playwright() as p:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            browser = p.chromium.launch(channel='msedge', headless=True)
            page = browser.new_page()
            page.goto(f'http://127.0.0.1:{server.server_port}/wallet-fixture')
            v = page.evaluate(CASE)
            assert v['before']['tokens'] == 7, v
            assert sorted(x['status'] for x in v['simultaneous']) == ['claimed','granted'], v
            assert v['found'] is True and v['aborted'] and not v['rejected'], v
            assert v['malformed']['status'] == v['expired']['status'] == 'invalid', v
            assert v['gated']['status'] == 'offline', v
            assert v['afterAbort']['tokens'] == 8 and v['retry']['status'] == 'granted', v
            assert v['mainClaim']['status'] == 'granted' and v['after']['tokens'] == 10 and all(v['hasBoth']), v
            page.reload()
            assert page.evaluate('() => HarvestG4.taskProgress()')['tokens'] == 10
            assert page.evaluate('(r) => HarvestG4.localRewardReceipt(r)', v['tier']['id']) is True
            previous_ms = page.evaluate('() => Date.now()-86400000')
            page.clock.set_fixed_time(datetime.fromtimestamp(previous_ms / 1000, timezone.utc))
            ledger = page.evaluate('''()=>{const d=new Date(); return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;}''')
            rollback = page.evaluate('(id)=>HarvestG4.creditLocalReward({id,amount:1})', f'harvest-local-v1/gift/{ledger}')
            assert ledger == int(v['gift']['id'].split('/')[-1]) - 1, (ledger, v['gift'], rollback)
            assert rollback['status']=='clock', (ledger, v['gift'], rollback)
            print('PASS: existing 7 tokens preserved; two windows yield one gift; abort is atomic; retry, ordinary task, reload and backward day preserve receipts and 10 tokens')
            browser.close()
        finally:
            server.shutdown()

if __name__ == '__main__':
    main()
