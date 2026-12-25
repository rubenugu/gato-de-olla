import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import '../escenas/escenas.css'
import cargando from '../escenas/cargando.html?raw'
import ensalada from '../escenas/ensalada.html?raw'
import ganas from '../escenas/ganas.html?raw'
import nerd from '../escenas/nerd.html?raw'
import penosa from '../escenas/penosa.html?raw'
import pierdes from '../escenas/pierdes.html?raw'
import punito from '../escenas/punito.html?raw'
import type { Color } from '../lib/types'

/** Dibujos con movimiento: el HTML y el recorte que se ve (x, y, ancho, alto). */
const SCENES = {
  cargando: [cargando, 0, 62, 480, 480], ensalada: [ensalada, 65, 130, 372, 372], penosa: [penosa, 64, 160, 372, 372],
  punito: [punito, 0, 70, 480, 530], nerd: [nerd, 0, 15, 480, 400], ganas: [ganas, 0, 66, 800, 534], pierdes: [pierdes, 0, 110, 720, 650],
} as const
type SceneName = keyof typeof SCENES

export type Mood = 'contento' | 'dormido' | 'pensando' | 'triste' | 'sorpresa' | 'celebra' | 'confundida' | 'fascinada'
  | 'cargando' | 'ensalada' | 'penosa' | 'nerd'

/** `king` es el color del rey que Canela tira. */
export function Scene({ name, label, king }: { name: SceneName; label?: string; king?: Color }) {
  const [html, x, y, w, h] = SCENES[name]
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  useLayoutEffect(() => {
    const node = box.current!
    const fit = () => setScale(node.clientWidth / w)
    fit()
    const watcher = new ResizeObserver(fit)
    watcher.observe(node)
    return () => watcher.disconnect()
  }, [w])
  return (
    <div className="scene" ref={box} role={label ? 'img' : undefined} aria-label={label} style={{ aspectRatio: `${w} / ${h}` }}>
      <div style={{ width: Math.max(x + w, 480), height: Math.max(y + h, 600), transform: `scale(${scale}) translate(${-x}px, ${-y}px)` }}
        dangerouslySetInnerHTML={{ __html: king === 'w' ? html.replace('./canela/rey.webp', './piezas/wK.webp') : html }} />
    </div>
  )
}

/** Canela, la gata del café. `rise` (0 a 1) indica cuánto se asoma del jarrito y `watch` la casilla que mira. */
export function Cat({ mood = 'contento', rise = 1, size = 220, watch }: { mood?: Mood; rise?: number; size?: number; watch?: string }) {
  return (
    <div className="cat" style={{ width: size, height: size }} aria-hidden="true">
      {mood === 'contento' ? <Awake rise={rise} watch={watch} />
        : mood in SCENES ? <Scene name={mood as SceneName} />
        : <img src={`./canela/${mood}.webp`} alt="" />}
    </div>
  )
}

const layer = (name: string, className?: string) => <img className={className} src={`./canela/${name}.webp`} alt="" />

/** Contenta va por capas: parpadea, mueve las orejas y sigue la jugada con los ojos. */
function Awake({ rise, watch }: { rise: number; watch?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [look, setLook] = useState('')
  useEffect(() => {
    const square = watch && document.querySelector(`.board [data-square="${watch}"]`)?.getBoundingClientRect()
    if (!square || !box.current) return setLook('')
    const me = box.current.getBoundingClientRect()
    const angle = Math.atan2(square.top - me.top - me.height * 0.1, square.left - me.left - me.width * 0.35)
    setLook(`translate(${(Math.cos(angle) * 1.6).toFixed(2)}%, ${(Math.sin(angle) * 1.4).toFixed(2)}%)`)
  }, [watch])
  return (
    <div className="awake" ref={box}>
      {layer('atras')}{layer('cuerpo')}
      <div style={{ transform: `translateY(${(1 - rise) * 22}%)` }}>
        {layer('oi', 'ear')}{layer('od')}{layer('cabc')}
        <div style={{ transform: look }}>{layer('iris')}</div>
        {layer('parp', 'blink')}{layer('bocac')}
      </div>
      {layer('frente')}{layer('patai')}{layer('patad')}
    </div>
  )
}

export function Says({ mood, watch, children }: { mood: Mood; watch?: string; children: React.ReactNode }) {
  return (
    <div className="says">
      <Cat mood={mood} size={132} watch={watch} />
      <div className="bubble" role="status">{children}</div>
    </div>
  )
}

const ENDINGS = {
  ganas: 'Canela flota en su jarrito mientras la cocina se inunda de café, y dice: todo bien',
  punito: 'Canela, enojada, se toma una selfie con el puño en alto',
  pierdes: 'Canela tira a tu rey de la mesa a golpecitos',
}

/** Canela entre hojas y, abajo, una hoja de papel rasgado con el contenido. */
export function Hero({ mood = 'contento', rise, tone = 'crema', party, scene, king, children }: {
  mood?: Mood; rise?: number; tone?: 'crema' | 'noche'; party?: boolean; scene?: keyof typeof ENDINGS; king?: Color; children: React.ReactNode
}) {
  return (
    <section className={`hero${scene ? ' with-scene' : ''}`}>
      {party && <div className="picado" />}
      <div className="stage">{scene
        ? <Scene name={scene} king={king} label={ENDINGS[scene]} />
        : <Cat mood={mood} rise={rise} size={340} />}</div>
      <div className={`sheet-paper ${tone}`}>{children}</div>
    </section>
  )
}
