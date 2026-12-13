import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'dither-kit/styles.css'
import './index.css'
import { App } from './App'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
