type Sound = 'mover' | 'bien' | 'mal' | 'listo'
const NOTES: Record<Sound, [number, number][]> = {
  mover: [[320, 0.04]], bien: [[660, 0.08], [880, 0.14]], mal: [[240, 0.1], [190, 0.16]],
  listo: [[523, 0.09], [659, 0.09], [784, 0.18]],
}
let ctx: AudioContext | null = null

export function play(sound: Sound) {
  try {
    ctx ??= new AudioContext()
    let t = ctx.currentTime
    for (const [freq, len] of NOTES[sound]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.12, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + len)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + len)
      t += len * 0.85
    }
  } catch {
    // Sin audio disponible, la app sigue igual.
  }
}
