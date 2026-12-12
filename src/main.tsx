import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { VoiceSelfTest } from './ui/VoiceSelfTest'
import './styles/neu.css'

/** If anything on screen crashes, show a calm message instead of a blank page. Records are in IndexedDB, untouched. */
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: unknown) { console.error('AarogyaVoice crashed', error) }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="app">
        <section className="card" role="alert" style={{ textAlign: 'center' }}>
          <h2>कुछ गड़बड़ हुई · Something went wrong</h2>
          <p>आपके रिकॉर्ड सुरक्षित हैं। · Your records are safe.</p>
          <button className="btn primary" onClick={() => location.reload()}>फिर से खोलें · Reload</button>
        </section>
      </main>
    )
  }
}

const page = new URLSearchParams(location.search).has('voicetest') ? <VoiceSelfTest /> : <App />
createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary>{page}</ErrorBoundary></StrictMode>)

// Works offline after the first visit (see public/sw.js). Not in development, where files change constantly.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('offline mode unavailable', e))
}
