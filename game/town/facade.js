// How walls look: logs, boards, shingles, plaster and stone with their relief, windows with somebody's room behind them, painted houses, garages, barns and site huts.
import { rects } from '../art-rects.js';

/** What a building is. The survey only tells churches and open roofs apart from the rest; the others are told by their size and shape (see survey.js). */
export const HOUSE = 0, BARN = 1, SHED = 2, CABIN = 3, CHURCH = 4, HALL = 5, SILO = 6, OPEN = 8, FRONT = 16; // FRONT marks the wall with the shop window, the barn door or the garages

const f = (n) => n.toFixed(6), rect = (name) => { const r = rects[name]; return `vec4( ${f(r.u0)}, ${f(r.v0)}, ${f(r.u1)}, ${f(r.v1)} )`; };
const ROOMS = Array.from({ length: 12 }, (_, i) => rect(`window_${i + 1}`));

export const COMMON = /* glsl */ `
float h11( float n ) { return fract( sin( n ) * 43758.5453 ); }
float band( float x, float lo, float hi, float w ) { return smoothstep( lo - w, lo + w, x ) - smoothstep( hi - w, hi + w, x ); }
vec3 timberTone( float h ) { return h < 0.4 ? mix( vec3( 0.085, 0.045, 0.024 ), vec3( 0.14, 0.075, 0.038 ), h * 2.5 ) : h < 0.8 ? mix( vec3( 0.155, 0.075, 0.03 ), vec3( 0.215, 0.115, 0.05 ), h * 2.5 - 1.0 ) : vec3( 0.17, 0.145, 0.12 ); }
`;

// Rects are picked by a chain of comparisons: arrays with a changing index are slow or missing on some drivers.
export const WALL_PARS = /* glsl */ `
uniform sampler2D uArt0;
vec4 picture( vec4 r, vec2 p, vec2 dx, vec2 dy ) { vec2 s = r.zw - r.xy; return textureGrad( uArt0, r.xy + clamp( p, 0.0, 1.0 ) * s, dx * s, dy * s ); }
vec4 roomRect( float k ) { return ${ROOMS.slice(0, -1).map((r, i) => `k < ${i + 1}.0 ? ${r} : `).join('')}${ROOMS.at(-1)}; }
`;

// vInfo: distance along the wall, height above the building's datum, look + seed, wall length. vTop: wall-top height at the start, peak and end, and where the peak is. vGnd: ground at both ends, building height, where the door is (below 0: none).
// bTilt leans the normal along the wall and upwards: the relief of logs, boards, shingles and stones, close by only.
export const WALL_FRAG = /* glsl */ `
{
  float u = vInfo.x, v = vInfo.y, W = max( vInfo.w, 0.1 ), look = floor( vInfo.z + 1e-4 ), seed = floor( fract( vInfo.z + 1e-4 ) * 4096.0 + 0.5 ) / 4096.0, hgt = vGnd.z;
  bool front = look > 15.5; if ( front ) look -= 16.0;
  bool church = look == 4.0, open = look > 7.5, barn = look == 1.0 || open, shed = look == 2.0, cabin = look == 3.0, hall = look == 5.0, silo = look == 6.0, house = look < 0.5;
  float h1 = fract( seed * 17.31 ), h2 = fract( seed * 53.7 ), h3 = fract( seed * 91.3 );
  vec2 fw = max( vec2( fwidth( u ), fwidth( v ) ), vec2( 0.002 ) ); float top = wallTop( u, W ), ground = mix( vGnd.x, vGnd.y, clamp( u / W, 0.0, 1.0 ) ), stand = v - ground;
  vec4 nz = texture2D( uNoise, vec2( u, v ) * 0.7 / 256.0 + seed ); bRough = 0.88; bMetal = 0.0; bEmit = vec3( 0.0 ); bTilt = vec2( 0.0 );
  float wall = floor( vTop.x * 10.0 + 0.5 ) + floor( W * 20.0 + 0.5 ) * 0.37; // rounded, because interpolated values wobble in the last digits and would make the hashes flicker
  float corner = min( u, W - u ), soft = 0.55 + 0.45 * smoothstep( 0.0, 3.5, top - v );
  bool hotel = house && hgt > 13.0, allTimber = h3 > 0.62 && !hotel, allPlaster = hotel ? h1 < 0.75 : h3 < 0.16, painted = house && !allTimber && !hotel && fract( seed * 131.7 ) < 0.3;
  // barns: logs or upright boards. Houses: logs, boards laid flat, or shingles on the upper floors
  float skin = barn ? ( h2 < 0.5 ? 0.0 : 1.0 ) : shed || hall || silo ? 1.0 : house && !hotel && fract( seed * 211.3 ) < 0.26 ? 2.0 : 0.0;

  vec3 timber; vec2 lean = vec2( 0.0 ); float tone = barn || shed ? 0.72 + 0.28 * h1 : h1;
  if ( skin < 0.5 ) { // logs: planks with their own tone, grooves, crossed ends at the corners
    float pv = v / 0.18, plank = floor( pv ), fineF = 1.0 - smoothstep( 0.25, 0.8, fw.y / 0.18 ), gx = fract( pv ), grain = texture2D( uNoise, vec2( u * 1.7 + plank * 7.3, v * 26.0 ) / 256.0 ).r;
    timber = timberTone( tone ) * mix( 1.0, ( 0.78 + 0.44 * h11( plank * 3.7 + seed * 50.0 ) ) * ( 0.72 + 0.56 * grain ), fineF );
    timber *= 1.0 - 0.62 * fineF * ( 1.0 - smoothstep( 0.03, 0.03 + fw.y / 0.18 + 0.05, min( gx, 1.0 - gx ) ) );
    timber *= 1.0 - fineF * step( corner, 0.24 ) * ( 0.25 + 0.45 * step( 0.5, fract( plank * 0.5 ) ) );
    float r = gx - 0.5; lean.y = r * ( 0.35 + 2.6 * r * r ) * fineF * 1.3;
  } else if ( skin < 1.5 ) { // upright boards with cover strips
    float pu = u / 0.2, board = floor( pu ), fineF = 1.0 - smoothstep( 0.25, 0.8, fw.x / 0.2 ), gx = fract( pu ), grain = texture2D( uNoise, vec2( u * 26.0, v * 1.7 + board * 7.3 ) / 256.0 ).r, e = min( gx, 1.0 - gx );
    timber = timberTone( tone ) * mix( 1.0, ( 0.72 + 0.5 * h11( board * 3.7 + seed * 50.0 ) ) * ( 0.70 + 0.6 * grain ), fineF );
    timber *= 1.0 - fineF * 0.6 * band( e, 0.13, 0.19, fw.x / 0.2 ); lean.x = -sign( gx - 0.5 ) * band( e, 0.10, 0.20, 0.03 ) * 0.55 * fineF;
  } else { // small round-ended shingles, silver on the weather side
    float row = v / 0.13, r = floor( row ), col = u / 0.085 + 0.5 * mod( r, 2.0 ), fineF = 1.0 - smoothstep( 0.25, 0.8, fw.x / 0.085 ), rowF = 1.0 - smoothstep( 0.25, 0.8, fw.y / 0.13 ); vec2 q = vec2( fract( col ) - 0.5, fract( row ) );
    float id = h11( dot( vec2( floor( col ), r ), vec2( 12.99, 78.23 ) ) ), edge = q.y - 0.34 * ( 1.0 - sqrt( max( 0.0, 1.0 - 4.0 * q.x * q.x ) ) );
    timber = mix( timberTone( tone ), vec3( 0.20, 0.165, 0.13 ), 0.25 + 0.3 * h2 ) * mix( 1.0, 0.68 + 0.64 * id, fineF ) * ( 1.0 - 0.6 * mix( 0.25 * rowF, 1.0 - smoothstep( 0.0, 0.16, edge ), fineF ) );
    lean = vec2( ( id - 0.5 ) * 0.25 * fineF, -0.16 * rowF );
  }
  timber = mix( timber, vec3( dot( timber, vec3( 0.45 ) ) ) * 1.25, ( 0.15 + 0.5 * h2 ) * smoothstep( 3.5, 0.0, stand ) * ( 0.5 + nz.b ) ); // silvered by weather towards the bottom

  vec3 plaster = h2 < 0.45 ? vec3( 0.54, 0.515, 0.46 ) : h2 < 0.7 ? vec3( 0.52, 0.43, 0.29 ) : h2 < 0.85 ? vec3( 0.43, 0.415, 0.385 ) : vec3( 0.50, 0.37, 0.28 ); if ( hotel ) plaster = h2 < 0.3 ? vec3( 0.52, 0.49, 0.43 ) : h2 < 0.5 ? vec3( 0.50, 0.40, 0.24 ) : h2 < 0.7 ? vec3( 0.46, 0.29, 0.22 ) : h2 < 0.85 ? vec3( 0.36, 0.40, 0.36 ) : vec3( 0.55, 0.52, 0.47 ); if ( painted ) plaster = mix( vec3( 0.56, 0.53, 0.45 ), vec3( 0.55, 0.48, 0.34 ), h1 );
  float rough = texture2D( uFbm, vec2( u, v ) * 0.045 + seed ).r; plaster *= 0.86 + 0.14 * nz.r + 0.10 * nz.g + 0.10 * rough; plaster *= 1.0 - 0.35 * smoothstep( 1.1, 0.0, stand - nz.b * 0.6 );
  plaster *= 1.0 - 0.13 * smoothstep( 0.62, 0.9, texture2D( uFbm, vec2( u * 0.11, v * 0.012 ) + seed * 3.0 ).r ); // rain has run down here and there
  float split = allTimber ? -9.0 : allPlaster ? 99.0 : hotel ? STOREY * 3.0 : STOREY, wood = smoothstep( -fw.y, fw.y, v - split ); // plaster below, timber above
  vec3 col; if ( barn ) { col = timber; wood = 1.0; } else if ( church ) { col = vec3( 0.58, 0.565, 0.53 ) * ( 0.9 + 0.2 * nz.r ); wood = 0.0; }
  else if ( shed || hall ) { wood = shed ? step( 0.45, h1 ) : smoothstep( -fw.y, fw.y, v - 1.1 - floor( h2 * 2.0 ) * 1.6 ); col = mix( mix( vec3( 0.37, 0.36, 0.34 ), plaster, step( 0.5, h2 ) ) * ( 1.0 - 0.12 * step( fract( v / 1.25 ), 0.02 + fw.y ) ), timber, wood ); }
  else if ( cabin ) { // a holiday caravan that has stayed for good: ribbed sheet with a stripe, on a dark skirt
    vec3 paint = h1 < 0.5 ? vec3( 0.60, 0.585, 0.53 ) : h1 < 0.75 ? vec3( 0.46, 0.50, 0.44 ) : vec3( 0.56, 0.49, 0.36 ), stripe = h2 < 0.35 ? vec3( 0.30, 0.09, 0.05 ) : h2 < 0.7 ? vec3( 0.07, 0.15, 0.22 ) : vec3( 0.10, 0.18, 0.09 ); float rib = fract( v / 0.11 ), ribF = 1.0 - smoothstep( 0.25, 0.8, fw.y / 0.11 );
    col = mix( paint, stripe, band( stand, 0.78, 0.94, fw.y ) ) * ( 1.0 - 0.16 * ribF * smoothstep( 0.75, 1.0, rib ) ); bRough = 0.5; wood = 0.0; lean = vec2( 0.0 ); bTilt.y = ( rib - 0.5 ) * 0.22 * ribF;
    col = mix( vec3( 0.075, 0.07, 0.065 ), col, smoothstep( -fw.y, fw.y, stand - 0.42 ) );
  } else if ( silo ) { // a tower for silage, seen from the ground up: cast concrete in rings, or upright staves, held by steel hoops
    float ring = fract( v / 0.62 ), hoop = band( ring, 0.42, 0.50, fw.y / 0.62 ), far = 1.0 - smoothstep( 0.3, 0.9, fw.y / 0.62 ), stain = texture2D( uFbm, vec2( u * 0.35 + seed * 7.0 + vWNrm.x, v * 0.03 ) ).r; wood = h1 < 0.4 ? 1.0 : 0.0;
    col = wood > 0.5 ? mix( vec3( 0.20, 0.155, 0.11 ), vec3( 0.26, 0.235, 0.20 ), h2 ) * ( 0.55 + 0.75 * dot( timber, vec3( 0.33 ) ) / 0.12 * 0.5 ) : mix( vec3( 0.36, 0.355, 0.335 ), vec3( 0.42, 0.40, 0.355 ), h2 ) * ( 0.80 + 0.25 * nz.r );
    col *= 1.0 - 0.34 * smoothstep( 0.45, 0.8, stain ) * smoothstep( 0.0, 6.0, v ) - 0.3 * smoothstep( 1.2, 0.0, stand - nz.b * 0.7 );
    col *= 1.0 - 0.25 * far * band( ring, 0.36, 0.42, fw.y / 0.62 ); col = mix( col, vec3( 0.20, 0.205, 0.20 ), hoop * far * 0.85 ); bRough = mix( 0.9, 0.5, hoop * far ); lean *= wood;
  } else col = mix( plaster, timber, wood );
  bTilt += lean * wood;
  if ( house && !allPlaster ) col = mix( col, timberTone( h1 ) * 0.5, band( v, split - 0.14, split + 0.14, fw.y ) );
  if ( hotel && allPlaster ) { // a grand front: cut stone below, a moulding above it and under the roof
    vec2 q = vec2( u / 1.1 + 0.5 * mod( floor( v / 0.46 ), 2.0 ), v / 0.46 ), j = min( fract( q ), 1.0 - fract( q ) ) * vec2( 1.1, 0.46 ); float base = 1.0 - smoothstep( STOREY - 0.1 - fw.y, STOREY - 0.1 + fw.y, v );
    col = mix( col, col * 0.84 * ( 1.0 - 0.4 * ( 1.0 - smoothstep( 0.015, 0.03 + fw.y, min( j.x, j.y ) ) ) ), base ); float moulding = band( v, STOREY - 0.12, STOREY + 0.14, fw.y ) + band( v, hgt - 1.1 - fract( hgt ), hgt - 0.86 - fract( hgt ), fw.y );
    col = mix( col, vec3( 0.60, 0.585, 0.54 ), min( moulding, 1.0 ) ); col *= 1.0 - 0.3 * band( v, STOREY - 0.34, STOREY - 0.12, fw.y + 0.06 ); col = mix( col, vec3( 0.60, 0.585, 0.54 ), step( corner, 0.42 ) * step( 6.0, W ) * ( 0.55 + 0.45 * step( 0.5, fract( v / 0.92 ) ) ) * 0.8 );
  }

  // --- rubble-stone footing, level on top, following the slope below
  float foot = barn ? 0.25 + 0.5 * step( 0.6, h3 ) : shed ? 0.18 : hall ? 0.3 : 0.42 + 0.25 * h1; vec2 sc = vec2( u / 0.55, v / 0.30 ); sc.x += 0.5 * mod( floor( sc.y ), 2.0 ) + nz.g * 0.3; vec2 sf = min( fract( sc ), 1.0 - fract( sc ) ); float stoneF = 1.0 - smoothstep( 0.2, 0.7, fw.y / 0.3 );
  vec3 stone = mix( vec3( 0.24, 0.23, 0.215 ), vec3( 0.36, 0.345, 0.32 ), h11( dot( floor( sc ), vec2( 12.99, 78.2 ) ) ) * stoneF + 0.5 * ( 1.0 - stoneF ) ) * ( 0.75 + 0.5 * nz.b ) * ( 1.0 - 0.45 * stoneF * ( 1.0 - smoothstep( 0.03, 0.16, min( sf.x * 1.8, sf.y ) ) ) );
  if ( !open && !cabin && !silo ) { float s = 1.0 - smoothstep( -fw.y, fw.y, v - foot ); vec2 r = fract( sc ) - 0.5; col = mix( col, stone, s ); bTilt = mix( bTilt, ( r * abs( r ) * 1.6 + ( nz.rg - 0.5 ) * 0.25 ) * stoneF, s ); }

  // --- a garage, a barn door or the gate of a hall in the wall that faces the road
  if ( front && !house && !church && W > 1.7 ) {
    float wide = shed ? 2.55 : hall ? 3.6 : min( 2.4, W - 0.8 ), high = shed ? 2.1 : hall ? min( 3.4, top - 0.6 ) : 2.15, pitch = shed || hall ? wide + 0.45 : W, n = shed || hall ? max( 1.0, floor( ( W - 0.3 ) / pitch ) ) : 1.0; if ( W < wide + 0.3 ) { wide = W - 0.4; pitch = W; n = 1.0; } n = min( n, hall ? 5.0 : 9.0 );
    float x = u - W * 0.5 + n * pitch * 0.5, c = clamp( floor( x / pitch ), 0.0, n - 1.0 ), du = x - ( c + 0.5 ) * pitch, id = h11( c * 7.1 + seed * 91.0 ); high = min( high, top - 0.25 );
    float hole = band( du, -wide * 0.5, wide * 0.5, fw.x ) * band( stand, -0.4, high, fw.y ), frame = band( du, -wide * 0.5 - 0.1, wide * 0.5 + 0.1, fw.x ) * band( stand, -0.4, high + 0.1, fw.y );
    vec3 leaf = shed && h1 < 0.7 ? ( id < 0.4 ? vec3( 0.47, 0.46, 0.43 ) : id < 0.7 ? vec3( 0.17, 0.09, 0.05 ) : vec3( 0.10, 0.15, 0.12 ) ) : timberTone( tone ) * vec3( 1.25, 1.15, 1.05 );
    float slab = shed ? stand / ( high / 4.0 ) : du / 0.17, sw = ( shed ? fw.y * 4.0 / max( high, 0.5 ) : fw.x / 0.17 ), joint = 1.0 - smoothstep( 0.04, 0.05 + sw, min( fract( slab ), 1.0 - fract( slab ) ) ), sharp = 1.0 - smoothstep( 0.25, 0.8, sw );
    leaf *= 1.0 - 0.45 * joint * sharp; if ( !shed ) { float brace = abs( abs( du ) * high / max( wide, 0.1 ) * 1.7 - fract( stand / high * 0.999 ) * high * 0.8 ); leaf *= 1.0 + 0.3 * sharp * max( band( stand, 0.3, 0.46, fw.y ), max( band( stand, high - 0.42, high - 0.26, fw.y ), 1.0 - smoothstep( 0.05, 0.08, brace ) ) ); leaf *= 1.0 - 0.7 * ( 1.0 - smoothstep( 0.012, 0.015 + fw.x, abs( du ) ) ); }
    else leaf = mix( leaf, vec3( 0.03 ), band( abs( du ), 0.0, 0.07, fw.x ) * band( stand, 0.72, 0.76, fw.y ) );
    leaf *= mix( 0.45, 1.0, smoothstep( 0.0, 0.3, high - stand ) ) * ( 0.8 + 0.3 * nz.r ); vec3 post = shed && h1 < 0.7 ? vec3( 0.52, 0.505, 0.47 ) : timberTone( tone ) * 0.7;
    col = mix( col, mix( post, leaf, hole ), frame ); bTilt *= 1.0 - frame; bRough = mix( bRough, shed ? 0.6 : 0.85, hole );
  }

  // --- painted houses: a frieze between the floors, corner stones
  if ( painted ) {
    vec2 p = vec2( fract( u / 3.2 ), ( v - STOREY - 0.02 ) / 0.4 ), dx = vec2( dFdx( u ) / 3.2, dFdx( v ) / 0.4 ), dy = vec2( dFdy( u ) / 3.2, dFdy( v ) / 0.4 );
    if ( allPlaster && v < top - 0.6 && p.y > 0.0 && p.y < 1.0 ) { vec4 t = picture( ${rect('paint_frieze')}, p, dx, dy ); col = mix( col, t.rgb * 0.82, t.a * 0.9 ); }
    p = vec2( corner / 0.5, fract( ( v - foot ) / 1.5 ) ); dx = vec2( dFdx( corner ) / 0.5, dFdx( v ) / 1.5 ); dy = vec2( dFdy( corner ) / 0.5, dFdy( v ) / 1.5 ); if ( p.x < 1.0 && v > foot && v < min( split - 0.2, top - 0.3 ) && W > 4.0 ) { vec4 t = picture( ${rect('paint_quoin')}, p, dx, dy ); col = mix( col, t.rgb * 0.85, t.a * 0.85 ); }
  } else if ( hotel && h1 < 0.5 && allPlaster && W > 6.0 && v > ground && v < top - 0.3 ) { // the old hotels without shutters have mouldings: a course over the ground floor and one two floors up, and strips down the corners
    float c1 = v - STOREY - 0.02, c2 = v - STOREY * 3.0 - 0.02, wy = fw.y * 0.8, course = max( band( c1, 0.0, 0.26, wy ), band( c2, 0.0, 0.26, wy ) ), strip = band( corner, 0.0, 0.42, fw.x * 0.8 );
    col = mix( col, vec3( 0.60, 0.585, 0.54 ) * ( 0.92 + 0.1 * nz.r ), max( course, strip * 0.9 ) ); col *= 1.0 - 0.34 * max( band( c1, -0.14, 0.0, wy + 0.03 ), band( c2, -0.14, 0.0, wy + 0.03 ) ) * ( 1.0 - course );
  }

  // --- windows, laid out to fit each wall and each gable
  if ( ( house || church || cabin || hall && !front ) && W > ( cabin ? 1.6 : 2.4 ) && v > 0.0 ) {
    float st = church ? 6.0 : hall ? 4.2 : cabin ? 9.0 : STOREY, sIdx = floor( v / st ), sv = v - sIdx * st, room = W - ( cabin ? 0.4 : 1.0 ), n = max( 1.0, floor( room / ( church ? 3.4 : hotel ? 2.5 : hall ? 3.0 : cabin ? 2.2 : 2.7 ) + 0.002 ) ), sp = room / n;
    float cell = clamp( floor( ( u - ( W - room ) * 0.5 ) / sp ), 0.0, n - 1.0 ), mid = ( W - room ) * 0.5 + ( cell + 0.5 ) * sp, du = u - mid, id = dot( vec3( cell, sIdx, wall ), vec3( 12.9898, 78.233, 0.371 ) ) + seed * 37.7;
    float r1 = h11( id ), r2 = h11( id + 1.7 ); bool shop = front && house && sIdx < 0.5; float hw = church ? 0.5 : cabin ? 0.55 : hall ? min( 1.1, sp * 0.5 - 0.25 ) : min( mix( 0.46, 0.68, h2 ), sp * 0.5 - 0.62 ), wb = church ? 1.3 : hall ? 2.35 : cabin ? 1.1 + ground : 0.92, wt = church ? 4.2 : hall ? 3.1 : cabin ? 1.86 + ground : 2.14;
    float topHere = min( wallTop( mid - hw - 0.3, W ), wallTop( mid + hw + 0.3, W ) ), gHere = mix( vGnd.x, vGnd.y, mid / W );
    bool door = sIdx < 0.5 && vGnd.w > 0.0 && abs( vGnd.w - mid ) < 0.6; if ( door ) { wb = cabin ? gHere + 0.35 : gHere; wt = cabin ? gHere + 2.0 : gHere + 2.12; hw = cabin ? 0.4 : 0.52; }
    if ( shop ) { wb = door ? 0.0 : 0.46; wt = 2.26; hw = door ? 0.62 : sp * 0.5 - 0.16; if ( W > 5.0 ) r1 = max( r1, 0.2 ); }
    if ( hw > 0.2 && r1 > 0.12 && sIdx * st + wt + ( cabin ? 0.1 : 0.28 ) < topHere && ( door || shop || sIdx * st + wb - 0.15 > gHere ) ) {
      vec3 N = vWNrm, T = vec3( -N.z, 0.0, N.x ), V = vWPos - cameraPosition; V /= max( length( V ), 1e-3 ); float vn = max( -dot( V, N ), 0.12 ); vec2 slide = vec2( dot( V, T ), V.y ) / vn;
      float farK = smoothstep( 0.22, 0.8, max( fw.x, fw.y ) ), wx = fw.x * 0.8, wy = fw.y * 0.8;
      if ( church ) wt -= ( 1.0 - sqrt( max( 0.0, 1.0 - min( 1.0, du * du / ( hw * hw ) ) ) ) ) * hw; // round heads
      vec2 pin = vec2( du, sv ), dx = vec2( dFdx( u ), dFdx( v ) ), dy = vec2( dFdy( u ), dFdy( v ) );
      if ( painted && !door && !shop && v < split - 0.4 ) { // scrollwork over the window and ribbons down its sides
        vec2 q = vec2( du / ( hw * 2.0 + 0.5 ) + 0.5, ( sv - wt - 0.05 ) / ( ( hw * 2.0 + 0.5 ) * 0.42 ) ), k = 1.0 / vec2( hw * 2.0 + 0.5, ( hw * 2.0 + 0.5 ) * 0.42 ); if ( q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 ) { vec4 t = picture( ${rect('paint_window_crown')}, q, dx * k, dy * k ); col = mix( col, t.rgb * 0.84, t.a * 0.92 ); }
        float side = ( abs( du ) - hw - 0.05 ) / 0.17; q = vec2( side, ( sv - wb ) / ( wt - wb ) ); if ( side > 0.0 && side < 1.0 && q.y > 0.0 && q.y < 1.0 ) { vec2 m = vec2( 1.0 / 0.17, 1.0 / ( wt - wb ) ); vec4 t = picture( ${rect('paint_window_side')}, q, dx * m, dy * m ); col = mix( col, t.rgb * 0.84, t.a * 0.92 ); }
      }
      float hole = band( du, -hw, hw, wx ) * band( sv, wb, wt, wy );
      vec2 shift = slide * 0.13, p = pin + shift / ( 1.0 + length( shift ) / 0.22 ); // eased off, so a pane stays in view from any angle
      float inside = band( p.x, -hw, hw, wx ) * band( p.y, wb, wt, wy );
      float fr = 1.0 - band( p.x, -hw + 0.07, hw - 0.07, wx ) * band( p.y, wb + 0.07, wt - 0.07, wy ), bar = max( band( p.x, -0.035, 0.035, wx ), band( p.y, wb + ( wt - wb ) * 0.66 - 0.02, wb + ( wt - wb ) * 0.66 + 0.02, wy ) * ( h2 < 0.6 ? 1.0 : 0.0 ) ) * ( cabin ? 0.0 : 1.0 );
      float frame = clamp( max( fr, bar ), 0.0, 1.0 ), curtain = r2 > 0.35 ? smoothstep( hw * mix( 0.45, 0.75, r1 ) - 0.03, hw * mix( 0.45, 0.75, r1 ) + 0.03, abs( p.x ) ) : 0.0;
      vec3 frameCol = h1 > 0.45 || hotel || painted ? vec3( 0.66, 0.65, 0.61 ) : timberTone( h2 * 0.7 ) * 1.2, shutCol = h2 < 0.3 ? vec3( 0.045, 0.12, 0.07 ) : h2 < 0.55 ? vec3( 0.23, 0.035, 0.03 ) : timberTone( h3 ) * 1.1; if ( cabin || hall ) frameCol = vec3( 0.30, 0.30, 0.29 );
      vec3 back = vec3( p + slide * 1.6, 0.0 ); float lamp = exp( -1.3 * dot( back.xy - vec2( ( r1 - 0.5 ) * 0.8, wt - 0.5 ), back.xy - vec2( ( r1 - 0.5 ) * 0.8, wt - 0.5 ) ) );
      // who is at home: people sit downstairs, a hotel fills room by room, holiday flats stay dark
      float home = hotel ? 0.42 + 0.2 * step( sIdx, 0.5 ) : hall ? 0.12 : cabin ? 0.3 : h3 > 0.8 ? 0.06 : sIdx < 0.5 ? 0.62 : 0.34, lit = step( h11( id * 1.31 + 4.0 ), home ) * ( 0.6 + 0.6 * fract( r2 * 7.7 ) ); vec3 glow = mix( vec3( 1.0, 0.40, 0.11 ), vec3( 1.0, 0.62, 0.30 ), r2 ) * ( 0.35 + 1.5 * lamp ) * mix( 0.8, 1.5, r1 ) * mix( vec3( 1.0 ), mix( vec3( 0.75, 0.55, 0.4 ), vec3( 0.9, 0.85, 0.75 ), h1 ), curtain );
      if ( !shop && r1 > 0.95 ) glow = vec3( 0.30, 0.52, 1.0 ) * ( 0.25 + 0.5 * lamp ) * ( 0.8 + 0.2 * sin( uTime * 1.7 + id ) * sin( uTime * 0.43 + id ) ); // somebody is watching television
      vec3 pane = mix( vec3( 0.06, 0.07, 0.075 ), vec3( 0.36, 0.34, 0.31 ), curtain * 0.5 ); float glass = inside * ( 1.0 - frame ) * hole;
      if ( !church && !door && !shop && !hall && r1 < 0.95 && farK < 1.0 && glass > 0.0 ) { // a room: seen a little deeper than the glass
        vec2 k = 1.0 / vec2( hw * 2.0, wt - wb ), q = ( p + slide * 0.10 / ( 1.0 + length( slide ) * 0.35 ) - vec2( -hw, wb ) ) * k; vec3 t = picture( roomRect( floor( fract( r2 * 13.7 + r1 * 3.1 ) * 12.0 ) ), mix( vec2( 0.04 ), vec2( 0.96 ), q ), dx * k, dy * k ).rgb;
        glow = mix( t * t * vec3( 1.9, 1.65, 1.35 ), glow, farK ); pane = mix( mix( vec3( 0.055, 0.062, 0.066 ), t * 0.34, 0.42 ), pane, farK );
      }
      if ( door && !shop ) { float y = p.y - wb, leaf = step( y, 1.45 ), edgeP = min( min( p.x + hw - 0.07, hw - 0.07 - p.x ), min( abs( y - 0.72 ), y ) ); vec3 oak = h3 < 0.4 ? shutCol * 1.2 : timberTone( h2 * 0.5 ) * 1.3; pane = mix( pane, oak * ( 0.70 + 0.4 * smoothstep( 0.09, 0.13, edgeP ) ), leaf ); pane = mix( pane, vec3( 0.55, 0.50, 0.40 ), step( length( vec2( p.x - hw + 0.17, ( y - 1.02 ) * 0.45 ) ), 0.035 ) ); glass *= 1.0 - leaf; }
      if ( shop ) { // goods on two shelves behind the glass, under a row of small lamps
        vec2 g = vec2( p.x + slide.x * 0.5, p.y + slide.y * 0.5 ), q = vec2( g.x / 0.34, ( g.y - 0.5 ) / 0.62 ); float it = h11( dot( floor( q ), vec2( 7.13, 3.71 ) ) + id ), tall = 0.35 + 0.5 * it; vec2 f = vec2( fract( q.x ) - 0.5, fract( q.y ) );
        float good = step( abs( f.x ), 0.18 + 0.2 * fract( it * 9.0 ) ) * step( f.y, tall ) * step( q.y, 2.0 ) * step( 0.0, q.y ) * ( 1.0 - farK ); vec3 hue = 0.5 + 0.5 * cos( 6.2832 * ( it * 3.0 + vec3( 0.0, 0.33, 0.6 ) ) ); hue = mix( vec3( 0.50, 0.40, 0.29 ), hue, 0.30 );
        curtain = 0.0; pane = mix( vec3( 0.17, 0.145, 0.115 ), hue * 0.5, good ) * ( 0.6 + 0.4 * step( 0.06, f.y ) ); lit = 1.0; glow = vec3( 1.0, 0.66, 0.36 ) * mix( vec3( 0.55 ), hue * 1.3, good ) * ( 0.55 + 0.75 * smoothstep( 0.4, 2.2, g.y ) );
        frameCol = h1 > 0.5 ? timberTone( h2 * 0.5 ) * 0.8 : h2 > 0.5 ? vec3( 0.05, 0.09, 0.075 ) : vec3( 0.10, 0.085, 0.075 ); }
      else if ( door ) frameCol = timberTone( h2 * 0.5 );
      vec3 reveal = col * 0.42, win = mix( reveal, mix( pane, frameCol, frame ), inside );
      float trim = house && !painted && !door && !shop && ( h1 < 0.5 || hotel ) ? band( du, -hw - 0.11, hw + 0.11, wx ) * band( sv, wb - 0.05, wt + 0.13, wy ) : 0.0; col = mix( col, allTimber || v > split ? frameCol * 0.9 : vec3( 0.60, 0.585, 0.54 ), trim ); // a surround
      float shutters = !house || hotel && h1 < 0.5 || door || shop || painted && v < split - 0.4 || h3 > 0.88 ? 0.0 : step( hw + 0.5, sp * 0.5 ), sx = abs( du ) - hw - 0.03, shut = shutters * band( sx, 0.0, hw * 0.86, wx ) * band( sv, wb - 0.03, wt + 0.03, wy );
      float louvre = 1.0 - smoothstep( 0.2, 0.7, fw.y / 0.07 ), slat = louvre * step( 0.06, sx ) * step( sx, hw * 0.86 - 0.06 );
      vec3 sc3 = shutCol * ( 0.85 + 0.3 * nz.r ) * mix( 1.0, 0.65 + 0.6 * fract( sv / 0.07 ), slat );
      col *= 1.0 - 0.4 * ( 1.0 - farK ) * shutters * band( sx, -0.02, hw * 0.86 + 0.07, wx + 0.03 ) * band( sv, wb - 0.14, wt + 0.02, wy + 0.03 ); // shutters stand off the wall and shade it
      col = mix( col, sc3, shut ); float sill = door || cabin ? 0.0 : band( du, -hw - 0.08, hw + 0.08, wx ) * band( sv, wb - 0.1, wb, wy ); col = mix( col, frameCol * 0.9, sill ); col *= 1.0 - 0.4 * band( du, -hw - 0.06, hw + 0.06, wx ) * band( sv, wb - 0.24, wb - 0.1, wy + 0.02 ) * ( 1.0 - farK );
      bTilt = mix( bTilt * ( 1.0 - max( trim, sill ) ), vec2( 0.0, 0.5 ) * slat, shut );
      if ( door && !shop && house ) { col = mix( col, stone * 1.25, band( du, -0.85, 0.85, wx ) * band( v, gHere - 0.5, gHere + 0.02, wy ) ); }
      col = mix( col, win, hole ); bRough = mix( bRough, 0.06, glass ); bMetal = 0.75 * glass; bTilt = mix( bTilt, ( vec2( r1, r2 ) - 0.5 ) * 0.05 * glass, hole );
      bEmit = glow * glass * lit * smoothstep( 0.25, 0.9, uNight ) * 1.1 + ( shop ? glow * glass * 0.05 : vec3( 0.0 ) );
    }
  }
  bTilt *= soft; col *= mix( 0.45, 1.0, smoothstep( 0.0, 1.25, top - v ) ); // deep shade under the eaves
  col *= mix( 0.7, 1.0, smoothstep( 0.0, 0.6, stand ) );
  diffuseColor.rgb = col;
}`;
