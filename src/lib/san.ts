const ES: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' }

/** Convierte notación algebraica inglesa a española: Nf3 -> Cf3. */
export function formatSan(san: string, notation: 'es' | 'en'): string {
  if (notation === 'en' || san.startsWith('O-O')) return san
  return san.replace(/[KQRBN]/g, (p) => ES[p])
}
