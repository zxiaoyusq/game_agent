// No host bridge, network transport or sample data is installed here. Only a separately
// authorized service adapter may instantiate a connected session in a future release.
(() => {
    'use strict';
    const positive = x => Number.isSafeInteger(x) && x > 0;
    const token = x => typeof x === 'string' && x.length > 0 && x.length <= 180;
    const caps = Object.freeze({week: false, gift: false, supplies: false});
    const validRow = r => r && positive(r.rank) && token(r.name) && Number.isSafeInteger(r.points) && r.points >= 0;
    function queue(scope, authorizeReceipt) {
        let opening;
        function db() {
            return opening ??= new Promise((ok, fail) => {
                const request = indexedDB.open('harvest-93047-week-queue', 1);
                request.onupgradeneeded = () => request.result.createObjectStore('deliveries', {keyPath: ['scope', 'id']});
                request.onsuccess = () => ok(request.result);
                request.onerror = () => fail(request.error);
            }).catch(e => { opening = null; throw e; });
        }
        async function tx(mode, work) {
            const dbInstance = await db();
            return new Promise((ok, fail) => {
                const t = dbInstance.transaction('deliveries', mode);
                let result;
                t.oncomplete = () => ok(result);
                t.onabort = () => fail(t.error || new Error('queue aborted'));
                work(t.objectStore('deliveries'), r => { result = r; });
            });
        }
        return {
            async add(delivery) {
                if (!token(delivery?.id) || !positive(delivery.units) || !await authorizeReceipt('delivery', delivery, scope)) return false;
                return tx('readwrite', (store, result) => {
                    const read = store.get([scope, delivery.id]);
                    read.onsuccess = () => {
                        if (read.result) return result(false);
                        store.add({scope, id: delivery.id, units: delivery.units, pending: 1});
                        result(true);
                    };
                });
            },
            async acknowledge(receipt) {
                if (!token(receipt?.id) || !await authorizeReceipt('ack', receipt, scope)) return false;
                return tx('readwrite', (store, result) => {
                    const read = store.get([scope, receipt.id]);
                    read.onsuccess = () => {
                        if (!read.result?.pending) return result(false);
                        store.put({scope, id: receipt.id, pending: 0});
                        result(true);
                    };
                });
            },
            pending: () => tx('readonly', (store, result) => {
                const read = store.getAll(IDBKeyRange.bound([scope], [scope, []]));
                read.onsuccess = () => result(read.result.filter(r => r.pending));
            })
        };
    }
    function session(port) {
        let generation = 0;
        let state = {kind: 'unavailable'};
        let countries = [], country, week, ledger, last, scope, player;
        const listeners = new Set();
        function publish(next) {
            state = {country, week, countries: countries.slice(), ...next};
            listeners.forEach(fn => fn(state));
        }
        async function open() {
            const version = ++generation;
            country = week = ledger = last = scope = player = undefined;
            countries = [];
            publish({kind: 'loading'});
            try {
                const config = await port?.authorize?.();
                if (version !== generation) return;
                if (config?.status === 'denied') return publish({kind: 'denied'});
                if (config?.status !== 'authorized' || !token(config.scope) || !token(config.player) || !positive(config.week) ||
                    typeof port.verify !== 'function' || !Array.isArray(config.countries)) return publish({kind: 'unavailable'});
                countries = [...new Set(config.countries.filter(c => typeof c === 'string' && /^[A-Z]{2}$/.test(c)))];
                if (!countries.includes(config.country)) return publish({kind: 'denied'});
                country = config.country; week = config.week; player = config.player; scope = config.scope;
                ledger = queue(scope, port.verify.bind(port));
                await read('top');
            } catch { if (version === generation) publish({kind: 'unavailable'}); }
        }
        async function read(view, next = country) {
            if (!ledger || !countries.includes(next) || !['top','near','history'].includes(view)) return;
            const version = ++generation;
            country = next;
            const query = {country, week, view};
            publish({kind: 'loading'});
            try {
                const data = await port.read(query);
                if (version !== generation) return;
                if (data?.status === 'offline') {
                    const pending = (await ledger.pending()).length;
                    if (version === generation) publish({kind: 'offline', pending, last: last?.country === country ? last : null});
                    return;
                }
                if (data?.status === 'denied') return publish({kind: 'denied'});
                if (data?.status !== 'confirmed' || data.country !== country || data.week !== week ||
                    !await port.verify('snapshot', data, scope) || version !== generation) {
                    if (version === generation) publish({kind: 'unavailable'});
                    return;
                }
                if (view === 'history') {
                    const history = (Array.isArray(data.history) ? data.history : []).filter(row =>
                        row?.country === country && row.player === player && positive(row.week) && row.week < week &&
                        (row.status === 'finalizing' || (row.status === 'frozen' && positive(row.rank))));
                    const seen = new Set();
                    publish({kind: 'history', history: history.sort((a,b) => b.week-a.week).filter(r => !seen.has(r.week) && seen.add(r.week))});
                    return;
                }
                if (!Array.isArray(data.rows) || !data.rows.every(validRow)) return publish({kind: 'unavailable'});
                const self = validRow(data.self) && data.self.player === player ? data.self : null;
                if (self) last = {country, week, rank: self.rank};
                if (view === 'near' && !self) return read('top');
                publish({kind: 'board', view, rows: data.rows, self, player});
            } catch { if (version === generation) publish({kind: 'unavailable'}); }
        }
        async function check() {
            if (state.kind !== 'offline') return;
            const version = ++generation;
            const offline = state;
            publish({kind: 'checking'});
            try {
                const result = await port.connection();
                if (version !== generation) return;
                if (result === 'reachable') {
                    const pending = (await ledger.pending()).length;
                    if (version === generation) publish({kind: 'restored', pending});
                } else publish(result === 'offline' ? offline : {kind:'unavailable'});
            } catch { if (version === generation) publish({kind: 'unavailable'}); }
        }
        async function observePaidSale(units) {
            const active = ledger;
            if (!active || !positive(units) || typeof port.assignDelivery !== 'function') return false;
            // The raw native observation is not a receipt. The adapter must assign and
            // verify a stable ID in the authorized scope; never derive it from the clock.
            const delivery = await port.assignDelivery({units});
            return active === ledger && active.add(delivery);
        }
        const sale = ({detail}) => { observePaidSale(detail?.units).catch(() => {}); };
        // No listener at all in the shipped game: only an integration creating a port opts in.
        if (port) window.addEventListener('harvest:delivery-settled', sale);
        return Object.freeze({open, read, check, observePaidSale,
            pending: () => ledger?.pending() ?? Promise.resolve([]),
            acknowledge: receipt => ledger?.acknowledge(receipt) ?? Promise.resolve(false),
            cancelReads: () => { ++generation; },
            dispose: () => { ++generation; ledger = null; window.removeEventListener('harvest:delivery-settled', sale); listeners.clear(); },
            subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
        });
    }
    window.HarvestWeek = Object.freeze({capabilities: caps, session});
})();
