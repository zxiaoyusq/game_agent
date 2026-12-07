// No default mount or entry. The caller owns the verified adapter and the entrance.
(() => {
    'use strict';
    function mount(session) {
        if (document.querySelector('dialog[open]') || window.HarvestG4Ui.isOpen() ||
            window.HarvestG4Ui.isTaskOpen() || window.HarvestHudPlacement?.nativePanelOpen() || window.HarvestG4.isAdActive()) return;
        const car = window.CarMovement?.instance;
        if (!car?.allow_input) return;
        const opener = document.activeElement;
        const dialog = document.createElement('dialog');
        dialog.className = 'hw';
        dialog.setAttribute('aria-labelledby','hw-title');
        document.body.append(dialog);
        const node = (tag, text, cls) => {
            const e = document.createElement(tag);
            if (text !== undefined) e.textContent = text;
            if (cls) e.className = cls;
            return e;
        };
        let lastState;
        function paint(state) {
            lastState = state;
            const locale = window.HarvestG4.activeLocale();
            const words = window.HarvestWeekCopy(locale);
            const local = state.local && window.HarvestLocalUi?.copy(locale);
            dialog.toggleAttribute('data-local',!!local);
            const names = new Intl.DisplayNames([locale], {type:'region'});
            const format = new Intl.NumberFormat(locale === 'ar' ? 'ar-u-nu-arab' : locale);
            const digits = n => node('bdi', format.format(n));
            const week = n => {
                const w = node('span');
                const [first, last] = (words.week.includes('{n}') ? words.week : words.week+' {n}').split('{n}');
                w.append(first, digits(n), last);
                return w;
            };
            const action = (key, handler, cls) => {
                const btn = node('button', words[key], cls);
                btn.type = 'button';
                btn.onclick = handler;
                return btn;
            };
            const localAction = (text, handler, name) => {
                const btn = action('',handler,'hw-local-action');btn.textContent=text;btn.dataset.localAction=name;
                return btn;
            };
            const icon = name => {
                const e = node('img', undefined, 'hw-icon');
                e.src = 'ui/' + name;
                e.alt = '';
                return e;
            };
            dialog.dir = window.HarvestG4I18n.direction(locale);
            dialog.lang = locale;
            dialog.dataset.state = state.kind;
            const title = node('h2', words[state.kind === 'history' ? 'history' : 'title']);
            title.id = 'hw-title';
            const close = action('close', () => dialog.close(), 'hw-close');
            close.setAttribute('aria-label', window.HarvestG4I18n.lookup(locale,'close'));
            dialog.replaceChildren(title, close);
            if (state.kind === 'board' || state.kind === 'history') {
                const subtitle = node('h3', undefined, 'hw-subtitle');
                const region = node('span', names.of(state.country));
                subtitle.append(icon('week-r3/calendar.png'), region);
                if (state.kind === 'board') subtitle.append(' · ',week(state.week));
                dialog.append(subtitle);
                if(local) dialog.append(node('p',local.rivals,'hw-local-label'));
                const footer = node('footer');
                if (state.kind === 'history') {
                    if (!state.history.length) dialog.append(node('p', words.noHistory));
                    for (const item of state.history) {
                        const entry = node('div',undefined,'hw-record');
                        const frozen = item.status === 'frozen';
                        const result = node('span', frozen ? words.final+': ' : words.finalizing);
                        if (frozen) result.append(digits(item.rank));
                        const details = node('div',undefined,'hw-record-copy');
                        const label = node('strong');
                        label.append(week(item.week));
                        details.append(label, result);
                        entry.append(icon(frozen ? 'week-r3/final-rank.png' : 'week-r3/finalizing.png'), details);
                        dialog.append(entry);
                    }
                    footer.append(action('back', () => session.read('top')));
                } else {
                    const tabs = node('div',undefined,'hw-tabs');
                    for (const country of state.countries) {
                        const button = action('', () => session.read('top', country));
                        button.textContent = names.of(country);
                        button.dataset.country = country;
                        button.setAttribute('aria-pressed',String(country === state.country));
                        tabs.append(button);
                    }
                    dialog.append(tabs);
                    const mine = row => state.self && row.player === state.player && row.rank === state.self.rank;
                    const owner = row => {
                        const name = node('span');
                        if (mine(row) && local) name.append(node('bdi',words.self));
                        else {
                            name.append(node('bdi',row.name));
                            if (mine(row)) name.append(' ('+words.self+')');
                        }
                        return name;
                    };
                    if (!state.rows.length) dialog.append(icon('gift-cane-emblem.png'),node('p',words.empty));
                    else {
                        const table = node('table');
                        const head = table.createTHead().insertRow();
                        for (const key of ['rank','player','points']) {
                            const cell = node('th',words[key]); cell.scope = 'col'; head.append(cell);
                        }
                        const body = table.createTBody();
                        for (const row of state.rows) {
                            const tr = body.insertRow();
                            if (mine(row)) tr.dataset.self = '';
                            const rank = digits(row.rank);
                            if (row.rank === 1) rank.className = 'hw-first';
                            for (const cell of [rank,owner(row),digits(row.points)]) tr.insertCell().append(cell);
                        }
                        dialog.append(table);
                    }
                    if (state.self && !state.rows.some(mine)) {
                        const personal = node('div',undefined,'hw-person');
                        personal.dataset.self = '';
                        personal.append(digits(state.self.rank),owner(state.self),digits(state.self.points));
                        dialog.append(personal);
                    }
                    if (state.self) footer.append(action(state.view === 'near' ? 'top':'mine', () => session.read(state.view === 'near' ? 'top':'near')));
                    footer.append(action('historyLink', () => session.read('history')));
                }
                dialog.append(footer);
                if (local && state.kind==='board' && state.canJoin) dialog.append(localAction(local.join,()=>session.join(),'join'));
                if (local && state.kind==='history' && state.claim) dialog.append(localAction(local.claimWeek.replace('{n}',format.format(state.claim)),
                    ()=>session.claim(),'claim'));
            } else {
                const status = node('div');
                status.setAttribute('role','status');
                const loading = ['loading','checking'].includes(state.kind);
                const statusAsset = loading ? 'week-r3/checking.png'
                    : state.kind === 'offline' ? 'week-r3/offline.png'
                    : state.kind === 'restored' ? 'week-r3/recovered.png'
                    : 'gift_state_failed@1x.webp';
                status.append(icon(statusAsset));
                status.append(node('h3', words[loading ? 'checking' : state.kind] || local?.[state.kind] || words.unavailable));
                if (!local && (state.kind === 'offline' || state.kind === 'restored')) {
                    const count = node('p');
                    count.append(words[state.kind === 'offline' ? 'pending' : 'waiting'],': ',digits(state.pending));
                    status.append(count);
                }
                if (state.kind === 'offline' && state.last) {
                    const confirmed = node('div',undefined,'hw-record hw-confirmed');
                    const details = node('div',undefined,'hw-record-copy');
                    const rank = node('strong', words.mine+': ');
                    rank.append(digits(state.last.rank));
                    const period = node('span', names.of(state.last.country)+' · ');
                    period.append(week(state.last.week));
                    details.append(rank, period);
                    confirmed.append(icon('week-r3/final-rank.png'), details);
                    status.append(confirmed);
                }
                if (state.kind === 'unavailable') status.append(node('p',words.later));
                dialog.append(status);
                const retry = state.kind === 'offline' || (local && state.kind === 'unavailable');
                dialog.append(action(retry ? 'check' : loading ? 'cancel' : 'farm',
                    retry ? () => session.check() : () => dialog.close(), local?'hw-action hw-local-action':'hw-action'));
            }
            if (dialog.open) close.focus({preventScroll:true});
        }
        const repaint = () => lastState && paint(lastState);
        const unsubscribe = session.subscribe(paint);
        const stopInput = e => e.stopPropagation();
        for (const name of ['keydown','keyup','mousedown','mouseup','mousemove','wheel']) dialog.addEventListener(name,stopInput);
        car.allow_input = false;
        window.dispatchEvent(new Event('harvest:local-input-paused'));
        car.moveForward = car.moveBackward = car.turnLeft = car.turnRight = false;
        const controls = window.Controls?.instance;
        if (controls) controls.up = controls.down = controls.left = controls.right = false;
        window.addEventListener('harvest-languagechange', repaint);
        dialog.addEventListener('close', () => {
            window.removeEventListener('harvest-languagechange', repaint);
            unsubscribe(); session.cancelReads(); dialog.remove();
            if (window.CarMovement?.instance === car) car.allow_input = true;
            opener?.focus({preventScroll:true});
        }, {once:true});
        paint({kind:'loading'});
        dialog.showModal();
        session.open();
    }
    window.HarvestWeekUi = Object.freeze({mount});
})();
