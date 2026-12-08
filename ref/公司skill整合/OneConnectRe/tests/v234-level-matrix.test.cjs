const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {test} = require('node:test');
const root = path.resolve(process.env.ONECONNECT_GAME_ROOT || 'analysis/v232_online_candidate/game');
const window = {}, context = vm.createContext(window); window.window=window;
for (const file of ['level-config.js','level-cycle.js','board-generator.js','gravity-generator.js','board-gravity.js']) {
  vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context);
}
function canConnect(board,a,b) {
  const h=board.length,w=board[0].length,dirs=[[-1,0],[1,0],[0,-1],[0,1]],q=[[...a,-1,0]],seen=new Set();
  for(let i=0;i<q.length;i++) for(let d=0;d<4;d++) {
    const [y,x,prev,t]=q[i],ny=y+dirs[d][0],nx=x+dirs[d][1],turns=t+(prev>=0&&prev!==d?1:0);
    if(turns>2||ny< -1||ny>h||nx< -1||nx>w)continue;
    if(ny===b[0]&&nx===b[1])return true;
    if(ny>=0&&ny<h&&nx>=0&&nx<w&&board[ny][nx])continue;
    const key=`${ny},${nx},${d},${turns}`; if(!seen.has(key)){seen.add(key);q.push([ny,nx,d,turns]);}
  } return false;
}
test('all 500 configured levels resolve; replay every generated solution legally',()=>{
  let generated=0,gravity=0,staticCount=0,pairs=0,explicit=0;
  for(let level=1;level<=500;level++){
    const entry=window.oneConnectLevelCycle.entry(level); assert.equal(entry?.level,level);
    if(!entry.sourceLevel)explicit++;
    if(!entry.generator)continue;
    const g=entry.generator,seed=Math.imul(level,2654435761)>>>0;
    let result, direction;
    if(/^gravity_(down|up|left|right)$/.test(entry.movement||'')){
      direction=entry.movement.slice(8); const b=entry.gravity,gw=(entry.boardSize||{cols:12}).cols;
      const mask=Array.from({length:b.rows},(_,r)=>Array.from({length:b.cols},(_,c)=>g.mask[b.left+c][gw-1-(b.top+r)]));
      result=window.oneConnectGravityGenerator.generate({mask,typeCount:g.typeCount,direction},seed);gravity++;
    }else{result=window.oneConnectBoardGenerator.generate(g,seed);staticCount++;}
    generated++; let board=result.board.map(r=>Array.from(r));
    for(const [a,b] of result.solution){
      assert.ok(board[a[0]][a[1]]>0 && board[a[0]][a[1]]===board[b[0]][b[1]],`level ${level}: matching non-empty pair`);
      assert.ok(canConnect(board,a,b),`level ${level}: legal route`);
      board[a[0]][a[1]]=board[b[0]][b[1]]=0;
      if(direction)board=context.oneConnectGravity.compact(board,direction);
      pairs++;
    }
    assert.ok(board.every(r=>r.every(v=>v===0)),`level ${level}: cleared`);
  }
  assert.equal(explicit,292);assert.equal(generated,497);assert.equal(gravity,24);assert.equal(staticCount,473);
  console.log(JSON.stringify({levels:500,explicit,generated,gravity,static:staticCount,pairs}));
});
