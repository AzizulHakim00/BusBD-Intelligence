import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './fonts.css'
import './styles.css'
import './app-overrides.css'

if (window.location.hostname === 'busbd-intelligence-7o16.onrender.com') {
  window.location.replace('https://busbd-intelligence.onrender.com' + window.location.pathname + window.location.search + window.location.hash)
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

const localHostnames = new Set(['localhost', '127.0.0.1', '::1'])
if ('serviceWorker' in navigator && !localHostnames.has(window.location.hostname)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}
