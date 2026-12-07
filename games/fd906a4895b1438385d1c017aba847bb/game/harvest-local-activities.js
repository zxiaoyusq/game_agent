(() => {
    'use strict';
    const M = window.HarvestLocalModel;
    const maxInterval = 1750;
    const samplesPerCommit = 5;
    const retryInterval = 15000;
    const closingGraceMs = 15000;
    const featureNames = ['week','gift','supplies'];

    function create({gate,store,wallet,features={},wall=Date.now,mono=()=>performance.now(),activated=()=>{},changed=()=>{}}) {
        let previous = null;
        let intervals = [];
        let queued = Promise.resolve();
        let timeRequested = false;
        let fullThrough = -1;
        let retryAt = 0;
        const allowed = kind => featureNames.includes(kind) && features[kind] !== false;
        const online = () => gate.state() === 'reachable';
        const today = () => M.dayOf(wall());
        const needsTime = () => allowed('supplies') && timeRequested && today() > fullThrough;
        function remember(state) {
            if (state?.activeMs >= M.maxMs) fullThrough = Math.max(fullThrough,state.day);
        }
        function weekSettling(state, now) {
            if (state.day!==state.week) return false;
            const d=new Date(now);
            return now-new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime()<closingGraceMs;
        }
        function put(fn, day, mayClose = null) {
            return store.update(raw => {
                const crossed = raw?.day > day;
                if (crossed && (raw.day!==day+1 || !mayClose?.())) return {result:false};
                const newDay = !crossed && raw?.day !== day;
                const state = M.restore(raw,crossed?raw.day:day);
                const wasUnlocked = state.unlocked;
                const result = fn(state,crossed);
                return {state:result||newDay||state.unlocked!==wasUnlocked?state:undefined,result};
            });
        }
        function flush() {
            if (!intervals.length) return queued;
            const batch = intervals;
            intervals = [];
            const operation = queued.then(() => store.update(raw => {
                let state = raw, dirty = false;
                for (const t of batch) {
                    if (state && t.day < state.day) continue;
                    state = M.restore(state,t.day);
                    // All tabs share the wallet and interval watermark; overlapping or late samples cannot double count.
                    const latest = Number.isSafeInteger(state.activeUntil) ? state.activeUntil : 0;
                    const clipped = t.end - Math.max(t.start,latest);
                    if (clipped > 0 && M.advance(state,clipped)) {state.activeUntil=t.end;dirty=true;}
                }
                return {state:dirty?state:undefined,result:state};
            })).then(remember);
            queued = operation.catch(() => {});
            return operation;
        }
        function probe() {
            const signal = gate.state();
            if (signal==='unknown'||signal==='unreachable') retryAt=mono()+retryInterval;
            return gate.check();
        }
        function tick(active, deviceOnline=true) {
            if (!needsTime() || !active || !deviceOnline) return pause();
            const signal=gate.state();
            if (signal!=='reachable') {
                if (signal!=='checking' && mono()>=retryAt) probe().catch(()=>{});
                return pause();
            }
            const point = {wall:wall(),mono:mono()};
            const last = previous;
            previous = point;
            if (!last) return;
            const m = point.mono-last.mono;
            const w = point.wall-last.wall;
            const day = M.dayOf(point.wall);
            if (w < 1 || w > maxInterval || m <= 0 || m > maxInterval ||
                Math.abs(w-m) > 250 || day !== M.dayOf(last.wall)) return;
            const credit = Math.min(w,Math.floor(m));
            if (credit > 0) intervals.push({day,start:point.wall-credit,end:point.wall});
            if (intervals.length >= samplesPerCommit) flush().catch(() => {});
        }
        function pause() {
            previous = null;
            return flush();
        }
        function activate(kind) {
            if (!allowed(kind)) return Promise.resolve(false);
            if (kind==='supplies') {timeRequested=true;if(needsTime())activated();}
            return probe();
        }
        async function join(region,shownWeek) {
            const day=today();
            if ((shownWeek!==undefined && shownWeek!==M.weekOf(day)) || !await activate('week') || today()!==day) return false;
            const result = await put(state=>today()===day && online() && M.join(state,region),day);
            if (result) changed();
            return result;
        }
        async function sale(detail) {
            if (!allowed('week')||!detail?.id) return false;
            const observed=wall();
            const captured=Number.isSafeInteger(detail.at)?detail.at:observed;
            if (captured>observed || observed-captured>closingGraceMs) return false;
            const day=M.dayOf(captured);
            const withinClose = now=>M.dayOf(now)===day+1 && now>=captured && now-captured<closingGraceMs;
            const result=await put((state,crossed)=>{
                const now=wall();
                // The real transaction time bounds closure regardless of whether storage has rolled the date.
                if (!(now>=captured && M.dayOf(now)===day) && !withinClose(now)) return false;
                return crossed?M.lateSale(state,detail,day):M.sale(state,detail);
            },day,()=>withinClose(wall()));
            changed();
            return result;
        }
        async function snapshot() {
            await flush();
            const state = await store.read(raw=>M.restore(raw,today()));
            remember(state);
            const show = async (kind,tier) => {
                const settling = kind==='week' && weekSettling(state,wall());
                const reward = allowed(kind)&&!settling?M.entitlement(state,kind,tier):null;
                const claimed = reward ? await wallet.localRewardReceipt(reward.id) : false;
                return {id:reward?.id??null,tier,amount:reward?.amount??0,ready:!!reward && !claimed,claimed,settling};
            };
            const [gift,week,...supplies] = await Promise.all([show('gift'),show('week'),...M.tiers.map(t=>show('supplies',t))]);
            return {state,connection:gate.state(),gift,week,supplies};
        }
        async function claim(kind,tier,shownId) {
            if (!allowed(kind)) return {status:'disabled'};
            const day=today();
            try {
                if (!await activate(kind)) return {status:'offline'};
                if (today()!==day) return {status:'stale'};
                await flush();
                const reward = await store.read(raw=>{
                    const state=M.restore(raw,day);
                    return kind==='week'&&weekSettling(state,wall())?null:M.entitlement(state,kind,tier);
                });
                if (today()!==day || (shownId!==undefined && reward?.id!==shownId)) return {status:'stale'};
                if (!reward) return {status:'not-ready'};
                if (!online()) return {status:'offline'};
                const result = await wallet.creditLocalReward(reward,()=>today()===day && online());
                if (result.status === 'granted' || result.status === 'claimed') changed();
                return result;
            } catch (error) {
                return {status:error instanceof RangeError ? 'clock' : 'unavailable'};
            }
        }
        return Object.freeze({activate,join,sale,snapshot,claim,tick,pause,needsTime,probe});
    }

    function browserStore() {
        let opening;
        function open() {
            if (!opening) opening = new Promise((resolve,reject) => {
                const request = indexedDB.open('harvest-93047-local-activities-v1',1);
                request.onupgradeneeded = () => request.result.createObjectStore('progress');
                request.onerror = () => reject(request.error);
                request.onblocked = () => reject(new Error('Activity storage is blocked'));
                request.onsuccess = () => {
                    request.result.onversionchange = () => {request.result.close();opening=null;};
                    resolve(request.result);
                };
            }).catch(error=>{opening=null;throw error;});
            return opening;
        }
        async function run(mode,fn) {
            const db = await open();
            return new Promise((resolve,reject) => {
                const tx = db.transaction('progress',mode);
                const table = tx.objectStore('progress');
                const req = table.get('local');
                let result, error;
                req.onsuccess = () => {
                    try {
                        const value = fn(req.result);
                        if (mode === 'readwrite') {
                            if (value.state !== undefined) table.put(value.state,'local');
                            result = value.result;
                        } else result = value;
                    } catch (e) { error=e;tx.abort(); }
                };
                tx.oncomplete = () => resolve(result);
                tx.onabort = () => reject(error || tx.error || new Error('Activity storage aborted'));
            });
        }
        return {read:fn=>run('readonly',fn),update:fn=>run('readwrite',fn)};
    }

    function bootstrap(settings,features) {
        let probeUrl;
        try {
            const configured=new URL(settings.probeUrl);
            // Only an explicitly approved deployment origin. A copy of the ZIP never trusts itself.
            if(configured.origin===location.origin && configured.protocol==='https:') probeUrl=configured.href;
        } catch { /* Fail closed until the deployment supplies the approved URL. */ }
        const gate = window.HarvestLocalNet.create({url:probeUrl});
        const changed = () => window.dispatchEvent(new CustomEvent('harvest:local-activities-change'));
        let timer = null;
        const activity = create({gate,store:browserStore(),wallet:window.HarvestG4,features,activated:start,changed});
        function driving() {
            const car=window.CarMovement?.instance, controls=window.Controls?.instance;
            if (document.hidden || !document.hasFocus() || !car?.allow_input || car.app?.timeScale === 0 ||
                window.HarvestG4.isAdActive() || window.AdsManager?.instance?.adActive ||
                document.querySelector('dialog[open]') || window.HarvestHudPlacement?.nativePanelOpen()) return false;
            const intent = car.moveForward || car.moveBackward || car.turnLeft || car.turnRight ||
                controls?.up || controls?.down || controls?.left || controls?.right;
            const rigid = car.entity?.rigidbody;
            const moving = (rigid?.linearVelocity?.lengthSq() ?? 0) > 0.04 ||
                (rigid?.angularVelocity?.lengthSq() ?? 0) > 0.04;
            return !!(intent && moving);
        }
        function stopTimer() {
            if (timer !== null) clearInterval(timer);
            timer=null;
        }
        function sample() {
            if (!activity.needsTime()) {stopTimer();activity.pause().catch(()=>{});return;}
            Promise.resolve(activity.tick(driving(),navigator.onLine!==false)).catch(()=>{});
        }
        function start() {
            if (probeUrl&&!document.hidden&&activity.needsTime()&&timer===null) timer=setInterval(sample,1000);
        }
        function suspend() {
            stopTimer();gate.invalidate();activity.pause().catch(()=>{});
        }
        function resume() {
            if (document.hidden||!probeUrl) return;
            start();
            const visible = document.querySelector('dialog.hla[open], dialog.hw[data-local][open]');
            if (navigator.onLine!==false && (visible||(activity.needsTime()&&driving()))) activity.probe().catch(()=>{});
        }
        gate.subscribe(changed);
        if (features.week) window.addEventListener('harvest:delivery-settled',({detail}) => {activity.sale(detail).catch(()=>{});});
        window.addEventListener('offline',()=>{gate.invalidate();activity.pause().catch(()=>{});});
        window.addEventListener('online',resume);
        window.addEventListener('blur',()=>{activity.pause().catch(()=>{});});
        window.addEventListener('harvest:local-input-paused',()=>{activity.pause().catch(()=>{});});
        window.addEventListener('pagehide',suspend);
        window.addEventListener('pageshow',resume);
        if (features.supplies) {
            // Wake a capped timer on the next day only after a real driving input or panel activation.
            const wake = e => {if (timer===null && e.isTrusted && (e.target?.id==='application-canvas' ||
                (e.type==='keydown' && /^(?:Arrow|Key[WASD]$)/.test(e.code)))) start();};
            window.addEventListener('pointerdown',wake,true);
            window.addEventListener('keydown',wake,true);
        }
        document.addEventListener('visibilitychange',()=>{if(document.hidden) suspend();else resume();});
        return activity;
    }
    const settings = typeof document !== 'undefined' ? document.currentScript?.dataset : null;
    const enabled = settings?.localActivities === '1';
    const features = Object.freeze(Object.fromEntries(featureNames.map(kind=>[kind,enabled&&settings[kind]!=='0'])));
    window.HarvestLocalActivities = Object.freeze({create,features,live:enabled ? bootstrap(settings,features) : null});
})();
