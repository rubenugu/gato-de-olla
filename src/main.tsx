import { createRoot } from 'react-dom/client'
import '@fontsource-variable/baloo-2'
import '@fontsource-variable/atkinson-hyperlegible-next'
import './styles.css'
import { App } from './App'
import { StoreProvider } from './store'

createRoot(document.getElementById('root')!).render(
  <StoreProvider>
    <App />
  </StoreProvider>,
)
