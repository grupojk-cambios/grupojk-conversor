$ErrorActionPreference = "Stop"

# =====================================================================================
#  WORKFLOW: "Tasas de Proveedores"
#  Kelvin recibe las tasas de los proveedores (cada uno escribe distinto), las ORDENA el
#  mismo, y se las manda a este bot de Telegram con una plantilla simple. El bot las lee,
#  le muestra lo que entendio, y SOLO si el confirma "si" escribe en el Google Sheet.
#  Se crea INACTIVO: el usuario lo revisa y lo activa a mano desde n8n.
# =====================================================================================

# ID del Google Sheet de tasas (el de EDICION, no el publicado) y gid de la pestana.
$SHEET_ID  = '1bkLLIh0i1ml9KOEl_QiCNIWlQVFErfjtPTnLNYfAp5s'
$SHEET_GID = '0'
# Chats de Telegram autorizados (SOLO estos pueden actualizar tasas). Para sumar a alguien,
# agrega su chat.id a esta lista y vuelve a desplegar.
#   627887509  = Kelvin Krak (@Kelvinrene)  <- cuenta personal, la que usa normalmente
#   8892262444 = Operador Uno
$CHAT_IDS  = @('627887509', '8892262444')
$CHAT_IDS_JS = "[" + (($CHAT_IDS | ForEach-Object { "'" + $_ + "'" }) -join ",") + "]"
# ===== REGLAS AUTOMATICAS DE RECIBO (por pais) =====
# Hay paises donde la tasa de RECIBO no la manda nadie: se saca del envio sumando siempre los
# mismos puntos. Venezuela va +20 sobre el envio de Jesus, y Colombia +25 sobre el de Caballo.
# La regla se aplica cuando llega el envio SIN recibo y el mensaje es del proveedor de la regla
# O lo escribio Kelvin a mano ("Colombia 3200" -> 3200 / 3225). Si el envio es de OTRO proveedor
# identificado no se toca: sus puntos no son estos.
# Para agregar un pais o cambiar los puntos, se edita esta lista y se vuelve a desplegar.
#
# soloNumeros = $true  -> ese proveedor manda el numero PELADO, sin decir el pais (Jesus manda
#                         "955" y nada mas). Entonces su NOMBRE vale como pais y el lector
#                         normal (sin IA) puede armar la fila solo.
# soloNumeros = $false -> su mensaje es texto y hay que leerlo con cuidado para no invertir
#                         envio y recibo. Caballo manda "3.200 pagando usdt x Cop" (envio) y a
#                         veces agrega "3120 pagando cop x usdt" (recibo): eso lo lee la IA.
#                         De la regla solo se usan los puntos a sumar.
$REGLAS_AUTO = @(
  @{ proveedor = 'Jesus';   pais = 'Venezuela'; sumar = 20; soloNumeros = $true  },
  @{ proveedor = 'Caballo'; pais = 'Colombia';  sumar = 25; soloNumeros = $false }
)
$REGLAS_AUTO_JS = '[' + (($REGLAS_AUTO | ForEach-Object {
  "{proveedor:'" + $_.proveedor + "',pais:'" + $_.pais + "',sumar:" + $_.sumar +
  ",soloNumeros:" + $(if ($_.soloNumeros) { 'true' } else { 'false' }) + "}"
}) -join ',') + ']'

# ===================== COMO SE LLAMA CADA PROVEEDOR =====================
# El nombre OFICIAL de cada proveedor y las formas en que puede aparecer escrito
# (en el titulo del mensaje, o como lo escriba Kelvin arriba).
# Sirve para dos cosas:
#   1. Que siempre se guarde y se muestre con el mismo nombre, el corto.
#   2. Que no se dupliquen: Solano se habia guardado DOS veces, como "SOLANO" y
#      como "ACTIVOS X PERU", porque su mensaje viene titulado "ACTIVOS X PERU".
# Las coincidencias NO distinguen mayusculas ni tildes.
# Para agregar un proveedor, se agrega una linea y se vuelve a desplegar.
$ALIAS_PROV = @(
  @{ oficial = 'ELITE';        alias = @('corporacion grupo elite', 'corporacion elite', 'grupo elite') },
  @{ oficial = 'SOLANO';       alias = @('activos x peru', 'activos peru') },
  @{ oficial = 'MIGUELACHO';   alias = @('miguelacho') },
  @{ oficial = 'UNICAMBIOS';   alias = @('unicambios') },
  @{ oficial = 'CABALLO';      alias = @('caballo') },
  @{ oficial = 'JESUS';        alias = @('jesus') },
  @{ oficial = 'CAMBIOS RENE'; alias = @('cambios rene', 'rene') }
)
$ALIAS_PROV_JS = '[' + (($ALIAS_PROV | ForEach-Object {
  "{oficial:'" + $_.oficial + "',alias:[" + (($_.alias | ForEach-Object { "'" + $_ + "'" }) -join ',') + "]}"
}) -join ',') + ']'

# Firmas fijas de los 7 proveedores (se revisan ANTES de Redis para que nunca los olvide,
# incluso si Redis se reinicia o el mensaje es corto como el de Caballo).
# Cada grupo dentro de "grupos" es una combinacion AND: si todas sus frases aparecen en el
# mensaje normalizado, corresponde a ese proveedor.
# OJO: CAMBIOS RENE va ANTES de UNICAMBIOS porque ambos mencionan "retiros sin tarjeta".
$FIRMAS_PROV = @(
  @{ oficial = 'ELITE';        grupos = @( @('corporacion','elite'), @('grupo elite'), @('dolar bcp','usdt'), @('bcp dolar','usdt') ) },
  @{ oficial = 'SOLANO';       grupos = @( @('activos x peru'), @('activos peru'), @('soles a usdt','usdt a soles') ) },
  @{ oficial = 'CAMBIOS RENE'; grupos = @( @('cambios rene'), @('para enviar a mexico','bancopel'), @('para enviar a mexico','oxxo'), @('banco disponibles','bancopel'), @('tasa fluctuando','para enviar a mexico'), @('para recibir','a usdt','retiros sin tarjeta') ) },
  @{ oficial = 'UNICAMBIOS';   grupos = @( @('unicambios'), @('tasa hoy mexico','retiros sin tarjeta'), @('retiros sin tarjeta','recibiendo mexico'), @('recibiendo mexico depositos') ) },
  @{ oficial = 'MIGUELACHO';   grupos = @( @('miguelacho'), @('usdt doy','usdt recibo'), @('usdt recibo','recibo soles'), @('doy por pix','recibimos usdt'), @('recibimos mexico y damos usdt') ) },
  @{ oficial = 'CABALLO';      grupos = @( @('caballo'), @('pagando usdt x cop'), @('pagando cop x usdt'), @('pagando usdt por cop'), @('pagando cop por usdt') ) },
  @{ oficial = 'JESUS';        grupos = @( @('jesus') ) }
)
$FIRMAS_PROV_JS = '[' + (($FIRMAS_PROV | ForEach-Object {
  $gs = ($_.grupos | ForEach-Object {
    '[' + (($_ | ForEach-Object { "'" + $_ + "'" }) -join ',') + ']'
  }) -join ','
  "{oficial:'" + $_.oficial + "',grupos:[" + $gs + "]}"
}) -join ',') + ']'

# CSV publicado (SOLO LECTURA) para validar nombres de pais. Es el mismo que usa el bot.
$CSV_TASAS = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?output=csv'

# ===================== CODIGO: PREP DEBOUNCE =====================
# Prepara el buffer para agrupar varios mensajes seguidos (varios proveedores a la vez).
# Las respuestas cortas (si/no) NO esperan: se atienden al instante.
$prepDebounceCode = @'
let texto = '', chatId = '', esFoto = false, fileId = '';
try {
  const msg = $('Telegram Trigger').first().json.message || {};
  // Una foto no trae "text": lo escrito debajo de la foto viene en "caption".
  texto = String(msg.text || msg.caption || '').trim();
  chatId = String((msg.chat && msg.chat.id) || '');
  // FOTO (03/12): Telegram manda la misma foto en varios tamanos; el ULTIMO es el mas grande
  // (el mas facil de leer). Tambien se acepta una imagen mandada "como archivo".
  if (Array.isArray(msg.photo) && msg.photo.length){
    esFoto = true; fileId = msg.photo[msg.photo.length - 1].file_id;
  } else if (msg.document && /^image\//.test(String(msg.document.mime_type || ''))){
    esFoto = true; fileId = msg.document.file_id;
  }
} catch(e){}
const t = String(texto).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]/g,'');
const CORTAS = ['si','sii','ok','oka','okey','dale','confirmo','confirmar','listo','ya','correcto','sipi',
                'no','nop','cancelar','cancela','anular','nel','negativo'];
const esRespuestaCorta = !esFoto && CORTAS.indexOf(t) !== -1;
const miTs = String(Date.now()) + '-' + Math.random().toString(36).slice(2,8);
return [{ json: { chatId, texto, esFoto, fileId, esRespuestaCorta, miTs, keyBuf: 'bufTasas:'+chatId, keyTok: 'tokTasas:'+chatId } }];
'@

# ===================== CODIGO: FILTRAR ULTIMO =====================
# Solo la ejecucion del ULTIMO mensaje sigue; las anteriores se cortan aca.
$filtrarUltimoCode = @'
const miTs = $('Prep Debounce').first().json.miTs;
let actual = $json.tokenActual;
if (actual === undefined || actual === null) { try { actual = $('Redis Leer Token').first().json.tokenActual; } catch(e){} }
if (String(actual) !== String(miTs)) return [];   // llego otro mensaje despues: esta ejecucion no responde
return [{ json: { ok: true } }];
'@

# ===================== CODIGO: COMBINAR MENSAJES =====================
$combinarMsgsCode = @'
let arr = [];
try { arr = $('Redis Leer Mensajes').first().json.mensajes; } catch(e){}
if (!Array.isArray(arr)) arr = (arr === undefined || arr === null) ? [] : [arr];
// NOMBRE SUELTO (03/12): Kelvin a veces manda el nombre del proveedor en un mensaje aparte
// ("Miguelacho") y despues la foto o el texto de las tasas. Ese nombre solo, sin numeros, se
// perdia. Ahora se pega arriba del mensaje que le sigue, como si lo hubiera escrito ahi mismo.
const esNombreSolo = s => {
  const x = String(s || '').trim();
  return x.length >= 2 && x.length <= 30 && /^[a-zA-ZÀ-ɏ.\s]+$/.test(x) && x.split(/\s+/).length <= 3;
};
const unidos = [];
for (let i = 0; i < arr.length; i++){
  const actual = String(arr[i] || '').trim();
  if (esNombreSolo(actual) && i + 1 < arr.length){
    const sig = String(arr[i + 1] || '').trim();
    // La marca [FOTO] tiene que seguir en la primera linea (Interpretar la busca ahi).
    unidos.push(/^\[FOTO\]/.test(sig) ? '[FOTO]\n' + actual + '\n' + sig.replace(/^\[FOTO\]\s*/, '') : actual + '\n' + sig);
    i++;
    continue;
  }
  unidos.push(actual);
}
arr = unidos;
const textoFinal = arr.join('\n\n').trim();
// Se conserva la lista SIN juntar: la IA lee UN mensaje por vez (juntarlos le baja mucho la
// precision; con 3 mensajes de golpe se salteo una seccion entera y se invento un pais).
return [{ json: { textoFinal, mensajes: arr, cuantos: arr.length } }];
'@

# ===================== CODIGO: INTERPRETAR MENSAJE =====================
# Decide que hacer con el mensaje: confirmar / cancelar / tasas nuevas / error.
$interpretarCode = @'
// Reglas de proveedor (se inyectan desde el script, ver $REGLAS_AUTO arriba).
// Sirven para dos cosas: saber de que PAIS habla ese proveedor aunque no lo escriba,
// y calcularle el recibo cuando solo manda el envio.
const REGLAS_AUTO = __REGLAS_AUTO__;

// Nombres oficiales y firmas fijas de proveedores (se inyectan desde el script).
const ALIAS_PROV = __ALIAS_PROV__;
const FIRMAS_PROV = __FIRMAS_PROV__;
function nombreOficial(s){
  const bruto = String(s == null ? "" : s).trim();
  if (!bruto) return "";
  const n = bruto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  for (const a of ALIAS_PROV){
    const oficialNorm = a.oficial.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    if (n === oficialNorm) return a.oficial;
    for (const x of a.alias){
      const xn = String(x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      if (n === xn || n.indexOf(xn) !== -1) return a.oficial;
    }
  }
  return bruto;
}
function reconocerPorFirma(txt){
  const n = String(txt == null ? "" : txt).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  if (!n) return "";
  for (const f of FIRMAS_PROV){
    for (const g of f.grupos){
      if (g.every(fr => n.indexOf(fr) !== -1)) return f.oficial;
    }
  }
  return "";
}
// ===== Utilidades =====
function norm(s){ return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,''); }

// Numeros en formato latino, tolerante. Como el resultado SIEMPRE se le muestra al usuario
// para confirmar, un caso ambiguo se ve antes de escribir en la hoja.
function numLatino(s){
  let v = String(s||'').trim().replace(/\s/g,'');
  if(!v) return null;
  if(v.indexOf(',') !== -1){
    v = v.replace(/\./g,'').replace(',', '.');            // coma = decimal, puntos = miles
  } else {
    const p = v.split('.');
    if(p.length > 2) v = p.join('');                       // 1.000.000 -> 1000000
    else if(p.length === 2 && p[1].length === 3) v = p.join(''); // 3.400 -> 3400 (miles)
    // un punto con 1-2 decimales (4.92) se deja tal cual
  }
  const n = parseFloat(v);
  return isNaN(n) ? null : n;
}

// Parser CSV robusto (mismo criterio que el bot: respeta comillas y celdas multi-linea).
function parseCSV(text){
  const Q = '"';
  const rows=[]; let row=[]; let cur=''; let inQ=false;
  for (let i=0; i<text.length; i++){
    const c = text[i];
    if (inQ){ if (c===Q){ if (text[i+1]===Q){ cur+=Q; i++; } else inQ=false; } else cur+=c; }
    else { if (c===Q) inQ=true; else if (c===',') { row.push(cur); cur=''; } else if (c==='\r') { } else if (c==='\n') { row.push(cur); rows.push(row); row=[]; cur=''; } else cur+=c; }
  }
  if (cur.length>0 || row.length>0){ row.push(cur); rows.push(row); }
  return rows.map(r => r.map(s => s.trim())).filter(r => r.some(c => c.length>0));
}

// ===== MEMORIA DE PROVEEDORES =====
// Cada proveedor manda siempre con la misma "forma" (las mismas palabras, cambian solo los
// numeros). Se guarda esa forma junto al nombre, y asi Kelvin no tiene que escribir el nombre
// cada dia: el bot lo reconoce solo. Se compara por parecido, no por texto exacto, para
// aguantar cambios chicos.
const IGNORAR_PAL = ['lunes','martes','miercoles','jueves','viernes','sabado','domingo',
  'buen','buenos','buena','dias','dia','tardes','noches','hoy','ayer',
  'enero','febrero','marzo','abril','mayo','junio','julio','agosto',
  'septiembre','octubre','noviembre','diciembre','tasa','tasas','actualizacion'];

function palabrasClave(txt){
  const limpio = String(txt||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z]+/g,' ');
  const out = [];
  for (const w of limpio.split(' ')){
    if (w.length >= 4 && IGNORAR_PAL.indexOf(w) === -1 && out.indexOf(w) === -1) out.push(w);
  }
  return out;
}
// Cuanto del proveedor GUARDADO aparece en el mensaje nuevo ("containment"), no el parecido
// mutuo (Jaccard). Es lo correcto aca porque los proveedores a veces agregan texto extra:
// el 14/09 Solano sumo "(COLEGAS CON MONTOS PENDIENTES...)" y con Jaccard cayo a 0.44 y dejo
// de reconocerse, aunque TODAS sus palabras de siempre seguian ahi.
// a = palabras del mensaje nuevo | b = palabras guardadas del proveedor
function parecidoPal(a, b){
  if (!a.length || !b.length) return 0;
  let comunes = 0;
  for (const w of b) if (a.indexOf(w) !== -1) comunes++;
  if (comunes < 3) return 0;          // con menos de 3 palabras en comun no se arriesga
  return comunes / b.length;
}
// Proveedores ya conocidos (guardados en Redis por el nodo "Redis Guardar Proveedores")
let provConocidos = [];
try {
  const crudo = $('Redis Leer Proveedores').first().json.provFormatos;
  if (crudo) provConocidos = (typeof crudo === 'string') ? JSON.parse(crudo) : crudo;
  if (!Array.isArray(provConocidos)) provConocidos = [];
} catch(e){ provConocidos = []; }
// La memoria vieja se normaliza al leerla: los nombres pasan por nombreOficial() y si
// quedan dos entradas con el mismo nombre se deja solo la mas reciente (van primero).
// Asi se arreglan solos los duplicados que ya estaban guardados, sin tocar Redis a mano.
(function(){
  const vistos = {};
  const out = [];
  for (const c of provConocidos){
    if (!c || !c.nombre) continue;
    const nom = nombreOficial(c.nombre);
    const k = nom.toLowerCase();
    if (vistos[k]) continue;
    vistos[k] = true;
    out.push({ nombre: nom, palabras: c.palabras });
  }
  provConocidos = out;
})();

// .Kelvin le puso el nombre a mano arriba del mensaje? ("Solano", "Proveedor: Caballo"...).
// Tiene que ser una primera linea corta, solo letras, y con mas mensaje debajo. Se descartan
// los saludos y encabezados ("Buen dia", "Actualizacion", "Tasa"), que NO son nombres.
function nombrePuestoAMano(txt){
  const ls = String(txt||'').split('\n').map(l => l.trim()).filter(Boolean);
  if (ls.length < 2) return '';
  const cand = ls[0].replace(/^(?:proveedor|nombre)\s*:\s*/i, '').trim();
  if (!cand || cand.length > 30) return '';
  if (!/^[a-zA-ZÀ-ɏ.\s]+$/.test(cand)) return '';          // con emojis/asteriscos NO es etiqueta
  const pal = cand.split(/\s+/).filter(Boolean);
  if (pal.length > 3) return '';
  const utiles = pal.filter(w => IGNORAR_PAL.indexOf(w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'')) === -1);
  return utiles.length ? cand : '';                         // "Buen dia" / "Actualizacion" -> no
}

function reconocerProveedor(txt){
  // 1) Firmas fijas de los 7 proveedores (no dependen de Redis ni de cantidad minima de palabras)
  const fijo = reconocerPorFirma(txt);
  if (fijo) return fijo;
  // 2) Memoria dinamica aprendida en Redis (para proveedores nuevos)
  const p = palabrasClave(txt);
  let mejor = null, punt = 0;
  for (const c of provConocidos){
    if (!c || !c.nombre || !Array.isArray(c.palabras)) continue;
    const s = parecidoPal(p, c.palabras);
    if (s > punt){ punt = s; mejor = c; }
  }
  // 0.7 = que aparezca al menos el 70% de las palabras con las que se aprendio ese proveedor
  // (mas el minimo de 3 palabras en comun). Validado con los mensajes reales de 09/10 al 23/09.
  return punt >= 0.7 ? nombreOficial(mejor.nombre) : '';
}

// ===== Entradas =====
// El texto sale de "Combinar Mensajes" (varios mensajes agrupados en la pausa de 20s).
// Si esa rama no corrio (respuesta corta si/no), se usa el mensaje de Telegram directo.
let texto = '', chatId = '';
try {
  const msg = $('Telegram Trigger').first().json.message || {};
  texto = String(msg.text || '').trim();
  chatId = String((msg.chat && msg.chat.id) || '');
} catch(e){}
try {
  const c = $('Combinar Mensajes').first().json;
  if (c && c.textoFinal) texto = String(c.textoFinal).trim();
} catch(e){}

let pendiente = null;
try {
  const raw = $('Redis Leer Pendiente').first().json.pendienteRaw;
  if (raw) pendiente = (typeof raw === 'string') ? JSON.parse(raw) : raw;
} catch(e){ pendiente = null; }

// Paises validos leidos del CSV en vivo (para no escribir un pais que no existe en la hoja).
const paisesValidos = [];
try {
  const csv = String($('Leer Paises').first().json.data || '');
  const filas = parseCSV(csv);
  for (let i=1; i<filas.length; i++){
    const p = (filas[i][0]||'').trim();
    if (p) paisesValidos.push(p);
  }
} catch(e){}

const t = norm(texto);

// ===== 1) Hay algo pendiente de confirmar =====
const ES_SI = ['si','sii','ok','oka','okey','dale','confirmo','confirmar','listo','ya','correcto','sipi'];
const ES_NO = ['no','nop','cancelar','cancela','anular','nel','negativo'];
if (pendiente && pendiente.filas && pendiente.filas.length){
  if (ES_SI.indexOf(t) !== -1) return [{ json: { accion:'confirmar', chatId, filas: pendiente.filas, resumen: pendiente.resumen, provPorPais: pendiente.provPorPais || {} } }];
  if (ES_NO.indexOf(t) !== -1) return [{ json: { accion:'cancelar', chatId } }];
  // Si escribio otra cosa, lo tratamos como un mensaje NUEVO (sobrescribe el pendiente).
}

// Dijo "si"/"no" pero NO hay nada guardado: hay que decirselo CLARO. Antes caia al parser y
// respondia "no pude leer las tasas", que confunde un monton (parece que el formato esta mal).
if (ES_SI.indexOf(t) !== -1 || ES_NO.indexOf(t) !== -1){
  return [{ json: { accion:'sinPendiente', chatId } }];
}

// ===== 2) Interpretar tasas nuevas =====
// Se aceptan DOS formatos (y mezclados):
//   A) una linea por pais:   "Colombia 3100 3130"  |  "col 3100/3130"  |  "col r 3130"
//   B) bloque multi-linea:   "Colombia" / "Envio: 3100" / "Recibo: 3130"  (: opcional, abreviaturas ok)

// Abreviaturas y codigos de moneda -> nombre de pais. Solo se usan si no hubo match exacto.
const ALIAS = {
  col:'Colombia', colom:'Colombia', cop:'Colombia',
  ven:'Venezuela', vzla:'Venezuela', vzl:'Venezuela', ves:'Venezuela', bs:'Venezuela', bolivares:'Venezuela',
  arg:'Argentina', ars:'Argentina',
  bra:'Brasil', brasil:'Brasil', brl:'Brasil', reales:'Brasil', reais:'Brasil',
  chi:'Chile', chl:'Chile', clp:'Chile',
  per:'Peru', pe:'Peru', pen:'Peru', soles:'Peru', sol:'Peru',
  mex:'Mexico', mx:'Mexico', mxn:'Mexico',
  uru:'Uruguay', uy:'Uruguay', uyu:'Uruguay',
  par:'Paraguay', py:'Paraguay', pyg:'Paraguay', guaranies:'Paraguay',
  rd:'Republica Dominicana', repdom:'Republica Dominicana', dominicana:'Republica Dominicana', dop:'Republica Dominicana',
  gua:'Guatemala', gt:'Guatemala', gtq:'Guatemala', quetzales:'Guatemala',
  bol:'Bolivia', bob:'Bolivia',
  ecu:'Ecuador', ec:'Ecuador',
  pan:'Panama', pa:'Panama',
  cr:'Costa Rica', costarica:'Costa Rica', crc:'Costa Rica', colones:'Costa Rica',
  hon:'Honduras', hn:'Honduras', lempiras:'Honduras',
  nic:'Nicaragua', ni:'Nicaragua', cordobas:'Nicaragua',
  eur:'Europa', euros:'Europa', euro:'Europa'
};

// Reconoce la palabra clave de una linea/token: envio o recibo (con abreviaturas).
function tipoClave(k){
  const n = norm(k);
  if(!n) return null;
  if(/^(e|env|envi|envio|envios|enviar|salida|venta|vender|v)$/.test(n)) return 'envio';
  if(/^(r|rec|recib|recibo|recibos|recibir|recibe|entrada|compra|comprar|c)$/.test(n)) return 'recibo';
  return null;
}

// Resuelve el nombre escrito contra los paises reales de la hoja.
// estricto=true (formato de una linea): NO usa el emparejado laxo por "contiene", porque con texto
// sucio de proveedor (ej. "SOL/ CHILE (CLP)") aceptaba cualquier cosa y escribia tasas equivocadas.
function resolverPais(nombre, estricto){
  const nq = norm(nombre);
  if(!nq) return null;
  let m = paisesValidos.find(p => norm(p) === nq);          // 1) exacto
  if(m) return m;
  if(ALIAS[nq]){                                            // 2) alias/codigo de moneda
    const a = norm(ALIAS[nq]);
    m = paisesValidos.find(p => norm(p) === a);
    if(m) return m;
    const c0 = paisesValidos.filter(p => norm(p).indexOf(a) === 0);
    if(c0.length) return c0.sort((x,y)=>x.length-y.length)[0];
  }
  // 3) empieza por lo escrito -> el nombre MAS CORTO (evita agarrar "Efectivo Venezuela-Zulia")
  const c1 = paisesValidos.filter(p => norm(p).indexOf(nq) === 0);
  if(c1.length) return c1.sort((x,y)=>x.length-y.length)[0];
  if(estricto) return null;
  const c2 = paisesValidos.filter(p => norm(p).indexOf(nq) !== -1 || nq.indexOf(norm(p)) !== -1);
  if(c2.length) return c2.sort((x,y)=>x.length-y.length)[0];
  return null;
}

// Si lo escrito no es un pais pero SI es un proveedor con regla, devuelve su regla.
// Asi "jesus 955" se entiende como Venezuela, aunque Jesus nunca escriba el pais.
// OJO: solo valen las reglas con soloNumeros. Caballo tambien tiene regla (Colombia +25), pero
// su mensaje es texto ("3.200 pagando usdt x Cop") y el orden de los numeros lo tiene que
// decidir la IA; si lo agarrara este lector podria poner el recibo donde va el envio.
function reglaDeProveedor(nombre){
  const nq = norm(nombre);
  if(!nq) return null;
  for(const r of REGLAS_AUTO){
    if(!r.soloNumeros) continue;
    if(nq === norm(r.proveedor) || nq.indexOf(norm(r.proveedor)) !== -1) return r;
  }
  return null;
}

// Detecta si una linea es un encabezado de seccion ("ENVIO", "1. ENVIO", "RECIBIR", "2. RECIBO", etc.)
function detectarSeccion(linea){
  const limpio = String(linea || '').replace(/^[^a-zA-Z0-9]+/, '').replace(/^\d+[\.\)\-]?\s*/, '').replace(/[:\-]+$/, '').trim();
  const n = norm(limpio);
  if (/^(envio|envios|enviar|tasaenvio|tasasenvio|tasasdeenvio|listaenvio|lista1envio)$/.test(n)) return 'envio';
  if (/^(recibir|recibo|recibos|tasarecibo|tasarecibir|tasasrecibo|tasasderecibo|listarecibo|listarecibir|lista2recibir)$/.test(n)) return 'recibo';
  return null;
}

// FORMATO A: "<pais> [marca] <num> [marca] <num>" en UNA linea.
// Si seccionActiva es 'envio' o 'recibo' (formato 2 listas), un numero suelto va a esa columna.
function parseUnaLinea(linea, seccionActiva){
  const l = String(linea||'').trim().replace(/[;,.\-]+$/,'');
  if(!l) return null;
  // OJO: la coma NO separa tokens, es el decimal latino ("257,4" es UN numero, no dos).
  const toks = l.split(/[\s\/|;]+/).filter(Boolean);
  if(toks.length < 2) return null;
  // Se separan desde el FINAL los tokens que son numero o marca (envio/recibo).
  const cola = [];
  while(toks.length){
    const ult = toks[toks.length-1];
    if(numLatino(ult) !== null || tipoClave(ult)) cola.unshift(toks.pop());
    else break;
  }
  if(!toks.length || !cola.length) return null;
  // El nombre del pais tiene que verse LIMPIO: solo letras (con tildes), puntos y espacios, y como
  // mucho 3 palabras. Si trae emojis, banderas, parentesis o codigos raros, es texto de proveedor:
  // se devuelve null para que lo agarre la IA en vez de adivinar mal.
  const crudoPais = toks.join(' ').trim();
  if(!/^[a-zA-ZÀ-ɏ.\s]+$/.test(crudoPais)) return null;
  if(crudoPais.split(/\s+/).filter(Boolean).length > 3) return null;
  let pais = resolverPais(crudoPais, true);
  let regla = null;
  if(!pais){
    // No es un pais: puede ser un proveedor con regla ("jesus 955" -> Venezuela 955 / 975).
    regla = reglaDeProveedor(crudoPais);
    if(regla) pais = resolverPais(regla.pais, false);
  }
  if(!pais) return { errorPais: crudoPais };

  let envio = null, recibo = null;
  const libres = [];
  for(let i=0; i<cola.length; i++){
    const marca = tipoClave(cola[i]);
    if(marca){
      const val = numLatino(cola[i+1]);
      if(val !== null){ if(marca === 'envio') envio = val; else recibo = val; i++; }
      continue;
    }
    const v = numLatino(cola[i]);
    if(v !== null) libres.push(v);
  }
  if(envio === null && recibo === null){
    if(seccionActiva === 'recibo' && libres.length === 1){
      recibo = libres[0];
    } else {
      if(libres.length >= 1) envio = libres[0];
      if(libres.length >= 2) recibo = libres[1];
    }
  } else {
    for(const v of libres){
      if(envio === null){ envio = v; continue; }
      if(recibo === null){ recibo = v; }
    }
  }
  if(envio === null && recibo === null) return null;
  // Regla del proveedor: si solo mando el envio, el recibo se calcula (ej. Jesus, +20).
  let autoSuma = 0;
  if(regla && envio !== null && recibo === null){ recibo = envio + regla.sumar; autoSuma = regla.sumar; }
  return { pais, envio, recibo, autoSuma, prov: regla ? nombreOficial(regla.proveedor) : '' };
}

// Se analiza MENSAJE POR MENSAJE, no todo el pegote junto. Antes se miraba el texto completo y
// bastaba con entender UNA cosa (ej. "Jesus 960") para dar por leido todo y no llamar a la IA:
// el 23/09 eso hizo que se perdieran 3 proveedores enteros (Grupo Elite, Miguelacho y Solano).
// Ahora cada mensaje que el parser no entiende se manda por separado a la IA.
let mensajesSueltos = [];
try {
  const c = $('Combinar Mensajes').first().json;
  if (c && Array.isArray(c.mensajes) && c.mensajes.length) mensajesSueltos = c.mensajes;
} catch(e){}
if (!mensajesSueltos.length) mensajesSueltos = [texto];

const filas = [];
const errores = [];
const autoSumaPorPais = {};   // pais -> puntos que se le sumaron al envio para sacar el recibo
const provPorPais = {};       // pais -> de quien salio (para el resumen comparativo)
let provActual = '';          // proveedor del mensaje que se esta leyendo ahora mismo
const noEntendidos = [];      // mensajes que el parser no pudo leer -> van a la IA
let reglaPendiente = null;    // proveedor con regla nombrado en un bloque, cuyo numero viene en el siguiente

function agregarFila(pais, envio, recibo){
  let f = filas.find(x => x.Pais === pais);
  if(!f){ f = { Pais: pais }; filas.push(f); }
  // Se anota SIEMPRE de quien salio, para poder decirlo en el resumen. Si dos mensajes
  // tocan el mismo pais, manda el primero que lo trajo (es el que fijo la tasa).
  if (provActual && !provPorPais[pais]) provPorPais[pais] = provActual;
  if(envio  !== null && envio  !== undefined) f['Tasa Envio']  = envio;
  if(recibo !== null && recibo !== undefined){
    f['Tasa Recibo'] = recibo;
    delete autoSumaPorPais[pais];   // llego el recibo DE VERDAD: ya no es calculado
  }
  // REGLA AUTOMATICA DE RECIBO: si de un pais con regla llega el ENVIO y no el RECIBO, el recibo
  // se calcula sumando los puntos de la regla (Colombia +25, Venezuela +20).
  // Aplica en DOS casos:
  //   a) el mensaje es del proveedor de la regla (Caballo en Colombia, Jesus en Venezuela);
  //   b) no se sabe de quien es el mensaje, que es justo lo que pasa cuando Kelvin la escribe
  //      a mano: "Colombia 3200" o "Venezuela 1035". Ahi el que pone la tasa es el.
  // NO aplica si el mensaje es de OTRO proveedor identificado: sus puntos no son estos, y su
  // envio podria ser bajo y dejar un recibo que nos hace perder plata.
  if (f['Tasa Envio'] !== undefined && f['Tasa Recibo'] === undefined){
    for (const rg of REGLAS_AUTO){
      if (norm(pais) !== norm(rg.pais)) continue;
      const deOtro = provActual && norm(provActual).indexOf(norm(rg.proveedor)) === -1;
      if (deOtro) continue;
      f['Tasa Recibo'] = f['Tasa Envio'] + rg.sumar;
      autoSumaPorPais[pais] = rg.sumar;
      if (!provPorPais[pais]) provPorPais[pais] = nombreOficial(rg.proveedor);
      break;
    }
  }
  return f;
}

for (const mensaje of mensajesSueltos){
// FOTO (03/12): lo que se leyo de una foto va SIEMPRE a la IA, nunca al parser de texto.
// Las fotos de proveedores traen cosas como "MEXICO / 21.60 MXN = 1 USDT": el parser vería
// "Mexico" como pais y tomaria 21.60 como envio y el "1" de "1 USDT" como recibo. La IA, en
// cambio, sabe leer la frase ("recibimos/damos USDT") y pasa por todos los controles.
if (/^\[FOTO\]/.test(String(mensaje || ''))){
  const deFoto = String(mensaje).replace(/^\[FOTO\]\s*/, '').trim();
  if (/\d/.test(deFoto)) noEntendidos.push(deFoto);
  else errores.push('No pude leer ninguna tasa en la foto. Prueba con una foto mas nitida o mandame el texto.');
  continue;
}
// De quien es este mensaje: primero como lo escribio Kelvin arriba, si no por el formato
// que ya se aprendio. Cualquiera de los dos pasa por nombreOficial().
provActual = nombreOficial(nombrePuestoAMano(mensaje) || reconocerProveedor(mensaje));
const filasAntes = filas.length;
const erroresAntes = errores.length;
const bloques = String(mensaje||'').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
reglaPendiente = null;
let seccionActiva = null;

for (const bloque of bloques){
  let lineas = bloque.split('\n').map(l => l.trim()).filter(Boolean);
  if (!lineas.length) continue;
  // Si el bloque empieza con un encabezado de seccion ("ENVIO", "RECIBIR", "1. ENVIO", etc.)
  const secHead = detectarSeccion(lineas[0]);
  if (secHead){
    seccionActiva = secHead;
    lineas = lineas.slice(1);
    if (!lineas.length) continue;
  }
  // Un bloque SIN ningun numero es un encabezado o un saludo ("Actualizacion", "Buen dia"):
  // se ignora en silencio, no es un error del usuario. PERO si es el nombre de un proveedor con
  // regla, se recuerda: Jesus manda "Jesus", linea en blanco, y en otro bloque el numero suelto.
  if (!/\d/.test(lineas.join('\n'))){
    const rg = reglaDeProveedor(lineas.join(' ').trim());
    if (rg) reglaPendiente = rg;
    continue;
  }

  // Si la PRIMERA linea ya trae numeros -> formato A (cada linea es un pais).
  if (/\d/.test(lineas[0])){
    let ultima = null, algo = false;
    for (const ln of lineas){
      const secLn = detectarSeccion(ln);
      if (secLn){ seccionActiva = secLn; continue; }
      const r = parseUnaLinea(ln, seccionActiva);
      if (r && r.pais){ ultima = agregarFila(r.pais, r.envio, r.recibo); if(r.autoSuma){ autoSumaPorPais[r.pais] = r.autoSuma; provPorPais[r.pais] = r.prov || 'Regla'; } algo = true; continue; }
      if (r && r.errorPais){ errores.push('"' + r.errorPais + '": no existe en la hoja.'); continue; }
      // No es un pais: puede ser una linea suelta "recibo: 3130" del pais anterior.
      const mk = ln.match(/^([a-zA-Zñáéíóúü]+)\s*:?\s*(.+)$/);
      if (mk && ultima){
        const marca = tipoClave(mk[1]);
        const val = numLatino(mk[2]);
        // Pasa por agregarFila (y no escribe la fila directo) para que valga lo mismo que en el
        // resto: si llega el recibo DE VERDAD deja de contar como calculado, y si llega el envio
        // se le puede calcular el recibo.
        if (marca && val !== null){
          ultima = agregarFila(ultima.Pais, marca === 'envio' ? val : null, marca === 'recibo' ? val : null);
          algo = true;
        }
      }
    }
    // Bloque de PUROS numeros que venia despues del nombre de un proveedor con regla.
    if (!algo && reglaPendiente){
      const sueltos = [];
      for (const ln of lineas){
        for (const tk of ln.split(/[\s\/|;]+/)){ const v = numLatino(tk); if (v !== null) sueltos.push(v); }
      }
      const paisRegla = sueltos.length ? resolverPais(reglaPendiente.pais, false) : null;
      if (paisRegla){
        let env = sueltos[0];
        let rec = sueltos.length >= 2 ? sueltos[1] : null;
        let suma = 0;
        if (rec === null){ rec = env + reglaPendiente.sumar; suma = reglaPendiente.sumar; }
        agregarFila(paisRegla, env, rec);
        if (suma){ autoSumaPorPais[paisRegla] = suma; provPorPais[paisRegla] = nombreOficial(reglaPendiente.proveedor); }
      }
      reglaPendiente = null;
    }
    continue;
  }

  // Formato B: primera linea = pais, el resto claves.
  const nombrePais = lineas[0].replace(/[:\-]+$/,'').trim();
  // Si el "nombre de pais" viene sucio (emojis, banderas, asteriscos, frases largas) NO es algo que
  // el usuario escribio: es texto de proveedor. Se ignora en silencio y se deja que lo lea la IA.
  if(!/^[a-zA-ZÀ-ɏ.\s]+$/.test(nombrePais) || nombrePais.split(/\s+/).filter(Boolean).length > 3) continue;
  let envio = null, recibo = null;
  for (let i=1; i<lineas.length; i++){
    const mk = lineas[i].match(/^([a-zA-Zñáéíóúü]+)\s*:?\s*(.+)$/);   // ":" OPCIONAL
    if (!mk) continue;
    const marca = tipoClave(mk[1]);
    const val = numLatino(mk[2]);
    if (!marca || val === null) continue;
    if (marca === 'envio') envio = val; else recibo = val;
  }
  // Si no habia ninguna linea con "envio:"/"recibo:", se aceptan NUMEROS SUELTOS:
  // el primero es el envio y el segundo el recibo. Cubre "Jesus / 955" y tambien
  // "Colombia / 3100 / 3130", que es una forma natural de escribirlo.
  if (envio === null && recibo === null){
    const sueltos = [];
    for (let i=1; i<lineas.length; i++){
      for (const tk of lineas[i].split(/[\s\/|;]+/)){
        const v = numLatino(tk);
        if (v !== null) sueltos.push(v);
      }
    }
    if (sueltos.length >= 1) envio = sueltos[0];
    if (sueltos.length >= 2) recibo = sueltos[1];
  }
  if (envio === null && recibo === null){
    errores.push('"' + nombrePais + '": no encontre ninguna tasa (envio o recibo).');
    continue;
  }

  let pais = resolverPais(nombrePais, false);
  let sumaRegla = 0;
  if (!pais){
    // No es un pais: puede ser el nombre de un proveedor con regla (ej. "Jesus" -> Venezuela).
    const regla = reglaDeProveedor(nombrePais);
    if (regla) pais = resolverPais(regla.pais, false);
    if (pais && regla && envio !== null && recibo === null){ recibo = envio + regla.sumar; sumaRegla = regla.sumar; }
  }
  if (!pais){ errores.push('"' + nombrePais + '": no existe en la hoja de tasas.'); continue; }
  agregarFila(pais, envio, recibo);
  if (sumaRegla){ autoSumaPorPais[pais] = sumaRegla; provPorPais[pais] = nombreOficial(nombrePais.trim()); }
}

// Cierre del mensaje: si de este mensaje no salio NINGUNA fila y tiene pinta de traer tasas,
// se lo pasamos a la IA. Asi un mensaje entendido no tapa a los demas.
const txtMsg = String(mensaje||'').trim();
if (filas.length === filasAntes){
  const cuantosNum = (txtMsg.match(/\d+[.,]?\d*/g) || []).length;
  if (cuantosNum >= 1 && txtMsg.length >= 12) noEntendidos.push(txtMsg);
} else {
  // Salio algo de este mensaje: sus "errores" son ruido del propio mensaje, no fallas del usuario.
  errores.length = erroresAntes;
}
}

// ===== 3) Nada reconocido: si tiene numeros, que lo lea la IA =====
// Los "errores" NO bloquean a la IA: frases sueltas de un mensaje de proveedor
// (ej. "Pedidos +573219343265") generaban errores falsos y tapaban el mensaje entero.
// Se pasan igual, para mostrarlos solo si la IA tampoco encuentra nada.
if (noEntendidos.length){
  {
    const promptSistema = [
      'Sos un extractor de tasas de cambio. Te paso el texto CRUDO del mensaje de UN proveedor de remesas.',
      'Devolve SOLO JSON valido con esta forma exacta:',
      '{"proveedores":[{"nombre":"<nombre del proveedor>","filas":[{"pais":"<nombre EXACTO de la lista>","envio":<numero o null>,"recibo":<numero o null>}]}]}',
      '',
      'PAISES VALIDOS (usa EXACTAMENTE estos nombres, tal cual estan escritos):',
      paisesValidos.join(' | '),
      '',
      'REGLAS:',
      '- El nombre del proveedor, en este orden: 1) si el texto empieza con "Proveedor: X" o la primera linea es solo un nombre corto, usa ese; 2) si no, el titulo del mensaje (ej. "*CORPORACION GRUPO ELITE*"); 3) si no hay ninguno, mira si te pasaron un "NOMBRE YA CONOCIDO" mas abajo y usa ese; 4) si tampoco, usa "Proveedor".',
      '- MUY IMPORTANTE: un mismo mensaje suele traer DOS listas separadas, una de ENVIO y otra de RECIBO (a veces con un titulo tipo "*RECIBO*"). Tenes que extraer las DOS. Recorre el mensaje linea por linea de arriba a abajo y no te saltees ninguna seccion.',
      '- NUNCA asignes un numero a un pais que no aparece en ESA misma linea. Si la linea dice COP es Colombia, si dice ARS es Argentina, etc. No inventes paises.',
      '',
      '=== COMO DECIDIR SI UN NUMERO ES "ENVIO" O "RECIBO" (lo mas importante) ===',
      'ENVIO  = el dolar/USDT va HACIA el pais. Nosotros pagamos dolares y alguien cobra moneda local alla.',
      'RECIBO = la moneda local va HACIA el dolar. Alguien entrega moneda local alla y nosotros recibimos dolares.',
      '',
      'Pista 1 - ORDEN DE LAS MONEDAS (la mas confiable): "X/Y" significa de X hacia Y.',
      '  "USDT/COP", "USD/CHILE", "DOLAR/ARS"  -> ENVIO.',
      '  "COP/USDT", "ARS/DOLAR", "MXN/USDT"   -> RECIBO.',
      '',
      'Pista 2 - CUIDADO: cuando el proveedor habla en primera persona lo dice desde SU lado,',
      'que es el CONTRARIO al nuestro. Fijate SIEMPRE en que moneda menciona:',
      '  "RECIBO USDT" / "USDT RECIBO" / "recibo dolares"  -> el proveedor RECIBE dolares y entrega moneda local -> para nosotros es ENVIO.',
      '  "DOY USDT" / "USDT DOY" / "entrego dolares"       -> el proveedor DA dolares y cobra moneda local     -> para nosotros es RECIBO.',
      '  "RECIBIENDO DEPOSITOS" / "recibo COP" / "recibo pesos" -> el proveedor recibe MONEDA LOCAL -> RECIBO.',
      '  "RETIROS" / "retiros sin tarjeta" (el destinatario retira alla) -> ENVIO.',
      '  "pagando usdt x COP" / "pago usdt por pesos"      -> se pagan dolares para entregar pesos -> ENVIO.',
      '',
      'EJEMPLOS YA RESUELTOS (son lineas REALES de estos proveedores; respetalos al pie de la letra):',
      '  "🇧🇷 5.08*USDT* RECIBO"              -> Brasil,   envio 5.08   (el proveedor RECIBE usdt y entrega reales)',
      '  "🇨🇴 3060 *USDT* RECIBO"             -> Colombia, envio 3060   (idem: recibe usdt)',
      '  "🇲🇽 18.80 *USDT* DOY"               -> Mexico,   recibo 18.80 (el proveedor DA usdt y cobra pesos)',
      '  "USDT🌐/COP🇨🇴 2989"                 -> Colombia, envio 2989',
      '  "🇨🇴COP /USDT 🌐 DOLAR BCP 3193"     -> Colombia, recibo 3193',
      '  "RETIROS SIN TARJETA 16.30"          -> envio 16.30',
      '  "RECIBIENDO MEXICO DEPOSITOS 18.20"  -> recibo 18.20',
      '  "Para Recibir ... A USDT 21.30" (mensaje de Mexico, Cambios Rene) -> Mexico, recibo 21.30',
      '  "Para Enviar a Mexico ... Retiros sin Tarjeta: 18.75 / Transferencias: 18.75" -> Mexico, envio 18.75',
      '  "Para Recibir ... A Bs 47.700" (en mensaje de Mexico) -> IGNORAR (es MXN a Bs, la base NO es dolar/USDT)',
      '  "Agencias: Oxxo (Cobra 12 pesos de comision por codigo)" -> IGNORAR (es comision, NO es una tasa)',
      '',
      'FORMATO "X MONEDA = 1 USDT" (viene de fotos/imagenes de proveedores): el "= 1 USDT" solo dice el precio,',
      'NO dice la direccion. La direccion la da la FRASE que esta junto a ese pais:',
      '  "Recibimos Mexico y damos USDT"  + "21.60 MXN = 1 USDT"  -> Mexico,   recibo 21.60 (el proveedor DA usdt)',
      '  "Doy por PIX y recibimos USDT"   + "5.42 BRL = 1 USDT"   -> Brasil,   envio 5.42   (el proveedor RECIBE usdt)',
      '  "Pago por corresponsal y recibimos USDT" + "3.450 COP = 1 USDT" -> Colombia, envio 3450 (el proveedor RECIBE usdt)',
      '  "ECUADOR ... 1 a 1 (USD / USDT)" -> IGNORALO: Ecuador usa dolares, no es una tasa de cambio.',
      'El texto de una foto puede venir con tabla ("|") o con lineas cortadas: lee cada pais con SU frase y SU numero.',
      'Fijate que en "USDT RECIBO" y "USDT DOY" la palabra habla del USDT, NO de la moneda local:',
      'si el proveedor RECIBE usdt es ENVIO nuestro; si el proveedor DA usdt es RECIBO nuestro.',
      '',
      'Pista 3 - CONTROL FINAL: para un mismo pais el numero de ENVIO SIEMPRE es MENOR que el de RECIBO',
      '(esa diferencia es la ganancia del proveedor). Si te quedo un ENVIO mas alto que un RECIBO del mismo',
      'pais, casi seguro invertiste la direccion: revisala antes de responder.',
      '',
      '- IGNORA por completo las lineas cuya moneda base NO sea dolar o USDT (ej. "SOL/CHILE" es base sol peruano: ignorala).',
      '',
      '=== RUIDO QUE HAY QUE IGNORAR (estos mensajes traen mucho texto que NO son tasas) ===',
      'Saca UNICAMENTE tasas. Todo lo demas se ignora, aunque tenga numeros. En concreto:',
      '  - FECHAS Y DIAS: "*MIERCOLES* 23/09/26", "*HOY* *lunes*", "14/09/26". Un numero de fecha NUNCA es una tasa.',
      '  - TELEFONOS y contactos: "Pedidos +573219343265", "+57 323 3947051", "wpp", "escribeme al...".',
      '  - AVISOS y recordatorios, normalmente entre parentesis o guiones bajos:',
      '    "(_COLEGAS CON MONTOS PENDIENTES PONERSE AL DIA POR FAVOR_)", "horario de atencion", promociones.',
      '  - SALUDOS y encabezados: "Buen dia", "Actualizacion", "Tasa", "TASA HOY".',
      '  - Emojis decorativos (🚀, ⏬, 📌, ✅) y lineas de guiones o simbolos.',
      '  - "CONSULTAR AL MOMENTO", ❌, tachados, o cualquier linea sin un numero claro de tasa.',
      'Si dudas entre si un numero es una tasa o parte de una fecha/telefono: NO lo pongas.',
      'Es mejor devolver menos tasas y que sean correctas, que inventar una de mas.',
      '- Numeros en formato latino: la coma es decimal y el punto es de miles. "1.668" = 1668. "4,82" = 4.82. Devolvelos como numero JSON normal (punto decimal).',
      '- Los digitos pueden venir como emoji (1️⃣9️⃣.4️⃣0️⃣ = 19.40). Convertilos a numero normal.',
      '- Si de un pais solo hay envio o solo recibo, pone null en el otro.',
      '- Si un pais del mensaje no esta en la lista de validos, omitilo.',
      '- No inventes ningun numero: si no esta en el mensaje, no lo pongas.'
    ].join('\n');
    // UN item por mensaje NO entendido -> UNA llamada a la IA por proveedor. Juntarlos en una sola
    // llamada le baja mucho la precision (se salteo una lista entera de envios y se invento un pais).
    // Las filas que el parser SI entendio (ej. "Jesus 960") viajan aparte en "filasPrevias" para que
    // "Armar Borrador IA" las sume al resultado y no se pierdan.
    const previas = filas.map(f => ({
      Pais: f.Pais,
      envio:  f['Tasa Envio']  !== undefined ? f['Tasa Envio']  : null,
      recibo: f['Tasa Recibo'] !== undefined ? f['Tasa Recibo'] : null,
      prov:   provPorPais[f.Pais] || 'Tu mensaje',
      autoSuma: autoSumaPorPais[f.Pais] || 0
    }));

    return noEntendidos.map((p, i) => {
      const t1 = String(p).trim();
      const conocido = reconocerProveedor(t1);
      const puesto = nombrePuestoAMano(t1);
      // El nombre reconocido va como pista al final del prompt, para ese mensaje en concreto.
      const prompt = conocido
        ? (promptSistema + '\n\nNOMBRE YA CONOCIDO para este formato de mensaje: "' + conocido + '". Usalo si el mensaje no trae uno propio.')
        : promptSistema;
      return { json: { accion:'ia', chatId, textoOriginal: t1, promptSistema: prompt,
                       nombreConocido: conocido, nombrePuesto: puesto,
                       filasPrevias: i === 0 ? previas : [], errores: errores.join('\n') } };
    });
  }
}

if (!filas.length){
  return [{ json: { accion:'error', chatId, errores: errores.join('\n') } }];
}

// Resumen legible en 2 listas (1ra ENVIO, 2da RECIBIR) para confirmar ANTES de escribir.
const listaEnvio = [];
const listaRecibo = [];
for (const f of filas){
  const quien = provPorPais[f.Pais] ? '  [' + provPorPais[f.Pais] + ']' : '';
  if (f['Tasa Envio'] !== undefined){
    listaEnvio.push('• ' + f.Pais + ': ' + f['Tasa Envio'] + quien);
  }
  if (f['Tasa Recibo'] !== undefined){
    const auto = autoSumaPorPais[f.Pais] ? ' (calculado: envio +' + autoSumaPorPais[f.Pais] + ')' : '';
    listaRecibo.push('• ' + f.Pais + ': ' + f['Tasa Recibo'] + auto + quien);
  }
}
const bloquesRes = [];
if (listaEnvio.length)  bloquesRes.push('\uD83D\uDCE4 1. ENV\u00CDO\n' + listaEnvio.join('\n'));
if (listaRecibo.length) bloquesRes.push('\uD83D\uDCE5 2. RECIBIR\n' + listaRecibo.join('\n'));
let resumen = bloquesRes.join('\n\n');
if (errores.length) resumen += '\n\n⚠️ Ignorado:\n' + errores.join('\n');

return [{ json: { accion:'nuevo', chatId, filas, resumen, provPorPais, pendienteJson: JSON.stringify({ filas, resumen, provPorPais }) } }];
'@
# Se inyectan las reglas y proveedores fijos (el heredoc @'...'@ no expande variables de PowerShell).
$interpretarCode = $interpretarCode.Replace('__REGLAS_AUTO__', $REGLAS_AUTO_JS)
$interpretarCode = $interpretarCode.Replace('__ALIAS_PROV__', $ALIAS_PROV_JS)
$interpretarCode = $interpretarCode.Replace('__FIRMAS_PROV__', $FIRMAS_PROV_JS)

# ===================== CODIGO: EXPANDIR FILAS =====================
# Convierte las filas confirmadas en 1 item por pais, para que Google Sheets actualice fila por fila.
$expandirCode = @'
const d = $('Interpretar Mensaje').first().json;
const filas = (d && d.filas) || [];
if (!filas.length) return [];
return filas.map(f => ({ json: f }));
'@

# ===================== CODIGO: TEXTO CONFIRMADO =====================
$textoOkCode = @'
// Se ejecuta una vez, despues de escribir en la hoja.
const d = $('Interpretar Mensaje').first().json;
const n = ((d && d.filas) || []).length;
return [{ json: { texto: '✅ Listo, actualice ' + n + ' ' + (n === 1 ? 'pais' : 'paises') + ' en la hoja.\n\n' + (d.resumen || '') } }];
'@

# ===================== CODIGO: ARMAR BORRADOR DESDE LA IA =====================
# Toma la respuesta de OpenAI (mensaje crudo de un proveedor ya interpretado) y arma el mismo
# formato que produce "Interpretar Mensaje", para reusar el flujo de confirmacion.
$armarBorradorCode = @'
// Reglas de recibo automatico (se inyectan desde el script, ver $REGLAS_AUTO arriba).
const REGLAS_AUTO = __REGLAS_AUTO__;

// Nombres oficiales y firmas fijas de proveedores (se inyectan desde el script).
const ALIAS_PROV = __ALIAS_PROV__;
const FIRMAS_PROV = __FIRMAS_PROV__;
function nombreOficial(s){
  const bruto = String(s == null ? "" : s).trim();
  if (!bruto) return "";
  const n = bruto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  for (const a of ALIAS_PROV){
    const oficialNorm = a.oficial.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    if (n === oficialNorm) return a.oficial;
    for (const x of a.alias){
      const xn = String(x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      if (n === xn || n.indexOf(xn) !== -1) return a.oficial;
    }
  }
  return bruto;
}
function reconocerPorFirma(txt){
  const n = String(txt == null ? "" : txt).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  if (!n) return "";
  for (const f of FIRMAS_PROV){
    for (const g of f.grupos){
      if (g.every(fr => n.indexOf(fr) !== -1)) return f.oficial;
    }
  }
  return "";
}
function norm(s){ return String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]/g,''); }
function parseCSV(text){
  const Q = '"';
  const rows=[]; let row=[]; let cur=''; let inQ=false;
  for (let i=0; i<text.length; i++){
    const c = text[i];
    if (inQ){ if (c===Q){ if (text[i+1]===Q){ cur+=Q; i++; } else inQ=false; } else cur+=c; }
    else { if (c===Q) inQ=true; else if (c===',') { row.push(cur); cur=''; } else if (c==='\r') { } else if (c==='\n') { row.push(cur); rows.push(row); row=[]; cur=''; } else cur+=c; }
  }
  if (cur.length>0 || row.length>0){ row.push(cur); rows.push(row); }
  return rows.map(r => r.map(s => s.trim())).filter(r => r.some(c => c.length>0));
}

const chatId = String($('Interpretar Mensaje').first().json.chatId || '');

// Paises reales de la hoja (para no escribir uno inventado por la IA) y las tasas que tiene HOY,
// que sirven de referencia para avisar de cambios raros.
// Columnas del CSV: 0=Pais, 1=Tasa Envio, 2=Margen Envio, 3=Tasa Recibo.
const paisesValidos = [];
const tasaActual = {};
try {
  const numCSV = (s) => { const v = parseFloat(String(s||'').replace(/\s/g,'').replace(',','.')); return isNaN(v) ? null : v; };
  const filas0 = parseCSV(String($('Leer Paises').first().json.data || ''));
  for (let i=1; i<filas0.length; i++){
    const p=(filas0[i][0]||'').trim();
    if(!p) continue;
    paisesValidos.push(p);
    tasaActual[p] = { envio: numCSV(filas0[i][1]), recibo: numCSV(filas0[i][3]) };
  }
} catch(e){}

// Si una tasa se mueve mas que esto respecto a la hoja, se avisa. Los cambios normales del dia a
// dia rondan el 1-2%; un salto grande suele ser un error de lectura (ej. un envio leido como
// recibo) o un tipeo. No bloquea nada: solo lo marca para que Kelvin lo mire antes de confirmar.
const UMBRAL_CAMBIO = 0.05;   // 5%  -> "revisalo"
const UMBRAL_ABSURDO = 0.40;  // 40% -> eso no es una tasa (suele ser una fecha o un telefono colado)
const cambiosRaros = [];
const absurdos = [];
function revisarCambio(pais, tipo, valor){
  const act = tasaActual[pais];
  if (!act) return '';
  const antes = tipo === 'envio' ? act.envio : act.recibo;
  if (!antes || !valor) return '';
  const dif = (valor - antes) / antes;
  const abs = Math.abs(dif);
  if (abs <= UMBRAL_CAMBIO) return '';
  const pct = (dif * 100).toFixed(1);
  const signo = dif > 0 ? '+' : '';
  // Un salto asi de grande casi nunca es una tasa de verdad: lo normal es que se haya colado un
  // numero de una fecha ("23/09/26") o de un telefono. Se marca aparte y bien visible.
  if (abs >= UMBRAL_ABSURDO){
    absurdos.push(pais + ' ' + tipo + ': la hoja tiene ' + antes + ' y llego ' + valor + ' (' + signo + pct + '%)');
    return '  <== ESTO NO PARECE UNA TASA (la hoja tiene ' + antes + ')';
  }
  cambiosRaros.push(pais + ' ' + tipo + ': ' + antes + ' -> ' + valor + ' (' + signo + pct + '%)');
  return '  <-- OJO, cambio de ' + signo + pct + '%';
}

// ===== APRENDER LA FORMA DE CADA PROVEEDOR =====
// Misma logica que en "Interpretar Mensaje": se guarda el conjunto de palabras del mensaje junto
// al nombre, para reconocerlo la proxima vez sin que Kelvin tenga que escribirlo.
const IGNORAR_PAL = ['lunes','martes','miercoles','jueves','viernes','sabado','domingo',
  'buen','buenos','buena','dias','dia','tardes','noches','hoy','ayer',
  'enero','febrero','marzo','abril','mayo','junio','julio','agosto',
  'septiembre','octubre','noviembre','diciembre','tasa','tasas','actualizacion'];
function palabrasClave(txt){
  const limpio = String(txt||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z]+/g,' ');
  const out = [];
  for (const w of limpio.split(' ')){
    if (w.length >= 4 && IGNORAR_PAL.indexOf(w) === -1 && out.indexOf(w) === -1) out.push(w);
  }
  return out;
}
const esNombreUtil = (s) => {
  const n = String(s||'').trim();
  return n.length >= 3 && !/^proveedor\s*\d*$/i.test(n);
};
// Cuanto del formato GUARDADO aparece en el mensaje nuevo. Misma funcion que usa
// "Interpretar Mensaje" para reconocer al proveedor; aca sirve para detectar que un
// formato ya guardado es el MISMO de ahora y no dejarlo duplicado con otro nombre.
function parecidoPal(a, b){
  if (!a.length || !b.length) return 0;
  let comunes = 0;
  for (const w of b) if (a.indexOf(w) !== -1) comunes++;
  if (comunes < 3) return 0;
  return comunes / b.length;
}

// Lo que ya habia guardado
let provFormatos = [];
try {
  const crudo = $('Redis Leer Proveedores').first().json.provFormatos;
  if (crudo) provFormatos = (typeof crudo === 'string') ? JSON.parse(crudo) : crudo;
  if (!Array.isArray(provFormatos)) provFormatos = [];
} catch(e){ provFormatos = []; }
// Misma normalizacion que arriba, para que lo que se vuelva a guardar quede limpio.
(function(){
  const vistos = {};
  const out = [];
  for (const c of provFormatos){
    if (!c || !c.nombre) continue;
    const nom = nombreOficial(c.nombre);
    const k = nom.toLowerCase();
    if (vistos[k]) continue;
    vistos[k] = true;
    out.push({ nombre: nom, palabras: c.palabras });
  }
  provFormatos = out;
})();

// Los mensajes originales, en el MISMO orden que las respuestas de la IA (una llamada por mensaje)
let origenes = [];
try { origenes = $('Interpretar Mensaje').all().map(i => i.json); } catch(e){ origenes = []; }

// Respuestas de OpenAI: puede venir UNA por cada mensaje de proveedor (una llamada por mensaje).
const gruposIA = [];
let items = [];
try { items = $input.all(); } catch(e){ items = [{ json: $json }]; }
let n = 0;
for (let idx = 0; idx < items.length; idx++){
  const it = items[idx];
  let cont = '';
  try { cont = String(it.json.choices[0].message.content || ''); } catch(e){ continue; }
  cont = cont.replace(/^```(?:json)?/i,'').replace(/```$/,'').trim();
  let data = null;
  try { data = JSON.parse(cont); } catch(e){ continue; }
  n++;
  let deEsteMensaje = [];
  if (data && Array.isArray(data.proveedores)) deEsteMensaje = data.proveedores;
  else if (data && Array.isArray(data.filas)) deEsteMensaje = [{ nombre: data.nombre || ('Proveedor ' + n), filas: data.filas }];

  // COMO SE DECIDE EL NOMBRE (en este orden):
  //   1. El que Kelvin escribio arriba del mensaje hoy    (manda siempre)
  //   2. El que ya se aprendio para ese formato           (lo que el eligio otro dia)
  //   3. El titulo del mensaje, que es lo que saca la IA
  // Antes el titulo iba SEGUNDO y le ganaba al nombre aprendido: por eso Solano salia siempre como
  // "ACTIVOS X PERU" aunque Kelvin lo llamara Solano; el nombre que el ponia nunca se quedaba.
  const og = origenes[idx] || {};
  const nombreMando = nombreOficial(String(og.nombrePuesto || '').trim() || String(og.nombreConocido || '').trim());
  if (nombreMando && deEsteMensaje.length === 1) deEsteMensaje[0].nombre = nombreMando;

  // Proveedor con regla que NO escribe el pais: Jesus manda literalmente "955" y la IA no tiene
  // como saber que son bolivares, asi que devuelve filas vacias. Aca se arma la fila con el pais
  // de la regla y los numeros del mensaje (1 numero = envio; 2 = envio y recibo).
  const origPrev = origenes[idx];
  if (deEsteMensaje.length === 1 && (!deEsteMensaje[0].filas || !deEsteMensaje[0].filas.length) && origPrev && origPrev.textoOriginal){
    const nom = String(deEsteMensaje[0].nombre || '');
    let regla = null;
    // Igual que arriba: solo los que mandan el numero pelado. Para los demas, sacar numeros a
    // lo bruto del texto es peligroso ("3.070" se leeria como 3.07).
    for (const rg of REGLAS_AUTO){ if (rg.soloNumeros && norm(nom).indexOf(norm(rg.proveedor)) !== -1){ regla = rg; break; } }
    if (regla){
      const nums = [];
      for (const tk of String(origPrev.textoOriginal).split(/[\s\/|;,]+/)){
        const limpio = tk.replace(/[^\d.]/g,'');
        if (!limpio) continue;
        const v = Number(limpio.split('.').length > 2 ? limpio.replace(/\./g,'') : limpio);
        if (!isNaN(v) && v > 0) nums.push(v);
      }
      if (nums.length >= 1){
        deEsteMensaje[0].filas = [{ pais: regla.pais, envio: nums[0], recibo: nums.length >= 2 ? nums[1] : null }];
      }
    }
  }
  for (const g of deEsteMensaje) gruposIA.push(g);

  // Aprender: si de este mensaje salio UN proveedor con nombre util, se guarda su forma.
  // Si Kelvin puso el nombre a mano en la primera linea, se quita antes de extraer palabras clave
  // para no exigir que vuelva a escribir el nombre al dia siguiente.
  const orig = origenes[idx];
  if (deEsteMensaje.length === 1 && orig && orig.textoOriginal && esNombreUtil(deEsteMensaje[0].nombre)){
    const nombre = nombreOficial(deEsteMensaje[0].nombre).trim().slice(0,40);
    let textoParaAprender = String(orig.textoOriginal);
    if (orig.nombrePuesto){
      const lsOrig = textoParaAprender.split('\n');
      if (lsOrig.length >= 2) textoParaAprender = lsOrig.slice(1).join('\n');
    }
    const palabras = palabrasClave(textoParaAprender);
    if (palabras.length >= 3){
      // Se borra la entrada vieja por DOS motivos, no solo por el nombre:
      //   a) se llama igual -> es una actualizacion del mismo proveedor;
      //   b) su FORMATO es practicamente el mismo -> es el mismo proveedor guardado
      //      con otro nombre. Sin (b) quedaban duplicados: Solano estaba como
      //      "SOLANO" y como "ACTIVOS X PERU", porque su mensaje viene con ese titulo.
      const mismoNombre  = (x) => String(x.nombre).toLowerCase() === nombre.toLowerCase();
      const mismoFormato = (x) => Array.isArray(x.palabras)
        && (parecidoPal(palabras, x.palabras) >= 0.7 || parecidoPal(x.palabras, palabras) >= 0.7);
      provFormatos = provFormatos.filter(x => x && x.nombre && !mismoNombre(x) && !mismoFormato(x));
      provFormatos.unshift({ nombre, palabras });
    }
  }
}
provFormatos = provFormatos.slice(0, 30);   // tope, para que no crezca sin control

// Aplana: una entrada por (proveedor, pais).
const entradas = [];
const omitidos = [];

// Filas que el parser normal YA entendio antes de llamar a la IA (ej. "Jesus 960"). Entran a la
// comparacion como un proveedor mas, para que no se pierdan cuando en la misma tanda hay mensajes
// que si necesitan IA.
try {
  const previas = $('Interpretar Mensaje').first().json.filasPrevias || [];
  for (const f of previas){
    if (!f || !f.Pais) continue;
    entradas.push({ pais: f.Pais, prov: f.prov || 'Tu mensaje',
                    envio: (f.envio === null || f.envio === undefined) ? null : Number(f.envio),
                    recibo: (f.recibo === null || f.recibo === undefined) ? null : Number(f.recibo),
                    autoSuma: f.autoSuma || 0 });
  }
} catch(e){}
for (const g of gruposIA){
  const prov = nombreOficial(String((g && g.nombre) || 'Proveedor').trim()).slice(0,40);
  for (const f of ((g && g.filas) || [])){
    const nq = norm(f.pais);
    const pais = paisesValidos.find(p => norm(p) === nq) || paisesValidos.find(p => norm(p).indexOf(nq) === 0);
    if (!pais){ if(f.pais && omitidos.indexOf(String(f.pais)) === -1) omitidos.push(String(f.pais)); continue; }
    const e = (f.envio  === null || f.envio  === undefined || isNaN(Number(f.envio)))  ? null : Number(f.envio);
    let   r = (f.recibo === null || f.recibo === undefined || isNaN(Number(f.recibo))) ? null : Number(f.recibo);
    if (e === null && r === null) continue;

    // REGLAS AUTOMATICAS: hay proveedores que mandan SOLO el envio y el recibo lo pone Kelvin
    // siempre sumando los mismos puntos. Ej: Jesus manda "Venezuela 955" y el recibo va en 975;
    // Caballo manda "3.200 pagando usdt x Cop" y el recibo de Colombia va en 3225.
    // Esta parte SI vale para todas las reglas, con o sin soloNumeros: aca el pais y el
    // proveedor ya estan identificados, lo unico que falta es sumar los puntos.
    let autoSuma = 0;
    if (e !== null && r === null){
      for (const regla of REGLAS_AUTO){
        if (norm(prov).indexOf(norm(regla.proveedor)) !== -1 && norm(pais) === norm(regla.pais)){
          r = e + regla.sumar;
          autoSuma = regla.sumar;
          break;
        }
      }
    }
    entradas.push({ pais, prov, envio: e, recibo: r, autoSuma });
  }
}

// ===== MEJOR OFERTA POR PAIS =====
// Criterio confirmado por el usuario (2026-08-10):
//   ENVIO  -> gana el numero MAS ALTO  (el proveedor entrega mas moneda local por dolar)
//   RECIBO -> gana el numero MAS BAJO  (hacen falta menos pesos para conseguir un dolar)
const porPais = {};
for (const x of entradas){
  if (!porPais[x.pais]) porPais[x.pais] = { envios: [], recibos: [] };
  if (x.envio  !== null) porPais[x.pais].envios.push({ v: x.envio,  prov: x.prov });
  if (x.recibo !== null) porPais[x.pais].recibos.push({ v: x.recibo, prov: x.prov, autoSuma: x.autoSuma || 0 });
}

const filas = [];
const detalleEnvio = [];
const detalleRecibo = [];
const sospechosos = [];
const provGanadorPorPais = {};
for (const pais of Object.keys(porPais)){
  const g = porPais[pais];
  const mejorEnvio  = g.envios.length  ? g.envios.slice().sort((a,b) => b.v - a.v)[0]  : null;  // MAS ALTO
  const mejorRecibo = g.recibos.length ? g.recibos.slice().sort((a,b) => a.v - b.v)[0] : null;  // MAS BAJO
  const fila = { Pais: pais };
  if (mejorEnvio)  fila['Tasa Envio']  = mejorEnvio.v;
  if (mejorRecibo) fila['Tasa Recibo'] = mejorRecibo.v;
  filas.push(fila);
  provGanadorPorPais[pais] = (mejorEnvio && mejorEnvio.prov) || (mejorRecibo && mejorRecibo.prov) || '';

  // Control: el envio SIEMPRE debe ser menor que el recibo (esa diferencia es la ganancia del
  // proveedor). Si sale al reves, lo mas probable es que se haya confundido la direccion.
  const invertido = (mejorEnvio && mejorRecibo && mejorEnvio.v >= mejorRecibo.v);
  if (invertido) sospechosos.push(pais);

  if (mejorEnvio){
    const otros = g.envios.filter(x => x !== mejorEnvio).sort((a,b) => b.v - a.v);
    let linE = '• ' + pais + ': ' + mejorEnvio.v + '  <- ' + mejorEnvio.prov + revisarCambio(pais, 'envio', mejorEnvio.v);
    if (invertido) linE += '  <-- REVISAR (envio >= recibo)';
    if (otros.length) linE += '\n   otros: ' + otros.map(o => o.v + ' (' + o.prov + ')').join(', ');
    detalleEnvio.push(linE);
  }
  if (mejorRecibo){
    const otros = g.recibos.filter(x => x !== mejorRecibo).sort((a,b) => a.v - b.v);
    // Si el recibo lo calculo el bot (regla automatica) se avisa, para que no parezca del proveedor.
    const nota = mejorRecibo.autoSuma ? ' (calculado: envio +' + mejorRecibo.autoSuma + ')' : '';
    let linR = '• ' + pais + ': ' + mejorRecibo.v + '  <- ' + mejorRecibo.prov + nota + revisarCambio(pais, 'recibo', mejorRecibo.v);
    if (invertido) linR += '  <-- REVISAR (envio >= recibo)';
    if (otros.length) linR += '\n   otros: ' + otros.map(o => o.v + ' (' + o.prov + ')' + (o.autoSuma ? ' calculado' : '')).join(', ');
    detalleRecibo.push(linR);
  }
}

if (!filas.length){
  let det = '';
  try { const e = $('Interpretar Mensaje').first().json.errores; if(e) det = '\n\nDetalle:\n' + e; } catch(e){}
  const texto = 'Lei el mensaje pero no pude sacar tasas claras de ahi.' + det
    + '\n\nPasamelas en formato corto, una linea por pais:\n\nColombia 3100 3130\nVenezuela 856 870';
  return [{ json: { chatId, filas: [], resumen: '', pendienteJson: '', sinDatos: true, textoDirecto: texto } }];
}

const cuantosProv = [];
for (const x of entradas){ if (cuantosProv.indexOf(x.prov) === -1) cuantosProv.push(x.prov); }

const bloquesDetalle = [];
if (detalleEnvio.length)  bloquesDetalle.push('\uD83D\uDCE4 1. ENV\u00CDO (gana el mas alto)\n' + detalleEnvio.join('\n'));
if (detalleRecibo.length) bloquesDetalle.push('\uD83D\uDCE5 2. RECIBIR (gana el mas bajo)\n' + detalleRecibo.join('\n'));
let resumen = bloquesDetalle.join('\n\n');
if (absurdos.length) resumen += '\n\n⛔ OJO, esto NO parece una tasa (revisalo antes de confirmar).\n'
  + 'Suele pasar cuando se cuela un numero de una FECHA o un TELEFONO del mensaje:\n'
  + absurdos.map(x => '  - ' + x).join('\n');
if (cambiosRaros.length) resumen += '\n\n⚠️ Estas se movieron mas de lo normal (contra lo que hay en la hoja):\n' + cambiosRaros.map(x => '  - ' + x).join('\n');
if (sospechosos.length) resumen += '\n\n⚠️ Revisa ' + sospechosos.join(', ')
  + ': el envio deberia ser MENOR que el recibo. Puede que el proveedor lo haya escrito al reves.';
if (omitidos.length) resumen += '\n\n(Omiti, no estan en tu hoja: ' + omitidos.join(', ') + ')';

// Borrador copiable en 2 listas (1ra ENVIO, 2da RECIBIR): el usuario lo edita con SUS numeros y lo reenvia.
const borradorEnv = filas.filter(f => f['Tasa Envio'] !== undefined).map(f => f.Pais + ' ' + f['Tasa Envio']);
const borradorRec = filas.filter(f => f['Tasa Recibo'] !== undefined).map(f => f.Pais + ' ' + f['Tasa Recibo']);
const bloquesBorrador = [];
if (borradorEnv.length) bloquesBorrador.push('ENVIO\n' + borradorEnv.join('\n'));
if (borradorRec.length) bloquesBorrador.push('RECIBIR\n' + borradorRec.join('\n'));
const borrador = bloquesBorrador.join('\n\n');

// Resumen corto en 2 listas (el que se guarda como pendiente y se muestra al confirmar).
const cortoEnv = filas.filter(f => f['Tasa Envio'] !== undefined).map(f => '• ' + f.Pais + ': ' + f['Tasa Envio']);
const cortoRec = filas.filter(f => f['Tasa Recibo'] !== undefined).map(f => '• ' + f.Pais + ': ' + f['Tasa Recibo']);
const bloquesCorto = [];
if (cortoEnv.length) bloquesCorto.push('\uD83D\uDCE4 1. ENV\u00CDO\n' + cortoEnv.join('\n'));
if (cortoRec.length) bloquesCorto.push('\uD83D\uDCE5 2. RECIBIR\n' + cortoRec.join('\n'));
const resumenCorto = bloquesCorto.join('\n\n');

return [{ json: { chatId, filas, resumen, resumenCorto, borrador, proveedores: cuantosProv,
                  provPorPais: provGanadorPorPais,
                  provFormatosJson: JSON.stringify(provFormatos),
                  pendienteJson: JSON.stringify({ filas, resumen: resumenCorto, provPorPais: provGanadorPorPais }) } }];
'@
# Se inyectan las reglas y proveedores fijos (el heredoc @'...'@ no expande variables).
$armarBorradorCode = $armarBorradorCode.Replace('__REGLAS_AUTO__', $REGLAS_AUTO_JS)
$armarBorradorCode = $armarBorradorCode.Replace('__ALIAS_PROV__', $ALIAS_PROV_JS)
$armarBorradorCode = $armarBorradorCode.Replace('__FIRMAS_PROV__', $FIRMAS_PROV_JS)

# ===================== CODIGO: TEXTO PEDIR CONFIRMACION =====================
# Sirve para las dos ramas: la del parser normal y la de la IA.
$textoPreguntaCode = @'
let d = null, viaIA = false;
try { const b = $('Armar Borrador IA').first().json; if (b && (b.resumen || b.sinDatos)) { d = b; viaIA = true; } } catch(e){}
if (!d) { try { d = $('Interpretar Mensaje').first().json; } catch(e){} }
if (!d) return [{ json: { texto: 'No pude procesar el mensaje.' } }];

if (d.sinDatos) return [{ json: { texto: d.textoDirecto, borrador: '' } }];

if (viaIA){
  const provs = d.proveedores || [];
  const encabezado = provs.length > 1
    ? ('Compare ' + provs.length + ' proveedores (' + provs.join(', ') + ') y estas son las MEJORES:')
    : ('Lei el mensaje de ' + (provs[0] || 'el proveedor') + '. OJO: son SUS tasas, sin tus ajustes:');
  // El BORRADOR va aparte, en un 2do mensaje limpio (sin encabezado ni explicaciones), asi se puede
  // copiar de un toque en Telegram, editar y reenviar. Pedido del usuario.
  const texto = encabezado + '\n\n' + d.resumen
    + '\n\n(envio: gana el mas alto | recibo: gana el mas bajo)'
    + '\n\nSi las queres tal cual, responde si.'
    + '\nSi no, copia el mensaje de abajo, cambia los numeros y mandamelo.';
  return [{ json: { texto, borrador: d.borrador || '' } }];
}
return [{ json: { texto: 'Entendi esto:\n\n' + d.resumen + '\n\n¿Lo aplico en la hoja? Responde *si* o *no*.', borrador: '' } }];
'@

# ===================== CODIGO: PREPARAR BORRADOR (2do mensaje) =====================
# El borrador se manda SOLO, sin encabezado, para poder copiarlo de un toque en Telegram.
# Si no hay borrador (el usuario ya mando el formato corto), no se envia nada.
$prepararBorradorCode = @'
let b = '';
try { b = String($('Texto Pregunta').first().json.borrador || '').trim(); } catch(e){}
if (!b) return [];
return [{ json: { texto: b } }];
'@

# ===================== CODIGO: TEXTO ERROR / AYUDA =====================
$textoErrorCode = @'
const d = $('Interpretar Mensaje').first().json;

// Caso aparte: dijo "si"/"no" pero ya no hay nada pendiente (se vencio o nunca se guardo).
// Antes caia en el mensaje de "no pude leer las tasas" y parecia un problema de formato.
if (d.accion === 'sinPendiente'){
  return [{ json: { texto: 'No tengo ninguna actualizacion esperando confirmacion, asi que ese "si" no aplica nada.\n\nMandame las tasas de nuevo y te las confirmo.' } }];
}

const detalle = d.errores ? ('\n\nDetalle:\n' + d.errores) : '';
const ayuda = 'No pude leer las tasas.' + detalle
  + '\n\nFormas que entiendo:\n'
  + '\n1) Corto (una linea por pais):\nColombia 3100 3130\nVenezuela 856 870\n   (primer numero = envio, segundo = recibo)\n'
  + '\n2) Con abreviatura:\ncol 3100 3130\nven 856 870\n'
  + '\n3) Solo una de las dos:\ncol 3100        (solo envio)\ncol r 3130      (solo recibo)\n'
  + '\n   OJO: en Colombia y Venezuela, si mandas solo el envio el recibo se calcula solo\n'
  + '   (Colombia envio +25, Venezuela envio +20). Si queres otro recibo, mandalo escrito.\n'
  + '\n4) Largo (como antes):\nColombia\nenvio: 3100\nrecibo: 3130\n'
  + '\nTambien podes pegarme el mensaje tal cual te lo manda un proveedor, o mandarme la FOTO de sus tasas, y lo interpreto.';
return [{ json: { texto: ayuda } }];
'@

# Texto fijo con emoji: va en heredoc porque PowerShell 5.1 no tolera emojis en strings inline.
$txtCancelado = @'
Cancelado, no toque nada en la hoja 👍
'@
$txtCancelado = $txtCancelado.Trim()

# ===================== CODIGO: FOTOS DE TASAS (03/12) =====================
# Kelvin manda a veces la FOTO de las tasas de un proveedor (ej. la tarjeta "TASAS DEL DIA" de
# Miguelacho). La foto se TRANSCRIBE a texto con gpt-4o (solo copiar, sin interpretar) y ese texto
# entra a la pausa de 45s como un mensaje mas, marcado con [FOTO] en la primera linea. De ahi en
# adelante sigue el camino de siempre (IA de tasas, comparacion, controles de >5% y confirmacion).
$prepararFotoCode = @'
const item = $input.first();
const bin = item.binary || {};
const clave = Object.keys(bin)[0];
if (!clave) return [{ json: { sinFoto: true, cuerpo: {} } }];
const buf = await this.helpers.getBinaryDataBuffer(0, clave);
// Telegram a veces la entrega como "application/octet-stream": OpenAI exige un tipo de imagen.
let tipo = String(bin[clave].mimeType || '');
if (!/^image\//.test(tipo)) tipo = /\.png$/i.test(String(bin[clave].fileName || '')) ? 'image/png' : 'image/jpeg';
const PROMPT = [
  'Transcribe TODO el texto de esta imagen, tal cual, de arriba a abajo, una linea por renglon.',
  'Copia los numeros EXACTAMENTE como aparecen, con sus puntos y comas (ej. "3.450", "21.60").',
  'Respeta que frase va con que numero: cada recuadro o seccion en su propio grupo de lineas.',
  'NO interpretes, NO calcules, NO traduzcas, NO resumas y NO agregues nada tuyo.',
  'Si la imagen no tiene texto, responde solo: SIN TEXTO'
].join('\n');
const cuerpo = {
  model: 'gpt-4o', temperature: 0, max_tokens: 1500,
  messages: [{ role: 'user', content: [
    { type: 'text', text: PROMPT },
    { type: 'image_url', image_url: { url: 'data:' + tipo + ';base64,' + buf.toString('base64'), detail: 'high' } }
  ] }]
};
return [{ json: { cuerpo } }];
'@

$textoFotoCode = @'
let leido = '';
try { leido = String($json.choices[0].message.content || '').trim(); } catch(e){}
if (/^SIN TEXTO\.?$/i.test(leido)) leido = '';
// Lo que Kelvin escribio debajo de la foto (ej. el nombre del proveedor) va arriba de todo.
let pie = '';
try { pie = String($('Prep Debounce').first().json.texto || '').trim(); } catch(e){}
const texto = '[FOTO]\n' + (pie ? pie + '\n' : '') + leido;
return [{ json: { texto } }];
'@

# ===================== CODIGO: HISTORIAL EN SUPABASE + REDIS VIVO + AVISO WA (09/12) =====================
$armarHistorialTasasCode = @'
// Arma 1 fila por pais actualizado para public.historial_tasas (Supabase).
function parseCSV(text){
  const Q = '"';
  const rows=[]; let row=[]; let cur=''; let inQ=false;
  for (let i=0; i<text.length; i++){
    const c = text[i];
    if (inQ){ if (c===Q){ if (text[i+1]===Q){ cur+=Q; i++; } else inQ=false; } else cur+=c; }
    else { if (c===Q) inQ=true; else if (c===',') { row.push(cur); cur=''; } else if (c==='\r') { } else if (c==='\n') { row.push(cur); rows.push(row); row=[]; cur=''; } else cur+=c; }
  }
  if (cur.length>0 || row.length>0){ row.push(cur); rows.push(row); }
  return rows.map(r => r.map(s => s.trim())).filter(r => r.some(c => c.length>0));
}
const norm = s => String(s||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
const numN = s => { if (s===undefined||s===null||String(s).trim()==='') return null; const n = parseFloat(String(s).replace(/\s/g,'').replace(',','.')); return isNaN(n)?null:n; };
const r4 = n => (n===null||n===undefined||isNaN(n)) ? null : Math.round(n * 10000) / 10000;

let filasUpd = [];
let provMap = {};
try {
  const im = $('Interpretar Mensaje').first().json || {};
  filasUpd = im.filas || [];
  provMap = im.provPorPais || {};
} catch(e){}
if (!Array.isArray(filasUpd) || !filasUpd.length) return [];

const csvRaw = String(($('Leer Paises').first().json || {}).data || '');
const rows = csvRaw ? parseCSV(csvRaw) : [];
const head = (rows[0] || []).map(norm);
const idx = {
  mE: 2,
  mEMayor: head.findIndex(h => h.includes('MARGEN ENVIO MAYOR') || h.includes('TASA 1 X CUENTA') || h.includes('TASA 1 CUENTA')),
  mEVIP:   head.findIndex(h => h.includes('MARGEN ENVIO VIP') || h === 'MARGEN VIP' || h === 'VIP'),
  mMRst:   head.findIndex(h => h.includes('MARGEN MAYOR X RST') || h.includes('MARGEN MAYOR RST') || h.includes('MAYOR X RST') || h.includes('MAYOR RST')),
  mM1000:  head.findIndex(h => h.includes('MARGEN MAYOR 1000') || h.includes('MARGEN MAYOR VOLUMEN') || h.includes('MAYOR 1000')),
  prov:    head.findIndex(h => h.includes('PROVEEDOR'))
};
const mapaCsv = {};
for (let i = 1; i < rows.length; i++){
  const r = rows[i]; if (!r[0]) continue;
  mapaCsv[norm(r[0])] = r;
}

const ec = new Date(Date.now() - 5 * 3600000);
const dia = ec.toISOString().slice(0, 10);
const hora_ec = ec.toISOString().slice(11, 16);
let chatId = '';
try { chatId = String($('Telegram Trigger').first().json.message.chat.id || ''); } catch(e){}
const quien = chatId === '627887509' ? 'Kelvin' : chatId === '8892262444' ? 'Operador Uno' : ('chat:' + chatId);

const out = [];
for (const f of filasUpd){
  const pais = String(f.Pais || '').trim();
  if (!pais) continue;
  const row = mapaCsv[norm(pais)] || [];
  const envAnt = numN(row[1]);
  const recAnt = numN(row[3]);
  const envNew = f['Tasa Envio'] !== undefined ? numN(f['Tasa Envio']) : envAnt;
  const recNew = f['Tasa Recibo'] !== undefined ? numN(f['Tasa Recibo']) : recAnt;

  const mDetal  = row.length > 2 ? (numN(row[2]) ?? 0) : 0;
  const mVip    = idx.mEVIP !== -1 ? numN(row[idx.mEVIP]) : null;
  const mMayCta = idx.mEMayor !== -1 ? (numN(row[idx.mEMayor]) ?? mDetal) : mDetal;
  const mMayRst = idx.mMRst !== -1 ? numN(row[idx.mMRst]) : null;
  const mMay1k  = idx.mM1000 !== -1 ? numN(row[idx.mM1000]) : null;
  const prov    = String(f.Proveedor || provMap[pais] || (idx.prov !== -1 ? row[idx.prov] : '') || 'manual').trim();

  const calc = (base, m) => (base !== null && base > 0 && m !== null) ? r4(base * (1 - m / 100)) : null;
  out.push({ json: {
    dia, hora_ec, pais,
    envio_anterior: envAnt, envio_nuevo: envNew,
    recibo_anterior: recAnt, recibo_nuevo: recNew,
    tasa_detal:        calc(envNew, mDetal),
    tasa_detal_vip:    calc(envNew, mVip),
    tasa_mayor_cuenta: calc(envNew, mMayCta),
    tasa_mayor_rst:    calc(envNew, mMayRst),
    tasa_mayor_1000:   calc(envNew, mMay1k),
    proveedor: prov,
    actualizado_por: quien,
    fuente: 'telegram_tasas'
  } });
}
return out;
'@

$armarVivoYAvisoCode = @'
// 1) Actualiza el CSV en memoria para guardarlo en Redis ("tasas:vivo") con 0 retraso.
// 2) Arma el aviso corto de WhatsApp para Notificaciones Clientes.
function parseCSV(text){
  const Q = '"';
  const rows=[]; let row=[]; let cur=''; let inQ=false;
  for (let i=0; i<text.length; i++){
    const c = text[i];
    if (inQ){ if (c===Q){ if (text[i+1]===Q){ cur+=Q; i++; } else inQ=false; } else cur+=c; }
    else { if (c===Q) inQ=true; else if (c===',') { row.push(cur); cur=''; } else if (c==='\r') { } else if (c==='\n') { row.push(cur); rows.push(row); row=[]; cur=''; } else cur+=c; }
  }
  if (cur.length>0 || row.length>0){ row.push(cur); rows.push(row); }
  return rows;
}
const esc = v => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? ('"' + s.replace(/"/g, '""') + '"') : s; };
const norm = s => String(s||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
const fmt2 = n => (n===null||n===undefined||isNaN(n)) ? null : Number(n).toFixed(2);

let hist = [];
try { hist = $('Armar Historial Tasas').all().map(i => i.json).filter(x => x && x.pais); } catch(e){}
if (!hist.length) return [];

const csvRaw = String(($('Leer Paises').first().json || {}).data || '');
const rows = csvRaw ? parseCSV(csvRaw) : [];
const porPais = {};
for (const h of hist) porPais[norm(h.pais)] = h;
for (let i = 1; i < rows.length; i++){
  const h = porPais[norm(rows[i][0])];
  if (!h) continue;
  if (h.envio_nuevo !== null && h.envio_nuevo !== undefined) rows[i][1] = String(h.envio_nuevo);
  if (h.recibo_nuevo !== null && h.recibo_nuevo !== undefined) rows[i][3] = String(h.recibo_nuevo);
}
const csvNuevo = rows.map(r => r.map(esc).join(',')).join('\n');

const ec = new Date(Date.now() - 5 * 3600000);
let hr = ec.getUTCHours(); const ap = hr >= 12 ? 'pm' : 'am'; hr = hr % 12 || 12;
const horaTxt = hr + ':' + String(ec.getUTCMinutes()).padStart(2, '0') + ' ' + ap;

const ls = ['🔄 *Actualización de tasas (' + horaTxt + ')*'];
for (const h of hist){
  const cambioE = (h.envio_anterior !== null && h.envio_nuevo !== null && h.envio_anterior !== h.envio_nuevo)
    ? (h.envio_anterior + ' → ' + h.envio_nuevo)
    : (h.envio_nuevo !== null ? String(h.envio_nuevo) : '--');
  ls.push('• *' + h.pais + ':* ' + cambioE);
  const det = [];
  if (h.tasa_detal !== null) det.push('Detal: ' + fmt2(h.tasa_detal));
  if (h.tasa_detal_vip !== null) det.push('VIP: ' + fmt2(h.tasa_detal_vip));
  if (det.length) ls.push('  ' + det.join(' | '));
  const may = [];
  if (h.tasa_mayor_cuenta !== null) may.push('Cuenta: ' + fmt2(h.tasa_mayor_cuenta));
  if (h.tasa_mayor_rst !== null) may.push('RST: ' + fmt2(h.tasa_mayor_rst));
  if (h.tasa_mayor_1000 !== null) may.push('$1k+: ' + fmt2(h.tasa_mayor_1000));
  if (may.length) ls.push('  Mayor → ' + may.join(' | '));
}

return [{ json: {
  tasasVivoJson: JSON.stringify({ ts: Date.now(), csv: csvNuevo }),
  avisoWa: ls.join('\n')
} }];
'@

# ===================== NODOS =====================
# Credencial de Telegram: creada via API con token PLACEHOLDER. El usuario le pone el token real en la UI de n8n.
$telegramCred  = @{ telegramApi = @{ id = 'qb4kRPKHUMWXYXLl'; name = 'Telegram Tasas Proveedores' } }
$redisCred     = @{ redis = @{ id = 'SKkvpS5A65SOcmJs'; name = 'Redis memoria para Cambios JK' } }
$supaCred      = @{ supabaseApi = @{ id = 'JCvvp9JkZ15OpA9E'; name = 'Supabase Cambios JK' } }
$evoHeaderCred = @{ httpHeaderAuth = @{ id = '70cMtifwmTdIqY1l'; name = 'Evolution apikey Kelvin 0380' } }
$GRUPO_AVISOS  = '120363413942097019@g.us'
# Credencial de Google (cuenta de servicio): la crea el usuario en la UI de n8n pegando el email y
# la private_key del archivo .json descargado. Por eso el nodo "Actualizar Hoja" va SIN credencial:
# el usuario la selecciona del desplegable la primera vez que abre el nodo.

$nodes = @(
  [ordered]@{
    parameters = @{ updates = @('message'); additionalFields = @{} }
    id = 'a1000000-0000-4000-9000-telegramtrig1'; name = 'Telegram Trigger'; type = 'n8n-nodes-base.telegramTrigger'; typeVersion = 1.2; position = @(-400,300)
    credentials = $telegramCred
  },
  [ordered]@{
    # Solo los chats autorizados pueden tocar las tasas. Cualquier otro mensaje se ignora en silencio.
    # Ojo: Telegram manda chat.id como NUMERO, por eso se compara con String(...) contra la lista.
    parameters = @{ conditions = @{ options = @{ caseSensitive = $true; leftValue = ''; typeValidation = 'loose' }; conditions = @( [ordered]@{ id = 'admin-chat-1'; leftValue = "={{ $CHAT_IDS_JS.indexOf(String(`$json.message.chat.id)) !== -1 }}"; rightValue = $true; operator = @{ type = 'boolean'; operation = 'equals' } } ); combinator = 'and' } }
    id = 'a2000000-0000-4000-9000-soloadmin0001'; name = '¿Chat Autorizado?'; type = 'n8n-nodes-base.if'; typeVersion = 2.2; position = @(-200,300)
  },
  # ---------- PAUSA DE 20s: agrupa varios mensajes seguidos (varios proveedores a la vez) ----------
  [ordered]@{
    parameters = @{ jsCode = $prepDebounceCode }
    id = 'g1000000-0000-4000-9000-prepdebounce1'; name = 'Prep Debounce'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(-60,300)
  },
  # ---------- FOTOS: se transcriben a texto y entran a la pausa como un mensaje mas ----------
  [ordered]@{
    parameters = @{ conditions = @{ options = @{ caseSensitive = $true; leftValue = ''; typeValidation = 'loose' }; conditions = @( [ordered]@{ id = 'foto-1'; leftValue = '={{ $json.esFoto }}'; rightValue = $true; operator = @{ type = 'boolean'; operation = 'equals' } } ); combinator = 'and' } }
    id = 'h1000000-0000-4000-9000-esfototasas01'; name = '¿Es Foto?'; type = 'n8n-nodes-base.if'; typeVersion = 2.2; position = @(-60,140)
  },
  [ordered]@{
    parameters = @{ resource = 'file'; operation = 'get'; fileId = '={{ $json.fileId }}'; download = $true; additionalFields = @{} }
    id = 'h2000000-0000-4000-9000-bajarfoto0001'; name = 'Bajar Foto'; type = 'n8n-nodes-base.telegram'; typeVersion = 1.2; position = @(100,-20)
    retryOnFail = $true; maxTries = 3; waitBetweenTries = 2000
    credentials = $telegramCred
  },
  [ordered]@{
    parameters = @{ jsCode = $prepararFotoCode }
    id = 'h3000000-0000-4000-9000-prepfoto00001'; name = 'Preparar Foto'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(260,-20)
  },
  [ordered]@{
    parameters = [ordered]@{
      method = 'POST'
      url = 'https://api.openai.com/v1/chat/completions'
      authentication = 'predefinedCredentialType'
      nodeCredentialType = 'openAiApi'
      sendBody = $true
      specifyBody = 'json'
      jsonBody = '={{ JSON.stringify($json.cuerpo) }}'
      options = @{}
    }
    id = 'h4000000-0000-4000-9000-leerfotoia001'; name = 'Leer Foto con IA'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(420,-20)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; alwaysOutputData = $true
    credentials = @{ openAiApi = @{ id = '44lRGIyEnSk1lMc5'; name = 'cambios jk para n8n' } }
  },
  [ordered]@{
    parameters = @{ jsCode = $textoFotoCode }
    id = 'h5000000-0000-4000-9000-textofoto0001'; name = 'Texto de la Foto'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(580,-20)
  },
  [ordered]@{
    # si/no NO esperan (salida true = atajo); cualquier otra cosa entra al buffer de 20s.
    parameters = @{ conditions = @{ options = @{ caseSensitive = $true; leftValue = ''; typeValidation = 'loose' }; conditions = @( [ordered]@{ id = 'corta-1'; leftValue = '={{ $json.esRespuestaCorta }}'; rightValue = $true; operator = @{ type = 'boolean'; operation = 'equals' } } ); combinator = 'and' } }
    id = 'g2000000-0000-4000-9000-escorta000001'; name = '¿Respuesta Corta?'; type = 'n8n-nodes-base.if'; typeVersion = 2.2; position = @(60,300)
  },
  [ordered]@{
    # $json.texto: viene de Prep Debounce (texto) o de "Texto de la Foto" (lo leido de la foto).
    parameters = @{ operation = 'push'; list = "={{ `$('Prep Debounce').first().json.keyBuf }}"; messageData = '={{ $json.texto }}'; tail = $true }
    id = 'g3000000-0000-4000-9000-rpushtasas001'; name = 'Redis Guardar Msg'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(60,460); credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ operation = 'set'; key = "={{ `$('Prep Debounce').first().json.keyTok }}"; value = "={{ `$('Prep Debounce').first().json.miTs }}"; keyType = 'string'; expire = $true; ttl = 180 }
    id = 'g4000000-0000-4000-9000-rsettoktasas1'; name = 'Redis Marcar Token'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(200,460); credentials = $redisCred
  },
  [ordered]@{
    # 45s: con 20s se partia en dos respuestas (el 4to mensaje llego 22s despues del 3ro).
    parameters = @{ unit = 'seconds'; amount = 45 }
    id = 'g5000000-0000-4000-9000-esperar20s001'; name = 'Esperar Mensajes'; type = 'n8n-nodes-base.wait'; typeVersion = 1.1; position = @(340,460); webhookId = 'b7c8d9e0-1122-4334-9556-esperatasas01'
  },
  [ordered]@{
    parameters = @{ operation = 'get'; key = "={{ `$('Prep Debounce').first().json.keyTok }}"; propertyName = 'tokenActual'; keyType = 'string'; options = @{} }
    id = 'g6000000-0000-4000-9000-rgettoktasas1'; name = 'Redis Leer Token'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(480,460); credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ jsCode = $filtrarUltimoCode }
    id = 'g7000000-0000-4000-9000-filtrarult001'; name = 'Filtrar Ultimo'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(620,460)
  },
  [ordered]@{
    parameters = @{ operation = 'get'; key = "={{ `$('Prep Debounce').first().json.keyBuf }}"; propertyName = 'mensajes'; keyType = 'list'; options = @{} }
    id = 'g8000000-0000-4000-9000-rgetlisttasas'; name = 'Redis Leer Mensajes'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(760,460); credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ operation = 'delete'; key = "={{ `$('Prep Debounce').first().json.keyBuf }}" }
    id = 'g9000000-0000-4000-9000-rdelbuftasas1'; name = 'Redis Borrar Buffer'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(900,460); credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ jsCode = $combinarMsgsCode }
    id = 'ga000000-0000-4000-9000-combinarmsgs1'; name = 'Combinar Mensajes'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1040,460)
  },

  [ordered]@{
    # Lee la hoja de tasas (CSV publicado, solo lectura) para validar los nombres de pais.
    parameters = @{ url = $CSV_TASAS; options = @{} }
    id = 'a3000000-0000-4000-9000-leerpaises001'; name = 'Leer Paises'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(0,300)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 3; waitBetweenTries = 1500; alwaysOutputData = $true
  },
  [ordered]@{
    # ¿Hay una actualizacion esperando confirmacion de este chat?
    parameters = @{ operation = 'get'; key = "={{ 'pendiente:tasas:' + `$('Telegram Trigger').first().json.message.chat.id }}"; propertyName = 'pendienteRaw'; keyType = 'string'; options = @{} }
    id = 'a4000000-0000-4000-9000-rgetpend00001'; name = 'Redis Leer Pendiente'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(200,300)
    onError = 'continueRegularOutput'; alwaysOutputData = $true
    credentials = $redisCred
  },
  [ordered]@{
    # Memoria de proveedores: {nombre, palabras[]} por cada formato ya visto. Sin vencimiento:
    # es lo que evita tener que escribir el nombre del proveedor cada dia.
    parameters = @{ operation = 'get'; key = 'provFormatos:tasas'; propertyName = 'provFormatos'; keyType = 'string'; options = @{} }
    id = 'a7000000-0000-4000-9000-rgetprov00001'; name = 'Redis Leer Proveedores'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(300,300)
    onError = 'continueRegularOutput'; alwaysOutputData = $true
    credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ jsCode = $interpretarCode }
    id = 'a5000000-0000-4000-9000-interpretar01'; name = 'Interpretar Mensaje'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(400,300)
  },
  [ordered]@{
    parameters = @{
      rules = @{ values = @(
        [ordered]@{ conditions = @{ options = @{ caseSensitive = $true; leftValue = ''; typeValidation = 'loose' }; conditions = @( [ordered]@{ id = 'r-conf'; leftValue = '={{ $json.accion }}'; rightValue = 'confirmar'; operator = @{ type = 'string'; operation = 'equals' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'confirmar' },
        [ordered]@{ conditions = @{ options = @{ caseSensitive = $true; leftValue = ''; typeValidation = 'loose' }; conditions = @( [ordered]@{ id = 'r-canc'; leftValue = '={{ $json.accion }}'; rightValue = 'cancelar'; operator = @{ type = 'string'; operation = 'equals' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'cancelar' },
        [ordered]@{ conditions = @{ options = @{ caseSensitive = $true; leftValue = ''; typeValidation = 'loose' }; conditions = @( [ordered]@{ id = 'r-nuevo'; leftValue = '={{ $json.accion }}'; rightValue = 'nuevo'; operator = @{ type = 'string'; operation = 'equals' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'nuevo' },
        [ordered]@{ conditions = @{ options = @{ caseSensitive = $true; leftValue = ''; typeValidation = 'loose' }; conditions = @( [ordered]@{ id = 'r-err'; leftValue = '={{ $json.accion }}'; rightValue = 'error'; operator = @{ type = 'string'; operation = 'equals' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'error' },
        [ordered]@{ conditions = @{ options = @{ caseSensitive = $true; leftValue = ''; typeValidation = 'loose' }; conditions = @( [ordered]@{ id = 'r-ia'; leftValue = '={{ $json.accion }}'; rightValue = 'ia'; operator = @{ type = 'string'; operation = 'equals' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'ia' },
        [ordered]@{ conditions = @{ options = @{ caseSensitive = $true; leftValue = ''; typeValidation = 'loose' }; conditions = @( [ordered]@{ id = 'r-sinpend'; leftValue = '={{ $json.accion }}'; rightValue = 'sinPendiente'; operator = @{ type = 'string'; operation = 'equals' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'sinPendiente' }
      ) }
      options = @{}
    }
    id = 'a6000000-0000-4000-9000-router0000001'; name = 'Router'; type = 'n8n-nodes-base.switch'; typeVersion = 3.2; position = @(600,300)
  },

  # ---------- RAMA: CONFIRMAR (escribe en la hoja) ----------
  [ordered]@{
    parameters = @{ jsCode = $expandirCode }
    id = 'b1000000-0000-4000-9000-expandirfila1'; name = 'Expandir Filas'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(820,60)
  },
  [ordered]@{
    # autoMapInputData: SOLO escribe las columnas que vienen en el item.
    # Si mandaste solo "envio", la columna "Tasa Recibo" queda intacta.
    parameters = [ordered]@{
      authentication = 'serviceAccount'
      resource = 'sheet'
      operation = 'update'
      documentId = @{ __rl = $true; mode = 'id'; value = $SHEET_ID }
      sheetName  = @{ __rl = $true; mode = 'id'; value = $SHEET_GID }
      columns = @{ mappingMode = 'autoMapInputData'; matchingColumns = @('Pais'); value = @{}; schema = @() }
      options = @{}
    }
    id = 'b2000000-0000-4000-9000-updatesheet01'; name = 'Actualizar Hoja'; type = 'n8n-nodes-base.googleSheets'; typeVersion = 4.5; position = @(1020,60)
    retryOnFail = $true; maxTries = 3; waitBetweenTries = 2000
  },
  [ordered]@{
    parameters = @{ operation = 'delete'; key = "={{ 'pendiente:tasas:' + `$('Telegram Trigger').first().json.message.chat.id }}" }
    id = 'b3000000-0000-4000-9000-rdelpend00001'; name = 'Redis Borrar Pendiente'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1220,60)
    onError = 'continueRegularOutput'
    credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ jsCode = $textoOkCode }
    id = 'b4000000-0000-4000-9000-textook000001'; name = 'Texto Confirmado'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1420,60)
    executeOnce = $true
  },
  [ordered]@{
    parameters = @{ chatId = "={{ `$('Telegram Trigger').first().json.message.chat.id }}"; text = '={{ $json.texto }}'; additionalFields = @{ append_attribution = $false } }
    id = 'b5000000-0000-4000-9000-tgok00000001'; name = 'Avisar Actualizado'; type = 'n8n-nodes-base.telegram'; typeVersion = 1.2; position = @(1620,60)
    executeOnce = $true; retryOnFail = $true; maxTries = 3; waitBetweenTries = 2000
    credentials = $telegramCred
  },
  [ordered]@{
    parameters = @{ jsCode = $armarHistorialTasasCode }
    id = 'b6000000-0000-4000-9000-armarhist0001'; name = 'Armar Historial Tasas'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1620,-100)
    executeOnce = $true
  },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'create'; tableId = 'historial_tasas'; dataToSend = 'autoMapInputData'; inputsToIgnore = '' }
    id = 'b7000000-0000-4000-9000-savehist00001'; name = 'Guardar Historial Tasas'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1860,-100)
    onError = 'continueRegularOutput'; credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ jsCode = $armarVivoYAvisoCode }
    id = 'b8000000-0000-4000-9000-armvivotas001'; name = 'Armar Vivo y Aviso'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1860,60)
    executeOnce = $true
  },
  [ordered]@{
    parameters = @{ operation = 'set'; key = 'tasas:vivo'; value = '={{ $json.tasasVivoJson }}'; keyType = 'string'; expire = $true; ttl = 86400 }
    id = 'b9000000-0000-4000-9000-rsetvivo00001'; name = 'Redis Guardar Tasas Vivo'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(2100,-20)
    onError = 'continueRegularOutput'; credentials = $redisCred
  },
  [ordered]@{
    parameters = [ordered]@{
      method = 'POST'
      url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
      authentication = 'genericCredentialType'
      genericAuthType = 'httpHeaderAuth'
      sendHeaders = $true
      headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }
      sendBody = $true
      specifyBody = 'json'
      jsonBody = "={{ JSON.stringify({ number: '$GRUPO_AVISOS', text: `$json.avisoWa }) }}"
      options = @{ timeout = 15000 }
    }
    id = 'ba000000-0000-4000-9000-avisowa000001'; name = 'Avisar Cambio Tasas WA'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(2100,140)
    onError = 'continueRegularOutput'; credentials = $evoHeaderCred
  },

  # ---------- RAMA: CANCELAR ----------
  [ordered]@{
    parameters = @{ operation = 'delete'; key = "={{ 'pendiente:tasas:' + `$('Telegram Trigger').first().json.message.chat.id }}" }
    id = 'c1000000-0000-4000-9000-rdelcancel001'; name = 'Redis Borrar (Cancelar)'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(820,220)
    onError = 'continueRegularOutput'
    credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ chatId = "={{ `$('Telegram Trigger').first().json.message.chat.id }}"; text = $txtCancelado; additionalFields = @{ append_attribution = $false } }
    id = 'c2000000-0000-4000-9000-tgcancel00001'; name = 'Avisar Cancelado'; type = 'n8n-nodes-base.telegram'; typeVersion = 1.2; position = @(1020,220)
    retryOnFail = $true; maxTries = 3; waitBetweenTries = 2000
    credentials = $telegramCred
  },

  # ---------- RAMA: TASAS NUEVAS (guarda pendiente y pregunta) ----------
  [ordered]@{
    # TTL 6 horas. Antes eran 15 min y era MUY poco: Kelvin se toma 20-25 min revisando las tasas
    # antes de responder "si", y para entonces lo pendiente ya se habia borrado -> el bot leia ese
    # "si" como si fuera un mensaje de tasas nuevo y contestaba "no pude leer las tasas".
    # (Casos reales: 23 min el 01/09 11:04->11:27 y 22.8 min el mismo dia 13:16->13:38.)
    parameters = @{ operation = 'set'; key = "={{ 'pendiente:tasas:' + `$json.chatId }}"; value = '={{ $json.pendienteJson }}'; keyType = 'string'; expire = $true; ttl = 21600 }
    id = 'd1000000-0000-4000-9000-rsetpend00001'; name = 'Redis Guardar Pendiente'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(820,380)
    credentials = $redisCred
  },
  [ordered]@{
    parameters = @{ jsCode = $textoPreguntaCode }
    id = 'd2000000-0000-4000-9000-textoask00001'; name = 'Texto Pregunta'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1020,380)
  },
  [ordered]@{
    parameters = @{ chatId = "={{ `$('Telegram Trigger').first().json.message.chat.id }}"; text = '={{ $json.texto }}'; additionalFields = @{ append_attribution = $false } }
    id = 'd3000000-0000-4000-9000-tgask00000001'; name = 'Pedir Confirmacion'; type = 'n8n-nodes-base.telegram'; typeVersion = 1.2; position = @(1220,380)
    retryOnFail = $true; maxTries = 3; waitBetweenTries = 2000
    credentials = $telegramCred
  },
  [ordered]@{
    parameters = @{ jsCode = $prepararBorradorCode }
    id = 'd4000000-0000-4000-9000-prepborrador1'; name = 'Preparar Borrador'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1420,380)
  },
  [ordered]@{
    # 2do mensaje: SOLO el borrador, listo para copiar/editar/reenviar.
    parameters = @{ chatId = "={{ `$('Telegram Trigger').first().json.message.chat.id }}"; text = '={{ $json.texto }}'; additionalFields = @{ append_attribution = $false } }
    id = 'd5000000-0000-4000-9000-tgborrador001'; name = 'Enviar Borrador'; type = 'n8n-nodes-base.telegram'; typeVersion = 1.2; position = @(1620,380)
    retryOnFail = $true; maxTries = 3; waitBetweenTries = 2000
    credentials = $telegramCred
  },

  # ---------- RAMA: ERROR / AYUDA ----------
  [ordered]@{
    parameters = @{ jsCode = $textoErrorCode }
    id = 'e1000000-0000-4000-9000-textoerr00001'; name = 'Texto Ayuda'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(820,540)
  },
  [ordered]@{
    parameters = @{ chatId = "={{ `$('Telegram Trigger').first().json.message.chat.id }}"; text = '={{ $json.texto }}'; additionalFields = @{ append_attribution = $false } }
    id = 'e2000000-0000-4000-9000-tgerr00000001'; name = 'Avisar Formato'; type = 'n8n-nodes-base.telegram'; typeVersion = 1.2; position = @(1020,540)
    retryOnFail = $true; maxTries = 3; waitBetweenTries = 2000
    credentials = $telegramCred
  },

  # ---------- RAMA: IA (mensaje crudo de un proveedor) ----------
  [ordered]@{
    # Solo corre cuando el parser normal NO entendio nada y el texto parece una lista de tasas.
    # Asi el gasto de OpenAI es minimo: el uso diario normal no pasa por aca.
    parameters = [ordered]@{
      method = 'POST'
      url = 'https://api.openai.com/v1/chat/completions'
      authentication = 'predefinedCredentialType'
      nodeCredentialType = 'openAiApi'
      sendBody = $true
      specifyBody = 'json'
      # gpt-4o (no mini): una tasa mal leida cuesta plata real y el volumen es de pocas llamadas por dia.
      jsonBody = "={{ JSON.stringify({ model: 'gpt-4o', temperature: 0, response_format: { type: 'json_object' }, messages: [ { role: 'system', content: `$json.promptSistema }, { role: 'user', content: `$json.textoOriginal } ] }) }}"
      options = @{}
    }
    id = 'f1000000-0000-4000-9000-openaitasas01'; name = 'Leer con IA'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(820,700)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; alwaysOutputData = $true
    credentials = @{ openAiApi = @{ id = '44lRGIyEnSk1lMc5'; name = 'cambios jk para n8n' } }
  },
  [ordered]@{
    parameters = @{ jsCode = $armarBorradorCode }
    id = 'f2000000-0000-4000-9000-borradoria001'; name = 'Armar Borrador IA'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1020,700)
  },
  [ordered]@{
    # Guarda la memoria de proveedores actualizada. Sin TTL: se conserva entre dias.
    parameters = @{ operation = 'set'; key = 'provFormatos:tasas'; value = '={{ $json.provFormatosJson }}'; keyType = 'string' }
    id = 'f3000000-0000-4000-9000-rsetprov00001'; name = 'Redis Guardar Proveedores'; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @(1220,820)
    onError = 'continueRegularOutput'
    credentials = $redisCred
  }
)

$connections = [ordered]@{
  'Telegram Trigger'     = @{ main = @( ,@( @{ node='¿Chat Autorizado?'; type='main'; index=0 } ) ) }
  '¿Chat Autorizado?'    = @{ main = @( ,@( @{ node='Prep Debounce'; type='main'; index=0 } ) ) }
  'Prep Debounce'        = @{ main = @( ,@( @{ node='¿Es Foto?'; type='main'; index=0 } ) ) }
  # true (foto) -> se baja, se transcribe y entra al buffer. false -> texto normal, como siempre.
  '¿Es Foto?'            = @{ main = (
      @( ,@( @{ node='Bajar Foto'; type='main'; index=0 } ) ) +
      @( ,@( @{ node='¿Respuesta Corta?'; type='main'; index=0 } ) )
    ) }
  'Bajar Foto'           = @{ main = @( ,@( @{ node='Preparar Foto'; type='main'; index=0 } ) ) }
  'Preparar Foto'        = @{ main = @( ,@( @{ node='Leer Foto con IA'; type='main'; index=0 } ) ) }
  'Leer Foto con IA'     = @{ main = @( ,@( @{ node='Texto de la Foto'; type='main'; index=0 } ) ) }
  'Texto de la Foto'     = @{ main = @( ,@( @{ node='Redis Guardar Msg'; type='main'; index=0 } ) ) }
  # true (si/no) -> directo, sin esperar. false -> buffer de 20s para juntar varios mensajes.
  '¿Respuesta Corta?'    = @{ main = (
      @( ,@( @{ node='Leer Paises'; type='main'; index=0 } ) ) +
      @( ,@( @{ node='Redis Guardar Msg'; type='main'; index=0 } ) )
    ) }
  'Redis Guardar Msg'    = @{ main = @( ,@( @{ node='Redis Marcar Token'; type='main'; index=0 } ) ) }
  'Redis Marcar Token'   = @{ main = @( ,@( @{ node='Esperar Mensajes'; type='main'; index=0 } ) ) }
  'Esperar Mensajes'          = @{ main = @( ,@( @{ node='Redis Leer Token'; type='main'; index=0 } ) ) }
  'Redis Leer Token'     = @{ main = @( ,@( @{ node='Filtrar Ultimo'; type='main'; index=0 } ) ) }
  'Filtrar Ultimo'       = @{ main = @( ,@( @{ node='Redis Leer Mensajes'; type='main'; index=0 } ) ) }
  'Redis Leer Mensajes'  = @{ main = @( ,@( @{ node='Redis Borrar Buffer'; type='main'; index=0 } ) ) }
  'Redis Borrar Buffer'  = @{ main = @( ,@( @{ node='Combinar Mensajes'; type='main'; index=0 } ) ) }
  'Combinar Mensajes'    = @{ main = @( ,@( @{ node='Leer Paises'; type='main'; index=0 } ) ) }
  'Leer Paises'          = @{ main = @( ,@( @{ node='Redis Leer Pendiente'; type='main'; index=0 } ) ) }
  'Redis Leer Pendiente' = @{ main = @( ,@( @{ node='Redis Leer Proveedores'; type='main'; index=0 } ) ) }
  'Redis Leer Proveedores' = @{ main = @( ,@( @{ node='Interpretar Mensaje'; type='main'; index=0 } ) ) }
  'Interpretar Mensaje'  = @{ main = @( ,@( @{ node='Router'; type='main'; index=0 } ) ) }
  'Router'               = @{ main = (
      @( ,@( @{ node='Expandir Filas'; type='main'; index=0 } ) ) +
      @( ,@( @{ node='Redis Borrar (Cancelar)'; type='main'; index=0 } ) ) +
      @( ,@( @{ node='Redis Guardar Pendiente'; type='main'; index=0 } ) ) +
      @( ,@( @{ node='Texto Ayuda'; type='main'; index=0 } ) ) +
      @( ,@( @{ node='Leer con IA'; type='main'; index=0 } ) ) +
      @( ,@( @{ node='Texto Ayuda'; type='main'; index=0 } ) )
    ) }
  'Leer con IA'          = @{ main = @( ,@( @{ node='Armar Borrador IA'; type='main'; index=0 } ) ) }
  # Sale a los dos lados: guarda lo pendiente (para el si/no) y ademas aprende el formato del proveedor.
  'Armar Borrador IA'    = @{ main = @( ,@( @{ node='Redis Guardar Pendiente'; type='main'; index=0 }, @{ node='Redis Guardar Proveedores'; type='main'; index=0 } ) ) }
  'Expandir Filas'          = @{ main = @( ,@( @{ node='Actualizar Hoja'; type='main'; index=0 } ) ) }
  'Actualizar Hoja'         = @{ main = @( ,@( @{ node='Redis Borrar Pendiente'; type='main'; index=0 } ) ) }
  'Redis Borrar Pendiente'  = @{ main = @( ,@( @{ node='Texto Confirmado'; type='main'; index=0 } ) ) }
  'Texto Confirmado'        = @{ main = @( ,@( @{ node='Avisar Actualizado'; type='main'; index=0 }, @{ node='Armar Historial Tasas'; type='main'; index=0 } ) ) }
  'Armar Historial Tasas'   = @{ main = @( ,@( @{ node='Guardar Historial Tasas'; type='main'; index=0 }, @{ node='Armar Vivo y Aviso'; type='main'; index=0 } ) ) }
  'Armar Vivo y Aviso'      = @{ main = @( ,@( @{ node='Redis Guardar Tasas Vivo'; type='main'; index=0 }, @{ node='Avisar Cambio Tasas WA'; type='main'; index=0 } ) ) }
  'Redis Borrar (Cancelar)' = @{ main = @( ,@( @{ node='Avisar Cancelado'; type='main'; index=0 } ) ) }
  'Redis Guardar Pendiente' = @{ main = @( ,@( @{ node='Texto Pregunta'; type='main'; index=0 } ) ) }
  'Texto Pregunta'          = @{ main = @( ,@( @{ node='Pedir Confirmacion'; type='main'; index=0 } ) ) }
  'Pedir Confirmacion'      = @{ main = @( ,@( @{ node='Preparar Borrador'; type='main'; index=0 } ) ) }
  'Preparar Borrador'       = @{ main = @( ,@( @{ node='Enviar Borrador'; type='main'; index=0 } ) ) }
  'Texto Ayuda'             = @{ main = @( ,@( @{ node='Avisar Formato'; type='main'; index=0 } ) ) }
}

$body = [ordered]@{ name = 'Tasas de Proveedores'; nodes = $nodes; connections = $connections; settings = @{ executionOrder = 'v1' } }

$json = $body | ConvertTo-Json -Depth 40
$json | Out-File -FilePath "C:\Users\USER\Documents\APP PARA CAMBIOS JK CONVERSOR\workflow_tasas_proveedores.json" -Encoding utf8
Write-Output ("JSON 'Tasas de Proveedores' generado. Longitud: " + $json.Length + " chars. Nodos: " + $nodes.Count)
