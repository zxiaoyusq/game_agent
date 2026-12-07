(function () {
    "use strict";
    if (window.HarvestG4) return;

    const settings = document.currentScript.dataset;
    const reward = Number(settings.dailyReward || 1);
    // Lightweight farm task. Progress is observed read-only from the live game, never written back.
    const taskHarvest = Number(settings.taskHarvest || 300);
    const taskSales = Number(settings.taskSales || 1);
    const taskReward = Number(settings.taskReward || 1);
    // The barn pays a full pile out in instalments, so one "load sold" is counted once per trip:
    // the completed native unloading must meet this existing size threshold.
    const loadThreshold = Math.max(1, Number(settings.loadThreshold || 200));
    // Ad request deadlines are operations configuration; the shipped defaults are unchanged.
    const adTimeout = positive(settings.adRequestTimeout, 8000);
    const adPlaybackTimeout = positive(settings.adPlaybackTimeout, 120000);
    const fullScreenCooldown = positive(settings.fullScreenCooldown, 45000);
    // The temporary program-drawn panels are a logic fixture only. The acceptance candidate
    // never sets this flag, so no program-drawn entry, dialog or icon is displayed; the ledger,
    // observation and ad boundary all still run.
    const uiFixture = settings.uiFixture === "1";
    // Gift ledger: version 1, exactly as the already-verified build wrote it. Never migrated.
    const storageName = "harvest-93047-g4-v1";
    const storeName = "daily-gift";
    // Task ledger: a separate database, so the gift ledger is never opened for a version change.
    const taskStorageName = "harvest-93047-ops-v1";
    const taskStoreName = "farm-task";
    const taskRecordKey = "progress";
    const languageKey = `${storageName}:language`;
    const harvestLimit = 1000000;
    const saleLimit = 100000;
    const translations = {
        en: {
            name: "English", direction: "ltr", title: "Daily gift", close: "Close", claim: "Claim gift",
            available: "Your daily gift is ready.", claimed: "You’ve claimed today’s gift.",
            received: "Daily gift collected.", loading: "Checking your gift…", unavailable: "Gift storage is unavailable.",
            clock: "Check your device’s date to claim the next gift.", language: "Language", total: "Gift stamps",
            amount: "Today’s gift", days: "Consecutive days",
            taskTitle: "Farm task", taskClaim: "Claim reward",
            taskDesc: "Today: harvest {harvest} crops and sell {sales} load, then claim your token.",
            taskLoading: "Checking today’s task…", taskInProgress: "Task not finished yet.",
            taskAvailable: "Task complete. Your reward is ready.", taskGranted: "Reward claimed. Well done.",
            taskClaimed: "You’ve claimed today’s task reward.", taskClock: "Check your device’s date to continue.",
            taskUnavailable: "Task storage is unavailable.", taskHarvested: "Harvested", taskSales: "Loads sold",
            taskTarget: "Today’s target", taskTokens: "Farm tokens"
        },
        fr: {
            name: "Français", direction: "ltr", title: "Cadeau du jour", close: "Fermer", claim: "Recevoir le cadeau",
            available: "Votre cadeau du jour est prêt.", claimed: "Vous avez reçu votre cadeau du jour.",
            received: "Cadeau du jour reçu.", loading: "Vérification du cadeau…", unavailable: "Le stockage des cadeaux est indisponible.",
            clock: "Vérifiez la date de votre appareil pour recevoir le prochain cadeau.", language: "Langue", total: "Tampons cadeaux",
            amount: "Cadeau du jour", days: "Jours consécutifs",
            taskTitle: "Tâche de la ferme", taskClaim: "Réclamer la récompense",
            taskDesc: "Aujourd’hui : récoltez {harvest} et vendez {sales} chargement, puis réclamez votre jeton.",
            taskLoading: "Vérification de la tâche du jour…", taskInProgress: "La tâche n’est pas encore terminée.",
            taskAvailable: "Tâche terminée. Votre récompense est prête.", taskGranted: "Récompense réclamée. Bravo.",
            taskClaimed: "Vous avez réclamé la récompense du jour.", taskClock: "Vérifiez la date de votre appareil pour continuer.",
            taskUnavailable: "Le stockage des tâches est indisponible.", taskHarvested: "Récolté", taskSales: "Chargements vendus",
            taskTarget: "Objectif du jour", taskTokens: "Jetons de ferme"
        },
        ur: {
            name: "اردو", direction: "rtl", title: "روزانہ کا تحفہ", close: "بند کریں", claim: "تحفہ حاصل کریں",
            available: "آپ کا روزانہ کا تحفہ تیار ہے۔", claimed: "آپ آج کا تحفہ وصول کر چکے ہیں۔",
            received: "روزانہ کا تحفہ وصول ہو گیا۔", loading: "تحفہ چیک ہو رہا ہے…", unavailable: "تحفے کا ریکارڈ دستیاب نہیں ہے۔",
            clock: "اگلا تحفہ وصول کرنے کے لیے اپنے آلے کی تاریخ چیک کریں۔", language: "زبان", total: "تحفے کی مہریں",
            amount: "آج کا تحفہ", days: "مسلسل دن",
            taskTitle: "کھیت کا کام", taskClaim: "انعام حاصل کریں",
            taskDesc: "آج: {harvest} فصل کاٹیں اور {sales} بوجھ بیچیں، پھر اپنا ٹوکن حاصل کریں۔",
            taskLoading: "آج کا کام چیک ہو رہا ہے…", taskInProgress: "کام ابھی مکمل نہیں ہوا۔",
            taskAvailable: "کام مکمل۔ آپ کا انعام تیار ہے۔", taskGranted: "انعام مل گیا۔ شاباش۔",
            taskClaimed: "آپ آج کا انعام وصول کر چکے ہیں۔", taskClock: "جاری رکھنے کے لیے اپنے آلے کی تاریخ چیک کریں۔",
            taskUnavailable: "کام کا ریکارڈ دستیاب نہیں ہے۔", taskHarvested: "کٹائی", taskSales: "بیچے گئے بوجھ",
            taskTarget: "آج کا ہدف", taskTokens: "کھیت کے ٹوکن"
        }
    };

    function positive(value, fallback) {
        const parsed = Number(value);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    }

    function normalizeLocale(value) {
        const bridge = window.HarvestG4I18n;
        if (bridge) return bridge.normalize(value);
        if (typeof value !== "string") return null;
        const base = value.trim().toLowerCase().split(/[-_]/)[0];
        return Object.prototype.hasOwnProperty.call(translations, base) ? base : null;
    }

    function savedLocale() {
        try {
            return normalizeLocale(localStorage.getItem(languageKey)) ||
                normalizeLocale(localStorage.getItem("harvest-93047-l10n-v1"));
        }
        catch (error) { return null; }
    }

    function queryPreviewLocale() {
        if (window.self !== window.top ||
            !["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)) return null;
        return normalizeLocale(new URLSearchParams(location.search).get("l10n"));
    }

    let previewLocale = queryPreviewLocale();
    let manualLocale = savedLocale();
    let hostManaged = false;
    let hostLocale = "en";
    let refreshLanguage = () => {};

    function activeLocale() {
        return hostManaged ? hostLocale : previewLocale || manualLocale || "en";
    }

    function publishLocale() {
        refreshLanguage();
        window.dispatchEvent(new Event("harvest-languagechange"));
    }

    function setHostLocale(value) {
        const locale = normalizeLocale(value) || "en";
        if (hostManaged && locale === hostLocale) return hostLocale;
        hostManaged = true;
        hostLocale = locale;
        publishLocale();
        return hostLocale;
    }

    function setStandaloneLocale(value) {
        if (hostManaged) return hostLocale;
        const locale = normalizeLocale(value) || "en";
        if (previewLocale) {
            previewLocale = locale;
            publishLocale();
            return previewLocale;
        }
        manualLocale = locale;
        try { localStorage.setItem(languageKey, manualLocale); }
        catch (error) { /* Keep the selection for the current session. */ }
        publishLocale();
        return manualLocale;
    }

    function useStandaloneLocale() {
        if (!hostManaged) return;
        hostManaged = false;
        publishLocale();
    }

    window.addEventListener("storage", (event) => {
        if (event.key !== languageKey) return;
        manualLocale = savedLocale();
        if (!hostManaged) publishLocale();
    });

    function dayNumber() {
        const now = new Date();
        return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
    }

    // One lazily opened connection per database. The gift database is opened at version 1,
    // exactly as before, so an existing gift ledger never undergoes a version change.
    function connection(name, version, store) {
        const holder = { promise: null };
        holder.open = () => {
            if (!holder.promise) {
                holder.promise = new Promise((resolve, reject) => {
                    const request = indexedDB.open(name, version);
                    request.onupgradeneeded = () => {
                        if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store);
                    };
                    request.onerror = () => reject(request.error);
                    request.onblocked = () => reject(new Error("Ledger is blocked"));
                    request.onsuccess = () => {
                        request.result.onversionchange = () => {
                            request.result.close();
                            holder.promise = null;
                        };
                        resolve(request.result);
                    };
                }).catch((error) => {
                    holder.promise = null;
                    throw error;
                });
            }
            return holder.promise;
        };
        return holder;
    }

    const giftLedger = connection(storageName, 1, storeName);
    const taskLedger = connection(taskStorageName, 1, taskStoreName);

    // Runs one request inside a single transaction and decides any write from that same read.
    function transact(ledger, store, mode, decide) {
        return ledger.open().then((database) => new Promise((resolve, reject) => {
            const transaction = database.transaction(store, mode);
            const request = transaction.objectStore(store).get(decide.key);
            let result;
            let failure;
            transaction.oncomplete = () => resolve(result);
            transaction.onabort = () => reject(failure || transaction.error || new Error("Ledger transaction aborted"));
            request.onsuccess = () => {
                try {
                    result = decide.run(request.result, (value) => transaction.objectStore(store).put(value, decide.key), (error) => {
                        failure = error;
                        transaction.abort();
                    });
                } catch (error) {
                    failure = error;
                    transaction.abort();
                }
            };
        }));
    }

    function dailyGift(claim) {
        if (!Number.isSafeInteger(reward) || reward < 1) return Promise.reject(new Error("Invalid daily gift amount"));
        return transact(giftLedger, storeName, claim ? "readwrite" : "readonly", {
            key: "progress",
            run(stored, put, abort) {
                const today = dayNumber();
                const progress = stored === undefined ? { total: 0, days: 0, lastDay: null } : stored;
                const valid = progress && Number.isSafeInteger(progress.total) && progress.total >= 0 &&
                    Number.isSafeInteger(progress.days) && progress.days >= 0 &&
                    (progress.lastDay === null || Number.isSafeInteger(progress.lastDay));
                if (!valid) {
                    abort(new Error("Invalid daily gift ledger"));
                    return undefined;
                }
                const lastDay = progress.lastDay;
                const available = lastDay === null || today > lastDay;
                if (claim && available) {
                    const total = progress.total + reward;
                    const days = lastDay === today - 1 ? progress.days + 1 : 1;
                    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(days)) {
                        abort(new Error("Daily gift ledger reached capacity"));
                        return undefined;
                    }
                    put({ total, days, lastDay: today });
                    return { total, days, status: "received" };
                }
                return {
                    total: progress.total,
                    days: lastDay !== null && today - lastDay <= 1 ? progress.days : 0,
                    status: available ? "available" : (today === lastDay ? "claimed" : "clock")
                };
            }
        });
    }

    function emptyTask(day) {
        return { day, harvested: 0, sales: 0, tokens: 0, claimedDay: null };
    }

    function validTask(value) {
        return !!value &&
            Number.isSafeInteger(value.day) &&
            Number.isSafeInteger(value.harvested) && value.harvested >= 0 &&
            Number.isSafeInteger(value.sales) && value.sales >= 0 &&
            Number.isSafeInteger(value.tokens) && value.tokens >= 0 &&
            (value.claimedDay === null || Number.isSafeInteger(value.claimedDay));
    }

    // Observed harvest and sales are folded into the ledger in batches.
    let pendingHarvest = 0;
    let pendingSales = 0;
    let flushChain = Promise.resolve();

    function flushProgress() {
        if (pendingHarvest <= 0 && pendingSales <= 0) return flushChain;
        const harvest = pendingHarvest;
        const sales = pendingSales;
        const batchDay = dayNumber();
        pendingHarvest = 0;
        pendingSales = 0;
        flushChain = flushChain
            .then(() => transact(taskLedger, taskStoreName, "readwrite", {
                key: taskRecordKey,
                run(stored, put, abort) {
                    if (stored !== undefined && !validTask(stored)) {
                        abort(new Error("Invalid farm task ledger"));
                        return undefined;
                    }
                    const today = batchDay;
                    const record = stored === undefined ? emptyTask(today) : stored;
                    if (record.day > today || record.claimedDay > today) return null;
                    if (record.day !== today) {
                        // A new local day starts a fresh target and keeps the token total.
                        record.day = today;
                        record.harvested = 0;
                        record.sales = 0;
                    }
                    const wasReady = record.harvested >= taskHarvest && record.sales >= taskSales;
                    record.harvested = Math.min(harvestLimit, record.harvested + harvest);
                    record.sales = Math.min(saleLimit, record.sales + sales);
                    put(record);
                    return !wasReady && record.claimedDay !== today &&
                        record.harvested >= taskHarvest && record.sales >= taskSales;
                }
            }))
            .then(crossed => {
                if (crossed && batchDay === dayNumber()) announceTask('ready', batchDay);
            }, () => {
                // Do not carry an unsuccessful write into a different local day.
                if (batchDay === dayNumber()) {
                    pendingHarvest += harvest;
                    pendingSales += sales;
                }
            });
        return flushChain;
    }

    function announceTask(kind, day, delta = 0) {
        window.dispatchEvent(new CustomEvent('harvest:task-notice', {detail: {kind, day, delta}}));
    }

    // One readwrite transaction decides the claim, so concurrent claims can only grant once.
    async function claimTask() {
        sample();
        await flushProgress();
        const result = await transact(taskLedger, taskStoreName, "readwrite", {
            key: taskRecordKey,
            run(stored, put, abort) {
                if (stored !== undefined && !validTask(stored)) {
                    abort(new Error("Invalid farm task ledger"));
                    return undefined;
                }
                const today = dayNumber();
                const record = stored === undefined ? emptyTask(today) : stored;
                if (record.day > today || record.claimedDay > today) {
                    // The device clock moved back past the last day; never re-grant.
                    return { status: "clock", harvested: 0, sales: 0, tokens: record.tokens, claimedDay: record.claimedDay };
                }
                if (record.day !== today) {
                    record.day = today;
                    record.harvested = 0;
                    record.sales = 0;
                }
                if (record.claimedDay === today) {
                    return { status: "claimed", harvested: record.harvested, sales: record.sales, tokens: record.tokens, claimedDay: record.claimedDay };
                }
                if (record.harvested < taskHarvest || record.sales < taskSales) {
                    return { status: "inProgress", harvested: record.harvested, sales: record.sales, tokens: record.tokens, claimedDay: record.claimedDay };
                }
                const tokens = record.tokens + taskReward;
                if (!Number.isSafeInteger(tokens)) {
                    abort(new Error("Farm token ledger reached capacity"));
                    return undefined;
                }
                record.tokens = tokens;
                record.claimedDay = today;
                put(record);
                return { status: "granted", harvested: record.harvested, sales: record.sales, tokens, claimedDay: today };
            }
        });
        if (result.status === 'granted') announceTask('granted', result.claimedDay, taskReward);
        return result;
    }

    function taskProgress() {
        return transact(taskLedger, taskStoreName, "readonly", {
            key: taskRecordKey,
            run(stored, put, abort) {
                if (stored !== undefined && !validTask(stored)) {
                    abort(new Error("Invalid farm task ledger"));
                    return undefined;
                }
                const today = dayNumber();
                if (stored === undefined) {
                    return { status: "inProgress", harvested: 0, sales: 0, tokens: 0, claimedDay: null };
                }
                if (stored.day > today || stored.claimedDay > today) {
                    return { status: "clock", harvested: 0, sales: 0, tokens: stored.tokens, claimedDay: stored.claimedDay };
                }
                const harvested = stored.day === today ? stored.harvested : 0;
                const sales = stored.day === today ? stored.sales : 0;
                const done = harvested >= taskHarvest && sales >= taskSales;
                return {
                    status: stored.claimedDay === today ? "claimed" : (done ? "available" : "inProgress"),
                    harvested, sales, tokens: stored.tokens, claimedDay: stored.claimedDay
                };
            }
        });
    }

    // Local activity credits share the exact currency transaction and record with the farm task.
    function parseLocalRewardId(id) {
        if (typeof id !== 'string' || id.length > 55) return null;
        const [prefix, kind, rawDay, part, extra] = id.split('/');
        if (prefix !== 'harvest-local-v1' || extra !== undefined || !/^(?:0|[1-9][0-9]{0,6})$/.test(rawDay)) return null;
        if (kind === 'gift' ? part !== undefined : kind === 'supplies' ? !['3','8'].includes(part) :
            kind === 'week' ? !['NG','PK','IN'].includes(part) : true) return null;
        return {kind, period:Number(rawDay)};
    }
    function activityReceipts(record) {
        const value = record.activityReceipts;
        if (value === undefined && record.activityDay === undefined) return [];
        if (!Number.isSafeInteger(record.activityDay) || !Array.isArray(value) || value.length > 48 ||
            !value.every(id => parseLocalRewardId(id))) throw new Error('Invalid local reward receipts');
        return value;
    }
    function localRewardReceipt(id) {
        if (!parseLocalRewardId(id)) return Promise.resolve(false);
        return transact(taskLedger, taskStoreName, 'readonly', {key:taskRecordKey, run(stored, put, abort) {
            if (stored === undefined) return false;
            if (!validTask(stored)) { abort(new Error('Invalid farm task ledger')); return false; }
            return activityReceipts(stored).includes(id);
        }});
    }
    function creditLocalReward({id, amount} = {}, isStillOnline = () => true) {
        const receipt = parseLocalRewardId(id);
        if (!receipt || !Number.isSafeInteger(amount) || amount < 1 || amount > (receipt.kind === 'week' ? 3 : 1)) {
            return Promise.resolve({status:'invalid'});
        }
        return transact(taskLedger, taskStoreName, 'readwrite', {key:taskRecordKey, run(stored, put, abort) {
            const today = dayNumber();
            const week = today - ((today + 3) % 7 + 7) % 7;
            if (receipt.period !== (receipt.kind === 'week' ? week - 7 : today)) return {status:'invalid'};
            if (!isStillOnline()) return {status:'offline'};
            const record = stored === undefined ? emptyTask(today) : stored;
            if (!validTask(record)) { abort(new Error('Invalid farm task ledger')); return undefined; }
            const receipts = activityReceipts(record);
            if (today < Math.max(record.day, record.activityDay ?? 0, record.claimedDay ?? 0)) return {status:'clock'};
            if (receipts.includes(id)) return {status:'claimed',tokens:record.tokens};
            const tokens = record.tokens + amount;
            if (!Number.isSafeInteger(tokens)) { abort(new Error('Farm token ledger reached capacity')); return undefined; }
            const retained = receipts.filter(key => parseLocalRewardId(key).period >= today - 14);
            if (retained.length >= 48) { abort(new Error('Local reward receipts exceed limit')); return undefined; }
            record.tokens = tokens;
            record.activityDay = today;
            record.activityReceipts = [...retained,id];
            put(record);
            return {status:'granted',tokens};
        }});
    }

    // Native cutter counter and completed unloading, not balance or cargo guesses.
    let observedTrunk;
    let observedUnits = 0;
    let observedDay;
    function sample() {
        const trunk = window.Trunk?.instance;
        if (!trunk) return;
        const today = dayNumber();
        const units = trunk.harvestedUnits || 0;
        if (observedDay !== today) {
            pendingHarvest = pendingSales = 0;
            observedUnits = units;
        } else {
            pendingHarvest += observedTrunk === trunk ? Math.max(0, units - observedUnits) : units;
        }
        observedDay = today;
        observedUnits = units;
        observedTrunk = trunk;
        flushProgress();
    }
    window.addEventListener('harvest:delivery-settled', ({detail}) => {
        sample();
        if (Number.isSafeInteger(detail?.units) && detail.units >= loadThreshold) {
            pendingSales += 1;
            flushProgress();
        }
    });

    let adAdapter = null;
    let activeAd = null;
    let ready = false;
    const cooldownKey = "harvest-93047-fullscreen-cooldown-v1";
    let recentShows = [];

    function readShows() {
        try {
            const stored = JSON.parse(localStorage.getItem(cooldownKey) || "[]");
            if (!Array.isArray(stored)) return;
            const entries = new Map(recentShows.map(entry => [entry.receipt, entry]));
            for (const entry of stored) {
                if (typeof entry?.receipt !== "string" || !Number.isFinite(entry.at) || entry.at < 0) continue;
                if (!entries.has(entry.receipt)) entries.set(entry.receipt, entry);
            }
            recentShows = [...entries.values()].sort((a, b) => a.at-b.at).slice(-32);
        } catch (error) {
            // Keep the live session's ledger if persistence is unavailable.
        }
    }

    function recordShow(receipt) {
        readShows();
        if (recentShows.some(entry => entry.receipt === receipt)) return false;
        const at = Math.max(Date.now(), recentShows.at(-1)?.at || 0);
        recentShows = [...recentShows.slice(-31), {receipt, at}];
        try { localStorage.setItem(cooldownKey, JSON.stringify(recentShows)); }
        catch (error) { /* The verified reward still completes in this session. */ }
        return true;
    }

    function onSharedCooldown() {
        readShows();
        const last = recentShows.at(-1);
        return !!last && Date.now()-last.at < fullScreenCooldown;
    }

    // Passing null (or an invalid adapter) cancels any in-flight request and degrades to unavailable.
    function configureAds(adapter) {
        if (activeAd) activeAd.cancel();
        adAdapter = adapter && typeof adapter.request === "function" && typeof adapter.supports === "function" ? adapter : null;
        return () => { if (adAdapter === adapter) configureAds(null); };
    }

    function adAvailability(kind) {
        if (navigator.onLine === false) return "offline";
        if (!ready) return "not-ready";
        if (document.hidden) return "background";
        if (!adAdapter) return "unavailable";
        try {
            if (adAdapter.supports(kind) !== true) return "unavailable";
            return onSharedCooldown() ? "cooldown" : "available";
        } catch (error) { return "unavailable"; }
    }

    function requestAd(kind, placement, lifecycle) {
        if (!["rewarded", "interstitial"].includes(kind) || typeof placement !== "string" || !placement.trim()) {
            return Promise.resolve({ status: "invalid-argument" });
        }
        if (activeAd) return Promise.resolve({ status: "busy" });
        const availability = adAvailability(kind);
        if (availability !== "available") return Promise.resolve({ status: availability });

        return new Promise((resolve) => {
            const random = crypto.getRandomValues(new Uint32Array(4));
            const attemptId = Array.from(random, part => part.toString(16).padStart(8, "0")).join("");
            const abort = new AbortController();
            let timer;
            let shown = false;
            const finish = (status, receipt) => {
                if (activeAd !== attempt) return;
                clearTimeout(timer);
                activeAd = null;
                if (["cancelled", "timeout", "offline"].includes(status)) abort.abort();
                resolve(receipt ? { status, attemptId, receipt } : { status, attemptId });
                window.dispatchEvent(new Event("harvest-ad-settled"));
            };
            const attempt = {
                cancel: () => finish("cancelled"),
                offline: () => finish("offline")
            };
            activeAd = attempt;
            timer = setTimeout(() => finish("timeout"), adTimeout);
            try {
                adAdapter.request({
                    kind, placement, attemptId, signal: abort.signal,
                    onShown() {
                        if (activeAd !== attempt || shown) return;
                        shown = true;
                        window.dispatchEvent(new Event('harvest:local-input-paused'));
                        clearTimeout(timer);
                        timer = setTimeout(() => finish("timeout"), adPlaybackTimeout);
                        lifecycle?.onShown?.();
                    },
                    onClosed() {
                        if (activeAd === attempt && shown) lifecycle?.onClosed?.();
                    },
                    onResult(result) {
                        if (activeAd !== attempt) return;
                        const success = kind === "rewarded" ? "earned" : "shown";
                        const status = result && result.status;
                        const receipt = result && result.receipt;
                        // A result without a real show, or without a receipt, is never a success.
                        if (shown && status === success && typeof receipt === "string" && receipt.trim()) {
                            const identity = receipt.trim();
                            if (recordShow(identity)) finish(status, identity);
                            else finish("error");
                            return;
                        }
                        finish(["cancelled", "no-fill", "unavailable", "error"].includes(status) ? status : "error");
                    }
                });
            } catch (error) {
                finish("error");
            }
        });
    }

    window.addEventListener("offline", () => { if (activeAd) activeAd.offline(); });
    const saleAdKey = "harvest-93047-sale-ad-v1";
    function requestSaleAd(settledUnits, lifecycle) {
        if (!Number.isFinite(settledUnits) || settledUnits < loadThreshold) {
            return Promise.resolve({status: "ineligible-sale"});
        }
        try {
            const previous = Number(localStorage.getItem(saleAdKey));
            const firstSale = !(previous >= 1);
            if (previous !== 2) localStorage.setItem(saleAdKey, firstSale ? "1" : "2");
            if (firstSale) return Promise.resolve({status: "first-sale-protected"});
        } catch (error) {
            return Promise.resolve({status: "storage-unavailable"});
        }
        return requestAd("interstitial", "barn-sale", lifecycle);
    }

    window.HarvestG4 = Object.freeze({
        activeLocale, setHostLocale, setStandaloneLocale, useStandaloneLocale,
        // MINIMAL PATCH (localization lane reporting, operations-owned file): a real
        // in-game pick calls setStandaloneLocale, which sets manualLocale. Keying this on
        // previewLocale alone left a manual pick reported as the HOST lane, making it
        // indistinguishable from an AHA host-managed locale. Only this predicate changes.
        isStandaloneLocalePreview: () => !hostManaged && !!(previewLocale || manualLocale),
        isHostLocaleManaged: () => hostManaged, isAdActive: () => activeAd !== null,
        configureAds, adAvailability, requestAd, requestSaleAd,
        giftProgress: () => dailyGift(false),
        claimGift: () => dailyGift(true),
        taskProgress, claimTask, creditLocalReward, localRewardReceipt,
        config: Object.freeze({
            dailyReward: reward,
            taskHarvest, taskSales, taskReward, loadThreshold,
            adRequestTimeout: adTimeout, adPlaybackTimeout: adPlaybackTimeout, fullScreenCooldown,
            uiFixture, storageName, giftStore: storeName, taskStorageName, taskStore: taskStoreName
        })
    });

    const styles = `
        .harvest-g4 { color: #fff; font: 600 16px/1.45 system-ui, sans-serif; }
        .harvest-g4 *, .harvest-g4 *::before { box-sizing: border-box; }
        .harvest-g4 button, .harvest-g4 select { color: inherit; font: inherit; }
        .harvest-g4 button { cursor: pointer; }
        .harvest-g4 button:focus-visible, .harvest-g4 select:focus-visible { outline: 3px solid #ffe095; outline-offset: 3px; }
        .harvest-g4 .g4-entry { position: fixed; z-index: 20; top: max(10px, env(safe-area-inset-top)); left: max(10px, env(safe-area-inset-left)); padding: 0 11px; border: 1px solid #91c1d4; border-radius: 10px; background: #214e66; font-size: 14px; min-height: 44px; }
        .harvest-g4 .g4-task-entry { position: fixed; z-index: 20; top: calc(max(10px, env(safe-area-inset-top)) + 56px); left: max(10px, env(safe-area-inset-left)); padding: 0 11px; border: 1px solid #d4b56f; border-radius: 10px; background: #6b5320; font-size: 14px; min-height: 44px; }
        .harvest-g4 dialog { width: min(360px, calc(100% - 28px)); max-height: calc(100% - 28px); overflow: auto; padding: 18px; margin: auto; border: 1px solid #608a9b; border-radius: 15px; background: #173746; color: #fff; }
        .harvest-g4 dialog::backdrop { background: #0e243780; }
        .harvest-g4 .g4-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
        .harvest-g4 h2 { font-size: 21px; line-height: 1.35; margin: 0; }
        .harvest-g4 .g4-close { border: 1px solid #7697a1; border-radius: 8px; background: #244956; min-width: 44px; min-height: 44px; font-size: 24px; }
        .harvest-g4 p { margin: 12px 0; min-height: 23px; }
        .harvest-g4 .g4-desc { color: #cfe6ef; font-size: 15px; }
        .harvest-g4 dl { margin: 12px 0; padding: 9px 12px; border-radius: 10px; background: #102b36; }
        .harvest-g4 dl div, .harvest-g4 label { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
        .harvest-g4 dl div + div { margin-top: 5px; }
        .harvest-g4 dd { margin: 0; color: #ffe095; direction: ltr; unicode-bidi: isolate; }
        .harvest-g4 select { min-height: 44px; background: #244956; border: 1px solid #7697a1; border-radius: 8px; padding-inline: 6px; }
        .harvest-g4 .g4-claim { width: 100%; min-height: 46px; margin-top: 14px; border-radius: 9px; border: 0; background: #f9cf78; color: #302619; }
        .harvest-g4 .g4-claim:disabled { background: #3e5a61; color: #ecf4f3; cursor: default; }
    `;

    function mount() {
        if (typeof HTMLDialogElement !== "function" || typeof HTMLDialogElement.prototype.showModal !== "function") return null;
        const style = document.createElement("style");
        style.textContent = styles;
        document.head.append(style);
        const root = document.createElement("div");
        root.className = "harvest-g4";
        root.innerHTML = `
            <button type="button" class="g4-entry" aria-haspopup="dialog" aria-controls="harvest-g4-dialog"></button>            <button type="button" class="g4-task-entry" aria-haspopup="dialog" aria-controls="harvest-g4-task-dialog"></button>
            <dialog id="harvest-g4-dialog" aria-labelledby="harvest-g4-title">
                <div class="g4-heading"><h2 id="harvest-g4-title"></h2><button type="button" class="g4-close">×</button></div>
                <p role="status" aria-live="polite"></p>
                <dl>
                    <div><dt data-text="amount"></dt><dd data-number="amount"></dd></div>
                    <div><dt data-text="total"></dt><dd data-number="total"></dd></div>
                    <div><dt data-text="days"></dt><dd data-number="days"></dd></div>
                </dl>
                <label><span data-text="language"></span><select></select></label>
                <button type="button" class="g4-claim"></button>
            </dialog>
            <dialog id="harvest-g4-task-dialog" aria-labelledby="harvest-g4-task-title">
                <div class="g4-heading"><h2 id="harvest-g4-task-title"></h2><button type="button" class="g4-task-close">×</button></div>
                <p class="g4-desc"></p>
                <p class="g4-task-status" role="status" aria-live="polite"></p>
                <dl>
                    <div><dt data-task-text="taskTarget"></dt><dd data-task-number="target"></dd></div>
                    <div><dt data-task-text="taskHarvested"></dt><dd data-task-number="harvested"></dd></div>
                    <div><dt data-task-text="taskSales"></dt><dd data-task-number="sales"></dd></div>
                    <div><dt data-task-text="taskTokens"></dt><dd data-task-number="tokens"></dd></div>
                </dl>
                <button type="button" class="g4-task-claim"></button>
            </dialog>
        `;
        const giftEntry = root.querySelector(".g4-entry");
        const giftDialog = root.querySelector("#harvest-g4-dialog");
        const giftTitle = root.querySelector("#harvest-g4-title");
        const giftClose = root.querySelector(".g4-close");
        const select = root.querySelector("select");
        const giftClaim = root.querySelector(".g4-claim");
        const giftStatus = root.querySelector("#harvest-g4-dialog [role=status]");
        const taskEntry = root.querySelector(".g4-task-entry");
        const taskDialog = root.querySelector("#harvest-g4-task-dialog");
        const taskTitle = root.querySelector("#harvest-g4-task-title");
        const taskClose = root.querySelector(".g4-task-close");
        const taskDesc = root.querySelector(".g4-desc");
        const taskClaim = root.querySelector(".g4-task-claim");
        const taskStatus = root.querySelector(".g4-task-status");
        let state = { total: 0, days: 0, status: "loading" };
        let taskState = { status: "loading", harvested: 0, sales: 0, tokens: 0 };
        let pending = false;
        let taskPending = false;
        let giftPainted = "";
        let taskPainted = "";
        for (const [value, language] of Object.entries(translations)) {
            const option = new Option(language.name, value);
            option.lang = value;
            option.dir = language.direction;
            select.add(option);
        }

        function renderGift() {
            const locale = activeLocale();
            const strings = translations[locale];
            const number = new Intl.NumberFormat(locale);
            const signature = [locale, state.status, state.total, state.days, pending, hostManaged].join("|");
            if (signature === giftPainted) return;
            giftPainted = signature;
            root.lang = locale;
            root.dir = strings.direction;
            giftEntry.textContent = strings.title;
            giftTitle.textContent = strings.title;
            giftClose.setAttribute("aria-label", strings.close);
            select.value = locale;
            select.disabled = hostManaged;
            giftClaim.disabled = pending || state.status !== "available";
            giftClaim.textContent = strings.claim;
            giftStatus.textContent = strings[state.status];
            for (const item of giftDialog.querySelectorAll("[data-text]")) item.textContent = strings[item.dataset.text];
            for (const item of giftDialog.querySelectorAll("[data-number]")) {
                const value = item.dataset.number === "amount" ? reward : state[item.dataset.number];
                item.textContent = state.status === "unavailable" || state.status === "loading" ? "—" : number.format(value);
            }
        }

        function renderTask() {
            const locale = activeLocale();
            const strings = translations[locale];
            const number = new Intl.NumberFormat(locale);
            const signature = [locale, taskState.status, taskState.harvested, taskState.sales, taskState.tokens, taskPending].join("|");
            if (signature === taskPainted) return;
            taskPainted = signature;
            const unknown = ["loading", "unavailable"].includes(taskState.status);
            root.lang = locale;
            root.dir = strings.direction;
            taskEntry.textContent = strings.taskTitle;
            taskTitle.textContent = strings.taskTitle;
            taskClose.setAttribute("aria-label", strings.close);
            taskDesc.textContent = strings.taskDesc
                .replace("{harvest}", number.format(taskHarvest))
                .replace("{sales}", number.format(taskSales));
            taskClaim.disabled = taskPending || taskState.status !== "available";
            taskClaim.textContent = strings.taskClaim;
            const key = `task${taskState.status.charAt(0).toUpperCase()}${taskState.status.slice(1)}`;
            taskStatus.textContent = strings[key] || strings.taskLoading;
            for (const item of taskDialog.querySelectorAll("[data-task-text]")) item.textContent = strings[item.dataset.taskText];
            for (const item of taskDialog.querySelectorAll("[data-task-number]")) {
                const value = item.dataset.taskNumber === "target"
                    ? `${number.format(taskHarvest)} / ${number.format(taskSales)}`
                    : number.format(taskState[item.dataset.taskNumber]);
                item.textContent = unknown ? "—" : value;
            }
        }

        async function refresh(shouldClaim = false) {
            if (pending) return;
            pending = true;
            renderGift();
            try { state = await dailyGift(shouldClaim); }
            catch (error) { state = { total: 0, days: 0, status: "unavailable" }; }
            pending = false;
            giftPainted = "";
            renderGift();
        }

        async function refreshTask() {
            if (taskPending) return;
            taskPending = true;
            renderTask();
            try { taskState = await taskProgress(); }
            catch (error) { taskState = { status: "unavailable", harvested: 0, sales: 0, tokens: 0 }; }
            taskPending = false;
            taskPainted = "";
            renderTask();
        }

        async function submitTaskClaim() {
            if (taskPending) return;
            taskPending = true;
            renderTask();
            try { taskState = await claimTask(); }
            catch (error) { taskState = { status: "unavailable", harvested: 0, sales: 0, tokens: 0 }; }
            taskPending = false;
            taskPainted = "";
            renderTask();
        }

        giftEntry.addEventListener("click", () => {
            giftDialog.showModal();
            refresh();
        });
        giftClose.addEventListener("click", () => giftDialog.close());
        giftClaim.addEventListener("click", () => refresh(true));
        select.addEventListener("change", () => setStandaloneLocale(select.value));
        taskEntry.addEventListener("click", () => {
            taskDialog.showModal();
            refreshTask();
        });
        taskClose.addEventListener("click", () => taskDialog.close());
        taskClaim.addEventListener("click", () => submitTaskClaim());
        document.addEventListener("visibilitychange", () => {
            if (document.hidden) return;
            if (giftDialog.open) refresh();
            if (taskDialog.open) refreshTask();
        });
        window.addEventListener("pageshow", () => {
            if (giftDialog.open) refresh();
            if (taskDialog.open) refreshTask();
        });
        refreshLanguage = () => {
            giftPainted = "";
            taskPainted = "";
            renderGift();
            renderTask();
        };
        // When the real-art UI is loaded it owns both entries, so the fixture must not add a
        // duplicate entry or sit on top of it.
        if (window.HarvestG4Ui) {
            giftEntry.hidden = true;
            taskEntry.hidden = true;
        }
        renderGift();
        renderTask();
        document.body.append(root);
        return {
            giftOpen: () => giftDialog.open,
            taskOpen: () => taskDialog.open,
            anyOpen: () => giftDialog.open || taskDialog.open,
            refreshTask
        };
    }

    // Input isolation for the temporary panel. PlayCanvas listens on the window in the bubble
    // phase, so the guard has to run in the capture phase to actually swallow the key.
    window.addEventListener("keydown", (event) => {
        if (panels && panels.anyOpen()) event.stopPropagation();
    }, true);

    const waitStarted = performance.now();
    let panels = null;
    let syncTimer = null;

    function waitForPlayCanvas() {
        const app = window.pc?.Application?.getApplication();
        if (app && window.GameManager?.instance && window.Controls?.instance && !document.getElementById("application-splash-wrapper")) {
            ready = true;
            sample();
            if (uiFixture) panels = mount();
            // Fold in progress earned while the panel is open.
            const resume = () => {
                if (syncTimer !== null) return;
                sample();
                syncTimer = setInterval(() => {
                    sample();
                    if (panels && panels.taskOpen()) panels.refreshTask();
                }, 1500);
            };
            resume();
            window.addEventListener("pageshow", resume);
            window.addEventListener("pagehide", () => {
                clearInterval(syncTimer);
                syncTimer = null;
                sample();
            });
            return;
        }
        if (performance.now() - waitStarted < 60000) setTimeout(waitForPlayCanvas, 150);
    }

    waitForPlayCanvas();
})();
