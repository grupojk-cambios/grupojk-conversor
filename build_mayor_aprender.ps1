# ============================================================================
#  WORKFLOW "Mayor: aprender de avisos"  (Cambios JK)
# ============================================================================
#  Pedido de Kelvin (16/12): que el bot APRENDA de lo que el le responde a los avisos del mayor.
#
#  Como se usa: en "Notificaciones Clientes" Kelvin CITA un aviso del bot del mayor y escribe lo que el
#  bot debe saber. Ejemplos: "este cliente paga con RST", "eso era un pago", "esto no es pedido".
#  Desde el 16/12 (Kelvin: "agregalo todo") tambien lo que responda a CUALQUIER mensaje del bot en avisos (detal, registro de
#  nuevos, vigilante...): se guarda para la revision. Solo cuentan los mensajes de Kelvin (no los de las operadoras). Si lo citado es un aviso del
#  mayor: eso lo decide el bot principal (build_v12.ps1, accionPausa 'aprender') con la llave de Redis
#  avisoMayor:<id del aviso>, que anota "Mayor: escuchar y registrar" (Armar Mapa) al mandar cada aviso.
#
#  Tambien por AUDIO (17/12, Kelvin: "agregale para que escuche audios"): si Kelvin cita el aviso con una nota de voz,
#  se baja de Evolution, se transcribe con Whisper (igual que en el mayor) y sigue como si lo hubiera escrito. La respuesta
#  empieza con "🎤 Entendí: ..." para que Kelvin vea que se transcribio bien. Si no se pudo, se le pide que lo escriba.
#
#    1. Cuando lo Llama el Bot -> ¿Es Audio? -> si: Descargar Audio -> Audio a Binario -> Transcribir Audio -> Poner Texto del Audio
#    -> 2. Preparar Pregunta -> 3. Clasificar con IA (gpt-4o-mini)
#      -> 4. Decidir Aprendizaje -> 5. Fila para Supabase -> 6. Guardar Aprendizaje (aprendizajes_mayor)
#      -> 7. Es Forma de Pago? -> si: 8. Guardar Forma de Pago (grupos_mayor.forma_pago)
#      -> 9. Armar Respuesta -> 10. Responder en Avisos (citando a Kelvin) -> 11. Fallo la Cita? -> 12. Responder sin Cita
#                            -> y Reaccionar: ✅ (lo entendio y lo guardo) / ❌ (no lo entendio o no se guardo), como el vigilante.
#      "ok"/"gracias" (¿Es Solo Ok?): solo la reaccion ✅, sin guardar ni contestar.
#
#  Que hace con cada cosa:
#    - forma_pago (como paga SIEMPRE un cliente: RST o CUENTA): se aplica YA en grupos_mayor.forma_pago.
#    - correccion / arreglo / nota: se guarda como 'pendiente' para la revision diaria, que lo convierte en
#      arreglos con pruebas y le pide el OK a Kelvin antes de subirlos.
#    - nada ("ok", "gracias"): no se guarda ni se contesta.
#
#  Necesita la tabla sql/mayor_aprendizajes.sql (Kelvin la corre una vez en Supabase "Cambios JK app").
#  Genera workflow_mayor_aprender.json. Se sube con scripts\desplegar_mayor_aprender.ps1.
#  Se crea INACTIVO; Kelvin lo publica a mano en n8n (sin eso el bot principal no se puede desplegar).
# ============================================================================
$ErrorActionPreference = 'Stop'

$GRUPO_AVISOS = '120363413942097019@g.us'        # grupo "Notificaciones Clientes"
$supaCred    = @{ supabaseApi = @{ id = 'JCvvp9JkZ15OpA9E'; name = 'Supabase Cambios JK' } }
$openAiCred  = @{ openAiApi = @{ id = '44lRGIyEnSk1lMc5'; name = 'cambios jk para n8n' } }
$evoHttpCred = @{ httpHeaderAuth = @{ id = '70cMtifwmTdIqY1l'; name = 'Evolution apikey Kelvin 0380' } }

# ===================== 2. PREPARAR PREGUNTA =====================
$prepararCode = @'
// Kelvin cito un aviso del mayor y escribio algo. Aqui se arma la pregunta para la IA: ¿que tipo de cosa le esta ensenando?
const e = $input.first().json || {};
let aviso = {};
try { aviso = typeof e.aviso === 'string' ? JSON.parse(e.aviso) : (e.aviso || {}); } catch(err){ aviso = {}; }
// Por AUDIO: "Poner Texto del Audio" deja la transcripcion en texto; si no se pudo bajar o transcribir, audioFallido.
const audio = e.audio === true;
const audioFallido = audio && (e.audioFallido === true || !String(e.texto || '').trim());
const instruccion = audioFallido ? '🎤 (audio que no se pudo entender)' : String(e.texto || '').trim().slice(0, 1000);
if (!instruccion) return [];
// la forma de pago solo se le aplica a un grupo de CLIENTE (un proveedor no lleva saldo ni forma de pago, Kelvin 10/12)
const esCliente = aviso.grupo_tipo === 'cliente' && aviso.proveedor !== true;
const sistema = [
  'Eres el asistente de Cambios JK, una casa de cambio que trabaja por WhatsApp con clientes mayoristas.',
  'El bot (el del detal, el del mayor, el registro de clientes nuevos o el vigilante de abonos) le manda avisos a Kelvin (el dueno) en un grupo de WhatsApp. Kelvin respondio a uno de esos avisos para ensenarle algo al bot o pedir que se arregle algo.',
  'Clasifica lo que dijo Kelvin y responde SOLO un JSON con estas claves:',
  '- "tipo": uno de estos:',
  '  "forma_pago": Kelvin dice como paga SIEMPRE ese cliente sus pedidos: con RST (retiro sin tarjeta) o por CUENTA (transferencia, deposito o Zelle). Ej.: "este paga con rst", "ella siempre es por cuenta", "paga por zelle" (= cuenta). Cualquier otra forma (efectivo, Binance...) va como "nota".',
  '  "correccion": el bot entendio mal ESTE caso. Ej.: "eso era un pago", "eso no es un pedido", "el monto era 300", "ese ya estaba cobrado".',
  '  "arreglo": pide cambiar como trabaja el bot de aqui en adelante (una regla nueva, algo que hay que arreglar en el bot).',
  '  "nota": un dato del cliente o del grupo para recordar, que no es nada de lo anterior.',
  '  "nada": solo confirma, agradece o comenta sin ensenar nada ("ok", "listo", "gracias", "ya lo pase").',
  '- "forma_pago": "rst" o "cuenta" SOLO si tipo es "forma_pago"; si no, null.',
  '- "resumen": una frase corta en espanol (maximo 25 palabras) de lo que el bot debe aprender o arreglar, con el nombre del cliente si se sabe. Si tipo es "nada", "".',
  'No inventes nada que Kelvin no haya dicho.'
].join('\n');
const usuario = 'AVISO DEL BOT (origen: ' + (aviso.etapa || 'desconocido') + ', grupo: ' + (aviso.grupo_nombre || 'desconocido') + ', tipo de grupo: ' + (aviso.grupo_tipo || 'desconocido') + '):\n'
  + String(aviso.texto || '').slice(0, 500) + '\n\nLO QUE RESPONDIO KELVIN'
  + (audio ? ' (lo dijo por AUDIO: es una transcripcion automatica y puede traer palabras mal escritas)' : '') + ':\n' + instruccion;
return [{ json: { instruccion, aviso, esCliente, audio, audioFallido, msgId: String(e.msgId || ''), stanzaId: String(e.stanzaId || ''), jid: String(e.jid || '__GRUPO_AVISOS__'),
  cuerpo: { model: 'gpt-4o-mini', temperature: 0, max_tokens: 300, response_format: { type: 'json_object' },
            messages: [ { role: 'system', content: sistema }, { role: 'user', content: usuario } ] } } }];
'@
$prepararCode = $prepararCode.Replace('__GRUPO_AVISOS__', $GRUPO_AVISOS)

# ===================== 4. DECIDIR APRENDIZAJE =====================
$decidirCode = @'
// Lo que dijo la IA -> que se guarda, que se aplica y que se le contesta a Kelvin.
const p = $('Preparar Pregunta').first().json;
const r = $input.first().json || {};
let ia = null;
try { ia = JSON.parse(r.choices[0].message.content); } catch(e){ ia = null; }
const TIPOS = ['forma_pago', 'correccion', 'arreglo', 'nota', 'nada'];
let tipo = (ia && TIPOS.includes(ia.tipo)) ? ia.tipo : 'sin_clasificar';
let forma = (ia && ['rst', 'cuenta'].includes(String(ia.forma_pago || '').toLowerCase())) ? String(ia.forma_pago).toLowerCase() : null;
const resumen = ia ? String(ia.resumen || '').trim().slice(0, 300) : '';
if (p.audioFallido){ tipo = 'sin_clasificar'; forma = null; }   // audio que no se pudo bajar o transcribir
// "ok", "gracias": no se guarda ni se contesta; solo se le pone ✅ a su mensaje (para que sepa que se oyo)
if (tipo === 'nada') return [{ json: { tipo: 'nada', reaccion: '✅', msgId: p.msgId, jid: p.jid } }];
// La forma de pago solo se aplica sola si es un grupo de CLIENTE y dijo RST o CUENTA claro; si no, queda como nota.
if (tipo === 'forma_pago' && (!forma || !p.esCliente || !p.aviso.grupo_jid)) tipo = 'nota';
if (tipo !== 'forma_pago') forma = null;
const nombre = p.aviso.grupo_nombre || 'ese cliente';
const fila = {
  autor: 'kelvin', tipo, instruccion: (p.audio && !p.audioFallido ? '🎤 ' : '') + p.instruccion, resumen: resumen || null, forma_pago: forma,
  grupo_jid: p.aviso.grupo_jid || null, grupo_nombre: p.aviso.grupo_nombre || null, grupo_tipo: p.aviso.grupo_tipo || null,
  fila_id: p.aviso.fila_id || null, aviso_etapa: p.aviso.etapa || null, aviso_texto: p.aviso.texto || null,
  aviso_id: p.stanzaId || null, mensaje_id: p.msgId || null, estado: (tipo === 'forma_pago') ? 'aplicado' : 'pendiente'
};
let respuesta;
if (p.audioFallido) respuesta = '🎤 No pude entender tu audio. Escríbemelo, porfa.';
else if (tipo === 'forma_pago') respuesta = '📝 Aprendido: ' + nombre + ' paga con ' + (forma === 'rst' ? 'RST' : 'CUENTA') + '. Lo uso cuando el pedido no diga cómo paga.';
else if (tipo === 'sin_clasificar') respuesta = '📝 Anotado para la revisión (no lo entendí bien): "' + p.instruccion.slice(0, 150) + '"';
else respuesta = '📝 Anotado para la revisión' + (tipo === 'arreglo' ? ' (arreglo)' : tipo === 'correccion' ? ' (corrección)' : '') + ': ' + (resumen || p.instruccion.slice(0, 150));
// por audio: primero lo que se entendio, para que Kelvin vea si la transcripcion salio bien
if (p.audio && !p.audioFallido) respuesta = '🎤 Entendí: "' + (p.instruccion.length > 200 ? p.instruccion.slice(0, 200) + '…' : p.instruccion) + '"\n' + respuesta;
return [{ json: { fila, tipo, forma, grupo_jid: p.aviso.grupo_jid || '', nombre, respuesta, jid: p.jid, msgId: p.msgId, audioFallido: !!p.audioFallido } }];
'@

# ===================== AUDIO: A BINARIO Y TEXTO =====================
$audioABinarioCode = @'
// Convierte el base64 del audio (de Evolution) en un archivo para Whisper (igual que en "Mayor: escuchar y registrar").
const b64 = $json.base64;
if (!b64) return [{ json: { sinAudio: true } }];
return [{ json: { mimetype: $json.mimetype || '' }, binary: { data: { data: b64, mimeType: 'audio/ogg', fileName: 'audio.ogg' } } }];
'@

$ponerTextoAudioCode = @'
// Lo que Kelvin dijo en el audio, como si lo hubiera escrito. Si no se pudo bajar o transcribir: audioFallido
// (se guarda igual y se le pide que lo escriba).
const base = $('Cuando lo Llama el Bot').first().json || {};
let t = '';
try { t = String($json.text || '').trim(); } catch(e){}
return [{ json: Object.assign({}, base, { texto: t.slice(0, 1000), audio: true, audioFallido: !t }) }];
'@

# ===================== 5. FILA PARA SUPABASE =====================
$filaCode = @'
// Solo las columnas de aprendizajes_mayor (sql/mayor_aprendizajes.sql), para "Guardar Aprendizaje".
return [{ json: $input.first().json.fila }];
'@

# ===================== 9. ARMAR RESPUESTA =====================
$respuestaCode = @'
// Lo que se le contesta a Kelvin en el grupo de avisos (citando su mensaje). Si algo no se pudo guardar, se le dice.
// Y la reaccion a su mensaje, como hacia el vigilante (Kelvin 16/12): ✅ lo entendi y lo guarde / ❌ no lo entendi o no se guardo.
const d = $('Decidir Aprendizaje').first().json;
let guardado = false;
try { const g = $('Guardar Aprendizaje').first().json || {}; guardado = !g.error && !!g.id; } catch(e){ guardado = false; }
let texto = d.respuesta;
let formaOk = true;
if (d.forma){
  formaOk = false;
  try { const f = $('Guardar Forma de Pago').first().json || {}; formaOk = !f.error && f.forma_pago === d.forma; } catch(e){ formaOk = false; }
  if (!formaOk) texto = '⚠️ No pude guardar que ' + d.nombre + ' paga con ' + (d.forma === 'rst' ? 'RST' : 'CUENTA') + '. Dímelo otra vez más tarde.';
}
if (!guardado) texto += '\n⚠️ No lo pude anotar en Supabase (¿ya se corrió sql/mayor_aprendizajes.sql?).';
const entendido = guardado && formaOk && d.tipo !== 'sin_clasificar' && !d.audioFallido;
return [{ json: { texto, reaccion: entendido ? '✅' : '❌', msgId: d.msgId, jid: d.jid } }];
'@

$nota = @'
## Mayor: aprender de avisos

**Que hace:** cuando Kelvin CITA un aviso del bot del mayor en "Notificaciones Clientes" y escribe lo que el bot debe saber, este workflow lo entiende con IA, lo guarda y le contesta.

**Ejemplos:** "este cliente paga con RST" (se aplica ya), "eso era un pago", "esto no es pedido" (quedan para la revision diaria).

**Por audio:** si Kelvin cita el aviso con una nota de voz, se transcribe con Whisper y la respuesta empieza con "🎤 Entendí: ...".

**Reacción:** a su mensaje le pone ✅ si lo entendió y lo guardó, ❌ si no. A un "ok" solo le pone ✅.

**Lo llama:** el bot principal (nodo "Mayor Aprender"). Pasan los mensajes de Kelvin (no de las operadoras) que citan un mensaje del bot en avisos: del mayor, del vigilante, del detal, del registro de nuevos... Menos "forzar" (entrega del comprobante) y el "si"/"no" del registro.

**Necesita:**
- Tabla `aprendizajes_mayor` (sql/mayor_aprendizajes.sql) en Supabase "Cambios JK app".
- Credenciales: Supabase Cambios JK, OpenAI "cambios jk para n8n", Evolution apikey Kelvin 0380.

**Se arma con** build_mayor_aprender.ps1 (no editar a mano: el proximo despliegue lo pisa).
'@

$P = 'a9b8c7d6-'
$y = 300
$yAudio = 520          # la rama del audio va en su propia fila, debajo
$dx = 1200             # lo que sigue al audio se corre a la derecha
$dx2 = 240             # y lo que sigue a "¿Es Solo Ok?"
$nodes = @(
  [ordered]@{ parameters = @{ content = $nota; height = 420; width = 560; color = 4 }; id = ($P + '0000-4a00-8a00-aprnota00001'); name = 'Nota'; type = 'n8n-nodes-base.stickyNote'; typeVersion = 1; position = @(-40, -200) },
  [ordered]@{ parameters = @{ inputSource = 'passthrough' }; id = ($P + '0001-4a00-8a00-aprtrigger01'); name = 'Cuando lo Llama el Bot'; type = 'n8n-nodes-base.executeWorkflowTrigger'; typeVersion = 1.1; position = @(0, $y) },
  [ordered]@{
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ $json.audio === true }}'; value2 = '={{true}}' } ) } }
    id = ($P + '0013-4a00-8a00-apresaudio01'); name = '¿Es Audio?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(240, $y)
  },
  [ordered]@{
    parameters = [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/chat/getBase64FromMediaMessage/BOT%20JK%20Kelvin'
                             authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                             headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                             jsonBody = "={{ JSON.stringify({ message: { key: { id: `$('Cuando lo Llama el Bot').first().json.msgId } }, convertToMp4: false }) }}"
                             options = @{ timeout = 30000 } }
    id = ($P + '0014-4a00-8a00-aprdescaud01'); name = 'Descargar Audio'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(480, $yAudio)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; alwaysOutputData = $true
    credentials = $evoHttpCred
  },
  [ordered]@{ parameters = @{ jsCode = $audioABinarioCode }; id = ($P + '0015-4a00-8a00-aprbinario01'); name = 'Audio a Binario'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(720, $yAudio) },
  [ordered]@{
    parameters = @{ resource = 'audio'; operation = 'transcribe'; binaryPropertyName = 'data'; options = @{ language = 'es' } }
    id = ($P + '0016-4a00-8a00-aprtranscr01'); name = 'Transcribir Audio'; type = '@n8n/n8n-nodes-langchain.openAi'; typeVersion = 1.8; position = @(960, $yAudio)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; alwaysOutputData = $true
    credentials = $openAiCred
  },
  [ordered]@{ parameters = @{ jsCode = $ponerTextoAudioCode }; id = ($P + '0017-4a00-8a00-aprpontext01'); name = 'Poner Texto del Audio'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @(1200, $yAudio) },
  [ordered]@{ parameters = @{ jsCode = $prepararCode }; id = ($P + '0002-4a00-8a00-aprprepar001'); name = 'Preparar Pregunta'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @((240 + $dx), $y) },
  [ordered]@{
    parameters = [ordered]@{ method = 'POST'; url = 'https://api.openai.com/v1/chat/completions'; authentication = 'predefinedCredentialType'; nodeCredentialType = 'openAiApi'
                             sendBody = $true; specifyBody = 'json'; jsonBody = '={{ JSON.stringify($json.cuerpo) }}'; options = @{ timeout = 30000 } }
    id = ($P + '0003-4a00-8a00-aprclasif001'); name = 'Clasificar con IA'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @((480 + $dx), $y)
    onError = 'continueRegularOutput'; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; alwaysOutputData = $true
    credentials = $openAiCred
  },
  [ordered]@{ parameters = @{ jsCode = $decidirCode }; id = ($P + '0004-4a00-8a00-aprdecidir01'); name = 'Decidir Aprendizaje'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @((720 + $dx), $y) },
  [ordered]@{
    # "ok", "gracias": no se guarda ni se contesta, solo la reaccion ✅
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ $json.tipo === "nada" }}'; value2 = '={{true}}' } ) } }
    id = ($P + '0018-4a00-8a00-aprsolook001'); name = '¿Es Solo Ok?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @((960 + $dx), $y)
  },
  [ordered]@{ parameters = @{ jsCode = $filaCode }; id = ($P + '0005-4a00-8a00-aprfilasupa1'); name = 'Fila para Supabase'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @((960 + $dx + $dx2), $y) },
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'create'; tableId = 'aprendizajes_mayor'; dataToSend = 'autoMapInputData' }
    id = ($P + '0006-4a00-8a00-aprguardar01'); name = 'Guardar Aprendizaje'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @((1200 + $dx + $dx2), $y)
    onError = 'continueRegularOutput'; alwaysOutputData = $true
    credentials = $supaCred
  },
  [ordered]@{
    parameters = @{ conditions = @{ boolean = @( @{ value1 = "={{ !!`$('Decidir Aprendizaje').first().json.forma }}"; value2 = '={{true}}' } ) } }
    id = ($P + '0007-4a00-8a00-aprsiforma01'); name = 'Es Forma de Pago?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @((1440 + $dx + $dx2), $y)
  },
  [ordered]@{
    # Una sola fila (filtro manual por grupo_jid: el filtro de texto de esta version de n8n solo actualiza el 1er item).
    parameters = @{ resource = 'row'; operation = 'update'; tableId = 'grupos_mayor'; filterType = 'manual'; matchType = 'allFilters'
                    filters = @{ conditions = @( @{ keyName = 'grupo_jid'; condition = 'eq'; keyValue = "={{ `$('Decidir Aprendizaje').first().json.grupo_jid }}" } ) }
                    dataToSend = 'defineBelow'
                    fieldsUi = @{ fieldValues = @( @{ fieldId = 'forma_pago'; fieldValue = "={{ `$('Decidir Aprendizaje').first().json.forma }}" } ) } }
    id = ($P + '0008-4a00-8a00-aprgrdforma1'); name = 'Guardar Forma de Pago'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @((1680 + $dx + $dx2), ($y - 180))
    onError = 'continueRegularOutput'; alwaysOutputData = $true
    credentials = $supaCred
  },
  [ordered]@{ parameters = @{ jsCode = $respuestaCode }; id = ($P + '0009-4a00-8a00-aprrespues01'); name = 'Armar Respuesta'; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @((1920 + $dx + $dx2), $y) },
  [ordered]@{
    parameters = [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
                             authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                             headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                             jsonBody = "={{ JSON.stringify({ number: `$('Decidir Aprendizaje').first().json.jid, text: `$json.texto, quoted: { key: { id: `$('Decidir Aprendizaje').first().json.msgId } } }) }}"
                             options = @{ timeout = 60000 } }
    id = ($P + '0010-4a00-8a00-aprrespond01'); name = 'Responder en Avisos'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @((2160 + $dx + $dx2), $y)
    onError = 'continueRegularOutput'; retryOnFail = $false; alwaysOutputData = $true
    credentials = $evoHttpCred
  },
  [ordered]@{
    # Si la cita fallo (el mensaje de Kelvin a veces no esta en Evolution), se manda igual sin citar.
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ !!$json.error }}'; value2 = '={{true}}' } ) } }
    id = ($P + '0011-4a00-8a00-aprfallocit1'); name = 'Fallo la Cita?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @((2400 + $dx + $dx2), $y)
  },
  [ordered]@{
    parameters = [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/message/sendText/BOT%20JK%20Kelvin'
                             authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                             headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                             jsonBody = "={{ JSON.stringify({ number: `$('Decidir Aprendizaje').first().json.jid, text: `$('Armar Respuesta').first().json.texto }) }}"
                             options = @{ timeout = 60000 } }
    id = ($P + '0012-4a00-8a00-aprsincita01'); name = 'Responder sin Cita'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @((2640 + $dx + $dx2), ($y - 180))
    onError = 'continueRegularOutput'; retryOnFail = $false; alwaysOutputData = $true
    credentials = $evoHttpCred
  },
  [ordered]@{
    # ✅ / ❌ en el mensaje de Kelvin, como hacia el vigilante (16/12). Si falla, no frena la respuesta.
    parameters = [ordered]@{ method = 'POST'; url = 'http://evolution-api:8080/message/sendReaction/BOT%20JK%20Kelvin'
                             authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'; sendHeaders = $true
                             headerParameters = @{ parameters = @( @{ name = 'Content-Type'; value = 'application/json' } ) }; sendBody = $true; specifyBody = 'json'
                             jsonBody = '={{ JSON.stringify({ key: { remoteJid: $json.jid, fromMe: true, id: $json.msgId }, reaction: $json.reaccion }) }}'
                             options = @{ timeout = 30000 } }
    id = ($P + '0019-4a00-8a00-aprreaccio01'); name = 'Reaccionar'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @((2160 + $dx + $dx2), $yAudio)
    onError = 'continueRegularOutput'; retryOnFail = $false; alwaysOutputData = $true
    credentials = $evoHttpCred
  }
)

function C($destino){ return @{ main = @( ,@( @{ node = $destino; type = 'main'; index = 0 } ) ) } }
function C2($si, $no){ return @{ main = @( @( @{ node = $si; type = 'main'; index = 0 } ), @( @{ node = $no; type = 'main'; index = 0 } ) ) } }
function C2Solo($si){ return @{ main = @( @( @{ node = $si; type = 'main'; index = 0 } ), @() ) } }
$connections = [ordered]@{
  'Cuando lo Llama el Bot' = (C '¿Es Audio?')
  '¿Es Audio?'             = (C2 'Descargar Audio' 'Preparar Pregunta')
  'Descargar Audio'        = (C 'Audio a Binario')
  'Audio a Binario'        = (C 'Transcribir Audio')
  'Transcribir Audio'      = (C 'Poner Texto del Audio')
  'Poner Texto del Audio'  = (C 'Preparar Pregunta')
  'Preparar Pregunta'      = (C 'Clasificar con IA')
  'Clasificar con IA'      = (C 'Decidir Aprendizaje')
  'Decidir Aprendizaje'    = (C '¿Es Solo Ok?')
  '¿Es Solo Ok?'           = (C2 'Reaccionar' 'Fila para Supabase')
  'Fila para Supabase'     = (C 'Guardar Aprendizaje')
  'Guardar Aprendizaje'    = (C 'Es Forma de Pago?')
  'Es Forma de Pago?'      = (C2 'Guardar Forma de Pago' 'Armar Respuesta')
  'Guardar Forma de Pago'  = (C 'Armar Respuesta')
  'Armar Respuesta'        = @{ main = @( ,@( @{ node = 'Responder en Avisos'; type = 'main'; index = 0 }, @{ node = 'Reaccionar'; type = 'main'; index = 0 } ) ) }
  'Responder en Avisos'    = (C 'Fallo la Cita?')
  'Fallo la Cita?'         = (C2Solo 'Responder sin Cita')
}

$wf = [ordered]@{
  name = 'Mayor: aprender de avisos'
  nodes = $nodes
  connections = $connections
  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Guayaquil' }
}
$salida = Join-Path $PSScriptRoot 'workflow_mayor_aprender.json'
$json = $wf | ConvertTo-Json -Depth 40
[System.IO.File]::WriteAllText($salida, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count)
