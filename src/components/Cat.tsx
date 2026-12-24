export type Mood = 'dormido' | 'contento' | 'pensando' | 'sorpresa' | 'triste'

const SPECKS = [[62, 128, 2], [78, 150, 1.6], [96, 132, 1.3], [110, 160, 2.1], [128, 140, 1.5], [70, 172, 1.4], [92, 176, 1.8], [134, 168, 1.3], [84, 120, 1.2], [118, 122, 1.7], [104, 146, 1], [58, 146, 1.2], [122, 178, 1.2]]

function Eyes({ mood }: { mood: Mood }) {
  const line = { fill: 'none', stroke: '#33201a', strokeWidth: 4, strokeLinecap: 'round' as const }
  if (mood === 'dormido') return <g {...line}><path d="M72 74q7 6 14 0M106 74q7 6 14 0" /></g>
  if (mood === 'contento') return <g {...line}><path d="M72 76q7-9 14 0M106 76q7-9 14 0" /></g>
  const [r, dx, dy] = mood === 'sorpresa' ? [9, 0, 0] : mood === 'pensando' ? [7.5, 2, -3] : [6.5, 0, 2]
  return (
    <g>
      {[79, 113].map((x) => (
        <g key={x}>
          <circle cx={x} cy={73} r={r} fill="#33201a" />
          <circle cx={x + 2 + dx} cy={70 + dy} r={2.4} fill="#fff" />
        </g>
      ))}
      {mood === 'triste' && <g {...line} strokeWidth={3}><path d="m70 60 12-4M122 60l-12-4" /></g>}
    </g>
  )
}

/** Canela, la gata del café. `rise` (0 a 1) indica cuánto se asoma del jarrito. */
export function Cat({ mood = 'contento', rise = 0.8, size = 160 }: { mood?: Mood; rise?: number; size?: number }) {
  const drop = (1 - Math.max(0, Math.min(1, rise))) * 46
  return (
    <svg className="cat" width={size} height={size} viewBox="0 0 200 200" aria-hidden="true">
      <defs><clipPath id="sobre-borde"><path d="M0-20h200v131H0z" /></clipPath></defs>
      <g clipPath="url(#sobre-borde)">
        <g className="cat-body" style={{ transform: `translateY(${drop}px)` }}>
          <path d="M58 150V74L54 28q0-7 7-3l22 15q13-3 26 0l22-15q7-4 7 3l-4 46v76z" fill="#f2a03d" />
          <path d="m62 38 13 10-11 12zM130 38l-13 10 11 12z" fill="#f9cfa0" />
          <path d="M96 40v13M85 42l2 9M107 42l-2 9" stroke="#c8731d" strokeWidth="5" strokeLinecap="round" />
          <path d="M58 84h9M58 94h8M134 84h-9M134 94h-8" stroke="#c8731d" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="96" cy="91" rx="19" ry="13" fill="#fdeedb" />
          <path d="M91 83h10l-5 6z" fill="#d9695b" />
          <path d={mood === 'triste' ? 'M89 98q7-6 14 0' : mood === 'sorpresa' ? 'M93 96a3 4 0 1 0 6 0 3 4 0 1 0-6 0' : 'M88 92q4 6 8 0 4 6 8 0'} fill="none" stroke="#33201a" strokeWidth="2.6" strokeLinecap="round" />
          <Eyes mood={mood} />
        </g>
      </g>
      <path d="M144 124h14q18 0 18 20t-18 22h-16" fill="none" stroke="#1f5fae" strokeWidth="11" />
      <path d="M46 112h100l-6 74q-1 8-10 8H62q-9 0-10-8z" fill="#1f5fae" />
      {SPECKS.map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#fff" opacity=".9" />)}
      <rect x="41" y="106" width="110" height="9" rx="4.5" fill="#12386a" />
      {rise > 0.35 && [70, 122].map((x) => (
        <g key={x}>
          <rect x={x - 11} y="99" width="22" height="19" rx="9.5" fill="#f2a03d" />
          <path d={`M${x - 3.5} 110v6M${x + 3.5} 110v6`} stroke="#c8731d" strokeWidth="2" strokeLinecap="round" />
        </g>
      ))}
    </svg>
  )
}

export function Says({ mood, children }: { mood: Mood; children: React.ReactNode }) {
  return (
    <div className="says">
      <Cat mood={mood} size={84} />
      <div className="bubble">{children}</div>
    </div>
  )
}
