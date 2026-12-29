import { useEffect, useState } from 'react'
import { cargarPaises, sincronizarGoogleSheets } from './constants'
import { dibujarSiHay, listaSiHay } from './imagenSiHay'

// Imagen "SÍ HAY" para los estados (Kelvin, 28/12). Al abrirla vuelve a leer la hoja: sale lo que está activo en ese momento.
export default function SiHay({ onVolver }) {
  const [imagen, setImagen] = useState(null)   // { url, cuantos, leyoHoja }
  const [error, setError] = useState('')
  const [vuelta, setVuelta] = useState(0)

  useEffect(() => {
    let vigente = true
    const armar = async () => {
      try {
        const leyoHoja = await sincronizarGoogleSheets()
        const paises = cargarPaises()
        const canvas = await dibujarSiHay(paises, import.meta.env.BASE_URL)
        const url = canvas.toDataURL('image/png')
        if (vigente) setImagen({ url, cuantos: listaSiHay(paises).length, leyoHoja })
      } catch (e) {
        console.error('Error al armar la imagen SÍ HAY:', e)
        if (vigente) setError('No se pudo armar la imagen. Toca "Actualizar" para probar otra vez.')
      }
    }
    armar()
    return () => { vigente = false }
  }, [vuelta])

  const actualizar = () => { setImagen(null); setError(''); setVuelta(v => v + 1) }

  const descargar = () => {
    const link = document.createElement('a')
    link.href = imagen.url
    link.download = `JK_Si_Hay_${new Date().toLocaleDateString('es-EC').replace(/\//g, '-')}.png`
    link.click()
  }

  const boton = { background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)', color: 'white', padding: '0.6rem 1.2rem', borderRadius: '0.8rem', cursor: 'pointer', fontWeight: 700 }

  return (
    <div style={{ color: 'white', maxWidth: '520px', margin: '0 auto', textAlign: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <button onClick={onVolver} style={boton}>← Volver</button>
        <button onClick={actualizar} style={boton}>🔄 Actualizar</button>
        <button
          onClick={descargar}
          disabled={!imagen}
          style={{ ...boton, border: 'none', fontWeight: 800, background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', opacity: imagen ? 1 : 0.5 }}
        >
          📥 Descargar Imagen
        </button>
      </div>
      {error && <p style={{ color: '#fca5a5' }}>{error}</p>}
      {!imagen && !error && <p style={{ color: 'var(--text-low)' }}>Leyendo la hoja y armando la imagen...</p>}
      {imagen && (
        <>
          {!imagen.leyoHoja && (
            <p style={{ color: '#fbbf24', fontSize: '0.85rem' }}>⚠️ No se pudo leer la hoja ahora. Esta imagen usa los últimos datos guardados: revísala antes de publicarla.</p>
          )}
          <img src={imagen.url} alt="Países disponibles hoy" style={{ display: 'block', width: '100%', maxWidth: '400px', margin: '0 auto', borderRadius: '1rem', boxShadow: '0 12px 40px rgba(0,0,0,0.45)' }} />
          {imagen.leyoHoja && (
            <p style={{ color: 'var(--text-low)', fontSize: '0.8rem', marginTop: '0.8rem' }}>
              {imagen.cuantos} disponibles según la columna "País activo" de tu hoja.
            </p>
          )}
        </>
      )}
    </div>
  )
}
