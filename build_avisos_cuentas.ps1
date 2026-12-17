# ============================================================================
#  WORKFLOW "Avisos: pasar cuentas y tasas"  (Cambios JK)
# ============================================================================
#  Pedido de Kelvin (16/12): que en el grupo de AVISOS ("Notificaciones Clientes") el bot le pase cuentas y tasas
#  cuando se las pidan. Lo puede pedir cualquiera del grupo (ahi solo estan Kelvin y su equipo), por texto o por audio,
#  SIN citar nada (citando un aviso es otra cosa: "Mayor: aprender de avisos").
#
#    "cuenta Ecuador"   (la cuenta del dia para depositar; tambien Peru, Colombia, Venezuela... lo que haya en la hoja)
#    "cuenta Ecuador mayor" / "cuenta Ecuador detal"   (solo esa; sin decir, manda las dos si son distintas)
#    "tasas mayor" / "tasas detal"   (la "Pizarra Global" de la app)
#    "tasa Colombia mayor"   (solo la linea de ese pais)
#
#  NO INVENTA: los datos salen de la misma hoja de Google y con el MISMO codigo que ya usan:
#    - la cuenta del dia (rotacion diaria, DETAL/MAYOR, regla del fin de semana de Ecuador, "Valida solo hoy"): el bloque
#      "CUENTAS con ROTACION DIARIA" del bot del detal (build_ia_atencion.ps1), copiado tal cual al construir;
#    - las tasas: el lector de la hoja y la "Pizarra Global" de la app (src/constants.js y src/GeneradorEstados.jsx),
#      con el motor src/motor.js, copiados tal cual al construir.
#  Si alguno de esos archivos cambia, se vuelve a construir y desplegar este workflow (y la prueba test_avisos_cuentas.mjs
#  compara contra la app).
#
#    1. Cuando lo Llama el Bot -> 2. ¿Es Audio? -> si: 3. Descargar Audio -> 4. Audio a Binario -> 5. Transcribir Audio
#       -> 6. Poner Texto del Audio -> 7. Entender Pedido (si no es un pedido claro, se calla) -> 8. Consultar Tasas
#       -> 9. Consultar Cuentas -> 10. Armar Respuesta -> 11. Responder en Avisos (citando el pedido) -> 12. Fallo la Cita?
#       -> 13. Responder sin Cita
#
#  Lo llama el bot principal (build_v12.ps1, accionPausa 'cuentas', nodo "Avisos Cuentas y Tasas").
#  Genera workflow_avisos_cuentas.json. Se sube con scripts\desplegar_avisos_cuentas.ps1.
#  Se crea INACTIVO; Kelvin lo publica a mano en n8n (sin eso el bot principal no se puede desplegar).
# ============================================================================
$ErrorActionPreference = 'Stop'

$GRUPO_AVISOS = '120363413942097019@g.us'        # grupo "Notificaciones Clientes"
$openAiCred  = @{ openAiApi = @{ id = '44lRGIyEnSk1lMc5'; name = 'cambios jk para n8n' } }
$evoHttpCred = @{ httpHeaderAuth = @{ id = '70cMtifwmTdIqY1l'; name = 'Evolution apikey Kelvin 0380' } }
$HOJA = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRwirpun5iWeuc7fc0mvv-nXQl-2ZyJMkOOJbNGLoh9U5qb5Hy9SRKnldeifWHp8a10MC1UK_0DU8co/pub?'

# ===================== PIEZAS COPIADAS (una sola fuente) =====================
function Leer-Texto($rel){
  $p = Join-Path $PSScriptRoot $rel
  if(-not (Test-Path $p)){ throw "No encontre $rel" }
  $t = [System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8)
  if($t.Length -gt 0 -and [int][char]$t[0] -eq 0xFEFF){ $t = $t.Substring(1) }
  return ($t -replace "`r`n", "`n")
}
function Sacar-Bloque($texto, $inicio, $fin, $que, [switch]$sinFin){
  $i = $texto.IndexOf($inicio)
  if($i -lt 0){ throw "No encontre el comienzo de $que ($inicio)" }
  $j = $texto.IndexOf($fin, $i + $inicio.Length)
  if($j -lt 0){ throw "No encontre el final de $que" }
  if($sinFin){ return $texto.Substring($i, $j - $i) }
  return $texto.Substring($i, $j + $fin.Length - $i)
}

# --- del bot del detal (build_ia_atencion.ps1): el lector del CSV y la cuenta del dia ---
$ia = Leer-Texto 'build_ia_atencion.ps1'
$parseCsvJs = Sacar-Bloque $ia 'function parseCSV(text){' "`n}`n" 'parseCSV'
$bloqueCuentasJs = Sacar-Bloque $ia '// ===== CUENTAS con ROTACION DIARIA' '// ===== PERFIL DEL CLIENTE' 'el bloque de cuentas' -sinFin
foreach($debe in @("`$('Consultar Cuentas')", 'const cuentasBuenas', 'BANCOS_FINDE_EC', 'selloFecha', 'const cuentas = []', 'avisosCuentas')){
  if(-not $bloqueCuentasJs.Contains($debe)){ throw "El bloque de cuentas del detal ya no tiene '$debe': revisa build_avisos_cuentas.ps1" }
}
if($bloqueCuentasJs -match '__[A-Z_]+__'){ throw 'El bloque de cuentas del detal trae un marcador __X__ sin reemplazar.' }

# --- de la app (src/constants.js): la hoja de tasas tal como la lee la app ---
$cst = Leer-Texto 'src\constants.js'
$appHojaJs = @(
  (Sacar-Bloque $cst 'export const PAISES_INICIALES = [' "`n]`n" 'PAISES_INICIALES'),
  (Sacar-Bloque $cst 'export function formatearMonto(' "`n}`n" 'formatearMonto'),
  (Sacar-Bloque $cst 'export async function sincronizarGoogleSheets()' "`n}`n" 'sincronizarGoogleSheets'),
  (Sacar-Bloque $cst 'export function cargarPaises()' "`n}`n" 'cargarPaises')
) -join "`n"
$appHojaJs = $appHojaJs -replace '(?m)^export\s+', ''
# en n8n no hay navegador: la hoja ya la bajo "Consultar Tasas" y la memoria es un objeto (se cambian solo esos 2 nombres)
$nFetch = ([regex]::Matches($appHojaJs, 'await fetch\(')).Count
$nLs = ([regex]::Matches($appHojaJs, 'localStorage\.')).Count
if($nFetch -ne 1 -or $nLs -lt 2){ throw "La app cambio como baja la hoja (fetch=$nFetch, localStorage=$nLs): revisa build_avisos_cuentas.ps1" }
$appHojaJs = $appHojaJs.Replace('await fetch(', 'await fetchHoja(').Replace('localStorage.', 'almacenHoja.')

# --- de la app (src/GeneradorEstados.jsx): la Pizarra Global ---
$gen = Leer-Texto 'src\GeneradorEstados.jsx'
$formatearTasaJs = Sacar-Bloque $gen 'const formatearTasa = (valor) => {' "`n}`n" 'formatearTasa'
$pizarraJs = Sacar-Bloque $gen '  const generarTextoPizarra = () => {' "`n  };`n" 'generarTextoPizarra'
$fechaApp = "new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })"
if(-not $pizarraJs.Contains($fechaApp)){ throw 'La pizarra de la app cambio la fecha: revisa build_avisos_cuentas.ps1' }
# el servidor de n8n esta en otra hora: la fecha va en hora de Ecuador (lo unico que se le cambia)
$pizarraJs = $pizarraJs.Replace($fechaApp, "new Date().toLocaleDateString('es-ES', { timeZone: 'America/Guayaquil', day: '2-digit', month: '2-digit', year: 'numeric' })")

# --- el motor (src/motor.js, el MISMO de la app), como en build_mayor.ps1 ---
$motorJs = Leer-Texto 'src\motor.js'
$motorJs = $motorJs -replace '(?m)^export\s+function\s+', 'function '
if($motorJs -match '(?m)^\s*(export|import)\s'){ throw 'src/motor.js tiene import/export que no supe quitar.' }
foreach($obligatoria in @('calcularTasaEnvio','calcularTasaRecibo','obtenerTasasProcesadas','calcularConversionInversa','isCajaDolar','tieneTasaMayorRST','tieneTasaMayorVolumen','calcularTasaEnvioVIP','obtenerComisionVIP')){
  if($motorJs -notmatch ('(?m)^function\s+' + $obligatoria + '\b')){ throw "A src/motor.js le falta la funcion '$obligatoria'." }
}

# ===================== 6. PONER TEXTO DEL AUDIO / 4. AUDIO A BINARIO =====================
$audioABinarioCode = @'
// Convierte el base64 del audio (de Evolution) en un archivo para Whisper (igual que en "Mayor: aprender de avisos").
const b64 = $json.base64;
if (!b64) return [{ json: { sinAudio: true } }];
return [{ json: { mimetype: $json.mimetype || '' }, binary: { data: { data: b64, mimeType: 'audio/ogg', fileName: 'audio.ogg' } } }];
'@
$ponerTextoAudioCode = @'
// Lo que se dijo en el audio, como si lo hubieran escrito. Si no se pudo bajar o transcribir, queda vacio y se calla
// (no se sabe si era un pedido).
const base = $('Cuando lo Llama el Bot').first().json || {};
let t = '';
try { t = String($json.text || '').trim(); } catch(e){}
return [{ json: Object.assign({}, base, { texto: t.slice(0, 500), audio: true }) }];
'@

# ===================== 7. ENTENDER PEDIDO =====================
$entenderCode = @'
// ¿Pidieron una CUENTA o las TASAS? Si no es un pedido claro, se calla (return []): en avisos se conversa de todo y el
// bot no se debe meter. Sirve: "cuenta Ecuador", "pásame la cuenta de Perú", "cuenta Ecuador mayor", "tasas mayor",
// "tasas detal", "tasa Colombia mayor"... Por audio se aceptan algunas palabras de mas (se habla mas que se escribe).
const e = $input.first().json || {};
const audio = e.audio === true;
const texto = String(e.texto || '').trim();
if (!texto) return [];
const n = texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
// un comentario SOBRE una cuenta o una tasa no es un pedido ("la cuenta de Ecuador esta mala", "subio la tasa")
if (/\b(mala|malo|mal|error|errad[ao]s?|equivocad[ao]s?|sirve|bloquead[ao]s?|cerrad[ao]s?|cambia|cambiar|cambien|cambiala|actualiza\w*|quita\w*|borra\w*|elimina\w*|subio|subieron|bajo|bajaron|sube|baja|ya no)\b/.test(n)) return [];
// paises (los de 2 palabras primero)
const PAISES = [
  ['costa rica', ['costa rica']], ['republica dominicana', ['republica dominicana', 'dominicana']],
  ['ecuador', ['ecuador']], ['peru', ['peru']], ['colombia', ['colombia']], ['venezuela', ['venezuela', 'vzla']],
  ['argentina', ['argentina']], ['uruguay', ['uruguay']], ['chile', ['chile']], ['paraguay', ['paraguay']], ['brasil', ['brasil', 'brazil']],
  ['bolivia', ['bolivia']], ['panama', ['panama']], ['nicaragua', ['nicaragua']], ['honduras', ['honduras']], ['guatemala', ['guatemala']],
  ['cuba', ['cuba']], ['mexico', ['mexico']], ['zelle', ['zelle']], ['europa', ['europa', 'euro', 'euros']], ['usdt', ['usdt']], ['billetera', ['billetera']]
];
let resto = ' ' + n + ' ';
const paises = [];
for (const [canon, alias] of PAISES){
  for (const a of alias){
    while (resto.indexOf(' ' + a + ' ') !== -1){ resto = resto.replace(' ' + a + ' ', ' '); if (paises.indexOf(canon) === -1) paises.push(canon); }
  }
}
const CUENTA = ['cuenta', 'cuentas', 'cta', 'ctas'];
const TASA = ['tasa', 'tasas', 'pizarra'];
const MAYOR = ['mayor', 'mayorista', 'mayoristas', 'mayoreo'];
const DETAL = ['detal', 'detalle', 'minorista', 'minoristas'];
const RELLENO = ('hola buenas buenos buen dia dias tardes noches por favor porfa porfis porfavor plis pls please gracias bot jk '
  + 'pasame pasa pasar pasen pasalo pasala pasamela pasamelas pasarme dame dar damela manda mandame mandar mandala mandamela '
  + 'envia enviame enviar enviala enviamela regalame me nos le les te puedes podrias puede pueden necesito necesitamos necesita '
  + 'quiero queremos ocupo la las el los lo de del en para a al con hoy actual actuales vigente vigentes una un uno y o que cual '
  + 'cuales es son tienes tiene tenemos hay ahi ahora rapido urgente nueva nuevo deposito depositar depositen transferir '
  + 'transferencia recibir pagar pago cliente clienta mi su tu esa ese esta este ok oye mira').split(' ');
let hayCuenta = false, hayTasa = false, modo = '';
const sobra = [];
for (const w of resto.trim().split(' ').filter(Boolean)){
  if (CUENTA.indexOf(w) !== -1) hayCuenta = true;
  else if (TASA.indexOf(w) !== -1) hayTasa = true;
  else if (MAYOR.indexOf(w) !== -1) modo = (modo && modo !== 'mayor') ? 'ambos' : 'mayor';
  else if (DETAL.indexOf(w) !== -1) modo = (modo && modo !== 'detal') ? 'ambos' : 'detal';
  else if (RELLENO.indexOf(w) === -1) sobra.push(w);
}
if (hayCuenta === hayTasa) return [];             // ni cuenta ni tasa (o las dos a la vez): no es un pedido claro
if (sobra.length > (audio ? 4 : 1)) return [];    // es una conversacion, no un pedido
const base = { msgId: String(e.msgId || ''), jid: String(e.jid || '__GRUPO_AVISOS__'), texto, audio, quien: String(e.quien || '') };
const pregunta = t => [{ json: Object.assign({}, base, { pedido: 'preguntar', pregunta: t }) }];
if (hayCuenta){
  if (!paises.length) return sobra.length ? [] : pregunta('¿De qué país? Ej.: *cuenta Ecuador*, *cuenta Perú* o *cuenta Colombia*.');
  return [{ json: Object.assign({}, base, { pedido: 'cuenta', paises, modo: modo === 'ambos' ? '' : modo }) }];
}
if (!modo) return sobra.length ? [] : pregunta('¿Mayor o detal? Escribe *tasas mayor* o *tasas detal*.');
return [{ json: Object.assign({}, base, { pedido: 'tasas', paises, modo }) }];
'@
$entenderCode = $entenderCode.Replace('__GRUPO_AVISOS__', $GRUPO_AVISOS)

# ===================== 10. ARMAR RESPUESTA =====================
$armarCode = @'
// Arma la respuesta con los datos de la HOJA (nunca inventa). La cuenta del dia y la pizarra salen con el MISMO codigo que
// ya usan el bot del detal (cuentas) y la app (tasas): build_avisos_cuentas.ps1 lo copia aqui tal cual al construir.
const p = $('Entender Pedido').first().json || {};
const salida = t => ({ json: { texto: t, msgId: p.msgId, jid: p.jid } });
if (p.pedido === 'preguntar') return [salida((p.audio ? '🎤 Entendí: "' + String(p.texto || '').slice(0, 200) + '"\n' : '') + p.pregunta)];

// ---------- lo que necesitan las piezas copiadas ----------
let memoria = {};
try { if (typeof $getWorkflowStaticData === 'function') memoria = $getWorkflowStaticData('global') || {}; } catch(e){ memoria = {}; }
const HORAS_RESPALDO_CUENTAS = 24;     // igual que el bot del detal: si Google no contesta, la ultima copia buena
const HORAS_RESPALDO_TASAS = 3;
const respaldo = { tasas: false, cuentas: false };
const copiaVigente = (texto, ts, horas) => !!texto && typeof ts === 'number' && (Date.now() - ts) <= horas * 3600000;
const normP = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
let CSV_DE_LA_HOJA = '';
const almacenHoja = (() => { const m = {}; return { getItem: k => (Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; })();
const fetchHoja = async () => ({ ok: true, text: async () => CSV_DE_LA_HOJA });

// ---------- del bot del detal (build_ia_atencion.ps1) ----------
__PARSE_CSV__
// ---------- de la app (src/constants.js), tal cual ----------
__APP_HOJA__
// ---------- el motor (src/motor.js), tal cual ----------
__MOTOR_JK__
// ---------- de la app (src/GeneradorEstados.jsx), tal cual ----------
__FORMATEAR_TASA__
function pizarra(todosPaises, modoCalculo){
__PIZARRA__
  return generarTextoPizarra();
}

const salidas = [];
if (p.pedido === 'cuenta'){
  function cuentasDelDia(modo){
__BLOQUE_CUENTAS__
    return { cuentas, avisosCuentas, hojaOk: cuentasBuenas(cuentasCsv) };   // una pagina de error de Google no es la hoja
  }
  const det = cuentasDelDia('detal'), may = cuentasDelDia('mayor');
  if (!det.hojaOk) return [salida('⚠️ No pude leer la hoja de cuentas ahorita (Google no contestó). Prueba en un minuto.')];
  for (const pais of (p.paises || [])){
    const cD = det.cuentas.find(c => normP(c.Pais) === pais);
    const cM = may.cuentas.find(c => normP(c.Pais) === pais);
    const finde = pais === 'ecuador' && may.avisosCuentas.some(a => /^Ecuador fin de semana/.test(a));
    const nombre = (cD || cM) ? String((cD || cM).Pais).trim() : pais.charAt(0).toUpperCase() + pais.slice(1);
    const faltaM = finde ? '⚠️ Ecuador MAYOR: hoy (fin de semana) solo van cuentas de Guayaquil o Pichincha, y no hay ninguna disponible en la hoja.'
                         : '⚠️ No hay cuenta de ' + nombre + ' MAYOR disponible hoy en la hoja.';
    const faltaD = '⚠️ No hay cuenta de ' + nombre + ' DETAL disponible hoy en la hoja.';
    if (p.modo === 'mayor'){ salidas.push(salida(cM ? cM.Datos : faltaM)); continue; }
    if (p.modo === 'detal'){ salidas.push(salida(cD ? cD.Datos : faltaD)); continue; }
    if (cD && cM && cD.Datos === cM.Datos){ salidas.push(salida(cD.Datos)); continue; }      // la misma para los dos
    if (!cD && !cM){ salidas.push(salida(finde ? faltaM : '⚠️ No hay cuenta de ' + nombre + ' disponible hoy en la hoja.')); continue; }
    salidas.push(salida(cD ? '🏷️ *DETAL*\n\n' + cD.Datos : faltaD));
    salidas.push(salida(cM ? '🏷️ *MAYOR*\n\n' + cM.Datos : faltaM));
  }
  if (respaldo.cuentas) salidas.push(salida('ℹ️ Google no contestó: es la última copia buena de la hoja de cuentas (de las últimas 24 h).'));
}

if (p.pedido === 'tasas'){
  let csvT = '';
  try { csvT = String((($('Consultar Tasas').first() || {}).json || {}).data || ''); } catch(e){ csvT = ''; }
  const numT = s => { const v = parseFloat(String(s == null ? '' : s).replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? 0 : v; };
  const tasasBuenas = t => { try { return parseCSV(String(t || '')).slice(1).some(r => (r[0] || '').trim() && (numT(r[1]) > 0 || numT(r[3]) > 0)); } catch(e){ return false; } };
  if (tasasBuenas(csvT)){
    if (memoria.csvTasas !== csvT) memoria.csvTasas = csvT;
    if (!memoria.csvTasasTs || Date.now() - memoria.csvTasasTs > 60000) memoria.csvTasasTs = Date.now();
  } else if (copiaVigente(memoria.csvTasas, memoria.csvTasasTs, HORAS_RESPALDO_TASAS) && tasasBuenas(memoria.csvTasas)){
    csvT = String(memoria.csvTasas); respaldo.tasas = true;
  } else return [salida('⚠️ No pude leer la hoja de tasas ahorita (Google no contestó). Prueba en un minuto.')];
  CSV_DE_LA_HOJA = csvT;
  const ok = await sincronizarGoogleSheets();
  // si la app no pudo leerla, cargarPaises() daria las tasas de ejemplo de la app: eso NUNCA se manda
  if (!ok) return [salida('⚠️ No pude leer la hoja de tasas ahorita. Prueba en un minuto.')];
  const todosPaises = cargarPaises().filter(x => x.tasaProveedor > 0 || x.tasaProveedorEnvio > 0 || x.id === 9);   // igual que la app
  const modos = p.modo === 'ambos' ? ['mayor', 'detal'] : [p.modo];
  for (const m of modos){
    let t = pizarra(todosPaises, m);
    if (p.paises && p.paises.length){
      const lineas = t.split('\n');
      const suyas = lineas.filter(l => l.indexOf(' ➔ ') !== -1 && p.paises.some(k => normP(l).indexOf('*' + k + ' (') !== -1));
      if (!suyas.length){ salidas.push(salida('⚠️ No encontré ' + p.paises.join(', ') + ' en la pizarra de tasas ' + m.toUpperCase() + '.')); continue; }
      t = lineas.filter(l => l.indexOf(' ➔ ') === -1 || suyas.indexOf(l) !== -1).join('\n');
    }
    salidas.push(salida((modos.length > 1 ? '🏷️ *' + m.toUpperCase() + '*\n\n' : '') + t));
  }
  if (respaldo.tasas) salidas.push(salida('ℹ️ Google no contestó: son las tasas de la última copia buena de la hoja (de las últimas 3 h).'));
}
return salidas;
'@
$armarCode = $armarCode.Replace('__PARSE_CSV__', $parseCsvJs).Replace('__APP_HOJA__', $appHojaJs).Replace('__MOTOR_JK__', $motorJs)
$armarCode = $armarCode.Replace('__FORMATEAR_TASA__', $formatearTasaJs).Replace('__PIZARRA__', $pizarraJs).Replace('__BLOQUE_CUENTAS__', $bloqueCuentasJs)
if($armarCode -match '__(PARSE_CSV|APP_HOJA|MOTOR_JK|FORMATEAR_TASA|PIZARRA|BLOQUE_CUENTAS)__'){ throw 'Quedo un marcador sin reemplazar en Armar Respuesta.' }

# ===================== NOTA =====================
$nota = @'
## Avisos: pasar cuentas y tasas

**Para qué sirve:** en el grupo de avisos ("Notificaciones Clientes") cualquiera del grupo le pide al bot, SIN citar nada, por texto o por audio:
- **cuenta Ecuador** (o Perú, Colombia, Venezuela...): la cuenta del día. Si la de detal y la de mayor son distintas, manda las dos. Con **cuenta Ecuador mayor** / **detal** manda solo esa.
- **tasas mayor** / **tasas detal**: la Pizarra Global de la app. **tasa Colombia mayor**: solo ese país.

**No inventa:** usa la misma hoja de Google y el mismo código que el bot del detal (cuentas: rotación diaria, fin de semana de Ecuador) y que la app (tasas). Si Google no contesta, usa la última copia buena o avisa.

**Si no es un pedido claro, se calla.** Citando un aviso es otra cosa (eso va a "Mayor: aprender de avisos").

**Lo llama:** el bot principal (nodo "Avisos Cuentas y Tasas").

**Necesita:** credenciales OpenAI "cambios jk para n8n" (audios) y Evolution apikey Kelvin 0380.

**Se arma con** build_avisos_cuentas.ps1 (no editar a mano: el próximo despliegue lo pisa).
'@

$P = 'b7c6d5e4-'
$y = 300
$yAudio = 520
$enviar = { param($id, $nombre, $x, $yy, $cuerpo)
  [ordered]@{
    parameters = [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
                             authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                             headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                             jsonBody = $cuerpo
                             # de a uno y en orden (DETAL antes que MAYOR, el aviso de la copia al final)
                             options = @{ timeout = 60000; batching = @{ batch = @{ batchSize = 1; batchInterval = 700 } } } }
    id = ($P + $id); name = $nombre; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @($x, $yy)
    onError = 'continueRegularOutput'; retryOnFail = $false; alwaysOutputData = $true
    credentials = $evoHttpCred
  }
}
$nodes = @(
  [ordered]@{ parameters = @{ content = $nota; height = 440; width = 620; color = 4 }; id = ($P + '0000-4a00-8a00-ctanota00001'); name = 'Nota'; type = 'n8n-nodes-base.stickyNote'; typeVersion = 1; position = @(-40, -200) },
  [ordered]@{ parameters = @{ inputSource = 'passthrough' }; id = ($P + '0001-4a00-8a00-ctatrigger01'); name = 'Cuando lo Llama el Bot'; type = 'n8n-nodes-base.executeWorkflowTrigger'; typeVersion = 1.1; position = @(0, $y) },
  [ordered]@{
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ $json.audio === true }}'; value2 = '={{true}}' } ) } }
    id = ($P + '0002-4a00-8a00-ctaesaudio01'); name = '¿Es Audio?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(240, $y)
  },
  [ordered]@{
    parameters = [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/chat/getBase64FromMediaMessage/BOT%20JK%20Kelvin'
                             authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                             headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                             jsonBody = "={{ JSON.stringify({ message: { key: { id: `$('Cuando lo Llama el Bot').first().json.msgId } }, convertToMp4: false }) }}"
                             options = @{ timeout = 30000 } }
    id = ($P + '0003-4a00-8a00-ctadescaud01'); name = 'Descargar Audio'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(480, $yAudio)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; alwaysOutputData = $true
    credentials = $evoHttpCred
  },
  [ordered]@{ parameters = @{ jsCode = $audioABinarioCode }; id = ($P + '0004-4a00-8a00-ctabinario01'); name = 'Audio a Binario'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(720, $yAudio) },
  [ordered]@{
    parameters = @{ resource = 'audio'; operation = 'transcribe'; binaryPropertyName = 'data'; options = @{ language = 'es' } }
    id = ($P + '0005-4a00-8a00-ctatranscr01'); name = 'Transcribir Audio'; type = '@n8n/n8n-nodes-langchain.openAi'; typeVersion = 1.8; position = @(960, $yAudio)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; alwaysOutputData = $true
    credentials = $openAiCred
  },
  [ordered]@{ parameters = @{ jsCode = $ponerTextoAudioCode }; id = ($P + '0006-4a00-8a00-ctapontext01'); name = 'Poner Texto del Audio'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1200, $yAudio) },
  [ordered]@{ parameters = @{ jsCode = $entenderCode }; id = ($P + '0007-4a00-8a00-ctaentiend01'); name = 'Entender Pedido'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1440, $y) },
  [ordered]@{
    parameters = @{ url = ('={{ "' + $HOJA + 'output=csv&nocache=" + $now.toMillis() }}'); options = @{ timeout = 10000 } }
    id = ($P + '0008-4a00-8a00-ctatasas001'); name = 'Consultar Tasas'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(1680, $y)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; alwaysOutputData = $true; executeOnce = $true
  },
  [ordered]@{
    parameters = @{ url = ($HOJA + 'gid=908170655&single=true&output=csv'); options = @{ timeout = 10000 } }
    id = ($P + '0009-4a00-8a00-ctacuentas01'); name = 'Consultar Cuentas'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(1920, $y)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 1000; alwaysOutputData = $true; executeOnce = $true
  },
  [ordered]@{ parameters = @{ jsCode = $armarCode }; id = ($P + '0010-4a00-8a00-ctaarmar0001'); name = 'Armar Respuesta'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(2160, $y) },
  (& $enviar '0011-4a00-8a00-ctarespond01' 'Responder en Avisos' 2400 $y '={{ JSON.stringify({ number: $json.jid, text: $json.texto, quoted: { key: { id: $json.msgId } } }) }}'),
  [ordered]@{
    # Si la cita fallo (el mensaje a veces no esta en Evolution), se manda igual sin citar.
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ !!$json.error }}'; value2 = '={{true}}' } ) } }
    id = ($P + '0012-4a00-8a00-ctafallocit1'); name = 'Fallo la Cita?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(2640, $y)
  },
  (& $enviar '0013-4a00-8a00-ctasincita01' 'Responder sin Cita' 2880 ($y - 180) "={{ JSON.stringify({ number: `$('Armar Respuesta').item.json.jid, text: `$('Armar Respuesta').item.json.texto }) }}")
)

function C($destino){ return @{ main = @( ,@( @{ node = $destino; type = 'main'; index = 0 } ) ) } }
function C2($si, $no){ return @{ main = @( @( @{ node = $si; type = 'main'; index = 0 } ), @( @{ node = $no; type = 'main'; index = 0 } ) ) } }
function C2Solo($si){ return @{ main = @( @( @{ node = $si; type = 'main'; index = 0 } ), @() ) } }
$connections = [ordered]@{
  'Cuando lo Llama el Bot' = (C '¿Es Audio?')
  '¿Es Audio?'             = (C2 'Descargar Audio' 'Entender Pedido')
  'Descargar Audio'        = (C 'Audio a Binario')
  'Audio a Binario'        = (C 'Transcribir Audio')
  'Transcribir Audio'      = (C 'Poner Texto del Audio')
  'Poner Texto del Audio'  = (C 'Entender Pedido')
  'Entender Pedido'        = (C 'Consultar Tasas')
  'Consultar Tasas'        = (C 'Consultar Cuentas')
  'Consultar Cuentas'      = (C 'Armar Respuesta')
  'Armar Respuesta'        = (C 'Responder en Avisos')
  'Responder en Avisos'    = (C 'Fallo la Cita?')
  'Fallo la Cita?'         = (C2Solo 'Responder sin Cita')
}

$wf = [ordered]@{
  name = 'Avisos: pasar cuentas y tasas'
  nodes = $nodes
  connections = $connections
  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Guayaquil' }
}
$salida = Join-Path $PSScriptRoot 'workflow_avisos_cuentas.json'
$json = $wf | ConvertTo-Json -Depth 40
[System.IO.File]::WriteAllText($salida, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count)
