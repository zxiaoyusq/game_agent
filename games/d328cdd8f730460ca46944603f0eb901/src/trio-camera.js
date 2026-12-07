import {deckDepth} from './trio-map.js';
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const smooth=(n,a,b)=>{const t=clamp((n-a)/(b-a),0,1);return t*t*(3-2*t);};

// North stays up. Fit the lower centre ray to the local deck edge, reserving most
// of the frame for traversal. Do not rotate the movement or aim coordinate space.
export function trioCamera(x,z,fov){
  const height=7.6,back=4.25,[north,south]=deckDepth(x,z);
  const berthBias=1-smooth(z,1,4.5);
  const lead=1.52-2.05*berthBias;
  const half=fov*Math.PI/360,pitch=Math.atan2(height,back+lead);
  const lower=back-height/Math.tan(pitch+half);
  const bound=Math.min(1.42,north+1.08);
  const railInset=1.32+2.03*smooth(z,11.3,12.8);
  return {x:x+clamp(clamp(x,railInset,10-railInset)-x,-.82,.82)*.76,
    z:clamp(z,Math.min(bound,south-lower),south-lower+.13),height,back,lead};
}
