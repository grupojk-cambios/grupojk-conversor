# ============================================================================
#  WORKFLOW "Bot JK - Registro de Clientes Nuevos"  (Cambios JK)
# ============================================================================
#  Pedido de Kelvin (15/12): que el bot revise los requisitos del cliente NUEVO y,
#  cuando Kelvin lo apruebe, lo agregue a clientes_bot_detal y lo empiece a atender.
#
#  Como trabaja hoy un cliente nuevo (visto el 14 y 15/12):
#    1. Escribe por primera vez y WhatsApp Business le manda SOLO la plantilla:
#       "Gracias por comunicarte con Cambios JK... Foto de su Cedula / Numero telefonico
#        de la persona que te recomendo... Sin estos Datos NO sera atendido".
#    2. Manda las fotos y el numero. Kelvin lo revisa y le escribe "¿En qué puedo ayudarle hoy?".
#
#  Lo que hace este workflow (lo llama el bot principal; NO contesta charla):
#    modo 'mensaje' (cada mensaje de un numero que NO esta en clientes_bot_detal):
#      - Solo actua si ese chat NUNCA habia tenido mensajes (Evolution guarda desde el 20/08):
#        a un contacto viejo (amigos, proveedores, mayoristas) no le dice nada.
#      - La FOTO: la IA dice si es una cedula y lee el nombre (NO se guarda el numero de cedula).
#      - Un TELEFONO escrito (o un contacto compartido): busca si ese numero ya es cliente
#        (clientes_bot_detal, perfiles_detal o un grupo del mayor).
#      - Con foto + telefono: AVISO a Kelvin en "Notificaciones Clientes" para aprobar.
#      - A los $MINUTOS_RECORDAR min del primer mensaje, si falta algo (o la foto no es una
#        cedula) y Kelvin no le ha escrito: le recuerda UNA vez los requisitos.
#    modo 'aprobar' (Kelvin cita el aviso con "si" o "no"):
#      - si: lo agrega a clientes_bot_detal y le escribe "¿En qué puedo ayudarle hoy?".
#      - no: no se agrega; el bot no le escribe (lo atiende Kelvin).
#
#  ENSAYO ($REGISTRO_MODO = 'ensayo'): NO le escribe al cliente ni toca Supabase. Todo sale
#  en "Notificaciones Clientes" como vista previa ("le escribiria..."). Para pasarlo a real:
#  $REGISTRO_MODO = 'real' y volver a desplegar.
#
#  Genera workflow_registro_nuevos.json. Se sube con scripts\desplegar_registro_nuevos.ps1.
#  Se crea INACTIVO; Kelvin lo publica a mano en n8n.
# ============================================================================
$ErrorActionPreference = 'Stop'

$REGISTRO_MODO = 'ensayo'                        # 'ensayo' | 'real'
$MINUTOS_RECORDAR = 15                           # espera antes de recordarle los requisitos
$MINUTOS_CHAT_VIEJO = 15                         # un mensaje de antes de esto en el chat = no es nuevo
$GRUPO_AVISOS = '120363413942097019@g.us'        # grupo "Notificaciones Clientes"
$TTL_REGISTRO = 7 * 24 * 3600                    # cuanto recuerda un registro a medias (7 dias)
$TTL_NO_NUEVO = 30 * 24 * 3600                   # un contacto viejo no se vuelve a revisar en 30 dias

$redisCred = @{ redis = @{ id = 'SKkvpS5A65SOcmJs'; name = 'Redis memoria para Cambios JK' } }
$evoCred   = @{ evolutionApi = @{ id = 'iUIvc9Sd8diFJaGU'; name = 'Evolution PARA n8n cambios JK' } }
$evoHttpCred = @{ httpHeaderAuth = @{ id = '70cMtifwmTdIqY1l'; name = 'Evolution apikey Kelvin 0380' } }
$supaCred  = @{ supabaseApi = @{ id = 'JCvvp9JkZ15OpA9E'; name = 'Supabase Cambios JK' } }
$openAiCred = @{ openAiApi = @{ id = '44lRGIyEnSk1lMc5'; name = 'cambios jk para n8n' } }

# ===================== CODIGO COMUN =====================
$comunJs = @'
const MODO = '__MODO__';
const GRUPO_AVISOS = '__GRUPO_AVISOS__';
const MIN_RECORDAR = __MIN_RECORDAR__;
const ent = $('Cuando lo Llama el Bot').first().json || {};
function leerJson(nodo, campo){
  try {
    const raw = $(nodo).first().json[campo];
    if (!raw) return null;
    const o = (typeof raw === 'string') ? JSON.parse(raw) : raw;
    return (o && typeof o === 'object') ? o : null;
  } catch(e){ return null; }
}
const digitos = s => String(s || '').replace(/\D/g, '');
const ult9 = s => digitos(s).slice(-9);
// El telefono que se le muestra a Kelvin: el del chat si es numero; si WhatsApp lo manda oculto (LID), el alterno.
function telefonoDe(jid, alt){
  for (const x of [jid, alt]){
    const s = String(x || '');
    if (s.endsWith('@s.whatsapp.net')) return '+' + s.split('@')[0];
  }
  return 'sin teléfono visible (WhatsApp lo manda oculto)';
}
function saludoHora(){
  const h = new Date(Date.now() - 5 * 3600000).getUTCHours();
  return h < 12 ? 'Buenos días' : (h < 19 ? 'Buenas tardes' : 'Buenas noches');
}
'@
function Set-Comun($code) {
  return $code.Replace('__COMUN__', $comunJs).Replace('__MODO__', $REGISTRO_MODO).Replace('__GRUPO_AVISOS__', $GRUPO_AVISOS).Replace('__MIN_RECORDAR__', [string]$MINUTOS_RECORDAR)
}

# ===================== 1) DECIDIR PASO =====================
$decidirPasoCode = Set-Comun @'
// Que hacer con este mensaje de un numero que no esta en la lista del detal.
//   - ya se reviso y NO es nuevo (o Kelvin dijo que no, o ya se aprobo): nada.
//   - ya esta registrandose: procesar lo que mando (foto / telefono).
//   - primera vez que se ve: revisar el historial del chat en Evolution.
__COMUN__
if (!ent.jid) return [];
const estado = leerJson('Redis Leer Estado', 'estado');
if (estado && (estado.no || estado.hecho)) return [];
if (estado && estado.inicio) return [{ json: { paso: 'procesar' } }];
return [{ json: { paso: 'historia' } }];
'@

# ===================== 2) ES NUEVO? =====================
$esNuevoCode = Set-Comun @'
// Es NUEVO solo si el chat no tiene NINGUN mensaje de antes de los ultimos __MIN_VIEJO__ min (ni en el chat del
// LID ni en el del telefono). Si Evolution no contesto, se toma como NO nuevo: mejor callar que escribirle
// "pase los requisitos" a un amigo o a un proveedor.
__COMUN__
const MIN_VIEJO = __MIN_VIEJO__;
const tsMsg = Number(ent.ts) ? Number(ent.ts) * 1000 : Date.now();
const corte = tsMsg - MIN_VIEJO * 60000;
let nuevo = true, motivo = '';
// (Kelvin, 16/12) EMPRESAS y notificaciones automaticas no son clientes: "esas empresas no se atienden, y asi muchas
// empresas". Casos del 16/12: el aviso de deuda de una agencia del Estado y un banco cobrando una cuota. Se reconocen por el
// NOMBRE (banco, cooperativa, ATM, CNT...) o por el TEXTO de aviso ("le informa", "obligaciones pendientes", "pago de su ...").
const sinT = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nomE = sinT(ent.pushName), txtE = sinT(ent.texto);
const EMPRESA_NOMBRE = /\b(banco|bank|cooperativa|mutualista|financiera|seguros|aseguradora|atm|agencia|municipio|municipal|ministerio|sri|iess|cnt|claro|movistar|tuenti|netlife|cnel|interagua|notificaciones|cobranzas?|recaudacion|servicio al cliente|atencion al cliente|cia\.? ltda)\b|\bs\.a\./;
const EMPRESA_TEXTO = /le informa|le recordamos|estimado cliente|estimado\(a\)|obligaciones pendientes|cobro coactivo|valores pendientes|pago de su (auto|vehiculo|carro|prestamo|tarjeta|cuota|credito)|compromiso de pago|mensaje automatico|no responda a este|codigo de (verificacion|seguridad)|su (tarjeta|cuenta) (ha sido|fue) /;
if (EMPRESA_NOMBRE.test(nomE) || EMPRESA_TEXTO.test(txtE)){ nuevo = false; motivo = 'empresa o notificación automática'; }
// (Kelvin, 16/12, por audio: "solamente cuando son numeros nuevos, que por primera vez escriben, que no estan registrados en
// contactos"; "la misma regla que usa WhatsApp para el mensaje de bienvenida") Si Evolution ya conocia el contacto desde ANTES
// de este mensaje (los contactos del telefono los trajo al conectarse el 19-20/11, y los que guardas despues llegan solos), NO es
// nuevo. Un numero nuevo de verdad aparece en Evolution en el mismo momento en que escribe.
let contacto = null;
try { contacto = $('Buscar Contacto').all().map(i => i.json).find(c => c && c.remoteJid && c.createdAt) || null; } catch(e){ contacto = null; }
if (nuevo && contacto && Date.parse(contacto.createdAt) < corte){ nuevo = false; motivo = 'está en tus contactos'; }
for (const nodo of (nuevo ? ['Buscar Historial', 'Buscar Historial Telefono'] : [])){
  let r = null;
  try { r = $(nodo).first().json; } catch(e){ r = null; }
  const m = r && r.messages;
  if (!m || !Array.isArray(m.records)){ nuevo = false; motivo = 'no se pudo leer el historial'; break; }
  if (Number(m.total || 0) > m.records.length){ nuevo = false; motivo = 'chat con muchos mensajes'; break; }
  if (m.records.some(x => Number(x.messageTimestamp) * 1000 < corte)){ nuevo = false; motivo = 'ya tenía chat'; break; }
}
const estado = nuevo
  ? { inicio: tsMsg, pushName: String(ent.pushName || '').slice(0, 60), jid: ent.jid, alt: ent.alt || '' }
  : { no: true, motivo };
return [{ json: { nuevo, guardar: JSON.stringify(estado), ttl: nuevo ? __TTL_REGISTRO__ : __TTL_NO_NUEVO__ } }];
'@
$esNuevoCode = $esNuevoCode.Replace('__MIN_VIEJO__', [string]$MINUTOS_CHAT_VIEJO).Replace('__TTL_REGISTRO__', [string]$TTL_REGISTRO).Replace('__TTL_NO_NUEVO__', [string]$TTL_NO_NUEVO)

# ===================== 3) LEER MENSAJE =====================
$leerMensajeCode = Set-Comun @'
// Que trae el mensaje: una FOTO (puede ser la cedula) y/o TELEFONOS (el de quien lo recomendo).
// Un telefono = 9 a 15 digitos (con espacios, guiones o +). El propio numero del cliente no cuenta.
__COMUN__
const propios = [ult9(ent.jid), ult9(ent.alt)].filter(Boolean);
const numeros = [];
function agregar(n){
  const d = digitos(n);
  if (d.length < 9 || d.length > 15) return;
  if (propios.indexOf(d.slice(-9)) !== -1) return;
  if (numeros.some(x => x.slice(-9) === d.slice(-9))) return;
  numeros.push(d);
}
const texto = String(ent.texto || '');
for (const m of (texto.match(/\+?\d[\d\s().\-]{7,20}\d/g) || [])) agregar(m);
for (const v of (Array.isArray(ent.vcards) ? ent.vcards : [])){
  const s = String(v || '');
  for (const m of (s.match(/waid=(\d+)/gi) || [])) agregar(m);
  for (const m of (s.match(/TEL[^:\n]*:([+\d\s\-()]+)/gi) || [])) agregar(m.split(':').pop());
}
return [{ json: { tieneFoto: ent.tipo === 'imagen', numeros } }];
'@

# ===================== 4) GUARDAR CEDULA =====================
$guardarCedulaCode = Set-Comun @'
// Lo que la IA leyo de la foto. Si ya habia una cedula BUENA y esta foto no lo es (otra captura), se queda la buena.
__COMUN__
let raw = '';
try { const j = $('Leer Cedula').first().json; raw = j.content || j.text || ''; } catch(e){}
let nueva = { ok: false, motivo: 'no se pudo leer la foto' };
try {
  const o = JSON.parse(String(raw).replace(/```json/gi, '').replace(/```/g, '').trim());
  // Kelvin (15/12): se guarda PRIMER nombre + PRIMER apellido ("Maria Perez"), como lo anota el en la lista.
  const limpia = s => String(s || '').trim().split(/\s+/)[0] || '';
  const titulo = s => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  const pn = limpia(o.primer_nombre), pa = limpia(o.primer_apellido);
  const valido = s => s && !/^no$|visible/i.test(s);
  const nombre = (valido(pn) && valido(pa)) ? titulo(pn + ' ' + pa) : '';
  nueva = {
    ok: o.es_documento === true,
    tipo: String(o.tipo || '').slice(0, 40),
    nombre: (nombre && !/no visible/i.test(nombre)) ? nombre.slice(0, 80) : '',
    motivo: String(o.motivo || '').slice(0, 80)
  };
} catch(e){}
nueva.ts = Date.now();
const antes = leerJson('Redis Leer Cedula Antes', 'cedula');
const queda = (antes && antes.ok && !nueva.ok) ? antes : nueva;
return [{ json: { guardar: JSON.stringify(queda) } }];
'@

# ===================== 5) BUSCAR RECOMENDADOR =====================
$buscarRecomendadorCode = Set-Comun @'
// ¿El telefono que mando es de un cliente? Se compara por los ultimos 9 digitos (asi "0991234567" y
// "593991234567" son el mismo). Listas: clientes_bot_detal, perfiles_detal y los grupos del mayor.
__COMUN__
let numeros = [];
try { numeros = $('Leer Mensaje').first().json.numeros || []; } catch(e){}
if (!numeros.length) return [];
const conocidos = [];
function cargar(nodo, campos, origen){
  let items = [];
  try { items = $(nodo).all(); } catch(e){ return; }
  for (const it of items){
    const f = (it && it.json) || {};
    if (f.activo === false) continue;
    for (const c of campos){
      for (const n of String(f[c] || '').split(',')){
        const u = ult9(n);
        if (u.length === 9) conocidos.push({ u, nombre: String(f.nombre || f.nombre_completo || '').trim(), origen });
      }
    }
  }
}
cargar('Clientes Detal', ['whatsapp'], 'detal');
cargar('Perfiles Detal', ['whatsapp'], 'app');
cargar('Grupos Mayor', ['cliente_whatsapp', 'operador_extra_whatsapp'], 'mayor');
let elegido = null;
for (const n of numeros){
  const k = conocidos.find(c => c.u === n.slice(-9));
  if (k){ elegido = { numero: n, conocido: true, nombre: k.nombre, origen: k.origen }; break; }
}
if (!elegido) elegido = { numero: numeros[0], conocido: false, nombre: '', origen: '' };
elegido.ts = Date.now();
const antes = leerJson('Redis Leer Recomendador Antes', 'recomienda');
const queda = (antes && antes.conocido && !elegido.conocido) ? antes : elegido;
return [{ json: { guardar: JSON.stringify(queda) } }];
'@

# ===================== 6) REVISAR COMPLETO =====================
$revisarCompletoCode = Set-Comun @'
// Con foto + telefono ya se le avisa a Kelvin para que apruebe (aunque algo no este bien: el aviso lo dice).
// Se avisa UNA vez por cada combinacion (cedula ok/no, recomendador conocido/no): si despues manda una
// cedula buena, sale otro aviso con lo nuevo.
__COMUN__
const ced = leerJson('Redis Leer Cedula', 'cedula');
const rec = leerJson('Redis Leer Recomendador', 'recomienda');
if (!ced || !rec) return [];
let estado = leerJson('Redis Leer Estado', 'estado');
if (!estado){ try { estado = JSON.parse($('Es Nuevo?').first().json.guardar); } catch(e){ estado = {}; } }
if (estado && (estado.no || estado.hecho)) return [];
const nombre = (ced.ok && ced.nombre) ? ced.nombre : (estado.pushName || ent.pushName || 'Sin nombre');
const lineaCed = ced.ok
  ? ('✅ Se ve bien' + (ced.tipo ? ' (' + ced.tipo + ')' : ''))
  : ('⚠️ No parece una cédula' + (ced.motivo ? ' (' + ced.motivo + ')' : ''));
const lineaRec = rec.conocido
  ? ('+' + rec.numero + ' ✅ es cliente' + (rec.nombre ? ': ' + rec.nombre : '') + (rec.origen ? ' (' + rec.origen + ')' : ''))
  : ('+' + rec.numero + ' ⚠️ NO está en mis listas de clientes');
const aviso = (MODO === 'ensayo' ? '🧪 ENSAYO (registro de clientes nuevos)\n\n' : '')
  + '🆕 *CLIENTE NUEVO PARA APROBAR*\n\n'
  + 'Nombre: ' + nombre + '\n'
  + 'WhatsApp: ' + telefonoDe(ent.jid, ent.alt) + (estado.pushName ? ' (en WhatsApp: ' + estado.pushName + ')' : '') + '\n'
  + 'Cédula: ' + lineaCed + '\n'
  + 'Recomendado por: ' + lineaRec + '\n\n'
  + 'Cita este mensaje con *sí* para agregarlo y que el bot lo atienda, o con *no* para dejarlo.'
  + (MODO === 'ensayo' ? '\n(En ensayo el "sí" solo te dice lo que haría: no agrego nada ni le escribo.)' : '');
const info = { jid: ent.jid, alt: ent.alt || '', nombre, telefono: telefonoDe(ent.jid, ent.alt) };
return [{ json: {
  claveAvisado: 'regNuevoAvisado:' + ent.jid + ':' + (ced.ok ? 1 : 0) + (rec.conocido ? 1 : 0),
  aviso, avisoJson: JSON.stringify(info)
} }];
'@

# ===================== 7) DECIDIR RECORDATORIO =====================
$decidirRecordatorioCode = Set-Comun @'
// A los __MIN_RECORDAR__ min del primer mensaje: si todavia falta un requisito (o la foto no es una cedula) se le
// recuerda UNA vez, con las palabras de la plantilla de Kelvin. NO se le recuerda si Kelvin ya le escribio a mano
// (lo esta atendiendo) ni si ya se aprobo o rechazo. La plantilla automatica de WhatsApp Business no cuenta.
__COMUN__
const estado = leerJson('Redis Leer Estado 2', 'estado');
if (!estado || !estado.inicio || estado.no || estado.hecho) return [];
let kelvinAtiende = false;
for (const nodo of ['Historial Despues', 'Historial Despues Telefono']){
  let recs = [];
  try { recs = ($(nodo).first().json.messages || {}).records || []; } catch(e){}
  for (const x of recs){
    const k = x.key || {};
    if (!k.fromMe || String(k.id || '').indexOf('3EB0') === 0) continue;
    if (Number(x.messageTimestamp) * 1000 < Number(estado.inicio)) continue;
    const m = x.message || {};
    const t = String(m.conversation || (m.extendedTextMessage || {}).text || '');
    if (/gracias por comunicarte con/i.test(t)) continue;
    kelvinAtiende = true;
  }
}
if (kelvinAtiende) return [];
const ced = leerJson('Redis Leer Cedula 2', 'cedula');
const rec = leerJson('Redis Leer Recomendador 2', 'recomienda');
const faltan = [];
if (!ced) faltan.push('* Foto de su Cédula');
else if (!ced.ok) faltan.push('* Foto de su Cédula (la foto que envió no se ve como una cédula)');
if (!rec) faltan.push('* Número telefónico de la persona que te recomendó');
if (!faltan.length) return [];
const texto = 'Para atenderle por favor envíenos los requisitos que faltan:\n\n' + faltan.join('\n')
  + '\n\n*Sin estos datos NO será atendido.*';
if (MODO === 'ensayo'){
  const quien = (estado.pushName || 'el cliente') + ' (' + telefonoDe(ent.jid, ent.alt) + ')';
  return [{ json: { destino: GRUPO_AVISOS,
    texto: '🧪 ENSAYO (registro de clientes nuevos)\n\nA ' + quien + ' le escribiría ahora:\n\n' + texto } }];
}
return [{ json: { destino: ent.jid, texto } }];
'@
$decidirRecordatorioCode = $decidirRecordatorioCode.Replace('__MIN_RECORDAR__', [string]$MINUTOS_RECORDAR)

# ===================== 8) DECIDIR APROBACION =====================
$decidirAprobacionCode = Set-Comun @'
// Kelvin cito un aviso de cliente nuevo. "si" -> agregar; "no" -> dejarlo. Otra cosa (un comentario) -> nada.
__COMUN__
const info = leerJson('Redis Leer Aviso Registro', 'registroAviso');
if (!info || !info.jid) return [];
const t = String(ent.texto || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const si = /^(si+|s|ok|dale|listo|apruebo|aprobado|agregalo|agregar)\b/.test(t);
const no = /^(no+|nop|rechaz)/.test(t);
if (!si && !no) return [];
const estado = leerJson('Redis Leer Estado Aprobar', 'estado') || {};
const nombre = info.nombre || 'el cliente';
const ttl = __TTL_HECHO__;
if (estado.hecho){
  return [{ json: { accion: 'grupo', confirmacion: 'Ya estaba agregado: ' + nombre + '.', jid: info.jid, estadoFinal: JSON.stringify(estado), ttl } }];
}
const saludo = saludoHora() + ' 👋 Ya verificamos sus datos. ¿En qué puedo ayudarle hoy?';
if (no){
  const fin = MODO === 'ensayo' ? estado : Object.assign({}, estado, { no: true, rechazado: true });
  return [{ json: { accion: 'grupo', jid: info.jid, estadoFinal: JSON.stringify(fin), ttl,
    confirmacion: (MODO === 'ensayo' ? '🧪 ENSAYO: ' : '') + '👌 Ok, ' + nombre + ' no se agrega. El bot no le escribe; lo atiendes tú.' } }];
}
const filas = [digitos(info.jid)];
const altD = String(info.alt || '').endsWith('@s.whatsapp.net') ? digitos(info.alt) : '';
if (altD && altD !== filas[0]) filas.push(altD);
if (MODO === 'ensayo'){
  return [{ json: { accion: 'grupo', jid: info.jid, estadoFinal: JSON.stringify(estado), ttl,
    confirmacion: '🧪 ENSAYO: en real agregaría a ' + nombre + ' a clientes_bot_detal (' + filas.length + (filas.length > 1 ? ' filas: su LID y su teléfono' : ' fila') + ') y le escribiría:\n\n"' + saludo + '"\n\nSi quieres que el bot ya lo atienda, agrégalo tú en Supabase.' } }];
}
return [{ json: { accion: 'agregar', jid: info.jid, nombre, filas, saludo,
  estadoFinal: JSON.stringify(Object.assign({}, estado, { hecho: true, aprobado: Date.now() })), ttl,
  confirmacion: '✅ Listo: ' + nombre + ' quedó agregado a clientes_bot_detal. Ya lo atiende el bot y le escribí:\n\n"' + saludo + '"' } }];
'@
$decidirAprobacionCode = $decidirAprobacionCode.Replace('__TTL_HECHO__', [string](90 * 24 * 3600))

$armarFilasCode = @'
// Una fila por numero (el LID con el que escribe y su telefono, si WhatsApp lo dio): el bot compara con el que llegue.
const d = $('Decidir Aprobacion').first().json;
return (d.filas || []).map(w => ({ json: { whatsapp: String(w), nombre: String(d.nombre || '').slice(0, 80), activo: true } }));
'@

$revisarAltaCode = @'
// ¿Supabase guardo las filas? Si alguna dio error, NO se le escribe al cliente y se avisa a Kelvin.
const items = $input.all();
const error = items.find(it => it.json && (it.json.error !== undefined));
if (error || !items.length || !items[0].json || !items[0].json.whatsapp){
  const d = $('Decidir Aprobacion').first().json;
  return [{ json: { ok: false, aviso: '⚠️ No pude agregar a ' + (d.nombre || 'el cliente') + ' en clientes_bot_detal (Supabase dio error). Agrégalo a mano: el bot NO le escribió.' } }];
}
return [{ json: { ok: true } }];
'@

$nota = @"
## Registro de Clientes Nuevos

Lo llama el bot con cada mensaje de un número que **no** está en *clientes_bot_detal*.

1. Solo actúa si ese chat **nunca** había tenido mensajes (a contactos viejos no les dice nada).
2. **Foto** → la IA ve si es una cédula y lee el nombre. **Teléfono** → busca si quien lo recomendó es cliente.
3. Con foto + teléfono → **aviso a Kelvin** en *Notificaciones Clientes*. Kelvin cita con **sí** (lo agrega y el bot lo saluda) o **no**.
4. A los **$MINUTOS_RECORDAR min**, si falta algo y Kelvin no le escribió → le recuerda los requisitos **una vez**.

Modo: **$REGISTRO_MODO** (en ensayo no le escribe al cliente ni toca Supabase; todo sale como vista previa en el grupo).
"@

# ===================== NODOS =====================
function RedisGet($id, $nombre, $clave, $prop, $x, $y) {
  return [ordered]@{
    parameters = @{ operation = 'get'; key = $clave; propertyName = $prop; keyType = 'string'; options = @{} }
    id = $id; name = $nombre; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @($x, $y)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; executeOnce = $true; credentials = $redisCred
  }
}
function RedisSet($id, $nombre, $clave, $valor, $ttl, $x, $y) {
  return [ordered]@{
    parameters = @{ operation = 'set'; key = $clave; value = $valor; keyType = 'string'; expire = $true; ttl = $ttl }
    id = $id; name = $nombre; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @($x, $y)
    onError = 'continueRegularOutput'; executeOnce = $true; credentials = $redisCred
  }
}
function RedisIncr($id, $nombre, $clave, $x, $y) {
  return [ordered]@{
    parameters = @{ operation = 'incr'; key = $clave; expire = $true; ttl = $TTL_REGISTRO }
    id = $id; name = $nombre; type = 'n8n-nodes-base.redis'; typeVersion = 1; position = @($x, $y)
    onError = 'continueRegularOutput'; executeOnce = $true; credentials = $redisCred
  }
}
function SiEsUno($id, $nombre, $x, $y) {
  # El incr de Redis devuelve { "<clave>": <valor> }: pasa solo si es la PRIMERA vez (valor 1).
  return [ordered]@{
    parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ Number($json[Object.keys($json).find(k => k.indexOf(''regNuevo'') === 0)]) === 1 }}'; value2 = '={{true}}' } ) } }
    id = $id; name = $nombre; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @($x, $y)
  }
}
function Code($id, $nombre, $js, $x, $y) {
  return [ordered]@{ parameters = @{ jsCode = $js }; id = $id; name = $nombre; type = 'n8n-nodes-base.code'; typeVersion = 2; position = @($x, $y) }
}
function Historial($id, $nombre, $jidExpr, $x, $y) {
  # Los ultimos mensajes de ese chat en Evolution (la red interna, igual que "Procesar Media").
  return [ordered]@{
    parameters = [ordered]@{
      method = 'POST'; url = 'http://evolution-api:8080/chat/findMessages/BOT%20JK%20Kelvin'
      authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'
      sendBody = $true; specifyBody = 'json'
      jsonBody = '={{ JSON.stringify({ where: { key: { remoteJid: ' + $jidExpr + ' } }, page: 1, offset: 100 }) }}'
      options = @{ timeout = 30000 }
    }
    id = $id; name = $nombre; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @($x, $y)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; executeOnce = $true
    retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; credentials = $evoHttpCred
  }
}
function Enviar($id, $nombre, $destino, $texto, $x, $y) {
  # Sin reintentos: un reintento por demora de Evolution manda el mensaje 2 veces (paso en el mayor, 10/12).
  return [ordered]@{
    parameters = @{ resource = 'messages-api'; instanceName = 'BOT JK Kelvin'; remoteJid = $destino; messageText = $texto; options_message = @{} }
    id = $id; name = $nombre; type = 'n8n-nodes-evolution-api.evolutionApi'; typeVersion = 1; position = @($x, $y)
    executeOnce = $true; onError = 'continueRegularOutput'; credentials = $evoCred
  }
}
function SupaTodo($id, $nombre, $tabla, $x, $y) {
  return [ordered]@{
    parameters = @{ resource = 'row'; operation = 'getAll'; tableId = $tabla; returnAll = $true }
    id = $id; name = $nombre; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @($x, $y)
    executeOnce = $true; onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  }
}

$J = "`$('Cuando lo Llama el Bot').first().json"
$kEstado = "={{ 'regNuevo:' + $J.jid }}"
$kCed    = "={{ 'regNuevoCed:' + $J.jid }}"
$kRec    = "={{ 'regNuevoRec:' + $J.jid }}"
$espera  = 'Esperar ' + $MINUTOS_RECORDAR + ' min'
$P = 'c4d5e6f7-'   # prefijo de los ids de nodo

# Filas del lienzo: aprobar (arriba), mensaje (centro), foto, telefono, reloj (abajo). 220 px entre nodos.
$yA = -300; $yM = 200; $yF = 520; $yT = 760; $yR = 1100

$nodes = @(
  [ordered]@{ parameters = @{ content = $nota; height = 420; width = 640; color = 4 }; id = ($P + '0000-4a00-8a00-regnota00001'); name = 'Nota'; type = 'n8n-nodes-base.stickyNote'; typeVersion = 1; position = @(-60, -800) },

  # ---- entrada ----
  [ordered]@{ parameters = @{ inputSource = 'passthrough' }; id = ($P + '0001-4a00-8a00-regtrigger01'); name = 'Cuando lo Llama el Bot'; type = 'n8n-nodes-base.executeWorkflowTrigger'; typeVersion = 1.1; position = @(0, $yM) },
  [ordered]@{ parameters = @{ conditions = @{ boolean = @( @{ value1 = "={{ `$json.modo === 'aprobar' }}"; value2 = '={{true}}' } ) } }; id = ($P + '0002-4a00-8a00-regesaprob01'); name = 'Es Aprobar?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(220, $yM) },

  # ---- fila MENSAJE ----
  (RedisGet ($P + '0003-4a00-8a00-regleerest01') 'Redis Leer Estado' $kEstado 'estado' 440 $yM),
  (Code ($P + '0004-4a00-8a00-regdecpaso01') 'Decidir Paso' $decidirPasoCode 660 $yM),
  [ordered]@{
    parameters = @{ options = @{}; rules = @{ values = @(
      @{ conditions = @{ options = @{ typeValidation = 'loose'; leftValue = ''; caseSensitive = $true }; conditions = @( @{ id = 'r-historia'; leftValue = '={{ $json.paso }}'; rightValue = 'historia'; operator = @{ operation = 'equals'; type = 'string' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'historia' },
      @{ conditions = @{ options = @{ typeValidation = 'loose'; leftValue = ''; caseSensitive = $true }; conditions = @( @{ id = 'r-procesar'; leftValue = '={{ $json.paso }}'; rightValue = 'procesar'; operator = @{ operation = 'equals'; type = 'string' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'procesar' }
    ) } }
    id = ($P + '0005-4a00-8a00-regporsigue1'); name = 'Por Donde Sigue'; type = 'n8n-nodes-base.switch'; typeVersion = 3.2; position = @(880, $yM)
  },
  (Historial ($P + '0006-4a00-8a00-reghistor001') 'Buscar Historial' "$J.jid" 1100 $yM),
  (Historial ($P + '0007-4a00-8a00-reghistor002') 'Buscar Historial Telefono' "($J.alt || $J.jid)" 1320 $yM),
  # (16/12) ¿Esta en los contactos del telefono? (desde cuando lo conoce Evolution)
  [ordered]@{
    parameters = [ordered]@{
      method = 'POST'; url = 'http://evolution-api:8080/chat/findContacts/BOT%20JK%20Kelvin'
      authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'
      sendBody = $true; specifyBody = 'json'
      jsonBody = '={{ JSON.stringify({ where: { remoteJid: ' + "($J.alt || $J.jid)" + ' } }) }}'
      options = @{ timeout = 30000 }
    }
    id = ($P + '0058-4a00-8a00-regcontact01'); name = 'Buscar Contacto'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(1430, 20)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; executeOnce = $true
    retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; credentials = $evoHttpCred
  },
  (Code ($P + '0008-4a00-8a00-regesnuevo01') 'Es Nuevo?' $esNuevoCode 1540 $yM),
  (RedisSet ($P + '0009-4a00-8a00-regguarest01') 'Guardar Estado' $kEstado '={{ $json.guardar }}' '={{ $json.ttl }}' 1760 $yM),
  [ordered]@{ parameters = @{ conditions = @{ boolean = @( @{ value1 = "={{ `$('Es Nuevo?').first().json.nuevo }}"; value2 = '={{true}}' } ) } }; id = ($P + '0010-4a00-8a00-regsinuevo01'); name = 'Seguir Si Es Nuevo'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(1980, $yM) },
  (Code ($P + '0011-4a00-8a00-regleermsg01') 'Leer Mensaje' $leerMensajeCode 2200 $yM),

  # ---- fila FOTO ----
  [ordered]@{ parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ $json.tieneFoto }}'; value2 = '={{true}}' } ) } }; id = ($P + '0012-4a00-8a00-regtraefoto1'); name = 'Trae Foto?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(2420, $yF) },
  (RedisGet ($P + '0013-4a00-8a00-regcedantes1') 'Redis Leer Cedula Antes' $kCed 'cedula' 2640 $yF),
  [ordered]@{
    parameters = [ordered]@{
      method = 'POST'; url = 'http://evolution-api:8080/chat/getBase64FromMediaMessage/BOT%20JK%20Kelvin'
      authentication = 'genericCredentialType'; genericAuthType = 'httpHeaderAuth'
      sendBody = $true; specifyBody = 'json'
      jsonBody = "={{ JSON.stringify({ message: { key: { id: $J.msgId } }, convertToMp4: false }) }}"
      options = @{ timeout = 60000 }
    }
    id = ($P + '0014-4a00-8a00-regdescfoto1'); name = 'Descargar Foto'; type = 'n8n-nodes-base.httpRequest'; typeVersion = 4; position = @(2860, $yF)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; executeOnce = $true
    retryOnFail = $true; maxTries = 3; waitBetweenTries = 2000; credentials = $evoHttpCred
  },
  (Code ($P + '0015-4a00-8a00-regfotobin01') 'Foto a Binario' @'
// El base64 de Evolution -> binario para que la IA mire la foto.
const b64 = $json.base64;
if (!b64) return [];
return [{ json: {}, binary: { data: { data: b64, mimeType: $json.mimetype || 'image/jpeg', fileName: 'foto.jpg' } } }];
'@ 3080 $yF),
  [ordered]@{
    parameters = [ordered]@{
      resource = 'image'; operation = 'analyze'; inputType = 'base64'; binaryPropertyName = 'data'
      modelId = [ordered]@{ __rl = $true; mode = 'list'; value = 'gpt-4o-mini'; cachedResultName = 'gpt-4o-mini' }
      text = 'Esta foto la envio por WhatsApp una persona que quiere ser cliente nuevo de una casa de cambio; le pidieron la foto de su cedula. Di si es un DOCUMENTO DE IDENTIDAD de una persona (cedula, pasaporte, DNI, carnet de extranjeria, licencia de conducir), de frente o de reverso. Responde SOLO en JSON valido sin texto extra: {"es_documento": true|false, "tipo": "cedula de Ecuador|cedula de Venezuela|pasaporte|DNI|otro documento", "primer_nombre": "SOLO el primer nombre de la persona; si no se ve, no visible", "primer_apellido": "SOLO el primer apellido; si no se ve, no visible", "motivo": "si NO es documento, que es en 3 a 6 palabras"}. OJO: en la cedula de Ecuador el campo APELLIDOS Y NOMBRES trae primero los 2 apellidos y despues los nombres (PEREZ LOPEZ MARIA JOSE: primer apellido PEREZ, primer nombre MARIA); en la de Venezuela vienen separados APELLIDOS y NOMBRES. NO escribas el numero del documento.'
      options = @{}
    }
    id = ($P + '0016-4a00-8a00-regleercedu1'); name = 'Leer Cedula'; type = '@n8n/n8n-nodes-langchain.openAi'; typeVersion = 1.8; position = @(3300, $yF)
    onError = 'continueRegularOutput'; alwaysOutputData = $true; retryOnFail = $true; maxTries = 2; waitBetweenTries = 2000; credentials = $openAiCred
  },
  (Code ($P + '0017-4a00-8a00-regguarced01') 'Guardar Cedula' $guardarCedulaCode 3520 $yF),
  (RedisSet ($P + '0018-4a00-8a00-regredced001') 'Redis Guardar Cedula' $kCed '={{ $json.guardar }}' $TTL_REGISTRO 3740 $yF),

  # ---- fila TELEFONO ----
  [ordered]@{ parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ ($json.numeros || []).length > 0 }}'; value2 = '={{true}}' } ) } }; id = ($P + '0019-4a00-8a00-regtraenum01'); name = 'Trae Numero?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(2420, $yT) },
  (RedisGet ($P + '0020-4a00-8a00-regrecantes1') 'Redis Leer Recomendador Antes' $kRec 'recomienda' 2640 $yT),
  (SupaTodo ($P + '0021-4a00-8a00-regclidetal1') 'Clientes Detal' 'clientes_bot_detal' 2860 $yT),
  (SupaTodo ($P + '0022-4a00-8a00-regperfdet01') 'Perfiles Detal' 'perfiles_detal' 3080 $yT),
  (SupaTodo ($P + '0023-4a00-8a00-reggrupmay01') 'Grupos Mayor' 'grupos_mayor' 3300 $yT),
  (Code ($P + '0024-4a00-8a00-regbuscrec01') 'Buscar Recomendador' $buscarRecomendadorCode 3520 $yT),
  (RedisSet ($P + '0025-4a00-8a00-regredrec001') 'Redis Guardar Recomendador' $kRec '={{ $json.guardar }}' $TTL_REGISTRO 3740 $yT),

  # ---- juntar y avisar a Kelvin ----
  (RedisGet ($P + '0026-4a00-8a00-regleerced01') 'Redis Leer Cedula' $kCed 'cedula' 3960 640),
  (RedisGet ($P + '0027-4a00-8a00-regleerrec01') 'Redis Leer Recomendador' $kRec 'recomienda' 4180 640),
  (Code ($P + '0028-4a00-8a00-regrevcomp01') 'Revisar Completo' $revisarCompletoCode 4400 640),
  (RedisIncr ($P + '0029-4a00-8a00-regcontavi01') 'Contar Aviso' '={{ $json.claveAvisado }}' 4620 640),
  (SiEsUno ($P + '0030-4a00-8a00-regprimavi01') 'Primer Aviso?' 4840 640),
  (Enviar ($P + '0031-4a00-8a00-regavisakel1') 'Avisar a Kelvin' $GRUPO_AVISOS "={{ `$('Revisar Completo').first().json.aviso }}" 5060 640),
  (RedisSet ($P + '0032-4a00-8a00-reganotavi01') 'Anotar Aviso' '={{ ''regNuevoAviso:'' + (($json.key && $json.key.id) || ($json.data && $json.data.key && $json.data.key.id) || ''nada'') }}' "={{ `$('Revisar Completo').first().json.avisoJson }}" $TTL_REGISTRO 5280 640),

  # ---- fila RELOJ (recordatorio) ----
  (RedisIncr ($P + '0033-4a00-8a00-regcontrel01') 'Contar Reloj' "={{ 'regNuevoReloj:' + $J.jid }}" 2200 $yR),
  (SiEsUno ($P + '0034-4a00-8a00-regprimrel01') 'Primer Reloj?' 2420 $yR),
  [ordered]@{ parameters = @{ resume = 'timeInterval'; amount = $MINUTOS_RECORDAR; unit = 'minutes' }; id = ($P + '0035-4a00-8a00-regespera001'); name = $espera; type = 'n8n-nodes-base.wait'; typeVersion = 1.1; position = @(2640, $yR); webhookId = ($P + '1035-4a00-8a00-reghookesp01') },
  (RedisGet ($P + '0036-4a00-8a00-regleerest02') 'Redis Leer Estado 2' $kEstado 'estado' 2860 $yR),
  (RedisGet ($P + '0037-4a00-8a00-regleerced02') 'Redis Leer Cedula 2' $kCed 'cedula' 3080 $yR),
  (RedisGet ($P + '0038-4a00-8a00-regleerrec02') 'Redis Leer Recomendador 2' $kRec 'recomienda' 3300 $yR),
  (Historial ($P + '0039-4a00-8a00-reghistor003') 'Historial Despues' "$J.jid" 3520 $yR),
  (Historial ($P + '0040-4a00-8a00-reghistor004') 'Historial Despues Telefono' "($J.alt || $J.jid)" 3740 $yR),
  (Code ($P + '0041-4a00-8a00-regdecreco01') 'Decidir Recordatorio' $decidirRecordatorioCode 3960 $yR),
  (RedisIncr ($P + '0042-4a00-8a00-regcontrec01') 'Contar Recordatorio' "={{ 'regNuevoRecordado:' + $J.jid }}" 4180 $yR),
  (SiEsUno ($P + '0043-4a00-8a00-regprimrec01') 'Primer Recordatorio?' 4400 $yR),
  (Enviar ($P + '0044-4a00-8a00-regmandrec01') 'Mandar Recordatorio' "={{ `$('Decidir Recordatorio').first().json.destino }}" "={{ `$('Decidir Recordatorio').first().json.texto }}" 4620 $yR),

  # ---- fila APROBAR ----
  (RedisGet ($P + '0045-4a00-8a00-regleeravi01') 'Redis Leer Aviso Registro' "={{ 'regNuevoAviso:' + ($J.stanzaId || 'nada') }}" 'registroAviso' 440 $yA),
  (RedisGet ($P + '0046-4a00-8a00-regleerest03') 'Redis Leer Estado Aprobar' "={{ 'regNuevo:' + ((function(){ try { return JSON.parse(`$json.registroAviso || '{}').jid || 'nada'; } catch(e){ return 'nada'; } })()) }}" 'estado' 660 $yA),
  (Code ($P + '0047-4a00-8a00-regdecapro01') 'Decidir Aprobacion' $decidirAprobacionCode 880 $yA),
  [ordered]@{
    parameters = @{ options = @{}; rules = @{ values = @(
      @{ conditions = @{ options = @{ typeValidation = 'loose'; leftValue = ''; caseSensitive = $true }; conditions = @( @{ id = 'a-agregar'; leftValue = '={{ $json.accion }}'; rightValue = 'agregar'; operator = @{ operation = 'equals'; type = 'string' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'agregar' },
      @{ conditions = @{ options = @{ typeValidation = 'loose'; leftValue = ''; caseSensitive = $true }; conditions = @( @{ id = 'a-grupo'; leftValue = '={{ $json.accion }}'; rightValue = 'grupo'; operator = @{ operation = 'equals'; type = 'string' } } ); combinator = 'and' }; renameOutput = $true; outputKey = 'grupo' }
    ) } }
    id = ($P + '0048-4a00-8a00-regagregar01'); name = 'Agregar o Solo Avisar'; type = 'n8n-nodes-base.switch'; typeVersion = 3.2; position = @(1100, $yA)
  },
  (Code ($P + '0049-4a00-8a00-regarmfila01') 'Armar Filas' $armarFilasCode 1320 ($yA - 160)),
  [ordered]@{
    parameters = @{ resource = 'row'; operation = 'create'; tableId = 'clientes_bot_detal'; dataToSend = 'autoMapInputData'; inputsToIgnore = '' }
    id = ($P + '0050-4a00-8a00-regaltasupa1'); name = 'Agregar a Clientes Detal'; type = 'n8n-nodes-base.supabase'; typeVersion = 1; position = @(1540, ($yA - 160))
    onError = 'continueRegularOutput'; alwaysOutputData = $true; credentials = $supaCred
  },
  (Code ($P + '0051-4a00-8a00-regrevalta01') 'Revisar Alta' $revisarAltaCode 1760 ($yA - 160)),
  [ordered]@{ parameters = @{ conditions = @{ boolean = @( @{ value1 = '={{ $json.ok }}'; value2 = '={{true}}' } ) } }; id = ($P + '0052-4a00-8a00-regaltaok001'); name = 'Alta OK?'; type = 'n8n-nodes-base.if'; typeVersion = 1; position = @(1980, ($yA - 160)) },
  (Enviar ($P + '0053-4a00-8a00-regsaludar01') 'Saludar al Cliente' "={{ `$('Decidir Aprobacion').first().json.jid }}" "={{ `$('Decidir Aprobacion').first().json.saludo }}" 2200 ($yA - 240)),
  (Enviar ($P + '0054-4a00-8a00-regerralta01') 'Avisar Error Alta' $GRUPO_AVISOS '={{ $json.aviso }}' 2200 ($yA - 60)),
  (Enviar ($P + '0055-4a00-8a00-regconfirm01') 'Confirmar en Grupo' $GRUPO_AVISOS "={{ `$('Decidir Aprobacion').first().json.confirmacion }}" 2420 $yA),
  (RedisSet ($P + '0056-4a00-8a00-regmarcfin01') 'Marcar Estado Final' "={{ 'regNuevo:' + `$('Decidir Aprobacion').first().json.jid }}" "={{ `$('Decidir Aprobacion').first().json.estadoFinal }}" "={{ `$('Decidir Aprobacion').first().json.ttl }}" 2640 $yA)
)

function C($a) { return @{ main = @( ,@( @{ node = $a; type = 'main'; index = 0 } ) ) } }
function C2($a, $b) { return @{ main = ( @( ,@( @{ node = $a; type = 'main'; index = 0 } ) ) + @( ,@( @{ node = $b; type = 'main'; index = 0 } ) ) ) } }

$connections = [ordered]@{
  'Cuando lo Llama el Bot'   = (C 'Es Aprobar?')
  'Es Aprobar?'              = (C2 'Redis Leer Aviso Registro' 'Redis Leer Estado')
  'Redis Leer Estado'        = (C 'Decidir Paso')
  'Decidir Paso'             = (C 'Por Donde Sigue')
  'Por Donde Sigue'          = (C2 'Buscar Historial' 'Leer Mensaje')
  'Buscar Historial'         = (C 'Buscar Historial Telefono')
  'Buscar Historial Telefono' = (C 'Buscar Contacto')
  'Buscar Contacto'          = (C 'Es Nuevo?')
  'Es Nuevo?'                = (C 'Guardar Estado')
  'Guardar Estado'           = (C 'Seguir Si Es Nuevo')
  # Si es nuevo: procesar lo que mando Y arrancar el reloj del recordatorio (las dos cosas).
  'Seguir Si Es Nuevo'       = @{ main = @( ,@( @{ node = 'Leer Mensaje'; type = 'main'; index = 0 }, @{ node = 'Contar Reloj'; type = 'main'; index = 0 } ) ) }
  'Leer Mensaje'             = @{ main = @( ,@( @{ node = 'Trae Foto?'; type = 'main'; index = 0 }, @{ node = 'Trae Numero?'; type = 'main'; index = 0 } ) ) }
  'Trae Foto?'               = (C 'Redis Leer Cedula Antes')
  'Redis Leer Cedula Antes'  = (C 'Descargar Foto')
  'Descargar Foto'           = (C 'Foto a Binario')
  'Foto a Binario'           = (C 'Leer Cedula')
  'Leer Cedula'              = (C 'Guardar Cedula')
  'Guardar Cedula'           = (C 'Redis Guardar Cedula')
  'Redis Guardar Cedula'     = (C 'Redis Leer Cedula')
  'Trae Numero?'             = (C 'Redis Leer Recomendador Antes')
  'Redis Leer Recomendador Antes' = (C 'Clientes Detal')
  'Clientes Detal'           = (C 'Perfiles Detal')
  'Perfiles Detal'           = (C 'Grupos Mayor')
  'Grupos Mayor'             = (C 'Buscar Recomendador')
  'Buscar Recomendador'      = (C 'Redis Guardar Recomendador')
  'Redis Guardar Recomendador' = (C 'Redis Leer Cedula')
  'Redis Leer Cedula'        = (C 'Redis Leer Recomendador')
  'Redis Leer Recomendador'  = (C 'Revisar Completo')
  'Revisar Completo'         = (C 'Contar Aviso')
  'Contar Aviso'             = (C 'Primer Aviso?')
  'Primer Aviso?'            = (C 'Avisar a Kelvin')
  'Avisar a Kelvin'          = (C 'Anotar Aviso')
  'Contar Reloj'             = (C 'Primer Reloj?')
  'Primer Reloj?'            = (C $espera)
  $espera                    = (C 'Redis Leer Estado 2')
  'Redis Leer Estado 2'      = (C 'Redis Leer Cedula 2')
  'Redis Leer Cedula 2'      = (C 'Redis Leer Recomendador 2')
  'Redis Leer Recomendador 2' = (C 'Historial Despues')
  'Historial Despues'        = (C 'Historial Despues Telefono')
  'Historial Despues Telefono' = (C 'Decidir Recordatorio')
  'Decidir Recordatorio'     = (C 'Contar Recordatorio')
  'Contar Recordatorio'      = (C 'Primer Recordatorio?')
  'Primer Recordatorio?'     = (C 'Mandar Recordatorio')
  'Redis Leer Aviso Registro' = (C 'Redis Leer Estado Aprobar')
  'Redis Leer Estado Aprobar' = (C 'Decidir Aprobacion')
  'Decidir Aprobacion'       = (C 'Agregar o Solo Avisar')
  'Agregar o Solo Avisar'    = (C2 'Armar Filas' 'Confirmar en Grupo')
  'Armar Filas'              = (C 'Agregar a Clientes Detal')
  'Agregar a Clientes Detal' = (C 'Revisar Alta')
  'Revisar Alta'             = (C 'Alta OK?')
  'Alta OK?'                 = (C2 'Saludar al Cliente' 'Avisar Error Alta')
  'Saludar al Cliente'       = (C 'Confirmar en Grupo')
  'Confirmar en Grupo'       = (C 'Marcar Estado Final')
}

$wf = [ordered]@{
  name = 'Bot JK - Registro de Clientes Nuevos'
  nodes = $nodes
  connections = $connections
  settings = [ordered]@{ executionOrder = 'v1'; timezone = 'America/Guayaquil' }
}
$salida = Join-Path $PSScriptRoot 'workflow_registro_nuevos.json'
$json = $wf | ConvertTo-Json -Depth 40
[System.IO.File]::WriteAllText($salida, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Host ('JSON generado: ' + $salida + ' | nodos: ' + $nodes.Count + ' | modo: ' + $REGISTRO_MODO)
