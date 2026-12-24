import { useEffect, useState } from 'react'

export interface Route { view: string; arg?: string }

const read = (): Route => {
  const [view, arg] = location.hash.replace(/^#\/?/, '').split('/')
  return { view: view || 'inicio', arg: arg ? decodeURIComponent(arg) : undefined }
}
export const go = (view: string, arg?: string) => {
  location.hash = `/${view}${arg ? `/${encodeURIComponent(arg)}` : ''}`
}
export function useRoute(): Route {
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const on = () => {
      setRoute(read())
      scrollTo(0, 0)
    }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return route
}
