import { useState, useEffect } from 'react'
import { sincronizarGoogleSheets } from './constants'
import Dashboard from './Dashboard'
import Cotizador from './Cotizador'
import ListaPaises from './ListaPaises'
import AdminPanel from './AdminPanel'
import LoginAdmin from './LoginAdmin'
import MisOperaciones from './MisOperaciones'
import Auth from './Auth'
import Perfil from './Perfil'
import InstallPWA from './InstallPWA'
import { supabase } from './lib/supabase'

const CLAVE_MAYOR = '1234jk'

function LoginMayor({ onLogin }) {
  const [clave, setClave] = useState('')
  const [showClave, setShowClave] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = (e) => {
    e.preventDefault()
    if (clave === CLAVE_MAYOR) {
      sessionStorage.setItem('jk_mayor_auth', 'true')
      onLogin()
    } else {
      setError('Clave incorrecta. Intente de nuevo.')
      setClave('')
    }
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-color)', padding: '2rem' }}>
      <div className="glass" style={{ maxWidth: '420px', width: '100%', padding: '3rem 2.5rem', textAlign: 'center' }}>
        <div style={{ width: '5rem', height: '5rem', margin: '0 auto 1.5rem', borderRadius: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          <img src="./logo-jk-transparente.png" alt="Logo JK" style={{ width: '130%', height: '130%', objectFit: 'contain' }} />
        </div>
        <h2 style={{ fontSize: '1.8rem', marginBottom: '0.5rem', color: 'white' }}>Grupo JK Mayor</h2>
        <p style={{ color: 'var(--text-low)', fontSize: '0.9rem', marginBottom: '2rem' }}>Acceso exclusivo para remesistas y cambistas</p>

        <form onSubmit={handleSubmit}>
          <div style={{ position: 'relative', marginBottom: '1rem' }}>
            <input
              type={showClave ? 'text' : 'password'}
              value={clave}
              onChange={e => { setClave(e.target.value); setError(''); }}
              placeholder="Ingrese la clave de acceso"
              className="input-field"
              style={{ width: '100%', textAlign: 'center', fontSize: '1.1rem', letterSpacing: '0.15em', paddingRight: '3.5rem' }}
              autoFocus
            />
            <button
              type="button"
              onClick={() => setShowClave(!showClave)}
              style={{
                position: 'absolute',
                right: '1rem',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: 'var(--text-low)',
                cursor: 'pointer',
                padding: '0.5rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: 0.6
              }}
            >
              {showClave ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                  <line x1="1" y1="1" x2="23" y2="23"></line>
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                  <circle cx="12" cy="12" r="3"></circle>
                </svg>
              )}
            </button>
          </div>
          {error && (
            <p style={{ color: 'var(--error-color)', fontSize: '0.85rem', marginBottom: '1rem', fontWeight: 600 }}>
              ❌ {error}
            </p>
          )}
          <button
            type="submit"
            className="btn-primary"
            style={{ width: '100%', fontSize: '1.1rem', padding: '1.1rem' }}
          >
            🔓 Ingresar
          </button>
          <div style={{ marginTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            <button
              type="button"
              onClick={() => {
                sessionStorage.setItem('jk_intended_route', 'mayor-inicio')
                window.location.hash = '#/login'
              }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--primary-color)',
                fontSize: '0.9rem',
                fontWeight: 600,
                cursor: 'pointer',
                textDecoration: 'underline'
              }}
            >
              ¿Tienes cuenta de mayorista? Iniciar sesión con Correo / Google →
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.hash = '#/inicio'
              }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-low)',
                fontSize: '0.8rem',
                cursor: 'pointer'
              }}
            >
              Ir a Cambio Detal (Público)
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function App() {
  const [ruta, setRuta] = useState('inicio')
  const [user, setUser] = useState(null)
  const [auth, setAuth] = useState(false)
  const [mayorAuth, setMayorAuth] = useState(false)
  const [sheetsReady, setSheetsReady] = useState(false)
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 600)
  const [profile, setProfile] = useState(null)
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false)
  const [newWhatsApp, setNewWhatsApp] = useState('')
  const [savingWhatsApp, setSavingWhatsApp] = useState(false)
  const [errorWSP, setErrorWSP] = useState('')
  const [showProfileMenu, setShowProfileMenu] = useState(false)

  // Detectar modo persistente
  const [modoMayor, setModoMayor] = useState(localStorage.getItem('jk_active_mode') === 'mayor' || ruta.startsWith('mayor'))

  useEffect(() => {
    if (ruta.startsWith('mayor')) {
      localStorage.setItem('jk_active_mode', 'mayor')
      setModoMayor(true)
    } else if (ruta === 'inicio' || ruta === 'cotizador' || ruta === 'tasas') {
      // Solo volver a detal si estamos en rutas puras de detal
      localStorage.setItem('jk_active_mode', 'detal')
      setModoMayor(false)
    }
  }, [ruta])

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 600)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Autenticación inicial y Sincronización
  useEffect(() => {
    // Escuchar cambios en la sesión de Supabase
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (_event === 'SIGNED_OUT') {
        setAuth(false)
        sessionStorage.removeItem('jk_admin_auth')
      }
    })

    const isAuth = sessionStorage.getItem('jk_admin_auth')
    if (isAuth) setAuth(true)

    const isMayorAuth = sessionStorage.getItem('jk_mayor_auth')
    if (isMayorAuth) setMayorAuth(true)

    Promise.race([
      sincronizarGoogleSheets(),
      new Promise(r => setTimeout(r, 8000))
    ]).finally(() => setSheetsReady(true))

    return () => subscription.unsubscribe()
  }, [])

  // Verificar perfil y WhatsApp con seguridad de tabla
  useEffect(() => {
    if (user) {
      const fetchProfile = async () => {
        try {
          // 1. Intentar buscar en AMBAS tablas para ver dónde pertenece realmente
          const { data: pMayor } = await supabase.from('perfiles_mayor').select('*').eq('id', user.id).single()
          const { data: pDetal } = await supabase.from('perfiles_detal').select('*').eq('id', user.id).single()
          
          let perfilEncontrado = pMayor || pDetal
          let tablaPertenece = pMayor ? 'perfiles_mayor' : (pDetal ? 'perfiles_detal' : null)

          if (perfilEncontrado) {
            const googleTipo = localStorage.getItem('jk_google_signup_tipo')
            const { data: userData } = await supabase.auth.getUser()
            const metadata = userData.user?.user_metadata

            if ((metadata?.tipo === 'mayor' || googleTipo === 'mayor') && tablaPertenece === 'perfiles_detal') {
              // Migrar a perfiles_mayor automáticamente
              await supabase.from('perfiles_mayor').upsert([{
                id: user.id,
                full_name: perfilEncontrado.full_name,
                avatar_url: perfilEncontrado.avatar_url,
                whatsapp: perfilEncontrado.whatsapp,
                email: perfilEncontrado.email,
                role: perfilEncontrado.role,
                tipo: 'mayor'
              }])
              await supabase.from('perfiles_detal').delete().eq('id', user.id)
              perfilEncontrado = { ...perfilEncontrado, tipo: 'mayor' }
              tablaPertenece = 'perfiles_mayor'
              localStorage.removeItem('jk_google_signup_tipo')
            }

            setProfile(perfilEncontrado)
            const esMayor = tablaPertenece === 'perfiles_mayor'
            const esAdmin = perfilEncontrado.role === 'admin'
             
            if (esAdmin) {
              setAuth(true)
              sessionStorage.setItem('jk_admin_auth', 'true')
            }

            // Solo actualizar modo si no estamos en una ruta específica
            if (!ruta.startsWith('mayor') && ruta !== 'inicio' && ruta !== 'cotizador' && ruta !== 'tasas') {
              setModoMayor(esMayor)
              localStorage.setItem('jk_active_mode', esMayor ? 'mayor' : 'detal')
            }

            if (!perfilEncontrado.whatsapp && ruta !== 'login' && !ruta.includes('admin')) {
              setShowWhatsAppModal(true)
            }
          } else {
            // Si no existe, crearlo basándose en el modo activo, metadata, o ruta intencionada
            const { data: newUser } = await supabase.auth.getUser()
            const metadata = newUser.user?.user_metadata
            
            const googleTipo = localStorage.getItem('jk_google_signup_tipo')
            const intendedRoute = sessionStorage.getItem('jk_intended_route')
            const modoReal = (
              metadata?.tipo === 'mayor' ||
              googleTipo === 'mayor' ||
              modoMayor ||
              localStorage.getItem('jk_active_mode') === 'mayor' ||
              (intendedRoute && intendedRoute.startsWith('mayor')) ||
              ruta.startsWith('mayor')
            ) ? 'mayor' : 'detal'

            const tablaDestino = modoReal === 'mayor' ? 'perfiles_mayor' : 'perfiles_detal'

            const { data: created } = await supabase
              .from(tablaDestino)
              .insert([{
                id: user.id,
                full_name: metadata?.nombre || metadata?.full_name || user.email?.split('@')[0],
                email: user.email,
                whatsapp: metadata?.whatsapp || '',
                tipo: modoReal
              }])
              .select()
              .single()
              
            if (created) {
              localStorage.removeItem('jk_google_signup_tipo')
              setProfile(created)
              setModoMayor(modoReal === 'mayor')
              localStorage.setItem('jk_active_mode', modoReal)
              if (!created.whatsapp && ruta !== 'login' && !ruta.includes('admin')) {
                setShowWhatsAppModal(true)
              }
            } else {
              setProfile({ id: user.id, email: user.email, tipo: modoReal })
            }
          }
        } catch (err) {
          console.error('Error cargando perfil:', err)
          setProfile({ id: user.id, email: user.email, tipo: modoMayor ? 'mayor' : 'detal' })
        }
      }
      fetchProfile()
    } else {
      setProfile(null)
      setShowWhatsAppModal(false)
    }
  }, [user])

  const handleSaveWhatsApp = async (e) => {
    e.preventDefault()
    setErrorWSP('')
    
    // Limpiar el número de espacios
    const limpio = newWhatsApp.replace(/\s+/g, '')

    // Validación de formato
    if (!limpio.startsWith('+')) {
      setErrorWSP('⚠️ El número debe empezar con el código de país (ej: +593)')
      return
    }

    if (limpio.length < 11) {
      setErrorWSP('⚠️ El número parece estar incompleto. Por favor verifícalo.')
      return
    }

    if (!/^\+?[0-9]+$/.test(limpio)) {
      setErrorWSP('⚠️ Solo se permiten números y el símbolo +')
      return
    }

    setSavingWhatsApp(true)
    const tabla = modoMayor ? 'perfiles_mayor' : 'perfiles_detal'
    const { error } = await supabase
      .from(tabla)
      .update({ whatsapp: limpio })
      .eq('id', user.id)
    
    if (!error) {
      setProfile({ ...profile, whatsapp: limpio })
      setShowWhatsAppModal(false)
      // Recargar para aplicar cambios de ruta si es necesario
      window.location.reload()
    } else {
      setErrorWSP('Error: ' + error.message)
    }
    setSavingWhatsApp(false)
  }

  // Redirección forzada si no hay usuario (Capa de Seguridad)
  useEffect(() => {
    if (sheetsReady && !user && ruta !== 'login' && ruta !== 'mayor' && !ruta.startsWith('admin') && !ruta.startsWith('mayor')) {
      // Guardar la ruta a la que intentaba ir (memoria de ruta)
      if (ruta !== 'inicio' && ruta !== 'login' && !ruta.startsWith('mayor')) {
        sessionStorage.setItem('jk_intended_route', ruta)
      }
      navegar('login')
    }
    // Si ya hay usuario y está en login o mayor, mandarlo al inicio o a la ruta guardada
    if (sheetsReady && user && (ruta === 'login' || ruta === 'mayor')) {
      const intended = sessionStorage.getItem('jk_intended_route')
      if (intended) {
        sessionStorage.removeItem('jk_intended_route')
        navegar(intended)
      } else {
        navegar(modoMayor ? 'mayor-inicio' : 'inicio')
      }
    }
  }, [user, ruta, sheetsReady, modoMayor])

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#/', '')
      const isMayorRoute = hash.startsWith('mayor')
      const modoActivo = localStorage.getItem('jk_active_mode')

      if (isMayorRoute || modoActivo === 'mayor') {
        setModoMayor(true)
        localStorage.setItem('jk_active_mode', 'mayor')
      }

      if (!hash) {
        if (modoActivo === 'mayor') {
          navegar('mayor-inicio')
          return
        }
      }
      setRuta(hash || 'inicio')
    }
    
    window.addEventListener('hashchange', handleHashChange)
    handleHashChange()
    
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const navegar = (nueva) => {
    window.location.hash = `/${nueva}`
  }

  const handleLogin = () => {
    setAuth(true)
    navegar('admin')
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    sessionStorage.removeItem('jk_admin_auth')
    localStorage.removeItem('jk_active_mode')
    setAuth(false)
    setModoMayor(false)
    navegar('inicio')
  }

  const handleMayorLogin = () => {
    setMayorAuth(true)
    setModoMayor(true)
    localStorage.setItem('jk_active_mode', 'mayor')
    sessionStorage.setItem('jk_mayor_auth', 'true')
    const intended = sessionStorage.getItem('jk_intended_route')
    if (intended && user) {
      sessionStorage.removeItem('jk_intended_route')
      navegar(intended)
    } else if (!intended) {
      navegar('mayor-inicio')
    }
  }

  const handleMayorLogout = async () => {
    await supabase.auth.signOut()
    sessionStorage.removeItem('jk_mayor_auth')
    localStorage.removeItem('jk_active_mode')
    setMayorAuth(false)
    setModoMayor(false)
    navegar('inicio')
  }

  // Branding dinámico
  const brandName = modoMayor ? 'Grupo JK Mayor' : 'CAMBIOS JK'
  const isMayorProfile = profile?.tipo === 'mayor' || profile?.role === 'admin'
  const bypassMayorAuth = mayorAuth || isMayorProfile

  if (!sheetsReady || (user && !profile)) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-color)', color: 'white', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ fontSize: '3.5rem', animation: 'spin 2s linear infinite', display: 'inline-block' }}>🚛</div>
        <p style={{ fontWeight: 700, fontSize: '1.1rem', letterSpacing: '0.05em' }}>Cargando el Camión...</p>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-low)', marginTop: '-0.5rem' }}>GRUPO JK · Tasas en Tiempo Real</p>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }

  const isMayorIntent = modoMayor || ruta.startsWith('mayor') || localStorage.getItem('jk_active_mode') === 'mayor'

  // Si intenta acceder a rutas de mayor sin estar autenticado ni con bypass
  if (isMayorIntent && !bypassMayorAuth && (ruta.startsWith('mayor-') || ruta === 'mayor')) {
    if (ruta.startsWith('mayor-')) {
      sessionStorage.setItem('jk_intended_route', ruta)
    }
    setModoMayor(true)
    localStorage.setItem('jk_active_mode', 'mayor')
    return <LoginMayor onLogin={handleMayorLogin} />
  }

  // Si ya tiene bypass y entra a "mayor", redirigir a mayor-inicio o su ruta intencionada
  if (ruta === 'mayor' && bypassMayorAuth) {
    const intended = sessionStorage.getItem('jk_intended_route')
    if (intended) {
      sessionStorage.removeItem('jk_intended_route')
      navegar(intended)
    } else {
      navegar('mayor-inicio')
    }
    return null
  }

  // Determinar si mostrar navbar público
  const isAdminRoute = ruta === 'admin-jk' || ruta === 'admin'

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      
      {/* Navbar */}
      {!isAdminRoute && (
        <nav style={{
          height: 'var(--header-height)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: isMobile ? '0 1rem' : '0 2rem',
          background: 'rgba(6, 25, 52, 0.8)',
          backdropFilter: 'blur(12px)',
          borderBottom: '1px solid var(--glass-border)',
          position: 'sticky',
          top: 0,
          zIndex: 1000
        }}>
          <div 
            style={{ fontSize: isMobile ? '1.1rem' : '1.5rem', fontWeight: 800, color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            onClick={() => navegar(modoMayor ? 'mayor-inicio' : 'inicio')}
          >
            <div style={{ width: isMobile ? '2rem' : '2.6rem', height: isMobile ? '2rem' : '2.6rem', borderRadius: '0.4rem', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', padding: '0.15rem' }}>
              <img src="./logo-jk-transparente.png" alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
            <span>{brandName}</span>
          </div>
          
          <div style={{ display: 'flex', gap: isMobile ? '0.6rem' : '2rem', alignItems: 'center' }}>
            {modoMayor ? (
              <>
                <button onClick={() => navegar('mayor-inicio')} className={`nav-link ${ruta === 'mayor-inicio' ? 'active' : ''}`} style={{ background: 'none', border: 'none', fontSize: isMobile ? '0.8rem' : '1rem', cursor: 'pointer', padding: isMobile ? '0.3rem 0.5rem' : undefined }}>Inicio</button>
                <button onClick={() => navegar('mayor-cotizador')} className={`nav-link ${ruta === 'mayor-cotizador' ? 'active' : ''}`} style={{ background: 'none', border: 'none', fontSize: isMobile ? '0.8rem' : '1rem', cursor: 'pointer', padding: isMobile ? '0.3rem 0.5rem' : undefined }}>Cotizador</button>
                <button onClick={() => navegar('mayor-tasas')} className={`nav-link ${ruta === 'mayor-tasas' ? 'active' : ''}`} style={{ background: 'none', border: 'none', fontSize: isMobile ? '0.8rem' : '1rem', cursor: 'pointer', padding: isMobile ? '0.3rem 0.5rem' : undefined }}>Tasas</button>
                <button onClick={() => navegar('mayor-mis-operaciones')} className={`nav-link ${ruta === 'mayor-mis-operaciones' ? 'active' : ''}`} style={{ background: 'none', border: 'none', fontSize: isMobile ? '0.8rem' : '1rem', cursor: 'pointer', padding: isMobile ? '0.3rem 0.5rem' : undefined }}>{isMobile ? 'Mis' : 'Mis Cambios'}</button>
                
                {user && (
                  <button 
                    onClick={() => navegar('perfil')}
                    style={{ 
                      width: '2.5rem', 
                      height: '2.5rem', 
                      borderRadius: '50%', 
                      background: 'linear-gradient(135deg, #00c6ff, #0072ff)',
                      border: '2px solid rgba(255,255,255,0.2)',
                      color: 'white',
                      fontWeight: 700,
                      fontSize: '1rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textTransform: 'uppercase',
                      transition: 'all 0.3s ease',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.2)'
                    }}
                    title="Mi Perfil"
                  >
                    {profile?.full_name ? profile.full_name.charAt(0) : 'U'}
                  </button>
                )}
              </>
            ) : (
              <>
                <button onClick={() => navegar('inicio')} className={`nav-link ${ruta === 'inicio' ? 'active' : ''}`} style={{ background: 'none', border: 'none', fontSize: isMobile ? '0.8rem' : '1rem', cursor: 'pointer', padding: isMobile ? '0.3rem 0.5rem' : undefined }}>Inicio</button>
                <button onClick={() => navegar('cotizador')} className={`nav-link ${ruta === 'cotizador' ? 'active' : ''}`} style={{ background: 'none', border: 'none', fontSize: isMobile ? '0.8rem' : '1rem', cursor: 'pointer', padding: isMobile ? '0.3rem 0.5rem' : undefined }}>Cotizador</button>
                <button onClick={() => navegar('tasas')} className={`nav-link ${ruta === 'tasas' ? 'active' : ''}`} style={{ background: 'none', border: 'none', fontSize: isMobile ? '0.8rem' : '1rem', cursor: 'pointer', padding: isMobile ? '0.3rem 0.5rem' : undefined }}>Tasas</button>
                <button onClick={() => navegar('mis-operaciones')} className={`nav-link ${ruta === 'mis-operaciones' ? 'active' : ''}`} style={{ background: 'none', border: 'none', fontSize: isMobile ? '0.8rem' : '1rem', cursor: 'pointer', padding: isMobile ? '0.3rem 0.5rem' : undefined }}>{isMobile ? 'Mis' : 'Mis Cambios'}</button>
                
                {user ? (
                  <button 
                    onClick={() => navegar('perfil')}
                    style={{ 
                      width: '2.5rem', 
                      height: '2.5rem', 
                      borderRadius: '50%', 
                      background: 'linear-gradient(135deg, #00c6ff, #0072ff)',
                      border: '2px solid rgba(255,255,255,0.2)',
                      color: 'white',
                      fontWeight: 700,
                      fontSize: '1rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textTransform: 'uppercase',
                      transition: 'all 0.3s ease',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.2)'
                    }}
                    title="Mi Perfil"
                  >
                    {profile?.full_name ? profile.full_name.charAt(0) : 'U'}
                  </button>
                ) : (
                  <button 
                    onClick={() => navegar('login')}
                    className="btn-primary"
                    style={{ fontSize: '0.8rem', padding: '0.5rem 1rem', borderRadius: '0.7rem' }}
                  >
                    Ingresar
                  </button>
                )}
              </>
            )}
          </div>
        </nav>
      )}

      {/* Modal Inteligente de WhatsApp */}
      {showWhatsAppModal && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.85)',
          backdropFilter: 'blur(8px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 9999, padding: '2rem'
        }}>
          <div className="glass" style={{ maxWidth: '400px', width: '100%', padding: '2.5rem', textAlign: 'center' }}>
            <div style={{ fontSize: '3.5rem', marginBottom: '1rem' }}>📱</div>
            <h3 style={{ fontSize: '1.5rem', marginBottom: '0.8rem', color: 'white' }}>¡Solo un paso más!</h3>
            <p style={{ color: 'var(--text-low)', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
              Para procesar tus cambios necesitamos tu número de WhatsApp. Solo lo usaremos para notificarte sobre tus envíos.
            </p>
            <form onSubmit={handleSaveWhatsApp}>
              <input
                type="text"
                required
                placeholder="Ej: +593 987 654 321"
                className="input-field"
                value={newWhatsApp}
                onChange={e => {
                  setNewWhatsApp(e.target.value)
                  if (errorWSP) setErrorWSP('')
                }}
                style={{ marginBottom: errorWSP ? '0.5rem' : '1.5rem', textAlign: 'center', fontSize: '1.1rem' }}
                autoFocus
              />
              {errorWSP && (
                <p style={{ color: '#ff4d4d', fontSize: '0.85rem', marginBottom: '1rem', fontWeight: 600 }}>
                  {errorWSP}
                </p>
              )}
              <button
                type="submit"
                disabled={savingWhatsApp}
                className="btn-primary"
                style={{ width: '100%', padding: '1rem', fontSize: '1rem' }}
              >
                {savingWhatsApp ? 'Guardando...' : '💰 Completar Registro'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main style={{ flex: 1 }}>
        {/* DETAL */}
        {ruta === 'inicio' && (
          <Dashboard 
            onNavegar={navegar} 
            modo="detal" 
            profile={profile} 
            onSwitchMode={(nuevo) => {
              localStorage.setItem('jk_active_mode', nuevo)
              setModoMayor(nuevo === 'mayor')
              navegar(nuevo === 'mayor' ? 'mayor-inicio' : 'inicio')
            }}
          />
        )}
        {ruta === 'cotizador' && (
          <Cotizador 
            modo="detal" 
            profile={profile} 
            onSwitchMode={(nuevo) => {
              localStorage.setItem('jk_active_mode', nuevo)
              setModoMayor(nuevo === 'mayor')
              navegar(nuevo === 'mayor' ? 'mayor-cotizador' : 'cotizador')
            }}
          />
        )}
        {ruta === 'tasas' && <ListaPaises modo="detal" />}
        {ruta === 'mis-operaciones' && <MisOperaciones modo="detal" />}
        {ruta === 'perfil' && user && (
          <Perfil 
            profile={profile} 
            onUpdate={setProfile} 
            modo={modoMayor ? 'mayor' : 'detal'} 
            onLogout={modoMayor ? handleMayorLogout : handleLogout}
            onSwitchMode={(nuevo) => {
              localStorage.setItem('jk_active_mode', nuevo)
              setModoMayor(nuevo === 'mayor')
              navegar(nuevo === 'mayor' ? 'mayor-inicio' : 'inicio')
            }}
          />
        )}
        {ruta === 'login' && (
          <Auth 
            tipo={modoMayor || sessionStorage.getItem('jk_intended_route')?.startsWith('mayor') ? 'mayor' : 'detal'} 
            onLogin={() => {
              const intended = sessionStorage.getItem('jk_intended_route')
              if (intended) {
                sessionStorage.removeItem('jk_intended_route')
                navegar(intended)
              } else {
                navegar(modoMayor ? 'mayor-inicio' : 'inicio')
              }
            }} 
          />
        )}
        
        {/* MAYOR */}
        {ruta === 'mayor-inicio' && (
          <Dashboard 
            onNavegar={navegar} 
            modo="mayor" 
            profile={profile} 
            onSwitchMode={(nuevo) => {
              localStorage.setItem('jk_active_mode', nuevo)
              setModoMayor(nuevo === 'mayor')
              navegar(nuevo === 'mayor' ? 'mayor-inicio' : 'inicio')
            }}
          />
        )}
        {ruta === 'mayor-cotizador' && (
          <Cotizador 
            modo="mayor" 
            profile={profile} 
            onSwitchMode={(nuevo) => {
              localStorage.setItem('jk_active_mode', nuevo)
              setModoMayor(nuevo === 'mayor')
              navegar(nuevo === 'mayor' ? 'mayor-cotizador' : 'cotizador')
            }}
          />
        )}
        {ruta === 'mayor-tasas' && <ListaPaises modo="mayor" />}
        {ruta === 'mayor-mis-operaciones' && <MisOperaciones modo="mayor" />}

        {/* ADMIN */}
        {ruta === 'admin-jk' && (
          !auth ? <LoginAdmin onLogin={handleLogin} /> : <AdminPanel onLogout={handleLogout} />
        )}
        
        {ruta === 'admin' && (
          auth ? <AdminPanel onLogout={handleLogout} /> : <LoginAdmin onLogin={handleLogin} />
        )}

        {/* Fallback de seguridad para rutas no reconocidas */}
        {!['inicio', 'cotizador', 'tasas', 'mis-operaciones', 'perfil', 'login', 'mayor-inicio', 'mayor-cotizador', 'mayor-tasas', 'mayor-mis-operaciones', 'admin-jk', 'admin', 'mayor'].includes(ruta) && (
          <Dashboard 
            onNavegar={navegar} 
            modo={modoMayor ? 'mayor' : 'detal'} 
            profile={profile} 
            onSwitchMode={(nuevo) => {
              localStorage.setItem('jk_active_mode', nuevo)
              setModoMayor(nuevo === 'mayor')
              navegar(nuevo === 'mayor' ? 'mayor-inicio' : 'inicio')
            }}
          />
        )}
      </main>

      {/* Footer */}
      {!isAdminRoute && (
        <footer style={{
          textAlign: 'center',
          padding: '2rem',
          borderTop: '1px solid var(--glass-border)',
          color: 'var(--text-low)',
          fontSize: '0.85rem',
          background: 'rgba(0,0,0,0.2)'
        }}>
          <div style={{ marginBottom: '1.5rem' }}>
            <p style={{ marginBottom: '0.8rem', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.1rem' }}>Atención al Cliente:</p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              <a 
                href="https://wa.me/593961230380" 
                target="_blank" 
                rel="noreferrer" 
                style={{ 
                  background: '#25D366', color: 'white', padding: '0.5rem 1rem', 
                  borderRadius: '0.6rem', fontSize: '0.75rem', textDecoration: 'none', 
                  fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' 
                }}
              >
                🟢 Kelvin
              </a>
              <a 
                href="https://wa.me/593998053300" 
                target="_blank" 
                rel="noreferrer" 
                style={{ 
                  background: '#25D366', color: 'white', padding: '0.5rem 1rem', 
                  borderRadius: '0.6rem', fontSize: '0.75rem', textDecoration: 'none', 
                  fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' 
                }}
              >
                🟢 Dario
              </a>
            </div>
          </div>
          <p>© {new Date().getFullYear()} {brandName}. Todos los derechos reservados.</p>
          <p style={{ marginTop: '0.5rem' }}>
            <span style={{ cursor: 'pointer', opacity: 0.3 }} onDoubleClick={() => navegar('admin-jk')}>⚡</span>
          </p>
        </footer>
      )}

      {/* Botón Flotante Instalar PWA (Esquina Inferior Izquierda) */}
      {!isAdminRoute && <InstallPWA />}

    </div>
  )
}

export default App
