import {surface} from './sea-rules.js';

// Keep the compass fixed so a swipe always means the same world direction.
// Look along a usable lane, not out to sea when aim points over a railing.
export function deckFocus(u){
  const dx=Math.sin(u.aim),dz=Math.cos(u.aim);
  let lead=0;
  for(let s=.2;s<=2.81;s+=.2){
    if(!surface(u.x+dx*s,u.z+dz*s))break;
    lead=s;
  }
  const inboard=Math.max(-.8,Math.min(.8,(6-u.x)*.27));
  return [u.x+inboard+dx*lead*.52,u.z-2.05+dz*lead*.53];
}
export function trackDeck(camera,world,dt,w,h,follow,reset){
  const aspect=w/Math.max(1,h),span=Math.max(8.25,15.1*aspect);
  camera.left=-span/2;camera.right=span/2;camera.top=span/aspect/2;camera.bottom=-camera.top;
  camera.updateProjectionMatrix();
  const u=world.units[0];
  const [x,z]=deckFocus(u);
  const snap=reset||Math.hypot(u.x-follow.px,u.z-follow.pz)>4;
  follow.px=u.x;follow.pz=u.z;
  if(snap){follow.x=x;follow.z=z;}
  else{const k=1-Math.exp(-dt*7);follow.x+=(x-follow.x)*k;follow.z+=(z-follow.z)*k;}
  // Low enough to show the blue fascia/piles, still steep enough to read paint.
  camera.position.set(follow.x+1.3,13.2,follow.z+11.4);
  camera.lookAt(follow.x,0,follow.z);camera.updateMatrixWorld();
}
