import { useState, useEffect } from 'react'

// Captura temprana del evento nativo antes de que terminen de cargar las hojas de cálculo
let globalDeferredPrompt = null
const promptListeners = new Set()

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    globalDeferredPrompt = e
    promptListeners.forEach((cb) => cb(e, false))
  })

  window.addEventListener('appinstalled', () => {
    globalDeferredPrompt = null
    promptListeners.forEach((cb) => cb(null, true))
  })
}

function checkIsStandalone() {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true
  )
}

export default function InstallPWA() {
  const [deferredPrompt, setDeferredPrompt] = useState(globalDeferredPrompt)
  const [isInstalled, setIsInstalled] = useState(checkIsStandalone)
  const [showHelpModal, setShowHelpModal] = useState(false)

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : ''
  const isIOS = /iPad|iPhone|iPod/.test(ua) && !window.MSStream

  useEffect(() => {
    const listener = (promptEvent, installed) => {
      setDeferredPrompt(promptEvent)
      if (installed) {
        setIsInstalled(true)
        setShowHelpModal(false)
      }
    }
    promptListeners.add(listener)

    const mql = window.matchMedia('(display-mode: standalone)')
    const onDisplayChange = (e) => {
      if (e.matches) setIsInstalled(true)
    }
    if (mql.addEventListener) {
      mql.addEventListener('change', onDisplayChange)
    }

    return () => {
      promptListeners.delete(listener)
      if (mql.removeEventListener) {
        mql.removeEventListener('change', onDisplayChange)
      }
    }
  }, [])

  // Ocultar automáticamente si ya se está usando como app instalada
  if (isInstalled) return null

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice
      if (outcome === 'accepted') {
        globalDeferredPrompt = null
        setDeferredPrompt(null)
        setIsInstalled(true)
      }
    } else {
      setShowHelpModal(true)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className="jk-install-fab"
        aria-label="Instalar aplicación Grupo JK"
        title="Instalar App Grupo JK"
      >
        <span className="jk-install-fab-icon" aria-hidden="true">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v12" />
            <path d="m7 10 5 5 5-5" />
            <path d="M5 21h14" />
          </svg>
        </span>
        <span>INSTALAR</span>
      </button>

      {showHelpModal && (
        <div
          onClick={() => setShowHelpModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 8, 19, 0.8)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 3000,
            padding: '1.5rem',
            animation: 'fadeIn 0.2s ease'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass"
            style={{
              maxWidth: '380px',
              width: '100%',
              padding: '2rem 1.75rem',
              textAlign: 'center',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6)'
            }}
          >
            <div style={{
              width: '4.2rem',
              height: '4.2rem',
              margin: '0 auto 1rem',
              borderRadius: '1rem',
              overflow: 'hidden',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              background: '#020813',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <img src="./icon-192.png?v=4" alt="Grupo JK" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>

            <h3 style={{ fontSize: '1.25rem', marginBottom: '0.5rem', color: 'white' }}>
              Instalar App Grupo JK
            </h3>

            {isIOS ? (
              <div style={{ color: 'var(--text-mid)', fontSize: '0.9rem', lineHeight: 1.6, textAlign: 'left', margin: '1rem 0 1.5rem', background: 'rgba(255,255,255,0.04)', padding: '1rem', borderRadius: '1rem' }}>
                <p style={{ marginBottom: '0.6rem' }}>1️⃣ Toca el botón <strong>Compartir</strong> <span style={{ fontSize: '1.1rem' }}>⬆️</span> en la barra de Safari.</p>
                <p>2️⃣ Desliza y elige <strong>&ldquo;Agregar a inicio&rdquo;</strong>.</p>
              </div>
            ) : (
              <div style={{ color: 'var(--text-mid)', fontSize: '0.9rem', lineHeight: 1.6, textAlign: 'left', margin: '1rem 0 1.5rem', background: 'rgba(255,255,255,0.04)', padding: '1rem', borderRadius: '1rem' }}>
                <p style={{ marginBottom: '0.6rem' }}>1️⃣ Toca el menú <strong>⋮</strong> arriba a la derecha en tu navegador.</p>
                <p>2️⃣ Selecciona <strong>&ldquo;Instalar aplicación&rdquo;</strong> o <strong>&ldquo;Agregar a la pantalla principal&rdquo;</strong>.</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="btn-primary"
              style={{ width: '100%', padding: '0.85rem', fontSize: '0.95rem' }}
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  )
}
