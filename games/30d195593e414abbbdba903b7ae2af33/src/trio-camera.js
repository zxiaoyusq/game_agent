const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const smooth=(n,a,b)=>{const t=clamp((n-a)/(b-a),0,1);return t*t*(3-2*t);};

// North stays up. Dolly out for the near rail and fit a ray just above the
// bottom of the screen to that rail. This leaves room for the turning shell,
// rather than fitting only the ground at the car's origin.
export function trioCamera(x,z,fov){
  const scale=1+.38*smooth(z,10.6,13.25);
  const height=7.6*scale,back=4.25*scale;
  const lead=(1.52-2.05*(1-smooth(z,1,4.5)))*scale;
  const half=fov*Math.PI/360,pitch=Math.atan2(height,back+lead);
  const lower=back-height/Math.tan(pitch+Math.atan(.884*Math.tan(half)));
  // Use the actual south rail as the framing anchor; stepping between side
  // notches must not change the camera target by several tiles in one tick.
  const railInset=1.32+2.03*smooth(z,11.3,12.8);
  return {x:x+clamp(clamp(x,railInset,10-railInset)-x,-.82,.82)*.76,
    z:clamp(z,1.08,14-lower),height,back,lead};
}
