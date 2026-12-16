// Superseded stamp. The shipped source of this module is patches/mobile.js.txt: it imports the
// built game modules by name, so it must not be parsed as a standalone module from this folder.
export const PATCH_SOURCE = "patches/mobile.js.txt";


const words = {
  en:["NEXT","RETRY","STARS","BEST","SOON","GOAL","COMPLETE"],
  de:["WEITER","NEU","STERNE","BESTE","BALD","ZIEL","FERTIG"],
  es:["SIGUE","REPETIR","ESTRELLAS","MEJOR","PRONTO","META","LISTO"],
  fr:["SUITE","REJOUER","ÉTOILES","RECORD","BIENTÔT","BUT","FINI"],
  it:["AVANTI","RIPROVA","STELLE","RECORD","PRESTO","META","FATTO"],
  pt:["PRÓXIMO","REPETIR","ESTRELAS","RECORDE","EM BREVE","META","FIM"]
};
function labels(){ return words[locale.value] || words.en }
function goal(score){ return score<.5 ? 50 : score<.8 ? 80 : score<.95 ? 95 : null }
export function progress(score){
  const w=labels(), target=goal(score);
  return Math.floor(score*100)+"%  /  "+(target ? w[5]+" "+target+"%" : "3 "+w[2]);
}
export function result(won,next,score,now){
  const w=labels();
  if(!won) return w[1]+"  /  "+w[5]+" 50%";
  if(next<0) return goal(score) ? w[1]+"  /  "+w[5]+" "+goal(score)+"%" : w[6];
  const state=gate(next,now);
  if(state==="stars") return w[2]+"  "+stars.value+" / "+requirement(next);
  if(state!=="ready") return w[4];
  return w[0]+"  /  "+translate(missions[next].name);
}

