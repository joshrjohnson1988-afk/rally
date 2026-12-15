import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RallyProvider } from './state/store.tsx'
import { captureImportPayload } from './import/url.ts'
import App from './App.tsx'
import { registerAppUpdates } from './pwa/update.ts'
import '@fontsource/outfit/400.css'
import '@fontsource/outfit/500.css'
import '@fontsource/outfit/600.css'
import '@fontsource/outfit/700.css'
import '@fontsource/fraunces/600-italic.css'
import './styles/global.css'

const imported = captureImportPayload()
void registerAppUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RallyProvider initialImport={imported}>
      <App />
    </RallyProvider>
  </StrictMode>,
)
