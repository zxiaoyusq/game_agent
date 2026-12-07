export const legacyKey='chroma-current:sea-training:v1';
export const trainingKey='chroma-current:sea-training:v2';

export function trainingRecord(storage){
  try{
    const r=JSON.parse(storage.getItem(trainingKey));
    if(r?.version===2&&r.reward==='Tide Service Pin'&&r.hits===4&&r.defeats===1&&r.nodes===3)return r;
  }catch{/* Fall back to v1 when v2 is absent, corrupted or unreadable. */}
  return null;
}
export function trainingCleared(storage){
  if(trainingRecord(storage))return true;
  try{return storage.getItem(legacyKey)==='complete';}catch{return false;}
}
export function bankTraining(storage,world){
  const a=world.advanced;
  if(world.stage!=='complete'||!world.checkpoints.finish||!a?.reward||!a.crossed||a.defeats!==1||a.hits!==4||!a.stations.every(s=>s.charge===s.capacity))return false;
  try{
    if(!trainingRecord(storage))storage.setItem(trainingKey,JSON.stringify({version:2,reward:a.reward,hits:a.hits,defeats:a.defeats,nodes:a.stations.length}));
    return true;
  }catch{return false;}
}
