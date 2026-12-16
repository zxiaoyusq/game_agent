import * as THREE from 'three';

// Material de colores planos con una cuadrícula sutil en coordenadas de mundo
// (1 m y 4 m). Ayuda a percibir distancias y velocidad sin usar texturas.
export function makeGridMaterial(color) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0 });

  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGridPos;\nvarying vec3 vGridNormal;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vGridPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vGridNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGridPos;\nvarying vec3 vGridNormal;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 gN = abs(normalize(vGridNormal));
        vec2 gUv = gN.y > 0.5 ? vGridPos.xz : (gN.x > gN.z ? vGridPos.zy : vGridPos.xy);
        vec2 g1 = abs(fract(gUv - 0.5) - 0.5) / fwidth(gUv);
        float l1 = 1.0 - min(min(g1.x, g1.y), 1.0);
        vec2 g4uv = gUv * 0.25;
        vec2 g4 = abs(fract(g4uv - 0.5) - 0.5) / fwidth(g4uv);
        float l4 = 1.0 - min(min(g4.x, g4.y), 1.0);
        diffuseColor.rgb *= 1.0 - 0.06 * l1 - 0.10 * l4;`,
      );
  };
  material.customProgramCacheKey = () => 'grid-material';

  return material;
}
