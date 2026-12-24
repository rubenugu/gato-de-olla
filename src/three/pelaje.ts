import * as THREE from 'three'

/**
 * Pelaje por capas: la misma malla se dibuja varias veces, cada una un poco más afuera, y en cada capa
 * solo quedan los puntos donde hay un pelo. `largo` y `peinado` van por vértice.
 */
const NOISE = /* glsl */ `
  float hash(vec3 p) { p = fract(p * .3183099 + vec3(.71, .113, .419)); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`

/** Cada parte pinta su propio dibujo atigrado a partir de la posición sobre la piel. */
export type Part = 'cabeza' | 'oreja' | 'cuerpo' | 'pata' | 'parpado'
const PATTERN: Record<Part, string> = {
  cabeza: /* glsl */ `
    float n = noise(p * 7.) - .5;
    float ax = abs(p.x);
    // Rayas de la frente, en forma de M
    float top = smoothstep(.2, .36, p.y);
    float m = smoothstep(.25, .75, sin(ax * 34. + n * 2.6 - 1.1 + p.y * 2.) * .5 + .5) * top * smoothstep(.5, .3, ax);
    // Rayas de las mejillas
    float side = smoothstep(.36, .52, ax) * smoothstep(.34, .2, p.y);
    float c = smoothstep(.5, .85, sin((p.y * 1. + ax * .55) * 30. + n * 3.) * .5 + .5) * side;
    // Línea que sale de la esquina del ojo
    float line = smoothstep(.035, .012, abs(p.y - .02 - (ax - .36) * .35)) * smoothstep(.36, .42, ax);
    col = mix(col, dark, clamp(m * .85 + c * .75 + line * .7, 0., 1.));
    float muzzle = smoothstep(.31, .19, length(vec3(ax - .07, (p.y + .27) * 1.05, (p.z - .58) * .7)) + n * .06);
    float chin = smoothstep(-.24, -.38, p.y + n * .08);
    float eye = smoothstep(.29, .22, length(vec2(ax - .262, p.y - .01)) + n * .04) * .72;
    float bridge = smoothstep(.09, .03, ax) * smoothstep(.2, .02, p.y) * smoothstep(-.12, -.02, p.y) * .25;
    col = mix(col, cream, clamp(max(max(muzzle, chin), eye) + bridge, 0., 1.));`,
  oreja: /* glsl */ `
    float inner = step(.5, vInner);
    col = mix(col, mix(vec3(.86, .50, .42), cream, smoothstep(.1, .75, h)), inner * smoothstep(1., .6, vEdge));
    col = mix(col, dark, (1. - inner) * smoothstep(.55, 1., vEdge) * .35);`,
  cuerpo: /* glsl */ `
    float n = noise(p * 6.) - .5;
    float bib = smoothstep(.42, .2, abs(p.x) + n * .14) * smoothstep(-.1, .15, p.z);
    col = mix(col, dark, smoothstep(.45, .8, sin(p.y * 24. + n * 4.) * .5 + .5) * .7);
    col = mix(col, cream, bib);`,
  pata: /* glsl */ `
    float n = noise(p * 14.) - .5;
    col = mix(col, dark, smoothstep(.6, .85, sin(p.z * 34. + n * 3.) * .5 + .5) * .55 * smoothstep(.06, -.04, p.z));
    col = mix(col, cream, smoothstep(-.02, .1, p.z + n * .06));`,
  parpado: 'col = mix(col, cream, .35);',
}

export interface FurOptions { part: Part; shells: number; density: number; gravity?: number }
const all: THREE.InstancedMesh[] = []

export const light = { uKey: { value: new THREE.Vector3(-.45, .75, .6).normalize() }, uTime: { value: 0 } }

export function furMaterial(o: FurOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uShells: { value: o.shells }, uDensity: { value: o.density }, uGravity: { value: o.gravity ?? .5 }, uPuff: { value: 1 }, ...light },
    vertexShader: /* glsl */ `
      attribute float largo; attribute vec3 peinado; attribute float interior; attribute float orilla;
      uniform float uShells, uGravity, uTime, uPuff;
      varying vec3 vBase, vNormalW, vView; varying float vH, vInner, vEdge, vLen;
      void main() {
        float h = float(gl_InstanceID) / max(1., uShells - 1.);
        vBase = position; vH = h; vInner = interior; vEdge = orilla; vLen = largo;
        vec3 n = normalize(normal);
        vec3 comb = peinado - n * dot(peinado, n);
        vec3 sway = vec3(sin(uTime * 1.3 + position.y * 5.), 0., cos(uTime * 1.1 + position.x * 5.)) * .04;
        vec3 pos = position + (n * h + (comb * uGravity + sway) * h * h) * largo * uPuff;
        vec4 world = modelMatrix * vec4(pos, 1.);
        vNormalW = normalize(mat3(modelMatrix) * normalize(n + comb * h * .55));
        vView = normalize(cameraPosition - world.xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uKey; uniform float uDensity;
      varying vec3 vBase, vNormalW, vView; varying float vH, vInner, vEdge, vLen;
      ${NOISE}
      void main() {
        vec3 p = vBase; float h = vH;
        vec3 q = p * uDensity;
        // Mechones: grupos de pelos que se juntan en la punta
        float clump = noise(p * uDensity * .22);
        vec3 cell = floor(q), f = fract(q) - .5;
        float r = hash(cell);
        float tall = mix(.45, 1., r) * mix(.72, 1.1, clump);
        if (h > .02 && (h > tall || length(f) > mix(.78, .16, h / tall))) discard;
        vec3 col = mix(vec3(.80, .39, .115), vec3(.93, .56, .22), noise(p * 5.) * .6 + r * .4);
        vec3 dark = vec3(.50, .185, .045), cream = vec3(.985, .915, .80);
        { ${PATTERN[o.part]} }
        col *= mix(.86, 1.1, r);
        vec3 n = normalize(vNormalW);
        float wrap = clamp(dot(n, uKey) * .6 + .45, 0., 1.);
        float fill = clamp(dot(n, normalize(vec3(.8, .1, .5))) * .5 + .5, 0., 1.);
        float occ = mix(.40, 1.06, pow(h, .75));
        occ = mix(occ, 1., smoothstep(.03, .0, vLen) * .7);
        vec3 lit = col * (wrap * vec3(1.06, .99, .90) + fill * vec3(.24, .27, .33) + .10) * occ;
        float rim = pow(1. - clamp(dot(n, vView), 0., 1.), 3.);
        lit += col * rim * .38 * h;
        gl_FragColor = vec4(lit, 1.);
        #include <colorspace_fragment>
      }`,
  })
}

/** `field` da el largo del pelo y hacia dónde está peinado en cada punto de la piel. */
export function fur(geo: THREE.BufferGeometry, o: FurOptions, field: (p: THREE.Vector3) => { len: number; comb: THREE.Vector3 }): THREE.InstancedMesh {
  const pos = geo.getAttribute('position')
  const len = new Float32Array(pos.count), comb = new Float32Array(pos.count * 3)
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    const f = field(v.fromBufferAttribute(pos, i))
    len[i] = f.len
    f.comb.toArray(comb, i * 3)
  }
  geo.setAttribute('largo', new THREE.BufferAttribute(len, 1))
  geo.setAttribute('peinado', new THREE.BufferAttribute(comb, 3))
  for (const name of ['interior', 'orilla']) {
    if (!geo.getAttribute(name)) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(pos.count), 1))
  }
  const mesh = new THREE.InstancedMesh(geo, furMaterial(o), o.shells)
  const identity = new THREE.Matrix4()
  for (let i = 0; i < o.shells; i++) mesh.setMatrixAt(i, identity)
  mesh.frustumCulled = false
  mesh.userData.shells = o.shells
  all.push(mesh)
  return mesh
}

/** Menos capas cuando se ve chica o el aparato es lento. */
export function setFurQuality(q: number) {
  for (const m of all) {
    m.count = Math.max(4, Math.round(m.userData.shells * q))
    ;(m.material as THREE.ShaderMaterial).uniforms.uShells.value = m.count
  }
}
