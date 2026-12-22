import * as THREE from 'three';
import type { Tissue } from '../config/tissue';
import { CUT_KIND, type Inside } from '../config/insides';

/** Shared by every solid material: the tiling tissue texture and the detail switch (battery saver sets 0). */
export const surface = { uTissue: { value: null as THREE.Texture | null }, uDetail: { value: 0 } };

/** The file holds three grey panels (grain | fibres | vessels); pack them into the channels of one repeating texture. */
export async function loadTissueTexture(url: string, anisotropy: number): Promise<THREE.Texture> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const n = img.height;
  const cv = document.createElement('canvas');
  cv.width = n * 3; cv.height = n;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const src = ctx.getImageData(0, 0, n * 3, n).data;
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4;
    for (let c = 0; c < 3; c++) out[o + c] = src[(y * n * 3 + x + c * n) * 4];
    out[o + 3] = 255;
  }
  const t = new THREE.DataTexture(out, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

const SURFACE_PARS = /* glsl */ `
uniform float uCap;
uniform float uInside;
uniform vec3 uCut[ 4 ]; // own tissue, core, core2, core3
uniform vec4 uCutKind;
uniform vec3 uLining;
uniform sampler2D uTissue;
uniform float uDetail;
uniform vec2 uTile;
uniform vec4 uPaint; // mottle, fibre, vessels, relief height (m)
uniform vec3 uCrease;
uniform vec3 uWrap;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vShade;
varying vec3 vFib;
// r = grain, g = fibres, b = surface vessels; dp/df shift the lookup by one pixel for the relief
vec3 tissueAt( vec3 dp, vec3 df ) {
  vec3 t;
  if ( uPaint.y > 0.0 ) {
    vec3 f = ( vFib + df ) / vec3( uTile.xx, uTile.y );
    t = mix( texture2D( uTissue, f.yz + vec2( 0.37, 0.0 ) ).rgb, texture2D( uTissue, f.xz ).rgb, smoothstep( 0.25, 0.75, vShade.y ) );
  } else {
  vec3 p = ( vPos + dp ) / uTile.x;
  vec3 w = pow( abs( normalize( vNor ) ), vec3( 5.0 ) );
  w /= w.x + w.y + w.z;
  t = texture2D( uTissue, p.zy ).rgb * w.x + texture2D( uTissue, p.xz + 0.31 ).rgb * w.y + texture2D( uTissue, p.xy + 0.62 ).rgb * w.z;
  }
  return t;
}
// cell pattern: x = distance to the nearest seed, y = how much farther the second one is, z = random value of the cell
vec3 cells( vec3 p ) {
  vec3 b = floor( p ), f = p - b;
  float d1 = 9.0, d2 = 9.0, id = 0.0;
  for ( int i = -1; i <= 1; i ++ ) for ( int j = -1; j <= 1; j ++ ) for ( int k = -1; k <= 1; k ++ ) {
    vec3 g = vec3( float( i ), float( j ), float( k ) );
    vec3 h = fract( sin( vec3( dot( b + g, vec3( 127.1, 311.7, 74.7 ) ), dot( b + g, vec3( 269.5, 183.3, 246.1 ) ), dot( b + g, vec3( 113.5, 271.9, 124.6 ) ) ) ) * 43758.5453 );
    float d = length( g + h - f );
    if ( d < d1 ) { d2 = d1; d1 = d; id = h.x; } else if ( d < d2 ) d2 = d;
  }
  return vec3( d1, d2 - d1, id );
}
// colour of a cut face at model position p (metres); fine patterns fade out when they would be smaller than a pixel
vec3 cutColour( vec3 c, float kind, vec3 p ) {
  float px = length( fwidth( p ) );
  if ( uDetail < 0.5 || kind > 3.5 && kind < 4.5 ) return c;
  if ( kind > 1.5 && kind < 2.5 ) {
    vec3 k = cells( p / 0.0024 );
    vec3 k2 = cells( p / 0.0011 + 7.0 );
    float gap = smoothstep( 0.1, 0.34, k.y ) * ( 0.55 + 0.45 * smoothstep( 0.08, 0.3, k2.y ) );
    vec3 marrow = mix( vec3( 0.36, 0.085, 0.05 ), vec3( 0.5, 0.2, 0.11 ), k.z );
    return mix( c * 0.8, mix( c * 1.12, marrow, gap * 0.85 ), clamp( 1.5 - px / 0.0011, 0.0, 1.0 ) );
  }
  if ( kind > 0.5 && kind < 1.5 ) {
    vec3 k = cells( p / 0.0046 );
    vec3 k2 = cells( p / 0.0015 + 3.0 );
    vec3 m = c * ( 0.82 + 0.3 * k.z ) * ( 0.9 + 0.2 * k2.z );
    m = mix( mix( c, vec3( 0.8, 0.52, 0.44 ), 0.38 ), m, smoothstep( 0.02, 0.11, k.y ) * ( 0.75 + 0.25 * smoothstep( 0.02, 0.12, k2.y ) ) );
    return mix( c, m, clamp( 1.6 - px / 0.0014, 0.0, 1.0 ) );
  }
  float g = texture2D( uTissue, vec2( p.x + 0.7 * p.z, p.y + 0.7 * p.z ) / 0.03 ).r; // slanted lookup: works for every cut direction
  if ( kind > 4.5 ) {
    vec3 k = cells( p * vec3( 1.0, 0.45, 0.45 ) / 0.0012 );
    return mix( c, c * ( 0.78 + 0.4 * smoothstep( 0.0, 0.35, k.y ) ), clamp( 1.5 - px / 0.0009, 0.0, 1.0 ) );
  }
  return c * ( 1.0 + ( kind > 2.5 ? 0.35 : 0.55 ) * ( g - 0.5 ) );
}
float relief( vec3 t ) { return uPaint.y > 0.0 ? t.g : t.r * 0.6 + t.b * uPaint.z; }
`;

const WRAP_FROM = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';

/**
 * Solid: MeshStandardMaterial per structure (all share one program via customProgramCacheKey), painted by the
 * tissue shader: grain, fibres, surface vessels, baked creases, relief and soft light falloff.
 *
 * Cut faces (no stencil, no extra geometry): when clipping is active the material is DoubleSide. The first surface
 * seen behind the cut tells which tissue the cut goes through there, because every surface knows the tissue on both
 * its sides (_SHADE.y, see config/insides.ts TAG_SIDES). The pixel is then painted as a flat face lying in the cut
 * plane. Surfaces facing a hollow space are its lining and are shaded normally. Open sheets have no cut face (R10).
 */
export function makeSolid(color: THREE.Color, closed: boolean, tissue: Tissue, layered: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: tissue.roughness, metalness: 0.0 });
  const uniforms = {
    ...surface,
    uCap: { value: closed ? 1 : 0 },
    uInside: { value: layered ? 1 : 0 },
    uCut: { value: [0, 1, 2, 3].map(() => color.clone()) },
    uCutKind: { value: new THREE.Vector4() },
    uLining: { value: color.clone() },
    uTile: { value: new THREE.Vector2(...tissue.tile) },
    uPaint: { value: new THREE.Vector4(tissue.mottle, tissue.fibre, tissue.vessels, tissue.bump) },
    uCrease: { value: new THREE.Color(tissue.crease) },
    uWrap: { value: new THREE.Vector3(...tissue.wrap) },
  };
  m.userData.cut = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const lights = THREE.ShaderChunk.lights_physical_pars_fragment;
    if (!lights.includes(WRAP_FROM)) throw new Error('three.js shader changed: soft light patch no longer applies');
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute vec2 aShade;\nattribute vec3 aFib;\nvarying vec3 vPos;\nvarying vec3 vNor;\nvarying vec2 vShade;\nvarying vec3 vFib;\nvoid main() {\n vPos = position; vNor = normal; vShade = aShade; vFib = aFib;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform mat4 projectionMatrix;\n${SURFACE_PARS}`)
      .replace('#include <lights_physical_pars_fragment>', lights.replace(WRAP_FROM, /* glsl */ `
        float facing = dot( geometryNormal, directLight.direction );
        vec3 soft = pow( clamp( ( vec3( facing ) + uWrap ) / ( 1.0 + uWrap ), 0.0, 1.0 ), vec3( 1.25 ) );
        reflectedLight.directDiffuse += soft * directLight.color * diffuseBRDF * ( 1.0 - F );`))
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec3 tis = vec3( 0.5, 0.5, 0.0 );
        int tag = uInside > 0.5 ? int( vShade.y * 15.0 + 0.5 ) : 15;
        int layer = -1; // tissue the cut goes through at this pixel; -1 = an ordinary surface
        float cutKind = 0.0;
        vec3 cutNormal = vec3( 0.0 );
        #ifdef DOUBLE_SIDED
          if ( ! gl_FrontFacing ) { if ( uCap > 0.5 ) layer = tag == 4 || tag == 12 ? 1 : 0; }
          else if ( tag == 2 ) layer = 1;
          else if ( tag == 6 ) layer = 2;
          else if ( tag == 8 ) layer = 3;
        #endif
        if ( layer >= 0 ) {
          vec3 p = vPos;
          #if NUM_CLIPPING_PLANES > 0
            vec4 cp = clippingPlanes[ 0 ];
            if ( cp.w < 0.0 ) { // the viewer is on the removed side: slide the pixel along the view ray onto the cut
              p = cameraPosition + ( vPos - cameraPosition ) * clamp( cp.w / dot( cp.xyz, vViewPosition ), 0.0, 1.0 );
              cutNormal = - cp.xyz;
            }
          #endif
          cutKind = layer == 0 ? uCutKind.x : layer == 1 ? uCutKind.y : layer == 2 ? uCutKind.z : uCutKind.w;
          vec3 cc = layer == 0 ? uCut[ 0 ] : layer == 1 ? uCut[ 1 ] : layer == 2 ? uCut[ 2 ] : uCut[ 3 ];
          diffuseColor.rgb = cutColour( cc, cutKind, p );
        } else {
        bool lining = tag == 0 || tag == 4;
        if ( lining ) diffuseColor.rgb = uLining;
        if ( uDetail > 0.5 ) {
          tis = tissueAt( vec3( 0.0 ), vec3( 0.0 ) );
          vec3 c = diffuseColor.rgb;
          c *= 1.0 + uPaint.x * 2.0 * ( tis.r - 0.5 );
          c = mix( c, c * c * 0.9 + c * 0.12, uPaint.y * ( 1.0 - smoothstep( 0.1, 0.65, tis.g ) ) );
          c = mix( c, mix( c, vec3( 0.8, 0.55, 0.48 ), 0.34 ), uPaint.y * smoothstep( 0.62, 1.0, tis.g ) );
          c = mix( c, vec3( 0.42, 0.03, 0.045 ), uPaint.z * tis.b );
          diffuseColor.rgb = c;
        }
        diffuseColor.rgb = mix( diffuseColor.rgb * uCrease * 1.1, diffuseColor.rgb, smoothstep( 0.15, 0.95, vShade.x ) );
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = layer >= 0 ? ( cutKind > 3.5 && cutKind < 4.5 ? 0.22 : 0.5 ) : clamp( roughnessFactor + ( tis.r - 0.5 ) * 0.22, 0.05, 1.0 );')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        if ( layer >= 0 ) { if ( dot( cutNormal, cutNormal ) > 0.5 ) normal = cutNormal; }
        else if ( uDetail > 0.5 ) {
          float h0 = relief( tis );
          vec2 dH = vec2( relief( tissueAt( dFdx( vPos ), dFdx( vFib ) ) ) - h0, relief( tissueAt( dFdy( vPos ), dFdy( vFib ) ) ) - h0 ) * uPaint.w;
          vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition );
          vec3 r1 = cross( sy, normal ), r2 = cross( normal, sx );
          float det = dot( sx, r1 ) * faceDirection;
          normal = normalize( abs( det ) * normal - sign( det ) * ( dH.x * r1 + dH.y * r2 ) );
        }`)
      .replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\n' +
        // where two parts touch, the cut face of one must win over the skin of the other: pull it 0.15 mm nearer
        '#ifdef DOUBLE_SIDED\n float zv = - vViewPosition.z + 0.00015;\n gl_FragDepth = layer >= 0 ? 0.5 - 0.5 * ( projectionMatrix[ 2 ][ 2 ] * zv + projectionMatrix[ 3 ][ 2 ] ) / zv : gl_FragCoord.z;\n#endif',
      );
  };
  m.customProgramCacheKey = () => 'pe-solid';
  return m;
}

/** Colours of the cut faces and of the lining. The flat palettes keep their system colour, in lighter and darker steps. */
export function paintInside(m: THREE.MeshStandardMaterial, base: THREE.Color, look: Inside, natural: boolean) {
  const u = m.userData.cut as { uCut: { value: THREE.Color[] }; uCutKind: { value: THREE.Vector4 }; uLining: { value: THREE.Color } };
  const white = new THREE.Color(1, 1, 1);
  const flat = [base.clone().multiplyScalar(0.62), base.clone().lerp(white, 0.45), base.clone().lerp(white, 0.75), base.clone().multiplyScalar(0.35)];
  const faces = [look.main, look.core, look.core2, look.core3];
  faces.forEach((f, i) => {
    if (natural && f) u.uCut.value[i].set(f[0]);
    else u.uCut.value[i].copy(flat[i]);
    u.uCutKind.value.setComponent(i, f ? CUT_KIND[f[1]] : 0);
  });
  if (natural && look.cavity) u.uLining.value.set(look.cavity);
  else u.uLining.value.copy(base).lerp(white, 0.3);
}

/** Studio light for reflections: soft panels all round, so every viewing side has a highlight. No download. */
export function studioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ color: 0x8d8782, side: THREE.BackSide })));
  const panel = (x: number, y: number, z: number, w: number, h: number, power: number, color: number) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    p.position.set(x, y, z);
    p.lookAt(0, 0, 0);
    s.add(p);
  };
  for (const side of [1, -1]) {
    panel(-22 * side, 20, 22 * side, 24, 24, 4.5, 0xfff4e8);
    panel(26 * side, 4, 18 * side, 12, 32, 2.0, 0xeaf1ff);
  }
  panel(0, 36, 0, 30, 30, 2.2, 0xffffff);
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(s, 0.01).texture;
  pm.dispose();
  return t;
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

/** Writes depth only. Drawn just before a see-through part so its own overlapping walls do not blend twice. */
export function makeDepthOnly(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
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
