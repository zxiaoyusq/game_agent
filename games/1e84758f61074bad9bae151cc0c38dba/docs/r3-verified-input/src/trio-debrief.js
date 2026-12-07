import {TEAMS,TRIO_TOTAL} from './trio.js';

// Use the same slot identities as the live combat feed. Team is read from the car.
export const trioUnitName=(team,slot)=>slot===0?'You':`${TEAMS[team-1].name} ${slot%3+1}`;

export function trioDebrief(world){
  const result=world.result;
  if(world.mode!=='trio'||!result||world.tick!==world.limit)return null;
  const teams=TEAMS.map(team=>{
    const {id}=team,tiles=result.scores[id];
    const players=world.cars.flatMap((car,slot)=>car.team===id?[{
      slot,name:trioUnitName(car.team,slot),painted:world.stats[slot].painted
    }]:[]).sort((a,b)=>b.painted-a.painted||a.slot-b.slot);
    return {...team,tiles,rank:1+TEAMS.filter(t=>result.scores[t.id]>tiles).length,
      players:players.map(p=>({...p,rank:1+players.filter(q=>q.painted>p.painted).length}))};
  }).sort((a,b)=>a.rank-b.rank||a.id-b.id);
  return {id:world.id,title:result.label,winner:result.winner,
    reason:result.leaders.length>1?`Time expired · ${result.leaders.map(id=>TEAMS[id-1].name).join(' / ')} tied for first. No overtime.`:'Time expired · Most territory at the final buzzer.',
    unpainted:result.scores[0],total:TRIO_TOTAL,teams};
}

export function showTrioDebrief(dialog,data){
  const $=id=>dialog.querySelector(`#${id}`);
  const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
  dialog.dataset.round=data.id;
  dialog.dataset.winner=data.winner??'draw';
  $('debrief-title').textContent=data.title;
  $('debrief-reason').textContent=data.reason;
  $('debrief-territory').textContent=`${data.unpainted} of ${data.total} tiles unpainted`;
  $('debrief-teams').replaceChildren(...data.teams.map(team=>{
    const section=document.createElement('section');
    section.className=`debrief-team ${team.key}`;
    section.dataset.team=team.id;
    const heading=node('h2',`#${team.rank} · ${team.mark} ${team.name}`);
    const score=node('b',`${team.tiles} tiles`);score.className='debrief-score';
    heading.append(score);
    const roster=document.createElement('ol');
    for(const p of team.players){
      const row=node('li',`#${p.rank} ${p.name}`);
      row.dataset.slot=p.slot;
      row.append(node('span',`${p.painted}`));roster.append(row);
    }
    section.append(heading,roster);
    return section;
  }));
  dialog.showModal();
  $('debrief-title').focus({preventScroll:true});
}
