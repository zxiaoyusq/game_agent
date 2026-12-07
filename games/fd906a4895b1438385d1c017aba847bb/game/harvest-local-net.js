(() => {
    'use strict';
    const marker = 'HARVEST-RUN-REACHABLE-V1';
    const timeoutMs = 2500;
    const freshMs = 60000;

    function approvedUrl(input) {
        try {
            const url = new URL(input);
            const host = url.hostname.replace(/\.$/, '');
            // Only a configured public DNS hostname; no literal, local discovery or credentials.
            if (url.protocol !== 'https:' || url.username || url.password || url.hash ||
                !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(host) || /^\d+(?:\.\d+)+$/.test(host) ||
                /(?:^|\.)(?:localhost|local|internal|lan|home|invalid|test|example)$/i.test(host)) return null;
            return url.href;
        } catch { return null; }
    }

    function create({url, fetch: request = window.fetch?.bind(window), now = () => performance.now(),
        timers = {setTimeout:(fn,delay)=>setTimeout(fn,delay), clearTimeout:id=>clearTimeout(id)}} = {}) {
        const endpoint = approvedUrl(url);
        const listeners = new Set();
        let current = 'unknown';
        let expires = 0;
        let pending = null;

        function set(next) {
            if (current !== next) {
                current = next;
                for (const fn of listeners) fn(next);
            }
        }
        function state() {
            if (current === 'reachable' && now() >= expires) set('unknown');
            return current;
        }
        function invalidate() {
            const old = pending;
            pending = null;
            expires = 0;
            old?.cancel();
            set('unknown');
        }
        function check() {
            if (state() === 'reachable') return Promise.resolve(true);
            if (pending) return pending.promise;
            if (!endpoint || typeof request !== 'function') {
                set('unreachable');
                return Promise.resolve(false);
            }

            const controller = new AbortController();
            let cancel;
            const cancelled = new Promise(resolve => {
                cancel = () => { controller.abort(); resolve(false); };
            });
            const op = {cancel};
            const timeout = timers.setTimeout(cancel, timeoutMs);
            const probe = Promise.resolve().then(async () => {
                if (controller.signal.aborted) return false;
                const response = await request(endpoint, {signal: controller.signal, cache: 'no-store',
                    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'});
                if (!response || response.status !== 200 || response.redirected ||
                    (response.url && response.url !== endpoint)) return false;
                const text = await response.text();
                return text === marker || text === marker + '\n' || text === marker + '\r\n';
            }).catch(() => false);
            op.promise = Promise.race([probe, cancelled]).then(ok => {
                if (pending !== op) return false;
                pending = null;
                const reachable = ok && !controller.signal.aborted;
                expires = reachable ? now() + freshMs : 0;
                set(reachable ? 'reachable' : 'unreachable');
                return reachable;
            }).finally(() => timers.clearTimeout(timeout));
            pending = op;
            set('checking');
            return op.promise;
        }
        return Object.freeze({state, check, invalidate, subscribe(fn) {
            listeners.add(fn);
            return () => listeners.delete(fn);
        }});
    }
    window.HarvestLocalNet = Object.freeze({create});
})();
