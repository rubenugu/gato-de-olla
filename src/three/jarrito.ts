import * as THREE from 'three'

export const RIM_Y = 1.72

/** Panza ancha, cuello corto y boca abierta, como los jarritos para café de olla. */
const OUTSIDE: [number, number][] = [
  [0, 0], [.56, 0], [.62, .03], [.64, .08], [.72, .16], [.93, .38], [1.06, .64], [1.09, .86], [1.03, 1.1],
  [.93, 1.28], [.885, 1.4], [.895, 1.53], [.94, 1.65], [.965, 1.71], [.95, 1.745],
]
const INSIDE: [number, number][] = [[.9, 1.735], [.865, 1.66], [.82, 1.5], [.82, 1.38], [.9, 1.1], [.9, .6], [.5, .2], [0, .16]]

/** Pinta el barro: engobe claro abajo, vidriado oscuro en la boca y flores a pincel. */
function paint() {
  const W = 2048, H = 1024
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d')!
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const base = c.createLinearGradient(0, 0, 0, H)
  base.addColorStop(0, '#3f190c'); base.addColorStop(.2, '#6e2c14'); base.addColorStop(.45, '#93421f'); base.addColorStop(.85, '#8a3b1b'); base.addColorStop(1, '#5e2611')
  c.fillStyle = base
  c.fillRect(0, 0, W, H)
  for (let i = 0; i < 2600; i++) {
    c.fillStyle = rnd() < .5 ? `rgba(40,14,6,${rnd() * .13})` : `rgba(226,140,86,${rnd() * .1})`
    c.beginPath()
    c.ellipse(rnd() * W, rnd() * H, 3 + rnd() * 34, 1 + rnd() * 4, 0, 0, 7)
    c.fill()
  }
  // Chorreado del vidriado
  c.fillStyle = 'rgba(38,14,7,.55)'
  c.beginPath()
  c.moveTo(0, 0)
  for (let x = 0; x <= W; x += 32) c.lineTo(x, 150 + Math.sin((x / W) * Math.PI * 18) * 16 + Math.sin((x / W) * Math.PI * 46) * 9)
  c.lineTo(W, 0)
  c.fill()

  const band = (y: number, w: number, color: string) => {
    c.strokeStyle = color
    c.lineWidth = w
    c.beginPath()
    for (let x = 0; x <= W; x += 16) c.lineTo(x, y + Math.sin((x / W) * Math.PI * 14) * 1.8)
    c.stroke()
  }
  band(286, 9, '#f3e3c3'); band(306, 4, '#e0a63a'); band(806, 9, '#f3e3c3'); band(786, 4, '#e0a63a')
  c.fillStyle = '#f3e3c3'
  for (let x = 0; x < W; x += 32) {
    for (const y of [262, 832]) {
      c.beginPath()
      c.arc(x + 16, y + rnd() * 3, 6 + rnd() * 1.5, 0, 7)
      c.fill()
    }
  }
  /** Pincelada en gota, como las que se hacen con pelo de perro en Guanajuato y Michoacán. */
  const stroke = (x: number, y: number, angle: number, len: number, w: number, color: string) => {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.fillStyle = color
    c.beginPath()
    c.moveTo(0, 0)
    c.bezierCurveTo(len * .3, -w, len * .85, -w, len, 0)
    c.bezierCurveTo(len * .85, w, len * .3, w, 0, 0)
    c.fill()
    c.restore()
  }
  const flower = (x: number, y: number, r: number, petals: string, center: string) => {
    for (let i = 0; i < 9; i++) stroke(x, y, (i / 9) * Math.PI * 2 + .1, r * (.94 + rnd() * .12), r * .23, petals)
    for (let i = 0; i < 9; i++) stroke(x, y, (i / 9) * Math.PI * 2 + .1, r * .55, r * .06, 'rgba(120,40,20,.5)')
    c.fillStyle = center
    c.beginPath()
    c.arc(x, y, r * .25, 0, 7)
    c.fill()
    c.fillStyle = '#6b2410'
    for (let i = 0; i < 7; i++) {
      c.beginPath()
      c.arc(x + Math.cos(i) * r * .13, y + Math.sin(i) * r * .13, r * .03, 0, 7)
      c.fill()
    }
  }
  const step = W / 5
  for (let i = 0; i < 5; i++) {
    const x = step * (i + .5), y = 545
    c.strokeStyle = '#7fa05a'
    c.lineWidth = 8
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(x - step / 2, y + 55)
    c.bezierCurveTo(x - step * .3, y - 90, x - step * .15, y + 130, x, y)
    c.bezierCurveTo(x + step * .15, y - 130, x + step * .3, y + 90, x + step / 2, y + 55)
    c.stroke()
    for (const [dx, dy, a] of [[-.36, -6, -2.1], [-.3, 32, 1.4], [-.22, 60, -1.2], [.22, -66, 1.9], [.3, -20, -1.1], [.38, 36, 1.2]]) {
      stroke(x + dx * step, y + dy, a, 74, 17, i % 2 ? '#8fb067' : '#76994f')
    }
    flower(x, y, 128, '#f7ead0', '#e3a332')
    flower(x + step / 2, y + 62, 58, '#e9a63c', '#f7ead0')
    flower(x + step / 2 - 12, y - 128, 34, '#dc6f4a', '#f7ead0')
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.anisotropy = 8
  return map
}

export function jarrito(): THREE.Group {
  const g = new THREE.Group()
  const curve = new THREE.CatmullRomCurve3([...OUTSIDE, ...INSIDE].map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal')
  const pts = curve.getPoints(130).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y))
  const geo = new THREE.LatheGeometry(pts, 96)
  // La textura se reparte por altura para que las flores no se estiren en la panza.
  const pos = geo.getAttribute('position'), uv = geo.getAttribute('uv')
  const wobble = (a: number, y: number) => 1 + Math.sin(a * 2 + y * 2) * .006 + Math.sin(a * 3 - y * 5) * .004
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    // Hecho a mano: nunca es un círculo perfecto.
    const k = wobble(Math.atan2(z, x), y)
    pos.setXYZ(i, x * k, y, z * k)
    uv.setY(i, y / 1.76)
  }
  geo.computeVertexNormals()
  const clay = new THREE.MeshPhysicalMaterial({ map: paint(), roughness: .5, clearcoat: .85, clearcoatRoughness: .2, side: THREE.DoubleSide })
  const pot = new THREE.Mesh(geo, clay)
  // La costura de la textura queda atrás y una flor grande al frente.
  pot.rotation.y = Math.PI
  pot.castShadow = pot.receiveShadow = true
  g.add(pot)

  const arc = new THREE.CatmullRomCurve3([[.9, 1.44], [1.12, 1.52], [1.4, 1.4], [1.5, 1.1], [1.38, .78], [1.16, .6], [.99, .56]].map(([x, y]) => new THREE.Vector3(x, y, 0)))
  const handle = new THREE.Mesh(new THREE.TubeGeometry(arc, 48, .105, 16), new THREE.MeshPhysicalMaterial({ color: 0x74300f, roughness: .5, clearcoat: .85, clearcoatRoughness: .22 }))
  handle.scale.z = 1.35
  handle.rotation.y = -.42
  handle.castShadow = handle.receiveShadow = true
  g.add(handle)

  // Sombra de contacto sobre la mesa
  const s = document.createElement('canvas')
  s.width = s.height = 256
  const c = s.getContext('2d')!
  const grad = c.createRadialGradient(128, 128, 30, 128, 128, 126)
  grad.addColorStop(0, 'rgba(45,22,10,.62)'); grad.addColorStop(.5, 'rgba(45,22,10,.26)'); grad.addColorStop(1, 'rgba(45,22,10,0)')
  c.fillStyle = grad
  c.fillRect(0, 0, 256, 256)
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(s), transparent: true, depthWrite: false }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(.16, .004, .02)
  g.add(shadow)
  return g
}
