import { getFlagUrl, isCajaDolar, seEnvia, seRecibe } from './constants.js'

// Imagen "SÍ HAY" (Kelvin, 28/12): los países activos de la hoja de tasas, listos para los estados de WhatsApp.
// Se dibuja en un canvas y no con html2canvas, que no respeta el borde de las letras ni los recortes de la marca.

const limpiar = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const esEfectivo = p => limpiar(p.nombre).includes('efectivo ven')

// Primero lo que más se mueve; el resto sigue el orden de la hoja.
const PRIMERO = ['venezuela', 'efectivo venezuela', 'ecuador', 'colombia', 'peru', 'chile', 'argentina', 'brasil']

function nombreCorto(p) {
  const n = limpiar(p.nombre)
  if (esEfectivo(p)) return 'Efectivo Venezuela'
  if (n.includes('dominicana')) return 'Rep. Dominicana'
  if (n.includes('zelle')) return 'Zelle (EEUU)'
  const t = String(p.nombre || '').trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/**
 * Lo que sale en la imagen: [{ nombre, pais, nota }]. Un país en "No" no sale. La nota ("Solo envío" / "Solo recibir") sale de la
 * columna "País activo" y también si falta una de las dos tasas. El efectivo de Venezuela va una sola vez, no una por ciudad.
 */
export function listaSiHay(paises) {
  const porNombre = new Map()
  for (const p of paises || []) {
    if (!p || !p.nombre) continue
    const caja = isCajaDolar(p)
    const envia = seEnvia(p) && (caja || Number(p.tasaProveedorEnvio ?? p.tasaProveedor) > 0)
    const recibe = seRecibe(p) && (caja || Number(p.tasaProveedorRecibo ?? p.tasaProveedor) > 0)
    if (!envia && !recibe) continue
    const nombre = nombreCorto(p)
    const antes = porNombre.get(nombre)
    if (antes) { antes.envia = antes.envia || envia; antes.recibe = antes.recibe || recibe }
    else porNombre.set(nombre, { nombre, pais: p, envia, recibe })
  }
  const lugar = x => { const i = PRIMERO.indexOf(limpiar(x.nombre)); return i === -1 ? PRIMERO.length : i }
  return [...porNombre.values()]
    .sort((a, b) => lugar(a) - lugar(b))
    .map(({ nombre, pais, envia, recibe }) => ({ nombre, pais, nota: envia && recibe ? '' : envia ? 'Solo envío' : 'Solo recibir' }))
}

const cargarImagen = src => new Promise(ok => {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => ok(img)
  img.onerror = () => ok(null)   // sin bandera sale el código de la moneda: la imagen se arma igual
  img.src = src
})

const banderaDe = x => {
  if (esEfectivo(x.pais)) return 'https://flagcdn.com/w160/ve.png'
  return getFlagUrl(x.pais).replace('flagcdn.com/w80/', 'flagcdn.com/w160/')
}

let fuentes = null
function cargarFuentes(base) {
  if (!fuentes) {
    const titulo = new FontFace('JK Titulo', `url(${base}fuentes/luckiest-guy.woff2)`)
    fuentes = Promise.all([titulo.load().then(f => document.fonts.add(f)), document.fonts.load('800 40px Manrope')]).catch(() => { fuentes = null })
  }
  return fuentes
}

const A_LA_IZQUIERDA = ['cl', 'uy', 'cu', 'us']
const ANCHO = 1080, ALTO = 1920
const TITULO = '"JK Titulo", Impact, sans-serif', TEXTO = 'Manrope, Inter, sans-serif'

/** Dibuja la imagen (1080 x 1920, el tamaño de un estado) y devuelve el canvas. */
export async function dibujarSiHay(paises, base = './') {
  const lista = listaSiHay(paises)
  const [camion, banderas] = await Promise.all([cargarImagen(`${base}logos/camion-jk.png`), Promise.all(lista.map(x => cargarImagen(banderaDe(x)))), cargarFuentes(base)])
  const canvas = document.createElement('canvas')
  canvas.width = ANCHO
  canvas.height = ALTO
  const c = canvas.getContext('2d')
  const caja = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r) }
  const conBorde = (t, x, y, tam, borde) => {
    c.font = `${tam}px ${TITULO}`
    c.lineJoin = 'round'
    c.lineWidth = borde
    c.strokeStyle = '#063b2f'
    c.strokeText(t, x, y)
    c.fillStyle = '#fff'
    c.fillText(t, x, y)
  }

  // Fondo de la marca
  const fondo = c.createRadialGradient(810, 270, 0, 810, 270, 1150)
  fondo.addColorStop(0, '#1c8f80'); fondo.addColorStop(0.45, '#0c5650'); fondo.addColorStop(1, '#06312f')
  c.fillStyle = fondo
  c.fillRect(0, 0, ANCHO, ALTO)
  c.strokeStyle = 'rgba(63, 224, 74, 0.55)'
  c.lineWidth = 3
  for (const x of [0, 40]) { c.beginPath(); c.moveTo(x, -40); c.lineTo(x + 60, 20); c.lineTo(x, 80); c.stroke() }

  // Cabecera
  c.textBaseline = 'alphabetic'
  c.fillStyle = '#fff'
  c.font = `800 40px ${TEXTO}`
  c.fillText('CAMBIOS JK', 56, 124)
  c.fillStyle = '#5cf266'
  c.font = `800 30px ${TEXTO}`
  c.fillText('REMESAS Y CAMBIOS', 56, 166)
  const franja = c.createLinearGradient(0, 0, 700, 0)
  franja.addColorStop(0, '#0a4a45'); franja.addColorStop(1, '#12776c')
  c.fillStyle = franja
  c.beginPath(); c.moveTo(0, 250); c.lineTo(700, 250); c.lineTo(588, 460); c.lineTo(0, 460); c.fill()
  if (camion) {
    c.save()
    c.shadowColor = 'rgba(0, 0, 0, 0.45)'; c.shadowBlur = 24; c.shadowOffsetY = 18
    c.drawImage(camion, 530, 78, 516, 516 * camion.height / camion.width)
    c.restore()
  }
  conBorde('SÍ HAY:', 54, 384, 128, 16)

  // Los países, en dos columnas (una si son pocos). Las casillas se ajustan para que siempre quepan todos.
  const columnas = lista.length > 8 ? 2 : 1
  const filas = Math.ceil(lista.length / columnas) || 1
  const arriba = 512, alto = 1228, espacio = filas > 14 ? 6 : 12
  const altoCaja = Math.min(120, (alto - espacio * (filas - 1)) / filas)
  const inicio = arriba + (alto - (altoCaja * filas + espacio * (filas - 1))) / 2
  const anchoCaja = (ANCHO - 88 - 20 * (columnas - 1)) / columnas
  const radio = altoCaja * 0.34
  const lugarDe = i => [44 + Math.floor(i / filas) * (anchoCaja + 20), inicio + (i % filas) * (altoCaja + espacio)]
  lista.forEach((x, i) => {
    const [px, py] = lugarDe(i)
    c.save()
    caja(px, py, anchoCaja, altoCaja, 20)
    c.clip()
    c.fillStyle = '#f3f7f6'
    c.fillRect(px, py, anchoCaja, altoCaja)
    c.fillStyle = '#35d63f'
    c.fillRect(px, py, 10, altoCaja)
    c.restore()
  })

  // Marca de agua: el logo completo (el camión entero, no solo el círculo), grande, encima de las casillas y debajo de los nombres (se ve, y deja leer)
  if (camion) {
    const w = 1060, h = w * camion.height / camion.width
    c.save()
    c.globalAlpha = 0.36
    c.drawImage(camion, (ANCHO - w) / 2, arriba + (alto - h) / 2, w, h)
    c.restore()
  }

  lista.forEach((x, i) => {
    const [px, py] = lugarDe(i)
    const medio = py + altoCaja / 2

    const cx = px + 30 + radio
    c.save()
    c.beginPath(); c.arc(cx, medio, radio, 0, Math.PI * 2); c.clip()
    const b = banderas[i]
    c.fillStyle = b ? '#fff' : '#0f7468'
    c.fillRect(cx - radio, medio - radio, radio * 2, radio * 2)
    if (b) {
      const escala = Math.max(radio * 2 / b.width, radio * 2 / b.height)
      // Las que llevan la estrella o el sol a la izquierda se corren un poco, para que el círculo no los corte
      const sobra = b.width * escala - radio * 2
      const corre = A_LA_IZQUIERDA.includes(String(x.pais.iso2 || '').toLowerCase()) ? sobra / 2 : 0
      c.drawImage(b, cx - b.width * escala / 2 + corre, medio - b.height * escala / 2, b.width * escala, b.height * escala)
    } else {
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'
      c.font = `800 ${radio * 0.62}px ${TEXTO}`
      c.fillText(String(x.pais.codigo || '').slice(0, 4), cx, medio)
    }
    c.restore()
    c.strokeStyle = 'rgba(10, 63, 58, 0.18)'
    c.lineWidth = 3
    c.beginPath(); c.arc(cx, medio, radio + 1, 0, Math.PI * 2); c.stroke()
    if (esEfectivo(x.pais)) {
      c.save()
      c.textAlign = 'center'; c.textBaseline = 'middle'
      c.font = `${radio * 1.05}px sans-serif`
      c.fillText('💵', cx + radio * 0.62, medio + radio * 0.72)
      c.restore()
    }

    const chulo = Math.min(22, altoCaja * 0.24), vx = px + anchoCaja - 20 - chulo
    c.fillStyle = '#1fb52b'
    c.beginPath(); c.arc(vx, medio, chulo, 0, Math.PI * 2); c.fill()
    c.strokeStyle = '#fff'; c.lineWidth = chulo * 0.24; c.lineCap = 'round'; c.lineJoin = 'round'
    c.beginPath(); c.moveTo(vx - chulo * 0.42, medio + chulo * 0.04); c.lineTo(vx - chulo * 0.1, medio + chulo * 0.36); c.lineTo(vx + chulo * 0.45, medio - chulo * 0.32); c.stroke()

    const tx = cx + radio + 22, cabe = vx - chulo - 12 - tx
    let tam = Math.min(38, altoCaja * 0.4)
    c.font = `800 ${tam}px ${TEXTO}`
    const mide = c.measureText(x.nombre).width
    if (mide > cabe) { tam *= cabe / mide; c.font = `800 ${tam}px ${TEXTO}` }
    c.textBaseline = 'middle'
    c.fillStyle = '#0a3f3a'
    c.fillText(x.nombre, tx, x.nota ? medio - altoCaja * 0.14 : medio + 2)
    if (x.nota) {
      c.font = `800 ${Math.min(23, altoCaja * 0.24)}px ${TEXTO}`
      c.fillStyle = '#b45309'
      c.fillText(x.nota, tx, medio + altoCaja * 0.24)
    }
  })

  // Pie
  c.fillStyle = '#0f7468'
  c.fillRect(0, ALTO - 128, ANCHO, 128)
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  conBorde('¡TU MEJOR OPCIÓN!', ANCHO / 2, ALTO - 44, 54, 9)
  return canvas
}
