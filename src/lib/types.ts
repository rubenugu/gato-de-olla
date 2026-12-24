export type Color = 'w' | 'b'
export type Outcome = 'win' | 'loss' | 'draw'
export type EngineKind = 'lite' | 'full'
export type Phase = 'apertura' | 'medio' | 'final'

export interface Game {
  id: string
  source: 'chesscom' | 'pgn' | 'local'
  pgn: string
  /** Segundos desde epoch */
  endTime: number
  timeClass: string
  timeControl: string
  white: { name: string; rating: number | null }
  black: { name: string; rating: number | null }
  userColor: Color
  outcome: Outcome
  ending: string
  opening: string
}

/** Evaluación siempre desde el punto de vista de las blancas. */
export interface Eval {
  cp: number | null
  mate: number | null
  depth: number
  pv: string[]
}

export type MoveClass = 'mejor' | 'excelente' | 'buena' | 'imprecision' | 'error' | 'grave'

export type Motif = 'mate-permitido' | 'mate-perdido' | 'material' | 'tactica' | 'posicional'

export interface MoveReview {
  ply: number
  san: string
  uci: string
  color: Color
  before: string
  after: string
  /** Probabilidad de ganar (0-100) de quien mueve, antes y después. */
  winBefore: number
  winAfter: number
  drop: number
  cls: MoveClass
  phase: Phase
  motif?: Motif
  bestUci?: string
  bestSan?: string
  bestLine: string[]
  /** Segundos restantes y segundos usados, si el PGN trae reloj. */
  clock?: number
  spent?: number
}

export interface Analysis {
  gameId: string
  engine: EngineKind
  depth: number
  createdAt: number
  evals: Eval[]
  moves: MoveReview[]
  accuracy: { w: number; b: number }
  /** Ya abriste su revisión; el análisis automático lo deja pendiente. */
  seen?: boolean
}

export interface Exercise {
  id: string
  gameId: string
  ply: number
  fen: string
  color: Color
  bestUci: string
  bestSan: string
  bestLine: string[]
  playedSan: string
  playedUci: string
  winBefore: number
  motif: Motif
  phase: Phase
  /** Caja de repetición espaciada, de 0 a 5. */
  box: number
  due: number
  attempts: number
  correct: number
}

export type DepthPreset = 'rapido' | 'normal' | 'profundo'

export interface Settings {
  username: string
  engine: EngineKind
  depth: DepthPreset
  notation: 'es' | 'en'
  sound: boolean
  dailyGoal: number
  playElo: number
  adaptive: boolean
  autoAnalyze: boolean
  /** Reloj contra Canela en segundos, como "300+3". Vacío es sin reloj. */
  clock: string
  puzzleElo: number
}

export interface Progress {
  beans: number
  byDay: Record<string, number>
}

/** Granos ganados un día en un aparato. */
export interface Day { id: string; day: string; beans: number }

/** Problema de táctica ya intentado. */
export interface Solved { id: string; ok: boolean; at: number }
