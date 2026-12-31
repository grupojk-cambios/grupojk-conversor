import { useEffect, useRef, useState } from 'react'
import html2canvas from 'html2canvas'
import TarjetaPizarra from './TarjetaPizarra'
import { leerFoto } from './datosFoto'

// La Pizarra Global de CUALQUIER dia (Kelvin, 30/12). La abre el bot con un enlace  #/foto/<datos>  que ya trae las tasas: esta pantalla no
// pide clave, no lee la hoja y no calcula nada, solo dibuja la misma tarjeta de la app (TarjetaPizarra.jsx).
//   #/foto/<datos>    para abrirla en el telefono y descargarla.
//   #/imagen/<datos>  solo la tarjeta a 900 x 1600: la fotografia el servidor (Gotenberg) cuando window.fotoLista es true.
export default function FotoPizarra({ hash }) {
  const [, vista, datos] = hash.match(/^#\/(foto|imagen)\/([\w-]+)/) || []
  const foto = leerFoto(datos)
  const soloImagen = vista === 'imagen'
  const refs = useRef([])
  const [error, setError] = useState('')

  // Lista para la foto: letras y banderas ya cargadas. Una bandera que no baja en 10 segundos no la detiene.
  useEffect(() => {
    let vigente = true
    const cargadas = [...document.images].map(i => i.complete ? null : new Promise(ok => { i.addEventListener('load', ok); i.addEventListener('error', ok) }))
    Promise.race([Promise.all([document.fonts.ready, ...cargadas]), new Promise(ok => setTimeout(ok, 10000))])
      .then(() => setTimeout(() => { if (vigente) window.fotoLista = true }, 300))
    return () => { vigente = false }
  }, [])

  if (!foto) return <p style={{ color: 'white', textAlign: 'center', padding: '3rem 1rem' }}>Este enlace está incompleto. Pídele la imagen otra vez al bot.</p>

  const partes = []
  for (let i = 0; i < foto.filas.length; i += 9) partes.push(foto.filas.slice(i, i + 9))

  if (soloImagen) return <div style={{ position: 'fixed', inset: 0, background: '#020813', overflow: 'hidden' }}><div style={{ zoom: 2, width: '450px', height: '800px' }}><TarjetaPizarra filas={partes[0]} fecha={foto.fecha} /></div></div>

  const descargar = async i => {
    try {
      const canvas = await html2canvas(refs.current[i], { scale: 2, useCORS: true, allowTaint: false, imageTimeout: 15000, backgroundColor: '#020813', logging: false })
      const link = document.createElement('a')
      link.href = canvas.toDataURL('image/png')
      link.download = `JK_Pizarra_${foto.modo}_${foto.dia}_Parte_${i + 1}.png`
      link.click()
    } catch (e) {
      console.error('Error al descargar la pizarra:', e)
      setError('No se pudo descargar. Toca otra vez el botón.')
    }
  }

  return (
    <div style={{ color: 'white', padding: '1.5rem 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.5rem' }}>
      <h2 style={{ textAlign: 'center' }}>Tasas del {foto.fecha} · {foto.modo.toUpperCase()}</h2>
      {error && <p style={{ color: '#fca5a5' }}>{error}</p>}
      {partes.map((filas, i) => (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
          <button onClick={() => descargar(i)} className="btn-primary" style={{ padding: '1rem 2rem', fontWeight: 'bold' }}>📥 Descargar Parte {i + 1}</button>
          <div style={{ width: '337.5px', height: '600px' }}>
            <div style={{ transform: 'scale(0.75)', transformOrigin: 'top left', width: '450px', height: '800px' }}><TarjetaPizarra filas={filas} fecha={foto.fecha} /></div>
          </div>
          {/* La que se descarga: sin escala y fuera de la pantalla, como en la app */}
          <div style={{ position: 'fixed', left: '-99999px', top: 0, zIndex: -1 }}><TarjetaPizarra filas={filas} fecha={foto.fecha} refTarjeta={el => { refs.current[i] = el }} /></div>
        </div>
      ))}
    </div>
  )
}
