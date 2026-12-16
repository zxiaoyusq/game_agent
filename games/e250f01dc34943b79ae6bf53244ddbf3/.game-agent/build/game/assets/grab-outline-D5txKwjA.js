import{a as e}from"./renderer-BrN04bX0.js";function t(t=0){return e+`
in float vOutlineHeight;
out vec4 fragColor;
${t>0?`
uniform mat4 projectionMatrix;
flat in vec3 vOutlineLocalEye;
in vec3 vOutlineLocalPosition;

float cubeOutlineDepth() {
  // Keep the original depth wherever the ray crosses the unexpanded cube.
  // The normal depth test handles the cube's opaque and cutout texels.
  vec3 ray = vOutlineLocalPosition - vOutlineLocalEye;
  vec3 directionSign = mix(vec3(-1.0), vec3(1.0), greaterThanEqual(ray, vec3(0.0)));
  vec3 invRay = directionSign / max(abs(ray), vec3(0.000001));
  vec3 a = (-0.5 - vOutlineLocalEye) * invRay;
  vec3 b = (0.5 - vOutlineLocalEye) * invRay;
  vec3 nearT = min(a, b);
  vec3 farT = max(a, b);
  float enter = max(0.0, max(nearT.x, max(nearT.y, nearT.z)));
  float leave = min(1.0, min(farT.x, min(farT.y, farT.z)));
  if (enter <= leave) return gl_FragCoord.z;

  // Bias in view-space blocks, then project back to depth at the same pixel.
  float viewDepth = 1.0 / gl_FragCoord.w;
  float biasedDepth = max(viewDepth - float(${t}), 0.001);
  float ndcDepth = projectionMatrix[3][2] / biasedDepth - projectionMatrix[2][2];
  return clamp(ndcDepth * 0.5 + 0.5, 0.0, 1.0);
}
`:``}
void main() {
  ${t>0?`gl_FragDepth = cubeOutlineDepth();`:``}
  float height = smoothstep(0.0,1.0,vOutlineHeight);
  vec3 orange = mix(vec3(1.0,0.24,0.015),vec3(1.0,0.46,0.07),height);
  fragColor = colorGrade(vec4(orange,1.0));
}
`}export{t};