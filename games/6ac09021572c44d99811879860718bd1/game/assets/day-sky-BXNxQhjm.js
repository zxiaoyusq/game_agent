import{D as e,a as t,h as n}from"./renderer-BrN04bX0.js";import{t as r}from"./Geometry-DZ48z-nn.js";var i=`
vec3 sampleDaySky(vec3 ray, vec3 sunDir) {
    float y = clamp(ray.y, 0.0, 1.0);
    // Bright luminous horizon haze transitions through airy cerulean mid-sky
    // into deep cobalt zenith within normal portrait/landscape framing.
    vec3 color = mix(vec3(0.645, 0.795, 0.935), vec3(0.45, 0.695, 0.905), smoothstep(0.0, 0.22, y));
    color = mix(color, vec3(0.265, 0.542, 0.852), smoothstep(0.11, 0.44, y));

    // Gently calm the void below the horizon when looking off a map edge.
    if (ray.y < 0.0) {
        color = mix(color, vec3(0.48, 0.655, 0.835), smoothstep(0.0, -0.38, ray.y));
    }

    // Subtle directional sun scatter (Rayleigh/Mie halo), stronger near horizon.
    float sunDot = max(dot(ray, sunDir), 0.0);
    float horizonBand = exp(-abs(ray.y) * 5.0);
    float mie = pow(sunDot, 4.5) * (0.025 + 0.055 * horizonBand);
    float halo = pow(sunDot, 42.0) * 0.085;
    color += vec3(0.96, 0.89, 0.76) * mie + vec3(1.0, 0.96, 0.87) * halo;
    return color;
}
`,a=n+`
in vec2 aCorner;
out vec3 vRay;
void main() {
    vRay = transpose(mat3(viewMatrix)) * vec3(
        aCorner.x / projectionMatrix[0][0],
        aCorner.y / projectionMatrix[1][1],
        -1.0
    );
    gl_Position = vec4(aCorner, 1.0, 1.0);
}
`,o=t+i+`
in vec3 vRay;
uniform vec3 uSunDir;
out vec4 fragColor;

void main() {
    vec3 ray = normalize(vRay);
    vec3 sunDir = normalize(-uSunDir);
    vec3 color = sampleDaySky(ray, sunDir);

    // Radiant daytime sun disc + soft warm corona aligned with -uSunDir,
    // matching the moon's angular scale in night-sky.js. Clouds render in
    // the transparent pass after DaySky, so they naturally drift across it.
    float sunDot = dot(ray, sunDir);
    float corona = exp((sunDot - 1.0) * 150.0) * 0.36
                 + exp((sunDot - 1.0) * 24.0) * 0.14;
    color += vec3(1.0, 0.95, 0.82) * corona;
    float sunDisk = smoothstep(0.9978, 0.99835, sunDot);
    color = mix(color, vec3(1.0, 0.99, 0.945), sunDisk);

    // Tiny screen-space dither prevents 8-bit gradient banding in smooth sky.
    float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    color += dither / 255.0;

    fragColor = colorGrade(vec4(color, 1.0));
}
`,s=class{constructor(t){this.gfx=t,this.geometry=new r(t.gl,{aCorner:{size:2,data:new Float32Array([-1,-1,-1,1,1,-1,1,1])}}),this.program=t.makeProgram({vertex:a,fragment:o,lit:!1,fog:!1,depthWrite:!1,depthFunc:t.gl.LEQUAL,cullFace:!1,uniforms:{uSunDir:t.lightUniforms.uSunDir}}),this.mesh=new e(t.gl,{geometry:this.geometry,program:this.program,mode:t.gl.TRIANGLE_STRIP,frustumCulled:!1,renderOrder:4}),this.mesh.setParent(t.scene),t.on(`cull`,()=>{this.mesh.visible=!t.nightTheme&&!t.moonEnvironmentActive&&t.lightUniforms.uBackroomsLighting.value<.5})}dispose(){this.mesh.setParent(null),this.geometry.remove(),this.program.remove()}};export{i as n,s as t};