import * as THREE from 'three';

/**
 * Solid: MeshStandardMaterial per structure (all share one program via customProgramCacheKey).
 * When clipping is active the material is DoubleSide and back faces of CLOSED meshes are drawn as a flat
 * darker colour (reads as a solid cut, no stencil). Open sheets keep normal shading on both sides (R10).
 */
export function makeSolid(color: THREE.Color, closed: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.0 });
  const uCap = { value: closed ? 1 : 0 };
  m.userData.uCap = uCap;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uCap = uCap;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uCap;\nvoid main() {')
      .replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\n#ifdef DOUBLE_SIDED\n if (!gl_FrontFacing && uCap > 0.5) gl_FragColor = vec4(diffuseColor.rgb * 0.55, 1.0);\n#endif',
      );
  };
  m.customProgramCacheKey = () => 'pe-solid';
  return m;
}

const GHOST_VERT = /* glsl */ `
#include <common>
#include <clipping_planes_pars_vertex>
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
}`;

const GHOST_FRAG = /* glsl */ `
#include <common>
#include <clipping_planes_pars_fragment>
uniform vec3 uColor;
uniform float uOpacity;
uniform float uPow;
uniform float uFloor;
varying vec3 vN;
varying vec3 vV;
void main() {
  #include <clipping_planes_fragment>
  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float a = uOpacity * (uFloor + (1.0 - uFloor) * pow(f, uPow));
  gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.25 * f), a);
  #include <colorspace_fragment>
}`;

/** X-ray ghost: Fresnel rim, FrontSide, no depth writes — order artefacts invisible at this opacity. */
/**
 * Ghost: Fresnel rim, FrontSide, no depth writes. `floor` = share of opacity kept face-on (1 = flat),
 * `pow` = how tight the rim is (high = silhouette only, so many stacked ghosts do not add up to a grey haze).
 */
export function makeGhost(color: THREE.Color, opacity: number, floor = 0.25, pow = 2): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color.clone() }, uOpacity: { value: opacity }, uPow: { value: pow }, uFloor: { value: floor } },
    vertexShader: GHOST_VERT,
    fragmentShader: GHOST_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    clipping: true,
  });
}

/**
 * Low-tier fallback for faded parts: flat unlit grey at low opacity (cheapest possible fragment shader).
 * An opaque grey (the original plan) hides the selected part behind its neighbours once the camera is close,
 * so the fallback stays see-through.
 */
export function makeDim(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: 0x8a8d93, transparent: true, opacity: 0.04, depthWrite: false });
}

const OUTLINE_VERT = /* glsl */ `
#include <common>
#include <clipping_planes_pars_vertex>
uniform float uWidth;
uniform vec2 uResolution;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vec4 clipPos = projectionMatrix * mvPosition;
  vec3 n = normalize(normalMatrix * normal);
  vec4 clipN = projectionMatrix * vec4(n, 0.0);
  vec2 dir = clipN.xy;
  float len = length(dir);
  if (len > 1e-5) dir /= len;
  clipPos.xy += dir * uWidth * 2.0 / uResolution * clipPos.w;
  gl_Position = clipPos;
  #include <clipping_planes_vertex>
}`;

const OUTLINE_FRAG = /* glsl */ `
#include <common>
#include <clipping_planes_pars_fragment>
uniform vec3 uColor;
void main() {
  #include <clipping_planes_fragment>
  gl_FragColor = vec4(uColor, 1.0);
  #include <colorspace_fragment>
}`;

/** Screen-space inverted hull outline: constant pixel width, one extra draw call per outlined mesh. */
export function makeOutline(widthPx: number, color: THREE.Color, resolution: THREE.Vector2): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uWidth: { value: widthPx }, uColor: { value: color.clone() }, uResolution: { value: resolution } },
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    side: THREE.BackSide,
    clipping: true,
  });
}

/** Lighten/darken an sRGB hex colour by a lightness delta (HSL). */
export function shade(hex: string, delta: number): THREE.Color {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0.05, Math.min(0.95, hsl.l + delta)));
  return c;
}

/**
 * Fade-others context for the selected part's neighbours: lit, own system colour, one fixed medium opacity,
 * depth-written so overlapping neighbours never stack into haze and fainter ghosts behind them are hidden.
 */
export function makeNear(color: THREE.Color): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7, transparent: true, opacity: 0.42, depthWrite: true });
}

/**
 * See-through pass for the selection in fade mode: drawn only where something nearer wrote depth
 * (GreaterDepth), so a neighbour in front of the target never hides it.
 */
export function makeReveal(color: THREE.Color): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: true, opacity: 0.8, depthWrite: false, depthFunc: THREE.GreaterDepth });
}
