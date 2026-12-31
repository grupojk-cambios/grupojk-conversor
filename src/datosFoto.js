// Los datos que lleva el enlace de la foto de la Pizarra Global (los arma enlaceFotoHT en historial_tasas.js):
//   base64url de { d: '2026-12-30', m: 'detal' | 'mayor', f: [[pais, codigo, bandera, minimo, envio, recibo, vip, comisionVip, rst, mil], ...] }
const numero = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0)
const texto = (v, largo) => String(v ?? '').slice(0, largo)

/** null si el enlace no sirve (cortado al copiarlo, por ejemplo). */
export function leerFoto(datos) {
  try {
    const binario = atob(String(datos).replace(/-/g, '+').replace(/_/g, '/'))
    const { d, m, f } = JSON.parse(new TextDecoder().decode(Uint8Array.from(binario, c => c.charCodeAt(0))))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Array.isArray(f) || !f.length) return null
    return {
      dia: d,
      fecha: d.split('-').reverse().join('/'),
      modo: m === 'mayor' ? 'mayor' : 'detal',
      filas: f.slice(0, 60).map((x, i) => ({
        pais: { id: i, nombre: texto(x[0], 40), codigo: texto(x[1], 8), iso2: /^[a-z-]{2,6}$/i.test(x[2]) ? x[2] : 'un', montoMinimo: numero(x[3]) || 20 },
        tasaEnvio: numero(x[4]), tasaRecibo: numero(x[5]), tasaEnvioVIP: numero(x[6]), comVIP: numero(x[7]), tasaMayorRST: numero(x[8]), tasaMayorVol: numero(x[9]),
      })),
    }
  } catch {
    return null
  }
}
