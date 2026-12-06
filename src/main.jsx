const palette = new URLSearchParams(window.location.search).get("palette");
document.documentElement.dataset.palette = ["signature-berry","strawberry-sage","raspberry-champagne"].includes(palette) ? palette : "signature-berry";
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
