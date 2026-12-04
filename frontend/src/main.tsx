import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Letras de Ordena tu Lana, servidas desde el propio sitio (sin Google Fonts).
// Solo se descargan si una regla las usa, y la edición personal no las usa.
import '@fontsource-variable/inter'
import '@fontsource/league-spartan/latin-700.css'
import './index.css'
import App from './App.tsx'
import { EDICION, NOMBRE_APP } from './lib/edicion'
import { esAppInstalada, incrustarIconoApple, prepararAppDeEspacio, recargarAlVolver } from './lib/appInstalada'
import { vigilarVersion } from './lib/versionApp'

document.title = NOMBRE_APP
// /salud/ = la app "Salud" para la pantalla de inicio (su propio manifiesto).
if (EDICION === 'personal') {
  prepararAppDeEspacio()
  void incrustarIconoApple()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// App instalable (edición personal): el service worker (public/sw.js) deja abrir
// la app sin conexión y guarda los JS/CSS. Solo en producción: en `npm run dev`
// guardaría archivos que cambian a cada rato.
if (import.meta.env.PROD && EDICION === 'personal' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
  if (esAppInstalada()) recargarAlVolver()
  vigilarVersion(__VERSION_APP__)
}
