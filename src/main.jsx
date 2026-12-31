import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import FotoPizarra from './FotoPizarra.jsx'

// Enlace del bot con las tasas de un día (#/foto/...): va aparte de la app, sin clave.
const esFoto = () => /^#\/(foto|imagen)\//.test(window.location.hash)
if (esFoto()) window.addEventListener('hashchange', () => window.location.reload())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {esFoto() ? <FotoPizarra hash={window.location.hash} /> : <App />}
  </StrictMode>,
)

// Registro de Service Worker para soporte PWA / Standalone
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.log('Error al registrar Service Worker:', err)
    })
  })
}

