import { useState, useEffect, useRef } from 'react'
import { cargarPaises, calcularTasaPublica, calcularConversion, calcularConversionInversa, calcularConversionVIP, calcularConversionInversaVIP, tieneTasaVIP, obtenerComisionVIP, tieneTasaMayorRST, tieneTasaMayorVolumen, isCajaDolar, formatearMonto, calcularTasaEnvio, calcularTasaRecibo, seEnvia, seRecibe, getFlagUrl, isCustomFlag, isEfectivoVenSubEntry, agruparEfectivoVenezuela, buscarEfectivoVenezuela, getPaisesParaSelector, parsearMonto, formatearMontoInput, obtenerTasasProcesadas } from './constants'
import { supabase } from './lib/supabase'

// Componente interno para selector de países con buscador responsivo
function PaisSelector({ label, paises, selected, onSelect, evGrupos = [], onSelectEV, noBottomRadius = false, hideLabel = false }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 600)
  const [keyboardOffset, setKeyboardOffset] = useState(0)
  const [visibleHeight, setVisibleHeight] = useState(window.innerHeight)
  const containerRef = useRef(null)

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 600)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Detectar teclado virtual y subir la bottom sheet para que el buscador siempre sea visible
  useEffect(() => {
    if (!open || !isMobile) return
    const vv = window.visualViewport
    if (!vv) return
    const handleVV = () => {
      const offset = window.innerHeight - vv.height - vv.offsetTop
      setKeyboardOffset(Math.max(0, offset))
      setVisibleHeight(vv.height)
    }
    vv.addEventListener('resize', handleVV)
    vv.addEventListener('scroll', handleVV)
    handleVV()
    return () => {
      vv.removeEventListener('resize', handleVV)
      vv.removeEventListener('scroll', handleVV)
      setKeyboardOffset(0)
      setVisibleHeight(window.innerHeight)
    }
  }, [open, isMobile])

  const normalize = str => str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const searchNorm = normalize(search);
  const filtered = paises.filter(p =>
    normalize(p.nombre).includes(searchNorm) ||
    (p.codigo || '').toLowerCase().includes(search.toLowerCase()) ||
    (p.iso2 || '').toLowerCase().includes(search.toLowerCase()) ||
    normalize(p.moneda || '').includes(searchNorm)
  )
  // Efectivo Venezuela directo por estado o ciudad ("merida", "valencia"), sin escribir antes "efectivo"
  const filasEV = onSelectEV ? buscarEfectivoVenezuela(evGrupos, search) : []

  const renderList = () => (
    <div style={{ flex: 1, overflowY: 'auto', padding: '0.4rem' }} className="custom-scroll">
      {filtered.map(p => (
        <div 
          key={p.id}
          onClick={() => { onSelect(p.id); setOpen(false); setSearch(''); }}
          style={{
            padding: '1rem', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '0.8rem',
            borderRadius: '0.7rem',
            background: selected?.id === p.id ? 'rgba(16,185,129,0.15)' : 'transparent',
            transition: 'all 0.2s',
            marginBottom: '4px'
          }}
          className="selector-item"
        >
          <img 
            src={getFlagUrl(p)}
            alt={p.nombre}
            style={{ width: isCustomFlag(p) ? '2.5rem' : '1.8rem', height: isCustomFlag(p) ? '2.5rem' : '1.2rem', objectFit: 'contain', borderRadius: isCustomFlag(p) ? '0' : '3px' }}
          />
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span style={{ fontSize: '1rem', fontWeight: selected?.id === p.id ? 700 : 500, color: 'white' }}>{p.nombre}</span>
              <span style={{ fontSize: '0.65rem', fontWeight: 700, color: '#10b981', background: 'rgba(16,185,129,0.1)', padding: '0.1rem 0.4rem', borderRadius: '0.3rem' }}>
                Mín: ${p.montoMinimo || 20}
              </span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-low)', textTransform: 'uppercase' }}>{p.moneda}</div>
          </div>
          <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--primary-color)', background: 'rgba(16,185,129,0.1)', padding: '0.2rem 0.6rem', borderRadius: '0.4rem' }}>
            {p.codigo}
          </span>
        </div>
      ))}
      {filasEV.map(f => (
        <div 
          key={f.clave}
          onClick={() => { onSelectEV(f); setOpen(false); setSearch(''); }}
          style={{
            padding: '1rem', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '0.8rem',
            borderRadius: '0.7rem',
            background: f.pais && selected?.id === f.pais.id ? 'rgba(16,185,129,0.15)' : 'transparent',
            transition: 'all 0.2s',
            marginBottom: '4px'
          }}
          className="selector-item"
        >
          <span style={{ width: '2.5rem', textAlign: 'center', fontSize: '1.4rem' }}>📍</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '1rem', fontWeight: 600, color: 'white' }}>{f.estado}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-low)' }}>
              Efectivo Venezuela{f.detalle ? ` · ${f.detalle}` : ''}
            </div>
          </div>
          <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--primary-color)', background: 'rgba(16,185,129,0.1)', padding: '0.2rem 0.6rem', borderRadius: '0.4rem' }}>
            {f.pais ? 'USD' : 'USD →'}
          </span>
        </div>
      ))}
      {filtered.length === 0 && filasEV.length === 0 && (
        <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-low)', fontSize: '0.9rem' }}>
          No encontramos "{search}" 🔍
        </div>
      )}
    </div>
  )

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {!hideLabel && (
        <label style={{ display: 'block', fontSize: '0.75rem', letterSpacing: '0.1em', color: 'var(--text-low)', marginBottom: '0.6rem', textTransform: 'uppercase', fontWeight: 700 }}>
          {label}
        </label>
      )}
      <div 
        onClick={() => setOpen(!open)}
        className="input-field"
        style={{ 
          cursor: 'pointer', 
          display: 'flex', 
          alignItems: 'center', 
          gap: '0.75rem',
          height: '3.8rem',
          padding: '0 1.25rem',
          borderBottomLeftRadius: noBottomRadius ? 0 : '1.5rem',
          borderBottomRightRadius: noBottomRadius ? 0 : '1.5rem',
          transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
        }}
      >
        {selected ? (
          <img 
            src={getFlagUrl(selected)}
            alt={selected.nombre}
            style={{ width: isCustomFlag(selected) ? '2.2rem' : '1.6rem', height: isCustomFlag(selected) ? '2.2rem' : '1.1rem', objectFit: 'contain', borderRadius: isCustomFlag(selected) ? '0' : '3px' }}
          />
        ) : <span style={{fontSize: '1.2rem'}}>🌐</span>}
        <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 600, fontSize: '1.05rem' }}>
          {selected ? selected.nombre : 'Elije un país...'}
        </span>
        <span style={{ fontSize: '0.7rem', opacity: 0.6, transition: 'transform 0.4s', transform: open ? 'rotate(180deg)' : 'rotate(0)' }}>▼</span>
      </div>

      {open && (
        <>
          {/* Overlay para cerrar al hacer clic fuera (móvil y desktop) */}
          <div 
            className="mobile-overlay" 
            onClick={() => { setOpen(false); setSearch(''); }} 
            style={{ display: isMobile ? 'block' : 'block', position: 'fixed', inset: 0, zIndex: isMobile ? undefined : 999, background: isMobile ? undefined : 'transparent' }}
          />
          
          <div 
            className={isMobile ? 'bottom-sheet' : ''} 
            style={isMobile ? { 
              bottom: `${keyboardOffset}px`,
              maxHeight: `${Math.min(visibleHeight * 0.9, visibleHeight - 20)}px`
            } : {
              position: 'absolute', top: '105%', left: 0, right: 0, zIndex: 1000,
              background: 'var(--surface-high)', backdropFilter: 'blur(30px)',
              border: '1px solid var(--glass-border)', borderRadius: '1.25rem',
              overflow: 'hidden', boxShadow: '0 25px 60px rgba(0,0,0,0.6)',
              animation: 'fadeIn 0.2s ease-out'
            }}
          >
            {isMobile && <div className="bottom-sheet-header" />}
            
            <div style={{ padding: '1rem', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ position: 'relative' }}>
                <input 
                  autoFocus
                  type="text"
                  placeholder={evGrupos.length ? "País, estado o ciudad..." : "Escribe el nombre o código..."}
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  onClick={e => e.stopPropagation()}
                  style={{
                    width: '100%', padding: '1rem 1rem 1rem 3rem', background: 'rgba(0,0,0,0.2)',
                    border: '1px solid rgba(255,255,255,0.1)', borderRadius: '1rem',
                    color: 'white', outline: 'none', fontSize: '1rem'
                  }}
                />
                <span style={{ position: 'absolute', left: '1.2rem', top: '50%', transform: 'translateY(-50%)', opacity: 0.5 }}>🔍</span>
              </div>
            </div>

            {renderList()}
            
            {isMobile && (
              <div style={{ padding: '1rem', borderTop: '1px solid rgba(255,255,255,0.05)', textAlign: 'center' }}>
                <button 
                  onClick={() => { setOpen(false); setSearch(''); }}
                  style={{ width: '100%', padding: '1rem', borderRadius: '1rem', border: 'none', background: 'var(--surface-high)', color: 'white', fontWeight: 600 }}
                >
                  Cerrar
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export default function Cotizador({ modo = 'detal', profile, onSwitchMode }) {
  const [paises, setPaises] = useState([])
  const [paisesSelector, setPaisesSelector] = useState([])
  const [origen, setOrigen] = useState(null)
  const [destino, setDestino] = useState(null)
  const [monto, setMonto] = useState('')
  const [montoRecibir, setMontoRecibir] = useState('')
  const [tasaDisplay, setTasaDisplay] = useState({ base: '', valor: 0, unidad: '' })
  const [lastEdited, setLastEdited] = useState('enviar')
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 600)
  const [errorDismissed, setErrorDismissed] = useState(false)
  const [efectivoVenNoticeDismissed, setEfectivoVenNoticeDismissed] = useState(false)
  // Sub-menú Efectivo Venezuela
  const [showEVMenu, setShowEVMenu] = useState(false)
  const [evGrupos, setEvGrupos] = useState([])
  const [evEstadoSeleccionado, setEvEstadoSeleccionado] = useState(null)
  const [evSelectTarget, setEvSelectTarget] = useState('destino') // 'origen' | 'destino'
  
  const [copiadoTipo, setCopiadoTipo] = useState(null) // 'enviar' | 'recibir' | 'tasa' | null

  const handleCopiar = (valor, tipo) => {
    if (!valor) return
    navigator.clipboard.writeText(valor)
    setCopiadoTipo(tipo)
    setTimeout(() => setCopiadoTipo(null), 2000)
  }
  
  const [procesandoEnlace, setProcesandoEnlace] = useState(false)
  const [usarTasaVIP, setUsarTasaVIP] = useState(false)
  const [tipoTasaMayor, setTipoTasaMayor] = useState('mayor') // 'mayor' (x Cuenta) | 'mayor_rst' | 'mayor_volumen' ($1,000+)

  const esMayor = modo === 'mayor'
  const isEfectivoVen = (p) => p?.nombre?.toUpperCase().includes('EFECTIVO VENEZUELA') || p?.nombre?.toUpperCase().includes('EFECTIVO VEN');
  const esPromoNavidenaVzla = Boolean(!esMayor && destino && destino.codigo === 'VES' && !isEfectivoVen(destino) && !tieneTasaVIP(destino) && Number(destino.margenEnvio) <= 6)
  const vipDisponible = !esMayor && destino && tieneTasaVIP(destino) && !isEfectivoVen(destino)
  const vipActivo = Boolean(vipDisponible && usarTasaVIP)
  const comisionVIPUSD = vipDisponible ? obtenerComisionVIP(destino) : 0

  const mayorRSTDisponible = Boolean(esMayor && destino && tieneTasaMayorRST(destino) && !isEfectivoVen(destino))
  const mayorVolDisponible = Boolean(esMayor && destino && tieneTasaMayorVolumen(destino) && !isEfectivoVen(destino))
  const mayorExtrasDisponibles = mayorRSTDisponible || mayorVolDisponible

  useEffect(() => {
    if (!vipDisponible && usarTasaVIP) {
      setUsarTasaVIP(false)
    }
  }, [vipDisponible, usarTasaVIP])

  useEffect(() => {
    if (!esMayor) {
      if (tipoTasaMayor !== 'mayor') setTipoTasaMayor('mayor')
      return
    }
    if (tipoTasaMayor === 'mayor_rst' && !mayorRSTDisponible) {
      setTipoTasaMayor('mayor')
    } else if (tipoTasaMayor === 'mayor_volumen' && !mayorVolDisponible) {
      setTipoTasaMayor('mayor')
    }
  }, [esMayor, tipoTasaMayor, mayorRSTDisponible, mayorVolDisponible])

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 600)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    if (destino && isEfectivoVen(destino)) {
      setEfectivoVenNoticeDismissed(false);
    }
  }, [destino])

  const guardarSeleccionOrigen = (p) => {
    if (p) {
      localStorage.setItem('jk_last_origen', p.id)
      localStorage.setItem('jk_last_origen_nombre', p.nombre || '')
      localStorage.setItem('jk_last_origen_codigo', p.codigo || '')
    } else {
      localStorage.removeItem('jk_last_origen')
      localStorage.removeItem('jk_last_origen_nombre')
      localStorage.removeItem('jk_last_origen_codigo')
    }
  }

  const guardarSeleccionDestino = (p) => {
    if (p) {
      localStorage.setItem('jk_last_destino', p.id)
      localStorage.setItem('jk_last_destino_nombre', p.nombre || '')
      localStorage.setItem('jk_last_destino_codigo', p.codigo || '')
    } else {
      localStorage.removeItem('jk_last_destino')
      localStorage.removeItem('jk_last_destino_nombre')
      localStorage.removeItem('jk_last_destino_codigo')
    }
  }

  useEffect(() => {
    const todos = cargarPaises()
    const selectorPaises = getPaisesParaSelector(todos)
    setPaises(todos)
    setPaisesSelector(selectorPaises)
    setEvGrupos(agruparEfectivoVenezuela(todos))
    
    // Opciones completas (base + sub-items como Zelle/EV/etc)
    const opcionesGlobales = [...todos, ...selectorPaises];

    const findSavedPais = (savedId, savedNombre, savedCodigo, fallbackId) => {
      let found = null
      if (savedId) {
        found = opcionesGlobales.find(x => String(x.id) === String(savedId))
      }
      if (!found && savedNombre) {
        found = opcionesGlobales.find(x => x.nombre?.toLowerCase() === savedNombre.toLowerCase())
      }
      if (!found && savedCodigo) {
        found = opcionesGlobales.find(x => x.codigo?.toUpperCase() === savedCodigo.toUpperCase())
      }
      if (!found && fallbackId) {
        found = todos.find(p => p.id === fallbackId)
      }
      return found
    }

    const savedOrigenId = localStorage.getItem('jk_last_origen')
    const savedOrigenNombre = localStorage.getItem('jk_last_origen_nombre')
    const savedOrigenCodigo = localStorage.getItem('jk_last_origen_codigo')

    const savedDestinoId = localStorage.getItem('jk_last_destino')
    const savedDestinoNombre = localStorage.getItem('jk_last_destino_nombre')
    const savedDestinoCodigo = localStorage.getItem('jk_last_destino_codigo')

    const defaultOrigen = findSavedPais(savedOrigenId, savedOrigenNombre, savedOrigenCodigo, 9)
    const defaultDestino = findSavedPais(savedDestinoId, savedDestinoNombre, savedDestinoCodigo, 8)

    setOrigen(defaultOrigen)
    setDestino(defaultDestino)

    const savedMonto = localStorage.getItem('jk_last_monto')
    if (savedMonto) {
      setMonto(formatearMontoInput(savedMonto))
    }
  }, [])

  useEffect(() => {
    if (origen && destino && paises.length > 0) {
      const modoEfectivo = esMayor ? tipoTasaMayor : (vipActivo ? 'vip' : modo)
      const tOrigenRecibo = calcularTasaRecibo(origen, modo)
      const tDestinoEnvio = calcularTasaEnvio(destino, modoEfectivo)
      const isDisp = tOrigenRecibo > 0 && tDestinoEnvio > 0 && seRecibe(origen) && seEnvia(destino)

      const numMonto = parsearMonto(monto)
      const numMontoRecibir = parsearMonto(montoRecibir)

      if (isDisp) {
        const tc = calcularConversion(origen, destino, 1, paises, modoEfectivo)
        if (isCajaDolar(origen) && !isCajaDolar(destino)) {
          setTasaDisplay({ base: `1 ${origen.codigo}`, valor: tc, unidad: destino.codigo })
        } else if (!isCajaDolar(origen) && (isCajaDolar(destino) || ['EUR', 'GBP', 'EU'].includes(destino.codigo))) {
          const tcInverso = calcularConversionInversa(origen, destino, 1, paises, modoEfectivo)
          setTasaDisplay({ base: `1 ${destino.codigo}`, valor: tcInverso, unidad: origen.codigo })
        } else {
          setTasaDisplay({ base: `1 ${origen.codigo}`, valor: tc, unidad: destino.codigo })
        }
      }

      if (lastEdited === 'enviar' && monto !== '') {
        if (isDisp && numMonto > 0) {
          const res = vipActivo
            ? calcularConversionVIP(origen, destino, numMonto, paises)
            : calcularConversion(origen, destino, numMonto, paises, modoEfectivo)
          setMontoRecibir(formatearMontoInput(res.toFixed(2)))
        } else if (numMonto === 0) {
          setMontoRecibir('0')
        }
      } else if (lastEdited === 'recibir' && montoRecibir !== '') {
        if (isDisp && numMontoRecibir > 0) {
          const nuevoMonto = vipActivo
            ? calcularConversionInversaVIP(origen, destino, numMontoRecibir, paises)
            : calcularConversionInversa(origen, destino, numMontoRecibir, paises, modoEfectivo)
          setMonto(formatearMontoInput(nuevoMonto.toFixed(2)))
        } else {
          setMonto('0')
        }
      }
    }
  }, [origen, destino, paises, monto, montoRecibir, lastEdited, modo, esMayor, vipActivo, tipoTasaMayor])


  const handleMontoEnviarChange = (valStr) => {
    setLastEdited('enviar')
    if (valStr === '') {
      setMonto('')
      setMontoRecibir('')
      localStorage.removeItem('jk_last_monto')
      return
    }
    // Quitar comas de miles y permitir solo dígitos y un punto decimal
    let limpio = valStr.replace(/,/g, '').replace(/[^0-9.]/g, '')
    if ((limpio.match(/\./g) || []).length > 1) return
    
    const formatted = formatearMontoInput(limpio)
    setMonto(formatted)
    localStorage.setItem('jk_last_monto', limpio)
  }

  const handleMontoRecibirChange = (valStr) => {
    setLastEdited('recibir')
    if (valStr === '') {
      setMontoRecibir('')
      setMonto('')
      localStorage.removeItem('jk_last_monto')
      return
    }
    let limpio = valStr.replace(/,/g, '').replace(/[^0-9.]/g, '')
    if ((limpio.match(/\./g) || []).length > 1) return

    setMontoRecibir(formatearMontoInput(limpio))
  }

  const handleOrigen = (id) => {
    // Si es el placeholder de Efectivo Venezuela, abrir sub-menú para ORIGEN
    if (id === 'ev-placeholder') {
      setEvSelectTarget('origen')
      setShowEVMenu(true)
      setEvEstadoSeleccionado(null)
      return
    }
    const p = paises.find(p => String(p.id) === String(id)) || paisesSelector.find(p => String(p.id) === String(id))
    if (!p) return
    setOrigen(p)
    guardarSeleccionOrigen(p)
    
    setErrorDismissed(false)

    // No permitir mismo país en ambos lados
    if (destino && String(destino.id) === String(p.id)) {
      setDestino(null)
      guardarSeleccionDestino(null)
    }
  }

  const handleDestino = (id) => {
    // Si es el placeholder de Efectivo Venezuela, abrir sub-menú
    if (id === 'ev-placeholder') {
      setEvSelectTarget('destino')
      setShowEVMenu(true)
      setEvEstadoSeleccionado(null)
      return
    }
    const p = paises.find(p => String(p.id) === String(id)) || paisesSelector.find(p => String(p.id) === String(id))
    setDestino(p)
    guardarSeleccionDestino(p)

    setErrorDismissed(false)

    if (origen && String(origen.id) === String(p.id)) {
      setOrigen(null)
      guardarSeleccionOrigen(null)
    }
  }

  // Handler para selección final de Efectivo Venezuela
  const handleEVSelect = (paisEV, lado = evSelectTarget) => {
    if (lado === 'origen') {
      setOrigen(paisEV)
      guardarSeleccionOrigen(paisEV)
    } else {
      setDestino(paisEV)
      guardarSeleccionDestino(paisEV)
    }
    setShowEVMenu(false)
    setEvEstadoSeleccionado(null)
    setErrorDismissed(false)
  }

  // Eligió un estado o ciudad desde el buscador: si falta la ciudad, se abre el sub-menú ya en ese estado
  const handleEVBuscado = (fila, lado) => {
    if (fila.pais) { handleEVSelect(fila.pais, lado); return }
    setEvSelectTarget(lado)
    setEvEstadoSeleccionado(fila.grupo)
    setShowEVMenu(true)
  }

  const intercambiar = () => {
    const tempO = origen
    const tempD = destino
    setOrigen(tempD)
    setDestino(tempO)

    setErrorDismissed(false)

    guardarSeleccionOrigen(tempD)
    guardarSeleccionDestino(tempO)
  }

  const tasaPublicaOrigen = origen ? calcularTasaPublica(origen) : 0
  const tasaPublicaDestino = destino ? calcularTasaPublica(destino) : 0

  // (columna "País activo" de la hoja: si está en No, o solo del otro lado, es como si no hubiera tasa)
  const tOrigenCheck = origen ? (seRecibe(origen) ? calcularTasaRecibo(origen) : 0) : 1;
  const tDestinoCheck = destino ? (seEnvia(destino) ? calcularTasaEnvio(destino) : 0) : 1;
  const isDisponible = origen && destino ? (tOrigenCheck > 0 && tDestinoCheck > 0) : true;

  const getMotivoNoDisponible = () => {
    if (!origen || !destino || isDisponible) return '';
    const cerrado = [origen, destino].find(p => p.activo === 'no')
    if (cerrado) return `${cerrado.nombre} no está disponible por ahora.`
    if (tOrigenCheck === 0 && tDestinoCheck === 0) {
      return `Por el momento no estamos recibiendo ${origen.moneda} (${origen.nombre}) ni enviando hacia ${destino.nombre}.`;
    } else if (tOrigenCheck === 0) {
      return `En el caso de ${origen.nombre}, es que no recibimos ${origen.moneda} por el momento.`;
    } else if (tDestinoCheck === 0) {
      return `En el caso de ${destino.nombre}, es que no tenemos envíos en ${destino.moneda} por el momento.`;
    }
    return `La tasa de cambio para ${origen.nombre} o ${destino.nombre} está en actualización.`;
  }

  // Texto explicativo
  const explicacion = () => {
    if (!origen || !destino || !monto) return ''
    const codOrigen = origen.codigo
    const codDestino = destino.codigo
    const numMonto = parsearMonto(monto)
    const numMontoRecibir = parsearMonto(montoRecibir)
    const resFormateado = formatearMonto(numMontoRecibir, codDestino)
    const montoEnvFormateado = formatearMonto(numMonto, codOrigen)
    const labelMayor = esMayor && mayorExtrasDisponibles
      ? (tipoTasaMayor === 'mayor_rst' ? ' (⚡ Tasa RST)' : tipoTasaMayor === 'mayor_volumen' ? ' (🚀 Tasa $1,000+)' : ' (🏦 Tasa x Cuenta)')
      : ''
    const numMontoVIP = parsearMonto(monto)
    const totalDepVIP = (vipActivo && isCajaDolar(origen) && numMontoVIP > 0)
      ? ` • Total a depositar: $${formatearMonto(numMontoVIP + comisionVIPUSD)} USD`
      : ''
    const notaVIP = vipActivo ? ` (⭐ Tasa VIP • +$${formatearMonto(comisionVIPUSD)} USD comisión${totalDepVIP})` : ''
    
    return `Estás enviando ${montoEnvFormateado} ${codOrigen} (${origen.nombre}) → ${resFormateado} ${codDestino} (${destino.nombre})${notaVIP}${labelMayor}`
  }

  const handleGenerarCotizacion = async (vendedorWhatsapp, nombreVendedor) => {
    // Verificar si hay usuario logueado
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) {
      alert("⚠️ Por favor, inicia sesión para realizar transacciones y hacer el seguimiento.");
      window.location.hash = '#/login';
      return;
    }

    // Datos del usuario desde metadata o perfil
    const nombreUsuario = user.user_metadata?.nombre || user.email.split('@')[0];
    const whatsappUsuario = user.user_metadata?.whatsapp || '';

    setProcesandoEnlace(true)
    const codigoUnico = `JK-${Math.floor(1000 + Math.random() * 9000)}`;
    const subTipoMayor = tipoTasaMayor === 'mayor_rst' ? 'Mayorista RST' : tipoTasaMayor === 'mayor_volumen' ? 'Mayorista $1,000+' : 'Mayorista';

    try {
      const { data, error } = await supabase.from('transacciones').insert([{
        codigo: codigoUnico,
        nombre_cliente: nombreUsuario,
        whatsapp_cliente: whatsappUsuario,
        user_id: user.id, // Enlace a la cuenta
        pais_origen: origen.nombre,
        moneda_origen: origen.codigo,
        monto_enviado: parseFloat(parsearMonto(monto)),
        pais_destino: destino.nombre,
        moneda_destino: destino.codigo,
        monto_recibir: parseFloat(parsearMonto(montoRecibir)),
        tasa_pactada: tasaDisplay.valor,
        tipo_cliente: modo === 'mayor' ? subTipoMayor : (vipActivo ? 'Estándar VIP' : 'Estándar'),
        vendedor: nombreVendedor
      }])
      
      if(error) console.error("Error al guardar transacción:", error);
    } catch(err) {
      console.error(err)
    }

    setProcesandoEnlace(false)

    const montEnv = formatearMonto(parsearMonto(monto), origen.codigo);
    const montRec = formatearMonto(parsearMonto(montoRecibir), destino.codigo);
    const msjTasa = `${tasaDisplay.base} = ${formatearMonto(tasaDisplay.valor, tasaDisplay.unidad)} ${tasaDisplay.unidad}`;
    const numMontoVIPMsg = parsearMonto(monto);
    const totalDepMsg = (vipActivo && isCajaDolar(origen) && numMontoVIPMsg > 0)
      ? ` • Total a depositar: $${formatearMonto(numMontoVIPMsg + comisionVIPUSD)} USD`
      : '';
    const lineaVIP = vipActivo
      ? `\n🔹 Modalidad: ⭐ Tasa VIP (+$${formatearMonto(comisionVIPUSD)} USD comisión${totalDepMsg})`
      : (esPromoNavidenaVzla ? `\n🎄 Modalidad: Tasa Especial Navideña (sin comisión)` : '');
    const lineaMayor = esMayor && mayorExtrasDisponibles
      ? `\n🔹 Modalidad Mayor: ${tipoTasaMayor === 'mayor_rst' ? '⚡ RST' : tipoTasaMayor === 'mayor_volumen' ? '🚀 $1,000+ (Un solo pedido)' : '🏦 TASA 1 x CUENTA'}`
      : '';

    const mensaje = `¡Hola ${nombreVendedor}! Mi código es *${codigoUnico}*\nQuiero realizar esta transacción:\n\n🔹 Envío: ${montEnv} ${origen.codigo} (${origen.nombre})\n🔹 Recibo: ${montRec} ${destino.codigo} (${destino.nombre})\n🔹 Tasa: ${msjTasa}${lineaVIP}${lineaMayor}\n\n¿Me ayudas con los datos de ${origen.nombre} para el depósito? Mi nombre en la App es ${nombreUsuario}.`
    
    window.open(`https://wa.me/${vendedorWhatsapp}?text=${encodeURIComponent(mensaje)}`, '_blank')
  }

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto', padding: '2rem 1.5rem' }}>
      <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
        <h2 style={{ fontSize: 'clamp(1.8rem, 4vw, 2.5rem)', marginBottom: '0.5rem' }}>
          💱 Cotizador de Divisas{esMayor ? ' Mayor' : ''}
        </h2>
        <p style={{ color: 'var(--text-low)' }}>
          Ingresa el monto y selecciona los países para calcular tu cambio al instante
        </p>
      </div>

      <div className="glass" style={{ padding: isMobile ? '1.5rem' : '2.5rem', marginBottom: '2rem' }}>

        {/* Selector de Modo (Solo para Admins de Supabase) */}
        {profile?.role === 'admin' && (
          <div style={{ 
            maxWidth: '440px', 
            margin: '0 auto 2rem', 
            background: 'rgba(255,255,255,0.03)', 
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '1rem', 
            padding: '0.5rem 1rem', 
            textAlign: 'center',
            position: 'relative',
            zIndex: 10,
            boxShadow: '0 4px 20px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ display: 'block', color: 'white', fontSize: '0.75rem', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05rem', fontWeight: 800 }}>
              🛠️ Configuración de Interfaz (Admin)
            </p>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              <button 
                onClick={() => onSwitchMode && onSwitchMode('detal')}
                style={{
                  padding: '0.45rem',
                  borderRadius: '0.6rem',
                  border: '1px solid ' + (modo === 'detal' ? 'var(--primary-color)' : 'rgba(255,255,255,0.1)'),
                  background: modo === 'detal' ? 'rgba(16, 185, 129, 0.12)' : 'transparent',
                  color: modo === 'detal' ? 'var(--primary-color)' : 'white',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.3rem'
                }}
              >
                <span>🏠</span> MODO DETAL
              </button>
              
              <button 
                onClick={() => onSwitchMode && onSwitchMode('mayor')}
                style={{
                  padding: '0.45rem',
                  borderRadius: '0.6rem',
                  border: '1px solid ' + (modo === 'mayor' ? 'var(--primary-color)' : 'rgba(255,255,255,0.1)'),
                  background: modo === 'mayor' ? 'rgba(16, 185, 129, 0.12)' : 'transparent',
                  color: modo === 'mayor' ? 'var(--primary-color)' : 'white',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.3rem'
                }}
              >
                <span>💼</span> MODO MAYOR
              </button>
            </div>
          </div>
        )}

        {/* Origen + Swap + Destino Integrados */}
        <div style={{ 
          display: 'grid', 
          gridTemplateColumns: isMobile ? '1fr' : '1fr auto 1fr', 
          gap: isMobile ? '1.5rem' : '1rem', 
          alignItems: 'start', 
          marginBottom: '2.5rem' 
        }}>

          {/* Bloque Origen */}
          <div style={{ width: '100%' }}>
            <label style={{ display: 'block', fontSize: '0.75rem', letterSpacing: '0.1em', color: 'var(--text-low)', marginBottom: '0.6rem', textTransform: 'uppercase', fontWeight: 700 }}>
              País de Origen / Monto a Enviar
            </label>
            <PaisSelector 
              hideLabel={true}
              noBottomRadius={true}
              paises={paisesSelector}
              selected={origen}
              onSelect={handleOrigen}
              evGrupos={evGrupos}
              onSelectEV={f => handleEVBuscado(f, 'origen')}
            />
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              borderRadius: '1.5rem', 
              borderTopLeftRadius: 0,
              borderTopRightRadius: 0,
              overflow: 'hidden', 
              border: '1px solid var(--glass-border)', 
              background: 'rgba(255,255,255,0.04)', 
              opacity: (isDisponible && !isEfectivoVen(destino)) ? 1 : 0.5,
              position: 'relative',
              marginTop: '-1px'
            }}>
              {origen && (
                <span style={{ padding: '0 0.9rem', borderRight: '1px solid var(--glass-border)', color: 'var(--primary-color)', fontWeight: 800, fontSize: '0.8rem', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {origen.codigo}
                </span>
              )}
              <input
                type="text"
                value={monto || ''}
                disabled={!isDisponible || isEfectivoVen(destino)}
                onChange={e => handleMontoEnviarChange(e.target.value)}
                placeholder={isEfectivoVen(destino) ? "Bloqueado" : "0"}
                style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', padding: '1rem', fontSize: isMobile ? '1.3rem' : '1.5rem', fontWeight: 700, color: 'white', width: '100%' }}
              />
              {monto && (
                <button
                  type="button"
                  onClick={() => handleCopiar(monto, 'enviar')}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: copiadoTipo === 'enviar' ? '#10b981' : 'var(--text-low)',
                    cursor: 'pointer',
                    padding: '0.8rem',
                    marginRight: '0.4rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.2s',
                    borderRadius: '0.5rem',
                    flexShrink: 0,
                    position: 'relative',
                    zIndex: 5
                  }}
                  onMouseEnter={e => {
                    if (copiadoTipo !== 'enviar') e.currentTarget.style.color = 'var(--primary-color)';
                  }}
                  onMouseLeave={e => {
                    if (copiadoTipo !== 'enviar') e.currentTarget.style.color = 'var(--text-low)';
                  }}
                  title="Copiar monto"
                >
                  {copiadoTipo === 'enviar' ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Botón intercambiar */}
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: isMobile ? '0' : '2.2rem' }}>
            <button
              onClick={intercambiar}
              style={{
                width: isMobile ? 'fit-content' : '3.5rem', 
                height: '3.5rem',
                padding: isMobile ? '0 2.5rem' : '0',
                background: 'rgba(16,185,129,0.08)',
                border: '1px solid rgba(16,185,129,0.2)',
                borderRadius: isMobile ? '1rem' : '50%',
                cursor: 'pointer',
                fontSize: '1.4rem',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 0.3s',
                color: 'var(--primary-color)'
              }}
              className="swap-btn"
              title="Intercambiar países"
            >
              {isMobile ? (
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '2rem' }}>⇅</span>
                  <span style={{ fontSize: '1.1rem', fontWeight: 700 }}>Cambiar Dirección</span>
                </span>
              ) : '⇄'}
            </button>
          </div>

          {/* Bloque Destino */}
          <div style={{ width: '100%' }}>
            <label style={{ display: 'block', fontSize: '0.75rem', letterSpacing: '0.1em', color: 'var(--text-low)', marginBottom: '0.6rem', textTransform: 'uppercase', fontWeight: 700 }}>
              País de Destino / Recibirías
            </label>
            <PaisSelector 
              hideLabel={true}
              noBottomRadius={true}
              paises={paisesSelector}
              selected={destino}
              onSelect={handleDestino}
              evGrupos={evGrupos}
              onSelectEV={f => handleEVBuscado(f, 'destino')}
            />
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              borderRadius: '1.5rem', 
              borderTopLeftRadius: 0,
              borderTopRightRadius: 0,
              overflow: 'hidden', 
              border: isEfectivoVen(destino) ? '1px solid var(--primary-color)' : '1px solid var(--glass-border)', 
              background: 'rgba(255,255,255,0.04)', 
              opacity: isDisponible ? 1 : 0.5,
              marginTop: '-1px'
            }}>
              {destino && (
                <span style={{ padding: '0 0.9rem', borderRight: isEfectivoVen(destino) ? '1px solid var(--primary-color)' : '1px solid var(--glass-border)', color: isEfectivoVen(destino) ? 'var(--primary-color)' : 'var(--error-color)', fontWeight: 800, fontSize: '0.8rem', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {destino.codigo}
                </span>
              )}
              <input
                type="text"
                value={montoRecibir || ''}
                disabled={!isDisponible}
                onChange={e => handleMontoRecibirChange(e.target.value)}
                placeholder="0"
                style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', padding: '1rem', fontSize: isMobile ? '1.3rem' : '1.5rem', fontWeight: 700, color: 'white', width: '100%' }}
              />
              {montoRecibir && (
                <button
                  type="button"
                  onClick={() => handleCopiar(montoRecibir, 'recibir')}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: copiadoTipo === 'recibir' ? '#10b981' : 'var(--text-low)',
                    cursor: 'pointer',
                    padding: '0.8rem',
                    marginRight: '0.4rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.2s',
                    borderRadius: '0.5rem',
                    flexShrink: 0,
                    position: 'relative',
                    zIndex: 5
                  }}
                  onMouseEnter={e => {
                    if (copiadoTipo !== 'recibir') e.currentTarget.style.color = 'var(--primary-color)';
                  }}
                  onMouseLeave={e => {
                    if (copiadoTipo !== 'recibir') e.currentTarget.style.color = 'var(--text-low)';
                  }}
                  title="Copiar monto"
                >
                  {copiadoTipo === 'recibir' ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Selector Tasa Normal vs Tasa VIP (Solo Detal cuando destino tiene VIP) */}
        {origen && destino && isDisponible && vipDisponible && (
          <div style={{
            display: 'flex',
            justifyContent: 'center',
            marginTop: '-1.5rem',
            marginBottom: '2rem',
            animation: 'fadeIn 0.3s'
          }}>
            <div style={{
              display: 'inline-grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.5rem',
              padding: '0.35rem',
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '1rem',
              width: '100%',
              maxWidth: '420px'
            }}>
              <button
                type="button"
                onClick={() => setUsarTasaVIP(false)}
                style={{
                  padding: '0.65rem 0.9rem',
                  borderRadius: '0.75rem',
                  border: !vipActivo ? '1px solid var(--primary-color)' : '1px solid transparent',
                  background: !vipActivo ? 'rgba(16, 185, 129, 0.16)' : 'transparent',
                  color: !vipActivo ? 'var(--primary-color)' : 'var(--text-low)',
                  fontWeight: 800,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                Tasa Normal
              </button>
              <button
                type="button"
                onClick={() => setUsarTasaVIP(true)}
                style={{
                  padding: '0.65rem 0.9rem',
                  borderRadius: '0.75rem',
                  border: vipActivo ? '1px solid #fbbf24' : '1px solid transparent',
                  background: vipActivo ? 'rgba(251, 191, 36, 0.16)' : 'transparent',
                  color: vipActivo ? '#fbbf24' : 'var(--text-low)',
                  fontWeight: 800,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.3rem'
                }}
              >
                <span>⭐ Tasa VIP</span>
                <span style={{ fontSize: '0.72rem', opacity: 0.9 }}>(+${comisionVIPUSD})</span>
              </button>
            </div>
          </div>
        )}

        {/* Selector de Modalidad Mayor (Solo Mayor cuando destino tiene RST y/o $1,000+) */}
        {origen && destino && isDisponible && esMayor && mayorExtrasDisponibles && (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.6rem',
            marginTop: '-1.5rem',
            marginBottom: '2rem',
            animation: 'fadeIn 0.3s'
          }}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${1 + (mayorRSTDisponible ? 1 : 0) + (mayorVolDisponible ? 1 : 0)}, 1fr)`,
              gap: '0.45rem',
              padding: '0.35rem',
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '1rem',
              width: '100%',
              maxWidth: '520px'
            }}>
              <button
                type="button"
                onClick={() => setTipoTasaMayor('mayor')}
                style={{
                  padding: '0.6rem 0.5rem',
                  borderRadius: '0.75rem',
                  border: tipoTasaMayor === 'mayor' ? '1px solid var(--primary-color)' : '1px solid transparent',
                  background: tipoTasaMayor === 'mayor' ? 'rgba(16, 185, 129, 0.16)' : 'transparent',
                  color: tipoTasaMayor === 'mayor' ? 'var(--primary-color)' : 'var(--text-low)',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                🏦 TASA 1 x CUENTA
              </button>
              {mayorRSTDisponible && (
                <button
                  type="button"
                  onClick={() => setTipoTasaMayor('mayor_rst')}
                  style={{
                    padding: '0.6rem 0.5rem',
                    borderRadius: '0.75rem',
                    border: tipoTasaMayor === 'mayor_rst' ? '1px solid #38bdf8' : '1px solid transparent',
                    background: tipoTasaMayor === 'mayor_rst' ? 'rgba(56, 189, 248, 0.16)' : 'transparent',
                    color: tipoTasaMayor === 'mayor_rst' ? '#38bdf8' : 'var(--text-low)',
                    fontWeight: 800,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  ⚡ RST
                </button>
              )}
              {mayorVolDisponible && (
                <button
                  type="button"
                  onClick={() => setTipoTasaMayor('mayor_volumen')}
                  style={{
                    padding: '0.6rem 0.5rem',
                    borderRadius: '0.75rem',
                    border: tipoTasaMayor === 'mayor_volumen' ? '1px solid #fbbf24' : '1px solid transparent',
                    background: tipoTasaMayor === 'mayor_volumen' ? 'rgba(251, 191, 36, 0.16)' : 'transparent',
                    color: tipoTasaMayor === 'mayor_volumen' ? '#fbbf24' : 'var(--text-low)',
                    fontWeight: 800,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  🚀 $1,000+
                </button>
              )}
            </div>
            {tipoTasaMayor === 'mayor_volumen' && (() => {
              const { tasaOrigenParaDolares } = obtenerTasasProcesadas(origen, destino, paises, 'mayor_volumen');
              const dolaresEnv = tasaOrigenParaDolares > 0 ? (parsearMonto(monto) / tasaOrigenParaDolares) : 0;
              if (dolaresEnv > 0 && dolaresEnv < 999.99) {
                return (
                  <div style={{
                    fontSize: '0.8rem',
                    color: '#fbbf24',
                    background: 'rgba(251, 191, 36, 0.1)',
                    border: '1px solid rgba(251, 191, 36, 0.3)',
                    borderRadius: '0.7rem',
                    padding: '0.45rem 0.9rem',
                    fontWeight: 600,
                    textAlign: 'center'
                  }}>
                    ⚠️ Esta tasa aplica para un solo pedido desde <strong>$1,000 USD</strong>.
                  </div>
                );
              }
              return null;
            })()}
          </div>
        )}

        {/* Resumen de la operación y Pactar Cambio (Pegado al destino) */}
        {origen && destino && isDisponible && monto && (
          <div style={{
            background: vipActivo ? 'rgba(251, 191, 36, 0.08)' : 'rgba(16,185,129,0.08)',
            border: vipActivo ? '1px solid rgba(251, 191, 36, 0.28)' : '1px solid rgba(16,185,129,0.2)',
            borderRadius: '1.2rem',
            padding: '1.2rem',
            marginTop: (vipDisponible || (esMayor && mayorExtrasDisponibles)) ? '0' : '-1.5rem',
            marginBottom: '2rem',
            animation: 'fadeIn 0.4s'
          }}>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-low)', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              📋 Resumen de tu operación:
            </p>
            <p style={{ fontWeight: 700, color: 'white', lineHeight: 1.5, fontSize: '1rem', marginBottom: '1.2rem' }}>
              {explicacion()}
            </p>

            {/* TASA APLICADA DENTRO DEL RESUMEN */}
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.2rem' }}>
              <div style={{ 
                display: 'inline-flex',
                flexDirection: 'column', 
                alignItems: 'center',
                padding: '0.6rem 1.2rem',
                background: vipActivo ? 'rgba(251, 191, 36, 0.14)' : 'rgba(16,185,129,0.12)',
                border: vipActivo ? '1px solid rgba(251, 191, 36, 0.45)' : '1px solid rgba(16,185,129,0.4)',
                borderRadius: '1.2rem',
                boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
                width: '100%',
                maxWidth: '340px'
              }}>
                <span style={{ fontSize: '0.65rem', color: vipActivo ? '#fbbf24' : (esPromoNavidenaVzla ? '#fbbf24' : 'var(--text-low)'), textTransform: 'uppercase', letterSpacing: '0.12rem', marginBottom: '0.2rem', fontWeight: (vipActivo || esPromoNavidenaVzla) ? 800 : 600 }}>
                  {vipActivo
                    ? '⭐ Tasa VIP Aplicada'
                    : (esPromoNavidenaVzla
                      ? '🎄 Tasa Especial Navideña'
                      : (esMayor && mayorExtrasDisponibles
                        ? (tipoTasaMayor === 'mayor_rst' ? '⚡ Tasa RST Aplicada' : tipoTasaMayor === 'mayor_volumen' ? '🚀 Tasa $1,000+ Aplicada' : '🏦 Tasa 1 x Cuenta Aplicada')
                        : 'Tasa Aplicada'))}
                </span>
                {esPromoNavidenaVzla && tasaDisplay.valor > 0 && (
                  <span style={{ fontSize: '0.78rem', color: '#f87171', textDecoration: 'line-through', fontWeight: 700, marginBottom: '0.15rem' }}>
                    Tasa Normal: {formatearMonto(tasaDisplay.valor * (0.90 / (1 - (Number(destino.margenEnvio) || 6) / 100)), tasaDisplay.unidad)} {tasaDisplay.unidad}
                  </span>
                )}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem', width: '100%' }}>
                  <div style={{ fontSize: '1.4rem', fontWeight: 900, color: vipActivo ? '#fbbf24' : 'var(--primary-color)', fontFamily: 'Manrope, sans-serif' }}>
                     {tasaDisplay.base} = {formatearMonto(tasaDisplay.valor, tasaDisplay.unidad)} <span style={{ fontSize: '0.6em', color: 'var(--secondary-color)' }}>{tasaDisplay.unidad}</span>
                  </div>
                  {/* Copia SOLO el numero de la tasa, igual que los botones de los montos */}
                  <button
                    type="button"
                    onClick={() => handleCopiar(formatearMonto(tasaDisplay.valor, tasaDisplay.unidad), 'tasa')}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: copiadoTipo === 'tasa' ? '#10b981' : 'var(--text-low)',
                      cursor: 'pointer',
                      padding: '0.4rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'all 0.2s',
                      borderRadius: '0.5rem',
                      flexShrink: 0
                    }}
                    onMouseEnter={e => {
                      if (copiadoTipo !== 'tasa') e.currentTarget.style.color = 'var(--primary-color)';
                    }}
                    onMouseLeave={e => {
                      if (copiadoTipo !== 'tasa') e.currentTarget.style.color = 'var(--text-low)';
                    }}
                    title="Copiar tasa"
                  >
                    {copiadoTipo === 'tasa' ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12"></polyline>
                      </svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                      </svg>
                    )}
                  </button>
                </div>
                {vipActivo && (
                  <span style={{ fontSize: '0.72rem', color: 'rgba(251, 191, 36, 0.9)', fontWeight: 700, marginTop: '0.25rem' }}>
                    Comisión fija descontada: -${formatearMonto(comisionVIPUSD)} USD
                  </span>
                )}
              </div>
            </div>

            {/* Aviso si el monto está por debajo del mínimo del destino */}
            {(() => {
              const minDestino = destino?.montoMinimo || 20;
              const { tasaOrigenParaDolares } = obtenerTasasProcesadas(origen, destino, paises, modo);
              const numMonto = parsearMonto(monto);
              const dolaresReales = tasaOrigenParaDolares > 0 ? (numMonto / tasaOrigenParaDolares) : 0;
              if (dolaresReales > 0 && dolaresReales < (minDestino - 0.001)) {
                return (
                  <div style={{
                    background: 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    borderRadius: '0.8rem',
                    padding: '0.6rem 1rem',
                    marginBottom: '1.2rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                    color: '#fbbf24',
                    fontSize: '0.85rem'
                  }}>
                    <span>⚠️</span>
                    <span>
                      Nota: El monto mínimo sugerido para envíos a <strong>{destino.nombre}</strong> es de <strong>${minDestino} USD</strong>.
                    </span>
                  </div>
                );
              }
              return null;
            })()}

            <div style={{ background: 'rgba(0,0,0,0.2)', padding: '1rem', borderRadius: '1rem', border: '1px solid rgba(255,255,255,0.05)', marginBottom: '1.2rem' }}>
               <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                    <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(16,185,129,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary-color)', border: '1px solid rgba(16,185,129,0.3)' }}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                    </div>
                    <div style={{ textAlign: 'left' }}>
                      <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: 700, color: 'white' }}>Seguimiento Activo</p>
                      <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--primary-color)', fontWeight: 600 }}>
                        Tus datos se vincularán a tu cuenta
                      </p>
                    </div>
                  </div>
                  <button 
                    onClick={() => window.location.hash = '#/mis-operaciones'}
                    style={{
                      padding: '0.6rem 1.2rem',
                      background: 'var(--primary-color)',
                      color: 'var(--bg-color)',
                      border: 'none',
                      borderRadius: '0.8rem',
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      boxShadow: '0 4px 15px rgba(16, 185, 129, 0.2)',
                      transition: 'all 0.2s'
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
                    VER MIS CAMBIOS
                  </button>
                </div>
            </div>

            </div>
        )}

        {/* MENSAJE DE NO DISPONIBLE EN LÍNEA TIPO BANNER */}
        {origen && destino && !isDisponible && errorDismissed && (
          <div style={{
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '1rem',
            padding: '1rem 1.5rem',
            marginBottom: '2rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            animation: 'fadeIn 0.3s'
          }}>
            <span style={{ fontSize: '1.5rem' }}>⚠️</span>
            <div>
              <p style={{ color: 'var(--error-color)', fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.2rem' }}>Conversión no disponible</p>
              <p style={{ color: 'var(--text-low)', fontSize: '0.85rem' }}>{getMotivoNoDisponible()}</p>
            </div>
          </div>
        )}

        {/* MODAL DE NO DISPONIBLE */}
        {origen && destino && !isDisponible && !errorDismissed && (
          <div 
            style={{
              position: 'fixed',
              top: 0, left: 0, right: 0, bottom: 0,
              backgroundColor: 'rgba(0,0,0,0.7)',
              backdropFilter: 'blur(8px)',
              zIndex: 99999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1.5rem',
              animation: 'fadeIn 0.2s ease-out'
            }}
            onClick={() => setErrorDismissed(true)}
          >
            <div 
              style={{
                background: 'var(--surface-high)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: '1.5rem',
                padding: '2.5rem 2rem',
                maxWidth: '400px',
                width: '100%',
                textAlign: 'center',
                boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)',
                animation: 'slideUp 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)'
              }}
              onClick={e => e.stopPropagation()}
            >
              <div style={{ 
                fontSize: '3.5rem', 
                marginBottom: '1rem',
                display: 'inline-block'
              }}>
                ⚠️
              </div>
              <h3 style={{
                fontSize: '1.4rem',
                fontWeight: 800,
                color: 'var(--error-color)',
                marginBottom: '1rem',
                lineHeight: 1.2
              }}>
                Conversión no disponible
              </h3>
              <p style={{ color: 'var(--text-mid)', fontSize: '1rem', lineHeight: 1.6, marginBottom: '2rem' }}>
                {getMotivoNoDisponible()}
              </p>
              
              <button 
                onClick={() => setErrorDismissed(true)}
                style={{
                  width: '100%',
                  padding: '1.2rem',
                  borderRadius: '1rem',
                  border: 'none',
                  background: 'rgba(239, 68, 68, 0.15)',
                  color: 'var(--error-color)',
                  fontWeight: 800,
                  fontSize: '1.1rem',
                  cursor: 'pointer',
                  transition: 'background 0.2s',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em'
                }}
                onMouseOver={e => e.currentTarget.style.background = 'rgba(239, 68, 68, 0.25)'}
                onMouseOut={e => e.currentTarget.style.background = 'rgba(239, 68, 68, 0.15)'}
              >
                Entendido
              </button>
            </div>
          </div>
        )}

        {/* MODAL DE AVISO EFECTIVO VENEZUELA */}
        {origen && destino && isEfectivoVen(destino) && !efectivoVenNoticeDismissed && (
          <div 
            style={{
              position: 'fixed',
              top: 0, left: 0, right: 0, bottom: 0,
              backgroundColor: 'rgba(0,0,0,0.7)',
              backdropFilter: 'blur(8px)',
              zIndex: 99999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1.5rem',
              animation: 'fadeIn 0.2s ease-out'
            }}
            onClick={() => setEfectivoVenNoticeDismissed(true)}
          >
            <div 
              style={{
                background: 'var(--surface-high)',
                border: '1px solid var(--primary-color)',
                borderRadius: '1.5rem',
                padding: '2.5rem 2rem',
                maxWidth: '430px',
                width: '100%',
                textAlign: 'center',
                boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)',
                animation: 'slideUp 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)'
              }}
              onClick={e => e.stopPropagation()}
            >
              <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>💵</div>
              <h3 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--primary-color)', marginBottom: '1.5rem', lineHeight: 1.2 }}>
                Aviso: Efectivo Venezuela
              </h3>
              <p style={{ color: 'white', fontSize: '1rem', lineHeight: 1.6, marginBottom: '2rem' }}>
                Para <strong>Efectivo Venezuela</strong>, debes colocar el monto en <strong>Monto a recibir</strong> solo múltiplos de 10 (ej: 200, 210, 220...). El sistema calculará cuánto debes pagar automáticamente.
              </p>
              
              <button 
                onClick={() => setEfectivoVenNoticeDismissed(true)}
                style={{
                  width: '100%', padding: '1.2rem', borderRadius: '1rem', border: 'none', background: 'var(--primary-color)', color: 'var(--bg-main)', fontWeight: 800, fontSize: '1.1rem', cursor: 'pointer', transition: 'transform 0.2s'
                }}
                onMouseOver={e => e.currentTarget.style.transform = 'scale(1.02)'}
                onMouseOut={e => e.currentTarget.style.transform = 'scale(1)'}
              >
                ¡ENTENDIDO!
              </button>
            </div>
          </div>
        )}

        {/* CONTACTAR WHATSAPP AL FINAL */}
        {origen && destino && isDisponible && monto && (
          <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-low)', textTransform: 'uppercase', letterSpacing: '0.1rem', marginBottom: '0.8rem', fontWeight: 600 }}>
              Realizar este cambio con:
            </p>
            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', maxWidth: '480px', margin: '0 auto' }}>
              <button
                onClick={() => handleGenerarCotizacion('593961230380', 'Kelvin')}
                disabled={procesandoEnlace}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                  background: procesandoEnlace ? '#1d9348' : '#25D366',
                  cursor: procesandoEnlace ? 'wait' : 'pointer',
                  color: 'white',
                  padding: '0.8rem 0.4rem',
                  borderRadius: '0.8rem',
                  border: 'none',
                  textDecoration: 'none',
                  fontSize: '0.85rem',
                  fontWeight: 800,
                  boxShadow: '0 4px 12px rgba(37, 211, 102, 0.15)',
                  transition: 'transform 0.2s',
                  opacity: procesandoEnlace ? 0.7 : 1
                }}
                onMouseOver={e => !procesandoEnlace && (e.currentTarget.style.transform = 'scale(1.03)')}
                onMouseOut={e => e.currentTarget.style.transform = 'scale(1)'}
              >
                  <svg width="20" height="20" viewBox="0 0 448 512" fill="currentColor">
                    <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-5.5-2.8-23.4-8.6-44.6-27.6-16.5-14.7-27.6-32.8-30.8-38.4-3.2-5.6-.3-8.6 2.5-11.4 2.5-2.5 5.5-6.5 8.3-9.7 2.8-3.2 3.7-5.6 5.5-9.2 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 13.3 5.7 23.7 9.2 31.7 11.7 13.3 4.2 25.4 3.6 35 2.2 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z"/>
                  </svg> Kelvin {procesandoEnlace && "..."}
              </button>

              <button
                onClick={() => handleGenerarCotizacion('593998053300', 'Dario')}
                disabled={procesandoEnlace}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                  background: procesandoEnlace ? '#1d9348' : '#25D366',
                  cursor: procesandoEnlace ? 'wait' : 'pointer',
                  color: 'white',
                  padding: '0.8rem 0.4rem',
                  borderRadius: '0.8rem',
                  border: 'none',
                  textDecoration: 'none',
                  fontSize: '0.85rem',
                  fontWeight: 800,
                  boxShadow: '0 4px 12px rgba(37, 211, 102, 0.15)',
                  transition: 'transform 0.2s',
                  opacity: procesandoEnlace ? 0.7 : 1
                }}
                onMouseOver={e => !procesandoEnlace && (e.currentTarget.style.transform = 'scale(1.03)')}
                onMouseOut={e => e.currentTarget.style.transform = 'scale(1)'}
              >
                <svg width="20" height="20" viewBox="0 0 448 512" fill="currentColor">
                  <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-5.5-2.8-23.4-8.6-44.6-27.6-16.5-14.7-27.6-32.8-30.8-38.4-3.2-5.6-.3-8.6 2.5-11.4 2.5-2.5 5.5-6.5 8.3-9.7 2.8-3.2 3.7-5.6 5.5-9.2 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 13.3 5.7 23.7 9.2 31.7 11.7 13.3 4.2 25.4 3.6 35 2.2 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z"/>
                </svg> Dario {procesandoEnlace && "..."}
              </button>
            </div>
          </div>
        )}

        {/* BANNER ESPECÍFICO PARA EFECTIVO VENEZUELA */}
        {origen && destino && isDisponible && isEfectivoVen(destino) && (
          <div style={{
            background: 'rgba(16,185,129,0.1)',
            border: '1px solid var(--primary-color)',
            borderRadius: '1rem',
            padding: '1.2rem 1.5rem',
            marginBottom: '2rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            animation: 'fadeIn 0.4s'
          }}>
            <span style={{ fontSize: '1.5rem' }}>💡</span>
            <div>
              <p style={{ color: 'var(--primary-color)', fontWeight: 800, fontSize: '0.9rem', marginBottom: '0.2rem' }}>Instrucción de Entrega</p>
              <p style={{ color: 'var(--text-mid)', fontSize: '0.85rem' }}>
                Ingrese en <strong>Monto a recibir</strong> valores múltiplos de 10 (ej: 100, 110, 150...). El campo de envío está bloqueado para evitar errores.
              </p>
            </div>
          </div>
        )}

        {(!origen || !destino) && (
          <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-low)' }}>
            <p style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>👆</p>
            <p>Selecciona los países de origen y destino para ver la cotización</p>
          </div>
        )}
      </div>

      {/* Nota informativa */}
      <div className="glass" style={{ padding: '1.2rem 1.5rem', display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
        {origen && (
          <>
            <img 
              src={getFlagUrl(origen)}
              alt={origen.nombre}
              style={{ width: isCustomFlag(origen) ? '2rem' : '1.2rem', height: isCustomFlag(origen) ? '2rem' : '0.9rem', objectFit: 'contain' }}
            />
            <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-low)' }}>{origen.codigo}</span>
          </>
        )}
        <p style={{ fontSize: '0.85rem', color: 'var(--text-low)', lineHeight: 1.6 }}>
          Las tasas de cambio se actualizan en tiempo real para ofrecerte el mejor valor del mercado. {esMayor ? 'Grupo JK Mayor' : 'CAMBIOS JK'} garantiza la seguridad y rapidez en cada una de tus operaciones. Los montos calculados ya incluyen todos los diferenciales de cambio aplicables.
        </p>
      </div>

      {/* Modal sub-menú Efectivo Venezuela */}
      {showEVMenu && (
        <div style={{
          position: 'fixed', inset: 0,
          background: 'rgba(0,0,0,0.75)',
          backdropFilter: 'blur(8px)',
          zIndex: 5000,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '1rem',
        }} onClick={() => { setShowEVMenu(false); setEvEstadoSeleccionado(null); }}>
          <div 
            className="glass" 
            style={{ 
              maxWidth: '480px', width: '100%', padding: '2rem', 
              maxHeight: '80vh', overflowY: 'auto',
              animation: 'fadeIn 0.3s ease'
            }}
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
              <p style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>🇻🇪</p>
              <h3 style={{ fontSize: '1.3rem', color: 'white', marginBottom: '0.3rem' }}>
                {evEstadoSeleccionado ? `${evEstadoSeleccionado.estado}` : 'Efectivo Venezuela'}
              </h3>
              <p style={{ color: 'var(--text-low)', fontSize: '0.85rem' }}>
                {evEstadoSeleccionado ? 'Selecciona la ciudad' : 'Selecciona el estado donde recibes'}
              </p>
            </div>

            {/* Botón Volver (cuando hay estado seleccionado) */}
            {evEstadoSeleccionado && (
              <button
                onClick={() => setEvEstadoSeleccionado(null)}
                style={{
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '0.75rem',
                  color: 'var(--text-low)',
                  padding: '0.5rem 1rem',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  marginBottom: '1rem',
                  display: 'flex', alignItems: 'center', gap: '0.3rem'
                }}
              >
                ← Volver a estados
              </button>
            )}

            {/* Lista de Estados */}
            {!evEstadoSeleccionado && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {evGrupos.map(grupo => (
                  <button
                    key={grupo.estado}
                    onClick={() => {
                      // Si el estado tiene una sola entrada sin ciudad, seleccionar directo
                      if (grupo.entries.length === 1 && !grupo.entries[0].ciudad) {
                        handleEVSelect(grupo.entries[0].pais)
                      } else {
                        setEvEstadoSeleccionado(grupo)
                      }
                    }}
                    style={{
                      background: 'var(--surface-color)',
                      border: '1px solid var(--glass-border)',
                      borderRadius: '1rem',
                      padding: '1rem 1.2rem',
                      color: 'white',
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontSize: '1rem',
                      fontWeight: 600,
                      transition: 'all 0.2s',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}
                    onMouseEnter={e => {
                      e.target.style.borderColor = 'var(--primary-color)'
                      e.target.style.background = 'var(--surface-high)'
                    }}
                    onMouseLeave={e => {
                      e.target.style.borderColor = 'var(--glass-border)'
                      e.target.style.background = 'var(--surface-color)'
                    }}
                  >
                    <span>📍 {grupo.estado}</span>
                    {grupo.entries.length > 1 || grupo.entries[0].ciudad ? (
                      <span style={{ color: 'var(--text-low)', fontSize: '0.8rem' }}>
                        {grupo.entries.length} {grupo.entries.length === 1 ? 'ciudad' : 'ciudades'} →
                      </span>
                    ) : grupo.ciudadesTexto ? (
                      <span style={{ color: 'var(--text-low)', fontSize: '0.75rem', maxWidth: '50%', textAlign: 'right' }}>
                        {grupo.ciudadesTexto}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            )}

            {/* Lista de Ciudades del estado seleccionado */}
            {evEstadoSeleccionado && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {evEstadoSeleccionado.entries.map((entry, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleEVSelect(entry.pais)}
                    style={{
                      background: 'var(--surface-color)',
                      border: '1px solid var(--glass-border)',
                      borderRadius: '1rem',
                      padding: '1rem 1.2rem',
                      color: 'white',
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontSize: '1rem',
                      fontWeight: 600,
                      transition: 'all 0.2s',
                    }}
                    onMouseEnter={e => {
                      e.target.style.borderColor = 'var(--primary-color)'
                      e.target.style.background = 'var(--surface-high)'
                    }}
                    onMouseLeave={e => {
                      e.target.style.borderColor = 'var(--glass-border)'
                      e.target.style.background = 'var(--surface-color)'
                    }}
                  >
                    🏙️ {entry.ciudad || evEstadoSeleccionado.estado}
                    {entry.pais.ciudades && (
                      <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-low)', fontWeight: 400, marginTop: '0.2rem' }}>
                        Disponible en: {entry.pais.ciudades}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* Botón cerrar */}
            <button
              onClick={() => { setShowEVMenu(false); setEvEstadoSeleccionado(null); }}
              style={{
                marginTop: '1.5rem',
                width: '100%',
                padding: '0.8rem',
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid var(--glass-border)',
                borderRadius: '1rem',
                color: 'var(--text-low)',
                cursor: 'pointer',
                fontSize: '0.9rem'
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
