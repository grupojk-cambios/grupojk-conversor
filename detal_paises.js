// ============================================================================
//  DETAL: CADA CUENTA AL GRUPO DE SU PAIS (17/12, Kelvin)
// ============================================================================
//  "el capture o pago va al mismo grupo transferir depo y el pedido o datos si van a grupo pais correspondiente"
//
//  Este archivo NO se ejecuta solo: los build (build_ia_atencion.ps1, build_operacion_publicar.ps1) lo meten dentro de
//  una funcion encerrada (ver detal_paises.ps1), junto con el lector de cuentas del MAYOR copiado tal cual de
//  build_mayor.ps1 (entenderBloque, paisDe, extraerMontos, PAISES_EXPLICITOS...) y el motor de la app (src/motor.js).
//  Asi el detal decide el pais con las MISMAS reglas que el mayor, y el monto local sale con la MISMA cuenta que la
//  calculadora que le cotizo al cliente.
//
//  Reglas (Kelvin, 17/12):
//   - Van al grupo de su pais: Colombia, Peru, Chile, Argentina, Brasil, Mexico, Panama, Paraguay y Cuba.
//   - Zelle (30/12, Kelvin): va al grupo ZELLE con lo que deposito el cliente y lo que se le entrega (tasa del detal).
//   - Venezuela (tambien Banesco), Ecuador y las otras cajas (Binance, Euro, efectivo MONEY) siguen yendo a
//     transferir, como siempre.
//   - Si el pais no es seguro (un banco que esta en varios paises, o nada que lo diga) se le PREGUNTA al cliente
//     ("¿Ese envío es para Colombia?") y no se pasa nada hasta que conteste.
//   - En el grupo del pais va: NOMBRE / (vacio) / los datos / el monto en $ / el monto en moneda local con la tasa
//     del detal. Si el cliente ya escribio el monto en pesos o soles, se respeta el suyo.
//   - Si algo no se puede (no hay grupo, no se pudo calcular el monto local), va a transferir como siempre.
//     Nunca se adivina: transferir es lo de siempre y lo revisa el equipo.
// ============================================================================

// Pais (como lo nombra paisDe) -> palabra con que se busca su grupo en grupos_mayor (tipo 'destino').
const GRUPO_DE_PAIS_DETAL = { 'Colombia': 'colombia', 'Perú': 'peru', 'Chile': 'chile', 'Argentina': 'argentina', 'Brasil': 'brasil',
  'México': 'mexico', 'Panamá': 'panama', 'Paraguay': 'paraguay', 'Cuba': 'cuba', 'Zelle': 'zelle' };

// Como se escribe el monto local en cada grupo (protocolo de pedidos: "323.369 pesos", "249 soles"): palabra y decimales.
const MONEDA_DETAL = { colombia: ['pesos', 0], chile: ['pesos', 0], argentina: ['pesos', 0], paraguay: ['guaraníes', 0],
  mexico: ['pesos', 2], peru: ['soles', 2], brasil: ['reales', 2], panama: ['dólares', 2], cuba: ['pesos', 2] };

const unicosDetal = a => (a || []).filter((x, i, arr) => x && arr.indexOf(x) === i);

// ---------- ¿de que pais es esta cuenta? (el lector del mayor) ----------
// seguro: lo dice algo que es de UN solo pais (Nequi, Yape, Pix, CBU, cuenta de 20 digitos, el nombre del pais...).
// opciones: los paises posibles cuando no es seguro (vacio si no hay ninguna pista).
// La MONEDA no hace de pais (como la regla del mayor para Ecuador, 28/11): en el detal el cliente suele escribir el monto en
// la moneda en que DEPOSITO ("pago movil 0102... / 100.000 cop"). Si con la moneda no es seguro, se lee sin ella.
// "CBU"/"CVU" son solo de Argentina: ganan aunque el numero empiece por 01 (el mayor lo toma por una cuenta de Venezuela mal copiada).
const RX_MONEDA_DETAL = /\b(cop|pen|clp|ars|brl|mxn|soles?|reales|reais|bs\.?s?|bolivares|pesos(?:\s+(?:colombianos|chilenos|argentinos|mexicanos))?)\b/gi;
function lecturaPais(texto){
  const r1 = lecturaPaisCruda(texto);
  if (r1.seguro) return r1;
  const sinMoneda = String(texto || '').replace(RX_MONEDA_DETAL, ' ');
  if (sinMoneda !== String(texto || '')){
    const r2 = lecturaPaisCruda(sinMoneda);
    if (r2.seguro) return r2;
  }
  for (const p of Object.keys(PALABRA_FUERTE_DETAL)){
    if (r1.opciones.indexOf(p) !== -1 && r1.opciones.every(x => x === p || x === 'Venezuela') && PALABRA_FUERTE_DETAL[p].test(minus(texto)))
      return { pais: p, seguro: true, opciones: [p] };
  }
  return r1;
}
// Palabras que son de UN solo pais y le ganan a la "cuenta de Venezuela mal copiada" (un numero que empieza por 01).
const PALABRA_FUERTE_DETAL = { 'Argentina': /\b(cbu|cvu|cuit|cuil)\b/, 'México': /\b(clabe|spei)\b/ };
// Marcas que solo usa una cuenta de VENEZUELA. No deciden nada: solo evitan preguntarle al cliente cuando no hay ninguna
// otra pista, y la cuenta va a transferir como siempre (nunca a un grupo de pais por esto).
const RX_VENEZUELA_DETAL = /pago ?movil|\bpm\b|banesco|mercantil|venezuela|\bbdv\b|bicentenario|provincial|bancamiga|\bbnc\b|bancaribe|banco del tesoro|sofitasa|banplus|banco plaza|banco activo|banfanb|venezolano de credito|\b0?4(?:12|14|16|22|24|26)[ .\-]?\d{3}[ .\-]?\d{2}[ .\-]?\d{2}\b|\bv ?-? ?\d{6,9}\b|\bbs\b|bolivares/;
const SOLO_POR_LARGO_DETAL = {
  'México': /clabe|spei|mexic|banorte|banamex|bancomer|azteca|oxxo|🇲🇽/,
  'Argentina': /\bcbu\b|\bcvu\b|\balias\b|\bcuit\b|\bcuil\b|argentin|brubank|\bprex\b|\buala\b|galicia|banco nacion\b|\bbna\b|mercado ?pago|naranja|🇦🇷/
};
function lecturaPaisCruda(texto){
  const t = String(texto || '').trim();
  if (!t) return { pais: null, seguro: false, opciones: [] };
  let r = null;
  try { r = entenderBloque(t); } catch(e){ r = null; }
  if (!r){
    // Sin numero de cuenta que leer, puede igual decir el pais ("es para Peru"): solo si nombra UNO.
    const b = minus(t);
    const nombrados = PAISES_EXPLICITOS.filter(([n, rx]) => rx.test(b)).map(([n]) => n);
    return nombrados.length === 1 ? { pais: nombrados[0], seguro: true, opciones: nombrados } : { pais: null, seguro: false, opciones: nombrados };
  }
  const d = r.datos || {};
  const cand = Array.isArray(d.candidatos) ? d.candidatos : [];
  if (r.pais && !d.pais_dudoso && !cand.length){
    // El mayor toma un numero de 18 digitos por CLABE (Mexico) y uno de 22 por CBU (Argentina). Para mandar plata a un grupo
    // eso solo NO alcanza (una cuenta BBVA de Peru "0011-0000-0000000001" tambien tiene 18): si nada mas lo dice, se pregunta.
    const palabra = SOLO_POR_LARGO_DETAL[r.pais];
    if (palabra && !palabra.test(minus(t))) return { pais: r.pais, seguro: false, opciones: [r.pais] };
    return { pais: r.pais, seguro: true, opciones: [r.pais] };
  }
  const opciones = r.pais ? ((d.pais_dudoso && Array.isArray(d.pais_dudoso.posibles)) ? d.pais_dudoso.posibles : [r.pais]) : cand;
  return { pais: r.pais || null, seguro: false, opciones: unicosDetal(opciones) };
}

// ---------- la decision para UNA cuenta ----------
// bloque: la cuenta como la separa "Separar Cuentas"; textoMensaje: el mensaje entero de donde salio (a veces el pais
// esta en otro renglon: "Para Peru 👇"); confirmado: el pais que el cliente confirmo cuando se le pregunto.
// Orden: lo seguro de la cuenta > lo seguro del mensaje > lo que confirmo el cliente. Si nada: no seguro.
// grupo: la palabra del grupo de su pais, o '' (= va a transferir, como siempre).
// preguntar: solo si no es seguro Y podria ir a un grupo de pais (si todas las opciones van a transferir, no se molesta
// al cliente) o si no hay ninguna pista.
function decidirCuenta(bloque, textoMensaje, confirmado){
  const a = lecturaPais(bloque);
  let pais = a.seguro ? a.pais : null, por = a.seguro ? 'cuenta' : '';
  let opciones = a.opciones.slice();
  if (!pais && textoMensaje && minus(textoMensaje).trim() !== minus(bloque).trim()){
    const b = lecturaPais(textoMensaje);
    if (b.seguro){ pais = b.pais; por = 'mensaje'; }
    else opciones = unicosDetal(opciones.concat(b.opciones));
  }
  if (!pais && confirmado){ pais = confirmado; por = 'cliente'; }
  if (pais) return { pais, seguro: true, por, grupo: GRUPO_DE_PAIS_DETAL[pais] || '', opciones: [pais], preguntar: false };
  if (!opciones.length && RX_VENEZUELA_DETAL.test(minus(String(bloque || '') + '\n' + String(textoMensaje || '')))) opciones = ['Venezuela'];
  const preguntar = !opciones.length || opciones.some(p => p !== 'Zelle' && !!GRUPO_DE_PAIS_DETAL[p]);   // (Zelle o Binance: no se pregunta; va a transferir, como siempre)
  return { pais: null, seguro: false, por: '', grupo: '', opciones, preguntar };
}

// A que pais va, para saber si hoy hay esa moneda (31/12, espera_moneda_jk.js): el seguro, o el unico posible. '' = no se sabe.
// El efectivo en Venezuela va por ciudad: 'EFECTIVO|Mérida' ('EFECTIVO|' si no dijo la ciudad).
function destinoDeCuenta(bloque, textoMensaje, confirmado){
  const d = decidirCuenta(bloque, textoMensaje, confirmado), p = d.pais || (d.opciones.length === 1 ? d.opciones[0] : '');
  if (p === 'Efectivo Venezuela') return 'EFECTIVO|' + (ciudadEfectivo(bloque) || ciudadEfectivo(textoMensaje));
  return /\befectivo\b/.test(minus(bloque)) ? '' : p;
}
// La ciudad (o el estado) de Venezuela que dice un texto, o ''.
function ciudadEfectivo(texto){ return lugarVeDe(String(texto || '').split('\n').map(l => l.trim()).filter(Boolean)); }

// ---------- la pregunta al cliente (protocolo de pedidos 1.3) ----------
const NOMBRE_PARA_CLIENTE = { 'USDT': 'Binance (USDT)', 'España': 'Europa (euros)' };
function preguntaPais(opciones, varias, yaDijoQueNo){
  const ops = unicosDetal(opciones).map(p => NOMBRE_PARA_CLIENTE[p] || p);
  if (yaDijoQueNo || !ops.length || ops.length > 2) return (varias ? '¿A qué país van esos envíos?' : '¿A qué país va ese envío?') + (yaDijoQueNo ? ' Por favor nómbralo 🙏' : ' 🙏');
  const ini = varias ? '¿Esos envíos son para ' : '¿Ese envío es para ';
  return ini + ops.join(' o para ') + '? 🙏';
}

// ---------- lo que contesto el cliente ----------
// { pais } si lo dijo (nombrandolo, o "si" cuando se le propuso UNO); { no: true } si dijo que no; { duda: true } si
// nombro varios o dijo "si" a dos opciones; null si escribio otra cosa (una pregunta, charla).
const ALIAS_PAIS_DETAL = [['Venezuela', /\b(vzla|venezolan[oa]s?|bolivares)\b/], ['Colombia', /\bcolombian[oa]s?\b/], ['Perú', /\bperuan[oa]s?\b/],
  ['Chile', /\bchilen[oa]s?\b/], ['Argentina', /\bargentin[oa]s?\b/], ['México', /\bmexican[oa]s?\b/], ['Brasil', /\bbrasilen[oa]s?\b/],
  ['Panamá', /\bpanamen[oa]s?\b/], ['Paraguay', /\bparaguay[oa]s?\b/], ['Ecuador', /\becuatorian[oa]s?\b/], ['Zelle', /\bzelle\b/],
  ['USDT', /\b(usdt|binance)\b/], ['España', /\b(euros?|europa)\b/]];
function paisesNombrados(texto){
  const b = minus(texto).replace(/ñ/g, 'n');
  return unicosDetal(PAISES_EXPLICITOS.filter(([n, rx]) => rx.test(b)).map(([n]) => n)
    .concat(ALIAS_PAIS_DETAL.filter(([n, rx]) => rx.test(b)).map(([n]) => n)));
}
function respuestaPais(texto, opciones){
  const t = String(texto || '').trim();
  if (!t) return null;
  const nombrados = paisesNombrados(t);
  if (nombrados.length === 1) return { pais: nombrados[0] };
  if (nombrados.length > 1) return { duda: true };
  if (t.length > 40 || /[?¿]/.test(t)) return null;
  const b = minus(t).replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(no|nop|nope|negativo)( |$)/.test(b)) return { no: true };
  if (/^(si+|sip|claro|correcto|exacto|asi es|afirmativo|efectivamente|aja|ok|okey|okay|dale|confirmo|ese mismo|esa misma|seguro|por supuesto)( |$)/.test(b))
    return (opciones && unicosDetal(opciones).length === 1) ? { pais: unicosDetal(opciones)[0] } : { duda: true };
  return null;
}

// ---------- desde donde deposito (para el monto local) ----------
// Solo se calcula desde ECUADOR en dolares (lo normal del detal). Si deposito en otra moneda o por Zelle/Binance/PayPal,
// no se calcula: la cuenta va al grupo de su pais solo si el cliente ya escribio el monto local; si no, a transferir.
function origenDelDeposito(capturas, moneda){
  const m = String(moneda || '').toUpperCase();
  if (m && m !== 'USD') return '';
  const txt = minus((capturas || []).map(c => c ? [c.banco, c.destino].join(' ') : '').join(' '));
  if (/zelle|binance|usdt|paypal|wise|skrill|bank of america|chase|wells fargo|banistmo|banco general/.test(txt)) return '';
  return 'Ecuador';
}

function buscarPaisDetal(paises, nombre){
  const k = minus(nombre).trim();
  return (Array.isArray(paises) ? paises : []).find(p => p && minus(p.nombre).trim() === k) || null;
}
function fmtUsdDetal(n){ const r = Math.round(Number(n) * 100) / 100; return Number.isInteger(r) ? String(r) : r.toFixed(2); }
function fmtLocalDetal(n, dec){
  const r = dec ? Math.round(n * 100) / 100 : Math.round(n);
  const partes = r.toFixed(dec).split('.');
  const ent = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (partes[1] && Number(partes[1]) !== 0) ? ent + ',' + partes[1] : ent;
}

// ---------- el texto que va al grupo del pais ----------
// o: { nombre, bloque, monto (en $, ya con la comision VIP restada si aplica), vip, pais, paises (paisesData), origen }
// -> { texto, local } o { error } (con error, la cuenta va a transferir como siempre).
function textoParaPais(o){
  const bloque = String(o.bloque || '').trim();
  if (!bloque) return { error: 'sin datos de la cuenta' };
  if (o.pais === 'Zelle') return textoParaZelle(o, bloque);
  const mon = extraerMontos(minus(bloque));
  const monto = (typeof o.monto === 'number' && o.monto > 0) ? o.monto : null;
  const lineas = [String(o.nombre || 'Cliente').trim().toUpperCase(), '', bloque];
  if (mon.usd === null && monto !== null) lineas.push(fmtUsdDetal(monto) + '$');
  let local = null;
  if (mon.local === null){
    if (monto === null) return { error: 'no sé el monto en $' };
    if (!o.origen) return { error: 'no depositó en dólares en Ecuador y no trae el monto en moneda local' };
    const or = buscarPaisDetal(o.paises, o.origen), de = buscarPaisDetal(o.paises, o.pais);
    if (!or || !de) return { error: 'no encontré la tasa de ' + (!or ? o.origen : o.pais) };
    const vipAplica = !!o.vip && tieneTasaVIP(de);
    local = calcularConversion(or, de, monto, o.paises, vipAplica ? 'vip' : 'detal');
    if (!(typeof local === 'number' && isFinite(local) && local > 0)) return { error: 'la tasa dio ' + local };
    const md = MONEDA_DETAL[minus(o.pais).trim()] || [String(de.codigo || '').trim(), 2];
    lineas.push(fmtLocalDetal(local, md[1]) + (md[0] ? ' ' + md[0] : ''));
  }
  return { texto: lineas.join('\n'), local };
}

// Zelle: "Depositó: 50$ / Se entrega: 48$". Si las cuentas no suman lo que deposito, no se sabe si el monto escrito es lo que
// deposito o lo que debe llegar: no se adivina y va a transferir como siempre.
function textoParaZelle(o, bloque){
  const monto = (typeof o.monto === 'number' && o.monto > 0) ? o.monto : null;
  if (monto === null) return { error: 'no sé el monto en $' };
  if (!o.origen) return { error: 'no depositó en dólares en Ecuador' };
  if (o.cuadra !== true) return { error: 'el monto de las cuentas no es el del depósito' };
  const lista = Array.isArray(o.paises) ? o.paises : [];
  const or = buscarPaisDetal(lista, o.origen), de = lista.find(p => p && /zelle/i.test(String(p.nombre || '')));
  if (!or || !de) return { error: 'no encontré la tasa de ' + (!or ? o.origen : 'Zelle') };
  const entrega = calcularConversion(or, de, monto, lista, (o.vip && tieneTasaVIP(de)) ? 'vip' : 'detal');
  if (!(typeof entrega === 'number' && isFinite(entrega) && entrega > 0)) return { error: 'la tasa dio ' + entrega };
  return { texto: [String(o.nombre || 'Cliente').trim().toUpperCase(), '', bloque, 'Depositó: ' + fmtUsdDetal(monto + (o.vip ? Number(o.comisionVip || 0) : 0)) + '$', 'Se entrega: ' + fmtUsdDetal(entrega) + '$'].join('\n'), local: entrega };
}

// ---------- el grupo en grupos_mayor ----------
function jidDelGrupoDetal(grupos, clave){
  if (!clave) return '';
  const rx = new RegExp('\\b' + clave + '\\b');
  const g = (Array.isArray(grupos) ? grupos : []).find(x => x && x.tipo === 'destino' && x.activo !== false && x.grupo_jid && rx.test(minus(x.nombre)));
  return g ? String(g.grupo_jid) : '';
}

// ---------- todo junto, para las cuentas ya separadas ----------
// cuentas: [{ cuenta, idCuenta, monto, texto, vip }] (lo que sale de bloquesDeCuentas).
// o: { nombre, mensajes: [{ id, texto (ya sin las notas del bot) }], confirmado, paises, origen, grupos (filas de grupos_mayor) }
// Cada cuenta sale con: pais, grupo (el id del grupo de WhatsApp, o '' = transferir), grupoNombre, textoPais, y si va a un
// grupo de pais, 'cuenta' cambia al texto de ese grupo. notaPais dice por que una cuenta de pais se quedo en transferir.
// o.soloTexto (de noche, "Armar Filas Noche"): todavia no se busca el grupo (eso lo hace "Liberar operaciones de la noche"
// al abrir); solo se decide el grupo y se arma su texto, y 'cuenta' queda como para transferir por si no aparece el grupo.
function repartirPorPais(cuentas, o){
  o = o || {};
  const suma = (cuentas || []).reduce((a, c) => a + Number(c.monto || 0) + (c.vip ? Number(o.comisionVip || 0) : 0), 0);
  const cuadra = typeof o.deposito === 'number' ? Math.abs(suma - o.deposito) <= 0.05 : undefined;
  return (cuentas || []).map(c => {
    const msg = (o.mensajes || []).find(m => m && m.id && m.id === c.idCuenta);
    const d = decidirCuenta(c.texto, msg ? msg.texto : '', o.confirmado || '');
    const sale = Object.assign({}, c, { pais: d.pais || '', grupo: '', grupoNombre: '', textoPais: '', notaPais: '', destino: destinoDeCuenta(c.texto, msg ? msg.texto : '', o.confirmado || '') });
    if (!d.grupo) return sale;
    let jid = '';
    if (!o.soloTexto){
      jid = jidDelGrupoDetal(o.grupos, d.grupo);
      if (!jid) return Object.assign(sale, { notaPais: 'no encontré el grupo ' + d.grupo.toUpperCase() + ' en grupos_mayor' });
    }
    const t = textoParaPais({ nombre: o.nombre, bloque: c.texto, monto: c.monto, vip: c.vip, pais: d.pais, paises: o.paises, origen: o.origen, cuadra, comisionVip: o.comisionVip });
    if (t.error) return Object.assign(sale, { notaPais: t.error });
    return Object.assign(sale, { grupo: jid, grupoNombre: d.grupo.toUpperCase(), textoPais: t.texto, montoLocal: t.local,
                                 cuenta: o.soloTexto ? c.cuenta : t.texto });
  });
}

// ---------- ¿hay que preguntarle el pais al cliente antes de pasar la operacion? ----------
// bloques: [{ bloque, textoMensaje }] de TODAS las cuentas de la operacion. -> null (no hace falta) o
// { opciones, varias } (cuantas cuentas tienen duda).
function dudaDePais(bloques){
  const dudas = (bloques || []).map(x => decidirCuenta(x.bloque, x.textoMensaje, '')).filter(d => !d.seguro && d.preguntar);
  if (!dudas.length) return null;
  return { opciones: unicosDetal([].concat.apply([], dudas.map(d => d.opciones))), varias: dudas.length > 1 };
}
