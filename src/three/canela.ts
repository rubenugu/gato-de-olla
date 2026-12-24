import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Mood } from '../components/Cat'
import { jarrito, RIM_Y } from './jarrito'
import { fur, light, setFurQuality } from './pelaje'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(0, Math.min(1, .5 + (.5 * (b - a)) / k))
  return b + (a - b) * h - k * h * (1 - h)
}
const ball = (p: THREE.Vector3, x: number, y: number, z: number, rx: number, ry = rx, rz = rx) => {
  const a = (p.x - x) / rx, b = (p.y - y) / ry, c = (p.z - z) / rz
  return (Math.sqrt(a * a + b * b + c * c) - 1) * Math.min(rx, ry, rz)
}

/** Lanza un rayo desde el centro en cada dirección y pone el vértice donde toca la figura. */
function sculpt(shape: (p: THREE.Vector3) => number, center: THREE.Vector3, detail: number, reach = 2): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, detail)
  ico.deleteAttribute('uv')
  ico.deleteAttribute('normal')
  const geo = mergeVertices(ico, 1e-5)
  const pos = geo.getAttribute('position')
  const d = V(), p = V()
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize()
    let lo = 0, hi = reach
    for (let k = 0; k < 26; k++) {
      const mid = (lo + hi) / 2
      if (shape(p.copy(d).multiplyScalar(mid).add(center)) < 0) lo = mid
      else hi = mid
    }
    p.copy(d).multiplyScalar(lo).add(center)
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  geo.computeVertexNormals()
  return geo
}

const EYE = { x: .262, y: .01, z: .405, r: .212 }

function headShape(p: THREE.Vector3): number {
  const q = V(Math.abs(p.x), p.y, p.z)
  let d = ball(q, 0, .1, -.02, .69, .585, .6)
  d = smin(d, ball(q, .33, -.13, .2, .33, .29, .33), .14)
  d = smin(d, ball(q, 0, -.06, .47, .15, .2, .2), .12)
  d = smin(d, ball(q, .095, -.225, .555, .145, .115, .135), .06)
  d = smin(d, ball(q, 0, -.335, .47, .13, .09, .13), .07)
  // Cuenca del ojo
  const socket = ball(q, EYE.x, EYE.y, EYE.z + .12, .185, .18, .17)
  return -smin(-d, socket, .06)
}

function ear(): THREE.BufferGeometry {
  const side = (inner: boolean) => {
    const g = new THREE.PlaneGeometry(1, 1, 22, 26)
    const pos = g.getAttribute('position')
    const edge = new Float32Array(pos.count), inside = new Float32Array(pos.count)
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) * 2, v = pos.getY(i) + .5
      const w = .345 * Math.pow(1 - Math.pow(v, 1.55), .72) + .012
      const cup = .17 * (1 - u * u) * (1 - v * .55)
      const thick = .03 * (1 - u * u) * (1 - v)
      pos.setXYZ(i, u * w, v * .66, -cup + (inner ? thick : -thick) - v * v * .05)
      edge[i] = Math.max(Math.abs(u), v)
      inside[i] = inner ? 1 : 0
    }
    if (!inner) {
      const idx = g.getIndex()!
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i)
        idx.setX(i, idx.getX(i + 1))
        idx.setX(i + 1, a)
      }
    }
    g.computeVertexNormals()
    g.setAttribute('orilla', new THREE.BufferAttribute(edge, 1))
    g.setAttribute('interior', new THREE.BufferAttribute(inside, 1))
    return g
  }
  return mergeGeometries([side(true), side(false)])
}

function eyeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uPupil: { value: .5 }, ...light },
    vertexShader: `varying vec3 vP, vN, vV; void main() { vP = normalize(position); vec4 w = modelMatrix * vec4(position, 1.);
      vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uPupil; uniform vec3 uKey; varying vec3 vP, vN, vV;
      float h(float n) { return fract(sin(n) * 43758.5); }
      void main() {
        vec2 q = vP.xy; float r = length(q), a = atan(q.y, q.x);
        float fib = h(floor(a * 38.)) * .5 + h(floor(a * 91.)) * .5;
        vec3 iris = mix(vec3(.93, .58, .15), vec3(.55, .42, .10), smoothstep(.34, .78, r + (fib - .5) * .16));
        iris *= .72 + .38 * fib;
        // La córnea junta luz del lado contrario a la lámpara
        iris *= 1. + .75 * clamp(-dot(q, normalize(uKey.xy)) , 0., 1.);
        iris = mix(iris, vec3(.10, .065, .03), smoothstep(.76, .92, r));
        float px = mix(.13, .60, uPupil), py = mix(.52, .64, uPupil);
        float pupil = smoothstep(1.06, .94, length(vec2(q.x / px, q.y / py)));
        vec3 col = vP.z < 0. ? vec3(.05) : mix(iris, vec3(.012, .01, .012), pupil);
        vec3 n = normalize(vN), v = normalize(vV);
        col *= .62 + .5 * clamp(dot(n, uKey) * .5 + .5, 0., 1.);
        vec3 half1 = normalize(uKey + v);
        col += vec3(1., .98, .94) * smoothstep(.972, .984, dot(n, half1));
        col += vec3(.75, .86, 1.) * .16 * smoothstep(.985, .994, dot(n, normalize(normalize(vec3(.62, -.12, .75)) + v)));
        col += vec3(.55, .66, .82) * .32 * pow(1. - clamp(dot(n, v), 0., 1.), 3.);
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
      }`,
  })
}

function whisker(from: THREE.Vector3, to: THREE.Vector3, sag: number, width: number) {
  const mid = from.clone().lerp(to, .55).add(V(0, sag, .05))
  const g = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, mid, to), 18, width, 5)
  const pos = g.getAttribute('position')
  // Se adelgaza hacia la punta.
  const curve = new THREE.QuadraticBezierCurve3(from, mid, to)
  for (let i = 0; i <= 18; i++) {
    const c = curve.getPointAt(i / 18)
    for (let k = 0; k <= 5; k++) {
      const j = i * 6 + k
      const s = 1 - (i / 18) * .85
      pos.setXYZ(j, c.x + (pos.getX(j) - c.x) * s, c.y + (pos.getY(j) - c.y) * s, c.z + (pos.getZ(j) - c.z) * s)
    }
  }
  return g
}

interface Pose {
  rise: number; pitch: number; roll: number; yaw: number; up: number; low: number; pupil: number
  ear: number; mouth: number; gx: number; gy: number; paw: number
}
const POSES: Record<Mood, Pose> = {
  dormido: { rise: -.3, pitch: .1, roll: .16, yaw: 0, up: 1, low: .5, pupil: .3, ear: .12, mouth: 0, gx: 0, gy: 0, paw: 0 },
  contento: { rise: 0, pitch: -.04, roll: -.07, yaw: 0, up: .08, low: .1, pupil: .66, ear: 0, mouth: 0, gx: 0, gy: 0, paw: 0 },
  pensando: { rise: -.03, pitch: -.05, roll: .24, yaw: .12, up: .15, low: .05, pupil: .45, ear: -.05, mouth: 0, gx: .35, gy: .35, paw: 1 },
  sorpresa: { rise: .1, pitch: -.12, roll: 0, yaw: 0, up: -.12, low: -.08, pupil: 1, ear: -.14, mouth: 1, gx: 0, gy: 0, paw: 0 },
  triste: { rise: -.1, pitch: .17, roll: -.1, yaw: -.08, up: .2, low: .02, pupil: .85, ear: .62, mouth: 0, gx: 0, gy: -.35, paw: 0 },
}

/** Resorte amortiguado: da peso a los movimientos sin depender de una biblioteca. */
class Spring {
  v = 0
  constructor(public x: number, private k = 90, private c = 13) {}
  step(target: number, dt: number) {
    this.v += ((target - this.x) * this.k - this.v * this.c) * dt
    this.x += this.v * dt
    return this.x
  }
}

export class Canela {
  readonly canvas = document.createElement('canvas')
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(24, 1, .1, 30)
  private cat = new THREE.Group()
  private head = new THREE.Group()
  private body: THREE.Object3D
  private paws: THREE.Group[] = []
  private ears: THREE.Group[] = []
  private eyes: { ball: THREE.Mesh; up: THREE.Object3D; low: THREE.Object3D }[] = []
  private mouth: THREE.Mesh
  private eyeMat = eyeMaterial()
  private mood: Mood = 'contento'
  private lift = 1
  private gaze: { x: number; y: number; until: number } | null = null
  private springs: Record<keyof Pose, Spring>
  private time = 0
  private blinkAt = 2
  private blink = 0
  private twitchAt = 3
  private twitch = [0, 0]
  private nod = 0
  private last = 0
  private frame = 0
  private visible = true
  private observer: IntersectionObserver
  private still = matchMedia('(prefers-reduced-motion: reduce)')

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture
    this.scene.environmentIntensity = .55
    pmrem.dispose()

    const key = new THREE.DirectionalLight(0xfff1dc, 2.3)
    key.position.copy(light.uKey.value).multiplyScalar(6).add(V(0, 1.6, 0))
    key.target.position.set(0, 1.4, 0)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.radius = 6
    key.shadow.bias = -.002
    Object.assign(key.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 1, far: 12 })
    this.scene.add(key, key.target, new THREE.HemisphereLight(0xdfe9ff, 0x9a6a45, .55))

    this.scene.add(jarrito())
    this.buildHead()
    this.mouth = this.head.getObjectByName('boca') as THREE.Mesh

    const bodyGeo = sculpt((p) => smin(ball(p, 0, -.35, -.06, .66, .75, .58), ball(p, 0, .1, .0, .44, .4, .42), .2), V(0, -.2, 0), 16)
    this.body = fur(bodyGeo, { part: 'cuerpo', shells: 18, density: 46, gravity: .9 }, () => ({ len: .16, comb: V(0, -1, .1) }))
    this.body.position.set(0, -.52, -.1)
    this.cat.add(this.body, this.head)
    this.scene.add(this.cat)

    for (const s of [-1, 1]) {
      const g = new THREE.Group()
      const shape = (p: THREE.Vector3) => {
        let d = ball(p, 0, .02, -.03, .165, .125, .2)
        for (const [x, z] of [[-.1, .1], [-.036, .145], [.036, .145], [.1, .1]]) d = smin(d, ball(p, x, -.035, z, .058, .07, .068), .022)
        return smin(d, ball(p, 0, -.16, -.3, .14, .22, .14), .12)
      }
      g.add(fur(sculpt(shape, V(0, 0, -.04), 13, 1), { part: 'pata', shells: 10, density: 78, gravity: .7 }, () => ({ len: .04, comb: V(0, -.3, 1) })))
      g.position.set(s * .44, RIM_Y + .075, .83)
      g.rotation.set(.34, s * .3, 0)
      this.paws.push(g)
      this.scene.add(g)
    }

    this.springs = Object.fromEntries(Object.entries(POSES.contento).map(([k, v]) => [k, new Spring(v)])) as Canela['springs']
    for (const k of ['up', 'low'] as const) this.springs[k] = new Spring(0, 260, 26)
    for (const k of ['gx', 'gy'] as const) this.springs[k] = new Spring(0, 160, 22)
    this.camera.position.set(0, 2.45, 8.6)
    this.camera.lookAt(0, 1.62, 0)
    this.observer = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting
      this.run()
    })
    this.observer.observe(this.canvas)
    document.addEventListener('visibilitychange', () => this.run())
    this.still.addEventListener('change', () => this.run())
  }

  private buildHead() {
    const comb = V()
    const headGeo = sculpt(headShape, V(0, 0, 0), 26)
    this.head.add(fur(headGeo, { part: 'cabeza', shells: 26, density: 62, gravity: .85 }, (p) => {
      const ax = Math.abs(p.x)
      const eye = Math.hypot(ax - EYE.x, p.y - EYE.y)
      const face = THREE.MathUtils.smoothstep(p.z, .25, .62)
      let len = THREE.MathUtils.lerp(.105, .03, face)
      len += .085 * THREE.MathUtils.smoothstep(ax, .4, .62) * THREE.MathUtils.smoothstep(-p.y, -.2, .15)
      if (p.z > .2) len *= THREE.MathUtils.clamp((eye - .1) / .14, .16, 1)
      len *= THREE.MathUtils.clamp(Math.hypot(p.x, p.y + .1, p.z - .68) / .16, .2, 1)
      // El pelo nace en la nariz y se abre hacia atrás.
      comb.set(p.x * 1.3, (p.y + .1) * .9 - (p.y < -.1 ? .5 : 0), -.75).normalize()
      return { len, comb: comb.clone() }
    }))

    const lidGeo = (up: boolean) => {
      const g = new THREE.SphereGeometry(EYE.r * 1.045, 30, 14, 0, Math.PI * 2, up ? 0 : Math.PI / 2, Math.PI / 2)
      g.deleteAttribute('uv')
      return g
    }
    for (const s of [-1, 1]) {
      const socket = new THREE.Group()
      socket.position.set(s * EYE.x, EYE.y, EYE.z)
      socket.rotation.set(-.02, s * .3, s * -.13)
      const eye = new THREE.Mesh(new THREE.SphereGeometry(EYE.r, 40, 30), this.eyeMat)
      const lid = (up: boolean) => {
        const g = new THREE.Group()
        g.add(fur(lidGeo(up), { part: 'parpado', shells: 6, density: 90 }, () => ({ len: .016, comb: V(0, up ? 1 : -1, 0) })))
        // Borde oscuro del párpado
        const edge = new THREE.Mesh(new THREE.TorusGeometry(EYE.r * 1.04, .011, 8, 48), new THREE.MeshStandardMaterial({ color: 0x3a1a10, roughness: .5 }))
        edge.rotation.x = Math.PI / 2
        g.add(edge)
        return g
      }
      const up = lid(true), low = lid(false)
      socket.add(eye, up, low)
      this.head.add(socket)
      this.eyes.push({ ball: eye, up, low })

      const e = new THREE.Group()
      e.add(fur(ear(), { part: 'oreja', shells: 14, density: 60, gravity: .7 }, (p) => ({
        len: .035 + .085 * THREE.MathUtils.smoothstep(.3 - p.y, 0, .3), comb: V(-p.x * 2, .8, .5),
      })))
      e.position.set(s * .4, .47, -.02)
      this.ears.push(e)
      this.head.add(e)
    }

    const nose = new THREE.SphereGeometry(1, 28, 20)
    const np = nose.getAttribute('position')
    for (let i = 0; i < np.count; i++) {
      const y = np.getY(i)
      // Triángulo suave: ancho arriba, angosto abajo.
      np.setXYZ(i, np.getX(i) * .078 * (1 + y * .42), y * .05, np.getZ(i) * .05)
    }
    nose.computeVertexNormals()
    const noseMesh = new THREE.Mesh(nose, new THREE.MeshPhysicalMaterial({ color: 0xd9786c, roughness: .42, clearcoat: .55, clearcoatRoughness: .35 }))
    noseMesh.position.set(0, -.115, .688)
    this.head.add(noseMesh)

    const ink = new THREE.MeshStandardMaterial({ color: 0x54281c, roughness: .8 })
    const curve = (pts: THREE.Vector3[]) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, .0085, 6), ink)
    this.head.add(curve([V(0, -.155, .712), V(0, -.2, .708), V(0, -.235, .692)]))
    for (const s of [-1, 1]) this.head.add(curve([V(0, -.235, .692), V(s * .045, -.283, .70), V(s * .11, -.3, .682), V(s * .165, -.28, .64)]))
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), new THREE.MeshPhysicalMaterial({ color: 0x8c2f33, roughness: .5, clearcoat: .4 }))
    mouth.name = 'boca'
    mouth.position.set(0, -.315, .612)
    this.head.add(mouth)

    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .45, transparent: true, opacity: .88 })
    for (const s of [-1, 1]) {
      for (const [y, up, reach] of [[-.17, .12, .72], [-.2, .02, .78], [-.23, -.09, .74], [-.255, -.2, .62]]) {
        this.head.add(new THREE.Mesh(whisker(V(s * .17, y, .63), V(s * (.17 + reach), y + up, .42), .05, .0055), white))
      }
      for (const [x, tilt] of [[.2, .06], [.26, .15]]) this.head.add(new THREE.Mesh(whisker(V(s * x, .23, .54), V(s * (x + tilt), .56, .62), .03, .004), white))
    }
  }

  /** `rise` va de 0 a 1: cuánto se asoma del jarrito. */
  set(mood: Mood, rise: number) {
    if (mood !== this.mood) {
      // Un brinco corto para que el cambio se note aunque no la estés viendo de frente.
      this.springs.rise.v += mood === 'sorpresa' ? 3.4 : mood === 'contento' ? 1.7 : -.4
      if (mood === 'contento') this.nod = 1
      this.blink = 1
    }
    this.mood = mood
    this.lift = rise
    this.run()
  }

  /** Mira un punto de la pantalla, por ejemplo la casilla de la última jugada. */
  lookAt(clientX: number, clientY: number, seconds = 2.6) {
    const box = this.canvas.getBoundingClientRect()
    const clamp = (v: number) => Math.max(-1, Math.min(1, v))
    this.gaze = {
      x: clamp((clientX - box.left - box.width / 2) / 320), y: clamp(-(clientY - box.top - box.height * .4) / 320),
      until: this.time + seconds,
    }
    this.run()
  }

  resize(size: number) {
    const ratio = Math.min(2, devicePixelRatio || 1)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(size, size)
    setFurQuality(size < 150 ? .62 : 1)
    this.draw()
  }

  private run() {
    cancelAnimationFrame(this.frame)
    if (!this.visible || document.hidden || !this.canvas.isConnected) return
    if (this.still.matches) {
      // Sin animaciones: salta directo a la pose final.
      for (let i = 0; i < 90; i++) this.step(1 / 30)
      return this.draw()
    }
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop)
      // 30 cuadros por segundo bastan y cuidan la batería.
      if (now - this.last < 32) return
      const dt = Math.min(.05, (now - this.last) / 1000)
      this.last = now
      this.step(dt)
      this.draw()
    }
    this.frame = requestAnimationFrame(loop)
  }

  step(dt: number) {
    const t = (this.time += dt)
    light.uTime.value = t
    const target = { ...POSES[this.mood] }
    const asleep = this.mood === 'dormido'
    target.rise += (this.lift - 1) * (asleep ? .06 : .4)
    if (this.gaze && t > this.gaze.until) this.gaze = null
    if (this.gaze && !asleep) {
      target.gx = this.gaze.x
      target.gy = this.gaze.y
      target.yaw = this.gaze.x * .5
      target.pitch = POSES[this.mood].pitch - this.gaze.y * .28
    } else if (!asleep) {
      target.yaw += Math.sin(t * .43) * .1 + Math.sin(t * .17 + 2) * .08
      target.gx += Math.sin(t * .31) * .2
    }
    if (this.nod > 0) {
      this.nod = Math.max(0, this.nod - dt * 1.4)
      target.pitch += Math.sin(this.nod * Math.PI * 4) * .12
    }
    if (t > this.blinkAt) {
      this.blink = 1
      this.blinkAt = t + 2 + Math.random() * 3.6
    }
    this.blink = Math.max(0, this.blink - dt * 6.5)
    const closed = Math.sin(Math.min(1, this.blink) * Math.PI)
    if (t > this.twitchAt) {
      this.twitch[Math.random() < .5 ? 0 : 1] = 1
      this.twitchAt = t + 1.6 + Math.random() * 4
    }
    target.up = Math.max(target.up, closed)
    target.low = Math.max(target.low, closed * .5)

    const s = {} as Pose
    for (const k of Object.keys(target) as (keyof Pose)[]) s[k] = this.springs[k].step(target[k], dt)
    const breath = Math.sin(t * (asleep ? 1.5 : 2.5)) * (asleep ? .028 : .012)
    this.cat.position.y = RIM_Y + .52 + s.rise + breath
    this.head.rotation.set(s.pitch, s.yaw, s.roll, 'YXZ')
    this.head.position.set(Math.sin(s.roll) * -.12, breath * .5, .04)
    this.body.scale.set(1 + breath * .6, 1, 1 + breath)
    this.eyeMat.uniforms.uPupil.value = Math.max(0, Math.min(1, s.pupil))
    this.eyes.forEach(({ ball: b, up, low }, i) => {
      b.rotation.set(-s.gy * .42, s.gx * .5 + (i ? -.3 : .3), 0)
      up.rotation.x = THREE.MathUtils.lerp(-1.02, 1.0, s.up)
      low.rotation.x = THREE.MathUtils.lerp(1.02, -.42, s.low)
    })
    this.ears.forEach((e, i) => {
      const side = i ? 1 : -1
      this.twitch[i] = Math.max(0, this.twitch[i] - dt * 3)
      const jerk = Math.sin(this.twitch[i] * Math.PI * 3) * this.twitch[i] * .2
      e.rotation.set(-.06 - s.ear * .5, side * (.32 + s.ear * .9 + jerk), side * (-.3 - s.ear * .85) + jerk * .5, 'ZYX')
    })
    const m = Math.max(0, s.mouth)
    this.mouth.scale.set(.012 + .058 * m, .004 + .062 * m, .05 + .03 * m)
    this.paws.forEach((p, i) => {
      const tap = i === 1 ? Math.max(0, Math.sin(t * 5.2)) * s.paw * .075 : 0
      const hide = Math.min(0, s.rise + .12) * .45
      p.position.y = RIM_Y + .075 + tap + hide * .25
      p.rotation.x = .34 - tap * 3
    })
  }

  draw() {
    this.renderer.render(this.scene, this.camera)
  }
}

let shared: Canela | null = null
/** Una sola escena para toda la app: el navegador limita cuántas puede haber. */
export const canela = () => (shared ??= new Canela())
