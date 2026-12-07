(() => {
    'use strict';
    const dayMs = 86400000;
    const regions = Object.freeze(['NG','PK','IN']);
    const tiers = Object.freeze([3,8]);
    const dailyCap = 20;
    const maxPoints = 7 * dailyCap;
    const maxMs = tiers[1] * 60000;
    const historyLength = 8;
    const receiptPrefix = 'harvest-local-v1';
    const deliveryId = id => typeof id === 'string' && /^[a-z0-9:_-]{1,100}$/i.test(id);
    const farms = ['Willow','Juniper','Golden Row','Clover','Poppy','Ridge','Prairie','Blue Shed','Sunrise','Riverbend',
        'Moss Creek','Bramble','Oak Point','Maple Yard','West Field','Cedar Lane','Fern Ridge','Amber Crop','Meadow'];

    function dayOf(ms) {
        const d = new Date(ms);
        return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / dayMs;
    }
    function weekOf(day) {
        // 1970-01-01 was Thursday. A week is keyed by its local Monday ordinal.
        return day - ((day + 3) % 7 + 7) % 7;
    }
    const between = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
    const validDay = day => between(day, 0, 3000000);
    function create(day) {
        if (!validDay(day)) throw new RangeError('Invalid activity clock');
        return {version:1, day, week:weekOf(day), unlocked:false, unlockId:null, region:null, points:0,
            countToday:0, activeMs:0, deliveries:[], history:[], closedDay:null};
    }
    function validClosedDay(closed, current) {
        if (closed === undefined || closed === null) return true;
        if (!closed || closed.day !== current.day-1 || closed.week !== weekOf(closed.day) ||
            !between(closed.count,0,dailyCap) || !(closed.region===null || regions.includes(closed.region))) return false;
        if (closed.week===current.week) return closed.ids===undefined && (closed.region===null || closed.region===current.region);
        const result=current.history?.find(entry=>entry?.week===closed.week&&entry.region===closed.region);
        return Array.isArray(closed.ids) && closed.ids.length<=maxPoints && closed.ids.every(deliveryId) &&
            new Set(closed.ids).size===closed.ids.length && closed.ids.length===(result?.points??0);
    }
    function restore(stored, day) {
        if (stored === undefined) return create(day);
        if (!stored || stored.version !== 1 || !validDay(stored.day) || stored.week !== weekOf(stored.day) ||
            !(stored.region === null || regions.includes(stored.region)) || typeof stored.unlocked !== 'boolean' ||
            (stored.unlocked ? !deliveryId(stored.unlockId) : stored.unlockId !== null) ||
            !between(stored.points,0,maxPoints) || !between(stored.countToday,0,dailyCap) ||
            !between(stored.activeMs,0,maxMs) || !Array.isArray(stored.deliveries) || stored.points !== stored.deliveries.length ||
            !stored.deliveries.every(deliveryId) || new Set(stored.deliveries).size !== stored.deliveries.length ||
            (!stored.region && stored.points !== 0) || (stored.region && !stored.unlocked) ||
            !Array.isArray(stored.history) || stored.history.length > historyLength ||
            !stored.history.every((h,i) => h && h.week === weekOf(h.week) && h.week < (i ? stored.history[i-1].week : stored.week) &&
                validDay(h.week) && regions.includes(h.region) && between(h.rank,1,farms.length+1) && between(h.points,0,maxPoints)) ||
            !validClosedDay(stored.closedDay,stored)) {
            throw new Error('Invalid local activity ledger');
        }
        return roll(stored,day);
    }
    function roll(s, day) {
        if (!validDay(day) || day < s.day) throw new RangeError('Local activity clock moved back');
        if (day === s.day) return s;
        const week = weekOf(day);
        s.closedDay = day===s.day+1 ? {day:s.day,week:s.week,region:s.region,count:s.countToday} : null;
        if (week !== s.week) {
            if (s.closedDay) s.closedDay.ids = s.deliveries;
            if (s.region) {
                const {self} = board(s,s.region,1);
                s.history = [{week:s.week,region:s.region,rank:self.rank,points:self.points},
                    ...s.history].slice(0, historyLength);
            }
            s.week = week;
            s.region = null;
            s.points = 0;
            s.deliveries = [];
        }
        s.day = day;
        s.countToday = 0;
        s.activeMs = 0;
        return s;
    }
    function join(s, region) {
        if (!s.unlocked || s.region || !regions.includes(region)) return false;
        s.region = region;
        return true;
    }
    function sale(s,{id,units} = {}) {
        if (!deliveryId(id) || !between(units,1,Number.MAX_SAFE_INTEGER)) return false;
        if (!s.unlocked) {
            s.unlocked = true;
            s.unlockId = id;
            return false;
        }
        if (!s.region || s.countToday >= dailyCap || id === s.unlockId || s.deliveries.includes(id) || s.closedDay?.ids?.includes(id)) return false;
        s.countToday++;
        s.points++;
        s.deliveries.push(id);
        return true;
    }
    function lateSale(s,{id,units},day) {
        const closed=s.closedDay;
        if (closed?.day!==day || !deliveryId(id) || !between(units,1,Number.MAX_SAFE_INTEGER)) return false;
        if (!s.unlocked) {s.unlocked=true;s.unlockId=id;return false;}
        if (!closed.region || closed.count>=dailyCap || id===s.unlockId) return false;
        const sameWeek=closed.week===s.week;
        const ids=sameWeek?s.deliveries:closed.ids;
        if (!ids || ids.length>=maxPoints || ids.includes(id)) return false;
        if(sameWeek) s.points++;
        else {
            const result=s.history.find(w=>w.week===closed.week && w.region===closed.region);
            if(!result)return false;
            result.points++;
            result.rank=board({week:closed.week,region:closed.region,points:result.points},closed.region,1).self.rank;
        }
        closed.count++;ids.push(id);
        return true;
    }
    function advance(s, ms) {
        if (!between(ms,1,maxMs) || s.activeMs >= maxMs) return false;
        s.activeMs = Math.min(s.activeMs + ms,maxMs);
        return true;
    }
    function mix(value) {
        value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
        value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
        return (value ^ (value >>> 16)) >>> 0;
    }
    function board(s, region, weekFraction) {
        if (!regions.includes(region)) return {rows:[],self:null};
        const progress = Number.isFinite(weekFraction) ? Math.min(1,Math.max(0,weekFraction)) : 0;
        const quarterDay = Math.floor(progress * 28) / 28;
        const seed = mix(s.week ^ Math.imul(regions.indexOf(region)+1,0x45d9f3b));
        const namesShift = seed % farms.length;
        const rivals = farms.map((_,index) => {
            const pattern = mix(seed ^ Math.imul(index+1,0x9e3779b9));
            const pace = [0.75,1,1.25,1.6][pattern % 4];
            const final = 14 + (pattern >>> 8) % 108;
            return {player:`bot:${s.week}:${region}:${index+1}`,name:farms[(index+namesShift)%farms.length]+' Farm',
                points:Math.floor(final * Math.pow(quarterDay,pace)),virtual:true};
        });
        if (region === s.region) rivals.push({player:'self',name:'',points:s.points,virtual:false});
        const rows = rivals.sort((a,b) => b.points-a.points || (a.player < b.player ? -1 : 1))
            .map((row,index) => ({...row,rank:index+1}));
        return {rows,self:rows.find(row=>!row.virtual) ?? null};
    }
    function entitlement(s, kind, tier) {
        if (kind === 'gift') return {id:`${receiptPrefix}/gift/${s.day}`,amount:1};
        if (kind === 'supplies' && tiers.includes(tier) && s.activeMs >= tier * 60000) {
            return {id:`${receiptPrefix}/supplies/${s.day}/${tier}`,amount:1};
        }
        if (kind === 'week') {
            const last = s.history.find(item => item.week === s.week - 7);
            if (last?.points > 0 && last.rank <= 10) return {id:`${receiptPrefix}/week/${last.week}/${last.region}`,
                amount:last.rank === 1 ? 3 : last.rank <= 3 ? 2 : 1};
        }
        return null;
    }
    window.HarvestLocalModel = Object.freeze({dayOf,weekOf,create,restore,roll,join,sale,lateSale,advance,board,entitlement,regions,tiers,maxMs});
})();
