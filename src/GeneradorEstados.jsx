import React, { useState, useEffect, useRef } from 'react'
import html2canvas from 'html2canvas'
import { cargarPaises, obtenerTasasProcesadas, getFlagUrl, formatearMonto, sincronizarGoogleSheets, isCajaDolar, calcularConversionInversa, calcularTasaEnvio, calcularTasaRecibo, tieneTasaVIP, obtenerComisionVIP, calcularTasaEnvioVIP, tieneTasaMayorRST, tieneTasaMayorVolumen, calcularTasaEnvioMayorRST, calcularTasaEnvioMayorVolumen, seEnvia, seRecibe } from './constants'
import SiHay from './SiHay'
import './GeneradorEstados.css'

/**
 * Formatea una tasa para la pizarra: SIEMPRE 2 decimales.
 * El redondeo es el normal (3er decimal >= 5 sube, si no baja): 10,319 -> 10,32 | 3,283 -> 3,28.
 * Unica excepcion: una tasa tan chica que con 2 decimales quedaria en "0,00" (pasa en cruces
 * entre monedas muy distintas); ahi se deja el formato automatico para no mostrar un cero.
 */
const FALLBACK_FLAG = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><circle cx="40" cy="40" r="38" fill="%231e293b" stroke="%233b82f6" stroke-width="2"/><text x="50%" y="54%" text-anchor="middle" fill="%23ffffff" font-size="28" font-family="sans-serif" font-weight="bold">🌐</text></svg>'

const formatearTasa = (valor) => {
  if (!valor || isNaN(valor) || valor <= 0) return 'N/A'
  if (Math.abs(valor) < 0.005) return formatearMonto(valor)
  return formatearMonto(valor, null, 2)
}

export default function GeneradorEstados() {
  const [todosPaises, setTodosPaises] = useState([])
  const [paisOrigen, setPaisOrigen] = useState(null)
  const [modoGlobal, setModoGlobal] = useState(false)
  const [modoNavidadVzla, setModoNavidadVzla] = useState(false)
  const [modoSiHay, setModoSiHay] = useState(false)
  const [formatoGlobal, setFormatoGlobal] = useState('story') // 'story', 'square' o 'text'
  const [chunks, setChunks] = useState([])
  const [expandido, setExpandido] = useState(null)
  const [copiado, setCopiado] = useState(false)
  const [copiadoUSDT, setCopiadoUSDT] = useState(false)
  const [copiadoBS, setCopiadoBS] = useState(false)
  const [modoCalculo, setModoCalculo] = useState('detal') // 'detal' | 'mayor'
  const cardRefs = useRef([])
  const captureRefs = useRef([])
  const navidadRef = useRef(null)

  useEffect(() => {
    const loadData = async () => {
      // Cargar local primero
      const paisesLocales = cargarPaises().filter(p => p.tasaProveedor > 0 || p.tasaProveedorEnvio > 0 || p.id === 9)
      setTodosPaises(paisesLocales)
      
      // Sincronizar en background con Sheets para tener las tasas frescas
      await sincronizarGoogleSheets()
      const paisesActualizados = cargarPaises().filter(p => p.tasaProveedor > 0 || p.tasaProveedorEnvio > 0 || p.id === 9)
      setTodosPaises(paisesActualizados)
    }
    loadData()
  }, [])

  // Manejar botón atrás del teléfono/mouse para cerrar el modal
  useEffect(() => {
    const handlePopState = () => {
      if (expandido !== null) {
        setExpandido(null)
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [expandido])

  const toggleExpandido = (index) => {
    if (index !== null) {
      window.history.pushState({ modalAbierto: true }, '', window.location.href)
      setExpandido(index)
    } else {
      if (expandido !== null) {
        window.history.back() // Esto disparará el popstate y cerrará el modal
      }
    }
  }

  useEffect(() => {
    if (paisOrigen) {
      // Filtrar que no sea el Origen y que tenga tasa
      const paisesDestino = todosPaises.filter(p => p.id !== paisOrigen.id && seEnvia(p))

      // Calcular la tasa enviar para cada país desde el Origen
      const paisesConTasa = paisesDestino.map(pais => {
        const rawEnvio = parseFloat(pais.tasaProveedorEnvio !== undefined ? pais.tasaProveedorEnvio : (pais.tasaProveedor || 0));
        const rawReciboOrig = parseFloat(paisOrigen.tasaProveedorRecibo !== undefined ? paisOrigen.tasaProveedorRecibo : (paisOrigen.tasaProveedor || 0));
        
        let displayRate = 0;
        let displayUnit = pais.codigo;
        let isInverse = false;
        let tc = 0;

        const origValido = isCajaDolar(paisOrigen) || rawReciboOrig > 0;
        const destValido = isCajaDolar(pais) || rawEnvio > 0;

        if (origValido && destValido) {
          const { tasaOrigenParaDolares, tasaDestinoDesdeDolares } = obtenerTasasProcesadas(paisOrigen, pais, todosPaises, modoCalculo)
          tc = (1 / tasaOrigenParaDolares) * tasaDestinoDesdeDolares
          displayRate = tc;

          // Si el origen NO es dólar y el destino SÍ es dólar, aplicamos la lógica inversa del Cotizador
          if (!isCajaDolar(paisOrigen) && isCajaDolar(pais)) {
            const tcInverso = calcularConversionInversa(paisOrigen, pais, 1, todosPaises, modoCalculo)
            displayRate = tcInverso;
            displayUnit = paisOrigen.codigo;
            isInverse = true;
          }
        }

        return {
          ...pais,
          tasaCalculada: tc,
          displayRate,
          displayUnit,
          isInverse
        }
      })

      // Agrupar en chunks de 10
      const size = 10
      const newChunks = []
      for (let i = 0; i < paisesConTasa.length; i += size) {
        newChunks.push(paisesConTasa.slice(i, i + size))
      }
      setChunks(newChunks)
    }
  }, [paisOrigen, todosPaises, modoCalculo])

  useEffect(() => {
    if (modoGlobal) {
      const paisesLocales = todosPaises.filter(p => !isCajaDolar(p) && p.activo !== 'no')
      const size = 9
      const newChunks = []
      for (let i = 0; i < paisesLocales.length; i += size) {
        newChunks.push(paisesLocales.slice(i, i + size))
      }
      setChunks(newChunks)
    }
  }, [modoGlobal, todosPaises, modoCalculo])

  const descargarImagen = async (index) => {
    const element = captureRefs.current[index] || cardRefs.current[index]
    if (!element) return

    try {
      const canvas = await html2canvas(element, {
        scale: 2, // Alta calidad
        useCORS: true,
        allowTaint: false,
        imageTimeout: 15000,
        backgroundColor: '#020813',
        logging: false
      })
      
      const image = canvas.toDataURL('image/png')
      const link = document.createElement('a')
      link.href = image
      link.download = `JK_Estados_${paisOrigen.codigo}_Parte_${index + 1}_${Date.now()}.png`
      link.click()
    } catch (error) {
      console.error('Error al generar la imagen:', error)
      alert('Hubo un error al descargar la imagen: ' + (error?.message || 'Error desconocido'))
    }
  }

  const descargarPizarraImagen = async (index) => {
    // Usar la referencia oculta de captura limpia sin transforms si existe, o el elemento visible
    const element = captureRefs.current[index] || cardRefs.current[index]
    if (!element) {
      alert('No se pudo encontrar el elemento para capturar.')
      return
    }

    try {
      const isSquare = formatoGlobal === 'square'
      const canvas = await html2canvas(element, {
        scale: 2, // Alta calidad
        useCORS: true,
        allowTaint: false,
        imageTimeout: 15000,
        backgroundColor: '#020813',
        logging: false
      })
      
      const image = canvas.toDataURL('image/png')
      const link = document.createElement('a')
      link.href = image
      link.download = `JK_Pizarra_Global_${isSquare ? 'Cuadrado' : 'Historia'}_Parte_${index + 1}_${Date.now()}.png`
      link.click()
    } catch (error) {
      console.error('Error al generar la imagen:', error)
      alert('Hubo un error al descargar la imagen: ' + (error?.message || 'Error desconocido'))
    }
  }

  const generarTextoPizarra = () => {
    const fechaHoy = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const paisesLocales = todosPaises.filter(p => !isCajaDolar(p) && p.activo !== 'no');
    const paisReferencia = todosPaises.find(p => p.id === 9);
    
    let texto = `🚛 *GRUPO JK - PIZARRA GLOBAL* 🚛\n`;
    texto += `📅 *Fecha:* ${fechaHoy}\n\n`;
    texto += `💵 *BASE $ ECUADOR*\n\n`;
    
    paisesLocales.forEach(pais => {
      const rawEnvio = !seEnvia(pais) ? 0 : parseFloat(pais.tasaProveedorEnvio !== undefined ? pais.tasaProveedorEnvio : (pais.tasaProveedor || 0));
      const rawRecibo = !seRecibe(pais) ? 0 : parseFloat(pais.tasaProveedorRecibo !== undefined ? pais.tasaProveedorRecibo : (pais.tasaProveedor || 0));
      
      let tasaEnvio = 0;
      let tasaRecibo = 0;
      let tasaEnvioVIP = 0;
      let tasaMayorRST = 0;
      let tasaMayorVol = 0;
      const comVIP = obtenerComisionVIP(pais);
      
      if (rawEnvio > 0) {
        if (!paisReferencia || pais.id === paisReferencia.id) {
          tasaEnvio = calcularTasaEnvio(pais, modoCalculo);
          if (modoCalculo === 'detal' && tieneTasaVIP(pais)) {
            tasaEnvioVIP = calcularTasaEnvioVIP(pais);
          }
          if (modoCalculo === 'mayor') {
            if (tieneTasaMayorRST(pais)) tasaMayorRST = calcularTasaEnvioMayorRST(pais);
            if (tieneTasaMayorVolumen(pais)) tasaMayorVol = calcularTasaEnvioMayorVolumen(pais);
          }
        } else {
          const { tasaOrigenParaDolares: tOrigE, tasaDestinoDesdeDolares: tDestE } = obtenerTasasProcesadas(paisReferencia, pais, todosPaises, modoCalculo);
          tasaEnvio = (1 / tOrigE) * tDestE;
          if (modoCalculo === 'detal' && tieneTasaVIP(pais)) {
            const { tasaOrigenParaDolares: tOrigV, tasaDestinoDesdeDolares: tDestV } = obtenerTasasProcesadas(paisReferencia, pais, todosPaises, 'vip');
            tasaEnvioVIP = (1 / tOrigV) * tDestV;
          }
          if (modoCalculo === 'mayor') {
            if (tieneTasaMayorRST(pais)) {
              const { tasaOrigenParaDolares: tOR, tasaDestinoDesdeDolares: tDR } = obtenerTasasProcesadas(paisReferencia, pais, todosPaises, 'mayor_rst');
              tasaMayorRST = (1 / tOR) * tDR;
            }
            if (tieneTasaMayorVolumen(pais)) {
              const { tasaOrigenParaDolares: tOV, tasaDestinoDesdeDolares: tDV } = obtenerTasasProcesadas(paisReferencia, pais, todosPaises, 'mayor_volumen');
              tasaMayorVol = (1 / tOV) * tDV;
            }
          }
        }
      }
      
      if (rawRecibo > 0) {
        if (!paisReferencia || pais.id === paisReferencia.id) {
          tasaRecibo = calcularTasaRecibo(pais, modoCalculo);
        } else {
          tasaRecibo = calcularConversionInversa(pais, paisReferencia, 1, todosPaises, modoCalculo);
        }
      }
      
      let bandera = '';
      if (pais.codigo === 'COP') bandera = '🇨🇴';
      else if (pais.codigo === 'VES') bandera = '🇻🇪';
      else if (pais.codigo === 'ARS') bandera = '🇦🇷';
      else if (pais.codigo === 'CLP') bandera = '🇨🇱';
      else if (pais.codigo === 'UYU') bandera = '🇺🇾';
      else if (pais.codigo === 'PYG') bandera = '🇵🇾';
      else if (pais.codigo === 'BRL') bandera = '🇧🇷';
      else if (pais.codigo === 'BOB') bandera = '🇧🇴';
      else if (pais.codigo === 'PEN') bandera = '🇵🇪';
      else if (pais.codigo === 'CRC') bandera = '🇨🇷';
      else if (pais.codigo === 'NIO') bandera = '🇳🇮';
      else if (pais.codigo === 'HNL') bandera = '🇭🇳';
      else if (pais.codigo === 'GTQ') bandera = '🇬🇹';
      else if (pais.codigo === 'DOP') bandera = '🇩🇴';
      else if (pais.codigo === 'CUP') bandera = '🇨🇺';
      else if (pais.codigo === 'MXN') bandera = '🇲🇽';
      else if (pais.codigo === 'EUR') bandera = '🇪🇺';
      else bandera = '📍';
      
      const sufijoVIP = tasaEnvioVIP > 0 ? ` | ⭐ *VIP ${formatearTasa(tasaEnvioVIP)}* (+$${comVIP})` : '';
      let sufijoMayor = '';
      if (modoCalculo === 'mayor' && (tasaMayorRST > 0 || tasaMayorVol > 0)) {
        if (tasaMayorRST > 0) sufijoMayor += ` | ⚡ *RST ${formatearTasa(tasaMayorRST)}*`;
        if (tasaMayorVol > 0) sufijoMayor += ` | 🚀 *$1,000+ ${formatearTasa(tasaMayorVol)}*`;
      }
      const etiquetaEnvio = (modoCalculo === 'mayor' && (tasaMayorRST > 0 || tasaMayorVol > 0)) ? `🏦 *${formatearTasa(tasaEnvio)}* (x Cuenta)` : `📤 *${formatearTasa(tasaEnvio)}*`;
      texto += `${bandera} *${pais.nombre} (${pais.codigo})* ➔ ${etiquetaEnvio}${sufijoVIP}${sufijoMayor} | 📥 *${formatearTasa(tasaRecibo)}*\n`;
    });
    
    texto += `\n⚠️ *Todos monto mínimo de $20*\n`;
    texto += `*Tasas referenciales sujetas a cambio*`;
    
    return texto;
  };

  const generarAvisoUSDT = () => {
    const usdt = todosPaises.find(p => (p.codigo || '').toUpperCase() === 'USDT' || (p.nombre || '').toUpperCase().includes('USDT'));
    if (!usdt) return '';

    const mCuenta = (usdt.margenEnvioMayor !== undefined && usdt.margenEnvioMayor !== null && !isNaN(parseFloat(usdt.margenEnvioMayor)))
      ? parseFloat(usdt.margenEnvioMayor)
      : (parseFloat(usdt.margenEnvio) || 0);
    const mRST = tieneTasaMayorRST(usdt) ? parseFloat(usdt.margenMayorRST) : null;
    const mVol = tieneTasaMayorVolumen(usdt) ? parseFloat(usdt.margenMayorVolumen) : null;

    let txtUsdt = `*RECIBIENDO PARA USDT* 💵\n\n`;
    if (mRST !== null) {
      txtUsdt += `• Precio *${mRST}% RST* A MI FAVOR\n`;
      txtUsdt += `• Precio *${mCuenta}% POR CUENTA* A MI FAVOR\n`;
    } else {
      txtUsdt += `• Precio *${mCuenta}%* A MI FAVOR\n`;
    }
    if (mVol !== null) {
      txtUsdt += `• Pedido $1,000+: *${mVol}%* A MI FAVOR\n`;
    }
    txtUsdt += `\n*PEDIDO MINIMO $200*\n*PEDIDO PAGADO, PEDIDO DESPACHADO* ‼️`;
    return txtUsdt;
  };

  const generarAvisoBS = () => {
    const vzla = todosPaises.find(p => p.codigo === 'VES' || p.id === 10);
    if (!vzla) return '';

    const tCuenta = calcularTasaEnvio(vzla, 'mayor');
    const tRST = calcularTasaEnvioMayorRST(vzla);
    const tVol = calcularTasaEnvioMayorVolumen(vzla);

    let txtBs = `*TENGO BOLIVARES* 🚛🚀\n\n`;
    if (tRST > 0) {
      txtBs += `BANESCO *${formatearTasa(tRST)}* RST 🏦\n`;
      txtBs += `VENEZUELA *${formatearTasa(tRST)}* RST 🏦\n\n\n`;
    }
    if (tCuenta > 0) {
      txtBs += `*${formatearTasa(tCuenta)} POR CUENTA* 🏦\n`;
    }
    if (tVol > 0) {
      txtBs += `\n*1.000$ = ${formatearTasa(tVol)} RST* ‼️\n*(OJO ESTA TASA ES PARA UN SOLO PEDIDO)*`;
    }
    return txtBs;
  };

  const copiarAvisoUSDT = () => {
    navigator.clipboard.writeText(generarAvisoUSDT());
    setCopiadoUSDT(true);
    setTimeout(() => setCopiadoUSDT(false), 2500);
  };

  const copiarAvisoBS = () => {
    navigator.clipboard.writeText(generarAvisoBS());
    setCopiadoBS(true);
    setTimeout(() => setCopiadoBS(false), 2500);
  };

  const copiarAlPortapapeles = () => {
    navigator.clipboard.writeText(generarTextoPizarra());
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  const descargarImagenNavidad = async () => {
    const element = navidadRef.current
    if (!element) return
    try {
      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        imageTimeout: 15000,
        backgroundColor: '#022c22',
        logging: false
      })
      const link = document.createElement('a')
      link.href = canvas.toDataURL('image/png')
      link.download = `JK_Promo_Navidena_VZLA_${Date.now()}.png`
      link.click()
    } catch (error) {
      console.error('Error al generar la imagen navideña:', error)
      alert('Hubo un error al descargar la imagen: ' + (error?.message || 'Error desconocido'))
    }
  }

  // VISTA ESPECIAL: IMAGEN "SÍ HAY" (países activos de la hoja)
  if (modoSiHay) return <SiHay onVolver={() => setModoSiHay(false)} />

  // VISTA ESPECIAL: PROMO NAVIDEÑA VENEZUELA (DETAL)
  if (modoNavidadVzla) {
    const vzla = todosPaises.find(p => p.codigo === 'VES' && !String(p.nombre || '').toUpperCase().includes('EFECTIVO'))
    const prov = vzla ? parseFloat(vzla.tasaProveedorEnvio !== undefined ? vzla.tasaProveedorEnvio : (vzla.tasaProveedor || 0)) : 0
    const tasaNormal10 = prov > 0 ? (prov * 0.90).toFixed(2) : '0.00'
    const tasaNavidena = vzla ? calcularTasaEnvio(vzla, 'detal').toFixed(2) : '0.00'

    return (
      <div style={{ color: 'white', maxWidth: '520px', margin: '0 auto', textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <button
            onClick={() => setModoNavidadVzla(false)}
            style={{
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(255,255,255,0.18)',
              color: 'white',
              padding: '0.6rem 1.2rem',
              borderRadius: '0.8rem',
              cursor: 'pointer',
              fontWeight: 700
            }}
          >
            ← Volver
          </button>
          <button
            onClick={descargarImagenNavidad}
            style={{
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
              border: 'none',
              color: 'white',
              padding: '0.65rem 1.4rem',
              borderRadius: '0.8rem',
              cursor: 'pointer',
              fontWeight: 800,
              boxShadow: '0 4px 18px rgba(16,185,129,0.35)'
            }}
          >
            📥 Descargar Imagen Navideña
          </button>
        </div>

        <div
          ref={navidadRef}
          style={{
            position: 'relative',
            width: '100%',
            maxWidth: '460px',
            margin: '0 auto',
            borderRadius: '1rem',
            overflow: 'hidden',
            boxShadow: '0 12px 40px rgba(0,0,0,0.45)',
            userSelect: 'none'
          }}
        >
          <img
            src="./fondos/navidad-detal-vzla.jpg"
            alt="Promo Navideña Venezuela"
            crossOrigin="anonymous"
            style={{ display: 'block', width: '100%', height: 'auto' }}
          />
          {/* Tasa Normal (10% tachada con X roja) */}
          <div style={{
            position: 'absolute',
            left: '24%',
            top: '67.5%',
            transform: 'translate(-50%, -50%)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 0.4rem'
          }}>
            <span style={{
              fontFamily: 'Manrope, Arial Black, sans-serif',
              fontWeight: 900,
              fontSize: 'clamp(1.7rem, 7vw, 2.35rem)',
              color: '#ffffff',
              letterSpacing: '0.02em',
              textShadow: '0 3px 10px rgba(0,0,0,0.55)',
              lineHeight: 1
            }}>
              {tasaNormal10}
            </span>
            <svg
              viewBox="0 0 180 48"
              preserveAspectRatio="none"
              style={{ position: 'absolute', inset: '-4px -10px', width: 'calc(100% + 20px)', height: 'calc(100% + 8px)', pointerEvents: 'none' }}
            >
              <line x1="6" y1="8" x2="174" y2="40" stroke="#ef4444" strokeWidth="6" strokeLinecap="round" />
              <line x1="6" y1="40" x2="174" y2="8" stroke="#ef4444" strokeWidth="6" strokeLinecap="round" />
            </svg>
          </div>
          {/* Tasa Especial Navideña (6%) */}
          <div style={{
            position: 'absolute',
            left: '71%',
            top: '83.5%',
            transform: 'translate(-50%, -50%)'
          }}>
            <span style={{
              fontFamily: 'Manrope, Arial Black, sans-serif',
              fontWeight: 900,
              fontSize: 'clamp(1.85rem, 7.6vw, 2.55rem)',
              color: '#ffffff',
              letterSpacing: '0.02em',
              textShadow: '0 4px 12px rgba(0,0,0,0.6)',
              lineHeight: 1
            }}>
              {tasaNavidena}
            </span>
          </div>
        </div>

        <p style={{ color: 'var(--text-low)', fontSize: '0.82rem', marginTop: '1rem' }}>
          Se actualiza automáticamente desde Google Sheets (10% tachado: <b>{tasaNormal10}</b> → Navideña 6%: <b>{tasaNavidena}</b>).
        </p>
      </div>
    )
  }

  // VISTA 1: SELECCIONAR PAIS DE ORIGEN
  if (!paisOrigen && !modoGlobal) {
    return (
      <div style={{ color: 'white' }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '2rem', marginBottom: '0.5rem', color: 'var(--primary-color)' }}>
            📍 Selecciona el País Origen
          </h2>
          <p style={{ color: 'var(--text-low)', marginBottom: '1.5rem' }}>
            Elige qué país estará en el centro del árbol como moneda base.
          </p>

          {/* Pill Switcher para Modos (Detal / Mayor) */}
          <div style={{
            display: 'inline-flex',
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '100px',
            padding: '4px',
            gap: '4px',
            marginBottom: '1rem'
          }}>
            <button 
              onClick={() => setModoCalculo('detal')}
              style={{
                background: modoCalculo === 'detal' ? 'var(--primary-color)' : 'none',
                border: 'none',
                color: modoCalculo === 'detal' ? '#000' : '#fff',
                padding: '0.5rem 1.5rem',
                borderRadius: '100px',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '0.85rem',
                transition: 'all 0.3s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem'
              }}
            >
              🛍️ Detal
            </button>
            <button 
              onClick={() => setModoCalculo('mayor')}
              style={{
                background: modoCalculo === 'mayor' ? 'var(--primary-color)' : 'none',
                border: 'none',
                color: modoCalculo === 'mayor' ? '#000' : '#fff',
                padding: '0.5rem 1.5rem',
                borderRadius: '100px',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '0.85rem',
                transition: 'all 0.3s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem'
              }}
            >
              💼 Mayorista
            </button>
          </div>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
          gap: '1rem',
          maxWidth: '900px',
          margin: '0 auto'
        }}>
          {/* Promo Navideña Venezuela (Solo Detal) */}
          {modoCalculo === 'detal' && (
            <button
              onClick={() => setModoNavidadVzla(true)}
              style={{
                background: 'linear-gradient(135deg, rgba(220, 38, 38, 0.16) 0%, rgba(16, 185, 129, 0.18) 100%)',
                border: '2px solid #fbbf24',
                borderRadius: '1rem',
                padding: '1.15rem',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
                transition: 'all 0.3s ease',
                color: 'white',
                gridColumn: '1 / -1',
                boxShadow: '0 0 20px rgba(251, 191, 36, 0.18)'
              }}
            >
              <span style={{ fontSize: '2.2rem', lineHeight: 1 }}>🎄</span>
              <span style={{ fontWeight: 900, fontSize: '1.2rem', letterSpacing: '0.06em', color: '#fbbf24' }}>
                PROMO NAVIDEÑA VENEZUELA (DETAL)
              </span>
              <span style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.8)' }}>
                Tasa Normal 10% tachada → Tasa Especial Navideña 6% (lista para estados)
              </span>
            </button>
          )}

          {/* Opción Pizarra Global de Primera */}
          <button
            onClick={() => {
              setModoGlobal(true)
              const paisesLocales = todosPaises.filter(p => !isCajaDolar(p) && p.activo !== 'no')
              const size = 9
              const newChunks = []
              for (let i = 0; i < paisesLocales.length; i += size) {
                newChunks.push(paisesLocales.slice(i, i + size))
              }
              setChunks(newChunks)
            }}
            style={{
              background: 'linear-gradient(135deg, rgba(0, 198, 255, 0.1) 0%, rgba(0, 114, 255, 0.05) 100%)',
              border: '2px dashed var(--primary-color)',
              borderRadius: '1rem',
              padding: '1.2rem',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              transition: 'all 0.3s ease',
              color: 'white',
              gridColumn: '1 / -1',
              boxShadow: '0 0 15px rgba(0, 198, 255, 0.1)'
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = 'linear-gradient(135deg, rgba(0, 198, 255, 0.18) 0%, rgba(0, 114, 255, 0.12) 100%)'
              e.currentTarget.style.borderColor = '#00e5ff'
              e.currentTarget.style.boxShadow = '0 0 25px rgba(0, 198, 255, 0.3)'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = 'linear-gradient(135deg, rgba(0, 198, 255, 0.1) 0%, rgba(0, 114, 255, 0.05) 100%)'
              e.currentTarget.style.borderColor = 'var(--primary-color)'
              e.currentTarget.style.boxShadow = '0 0 15px rgba(0, 198, 255, 0.1)'
            }}
          >
            <span style={{ fontSize: '2.5rem', lineHeight: 1 }}>📊</span>
            <span style={{ fontWeight: 900, fontSize: '1.3rem', letterSpacing: '0.08em', color: 'var(--primary-color)' }}>
              PIZARRA GLOBAL
            </span>
            <span style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.6)' }}>
              Tasas de Envío y Recibo Consolidadas (Base USD/USDT)
            </span>
          </button>

          {/* Imagen "SÍ HAY": los países activos (Solo Detal) */}
          {modoCalculo === 'detal' && (
            <button
              onClick={() => setModoSiHay(true)}
              style={{
                background: 'linear-gradient(135deg, rgba(28, 143, 128, 0.35) 0%, rgba(6, 49, 47, 0.6) 100%)',
                border: '2px solid #35d63f',
                borderRadius: '1rem',
                padding: '1.2rem',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
                color: 'white',
                gridColumn: '1 / -1',
                boxShadow: '0 0 20px rgba(53, 214, 63, 0.18)'
              }}
            >
              <span style={{ fontSize: '2.2rem', lineHeight: 1 }}>✅</span>
              <span style={{ fontWeight: 900, fontSize: '1.3rem', letterSpacing: '0.08em', color: '#5cf266' }}>
                SÍ HAY
              </span>
              <span style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.8)' }}>
                Imagen con todos los países activos (lista para estados)
              </span>
            </button>
          )}

          {todosPaises.map(pais => (
            <button
              key={pais.id}
              onClick={() => setPaisOrigen(pais)}
              style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '1rem',
                padding: '1rem',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.5rem',
                transition: 'all 0.3s ease',
                color: 'white'
              }}
              onMouseEnter={e => {
                e.currentTarget.style.background = 'rgba(0,198,255,0.1)'
                e.currentTarget.style.borderColor = 'var(--primary-color)'
              }}
              onMouseLeave={e => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.03)'
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)'
              }}
            >
              <img src={getFlagUrl(pais)} alt={pais.nombre} style={{ width: '2.5rem', height: '2.5rem', borderRadius: '50%', objectFit: 'cover' }} />
              <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{pais.nombre}</span>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-low)' }}>{pais.codigo}</span>
            </button>
          ))}
        </div>
      </div>
    )
  }

  // Función para renderizar el contenido exacto de la tarjeta
  const renderCard = (chunk, isCaptureTarget, index, isOffscreenCapture = false) => (
    <div 
      className="estado-card premium-tree" 
      ref={isOffscreenCapture ? (el => captureRefs.current[index] = el) : (isCaptureTarget ? (el => cardRefs.current[index] = el) : null)}
    >
      {/* Marca de Agua (Fondo muy visible) */}
      <div className="watermark-container">
        <img 
          src="./logo-jk-transparente.png" 
          alt="Watermark 1" 
          className="estado-watermark" 
          crossOrigin="anonymous"
        />
      </div>

      {/* Branding Header */}
      <div className="estado-header-minimal">
        <img 
          src="./logo-jk-transparente.png" 
          alt="Logo JK" 
          className="header-logo" 
          crossOrigin="anonymous"
        />
        <div className="header-text">
          <h2 className="estado-title-minimal">GRUPO JK</h2>
          <p className="estado-subtitle-minimal">TASAS DE HOY DESDE {paisOrigen.codigo}</p>
        </div>
      </div>

      {/* ÁRBOL LAYOUT */}
      <div className="tree-layout">
        {/* IZQUIERDA: ORIGEN */}
        <div className="tree-left">
          <div className="tree-origin-box">
            <span className="origin-name">{paisOrigen.nombre}</span>
            <img 
              src={`${getFlagUrl(paisOrigen)}?v=canvas`} 
              alt={paisOrigen.nombre} 
              className="origin-flag"
              crossOrigin="anonymous" 
              onError={(e) => { e.target.src = 'https://cdn-icons-png.flaticon.com/512/350/350965.png' }}
            />
            <span className="origin-currency">1 {paisOrigen.codigo}</span>
          </div>
        </div>

        {/* CENTRO: LÍNEAS SVG */}
        <div className="tree-svg-container">
          <svg preserveAspectRatio="none" viewBox="0 0 100 100" className="tree-svg">
            {chunk.map((_, i) => {
              const step = 100 / chunk.length;
              const yDest = (i * step) + (step / 2);
              return (
                <path 
                  key={i}
                  d={`M 0,50 C 50,50 50,${yDest} 100,${yDest}`} 
                  className="tree-path"
                />
              )
            })}
          </svg>
        </div>

        {/* DERECHA: DESTINOS */}
        <div className="tree-right">
          {chunk.map(pais => (
            <div key={pais.id} className="tree-dest-row">
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2em', width: '55px', flexShrink: 0 }}>
                <div style={{ fontSize: '0.55em', fontWeight: 'bold', color: 'rgba(255,255,255,0.9)', textTransform: 'uppercase', textAlign: 'center', lineHeight: '1' }}>
                  {pais.nombre}
                </div>
                <img 
                  src={`${getFlagUrl(pais)}?v=canvas`} 
                  alt={pais.nombre} 
                  className="dest-flag"
                  crossOrigin="anonymous" 
                  onError={(e) => { e.target.src = FALLBACK_FLAG }}
                />
              </div>
              <div className="dest-info">
                <div className="dest-rate">{formatearTasa(pais.displayRate)}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3em', justifyContent: 'center' }}>
                  <span className="dest-name">{pais.isInverse ? `x 1 ${pais.codigo}` : pais.displayUnit}</span>
                  <span style={{
                    fontSize: '0.65em',
                    fontWeight: 700,
                    background: 'rgba(16, 185, 129, 0.15)',
                    color: '#10b981',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    padding: '0.05em 0.3em',
                    borderRadius: '0.3em',
                    lineHeight: 1
                  }}>
                    Mín: ${pais.montoMinimo || 20}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* FOOTER */}
      <div className="estado-footer-minimal" style={{
        marginTop: '0.8em',
        paddingTop: '0.8em',
        borderTop: '1px solid rgba(255, 255, 255, 0.05)',
        fontSize: '0.7em',
        color: 'rgba(255, 255, 255, 0.4)',
        textAlign: 'center',
        fontWeight: 'bold',
        letterSpacing: '0.05em'
      }}>
        <div>Mínimos referenciales por país</div>
        <div style={{ fontSize: '0.8em', color: 'rgba(255,255,255,0.25)', marginTop: '0.2em', fontWeight: 500 }}>
          Tasas sujetas a cambio • Grupo JK
        </div>
      </div>
    </div>
  );

  // VISTA DE LA PIZARRA GLOBAL CARD (HISTORIA O CUADRADO)
  const renderPizarraGlobalCard = (chunk, isCaptureTarget, index, isOffscreenCapture = false) => {
    const isSquare = formatoGlobal === 'square';
    const cardClass = isSquare ? 'premium-pizarra-square' : 'premium-pizarra-story';
    const fechaHoy = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });

    return (
      <div 
        className={`estado-card ${cardClass}`} 
        ref={isOffscreenCapture ? (el => captureRefs.current[index] = el) : (isCaptureTarget ? (el => cardRefs.current[index] = el) : null)}
        style={{
          width: isSquare ? '600px' : '450px',
          height: isSquare ? '600px' : '800px',
          flexShrink: 0,
          background: 'linear-gradient(135deg, #020b18 0%, #01040a 100%)',
          position: 'relative',
          overflow: 'hidden',
          padding: isSquare ? '1.5em 1.2em' : '1.8em 1.5em',
          display: 'flex',
          flexDirection: 'column',
          border: '1px solid rgba(255, 255, 255, 0.05)',
          borderRadius: '1.5em',
          color: 'white',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
          fontSize: isSquare ? '14px' : '16px',
          transition: 'none'
        }}
      >
        {/* Marca de Agua (Fondo muy visible) */}
        <div className="watermark-container">
          <img 
            src="./logo-jk-transparente.png" 
            alt="Watermark 1" 
            className="estado-watermark" 
            crossOrigin="anonymous"
          />
        </div>

        {/* Branding Header */}
        <div className="estado-header-minimal" style={{ marginBottom: isSquare ? '0.4em' : '0.7em', paddingBottom: isSquare ? '0.5em' : '0.8em' }}>
          <img 
            src="./logo-jk-transparente.png" 
            alt="Logo JK" 
            className="header-logo" 
            crossOrigin="anonymous"
            style={{ width: isSquare ? '3em' : '3.5em', height: isSquare ? '3em' : '3.5em' }}
          />
          <div className="header-text">
            <h2 className="estado-title-minimal" style={{ fontSize: isSquare ? '1.6em' : '1.8em', lineHeight: 1 }}>GRUPO JK</h2>
            <p className="estado-subtitle-minimal" style={{ fontSize: isSquare ? '0.8em' : '0.85em', color: 'var(--primary-color)' }}>
              PIZARRA GLOBAL • {fechaHoy}
            </p>
          </div>
        </div>

        {/* SUB-HEADER / INDICACIÓN DE BASE */}
        <div style={{
          textAlign: 'center',
          background: 'rgba(0, 198, 255, 0.06)',
          border: '1px solid rgba(0, 198, 255, 0.15)',
          padding: '0.4em 1em',
          borderRadius: '0.6em',
          fontSize: '0.85em',
          fontWeight: 'bold',
          color: 'var(--primary-color)',
          marginBottom: isSquare ? '0.5em' : '0.7em',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '0.5em',
          letterSpacing: '0.05em'
        }}>
          💵 BASE $ ECUADOR
        </div>

        {/* LISTA DE PAÍSES */}
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: isSquare ? '0.3em' : '0.45em',
          flex: 1,
          justifyContent: 'center'
        }}>
          {/* Cabecera de la tabla */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1.8fr 1fr 1fr',
            padding: '0 0.8em',
            fontSize: '0.7em',
            fontWeight: 800,
            color: 'rgba(255,255,255,0.4)',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            borderBottom: '1px solid rgba(255,255,255,0.05)',
            paddingBottom: '0.3em',
            marginBottom: '0.2em'
          }}>
            <div>País / Moneda</div>
            <div style={{ textAlign: 'right' }}>📤 Envío</div>
            <div style={{ textAlign: 'right' }}>📥 Recibo</div>
          </div>

          {chunk.map(pais => {
            const paisReferencia = todosPaises.find(p => p.id === 9);
            const rawEnvio = !seEnvia(pais) ? 0 : parseFloat(pais.tasaProveedorEnvio !== undefined ? pais.tasaProveedorEnvio : (pais.tasaProveedor || 0));
            const rawRecibo = !seRecibe(pais) ? 0 : parseFloat(pais.tasaProveedorRecibo !== undefined ? pais.tasaProveedorRecibo : (pais.tasaProveedor || 0));
            
            let tasaEnvio = 0;
            let tasaRecibo = 0;
            let tasaEnvioVIP = 0;
            let tasaMayorRST = 0;
            let tasaMayorVol = 0;
            const comVIP = obtenerComisionVIP(pais);
            
            if (rawEnvio > 0) {
              if (!paisReferencia || pais.id === paisReferencia.id) {
                tasaEnvio = calcularTasaEnvio(pais, modoCalculo);
                if (modoCalculo === 'detal' && tieneTasaVIP(pais)) {
                  tasaEnvioVIP = calcularTasaEnvioVIP(pais);
                }
                if (modoCalculo === 'mayor') {
                  if (tieneTasaMayorRST(pais)) tasaMayorRST = calcularTasaEnvioMayorRST(pais);
                  if (tieneTasaMayorVolumen(pais)) tasaMayorVol = calcularTasaEnvioMayorVolumen(pais);
                }
              } else {
                const { tasaOrigenParaDolares: tOrigE, tasaDestinoDesdeDolares: tDestE } = obtenerTasasProcesadas(paisReferencia, pais, todosPaises, modoCalculo);
                tasaEnvio = (1 / tOrigE) * tDestE;
                if (modoCalculo === 'detal' && tieneTasaVIP(pais)) {
                  const { tasaOrigenParaDolares: tOrigV, tasaDestinoDesdeDolares: tDestV } = obtenerTasasProcesadas(paisReferencia, pais, todosPaises, 'vip');
                  tasaEnvioVIP = (1 / tOrigV) * tDestV;
                }
                if (modoCalculo === 'mayor') {
                  if (tieneTasaMayorRST(pais)) {
                    const { tasaOrigenParaDolares: tOR, tasaDestinoDesdeDolares: tDR } = obtenerTasasProcesadas(paisReferencia, pais, todosPaises, 'mayor_rst');
                    tasaMayorRST = (1 / tOR) * tDR;
                  }
                  if (tieneTasaMayorVolumen(pais)) {
                    const { tasaOrigenParaDolares: tOV, tasaDestinoDesdeDolares: tDV } = obtenerTasasProcesadas(paisReferencia, pais, todosPaises, 'mayor_volumen');
                    tasaMayorVol = (1 / tOV) * tDV;
                  }
                }
              }
            }
            
            if (rawRecibo > 0) {
              if (!paisReferencia || pais.id === paisReferencia.id) {
                tasaRecibo = calcularTasaRecibo(pais, modoCalculo);
              } else {
                tasaRecibo = calcularConversionInversa(pais, paisReferencia, 1, todosPaises, modoCalculo);
              }
            }
            
            return (
              <div 
                key={pais.id} 
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1.8fr 1fr 1fr',
                  alignItems: 'center',
                  background: 'rgba(2, 11, 24, 0.7)',
                  padding: isSquare ? '0.3em 0.8em' : '0.35em 0.8em',
                  borderRadius: '0.8em',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  boxShadow: '0 2px 5px rgba(0,0,0,0.15)'
                }}
              >
                {/* País info */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6em' }}>
                  <img 
                    src={`${getFlagUrl(pais)}?v=canvas`} 
                    alt={pais.nombre} 
                    style={{
                      width: '1.8em',
                      height: '1.8em',
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      boxShadow: '0 2px 5px rgba(0,0,0,0.2)'
                    }}
                    crossOrigin="anonymous" 
                    onError={(e) => { e.target.src = FALLBACK_FLAG }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
                    <span style={{ fontSize: '0.85em', fontWeight: 700, color: 'rgba(255,255,255,0.95)', textShadow: '0 1px 2px rgba(0,0,0,0.9)' }}>{pais.nombre}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4em' }}>
                      <span style={{ fontSize: '0.65em', fontWeight: 600, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', textShadow: '0 1px 1px rgba(0,0,0,0.5)' }}>{pais.codigo}</span>
                      <span style={{
                        fontSize: '0.55em',
                        fontWeight: 700,
                        background: 'rgba(16, 185, 129, 0.15)',
                        color: '#10b981',
                        border: '1px solid rgba(16, 185, 129, 0.3)',
                        padding: '0.1em 0.35em',
                        borderRadius: '0.3em',
                        lineHeight: 1
                      }}>
                        Mín: ${pais.montoMinimo || 20}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Tasa Envío */}
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '0.95em', fontWeight: 800, color: '#10b981', textShadow: '0 1px 2px rgba(0,0,0,0.9)' }}>
                    {formatearTasa(tasaEnvio)}
                  </div>
                  {tasaEnvioVIP > 0 ? (
                    <div style={{
                      display: 'inline-block',
                      marginTop: '0.15em',
                      fontSize: '0.52em',
                      fontWeight: 800,
                      color: '#fbbf24',
                      background: 'rgba(251, 191, 36, 0.14)',
                      border: '1px solid rgba(251, 191, 36, 0.35)',
                      borderRadius: '0.35em',
                      padding: '0.1em 0.35em',
                      lineHeight: 1.2,
                      whiteSpace: 'nowrap'
                    }}>
                      ⭐ VIP {formatearTasa(tasaEnvioVIP)} (+${comVIP})
                    </div>
                  ) : (tasaMayorRST > 0 || tasaMayorVol > 0) ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.12em', marginTop: '0.12em' }}>
                      {tasaMayorRST > 0 && (
                        <div style={{
                          fontSize: '0.5em',
                          fontWeight: 800,
                          color: '#38bdf8',
                          background: 'rgba(56, 189, 248, 0.14)',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          borderRadius: '0.35em',
                          padding: '0.08em 0.35em',
                          lineHeight: 1.15,
                          whiteSpace: 'nowrap'
                        }}>
                          ⚡ RST {formatearTasa(tasaMayorRST)}
                        </div>
                      )}
                      {tasaMayorVol > 0 && (
                        <div style={{
                          fontSize: '0.5em',
                          fontWeight: 800,
                          color: '#fbbf24',
                          background: 'rgba(251, 191, 36, 0.14)',
                          border: '1px solid rgba(251, 191, 36, 0.35)',
                          borderRadius: '0.35em',
                          padding: '0.08em 0.35em',
                          lineHeight: 1.15,
                          whiteSpace: 'nowrap'
                        }}>
                          🚀 $1k+ {formatearTasa(tasaMayorVol)}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.55em', fontWeight: 600, color: 'rgba(255,255,255,0.4)', textShadow: '0 1px 1px rgba(0,0,0,0.5)' }}>
                      x 1 USD
                    </div>
                  )}
                </div>

                {/* Tasa Recibo */}
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '0.95em', fontWeight: 800, color: 'var(--primary-color)', textShadow: '0 1px 2px rgba(0,0,0,0.9)' }}>
                    {formatearTasa(tasaRecibo)}
                  </div>
                  <div style={{ fontSize: '0.55em', fontWeight: 600, color: 'rgba(255,255,255,0.4)', textShadow: '0 1px 1px rgba(0,0,0,0.5)' }}>
                    x 1 USD
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* FOOTER */}
        <div className="estado-footer-minimal" style={{
          marginTop: isSquare ? '0.4em' : '0.8em',
          paddingTop: isSquare ? '0.4em' : '0.8em',
          borderTop: '1px solid rgba(255, 255, 255, 0.05)',
          fontSize: '0.7em',
          color: 'rgba(255, 255, 255, 0.4)',
          textAlign: 'center',
          fontWeight: 'bold',
          letterSpacing: '0.05em'
        }}>
          <div>Mínimos referenciales por país</div>
          <div style={{ fontSize: '0.8em', color: 'rgba(255,255,255,0.25)', marginTop: '0.2em', fontWeight: 500 }}>
            Tasas sujetas a cambio • Grupo JK
          </div>
        </div>
      </div>
    );
  };

  // VISTA 3: PIZARRA GLOBAL
  if (modoGlobal) {
    return (
      <div style={{ color: 'white' }}>
        
        <div style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center', 
          marginBottom: '2rem', 
          maxWidth: '800px', 
          margin: '0 auto 2rem auto',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <button 
            onClick={() => {
              setModoGlobal(false)
              setChunks([])
            }}
            style={{ 
              background: 'none', 
              border: '1px solid rgba(255,255,255,0.2)', 
              color: 'white', 
              padding: '0.5rem 1rem', 
              borderRadius: '0.5rem', 
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontWeight: 600
            }}
          >
            ← Volver al Inicio
          </button>

          {/* Selectores */}
          <div style={{ display: 'flex', gap: '0.8rem', flexWrap: 'wrap' }}>
            {/* Pill Switcher para Modos (Detal / Mayor) */}
            <div style={{
              display: 'flex',
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: '100px',
              padding: '4px',
              gap: '4px'
            }}>
              <button 
                onClick={() => setModoCalculo('detal')}
                style={{
                  background: modoCalculo === 'detal' ? 'var(--primary-color)' : 'none',
                  border: 'none',
                  color: modoCalculo === 'detal' ? '#000' : '#fff',
                  padding: '0.5rem 1.2rem',
                  borderRadius: '100px',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  fontSize: '0.85rem',
                  transition: 'all 0.3s ease',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.3rem'
                }}
              >
                🛍️ Detal
              </button>
              <button 
                onClick={() => setModoCalculo('mayor')}
                style={{
                  background: modoCalculo === 'mayor' ? 'var(--primary-color)' : 'none',
                  border: 'none',
                  color: modoCalculo === 'mayor' ? '#000' : '#fff',
                  padding: '0.5rem 1.2rem',
                  borderRadius: '100px',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  fontSize: '0.85rem',
                  transition: 'all 0.3s ease',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.3rem'
                }}
              >
                💼 Mayor
              </button>
            </div>

            {/* Pill Switcher para Formatos */}
            <div style={{
              display: 'flex',
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: '100px',
              padding: '4px',
              gap: '4px'
            }}>
            <button 
              onClick={() => setFormatoGlobal('story')}
              style={{
                background: formatoGlobal === 'story' ? 'var(--primary-color)' : 'none',
                border: 'none',
                color: formatoGlobal === 'story' ? '#000' : '#fff',
                padding: '0.5rem 1.2rem',
                borderRadius: '100px',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '0.85rem',
                transition: 'all 0.3s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '0.3rem'
              }}
            >
              📱 Historia
            </button>
            <button 
              onClick={() => setFormatoGlobal('square')}
              style={{
                background: formatoGlobal === 'square' ? 'var(--primary-color)' : 'none',
                border: 'none',
                color: formatoGlobal === 'square' ? '#000' : '#fff',
                padding: '0.5rem 1.2rem',
                borderRadius: '100px',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '0.85rem',
                transition: 'all 0.3s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '0.3rem'
              }}
            >
              🟩 Cuadrado
            </button>
            <button 
              onClick={() => setFormatoGlobal('text')}
              style={{
                background: formatoGlobal === 'text' ? 'var(--primary-color)' : 'none',
                border: 'none',
                color: formatoGlobal === 'text' ? '#000' : '#fff',
                padding: '0.5rem 1.2rem',
                borderRadius: '100px',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '0.85rem',
                transition: 'all 0.3s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '0.3rem'
              }}
            >
              📝 Texto
            </button>
          </div>

          {modoCalculo === 'mayor' && (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                onClick={copiarAvisoUSDT}
                style={{
                  background: copiadoUSDT ? 'rgba(16, 185, 129, 0.25)' : 'rgba(56, 189, 248, 0.16)',
                  border: copiadoUSDT ? '1px solid #10b981' : '1px solid rgba(56, 189, 248, 0.45)',
                  color: copiadoUSDT ? '#10b981' : '#38bdf8',
                  padding: '0.5rem 1.05rem',
                  borderRadius: '100px',
                  cursor: 'pointer',
                  fontWeight: 800,
                  fontSize: '0.85rem',
                  transition: 'all 0.25s ease',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
                title="Copiar aviso mayorista de USDT"
              >
                {copiadoUSDT ? '✅ USDT Copiado' : '📋 TASA USDT'}
              </button>
              <button
                onClick={copiarAvisoBS}
                style={{
                  background: copiadoBS ? 'rgba(16, 185, 129, 0.25)' : 'rgba(251, 191, 36, 0.16)',
                  border: copiadoBS ? '1px solid #10b981' : '1px solid rgba(251, 191, 36, 0.45)',
                  color: copiadoBS ? '#10b981' : '#fbbf24',
                  padding: '0.5rem 1.05rem',
                  borderRadius: '100px',
                  cursor: 'pointer',
                  fontWeight: 800,
                  fontSize: '0.85rem',
                  transition: 'all 0.25s ease',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
                title="Copiar aviso mayorista de Bolívares"
              >
                {copiadoBS ? '✅ BS Copiado' : '📋 TASA BS'}
              </button>
            </div>
          )}
        </div>
      </div>

        <div className="generador-estados-container">
          {formatoGlobal === 'text' ? (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              width: '100%',
              maxWidth: '500px',
              margin: '0 auto 2rem',
              background: 'linear-gradient(135deg, #020b18 0%, #01040a 100%)',
              padding: '2rem 1.5rem',
              borderRadius: '1.5rem',
              border: '1px solid rgba(255, 255, 255, 0.05)',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)'
            }}>
              <p style={{ color: 'var(--text-low)', fontSize: '0.85rem', marginBottom: '1.2rem', textAlign: 'center', fontWeight: 500 }}>
                Copia el texto de abajo para compartirlo directamente en WhatsApp
              </p>
              
              <div style={{
                background: 'rgba(0, 0, 0, 0.3)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '1rem',
                padding: '1.5rem',
                width: '100%',
                color: '#fff',
                fontFamily: 'monospace',
                whiteSpace: 'pre-wrap',
                fontSize: '0.9rem',
                lineHeight: '1.5',
                textAlign: 'left',
                maxHeight: '380px',
                overflowY: 'auto',
                marginBottom: '1.5rem',
                boxShadow: 'inset 0 2px 10px rgba(0,0,0,0.5)'
              }}>
                {generarTextoPizarra()}
              </div>

              <button 
                onClick={copiarAlPortapapeles}
                className="btn-primary"
                style={{
                  padding: '1rem',
                  fontWeight: 'bold',
                  fontSize: '1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  width: '100%',
                  background: copiado ? '#10b981' : 'var(--primary-color)',
                  color: '#000',
                  transition: 'all 0.3s ease',
                  border: 'none',
                  borderRadius: '0.8rem',
                  cursor: 'pointer'
                }}
              >
                {copiado ? (
                  <>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                    <span>¡Copiado con Éxito! 👍</span>
                  </>
                ) : (
                  <>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                    <span>Copiar Texto Pizarra</span>
                  </>
                )}
              </button>
            </div>
          ) : (
            chunks.map((chunk, index) => {
              const isExpanded = expandido === index;
              const isSquare = formatoGlobal === 'square';
              const cardH = isSquare ? 225 : 400; // Alto visual en miniatura
              const scaleFactor = isSquare ? 0.375 : 0.5; // Escala para ajustar a 225px de ancho visual

              return (
                <div key={index} className="estado-card-wrapper" style={{ alignItems: 'center' }}>
                  <p style={{ color: 'var(--text-low)', fontSize: '0.8rem', marginBottom: '-0.5rem' }}>
                    Haz clic en la imagen para verla en tamaño completo
                  </p>
                  
                  {/* Contenedor del Preview (Miniatura) */}
                  <div 
                    style={{
                      width: '225px',
                      height: `${cardH}px`,
                      position: 'relative',
                      overflow: 'hidden',
                      borderRadius: '1.5rem',
                      cursor: 'zoom-in',
                      border: '1px solid rgba(255,255,255,0.2)',
                      boxShadow: '0 10px 30px rgba(0,0,0,0.5)'
                    }}
                    onClick={() => toggleExpandido(index)}
                  >
                    <div style={{
                      transform: `scale(${scaleFactor})`,
                      transformOrigin: 'top left',
                      width: isSquare ? '600px' : '450px',
                      height: isSquare ? '600px' : '800px'
                    }}>
                      {renderPizarraGlobalCard(chunk, !isExpanded, index)}
                    </div>
                  </div>

                  {/* Botón Descargar */}
                  <button 
                    onClick={() => descargarPizarraImagen(index)}
                    className="btn-primary"
                    style={{ padding: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontWeight: 'bold', width: '225px' }}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="7 10 12 15 17 10"></polyline>
                      <line x1="12" y1="15" x2="12" y2="3"></line>
                    </svg>
                    Descargar Parte {index + 1}
                  </button>

                  {/* Modal Full Screen (Visible cuando el usuario hace clic en el preview) */}
                  {isExpanded && (
                    <div className="modal-overlay" onClick={() => toggleExpandido(null)}>
                      <div 
                        className="modal-content" 
                        onClick={e => e.stopPropagation()} 
                        style={{
                          transform: isSquare ? 'scale(0.85)' : 'scale(0.85)',
                          transformOrigin: 'center center'
                        }}
                      >
                        {renderPizarraGlobalCard(chunk, isExpanded, index)}
                      </div>
                    </div>
                  )}

                  {/* Renderizado sin escala fuera de pantalla para captura ultra nítida y segura */}
                  <div style={{ position: 'fixed', left: '-99999px', top: 0, opacity: 0, pointerEvents: 'none', zIndex: -1 }}>
                    {renderPizarraGlobalCard(chunk, false, index, true)}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    );
  }

  // VISTA 2: GENERADOR DE ESTADOS (ÁRBOL MINIMALISTA)
  return (
    <div style={{ color: 'white' }}>
      
      <div style={{ 
        display: 'flex', 
        justifyContent: 'space-between', 
        alignItems: 'center', 
        marginBottom: '2rem', 
        maxWidth: '800px', 
        margin: '0 auto 2rem auto',
        flexWrap: 'wrap',
        gap: '1rem'
      }}>
        <button 
          onClick={() => setPaisOrigen(null)}
          style={{ background: 'none', border: '1px solid rgba(255,255,255,0.2)', color: 'white', padding: '0.5rem 1rem', borderRadius: '0.5rem', cursor: 'pointer', fontWeight: 600 }}
        >
          ← Cambiar Origen
        </button>

        {/* Pill Switcher para Modos (Detal / Mayor) */}
        <div style={{
          display: 'flex',
          background: 'rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '100px',
          padding: '4px',
          gap: '4px'
        }}>
          <button 
            onClick={() => setModoCalculo('detal')}
            style={{
              background: modoCalculo === 'detal' ? 'var(--primary-color)' : 'none',
              border: 'none',
              color: modoCalculo === 'detal' ? '#000' : '#fff',
              padding: '0.5rem 1.2rem',
              borderRadius: '100px',
              cursor: 'pointer',
              fontWeight: 'bold',
              fontSize: '0.85rem',
              transition: 'all 0.3s ease',
              display: 'flex',
              alignItems: 'center',
              gap: '0.3rem'
            }}
          >
            🛍️ Detal
          </button>
          <button 
            onClick={() => setModoCalculo('mayor')}
            style={{
              background: modoCalculo === 'mayor' ? 'var(--primary-color)' : 'none',
              border: 'none',
              color: modoCalculo === 'mayor' ? '#000' : '#fff',
              padding: '0.5rem 1.2rem',
              borderRadius: '100px',
              cursor: 'pointer',
              fontWeight: 'bold',
              fontSize: '0.85rem',
              transition: 'all 0.3s ease',
              display: 'flex',
              alignItems: 'center',
              gap: '0.3rem'
            }}
          >
            💼 Mayor
          </button>
        </div>

        <div style={{ textAlign: 'right' }}>
          <span style={{ color: 'var(--text-low)', fontSize: '0.9rem' }}>Base Actual:</span>
          <div style={{ fontWeight: 'bold', color: 'var(--primary-color)' }}>{paisOrigen.nombre} ({paisOrigen.codigo})</div>
        </div>
      </div>

      <div className="generador-estados-container">
        {chunks.map((chunk, index) => {
          const isExpanded = expandido === index;
          
          return (
          <div key={index} className="estado-card-wrapper" style={{ alignItems: 'center' }}>
            <p style={{ color: 'var(--text-low)', fontSize: '0.8rem', marginBottom: '-0.5rem' }}>
              Haz clic en la imagen para verla en tamaño completo
            </p>
            
            {/* Contenedor del Preview (Miniatura) */}
            <div 
              style={{
                width: '225px',
                height: '400px',
                position: 'relative',
                overflow: 'hidden',
                borderRadius: '1.5rem',
                cursor: 'zoom-in',
                border: '1px solid rgba(255,255,255,0.2)',
                boxShadow: '0 10px 30px rgba(0,0,0,0.5)'
              }}
              onClick={() => toggleExpandido(index)}
            >
              {/* Contenedor que escala la tarjeta original 450x800 a 50% usando transform CSS puro */}
              <div style={{
                transform: 'scale(0.5)',
                transformOrigin: 'top left',
                width: '450px',
                height: '800px'
              }}>
                {renderCard(chunk, !isExpanded, index)}
              </div>
            </div>
            {/* Botón Descargar */}
            <button 
              onClick={() => descargarImagen(index)}
              className="btn-primary"
              style={{ padding: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontWeight: 'bold', width: '225px' }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="7 10 12 15 17 10"></polyline>
                <line x1="12" y1="15" x2="12" y2="3"></line>
              </svg>
              Descargar Parte {index + 1}
            </button>

            {/* Modal Full Screen (Visible cuando el usuario hace clic en el preview) */}
            {isExpanded && (
              <div className="modal-overlay" onClick={() => toggleExpandido(null)}>
                <div 
                  className="modal-content" 
                  onClick={e => e.stopPropagation()} 
                  style={{
                    /* En móviles muy pequeños, reducimos un poco el scale visual del modal, pero el DOM sigue siendo 450x800 para html2canvas */
                    transform: 'scale(0.85)',
                    transformOrigin: 'center center'
                  }}
                >
                  {renderCard(chunk, isExpanded, index)}
                </div>
              </div>
            )}

            {/* Renderizado sin escala fuera de pantalla para captura ultra nítida y segura */}
            <div style={{ position: 'fixed', left: '-99999px', top: 0, opacity: 0, pointerEvents: 'none', zIndex: -1 }}>
              {renderCard(chunk, false, index, true)}
            </div>
          </div>
        )})}
      </div>
    </div>
  )
}
