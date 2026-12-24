// Datos de los 19 países — tasas expresadas como "unidades de moneda por 1 USD"
export const PAISES_INICIALES = [
  { id: 1, nombre: 'Argentina', iso2: 'ar', bandera: '🇦🇷', codigo: 'ARS', moneda: 'Peso Argentino', tasaProveedorEnvio: 1050, margenEnvio: 6, tasaProveedorRecibo: 1050, margenRecibo: 9, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 2, nombre: 'Uruguay', iso2: 'uy', bandera: '🇺🇾', codigo: 'UYU', moneda: 'Peso Uruguayo', tasaProveedorEnvio: 42, margenEnvio: 6, tasaProveedorRecibo: 42, margenRecibo: 6, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 3, nombre: 'Chile', iso2: 'cl', bandera: '🇨🇱', codigo: 'CLP', moneda: 'Peso Chileno', tasaProveedorEnvio: 950, margenEnvio: 6, tasaProveedorRecibo: 950, margenRecibo: 9, factorEUR: 0, factorUSDT: 0, montoMinimo: 30 },
  { id: 4, nombre: 'Paraguay', iso2: 'py', bandera: '🇵🇾', codigo: 'PYG', moneda: 'Guaraní Paraguayo', tasaProveedorEnvio: 7800, margenEnvio: 6, tasaProveedorRecibo: 7800, margenRecibo: 6, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 5, nombre: 'Brasil', iso2: 'br', bandera: '🇧🇷', codigo: 'BRL', moneda: 'Real Brasileño', tasaProveedorEnvio: 5.1, margenEnvio: 6, tasaProveedorRecibo: 5.83, margenRecibo: 6, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 6, nombre: 'Bolivia', iso2: 'bo', bandera: '🇧🇴', codigo: 'BOB', moneda: 'Boliviano', tasaProveedorEnvio: 6.9, margenEnvio: 6, tasaProveedorRecibo: 6.9, margenRecibo: 6, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 7, nombre: 'Perú', iso2: 'pe', bandera: '🇵🇪', codigo: 'PEN', moneda: 'Sol Peruano', tasaProveedorEnvio: 3.41, margenEnvio: 6, tasaProveedorRecibo: 3.6, margenRecibo: 9, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 8, nombre: 'Colombia', iso2: 'co', bandera: '🇨🇴', codigo: 'COP', moneda: 'Peso Colombiano', tasaProveedorEnvio: 3640, margenEnvio: 3.0219, tasaProveedorRecibo: 3640, margenRecibo: 4, factorEUR: 0, factorUSDT: 0, montoMinimo: 10 },
  { id: 9, nombre: 'Ecuador', iso2: 'ec', bandera: '🇪🇨', codigo: 'USD', moneda: 'Dólar Americano', tasaProveedorEnvio: 1, margenEnvio: 0, tasaProveedorRecibo: 1, margenRecibo: 0, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 10, nombre: 'Venezuela', iso2: 've', bandera: '🇻🇪', codigo: 'VES', moneda: 'Bolívar Digital', tasaProveedorEnvio: 645, margenEnvio: 3.411, tasaProveedorRecibo: 645, margenRecibo: 6, factorEUR: 0, factorUSDT: 0, montoMinimo: 5 },
  { id: 11, nombre: 'Panamá', iso2: 'pa', bandera: '🇵🇦', codigo: 'USD', moneda: 'Dólar Americano', tasaProveedorEnvio: 1, margenEnvio: 0, tasaProveedorRecibo: 1, margenRecibo: 0, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 12, nombre: 'Costa Rica', iso2: 'cr', bandera: '🇨🇷', codigo: 'CRC', moneda: 'Colón Costarricense', tasaProveedorEnvio: 520, margenEnvio: 6, tasaProveedorRecibo: 520, margenRecibo: 6, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 13, nombre: 'Nicaragua', iso2: 'ni', bandera: '🇳🇮', codigo: 'NIO', moneda: 'Córdoba Nicaragüense', tasaProveedorEnvio: 36.5, margenEnvio: 6, tasaProveedorRecibo: 36.5, margenRecibo: 6, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 14, nombre: 'Honduras', iso2: 'hn', bandera: '🇭🇳', codigo: 'HNL', moneda: 'Lempira Hondureño', tasaProveedorEnvio: 25, margenEnvio: 6, tasaProveedorRecibo: 25, margenRecibo: 6, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 15, nombre: 'Guatemala', iso2: 'gt', bandera: '🇬🇹', codigo: 'GTQ', moneda: 'Quetzal Guatemalteco', tasaProveedorEnvio: 7.7, margenEnvio: 6, tasaProveedorRecibo: 7.7, margenRecibo: 6, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 16, nombre: 'Cuba', iso2: 'cu', bandera: '🇨🇺', codigo: 'CUP', moneda: 'Peso Cubano', tasaProveedorEnvio: 350, margenEnvio: 6, tasaProveedorRecibo: 350, margenRecibo: 6, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 17, nombre: 'México', iso2: 'mx', bandera: '🇲🇽', codigo: 'MXN', moneda: 'Peso Mexicano', tasaProveedorEnvio: 20, margenEnvio: 6, tasaProveedorRecibo: 20, margenRecibo: 6, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 18, nombre: 'EEUU', iso2: 'us', bandera: '🇺🇸', codigo: 'USD', moneda: 'Dólar Americano', tasaProveedorEnvio: 1, margenEnvio: 0, tasaProveedorRecibo: 1, margenRecibo: 0, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
  { id: 19, nombre: 'Europa', iso2: 'eu', bandera: '🇪🇺', codigo: 'EUR', moneda: 'Euro', tasaProveedorEnvio: 0.92, margenEnvio: 6, tasaProveedorRecibo: 0.92, margenRecibo: 6, factorEUR: 0, factorUSDT: 0, montoMinimo: 20 },
]

// IDs de países destacados en el Dashboard (los más frecuentes)
export const PAISES_DESTACADOS_IDS = [8, 10, 17, 7, 3, 19] // Colombia, Venezuela, México, Perú, Chile, Europa

// ============================================================================
//  El MOTOR DE CALCULO vive ahora en ./motor.js  (fuente unica de verdad).
//  Se re-exporta aqui para que el resto de la app lo siga importando desde
//  'constants.js' igual que antes — ningun otro archivo cambia.
//  El bot de n8n inyecta ESE MISMO archivo, asi que app y bot no se pueden
//  volver a despegar.  Verificalo con: npm run verificar-motor
// ============================================================================
import { estadoActivo } from './motor.js'
export {
  tieneTasaVIP,
  obtenerComisionVIP,
  calcularTasaEnvioVIP,
  tieneTasaMayorRST,
  tieneTasaMayorVolumen,
  calcularTasaEnvioMayorRST,
  calcularTasaEnvioMayorVolumen,
  calcularTasaEnvio,
  calcularTasaRecibo,
  calcularTasaPublica,
  isCajaDolar,
  esEcuador,
  porcentajeCruceEspecial,
  estadoActivo,
  seEnvia,
  seRecibe,
  obtenerTasasProcesadas,
  calcularConversion,
  calcularConversionInversa,
  calcularConversionVIP,
  calcularConversionInversaVIP
} from './motor.js'

/**
 * Retorna la URL de la bandera o logo para el país/moneda.
 */
export function getFlagUrl(pais) {
  if (!pais) return '';
  const code = pais.codigo ? pais.codigo.toUpperCase() : '';
  const name = pais.nombre ? pais.nombre.toUpperCase() : '';
  const iso = pais.iso2 ? pais.iso2.toLowerCase() : code.substring(0, 2).toLowerCase();

  // Logos de Cripto (usar raw.githubusercontent que soporta CORS para html2canvas)
  if (code === 'USDT' || iso === 'usdt' || name.includes('USDT') || name.includes('TETHER')) {
    return 'https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/128/color/usdt.png';
  }

  // Europa (servida de forma local para cero problemas de CORS)
  if (code === 'EUR' || code === 'EU' || name.includes('EURO')) {
    return `${import.meta.env.BASE_URL}eu.png`;
  }

  // Si el usuario configuró Zelle pero olvidó la bandera US
  if (code === 'ZELLE' || name.includes('ZELLE')) {
    return 'https://flagcdn.com/w80/us.png';
  }

  // Efectivo Venezuela: imagen personalizada con mapa y billetes
  if (name.includes('EFECTIVO VENEZUELA') || name.includes('EFECTIVO VEN')) {
    return `${import.meta.env.BASE_URL}efectivo-venezuela.png`;
  }

  return `https://flagcdn.com/w80/${iso}.png`;
}

/**
 * Detecta si un país usa una imagen personalizada (más grande que una bandera normal).
 */
export function isCustomFlag(pais) {
  if (!pais) return false;
  const name = pais.nombre ? pais.nombre.toUpperCase() : '';
  return name.includes('EFECTIVO VENEZUELA') || name.includes('EFECTIVO VEN');
}

/**
 * Detecta si un país es una sub-entrada de Efectivo Venezuela (con estado/ciudad).
 */
export function isEfectivoVenSubEntry(pais) {
  if (!pais) return false;
  const name = pais.nombre ? pais.nombre.toUpperCase() : '';
  return (name.includes('EFECTIVO VENEZUELA') || name.includes('EFECTIVO VEN')) && name.includes('-');
}

/**
 * Agrupa las entradas de Efectivo Venezuela por estado y ciudad.
 * Soporta tanto "Efectivo Venezuela-Estado" como "Estado-Efectivo Venezuela".
 * Retorna: [{ estado, ciudadesTexto, entries: [{ ciudad, pais }] }]
 */
export function agruparEfectivoVenezuela(paises) {
  const entradas = paises.filter(p => isEfectivoVenSubEntry(p));
  const grupos = {};

  entradas.forEach(p => {
    const name = p.nombre || '';
    const partes = name.split(/\s*-\s*/).map(s => s.trim()).filter(Boolean);
    const sinEv = partes.filter(s => !/^efectivo\s+ven(ezuela)?$/i.test(s));
    const estado = sinEv[0] || 'Otro';
    const ciudad = sinEv[1] || null;

    if (!grupos[estado]) {
      grupos[estado] = { estado, ciudadesTexto: p.ciudades || '', entries: [] };
    }
    grupos[estado].entries.push({ ciudad, pais: p });
    if (p.ciudades && !grupos[estado].ciudadesTexto) {
      grupos[estado].ciudadesTexto = p.ciudades;
    }
  });

  return Object.values(grupos);
}

// La capital de un estado encuentra al estado aunque la hoja no la nombre, y al revés ("Aragua" -> Maracay).
const CAPITALES_VE = [
  ['Carabobo', 'Valencia'], ['Lara', 'Barquisimeto'], ['Zulia', 'Maracaibo'], ['Aragua', 'Maracay'], ['Falcon', 'Coro'],
  ['Portuguesa', 'Guanare'], ['Tachira', 'San Cristobal'], ['Anzoategui', 'Barcelona'], ['Bolivar', 'Ciudad Bolivar'],
  ['Monagas', 'Maturin'], ['Sucre', 'Cumana'], ['Nueva Esparta', 'La Asuncion'], ['Miranda', 'Los Teques'],
  ['La Guaira', 'Vargas'], ['Guarico', 'San Juan de los Morros'], ['Yaracuy', 'San Felipe'], ['Cojedes', 'San Carlos'],
  ['Apure', 'San Fernando'], ['Trujillo', 'Valera'], ['Distrito Capital', 'Caracas']
];

/**
 * Busca directo por estado o ciudad en Efectivo Venezuela ("merida", "valencia" -> Carabobo), sin tener que escribir "efectivo".
 * grupos = lo que devuelve agruparEfectivoVenezuela. Se compara con el comienzo de cada palabra, sin tildes ni mayúsculas.
 * Retorna: [{ clave, estado, detalle, grupo, pais }]; con pais se elige de una vez, sin pais hay que elegir la ciudad.
 */
export function buscarEfectivoVenezuela(grupos, texto) {
  const limpiar = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const busca = limpiar(texto).replace(/\b(efectivo|venezuela)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (busca.length < 2) return [];
  const coincide = nombre => (' ' + limpiar(nombre)).includes(' ' + busca);
  const pares = CAPITALES_VE.map(par => par.map(limpiar));

  const filas = [];
  (grupos || []).forEach(grupo => {
    const unica = grupo.entries.length === 1 ? grupo.entries[0] : null;
    const filaEstado = {
      clave: 'ev-' + grupo.estado,
      estado: grupo.estado,
      detalle: unica ? (unica.ciudad || grupo.ciudadesTexto || '') : `${grupo.entries.length} ciudades`,
      grupo,
      pais: unica ? unica.pais : null
    };
    if (coincide(grupo.estado)) { filas.push(filaEstado); return; }

    const porCiudad = grupo.entries.filter(e => coincide(e.ciudad) || coincide(e.pais.ciudades));
    if (porCiudad.length && !unica) {
      porCiudad.forEach((e, i) => filas.push({
        clave: `ev-${grupo.estado}-${i}`, estado: grupo.estado, detalle: e.ciudad || e.pais.ciudades, grupo, pais: e.pais
      }));
      return;
    }
    const nombre = limpiar(grupo.estado);
    const porCapital = pares.some(([a, b]) => (a === nombre && coincide(b)) || (b === nombre && coincide(a)));
    if (porCiudad.length || porCapital) filas.push(filaEstado);
  });
  return filas;
}

/**
 * Retorna los países filtrados para el selector (oculta sub-entradas de EV).
 */
export function getPaisesParaSelector(paises) {
  const tieneSubEntradas = paises.some(p => isEfectivoVenSubEntry(p));
  if (!tieneSubEntradas) return paises;

  // Filtrar sub-entradas de EV
  const sinEV = paises.filter(p => !isEfectivoVenSubEntry(p));
  // Solo agregar placeholder si no existe uno genérico
  const yaExisteEV = sinEV.some(p => {
    const n = (p.nombre || '').toUpperCase();
    return n === 'EFECTIVO VENEZUELA';
  });

  if (!yaExisteEV) {
    sinEV.push({
      id: 'ev-placeholder',
      nombre: 'Efectivo Venezuela',
      iso2: 've',
      bandera: '🇻🇪',
      codigo: 'USD',
      moneda: 'Dólar - Efectivo',
      _isEVPlaceholder: true
    });
  } else {
    // Marcar el existente como placeholder
    const ev = sinEV.find(p => (p.nombre || '').toUpperCase() === 'EFECTIVO VENEZUELA');
    if (ev) ev._isEVPlaceholder = true;
  }

  return sinEV;
}


/**
 * Formatea un número según la moneda destino.
 * Usa 2 decimales por defecto para evitar confusiones en toda la app.
 * Única excepción: valores muy pequeños (menores a 0.005) conservan decimales extra para no mostrar "0,00".
 */
export function formatearMonto(valor, codigo, maxDigits) {
  if (!valor || isNaN(valor)) return '0.00'

  // Si nos piden decimales específicos explícitos, los respetamos
  if (maxDigits !== undefined) {
    return valor.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: maxDigits,
    })
  }

  const valAbs = Math.abs(valor)
  let decimales = 2
  if (valAbs > 0 && valAbs < 0.00001) decimales = 7
  else if (valAbs > 0 && valAbs < 0.0001) decimales = 6
  else if (valAbs > 0 && valAbs < 0.001) decimales = 5
  else if (valAbs > 0 && valAbs < 0.005) decimales = 4

  return valor.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: decimales,
  })
}

/**
 * Limpia y parsea un string numérico estándar (1,234.56 o 1234.56) a float (1234.56)
 */
export function parsearMonto(valStr) {
  if (!valStr && valStr !== 0) return 0;
  if (typeof valStr === 'number') return valStr;
  
  // Eliminamos las comas (separador de miles)
  let s = valStr.toString().replace(/,/g, '');
  const res = parseFloat(s);
  return isNaN(res) ? 0 : res;
}

/**
 * Formatea un número o string numérico para mostrarlo en un input con comas de miles y punto decimal
 */
export function formatearMontoInput(valor) {
  if (valor === '' || valor === null || valor === undefined) return '';
  
  // Separamos parte entera de la decimal usando el punto
  const partes = valor.toString().replace(/,/g, '').split('.');
  const entera = partes[0];
  const decimal = partes.length > 1 ? '.' + partes[1] : '';

  // Formatear la parte entera con comas
  const enteraNum = parseInt(entera);
  if (isNaN(enteraNum)) return decimal ? '0' + decimal : '';
  
  const enteraFormateada = enteraNum.toLocaleString('en-US'); // en-US usa coma para miles
  
  return enteraFormateada + decimal;
}

/**
 * Carga los países desde localStorage o usa los valores por defecto.
 */
export function cargarPaises() {
  try {
    const guardados = localStorage.getItem('jk_paises')
    if (guardados) {
      const parsed = JSON.parse(guardados)
      // Fusionamos con los datos iniciales para asegurar que tengamos iso2 y banderas nuevas
      return parsed.map(p => {
        const inicial = PAISES_INICIALES.find(ini => ini.id === p.id || ini.nombre?.toLowerCase() === p.nombre?.toLowerCase())
        if (inicial) {
          const factorEUR = (p.factorEUR !== undefined && p.factorEUR !== null && p.factorEUR !== 1) ? p.factorEUR : (inicial.factorEUR || 0);
          const factorUSDT = (p.factorUSDT !== undefined && p.factorUSDT !== null && p.factorUSDT !== 1) ? p.factorUSDT : (inicial.factorUSDT || 0);
          return { ...p, iso2: p.iso2 || inicial.iso2, bandera: p.bandera || inicial.bandera, factorEUR, factorUSDT, montoMinimo: p.montoMinimo || inicial.montoMinimo || 20 }
        }
        return { ...p, montoMinimo: p.montoMinimo || 20 }
      })
    }
  } catch (e) { }
  return PAISES_INICIALES
}

export async function sincronizarGoogleSheets() {
  try {
    const url = "https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?output=csv";
    const res = await fetch(url + "&nocache=" + new Date().getTime());
    if (!res.ok) throw new Error("No se pudo descargar el CSV");
    const csv = await res.text();

    // Parseo de CSV robusto (para ignorar comillas o comas raras)
    const lineas = csv.split('\n').filter(l => l.trim().length > 0);
    const datosNuevos = [];

    // Auto-detectar columnas de factor en la cabecera (Fila 0)
    let headRow = [];
    let inQHead = false;
    let currH = '';
    for (let c of lineas[0].trim()) {
      if (c === '"') inQHead = !inQHead;
      else if (c === ',' && !inQHead) { headRow.push(currH.toUpperCase()); currH = ''; }
      else currH += c;
    }
    headRow.push(currH.toUpperCase());

    const idxEUR = headRow.findIndex(h => h.includes('FACTOR EUR') || h.includes('VALOR EUR'));
    const idxUSDT = headRow.findIndex(h => h.includes('FACTOR USDT') || h.includes('VALOR USDT'));
    const idxISO = headRow.findIndex(h => h.includes('ISO') || h.includes('BANDERA'));
    const idxCod = headRow.findIndex(h => h.includes('CÓDIGO') || h.includes('CODIGO') || h.includes('BANCO'));
    const idxMargenEnvioMayor = headRow.findIndex(h => h.includes('MARGEN ENVIO MAYOR') || h.includes('MARGEN ENVÍO MAYOR') || h.includes('TASA 1 X CUENTA') || h.includes('TASA 1 CUENTA'));
    const idxMargenReciboMayor = headRow.findIndex(h => h.includes('MARGEN RECIBO MAYOR'));
    const idxMargenEnvioVIP = headRow.findIndex(h => h.includes('MARGEN ENVIO VIP') || h.includes('MARGEN ENVÍO VIP') || h.trim() === 'MARGEN VIP' || h.trim() === 'VIP');
    const idxComisionVIP = headRow.findIndex(h => h.includes('COMISION VIP') || h.includes('COMISIÓN VIP') || h.includes('FEE VIP'));
    const idxMargenMayorRST = headRow.findIndex(h => h.includes('MARGEN MAYOR X RST') || h.includes('MARGEN MAYOR RST') || h.includes('MAYOR X RST') || h.includes('MAYOR RST'));
    const idxMargenMayorVolumen = headRow.findIndex(h => h.includes('MARGEN MAYOR 1000') || h.includes('MARGEN MAYOR VOLUMEN') || h.includes('MAYOR 1000'));
    const idxCruces = headRow.findIndex(h => h.includes('CRUCES ESPECIALES') || h.includes('CRUCE ESPECIAL'));
    const idxActivo = headRow.findIndex(h => h.includes('ACTIVO'));
    const idxCiudades = headRow.findIndex(h => h.includes('CIUDADES'));
    const idxMon = headRow.findIndex(h => h.includes('NOMBRE') || h.includes('MONEDA'));
    const idxMinimo = headRow.findIndex(h => h.includes('MINIMO') || h.includes('MÍNIMO') || h.includes('MONTO MIN') || h === 'MIN');

    // Empezamos desde la línea 1 (omitiendo cabeceras País, Tasa Envio, etc)
    for (let i = 1; i < lineas.length; i++) {
      let row = [];
      let inQuotes = false;
      let current = '';
      for (let c of lineas[i].trim()) {
        if (c === '"') inQuotes = !inQuotes;
        else if (c === ',' && !inQuotes) { row.push(current); current = ''; }
        else current += c;
      }
      row.push(current);


      // Columna 0 = País, Columna 1 = Envio, 2 = MargenE, 3 = Recibo, 4 = MargenR
      if (row.length >= 1 && row[0].trim() !== '') {
        const nombreCol = row[0].trim();

        const parseVal = (str) => {
          if (!str) return 0;
          let s = str.replace(/\s/g, ''); // quitar espacios
          s = s.replace(',', '.'); // reemplazar posible uso europeo a estándar
          const val = parseFloat(s);
          return isNaN(val) ? 0 : val;
        };

        const parseValNullable = (str) => {
          if (str === undefined || str === null || str.trim() === '') return null;
          let s = str.replace(/\s/g, ''); // quitar espacios
          s = s.replace(',', '.'); // reemplazar posible uso europeo a estándar
          const val = parseFloat(s);
          return isNaN(val) ? null : val;
        };

        const tE = row.length >= 2 ? parseVal(row[1]) : 0;
        const mE = row.length >= 3 ? parseVal(row[2]) : 6;
        const tR = row.length >= 4 ? parseVal(row[3]) : 0;
        const mR = row.length >= 5 ? parseVal(row[4]) : 6;

        if (tE === 0 && tR === 0 && mE === 0 && mR === 0 && typeof row[1] === 'string' && row[1].includes('Tasa')) {
          // Posible cabecera repetida o basura
          continue;
        }

        // Buscar si es un país conocido para heredar bandera e ISO
        const normalize = str => str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const base = PAISES_INICIALES.find(p => normalize(p.nombre) === normalize(nombreCol));

        // Evaluamos metadata de columnas buscando por su índice
        const isoCustom = idxISO !== -1 && row.length > idxISO && row[idxISO].trim() !== '' ? row[idxISO].trim().toLowerCase() : null;
        const codCustom = idxCod !== -1 && row.length > idxCod && row[idxCod].trim() !== '' ? row[idxCod].trim().toUpperCase() : null;
        const monCustom = idxMon !== -1 && row.length > idxMon && row[idxMon].trim() !== '' ? row[idxMon].trim() : null;

        // Evaluamos factores dinámicamente según cabecera
        const valFactorEUR = idxEUR !== -1 && row.length > idxEUR ? parseVal(row[idxEUR]) : 0;
        const valFactorUSDT = idxUSDT !== -1 && row.length > idxUSDT ? parseVal(row[idxUSDT]) : 0;
        const valMinimo = idxMinimo !== -1 && row.length > idxMinimo ? parseVal(row[idxMinimo]) : 0;

        datosNuevos.push({
          id: base ? base.id : (100 + i), // ID determinista y estable para que persista entre recargas
          nombre: base ? base.nombre : nombreCol, // Respetar nombre capitalizado de base
          iso2: isoCustom || (base ? base.iso2 : 'un'), // Prioridad al Custom ISO, luego al base, luego genérico
          bandera: base ? base.bandera : '🌐',
          codigo: codCustom || (base ? base.codigo : nombreCol.substring(0, 3).toUpperCase()),
          moneda: monCustom || (base ? base.moneda : 'Divisa Local'),
          tasaProveedorEnvio: tE,
          margenEnvio: mE,
          tasaProveedorRecibo: tR,
          margenRecibo: mR,
          factorEUR: valFactorEUR || (base ? base.factorEUR || 0 : 0),
          factorUSDT: valFactorUSDT || (base ? base.factorUSDT || 0 : 0),
          montoMinimo: valMinimo > 0 ? valMinimo : (base ? base.montoMinimo || 20 : 20),
          margenEnvioMayor: idxMargenEnvioMayor !== -1 && row.length > idxMargenEnvioMayor ? parseValNullable(row[idxMargenEnvioMayor]) : null,
          margenReciboMayor: idxMargenReciboMayor !== -1 && row.length > idxMargenReciboMayor ? parseValNullable(row[idxMargenReciboMayor]) : null,
          margenEnvioVIP: idxMargenEnvioVIP !== -1 && row.length > idxMargenEnvioVIP ? parseValNullable(row[idxMargenEnvioVIP]) : null,
          comisionVIP: idxComisionVIP !== -1 && row.length > idxComisionVIP ? parseValNullable(row[idxComisionVIP]) : null,
          margenMayorRST: idxMargenMayorRST !== -1 && row.length > idxMargenMayorRST ? parseValNullable(row[idxMargenMayorRST]) : null,
          margenMayorVolumen: idxMargenMayorVolumen !== -1 && row.length > idxMargenMayorVolumen ? parseValNullable(row[idxMargenMayorVolumen]) : null,
          crucesEspeciales: idxCruces !== -1 && row.length > idxCruces ? row[idxCruces].trim() : '',
          activo: idxActivo !== -1 && row.length > idxActivo ? estadoActivo(row[idxActivo]) : '',
          ciudades: idxCiudades !== -1 && row.length > idxCiudades && row[idxCiudades].trim() !== '' ? row[idxCiudades].trim() : ''
        });
      }
    }

    // Solo guardamos si el Sheets realmente tenía la data de países
    if (datosNuevos.length > 0) {
      localStorage.setItem('jk_paises', JSON.stringify(datosNuevos));
      return true;
    }
    return false;
  } catch (e) {
    console.error('Error sincronizando Google Sheets:', e);
    return false;
  }
}
