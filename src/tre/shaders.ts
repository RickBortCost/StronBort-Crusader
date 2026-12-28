/** I programmi della vista 3D. Le coordinate del mondo sono caselle: x e z sulla mappa, y in alto. */
const COMMON = `
uniform mat4 vp, sun; uniform vec3 eye, toSun, sunColour, skyColour, earthColour, haze; uniform vec2 far; uniform float side, time;
uniform sampler2DShadow shadows; uniform sampler2D veil, lamps, cover, grain, worn;
`
/** Luce: sole con ombre, cielo, lanterne, foschia lontana e nebbia di guerra. */
const LIGHT = `
in vec3 vAt; in vec4 vSun;
out vec4 colour;
float lit() {
  vec3 p = vSun.xyz * .5 + .5;
  if (p.x < 0. || p.y < 0. || p.x > 1. || p.y > 1. || p.z > 1.) return 1.;
  float d = 1. / float(textureSize(shadows, 0).x), s = 0.;
  for (int i = 0; i < 4; i++) s += texture(shadows, vec3(p.xy + (vec2(i & 1, i >> 1) * 1.6 - .8) * d, p.z));
  return s / 4.;
}
vec3 tone(vec3 c) { c *= .92; return pow(clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.), vec3(1. / 2.2)); }
/** Quanto sole, quante lanterne e quanto cielo arrivano qui. */
void around(out float s, out vec3 lamp, out float under) {
  vec2 q = vAt.xz * .05 + time * vec2(.012, .008);
  // le nuvole passano: la loro ombra scorre sul campo
  s = lit() * (1. - .34 * smoothstep(.52, .74, noise(q) * .68 + noise(q * 2.9 + 11.) * .32));
  vec2 m = (vAt.xz + .5) / side;
  lamp = texture(lamps, m).rgb * 2.2 * (.45 + .55 * max(0., 1. - vAt.y * .5));
  // quanto cielo si vede da qui: sotto le chiome è buio, in cima e ai margini no
  vec2 k = texture(cover, m).rg; under = k.x * (1. - smoothstep(.05, 1.5, vAt.y - k.y));
}
/** Tinte finali, foschia e nebbia di guerra. */
vec4 finish(vec3 c, vec3 look, float alpha) {
  float d = smoothstep(far.x, far.y, length(eye.xz - vAt.xz));
  c = tone(c); c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, .8);   // tinte di campagna, non da scatola di colori
  c = mix(c, haze + sunColour * .035 * pow(max(0., dot(-look, toSun)), 3.), d);   // l'aria si schiarisce verso il sole
  vec2 m = (vAt.xz + .5) / side;
  float hidden = (m.x < 0. || m.y < 0. || m.x > 1. || m.y > 1.) ? 0. : texture(veil, m).a;
  return vec4(c * (1. - hidden), alpha);
}
vec4 shade(vec3 albedo, vec3 n, float sky, float metal, float gloss, float alpha) {
  vec3 look = normalize(eye - vAt), lamp; float s, under, l = max(0., dot(n, toSun)); around(s, lamp, under);
  vec3 ambient = mix(earthColour, skyColour, n.y * .5 + .5) * sky * (1. - .6 * under);
  // la foglia lascia passare il sole: controluce si accende
  float through = 0.; if (gloss < 0.) { through = .1 + .7 * pow(max(0., dot(-look, toSun)), 4.); l = l * .85 + .1; }
  vec3 h = normalize(look + toSun);
  float shine = pow(max(0., dot(n, h)), mix(12., 90., max(0., gloss))) * max(0., mix(.05, 1.6, gloss)) * (l > 0. ? 1. : 0.);
  vec3 c = albedo * (sunColour * l * s * mix(.55, 1., sky) + ambient + lamp * sky);
  c += albedo * vec3(1.15, 1.2, .45) * sunColour * through * s;
  c += sunColour * shine * s * mix(vec3(1), albedo * 2.2, metal) * sky + metal * skyColour * albedo * .5 * sky;
  return finish(c, look, alpha);
}
`
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// i valori ai nodi stanno in una lastra: una lettura al posto di quattro calcoli
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); return textureLod(grain, (i + f * f * (3. - 2. * f) + .5) / 256., 0.).r; }
`

// --- terreno ---
const HEIGHTS = `
uniform sampler2D heights;
float tall(vec2 p) { vec2 q = (p + .5) * 2.; ivec2 most = textureSize(heights, 0) - 2; ivec2 i = clamp(ivec2(floor(q)), ivec2(0), most); vec2 f = clamp(q - vec2(i), 0., 1.);
  return mix(mix(texelFetch(heights, i, 0).r, texelFetch(heights, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(heights, i + ivec2(0, 1), 0).r, texelFetch(heights, i + ivec2(1), 0).r, f.x), f.y); }
`
export const GROUND_V = `${COMMON}${HEIGHTS}
layout(location=0) in vec2 grid; layout(location=5) in vec4 chunk;
out vec3 vAt; out vec4 vSun; out vec3 vN;
void main() {
  vec2 p = grid * chunk.z + chunk.xy - .5;
  float h = tall(p), e = .5;
  vN = normalize(vec3(tall(p - vec2(e, 0)) - tall(p + vec2(e, 0)), 2. * e, tall(p - vec2(0, e)) - tall(p + vec2(0, e))));
  vAt = vec3(p.x, h, p.y);
  vSun = sun * vec4(vAt + vN * .03, 1);
  gl_Position = vp * vec4(vAt, 1);
}`
/** I monti gettano ombra: la stessa griglia del terreno, vista dal sole. Un velo più in basso, così non si macchiano da soli. */
export const GROUND_SHADOW_V = `uniform mat4 sun;${HEIGHTS}
layout(location=0) in vec2 grid; layout(location=5) in vec4 chunk;
void main() { vec2 p = grid * chunk.z + chunk.xy - .5; gl_Position = sun * vec4(p.x, tall(p) - .07, p.y, 1); }`
export const GROUND_F = `${COMMON}${NOISE}
in vec3 vN;
uniform sampler2D kinds; uniform sampler2DArray sheets; uniform int soil[6]; uniform float desert, snow, wet; uniform vec3 year;
${LIGHT}
vec4 lay(int i, vec2 p) {
  vec3 a = texture(sheets, vec3(p * .25, soil[i])).rgb;
  // una seconda misura, girata, nasconde la ripetizione
  vec3 b = texture(sheets, vec3(vec2(p.y, -p.x) * .061 + .37, soil[i])).rgb;
  vec3 c = a * (.5 + .5 * dot(b, vec3(.333)) / max(.02, dot(textureLod(sheets, vec3(.5, .5, soil[i]), 9.).rgb, vec3(.333))));
  if (i == 3) c = mix(textureLod(sheets, vec3(.5, .5, soil[i]), 9.).rgb, c, .55) * .8;   // la roccia nuda è cruda: si smorza
  return vec4(c, dot(a, vec3(.333)));
}
void main() {
  vec2 p = vAt.xz, w = (vec2(noise(p * 2.3), noise(p * 2.3 + 40.)) - .5) * .9 + (noise(p * 9.) - .5) * .28;
  vec4 k = texture(kinds, (p + w + .5) / side);          // bosco, roccia, acqua, oasi
  float n2 = noise(p * 1.7), dry = smoothstep(.5, .8, noise(p * .42 + 9.) + (n2 - .5) * .35);
  vec4 base = lay(desert > .5 ? 4 : 0, p);
  vec3 c = base.rgb; float rough = base.a;
  if (desert > .5) { if (k.a > .2) c = mix(c, lay(0, p).rgb, smoothstep(.2, .7, k.a)); }
  else if (dry > .01) c = mix(c, lay(1, p).rgb, dry * .85);
  float forest = smoothstep(.1, .8, k.r) * (desert > .5 ? .35 : .9);
  if (forest > .01) c = mix(c, lay(2, p).rgb, forest);
  c *= 1. + year * (.6 + .8 * noise(p * .5 + 21.));   // i colori della stagione, a chiazze
  float steep = 1. - normalize(vN).y;
  // terra calpestata: attorno agli edifici, a chiazze, più scura e bagnata dove si passa di più
  float trod = texture(worn, (p + w * .35 + .5) / side).r;
  if (trod > .02) trod = smoothstep(.22, .62, trod + (noise(p * 3.7) - .5) * .3 + (noise(p * 13.) - .5) * .22);
  if (trod > .01) { vec4 m = lay(desert > .5 ? 1 : 5, p * 1.3); c = mix(c, m.rgb * mix(.8, 1.12, noise(p * 1.1 + 3.)), trod * (desert > .5 ? .5 : .92)); rough = mix(rough, m.a, trod); }
  float rock = max(smoothstep(.15, .65, k.g), smoothstep(.05, .16, steep) * smoothstep(.42, .7, noise(p * .9 + 5.)));
  float shore = smoothstep(.08, .3, k.b);
  // sotto il piano: la riva dei laghi è di sasso, un fossato è terra tagliata con la pala
  float down = smoothstep(-.015, -.09, vAt.y), pit = down * (1. - smoothstep(.0, .05, k.b));
  rock = max(max(rock, shore * .8), smoothstep(-.03, -.16, vAt.y)) * (1. - pit);
  if (pit > .01) { vec4 m = lay(desert > .5 ? 1 : 5, vec2(p.x + p.y, vAt.y * 1.6 + (p.x - p.y) * .4) * 1.5); c = mix(c, m.rgb * mix(.95, .6, smoothstep(.0, -.4, vAt.y)) * (.85 + .3 * noise(vec2(p.x + p.y, vAt.y * 14.) * 3.)), pit); }
  rough = mix(rough, .4, max(pit, smoothstep(.04, .1, steep) * (1. - smoothstep(.0, .05, k.b))) * .85);   // sui pendii la grana si sgrana
  if (rock > .01) {
    vec4 r = lay(3, p);
    float wall = smoothstep(.12, .42, steep) * step(.05, vAt.y);
    if (wall > .01) {
      // sulle pareti la lastra si stende in verticale, e si vedono gli strati
      vec3 q = abs(normalize(vN)); vec4 v = lay(3, abs(q.x) > abs(q.z) ? vec2(p.y, vAt.y * 1.1) : vec2(p.x, vAt.y * 1.1)); r = mix(r, v, wall);
      float bed = vAt.y * 2.6 + noise(p * .35) * 2.2, band = noise(vec2(bed * 1.7, 3.)) * .6 + noise(vec2(bed * 5., 9.)) * .4;
      r.rgb *= mix(vec3(1.), mix(vec3(.6, .56, .55), vec3(1.34, 1.17, .98), smoothstep(.25, .75, band)), wall * .9);
      if (desert > .5) r.rgb *= vec3(1.22, .92, .7);
    }
    // sui ripiani cresce l'erba, in quota resta la neve
    float shelf = smoothstep(.2, .06, steep) * smoothstep(.35, .62, noise(p * .5 + 13.) + n2 * .25) * smoothstep(5.2, 3.2, vAt.y) * step(.12, vAt.y) * (1. - shore);
    if (shelf > .01 && desert < .5) r = mix(r, lay(0, p) * vec4(.86, .9, .84, 1.), shelf * .85);
    r.rgb *= 1. + .16 * (noise(p * .23 + 4.) - .5) * step(.1, vAt.y);
    c = mix(c, r.rgb, rock); rough = mix(rough, r.a, rock);
    float cap = desert > .5 ? 0. : smoothstep(5., 6.1, vAt.y + (noise(p * .9) - .5) * 1.4 + (noise(p * 4.) - .5) * .7) * smoothstep(.5, .2, steep);
    c = mix(c, vec3(.47, .51, .57) * (.82 + .36 * noise(p * 5.)), cap * .9);
  }
  c *= 1. - .55 * smoothstep(-.02, -.12, vAt.y) * (1. - pit * .6);
  if (snow > 0.) c = mix(c, vec3(.54, .59, .66) * (.8 + .4 * noise(p * 6.)), min(1., snow * 2.5) * smoothstep(1.02 - .4 * snow, 1.35 - .4 * snow, noise(p * .8) * .5 + noise(p * 3.1) * .22 + normalize(vN).y * .45 + (.4 - rough) * .5) * .9 * step(-.02, vAt.y));
  c *= 1. - wet * .3;
  vec3 g = vec3(dFdx(rough), dFdy(rough), 0.), n = normalize(vN);
  vec3 dx = dFdx(vAt), dy = dFdy(vAt), r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1);
  g = sign(det) * (g.x * r1 + g.y * r2) * .09 / max(abs(det), 1e-9); n = normalize(n - g / max(1., length(g) * 1.3));
  if (vAt.x < -.5 || vAt.z < -.5 || vAt.x > side - .5 || vAt.z > side - .5) discard;
  colour = shade(c, n, .85 + .15 * noise(p * .6), 0., wet * .5, 1.);
}`

// --- erba: ciuffi di fili veri vicino a chi guarda; il posto lo calcola la scheda grafica ---
export const GRASS_V = `${COMMON}${NOISE}${HEIGHTS}
layout(location=0) in vec4 blade;     // piede x z, altezza lungo il filo, lato
uniform sampler2D kinds; uniform vec3 field;   // centro x z, passo
uniform int wide; uniform float reachOut;
out vec3 vAt; out vec4 vSun; out float vUp; flat out float vHue;
void main() {
  vec2 cell = floor(field.xy / field.z) + vec2(gl_InstanceID % wide, gl_InstanceID / wide) - float(wide / 2);
  float a = hash(cell * .731 + 3.1), b = hash(cell * .517 + 9.7), k = float(gl_VertexID / 3);
  vec2 p = (cell + vec2(a, b)) * field.z, m = (p + .5) / side;
  float r = a * 6.28 + k * 2.4; vec2 d = vec2(cos(r), sin(r));
  vec4 g = texture(kinds, m); float n = noise(p * .42 + 9.);
  float grow = (1. - smoothstep(.02, .3, max(max(g.r, g.g), g.b))) * (1. - smoothstep(.12, .34, texture(worn, m).r)) * (1. - smoothstep(.55, .78, n)) * smoothstep(.28, .6, noise(p * 1.3 + 31.) + b * .2);
  grow *= 1. - smoothstep(reachOut * .6, reachOut, distance(p, field.xy));
  if (grow < .08 || m.x < 0. || m.y < 0. || m.x > 1. || m.y > 1.) { gl_Position = vec4(2, 2, 2, 1); vAt = vec3(0); vSun = vec4(0); vUp = vHue = 0.; return; }
  float h = (.1 + .14 * hash(cell + k * .37)) * grow, u = blade.z;
  vec2 q = p + blade.x * d + blade.y * vec2(-d.y, d.x) + vec2(-d.y, d.x) * blade.w * .011 * (1. - u);
  q += (d * .45 + vec2(sin(time * 1.6 + p.x * .8 + p.y * .5), cos(time * 1.2 + p.x)) * .14) * h * u * u;
  vAt = vec3(q.x, tall(p) + h * u, q.y); vUp = u; vHue = b; vSun = sun * vec4(vAt + vec3(0, .05, 0), 1); gl_Position = vp * vec4(vAt, 1);
}`
export const GRASS_F = `${COMMON}${NOISE}
in float vUp; flat in float vHue; uniform sampler2DArray sheets; uniform int soil[6]; uniform float snow; uniform vec3 year;
${LIGHT}
void main() {
  vec3 c = textureLod(sheets, vec3(vAt.xz * .25, soil[0]), 5.).rgb;
  c = mix(c, textureLod(sheets, vec3(.5, .5, soil[1]), 9.).rgb, vHue * vHue * .6) * mix(.62, 1.5, vUp);
  c *= 1. + year * (.6 + .8 * noise(vAt.xz * .5 + 21.));
  c = mix(c, vec3(.6, .65, .72), snow * .7 * vUp);
  colour = shade(c, normalize(vec3(0, 1, 0) + (toSun - .5) * .15), mix(.6, 1., vUp), 0., 0., 1.);
}`

// --- acqua ---
export const WATER_V = `${COMMON}
layout(location=0) in vec2 grid; layout(location=5) in vec4 chunk;   // x, z, quota, ampiezza
out vec3 vAt; out vec4 vSun; out float vIce; out vec2 vCell; flat out int vEdge;
layout(location=6) in vec4 more;
void main() { vCell = grid; vEdge = int(more.y + .5); vAt = vec3(chunk.x + (grid.x - .5) * chunk.w, chunk.z, chunk.y + (grid.y - .5) * chunk.w); vIce = more.x; vSun = sun * vec4(vAt, 1); gl_Position = vp * vec4(vAt, 1); }`
export const WATER_F = `${COMMON}${NOISE}${HEIGHTS}
in float vIce; in vec2 vCell; flat in int vEdge; uniform sampler2D kinds;
${LIGHT}
void main() {
  vec2 p = vAt.xz;
  if (vIce < 0. && texture(kinds, (p + .5) / side).b < .01) discard;   // il piano dei laghi non entra nei fossati
  float t = time * .5, e = .04;
  // il campo allagato: acqua torbida, con l'orlo mangiato dall'erba
  bool flood = vIce > 1.5;
  if (flood) {
    float brim = 1.;
    if ((vEdge & 1) != 0) brim = min(brim, vCell.x);
    if ((vEdge & 2) != 0) brim = min(brim, vCell.y);
    if ((vEdge & 4) != 0) brim = min(brim, 1. - vCell.x);
    if ((vEdge & 8) != 0) brim = min(brim, 1. - vCell.y);
    if (brim < .08 + noise(p * 2.3) * .3 + noise(p * 9.) * .12 + (3. - vIce) * .5 || noise(p * 1.7 + 4.) * .7 + noise(p * 7.) * .3 < (3. - vIce) * 1.1) discard;
  }
  #define WAVE(q) (noise((q) * 7. + vec2(t, t * .7)) + noise((q) * 17. - vec2(t * .8, t)) * .4)
  float h = WAVE(p); vec3 n = normalize(vec3(h - WAVE(p + vec2(e, 0)), 2.6, h - WAVE(p + vec2(0, e))));
  n = normalize(mix(n, vec3(0, 1, 0), clamp(length(fwidth(p)) * 22., .15, .95)));   // da lontano le onde si spianano, senza luccichio
  vec3 look = normalize(eye - vAt); float f = .04 + .96 * pow(1. - max(0., dot(look, n)), 5.);
  vec3 r = reflect(-look, n); float up = clamp(r.y, 0., 1.);
  vec3 sky = mix(haze * haze * .8, skyColour * .45, up);
  // a riva l'acqua è bassa: si vede il fondo, e un filo di schiuma va e viene
  float deep = vIce < 0. ? vAt.y - tall(p) + (noise(p * 5.) - .5) * .03 : flood ? .12 : 1., low = 1. - smoothstep(.02, .3, deep);
  float lap = smoothstep(.028, .0, abs(deep - .03 - .018 * sin(t * 1.5 + noise(p * .9) * 6.))) * smoothstep(.42, .72, noise(p * 9. + vec2(t * .5, 0.)) * .7 + noise(p * 23.) * .3);
  vec4 water = shade(mix(vec3(.014, .026, .024), vec3(.075, .078, .05) * (.7 + .6 * noise(p * 6.)), low * .8), n, 1., 0., 1., .9);
  water.rgb = mix(water.rgb, sqrt(sky) * (1. - texture(veil, (p + .5) / side).a), f * .8);
  water.rgb = mix(water.rgb, vec3(.62, .66, .66) * (.35 + .65 * max(0., toSun.y)), lap * low * .5);
  if (flood) water.rgb = mix(water.rgb, vec3(.12, .1, .062) * (.35 + .9 * max(0., toSun.y)) * (.75 + .5 * noise(p * 3.)), .5);
  float cold = flood ? 0. : vIce < 0. ? -1. - vIce : vIce;                             // i laghi: da -1, aperti, a -2, gelati
  if (cold > .0) {
    float cloud = noise(p * 1.6) * .6 + noise(p * 5.) * .3 + noise(p * 17.) * .1;
    float a = abs(noise(p * 2.7 + cloud) - .5), b = abs(noise(p * 6.1 + 9. - cloud) - .5), crack = smoothstep(.016, .0, a) * .8 + smoothstep(.02, .0, b) * .45;
    vec3 c = mix(vec3(.10, .19, .24), vec3(.33, .46, .52), cloud); c = mix(c, vec3(.72, .8, .85), clamp(crack, 0., 1.) * .7);
    c = mix(c, vec3(.72, .76, .82), smoothstep(.52, .72, cloud + noise(p * 40.) * .08));
    vec4 ice = shade(c, normalize(vec3((noise(p * 8.) - .5) * .1, 1, (noise(p * 8. + 5.) - .5) * .1)), 1., 0., .7, .97);
    water = mix(water, ice, smoothstep(cloud * .8, cloud * .8 + .2, cold * 1.05));
  }
  colour = water;
}`

// --- edifici, alberi, sassi ---
const STATIC_IN = `
layout(location=0) in vec3 pos; layout(location=1) in uint sheet; layout(location=2) in vec4 side4; layout(location=3) in vec2 uv; layout(location=4) in vec4 tint;
uniform float cut; layout(location=5) in vec4 where; layout(location=6) in vec4 more;    // x y z verso | ampiezza, quanto è crollato (se negativo: fin dove è già costruito), quanto si piega al vento (se negativo: quanto è malconcio), trasparenza
uniform float scale; uniform vec2 lite; uniform vec3 watch;
// organi mobili (tools/edifici.py, moving): perno e tipo, asse e quantità, ritmo fase pausa. In questi modelli where.w è il tempo di lavoro, o l'apertura.
uniform int moves, only; uniform vec4 pivot[8], hinge[8], pace[8];
void stir(int k, float at, inout vec3 p, inout vec3 n) {
  vec4 v = pivot[k], w = hinge[k]; vec3 r = pace[k].xyz; float turn = 0., f = fract(at * r.x / 6.28318 + r.y), go = clamp(f / max(.001, 1. - r.z), 0., 1.);
  if (v.w < .5) turn = at * r.x + r.y * 6.28318;
  else if (v.w < 1.5) turn = w.w * sin(go * 6.28318) * (r.z > 0. ? sin(go * 3.14159) : 1.);
  else if (v.w < 2.5) { p += w.xyz * w.w * (.5 - .5 * cos(go * 6.28318)); return; }
  else if (v.w < 3.5) turn = w.w * (go < .7 ? smoothstep(0., 1., go / .7) : 1. - pow((go - .7) / .3, 2.5));
  else if (v.w < 4.5) { p += w.xyz * w.w * at; return; }
  else turn = w.w * at;
  float s = sin(turn), c = cos(turn); vec3 a = w.xyz, d = p - v.xyz;
  p = v.xyz + d * c + cross(a, d) * s + a * dot(a, d) * (1. - c); n = n * c + cross(a, n) * s + a * dot(a, n) * (1. - c);
}
vec3 stand(out vec3 n) {
  // i modelli coi loro moti tengono il verso nella trasparenza: da 2 in su
  float way = moves > 0 ? max(0., more.w - 2.) : where.w, s = sin(way), c = cos(way); vec3 normal = side4.xyz / 127.;
  vec3 p = pos * scale * more.x; int part = side4.w > 3.5 ? int(side4.w) - 4 : -1;
  if (part >= 0 && moves > 0) stir(part, where.w, p, normal);
  // il crollo non è un ascensore: ogni pezzo cede quando tocca a lui
  if (more.y > 0.) { vec2 q = floor(p.xy * 2.4 + where.xz * 3.1); float late = fract(sin(dot(q, vec2(12.99, 78.23))) * 43758.5), go = clamp(more.y * 1.7 - late * .7, 0., 1.); p.z *= 1. - go; p.xy += normal.xy * go * .3 + (late - .5) * go * .3; }
  p.xy += max(0., more.z) * p.z * p.z * vec2(sin(time * 1.3 + where.x * .7 + where.z * .4), cos(time * 1.1 + where.x)) * .02;
  n = vec3(normal.x * c + normal.y * s, normal.z, normal.x * s - normal.y * c);
  // le fette di una pianta viste di taglio non servono: si buttano prima di disegnarle
  if (side4.w > .5 && part < 0) { vec3 d = side4.w < 1.5 ? vec3(c, 0, s) : side4.w < 2.5 ? vec3(s, 0, -c) : vec3(0, 1, 0); 
    // da lontano ne bastano metà: quelle più di fronte
    float away = smoothstep(16., 34., distance(where.xyz, eye) / lite.y);
    if (abs(dot(d, watch)) < (side4.w > 2.5 ? mix(lite.x, 2., away * (1. - step(.8, watch.y))) : mix(.36, .7, away))) p = vec3(0); }
  return where.xyz + vec3(p.x * c + p.y * s, p.z, p.x * s - p.y * c);
}`
export const STATIC_V = `${COMMON}${STATIC_IN}
invariant gl_Position;
out vec3 vAt; out vec4 vSun; out vec3 vN; out vec2 vUv; out vec4 vTint; flat out int vSheet; flat out float vContrast; flat out float vAlpha; out float vHigh; flat out vec4 vLuck; flat out float vHurt; uniform vec4 paint;
void main() {
  vHurt = max(0., -more.z);
  vec3 n; vAt = stand(n); vN = n; vUv = uv / 4096.; vTint = vec4(tint.rgb * tint.rgb, tint.a);
  vSheet = int(sheet & 63u); vContrast = sheet >= 32768u ? -1. : float((sheet >> 8) & 127u) / 100.; vAlpha = min(1., more.w); vHigh = pos.z * scale + (more.y < 0. ? cut + more.y : 0.);
  vec2 seed = floor(where.xz + .5); vLuck = fract(sin(dot(seed, vec2(12.99, 78.23)) + vec4(0, 1.7, 3.1, 5.3)) * 43758.5);
  if ((sheet & 128u) != 0u) vContrast -= 10.;   // metallo
  if ((sheet & 64u) != 0u && sheet < 32768u) {   // lastra a colori: la trama scorre col posto, così i muri vicini combaciano
    float r = vContrast * 100. / 32.; vContrast = 30.;
    vUv += r > 0. ? r * (abs(n.y) > .7 ? vec2(where.x, -where.z) : abs(n.x) > abs(n.z) ? vec2(-where.z, 0) : vec2(where.x, 0)) : vec2(vLuck.x, 0);
  }
  vSun = sun * vec4(vAt + n * .02, 1); gl_Position = vp * vec4(vAt, 1);
}`
/** Quanto è piena la foglia in questo punto. Da lontano la media delle lastre la dirada: si compensa. */
const LEAFY = `
float leafy(float a, vec2 uv, highp sampler2DArray s) { vec2 d = fwidth(uv) * float(textureSize(s, 0).x); a *= 1. + .16 * max(0., log2(max(d.x, d.y))); return clamp((a - .5) / max(fwidth(a), .001) + .5, 0., 1.); }
`
/** Passata di sola profondità: decide che cosa si vede, così la luce si calcola una volta per punto. */
export const LEAF_DEPTH_F = `in vec2 vUv; flat in int vSheet; flat in float vContrast, vAlpha; in float vHigh; uniform sampler2DArray sheets; uniform float soft, cut; out vec4 colour;${LEAFY}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() { float seen = 1.; if (vHigh > cut || (vAlpha < 1. && hash(floor(gl_FragCoord.xy)) > vAlpha)) discard; if (vContrast < 0. && vContrast > -5.) { seen = leafy(texture(sheets, vec3(vUv.x, 1. - vUv.y, vSheet)).a, vUv, sheets); if (seen < soft) discard; } colour = vec4(0, 0, 0, seen); }`
export const STATIC_F = `${COMMON}${NOISE}${LEAFY}
in vec3 vN; in vec2 vUv; in vec4 vTint; flat in int vSheet; flat in float vContrast; flat in float vAlpha; in float vHigh; flat in vec4 vLuck; flat in float vHurt;
uniform sampler2DArray sheets; uniform float snow, soft, cut, wear, mossy; uniform vec3 year; uniform vec4 paint;
${LIGHT}
void main() {
  float contrast = vContrast; bool metal = contrast < -5.; if (metal) contrast += 10.;
#ifndef READY
  if (vAlpha < 1. && paint.a == 0. && hash(floor(gl_FragCoord.xy)) > vAlpha) discard;
  if (vHigh > cut) discard;
#endif
  vec4 t = texture(sheets, vec3(contrast < 0. && !metal ? vec2(vUv.x, 1. - vUv.y) : vUv, vSheet));
  vec3 n = normalize(vN), c; float seen = 1.; bool leaf = contrast < 0. && !metal; if (!leaf && !gl_FrontFacing) n = -n;
  if (contrast < 0. && !metal) {
#ifndef READY
    seen = leafy(t.a, vUv, sheets); if (seen < soft) discard;
#endif
    c = t.rgb * vTint.rgb * 1.15 * (1. + year * (.35 + vLuck.y)); n = normalize(n + vec3(0, .3, 0));
  } else {
    bool full = contrast > 20.; float k = full ? t.g * 4. : t.r / .214;   // le lastre grigie hanno media un mezzo
    c = full ? t.rgb * vTint.rgb / .7 : vTint.rgb * (k * contrast + 1. - contrast);
    float bump = full ? t.a : t.g;
    vec3 dx = dFdx(vAt), dy = dFdy(vAt), r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1);
#ifdef FINE
    // il rilievo letto a passo di pixel; con le sole derivate, da vicino, si vedono i quadratini
    vec4 tx = texture(sheets, vec3(vUv + dFdx(vUv), vSheet)), ty = texture(sheets, vec3(vUv + dFdy(vUv), vSheet));
    vec2 rise = (full ? vec2(tx.a, ty.a) : vec2(tx.g, ty.g)) - bump;
#else
    vec2 rise = vec2(dFdx(bump), dFdy(bump)) * (full ? .45 : 1.);
#endif
    vec3 g = sign(det) * (rise.x * r1 + rise.y * r2);
    if (full) c *= mix(.5, 1.12, smoothstep(.3, .85, bump));   // le fughe restano in ombra
    if (abs(det) > 1e-9) { g *= (full ? .05 : .035) / abs(det); n = normalize(n - g / max(1., length(g) * 1.6)); }
    c *= mix(full ? .8 : .62, full ? 1.06 : 1.1, smoothstep(.3, .7, noise(vAt.xz * 2.6 + vAt.y * 2.1) * .6 + noise(vAt.xy * 6. + vAt.z * 5.) * .4)) * mix(.55, 1., smoothstep(0., .34, vHigh));
    if (wear > 0.) {
      vec3 m = normalize(vN); float wall = 1. - smoothstep(.25, .6, abs(m.y)), l = dot(vTint.rgb, vec3(.333));
      if (full) c *= mix(vec3(.9, .94, 1.), vec3(1.08, 1., .9), vLuck.x) * (.92 + .16 * vLuck.z);
      else if (wear > .6) {   // ogni casa ha il suo intonaco e il suo tetto
        float plaster = wall * smoothstep(.16, .3, l), red = smoothstep(1.25, 1.7, vTint.r / max(.01, vTint.b)) * smoothstep(.3, .7, m.y);
        vec3 paintwork = vLuck.x < .25 ? vec3(1.06, .86, .56) : vLuck.x < .45 ? vec3(1.04, .74, .62) : vLuck.x < .7 ? vec3(1.04, .98, .86) : vec3(.86, .88, .86);
        c *= mix(vec3(1), paintwork, plaster * .8) * mix(vec3(1), mix(vec3(.72, .74, .78), vec3(1.14, .98, .86), vLuck.y), red);
      } else c *= .92 + .16 * vLuck.z;
      if (wall > .01) {
      float across = dot(vAt.xz, vec2(m.z, -m.x));   // colature di pioggia e muschio dove il muro resta umido
      float streak = noise(vec2(across * 8., vAt.y * .8 + vLuck.w * 9.)) * noise(vec2(across * 21., vAt.y * 1.7));
      c *= 1. - wall * .5 * smoothstep(.26, .55, streak);
      }
      if (mossy > 0. && (vHigh < .75 || m.y > .6)) {
      float damp = smoothstep(.5, .78, noise(vAt.xz * 1.9 + vAt.y * 1.3) * .7 + .3 * noise(vAt.xz * 11. + vAt.y * 9.)) * (wall * smoothstep(.75, .0, vHigh) * step(dot(m, toSun), .45) + .3 * smoothstep(.6, .9, m.y));
      c = mix(c, vec3(.075, .1, .032) * (.6 + k * .4), damp * .7 * (1. - snow));
      }
    }
  }
  // i colpi restano: crepe che si allungano, pietre saltate, fuliggine
  if (vHurt > .02 && !leaf) {
    vec3 m = abs(normalize(vN)); vec2 q = m.y > .7 ? vAt.xz : m.x > m.z ? vAt.zy : vAt.xy;
    float bend = noise(q * 3.1 + 7.) * .9, where2 = noise(q * 1.1 + 31.);
    float line1 = abs(noise(q * vec2(2.6, 1.5) + bend) - .5), line2 = abs(noise(q * vec2(6.3, 4.1) - bend + 13.) - .5);
    float reach = smoothstep(.95 - vHurt * .8, 1.05 - vHurt * .6, where2 + .25);
    float crack = max(smoothstep(.022 + .022 * vHurt, .004, line1), smoothstep(.02, .004, line2) * step(.45, vHurt)) * reach;
    float hole = smoothstep(.70, .76, noise(q * 5.2 + 51.) * .8 + noise(q * 13.) * .2 + max(0., vHurt - .5) * .14) * step(.3, vHurt);
    c *= (1. - .86 * crack) * mix(vec3(1), vec3(.3, .27, .25), hole);
    c = mix(c, vec3(.022, .019, .017), smoothstep(.45, .95, vHurt) * .42 * smoothstep(.4, .8, noise(q * 1.7 + 3.) + min(vHigh, 1.5) * .08));
  }
  c = mix(c, vec3(.66, .71, .78), snow * smoothstep(.45, .8, n.y) * .85);
  c = mix(c, paint.rgb, paint.a);
  colour = shade(c, n, max(vTint.a, .2), metal ? .8 : 0., metal ? .55 : leaf ? -1. : .06, seen * (paint.a > 0. ? vAlpha : 1.));
}`
export const STATIC_SHADOW_V = `uniform mat4 sun; uniform float time; uniform vec3 eye;${STATIC_IN}
out vec2 vUv; flat out int vSheet; flat out float vCut; out float vHigh;
void main() { vec3 n; vec3 p = stand(n); vUv = uv / 4096.; vSheet = int(sheet & 63u); vCut = sheet >= 32768u ? 1. : 0.; vHigh = pos.z * scale + (more.y < 0. ? cut + more.y : 0.); if (more.w < .7 || (only == 1 && side4.w > 3.5) || (only == 2 && side4.w < 3.5)) p.y -= 100.; gl_Position = sun * vec4(p, 1); }`
export const STATIC_SHADOW_F = `in vec2 vUv; flat in int vSheet; flat in float vCut; in float vHigh; uniform sampler2DArray sheets; uniform float cut;
void main() { if (vHigh > cut) discard; if (vCut > .5 && texture(sheets, vec3(vUv.x, 1. - vUv.y, vSheet)).a < .42) discard; }`

// --- figure ---
const FIGURE_IN = `
layout(location=0) in vec2 uv; layout(location=5) in vec4 where; layout(location=6) in vec4 more; layout(location=7) in vec4 last;  // x y z verso | posa, posa, quanto tra le due, ampiezza | inclinazione, trasparenza, luce
uniform isampler2D poses; uniform int points; uniform float scale, tall;
vec3 bump(int bits) { vec2 o = vec2(float((bits + 32768) >> 8), float((bits + 32768) & 255)) / 255. * 2. - 1.; vec3 n = vec3(o, 1. - abs(o.x) - abs(o.y)); if (n.z < 0.) n.xy = (1. - abs(n.yx)) * vec2(n.x >= 0. ? 1. : -1., n.y >= 0. ? 1. : -1.); return normalize(n); }
vec3 stand(out vec3 n) {
  int a = int(more.x) * points + gl_VertexID, b = int(more.y) * points + gl_VertexID;
  ivec4 A = texelFetch(poses, ivec2(a & 2047, a >> 11), 0), B = texelFetch(poses, ivec2(b & 2047, b >> 11), 0);
  vec3 p = mix(vec3(A.xyz), vec3(B.xyz), more.z) / 32767. * scale * more.w, m = mix(bump(A.w), bump(B.w), more.z);
  // corporature: chi più alto, chi più largo; le macchine restano uguali
  if (tall > 0.) { float l = fract(last.w); p *= vec3(vec2(.95 + .12 * fract(l * 17.3)), .965 + .075 * fract(l * 5.9)); }
  p.x += last.x * p.z;
  float s = sin(where.w), c = cos(where.w);
  n = normalize(vec3(m.x * c + m.y * s, m.z, m.x * s - m.y * c));
  return where.xyz + vec3(p.x * c + p.y * s, p.z, p.x * s - p.y * c);
}`
export const FIGURE_V = `precision highp isampler2D;${COMMON}${FIGURE_IN}
out vec3 vAt; out vec4 vSun; out vec3 vN; out vec2 vUv; flat out vec3 vLast; out float vTall; out vec2 vRest;
void main() { vec3 n; vAt = stand(n); vRest = vec2(texelFetch(poses, ivec2(gl_VertexID & 2047, gl_VertexID >> 11), 0).xz) / 32767. * scale / max(.01, tall); vTall = vAt.y - where.y; vN = n; vUv = vec2(uv.x, 4095. - uv.y) / 4095.; vLast = last.yzw; vSun = sun * vec4(vAt + n * .025, 1); gl_Position = vp * vec4(vAt, 1); }`
export const FIGURE_F = `${COMMON}${NOISE}
in vec3 vN; in vec2 vUv, vRest; in float vTall; flat in vec3 vLast; uniform float tall, robe; uniform sampler2D skin, ridge; uniform vec3 dyes[8];
${LIGHT}
void main() {
  if (vLast.x < 1. && hash(floor(gl_FragCoord.xy)) > vLast.x) discard;
  vec4 t = texture(skin, vUv); vec3 g = texture(ridge, vUv).rgb, c = t.rgb, n = normalize(vN), look = normalize(eye - vAt), lamp;
  float flesh = 1. - smoothstep(.08, .25, t.a), metal = smoothstep(.78, .92, t.a), cloth = (1. - flesh) * (1. - metal), livery = 1. - smoothstep(.08, .16, abs(t.a - .333)), rough = clamp(g.b, .12, 1.);
  // rilievo cotto dal modello fitto: la tangente si ricava dalle coordinate, così segue ogni posa
  vec3 p1 = dFdx(vAt), p2 = dFdy(vAt); vec2 u1 = dFdx(vUv), u2 = dFdy(vUv); float det = u1.x * u2.y - u2.x * u1.y;
  vec3 a = (p1 * u2.y - p2 * u1.y) * sign(det); a -= n * dot(a, n);
  if (dot(a, a) > 1e-16) { a = normalize(a); vec2 q = g.rg * 2. - 1.; n = normalize(a * q.x + cross(n, a) * q.y + n * sqrt(max(.05, 1. - dot(q, q)))); }
  if (!gl_FrontFacing) n = -n;                       // il rovescio dei panni
  // stoffe tinte nei colori del signore; cuoio e legno restano com'erano
  float who = floor(vLast.z), luck = fract(vLast.z);
  if (who >= 0.) { vec3 dye = dyes[int(who)]; dye /= max(.04, dot(dye, vec3(.3, .5, .2))); float lum = dot(c, vec3(.3, .5, .2)); c = mix(c, mix(vec3(1), dye, .72) * lum / (1. + lum * 8.) * 1.6, livery * .88); }
  // un esercito veste uguale: cambia solo quanto il panno è logoro. Le tinte di casa sono dei popolani; le pelli sono più o meno scure
  float l2 = fract(luck * 7.3), l3 = fract(luck * 31.7);
  // lane tinte in casa: grigie, brune, ocra, verdastre
  vec3 wool = l2 < .25 ? vec3(.78, .82, .9) : l2 < .5 ? vec3(1.1, .92, .76) : l2 < .75 ? vec3(1.18, 1.05, .74) : vec3(.86, .98, .78);
  c *= mix(vec3(1), who < 0. ? mix(vec3(1), wool, .45) * (.82 + .26 * l3) : vec3(.93 + .1 * l3), cloth) * mix(vec3(1), mix(vec3(.72, .62, .55), vec3(.5, .4, .33), l3 * l3) * (.85 + .25 * l2), flesh);
  // barbe e capelli, sul viso della posa ferma
  if (tall > 0. && vRest.y > .84 && vRest.y < 1.02) {
    float l4 = fract(luck * 53.1), l5 = fract(luck * 91.3);
    vec3 hair = l4 < .4 ? vec3(.018, .013, .01) : l4 < .7 ? vec3(.06, .034, .016) : l4 < .86 ? vec3(.17, .1, .04) : l4 < .94 ? vec3(.13, .045, .014) : vec3(.2, .19, .18);
    float jaw = smoothstep(.862, .872, vRest.y) * (1. - smoothstep(.893, .905, vRest.y)) * smoothstep(.0, .02, vRest.x);
    c = mix(c, hair, jaw * flesh * (1. - robe) * (l5 < .35 ? 0. : l5 < .6 ? .3 : .78));
  }
  // i popolani vestono quel che hanno, in tinte di terra: robbia, guado, erba e noce sbiaditi, o lana com'è
  if (tall > 0. && who < 0. && vRest.y > mix(.3, .05, robe) && vRest.y < .84) {
    float l6 = fract(luck * 29.9); vec3 dye = l6 < .22 ? vec3(1.) : l6 < .4 ? vec3(1.42, .78, .6) : l6 < .55 ? vec3(.78, .9, 1.1) : l6 < .7 ? vec3(.9, .98, .7) : l6 < .86 ? vec3(1.25, 1.02, .66) : vec3(.8, .64, .52);
    c *= mix(vec3(1), dye, cloth * .72);
  }
  c = mix(c, vec3(.075, .055, .036), (1. - smoothstep(.0, .2, vTall)) * .55 * (.5 + noise(vUv * 90.)));   // fango sulle gambe
  float s, under; around(s, lamp, under);
  float nv = max(.04, dot(n, look)), nl = dot(n, toSun), l = max(0., nl); vec3 h = normalize(look + toSun);
  vec3 f0 = mix(vec3(mix(.03, .045, flesh)), c * 1.35 + .03, metal);
  rough = mix(rough, clamp(rough, .28, .62), metal); rough = mix(rough, .52, flesh);
  float al = rough * rough, a2 = al * al, nh = max(0., dot(n, h)), D = a2 / (3.1416 * pow(nh * nh * (a2 - 1.) + 1., 2.)), k = al * .5;
  float V = .25 / ((nv * (1. - k) + k) * (l * (1. - k) + k) + .001);
  vec3 F = f0 + (1. - f0) * pow(1. - max(0., dot(h, look)), 5.);
  // la luce entra nella pelle e ne esce rossa dove il sole la sfiora; il panno ha un velo di peluria
  vec3 soft = mix(vec3(l), max(vec3(0), (nl + vec3(.34, .13, .08)) / vec3(1.34, 1.13, 1.08)), flesh);
  float open = 1. - .6 * under; vec3 ambient = mix(earthColour, skyColour, n.y * .5 + .5) * open;
  vec3 col = c * (1. - metal) * (sunColour * soft * s + ambient + lamp);
  col += sunColour * min(D * V, 6.) * F * l * s;
  vec3 r = reflect(-look, n); float up = smoothstep(-.35 - rough * .4, .35 + rough * .4, r.y);
  vec3 dome = mix(earthColour * .75, mix(skyColour * 1.25, skyColour * .8, max(0., r.y)), up) * open + lamp * .6;   // quel che un'armatura riflette: terra, orizzonte, cielo
  col += dome * (f0 + (max(vec3(1. - rough), f0) - f0) * pow(1. - nv, 5.)) * mix(.35, 1.05, metal);
  col += cloth * c * pow(1. - nv, 3.) * .55 * (skyColour * open + sunColour * l * s * .6);
  colour = finish(col + vLast.y, look, 1.);
}`
export const FIGURE_SHADOW_V = `precision highp isampler2D; uniform mat4 sun;${FIGURE_IN}
void main() { vec3 n; vec3 p = stand(n); if (last.y < .7) p.y -= 100.; gl_Position = sun * vec4(p, 1); }`
export const EMPTY_F = `void main() {}`

// --- segni per terra: cerchi, caselle, griglie ---
export const MARK_V = `${COMMON}${HEIGHTS}
layout(location=0) in vec2 grid; layout(location=5) in vec4 where; layout(location=6) in vec4 tint; layout(location=7) in vec4 last;   // x z raggio-x raggio-z | colore | forma, spessore, quota
out vec2 vP; flat out vec4 vTint, vLast; flat out vec2 vSize;
void main() {
  vec2 q = grid * 2. - 1., p = where.xy + q * where.zw; vP = q; vTint = tint; vLast = last; vSize = where.zw;
  float y = last.z > 0. ? last.z : tall(p); 
  vec4 c = vp * vec4(p.x, y + .025, p.y, 1); c.z -= .0006 * c.w; gl_Position = c;
}`
export const MARK_F = `in vec2 vP; flat in vec4 vTint, vLast; flat in vec2 vSize; out vec4 colour;
float speck(vec2 p) { p = fract(p * vec2(.1031, .1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 17.); }
float cloud(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(speck(i), speck(i + vec2(1, 0)), f.x), mix(speck(i + vec2(0, 1)), speck(i + 1.), f.x), f.y); }
void main() {
  // sangue: orlo frastagliato, denso al centro, assorbito ai bordi, umido finché è fresco
  if (int(vLast.x) == 4) {
    vec2 q = vP * 2.2 + vLast.y * vec2(61., 37.); float e = cloud(q) * .6 + cloud(q * 2.6) * .28 + cloud(q * 7.) * .12;
    float d = length(vP) + (e - .5) * .95, w = max(fwidth(d), .05), a = 1. - smoothstep(.56 - w, .56 + w, d), thick = 1. - smoothstep(.1, .56, d);
    a *= mix(.5, 1., thick) * (.85 + .3 * cloud(q * 11.)) * (1. - smoothstep(.85, 1., length(vP)));
    if (a < .01) discard;
    float wet = vLast.w * thick * smoothstep(.6, .78, cloud(q * 3.1 + 9.));
    colour = vec4(vTint.rgb * mix(1.35, .8, thick) + vec3(.13, .12, .12) * wet, min(1., vTint.a * a)); return;
  }
  float a = 1.; int form = int(vLast.x);
  if (form > 0) { float r = length(vP), w = fwidth(r) * 1.3; a = smoothstep(1., 1. - w, r); if (form == 1) a *= smoothstep(1. - vLast.y / vSize.x - w, 1. - vLast.y / vSize.x, r); if (form == 2) a *= 1. - r * r * .7; }
  if (form == 3) { vec2 g = abs(fract(vP * vSize * 2. + .5) - .5) / fwidth(vP * vSize * 2.); a = (1. - min(1., min(g.x, g.y))) * (1. - smoothstep(.5, 1., length(vP))); }
  if (a < .01) discard; colour = vec4(vTint.rgb, vTint.a * a);
}`

// --- fumo, fuoco, scintille, frecce, bandiere ---
export const PUFF_V = `uniform mat4 vp; uniform vec3 eye, rightWay, upWay; uniform float time;
layout(location=0) in vec2 grid; layout(location=5) in vec4 from; layout(location=6) in vec4 to; layout(location=7) in vec4 tint;   // x y z larghezza | x y z forma | colore
out vec2 vP; flat out vec4 vTint; flat out float vForm; out float vShade; flat out vec3 vSeed;
void main() {
  vec2 q = grid * 2. - 1.; vP = q; vTint = tint; vForm = to.w; vShade = 1.; vSeed = to.xyz; vec3 p;
  if (to.w > 4.5) p = from.xyz + (rightWay * q.x + upWay * q.y) * from.w;   // fumo: to = seme, età, chiarore dal basso
  else if (to.w > 3.5) {       // fiamma: in piedi; to = seme, slancio, forza; tint = -, direzione del fronte (0 0: verso chi guarda), larghezza in lingue
    vec3 along = tint.y == 0. && tint.z == 0. ? rightWay : normalize(mix(vec3(tint.y, 0, tint.z) * (dot(vec3(tint.y, 0, tint.z), rightWay) < 0. ? -1. : 1.), rightWay, .3));
    p = from.xyz + along * q.x * from.w + normalize(mix(vec3(0, 1, 0), upWay, .4)) * grid.y * from.w * to.y;
  }
  else if (to.w > 2.5) {            // bandiera: dall'asta verso il vento
    float u = grid.x, a = time * 6. + from.x * 3. + from.z * 5., wave = sin(a - u * 6.6) * u * .07;
    p = from.xyz + vec3(to.x * u + to.z * wave * 1.4, (grid.y - .5) * from.w * (1. - .35 * u) + wave * .5 - u * u * .06, to.z * u - to.x * wave * 1.4);
    vShade = .82 + .3 * cos(a - u * 6.6);
  } else if (to.w > 1.5) {     // asta o freccia: un nastro voltato verso chi guarda
    vec3 d = to.xyz - from.xyz, s = normalize(cross(d, eye - from.xyz)); p = mix(from.xyz, to.xyz, grid.y) + s * q.x * from.w;
  } else p = from.xyz + (rightWay * q.x + upWay * q.y) * from.w;
  gl_Position = vp * vec4(p, 1);
}`
export const PUFF_F = `in vec2 vP; flat in vec4 vTint; flat in float vForm; in float vShade; flat in vec3 vSeed; out vec4 colour; uniform float time;
float dice(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float curl(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(dice(i), dice(i + vec2(1, 0)), f.x), mix(dice(i + vec2(0, 1)), dice(i + 1.), f.x), f.y); }
/** Un fronte di fuoco: ogni punto del fronte ha la sua altezza, che cambia di continuo; filamenti che salgono, si piegano e si staccano. */
vec4 flame() {
  float W = vTint.a, v = vP.y * .5 + .5, s = vSeed.x * 37., t = time * (.95 + .3 * fract(s)), many = clamp(W - 1., 0., 1.);
  vec2 p = vec2(vP.x * W, v * vSeed.y * .5 * W);
  p.x += ((curl(p * 1.1 + vec2(s, -t * 1.7)) - .5) * 1.5 + (curl(p * 2.7 + vec2(-s, -t * 3.1)) - .5) * .6) * (.12 + v);
  float top = mix(.62 + .38 * curl(vec2(s, t * 1.9)), .12 + 1.05 * curl(vec2(p.x * 1.15 + s, t * .8)) * (.5 + .7 * curl(vec2(p.x * 3.1 - s, t * 1.9))), many);
  top *= 1. - pow(abs(vP.x), 3.);
  float f = curl(vec2(p.x * 3.4 + s, p.y * 1.3 - t * 2.7)) * .46 + curl(vec2(p.x * 7.5 - s, p.y * 3. - t * 4.6)) * .32 + curl(vec2(p.x * 17. + s, p.y * 6. - t * 7.5)) * .22;
  float k = v / max(top, .04), h = (1. - k) * .72 + (f - .46) * (1.5 + .5 * min(k, 1.5));
  h *= smoothstep(.0, .2, v + .1 - .22 * curl(vec2(p.x * 3.7 + s, t * .6))) * smoothstep(1., .8, v) * smoothstep(1., .7, abs(vP.x)) * vSeed.z;
  float hot = h * (1.12 - .45 * v) + .1 * (1. - v);   // più caldo in basso, dove brucia; in cima arrossa e svanisce
  vec3 c = mix(vec3(.26, .03, .008), vec3(.8, .21, .03), smoothstep(.06, .3, hot)); c = mix(c, vec3(.98, .5, .13), smoothstep(.26, .5, hot)); c = mix(c, vec3(1, .83, .5), smoothstep(.46, .82, hot));
  float a = smoothstep(.02, .55, h) * (1. - .45 * v * v);
  return vec4(c * a, a * .6);
}
/** Uno sbuffo di fumo: sfrangiato, non un disco; appena nato riflette le fiamme. */
vec4 soot() {
  float s = vSeed.x * 37., r = length(vP), n = curl(vP * 1.7 + s + vSeed.y * 1.4) * .6 + curl(vP * 4.1 - s + vSeed.y * 2.) * .28 + curl(vP * 9. + s) * .12;
  float a = smoothstep(.1, .75, (1. - r) * 1.25 + (n - .5) * 1.5) * smoothstep(1., .7, r) * vTint.a;
  vec3 c = vTint.rgb * (.72 + .5 * n + .16 * vP.y) + vec3(.3, .11, .03) * vSeed.z * pow(1. - vSeed.y, 3.) * (.6 - .4 * vP.y);
  return vec4(c * a, a);
}
void main() {
  if (vForm > 4.5) { colour = soot(); return; }
  if (vForm > 3.5) { colour = flame(); return; }
  float a = 1.;
  if (vForm < 1.5) { float r = length(vP); if (r > 1.) discard; a = vForm < .5 ? (1. - r) * (1. - r) * (1. + 2. * r) : 1.; }
  float k = 1.; if (vForm > 2.5) { vec2 q = vP * vec2(46., 26.), f = fwidth(q); k = (.9 + .1 * mix(sin(q.x) * sin(q.y), 0., min(1., max(f.x, f.y)))) * (1. - .3 * smoothstep(.8, .98, abs(vP.y))); if (vP.x > .86 + .1 * sin(vP.y * 19.) * sin(vP.y * 7.)) discard; }   // tela grezza, orlo, sfilacciature
  if (vForm > .5 && vForm < 1.5) k = .45 + .75 * max(0., dot(vec3(vP, sqrt(max(0., 1. - dot(vP, vP)))), vec3(-.45, .7, .55)));   // sassi e schegge: tondi, non dischi
  // forma 0 con alfa negativa: luce che si somma
  float A = abs(vTint.a) * a; colour = vec4(vTint.rgb * vShade * k * A, vTint.a < 0. ? 0. : A);
}`


// --- cielo: nuvole, sole, due file di monti; di notte le stelle ---
export const FULL_V = `out vec2 vP; void main() { vP = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(vP, 0, 1); }`
export const SKY_F = `${COMMON}${NOISE}
in vec2 vP; out vec4 colour; uniform vec3 aheadWay, rightWay, upWay; uniform vec3 dusk;   // buio, maltempo, deserto
float puffy(vec2 p) { return noise(p) * .5 + noise(p * 2.1 + 7.) * .26 + noise(p * 4.3 + 3.) * .15 + noise(p * 9.1) * .09; }
void main() {
  vec3 d = normalize(aheadWay + rightWay * vP.x + upWay * vP.y);
  vec3 high = mix(vec3(.23, .43, .71), vec3(.012, .02, .05), dusk.x); high = mix(high, haze * .72, dusk.y);
  float y = max(0., d.y);
  vec3 c = mix(haze, high, 1. - exp(-y * 7.));
  float s = max(0., dot(d, toSun)); c += sunColour * .09 * pow(s, 24.) * (1. - dusk.x);
  vec2 q = d.xz / (y + .3) * 3.2 + vec2(time * .012, time * .006); q += (noise(q * 2.) - .5) * .5;
  float cloud = puffy(q) + (noise(q * 19.) - .5) * .05, body = smoothstep(.5 - dusk.y * .2, .66 - dusk.y * .2, cloud), lit = clamp(.55 + (cloud - puffy(q + toSun.xz * .3)) * 2.4, 0., 1.);
  c = mix(c, mix(haze * .82, mix(haze, vec3(1.), 1. - dusk.x), lit), body * .9 * smoothstep(.0, .05, y));
  if (dusk.x > .3) { vec2 g = d.xz / (y + .4) * 90.; c += step(.993, hash(floor(g))) * smoothstep(.45, .1, length(fract(g) - .5)) * (dusk.x - .3) * (1. - body) * smoothstep(.02, .12, y); }
  // monti: creste spezzate, versanti al sole e all'ombra, neve in cima
  // da un punto alto il terreno finisce sotto l'orizzonte: i monti lontani scendono fin lì, senza una striscia vuota
  vec2 a = normalize(d.xz); float down = d.y + min(.3, eye.y / max(1., far.y) * .8);
  for (int i = 0; i < 2; i++) {
    float k = float(i); vec2 w = a * (9. + k * 5.) + 20. + k * 9.;
    float peak = 1. - abs(noise(w) * 2. - 1.), rough = 1. - abs(noise(w * 3.7) * 2. - 1.), fine = noise(w * 13.);
    float top = (.05 - k * .018) * (.3 + .75 * peak + .3 * rough + .12 * fine), up = down / max(.001, top);
    float side = noise(w * 9. + up * vec2(2.2, -1.6)) * .6 + noise(w * 27. - up * vec2(3., 5.)) * .4;
    vec3 rock = mix(vec3(.33, .37, .42), vec3(.56, .55, .53), smoothstep(.35, .65, side));
    rock = mix(rock, vec3(.9, .92, .95), smoothstep(.62, .8, up + (side - .5) * .5) * smoothstep(.03, .045, top) * (1. - dusk.z)); rock *= mix(vec3(1), vec3(1.25, .98, .72), dusk.z);
    vec3 m = mix(rock * mix(vec3(1), vec3(.16, .2, .32), dusk.x), haze, .5 - k * .12 + .42 * smoothstep(.45, 0., up));
    c = mix(c, m, smoothstep(top + .0012, top - .0012, down));
  }
  colour = vec4(down < 0. ? haze : mix(haze, c, smoothstep(0., .012, down)), 1);
}`

// --- ritocchi finali ---
const DEEP = `uniform sampler2D deep; uniform vec4 lens; uniform float shift;
float away(vec2 q) { return lens.w / (textureLod(deep, q, 0.).r * 2. - 1. + lens.z); }
// il punto è quello del centro della casella letta: altrimenti, a misure diverse, i piani si rigano d'ombra
vec3 place(vec2 o) { vec2 n = vec2(textureSize(deep, 0)), q = (floor(o * n) + .5) / n; return vec3((q * 2. - 1. + vec2(0, shift)) * lens.xy, -1.) * away(q); }
`
export const AO_F = `${DEEP}in vec2 vP; out vec4 colour;
void main() {
  vec2 e = 1. / vec2(textureSize(deep, 0)), q = (floor((vP * .5 + .5) / e + .01) + .5) * e; vec3 p = place(q);     // dal centro di una casella: sul confine i vicini si confondono
  // dei due vicini si prende quello sulla stessa superficie
  vec3 l = p - place(q - vec2(e.x, 0)), r = place(q + vec2(e.x, 0)) - p, b = p - place(q - vec2(0, e.y)), t = place(q + vec2(0, e.y)) - p;
  vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.283, sum = 0.;
  vec2 wide = .6 / (-p.z * lens.xy) * .5; wide = min(wide, vec2(.12));
  for (int i = 0; i < 10; i++) {
    float f = (float(i) + .5) / 10., a = turn + float(i) * 2.4;
    vec3 v = place(q + vec2(cos(a), sin(a)) * wide * f) - p; float d = dot(v, v);
    sum += max(0., dot(v, n) - .012 - .0012 * -p.z) / (d + .02) * smoothstep(.5, .1, d);
  }
  colour = vec4(clamp(1. - sum * .055, 0., 1.));
}`
/** Toglie la grana alle ombre di contatto senza passare i bordi. */
export const SOFT_F = `${DEEP}in vec2 vP; out vec4 colour; uniform sampler2D shade;
void main() {
  vec2 q = vP * .5 + .5, h = 1. / vec2(textureSize(shade, 0)); float z = away(q), sum = 0., all = 0.;
  for (int i = 0; i < 16; i++) { vec2 k = q + (vec2(i & 3, i >> 2) - 1.5) * h; float w = 1. / (.02 + abs(away(k) - z) / z * 8.); sum += texture(shade, k).r * w; all += w; }
  colour = vec4(sum / all);
}`
export const GLOW_F = `in vec2 vP; out vec4 colour; uniform sampler2D image; uniform vec2 way; uniform float least;
void main() {
  vec2 q = vP * .5 + .5; vec3 c = vec3(0);
  if (least >= 0.) { vec2 e = 1. / vec2(textureSize(image, 0)); for (int i = 0; i < 4; i++) c += texture(image, q + (vec2(i & 1, i >> 1) * 2. - 1.) * e).rgb * .25; c *= smoothstep(least, least + .12, max(c.r, c.g)); }
  else for (int i = -6; i <= 6; i++) c += texture(image, q + way * float(i) * 1.5).rgb * exp(-float(i * i) * .075) * .155;
  colour = vec4(c, 1);
}`
export const LAST_F = `${DEEP}in vec2 vP; out vec4 colour; uniform sampler2D image, shade, glow; uniform float dusk, rich, crisp, enlarged; uniform vec2 far;
/** Ingrandimento bicubico (Catmull-Rom) in cinque letture: niente gradini quando si disegna in piccolo. */
vec3 smoothly(vec2 q) {
  vec2 n = vec2(textureSize(image, 0)), p = q * n, o = floor(p - .5) + .5, f = p - o;
  vec2 a = f * (-.5 + f * (1. - .5 * f)), b = 1. + f * f * (-2.5 + 1.5 * f), c = f * (.5 + f * (2. - 1.5 * f)), d = f * f * (-.5 + .5 * f), m = b + c;
  vec2 A = (o - 1.) / n, M = (o + c / m) / n, D = (o + 2.) / n;
  vec4 s = vec4(texture(image, M).rgb, 1) * m.x * m.y + vec4(texture(image, vec2(M.x, A.y)).rgb, 1) * m.x * a.y + vec4(texture(image, vec2(A.x, M.y)).rgb, 1) * a.x * m.y
    + vec4(texture(image, vec2(D.x, M.y)).rgb, 1) * d.x * m.y + vec4(texture(image, vec2(M.x, D.y)).rgb, 1) * m.x * d.y;
  return clamp(s.rgb / s.a, 0., 1.);
}
void main() {
  vec2 q = vP * .5 + .5, e = 1. / vec2(textureSize(image, 0)), h = 1. / vec2(textureSize(shade, 0));
  vec3 c = enlarged > 0. ? smoothly(q) : texture(image, q).rgb;
  vec3 near = (texture(image, q + vec2(e.x, 0)).rgb + texture(image, q - vec2(e.x, 0)).rgb + texture(image, q + vec2(0, e.y)).rgb + texture(image, q - vec2(0, e.y)).rgb) * .25;
  // nitidezza, mai molto oltre i punti vicini
  c = clamp(c + (c - near) * crisp, min(c, near) * .82, max(c, near) * 1.16 + .02);
  float z = away(q), sum = 0., all = 0.;
  if (rich > 0.) for (int i = 0; i < 4; i++) { vec2 k = q + (vec2(i & 1, i >> 1) - .5) * h; float w = 1. / (.02 + abs(away(k) - z) / z * 8.); sum += texture(shade, k).r * w; all += w; }
  else sum = all = 1.;
  c *= mix(vec3(.12, .13, .2), vec3(1), mix(1., sum / all, 1. - smoothstep(far.x, far.y, z)));
  if (rich > 0.) c += texture(glow, q).rgb * (.16 + .5 * dusk) * (1. - c);
  float l = dot(c, vec3(.3, .59, .11));
  c = mix(vec3(l), c, 1.08);
  c *= mix(vec3(.965, .985, 1.05), vec3(1.035, 1.005, .95), smoothstep(.1, .75, l));   // ombre fredde, luci calde
  c = mix(c, c * c * (3. - 2. * c), .12); c = pow(c, vec3(.9));
  c *= 1. - .2 * smoothstep(.55, 1.5, length(vP));
  colour = vec4(c, 1);
}`
