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
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function trackDeck(camera,world,dt,w,h,follow,reset){
  const training=world.training;
  const aspect=w/Math.max(1,h);
  if(camera.isPerspectiveCamera){
    const u=world.units[0],portrait=aspect<1,calibration=aspect>=1.4;
    const hit=world.checkpoints?.hit;
    // Only the advanced lesson uses the tighter Saltglass launch. Ease back
    // to the established navigation view before the hood and signal course.
    const launch=world.advanced?(hit?clamp(1-(world.tick-hit.tick-18)/22,0,1):1):0;
    const x=clamp(u.x,4.72-launch*.52,7.28+launch*.52),z=u.z-.96+launch*.48;
    const snap=reset||Math.hypot(u.x-follow.px,u.z-follow.pz)>4;
    const k=snap?1:1-Math.exp(-dt*9);
    follow.x+=(x-follow.x)*k;follow.z+=(z-follow.z)*k;
    follow.px=u.x;follow.pz=u.z;
    // Unity +Z maps to the top of this deck (-Z). Preserve a fixed compass.
    // On tall screens, give the near deck and the target more vertical room.
    // Hold the composition through the first hit, then blend back to the dive view.
    const opening=training&&portrait&&world.stage!=='beacon'&&world.stage!=='complete'
      ? (hit?clamp(1-(world.tick-hit.tick-12)/18,0,1):1) : 0;
    const pitch=(calibration?45:49)+4.5*opening+launch*(portrait?5.5:12);
    const height=5.42-.24*opening-launch*(portrait?1.66:1.03),horizon=height/Math.tan(pitch*Math.PI/180);
    camera.aspect=aspect;
    camera.fov=portrait?2*Math.atan((7.95-.55*launch)/(12.35*aspect))*180/Math.PI:57.6+2*launch;
    camera.position.set(follow.x,height,follow.z+horizon);
    camera.lookAt(follow.x,0,follow.z);
    const lift=clamp(.075-(aspect-.46)*.6,.008,.075);
    if(!calibration){camera.setViewOffset(w,h,0,h*(-.025+opening*lift),w,h);}
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();camera.updateMatrixWorld();return;
  }
  const span=training?Math.max(7.9,11.5*aspect):Math.max(8.25,15.1*aspect);
  camera.left=-span/2;camera.right=span/2;camera.top=span/aspect/2;camera.bottom=-camera.top;
  camera.updateProjectionMatrix();
  const u=world.units[0];
  const [x,z]=training?[clamp(u.x,4.72,7.28),clamp(u.z-2.35,4.2,13.4)]:deckFocus(u);
  const snap=reset||Math.hypot(u.x-follow.px,u.z-follow.pz)>4;
  follow.px=u.x;follow.pz=u.z;
  if(snap){follow.x=x;follow.z=z;}
  else{const k=1-Math.exp(-dt*7);follow.x+=(x-follow.x)*k;follow.z+=(z-follow.z)*k;}
  // Low enough to show the blue fascia/piles, still steep enough to read paint.
  camera.position.set(follow.x+(training?.48:1.3),13.2,follow.z+11.4);
  camera.lookAt(follow.x,0,follow.z);camera.updateMatrixWorld();
}
