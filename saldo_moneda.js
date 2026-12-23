// ===== LO QUE QUEDA DE CADA MONEDA (Kelvin, 22/12: "quisiera que vaya bajando hasta agotarse, segun lo que va en cada banco pais") =====
// UNICO sitio: saldo_moneda.js (necesita disponibilidad_jk.js). Lo copian build_avisos_cuentas.ps1 y build_mayor.ps1.
// El equipo anota "hay bs hasta 3000" (monedasJK: max y la hora t). No se guarda ningun contador: cada vez se SUMAN los pedidos que hay
// en los grupos de ese pais desde t (tabla transacciones_mayor_por_whatsapp). Asi un pedido borrado deja de restar solo, y dos mensajes
// a la vez no se pisan. Al anotar otra vez "hay bs hasta ..." la cuenta empieza de nuevo.
// NO se restan: lo del detal que va a "transferir", lo que publica el propio bot (no queda en esa tabla) ni MONEY Venezuela (es efectivo).
const GRUPOS_MONEDA_JK = {
  Venezuela: ['venezuela', 'banesco'], BINANCE: ['binance'], ZELLE: ['zelle'], Colombia: ['colombia'], 'Perú': ['peru'], Chile: ['chile'],
  Argentina: ['argentina'], Brasil: ['brasil'], Paraguay: ['paraguay'], 'México': ['mexico'],
  'Panamá': ['panama'], Cuba: ['cuba'], Europa: ['euro', 'euros', 'europa']
};
const nombreGrupoJK = s => llanoMonedaJK(s).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const monedaDelGrupoJK = nombre => Object.keys(GRUPOS_MONEDA_JK).find(id => GRUPOS_MONEDA_JK[id].includes(nombreGrupoJK(nombre))) || '';
const conLimiteJK = m => Object.keys(m || {}).filter(id => m[id] && m[id].e === 'si' && m[id].max > 0 && m[id].t && GRUPOS_MONEDA_JK[id]);
// La tasa de envio de la hoja publicada (columna 2). Solo sirve para reconocer que numero son $ y cual moneda local: no es un precio.
function tasaHojaJK(csv, id){
  for (const l of String(csv || '').split('\n')){
    const c = []; let q = false, cur = '';
    for (const x of l.trim()){ if (x === '"') q = !q; else if (x === ',' && !q){ c.push(cur); cur = ''; } else cur += x; }
    c.push(cur);
    if (nombreGrupoJK(c[0]) === nombreGrupoJK(id)){ const v = parseFloat(String(c[1] || '').replace(/\s/g, '').replace(',', '.')); return v > 0 ? v : 0; }
  }
  return 0;
}
function numeroJK(s){
  const u = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  if (u === -1) return parseFloat(s);
  return s.length - u - 1 === 3 ? parseFloat(s.replace(/[.,]/g, '')) : parseFloat(s.slice(0, u).replace(/[.,]/g, '') + '.' + s.slice(u + 1));
}
// Los $ de un pedido a un pais. Lo mas seguro es la PAREJA: dos numeros del mensaje que cuadran con la tasa ("523000 / 500xrst",
// "400 x 1050 = 420.000"), esten o no marcados. Si no hay pareja: el que diga $; si no, la moneda local entre la tasa. null = no se sabe.
function dolaresDelPedidoJK(texto, tasa){
  let s = llanoMonedaJK(texto).replace(/@\d+/g, ' ');
  // fuera lo que no es un monto: correos, documentos con su etiqueta, telefonos y numeros largos (cuentas)
  s = s.split('\n').map(l => (/^[\d\s.\-]+$/.test(l) && l.replace(/\D/g, '').length >= 10 && !/^\s*\d{1,3}([.,]\d{3})+\s*$/.test(l)) ? ' ' : l).join('\n')
    .replace(/\S+@\S+/g, ' ')
    .replace(/(?:\bc\.?\s?[il1]\.?|\bcedula|\bdni\b|\brut\b|\brif\b|\bcpf\b|\bcuit\b|\bcuil\b|\bcarnet[a-z ]*|\b[vej]\s?-?)\s*[:.\-]*\s*\d[\d.\-]{5,14}\d(?:-?[\dk]\b)?/g, ' ')
    .replace(/(?<=^|\D)\+?\d{8,}(?!\d)(?!\s*(?:bs|\$))/g, ' ')
    .replace(/(?<=^|\D)(?:\+?58[ -]?|0)4\d{2}[ -]?\d{3}[ -]?\d{2}[ -]?\d{2}(?!\d)/g, ' ')
    .replace(/(?<=^|\D)\d{4}(?:[ -]\d{2,4}){3,}(?!\d)/g, ' ');
  const nums = [];
  for (const x of s.matchAll(/\d[\d.,]*\d|\d/g)){
    const v = numeroJK(x[0]), antes = s.slice(Math.max(0, x.index - 12), x.index), desp = s.slice(x.index + x[0].length, x.index + x[0].length + 14);
    if (!(v > 0) || /^%/.test(desp) || /[a-z]$/.test(antes.replace(/(?:bs|usd|x)$/, ''))) continue;
    nums.push({ v, usd: /\$[ \t]*$/.test(antes) || /^[ \t]*(?:\$(?!(?: |\t)*\d)|usd|usdt|dolar|x?[ \t]*rst)/.test(desp),
      bs: /(?:^|[^a-z])bs\.?s?[ \t]*[:.]?[ \t]*$/.test(antes) || /^[ \t.]*(?:bs|bolivares|soles|pesos|cop|clp|ars|brl|reales|pen|mxn|pyg|guaranies|euros?|eur|€)(?=[^a-z]|$)(?!(?: |\t|\.|:)*\d)/.test(desp),
      tasa: /(?:tasa|@)[ \t]*:?[ \t]*$/.test(antes), monto: /\bmonto[ \t]*:?[ \t]*\$?[ \t]*$/.test(antes) });
  }
  const r2 = v => Math.round(v * 100) / 100;
  if (tasa > 0){
    const parejas = [], usados = new Set();
    for (const b of nums.filter(n => !n.tasa).sort((x, y) => y.v - x.v)){
      if (usados.has(b)) continue;
      const a = nums.filter(n => n !== b && !usados.has(n) && !n.tasa && n.v >= 5 && (tasa > 20 || (b.bs && !n.bs) || (n.usd && !b.usd)) && Math.abs(b.v / n.v / tasa - 1) <= 0.12)
        .sort((x, y) => (y.usd - x.usd) || Math.abs(b.v / x.v / tasa - 1) - Math.abs(b.v / y.v / tasa - 1))[0];
      if (a){ usados.add(a); usados.add(b); parejas.push({ v: a.v }); }
    }
    if (parejas.length){
      // un renglon "total" que es la suma de los demas no se cuenta otra vez
      const suma = parejas.reduce((t, p) => t + p.v, 0), mayor = parejas[0].v;
      return r2(parejas.length > 2 && Math.abs(suma - 2 * mayor) <= 1 ? mayor : suma);
    }
  }
  const cuentas = (String(texto || '').replace(/[ \-.]/g, '').match(/(?<=^|\D)01\d{18}(?!\d)/g) || []).length;
  const de = l => l.length ? (cuentas > 1 ? l.reduce((t, n) => t + n.v, 0) : Math.max(...l.map(n => n.v))) : null;
  const usd = de(nums.filter(n => n.usd && !n.bs));
  if (usd !== null) return r2(usd);
  if (tasa > 0){
    // Si uno dice "Bs", vale ese. Si ninguno lo dice, un numero suelto de un millon o mas que no es redondo es una cedula, no un monto (22/12).
    const conBs = nums.filter(n => !n.tasa && n.bs && n.v >= tasa);
    const loc = de(conBs.length ? conBs : nums.filter(n => !n.tasa && !n.bs && tasa > 20 && n.v >= 5 * tasa && !(n.v >= 1e6 && n.v % 1000)));
    if (loc !== null) return r2(loc / tasa);
  }
  const mon = nums.find(n => n.monto && !n.bs && tasa > 20 && n.v < 5 * tasa);
  return mon ? r2(mon.v) : null;
}
// Una fila de un grupo de pais: ¿es un pedido? null = no (respuesta que cita, foto, audio, charla, saldos, compra de moneda).
// { usd, clave, caja } con usd = null si es un pedido y no se le pudo leer el monto.
function pedidoDeFilaJK(f, id, tasa){
  let d = f.datos; if (typeof d === 'string'){ try { d = JSON.parse(d); } catch(e){ d = {}; } }
  d = d || {};
  const texto = String(f.texto || ''), s = llanoMonedaJK(texto).replace(/@\d+/g, ' ');
  if (d.cita_id || d.editado_id || d.borrado_id || !texto.trim() || f.tipo === 'captura' || f.tipo === 'audio') return null;
  if (/^\W*(?:compra|venta)\b|\bbs nuevos?\b/.test(s)) return null;
  const caja = id === 'BINANCE' || id === 'ZELLE';
  const ls = texto.split('\n').map(l => l.trim()).filter(Boolean);
  if (caja){
    // "1500 / NOMBRE / 1455": sale lo de abajo (lo que se entrega)
    if (d.caja && ls.length === 3) return { usd: numeroJK(ls[2].replace(/[^\d.,]/g, '').replace(/[.,]+$/, '')), cobrado: numeroJK(ls[0].replace(/[^\d.,]/g, '').replace(/[.,]+$/, '')), caja: true, clave: '' };
    const v = Number(f.monto_usd) || 0;
    return (f.tipo === 'beneficiario' || f.tipo === 'mixto') ? { usd: v > 0 ? v : null, clave: ls.join(' ').toLowerCase().slice(0, 60) } : null;
  }
  const junto = s.replace(/(?<=\d)(?: |-|\.)(?=\d)/g, '');
  const cuenta = (junto.match(/(?<=^|\D)01\d{18}(?!\d)/) || [])[0] || (junto.match(/(?<=^|\D)\d{8,}(?!\d)/) || [])[0] || (s.match(/\S+@\S+\.\S+/) || [])[0] || (s.match(/\balias\s*:?\s*(\S+)/) || [])[1] || '';
  if (!cuenta) return null;
  const leido = (d.registros || []).some(r => r && r.tipo === 'beneficiario');
  const usd = dolaresDelPedidoJK(texto, tasa);
  return (usd !== null || leido) ? { usd, clave: cuenta } : null;
}
// { Venezuela: { usado, sinMonto, pedidos } } de las monedas con limite. filas = lo que trajo el nodo "Pedidos de Moneda"; hastaId = contar solo hasta esa fila.
function gastadoJK(m, filas, csv, hastaId){
  const out = {}, buenas = (filas || []).filter(f => f && f.id && f.mensaje_id);
  const datosDe = f => { try { return (typeof f.datos === 'string' ? JSON.parse(f.datos) : f.datos) || {}; } catch(e){ return {}; } };
  const borrados = new Set(buenas.map(f => String(datosDe(f).borrado_id || '')).filter(Boolean));
  const fotos = buenas.filter(f => f.tipo === 'captura').map(f => ({ fila: Number(f.id), cita: String(datosDe(f).cita_id || '') })).filter(x => x.cita);
  const pagadoAntes = (msj, fila) => fotos.some(x => x.cita === msj && x.fila < fila);
  for (const id of conLimiteJK(m)){
    const tasa = tasaHojaJK(csv, id), vistos = [];
    const suyas = buenas.filter(f => monedaDelGrupoJK(datosDe(f).grupo_nombre) === id && Date.parse(f.fecha_mensaje) >= m[id].t && !borrados.has(String(f.mensaje_id)) && (!hastaId || Number(f.id) <= Number(hastaId)))
      .sort((a, b) => Number(a.id) - Number(b.id)).map(f => ({ p: pedidoDeFilaJK(f, id, tasa), ts: Date.parse(f.fecha_mensaje), fila: Number(f.id), msj: String(f.mensaje_id) })).filter(x => x.p);
    const cajas = suyas.filter(x => x.p.caja), g = { usado: 0, sinMonto: 0, pedidos: 0 };
    for (const x of suyas){
      const p = x.p;
      // Binance y Zelle van en 2 mensajes (los datos y "1500 / NOMBRE / 1455"): vale el segundo
      if (!p.caja && cajas.some(c => Math.abs(c.ts - x.ts) <= 10 * 60000 && (p.usd === null || [c.p.usd, c.p.cobrado].some(v => Math.abs(v - p.usd) <= 0.01 * p.usd + 0.01)))) continue;
      if (p.usd === null || !(p.usd > 0)){ g.sinMonto++; continue; }
      // el mismo pedido pasado otra vez (misma cuenta y mismo monto en hora y media): una sola vez. Si el anterior ya tenia su foto
      // de pago cuando llego este, es un pedido nuevo.
      if (p.clave && vistos.some(v => v.clave === p.clave && Math.abs(v.usd - p.usd) <= 0.02 * p.usd && x.ts - v.ts <= 90 * 60000 && !pagadoAntes(v.msj, x.fila))) continue;
      vistos.push({ clave: p.clave, usd: p.usd, ts: x.ts, msj: x.msj });
      g.usado += p.usd; g.pedidos++;
    }
    g.usado = Math.round(g.usado * 100) / 100;
    out[id] = g;
  }
  return out;
}
// Lo que el mayor puede decirle a los clientes: el limite pasa a ser lo que QUEDA; lo agotado es como si nadie hubiera dicho nada (el bot se
// calla y contesta el equipo: pudo entrar mas moneda). Si Supabase fallo, vale el limite completo, como antes.
function monedasConSaldoJK(m, filas, csv){
  const g = gastadoJK(m, filas, csv), out = {};
  for (const id of Object.keys(m)){
    const queda = g[id] ? Math.round((m[id].max - g[id].usado) * 100) / 100 : null;
    if (queda === null) out[id] = m[id];
    else if (queda > 0) out[id] = Object.assign({}, m[id], { max: queda });
  }
  return out;
}
// ¿Con ESTA fila se acabo? Solo la que cruza el limite avisa (se mira por el orden de las filas, asi no sale dos veces).
function avisoAgotadaJK(m, filas, csv, fila){
  const id = monedaDelGrupoJK(((fila || {}).datos || {}).grupo_nombre);
  if (!id || !fila.id || !conLimiteJK(m).includes(id)) return '';
  const total = gastadoJK(m, filas, csv, fila.id)[id], antes = gastadoJK(m, filas, csv, Number(fila.id) - 1)[id];
  if (antes.usado >= m[id].max || total.usado < m[id].max) return '';
  const corto = { Venezuela: 'bs', BINANCE: 'usdt', ZELLE: 'zelle' }[id] || llanoMonedaJK(id);
  return '🔻 Según mi cuenta ya se agotó: ' + nombreMonedaJK(id) + '.\nAnotaron ' + m[id].max + '$ y van ' + total.usado + '$ en ' + total.pedidos + (total.pedidos === 1 ? ' pedido' : ' pedidos')
    + ' (' + GRUPOS_MONEDA_JK[id].map(x => x.toUpperCase()).join(' y ') + ').\nYa no les digo a los clientes que sí hay.\n• Si queda más, escribe en *Ordenes Para el BOT*: *hay ' + corto + ' hasta 2000* (lo que quede), o *entraron 2000$ de ' + corto + '* para sumarle.\n• Si no, escribe *ya no hay ' + corto + '*.';
}
