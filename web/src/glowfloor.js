/* Light on the ground.
 *
 * Two things the seabed could not do before. It could not be lit by what grows
 * on it, so a glowing plant hung over black mud; and below the twilight, out
 * of the lamps, it could not be seen at all, so a kilometre of canyon might as
 * well not have been built.
 *
 * Both are done here, in the terrain's own shader. The garden's lights are
 * read from a texture it keeps under the boat. Past that, and up every wall,
 * mats of bacteria draw a net of thin threads that a slow pulse travels along,
 * like something down there thinking. It is sparse, and dim enough that you
 * find it by turning the lamps off. */

import * as THREE from "three";

const FRAGMENT_COMMON = /* glsl */ `
  uniform sampler2D uGlowMap;
  uniform vec4 uGlowFrame;     // origin x, origin z, metres to uv, strength
  uniform float uGlowTime;
  uniform float uGlowMats;
  uniform vec3 uGlowNear;
  uniform vec3 uGlowDeep;
  varying vec3 vGlowAt;

  float glowHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float glowNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(glowHash(i), glowHash(i + vec2(1.0, 0.0)), f.x),
      mix(glowHash(i + vec2(0.0, 1.0)), glowHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  /* A net of threads: the borders between scattered cells, a hand wide close
     to and never thinner than a pixel, dimming as they get too fine to draw. */
  float glowNet(vec2 p, float width) {
    vec2 i = floor(p);
    vec2 f = p - i;
    float a = 8.0;
    float b = 8.0;
    for (int y = -1; y <= 1; y += 1) {
      for (int x = -1; x <= 1; x += 1) {
        vec2 g = vec2(float(x), float(y));
        vec2 r = g + vec2(glowHash(i + g), glowHash(i + g + 71.3)) - f;
        float d = dot(r, r);
        if (d < a) { b = a; a = d; } else if (d < b) { b = d; }
      }
    }
    float edge = sqrt(b) - sqrt(a);
    float w = fwidth(p.x) + fwidth(p.y);
    return (1.0 - smoothstep(width * 0.25, width + w, edge)) * width / (width + w * 0.8);
  }`;

const FRAGMENT_BODY = /* glsl */ `
  {
    vec2 guv = (vGlowAt.xz - uGlowFrame.xy) * uGlowFrame.z;
    vec2 rim = abs(guv - 0.5);
    float inside = 1.0 - smoothstep(0.4, 0.49, max(rim.x, rim.y));
    if (inside > 0.0) {
      // Stored as a square root. Where many plants crowd together their light
      // runs up to a ceiling instead of bleaching the ground under them.
      vec3 pool = texture2D(uGlowMap, guv).rgb;
      pool *= pool;
      pool /= 1.0 + max(pool.r, max(pool.g, pool.b)) * 1.7;
      float silt = 0.55 + 0.75 * glowNoise(vGlowAt.xz * 0.85) * (0.6 + 0.8 * glowNoise(vGlowAt.xz * 3.1));
      totalEmissiveRadiance += pool * silt * inside * uGlowFrame.w * GLOW_SHARE * (0.1 + diffuseColor.rgb * 1.5);
    }

    float down = -vGlowAt.y;
    float dark = smoothstep(150.0, 330.0, down) * uGlowMats;
    if (dark > 0.001) {
      // Walls carry their mats sideways, or a cliff would be drawn in streaks.
      vec2 at = vGlowAt.xz + vec2(vGlowAt.y * 0.83, vGlowAt.y * -0.61);
      float field = smoothstep(0.44, 0.76, glowNoise(at * 0.0105 + 3.7) * 0.68 + glowNoise(at * 0.034) * 0.32);
      if (field > 0.002) {
        vec2 bent = at + (vec2(glowNoise(at * 0.11), glowNoise(at * 0.11 + 19.0)) - 0.5) * 5.5
          + (vec2(glowNoise(at * 0.5), glowNoise(at * 0.5 + 7.0)) - 0.5) * 0.9;
        float threads = glowNet(bent * 0.115, 0.034) + glowNet(bent * 0.34 + 41.0, 0.042) * 0.4;
        // Beaded along their length, the way colonies grow.
        threads *= 0.35 + 1.1 * smoothstep(0.3, 0.75, glowNoise(at * 1.9));
        // A beat that sets out from somewhere and takes its time arriving.
        float beat = sin(uGlowTime * 0.5 - glowNoise(at * 0.016) * 23.0);
        float pulse = 0.28 + 1.5 * smoothstep(0.3, 1.0, beat);
        vec3 tint = mix(uGlowNear, uGlowDeep, smoothstep(620.0, 1150.0, down));
        // The deeper it is, the more the water between here and you takes back.
        totalEmissiveRadiance += tint * threads * field * pulse * dark * (1.0 + smoothstep(500.0, 1100.0, down) * 1.6);
      }
    }
  }`;

export function glowUniforms(garden) {
  return {
    uGlowMap: { value: garden.lightMap },
    uGlowFrame: { value: garden.lightFrame },
    uGlowTime: garden.uniforms.uGardenTime,
    uGlowMats: { value: 1.15 },
    uGlowNear: { value: new THREE.Color(0x2fd9ff) },
    uGlowDeep: { value: new THREE.Color(0xa57bff) },
  };
}

/* Patch a lit material so the garden's light falls on it. Works on a material
   the water has already adopted as well as on one it has yet to meet: every
   patch leaves the include it hangs on in place, so the order does not matter
   as long as the program cache is told the two are different shaders. `share`
   is how much of the light this surface gets: a boulder's top stands well above
   the plants that are lighting the ground around it. */
export function patchGlowFloor(material, uniforms, share = 1) {
  if (!material || material.userData.glowFloor) return material;
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  material.userData.glowFloor = true;
  material.customProgramCacheKey = () => `${key.call(material)}+glow${share}`;
  material.userData.shaderTag = `${material.userData.shaderTag || ""}+glow${share}`;
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof previous === "function") previous(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGlowAt;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 glowAt = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          glowAt = instanceMatrix * glowAt;
        #endif
        vGlowAt = (modelMatrix * glowAt).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n#define GLOW_SHARE ${share.toFixed(2)}\n${FRAGMENT_COMMON}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${FRAGMENT_BODY}`);
  };
  material.needsUpdate = true;
  return material;
}
