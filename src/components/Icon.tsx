/** Iconos recortados a mano, todos en un cuadro de 24. */
const PATHS = {
  casa: 'M12 2.5 22 11.4 20 13.4 19 12.6V21H14.4V14.6H9.6V21H5V12.6L4 13.4 2 11.4Z',
  lista: 'M3 4.2H6.6V7.6H3ZM8.6 4H21V7.8H8.6ZM3 10.4H6.6V13.8H3ZM8.6 10.2H20V14H8.6ZM3 16.6H6.6V20H3ZM8.6 16.4H21V20.2H8.6Z',
  pieza: 'M4 7H8.6C7.4 4 9 2.4 11 2.4S14.6 4 13.4 7H18V11.4C21 10.2 22.4 12 22.4 13.8S21 17.4 18 16.2V21H4V16.4C7 17.4 8.4 15.8 8.4 14S7 10.6 4 11.6Z',
  barras: 'M3.5 13 8 12.6V21H3.5ZM9.8 3.4 14.3 3V21H9.8ZM16.1 8.6 20.6 8.2V21H16.1Z',
  caballo: 'M9.6 2.4 11.4 4.8 14.6 5 17.6 8.6 18.8 13.8 18 18H6.8L8 14.6 11.4 11.2 10.8 10 8.2 12 5.6 11.4 4.2 9.6 6.8 6 8.4 5ZM5.4 19.2H19.4L20.4 22H4.4Z',
  engrane: 'M19.1 10.6L22.3 10.7L22.3 13.3L19.1 13.4L18.0 16.0L20.2 18.3L18.3 20.2L16.0 18.0L13.4 19.1L13.3 22.3L10.7 22.3L10.6 19.1L8.0 18.0L5.7 20.2L3.8 18.3L6.0 16.0L4.9 13.4L1.7 13.3L1.7 10.7L4.9 10.6L6.0 8.0L3.8 5.7L5.7 3.8L8.0 6.0L10.6 4.9L10.7 1.7L13.3 1.7L13.4 4.9L16.0 6.0L18.3 3.8L20.2 5.7L18.0 8.0ZM12 8.6 15 10.2 15.2 13.4 12 15.4 9 13.6 8.8 10.4Z',
  atras: 'M15.6 4 17.6 6.2 11.4 12 17.6 17.8 15.6 20 7 12Z',
  sig: 'M8.4 4 6.4 6.2 12.6 12 6.4 17.8 8.4 20 17 12Z',
  ini: 'M4 4.4H7.2V19.6H4ZM19.6 4.4V19.6L8.8 12Z',
  fin: 'M20 4.4H16.8V19.6H20ZM4.4 4.4V19.6L15.2 12Z',
  ant: 'M17.4 4V20L6 12Z',
  seg: 'M6.6 4V20L18 12Z',
  girar: 'M7 2.6 11.6 8H8.8V19H5.2V8H2.4ZM17 21.4 12.4 16H15.2V5H18.8V16H21.6Z',
  cerrar: 'M5.4 3.2 12 9.8 18.6 3.2 20.8 5.4 14.2 12 20.8 18.6 18.6 20.8 12 14.2 5.4 20.8 3.2 18.6 9.8 12 3.2 5.4Z',
  foco: 'M12 2 17 4 19 9 17.4 13 15 15.6V18H9V15.6L6.6 13 5 9 7 4ZM9.4 19.4H14.6V21.8H9.4Z',
  baja: 'M4 8.4 6.2 6.4 12 12.6 17.8 6.4 20 8.4 12 17Z',
  palo: 'M3.6 12.6 6.2 10 10 13.8 17.8 4.6 20.6 7 10.2 19.2Z',
  llama: 'M12.6 1.6 17 8 19.4 13.6 17.6 19.4 12.4 22.4 7 20 4.6 14.4 7.4 9.2 9.8 11.6ZM12.2 12.6 9.6 16.4 12.2 19.6 14.8 16.8Z',
}
export type IconName = keyof typeof PATHS

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg className="icono" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} fill="currentColor" fillRule="evenodd" />
    </svg>
  )
}

export function Bean({ size = 20, off }: { size?: number; off?: boolean }) {
  return (
    <svg className={`grano${off ? ' off' : ''}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <g transform="rotate(32 12 12)">
        <path d="M12 1.4 17.4 4 19.8 10 19 17 14.6 22 9.4 22 5 17 4.2 10 6.6 4Z" fill="currentColor" />
        <path d="M12.6 2 10.4 8 13.4 14 11.4 22" fill="none" stroke="var(--hendidura)" strokeWidth="1.9" />
      </g>
    </svg>
  )
}
