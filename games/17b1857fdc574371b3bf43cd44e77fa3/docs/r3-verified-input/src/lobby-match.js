// A one-use, tab-local handoff, not a save or a progression unlock.
const launchKey='chroma-current:lobby-launch:v1';
export const battleHref='./modes.html?source=team-brawl';

export function requestLobbyMatch(event){
  if(!event.isTrusted)return false;
  try{sessionStorage.setItem(launchKey,'team-brawl');}
  catch{return false;}
  location.assign(battleHref);
  return true;
}

export function consumeLobbyMatch(){
  if(new URLSearchParams(location.search).get('source')!=='team-brawl')return false;
  try{
    const intent=sessionStorage.getItem(launchKey);
    sessionStorage.removeItem(launchKey);
    // Retry after a graphics error stays in this document; refresh does not replay the launch.
    history.replaceState(history.state,'',location.pathname);
    return intent==='team-brawl';
  }catch{return false;}
}
