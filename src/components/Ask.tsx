import { useEffect, useRef, useState } from 'react'
import { Cat } from './Cat'

interface Question { text: string; yes: string; done: (ok: boolean) => void }
let show: (q: Question) => void = () => {}

/** Pregunta con el estilo de la app, en lugar del aviso del navegador. */
export const ask = (text: string, yes: string) => new Promise<boolean>((done) => show({ text, yes, done }))

export function AskHost() {
  const [q, setQ] = useState<Question | null>(null)
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    show = setQ
  }, [])
  useEffect(() => {
    if (!q) return
    box.current!.returnValue = ''
    box.current!.showModal()
  }, [q])
  if (!q) return null
  return (
    <dialog ref={box} className="ask" aria-labelledby="pregunta" onClose={() => {
      q.done(box.current!.returnValue === 'si')
      setQ(null)
    }}>
      <Cat mood="confundida" size={150} />
      <form method="dialog" className="panel">
        <p id="pregunta">{q.text}</p>
        <div className="row"><button className="btn quiet" autoFocus>Cancelar</button><button className="btn" value="si">{q.yes}</button></div>
      </form>
    </dialog>
  )
}
