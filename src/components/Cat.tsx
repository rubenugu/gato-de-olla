import { useEffect, useRef, useState } from 'react'

export type Mood = 'dormido' | 'contento' | 'pensando' | 'sorpresa' | 'triste'

/** Canela, la gata del café. `rise` (0 a 1) indica cuánto se asoma del jarrito y `watch` la casilla que mira. */
export function Cat({ mood = 'contento', rise = 1, size = 220, watch }: { mood?: Mood; rise?: number; size?: number; watch?: string }) {
  const box = useRef<HTMLDivElement>(null)
  // Mientras carga el 3D, o si el navegador no lo soporta, se ve una imagen fija del mismo ánimo.
  const [cat, setCat] = useState<import('../three/canela').Canela | null>(null)

  useEffect(() => {
    let gone = false
    let mounted: import('../three/canela').Canela | null = null
    import('../three/canela').then(({ canela }) => {
      if (gone || !box.current) return
      mounted = canela()
      box.current.append(mounted.canvas)
      setCat(mounted)
    }).catch(() => {})
    const node = box.current
    return () => {
      gone = true
      if (mounted && mounted.canvas.parentElement === node) mounted.canvas.remove()
    }
  }, [])

  useEffect(() => cat?.resize(size), [cat, size])
  useEffect(() => cat?.set(mood, rise), [cat, mood, rise])
  useEffect(() => {
    if (!cat || !watch) return
    const square = document.querySelector(`.board [data-square="${watch}"]`)?.getBoundingClientRect()
    if (square) cat.lookAt(square.left + square.width / 2, square.top + square.height / 2)
  }, [cat, watch, mood])

  return (
    <div className="cat" ref={box} style={{ width: size, height: size }} aria-hidden="true">
      {!cat && <img src={`./canela/${mood}.webp`} alt="" width={size} height={size} />}
    </div>
  )
}

export function Says({ mood, watch, children }: { mood: Mood; watch?: string; children: React.ReactNode }) {
  return (
    <div className="says">
      <Cat mood={mood} size={132} watch={watch} />
      <div className="bubble">{children}</div>
    </div>
  )
}
