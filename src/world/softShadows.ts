import * as THREE from 'three';

// Steady shadow edges. The built-in filter takes five samples turned by random noise at every pixel, which boils
// as things move. This one is an even 5 by 5 blur (nine samples between texels) with nothing random in it, and
// the shadows fade out towards the edge of the area they cover instead of being cut off there.

/** call once, before anything is drawn */
export function softShadows() {
  const C = THREE.ShaderChunk as Record<string, string>;
  const src = C.shadowmap_pars_fragment;
  const a = src.indexOf('vec2 texelSize = vec2( 1.0 ) / shadowMapSize;', src.indexOf('sampler2DShadow shadowMap')), end = '* 0.2;', b = src.indexOf(end, a);
  if (a < 0 || b < 0) { console.warn('softShadows: the shadow shader has changed, using the built-in filter'); return; }
  C.shadowmap_pars_fragment = src.slice(0, a) + /* glsl */ `
    vec2 texelSize = 1.0 / shadowMapSize;
    vec2 uv = shadowCoord.xy * shadowMapSize, base = floor(uv + 0.5), st = uv + 0.5 - base;
    base = (base - 0.5) * texelSize;
    vec2 w0 = 4.0 - 3.0 * st, w2 = 1.0 + 3.0 * st;
    vec2 o0 = ((3.0 - 2.0 * st) / w0 - 2.0) * texelSize, o1 = ((3.0 + st) / 7.0) * texelSize, o2 = (st / w2 + 2.0) * texelSize;
    float z = shadowCoord.z;
    shadow = (
      w0.x * w0.y * texture( shadowMap, vec3( base + o0, z ) ) + 7.0 * w0.y * texture( shadowMap, vec3( base + vec2( o1.x, o0.y ), z ) ) + w2.x * w0.y * texture( shadowMap, vec3( base + vec2( o2.x, o0.y ), z ) ) +
      w0.x * 7.0 * texture( shadowMap, vec3( base + vec2( o0.x, o1.y ), z ) ) + 49.0 * texture( shadowMap, vec3( base + o1, z ) ) + w2.x * 7.0 * texture( shadowMap, vec3( base + vec2( o2.x, o1.y ), z ) ) +
      w0.x * w2.y * texture( shadowMap, vec3( base + vec2( o0.x, o2.y ), z ) ) + 7.0 * w2.y * texture( shadowMap, vec3( base + vec2( o1.x, o2.y ), z ) ) + w2.x * w2.y * texture( shadowMap, vec3( base + o2, z ) )
    ) / 144.0;
    vec2 rim = abs( shadowCoord.xy - 0.5 );
    shadow = mix( shadow, 1.0, smoothstep( 0.43, 0.495, max( rim.x, rim.y ) ) );
  ` + src.slice(b + end.length);
}
