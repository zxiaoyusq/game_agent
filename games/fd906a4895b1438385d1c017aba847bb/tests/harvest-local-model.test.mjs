import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';

function load() {
    const scope = {window:{}, Date};
    const file = new URL('../game/harvest-local-model.js', import.meta.url);
    let text;
    try { text = readFileSync(file,'utf8'); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (text) runInNewContext(text,scope,{filename:file.pathname});
    assert.equal(typeof scope.window.HarvestLocalModel?.create,'function','local model must exist');
    return scope.window.HarvestLocalModel;
}
const clone = x => JSON.parse(JSON.stringify(x));
const date = d => new Date(2026,11,d,12,0,0).getTime();
const delivery = n => ({id:`session-c2e57:${n}`,units:230});
const monday = M => M.dayOf(date(7));

test('local day ordinals roll Monday at midnight and reject backward restores',()=>{
    const M = load(); const d=monday(M);
    assert.equal(M.dayOf(new Date(2026,11,7,0,0,0)-1),d-1);
    assert.equal(M.weekOf(d-1),d-7);
    assert.equal(M.weekOf(d+6),d);
    assert.equal(M.weekOf(d+7),d+7);
    const current=M.create(d);
    assert.throws(()=>M.roll(current,d-1),/clock/);
    assert.throws(()=>M.restore({version:99},d),/ledger/);
    assert.equal(current.day,d);
});

test('first natural completed sale unlocks participation and only one region gets scores',()=>{
    const M=load(), s=M.create(monday(M));
    assert.equal(M.join(s,'NG'),false);
    assert.equal(M.sale(s,{id:'',units:20}),false);
    assert.equal(s.unlocked,false);
    assert.equal(M.sale(s,delivery(1)),false);
    assert.equal(s.unlocked,true);
    assert.equal(M.join(s,'ng'),false);
    assert.equal(M.join(s,'NG'),true);
    assert.equal(M.join(s,'PK'),false);
    assert.equal(M.sale(s,delivery(1)),false);
    assert.equal(M.sale(s,delivery(2)),true);
    assert.equal(M.board(s,'PK',0.25).self,null);
    assert.equal(M.board(s,'NG',0.25).self.points,1);
});

test('duplicate native settlement stays deduped across JSON reload and the daily limit is 20',()=>{
    const M=load(), d=monday(M), s=M.create(d);
    M.sale(s,delivery(0)); M.join(s,'NG');
    for(let i=1;i<=22;i++) assert.equal(M.sale(s,delivery(i)),i<=20);
    const restored=M.restore(clone(s),d+1);
    assert.equal(M.sale(restored,delivery(1)),false);
    assert.equal(M.sale(restored,delivery(23)),true);
    assert.equal(M.board(restored,'NG',0.5).self.points,21);
});

test('system rivals have deterministic identities, time progress and ranks independent of viewing or reloading',()=>{
    const M=load(), d=monday(M), s=M.create(d);
    M.sale(s,delivery(0)); M.join(s,'NG'); M.sale(s,delivery(1));
    const early=M.board(s,'NG',0.25), later=M.board(s,'NG',0.75);
    assert.deepEqual(clone(early),clone(M.board(M.restore(clone(s),d),'NG',0.25)));
    assert.equal(early.rows.filter(r=>r.virtual).length,19);
    assert.ok(early.rows.some(x=>x.virtual && later.rows.some(y=>y.player===x.player && y.points>x.points)));
    assert.ok(early.rows.every((x,i)=>x.rank===i+1));
    assert.notEqual(early.rows.find(x=>x.virtual).player,M.board(s,'PK',0.25).rows[0].player);
});

test('earned tier boundaries and daily keys derive from the actual local day',()=>{
    const M=load(), d=monday(M), s=M.create(d);
    assert.deepEqual(clone(M.entitlement(s,'gift')),{id:`harvest-local-v1/gift/${d}`,amount:1});
    assert.equal(M.advance(s,-2),false);
    assert.equal(M.advance(s,179999),true);
    assert.equal(M.entitlement(s,'supplies',3),null);
    M.advance(s,1);
    assert.deepEqual(clone(M.entitlement(s,'supplies',3)),{id:`harvest-local-v1/supplies/${d}/3`,amount:1});
    assert.equal(M.entitlement(s,'supplies',8),null);
    M.advance(s,300000);
    assert.equal(M.entitlement(s,'supplies',8).amount,1);
    assert.equal(M.entitlement(s,'supplies',5),null);
    M.roll(s,d+1);
    assert.equal(s.activeMs,0);
    assert.equal(M.entitlement(s,'supplies',3),null);
    assert.equal(M.entitlement(s,'gift').id,`harvest-local-v1/gift/${d+1}`);
});

test('week close freezes one rank, issues only the highest tier, then expires receipt eligibility',()=>{
    const M=load(), d=monday(M), s=M.create(d);
    M.sale(s,delivery(0));M.join(s,'NG');
    for(let elapsed=0;elapsed<7;elapsed++){
        M.roll(s,d+elapsed);
        for(let i=1;i<=20;i++) M.sale(s,delivery(elapsed*20+i));
    }
    assert.equal(M.board(s,'NG',1).self.rank,1);
    assert.equal(M.entitlement(s,'week'),null);
    M.roll(s,d+7);
    assert.deepEqual(clone(s.history[0]),{week:d,region:'NG',rank:1,points:140});
    assert.deepEqual(clone(M.entitlement(s,'week')),{id:`harvest-local-v1/week/${d}/NG`,amount:3});
    M.roll(s,d+20);
    assert.equal(M.entitlement(s,'week'),null);
    assert.equal(s.history[0].rank,1);
});
