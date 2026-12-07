(() => {
    'use strict';
    let pending, hide, watch, shownDay;
    const live = document.createElement('div');
    live.className = 'hg-task-notice';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    const icon = document.createElement('img');
    icon.alt = '';
    const message = document.createElement('div');
    const title = document.createElement('strong');
    const detail = document.createElement('div');
    message.append(title, detail);
    live.append(icon, message);
    live.hidden = true;
    document.body.append(live);
    function today() {
        const d = new Date();
        return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
    }
    function blocked() {
        const ui = window.HarvestG4Ui;
        return document.hidden || innerWidth >= innerHeight || innerHeight < 490 || !window.CarMovement?.instance?.allow_input ||
            ui?.isOpen() || ui?.isTaskOpen() || window.HarvestHudPlacement?.nativePanelOpen() ||
            window.HarvestG4?.isAdActive() || window.AdsManager?.instance?.adActive || document.querySelector('dialog[open]');
    }
    function paint() {
        if (!pending) return;
        if (pending.day !== today() || performance.now() > pending.until) { pending = null; return; }
        if (blocked()) { setTimeout(paint, 350); return; }
        const {kind, delta} = pending;
        pending = null;
        const locale = window.HarvestG4.activeLocale();
        const s = window.HarvestG4Ui.taskStringsFor(locale);
        live.dir = window.HarvestG4I18n.direction(locale);
        live.lang = locale;
        const number = value => '\u2068' + new Intl.NumberFormat(locale === 'ar' ? 'ar-u-nu-arab' : locale).format(value) + '\u2069';
        title.textContent = kind === 'ready' ? s.available : s.granted;
        detail.textContent = kind === 'ready' ? s.claim : s.token.replace('{reward}', number(delta));
        if (!icon.getAttribute('src')) icon.src = 'ui/farm-tasks/v42/reward-token.webp';
        live.dataset.kind = kind;
        shownDay = today();
        live.hidden = false;
        clearTimeout(hide);
        clearInterval(watch);
        watch = setInterval(conceal, 120);
        hide = setTimeout(hideNotice, 3400);
    }
    window.addEventListener('harvest:task-notice', ({detail}) => {
        if (!['ready','granted'].includes(detail?.kind) || detail.day !== today()) return;
        const idle = !pending;
        pending = {...detail, until: performance.now() + 15000};
        if (idle) paint();
    });
    // A visible notice must leave immediately when another surface takes over.
    function hideNotice() {
        live.hidden = true;
        clearInterval(watch);
        clearTimeout(hide);
    }
    function conceal() {
        if (!live.hidden && (shownDay !== today() || blocked())) hideNotice();
    }
    window.addEventListener('resize', conceal);
    window.addEventListener('pagehide', () => { pending = null; hideNotice(); });
    document.addEventListener('visibilitychange', conceal);
    document.addEventListener('pointerdown', () => { if (!live.hidden) requestAnimationFrame(conceal); }, true);
})();
