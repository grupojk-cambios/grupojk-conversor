# ============================================================================
#  WORKFLOW "Mayor: escuchar y registrar"  (Cambios JK)  -  FASE 1 + FASE 2 (publicar RST/RCT)
# ============================================================================
#  El bot principal le pasa a este workflow cada mensaje de los grupos de clientes
#  mayoristas que estan en la tabla grupos_mayor. Este workflow SOLO ENTIENDE y
#  REGISTRA: no tiene ningun nodo que envie mensajes (la prueba test_mayor_cableado.mjs
#  lo vigila). Las fases siguientes publicaran en los grupos de destino y responderan.
#
#    Execute Workflow Trigger -> Entender Mensaje -> Redis Leer Visto -> Decidir
#      -> Guardar en Supabase -> Redis Marcar Visto
#
#  - Entender Mensaje: quien escribio, que tipo de mensaje es (beneficiario, RST, RCT,
#    captura, pregunta...) y sus datos (banco, montos, cuenta, clave...). Reglas
#    deterministas, sin IA. NUNCA asume el pais: si no esta claro, queda en null.
#  - Los mensajes de grupo a veces llegan DUPLICADOS: se descartan por su id (Redis).
#
#  Genera workflow_mayor.json. Se sube con scripts\desplegar_mayor.ps1.
#  Se crea INACTIVO: un sub-workflow se ejecuta cuando el bot lo llama, sin activarse.
# ============================================================================
$ErrorActionPreference = 'Stop'

$HORAS_VISTO = 24 * 7        # cuanto se recuerda que un mensaje ya se registro (dedupe)

$supaCred  = @{ supabaseApi = @{ id = 'JCvvp9JkZ15OpA9E'; name = 'Supabase Cambios JK' } }
$redisCred = @{ redis = @{ id = 'SKkvpS5A65SOcmJs'; name = 'Redis memoria para Cambios JK' } }

# Fase 2: modo (ensayo / real), grupo de avisos, horario y reglas de los RST (ver mayor_comun.ps1).
. (Join-Path $PSScriptRoot 'mayor_comun.ps1')
$HORAS_MAPA_PUBLICACION = 24 * 7     # cuanto se recuerda que mensaje del banco corresponde a que cliente
# La hoja de tasas publicada (la misma de src/constants.js y del bot del detal): precios de BINANCE / ZELLE del mayor (27/11).
$URL_HOJA_TASAS = '={{ "https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?" + ($("Hace Falta Publicar?").first().json.motivo === "cuenta_dia" ? "gid=908170655&single=true&" : "") + "output=csv&nocache=" + $now.toMillis() }}'
$URL_SOLO_TASAS = '={{ "https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?output=csv&nocache=" + $now.toMillis() }}'

# ===================== CODIGO: ENTENDER MENSAJE =====================
$entenderCode = @'
// ===== MAYOR, FASE 1: ENTENDER UN MENSAJE DE UN GRUPO DE CLIENTES (solo registra; no responde nada) =====
// Entra: { grupo: <fila de grupos_mayor>, data: <body.data del webhook de Evolution> }
// Sale: UNA fila lista para transacciones_mayor_por_whatsapp, o nada si el mensaje no sirve
// (sticker, reaccion, mensaje borrado...).
//
// Reglas deterministas (sin IA) hechas con los mensajes reales de los grupos: el cliente manda el
// BENEFICIARIO (cuenta + titular + cedula + monto), los RST (retiros sin tarjeta: banco + telefono +
// clave + monto), capturas de sus pagos, y preguntas ("hay Bs hoy?"). El pais NUNCA se asume: si no
// esta claro queda en null (una fase posterior le pregunta al cliente "¿es Argentina?").
const entrada = $input.first().json || {};
const grupo = entrada.grupo || {};
const ev = entrada.data || {};
const llave = ev.key || {};
if (!llave.id) return [];
// (26/12) Una foto en HD llega como DOS mensajes: la normal y su copia HD (associatedChildMessage, tipo 10), con el mismo pie.
// Corrian a la vez, cada una tomaba a la otra por un RST repetido y no se publicaba ninguna: la copia se ignora. Solo si dice cual es
// su foto normal; las fotos de un album (tipo 1) y las copias sin esa referencia siguen entrando.
const asociada = ((ev.message || {}).messageContextInfo || {}).messageAssociation || {};
if ((ev.message || {}).associatedChildMessage && [10, 'HD_IMAGE_DUAL_UPLOAD'].indexOf(asociada.associationType) !== -1 && (asociada.parentMessageKey || {}).id) return [];
// Lo que escribe el propio bot (id "3EB0...", fromMe) no se registra: desde la Fase 2 el bot publica en los
// grupos, y sin esto cada publicacion suya volveria a entrar como un RST nuevo.
if (llave.fromMe === true && /^3EB0/.test(String(llave.id))) return [];

// ---------- el mensaje ----------
function desenvolver(m){
  let x = m || {};
  for (let i = 0; i < 4; i++){
    const dentro = (x.ephemeralMessage || x.viewOnceMessage || x.viewOnceMessageV2 || x.documentWithCaptionMessage || x.associatedChildMessage || {}).message;
    if (!dentro) break;
    x = dentro;
  }
  return x;
}
const msg = desenvolver(ev.message);
// OJO: 'senderKeyDistributionMessage' NO va en esta lista. Es la "llave del grupo" que WhatsApp le PEGA al primer mensaje
// que alguien manda en un rato (junto al texto, la foto o el audio). Estuvo aqui hasta el 26/11 y el bot tiraba ese mensaje
// entero: en 48 h se perdieron ~200 mensajes, entre ellos 8 RST y 8 pedidos de clientes. Un mensaje que solo trae la
// llave (sin texto, foto ni audio) igual se descarta mas abajo, por no tener contenido.
const IGNORAR = ['stickerMessage', 'reactionMessage', 'encReactionMessage', 'protocolMessage', 'albumMessage', 'pollUpdateMessage'];
if (IGNORAR.some(k => msg[k] !== undefined)) return [];

const textoCrudo = String(msg.conversation || (msg.extendedTextMessage && msg.extendedTextMessage.text)
  || (msg.imageMessage && msg.imageMessage.caption) || (msg.videoMessage && msg.videoMessage.caption)
  || (msg.documentMessage && msg.documentMessage.caption) || '').trim();
const esImagen = !!msg.imageMessage, esAudio = !!msg.audioMessage;
// Una EDICION de un mensaje llega como secretEncryptedMessage: trae el id del mensaje original en
// targetMessageKey y el texto nuevo CIFRADO. Evolution no lo descifra, asi que NO hay forma de leer lo que
// quedo escrito; lo unico que se sabe es CUAL mensaje cambio. Paso el 26/11: una clienta edito el codigo de
// su RST en vez de reenviarlo y el bot se quedo con el viejo, sin enterarse. Se registra la edicion para que
// la Fase 2 le pida que lo mande de nuevo.
const editado = (msg.secretEncryptedMessage && msg.secretEncryptedMessage.targetMessageKey && msg.secretEncryptedMessage.targetMessageKey.id)
  ? String(msg.secretEncryptedMessage.targetMessageKey.id) : '';
if (!textoCrudo && !esImagen && !esAudio && !editado && !ev.borrado) return [];

// Los numeros escritos con emojis ("6️⃣6️⃣5️⃣") se vuelven digitos. PERO un emoji de numero SOLO al inicio de una linea y
// separado por un espacio ("1️⃣ 2403" / "2️⃣ 2790", como los manda Julio) es el ROTULO del codigo 1 y el codigo 2 de
// Guayaquil: se vuelve "C1: 2403". Antes se volvia "1 2403" y ese 1 se tomaba como el monto ("$1", 25/11).
// Los emojis de plata (bolsa, signo de dolar, billete) se vuelven "$": "1️⃣4️⃣8️⃣💰" es 148$. Antes el monto
// quedaba vacio porque el 💰 no contaba como moneda (Pablo Prueba, 26/11). El euro, la libra y el yen no.
// (08/12: tambien PEGADO al codigo, "1️⃣1727" / "2️⃣1329" de Julio: se leia "11727", un codigo de 5. Pegado solo si lo que sigue es un
// digito normal y no otro emoji de numero: "1️⃣5️⃣0️⃣$" sigue siendo 150$.)
const limpio = textoCrudo.normalize('NFKC').replace(/(^|\n)[ \t]*([12])️?⃣[ \t]*(?=\d(?!️?⃣))/g, '$1C$2: ')
  .replace(/([0-9])️?⃣/g, '$1').replace(/[\u{1F4B0}\u{1F4B2}\u{1F4B5}]️?/gu, () => '$').replace(/[​-‏‪-‮]/g, '')
  // (21/12, Mario E: "@<numero> ... que precio me ofrece") en el grupo de un cliente, una @mencion NO es una cuenta: es a quien le habla
  .replace(/(^|\s)@\d{8,}(?=\s|$)/g, (m, p) => grupo.tipo === 'cliente' ? p : m).trim();
const minus = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const digitos = x => String(x || '').replace(/\D/g, '');
const mismoNumero = (a, b) => { const x = digitos(a), y = digitos(b); return !!x && !!y && x.slice(-9) === y.slice(-9); };

// ---------- pista del GRUPO DE DESTINO ----------
// En los grupos de destino el banco o el pais lo dice el propio grupo: en PICHINCHA se publica
// "Tlf 0999... Codigo 1234 Monto 20" sin repetir "Pichincha"; en VENEZUELA o BANESCO la cuenta es de
// Venezuela. Eso NO es asumir: el grupo existe para eso. En los grupos de clientes no hay pista.
const PISTA = (function(){
  const r = { bancoEC: '', pais: null };
  if (!grupo || grupo.tipo !== 'destino') return r;
  const g = minus(grupo.nombre);
  const m = g.match(/\b(pichincha|guayaquil|produbanco|pacifico|jep)\b/);
  if (m) r.bancoEC = m[1];
  // Los grupos nuevos de cada banco se llaman exactamente como el banco (BOLIVARIANO, SOLIDARIO...): solo si el nombre es ese.
  else if (/^(bolivariano|solidario|austro|internacional)$/.test(g.trim())) r.bancoEC = g.trim();
  if (/venezuela|banesco|bolivares/.test(g)) r.pais = 'Venezuela';
  else if (/\bzelle\b/.test(g)) r.pais = 'Zelle';
  else if (/\bbinance\b/.test(g)) r.pais = 'USDT';
  else {
    const PAISES_GRUPO = [['Argentina', 'argentina'], ['Brasil', 'brasil'], ['Chile', 'chile'], ['Perú', 'peru'], ['Colombia', 'colombia'], ['Ecuador', 'ecuador'],
                          ['Panamá', 'panama'], ['Paraguay', 'paraguay'], ['Cuba', 'cuba'], ['México', 'mexico']];
    const p = PAISES_GRUPO.find(([n, k]) => new RegExp('\\b' + k + '\\b').test(g));
    if (p) r.pais = p[0];
  }
  return r;
})();

// ---------- quien escribio ----------
// A veces WhatsApp manda al autor SOLO con su "LID" (un numero interno "...@lid"), sin su telefono (01/12: en el grupo de Pepe Prueba,
// José o su operadora salen asi, con el nombre "."). Por eso cliente_whatsapp / operador_extra_whatsapp / operadora_whatsapp de
// grupos_mayor pueden traer VARIOS numeros separados por coma, y tambien ese LID (los numeros van en sql/privado, nunca aqui).
function quienEscribio(){
  if (llave.fromMe === true) return { rol: 'kelvin', numero: '' };       // Kelvin (el bot no escribe en la Fase 1)
  const ids = [llave.participantAlt, llave.participant, llave.remoteJidAlt].map(x => String(x || ''));
  const numero = digitos(ids.find(x => /@s\.whatsapp\.net$/.test(x)) || '');
  const lid = digitos(ids.find(x => /@lid$/.test(x)) || '');
  const es = campo => String(campo || '').split(/[,;\s]+/).filter(Boolean).some(n => (numero && mismoNumero(numero, n)) || (lid && mismoNumero(lid, n)));
  let rol = 'otro';
  if (es(grupo.operadora_whatsapp)) rol = 'operadora';
  else if (es(grupo.cliente_whatsapp)) rol = 'cliente';
  else if (es(grupo.operador_extra_whatsapp)) rol = 'operador_extra';
  return { rol, numero };
}
const autor = quienEscribio();

// ---------- UN MENSAJE BORRADO (08/12) ----------
// Caso real: Tomas borro un pedido de Binance 500 y igual se le conto en el saldo. El bot principal manda aqui el aviso de
// borrado de Evolution ({ key, borrado: true }). Se anota como una fila aparte (BORRADO-<id>); "Decidir Publicacion" busca que
// era lo borrado y, si era un pedido o un RST del cliente, le pregunta si lo anulamos.
if (ev.borrado){
  const nombreG = String(grupo.nombre || '');
  return [{ json: { mensaje_id: 'BORRADO-' + String(llave.id), fecha_mensaje: new Date().toISOString(), grupo_jid: String(grupo.grupo_jid || llave.remoteJid || ''),
    cliente_nombre: nombreG.replace(/[^\p{L}\p{N} .'-]/gu, ' ').replace(/\b(pedidos?|jk|kelvin)\b/gi, ' ').replace(/[-/]+/g, ' ').replace(/\s+/g, ' ').trim() || nombreG,
    autor_rol: autor.rol, autor_numero: autor.numero || null, tipo: 'otro', pais: null, banco: null, monto_usd: null, monto_local: null, moneda: null,
    datos: { borrado_id: String(llave.id) }, texto: '', estado: 'visto' } }];
}

// ---------- numeros y montos ----------
// Formato latino: 1.026,76 | 300.00 | 112.955 (tres decimales = miles) | 7
function aNumero(s){
  s = String(s || '').replace(/[^0-9.,]/g, '').replace(/[.,]+$/, '');
  if (!s) return null;
  const ult = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  let v;
  if (ult === -1) v = parseFloat(s);
  else {
    const dec = s.slice(ult + 1);
    v = (dec.length === 3) ? parseFloat(s.replace(/[.,]/g, '')) : parseFloat(s.slice(0, ult).replace(/[.,]/g, '') + '.' + dec);
  }
  return isNaN(v) ? null : v;
}
// (EUR, 28/11: "€500", "200€", "200 euros": el monto de un pedido a EURO es en euros)
const RX_MONEDA = '(?:bs\\.?s?|bsd|bolivares|cop|clp|brl|pen|ars|mxn|reales|reais|soles|euros?|eur|€|pesos(?:\\s+(?:chilenos|colombianos|argentinos|mexicanos))?)';
function monedaDe(t){
  t = String(t || '');
  if (/chilen|clp/.test(t)) return 'CLP';
  if (/colomb|cop/.test(t)) return 'COP';
  if (/argent|ars/.test(t)) return 'ARS';
  if (/mexic|mxn/.test(t)) return 'MXN';
  if (/^bs|bolivar/.test(t)) return 'VES';
  if (/brl|reales|reais/.test(t)) return 'BRL';
  if (/eur|€/.test(t)) return 'EUR';
  if (/pen|soles/.test(t)) return 'PEN';
  return '';
}
// Cada monto se reconoce por su MARCA: "$100", "100$", "100 usd" son dolares; "Bs 350.000", "182.000 cop"
// son moneda local. Los numeros sin marca (telefonos, cedulas, claves, fechas) no se toman por monto.
// "100 $ 102,900bs": el $ es del 100. "bs 112.955 $100": ese $ es del 100 que sigue, no del 112.955.
function extraerMontos(b){
  // "Monto:200" pegado (Amelia, 04/12): los ":" pegados al numero lo hacian parecer una hora. Se separa: "monto: 200".
  b = String(b || '').replace(/\b(monto|valor|cantidad|total)\s*:\s*(?=[\d$])/g, '$1: ');
  const toks = [];
  const rx = /\d[\d.,]*\d|\d/g; let m;
  while ((m = rx.exec(b))){
    const ini = m.index, fin = ini + m[0].length;
    const antes = b.slice(Math.max(0, ini - 14), ini), despues = b.slice(fin, fin + 18);
    const t = { texto: m[0], ini, fin, valor: aNumero(m[0]), marca: '', moneda: '', ruido: false };
    const pAntes = b.charAt(ini - 1), pDespues = b.charAt(fin);
    if (/[a-z]/.test(pAntes) || /[\/:%@]/.test(pAntes) || /[\/:%@]/.test(pDespues)) t.ruido = true;   // wallet, fecha, hora, porcentaje, correo
    const identificador = /^\d+$/.test(m[0]) && m[0].length >= 7;                                        // telefono, cedula, cuenta
    if (identificador) t.ruido = true;
    // (la moneda de ANTES no salta de renglon: "270,000 pesos" y abajo "81.52 $" -> el 81.52 es en $, no en pesos; José, 04/12)
    const lb = antes.match(new RegExp('(?:^|[^a-z])(' + RX_MONEDA + ')[ \\t]*[:.]?[ \\t]*$'));
    // La moneda DESPUES del numero nunca salta de linea ("$ 100\nBs 102185" -> el Bs es del 102185, no del 100; Andres Prueba, 30/11),
    // y si a esa moneda le sigue otro numero ("$ 100 Bs 102185"), pertenece al numero que sigue, no al anterior.
    const la = despues.match(new RegExp('^[ \\t.]*(' + RX_MONEDA + ')(?![a-z])(?![ \\t.:]*\\d)'));
    if (/[a-z]/.test(pDespues) && !la) t.ruido = true;                                                   // 1er, 2do, 98a...
    // "CI 22222222 bs 112.955": el "bs" es del monto que sigue, no de la cedula: un identificador nunca es monto.
    if (!identificador && (!t.ruido || lb || la)){
      if (lb){ t.marca = 'local'; t.moneda = monedaDe(lb[1]); t.ruido = false; }
      else if (la){ t.marca = 'local'; t.moneda = monedaDe(la[1]); t.ruido = false; }
    }
    toks.push(t);
  }
  for (let i = 0; i < toks.length; i++){
    const t = toks[i]; if (t.ruido || t.marca) continue;
    const antes = b.slice(Math.max(0, t.ini - 4), t.ini), despues = b.slice(t.fin, t.fin + 14);
    // El "$" nunca salta de linea: "monto 500$" + (otra linea) "1 2403" -> el $ es del 500, no del 1 (25/11).
    if (/\$[ \t]*$/.test(antes) && !(toks[i - 1] && toks[i - 1].tomoSigno)) { t.marca = 'usd'; continue; }
    // (23/12) "500.dolares", "500, usd": un punto, una coma o un guion entre el numero y los dolares no cambia nada.
    if (/^\s*(usdt|usd|dolares|dls|\$)/.test(despues) || /^[ \t]*[.,\-]{1,2}[ \t]*(?:(?:usdt|usd|dolares|dls)\b|\$(?![ \t]*\d))/.test(despues)){
      const sig = toks[i + 1];
      const entreDos = /^\s*\$/.test(despues) && sig && !sig.ruido && sig.marca !== 'local' && /^\s*\$[ \t]*$/.test(b.slice(t.fin, sig.ini));
      // (23/12) Un "$" ENTRE dos numeros es del que lo tiene pegado: "500$ 2489" son 500$ y el codigo 2489 (antes se publicaba el
      // codigo como monto); "2489 $500" son 500$. Con espacio a los dos lados ("500 $ 2489") es del primero, salvo que el primero sea
      // un numero de 4 cifras o mas y el otro sea menor ("2489 $ 500"). Un numero de 10.000 o mas es moneda local ("350.000$ 100").
      const mayorQueSigue = entreDos && t.valor > sig.valor;
      const pegaConElQueSigue = entreDos && ((mayorQueSigue && t.valor >= 10000)
        || (despues.charAt(0) !== '$' && (b.charAt(sig.ini - 1) === '$' || /^\s*\n/.test(despues) || (mayorQueSigue && t.texto.length >= 4))));
      if (entreDos && !pegaConElQueSigue) t.tomoSigno = true;
      if (!pegaConElQueSigue) t.marca = 'usd';
    }
  }
  const usd = toks.find(t => t.marca === 'usd'), local = toks.find(t => t.marca === 'local');
  const r = { usd: usd ? usd.valor : null, local: local ? local.valor : null, moneda: local ? local.moneda : '', tasa: null, sinMoneda: null };
  // "Tasa: 3.35 56.95": la tasa y, a continuacion, lo que recibe en moneda local (sin marca).
  const mt = b.match(/tasa\s*:?\s*(\d[\d.,]*\d|\d)/);
  if (mt){
    r.tasa = aNumero(mt[1]);
    if (r.local === null){
      const desdeAqui = mt.index + mt[0].length;
      const t = toks.find(x => x.ini >= desdeAqui && !x.ruido && !x.marca);
      if (t) r.local = t.valor;
    }
  }
  // "Monto: 665" sin simbolo: se guarda aparte (en dolares solo si el contexto lo dice).
  // (10/12, plantilla de Ana Prueba: "1. Envío monto: " vacio y abajo "2. FOTO CEDULA": ese 2 es el numero del renglon, no el monto)
  const mm = b.match(/mo[nm]to\s*(?:en\s*)?:?\s*\$?\s*(\d[\d.,]*\d|\d)(?![.)]\s)/);
  if (mm){
    const t = toks.find(x => x.ini >= mm.index && x.ini <= mm.index + mm[0].length);
    if (t && !t.ruido && !t.marca) r.sinMoneda = t.valor;
  }
  return r;
}

// ---------- datos sueltos ----------
// Numeros de 8 o mas digitos (cuentas, cedulas, telefonos): pegados, con guiones o puntos entre grupos
// ("0191-0000-00-0000012345", "24.000.000"), o en bloques de 4 separados por espacio ("0102 0518 2300 0007 2054").
// Los espacios sueltos NO se juntan: "9650 098 000 0456" son una clave y un telefono.
function numerosLargos(b){
  const out = [];
  // Una cuenta de Venezuela sola en su renglon con espacios o guiones donde caigan ("0102 05182300 0007 2054", protocolo de
  // pedidos 27/11): si el renglon es solo numeros y al quitar los separadores quedan 20 digitos que empiezan por 01, es UNA cuenta.
  const entero = String(b).toLowerCase();
  b = String(b).split('\n').map(l => {
    const t = l.trim(), d = l.replace(/[\s.\-]/g, '');
    if (/^[\d\s.\-]+$/.test(t) && /^01\d{18}$/.test(d)) return d;
    // Una cuenta de 10 a 13 digitos SOLA en su renglon, en bloques de 3 o 4 con espacios ("744 5011 8731", Bancolombia de Olga,
    // 01/12): es UN numero. (Hasta 13: "9650 098 000 0456" son 14 = una clave y un telefono, y esos no se juntan.)
    if (/^\d{3,4}(?: \d{3,4}){1,3}$/.test(t) && d.length >= 10 && d.length <= 13) return d;
    // Con pedazos de 2 ("123 4567 89 01", Bancolombia de Clara, 18/12; Kelvin: "sí", 21/12): solo si el mensaje habla de una CUENTA y
    // no de un retiro, y si no es un telefono. Asi "1234 5678 50" (los 2 codigos de un Guayaquil y su monto) nunca se junta.
    if (/^\d{2,4}(?: \d{2,4}){2,5}$/.test(t) && d.length >= 10 && d.length <= 13 && !/^(?:0?9\d{8}$|04(?:12|14|16|22|24|26)|593|58)/.test(d)
        && (esBancolombia(entero) || /\b(?:cuenta|cta|ahorros?|corriente|davivienda)\b/.test(entero)) && !/\b(?:c[oó]d[a-z]*|clave|retir[a-z]*|rst|rct)\b/.test(entero)) return d;
    return l;
  }).join('\n');
  for (const m of b.matchAll(/(?<![\d.,])(\d{4}(?: \d{4}){3,})(?!\d)/g)) out.push(m[1].replace(/ /g, ''));
  // Celulares de Colombia (Nequi/Daviplata) con +57 o espacios ("+57 321 3813056", "321 381 3056") -> 10 digitos 3xxxxxxxxx (01/12)
  for (const m of b.matchAll(/(?<![\d.,])(?:\+?57[ \-]?)?(3\d{2})[ \-]?(\d{3})[ \-]?(\d{4})(?!\d)/g)) out.push(m[1] + m[2] + m[3]);
  const resto = b.replace(/\d{4}(?: \d{4}){3,}/g, ' ');
  for (const m of resto.matchAll(/\d+(?:[-.]\d+)*/g)){ const d = m[0].replace(/[-.]/g, ''); if (d.length >= 8) out.push(d); }
  return [...new Set(out)];
}
// Telefonos de Ecuador (0990000123, 098 000 0456, +593 98 000 0789) y de Venezuela (04240000111, 0424-0000111).
function telefonosDe(b){
  const out = [];
  // (16/12, caso Jaime) El 0 SEPARADO con un espacio o guion ("0 98 000 1592", "0 980001592") tambien es del telefono:
  // antes se leia solo "98 000 1592" y el retiro se publicaba sin el 0.
  const sinSep = s => String(s).replace(/[ -]/g, '');
  for (const m of b.matchAll(/(?<![\d.,])(\+?593[ -]?)?((?:0[ -]?)?9\d{8})(?!\d)/g)) out.push((m[1] ? '593' : '') + sinSep(m[2]));
  for (const m of b.matchAll(/(?<![\d.,])(\+?593[ -]?)?((?:0[ -]?)?9\d)[ -](\d{3})[ -](\d{3,4})(?!\d)/g)) out.push((m[1] ? '593' : '') + sinSep(m[2]) + m[3] + m[4]);
  for (const m of b.matchAll(/(?<![\d.,])(04(?:12|14|16|24|26))[ -]?(\d{7})(?!\d)/g)) out.push(m[1] + m[2]);
  // y "0414 123 4567", "+58 416-123-45-67" (los de RX_TEL_VE, 01/12: si no, con espacios parecian un numero de cuenta)
  for (const m of b.matchAll(RX_TEL_VE)) out.push('0' + m[1] + m[2] + m[3] + m[4]);
  // "099 1234567" (3 + 7): asi lo escriben varios clientes y no se leia (revision del 27/11: "falta el teléfono" sin faltar).
  for (const m of b.matchAll(/(?<![\d.,])(\+?593[ -]?)?((?:0[ -]?)?9\d)[ -](\d{7})(?!\d)/g)) out.push((m[1] ? '593' : '') + sinSep(m[2]) + m[3]);
  return [...new Set(out)];
}
// ¿Es una CEDULA de Ecuador? (28/11, 30/11) 10 digitos, provincia 01-24 o 30, 3er digito menor que 6 (o 6 en Guayas 096...,
// cedulas nuevas/extranjeros) y el digito verificador (modulo 10). Sirve para reconocer la cedula cuando viene SIN etiqueta.
function cedulaValida(n){
  const s = String(n || '');
  if (!/^\d{10}$/.test(s)) return false;
  const prov = Number(s.slice(0, 2)), d3 = Number(s[2]);
  if (!((prov >= 1 && prov <= 24) || prov === 30)) return false;
  if (!(d3 < 6 || (prov === 9 && d3 === 6))) return false;
  let suma = 0;
  for (let i = 0; i < 9; i++){ let v = Number(s[i]) * (i % 2 === 0 ? 2 : 1); if (v > 9) v -= 9; suma += v; }
  return (10 - (suma % 10)) % 10 === Number(s[9]);
}
function codigosDe(b){
  // "COD 1: 1234 / COD 2: 5678", "Código 2: 5678", "cod1: 1234", "clave 2 5678": el 1 / 2 es el NUMERO del codigo, no el codigo.
  // Antes el "1" quedaba pegado a "cod" y no se leia ninguno de los dos (Guayaquil del 12/12: el equipo lo paso tal cual y el bot
  // habria pedido un codigo). Solo si despues viene un codigo de 4 a 8 digitos ("cod 1234" sigue siendo el codigo 1234).
  const t = b.replace(/\b(?:c[oó]d[a-z]*|clave)\s*(?:n[°º.]?|#)?\s*[12]\s*(?:[:.\-=)]+\s*|\s+)(?=\d{4,8}(?!\d))/g, 'codigo ')
    .replace(/\bc\.?\s?([12])\s*[:.\-=]*\s*/g, 'codigo ').replace(/\b([12])\s?(?:er|ro|do|ero|da)\b/g, 'codigo ');
  const out = [];
  // Hasta 8 digitos: el codigo de Bolivariano puede tener 6 u 8 (protocolo, seccion 9).
  // "cod" lleva [a-z]* para aguantar como lo escriba cada quien: cod, cod., codi, codig, codigo, codigos.
  // Antes solo valia "cod" o "codigo" exactos y "primer codi: 1648" se perdia entero (Antonio, 26/11):
  // de un Guayaquil con sus dos codigos solo se leia el segundo y el bot avisaba que faltaba uno.
  // Solo letras, no \w: con \w* un "cod1648" pegado se comeria los digitos del propio codigo.
  // [:.\-=]* aguanta signos repetidos como "Código::  8401." (12/12).
  for (const m of t.matchAll(/(?:clave|c[oó]d[a-z]*|primero|segundo|luego|despues)\s*[:.\-=]*\s*(\d{3,8})(?!\d)/g)) out.push(m[1]);
  return out;
}
// Un RST a veces trae su codigo sin etiqueta ("Banco Pichincha 7396 Tlf ... Monto 500"): se toma el
// numero suelto de 4 a 6 digitos que no es un monto, un telefono ni una hora.
function codigosSueltosDe(b, tels){
  const t = b, out = [];
  // (21/12, Berta: "500 Pichincha.  5478.  0990000004.  1710034065") un punto o una coma que CIERRA el dato (despues viene otro numero
  // o el final del renglon) no es parte del numero (en una frase, "es 919180, recuerda", sigue sin contar): antes el codigo se perdia, el RST se leia como un pedido a Ecuador y no entraba al corte.
  // (23/12) "500$2489" todo pegado: el "$" ya es del 500, el 2489 es el codigo.
  for (const m of t.matchAll(/(?<![\d.,:]|(?<!\d)\$)(\d{4,6})(?!\d|:|[.,](?!\s+\d|\s*(?:\n|$)))/g)){
    const despues = t.slice(m.index + m[0].length, m.index + m[0].length + 14);
    // (23/12) en "2489 $500" y "2489 $ 500" el "$" es del 500: el 2489 si es el codigo.
    const otro = despues.match(/^\s+\$([ \t]*)(\d[\d.,]*\d|\d)/);
    const signoDelOtro = otro && (!otro[1] || aNumero(otro[2]) < Number(m[1]));
    if ((/^\s*(\$|usd|bs)/.test(despues) && !signoDelOtro) || tels.some(x => x.includes(m[1]))) continue;
    out.push(m[1]);
  }
  return out;
}
function cedulasDe(b){
  const out = [];
  for (const m of b.matchAll(/(?:\bc\.?\s?[il1]\.?|\bc\.?\s?c\.?|cedula|\bdni\b|\brut\b|\brif\b|\b[ve]-|carnet(?: de extranjeria)?|\bcuit\b|\bcuil\b)\s*[:.]?\s*(\d[\d.\-]{5,12}\d)/g)) out.push(digitos(m[1]));
  // Chile: el RUT con o sin "RUT" ("27.000.000-8", "24.000.000-K"); Argentina: CUIT / CUIL ("27-00000000-4"). Son documentos, no
  // cuentas (28/11). Se guarda solo el numero (sin la K).
  for (const m of b.matchAll(RX_RUT)) out.push(digitos(m[0].replace(/-[\dk]$/, '')), digitos(m[0]));
  for (const m of b.matchAll(RX_CUIT)) out.push(digitos(m[0]));
  return [...new Set(out)];
}
// RUT de Chile ("12.345.678-9" / "24.000.000-K") y CUIT/CUIL de Argentina ("27-12345678-4"). En minusculas (la K es k).
const RX_RUT = /(?<![\d.\-])\d{1,2}\.?\d{3}\.?\d{3}-[\dk](?![\dk])/g;
const RX_CUIT = /(?<![\d-])(?:20|23|24|27|30|33|34)-\d{8}-\d(?![\d-])/g;
// IBAN de Europa ("ES48 2100 0188 4101 0189 8153"): es UNA cuenta de Europa, no varios numeros (y no es de Venezuela aunque
// traiga 20 digitos que empiezan por 01). En minusculas.
const RX_IBAN = /\b[a-z]{2}\d{2}(?:[ ]?\d{4}){4,7}(?:[ ]?\d{1,3})?\b/g;
const correosDe = b => (b.match(/[^\s@*]+@[^\s@*]+\.[a-z]{2,}/g) || []);
const billeteraDe = b => (b.match(/\b(?:t[1-9a-hj-np-za-km-z]{33}|0x[a-f0-9]{40})\b/i) || [''])[0] || ((b.match(/\b[a-z0-9]{26,60}\b/i) || [''])[0]);

// ---------- bancos ----------
const BANCOS_EC = { pichincha: 'Pichincha', guayaquil: 'Guayaquil', produbanco: 'Produbanco', pacifico: 'Pacífico', jep: 'JEP',
                    bolivariano: 'Bolivariano', solidario: 'Solidario', austro: 'Austro', internacional: 'Internacional', machala: 'Machala', loja: 'Banco de Loja' };
const bancoEcuadorDe = b => { const m = b.match(/\b(pichincha|guayaquil|produbanco|pacifico|jep|bolivariano|solidario|austro|internacional|machala)\b/);
  // "Banco de Loja" (Yola, 16/12): solo con "banco" delante, porque Loja tambien es una ciudad.
  return m ? m[1] : /\bbanco (?:de )?loja\b/.test(b) ? 'loja' : ''; };
// ---------- el banco escrito con UNA letra de menos, de mas o cambiada (26/11) ----------
// "produbaco", "pichinca", "guayaqil": el cliente se come una letra (en los nombres largos, de 9 letras o mas, hasta dos).
// Mario E mando "*produbaco*" con todo lo demas bien y el RST se perdio entero. Ahora se reconoce el banco, PERO el
// retiro queda marcado (banco_dudoso) y la Fase 2 le pregunta al cliente "¿Su retiro es de Produbanco?" antes de
// publicarlo. Si la palabra se parece a DOS bancos, no se adivina. Solo sirve para los RST/RCT (no para las cuentas).
// JEP no entra (3 letras: cualquier palabra se le parece).
const BANCOS_PARECIDOS = ['pichincha', 'guayaquil', 'produbanco', 'pacifico', 'bolivariano', 'solidario', 'austro', 'internacional', 'machala'];
const NO_ES_BANCO = ['bolivariana', 'solitario', 'internacionales', 'pacifica'];   // palabras de verdad que se parecen a un banco
function distancia(a, c){
  // Letras de mas, de menos, cambiadas o volteadas ("pichicnha"): cuantos arreglos hacen falta para pasar de a a c.
  const d = [];
  for (let i = 0; i <= a.length; i++) d.push([i]);
  for (let j = 1; j <= c.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= c.length; j++){
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === c[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === c[j - 2] && a[i - 2] === c[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][c.length];
}
// "Bancalombia", "bancolonbia"... = Bancolombia (Yadira, 18/12): hasta dos letras mal. Con las cuentas no se le pregunta nada al cliente.
function esBancolombia(b){ return (String(b).match(/\bban[a-z]{5,10}\b/g) || []).some(w => distancia(w, 'bancolombia') <= 2); }
function bancosParecidos(b){
  const out = new Map();
  for (const w of (b.match(/[a-z]{5,}/g) || [])){
    if (BANCOS_PARECIDOS.indexOf(w) !== -1 || NO_ES_BANCO.indexOf(w) !== -1) continue;
    for (const k of BANCOS_PARECIDOS){
      if (out.has(k) || Math.abs(w.length - k.length) > 2) continue;
      if (distancia(w, k) <= (k.length >= 9 ? 2 : 1)) out.set(k, w);
    }
  }
  return [...out].map(([banco, escrito]) => ({ banco, escrito }));
}
const BANCOS_VE = { '0102': 'Venezuela', '0104': 'Venezolano de Crédito', '0105': 'Mercantil', '0108': 'Provincial', '0114': 'Bancaribe', '0115': 'Exterior',
  '0128': 'Caroní', '0134': 'Banesco', '0137': 'Sofitasa', '0138': 'Plaza', '0151': 'BFC', '0156': '100% Banco', '0157': 'Del Sur', '0163': 'Tesoro',
  '0166': 'Agrícola', '0168': 'Bancrecer', '0169': 'Mi Banco', '0171': 'Activo', '0172': 'Bancamiga', '0174': 'Banplus', '0175': 'Bicentenario',
  '0177': 'Banfanb', '0191': 'BNC' };
const NOMBRES_BANCO = [['banesco', 'Banesco'], ['mercantil', 'Mercantil'], ['provincial', 'Provincial'], ['bicentenario', 'Bicentenario'],
  ['bancamiga', 'Bancamiga'], ['\\bbnc\\b', 'BNC'], ['bancaribe', 'Bancaribe'], ['banco de venezuela|banco venezuela|\\bbdv\\b', 'Venezuela'],
  ['bancolombia', 'Bancolombia'], ['nequi', 'Nequi'], ['daviplata', 'Daviplata'], ['davivienda', 'Davivienda'], ['\\bbcp\\b', 'BCP'],
  ['interbank', 'Interbank'], ['scotiabank', 'Scotiabank'], ['banco estado|bancoestado', 'BancoEstado'], ['\\byape\\b', 'Yape'], ['\\bplin\\b', 'Plin'],
  ['mercado pago', 'Mercado Pago'], ['\\bpix\\b', 'Pix']];
function bancoDe(b, cuentaVE){
  if (cuentaVE && BANCOS_VE[cuentaVE.slice(0, 4)]) return BANCOS_VE[cuentaVE.slice(0, 4)];
  for (const [rx, nombre] of NOMBRES_BANCO) if (new RegExp(rx).test(b)) return nombre;
  if (esBancolombia(b)) return 'Bancolombia';
  const ec = bancoEcuadorDe(b);
  return ec ? BANCOS_EC[ec] : '';
}
// A que grupo de operaciones iria (solo informativo en la Fase 1; la Fase 2 publica de verdad).
const GRUPO_RST = { pichincha: 'PICHINCHA', guayaquil: 'GUAYAQUIL', produbanco: 'PRODUBANCO', pacifico: 'PACIFICO', jep: 'COOP JEP', bolivariano: 'COOP JEP', solidario: 'COOP JEP' };

// ---------- pais: NUNCA se asume ----------
const PAISES_EXPLICITOS = [['Venezuela', /\bvenezuela\b|🇻🇪/], ['Colombia', /\bcolombia\b|🇨🇴/], ['Brasil', /\bbrasil\b|\bbrazil\b|🇧🇷/], ['Perú', /\bperu\b|🇵🇪/],
  ['Chile', /\bchile\b|🇨🇱/], ['Argentina', /\bargentina\b|🇦🇷/], ['México', /\bmexico\b|🇲🇽/], ['Ecuador', /\becuador\b|🇪🇨/], ['Panamá', /\bpanama\b|🇵🇦/],
  ['Cuba', /\bcuba\b|🇨🇺/], ['Uruguay', /\buruguay\b|🇺🇾/], ['Paraguay', /\bparaguay\b|🇵🇾/], ['Bolivia', /\bbolivia\b|🇧🇴/], ['Costa Rica', /\bcosta rica\b|🇨🇷/],
  ['Nicaragua', /\bnicaragua\b|🇳🇮/], ['Honduras', /\bhonduras\b|🇭🇳/], ['Guatemala', /\bguatemala\b|🇬🇹/], ['República Dominicana', /\bdominicana\b|🇩🇴/],
  ['España', /\bespana\b|🇪🇸/]];
// SEÑALES DEBILES (Kelvin, 28/11: "confirmar el pais SOLO cuando hay duda"): un banco o un documento que existe en VARIOS paises.
// Solas no deciden de verdad: se toma el pais mas probable (el 1ro de la lista) y la vista previa dice que hay que preguntarle al
// cliente "¿Ese envío es para X?". Si hay dos que coinciden en un solo pais (Scotiabank + DNI = Perú), ese es, sin preguntar.
// Lo que es UNICO de un pais (cuenta de 20 digitos, Nequi, Yape, Pix, CBU, CLABE, billetera, IBAN, el nombre del pais) no pregunta.
const SENALES_DEBILES = [
  [/scotiabank/, 'Scotiabank', ['Perú', 'Chile', 'México', 'Colombia']],
  [/santander/, 'Santander', ['Chile', 'México', 'Argentina', 'Colombia', 'España', 'Brasil']],
  [/\bbbva\b/, 'BBVA', ['Perú', 'Colombia', 'México', 'Argentina', 'España']],
  [/\bitau\b/, 'Itaú', ['Chile', 'Brasil', 'Argentina', 'Paraguay', 'Colombia']],
  [/falabella/, 'Falabella', ['Chile', 'Perú', 'Colombia']],
  [/\bdni\b/, 'DNI', ['Perú', 'Argentina', 'España']],
  [/mercado ?pago/, 'Mercado Pago', ['Argentina', 'México', 'Brasil', 'Chile', 'Colombia', 'Perú']],
  [/\bhsbc\b/, 'HSBC', ['México', 'Argentina']]
];
function paisDe(b, ctx){
  const explicitos = PAISES_EXPLICITOS.filter(([n, rx]) => rx.test(b)).map(([n]) => n);
  const senales = [];
  if (ctx.cuentaVE || ctx.pagoMovil || ctx.cuentaVEmala || /banesco|bicentenario|bancamiga|\bbnc\b|banco de venezuela|\bbdv\b|provincial/.test(b)) senales.push('Venezuela');
  // (04/12: "neki", "nequii", "nequy"... la gente escribe mal; y un celular de Colombia con +57: "+57 318 ...")
  if (/nequi|\bne(?:k|qu?)i+\b|\bnequy\b|daviplata|bancolombia|davivienda|\bcop\b|pesos colombianos|\+\s?57[ \-]?3\d{2}/.test(b) || esBancolombia(b)) senales.push('Colombia');
  // "CC" (cedula de ciudadania, el documento de Colombia) + el monto en "pesos" = Colombia (Olga, 01/12: "CC ... / PESOS: 79.290,62")
  else if (/(?:^|\n|\s)c\.?\s?c\.?\s*[:.]?\s*\d/.test(b) && /\bpesos\b/.test(b)) senales.push('Colombia');
  if (/\bpix\b|\bbrl\b|reais|\bcpf\b/.test(b)) senales.push('Brasil');
  // (Scotiabank, DNI, Falabella y Mercado Pago estan en varios paises: son SENALES_DEBILES, 28/11)
  if (/\byape\b|\bplin\b|\bbcp\b|interbank|\bcci\b|\bsoles\b/.test(b)) senales.push('Perú');
  // (28/11, protocolo de pedidos secciones 5 y 6: el RUT con K, CuentaRUT, Mach-BCI...; el CBU/CVU de 22 digitos, el CUIT y los bancos)
  if (/\brut\b|banco estado|bancoestado|cuenta vista|cuentarut|\bmach\b|\bbci\b|banco de chile|\bclp\b|pesos chilenos/.test(b) || (b.match(RX_RUT) || []).length) senales.push('Chile');
  if (/\bcbu\b|\bcvu\b|\balias\b|\bcuit\b|\bcuil\b|brubank|\bprex\b|\buala\b|galicia|banco nacion\b|\bbna\b|pesos argentinos/.test(b) || (b.match(RX_CUIT) || []).length
      || ctx.largos.some(n => n.length === 22)) senales.push('Argentina');
  if (/\bclabe\b|\bspei\b|pesos mexicanos/.test(b) || ctx.largos.some(n => n.length === 18)) senales.push('México');
  if (ctx.bancoEC && ctx.largos.some(n => n.length >= 8 && n.length <= 12) && !senales.length) senales.push('Ecuador');
  // Cuenta de Ecuador con el monto en OTRA moneda ("Pichincha / cta ... / 160.000 COP"): es un RECIBO (el cliente abono en pesos y
  // se le paga en $ en Ecuador, Kelvin 28/11). La moneda no hace de pais: si lo unico que habla de otro pais es la moneda, es Ecuador.
  const RX_SOLO_MONEDA = /\bcop\b|pesos(?: colombianos| chilenos| argentinos| mexicanos)?|\bsoles\b|\bclp\b|\bars\b|\bbrl\b|reais|\bbs\.?s?\b|bolivares/g;
  if (!ctx.sinMoneda && ctx.bancoEC && ctx.largos.some(n => n.length >= 8 && n.length <= 12) && senales.length && !explicitos.some(x => x !== 'Ecuador')){
    const sin = paisDe(b.replace(RX_SOLO_MONEDA, ' '), Object.assign({}, ctx, { sinMoneda: true }));
    if (sin.pais === 'Ecuador' || (!sin.pais && !sin.candidatos.length)){ senales.length = 0; senales.push('Ecuador'); }
  }
  if (/\bzelle\b/.test(b)) senales.push('Zelle');
  // EURO (28/11): un IBAN de España ("ES82 1583 ...", "ES 4821...") o el monto en euros ("€500", "200€")
  // (el IBAN de España tiene "ES" + 22 digitos; con menos, "es" es la palabra: "Mi cuenta BCP es 191000...")
  if (/\biban\b|€|\bes ?\d{2}(?: ?\d){20}(?!\d)/.test(b)) senales.push('España');
  if (/trc20|erc20|bep20|binance|usdt|billetera|\bwallet\b/.test(b) || ctx.billetera || ctx.idBinance) senales.push('USDT');
  const todos = [...new Set(explicitos.concat(senales))];
  let pais = null, candidatos = [];
  if (explicitos.length === 1 && !(explicitos[0] === 'Venezuela' && senales.some(s => s !== 'Venezuela'))) pais = explicitos[0];
  else if (!explicitos.length && senales.length) { const u = [...new Set(senales)]; if (u.length === 1) pais = u[0]; else candidatos = u; }
  else if (todos.length > 1) candidatos = todos;
  else if (explicitos.length === 1) pais = explicitos[0];
  if (!pais && PISTA.pais && (!candidatos.length || candidatos.indexOf(PISTA.pais) !== -1)){ pais = PISTA.pais; candidatos = []; }
  // sin nada seguro: las señales debiles (un banco que esta en varios paises)
  let dudoso = null;
  if (!pais && !candidatos.length){
    const deb = SENALES_DEBILES.filter(([rx]) => rx.test(b));
    if (deb.length){
      let posibles = deb[0][2].slice();
      for (const d of deb.slice(1)){ const comun = posibles.filter(p => d[2].indexOf(p) !== -1); if (comun.length) posibles = comun; }
      pais = posibles[0];
      if (!(deb.length >= 2 && posibles.length === 1)) dudoso = { por: deb.map(d => d[1]), posibles };
    }
  }
  return { pais, candidatos, senales: todos, dudoso };
}
const GRUPO_PAIS = { 'Venezuela': 'VENEZUELA', 'Colombia': 'COLOMBIA', 'Brasil': 'BRASIL', 'Perú': 'PERÚ', 'Chile': 'CHILE', 'Argentina': 'ARGENTINA', 'México': 'MÉXICO',
  'Ecuador': 'ECUADOR', 'Panamá': 'PANAMÁ', 'Cuba': 'CUBA', 'Paraguay': 'PARAGUAY', 'Zelle': 'ZELLE', 'USDT': 'BINANCE', 'España': 'EURO',
  'Efectivo Venezuela': 'MONEY Venezuela' };

// ---------- EFECTIVO EN VENEZUELA: "MONEY Venezuela" (Kelvin, 28/11; fotos del grupo MONEY) ----------
// Dolares en efectivo que se entregan en una ciudad de Venezuela. No hay cuenta: hay QUIEN RECIBE (su telefono 04xx y su cedula),
// la CIUDAD y QUIEN ENVIA. Los requisitos que se le piden al cliente ("REQUISITOS ENTREGA DOLARES EN VENEZUELA"): 1) el monto,
// 2) la foto de la cedula, 3) el numero de quien recibe, 4) la ciudad, 5) quien envia. Llega como texto, o como el pie de la foto
// de la cedula ("Envío $ / Mérida - Venezuela / Recibe: ... / CI: ... / Contacto: 0414... / Monto de entrega: $100 / Envia ...").
// (con espacios, puntos o guiones, tambien el guion "‐" que pone el telefono al copiar: "+58 416‐1234567", caso real del 28/11)
const RX_TEL_VE = /(?<![\d.,])(?:\+?58[ \-‐-―]?)?0?(4(?:12|14|16|22|24|26))[ .\-‐-―]?(\d{3})[ .\-‐-―]?(\d{2})[ .\-‐-―]?(\d{2})(?!\d)/g;
// Estados y ciudades de Venezuela (sin acentos, en minusculas) -> como se escriben. "pto" = puerto.
const LUGARES_VE = [
  ['puerto la cruz', 'Puerto La Cruz'], ['puerto cabello', 'Puerto Cabello'], ['puerto ordaz', 'Puerto Ordaz'], ['punto fijo', 'Punto Fijo'],
  ['ciudad bolivar', 'Ciudad Bolívar'], ['ciudad ojeda', 'Ciudad Ojeda'], ['san cristobal', 'San Cristóbal'], ['san felipe', 'San Felipe'],
  ['san fernando', 'San Fernando'], ['san juan de los morros', 'San Juan de los Morros'], ['valle de la pascua', 'Valle de la Pascua'],
  ['los teques', 'Los Teques'], ['el vigia', 'El Vigía'], ['el tigre', 'El Tigre'], ['nueva esparta', 'Nueva Esparta'], ['la guaira', 'La Guaira'],
  ['delta amacuro', 'Delta Amacuro'], ['merida', 'Mérida'], ['valencia', 'Valencia'], ['caracas', 'Caracas'], ['maracaibo', 'Maracaibo'],
  ['maracay', 'Maracay'], ['barquisimeto', 'Barquisimeto'], ['guanare', 'Guanare'], ['acarigua', 'Acarigua'], ['araure', 'Araure'],
  ['coro', 'Coro'], ['valera', 'Valera'], ['barcelona', 'Barcelona'], ['lecheria', 'Lechería'], ['anaco', 'Anaco'], ['margarita', 'Margarita'],
  ['porlamar', 'Porlamar'], ['maturin', 'Maturín'], ['cumana', 'Cumaná'], ['barinas', 'Barinas'], ['guarenas', 'Guarenas'], ['guatire', 'Guatire'],
  ['cabimas', 'Cabimas'], ['carora', 'Carora'], ['calabozo', 'Calabozo'], ['tucupita', 'Tucupita'], ['ejido', 'Ejido'], ['tovar', 'Tovar'],
  ['carabobo', 'Carabobo'], ['portuguesa', 'Portuguesa'], ['lara', 'Lara'], ['falcon', 'Falcón'], ['trujillo', 'Trujillo'], ['zulia', 'Zulia'],
  ['anzoategui', 'Anzoátegui'], ['apure', 'Apure'], ['aragua', 'Aragua'], ['tachira', 'Táchira'], ['monagas', 'Monagas'], ['sucre', 'Sucre'],
  ['yaracuy', 'Yaracuy'], ['cojedes', 'Cojedes'], ['guarico', 'Guárico'], ['miranda', 'Miranda'], ['amazonas', 'Amazonas'], ['bolivar', 'Bolívar']
];
// La ciudad: la que dice "Ciudad: ..." (tal cual la escribio), o el primer estado/ciudad de Venezuela que aparezca (sin mirar los
// renglones del nombre de quien recibe o envia: "Recibe: Pedro Lara" no es el estado Lara).
function lugarVeDe(lineas){
  const norm = l => minus(l).replace(/\bpto\.?\s+/g, 'puerto ').replace(/\bcdad\.?\s+/g, 'ciudad ');
  for (const l of lineas){
    const m = norm(l).match(/^\s*(?:\d+[.)-]\s*)?(?:ciudad|estado|edo\.?|ubicacion|lugar|zona)\s*(?:de entrega)?\s*[:.]\s*(.+)$/);
    if (m && /[a-z]/.test(m[1])) return String(l).replace(/^\s*\d+[.)-]\s*/, '').replace(/^[^:.]*[:.]\s*/, '').replace(/[*_~]/g, '').replace(/[.,;\s]+$/, '').trim().slice(0, 40);
  }
  for (const l of lineas){
    const n = norm(l);
    if (/\b(recibe|envia|nombre|titular|beneficiario)\b/.test(n)) continue;
    const hit = LUGARES_VE.find(([k]) => new RegExp('(?:^|[^a-z])' + k + '(?![a-z])').test(n));
    if (hit) return hit[1];
  }
  return '';
}
// El valor de un renglon con etiqueta ("Recibe: Fulano", "Quien envia" + el nombre en el renglon de abajo, "5. Quien envia: ...").
function valorDe(lineas, rx){
  for (let i = 0; i < lineas.length; i++){
    const l = String(lineas[i]).normalize('NFC').replace(/[*_~]/g, '').replace(/^\s*\d+[.)-]\s*/, '');
    const m = minus(l).match(rx);
    if (!m) continue;
    let v = l.slice(l.length - m[1].length).trim();
    if (!v && i + 1 < lineas.length) v = String(lineas[i + 1]).replace(/[*_~]/g, '').replace(/^\s*nombre\s*[:.]?\s*/i, '').trim();
    v = v.replace(/^[:.\-\s]+/, '').replace(/^nombre\s*[:.]?\s*/i, '').trim();
    if (v && !/\d{5,}/.test(v)) return v.slice(0, 60);
  }
  return '';
}
function efectivoDe(bloque, b, x){
  // Con una cuenta, un correo, una billetera, un IBAN o un pago movil es una transferencia, no efectivo.
  if (x.cuentaVE || x.pagoMovil || x.ibans.length || correosDe(b).length || billeteraDe(b)) return null;
  const telsVE = [...new Set([...b.matchAll(RX_TEL_VE)].map(m => '0' + m[1] + m[2] + m[3] + m[4]))];
  // (10/12, Ana Prueba: "+1 86… solo WhatsApp" de quien recibe se tomaba como una CUENTA y el pedido no salia como efectivo. Un numero
  // con "+" delante, o en un renglon que dice WhatsApp / llamada / telefono, es un telefono de cualquier pais, no una cuenta.)
  const telsOtros = String(bloque).split('\n').flatMap(l => {
    const conMas = [...l.matchAll(/\+\s?(\d[\d \-().]{6,18}\d)/g)].map(m => m[1].replace(/\D/g, ''));
    const enLineaTel = /whats|wsp|llamada|telef|\btlf\b|\btel\b|\bcel/.test(minus(l)) ? [...l.matchAll(/\d[\d \-().]{6,18}\d/g)].map(m => m[0].replace(/\D/g, '')) : [];
    return conMas.concat(enLineaTel);
  });
  const esTelOtro = n => telsOtros.some(t => t === n || t.endsWith(n) || n.endsWith(t));
  const otros = x.largos.filter(n => n.length >= 10 && !telsVE.includes(n) && !telsVE.includes('0' + n) && !x.cedulas.includes(n) && !x.tels.includes(n) && !esTelOtro(n));
  if (otros.length) return null;
  const fuerte = /\befectivo\b|\bmoney\b|monto de entrega|requisitos (?:de )?entrega|dolares en venezuela|quien recibe|quien envia|(?:^|\n)\s*(?:\d+[.)-]\s*)?(?:recibe|envia)\b/.test(b);
  if (!fuerte && /pago ?movil|\bbanco\b|banesco|mercantil|provincial|\bbdv\b|\bbnc\b|bancaribe|\btesoro\b|bicentenario|venezolano de credito/.test(b)) return null;
  const lineas = String(bloque).split('\n').map(l => l.trim()).filter(Boolean);
  const ciudad = lugarVeDe(lineas);
  // el monto, sin mirar la cedula ("CI: 22.658.812") ni el telefono ni la numeracion de la plantilla ("1. Envío monto: 200 $")
  const sinDatos = b.replace(RX_TEL_VE, ' ').replace(/(?:\bc\.?\s?[il1]\.?|\bc\.?\s?c\.?|cedula|\bv-)\s*[:.]?\s*\d[\d.\-]{5,12}\d/g, ' ').replace(/(?:^|\n)\s*\d+[.)-]\s+/g, '\n');
  const mon = extraerMontos(sinDatos);
  const usd = mon.usd !== null ? mon.usd : mon.sinMoneda;
  if (!(telsVE.length || ciudad)) return null;
  if (!(fuerte || (telsVE.length && ciudad && usd !== null))) return null;
  const recibe = valorDe(lineas, /^(?:quien\s+)?recibe\b\s*[:.]?\s*(.*)$/) || valorDe(lineas, /^(?:nombre|beneficiario)\b\s*[:.]?\s*(.*)$/);
  const envia = valorDe(lineas, /^(?:quien\s+)?(?:envia|lo envia|remitente)\b\s*[:.]?\s*(.*)$/);
  const cedula = x.cedulas[0] || cedulasDe(b.replace(/[*_~]/g, ''))[0] || null;           // "CI: *22.658.812*" (en negrita)
  return { tipo: 'beneficiario', pais: 'Efectivo Venezuela', banco: null, monto_usd: usd, monto_local: null, moneda: 'USD',
           datos: { cuentas: [], cedulas: x.cedulas, telefonos: telsVE, correos: [], billetera: null, tasa: null, monto_sin_moneda: null,
                    destino_sugerido: 'MONEY Venezuela', candidatos: [], senales: ['Efectivo Venezuela'],
                    efectivo: { ciudad: ciudad || null, telefono: telsVE[0] || null, recibe: recibe || null, envia: envia || null, cedula } }, bloque };
}

// ---------- un registro (un bloque del mensaje) ----------
// (11/12: "Codig. 871984" de Yesica en BOLIVARES EFECTIVO no se leia como RST: solo valian "codigo" y "cod". Ahora tambien "codi"
// y "codig", como ya los acepta codigosDe. Con una cedula de Guayas (empieza por 09) no habia otra pista y el RST se perdio del corte.)
const RX_ES_RST = /(\brst\b|clave|codigo|\bcod(?:i|ig)?\b|\botp\b|primero|segundo|\bc\.?\s?[12]\s*[:.]|\b[12]\s?(?:er|do)\b)/;
// ---------- RCT: ¿QUE TARJETA se retira? (Kelvin, 10/12: "se necesita saber que tarjeta es la que se va a retirar") ----------
// El cliente pone el nombre de la persona (la tarjeta), casi siempre entre emojis:
//   "⚠️⚠️ PICHINCHA ⚠️⚠️ / 🙎🏽‍♂️ LUIS 🙎🏽‍♂️ / Retira con tarjeta / Monto 500$"  (Mario E, 10/12)  -> "LUIS"
// De cada renglon se quitan emojis, numeros, el banco y las palabras de siempre. Lo que queda es el nombre SOLO si iba en su
// propio renglon o pegado a un emoji (asi "Necesito retirar con tarjeta..." no da un nombre), y si hay UNO solo en el mensaje.
const NO_ES_TARJETA = new Set(('banco bco de del la el los las en con y o a al por para retira retiro retirar tarjeta rct rst monto usd dolares '
  + 'dolar telefono tlf telf cel celular cedula ci codigo cod clave hoy manana cobrar porfa favor gracias hola buenas buenos dias tardes '
  + 'noches ok listo urgente efectivo cajero total valor cantidad').split(' '));
const RX_EMOJI_PEGADO = /[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}‍️]/u;
function tarjetaDe(bloque){
  const nombres = [];
  for (const linea of String(bloque || '').split('\n')){
    const todas = linea.replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    const quedan = todas.filter(p => { const q = minus(p); return !NO_ES_TARJETA.has(q) && !bancoEcuadorDe(q) && !BANCOS_PARECIDOS.some(bp => distancia(q, bp) <= 1); });
    if (!quedan.length) continue;
    const nombre = quedan.join(' ');
    const solo = quedan.length === todas.length;                                      // el renglon es SOLO el nombre
    const pegado = quedan.some(p => { const i = linea.indexOf(p);                      // o el nombre va pegado a un emoji
      if (i < 0) return false;                                                         // (por simbolo entero: un emoji son 2 "letras" de JS)
      const antes = Array.from(linea.slice(0, i).trimEnd()).pop() || '', despues = Array.from(linea.slice(i + p.length).trimStart())[0] || '';
      return RX_EMOJI_PEGADO.test(antes) || RX_EMOJI_PEGADO.test(despues); });
    if ((solo || pegado) && quedan.length <= 3 && quedan.every(p => p.length >= 2)) nombres.push(nombre);
    else return '';                                                                    // texto suelto: mejor no adivinar
  }
  return nombres.length === 1 && nombres[0].length <= 30 ? nombres[0] : '';
}
function entenderBloque(bloque){
  const b = minus(bloque);
  const bancoEC = bancoEcuadorDe(b) || PISTA.bancoEC;
  // Para los RST/RCT, el banco mal escrito tambien vale (queda marcado para preguntarle al cliente). Las cuentas usan solo bancoEC.
  const parecidos = bancoEC ? [] : bancosParecidos(b);
  const bancoDudoso = parecidos.length === 1 ? parecidos[0] : null;
  const bancoRst = bancoEC || (bancoDudoso ? bancoDudoso.banco : '');
  const marcaDudoso = bancoDudoso && !bancoEC ? { banco_dudoso: bancoDudoso.escrito } : {};
  const mon = extraerMontos(b);
  // El IBAN de Europa es UNA cuenta: se saca antes de buscar numeros largos (si no, "ES96 0182 ..." parecia una cuenta de Venezuela).
  const ibans = (b.match(RX_IBAN) || []).map(x => x.replace(/\s/g, ''));
  const largos = numerosLargos(b.replace(RX_IBAN, ' '));
  const cuentaVE = largos.find(n => n.length === 20 && n.startsWith('01')) || '';
  const cedulas = cedulasDe(b);
  // Una cedula de Guayas empieza por 09 y parece un celular: si trae su etiqueta ("Cedula 0912345675"), es cedula.
  const tels = telefonosDe(b).filter(t => !cedulas.some(c => c === t || c === t.replace(/^593/, '0')));
  const pagoMovil = !cuentaVE && /\b01\d\d\b/.test(b) && tels.some(t => /^04/.test(t));
  const rct = /retira(?:r)? con tarjeta|retiro con tarjeta|\brct\b/.test(b);

  // RCT / RST: retiros de los bancos de Ecuador
  if (bancoRst && rct && !cuentaVE){
    let usd = mon.usd !== null ? mon.usd : mon.sinMoneda;
    // "Retiro con tarjeta banco solidario 500" (Tomas, 08/12): el monto sin "$" pegado al banco no se leia y el bot le iba a pedir el
    // monto. En un RCT no hay codigos: el UNICO numero suelto que queda al quitar el telefono es el monto ("1.500" = 1500).
    let montoInferido = false;
    if (usd === null){
      const sinTel = b.replace(/(?<![\d.,])(\+?593[ -]?)?0?9\d[ -]?\d{3}[ -]?\d{3,4}(?!\d)/g, ' ');
      const sueltos = [...sinTel.matchAll(/(?<![\d.,:$\/])(\d{1,3}(?:\.\d{3})+|\d{2,5})(?:,\d{1,2})?(?![\d.,:\/%])/g)].map(m => m[0]);
      if (sueltos.length === 1){ usd = aNumero(sueltos[0]); montoInferido = usd !== null; }
    }
    return { tipo: 'rct', pais: 'Ecuador', banco: BANCOS_EC[bancoRst], monto_usd: usd, monto_local: null, moneda: 'USD',
             datos: Object.assign({ destino_sugerido: GRUPO_RST[bancoRst] || null, telefono: tels[0] || null, monto_inferido: montoInferido || undefined,
                                    tarjeta: tarjetaDe(bloque) || undefined }, marcaDudoso), bloque };
  }
  // Un telefono y un monto bastan para un RST, salvo que el mensaje hable de una CUENTA ("Banco Pichincha cuenta ahorro ...").
  const hablaDeCuenta = /\bcuenta\b|\bcta\b|ahorros?\b|corriente/.test(b);
  // Sin etiquetas ("Guayaquil / tlf / 2345 / 6543 / 500"): el banco + un telefono + numeros de codigo sueltos bastan.
  // (o con la CEDULA sin etiqueta en vez del telefono: "Produbanco / 158331 / 1712345678 / 500$" de Joaquin, 08/12, se leia como una
  // cuenta de Ecuador. La cedula se reconoce por su digito verificador; el codigo es el numero suelto de 4 a 6 digitos.)
  const cedulaSuelta = numerosLargos(b).some(n => n.length === 10 && cedulaValida(n) && !/^09/.test(n));
  const hayCodigoSuelto = (!!tels.length || cedulaSuelta) && !hablaDeCuenta && codigosSueltosDe(b, tels).some(c => !cedulas.includes(c));
  if (bancoRst && !cuentaVE && (RX_ES_RST.test(b) || hayCodigoSuelto || (tels.length && !hablaDeCuenta && (mon.usd !== null || mon.sinMoneda !== null)))){
    const usd = mon.usd !== null ? mon.usd : mon.sinMoneda;
    let ced = cedulasDe(b)[0] || null;
    // ---------- la CEDULA sin etiqueta (revision del 27/11, 28/11) ----------
    // "Produbanco 300$. Código 123456. 1712345678. 0991234567": la cedula y el telefono sin decir cual es cual. Se reconoce la
    // cedula por su digito verificador: una que no empieza por 09 no es un celular; con dos numeros, el que es cedula valida es la
    // cedula y el otro el telefono; con uno solo, es la cedula si el banco pide cedula y NO telefono (Produbanco, JEP).
    if (!ced){
      const diez = [...new Set(numerosLargos(b).filter(n => n.length === 10))];
      const validas = diez.filter(cedulaValida), noCelular = validas.filter(n => !/^09/.test(n));
      if (noCelular.length === 1) ced = noCelular[0];
      else if (validas.length === 1 && diez.length >= 2) ced = validas[0];
      else if (validas.length === 1 && diez.length === 1 && (bancoRst === 'produbanco' || bancoRst === 'jep')) ced = validas[0];
    }
    const telsRst = ced ? tels.filter(t => t !== ced && t.replace(/^593/, '0') !== ced) : tels;
    let cods = codigosDe(b);
    // JEP: "OTP: 796988" es el codigo y "Clave: 1111" es la clave de la TARJETA (en los demas bancos "clave" es el codigo).
    let clave = null;
    if (bancoRst === 'jep'){
      const otp = (b.match(/\botp\s*[:.\-=]*\s*(\d{3,8})(?!\d)/) || [])[1];
      clave = (b.match(/\bclave(?:\s+(?:de\s+(?:la\s+)?)?tarjeta)?\s*[:.\-=]*\s*(\d{3,6})(?!\d)/) || [])[1] || null;
      if (otp) cods = [otp];
      else if (clave) cods = cods.filter(c => c !== clave);
    }
    let montoInferido = false;
    if (!cods.length) cods = codigosSueltosDe(b, tels).filter(c => c !== ced && c !== clave);
    // Sin etiqueta ("Guayaquil / tlf / 2345 / 6543 / 500"): el unico numero suelto de hasta 3 digitos que sobra es el monto.
    // Antes de contarlos se quitan los TELEFONOS y los codigos ya leidos: un celular escrito en pedazos ("099 000 0004")
    // tiene numeros de 3 cifras que tapaban el monto. Caso real del 26/11: "Pichincha 140 / 099 ... / Codigo ...": el 140 pegado
    // al banco es el monto, y el bot le iba a pedir el monto.
    let usdFinal = usd;
    // SEGURO (23/12): el codigo nunca es el monto. Si el monto leido es igual a un codigo y ese numero esta UNA sola vez en el mensaje,
    // se descarta: se busca abajo otro monto y, si no aparece, el bot se lo pide al cliente (como a cualquier RST sin monto).
    const esElCodigo = v => v !== null && cods.some(c => Number(c) === v) && (b.match(/\d[\d.,]*\d|\d/g) || []).filter(x => aNumero(x) === v).length === 1;
    if (esElCodigo(usdFinal)) usdFinal = null;
    // El SMS del banco pegado tal cual: "Te hiciste un Efectivo Movil de 120.00. Ingresa primero esta clave: ..." (Guayaquil, 03/12):
    // el monto viene sin "$" y quedaba en 0 en el corte. "Efectivo Movil de X" / "retiro sin tarjeta de/por X" / "por un monto de X".
    if (usdFinal === null){
      const sms = b.match(/(?:efectivo m[oó]vil|retiro(?: sin tarjeta)?|un monto)\s+(?:de|por)\s+(?:usd\s*)?\$?\s*(\d{1,5}(?:[.,]\d{1,2})?)(?![\d,])/);
      if (sms && !esElCodigo(aNumero(sms[1]))) usdFinal = aNumero(sms[1]);
    }
    if (usdFinal === null){
      const sinTel = b.replace(/(?<![\d.,])(\+?593[ -]?)?0?9\d[ -]?\d{3}[ -]?\d{3,4}(?!\d)/g, ' ').replace(/(?<![\d.,])04(?:12|14|16|24|26)[ -]?\d{7}(?!\d)/g, ' ');
      const sueltos = [...sinTel.matchAll(/(?<![\d.,:$])(\d{2,3})(?!\d|:|[.,](?!\s+\d|\s*(?:\n|$)))/g)].map(m => m[1]).filter(x => cods.indexOf(x) === -1);
      if (sueltos.length === 1){ usdFinal = parseFloat(sueltos[0]); montoInferido = true; }
    }
    // En el grupo de un BANCO, un mensaje que solo dice "código" no es un RST: el "Código 🚨" del cobrador, o la alerta "⚠️ ¡Pendiente!
    // Este código está por vencerse..." pegada en el grupo. Sin código, monto, teléfono ni cédula no se anota (28/11: se vigilaban
    // como RST nuevos y daban alertas falsas 3 horas después).
    if (PISTA.bancoEC && !cods.length && usdFinal === null && !telsRst.length && !ced) return null;
    const hora = (b.match(/\b(\d{1,2}:\d{2})\b/) || [])[1] || null;
    // Un RST de OTRO banco pegado en el grupo de un banco ("Guayaquil Te hiciste un Efectivo Movil..." en PRODUBANCO, 03/12): se marca
    // para avisar en el momento (si no, nadie lo cobra y solo se ve con la alerta de 23 h). Solo en los 4 grupos de un solo banco.
    const bancoTexto = bancoEcuadorDe(b);
    const otroBanco = (['pichincha', 'guayaquil', 'produbanco', 'pacifico'].indexOf(PISTA.bancoEC) !== -1 && bancoTexto && bancoTexto !== PISTA.bancoEC) ? PISTA.bancoEC : undefined;
    return { tipo: 'rst', pais: 'Ecuador', banco: BANCOS_EC[bancoRst], monto_usd: usdFinal, monto_local: null, moneda: 'USD',
             datos: Object.assign({ destino_sugerido: GRUPO_RST[bancoRst] || null, telefono: telsRst[0] || null, codigos: cods, cedula: ced, clave, hora, monto_inferido: montoInferido || undefined,
                                    otro_banco: otroBanco }, marcaDudoso), bloque };
  }
  // ---------- parece un RST, pero no dice de que banco (o se parece a dos bancos a la vez) (26/11) ----------
  // Un celular de Ecuador + un codigo o la palabra "RST/retiro" + un monto, sin ninguna cuenta, correo ni billetera: es un
  // retiro al que le falta el banco. Se registra (sin_banco) para que la Fase 2 le pregunte al cliente de que banco es,
  // en vez de perderlo callado.
  if (!bancoRst && !cuentaVE && !hablaDeCuenta && !correosDe(b).length && !billeteraDe(b)){
    const telsEC = tels.filter(t => /^(?:593)?0?9\d{8}$/.test(t));
    const hablaRetiro = /\b(rst|retiro|retirar|retira)\b/.test(b) || /(?:clave|c[oó]d[a-z]*|otp)\s*[:.]?\s*\d{3,8}(?!\d)/.test(b);
    const usd = mon.usd !== null ? mon.usd : mon.sinMoneda;
    if (telsEC.length && hablaRetiro && usd !== null){
      // DOS codigos de 4 cifras ("Primer Codigo / Segundo Codigo") solo los da GUAYAQUIL (protocolo, seccion 9). Si no dice el
      // banco pero trae eso, no se le pregunta "¿de que banco es?": se le pregunta "¿Su retiro es de Guayaquil? sí o no", igual
      // que con un banco mal escrito (banco_dudoso). Caso real del 27/11. Nunca se publica sin su "sí".
      const cods2 = codigosDe(b);
      if (cods2.length === 2 && cods2.every(c => c.length === 4) && (!parecidos.length || parecidos.some(p => p.banco === 'guayaquil'))){
        return { tipo: 'rst', pais: 'Ecuador', banco: 'Guayaquil', monto_usd: usd, monto_local: null, moneda: 'USD',
                 datos: { destino_sugerido: GRUPO_RST.guayaquil, telefono: telsEC[0], codigos: cods2, cedula: cedulas[0] || null, clave: null, hora: null,
                          banco_dudoso: 'sin banco', banco_deducido: true }, bloque };
      }
      return { tipo: 'rst', pais: 'Ecuador', banco: null, monto_usd: usd, monto_local: null, moneda: 'USD',
               datos: { destino_sugerido: null, telefono: telsEC[0], codigos: codigosDe(b), cedula: cedulas[0] || null, sin_banco: true,
                        posibles: parecidos.length > 1 ? parecidos.map(p => BANCOS_EC[p.banco]) : undefined }, bloque };
    }
  }

  // RECARGA DE CELULAR en Ecuador ("Recarga tuenti / 099-123-4567 / Nombre / 20$"; Kelvin, 30/11: "es un pedido y va a ECUADOR sin %")
  const operadoraRec = (b.match(/\b(tuenti|claro|movistar|cnt)\b/) || [])[1] || '';
  const telsRec = tels.filter(t => /^(?:593)?0?9\d{8}$/.test(t));
  if (!cuentaVE && telsRec.length && (/\brecarga(?:s|r)?\b/.test(b) || (operadoraRec && !/\bcuenta\b|\bbanco\b/.test(b)))){
    const usdR = mon.usd !== null ? mon.usd : mon.sinMoneda;
    return { tipo: 'beneficiario', pais: 'Ecuador', banco: null, monto_usd: usdR, monto_local: null, moneda: 'USD',
             datos: { cuentas: [], cedulas, telefonos: telsRec, correos: [], billetera: null, tasa: null, monto_sin_moneda: null,
                      destino_sugerido: 'ECUADOR', candidatos: [], senales: ['Ecuador'],
                      recarga: { operadora: operadoraRec ? operadoraRec[0].toUpperCase() + operadoraRec.slice(1) : null, telefono: telsRec[0] } }, bloque };
  }
  // EFECTIVO EN VENEZUELA (MONEY): sin cuenta; quien recibe (telefono 04xx), la ciudad y quien envia (28/11)
  const ef = efectivoDe(bloque, b, { cuentaVE, pagoMovil, ibans, largos, cedulas, tels });
  if (ef) return ef;
  // BENEFICIARIO: tiene con que identificar una cuenta (numero, correo, billetera) y pais o monto
  const correos = correosDe(b), billetera = billeteraDe(b);
  // El ID de Binance ("ID: 123456789") con su correo, o diciendo Binance/USDT: es una cuenta de BINANCE (Amanda, 04/12: "para 300$ en
  // Usdt" y al lado "ID: ... / correo"). Solo, un "ID" podria ser otra cosa: necesita el correo o que diga Binance/USDT.
  // (21/12, Vera: "123456789 ID / Usuario Fulano / 250$": el numero ANTES de "ID" en el mismo renglon, y "Usuario" tambien vale)
  const idNum = (b.match(/\b(?:binance\s*)?(?:pay\s*)?id\b(?:\s*(?:de\s*)?binance)?\s*[:.#]?\s*(\d{6,12})(?!\d)/) || [])[1]
    || (b.match(/(?:^|\n)[ \t]*(\d{6,12})[ \t]*[-:.]?[ \t]*(?:binance[ \t]*)?id\b/) || [])[1] || '';
  const idBinance = (idNum && (correos.length || /binance|usdt|bep ?20|trc ?20|\busuario\b/.test(b))) ? idNum : '';
  let cuentas = largos.filter(n => !cedulas.includes(n) && !tels.includes(n)).concat(ibans);
  // Peru: el Yape / Plin es un celular de 9 digitos que empieza por 9 ("900 000 000"), escrito con o sin espacios (28/11).
  if (/\byape\b|\bplin\b/.test(b)) for (const m of b.matchAll(/(?<![\d.,])9\d{2}[ ]?\d{3}[ ]?\d{3}(?![\d.,])/g)) cuentas.push(m[0].replace(/\s/g, ''));
  cuentas = [...new Set(cuentas)];
  // En Brasil la llave PIX casi siempre es el CPF, que es el mismo numero de la cedula: "Cuenta: Inter / 123.456.789.42 /
  // Cedula: 12345678942 / Brasil". Antes ese numero se descartaba por ser la cedula, la cuenta quedaba vacia y el pedido se
  // tomaba como una pregunta (por la "Tasa"). Paso el 26/11.
  const esBrasil = /\bbrasil\b|\bbrazil\b|🇧🇷|\bpix\b|\bcpf\b/.test(b);
  if (!cuentas.length && esBrasil && cedulas.length && !/[?¿]/.test(b)) cuentas = cedulas.slice(0, 1);
  const hayIdentificador = cuentas.length > 0 || correos.length > 0 || !!billetera || pagoMovil || !!idBinance
    || (tels.length > 0 && /nequi|daviplata|yape|plin|pix/.test(b))
    || (cedulas.length > 0 && /\brut\b|cuenta vista|cuenta rut|cuentarut|\bdni\b/.test(b))        // en Chile la cuenta RUT es la cedula
    || ((b.match(RX_RUT) || []).length > 0 && /cuentarut|cuenta rut|banco ?estado|cuenta vista/.test(b))    // "24.000.000-K / Banco Estado CuentaRUT"
    || /\balias\s*[:.]?\s*[a-z0-9._-]{4,}/.test(b);                                       // Argentina
  // En Venezuela TODA cuenta tiene 20 digitos (protocolo de pedidos, 27/11). Una que empieza por 01 y tiene 16 a 24 digitos
  // pero no 20 casi seguro esta mal copiada: se marca para avisarlo en la vista previa (y cuenta como señal de Venezuela).
  const cuentaVEmala = cuentaVE ? '' : (cuentas.find(n => /^01/.test(n) && n.length >= 16 && n.length <= 24 && n.length !== 20) || '');
  // Un renglon que es SOLO un numero ("500"), sin $ ni moneda ni "monto", junto a los datos de la cuenta: es el monto. Caso real del
  // 28/11: "correo / billetera / (vacio) / 500" a Binance salia "sin monto". Solo si hay UNO (si hay varios no se adivina) y no es
  // un numero largo (cuenta, cedula, telefono). En Binance, Zelle y Ecuador se toma en dolares (como el "Monto: 500").
  if (hayIdentificador && mon.usd === null && mon.local === null && mon.sinMoneda === null){
    const solos = b.split('\n').map(l => l.trim()).filter(l => /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$|^\d{1,6}(?:[.,]\d{1,2})?$/.test(l));
    if (solos.length === 1) mon.sinMoneda = aNumero(solos[0]);
  }
  if (hayIdentificador){
    const p = paisDe(b, { cuentaVE, pagoMovil, largos: cuentas, bancoEC, billetera, cuentaVEmala, idBinance });
    const hayMonto = mon.usd !== null || mon.local !== null || mon.sinMoneda !== null;
    if (p.pais || hayMonto){
      const pais = p.pais;
      let usd = mon.usd;
      if (usd === null && mon.sinMoneda !== null && (pais === 'Zelle' || pais === 'USDT' || pais === 'Ecuador')) usd = mon.sinMoneda;
      let moneda = mon.moneda;
      if (!moneda && mon.local !== null) moneda = ({ 'Venezuela': 'VES', 'Colombia': 'COP', 'Brasil': 'BRL', 'Perú': 'PEN', 'Chile': 'CLP', 'Argentina': 'ARS', 'México': 'MXN' })[pais] || '';
      if (!moneda && (pais === 'Zelle' || pais === 'USDT')) moneda = 'USD';
      const banco = bancoDe(b, cuentaVE);
      let destino = pais ? (GRUPO_PAIS[pais] || null) : null;
      if (pais === 'Venezuela') destino = (banco === 'Banesco') ? 'BANESCO' : 'VENEZUELA';
      return { tipo: 'beneficiario', pais, banco: banco || null, monto_usd: usd, monto_local: mon.local, moneda: moneda || null,
               datos: { cuentas, cedulas, telefonos: tels, correos, billetera: billetera || null, tasa: mon.tasa, monto_sin_moneda: (usd === null ? mon.sinMoneda : null),
                        destino_sugerido: destino, candidatos: p.candidatos, senales: p.senales, pago_movil: pagoMovil || undefined,
                        pais_dudoso: (pais && p.dudoso) ? p.dudoso : undefined,
                        cuenta_ve_digitos: (pais === 'Venezuela' && cuentaVEmala) ? cuentaVEmala.length : undefined }, bloque };
    }
  }
  return null;
}

// Un mensaje puede traer varios registros. NO se parte por los renglones vacios (muchos clientes escriben
// UNA cuenta con renglones vacios en el medio: "Banco / (vacio) / numero / (vacio) / titular / (vacio) / $60"):
// se parte en cada linea que trae su propia ANCLA, o sea su propia cuenta de 20 digitos (Venezuela) o su
// propio RST. Lo que viene antes de la primera ancla y lo que viene despues de cada una (titular, cedula,
// monto) es del mismo registro. Sin anclas, todo el mensaje es un solo registro.
function esAncla(linea){
  const b = minus(linea);
  if (numerosLargos(b).some(n => n.length === 20 && n.startsWith('01'))) return true;
  return !!(bancoEcuadorDe(b) || bancosParecidos(b).length === 1) && (RX_ES_RST.test(b) || telefonosDe(b).length > 0);
}
function registrosDe(texto){
  const lineas = texto.split('\n').map(l => l.trim()).filter(Boolean);
  const partes = []; let actual = null;
  for (const l of lineas){
    const ancla = esAncla(l);
    if (!actual || (ancla && actual.ancla)){ actual = { lineas: [], ancla: false }; partes.push(actual); }
    actual.lineas.push(l); if (ancla) actual.ancla = true;
  }
  const registros = [];
  for (const p of partes){ const r = entenderBloque(p.lineas.join('\n')); if (r) registros.push(r); }
  return registros;
}

// ---------- preguntas ----------
function preguntaDe(b){
  const temas = [];
  if (/\btasas?\b|precio|a como|cuanto (?:esta|vale|me|pagan)|cual es la/.test(b)) temas.push('tasa');
  if (/cuenta|donde (?:pago|deposito|transfiero|le paso)/.test(b)) temas.push('cuenta');
  if (/\bhay\b|disponib|chance|tienes|tienen|tiene |tendras/.test(b)) temas.push('disponibilidad');
  if (/esperando|ya sal|ya llego|me avisa|foto|verificar|cuando/.test(b)) temas.push('estado');
  return (temas.length || /\?/.test(b)) ? { temas } : null;
}

// ---------- PEDAZO DE UN PEDIDO mandado en otro mensaje (27/11) ----------
// Un cliente manda "Pedido USDT / 300$" y en el mensaje de al lado "BINANCE / correo / billetera"; otro manda la billetera,
// el correo y "50$" en tres mensajes. Solos no son un pedido (al monto le falta la cuenta, al correo el pais y el monto), pero
// "Decidir Publicacion" los junta con la cuenta del mismo cliente si llegan con menos de 3 minutos de diferencia.
//   monto:  un mensaje CORTO con un monto en dolares o en moneda local y nada mas que lo identifique ("Pedido USDT / 300$").
//   correo: un correo solo, sin monto (puede ser de Binance o de Zelle: el pais lo pone el otro pedazo).
// No cuentan las preguntas ("¿le queda para 300$ en USDT?") ni lo que habla de un retiro, un deposito o un pago del cliente.
function piezaPedidoDe(b){
  if (/[?¿]/.test(b) || b.length > 160 || b.split('\n').filter(l => l.trim()).length > 5) return null;
  // ("Solo falta 238$" es lo que le falta pagar de un saldo, no el monto de un pedido: 27/11)
  if (/\b(rst|rct|retiro|retira|retirar|deposito|depositar|deposite|transferi|transferencia|pago|pague|abono|abone|saldo|restante|resta|debe|falta|faltan|faltaria|queda|quedan|pendiente)\b/.test(b)) return null;
  if (numerosLargos(b).length || billeteraDe(b)) return null;
  const correos = correosDe(b), mon = extraerMontos(b);
  const usd = mon.usd !== null ? mon.usd : mon.sinMoneda;
  if (!correos.length && (usd !== null || mon.local !== null)){
    const p = paisDe(b, { largos: [], bancoEC: '', billetera: '' });
    const pp = p.dudoso ? null : p.pais;                   // (un monto con "Santander" no dice el pais: lo dice la cuenta)
    return { clase: 'monto', monto_usd: usd, monto_local: mon.local, moneda: mon.moneda || (usd !== null ? 'USD' : null),
             pais: pp, destino_sugerido: pp ? (GRUPO_PAIS[pp] || null) : null };
  }
  if (correos.length === 1 && usd === null && mon.local === null) return { clase: 'correo' };
  return null;
}

// ---------- ABONO EN EFECTIVO entregado a alguien del equipo (Kelvin, 10/12) ----------
// "Ya te dejé con Ana 300$", "Entrega Rosa 50$", "le entregué a Rosa 100$": el cliente le dio el efectivo a una persona de JK.
// Es un ABONO (como la foto de un pago): sticker "Abono recibido, gracias", se pasa a Captures USDT con su nombre y suma al saldo.
// Corto, con UN monto en $ y sin cuentas, correos ni billeteras (eso seria un pedido). No es la plantilla de MONEY ("monto de entrega").
function abonoEfectivoDe(b){
  b = String(b || '');
  if (/[?¿]/.test(b) || b.length > 120 || b.split('\n').filter(l => l.trim()).length > 3) return null;
  if (/requisitos|monto de entrega|a entregar|recibe|envia|ciudad|cedula|\bci\b/.test(b)) return null;
  if (numerosLargos(b).length || correosDe(b).length || billeteraDe(b)) return null;
  const NO = /^(?:el|la|los|las|tu|su|mi|usted|ustedes|ella|todo|eso|esto|ese|esa|una|uno|un|que|para|por|del|dolares|usd|usdt|efectivo|cash|plata|dinero)$/;
  const m = b.match(/\b(?:ya\s+)?(?:(?:te|le|se)\s+)?(?:lo\s+|los\s+)?(?:deje|dejamos|dejo|entregue|entregamos|entrego)\s+(?:con|a)\s+(?:la\s+|el\s+|tu\s+|su\s+)?(?:sra\.?\s+|senora\s+|sr\.?\s+)?([a-zñ]{3,})\b/)
         || b.match(/^\s*(?:entrega(?:do|da)?|entregue)\s+(?:a\s+|con\s+)?([a-zñ]{3,})\b/);
  if (!m || NO.test(m[1])) return null;
  const mon = extraerMontos(b);
  const usd = mon.usd !== null ? mon.usd : mon.sinMoneda;
  if (!(usd > 0) || mon.local !== null) return null;
  return { monto_usd: usd, quien: m[1].charAt(0).toUpperCase() + m[1].slice(1) };
}

// ---------- armar la fila ----------
const nombreGrupo = String(grupo.nombre || '');
const clienteNombre = nombreGrupo.replace(/[^\p{L}\p{N} .'-]/gu, ' ').replace(/\b(pedidos?|jk|kelvin)\b/gi, ' ').replace(/[-/]+/g, ' ').replace(/\s+/g, ' ').trim() || nombreGrupo;
const fila = {
  mensaje_id: String(llave.id), fecha_mensaje: null, grupo_jid: String(grupo.grupo_jid || llave.remoteJid || ''), cliente_nombre: clienteNombre,
  autor_rol: autor.rol, autor_numero: autor.numero || null, tipo: 'otro', pais: null, banco: null, monto_usd: null, monto_local: null,
  moneda: null, datos: {}, texto: limpio.slice(0, 3000), estado: 'visto'
};
// AUDIO (08/12): "Poner Texto del Audio" ya cambio la nota de voz por lo que dijo (Whisper). Se entiende como un texto mas,
// pero queda marcado: un numero mal oido en un codigo es peligroso, asi que nada que venga por audio se publica solo.
if (ev.audio_transcrito) fila.datos.audio = { segundos: ev.audio_transcrito.segundos || null };
const ts = Number(ev.messageTimestamp);
if (ts) fila.fecha_mensaje = new Date((ts > 1e12 ? ts : ts * 1000)).toISOString();

const b = minus(limpio);
// GRUPOS DE DESTINO (abonos, RST por banco, Banesco, Venezuela, MONEY Venezuela, los de cada pais): ahi
// publican ustedes los pedidos del dia (el cliente + su cuenta, el RST, las capturas). Se registra TODO lo
// que se entienda, escriba quien escriba, para aprender como llega cada cosa. El nombre del grupo queda
// en datos.grupo_nombre (en estos grupos el "cliente" no es el del nombre del grupo).
const esDestino = grupo.tipo === 'destino';
// En los grupos de CLIENTES, nuestras cuentas, tasas y comprobantes (Kelvin / operadora) no son pedidos del cliente.
const hablaNuestro0 = !esDestino && (autor.rol === 'kelvin' || autor.rol === 'operadora');
// NUESTRA cuenta reenviada por el cliente (15/12): Yola pego la "CUENTA AUTORIZADA USD ... MOTIVO DE PAGO ES: ... Contactanos al"
// que le pasamos para que nos pague, y el bot la tomo como un PEDIDO a Ecuador (y su pago de 420$ lo "completo"). Es la plantilla
// de las cuentas de JK: nunca es la cuenta de un beneficiario. Se trata como si la hubiera escrito el equipo.
// (solo "CUENTA AUTORIZADA": una cuenta con "MOTIVO DE PAGO / contactanos al" que escribe el cliente SI puede ser su pedido; test 8)
const esCuentaNuestra = !esDestino && /cuenta autorizada/.test(b);
if (esCuentaNuestra) fila.datos.cuenta_jk = true;
const hablaNuestro = hablaNuestro0 || esCuentaNuestra;
if (esDestino){ fila.cliente_nombre = null; fila.datos.grupo_nombre = nombreGrupo; }

if (grupo.tipo === 'tasas'){
  fila.tipo = textoCrudo ? 'tasas' : 'otro';
  fila.texto = limpio.slice(0, 4000);
  fila.datos = { lineas: limpio.split('\n').filter(l => l.trim()).length };
} else if (esAudio && !textoCrudo){
  fila.tipo = 'audio';
  fila.datos = Object.assign(fila.datos, { segundos: (msg.audioMessage && msg.audioMessage.seconds) || null });
} else if (esImagen){
  fila.tipo = 'captura';
  if (PISTA.pais) fila.pais = PISTA.pais;
  // La HUELLA de la foto (fileSha256 de WhatsApp): la misma foto reenviada trae la misma huella. Sirve para no pasar dos veces
  // la misma foto de pago a Captures (ni sumarla doble en el saldo) y para que el informe vea si el equipo la paso (08/12).
  try { const sh = msg.imageMessage.fileSha256; const v = typeof sh === 'string' ? sh : (sh && typeof sh === 'object') ? Buffer.from(Object.values(sh)).toString('base64') : '';
        if (v) fila.datos.foto_sha = v.slice(0, 64); } catch(e){}
  if (textoCrudo){
    const mon = extraerMontos(b), p = paisDe(b, { largos: [], bancoEC: bancoEcuadorDe(b), billetera: '' });
    fila.monto_usd = mon.usd !== null ? mon.usd : mon.sinMoneda; fila.pais = p.pais || PISTA.pais;
    fila.datos = Object.assign(fila.datos, { pie: limpio.slice(0, 300) });
    // Foto con un RST escrito en el PIE: ese texto se entiende como cualquier RST (el bot no lee la foto, solo el pie).
    // Si el pie habla de un retiro y no se entiende, se le pide al cliente que lo mande en texto (pide_texto).
    // Las demas fotos (capturas de pagos) no se tocan.
    // Un pedido de EFECTIVO en el pie de la foto: la foto es la de la CEDULA de quien recibe (MONEY Venezuela, 28/11).
    if (!hablaNuestro){
      const regs = registrosDe(limpio).filter(r => r.tipo === 'rst' || r.tipo === 'rct' || (r.tipo === 'beneficiario' && r.pais === 'Efectivo Venezuela'));
      for (const r of regs) if (r.datos && r.datos.efectivo) r.datos.efectivo.foto = true;
      if (regs.length){
        fila.datos = Object.assign(fila.datos, { n_registros: regs.length, es_foto: true, registros: regs.map(r => ({ tipo: r.tipo, pais: r.pais, banco: r.banco, monto_usd: r.monto_usd,
                                                                                         monto_local: r.monto_local, moneda: r.moneda, datos: r.datos })) });
      } else if (/\b(rst|retiro|retira|retirar)\b/.test(b) && bancoEcuadorDe(b)) fila.datos.pide_texto = true;
    }
  }
} else if (!hablaNuestro){
  const registros = registrosDe(limpio);
  if (registros.length){
    const tipos = [...new Set(registros.map(r => r.tipo))];
    const primero = registros[0];
    fila.tipo = tipos.length > 1 ? 'mixto' : primero.tipo;
    fila.pais = primero.pais; fila.banco = primero.banco; fila.monto_usd = primero.monto_usd; fila.monto_local = primero.monto_local; fila.moneda = primero.moneda;
    fila.datos = Object.assign(fila.datos, { n_registros: registros.length, registros: registros.map(r => ({ tipo: r.tipo, pais: r.pais, banco: r.banco, monto_usd: r.monto_usd, monto_local: r.monto_local,
                                                                                     moneda: r.moneda, datos: r.datos })) });
  } else {
    const q = preguntaDe(b);
    if (q){ fila.tipo = 'pregunta'; fila.datos = Object.assign(fila.datos, q); }
    // Un pedazo de pedido (un monto suelto o un correo suelto) queda tipo 'otro' con datos.pieza (la tabla no acepta otros tipos).
    const ae = (grupo.tipo === 'cliente' && fila.tipo === 'otro') ? abonoEfectivoDe(b) : null;
    if (ae) fila.datos.abono_efectivo = ae;                        // (10/12) no es un pedazo de pedido: es un abono en efectivo
    const pz = (grupo.tipo === 'cliente' && !ae) ? piezaPedidoDe(b) : null;
    if (pz && fila.tipo === 'otro') fila.datos.pieza = pz;
  }
}
// ---------- LA CABECERA DE UN PEDIDO QUE PASO EL EQUIPO (27/11) ----------
// En los grupos de PAISES la operadora pasa cada pedido con el NOMBRE del cliente arriba y en la 2da linea COMO PAGA: "RST" o
// "CUENTA" (Kelvin: "esa linea la pone mi operadora porque ya sabemos por donde paga el cliente"; "EST" es un error de tipeo de RST).
// Se guarda (datos.cabecera + datos.forma_pago) para que el bot aprenda como paga SIEMPRE cada cliente.
if (esDestino && PISTA.pais && !PISTA.bancoEC && textoCrudo){
  const ls = limpio.split('\n').map(l => l.trim()).filter(Boolean);
  if (ls.length >= 2 && !/\d/.test(ls[0]) && ls[0].split(/\s+/).length <= 5){
    const l2 = minus(ls[1]).replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
    const forma = /^(rst|est|r s t)$/.test(l2) ? 'RST' : /^(x |por )?(cuenta|transferencia|deposito)$/.test(l2) ? 'CUENTA' : '';
    if (forma){ fila.datos.cabecera = minus(ls[0]).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); fila.datos.forma_pago = forma; }
  }
  // En BINANCE y ZELLE el equipo pasa el 2do mensaje "150 / NOMBRE / 145.5" (cobrado / cliente / a entregar): de ahi aprende el
  // bot si ese cliente pide siempre Binance o Zelle (cuando manda solo un correo y el monto, sin decir cual, 28/11).
  const caja = PISTA.pais === 'USDT' ? 'BINANCE' : PISTA.pais === 'Zelle' ? 'ZELLE' : '';
  if (caja && ls.length === 3 && /^\$?\s*\d[\d.,]*\s*\$?$/.test(ls[0]) && /^\$?\s*\d[\d.,]*\s*\$?$/.test(ls[2]) && !/\d/.test(ls[1]) && ls[1].split(/\s+/).length <= 5){
    fila.datos.cabecera = minus(ls[1]).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    fila.datos.caja = caja;
  }
}
// Una EDICION se guarda como tipo 'otro' con datos.editado_id (y datos.evento = 'edicion'). Hasta el 08/12 se guardaba con tipo
// 'edicion', que la tabla NO acepta (transacciones_mayor_por_whatsapp_tipo_check): Supabase la rechazaba y el aviso "edito su
// mensaje, envielo de nuevo" nunca salio (6 ediciones perdidas solo el 08/12). Lo que la reconoce ahora es datos.editado_id.
if (editado){ fila.tipo = 'otro'; fila.datos.editado_id = editado; fila.datos.evento = 'edicion'; }
// A que mensaje responde (la cita): sirve para reconocer cuando un banco responde a UNA publicacion nuestra.
try {
  const ctx = ev.contextInfo || (msg.extendedTextMessage && msg.extendedTextMessage.contextInfo) || (msg.imageMessage && msg.imageMessage.contextInfo) || {};
  if (ctx.stanzaId) fila.datos.cita_id = String(ctx.stanzaId);
} catch(e){}
// Quien escribio (el nombre que tiene en WhatsApp): sirve para reconocer a cada operador.
if (ev.pushName) fila.datos.autor_nombre = String(ev.pushName).slice(0, 60);
return [{ json: fila }];
'@

# ===================== CODIGO: CLIENTE QUE CAMBIO DE NUMERO (31/12) =====================
# Antes de "Entender Mensaje": si escribe un numero que no esta en el grupo, se ve si es el cliente con otro numero (cambio_numero_jk.js).
$cambioNumeroJs = ([System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'cambio_numero_jk.js'), [System.Text.Encoding]::UTF8)).TrimStart([char]0xFEFF).Replace("`r`n", "`n").TrimEnd()
$revisarAutorCode = $cambioNumeroJs + "`n" + @'
const entrada = $input.first().json || {};
let autorNuevo = null;
try { autorNuevo = autorNuevoJK(entrada); } catch(e){}      // si algo falla, el mensaje sigue como siempre
return [{ json: Object.assign({}, entrada, { autorNuevo }) }];
'@
$decidirNumeroCode = $cambioNumeroJs + "`n" + @'
const e = $('1.1 Revisar Autor').first().json;
const todos = n => { try { return $(n).all().map(i => i.json || {}); } catch(x){ return [{ error: true }]; } };
let marca = '', r = { accion: 'nada', motivo: 'error' };
try { const m = $('1.3 Leer si ya se Agrego').first().json; marca = m.error ? 'no se sabe' : (m.agregado || ''); } catch(x){}
try { r = decidirNumeroJK(e.grupo, e.autorNuevo, todos('1.4 Leer Grupos al Dia'), todos('1.5 Quien Usa ese Nombre'), marca); } catch(x){}
// "Entender Mensaje" recibe el grupo con el numero ya agregado: asi este mismo mensaje se atiende como del cliente.
return [{ json: { grupo: r.grupo || e.grupo, data: e.data, autorNuevo: e.autorNuevo,
  cambio: { accion: r.accion, motivo: r.motivo, campo: r.campo || '', antes: r.antes || '', despues: r.despues || '' } } }];
'@
$avisoNumeroCode = $cambioNumeroJs + "`n" + @'
const d = $('1.6 Decidir Numero').first().json, c = d.cambio, a = d.autorNuevo;
// Solo se dice "ya le agregue el numero" si Supabase devolvio la fila con el numero puesto.
if (c.accion === 'agregar'){ const f = $input.first().json || {}; if (f.error || !estaEnNumJK(f[c.campo], [a.id])) return []; }
return [{ json: { accion: c.accion, clave: (c.accion === 'agregar' ? 'numAgregado:' : 'numDesconocido:') + a.clave,
  jid: '__GRUPO_AVISOS__', texto: avisoNumeroJK(c.accion, String(d.grupo.nombre || ''), a, c.campo) } }];
'@
$avisoNumeroCode = $avisoNumeroCode.Replace('__GRUPO_AVISOS__', $GRUPO_AVISOS)
$primeraVezCode = @'
// Un solo aviso por numero y grupo. Redis cuenta de a uno: si llegan dos mensajes a la vez, solo el primero ve un 1.
const a = $('1.9 Armar Aviso').first().json, n = Number(($input.first().json || {})[a.clave]);
if (n === 1 || (!n && a.accion === 'agregar')) return [{ json: a }];
return [];
'@

# ===================== CODIGO: DECIDIR (dedupe) =====================
$decidirCode = @'
// Los mensajes de grupo a veces llegan DOS veces: si este id ya se registro, se descarta.
const fila = $('Entender Mensaje').first().json;
let visto = '';
try { visto = $('Redis Leer Visto').first().json.visto; } catch(e){}
if (visto) return [];
return [{ json: fila }];
'@

# ===================== CODIGO COMUN: ¿EL CLIENTE CONTESTA SI O NO? =====================
# Lo usan "Hace Falta Publicar?" (para dejarlo pasar) y "Decidir Publicacion" (para saber que contesto).
$siNoJs = @'
// "liberar tasa" / "quitar tasa cerrada" (solo Kelvin, operadora u operadores_caja en el grupo de un cliente):
function esLiberarTasa(grupo, fila){
  const t = String((fila && fila.texto) || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  return !!grupo && grupo.tipo === 'cliente' && !!fila && puedeConfirmarCaja(grupo, fila) && t.length > 0 && t.length <= 60
    && /\b(liberar|quitar|cancelar|borrar|anular)\s+(la\s+)?tasa(\s+cerrada)?\b/.test(t);
}
// "cerrar tasa ..." (Kelvin/operadora: 1h por defecto o "por Xh") o "cierrame tasa / cierrame $1000 a Venezuela" (cliente: 30 min por defecto):
function esCerrarTasa(grupo, fila){
  const t = String((fila && fila.texto) || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (!grupo || grupo.tipo !== 'cliente' || !fila || !t || t.length > 120) return false;
  if (/\d{10,}/.test(t.replace(/[\s\-]/g, ''))) return false;   // trae numero de cuenta/telefono largo -> es cuenta o RST, no comando suelto
  if (puedeConfirmarCaja(grupo, fila)) return /\b(cerrar|mantener|congelar|fijar)\s+tasa\b/.test(t);
  return /\b(cierrame|cerrame|mantenme|congelame|apartame|te\s+cierro)\b/.test(t)
    || /\b(cerrar|mantener|congelar|fijar)\s+(la\s+|esa\s+)?tasa\b/.test(t);
}
// SALUDO del cliente (Kelvin, 21/12: "el bot debe ser amable y educado, igual que el del detal"). Devuelve '' si no saluda;
// 'dias' / 'tardes' / 'noches' si dijo "buenos dias / buenas tardes / buenas noches" (se le contesta igual: puede escribir
// desde otro pais, con otra hora); 'hola' si solo dijo "hola", "buenas", "saludos"... (se contesta con el de la hora de Ecuador).
// Solo cuenta un saludo al PRINCIPIO del mensaje (las 4 primeras palabras): "buenas noticias, ya pague" no es un saludo.
function saludoDelCliente(texto){
  const w = String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const ini = w.slice(0, 4);
  for (let i = 0; i < ini.length - 1; i++){
    if (!/^buen[oa]?s?$/.test(ini[i])) continue;
    if (/^(dia|dias|dis|diad)$/.test(ini[i + 1])) return 'dias';
    if (/^(tarde|tardes)$/.test(ini[i + 1])) return 'tardes';
    if (/^(noche|noches)$/.test(ini[i + 1])) return 'noches';
  }
  if (/^(hola|holi|holaa+|ola|buenas|saludos|epa|epale|bendiciones)$/.test(ini[0] || '') && !/^noticias?$/.test(ini[1] || '')) return 'hola';
  return '';
}
// "¿como esta?", "como le va", "que tal" junto al saludo: se contesta "Bien, gracias 🙏" (como el detal).
function preguntaComoEsta(texto){
  const t = String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return /\b(como\s+(esta|estas|esta\s+usted|estan|le\s+va|te\s+va|amanecio|amaneciste|amanecieron)|que\s+tal)\b/.test(t);
}
// Consulta de tasa del cliente mayorista (30/11): "Tasa del dia", "Buenas tardes la tasa para Colombia?", "A como tienen los bolivares?"
const RX_PAIS_TASA = /\b(venezuela|vzla|bs|bolivar(?:es)?|ves|banesco|colombia|cop|nequi|bancolombia|pesos\s+col(?:ombianos)?|peru|soles|pen|yape|plin|bcp|chile|clp|pesos\s+chil(?:enos)?|argentina|ars|pesos\s+arg(?:entinos)?|cbu|cvu|brasil|brl|reales|pix|bolivia|bob|uruguay|uyu|paraguay|pyg|guaranies|mexico|mxn|ecuador|europa|euro|euros|eur|espana|iban|binance|usdt|tether|bep20|trc20|zelle)\b/i;
// Monto dentro de una pregunta de precio: { monto, moneda: 'USD' | 'LOCAL' } ("200$", "8 millones de pesos chilenos"). Con dos montos, ninguno.
function montoDeConsulta(texto){
  const t = String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const num = x => { x = x.replace(/[.,]+$/, ''); const u = Math.max(x.lastIndexOf('.'), x.lastIndexOf(',')); return u === -1 ? parseFloat(x) : (x.length - u - 1 === 3 ? parseFloat(x.replace(/[.,]/g, '')) : parseFloat(x.slice(0, u).replace(/[.,]/g, '') + '.' + x.slice(u + 1))); };
  const hallados = [];
  const LOCAL = '(?:bs|bolivares|pesos|cop|clp|soles|pen|reales|brl|ars|bob|bolivianos|guaranies|mxn)';
  t.replace(new RegExp('(\\$?)\\s*(\\d[\\d.,]*)\\s*(mil(?:lon(?:es)?)?|palos|k)?\\b\\s*(?:de\\s+)?(\\$|usd\\b|dolar(?:es)?\\b|' + LOCAL + '\\b)?', 'g'), (x, pre, n, mult, mon) => {
    let v = num(n);
    if (!(v > 0)) return x;
    if (mult) v *= /^millon|^palos/.test(mult) ? 1000000 : 1000;
    if (pre || /^(?:\$|usd|dolar)/.test(mon || '')) hallados.push({ monto: v, moneda: 'USD' });
    else if (mon) hallados.push({ monto: v, moneda: 'LOCAL' });
    return x;
  });
  return hallados.length === 1 ? hallados[0] : null;
}
// (Kelvin, 28/12) "Ayúdame con un envío a Colombia", "tengo un envio para peru": pide ENVIAR, se le da la tasa. Tiene que ser TODO el mensaje: "mi envío",
// "ese envío" o algo mas despues del pais ("...que no ha llegado", "...pendiente") es de un pedido suyo y lo contesta el equipo.
const RX_PIDE_ENVIO = new RegExp('^\\W*(?:(?:hola|buen[oa]?s?|dias?|tardes?|noches?|amig[oa]s?|bro|por|favor|porfa\\w*|me|puedes?|podrias?|ayud(?:a|as|ame|arme|enme)|con|necesito|quiero|quisiera|deseo|tengo|hacer|realizar|un|una|otro)\\W+)*(?:envio|giro)s?\\s+(?:a|para|hacia)\\s+' + RX_PAIS_TASA.source + '(?:\\W+(?:por|favor|porfa\\w*|hoy|amig[oa]s?|bro|gracias))*\\W*$');
const pideEnvioA = texto => RX_PIDE_ENVIO.test(String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim());
function esConsultaTasa(grupo, fila){
  if (!grupo || grupo.tipo !== 'cliente' || !fila) return false;
  if (!(fila.autor_rol === 'cliente' || fila.autor_rol === 'operador_extra')) return false;
  if (esCerrarTasa(grupo, fila) || esLiberarTasa(grupo, fila)) return false;
  const t = String(fila.texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (!t || t.length > 120) return false;
  if (/\d{8,}/.test(t.replace(/[\s\-]/g, ''))) return false;
  if (/\b(tasa|tasas|cotizacion)\b/.test(t) || pideEnvioA(t)) return true;
  if (/\b(a\s+como|en\s+cuanto|a\s+cuanto|cuanto\s+(esta|estan|sale|salen|tienen|pagan)|como\s+(esta|estan|tienen|anda|andan)|precio\s+d?e?l?|cambio\s+(a|para|de))\b/.test(t) && RX_PAIS_TASA.test(t)) return true;
  // (21/12) una cotizacion: "¿cuanto son 200$ en bolivares?", "cotizame 100$ para Peru"
  if (/\b(cuanto\s+(es|son|seria|serian|sale|salen|da|dan|llega|llegan|cae|caen|recibe|reciben|recibo)|cotiz\w*)\b/.test(t) && RX_PAIS_TASA.test(t) && montoDeConsulta(t)) return true;
  return false;
}
// ¿Se le contesta DE VERDAD esa consulta? (21/12) Un comentario sobre la tasa, un reclamo, o el cambio al reves ("de Peru a Colombia",
// "para recibir 1000 usdt", "te vendo") los contesta el equipo. Simulado con 14 dias de mensajes reales.
function tasaParaContestar(fila){
  const t = String((fila && fila.texto) || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (/\b(ayer|misma?|publicad\w+|actuali\w+|baj[ao]\w*|sub[ei]\w*|muy|mejor\w*|rebaj\w+|descuent\w*|mala|cara|error|equivoc\w+|gust\w+|reclam\w*|ya\s+(te|se|le|lo)\b|aproximad\w+|1\s*[-xa]\s*1|efectivo|cash)\b/.test(t)) return false;
  if (/\b(recibir|recibo|vendo|vender|venden|compran?|compras|te\s+(doy|paso|mando|vendo)|desde)\b/.test(t)) return false;
  if (/\bde\s+(ecuador|peru|colombia|venezuela|chile|argentina|brasil)\s+(a|para|hacia)\b/.test(t)) return /\bde\s+ecuador\s+(a|para|hacia)\b/.test(t);
  if (RX_PAIS_TASA.test(t)) return true;
  return /[?¿]/.test(String(fila.texto)) || (t.split(' ').length <= 9 && /\b(tasas?|dame|pasame|regalame|cual|que|como)\b/.test(t) && !/\d{3,}/.test(t));
}
// El cliente pide NUESTRA cuenta para pagar (21/12): "¿a qué cuenta te paso?", "me pasas la cuenta", "cuenta del día", "dame cta para pasarte 720$".
// Devuelve el pais de la cuenta ('ecuador' si no nombra ninguno), o '' = no la pide o no esta claro. Kelvin, 21/12: "la que corresponda ese
// dia, 1 sola por dia" y "lo mismo a cada pais donde tengamos cuentas en sheets". "Cuenta para enviar A Venezuela" no es la cuenta de
// Venezuela (paga aqui y manda alla): esa, y las que nombran dos paises, USDT o Zelle, las contesta el equipo.
const PAISES_CUENTA = { ecuador: 'ecuador', colombia: 'colombia|bancolombia|nequi|cop|pesos\\s+col(?:ombianos)?', venezuela: 'venezuela|vzla|bs|bolivares|banesco|mercantil|provincial|pago\\s+movil',
  peru: 'peru|soles|bcp|yape|plin|interbank|scotiabank', chile: 'chile|clp|pesos\\s+chil(?:enos)?', argentina: 'argentina|cbu|cvu|pesos\\s+arg(?:entinos)?', brasil: 'brasil|reales|pix',
  bolivia: 'bolivia|bolivianos', uruguay: 'uruguay', paraguay: 'paraguay|guaranies', mexico: 'mexico', panama: 'panama', europa: 'europa|euros?|espana|iban' };
function pideCuentaDelDia(grupo, fila){
  if (!grupo || grupo.tipo !== 'cliente' || grupo.proveedor === true || !fila) return '';
  if (!(fila.autor_rol === 'cliente' || fila.autor_rol === 'operador_extra')) return '';
  const t = String(fila.texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9$\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 120 || !/\b(cuenta|cta)\b/.test(t) || /\d{8,}/.test(t.replace(/\s/g, ''))) return '';
  const nombra = Object.keys(PAISES_CUENTA).filter(k => new RegExp('\\b(?:' + PAISES_CUENTA[k] + ')\\b').test(t));
  if (nombra.length > 1 || /\b(usdt|tether|binance|bep20|trc20|zelle)\b/.test(t)) return '';
  const pais = nombra[0] || 'ecuador', DE_PAIS = '(?:' + Object.values(PAISES_CUENTA).join('|') + ')';
  if (!nombra.length && /\bpesos\b/.test(t)) return '';
  if (nombra.length && (/\b(?:para|pa)\s+(?:\w+\s+){0,2}(?:enviar\w*|envios?|mandar\w*|giros?|remesas?|pedidos?|comprar\w*)\b/.test(t)
    || new RegExp('\\b(?:pagar|pasar|transferir|depositar)\\w*\\s+(?:\\S+\\s+){0,3}(?:a|hacia)\\s+' + DE_PAIS + '\\b').test(t))) return '';
  if (/\b(esa|esta|mi|mis|su|tu|otra)\s+(cuenta|cta)\b|\b(llave|saqu\w+|cancel\w+|bloque\w+|descont\w+|equivoc\w+|mala|error|cliente|proveedor|no\s+(tengo|puedo|pas\w+)|se\s+envio|me\s+(diste|pasaste|enviaste|mandaste)|te\s+pase|ya\s+(pase|te|le))\b/.test(t)) return '';
  const PARA = '(?:para|pa)\\s+(?:\\w+\\s+)?(?:pagar\\w*|pasar\\w*|deposit\\w*|transfer\\w*|abonar\\w*|pago|abono|hoy)';
  if (/\b(debo|total|saldo|cuanto|resta)\b/.test(t) && !new RegExp('\\b(?:cuenta|cta)\\s+' + PARA).test(t)) return '';
  // (30/12) "pásenme una cuenta", "envíeme la cuenta": las formas de usted y ustedes. "le pasé la cuenta" o "no me pasen la cuenta" no la piden.
  const USTED = /\b(?:pas|mand|envi)é(?![a-zñ])/i.test(String(fila.texto || '').normalize('NFC')) ? '' : '(?<!\\b(?:no|se|le|les|te|lo|la|ya|no\\s+me)\\s)(?:pase(?:n|me|nme)?|mande(?:n|me|nme)?|envie(?:n|me|nme)?|den?me|den|regalenme|indiquenme|compartanme|facilitenme)|';
  const PIDE = '(?:me\\s+)?(?:' + USTED + 'pasa(?:s|n|me|nme|rme)?|pasar|da(?:me|s|n)?|manda(?:s|n|me|r|rme)?|envia(?:s|n|me|r|rme)?|indica(?:s|n|me|r)?|regala(?:me|s)?|comparte(?:me)?|facilita(?:me|s)?|necesito|quiero|cual\\s+es|a\\s+que|en\\s+que|que)';
  if (new RegExp('\\b' + PIDE + '\\s+(?:(?:por|favor|porfa|porfavor|amigo|tu|el|numero|nro|de|la|una)\\s+){0,5}(?:cuenta|cta)\\b').test(t)) return pais;
  if (new RegExp('\\b(?:cuenta|cta)\\s+(?:' + PARA + '|del\\s+dia|de\\s+hoy|disponible)\\b').test(t)) return pais;
  return new RegExp('^(?:(?:hola|buenas?|buenos|buen|dias?|tardes?|noches?|amigo|bro)\\s+)*(?:la\\s+)?(?:cuenta|cta)(?:\\s+(?:(?:de|para|en)\\s+)?' + DE_PAIS + ')?(?:\\s+(?:para\\s+recibir|por\\s+favor|porfa|porfavor|amigo|hoy))*$').test(t) ? pais : '';
}
// El cliente pide SU DEUDA o su saldo actualizado (Kelvin, 23/12): "me puedes pasar mi deuda actualizada", "cuánto te debo", "mi estado de
// cuenta". El bot no da el numero (lo pasa la operadora): solo avisa que se la envian. Un pago ("te paso para la deuda"), un monto o
// "¿cuánto debo pagar por...?" (una cotizacion) no son este pedido.
// Devuelve '' (no la pide), 'deuda', 'ayer' (lo que quedo debiendo de ayer: "para pagarte lo de ayer") o 'tasa' ("no sé en cuánto estaba la
// tasa"). La tasa de ayer no se le da: la hoja solo trae la de hoy y pagaria mal (Kelvin, 23/12: "mejor que un operador la atienda").
function pideDeuda(grupo, fila){
  if (!grupo || grupo.tipo !== 'cliente' || grupo.proveedor === true || !fila || fila.tipo === 'captura') return '';
  if (!(fila.autor_rol === 'cliente' || fila.autor_rol === 'operador_extra')) return '';
  const t = String(fila.texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9$\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 140 || /[\d$]/.test(t)) return '';
  const deAntes = /\b(?:ayer|anoche|antier|anteayer)\b/.test(t), si = deAntes ? 'ayer' : 'deuda';
  if (/\b(recarg\w+|clientes?|me\s+(?:debe\w*|deben)|(?:te|le|les)\s+(?:paso|mando|envio|pago|pase|pague)|ya\s+(?:pague|pase|cancele|abone|(?:te|le|les|me)\b)|abon\w+|no\s+(?:tengo|debo|puedo|es)|gracias\s+por)\b/.test(t)) return '';
  if (/\bcuanto\s+(?:te|le|les)\s+tengo\b(?!\s+que)/.test(t)) return si;
  if (deAntes && /\bpara\s+(?:pagar|cancelar)\w*\s+(?:lo|los|las|la|el)\b/.test(t)) return 'ayer';
  // la tasa de ayer; "¿a cómo estaba la tasa para Colombia?" (sin "ayer") puede ser la de hoy: sigue siendo una consulta de tasa
  if (!/\bhoy\b/.test(t) && (deAntes || !RX_PAIS_TASA.test(t)) && /\b(?:cuanto|como|cual)\s+(?:estaba|estuvo|era|fue)\s+(?:la\s+)?tasa\b/.test(t)) return deAntes ? 'ayer' : 'tasa';
  if (/\b(?:cual|recuerd\w+|pasa\w*|dime|dame)\b.*\btasa\s+(?:de\s+)?(?:ayer|anoche|antier)\b/.test(t)) return 'ayer';
  if (/\bcuanto\s+(?:es\s+)?(?:(?:te|le|les)\s+)?(?:(?:lo\s+)?que\s+)?(?:(?:te|le|les)\s+)?(?:debo|adeudo|estoy\s+debiendo|quede\s+debiendo)\b(?!\s+(?:de\s+)?(?:pagar|pasar|enviar|mandar|depositar|transferir|dar)\w*)/.test(t)) return si;
  const DEUDA = '(?:deudas?|estado\\s+de\\s+cuenta|(?:mi|el)\\s+saldo|saldo\\s+(?:pendiente|actual\\w*|total)|lo\\s+que\\s+(?:(?:te|le|les)\\s+)?debo)';
  if (!new RegExp('\\b' + DEUDA + '\\b').test(t)) return '';
  if (/\b(?:pas(?:a|as|an|ar|ame|anme|arme|e|en)|mand(?:a|as|an|ar|ame|anme|arme|e|en)|envi(?:a|as|an|ar|ame|anme|arme|e|en)|dar?|das|dan|dame|darme|dime|decir|decirme|regal\w+|indic\w+|actualiz(?:a|as|an|ar|ame|arme)|quiero|quisiera|necesito|saber|cual|cuanto|como\s+(?:va|esta|quedo|quedamos))\b/.test(t)) return si;
  // sin verbo solo si es corto: "mi deuda porfa", "buen día, deuda actualizada"
  return new RegExp('^(?:(?:hola|buenas?|buenos|buen|dias?|tardes?|noches?|amig[oa]s?|bro|la|mi)\\s+)*' + DEUDA + '(?:\\s+(?:actualizad[ao]|total|de\\s+hoy|hoy|por\\s+favor|porfa\\w*|porfis|amig[oa]s?))*$').test(t) ? si : '';
}
// Respuesta corta con el pais tras pedir la tasa sin pais ("Para colombia amigo", "Colombia"):
function esSeguimientoPaisTasa(grupo, fila){
  if (!grupo || grupo.tipo !== 'cliente' || !fila) return false;
  if (!(fila.autor_rol === 'cliente' || fila.autor_rol === 'operador_extra')) return false;
  const t = String(fila.texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (!t || t.length > 45 || t.split(/\s+/).length > 5 || /\d{6,}/.test(t.replace(/[\s\-]/g, ''))) return false;
  if (/[?¿]/.test(t) || /\b(hay|tienen|hola|buenos|buenas)\b/.test(t)) return false;
  return RX_PAIS_TASA.test(t);
}
// "reporte del dia" / "cierre del dia" / "reporte total" / "cierre total" / "corte del dia" / "corte total":
// reporte TOTAL del dia en el grupo de un banco (suma Corte 1 + 2 + 3... y compara contra todos los RST cobrados del dia).
function esCierreDia(grupo, fila){
  const t = String((fila && fila.texto) || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  return !!grupo && grupo.tipo === 'destino' && !!fila && t.length > 0 && t.length <= 60
    && /\b(reporte|cierre|corte)\s+(del\s+dia|diario|total|final)\b/.test(t);
}
// "corte hasta aqui" / "corte" / "dame el corte" / "reporte" / "reporte hasta aqui" de un cobrador en el grupo de un BANCO. Corto, y no de Kelvin.
// (Lo usan "Hace Falta Publicar?" y "Decidir Publicacion".)
function esCorte(grupo, fila){
  const t = String((fila && fila.texto) || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (esCierreDia(grupo, fila)) return false;
  // (Kelvin, la operadora y los de operadores_caja no son cobradores: su "corte" no es el corte de un cobrador)
  return !!grupo && grupo.tipo === 'destino' && !!fila && !puedeConfirmarCaja(grupo, fila) && t.length > 0 && t.length <= 60 && /\b(corte|reporte)\b/.test(t);
}
// "recibido 4100" (o solo "recibido") de KELVIN o de la OPERADORA en el grupo de un banco, CITANDO el "corte hasta aqui" de un
// cobrador: el cobrador entrego el efectivo y se anota la entrega (27/11). Corto y con cita.
// Ademas de Kelvin y la operadora del grupo, los numeros de grupos_mayor.operadores_caja (Kelvin, 27/11; los numeros estan en
// Supabase, no en el codigo, porque el repositorio es publico). Se comparan los ultimos 9 digitos.
function puedeConfirmarCaja(grupo, fila){
  if (!fila) return false;
  if (fila.autor_rol === 'kelvin' || fila.autor_rol === 'operadora') return true;
  const mio = String(fila.autor_numero || '').replace(/\D/g, '').slice(-9);
  return !!mio && String((grupo && grupo.operadores_caja) || '').split(/[,;\s]+/).some(n => n.replace(/\D/g, '').slice(-9) === mio);
}
function esRecibido(grupo, fila){
  const t = String((fila && fila.texto) || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  return !!grupo && grupo.tipo === 'destino' && !!fila && puedeConfirmarCaja(grupo, fila)
    && !!(fila.datos && fila.datos.cita_id) && t.length > 0 && t.length <= 60 && /\brecibid[oa]s?\b/.test(t);
}
// (10/12) La SUMA que escribe el cobrador despues de su "corte" / "cierre del dia" en el grupo de un BANCO: "1.490$ ✅🚛", "2,160$",
// "2.581,25$", "6,126.25$$". Solo el monto (con $ o ✅) y nada mas: "140$ Luis" o "-6$ ligas" (un gasto) no son su suma.
// Devuelve el monto, o null. (Kelvin, la operadora y los de operadores_caja no son cobradores.)
function sumaDelCobrador(grupo, fila){
  if (!grupo || grupo.tipo !== 'destino' || !fila || puedeConfirmarCaja(grupo, fila)) return null;
  const d = fila.datos || {};
  if (d.editado_id || d.borrado_id || ['rst', 'rct', 'mixto', 'beneficiario', 'captura'].indexOf(fila.tipo) !== -1) return null;
  const raw = String(fila.texto || '').trim();
  if (!raw || raw.length > 30 || !/[$✅✔☑]/.test(raw) || /\p{L}/u.test(raw) || /-\s*\$?\s*\d/.test(raw)) return null;
  const nums = raw.match(/\d[\d.,]*/g) || [];
  if (nums.length !== 1) return null;
  // formato latino o gringo: el ultimo punto/coma es decimal si le siguen 1 o 2 cifras ("311.25", "2.581,25"); con 3 son miles ("1.490")
  const s = nums[0].replace(/[.,]+$/, ''), u = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  const v = (u === -1 || s.length - u - 1 === 3) ? parseFloat(s.replace(/[.,]/g, '')) : parseFloat(s.slice(0, u).replace(/[.,]/g, '') + '.' + s.slice(u + 1));
  return isNaN(v) ? null : Math.round(v * 100) / 100;
}
// "anular" / "no cayo" / "reboto" / "devuelto" / "se regreso" de Kelvin/operadora citando un pago o pedido en el grupo del cliente (01/12):
function esAnularMovimiento(grupo, fila){
  const t = String((fila && fila.texto) || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  return !!grupo && grupo.tipo === 'cliente' && !!fila && puedeConfirmarCaja(grupo, fila)
    && !!(fila.datos && fila.datos.cita_id) && t.length > 0 && t.length <= 60
    && /\b(anular|anulado|no\s+cayo|no\s+llego|reboto|rebotado|devuelto|devolvio|se\s+regreso|regreso|reversado|reverso)\b/.test(t);
}
// Alguien cita un RST en un grupo de BANCO y escribe SOLO el monto (ej. "300", "300$", "$300", "Monto 300"):
// sirve cuando el RST llego sin monto o lo editaron (WhatsApp cifra ediciones) para que igual sume en el corte (16/12).
function montoCitadoEnBanco(grupo, fila){
  if (!grupo || grupo.tipo !== 'destino' || !fila || !(fila.datos && fila.datos.cita_id)) return null;
  const raw = String(fila.texto || '').trim();
  if (!raw || raw.length > 35 || /[✅🚛❌✖]/u.test(raw)) return null;
  const t = raw.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (/\b(corte|reporte|cierre|recibid[oa]s?|verific|danad|cobrad)\b/.test(t)) return null;
  const m = t.match(/^(?:(?:monto|valor|son|es|de)\s*[:.]?\s*)?\$?\s*(\d{1,5}(?:[.,]\d{1,3})?)\s*(?:\$|usd|dolares?)?\.?$/);
  if (!m) return null;
  const s = m[1];
  const ult = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  const v = ult === -1 ? parseFloat(s) : ((s.length - ult - 1 === 3) ? parseFloat(s.replace(/[.,]/g, '')) : parseFloat(s.slice(0, ult).replace(/[.,]/g, '') + '.' + s.slice(ult + 1)));
  return (v > 0 && v <= 50000) ? (Math.round(v * 100) / 100) : null;
}
// (Kelvin, 16/12) Entrega de efectivo en el grupo COBROS ("Entrega a marcelo 11770", "Entrega proveedor $5,000", "Entrega JK 2000"):
// se anota en entregas_cobradores (como entrega JK/proveedor) y en vigilancia_rst_mayor como "COBROS ENTREGA -monto$" para restar en COBROS
// y salir aparte en "Menos entregas" (NO en gastos).
function entregaEnCobros(grupo, fila){
  if (!grupo || grupo.tipo !== 'destino' || !/\bcobros\b/.test(quitar(grupo.nombre)) || !fila) return null;
  const txt = String(fila.texto || '').trim();
  const tn = quitar(txt);
  if (!txt || /\b(corte|reporte|cierre|recibid[oa]s?|saldo disponible)\b/.test(tn)) return null;      // ("Saldo disponible" = la respuesta del bot, 21/12)
  if (!/\b(entreg[ao]s?|entregad[ao]s?|entregue)\b/.test(tn)) return null;
  const aNum = raw => {
    const s = String(raw || '').replace(/[^0-9.,]/g, '').replace(/[.,]+$/, '');
    if (!s) return null;
    const u = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    if (u === -1) return parseFloat(s);
    const dec = s.slice(u + 1);
    const v = (dec.length === 3) ? parseFloat(s.replace(/[.,]/g, '')) : parseFloat(s.slice(0, u).replace(/[.,]/g, '') + '.' + dec);
    return isNaN(v) ? null : v;
  };
  let mVal = null;
  // (20/12) una @mencion o un numero de 7+ cifras seguidas es un TELEFONO, no un monto: el 18/12 una nota de Kelvin
  // ("@<telefono> no paso (-$ entregas)") se anoto como entrega de 15 cifras y tumbo el cierre del dia de todos los bancos.
  const txtN = txt.replace(/@\S+/g, ' ').replace(/\d{7,}/g, ' ');
  const tnN = quitar(txtN);
  const mK = tnN.match(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*k\b/);
  const mUsd = txtN.match(/\$\s*(\d[\d.,]*)|(\d[\d.,]*)\s*(?:\$|usd\b|dolares?\b)/i);
  const mSuelto = txtN.match(/(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)(?![\d.,])/);
  if (mK) mVal = parseFloat(mK[1].replace(',', '.')) * 1000;
  else if (mUsd) mVal = aNum(mUsd[1] || mUsd[2]);
  else if (mSuelto) mVal = aNum(mSuelto[1]);
  if (!(mVal > 0 && mVal <= 100000)) return null;      // mas de 100.000$ no es un monto (20/12)
  const monto = Math.round(mVal * 100) / 100;
  const mDest = txt.match(/\b(?:entreg[ao]s?|entregad[ao]s?|entregue)\s+(?:a\s+)?([A-Za-zÁÉÍÓÚáéíóúÑñ][A-Za-zÁÉÍÓÚáéíóúÑñ ]{1,30})/i);
  const destL = mDest ? mDest[1].replace(/\s+/g, ' ').trim() : '';
  const dest = (destL && destL.toLowerCase() !== 'a') ? destL : 'JK / Proveedor';      // "Entrega a @<mencion>" -> sin nombre
  return { monto, destinatario: dest, nota: txt.replace(/\s+/g, ' ').slice(0, 120) };
}
// El nombre del banco para los resumenes. (Lo usan "Decidir Publicacion" y "Armar Saldo Disponible".)
function nombreBancoBonito(nom){
  const q = quitar(String(nom || '')).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/pichincha/.test(q)) return 'Pichincha';
  if (/guayaquil/.test(q)) return 'Guayaquil';
  if (/produbanco/.test(q)) return 'Produbanco';
  if (/pacifico/.test(q)) return 'Pacífico';
  if (/\bjep\b/.test(q)) return 'Coop JEP';
  if (/bolivariano/.test(q)) return 'Bolivariano';
  if (/solidario/.test(q)) return 'Solidario';
  if (/austro/.test(q)) return 'Austro';
  if (/internacional/.test(q)) return 'Internacional';
  if (/bolivares/.test(q)) return 'Bolívares';
  if (/cobros/.test(q)) return 'Cobros';
  return q ? q.replace(/\b\w/g, c => c.toUpperCase()) : 'Banco';
}
// "si", "sí", "siii", "claro", "correcto", "👍" = 'si' | "no", "nop", "negativo" = 'no' | lo demas = ''. Solo mensajes CORTOS:
// un "no tengo el codigo todavia, ya se lo paso" no es contestar la pregunta. "no se" (no sé) tampoco.
function respuestaSiNo(texto){
  const t = String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (!t || t.length > 40) return '';
  if (/^(?:👍|✅|✔️?|👌)+$/u.test(t.replace(/\s+/g, ''))) return 'si';
  if (/^[^a-z0-9]*(?:si+|sip|sep|claro|correcto|exacto|afirmativo|asi es|eso es|ese mismo|es correcto|ok si|okey si)\b/.test(t)) return 'si';
  if (/^[^a-z0-9]*no\s+se\b/.test(t)) return '';
  if (/^[^a-z0-9]*(?:no+|nop|nope|negativo)\b/.test(t)) return 'no';
  return '';
}
// "ya está cobrado", "ese ya lo cobraron" (respuesta a "¿Ese es el retiro corregido?", Kelvin 21/12). "ya no lo cobraron" o una pregunta, no.
function diceYaCobrado(texto){
  const t = String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (!t || t.length > 80 || /[?¿]/.test(t)) return false;
  return /\bya\s+(?:(?:lo|la|me|se|fue|esta|estaba|ha|han|habia|habian|sido|ese|este|el|retiro)\s+)*(?:cobrad[oa]|cobraron|cobro|cobre|retirad[oa]|retiraron)\b/.test(t);
}
// Respuestas a "¿Lo anulamos?" que significan SI ANULALO aunque empiecen por "no" (caso Angel Prueba, 16/12: "no, ese no era para ustedes"):
function quiereAnularBorrado(texto){
  const t = String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (!t || t.length > 90) return false;
  if (/\bno\s+(?:lo\s+)?(?:anul|cancel|borr)/.test(t)) return false;
  return /\b(no\s+(?:era|es)\s+(?:para\s+)?(?:ustedes|aqui|aca|este\s+grupo)|era\s+para\s+otr[oa]|me\s+equivoque|equivocacion|por\s+error|no\s+(?:lo\s+)?(?:cobren|cobre|pasen|pase|hagan|procesen|retiren|va)|anula(?:lo|rlo)|anulen(?:lo)?|cancela(?:lo|rlo)|cancelen(?:lo)?)\b/.test(t);
}
'@

# ===================== CODIGO: ¿HACE FALTA PUBLICAR? (Fase 2) =====================
$hacePublicarCode = @'
// ===== ¿HACE FALTA PUBLICAR ALGO? =====
// Un filtro barato: casi todos los mensajes de los grupos NO son un retiro, y asi no se consulta Redis ni
// Supabase para ellos. Pasa solo:
//   - un RST/RCT (o una foto que habla de un retiro) que escribio el CLIENTE o su operador extra en su grupo;
//   - un PEDIDO a un pais (beneficiario: la cuenta a la que hay que pagar) del cliente: por ahora SOLO vista previa (26/11);
//     o un PEDAZO de pedido (un monto o un correo suelto, datos.pieza) que se junta con la cuenta de al lado (27/11);
//   - una respuesta en un grupo de DESTINO ("Verificar", "se dañó"...) que cita un mensaje;
//   - Solidario: el cobrador que cita nuestro RST y escribe "temporal" (la clave temporal en vivo), o el cliente que la manda;
//   - JEP: un cliente que QUIERE hacer un RST ("quiero retirar por JEP") aunque no mande datos, o el cobrador
//     que avisa en el grupo de JEP, citando nuestro mensaje, que ya esta en el cajero ("listo, ya estoy aca").
//   - un "si" / "no" corto del cliente: puede ser la respuesta a "¿Su retiro es de Produbanco?" ("Decidir Publicacion" lo confirma);
//   - una FOTO del cliente: puede ser la captura de su pago (se lee con IA para el saldo, 27/11, y se pasa a Captures USDT, 08/12);
// Lo que Kelvin o la operadora escriban en un grupo de cliente nunca dispara nada.
__PUBLICAR_COMUN__
__SI_NO__
__DISPONIBILIDAD__
const fila = $('Decidir').first().json;
const ent = $('Cuando lo Llama el Bot').first().json || {};
const grupo = ent.grupo || {};
const guardada = $('Guardar en Supabase').first().json || {};
if (!guardada.id) return [];                          // no se pudo guardar (mensaje repetido): no se publica nada
const d = fila.datos || {};
const regs = Array.isArray(d.registros) ? d.registros : [];
const hayRetiro = regs.some(r => r.tipo === 'rst' || r.tipo === 'rct');
const hayPedido = regs.some(r => r.tipo === 'beneficiario');
const delCliente = fila.autor_rol === 'cliente' || fila.autor_rol === 'operador_extra';
const t = String(fila.texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// (un mensaje con UN numero de 6 digitos puede ser la clave temporal de Solidario que el cobrador pidio: "Decidir Publicacion" lo confirma)
// (cabecera: la 1ra palabra del nombre del cliente, para buscar como pasa la operadora sus pedidos en los grupos de paises, 27/11)
const cabeceraCliente = String(fila.cliente_nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 3)[0] || '';
// Cerrar o liberar tasa en el grupo de un cliente mayorista (30/11):
if (esLiberarTasa(grupo, fila)) return [{ json: { motivo: 'liberar_tasa', cabecera: cabeceraCliente } }];
if (esCerrarTasa(grupo, fila)) return [{ json: { motivo: 'cerrar_tasa', cabecera: cabeceraCliente } }];
// Anular un pago que reboto/no cayo o un pedido cancelado citandolo (Kelvin/operadora, 01/12):
if (esAnularMovimiento(grupo, fila)) return [{ json: { motivo: 'anular_movimiento', cabecera: cabeceraCliente } }];
// (21/12) Pide la cuenta para pagar, o pregunta si hay moneda: antes que los pedazos ("¿hay $300 por Zelle?" no es el monto de un pedido).
if (delCliente && !hayRetiro && !hayPedido && pideCuentaDelDia(grupo, fila)) return [{ json: { motivo: 'cuenta_dia', cabecera: cabeceraCliente } }];
// (23/12) Pide su deuda actualizada: se le dice que la operadora se la envia (antes solo se le devolvia el saludo).
if (delCliente && !hayRetiro && !hayPedido && pideDeuda(grupo, fila)) return [{ json: { motivo: 'deuda', cabecera: cabeceraCliente } }];
// (28/12: "¿hay efectivo en Mérida?" se lee como un pedido de efectivo por la ciudad; si es SOLO la pregunta, se contesta la pregunta)
if (grupo.tipo === 'cliente' && delCliente && grupo.proveedor !== true && !hayRetiro && fila.tipo !== 'captura' && ((!hayPedido && !esConsultaTasa(grupo, fila) && preguntaDisponibilidad(fila.texto)) || preguntaEfectivoJK(fila.texto))) return [{ json: { motivo: 'disponibilidad', cabecera: cabeceraCliente } }];
// Un DATO SUELTO corto (un celular, un codigo, un monto, solo el banco): puede venir despues de la FOTO de un RST (Kelvin, 20/12).
// Pasa para que "Decidir Publicacion" mire si hubo esa foto hace poco; si no la hubo, no hace nada.
const datoSuelto = fila.tipo !== 'captura' && t.length > 0 && t.length <= 80 && !/[a-z]{3,}.*[a-z]{3,}.*[a-z]{3,}.*[a-z]{3,}/.test(t.replace(/\b(banco|codigo|codigos|cedula|celular|telefono|monto|c1|c2|ci|tlf)\b/g, ''))
  && (/\d{3,}/.test(t) || /^\W*(banco\s+)?(del\s+)?(pichincha|guayaquil|produbanco|pacifico|bolivariano|solidario|jep|austro|internacional)\W*$/.test(t));
if (grupo.tipo === 'cliente' && delCliente && (hayRetiro || hayPedido || d.pieza || datoSuelto || (d.abono_efectivo && grupo.proveedor !== true) || d.pide_texto || quiereJep(fila.texto) || codigoTemporalDe(fila.texto) || respuestaSiNo(fila.texto) || diceYaCobrado(fila.texto) || quiereAnularBorrado(fila.texto))) return [{ json: { motivo: 'cliente', cabecera: cabeceraCliente } }];
// Consulta de tasa del dia o pais, o una cotizacion (30/11; desde el 21/12 se le contesta al cliente):
if (grupo.tipo === 'cliente' && delCliente && !hayRetiro && !hayPedido && (esConsultaTasa(grupo, fila) ? (!d.pieza || montoDeConsulta(fila.texto)) : (!d.pieza && esSeguimientoPaisTasa(grupo, fila)))) return [{ json: { motivo: 'consulta_tasa', cabecera: cabeceraCliente } }];
// Una FOTO del cliente (sin un RST en el pie): puede ser la captura de su PAGO. "Leer Pago" la lee con IA, como en el detal (27/11).
// (la de un PROVEEDOR no es el pago de un cliente: ni se lee, ni va a Captures, ni lleva sticker; Kelvin 10/12)
if (grupo.tipo === 'cliente' && delCliente && fila.tipo === 'captura' && grupo.proveedor !== true) return [{ json: { motivo: 'foto', cabecera: cabeceraCliente } }];
// Una FOTO pegada en un grupo de BANCO (ej. Pacifico, Bolivares Efectivo, Pichincha...): puede ser un RST en foto sin monto en texto.
// Se lee con "Leer Pago" para sacar el monto y anotarlo en vigilancia_rst_mayor (asi suma en el corte/reporte al reaccionar ✅).
if (grupo.tipo === 'destino' && fila.tipo === 'captura' && !esCorte(grupo, fila) && !esCierreDia(grupo, fila) && !esRecibido(grupo, fila)) {
  const gNom = quitar(grupo.nombre);
  if (/\b(pichincha|guayaquil|produbanco|pacifico|jep|bolivariano|solidario|austro|internacional|bolivares|cobros)\b/.test(gNom)) {
    return [{ json: { motivo: 'foto', cabecera: '' } }];
  }
}
// Reporte / cierre TOTAL del dia en el grupo de un banco ("reporte del dia" / "cierre del dia"):
if (esCierreDia(grupo, fila)) return [{ json: { motivo: 'cierre_dia', cabecera: '' } }];
// Un cobrador pide su CORTE en el grupo de su banco ("corte hasta aqui"): se le dice cuanto cobro desde su ultimo corte (27/11).
if (esCorte(grupo, fila)) return [{ json: { motivo: 'corte', cabecera: '' } }];
// Kelvin o la operadora: "recibido 4100" citando el corte de un cobrador -> se anota la entrega (27/11).
if (esRecibido(grupo, fila)) return [{ json: { motivo: 'recibido', cabecera: '' } }];
// Entrega de efectivo a proveedor / JK en el grupo COBROS ("Entrega a marcelo 11770", 16/12): se anota en entregas_cobradores.
if (entregaEnCobros(grupo, fila)) return [{ json: { motivo: 'entrega_cobros', cabecera: '' } }];
// Alguien cita un RST en un grupo de banco con solo el monto ("300" / "300$") para completarlo/corregirlo en el corte (16/12):
if (montoCitadoEnBanco(grupo, fila) !== null) return [{ json: { motivo: 'monto_citado', cabecera: '' } }];
// RST pegado a mano en un grupo de banco SIN monto: avisar en Avisos para que lo citen con el monto (16/12):
if (grupo.tipo === 'destino' && regs.some(r => r.tipo === 'rst' && (r.monto_usd === null || r.monto_usd === undefined))) return [{ json: { motivo: 'rst_sin_monto', cabecera: '' } }];
// La SUMA del cobrador despues de su corte ("1.490$ ✅🚛"): "Decidir Publicacion" la compara con la del bot y avisa si no cuadra (10/12).
if (sumaDelCobrador(grupo, fila) !== null) return [{ json: { motivo: 'suma_cobrador', cabecera: '' } }];
// El cliente edito un mensaje suyo. Solo importa si lo que edito fue un RST/RCT o una cuenta: eso lo mira
// "Decidir Publicacion" contra los mensajes recientes del grupo.
if (grupo.tipo === 'cliente' && delCliente && d.editado_id) return [{ json: { motivo: 'edicion' } }];
// Alguien BORRO un mensaje en el grupo de un cliente (08/12): "Decidir Publicacion" mira si era un pedido o un RST del cliente.
// (el aviso de borrado no siempre dice quien borro: eso lo dice la fila original)
if (grupo.tipo === 'cliente' && d.borrado_id && grupo.proveedor !== true) return [{ json: { motivo: 'borrado', cabecera: cabeceraCliente } }];
// Un RST de OTRO banco pegado en el grupo de un banco: se avisa en el momento en avisos (03/12).
if (grupo.tipo === 'destino' && regs.some(r => r.tipo === 'rst' && r.datos && r.datos.otro_banco)) return [{ json: { motivo: 'otro_banco', cabecera: '' } }];
if (grupo.tipo === 'destino' && d.cita_id && /verific|verifiq|correg|corrij|\bdan(o|ado)\b|salio dan|se dano/.test(t)) return [{ json: { motivo: 'banco' } }];
if (grupo.tipo === 'destino' && d.cita_id && /\bjep\b/.test(quitar(grupo.nombre)) && cobradorListo(fila.texto)) return [{ json: { motivo: 'jep' } }];
if (grupo.tipo === 'destino' && d.cita_id && pideTemporal(fila.texto)) return [{ json: { motivo: 'temporal' } }];
// Un SALUDO del cliente (21/12, Kelvin): "Decidir Publicacion" se lo devuelve, como el detal. Un mensaje largo no (no es solo un saludo).
if (grupo.tipo === 'cliente' && delCliente && grupo.proveedor !== true && String(fila.texto || '').length <= 160 && saludoDelCliente(fila.texto))
  return [{ json: { motivo: 'saludo', cabecera: cabeceraCliente } }];
// (22/12) Un pedido pasado al grupo de un pais: "Decidir Publicacion" mira si con el se acabo la moneda que anotaron ("hay bs hasta 3000").
if (grupo.tipo === 'destino' && monedaDelGrupoJK(grupo.nombre) && pedidoDeFilaJK(fila, monedaDelGrupoJK(grupo.nombre), 0)) return [{ json: { motivo: 'pedido_moneda', cabecera: '' } }];
return [];
'@
$hacePublicarCode = $hacePublicarCode.Replace('__PUBLICAR_COMUN__', $publicarJs).Replace('__SI_NO__', $siNoJs)

# ===================== CODIGO: DECIDIR PUBLICACION (Fase 2) =====================
$decidirPublicacionCode = @'
// ===== MAYOR, FASE 2: QUE SE PUBLICA, DONDE Y A QUIEN SE LE CONTESTA =====
// Reglas de "EJEMPLOS PARA EL BOT/protocolo_rst_rct.md" y de Kelvin (24/11). Sale una lista de ENVIOS: cada
// item es UN mensaje de WhatsApp (texto o sticker). Este nodo no manda nada; los manda "Enviar".
//
//   RST/RCT completo del cliente  -> bloque al grupo del banco (en horario) o a COBRAR MAÑANA (fuera de horario;
//                                    los que se vencen el mismo dia llevan "cobrar hoy") + sticker "RST Recibido"
//   RST/RCT incompleto            -> al cliente, citando su mensaje: que datos faltan
//   foto con pie de retiro        -> al cliente: que lo mande en texto
//   el banco cita nuestra publicacion con "Verificar" / "se dañó" -> al banco y al cliente
//
// MODO 'ensayo': NADA sale a bancos ni a clientes; todo va junto, como vista previa, al grupo de avisos.
// MODO 'real': publica, pero solo para los grupos de clientes con grupos_mayor.publicar = true.
// Nunca se escribe a un grupo que no este en la tabla grupos_mayor (lista blanca), salvo avisos y el grupo del propio cliente.
const MODO = '__MODO__';
const GRUPO_AVISOS = '__GRUPO_AVISOS__';
const STICKER_RST = '__STICKER_BASE__sticker-rst-recibido.webp';
// La foto del PAGO del cliente se pasa a "Captures USDT" y al cliente se le deja este sticker (Kelvin, 08/12; el mismo del detal).
const STICKER_VERIFICANDO = '__STICKER_BASE__sticker-verificando-su-deposito.webp';
__HORARIO_JK__
__PUBLICAR_COMUN__
__SI_NO__
// (Kelvin, 04/12: al cliente que manda el RST sin banco, o en una foto, se le pide SOLO en texto, en orden y con el nombre del banco)
const TEXTO_RST_EN_TEXTO = 'Por favor, envíe su RST solo en texto, en un solo mensaje y con el nombre del banco, así:\nBanco:\nCódigos:\nTeléfono Y/o cédula:\nMonto: $';
// (Kelvin, 20/12) Un RST en FOTO sin el texto escrito (o la foto y despues los datos sueltos): corto y claro.
const TEXTO_FOTO = 'Para procesar su RST, por favor envíelo todo escrito en un solo mensaje, con el nombre del banco. No se aceptan fotos.';
const TEXTO_BANCO_VERIFICAR = 'ok, procedo a mandar a verificar y corregir';
const TEXTO_BANCO_CAJERO = 'Van varios RST devueltos en pocos minutos: puede ser el cajero. Por favor pruebe este en otro cajero. Si sigue sin salir, cítelo otra vez con "Verificar" y se lo pido al cliente.';
const VENTANA_CAJERO_MIN = 10;
const TEXTO_CLIENTE_VERIFICAR = 'Por favor verifique, corrija y envíe nuevamente todos los datos en un solo texto.';
const TEXTO_CLIENTE_DANADO = 'Estimado cliente, su código se dañó / no pudo ser cobrado. Por favor genere un nuevo código de retiro para poder saldar el saldo pendiente.';
const TEXTO_CLIENTE_EDITO = 'Vimos que editó su mensaje, pero WhatsApp no nos deja leer las ediciones. Por favor envíe los datos de nuevo, completos y en un solo texto.';
const TEXTO_SIN_BANCO = TEXTO_RST_EN_TEXTO;
// Pedido / RST BORRADO (Kelvin, 08/12): se le pregunta si lo anulamos; si dice si y ya fue procesado, no se puede.
const TEXTO_BORRADO_PEDIDO = 'Vimos que borraste este pedido: {resumen}\nEse pedido que borraste ya fue anotado para despacharte. ¿Lo anulamos? Responde *sí* o *no*.';
const TEXTO_BORRADO_RST = 'Vimos que borraste este retiro: {resumen}\nEse retiro que borraste ya fue anotado para cobrarlo. ¿Lo anulamos? Responde *sí* o *no*.';
const TEXTO_BORRADO_NO = 'Perfecto 👍 Lo dejamos anotado como estaba.';
const TEXTO_BORRADO_ANULADO_PEDIDO = 'Listo ✅ Ese pedido quedó anulado, no se va a despachar.';
const TEXTO_BORRADO_ANULADO_RST = 'Listo ✅ Ese retiro quedó anulado, no se va a cobrar.';
const TEXTO_BORRADO_REGISTRO_PEDIDO = '📝 Este es el pedido que borraste:';
const TEXTO_BORRADO_REGISTRO_RST = '📝 Este es el retiro que borraste:';
const TEXTO_BORRADO_YA_PEDIDO = 'Ese pedido ya fue procesado, por eso no se puede anular.';
const TEXTO_BORRADO_YA_RST = 'Ese retiro ya fue pasado al banco, por eso no se puede anular.';
// (Kelvin, 12/12) Un retiro que el bot YA publico en el banco y el cliente edita o anula: se le contesta a esa publicacion
// en el grupo del banco para que nadie lo cobre (caso Mario E: el mismo RCT de LUIS 500$ quedo publicado dos veces en PICHINCHA).
const TEXTO_BANCO_NO_COBRAR = '⚠️ NO COBRAR ⚠️\n{cual}\n{porque}\nSi ya lo cobraron, avisen aquí.';
const NO_COBRAR_EDITO = 'El cliente lo editó: se le pidió que lo mande de nuevo. Cobren solo el que llegue corregido.';
const NO_COBRAR_ANULO = 'El cliente lo anuló.';
// (Kelvin, 16/12) el mismo RST (mismo codigo) mandado otra vez con OTRO monto es una CORRECCION, no un repetido
const NO_COBRAR_CORREGIDO = 'El cliente lo mandó corregido con otro monto: cobren solo el nuevo.';
// (Kelvin, 21/12) la foto de un retiro que ya mando escrito: se le pregunta si es el corregido
const TEXTO_FOTO_CORREGIDO = '¿Ese es el retiro corregido?';
const TEXTO_ASESOR_REVISA = 'Un asesor lo revisa en un momento 👍';
const TEXTO_VIEJO_ANULADO = 'Listo ✅ Este retiro quedó anulado. Tomamos como nuevo el que acaba de enviar.';
const NO_COBRAR_REENVIO = 'El cliente lo mandó corregido: cobren solo el nuevo.';
const TEXTO_CLIENTE_CORREGIDO = 'Listo ✅ Anulamos el de {viejo} y pasamos el corregido de {nuevo}.';
const STICKER_PAGADO = '__STICKER_BASE__sticker-pedido-pagado.webp';
// Kelvin, 10/12: al PUBLICAR un pedido en el grupo del pais va "Pedido aprobado" (como en el detal); "Pedido pagado" es para
// despues, cuando se le devuelve al cliente el capture del pago hecho.
const STICKER_APROBADO = '__STICKER_BASE__sticker-pedido-aprobado.webp';
// Abono en EFECTIVO entregado a alguien del equipo ("Ya te dejé con Ana 300$", Kelvin 10/12).
const STICKER_ABONO = '__STICKER_BASE__sticker-abono-recibido-gracias.webp';
// Despues del "sí" a "¿Su retiro es de Guayaquil?" (no puso el banco), un recordatorio. Si en 7 dias ya van VECES_OBLIGATORIO
// retiros suyos sin el nombre del banco (contando este), el recordatorio es mas firme (pedido de Kelvin, 27/11).
const TEXTO_PONER_BANCO = 'Por favor, siempre colócale el nombre del banco.';
const TEXTO_BANCO_OBLIGATORIO = 'Es obligatorio que le coloques el nombre del banco.';
const VECES_OBLIGATORIO = 3;

const ent = $('Cuando lo Llama el Bot').first().json || {};
const grupo = ent.grupo || {};
const fila = $('Decidir').first().json;
const datos = fila.datos || {};
const filaId = ($('Guardar en Supabase').first().json || {}).id;
if (!filaId) return [];
// "Redis Leer Publicacion" lee UNA clave y su significado depende del grupo: en un grupo de DESTINO es la publicacion
// que el banco cito (mayorPub:<id>); en un grupo de CLIENTE es el permiso de JEP de ese cliente (jepPend:<grupo>).
// (12/12) Si en el grupo del CLIENTE llega una edicion o un borrado, es donde quedo publicado ese mensaje (pubCli:<grupo>:<id>,
// sin "estado"): eso lo usa "Revisar Borrado" (RB.pubs) para el "NO COBRAR".
let leido = null;
try { const raw = $('Redis Leer Publicacion').first().json.pub; if (raw) leido = (typeof raw === 'string') ? JSON.parse(raw) : raw; } catch(e){ leido = null; }
const pub = (grupo.tipo === 'cliente') ? null : leido;
const jepEstado = (grupo.tipo === 'cliente' && leido && leido.estado) ? leido : null;
// "Redis Leer Temporal": en un grupo de CLIENTE, si el cobrador de Solidario le pidio la clave temporal (solPend:<grupo>).
let leidoTmp = null;
try { const raw = $('Redis Leer Temporal').first().json.temporal; if (raw) leidoTmp = (typeof raw === 'string') ? JSON.parse(raw) : raw; } catch(e){ leidoTmp = null; }
const solEstado = (grupo.tipo === 'cliente' && leidoTmp && leidoTmp.estado) ? leidoTmp : null;
// "Redis Leer Sin Banco": cuando (en los ultimos 7 dias) este cliente mando un RST SIN el nombre del banco (sinBanco:<grupo>).
// Desde el 28/11 la misma llave guarda tambien los PAGOS EN OTRA MONEDA del dia (foto leida con IA: 160.000 COP), para reconocer
// el RECIBO a Ecuador: { veces: [...], pagosOtra: [{ ts, monto, moneda }] } (antes era solo la lista de veces: se acepta igual).
// (10/12) y los PEDIDOS QUE ESPERAN SU PAGO, listos para publicar: { mensaje_id, ts, destino, jid, textos } (ver "PEDIDOS: LO QUE HARIA EN REAL")
// (10/12) y, en el grupo de un BANCO, las sumas del bot en sus cortes / cierres del dia (cortesBot): ver "LA SUMA DEL BOT vs LA DEL COBRADOR"
let vecesSinBanco = [], pagosOtra = [], tasaCerrada = null, pedidosEspera = [], cortesBot = [];
try {
  const raw = $('Redis Leer Sin Banco').first().json.sinBanco;
  const l = raw ? ((typeof raw === 'string') ? JSON.parse(raw) : raw) : [];
  vecesSinBanco = (Array.isArray(l) ? l : (l.veces || [])).map(Number).filter(t => t && Date.now() - t < 7 * 86400000);
  pagosOtra = (Array.isArray(l) ? [] : (l.pagosOtra || [])).filter(p => p && Date.now() - p.ts < 86400000);
  const tc = Array.isArray(l) ? null : (l.tasaCerrada || null);
  if (tc && tc.vence_en && Date.parse(tc.vence_en) > Date.now()) tasaCerrada = tc;
  pedidosEspera = (Array.isArray(l) ? [] : (l.pedidosEspera || [])).filter(p => p && p.mensaje_id && Date.now() - p.ts < 86400000);
  cortesBot = (Array.isArray(l) ? [] : (l.cortesBot || [])).filter(c => c && c.mensaje_id && Date.now() - c.t < 18 * 3600000);
} catch(e){ vecesSinBanco = []; pagosOtra = []; tasaCerrada = null; pedidosEspera = []; cortesBot = []; }
const estadoSinBanco = () => JSON.stringify({ veces: vecesSinBanco.slice(-20), pagosOtra: pagosOtra.slice(-10), tasaCerrada: tasaCerrada || null,
                                              pedidosEspera: pedidosEspera.slice(-10), cortesBot: cortesBot.slice(-12) });
const redisSiempre = [];       // lo que se anota en Redis tambien en ENSAYO (el contador de "sin banco")
const destinos = {};          // nombre del grupo (sin acentos) -> su id, solo los de la tabla
try { for (const it of $('Grupos Destino').all()){ const g = it.json || {}; if (g.grupo_jid && g.nombre && g.activo !== false) destinos[quitar(g.nombre)] = g.grupo_jid; } } catch(e){}
// El grupo donde el equipo verifica los pagos de los clientes (08/12): "Captures USDT" en la tabla grupos_mayor.
const CAPTURES = (() => { const k = Object.keys(destinos).find(n => /\bcaptur/.test(n)); return k ? { jid: destinos[k], nombre: 'Captures USDT' } : null; })();
// (Kelvin, 31/12) De que mensaje del cliente es lo que se pasa a Captures: "Armar Mapa" lo anota y, cuando el equipo lo marca alla
// con un emoji, la fila "2.x" le deja la misma marca al cliente en su grupo.
const capturaDelCliente = (quien, detalle) => { const k = ((ent.data || {}).key) || {}; return { cliente_jid: grupo.grupo_jid, id_msg_cliente: fila.mensaje_id, autor_jid: String(k.participant || ''), de_mi: k.fromMe === true,
  nombre: quien, detalle, fecha: fila.fecha_mensaje || '', publicar: grupo.publicar === true }; };
const abierto = horarioDe(Date.now()).abierto;
// Kelvin, 10/12: los RST/RCT ("recibir abonos") van a SU banco hasta la hora de cierre (horario_jk.js); despues, a COBRAR MAÑANA con la regla de siempre.
// Desde el 20/12 el horario del mayor es el MISMO del detal (horario_jk.js, habitual o eventual),
// asi que los abonos siguen el horario tal cual (antes se le sumaban aqui 30 min al cierre de las 6:00 pm).
const abiertoAbonos = abierto;
const nombre = String(fila.cliente_nombre || 'Cliente');
// ---------- RST REPETIDO (revision diaria del 25/11) ----------
// Un cliente mando dos veces el mismo Pichincha (mismo monto y mismo codigo, con otro telefono) en 1 minuto: parece una
// correccion, pero en modo real se publicaria DOS veces en el banco. Un codigo de retiro se cobra UNA sola vez: si un retiro
// completo trae el mismo banco y los mismos codigos que otro retiro completo de este grupo de los ultimos 30 minutos
// ("Retiros Recientes"), NO se publica otra vez y se avisa en avisos para que una persona lo revise.
// No cuentan los que el banco devolvio con "Verificar" o "se dañó": ahi el cliente lo reenvia corregido a proposito.
const codigosDeReg = r => ((r && r.datos && Array.isArray(r.datos.codigos)) ? r.datos.codigos : []).map(String).filter(Boolean).sort().join(',');
// "Retiros Recientes" trae 2 HORAS desde el 03/12 (para saber si el cliente ya dijo "Zelle" o "Binance"). Lo que antes miraba 30
// minutos (RST repetido, la respuesta "si/no" al banco dudoso, la edicion) sigue mirando 30 minutos.
// (contra la hora de AHORA, como lo hacia el filtro del nodo: "fecha_mensaje >= ahora - 30 min")
const dentroDe30 = r => { const t = Date.parse(r && r.fecha_mensaje) || 0; return Date.now() - t <= 30 * 60000; };
const recientes = [];
try {
  for (const it of $('Retiros Recientes').all()){
    const r = it.json || {};
    if (!dentroDe30(r)) continue;
    // 'confirmar_banco': esperando que el cliente diga si el banco mal escrito es el que creemos; todavia no se publico.
    // (12/12) 'anulado': ya no vale (lo borro y dijo "si"); si lo vuelve a mandar no es repetido.
    if (!r.mensaje_id || r.mensaje_id === fila.mensaje_id || r.estado === 'verificar' || r.estado === 'danado' || r.estado === 'confirmar_banco' || r.estado === 'anulado') continue;
    let d = r.datos;
    if (typeof d === 'string'){ try { d = JSON.parse(d); } catch(e){ d = {}; } }
    for (const x of ((d && Array.isArray(d.registros)) ? d.registros : [])){
      if ((x.tipo !== 'rst' && x.tipo !== 'rct') || faltan(x).length || revisar(x).length) continue;
      const cods = codigosDeReg(x);
      if (cods) recientes.push({ banco: claveBanco(x), cods, ts: Date.parse(r.fecha_mensaje) || 0, monto: x.monto_usd, fila: r });
    }
  }
} catch(e){}
// JEP no entra: su RST se queda esperando hasta que el cobrador este en el cajero, y ahi el cliente lo vuelve a mandar a proposito.
const repetidoDe = reg => { const cods = codigosDeReg(reg), k = claveBanco(reg); return (cods && k !== 'jep') ? (recientes.find(x => x.banco === k && x.cods === cods) || null) : null; };

// ---------- ¿EL CLIENTE CONTESTA "¿Su retiro es de Produbanco?"? (26/11) ----------
// Cuando el banco venia mal escrito ("produbaco"), el bot le pregunto al cliente y la fila quedo en 'confirmar_banco'. Si
// ahora el cliente contesta un "si" / "no" corto y ESE es su ultimo retiro de los ultimos 30 minutos, es la respuesta:
//   si -> se publica ese retiro como cualquier otro;  no -> se le pide que lo mande de nuevo y la fila pasa a 'verificar'.
// Si despues de la pregunta mando otro retiro, el "si" ya no es para el viejo (no se toca nada).
const respuesta = (grupo.tipo === 'cliente' && !(Array.isArray(datos.registros) && datos.registros.length)) ? respuestaSiNo(fila.texto) : '';
let pendiente = null;
if (respuesta){
  try {
    const delCliente = r => r.autor_rol === 'cliente' || r.autor_rol === 'operador_extra';
    // (Kelvin, 20/12, Luis Prueba: el RCT vino en FOTO con el texto en el pie; esa fila es 'captura' y el "si" no la encontraba,
    //  asi que el retiro nunca se publico. Una 'captura' que quedo esperando el "si" tambien cuenta.)
    const esRetiro = r => ['rst', 'rct', 'mixto'].indexOf(r.tipo) !== -1 || (r.tipo === 'captura' && r.estado === 'confirmar_banco');
    const ult = $('Retiros Recientes').all().map(i => i.json).filter(r => r && r.id && esRetiro(r) && delCliente(r) && dentroDe30(r))
      .sort((a, b) => (Date.parse(b.fecha_mensaje) || 0) - (Date.parse(a.fecha_mensaje) || 0))[0];
    if (ult && ult.estado === 'confirmar_banco'){
      let d = ult.datos;
      if (typeof d === 'string'){ try { d = JSON.parse(d); } catch(e){ d = {}; } }
      pendiente = { id: ult.id, mensaje_id: String(ult.mensaje_id), banco: ult.banco, registros: (d && Array.isArray(d.registros)) ? d.registros : [] };
    }
  } catch(e){ pendiente = null; }
}
const confirmado = !!pendiente && respuesta === 'si';
// La fila y el mensaje del retiro: los de ahora, o (si el cliente confirmo el banco) los del mensaje que pregunto.
const filaRef = confirmado ? pendiente.id : filaId;
const msgRef = confirmado ? pendiente.mensaje_id : fila.mensaje_id;

// ---------- PEDIDO EN VARIOS MENSAJES (27/11) ----------
// Una cuenta sin monto y un monto suelto ("Pedido USDT / 300$") del MISMO cliente, con menos de 3 minutos entre uno y otro, son
// UN pedido, lleguen en el orden que lleguen. Un correo suelto se pega a la cuenta de al lado (Binance: billetera + correo).
// Se recorren en orden los mensajes del cliente de los ultimos 10 minutos ("Retiros Recientes" + este): cada cuenta sin monto
// espera su monto y cada monto espera su cuenta; una cuenta que ya trae su monto corta la espera. Solo sale algo si ESTE mensaje
// es el que completa el pedido (si la cuenta llego primero, ella ya salio como "sin monto" y ahora sale el pedido entero).
const JUNTAR_MS = 3 * 60000;
function piezaDe(r){
  let d = r && r.datos;
  if (typeof d === 'string'){ try { d = JSON.parse(d); } catch(e){ d = {}; } }
  d = d || {};
  const regs = Array.isArray(d.registros) ? d.registros : [];
  const bens = regs.filter(x => x.tipo === 'beneficiario');
  if (bens.length){
    const sinMonto = x => [x.monto_usd, x.monto_local, x.datos && x.datos.monto_sin_moneda].every(v => v === null || v === undefined);
    return (bens.length === 1 && regs.length === 1 && sinMonto(bens[0])) ? { k: 'cuenta', reg: bens[0] } : { k: 'completo' };
  }
  if (d.pieza && d.pieza.clase === 'monto') return { k: 'monto', pz: d.pieza };
  if (d.pieza && d.pieza.clase === 'correo') return { k: 'correo' };
  return null;
}
function pedidoJuntado(){
  if (grupo.tipo !== 'cliente') return null;
  const yo = piezaDe(fila);
  if (!yo || yo.k === 'completo') return null;
  const ahoraMs = Date.parse(fila.fecha_mensaje) || Date.now();
  const mismoAutor = r => fila.autor_numero ? String(r.autor_numero || '') === String(fila.autor_numero) : r.autor_rol === fila.autor_rol;
  let previas = [];
  try { previas = $('Retiros Recientes').all().map(i => i.json).filter(r => r && r.id && r.mensaje_id !== fila.mensaje_id && mismoAutor(r)); } catch(e){ previas = []; }
  const seq = previas.map(r => ({ r, ts: Date.parse(r.fecha_mensaje) || 0, id: Number(r.id) || 0 }))
    .filter(x => x.ts <= ahoraMs && ahoraMs - x.ts <= 10 * 60000)
    .sort((a, b) => (a.ts - b.ts) || (a.id - b.id));
  seq.push({ r: fila, ts: ahoraMs, id: Infinity, actual: true, p: yo });
  let espera = null, par = null;
  for (const it of seq){
    if (!it.actual) it.p = piezaDe(it.r);
    if (!it.p) continue;                                            // charla, RST, foto: no cortan la espera
    const cerca = !!espera && (it.ts - espera.ultimo) <= JUNTAR_MS;
    if (it.p.k === 'completo'){ espera = null; continue; }
    if (it.p.k === 'cuenta' || it.p.k === 'correo'){
      // un correo se pega a la cuenta que espera (o una cuenta al correo que espera)
      if (cerca && espera.tipo === 'cuenta' && (it.p.k === 'correo' || espera.items.every(x => x.p.k === 'correo'))){ espera.items.push(it); espera.ultimo = it.ts; continue; }
      if (cerca && espera.tipo === 'monto'){ if (it.actual) par = { cuentas: [it], monto: espera.items[0] }; espera = null; continue; }
      espera = { tipo: 'cuenta', items: [it], ultimo: it.ts };
      continue;
    }
    if (cerca && espera.tipo === 'cuenta'){ if (it.actual) par = { cuentas: espera.items, monto: it }; espera = null; continue; }
    espera = { tipo: 'monto', items: [it], ultimo: it.ts };
  }
  if (!par) return null;
  const conCuenta = par.cuentas.find(x => x.p.k === 'cuenta');
  // (sin cuenta = un correo suelto + el monto: se marca el correo para que se decida si es Zelle o Binance, 28/11)
  const base = conCuenta ? conCuenta.p.reg : { tipo: 'beneficiario', pais: null, banco: null, datos: { correos: par.cuentas.some(x => x.p.k === 'correo') ? ['(correo)'] : [] } };
  const pz = par.monto.p.pz || {};
  // (si el pais de la cuenta salio de una señal debil ("Scotiabank") y el monto dice el pais ("Pedido Perú 300$"), manda el del monto)
  const manda = !!(base.datos && base.datos.pais_dudoso) && !!pz.pais;
  const pais = manda ? pz.pais : (base.pais || pz.pais || null);
  const destino = manda ? (pz.destino_sugerido || null) : ((base.datos && base.datos.destino_sugerido) || (!base.pais ? pz.destino_sugerido : null) || null);
  const piezas = par.cuentas.concat([par.monto]).sort((a, b) => (a.ts - b.ts) || (a.id - b.id));
  // Si la CUENTA llego primero, ya salio sola en avisos como "sin monto": esta vista previa la completa (28/11).
  const primera = piezas[0];
  return {
    n: piezas.length,
    completaDe: (primera && !primera.actual && primera.p.k === 'cuenta') ? new Date(primera.ts - 5 * 3600000).toISOString().slice(11, 16) : '',
    texto: piezas.map(x => String(x.r.texto || '').trim()).filter(Boolean).join('\n'),
    ids: piezas.filter(x => !x.actual).map(x => String(x.r.mensaje_id || '')),
    pedido: { tipo: 'beneficiario', pais, banco: base.banco || null, monto_usd: pz.monto_usd, monto_local: pz.monto_local, moneda: pz.moneda || base.moneda || null,
              datos: Object.assign({}, base.datos || {}, { destino_sugerido: destino, candidatos: pais ? [] : ((base.datos && base.datos.candidatos) || []), juntado: true,
                                                            pais_dudoso: manda ? undefined : (base.datos || {}).pais_dudoso }) }
  };
}

// ---------- PRECIOS DEL MAYOR: los de la APP (hoja de tasas + src/motor.js), 27/11 ----------
// El bot no tiene precios propios: "Leer Tasas" baja la hoja publicada y el motor (src/motor.js, el MISMO de la app, inyectado
// por el build) saca la tasa. Paga con RST -> 'mayor_rst' (columna "Margen Mayor X RST"); por CUENTA -> 'mayor' ("Margen Envio
// Mayor"); un pedido de $1,000+ -> 'mayor_volumen' ("Margen Mayor 1000"), si esta llena. Es lo mismo que dice el "Aviso USDT".
__MOTOR_JK__
function paisesDeLaHoja(csv){
  const lineas = String(csv || '').split('\n').filter(l => l.trim());
  if (lineas.length < 2) return [];
  const celdas = l => { const out = []; let q = false, cur = ''; for (const c of l.trim()){ if (c === '"') q = !q; else if (c === ',' && !q){ out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
  const head = celdas(lineas[0]).map(h => h.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
  const col = (...k) => head.findIndex(h => k.some(x => h.includes(x)));
  const iCod = col('CODIGO', 'BANCO'), iEM = col('MARGEN ENVIO MAYOR', 'TASA 1 X CUENTA', 'TASA 1 CUENTA'), iRM = col('MARGEN RECIBO MAYOR'),
        iRST = col('MARGEN MAYOR X RST', 'MARGEN MAYOR RST', 'MAYOR X RST', 'MAYOR RST'), iEUR = col('FACTOR EUR', 'VALOR EUR'), iVol = col('MARGEN MAYOR 1000', 'MARGEN MAYOR VOLUMEN', 'MAYOR 1000'),
        iCiu = col('CIUDADES'), iMin = col('MONTO MINIMO');
  const num = s => { const v = parseFloat(String(s || '').replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? 0 : v; };
  const numN = s => { if (s === undefined || s === null || String(s).trim() === '') return null; const v = parseFloat(String(s).replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? null : v; };
  const out = [];
  for (const l of lineas.slice(1)){
    const r = celdas(l), nombrePais = (r[0] || '').trim();
    if (!nombrePais) continue;
    out.push({ nombre: nombrePais, codigo: (iCod !== -1 && r[iCod]) ? r[iCod].trim().toUpperCase() : nombrePais.slice(0, 3).toUpperCase(),
               tasaProveedorEnvio: num(r[1]), margenEnvio: num(r[2]), tasaProveedorRecibo: num(r[3]), margenRecibo: num(r[4]),
               margenEnvioMayor: iEM !== -1 ? numN(r[iEM]) : null, margenReciboMayor: iRM !== -1 ? numN(r[iRM]) : null,
               factorEUR: iEUR !== -1 ? num(r[iEUR]) : 0, margenMayorRST: iRST !== -1 ? numN(r[iRST]) : null, margenMayorVolumen: iVol !== -1 ? numN(r[iVol]) : null,
               ciudades: iCiu !== -1 ? String(r[iCiu] || '').trim() : '', montoMinimo: iMin !== -1 ? numN(r[iMin]) : null });
  }
  return out;
}
let PAISES_HOJA = [];
try { if ($('Hace Falta Publicar?').first().json.motivo !== 'cuenta_dia') PAISES_HOJA = paisesDeLaHoja(($('Leer Tasas').first().json || {}).data); } catch(e){ PAISES_HOJA = []; }
const paisDeLaHoja = g => PAISES_HOJA.find(p => g === 'BINANCE' ? (p.codigo === 'USDT' || /usdt/i.test(p.nombre)) : (g === 'ZELLE' ? /zelle/i.test(p.nombre) : (g === 'ECUADOR' ? /^ecuador$/i.test(p.nombre.trim()) : (g === 'EURO' && /^europa$/i.test(p.nombre.trim()))))) || null;
// ---------- TASA CERRADA (Mayor, 30/11): congelar tasa por 30 min (cliente sin pago) o 1h (pago+pais o equipo) ----------
const DESTINOS_TASA = [
  ['Venezuela', /\b(venezuela|vzla|bs|bolivar(?:es)?|ves|banesco)\b/i],
  ['Colombia',  /\b(colombia|cop|nequi|bancolombia|pesos\s+col(?:ombianos)?)\b/i],
  ['Perú',      /\b(peru|soles|pen|yape|plin|bcp)\b/i],
  ['Chile',     /\b(chile|clp|pesos\s+chil(?:enos)?)\b/i],
  ['Argentina', /\b(argentina|ars|pesos\s+arg(?:entinos)?|cbu|cvu)\b/i],
  ['Brasil',    /\b(brasil|brl|reales|pix)\b/i],
  ['Bolivia',   /\b(bolivia|bob)\b/i],
  ['Uruguay',   /\b(uruguay|uyu)\b/i],
  ['Paraguay',  /\b(paraguay|pyg|guaranies)\b/i],
  ['México',    /\b(mexico|mxn)\b/i],
  ['Ecuador',   /\b(ecuador)\b/i],
  ['Europa',    /\b(europa|euro|euros|eur|espana|iban)\b/i],
  ['BINANCE',   /\b(binance|usdt|tether|bep20|trc20)\b/i],
  ['ZELLE',     /\b(zelle)\b/i]
];
function detectarDestinoTasa(texto){
  const normT = quitar(texto);
  for (const [nombreD, rx] of DESTINOS_TASA){ if (rx.test(normT)) return nombreD; }
  return '';
}
function tasaCerradaActiva(clave, montoUsd){
  if (!tasaCerrada || !tasaCerrada.vence_en || Date.parse(tasaCerrada.vence_en) <= Date.now()) return null;
  const k = quitar(clave), tcK = quitar(tasaCerrada.pais);
  const casa = !tcK || tcK === 'general' || tcK === k || (tcK === 'binance' && k === 'usdt') || (tcK === 'usdt' && k === 'binance');
  if (!casa) return null;
  if (tasaCerrada.tope_usd > 0 && montoUsd > 0 && ((tasaCerrada.usado_usd || 0) + montoUsd) > (tasaCerrada.tope_usd + 1)) return null;
  return tasaCerrada;
}
function hora12Ec(iso){
  const d = new Date((Date.parse(iso) || Date.now()) - 5 * 3600000);
  let h = d.getUTCHours(); const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12;
  return h + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' ' + ap;
}
__RESPUESTAS_CLIENTE__
// La tasa para ENTREGAR en esa caja dolar (BINANCE / ZELLE) segun como paga el cliente y cuanto es.
function precioMayor(g, forma, monto){
  const tc = tasaCerradaActiva(g, monto);
  if (tc && tc.pct !== null && tc.pct !== undefined && tc.pct >= 0){
    return { modo: 'tasa_cerrada', tasa: Math.max(1 - tc.pct / 100, 0.0001), pct: tc.pct, nombreModo: 'tasa cerrada 🔒 (hasta ' + hora12Ec(tc.vence_en) + ')' };
  }
  const p = paisDeLaHoja(g);
  if (!p) return null;
  const modo = (monto >= 1000 && tieneTasaMayorVolumen(p)) ? 'mayor_volumen' : (forma === 'CUENTA' ? 'mayor' : 'mayor_rst');
  const tasa = calcularTasaEnvio(p, modo);
  if (!(tasa > 0) || tasa > 1.5) return null;
  return { modo, tasa, pct: Math.round((1 - tasa) * 10000) / 100, nombreModo: modo === 'mayor_volumen' ? '$1,000+' : (modo === 'mayor' ? 'por cuenta' : 'RST') };
}
const redondear = v => Math.round(v * 100) / 100;
const fmt2 = v => (v === null || v === undefined) ? '¿?' : (Number.isInteger(v) ? String(v) : v.toFixed(2));
// ---------- ¿COMO PAGA? "RST" o "CUENTA" (Kelvin, 27/11) ----------
// La 2da linea del pedido la pone la operadora porque ya sabe por donde paga cada cliente, y de eso depende el PRECIO. El bot
// lo saca asi, en este orden:
//   1) por la TASA que uso el cliente: con los dos montos del pedido (Bs / $; en Binance y Zelle, el % entre los dos) se compara
//      con la tasa RST, la de cuenta y la de $1,000+ de la hoja. Si cuadra con una sola (±0,3% por redondeo), esa es.
//   2) lo que Kelvin anoto a mano en grupos_mayor.forma_pago ('rst' / 'cuenta').
//   3) como pasa SIEMPRE la operadora los pedidos de este cliente ("NOMBRE / RST" en los grupos de paises, ultimos 45 dias).
// Si no se sabe: "RST o CUENTA (?)". Si la tasa que uso no cuadra con ninguna, se avisa con los numeros.
const PAIS_EN_LA_HOJA = { 'España': 'Europa' };
function filaDeLaHoja(pais){
  if (!pais) return null;
  if (pais === 'USDT') return paisDeLaHoja('BINANCE');
  if (pais === 'Zelle') return paisDeLaHoja('ZELLE');
  const k = quitar(PAIS_EN_LA_HOJA[pais] || pais);
  return PAISES_HOJA.find(p => quitar(p.nombre) === k) || null;
}
const fmtTasa = v => (v >= 100 ? (Math.round(v * 10) / 10) : (Math.round(v * 1000) / 1000)).toString().replace('.', ',');
const fmtPct = t => (Math.round((1 - t) * 10000) / 100) + '%';
// Lo que se COBRA para entregar "entregar" en esa caja: Zelle suma el %; ECUADOR suma el % pero minimo 1$ (Kelvin, 28/11: "cobro un %,
// y 1 dolar cuando el monto es bajo"; el % es el de la hoja y "a veces lo cambio": se ajusta despues).
function cobradoDe(g, entregar, precio){
  const pct = entregar * precio.pct / 100;
  return entregar + (g === 'ECUADOR' ? Math.max(pct, 1) : pct);
}
function formaPorTasa(ped, texto, caja){
  if (caja === 'ECUADOR' || caja === 'EURO' || caja === 'MONEY') return null;            // en Ecuador (y en el efectivo) el precio no depende de si paga con RST o por cuenta
  const p = caja ? paisDeLaHoja(caja) : filaDeLaHoja(ped.pais);
  if (!p) return null;
  let usada = null;
  if (caja){
    const ord = [...new Set(montosEnDolares(texto))].sort((a, b) => b - a);
    if (ord.length < 2 || !(ord[1] > 0)) return null;
    usada = (caja === 'BINANCE') ? ord[1] / ord[0] : 2 - ord[0] / ord[1];       // Zelle suma el %: cobrado = entregar x (1 + %)
  } else {
    if (!(ped.monto_usd > 0 && ped.monto_local > 0)) return null;
    usada = ped.monto_local / ped.monto_usd;
  }
  const tasas = { RST: calcularTasaEnvio(p, 'mayor_rst'), CUENTA: calcularTasaEnvio(p, 'mayor') };
  if (tieneTasaMayorVolumen(p)) tasas.VOLUMEN = calcularTasaEnvio(p, 'mayor_volumen');
  // margen por redondeo: 0,3% (en Venezuela la RST y la de $1,000+ estan a 0,5% una de otra, y la de cuenta a 1%)
  const tol = caja ? 0.002 : 0.003;
  const cuadran = Object.keys(tasas).filter(k => tasas[k] > 0 && Math.abs(usada - tasas[k]) / tasas[k] <= tol);
  const formas = [...new Set(cuadran.map(k => k === 'VOLUMEN' ? 'RST' : k))];        // la de $1,000+ es un precio RST
  const mostrar = caja ? fmtPct(usada) : fmtTasa(usada), ver = t => caja ? fmtPct(t) : fmtTasa(t);
  if (formas.length === 1) return { forma: formas[0], usada: mostrar, volumen: cuadran.indexOf('VOLUMEN') !== -1 && cuadran.indexOf('RST') === -1 };
  if (formas.length > 1) return { forma: '', usada: mostrar, igual: true };              // en ese pais la RST y la de cuenta son iguales
  return { forma: '', usada: mostrar, noCuadra: true, rst: ver(tasas.RST), cuenta: ver(tasas.CUENTA) };
}
// Lo que el equipo paso en los grupos de paises para ESTE cliente (filas de "Formas de Pago Vistas" cuya cabecera es su nombre).
function cabecerasDelCliente(){
  let filas = [];
  try { filas = $('Formas de Pago Vistas').all().map(i => i.json).filter(r => r && r.id); } catch(e){ filas = []; }
  const tok = s => quitar(s).split(/[^a-z0-9]+/).filter(w => w.length >= 2);
  const mios = tok(nombre.replace(/pedidos?|\bjk\b|kelvin/gi, ' '));
  if (!mios.length) return [];
  const out = [];
  for (const r of filas){
    let d = r.datos;
    if (typeof d === 'string'){ try { d = JSON.parse(d); } catch(e){ d = {}; } }
    if (!d || !d.cabecera) continue;
    const cab = tok(d.cabecera);
    if (cab.length && cab.every(w => mios.some(m => m.startsWith(w)))) out.push(d);
  }
  return out;
}
// Lo que se repite mas (y si es claro: 70% o mas) entre los valores de un campo de esas cabeceras.
function loDeSiempre(campo, opciones){
  const veces = {}; for (const o of opciones) veces[o] = 0;
  for (const d of cabecerasDelCliente()) if (veces.hasOwnProperty(d[campo])) veces[d[campo]]++;
  const n = opciones.reduce((a, o) => a + veces[o], 0);
  if (!n) return null;
  const valor = opciones.slice().sort((a, b) => veces[b] - veces[a])[0];
  return { valor, veces: veces[valor], de: n, clara: veces[valor] / n >= 0.7 };
}
function formaDeHabito(){
  const h = loDeSiempre('forma_pago', ['RST', 'CUENTA']);
  return h ? { forma: h.valor, veces: h.veces, de: h.de, clara: h.clara } : null;
}
// ¿Binance o Zelle? (un correo sirve para los dos): lo que pasa siempre el equipo en esos grupos para este cliente (28/11).
// ¿El cliente (o su operador extra) dijo en su grupo, en las ultimas 2 horas, "zelle" o "binance/usdt"? El mas reciente que diga
// SOLO uno de los dos (03/12). "Retiros Recientes" trae 2 horas de mensajes, preguntas incluidas.
function cajaDicha(){
  const ahora = Date.parse(fila.fecha_mensaje) || Date.now();
  let filas = [];
  try { filas = $('Retiros Recientes').all().map(i => i.json).filter(r => r && r.id && r.mensaje_id !== fila.mensaje_id && (r.autor_rol === 'cliente' || r.autor_rol === 'operador_extra')); } catch(e){ filas = []; }
  const lista = filas.map(r => ({ r, ts: Date.parse(r.fecha_mensaje) || 0 })).filter(x => x.ts <= ahora + 1000 && ahora - x.ts <= 120 * 60000).sort((a, b) => b.ts - a.ts);
  for (const x of lista){
    const t = quitar(x.r.texto);
    const z = /\bzelle\b/.test(t), bi = /\bbinance\b|\busdt\b|\bbep ?20\b|\btrc ?20\b/.test(t);
    if (z !== bi) return { caja: z ? 'ZELLE' : 'BINANCE', hora: horaEcu(x.r.fecha_mensaje), frase: String(x.r.texto || '').trim().replace(/\s+/g, ' ').slice(0, 40) };
  }
  return null;
}
function cajaDeHabito(){
  const h = loDeSiempre('caja', ['BINANCE', 'ZELLE']);
  return h ? { caja: h.valor, veces: h.veces, de: h.de, clara: h.clara } : null;
}
// ---------- COMO PAGO HOY (Kelvin, 01/12: "ella casi siempre es por cuenta, porque paga por zelle") ----------
// Si el cliente pago HOY con RST, la 2da linea es RST; si pago por Zelle / transferencia (la foto de su pago), es CUENTA. Manda sobre
// el habito de la operadora (que a veces se equivoca). Si pago de las dos formas, la que mas uso (empate: la del ultimo pago).
function formaPorPago(){
  const pagos = SALDO.hoy.concat(nuevos).filter(m => m && m.tipo === 'pago' && (m.forma === 'rst' || m.forma === 'cuenta'))
    .sort((a, b) => (Date.parse(a.fecha) || 0) - (Date.parse(b.fecha) || 0));
  if (!pagos.length) return null;
  const rst = pagos.filter(m => m.forma === 'rst').length, cta = pagos.length - rst;
  const forma = rst > cta ? 'RST' : cta > rst ? 'CUENTA' : (pagos[pagos.length - 1].forma === 'rst' ? 'RST' : 'CUENTA');
  return { forma, veces: forma === 'RST' ? rst : cta, de: pagos.length };
}
// ---------- EL CLIENTE DICE COMO PAGA (Kelvin, 03/12; Tomas: "[correo] / Monto 2.200 usdt" y al lado "Pago por retiro") ----------
// "Pago por retiro" / "pago con RST" / "con ese RTS pago..." = RST; "pago por cuenta / transferencia / deposito / zelle" = CUENTA.
// En este pedido o en un mensaje suyo de los 3 minutos anteriores (como ya se juntan la cuenta y el monto).
function formaDicha(texto){
  const textos = [String(texto || '')].concat(recientesDelCliente(3).map(r => String(r.texto || '')));
  for (const s of textos){
    const t = quitar(s);
    if (/\b(?:pago|pagare|pagando|pague|cancelo)\s+(?:por|con)\s+(?:un |el |ese |este |mi )?(?:retiro|rst|rts)\b|\bcon (?:ese|este|el|un|mi) (?:rst|rts|retiro) (?:te |le )?pag/.test(t)) return { forma: 'RST', frase: s.trim().replace(/\s+/g, ' ').slice(0, 40) };
    if (/\b(?:pago|pagare|pagando|pague|cancelo)\s+(?:por|con)\s+(?:la |una |el |un )?(?:cuenta|transferencia|deposito|zelle)\b/.test(t)) return { forma: 'CUENTA', frase: s.trim().replace(/\s+/g, ' ').slice(0, 40) };
  }
  return null;
}
function comoPaga(ped, texto, caja){
  const notas = [];
  const t = formaPorTasa(ped, texto, caja);
  const manual = String(grupo.forma_pago || '').toUpperCase();
  const habito = formaDeHabito();
  const esperado = (manual === 'RST' || manual === 'CUENTA') ? manual : (habito && habito.clara ? habito.forma : '');
  let forma = '', por = '';
  // Regla 1.5 del protocolo (Kelvin, 30/11): si en la hoja ese pais/caja SOLO tiene "Margen Envio Mayor" (sin "Margen Mayor X RST"
  // ni "Margen Mayor 1000"), el precio es POR CUENTA y no se pregunta. Si tiene esas columnas, se averigua como siempre.
  const filaH = caja ? paisDeLaHoja(caja) : filaDeLaHoja(ped && ped.pais);
  const soloCuenta = !!filaH && !tieneTasaMayorRST(filaH) && !tieneTasaMayorVolumen(filaH);
  const dicha = soloCuenta ? null : formaDicha(texto);
  if (soloCuenta){ forma = 'CUENTA'; por = 'en la hoja ' + filaH.nombre.trim() + ' solo tiene precio por cuenta (regla 1.5)'; }
  else if (dicha){ forma = dicha.forma; por = 'el cliente lo dice: "' + dicha.frase + '"'; }
  else if (t && t.forma){ forma = t.forma; por = 'por la tasa que usó: ' + t.usada + (t.volumen ? ' (la de $1,000+)' : ''); }
  else if (manual === 'RST' || manual === 'CUENTA'){ forma = manual; por = 'lo anotó Kelvin en grupos_mayor'; }
  else if (formaPorPago()){ const fp = formaPorPago(); forma = fp.forma; por = 'así pagó hoy (' + fp.veces + ' de ' + fp.de + ' pagos ' + (fp.forma === 'RST' ? 'con RST' : 'por cuenta/Zelle') + ')'; }
  else if (habito && habito.clara){ forma = habito.forma; por = 'así lo pasa siempre la operadora (' + habito.veces + ' de ' + habito.de + ')'; }
  if (t && t.noCuadra) notas.push('⚠️ Calculó a ' + t.usada + ': no cuadra con la tasa RST (' + t.rst + ') ni con la de cuenta (' + t.cuenta + ') de la hoja.');
  if (t && t.forma && esperado && esperado !== t.forma) notas.push('⚠️ Calculó con el precio ' + t.forma + ', pero normalmente paga ' + esperado + '.');
  // por que no se sabe (para la vista previa)
  const porQueNo = forma ? '' : (!t ? 'el pedido no trae los dos montos para ver la tasa' : t.igual ? 'ahí la tasa RST y la de cuenta son iguales' : 'la tasa no cuadra')
    + ', y no hay nada anotado para este cliente';
  return { forma, por, notas, porQueNo };
}
// ---------- SALDO DEL CLIENTE: pago + pedidos / pedidos + pago (Parte B, Kelvin 27/11) ----------
// Cada pago (un RST completo, apenas llega; o la foto de su pago leida con IA) y cada pedido (en $) se anota en movimientos_mayor
// ("Armar Movimientos" -> "Guardar Movimientos"). "Saldo del Cliente" trae el saldo CORRIDO y los movimientos de HOY.
// Saldo del dia = pagos + ajustes - pedidos. Los pedidos del dia se cubren en orden de llegada con todo lo pagado en el dia:
// si alcanza, el pedido esta pagado; si no, espera su pago (sticker "esperando su pago para procesar"). Cuando llega un pago,
// se dice que pedidos que esperaban ya pasarian. Por ahora todo eso es SOLO vista previa en avisos (los pedidos no se publican).
const STICKER_ESPERANDO = '__STICKER_BASE__sticker-esperando-su-pago-para-procesar.webp';
// Lo que se le diria al cliente cuando el pedido no trae el monto (Kelvin, 28/11: "que mande el monto en $") o solo trae un correo.
const TEXTO_PEDIR_MONTO = 'Por favor, indíquenos el monto en dólares ($) de este pedido.';
const TEXTO_ZELLE_O_BINANCE = '¿Este pedido es para Zelle o para Binance?';
const TEXTO_CUENTA_VE = 'La cuenta de Venezuela debe tener 20 dígitos. Por favor, revísela y envíela de nuevo.';
// Kelvin, 10/12: si no se sabe como paga (RST o por cuenta), NO se supone: se le pregunta al cliente
const TEXTO_COMO_PAGA = '¿Por dónde paga este pedido? ¿Con qué método paga?';
// ---------- PEDIDOS "COMO EN REAL" (Kelvin, 10/12: "programa esto como si estuviera en real pero déjalo en ensayo aún") ----------
// El bot decide lo que haria DE VERDAD con cada pedido: publicarlo en el grupo del pais (ya pagado, o con fiado), el sticker
// "Esperando su pago" (y publicarlo cuando llegue el pago) o preguntarle al cliente (si hay duda). Mientras PEDIDOS_MODO no sea
// 'real', todo eso sale SOLO como vista previa en avisos ("🤖 En real: ..."), aun en los grupos que ya estan en real para los RST.
const PEDIDOS_MODO = 'ensayo';
let SALDO ={ corrido: 0, hoy: [], error: false };
try {
  const s = $('Saldo del Cliente').first().json || {};
  let hoy = s.hoy;
  if (typeof hoy === 'string'){ try { hoy = JSON.parse(hoy); } catch(e){ hoy = []; } }
  SALDO = { corrido: Number(s.saldo_corrido) || 0, hoy: Array.isArray(hoy) ? hoy : [], error: !!s.error };
} catch(e){ SALDO = { corrido: 0, hoy: [], error: true }; }
// Lo que leyo la IA de la FOTO del cliente ("Leer Pago"): {"tipo":"comprobante|cuenta|cedula|otra","monto":..,"moneda":..,"banco":..,"referencia":..}
let FOTO = null, FOTO_INTENTO = false;   // FOTO_INTENTO: la foto SI paso por "Leer Pago" (aunque la IA fallara)
try {
  const j = $('Leer Pago').first().json || {};
  FOTO_INTENTO = true;
  FOTO = JSON.parse(String(j.content || j.text || '').replace(/```json/gi, '').replace(/```/g, '').trim());
} catch(e){ FOTO = null; }
// La foto misma (base64 de "Descargar Foto"): la que se pasa a "Captures USDT" (08/12).
let FOTO_B64 = null;
try { const j = $('Descargar Foto').first().json || {}; if (j.base64) FOTO_B64 = { data: j.base64, mimetype: j.mimetype || 'image/jpeg' }; } catch(e){ FOTO_B64 = null; }
// La MONEDA de un comprobante sale del PAIS del banco, no del simbolo "$" (08/12): la IA leyo "1070 USD" en un Banco de Venezuela
// (eran Bs) y "42.300 USD" en un BancoEstado (eran pesos chilenos), y esos montos se habrian sumado al saldo en dolares.
const MONEDA_DE_BANCO = [
  [/banco de venezuela|banesco|mercantil|provincial|\bbnc\b|bancamiga|bicentenario|bancaribe|banplus|venezolano de credito|fondo comun|\bbfc\b|banco del tesoro|banco plaza|banco activo|sofitasa|100% banco|pago movil/, 'VES'],
  [/bancoestado|banco estado|banco de chile|\bbci\b|tenpo|\bmach\b|cuenta ?rut|banco falabella|itau chile|santander chile|scotiabank chile/, 'CLP'],
  [/bancolombia|nequi|daviplata|davivienda|banco de bogota|av villas|colpatria|bbva colombia/, 'COP'],
  [/\bbcp\b|banco de credito del peru|interbank|\byape\b|\bplin\b|banbif|bbva peru|scotiabank peru|banco de la nacion/, 'PEN']
];
function monedaDeFoto(F){
  const b = quitar((F && F.banco) || ''), m = String((F && F.moneda) || '').toUpperCase().trim();
  for (const [rx, mon] of MONEDA_DE_BANCO) if (rx.test(b)) return mon;
  if (/USDT|TETHER/.test(m) || /binance/.test(b)) return 'USDT';
  if (/^S\s*\/|^SOL|^PEN/.test(m)) return 'PEN';
  if (/^BS|^VE[SF]|BOLIVAR/.test(m)) return 'VES';
  if (!m || m === '$' || /^USD|DOLAR|NO VISIBLE/.test(m)) return 'USD';
  return m.replace(/[^A-Z]/g, '').slice(0, 3) || 'USD';
}
// TODAS las fotos de pago van a "Captures USDT", en cualquier moneda (dolares, USDT, soles, Bs, pesos): Kelvin, 08/12 ("si se pasan
// a captures igual"). La moneda solo sirve para no sumar al saldo en $ lo que no son dolares.
// El corte que pide un cobrador ("Corte del Cobrador" lee la vista corte_pendiente: lo que cobro desde su ultimo corte, 27/11).
let CORTE = null;
try { const c = $('Corte del Cobrador').first().json || {}; CORTE = c.error ? { error: true } : c; } catch(e){ CORTE = null; }
// EL GRUPO COBROS (Kelvin, 21/12): sus entregas ("-4.480$ Entregado") llevan tambien plata de los BANCOS, asi que restarlas de lo cobrado en
// COBROS daba un corte y un cierre negativos (-1.761,35$ cuando el cobrador tenia bien 7.918,65$). Con las filas cobradas de hoy ("Filas de
// Cobros") se separa: cobrado, gastos y entregas. La suma de COBROS = cobrado - gastos; las entregas no entran en el corte (se hacen despues de
// comparar, Kelvin 21/12): se restan en el "Saldo disponible" que el bot contesta a cada entrega ("Armar Saldo Disponible").
// Devuelve null si no se pudieron leer las filas (o si no es COBROS): ahi todo queda como antes, con lo que trae la vista.
const esGrupoCobros = g => /\bcobros\b/.test(String((g && g.nombre) || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
function desgloseCobros(desdeIso){
  if (!esGrupoCobros(grupo)) return null;
  let fs = [];
  try { fs = $('Filas de Cobros').all().map(i => i.json).filter(r => r && r.mensaje_id && r.resumen && r.cobro === 'cobrado'); } catch(e){ return null; }
  if (!fs.length) return null;
  const desde = Date.parse(desdeIso || '') || 0;
  const d = { cobrado: 0, nCobros: 0, gastos: 0, nGastos: 0, entregas: 0, nEntregas: 0, porCobrador: [] };
  const r2 = x => Math.round(x * 100) / 100;
  for (const r of fs){
    if (desde && !((Date.parse(r.cobro_en || r.recibido_en || '') || 0) > desde)) continue;
    const m = String(r.resumen).match(/(-?\d+(?:\.\d+)?)\s*\$/), v = m ? parseFloat(m[1]) : 0;
    if (!v || Math.abs(v) > 100000) continue;
    if (/^COBROS\s+ENTREGA\b/i.test(String(r.resumen))){ d.entregas = r2(d.entregas + Math.abs(v)); d.nEntregas++; continue; }
    if (v > 0){ d.cobrado = r2(d.cobrado + v); d.nCobros++; } else { d.gastos = r2(d.gastos - v); d.nGastos++; }
    const quienC = String(r.cobrado_por || 'sin_cobrador');
    let c = d.porCobrador.find(x => x.cobrador === quienC);
    if (!c){ c = { cobrador: quienC, nombre: '', n_rst: 0, n_gastos: 0, total_usd: 0 }; d.porCobrador.push(c); }
    if (r.cobrado_por_nombre) c.nombre = String(r.cobrado_por_nombre);
    c.n_rst++; if (v < 0) c.n_gastos++;
    c.total_usd = r2(c.total_usd + v);
  }
  d.porCobrador.sort((a, b) => b.total_usd - a.total_usd);
  d.n = d.nCobros + d.nGastos;
  d.total = r2(d.cobrado - d.gastos);
  return d;
}
// Las lineas que se agregan al corte / cierre de COBROS
function lineasCobros(d){
  const l = ['💰 Cobrado: ' + fmt2(d.cobrado) + '$ (' + d.nCobros + ' RST)'];
  if (d.nGastos) l.push('🧾 Gastos y vales: -' + fmt2(d.gastos) + '$ (' + d.nGastos + ')');
  return l;
}
const lineaEntregas = d => '📦 Entregas de hoy: ' + fmt2(d.entregas) + '$ (' + d.nEntregas + ')';
const cortes = [];                 // el corte de ESTE mensaje (se guarda en cortes_cobradores: el proximo corte empieza aqui)
const entregas = [];               // el "recibido" de ESTE mensaje (se guarda en entregas_cobradores)
const anulaciones = [];            // pagos/pedidos citados con "no cayo" / "anular" (estado -> 'anulado' en movimientos_mayor)
const nuevos = [];                 // los movimientos de ESTE mensaje (se anotan y se usan para el saldo)
const diaEcuador = iso => new Date((Date.parse(iso) || Date.now()) - 5 * 3600000).toISOString().slice(0, 10);
// Un PROVEEDOR (grupos_mayor.proveedor = true: Marco C, La Tienda, Pedidos JONAS...) NO lleva saldo: sus pagos y pedidos no se anotan
// (Kelvin, 10/12: "son proveedores"; sus fotos de pago se contaban como abonos de un cliente y salian "a favor").
const PROVEEDOR = grupo.proveedor === true;
function anotar(tipo, forma, monto, detalle, msgId){
  if (PROVEEDOR) return null;
  const v = Math.round(Number(monto) * 100) / 100;
  if (!(v > 0)) return null;
  const m = { grupo_jid: grupo.grupo_jid, cliente_nombre: nombre, fecha: fila.fecha_mensaje || new Date().toISOString(), dia: diaEcuador(fila.fecha_mensaje),
              tipo, forma: forma ? String(forma).toLowerCase() : null, monto_usd: v, detalle: String(detalle || '').slice(0, 200),
              mensaje_id: msgId || fila.mensaje_id, clave: (msgId || fila.mensaje_id) + ':' + tipo + ':' + nuevos.length, estado: 'ok', origen: 'bot' };
  nuevos.push(m);
  return m;
}
// Que pedidos del dia quedan cubiertos con lo pagado (en orden de llegada; 1$ de tolerancia por redondeo).
function cubiertos(movs){
  const pagos = movs.filter(m => m.tipo !== 'pedido').reduce((a, m) => a + (Number(m.monto_usd) || 0), 0);
  let acum = 0; const out = new Map();
  for (const m of movs.filter(m => m.tipo === 'pedido')){ acum += Number(m.monto_usd) || 0; out.set(m, acum <= pagos + 1); }
  return out;
}
const cuentasDelDia = movs => { let pagos = 0, pedidos = 0; for (const m of movs){ const v = Number(m.monto_usd) || 0; if (m.tipo === 'pedido') pedidos += v; else pagos += v; } return { pagos, pedidos, saldo: pagos - pedidos }; };
const conSigno = v => (v >= 0 ? '+' : '-') + fmt2(Math.abs(Math.round(v * 100) / 100)) + '$';
const horaDe = iso => new Date((Date.parse(iso) || Date.now()) - 5 * 3600000).toISOString().slice(11, 16);
// Lo que cuesta un pedido en $: el $ del pedido; si solo trae la moneda local, la moneda local / la tasa (RST o cuenta).
function dolaresDelPedido(ped, forma){
  if (ped.monto_usd > 0) return ped.monto_usd;
  if (!(ped.monto_local > 0)) return null;
  const tc = tasaCerradaActiva(ped.pais, 0);
  if (tc && tc.tasa > 0) return ped.monto_local / tc.tasa;
  const p = filaDeLaHoja(ped.pais);
  if (!p) return null;
  const t = calcularTasaEnvio(p, forma === 'CUENTA' ? 'mayor' : 'mayor_rst');
  return (t > 0) ? ped.monto_local / t : null;
}
// EURO (Kelvin, 28/11, fotos del grupo EURO): el cliente dice cuantos EUROS hay que entregar ("€500", "200€"); lo cobrado en
// DOLARES sale de la hoja como en el cotizador de la app: calcularConversionInversa(Ecuador -> Europa) con el Factor EUR y el
// margen del mayor. 2 mensajes: 1) los datos tal cual (IBAN, titular, banco, €)  2) cobrado $ / NOMBRE / euros.
function pedidoEnEuros(ped, texto, forma, por){
  const notas = [], info = [];
  const m = String(texto || '').match(/€\s*(\d[\d.,]*)|(\d[\d.,]*)\s*(?:€|eur(?:os)?\b)/i);
  const aNum = s => { s = String(s || '').replace(/[.,]+$/, ''); const u = Math.max(s.lastIndexOf('.'), s.lastIndexOf(',')); const v = u === -1 ? parseFloat(s) : (s.length - u - 1 === 3 ? parseFloat(s.replace(/[.,]/g, '')) : parseFloat(s.slice(0, u).replace(/[.,]/g, '') + '.' + s.slice(u + 1))); return isNaN(v) ? null : v; };
  const euros = m ? aNum(m[1] || m[2]) : (ped.monto_local > 0 ? ped.monto_local : null);
  let cobrado = null;
  const ec = PAISES_HOJA.find(p => /^ecuador$/i.test(p.nombre.trim())), eu = paisDeLaHoja('EURO');
  if (euros > 0 && ec && eu){
    const modo = forma === 'CUENTA' ? 'mayor' : 'mayor_rst';
    const v = calcularConversionInversa(ec, eu, euros, PAISES_HOJA, modo);
    if (v > 0 && isFinite(v)) cobrado = redondear(v);
    info.push((forma ? 'Paga con ' + forma + (por ? ' (' + por + ')' : '') : 'No sé si paga con RST o por cuenta: lo calculé con el precio RST') + ' → lo cobrado sale de la hoja (Europa), como en el cotizador.');
  } else if (euros > 0) notas.push('⚠️ No pude leer el precio de Europa en la hoja de tasas: falta calcular lo que se cobra.');
  else notas.push('⚠️ Sin monto: falta que diga cuántos euros.\n➡️ al cliente (si en 3 min no lo manda): "' + TEXTO_PEDIR_MONTO + '"');
  const msgs = [String(texto || '').trim(), [fmt2(cobrado), nombre.toUpperCase(), fmt2(euros)].join('\n')];
  return { msgs, notas, info, cobrado, entregar: euros };
}
// ---------- EFECTIVO EN VENEZUELA: "MONEY Venezuela" (Kelvin, 28/11; fotos del grupo MONEY) ----------
// En la hoja hay una fila por estado: "Merida-Efectivo Venezuela" (o "Efectivo Venezuela-Merida"), con sus ciudades en la columna
// "Ciudades" y el % del mayor en "Margen Envio Mayor" (7 -> entregar 100$ cuesta 107$). El equipo lo pasa al grupo MONEY asi:
// 1) la foto de la cedula + los datos que mando el cliente  2) cobrado / NOMBRE / Ciudad / a entregar ("107 / LUMARA N / Merida / 100").
const TEXTO_REQUISITOS_MONEY = ['🇻🇪 REQUISITOS ENTREGA 🇻🇪', 'DOLARES EN VENEZUELA'];
const ESTADO_DE_CIUDAD = { 'san cristobal': 'tachira', 'tovar': 'merida', 'ejido': 'merida', 'el vigia': 'merida', 'maturin': 'monagas', 'cumana': 'sucre',
  'puerto ordaz': 'bolivar', 'ciudad bolivar': 'bolivar', 'los teques': 'miranda', 'guarenas': 'miranda', 'guatire': 'miranda', 'cabimas': 'zulia',
  'ciudad ojeda': 'zulia', 'maracaibo': 'zulia', 'carora': 'lara', 'barquisimeto': 'lara', 'porlamar': 'nueva esparta', 'margarita': 'nueva esparta',
  'araure': 'portuguesa', 'acarigua': 'portuguesa', 'guanare': 'portuguesa', 'lecheria': 'anzoategui', 'anaco': 'anzoategui', 'barcelona': 'anzoategui',
  'puerto la cruz': 'anzoategui', 'el tigre': 'anzoategui', 'valencia': 'carabobo', 'puerto cabello': 'carabobo', 'coro': 'falcon', 'punto fijo': 'falcon',
  'valera': 'trujillo', 'san felipe': 'yaracuy', 'aragua': 'maracay', 'la guaira': 'caracas', 'distrito capital': 'caracas', 'san fernando': 'apure' };
function filaEfectivo(ciudad){
  const filas = PAISES_HOJA.filter(p => /efectivo venezuela/.test(quitar(p.nombre)));
  const pto = s => quitar(s).replace(/\bpto\.?\s+/g, 'puerto ');
  const pegado = s => pto(s).replace(/[^a-z]/g, '');
  const estadoDe = p => pegado(quitar(p.nombre).replace(/efectivo venezuela/, ''));
  const ciudadesDe = p => String(p.ciudades || '').split(/[,;/]+/).map(s => pegado(s.replace(/\+.*$|domicilio.*$|\(.*?\)/gi, ''))).filter(Boolean);
  const c = pegado(ciudad || '');
  if (!c || !filas.length) return { fila: null, hay: filas.length > 0 };
  let f = filas.find(p => estadoDe(p) === c)
       || filas.find(p => ciudadesDe(p).some(x => x === c || (x.length >= 4 && c.startsWith(x)) || (c.length >= 4 && x.startsWith(c))));
  if (!f){ const e = ESTADO_DE_CIUDAD[pto(ciudad).replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()]; if (e) f = filas.find(p => estadoDe(p) === e.replace(/[^a-z]/g, '')); }
  return { fila: f || null, hay: true };
}
const horaEcu = iso => new Date((Date.parse(iso) || Date.now()) - 5 * 3600000).toISOString().slice(11, 16);
// Los mensajes de ESTE cliente (el mismo numero) de los ultimos "min" minutos, sin este ("Retiros Recientes" trae 30 min).
function recientesDelCliente(min){
  const ahora = Date.parse(fila.fecha_mensaje) || Date.now();
  const mismo = r => fila.autor_numero ? String(r.autor_numero || '') === String(fila.autor_numero) : r.autor_rol === fila.autor_rol;
  try { return $('Retiros Recientes').all().map(i => i.json).filter(r => r && r.id && r.mensaje_id !== fila.mensaje_id && mismo(r))
          .filter(r => { const t = Date.parse(r.fecha_mensaje) || 0; return t <= ahora + 1000 && ahora - t <= min * 60000; }); } catch(e){ return []; }
}
// El banco de Ecuador que nombra un texto, y los retiros (RST/RCT) de una fila: para comparar una foto con un retiro escrito (21/12)
const bancoEc = b => (quitar(b || '').match(/pichincha|guayaquil|produbanco|pacifico|bolivariano|solidario|\bjep\b|austro|internacional/) || [])[0] || '';
const retirosDeFila = r => { let d = r && r.datos; if (typeof d === 'string'){ try { d = JSON.parse(d); } catch(e){ d = {}; } } return ((d && Array.isArray(d.registros)) ? d.registros : []).filter(x => x && (x.tipo === 'rst' || x.tipo === 'rct')); };
const mismoRetiro = (x, banco, monto) => !!bancoEc(banco) && bancoEc(x.banco) === bancoEc(banco) && Number(monto) > 0 && Math.abs(Number(x.monto_usd) - Number(monto)) < 0.01;
const masNueva = (a, b) => (Date.parse(b.fecha_mensaje) || 0) - (Date.parse(a.fecha_mensaje) || 0);
// Los paises con grupo propio (para el pais por la tasa, 04/12) y su moneda
const GRUPO_PAIS_D = { 'Venezuela': 'VENEZUELA', 'Colombia': 'COLOMBIA', 'Brasil': 'BRASIL', 'Perú': 'PERÚ', 'Chile': 'CHILE', 'Argentina': 'ARGENTINA', 'México': 'MÉXICO' };
const MONEDA_PAIS_D = { 'Venezuela': 'VES', 'Colombia': 'COP', 'Brasil': 'BRL', 'Perú': 'PEN', 'Chile': 'CLP', 'Argentina': 'ARS', 'México': 'MXN' };
// ---------- EL MONTO DEL PEDIDO SALE DEL PAGO (Kelvin, 30/11) ----------
// "Por lo general quieren el pedido con el monto del RST o de la captura": una cuenta SIN monto con un pago del cliente (RST o foto)
// de hasta 30 minutos antes (o del mismo mensaje) es un pedido por ese monto, y se le confirma. Un pago de HORAS antes no ("a veces
// pasa, pero ahi el cliente si deberia pedir monto"): se le pide el monto como siempre. Y al reves: si la cuenta llego primero sin
// monto y el pago llega en los 30 minutos siguientes, el pago la completa.
const VENTANA_PAGO_MIN = 30;
const deQuePago = m => { const d = String((m && m.detalle) || ''); return /^(rst|rct)\b/i.test(d) ? d.slice(0, 3).toUpperCase() : 'pago'; };
// el pago del cliente de los ultimos 30 min (o de este mensaje) que todavia no tiene un pedido despues
function pagoCercano(){
  const ahoraMs = Date.parse(fila.fecha_mensaje) || Date.now();
  const pagos = SALDO.hoy.concat(nuevos).filter(m => m && m.tipo === 'pago' && Number(m.monto_usd) > 0)
    .map(m => ({ m, ts: Date.parse(m.fecha) || 0 })).filter(x => x.ts <= ahoraMs + 1000 && ahoraMs - x.ts <= VENTANA_PAGO_MIN * 60000)
    .sort((a, b) => b.ts - a.ts);
  // solo los pagos que todavia no tienen un pedido despues. Si son VARIOS seguidos se SUMAN (Kelvin, 21/12; Marta: RST de 500$ y de
  // 370$ y despues solo el correo = un pedido de 870$; antes tomaba nada mas el ultimo).
  const ultPedido = Math.max(0, ...SALDO.hoy.filter(m => m && m.tipo === 'pedido').map(m => Date.parse(m.fecha) || 0));
  const libres = pagos.filter(x => x.ts > ultPedido);
  if (!libres.length) return null;
  const monto = Math.round(libres.reduce((a, x) => a + Number(x.m.monto_usd), 0) * 100) / 100;
  const clases = [...new Set(libres.map(x => deQuePago(x.m)))];
  const de = libres.length === 1 ? clases[0] : libres.length + ' ' + (clases.length === 1 && clases[0] !== 'pago' ? clases[0] : 'pagos');
  return { monto, de, su: libres.length > 1 ? 'sus' : 'su', hora: horaEcu(libres[0].m.fecha), completa: '' };
}
// la cuenta SIN monto que el cliente mando en los ultimos 30 min y sigue esperando: es lo ultimo que mando de un pedido y despues
// no hubo otro pago ni otro pedido (si no, ya se completo)
function cuentaEsperandoPago(){
  const pago = nuevos.filter(m => m.tipo === 'pago').slice(-1)[0];
  if (!pago) return null;
  const ult = recientesDelCliente(VENTANA_PAGO_MIN).map(r => ({ r, ts: Date.parse(r.fecha_mensaje) || 0, p: piezaDe(r) })).filter(x => x.p).sort((a, b) => b.ts - a.ts)[0];
  if (!ult || ult.p.k !== 'cuenta') return null;
  if (SALDO.hoy.some(m => m && ((m.tipo === 'pago' && (Date.parse(m.fecha) || 0) > ult.ts) || (m.tipo === 'pedido' && (Date.parse(m.fecha) || 0) >= ult.ts)))) return null;
  return { monto: Number(pago.monto_usd), de: deQuePago(pago), hora: horaEcu(pago.fecha), completa: horaEcu(ult.r.fecha_mensaje), reg: ult.p.reg, texto: String(ult.r.texto || '').trim() };
}
const conMontoDePago = (p, monto) => Object.assign({}, p, { monto_usd: monto, moneda: 'USD', datos: Object.assign({}, p.datos || {}, { monto_de_pago: true, monto_sin_moneda: null }) });
// lo que se ENTREGA cuando se sabe lo COBRADO (el pago): Binance resta el %; Zelle, el efectivo y Ecuador lo sumaron (Ecuador minimo 1$)
function entregarDe(g, cobrado, precio){
  if (g === 'BINANCE') return cobrado * precio.tasa;
  const e = cobrado / (1 + precio.pct / 100);
  return (g === 'ECUADOR' && e * precio.pct / 100 < 1) ? cobrado - 1 : e;
}
function esEfectivoFila(r){
  let d = r && r.datos;
  if (typeof d === 'string'){ try { d = JSON.parse(d); } catch(e){ d = {}; } }
  return ((d && d.registros) || []).some(x => x.tipo === 'beneficiario' && x.datos && x.datos.efectivo);
}
// ---------- RECIBO A ECUADOR (Kelvin, 28/11: Elisa abono 160.000 COP y pide que le paguen 55,59 $ en Pichincha) ----------
// El cliente pago en OTRA moneda y se le paga en $ en Ecuador: NO se cobra %; el monto sale de la tasa de RECIBO de la hoja (como la
// app). Se reconoce si el monto viene en otra moneda o si el cliente lo dice ("de los pesos", "mi abono", "págame"...). Se pasa al
// grupo ECUADOR como los demas paises: solo el NOMBRE arriba y la cuenta tal cual, con "Monto: 160.000 COP + 55,59 $".
const PAIS_DE_MONEDA = { COP: 'Colombia', VES: 'Venezuela', PEN: 'Perú', CLP: 'Chile', ARS: 'Argentina', BRL: 'Brasil', MXN: 'México' };
// Un ABONO en otra moneda pasado a DOLARES con la tasa a la que Kelvin RECIBE esa moneda hoy (08/12): la de "📥 Recibo" de los estados
// del mayor (GeneradorEstados.jsx: modo mayor, base Ecuador), con el MISMO motor de la app. tasa = cuantos de esa moneda por 1 $.
function aDolaresRecibo(monto, mon){
  const fo = filaDeLaHoja(PAIS_DE_MONEDA[mon]), ec = PAISES_HOJA.find(p => /^ecuador$/i.test(String(p.nombre || '').trim()));
  if (!fo || !ec || !(monto > 0)) return null;
  const tasa = calcularConversionInversa(fo, ec, 1, PAISES_HOJA, 'mayor');
  const usd = calcularConversion(fo, ec, monto, PAISES_HOJA, 'mayor');
  if (!(tasa > 0) || !isFinite(tasa) || !(usd > 0) || !isFinite(usd)) return null;
  return { usd: redondear(usd), tasa };
}
function reciboEcuador(ped, texto){
  const t = quitar(texto);
  const mon = String(ped.moneda || '').toUpperCase();
  const enOtra = ped.monto_local > 0 && mon && mon !== 'USD' && mon !== 'USDT';
  const loDice = /\bde (?:los|mis) (?:pesos|soles|bolivares|bs)\b|\b(?:mi|el|del) abono\b|\babone\b|lo que te (?:pase|mande|deposite|transferi)|\bpagame\b|\bmi pago\b|cambio de (?:pesos|soles|bolivares)/.test(t);
  let usd = ped.monto_usd > 0 ? ped.monto_usd : ((ped.datos && ped.datos.monto_sin_moneda > 0) ? Number(ped.datos.monto_sin_moneda) : null);
  // pistas 2 y 4: HOY pago en otra moneda (foto leida con IA) y/o el monto en $ cuadra con lo que dan esos pesos en la hoja
  const ec0 = PAISES_HOJA.find(p => /^ecuador$/i.test(p.nombre.trim()));
  const convDe = p => { const fo = filaDeLaHoja(PAIS_DE_MONEDA[p.moneda]); if (!fo || !ec0) return null; const v = calcularConversion(fo, ec0, p.monto, PAISES_HOJA, 'mayor'); return (v > 0 && isFinite(v)) ? redondear(v) : null; };
  const pagoHoy = pagosOtra.length ? pagosOtra[pagosOtra.length - 1] : null;
  const cuadra = (pagoHoy && usd !== null) ? pagosOtra.find(p => { const c = convDe(p); return c !== null && Math.abs(c - usd) <= Math.max(0.5, c * 0.03); }) : null;
  if (!enOtra && !loDice && !pagoHoy) return null;
  const notas = [], info = [];
  let linea = '';
  if (!enOtra && pagoHoy){
    const p = cuadra || pagoHoy, c = convDe(p);
    info.push('Hoy pagó ' + p.monto.toLocaleString('es-ES') + ' ' + p.moneda + ' (foto)' + (c !== null ? ' = ' + fmt2(c) + ' $ a la tasa de recibo de la hoja' : '') + (cuadra ? ': cuadra con lo que pide.' : '.'));
    if (usd === null && c !== null) usd = c;
    else if (!cuadra && c !== null && usd !== null) notas.push('⚠️ Pide ' + fmt2(usd) + ' $ y su pago en ' + p.moneda + ' da ' + fmt2(c) + ' $: revísalo (¿es un recibo o un envío normal?).');
    linea = 'Monto: ' + p.monto.toLocaleString('es-ES') + ' ' + p.moneda + ' + ' + fmt2(usd) + ' $';
  }
  if (enOtra){
    const fo = filaDeLaHoja(PAIS_DE_MONEDA[mon]), ec = PAISES_HOJA.find(p => /^ecuador$/i.test(p.nombre.trim()));
    let calc = null;
    if (fo && ec){ const v = calcularConversion(fo, ec, ped.monto_local, PAISES_HOJA, 'mayor'); if (v > 0 && isFinite(v)) calc = redondear(v); }
    if (calc !== null){
      info.push(fmt2(ped.monto_local) + ' ' + mon + ' a la tasa de recibo de la hoja (' + fo.nombre.trim() + ', mayor) = ' + fmt2(calc) + ' $.');
      if (usd !== null && Math.abs(usd - calc) > Math.max(0.5, calc * 0.01)) notas.push('⚠️ El cliente pide ' + fmt2(usd) + ' $, pero con la hoja da ' + fmt2(calc) + ' $: revísalo.');
      if (usd === null) usd = calc;
    } else notas.push('⚠️ No pude leer la tasa de recibo de ' + (PAIS_DE_MONEDA[mon] || mon) + ' en la hoja: falta pasarlo a dólares.');
    linea = 'Monto: ' + ped.monto_local.toLocaleString('es-ES') + ' ' + mon + ' + ' + fmt2(usd) + ' $';
  } else if (usd === null) notas.push('⚠️ Sin monto: falta que diga cuánto.\n➡️ al cliente (si en 3 min no lo manda): "' + TEXTO_PEDIR_MONTO + '"');
  // la cuenta tal cual, sin el renglon del monto (va arriba ya convertido)
  const ls = String(texto || '').trim().split('\n');
  const esMonto = l => /\d/.test(l) && /\b(?:cop|pesos|soles|clp|ars|brl|bs|bolivares|monto)\b|\$/.test(quitar(l)) && !/\d{8,}/.test(l.replace(/[\s.,-]/g, ''));
  const cuerpo = linea ? ls.filter(l => !esMonto(l)) : ls;
  return { texto: cuerpo.join('\n') + (linea ? '\n' + linea : ''), notas, info, usd, por: enOtra ? 'el monto viene en ' + mon : loDice ? 'el cliente dice que es de su abono' : cuadra ? 'cuadra con su pago de hoy en ' + cuadra.moneda : 'hoy pagó en ' + pagoHoy.moneda };
}
function pedidoEnEfectivo(ped, texto){
  const notas = [], info = [];
  const ef = (ped.datos && ped.datos.efectivo) || {};
  // (si el monto salio del PAGO del cliente, es lo COBRADO: 30/11)
  const dePago = !!(ped.datos && ped.datos.monto_de_pago);
  let entregar = dePago ? null : ((ped.monto_usd > 0) ? ped.monto_usd : ((ped.datos && ped.datos.monto_sin_moneda > 0) ? Number(ped.datos.monto_sin_moneda) : null));
  let cobrado = (dePago && ped.monto_usd > 0) ? ped.monto_usd : null;
  const { fila: f, hay } = filaEfectivo(ef.ciudad);
  if (f){
    const tasa = calcularTasaEnvio(f, 'mayor');
    const pct = (tasa > 0 && tasa <= 1) ? Math.round((1 - tasa) * 10000) / 100 : null;
    if (pct !== null){
      if (entregar) cobrado = redondear(entregar * (1 + pct / 100));
      else if (cobrado) entregar = redondear(cobrado / (1 + pct / 100));
      info.push(f.nombre.trim() + (f.ciudades ? ' (' + f.ciudades + ')' : '') + ' → +' + pct + '% (mayor, de la hoja de tasas).');
      if (entregar && f.montoMinimo > 0 && entregar < f.montoMinimo) notas.push('⚠️ El mínimo para ' + f.nombre.replace(/-?\s*efectivo venezuela\s*-?/i, '').trim() + ' es ' + fmt2(f.montoMinimo) + '$ y pide ' + fmt2(entregar) + '$.');
    } else notas.push('⚠️ No pude leer el % de ' + f.nombre.trim() + ' en la hoja de tasas: falta calcular lo que se cobra.');
  } else if (ef.ciudad) notas.push(hay ? '⚠️ No encontré ' + ef.ciudad + ' en la hoja de tasas (filas "Estado-Efectivo Venezuela"): ¿entregamos ahí? Falta calcular lo que se cobra.'
                                        : '⚠️ No pude leer el efectivo de Venezuela en la hoja de tasas: falta calcular lo que se cobra.');
  // la FOTO de la cedula: en el mismo mensaje (el pie de la foto) o una foto del cliente de hace poco
  let foto = ef.foto ? 'mismo' : '';
  if (!foto){ const c = recientesDelCliente(10).filter(r => r.tipo === 'captura').sort((a, b) => (Date.parse(b.fecha_mensaje) || 0) - (Date.parse(a.fecha_mensaje) || 0))[0]; if (c) foto = horaEcu(c.fecha_mensaje); }
  if (foto && foto !== 'mismo') info.push('La foto de la cédula sería la que mandó a las ' + foto + '.');
  // los 5 requisitos: lo que falte se le pide con las mismas lineas de la plantilla
  const faltan = [];
  if (!entregar && !cobrado) faltan.push(['el monto', '1. Envío monto:']);
  if (!foto) faltan.push(['la foto de la cédula', '2. FOTO CEDULA:']);
  if (!ef.telefono) faltan.push(['el número de quien recibe', '3. número De quien recibe:']);
  if (!ef.ciudad) faltan.push(['la ciudad', '4. Ciudad:']);
  if (!ef.envia) faltan.push(['quién envía', '5. Quien envia:']);
  if (faltan.length) notas.push('⚠️ Falta ' + unir(faltan.map(x => x[0])) + '.\n➡️ al cliente (si en 3 min no lo manda): "'
    + TEXTO_REQUISITOS_MONEY.concat([''], faltan.map(x => x[1]), ['', 'Rellenar este SMS ⚠️']).join('\n') + '"');
  const t = String(texto || '').trim(), msgs = [];
  if (foto === 'mismo') msgs.push('📷 [la foto de la cédula]' + (t ? '\n' + t : ''));
  else { if (t) msgs.push(t); if (foto) msgs.push('📷 [la foto de la cédula, de las ' + foto + ']'); }
  msgs.push([fmt2(cobrado), nombre.toUpperCase(), ef.ciudad || '¿ciudad?', fmt2(entregar)].join('\n'));
  return { msgs, notas, info, cobrado, entregar };
}
// Los montos en dolares escritos en el pedido, en orden ("Pedido USDT / 150$ / Cliente / 145.5$" -> [150, 145.5]).
function montosEnDolares(texto){
  const aNum = s => { s = String(s).replace(/[^0-9.,]/g, '').replace(/[.,]+$/, ''); if (!s) return null; const u = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    let v; if (u === -1) v = parseFloat(s); else { const dec = s.slice(u + 1); v = (dec.length === 3) ? parseFloat(s.replace(/[.,]/g, '')) : parseFloat(s.slice(0, u).replace(/[.,]/g, '') + '.' + dec); }
    return isNaN(v) ? null : v; };
  const out = [];
  for (const m of String(texto || '').matchAll(/\$[ \t]*(\d[\d.,]*\d|\d)|(?<![\w.@$])(\d[\d.,]*\d|\d)[ \t]*(?:\$|usdt\b|usd\b|d[oó]lares)/gi)){
    const v = aNum(m[1] || m[2]);
    if (v !== null && v > 0 && out.indexOf(v) === -1) out.push(v);
  }
  return out;
}
// BINANCE: de todo lo que mando el cliente se pega UNA sola cosa, en este orden (protocolo de pedidos, seccion 8):
// BEP20 (0x..., 42) > TRC20 (T..., 34) > correo > telefono > ID Binance. Se lee del texto ORIGINAL (las direcciones distinguen mayusculas).
function destinosBinance(texto){
  const t = String(texto || ''), out = [];
  const bep = t.match(/\b0x[a-fA-F0-9]{40}\b/); if (bep) out.push({ tipo: 'BEP20', valor: bep[0] });
  const trc = t.match(/\bT[1-9A-HJ-NP-Za-km-z]{33}\b/); if (trc) out.push({ tipo: 'TRC20', valor: trc[0] });
  // otra billetera (ni BEP20 ni TRC20: otra red o mal copiada): se pega, pero se avisa que hay que confirmar la red
  const otra = (bep || trc) ? null : t.match(/\b(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{26,60}\b/); if (otra) out.push({ tipo: 'billetera', valor: otra[0] });
  const correo = t.match(/[^\s@*:]+@[^\s@*]+\.[a-zA-Z]{2,}/); if (correo) out.push({ tipo: 'correo', valor: correo[0] });
  const tel = t.match(/(?:\+\d{1,3}[\s-]?)\d[\d\s-]{6,14}\d/); if (tel) out.push({ tipo: 'teléfono', valor: tel[0].replace(/[\s-]/g, '') });
  // (21/12) "123456789 ID / Usuario Fulano": el numero va ANTES de "ID"
  const id = t.match(/(?:^|\n)[ \t]*(\d{6,12})[ \t]*[-:.]?[ \t]*(?:binance[ \t]*)?id\b/i)
    || t.match(/\b(?:binance\s*)?(?:pay\s*)?id\b(?:\s*(?:de\s*)?binance)?\s*[:./]?\s*([A-Za-z0-9_.-]{4,30})/i); if (id) out.push({ tipo: 'ID Binance', valor: id[1] });
  return out;
}
// Un pedido a BINANCE o ZELLE (caja dolar) va en 2 mensajes (protocolo, secciones 1.4, 8 y 9; fotos de los grupos):
//   1) BINANCE: solo el destino ganador (si es BEP20, otro mensaje que dice "BEP20") | ZELLE: los datos tal cual los mando el cliente
//   2) lo COBRADO en $ / el NOMBRE del cliente / lo que se ENTREGA ("150 / NOMBRE / 145.5")
// Binance: el cliente dice lo que paga en $ y se le resta el % ("$1500 - 3% = 1455"). Zelle: dice lo que hay que mandar por Zelle y
// se le suma el % ("$240 + 3% = 247.20"). Si el cliente escribe los dos montos se usan esos, y se avisa si no cuadran con la hoja.
function pedidoEnDolares(g, ped, texto, forma, por){
  if (g === 'EURO') return pedidoEnEuros(ped, texto, forma, por);
  if (g === 'MONEY') return pedidoEnEfectivo(ped, texto);
  // RECARGA de celular (Kelvin, 30/11): va a ECUADOR SIN %: se cobra lo mismo que se recarga
  if (ped.datos && ped.datos.recarga){
    const rec = ped.datos.recarga, m = ped.monto_usd > 0 ? ped.monto_usd : null;
    const notasR = m ? [] : ['⚠️ Sin monto: falta que diga de cuánto es la recarga.\n➡️ al cliente (si en 3 min no lo manda): "' + TEXTO_PEDIR_MONTO + '"'];
    return { msgs: [String(texto || '').trim(), [fmt2(m), nombre.toUpperCase(), fmt2(m)].join('\n')], notas: notasR,
             info: ['Recarga ' + (rec.operadora || 'de celular') + ' (sin %).'], cobrado: m, entregar: m };
  }
  const notas = [], info = [];
  // (el monto que salio del PAGO del cliente es lo COBRADO, en cualquier caja: 30/11)
  const dePago = !!(ped.datos && ped.datos.monto_de_pago);
  const lista = dePago ? [] : montosEnDolares(texto);
  const base = lista.length ? lista : [ped.monto_usd, ped.datos && ped.datos.monto_sin_moneda].filter(v => v !== null && v !== undefined).map(Number);
  let cobrado = null, entregar = null;
  if (base.length >= 2){ const ord = [...new Set(base)].sort((a, b) => b - a); cobrado = ord[0]; entregar = ord[1]; }
  else if (base.length === 1){ if (g === 'BINANCE' || dePago) cobrado = base[0]; else entregar = base[0]; }
  const precio = precioMayor(g, forma, cobrado || entregar || 0);
  if (precio){
    if (cobrado !== null && entregar === null) entregar = redondear(entregarDe(g, cobrado, precio));
    else if (entregar !== null && cobrado === null) cobrado = redondear(cobradoDe(g, entregar, precio));
    else if (cobrado !== null && entregar !== null){
      // Binance: lo que se entrega sale de lo cobrado (- %). Zelle: lo cobrado sale de lo que se entrega (+ %).
      const [c2, e2] = (g === 'BINANCE') ? [cobrado, redondear(cobrado * precio.tasa)] : [redondear(cobradoDe(g, entregar, precio)), entregar];
      if (Math.abs(c2 - cobrado) > 0.05 || Math.abs(e2 - entregar) > 0.05)
        notas.push('⚠️ El cliente puso ' + fmt2(cobrado) + ' → ' + fmt2(entregar) + ', pero con el precio ' + precio.nombreModo + ' (' + precio.pct + '%) sería ' + fmt2(c2) + ' → ' + fmt2(e2) + '.');
    }
    info.push((forma ? 'Paga con ' + forma + (por ? ' (' + por + ')' : '') : 'No sé si paga con RST o por cuenta: lo calculé con el precio RST')
      + ' → ' + precio.pct + '% (' + precio.nombreModo + ', de la hoja de tasas).');
    if (!forma && cobrado !== null){ const pc = precioMayor(g, 'CUENTA', cobrado); if (pc && pc.pct !== precio.pct) info.push('Por cuenta sería ' + pc.pct + '%: ' + fmt2(g === 'BINANCE' ? redondear(cobrado * pc.tasa) : redondear(entregar * (1 + pc.pct / 100))) + '.'); }
  } else if (cobrado === null || entregar === null) notas.push('⚠️ No pude leer el precio en la hoja de tasas: falta calcular ' + (cobrado === null ? 'lo que se cobra' : 'lo que se entrega') + '.');
  if (cobrado === null && entregar === null) notas.push('⚠️ Sin monto: falta que diga cuánto.\n➡️ al cliente (si en 3 min no lo manda): "' + TEXTO_PEDIR_MONTO + '"');
  const msgs = [];
  if (g === 'BINANCE'){
    const ds = destinosBinance(texto);
    if (!ds.length) notas.push('⚠️ No encontré la billetera (BEP20/TRC20), el correo, el teléfono ni el ID de Binance.');
    else {
      msgs.push(ds[0].valor);
      if (ds[0].tipo === 'BEP20') msgs.push('BEP20');
      if (ds[0].tipo === 'billetera') notas.push('⚠️ La billetera no parece BEP20 ni TRC20: confirma la red con el cliente.');
      info.push('Se pega ' + (['correo', 'teléfono', 'ID Binance'].indexOf(ds[0].tipo) !== -1 ? 'el ' : 'la ') + ds[0].tipo + (ds.length > 1 ? ' (también mandó ' + unir(ds.slice(1).map(d => d.tipo)) + ': no se pega).' : '.'));
    }
  } else msgs.push(texto);
  msgs.push([fmt2(cobrado), nombre.toUpperCase(), fmt2(entregar)].join('\n'));
  return { msgs, notas, info, cobrado, entregar };
}

// ---------- (10/12) LA SUMA DEL BOT vs LA DEL COBRADOR (Kelvin: "si hazlo") ----------
// Despues de cada "corte" / "cierre del dia" el cobrador escribe SU suma ("1.490$ ✅🚛"). El bot anota la suya en cortesBot (llave
// sinBanco:<grupo del banco>; se guarda cuando sale su respuesta) y, cuando llega la del cobrador, las compara: si NO cuadran, avisa en
// el grupo de avisos; si cuadran, no dice nada. A que corte contesta cada suma se sabe por los mensajes recientes del grupo.
const ult9 = s => String(s || '').replace(/\D/g, '').slice(-9);
const tDe = r => Date.parse((r && r.fecha_mensaje) || '') || 0;
const filasBanco = () => { try { return $('Retiros Recientes').all().map(i => i.json).filter(r => r && r.id && r.mensaje_id !== fila.mensaje_id); } catch(e){ return []; } };
const nombreFila = r => { let d = r && r.datos; if (typeof d === 'string'){ try { d = JSON.parse(d); } catch(e){ d = {}; } } return String((d && d.autor_nombre) || '').trim() || 'El cobrador'; };
function anotarCorteBot(e){
  cortesBot = cortesBot.filter(x => x.mensaje_id !== e.mensaje_id).concat([e]);
  redisSiempre.push({ clave: 'sinBanco:' + grupo.grupo_jid, valor: estadoSinBanco(), ttl: 24 * 3600 });
}
function avisoSumas(que, bot, detalle, suma, quien){
  const dif = Math.round((suma - bot) * 100) / 100;
  if (Math.abs(dif) <= 0.5) return '';
  return '⚠️ ' + que + ' NO CUADRA:\n• Bot: ' + fmt2(bot) + '$' + (detalle ? ' (' + detalle + ')' : '') + '\n• ' + quien + ' escribió: ' + fmt2(suma) + '$\n'
    + 'Diferencia: ' + fmt2(Math.abs(dif)) + '$ (' + (dif > 0 ? 'el cobrador tiene más' : 'el bot tiene más') + '). Revisen qué RST falta o sobra.';
}

const envios = [];
let estadoFila = '', grupoDestinoFila = '', real = false;
let filaPendiente = 0;

// ---------- EL CLIENTE EDITO UN MENSAJE SUYO (26/11) ----------
// WhatsApp manda las ediciones CIFRADAS: se sabe cual mensaje cambio, nunca que dice ahora. Si lo que edito
// fue un retiro o una cuenta, el dato guardado quedo viejo y no hay forma de saber en que. Se le pide que lo
// mande de nuevo y la fila vieja pasa a 'verificar': asi no cuenta como repetida cuando llegue el reenvio
// (mismo banco y mismo codigo) ni se le avisa de vencimiento a un codigo que va a ser reemplazado.
let filaEditada = 0;
// ---------- PEDIDO / RST BORRADO (08/12): lo que junto "Revisar Borrado" ----------
let RB = {};
try { RB = $('Revisar Borrado').first().json || {}; } catch(e){ RB = {}; }
let motivoHF = '';
try { motivoHF = String($('Hace Falta Publicar?').first().json.motivo || ''); } catch(e){ motivoHF = ''; }
const hhmmB = iso => { const t = Date.parse(iso || ''); return t ? new Date(t - 5 * 3600000).toISOString().slice(11, 16) : ''; };
const fotoComprobante = () => (RB.comprobante_id && FOTO_B64) ? FOTO_B64 : null;
const movsDe = mid => SALDO.hoy.filter(m => m && String(m.mensaje_id || '') === String(mid || ''));
const descMovs = ms => ms.map(m => (m.tipo === 'pago' ? 'pago' : 'pedido') + ' ' + fmt2(Number(m.monto_usd)) + '$').join(', ');
// ---------- "NO COBRAR" (Kelvin, 12/12) ----------
// Donde quedo PUBLICADO por el bot un retiro del cliente: lo anoto "Armar Mapa" en Redis (pubCli) y "Cobro de lo Publicado"
// dice si ya lo cobraron. Sin eso (publicado antes del 12/12, o ya vencido en Redis) el grupo sale del nombre que quedo en
// la fila (grupo_destino), sin poder citar la publicacion.
let VIG_PUB = [];
try { VIG_PUB = $('Cobro de lo Publicado').all().map(i => i.json).filter(v => v && v.mensaje_id); } catch(e){ VIG_PUB = []; }
const noCobrarVig = [];        // las publicaciones viejas que pasan a 'verificar' en vigilancia_rst_mayor ("Armar No Cobrar")
const montosVig = [];          // montos citados en grupos de banco para actualizar resumen en vigilancia_rst_mayor (16/12)
let consolidadoCobros = null;  // (Kelvin, 16/12) corte/cierre de banco para el resumen consolidado en COBROS (5 min sin cortes nuevos, 17/12)
function publicadoDe(o){
  let ps = (Array.isArray(RB.pubs) ? RB.pubs : []).filter(p => p && p.grupo_jid);
  if (!ps.length && o && o.grupo_destino){
    ps = String(o.grupo_destino).split(',').map(s => s.trim()).filter(Boolean)
           .map(nom => ({ grupo_jid: destinos[quitar(nom)] || '', mensaje_id: '', destino: nom })).filter(p => p.grupo_jid);
  }
  return ps.map(p => Object.assign({}, p, { destino: String(p.destino || 'el banco'),
    cobro: p.mensaje_id ? String((VIG_PUB.find(v => v.grupo_jid === p.grupo_jid && String(v.mensaje_id) === String(p.mensaje_id)) || {}).cobro || '') : '' }));
}
// El "NO COBRAR" citando cada publicacion vieja (si la cita falla, "Reenviar sin Cita" lo manda igual: por eso dice cual es).
function avisarNoCobrar(o, ps, porque){
  let regs = o.registros;
  if (!Array.isArray(regs)){ let d = o.datos; if (typeof d === 'string'){ try { d = JSON.parse(d); } catch(e){ d = {}; } } regs = (d && d.registros) || []; }
  const r0 = regs[0] || {};
  const monto = (o.monto_usd !== null && o.monto_usd !== undefined) ? o.monto_usd : r0.monto_usd;
  const cual = [nombre.toUpperCase(), String(r0.banco || o.banco || ''), String((r0.datos || {}).tarjeta || ''),
                (monto !== null && monto !== undefined) ? fmt2(Number(monto)) + '$' : ''].filter(Boolean).join(' · ')
             + (o.fecha_mensaje ? ' (' + hhmmB(o.fecha_mensaje) + ')' : '');
  const t = TEXTO_BANCO_NO_COBRAR.replace('{cual}', cual).replace('{porque}', porque);
  for (const p of ps){
    envios.push({ etapa: 'banco', tipo: 'texto', jid: p.grupo_jid, texto: t, citar: p.mensaje_id || undefined,
                  vista: '➡️ a ' + p.destino + (p.mensaje_id ? ' (citando la publicación vieja)' : ' (sin poder citarla)') + ': "' + t + '"' });
    if (p.mensaje_id){
      // (Kelvin, 14/12): ademas del "NO COBRAR", el bot le pone reaccion ❌ directo a la publicacion en el grupo del banco.
      envios.push({ etapa: 'banco', tipo: 'reaccion', jid: p.grupo_jid, reaccionar_id: p.mensaje_id, emoji: '❌',
                    vista: '➡️ reacción ❌ a esa publicación en ' + p.destino });
      noCobrarVig.push({ grupo_jid: p.grupo_jid, mensaje_id: p.mensaje_id });
    }
  }
}
const respBorrado = (grupo.tipo === 'cliente' && !(Array.isArray(datos.registros) && datos.registros.length) && quiereAnularBorrado(fila.texto)) ? 'si' : respuesta;
// (21/12) ¿Este mensaje corto contesta "¿Ese es el retiro corregido?"? Solo si la ULTIMA pregunta del bot fue esa (la del banco mal
// escrito y la de "¿Lo anulamos?" van primero).
const dijoCobrado = grupo.tipo === 'cliente' && !(Array.isArray(datos.registros) && datos.registros.length) && diceYaCobrado(fila.texto);
const fotoPreg = (grupo.tipo === 'cliente' && fila.tipo !== 'captura' && !pendiente && !(RB.caso === 'respuesta' && RB.relevante))
  ? (recientesDelCliente(30).filter(r => r.tipo === 'captura' && r.estado === 'foto_corregida').sort(masNueva)[0] || null) : null;
if (motivoHF === 'borrado'){
  // ---------- EL CLIENTE BORRO UN PEDIDO O UN RST: se le pregunta si lo anulamos ----------
  if (!RB.relevante || !RB.orig) return [];          // borro un saludo, una foto, algo del equipo o algo viejo: nada
  const o = RB.orig, esPedido = !RB.esRetiro;
  real = (MODO === 'real') && grupo.publicar === true;
  // (Kelvin, 10/12) Mientras los PEDIDOS esten en ensayo, la pregunta "¿Lo anulamos?" no le llega al cliente y nadie contesta:
  // un pedido borrado que NO esta pasado en ningun grupo se ANULA solo (sale del saldo y de los que esperan su pago).
  // Caso real: Mario E mando un pedido de 4100$ por error, lo borro y lo mando de nuevo por 410$; quedaron los dos en el saldo.
  if (esPedido && !RB.pasado && !(PEDIDOS_MODO === 'real' && real)){
    const movs = movsDe(o.mensaje_id);
    anulaciones.push({ grupo_jid: grupo.grupo_jid, mensaje_id: o.mensaje_id });
    filaPendiente = o.id; estadoFila = 'anulado';
    const nEsp = pedidosEspera.length;
    pedidosEspera = pedidosEspera.filter(p => p.mensaje_id !== String(o.mensaje_id));
    if (pedidosEspera.length !== nEsp) redisSiempre.push({ clave: 'sinBanco:' + grupo.grupo_jid, valor: estadoSinBanco(), ttl: 7 * 24 * 3600 });
    const avisoA = '🗑️ ' + nombre + ' borró un pedido (' + hhmmB(o.fecha_mensaje) + '): ' + (RB.resumen || '') + '\nNo está pasado en ningún grupo: se ANULÓ solo'
      + (movs.length ? ' (sale del saldo: ' + descMovs(movs) + ')' : '') + '.\n(Mientras los pedidos estén en ensayo, al cliente no se le pregunta "¿Lo anulamos?".)';
    envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: avisoA, vista: avisoA });
  } else {
  const texto = (esPedido ? TEXTO_BORRADO_PEDIDO : TEXTO_BORRADO_RST).replace('{resumen}', RB.resumen || '');
  // (como los demas pedidos, lo de un PEDIDO en REAL sigue siendo solo vista previa; el de un RST si sale)
  // (12/12: tambien donde lo publico el bot, para el "NO COBRAR" si dice que si)
  const pend = { estado: 'pregunta', id: o.id, mensaje_id: o.mensaje_id, fecha_mensaje: o.fecha_mensaje, tipo: o.tipo, texto: String(o.texto || '').slice(0, 1500),
                 banco: o.banco || null, monto_usd: o.monto_usd, autor_rol: o.autor_rol, estado_fila: o.estado || '', registros: o.registros || [],
                 grupo_destino: o.grupo_destino || '', pubs: Array.isArray(RB.pubs) ? RB.pubs : [] };
  envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto, soloEnsayo: esPedido, vista: '➡️ al cliente: "' + texto + '"',
                redisSet: [{ clave: 'borrPend:' + grupo.grupo_jid, valor: JSON.stringify(pend), ttl: 6 * 3600 }] });
  const movs = movsDe(o.mensaje_id);
  // Un retiro que publico el bot y todavia no cobran SI se puede anular (12/12): se avisa "NO COBRAR" en el banco.
  const ps = esPedido ? [] : publicadoDe(o);
  const cobradoP = ps.find(p => p.cobro === 'cobrado');
  const pasadoB = RB.pasado || (cobradoP ? { grupo_nombre: cobradoP.destino + ' (ya lo COBRARON)', fecha_mensaje: '' } : null);
  const siDice = pasadoB
    ? 'ya está pasado en ' + pasadoB.grupo_nombre + (pasadoB.fecha_mensaje ? ' (' + hhmmB(pasadoB.fecha_mensaje) + ')' : '') + ': NO se anula. Se le reescribe ' + (esPedido ? 'el pedido' : 'el retiro')
      + (esPedido ? (RB.comprobante_id ? ', se le manda el comprobante' + (fotoComprobante() ? ' (la foto de abajo)' : ' (no pude bajar la foto)') : ' (no encontré comprobante citándolo)') + ', el sticker "Pedido pagado"' : '')
      + ' y "' + (esPedido ? TEXTO_BORRADO_YA_PEDIDO : TEXTO_BORRADO_YA_RST) + '"'
    : ps.length
    ? 'está publicado en ' + ps.map(p => p.destino).join(', ') + ' y todavía no lo cobran: se ANULA, ahí se avisa "NO COBRAR"' + (ps.every(p => p.mensaje_id) ? ' citando la publicación' : ' (sin poder citarla)')
      + (movs.length ? ' (sale del saldo: ' + descMovs(movs) + ')' : '') + ' y se le dice "' + TEXTO_BORRADO_ANULADO_RST + '"'
    : 'no lo encuentro pasado en ningún grupo de banco/país: se ANULA' + (movs.length ? ' (sale del saldo: ' + descMovs(movs) + ')' : '') + ' y se le dice "' + (esPedido ? TEXTO_BORRADO_ANULADO_PEDIDO : TEXTO_BORRADO_ANULADO_RST) + '"';
  const aviso = '🗑️ ' + nombre + ' borró ' + (esPedido ? 'un pedido' : 'un retiro') + ' (' + hhmmB(o.fecha_mensaje) + '): ' + (RB.resumen || '') + '\nSi dice SÍ → ' + siDice + '\nSi dice NO → "' + TEXTO_BORRADO_NO + '"';
  envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
  const f = fotoComprobante();
  if (f) envios.push({ etapa: 'cliente', tipo: 'imagen', jid: grupo.grupo_jid, base64: f.data, mimetype: f.mimetype, caption: '', soloEnsayo: true, vista: '' });
  }
}
else if (fotoPreg && (dijoCobrado || respuesta)){
  // ---------- EL CLIENTE CONTESTA "¿Ese es el retiro corregido?" (Kelvin, 21/12) ----------
  real = (MODO === 'real') && grupo.publicar === true;
  filaPendiente = fotoPreg.id;
  const deLas = 'la foto de las ' + horaEcu(fotoPreg.fecha_mensaje);
  if (dijoCobrado){
    estadoFila = 'foto_revisar';
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_ASESOR_REVISA, citar: fila.mensaje_id, vista: '➡️ al cliente: "' + TEXTO_ASESOR_REVISA + '"' });
    const aviso = '👀 ' + nombre + ' dice que ese retiro YA ESTÁ COBRADO (' + deLas + '). Revísenlo: le dije que un asesor lo ve en un momento.';
    envios.push({ etapa: 'aviso', siempre: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
  } else if (respuesta === 'si'){
    estadoFila = 'foto_si';
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_FOTO, citar: fila.mensaje_id, vista: '➡️ al cliente: "' + TEXTO_FOTO + '"' });
  } else {
    estadoFila = 'foto_no';
    const aviso = '📷 ' + nombre + ' dice que ' + deLas + ' NO es un retiro corregido. No la sumé ni la pasé a Captures: si es OTRO pago, pásala tú.';
    envios.push({ etapa: 'aviso', siempre: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
  }
}
else if (!pendiente && respBorrado && RB.caso === 'respuesta' && RB.relevante && RB.orig){
  // ---------- EL CLIENTE CONTESTA "¿Lo anulamos?" ----------
  const o = RB.orig, esPedido = !RB.esRetiro;
  real = (MODO === 'real') && grupo.publicar === true;
  const limpiar = [{ clave: 'borrPend:' + grupo.grupo_jid, valor: JSON.stringify({ estado: 'usado' }), ttl: 60 }];
  const soloEnsayo = esPedido;
  // (12/12) un retiro publicado por el bot que todavia no cobran SI se anula, con el "NO COBRAR" en el banco
  const ps = esPedido ? [] : publicadoDe(o);
  const cobradoP = ps.find(p => p.cobro === 'cobrado');
  const pasadoR = RB.pasado || (cobradoP ? { grupo_nombre: cobradoP.destino + ' (ya lo COBRARON)', fecha_mensaje: '' } : null);
  let aviso;
  if (respBorrado === 'no'){
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_BORRADO_NO, citar: fila.mensaje_id, soloEnsayo, redisSet: limpiar, vista: '➡️ al cliente: "' + TEXTO_BORRADO_NO + '"' });
    aviso = '🗑️ ' + nombre + ' dijo que NO anulemos ' + (esPedido ? 'el pedido' : 'el retiro') + ' que borró (' + (RB.resumen || '') + '): queda como estaba.';
  } else if (!pasadoR){
    anulaciones.push({ grupo_jid: grupo.grupo_jid, mensaje_id: o.mensaje_id });
    filaPendiente = o.id; estadoFila = 'anulado';
    const t = esPedido ? TEXTO_BORRADO_ANULADO_PEDIDO : TEXTO_BORRADO_ANULADO_RST;
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: t, citar: fila.mensaje_id, soloEnsayo, redisSet: limpiar, vista: '➡️ al cliente: "' + t + '"' });
    if (ps.length) avisarNoCobrar(o, ps, NO_COBRAR_ANULO);
    const movs = movsDe(o.mensaje_id);
    aviso = '🗑️ ' + nombre + ' borró ' + (esPedido ? 'un pedido' : 'un retiro') + ' (' + (RB.resumen || '') + ') y dijo que SÍ lo anulemos. '
          + (ps.length ? 'Estaba publicado en ' + ps.map(p => p.destino).join(', ') + ' sin cobrar: ahí se avisó "NO COBRAR"' + (ps.every(p => p.mensaje_id) ? ' citándolo' : ' (sin poder citarlo: revisen cuál es)') + ' y quedó ANULADO'
                       : 'No estaba pasado en ningún grupo: quedó ANULADO')
          + (movs.length ? ' (sale del saldo: ' + descMovs(movs) + ')' : '') + '. Fila ' + o.id + ' → anulado.';
  } else {
    const reg = (esPedido ? TEXTO_BORRADO_REGISTRO_PEDIDO : TEXTO_BORRADO_REGISTRO_RST) + '\n\n' + String(o.texto || '').trim();
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: reg, soloEnsayo, redisSet: limpiar, vista: '➡️ al cliente: "' + reg + '"' });
    const f = fotoComprobante();
    if (esPedido && f) envios.push({ etapa: 'cliente', tipo: 'imagen', jid: grupo.grupo_jid, base64: f.data, mimetype: f.mimetype, caption: 'Comprobante', soloEnsayo, vista: '➡️ al cliente: la foto del comprobante (de ' + pasadoR.grupo_nombre + ')' });
    if (esPedido) envios.push({ etapa: 'cliente', tipo: 'sticker', jid: grupo.grupo_jid, sticker: STICKER_PAGADO, soloEnsayo, vista: '➡️ al cliente: sticker "Pedido pagado"' });
    const t = esPedido ? TEXTO_BORRADO_YA_PEDIDO : TEXTO_BORRADO_YA_RST;
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: t, soloEnsayo, vista: '➡️ al cliente: "' + t + '"' });
    aviso = '🗑️ ' + nombre + ' quería anular ' + (esPedido ? 'el pedido' : 'el retiro') + ' que borró (' + (RB.resumen || '') + '), pero ya está pasado en ' + pasadoR.grupo_nombre
          + (pasadoR.fecha_mensaje ? ' (' + hhmmB(pasadoR.fecha_mensaje) + ')' : '') + ': NO se anuló.' + (esPedido && !f ? ' (no encontré la foto del comprobante: mándasela tú)' : '');
  }
  envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
}
else if (datos.editado_id){
  const idEditado = String(datos.editado_id || '');
  let orig = null;
  // (desde el 27/11 "Retiros Recientes" tambien trae las filas 'otro' de los pedazos de pedido: editar un saludo no cuenta)
  try { orig = $('Retiros Recientes').all().map(i => i.json).find(r => r && r.id && String(r.mensaje_id) === idEditado && ['rst', 'rct', 'mixto', 'beneficiario'].indexOf(r.tipo) !== -1 && dentroDe30(r)) || null; } catch(e){}
  if (!orig) return [];                      // edito un saludo, una foto o algo viejo: no hay nada que corregir
  real = (MODO === 'real') && grupo.publicar === true;
  filaEditada = orig.id;
  estadoFila = 'verificar';
  // (12/12) la fila conserva DONDE quedo publicado (antes se borraba y un borrado despues creia que no estaba pasado)
  grupoDestinoFila = String(orig.grupo_destino || '');
  envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_CLIENTE_EDITO, citar: idEditado,
                vista: '➡️ al cliente (citando el mensaje que editó): "' + TEXTO_CLIENTE_EDITO + '"' });
  const queEs = (orig.tipo === 'beneficiario') ? 'una cuenta' : 'un retiro';
  let aviso = '✏️ ' + nombre + ' editó ' + queEs + ' que ya había mandado' + (orig.banco ? ' (' + orig.banco + ')' : '') +
                '. WhatsApp no deja leer las ediciones, así que se le pidió que lo mande de nuevo; la fila ' + orig.id + ' queda en verificar.';
  // (Kelvin, 12/12) Si el bot YA lo habia publicado en el banco, el viejo no se cobra: "NO COBRAR" citando la publicacion,
  // sale del saldo (el reenvio trae su propio pago) y en la vigilancia pasa a 'verificar'. Si ya lo cobraron, solo se avisa.
  const ps = (orig.tipo === 'beneficiario') ? [] : publicadoDe(orig);
  const cobradoP = ps.find(p => p.cobro === 'cobrado');
  if (cobradoP){
    aviso += '\n⚠️ OJO: ya estaba publicado en ' + cobradoP.destino + ' y YA LO COBRARON. Si lo manda de nuevo, avisen en ' + cobradoP.destino + ' que NO se cobra otra vez.';
  } else if (ps.length && real){
    avisarNoCobrar(orig, ps, NO_COBRAR_EDITO);
    const movs = movsDe(orig.mensaje_id);
    anulaciones.push({ grupo_jid: grupo.grupo_jid, mensaje_id: orig.mensaje_id });
    aviso += '\nYa estaba PUBLICADO en ' + ps.map(p => p.destino).join(', ') + ': ahí se avisó que NO cobren el viejo'
           + (ps.every(p => p.mensaje_id) ? ' (citándolo)' : ' (sin poder citarlo: revisen cuál es)')
           + (movs.length ? ' y sale del saldo (' + descMovs(movs) + ')' : '') + '. Solo se cobra el que mande corregido.';
  } else if (ps.length || grupoDestinoFila){
    aviso += '\n⚠️ OJO: ya estaba publicado en ' + (ps.length ? ps.map(p => p.destino).join(', ') : grupoDestinoFila) + '. Si lo manda de nuevo, avisen ahí que el primero NO se cobra.';
  }
  envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
}
else if (pendiente && respuesta === 'no'){
  // ---------- el cliente dice que NO es ese banco ----------
  real = (MODO === 'real') && grupo.publicar === true;
  filaPendiente = pendiente.id;
  estadoFila = 'verificar';
  envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_CLIENTE_VERIFICAR, citar: pendiente.mensaje_id,
                vista: '➡️ al cliente (dijo que NO es ' + (pendiente.banco || 'ese banco') + '; citando su retiro): "' + TEXTO_CLIENTE_VERIFICAR + '"' });
}
else if (montoCitadoEnBanco(grupo, fila) !== null){
  // ---------- MONTO CITADO EN GRUPO DE BANCO (16/12): completa/corrige el monto de un RST sin tocar su estado de cobro ----------
  const montoC = montoCitadoEnBanco(grupo, fila);
  const citaId = String(datos.cita_id || '');
  const bancoNom = String(grupo.nombre || 'BANCO').toUpperCase();
  montosVig.push({ grupo_jid: grupo.grupo_jid, mensaje_id: citaId, resumen: bancoNom + ' ' + fmt2(montoC) + '$ (corregido)' });
  const avisoM = '✏️ Monto actualizado en ' + bancoNom + ' (citando ' + citaId.slice(-6) + '): *' + fmt2(montoC) + '$* — ya suma en el corte.';
  envios.push({ etapa: 'aviso', siempre: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: avisoM, vista: avisoM });
}
else if (motivoHF === 'rst_sin_monto'){
  // ---------- RST SIN MONTO EN GRUPO DE BANCO (16/12): avisa para que lo citen con el monto en vez de editar ----------
  const bancoNom = String(grupo.nombre || 'BANCO').toUpperCase();
  const avisoS = '⚠️ RST sin monto en ' + bancoNom + ' (no sumará en el corte): cítalo en el grupo con el monto (ej. 300) para que sume.';
  envios.push({ etapa: 'aviso', siempre: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: avisoS, vista: avisoS });
}
else if (motivoHF === 'pedido_moneda'){
  // ---------- ¿SE AGOTO LA MONEDA? (Kelvin, 22/12) ---------- solo avisa el pedido que cruza el limite que anotaron en avisos.
  real = MODO === 'real';
  const avisoG = avisoAgotadaJK(MONEDAS_AMBOS, FILAS_MONEDA, CSV_MONEDA, Object.assign({}, fila, { id: filaId }));
  if (avisoG) envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: avisoG, estado_fila: 'visto', vista: avisoG });
}
else if (esLiberarTasa(grupo, fila)){
  // ---------- LIBERAR TASA CERRADA (Kelvin / operadora) ----------
  real = (MODO === 'real') && grupo.publicar === true;
  tasaCerrada = null;
  redisSiempre.push({ clave: 'sinBanco:' + grupo.grupo_jid, valor: estadoSinBanco(), ttl: 7 * 24 * 3600 });
  const texto = '🔓 Tasa cerrada liberada. Los próximos pedidos van con la tasa vigente.';
  envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto, citar: fila.mensaje_id, vista: '➡️ en ' + (grupo.nombre || nombre) + ' (liberar tasa): "' + texto + '"' });
}
else if (esAnularMovimiento(grupo, fila)){
  // ---------- ANULAR PAGO QUE REBOTO / PEDIDO CANCELADO (Kelvin / operadora, 01/12) ----------
  const citaId = String(datos.cita_id || '');
  anulaciones.push({ grupo_jid: grupo.grupo_jid, mensaje_id: citaId });
  const afectados = SALDO.hoy.filter(m => m && String(m.mensaje_id || '') === citaId);
  let vista;
  if (afectados.length){
    const r2 = v => Math.round(v * 100) / 100;
    const restantes = SALDO.hoy.filter(m => !afectados.includes(m));
    const d = cuentasDelDia(restantes);
    const delta = afectados.reduce((a, m) => a + (m.tipo === 'pedido' ? Number(m.monto_usd) : -Number(m.monto_usd)), 0);
    const desc = afectados.map(m => (m.tipo === 'pago' ? 'Pago' : 'Pedido') + ' ' + fmt2(Number(m.monto_usd)) + '$ (' + (m.detalle || '') + ')').join('; ');
    vista = '🗑️ Movimiento anulado ("' + String(fila.texto || '').trim().slice(0, 40) + '"): ' + desc
      + '\n💰 Hoy: pagó ' + fmt2(r2(d.pagos)) + '$ · pidió ' + fmt2(r2(d.pedidos)) + '$ → ' + (d.saldo >= 0 ? 'le sobran ' + fmt2(r2(d.saldo)) : 'le faltan ' + fmt2(r2(-d.saldo))) + '$ · corrido: ' + conSigno(r2(SALDO.corrido + delta));
  } else {
    vista = '🗑️ Anulación aplicada ("' + String(fila.texto || '').trim().slice(0, 40) + '") al mensaje citado ' + citaId.slice(-6) + ': si tenía movimiento en movimientos_mayor quedó en estado anulado.';
  }
  envios.push({ etapa: 'anulacion', soloEnsayo: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: vista, vista });
}
else if (esCerrarTasa(grupo, fila)){
  // ---------- CERRAR TASA (Mayor, 30/11): cliente = 30 min | equipo = 1h (o "por Xh / X min") ----------
  real = (MODO === 'real') && grupo.publicar === true;
  const esEquipo = puedeConfirmarCaja(grupo, fila);
  const txtRaw = String(fila.texto || '');
  const txtNorm = quitar(txtRaw);
  const destino = detectarDestinoTasa(txtRaw);
  // Duracion: equipo puede indicar "por 2h" o "por 45 min"; por defecto equipo=60 min, cliente=30 min.
  let minutos = esEquipo ? 60 : 30;
  if (esEquipo){
    const mH = txtNorm.match(/\bpor\s+(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hora|horas)\b/);
    const mM = txtNorm.match(/\bpor\s+(\d+)\s*(?:m|min|mins|minuto|minutos)\b/);
    if (mH) minutos = Math.min(Math.max(Math.round(parseFloat(mH[1].replace(',', '.')) * 60), 10), 480);
    else if (mM) minutos = Math.min(Math.max(parseInt(mM[1], 10), 10), 480);
  }
  // Tope en USD ("hasta 2000$", "$1000", "1.000$")
  const aNumT = s => { s = String(s || '').replace(/[.,]+$/, ''); const u = Math.max(s.lastIndexOf('.'), s.lastIndexOf(',')); const v = u === -1 ? parseFloat(s) : (s.length - u - 1 === 3 ? parseFloat(s.replace(/[.,]/g, '')) : parseFloat(s.slice(0, u).replace(/[.,]/g, '') + '.' + s.slice(u + 1))); return isNaN(v) ? null : v; };
  let topeUsd = null;
  const mHasta = txtRaw.match(/\bhasta\s+\$?\s*(\d[\d.,]*)\s*\$?/i) || txtRaw.match(/\$\s*(\d[\d.,]*)/) || txtRaw.match(/(\d[\d.,]*)\s*(?:\$|usd\b|dolares?\b)/i);
  if (mHasta){ const v = aNumT(mHasta[1]); if (v > 0) topeUsd = v; }
  // Tasa o % explicito (solo si es equipo: "cerrar tasa 1034" o "cerrar tasa 3% binance")
  let tasaVal = null, pctVal = null;
  if (esEquipo){
    const mPct = txtRaw.match(/(\d+(?:[.,]\d+)?)\s*%/);
    if (mPct) pctVal = parseFloat(mPct[1].replace(',', '.'));
    else {
      const mTasa = txtRaw.match(/\btasa\s+(\d[\d.,]*)(?!\s*(?:\$|usd|%|h\b|min\b))/i);
      if (mTasa){ const v = aNumT(mTasa[1]); if (v > 0) tasaVal = v; }
    }
  }
  // Si no se especifico numero manual, tomar la tasa vigente de la hoja para ese destino
  const esCaja = destino === 'BINANCE' || destino === 'ZELLE';
  const formaCli = (quitar(grupo.forma_pago) === 'cuenta') ? 'CUENTA' : 'RST';
  if (tasaVal === null && pctVal === null && destino){
    if (esCaja){
      const pr = precioMayor(destino, formaCli, topeUsd || 0);
      if (pr) pctVal = pr.pct;
    } else {
      const pHoja = filaDeLaHoja(destino);
      if (pHoja){
        const modoH = (topeUsd >= 1000 && tieneTasaMayorVolumen(pHoja)) ? 'mayor_volumen' : (formaCli === 'CUENTA' ? 'mayor' : 'mayor_rst');
        const tH = calcularTasaEnvio(pHoja, modoH);
        if (tH > 0) tasaVal = Math.round(tH * 100) / 100;
      }
    }
  }
  if (destino && !esEquipo && (MONEDAS_HOY[destino] || {}).e === 'cerrado'){      // apagado en la hoja: no se le cierra tasa a un cliente
    const texto = textoCerrado(destino, MONEDAS_HOY[destino]);
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto, citar: fila.mensaje_id, vista: '➡️ al cliente (cerrar tasa): "' + texto + '"' });
  } else if (!destino && tasaVal === null && pctVal === null){
    const texto = '¿Para qué país o caja (ej. Venezuela, Colombia, Binance, Zelle) y qué monto deseas cerrar tasa?';
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto, citar: fila.mensaje_id, vista: '➡️ al cliente (faltó país para cerrar tasa): "' + texto + '"' });
  } else if (tasaVal === null && pctVal === null){
    const texto = 'No encontré tasa vigente para ' + destino + ' en este momento. Confirma con un asesor.';
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto, citar: fila.mensaje_id, vista: '➡️ al cliente (sin tasa en hoja): "' + texto + '"' });
  } else {
    const ahoraMs = Date.now(), venceIso = new Date(ahoraMs + minutos * 60000).toISOString();
    tasaCerrada = { pais: destino || 'General', tasa: tasaVal, pct: pctVal, tope_usd: topeUsd, usado_usd: 0, origen: esEquipo ? 'equipo' : 'cliente',
                    minutos, cerrada_en: new Date(ahoraMs).toISOString(), vence_en: venceIso };
    redisSiempre.push({ clave: 'sinBanco:' + grupo.grupo_jid, valor: estadoSinBanco(), ttl: 7 * 24 * 3600 });
    const etiquetaTasa = (pctVal !== null) ? (fmt2(pctVal) + '%') : fmt2(tasaVal);
    const durTxt = (minutos % 60 === 0) ? ((minutos / 60) + (minutos === 60 ? ' hora' : ' horas')) : (minutos + ' min');
    const texto = '🔒 Tasa cerrada: *' + (destino || 'General') + ' ' + etiquetaTasa + '*' + (topeUsd ? ' (hasta *' + fmt2(topeUsd) + '$*)' : '') + '. Válida por ' + durTxt + ' (hasta las ' + hora12Ec(venceIso) + ').';
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto, citar: fila.mensaje_id, vista: '➡️ en ' + (grupo.nombre || nombre) + ' (cierre de tasa): "' + texto + '"' });
  }
}
else if ($('Hace Falta Publicar?').first().json.motivo === 'cuenta_dia'){
  // ---------- LA CUENTA PARA PAGAR (Kelvin, 21/12) ----------
  // Sale el texto y despues la cuenta sola en su propio mensaje, para que la pueda copiar (como en el detal). Fuera de horario, nada.
  real = (MODO === 'real') && grupo.publicar === true;
  if (real && abierto){
    const claveC = pideCuentaDelDia(grupo, fila), paisC = claveC === 'peru' ? 'Perú' : claveC === 'mexico' ? 'México' : claveC === 'panama' ? 'Panamá' : claveC.charAt(0).toUpperCase() + claveC.slice(1);
    const cuentaHoy = cuentaHoyDe(claveC);
    const estadoC = estadoPaisJK(MONEDAS_DICHAS, paisC);
    if (estadoC === 'envio' || estadoC === 'cerrado'){      // (23/12) "Chile solo envío", o en No en la hoja: desde alla no se recibe, no se pasa la cuenta
      const textoN = estadoC === 'cerrado' ? textoCerrado(paisC) : textoNoRecibimos(paisC);
      envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: textoN, citar: fila.mensaje_id, estado_fila: 'disponibilidad', vista: '➡️ al cliente (pide la cuenta): "' + textoN + '"' });
      estadoFila = 'disponibilidad';
    } else if (cuentaHoy){
      const textoC = 'Le paso la cuenta de ' + paisC + ' para hoy 👇 Cuando pague, envíenos el comprobante por aquí.';
      envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: textoC, citar: fila.mensaje_id, estado_fila: 'cuenta_dada', vista: '➡️ al cliente: "' + textoC + '"' });
      envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: cuentaHoy, estado_fila: 'cuenta_dada', vista: '➡️ al cliente: la cuenta del día' });
      estadoFila = 'cuenta_dada';
    } else {
      const avisoC = '⚠️ ' + nombre + ' pidió la cuenta para pagar y no encontré una de ' + paisC + ' MAYOR para hoy en la hoja. Pásenla ustedes en ' + (grupo.nombre || 'su grupo') + '.';
      envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: avisoC, vista: avisoC });
    }
  }
}
else if ($('Hace Falta Publicar?').first().json.motivo === 'deuda'){
  // ---------- "ME PASAS MI DEUDA ACTUALIZADA" (Kelvin, 23/12) ---------- el bot no da el numero: avisa que la operadora se la envia.
  // Una sola vez cada 30 minutos. Si saludo, el saludo va delante (bloque SALUDO). Cerrados no se le promete "en un momento".
  real = (MODO === 'real') && grupo.publicar === true;
  // "Para pagarte lo de ayer" despues de una foto es el pie de su pago, no una pregunta.
  const queDeuda = pideDeuda(grupo, fila);
  const pieDePago = /^\W*para\s/i.test(String(fila.texto || '')) && recientesDelCliente(10).some(r => r.tipo === 'captura');
  if (real && !pieDePago && !recientesDelCliente(30).some(r => pideDeuda(grupo, r))){
    const queEnvia = { ayer: 'cuánto es lo de ayer y con qué tasa', tasa: 'cuánto es y con qué tasa' }[queDeuda];
    const textoDe = abierto ? 'Claro, nuestra operadora le envía ' + (queEnvia || 'su deuda apenas la actualice') + '. Denos un momento, por favor 🙏'
      : 'Claro. En este momento estamos cerrados; al abrir, nuestra operadora le envía ' + (queEnvia || 'su deuda actualizada') + ' 🙏';
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: textoDe, citar: fila.mensaje_id, estado_fila: 'deuda_pedida', vista: '➡️ al cliente (pide su deuda): "' + textoDe + '"' });
    estadoFila = 'deuda_pedida';
  }
}
else if ($('Hace Falta Publicar?').first().json.motivo === 'disponibilidad'){
  // ---------- "¿HAY USDT?" (Kelvin, 21/12) ---------- solo con lo que el equipo dijo HOY en avisos; si no lo ha dicho, silencio.
  real = (MODO === 'real') && grupo.publicar === true;
  const pideE = preguntaEfectivoJK(fila.texto), pregD = pideE ? null : preguntaDisponibilidad(fila.texto);
  if (real && abierto && (pregD || pideE)){
    const mD = pideE ? null : montoDeConsulta(fila.texto);
    if (mD && pregD.ids.length === 1) pregD.cotiza = mD;
    const textoD = pideE ? textoEfectivoMayor() : textoDisponibilidad(pregD);
    if (textoD){
      envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: textoD, citar: fila.mensaje_id, estado_fila: 'disponibilidad', vista: '➡️ al cliente (si hay moneda): "' + textoD + '"' });
      estadoFila = 'disponibilidad';
    }
  }
}
else if ((esConsultaTasa(grupo, fila) ? (!datos.pieza || montoDeConsulta(fila.texto)) : (!datos.pieza && esSeguimientoPaisTasa(grupo, fila))) && !(Array.isArray(datos.registros) && datos.registros.length)){
  // ---------- CONSULTA DE TASA DEL MAYOR (30/11) ---------- desde el 21/12 se le contesta al cliente (Kelvin: "ya quiero que el bot vaya
  // contestando cotizaciones"): grupo en real, que no sea proveedor, en horario y con el precio leido de la hoja. Lo demas, vista previa.
  const esPregunta = esConsultaTasa(grupo, fila);
  let seguimientoDe = null;
  if (!esPregunta){
    // Solo responder un mensaje corto con pais ("Para colombia amigo") si pidio tasa sin pais en los ultimos 15 min
    seguimientoDe = recientesDelCliente(15).slice().reverse().find(r => esConsultaTasa(grupo, r) && !detectarDestinoTasa(r.texto)) || null;
  }
  if (esPregunta || seguimientoDe){
    const normD = quitar(fila.texto);
    // todos los paises que nombra ("tasa para Colombia y Perú"); Ecuador es de donde sale, solo cuenta si es el unico
    let destinosT = DESTINOS_TASA.filter(([, rx]) => rx.test(normD)).map(x => x[0]);
    if (destinosT.length > 1) destinosT = destinosT.filter(x => x !== 'Ecuador');
    const montoT = destinosT.length === 1 ? (montoDeConsulta(fila.texto) || (seguimientoDe && montoDeConsulta(seguimientoDe.texto)) || null) : null;
    const resps = destinosT.slice(0, 3).map(x => Object.assign({ destino: x }, (MONEDAS_HOY[x] || {}).e === 'cerrado' ? { ok: true, cerrado: true, texto: textoCerrado(x, MONEDAS_HOY[x]) } : textoTasaMayor(x, montoT)));
    const ok = resps.every(x => x.ok);
    const resp = resps.length ? resps.map(x => x.texto).join('\n\n') : '¿Para qué país necesitas la tasa?';
    // (28/12) "Envío a Colombia" justo despues de mandar su pedido: habla de ese pedido, no se le manda la tasa
    const yaPidio = pideEnvioA(fila.texto) && recientesDelCliente(10).some(r => r.tipo === 'beneficiario');
    const contestar = ok && !yaPidio && destinosT.length <= 3 && !destinosT.includes('Ecuador') && !destinosT.includes('Europa') && (!!seguimientoDe || tasaParaContestar(fila));
    if (contestar && MODO === 'real' && grupo.publicar === true && grupo.proveedor !== true && abierto){
      real = true;
      const textoU = resps.length === 1 && !resps[0].cerrado ? resp + '\n\n' + cierreTasa(resps[0].destino, resps[0].conMonto) : resp;
      envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: textoU, citar: fila.mensaje_id, estado_fila: 'tasa_dada', vista: '➡️ al cliente (tasa): "' + textoU + '"' });
      estadoFila = 'tasa_dada';
    } else {
      const vista = '💬 Consulta de tasa' + (seguimientoDe ? ' (respondió país)' : '') + ': "' + String(fila.texto || '').trim().slice(0, 100) + '"\n➡️ al cliente:\n' + resp;
      envios.push({ etapa: 'tasa', soloEnsayo: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: vista, vista });
    }
  }
}
else if (grupo.tipo === 'cliente'){
  // ---------- un retiro del cliente ----------
  real = (MODO === 'real') && grupo.publicar === true;
  if (confirmado) filaPendiente = pendiente.id;
  // Una charla NO es un pedido ("¿que tanto demora en retirar los rst de guayaquil?", "el Pichincha esta fallando la
  // opcion de RST"): sin ningun dato (ni monto, ni telefono, ni cedula, ni codigo) no se le pide nada a nadie; y
  // una pregunta con datos incompletos tampoco.
  const preguntando = /[?¿]/.test(String(fila.texto || ''));
  const hayDatos = r => (r.monto_usd !== null && r.monto_usd !== undefined) || (r.tipo !== 'rct' && !!(r.datos && (r.datos.telefono || r.datos.cedula || r.datos.clave || (r.datos.codigos || []).length)));
  // Si el cliente confirmo el banco, los retiros son los del mensaje que se le pregunto (solo los del banco dudoso: los demas ya se trataron).
  const fuente = confirmado ? pendiente.registros.filter(r => r.datos && r.datos.banco_dudoso) : (Array.isArray(datos.registros) ? datos.registros : []);
  const regs = fuente.filter(r => r.tipo === 'rst' || r.tipo === 'rct')
    .filter(r => confirmado || (r.tipo === 'rct' ? !preguntando || faltan(r).length === 0 : hayDatos(r) && (!preguntando || faltan(r).length === 0)));
  const incompletos = [], sinGrupo = [], publicados = [], jepMontos = [], repetidos = [], dudosos = [], sinBanco = [], correcciones = [];
  const enCajero = !!(jepEstado && jepEstado.estado === 'en_cajero');          // el cobrador ya avisó que está en el cajero
  const jepEsperando = !!(jepEstado && jepEstado.estado === 'esperando');       // ya se le pidió al cobrador, todavía no avisa
  let jepPide = false;
  // ---------- SOLIDARIO: el cliente manda la clave TEMPORAL que el cobrador le pidio (protocolo, seccion 9) ----------
  // "B. Solidario te informa tu clave temporal para retiro de efectivo es 919180..." parece un RST (dice banco y clave), pero si el cobrador
  // la pidio hace poco y el mensaje trae UN solo numero de 6 digitos y ningun RST completo, es la clave temporal: se le entrega al grupo.
  const claveTmp = (solEstado && solEstado.estado === 'pide_temporal') ? codigoTemporalDe(fila.texto) : '';
  const esTemporal = !!claveTmp && !regs.some(r => r.tipo === 'rst' && faltan(r).length === 0 && revisar(r).length === 0);
  if (esTemporal){
    const jidSol = solEstado.grupo_jid;
    if (real && Object.keys(destinos).every(k => destinos[k] !== jidSol)){
      const aviso = '⚠️ ' + nombre + ': su clave temporal de Solidario NO se entregó (el grupo no está en la tabla). Pásala a mano: está en su mensaje en ' + (grupo.nombre || 'su grupo') + '.';
      envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
      estadoFila = 'sin_grupo';
    } else {
      // Primero a la mano del cobrador (que esta frente al cajero con la clave corriendo), despues el "Ok, recibido" al cliente.
      envios.push({ etapa: 'banco', tipo: 'texto', jid: jidSol, texto: String(fila.texto).trim(), citar: solEstado.id_pub,
                    vista: '➡️ iría a SOLIDARIO (citando el RST): "' + String(fila.texto).trim().replace(claveTmp, ocultar(claveTmp)) + '"',
                    redisSet: [{ clave: 'solPend:' + grupo.grupo_jid, valor: JSON.stringify({ estado: 'usado' }), ttl: 60 }] });
      envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_TEMP_RECIBIDO, citar: fila.mensaje_id, vista: '➡️ al cliente (citando su mensaje): "' + TEXTO_TEMP_RECIBIDO + '"' });
      estadoFila = 'temporal_enviado'; grupoDestinoFila = 'SOLIDARIO';
    }
  }
  for (const reg of (esTemporal ? [] : regs)){
    const k = claveBanco(reg);
    if (reg.datos && reg.datos.sin_banco){ sinBanco.push(reg); continue; }       // parece un RST pero no dice de que banco
    // JEP: el codigo dura 15 minutos. Hasta que el cobrador avise que ya esta en el cajero NO se publica nada: se le pide al
    // cobrador que vaya y al cliente que espere (protocolo, seccion 10). Con ese permiso, se publica enseguida.
    if (k === 'jep' && reg.tipo === 'rst' && !enCajero){ jepPide = true; if (reg.monto_usd !== null && reg.monto_usd !== undefined) jepMontos.push(reg.monto_usd); continue; }
    const f = faltan(reg), rv = revisar(reg);                                // lo que falta y lo que viene con el largo equivocado
    if (f.length || rv.length){ incompletos.push({ reg, f, rv }); continue; }
    // Completo, pero con el banco mal escrito ("produbaco"): antes de publicarlo se le pregunta al cliente (mas abajo).
    if (!confirmado && reg.datos && reg.datos.banco_dudoso){ dudosos.push(reg); continue; }
    const rep = repetidoDe(reg);
    // (Kelvin, 16/12, Mario E: Pichincha 300$ "monto malo" y a los 2 min el mismo codigo con 500$) mismo codigo con OTRO monto
    // es una CORRECCION: se publica el nuevo y al viejo se le avisa "NO COBRAR" (mas abajo, "RST CORREGIDO")
    const corrige = !!rep && rep.monto !== null && rep.monto !== undefined && reg.monto_usd !== null && reg.monto_usd !== undefined && Number(rep.monto) !== Number(reg.monto_usd);
    if (corrige) correcciones.push({ reg, viejo: rep });
    if (rep && !corrige){ const ahoraMsg = Date.parse(fila.fecha_mensaje) || Date.now(); repetidos.push({ reg, min: rep.ts ? Math.max(1, Math.round((ahoraMsg - rep.ts) / 60000)) : 0 }); continue; }
    const dueno = GRUPO_DEL_BANCO[k];
    const conPermisoJep = (k === 'jep' && reg.tipo === 'rst' && enCajero);     // el cobrador ya esta ahi: va directo a JEP, sea la hora que sea
    const enBanco = abiertoAbonos || conPermisoJep;                             // en el grupo del banco (y no en COBRAR MAÑANA), hasta la hora de cierre
    const destinoClave = enBanco ? dueno : GRUPO_COBRAR_MANANA;
    const jid = destinoClave ? destinos[destinoClave] : null;
    if (!dueno || (real && !jid)){ sinGrupo.push({ reg, donde: !dueno ? 'ese banco no tiene grupo' : ('no encuentro el grupo ' + NOMBRE_GRUPO(destinoClave)) }); continue; }
    const hoy = !enBanco && DURA_24H.indexOf(k) === -1;                    // se vence el mismo dia
    const texto = bloque(nombre, reg, false) + (hoy ? '\n' + AVISO_COBRAR_HOY : '');
    const vistaTexto = bloque(nombre, reg, true) + (hoy ? '\n' + AVISO_COBRAR_HOY : '');
    publicados.push({ k, destinoClave, estado: enBanco ? 'publicado' : (hoy ? 'cobrar_hoy' : 'en_cobrar_manana'), reg });
    envios.push({ etapa: 'banco', tipo: 'texto', jid, texto,
                  vista: '➡️ iría a ' + NOMBRE_GRUPO(destinoClave) + (enBanco ? '' : ' (fuera de horario)') + (jid ? '' : ' (grupo todavía no cargado en la tabla)') + ':\n' + vistaTexto,
                  mapa: { cliente_jid: grupo.grupo_jid, cliente_nombre: nombre, id_msg_cliente: msgRef,
                          autor_jid: String((((ent.data || {}).key || {}).participant) || ''),
                          publicar: grupo.publicar === true,
                          banco: reg.banco, tipo: reg.tipo, fila_id: filaRef, destino: NOMBRE_GRUPO(destinoClave) },
                  // Alerta de vencimiento y caja: RST se vigila para alerta y corte; RCT (sinAlerta) entra solo para caja/corte sin disparar alerta (30/11).
                  vigila: (enBanco && (reg.tipo === 'rst' || (reg.tipo === 'rct' && reg.monto_usd !== null && reg.monto_usd !== undefined))) ? { banco: k, recibido: fila.fecha_mensaje || new Date().toISOString(), resumen: nombre + ' · ' + String(reg.banco || '').toUpperCase() + (reg.tipo === 'rct' ? ' RCT' : '') + ' ' + fmtMonto(reg.monto_usd) + '$', sinAlerta: reg.tipo === 'rct' } : undefined,
                  redisSet: conPermisoJep ? [{ clave: 'jepPend:' + grupo.grupo_jid, valor: JSON.stringify({ estado: 'usado' }), ttl: 60 }] : undefined });
  }
  if (publicados.length){
    envios.unshift({ etapa: 'cliente', tipo: 'sticker', jid: grupo.grupo_jid, sticker: STICKER_RST, vista: '➡️ al cliente: sticker "RST Recibido"' });
    // El estado de la fila es el mas "pendiente" de sus retiros: si trae uno de 24 h esperando en COBRAR MAÑANA, la fila
    // queda en_cobrar_manana para que el workflow de la mañana lo pase al abrir (aunque otro sea de "cobrar hoy").
    const PESO = { en_cobrar_manana: 3, cobrar_hoy: 2, publicado: 1 };
    estadoFila = publicados.map(p => p.estado).sort((a, b) => PESO[b] - PESO[a])[0];
    grupoDestinoFila = [...new Set(publicados.map(p => NOMBRE_GRUPO(p.destinoClave)))].join(', ');
  }
  // (21/12) cuantos retiros trae ese mensaje: si el banco pide corregirlo, su abono solo se saca del saldo cuando es UNO (la anulacion
  // es por mensaje: con dos retiros sacaria tambien el bueno)
  for (const e of envios) if (e.mapa) e.mapa.n_retiros = publicados.length;
  // ---------- el RST/RCT que se publica es un PAGO del cliente: cuenta apenas llega (Kelvin, 27/11) ----------
  for (const p of publicados) anotar('pago', 'rst', p.reg.monto_usd, (p.reg.tipo === 'rct' ? 'RCT ' : 'RST ') + (p.reg.banco || ''), msgRef);
  // ---------- LA FOTO LLEGO ANTES QUE EL RETIRO ESCRITO (Kelvin, 21/12) ----------
  // Si la IA la tomo por un pago (ya sumo y ya fue a Captures), al llegar el retiro escrito del mismo banco y monto se saca ese abono:
  // queda solo el del retiro.
  const quitarDelSaldo = m => {
    anulaciones.push({ grupo_jid: grupo.grupo_jid, mensaje_id: String(m.mensaje_id) });
    SALDO = Object.assign({}, SALDO, { corrido: SALDO.corrido - (Number(m.monto_usd) || 0), hoy: SALDO.hoy.filter(x => x !== m) });
  };
  const fotosAntes = publicados.length ? recientesDelCliente(120).filter(r => r.tipo === 'captura') : [];
  for (const p of publicados){
    const foto = fotosAntes.find(f => SALDO.hoy.some(m => m && m.tipo === 'pago' && /^foto de pago/.test(String(m.detalle || '')) && String(m.mensaje_id) === String(f.mensaje_id)
      && mismoRetiro(p.reg, m.detalle, m.monto_usd)));
    if (!foto) continue;
    quitarDelSaldo(SALDO.hoy.find(m => m.tipo === 'pago' && String(m.mensaje_id) === String(foto.mensaje_id)));
    const aviso = '📷 ' + nombre + ': la foto de las ' + horaEcu(foto.fecha_mensaje) + ' era de este retiro (' + p.reg.banco + ' ' + fmtMonto(p.reg.monto_usd) + '$). Saqué ese abono del saldo y dejé solo el retiro. '
      + 'Ignoren esa foto en Captures. Si era OTRO pago, avisen: hay que volver a sumarlo.';
    envios.push({ etapa: 'aviso', siempre: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso, fila_id: foto.id, estado_fila: 'foto_retiro' });
  }
  // ---------- RST CORREGIDO (Kelvin, 16/12): se publico el nuevo; el viejo ya no se cobra ----------
  // Si el viejo lo habia publicado el bot: "NO COBRAR" en ese banco (sin poder citarlo: dice cual es), sale del saldo y su fila
  // pasa a 'anulado'. Si el cliente lo habia BORRADO y el bot le pregunto "¿Lo anulamos?", la correccion es la respuesta.
  let borrPendC = null;
  try { const b = $('Redis Leer Borrado').first().json.borrado; borrPendC = typeof b === 'string' ? JSON.parse(b) : (b || null); } catch(e){ borrPendC = null; }
  for (const c of correcciones){
    if (!publicados.some(p => p.reg === c.reg)) continue;
    const v = c.viejo.fila || {};
    const nuevoM = fmtMonto(c.reg.monto_usd) + '$', viejoM = fmtMonto(c.viejo.monto) + '$';
    const yaEnBanco = ['publicado', 'cobrar_hoy', 'en_cobrar_manana'].includes(String(v.estado || '')) || !!v.grupo_destino;
    let aviso = '✏️ ' + nombre + ' mandó CORREGIDO un ' + (c.reg.tipo === 'rct' ? 'retiro con tarjeta' : 'RST') + ' de ' + (c.reg.banco || '') + ': '
              + viejoM + ' → ' + nuevoM + ' (mismo código). Publiqué el de ' + nuevoM;
    if (yaEnBanco && real){
      const ps = String(v.grupo_destino || '').split(',').map(x => x.trim()).filter(Boolean)
        .map(nom => ({ grupo_jid: destinos[quitar(nom)] || '', mensaje_id: '', destino: nom })).filter(x => x.grupo_jid);
      if (ps.length){
        const antes = envios.length;
        avisarNoCobrar(v, ps, NO_COBRAR_CORREGIDO);
        for (const e of envios.slice(antes)) Object.assign(e, { fila_id: v.id, estado_fila: 'anulado', grupo_destino: String(v.grupo_destino || '') });
        aviso += ' y en ' + ps.map(x => x.destino).join(', ') + ' avisé que NO cobren el de ' + viejoM;
      } else aviso += '. ⚠️ El de ' + viejoM + ' ya estaba publicado y no sé en qué grupo: avisen que NO se cobre';
      const movs = movsDe(v.mensaje_id);
      anulaciones.push({ grupo_jid: grupo.grupo_jid, mensaje_id: String(v.mensaje_id) });
      if (movs.length) aviso += '; el viejo sale del saldo (' + descMovs(movs) + ')';
    } else if (yaEnBanco) aviso += ' (en real avisaría NO COBRAR el de ' + viejoM + ')';
    aviso += '.';
    const pregunto = !!borrPendC && borrPendC.estado !== 'usado' && String(borrPendC.mensaje_id || '') === String(v.mensaje_id || '');
    if (pregunto){
      const t = TEXTO_CLIENTE_CORREGIDO.replace('{viejo}', viejoM).replace('{nuevo}', nuevoM);
      envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: t, citar: fila.mensaje_id, vista: '➡️ al cliente (había borrado el de ' + viejoM + '): "' + t + '"',
                    redisSet: [{ clave: 'borrPend:' + grupo.grupo_jid, valor: JSON.stringify({ estado: 'usado' }), ttl: 60 }] });
      aviso += ' Lo había borrado: su corrección vale como el "sí, anúlalo".';
    }
    envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
  }
  // ---------- EL RETIRO CORREGIDO, CON OTRO CODIGO (Kelvin, 21/12) ----------
  // Mismo banco y monto que uno suyo de las ultimas 2 horas, y ADEMAS: el banco pidio corregir aquel ("verificar"), o el cliente mando
  // despues la foto y el bot le pregunto "¿Ese es el retiro corregido?" (y no dijo que no). Sin una de esas dos señales son dos retiros
  // distintos y no se toca nada. El viejo queda anulado (se le cita al cliente) y el que llego es uno nuevo.
  for (const p of publicados){
    if (correcciones.some(c => c.reg === p.reg)) continue;
    const suyos = recientesDelCliente(120).filter(r => String(r.mensaje_id) !== String(msgRef) && retirosDeFila(r).some(x => mismoRetiro(x, p.reg.banco, p.reg.monto_usd)));
    const devueltos = suyos.filter(r => r.estado === 'verificar');
    const vivos = suyos.filter(r => ['publicado', 'cobrar_hoy', 'en_cobrar_manana'].includes(String(r.estado || '')));
    const foto = recientesDelCliente(120).filter(r => r.tipo === 'captura' && (r.estado === 'foto_corregida' || r.estado === 'foto_si')).sort(masNueva)[0] || null;
    const antesDeLaFoto = foto ? vivos.filter(r => (Date.parse(r.fecha_mensaje) || 0) <= (Date.parse(foto.fecha_mensaje) || 0)) : [];
    const candidatos = devueltos.length ? devueltos : antesDeLaFoto;
    if (!candidatos.length) continue;
    const v = candidatos.slice().sort(masNueva)[0], cual = p.reg.banco + ' ' + fmtMonto(p.reg.monto_usd) + '$';
    const usada = (foto && !devueltos.length) ? { fila_id: foto.id, estado_fila: 'foto_usada' } : {};
    const avisar = t => envios.push(Object.assign({ etapa: 'aviso', siempre: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: t, vista: t }, usada));
    const vigV = VIG_PUB.filter(x => (Date.parse(x.recibido_en) || 0) === (Date.parse(v.fecha_mensaje) || -1) && String(x.resumen || '').indexOf(nombre + ' ') === 0);
    if (!devueltos.length && (candidatos.length > 1 || retirosDeFila(v).length > 1 || vigV.some(x => x.cobro === 'cobrado'))){
      // no se adivina: hay varios iguales, el mensaje viejo traia otros retiros, o el viejo ya lo cobraron
      const porQue = vigV.some(x => x.cobro === 'cobrado') ? 'el anterior (' + horaEcu(v.fecha_mensaje) + ') YA LO COBRARON' : 'no sé cuál es el anterior';
      avisar('⚠️ ' + nombre + ' mandó otro ' + cual + ' que parece una corrección, pero ' + porQue + '. Publiqué el nuevo y no anulé nada: quedan los dos en su saldo. Revísenlo.');
      continue;
    }
    if (!devueltos.length && real){
      const nomG = jid => String(Object.keys(destinos).find(k => destinos[k] === jid) || 'el banco').toUpperCase();
      const ps = vigV.length ? vigV.map(x => ({ grupo_jid: x.grupo_jid, mensaje_id: String(x.mensaje_id), destino: nomG(x.grupo_jid) }))
        : String(v.grupo_destino || '').split(',').map(x => x.trim()).filter(Boolean).map(nom => ({ grupo_jid: destinos[quitar(nom)] || '', mensaje_id: '', destino: nom })).filter(x => x.grupo_jid);
      const antes = envios.length;
      avisarNoCobrar(v, ps, NO_COBRAR_REENVIO);
      for (const e of envios.slice(antes)) Object.assign(e, { fila_id: v.id, estado_fila: 'anulado', grupo_destino: String(v.grupo_destino || '') });
    }
    if (retirosDeFila(v).length === 1) for (const m of movsDe(v.mensaje_id)) if (m.tipo === 'pago') quitarDelSaldo(m);
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_VIEJO_ANULADO, citar: v.mensaje_id, fila_id: v.id, estado_fila: 'anulado', grupo_destino: String(v.grupo_destino || ''),
                  vista: '➡️ al cliente (citando el de las ' + horaEcu(v.fecha_mensaje) + '): "' + TEXTO_VIEJO_ANULADO + '"' });
    if (!devueltos.length) avisar('✏️ ' + nombre + ' mandó CORREGIDO su ' + cual + ' de las ' + horaEcu(v.fecha_mensaje) + ' (otro código). Anulé el viejo, avisé que NO lo cobren y publiqué el nuevo. Si eran DOS retiros, avisen.');
  }
  // ---------- la FOTO del cliente, leida con IA ("Leer Pago"): si es el comprobante de su pago en dolares, es un PAGO por cuenta ----------
  var fotoNota = '';
  // La MISMA foto mandada otra vez (misma huella en las ultimas 2 horas del grupo): no se suma doble ni se pasa dos veces a Captures (08/12).
  const fotoRepetida = (fila.tipo === 'captura' && datos.foto_sha) ? (() => { try { return $('Retiros Recientes').all().map(i => i.json)
    .find(r => r && r.id && r.mensaje_id !== fila.mensaje_id && r.tipo === 'captura' && r.datos && r.datos.foto_sha === datos.foto_sha) || null; } catch(e){ return null; } })() : null;
  // LA FOTO DE UN RETIRO QUE YA MANDO ESCRITO NO ES UN ABONO (Kelvin, 21/12): mismo banco y mismo monto que un RST/RCT suyo de las
  // ultimas 2 horas. Ese retiro ya sumo al saldo: no se suma otra vez, no va a Captures y no se le pide escrito de nuevo.
  const fotoRetiro = (() => {
    if (fila.tipo !== 'captura' || regs.length || !FOTO || fotoRepetida || (FOTO.tipo !== 'comprobante' && FOTO.tipo !== 'rst')) return null;
    const b = bancoEc(FOTO.banco), monto = typeof FOTO.monto === 'number' ? FOTO.monto : parseFloat(String(FOTO.monto || '').replace(/[^0-9.,]/g, '').replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.'));
    if (!b || !(monto > 0)) return null;
    // (si el retiro escrito quedo incompleto, la foto de un RST se sigue contestando: hacen falta los datos escritos)
    const noVale = FOTO.tipo === 'rst' ? ['anulado', 'falta_datos', 'pide_texto'] : ['anulado'];
    return recientesDelCliente(120).find(r => noVale.indexOf(r.estado) === -1 && ((r.datos || {}).registros || [])
      .some(x => (x.tipo === 'rst' || x.tipo === 'rct') && bancoEc(x.banco) === b && Math.abs(Number(x.monto_usd) - monto) < 0.01)) || null;
  })();
  if (fotoRetiro){
    // (Kelvin, 21/12) se le pregunta, citando la foto: si dice que si, se le pide escrito; el escrito nuevo anula el viejo.
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_FOTO_CORREGIDO, citar: fila.mensaje_id, vista: '➡️ al cliente (citando su foto): "' + TEXTO_FOTO_CORREGIDO + '"' });
    estadoFila = 'foto_corregida';
    // Si la IA la leyo como un pago, se avisa: podria ser OTRO pago del mismo banco y monto, y el equipo tiene que poder verlo.
    if (FOTO.tipo === 'comprobante'){
      const aviso = '📷 ' + nombre + ' (' + horaEcu(fila.fecha_mensaje) + '): la foto es del mismo banco y monto (' + FOTO.banco + ' ' + FOTO.monto + '$) que su retiro de las ' + horaEcu(fotoRetiro.fecha_mensaje)
        + '. La tomé como la foto del retiro: no sumé otro abono ni la pasé a Captures. Si es OTRO pago, pásala tú.';
      envios.push({ etapa: 'aviso', siempre: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
    }
  } else if (fila.tipo === 'captura' && !regs.length && FOTO && fotoRepetida){
    fotoNota = '📷 Esta foto ya la había mandado a las ' + horaEcu(fotoRepetida.fecha_mensaje) + ': no se suma otra vez ni se pasa de nuevo a Captures.';
  } else if (fila.tipo === 'captura' && !regs.length && FOTO){
    const numero = x => { if (typeof x === 'number') return x; const s = String(x || '').replace(/[^0-9.,]/g, '').replace(/[.,]+$/, ''); const u = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
      const v = u === -1 ? parseFloat(s) : (s.length - u - 1 === 3 ? parseFloat(s.replace(/[.,]/g, '')) : parseFloat(s.slice(0, u).replace(/[.,]/g, '') + '.' + s.slice(u + 1))); return isNaN(v) ? 0 : v; };
    const visible = x => x && !/no visible/i.test(String(x));
    if (FOTO.tipo === 'comprobante'){
      const mon = monedaDeFoto(FOTO);
      let monto = numero(FOTO.monto);
      // (en Chile y Colombia no se mandan menos de 1.000 pesos: "42.300" que la IA devolvio como 42.3 son 42.300)
      if ((mon === 'CLP' || mon === 'COP') && monto > 0 && monto < 1000) monto = Math.round(monto * 1000);
      // ---------- la foto del pago se PASA a "Captures USDT" con el nombre del cliente, y al cliente: "Verificando su depósito" (Kelvin, 08/12) ----------
      // Lo mismo que hacian a mano la operadora o Kelvin (la foto reenviada + el nombre del cliente). Tambien sin monto legible: ahi lo verifican.
      {
        const NOMBRE = nombre.toUpperCase();
        const det = (monto > 0 ? fmt2(monto) + (mon === 'USD' ? '$' : ' ' + mon) : 'sin monto legible') + (visible(FOTO.banco) ? ' · ' + FOTO.banco : '');
        if (!CAPTURES){
          const aviso = '⚠️ ' + nombre + ' mandó la foto de un pago (' + det + '), pero no encontré el grupo Captures USDT en la tabla: pásala tú.';
          envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
        } else if (!FOTO_B64){
          const aviso = '⚠️ No pude bajar la foto del pago de ' + nombre + ' (' + det + ') para pasarla a Captures USDT: pásala tú.';
          envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
        } else {
          // De noche nadie lo esta verificando: en vez del sticker se le dice que llego y cuando se revisa (Kelvin, 24/12: "lo deja en blanco").
          if (abierto) envios.push({ etapa: 'cliente', tipo: 'sticker', jid: grupo.grupo_jid, sticker: STICKER_VERIFICANDO, vista: '➡️ al cliente: sticker "Verificando su depósito"' });
          else {
            const textoNoche = 'Comprobante recibido ✅ Ya estamos fuera de horario, así que verificaremos su depósito ' + horarioDe(Date.now()).cuandoAbre + ' 🙏';
            envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: textoNoche, citar: fila.mensaje_id, vista: '➡️ al cliente: "' + textoNoche + '"' });
          }
          envios.push({ etapa: 'captures', tipo: 'imagen', jid: CAPTURES.jid, base64: FOTO_B64.data, mimetype: FOTO_B64.mimetype, caption: NOMBRE,
                        texto: NOMBRE + '\n(No pude pasar la foto del pago: búsquenla en el grupo del cliente)',
                        vista: '➡️ en Captures USDT: esta foto del pago (' + det + ') con el nombre "' + NOMBRE + '"', captures: { nombre: NOMBRE, monto, moneda: mon }, capturaPub: capturaDelCliente(NOMBRE, det) });
          if (!estadoFila) estadoFila = 'a_captures';
        }
      }
      if (monto > 0 && (mon === 'USD' || mon === 'USDT')) anotar('pago', 'cuenta', monto, 'foto de pago' + (visible(FOTO.banco) ? ': ' + FOTO.banco : '') + (visible(FOTO.referencia) ? ' ref ' + FOTO.referencia : ''));
      else if (monto > 0 && PAIS_DE_MONEDA[mon]){
        // pago en OTRA moneda (160.000 COP): se pasa a DOLARES con la tasa a la que Kelvin RECIBE esa moneda hoy (la de recibo MAYOR
        // de la hoja: la misma del bot, la app y los estados del mayor) y eso es el ABONO del cliente (Kelvin, 08/12). Tambien se
        // recuerda hoy para reconocer el RECIBO a Ecuador (28/11): ese pedido se anota por los mismos dolares.
        pagosOtra = pagosOtra.concat([{ ts: Date.now(), monto, moneda: mon }]);
        redisSiempre.push({ clave: 'sinBanco:' + grupo.grupo_jid, valor: estadoSinBanco(), ttl: 7 * 24 * 3600 });
        const cv = aDolaresRecibo(monto, mon);
        if (cv){
          anotar('pago', 'cuenta', cv.usd, 'foto de pago: ' + monto.toLocaleString('es-ES') + ' ' + mon + ' a ' + fmtTasa(cv.tasa) + (visible(FOTO.banco) ? ', ' + FOTO.banco : '') + (visible(FOTO.referencia) ? ' ref ' + FOTO.referencia : ''));
          fotoNota = '💱 Pago en ' + mon + ': ' + monto.toLocaleString('es-ES') + ' ' + mon + ' ÷ ' + fmtTasa(cv.tasa) + ' (tasa de recibo mayor de hoy) = ' + fmt2(cv.usd) + '$ de abono.';
        } else fotoNota = '⚠️ Pago en ' + mon + ': ' + monto.toLocaleString('es-ES') + ' ' + mon + ', pero no pude leer la tasa de recibo de ' + PAIS_DE_MONEDA[mon] + ' en la hoja: NO se anotó el abono, revísalo.';
      }
      else fotoNota = '⚠️ La foto parece un pago, pero no pude leer el monto en dólares' + (visible(FOTO.monto) ? ' (leí ' + FOTO.monto + (mon ? ' ' + mon : '') + ')' : '') + ': revísala.';
    } else if (FOTO.tipo === 'cuenta') fotoNota = '📷 La foto parece los datos de una CUENTA (un pedido en foto): todavía no los leo.';
    else if (FOTO.tipo === 'cedula'){
      // la CEDULA de quien recibe un pedido en EFECTIVO (MONEY Venezuela, 28/11): el texto llego antes, la foto despues
      const ped = recientesDelCliente(10).filter(esEfectivoFila).sort((a, b) => (Date.parse(b.fecha_mensaje) || 0) - (Date.parse(a.fecha_mensaje) || 0))[0];
      fotoNota = ped ? '🪪 Llegó la foto de la cédula del pedido en efectivo (MONEY) de las ' + horaEcu(ped.fecha_mensaje) + '.' : '🪪 La foto es una cédula (¿de un pedido en efectivo?).';
    }
  }
  // ---------- PAGO QUE EL BOT NO ENTENDIO -> aviso claro en el grupo de avisos (Kelvin, 15/12: "si algun pago no entiendes avisame") ----------
  // Sale aparte (no metido en la vista del saldo) y TAMBIEN en modo real. Solo fotos de un cliente (o su operador) en su grupo, sin un RST:
  //   1) la IA no pudo leer la foto;  2) parece un pago pero sin monto legible o sin la tasa de esa moneda;
  //   3) la IA dice "otra cosa", pero ese cliente tiene pedidos de hoy esperando su pago: casi seguro es su pago (caso Leandro 14/12).
  //      (sin pedidos esperando no se avisa: una foto cualquiera, como una publicidad, llenaria el grupo)
  if (fila.tipo === 'captura' && !regs.length && grupo.tipo === 'cliente' && !PROVEEDOR && FOTO_INTENTO && !fotoRepetida
      && (fila.autor_rol === 'cliente' || fila.autor_rol === 'operador_extra')){
    const hora = horaEcu(fila.fecha_mensaje);
    const esperan = (() => { try { const c = cubiertos(SALDO.hoy); return SALDO.hoy.filter(m => m.tipo === 'pedido' && c.get(m) === false); } catch(e){ return []; } })();
    let porQue = '';
    if (!FOTO || !FOTO.tipo) porQue = 'no pude leer la foto';
    else if (FOTO.tipo === 'comprobante' && /^⚠️/.test(fotoNota)) porQue = fotoNota.replace(/^⚠️\s*/, '').replace(/:?\s*rev[ií]s[ae]l[ao]\.?$/i, '');
    else if (FOTO.tipo === 'otra' && esperan.length) porQue = 'la IA dice que no es un pago, pero tiene ' + esperan.length + ' pedido(s) de hoy esperando su pago (' + fmt2(esperan.reduce((a, m) => a + (Number(m.monto_usd) || 0), 0)) + '$)';
    if (porQue){
      const aviso = '⚠️ PAGO SIN ENTENDER — ' + nombre + ' (' + hora + '): ' + porQue + '. Revisa la foto en su grupo y pásala tú a Captures si es un pago.';
      envios.push({ etapa: 'aviso', siempre: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
    }
  }
  // ---------- ABONO EN EFECTIVO entregado a alguien del equipo (Kelvin, 10/12) ----------
  // "Ya te dejé con Ana 300$": sticker "Abono recibido, gracias" al cliente, el abono pasa a Captures USDT con el nombre del
  // cliente (como la foto de un pago) y suma al saldo. Un proveedor no lleva saldo ni Captures.
  const abonoEf = (!regs.length && fila.tipo !== 'captura' && !PROVEEDOR && datos.abono_efectivo && datos.abono_efectivo.monto_usd > 0) ? datos.abono_efectivo : null;
  if (abonoEf){
    const NOMBRE = nombre.toUpperCase();
    const det = fmt2(abonoEf.monto_usd) + '$ en efectivo, entregado a ' + abonoEf.quien;
    envios.push({ etapa: 'cliente', tipo: 'sticker', jid: grupo.grupo_jid, sticker: STICKER_ABONO, vista: '➡️ al cliente: sticker "Abono recibido, gracias"' });
    if (CAPTURES){
      const t = NOMBRE + '\n💵 Efectivo: ' + fmt2(abonoEf.monto_usd) + '$ (entregado a ' + abonoEf.quien + ')';
      envios.push({ etapa: 'captures', tipo: 'texto', jid: CAPTURES.jid, texto: t, vista: '➡️ en Captures USDT:\n' + t, capturaPub: capturaDelCliente(NOMBRE, det) });
    } else {
      const aviso = '⚠️ ' + nombre + ' abonó ' + det + ', pero no encontré el grupo Captures USDT en la tabla: anótalo tú.';
      envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
    }
    anotar('pago', null, abonoEf.monto_usd, 'efectivo entregado a ' + abonoEf.quien);
    if (!estadoFila) estadoFila = 'a_captures';
  }
  // ---------- NO PUSO EL NOMBRE DEL BANCO (27/11) ----------
  // Cada RST sin el nombre del banco (el de "¿es de Guayaquil?" y el de "¿de qué banco es?") se anota (7 dias). Cuando el
  // cliente contesta "sí" a "¿Su retiro es de Guayaquil?" y se publica, se le deja el recordatorio: "Por favor, siempre colócale
  // el nombre del banco."; desde la 3ra vez en 7 dias: "Es obligatorio que le coloques el nombre del banco."
  if (!confirmado && regs.some(r => r.datos && (r.datos.banco_deducido || r.datos.sin_banco))){
    vecesSinBanco = vecesSinBanco.concat([Date.now()]);
    redisSiempre.push({ clave: 'sinBanco:' + grupo.grupo_jid, valor: estadoSinBanco(), ttl: 7 * 24 * 3600 });
  }
  if (confirmado && publicados.length && pendiente.registros.some(r => r.datos && r.datos.banco_deducido)){
    const firme = vecesSinBanco.length >= VECES_OBLIGATORIO;
    const recordar = firme ? TEXTO_BANCO_OBLIGATORIO : TEXTO_PONER_BANCO;
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: recordar, citar: msgRef,
                  vista: '➡️ al cliente (citando su retiro' + (firme ? '; ya van ' + vecesSinBanco.length + ' veces en 7 días sin el banco' : '') + '): "' + recordar + '"' });
  }
  // ---------- JEP: "te avisamos cuando el cobrador esté en el cajero" (el código dura 15 minutos) ----------
  // Un pedido de JEP sin datos ("quiero retirar por JEP") tambien cuenta: no hay RST registrado, pero hay que avisar al cobrador.
  if (!jepPide && !enCajero && !esTemporal && quiereJep(fila.texto) && !regs.some(r => claveBanco(r) === 'jep')) jepPide = true;
  if (jepPide){
    const llaveJep = 'jepPend:' + grupo.grupo_jid;
    const estadoEspera = JSON.stringify({ estado: 'esperando', id_msg_cliente: fila.mensaje_id, fila_id: filaId, cliente_nombre: nombre });
    const alCliente = (texto, redisSet) => envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto, citar: fila.mensaje_id, redisSet,
                                                         vista: '➡️ al cliente (citando su mensaje): "' + texto + '"' });
    const jidJep = destinos[GRUPO_DEL_BANCO.jep];
    if (jepEsperando){
      alCliente(TEXTO_JEP_REPETIDO);                                       // ya se le pidio al cobrador: no se le pide dos veces
      if (!estadoFila) estadoFila = 'jep_esperando';
    } else if (abierto){
      if (real && !jidJep) sinGrupo.push({ reg: { tipo: 'rst', banco: 'JEP' }, donde: 'no encuentro el grupo ' + NOMBRE_GRUPO(GRUPO_DEL_BANCO.jep) });
      else {
        const pedido = jepSolicitud(nombre, jepMontos);
        envios.push({ etapa: 'banco', tipo: 'texto', jid: jidJep, texto: pedido, vista: '➡️ iría a ' + NOMBRE_GRUPO(GRUPO_DEL_BANCO.jep) + (jidJep ? '' : ' (grupo todavía no cargado en la tabla)') + ':\n' + pedido,
                      mapa: { cliente_jid: grupo.grupo_jid, cliente_nombre: nombre, id_msg_cliente: fila.mensaje_id, banco: 'JEP', tipo: 'rst', fila_id: filaId, destino: NOMBRE_GRUPO(GRUPO_DEL_BANCO.jep), jep: 'solicitud' },
                      // Si en 30 minutos el cobrador no contesta, "Mayor: alertas de vencimiento" avisa en el grupo de avisos.
                      vigila: { banco: 'jep_pedido', recibido: new Date().toISOString(), resumen: nombre + ' · JEP' + (jepMontos.length ? ' ' + fmtMonto(jepMontos[0]) + '$' : '') },
                      redisSet: [{ clave: llaveJep, valor: estadoEspera, ttl: 6 * 3600 }] });
        alCliente(TEXTO_JEP_CLIENTE);
        if (!estadoFila) estadoFila = 'jep_esperando';
        grupoDestinoFila = [...new Set([grupoDestinoFila, NOMBRE_GRUPO(GRUPO_DEL_BANCO.jep)].filter(Boolean))].join(', ');
      }
    } else {
      // Fuera de horario no hay cobrador: se le dice al cliente cuando, y el pedido al cobrador sale al abrir
      // (workflow "Mayor: pasar RST al abrir" lee las filas en_cobrar_manana).
      alCliente('Te avisamos cuando el cobrador esté en el cajero, ' + horarioDe(Date.now()).cuandoAbre + ', para que realices el RST.', [{ clave: llaveJep, valor: estadoEspera, ttl: 20 * 3600 }]);
      estadoFila = 'en_cobrar_manana';
      grupoDestinoFila = [...new Set([grupoDestinoFila, NOMBRE_GRUPO(GRUPO_DEL_BANCO.jep)].filter(Boolean))].join(', ');
    }
  }
  // ---------- el banco venia mal escrito ("produbaco"): ¿Su retiro es de Produbanco? (26/11) ----------
  // Solo si es lo UNICO del mensaje: la fila queda en 'confirmar_banco' y el "si" / "no" del cliente decide (arriba).
  // Si el mensaje trae ademas otros retiros, se le pide que lo revise y lo mande de nuevo (una fila no puede esperar y estar publicada a la vez).
  if (dudosos.length){
    const solo = !publicados.length && !incompletos.length && !sinGrupo.length && !repetidos.length && !jepPide && !sinBanco.length;
    if (solo){
      const montos = dudosos.filter(r => r.monto_usd !== null && r.monto_usd !== undefined).map(r => fmtMonto(r.monto_usd) + '$');
      const bancos = [...new Set(dudosos.map(r => r.banco))];
      const texto = (dudosos.length === 1 ? '¿Su retiro' : '¿Sus retiros') + (montos.length ? ' de ' + unir(montos) : '') + (dudosos.length === 1 ? ' es' : ' son') + ' de ' + unir(bancos) + '? Responda sí o no, por favor.';
      // Por que se pregunta: el banco mal escrito ("produbaco"), o no dijo el banco pero trae 2 codigos de 4 (Guayaquil, 27/11).
      const escritos = [...new Set(dudosos.filter(r => !r.datos.banco_deducido).map(r => r.datos.banco_dudoso))];
      const porque = [escritos.length ? 'escribió "' + escritos.join('", "') + '"' : '', dudosos.some(r => r.datos.banco_deducido) ? 'no dijo el banco, pero 2 códigos de 4 cifras son de Guayaquil' : ''].filter(Boolean).join('; ');
      envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto, citar: fila.mensaje_id,
                    vista: '➡️ al cliente (' + porque + '; citando su mensaje): "' + texto + '"' });
      estadoFila = 'confirmar_banco';
    } else {
      for (const reg of dudosos){
        if (reg.datos.banco_deducido) sinBanco.push(reg);                     // "¿Ese mensaje es un RST? No reconocí de qué banco es..."
        else incompletos.push({ reg, f: [], rv: ['el nombre del banco ("' + reg.datos.banco_dudoso + '") no se entiende bien'] });
      }
    }
  }
  // ---------- parece un RST pero no dice de que banco ----------
  if (sinBanco.length){
    const posibles = [...new Set(sinBanco.flatMap(r => (r.datos && r.datos.posibles) || []))];
    const texto = posibles.length > 1
      ? '¿Su retiro es de ' + posibles.slice(0, -1).join(', ') + ' o de ' + posibles[posibles.length - 1] + '?\n' + TEXTO_RST_EN_TEXTO
      : TEXTO_SIN_BANCO;
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto, citar: fila.mensaje_id, vista: '➡️ al cliente (citando su mensaje): "' + texto + '"' });
    if (!estadoFila) estadoFila = 'falta_datos';
  }
  if (incompletos.length){
    // Dos clases de problema: lo que FALTA (f) y lo que viene con el largo equivocado (rv, protocolo seccion 9).
    const cab = i => (i.reg.tipo === 'rct' ? 'retiro con tarjeta' : 'RST') + ' de ' + i.reg.banco;
    const linea = i => cab(i) + ': ' + (i.f.length ? (i.rv.length ? 'falta ' : '') + unir(i.f) + (i.rv.length ? '; ' : '') : '') + unir(i.rv);
    const soloLargo = incompletos.every(i => !i.f.length);
    let texto;
    if (incompletos.length === 1){
      const i = incompletos[0];
      texto = !i.rv.length ? 'Faltan estos datos para tu ' + cab(i) + ': ' + unir(i.f) + '. Envíalos de nuevo en un solo texto, por favor.'
            : !i.f.length ? 'Revisa tu ' + cab(i) + ': ' + unir(i.rv) + '. Corrígelo y envíalo de nuevo con todos los datos en un solo texto, por favor.'
            : 'Faltan estos datos para tu ' + cab(i) + ': ' + unir(i.f) + '. Además, ' + unir(i.rv) + '. Envíalos de nuevo en un solo texto, por favor.';
    } else {
      texto = (soloLargo ? 'Revisa los códigos de tus retiros:' : 'Faltan datos para procesar tus retiros:') + '\n' + incompletos.map(i => '• ' + linea(i)).join('\n') + '\nEnvíalos de nuevo en un solo texto, por favor.';
    }
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto, citar: fila.mensaje_id, vista: '➡️ al cliente (citando su mensaje): "' + texto + '"' });
    if (!estadoFila) estadoFila = 'falta_datos';
  }
  if (!regs.length && !esTemporal && datos.pide_texto){
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_FOTO, citar: fila.mensaje_id, vista: '➡️ al cliente (citando su mensaje): "' + TEXTO_FOTO + '"' });
    estadoFila = 'pide_texto';
  }
  // ---------- RST EN FOTO, SIN EL TEXTO ESCRITO (Kelvin, 20/12) ----------
  // La IA de "Leer Pago" dice que la foto es un RST (y el pie no trae el retiro escrito): no se adivina nada de la foto, se le pide
  // que lo mande escrito. La fila queda en 'pide_texto' (asi se reconoce si despues manda los datos sueltos).
  const delClienteF = fila.autor_rol === 'cliente' || fila.autor_rol === 'operador_extra';
  if (fila.tipo === 'captura' && !regs.length && !esTemporal && !datos.pide_texto && grupo.tipo === 'cliente' && !PROVEEDOR && delClienteF
      && FOTO && String(FOTO.tipo || '').toLowerCase() === 'rst' && !fotoRetiro && !envios.some(e => e.etapa === 'cliente')){
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_FOTO, citar: fila.mensaje_id,
                  vista: '➡️ al cliente (la foto es un RST sin el texto escrito; citando su foto): "' + TEXTO_FOTO + '"' });
    estadoFila = 'pide_texto';
  }
  // ---------- LA FOTO DEL RST Y DESPUES LOS DATOS SUELTOS (Kelvin, 20/12) ----------
  // "manda solo la foto y despues el numero de telefono": si en los ultimos 10 minutos este cliente mando una foto que quedo en
  // 'pide_texto' y ahora manda un dato suelto (que no es un RST completo), se le repite que lo mande todo escrito. Una sola vez por
  // foto: si otro mensaje suyo despues de la foto ya recibio esa respuesta, no se repite.
  if (fila.tipo !== 'captura' && !regs.length && !esTemporal && !datos.pide_texto && grupo.tipo === 'cliente' && !PROVEEDOR && delClienteF
      && !respuesta && !(Array.isArray(datos.registros) && datos.registros.length) && !envios.length){
    const recientes = recientesDelCliente(10).sort((a, b) => (Date.parse(b.fecha_mensaje) || 0) - (Date.parse(a.fecha_mensaje) || 0));
    const iFoto = recientes.findIndex(r => r.tipo === 'captura' && ['pide_texto', 'foto_si', 'foto_corregida'].includes(r.estado));
    const yaDicho = iFoto > 0 && recientes.slice(0, iFoto).some(r => r.estado === 'pide_texto');
    const suelto = /\d{3,}/.test(String(fila.texto || '')) || /\b(pichincha|guayaquil|produbanco|pac[ií]fico|bolivariano|solidario|jep|austro|internacional)\b/i.test(String(fila.texto || ''));
    if (iFoto !== -1 && !yaDicho && suelto){
      envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_FOTO, citar: fila.mensaje_id,
                    vista: '➡️ al cliente (datos sueltos después de la foto de un RST de las ' + horaEcu(recientes[iFoto].fecha_mensaje) + '; citando su mensaje): "' + TEXTO_FOTO + '"' });
      estadoFila = 'pide_texto';
    }
  }
  for (const s of sinGrupo){
    const aviso = '⚠️ ' + nombre + ': el ' + (s.reg.tipo === 'rct' ? 'retiro con tarjeta' : 'RST') + ' de ' + s.reg.banco + ' NO se publicó (' + s.donde + '). Revisa su mensaje en ' + (grupo.nombre || 'su grupo') + '.';
    envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
    if (!estadoFila) estadoFila = 'sin_grupo';
  }
  for (const r of repetidos){
    const monto = (r.reg.monto_usd !== null && r.reg.monto_usd !== undefined) ? ' ' + fmtMonto(r.reg.monto_usd) + '$' : '';
    const aviso = '⚠️ ' + nombre + ': llegó otra vez un ' + (r.reg.tipo === 'rct' ? 'retiro con tarjeta' : 'RST') + ' de ' + r.reg.banco + monto
      + ' con el MISMO código que uno de ' + (r.min ? 'hace ' + r.min + ' min' : 'hace un rato') + '. NO lo publiqué otra vez. '
      + 'Si es una corrección (otro teléfono u otro dato), pásale tú el cambio al banco. Su mensaje está en ' + (grupo.nombre || 'su grupo') + '.';
    envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
    if (!estadoFila) estadoFila = 'repetido';
  }
  // ---------- PEDIDOS A PAISES (beneficiario): SOLO VISTA PREVIA, aun en modo real (pedido de Kelvin, 26/11) ----------
  // La cuenta a la que hay que pagarle al cliente (Venezuela, Banesco, Colombia, Perú, Binance...). Hoy los pasa la operadora
  // a mano al grupo del pais: el NOMBRE del cliente en mayusculas arriba y debajo los datos que mando el cliente. Aqui solo se
  // muestra en el grupo de avisos COMO los pasaria el bot, para estudiarlo. Todavia NO se publica en ningun grupo: falta
  // decidir con Kelvin cuando (¿al confirmar el pago?) y que significa la linea "RST" que pone la operadora.
  // Si este mensaje COMPLETA un pedido mandado en dos o tres mensajes (la cuenta en uno y el monto en otro, 27/11), la vista
  // previa es la del pedido entero y lleva el texto de todos los pedazos.
  const juntado = pedidoJuntado();
  let pedidos = juntado ? [juntado.pedido] : (Array.isArray(datos.registros) ? datos.registros : []).filter(r => r.tipo === 'beneficiario');
  let textoPedido = juntado ? juntado.texto : String(fila.texto || '').trim();
  // (10/12) un pedazo de este pedido ya se habia anotado como pedido por su cuenta (el correo con el monto de su RST): se anula ese,
  // para no contar el mismo pedido dos veces
  if (juntado) for (const m of SALDO.hoy) if (m && m.tipo === 'pedido' && juntado.ids.includes(String(m.mensaje_id || '')) && !anulaciones.some(a => a.mensaje_id === m.mensaje_id)) anulaciones.push({ grupo_jid: grupo.grupo_jid, mensaje_id: String(m.mensaje_id) });
  // ---------- SIN MONTO: el monto sale del PAGO de hace poco (Kelvin, 30/11; ver pagoCercano / cuentaEsperandoPago) ----------
  // No en EURO (el monto va en euros) ni en el recibo a Ecuador (el cliente pago en otra moneda: eso lo ve reciboEcuador).
  const sinMontoP = p => [p.monto_usd, p.monto_local, p.datos && p.datos.monto_sin_moneda].every(v => v === null || v === undefined);
  const aplicaPago = p => { const g = (p && p.datos && p.datos.destino_sugerido) || ''; return g !== 'EURO' && !(g === 'ECUADOR' && pagosOtra.length); };
  let porPago = null;
  if (grupo.tipo === 'cliente' && !juntado && pedidos.length === 1 && sinMontoP(pedidos[0]) && aplicaPago(pedidos[0])){
    const pc = pagoCercano();
    if (pc){ porPago = pc; pedidos = [conMontoDePago(pedidos[0], pc.monto)]; }
  } else if (grupo.tipo === 'cliente' && !juntado && !pedidos.length && datos.pieza && datos.pieza.clase === 'correo' && (fila.autor_rol === 'cliente' || fila.autor_rol === 'operador_extra')){
    // SOLO UN CORREO justo despues de su RST (Jesus, 09/12: RST de 210$ y a los 12 min solo "correo@gmail.com", sin monto). Es el
    // pedido por el monto de ese pago, igual que una cuenta sin monto (Kelvin, 10/12): se anota y se le confirma "¿Es por los 210$?".
    const pc = pagoCercano();
    const correos = (String(fila.texto || '').toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || []);
    if (pc && correos.length){
      porPago = pc;
      pedidos = [conMontoDePago({ tipo: 'beneficiario', pais: null, banco: null, monto_usd: null, monto_local: null, moneda: null,
                                  datos: { cuentas: [], cedulas: [], telefonos: [], correos, billetera: null, tasa: null, monto_sin_moneda: null, candidatos: [] } }, pc.monto)];
    }
  } else if (grupo.tipo === 'cliente' && !juntado && !pedidos.length && nuevos.some(m => m.tipo === 'pago')){
    const c = cuentaEsperandoPago();
    if (c && aplicaPago(c.reg)){ porPago = c; pedidos = [conMontoDePago(c.reg, c.monto)]; textoPedido = c.texto; }
  }
  // ---------- un CORREO y el monto, sin decir si es Zelle o Binance (revision del 27/11; Kelvin: "aprenderá a reconocerlo") ----------
  // Un correo sirve para los dos. Si el equipo le pasa SIEMPRE a este cliente por BINANCE o por ZELLE ("150 / NOMBRE / 145.5" en
  // esos grupos), se usa ese; si no se sabe, en la vista previa se le pregunta al cliente.
  let preguntarCaja = false, cajaPorHabito = null, cajaPorDicho = null;
  pedidos = pedidos.map(p => {
    const d = p.datos || {};
    const soloCorreo = !p.pais && (d.correos || []).length > 0 && !(d.cuentas || []).length && !d.billetera && !d.pago_movil;
    if (!soloCorreo) return p;
    // si el cliente YA dijo en su grupo, en las ultimas 2 horas, si es Zelle o Binance ("tienen zelle para 800$?", "Para el zelle"),
    // se usa eso y no se le pregunta otra vez (Damian, 03/12: el bot le habria preguntado 2 veces lo que ya habia dicho)
    const dc = cajaDicha();
    if (dc){
      cajaPorDicho = dc;
      return Object.assign({}, p, { pais: dc.caja === 'BINANCE' ? 'USDT' : 'Zelle', datos: Object.assign({}, d, { destino_sugerido: dc.caja, candidatos: [] }) });
    }
    const h = cajaDeHabito();
    if (h && h.clara){
      cajaPorHabito = h;
      return Object.assign({}, p, { pais: h.caja === 'BINANCE' ? 'USDT' : 'Zelle', datos: Object.assign({}, d, { destino_sugerido: h.caja, candidatos: [] }) });
    }
    preguntarCaja = true;
    return p;
  });
  // ---------- SIN PAIS, PERO LA TASA LO DICE (Kelvin, 04/12: "si con la tasa cuadra y lo puedes pasar ok; si no, que pregunte el pais") ----------
  // Damian: "318,35$ / 1.054.400 pesos" = 3.312 pesos por $: solo cuadra con Colombia. Se compara con las tasas de cada pais en la hoja
  // (mayor RST, por cuenta y detal, ±8%). Si dice "pesos", solo los paises de pesos. Si cuadra con UNO solo, va ahi; si no, se pregunta.
  let porTasa = null;
  pedidos = pedidos.map(p => {
    if (p.pais || !(p.monto_usd > 0) || !(p.monto_local > 0)) return p;
    const r = p.monto_local / p.monto_usd;
    const soloPesos = /\bpesos?\b/.test(quitar(textoPedido));
    const cands = (p.datos && Array.isArray(p.datos.candidatos) && p.datos.candidatos.length) ? p.datos.candidatos.map(quitar) : null;
    const hits = PAISES_HOJA.filter(f => f.tasaProveedorEnvio > 2 && !/efectivo|usdt|zelle|europa|ecuador|panama/i.test(quitar(f.nombre)))
      .filter(f => !soloPesos || /colombia|chile|argentina|mexico/.test(quitar(f.nombre)))
      .filter(f => !cands || cands.indexOf(quitar(f.nombre)) !== -1)
      .filter(f => ['mayor_rst', 'mayor', 'detal'].map(m => calcularTasaEnvio(f, m)).filter(x => x > 0).some(x => Math.abs(r - x) / x <= 0.08));
    const nombresHoja = [...new Set(hits.map(f => quitar(f.nombre)))];
    if (nombresHoja.length !== 1) return p;
    const pais = Object.keys(GRUPO_PAIS_D).find(k => quitar(k) === nombresHoja[0]);
    if (!pais) return p;
    const f = hits[0];
    porTasa = { pais, r, hoja: calcularTasaEnvio(f, 'mayor_rst') || calcularTasaEnvio(f, 'mayor') };
    const destino = (pais === 'Venezuela') ? (p.banco === 'Banesco' ? 'BANESCO' : 'VENEZUELA') : GRUPO_PAIS_D[pais];
    return Object.assign({}, p, { pais, moneda: p.moneda || MONEDA_PAIS_D[pais] || null, datos: Object.assign({}, p.datos || {}, { destino_sugerido: destino, candidatos: [], pais_por_tasa: true }) });
  });
  let planPedido = null;          // lo que haria EN REAL con este pedido (se decide abajo, cuando ya se sabe si esta pagado)
  if (pedidos.length){
    const grupoDe = p => (p.datos && p.datos.destino_sugerido) || '';
    const nombres = [...new Set(pedidos.map(grupoDe).filter(Boolean))];
    const notas = [];
    if (porPago) notas.push('ℹ️ ' + (porPago.completa ? 'Su cuenta de las ' + porPago.completa + ' llegó sin monto: ' : 'No dice el monto: ') + 'tomé los ' + fmt2(porPago.monto) + '$ de ' + (porPago.su || 'su') + ' ' + porPago.de + (porPago.su === 'sus' ? ' (el último, de las ' : ' de las ') + porPago.hora + (porPago.su === 'sus' ? ').' : '.')
      + '\n➡️ al cliente (para confirmar): "¿Este pedido es por los ' + fmt2(porPago.monto) + '$ de ' + (porPago.su || 'su') + ' ' + porPago.de + '?"');
    if (porTasa) notas.push('ℹ️ No dice el país: por la tasa (' + fmtTasa(porTasa.r) + ' por $) es ' + porTasa.pais + (porTasa.hoja > 0 ? ' (en la hoja: ' + fmtTasa(porTasa.hoja) + ')' : '') + '.');
    if (cajaPorDicho) notas.push('ℹ️ Solo trae un correo: va a ' + cajaPorDicho.caja + ' porque el cliente lo dijo a las ' + cajaPorDicho.hora + ' ("' + cajaPorDicho.frase + '").');
    if (cajaPorHabito) notas.push('ℹ️ Solo trae un correo: va a ' + cajaPorHabito.caja + ' porque así lo pasa siempre el equipo (' + cajaPorHabito.veces + ' de ' + cajaPorHabito.de + ').');
    if (preguntarCaja) notas.push('⚠️ Solo trae un correo y no sé si es Zelle o Binance.\n➡️ al cliente: "' + TEXTO_ZELLE_O_BINANCE + '"');
    const sinPais = pedidos.filter(p => !p.pais && !(preguntarCaja && (p.datos && (p.datos.correos || []).length)));
    if (sinPais.length){
      const cands = [...new Set(sinPais.flatMap(p => (p.datos && p.datos.candidatos) || []))];
      // (Kelvin, 28/11: si hay duda del pais, se le confirma al cliente)
      const preg = (cands.length >= 2 && cands.length <= 3) ? '¿Ese envío es para ' + cands.join(' o para ') + '?' : (cands.length === 1 ? '¿Ese envío es para ' + cands[0] + '?' : '¿A qué país va ese pedido?');
      notas.push('⚠️ ' + (pedidos.length > 1 ? sinPais.length + ' de las cuentas' : 'La cuenta') + ' sin país claro' + (cands.length ? ' (podría ser ' + unir(cands) + ')' : '') + ': no sabría a qué grupo pasarla.'
        + '\n➡️ al cliente: "' + preg + '"');
    }
    // ---------- EL PAIS SALIO DE UN BANCO QUE ESTA EN VARIOS PAISES (Scotiabank, Santander, BBVA...; Kelvin, 28/11) ----------
    // Se le confirma al cliente SOLO en ese caso: con un dato unico del pais (cuenta de 20 digitos, Nequi, Yape, Pix, CBU, IBAN...) no.
    for (const p of pedidos.filter(p => p.pais && p.datos && p.datos.pais_dudoso)){
      const d = p.datos.pais_dudoso;
      notas.push('⚠️ El país (' + p.pais + ') lo saqué solo por ' + unir(d.por || []) + ', que está en varios países' + ((d.posibles || []).length > 1 ? ' (' + unir(d.posibles) + ')' : '') + '.'
        + '\n➡️ al cliente: "¿Ese envío es para ' + p.pais + '?"');
    }
    const paisSinGrupo = [...new Set(pedidos.filter(p => p.pais && !grupoDe(p)).map(p => p.pais))];
    if (paisSinGrupo.length) notas.push('⚠️ ' + unir(paisSinGrupo) + ': no hay grupo para ese país.');
    const noCargados = nombres.filter(n => !destinos[quitar(n)]);
    if (noCargados.length) notas.push('⚠️ No hay grupo ' + unir(noCargados) + ' en la tabla de grupos.');
    // Venezuela: toda cuenta tiene 20 digitos (protocolo de pedidos). El Pago Movil por ahora SI se acepta (Kelvin, 27/11).
    for (const p of pedidos.filter(p => p.datos && p.datos.cuenta_ve_digitos)) notas.push('⚠️ La cuenta de Venezuela tiene ' + p.datos.cuenta_ve_digitos + ' dígitos (deben ser 20): hay que pedirle que la revise.\n➡️ al cliente: "' + TEXTO_CUENTA_VE + '"');
    const cabecera = juntado ? ' (junté ' + juntado.n + ' mensajes' + (juntado.completaDe ? '; completa el de las ' + juntado.completaDe : '') + ')'
                   : (porPago && porPago.completa) ? ' (completa el de las ' + porPago.completa + ' con su ' + porPago.de + ')' : '';
    const caja = (pedidos.length === 1 && nombres.length === 1 && (nombres[0] === 'BINANCE' || nombres[0] === 'ZELLE' || nombres[0] === 'ECUADOR' || nombres[0] === 'EURO')) ? nombres[0]
               : (pedidos.length === 1 && nombres.length === 1 && quitar(nombres[0]) === 'money venezuela') ? 'MONEY' : '';
    // RST o CUENTA: por la tasa que uso, lo que anoto Kelvin o como lo pasa siempre la operadora (ver comoPaga)
    const cp = comoPaga(pedidos[0], textoPedido, caja);
    const forma = cp.forma;
    notas.push(...cp.notas);
    let vista, pedidoCaja = null;
    const rec = (caja === 'ECUADOR' && !(pedidos[0].datos && pedidos[0].datos.recarga)) ? reciboEcuador(pedidos[0], textoPedido) : null;
    if (rec){
      // ---------- RECIBO: el cliente abono en otra moneda y se le paga en $ en Ecuador: sin %, solo el NOMBRE (Kelvin, 28/11) ----------
      vista = '📦 PAGO DE UN RECIBO' + cabecera + ' → iría a ECUADOR (sin %, ' + rec.por + '):\n' + nombre.toUpperCase() + '\n' + rec.texto
        + (rec.info.length ? '\n\nℹ️ ' + rec.info.join(' ') : '') + (notas.concat(rec.notas).length ? '\n\n' + notas.concat(rec.notas).join('\n') : '');
    } else if (caja){
      // ---------- BINANCE / ZELLE: en 2 mensajes, con lo cobrado y lo que se entrega calculados con la hoja de tasas ----------
      const r = pedidoEnDolares(caja, pedidos[0], textoPedido, forma, cp.por);
      pedidoCaja = r;
      vista = '📦 PEDIDO' + cabecera + ' → iría a ' + (caja === 'MONEY' ? 'MONEY Venezuela (efectivo)' : caja) + ', en ' + r.msgs.length + ' mensajes:\n' + r.msgs.map((m, i) => '— ' + (i + 1) + ' —\n' + m).join('\n')
        + (r.info.length ? '\n\nℹ️ ' + r.info.join(' ') : '') + (notas.concat(r.notas).length ? '\n\n' + notas.concat(r.notas).join('\n') : '');
    } else {
      // ---------- los demas paises: el NOMBRE arriba, en la 2da linea como paga (RST o CUENTA) y debajo los datos ----------
      const sinMonto = pedidos.filter(p => [p.monto_usd, p.monto_local, p.datos && p.datos.monto_sin_moneda].every(v => v === null || v === undefined));
      if (sinMonto.length) notas.push('⚠️ ' + (pedidos.length > 1 ? sinMonto.length + ' sin monto' : 'Sin monto') + ': falta que diga cuánto.\n➡️ al cliente (si en 3 min no lo manda): "' + TEXTO_PEDIR_MONTO + '"');
      notas.push(forma ? 'ℹ️ ' + forma + ': ' + cp.por + '.' : 'ℹ️ No sé si paga con RST o por cuenta: ' + cp.porQueNo + '.');
      const donde = nombres.length ? unir(nombres) : 'NINGÚN grupo';
      vista = '📦 PEDIDO' + (pedidos.length > 1 ? ' (' + pedidos.length + ' cuentas)' : '') + cabecera + ' → iría a ' + donde + ':\n'
        + nombre.toUpperCase() + '\n' + (forma || 'RST o CUENTA (?)') + '\n\n' + textoPedido + (notas.length ? '\n\n' + notas.join('\n') : '');
    }
    envios.push({ etapa: 'pedido', soloEnsayo: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: vista, vista });
    // ---------- EN REAL (10/12): el texto que iria al grupo del pais y las dudas que frenan la publicacion ----------
    // Duda = toda nota con ⚠️, o con una pregunta al cliente ("➡️ al cliente: ..."). Con duda NO se publica: se le pregunta al
    // cliente (si la nota trae la pregunta) o lo revisa el equipo.
    // Si no se sabe COMO PAGA (RST o por cuenta), no se supone: se le pregunta (Kelvin, 10/12). De eso depende la 2da linea y el
    // precio (Binance, Zelle, Ecuador, Euro). No importa en el efectivo (MONEY), la recarga ni el recibo a Ecuador (sin %).
    try {
    const notasTodas = rec ? notas.concat(rec.notas) : pedidoCaja ? notas.concat(pedidoCaja.notas) : notas;
    const dudasP = notasTodas.filter(x => /^⚠️/.test(x) || /➡️ al cliente/.test(x));
    const sinFormaP = !rec && !forma && caja !== 'MONEY' && !(pedidos[0].datos && pedidos[0].datos.recarga);
    if (sinFormaP) dudasP.push('⚠️ No sé cómo paga (RST o por cuenta).\n➡️ al cliente: "' + TEXTO_COMO_PAGA + '"');
    if (nombres.length > 1) dudasP.push('⚠️ Va a ' + nombres.length + ' grupos (' + unir(nombres) + '): lo pasa el equipo.');
    else if (!nombres.length && !dudasP.length) dudasP.push('⚠️ No sé a qué grupo va.');
    if (SALDO.error) dudasP.push('⚠️ No pude leer el saldo: no sé si ya está pagado.');
    const destinoP = nombres.length === 1 ? nombres[0] : '';
    planPedido = {
      destino: destinoP, jid: destinoP ? (destinos[quitar(destinoP)] || '') : '', dudas: dudasP,
      textos: rec ? [nombre.toUpperCase() + '\n' + rec.texto] : pedidoCaja ? pedidoCaja.msgs.slice() : [nombre.toUpperCase() + '\n' + forma + '\n\n' + textoPedido]
    };
    } catch(e){ planPedido = { error: String(e && e.message || e) }; }   // (que un error aqui nunca tumbe los RST)
    // ---------- PEDIDO CORREGIDO / REENVIADO (30/11): misma cuenta y mismo monto en $ que ya se anoto hoy ----------
    // Caso real: el cliente manda el pedido solo en $ (sin Bs), la operadora le pide el monto en Bs y el cliente reenvia el
    // MISMO pedido completo agregando los Bs. Si ya estaba anotado hoy con la misma cuenta y el mismo monto en $ (sin forma
    // de pago todavia, o hace <= 15 min), es correccion del mismo pedido y NO se suma otra vez al saldo.
    const idCuentaPedido = p => {
      const d = (p && p.datos) || {};
      const c = (d.cuentas && d.cuentas[0]) || d.billetera || (d.efectivo && d.efectivo.telefono) || (d.telefonos && d.telefonos[0]) || (d.correos && d.correos[0]) || '';
      if (!c) return '';
      return c.indexOf('@') !== -1 ? c.toLowerCase() : String(c).slice(-4);
    };
    const yaAnotadoHoy = (p, usd, dest) => {
      const tag = idCuentaPedido(p);
      if (!tag || !(usd > 0)) return null;
      const ahoraP = Date.now();
      const pref = (dest || p.pais || 'pedido') + ' ··' + tag;
      return SALDO.hoy.slice().reverse().find(m => {
        if (!m || m.tipo !== 'pedido' || Math.abs(Number(m.monto_usd) - usd) > 0.01) return false;
        if (!String(m.detalle || '').startsWith(pref)) return false;
        const dt = ahoraP - (Date.parse(m.fecha) || 0);
        if (dt < 0) return false;
        return (!m.forma && dt <= 4 * 3600000) || dt <= 15 * 60000;
      }) || null;
    };
    const corregidos = [];
    // el pedido se anota en $, al precio de como paga (Binance/Zelle: lo cobrado)
    if (caja){
      if (pedidoCaja && pedidoCaja.cobrado > 0) anotar('pedido', forma || null, pedidoCaja.cobrado, caja + ' ' + fmt2(pedidoCaja.cobrado) + ' → ' + fmt2(pedidoCaja.entregar));
      // el RECIBO a Ecuador gasta los dolares de su abono en otra moneda (que desde el 08/12 SI entra al saldo): se anota sin %
      else if (rec && rec.usd > 0) anotar('pedido', null, rec.usd, 'ECUADOR (recibo) ' + fmt2(rec.usd));
    }
    else for (const p of pedidos){
      const usd = dolaresDelPedido(p, forma);
      const dest = grupoDe(p) || p.pais || 'pedido';
      const tag = idCuentaPedido(p);
      const prev = yaAnotadoHoy(p, usd, dest);
      if (prev){
        corregidos.push({ hora: horaEcu(prev.fecha), tag, usd });
      } else if (usd > 0){
        anotar('pedido', forma || null, usd, dest + (tag ? ' ··' + tag : '') + (p.monto_usd > 0 ? '' : ' ' + fmt2(p.monto_local) + ' ' + (p.moneda || '') + ' (convertido)'));
      }
    }
    if (corregidos.length){
      const notaCor = corregidos.map(c => 'ℹ️ Mismo pedido de las ' + c.hora + ' (cuenta ··' + c.tag + ', ' + fmt2(c.usd) + '$): ya estaba anotado en el saldo, no se sumó dos veces.').join('\n');
      const ultEnv = envios[envios.length - 1];
      if (ultEnv && ultEnv.etapa === 'pedido'){ ultEnv.texto += '\n\n' + notaCor; ultEnv.vista = ultEnv.texto; }
      if (planPedido) planPedido.corregido = corregidos.map(c => c.hora);
    }
  }
  // ---------- SALDO DEL DIA (vista previa): pago + pedidos / pedidos + pago ----------
  // Solo sale cuando importa: hay un pedido nuevo, un pago que libera pedidos o que llega con pedidos esperando, o algo raro en la
  // foto. Un RST cualquiera sin pedidos de por medio se anota callado (si no, en modo real cada RST mandaria un aviso de mas).
  let fiadoOkP = false, liberadosP = [];      // (para "PEDIDOS: LO QUE HARIA EN REAL", abajo)
  const antesS = SALDO.hoy, despuesS = antesS.concat(nuevos), cubAS = cubiertos(antesS), cubDS = cubiertos(despuesS);
  const hayEsperando = [...cubDS.values()].some(v => v === false);
  const importa = nuevos.some(m => m.tipo === 'pedido') || antesS.some(m => m.tipo === 'pedido' && cubAS.get(m) === false) || hayEsperando || !!fotoNota
    || (fila.tipo === 'captura' && nuevos.length > 0);
  if (importa && (nuevos.length || fotoNota)){
    const antes = antesS, despues = despuesS;
    const cubA = cubAS, cubD = cubDS, dAntes = cuentasDelDia(antes), d = cuentasDelDia(despues);
    const r2 = v => Math.round(v * 100) / 100;
    const delta = nuevos.reduce((a, m) => a + (m.tipo === 'pedido' ? -m.monto_usd : m.monto_usd), 0);
    // Reglas de fiado por grupo (grupos_mayor.permite_fiado / limite_fiado_usd / bloquear_si_debe_ayer, 30/11):
    const permiteFiado = grupo.permite_fiado === true;
    const bloquearAyer = grupo.bloquear_si_debe_ayer !== false;
    const limiteFiado = (grupo.limite_fiado_usd !== null && grupo.limite_fiado_usd !== undefined && Number(grupo.limite_fiado_usd) > 0) ? Number(grupo.limite_fiado_usd) : null;
    const saldoAyer = r2((Number(SALDO.corrido) || 0) - (Number(dAntes.saldo) || 0));
    const deudaAyer = r2(Math.max(0, -saldoAyer - (Number(d.pagos) || 0)));
    const saldoCorridoDespues = r2((Number(SALDO.corrido) || 0) + delta);
    const deudaTotalDespues = saldoCorridoDespues < 0 ? r2(-saldoCorridoDespues) : 0;
    const bloqueadoPorAyer = permiteFiado && bloquearAyer && deudaAyer > 1;
    const bloqueadoPorTope = permiteFiado && !bloqueadoPorAyer && limiteFiado !== null && deudaTotalDespues > limiteFiado + 0.5;
    const fiadoOk = permiteFiado && !bloqueadoPorAyer && !bloqueadoPorTope;
    fiadoOkP = fiadoOk;
    const lineas = [];
    for (const m of nuevos.filter(m => m.tipo === 'pago')) lineas.push('💵 Pago: ' + fmt2(m.monto_usd) + '$ (' + m.detalle + ')');
    for (const m of nuevos.filter(m => m.tipo === 'pedido')){
      const pref = cubD.get(m) ? '✅ Pedido pagado: '
        : fiadoOk ? '💳 Pedido aprobado (fiado hoy): '
        : bloqueadoPorAyer ? '🛑 Fiado pausado (debe ' + fmt2(deudaAyer) + '$ de días anteriores): '
        : bloqueadoPorTope ? '🛑 Fiado pausado (supera tope de ' + fmt2(limiteFiado) + '$): '
        : '⏳ Pedido esperando su pago: ';
      lineas.push(pref + m.detalle + ' = ' + fmt2(m.monto_usd) + '$');
    }
    const liberados = antes.filter(m => m.tipo === 'pedido' && cubA.get(m) === false && cubD.get(m) === true);
    liberadosP = liberados;
    if (liberados.length) lineas.push((permiteFiado ? '✅ Con este pago quedó cubierto: ' : '✅ Con este pago ya pasarían: ') + liberados.map(m => m.detalle + ' (' + horaDe(m.fecha) + ', ' + fmt2(Number(m.monto_usd)) + '$)').join('; '));
    if (fotoNota) lineas.push(fotoNota);
    if (nuevos.length){
      lineas.push('💰 Hoy: pagó ' + fmt2(r2(d.pagos)) + '$ · pidió ' + fmt2(r2(d.pedidos)) + '$ → ' + (d.saldo >= 0 ? 'le sobran ' + fmt2(r2(d.saldo)) : 'le faltan ' + fmt2(r2(-d.saldo))) + '$ · corrido: ' + conSigno(saldoCorridoDespues));
    }
    if (nuevos.some(m => m.tipo === 'pedido' && !cubD.get(m))){
      if (fiadoOk){
        lineas.push('📌 Fiado del mismo día: cobrar ' + fmt2(deudaTotalDespues) + '$ hoy antes del cierre.' + (limiteFiado ? ' (tope ' + fmt2(limiteFiado) + '$)' : ''));
      } else {
        if (bloqueadoPorAyer) lineas.push('⚠️ Fiado pausado: arrastra ' + fmt2(deudaAyer) + '$ de días anteriores. Requiere pago o autorización de Kelvin.');
        else if (bloqueadoPorTope) lineas.push('⚠️ Superó el tope de fiado (' + fmt2(limiteFiado) + '$, quedaría debiendo ' + fmt2(deudaTotalDespues) + '$). Requiere pago o autorización de Kelvin.');
      }
    }
    // Cierre automatico de tasa por 1 HORA cuando el cliente manda un PAGO + menciona el pais destino (30/11):
    const pagosAhora = nuevos.filter(m => m.tipo === 'pago');
    const totalPagoAhora = pagosAhora.reduce((a, m) => a + (Number(m.monto_usd) || 0), 0);
    if (totalPagoAhora > 0){
      const destPago = detectarDestinoTasa(fila.texto);
      if (destPago && !tasaCerradaActiva(destPago, totalPagoAhora)){
        const esCajaP = destPago === 'BINANCE' || destPago === 'ZELLE';
        const formaP = pagosAhora.some(m => m.forma === 'cuenta') ? 'CUENTA' : 'RST';
        let tP = null, pctP = null;
        if (esCajaP){ const prP = precioMayor(destPago, formaP, totalPagoAhora); if (prP) pctP = prP.pct; }
        else { const pH = filaDeLaHoja(destPago); if (pH){ const mH = (totalPagoAhora >= 1000 && tieneTasaMayorVolumen(pH)) ? 'mayor_volumen' : (formaP === 'CUENTA' ? 'mayor' : 'mayor_rst'); const tH = calcularTasaEnvio(pH, mH); if (tH > 0) tP = Math.round(tH * 100) / 100; } }
        if (tP !== null || pctP !== null){
          const venceIso = new Date(Date.now() + 60 * 60000).toISOString();
          tasaCerrada = { pais: destPago, tasa: tP, pct: pctP, tope_usd: totalPagoAhora, usado_usd: 0, origen: 'pago', minutos: 60, cerrada_en: new Date().toISOString(), vence_en: venceIso };
          redisSiempre.push({ clave: 'sinBanco:' + grupo.grupo_jid, valor: estadoSinBanco(), ttl: 7 * 24 * 3600 });
          lineas.push('🔒 Tasa congelada 1 hora (hasta las ' + hora12Ec(venceIso) + '): ' + destPago + ' ' + (pctP !== null ? fmt2(pctP) + '%' : fmt2(tP)) + ' (hasta ' + fmt2(totalPagoAhora) + '$)');
        }
      }
    }
    // Si un pedido uso la tasa cerrada con tope, descontar lo usado (y consumirla cuando se completa el tope):
    if (tasaCerrada && nuevos.some(m => m.tipo === 'pedido')){
      const pedUsd = nuevos.filter(m => m.tipo === 'pedido').reduce((a, m) => a + (Number(m.monto_usd) || 0), 0);
      if (pedUsd > 0 && tasaCerrada.tope_usd > 0){
        tasaCerrada.usado_usd = Math.round(((tasaCerrada.usado_usd || 0) + pedUsd) * 100) / 100;
        if (tasaCerrada.usado_usd >= tasaCerrada.tope_usd - 1) tasaCerrada = null;
        redisSiempre.push({ clave: 'sinBanco:' + grupo.grupo_jid, valor: estadoSinBanco(), ttl: 7 * 24 * 3600 });
      }
    }
    if (SALDO.error) lineas.push('⚠️ No pude leer los saldos: ¿ya está creada la tabla movimientos_mayor en Supabase (sql/mayor_saldos.sql)?');
    const vistaSaldo = lineas.join('\n');
    envios.push({ etapa: 'saldo', soloEnsayo: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: vistaSaldo, vista: vistaSaldo });
  }
  // ---------- PEDIDOS: LO QUE HARIA EN REAL (Kelvin, 10/12) ----------
  // 1) pedido con duda -> NO se publica: se le pregunta al cliente (citando su pedido) o lo revisa el equipo.
  // 2) pedido pagado (o con fiado del dia) -> se PUBLICA en el grupo del pais + sticker "Pedido aprobado" (Kelvin, 10/12: el
  //    "Pedido pagado" es para despues, cuando se le devuelve el capture del pago hecho).
  // 3) pedido sin pagar -> sticker "Esperando su pago para procesar" y queda guardado (pedidosEspera); cuando un pago lo
  //    cubre (4), se publica ese texto guardado y se le manda el sticker "Pedido aprobado".
  // Mientras PEDIDOS_MODO no sea 'real' (o el grupo no este en real), todo esto es solo vista previa en avisos.
  const pedidoReal = PEDIDOS_MODO === 'real' && real;
  const enReal = '🤖 En real: ';
  const publicarPedido = (destino, jid, textos, citarCliente, sticker, por) => {
    textos.forEach((t, i) => envios.push({ etapa: 'pedido_pais', tipo: 'texto', jid, texto: t, soloEnsayo: !pedidoReal,
      vista: i ? '' : enReal + 'lo PUBLICA en ' + destino + (textos.length > 1 ? ' (en ' + textos.length + ' mensajes)' : '') + ' ' + por }));
    if (sticker) envios.push({ etapa: 'cliente', tipo: 'sticker', jid: grupo.grupo_jid, sticker: STICKER_APROBADO, citar: citarCliente, soloEnsayo: !pedidoReal,
                               vista: enReal + '➡️ al cliente: sticker "Pedido aprobado"' });
  };
  const notaReal = t => envios.push({ etapa: 'nota', tipo: 'texto', jid: GRUPO_AVISOS, texto: '', soloEnsayo: true, vista: enReal + t });
  const pedNuevos = nuevos.filter(m => m.tipo === 'pedido');
  try {
  if (planPedido && planPedido.error) notaReal('⚠️ no pude armar lo del pedido (' + planPedido.error + '): lo pasa el equipo.');
  else if (planPedido){
    const P = planPedido;
    const alCliente = x => { const m = String(x).match(/➡️ al cliente([^:\n]*): "([\s\S]*)"\s*$/); return m ? { texto: m[2], espera: /3 min/.test(m[1]) } : null; };
    const preguntas = P.dudas.map(alCliente).filter(Boolean);
    const delEquipo = P.dudas.filter(x => !alCliente(x)).map(x => x.replace(/^⚠️\s*/, '').split('\n')[0]);
    if (P.corregido) notaReal('es el mismo pedido de las ' + P.corregido.join(', ') + ': NO se publica otra vez (si aquel no salió, lo pasa el equipo).');
    else if (PROVEEDOR) notaReal('es de un PROVEEDOR (sin saldo): no se publica solo, lo pasa el equipo.');
    else if (P.dudas.length){
      for (const q of preguntas) envios.push({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: q.texto, citar: fila.mensaje_id, soloEnsayo: !pedidoReal,
        vista: enReal + (q.espera ? 'si en 3 min no lo completa, ' : '') + '➡️ al cliente (citando su pedido): "' + q.texto + '"' });
      notaReal('NO se publica todavía' + (delEquipo.length ? ' (lo revisa el equipo: ' + delEquipo.join(' / ') + ')' : ' (espera lo que conteste el cliente)') + '.');
    } else if (!pedNuevos.length) notaReal('no pude pasar el pedido a $ para el saldo: NO se publica, lo pasa el equipo.');
    else {
      const pagado = pedNuevos.every(m => cubDS.get(m) === true);
      if (pagado) publicarPedido(P.destino, P.jid, P.textos, fila.mensaje_id, true, '(ya está pagado)');
      else if (fiadoOkP) publicarPedido(P.destino, P.jid, P.textos, fila.mensaje_id, true, '(fiado del día)');
      else {
        envios.push({ etapa: 'cliente', tipo: 'sticker', jid: grupo.grupo_jid, sticker: STICKER_ESPERANDO, citar: fila.mensaje_id, soloEnsayo: !pedidoReal,
                      vista: enReal + '➡️ al cliente: sticker "Esperando su pago para procesar" (se publica en ' + P.destino + ' cuando pague)' });
        pedidosEspera = pedidosEspera.filter(p => p.mensaje_id !== String(fila.mensaje_id));
        pedidosEspera.push({ mensaje_id: String(fila.mensaje_id), ts: Date.now(), destino: P.destino, jid: P.jid, textos: P.textos });
        redisSiempre.push({ clave: 'sinBanco:' + grupo.grupo_jid, valor: estadoSinBanco(), ttl: 7 * 24 * 3600 });
      }
    }
  }
  // 4) un pago que cubre pedidos que esperaban: se publican (uno por mensaje del cliente, cuando TODO ese mensaje queda cubierto)
  if (liberadosP.length && !PROVEEDOR){
    let cambio = false;
    for (const id of [...new Set(liberadosP.map(m => String(m.mensaje_id || '')))]){
      const todos = despuesS.filter(m => m.tipo === 'pedido' && String(m.mensaje_id || '') === id);
      if (!todos.every(m => cubDS.get(m) === true)) continue;
      const pe = pedidosEspera.find(p => p.mensaje_id === id);
      const m0 = todos[0] || liberadosP.find(m => String(m.mensaje_id || '') === id);
      if (!pe){ notaReal('con este pago ya pasaría el pedido de las ' + horaDe(m0.fecha) + ' (' + m0.detalle + '), pero no lo tengo listo para publicar (tenía una duda o es de antes del 10/12): lo pasa el equipo.'); continue; }
      publicarPedido(pe.destino, pe.jid, pe.textos, pe.mensaje_id, true, '(el pedido de las ' + horaDe(m0.fecha) + ', que esperaba este pago):\n' + pe.textos.join('\n— — —\n'));
      pedidosEspera = pedidosEspera.filter(p => p.mensaje_id !== id);
      cambio = true;
    }
    if (cambio) redisSiempre.push({ clave: 'sinBanco:' + grupo.grupo_jid, valor: estadoSinBanco(), ttl: 7 * 24 * 3600 });
  }
  } catch(e){ notaReal('⚠️ no pude decidir lo del pedido (' + String(e && e.message || e) + '): lo pasa el equipo.'); }   // (los RST siguen igual)
} else if (esCierreDia(grupo, fila)){
  // ---------- CIERRE / REPORTE TOTAL DEL DIA POR BANCO (Kelvin, 30/11) ----------
  // Suma Corte 1 + Corte 2 + ... + pendiente sin cortar, y lo compara contra la suma directa de TODOS los RST cobrados hoy.
  real = (MODO === 'real') && grupo.publicar === true;
  const diaHoy = diaEcuador(fila.fecha_mensaje || new Date().toISOString());
  const fechaBonita = diaHoy.slice(8, 10) + '/' + diaHoy.slice(5, 7) + '/' + diaHoy.slice(0, 4);
  const bancoNom = String(grupo.nombre || 'BANCO').toUpperCase();
  if (!CORTE || CORTE.error){
    const aviso = '⚠️ Pidieron el cierre del día en ' + bancoNom + ', pero no pude consultarlo (¿ya está corrida sql/mayor_cierre_dia.sql en Supabase?).';
    envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
  } else {
    const det = (CORTE.detalle && typeof CORTE.detalle === 'object') ? CORTE.detalle : {};
    const listaCortes = Array.isArray(det.cortes) ? det.cortes : [];
    const sumaCortes = Math.round((Number(det.suma_cortes) || 0) * 100) / 100;
    // (21/12) en COBROS, sin las entregas
    const dcDia = desgloseCobros(''), dcSin = dcDia ? (desgloseCobros(CORTE.ultimo_corte) || dcDia) : null;
    const sinCortar = dcSin ? dcSin.total : Math.round((Number(det.sin_cortar_usd) || 0) * 100) / 100;
    const sinCortarRst = dcSin ? dcSin.n : (Number(det.sin_cortar_rst) || 0);
    const totalPorCortes = Math.round((sumaCortes + sinCortar) * 100) / 100;
    const rstDia = dcDia ? dcDia.total : Math.round((Number(det.rst_dia_usd !== undefined ? det.rst_dia_usd : CORTE.total_usd) || 0) * 100) / 100;
    const rstDiaN = dcDia ? dcDia.n : (Number(det.rst_dia_n !== undefined ? det.rst_dia_n : CORTE.n_rst) || 0);
    const noCobN = Number(det.no_cobrados_n) || 0, noCobUsd = Math.round((Number(det.no_cobrados_usd) || 0) * 100) / 100;
    const pendN = Number(det.pendientes_n) || 0, pendUsd = Math.round((Number(det.pendientes_usd) || 0) * 100) / 100;
    const dif = Math.round((totalPorCortes - rstDia) * 100) / 100;
    // (10/12) la suma del bot para el cierre = los RST cobrados hoy. Si el cobrador ya escribio su total del dia ANTES de pedir el cierre
    // (pasa: "5,810$ ✅" y despues "Corte del día"), se compara ya; si no, cuando lo escriba. No vale la suma que contesto un corte.
    const eCierre = { tipo: 'cierre', mensaje_id: fila.mensaje_id, t: tDe(fila) || Date.now(), dia: diaHoy, autor: ult9(fila.autor_numero),
                      equipo: puedeConfirmarCaja(grupo, fila), banco: bancoNom, hora: '', total: rstDia, n: rstDiaN, detalle: 'RST cobrados hoy: ' + rstDiaN };
    let avCierre = '';
    try {
      const fsC = filasBanco();
      const esSuma = r => sumaDelCobrador(grupo, r) !== null;
      const antes = fsC.filter(r => esSuma(r) && tDe(r) <= eCierre.t && eCierre.t - tDe(r) <= 15 * 60000 && (eCierre.equipo || ult9(r.autor_numero) === eCierre.autor))
                       .sort((a, b) => tDe(b) - tDe(a))[0];
      if (antes){
        const suyo = r => ult9(r.autor_numero) === ult9(antes.autor_numero);
        const mC = fsC.filter(r => esCorte(grupo, r) && suyo(r) && tDe(r) <= tDe(antes) && tDe(antes) - tDe(r) <= 20 * 60000).sort((a, b) => tDe(b) - tDe(a))[0];
        const contestaCorte = !!mC && !fsC.some(r => r.mensaje_id !== antes.mensaje_id && suyo(r) && esSuma(r) && tDe(r) >= tDe(mC) && tDe(r) < tDe(antes));
        if (!contestaCorte){
          eCierre.yaComparado = true;
          avCierre = avisoSumas('El cierre del día de ' + bancoNom, rstDia, eCierre.detalle, sumaDelCobrador(grupo, antes), nombreFila(antes));
        }
      }
    } catch(e){}
    anotarCorteBot(eCierre);
    const ls = ['📊 *CIERRE DEL DÍA — ' + bancoNom + ' (' + fechaBonita + ')*', ''];
    if (listaCortes.length){
      ls.push('*Cortes del día:*');
      for (const c of listaCortes){
        ls.push('• Corte ' + c.n + ' (' + c.hora + ' · ' + c.cobrador + '): ' + fmt2(c.total) + '$ (' + c.n_rst + ' RST)');
      }
      const formula = listaCortes.map(c => fmt2(c.total) + '$').join(' + ');
      ls.push('*Suma de cortes:* ' + (listaCortes.length > 1 ? (formula + ' = ') : '') + '*' + fmt2(sumaCortes) + '$*');
    } else {
      ls.push('*Cortes del día:* ninguno registrado todavía');
    }
    if (sinCortarRst > 0){
      ls.push('*Sin cortar aún:* ' + fmt2(sinCortar) + '$ (' + sinCortarRst + ' RST)');
      ls.push('*Total (cortes + sin cortar):* *' + fmt2(totalPorCortes) + '$*');
    }
    ls.push('');
    if (dcDia){
      lineasCobros(dcDia).forEach(l => ls.push(l));
      ls.push('*Total COBROS hoy' + (dcDia.nGastos ? ' (cobrado menos gastos)' : '') + ':* *' + fmt2(rstDia) + '$*');
      if (dcDia.nEntregas) ls.push(lineaEntregas(dcDia));
    } else ls.push('*Total RST cobrados hoy:* *' + fmt2(rstDia) + '$* (' + rstDiaN + ' RST)');
    if (Math.abs(dif) <= 0.5){
      ls.push('✅ *CUADRA EXACTO* (cortes = RST del día)');
    } else {
      ls.push('⚠️ *DIFERENCIA DE ' + fmt2(Math.abs(dif)) + '$* (' + (dif > 0 ? 'cortes suman más que los RST' : 'los RST suman más que los cortes') + ') — revisar');
    }
    if (noCobN > 0 || pendN > 0){
      const extra = [];
      if (noCobN > 0) extra.push('❌ No cobrados/dañados: ' + noCobN + ' (' + fmt2(noCobUsd) + '$)');
      if (pendN > 0) extra.push('⏳ Pendientes sin marcar: ' + pendN + ' (' + fmt2(pendUsd) + '$)');
      ls.push('');
      extra.forEach(e => ls.push(e));
    }
    const texto = ls.join('\n');
    envios.push({ etapa: 'banco', tipo: 'texto', jid: grupo.grupo_jid, texto, citar: fila.mensaje_id, vista: '➡️ en ' + bancoNom + ' (citando cierre del día):\n' + texto });
    if (avCierre) envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: avCierre, vista: avCierre });
    const kCobC = Object.keys(destinos).find(k => /\bcobros\b/.test(k));
    const jidCobC = kCobC ? destinos[kCobC] : '';
    if (jidCobC && (rstDiaN > 0 || (dcDia && dcDia.nEntregas > 0))){
      const hastaC = fila.fecha_mensaje || new Date().toISOString();
      const hora24C = new Date((Date.parse(hastaC) || Date.now()) - 5 * 3600000).toISOString().slice(11, 16);
      const esCobC = /\bcobros\b/.test(quitar(grupo.nombre || ''));
      consolidadoCobros = {
        cobros_jid: jidCobC, grupo_jid: grupo.grupo_jid, banco: nombreBancoBonito(grupo.nombre),
        es_cobros: esCobC, tipo: 'cierre', dia: diaHoy, monto: rstDia, n: rstDiaN, hora: hora24C, ts: Date.now(),
        token: String(Date.now()) + '_' + String(fila.mensaje_id || 'x').slice(-10)
      };
    }
  }
} else if (esCorte(grupo, fila)){
  // ---------- CORTE DEL BANCO (solo hoy, desglosado por cobrador + total del corte, 30/11) ----------
  // Suma todos los RST cobrados HOY en ESTE banco (grupo_jid) desde el ultimo corte de este banco hoy (o desde las 00:00).
  // Muestra cada cobrador que cobro y la suma total del corte. Nunca mezcla bancos ni dias anteriores.
  real = (MODO === 'real') && grupo.publicar === true;
  const hasta = fila.fecha_mensaje || new Date().toISOString();
  const ec = iso => new Date((Date.parse(iso) || Date.now()) - 5 * 3600000);
  const hora12 = iso => { const d = ec(iso); let h = d.getUTCHours(); const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return h + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' ' + ap; };
  const mismoDia = iso => ec(iso).toISOString().slice(0, 10) === ec(hasta).toISOString().slice(0, 10);
  const cuando = iso => (mismoDia(iso) ? 'las ' : 'el ' + ec(iso).toISOString().slice(8, 10) + '/' + ec(iso).toISOString().slice(5, 7) + ' a las ') + hora12(iso);
  const desdeCorte = iso => (mismoDia(iso) ? 'de las ' : 'del ' + ec(iso).toISOString().slice(8, 10) + '/' + ec(iso).toISOString().slice(5, 7) + ' a las ') + hora12(iso);
  const quien = String(datos.autor_nombre || '').trim() || 'el cobrador';
  const bancoNom = String(grupo.nombre || 'BANCO').toUpperCase();
  if (!CORTE || CORTE.error){
    const aviso = '⚠️ ' + quien + ' pidió el corte en ' + bancoNom + ', pero no pude sacarlo: ¿ya está actualizada la vista caja_consulta en Supabase (sql/mayor_cierre_dia.sql)?';
    envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
  } else {
    // (21/12) en COBROS, sin las entregas (ver desgloseCobros)
    const dc = desgloseCobros(CORTE.ultimo_corte);
    const n = dc ? dc.n : (Number(CORTE.n_rst) || 0), total = dc ? dc.total : Math.round((Number(CORTE.total_usd) || 0) * 100) / 100;
    const det = dc ? { cobradores: dc.porCobrador, n_gastos: dc.nGastos } : (CORTE.detalle && typeof CORTE.detalle === 'object') ? CORTE.detalle : {};
    const listaCob = Array.isArray(det.cobradores) ? det.cobradores : [];
    const sufDesde = CORTE.ultimo_corte ? ' (desde el corte ' + desdeCorte(CORTE.ultimo_corte) + ')' : '';
    // (10/12) Los GASTOS ("-70$ gasoil") se cuentan aparte: "(2 RST + 1 gasto)", no "(3 RST)". n_gastos sale de caja_consulta
    // (sql/mayor_cierre_dia.sql); si la vista todavia no lo trae, queda como antes.
    const cuantos = (nTot, nGas) => { nTot = Number(nTot) || 0; nGas = Math.min(Number(nGas) || 0, nTot); const nR = nTot - nGas; const p = [];
      if (nR || !nGas) p.push(nR + ' RST'); if (nGas) p.push(nGas + (nGas === 1 ? ' gasto' : ' gastos')); return p.join(' + '); };
    let texto = '';
    if (!n){
      // (Kelvin, 10/12: "=0 no hay cobros en este corte"; antes decia "no hay RST cobrados hoy" aunque ya hubiera cortes ese dia)
      texto = '✂️ Corte ' + bancoNom + ' hasta ' + cuando(hasta) + (CORTE.ultimo_corte ? ' (desde el corte ' + desdeCorte(CORTE.ultimo_corte) + ')' : '') + ' = 0$: no hay cobros en este corte.';
    } else if (listaCob.length > 0){
      const ls = ['✂️ Corte ' + bancoNom + ' hasta ' + cuando(hasta) + sufDesde + ':'];
      for (const c of listaCob){
        const nom = String(c.nombre || c.cobrador || 'Cobrador').trim();
        const cm = Math.round((Number(c.total_usd) || 0) * 100) / 100;
        const cn = Number(c.n_rst) || 0;
        ls.push('• ' + nom + ': ' + fmt2(cm) + '$ (' + cuantos(cn, c.n_gastos) + ')');
      }
      if (dc && dc.nGastos) lineasCobros(dc).forEach(l => ls.push(l));
      ls.push('Total corte: ' + fmt2(total) + '$ (' + cuantos(n, det.n_gastos) + ')');
      texto = ls.join('\n');
    } else {
      texto = '✂️ Corte ' + bancoNom + ' hasta ' + cuando(hasta) + sufDesde + ': ' + fmt2(total) + '$ (' + cuantos(n, det.n_gastos) + ').';
    }
    // (los GASTOS ya vienen restados: van en negativo, 03/12) Si en este corte solo hay gastos (total en 0 o menos), NO se cierra: el
    // gasto pasa al proximo corte, como lo hace el cobrador ("-11$" a las 2:51 pm lo resto en su reporte de la noche: 1.140 - 11 = 1.129).
    if (n > 0 && total <= 0) texto += '\n(Solo gastos: ' + fmt2(total) + '$. Se restan en el próximo corte.)';
    envios.push({ etapa: 'banco', tipo: 'texto', jid: grupo.grupo_jid, texto, citar: fila.mensaje_id, vista: '➡️ a ' + quien + ' en ' + bancoNom + ' (citando su mensaje):\n' + texto });
    // (10/12) la suma del bot, para compararla con la que escriba el cobrador
    anotarCorteBot({ tipo: 'corte', mensaje_id: fila.mensaje_id, t: Date.parse(hasta) || Date.now(), dia: diaEcuador(hasta), autor: ult9(fila.autor_numero),
                     banco: bancoNom, hora: hora12(hasta), total, n, detalle: n ? cuantos(n, det.n_gastos) : 'no hay cobros en este corte' });
    if (n > 0 && total > 0){
      cortes.push({ hasta, cobrador: fila.autor_numero || 'desconocido', cobrador_nombre: String(datos.autor_nombre || '').slice(0, 60) || null, grupo_jid: grupo.grupo_jid,
                    n_rst: n, total_usd: total, mensaje_id: fila.mensaje_id });
    }
    const kCobK = Object.keys(destinos).find(k => /\bcobros\b/.test(k));
    const jidCobK = kCobK ? destinos[kCobK] : '';
    const esCobK = /\bcobros\b/.test(quitar(grupo.nombre || ''));
    if (jidCobK && n > 0 && (total > 0 || esCobK)){
      const hora24K = ec(hasta).toISOString().slice(11, 16);
      consolidadoCobros = {
        cobros_jid: jidCobK, grupo_jid: grupo.grupo_jid, banco: nombreBancoBonito(grupo.nombre),
        es_cobros: esCobK, tipo: 'corte', dia: diaEcuador(hasta), monto: total, n, hora: hora24K, ts: Date.now(),
        token: String(Date.now()) + '_' + String(fila.mensaje_id || 'x').slice(-10)
      };
    }
  }
} else if (esRecibido(grupo, fila)){
  // ---------- "RECIBIDO": el cobrador entrego el efectivo de su corte (Kelvin, 27/11) ----------
  // Kelvin o la operadora citan el "corte hasta aqui" del cobrador y escriben "recibido 4100" (o solo "recibido" = el total del
  // corte). Se anota la entrega a nombre de ESE cobrador y se dice cuanto queda debiendo (lo cobrado menos lo entregado).
  real = (MODO === 'real') && grupo.publicar === true;
  const quienRecibe = fila.autor_rol === 'kelvin' ? 'Kelvin' : fila.autor_rol === 'operadora' ? 'la operadora' : (String(datos.autor_nombre || '').trim() || 'un operador');
  if (!CORTE || CORTE.error || !CORTE.cobrador){
    const aviso = '⚠️ ' + quienRecibe + ' escribió "recibido" en ' + (grupo.nombre || 'un banco') + ', pero no encontré el corte que citó'
      + (CORTE && CORTE.error ? ' (¿ya está creada la vista caja_consulta en Supabase? sql/mayor_caja_recibido.sql)' : ': hay que citar el mensaje "corte hasta aquí" del cobrador') + '.';
    envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
  } else {
    // el monto que escribio ("recibido 4.100" / "recibido 4100,50"); si no escribio ninguno, es el total del corte
    const s = (String(fila.texto || '').match(/\d[\d.,]*/) || [''])[0].replace(/[.,]+$/, '');
    const u = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    const escrito = !s ? null : (u === -1 ? parseFloat(s) : (s.length - u - 1 === 3 ? parseFloat(s.replace(/[.,]/g, '')) : parseFloat(s.slice(0, u).replace(/[.,]/g, '') + '.' + s.slice(u + 1))));
    const total = Math.round((Number(CORTE.total_usd) || 0) * 100) / 100;
    const monto = Math.round(((escrito > 0) ? escrito : total) * 100) / 100;
    const cobrador = String(CORTE.cobrador_nombre || '').trim() || 'el cobrador';
    if (!(monto > 0)){
      const aviso = '⚠️ ' + quienRecibe + ' escribió "recibido" para el corte de ' + cobrador + ', pero ese corte era de 0$ y no dijo cuánto recibió.';
      envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
    } else {
      const debe = Math.round(((Number(CORTE.debe_entregar) || 0) - monto) * 100) / 100;
      const texto = '💵 Recibido de ' + cobrador + ': ' + fmt2(monto) + '$' + (Math.abs(monto - total) > 0.5 ? ' (el corte era de ' + fmt2(total) + '$)' : '') + '. '
        + (debe > 0.5 ? 'Queda debiendo ' + fmt2(debe) + '$.' : debe < -0.5 ? 'Entregó ' + fmt2(-debe) + '$ de más.' : 'Queda en cero.');
      envios.push({ etapa: 'banco', tipo: 'texto', jid: grupo.grupo_jid, texto, citar: fila.mensaje_id, vista: '➡️ en ' + (grupo.nombre || 'el grupo') + ' (citando el "recibido" de ' + quienRecibe + '): "' + texto + '"' });
      entregas.push({ fecha: fila.fecha_mensaje || new Date().toISOString(), cobrador: CORTE.cobrador, cobrador_nombre: CORTE.cobrador_nombre || null, monto_usd: monto,
                      nota: 'recibido por ' + quienRecibe + ' (corte de ' + fmt2(total) + '$)', mensaje_id: fila.mensaje_id });
    }
  }
} else if (motivoHF === 'entrega_cobros'){
  // ---------- ENTREGA A PROVEEDOR / JK EN COBROS ("Entrega a marcelo 11770", Kelvin 16/12) ----------
  // Se anota en entregas_cobradores (como entrega JK / proveedor) sin mandar ruido al grupo;
  // en vigilancia_rst_mayor queda como "COBROS ENTREGA -monto$" para restar en COBROS y salir aparte en "Menos entregas".
  const ec = entregaEnCobros(grupo, fila);
  if (ec){
    entregas.push({ fecha: fila.fecha_mensaje || new Date().toISOString(), cobrador: 'entrega_jk',
                    cobrador_nombre: ('Entrega a ' + ec.destinatario).slice(0, 60), monto_usd: ec.monto,
                    nota: 'COBROS: ' + ec.nota, mensaje_id: fila.mensaje_id });
    envios.push({ etapa: 'ensayo', tipo: 'texto', jid: GRUPO_AVISOS, soloEnsayo: true, texto: '',
                  vista: '📦 Entrega en COBROS anotada en Supabase: ' + ec.destinatario + ' (' + fmt2(ec.monto) + '$)' });
  }
} else if (motivoHF === 'suma_cobrador' && grupo.tipo === 'destino'){
  // ---------- LA SUMA DEL COBRADOR ("1.490$ ✅🚛"): se compara con la del bot (Kelvin, 10/12) ----------
  // Solo avisa en el grupo de avisos si NO cuadra. Al cobrador no se le dice nada.
  real = (MODO === 'real') && grupo.publicar === true;
  const suma = sumaDelCobrador(grupo, fila), ts = tDe(fila) || Date.now(), yo = ult9(fila.autor_numero);
  const quien = String(datos.autor_nombre || '').trim() || 'El cobrador';
  const filas = filasBanco();
  const esSuma = r => sumaDelCobrador(grupo, r) !== null;
  // el ultimo "corte" / "cierre del dia" del grupo antes de esta suma (de hace menos de 20 min) y lo que anoto el bot de el
  const marca = filas.filter(r => (esCorte(grupo, r) || esCierreDia(grupo, r)) && tDe(r) <= ts && ts - tDe(r) <= 20 * 60000).sort((a, b) => tDe(b) - tDe(a))[0];
  const eM = marca ? cortesBot.find(x => x.mensaje_id === marca.mensaje_id) : null;
  let av = '';
  if (suma !== null && eM && eM.tipo === 'cierre'){
    // el CIERRE: su suma = todo lo cobrado hoy. Vale la 1ra suma despues del cierre (y ninguna si ya se comparo la que escribio antes
    // de pedirlo). Si el cierre lo pidio Kelvin o la operadora, vale la de cualquier cobrador.
    const vale = r => eM.equipo || ult9(r.autor_numero) === eM.autor;
    const otra = filas.some(r => r.mensaje_id !== marca.mensaje_id && vale(r) && esSuma(r) && tDe(r) >= tDe(marca) && tDe(r) < ts);
    if (vale(fila) && !otra && !eM.yaComparado) av = avisoSumas('El cierre del día de ' + eM.banco, eM.total, eM.detalle, suma, quien);
  } else if (suma !== null && eM && eM.autor === yo){
    // el CORTE: los "corte" de este cobrador desde su ultima suma (si pidio dos seguidos, su suma es la de los dos)
    const previa = filas.filter(r => ult9(r.autor_numero) === yo && esSuma(r) && tDe(r) < ts).sort((a, b) => tDe(b) - tDe(a))[0];
    const desde = previa ? tDe(previa) : 0;
    const es = filas.filter(r => esCorte(grupo, r) && ult9(r.autor_numero) === yo && tDe(r) >= desde && tDe(r) <= ts && ts - tDe(r) <= 30 * 60000)
                    .map(r => cortesBot.find(x => x.mensaje_id === r.mensaje_id));
    if (es.length && es.every(Boolean)){
      es.sort((a, b) => a.t - b.t);
      let bot = Math.round(es.reduce((a, x) => a + (Number(x.total) || 0), 0) * 100) / 100;
      let detalle = es.length > 1 ? es.length + ' cortes: ' + es.map(x => fmt2(x.total) + '$').join(' + ') : (es[0].detalle || '');
      // un corte de SOLO GASTOS ("-5$"): el cobrador los resta de su corte anterior ("3.620$" y despues "3.615$")
      if (bot <= 0 && es.some(x => x.n > 0)){
        const ant = cortesBot.filter(x => x.tipo === 'corte' && x.autor === yo && x.t < es[0].t && x.dia === es[0].dia && x.total > 0).sort((a, b) => b.t - a.t)[0];
        if (ant){ detalle = 'corte anterior ' + fmt2(ant.total) + '$ ' + (bot < 0 ? '- ' : '+ ') + fmt2(Math.abs(bot)) + '$ de gastos'; bot = Math.round((ant.total + bot) * 100) / 100; }
      }
      av = avisoSumas('El corte de ' + es[es.length - 1].banco + ' (' + es.map(x => x.hora).join(' y ') + ')', bot, detalle, suma, quien);
    }
  }
  if (av) envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: av, vista: av });
} else if (grupo.tipo === 'destino' && fila.tipo === 'captura'){
  // ---------- FOTO DE RST EN GRUPO DE BANCO (ej. Pacifico, Bolivares Efectivo): leer monto con IA y anotar en vigilancia ----------
  // Solo si la IA leyo un monto en USD (> 0) de un RST o comprobante; asi cuando el cobrador reacciona ✅ suma en el corte/reporte.
  const tipoF = String((FOTO && FOTO.tipo) || '').toLowerCase();
  const monF = String((FOTO && FOTO.moneda) || 'USD').toUpperCase();
  const montoF = Number(FOTO && FOTO.monto);
  if (!FOTO || (tipoF !== 'rst' && tipoF !== 'comprobante') || !(montoF > 0) || (monF && monF !== 'USD' && monF !== 'USDT')) return [];
  const monto = Math.round(montoF * 100) / 100;
  const gNorm = quitar(grupo.nombre);
  const bancoM = gNorm.match(/\b(pichincha|guayaquil|produbanco|pacifico|jep|bolivariano|solidario|austro|internacional|bolivares|cobros)\b/);
  const banco = bancoM ? bancoM[1] : gNorm.split(/\s+/)[0] || 'banco';
  const recibido = fila.fecha_mensaje || new Date().toISOString();
  const tieneVig = ['pichincha', 'pacifico', 'guayaquil', 'produbanco', 'bolivariano', 'jep'].indexOf(banco) !== -1;
  const resumen = String(grupo.nombre || banco).toUpperCase() + ' ' + fmt2(monto) + '$ (foto)';
  const vista = '📷 Foto RST leída en ' + String(grupo.nombre || banco).toUpperCase() + ': *' + fmt2(monto) + '$* (anotada para el reporte/corte al marcar ✅).';
  envios.push({ etapa: 'foto_banco', soloEnsayo: true, tipo: 'texto', jid: GRUPO_AVISOS, texto: vista, vista,
                vigila: { banco, recibido, resumen, mensaje_id_fijo: fila.mensaje_id, grupo_jid: grupo.grupo_jid, sinAlerta: !tieneVig, origen: 'manual' } });
} else if (grupo.tipo === 'destino' && (Array.isArray(datos.registros) ? datos.registros : []).some(r => r.tipo === 'rst' && r.datos && r.datos.otro_banco)){
  // ---------- un RST de OTRO banco pegado en el grupo de un banco (03/12) ----------
  const r0 = datos.registros.find(r => r.tipo === 'rst' && r.datos && r.datos.otro_banco);
  const quienPega = String(datos.autor_nombre || '').trim() || (fila.autor_rol === 'kelvin' ? 'Kelvin' : fila.autor_rol === 'operadora' ? 'la operadora' : 'alguien');
  const debeIr = (r0.datos && r0.datos.destino_sugerido) || String(r0.banco || '').toUpperCase();
  const aviso = '⚠️ En ' + String(grupo.nombre || '').toUpperCase() + ' ' + quienPega + ' pegó un RST de ' + (r0.banco || 'otro banco') + (r0.monto_usd > 0 ? ' (' + fmt2(r0.monto_usd) + '$)' : '')
    + ' a las ' + horaEcu(fila.fecha_mensaje) + '. ¿Va en ese grupo? Debería ir en ' + debeIr + '.';
  envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: aviso, vista: aviso });
} else if (grupo.tipo === 'destino' && !pub && datos.cita_id
           && (pideTemporal(fila.texto) || /verific|verifiq|correg|corrij|\bdan(o|ado)\b|salio dan|se dano/.test(quitar(fila.texto)))){
  // ---------- ENSAYO: el banco le contesta a un RST que paso el equipo (08/12) ----------
  // (sin publicacion del bot = lo paso el equipo, de un grupo en ensayo: tambien con el workflow en modo real, 10/12)
  // En ensayo el bot no publico nada, asi que no sabe de que cliente es; pero se muestra en avisos lo que haria en REAL. Caso real:
  // el cobrador de SOLIDARIO pidio el segundo codigo por AUDIO citando el RST de Tomas, y nadie lo vio en las vistas previas.
  const t = quitar(fila.texto);
  const temporal = pideTemporal(fila.texto);
  const danado = !temporal && /\bdan(o|ado)\b|salio dan|se dano/.test(t);
  const citado = (() => { try {
    const m = (ent.data && ent.data.message) || {}, d = (m.ephemeralMessage && m.ephemeralMessage.message) || m;
    const k = Object.keys(d).find(x => d[x] && d[x].contextInfo && d[x].contextInfo.quotedMessage);
    const q = (k && d[k].contextInfo.quotedMessage) || (ent.data.contextInfo && ent.data.contextInfo.quotedMessage) || {};
    return String(q.conversation || (q.extendedTextMessage && q.extendedTextMessage.text) || (q.imageMessage && q.imageMessage.caption) || '').trim();
  } catch(e){ return ''; } })();
  const quien = String(datos.autor_nombre || '').trim() || 'El cobrador';
  const queHaria = temporal ? 'pide la clave temporal / el segundo código. En REAL el bot se la pediría al cliente, citando su RST: "' + TEXTO_TEMP_CLIENTE + '"'
                 : danado ? 'dice que el código se dañó. En REAL el bot le diría al cliente: "' + TEXTO_CLIENTE_DANADO + '"'
                 : 'pide verificar / corregir. En REAL el bot le diría al cliente: "' + TEXTO_CLIENTE_VERIFICAR + '"';
  const vista = '🏦 ' + quien + ' respondió' + (citado ? ' a:\n(' + citado.split('\n').filter(l => l.trim()).slice(0, 4).join(' / ') + ')' : '')
              + (datos.audio ? '\n🎤 por AUDIO: "' + String(fila.texto).slice(0, 200) + '"' : '') + '\n\n➡️ ' + queHaria;
  envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: vista, vista });
} else if (grupo.tipo === 'destino' && pub && pub.cliente_jid && datos.cita_id){
  // ---------- el banco responde a UNA publicacion nuestra ----------
  // (solo existe si el bot publico de verdad; si el modo volvio a 'ensayo', no se manda nada)
  if (MODO !== 'real') return [];
  real = true;
  grupoDestinoFila = pub.destino || '';                 // la fila del cliente conserva el grupo al que se publico
  const t = quitar(fila.texto);
  if (pub.jep === 'solicitud'){
    // ---------- el cobrador de JEP contesta nuestro pedido: ya llego al cajero ----------
    if (!cobradorListo(fila.texto)) return [];
    envios.push({ etapa: 'banco', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_JEP_LISTO_GRUPO, citar: fila.mensaje_id, vista: '' });
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: pub.cliente_jid, texto: TEXTO_JEP_LISTO_CLIENTE, citar: pub.id_msg_cliente, vista: '',
                  redisSet: [{ clave: 'jepPend:' + pub.cliente_jid, valor: JSON.stringify({ estado: 'en_cajero', id_msg_cliente: pub.id_msg_cliente, fila_id: pub.fila_id, cliente_nombre: pub.cliente_nombre }), ttl: 30 * 60 }] });
    estadoFila = 'jep_en_cajero';
  } else if (quitar(pub.banco) === 'solidario' && pideTemporal(fila.texto)){
    // ---------- Solidario: el cobrador esta frente al cajero y el banco le mando una clave TEMPORAL al cliente ----------
    // (protocolo, seccion 9): se la pedimos al cliente, citando su RST. Cuando la mande, "Decidir Publicacion" se la lleva al grupo.
    envios.push({ etapa: 'banco', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_TEMP_GRUPO, citar: fila.mensaje_id, vista: '' });
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: pub.cliente_jid, texto: TEXTO_TEMP_CLIENTE, citar: pub.id_msg_cliente, vista: '',
                  redisSet: [{ clave: 'solPend:' + pub.cliente_jid, valor: JSON.stringify({ estado: 'pide_temporal', id_pub: datos.cita_id, grupo_jid: grupo.grupo_jid, id_msg_cliente: pub.id_msg_cliente, fila_id: pub.fila_id, cliente_nombre: pub.cliente_nombre }), ttl: 15 * 60 }] });
    estadoFila = 'temporal_pedido';
  } else {
    const danado = /\bdan(o|ado)\b|salio dan|se dano/.test(t);
    const verificar = !danado && /verific|verifiq|correg|corrij/.test(t);
    if (!danado && !verificar) return [];
    // ---------- ¿ES EL CAJERO Y NO EL CODIGO? (Kelvin, 21/12) ----------
    // El 21/12 GUAYAQUIL devolvio 4 RST seguidos en 6 minutos y los clientes juraban que sus datos estaban bien. Desde el 2do RST DISTINTO
    // con "Verificar" en 10 minutos en el mismo grupo, al cliente no se le pide nada todavia (ni sale su abono del saldo): se le dice al
    // cobrador que pruebe en otro cajero y se avisa a Kelvin. Si el cobrador vuelve a citar ESE mismo RST con "Verificar", sigue lo normal.
    // (No en COBRAR MAÑANA: ahi hay RST de varios bancos.)
    if (verificar && !/manana/.test(quitar(grupo.nombre))){
      const ahoraV = Date.parse(fila.fecha_mensaje) || Date.now();
      let previos = [];
      try { previos = $('Retiros Recientes').all().map(i => i.json).filter(r => r && r.id && r.mensaje_id !== fila.mensaje_id).map(r => {
              let d = r.datos; if (typeof d === 'string'){ try { d = JSON.parse(d); } catch(e){ d = {}; } }
              return { cita: String((d && d.cita_id) || ''), t: quitar(r.texto), min: (ahoraV - (Date.parse(r.fecha_mensaje) || 0)) / 60000 }; })
            .filter(x => x.cita && x.min >= -1 && /verific|verifiq|correg|corrij/.test(x.t) && !/\bdan(o|ado)\b|salio dan|se dano/.test(x.t)); } catch(e){ previos = []; }
      const insiste = previos.some(x => x.cita === String(datos.cita_id));
      const otros = new Set(previos.filter(x => x.min <= VENTANA_CAJERO_MIN && x.cita !== String(datos.cita_id)).map(x => x.cita));
      if (!insiste && otros.size >= 1){
        const donde = String(grupo.nombre || '').toUpperCase();
        const avisoC = '🏧 ¿Cajero dañado? En ' + donde + ' van ' + (otros.size + 1) + ' RST devueltos con "Verificar" en ' + VENTANA_CAJERO_MIN + ' min.\n'
          + 'Al de ' + (pub.cliente_nombre || 'este cliente') + ' NO le pedí corregir todavía: le dije al cobrador que lo pruebe en otro cajero.\n'
          + 'Si el código sí está malo, citen ese RST otra vez en ' + donde + ' con "Verificar" y se lo pido al cliente.';
        envios.push({ etapa: 'banco', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_BANCO_CAJERO, citar: fila.mensaje_id, vista: '' });
        envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: avisoC, vista: avisoC });
        estadoFila = 'publicado';
      }
    }
    const esCajero = envios.some(e => e.texto === TEXTO_BANCO_CAJERO);
    if (!esCajero){
    if (verificar) envios.push({ etapa: 'banco', tipo: 'texto', jid: grupo.grupo_jid, texto: TEXTO_BANCO_VERIFICAR, citar: fila.mensaje_id, vista: '' });
    const textoCliente = verificar ? TEXTO_CLIENTE_VERIFICAR : TEXTO_CLIENTE_DANADO;
    envios.push({ etapa: 'cliente', tipo: 'texto', jid: pub.cliente_jid, texto: textoCliente, citar: pub.id_msg_cliente, vista: '' });
    // (Kelvin, 21/12) desde que el cobrador pide corregirlo, ese retiro queda anulado: su abono sale del saldo y cuenta solo el que mande
    // corregido (antes sumaban los dos). Solo si el mensaje traia UN retiro: la anulacion es por mensaje.
    // Con "se dañó" igual (Kelvin: "sí, sácalo"): ese codigo no se cobro y el cliente tiene que generar otro.
    if (pub.n_retiros === 1 && pub.id_msg_cliente) anulaciones.push({ grupo_jid: pub.cliente_jid, mensaje_id: String(pub.id_msg_cliente) });
    estadoFila = verificar ? 'verificar' : 'danado';
    }
  }
}

// ---------- SALUDO (Kelvin, 21/12: "el bot debe ser amable y educado, igual que el del detal") ----------
// Si el cliente saluda, el bot le devuelve el saludo UNA vez:
//   - si en este mismo mensaje el bot tambien le contesta algo, el saludo va delante: "Buenas tardes 👋 Para procesar su RST...";
//   - si no, va solo: "Buenas tardes 👋" (y "¿En que puedo ayudarle hoy?" si solo saludo y no hay nada en curso con el).
// Si saluda DESPUES de que el bot le contesto (manda la foto y luego "Buenas tardes"), el saludo sale despues ("o viceversa").
// Si ya habia saludado en las ultimas 2 horas no se repite. Nunca a Kelvin ni a la operadora, ni a los proveedores.
{
  const delClienteS = fila.autor_rol === 'cliente' || fila.autor_rol === 'operador_extra';
  const tipoSaludo = (grupo.tipo === 'cliente' && delClienteS && grupo.proveedor !== true) ? saludoDelCliente(fila.texto) : '';
  if (tipoSaludo && !recientesDelCliente(120).some(r => saludoDelCliente(r.texto))){
    const hEc = new Date(Date.now() - 5 * 3600000).getUTCHours();   // hora de Ecuador
    const kS = tipoSaludo !== 'hola' ? tipoSaludo : (hEc < 5 ? 'noches' : hEc < 12 ? 'dias' : hEc < 19 ? 'tardes' : 'noches');
    const saludoS = { dias: 'Buenos días', tardes: 'Buenas tardes', noches: 'Buenas noches' }[kS] + ' 👋' + (preguntaComoEsta(fila.texto) ? ' Bien, gracias 🙏' : '');
    const primeroS = envios.find(e => e.etapa === 'cliente' && e.tipo === 'texto' && e.jid === grupo.grupo_jid && !e.soloEnsayo && e.texto);
    if (primeroS){
      const antes = String(primeroS.texto);
      primeroS.texto = saludoS + ' ' + antes;
      if (primeroS.vista) primeroS.vista = String(primeroS.vista).split(antes).join(primeroS.texto);
    } else {
      const txtS = String(fila.texto || '');
      const soloSaluda = txtS.length <= 60 && !/\d/.test(txtS) && !/[?¿]/.test(txtS.replace(/c[oó]mo\s+(est[aá]n?s?|le\s+va|te\s+va)\s*\??|qu[eé]\s+tal\s*\??/gi, ''));
      const textoS = saludoS + ((soloSaluda && !recientesDelCliente(30).length) ? ' ¿En qué puedo ayudarle hoy?' : '');
      // "Actualizar Fila" corre por cada envio y gana el ultimo: el saludo va al final y hereda la fila y el estado del envio
      // de antes (foto_si, foto_no, anulado...), asi no los cambia. Si el saludo es lo unico, la fila queda 'saludado'.
      const ultimoS = envios.filter(e => !e.soloEnsayo).slice(-1)[0];
      const heredaS = {};
      if (ultimoS){ for (const c of ['fila_id', 'estado_fila', 'grupo_destino']) if (ultimoS[c] !== undefined) heredaS[c] = ultimoS[c]; }
      else heredaS.estado_fila = estadoFila || 'saludado';
      envios.push(Object.assign({ etapa: 'cliente', tipo: 'texto', jid: grupo.grupo_jid, texto: textoS, vista: '➡️ al cliente (saludo): "' + textoS + '"' }, heredaS));
    }
  }
}
if (!envios.length) return [];
// La fila a la que se le anota el estado: la del cliente (en una respuesta del banco, la del RST original;
// en una edicion, la del mensaje que edito, no la de la edicion en si).
// (Cuando el cliente contesta "si" / "no" a la pregunta del banco, es la fila del retiro que se le pregunto.)
const filaDestino = filaEditada || filaPendiente || ((grupo.tipo === 'destino' && pub && pub.fila_id) ? pub.fila_id : filaId);
// El encabezado de la vista previa: el cliente y su grupo; en un grupo de BANCO (un corte), solo el nombre del grupo.
const cabeceraVista = (grupo.tipo === 'destino') ? String(grupo.nombre || 'grupo del banco') : nombre + (grupo.nombre ? ' (' + grupo.nombre + ')' : '');
// AUDIO (08/12): lo que vino por nota de voz se marca en la vista previa con lo que entendio Whisper, para revisar los numeros.
// (en la respuesta del banco ya va dentro del aviso)
const esAudioFila = !!(datos && datos.audio);
const notaAudio = (esAudioFila && !envios.some(e => /🎤/.test(String(e.vista || '')))) ? '🎤 Vino por AUDIO. Lo que entendió: "' + String(fila.texto || '').slice(0, 300) + '" (revisa los números)\n\n' : '';
// En REAL, lo que un CLIENTE dicta por audio (un RST, un pedido) NO sale solo: un codigo mal oido se cobraria mal. Va como vista previa
// y lo pasa el equipo, hasta que Kelvin diga otra cosa.
if (real && esAudioFila && grupo.tipo === 'cliente'){
  const deRetiro = envios.filter(e => (e.etapa === 'banco' || e.etapa === 'cliente') && !e.soloEnsayo);
  for (const e of envios) e.soloEnsayo = true;
  // (Kelvin, 15/12: ya no salen las vistas de ensayo) Un RETIRO dictado por audio lo tiene que pasar el EQUIPO: va como aviso REAL.
  const esRetiroAudio = (Array.isArray(datos.registros) ? datos.registros : []).some(r => r && ['rst', 'rct', 'mixto'].includes(r.tipo)) || deRetiro.some(e => e.etapa === 'banco');
  if (esRetiroAudio){
    const av = '🎤 ' + nombre + ' mandó un retiro por AUDIO: NO lo pasé solo (un código mal oído se cobraría mal). Escuchen el audio en su grupo y pásenlo ustedes.'
             + '\nLo que entendí: "' + String(fila.texto || '').slice(0, 300) + '"' + (deRetiro.length ? '\n\n' + deRetiro.map(e => e.vista).filter(Boolean).join('\n\n') : '');
    envios.push({ etapa: 'aviso', tipo: 'texto', jid: GRUPO_AVISOS, texto: av, vista: av });
  }
}

if (!real){
  // ENSAYO: nada sale a bancos ni a clientes. Una sola vista previa en el grupo de avisos.
  const vista = '🧪 ENSAYO — ' + cabeceraVista + '\n\n' + notaAudio + envios.map(e => e.vista).filter(Boolean).join('\n\n');
  // En una edicion el estado SI se anota aunque sea ensayo: 'verificar' es lo que hace que el reenvio del
  // cliente no se rechace despues como "repetido" (mismo banco y mismo codigo). No se ve desde afuera.
  // Igual 'confirmar_banco' (la pregunta del banco mal escrito) y el 'verificar' de un "no": son los que dicen si el retiro
  // sigue esperando la respuesta. Un "si" en ensayo deja la fila en 'ensayo' (no se publico nada de verdad).
  // (y el 'anulado' de un pedido borrado, 10/12: esa fila ya no debe juntarse con otros pedazos ni contar)
  const anotar = filaEditada || estadoFila === 'confirmar_banco' || (pendiente && respuesta === 'no') || estadoFila === 'anulado';
  // El contador de "sin banco" SI se anota en ensayo: asi la vista previa muestra el recordatorio firme cuando toca.
  const vigFoto = (envios.find(e => e.vigila && e.vigila.mensaje_id_fijo) || {}).vigila;
  // La foto que iria a Captures USDT: en ensayo la vista previa sale CON la foto (la vista va en el pie), para ver que se pasaria (08/12).
  // (si la foto no sale, "Fallo la Cita?" -> "Reenviar sin Cita" manda la vista en texto)
  const conFoto = envios.find(e => e.tipo === 'imagen' && e.base64);
  const fotoVista = conFoto ? { tipo: 'imagen', base64: conFoto.base64, mimetype: conFoto.mimetype, caption: vista.length > 1000 ? vista.slice(0, 997) + '…' : vista, captures: conFoto.captures } : {};
  // (15/12) Lo que el bot NO ENTIENDE (aviso 'siempre', p. ej. PAGO SIN ENTENDER) sale aparte y de verdad aunque el grupo siga en ensayo:
  // las vistas de ensayo ya no salen por WhatsApp ($AVISAR_ENSAYOS) y este aviso es justo lo que Kelvin quiere ver en avisos.
  const siempreEns = envios.filter(e => e.siempre).map(e => ({ json: Object.assign({ fila_id: filaDestino, estado_fila: (anotar ? estadoFila : 'ensayo'), grupo_destino: '' }, e) }));
  return [{ json: Object.assign({ etapa: 'ensayo', tipo: 'texto', jid: GRUPO_AVISOS, texto: vista, fila_id: filaDestino, estado_fila: (anotar ? estadoFila : 'ensayo'), grupo_destino: (filaEditada && grupoDestinoFila) ? grupoDestinoFila : '',
                    vigila: vigFoto || undefined,
                    redisSet: redisSiempre.length ? redisSiempre : undefined, movimientos: nuevos.length ? nuevos : undefined, cortes: cortes.length ? cortes : undefined, entregas: entregas.length ? entregas : undefined, anulaciones: anulaciones.length ? anulaciones : undefined, montosVig: montosVig.length ? montosVig : undefined, consolidadoCobros: consolidadoCobros || undefined }, fotoVista) }].concat(siempreEns);
}
// REAL: los RST salen de verdad, pero los PEDIDOS siguen siendo solo vista previa en el grupo de avisos.
const salida = envios.filter(e => !e.soloEnsayo).map(e => ({ json: Object.assign({ fila_id: filaDestino, estado_fila: estadoFila, grupo_destino: grupoDestinoFila }, e) }));
const soloVista = envios.filter(e => e.soloEnsayo);
if (soloVista.length){
  const vista = '🧪 ENSAYO — ' + cabeceraVista + '\n\n' + notaAudio + soloVista.map(e => e.vista).filter(Boolean).join('\n\n');
  const vigSolo = (soloVista.find(e => e.vigila && e.vigila.mensaje_id_fijo) || {}).vigila;
  salida.push({ json: { etapa: 'ensayo', tipo: 'texto', jid: GRUPO_AVISOS, texto: vista, fila_id: filaDestino, estado_fila: estadoFila || 'ensayo', grupo_destino: grupoDestinoFila, vigila: vigSolo || undefined } });
}
// (despues de armar TODA la salida: un mensaje que solo trae un pedido sale solo con la vista previa, y ahi van tambien)
if (redisSiempre.length && salida.length) salida[0].json.redisSet = (salida[0].json.redisSet || []).concat(redisSiempre);
// los pagos y pedidos de este mensaje se anotan en movimientos_mayor ("Armar Movimientos"), en ensayo y en real
if (nuevos.length && salida.length) salida[0].json.movimientos = nuevos;
// y el corte del cobrador ("Armar Corte" -> "Guardar Corte")
if (cortes.length && salida.length) salida[0].json.cortes = cortes;
// y la entrega del cobrador ("Armar Entrega" -> "Guardar Entrega")
if (entregas.length && salida.length) salida[0].json.entregas = entregas;
// y las anulaciones de movimientos ("Armar Anulacion" -> "Anular Movimiento")
if (anulaciones.length && salida.length) salida[0].json.anulaciones = anulaciones;
// y las publicaciones viejas con "NO COBRAR" (12/12): pasan a 'verificar' en la vigilancia ("Armar No Cobrar" -> "Marcar No Cobrar")
if (noCobrarVig.length && salida.length) salida[0].json.noCobrar = noCobrarVig;
// y los montos citados en grupos de banco (16/12): actualizan resumen en vigilancia_rst_mayor ("Armar Monto Vig" -> "Actualizar Monto Vig")
if (montosVig.length && salida.length) salida[0].json.montosVig = montosVig;
// y el corte/cierre para el resumen consolidado en COBROS tras 5 minutos sin cortes nuevos (16/12; 17/12 era 1 minuto)
if (consolidadoCobros && salida.length) salida[0].json.consolidadoCobros = consolidadoCobros;
return salida;
'@
# --- respuestas al cliente (21/12): mayor_respuestas.js + el lector de CSV y la cuenta del dia del bot del detal, copiados tal cual ---
function Leer-Js($rel){ return ([System.IO.File]::ReadAllText((Join-Path $PSScriptRoot $rel), [System.Text.Encoding]::UTF8)).TrimStart([char]0xFEFF).Replace("`r`n", "`n") }
function Cortar-Js($texto, $ini, $fin, [switch]$sinFin){
  $i = $texto.IndexOf($ini); if($i -lt 0){ throw "No encontre '$ini' en build_ia_atencion.ps1" }
  $j = $texto.IndexOf($fin, $i + $ini.Length); if($j -lt 0){ throw "No encontre el final de '$ini' en build_ia_atencion.ps1" }
  if($sinFin){ return $texto.Substring($i, $j - $i) } else { return $texto.Substring($i, $j + $fin.Length - $i) }
}
$iaTxt = Leer-Js 'build_ia_atencion.ps1'
$parseCsvDetal = Cortar-Js $iaTxt 'function parseCSV(text){' "`n}`n"
$bloqueCuentasDetal = Cortar-Js $iaTxt '// ===== CUENTAS con ROTACION DIARIA' '// ===== PERFIL DEL CLIENTE' -sinFin
$lectorDetal = "$('Consultar Cuentas')"
. (Join-Path $PSScriptRoot 'cierres_jk.ps1')
$bloqueCuentasDetal = $bloqueCuentasDetal.Replace('__CIERRES_JK__', $cierresJs)
if(-not $bloqueCuentasDetal.Contains($lectorDetal) -or $bloqueCuentasDetal -match '__[A-Z_]+__'){ throw 'El bloque de cuentas del detal cambio: revisa build_mayor.ps1' }
$bloqueCuentasDetal = $bloqueCuentasDetal.Replace($lectorDetal, "$('Leer Tasas')")
$soloDisponibilidadJs = (Leer-Js 'disponibilidad_jk.js').TrimEnd()
$disponibilidadJs = $soloDisponibilidadJs + "`n" + (Leer-Js 'saldo_moneda.js').TrimEnd()
$hacePublicarCode = $hacePublicarCode.Replace('__DISPONIBILIDAD__', $disponibilidadJs)
$respuestasJs = $disponibilidadJs + "`n" + (Leer-Js 'mayor_respuestas.js').TrimEnd().Replace('__PARSE_CSV__', $parseCsvDetal).Replace('__BLOQUE_CUENTAS__', $bloqueCuentasDetal)
$decidirPublicacionCode = $decidirPublicacionCode.Replace('__RESPUESTAS_CLIENTE__', $respuestasJs)
if($decidirPublicacionCode -match '__(RESPUESTAS_CLIENTE|PARSE_CSV|BLOQUE_CUENTAS)__' -or $hacePublicarCode.Contains('__DISPONIBILIDAD__')){ throw 'Quedo un marcador de las respuestas al cliente sin reemplazar.' }
$decidirPublicacionCode = $decidirPublicacionCode.Replace('__HORARIO_JK__', $horarioJs).Replace('__PUBLICAR_COMUN__', $publicarJs).Replace('__SI_NO__', $siNoJs)
$decidirPublicacionCode = $decidirPublicacionCode.Replace('__MODO__', $MAYOR_MODO).Replace('__GRUPO_AVISOS__', $GRUPO_AVISOS).Replace('__STICKER_BASE__', $STICKER_BASE)

# ===================== MOTOR DE CALCULO (src/motor.js, el MISMO de la app) =====================
# Los precios de los pedidos a BINANCE / ZELLE salen de aqui (27/11). Igual que en build_ia_atencion.ps1: se le quitan los
# "export" y se inyecta el texto tal cual. Si el motor cambia, hay que volver a construir y desplegar el mayor.
$motorPath = Join-Path $PSScriptRoot 'src\motor.js'
if(-not (Test-Path $motorPath)){ throw "No encontre el motor en $motorPath." }
$motorJs = [System.IO.File]::ReadAllText($motorPath, [System.Text.Encoding]::UTF8)
if($motorJs.Length -gt 0 -and [int][char]$motorJs[0] -eq 0xFEFF){ $motorJs = $motorJs.Substring(1) }
$motorJs = $motorJs -replace '(?m)^export\s+function\s+', 'function '
if($motorJs -match '(?m)^\s*(export|import)\s'){ throw 'src/motor.js tiene import/export que no supe quitar.' }
foreach($obligatoria in @('calcularTasaEnvio','tieneTasaMayorVolumen','tieneTasaMayorRST')){
  if($motorJs -notmatch ('(?m)^function\s+' + $obligatoria + '\b')){ throw "A src/motor.js le falta la funcion '$obligatoria'. El mayor la necesita." }
}
$decidirPublicacionCode = $decidirPublicacionCode.Replace('__MOTOR_JK__', $motorJs)
if($decidirPublicacionCode.Contains('__MOTOR_JK__')){ throw 'Quedo un __MOTOR_JK__ sin reemplazar en Decidir Publicacion.' }

# ===================== PEDIDOS / RST BORRADOS (08/12) =====================
# Caso real (Tomas, 08/12): borro un pedido de Binance 500 y se le siguio contando en el saldo. Kelvin: "decirle al cliente: ese
# pedido que borraste ya fue anotado para despacharte, ¿lo anulamos? Si dice si, que el bot revise en el grupo correspondiente: si
# no fue procesado que lo anule y si ya fue procesado que le envie el comprobante y el sticker de pedido pagado".
# Este nodo junta lo que hace falta para decidir: QUE se borro ("Fila Borrada", o lo guardado en Redis cuando el cliente contesta)
# y si ya aparece pasado en algun grupo de banco / pais ("Rastro en Bancos"), con su comprobante. Siempre sale UN item.
$revisarBorradoCode = @'
__PUBLICAR_COMUN__
__SI_NO__
const fila = $('Decidir').first().json || {};
const grupo = (($('Cuando lo Llama el Bot').first().json) || {}).grupo || {};
const d = fila.datos || {};
const VACIO = [{ json: { caso: '' } }];
if (grupo.tipo !== 'cliente') return VACIO;
const leerJson = x => { if (!x) return null; if (typeof x === 'string'){ try { return JSON.parse(x); } catch(e){ return null; } } return x; };
// (12/12) Donde publico el bot el mensaje editado o borrado: "Armar Mapa" lo anota en Redis (pubCli:<grupo>:<id>) y aqui
// lo lee "Redis Leer Publicacion". Con eso "Cobro de lo Publicado" ve si ya lo cobraron y "Decidir Publicacion" avisa "NO COBRAR".
const pubsRedis = () => { try { const p = leerJson($('Redis Leer Publicacion').first().json.pub); return (p && Array.isArray(p.pubs)) ? p.pubs.filter(x => x && x.grupo_jid) : []; } catch(e){ return []; } };
if (d.editado_id) return [{ json: { caso: '', pubs: pubsRedis() } }];
let caso = '', orig = null;
if (d.borrado_id){
  caso = 'borrado';
  try { orig = $('Fila Borrada').all().map(i => i.json).find(r => r && r.id && String(r.mensaje_id) === String(d.borrado_id)) || null; } catch(e){ orig = null; }
  if (orig) orig = { id: orig.id, mensaje_id: String(orig.mensaje_id), fecha_mensaje: orig.fecha_mensaje, tipo: orig.tipo, texto: String(orig.texto || ''), banco: orig.banco,
                     monto_usd: orig.monto_usd, autor_rol: orig.autor_rol, estado: orig.estado, registros: ((leerJson(orig.datos) || {}).registros) || [],
                     grupo_destino: String(orig.grupo_destino || ''), pubs: pubsRedis() };
} else {
  let p = null;
  try { p = leerJson($('Redis Leer Borrado').first().json.borrado); } catch(e){ p = null; }
  if (!p || p.estado === 'usado' || !p.mensaje_id) return VACIO;
  if (!respuestaSiNo(fila.texto) && !quiereAnularBorrado(fila.texto)) return VACIO;
  caso = 'respuesta'; orig = p;
}
if (!orig) return [{ json: { caso, relevante: false } }];
// Solo importa si lo borrado era un PEDIDO o un RST del CLIENTE (o su operador), de los ultimos 2 dias.
const delCliente = orig.autor_rol === 'cliente' || orig.autor_rol === 'operador_extra';
const edad = Date.now() - (Date.parse(orig.fecha_mensaje) || 0);
const relevante = ['rst', 'rct', 'mixto', 'beneficiario'].includes(orig.tipo) && delCliente && edad <= 2 * 86400000;
if (!relevante) return [{ json: { caso, relevante: false, orig } }];

// ---------- ¿YA SE PASO? ----------
const regs = Array.isArray(orig.registros) ? orig.registros : [];
const esRetiro = orig.tipo !== 'beneficiario';
const pubs = Array.isArray(orig.pubs) ? orig.pubs : [];
// (en la respuesta, "orig" es la pregunta guardada: su estado es 'pregunta' y el de la fila va en estado_fila)
const estadoOrig = String((caso === 'respuesta' ? orig.estado_fila : orig.estado) || '');
// (12/12) Un retiro que el cliente EDITO despues de publicado (o que el banco pidio verificar) ya no vale: al editarlo se aviso
// "NO COBRAR" y se le pidio de nuevo. Borrarlo despues no cambia nada: no se le pregunta (caso Mario E).
if (esRetiro && estadoOrig === 'verificar' && orig.grupo_destino) return [{ json: { caso, relevante: false, yaAvisado: true, orig } }];
// (16/12) Ya ANULADO (lo mando corregido con otro monto y se aviso "NO COBRAR"): borrarlo despues no cambia nada.
if (estadoOrig === 'anulado') return [{ json: { caso, relevante: false, yaAvisado: true, orig } }];
// (15/12) Un retiro que NUNCA quedo completo (le faltaba un dato, pedia el texto, esperaba el "si" del banco) o que el cliente edito
// ANTES de que se publicara: borrarlo es solo una correccion (el cliente lo manda de nuevo bien). No se pregunta "¿Lo anulamos?":
// el reenvio corregido (mismo telefono y monto) se confundia con "ya anotado para cobrarlo" (caso Yola, 15/12 13:14 -> 13:28).
if (esRetiro && !pubs.length && !orig.grupo_destino && (['falta_datos', 'pide_texto', 'confirmar_banco'].includes(estadoOrig) || estadoOrig === 'verificar'))
  return [{ json: { caso, relevante: false, incompleto: true, orig } }];
// Lo publico el PROPIO bot (modo real): eso ya esta en el banco.
const yaPublicado = estadoOrig === 'publicado' || !!orig.grupo_destino || pubs.length > 0;
// Las "huellas" del pedido: los codigos del RST, o los numeros largos (cuenta, cedula, telefono, ID de Binance) y los correos.
const juntar = s => String(s || '').replace(/(\d)[ .\-](?=\d)/g, '$1');
const largos = s => [...juntar(s).matchAll(/\d{7,}/g)].map(m => m[0]);
const correos = s => [...String(s || '').toLowerCase().matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g)].map(m => m[0]);
const codigos = [...new Set(regs.flatMap(r => ((r && r.datos && Array.isArray(r.datos.codigos)) ? r.datos.codigos : []).map(String)).filter(c => c.length >= 4))];
const huellas = esRetiro ? [] : [...new Set(largos(orig.texto).concat(correos(orig.texto)))];
const tieneCodigo = (txt, c) => new RegExp('(?<!\\d)' + c + '(?!\\d)').test(juntar(txt));
const coincide = r => {
  const txt = String(r.texto || '');
  if (esRetiro){
    if (codigos.length) return codigos.every(c => tieneCodigo(txt, c));
    // RCT sin codigo: el telefono (los ultimos 9) y el mismo monto
    const tel = (regs.map(x => x && x.datos && x.datos.telefono).find(Boolean) || '').replace(/\D/g, '').slice(-9);
    return !!tel && juntar(txt).includes(tel) && orig.monto_usd !== null && Number(r.monto_usd) === Number(orig.monto_usd);
  }
  if (!huellas.length) return false;
  const suyas = new Set(largos(txt).concat(correos(txt)));
  return huellas.some(h => suyas.has(h));
};
const destinos = {};
try { for (const it of $('Grupos Destino').all()){ const g = it.json || {}; if (g.grupo_jid) destinos[g.grupo_jid] = String(g.nombre || 'grupo'); } } catch(e){}
let rastro = [];
try { rastro = $('Rastro en Bancos').all().map(i => i.json).filter(r => r && r.id && destinos[r.grupo_jid]); } catch(e){ rastro = []; }
rastro.sort((a, b) => (Date.parse(a.fecha_mensaje) || 0) - (Date.parse(b.fecha_mensaje) || 0));
const encontrado = rastro.find(r => r.tipo !== 'captura' && String(r.mensaje_id) !== orig.mensaje_id && coincide(r)) || null;
let pasado = null, comprobante_id = '';
if (encontrado){
  pasado = { grupo_jid: encontrado.grupo_jid, grupo_nombre: destinos[encontrado.grupo_jid], mensaje_id: String(encontrado.mensaje_id), fecha_mensaje: encontrado.fecha_mensaje };
  // El comprobante: la foto que el equipo puso en ese grupo CITANDO esa publicacion.
  const comp = rastro.find(r => r.tipo === 'captura' && r.grupo_jid === encontrado.grupo_jid && String(((leerJson(r.datos) || {}).cita_id) || '') === pasado.mensaje_id);
  if (comp) comprobante_id = String(comp.mensaje_id);
} else if (yaPublicado && !esRetiro){
  // (12/12: un RETIRO publicado por el bot no cuenta como "ya pasado" mientras no lo cobren: se anula con el "NO COBRAR";
  //  eso lo decide "Decidir Publicacion" con lo que trae "Cobro de lo Publicado")
  pasado = { grupo_jid: '', grupo_nombre: 'el grupo del banco (lo publicó el bot)', mensaje_id: '', fecha_mensaje: '' };
}
// La foto solo se baja cuando se va a usar: al avisar el borrado (vista previa) o cuando el cliente dijo "si".
const usarFoto = caso === 'borrado' || respuestaSiNo(fila.texto) === 'si' || quiereAnularBorrado(fila.texto);
// Un resumen corto de lo borrado, para que el cliente sepa de cual hablamos.
const r0 = regs[0] || {};
const monto = (orig.monto_usd !== null && orig.monto_usd !== undefined) ? orig.monto_usd : r0.monto_usd;
const partes = esRetiro ? [String(r0.banco || orig.banco || 'RST'), (monto !== null && monto !== undefined) ? monto + '$' : ''] : [String(r0.pais || ''), (monto !== null && monto !== undefined) ? monto + '$' : ''];
let resumen = partes.filter(Boolean).join(' ').trim();
if (!resumen || resumen.split(' ').length < 2) resumen = String(orig.texto || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 2).join(' / ').slice(0, 80) || resumen;
return [{ json: { caso, relevante: true, orig, esRetiro, pasado, comprobante_id: usarFoto ? comprobante_id : '', resumen, pubs } }];
'@
$revisarBorradoCode = $revisarBorradoCode.Replace('__PUBLICAR_COMUN__', $publicarJs).Replace('__SI_NO__', $siNoJs)

# ===================== AUDIOS EN LOS GRUPOS (08/12) =====================
# Caso real (Tomas, 08/12): el cobrador de SOLIDARIO contesto el RST con una nota de voz de 10 s (pedia el segundo codigo) y el
# bot no la oyo. Kelvin: "a veces son audios y a veces texto... ponle algo que transcriba porque hay clientes que mandan audios".
# La nota de voz se baja de Evolution, Whisper la pasa a texto y ese texto entra a "Entender Mensaje" como si lo hubieran
# escrito (citando lo mismo que citaba el audio). Asi todo lo que ya entiende el bot por texto (el "segundo codigo" de Solidario,
# "verificar", "se daño", un RST, un pedido) funciona igual por audio.
$ponerTextoAudioCode = @'
const base = $('Cuando lo Llama el Bot').first().json || {};
const copia = JSON.parse(JSON.stringify(base));
let texto = '';
try { texto = String($json.text || '').trim(); } catch(e){}
const m = (copia.data && copia.data.message) || {};
const dentro = (m.ephemeralMessage && m.ephemeralMessage.message) || m;
const audio = dentro.audioMessage || {};
// Sin transcripcion (no se pudo bajar o Whisper fallo): sigue como audio, igual que antes.
if (!texto) return [{ json: base }];
copia.data.message = { extendedTextMessage: { text: texto, contextInfo: audio.contextInfo || undefined } };
copia.data.audio_transcrito = { segundos: audio.seconds || null };
return [{ json: copia }];
'@
$audioABinarioCode = @'
// Convierte el base64 del audio (de Evolution) en un archivo para Whisper (igual que en "Bot JK - Procesar Media").
const b64 = $json.base64;
if (!b64) return [{ json: { sinAudio: true } }];
return [{ json: { mimetype: $json.mimetype || '' }, binary: { data: { data: b64, mimeType: 'audio/ogg', fileName: 'audio.ogg' } } }];
'@

# ===================== PARTE B (27/11): LA FOTO DEL PAGO Y LOS MOVIMIENTOS DEL SALDO =====================
$fotoABinarioCode = @'
// Convierte el base64 de la foto (de Evolution) en binario para que GPT-4o-mini la lea (igual que en "Bot JK - Procesar Media").
const b64 = $json.base64;
if (!b64) return [{ json: { sinImagen: true } }];
return [{ json: { mimetype: $json.mimetype || 'image/jpeg' }, binary: { data: { data: b64, mimeType: $json.mimetype || 'image/jpeg', fileName: 'pago.jpg' } } }];
'@
$PROMPT_LEER_PAGO = @'
Esta imagen la envio un cliente MAYORISTA o el equipo de una casa de cambio de Ecuador (Cambios JK) en un grupo de WhatsApp. Responde SOLO un JSON valido, sin texto extra. Si es un retiro sin tarjeta / codigo de retiro / RST (ej. Banco del Pacifico, Pichincha, Guayaquil, Produbanco, Bolivariano, Solidario, JEP, con monto en dolares y codigo/telefono/cedula): {"tipo": "rst", "monto": <numero con punto decimal, sin simbolos ni separador de miles>, "moneda": "USD", "banco": "<banco>", "codigo": "<codigo si se ve>"}. Si es el comprobante o la captura de un pago, deposito o transferencia que hizo el cliente: {"tipo": "comprobante", "monto": <numero con punto decimal, sin simbolos ni separador de miles>, "moneda": "USD | USDT | VES | COP | PEN | ... (el codigo de la moneda del monto; en Ecuador es USD)", "banco": "<banco desde donde pago o al que deposito>", "fecha": "<fecha>", "referencia": "<numero de referencia o de comprobante>"}. OJO con la moneda del comprobante: es la del PAIS del banco, aunque se vea el simbolo $. Venezuela (Banco de Venezuela, Banesco, Mercantil, Provincial, BNC, Bancamiga, Bicentenario, pago movil) = VES; Chile (BancoEstado, Banco de Chile, BCI, Tenpo, MACH, CuentaRUT) = CLP; Colombia (Bancolombia, Nequi, Daviplata, Davivienda) = COP; Peru (BCP, Interbank, BBVA Peru, Yape, Plin, S/) = PEN; Ecuador (Pichincha, Guayaquil, Produbanco, Pacifico, cooperativas) = USD; Binance o USDT = USDT. En Chile y Colombia el punto separa los miles: "$42.300" es 42300. Si son los datos de una cuenta bancaria o una billetera (un pedido): {"tipo": "cuenta"}. Si es una cedula o un documento de identidad de una persona: {"tipo": "cedula"}. Si es otra cosa: {"tipo": "otra"}. Si un dato no se ve, escribe "no visible".
'@
$armarCorteCode = @'
// El corte que pidio un cobrador ("corte hasta aqui", 27/11): "Decidir Publicacion" lo trae en el campo "cortes". Se guarda en
// cortes_cobradores: el proximo corte de ese cobrador cuenta desde aqui. El mensaje_id es unico: no se guarda dos veces.
const out = [], vistos = new Set();
for (const it of $input.all()){
  for (const c of ((it.json || {}).cortes || [])){
    if (!c || !c.mensaje_id || vistos.has(c.mensaje_id)) continue;
    vistos.add(c.mensaje_id);
    out.push({ json: c });
  }
}
return out;
'@
$armarEntregaCode = @'
// El "recibido" de Kelvin o de la operadora (27/11): "Decidir Publicacion" trae la entrega del cobrador en el campo "entregas".
// Se guarda en entregas_cobradores. El mensaje_id es unico: un mismo "recibido" no se anota dos veces.
const out = [], vistos = new Set();
for (const it of $input.all()){
  for (const e of ((it.json || {}).entregas || [])){
    if (!e || !e.mensaje_id || vistos.has(e.mensaje_id)) continue;
    vistos.add(e.mensaje_id);
    out.push({ json: e });
  }
}
return out;
'@
$armarAnulacionCode = @'
// Anulacion de pagos/pedidos ("no cayo", "reboto", "anular", 01/12): "Decidir Publicacion" trae { grupo_jid, mensaje_id } en "anulaciones".
const out = [], vistos = new Set();
for (const it of $input.all()){
  for (const a of ((it.json || {}).anulaciones || [])){
    if (!a || !a.grupo_jid || !a.mensaje_id) continue;
    const k = a.grupo_jid + '|' + a.mensaje_id;
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push({ json: a });
  }
}
return out;
'@
$armarNoCobrarCode = @'
// (Kelvin, 12/12) Las publicaciones viejas a las que el bot les contesto "NO COBRAR" (el cliente edito o anulo ese retiro):
// "Decidir Publicacion" las trae en "noCobrar" ({ grupo_jid, mensaje_id } del grupo del BANCO). "Marcar No Cobrar" las pasa
// a 'verificar' en vigilancia_rst_mayor (solo si seguian 'pendiente'): asi no suman en el corte ni salen en las alertas.
// Si el cobrador igual le pone ✅ (ya lo habia cobrado), su reaccion lo vuelve a 'cobrado'.
const out = [], vistos = new Set();
for (const it of $input.all()){
  for (const a of ((it.json || {}).noCobrar || [])){
    if (!a || !a.grupo_jid || !a.mensaje_id) continue;
    const k = a.grupo_jid + '|' + a.mensaje_id;
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push({ json: { grupo_jid: a.grupo_jid, mensaje_id: a.mensaje_id } });
  }
}
return out;
'@
$armarMontoVigCode = @'
// (Kelvin, 16/12) Monto citado sobre un RST en un grupo de banco ("300" / "300$"): actualiza resumen en vigilancia_rst_mayor sin tocar el estado de cobro.
const out = [], vistos = new Set();
for (const it of $input.all()){
  for (const m of ((it.json || {}).montosVig || [])){
    if (!m || !m.grupo_jid || !m.mensaje_id || !m.resumen) continue;
    const k = m.grupo_jid + '|' + m.mensaje_id;
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push({ json: { grupo_jid: m.grupo_jid, mensaje_id: m.mensaje_id, resumen: m.resumen } });
  }
}
return out;
'@
$armarConsolidadoCode = @'
// (Kelvin, 16/12) Extrae el corte/cierre de banco para acumularlo en la tanda de COBROS (5 minutos de espera).
// Corre DESPUES de Enviar / Sin Enviar (Ensayo) para que el corte del banco salga al instante y el Wait solo espere el resumen a COBROS.
let items = [];
try { items = $('Decidir Publicacion').all().filter(it => it && it.json); } catch(e){ items = []; }
if (!items.length) items = $input.all();
for (const it of items){
  const c = (it.json || {}).consolidadoCobros;
  if (c && c.cobros_jid && c.banco && c.token) return [{ json: c }];
}
return [];
'@
$agregarTandaCobrosCode = @'
// (Kelvin, 16/12) Acumula los cortes/cierres de bancos hechos en el momento en Redis ("consolidadoCobros:tanda").
// Cada corte nuevo renueva el token: asi solo la ULTIMA ejecucion (5 minutos despues del ultimo corte) envia el resumen a COBROS.
// (17/12) Era 1 minuto: las operadoras hicieron los cortes de a uno por minuto (14:30, 14:31, 14:32, 14:34) y salieron 4 mensajes.
// Kelvin quiere UNO solo con todos los bancos.
const c = $('Armar Consolidado').first().json || {};
let prev = null;
try {
  const raw = ($input.first().json || {}).tanda;
  if (raw) prev = typeof raw === 'string' ? JSON.parse(raw) : raw;
} catch(e){ prev = null; }
const ahora = Date.now();
const vigente = prev && prev.dia === c.dia && prev.tipo === c.tipo && Array.isArray(prev.bancos) && prev.ts && (ahora - prev.ts) < 15 * 60000;
const bancos = vigente ? prev.bancos.slice() : [];
const idx = bancos.findIndex(b => b && b.grupo_jid === c.grupo_jid);
const entrada = { banco: c.banco, grupo_jid: c.grupo_jid, monto: Number(c.monto) || 0, es_cobros: !!c.es_cobros, hora: c.hora, ts: ahora };
if (idx >= 0) bancos[idx] = entrada; else bancos.push(entrada);
const tanda = { dia: c.dia, tipo: c.tipo, cobros_jid: c.cobros_jid, hora: c.hora, ts: ahora, token: c.token, bancos };
return [{ json: { clave: 'consolidadoCobros:tanda', valor: JSON.stringify(tanda), ttl: 3600, token: c.token, cobros_jid: c.cobros_jid, dia: c.dia, tipo: c.tipo } }];
'@
$armarResumenCobrosCode = @'
// (Kelvin, 16/12) Despues de 5 minutos sin cortes nuevos (17/12; antes 1): arma el mensaje consolidado para COBROS
// con cada banco en una linea, menos los gastos de COBROS, y el total neto.
// (Kelvin, 21/12) El resumen de un CORTE no resta las entregas: muestra solo lo de ese corte (el saldo lo da el "Saldo disponible" que
// el bot contesta a cada entrega). A las 7:36 pm salio "Total: -$3,088.75" por eso. El CIERRE del dia si trae "Menos entregas".
const mi = $('Agregar a Tanda Cobros').first().json || {};
let tanda = null;
try {
  const raw = ($('Verificar Tanda Cobros').first().json || {}).tanda;
  if (raw) tanda = typeof raw === 'string' ? JSON.parse(raw) : raw;
} catch(e){ tanda = null; }
if (!tanda || !tanda.token || tanda.token !== mi.token || !Array.isArray(tanda.bancos) || !tanda.bancos.length) return [];

let ultimo = null;
try {
  const rawU = ($('Leer Ultimo Consolidado').first().json || {}).ultimo;
  if (rawU) ultimo = typeof rawU === 'string' ? JSON.parse(rawU) : rawU;
} catch(e){ ultimo = null; }
const mismoDiaU = ultimo && ultimo.dia === tanda.dia;
const yaGastos = new Set(mismoDiaU && Array.isArray(ultimo.gastos_ids) ? ultimo.gastos_ids : []);
const yaEntregas = new Set(mismoDiaU && Array.isArray(ultimo.entregas_ids) ? ultimo.entregas_ids : []);
const yaIngresos = new Set(mismoDiaU && Array.isArray(ultimo.ingresos_ids) ? ultimo.ingresos_ids : []);

const bancos = tanda.bancos.filter(b => b && !b.es_cobros && Number(b.monto) > 0);
const cobrosEnTanda = tanda.bancos.find(b => b && b.es_cobros);

const montoDeResumen = res => {
  const m = String(res || '').match(/(-?\d+(?:\.\d+)?)\$/);
  return m ? parseFloat(m[1]) : 0;
};
let filasCobros = [];
try { filasCobros = $('Leer Gastos Cobros').all().map(i => i.json).filter(r => r && r.mensaje_id && r.resumen); } catch(e){ filasCobros = []; }

let totalGastos = 0, totalEntregas = 0, ingresosCobros = 0;
const gastosUsados = [], entregasUsadas = [], ingresosUsados = [];
for (const r of filasCobros){
  const v = montoDeResumen(r.resumen);
  if (!v) continue;
  const esEnt = /^COBROS\s+ENTREGA\b/i.test(String(r.resumen || ''));
  if (v < 0 && esEnt){
    if (tanda.tipo === 'cierre'){
      totalEntregas += Math.abs(v);
      entregasUsadas.push(r.mensaje_id);
    }
  } else if (v < 0){
    if (tanda.tipo === 'cierre' || !yaGastos.has(r.mensaje_id)){
      totalGastos += Math.abs(v);
      gastosUsados.push(r.mensaje_id);
    }
  } else if (v > 0 && cobrosEnTanda){
    if (tanda.tipo === 'cierre' || !yaIngresos.has(r.mensaje_id)){
      ingresosCobros += v;
      ingresosUsados.push(r.mensaje_id);
    }
  }
}
totalGastos = Math.round(totalGastos * 100) / 100;
totalEntregas = Math.round(totalEntregas * 100) / 100;
ingresosCobros = Math.round(ingresosCobros * 100) / 100;

if (!bancos.length && ingresosCobros <= 0 && totalGastos <= 0 && totalEntregas <= 0) return [];

const fmtUsd = n => Number(Math.abs(Math.round((Number(n) || 0) * 100) / 100)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const titulo = (tanda.tipo === 'cierre' ? 'Cierre del día hasta las ' : 'Corte hasta las ') + (tanda.hora || '');
const lineas = [titulo];
let totalNeto = 0;
for (const b of bancos){
  const m = Math.round((Number(b.monto) || 0) * 100) / 100;
  totalNeto += m;
  lineas.push(b.banco + ': $' + fmtUsd(m));
}
if (ingresosCobros > 0){
  totalNeto += ingresosCobros;
  lineas.push('Cobros: $' + fmtUsd(ingresosCobros));
}
if (totalGastos > 0){
  totalNeto -= totalGastos;
  lineas.push('Menos gastos: -$' + fmtUsd(totalGastos));
}
if (totalEntregas > 0){
  totalNeto -= totalEntregas;
  lineas.push('Menos entregas: -$' + fmtUsd(totalEntregas));
}
totalNeto = Math.round(totalNeto * 100) / 100;
lineas.push('Total: ' + (totalNeto < 0 ? '-$' : '$') + fmtUsd(totalNeto));

const nuevosGastos = Array.from(new Set([...yaGastos, ...gastosUsados]));
const nuevosEntregas = Array.from(new Set([...yaEntregas, ...entregasUsadas]));
const nuevosIngresos = Array.from(new Set([...yaIngresos, ...ingresosUsados]));
return [{
  json: {
    jid: tanda.cobros_jid,
    texto: lineas.join('\n'),
    ultimo_valor: JSON.stringify({ dia: tanda.dia, ts: Date.now(), gastos_ids: nuevosGastos, entregas_ids: nuevosEntregas, ingresos_ids: nuevosIngresos })
  }
}];
'@
$armarMovimientosCode = @'
// Los pagos y pedidos de este mensaje (Parte B, 27/11): "Decidir Publicacion" los trae en el campo "movimientos".
// Uno por fila para "Guardar Movimientos" (movimientos_mayor). La "clave" es unica: si llegara dos veces, no se cuenta dos veces.
const out = [], vistos = new Set();
for (const it of $input.all()){
  for (const m of ((it.json || {}).movimientos || [])){
    if (!m || !m.clave || vistos.has(m.clave)) continue;
    vistos.add(m.clave);
    out.push({ json: m });
  }
}
return out;
'@

# ===================== CODIGO: ARMAR MAPA (Fase 2) =====================
$sinEnviarCode = @'
// (Kelvin, 15/12) Las vistas previas de ENSAYO ya NO salen por WhatsApp (en avisos solo lo real). Se hace como si se hubieran
// mandado, SIN mandar nada, para que sigan las anotaciones de siempre: Redis ("Armar Mapa"), el estado de la fila
// ("Actualizar Fila") y la vigilancia de la foto de un RST en el banco ("Armar Vigilancia"). Para que vuelvan a salir:
// $AVISAR_ENSAYOS = $true en mayor_comun.ps1.
return { json: { key: { id: 'ENSAYO-' + Date.now() + '-' + $itemIndex }, sin_enviar: true } };
'@
$armarMapaCode = @'
// Despues de enviar: de cada publicacion al banco que salio bien se anota "este mensaje del banco corresponde
// a este cliente y a este RST", para poder avisarle al cliente cuando el banco responda "Verificar" o "se dañó".
// Tambien se anota lo que el envio dejaba pendiente (redisSet): el permiso de JEP del cliente ("esperando",
// "en_cajero"...). Todo se guarda con su propio tiempo de vida (ttl, en segundos; por defecto 7 dias).
// (12/12) Y al reves: de cada mensaje del CLIENTE, en que grupo y con que id quedo publicado (pubCli:<grupo>:<id>, 3 dias),
// para contestarle "NO COBRAR" a esa publicacion si el cliente lo edita o lo borra (caso Mario E).
const out = [], porCliente = {};
const entradas = $input.all();
for (let i = 0; i < entradas.length; i++){
  let acc = null;
  try { acc = $('Decidir Publicacion').itemMatching(i).json; } catch(e){ continue; }
  const r = entradas[i].json || {};
  const id = (r.key && r.key.id) || (r.data && r.data.key && r.data.key.id) || '';
  if (!acc || !id || r.error) continue;
  if (acc.mapa) out.push({ json: { clave: 'mayorPub:' + id, valor: JSON.stringify(acc.mapa), ttl: 7 * 24 * 3600 } });
  // (31/12) Lo que se paso a Captures va en su PROPIA clave: con mayorPub, citar ese mensaje se tomaria como la respuesta de un banco.
  if (acc.capturaPub) out.push({ json: { clave: 'capturaPub:' + id, valor: JSON.stringify(acc.capturaPub), ttl: 7 * 24 * 3600 } });
  if (acc.mapa && acc.etapa === 'banco' && acc.mapa.cliente_jid && acc.mapa.id_msg_cliente){
    const k = 'pubCli:' + acc.mapa.cliente_jid + ':' + acc.mapa.id_msg_cliente;
    (porCliente[k] = porCliente[k] || []).push({ grupo_jid: acc.jid, mensaje_id: id, destino: String(acc.mapa.destino || ''), banco: String(acc.mapa.banco || '') });
  }
  for (const s of (acc.redisSet || [])) out.push({ json: { clave: s.clave, valor: s.valor, ttl: s.ttl || 7 * 24 * 3600 } });
  // (16/12) Cada AVISO que sale al grupo de avisos se anota (avisoMayor:<id>, 7 dias): cuando Kelvin lo CITA y escribe lo que el bot
  // debe saber ("paga con RST", "eso era un pago"), el bot principal sabe que es un aviso del mayor y de que cliente/grupo era
  // (workflow "Mayor: aprender de avisos"). Las vistas de ensayo no salen (id ENSAYO-...): esas no se anotan.
  if (acc.jid === GRUPO_AVISOS && !/^ENSAYO-/.test(id)){
    let g = {};
    try { g = ($('Cuando lo Llama el Bot').first().json || {}).grupo || {}; } catch(e){}
    out.push({ json: { clave: 'avisoMayor:' + id, ttl: 7 * 24 * 3600, valor: JSON.stringify({
      grupo_jid: g.grupo_jid || '', grupo_nombre: g.nombre || '', grupo_tipo: g.tipo || '', proveedor: g.proveedor === true,
      fila_id: acc.fila_id || null, etapa: acc.etapa || '', texto: String(acc.texto || acc.caption || '').slice(0, 500) }) } });
  }
}
for (const k of Object.keys(porCliente)) out.push({ json: { clave: k, valor: JSON.stringify({ pubs: porCliente[k] }), ttl: 3 * 24 * 3600 } });
return out;
'@
$armarMapaCode = $armarMapaCode.Replace('GRUPO_AVISOS', "'" + $GRUPO_AVISOS + "'")

# ===================== CODIGO: ENTENDER COBRO (reacciones y emojis sobre los RST) =====================
$entenderCobroCode = @'
// ===== ALERTAS DE VENCIMIENTO: ¿ESTE RST YA SE COBRO? (protocolo_rst_rct.md, seccion 3 caso C y seccion 7) =====
// En los grupos de los bancos el cobrador marca cada RST:
//   - cobrado: cualquier emoji (✅, 👍, 💵...) EXCEPTO la ❌, puesto como REACCION al mensaje o como respuesta que lo cita;
//   - no cobrado: la ❌ (se dañó o hay que verificarlo), o sin ninguna marca.
// Aqui solo se ENTIENDE el cambio; "Marcar Cobro" lo anota en la tabla vigilancia_rst_mayor. Si el mensaje marcado no esta
// vigilado, no pasa nada. Quitar la reaccion (texto vacio) lo devuelve a pendiente.
// Cuando el banco cita un RST con "verificar" (y de paso le pone la ❌), el cliente ya recibe el pedido de corregirlo y el RST queda en
// "verificar": no se le avisa de vencimiento a un codigo que va a ser reemplazado, llegue primero el texto o la ❌.
const entrada = $input.first().json || {};
const grupo = entrada.grupo || {};
const ev = entrada.data || {};
if (grupo.tipo !== 'destino') return [];
const llave = ev.key || {};
function desenvolver(m){
  let x = m || {};
  for (let i = 0; i < 4; i++){
    const dentro = (x.ephemeralMessage || x.viewOnceMessage || x.viewOnceMessageV2 || x.documentWithCaptionMessage || {}).message;
    if (!dentro) break;
    x = dentro;
  }
  return x;
}
const msg = desenvolver(ev.message);
__PUBLICAR_COMUN__
const esX = e => /[❌✖❎🚫⛔]/u.test(String(e || ''));
const grupoJid = String(grupo.grupo_jid || llave.remoteJid || '');
if (!grupoJid) return [];
const enJep = /\bjep\b/.test(quitar(grupo.nombre));
// QUIEN lo marco (el cobrador): su numero y su nombre en WhatsApp. La caja va por cobrador: en un grupo puede haber varios (27/11).
const quienMarca = [llave.participantAlt, llave.participant, llave.remoteJidAlt].map(x => String(x || '')).find(x => /@s\.whatsapp\.net$/.test(x)) || '';
const porNumero = (llave.fromMe === true) ? 'kelvin' : quienMarca.replace(/\D/g, '');
const porNombre = String(ev.pushName || '').slice(0, 60);
// Un "verificar" o "se dañó" ya pidio un RST nuevo: una ❌ o un "pendiente" que llegue DESPUES (en cualquier orden) no lo pisa.
const esPropiaBot = llave.fromMe === true && String(llave.id || '').startsWith('3EB0');
const salida = (mensajeId, cobro, emoji) => [{ json: { grupo_jid: grupoJid, mensaje_id: String(mensajeId), cobro, emoji, soloPendiente: cobro === 'pendiente' || cobro === 'no_cobrado',
                                                      por: porNumero, por_nombre: porNombre, marca_ts: Date.now(),
                                                      debeReaccionar: !esPropiaBot && (cobro === 'cobrado' || cobro === 'no_cobrado') } }];

// 1) Una REACCION al mensaje (lo normal): WhatsApp la manda como un mensaje con reactionMessage; texto vacio = la quito.
if (msg.reactionMessage){
  const r = msg.reactionMessage;
  const objetivo = r.key && r.key.id;
  if (!objetivo) return [];
  const emoji = String(r.text || '').trim();
  // (21/12) La ✅ que pone el PROPIO bot (la mañana, al pasar a su banco un RST que ya se cobro en COBRAR MAÑANA) es solo para que el
  // cobrador la vea: ese cobro ya quedo anotado a nombre de quien lo cobro. Si se anotara, quedaria a nombre de "kelvin". La ❌ del bot si cuenta.
  if (esPropiaBot && emoji && !esX(emoji)) return [];
  return salida(objetivo, !emoji ? 'pendiente' : (esX(emoji) ? 'no_cobrado' : 'cobrado'), emoji);
}

// 2) Una RESPUESTA que cita el RST: solo emojis, "cobrado", o el banco pidiendo verificar / avisando que se dañó.
const texto = String(msg.conversation || (msg.extendedTextMessage && msg.extendedTextMessage.text) || '').trim();
const ctx = ev.contextInfo || (msg.extendedTextMessage && msg.extendedTextMessage.contextInfo) || {};
const cita = ctx.stanzaId ? String(ctx.stanzaId) : '';
if (!texto || !cita) return [];
const t = quitar(texto);
const soloEmoji = !/[\p{L}\p{N}]/u.test(texto) && /\p{Extended_Pictographic}/u.test(texto);
let cobro = '';
if (soloEmoji) cobro = esX(texto) ? 'no_cobrado' : 'cobrado';
else if (/\b(cobrad[oa]s?|cobre|pagad[oa]s?|retirad[oa]s?)\b/.test(t) && !/\bno\b/.test(t)) cobro = 'cobrado';
// En el grupo de JEP, el cobrador que contesta nuestro PEDIDO ("listo, ya estoy aca") lo deja atendido: ya no hay que avisar en 30 minutos.
else if (enJep && cobradorListo(texto)) cobro = 'cobrado';
else if (/\bdan(o|ado)\b|salio dan|se dano/.test(t)) cobro = 'danado';
else if (/verific|verifiq|correg|corrij/.test(t)) cobro = 'verificar';
if (!cobro) return [];
return salida(cita, cobro, soloEmoji ? texto.slice(0, 16) : '');
'@
$entenderCobroCode = $entenderCobroCode.Replace('__PUBLICAR_COMUN__', $publicarJs)

# ===================== CODIGO: SALDO DISPONIBLE (21/12) =====================
$entregaAnotadaCode = @'
// (Kelvin, 21/12) El cobrador compara el corte, entrega el efectivo y despues escribe la entrega en COBROS ("-7000$ Entregado Juan" ✅).
// Cuando esa entrega queda ANOTADA con su ✅ (por la reaccion, por el reintento o por el ✅ escrito en el mensaje), el bot contesta
// el "Saldo disponible". Aqui solo se mira si la fila que se acaba de anotar es una entrega de HOY; lo demas no sigue.
const MODO = '__MODO__';
const grupo = ($('Cuando lo Llama el Bot').first().json || {}).grupo || {};
if (MODO !== 'real' || grupo.publicar !== true) return [];
const r = ($input.first() || {}).json || {};
if (!r.id || !r.mensaje_id || !r.grupo_jid || r.cobro !== 'cobrado' || !/^COBROS\s+ENTREGA\b/i.test(String(r.resumen || ''))) return [];
const diaDe = ms => new Date(ms - 5 * 3600000).toISOString().slice(0, 10);
const t = Date.parse(r.recibido_en || '');
if (!(t > 0) || diaDe(t) !== diaDe(Date.now())) return [];
return [{ json: { jid: String(r.grupo_jid), mensaje_id: String(r.mensaje_id), desde: diaDe(t) + 'T05:00:00.000Z', clave: 'saldoEntrega:' + r.mensaje_id } }];
'@
$armarSaldoCode = @'
// (Kelvin, 21/12) SALDO DISPONIBLE = los cortes de hoy de TODOS los grupos (bancos, bolivares, COBROS) - las entregas de hoy.
//   - Un corte cuenta por lo que dio (cortes_cobradores). Lo cobrado despues del ultimo corte solo cuenta si ya pidieron el CIERRE de ese grupo.
//   - Los gastos que todavia no entraron en un corte se restan (ese efectivo ya no esta).
//   - Las entregas cuentan solo con su ✅, igual que en el resumen de todos los bancos.
__PUBLICAR_COMUN__
__SI_NO__
const E = $('Entrega Anotada').first().json;
// la misma entrega puede recibir varios ✅: se contesta una sola vez
const veces = Number(($('Contar Saldo').first().json || {})[E.clave]);
if (veces > 1) return [];
const filasDe = n => $(n).all().map(i => i.json || {});
const cortes = filasDe('Cortes de Hoy'), cobrados = filasDe('Cobrado de Hoy'), cierres = filasDe('Cierres de Hoy'), grupos = filasDe('Nombres de Grupos');
if ([cortes, cobrados, cierres].some(l => l.some(r => r.error)))
  return [{ json: { jid: '__GRUPO_AVISOS__', texto: '⚠️ Anotaron una entrega en COBROS, pero no pude sacar el saldo disponible (no pude leer los cortes en Supabase).' } }];
const r2 = x => Math.round(x * 100) / 100;
const fmt = v => (Number.isInteger(r2(v)) ? String(r2(v)) : r2(v).toFixed(2)) + '$';
const ms = x => Date.parse(x || '') || 0;
const montoDe = res => { const m = String(res || '').match(/(-?\d+(?:\.\d+)?)\s*\$/), v = m ? parseFloat(m[1]) : 0; return Math.abs(v) > 100000 ? 0 : v; };
const G = new Map();
const de = jid => { if (!G.has(jid)) G.set(jid, { total: 0, ultimo: 0, cierre: 0 }); return G.get(jid); };
for (const c of cortes){ if (!c.grupo_jid) continue; const g = de(c.grupo_jid); g.total = r2(g.total + (Number(c.total_usd) || 0)); g.ultimo = Math.max(g.ultimo, ms(c.hasta)); }
for (const f of cierres){ if (f.grupo_jid && esCierreDia({ tipo: 'destino' }, f)){ const g = de(f.grupo_jid); g.cierre = Math.max(g.cierre, ms(f.fecha_mensaje)); } }
let entregado = 0, nEnt = 0, gastos = 0;
for (const r of cobrados){
  const v = montoDe(r.resumen);
  if (!v || !r.grupo_jid || r.cobro !== 'cobrado') continue;
  if (/^COBROS\s+ENTREGA\b/i.test(String(r.resumen))){ if (ms(r.recibido_en) >= ms(E.desde)){ entregado = r2(entregado + Math.abs(v)); nEnt++; } continue; }
  const g = G.get(r.grupo_jid), t = ms(r.cobro_en);
  if (g && t <= g.ultimo) continue;                                   // ya esta en un corte
  if (g && t <= g.cierre) g.total = r2(g.total + v);                  // entro en el cierre del dia
  else if (v < 0 && (g || r.grupo_jid === E.jid)) gastos = r2(gastos - v);
}
const nombre = jid => nombreBancoBonito((grupos.find(x => x.grupo_jid === jid) || {}).nombre || (jid === E.jid ? 'COBROS' : ''));
const lista = [...G.entries()].map(([jid, g]) => ({ nombre: nombre(jid), total: g.total, cobros: jid === E.jid })).filter(x => x.total)
                              .sort((a, b) => (a.cobros - b.cobros) || (b.total - a.total));
const total = r2(lista.reduce((a, x) => a + x.total, 0)), saldo = r2(total - gastos - entregado);
const ls = [saldo < -0.5 ? '⚠️ *Saldo disponible: ' + fmt(saldo) + '* (se entregó ' + fmt(-saldo) + ' de más que los cortes)'
          : saldo <= 0.5 ? '💰 *Saldo disponible: 0$* ✅ todo entregado' : '💰 *Saldo disponible: ' + fmt(saldo) + '*', '',
            'Cortes de hoy: ' + fmt(total)];
for (const x of lista) ls.push('• ' + x.nombre + ': ' + fmt(x.total));
if (gastos) ls.push('Gastos sin cortar: -' + fmt(gastos));
ls.push('Entregas de hoy: -' + fmt(entregado) + ' (' + nEnt + ')');
return [{ json: { jid: E.jid, texto: ls.join('\n'), citar: E.mensaje_id } }];
'@
$entregaAnotadaCode = $entregaAnotadaCode.Replace('__MODO__', $MAYOR_MODO)
$armarSaldoCode = $armarSaldoCode.Replace('__PUBLICAR_COMUN__', $publicarJs).Replace('__SI_NO__', $siNoJs).Replace('__GRUPO_AVISOS__', $GRUPO_AVISOS)

# ===================== CODIGO: DECIDIR REACCION AL CLIENTE (tras esperar 1 min, 15/12) =====================
$decidirReaccionClienteCode = @'
// Tras esperar 1 minuto desde que el cobrador marco un RST en el banco:
// verifica como quedo la fila en vigilancia_rst_mayor (por si corrigio o quito el emoji)
// y si era una publicacion del bot para un grupo con publicar=true, reacciona ✅ o ❌ al mensaje original del cliente.
const cobroOrig = ($('Entender Cobro').first() || {}).json || {};
let pub = null;
try {
  const raw = ($('Leer Pub Cobro').first() || {}).json.pub;
  if (raw) pub = (typeof raw === 'string') ? JSON.parse(raw) : raw;
} catch(e){ pub = null; }
if (!pub || !pub.cliente_jid || !pub.id_msg_cliente || pub.jep === 'solicitud' || pub.publicar !== true) return [];

let vig = null;
try {
  const filas = $('Verificar Cobro Actual').all().map(i => i.json).filter(r => r && r.mensaje_id && !r.error);
  vig = filas[0] || null;
} catch(e){ vig = null; }
if (!vig || !vig.cobro || vig.cobro === 'pendiente') return [];

// Si el cobrador cambio la marca durante el minuto (cobro_en > marca_ts + 10s), esta ejecucion vieja se descarta sola
// y deja que el Wait de la marca mas reciente envie el emoji final.
const cobroEnMs = Date.parse(vig.cobro_en || '') || 0;
const marcaTs = Number(cobroOrig.marca_ts) || 0;
// (21/12) si se anoto en el reintento ("⏱"), la hora del cobro es unos 20 segundos despues de la marca: no es una marca nueva.
if (marcaTs > 0 && cobroEnMs > marcaTs + (/⏱/.test(String(vig.cobro_emoji || '')) ? 45000 : 10000)) return [];

const emoji = (vig.cobro === 'cobrado') ? '✅' : '❌';
const key = { remoteJid: String(pub.cliente_jid), fromMe: false, id: String(pub.id_msg_cliente) };
if (pub.autor_jid) key.participant = String(pub.autor_jid);
return [{ json: { key, reaction: emoji, cliente_jid: pub.cliente_jid, cobro: vig.cobro } }];
'@

# ===================== CODIGO: CAPTURE CONFIRMADO (31/12) =====================
# (Kelvin, 31/12) Cuando el equipo marca con un emoji, en "Captures USDT", un capture que paso el bot, al cliente se le marca ESE mismo mensaje
# en su grupo: cualquier emoji = cayo; la X = no cayo. Espera 1 minuto, como los RST. No toca vigilancia_rst_mayor (ni alertas, ni cajas, ni
# cortes). (31/12, tarde) La X RESTA ese pago del saldo y, si la cambian o la quitan, lo vuelve a sumar. El estado vive SOLO en
# movimientos_mayor, igual que con "no cayo" (el saldo es la vista saldo_mayor, que solo cuenta estado = 'ok'):
#   ok = sumado | anulado + origen 'manual' = lo anulo la X | anulado + origen 'bot' = lo anulo "no cayo" (o el bot): eso la X no lo revive.
# Cada paso es UN cambio con condicion ("solo si estaba asi"): repetirlo o que lleguen dos a la vez no resta ni suma dos veces. En Redis: capturaPub:<id> (de quien es, "Armar Mapa") y capturaMarcas:<id> (una lista: cada marca con su hora, y la
# "puesta" al cliente). Prueba: test_capture_confirmado.mjs.
$marcaCaptureCode = @'
// Va antes que "Marcar Cobro" y con try: si algo falla aqui, los RST siguen igual.
try {
  const entrada = $('Cuando lo Llama el Bot').first().json || {}, c = ($('Entender Cobro').first() || {}).json || {};
  const ev = entrada.data || {}, llave = ev.key || {};
  if (!/\bcaptur/i.test(String((entrada.grupo || {}).nombre || ''))) return [];
  const id = String(c.mensaje_id || ''), idMarca = String(llave.id || '');
  if (!/^3EB0/.test(id) || !idMarca) return [];                                   // lo que manda el bot empieza por 3EB0; lo demas no es suyo
  if (llave.fromMe === true && /^3EB0/.test(idMarca)) return [];                  // la marca la puso el propio bot
  // Solo emojis (reaccion, o respuesta que cita el capture con solo un emoji). Un texto ("pagado", "este nada") no marca nada.
  const marca = c.cobro === 'pendiente' ? 'quitar' : !c.emoji ? '' : c.cobro === 'cobrado' ? 'bien' : c.cobro === 'no_cobrado' ? 'mal' : '';
  if (!marca) return [];
  // La hora de WhatsApp manda (los avisos pueden llegar en desorden); en el mismo segundo, la del telefono.
  const num = x => (x && typeof x === 'object') ? Number(x.high || 0) * 4294967296 + (Number(x.low || 0) >>> 0) : Number(x) || 0;
  const r = ((ev.message || {}).reactionMessage) || {};
  const m = { id: idMarca, por: llave.fromMe === true ? 'kelvin' : String(llave.participant || llave.participantAlt || ''), marca,
              ts: num(ev.messageTimestamp) * 1000 || Date.now(), seg: num(r.senderTimestampMs) || Date.now() };
  return [{ json: { capture_id: id, id: idMarca, marca, valor: JSON.stringify({ ['m:' + idMarca]: JSON.stringify(m) }) } }];
} catch(e){ return []; }
'@
$decidirCaptureCode = @'
// Paso 1 minuto: ¿como quedo ese capture? Solo sigue la ULTIMA marca (una vieja no pisa una mas nueva).
const yo = $('2.1 Marca en Captures').first().json;
const leer = v => { if (typeof v !== 'string') return v || null; try { return JSON.parse(v); } catch(e){ return null; } };
const pub = leer(($('2.4 Leer Capture').first().json || {}).cap);
if (!pub || !pub.cliente_jid || !pub.id_msg_cliente || pub.publicar !== true) return [];      // no lo paso el bot, o es de antes del 31/12
const h = leer(($('2.5 Leer Marcas').first().json || {}).marcas) || {};
const orden = (a, b) => (a.ts - b.ts) || (a.seg - b.seg) || (a.id < b.id ? -1 : 1);
const lista = Object.keys(h).filter(k => k.indexOf('m:') === 0).map(k => leer(h[k])).filter(m => m && m.id).sort(orden);
const ultima = lista[lista.length - 1];
if (!ultima || ultima.id !== yo.id) return [];
// Cada persona tiene una sola marca (la ultima suya); vale la mas nueva de las que siguen puestas. Si las quitaron todas, no queda ninguna.
const suya = {};
for (const m of lista) suya[m.por] = m;
const vale = Object.keys(suya).map(k => suya[k]).filter(m => m.marca !== 'quitar').sort(orden).pop();
const emoji = !vale ? '' : vale.marca === 'mal' ? '❌' : '✅';
const puesta = String(h.puesta || '');                                            // lo que ya tiene el cliente: no se le repite, pero el saldo si se revisa
const key = { remoteJid: String(pub.cliente_jid), fromMe: pub.de_mi === true, id: String(pub.id_msg_cliente) };
if (pub.autor_jid) key.participant = String(pub.autor_jid);
// El saldo sigue SIEMPRE a la misma marca: con ❌ el pago no cuenta; con ✅ o sin marca, si.
return [{ json: { key, reaction: emoji, capture_id: yo.capture_id, pub, puesta, cambia: emoji !== puesta, resta: emoji === '❌' } }];
'@
$avisoCaptureCode = @'
// Que quedo de verdad: se compara lo que habia ("2.7") con lo que hay despues de cambiarlo ("2.9"). Solo se avisa lo que se ve en la tabla.
const d = $('2.6 Decidir Marca Cliente').first().json, p = d.pub;
const filas = n => { const l = $(n).all().map(i => i.json || {}); return l.some(m => m.error) ? null : l.filter(m => m.id && m.tipo === 'pago'); };
const antes = filas('2.7 Leer Abono'), hay = filas('2.9 Comprobar Abono');
const r2 = v => Math.round(v * 100) / 100, suma = l => { const v = r2(l.reduce((a, m) => a + (Number(m.monto_usd) || 0), 0)); return (Number.isInteger(v) ? v : v.toFixed(2)) + '$'; };
const vivo = m => m.estado === 'ok', porX = m => m.estado === 'anulado' && m.origen === 'manual';
const era = m => (antes || []).find(a => a.id === m.id) || {};
// Primera X de este capture: se avisa aunque no haya nada que restar. Las demas, solo si se movio plata o algo fallo.
const primera = d.resta && !(Number((($('2.14 Contar Aviso').first() || {}).json || {})['capturaAviso:' + d.capture_id]) > 1);
const t = Date.parse(p.fecha || ''), f = t > 0 ? new Date(t - 5 * 3600000).toISOString() : '';
const quien = p.nombre + (f ? ' (' + f.slice(8, 10) + '/' + f.slice(5, 7) + ' ' + f.slice(11, 16) + ')' : '') + ': ' + p.detalle + '.';
let queda = '';
try { const s = $('2.10 Leer Saldo').first().json || {}, v = s.error || s.saldo_corrido === undefined || s.saldo_corrido === null ? NaN : r2(Number(s.saldo_corrido));
  if (isFinite(v)) queda = ' Su saldo queda en ' + (v > 0 ? suma([{ monto_usd: v }]) + ' a favor.' : v < 0 ? suma([{ monto_usd: -v }]) + ' que debe.' : '0$.'); } catch(e){}
let linea = '', ojo = '';
if (d.resta){
  const restados = (hay || []).filter(m => porX(m) && vivo(era(m))), siguen = (hay || []).filter(vivo);
  if (!hay) ojo = 'No pude comprobar si se restó de su saldo: revísenlo en la tabla de movimientos.';
  else if (siguen.length) ojo = 'NO pude restarlo de su saldo (' + suma(siguen) + ' siguen sumados). Citen ese pago en el grupo del cliente y escriban "no cayó".';
  else if (restados.length) linea = '➖ Le resté ' + suma(restados) + ' de su saldo.' + queda + '\nSi la X fue un error, quítenla o pongan otro emoji y lo vuelvo a sumar.';
  else if (!primera && antes) return [];
  else linea = !hay.length ? 'Ese pago no estaba sumado a su saldo: no resté nada.' : hay.some(porX) ? 'Ese pago ya está restado de su saldo.' + queda : 'Ese pago ya estaba anulado: no resté nada más.';
} else {
  const sumados = (hay || []).filter(m => vivo(m) && porX(era(m))), faltan = (hay || []).filter(porX), veniaDeX = d.puesta === '❌';
  if (!hay){ if (!veniaDeX) return []; ojo = 'No pude comprobar si se volvió a sumar a su saldo: revísenlo en la tabla de movimientos.'; }
  else if (faltan.length) ojo = 'NO pude volver a sumarlo a su saldo (faltan ' + suma(faltan) + '): pongan otra vez el emoji o avísenle a Kelvin.';
  else if (sumados.length) linea = '➕ Le volví a sumar ' + suma(sumados) + ' a su saldo.' + queda;
  else if (veniaDeX && hay.length && !hay.some(vivo)) linea = 'No lo volví a sumar: ese pago también quedó anulado aparte ("no cayó").';
  else if (veniaDeX && !antes && hay.some(vivo)) linea = 'Ese pago está sumado a su saldo.' + queda;
  else return [];
}
let marca = '';
if (d.cambia){ let mal = true; try { mal = !!($('2.12 Marcar Capture al Cliente').first().json || {}).error; } catch(e){}
  marca = mal ? ' (no pude cambiarle la marca al cliente en su grupo)' : d.resta ? ' y al cliente le dejé la ❌ en su pago' : d.reaction ? ' y al cliente le cambié la ❌ por ✅' : ' y al cliente le quité la ❌'; }
const cabeza = d.resta ? '❌ PAGO QUE NO CAYÓ — ' + quien + '\nLo marcaron con la X en Captures USDT' : '↩️ YA NO TIENE LA X — ' + quien + '\n' + (d.reaction ? 'Cambiaron la X por otro emoji' : 'Quitaron la X') + ' en Captures USDT';
return [{ json: { jid: '__GRUPO_AVISOS__', texto: cabeza + marca + '.\n' + (ojo ? '⚠️ ' + ojo : linea) } }];
'@
$avisoCaptureCode = $avisoCaptureCode.Replace('__GRUPO_AVISOS__', $GRUPO_AVISOS)

# ===================== CODIGO: VIGILAR VENCIMIENTO (RST que alguien pego a mano en el grupo de un banco) =====================
$vigilarCode = @'
// ===== ALERTAS DE VENCIMIENTO: ANOTAR LOS RST QUE LLEGAN A LOS GRUPOS DE LOS BANCOS =====
// Un RST que un humano (la operadora, Kelvin...) pega en el grupo de su banco se anota con la hora en que vence, para
// avisar antes de que se pase (workflow "Mayor: alertas de vencimiento"). Los que publica el propio bot se anotan en
// "Armar Vigilancia". Solo se anotan los bancos cuya duracion dice el manual (seccion 7).
__VIGENCIA_COMUN__
const fila = $('Decidir').first().json;
const grupo = (($('Cuando lo Llama el Bot').first().json) || {}).grupo || {};
const guardada = $('Guardar en Supabase').first().json || {};
if (!guardada.id || grupo.tipo !== 'destino') return [];
const recibido = Date.parse(fila.fecha_mensaje || '');
if (!(recibido > 0) || Date.now() - recibido > 30 * 60000) return [];      // un mensaje viejo que se vuelve a entregar no dispara nada
// (RST con codigo o monto; y RCT con monto para que sume en el corte del banco sin disparar alerta de vencimiento, 30/11)
const regs = ((fila.datos || {}).registros || []).filter(r => r && ((r.tipo === 'rst' && ((((r.datos || {}).codigos) || []).length || (r.monto_usd !== null && r.monto_usd !== undefined))) || (r.tipo === 'rct' && r.monto_usd !== null && r.monto_usd !== undefined)));
const gNomV = String(grupo.nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const iso = ms => new Date(ms).toISOString();
// RST SIN BANCO en el grupo COBROS (Kelvin, 20/12): "Código 1552 / <telefono> / $280 / Gladis cte" se leia como RST, pero sin banco
// y "cobros" no tiene vigencia, asi que no se anotaba en ningun lado: el ✅ del cobrador no encontraba la fila y el cierre de COBROS
// dio 280$ menos. Ahora se anota como cualquier cobro de COBROS ("COBROS 280$ (...)") y solo cuenta con la marca de cobrado.
// Un RST que SI dice su banco sigue yendo a ese banco, como antes.
if (regs.length && /\bcobros\b/.test(gNomV) && regs.every(r => !r.banco)){
  const txtR = String(fila.texto || '').trim();
  const montoR = regs.reduce((s, r) => s + ((r.monto_usd === null || r.monto_usd === undefined) ? 0 : Number(r.monto_usd)), 0);
  if (!(montoR > 0 && montoR <= 100000)) return [];      // un RST con solo el codigo, sin monto, no suma nada
  const mFmtR = Math.round(montoR * 100) / 100;
  const notaR = txtR.replace(/@\S+/g, ' ').replace(/\d{7,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 45);      // sin telefonos
  const filaR = { banco: 'cobros', grupo_jid: fila.grupo_jid, mensaje_id: fila.mensaje_id, resumen: 'COBROS ' + mFmtR + '$ (' + notaR + ')',
                  recibido_en: iso(recibido), vence_en: iso(recibido + 24 * 3600000), alerta_en: iso(recibido + 24 * 3600000),
                  alerta_enviada_en: iso(recibido), alerta_resultado: 'no_aplica_rct', origen: 'manual' };
  if (/[❌✖]/u.test(txtR)) Object.assign(filaR, { cobro: 'no_cobrado', cobro_en: iso(recibido) });
  else if (/[✅✔☑👍💵]/u.test(txtR)) Object.assign(filaR, { cobro: 'cobrado', cobro_en: iso(recibido), cobrado_por: fila.autor_numero || null, cobrado_por_nombre: String(((fila.datos || {}).autor_nombre) || '').slice(0, 60) || null });
  return [{ json: filaR }];
}
// Grupo COBROS (efectivo, ingresos, gastos, vales, 02/12): anota mensajes con monto (ej. "60 / Ingreso kelvin", "Recibir 8k donde Yair") sin alerta de vencimiento.
if (!regs.length && /\bcobros\b/.test(gNomV)){
  const txt = String(fila.texto || '').trim();
  const tn = txt.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // (la SUMA del cobrador despues de su corte, "1,724$ ✅🚛": solo monto y emojis, sin palabras, no es un cobro. Un mensaje CON palabras
  // y un ✅ si lo es: "995$ / Apertura del día ✅", 10/12)
  if (!txt || /\b(corte|reporte|cierre|recibid[oa]s?|saldo disponible)\b/.test(tn) || (/[✅🚛]/u.test(txt) && !/\p{L}/u.test(txt))) return [];
  // Lee montos en formato ingles (8,511.25), latino (8.511,25) o miles enteros (8,500 / 8.500).
  const aNumCobro = raw => {
    const s = String(raw || '').replace(/[^0-9.,]/g, '').replace(/[.,]+$/, '');
    if (!s) return null;
    const ult = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    if (ult === -1) return parseFloat(s);
    const dec = s.slice(ult + 1);
    const v = (dec.length === 3) ? parseFloat(s.replace(/[.,]/g, '')) : parseFloat(s.slice(0, ult).replace(/[.,]/g, '') + '.' + dec);
    return isNaN(v) ? null : v;
  };
  const esEntrega = /\b(entreg[ao]s?|entregad[ao]s?|entregue)\b/.test(tn);
  let mVal = null;
  // (20/12) una @mencion o un numero de 7+ cifras seguidas es un TELEFONO, no un monto: el 18/12 la nota "@<telefono> no paso
  // (-$ entregas)" (sin emoji, era info para el cobrador) se anoto como "COBROS ENTREGA -<15 cifras>$" y tumbo el cierre de todos los bancos.
  const txtN = txt.replace(/@\S+/g, ' ').replace(/\d{7,}/g, ' ');
  const tnN = txtN.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const mK = tnN.match(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*k\b/);
  const mUsd = txtN.match(/\$\s*(\d[\d.,]*)|(\d[\d.,]*)\s*(?:\$|usd\b|dolares?\b)/i);
  // el numero al principio, con o sin el "-" y el "$" de un gasto (Kelvin, 04/12: "-11", "-11$", "-$11", "-11 GASTO", "11 GASTO",
  // "11" y en la 2da linea "GASTO"). Despues del numero: nada, "$", "/", un salto de linea o la palabra "gasto" ("23 de Julio" no es un monto).
  const mIni = txtN.match(/^\s*[-–−]?\s*\$?\s*(\d[\d.,]*)(?=\s*(?:\$|\/|-|\n|$|gastos?\b))/i);
  const mSuelto = esEntrega ? txtN.match(/(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)(?![\d.,])/) : null;
  // (Kelvin, 23/12) "Internacional / 500 / Dario" con su ✅ (un RCT): el monto SIN "$" y sin estar al principio no se anotaba y el corte dio 500$
  // menos. Vale el numero que va solo en su renglon, o en la misma linea si el mensaje nombra un banco o dice RCT. Si hay dos, no se adivina.
  const montoSinSigno = () => {
    const NUM = '\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?';
    const solos = txtN.split('\n').map(l => l.match(new RegExp('^\\s*[-–−]?\\s*(' + NUM + ')\\s*[✅✔☑👍💵❌✖\\uFE0F]*\\s*$', 'u'))).filter(Boolean);
    if (solos.length) return solos.length === 1 ? solos[0][1] : '';
    if (!/\b(rct|pichincha|guayaquil|produbanco|pacifico|jep|bolivariano|solidario|austro|internacional|machala|loja|mutualista|azuayo|23 de julio)\b/.test(tnN)) return '';
    const en = tnN.replace(/\b23 de julio\b/g, ' ').replace(/\b(?:codigo|clave|cod|ref|referencia|cedula|ci|cuenta|cta|rst|a las?)\b[\s.:#]*\d[\d.,:]*/g, ' ').replace(/\d+[:\/]\d+/g, ' ').replace(/\b\d+\s*(?:rst|retiros?|cobros?|min\w*|horas?|dias?|am|pm)\b/g, ' ')
      .match(new RegExp('(?<![\\d.,a-z])(?:' + NUM + ')(?![\\d.,]*[\\da-z%])', 'g')) || [];
    return en.length === 1 ? en[0] : '';
  };
  if (mK) mVal = parseFloat(mK[1].replace(',', '.')) * 1000;
  else if (mUsd) mVal = aNumCobro(mUsd[1] || mUsd[2]);
  else if (mIni) mVal = aNumCobro(mIni[1]);
  else if (mSuelto) mVal = aNumCobro(mSuelto[1]);
  else mVal = aNumCobro(montoSinSigno());
  if (!(mVal > 0 && mVal <= 100000)) return [];      // mas de 100.000$ no es un monto (20/12)
  // GASTO (Kelvin, 03/12: "en gastos que reste los gastos"): "-11$ / Monedas carro y Parqueo" (con el signo menos) o que dice "gasto".
  // ENTREGA (Kelvin, 16/12: "Entrega a marcelo 11770"): tambien va en negativo para restar en COBROS, pero marcada como "COBROS ENTREGA"
  // para salir en "Menos entregas" y NO en "Menos gastos".
  const esGasto = !esEntrega && (/(?:^|[\s\/(])[-–−]\s*\$?\s*\d/.test(txt) || /\bgastos?\b/.test(tn));
  const mFmt = Math.round(mVal * 100) / 100 * ((esGasto || esEntrega) ? -1 : 1);
  const nota = txt.replace(/\s+/g, ' ').slice(0, 45);
  const filaV = { banco: 'cobros', grupo_jid: fila.grupo_jid, mensaje_id: fila.mensaje_id, resumen: (esEntrega ? 'COBROS ENTREGA ' : 'COBROS ') + mFmt + '$ (' + nota + ')',
                  recibido_en: iso(recibido), vence_en: iso(recibido + 24 * 3600000), alerta_en: iso(recibido + 24 * 3600000),
                  alerta_enviada_en: iso(recibido), alerta_resultado: 'no_aplica_rct', origen: 'manual' };
  // CUENTA EN EL CORTE SOLO CON LA MARCA DE COBRADO, sea cobro o gasto (Kelvin, 10/12: "mientras tenga los emojis de cobrados como los rst
  // súmalos y si tienen x déjalos sin efecto; si son -$ réstalos porque son gastos, así diga (-6 ligas), si tiene el emoji réstalos").
  // La marca es la reaccion (✅, 👍...: la anota "Entender Cobro") o el ✅ escrito en el mismo mensaje ("995$ / Apertura del día ✅").
  // Con ❌ no cuenta. (Del 03/12 al 10/12 el gasto entraba ya cobrado, sin marca.)
  if (/[❌✖]/u.test(txt)) Object.assign(filaV, { cobro: 'no_cobrado', cobro_en: iso(recibido) });
  else if (/[✅✔☑👍💵]/u.test(txt)) Object.assign(filaV, { cobro: 'cobrado', cobro_en: iso(recibido), cobrado_por: fila.autor_numero || null, cobrado_por_nombre: String(((fila.datos || {}).autor_nombre) || '').slice(0, 60) || null });
  return [{ json: filaV }];
}
// COBRO ANOTADO A MANO en el grupo de un BANCO, sin numero de RST (Kelvin, 17/12): en BOLIVARES EFECTIVO escribieron
// "Guayaquil / $500 / Camila" y "Produbanco / $200 / Be", el cobrador les puso ✅ y el corte dio 0$ (no estaban anotados).
// Se anotan igual que en COBROS: con un monto en $ y alguna palabra (un banco, un nombre), y SOLO cuentan en el corte con la
// marca de cobrado (la reaccion del cobrador o el ✅ escrito); con ❌ o sin marca no cuentan. Un "-70$ gasoil" es un gasto (resta).
// Solo en los grupos de BANCO: en los de paises, Captures, Zelle... un "$500 Juan" es un pedido, no un cobro.
// No se anota: lo que cita otro mensaje, una pregunta, el corte/cierre/recibido, una entrega, ni la SUMA del cobrador ("700$ 🚛✅").
const GRUPOS_BANCO_A_MANO = /^(pichincha|guayaquil|pacifico|produbanco|coop jep|jep|bolivares efectivo|bolivariano|solidario|austro|internacional)$/;
const nomBancoV = gNomV.replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
if (!regs.length && GRUPOS_BANCO_A_MANO.test(nomBancoV)){
  const txt = String(fila.texto || '').trim();
  const tn = txt.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const dV = fila.datos || {};
  if (!txt || txt.length > 200 || dV.cita_id || dV.editado_id || dV.borrado_id || ['rst', 'rct', 'mixto', 'captura'].indexOf(fila.tipo) !== -1) return [];
  if (/\?/.test(txt) || /\b(corte|reporte|cierre|recibid[oa]s?|entreg\w*)\b/.test(tn)) return [];
  // (20/12) sin @menciones ni telefonos (7+ cifras seguidas): no son montos
  const mUsdB = txt.replace(/@\S+/g, ' ').replace(/\d{7,}/g, ' ').match(/\$\s*(\d[\d.,]*)|(\d[\d.,]*)\s*(?:\$|usd\b|dolares?\b)/i);
  if (!mUsdB) return [];
  if (!/\p{L}{2,}/u.test(txt.replace(/\b(usd|dolares?)\b/gi, ''))) return [];
  const sB = String(mUsdB[1] || mUsdB[2] || '').replace(/[^0-9.,]/g, '').replace(/[.,]+$/, '');
  const uB = Math.max(sB.lastIndexOf('.'), sB.lastIndexOf(','));
  const vB = !sB ? NaN : (uB === -1 || sB.length - uB - 1 === 3) ? parseFloat(sB.replace(/[.,]/g, '')) : parseFloat(sB.slice(0, uB).replace(/[.,]/g, '') + '.' + sB.slice(uB + 1));
  if (!(vB > 0 && vB <= 100000)) return [];      // mas de 100.000$ no es un monto (20/12)
  const esGastoB = /(?:^|[\s\/(])[-–−]\s*\$?\s*\d/.test(txt) || /\bgastos?\b/.test(tn);
  const mFmtB = Math.round(vB * 100) / 100 * (esGastoB ? -1 : 1);
  const filaB = { banco: bancoDelGrupo(grupo.nombre) || nomBancoV, grupo_jid: fila.grupo_jid, mensaje_id: fila.mensaje_id,
                  resumen: nomBancoV.toUpperCase() + ' A MANO ' + mFmtB + '$ (' + txt.replace(/\s+/g, ' ').slice(0, 45) + ')',
                  recibido_en: iso(recibido), vence_en: iso(recibido + 24 * 3600000), alerta_en: iso(recibido + 24 * 3600000),
                  alerta_enviada_en: iso(recibido), alerta_resultado: 'no_aplica_rct', origen: 'manual' };
  if (/[❌✖]/u.test(txt)) Object.assign(filaB, { cobro: 'no_cobrado', cobro_en: iso(recibido) });
  else if (/[✅✔☑👍💵]/u.test(txt)) Object.assign(filaB, { cobro: 'cobrado', cobro_en: iso(recibido), cobrado_por: fila.autor_numero || null, cobrado_por_nombre: String(dV.autor_nombre || '').slice(0, 60) || null });
  return [{ json: filaB }];
}
if (!regs.length) return [];
const bancoGrupo = bancoDelGrupo(grupo.nombre);
// El banco que dice el propio mensaje manda (en COOP JEP a veces se publicaba tambien Bolivariano); si no, el del grupo.
let reg = regs.find(r => vigenciaDe(r.banco, recibido)) || regs[0];
const esRct = reg.tipo === 'rct';
const banco = (reg && reg.banco) ? String(reg.banco).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim() : bancoGrupo;
const v = (banco ? vigenciaDe(banco, recibido) : null) || (esRct ? { venceMs: recibido + 24 * 3600000, alertaMs: recibido + 24 * 3600000 } : null);
if (!v || !banco) return [];
const monto = (reg.monto_usd === null || reg.monto_usd === undefined) ? '' : ' ' + (Math.round(Number(reg.monto_usd) * 100) / 100) + '$';
const salida = { banco, grupo_jid: fila.grupo_jid, mensaje_id: fila.mensaje_id, resumen: (String(reg.banco || banco)).toUpperCase() + (esRct ? ' RCT' : '') + monto,
                 recibido_en: iso(recibido), vence_en: iso(v.venceMs), alerta_en: iso(v.alertaMs), origen: 'manual' };
if (esRct){ salida.alerta_enviada_en = iso(recibido); salida.alerta_resultado = 'no_aplica_rct'; }
return [{ json: salida }];
'@
$vigilarCode = $vigilarCode.Replace('__VIGENCIA_COMUN__', $vigenciaJs)

# ===================== CODIGO: ARMAR VIGILANCIA (RST que publico el bot) =====================
# La plantilla vive en mayor_comun.ps1 (la comparte con el workflow de la mañana).
$armarVigilanciaCode = Get-ArmarVigilanciaCode 'Decidir Publicacion'

$nota = @'
## Mayor: escuchar, registrar y publicar RST/RCT (FASE 2)
El bot principal le pasa a este workflow cada mensaje de los **grupos del mayor** que estan en la tabla `grupos_mayor`.

**Fila de arriba (Fase 1): solo entiende y registra.** Guarda una fila por mensaje en `transacciones_mayor_por_whatsapp`: quien escribio, que tipo es (beneficiario, RST, RCT, captura, pregunta...) y sus datos. El pais **nunca se asume**.

**Fase 2 (los nodos de la derecha): publica los RST/RCT** del cliente en el grupo del banco (de noche, en COBRAR MAÑANA) y le contesta al cliente, segun `protocolo_rst_rct.md`. Si el banco cita la publicacion con "Verificar" o "se dañó", avisa al cliente.

**Modo ENSAYO** (`$MAYOR_MODO` en `mayor_comun.ps1`): nada sale a bancos ni a clientes; cada caso se muestra como vista previa en el grupo de avisos. Modo real: solo en los grupos con `publicar = true`.

**JEP**: su codigo dura 15 minutos, asi que el bot NO lo publica de inmediato: le dice al cliente "te avisamos cuando el cobrador este en el cajero", le pide al cobrador (en el grupo de JEP) que vaya a un cajero y avise citando el mensaje, y cuando el cobrador escribe "listo, ya estoy aca" le dice al cliente que haga el RST y lo envie. Solo entonces lo publica.

**Largo de los codigos** (protocolo, seccion 9): Pichincha 4 digitos, Produbanco 6, Guayaquil dos de 4, Pacifico 6, Solidario 6, Bolivariano 6 u 8, JEP codigo 6 + clave de la tarjeta 4. Si el largo no es el que toca, no se publica: se le pide al cliente que lo revise.

**Solidario, clave temporal**: el cobrador cita el RST en el grupo de Solidario y escribe "temporal"; el bot se la pide al cliente, le dice "Ok, recibido" y se la entrega al grupo citando el RST.

**Si el cliente EDITA un mensaje** (26/11): WhatsApp manda las ediciones cifradas, asi que el bot sabe CUAL mensaje cambio pero nunca que dice ahora. Si lo editado fue un retiro o una cuenta de los ultimos 30 minutos, se le pide que lo mande de nuevo y la fila vieja queda en **verificar** (asi el reenvio no se rechaza como repetido ni se le avisa de vencimiento a un codigo que va a ser reemplazado). Editar un saludo o una foto no dispara nada.

**Banco mal escrito** (26/11): si al nombre del banco le falta, le sobra o le cambia una letra ("produbaco", "pichinca"; en los nombres largos hasta dos), el bot lo reconoce pero NO lo publica: le pregunta al cliente "¿Su retiro es de Produbanco? Responda sí o no" y la fila queda en **confirmar_banco**. Con un "sí" lo publica normal; con un "no" le pide que lo mande de nuevo (fila en verificar). Si la palabra se parece a dos bancos, o el mensaje parece un RST (celular + código + monto) sin ningún banco, le pregunta de qué banco es y que lo mande de nuevo. Si no dice el banco pero trae **dos códigos de 4 cifras** (27/11), eso es Guayaquil: le pregunta "¿Su retiro es de Guayaquil? Responda sí o no". Con el "sí" lo publica y le deja un recordatorio: "Por favor, siempre colócale el nombre del banco."; si en 7 días ya van 3 retiros suyos sin el banco: "Es obligatorio que le coloques el nombre del banco." (el conteo está en Redis, `sinBanco:<grupo>`).

**Monto pegado al banco** (27/11): "Pichincha 140 / 099 ... / Código ..." -> el 140 es el monto (antes los pedazos del celular lo tapaban).

**Pedidos a países** (solo vista previa en avisos, aun en modo real), según `EJEMPLOS PARA EL BOT/protocolo_para_pedidos.md` (27/11): el NOMBRE del cliente arriba, en la 2da línea cómo paga (**RST** o **CUENTA**: un RST suyo de los últimos 30 min = RST; la foto de su pago = CUENTA) y debajo los datos. **BINANCE y ZELLE van en 2 mensajes**: 1) Binance: solo el destino que gana (BEP20 > TRC20 > correo > teléfono > ID; si es BEP20, otro mensaje "BEP20") / Zelle: los datos tal cual; 2) lo cobrado / NOMBRE / lo que se entrega, con los precios de la APP (nodo "Leer Tasas" = la hoja publicada + `src/motor.js`: RST, por cuenta o $1,000+). Venezuela: la cuenta debe tener 20 dígitos (si no, avisa); el Pago Móvil por ahora sí se acepta. La 2da línea (RST o CUENTA) sale de la tasa que usó el cliente, de `grupos_mayor.forma_pago` o de cómo pasa siempre la operadora a ese cliente (nodo "Formas de Pago Vistas").

**Saldo del cliente** (Parte B, 27/11, en ensayo): cada pago (un RST completo apenas llega, o la FOTO de su pago leída con IA en "Leer Pago") y cada pedido en $ se anotan en `movimientos_mayor` ("Armar Movimientos" → "Guardar Movimientos"); "Saldo del Cliente" lee la vista `saldo_mayor` (saldo corrido + movimientos de hoy). Con el saldo del DÍA se ve si cada pedido ya está pagado o espera su pago (sticker "esperando su pago para procesar"), y cuando llega un pago, qué pedidos ya pasarían. Los saldos de antes los anota Kelvin a mano como "ajuste" (ver `sql/mayor_saldos.sql`).

**Foto del pago → Captures USDT** (08/12): la foto del pago de un cliente (leída con IA en "Leer Pago") en cualquier moneda (dólares, USDT, soles, Bs, pesos) se pasa al grupo **Captures USDT** con el nombre del cliente en el pie, y al cliente se le deja el sticker "Verificando su depósito" (fuera de horario, un texto: recibido, y cuándo se verifica). Lo que no está en dólares no se suma al saldo en $ (la moneda sale del país del banco).La misma foto mandada dos veces (misma huella) no se pasa ni se suma otra vez. En ensayo, la vista previa sale con la foto.

**Caja de los bancos y de cada cobrador** (27/11): cuando un cobrador marca un RST como cobrado (su reacción), "Marcar Cobro" guarda también QUIÉN fue (`cobrado_por`). En Supabase: `caja_bancos_diario` (por banco y día: llegados, cobrados, pendientes, con problema, vencidos), `caja_cobradores` (por cobrador: cobrado, entregado —Kelvin anota las entregas en efectivo en `entregas_cobradores`— y lo que debe). Si el cobrador escribe "corte hasta aquí" en el grupo de su banco, "Corte del Cobrador" lee lo que cobró desde su último corte, el bot le contesta solo el total (en ensayo, vista previa) y el corte se guarda en `cortes_cobradores` ("Armar Corte" → "Guardar Corte"). Cuando el cobrador entrega el efectivo, Kelvin o la operadora citan su "corte hasta aquí" con **"recibido 4100"** (o solo "recibido" = el total del corte): se anota en `entregas_cobradores` ("Armar Entrega" → "Guardar Entrega") y el bot dice cuánto queda debiendo. Ver `sql/mayor_caja_cobradores.sql` y `sql/mayor_caja_recibido.sql`. Si el pedido viene en varios mensajes del mismo cliente con menos de 3 minutos entre uno y otro (la cuenta en uno y el monto en otro, o billetera + correo + monto), los junta en un solo pedido. En Brasil la llave PIX puede ser el mismo número de la cédula (CPF).

**Cliente que cambió de número** (31/12, fila 1.1 a 1.12 de arriba): si escribe un número que no está en el grupo pero con el mismo nombre de WhatsApp que el cliente (o su operador) de ESE grupo, se le agrega el número, se atiende ese mensaje y se avisa una vez. Con otro nombre no se atiende: solo un aviso. Regla en `cambio_numero_jk.js`.

**Capture confirmado** (31/12, fila 2.x): cuando el equipo marca con un emoji en Captures USDT un capture que pasó el bot, al minuto el bot marca ese mismo mensaje en el grupo del cliente: cualquier emoji = ✅, la X = ❌. Con la X además resta ese pago del saldo (fila anulada con origen "manual") y, si cambian o quitan la X, lo vuelve a sumar; avisa en Notificaciones Clientes. Lo anulado con "no cayó" no revive.

**Saldo disponible** (21/12): cuando una entrega de COBROS ("-7000$ Entregado ...") queda con su ✅, el bot la contesta con los cortes de hoy de todos los grupos menos las entregas ("Entrega Anotada" → "Armar Saldo Disponible"). El corte de COBROS y el resumen de todos los bancos después de cada corte no restan entregas; el cierre del día sí las muestra.

**Alertas de vencimiento** (filas de abajo): cada RST que esta en el grupo de su banco se anota en `vigilancia_rst_mayor` con su hora de vencimiento (los pegados a mano y los del bot). Las reacciones de los cobradores (cualquier emoji menos la X = cobrado) se anotan alli. El workflow "Mayor: alertas de vencimiento" avisa en el grupo del banco, citando el RST, cuando falta 1 hora (5 min en JEP) y nadie lo marco como cobrado.

Se ejecuta cuando el bot lo llama, **sin activarlo**. Credenciales: Redis memoria para Cambios JK, Supabase Cambios JK.
Se genera con `build_mayor.ps1`. No lo edites aqui: se pisa en el proximo despliegue.
'@

$nodes = @(
  [ordered]@{
    parameters = @{ content = $nota; height = 720; width = 520; color = 4 }
    id = 'c1d2e3f4-0000-4b00-8b00-mayor0000000'; name = 'Nota'; type = 'n8n-nodes-base.stickyNote'; typeVersion = 1; position = @(-40,-100)
  },
  [ordered]@{
    parameters = @{ inputSource = 'passthrough' }
    id = 'c1d2e3f4-0001-4b00-8b00-mayor0000001'; name = 'Cuando lo Llama el Bot'; type = 'n8n-nodes-base.executeWorkflowTrigger'; typeVersion = 1.1; position = @(0,300)
  },
  # ---------- AUDIOS (08/12): la nota de voz se pasa a texto antes de entenderla ----------
  [ordered]@{
    # Solo notas de voz de hasta 3 minutos (un audio largo es charla, no un RST, y Whisper cobra por minuto).
    parameters = [ordered]@{ conditions = [ordered]@{
        options = [ordered]@{ version = 2; typeValidation = 'loose'; leftValue = ''; caseSensitive = $true }
        conditions = @( ,[ordered]@{ id = 'es-audio-1'; leftValue = '={{ (() => { const m = ($json.data && $json.data.message) || {}; const a = m.audioMessage || (m.ephemeralMessage && m.ephemeralMessage.message && m.ephemeralMessage.message.audioMessage); return !!a && (Number(a.seconds) || 0) <= 180; })() }}'; rightValue = $true; operator = [ordered]@{ operation = 'equals'; type = 'boolean' } } )
        combinator = 'and' }; options = @{} }
    id = 'c1d2e3f4-0050-4b00-8b00-mayor0000050'; name = '¿Es Audio?'; type = 'n8n-nodes-base.if'; typeVersion = 2.2; position = @(88,880)
  },
  [ordered]@{
    parameters = [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/chat/getBase64FromMediaMessage/BOT%20JK%20Kelvin'
                    authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify({ message: { key: { id: $("Cuando lo Llama el Bot").first().json.data.key.id } }, convertToMp4: false }) }}'; options = @{ timeout = 30000 } }
    id = 'c1d2e3f4-0051-4b00-8b00-mayor0000051'; name = 'Descargar Audio'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(264,880)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; alwaysOutputData = $true; credentials = $evoHeaderCred
  },
  [ordered]@{
    parameters = @{ jsCode = $audioABinarioCode }
    id = 'c1d2e3f4-0052-4b00-8b00-mayor0000052'; name = 'Audio a Binario'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(440,880)
  },
  [ordered]@{
    # Whisper, en espanol (el mismo nodo y la misma credencial que "Bot JK - Procesar Media" del detal).
    parameters = [ordered]@{ resource = 'audio'; operation = 'transcribe'; binaryPropertyName = 'data'; options = @{ language = 'es' } }
    id = 'c1d2e3f4-0053-4b00-8b00-mayor0000053'; name = 'Transcribir Audio'; type = '@n8n/n8n-nodes-langchain.openAi'; typeVersion = 1.8; position = @(616,880)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; alwaysOutputData = $true
    credentials = @{ openAiApi = @{ id = '44lRGIyEnSk1lMc5'; name = 'cambios jk para n8n' } }
  },
  [ordered]@{
    parameters = @{ jsCode = $ponerTextoAudioCode }
    id = 'c1d2e3f4-0054-4b00-8b00-mayor0000054'; name = 'Poner Texto del Audio'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(792,880)
  },
  # ---------- CLIENTE QUE CAMBIO DE NUMERO (31/12): va ANTES de entender el mensaje; fila de arriba ----------
  [ordered]@{
    parameters = @{ jsCode = $revisarAutorCode }
    id = 'c1d2e3f4-0101-4b00-8b00-mayor0000101'; name = '1.1 Revisar Autor'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(0,-400)
  },
  [ordered]@{
    # Casi siempre es NO (el autor ya esta en el grupo): no se consulta nada y sigue directo.
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ !!$json.autorNuevo }}'; value2 = '={{true}}' } ) } }
    id = 'c1d2e3f4-0102-4b00-8b00-mayor0000102'; name = '1.2 Es un Numero Nuevo?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(220,-400)
  },
  [ordered]@{
    # ¿El bot ya lo habia agregado? Se lee ANTES que el grupo: si esta anotado y no esta en el grupo, es que Kelvin lo quito.
    parameters = @{ operation = 'get'; key = '={{ "numAgregado:" + $json.autorNuevo.clave }}'; keyType = 'string'; propertyName = 'agregado'; options = @{} }
    id = 'c1d2e3f4-0103-4b00-8b00-mayor0000103'; name = '1.3 Leer si ya se Agrego'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(440,-400)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'grupos_mayor'; returnAll = $true; filterType = 'none' }
    id = 'c1d2e3f4-0104-4b00-8b00-mayor0000104'; name = '1.4 Leer Grupos al Dia'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(660,-400)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # Lo ultimo que se guardo de ese grupo (con el nombre de cada quien) y lo que ese numero haya escrito en otros grupos.
    parameters = [ordered]@{ resource = 'row'; operation = 'getAll'; tableId = 'transacciones_mayor_por_whatsapp'; returnAll = $false; limit = 1000; filterType = 'string'
                    filterString = '={{ (() => { const e = $("1.1 Revisar Autor").first().json, q = String.fromCharCode(34), g = "grupo_jid.eq." + q + e.grupo.grupo_jid + q; return "or=(" + g + (e.autorNuevo.numero ? ",autor_numero.eq." + e.autorNuevo.numero : "") + ")&order=id.desc"; })() }}' }
    id = 'c1d2e3f4-0105-4b00-8b00-mayor0000105'; name = '1.5 Quien Usa ese Nombre'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(880,-400)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ jsCode = $decidirNumeroCode }
    id = 'c1d2e3f4-0106-4b00-8b00-mayor0000106'; name = '1.6 Decidir Numero'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1100,-400)
  },
  [ordered]@{
    parameters = [ordered]@{ conditions = [ordered]@{
        options = [ordered]@{ version = 2; typeValidation = 'loose'; leftValue = ''; caseSensitive = $true }
        conditions = @( ,[ordered]@{ id = 'num-agregar-1'; leftValue = '={{ $json.cambio.accion }}'; rightValue = 'agregar'; operator = [ordered]@{ operation = 'equals'; type = 'string' } } )
        combinator = 'and' }; options = @{} }
    id = 'c1d2e3f4-0107-4b00-8b00-mayor0000107'; name = '1.7 Agregar el Numero?'; type = 'n8n-nodes-base.if'; typeVersion = 2.2; position = @(1320,-400)
  },
  [ordered]@{
    # Solo si la fila sigue como se leyo (filtro por el valor de antes): nunca pisa un cambio hecho en ese momento. Si cambio, se reintenta con el proximo mensaje.
    parameters = [ordered]@{ resource = 'row'; operation = 'update'; tableId = 'grupos_mayor'; filterType = 'manual'; matchType = 'allFilters'
                    filters = @{ conditions = @( [ordered]@{ keyName = 'grupo_jid'; condition = 'eq'; keyValue = '={{ $json.grupo.grupo_jid }}' }, [ordered]@{ keyName = '={{ $json.cambio.campo }}'; condition = 'eq'; keyValue = '={{ $json.cambio.antes }}' } ) }
                    dataToSend = 'defineBelow'; fieldsUi = @{ fieldValues = @( ,[ordered]@{ fieldId = '={{ $json.cambio.campo }}'; fieldValue = '={{ $json.cambio.despues }}' } ) } }
    id = 'c1d2e3f4-0108-4b00-8b00-mayor0000108'; name = '1.8a Agregar al Grupo'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1540,-560)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ $json.cambio.accion === "avisar" }}'; value2 = '={{true}}' } ) } }
    id = 'c1d2e3f4-0109-4b00-8b00-mayor0000109'; name = '1.8b Avisar del Desconocido?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(1540,-400)
  },
  [ordered]@{
    parameters = @{ jsCode = $avisoNumeroCode }
    id = 'c1d2e3f4-0110-4b00-8b00-mayor0000110'; name = '1.9 Armar Aviso'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1760,-400)
  },
  [ordered]@{
    # Sin vencimiento: ese aviso no se repite, y lo que Kelvin quite no se vuelve a agregar.
    parameters = @{ operation = 'incr'; key = '={{ $json.clave }}'; expire = $false }
    id = 'c1d2e3f4-0111-4b00-8b00-mayor0000111'; name = '1.10 Contar Aviso'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1980,-400)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ jsCode = $primeraVezCode }
    id = 'c1d2e3f4-0112-4b00-8b00-mayor0000112'; name = '1.11 Solo la Primera Vez'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(2200,-400)
  },
  [ordered]@{
    parameters = [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
                    authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify({ number: $json.jid, text: $json.texto }) }}'; options = @{ timeout = 20000 } }
    id = 'c1d2e3f4-0113-4b00-8b00-mayor0000113'; name = '1.12 Avisar a Kelvin'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(2420,-400)
    onError = 'continueRegularOutput'; credentials = $evoHeaderCred
  },
  [ordered]@{
    parameters = @{ jsCode = $entenderCode }
    id = 'c1d2e3f4-0002-4b00-8b00-mayor0000002'; name = 'Entender Mensaje'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(176,300)
  },
  [ordered]@{
    parameters = @{ operation = 'get'; key = "={{ 'mayorMsg:' + `$json.mensaje_id }}"; keyType = 'string'; propertyName = 'visto'; options = @{} }
    id = 'c1d2e3f4-0003-4b00-8b00-mayor0000003'; name = 'Redis Leer Visto'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(352,300)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ jsCode = $decidirCode }
    id = 'c1d2e3f4-0004-4b00-8b00-mayor0000004'; name = 'Decidir'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(528,300)
  },
  [ordered]@{
    # Una fila por mensaje. mensaje_id es unico: si dos copias llegan a la vez, la segunda se rechaza
    # (onError continua) y no pasa nada.
    parameters = @{ resource = 'row'; operation = 'create'; tableId = 'transacciones_mayor_por_whatsapp'; dataToSend = 'autoMapInputData'; inputsToIgnore = '' }
    id = 'c1d2e3f4-0005-4b00-8b00-mayor0000005'; name = 'Guardar en Supabase'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(704,300)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ operation = 'set'; key = "={{ 'mayorMsg:' + `$('Decidir').first().json.mensaje_id }}"; value = '1'; keyType = 'string'; expire = $true; ttl = ($HORAS_VISTO * 3600) }
    id = 'c1d2e3f4-0006-4b00-8b00-mayor0000006'; name = 'Redis Marcar Visto'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(880,300)
    onError = 'continueRegularOutput'; credentials = $redisCred
  },
  # ----- FASE 2: publicar los RST / RCT (la fila de arriba solo registra; esta sigue a la derecha) -----
  [ordered]@{
    # Filtro barato: solo pasa un retiro del cliente, o una respuesta de un banco ("Verificar", "se dañó").
    parameters = @{ jsCode = $hacePublicarCode }
    id = 'c1d2e3f4-0010-4b00-8b00-mayor0000010'; name = 'Hace Falta Publicar?'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1056,300)
  },
  [ordered]@{
    # ¿El mensaje que cito el banco es una publicacion nuestra? Esa es toda la autorizacion para contestarle al cliente.
    # Una sola lectura con dos significados segun el grupo: en uno de DESTINO, la publicacion que citaron (mayorPub:<id>);
    # en uno de CLIENTE, el permiso de JEP de ese cliente (jepPend:<grupo>). "Decidir Publicacion" los separa.
    parameters = @{ operation = 'get'; key = "={{ (() => { const G = `$('Cuando lo Llama el Bot').first().json.grupo; const d = `$('Decidir').first().json.datos || {}; if (G.tipo !== 'cliente') return 'mayorPub:' + (d.cita_id || 'sin-cita'); const ref = d.editado_id || d.borrado_id; return ref ? ('pubCli:' + G.grupo_jid + ':' + ref) : ('jepPend:' + G.grupo_jid); })() }}"; keyType = 'string'; propertyName = 'pub'; options = @{} }
    id = 'c1d2e3f4-0011-4b00-8b00-mayor0000011'; name = 'Redis Leer Publicacion'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1232,300)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    # ¿Hay una clave TEMPORAL de Solidario pedida a este cliente? (solPend:<grupo>). Solo importa en los grupos de cliente.
    # Va debajo de la fila para no mover los nodos que ya estaban acomodados.
    parameters = @{ operation = 'get'; key = "={{ (`$('Cuando lo Llama el Bot').first().json.grupo.tipo === 'cliente') ? ('solPend:' + `$('Cuando lo Llama el Bot').first().json.grupo.grupo_jid) : 'solPend:sin-cliente' }}"; keyType = 'string'; propertyName = 'temporal'; options = @{} }
    id = 'c1d2e3f4-0026-4b00-8b00-mayor0000026'; name = 'Redis Leer Temporal'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1320,480)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    # Los grupos de destino (bancos, COBRAR MAÑANA...): sus ids salen de la tabla, nunca del codigo. Es la lista blanca.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'grupos_mayor'; returnAll = $true; filterType = 'string'; filterString = 'tipo=eq.destino' }
    id = 'c1d2e3f4-0012-4b00-8b00-mayor0000012'; name = 'Grupos Destino'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1408,300)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # Los retiros de este mismo grupo de los ultimos 30 minutos (sin el mensaje de ahora): para no publicar DOS veces el mismo
    # codigo cuando el cliente lo manda repetido o corregido (revision diaria del 25/11). executeOnce: "Grupos Destino" sale con
    # una fila por banco y esta consulta se hace UNA sola vez.
    # Desde el 27/11 tambien trae las filas 'otro' (ahi quedan los pedazos de pedido: un monto o un correo suelto) para juntar un
    # pedido mandado en varios mensajes; por eso van primero las mas nuevas (order) y el limite es 60. Y las 'captura' (la foto
    # del pago del cliente): con eso se sabe si un pedido se paga por CUENTA (con un RST reciente, se paga con RST).
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'transacciones_mayor_por_whatsapp'; returnAll = $false; limit = 100; filterType = 'string'
                    filterString = '={{ "grupo_jid=eq." + $("Cuando lo Llama el Bot").first().json.grupo.grupo_jid + "&tipo=in.(rst,rct,mixto,beneficiario,otro,captura,pregunta)&fecha_mensaje=gte." + new Date(Date.now() - 120 * 60000).toISOString() + "&mensaje_id=neq." + $("Decidir").first().json.mensaje_id + "&order=fecha_mensaje.desc" }}' }
    id = 'c1d2e3f4-0027-4b00-8b00-mayor0000027'; name = 'Retiros Recientes'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1496,480)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  # ---------- PEDIDOS / RST BORRADOS (08/12): una fila aparte, debajo, para no mover lo que ya estaba acomodado ----------
  [ordered]@{
    # ¿Se le pregunto a este cliente "¿Lo anulamos?" por algo que borro? (borrPend:<grupo>)
    parameters = @{ operation = 'get'; key = "={{ (`$('Cuando lo Llama el Bot').first().json.grupo.tipo === 'cliente') ? ('borrPend:' + `$('Cuando lo Llama el Bot').first().json.grupo.grupo_jid) : 'borrPend:sin-cliente' }}"; keyType = 'string'; propertyName = 'borrado'; options = @{} }
    id = 'c1d2e3f4-0055-4b00-8b00-mayor0000055'; name = 'Redis Leer Borrado'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1584,660)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    # La fila del mensaje que borraron (solo cuando llega un borrado; si no, una consulta que no trae nada).
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'transacciones_mayor_por_whatsapp'; returnAll = $false; limit = 1; filterType = 'string'
                    filterString = '={{ ($("Decidir").first().json.datos || {}).borrado_id ? ("grupo_jid=eq." + $("Cuando lo Llama el Bot").first().json.grupo.grupo_jid + "&mensaje_id=eq." + $("Decidir").first().json.datos.borrado_id) : "id=eq.-1" }}' }
    id = 'c1d2e3f4-0056-4b00-8b00-mayor0000056'; name = 'Fila Borrada'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1760,660)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # Lo que se publico en los grupos de BANCO / PAIS desde que el cliente mando lo que borro (hasta 3 dias despues): ahi se ve si
    # ya se paso y con que comprobante. Solo se consulta con un borrado o con la respuesta corta a "¿Lo anulamos?"; si no, nada.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'transacciones_mayor_por_whatsapp'; returnAll = $false; limit = 1000; filterType = 'string'
                    filterString = '={{ (() => { const d = $("Decidir").first().json || {}; const G = $("Cuando lo Llama el Bot").first().json.grupo || {}; let desde = null; if (G.tipo === "cliente") { if ((d.datos || {}).borrado_id) { const f = $("Fila Borrada").first().json || {}; if (f.fecha_mensaje) desde = f.fecha_mensaje; } else if (String(d.texto || "").length <= 40) { try { const raw = $("Redis Leer Borrado").first().json.borrado; const p = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : null; if (p && p.estado === "pregunta" && p.fecha_mensaje) desde = p.fecha_mensaje; } catch (e) {} } } const jids = $("Grupos Destino").all().map(i => i.json).filter(g => g && g.grupo_jid).map(g => String.fromCharCode(34) + g.grupo_jid + String.fromCharCode(34)); if (!desde || !jids.length) return "id=eq.-1"; const t0 = Date.parse(desde); if (!t0) return "id=eq.-1"; desde = new Date(t0).toISOString(); const hasta = new Date(Date.parse(desde) + 3 * 86400000).toISOString(); return "grupo_jid=in.(" + jids.join(",") + ")&fecha_mensaje=gte." + desde + "&fecha_mensaje=lte." + hasta + "&tipo=in.(rst,rct,mixto,beneficiario,captura,otro)&order=fecha_mensaje.asc"; })() }}' }
    id = 'c1d2e3f4-0057-4b00-8b00-mayor0000057'; name = 'Rastro en Bancos'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1936,660)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ jsCode = $revisarBorradoCode }
    id = 'c1d2e3f4-0058-4b00-8b00-mayor0000058'; name = 'Revisar Borrado'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(2112,660)
    executeOnce = $true
  },
  [ordered]@{
    # (12/12) Si el bot YA publico el retiro que el cliente edito o borro: ¿ya lo cobraron? (su fila en vigilancia_rst_mayor).
    # Solo consulta cuando "Revisar Borrado" trae publicaciones (pubs); si no, una consulta que no trae nada.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'vigilancia_rst_mayor'; returnAll = $false; limit = 20; filterType = 'string'
                    filterString = '={{ (() => { const rb = $("Revisar Borrado").first().json || {}; const ps = (rb.pubs || (rb.orig || {}).pubs || []).filter(p => p && p.grupo_jid && p.mensaje_id); if (!ps.length) { const G = $("Cuando lo Llama el Bot").first().json.grupo || {}; const esR = d => ((d || {}).registros || []).some(r => r && (r.tipo === "rst" || r.tipo === "rct")); if (G.tipo !== "cliente" || !esR($("Decidir").first().json.datos)) return "id=eq.-1"; const rec = $("Retiros Recientes").all().map(i => i.json).filter(r => r && r.id); if (!rec.some(r => r.estado === "foto_corregida" || r.estado === "foto_si")) return "id=eq.-1"; const fs = [...new Set(rec.filter(r => esR(r.datos) && Date.parse(r.fecha_mensaje)).map(r => new Date(r.fecha_mensaje).toISOString()))]; return fs.length ? "recibido_en=in.(" + fs.join(",") + ")" : "id=eq.-1"; } const q = x => String.fromCharCode(34) + x + String.fromCharCode(34); return "grupo_jid=in.(" + [...new Set(ps.map(p => q(p.grupo_jid)))].join(",") + ")&mensaje_id=in.(" + ps.map(p => q(p.mensaje_id)).join(",") + ")"; })() }}' }
    id = 'c1d2e3f4-0059-4b00-8b00-mayor0000059'; name = 'Cobro de lo Publicado'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(2288,660)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # ¿Cuantas veces (7 dias) este cliente mando un RST SIN el nombre del banco? (sinBanco:<grupo>, 27/11). Decide si el
    # recordatorio despues del "sí" es "Por favor, siempre colócale el nombre del banco." o "Es obligatorio...".
    # executeOnce: "Retiros Recientes" sale con una fila por mensaje reciente y esta lectura se hace UNA sola vez.
    # (10/12) En el grupo de un BANCO la misma llave guarda las sumas del bot en sus cortes, para compararlas con las del cobrador.
    parameters = @{ operation = 'get'; key = "={{ (['cliente', 'destino'].indexOf(`$('Cuando lo Llama el Bot').first().json.grupo.tipo) !== -1) ? ('sinBanco:' + `$('Cuando lo Llama el Bot').first().json.grupo.grupo_jid) : 'sinBanco:sin-cliente' }}"; keyType = 'string'; propertyName = 'sinBanco'; options = @{} }
    id = 'c1d2e3f4-0028-4b00-8b00-mayor0000028'; name = 'Redis Leer Sin Banco'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1672,480)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    # La hoja de tasas PUBLICADA (la misma que lee la app y el bot del detal; solo lectura, sin credenciales). De ahi salen los
    # precios del mayor para los pedidos a BINANCE y ZELLE (27/11). Si Google no contesta, sigue: la vista previa avisa que no pudo.
    parameters = @{ method = 'GET'; url = $URL_HOJA_TASAS; options = @{ timeout = 10000; response = @{ response = @{ responseFormat = 'text'; outputPropertyName = 'data' } } } }
    id = 'c1d2e3f4-0029-4b00-8b00-mayor0000029'; name = 'Leer Tasas'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(1848,480)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true
  },
  [ordered]@{
    # (23/12) Cuando piden la CUENTA, "Leer Tasas" baja la hoja de cuentas: la columna "País activo" se lee aparte, solo en ese caso.
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ $("Hace Falta Publicar?").first().json.motivo === "cuenta_dia" }}'; value2 = '={{true}}' } ) } }
    id = 'c1d2e3f4-0096-4b00-8b00-mayor0000096'; name = '¿Pide la Cuenta?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(1848,660)
  },
  [ordered]@{
    parameters = @{ method = 'GET'; url = $URL_SOLO_TASAS; options = @{ timeout = 10000; response = @{ response = @{ responseFormat = 'text'; outputPropertyName = 'data' } } } }
    id = 'c1d2e3f4-0097-4b00-8b00-mayor0000097'; name = 'Leer Paises Activos'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(1936,660)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true
  },
  [ordered]@{
    # Que moneda hay HOY, segun lo que dijo el equipo en el grupo de avisos ("hay usdt"). Lo guarda "Avisos: pasar cuentas y tasas" (21/12).
    parameters = @{ operation = 'get'; key = 'monedasJK'; keyType = 'string'; propertyName = 'monedas'; options = @{} }
    id = 'c1d2e3f4-0088-4b00-8b00-mayor0000088'; name = 'Redis Leer Monedas'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1936,300)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    # Cuanto se atrasa el turno de las cuentas cuando un dia se repite la de ayer (29/12, turno_cuentas_jk.js).
    parameters = @{ operation = 'get'; key = 'turnoCuentasJK'; keyType = 'string'; propertyName = 'turno'; options = @{} }
    id = 'c1d2e3f4-0098-4b00-8b00-mayor0000098'; name = 'Redis Leer Turno Cuentas'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(2160,300)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    # Lo que ha ido en los grupos de los paises desde que anotaron "hay bs hasta 3000": con eso se saca cuanto queda (22/12, saldo_moneda.js).
    # Trae tambien los borrados (un pedido borrado no resta). Sin ningun limite anotado hoy busca id = -1 y no trae nada. SOLO LEE.
    # (el mismo filtro va en build_mayor.ps1 y build_avisos_cuentas.ps1: test_saldo_moneda.mjs revisa que sean iguales)
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'transacciones_mayor_por_whatsapp'; returnAll = $true; filterType = 'string'
                    filterString = '={{ (() => { try { const v0 = $("Redis Leer Monedas").first().json.monedas, v = (typeof v0 === "string") ? JSON.parse(v0) : v0; const ts = Object.values(v.m || []).filter(x => x.e === "si" && x.max > 0 && x.t).map(x => x.t); if (v.dia !== new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10) || !ts.length) return "id=eq.-1"; return ["fecha_mensaje=gte." + new Date(Math.min(...ts)).toISOString(), "or=(" + ["venezuela", "banesco", "binance", "zelle", "colombia", "per", "chile", "argentina", "brasil", "paraguay", "xico", "panam", "cuba", "euro"].map(g => "datos->>grupo_nombre.ilike.*" + g + "*").join(",") + ",mensaje_id.like.BORRADO-*)", "order=id.asc"].join("&"); } catch(e) { return "id=eq.-1"; } })() }}' }
    id = 'c1d2e3f4-0089-4b00-8b00-mayor0000089'; name = 'Pedidos de Moneda'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1936,120)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # ¿Como pasa la operadora los pedidos de ESTE cliente en los grupos de paises? ("NOMBRE / RST" o "NOMBRE / CUENTA", 27/11).
    # Busca las cabeceras de los ultimos 45 dias que tengan la 1ra palabra del nombre del cliente ("Hace Falta Publicar?" la
    # saca); "Decidir Publicacion" se queda solo con las que son de verdad de este cliente.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'transacciones_mayor_por_whatsapp'; returnAll = $false; limit = 40; filterType = 'string'
                    filterString = '={{ "datos->>cabecera=ilike.*" + ($("Hace Falta Publicar?").first().json.cabecera || "sin-cliente-xyz") + "*&fecha_mensaje=gte." + new Date(Date.now() - 45 * 86400000).toISOString() + "&order=fecha_mensaje.desc" }}' }
    id = 'c1d2e3f4-0030-4b00-8b00-mayor0000030'; name = 'Formas de Pago Vistas'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(2024,480)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # El saldo del cliente (Parte B, 27/11): la vista saldo_mayor (sql/mayor_saldos.sql) trae el saldo CORRIDO y los movimientos de HOY.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'saldo_mayor'; returnAll = $false; limit = 1; filterType = 'string'
                    filterString = '={{ "grupo_jid=eq." + $("Cuando lo Llama el Bot").first().json.grupo.grupo_jid }}' }
    id = 'c1d2e3f4-0031-4b00-8b00-mayor0000031'; name = 'Saldo del Cliente'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(2200,480)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # La caja del banco y cobrador (30/11), vista caja_consulta (sql/mayor_cierre_dia.sql), una sola consulta con una "clave":
    #   "corte hasta aqui" -> 'banco:<grupo_jid>': lo cobrado HOY en este banco desde su ultimo corte (desglosado por cobrador);
    #   "recibido" (citando su corte) -> 'corte:<el mensaje citado>': de quien es ese corte y cuanto debe hoy;
    #   "cierre del dia" -> 'diario:<grupo_jid>:<AAAA-MM-DD>'.
    # Si el mensaje no es ninguna de las tres cosas, busca "nadie" y no trae nada.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'caja_consulta'; returnAll = $false; limit = 1; filterType = 'string'
                    filterString = '={{ "clave=eq." + (($("Hace Falta Publicar?").first().json.motivo === "corte") ? ("banco:" + ($("Decidir").first().json.grupo_jid || "nadie")) : ($("Hace Falta Publicar?").first().json.motivo === "recibido") ? ("corte:" + ((($("Decidir").first().json.datos) || {}).cita_id || "nadie")) : ($("Hace Falta Publicar?").first().json.motivo === "cierre_dia") ? ("diario:" + ($("Decidir").first().json.grupo_jid || "nadie") + ":" + new Date((Date.parse($("Decidir").first().json.fecha_mensaje || "") || Date.now()) - 5 * 3600000).toISOString().slice(0, 10)) : "nadie") }}' }
    id = 'c1d2e3f4-0038-4b00-8b00-mayor0000038'; name = 'Corte del Cobrador'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(2376,480)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # (21/12) En el corte y el cierre del grupo COBROS: lo cobrado HOY fila por fila, para separar cobros, gastos y entregas (la vista
    # caja_consulta los trae sumados). Con cualquier otro mensaje busca id = -1 y no trae nada.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'vigilancia_rst_mayor'; returnAll = $true; filterType = 'string'
                    filterString = '={{ (() => { const m = $("Hace Falta Publicar?").first().json.motivo, g = $("Cuando lo Llama el Bot").first().json.grupo || {}, d = $("Decidir").first().json; if ((m !== "corte" && m !== "cierre_dia") || !/cobros/i.test(g.nombre || "")) return "id=eq.-1"; const dia = new Date((Date.parse(d.fecha_mensaje || "") || Date.now()) - 5 * 3600000).toISOString().slice(0, 10); const ini = Date.parse(dia + "T05:00:00Z"); return "grupo_jid=eq." + d.grupo_jid + "&cobro=eq.cobrado&cobro_en=gte." + new Date(ini).toISOString() + "&cobro_en=lt." + new Date(ini + 86400000).toISOString(); })() }}' }
    id = 'c1d2e3f4-0085-4b00-8b00-mayor0000085'; name = 'Filas de Cobros'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(2464,660)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # (21/12) La suma del cobrador ("2.404,85$ ✅") puede llegar 2 segundos despues de su "Corte", cuando el bot todavia no ha guardado la
    # suya: no encontraba con que comparar y no avisaba. Solo ese mensaje espera 15 segundos; los demas siguen de una.
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ $json.motivo === "suma_cobrador" }}'; value2 = '={{true}}' } ) } }
    id = 'c1d2e3f4-0086-4b00-8b00-mayor0000086'; name = '¿Es la Suma del Cobrador?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(1144,120)
  },
  [ordered]@{
    parameters = @{ amount = 15; unit = 'seconds' }
    id = 'c1d2e3f4-0087-4b00-8b00-mayor0000087'; name = 'Esperar el Corte'; type = 'n8n-nodes-base.wait'; typeVersion = 1.1; position = @(1320,120)
  },
  [ordered]@{
    # Solo las FOTOS del cliente van a la IA (cuesta plata): lo demas sigue directo a "Decidir Publicacion".
    parameters = [ordered]@{ conditions = [ordered]@{
        options = [ordered]@{ version = 2; typeValidation = 'loose'; leftValue = ''; caseSensitive = $true }
        conditions = @( ,[ordered]@{ id = 'foto-pago-1'; leftValue = '={{ $("Hace Falta Publicar?").first().json.motivo === "foto" || !!$("Revisar Borrado").first().json.comprobante_id }}'; rightValue = $true; operator = [ordered]@{ operation = 'equals'; type = 'boolean' } } )
        combinator = 'and' }; options = @{} }
    id = 'c1d2e3f4-0032-4b00-8b00-mayor0000032'; name = '¿Foto de Pago?'; type = 'n8n-nodes-base.if'; typeVersion = 2.2; position = @(2552,480)
  },
  [ordered]@{
    # Baja la foto de Evolution (igual que "Bot JK - Procesar Media" del detal).
    parameters = [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/chat/getBase64FromMediaMessage/BOT%20JK%20Kelvin'
                    authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify({ message: { key: { id: $("Revisar Borrado").first().json.comprobante_id || $("Decidir").first().json.mensaje_id } }, convertToMp4: false }) }}'; options = @{ timeout = 30000 } }
    id = 'c1d2e3f4-0033-4b00-8b00-mayor0000033'; name = 'Descargar Foto'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(2728,660)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; alwaysOutputData = $true; credentials = $evoHeaderCred
  },
  [ordered]@{
    parameters = @{ jsCode = $fotoABinarioCode }
    id = 'c1d2e3f4-0034-4b00-8b00-mayor0000034'; name = 'Foto a Binario'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(2904,660)
  },
  [ordered]@{
    # GPT-4o-mini lee la foto (el mismo modelo y la misma credencial que el detal). Solo dice que es y, si es un pago, cuanto.
    parameters = [ordered]@{ resource = 'image'; operation = 'analyze'; inputType = 'base64'; binaryPropertyName = 'data'; text = $PROMPT_LEER_PAGO
                    modelId = [ordered]@{ __rl = $true; mode = 'list'; value = 'gpt-4o-mini'; cachedResultName = 'gpt-4o-mini' }; options = @{} }
    id = 'c1d2e3f4-0035-4b00-8b00-mayor0000035'; name = 'Leer Pago'; type = '@n8n/n8n-nodes-langchain.openAi'; typeVersion = 1.8; position = @(3080,660)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; alwaysOutputData = $true
    credentials = @{ openAiApi = @{ id = '44lRGIyEnSk1lMc5'; name = 'cambios jk para n8n' } }
  },
  [ordered]@{
    # Los pagos y pedidos que "Decidir Publicacion" saco de este mensaje (Parte B): uno por fila, para "Guardar Movimientos".
    parameters = @{ jsCode = $armarMovimientosCode }
    id = 'c1d2e3f4-0036-4b00-8b00-mayor0000036'; name = 'Armar Movimientos'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(3432,-60)
  },
  [ordered]@{
    # Se anotan en movimientos_mayor (sql/mayor_saldos.sql). La "clave" es unica: un mismo mensaje no se cuenta dos veces.
    parameters = @{ resource = 'row'; operation = 'create'; tableId = 'movimientos_mayor'; dataToSend = 'autoMapInputData' }
    id = 'c1d2e3f4-0037-4b00-8b00-mayor0000037'; name = 'Guardar Movimientos'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(3608,-60)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  [ordered]@{
    # El corte que pidio un cobrador (27/11), para "Guardar Corte".
    parameters = @{ jsCode = $armarCorteCode }
    id = 'c1d2e3f4-0039-4b00-8b00-mayor0000039'; name = 'Armar Corte'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(3432,-240)
  },
  [ordered]@{
    # Se guarda en cortes_cobradores (sql/mayor_caja_cobradores.sql): el proximo corte de ese cobrador cuenta desde aqui.
    parameters = @{ resource = 'row'; operation = 'create'; tableId = 'cortes_cobradores'; dataToSend = 'autoMapInputData' }
    id = 'c1d2e3f4-0040-4b00-8b00-mayor0000040'; name = 'Guardar Corte'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(3608,-240)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  [ordered]@{
    # El "recibido" de Kelvin o de la operadora citando el corte de un cobrador (27/11), para "Guardar Entrega".
    parameters = @{ jsCode = $armarEntregaCode }
    id = 'c1d2e3f4-0041-4b00-8b00-mayor0000041'; name = 'Armar Entrega'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(3432,-420)
  },
  [ordered]@{
    # Se guarda en entregas_cobradores: lo que el cobrador ya entrego se le resta de lo que debe (caja_cobradores).
    parameters = @{ resource = 'row'; operation = 'create'; tableId = 'entregas_cobradores'; dataToSend = 'autoMapInputData' }
    id = 'c1d2e3f4-0042-4b00-8b00-mayor0000042'; name = 'Guardar Entrega'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(3608,-420)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  [ordered]@{
    # Anulacion de pagos/pedidos citados con "no cayo" / "reboto" / "anular" (01/12).
    parameters = @{ jsCode = $armarAnulacionCode }
    id = 'c1d2e3f4-0043-4b00-8b00-mayor0000043'; name = 'Armar Anulacion'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(3432,-580)
  },
  [ordered]@{
    # Marca estado='anulado' en movimientos_mayor por grupo_jid + mensaje_id citado. (31/12) Y origen='bot', aunque ya lo hubiera anulado la X
    # de Captures: asi, si despues quitan la X, no se vuelve a sumar (ver "CAPTURE CONFIRMADO").
    parameters = @{ resource = 'row'; operation = 'update'; tableId = 'movimientos_mayor'; filterType = 'manual'; matchType = 'allFilters'
                    # (21/12) filtro MANUAL: con el de texto solo se anulaba el primero cuando venian varios
                    filters = @{ conditions = @( @{ keyName = 'grupo_jid'; condition = 'eq'; keyValue = '={{ $json.grupo_jid }}' },
                                                 @{ keyName = 'mensaje_id'; condition = 'eq'; keyValue = '={{ $json.mensaje_id }}' } ) }
                    dataToSend = 'defineBelow'
                    fieldsUi = @{ fieldValues = @( @{ fieldId = 'estado'; fieldValue = 'anulado' }, @{ fieldId = 'origen'; fieldValue = 'bot' } ) } }
    id = 'c1d2e3f4-0044-4b00-8b00-mayor0000044'; name = 'Anular Movimiento'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(3608,-580)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  [ordered]@{
    # (12/12) Las publicaciones viejas a las que se les contesto "NO COBRAR" (el cliente edito o anulo el retiro).
    parameters = @{ jsCode = $armarNoCobrarCode }
    id = 'c1d2e3f4-0060-4b00-8b00-mayor0000060'; name = 'Armar No Cobrar'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(3432,-740)
  },
  [ordered]@{
    # Las pasa a 'verificar' en vigilancia_rst_mayor (solo las que seguian 'pendiente'). Filtro MANUAL: puede haber varias.
    parameters = @{ resource = 'row'; operation = 'update'; tableId = 'vigilancia_rst_mayor'; filterType = 'manual'; matchType = 'allFilters'
                    filters = @{ conditions = @( @{ keyName = 'grupo_jid'; condition = 'eq'; keyValue = '={{ $json.grupo_jid }}' },
                                                 @{ keyName = 'mensaje_id'; condition = 'eq'; keyValue = '={{ $json.mensaje_id }}' },
                                                 @{ keyName = 'cobro'; condition = 'eq'; keyValue = 'pendiente' } ) }
                    dataToSend = 'defineBelow'
                    fieldsUi = @{ fieldValues = @(
                      @{ fieldId = 'cobro'; fieldValue = 'verificar' },
                      @{ fieldId = 'cobro_en'; fieldValue = '={{ new Date().toISOString() }}' },
                      @{ fieldId = 'cobro_emoji'; fieldValue = 'NO COBRAR' } ) } }
    id = 'c1d2e3f4-0061-4b00-8b00-mayor0000061'; name = 'Marcar No Cobrar'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(3608,-740)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  [ordered]@{
    # (16/12) Monto citado sobre un RST en un grupo de banco ("300") para actualizar su resumen y que sume en el corte.
    parameters = @{ jsCode = $armarMontoVigCode }
    id = 'c1d2e3f4-0068-4b00-8b00-mayor0000068'; name = 'Armar Monto Vig'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(3432,-900)
  },
  [ordered]@{
    # Actualiza solo "resumen" en vigilancia_rst_mayor (conserva cobro/cobro_en/cobrado_por).
    parameters = @{ resource = 'row'; operation = 'update'; tableId = 'vigilancia_rst_mayor'; filterType = 'manual'; matchType = 'allFilters'
                    filters = @{ conditions = @( @{ keyName = 'grupo_jid'; condition = 'eq'; keyValue = '={{ $json.grupo_jid }}' },
                                                 @{ keyName = 'mensaje_id'; condition = 'eq'; keyValue = '={{ $json.mensaje_id }}' } ) }
                    dataToSend = 'defineBelow'
                    fieldsUi = @{ fieldValues = @( @{ fieldId = 'resumen'; fieldValue = '={{ $json.resumen }}' } ) } }
    id = 'c1d2e3f4-0069-4b00-8b00-mayor0000069'; name = 'Actualizar Monto Vig'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(3608,-900)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  [ordered]@{
    # (16/12) Consolidado de cortes/cierres de bancos hacia COBROS tras 5 minutos sin nuevos cortes (17/12; antes 1 minuto).
    parameters = @{ jsCode = $armarConsolidadoCode }
    id = 'c1d2e3f4-0070-4b00-8b00-mayor0000070'; name = 'Armar Consolidado'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(3960,1100)
  },
  [ordered]@{
    parameters = @{ operation = 'get'; key = 'consolidadoCobros:tanda'; keyType = 'string'; propertyName = 'tanda'; options = @{} }
    id = 'c1d2e3f4-0071-4b00-8b00-mayor0000071'; name = 'Leer Tanda Cobros'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(4180,1100)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ jsCode = $agregarTandaCobrosCode }
    id = 'c1d2e3f4-0072-4b00-8b00-mayor0000072'; name = 'Agregar a Tanda Cobros'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(4400,1100)
  },
  [ordered]@{
    parameters = @{ operation = 'set'; key = '={{ $json.clave }}'; value = '={{ $json.valor }}'; keyType = 'string'; expire = $true; ttl = 3600 }
    id = 'c1d2e3f4-0073-4b00-8b00-mayor0000073'; name = 'Guardar Tanda Cobros'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(4620,1100)
    onError = 'continueRegularOutput'; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ amount = 5; unit = 'minutes' }
    id = 'c1d2e3f4-0074-4b00-8b00-mayor0000074'; name = 'Esperar 5 Minutos Cobros'; type = 'n8n-nodes-base.wait'; typeVersion = 1.1; position = @(4840,1100)
  },
  [ordered]@{
    parameters = @{ operation = 'get'; key = 'consolidadoCobros:tanda'; keyType = 'string'; propertyName = 'tanda'; options = @{} }
    id = 'c1d2e3f4-0075-4b00-8b00-mayor0000075'; name = 'Verificar Tanda Cobros'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(5060,1100)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'vigilancia_rst_mayor'; returnAll = $true; filterType = 'string'
                    filterString = '={{ "grupo_jid=eq." + $("Agregar a Tanda Cobros").first().json.cobros_jid + "&cobro=eq.cobrado&recibido_en=gte." + $("Agregar a Tanda Cobros").first().json.dia + "T05:00:00Z" }}' }
    id = 'c1d2e3f4-0076-4b00-8b00-mayor0000076'; name = 'Leer Gastos Cobros'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(5280,1100)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ operation = 'get'; key = 'consolidadoCobros:ultimo'; keyType = 'string'; propertyName = 'ultimo'; options = @{} }
    id = 'c1d2e3f4-0077-4b00-8b00-mayor0000077'; name = 'Leer Ultimo Consolidado'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(5500,1100)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ jsCode = $armarResumenCobrosCode }
    id = 'c1d2e3f4-0078-4b00-8b00-mayor0000078'; name = 'Armar Resumen Cobros'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(5720,1100)
  },
  [ordered]@{
    parameters = @{ method = 'POST'; url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
                    authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify({ number: $json.jid, text: $json.texto }) }}'
                    options = @{ timeout = 60000 } }
    id = 'c1d2e3f4-0079-4b00-8b00-mayor0000079'; name = 'Enviar Resumen a Cobros'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(5940,1100)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; alwaysOutputData = $true; credentials = $evoHeaderCred
  },
  [ordered]@{
    parameters = @{ operation = 'set'; key = 'consolidadoCobros:tanda'; value = '{}'; keyType = 'string'; expire = $true; ttl = 60 }
    id = 'c1d2e3f4-0080-4b00-8b00-mayor0000080'; name = 'Limpiar Tanda Cobros'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(6160,1020)
    onError = 'continueRegularOutput'; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ operation = 'set'; key = 'consolidadoCobros:ultimo'; value = '={{ $("Armar Resumen Cobros").first().json.ultimo_valor }}'; keyType = 'string'; expire = $true; ttl = 86400 }
    id = 'c1d2e3f4-0081-4b00-8b00-mayor0000081'; name = 'Guardar Ultimo Consolidado'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(6160,1200)
    onError = 'continueRegularOutput'; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ jsCode = $decidirPublicacionCode }
    id = 'c1d2e3f4-0013-4b00-8b00-mayor0000013'; name = 'Decidir Publicacion'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(3256,300)
  },
  [ordered]@{
    # UN nodo para texto, sticker, imagen y reaccion (❌ al anular un RST publicado, 14/12).
    # En modo ensayo el unico destino es el grupo de avisos.
    parameters = @{ method = 'POST'; url = '={{ "http://evolution-api:8080/message/" + ($json.tipo === "sticker" ? "sendSticker" : $json.tipo === "imagen" ? "sendMedia" : $json.tipo === "reaccion" ? "sendReaction" : "sendText") + "/BOT%20JK%20Kelvin" }}'
                    authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify($json.tipo === "sticker" ? { number: $json.jid, sticker: $json.sticker } : $json.tipo === "imagen" ? { number: $json.jid, mediatype: "image", mimetype: ($json.mimetype || "image/jpeg"), media: $json.base64, caption: ($json.caption || ""), fileName: "pago.jpg" } : $json.tipo === "reaccion" ? { key: { remoteJid: $json.jid, fromMe: true, id: $json.reaccionar_id }, reaction: ($json.emoji || "❌") } : Object.assign({ number: $json.jid, text: $json.texto }, $json.citar ? { quoted: { key: { id: $json.citar } } } : {})) }}'
                    options = @{ timeout = 60000 } }
    id = 'c1d2e3f4-0014-4b00-8b00-mayor0000014'; name = 'Enviar'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(3432,300)
    onError = 'continueRegularOutput'; retryOnFail = $false; alwaysOutputData = $true
    credentials = $evoHeaderCred
  },
  [ordered]@{
    # (Kelvin, 15/12) ¿Es una vista previa de ENSAYO? Esa no sale por WhatsApp (va a "Sin Enviar (Ensayo)"); lo real va a "Enviar".
    parameters = @{ conditions = @{ boolean = @( @{ value1 = ('={{ $json.etapa === "ensayo" && ' + $(if ($AVISAR_ENSAYOS) { 'false' } else { 'true' }) + ' }}'); value2 = '={{true}}' } ) } }
    id = 'c1d2e3f4-0062-4b00-8b00-mayor0000062'; name = '¿Es Solo Ensayo?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(3344,140)
  },
  [ordered]@{
    parameters = @{ mode = 'runOnceForEachItem'; jsCode = $sinEnviarCode }
    id = 'c1d2e3f4-0063-4b00-8b00-mayor0000063'; name = 'Sin Enviar (Ensayo)'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(3608,140)
  },
  [ordered]@{
    # Si fallo y llevaba cita (el mensaje citado a veces ya no esta en Evolution), se reintenta SIN cita:
    # una cita que no funcione nunca puede dejar a un cliente sin su respuesta.
    # (y si fallo una FOTO, se manda su texto: en ensayo la vista previa; en Captures el nombre del cliente con la nota, 08/12)
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ !!$json.error && (!!$("Decidir Publicacion").item.json.citar || $("Decidir Publicacion").item.json.tipo === "imagen") }}'; value2 = '={{true}}' } ) } }
    id = 'c1d2e3f4-0015-4b00-8b00-mayor0000015'; name = 'Fallo la Cita?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(3608,300)
  },
  [ordered]@{
    parameters = @{ method = 'POST'; url = '={{ "http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin" }}'
                    authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify({ number: $("Decidir Publicacion").item.json.jid, text: $("Decidir Publicacion").item.json.texto }) }}'
                    options = @{ timeout = 60000 } }
    id = 'c1d2e3f4-0016-4b00-8b00-mayor0000016'; name = 'Reenviar sin Cita'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(3784,480)
    onError = 'continueRegularOutput'; retryOnFail = $false; alwaysOutputData = $true
    credentials = $evoHeaderCred
  },
  [ordered]@{
    # La fila del mensaje queda con su estado (publicado, falta_datos, ensayo...). Si el envio fallo: error_envio.
    # Filtro MANUAL (10/12): con filterType 'string' el nodo de Supabase de esta version de n8n va PEGANDO el filtro de un item
    # al del siguiente ("id=eq.1?id=eq.1..." -> error): en REAL cada RST manda 3 cosas (sticker, banco, vista previa) y solo
    # se anotaba la primera. Ahora se anotan todas; y si una fallo, "error_envio" no lo pisa la que sale bien despues.
    parameters = @{ resource = 'row'; operation = 'update'; tableId = 'transacciones_mayor_por_whatsapp'; filterType = 'manual'; matchType = 'allFilters'
                    filters = @{ conditions = @( @{ keyName = 'id'; condition = 'eq'; keyValue = '={{ $("Decidir Publicacion").item.json.fila_id }}' },
                                                 @{ keyName = 'estado'; condition = 'neq'; keyValue = 'error_envio' } ) }
                    dataToSend = 'defineBelow'
                    fieldsUi = @{ fieldValues = @(
                      @{ fieldId = 'estado'; fieldValue = '={{ $json.error ? "error_envio" : $("Decidir Publicacion").item.json.estado_fila }}' },
                      @{ fieldId = 'grupo_destino'; fieldValue = '={{ $("Decidir Publicacion").item.json.grupo_destino || "" }}' } ) } }
    id = 'c1d2e3f4-0017-4b00-8b00-mayor0000017'; name = 'Actualizar Fila'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(3960,120)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ jsCode = $armarMapaCode }
    id = 'c1d2e3f4-0018-4b00-8b00-mayor0000018'; name = 'Armar Mapa'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(3960,300)
  },
  [ordered]@{
    # Cada valor trae su propio tiempo de vida (ttl en segundos): la publicacion 7 dias, el permiso de JEP unas horas o minutos.
    parameters = @{ operation = 'set'; key = '={{ $json.clave }}'; value = '={{ $json.valor }}'; keyType = 'string'; expire = $true; ttl = ('={{ $json.ttl || ' + ($HORAS_MAPA_PUBLICACION * 3600) + ' }}') }
    id = 'c1d2e3f4-0019-4b00-8b00-mayor0000019'; name = 'Redis Guardar Publicacion'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(4136,300)
    onError = 'continueRegularOutput'; credentials = $redisCred
  },
  # ----- ALERTAS DE VENCIMIENTO (protocolo, seccion 7): reacciones de los cobradores y RST vigilados -----
  [ordered]@{
    # Una reaccion (o una respuesta con emoji) a un mensaje de un grupo de banco: cobrado / no cobrado. No registra ninguna fila.
    parameters = @{ jsCode = $entenderCobroCode }
    id = 'c1d2e3f4-0020-4b00-8b00-mayor0000020'; name = 'Entender Cobro'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(176,700)
  },
  [ordered]@{
    # Anota el estado en la tabla vigilancia_rst_mayor. Si ese mensaje no esta vigilado, no actualiza nada.
    parameters = @{ resource = 'row'; operation = 'update'; tableId = 'vigilancia_rst_mayor'; filterType = 'string'
                    # Una X o un "pendiente" nunca pisa un "verificar" / "se dañó" (ya se pidio un RST nuevo).
                    filterString = '={{ "grupo_jid=eq." + $json.grupo_jid + "&mensaje_id=eq." + $json.mensaje_id + ($json.soloPendiente ? "&cobro=not.in.(verificar,danado)" : "") }}'; dataToSend = 'defineBelow'
                    fieldsUi = @{ fieldValues = @(
                      @{ fieldId = 'cobro'; fieldValue = '={{ $json.cobro }}' },
                      @{ fieldId = 'cobro_en'; fieldValue = '={{ new Date().toISOString() }}' },
                      @{ fieldId = 'cobro_emoji'; fieldValue = '={{ $json.emoji || "" }}' },
                      # quien lo marco cobrado (la caja de cada cobrador, 27/11; columnas de sql/mayor_caja_cobradores.sql). Si se desmarca, se borra.
                      @{ fieldId = 'cobrado_por'; fieldValue = '={{ $json.cobro === "cobrado" ? ($json.por || "") : "" }}' },
                      @{ fieldId = 'cobrado_por_nombre'; fieldValue = '={{ $json.cobro === "cobrado" ? ($json.por_nombre || "") : "" }}' } ) } }
    # alwaysOutputData: si no encontro la fila (sale vacio), "¿Cobro Anotado?" manda a reintentar (21/12).
    id = 'c1d2e3f4-0021-4b00-8b00-mayor0000021'; name = 'Marcar Cobro'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(352,700)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # (21/12) El cobrador escribio "-7000$ Entregado Juan" y le puso el ✅ a los 3 segundos, pero el bot tarda unos 8 en anotar el mensaje:
    # el ✅ no encontro la fila y quedo pendiente. Si no se anoto nada, se espera y se intenta UNA vez mas.
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ !!$json.id }}'; value2 = '={{true}}' } ) } }
    id = 'c1d2e3f4-0082-4b00-8b00-mayor0000082'; name = '¿Cobro Anotado?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(576,1080)
  },
  [ordered]@{
    parameters = @{ amount = 20; unit = 'seconds' }
    id = 'c1d2e3f4-0083-4b00-8b00-mayor0000083'; name = 'Esperar para Reintentar'; type = 'n8n-nodes-base.wait'; typeVersion = 1.1; position = @(752,1080)
  },
  [ordered]@{
    # El reintento no pisa una marca mas nueva: solo escribe si la fila no tiene marca, si la que tiene es anterior a esta, o si la puso
    # otro reintento (lleva "⏱"; los reintentos salen en el mismo orden en que se marcaron). Un mensaje que no se vigila sigue sin anotarse.
    parameters = @{ resource = 'row'; operation = 'update'; tableId = 'vigilancia_rst_mayor'; filterType = 'string'
                    filterString = '={{ (() => { const c = $("Entender Cobro").first().json; return "grupo_jid=eq." + c.grupo_jid + "&mensaje_id=eq." + c.mensaje_id + (c.soloPendiente ? "&cobro=not.in.(verificar,danado)" : "") + "&or=(cobro_en.is.null,cobro_en.lt." + new Date(c.marca_ts).toISOString() + ",cobro_emoji.like.*⏱)"; })() }}'; dataToSend = 'defineBelow'
                    fieldsUi = @{ fieldValues = @(
                      @{ fieldId = 'cobro'; fieldValue = '={{ $("Entender Cobro").first().json.cobro }}' },
                      @{ fieldId = 'cobro_en'; fieldValue = '={{ new Date().toISOString() }}' },
                      @{ fieldId = 'cobro_emoji'; fieldValue = '={{ ($("Entender Cobro").first().json.emoji || "") + "⏱" }}' },
                      @{ fieldId = 'cobrado_por'; fieldValue = '={{ $("Entender Cobro").first().json.cobro === "cobrado" ? ($("Entender Cobro").first().json.por || "") : "" }}' },
                      @{ fieldId = 'cobrado_por_nombre'; fieldValue = '={{ $("Entender Cobro").first().json.cobro === "cobrado" ? ($("Entender Cobro").first().json.por_nombre || "") : "" }}' } ) } }
    id = 'c1d2e3f4-0084-4b00-8b00-mayor0000084'; name = 'Marcar Cobro (Reintento)'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(928,1080)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  # ----- SALDO DISPONIBLE (21/12): la respuesta del bot a cada entrega anotada en COBROS -----
  [ordered]@{
    parameters = @{ jsCode = $entregaAnotadaCode }
    id = 'c1d2e3f4-0088-4b00-8b00-mayor0000088'; name = 'Entrega Anotada'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1144,1260)
  },
  [ordered]@{
    # Cuantas veces se marco esta entrega: solo se contesta la primera.
    parameters = @{ operation = 'incr'; key = '={{ $json.clave }}'; expire = $true; ttl = 172800 }
    id = 'c1d2e3f4-0089-4b00-8b00-mayor0000089'; name = 'Contar Saldo'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1320,1260)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    # Los cortes de hoy de todos los grupos.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'cortes_cobradores'; returnAll = $true; filterType = 'string'
                    filterString = '={{ "hasta=gte." + $("Entrega Anotada").first().json.desde }}' }
    id = 'c1d2e3f4-0090-4b00-8b00-mayor0000090'; name = 'Cortes de Hoy'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1496,1260)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # Lo cobrado hoy en todos los grupos: de aqui salen las entregas, los gastos y lo que entro en un cierre sin corte.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'vigilancia_rst_mayor'; returnAll = $true; filterType = 'string'
                    filterString = '={{ "cobro=eq.cobrado&cobro_en=gte." + $("Entrega Anotada").first().json.desde }}' }
    id = 'c1d2e3f4-0091-4b00-8b00-mayor0000091'; name = 'Cobrado de Hoy'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1672,1260)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # Los mensajes que piden el cierre del dia ("Armar Saldo Disponible" descarta los demas).
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'transacciones_mayor_por_whatsapp'; returnAll = $true; filterType = 'string'
                    filterString = '={{ "fecha_mensaje=gte." + $("Entrega Anotada").first().json.desde + "&or=(texto.ilike.*cierre*,texto.ilike.*corte*,texto.ilike.*reporte*)" }}' }
    id = 'c1d2e3f4-0092-4b00-8b00-mayor0000092'; name = 'Cierres de Hoy'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1848,1260)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # El nombre de cada grupo, para el desglose.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'grupos_mayor'; returnAll = $true; filterType = 'string'
                    filterString = 'tipo=eq.destino' }
    id = 'c1d2e3f4-0093-4b00-8b00-mayor0000093'; name = 'Nombres de Grupos'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(2024,1260)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ jsCode = $armarSaldoCode }
    id = 'c1d2e3f4-0094-4b00-8b00-mayor0000094'; name = 'Armar Saldo Disponible'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(2200,1260)
  },
  [ordered]@{
    # Contesta en COBROS citando la entrega.
    parameters = @{ method = 'POST'; url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
                    authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify(Object.assign({ number: $json.jid, text: $json.texto }, $json.citar ? { quoted: { key: { id: $json.citar } } } : {})) }}'
                    options = @{ timeout = 60000 } }
    id = 'c1d2e3f4-0095-4b00-8b00-mayor0000095'; name = 'Enviar Saldo Disponible'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(2376,1260)
    onError = 'continueRegularOutput'; credentials = $evoHeaderCred
  },
  [ordered]@{
    # Solo inicia la espera de 1 min si es cobrado o no_cobrado (no si quito la reaccion o la puso el propio bot, 15/12).
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ !!$("Entender Cobro").first().json.debeReaccionar }}'; value2 = '={{true}}' } ) } }
    id = 'c1d2e3f4-0062-4b00-8b00-mayor0000062'; name = '¿Avisar Cobro Cliente?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(576,700)
  },
  [ordered]@{
    # Espera 1 minuto por si el cobrador corrige o quita el emoji antes de reaccionar al cliente.
    parameters = @{ amount = 1; unit = 'minutes' }
    id = 'c1d2e3f4-0063-4b00-8b00-mayor0000063'; name = 'Esperar 1 Minuto'; type = 'n8n-nodes-base.wait'; typeVersion = 1.1; position = @(796,700)
  },
  [ordered]@{
    # Busca en Redis a que cliente y mensaje original corresponde esta publicacion del banco.
    parameters = @{ operation = 'get'; key = '={{ "mayorPub:" + $("Entender Cobro").first().json.mensaje_id }}'; keyType = 'string'; propertyName = 'pub'; options = @{} }
    id = 'c1d2e3f4-0064-4b00-8b00-mayor0000064'; name = 'Leer Pub Cobro'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1016,700)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    # Revisa como quedo la fila en vigilancia_rst_mayor despues del minuto (por si el cobrador cambio o quito el emoji).
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'vigilancia_rst_mayor'; returnAll = $true; filterType = 'string'
                    filterString = '={{ "grupo_jid=eq." + $("Entender Cobro").first().json.grupo_jid + "&mensaje_id=eq." + $("Entender Cobro").first().json.mensaje_id }}' }
    id = 'c1d2e3f4-0065-4b00-8b00-mayor0000065'; name = 'Verificar Cobro Actual'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1236,700)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ jsCode = $decidirReaccionClienteCode }
    id = 'c1d2e3f4-0066-4b00-8b00-mayor0000066'; name = 'Decidir Reaccion Cliente'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1456,700)
  },
  [ordered]@{
    # Reacciona ✅ (cobrado) o ❌ (no cobrado) sobre el mensaje original del cliente en su grupo.
    parameters = @{ method = 'POST'; url = 'http://evolution-api:8080/message/sendReaction/BOT%20JK%20Kelvin'
                    authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify({ key: $json.key, reaction: $json.reaction }) }}'
                    options = @{ timeout = 30000 } }
    id = 'c1d2e3f4-0067-4b00-8b00-mayor0000067'; name = 'Reaccionar al Cliente'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(1676,700)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; credentials = $evoHeaderCred
  },
  # ----- CAPTURE CONFIRMADO (31/12): la marca del equipo en Captures USDT pasa al mensaje del cliente. Fila de arriba del lienzo: n8n corre
  # primero la rama mas alta, asi la marca se anota de una y no espera los 20 segundos del reintento de los RST. -----
  [ordered]@{
    parameters = @{ jsCode = $marcaCaptureCode }
    id = 'c1d2e3f4-0114-4b00-8b00-mayor0000114'; name = '2.1 Marca en Captures'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(396,-1060)
  },
  [ordered]@{
    # Cada marca en su casilla: dos marcas casi juntas no se borran una a la otra.
    parameters = @{ operation = 'set'; key = '={{ "capturaMarcas:" + $json.capture_id }}'; value = '={{ $json.valor }}'; keyType = 'hash'; valueIsJSON = $true; expire = $true; ttl = 691200 }
    id = 'c1d2e3f4-0115-4b00-8b00-mayor0000115'; name = '2.2 Guardar Marca'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(616,-1060)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    # Por si corrigen o quitan el emoji.
    parameters = @{ amount = 1; unit = 'minutes' }
    id = 'c1d2e3f4-0116-4b00-8b00-mayor0000116'; name = '2.3 Esperar 1 Minuto Capture'; type = 'n8n-nodes-base.wait'; typeVersion = 1.1; position = @(836,-1060)
  },
  [ordered]@{
    parameters = @{ operation = 'get'; key = '={{ "capturaPub:" + $("2.1 Marca en Captures").first().json.capture_id }}'; keyType = 'string'; propertyName = 'cap'; options = @{} }
    id = 'c1d2e3f4-0117-4b00-8b00-mayor0000117'; name = '2.4 Leer Capture'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1056,-1060)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ operation = 'get'; key = '={{ "capturaMarcas:" + $("2.1 Marca en Captures").first().json.capture_id }}'; keyType = 'hash'; propertyName = 'marcas'; options = @{} }
    id = 'c1d2e3f4-0118-4b00-8b00-mayor0000118'; name = '2.5 Leer Marcas'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1276,-1060)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ jsCode = $decidirCaptureCode }
    id = 'c1d2e3f4-0119-4b00-8b00-mayor0000119'; name = '2.6 Decidir Marca Cliente'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1496,-1060)
  },
  # El saldo va ANTES que la marca al cliente: WhatsApp puede tardar y una marca mas nueva no debe adelantarse.
  [ordered]@{
    # Como esta ese pago ANTES de tocarlo.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'movimientos_mayor'; returnAll = $true; filterType = 'string'
                    filterString = '={{ "tipo=eq.pago&grupo_jid=eq." + $("2.6 Decidir Marca Cliente").first().json.pub.cliente_jid + "&mensaje_id=eq." + $("2.6 Decidir Marca Cliente").first().json.pub.id_msg_cliente }}' }
    id = 'c1d2e3f4-0123-4b00-8b00-mayor0000123'; name = '2.7 Leer Abono'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1716,-1060)
    executeOnce = $true; onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 3; waitBetweenTries = 1000; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # Con la X: ok -> anulado/manual. Sin la X: anulado/manual -> ok. El monto no se toca. Si ya estaba asi (o lo anulo "no cayo"), no cambia nada.
    parameters = @{ resource = 'row'; operation = 'update'; tableId = 'movimientos_mayor'; filterType = 'manual'; matchType = 'allFilters'
                    filters = @{ conditions = @( @{ keyName = 'grupo_jid'; condition = 'eq'; keyValue = '={{ $("2.6 Decidir Marca Cliente").first().json.pub.cliente_jid }}' },
                                                 @{ keyName = 'mensaje_id'; condition = 'eq'; keyValue = '={{ $("2.6 Decidir Marca Cliente").first().json.pub.id_msg_cliente }}' },
                                                 @{ keyName = 'tipo'; condition = 'eq'; keyValue = 'pago' },
                                                 @{ keyName = 'estado'; condition = 'eq'; keyValue = '={{ $("2.6 Decidir Marca Cliente").first().json.resta ? "ok" : "anulado" }}' },
                                                 @{ keyName = 'origen'; condition = 'eq'; keyValue = '={{ $("2.6 Decidir Marca Cliente").first().json.resta ? "bot" : "manual" }}' } ) }
                    dataToSend = 'defineBelow'
                    fieldsUi = @{ fieldValues = @( @{ fieldId = 'estado'; fieldValue = '={{ $("2.6 Decidir Marca Cliente").first().json.resta ? "anulado" : "ok" }}' },
                                                   @{ fieldId = 'origen'; fieldValue = '={{ $("2.6 Decidir Marca Cliente").first().json.resta ? "manual" : "bot" }}' } ) } }
    id = 'c1d2e3f4-0127-4b00-8b00-mayor0000127'; name = '2.8 Restar o Volver a Sumar'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1936,-1060)
    executeOnce = $true; onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 3; waitBetweenTries = 1000; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # Como quedo de verdad: el aviso sale de aqui.
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'movimientos_mayor'; returnAll = $true; filterType = 'string'
                    filterString = '={{ "tipo=eq.pago&grupo_jid=eq." + $("2.6 Decidir Marca Cliente").first().json.pub.cliente_jid + "&mensaje_id=eq." + $("2.6 Decidir Marca Cliente").first().json.pub.id_msg_cliente }}' }
    id = 'c1d2e3f4-0128-4b00-8b00-mayor0000128'; name = '2.9 Comprobar Abono'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(2156,-1060)
    executeOnce = $true; onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 3; waitBetweenTries = 1000; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = 'saldo_mayor'; returnAll = $false; limit = 1; filterType = 'string'
                    filterString = '={{ "grupo_jid=eq." + $("2.6 Decidir Marca Cliente").first().json.pub.cliente_jid }}' }
    id = 'c1d2e3f4-0129-4b00-8b00-mayor0000129'; name = '2.10 Leer Saldo'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(2376,-1060)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  [ordered]@{
    # false: el cliente ya tiene esa marca, no se le repite.
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ $("2.6 Decidir Marca Cliente").first().json.cambia }}'; value2 = '={{true}}' } ) } }
    id = 'c1d2e3f4-0122-4b00-8b00-mayor0000122'; name = '2.11 Cambia la Marca?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(2596,-1060)
  },
  [ordered]@{
    # ✅ cayo, ❌ no cayo, vacio = quitar la que tenia.
    parameters = @{ method = 'POST'; url = 'http://evolution-api:8080/message/sendReaction/BOT%20JK%20Kelvin'
                    authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify({ key: $("2.6 Decidir Marca Cliente").first().json.key, reaction: $("2.6 Decidir Marca Cliente").first().json.reaction }) }}'
                    options = @{ timeout = 30000 } }
    id = 'c1d2e3f4-0120-4b00-8b00-mayor0000120'; name = '2.12 Marcar Capture al Cliente'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(2816,-1060)
    executeOnce = $true; onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; alwaysOutputData = $true; credentials = $evoHeaderCred
  },
  [ordered]@{
    # Lo que tiene puesto el cliente. Si no salio, queda "error" y la proxima marca lo vuelve a intentar.
    parameters = @{ operation = 'set'; key = '={{ "capturaMarcas:" + $("2.6 Decidir Marca Cliente").first().json.capture_id }}'
                    value = '={{ JSON.stringify({ puesta: $json.error ? "error" : $("2.6 Decidir Marca Cliente").first().json.reaction }) }}'; keyType = 'hash'; valueIsJSON = $true; expire = $true; ttl = 691200 }
    id = 'c1d2e3f4-0121-4b00-8b00-mayor0000121'; name = '2.13 Guardar lo Marcado'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(3036,-1060)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    # Cuantas veces le han puesto la X (sin la X cuenta aparte, no importa).
    parameters = @{ operation = 'incr'; key = '={{ ($("2.6 Decidir Marca Cliente").first().json.resta ? "capturaAviso:" : "capturaSinX:") + $("2.6 Decidir Marca Cliente").first().json.capture_id }}'; expire = $true; ttl = 691200 }
    id = 'c1d2e3f4-0124-4b00-8b00-mayor0000124'; name = '2.14 Contar Aviso'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(3256,-1060)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ jsCode = $avisoCaptureCode }
    id = 'c1d2e3f4-0125-4b00-8b00-mayor0000125'; name = '2.15 Armar Aviso del Saldo'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(3476,-1060)
  },
  [ordered]@{
    parameters = @{ method = 'POST'; url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
                    authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                    headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                    jsonBody = '={{ JSON.stringify({ number: $json.jid, text: $json.texto }) }}'; options = @{ timeout = 20000 } }
    id = 'c1d2e3f4-0126-4b00-8b00-mayor0000126'; name = '2.16 Avisar Saldo del Capture'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(3696,-1060)
    onError = 'continueRegularOutput'; credentials = $evoHeaderCred
  },
  [ordered]@{
    # Un RST que alguien pego a mano en el grupo de su banco: se anota con su hora de vencimiento.
    parameters = @{ jsCode = $vigilarCode }
    id = 'c1d2e3f4-0022-4b00-8b00-mayor0000022'; name = 'Vigilar Vencimiento'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1056,900)
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'create'; tableId = 'vigilancia_rst_mayor'; dataToSend = 'autoMapInputData'; inputsToIgnore = '' }
    id = 'c1d2e3f4-0023-4b00-8b00-mayor0000023'; name = 'Anotar Vigilancia Manual'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1232,900)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  [ordered]@{
    # Un RST que publico el propio bot en el grupo de su banco (solo en modo real).
    parameters = @{ jsCode = $armarVigilanciaCode }
    id = 'c1d2e3f4-0024-4b00-8b00-mayor0000024'; name = 'Armar Vigilancia'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(3960,900)
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'create'; tableId = 'vigilancia_rst_mayor'; dataToSend = 'autoMapInputData'; inputsToIgnore = '' }
    id = 'c1d2e3f4-0025-4b00-8b00-mayor0000025'; name = 'Anotar Vigilancia Bot'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(4136,900)
    onError = 'continueRegularOutput'; credentials = $supaCred
  }
)

$connections = [ordered]@{
  # Del disparador salen dos ramas: la de siempre (entender y registrar) y la de las reacciones de los cobradores.
  'Cuando lo Llama el Bot' = @{ main = @( ,@( @{ node='¿Es Audio?'; type='main'; index=0 }, @{ node='Entender Cobro'; type='main'; index=0 } ) ) }
  # true (nota de voz) -> se pasa a texto y despues se entiende. false -> directo, como siempre.
  '¿Es Audio?'             = @{ main = ( @( ,@( @{ node='Descargar Audio'; type='main'; index=0 } ) ) + @( ,@( @{ node='1.1 Revisar Autor'; type='main'; index=0 } ) ) ) }
  'Descargar Audio'        = @{ main = @( ,@( @{ node='Audio a Binario'; type='main'; index=0 } ) ) }
  'Audio a Binario'        = @{ main = @( ,@( @{ node='Transcribir Audio'; type='main'; index=0 } ) ) }
  'Transcribir Audio'      = @{ main = @( ,@( @{ node='Poner Texto del Audio'; type='main'; index=0 } ) ) }
  'Poner Texto del Audio'  = @{ main = @( ,@( @{ node='1.1 Revisar Autor'; type='main'; index=0 } ) ) }
  # (31/12) Cliente que cambio de numero. En "1.6" salen dos: primero se agrega y se avisa (esta mas arriba en el lienzo) y despues se entiende.
  '1.1 Revisar Autor' = @{ main = @( ,@( @{ node='1.2 Es un Numero Nuevo?'; type='main'; index=0 } ) ) }
  '1.2 Es un Numero Nuevo?' = @{ main = ( @( ,@( @{ node='1.3 Leer si ya se Agrego'; type='main'; index=0 } ) ) + @( ,@( @{ node='Entender Mensaje'; type='main'; index=0 } ) ) ) }
  '1.3 Leer si ya se Agrego' = @{ main = @( ,@( @{ node='1.4 Leer Grupos al Dia'; type='main'; index=0 } ) ) }
  '1.4 Leer Grupos al Dia' = @{ main = @( ,@( @{ node='1.5 Quien Usa ese Nombre'; type='main'; index=0 } ) ) }
  '1.5 Quien Usa ese Nombre' = @{ main = @( ,@( @{ node='1.6 Decidir Numero'; type='main'; index=0 } ) ) }
  '1.6 Decidir Numero' = @{ main = @( ,@( @{ node='1.7 Agregar el Numero?'; type='main'; index=0 }, @{ node='Entender Mensaje'; type='main'; index=0 } ) ) }
  '1.7 Agregar el Numero?' = @{ main = ( @( ,@( @{ node='1.8a Agregar al Grupo'; type='main'; index=0 } ) ) + @( ,@( @{ node='1.8b Avisar del Desconocido?'; type='main'; index=0 } ) ) ) }
  '1.8a Agregar al Grupo' = @{ main = @( ,@( @{ node='1.9 Armar Aviso'; type='main'; index=0 } ) ) }
  '1.8b Avisar del Desconocido?' = @{ main = @( ,@( @{ node='1.9 Armar Aviso'; type='main'; index=0 } ) ) }
  '1.9 Armar Aviso' = @{ main = @( ,@( @{ node='1.10 Contar Aviso'; type='main'; index=0 } ) ) }
  '1.10 Contar Aviso' = @{ main = @( ,@( @{ node='1.11 Solo la Primera Vez'; type='main'; index=0 } ) ) }
  '1.11 Solo la Primera Vez' = @{ main = @( ,@( @{ node='1.12 Avisar a Kelvin'; type='main'; index=0 } ) ) }
  'Entender Cobro'         = @{ main = @( ,@( @{ node='2.1 Marca en Captures'; type='main'; index=0 }, @{ node='Marcar Cobro'; type='main'; index=0 } ) ) }
  '2.1 Marca en Captures' = @{ main = @( ,@( @{ node='2.2 Guardar Marca'; type='main'; index=0 } ) ) }
  '2.2 Guardar Marca' = @{ main = @( ,@( @{ node='2.3 Esperar 1 Minuto Capture'; type='main'; index=0 } ) ) }
  '2.3 Esperar 1 Minuto Capture' = @{ main = @( ,@( @{ node='2.4 Leer Capture'; type='main'; index=0 } ) ) }
  '2.4 Leer Capture' = @{ main = @( ,@( @{ node='2.5 Leer Marcas'; type='main'; index=0 } ) ) }
  '2.5 Leer Marcas' = @{ main = @( ,@( @{ node='2.6 Decidir Marca Cliente'; type='main'; index=0 } ) ) }
  '2.6 Decidir Marca Cliente' = @{ main = @( ,@( @{ node='2.7 Leer Abono'; type='main'; index=0 } ) ) }
  '2.7 Leer Abono' = @{ main = @( ,@( @{ node='2.8 Restar o Volver a Sumar'; type='main'; index=0 } ) ) }
  '2.8 Restar o Volver a Sumar' = @{ main = @( ,@( @{ node='2.9 Comprobar Abono'; type='main'; index=0 } ) ) }
  '2.9 Comprobar Abono' = @{ main = @( ,@( @{ node='2.10 Leer Saldo'; type='main'; index=0 } ) ) }
  '2.10 Leer Saldo' = @{ main = @( ,@( @{ node='2.11 Cambia la Marca?'; type='main'; index=0 } ) ) }
  '2.11 Cambia la Marca?' = @{ main = ( @( ,@( @{ node='2.12 Marcar Capture al Cliente'; type='main'; index=0 } ) ) + @( ,@( @{ node='2.14 Contar Aviso'; type='main'; index=0 } ) ) ) }
  '2.12 Marcar Capture al Cliente' = @{ main = @( ,@( @{ node='2.13 Guardar lo Marcado'; type='main'; index=0 } ) ) }
  '2.13 Guardar lo Marcado' = @{ main = @( ,@( @{ node='2.14 Contar Aviso'; type='main'; index=0 } ) ) }
  '2.14 Contar Aviso' = @{ main = @( ,@( @{ node='2.15 Armar Aviso del Saldo'; type='main'; index=0 } ) ) }
  '2.15 Armar Aviso del Saldo' = @{ main = @( ,@( @{ node='2.16 Avisar Saldo del Capture'; type='main'; index=0 } ) ) }
  'Marcar Cobro'           = @{ main = @( ,@( @{ node='¿Cobro Anotado?'; type='main'; index=0 } ) ) }
  # true (se anoto) -> como siempre. false (el mensaje todavia no estaba anotado) -> espera y reintenta una vez (21/12).
  '¿Cobro Anotado?'        = @{ main = ( @( ,@( @{ node='¿Avisar Cobro Cliente?'; type='main'; index=0 }, @{ node='Entrega Anotada'; type='main'; index=0 } ) ) + @( ,@( @{ node='Esperar para Reintentar'; type='main'; index=0 } ) ) ) }
  'Esperar para Reintentar' = @{ main = @( ,@( @{ node='Marcar Cobro (Reintento)'; type='main'; index=0 } ) ) }
  'Marcar Cobro (Reintento)' = @{ main = @( ,@( @{ node='¿Avisar Cobro Cliente?'; type='main'; index=0 }, @{ node='Entrega Anotada'; type='main'; index=0 } ) ) }
  # (21/12) una entrega con el ✅ escrito en el mismo mensaje se anota ya cobrada
  'Anotar Vigilancia Manual' = @{ main = @( ,@( @{ node='Entrega Anotada'; type='main'; index=0 } ) ) }
  'Entrega Anotada' = @{ main = @( ,@( @{ node='Contar Saldo'; type='main'; index=0 } ) ) }
  'Contar Saldo' = @{ main = @( ,@( @{ node='Cortes de Hoy'; type='main'; index=0 } ) ) }
  'Cortes de Hoy' = @{ main = @( ,@( @{ node='Cobrado de Hoy'; type='main'; index=0 } ) ) }
  'Cobrado de Hoy' = @{ main = @( ,@( @{ node='Cierres de Hoy'; type='main'; index=0 } ) ) }
  'Cierres de Hoy' = @{ main = @( ,@( @{ node='Nombres de Grupos'; type='main'; index=0 } ) ) }
  'Nombres de Grupos' = @{ main = @( ,@( @{ node='Armar Saldo Disponible'; type='main'; index=0 } ) ) }
  'Armar Saldo Disponible' = @{ main = @( ,@( @{ node='Enviar Saldo Disponible'; type='main'; index=0 } ) ) }
  '¿Avisar Cobro Cliente?' = @{ main = @( ,@( @{ node='Esperar 1 Minuto'; type='main'; index=0 } ) ) }
  'Esperar 1 Minuto'       = @{ main = @( ,@( @{ node='Leer Pub Cobro'; type='main'; index=0 } ) ) }
  'Leer Pub Cobro'         = @{ main = @( ,@( @{ node='Verificar Cobro Actual'; type='main'; index=0 } ) ) }
  'Verificar Cobro Actual' = @{ main = @( ,@( @{ node='Decidir Reaccion Cliente'; type='main'; index=0 } ) ) }
  'Decidir Reaccion Cliente' = @{ main = @( ,@( @{ node='Reaccionar al Cliente'; type='main'; index=0 } ) ) }
  'Vigilar Vencimiento'    = @{ main = @( ,@( @{ node='Anotar Vigilancia Manual'; type='main'; index=0 } ) ) }
  'Armar Vigilancia'       = @{ main = @( ,@( @{ node='Anotar Vigilancia Bot'; type='main'; index=0 } ) ) }
  'Entender Mensaje'       = @{ main = @( ,@( @{ node='Redis Leer Visto'; type='main'; index=0 } ) ) }
  'Redis Leer Visto'       = @{ main = @( ,@( @{ node='Decidir'; type='main'; index=0 } ) ) }
  'Decidir'                = @{ main = @( ,@( @{ node='Guardar en Supabase'; type='main'; index=0 } ) ) }
  'Guardar en Supabase'    = @{ main = @( ,@( @{ node='Redis Marcar Visto'; type='main'; index=0 } ) ) }
  # Fase 2
  'Redis Marcar Visto'     = @{ main = @( ,@( @{ node='Hace Falta Publicar?'; type='main'; index=0 }, @{ node='Vigilar Vencimiento'; type='main'; index=0 } ) ) }
  'Hace Falta Publicar?'   = @{ main = @( ,@( @{ node='¿Es la Suma del Cobrador?'; type='main'; index=0 } ) ) }
  '¿Es la Suma del Cobrador?' = @{ main = ( @( ,@( @{ node='Esperar el Corte'; type='main'; index=0 } ) ) + @( ,@( @{ node='Redis Leer Publicacion'; type='main'; index=0 } ) ) ) }
  'Esperar el Corte'       = @{ main = @( ,@( @{ node='Redis Leer Publicacion'; type='main'; index=0 } ) ) }
  'Redis Leer Publicacion' = @{ main = @( ,@( @{ node='Redis Leer Temporal'; type='main'; index=0 } ) ) }
  'Redis Leer Temporal'    = @{ main = @( ,@( @{ node='Grupos Destino'; type='main'; index=0 } ) ) }
  'Grupos Destino'         = @{ main = @( ,@( @{ node='Retiros Recientes'; type='main'; index=0 } ) ) }
  'Retiros Recientes'      = @{ main = @( ,@( @{ node='Redis Leer Borrado'; type='main'; index=0 } ) ) }
  'Redis Leer Borrado'     = @{ main = @( ,@( @{ node='Fila Borrada'; type='main'; index=0 } ) ) }
  'Fila Borrada'           = @{ main = @( ,@( @{ node='Rastro en Bancos'; type='main'; index=0 } ) ) }
  'Rastro en Bancos'       = @{ main = @( ,@( @{ node='Revisar Borrado'; type='main'; index=0 } ) ) }
  'Revisar Borrado'        = @{ main = @( ,@( @{ node='Cobro de lo Publicado'; type='main'; index=0 } ) ) }
  'Cobro de lo Publicado'  = @{ main = @( ,@( @{ node='Redis Leer Sin Banco'; type='main'; index=0 } ) ) }
  'Redis Leer Sin Banco'   = @{ main = @( ,@( @{ node='Leer Tasas'; type='main'; index=0 } ) ) }
  'Leer Tasas'             = @{ main = @( ,@( @{ node='¿Pide la Cuenta?'; type='main'; index=0 } ) ) }
  '¿Pide la Cuenta?'       = @{ main = ( @( ,@( @{ node='Leer Paises Activos'; type='main'; index=0 } ) ) + @( ,@( @{ node='Redis Leer Monedas'; type='main'; index=0 } ) ) ) }
  'Leer Paises Activos'    = @{ main = @( ,@( @{ node='Redis Leer Monedas'; type='main'; index=0 } ) ) }
  'Redis Leer Monedas'     = @{ main = @( ,@( @{ node='Redis Leer Turno Cuentas'; type='main'; index=0 } ) ) }
  'Redis Leer Turno Cuentas' = @{ main = @( ,@( @{ node='Pedidos de Moneda'; type='main'; index=0 } ) ) }
  'Pedidos de Moneda'      = @{ main = @( ,@( @{ node='Formas de Pago Vistas'; type='main'; index=0 } ) ) }
  'Formas de Pago Vistas'  = @{ main = @( ,@( @{ node='Saldo del Cliente'; type='main'; index=0 } ) ) }
  'Saldo del Cliente'      = @{ main = @( ,@( @{ node='Corte del Cobrador'; type='main'; index=0 } ) ) }
  'Corte del Cobrador'     = @{ main = @( ,@( @{ node='Filas de Cobros'; type='main'; index=0 } ) ) }
  'Filas de Cobros'        = @{ main = @( ,@( @{ node='¿Foto de Pago?'; type='main'; index=0 } ) ) }
  '¿Foto de Pago?'         = @{ main = (
      @( ,@( @{ node='Descargar Foto'; type='main'; index=0 } ) ) +
      @( ,@( @{ node='Decidir Publicacion'; type='main'; index=0 } ) )
    ) }
  'Descargar Foto'         = @{ main = @( ,@( @{ node='Foto a Binario'; type='main'; index=0 } ) ) }
  'Foto a Binario'         = @{ main = @( ,@( @{ node='Leer Pago'; type='main'; index=0 } ) ) }
  'Leer Pago'              = @{ main = @( ,@( @{ node='Decidir Publicacion'; type='main'; index=0 } ) ) }
  'Decidir Publicacion'    = @{ main = @( ,@( @{ node='¿Es Solo Ensayo?'; type='main'; index=0 }, @{ node='Armar Movimientos'; type='main'; index=0 }, @{ node='Armar Corte'; type='main'; index=0 }, @{ node='Armar Entrega'; type='main'; index=0 }, @{ node='Armar Anulacion'; type='main'; index=0 }, @{ node='Armar No Cobrar'; type='main'; index=0 }, @{ node='Armar Monto Vig'; type='main'; index=0 } ) ) }
  'Armar Consolidado'      = @{ main = @( ,@( @{ node='Leer Tanda Cobros'; type='main'; index=0 } ) ) }
  'Leer Tanda Cobros'      = @{ main = @( ,@( @{ node='Agregar a Tanda Cobros'; type='main'; index=0 } ) ) }
  'Agregar a Tanda Cobros' = @{ main = @( ,@( @{ node='Guardar Tanda Cobros'; type='main'; index=0 } ) ) }
  'Guardar Tanda Cobros'   = @{ main = @( ,@( @{ node='Esperar 5 Minutos Cobros'; type='main'; index=0 } ) ) }
  'Esperar 5 Minutos Cobros'= @{ main = @( ,@( @{ node='Verificar Tanda Cobros'; type='main'; index=0 } ) ) }
  'Verificar Tanda Cobros' = @{ main = @( ,@( @{ node='Leer Gastos Cobros'; type='main'; index=0 } ) ) }
  'Leer Gastos Cobros'     = @{ main = @( ,@( @{ node='Leer Ultimo Consolidado'; type='main'; index=0 } ) ) }
  'Leer Ultimo Consolidado'= @{ main = @( ,@( @{ node='Armar Resumen Cobros'; type='main'; index=0 } ) ) }
  'Armar Resumen Cobros'   = @{ main = @( ,@( @{ node='Enviar Resumen a Cobros'; type='main'; index=0 } ) ) }
  'Enviar Resumen a Cobros'= @{ main = @( ,@( @{ node='Limpiar Tanda Cobros'; type='main'; index=0 }, @{ node='Guardar Ultimo Consolidado'; type='main'; index=0 } ) ) }
  'Armar Movimientos'      = @{ main = @( ,@( @{ node='Guardar Movimientos'; type='main'; index=0 } ) ) }
  'Armar Corte'            = @{ main = @( ,@( @{ node='Guardar Corte'; type='main'; index=0 } ) ) }
  'Armar Entrega'          = @{ main = @( ,@( @{ node='Guardar Entrega'; type='main'; index=0 } ) ) }
  'Armar Anulacion'        = @{ main = @( ,@( @{ node='Anular Movimiento'; type='main'; index=0 } ) ) }
  'Armar No Cobrar'        = @{ main = @( ,@( @{ node='Marcar No Cobrar'; type='main'; index=0 } ) ) }
  'Armar Monto Vig'        = @{ main = @( ,@( @{ node='Actualizar Monto Vig'; type='main'; index=0 } ) ) }
  '¿Es Solo Ensayo?'       = @{ main = ( @( ,@( @{ node='Sin Enviar (Ensayo)'; type='main'; index=0 } ) ) + @( ,@( @{ node='Enviar'; type='main'; index=0 } ) ) ) }
  'Sin Enviar (Ensayo)'    = @{ main = @( ,@( @{ node='Armar Mapa'; type='main'; index=0 }, @{ node='Actualizar Fila'; type='main'; index=0 }, @{ node='Armar Vigilancia'; type='main'; index=0 }, @{ node='Armar Consolidado'; type='main'; index=0 } ) ) }
  'Enviar'                 = @{ main = @( ,@( @{ node='Fallo la Cita?'; type='main'; index=0 } ) ) }
  'Fallo la Cita?'         = @{ main = (
      @( ,@( @{ node='Reenviar sin Cita'; type='main'; index=0 } ) ) +
      @( ,@( @{ node='Armar Mapa'; type='main'; index=0 }, @{ node='Actualizar Fila'; type='main'; index=0 }, @{ node='Armar Vigilancia'; type='main'; index=0 }, @{ node='Armar Consolidado'; type='main'; index=0 } ) )
    ) }
  'Reenviar sin Cita'      = @{ main = @( ,@( @{ node='Armar Mapa'; type='main'; index=0 }, @{ node='Actualizar Fila'; type='main'; index=0 }, @{ node='Armar Vigilancia'; type='main'; index=0 }, @{ node='Armar Consolidado'; type='main'; index=0 } ) ) }
  'Armar Mapa'             = @{ main = @( ,@( @{ node='Redis Guardar Publicacion'; type='main'; index=0 } ) ) }
}

$wf = [ordered]@{
  name = 'Mayor: escuchar y registrar'
  nodes = $nodes
  connections = $connections
  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Guayaquil' }
}
$salida = Join-Path $PSScriptRoot 'workflow_mayor.json'
$json = $wf | ConvertTo-Json -Depth 40
[System.IO.File]::WriteAllText($salida, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count)
