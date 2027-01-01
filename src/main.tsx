import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/space-grotesk'
import { App } from './App'
import { cache } from './http'
import './style.css'
import './content.css'

const root = document.getElementById('root')
if (!root) throw Error('App shell unavailable')
createRoot(root).render(
  <QueryClientProvider client={cache}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
)
