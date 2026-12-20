import { createRoot } from 'react-dom/client'
import { StrictMode } from 'react'
import './style.css'
import App from './App'

// After a new version is deployed, an open tab still asks for the old app files, which no longer
// exist. Load the new version once instead of failing; windows are saved, so nothing is lost.
window.addEventListener('vite:preloadError', event => {
  const last = Number(sessionStorage.getItem('beyond-reloaded') || 0)
  if (Date.now() - last < 20000) return
  event.preventDefault()
  sessionStorage.setItem('beyond-reloaded', String(Date.now()))
  location.reload()
})

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
