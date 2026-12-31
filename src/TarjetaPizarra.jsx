import { getFlagUrl } from './constants'
import { formatearTasa } from './formatearTasa'
import './GeneradorEstados.css'

const FALLBACK_FLAG = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><circle cx="40" cy="40" r="38" fill="%231e293b" stroke="%233b82f6" stroke-width="2"/><text x="50%" y="54%" text-anchor="middle" fill="%23ffffff" font-size="28" font-family="sans-serif" font-weight="bold">🌐</text></svg>'

/**
 * La tarjeta de la Pizarra Global (historia o cuadrada). UNICO sitio donde se dibuja: la usan la app (GeneradorEstados.jsx, con las tasas de
 * ahora) y la foto que manda el bot (FotoPizarra.jsx, con las tasas del dia que le pidan). Aqui no se calcula nada: las tasas llegan listas.
 */
export default function TarjetaPizarra({ filas, fecha, isSquare = false, refTarjeta = null }) {
  const cardClass = isSquare ? 'premium-pizarra-square' : 'premium-pizarra-story'

  return (
    <div 
      className={`estado-card ${cardClass}`} 
      ref={refTarjeta}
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
            PIZARRA GLOBAL • {fecha}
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

        {filas.map(({ pais, tasaEnvio, tasaRecibo, tasaEnvioVIP, tasaMayorRST, tasaMayorVol, comVIP }) => {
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
}
