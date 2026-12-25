import { createRoot } from 'react-dom/client'
import '@fontsource-variable/sansita-swashed'
import '@fontsource-variable/nunito-sans'
import './styles.css'
import { App } from './App'
import { StoreProvider } from './store'

if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => {})

createRoot(document.getElementById('root')!).render(
  <StoreProvider>
    <App />
  </StoreProvider>,
)
